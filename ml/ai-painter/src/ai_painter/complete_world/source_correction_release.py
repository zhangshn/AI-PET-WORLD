"""Single-train replacement releases, replayed through retained source checks.

No model construction, optimizer, GPU, active-data or execution-registry writes.
Old release formats remain in their original readers.
"""
from __future__ import annotations

from copy import deepcopy
import json
import os
from pathlib import Path
import shutil
import subprocess

from .split_release import (COUNTS, PACKAGE_ROOT, bound_json, canonical_bytes,
                            digest, load_package, project_file, read_bound, validate_groups)

SCHEMA = "ai-painter-stage4-source-correction-release-v1"
CANDIDATE_SCHEMA = "source-correction-dataset-candidate-v1"
PARENT_SCHEMA = "ai-painter-stage4-v2-mvp64-denoiser-dataset-release-v1"
HISTORICAL_MANIFEST_SHA = "499daf40061da91ce1e367ee5c4e3493491b5e5c1701806d8c4246502e73cd23"
FIRST_GUIDE_MANIFEST_SHA = "1643f56c1881cfa24d11b9990865855d0e432b4f67917ae264161eb121c18539"
VERIFIER_FILES = (
    "scripts/build-ai-assisted-cold-start-dataset-package.mjs",
    "scripts/lib/ai-painter-source-correction-publication-v1.mjs",
    "scripts/lib/ai-painter-source-correction-review-v1.mjs",
    "scripts/lib/ai-painter-source-correction-intake-v1.mjs",
    "scripts/lib/ai-assisted-style-fingerprint.mjs",
    "scripts/lib/ai-assisted-condition-alignment.mjs",
    "scripts/lib/complete-map-world-frame-integrity.mjs",
    "ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py",
    "ml/ai-painter/src/ai_painter/complete_world/split_release.py",
    "ml/ai-painter/src/ai_painter/complete_world/mvp_dataset_release.py",
    "ml/ai-painter/src/ai_painter/complete_world/mvp_denoiser_release.py",
    "ml/ai-painter/scripts/publish_source_correction_dataset_v1.py",
    "scripts/lib/ai-painter-guide-source-dataset.mjs",
    "scripts/lib/ai-painter-source-correction-intake-v2.mjs",
    "scripts/lib/ai-painter-corrected-parent-replay.mjs",
    "scripts/lib/ai-painter-guide-source-review.mjs",
    "scripts/lib/ai-painter-guide-source-review-parent.mjs",
)


# Previous guide releases share the pre-migration CLI and two readers.
# Keep whole version sets together. Node checks each archived file by digest
# while replaying the committed release, never while accepting a new input.
_GUIDE_PROGRAMS = {
    "scripts/lib/ai-painter-guide-source-review-parent.mjs": "3f4e310233195827536478cea2b26068c24255416b09a5a279be2df7d8bc7b99",
    "scripts/build-ai-assisted-cold-start-dataset-package.mjs": "d8eb33e0b8ee7aaa3c0c77b25ee100611fc98f45d91b86387b51db1359d37018",
    "ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py": "414b3acab93ed12830d6a6604d7db636822ebc7cc7a831b36d6966cfcc64457e",
    "scripts/lib/ai-painter-guide-source-dataset.mjs": "fa4b627db8c7881606460d5b567f27a4d015f1c930de4af6a55a4bf3c48325bc",
    "scripts/lib/ai-painter-source-correction-intake-v2.mjs": "3440108c0526cfb0bc2da7e317c2a8a3166b848e353ef5d7ab99124cf772ba8d",
    "scripts/lib/ai-painter-corrected-parent-replay.mjs": "e178641726d2e73394131103f0646a97fc12a983857bde83c63623efa14db3e9",
}


# Exact program set retired when replay of a verified ancestry became linear.
_PRIOR_PROGRAMS = {
    "ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py": "f6bab0a1d987f78c0133d84ae9d5db770fad8361dae2158d5f0520bd3eff2478",
    "scripts/lib/ai-painter-corrected-parent-replay.mjs": "848a5789730067478e0a1a928a610e795b6cb305b52f056911f0e0fcd154ccb1",
    "scripts/lib/ai-painter-guide-source-review-parent.mjs": "7bcec42891f27eea87c5690a5e3a4d094d463d256e7826dc86a8cc17f0b94129",
}


def require(value, message):
    if not value:
        raise ValueError(message)


def _binding(logical, data):
    return {"path": logical, "sha256": digest(data)}


def _programs(root):
    return [_binding(logical, project_file(root, logical).read_bytes()) for logical in VERIFIER_FILES]


def _node_runtime():
    executable = shutil.which("node")
    require(executable is not None, "configured Node runtime unavailable")
    actual = Path(executable).resolve()
    return {"path": str(actual), "sha256": digest(actual.read_bytes())}


def verify_with_node(root, request_binding, *, expected_programs=None, expected_runtime=None):
    programs, runtime = _programs(root), _node_runtime()
    if expected_programs is not None:
        require(programs == expected_programs, "publication verifier program bytes changed")
        require(runtime == expected_runtime, "publication Node runtime changed")
    request = bound_json(root, request_binding)
    require(request.get("schemaVersion") == "source-correction-dataset-release-request-v1"
            and request.get("operation") == "verify", "read-only publication request required")
    result = subprocess.run(
        [runtime["path"], str(project_file(root, VERIFIER_FILES[0])), "--source-correction",
         str(project_file(root, request_binding["path"]))], cwd=root, capture_output=True, text=True,
        encoding="utf-8", timeout=60, check=False,
        env={**os.environ, "UV_THREADPOOL_SIZE": "2"})
    require(result.returncode == 0, "retained source verification failed: " + result.stderr[-2000:])
    verification = json.loads(result.stdout)
    require(verification.get("schemaVersion") == "source-correction-publication-verification-v1"
            and verification.get("candidateManifest") == request["candidateManifest"]
            and verification.get("sourceReview") == request["sourceReview"], "publication verification binding differs")
    for binding in verification["inputBindings"]:
        read_bound(root, binding)
    require(_programs(root) == programs, "publication verifier changed during verification")
    return request, verification, programs, runtime


def verify_rows(root, candidate, parent, parent_rows, proposed_rows):
    require(candidate.get("schemaVersion") == CANDIDATE_SCHEMA
            and candidate.get("status") == "draft_not_released"
            and candidate.get("datasetReleaseIdentity") is None
            and candidate.get("sampleCount") == 64
            and candidate.get("splitCounts") == COUNTS, "unreleased correction candidate required")
    require(parent.get("schemaVersion") in (PARENT_SCHEMA, SCHEMA)
            and parent.get("qualification", {}).get("dataQualifiedForTraining") is True,
            "qualified parent dataset required")
    require(len(proposed_rows) == len(parent_rows) == 64, "correction capacity differs")
    target = candidate["replacedSample"]
    changed = []
    for index, (old, new) in enumerate(zip(parent_rows, proposed_rows)):
        if old["sampleId"] != target:
            require(new == old, "one of the other 63 rows changed")
            continue
        require(old["split"] == new.get("split") == "train", "only a train source may be replaced")
        expected = {**deepcopy(old), "sampleId": candidate["replacementRecord"]["path"].split("/")[-2],
                    "image": new["image"], "sourceRecord": candidate["replacementRecord"],
                    "sourceCorrection": new["sourceCorrection"], "parentSampleId": target,
                    "parentContributionForLineageOnly": old["contribution"], "useQualification": "draft_not_released"}
        for key in ("contribution", "sourceSampleIndex", "sourceContributionIndex"):
            expected.pop(key, None)
        require(new == expected, "replacement changed its original condition, facts or lineage")
        record = bound_json(root, new["sourceRecord"])
        require(new["sampleId"] == record["recordId"]
                and new["sourceCorrection"] == record["sourceCorrection"]["intakeEvidence"]
                and record["sourceCorrection"]["parentSampleId"] == target,
                "replacement record provenance differs")
        require(new["image"] == {"path": record["relativeDirectory"] + "/" + record["originalImage"]["path"],
                                  "sha256": record["originalImage"]["sha256"]}, "replacement RGB differs")
        changed.append(index)
    require(len(changed) == 1, "exactly one original train sample must be replaced")
    validate_groups(proposed_rows)
    for split in COUNTS:
        old_ids = bound_json(root, parent["splits"][split])["sampleIds"]
        ids = bound_json(root, candidate["splits"][split])["sampleIds"]
        expected = [proposed_rows[changed[0]]["sampleId"] if key == target else key for key in old_ids]
        require(ids == expected, "original split order or membership changed")
    return changed[0]


def _verify_assets(root, rows):
    for row in rows:
        read_bound(root, row["image"])
        pack = bound_json(root, row["conditionPack"])
        for channel in pack["channels"]:
            read_bound(root, channel)


def build_release(root, request_binding, *, expected_programs=None, expected_runtime=None):
    root = Path(root).resolve()
    request, verification, programs, runtime = verify_with_node(
        root, request_binding, expected_programs=expected_programs, expected_runtime=expected_runtime)
    candidate = bound_json(root, request["candidateManifest"])
    require(verification["parentDataset"] == candidate["parentDataset"], "verification parent differs")
    # The registered Node verifier has already authenticated every committed
    # ancestor, its verifier bytes and measurements in this call. Rebuild each
    # Python layer once, without launching another recursive Node walk per layer.
    binding = candidate["parentDataset"]
    if bound_json(root, binding)["schemaVersion"] == SCHEMA:
        parent, _, old_rows = _rebuild_verified_chain(root, binding, programs, runtime)
    else:
        parent, old_rows = load_package(root, binding)
    return _assemble(root, request_binding, request, verification, programs, runtime, candidate, parent, old_rows)


def _assemble(root, request_binding, request, verification, programs, runtime, candidate, parent, old_rows):
    proposed = bound_json(root, candidate["sourceIndex"])["samples"]
    replaced_index = verify_rows(root, candidate, parent, old_rows, proposed)
    require(verification["parentDataset"] == candidate["parentDataset"]
            and verification["replacementRecord"] == candidate["replacementRecord"]
            and verification["imageSha256"] == proposed[replaced_index]["image"]["sha256"],
            "verified source differs from replacement")
    rows = deepcopy(proposed)
    rows[replaced_index]["sourceReview"] = deepcopy(request["sourceReview"])
    rows[replaced_index]["useQualification"] = "retained_mvp_source_components_verified"
    _verify_assets(root, rows)
    artifacts = {"source-index.json": canonical_bytes({"schemaVersion": SCHEMA + ":source-index",
                 "sampleCount": 64, "samples": rows, "parentSourceIndex": parent["sourceIndex"]}) + b"\n"}
    for split in COUNTS:
        artifacts[f"splits/{split}.json"] = canonical_bytes({"schemaVersion": SCHEMA + ":membership",
            "split": split, "sampleIds": [row["sampleId"] for row in rows if row["split"] == split]}) + b"\n"
    payload = {"schemaVersion": SCHEMA, "verificationRequest": deepcopy(request_binding),
        "candidateManifest": request["candidateManifest"], "parentDatasetRelease": candidate["parentDataset"],
        "sourceReview": request["sourceReview"], "verification": verification,
        "verifierPrograms": programs, "nodeRuntime": runtime,
        "channelOrder": deepcopy(parent["identityPayload"]["channelOrder"]),
        "continuousChannelIds": deepcopy(parent["identityPayload"]["continuousChannelIds"]),
        "splitCounts": COUNTS, "selectionReproductionSha256": digest(canonical_bytes(rows)),
        "artifactHashes": {key: digest(value) for key, value in sorted(artifacts.items())}}
    identity = "stage4-src64-" + digest(canonical_bytes(payload))
    directory = f"{PACKAGE_ROOT}/{identity}"
    bind = lambda name: _binding(directory + "/" + name, artifacts[name])
    manifest = {"schemaVersion": SCHEMA, "packageId": identity, "datasetReleaseIdentity": identity,
        "status": "immutable_corrected_data_release_execution_pending", "immutable": True,
        "sampleCount": 64, "splitCounts": COUNTS, "requirements": deepcopy(parent["requirements"]),
        "identityPayload": payload, "sourceIndex": bind("source-index.json"),
        "splits": {split: bind(f"splits/{split}.json") for split in COUNTS},
        "foundationQualification": deepcopy(parent["foundationQualification"]),
        "foundationCheckpoint": deepcopy(parent["foundationCheckpoint"]),
        "foundationQualificationOrigin": deepcopy(parent.get("foundationQualificationOrigin", candidate["parentDataset"])),
        "qualification": {"datasetIdentityAndAssetsVerified": True, "splitMembershipVerified": True,
            "singleTrainReplacementVerified": True, "retainedMvpSourceComponentsRecomputed": True,
            "dataQualifiedForTraining": True, "denoiserTrainingAllowed": True,
            "foundationQualified": parent["qualification"]["foundationQualified"],
            "foundationRetrainedOnCorrection": False, "oldDenoiserWeightInheritanceAllowed": False,
            "executionQualified": False, "gpuQualified": False, "trainingAllowed": False}}
    artifacts["manifest.json"] = canonical_bytes(manifest) + b"\n"
    return manifest, artifacts, rows


def _retired_programs(programs, *, linear=False):
    retired = _GUIDE_PROGRAMS if linear else {**_GUIDE_PROGRAMS, **_PRIOR_PROGRAMS}
    return [{"path": row["path"], "sha256": retired.get(row["path"], row["sha256"])}
            for row in programs]


def _rebuild_verified_chain(root, binding, programs, runtime):
    """After Node's committed replay, verify all serialized layers bottom-up."""
    chain, seen = [], set()
    while True:
        manifest = bound_json(root, binding)
        require(manifest["schemaVersion"] == SCHEMA and binding["sha256"] not in seen,
                "invalid or cyclic verified parent")
        seen.add(binding["sha256"])
        directory = f"{PACKAGE_ROOT}/{manifest['packageId']}"
        require(binding["path"] == directory + "/manifest.json", "verified parent namespace differs")
        payload = manifest["identityPayload"]
        require(digest(canonical_bytes(manifest) + b"\n") == binding["sha256"], "noncanonical verified parent")
        if binding["sha256"] in (HISTORICAL_MANIFEST_SHA, FIRST_GUIDE_MANIFEST_SHA):
            bindings = {"manifest.json": binding, "source-index.json": manifest["sourceIndex"],
                        **{f"splits/{split}.json": manifest["splits"][split] for split in COUNTS}}
            artifacts = {name: read_bound(root, ref) for name, ref in bindings.items()}
            rows = json.loads(artifacts["source-index.json"])["samples"]
            break
        require(payload["verifierPrograms"] in (programs, _retired_programs(programs),
                                                _retired_programs(programs, linear=True)),
                "publication verifier program bytes changed")
        require(payload["nodeRuntime"] == runtime, "publication Node runtime changed")
        chain.append((directory, manifest))
        binding = payload["parentDatasetRelease"]

    for directory, expected in reversed(chain):
        payload = expected["identityPayload"]
        request = bound_json(root, payload["verificationRequest"])
        candidate = bound_json(root, request["candidateManifest"])
        require(candidate["parentDataset"] == payload["parentDatasetRelease"], "verified lineage differs")
        manifest, artifacts, rows = _assemble(
            root, payload["verificationRequest"], request, payload["verification"],
            payload["verifierPrograms"], runtime, candidate, manifest, rows)
        require(manifest == expected, "verified correction does not reproduce")
        for name, data in artifacts.items():
            require(project_file(root, directory + "/" + name).read_bytes() == data,
                    "corrected release bytes mismatch: " + name)
    return manifest, artifacts, rows


def reproduce_release(root, manifest):
    require(manifest.get("schemaVersion") == SCHEMA, "corrected release schema differs")
    payload = manifest["identityPayload"]
    manifest_sha = digest(canonical_bytes(manifest) + b"\n")
    fixed = manifest_sha in (HISTORICAL_MANIFEST_SHA, FIRST_GUIDE_MANIFEST_SHA)
    programs, runtime = _programs(root), _node_runtime()
    if fixed or payload["verifierPrograms"] != programs:
        if not fixed:
            require(payload["verifierPrograms"] in (_retired_programs(programs),
                                                    _retired_programs(programs, linear=True)),
                    "publication verifier program bytes changed")
        directory = f"{PACKAGE_ROOT}/{manifest['packageId']}"
        binding = {"path": directory + "/manifest.json", "sha256": manifest_sha}
        # The normal registered replay verifies the original release, source,
        # measurements, four memberships, assets and retained program bytes.
        script = (
            'import {verifyPublishedCorrectionParent} from "./scripts/lib/ai-painter-corrected-parent-replay.mjs";'
            'const {manifest}=await verifyPublishedCorrectionParent({root:process.cwd(),binding:JSON.parse(process.argv[1])});'
            'console.log(JSON.stringify(manifest.sourceIndex))'
        )
        run = subprocess.run([runtime["path"], "--input-type=module", "-e", script, json.dumps(binding)],
                             cwd=root, capture_output=True, text=True, encoding="utf-8", timeout=60, check=False)
        require(run.returncode == 0, "historical dataset replay failed: " + run.stderr[-2000:])
        require(json.loads(run.stdout) == manifest["sourceIndex"], "historical source index differs")
        require(_programs(root) == programs, "publication verifier changed during verification")
        return _rebuild_verified_chain(root, binding, programs, runtime)
    return build_release(root, payload["verificationRequest"], expected_programs=payload["verifierPrograms"],
                         expected_runtime=payload["nodeRuntime"])


def materialize_release(root, request_binding):
    root = Path(root).resolve()
    manifest, artifacts, rows = build_release(root, request_binding)
    relative = f"{PACKAGE_ROOT}/{manifest['packageId']}"
    directory = project_file(root, relative)
    directory.mkdir(parents=True, exist_ok=True)
    lock = directory / ".materialization.lock"
    with lock.open("x", encoding="utf-8") as stream:
        stream.write(str(os.getpid()))
        stream.flush()
        os.fsync(stream.fileno())
    try:
        for name, data in artifacts.items():
            target = project_file(root, relative + "/" + name)
            require(not target.exists() or target.read_bytes() == data, "immutable correction release conflict")
        _verify_assets(root, rows)
        for binding in manifest["identityPayload"]["verification"]["inputBindings"]:
            read_bound(root, binding)
        require(_programs(root) == manifest["identityPayload"]["verifierPrograms"], "publication program changed before commit")
        for name, data in artifacts.items():
            target = project_file(root, relative + "/" + name)
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                with target.open("xb") as stream:
                    stream.write(data)
                    stream.flush()
                    os.fsync(stream.fileno())
        return _binding(relative + "/manifest.json", artifacts["manifest.json"])
    finally:
        lock.unlink()
