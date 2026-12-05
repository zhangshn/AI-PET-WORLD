"""I/O and report presentation shared by the natural-home repair datasets."""
from collections.abc import Callable
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

from ai_painter.blueprint.channels import CANVAS_HEIGHT, CANVAS_WIDTH
from natural_home_dataset_publication import scene_dataset_output


def repair_dataset_output(args, archive_reason: str, schema_version: str):
    source = args.source_dataset_root
    return scene_dataset_output(
        source, args.output_root, marker="manifest.json", reason=archive_reason,
        accepts_manifest=lambda manifest: (manifest.get("schemaVersion"), manifest.get("stageId"))
        == (schema_version, args.stage_id),
        existing_error=None if args.force else ValueError,
        input_paths=(source / "accepted", source / "indexes", args.quality_report, args.vj1_report),
    )


def sample_directory(root: Path, sample_id: str) -> Path:
    directory = root / sample_id
    resolved = directory.resolve()
    parent = root.resolve()
    if resolved == parent or not resolved.is_relative_to(parent):
        raise ValueError(f"sample outside dataset: {sample_id!r}")
    return directory


def rows_by_sample_id(rows: Any) -> dict[str, dict[str, Any]]:
    result: dict[str, dict[str, Any]] = {}
    if not isinstance(rows, list):
        return result
    for row in rows:
        if isinstance(row, dict) and isinstance(row.get("sampleId"), str):
            result[row["sampleId"]] = row
    return result


def build_contact_sheet(scene_root: Path, sample_ids: list[str], output_path: Path) -> Path:
    sheet = compose_scene_contact_sheet(scene_root, sample_ids, 22, lambda sample_id: sample_id.replace("natural-home-", "")[:36])
    output_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(output_path)
    return output_path


def write_accepted_contact_sheet(output_root: Path, sample_ids: list[str], output_path: Path, label: Callable[[str], str]) -> Path:
    scene_root = output_root / "accepted" / "dataset_v0" / "scene" / "world"
    sheet = compose_scene_contact_sheet(scene_root, sample_ids, 20, label)
    sheet.save(output_path)
    return output_path


def compose_scene_contact_sheet(
    scene_root: Path, sample_ids: list[str], label_height: int, label: Callable[[str], str],
) -> Image.Image:
    gap = 10
    columns = 3
    cell_w = CANVAS_WIDTH
    cell_h = CANVAS_HEIGHT + label_height
    rows = max(1, (len(sample_ids) + columns - 1) // columns)
    sheet = Image.new("RGB", (columns * cell_w + (columns + 1) * gap, rows * cell_h + (rows + 1) * gap), "#071510")
    draw = ImageDraw.Draw(sheet)
    for index, sample_id in enumerate(sample_ids):
        target_path = scene_root / sample_id / "target.png"
        if not target_path.exists():
            continue
        with Image.open(target_path) as image:
            target = image.convert("RGB")
        col = index % columns
        row = index // columns
        x = gap + col * (cell_w + gap)
        y = gap + row * (cell_h + gap)
        draw.text((x, y), label(sample_id), fill="#dff8e6")
        sheet.paste(target, (x, y + label_height))
    return sheet


def filtered_focus_record(source_id: str, vj1_row: dict[str, Any], quality_row: dict[str, Any],
                          failures: set[str]) -> dict[str, Any]:
    return {
        "sourceSampleId": source_id,
        "score": vj1_row.get("score", quality_row.get("score")),
        "qualityStatus": quality_row.get("status"),
        "vj1Status": vj1_row.get("vj1Status"),
        "failureReasons": [str(reason) for reason in vj1_row.get("failureReasons", []) if str(reason) in failures],
        "qualityFailures": quality_row.get("failures", []),
    }


def select_contact_ids(train_ids: list[str], focus_ids: list[str], source_key: Callable[[str], str]) -> list[str]:
    source_seen: set[str] = set()
    picked: list[str] = []
    for sample_id in focus_ids + train_ids:
        base = source_key(sample_id)
        if base in source_seen:
            continue
        source_seen.add(base)
        picked.append(sample_id)
        if len(picked) >= 18:
            break
    return picked or train_ids[:18]
