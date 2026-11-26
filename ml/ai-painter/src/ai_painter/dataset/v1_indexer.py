from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ai_painter.dataset.v1_readiness import build_v1_readiness_report

from .layout import DatasetLayout
from .splits import split_sample_ids, stable_validation_index

ENGINEERING_VALIDATION_MIN = 2


def build_trainable_v1_indexes(dataset_root: Path, validation_ratio: float = 0.1) -> dict[str, Any]:
    if not 0 < validation_ratio < 1:
        raise ValueError("validation_ratio must be between 0 and 1")
    layout = DatasetLayout(dataset_root)
    layout.ensure()
    preflight = build_v1_readiness_report(dataset_root)
    trainable = sorted(str(item["sampleId"]) for item in preflight["samples"] if item.get("trainable") is True)
    train, validation = _split_trainable(trainable, validation_ratio)
    _write_index(layout.indexes / "train.json", "train", train)
    _write_index(layout.indexes / "validation.json", "validation", validation)
    readiness = build_v1_readiness_report(dataset_root)
    summary = {
        "schemaVersion": "blueprint-v1-index-update-report-v0",
        "trainable": len(trainable),
        "train": len(train),
        "validation": len(validation),
        "readinessStatus": readiness["readinessStatus"],
        "readyForFirstTraining": readiness["readyForFirstTraining"],
        "engineeringValidationReady": readiness["engineeringValidationReady"],
        "readinessReasons": readiness["readinessReasons"],
        "blockers": readiness["blockers"],
    }
    (layout.manifests / "dataset-v1-index-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return summary


def _split_trainable(sample_ids: list[str], validation_ratio: float) -> tuple[list[str], list[str]]:
    train, validation = split_sample_ids(sample_ids, validation_ratio)
    while len(sample_ids) >= 20 and len(validation) < ENGINEERING_VALIDATION_MIN and len(train) > ENGINEERING_VALIDATION_MIN:
        validation.append(train.pop(stable_validation_index(train)))
    return train, validation


def _write_index(path: Path, split: str, sample_ids: list[str]) -> None:
    value = {
        "schemaVersion": "dataset-index-v0",
        "split": split,
        "sampleIds": sample_ids,
        "count": len(sample_ids),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
