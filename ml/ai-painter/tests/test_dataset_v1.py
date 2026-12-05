import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

from ai_painter.blueprint.v1_masks import render_v1_masks_from_file
from ai_painter.dataset.v1_review import confirm_v1_sample
from ai_painter.training import dataset as dataset_module
from dataset_v1_test_support import ShapeOnlyDatasetTestCase, default_review_submission, fixture_json, review_blueprint


class DatasetV1Tests(ShapeOnlyDatasetTestCase):
    def test_v1_dataset_outputs_14_channel_condition_when_experimental_review_allowed(self) -> None:
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            _stage_v1_sample(root, review=True)
            dataset = dataset_module.WorldSceneDataset(root, "train", blueprint_version="v1", allow_manual_review=True)
            item = dataset[0]
            self.assertEqual(item["condition"].shape, (14, 192, 256))
            self.assertEqual(item["target"].shape, (3, 192, 256))

    def test_confirmed_v1_dataset_outputs_14_channels(self) -> None:
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            _stage_v1_sample(root, review=True)
            confirm_v1_sample(root, "sample-001", default_review_submission(root))
            dataset = dataset_module.WorldSceneDataset(root, "train", blueprint_version="v1")
            self.assertEqual(dataset[0]["condition"].shape, (14, 192, 256))

    def test_missing_or_wrong_sized_mask_fails(self) -> None:
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            sample = _stage_v1_sample(root, review=True)
            confirm_v1_sample(root, "sample-001", default_review_submission(root))
            (sample / "masks_v1" / "grass.png").unlink()
            with self.assertRaisesRegex(ValueError, "missing mask"):
                dataset_module.WorldSceneDataset(root, "train", blueprint_version="v1")[0]
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            sample = _stage_v1_sample(root, review=True)
            confirm_v1_sample(root, "sample-001", default_review_submission(root))
            Image.new("L", (16, 16), 255).save(sample / "masks_v1" / "grass.png")
            with self.assertRaisesRegex(ValueError, "hash mismatch|size mismatch"):
                dataset_module.WorldSceneDataset(root, "train", blueprint_version="v1")[0]

    def test_review_pending_sample_is_blocked_from_official_training(self) -> None:
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            _stage_v1_sample(root, review=True)
            with self.assertRaisesRegex(ValueError, "requires manual review"):
                dataset_module.WorldSceneDataset(root, "train", blueprint_version="v1")[0]

    def test_v1_review_hash_mismatch_is_blocked(self) -> None:
        with TemporaryDirectory() as temporary:
            root = Path(temporary)
            sample = _stage_v1_sample(root, review=True)
            confirm_v1_sample(root, "sample-001", default_review_submission(root))
            data = json.loads((sample / "blueprint.v1.json").read_text(encoding="utf-8"))
            data["seed"] = 99
            (sample / "blueprint.v1.json").write_text(json.dumps(data), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "hash mismatch"):
                dataset_module.WorldSceneDataset(root, "train", blueprint_version="v1")[0]


def _stage_v1_sample(root: Path, review: bool) -> Path:
    sample = root / "accepted" / "dataset_v0" / "scene" / "world" / "sample-001"
    sample.mkdir(parents=True)
    Image.new("RGB", (256, 192), (80, 120, 60)).save(sample / "target.png")
    blueprint = review_blueprint(review)
    (sample / "blueprint.v1.json").write_text(fixture_json(blueprint), encoding="utf-8")
    render_v1_masks_from_file(sample / "blueprint.v1.json", sample / "masks_v1")
    (root / "indexes").mkdir()
    (root / "indexes" / "train.json").write_text(json.dumps({"sampleIds": ["sample-001"]}), encoding="utf-8")
    return sample


if __name__ == "__main__":
    unittest.main()
