from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from ai_painter.dataset.publication import dataset_output
from ai_painter.training.local_patch_dataset import build_patch_condition
from ai_painter.training.model import build_tiny_unet


def infer_category(category: str, dataset_root: Path, model_root: Path, output_root: Path, torch, device) -> dict[str, object]:
    validation_ids = json.loads((dataset_root / "validation.json").read_text(encoding="utf-8"))["sampleIds"]
    if not validation_ids:
        raise ValueError(f"missing validation samples for category: {category}")
    sample_id = validation_ids[0]
    sample = dataset_root / "samples" / sample_id
    checkpoint = torch.load(model_root / "best.pt", map_location=device, weights_only=False)
    model = build_tiny_unet(checkpoint["config"]).to(device)
    model.load_state_dict(checkpoint["model"])
    model.eval()

    condition = build_patch_condition(sample, torch, checkpoint["config"]).unsqueeze(0).to(device)
    with torch.inference_mode():
        prediction = model(condition)[0].clamp(0, 1).mul(255).byte().cpu().permute(1, 2, 0).numpy()

    generated = Image.fromarray(np.asarray(prediction, dtype=np.uint8))
    generated_path = output_root / f"{category}-generated.png"
    target_path = output_root / f"{category}-target.png"
    generated.save(generated_path)
    with Image.open(sample / "target.png") as target:
        target.convert("RGB").save(target_path)
    return {
        "category": category,
        "sampleId": sample_id,
        "generated": str(generated_path.resolve()),
        "target": str(target_path.resolve()),
        "epoch": checkpoint.get("epoch"),
        "step": checkpoint.get("step"),
        "loss": checkpoint.get("loss"),
    }


def build_contact_sheet(rows: list[dict[str, object]]) -> Image.Image:
    with Image.open(str(rows[0]["target"])) as first_target:
        patch_size = first_target.width
    label_height = 22
    gap = 12
    columns_width = patch_size * 2 + gap
    width = columns_width * 2 + gap * 3
    row_height = patch_size + label_height + gap
    height = row_height * 3 + gap
    sheet = Image.new("RGB", (width, height), "#071510")
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(rows):
        column = index % 2
        row_index = index // 2
        x = gap + column * (columns_width + gap)
        y = gap + row_index * row_height
        category = str(row["category"])
        draw.text((x, y), f"{category}: target / generated", fill="#dff8e6")
        with Image.open(str(row["target"])) as target:
            sheet.paste(target.convert("RGB"), (x, y + label_height))
        with Image.open(str(row["generated"])) as generated:
            sheet.paste(generated.convert("RGB"), (x + patch_size + gap, y + label_height))
    return sheet


def publish_local_expert_review(
    categories, dataset_root: Path, model_root: Path, output_root: Path, torch, device, metadata: dict
) -> dict:
    """Publish all six comparisons and their manifest together."""
    final = output_root.resolve()
    for inputs in (dataset_root.resolve(), model_root.resolve()):
        if final.is_relative_to(inputs) or inputs.is_relative_to(final):
            raise ValueError(f"review output overlaps an input directory: {inputs}")

    with dataset_output(
        output_root, force=True, copy_existing=True, marker="latest.json", reason="local-expert-review"
    ) as staged:
        rows = [
            infer_category(category, dataset_root / category, model_root / category, staged, torch, device)
            for category in categories
        ]
        sheet_name = "contact-sheet.png"
        with build_contact_sheet(rows) as sheet:
            sheet.save(staged / sheet_name)
        for row in rows:
            for key in ("generated", "target"):
                row[key] = str(final / Path(row[key]).relative_to(staged))
        result = {**metadata, "device": str(device), "contactSheet": str(final / sheet_name), "categories": rows}
        (staged / "latest.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result
