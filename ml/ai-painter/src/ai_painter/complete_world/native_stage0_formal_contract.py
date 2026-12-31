"""Fixed local Stage0 execution domain, ticket and immutable boundary checks."""
from datetime import datetime, timezone
import hashlib
import json
import os
import shutil
from pathlib import Path
import sys
import threading
import time

ROOT = Path(__file__).resolve().parents[5]
WORK = ROOT / ".runtime/ai-painter/controller-repair-reviews/native-stage0-formal-training-229-20261103"
RUN_ID = "stage0-native-256-formal-229"
CONTRAST_RUN = "stage0-native-256-support-structure-v17"
STEM_BIAS_RUN = "stage0-native-256-support-structure-v18"
STEM_NORM_RUN = "stage0-native-256-support-structure-v19"
TERRAIN_INPUT_RUN = "stage0-native-256-support-structure-v20"
TERRAIN_BIAS_RUN = "stage0-native-256-support-structure-v21"
TERRAIN_WEIGHT_RUN = "stage0-native-256-support-structure-v22"
RESOURCE_EVIDENCE_RUN = "stage0-native-256-support-structure-v23"
HOST_ADMISSION_RUN = "stage0-native-256-support-structure-v24"
ORDERED_ADJOINT_RUN = "stage0-native-256-support-structure-v25"
DECODER_WEIGHT_RUN = "stage0-native-256-support-structure-v26"
CLOCK_CHECK_RUN = "stage0-native-256-support-structure-v27"
PAIRED_NORM_RUN = "stage0-native-256-support-structure-v28"
PAIRED_CONV_RUN = "stage0-native-256-support-structure-v29"
WORKER_ENTRY_RUN = "stage0-native-256-support-structure-v30"
PAIRED_CONV_RUNS = (PAIRED_CONV_RUN, WORKER_ENTRY_RUN)
PAIRED_NORM_RUNS = (PAIRED_NORM_RUN, *PAIRED_CONV_RUNS)
DECODER_WEIGHT_RUNS = (DECODER_WEIGHT_RUN, CLOCK_CHECK_RUN, *PAIRED_NORM_RUNS)
ORDERED_ADJOINT_RUNS = (ORDERED_ADJOINT_RUN, *DECODER_WEIGHT_RUNS)
HOST_ADMISSION_RUNS = (HOST_ADMISSION_RUN, *ORDERED_ADJOINT_RUNS)
TERRAIN_WEIGHT_RUNS = (TERRAIN_WEIGHT_RUN, RESOURCE_EVIDENCE_RUN, *HOST_ADMISSION_RUNS)
TERRAIN_BIAS_RUNS = (TERRAIN_BIAS_RUN, *TERRAIN_WEIGHT_RUNS)
TERRAIN_INPUT_RUNS = (TERRAIN_INPUT_RUN, *TERRAIN_BIAS_RUNS)
STEM_NORM_RUNS = (STEM_NORM_RUN, *TERRAIN_INPUT_RUNS)
STEM_REDUCTION_RUNS = (STEM_BIAS_RUN, *STEM_NORM_RUNS)
CONTRAST_RUNS = (CONTRAST_RUN, *STEM_REDUCTION_RUNS)
CONTRAST_MODEL = "terrain_ecology_native_terrain_contrast_v1"
ORIGINAL_MODEL = "terrain_ecology_native_recomputed_stage_v1"


def registered_model(run_id):
    return CONTRAST_MODEL if run_id in CONTRAST_RUNS else ORIGINAL_MODEL


RUN = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / RUN_ID
CPU_RUN = WORK / "service/cpu-fixture"
POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v1.json"
ACTIVE = ROOT / ".runtime/ai-painter/owned-worker-guards/active.json"
MIB = 2**20
WRITE_LOCK = threading.RLock()
CONTINUATION = None
CONTINUATION_BASE = None
V30_RECOVERY_ID = "owner-1689"
V30_ATTEMPTS = tuple(f"{V30_RECOVERY_ID}-{n}" for n in (0, 1, 2, 3, "review"))
V30_STORAGE = None
V30_EVIDENCE = ROOT / ".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v30-1689"
V30_CONTRACT = POLICY.with_name("ai-painter-native-stage0-formal-recovery-v30-1689.json")
NUMERIC_ID = "owner-1699-r4"
NUMERIC_REVISION = "v30-numeric-r4"
NUMERIC_ROOT = V30_EVIDENCE.with_name("v30-1699-r3")
NUMERIC_CONTRACT = V30_CONTRACT.with_name("ai-painter-native-stage0-formal-recovery-v30-1699-r4-direct.json")
NUMERIC_PHASES = ("replay-r4-direct", "migrate", "reload")
NUMERIC_BASE = RUN.with_name(WORKER_ENTRY_RUN)
NUMERIC_PRIOR = NUMERIC_BASE / "continuations/owner-1699"
NUMERIC_PUBLIC_KEY = ROOT / ".runtime/ai-painter/machine-keys/native-stage0-formal-recovery-v30/public-key.pem"
numeric_qualification = False


def numeric_recovery():
    return CONTINUATION is not None and CONTINUATION.get("executionId") == NUMERIC_ID


def v30_recovery():
    return CONTINUATION is not None and CONTINUATION.get("executionId") in (V30_RECOVERY_ID, NUMERIC_ID)


def segment_folder(root, number):
    if CONTINUATION is not None and root == RUN and number <= CONTINUATION["sealedSegments"]:
        root = CONTINUATION_BASE
        if numeric_recovery() and number > 35:
            root = NUMERIC_PRIOR
        elif numeric_recovery() and number > 15:
            root = root / "continuations/owner-1689"
        elif v30_recovery() and number > 1:
            root = root / "continuations/owner-1683"
    return root / "segments" / f"{number:02d}"


def clock_replacement():
    # The same immutable opening and cumulative budget cover a separately
    # signed replacement. The controller verifies the signature before launch.
    accepted = read(RUN / "events/accepted-owner-1689-1.json")
    pin = accepted["replacement"]
    body = read(bound(pin, RUN / "replacements/owner-1689-1.json"))["body"]
    failed = read(bound(body["failedTerminal"], RUN / "terminal.json"))
    need(body["failedTerminal"]["sha256"] == "c41707faa497677ff244a28f2a08b64bbc14a52511b6e4d1383fbbe228e08e1e"
         and failed["status"] == "failed_closed" and failed["sealedPairs"] == accepted["startPair"] == 768
         and accepted["eventId"] == "accepted-owner-1689-1" and accepted["runId"] == WORKER_ENTRY_RUN
         and body["attemptId"] == "owner-1689-1" and body["segment"] == 33
         and body["permit"] == binding(V30_EVIDENCE / "formal-dispatch.json")
         and body["resourceLedger"] == binding(V30_EVIDENCE / "resource-ledger-v1.json")
         and body["previous"] == accepted["previous"] == {"receipt": failed["lastSealed"], "checkpoint": failed["mostRecentSealedCheckpoint"]}
         and body["rootCause"]["record"] == 4431 and not (RUN / "replacements/owner-1689-1-terminal.json").exists(),
         "unbound clock replacement")
    return body


def execution_programs(policy):
    if CONTINUATION is None:
        return policy["programs"]
    changes = {entry["before"]["path"]: entry for entry in CONTINUATION["publicationRepairs"]}
    programs = []
    for original in policy["programs"]:
        change = changes.pop(original["path"], None)
        if change:
            need(original == change["before"] and change["after"]["path"] == original["path"], "continuation source identity")
        programs.append(change["after"] if change else original)
    need(not changes, "unknown continuation source")
    if CONTINUATION.get("executionId") in ("owner-1683", V30_RECOVERY_ID, NUMERIC_ID):
        programs.extend(CONTINUATION["additionalPrograms"])
    if v30_recovery() and not numeric_recovery() and (RUN / "terminal.json").exists():
        active = clock_replacement()["programs"]
        allowed = {"scripts/lib/native-stage0-formal-service.mjs", "scripts/lib/native-stage0-formal-recovery-v30.mjs",
                   "scripts/lib/native-stage0-formal-continuity.mjs", "ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_contract.py"}
        need(len(active) == len(programs) and all(a["path"] == b["path"] and (a == b or a["path"] in allowed)
                                                  for a, b in zip(active, programs)), "replacement changed frozen program")
        return active
    return programs


def need(value, reason):
    if not value:
        raise ValueError("native_stage0_formal/" + reason)


def now():
    return datetime.now(timezone.utc).isoformat()


def timestamp(text):
    value = datetime.fromisoformat(text.replace("Z", "+00:00"))
    need(value.tzinfo is not None, "UTC timestamp missing offset")
    return value.timestamp()


def encoded(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


_incoming = None


def bind_incoming(root, phase, area):
    global _incoming
    need(root == _natural_bound and root in (_NATURAL_PAIRED, _NATURAL_TIMING)
         and _incoming is None and area.parent.parent == root and area.name == phase
         and area.is_dir() and not any(area.iterdir()), "invalid output area")
    _incoming = (root, root/phase, area)


def staged_path(path):
    if _incoming is not None:
        root, stage, area = _incoming
        if path.is_relative_to(stage) and path.name not in ("ticket.json","dispatch-intent.json","cancel"):
            return area/path.relative_to(stage)
        if path.is_relative_to(root/"images"):
            return area/path.relative_to(root)
    return path


def receipt_path(path):
    if _incoming is not None:
        root, stage, area = _incoming
        if path.is_relative_to(area/"images"):
            return root/path.relative_to(area)
        if path.is_relative_to(area):
            return stage/path.relative_to(area)
    return path


def read(path, limit=2*MIB):
    path = staged_path(path)
    need(path.is_file() and path.stat().st_size <= limit, "missing or oversized " + path.name)
    return json.loads(path.read_bytes())


def binding(path):
    path = staged_path(path)
    with path.open("rb") as stream:
        digest = hashlib.file_digest(stream, "sha256").hexdigest()
    return {"path": receipt_path(path).relative_to(ROOT).as_posix(), "sha256": digest, "bytes": path.stat().st_size}


def bound(ref, expected):
    need(type(ref) is dict and ref == binding(expected), "immutable reference changed: " + expected.name)
    return staged_path(expected)


def signed_numeric(path, digest):
    """Require the original controller key as well as a Job command binding."""
    from base64 import b64decode
    from cryptography.hazmat.primitives.serialization import load_pem_public_key
    raw = path.read_bytes()
    key = NUMERIC_PUBLIC_KEY.read_bytes()
    need(len(raw) <= 2*MIB and hashlib.sha256(raw).hexdigest() == digest and
         hashlib.sha256(key).hexdigest() == "6fc3214925aa8eb3c26d4d889986af99285103d3837a73a05c086daf15d6cdc9",
         "V30 numeric signature identity")
    envelope = json.loads(raw)
    message = json.dumps(envelope["body"], separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()
    load_pem_public_key(key).verify(b64decode(envelope["signature"], validate=True), message)
    return envelope["body"]


def numeric_programs(programs, policy):
    required = {p["path"] for p in policy["programs"] if p["path"].startswith("ml/ai-painter/") and p["path"].endswith(".py")}
    required.add("ml/ai-painter/src/ai_painter/complete_world/native_stage0_numeric_v30.py")
    need(required <= {p["path"] for p in programs}, "V30 numeric program closure")
    for item in programs:
        path = ROOT / item["path"]
        need(path.is_relative_to(ROOT) and ".." not in path.parts and binding(path)["sha256"] == item["sha256"]
             and ("bytes" not in item or item["bytes"] == path.stat().st_size), "numeric source changed " + item["path"])


def numeric_anchor():
    contract = read(NUMERIC_CONTRACT)
    need(binding(NUMERIC_CONTRACT)["sha256"] == "86abaf39bb7f9f045cb356a0b2eb905c0630a613ffca1ac6e70ecff058f350ff"
         and contract["authority"]["sha256"] == "9c6f9c45355311e3f842ed29f2018c4110e1eaf363cc2f1f014e0b8b6c1f9355",
         "V30 r3 contract identity")
    bound(contract["authority"], NUMERIC_ROOT.with_name("v30-1699")/"owner.json")
    terminal = read(bound(contract["oldTerminal"], NUMERIC_PRIOR / "terminal.json"))
    prior = signed_numeric(bound(contract["prior"], NUMERIC_ROOT.with_name("v30-1699")/"formal-dispatch.json"),
                           contract["prior"]["sha256"])
    need(prior["numericRevision"] == "v30-numeric-r2" and prior["executionId"] == "owner-1699"
         and terminal["lastSealed"] == contract["seal"], "V30 predecessor binding")
    folder = NUMERIC_PRIOR / "segments/45"
    seal = read(bound(terminal["lastSealed"], folder/"seal.json"))
    result = read(bound(seal["result"], folder/"result.json"))
    job = read(bound(seal["ownership"], folder/"ownership.json"))
    rc = job["receipt"]
    need(terminal["status"] == "failed_closed" and terminal["sealedPairs"] == seal["endPair"] == 1080
         and terminal["mostRecentSealedCheckpoint"] == contract["checkpoint"] == seal["checkpoint"] == result["checkpoint"]
         and seal["stateDigest"] == result["stateDigest"] and result["counts"] == {"generator":1080, "discriminator":1080}
         and job["ok"] and rc["ownerClosed"] and rc["guardReleaseConfirmed"] and rc["cleanupConfirmed"]
         and rc["proof"]["rootPid"] == result["workerPid"] == seal["workerPid"]
         and rc["proof"]["exitCode"] == rc["proof"]["activeProcessesAfterCleanup"] == 0, "V30 1080 sealed parent")
    bound(contract["checkpoint"], folder/"recovery.pt")
    return terminal["lastSealed"], seal


def numeric_ticket(phase, digest, policy):
    need(phase in NUMERIC_PHASES and CONTINUATION is None, "V30 isolated phase")
    folder = NUMERIC_ROOT/phase
    t = signed_numeric(folder/"ticket.json", digest)
    contract = read(bound(t["contract"], NUMERIC_CONTRACT))
    need(contract["revision"] == NUMERIC_REVISION and
         t["contract"]["sha256"] == "86abaf39bb7f9f045cb356a0b2eb905c0630a613ffca1ac6e70ecff058f350ff", "V30 repair protocol")
    issued, deadline = timestamp(t["issuedAtUtc"]), timestamp(t["deadlineUtc"])
    need(t["runId"] == WORKER_ENTRY_RUN and t["phase"] == phase and t["revision"] == NUMERIC_REVISION
         and t["domain"] == "WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30-1699/isolated"
         and contract["authority"] == t["owner"] and contract["ledger"] == t["resourceLedger"]
         and t["policy"] == binding(policy) and t["owner"] == binding(NUMERIC_ROOT.with_name("v30-1699")/"owner.json")
         and t["policy"]["sha256"] == "a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d"
         and issued <= time.time() < deadline and deadline-issued <= min(840, contract["phases"][phase])+.001
         and not (folder/"result.json").exists() and not (folder/"terminal.json").exists()
         and not (NUMERIC_ROOT/"stop.json").exists(), "V30 isolation ticket identity or window")
    ledger = ROOT / t["resourceLedger"]["path"]
    need(ledger.parent == NUMERIC_ROOT, "V30 isolated ledger path")
    budget = read(bound(t["resourceLedger"], ledger))
    numeric_budget(budget)
    need(deadline <= min(timestamp(budget["window"]["hardEnd"]), timestamp(budget["window"]["origin"])+86400),
         "V30 numerical window")
    prior, seal = numeric_anchor()
    failed = NUMERIC_PRIOR / "segments/46"
    need(binding(failed/"pair-failure.json")["sha256"] == "07088cce87e88b914cb29031367393c220666b0593c6bbf54b51a34047a3efe8"
         and t["previous"] == prior and t["checkpoint"] == seal["checkpoint"]
         and t["failure"] == read(failed/"pair-failure.json")["prePairState"], "V30 failed state or parent changed")
    bound(t["failure"], failed/"failed-pre-pair.pt")
    numeric_programs(t["programs"], read(policy))
    return t


def v30_anchor(base):
    """Authenticate the closed prior execution, without reopening a reaped checkpoint."""
    prior = base / "continuations/owner-1683"
    terminal = binding(prior / "terminal.json")
    need(terminal["sha256"] == "d6b03c12a2aecc9cac0d4e6a69550e2b4b40ebf6aedd672aa0254f52797579e4",
         "V30 prior execution identity")
    closed = read(prior / "terminal.json")
    folder = prior / "segments/15"
    seal = read(bound(closed["lastSealed"], folder / "seal.json"))
    result = read(bound(seal["result"], folder / "result.json"))
    owned = read(bound(seal["ownership"], folder / "ownership.json"))
    receipt = owned["receipt"]
    proof = receipt["proof"]
    cleanup = read(bound(seal["nativeCleanup"], ACTIVE.parent / (seal["guardIdentity"]+"-native") / "cleanup-observation.json"))
    need(closed["runId"] == seal["runId"] == result["runId"] == WORKER_ENTRY_RUN
         and closed["status"] == "failed_closed" and closed["unconfirmedSegment"] is None
         and closed["reservedSegments"] == closed["sealedSegments"] == seal["segment"] == result["segment"] == 15
         and closed["sealedPairs"] == seal["endPair"] == result["endPair"] == 360
         and result["counts"] == {"generator": 360, "discriminator": 360}
         and closed["mostRecentSealedCheckpoint"] == seal["checkpoint"] == result["checkpoint"]
         and seal["stateDigest"] == result["stateDigest"], "V30 prior commit")
    need(owned["ok"] and receipt["cleanupConfirmed"] and receipt["ownerClosed"] and receipt["guardReleaseConfirmed"]
         and receipt["liveOwnerCleanupConfirmed"] and proof["assignedBeforeResume"] and proof["killOnJobClose"]
         and receipt["guard"]["identity"] == seal["guardIdentity"]
         and proof["rootPid"] == cleanup["rootPid"] == seal["workerPid"] == result["workerPid"]
         and proof["bindingBase64"] == cleanup["bindingBase64"]
         and proof["exitCode"] == proof["activeProcessesAfterCleanup"] == cleanup["activeProcessesAfterCleanup"] == 0,
         "V30 prior cleanup")
    bound(seal["checkpoint"], folder / "recovery.pt")
    return {"oldTerminal": terminal, "oldSeal": closed["lastSealed"], "checkpoint": seal["checkpoint"]}, result


def numeric_budget(budget):
    limit, storage = budget["execution"], budget["storage"]
    need(limit["remainingD"] == limit["remainingG"] == 72 and limit["trainingJobs"] == 3
         and limit["baseMs"] == 28800000 and limit["usableMs"] + budget["priorSpend"]["wallMs"] == limit["baseMs"]
         and budget["priorSpend"]["wallMs"] == 6769821 and limit["segmentMs"] == 840000
         and limit["lossPerFailure"] == {"D":24, "G":24, "jobs":1, "per":"unique confirmed failed segment"}
         and limit["finalReadbackJobs"] == 2 and limit["finalReadbackMs"] == 120000
         and limit["coreLimit"] == 2 and limit["maxCoreSeconds"] == 230400 and limit["jobMemory"] == 8192*MIB
         and budget["window"]["maxHardMs"] == 115200000 and budget["window"]["numericalMs"] == 86400000
         and storage["minimumFree"] == 2048*MIB and storage["recoveryBytes"] == 3072*MIB
         and storage["maxBytes"] == 8192*MIB, "V30 numeric allocation")


def numeric_migration(permit, prior, seal):
    ref = permit["migration"]
    path = ROOT / ref["path"]
    need(path.parent == NUMERIC_ROOT and ref == binding(path), "V30 signed migration path")
    move = signed_numeric(path, ref["sha256"])
    migrate, reload = NUMERIC_ROOT/"migrate", NUMERIC_ROOT/"reload"
    receipt = read(bound(move["result"], migrate/"result.json"))
    verified = read(bound(move["reload"], reload/"result.json"))
    need(move["previous"] == prior and move["original"] == seal["checkpoint"]
         and move["checkpoint"] == receipt["checkpoint"] == verified["checkpoint"]
         and move["stateDigest"] == seal["stateDigest"] and move["revision"] == NUMERIC_REVISION
         and verified["pid"] != receipt["pid"] and verified["migration"] == move["result"]
         and receipt["historySha256"] == verified["historySha256"], "V30 migration binding")
    for folder, record in ((migrate, receipt), (reload, verified)):
        need(record["phase"] == folder.name and record["runId"] == WORKER_ENTRY_RUN
             and record["original"] == seal["checkpoint"] and record["revision"] == NUMERIC_REVISION
             and record["ticket"] == binding(folder/"ticket.json")
             and record["stateDigest"] == record["beforeStates"] == seal["stateDigest"]
             and record["optimizerUpdates"] == 0 and record["counts"] == {"generator":1080,"discriminator":1080},
             "V30 lossless migration receipt")
    bound(move["checkpoint"], migrate/"recovery.pt")
    return move


def bind_numeric_recovery(package_digest, policy):
    global CONTINUATION_BASE, RUN, CONTINUATION
    run = NUMERIC_BASE/"continuations"/NUMERIC_ID
    opening = read(run/"opening.json")
    package = bound(opening["continuation"], NUMERIC_ROOT/"formal-dispatch.json")
    permit = signed_numeric(package, package_digest)
    prior, seal = numeric_anchor()
    contract = read(bound(permit["contract"], NUMERIC_CONTRACT))
    need(CONTINUATION is None and permit["executionId"] == NUMERIC_ID and permit["runId"] == WORKER_ENTRY_RUN
         and permit["domain"] == "WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30-1699"
         and permit["root"] == run.relative_to(ROOT).as_posix() and permit["policy"] == binding(policy)
         and permit["numericRevision"] == contract["revision"] == NUMERIC_REVISION
         and permit["interpreter"]["sha256"] == binding_external_python()
         and permit["oldSeal"] == prior and permit["checkpoint"] == seal["checkpoint"]
         and permit["request"]["owner"] == binding(NUMERIC_ROOT.with_name("v30-1699")/"owner.json")
         and (permit["startPair"], permit["endPair"], permit["sealedSegments"]) == (1080,1152,45),
         "V30 signed 1080 continuation identity")
    budget = read(bound(opening["resourceLedger"], NUMERIC_ROOT/"resource-ledger-v1.json"))
    numeric_budget(budget)
    start, stop = timestamp(opening["startedAtUtc"]), timestamp(opening["runDeadlineUtc"])
    need(permit["budget"] == budget and stop <= timestamp(budget["window"]["hardEnd"])
         and 0 < round(1000*(stop-start)) == budget["execution"]["usableMs"] <= 28800000, "V30 numeric execution window")
    numeric_migration(permit, prior, seal)
    CONTINUATION_BASE, RUN, CONTINUATION = NUMERIC_BASE, run, permit


def bind_v30_recovery(package_digest, policy):
    """The host verifies the signature, the native Job binds its exact digest in the command."""
    global CONTINUATION_BASE, RUN, CONTINUATION
    base = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / WORKER_ENTRY_RUN
    run = base / "continuations" / V30_RECOVERY_ID
    opening = read(run / "opening.json")
    package = V30_EVIDENCE / "formal-dispatch.json"
    need(CONTINUATION is None and opening["continuation"]["sha256"] == package_digest, "V30 package command binding")
    permit = read(bound(opening["continuation"], package))["body"]
    need(permit["domain"] == "WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30-1689"
         and permit["executionId"] == V30_RECOVERY_ID and permit["runId"] == WORKER_ENTRY_RUN
         and permit["root"] == run.relative_to(ROOT).as_posix() and permit["policy"] == binding(policy)
         and permit["interpreter"]["sha256"] == binding_external_python()
         and (permit["startPair"], permit["endPair"], permit["sealedSegments"], permit["automaticRetries"]) == (360, 1152, 15, 3),
         "V30 signed 360 continuation identity")
    bound(permit["contract"], V30_CONTRACT)
    anchor, _ = v30_anchor(base)
    need(all(permit[k] == v for k, v in anchor.items()), "V30 recovery anchor")
    budget = read(bound(opening["resourceLedger"], V30_EVIDENCE / "resource-ledger-v1.json"))
    limit = budget["execution"]
    need(budget == permit["budget"] and limit["remainingD"] == limit["remainingG"] == 792
         and limit["baseMs"] == 43200000 and limit["usableMs"] == 64800000
         and (limit["segments"], limit["trainingJobs"], limit["replacementJobs"], limit["workerJobs"]) == (33,33,3,38)
         and (limit["finalReadbackJobs"], limit["segmentMs"], limit["finalReadbackMs"]) == (2,840000,120000)
         and limit["lossD"] == limit["lossG"] == 72 and limit["maxActualD"] == limit["maxActualG"] == 864
         and (limit["coreLimit"], limit["maxCoreSeconds"], limit["jobMemory"]) == (2,129600,8192*MIB)
         and budget["storage"]["recoveryBytes"] == 3072*MIB and budget["storage"]["maxBytes"] == 8192*MIB
         and round(1000*(timestamp(opening["runDeadlineUtc"])-timestamp(opening["startedAtUtc"]))) == limit["usableMs"],
         "V30 signed continuation allocation")
    CONTINUATION_BASE, RUN, CONTINUATION = base, run, permit


def usage(root):
    # The production RUN is an explicitly registered volume; descendants cannot redirect reads/writes.
    total = 0
    def unreadable(error):
        raise error
    for directory, dirs, names in os.walk(root, onerror=unreadable):
        for name in dirs:
            child = Path(directory)/name
            need(not child.is_symlink() and not (getattr(child.stat(follow_symlinks=False), "st_file_attributes", 0) & 1024), "redirected output directory")
        for name in names:
            p = Path(directory)/name
            try:
                s = p.stat(follow_symlinks=False)
            except FileNotFoundError:
                continue  # concurrent atomic heartbeat or verified service GC
            need(not (getattr(s,"st_file_attributes",0) & 1024), "redirected output file")
            total += s.st_size
    return total


# Only the named, owned research process can enable this separate package.
# No formal output path or prior experiment may use its allowance.
_NATURAL_R2 = ROOT / ".runtime/ai-painter/learning-capacity-experiments/independence-164-v6"
_NATURAL_CONTINUE = _NATURAL_R2.with_name("independence-164-v8")
_natural_bound = False


def bind_natural_r2(root, policy, ticket, allocation):
    global _natural_bound
    need(not _natural_bound and CONTINUATION is None and root == _NATURAL_R2, "R2 root")
    expected = ROOT / "data/ai-painter/system-governance/ai-painter-independence-164-v6.json"
    need(policy == expected and binding(expected) == ticket["policy"] and
         ticket["runId"] == root.name and read(ACTIVE)["runnerPid"] == ticket["ownerRunnerPid"], "R2 receipt")
    spec = read(expected)
    need(spec["runId"] == root.name and spec["taskId"] == "WORLD-BASELINE-001" and
         spec["revision"] == "WORLD-BASELINE-001/M02/NATURAL-1483-R2" and
         spec["formalTraining"] is False and spec["publish"] is False and
         spec["storageContract"] == allocation and allocation["package"] == 232*MIB and
         spec["limits"]["artifactMiB"] == 232, "R2 allocation")
    _natural_bound = _NATURAL_R2


def bind_natural_continue(root, policy, ticket, allocation):
    """Only the registered v8 readout worker may use its dedicated 192 MiB allocation."""
    global _natural_bound
    need(not _natural_bound and CONTINUATION is None and root == _NATURAL_CONTINUE, "1503 root")
    expected = ROOT / "data/ai-painter/system-governance/ai-painter-independence-164-v8.json"
    need(policy == expected and ticket["policy"] == binding(expected) and ticket["runId"] == root.name and
         read(ACTIVE)["runnerPid"] == ticket["ownerRunnerPid"], "1503 receipt")
    spec = read(expected)
    need(spec["runId"] == root.name and spec["taskId"] == "WORLD-BASELINE-001" and
         spec["revision"] == "WORLD-BASELINE-001/M02/NATURAL-1503-CONTINUE" and
         spec["factor"] == "post-readout-contrast-v1" and
         spec["formalTraining"] is False and spec["publish"] is False and
         spec["storageContract"] == allocation and allocation["revision"] == spec["revision"] and
         allocation["package"] == 192*MIB and spec["limits"]["artifactMiB"] == 192, "1503 allocation")
    _natural_bound = _NATURAL_CONTINUE


_NATURAL_PAIRED = _NATURAL_R2.with_name("independence-164-v9")
PAIRED_RECORDS = ROOT / (".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/"
                         "natural-20261220-191620-NATURAL-1617-PAIRED")
PAIRED_STORAGE = dict(revision="WORLD-BASELINE-001/M02/NATURAL-1617-PAIRED", shared=1792*MIB,
                      package=544*MIB, confirmation=128*MIB, records=24*MIB, protection=72*MIB,
                      failureWithinProtection=64*MIB, staging=MIB, isolation=64*MIB,
                      isolationMaximum=72*MIB, engineeringTemporary=80*MIB)


EXTENSION_1625 = "WORLD-BASELINE-001/M02/1625-A"
EXTENSION_1634 = "WORLD-BASELINE-001/M02/1634-B"
EXTENSION_1642 = "WORLD-BASELINE-001/M02/1642-C"
EXTENSION_1644 = "WORLD-BASELINE-001/M02/1644-D"
CONTINUOUS_REVISIONS = (EXTENSION_1642, EXTENSION_1644)
TIMING_ID = "independence-164-timing-v1"
_NATURAL_TIMING = _NATURAL_PAIRED.with_name(TIMING_ID)
CALIBRATION_1625 = "independence-164-calibration-v1"
_paired_limits = PAIRED_STORAGE


STORAGE_K="WORLD-BASELINE-001/M02/1673-K"
STORAGE_K_PIN="7d69ded65b47aa2dc2ae51393fdf3595dd021d6cbf5ddf9f8d241a25cb4d1c8a"


def amended_allocation(measurement, run_id, revision):
    need(revision==EXTENSION_1644 and run_id in ("independence-164-v9",TIMING_ID),"storage purpose")
    need(set(measurement)=={"logical","physical","retained","calibrationBytes","extension"},"meter fields")
    extension=measurement["extension"]
    need(extension["authority"]==STORAGE_K_PIN and extension["scope"]==STORAGE_K,"storage authority")
    current,plan=extension["current"],extension["need"]
    floor=dict(learning=2176,records=48,shared=8088,maximum=8192,isolation=4096,
               calibration=640,engineeringTemporary=80,confirmation=128)
    need(all(type(n) is int and 0<=n<2**53 for n in (*plan.values(),*current.values())),
         "storage quantity")
    need(all(type(measurement[k]) is int and 0<measurement[k]<2**53
             for k in ("logical","physical","retained","calibrationBytes")),"meter")
    need(set(current)==set(floor) and all(current[k]>=v for k,v in floor.items())
         and plan["history"]==measurement["retained"]>=1005408766
         and plan["isolation"]==max(measurement["logical"],measurement["physical"])
         and plan["calibration"]==measurement["calibrationBytes"],"unbound storage delta")
    result=dict(PAIRED_STORAGE,revision=revision,adjustment=STORAGE_K)
    def charge(k,n):
        cap=max(current[k],(n+MIB-1)//MIB)*MIB
        need(0<cap<2**53,"storage overflow")
        result[k]=cap
    for key in ("records","isolation","calibration","engineeringTemporary","confirmation"):
        charge(key,plan[key])
    need(result["confirmation"]==128*MIB,"confirmation reserve")
    charge("learning",plan["withoutRecords"]+result["records"])
    charge("shared",plan["history"]+sum(result[k] for k in
           ("confirmation","isolation","learning","calibration","engineeringTemporary")))
    charge("maximum",result["shared"])
    result.update(package=result["learning" if run_id=="independence-164-v9" else "calibration"],
                  isolationMaximum=result["isolation"])
    return result


def paired_allocation(measurement, run_id, revision=EXTENSION_1625):
    """Recompute the full reservation, including the original 64 to 72 MiB band."""
    if type(measurement) is dict and "extension" in measurement:
        return amended_allocation(measurement,run_id,revision)
    need(revision in (EXTENSION_1625, EXTENSION_1634, EXTENSION_1642, EXTENSION_1644), "unknown storage revision")
    dedicated, maximum = (TIMING_ID, 2048) if revision == EXTENSION_1634 else (CALIBRATION_1625, 1024)
    if revision in CONTINUOUS_REVISIONS:
        dedicated, maximum = TIMING_ID, (4096 if revision == EXTENSION_1644 else 2816)
    need(run_id in ("independence-164-v9", dedicated), "unsupported allocation purpose")
    need(type(measurement) is dict and set(measurement) == {"logical","physical","retained","calibrationBytes"}
         and all(type(n) is int and 0 <= n < 2**53 for n in measurement.values()), "invalid byte evidence")
    logical, physical, retained, reserve = (measurement[k] for k in ("logical","physical","retained","calibrationBytes"))
    need(logical > 0 and retained >= 1005408766, "missing source or history")
    isolation = max(64, (max(logical, physical)+MIB-1)//MIB)
    calibration = (reserve+MIB-1)//MIB
    need(isolation <= maximum and calibration <= 640 and (reserve == 0 or reserve >= 97*MIB),
         "isolation or calibration bound")
    need(run_id != dedicated or reserve > 0, "no calibration reservation")
    if revision in CONTINUOUS_REVISIONS:
        need(reserve == 640*MIB, "protected timing reserve")
    shared = min(8192 if revision == EXTENSION_1644 else 4408,1792+calibration+max(0,isolation-72))*MIB
    need(shared <= (2360+maximum)*MIB and retained+(128+80+544+isolation+calibration)*MIB <= shared, "cumulative bound")
    return dict(PAIRED_STORAGE, revision=revision, shared=shared, isolation=isolation*MIB,
                isolationMaximum=maximum*MIB, package=(544 if run_id == "independence-164-v9" else calibration)*MIB,
                learning=544*MIB, calibration=calibration*MIB)


def paired_segments(spec):
    if spec.get("runId") == TIMING_ID:
        return [2,1]
    if spec.get("storageContract",{}).get("revision") not in CONTINUOUS_REVISIONS:
        return [4,1]
    segments = spec.get("segments")
    need(spec.get("runId") == "independence-164-v9" and type(segments) is list and len(segments) == 2
         and all(type(n) is int and n > 0 for n in segments) and segments[0] >= 2 and sum(segments) <= 97,
         "continuous depth")
    return segments


def paired_storage_contract(spec):
    """Check the pinned ledger delta and the immutable metering receipt, never just the cap."""
    claim = spec.get("storageContract")
    if encoded(claim) == encoded(PAIRED_STORAGE):
        need(spec.get("runId") != TIMING_ID and "metering" not in spec.get("inputs",{}), "old storage cannot consume revised measurement")
        return PAIRED_STORAGE
    need(type(claim) is dict and claim.get("revision") in (EXTENSION_1625, EXTENSION_1634, EXTENSION_1642, EXTENSION_1644), "unknown storage revision")
    revised = claim["revision"] in (EXTENSION_1634, *CONTINUOUS_REVISIONS)
    if claim["revision"] == EXTENSION_1644:
        for field, name, digest in (
            ("outputAuthority", "owner-1646-e", "4e3cb64b352c5ff4cb0a0407339f01e1a0c37a0f005df987e6af2233b12c9bb7"),
            ("outputReadback", "owner-1646-e-readback", "97c266301b6da8f68d5f2457780b8dc575dc9480dae8df456841a8d4821fae18"),
            ("supervised", "owner-1644-d", "b1899f420f68966e2573aa3baff7e15b320be1c838518b359fa77449c1558eff"),
            ("supervisedReadback", "owner-1644-d-readback", "5dec2068e1166a9a7b82d7c469fc3df072c25b9bef805d13815b4744b3d1b7eb"),
        ):
            record = PAIRED_RECORDS/(name+".json")
            bound(spec["inputs"][field], record)
            need(binding(record)["sha256"] == digest, "1644-D owner delta")
    if claim["revision"] in CONTINUOUS_REVISIONS:
        for field, name, digest in (
            ("amendment", "owner-1642-c", "223f4f287c82f267bc83b2faaa59ead02bbc736ef639d306541475ccef34707e"),
            ("amendmentReadback", "owner-1642-c-readback", "d696ac6e6169e7f1d93b3cf72ba031261363864fd238b6260c18203e25cc71c9"),
        ):
            record = PAIRED_RECORDS/(name+".json")
            bound(spec["inputs"][field], record)
            need(binding(record)["sha256"] == digest, "1642-C owner delta")
    short = spec["runId"] == TIMING_ID
    need(spec["runId"] == "independence-164-v9" or (short and revised), "wrong paired storage purpose")
    if revised:
        delta = PAIRED_RECORDS/"owner-1634-b.json"
        bound(spec["inputs"]["extension"], delta)
        need(binding(delta)["sha256"] == "4af59df1572928bd51311e7983dbe772e9ede1922c2823b4ad9d2c7cd91d032d",
             "1634-B owner delta")
    owner = PAIRED_RECORDS/"owner-1625-a.json"
    bound(spec["inputs"]["authority"], owner)
    need(binding(owner)["sha256"] == "89eae93ba987b390c640866985313582a3a67c6cadc324487e0b92296470e99e",
         "1625-A owner delta")
    audit = PAIRED_RECORDS/("timing-plan.json" if short else "paired-projection.json" if revised else "paired-cost.json")
    if claim["revision"] == EXTENSION_1644:
        audit = PAIRED_RECORDS/("timing-plan-1646-e.json" if short else "paired-projection-1646-e.json")
    execution = spec.get("executionId")
    if execution:
        import re
        need(re.fullmatch(re.escape(spec["runId"])+r"-g[0-9a-f]{32}",execution) and
             os.environ.get("AI_PAINTER_EXECUTION")==execution,"unbound recovery execution")
        for key,name,digest in (
            ("recoveryOwner","owner-1650-g","2d8c9c175423cc9e47810af677c0d8cc06fa46c171b3859b53c6c568947ec335"),
            ("recoveryReadback","owner-1650-g-readback","a1fb24e46f74073df4cab1ee85fd970d3e04c20e72c766e086b706bf4493b4e3")):
            bound(spec["inputs"][key],PAIRED_RECORDS/(name+".json"))
            need(spec["inputs"][key]["sha256"]==digest,"recovery delegation")
        audit=audit.with_name(audit.stem+"-"+execution+".json")
    bound(spec["inputs"]["budgetAudit"], audit)
    source = read(audit)
    measurement = PAIRED_RECORDS/("isolation-meter-1646-e.json" if claim["revision"] == EXTENSION_1644 else "isolation-meter.json")
    if execution:
        measurement=measurement.with_name(measurement.stem+"-"+execution+".json")
    bound(spec["inputs"]["metering"], measurement)
    meter = read(measurement)
    need(meter["revision"] == claim["revision"] and meter["runId"] == "independence-164-v9" and
         meter["programDigest"] == spec["programDigest"] == source["identity"]["program"] and
         encoded(meter["measurement"]) == encoded(source["measurement"]) and
         meter["measurement"]["logical"] >= max(meter["concurrentBytes"]) and
         all(type(n) is int and n > 0 for n in meter["concurrentBytes"]), "unbound isolation peak")
    if "extension" in meter["measurement"]:
        ack=spec["inputs"]["storageReadback"]
        bound(ack,PAIRED_RECORDS/"owner-1673-k-readback.json")
        need(ack["sha256"]==STORAGE_K_PIN,"unsigned storage revision")
        cap=spec["inputs"]["storageVersion"]
        bound(cap,PAIRED_RECORDS/("storage-1673-k-"+execution+".json"))
        record=read(PAIRED_RECORDS/("storage-1673-k-"+execution+".json"))["body"]
        need(record["executionId"]==execution and record["measurement"]==meter["measurement"]
             and record["authority"]==ack and record["limits"]==claim,"unbound version")
    expected = paired_allocation(meter["measurement"], spec["runId"], claim["revision"])
    need(encoded(claim) == encoded(source["storageContract"]) == encoded(expected), "1625-A storage binding")
    return expected


def bind_natural_paired(root, policy, ticket, allocation):
    """The adoption fixes the budget, never the right to start a worker."""
    global _natural_bound, _paired_limits
    global _NATURAL_TIMING, _NATURAL_PAIRED
    import re
    need(not _natural_bound and CONTINUATION is None, "1617 root")
    if isinstance(ticket,dict) and root.name != ticket.get("runId",root.name):
        need(ticket["runId"] in (TIMING_ID,"independence-164-v9") and
             re.fullmatch(re.escape(ticket["runId"])+r"-g[0-9a-f]{32}",root.name)
             and root == _NATURAL_TIMING.parent/root.name and root.name == os.environ.get("AI_PAINTER_EXECUTION"),
             "recovery root")
        if ticket["runId"]==TIMING_ID:
            _NATURAL_TIMING=root
        else:
            _NATURAL_PAIRED=root
    short = root == _NATURAL_TIMING
    need(not _natural_bound and CONTINUATION is None and (short or root == _NATURAL_PAIRED), "1617 root")
    expected = ROOT / "data/ai-painter/system-governance" / ("ai-painter-"+root.name+".json")
    need(policy == expected and ticket["policy"] == binding(expected) and ticket["runId"] == read(expected)["runId"]
         and read(ACTIVE)["runnerPid"] == ticket["ownerRunnerPid"], "1617 receipt")
    spec = read(expected)
    source = PAIRED_RECORDS / "adoption.json"
    receipt = binding(source)
    need(receipt["sha256"] == "185f49effff9ced3d9bbb66643eb140447aaac2ac684a01391549cf613766469"
         and spec["inputs"]["storageAdoption"] == receipt, "1617 adoption")
    adoption = read(source)
    prior = adoption["previous"]
    previous = _NATURAL_CONTINUE / "terminal.json"
    need(prior["unknown"] == [] and prior["terminal"]["sha256"] == binding(previous)["sha256"]
         and spec["inputs"]["precedingTerminal"] == binding(previous)
         and spec["inputs"]["precedingPolicy"] == prior["policy"]
         and spec["parent"] == adoption["parent"], "1617 lineage")
    expected_limits = paired_storage_contract(spec)
    need(spec.get("executionId",spec["runId"]) == root.name and spec["taskId"] == "WORLD-BASELINE-001"
         and spec["revision"] == (EXTENSION_1634 if short else PAIRED_STORAGE["revision"]) and spec["factor"] == "relative-footprint-luma-v1"
         and spec["formalTraining"] is False and spec["publish"] is False and spec["retries"] == 0
         and spec["arms"] == ["F","J"] and encoded(spec["segments"]) == encoded(paired_segments(spec))
         and encoded(spec["storageContract"]) == encoded(allocation) == encoded(expected_limits)
         and encoded(adoption["reservation"]) == encoded(PAIRED_STORAGE)
         and type(spec["limits"]["artifactMiB"]) is int and spec["limits"]["artifactMiB"]*MIB == expected_limits["package"],
         "1617 allocation")
    _paired_limits = dict(expected_limits)
    if spec.get("executionId"):
        _paired_limits["retainedAttempts"] = spec["recovery"]["retainedBytes"]
    _natural_bound = root


def room(root, additional=0, reserve=0):
    if root == RUN and v30_recovery():
        # The controller meters the separate observer, preparation and historical volumes.
        # Only the signed continuation's own allocated share is available to this worker.
        used = usage(root)
        need(type(V30_STORAGE) is int and 3072*MIB <= V30_STORAGE <= 7168*MIB
             and all(type(n) is int and n >= 0 for n in (additional, reserve))
             and used + additional + reserve <= V30_STORAGE, "V30 continuation storage")
        return used
    used = usage(CONTINUATION_BASE if CONTINUATION is not None and root == RUN else root)
    if CONTINUATION is not None and root == RUN and CONTINUATION.get("executionId") == "owner-1683":
        storage = CONTINUATION["budget"]["storage"]
        need(storage["recoveryBytes"] == 128*MIB and storage["totalBytes"] == storage["oldBytes"]+128*MIB,
             "formal retained history allowance")
        need(used + additional + reserve <= storage["totalBytes"], "formal combined output budget")
        used = usage(root)
    if _natural_bound == root and root in (_NATURAL_PAIRED, _NATURAL_TIMING) and CONTINUATION is None:
        need(all(type(n) is int and n >= 0 for n in (additional,reserve)) and
             used + additional + reserve + _paired_limits.get("retainedAttempts",0) + _paired_limits["records"] <= _paired_limits["package"], "1617 output budget")
    elif _natural_bound == root == _NATURAL_CONTINUE and CONTINUATION is None:
        need(used + additional + reserve <= 192*MIB, "1503 output budget")
    elif _natural_bound == root == _NATURAL_R2 and CONTINUATION is None:
        need(used + additional + reserve <= 232*MIB, "R2 output budget")
    else:
        need(used + additional + reserve <= 128*MIB, "128MiB output budget")
    return used


def replace_status(temp, path, deadline):
    """Retry only the staged write while a Windows reader denies a rename."""
    end = time.monotonic() + min(.250, max(0., deadline - time.time())) if deadline is not None else time.monotonic() + .250
    for delay in (.010, .020, .040, .080, None):
        if time.monotonic() >= end:
            raise TimeoutError("status publication deadline")
        try:
            os.replace(temp, path)
            return
        except OSError as error:
            if (os.name != "nt" or getattr(error, "winerror", None) not in (5, 32, 33)
                    or delay is None or time.monotonic() + delay >= end):
                raise
            time.sleep(delay)


def _stage(path, raw, root, reserve):
    need(path.is_relative_to(root) and ".." not in path.parts and isinstance(raw, bytes), "output location or bytes")
    room(root, len(raw), reserve)
    if root == RUN and _natural_bound != root:
        need(shutil.disk_usage(root).free >= 2048*MIB + len(raw) + reserve, "formal output volume floor")
    temp = path.with_name("." + path.name + "." + str(os.getpid()) + ".pending")
    with temp.open("xb") as f:
        f.write(raw); f.flush(); os.fsync(f.fileno())
    return temp


def publish(path, raw, root, *, reserve=0, replace=False, deadline=None):
    path = staged_path(path)
    if _incoming is not None:
        need(path.is_relative_to(_incoming[2]), "protected output")
    with WRITE_LOCK:
        temp = _stage(path, raw, root, reserve)
        if replace:
            replace_status(temp, path, deadline)
        else:
            # Windows os.rename refuses an existing destination and moves same-volume bytes without a second copy.
            need(os.name == "nt", "require registered Windows atomic publication")
            os.rename(temp,path)
    return binding(path)


class TrainingHeartbeat:
    """Only the existing training guard may revisit one proven shared snapshot."""

    def __init__(self, root, folder, deadline):
        from .bounded_progress_publication_cpu_v1 import _regular
        need(folder.is_relative_to(root), "heartbeat folder")
        self.root, self.target = root, folder / "heartbeat.json"
        # Resolve only the registered volume junction. Reject any redirected descendant.
        self.physical = root.resolve(strict=True) / self.target.relative_to(root)
        _regular(self.physical, missing=True)
        need(not self.physical.exists(), "first heartbeat already exists")
        self.deadline = deadline
        self.published = self.pending = None
        self.attempts = 0

    def _identity(self, name):
        from .bounded_progress_publication_cpu_v1 import _regular, _identity, MAX_SNAPSHOT_BYTES
        path = self.physical.with_name(name)
        need(self.target.parent.resolve(strict=True) == path.parent, "heartbeat folder redirected")
        info = _regular(path)
        need(info.st_nlink == 1 and info.st_size <= MAX_SNAPSHOT_BYTES and
             not getattr(info, "st_file_attributes", 0) & 1, "heartbeat file type")
        return _identity(info), hashlib.sha256(path.read_bytes()).digest()

    def check_time(self):
        if self.pending is not None:
            need(time.monotonic() < self.expiry and time.time() < self.deadline,
                 "original heartbeat freshness or execution deadline elapsed")

    def update(self, raw, reserve, *, final=False):
        from .bounded_progress_publication_cpu_v1 import confirmed_windows_sharing, MAX_SNAPSHOT_BYTES, FRESHNESS_SECONDS
        with WRITE_LOCK:
            self.check_time()
            if self.published is not None:
                need(self._identity(self.target.name) == self.published, "published heartbeat changed")
            else:
                need(not self.physical.exists(), "first heartbeat already exists")
            retry = self.pending is not None
            captured = time.monotonic()
            if retry:
                room(self.root, reserve=reserve)
                temp, identity, captured = self.pending
                need(self._identity(temp.name) == identity, "staged heartbeat changed")
            else:
                need(len(raw) <= MAX_SNAPSHOT_BYTES, "heartbeat size")
                temp = _stage(self.target, raw, self.root, reserve)
                identity = self._identity(temp.name)
                need(identity[1] == hashlib.sha256(raw).digest(), "heartbeat bytes")
            end = self.deadline
            if self.published is not None:
                end = min(end, time.time() + self.expiry - time.monotonic())
            try:
                if self.published is None:
                    need(os.name == "nt" and time.time() < end, "first heartbeat deadline/platform")
                    os.rename(temp, self.target)
                else:
                    replace_status(temp, self.target, end)
            except OSError as error:
                self.attempts += 1
                print(now(), "heartbeat publication", self.attempts, self.target.name,
                      "winerror", getattr(error, "winerror", None), repr(error), file=sys.stderr, flush=True)
                if (self.published is None or final or time.monotonic() >= self.expiry
                        or time.time() >= self.deadline or not confirmed_windows_sharing(
                            error, self.physical.with_name(temp.name), self.physical)):
                    raise
                need(self._identity(temp.name) == identity and self._identity(self.target.name) == self.published,
                     "heartbeat identity changed during sharing proof")
                self.pending = (temp, identity, captured)
                return
            self.published = self._identity(self.target.name)
            need(self.published[1] == identity[1], "heartbeat readback changed")
            self.expiry = captured + FRESHNESS_SECONDS
            self.pending = None
            if retry and final:
                self.update(raw, reserve, final=True)


def update_event(start, index):
    """Expected durable record immediately before or after one optimizer call."""
    need(type(start) is int and start in range(360, 1152, 24)
         and type(index) is int and 0 <= index < 96, "V30 update cap")
    pair, phase = divmod(index, 4)
    pair += start+1
    return {"event": "intent" if phase % 2 == 0 else "confirmed",
            "name": "D" if phase < 2 else "G", "pair": pair,
            "completedInMemory": {"D": pair - (phase == 0), "G": pair - (phase < 3)}}


class UpdateJournal:
    """A missing confirmation freezes only that optimizer, independently of the heartbeat."""

    def __init__(self, root, folder, ticket):
        self.root = root
        self.path = folder / "updates.jsonl"
        self.ticket = ticket
        self.index = 0
        need(v30_recovery() and root == RUN and folder == segment_folder(root, ticket["segment"])
             and not ticket["recovery"].get("observationOnly")
             and not any((folder / name).exists() for name in
                         ("updates.jsonl", "pairs.jsonl", "recovery.pt", "training-prepared.json", "training-complete.json", "result.json")),
             "V30 update transaction already opened")

    def record(self, event, name, completed):
        expected = update_event(self.ticket["startPair"], self.index)
        need(expected["name"] == name and expected["event"] == event
             and expected["completedInMemory"] == completed and expected["pair"] <= self.ticket["endPair"],
             "V30 optimizer order or quota")
        raw = encoded(dict(expected, workerPid=os.getpid(), segment=self.ticket["segment"],
                           attemptId=self.ticket["recovery"]["balance"]["attemptId"], atUtc=now())) + b"\n"
        room(self.root, len(raw), 65*MIB+65536)
        need(shutil.disk_usage(self.root).free >= 2048*MIB+65*MIB+65536+len(raw), "V30 update journal headroom")
        with self.path.open("xb" if self.index == 0 else "ab") as stream:
            stream.write(raw)
            stream.flush()
            os.fsync(stream.fileno())
        self.index += 1


def numeric_attempt(attempt, final=False):
    import re
    return type(attempt) is str and (re.fullmatch("owner-1699-r4-(0|[1-9][0-9]*)", attempt) is not None or
                                     final and attempt == "owner-1699-r4-review")


def completed_training(root, folder, ticket):
    """Validate the archived writer and every optimizer transition before read-only recovery."""
    ref = ticket["recovery"]["observationOnly"]
    completed = ROOT / ref["path"]
    n, start, end = ticket["segment"], ticket["startPair"], ticket["endPair"]
    attempt = completed.parent.parent.parent.name
    archive = root / "failures" / attempt / "segments" / f"{n:02d}"
    prepared = completed == archive / "training-prepared.json"
    need(v30_recovery() and root == RUN and folder == segment_folder(root, n)
         and (numeric_attempt(attempt) if numeric_recovery() else attempt in V30_ATTEMPTS[:-1])
         and attempt != ticket["recovery"]["balance"]["attemptId"]
         and (prepared or completed == archive / "training-complete.json"), "V30 observation recovery archive")
    sample = read(bound(ref, completed))

    def archived(item, name):
        # A prior receipt always names the original segment path. Only its directory moved.
        need(item["path"] == (folder/name).relative_to(ROOT).as_posix(), "V30 archive path")
        return bound(dict(item, path=(archive/name).relative_to(ROOT).as_posix()), archive/name)

    old = read(archived(sample["ticket"], "ticket.json"))
    owner = read(archive / "ownership.json")["receipt"]
    proof = owner["proof"]
    need(owner["cleanupConfirmed"] and owner["guardReleaseConfirmed"] and owner["ownerClosed"]
         and owner["liveOwnerCleanupConfirmed"] and proof["activeProcessesAfterCleanup"] == 0
         and proof["rootPid"] == sample["workerPid"] and proof["killOnJobClose"] and proof["assignedBeforeResume"],
         "V30 archived writer cleanup")
    need(sample["schema"] == ("native-stage0-training-prepared-v1" if prepared else "native-stage0-training-complete-v1")
         and all(old[k] == ticket[k] for k in ("runId", "segment", "phase", "startPair", "endPair", "policySha256", "previous"))
         and all(old["recovery"][k] == ticket["recovery"][k] for k in ("permit", "resourceLedger"))
         and old["recovery"]["balance"]["attemptId"] == sample["attemptId"] == attempt
         and sample["counts"] == {"generator": end, "discriminator": end}
         and sample["forwardCounts"] == {"G": 48, "D": 72}, "V30 archived training")
    if not prepared:
        need(sample["checkpointVerification"]["stateDigest"] == sample["stateDigest"]
             and sample["checkpointVerification"]["checkpoint"] == sample["checkpoint"], "V30 archived verification")
    restore = archived(sample["restoreProof"], "restore-proof.json").read_bytes()
    restored = json.loads(restore)
    previous = read(bound(ticket["previous"]["receipt"], segment_folder(root, n-1)/"seal.json"))
    need(restored["receipt"] == ticket["previous"]["receipt"] and restored["checkpoint"] == ticket["previous"]["checkpoint"]
         and restored["workerPid"] == sample["workerPid"] and restored["stateDigest"] == previous["stateDigest"]
         and restored["counts"] == {"generator": start, "discriminator": start}, "V30 original restore proof")
    updates = archived(sample["updateLedger"], "updates.jsonl").read_bytes().splitlines()
    need(len(updates) == 96, "V30 incomplete optimizer journal")
    for i, line in enumerate(updates):
        row = json.loads(line)
        need(all(row[k] == v for k, v in update_event(start, i).items())
             and row["segment"] == n and row["attemptId"] == attempt and row["workerPid"] == proof["rootPid"],
             "V30 optimizer journal mismatch")
    pairs = archived(sample["pairLedger"], "pairs.jsonl").read_bytes()
    need(len(sample["trainingRows"]) == 24 and pairs == b"".join(encoded(r)+b"\n" for r in sample["trainingRows"]),
         "V30 pair journal mismatch")
    return sample, pairs, archived(sample["checkpoint"], "recovery.pt").read_bytes(), restore


def verify_numeric_allocation(ticket, final):
    global V30_STORAGE
    opening = read(RUN / "opening.json")
    receipt = ticket["recovery"]
    balance = receipt["balance"]
    limit, storage, attempt = balance["execution"], balance["storage"]["recoveryBytes"], balance["attemptId"]
    remaining = 1152-ticket["startPair"]
    issued, stop = timestamp(ticket["issuedAtUtc"]), timestamp(ticket["runDeadlineUtc"])
    n = ticket["segment"]
    need(RUN_ID == WORKER_ENTRY_RUN and 46 <= n <= 48 and numeric_attempt(attempt, final)
         and receipt["permit"] == opening["continuation"] == binding(NUMERIC_ROOT/"formal-dispatch.json")
         and receipt["resourceLedger"] == opening["resourceLedger"] == binding(NUMERIC_ROOT/"resource-ledger-v1.json")
         and opening["runDeadlineUtc"] == ticket["runDeadlineUtc"] and timestamp(opening["startedAtUtc"]) <= issued < stop
         and limit["remainingD"] == limit["remainingG"] == remaining
         and limit["usableMs"] == round(1000*(stop-issued)) <= 28800000
         and type(storage) is int and 3072*MIB <= storage <= 5120*MIB
         and not (RUN/"terminal.json").exists() and (final or not (RUN/"segments"/f"{n:02d}"/"seal.json").exists()),
         "V30 numeric ticket allocation")
    if attempt == "owner-1699-r4-0":
        need(not receipt.get("replacement") and not receipt.get("observationOnly"), "V30 original numeric package")
    else:
        package = bound(receipt["replacement"], RUN/"replacements"/(attempt+".json"))
        body = signed_numeric(package, receipt["replacement"]["sha256"])
        first = body["segment"]
        need(body["domain"] == CONTINUATION["domain"]+"/replacement" and body["attemptId"] == attempt
             and body["permit"] == receipt["permit"] and body["resourceLedger"] == receipt["resourceLedger"]
             and 46 <= first <= n, "V30 numeric replacement")
        previous = segment_folder(RUN, first if attempt == "owner-1699-r4-review" else first-1)
        parent = read(previous/"seal.json")
        checkpoint = binding(NUMERIC_ROOT/"migrate/recovery.pt") if first == 46 else parent["checkpoint"]
        need(body["previous"] == {"receipt":binding(previous/"seal.json"), "checkpoint":checkpoint},
             "V30 numeric replacement parent")
        expected = body.get("observationOnly") if not final and first == n else None
        need(receipt.get("observationOnly") == expected, "V30 numeric observation recovery")
    V30_STORAGE = storage


def verify_v30_allocation(ticket, *, final=False):
    global V30_STORAGE
    if numeric_recovery():
        return verify_numeric_allocation(ticket, final)
    opening = read(RUN / "opening.json")
    receipt = ticket["recovery"]
    balance = receipt["balance"]
    limit, storage, attempt = balance["execution"], balance["storage"]["recoveryBytes"], balance["attemptId"]
    remaining = 1152 - ticket["startPair"]
    issued, stop = timestamp(ticket["issuedAtUtc"]), timestamp(ticket["runDeadlineUtc"])
    n = ticket["segment"]
    need(RUN_ID == WORKER_ENTRY_RUN and 16 <= n <= 48
         and receipt["permit"] == opening["continuation"] == binding(V30_EVIDENCE / "formal-dispatch.json")
         and receipt["resourceLedger"] == opening["resourceLedger"] == binding(V30_EVIDENCE / "resource-ledger-v1.json")
         and opening["runDeadlineUtc"] == ticket["runDeadlineUtc"]
         and timestamp(opening["startedAtUtc"]) <= issued < stop
         and limit["remainingD"] == limit["remainingG"] == remaining
         and limit["usableMs"] == round(1000*(stop-issued)) <= 64800000
         and type(storage) is int and 3072*MIB <= storage <= 7168*MIB
         and attempt in V30_ATTEMPTS and (final or attempt != V30_ATTEMPTS[-1]), "V30 recovery ticket allocation")
    if (RUN / "terminal.json").exists():
        need(attempt != V30_ATTEMPTS[0] and n >= clock_replacement()["segment"], "closed V30 attempt")
    if attempt == V30_ATTEMPTS[0]:
        need(not receipt.get("replacement") and not receipt.get("observationOnly"), "V30 original package")
    else:
        package = read(bound(receipt["replacement"], RUN / "replacements" / (attempt+".json")))["body"]
        first = package["segment"]
        need(package["domain"] == "WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30-1689/replacement"
             and package["attemptId"] == attempt and package["permit"] == receipt["permit"]
             and package["resourceLedger"] == receipt["resourceLedger"] and 16 <= first <= n,
             "V30 replacement package")
        prior = segment_folder(RUN, first if attempt == V30_ATTEMPTS[-1] else first-1)
        parent = read(prior / "seal.json")
        need(package["previous"] == {"receipt": binding(prior / "seal.json"), "checkpoint": parent["checkpoint"]},
             "V30 replacement parent")
        expected = package.get("observationOnly") if not final and first == n else None
        need(receipt.get("observationOnly") == expected, "V30 read-only segment allocation")
    if not final:
        need(not (RUN / "segments" / f"{n:02d}" / "seal.json").exists(), "segment already committed")
    V30_STORAGE = storage


def verify_ticket(root, segment, *, cpu, policy_sha, current_time):
    need(root == (CPU_RUN if cpu else RUN) and type(segment) is int and 1 <= segment <= (2 if cpu else 48), "ticket root/segment")
    directory=root/"segments"/f"{segment:02d}"; ticket_file=directory/"ticket.json"; t=read(ticket_file)
    if CONTINUATION is not None and CONTINUATION.get("executionId") == "owner-1683":
        opening = read(root/"opening.json")
        receipt = t["recovery"]
        allocation = receipt["balance"]["execution"]
        need(receipt["permit"] == opening["continuation"] and receipt["resourceLedger"] == opening["resourceLedger"]
             and t["runDeadlineUtc"] == opening["runDeadlineUtc"] and segment >= 2
             and allocation["remainingD"] == allocation["remainingG"] == 1152-(segment-1)*24
             and allocation["segments"] == 49-segment and allocation["workerJobs"] == 50-segment
             and allocation["usableMs"] == round(1000*(timestamp(t["runDeadlineUtc"])-timestamp(t["issuedAtUtc"]))),
             "V30 segment allocation")
    phase="cpu_rehearsal" if cpu else "train"
    need(all(type(t[k]) is int for k in ("segment","startPair","endPair","ownerRunnerPid")) and t["runId"]==RUN_ID and t["phase"]==phase and t["segment"]==segment and
         t["startPair"]==(segment-1)*24 and t["endPair"]==segment*24 and t["policySha256"]==policy_sha,"ticket counted business identity")
    if v30_recovery():
        need(not cpu, "V30 device ticket required")
        verify_v30_allocation(t)
    start,deadline,overall=[timestamp(t[k]) for k in ("issuedAtUtc","segmentDeadlineUtc","runDeadlineUtc")]
    maximum = 28800 if numeric_recovery() else 64800 if v30_recovery() else 32400
    need(start<=current_time<deadline<=overall and deadline-start<=840.001 and overall-start<=maximum+.001,"segment or overall window")
    owned=read(ACTIVE)
    need(type(t["ownerRunnerPid"]) is int and t["ownerRunnerPid"]==owned["runnerPid"] and owned["executableSha256"]==binding_external_python(),"live resource owner")
    previous=t["previous"]
    if segment==1:
        need(previous is None,"fresh run cannot accept a parent")
    else:
        prev=segment_folder(root,segment-1)
        seal=read(bound(previous["receipt"],prev/"seal.json"))
        result=read(bound(seal["result"],prev/"result.json"))
        own=read(bound(seal["ownership"],prev/"ownership.json"))
        o=own["receipt"];p=o["proof"]
        need(own["ok"] and o["ownerClosed"] and o["cleanupConfirmed"] and o["guardReleaseConfirmed"] and o["liveOwnerCleanupConfirmed"] and
             p["exitCode"]==p["activeProcessesAfterCleanup"]==0 and p["assignedBeforeResume"] and p["killOnJobClose"] and
             o["guard"]["identity"]==seal["guardIdentity"],"previous job not proven closed")
        need(seal["mode"]==phase and seal["runId"]==RUN_ID and seal["segment"]==segment-1 and seal["endPair"]==t["startPair"] and
             seal["workerPid"]==result["workerPid"]==p["rootPid"] and seal["checkpoint"]==result["checkpoint"],"previous result identity")
        bound(seal["checkpoint"],prev/"recovery.pt")
        if numeric_recovery() and segment == 46:
            move = numeric_migration(CONTINUATION, previous["receipt"], seal)
            need(move["checkpoint"] == previous["checkpoint"], "V30 migrated parent ticket")
        else:
            need(previous["checkpoint"] == seal["checkpoint"], "previous checkpoint identity")
    return t


def binding_external_python():
    import sys
    with open(sys.executable,"rb") as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest()


def final_ticket(segment,policy_sha,current_time):
    need(segment==48,"only the final stage checkpoint is independently verified")
    folder=RUN/"segments/48"; t=read(folder/"final-readback-ticket.json")
    need(t["runId"]==RUN_ID and t["phase"]=="verify_final" and t["segment"]==48 and t["startPair"]==t["endPair"]==1152 and
         t["policySha256"]==policy_sha,"final readback identity")
    if v30_recovery():
        verify_v30_allocation(t, final=True)
        need(not (folder / "final-readback-seal.json").exists(), "readback already committed")
    begin,stop,overall=(timestamp(t[k]) for k in ("issuedAtUtc","segmentDeadlineUtc","runDeadlineUtc"))
    need(begin<=current_time<stop<=overall and stop-begin<=120.001,"readback quota")
    guard=read(ACTIVE);need(t["ownerRunnerPid"]==guard["runnerPid"] and guard["executableSha256"]==binding_external_python(),"readback owner")
    prev=t["previous"];seal=read(bound(prev["receipt"],folder/"seal.json")); result=read(bound(seal["result"],folder/"result.json"))
    previous_job=read(bound(seal["ownership"],folder/"ownership.json"))
    rc=previous_job["receipt"]
    need(previous_job["ok"] and rc["cleanupConfirmed"] and rc["guardReleaseConfirmed"] and rc["proof"]["exitCode"]==rc["proof"]["activeProcessesAfterCleanup"]==0 and
         seal["runId"]==RUN_ID and seal["mode"]=="train" and seal["segment"]==48 and seal["endPair"]==1152 and
         seal["checkpoint"]==result["checkpoint"]==prev["checkpoint"] and result["counts"]=={"generator":1152,"discriminator":1152},"incomplete terminal training")
    bound(prev["checkpoint"],folder/"recovery.pt");return t


def primitive_modes(value):
    out=[]
    for net in value:
        row={}
        for group in ("modules","requiresGrad"):
            items=[]
            for name, flag in net[group]:
                need(type(name) is str and type(flag) is bool,"invalid native mode")
                items.append([name,flag])
            row[group]=items
        out.append(row)
    return out


def state_digests(trial):
    import torch
    from .native_stage0_training import rng,modes
    from .native_training_step_v6 import state_fingerprints
    values={"networks":[state_fingerprints(n.state_dict()) for n in (trial.g,trial.d)],
            "adamw":[state_fingerprints(o.state_dict()) for o in (trial.go,trial.do)],
            "rng":state_fingerprints(rng()),
            "cudaRng":state_fingerprints(torch.cuda.get_rng_state(0)) if next(trial.g.parameters()).is_cuda else None,
            "modes":primitive_modes(modes((trial.g,trial.d))),"counts":dict(trial.counts),"history":trial.history_hash}
    return {k:hashlib.sha256(encoded(v)).hexdigest() for k,v in values.items()}
