# TD-TRAIN-ENTRY-01-PY: independent terrain-detail identity, inherited frozen algorithms.
"""Own 1.69 quality24 authentication; legacy admission is never called."""
from dataclasses import dataclass
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import sys
import time

# Neutral binding/JSON/process helpers only. Its 1.52 admission functions are unused.
from ecology_evidence_io import (
    owned_plan_binding, verify_original_dataset, verify_owned_plan_inputs,
    snapshot_canonical_program,
    check_heartbeat_content, matches_control_identity, runtime_identity,
    BoundedEvidenceReader, ClosureMetadataSnapshots,
    CONTROL_JSON_MAX, SOURCE_JSON_MAX, decode_source_json, read_json,
    _heartbeat_log, _open_heartbeat_handle, _heartbeat_plain_file,
    _heartbeat_parents, _heartbeat_check_parents,
)
from ecology_regime_execution_auth import exact_binding, decode, same_json, process_identity
from ai_painter.complete_world.ecology_regime_gradient_failure_capture import RuntimeMap, require, MAX_CAPTURE, _file_identity

CAPABILITY = "stage4_mvp256_dry_factorized_ecology_terrain_detail_weight_precision_quality24_v1"
PROFILE = "bounded_ecology_terrain_detail_weight_quality24_v1"
PLAN_SCHEMA = "ecology-terrain-detail-weight-quality-plan-v1"
ROOT_PREFIX = ".runtime/ai-painter/ecology-terrain-detail-weight-quality-executions/"
SELF = "ml/ai-painter/scripts/ecology_terrain_detail_weight_quality_auth_v1.py"
SPECIFICATION = {"path": "docs/game-world-generation/AI_PAINTER_FORMAL_IMPLEMENTATION_SPEC.md",
    "sha256": "792bf647336eb59a3cdbe6b4efbe3e630724e810ba0afa125fb4d7cc350c2e19"}
CANDIDATE = {"path": "data/ai-painter/system-governance/stage4-mvp256-dry-v24-closed-loop-candidate-v1.json",
    "sha256": "ec33965acc69ca6f2e2463a6552d6a560489a8e8d2d21c7de77a7153c7d04566"}
# New model metadata is recomputed by this program and materialized per Run.
# No old static model reference or old component receipt grants this identity.
MODEL_REFERENCE = None
FROZEN_PLAN = {"path": ".runtime/ai-painter/ecology-regime-managed-executions/ecology-managed-t73-20261009075755-execution/ecology-plan.json",
    "sha256": "03d5ec1e68701d03f5a9973c793731d1e3811226ed294e151e5a80bf225ca030"}
ORIGINAL_MANIFEST = {"path": ".runtime/ai-painter/ecology-quality-v1-repair/t-qv12-r1/ns003-original-package.json",
    "sha256": "0551d463b50041b3ca269d1edd927b0e7e2fb9af7f3c3388997eb8eefd0a1cb1"}
ORIGINAL_NATIVE_TESTS = {"path": ".runtime/ai-painter/ecology-quality-v1-repair/t-qv12-r1/ns003-original-native-tests.mjs",
    "sha256": "f5c0a559f5cd1fa915dc0ec4c456bbf58c8edd298596e1a5bd5e6cdf9f93b73b"}
ORIGINAL_REGISTRY = {"path": ".runtime/ai-painter/controller-parallel-20261011/controller-27-next-20261013/interrupted-training-20261013/inputs/original-registry.mjs",
    "sha256": "159d8d7b4e0d425271b0181aba4732e6b2c20efc4211e69583701e124adf488d"}
MANIFEST_ALIAS = "control:ai-painter-ecology-terrain-detail-quality"
MANIFEST_COMMAND = "node scripts/run-ai-painter-ecology-terrain-detail-quality-v1.mjs"
LOCAL_DEPLOYMENT_DEPENDENCY_ROLES = {
    "localOperatorDeploymentManifest": "node_modules/@next/env/package.json",
    "localOperatorDeploymentLoader": "node_modules/@next/env/dist/index.js"}
REGISTRY = ".runtime/ai-painter/current-execution-registry/current.json"
PHASES = {"preflight", "execute", "validate", "review", "adjudicate", "finalize"}
PROGRAM_MAX = 1024**2
CANONICAL_REGION_PROGRAM = "scripts/lib/real-earth-region-governance.mjs"
MODEL_CAPABILITY = "stage4_mvp256_dry_factorized_ecology_terrain_detail_weight_precision_v1"
EXECUTION_POLICY_PATH = "data/ai-painter/system-governance/ai-painter-terrain-detail-weight-quality-execution-policy-v3.json"
EXECUTION_POLICY = {"path": EXECUTION_POLICY_PATH,
    "sha256": "4bea99e243a1f68806eb27f4c4da4cc3aad11c77f58956efbd34e583cb2eb1d2"}
ROLES = {
    "evidenceReader": "ml/ai-painter/scripts/ecology_evidence_io.py", "executionAuth": SELF,
    "decode1Operator": "ml/ai-painter/src/ai_painter/complete_world/decode1_weight_reduction_precision_v1.py",
    "parentDecode1Model": "ml/ai-painter/src/ai_painter/complete_world/object_ecology_decode1_weight_precision_v1.py",
    "parentDecode1Bridge": "ml/ai-painter/src/ai_painter/complete_world/object_ecology_decode1_weight_priority_update_v1.py",
    "executionPolicy": EXECUTION_POLICY_PATH,
    "frozenProjectManifest": ORIGINAL_MANIFEST["path"],
    "currentLegacyNativeTests": "scripts/tests/ai-painter-ecology-owned-native.test.mjs",
    "currentExecutionRegistry": "src/server/ai-painter-current-execution-registry.mjs",
    "terrainDetailOperator": "ml/ai-painter/src/ai_painter/complete_world/terrain_detail_weight_reduction_precision_v1.py",
    "decode1Model": "ml/ai-painter/src/ai_painter/complete_world/object_ecology_terrain_detail_weight_precision_v1.py",
    "decode1Bridge": "ml/ai-painter/src/ai_painter/complete_world/object_ecology_terrain_detail_weight_priority_update_v1.py",
    "decode1CoreTests": "ml/ai-painter/tests/test_ecology_terrain_detail_precision_cpu.py",
    "worker": "ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_quality_worker_v1.py",
    "gpuQualifier": "ml/ai-painter/scripts/qualify_stage4_ecology_terrain_detail_weight_quality_gpu_v1.py",
    "adapter": "scripts/run-ai-painter-ecology-terrain-detail-quality-v1.mjs",
    "packageChain": "scripts/lib/ai-painter-ecology-terrain-detail-quality-package-chain-v1.mjs",
    "registration": "scripts/lib/ai-painter-ecology-terrain-detail-quality-registration-v1.mjs",
    "nativeRunner": "scripts/lib/ai-painter-ecology-terrain-detail-quality-owned-native-v1.mjs",
    "nativeOwnerBuilder": "scripts/lib/ai-painter-ecology-decode1-native-owner-v2.mjs",
    "nativeOwnerSource": "scripts/windows/ai-painter-owned-worker-owner-stream-v2.cs",
    "nativeStreamTests": "scripts/tests/ai-painter-owned-worker-stream-v2.test.mjs",
    "cpuHarness": "ml/ai-painter/tests/test_ecology_terrain_detail_weight_quality_execution_cpu.py",
    "entryTests": "scripts/tests/ai-painter-ecology-terrain-detail-quality-entry.test.mjs",
    "capture": "ml/ai-painter/src/ai_painter/complete_world/ecology_regime_gradient_failure_capture.py",
    "captureTests": "ml/ai-painter/tests/test_ecology_regime_gradient_failure_capture_cpu.py",
    "loop": "ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1.py",
    "loopTests": "ml/ai-painter/tests/test_ecology_terrain_detail_weight_quality_lifecycle_cpu.py",
    "trainingProfile": "ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_training_profile_v1.py",
    "checkpointMetadataSource": "ml/ai-painter/src/ai_painter/complete_world/checkpoint_metadata.py",
    "managedCheckpoint": "ml/ai-painter/src/ai_painter/complete_world/ecology_terrain_detail_weight_checkpoint_v1.py",
    "checkpointTests": "ml/ai-painter/tests/test_ecology_terrain_detail_weight_checkpoint_cpu.py",
    "reviewWorker": "ml/ai-painter/scripts/review_stage4_ecology_terrain_detail_weight_quality_cpu_v1.py",
    "reviewDriver": "scripts/run-ai-painter-ecology-terrain-detail-quality-review-v1.mjs",
    "reviewTests": "ml/ai-painter/tests/test_ecology_terrain_detail_weight_quality_review_cpu.py",
    "ranking": "ml/ai-painter/scripts/ecology_quality_ranking_v1.py",
    "diagnosticLoop": "ml/ai-painter/scripts/painter_stage4_ecology_regime_failure_capture.py",
    "diagnosticLoopTests": "ml/ai-painter/tests/test_ecology_regime_failure_capture_cpu.py",
    "localControl": "scripts/run-ai-painter-local-control-v1.mjs",
    "localPrepareEntry": "scripts/run-ai-painter-local-control-v2.mjs",
    "localPrepare": "scripts/lib/ai-painter-local-prepare-v1.mjs",
    "stopNativeControl": "scripts/lib/ai-painter-owned-stop-native-control-v1.mjs",
    "stopRequest": "scripts/lib/ai-painter-owned-stop-request-v1.mjs",
    "stopExecutionBridge": "scripts/lib/ai-painter-owned-stop-execution-bridge-v1.mjs",
    "stopHandoff": "scripts/lib/ai-painter-owned-stop-handoff-v1.mjs",
    "operatorSession": "src/server/ai-console-control/operator-session.ts",
    "backgroundLauncher": "scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs",
    "storageMapping": "scripts/lib/ai-pet-world-storage.mjs",
    "exactlyOnceSpawn": "scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs"}


_heartbeat_clock = time.monotonic
_heartbeat_pause = time.sleep


def _heartbeat_digest(raw):
    return hashlib.sha256(raw).hexdigest()


class _HeartbeatReplacement(ValueError):
    pass


def _heartbeat_content(raw, scope, expected):
    check_heartbeat_content(raw, scope, expected, CAPABILITY)


def _snapshot_heartbeat(reader, logical, scope, expected=None):
    root = ROOT_PREFIX + scope["runId"]
    require(logical == root + "/heartbeat.json" or
        (logical == root + "/qualification-heartbeat.json" and getattr(reader, "_heartbeat_expected_path", None) == logical),
        "exact own phase heartbeat required")
    started = _heartbeat_clock()
    reasons, parents, operation, path = [], None, "path_before", None
    for attempt in range(1, 4):
        try:
            require(_heartbeat_clock() - started < .100, "heartbeat observation window exhausted")
            operation = "path_before"
            path = reader.path(logical)
            if parents is None:
                parents = _heartbeat_parents(reader, path)
            _heartbeat_check_parents(reader, parents)
            before = path.lstat()
            _heartbeat_plain_file(before)
            operation = "open"
            with _open_heartbeat_handle(path) as stream:
                operation = "handle_before"
                handle_before = os.fstat(stream.fileno())
                _heartbeat_plain_file(handle_before)
                if (before.st_dev, before.st_ino) != (handle_before.st_dev, handle_before.st_ino):
                    _heartbeat_check_parents(reader, parents)
                    current = reader.path(logical).lstat()
                    _heartbeat_plain_file(current)
                    require((current.st_dev, current.st_ino) == (handle_before.st_dev, handle_before.st_ino),
                        "heartbeat open version unproven")
                    raise _HeartbeatReplacement("ordinary heartbeat replaced before open")
                require(_file_identity(before, include_ctime=False) == _file_identity(handle_before, include_ctime=False),
                    "heartbeat in-place change before read")
                operation = "read"
                raw = stream.read(handle_before.st_size + 1)
                operation = "handle_after"
                handle_after = os.fstat(stream.fileno())
                _heartbeat_plain_file(handle_after)
                require(len(raw) == handle_before.st_size and _file_identity(handle_after) == _file_identity(handle_before),
                    "heartbeat in-place change/truncated/growing")
                operation = "content"
                _heartbeat_content(raw, scope, expected)
            operation = "path_after"
            _heartbeat_check_parents(reader, parents)
            current = reader.path(logical).lstat()
            _heartbeat_plain_file(current)
            if (current.st_dev, current.st_ino) != (handle_before.st_dev, handle_before.st_ino):
                raise _HeartbeatReplacement("ordinary heartbeat replaced after read")
            require(_file_identity(current, include_ctime=False) == _file_identity(handle_after, include_ctime=False),
                "heartbeat in-place change after read")
            operation = "hash"
            binding = {"path": logical, "sha256": _heartbeat_digest(raw)}
            require(_heartbeat_clock() - started < .100, "heartbeat observation window exhausted")
            if reasons:
                operation = "observation_log"
                observation = {"schema": "ecology-heartbeat-read-observation-v1", "status": "consistent_read_observed",
                    "logicalPath": logical[:4096], "physicalPath": str(path)[:4096], "attempts": attempt,
                    "elapsedMilliseconds": max(0, (_heartbeat_clock() - started) * 1000),
                    "operation": operation, "errno": None, "winerror": None,
                    "reasons": [*reasons, {"attempt": attempt, "operation": "consistent_read", "reason": "consistent_read",
                        "errno": None, "winerror": None}]}
                record = json.dumps(observation, ensure_ascii=True, separators=(",", ":")) + "\n"
                require(len(record.encode("utf8")) < 16384, "heartbeat observation log byte ceiling")
                require(_heartbeat_clock() - started < .100, "heartbeat observation window exhausted")
                _heartbeat_log(record)
                require(_heartbeat_clock() - started < .100, "heartbeat observation window exhausted")
            return raw, binding
        except BaseException as error:
            reason = "ordinary_path_replacement" if isinstance(error, _HeartbeatReplacement) else "native_sharing" if (
                operation == "open" and getattr(error, "heartbeat_operation", "open") == "open" and
                isinstance(error, OSError) and getattr(error, "winerror", None) in (32, 33)) else "failure"
            reasons.append({"attempt": attempt, "operation": getattr(error, "heartbeat_operation", operation), "reason": reason,
                "errno": getattr(error, "errno", None), "winerror": getattr(error, "winerror", None)})
            elapsed = _heartbeat_clock() - started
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
            _heartbeat_pause(min(.010, max(0, .100 - elapsed)))


class Reader(BoundedEvidenceReader):
    def __init__(self, root):
        super().__init__(root, RuntimeMap)

    def read(self, binding, maximum=MAX_CAPTURE):
        return self._read_binding(binding, maximum, _file_identity)

    def snapshot(self, logical):
        if logical == CANONICAL_REGION_PROGRAM:
            return _snapshot_canonical_program(self.root, logical)
        source = self._source_snapshot_bindings.get(logical)
        if source is not None:
            # This index is installed only after actual data-closure recomputation
            # and binding verification. Neither observed reads nor suffixes grant it.
            self.read(self._source_snapshot_scope["dataClosure"], CONTROL_JSON_MAX)
            raw = self.read(source, SOURCE_JSON_MAX)
            decode_source_json(raw)
            return raw, dict(source)
        path = self.path(logical)
        require(logical == REGISTRY or (self._source_snapshot_scope is not None and
                (logical == ROOT_PREFIX + self._source_snapshot_scope["runId"] + "/heartbeat.json" or
                 (logical == ROOT_PREFIX + self._source_snapshot_scope["runId"] + "/qualification-heartbeat.json"
                  and getattr(self, "_heartbeat_expected_path", None) == logical))),
                "snapshot outside verified source/known control")
        if logical != REGISTRY:
            return _snapshot_heartbeat(self, logical, self._source_snapshot_scope,
                getattr(self, "_heartbeat_expected_identity", None))
        before = path.lstat()
        require(stat.S_ISREG(before.st_mode) and 0 <= before.st_size <= CONTROL_JSON_MAX, "mutable JSON byte ceiling")
        with path.open("rb") as stream:
            raw = stream.read(before.st_size + 1)
        require(len(raw) <= before.st_size, "mutable JSON grew")
        binding = {"path": logical, "sha256": hashlib.sha256(raw).hexdigest()}
        verified = self.mapping.binding(binding, maximum=before.st_size)
        after = self.path(logical).lstat()
        require(_file_identity(after) == _file_identity(before) and after.st_mode == before.st_mode,
                "mutable file changed across bounded snapshot")
        return verified, binding


def _snapshot_canonical_program(root, logical):
    return snapshot_canonical_program(root, logical, expected_path=CANONICAL_REGION_PROGRAM,
                                      reader_factory=Reader, frozen_plan=FROZEN_PLAN, maximum=PROGRAM_MAX)


def configuration(reader):
    from ai_painter.complete_world import ecology_terrain_detail_weight_checkpoint_v1 as checkpoint
    return checkpoint.derive_configuration(reader, CANDIDATE, SPECIFICATION)


def _manifest_semantic_transition(original_raw, current_raw):
    original, current = decode(original_raw), decode(current_raw)
    require(type(original) is dict and type(current) is dict and type(original.get("scripts")) is dict
        and type(current.get("scripts")) is dict, "exact manifest/scripts objects required")
    require(MANIFEST_ALIAS not in original["scripts"] and current["scripts"].get(MANIFEST_ALIAS) == MANIFEST_COMMAND,
            "exact terrain-detail npm alias required")
    prior_alias = "control:ai-painter-ecology-decode1-quality"
    prior_command = "node scripts/run-ai-painter-ecology-decode1-quality-v1.mjs"
    require(prior_alias not in original["scripts"] and current["scripts"].get(prior_alias) == prior_command,
            "exact prior decode1 alias addition required")
    reduced = {**current, "scripts": {key: value for key, value in current["scripts"].items()
        if key not in (MANIFEST_ALIAS, prior_alias)}}
    require(same_json(reduced, original), "manifest differs beyond the two exact alias additions")


def historical_source_binding(role, binding):
    if role != "source-19":
        return historical_native_test_binding(role, binding)
    require(same_json(binding, {"path": ROLES["currentExecutionRegistry"], "sha256": ORIGINAL_REGISTRY["sha256"]}),
            "exact historical registry source required")
    return ORIGINAL_REGISTRY


def historical_native_test_binding(role, binding):
    if role not in ("source-151", "nativeTests"):
        return binding
    require(same_json(binding, {"path": ROLES["currentLegacyNativeTests"], "sha256": ORIGINAL_NATIVE_TESTS["sha256"]}),
            "exact historical native test role required")
    return ORIGINAL_NATIVE_TESTS


def verify_native_test_rename(original, current):
    baseline = original.decode("utf-8").replace("\r\n", "\n")
    updated = current.decode("utf-8").replace("\r\n", "\n")
    require(len(re.findall(r"\bmodule\b", baseline)) == 4, "exact four legacy test identifiers required")
    require(updated == re.sub(r"\bmodule\b", "nativeModule", baseline), "native test change beyond identifier rename")


def verify_programs(reader, programs):
    require(type(programs) is dict and 1 <= len(programs) <= 256 and
        set(ROLES) | set(LOCAL_DEPLOYMENT_DEPENDENCY_ROLES) <= set(programs), "full own source roles required")
    frozen = read_json(reader, FROZEN_PLAN)["programBindings"]
    require(len(frozen) == 179, "original179 source closure differs")
    for role, binding in frozen.items():
        if role == "source-137":
            require(same_json(binding, {"path": "package.json", "sha256": ORIGINAL_MANIFEST["sha256"]}),
                    "original source137 manifest identity differs")
            current = exact_binding(programs.get("frozen-" + role))
            require(current["path"] == "package.json", "source137 path cannot change")
            _manifest_semantic_transition(reader.read(ORIGINAL_MANIFEST, PROGRAM_MAX), reader.read(current, PROGRAM_MAX))
        else:
            require(same_json(programs.get("frozen-" + role), historical_source_binding(role, binding)),
                    "old source role omitted/retargeted: " + role)
    verify_native_test_rename(reader.read(ORIGINAL_NATIVE_TESTS, PROGRAM_MAX),
                             reader.read(exact_binding(programs.get("currentLegacyNativeTests")), PROGRAM_MAX))
    total, seen = 0, {}
    for role, binding in programs.items():
        require(type(role) is str and re.fullmatch(r"[A-Za-z0-9._-]{1,80}", role) and
                role not in ("__proto__", "prototype", "constructor"), "source role invalid")
        raw = reader.read(exact_binding(binding), 1048576)
        require(binding["path"] not in seen or seen[binding["path"]] == binding["sha256"], "source alias conflict")
        if binding["path"] not in seen:
            total += len(raw)
        seen[binding["path"]] = binding["sha256"]
        require(total <= 16 * 1024**2, "unique source byte ceiling")
    for role, logical in ROLES.items():
        require(programs[role]["path"] == logical, "own source path differs: " + role)
    require(same_json(programs["executionPolicy"], EXECUTION_POLICY), "current policy binding differs")
    for role, logical in LOCAL_DEPLOYMENT_DEPENDENCY_ROLES.items():
        require(programs[role]["path"] == logical, "deployment source path differs: " + role)
    require(programs["capture"]["sha256"] == "0786d2f24f074fac7f9583abf377b7ee7213778c020340d1963bab0703cd4aba" and
            programs["captureTests"]["sha256"] == "5ea7d83261e1b6ce2675df8edce4cb6ec5e5e299f51f0e97f16db020bc388bbc", "frozen codec changed")
    require(hashlib.sha256(Path(__file__).read_bytes()).hexdigest() == programs["executionAuth"]["sha256"], "loaded own auth differs")
    return seen


def derive_model_metadata(reader, dataset_binding):
    import painter_stage4_ecology_terrain_detail_weight_training_profile_v1 as profile
    from ai_painter.complete_world.object_ecology_terrain_detail_weight_precision_v1 import ARCHITECTURE, NUMERIC_RULE
    manifest = read_json(reader, dataset_binding)
    model, critic = profile.fresh_networks(manifest["identityPayload"]["channelOrder"])
    graph = [{"name": name, "shape": list(value.shape), "elements": value.numel(), "dtype": str(value.dtype)}
             for name, value in model.named_parameters()]
    require(len(graph) == 108 and sum(row["elements"] for row in graph) == 2242687, "new actual108 graph differs")
    require(graph[60] == {"name": "core.core.terrain.full_resolution_detail.layers.3.weight",
        "shape": [48, 48, 3, 3], "elements": 20736, "dtype": "torch.float32"}, "actual target60 graph differs")
    return {"capabilityVersion": CAPABILITY, "modelCapabilityVersion": profile.MODEL_CAPABILITY,
        "architecture": ARCHITECTURE, "numericRule": NUMERIC_RULE, "graph": graph,
        "initialState": {"generator": profile.core.cpu.state_hash(model), "discriminator": profile.core.cpu.state_hash(critic)}}


def verify_model(reader, plan, *, recompute=True):
    model = read_json(reader, owned_plan_binding(plan, "modelBinding", "model-identity.json"))
    # A caller's recompute=False is not evidence; actual fresh identity is always checked.
    require(same_json(model, derive_model_metadata(reader, plan["datasetManifest"])), "actual new fresh model/initial states differ")
    return model


class _ClosureMetadataReader(ClosureMetadataSnapshots, Reader):
    canonical_program = CANONICAL_REGION_PROGRAM

    def _canonical_snapshot(self, logical):
        return _snapshot_canonical_program(self.root, logical)


def derive_data_closure(root):
    from diagnose_stage4_mvp256_dry_appearance_regime_gradient_cpu import DIAGNOSTIC, CONDITION
    import painter_stage4_ecology_terrain_detail_weight_training_profile_v1 as profile
    reader = _ClosureMetadataReader(root, DIAGNOSTIC)
    metadata = profile.prepare_metadata(reader, DIAGNOSTIC, CONDITION, collect_train_assets=True)
    # Bind only the eight original validation fact manifests. These are source
    # metadata, not target RGB; snapshot permission still comes from recomputing
    # and verifying the complete immutable closure in verify_data_closure.
    visual_paths = set()
    for ordinal, sid in enumerate(metadata["splitSampleIds"]["validation"]):
        identity = metadata["records"][("validation", ordinal)]["identity"]
        binding = exact_binding(identity["visualFactManifestFile"])
        pack = reader.json(identity["conditionPack"])
        task = reader.json(identity["taskPackage"])
        require(identity["split"] == "validation" and identity["sampleId"] == sid and
                binding["path"] not in visual_paths and
                binding["path"] == pack["sourceBindings"]["visualFactManifestPath"] ==
                task["sourceBindings"]["visualFactManifestPath"], "validation visual source differs")
        visual = decode_source_json(reader.read(binding, SOURCE_JSON_MAX))
        require(visual["worldId"] == identity["worldId"] == pack["worldId"] == task["worldId"] and
                visual["tick"] == identity["tick"] == pack["tick"] == task["tick"] and
                visual["manifestId"] == pack["visualFactManifestId"] and
                visual["manifestSha256"] == identity["visualFactManifestContentSha256"] ==
                pack["visualFactManifestSha256"] == task["sourceBindings"]["visualFactManifestSha256"],
                "validation visual identity differs")
        visual_paths.add(binding["path"])
    require(len(visual_paths) == 8, "fixed validation visual count differs")
    reader.unchanged()
    return {"schema": "ecology-terrain-detail-weight-quality-data-closure-v1",
        "splitSampleIds": metadata["splitSampleIds"], "metadataCounts": metadata["metadataCounts"],
        "validationRgbRead": False, "challengeContentRead": False, "regressionContentRead": False,
        "bindings": [{"path": p, "sha256": sha} for p, sha in sorted(reader.observed.items())]}


def verify_data_closure(reader, plan, *, recompute=True):
    require(plan.get("outputRoot") == ROOT_PREFIX + plan["runId"] and
            plan["dataClosure"]["path"] == plan["outputRoot"] + "/data-closure.json", "cross Run data closure path")
    scope = {"runId": plan["runId"], "packageId": plan["packageId"], "dataClosure": exact_binding(plan["dataClosure"])}
    if type(reader) is Reader and reader._source_snapshot_scope is not None:
        require(same_json(reader._source_snapshot_scope, scope), "cross Run source snapshot scope")
    closure = read_json(reader, plan["dataClosure"])
    require(closure.get("schema") == "ecology-terrain-detail-weight-quality-data-closure-v1" and
            same_json(closure.get("metadataCounts"), {"train": 48, "validation": 8}) and
            all(closure.get(k) is False for k in ("validationRgbRead", "challengeContentRead", "regressionContentRead")), "data closure policy differs")
    bindings = closure.get("bindings")
    require(type(bindings) is list and 1 <= len(bindings) <= 8192 and len({b["path"] for b in bindings}) == len(bindings), "data closure members differ")
    if recompute:
        require(same_json(closure, derive_data_closure(reader.root)), "actual source/data closure differs")
    for b in bindings:
        reader.read(b)
    for split in ("train", "validation"):
        require(closure["splitSampleIds"][split] == read_json(reader, plan[split + "Split"])["sampleIds"], "data split/order differs")
    if type(reader) is Reader and recompute:
        reader.read(scope["dataClosure"], CONTROL_JSON_MAX)
        reader._source_snapshot_scope = scope
        reader._source_snapshot_bindings = {b["path"]: exact_binding(b) for b in bindings}
    return closure


def validate_plan(reader, plan, *, recompute_model=True):
    require(plan.get("schema") == PLAN_SCHEMA and plan.get("executionProfile") == PROFILE and
            plan.get("executionMode") == "bounded-quality-training" and plan.get("capabilityVersion") == CAPABILITY,
            "own diagnostic plan required; old plan forbidden")
    for key in ("runId", "packageId"):
        require(type(plan.get(key)) is str and re.fullmatch(r"[a-z0-9][a-z0-9-]{7,127}", plan[key]), "Run/package ID invalid")
    require(plan["runId"] != plan["packageId"] and plan.get("outputRoot") == ROOT_PREFIX + plan["runId"] and
            plan.get("historicalCheckpointMayInitialize") is False and plan.get("trainingRestartAllowed") is False and
            "resourcePolicy" not in plan and "effectiveExecutionCeiling" not in plan and
            "resourceSuccessor" not in plan, "diagnostic identity/retry/resource differs")
    verify_owned_plan_inputs(plan)
    require(same_json(plan.get("configuration"), configuration(reader)) and
            same_json(plan.get("formalSpecification"), SPECIFICATION) and same_json(plan.get("sourceCandidate"), CANDIDATE), "own configuration differs")
    verify_original_dataset(reader, plan, CANDIDATE)
    verify_programs(reader, plan["programBindings"])
    verify_model(reader, plan, recompute=recompute_model)
    verify_data_closure(reader, plan, recompute=recompute_model)
    require(same_json(plan.get("runtimeIdentity"), runtime_identity(reader.root)), "actual Python/Node runtime identity differs")
    return plan


@dataclass(frozen=True)
class Context:
    reader: object
    package_binding: dict
    package: dict
    plan: dict


def load_execution_package(reader, binding, *, recompute_model=True):
    package = read_json(reader, binding)
    require(package.get("schemaVersion") == "ai-painter-autonomous-closed-loop-package-v1" and
            package.get("capabilityVersion") == CAPABILITY and package.get("ownerAuthorizationRequired") is False and
            package.get("ownerInStateMachine") is False and type(package.get("maxInfrastructureRecoveryAttempts")) is int and
            package["maxInfrastructureRecoveryAttempts"] == 0, "own standard diagnostic package required")
    inputs = package.get("inputEvidence")
    require(type(inputs) is list and 1 <= len(inputs) <= 512 and len({b["path"] for b in inputs}) == len(inputs), "package input closure differs")
    plans = [b for b in inputs if b["path"].endswith("/quality-plan.json")]
    require(len(plans) == 1, "one own diagnostic plan required")
    plan = validate_plan(reader, read_json(reader, plans[0]), recompute_model=recompute_model)
    require(binding["path"] == ".runtime/ai-painter/autonomous-closed-loop-packages/" + plan["packageId"] + "/package.json" and
            package.get("packageIdentity") == plan["packageId"] and package.get("outputRoot") == plan["outputRoot"] and
            plans[0]["path"] == plan["outputRoot"] + "/quality-plan.json", "cross Run/package prohibited")
    required = [SPECIFICATION, EXECUTION_POLICY, CANDIDATE, FROZEN_PLAN, plan["modelBinding"],
                plan["datasetManifest"], plan["trainSplit"], plan["validationSplit"], plan["finalCpuAcceptance"], plan["dataClosure"]]
    require(all(any(same_json(b, item) for b in inputs) for item in required), "required authority/CPU/model/data input omitted")
    require(same_json(package.get("programLineage"), {k: v["sha256"] for k, v in plan["programBindings"].items()}), "package source roles differ")
    phases = package.get("phaseAdapters")
    require(type(phases) is dict and set(phases) == PHASES, "six existing phases required")
    for phase, adapter in phases.items():
        require(same_json(adapter, {"kind": "project_module_export", "path": ROLES["adapter"],
                "sha256": plan["programBindings"]["adapter"]["sha256"], "exportName": phase}), "phase source differs")
    for item in inputs:
        reader.read(item)
    reader.unchanged()
    return Context(reader, dict(binding), package, plan)


def verify_live_context(context, *, expected_phase="training"):
    reader, plan = context.reader, context.plan
    other = load_execution_package(reader, context.package_binding, recompute_model=False)
    require(same_json(other.plan, plan) and same_json(other.package, context.package), "live package/context changed")
    raw, registry_binding = reader.snapshot(REGISTRY)
    registry = decode(raw)
    active = registry.get("activeExecution")
    require(type(registry.get("registryRevision")) is int and registry["registryRevision"] > 0 and type(active) is dict and
            registry.get("executionState") == active.get("executionState") == "executing" and
            same_json(active.get("programLineage"), plan["programBindings"]), "live active source identity differs")
    identity = {"capabilityVersion": CAPABILITY, "runId": plan["runId"], "packageId": plan["packageId"]}
    require(all(registry.get(k) == active.get(k) == v for k, v in identity.items()), "cross active execution")
    pid, creation = active.get("processId"), active.get("processStartIdentity")
    require(type(pid) is int and pid > 0 and type(creation) is str and creation and process_identity(pid) == creation, "supervisor PID creation differs")
    identity.update(processId=pid, processStartIdentity=creation)
    lock_binding = exact_binding(active["lock"])
    lock_path = lock_binding["path"]
    require(lock_path in (plan["outputRoot"] + "/execution-lock.json", plan["outputRoot"] + "/qualification-lock.json"), "exact own phase lock required")
    phase = "qualification" if lock_path.endswith("/qualification-lock.json") else "training"
    require(expected_phase is None or phase == expected_phase, "wrong execution phase for action")
    lock = read_json(reader, lock_binding)
    heartbeat_path = plan["outputRoot"] + ("/qualification-heartbeat.json" if phase == "qualification" else "/heartbeat.json")
    require(
            lock.get("schemaVersion") == "ai-painter-current-active-execution-lock-v1" and
            matches_control_identity(lock, identity), "same Run immutable lock differs")
    require(same_json(active.get("heartbeat"), {"path": heartbeat_path, "ttlSeconds": 120}), "heartbeat phase path/TTL differs")
    reader._heartbeat_expected_identity = dict(identity)
    reader._heartbeat_expected_path = heartbeat_path
    try:
        heartbeat_raw, _ = reader.snapshot(active["heartbeat"]["path"])
    finally:
        reader._heartbeat_expected_identity = None
        reader._heartbeat_expected_path = None
    heartbeat = decode(heartbeat_raw)
    require(heartbeat.get("schemaVersion") == "ai-painter-current-active-execution-heartbeat-v1" and
            heartbeat.get("executionState") == "executing" and type(heartbeat.get("ttlSeconds")) is int and heartbeat["ttlSeconds"] == 120 and
            matches_control_identity(heartbeat, identity), "live heartbeat identity differs")
    stamp = datetime.fromisoformat(heartbeat["heartbeatAtUtc"].replace("Z", "+00:00"))
    require(stamp.tzinfo is not None and -300 <= (datetime.now(timezone.utc) - stamp).total_seconds() < 120,
            "live heartbeat stale/future")
    require(reader.mapping.binding(registry_binding) == raw and process_identity(pid) == creation, "registry/process changed")
    return {"status": "live_identity_authenticated_not_qualified", "executionPhase": phase, **identity}
