"""Authenticated V30 -> 512 -> 1024 handoff inside the native formal runner.

A transfer is a separate machine decision after fixed review. It grants neither
a model update nor a launch. No registry selection, signing key or V2 fallback
is available here. Source stage and receiving stage have separate identities.
"""
import base64
from copy import deepcopy
from datetime import timedelta
import json
from pathlib import Path
import re

from .native_stage1_train_source import (
    NativeStageTrainSource, V30_POLICY, V30_RUN, _NativeParent, _opening_window,
    _service_utc, need,
)
from .native_stage_geometry_v1 import NativeStageGeometry
from .split_release import bound_json, canonical_bytes, digest, project_file

_PROJECT = Path(__file__).resolve().parents[5]
_ORIGIN = ".runtime/ai-painter/native-stage0-formal-training/" + V30_RUN
RECOVERY = _ORIGIN + "/continuations/owner-1683"
_ISSUER = ".runtime/ai-painter/machine-keys/native-stage0-formal-recovery-v30/public-key.pem"
_DISPATCH = (".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/"
             "formal-resume-1683-v30/formal-dispatch.json")
_DOMAIN = "WORLD-BASELINE-001/PLAN-02-005/"
_TRANSFER = _DOMAIN + "native-formal-stage-transfer-v1"
_PROGRAMS = tuple("ml/ai-painter/src/ai_painter/complete_world/" + name for name in
                  ("native_stage1_train_source.py", "split_formal_training.py", "native_formal_successor.py"))


def _file(root, logical, limit=1024 * 1024):
    file = project_file(root, logical)
    if logical.startswith(".runtime/"):
        actual = (root / ".runtime").resolve(strict=True).joinpath(*logical.split("/")[1:])
    else:
        actual = file
    need(file.resolve(strict=True) == actual and file.is_file() and file.stat().st_nlink == 1,
         "redirected native handoff")
    with file.open("rb") as stream:
        raw = stream.read(limit + 1)
    need(0 < len(raw) <= limit, "native handoff file size")
    return raw, {"path": logical, "sha256": digest(raw), "bytes": len(raw)}


def _same(binding, actual):
    return binding == actual or binding == {k: actual[k] for k in ("path", "sha256")}


def _signed(root, logical, domain):
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    from cryptography.hazmat.primitives.serialization import load_pem_public_key

    # Never let a caller choose the trust root by supplying another project.
    need(root == _PROJECT, "untrusted formal project root")
    key = load_pem_public_key(_file(root, _ISSUER, 8192)[0])
    need(isinstance(key, Ed25519PublicKey), "wrong formal issuer")
    raw, ref = _file(root, logical)
    envelope = json.loads(raw)
    need(set(envelope) == {"body", "signature"} and envelope["body"]["domain"] == domain, "wrong issuer domain")
    body = envelope["body"]
    # Node signs JSON.stringify(body) in insertion order. Verify the exact wire
    # bytes, so a repeated key cannot change the meaning of an approved field.
    text = raw.decode("utf-8")
    prefix = '{"body":'
    need(text.startswith(prefix), "unexpected dispatch envelope")
    _, end = json.JSONDecoder().raw_decode(text, len(prefix))
    need(text[end:] == ',"signature":' + json.dumps(envelope["signature"]) + '}', "ambiguous dispatch envelope")
    try:
        key.verify(base64.b64decode(envelope["signature"], validate=True), text[len(prefix):end].encode("utf-8"))
    except InvalidSignature as error:
        raise ValueError("invalid native stage signature") from error
    return body, ref


def _id(value):
    need(isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,199}", value), "stage identity")
    return value


def _transfer_path(stage, package):
    return f"{RECOVERY}/transfers/stage-{stage}/{_id(package)}.json"


def _stage_root(stage, run):
    if stage == 0:
        need(run == V30_RUN, "unknown formal continuation")
        return RECOVERY
    need(run != V30_RUN, "reused native stage identity")
    return f"{RECOVERY}/stages/{stage}/{_id(run)}"


class _TransferredParent(_NativeParent):
    """Reuse original pair, order, final reload and frozen review readers."""

    def __init__(self, source, terminal, stage, run, policy):
        super().__init__(source, terminal)
        self.stage = stage
        self.run = run
        self.prefix = _stage_root(stage, run)
        self.policy = policy
        self.old = None

    def record_bytes(self, name, binding):
        # The first continuation restore names the *original* seal. Do not
        # make a copy under the new root or open the old failed second segment.
        if self.old is not None and name == "segments/01/seal.json":
            return self.old.record_bytes(name, binding)
        return super().record_bytes(name, binding)

    def verify_stable(self, observation):
        if self.old is not None:
            self.old.verify_stable({})
            body, ref = _signed(self.source.root, _DISPATCH, _DOMAIN + "native-formal-recovery-v30")
            need((body, ref) == self.dispatch, "recovery signature changed")
        super().verify_stable(observation)

    def _continue_stage0(self, spec, opening, result):
        self.old = _NativeParent(self.source)
        old = self.old.observation()
        need(old.get("terminalStatus") == "failed_closed" and old["sealedSegments"] == 1
             and old["verifiedTrainPairs"] == 24, "expected original failed V30 and its sealed first segment")
        terminal = self.old.read("terminal.json", old["terminal"])
        self.dispatch = _signed(self.source.root, _DISPATCH, _DOMAIN + "native-formal-recovery-v30")
        body, ref = self.dispatch
        need(opening["grant"] == opening["continuation"] == ref and body["oldTerminal"] == old["terminal"]
             and body["runId"] == self.run and body["root"] == self.prefix and body["executionId"] == "owner-1683"
             and body["policy"] == opening["policy"] and body["oldSeal"] == terminal["lastSealed"]
             and body["checkpoint"] == terminal["mostRecentSealedCheckpoint"]
             and body["startPair"] == 24 and body["endPair"] == spec["budget"]["maxG"] == 1152
             and body["sealedSegments"] == 1 and body["automaticRetries"] == 0, "formal recovery binding")
        old_start = _service_utc(self.old.read("opening.json")["startedAtUtc"])
        elapsed = _service_utc(terminal["atUtc"]) - old_start
        start, end = (_service_utc(opening[k]) for k in ("startedAtUtc", "runDeadlineUtc"))
        need(elapsed == timedelta(milliseconds=body["budget"]["original"]["elapsedMs"])
             and end - start == timedelta(milliseconds=body["budget"]["execution"]["usableMs"])
             and old_start + elapsed <= start < end
             and end - start + elapsed <= timedelta(seconds=spec["budget"]["maxRunSeconds"]),
             "recovered training clock")
        self.window = start, end
        prior = {"receipt": terminal["lastSealed"], "checkpoint": terminal["mostRecentSealedCheckpoint"]}
        return self.observe_chain(spec, result, prior=prior, inherited=1, history=old["verifiedOrderSha256"])

    def verified_stage(self, spec, predecessor):
        opening = self.read("opening.json")
        accepted = self.event("accepted")
        need(accepted["opening"] == self.refs["opening.json"] and opening["runId"] == self.run
             and opening["phase"] == "train" and opening["policy"] == accepted["policy"]
             and _same(self.policy, opening["policy"]) and opening["maximumSegments"] == spec["budget"]["segments"]
             and opening["automaticRetries"] == spec["automaticRetries"] == 0, "formal stage opening")
        result = {"runId": self.run, "policySha256": self.policy["sha256"], "targetStage": self.stage + 1}
        if self.stage == 0:
            need(accepted["continuation"] == opening["continuation"] and accepted["startPair"] == opening["startPair"] == 24,
                 "recovery acceptance")
            result = self._continue_stage0(spec, opening, result)
        else:
            need(opening["transfer"] == predecessor, "Stage1 did not consume this transfer")
            self.window = _opening_window(spec, opening)
            need(self.window is not None, "stage run deadline")
            result = self.observe_chain(spec, result)
        self.verify_stable(result)
        need(result.get("reason") == "transfer_contract_required"
             and result["terminalStatus"] == "training_completed_fixed_review_passed"
             and result["verifiedTrainPairs"] == spec["budget"]["maxG"] == spec["budget"]["maxD"]
             and result["verifiedFullEpochs"] == spec["budget"]["epochs"]
             and result["finalReload"] == "verified_records" and result["predictionEvidence"] == "verified"
             and result["verifiedPredictions"] == 8 and "reviewFeedback" in result, "native stage not passed")
        return result

def _package(root, batch, package, stage, run, terminal):
    """All three externally supplied IDs are selectors only, never proof."""
    signed, ref = _signed(root, _transfer_path(stage, package), _TRANSFER)
    canvas = NativeStageGeometry(stage)
    need(signed["batchRunId"] == _id(batch) and signed["packageId"] == package
         and signed["sourceRunId"] == run and signed["stageIndex"] == stage
         and signed["sourceStage"] == stage - 1 and signed["geometry"] == [canvas.width, canvas.height]
         and signed["originPolicy"] == V30_POLICY and signed["decision"] == "formal_stage_parent_accepted"
         and _same(terminal, signed["terminal"])
         and terminal["path"] == _stage_root(stage - 1, run) + "/terminal.json",
         "signed native stage identity or terminal differs")
    need(signed["handoffPrograms"] == [_file(root, name)[1] for name in _PROGRAMS],
         "native transfer implementation changed")
    return signed, ref


def _verified_parent(source, batch, package, stage, run, terminal):
    root = source.root
    signed, ref = _package(root, batch, package, stage, run, terminal)
    policy = bound_json(root, V30_POLICY)
    need(signed["model"] == policy["model"] and signed["sourceRelease"] == source.source_release
         and signed["trainMembership"] == policy["trainMembership"]
         and signed["validationMembership"] == policy["validationMembership"],
         "native transfer model or release differs")
    previous = None
    ancestry = []
    if stage == 1:
        need(signed["previousTransfer"] is None and signed["parentPolicy"] == V30_POLICY,
             "Stage1 requires the signed Stage0 recovery")
    else:
        # Re-open the exact Stage0 -> Stage1 decision, independently of the
        # new signature. Merely presenting an identically named G is not enough.
        first = signed["previousTransfer"]
        previous_package = Path(first["path"]).stem
        earlier = _signed(root, _transfer_path(1, previous_package), _TRANSFER)[0]
        ancestor = _verified_parent(source, batch, previous_package, 1, V30_RUN, earlier["terminal"])
        previous = ancestor["transfer"]
        need(previous == first and earlier["targetRunId"] == run and package != previous_package
             and signed["parentPolicy"] == earlier["targetPolicy"], "native stage ancestry")
        ancestry.append(ancestor)
        stage1 = bound_json(root, signed["parentPolicy"])
        need(stage1["parent"] == ancestor["parent"] and stage1["runId"] == run
             and stage1["service"]["realRunRoot"] == _stage_root(1, run)
             and stage1["geometry"] == [512, 384] and stage1["stage"] == 1
             and all(stage1[k] == policy[k] for k in ("model", "objective", "seed", "sourceRelease",
                      "trainMembership", "validationMembership", "dataRoles", "stageAdvanceRequiresIndependentReview"))
             and stage1["budget"]["maxG"] == 48 * stage1["budget"]["epochs"]
             and stage1["budget"]["segments"] == stage1["budget"]["epochs"] * 2,
             "Stage1 source or destination differs")
        policy = stage1
    proof = _TransferredParent(source, terminal, stage - 1, run, signed["parentPolicy"])
    evidence = proof.verified_stage(policy, previous)
    closed = proof.read("terminal.json", evidence["terminal"])
    parent = {"runId": run, "stage": stage - 1, "terminal": evidence["terminal"],
              "checkpoint": closed["mostRecentSealedCheckpoint"], "seal": closed["lastSealed"],
              "generatorStateSha256": evidence["recordedGeneratorStateSha256"],
              "reviewSha256": evidence["reviewSha256"], "independentReloadSha256": evidence["finalReloadSealSha256"]}
    need(signed["parent"] == parent and signed["terminal"] == parent["terminal"],
         "wrong reviewed checkpoint or independent reload")
    target = bound_json(root, signed["targetPolicy"])
    need(target["stage"] == stage and target["runId"] == signed["targetRunId"] != run
         and target["service"]["realRunRoot"] == _stage_root(stage, target["runId"])
         and target["parent"] == parent and target["geometry"] == signed["geometry"]
         and all(target[k] == policy[k] for k in ("model", "objective", "seed", "sourceRelease",
                  "trainMembership", "validationMembership", "dataRoles", "stageAdvanceRequiresIndependentReview")),
         "registered native target differs from formal parent")
    return {"source": source, "transfer": ref, "signed": signed, "policy": policy,
            "parent": parent, "proof": proof, "evidence": evidence, "ancestry": ancestry, "target": target}


def _recheck(chain):
    for ancestor in chain["ancestry"]:
        _recheck(ancestor)
    body, proof, evidence = chain["signed"], chain["proof"], chain["evidence"]
    root = proof.source.root
    need(_package(root, body["batchRunId"], body["packageId"], body["stageIndex"],
                  body["sourceRunId"], body["terminal"]) == (body, chain["transfer"])
         and bound_json(root, body["parentPolicy"]) == chain["policy"]
         and bound_json(root, body["targetPolicy"]) == chain["target"], "changed native transfer")
    proof.verify_stable(evidence)
    need(evidence["predictionEvidence"] == "verified", "fixed review changed during transfer")


def load_registered_successor(*, model, root, terminal, batch, package, source_run, stage, max_bytes):
    """Load the receiving CPU graph before optimizer creation, never a V2 graph."""
    from .detail_weight_checkpoint_codec import MAX_BYTES
    from .split_formal_training import _verify_native_archive, apply_formal_parent_state

    need(root == _PROJECT and stage in (1, 2) and getattr(model, "native_stage_geometry", None)
         == NativeStageGeometry(stage), "formal native destination required")
    source = NativeStageTrainSource(root, stage=stage, stage0_run=V30_RUN)
    chain = _verified_parent(source, batch, package, stage, source_run, terminal)
    proof, parent = chain["proof"], chain["parent"]
    need(model.capability_version == chain["policy"]["model"]
         and tuple(model.condition_channel_order) == source.order, "native generator or channel mismatch")
    segment = chain["evidence"]["sealedSegments"]
    folder = f"segments/{segment:02d}/"
    seal = proof.read(folder + "seal.json", parent["seal"])
    file = proof.prefix + "/" + folder + "recovery.pt"

    def checked_bytes():
        raw, ref = _file(root, file, min(MAX_BYTES, max_bytes))
        need(ref == seal["checkpoint"] == parent["checkpoint"], "native checkpoint bytes differ")
        return raw

    generator_sha, state = _verify_native_archive(checked_bytes(), chain["policy"], proof, chain["evidence"], seal)
    _recheck(chain)
    # If independent verification fails after the copy, restore the original
    # destination. A failed handoff must not leak a partially accepted graph.
    before = deepcopy(model.state_dict())
    try:
        result = apply_formal_parent_state(model=model, parent_state=state, expected_state_sha256=generator_sha,
                                           stage_index=stage, parent_stage_index=stage - 1)
        checked_bytes()
        _recheck(chain)
    except Exception:
        model.load_state_dict(before, strict=True)
        raise
    return dict(result, status="native_formal_parent_loaded", checkpointFileRead=True, fileLineageVerified=True,
                batchRunId=batch, packageId=package, sourceRunId=source_run, runId=chain["signed"]["targetRunId"],
                policy=chain["signed"]["targetPolicy"], transfer=chain["transfer"], parent=parent,
                checkpoint=parent["checkpoint"], optimizerUpdates=0, modelForwards=0)


def prepare_native_formal_stage(*, root, batch_run_id, package_id, stage_index, max_checkpoint_bytes):
    """CPU entry for the supervised receiver. Nothing here issues a GPU lease.

    The caller only supplies the fixed run/package keys, and cannot substitute
    a model, terminal, policy, weights, data release, or approval flag.
    """
    import torch
    from .split_formal_training import load_formal_parent_checkpoint
    from .terrain_ecology_native_recomputed_stage_v1 import build_fresh_terrain_ecology_native_recomputed_stage

    root = Path(root).resolve(strict=True)
    need(type(stage_index) is int and stage_index in (1, 2), "native receiving stage")
    body, _ = _signed(root, _transfer_path(stage_index, package_id), _TRANSFER)
    source = NativeStageTrainSource(root, stage=stage_index, stage0_run=V30_RUN)
    with torch.random.fork_rng(devices=[]):
        graph = build_fresh_terrain_ecology_native_recomputed_stage(
            geometry=source.geometry, condition_channel_order=source.order,
            capability=bound_json(root, V30_POLICY)["model"])
    receipt = load_formal_parent_checkpoint(model=graph, root=root, parent_terminal_binding=body["terminal"],
        batch_run_id=batch_run_id, package_id=package_id, source_run_id=body["sourceRunId"],
        stage_index=stage_index, max_checkpoint_bytes=max_checkpoint_bytes)
    need(receipt["status"] == "native_formal_parent_loaded", "unaccepted formal predecessor")
    return graph, source, receipt
