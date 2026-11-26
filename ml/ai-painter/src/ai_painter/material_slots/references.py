"""Reference selection, style profiles and material mosaics."""
from __future__ import annotations

from pathlib import Path
from typing import Any
import hashlib
import json

from PIL import Image, ImageEnhance, ImageFilter
import numpy as np

from .surface_filters import soften_grid_artifacts, soften_grid_seams


REFERENCE_DATASET_CATEGORY = {
    "grass_object": "grass",
    "tree_object": "tree",
    "rock_object": "rock",
}


def read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def is_large_grass_base_slot(slot: dict[str, Any]) -> bool:
    if slot.get("unitKind") != "grass_texture":
        return False
    bounds = slot.get("bounds", {})
    width = float(bounds.get("width", 0) or 0)
    height = float(bounds.get("height", 0) or 0)
    return width * height >= 512 * 384


def reference_channels(
    slot: dict[str, Any],
    category: str,
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
    height: int,
    width: int,
    torch,
    config: dict[str, object],
):
    if is_large_grass_base_slot(slot) and category == "grass":
        reference_image = build_large_grass_reference_image(
            slot,
            category,
            model_root,
            style_profile,
            reference_dataset_root,
            width=width,
            height=height,
        )
        if reference_image is not None:
            pixels = np.asarray(reference_image.convert("RGB"), dtype=np.uint8, copy=True)
            tensor = torch.from_numpy(pixels).permute(2, 0, 1).float().div(255.0)
            return list(tensor.split(1, dim=0))

    reference_path = resolve_reference_image_path(slot, category, model_root, style_profile, reference_dataset_root)
    if reference_path is None:
        return [torch.zeros((1, height, width), dtype=torch.float32) for _ in range(3)]
    with Image.open(reference_path) as image:
        if image.size != (width, height):
            image = image.resize((width, height), Image.Resampling.BICUBIC)
        if str(config.get("referenceDetailMode", "full")) == "low_frequency":
            image = low_frequency_reference(image)
        pixels = np.asarray(image.convert("RGB"), dtype=np.uint8, copy=True)
    tensor = torch.from_numpy(pixels).permute(2, 0, 1).float().div(255.0)
    return list(tensor.split(1, dim=0))


def low_frequency_reference(image: Image.Image) -> Image.Image:
    width, height = image.size
    reduced_size = (max(8, width // 16), max(8, height // 16))
    return image.resize(reduced_size, Image.Resampling.BICUBIC).resize(
        (width, height),
        Image.Resampling.BICUBIC,
    ).filter(ImageFilter.GaussianBlur(radius=1.2))


def build_large_grass_reference_image(
    slot: dict[str, Any],
    category: str,
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
    *,
    width: int,
    height: int,
) -> Image.Image | None:
    paths = resolve_reference_image_paths(slot, category, model_root, style_profile, reference_dataset_root)
    if not paths:
        return None
    reference = build_continuous_grass_reference_from_palette(slot, paths, width=width, height=height)
    if reference is not None:
        return reference

    real_references: list[Image.Image] = []
    for path in paths[:3]:
        if not path.exists():
            continue
        with Image.open(path) as image:
            real_references.append(
                image.convert("RGB").resize((width, height), Image.Resampling.BICUBIC)
            )
    if not real_references:
        return None

    reference = real_references[0]
    for image in real_references[1:]:
        reference = Image.blend(reference, image, 0.18)
    reference = low_frequency_reference(reference).filter(ImageFilter.GaussianBlur(radius=0.45))
    return ImageEnhance.Contrast(reference).enhance(1.04)


def build_continuous_grass_reference_from_palette(
    slot: dict[str, Any],
    paths: list[Path],
    *,
    width: int,
    height: int,
) -> Image.Image | None:
    palette = collect_grass_palette(paths)
    if len(palette) < 32:
        return None

    seed_bytes = hashlib.sha256(
        f"{slot.get('slotId', 'large-grass')}|continuous-grass-reference".encode("utf8")
    ).digest()[:8]
    rng = np.random.default_rng(int.from_bytes(seed_bytes, "big"))
    palette_values = palette.astype(np.float32)
    base = np.percentile(palette_values, 52, axis=0)
    spread = np.maximum(np.std(palette_values, axis=0), np.array([10.0, 12.0, 9.0], dtype=np.float32))

    broad = smooth_reference_noise(width, height, rng, cells_x=21, cells_y=16, blur=28.0) - 0.5
    medium = smooth_reference_noise(width, height, rng, cells_x=59, cells_y=43, blur=6.0) - 0.5
    fine = smooth_reference_noise(width, height, rng, cells_x=127, cells_y=95, blur=1.2) - 0.5
    field = broad * 0.24 + medium * 0.46 + fine * 0.30
    field = field - float(field.mean())
    field_std = float(field.std())
    if field_std > 0.0001:
        field = field / field_std
    pixels = base[None, None, :] + field[:, :, None] * spread[None, None, :] * 0.46
    pixels[:, :, 1] = np.maximum(pixels[:, :, 1], pixels[:, :, 0] * 1.12)
    pixels[:, :, 1] = np.maximum(pixels[:, :, 1], pixels[:, :, 2] * 1.10)
    pixels[:, :, 0] = np.minimum(pixels[:, :, 0], 135.0)
    pixels[:, :, 1] = np.clip(pixels[:, :, 1], 92.0, 170.0)
    pixels[:, :, 2] = np.clip(pixels[:, :, 2], 52.0, 130.0)
    reference = Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")
    reference = reference.filter(ImageFilter.GaussianBlur(radius=0.34))
    return ImageEnhance.Contrast(reference).enhance(1.04)


def smooth_reference_noise(
    width: int,
    height: int,
    rng: np.random.Generator,
    *,
    cells_x: int,
    cells_y: int,
    blur: float,
) -> np.ndarray:
    coarse = rng.random((cells_y, cells_x), dtype=np.float32)
    image = Image.fromarray(np.asarray(np.clip(coarse * 255.0, 0, 255), dtype=np.uint8), "L")
    image = image.resize((width, height), Image.Resampling.BICUBIC).filter(ImageFilter.GaussianBlur(radius=blur))
    values = np.asarray(image, dtype=np.float32) / 255.0
    minimum = float(values.min())
    maximum = float(values.max())
    if maximum - minimum > 0.0001:
        values = (values - minimum) / (maximum - minimum)
    return values


def build_large_grass_detail_reference_image(
    slot: dict[str, Any],
    category: str,
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
    *,
    width: int,
    height: int,
) -> Image.Image | None:
    paths = resolve_reference_image_paths(slot, category, model_root, style_profile, reference_dataset_root)
    if not paths:
        return None
    real_references: list[Image.Image] = []
    for path in paths[:16]:
        if not path.exists():
            continue
        with Image.open(path) as image:
            real_references.append(image.convert("RGB"))
    if not real_references:
        return None
    return build_non_tiled_grass_detail_reference(
        slot,
        real_references,
        width=width,
        height=height,
    )


def build_non_tiled_grass_detail_reference(
    slot: dict[str, Any],
    references: list[Image.Image],
    *,
    width: int,
    height: int,
) -> Image.Image:
    seed_bytes = hashlib.sha256(
        f"{slot.get('slotId', 'large-grass')}|non-tiled-grass-detail-v1".encode("utf8")
    ).digest()[:8]
    rng = np.random.default_rng(int.from_bytes(seed_bytes, "big"))

    palette_samples: list[np.ndarray] = []
    detail_std_samples: list[float] = []
    for reference in references:
        resized = reference.convert("RGB").resize((96, 96), Image.Resampling.BICUBIC)
        pixels = np.asarray(resized, dtype=np.float32)
        palette_samples.append(pixels.reshape(-1, 3))
        reference_luma = pixels[:, :, 0] * 0.2126 + pixels[:, :, 1] * 0.7152 + pixels[:, :, 2] * 0.0722
        blurred = np.asarray(
            Image.fromarray(np.asarray(np.clip(reference_luma, 0, 255), dtype=np.uint8), "L")
            .filter(ImageFilter.GaussianBlur(radius=2.0)),
            dtype=np.float32,
        )
        detail_std_samples.append(float(np.std(np.clip(reference_luma - blurred, -28.0, 28.0))))

    palette = np.concatenate(palette_samples, axis=0)
    base = np.percentile(palette, 50, axis=0)
    spread = np.maximum(np.std(palette, axis=0), np.array([8.0, 10.0, 7.0], dtype=np.float32))
    learned_detail_std = float(np.clip(np.median(detail_std_samples) if detail_std_samples else 8.0, 6.5, 13.0))

    broad = smooth_reference_noise(width, height, rng, cells_x=17, cells_y=13, blur=18.0) - 0.5
    middle = smooth_reference_noise(width, height, rng, cells_x=53, cells_y=39, blur=3.2) - 0.5
    fine_seed = rng.normal(0.0, 1.0, (height, width)).astype(np.float32)
    fine_image = Image.fromarray(
        np.asarray(np.clip((fine_seed - fine_seed.min()) / max(0.0001, fine_seed.max() - fine_seed.min()) * 255, 0, 255), dtype=np.uint8),
        "L",
    ).filter(ImageFilter.GaussianBlur(radius=0.52))
    fine = np.asarray(fine_image, dtype=np.float32) / 255.0 - 0.5

    detail = broad * 0.18 + middle * 0.38 + fine * 0.44
    detail = detail - float(detail.mean())
    detail_std = float(detail.std())
    if detail_std > 0.0001:
        detail = detail / detail_std

    color_field = broad[:, :, None] * spread[None, None, :] * 0.28 + middle[:, :, None] * spread[None, None, :] * 0.26
    pixels = base[None, None, :] + color_field + detail[:, :, None] * learned_detail_std * 0.94
    pixels[:, :, 1] = np.maximum(pixels[:, :, 1], pixels[:, :, 0] * 1.10)
    pixels[:, :, 1] = np.maximum(pixels[:, :, 1], pixels[:, :, 2] * 1.08)
    pixels[:, :, 0] = np.minimum(pixels[:, :, 0], 142.0)
    pixels[:, :, 1] = np.clip(pixels[:, :, 1], 88.0, 174.0)
    pixels[:, :, 2] = np.clip(pixels[:, :, 2], 48.0, 132.0)

    reference = Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")
    return ImageEnhance.Contrast(reference.filter(ImageFilter.GaussianBlur(radius=0.22))).enhance(1.06)


def build_large_grass_reference_mosaic(
    slot: dict[str, Any],
    references: list[Image.Image],
    *,
    width: int,
    height: int,
) -> Image.Image:
    seed_bytes = hashlib.sha256(str(slot.get("slotId", "large-grass")).encode("utf8")).digest()[:8]
    rng = np.random.default_rng(int.from_bytes(seed_bytes, "big"))
    tile_size = 96
    mosaic = Image.new("RGB", (width, height))
    for y in range(0, height, tile_size):
        for x in range(0, width, tile_size):
            source = references[int(rng.integers(0, len(references)))].copy()
            if bool(rng.integers(0, 2)):
                source = source.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            if bool(rng.integers(0, 2)):
                source = source.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            if source.size != (tile_size, tile_size):
                source = source.resize((tile_size, tile_size), Image.Resampling.BICUBIC)
            mosaic.paste(source, (x, y))
    mosaic = mosaic.crop((0, 0, width, height))
    mosaic = soften_grid_seams(mosaic, grid_size=tile_size, radius=10)
    return soften_grid_artifacts(mosaic, radius=0.34, blend=0.12)


def build_material_reference_mosaic_image(
    slot: dict[str, Any],
    category: str,
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
    *,
    width: int,
    height: int,
    tile_size: int,
) -> Image.Image | None:
    paths = resolve_reference_image_paths(slot, category, model_root, style_profile, reference_dataset_root)
    if not paths:
        return None
    seed_bytes = hashlib.sha256(
        f"{slot.get('slotId', category)}:{category}:reference-mosaic-v1".encode("utf8")
    ).digest()[:8]
    rng = np.random.default_rng(int.from_bytes(seed_bytes, "big"))
    mosaic = Image.new("RGB", (width, height))
    for y in range(0, height, tile_size):
        for x in range(0, width, tile_size):
            path = paths[int(rng.integers(0, len(paths)))]
            with Image.open(path) as image:
                source = image.convert("RGB")
            if bool(rng.integers(0, 2)):
                source = source.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            if bool(rng.integers(0, 2)):
                source = source.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            if source.size != (tile_size, tile_size):
                source = source.resize((tile_size, tile_size), Image.Resampling.BICUBIC)
            mosaic.paste(source, (x, y))
    mosaic = mosaic.crop((0, 0, width, height))
    mosaic = soften_grid_seams(mosaic, grid_size=tile_size, radius=8)
    return soften_grid_artifacts(mosaic, radius=0.42, blend=0.18)


def collect_grass_palette(paths: list[Path]) -> np.ndarray:
    chunks = []
    for path in paths:
        if not path.exists():
            continue
        with Image.open(path) as image:
            pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
        red = pixels[:, :, 0]
        green = pixels[:, :, 1]
        blue = pixels[:, :, 2]
        luma_values = red * 0.2126 + green * 0.7152 + blue * 0.0722
        mask = (
            (green > red * 1.04)
            & (green > blue * 1.04)
            & (luma_values > 58.0)
            & (luma_values < 188.0)
            & (blue < 150.0)
        )
        selected = pixels[mask]
        if len(selected):
            chunks.append(selected.astype(np.uint8))
    if not chunks:
        return np.empty((0, 3), dtype=np.uint8)
    palette = np.concatenate(chunks, axis=0)
    if len(palette) > 4096:
        step = max(1, len(palette) // 4096)
        palette = palette[::step][:4096]
    return palette


def resolve_reference_image_path(
    slot: dict[str, Any],
    category: str,
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
) -> Path | None:
    paths = resolve_reference_image_paths(slot, category, model_root, style_profile, reference_dataset_root)
    if not paths:
        return None
    bounds = slot.get("bounds", {})
    reference_group = terrainPatchReferenceGroup(slot)
    reference_key = json.dumps(
        {
            "category": category,
            "slotId": reference_group or slot.get("slotId"),
            "referenceGroup": reference_group,
            "unitKind": slot.get("unitKind"),
            "x": bounds.get("x"),
            "y": bounds.get("y"),
            "width": bounds.get("width"),
            "height": bounds.get("height"),
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    digest = hashlib.sha256(reference_key.encode("utf-8")).digest()
    return paths[int.from_bytes(digest[:2], "little") % len(paths)]


def resolve_reference_image_paths(
    slot: dict[str, Any],
    category: str,
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
) -> list[Path]:
    root = resolve_reference_dataset_root(model_root, style_profile, reference_dataset_root)
    if root is None:
        return []
    dataset_category = REFERENCE_DATASET_CATEGORY.get(category, category)
    train_index = root / dataset_category / "train.json"
    if not train_index.exists():
        return []
    payload = read_json(train_index)
    sample_ids = payload.get("sampleIds")
    if not isinstance(sample_ids, list) or not sample_ids:
        return []
    sample_ids = filter_reference_sample_ids(
        slot,
        dataset_category,
        [str(sample_id) for sample_id in sample_ids],
        root=root,
    )
    if not sample_ids:
        return []
    paths = []
    for sample_id in sample_ids:
        candidate = root / dataset_category / "samples" / str(sample_id) / "target.png"
        if candidate.exists():
            paths.append(candidate)
    return paths


def filter_reference_sample_ids(
    slot: dict[str, Any],
    category: str,
    sample_ids: list[str],
    *,
    root: Path,
) -> list[str]:
    if category != "grass" or slot.get("unitKind") != "grass_texture":
        return sample_ids

    if is_large_grass_base_slot(slot):
        preferred = [
            sample_id
            for sample_id in sample_ids
            if "south-meadow-flowers-tight" in sample_id
        ]
        if preferred:
            return ranked_grass_reference_sample_ids(root, category, preferred)[:6]

    noisy_tokens = (
        "tree",
        "forest",
        "river",
        "stream",
        "water",
        "pond",
        "lake",
        "lakeside",
        "shore",
        "path",
        "road",
        "settlement",
        "rock",
        "rocks",
        "stone",
        "stones",
        "cliff",
        "canopy",
        "orchard",
        "storehouse",
        "reed",
        "bank",
        "work",
    )
    clean = [
        sample_id
        for sample_id in sample_ids
        if ("meadow" in sample_id or "grass" in sample_id)
        and not any(token in sample_id for token in noisy_tokens)
    ]
    candidates = clean or sample_ids
    return ranked_grass_reference_sample_ids(root, category, candidates)[:8] or sample_ids


def ranked_grass_reference_sample_ids(root: Path, category: str, sample_ids: list[str]) -> list[str]:
    scored = [
        (score_grass_reference_image(root / category / "samples" / sample_id / "target.png"), sample_id)
        for sample_id in sample_ids
    ]
    strong = [sample_id for score, sample_id in sorted(scored, reverse=True) if score >= 1.55]
    if strong:
        return strong
    ranked = [sample_id for _score, sample_id in sorted(scored, reverse=True)]
    return ranked or sample_ids


def score_grass_reference_image(path: Path) -> float:
    if not path.exists():
        return -999.0
    with Image.open(path) as image:
        pixels = np.asarray(image.convert("RGB").resize((64, 64), Image.Resampling.BICUBIC), dtype=np.float32) / 255.0
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.2126 + green * 0.7152 + blue * 0.0722
    dark_ratio = float(np.mean(luma_values < 0.23))
    bright_ratio = float(np.mean(luma_values > 0.45))
    blue_ratio = float(np.mean((blue > green * 0.88) & (blue > red * 1.06)))
    path_ratio = float(
        np.mean(
            (red > blue * 1.28)
            & (green > blue * 1.08)
            & (red >= green * 0.84)
            & (green <= red * 1.08)
            & (luma_values > 0.20)
            & (luma_values < 0.78)
        )
    )
    pale_ratio = float(np.mean((luma_values > 0.52) & ((np.maximum.reduce([red, green, blue]) - np.minimum.reduce([red, green, blue])) < 0.16)))
    gray_ratio = float(np.mean(np.abs(red - green) < 0.05))
    green_ratio = float(np.mean((green > red * 1.05) & (green > blue * 1.05) & (luma_values > 0.25)))
    edge_score = float(np.mean(np.abs(np.diff(luma_values, axis=0))) + np.mean(np.abs(np.diff(luma_values, axis=1))))
    return (
        green_ratio * 2.2
        + bright_ratio * 0.45
        - dark_ratio * 2.2
        - blue_ratio * 4.8
        - path_ratio * 4.2
        - pale_ratio * 1.4
        - gray_ratio * 0.8
        - edge_score * 1.0
    )


def terrainPatchReferenceGroup(slot: dict[str, Any]) -> str | None:
    if slot.get("unitKind") != "grass_texture":
        return None
    parsed = parseTerrainPatchSlotId(str(slot.get("slotId", "")))
    if parsed is None:
        return None
    return parsed["groupId"]


def parseTerrainPatchSlotId(slot_id: str) -> dict[str, int | str] | None:
    marker = "-patch-"
    if marker not in slot_id:
        return None
    group_id, suffix = slot_id.rsplit(marker, 1)
    parts = suffix.split("-")
    if len(parts) != 2:
        return None
    try:
        row = int(parts[0])
        column = int(parts[1])
    except ValueError:
        return None
    return {"groupId": group_id, "row": row, "column": column}


def resolve_reference_dataset_root(
    model_root: Path,
    style_profile: Path | None,
    reference_dataset_root: Path | None,
) -> Path | None:
    if reference_dataset_root is not None:
        return reference_dataset_root
    profile_path = resolve_style_profile_path(model_root, style_profile)
    if profile_path is not None and profile_path.exists():
        return profile_path.parent
    return None


def style_channels(category: str, model_root: Path, style_profile: Path | None, height: int, width: int, torch):
    values = resolve_style_vector(category, model_root, style_profile)
    return [torch.full((1, height, width), value, dtype=torch.float32) for value in values]


def resolve_style_vector(category: str, model_root: Path, style_profile: Path | None) -> list[float]:
    profile_path = resolve_style_profile_path(model_root, style_profile)
    if profile_path and profile_path.exists():
        payload = read_json(profile_path)
        vectors = []
        if isinstance(payload, dict):
            for source_profile in payload.values():
                if isinstance(source_profile, dict):
                    raw = source_profile.get(category)
                    if isinstance(raw, list) and len(raw) >= 8:
                        vector = [float(value) for value in raw[:8] if isinstance(value, (int, float))]
                        if len(vector) == 8:
                            vectors.append(vector)
        if vectors:
            array = np.asarray(vectors, dtype=np.float32)
            return [round(float(max(0.0, min(1.0, value))), 6) for value in array.mean(axis=0).tolist()]

    defaults = {
        "grass": [0.28, 0.42, 0.18, 0.10, 0.12, 0.07, 0.16, 0.08],
        "water": [0.08, 0.38, 0.46, 0.06, 0.12, 0.14, 0.18, 0.09],
        "shoreline": [0.25, 0.39, 0.30, 0.10, 0.13, 0.12, 0.20, 0.10],
        "road": [0.53, 0.39, 0.20, 0.12, 0.10, 0.08, 0.16, 0.08],
        "tree": [0.15, 0.33, 0.16, 0.12, 0.16, 0.10, 0.24, 0.12],
        "rock": [0.38, 0.39, 0.34, 0.12, 0.12, 0.11, 0.21, 0.11],
    }
    return defaults.get(category, [0.0] * 8)


def resolve_style_profile_path(model_root: Path, style_profile: Path | None) -> Path | None:
    if style_profile is not None:
        return style_profile
    name = model_root.name
    candidates = []
    if name.endswith("-training"):
        candidates.append(model_root.parent / f"{name[:-len('-training')]}-dataset" / "style-profiles.json")
    candidates.append(model_root / "style-profiles.json")
    for candidate in candidates:
        if candidate.exists():
            return candidate
    return candidates[0] if candidates else None
