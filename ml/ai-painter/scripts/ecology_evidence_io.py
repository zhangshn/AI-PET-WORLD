"""Bounded reads of immutable evidence and Windows heartbeat files for ecology runs."""
from datetime import datetime, timezone
import hashlib
import json
import math
import os
import re
from pathlib import Path
from typing import Callable, NamedTuple
import shutil
import stat
import sys

from ecology_regime_execution_auth import decode, exact_binding, require, same_json

SOURCE_JSON_MAX = 8 * 1024**2
CONTROL_JSON_MAX = 2 * 1024**2


def decode_source_json(raw):
    """Strict bounded decoder for existing immutable data, never control records."""
    require(type(raw) is bytes and len(raw) <= SOURCE_JSON_MAX, "bounded source JSON bytes required")

    def pairs(rows):
        result = {}
        for key, value in rows:
            require(key not in result, "duplicate source JSON field")
            result[key] = value
        return result

    def finite_float(text):
        value = float(text)
        require(math.isfinite(value), "nonfinite source JSON number")
        return value

    return json.loads(raw, object_pairs_hook=pairs, parse_float=finite_float,
        parse_constant=lambda value: require(False, "nonfinite source JSON value: " + value))


def read_json(reader, binding):
    value = decode(reader.read(exact_binding(binding), CONTROL_JSON_MAX))
    require(type(value) is dict, "bound JSON object required")
    return value


def _heartbeat_log(raw):
    sys.stderr.write("\n" + raw)
    sys.stderr.flush()


def _open_heartbeat_handle(path):
    """One read-only, non-reparse data handle; ownership transfers only once."""
    require(os.name == "nt", "Windows heartbeat handle required")
    import ctypes
    from ctypes import wintypes
    import msvcrt
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    class FileInformation(ctypes.Structure):
        _fields_ = [("attributes", wintypes.DWORD), ("creation", wintypes.FILETIME),
            ("access", wintypes.FILETIME), ("write", wintypes.FILETIME),
            ("volume", wintypes.DWORD), ("sizeHigh", wintypes.DWORD), ("sizeLow", wintypes.DWORD),
            ("links", wintypes.DWORD), ("indexHigh", wintypes.DWORD), ("indexLow", wintypes.DWORD)]
    kernel.CreateFileW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p,
        wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE]
    kernel.CreateFileW.restype = wintypes.HANDLE
    kernel.GetFileInformationByHandle.argtypes = [wintypes.HANDLE, ctypes.POINTER(FileInformation)]
    kernel.GetFileInformationByHandle.restype = wintypes.BOOL
    kernel.GetFileType.argtypes = [wintypes.HANDLE]
    kernel.GetFileType.restype = wintypes.DWORD
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    kernel.CloseHandle.restype = wintypes.BOOL
    handle = kernel.CreateFileW(str(path), 0x80000000, 7, None, 3, 0x00200000, None)
    if handle == ctypes.c_void_p(-1).value:
        error = ctypes.WinError(ctypes.get_last_error())
        error.heartbeat_operation = "open"
        raise error
    owned, fd = True, None
    try:
        info = FileInformation()
        if not kernel.GetFileInformationByHandle(handle, ctypes.byref(info)):
            error = ctypes.WinError(ctypes.get_last_error())
            error.heartbeat_operation = "handle_metadata"
            raise error
        require(kernel.GetFileType(handle) == 1 and not info.attributes & (0x400 | 0x10),
            "heartbeat handle must be ordinary non-reparse file")
        require(((info.sizeHigh << 32) | info.sizeLow) <= CONTROL_JSON_MAX, "heartbeat handle byte ceiling")
        fd = msvcrt.open_osfhandle(handle, os.O_RDONLY | os.O_BINARY)
        owned = False
        stream = os.fdopen(fd, "rb")
        fd = None
        return stream
    finally:
        if owned:
            kernel.CloseHandle(handle)
        elif fd is not None:
            os.close(fd)


def _heartbeat_plain_file(info):
    require(stat.S_ISREG(info.st_mode) and not getattr(info, "st_file_attributes", 0) & 0x400 and
        info.st_dev > 0 and info.st_ino > 0 and 0 <= info.st_size <= CONTROL_JSON_MAX,
        "heartbeat ordinary file/identity/byte ceiling")


def _heartbeat_parents(reader, path):
    reader.mapping.check()
    result = []
    current = path.parent
    while True:
        info = current.lstat()
        require(stat.S_ISDIR(info.st_mode) and not getattr(info, "st_file_attributes", 0) & 0x400,
            "heartbeat parent must be ordinary")
        result.append((current, info.st_dev, info.st_ino))
        if current == reader.mapping.physical_runtime:
            break
        require(current.is_relative_to(reader.mapping.physical_runtime), "heartbeat parent outside formal runtime")
        current = current.parent
    return tuple(result)


def _heartbeat_check_parents(reader, parents):
    reader.mapping.check()
    for path, dev, ino in parents:
        info = path.lstat()
        require(stat.S_ISDIR(info.st_mode) and not getattr(info, "st_file_attributes", 0) & 0x400 and
            (info.st_dev, info.st_ino) == (dev, ino), "heartbeat parent identity changed")

def matches_control_identity(record, expected):
    """Compare the declared fields by JSON type as well as value."""
    return all(key in record and same_json(record[key], value) for key, value in expected.items())


def check_heartbeat_content(raw, scope, expected, capability):
    value = decode(raw)
    require(type(value) is dict and value.get("schemaVersion") == "ai-painter-current-active-execution-heartbeat-v1"
            and all(type(scope[key]) is str and scope[key] and value.get(key) == scope[key]
                    for key in ("runId", "packageId"))
            and value.get("capabilityVersion") == capability and value.get("executionState") == "executing"
            and type(value.get("ttlSeconds")) is int and value["ttlSeconds"] == 120
            and type(value.get("processId")) is int and value["processId"] > 0
            and type(value.get("processStartIdentity")) is str and value["processStartIdentity"],
            "heartbeat control identity differs")
    if expected is not None:
        require(matches_control_identity(value, expected), "heartbeat live identity differs")
    stamp = datetime.fromisoformat(value["heartbeatAtUtc"].replace("Z", "+00:00"))
    require(stamp.tzinfo is not None and -300 <= (datetime.now(timezone.utc) - stamp).total_seconds() < 120,
            "heartbeat stale/future")


def executable_runtime_identity(root, plain, file_identity):
    result = {}
    for role, filename in (("python", str(Path(root) / "ml/ai-painter/.venv/Scripts/python.exe")), ("node", shutil.which("node"))):
        require(filename is not None, "existing runtime executable absent")
        original = Path(filename).absolute()
        plain(original)  # Reject redirects before resolve can hide them.
        before = original.stat()
        target = original.resolve(strict=True)
        plain(target)
        require(file_identity(target.stat()) == file_identity(before), "canonical runtime file identity differs")
        hasher = hashlib.sha256()
        with target.open("rb") as stream:
            handle_before = os.fstat(stream.fileno())
            require(file_identity(handle_before, include_ctime=False) == file_identity(before, include_ctime=False),
                    "runtime handle identity differs")
            for chunk in iter(lambda: stream.read(1048576), b""):
                hasher.update(chunk)
            require(file_identity(os.fstat(stream.fileno())) == file_identity(handle_before), "runtime handle changed during hash")
        plain(original)
        plain(target)
        require(file_identity(target.stat()) == file_identity(before) and
                file_identity(original.stat()) == file_identity(before), "runtime executable changed during hash")
        result[role] = {"absolutePath": str(target), "sha256": hasher.hexdigest()}
    return result


def runtime_identity(root):
    from ai_painter.complete_world.ecology_regime_gradient_failure_capture import _plain, _file_identity
    return executable_runtime_identity(root, _plain, _file_identity)


class HeartbeatReadOperations(NamedTuple):
    """Per-profile hooks used by the bounded read and its fault-injection tests."""
    clock: Callable
    pause: Callable
    digest: Callable
    validate_content: Callable
    validate_file: Callable
    file_identity: Callable
    open_handle: Callable
    validate_parents: Callable
    read_parents: Callable
    log: Callable
    replacement: type[ValueError]


def snapshot_heartbeat(reader, logical, scope, expected, *, root_prefix, io):
    require(logical == root_prefix + scope["runId"] + "/heartbeat.json", "exact own heartbeat required")
    started = io.clock()
    reasons, parents, operation, path = [], None, "path_before", None
    for attempt in range(1, 4):
        try:
            require(io.clock() - started < .100, "heartbeat observation window exhausted")
            operation = "path_before"
            path = reader.path(logical)
            if parents is None:
                parents = io.read_parents(reader, path)
            io.validate_parents(reader, parents)
            before = path.lstat()
            io.validate_file(before)
            operation = "open"
            with io.open_handle(path) as stream:
                operation = "handle_before"
                handle_before = os.fstat(stream.fileno())
                io.validate_file(handle_before)
                if (before.st_dev, before.st_ino) != (handle_before.st_dev, handle_before.st_ino):
                    io.validate_parents(reader, parents)
                    current = reader.path(logical).lstat()
                    io.validate_file(current)
                    require((current.st_dev, current.st_ino) == (handle_before.st_dev, handle_before.st_ino),
                        "heartbeat open version unproven")
                    raise io.replacement("ordinary heartbeat replaced before open")
                require(io.file_identity(before, include_ctime=False) == io.file_identity(handle_before, include_ctime=False),
                    "heartbeat in-place change before read")
                operation = "read"
                raw = stream.read(handle_before.st_size + 1)
                operation = "handle_after"
                handle_after = os.fstat(stream.fileno())
                io.validate_file(handle_after)
                require(len(raw) == handle_before.st_size and io.file_identity(handle_after) == io.file_identity(handle_before),
                    "heartbeat in-place change/truncated/growing")
                operation = "content"
                io.validate_content(raw, scope, expected)
            operation = "path_after"
            io.validate_parents(reader, parents)
            current = reader.path(logical).lstat()
            io.validate_file(current)
            if (current.st_dev, current.st_ino) != (handle_before.st_dev, handle_before.st_ino):
                raise io.replacement("ordinary heartbeat replaced after read")
            require(io.file_identity(current, include_ctime=False) == io.file_identity(handle_after, include_ctime=False),
                "heartbeat in-place change after read")
            operation = "hash"
            binding = {"path": logical, "sha256": io.digest(raw)}
            require(io.clock() - started < .100, "heartbeat observation window exhausted")
            if reasons:
                operation = "observation_log"
                observation = {"schema": "ecology-heartbeat-read-observation-v1", "status": "consistent_read_observed",
                    "logicalPath": logical[:4096], "physicalPath": str(path)[:4096], "attempts": attempt,
                    "elapsedMilliseconds": max(0, (io.clock() - started) * 1000),
                    "operation": operation, "errno": None, "winerror": None,
                    "reasons": [*reasons, {"attempt": attempt, "operation": "consistent_read", "reason": "consistent_read",
                        "errno": None, "winerror": None}]}
                record = json.dumps(observation, ensure_ascii=True, separators=(",", ":")) + "\n"
                require(len(record.encode("utf8")) < 16384, "heartbeat observation log byte ceiling")
                require(io.clock() - started < .100, "heartbeat observation window exhausted")
                io.log(record)
                require(io.clock() - started < .100, "heartbeat observation window exhausted")
            return raw, binding
        except BaseException as error:
            reason = "ordinary_path_replacement" if isinstance(error, io.replacement) else "native_sharing" if (
                operation == "open" and getattr(error, "heartbeat_operation", "open") == "open" and
                isinstance(error, OSError) and getattr(error, "winerror", None) in (32, 33)) else "failure"
            reasons.append({"attempt": attempt, "operation": getattr(error, "heartbeat_operation", operation), "reason": reason,
                "errno": getattr(error, "errno", None), "winerror": getattr(error, "winerror", None)})
            elapsed = io.clock() - started
            if reason == "failure" or attempt == 3 or elapsed >= .100:
                evidence = {"schema": "ecology-heartbeat-read-error-v1", "logicalPath": logical[:4096],
                    "physicalPath": str(path)[:4096] if path is not None else None, "attempts": attempt,
                    "elapsedMilliseconds": max(0, elapsed * 1000), "operation": getattr(error, "heartbeat_operation", operation),
                    "reasons": reasons}
                try:
                    error.heartbeat_read = evidence
                except BaseException:
                    pass  # Evidence attachment never replaces the primary failure.
                raise
            io.pause(min(.010, max(0, .100 - elapsed)))


class BoundedEvidenceReader:
    """Read a recorded identity through the execution profile's storage mapping."""

    def __init__(self, root, runtime_map):
        self.root = Path(root).absolute()
        self.mapping = runtime_map.current(self.root)
        self.observed = {}
        self._source_snapshot_scope = None
        self._source_snapshot_bindings = {}

    def path(self, logical):
        return self.mapping.path(logical)

    def _read_binding(self, binding, maximum, file_identity):
        require(type(binding) is dict and {"path", "sha256"} <= binding.keys(), "bound data carrier required")
        binding = exact_binding({key: binding[key] for key in ("path", "sha256")})
        logical = binding["path"]
        if logical.endswith(".json"):
            maximum = min(maximum, SOURCE_JSON_MAX)
        before = self.path(logical).lstat()
        require(stat.S_ISREG(before.st_mode) and 0 <= before.st_size <= maximum, "binding absent/oversized")
        raw = self.mapping.binding(binding, maximum=before.st_size)
        after = self.path(logical).lstat()
        require(file_identity(after) == file_identity(before) and after.st_mode == before.st_mode,
                "file changed across bounded read")
        require(logical not in self.observed or self.observed[logical] == binding["sha256"], "observed source changed")
        self.observed[logical] = binding["sha256"]
        return raw

    def _snapshot_control_or_source(self, logical, *, registry, heartbeat_prefix, heartbeat_snapshot, file_identity):
        source = self._source_snapshot_bindings.get(logical)
        if source is not None:
            # This index is installed only after actual data-closure recomputation
            # and binding verification. Neither observed reads nor suffixes grant it.
            self.read(self._source_snapshot_scope["dataClosure"], CONTROL_JSON_MAX)
            raw = self.read(source, SOURCE_JSON_MAX)
            decode_source_json(raw)
            return raw, dict(source)
        require(logical == registry or (self._source_snapshot_scope is not None and
                logical == heartbeat_prefix + self._source_snapshot_scope["runId"] + "/heartbeat.json"),
                "snapshot outside verified source/known control")
        if logical != registry:
            return heartbeat_snapshot(self, logical, self._source_snapshot_scope,
                getattr(self, "_heartbeat_expected_identity", None))
        path = self.path(logical)
        before = path.lstat()
        require(stat.S_ISREG(before.st_mode) and 0 <= before.st_size <= CONTROL_JSON_MAX, "mutable JSON byte ceiling")
        with path.open("rb") as stream:
            raw = stream.read(before.st_size + 1)
        require(len(raw) <= before.st_size, "mutable JSON grew")
        require(len(raw) == before.st_size, "mutable JSON truncated")
        binding = {"path": logical, "sha256": hashlib.sha256(raw).hexdigest()}
        verified = self.mapping.binding(binding, maximum=before.st_size)
        after = self.path(logical).lstat()
        require(file_identity(after) == file_identity(before) and after.st_mode == before.st_mode,
                "mutable file changed across bounded snapshot")
        return verified, binding

    def json(self, binding):
        return decode_source_json(self.read(binding, SOURCE_JSON_MAX))

    def unchanged(self):
        for logical, sha in tuple(self.observed.items()):
            self.read({"path": logical, "sha256": sha})


def ecology_program_paths(roles, entry_bytes, neutral_paths=()):
    paths = dict(roles)
    if b"managed-ecology-registry-fixture.mjs" in entry_bytes:
        paths.update({
            "managedRegistryFixture": "scripts/tests/helpers/managed-ecology-registry-fixture.mjs",
            "exclusiveEvidenceWriter": "scripts/lib/exclusive-evidence-write.mjs",
        })
    for logical in neutral_paths:
        role = "neutral-" + logical.rsplit("/", 1)[1].replace(".", "-")
        paths[role] = logical
    return paths


def verify_ecology_programs(reader, programs, *, roles, frozen_plan, own_paths, auth_file, path_error):
    require(type(programs) is dict and 1 <= len(programs) <= 256 and set(roles) <= set(programs),
            "full own source roles required")
    frozen = read_json(reader, frozen_plan)["programBindings"]
    require(len(frozen) == 179, "original179 source closure differs")
    for role, binding in frozen.items():
        require(same_json(programs.get("frozen-" + role), binding), "old source role omitted/retargeted: " + role)
    entry = exact_binding(programs["entryTests"])
    require(entry["path"] == roles["entryTests"], "entry test source path differs")
    entry_bytes = reader.read(entry, 1048576)
    expected = {"frozen-" + role: binding["path"] for role, binding in frozen.items()}
    expected.update(own_paths(entry_bytes))
    require(set(programs) == set(expected), "source role set differs")
    # Check the role's declared path before opening the supplied file.
    total, seen = 0, {}
    for role, binding in programs.items():
        require(type(role) is str and re.fullmatch(r"[A-Za-z0-9._-]{1,80}", role)
                and role not in ("__proto__", "prototype", "constructor"), "source role invalid")
        binding = exact_binding(binding)
        logical, digest = binding["path"], binding["sha256"]
        require(logical == expected[role], path_error + role)
        require(logical not in seen or seen[logical] == digest, "source alias conflict")
        raw = entry_bytes if role == "entryTests" else reader.read(binding, 1048576)
        if logical not in seen:
            total += len(raw)
            require(total <= 16 * 1024**2, "unique source byte ceiling")
        seen[logical] = digest
    require(programs["capture"]["sha256"] == "0786d2f24f074fac7f9583abf377b7ee7213778c020340d1963bab0703cd4aba"
            and programs["captureTests"]["sha256"] == "5ea7d83261e1b6ce2675df8edce4cb6ec5e5e299f51f0e97f16db020bc388bbc",
            "frozen codec changed")
    require(hashlib.sha256(Path(auth_file).read_bytes()).hexdigest() == programs["executionAuth"]["sha256"],
            "loaded own auth differs")
    return seen


def snapshot_canonical_program(root, logical, *, expected_path, reader_factory, frozen_plan, maximum):
    """The one actual canonical provenance call, bound by frozen program role."""
    require(logical == expected_path, "unrecognized program snapshot")
    program_reader = reader_factory(root)
    frozen = read_json(program_reader, frozen_plan)
    matches = [exact_binding(b) for b in frozen["programBindings"].values() if b["path"] == logical]
    require(len(matches) == 1, "unique frozen canonical program binding required")
    binding = matches[0]
    raw = program_reader.read(binding, maximum)
    program_reader.unchanged()
    # Program observations stay in the program reader, preserving the existing
    # Data-only closure. Return authentic raw code, never JSON decode it.
    return raw, dict(binding)


def derive_model_metadata(reader, dataset_binding):
    from ecology_regime_execution_auth import derive_model_metadata as neutral_model_factory
    return neutral_model_factory(reader, dataset_binding)


def owned_plan_binding(plan, key, filename):
    binding = exact_binding(plan.get(key))
    require(binding["path"] == plan["outputRoot"] + "/" + filename, "cross Run " + key + " path")
    return binding


def verify_owned_plan_inputs(plan):
    owned_plan_binding(plan, "finalCpuAcceptance", "cpu-acceptance.json")
    owned_plan_binding(plan, "modelBinding", "model-identity.json")
    owned_plan_binding(plan, "dataClosure", "data-closure.json")


def verify_original_dataset(reader, plan, candidate_binding):
    candidate = read_json(reader, candidate_binding)
    for split, count in (("train", 48), ("validation", 8)):
        key = split + "Split"
        require(same_json(plan.get(key), candidate["frozenBindings"][key]), "original split binding differs")
        ids = read_json(reader, plan[key])["sampleIds"]
        require(type(ids) is list and len(ids) == len(set(ids)) == count, "original split count/order differs")
    require(same_json(plan.get("datasetManifest"), candidate["frozenBindings"]["datasetManifest"]), "original64 data binding differs")
    manifest = read_json(reader, plan["datasetManifest"])
    require(len(manifest["identityPayload"]["channelOrder"]) == 23, "23 original spatial channels required")


def verify_frozen_model(reader, plan, reference, *, derive, recompute):
    model = read_json(reader, owned_plan_binding(plan, "modelBinding", "model-identity.json"))
    require(same_json(model, read_json(reader, reference)), "frozen full108 initial model metadata differs")
    if recompute:
        require(same_json(model, derive(reader, plan["datasetManifest"])), "actual fresh model/initial states differ")
    return model


def verify_training_context(context, *, capability, registry_path, load_package, process_identity):
    reader, plan = context.reader, context.plan
    other = load_package(reader, context.package_binding, recompute_model=False)
    require(same_json(other.plan, plan) and same_json(other.package, context.package), "live package/context changed")
    raw, registry_binding = reader.snapshot(registry_path)
    registry = decode(raw)
    active = registry.get("activeExecution")
    require(type(registry.get("registryRevision")) is int and registry["registryRevision"] > 0 and type(active) is dict and
            registry.get("executionState") == active.get("executionState") == "executing" and
            same_json(active.get("programLineage"), plan["programBindings"]), "live active source identity differs")
    identity = {"capabilityVersion": capability, "runId": plan["runId"], "packageId": plan["packageId"]}
    require(all(registry.get(k) == active.get(k) == v for k, v in identity.items()), "cross active execution")
    pid, creation = active.get("processId"), active.get("processStartIdentity")
    require(type(pid) is int and pid > 0 and type(creation) is str and creation and process_identity(pid) == creation, "supervisor PID creation differs")
    identity.update(processId=pid, processStartIdentity=creation)
    lock_binding = exact_binding(active["lock"])
    require(lock_binding["path"] == plan["outputRoot"] + "/execution-lock.json", "same Run immutable lock differs")
    lock = read_json(reader, lock_binding)
    require(lock.get("schemaVersion") == "ai-painter-current-active-execution-lock-v1" and
            matches_control_identity(lock, identity), "same Run immutable lock differs")
    require(same_json(active.get("heartbeat"), {"path": plan["outputRoot"] + "/heartbeat.json", "ttlSeconds": 120}), "heartbeat path/TTL differs")
    reader._heartbeat_expected_identity = dict(identity)
    try:
        heartbeat_raw, _ = reader.snapshot(active["heartbeat"]["path"])
    finally:
        reader._heartbeat_expected_identity = None
    heartbeat = decode(heartbeat_raw)
    require(heartbeat.get("schemaVersion") == "ai-painter-current-active-execution-heartbeat-v1" and
            heartbeat.get("executionState") == "executing" and type(heartbeat.get("ttlSeconds")) is int and heartbeat["ttlSeconds"] == 120 and
            matches_control_identity(heartbeat, identity), "live heartbeat identity differs")
    stamp = datetime.fromisoformat(heartbeat["heartbeatAtUtc"].replace("Z", "+00:00"))
    require(stamp.tzinfo is not None and -300 <= (datetime.now(timezone.utc) - stamp).total_seconds() < 120,
            "live heartbeat stale/future")
    require(reader.mapping.binding(registry_binding) == raw and process_identity(pid) == creation, "registry/process changed")
    return {"status": "live_identity_authenticated_not_qualified", **identity}


def metadata_source_bindings(reader, diagnostic_binding):
    """Index the declared metadata files after checking repeated path identities."""
    diagnostic = reader.json(diagnostic_binding)
    inputs = {}
    for item in diagnostic["inputBindings"]:
        binding = exact_binding(item)
        logical = binding["path"]
        require(logical not in inputs or inputs[logical] == binding, "input source alias conflict")
        inputs[logical] = binding

    metadata = {}
    for row in diagnostic["rows"]:
        if row["split"] not in ("train", "validation"):
            continue
        source = reader.json(row["identity"]["taskPackage"])["sourceBindings"]
        for key in ("realEarthRegionSourcePackage", "seasonSnapshot", "regionalProfile"):
            logical = source[key + "Path"]
            binding = inputs[logical] if key == "realEarthRegionSourcePackage" else exact_binding(
                {"path": logical, "sha256": source[key + "Sha256"]})
            require(logical not in metadata or metadata[logical] == binding, "metadata source alias conflict")
            metadata[logical] = binding
    return metadata

class ClosureMetadataSnapshots:
    """Specialize a profile reader with its declared metadata and canonical program."""

    def __init__(self, root, diagnostic_binding):
        super().__init__(root)
        self._metadata_bindings = metadata_source_bindings(self, diagnostic_binding)

    def snapshot(self, logical):
        if logical == self.canonical_program:
            return self._canonical_snapshot(logical)
        require(logical in self._metadata_bindings, "unbound closure metadata snapshot")
        binding = self._metadata_bindings[logical]
        raw = self.read(binding, CONTROL_JSON_MAX)
        decode_source_json(raw)
        return raw, dict(binding)
