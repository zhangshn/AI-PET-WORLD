from pathlib import Path
import json
from tempfile import TemporaryDirectory
import unittest

class RepairDatasetPublicationTests(unittest.TestCase):
    def test_material_reader_rejects_related_crops_before_model_setup(self):
        from unittest.mock import patch
        from ai_painter.training import local_patch_trainer as trainer
        from ai_painter.training.local_patch_dataset import LocalPatchDataset, validate_material_sources
        with TemporaryDirectory() as work:
            root = Path(work)
            category = root / "road"
            for split, source in (("train", "scene__v28-copy"), ("validation", "scene__v28-hflip")):
                crop = category / "samples" / split
                crop.mkdir(parents=True)
                (category / f"{split}.json").write_text(json.dumps({"sampleIds": [split]}))
                (crop / "metadata.json").write_text(json.dumps({"schemaVersion": "game-map-material-slot-repair-sample-v1",
                                                               "split": split, "sourceId": source}))
            with patch.object(trainer, "require_torch") as torch_loader:
                with self.assertRaisesRegex(ValueError, "source families overlap"):
                    trainer.train_local_patch({}, dataset_root=category, output_dir=root / "model")
                torch_loader.assert_not_called()
            self.assertFalse((root / "model").exists())
            train, valid = [LocalPatchDataset(category, split) for split in ("train", "validation")]
            validation_meta = valid.samples[0] / "metadata.json"
            row = json.loads(validation_meta.read_bytes())
            row["sourceId"] = "another-scene"
            validation_meta.write_text(json.dumps(row))
            validate_material_sources(train, valid)
            validation_meta.unlink()
            with self.assertRaisesRegex(ValueError, "missing material sample identity"):
                validate_material_sources(train, valid)
