"""Own 1.58 quality authentication; legacy admission is never called."""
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
    HeartbeatReadOperations, snapshot_heartbeat,
    verify_original_dataset, verify_owned_plan_inputs,
    snapshot_canonical_program, derive_model_metadata, verify_frozen_model, verify_training_context,
    ecology_program_paths, verify_ecology_programs,
    check_heartbeat_content, matches_control_identity, runtime_identity,
    BoundedEvidenceReader, ClosureMetadataSnapshots,
    CONTROL_JSON_MAX, SOURCE_JSON_MAX, decode_source_json, read_json,
    _heartbeat_log, _open_heartbeat_handle, _heartbeat_plain_file,
    _heartbeat_parents, _heartbeat_check_parents,
)
from ecology_regime_execution_auth import exact_binding, decode, same_json, process_identity
from ai_painter.complete_world.ecology_regime_gradient_failure_capture import RuntimeMap, require, MAX_CAPTURE, _file_identity

CAPABILITY = "stage4_mvp256_dry_factorized_ecology_quality_v1"
PROFILE = "factorized_ecology_quality_execution_v1"
PLAN_SCHEMA = "ecology-regime-quality-plan-v1"
ROOT_PREFIX = ".runtime/ai-painter/ecology-regime-quality-executions/"
SELF = "ml/ai-painter/scripts/ecology_quality_auth_v1.py"
SPECIFICATION = {"path": "docs/game-world-generation/AI_PAINTER_FORMAL_IMPLEMENTATION_SPEC.md",
    "sha256": "41c000f8b0dff28184bd1ccd0d584d10916824ad61f85054aae110dc71d42a51"}
CANDIDATE = {"path": "data/ai-painter/system-governance/stage4-mvp256-dry-v24-closed-loop-candidate-v1.json",
    "sha256": "ec33965acc69ca6f2e2463a6552d6a560489a8e8d2d21c7de77a7153c7d04566"}
MODEL_REFERENCE = {"path": ".runtime/ai-painter/ecology-execution-auth-t-q4-71/cpu/model-identity.json",
    "sha256": "61a05d8d487fad5b96ec5df285ca6eeede772edb41649535f02adba41c827469"}
FROZEN_PLAN = {"path": ".runtime/ai-painter/ecology-regime-managed-executions/ecology-managed-t73-20261009075755-execution/ecology-plan.json",
    "sha256": "03d5ec1e68701d03f5a9973c793731d1e3811226ed294e151e5a80bf225ca030"}
REGISTRY = ".runtime/ai-painter/current-execution-registry/current.json"
PHASES = {"preflight", "execute", "validate", "review", "adjudicate", "finalize"}
PROGRAM_MAX = 1024**2
CANONICAL_REGION_PROGRAM = "scripts/lib/real-earth-region-governance.mjs"
ROLES = {
    "evidenceReader": "ml/ai-painter/scripts/ecology_evidence_io.py", "executionAuth": SELF,
    "cpuNegativeInputInspector": "scripts/lib/cpu-negative-input-inspector.mjs",
    "localOperatorDeploymentManifest": "node_modules/@next/env/package.json",
    "localOperatorDeploymentLoader": "node_modules/@next/env/dist/index.js",
    "neutral-ai-pet-world-storage-mjs": "scripts/lib/ai-pet-world-storage.mjs",
    "neutral-ai-painter-autonomous-package-materializer-v1-mjs": "scripts/lib/ai-painter-autonomous-package-materializer-v1.mjs",
    "neutral-ai-painter-autonomous-closed-loop-v1-mjs": "scripts/lib/ai-painter-autonomous-closed-loop-v1.mjs",
    "neutral-ai-painter-current-execution-registry-mjs": "src/server/ai-painter-current-execution-registry.mjs",
    "worker": "ml/ai-painter/scripts/painter_stage4_ecology_quality_worker_v1.py",
    "gpuQualifier": "ml/ai-painter/scripts/qualify_stage4_ecology_quality_gpu_v1.py",
    "adapter": "scripts/run-ai-painter-ecology-quality-v1.mjs",
    "packageChain": "scripts/lib/ai-painter-ecology-quality-package-chain-v1.mjs",
    "registration": "scripts/lib/ai-painter-ecology-quality-registration-v1.mjs",
    "nativeRunner": "scripts/lib/ai-painter-ecology-quality-owned-native-v1.mjs",
    "cpuHarness": "ml/ai-painter/tests/test_ecology_quality_execution_cpu.py",
    "entryTests": "scripts/tests/ai-painter-ecology-quality-entry.test.mjs",
    "capture": "ml/ai-painter/src/ai_painter/complete_world/ecology_regime_gradient_failure_capture.py",
    "captureTests": "ml/ai-painter/tests/test_ecology_regime_gradient_failure_capture_cpu.py",
    "loop": "ml/ai-painter/scripts/painter_stage4_ecology_quality_lifecycle_v1.py",
    "loopTests": "ml/ai-painter/tests/test_ecology_quality_lifecycle_cpu.py",
    "trainingProfile": "ml/ai-painter/scripts/painter_stage4_ecology_regime_training_profile.py",
    "checkpointMetadataSource": "ml/ai-painter/src/ai_painter/complete_world/checkpoint_metadata.py",
    "managedCheckpoint": "ml/ai-painter/src/ai_painter/complete_world/ecology_quality_checkpoint_v1.py",
    "checkpointTests": "ml/ai-painter/tests/test_ecology_quality_checkpoint_cpu.py",
    "reviewWorker": "ml/ai-painter/scripts/review_stage4_ecology_quality_cpu_v1.py",
    "reviewDriver": "scripts/run-ai-painter-ecology-quality-review-v1.mjs",
    "reviewTests": "ml/ai-painter/tests/test_ecology_quality_review_cpu.py",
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
    operations = HeartbeatReadOperations(
        clock=_heartbeat_clock, pause=_heartbeat_pause, digest=_heartbeat_digest,
        validate_content=_heartbeat_content, validate_file=_heartbeat_plain_file,
        file_identity=_file_identity, open_handle=_open_heartbeat_handle,
        validate_parents=_heartbeat_check_parents, read_parents=_heartbeat_parents,
        log=_heartbeat_log, replacement=_HeartbeatReplacement,
    )
    return snapshot_heartbeat(reader, logical, scope, expected, root_prefix=ROOT_PREFIX, io=operations)


class Reader(BoundedEvidenceReader):
    def __init__(self, root):
        super().__init__(root, RuntimeMap)

    def read(self, binding, maximum=MAX_CAPTURE):
        return self._read_binding(binding, maximum, _file_identity)

    def snapshot(self, logical):
        if logical == CANONICAL_REGION_PROGRAM:
            return _snapshot_canonical_program(self.root, logical)
        return self._snapshot_control_or_source(
            logical, registry=REGISTRY, heartbeat_prefix=ROOT_PREFIX,
            heartbeat_snapshot=_snapshot_heartbeat, file_identity=_file_identity,
        )


def _snapshot_canonical_program(root, logical):
    return snapshot_canonical_program(root, logical, expected_path=CANONICAL_REGION_PROGRAM,
                                      reader_factory=Reader, frozen_plan=FROZEN_PLAN, maximum=PROGRAM_MAX)


def configuration(reader):
    from ai_painter.complete_world import ecology_quality_checkpoint_v1 as checkpoint
    return checkpoint.derive_configuration(reader, CANDIDATE, SPECIFICATION)


def program_role_paths(entry_bytes):
    return ecology_program_paths(ROLES, entry_bytes)


def verify_programs(reader, programs):
    return verify_ecology_programs(
        reader, programs, roles=ROLES, frozen_plan=FROZEN_PLAN, own_paths=program_role_paths,
        auth_file=__file__, path_error="own source path differs: ",
    )


def verify_model(reader, plan, *, recompute=True):
    return verify_frozen_model(reader, plan, MODEL_REFERENCE, derive=derive_model_metadata, recompute=recompute)


class _ClosureMetadataReader(ClosureMetadataSnapshots, Reader):
    canonical_program = CANONICAL_REGION_PROGRAM

    def _canonical_snapshot(self, logical):
        return _snapshot_canonical_program(self.root, logical)


def derive_data_closure(root):
    from diagnose_stage4_mvp256_dry_appearance_regime_gradient_cpu import DIAGNOSTIC, CONDITION
    import painter_stage4_ecology_regime_training_profile as profile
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
    return {"schema": "ecology-regime-quality-data-closure-v1",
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
    require(closure.get("schema") == "ecology-regime-quality-data-closure-v1" and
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
            "resourcePolicy" not in plan and "effectiveExecutionCeiling" not in plan, "diagnostic identity/retry/resource differs")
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
    required = [SPECIFICATION, CANDIDATE, FROZEN_PLAN, MODEL_REFERENCE, plan["modelBinding"],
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


def verify_live_context(context):
    return verify_training_context(context, capability=CAPABILITY, registry_path=REGISTRY,
                                   load_package=load_execution_package, process_identity=process_identity)
