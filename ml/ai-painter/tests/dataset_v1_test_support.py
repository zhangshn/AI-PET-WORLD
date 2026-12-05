"""Shared V1 dataset test fixtures and per-test tensor shape substitute."""
import json
from hashlib import sha256
from pathlib import Path
import unittest
from unittest.mock import patch

from ai_painter.blueprint.channels import V1_CONDITION_CHANNELS
from ai_painter.training import dataset as dataset_module


class ShapeOnlyDatasetTestCase(unittest.TestCase):
    def setUp(self) -> None:
        super().setUp()
        torch_patch = patch.object(dataset_module, "require_torch", FakeTorch)
        torch_patch.start()
        self.addCleanup(torch_patch.stop)


class FakeTensor:
    def __init__(self, shape: tuple[int, ...]) -> None:
        self.shape = shape

    def permute(self, *order: int):
        return FakeTensor(tuple(self.shape[index] for index in order))

    def float(self):
        return self

    def div(self, _value: float):
        return self


class FakeTorch:
    def from_numpy(self, pixels):
        return FakeTensor(tuple(pixels.shape))

    def cat(self, tensors, dim: int = 0):
        values = list(tensors)
        shape = list(values[0].shape)
        shape[dim] = sum(item.shape[dim] for item in values)
        return FakeTensor(tuple(shape))


def review_blueprint(review: bool) -> dict[str, object]:
    return {
        "schemaVersion": "world-blueprint-v1",
        "sceneId": "sample-001",
        "width": 256,
        "height": 192,
        "seed": 3,
        "styleId": "bright-healing-topdown-pixel-v0",
        "requiresManualReview": review,
        "manualReviewReasons": ["待复核"] if review else [],
        "structures": [
            {
                "id": f"{name}-1",
                "type": name,
                "geometry": {"kind": "rect", "x": 0, "y": 0, "width": 8, "height": 8},
                "layer": index + 1,
                "requiresManualReview": review,
                "manualReviewReasons": ["待复核"] if review else [],
                **({"depthValue": 128} if name == "depth" else {}),
            }
            for index, name in enumerate(V1_CONDITION_CHANNELS)
        ],
    }


def review_submission(sample: Path) -> dict[str, object]:
    blueprint = json.loads((sample / "blueprint.v1.json").read_text(encoding="utf-8"))
    return {
        "sampleId": sample.name,
        "reviewer": "reviewer-a",
        "blueprintHash": sha256((sample / "blueprint.v1.json").read_bytes()).hexdigest(),
        "targetImageHash": sha256((sample / "target.png").read_bytes()).hexdigest(),
        "overallDecision": "approved",
        "overallConfirmation": True,
        "decisions": [
            {"structureId": item["id"], "type": item["type"], "decision": "approved", "reviewerNote": "确认"}
            for item in blueprint["structures"] if item["requiresManualReview"]
        ],
    }


def default_review_submission(root: Path) -> dict[str, object]:
    return review_submission(root / "accepted/dataset_v0/scene/world/sample-001")


def fixture_json(data: dict[str, object]) -> str:
    return json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
