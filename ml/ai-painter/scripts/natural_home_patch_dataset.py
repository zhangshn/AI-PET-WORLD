"""Mask loading and publication of natural-home patch datasets."""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image

from ai_painter.blueprint.channels import V1_CONDITION_CHANNELS
from natural_home_dataset_publication import scene_dataset_output


def read_masks(source: Path) -> dict[str, np.ndarray]:
    masks = {}
    for name in V1_CONDITION_CHANNELS:
        with Image.open(source / "masks_v1" / f"{name}.png") as image:
            masks[name] = np.asarray(image.convert("L"))
    return masks


def patch_dataset_output(dataset_root: Path, output_root: Path):
    schemas = {
        "natural-home-single-source-local-detail-dataset-v1",
        "natural-home-multisource-local-detail-dataset-v1",
        "natural-home-style-multisource-local-detail-dataset-v1",
    }
    return scene_dataset_output(dataset_root, output_root, marker="summary.json", reason="natural-home-patches",
                                accepts_manifest=lambda manifest: manifest.get("schemaVersion") in schemas)
