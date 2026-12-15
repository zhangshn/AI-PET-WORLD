from io import BytesIO
from pathlib import Path
import hashlib
import json
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from ai_painter.complete_world import live_natural_world_stage_input as stage


class LiveNaturalStageInputTests(unittest.TestCase):
    def test_wrong_stage_is_rejected_before_reading(self):
        with patch.object(stage,"load_live_natural_world_input",side_effect=AssertionError("unexpected source read")):
            for value in (-1,2,3,1.0,True,None):
                with self.assertRaisesRegex(ValueError,"Stage0"):
                    stage.load_live_natural_world_stage_input(root=Path.cwd(),descriptor_binding={},stage=value)

    def test_discrete_coordinates_are_native_pixel_centres_and_do_not_mix_labels(self):
        import numpy as np
        from PIL import Image
        raw = np.zeros((768,1024),dtype=np.uint8)
        raw[2,2],raw[2,6],raw[766,1022] = 255,11,29
        b = BytesIO();Image.fromarray(raw).save(b,format="PNG")
        g = stage.NativeStageGeometry(0)
        px = hashlib.sha256(raw.tobytes()).hexdigest()
        disc,disc_sha = stage._resample(b.getvalue(),"nearest",g,px)
        smooth,smooth_sha = stage._resample(b.getvalue(),"bilinear",g,px)
        expected = raw[2::4,2::4]
        self.assertEqual(disc_sha,hashlib.sha256(expected.tobytes()).hexdigest())
        self.assertTrue(np.array_equal(disc.mul(255).round().numpy().astype(np.uint8),expected))
        self.assertLess(smooth[0,0].item(),disc[0,0].item());self.assertNotEqual(smooth_sha,disc_sha)
        with self.assertRaisesRegex(ValueError,"native channel pixels changed"):
            stage._resample(b.getvalue(),"nearest",g,"0"*64)

    def test_discrete_path_loss_is_distinct_from_an_empty_source_at_both_stages(self):
        import numpy as np
        from PIL import Image

        def project(mask, geometry, method="nearest"):
            raw = BytesIO()
            Image.fromarray(mask).save(raw, format="PNG")
            return stage._resample(raw.getvalue(), method, geometry, hashlib.sha256(mask.tobytes()).hexdigest())[0]

        for level in (0, 1):
            with self.subTest(stage=level):
                geometry = stage.NativeStageGeometry(level)
                mask = np.zeros((768, 1024), dtype=np.uint8)
                self.assertFalse(project(mask, geometry).any())
                mask[:, 524] = 255
                with self.assertRaisesRegex(ValueError, "nonempty discrete"):
                    project(mask, geometry)
                self.assertTrue(project(mask, geometry, "bilinear").any())
                mask.fill(0)
                center = int(geometry.native_pixel_centers(0))
                mask[center, center] = 255
                reduced = project(mask, geometry)
                self.assertEqual(reduced.count_nonzero().item(), 1)
                self.assertEqual(reduced[0, 0].item(), 1)

    def test_missing_instance_fails_closed_even_with_an_otherwise_legal_table(self):
        import torch
        order=["object_instance","object_footprints","object_tree","object_rock","object_vegetation"]
        order += ["unused"+str(i) for i in range(18)]
        row={"value":1,"objectId":"unrepresented","kind":"rock","footprint":{"x":8,"y":8,"width":5,"height":5},"blocksMovement":True}
        with self.assertRaisesRegex(ValueError,"instance table and condition labels differ"):
            stage._instance_geometry(torch.zeros((23,192,256)),[row],order,stage.NativeStageGeometry(0))

    def test_verified_native_handoff_resamples_originals_and_preserves_stage_identity(self):
        import numpy as np
        import torch
        from PIL import Image
        from ai_painter.complete_world.natural_world_input_v1 import NaturalWorldModelInput

        ids = ["object_instance", "object_footprints", "object_tree", "object_rock", "object_vegetation"]
        ids += ["channel_" + str(i) for i in range(5, 23)]
        contract = {"channelOrder": ids, "typePartitions": {"discrete": ids[:15], "continuous": ids[15:]},
                    "resize": {"contractId":"discrete_nearest_continuous_bilinear_v1","typePartitionMustOccurBeforeResize":True,
                               "discrete":{"mode":"nearest","storageCodepointsMustRemainExact":True},
                               "continuous":{"mode":"bilinear","alignCorners":False}}}
        labels = np.zeros((768,1024), dtype=np.uint8)
        labels[40:48,40:48] = 1
        mask = labels * 255
        pattern = (np.indices(labels.shape)[1] % 4).astype(np.uint8) * 80
        zero = np.zeros_like(labels)
        planes = [labels, mask, zero, mask, zero] + [pattern]*18
        table = [{"objectId":"fixture-rock","kind":"rock","value":1,"blocksMovement":True,
                  "footprint":{"x":40,"y":40,"width":8,"height":8}}]

        with TemporaryDirectory() as temp:
            root = Path(temp)
            def put(name, raw):
                (root/name).write_bytes(raw)
                return {"path":name, "sha256":hashlib.sha256(raw).hexdigest()}
            channels = []
            for name,plane in zip(ids,planes,strict=True):
                png = BytesIO()
                Image.fromarray(plane).save(png,format="PNG")
                channels.append({**put(name+".png",png.getvalue()),"id":name,
                                 "pixelSha256":hashlib.sha256(plane.tobytes()).hexdigest()})
            desc = {"channels":channels,"identity":{"worldId":"fixture-world"},"nativeShape":[1,23,768,1024],
                    "objectInstanceTable":table,"head":put("head.json",b"{}"),
                    "contract":put("contract.json",json.dumps({"tensorContract":contract}).encode())}
            records = ("event","receipt","currentSnapshot","previousSnapshot","priorEvent","priorReceipt")
            for role in records:
                desc[role] = put(role+".json",json.dumps({"role":role}).encode())
            binding = put("input.json",json.dumps(desc).encode())
            native = NaturalWorldModelInput(
                conditions=torch.from_numpy(np.stack(planes)).float().div(255).unsqueeze(0),
                geometry=stage.NativeStageGeometry(2), identity=desc["identity"], instance_table=table,
                appearance_regime=1, ecology_regime=2, consumed_bindings=[binding],
                provenance={"snapshot":binding,"weatherFieldsEncoded":[],"executionQualificationGranted":False})
            # Stub only the already-verified native authority result. Stage reads the actual fixture PNGs.
            with patch.object(stage,"load_live_natural_world_input",return_value=native) as authority:
                for level in (0,1):
                    kwargs = {} if level == 0 else {"stage":level}
                    result = stage.load_live_natural_world_stage_input(root=root,descriptor_binding=binding,**kwargs)
                    authority.assert_called_with(root=root,descriptor_binding=binding,stage=2)
                    geometry = stage.NativeStageGeometry(level)
                    self.assertEqual(result.geometry,geometry)
                    provenance = result.provenance
                    self.assertEqual(provenance["stage"],level)
                    self.assertEqual(list(result.conditions.shape),[1,23,*geometry.spatial_shape])
                    self.assertEqual(provenance["stageShape"],list(result.conditions.shape))
                    self.assertEqual(provenance["stageCenterFormula"],("4*i+2","2*i+1")[level])
                    self.assertEqual((result.identity,result.instance_table),(native.identity,table))
                    self.assertEqual((result.appearance_regime,result.ecology_regime),(1,2))
                    self.assertFalse(provenance["executionQualificationGranted"])
                    self.assertEqual(provenance["stageTensorSha256"],stage._tensor_sha(result.conditions))
                    obj, = provenance["instanceGeometry"]
                    self.assertEqual((obj["objectId"],obj["corePixels"],obj["supportRadius"],obj["stagePatch"][2:]),
                                     ("fixture-rock",(4,16)[level],geometry.support_radius("object_rock"),[geometry.patch_size]*2))
                    for i,(entry,plane) in enumerate(zip(provenance["channels"],planes,strict=True)):
                        self.assertEqual((entry["id"],entry["sourceSha256"]),(ids[i],channels[i]["sha256"]))
                        self.assertEqual(entry["resample"],"nearest" if i<15 else "bilinear")
                        expected = Image.fromarray(plane).resize((geometry.width,geometry.height),
                            Image.Resampling.NEAREST if i<15 else Image.Resampling.BILINEAR)
                        self.assertEqual(entry["stagePixelSha256"],hashlib.sha256(expected.tobytes()).hexdigest())
                        self.assertEqual(entry["stageFloatSha256"],stage._tensor_sha(result.conditions[0,i]))
                # The same head and PNGs can survive a damaged transaction archive.
                for i,role in enumerate(records):
                    with self.subTest(role=role):
                        evidence = root/desc[role]["path"]
                        saved = evidence.read_bytes()
                        try:
                            if i % 2:
                                evidence.unlink()
                                with self.assertRaises(FileNotFoundError):
                                    stage.load_live_natural_world_stage_input(root=root,descriptor_binding=binding,stage=1)
                            else:
                                evidence.write_bytes(saved+b" ")
                                with self.assertRaisesRegex(ValueError,"source/dependency hash differs: "+role):
                                    stage.load_live_natural_world_stage_input(root=root,descriptor_binding=binding,stage=0)
                        finally:
                            evidence.write_bytes(saved)
                (root/"head.json").write_bytes(b'{"changed":true}')
                with self.assertRaisesRegex(ValueError,"source/dependency hash differs"):
                    stage.load_live_natural_world_stage_input(root=root,descriptor_binding=binding,stage=1)

    def test_stage1_rejects_a_stage0_png_and_propagates_native_refusal(self):
        from PIL import Image
        raw = BytesIO()
        image = Image.new("L",(256,192),123)
        image.save(raw,format="PNG")
        with self.assertRaisesRegex(ValueError,"invalid native channel PNG"):
            stage._resample(raw.getvalue(),"bilinear",stage.NativeStageGeometry(1),hashlib.sha256(image.tobytes()).hexdigest())
        with patch.object(stage,"load_live_natural_world_input",side_effect=PermissionError("sealed source")):
            with self.assertRaisesRegex(PermissionError,"sealed source"):
                stage.load_live_natural_world_stage_input(root=Path.cwd(),descriptor_binding={},stage=1)

    def test_registered_channel_types_cannot_be_swapped_or_duplicated(self):
        ids=["name"+str(i) for i in range(23)]
        contract={"channelOrder":ids,"typePartitions":{"discrete":ids[:15],"continuous":ids[15:]},
                  "resize":{"contractId":"discrete_nearest_continuous_bilinear_v1","typePartitionMustOccurBeforeResize":True,
                            "discrete":{"mode":"nearest","storageCodepointsMustRemainExact":True},"continuous":{"mode":"bilinear","alignCorners":False}}}
        self.assertEqual(stage._channel_modes(contract,ids),("nearest",)*15+("bilinear",)*8)
        contract["typePartitions"]["continuous"]=[ids[0],*ids[16:]]
        with self.assertRaisesRegex(ValueError,"channel partition"):
            stage._channel_modes(contract,ids)
