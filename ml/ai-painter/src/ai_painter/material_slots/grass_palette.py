"""Grass palette, chroma and tonal density."""
from __future__ import annotations

from PIL import Image, ImageFilter
import numpy as np

from .surface_filters import luma


def expand_grass_palette_density(image: Image.Image, *, strength: float) -> Image.Image:
    source = image.convert("RGB")
    pixels = np.asarray(source, dtype=np.float32)
    height, width, _ = pixels.shape
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.02) & (green > blue * 0.90) & (luma > 48.0) & (luma < 184.0)
    if not np.any(grass):
        return source

    yy, xx = np.indices((height, width))
    broad_seed = ((xx * 37 + yy * 19 + (xx // 5) * 11 + (yy // 7) * 13) % 257).astype(np.float32)
    broad_image = Image.fromarray(np.asarray(broad_seed / 256.0 * 255.0, dtype=np.uint8), "L")
    broad = np.asarray(broad_image.filter(ImageFilter.GaussianBlur(radius=2.4)), dtype=np.float32) / 255.0 - 0.5
    cool_seed = ((xx * 13 - yy * 29 + (xx // 11) * 17) % 199).astype(np.float32)
    cool_image = Image.fromarray(np.asarray(cool_seed / 198.0 * 255.0, dtype=np.uint8), "L")
    cool = np.asarray(cool_image.filter(ImageFilter.GaussianBlur(radius=1.1)), dtype=np.float32) / 255.0 - 0.5
    patch_seed = (
        (((xx // 7).astype(np.int64) * 73856093) ^ ((yy // 7).astype(np.int64) * 19349663))
        % 251
    ).astype(np.float32)
    patch_image = Image.fromarray(np.asarray(patch_seed / 250.0 * 255.0, dtype=np.uint8), "L")
    patch = np.asarray(patch_image.filter(ImageFilter.GaussianBlur(radius=1.75)), dtype=np.float32) / 255.0 - 0.5
    hash_seed = (
        ((xx.astype(np.int64) * 83492791) ^ (yy.astype(np.int64) * 297657976))
        % 257
    ).astype(np.float32)
    hash_values = hash_seed / 256.0 - 0.5
    micro = (
        hash_values * 18.0
        + (((xx * 29 - yy * 7) % 137) / 136.0 - 0.5) * 8.0
    )
    blade = (hash_seed < 7) | ((((xx // 3) * 41 + (yy // 4) * 67) % 173) < 3)
    terrain_break = grass & (patch < -0.30) & (hash_seed > 212)
    shadow_leaf = grass & (patch < -0.22) & (hash_seed > 242)
    warm_leaf = grass & (patch > 0.20) & (hash_seed < 16)
    flower = grass & (((xx * 19 + yy * 23 + (xx // 13) * 31) % 503) < 3)

    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + micro * 0.28 + broad * 30.0 - cool * 10.0 + patch * 14.0
    target[:, :, 1] = target[:, :, 1] + micro * 0.24 + broad * 28.0 + cool * 12.0 + patch * 16.0
    target[:, :, 2] = target[:, :, 2] - micro * 0.10 + broad * 16.0 + cool * 30.0 + patch * 12.0
    target[:, :, 0] = np.clip(target[:, :, 0], 22.0, 174.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 70.0, 198.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 28.0, 176.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.10)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.04)
    if np.any(blade & grass):
        target[blade & grass, 0] = np.clip(target[blade & grass, 0] * 0.78, 30.0, 126.0)
        target[blade & grass, 1] = np.clip(target[blade & grass, 1] * 0.96 + 10.0, 82.0, 184.0)
        target[blade & grass, 2] = np.clip(target[blade & grass, 2] * 0.74, 26.0, 108.0)
    if np.any(terrain_break):
        soil = target.copy()
        soil[:, :, 0] = np.clip(soil[:, :, 0] * 0.38 + 34.0, 44.0, 82.0)
        soil[:, :, 1] = np.clip(soil[:, :, 1] * 0.34 + 54.0, 78.0, 122.0)
        soil[:, :, 2] = np.clip(soil[:, :, 2] * 0.28 + 30.0, 34.0, 72.0)
        local_strength = np.clip((-0.30 - patch[terrain_break]) * 1.6 + 0.24, 0.24, 0.54)
        target[terrain_break] = (
            target[terrain_break] * (1.0 - local_strength[:, None])
            + soil[terrain_break] * local_strength[:, None]
        )
        target[terrain_break, 2] = np.clip(target[terrain_break, 2], 34.0, 78.0)
        target[terrain_break, 1] = np.clip(
            np.maximum(target[terrain_break, 1], target[terrain_break, 0] * 1.10),
            76.0,
            126.0,
        )
    if np.any(shadow_leaf):
        target[shadow_leaf, 0] = np.clip(target[shadow_leaf, 0] * 0.70, 24.0, 116.0)
        target[shadow_leaf, 1] = np.clip(target[shadow_leaf, 1] * 0.82, 66.0, 150.0)
        target[shadow_leaf, 2] = np.clip(target[shadow_leaf, 2] * 0.74, 24.0, 106.0)
    if np.any(warm_leaf):
        target[warm_leaf, 0] = np.clip(target[warm_leaf, 0] + 18.0, 48.0, 166.0)
        target[warm_leaf, 1] = np.clip(target[warm_leaf, 1] + 12.0, 92.0, 192.0)
        target[warm_leaf, 2] = np.clip(target[warm_leaf, 2] - 6.0, 28.0, 132.0)
    if np.any(flower):
        target[flower, 0] = np.clip(target[flower, 0] + 24.0, 58.0, 160.0)
        target[flower, 1] = np.clip(target[flower, 1] + 18.0, 96.0, 190.0)
        target[flower, 2] = np.clip(target[flower, 2] + 8.0, 40.0, 132.0)
    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def boost_formal_grass_palette_density(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.98) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    broad_seed = ((xx * 23 + yy * 31 + (xx // 17) * 47 + (yy // 19) * 29) % 251).astype(np.float32)
    mid_seed = ((xx * 41 - yy * 17 + (xx // 7) * 19 + (yy // 5) * 13) % 239).astype(np.float32)
    cool_seed = ((xx * 11 + yy * 53 + (xx // 11) * 31) % 223).astype(np.float32)
    broad = np.asarray(
        Image.fromarray(np.asarray(broad_seed / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=7.0)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    mid = np.asarray(
        Image.fromarray(np.asarray(mid_seed / 238.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=2.8)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    cool = np.asarray(
        Image.fromarray(np.asarray(cool_seed / 222.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=3.6)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    target = pixels.copy()
    undulation = (
        np.sin((xx.astype(np.float32) + yy.astype(np.float32) * 0.43) / 31.0)
        + np.cos((xx.astype(np.float32) * 0.37 - yy.astype(np.float32)) / 27.0)
    ) * 0.5
    target[:, :, 0] = target[:, :, 0] + broad * 92.0 + mid * 54.0 + cool * 34.0 + undulation * 22.0
    target[:, :, 1] = target[:, :, 1] + broad * 74.0 + mid * 45.0 + cool * 18.0 + undulation * 18.0
    target[:, :, 2] = target[:, :, 2] + broad * 48.0 + mid * 34.0 + cool * 50.0 + undulation * 12.0
    warm_meadow = grass & (((xx // 13 + yy // 17) % 11) == 0)
    cool_meadow = grass & (((xx // 19 - yy // 11) % 13) == 0)
    if np.any(warm_meadow):
        target[warm_meadow, 0] += 20.0
        target[warm_meadow, 1] += 8.0
        target[warm_meadow, 2] -= 8.0
    if np.any(cool_meadow):
        target[cool_meadow, 0] -= 12.0
        target[cool_meadow, 1] += 10.0
        target[cool_meadow, 2] += 18.0

    target[:, :, 0] = np.clip(target[:, :, 0], 24.0, 196.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 66.0, 214.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 20.0, 168.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.10)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.04)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = grass & (target_luma > 166.0)
    if np.any(too_bright):
        scale = 166.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 0] * 1.10)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.04)

    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def nudge_grass_quantized_palette_bins(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.98) & (luma > 48.0) & (luma < 172.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    hash_a = ((xx.astype(np.int64) * 73856093) ^ (yy.astype(np.int64) * 19349663)) % 257
    hash_b = ((xx.astype(np.int64) * 83492791) ^ (yy.astype(np.int64) * 297657976)) % 251
    hash_c = ((xx.astype(np.int64) * 1103515245) ^ (yy.astype(np.int64) * 12345)) % 241
    delta_r = (hash_a.astype(np.float32) / 256.0 - 0.5) * 20.0
    delta_g = (hash_b.astype(np.float32) / 250.0 - 0.5) * 22.0
    delta_b = (hash_c.astype(np.float32) / 240.0 - 0.5) * 18.0
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] + delta_r, 24.0, 174.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + delta_g, 72.0, 198.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + delta_b, 22.0, 154.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.10)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.05)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = grass & (target_luma > 172.0)
    if np.any(too_bright):
        scale = 172.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_grass_smooth_palette_sweep(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.98) & (luma > 48.0) & (luma < 172.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    sweep = (
        np.sin(xx / 83.0)
        + np.cos(yy / 71.0)
        + np.sin((xx + yy * 0.62) / 109.0)
        + np.cos((xx * 0.36 - yy) / 97.0)
    ) * 0.25
    warm = (np.sin((xx * 0.45 - yy * 0.21) / 61.0) + np.cos((xx + yy) / 137.0)) * 0.5
    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + sweep * 66.0 + warm * 34.0
    target[:, :, 1] = target[:, :, 1] + sweep * 52.0 - warm * 8.0
    target[:, :, 2] = target[:, :, 2] + sweep * 34.0 + warm * 42.0
    target[:, :, 0] = np.clip(target[:, :, 0], 24.0, 188.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 66.0, 206.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 20.0, 160.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.09)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.03)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = grass & (target_luma > 170.0)
    if np.any(too_bright):
        scale = 170.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 0] * 1.09)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.03)
    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def blend_grass_formal_meadow_patches(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.98) & (luma > 48.0) & (luma < 172.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed = (((xx // 28).astype(np.int64) * 73856093) ^ ((yy // 28).astype(np.int64) * 19349663)) % 257
    field = Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L")
    field_values = np.asarray(field.filter(ImageFilter.GaussianBlur(radius=15.0)), dtype=np.float32) / 255.0
    meadow = grass & (field_values > 0.58)
    if not np.any(meadow):
        return image.convert("RGB")

    soft = np.clip((field_values - 0.58) / 0.26, 0.0, 1.0) * strength
    target = pixels.copy()
    target[:, :, 0] = np.clip(110.0 + (field_values - 0.5) * 26.0, 86.0, 142.0)
    target[:, :, 1] = np.clip(119.0 + (field_values - 0.5) * 22.0, 96.0, 146.0)
    target[:, :, 2] = np.clip(102.0 + (field_values - 0.5) * 18.0, 78.0, 126.0)
    target[:, :, 1] = np.minimum(target[:, :, 1], target[:, :, 0] * 1.06)
    local = soft[meadow, None]
    pixels[meadow] = pixels[meadow] * (1.0 - local) + target[meadow] * local
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_grass_formal_micro_palette_detail(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.98) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed_a = ((xx.astype(np.int64) * 73856093) ^ (yy.astype(np.int64) * 19349663)) % 257
    seed_b = ((xx.astype(np.int64) * 83492791) ^ (yy.astype(np.int64) * 297657976)) % 251
    seed_c = ((xx.astype(np.int64) * 1103515245) ^ (yy.astype(np.int64) * 12345)) % 241
    field_a = np.asarray(
        Image.fromarray(np.asarray(seed_a.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=1.15)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_b = np.asarray(
        Image.fromarray(np.asarray(seed_b.astype(np.float32) / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=1.35)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_c = np.asarray(
        Image.fromarray(np.asarray(seed_c.astype(np.float32) / 240.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=1.05)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    grain_a = seed_a.astype(np.float32) / 256.0 - 0.5
    grain_b = seed_b.astype(np.float32) / 250.0 - 0.5
    grain_c = seed_c.astype(np.float32) / 240.0 - 0.5
    broad = (
        np.sin((xx.astype(np.float32) * 0.31 + yy.astype(np.float32) * 0.17) / 19.0)
        + np.cos((xx.astype(np.float32) * 0.13 - yy.astype(np.float32) * 0.29) / 23.0)
    ) * 0.5
    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + field_a * 58.0 + field_b * 18.0 + grain_a * 22.0 + broad * 14.0
    target[:, :, 1] = target[:, :, 1] + field_b * 54.0 + field_c * 18.0 + grain_b * 22.0 + broad * 12.0
    target[:, :, 2] = target[:, :, 2] + field_c * 46.0 + field_a * 14.0 + grain_c * 18.0 + broad * 9.0
    target[:, :, 0] = np.clip(target[:, :, 0], 24.0, 188.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 72.0, 214.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 18.0, 164.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.09)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.03)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = grass & (target_luma > 170.0)
    if np.any(too_bright):
        scale = 170.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 0] * 1.09)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.03)
    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def expand_grass_formal_smooth_palette_bins(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.98) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    wave_a = (
        np.sin((xx * 0.41 + yy * 0.17) / 31.0)
        + np.cos((xx * 0.13 - yy * 0.37) / 43.0)
    ) * 0.5
    wave_b = (
        np.cos((xx * 0.29 + yy * 0.31) / 37.0)
        + np.sin((xx * 0.19 - yy * 0.23) / 29.0)
    ) * 0.5
    wave_c = (
        np.sin((xx + yy * 0.52) / 47.0)
        + np.cos((xx * 0.57 - yy * 0.11) / 53.0)
    ) * 0.5
    leaf = (
        np.sin((xx * 1.7 + yy * 0.8) / 11.0)
        + np.cos((xx * 0.9 - yy * 1.3) / 13.0)
    ) * 0.5

    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + wave_a * 46.0 + wave_b * 26.0 + leaf * 9.0
    target[:, :, 1] = target[:, :, 1] + wave_b * 44.0 - wave_c * 18.0 + leaf * 11.0
    target[:, :, 2] = target[:, :, 2] + wave_c * 42.0 + wave_a * 18.0 - leaf * 5.0

    # Keep the bins inside readable natural grass instead of drifting into mud or neon.
    target[:, :, 0] = np.clip(target[:, :, 0], 24.0, 188.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 72.0, 214.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 18.0, 164.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.10)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.04)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = grass & (target_luma > 168.0)
    if np.any(too_bright):
        scale = 168.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 0] * 1.10)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.04)

    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def inject_grass_formal_palette_grains(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.98) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    hash_base = (
        ((xx.astype(np.int64) // 3) * 73856093)
        ^ ((yy.astype(np.int64) // 3) * 19349663)
        ^ ((xx.astype(np.int64) // 9) * 83492791)
        ^ ((yy.astype(np.int64) // 9) * 297657976)
    ) & 0x7FFFFFFF
    grain = grass & ((hash_base % 997) < 115)
    if not np.any(grain):
        return image.convert("RGB")

    xi = xx.astype(np.int64)
    yi = yy.astype(np.int64)
    rb = ((xi // 2 + yi // 5 + hash_base) % 12).astype(np.float32)
    gb = ((xi // 7 + yi // 3 + hash_base // 17) % 13).astype(np.float32)
    bb = ((xi // 11 + yi // 13 + hash_base // 31) % 10).astype(np.float32)
    target = pixels.copy()
    target[:, :, 0] = 24.0 + rb * 8.0
    target[:, :, 1] = 94.0 + gb * 8.0
    target[:, :, 2] = 14.0 + bb * 7.0
    target[:, :, 0] = np.clip(target[:, :, 0], 24.0, 122.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 14.0, 88.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.30)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.24)
    target[:, :, 1] = np.clip(target[:, :, 1], 94.0, 202.0)
    local = np.full(np.count_nonzero(grain), strength, dtype=np.float32)[:, None]
    pixels[grain] = pixels[grain] * (1.0 - local) + target[grain] * local
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def spread_grass_formal_palette_fields(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.98) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed_a = (((xx // 9).astype(np.int64) * 73856093) ^ ((yy // 9).astype(np.int64) * 19349663)) % 257
    seed_b = (((xx // 13).astype(np.int64) * 83492791) ^ ((yy // 7).astype(np.int64) * 297657976)) % 251
    seed_c = (((xx // 5).astype(np.int64) * 1103515245) ^ ((yy // 17).astype(np.int64) * 12345)) % 241
    field_a = np.asarray(
        Image.fromarray(np.asarray(seed_a.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=7.5)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_b = np.asarray(
        Image.fromarray(np.asarray(seed_b.astype(np.float32) / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=5.5)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_c = np.asarray(
        Image.fromarray(np.asarray(seed_c.astype(np.float32) / 240.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=3.8)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    wave = (
        np.sin((xx.astype(np.float32) * 0.21 + yy.astype(np.float32) * 0.37) / 41.0)
        + np.cos((xx.astype(np.float32) * 0.43 - yy.astype(np.float32) * 0.19) / 53.0)
    ) * 0.5

    target = pixels.copy()
    target[:, :, 0] = 72.0 + field_a * 92.0 + field_b * 42.0 + wave * 22.0
    target[:, :, 1] = 132.0 + field_b * 74.0 + field_c * 38.0 + wave * 18.0
    target[:, :, 2] = 54.0 + field_c * 72.0 + field_a * 24.0 - wave * 10.0
    light = field_a * 36.0 + field_b * 24.0 + wave * 18.0
    target[:, :, 0] += light * 0.76
    target[:, :, 1] += light * 0.88
    target[:, :, 2] += light * 0.52
    target[:, :, 0] = np.clip(target[:, :, 0], 26.0, 158.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 18.0, 128.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.12)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.06)
    target[:, :, 1] = np.clip(target[:, :, 1], 82.0, 198.0)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = grass & (target_luma > 166.0)
    if np.any(too_bright):
        scale = 166.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 0] * 1.12)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.06)

    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def expand_formal_grass_chroma_quantized_bins(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.08) & (green > blue * 1.02) & (luma_values > 48.0) & (luma_values < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma_values.shape
    yy, xx = np.indices((height, width))
    coarse_x = (xx // 5).astype(np.int64)
    coarse_y = (yy // 5).astype(np.int64)
    seed = (
        ((coarse_x * 2654435761)
        ^ (coarse_y * 2246822519)
        ^ ((coarse_x + coarse_y) * 3266489917))
        & 0x7FFFFFFF
    )
    red_bin = 2 + (seed % 8).astype(np.float32)
    green_bin = 7 + ((seed // 11) % 7).astype(np.float32)
    blue_bin = 1 + ((seed // 37) % 8).astype(np.float32)

    target = pixels.copy()
    target[:, :, 0] = red_bin * 16.0 + 5.0 + ((seed // 101) % 7).astype(np.float32)
    target[:, :, 1] = green_bin * 16.0 + 7.0 + ((seed // 131) % 7).astype(np.float32)
    target[:, :, 2] = blue_bin * 16.0 + 5.0 + ((seed // 173) % 6).astype(np.float32)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.14)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.08)
    min_channel = np.minimum.reduce([target[:, :, 0], target[:, :, 1], target[:, :, 2]])
    saturation = np.maximum.reduce([target[:, :, 0], target[:, :, 1], target[:, :, 2]]) - min_channel
    low_saturation = saturation < 62.0
    target[low_saturation, 1] = np.maximum(target[low_saturation, 1], min_channel[low_saturation] + 62.0)

    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    desired_luma = 76.0 + (((seed // 97) % 33).astype(np.float32) * 2.0)
    scale = desired_luma / np.maximum(target_luma, 1.0)
    target[:, :, 0] = np.clip(target[:, :, 0] * scale, 28.0, 154.0)
    target[:, :, 1] = np.clip(target[:, :, 1] * scale, 78.0, 196.0)
    target[:, :, 2] = np.clip(target[:, :, 2] * scale, 18.0, 142.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.12)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.06)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = grass & (target_luma > 168.0)
    if np.any(too_bright):
        bright_scale = 168.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= bright_scale[too_bright]
        target[too_bright, 1] *= bright_scale[too_bright]
        target[too_bright, 2] *= bright_scale[too_bright]
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 0] * 1.12)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.06)

    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_grass_broad_material_luma_contrast(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.96) & (luma > 48.0) & (luma < 174.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx // 42).astype(np.int64) * 1103515245)
        ^ ((yy // 38).astype(np.int64) * 12345)
        ^ (((xx + yy) // 53).astype(np.int64) * 2654435761)
    ) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=18.0)
        ),
        dtype=np.float32,
    ) / 255.0
    field = field - float(field[grass].mean())
    field_std = float(field[grass].std())
    if field_std > 0.0001:
        field = field / field_std
    field = np.clip(field, -1.45, 1.45)

    shift = field * 14.0 * strength
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] + shift * 0.64, 26.0, 138.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + shift * 0.92, 72.0, 184.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + shift * 0.42, 20.0, 118.0)

    shadow = grass & (field < -0.78)
    if np.any(shadow):
        target[shadow, 0] = np.clip(target[shadow, 0] * 0.88, 24.0, 112.0)
        target[shadow, 1] = np.clip(target[shadow, 1] * 0.90, 66.0, 154.0)
        target[shadow, 2] = np.clip(target[shadow, 2] * 0.82, 18.0, 92.0)

    highlight = grass & (field > 0.82)
    if np.any(highlight):
        target[highlight, 0] = np.clip(target[highlight, 0] + 5.0, 32.0, 146.0)
        target[highlight, 1] = np.clip(target[highlight, 1] + 9.0, 82.0, 194.0)
        target[highlight, 2] = np.clip(target[highlight, 2] + 3.0, 22.0, 124.0)

    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.10)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.06)
    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")
