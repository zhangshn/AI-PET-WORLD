import copy
import io
from pathlib import Path
import unittest
from unittest.mock import patch
import numpy as np
from PIL import Image
from ai_painter.complete_world.native_stage1_train_source import (
    GEOMETRY, V9_POLICY, V9_RUN, V10_POLICY, V10_RUN, V11_POLICY, V11_RUN, V12_POLICY, V12_RUN, V13_POLICY, V13_RUN,
    V14_POLICY, V14_RUN, V15_POLICY, V15_RUN, V16_POLICY, V16_RUN, NativeStage1TrainSource, NativeStageTrainSource,
    V17_POLICY, V17_RUN, V18_POLICY, V18_RUN, V19_RUN, V20_RUN, V21_RUN, V22_RUN, V23_RUN, V24_RUN,
    V25_RUN, V26_RUN, V27_RUN, V28_RUN, V29_RUN, V30_RUN,
    bound_json, object_geometry, plane)

ROOT=Path(__file__).resolve().parents[3]


class DiscretePlaneTests(unittest.TestCase):
    def test_nearest_rejects_whole_structure_loss_but_allows_empty_and_sampled_masks(self):
        def read(values, method=Image.Resampling.NEAREST):
            raw = io.BytesIO()
            Image.fromarray(values).save(raw, format="PNG")
            return plane(raw.getvalue(), "L", method)

        mask = np.zeros((768, 1024), dtype=np.uint8)
        self.assertFalse(read(mask).any())
        mask[:, 524] = 255
        with self.assertRaisesRegex(ValueError, "nonempty discrete"):
            read(mask)
        self.assertTrue(read(mask, Image.Resampling.BILINEAR).any())
        mask.fill(0)
        mask[1, 525] = 255
        reduced = read(mask)
        self.assertEqual(np.count_nonzero(reduced), 1)
        self.assertEqual(reduced[0, 262], 255)


class Stage1SourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source=NativeStage1TrainSource(ROOT)

    def test_bias_candidate_keeps_membership_without_granting_failed_parent(self):
        previous = bound_json(ROOT, V17_POLICY)
        candidate = bound_json(ROOT, V18_POLICY)
        self.assertEqual(candidate["initialState"], previous["initialState"])
        self.assertEqual(candidate["biasCorrection"]["failure"]["policy"],
                         dict(V17_POLICY, bytes=(ROOT / V17_POLICY["path"]).stat().st_size))
        for stage in (1, 2):
            reader = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V18_RUN)
            old = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V17_RUN)
            self.assertEqual(len(reader.ids), 48)
            self.assertEqual(reader.ids, old.ids)
        info = NativeStageTrainSource(ROOT, stage=1, stage0_run=V17_RUN).parent_evidence()
        self.assertEqual(info["reason"], "failed_closed")
        self.assertEqual(info["failureEvidence"], "worker_and_pair_failure")
        self.assertEqual((info["sealedPairs"], info["unconfirmedSegment"]), (360, 16))
        self.assertEqual(info["automaticRetries"], 0)
        self.assertNotIn("generatorStateSha256", info)

    def test_host_admission_does_not_promote_interrupted_v23(self):
        for stage in (1, 2):
            old = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V23_RUN)
            new = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V24_RUN)
            self.assertEqual(len(new.ids), 48)
            self.assertEqual(new.ids, old.ids)
        info = NativeStageTrainSource(ROOT, stage=1, stage0_run=V23_RUN).parent_evidence()
        self.assertEqual(info["reason"], "failed_closed")
        self.assertEqual((info["sealedPairs"], info["unconfirmedSegment"]), (168, 8))
        self.assertEqual(info["automaticRetries"], 0)
        self.assertNotIn("generatorStateSha256", info)

    def test_resource_stop_does_not_promote_v22(self):
        for stage in (1, 2):
            prior = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V22_RUN)
            candidate = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V23_RUN)
            self.assertEqual(len(candidate.ids), 48)
            self.assertEqual(candidate.ids, prior.ids)
        info = NativeStageTrainSource(ROOT, stage=1, stage0_run=V22_RUN).parent_evidence()
        self.assertEqual(info["reason"], "failed_closed")
        self.assertEqual((info["sealedPairs"], info["unconfirmedSegment"]), (288, 13))
        self.assertEqual(info["automaticRetries"], 0)
        self.assertNotIn("generatorStateSha256", info)

    def test_entry_forecast_preserves_inputs_and_keeps_failed_v29_out(self):
        for stage in (1, 2):
            old = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V29_RUN)
            current = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V30_RUN)
            self.assertEqual(current.ids, old.ids)
        info = NativeStageTrainSource(ROOT, stage=1, stage0_run=V29_RUN).parent_evidence()
        self.assertEqual(info["reason"], "failed_closed")
        self.assertEqual((info["sealedPairs"], info["unconfirmedSegment"]), (48, 3))
        self.assertEqual(info["automaticRetries"], 0)
        self.assertNotIn("generatorStateSha256", info)

    def test_clock_stop_rejects_v26_and_does_not_change_the_dataset(self):
        earlier = NativeStageTrainSource(ROOT, stage=1, stage0_run=V26_RUN)
        parent = earlier.parent_evidence()
        self.assertEqual(parent["reason"], "failed_closed")
        self.assertEqual((parent["sealedPairs"], parent["unconfirmedSegment"]), (240, 11))
        self.assertEqual(parent["restoreEvidence"], "prior_state_verified")
        self.assertNotIn("generatorStateSha256", parent)
        for stage in (1, 2):
            target = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V27_RUN)
            self.assertEqual(earlier.ids, target.ids)

    def test_norm_profile_preserves_training_inputs_without_promoting_v18(self):
        for current, previous, pairs, segment in ((V19_RUN, V18_RUN, 336, 15), (V20_RUN, V19_RUN, 408, 18),
                                                  (V21_RUN, V20_RUN, 504, 22), (V22_RUN, V21_RUN, 480, 21),
                                                  (V25_RUN, V24_RUN, 768, 33), (V26_RUN, V25_RUN, 720, 31),
                                                  (V28_RUN, V27_RUN, 576, 25), (V29_RUN, V28_RUN, 552, 24)):
            with self.subTest(run=current):
                for stage in (1, 2):
                    candidate = NativeStageTrainSource(ROOT, stage=stage, stage0_run=current)
                    prior = NativeStageTrainSource(ROOT, stage=stage, stage0_run=previous)
                    self.assertEqual(len(candidate.ids), 48)
                    self.assertEqual(candidate.ids, prior.ids)
                info = NativeStageTrainSource(ROOT, stage=1, stage0_run=previous).parent_evidence()
                self.assertEqual(info["reason"], "failed_closed")
                self.assertEqual(info["failureEvidence"], "worker_and_pair_failure")
                self.assertEqual((info["sealedPairs"], info["unconfirmedSegment"]), (pairs, segment))
                self.assertEqual(info["automaticRetries"], 0)
                self.assertNotIn("generatorStateSha256", info)

    def test_contrast_origin_preserves_membership_and_rejects_substitution(self):
        policy = bound_json(ROOT, V17_POLICY)
        self.assertEqual(policy["model"], "terrain_ecology_native_terrain_contrast_v1")
        self.assertNotEqual(policy["initialState"], bound_json(ROOT, V16_POLICY)["initialState"])
        for stage in (1, 2):
            reader = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V17_RUN)
            self.assertEqual(len(reader.ids), 48)
            self.assertEqual(reader.ids, NativeStageTrainSource(ROOT, stage=stage, stage0_run=V16_RUN).ids)
        for target, field, replacement, error in (
                (V17_POLICY, "model", bound_json(ROOT, V16_POLICY)["model"], "policy identity"),
                (policy["sourceOperands"], "parentCheckpoint", V16_RUN, "independent native origin")):
            def substitute(root, binding):
                value = bound_json(root, binding)
                if binding == target:
                    value[field] = replacement
                return value
            with self.subTest(field=field), patch(
                    "ai_painter.complete_world.native_stage1_train_source.bound_json", side_effect=substitute):
                with self.assertRaisesRegex(ValueError, error):
                    NativeStageTrainSource(ROOT, stage=1, stage0_run=V17_RUN)

    def test_real_members_metadata_only_and_corrected_164(self):
        self.assertEqual(len(self.source),48)
        corrected=[]
        with patch("ai_painter.complete_world.native_stage1_train_source.plane",side_effect=AssertionError("raster opened")):
            for row in self.source._rows:
                p=bound_json(ROOT,row["conditionPack"])
                self.source._identity(row,p)
                if "sourceCorrection" in row:corrected.append(row["sampleId"])
        self.assertEqual(corrected,["mvp64-slot164-objects-v5-20261020"])

    def test_v9_train_order_and_corrected_slots_are_bound_to_the_producer(self):
        reader = NativeStage1TrainSource(ROOT, stage0_run=V9_RUN)
        policy = bound_json(ROOT, V9_POLICY)
        self.assertEqual(reader.source_release, policy["sourceRelease"])
        self.assertEqual(reader.manifest["splits"]["train"], policy["trainMembership"])
        self.assertNotEqual(reader.source_release, self.source.source_release)
        differences = []
        for i, row in enumerate(reader._rows):
            old = self.source._rows[i]
            if old == row:
                continue
            differences.append(row["sampleId"])
            self.assertEqual(row["parentSampleId"], old["sampleId"])
            self.assertEqual(row["conditionPack"], old["conditionPack"])
            sample = reader.read_arrays(i)
            self.assertEqual(sample["split"], "train")
            self.assertEqual(sample["image"].shape, (3, 384, 512))
            self.assertEqual(sample["conditions"].shape, (23, 384, 512))
            self.assertEqual(sample["sourceImage"], row["image"])
        self.assertEqual(differences, ["mvp64-slot146-guide-20261210", "mvp64-slot147-guide-20261211",
                                       "mvp64-slot149-guide-20261211", "mvp64-slot163-guide-20261208"])

    def test_fresh_runs_preserve_train_only_guides_and_have_their_own_identity(self):
        prior = bound_json(ROOT, V14_POLICY)
        for run, ref in ((V15_RUN, V15_POLICY), (V16_RUN, V16_POLICY)):
            with self.subTest(run=run):
                policy = bound_json(ROOT, ref)
                self.assertEqual(policy["runId"], run)
                self.assertNotEqual(policy["service"]["realRunRoot"], prior["service"]["realRunRoot"])
                self.assertFalse(policy["privateCheckpointsInherited"])
                for key in ("trainMembership", "validationMembership", "sourceRelease", "sourceOperands"):
                    self.assertEqual(policy[key], prior[key])
                for stage in (1, 2):
                    reader = NativeStageTrainSource(ROOT, stage=stage, stage0_run=run)
                    self.assertEqual(len(reader.ids), 48)
                    self.assertEqual(reader.ids, NativeStageTrainSource(ROOT, stage=stage, stage0_run=V14_RUN).ids)
                prior = policy

    def test_failed_heartbeat_cannot_count_in_memory_updates_or_supply_a_parent(self):
        failed = NativeStageTrainSource(ROOT, stage=1, stage0_run=V15_RUN).parent_evidence()
        self.assertEqual(failed["reason"], "failed_closed")
        self.assertEqual(failed["unconfirmedSegment"], 17)
        self.assertEqual(failed["sealedPairs"], 384)
        self.assertEqual(failed["verifiedTrainPairs"], 384)
        self.assertEqual(failed["verifiedFullEpochs"], 8)
        self.assertNotIn("generatorStateSha256", failed)
        ref = bound_json(ROOT, V16_POLICY)["publicationCorrection"]
        self.assertEqual(failed["lastSealSha256"], ref["seal"]["sha256"])
        self.assertEqual(failed["terminal"], ref["terminal"])
        self.assertEqual(bound_json(ROOT, ref["pending"])["completedInMemory"], {"D":408, "G":407})

    def test_v14_uses_registered_guides_without_relabeling_v13(self):
        policy, prior = bound_json(ROOT, V14_POLICY), bound_json(ROOT, V13_POLICY)
        self.assertEqual(policy["runId"], V14_RUN)
        self.assertNotEqual(policy["sourceRelease"], prior["sourceRelease"])
        self.assertEqual(policy["validationMembership"]["sha256"], prior["validationMembership"]["sha256"])
        for stage in (1, 2):
            reader = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V14_RUN)
            previous = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V13_RUN)
            pairs = [(a, b) for a, b in zip(previous.ids, reader.ids, strict=True) if a != b]
            self.assertEqual(dict(pairs), {
                "ai-cold-start-v7-v7-capacity-slot-183-bamboo-grove-v2": "mvp64-slot183-monsoon-bamboo-20261215",
                "ai-cold-start-v7-v7-capacity-slot-184-seasonal-evergreen-semi-evergreen-forest-v3":
                    "mvp64-slot184-seasonal-forest-20261215",
            })
            with patch("ai_painter.complete_world.native_stage1_train_source.bound_json", return_value=prior):
                with self.assertRaisesRegex(ValueError, "policy identity"):
                    NativeStageTrainSource(ROOT, stage=stage, stage0_run=V14_RUN)

    def test_v13_preserves_v12_inputs_without_reusing_its_run(self):
        policy, prior = bound_json(ROOT, V13_POLICY), bound_json(ROOT, V12_POLICY)
        self.assertEqual(policy["runId"], V13_RUN)
        for key in ("trainMembership", "sourceRelease", "sourceOperands"):
            self.assertEqual(policy[key], prior[key])
        for stage in (1, 2):
            reader = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V13_RUN)
            self.assertEqual(len(reader.ids), 48)
            with patch("ai_painter.complete_world.native_stage1_train_source.bound_json", return_value=prior):
                with self.assertRaisesRegex(ValueError, "policy identity"):
                    NativeStageTrainSource(ROOT, stage=stage, stage0_run=V13_RUN)

    def test_v12_only_adopts_the_two_registered_train_images(self):
        policy, prior = bound_json(ROOT, V12_POLICY), bound_json(ROOT, V11_POLICY)
        self.assertEqual(policy["runId"], V12_RUN)
        self.assertNotEqual(policy["sourceRelease"], prior["sourceRelease"])
        self.assertEqual(policy["validationMembership"]["sha256"], prior["validationMembership"]["sha256"])
        for stage in (1, 2):
            reader = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V12_RUN)
            previous = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V11_RUN)
            self.assertEqual(len(reader.ids), 48)
            self.assertEqual(set(reader.ids)-set(previous.ids),
                             {"mvp64-slot148-red-earth-20261214", "mvp64-slot188-dry-transition-20261214"})
            with patch("ai_painter.complete_world.native_stage1_train_source.bound_json", return_value=prior):
                with self.assertRaisesRegex(ValueError, "policy identity"):
                    NativeStageTrainSource(ROOT, stage=stage, stage0_run=V12_RUN)

    def test_v11_shares_v10_sources_but_cannot_use_its_policy(self):
        policy, prior = bound_json(ROOT, V11_POLICY), bound_json(ROOT, V10_POLICY)
        self.assertEqual(policy["runId"], V11_RUN)
        self.assertNotEqual(policy["objective"], prior["objective"])
        for key in ("trainMembership", "sourceOperands", "sourceRelease"):
            self.assertEqual(policy[key], prior[key])
        for stage in (1, 2):
            reader = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V11_RUN)
            self.assertEqual(len(reader.ids), 48)
            self.assertEqual(reader.source_release, policy["sourceRelease"])
            with patch("ai_painter.complete_world.native_stage1_train_source.bound_json", return_value=prior):
                with self.assertRaisesRegex(ValueError, "policy identity"):
                    NativeStageTrainSource(ROOT, stage=stage, stage0_run=V11_RUN)

    def test_v10_uses_a_separate_policy_and_the_same_native_sources(self):
        policy = bound_json(ROOT, V10_POLICY)
        prior = bound_json(ROOT, V9_POLICY)
        self.assertEqual(policy["runId"], V10_RUN)
        self.assertNotEqual(V9_POLICY["sha256"], V10_POLICY["sha256"])
        for key in ("trainMembership", "sourceOperands", "sourceRelease"):
            self.assertEqual(policy[key], prior[key])
        for stage in (1, 2):
            reader = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V10_RUN)
            old = NativeStageTrainSource(ROOT, stage=stage, stage0_run=V9_RUN)
            self.assertEqual(reader.ids, old.ids)
            self.assertEqual(reader._rows, old._rows)
            index = reader.ids.index("mvp64-slot163-guide-20261208")
            self.assertEqual(reader.describe(reader.read_arrays(index)), old.describe(old.read_arrays(index)))
            with patch("ai_painter.complete_world.native_stage1_train_source.bound_json", return_value=prior):
                with self.assertRaisesRegex(ValueError, "policy identity"):
                    NativeStageTrainSource(ROOT, stage=stage, stage0_run=V10_RUN)
            with patch("ai_painter.complete_world.native_stage1_train_source.bound_json", side_effect=FileNotFoundError) as lookup:
                with self.assertRaises(FileNotFoundError):
                    NativeStageTrainSource(ROOT, stage=stage, stage0_run=V10_RUN)
                lookup.assert_called_once_with(ROOT, V10_POLICY)

    def test_full_size_requires_current_lineage_and_cannot_relabel_stage1(self):
        for stage, run in ((True, V9_RUN), (0, V9_RUN), (3, V9_RUN), (2, None), (2, "older")):
            with self.subTest(stage=stage, run=run), self.assertRaises(ValueError):
                NativeStageTrainSource(ROOT, stage=stage, stage0_run=run)
        full = NativeStageTrainSource(ROOT, stage=2, stage0_run=V9_RUN)
        small = NativeStage1TrainSource(ROOT, stage0_run=V9_RUN)
        self.assertEqual(full.ids, small.ids)
        self.assertEqual(full.source_release, small.source_release)
        with self.assertRaisesRegex(ValueError, "sample canvas"):
            full.describe(small.read_arrays(0))
        with self.assertRaisesRegex(ValueError, "condition canvas"):
            object_geometry([np.zeros((384, 512), np.uint8)], [], ["object_instance"], geometry=full.geometry)

    def test_full_size_uses_original_rgb_channels_and_native_object_bounds(self):
        reader = NativeStageTrainSource(ROOT, stage=2, stage0_run=V9_RUN)
        with patch.object(Image.Image, "resize", side_effect=AssertionError("resampled native input")):
            data = reader.read_arrays(0)
        self.assertEqual(data["conditions"].shape, (23, 768, 1024))
        with Image.open(ROOT / data["sourceImage"]["path"]) as image:
            np.testing.assert_array_equal(data["image"], np.array(image, np.float32).transpose(2, 0, 1) / 255)
        for channel, binding in zip(data["conditions"], data["channelBindings"], strict=True):
            with Image.open(ROOT / binding["path"]) as image:
                np.testing.assert_array_equal(channel, np.array(image, np.float32) / 255)
        for obj in data["geometryChecks"]:
            self.assertEqual(obj["patch"][2:], [128, 128])
            self.assertEqual(obj["nativeCoreCentreBounds"], [n + 0.5 for n in obj["coreBoundsInclusive"]])

    def test_v9_missing_or_mixed_data_never_falls_back(self):
        with self.assertRaisesRegex(ValueError, "unregistered stage0"):
            NativeStage1TrainSource(ROOT, stage0_run="other")
        policy = bound_json(ROOT, V9_POLICY)
        for fault in ("missing", "earlier_membership", "earlier_operands", "reordered"):
            def damaged(root, ref):
                if ref == V9_POLICY and fault == "missing":
                    raise FileNotFoundError("missing V9 policy")
                doc = bound_json(root, ref)
                if ref == V9_POLICY and fault == "earlier_membership":
                    doc["trainMembership"] = self.source.manifest["splits"]["train"]
                if ref == policy["sourceOperands"] and fault == "earlier_operands":
                    doc["manifest"] = self.source.source_release
                if ref == policy["trainMembership"] and fault == "reordered":
                    doc["sampleIds"].reverse()
                return doc
            with self.subTest(fault=fault), patch(
                "ai_painter.complete_world.native_stage1_train_source.bound_json", side_effect=damaged
            ), self.assertRaises(FileNotFoundError if fault == "missing" else ValueError):
                NativeStage1TrainSource(ROOT, stage0_run=V9_RUN)

    def test_v9_rejects_mismatched_review_parent_and_task_before_decoding(self):
        reader = NativeStage1TrainSource(ROOT, stage0_run=V9_RUN)
        row = reader._rows[0]
        for key, field, message in (("sourceReview", "passed", "source correction"),
                                    ("sourceCorrection", "parentRgb", "parent geometry"),
                                    ("sourceCorrection", "task", "parent task")):
            def damaged(root, ref):
                doc = bound_json(root, ref)
                if ref == row[key]:
                    if field == "passed":
                        doc[field] = False
                    else:
                        doc[field]["sha256"] = "0" * 64
                return doc
            with self.subTest(field=field), patch(
                "ai_painter.complete_world.native_stage1_train_source.bound_json", side_effect=damaged
            ), patch("ai_painter.complete_world.native_stage1_train_source.plane", side_effect=AssertionError("decoded")), \
                    self.assertRaisesRegex(ValueError, message):
                reader.read_arrays(0)

    def test_foreign_member_and_swapped_rgb_rejected_before_pixel_use(self):
        with self.assertRaisesRegex(ValueError,"training index"):
            self.source.read_arrays(-1)
        reader=NativeStage1TrainSource(ROOT);rows=copy.deepcopy(list(reader._rows))
        rows[0]["image"]=rows[1]["image"];reader._rows=tuple(rows)
        with self.assertRaisesRegex(ValueError,"training source pair"):
            reader.read_arrays(0)
        rows[0]["split"]="validation"
        with self.assertRaisesRegex(ValueError,"training source pair"):
            reader.read_arrays(0)

    def test_wrong_source_dimensions_and_mode_rejected(self):
        for size,mode in [((256,192),"RGB"),((1024,768),"L")]:
            f=io.BytesIO();Image.new(mode,size).save(f,"PNG")
            with self.assertRaisesRegex(ValueError,"native PNG dimensions/mode"):
                plane(f.getvalue(),"RGB",Image.Resampling.LANCZOS)

    def test_core_role_and_edge_clipped_support_in_original_coordinates(self):
        order=("object_instance","object_footprints","object_tree","object_rock","object_vegetation")
        channels=[np.zeros(GEOMETRY.spatial_shape,dtype=np.uint8) for _ in order]
        for i in (0,1,2):channels[i][:3,:4]=1 if i==0 else 255
        table=[{"value":1,"kind":"tree","objectId":"s","footprint":{"x":0,"y":0,"width":8,"height":6}}]
        row=object_geometry(channels,table,order)[0]
        self.assertEqual(row["corePixels"],12);self.assertEqual(row["supportRadius"],16)
        self.assertEqual(row["supportBoundsExclusive"],[0,0,20,19])
        bad=copy.deepcopy(table);bad[0]["footprint"]["x"]=450
        with self.assertRaisesRegex(ValueError,"native core outside"):
            object_geometry(channels,bad,order)
        bad=copy.deepcopy(table);bad[0]["kind"]="rock"
        with self.assertRaisesRegex(ValueError,"object role"):
            object_geometry(channels,bad,order)
        with self.assertRaisesRegex(ValueError,"instance labels"):
            object_geometry(channels,[],order)


class NativeParentReadbackTests(unittest.TestCase):
    """Local evidence only; never synthesize a passed stage or load a checkpoint."""
    def source(self, run, stage=1):
        folder = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / run
        if not (folder/"opening.json").is_file():
            self.skipTest("local native training evidence unavailable")
        return NativeStageTrainSource(ROOT, stage=stage, stage0_run=run)

    def refuse(self, run, reason, terminal=None, stage=1):
        from ai_painter.complete_world.split_formal_training import load_formal_parent_checkpoint
        with self.assertRaisesRegex(ValueError, reason):
            load_formal_parent_checkpoint(root=ROOT, model=None, parent_terminal_binding=terminal,
                                         source_run_id=run, batch_run_id=None, package_id=None,
                                         max_checkpoint_bytes=1, stage_index=stage)

    def test_new_opening_checks_boot_identity_order_and_machine(self):
        from ai_painter.complete_world.native_stage1_train_source import _check_opening_host, _service_utc
        old = dict(BootProvider="Microsoft-Windows-Kernel-General", BootEventId=12,
                   BootEventRecordId=25, MachineIdentitySha256="b" * 64,
                   BootEventUtc="2026-12-15T02:00:00.1000000Z", OsBootUtc="2026-12-15T02:00:00.0000000Z",
                   ObservedUtc="2026-12-15T03:00:00.0000000Z")
        start = _service_utc("2026-12-16T02:00:00.000Z")
        host = dict(old, ObservedUtc="2026-12-16T01:59:59.1234567Z")
        _check_opening_host(host, old, start)
        _check_opening_host(dict(host, BootEventRecordId=26, BootEventUtc="2026-12-16T01:00:00.1000000Z",
                                 OsBootUtc="2026-12-16T01:00:00.0000000Z"), old, start)
        for change in (dict(BootEventRecordId=24), dict(BootEventRecordId=26),
                       dict(BootEventUtc="2026-12-15T02:00:00.4000000Z"),
                       dict(ObservedUtc="2026-12-16T02:01:00.0000000Z"), dict(MachineIdentitySha256="a" * 64)):
            with self.subTest(change=change), self.assertRaises(ValueError):
                _check_opening_host(dict(host, **change), old, start)

    def test_windows_observation_does_not_accept_a_reused_pid_or_infer_death_on_denial(self):
        import sys
        if sys.platform != "win32":
            self.skipTest("Windows process query")
        import os
        import _winapi
        from ai_painter.complete_world.native_stage1_train_source import _host_observation
        wrong_creation = "2000-01-01T00:00:00.0000000Z"
        self.assertEqual(_host_observation(os.getpid(), wrong_creation), "pid_reused")
        with patch.object(_winapi, "OpenProcess", side_effect=PermissionError(13, "denied", None, 5)):
            self.assertEqual(_host_observation(os.getpid(), wrong_creation), "unknown")
        with patch.object(_winapi, "OpenProcess", side_effect=OSError(22, "gone", None, 87)):
            self.assertEqual(_host_observation(os.getpid(), wrong_creation), "absent")

    def test_v15_checks_sealed_samples_in_seed_order_even_when_both_ledgers_agree(self):
        import json
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        source = self.source(V15_RUN)
        proof = _NativeParent(source)
        if not proof.present("segments/01/seal.json"):
            self.skipTest("no committed V15 segment")
        observation = source.parent_evidence()
        self.assertGreaterEqual(observation["verifiedTrainPairs"], 24)
        self.assertEqual(observation["verifiedTrainPairs"], observation["sealedPairs"])
        self.assertEqual(observation["verifiedFullEpochs"], observation["sealedPairs"] // 48)
        self.assertEqual(len(observation["verifiedOrderSha256"]), 64)

        original = _NativeParent.record_bytes
        for fault in ("wrong_order", "foreign_image", "missing_pair", "update", "history", "ledger_only"):
            def corrupt(reader, name, binding):
                data = original(reader, name, binding)
                ledger = name == "segments/01/pairs.jsonl"
                if not ledger and (name != "segments/01/result.json" or fault == "ledger_only"):
                    return data
                result = None if ledger else json.loads(data)
                rows = [json.loads(line) for line in data.splitlines()] if ledger else result["trainingRows"]
                if fault == "wrong_order":
                    rows[0]["position"], rows[1]["position"] = rows[1]["position"], rows[0]["position"]
                elif fault == "foreign_image":
                    rows[0]["image"] = rows[1]["image"]
                elif fault == "missing_pair":
                    rows.pop()
                elif fault == "update":
                    rows[0]["ledger"]["discriminator"] = 0
                else:
                    rows[0]["historySha256"] = "0" * 64
                return (b"\n".join(json.dumps(row).encode() for row in rows) if ledger
                        else json.dumps(result).encode())

            with self.subTest(fault=fault), patch.object(_NativeParent, "record_bytes", corrupt):
                evidence = source.parent_evidence()
                self.assertEqual(evidence["reason"], "parent_evidence_unavailable")
                self.assertNotIn("verifiedTrainPairs", evidence)

    def test_fresh_dispatch_cannot_substitute_previous_or_reorder_phases(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        source = self.source(V15_RUN)
        proof = _NativeParent(source)
        spec = bound_json(ROOT, V15_POLICY)
        opening, accepted = proof.read("opening.json"), proof.event("accepted")
        proof.verify_fresh_opening(spec, opening, accepted)
        old = _NativeParent(self.source(V14_RUN)).read("opening.json")
        with self.assertRaisesRegex(ValueError, "foreign qualification"):
            proof.verify_fresh_opening(spec, dict(opening, grant=old["grant"]), accepted)
        with self.assertRaisesRegex(ValueError, "unbound opening"):
            proof.verify_fresh_opening(spec, opening, dict(accepted, opening=old["policy"]))
        import json
        loads = json.loads
        def swapped(data):
            record = loads(data)
            if isinstance(record, dict) and record.get("mode") == "formal_stage0_single_attempt":
                record["qualification"]["phases"].reverse()
            return record
        with patch("json.loads", side_effect=swapped), self.assertRaisesRegex(ValueError, "foreign qualification"):
            proof.verify_fresh_opening(spec, opening, accepted)

    def test_deadline_contract_clips_to_original_run_without_using_current_time(self):
        from datetime import timedelta
        from ai_painter.complete_world.native_stage1_train_source import _opening_window, _ticket_in_window
        spec = bound_json(ROOT, V12_POLICY)
        opening = {"startedAtUtc": "2020-01-01T23:15:00.000Z", "runDeadlineUtc": "2020-01-02T08:15:00.000Z"}
        window = _opening_window(spec, opening)
        start, end = window
        self.assertEqual(end-start, timedelta(seconds=spec["budget"]["maxRunSeconds"]))

        def stamp(dt):
            return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z")

        def valid(issued, deadline, final=False):
            ticket = dict(opening, issuedAtUtc=stamp(issued), segmentDeadlineUtc=stamp(deadline))
            return _ticket_in_window(spec, window, ticket, final=final)

        ms = timedelta(milliseconds=1)
        for final, seconds in ((False, 840), (True, 120)):
            cap = timedelta(seconds=seconds)
            with self.subTest(final=final):
                self.assertTrue(valid(start, start+cap, final))
                self.assertTrue(valid(end-timedelta(seconds=1), end, final))
                self.assertFalse(valid(start-ms, start-ms+cap, final))
                self.assertFalse(valid(start, start+cap+ms, final))
                self.assertFalse(valid(start, start, final))
                self.assertFalse(valid(end-999*ms, end, final))
                self.assertFalse(valid(end-2*ms, end+ms, final))
                self.assertFalse(valid(end, end+cap, final))
        for value in (None, "invalid", "2020-01-02T08:15:00.001Z", "2020-01-02T08:15:00.000"):
            self.assertIsNone(_opening_window(spec, dict(opening, runDeadlineUtc=value)))

    def test_deadline_mismatch_reaches_cli_and_loader_without_erasing_terminal(self):
        import hashlib
        import json
        import sys
        from contextlib import redirect_stdout
        from datetime import datetime, timedelta
        import verify_native_stage1_train_source as cli
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        from ai_painter.complete_world.split_formal_training import load_formal_parent_checkpoint
        source = self.source(V12_RUN)
        root = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / V12_RUN
        opening = root / "opening.json"
        ticket = root / "segments/05/ticket.json"
        event = root / "events/start-05.json"
        original = source.parent_evidence()
        self.assertEqual(original["reason"], "failed_closed")
        real_open, real_present = Path.open, _NativeParent.present

        def later(value):
            stamp = datetime.fromisoformat(value.replace("Z", "+00:00")) + timedelta(milliseconds=1)
            return stamp.isoformat(timespec="milliseconds").replace("+00:00", "Z")

        def encoded(record):
            return (json.dumps(record, indent=2) + "\n").encode()

        for pending in (True, False):
            # Hide only the terminal and worker receipt in the private pending view.
            def present(reader, name):
                if pending and name in ("terminal.json", "events/terminal.json", "segments/05/ownership.json"):
                    return False
                return real_present(reader, name)

            for fault in ("original", "opening", "runDeadlineUtc", "segmentDeadlineUtc", "issuedAtUtc"):
                changed = {}
                if fault == "opening":
                    record = json.loads(opening.read_bytes())
                    record["runDeadlineUtc"] = later(record["runDeadlineUtc"])
                    changed[opening] = encoded(record)
                elif fault != "original":
                    record = json.loads(ticket.read_bytes())
                    record[fault] = record["segmentDeadlineUtc"] if fault == "issuedAtUtc" else later(record[fault])
                    changed[ticket] = encoded(record)
                    # Keep the start-event SHA consistent to exercise the time gate itself.
                    start = json.loads(event.read_bytes())
                    start["ticket"].update(bytes=len(changed[ticket]), sha256=hashlib.sha256(changed[ticket]).hexdigest())
                    changed[event] = encoded(start)

                def read(path, *args, **kwargs):
                    return io.BytesIO(changed[path]) if path in changed else real_open(path, *args, **kwargs)

                with self.subTest(pending=pending, fault=fault), patch.object(Path, "open", read), \
                     patch.object(_NativeParent, "present", present), patch.object(_NativeParent, "host_sequence", return_value=[]):
                    info = source.parent_evidence()
                    self.assertEqual(info["sealedPairs"], 96)
                    self.assertEqual(info["automaticRetries"], 0)
                    if pending:
                        self.assertNotIn("terminal", info)
                    else:
                        self.assertEqual(info["terminal"], original["terminal"])
                        self.assertEqual(info["terminalStatus"], "failed_closed")
                    if fault == "original":
                        self.assertEqual(info["reason"], "unsealed_job_receipt_missing" if pending else "failed_closed")
                        continue
                    self.assertEqual(info["missingOrInvalid"], "opening_deadline" if fault == "opening" else "ticket_deadline")
                    self.assertNotIn("unconfirmedSegment", info)
                    self.assertNotIn("failureEvidence", info)
                    self.assertNotIn("restoreEvidence", info)
                    if fault != "runDeadlineUtc":
                        continue
                    output = io.StringIO()
                    with patch.object(sys, "argv", ["verify", "--verify-train48", "--stage0-run", V12_RUN]), \
                         patch.object(NativeStageTrainSource, "read_arrays", side_effect=StopIteration), \
                         redirect_stdout(output), self.assertRaises(StopIteration):
                        cli.main()
                    header = json.loads(output.getvalue())
                    self.assertFalse(header["stageTrainingAuthorized"])
                    self.assertEqual(header["parentEvidence"], info)
                    with self.assertRaisesRegex(ValueError, "reserved_segment_evidence_unavailable") as failure:
                        load_formal_parent_checkpoint(root=ROOT, model=None, parent_terminal_binding=info.get("terminal"),
                                                     source_run_id=V12_RUN, batch_run_id=None, package_id=None,
                                                     max_checkpoint_bytes=1, stage_index=1)
                    self.assertEqual(failure.exception.parent_evidence, info)

    def test_deadline_final_readback_uses_verifier_budget_and_preserves_review_refusal(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        source = self.source(V13_RUN)
        original = source.parent_evidence()
        self.assertEqual(original["reason"], "stage0_quality_rejected")
        self.assertEqual(original["predictionEvidence"], "not_read")
        read = _NativeParent.read

        def altered(reader, name, *args):
            row = read(reader, name, *args)
            if name.endswith("/final-readback-ticket.json"):
                row["segmentDeadlineUtc"] = row["runDeadlineUtc"]
            return row

        with patch.object(_NativeParent, "read", altered):
            info = source.parent_evidence()
        self.assertEqual(info["terminalStatus"], original["terminalStatus"])
        self.assertEqual(info["terminal"], original["terminal"])
        self.assertEqual(info["sealedPairs"], 1152)
        self.assertEqual(info["missingOrInvalid"], "final_readback_deadline")
        self.assertNotIn("finalReload", info)
        self.assertNotIn("ticketSha256", info)
        self.assertNotIn("finalReloadResultSha256", info)

    def test_interruption_preserves_counts_and_refuses_unconfirmed_segment(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        reader = self.source(V14_RUN)
        if not (ROOT / ".runtime/ai-painter/native-stage0-formal-training" / V14_RUN / "segments/17/ticket.json").is_file():
            self.skipTest("interruption evidence unavailable")
        # Replay the pre-closure observation even after the service writes its deadline decision.
        present = _NativeParent.present
        def before_closure(proof, name):
            return name not in ("terminal.json", "events/terminal.json") and present(proof, name)

        with patch.object(_NativeParent, "present", before_closure):
            self.check_unsealed_host(reader)

    def check_unsealed_host(self, reader):
        with patch("ai_painter.complete_world.native_stage1_train_source._host_observation", return_value="absent"):
            info = reader.parent_evidence()
            self.assertEqual(info["reason"], "host_lost_unsealed_job_no_rerun")
            self.assertEqual((info["sealedSegments"], info["sealedPairs"], info["unconfirmedSegment"]), (16,384,17))
            self.assertEqual(info["automaticRetries"], 0)
            self.assertNotIn("terminal", info)
            self.assertEqual(info["restoredFromSealSha256"], info["lastSealSha256"])
            self.refuse(V14_RUN, info["reason"])
        for host in ("running", "unknown", "pid_reused"):
            with self.subTest(host=host), patch("ai_painter.complete_world.native_stage1_train_source._host_observation",
                                               return_value=host):
                reason = "host_lost_unsealed_job_no_rerun" if host=="pid_reused" else "unsealed_job_receipt_missing"
                self.assertEqual(reader.parent_evidence()["reason"], reason)

    def test_expired_service_keeps_unsealed_evidence_without_certifying_cleanup(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        reader = self.source(V14_RUN)
        if not (ROOT / ".runtime/ai-painter/native-stage0-formal-training" / V14_RUN / "terminal.json").is_file():
            self.skipTest("deadline decision unavailable")
        with patch("ai_painter.complete_world.native_stage1_train_source._host_observation", return_value="absent"):
            info = reader.parent_evidence()
            self.assertEqual(info["terminalStatus"], "failed_closed")
            self.assertEqual(info["reason"], "reserved_segment_evidence_unavailable")
            self.assertEqual(info["missingOrInvalid"], "ownership")
            self.assertEqual(info["interruptionObservation"], "host_lost_unsealed_job_no_rerun")
            self.assertEqual((info["sealedPairs"], info["reportedUnconfirmedSegment"]), (384, 17))
            self.assertEqual(info["restoredFromSealSha256"], info["lastSealSha256"])
            self.assertNotIn("ownershipSha256", info)
            self.assertNotIn("failureEvidence", info)
            self.refuse(V14_RUN, info["reason"], info["terminal"])
        original = _NativeParent.read
        def premature(proof, name, *args):
            value = original(proof, name, *args)
            if name == "terminal.json":
                value["atUtc"] = "2026-12-15T14:19:36.970Z"
            return value
        with patch.object(_NativeParent, "read", premature):
            self.assertEqual(reader.parent_evidence(), {"reason": "parent_evidence_unavailable"})

    def test_rejected_and_interrupted_terminals_are_not_parents_or_interchangeable(self):
        stopped = self.source(V9_RUN).parent_evidence()
        rejected = self.source(V13_RUN).parent_evidence()
        self.assertEqual((stopped["reason"], stopped["sealedPairs"]), ("failed_closed",624))
        self.assertEqual((rejected["reason"], rejected["sealedPairs"]), ("stage0_quality_rejected",1152))
        self.assertEqual(rejected["finalReload"], "verified_records")
        self.refuse(V9_RUN, "failed_closed", stopped["terminal"])
        self.refuse(V13_RUN, "stage0_quality_rejected", rejected["terminal"])
        self.refuse(V13_RUN, "terminal differs", stopped["terminal"])
        self.refuse(V13_RUN, "terminal differs", {**rejected["terminal"],"sha256":"0"*64})
        self.refuse(V13_RUN, "stage1_parent_required", rejected["terminal"], stage=2)

    def test_replaced_and_missing_records_never_become_a_transfer(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        original = _NativeParent.read
        for run, file, key in ((V14_RUN, "segments/17/ticket.json", "previous"),
                               (V14_RUN, "events/host-1.json", "parent"),
                               (V14_RUN, "segments/17/restore-proof.json", "stateDigest"),
                               (V14_RUN, "events/committed-16.json", "receipt"),
                               (V13_RUN, "segments/48/final-readback-result.json", "stateDigest"),
                               (V13_RUN, "events/review-24.json", "review"),
                               (V13_RUN, "review/epoch-24.json", "workerResult"),
                               (V13_RUN, "events/terminal.json", "source")):
            def read(proof, name, *args):
                doc = original(proof, name, *args)
                if name == file:
                    doc.pop(key)
                return doc
            with self.subTest(file=file), patch.object(_NativeParent, "read", read):
                self.assertEqual(self.source(run).parent_evidence()["reason"], "parent_evidence_unavailable")
        reader = self.source(V13_RUN)
        with patch.object(_NativeParent, "read", side_effect=PermissionError):
            self.assertEqual(reader.parent_evidence()["reason"], "parent_evidence_unavailable")
            self.refuse(V13_RUN, "parent_evidence_unavailable")
        reader.source_release = self.source(V9_RUN).source_release
        self.assertEqual(reader.parent_evidence()["reason"], "parent_evidence_unavailable")

    def test_evidence_change_during_read_fails_closed(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        reader = self.source(V14_RUN)
        present = _NativeParent.present
        observed = []

        def changing(proof, name):
            if name == "segments/17/ownership.json":
                observed.append(name)
                if len(observed) > 1:
                    return True
            return present(proof, name)

        with patch.object(_NativeParent, "present", changing):
            self.assertEqual(reader.parent_evidence()["reason"], "parent_evidence_unavailable")
        self.assertEqual(len(observed), 2)

    def test_no_data_only_or_unknown_parent_can_enter_a_file_loader(self):
        from ai_painter.complete_world.split_formal_training import load_formal_parent_checkpoint
        from types import SimpleNamespace
        reader = self.source(V13_RUN)
        wrong_size = SimpleNamespace(native_stage_geometry=self.source(V13_RUN, stage=2).geometry)
        with self.assertRaisesRegex(ValueError, "geometry mismatch"):
            load_formal_parent_checkpoint(root=ROOT, model=wrong_size, parent_terminal_binding=None,
                                         source_run_id=V13_RUN, batch_run_id=None, package_id=None,
                                         max_checkpoint_bytes=1, stage_index=1)
        self.refuse("unregistered", "unregistered native parent", reader.parent_evidence()["terminal"])
        with self.assertRaisesRegex(ValueError, "stage0_quality_rejected") as failure:
            load_formal_parent_checkpoint(root=ROOT, model=SimpleNamespace(native_stage_geometry=reader.geometry),
                                         source_run_id=V13_RUN, batch_run_id=None, package_id=None,
                                         parent_terminal_binding=reader.parent_evidence()["terminal"],
                                         max_checkpoint_bytes=1, stage_index=1)
        self.assertEqual(failure.exception.parent_evidence,
                         reader.parent_evidence(review_terminal=reader.parent_evidence()["terminal"]))

    def test_fixed_handoff_reopens_only_bound_predictions_and_preserves_rejection(self):
        for run in (V10_RUN, V11_RUN, V13_RUN):
            reader = self.source(run)
            header = reader.parent_evidence()
            self.assertEqual(header["predictionEvidence"], "not_read")
            with self.subTest(run=run):
                info = reader.parent_evidence(review_terminal=header["terminal"])
                self.assertEqual((info["reason"], info["predictionEvidence"], info["verifiedPredictions"]),
                                 ("stage0_quality_rejected", "verified", 8))
                self.assertEqual(info["reviewSha256"], header["reviewSha256"])
                from hashlib import sha256
                folder = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / run / "segments/48"
                for role, field in (("ticket", "ticketSha256"), ("result", "finalReloadResultSha256"),
                                    ("ownership", "finalReloadOwnershipSha256"), ("seal", "finalReloadSealSha256")):
                    expected = sha256((folder / f"final-readback-{role}.json").read_bytes()).hexdigest()
                    self.assertEqual(info[field], expected)
                    self.assertEqual(header[field], expected)

    def test_final_reload_requires_same_cpu_reconstruction_and_device_state(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        source = self.source(V13_RUN)
        original = _NativeParent.read
        for key, bad in (("independentCpuReconstruction", False), ("deviceRngBytesVerified", False),
                         ("generatorStateSha256", "invalid"), ("checkpoint", {}), ("stateDigest", {})):
            def changed(proof, name, *args):
                record = original(proof, name, *args)
                if name == "segments/48/result.json":
                    record["checkpointVerification"][key] = bad
                return record
            with self.subTest(key=key), patch.object(_NativeParent, "read", changed):
                evidence = source.parent_evidence()
                self.assertNotIn("recordedGeneratorStateSha256", evidence)
                self.assertNotEqual(evidence.get("finalReload"), "verified_records")

    def test_fixed_handoff_rejects_absent_replaced_or_unstable_png_in_actual_loader(self):
        from ai_painter.complete_world.split_formal_training import load_formal_parent_checkpoint
        header = self.source(V13_RUN).parent_evidence()
        original = Path.open
        for fault, diagnosis in (("missing","missing"), ("swapped","invalid"), ("changed","changed")):
            calls = []
            def opened(path, *args, **kwargs):
                if path.name == "validation-00.png":
                    calls.append(path)
                    if fault == "missing":
                        raise FileNotFoundError(path)
                    if fault == "swapped" or len(calls) > 1:
                        path = path.with_name("validation-01.png")
                return original(path, *args, **kwargs)
            with self.subTest(fault=fault), patch.object(Path, "open", opened), \
                 self.assertRaisesRegex(ValueError, "fixed_review_evidence_unavailable") as failure:
                load_formal_parent_checkpoint(root=ROOT, model=None, parent_terminal_binding=header["terminal"],
                                             source_run_id=V13_RUN, batch_run_id=None, package_id=None,
                                             max_checkpoint_bytes=1, stage_index=1)
            info = failure.exception.parent_evidence
            self.assertEqual((info["missingOrInvalid"], info["predictionIndex"], info["predictionEvidence"]),
                             ("prediction", 0, diagnosis))
            self.assertNotIn("verifiedPredictions", info)
            self.assertEqual(info["reviewStatus"], "stage0_quality_rejected")
            for field in ("terminal", "sealedPairs", "reviewSha256", "terminalStatus"):
                self.assertEqual(info[field], header[field])

    def test_fixed_handoff_rejects_consistent_but_foreign_member_or_position_before_png(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        reader = self.source(V13_RUN)
        header = reader.parent_evidence()
        original = _NativeParent.read
        for fault in ("member", "path", "report_only", "condition", "source", "scope", "score"):
            def corrupt(proof, name, *args):
                doc = original(proof, name, *args)
                if name == "segments/48/result.json":
                    row = doc["validation"]["rows"][0]
                    image = row["image"]
                elif name == "segments/48/final-readback-result.json":
                    row = doc["rows"][0]
                    image = row["originalValidationImage"]
                elif name == "review/epoch-24.json":
                    row = doc["rows"][0]
                    image = row["prediction"]
                    if fault == "report_only":
                        row["prediction"] = doc["rows"][1]["prediction"]
                    if fault == "scope":
                        doc["absolute"]["scopeId"] = doc["rows"][1]["sampleId"]
                    if fault == "score":
                        row["floatRgbMae"] = 1
                else:
                    return doc
                if fault == "member":
                    row["sampleId"] = reader.ids[0]
                elif fault == "path":
                    image["path"] = image["path"].replace("validation-00.png", "validation-01.png")
                elif fault in ("condition", "source") and "conditionPack" in row:
                    row["conditionPack" if fault == "condition" else "sourceImage"]["sha256"] = "0"*64
                return doc
            with self.subTest(fault=fault), patch.object(_NativeParent, "read", corrupt), \
                 patch.object(Image, "open", side_effect=AssertionError("must check identities first")):
                info = reader.parent_evidence(review_terminal=header["terminal"])
                self.assertEqual(info["reason"], "fixed_review_evidence_unavailable")
                self.assertEqual(info["missingOrInvalid"], "subject" if fault == "scope" else "binding")
                self.assertEqual(info["reviewStatus"], "stage0_quality_rejected")

    def test_fixed_membership_is_rebound_only_at_handoff(self):
        reader = self.source(V13_RUN)
        original = Path.open
        def restrict(path, *args, **kwargs):
            if path.suffix == ".png":
                raise AssertionError("unexpected pixel access")
            if path.name == "validation.json":
                raise FileNotFoundError(path)
            return original(path, *args, **kwargs)
        with patch.object(Path, "open", restrict):
            header = reader.parent_evidence()
            self.assertEqual(header["predictionEvidence"], "not_read")
            self.refuse(V13_RUN, "terminal differs", {**header["terminal"], "sha256": "0"*64})
            info = reader.parent_evidence(review_terminal=header["terminal"])
            self.assertEqual((info["missingOrInvalid"], info["predictionEvidence"]), ("membership", "missing"))

    def test_data_cli_reports_evidence_before_reading_pixels(self):
        import io
        import json
        import sys
        from contextlib import redirect_stdout
        import verify_native_stage1_train_source as cli
        self.source(V13_RUN)
        output = io.StringIO()
        original = Path.open
        def train_only(path, *args, **kwargs):
            if path.name == "validation.json" or path.suffix == ".png":
                raise AssertionError("no development split or predictions in training CLI")
            return original(path, *args, **kwargs)
        with patch.object(Path, "open", train_only), \
             patch.object(sys, "argv", ["verify_native_stage1_train_source.py","--verify-train48","--stage0-run",V13_RUN]), \
             patch.object(NativeStageTrainSource, "read_arrays", side_effect=StopIteration), \
             redirect_stdout(output), self.assertRaises(StopIteration):
            cli.main()
        header = json.loads(output.getvalue())
        self.assertFalse(header["stageTrainingAuthorized"])
        self.assertEqual(header["parentEvidence"]["reason"], "stage0_quality_rejected")
        self.assertEqual(header["parentEvidence"]["predictionEvidence"], "not_read")
        self.assertEqual(header["sourceRelease"]["sha256"], header["parentEvidence"]["sourceReleaseSha256"])

    def test_failed_stage_verifies_job_and_original_failure_kind_without_loading(self):
        for run, n, kind in ((V9_RUN, 27, "worker_and_pair_failure"), (V12_RUN, 5, "owner_stop_and_active_pair")):
            with self.subTest(run=run):
                info = self.source(run).parent_evidence()
                self.assertEqual(info["reason"], "failed_closed")
                self.assertEqual(info["unconfirmedSegment"], n)
                self.assertEqual(info["failureEvidence"], kind)
                self.assertEqual(info["restoreEvidence"], "prior_state_verified")
                self.assertEqual(info["restoredFromSealSha256"], info["lastSealSha256"])
                self.assertEqual(len(info["ticketSha256"]), 64)
                self.assertEqual(len(info["ownershipSha256"]), 64)

    def test_terminal_survives_missing_ticket_in_cli_and_loader(self):
        import io
        import json
        import sys
        from contextlib import redirect_stdout
        import verify_native_stage1_train_source as cli
        from ai_painter.complete_world.split_formal_training import load_formal_parent_checkpoint

        for run, n in ((V9_RUN, 27), (V12_RUN, 5)):
            reader = self.source(run)
            original = Path.open
            output = io.StringIO()

            def hide_ticket(path, *args, **kwargs):
                if path.as_posix().endswith(f"/{run}/segments/{n:02d}/ticket.json"):
                    raise FileNotFoundError("missing ticket in read-only fixture")
                return original(path, *args, **kwargs)

            with self.subTest(run=run), patch.object(Path, "open", hide_ticket):
                with patch.object(sys, "argv", ["verify_native_stage1_train_source.py", "--verify-train48",
                                               "--stage0-run", run]), redirect_stdout(output), \
                        patch.object(NativeStageTrainSource, "read_arrays", side_effect=StopIteration), \
                        self.assertRaises(StopIteration):
                    cli.main()
                info = json.loads(output.getvalue())["parentEvidence"]
                self.assertEqual(info["terminalStatus"], "failed_closed")
                self.assertEqual(info["reportedUnconfirmedSegment"], n)
                self.assertNotIn("unconfirmedSegment", info)
                self.assertNotIn("failureEvidence", info)
                self.assertEqual(info["missingOrInvalid"], "ticket")
                self.assertEqual(info["reason"], "reserved_segment_evidence_unavailable")
                with self.assertRaisesRegex(ValueError, info["reason"]) as failure:
                    load_formal_parent_checkpoint(root=reader.root, model=None, parent_terminal_binding=info["terminal"],
                                                 source_run_id=run, batch_run_id=None, package_id=None,
                                                 max_checkpoint_bytes=1, stage_index=1)
                self.assertEqual(failure.exception.parent_evidence, info)

    def test_reserved_segment_substitutions_do_not_invalidate_the_terminal_itself(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        original = _NativeParent.read
        for run, filename, key, kind in (
                (V9_RUN, "ticket.json", "previous", "ticket"),
                (V12_RUN, "ticket.json", "startPair", "ticket"),
                (V9_RUN, "ownership.json", "receipt", "ownership"),
                (V12_RUN, "restore-proof.json", "stateDigest", "restore"),
                (V9_RUN, "pair-failure.json", "officialSegmentCommitted", "failure"),
                (V12_RUN, "active-pair.json", "position", "failure")):
            def substitute(proof, name, *args):
                doc = original(proof, name, *args)
                if name.endswith("/"+filename):
                    doc[key] = None
                return doc

            with self.subTest(run=run, filename=filename), patch.object(_NativeParent, "read", substitute):
                info = self.source(run).parent_evidence()
                self.assertEqual(info["terminalStatus"], "failed_closed")
                self.assertEqual(info["missingOrInvalid"], kind)
                self.assertNotIn("failureEvidence", info)

    def test_cross_run_ticket_bytes_and_missing_clock_ledger_are_not_accepted(self):
        from io import BytesIO
        reader = self.source(V12_RUN)
        self.source(V9_RUN)
        folder = ROOT / ".runtime/ai-painter/native-stage0-formal-training"
        foreign = (folder / V9_RUN / "segments/27/ticket.json").read_bytes()
        original = Path.open
        for filename, fault in (("ticket.json", "ticket"), ("ownership.json", "ownership"),
                                ("pairs.jsonl", "failure"), ("card.csv", "failure")):
            def altered(path, *args, **kwargs):
                if path == folder / V12_RUN / "segments/05" / filename:
                    if filename == "ticket.json":
                        return BytesIO(foreign)
                    if filename == "ownership.json":
                        return BytesIO(b"{")
                    raise FileNotFoundError(filename)
                return original(path, *args, **kwargs)

            with self.subTest(filename=filename), patch.object(Path, "open", altered):
                info = reader.parent_evidence()
                self.assertEqual(info["terminalStatus"], "failed_closed")
                self.assertEqual(info["missingOrInvalid"], fault)
                self.assertEqual(info["sealedPairs"], 96)
                self.assertNotIn("failureEvidence", info)

    def test_stopped_without_job_or_reservation_needs_no_worker_timeout_record(self):
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        proof = _NativeParent(self.source(V9_RUN))
        # Exercise only the discriminator, without creating a terminal or a run.
        with patch.object(proof, "present", return_value=False):
            info = proof.closed_reservation({"sealedSegments": 0}, {}, {"status":"stopped","unconfirmedSegment":None}, None)
            self.assertEqual(info["reason"], "stopped")
            self.assertNotIn("failureEvidence", info)
        with patch.object(proof, "reservation", side_effect=FileNotFoundError):
            info = proof.closed_reservation({"sealedSegments": 0}, {}, {"status":"stopped","unconfirmedSegment":1}, None)
            self.assertEqual(info["reason"], "reserved_segment_evidence_unavailable")
            self.assertEqual(info["missingOrInvalid"], "ticket")
