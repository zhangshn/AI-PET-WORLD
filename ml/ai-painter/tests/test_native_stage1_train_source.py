import copy
import io
from pathlib import Path
import unittest
from unittest.mock import patch
import numpy as np
from PIL import Image
from ai_painter.complete_world.native_stage1_train_source import (
    GEOMETRY, V9_POLICY, V9_RUN, V10_POLICY, V10_RUN, V11_POLICY, V11_RUN, V12_POLICY, V12_RUN, V13_POLICY, V13_RUN,
    V14_POLICY, V14_RUN, NativeStage1TrainSource, NativeStageTrainSource, bound_json, object_geometry, plane)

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
