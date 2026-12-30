"""CPU-only formal handoff. Fixture keys and archives never enter the installed project."""
import base64
import json
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import torch
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from check_stage4_mvp_structured_object_v18_cpu_acceptance import state_hash
from ai_painter.complete_world import native_formal_successor as receive
from ai_painter.complete_world.detail_weight_checkpoint_codec import serialize_checkpoint, MAX_BYTES
from ai_painter.complete_world.native_stage_geometry_v1 import NativeStageGeometry
from ai_painter.complete_world.native_training_step_v6 import state_fingerprints
from ai_painter.complete_world.split_formal_training import load_formal_parent_checkpoint
from ai_painter.complete_world.split_release import canonical_bytes, digest, bound_json
from ai_painter.complete_world.terrain_ecology_native_recomputed_stage_v1 import (
    build_fresh_terrain_ecology_native_recomputed_stage as build,
)


PROJECT = Path(__file__).resolve().parents[3]


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def fingerprint(value):
    return digest(canonical_bytes(state_fingerprints(value)))


class NativeTransferTests(unittest.TestCase):
    """External fixed-review results are fixtures. The receiver and CPU copy are real."""

    def write(self, file, value):
        raw = value if type(value) is bytes else encoded(value)
        path = self.root / file
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(raw)
        return {"path": file, "sha256": digest(raw), "bytes": len(raw)}

    def sign(self, stage, body):
        signature = base64.b64encode(self.key.sign(encoded(body))).decode()
        return self.write(receive._transfer_path(stage, "package-" + str(stage)), {"body": body, "signature": signature})

    def checkpoint(self, spec):
        stage = spec["stage"]
        model = build(geometry=NativeStageGeometry(stage), capability=spec["model"])
        self.order = tuple(model.condition_channel_order)
        with torch.no_grad():
            for index, parameter in enumerate(model.parameters()):
                parameter.fill_((index + 1 + stage) / 128)
        generator = state_hash(model)
        run = spec["runId"]
        policy = self.policies[stage]
        names = receive._PROGRAMS if stage else (
            "ml/ai-painter/src/ai_painter/complete_world/native_stage0_training.py",
            "ml/ai-painter/scripts/prepare_native_stage0_training.py",
            "ml/ai-painter/scripts/prepare_native_stage0_gate.py",
            "ml/ai-painter/scripts/painter_stage4_rock_background_training_profile_v1.py",
            "ml/ai-painter/scripts/painter_stage4_decode1_entry_weight_training_profile_v1.py")
        programs = {item["path"]: item["sha256"] for item in spec["programs"]}
        lineage = dict(scope="native_stage1_formal_training_v1" if stage else "native_stage0_formal_training_v2",
                       runId=run, pair=run, stage=stage, canvas=spec["geometry"], model=spec["model"],
                       numericRule=model.numeric_rule, policySha256=policy["sha256"],
                       trainingNumericProfile=spec["trainingNumerics"]["profile"], seed=spec["seed"],
                       initialState=spec["initialState"], dataset=spec["sourceRelease"],
                       trainMembership=spec["trainMembership"], validationMembership=spec["validationMembership"],
                       origin="native_stage0_formal_transfer" if stage else "fresh_stage0_no_parent",
                       executionDevice="cuda:0", objectSupportStructureWeight=spec["objective"]["objectSupportStructureWeight"],
                       splitOrder="historical_train_index_python_seed_plus_epoch_v1", sources={n: programs[n] for n in names})
        if stage:
            lineage["parent"] = spec["parent"]
        history = digest(b"isolated fixture history")
        # Shape-only non-generator fields stand in for the sealed aggregate.
        # No optimizer, device, model forward or real registration is created.
        raw = dict(schema=f"native-stage{stage}-device-resume-v1", lineage=lineage,
                   counts={"generator": 1152, "discriminator": 1152}, historySha256=history,
                   models=[model.state_dict(), {}], optimizers=[{}, {}], modes=[], rng={}, accelerator={"rng": []})
        state = dict(networks=raw["models"], adamw=raw["optimizers"], rng={}, cudaRng=[], modes=[],
                     counts=raw["counts"], history=history)
        path = receive._stage_root(stage, run)
        segment = path + "/segments/48/"
        checkpoint = self.write(segment + "recovery.pt", serialize_checkpoint(raw))
        seal = self.write(segment + "seal.json", {"checkpoint": checkpoint,
                                                "stateDigest": {k: fingerprint(v) for k, v in state.items()}})
        terminal = self.write(path + "/terminal.json", {"lastSealed": seal, "mostRecentSealedCheckpoint": checkpoint})
        evidence = {"terminal": terminal, "verifiedOrderSha256": history, "sealedSegments": 48,
                    "recordedGeneratorStateSha256": generator, "reviewSha256": digest(b"fixture review"),
                    "finalReloadSealSha256": digest(b"fixture reload"), "predictionEvidence": "verified"}
        self.results[stage] = evidence
        return dict(terminal=terminal, seal=seal, runId=run, stage=stage, checkpoint=checkpoint,
                    generatorStateSha256=generator, reviewSha256=evidence["reviewSha256"],
                    independentReloadSha256=evidence["finalReloadSealSha256"])

    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="native-stage-fixture-")
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.key = Ed25519PrivateKey.generate()
        self.write(receive._ISSUER, self.key.public_key().public_bytes(Encoding.PEM, PublicFormat.SubjectPublicKeyInfo))
        self.programs = [self.write(f, (PROJECT / f).read_bytes()) for f in receive._PROGRAMS]
        self.write(receive.V30_POLICY["path"], (PROJECT / receive.V30_POLICY["path"]).read_bytes())
        self.policies = {0: receive.V30_POLICY}
        self.results, self.grants, self.bodies = {}, {0: None}, {}
        initial = bound_json(self.root, receive.V30_POLICY)
        self.family = initial["model"]
        with torch.random.fork_rng(devices=[]):
            for stage in (1, 2):
                prior = bound_json(self.root, self.policies[stage - 1])
                parent = self.checkpoint(prior)
                run = "fixture-stage-" + str(stage)
                geometry = NativeStageGeometry(stage)
                size = [geometry.width, geometry.height]
                target = dict(initial, runId=run, parent=parent, stage=stage, geometry=size, programs=self.programs,
                              service=dict(initial["service"], realRunRoot=receive._stage_root(stage, run)))
                policy = self.write("data/fixture-" + str(stage) + ".json", target)
                self.policies[stage] = policy
                body = dict(domain=receive._TRANSFER, decision="formal_stage_parent_accepted",
                            originPolicy=receive.V30_POLICY, sourceStage=stage - 1, stageIndex=stage,
                            sourceRunId=prior["runId"], targetRunId=run, geometry=size,
                            batchRunId="fixture", packageId="package-" + str(stage), model=self.family,
                            sourceRelease=initial["sourceRelease"], trainMembership=initial["trainMembership"],
                            validationMembership=initial["validationMembership"], handoffPrograms=self.programs,
                            parent=parent, terminal=parent["terminal"], previousTransfer=self.grants[stage - 1],
                            parentPolicy=self.policies[stage - 1], targetPolicy=policy)
                self.bodies[stage] = body
                self.grants[stage] = self.sign(stage, body)
        self.enterContext(patch.object(receive, "_PROJECT", self.root))
        def source(root, *, stage, stage0_run):
            return SimpleNamespace(root=root, geometry=NativeStageGeometry(stage), stage0_run=stage0_run,
                                   source_release=initial["sourceRelease"], order=self.order)
        self.enterContext(patch.object(receive, "NativeStageTrainSource", source))
        self.enterContext(patch.object(receive._TransferredParent, "verified_stage",
                                       lambda proof, spec, predecessor: self.results[proof.stage]))

    def load(self, stage):
        return receive.prepare_native_formal_stage(root=self.root, batch_run_id="fixture", package_id="package-" + str(stage),
                                                  stage_index=stage, max_checkpoint_bytes=MAX_BYTES)

    def test_both_sizes_consume_the_accepted_file_not_the_disposable_graph(self):
        rng = torch.get_rng_state()
        with patch.object(torch.nn.Module, "_call_impl", side_effect=AssertionError("forward")), \
             patch.object(torch.optim.Optimizer, "__init__", side_effect=AssertionError("optimizer")):
            for stage in (1, 2):
                model, source, receipt = self.load(stage)
                self.assertTrue(receipt["checkpointFileRead"] and receipt["fileLineageVerified"])
                self.assertEqual(receipt["parent"], self.bodies[stage]["parent"])
                self.assertEqual(receipt["transfer"], self.grants[stage])
                self.assertEqual(receipt["loadedGeneratorStateSha256"], state_hash(model))
                self.assertFalse(receipt["capabilityQualificationGranted"])
                self.assertEqual(model.native_stage_geometry, source.geometry)
                self.assertEqual(receipt["parameterGroups"], 109)
                for i, param in enumerate(model.parameters()):
                    self.assertTrue((param == (i + stage)/128).all().item())
        self.assertTrue(torch.equal(rng, torch.get_rng_state()))
        self.assertFalse(torch.cuda.is_initialized())

    def test_package_mismatch_is_rejected_before_deserialization(self):
        from ai_painter.complete_world import split_formal_training as loader
        with patch.object(loader, "_verify_native_archive", side_effect=AssertionError("opened checkpoint")):
            body = self.bodies[2]
            for wrong in (dict(sourceRunId=receive.V30_RUN), dict(batchRunId="different-chain"),
                          dict(parent=dict(body["parent"], reviewSha256="0"*64)),
                          dict(previousTransfer=dict(self.grants[1], sha256="1"*64)),
                          dict(domain="qualification"), dict(handoffPrograms=[])):
                self.sign(2, dict(body, **wrong))
                with self.subTest(wrong=list(wrong)), self.assertRaises(ValueError):
                    self.load(2)
            self.sign(2, body)
            grant = self.root / self.grants[1]["path"]
            grant.write_bytes(grant.read_bytes().replace(b'"batchRunId":"fixture"', b'"batchRunId":"foreign"'))
            with self.assertRaisesRegex(ValueError, "signature"):
                self.load(2)

    def test_changed_file_and_postcopy_change_do_not_leave_an_inherited_state(self):
        from ai_painter.complete_world import split_formal_training as loader
        model = build(geometry=NativeStageGeometry(1), capability=self.family)
        before = state_hash(model)
        args = dict(root=self.root, model=model, batch_run_id="fixture", package_id="package-1",
                    source_run_id=receive.V30_RUN, stage_index=1,
                    parent_terminal_binding=self.bodies[1]["terminal"], max_checkpoint_bytes=MAX_BYTES)
        checkpoint = self.root / self.bodies[1]["parent"]["checkpoint"]["path"]
        copy = loader.apply_formal_parent_state
        def change(**kwargs):
            result = copy(**kwargs)
            checkpoint.write_bytes(b"incomplete")
            return result
        with patch.object(loader, "apply_formal_parent_state", change):
            with self.assertRaisesRegex(ValueError, "checkpoint bytes"):
                load_formal_parent_checkpoint(**args)
        self.assertEqual(state_hash(model), before)
        with self.assertRaisesRegex(ValueError, "checkpoint bytes"):
            load_formal_parent_checkpoint(**args)


if __name__ == "__main__":
    unittest.main()
