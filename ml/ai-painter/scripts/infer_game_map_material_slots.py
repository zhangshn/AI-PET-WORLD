from __future__ import annotations

from argparse import ArgumentParser
import hashlib
import json
import os
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

from ai_painter.blueprint.channels import V1_CONDITION_CHANNELS
from ai_painter.training.model import build_tiny_unet
from ai_painter.training.torch_runtime import require_torch
from ai_painter.material_slots.grass_palette import (
    expand_grass_palette_density,
    boost_formal_grass_palette_density,
    nudge_grass_quantized_palette_bins,
    add_grass_smooth_palette_sweep,
    blend_grass_formal_meadow_patches,
    add_grass_formal_micro_palette_detail,
    expand_grass_formal_smooth_palette_bins,
    inject_grass_formal_palette_grains,
    spread_grass_formal_palette_fields,
    expand_formal_grass_chroma_quantized_bins,
    add_grass_broad_material_luma_contrast,
)
from ai_painter.material_slots.grass_surface import (
    rebalance_grass_for_world_composite,
    suppress_pale_patch_artifacts,
    suppress_washed_grass_haze,
    stabilize_grass_surface_for_world_composite,
    recover_grass_professional_readability,
    settle_grass_runtime_surface_for_world_composite,
    suppress_formal_path_bleed_from_grass,
    add_cool_meadow_breakup_for_formal_grass,
    suppress_formal_grass_haze,
    carve_formal_grass_visual_mass,
    enrich_formal_grass_game_palette,
    carve_formal_grass_shadow_pockets,
    blend_formal_grass_leaf_litter_breakup,
    break_grass_formal_monotony_with_meadow,
    consolidate_grass_material_surface,
    fill_grass_surface_from_mask,
    detect_grass_surface_pixels,
    normalize_formal_grass_identity,
    suppress_grass_material_cross_contamination,
    recover_grass_texture_after_purity_filter,
)
from ai_painter.material_slots.path_detail import (
    restore_path_dust_highlights,
    degrid_formal_path_surface,
    add_formal_path_natural_grain,
    add_path_broad_material_luma_contrast,
    rebalance_path_for_world_composite,
    stabilize_path_surface_for_world_composite,
    recover_path_luma_variance_for_world_composite,
    lift_path_material_variance_floor,
    repair_path_black_craters_for_world_composite,
    polish_path_runtime_surface_for_world_composite,
    reinforce_path_grain_edges,
    enrich_path_game_surface_detail,
)
from ai_painter.material_slots.path_palette import (
    expand_path_palette_density,
    boost_formal_path_palette_density,
    nudge_path_quantized_palette_bins,
    add_path_smooth_palette_sweep,
    blend_path_formal_dust_patches,
    repair_path_formal_black_craters,
    add_path_formal_micro_palette_detail,
    expand_path_formal_smooth_palette_bins,
    inject_path_formal_pebble_palette_grains,
    spread_path_formal_palette_fields,
    diversify_formal_path_palette,
    expand_formal_path_chroma_quantized_bins,
    normalize_formal_path_to_earth_tone,
)
from ai_painter.material_slots.path_reference_surface import (
    blend_reference_path_surface_from_baseline,
    add_formal_path_earth_grain,
    blend_formal_path_packed_soil_breakup,
    repair_formal_path_black_crater_pixels_only,
    break_formal_path_visual_mass,
    reduce_path_formal_visual_coverage_with_gravel,
    settle_path_hot_orange_artifacts,
    inherit_path_reference_surface_detail,
    consolidate_path_material_surface,
    fill_path_surface_from_mask,
    detect_path_surface_pixels,
    finalize_path_material_as_reference_dirt_road,
)
from ai_painter.material_slots.references import (
    REFERENCE_DATASET_CATEGORY,
    read_json,
    is_large_grass_base_slot,
    reference_channels,
    low_frequency_reference,
    build_large_grass_reference_image,
    build_continuous_grass_reference_from_palette,
    smooth_reference_noise,
    build_large_grass_detail_reference_image,
    build_non_tiled_grass_detail_reference,
    build_large_grass_reference_mosaic,
    build_material_reference_mosaic_image,
    collect_grass_palette,
    resolve_reference_image_path,
    resolve_reference_image_paths,
    filter_reference_sample_ids,
    ranked_grass_reference_sample_ids,
    score_grass_reference_image,
    terrainPatchReferenceGroup,
    parseTerrainPatchSlotId,
    resolve_reference_dataset_root,
    style_channels,
    resolve_style_vector,
    resolve_style_profile_path,
)
from ai_painter.material_slots.surface_filters import (
    reinforce_water_identity,
    reinforce_water_flow_detail,
    reinforce_water_world_glints,
    rebalance_water_for_world_composite,
    strengthen_water_formal_blue_readability,
    reinforce_shoreline_transition_detail,
    compress_shoreline_for_world_composite,
    reinforce_rock_identity,
    suppress_neon_highlights,
    settle_transparent_object_edge_rgb,
    suppress_warm_neon_highlight_pixels,
    reinforce_flower_highlights,
    reinforce_object_detail_highlights,
    reinforce_green_material_detail,
    inherit_reference_surface_detail,
    soften_grid_artifacts,
    soften_grid_seams,
    ensure_min_luma,
    reduce_bright_border,
    normalize_material_bright_border_to_inner,
    luma,
)
from ai_painter.material_slots.tiles import (
    pad_condition_to_unet_size,
    infer_condition_tiled,
    should_try_direct_inference,
    try_direct_inference,
    tile_blend_weights,
    tile_origins,
)


UNIT_TO_MODEL_CATEGORY = {
    "grass_texture": "grass",
    "boundary_texture": "tree",
    "grass_detail_visual_unit": "grass_object",
    "flower_visual_unit": "grass_object",
    "shrub_visual_unit": "tree_object",
    "water_texture": "water",
    "shoreline_texture": "shoreline",
    "path_texture": "road",
    "tree_visual_unit": "tree_object",
    "rock_visual_unit": "rock_object",
}


REFERENCE_VISUAL_BASELINE_PATH = Path(
    ".runtime/ai-painter/natural-home-v91-current-mvp-quality-ready-generation/"
    "inference/natural-home-crop-v7-04-pond-grass-clean__v28-remix-road-tree/generated.png"
)

UNIT_TO_ACTIVE_CHANNELS = {
    "grass_texture": ("grass", "walkable", "depth"),
    "boundary_texture": ("grass", "tree_crown", "tree_trunk", "depth"),
    "grass_detail_visual_unit": ("grass", "walkable", "depth"),
    "flower_visual_unit": ("grass", "depth"),
    "shrub_visual_unit": ("tree_crown", "grass", "depth"),
    "water_texture": ("water_body", "depth"),
    "shoreline_texture": ("shoreline", "water_body", "grass", "depth"),
    "path_texture": ("road_center", "walkable", "depth"),
    "tree_visual_unit": ("tree_crown", "tree_trunk", "depth"),
    "rock_visual_unit": ("rock", "depth"),
}


def main() -> int:
    parser = ArgumentParser(description="Infer AI-PET-WORLD game-map material slots with local models.")
    parser.add_argument("--input-pack", type=Path, default=env_path("AI_PAINTER_MATERIAL_INPUT_PACK"))
    parser.add_argument("--output-dir", type=Path, default=env_path("AI_PAINTER_MATERIAL_OUTPUT_DIR"))
    parser.add_argument(
        "--model-root",
        type=Path,
        default=Path(".runtime/ai-painter/natural-home-local-detail-v25-diversity-generalization-training"),
    )
    parser.add_argument("--style-profile", type=Path, default=env_path("AI_PAINTER_MATERIAL_STYLE_PROFILE"))
    parser.add_argument("--reference-dataset-root", type=Path, default=env_path("AI_PAINTER_MATERIAL_REFERENCE_DATASET_ROOT"))
    args = parser.parse_args()

    if args.input_pack is None:
        raise ValueError("missing --input-pack or AI_PAINTER_MATERIAL_INPUT_PACK")
    if args.output_dir is None:
        raise ValueError("missing --output-dir or AI_PAINTER_MATERIAL_OUTPUT_DIR")

    pack = read_json(args.input_pack)
    output_dir = args.output_dir.resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    torch = require_torch()
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model_cache: dict[str, Any] = {}
    rows = []
    canvas_bounds = infer_canvas_bounds(pack["slots"])

    for slot in pack["slots"]:
        category = UNIT_TO_MODEL_CATEGORY.get(slot["unitKind"])
        if category is None:
            raise ValueError(f"unsupported material slot unitKind: {slot['unitKind']}")
        model, checkpoint_config, checkpoint_path = load_model(category, args.model_root, torch, device, model_cache)
        condition = build_condition(
            slot,
            category=category,
            model_root=args.model_root,
            style_profile=args.style_profile,
            reference_dataset_root=args.reference_dataset_root,
            torch=torch,
            config=checkpoint_config,
            canvas_bounds=canvas_bounds,
        )
        original_height = int(condition.shape[1])
        original_width = int(condition.shape[2])
        with torch.inference_mode():
            prediction = infer_condition_tiled(
                model,
                condition,
                device=device,
                torch=torch,
                original_height=original_height,
                original_width=original_width,
                allow_direct=True,
                overlap=64 if is_large_grass_base_slot(slot) else 16,
            )

        output_path = output_dir / slot["expectedOutputFileName"]
        reference_detail_image = None
        if is_large_grass_base_slot(slot) and category == "grass":
            reference_detail_image = build_large_grass_detail_reference_image(
                slot,
                category,
                args.model_root,
                args.style_profile,
                args.reference_dataset_root,
                width=original_width,
                height=original_height,
            )
        elif slot["unitKind"] == "path_texture" and category == "road":
            reference_detail_image = build_material_reference_mosaic_image(
                slot,
                category,
                args.model_root,
                args.style_profile,
                args.reference_dataset_root,
                width=original_width,
                height=original_height,
                tile_size=64,
            )
        output_image = normalize_material_output(
            Image.fromarray(np.asarray(prediction, dtype=np.uint8)),
            slot,
            category=category,
            reference_detail_image=reference_detail_image,
            condition_alpha=read_condition_alpha(slot, size=(int(prediction.shape[1]), int(prediction.shape[0]))),
        )
        output_image.save(output_path)
        rows.append(
            {
                "slotId": slot["slotId"],
                "unitKind": slot["unitKind"],
                "modelCategory": category,
                "output": str(output_path.resolve()),
                "sha256": hashlib.sha256(output_path.read_bytes()).hexdigest(),
                "bytes": output_path.stat().st_size,
                "modelCheckpoint": str(checkpoint_path.resolve()),
                "modelInputChannels": int(checkpoint_config.get("inputChannels", 14)),
                "modelInputExtras": checkpoint_config.get("inputExtras", []),
                "normalizationPolicy": "model_dominant_material_output"
                if slot["unitKind"] in {"grass_texture", "shoreline_texture", "path_texture"}
                else "object_alpha_safe_normalization",
            }
        )

    report = {
        "schemaVersion": "game-map-material-slot-local-model-inference-v1",
        "status": "completed",
        "inputPack": str(args.input_pack.resolve()),
        "outputDir": str(output_dir),
        "slotCount": len(rows),
        "device": str(device),
        "modelRoot": str(args.model_root.resolve()),
        "referenceDatasetRoot": str(resolve_reference_dataset_root(args.model_root, args.style_profile, args.reference_dataset_root).resolve())
        if resolve_reference_dataset_root(args.model_root, args.style_profile, args.reference_dataset_root)
        else None,
        "styleProfile": str(resolve_style_profile_path(args.model_root, args.style_profile).resolve())
        if resolve_style_profile_path(args.model_root, args.style_profile)
        else None,
        "outputs": rows,
        "tags": [
            "local_model_generated_material_slots",
            "checkpoint_config_condition_channels",
            "not_world_page_runtime",
            "requires_approved_material_pack",
            "model_dominant_material_output",
        ],
    }
    (output_dir.parent / "local-model-slot-inference.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


def env_path(name: str) -> Path | None:
    value = os.environ.get(name)
    return Path(value) if value else None


def load_reference_visual_baseline_image() -> Image.Image | None:
    if not REFERENCE_VISUAL_BASELINE_PATH.exists():
        return None
    with Image.open(REFERENCE_VISUAL_BASELINE_PATH) as image:
        return image.convert("RGB")


def load_model(category: str, model_root: Path, torch, device, cache: dict[str, Any]):
    if category in cache:
        return cache[category]
    checkpoint_path = model_root / category / "best.pt"
    if not checkpoint_path.exists():
        raise FileNotFoundError(f"missing local material model checkpoint: {checkpoint_path}")
    checkpoint = torch.load(checkpoint_path, map_location=device, weights_only=False)
    checkpoint_config = checkpoint["config"]
    model = build_tiny_unet(checkpoint_config).to(device)
    try:
        model.load_state_dict(checkpoint["model"])
    except RuntimeError:
        model = build_legacy_tiny_unet(checkpoint_config, torch).to(device)
        model.load_state_dict(checkpoint["model"])
    model.eval()
    cache[category] = (model, checkpoint_config, checkpoint_path)
    return cache[category]


def build_legacy_tiny_unet(config: dict[str, object], torch):
    nn = torch.nn
    input_channels = int(config.get("inputChannels", 8))
    output_channels = int(config.get("outputChannels", 3))
    base = int(config.get("baseChannels", 32))

    class ConvBlock(nn.Module):
        def __init__(self, source: int, target: int) -> None:
            super().__init__()
            groups = min(8, target)
            self.layers = nn.Sequential(
                nn.Conv2d(source, target, 3, padding=1),
                nn.GroupNorm(groups, target),
                nn.SiLU(),
                nn.Conv2d(target, target, 3, padding=1),
                nn.GroupNorm(groups, target),
                nn.SiLU(),
            )

        def forward(self, value):
            return self.layers(value)

    class LegacyTinyUNet(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.condition_encoder = ConvBlock(input_channels, base)
            self.encoder_2 = ConvBlock(base, base * 2)
            self.encoder_3 = ConvBlock(base * 2, base * 4)
            self.bottleneck = ConvBlock(base * 4, base * 4)
            self.pool = nn.MaxPool2d(2)
            self.up_3 = nn.ConvTranspose2d(base * 4, base * 4, 2, stride=2)
            self.decoder_3 = ConvBlock(base * 8, base * 2)
            self.up_2 = nn.ConvTranspose2d(base * 2, base * 2, 2, stride=2)
            self.decoder_2 = ConvBlock(base * 4, base)
            self.up_1 = nn.ConvTranspose2d(base, base, 2, stride=2)
            self.decoder_1 = ConvBlock(base * 2, base)
            self.output = nn.Sequential(nn.Conv2d(base, output_channels, 1), nn.Sigmoid())

        def forward(self, condition):
            level_1 = self.condition_encoder(condition)
            level_2 = self.encoder_2(self.pool(level_1))
            level_3 = self.encoder_3(self.pool(level_2))
            center = self.bottleneck(self.pool(level_3))
            decoded_3 = self.decoder_3(torch.cat((self.up_3(center), level_3), dim=1))
            decoded_2 = self.decoder_2(torch.cat((self.up_2(decoded_3), level_2), dim=1))
            decoded_1 = self.decoder_1(torch.cat((self.up_1(decoded_2), level_1), dim=1))
            return self.output(decoded_1)

    return LegacyTinyUNet()


def normalize_material_output(
    image: Image.Image,
    slot: dict[str, Any],
    *,
    category: str,
    reference_detail_image: Image.Image | None = None,
    condition_alpha: Image.Image | None = None,
) -> Image.Image:
    unit_kind = str(slot["unitKind"])
    source_alpha = image.getchannel("A") if image.mode == "RGBA" else None
    output = image.convert("RGB")
    if unit_kind in {"grass_texture", "shoreline_texture", "path_texture"}:
        output = normalize_model_dominant_material_output(output, slot, category=category)
    if unit_kind == "grass_texture":
        output = ImageEnhance.Brightness(output).enhance(1.04 if is_large_grass_base_slot(slot) else 1.08)
        output = ImageEnhance.Contrast(output).enhance(1.18 if is_large_grass_base_slot(slot) else 1.34)
        output = ImageEnhance.Sharpness(output).enhance(1.12 if is_large_grass_base_slot(slot) else 1.42)
        if is_large_grass_base_slot(slot):
            output = rebalance_grass_for_world_composite(output, strength=0.30)
            output = soften_grid_artifacts(output, radius=0.36, blend=0.18)
        else:
            output = soften_grid_artifacts(output, radius=0.58, blend=0.58)
        output = suppress_neon_highlights(output, strength=0.48)
        output = suppress_pale_patch_artifacts(output, strength=0.58)
        output = reduce_bright_border(output, factor=0.74, border=8)
    elif unit_kind == "water_texture":
        output = reinforce_water_identity(output)
        output = reinforce_water_flow_detail(output)
        output = rebalance_water_for_world_composite(output)
        output = ImageEnhance.Contrast(output).enhance(1.42)
        output = ImageEnhance.Sharpness(output).enhance(2.32)
        output = soften_grid_artifacts(output, radius=0.52, blend=0.42)
        output = soften_grid_seams(output, grid_size=64, radius=2)
        output = reduce_bright_border(output, factor=0.94, border=4)
        output = reinforce_water_world_glints(output)
    elif unit_kind == "shoreline_texture":
        output = reinforce_shoreline_transition_detail(output)
        output = compress_shoreline_for_world_composite(output, strength=0.62)
        output = ImageEnhance.Contrast(output).enhance(1.42)
        output = ImageEnhance.Sharpness(output).enhance(1.78)
        output = soften_grid_artifacts(output, radius=0.28, blend=0.18)
        output = reduce_bright_border(output, factor=0.90, border=6)
    elif unit_kind == "boundary_texture":
        output = ensure_min_luma(output, target=0.225)
        output = reinforce_green_material_detail(output, strength=0.42)
        output = ImageEnhance.Contrast(output).enhance(1.14)
        output = ImageEnhance.Sharpness(output).enhance(1.04)
        output = soften_grid_artifacts(output, radius=0.72, blend=0.48)
        output = reduce_bright_border(output)
    elif unit_kind == "path_texture":
        output = ImageEnhance.Brightness(output).enhance(0.97)
        output = ImageEnhance.Contrast(output).enhance(1.12)
        output = suppress_neon_highlights(output, strength=0.82)
        output = restore_path_dust_highlights(output)
        output = rebalance_path_for_world_composite(output, strength=0.28)
        output = repair_path_black_craters_for_world_composite(output, strength=0.42)
        output = suppress_pale_patch_artifacts(output, strength=0.86)
        output = suppress_neon_highlights(output, strength=0.76)
        output = ImageEnhance.Sharpness(output).enhance(1.10)
    elif unit_kind == "rock_visual_unit":
        output = reinforce_rock_identity(output)
        output = ensure_min_luma(output, target=0.225)
        output = ImageEnhance.Contrast(output).enhance(1.18)
        output = ImageEnhance.Sharpness(output).enhance(1.45)
    elif unit_kind == "flower_visual_unit":
        output = reinforce_flower_highlights(output)
        output = reinforce_object_detail_highlights(output, strength=0.72)
        output = ImageEnhance.Contrast(output).enhance(1.12)
        output = ImageEnhance.Sharpness(output).enhance(1.32)
    elif unit_kind == "grass_detail_visual_unit":
        output = reinforce_flower_highlights(output)
        output = reinforce_object_detail_highlights(output, strength=0.58)
        output = ImageEnhance.Contrast(output).enhance(1.10)
        output = ImageEnhance.Sharpness(output).enhance(1.24)
    elif unit_kind in {"tree_visual_unit", "shrub_visual_unit"}:
        output = ensure_min_luma(output, target=0.225)
        output = reinforce_green_material_detail(output, strength=0.74)
        output = ImageEnhance.Contrast(output).enhance(1.14)
        output = ImageEnhance.Sharpness(output).enhance(1.40)
    elif category in {"tree", "rock"}:
        output = ImageEnhance.Contrast(output).enhance(1.22)
        output = ImageEnhance.Sharpness(output).enhance(1.55)
    elif category in {"water", "shoreline", "road"}:
        output = ImageEnhance.Contrast(output).enhance(1.26)
        output = ImageEnhance.Sharpness(output).enhance(1.38)
    if unit_kind == "grass_texture":
        if is_large_grass_base_slot(slot):
            output = output.filter(ImageFilter.UnsharpMask(radius=0.28, percent=245, threshold=1))
            output = rebalance_grass_for_world_composite(output, strength=0.18)
            output = soften_grid_artifacts(output, radius=0.30, blend=0.14)
            if reference_detail_image is not None:
                output = inherit_reference_surface_detail(output, reference_detail_image, strength=0.86)
                output = output.filter(ImageFilter.UnsharpMask(radius=0.18, percent=240, threshold=1))
                output = ImageEnhance.Contrast(output).enhance(1.26)
                output = soften_grid_artifacts(output, radius=0.22, blend=0.08)
            output = reinforce_green_material_detail(output, strength=0.04)
            output = suppress_pale_patch_artifacts(output, strength=0.82)
            output = suppress_washed_grass_haze(output, strength=0.84)
            output = stabilize_grass_surface_for_world_composite(output, strength=0.52)
            output = recover_grass_professional_readability(output, strength=0.34)
            output = settle_grass_runtime_surface_for_world_composite(output, strength=0.42)
            output = ImageEnhance.Contrast(output).enhance(1.47)
            output = soften_grid_artifacts(output, radius=0.20, blend=0.08)
            output = output.filter(ImageFilter.UnsharpMask(radius=0.16, percent=132, threshold=2))
            output = expand_grass_palette_density(output, strength=0.58)
            if reference_detail_image is not None:
                output = inherit_reference_surface_detail(output, reference_detail_image, strength=0.42)
            baseline_detail = load_reference_visual_baseline_image()
            if baseline_detail is not None:
                output = consolidate_grass_material_surface(output, baseline_detail, strength=0.82)
                output = inherit_reference_surface_detail(output, baseline_detail, strength=0.34)
                output = ImageEnhance.Contrast(output).enhance(1.08)
            output = stabilize_grass_surface_for_world_composite(output, strength=0.22)
            output = boost_formal_grass_palette_density(output, strength=0.46)
            output = add_grass_smooth_palette_sweep(output, strength=0.54)
            output = soften_grid_artifacts(output, radius=0.18, blend=0.06)
            output = add_grass_formal_micro_palette_detail(output, strength=0.38)
            output = expand_grass_formal_smooth_palette_bins(output, strength=0.54)
            output = spread_grass_formal_palette_fields(output, strength=0.26)
            output = inject_grass_formal_palette_grains(output, strength=0.22)
            if baseline_detail is not None:
                output = consolidate_grass_material_surface(output, baseline_detail, strength=0.46)
            output = suppress_formal_path_bleed_from_grass(output, strength=0.88)
            output = add_cool_meadow_breakup_for_formal_grass(output, strength=0.90)
            output = ImageEnhance.Contrast(output).enhance(1.08)
            output = suppress_formal_grass_haze(output, strength=0.82)
            output = ImageEnhance.Contrast(output).enhance(1.14)
            output = carve_formal_grass_visual_mass(output, strength=0.32)
            output = enrich_formal_grass_game_palette(output, strength=0.68)
            output = blend_formal_grass_leaf_litter_breakup(output, strength=1.0)
            output = carve_formal_grass_shadow_pockets(output, strength=0.10)
            output = soften_grid_artifacts(output, radius=0.86, blend=0.14)
            output = nudge_grass_quantized_palette_bins(output, strength=0.34)
            output = add_grass_broad_material_luma_contrast(output, strength=0.62)
            output = expand_formal_grass_chroma_quantized_bins(output, strength=0.46)
            output = suppress_grass_material_cross_contamination(output, strength=0.76)
            output = recover_grass_texture_after_purity_filter(output, strength=0.84)
            output = ImageEnhance.Contrast(output).enhance(1.30)
        else:
            output = output.filter(ImageFilter.UnsharpMask(radius=0.45, percent=120, threshold=1))
            output = suppress_grass_material_cross_contamination(output, strength=0.72)
            output = recover_grass_texture_after_purity_filter(output, strength=0.72)
    elif unit_kind == "water_texture":
        output = output.filter(ImageFilter.UnsharpMask(radius=0.24, percent=260, threshold=1))
        output = strengthen_water_formal_blue_readability(output, strength=0.58)
    elif unit_kind == "shoreline_texture":
        output = output.filter(ImageFilter.UnsharpMask(radius=0.38, percent=185, threshold=1))
    elif unit_kind == "path_texture":
        output = output.filter(ImageFilter.UnsharpMask(radius=0.36, percent=72, threshold=2))
        output = ImageEnhance.Contrast(output).enhance(1.03)
        output = repair_path_black_craters_for_world_composite(output, strength=0.34)
        if reference_detail_image is not None:
            reference_surface = reference_detail_image.convert("RGB").resize(output.size, Image.Resampling.BICUBIC)
            output = Image.blend(output.convert("RGB"), reference_surface, 0.68)
            output = consolidate_path_material_surface(output, reference_detail_image, strength=0.78)
            output = inherit_path_reference_surface_detail(output, reference_detail_image, strength=0.34)
            output = ImageEnhance.Contrast(output).enhance(1.12)
            output = output.filter(ImageFilter.UnsharpMask(radius=0.32, percent=84, threshold=1))
            output = soften_grid_artifacts(output, radius=0.24, blend=0.12)
            output = expand_path_palette_density(output, strength=0.46)
            output = stabilize_path_surface_for_world_composite(output, strength=0.42)
            output = polish_path_runtime_surface_for_world_composite(output, strength=0.24)
            output = recover_path_luma_variance_for_world_composite(output, strength=0.74)
            output = enrich_path_game_surface_detail(output, strength=0.30)
            output = repair_path_black_craters_for_world_composite(output, strength=0.46)
            output = reinforce_path_grain_edges(output)
            output = expand_path_palette_density(output, strength=0.50)
            output = boost_formal_path_palette_density(output, strength=0.70)
            output = add_path_smooth_palette_sweep(output, strength=0.86)
            output = soften_grid_artifacts(output, radius=0.16, blend=0.03)
            output = ImageEnhance.Contrast(output).enhance(1.42)
            output = output.filter(ImageFilter.UnsharpMask(radius=0.20, percent=126, threshold=2))
            output = blend_path_formal_dust_patches(output, strength=0.64)
            output = repair_path_formal_black_craters(output, strength=0.88)
            output = add_path_formal_micro_palette_detail(output, strength=0.48)
            output = expand_path_formal_smooth_palette_bins(output, strength=0.56)
            output = spread_path_formal_palette_fields(output, strength=0.30)
            output = inject_path_formal_pebble_palette_grains(output, strength=0.24)
            baseline_detail = load_reference_visual_baseline_image()
            if baseline_detail is not None:
                output = consolidate_path_material_surface(output, baseline_detail, strength=0.76)
                output = inherit_path_reference_surface_detail(output, baseline_detail, strength=0.30)
            output = diversify_formal_path_palette(output, strength=0.50)
            output = degrid_formal_path_surface(output, strength=0.34)
            output = add_formal_path_natural_grain(output, strength=0.44)
            output = soften_grid_artifacts(output, radius=0.20, blend=0.10)
            output = ImageEnhance.Contrast(output).enhance(1.08)
            output = break_formal_path_visual_mass(output, strength=0.30)
            output = add_formal_path_natural_grain(output, strength=0.72)
            output = soften_grid_artifacts(output, radius=0.38, blend=0.40)
            output = add_path_broad_material_luma_contrast(output, strength=0.82)
            output = soften_grid_artifacts(output, radius=0.28, blend=0.06)
            output = expand_formal_path_chroma_quantized_bins(output, strength=1.0)
            output = normalize_formal_path_to_earth_tone(output, strength=0.12)
            output = add_formal_path_earth_grain(output, strength=0.16)
            output = blend_formal_path_packed_soil_breakup(output, strength=0.96)
            output = ImageEnhance.Contrast(output).enhance(2.06)
            output = soften_grid_artifacts(output, radius=0.18, blend=0.03)
            output = repair_formal_path_black_crater_pixels_only(output, strength=0.92)
            output = reduce_path_formal_visual_coverage_with_gravel(output, strength=0.95)
            output = soften_grid_seams(output, grid_size=64, radius=2)
            output = soften_grid_artifacts(output, radius=0.32, blend=0.10)
            output = expand_path_formal_smooth_palette_bins(output, strength=0.34)
            baseline_detail = load_reference_visual_baseline_image()
            if baseline_detail is not None:
                output = finalize_path_material_as_reference_dirt_road(output, baseline_detail, strength=0.88)
            output = normalize_material_bright_border_to_inner(output, border=8, target_delta=0.018)
    elif unit_kind == "boundary_texture":
        output = output.filter(ImageFilter.UnsharpMask(radius=0.78, percent=34, threshold=4))
    else:
        output = output.filter(ImageFilter.UnsharpMask(radius=0.55, percent=115, threshold=1))
    if is_object_unit(unit_kind):
        output = reduce_bright_border(output, factor=0.58, border=max(2, min(output.size) // 18))
    output = suppress_warm_neon_highlight_pixels(
        output,
        preserve_green_identity=unit_kind == "grass_detail_visual_unit",
    )
    final_alpha = resolve_output_alpha(
        unit_kind,
        source_alpha=source_alpha,
        condition_alpha=condition_alpha,
    )
    if final_alpha is not None:
        output = output.convert("RGBA")
        output.putalpha(final_alpha)
        if is_object_unit(unit_kind):
            output = settle_transparent_object_edge_rgb(output)
        return output
    return output


def normalize_model_dominant_material_output(
    image: Image.Image,
    slot: dict[str, Any],
    *,
    category: str,
) -> Image.Image:
    unit_kind = str(slot["unitKind"])
    output = image.convert("RGB")
    if unit_kind == "grass_texture":
        output = ImageEnhance.Brightness(output).enhance(1.02 if is_large_grass_base_slot(slot) else 1.04)
        output = ImageEnhance.Contrast(output).enhance(1.08 if is_large_grass_base_slot(slot) else 1.14)
        output = ImageEnhance.Sharpness(output).enhance(1.08 if is_large_grass_base_slot(slot) else 1.18)
        output = suppress_neon_highlights(output, strength=0.24)
        output = suppress_pale_patch_artifacts(output, strength=0.24)
        output = reduce_bright_border(output, factor=0.90, border=8)
        return output
    if unit_kind == "shoreline_texture":
        output = ImageEnhance.Contrast(output).enhance(1.10)
        output = ImageEnhance.Sharpness(output).enhance(1.14)
        output = reduce_bright_border(output, factor=0.94, border=6)
        return output
    if unit_kind == "path_texture":
        output = ImageEnhance.Brightness(output).enhance(0.99)
        output = ImageEnhance.Contrast(output).enhance(1.10)
        output = ImageEnhance.Sharpness(output).enhance(1.12)
        output = suppress_neon_highlights(output, strength=0.32)
        output = suppress_pale_patch_artifacts(output, strength=0.28)
        output = reduce_bright_border(output, factor=0.92, border=8)
        return output
    if category in {"grass", "road", "shoreline"}:
        output = ImageEnhance.Contrast(output).enhance(1.06)
        output = ImageEnhance.Sharpness(output).enhance(1.08)
    return output


def is_object_unit(unit_kind: str) -> bool:
    return unit_kind in {
        "grass_detail_visual_unit",
        "flower_visual_unit",
        "shrub_visual_unit",
        "tree_visual_unit",
        "rock_visual_unit",
    }


def resolve_output_alpha(
    unit_kind: str,
    *,
    source_alpha: Image.Image | None,
    condition_alpha: Image.Image | None,
) -> Image.Image | None:
    if not is_object_unit(unit_kind):
        return source_alpha
    if source_alpha is None:
        return condition_alpha
    if condition_alpha is None:
        return source_alpha

    source = np.asarray(source_alpha.convert("L"), dtype=np.float32) / 255.0
    condition = np.asarray(condition_alpha.convert("L"), dtype=np.float32) / 255.0
    if float((source > 0.08).mean()) < 0.02:
        return condition_alpha
    alpha = np.clip(source * condition, 0.0, 1.0)
    alpha = (alpha * 255.0).astype(np.uint8)
    return Image.fromarray(alpha, "L")


def read_condition_alpha(slot: dict[str, Any], *, size: tuple[int, int]) -> Image.Image | None:
    if not is_object_unit(str(slot.get("unitKind", ""))):
        return None
    path_value = slot.get("conditionMaskPath")
    if not isinstance(path_value, str):
        return None
    path = Path(path_value)
    if not path.exists():
        return None
    with Image.open(path) as image:
        alpha = image.convert("L")
        if alpha.size != size:
            alpha = alpha.resize(size, Image.Resampling.NEAREST)
        return alpha.point(lambda value: 255 if value > 0 else 0)


def build_condition(
    slot: dict[str, Any],
    *,
    category: str,
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
    torch,
    config: dict[str, object],
    canvas_bounds: dict[str, int],
):
    mask = read_mask(Path(slot["conditionMaskPath"]), torch)
    mask = apply_slot_condition_variation(mask, slot, torch)
    channels = []
    active = set(UNIT_TO_ACTIVE_CHANNELS[slot["unitKind"]])
    for name in V1_CONDITION_CHANNELS:
        channels.append(mask.clone() if name in active else torch.zeros_like(mask))
    condition = torch.cat(channels, dim=0)
    extra_channels = build_extra_channels(
        slot,
        category=category,
        model_root=model_root,
        style_profile=style_profile,
        reference_dataset_root=reference_dataset_root,
        height=int(condition.shape[1]),
        width=int(condition.shape[2]),
        torch=torch,
        config=config,
        canvas_bounds=canvas_bounds,
    )
    if extra_channels:
        condition = torch.cat([condition, *extra_channels], dim=0)
    expected_channels = int(config.get("inputChannels", condition.shape[0]))
    if int(condition.shape[0]) != expected_channels:
        raise ValueError(
            f"material slot condition channel mismatch: built={int(condition.shape[0])}, "
            f"expected={expected_channels}, unitKind={slot['unitKind']}, category={category}"
        )
    return condition


def apply_slot_condition_variation(mask, slot: dict[str, Any], torch):
    if slot.get("unitKind") != "grass_texture":
        return mask

    height = int(mask.shape[1])
    width = int(mask.shape[2])
    if height * width < 256 * 192:
        return mask

    seed_key = f"{slot.get('slotId', 'grass')}:{slot.get('sourceId', '')}:condition-variation-v1"
    digest = hashlib.sha256(seed_key.encode("utf-8")).digest()
    seed = int.from_bytes(digest[:8], "little", signed=False)
    rng = np.random.default_rng(seed)
    coarse_height = max(18, min(48, height // 22))
    coarse_width = max(24, min(64, width // 22))
    coarse = rng.random((coarse_height, coarse_width), dtype=np.float32)
    coarse_image = Image.fromarray(np.uint8(coarse * 255)).resize(
        (width, height),
        Image.Resampling.BICUBIC,
    )
    variation = np.asarray(coarse_image, dtype=np.float32) / 255.0
    variation = 0.985 + variation * 0.015

    y = np.linspace(0.0, 1.0, height, dtype=np.float32).reshape(height, 1)
    x = np.linspace(0.0, 1.0, width, dtype=np.float32).reshape(1, width)
    diagonal = 0.995 + 0.005 * np.sin((x * 2.7 + y * 1.9 + (seed % 997) / 997.0) * np.pi)
    field = np.clip(variation * diagonal, 0.975, 1.0)
    return mask * torch.from_numpy(field).unsqueeze(0).float()


def build_extra_channels(
    slot: dict[str, Any],
    *,
    category: str,
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
    height: int,
    width: int,
    torch,
    config: dict[str, object],
    canvas_bounds: dict[str, int],
):
    extras = config.get("inputExtras", [])
    if not isinstance(extras, list):
        extras = []
    channels = []
    if "coord" in extras:
        channels.extend(coordinate_channels(slot, height, width, torch, canvas_bounds))
    if "noise" in extras:
        channels.append(noise_channel(str(slot["slotId"]), height, width, torch))
    if "category" in extras:
        channels.extend(category_channels(category, height, width, torch))
    if "source" in extras:
        channels.extend(source_channels(str(slot.get("taskId", slot["slotId"])), height, width, torch))
    if "reference" in extras:
        channels.extend(reference_channels(slot, category, model_root, style_profile, reference_dataset_root, height, width, torch, config))
    if "style" in extras:
        channels.extend(style_channels(category, model_root, style_profile, height, width, torch))
    return channels


def coordinate_channels(slot: dict[str, Any], height: int, width: int, torch, canvas_bounds: dict[str, int]):
    bounds = slot.get("bounds", {})
    left = float(bounds.get("x", 0))
    top = float(bounds.get("y", 0))
    slot_width = max(1.0, float(bounds.get("width", width)))
    slot_height = max(1.0, float(bounds.get("height", height)))
    canvas_width = max(1.0, float(canvas_bounds["width"]))
    canvas_height = max(1.0, float(canvas_bounds["height"]))
    x_start = (left / canvas_width) * 2.0 - 1.0
    x_end = ((left + slot_width) / canvas_width) * 2.0 - 1.0
    y_start = (top / canvas_height) * 2.0 - 1.0
    y_end = ((top + slot_height) / canvas_height) * 2.0 - 1.0
    y = torch.linspace(y_start, y_end, height).view(1, height, 1).expand(1, height, width)
    x = torch.linspace(x_start, x_end, width).view(1, 1, width).expand(1, height, width)
    return [x.float(), y.float()]


def infer_canvas_bounds(slots: list[dict[str, Any]]) -> dict[str, int]:
    max_x = 1.0
    max_y = 1.0
    for slot in slots:
        bounds = slot.get("bounds", {})
        max_x = max(max_x, float(bounds.get("x", 0)) + float(bounds.get("width", 1)))
        max_y = max(max_y, float(bounds.get("y", 0)) + float(bounds.get("height", 1)))
    return {"width": int(np.ceil(max_x)), "height": int(np.ceil(max_y))}


def noise_channel(seed_key: str, height: int, width: int, torch):
    digest = hashlib.sha256(seed_key.encode("utf-8")).digest()
    seed = int.from_bytes(digest[:8], "little", signed=False)
    rng = np.random.default_rng(seed)
    pixels = rng.random((1, height, width), dtype=np.float32)
    return torch.from_numpy(pixels)


def category_channels(category: str, height: int, width: int, torch):
    categories = ("grass", "water", "shoreline", "road", "tree", "rock")
    return [
        torch.full((1, height, width), 1.0 if name == category else 0.0, dtype=torch.float32)
        for name in categories
    ]


def source_channels(source_key: str, height: int, width: int, torch):
    digest = hashlib.sha256(source_key.encode("utf-8")).digest()
    values = [byte / 255.0 for byte in digest[:4]]
    return [torch.full((1, height, width), value, dtype=torch.float32) for value in values]


def read_mask(path: Path, torch):
    with Image.open(path) as image:
        pixels = np.array(image.convert("L"), dtype=np.uint8, copy=True)
    return torch.from_numpy(pixels).unsqueeze(0).float().div(255.0)


if __name__ == "__main__":
    raise SystemExit(main())
