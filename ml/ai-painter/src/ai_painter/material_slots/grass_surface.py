"""Grass identity, shadow, meadow and surface recovery."""
from __future__ import annotations

from PIL import Image, ImageEnhance, ImageFilter
import numpy as np

from .surface_filters import luma


def rebalance_grass_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.06) & (green > blue * 0.96) & (luma > 52.0) & (luma < 188.0)
    if not np.any(grass):
        return image.convert("RGB")
    target = pixels.copy()
    target[:, :, 0] = np.minimum(target[:, :, 0] * 1.10 + 8.0, 168.0)
    target[:, :, 1] = target[:, :, 1] * 0.92
    target[:, :, 2] = np.minimum(target[:, :, 2] * 0.94 + 6.0, 136.0)
    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def suppress_pale_patch_artifacts(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    mask = (luma > 168.0) & (red > 160.0) & (green > 132.0) & (blue > 102.0)
    if not np.any(mask):
        return image.convert("RGB")
    target = pixels.copy()
    target[:, :, 0] = np.minimum(target[:, :, 0] * 0.78, 154.0)
    target[:, :, 1] = np.minimum(target[:, :, 1] * 0.78, 124.0)
    target[:, :, 2] = np.minimum(target[:, :, 2] * 0.72, 92.0)
    pixels[mask] = pixels[mask] * (1.0 - strength) + target[mask] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def suppress_washed_grass_haze(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    saturation = np.maximum.reduce([red, green, blue]) - np.minimum.reduce([red, green, blue])
    haze = (
        (luma > 100.0)
        & (luma < 188.0)
        & (saturation < 78.0)
        & (green > red * 1.06)
        & (green > blue * 0.96)
    )
    if not np.any(haze):
        return image.convert("RGB")
    target = pixels.copy()
    target[:, :, 0] = np.minimum(target[:, :, 0] * 0.72, 110.0)
    target[:, :, 1] = np.minimum(target[:, :, 1] * 0.82 + 4.0, 136.0)
    target[:, :, 2] = np.minimum(target[:, :, 2] * 0.70, 98.0)
    pixels[haze] = pixels[haze] * (1.0 - strength) + target[haze] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def stabilize_grass_surface_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    saturation = np.maximum.reduce([red, green, blue]) - np.minimum.reduce([red, green, blue])
    grass = (
        (green > red * 1.02)
        & (green > blue * 0.94)
        & (luma > 58.0)
        & (luma < 176.0)
    )
    haze = grass & (luma > 92.0) & (saturation < 76.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width, _ = pixels.shape
    yy, xx = np.indices((height, width))
    detail = (
        (((xx * 11 + yy * 7) % 47) / 46.0 - 0.5) * 18.0
        + (((xx * 5 - yy * 13) % 61) / 60.0 - 0.5) * 12.0
    )
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] * 0.78 + 18.0 + detail * 0.35, 36.0, 128.0)
    target[:, :, 1] = np.clip(target[:, :, 1] * 0.84 + 6.0 + detail * 0.62, 74.0, 148.0)
    target[:, :, 2] = np.clip(target[:, :, 2] * 0.72 + 8.0 + detail * 0.22, 34.0, 104.0)
    pixels[haze] = pixels[haze] * (1.0 - strength) + target[haze] * strength

    micro = grass & (luma > 62.0) & (luma < 160.0)
    if np.any(micro):
        pixels[:, :, 0][micro] = np.clip(pixels[:, :, 0][micro] + detail[micro] * 0.26, 0, 255)
        pixels[:, :, 1][micro] = np.clip(pixels[:, :, 1][micro] + detail[micro] * 0.44, 0, 255)
        pixels[:, :, 2][micro] = np.clip(pixels[:, :, 2][micro] + detail[micro] * 0.18, 0, 255)

    dapple = grass & (
        ((xx * 19 + yy * 3) % 89 < 3)
        | ((xx * 7 - yy * 17) % 107 < 3)
    )
    if np.any(dapple):
        darker = pixels.copy()
        darker[:, :, 0] *= 0.82
        darker[:, :, 1] *= 0.88
        darker[:, :, 2] *= 0.78
        pixels[dapple] = pixels[dapple] * 0.60 + darker[dapple] * 0.40
    light_dapple = grass & (
        ((xx * 23 + yy * 11) % 131 < 2)
        | ((xx * 5 + yy * 29) % 149 < 2)
    )
    if np.any(light_dapple):
        lighter = pixels.copy()
        lighter[:, :, 0] = np.minimum(lighter[:, :, 0] * 1.12 + 8.0, 138.0)
        lighter[:, :, 1] = np.minimum(lighter[:, :, 1] * 1.08 + 10.0, 160.0)
        lighter[:, :, 2] = np.minimum(lighter[:, :, 2] * 1.04 + 4.0, 112.0)
        pixels[light_dapple] = pixels[light_dapple] * 0.64 + lighter[light_dapple] * 0.36
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def recover_grass_professional_readability(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    saturation = np.maximum.reduce([red, green, blue]) - np.minimum.reduce([red, green, blue])
    grass = (
        (green > red * 1.02)
        & (green > blue * 0.94)
        & (luma > 58.0)
        & (luma < 176.0)
    )
    haze = grass & (luma > 88.0) & (saturation < 82.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    variation = (
        (((xx * 5 + yy * 17) % 113) / 112.0 - 0.5) * 18.0
        + (((xx * 23 - yy * 3) % 157) / 156.0 - 0.5) * 14.0
    )
    target = pixels.copy()
    target[:, :, 0] = np.clip(48.0 + variation * 0.22 + red * 0.22, 34.0, 118.0)
    target[:, :, 1] = np.clip(104.0 + variation * 0.56 + green * 0.18, 76.0, 152.0)
    target[:, :, 2] = np.clip(44.0 + variation * 0.18 + blue * 0.16, 30.0, 92.0)
    pixels[haze] = pixels[haze] * (1.0 - strength) + target[haze] * strength

    pale_grid = grass & (luma > 104.0) & (saturation < 94.0) & (
        ((xx + yy) % 8 < 2) | ((xx * 3 - yy) % 11 < 2)
    )
    if np.any(pale_grid):
        pixels[pale_grid] = pixels[pale_grid] * 0.22 + target[pale_grid] * 0.78

    shadow = grass & (
        ((xx * 17 + yy * 7) % 139 < 4)
        | ((xx * 11 - yy * 19) % 151 < 4)
    )
    if np.any(shadow):
        shaded = pixels.copy()
        shaded[:, :, 0] = np.clip(shaded[:, :, 0] * 0.84, 28.0, 122.0)
        shaded[:, :, 1] = np.clip(shaded[:, :, 1] * 0.92, 62.0, 148.0)
        shaded[:, :, 2] = np.clip(shaded[:, :, 2] * 0.82, 24.0, 92.0)
        pixels[shadow] = pixels[shadow] * 0.60 + shaded[shadow] * 0.40
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def settle_grass_runtime_surface_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    source = image.convert("RGB")
    pixels = np.asarray(source, dtype=np.float32)
    height, width, _ = pixels.shape
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (
        (green > red * 1.01)
        & (green > blue * 0.92)
        & (luma > 52.0)
        & (luma < 178.0)
    )
    if not np.any(grass):
        return source

    seed = np.random.default_rng(71029)
    broad_noise = seed.random((max(10, height // 42), max(10, width // 42)), dtype=np.float32)
    broad = Image.fromarray(np.asarray(broad_noise * 255.0, dtype=np.uint8), "L").resize(
        (width, height),
        Image.Resampling.BICUBIC,
    )
    broad_values = np.asarray(broad.filter(ImageFilter.GaussianBlur(radius=5.4)), dtype=np.float32)
    broad_values = broad_values - float(broad_values.mean())
    broad_values = np.clip(broad_values, -52.0, 52.0)

    smoothed = np.asarray(source.filter(ImageFilter.GaussianBlur(radius=1.15)), dtype=np.float32)
    target = pixels.copy()
    target[:, :, 0] = np.clip(smoothed[:, :, 0] * 0.62 + 42.0 + broad_values * 0.16, 48.0, 122.0)
    target[:, :, 1] = np.clip(smoothed[:, :, 1] * 0.62 + 62.0 + broad_values * 0.36, 88.0, 156.0)
    target[:, :, 2] = np.clip(smoothed[:, :, 2] * 0.56 + 35.0 + broad_values * 0.18, 44.0, 104.0)
    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength

    yy, xx = np.indices((height, width))
    soil_fleck = grass & (
        ((xx * 3 + yy * 5) % 211 < 2)
        | ((xx * 17 - yy * 7) % 263 < 2)
    )
    if np.any(soil_fleck):
        soil = pixels.copy()
        soil[:, :, 0] = np.clip(soil[:, :, 0] * 0.86 + 22.0, 48.0, 126.0)
        soil[:, :, 1] = np.clip(soil[:, :, 1] * 0.84 + 8.0, 74.0, 136.0)
        soil[:, :, 2] = np.clip(soil[:, :, 2] * 0.78 + 4.0, 38.0, 88.0)
        pixels[soil_fleck] = pixels[soil_fleck] * 0.58 + soil[soil_fleck] * 0.42

    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def suppress_formal_path_bleed_from_grass(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path_like = (
        (red > 95.0)
        & (green > 75.0)
        & (blue < 85.0)
        & (red > blue * 1.35)
        & (green > blue * 1.15)
        & (luma > 54.0)
        & (luma < 178.0)
    )
    grass_context = (green > red * 0.86) & (green > blue * 0.90)
    bleed = path_like & grass_context
    if not np.any(bleed):
        return image.convert("RGB")

    target = pixels.copy()
    target[:, :, 0] = np.minimum(target[:, :, 0] * 0.72, 88.0)
    target[:, :, 1] = np.clip(target[:, :, 1] * 0.94 + 8.0, 84.0, 178.0)
    target[:, :, 2] = np.maximum(target[:, :, 2] * 1.28 + 18.0, target[:, :, 1] * 0.66)
    target[:, :, 2] = np.clip(target[:, :, 2], 54.0, 148.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.12)
    pixels[bleed] = pixels[bleed] * (1.0 - strength) + target[bleed] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_cool_meadow_breakup_for_formal_grass(image: Image.Image, *, strength: float) -> Image.Image:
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
    seed = (((xx // 18).astype(np.int64) * 73856093) ^ ((yy // 18).astype(np.int64) * 19349663)) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=7.0)
        ),
        dtype=np.float32,
    ) / 255.0
    fern = grass & (field > 0.64)
    if not np.any(fern):
        return image.convert("RGB")

    soft = np.clip((field - 0.64) / 0.24, 0.0, 1.0) * strength
    target = pixels.copy()
    wave = (
        np.sin((xx.astype(np.float32) * 0.31 + yy.astype(np.float32) * 0.23) / 19.0)
        + np.cos((xx.astype(np.float32) * 0.17 - yy.astype(np.float32) * 0.29) / 23.0)
    ) * 0.5
    target[:, :, 0] = np.clip(42.0 + wave * 12.0 + field * 18.0, 30.0, 84.0)
    target[:, :, 1] = np.clip(96.0 + wave * 20.0 + field * 26.0, 82.0, 154.0)
    target[:, :, 2] = np.clip(54.0 + wave * 14.0 + field * 18.0, 38.0, 104.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.18)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.20)
    local = soft[fern, None]
    pixels[fern] = pixels[fern] * (1.0 - local) + target[fern] * local

    flower = fern & ((((xx * 19 + yy * 23) % 521) < 3) | (((xx * 29 - yy * 11) % 613) < 2))
    if np.any(flower):
        bloom = pixels.copy()
        bloom[:, :, 0] = np.clip(bloom[:, :, 0] + 34.0, 70.0, 148.0)
        bloom[:, :, 1] = np.clip(bloom[:, :, 1] + 28.0, 112.0, 190.0)
        bloom[:, :, 2] = np.clip(bloom[:, :, 2] + 20.0, 94.0, 168.0)
        pixels[flower] = pixels[flower] * 0.34 + bloom[flower] * 0.66

    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def suppress_formal_grass_haze(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    saturation = np.maximum.reduce([red, green, blue]) - np.minimum.reduce([red, green, blue])
    grass = (green > red * 1.08) & (green > blue * 1.02) & (luma > 48.0) & (luma < 170.0)
    haze = grass & (luma > 92.0) & (saturation < 72.0)
    if not np.any(haze):
        return image.convert("RGB")

    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] * 0.68, 22.0, 96.0)
    target[:, :, 1] = np.clip(target[:, :, 1] * 0.82, 72.0, 146.0)
    target[:, :, 2] = np.clip(target[:, :, 2] * 0.64, 18.0, 88.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.16)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.08)
    pixels[haze] = pixels[haze] * (1.0 - strength) + target[haze] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def carve_formal_grass_visual_mass(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.08) & (green > blue * 1.02) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed = (((xx // 26).astype(np.int64) * 73856093) ^ ((yy // 22).astype(np.int64) * 19349663)) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=10.0)
        ),
        dtype=np.float32,
    ) / 255.0
    moss = grass & (field > 0.42)
    if not np.any(moss):
        return image.convert("RGB")

    local = np.clip((field - 0.42) / 0.42, 0.0, 1.0) * strength
    ripple = (
        np.sin((xx.astype(np.float32) * 0.19 + yy.astype(np.float32) * 0.31) / 21.0)
        + np.cos((xx.astype(np.float32) * 0.37 - yy.astype(np.float32) * 0.13) / 27.0)
    ) * 0.5
    target = pixels.copy()
    target[:, :, 0] = np.clip(36.0 + field * 22.0 + ripple * 8.0, 28.0, 74.0)
    target[:, :, 1] = np.clip(74.0 + field * 34.0 + ripple * 15.0, 64.0, 126.0)
    target[:, :, 2] = np.clip(38.0 + field * 24.0 + ripple * 10.0, 28.0, 88.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.16)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.20)
    pixels[moss] = pixels[moss] * (1.0 - local[moss, None]) + target[moss] * local[moss, None]
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def enrich_formal_grass_game_palette(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.08) & (green > blue * 1.02) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    xf = xx.astype(np.float32)
    yf = yy.astype(np.float32)
    field_a = (
        np.sin((xf * 0.73 + yf * 0.19) / 9.0)
        + np.cos((xf * 0.23 - yf * 0.61) / 13.0)
    ) * 0.5
    field_b = (
        np.sin((xf * 0.17 + yf * 0.47) / 17.0)
        + np.cos((xf * 0.53 - yf * 0.11) / 21.0)
    ) * 0.5
    hash_seed = (
        ((xx.astype(np.int64) * 1597334677)
        ^ (yy.astype(np.int64) * 3812015801)
        ^ ((xx.astype(np.int64) + yy.astype(np.int64)) * 83492791))
        & 0x7FFFFFFF
    )
    fine = (hash_seed % 257).astype(np.float32) / 256.0 - 0.5
    leaf = (((xx * 7 + yy * 13) % 43) < 2) | ((hash_seed % 389) < 9)

    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + field_a * 20.0 - field_b * 12.0 + fine * 18.0
    target[:, :, 1] = target[:, :, 1] + field_b * 24.0 + field_a * 10.0 + fine * 16.0
    target[:, :, 2] = target[:, :, 2] + field_a * 14.0 + field_b * 18.0 - fine * 8.0
    target[:, :, 0] = np.clip(target[:, :, 0], 24.0, 150.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 74.0, 198.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 18.0, 132.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.11)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.05)

    if np.any(leaf & grass):
        target[leaf & grass, 0] = np.clip(target[leaf & grass, 0] * 0.76, 22.0, 108.0)
        target[leaf & grass, 1] = np.clip(target[leaf & grass, 1] * 0.92 + 6.0, 72.0, 172.0)
        target[leaf & grass, 2] = np.clip(target[leaf & grass, 2] * 0.74, 18.0, 96.0)
        target[leaf & grass, 1] = np.maximum(target[leaf & grass, 1], target[leaf & grass, 0] * 1.18)
        target[leaf & grass, 1] = np.maximum(target[leaf & grass, 1], target[leaf & grass, 2] * 1.10)

    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = grass & (target_luma > 168.0)
    if np.any(too_bright):
        scale = 168.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 0] * 1.11)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.05)

    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def carve_formal_grass_shadow_pockets(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.08) & (green > blue * 1.02) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx // 30).astype(np.int64) * 73856093)
        ^ ((yy // 26).astype(np.int64) * 19349663)
        ^ (((xx + yy) // 34).astype(np.int64) * 83492791)
    ) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=11.0)
        ),
        dtype=np.float32,
    ) / 255.0
    shadow = grass & (field > 0.44)
    if not np.any(shadow):
        return image.convert("RGB")

    leaf_wave = (
        np.sin((xx.astype(np.float32) * 0.41 + yy.astype(np.float32) * 0.13) / 17.0)
        + np.cos((xx.astype(np.float32) * 0.19 - yy.astype(np.float32) * 0.37) / 23.0)
    ) * 0.5
    local = np.power(np.clip((field - 0.44) / 0.34, 0.0, 1.0), 0.72) * strength
    target = pixels.copy()
    target[:, :, 0] = np.clip(28.0 + field * 12.0 + leaf_wave * 5.0, 24.0, 48.0)
    target[:, :, 1] = np.clip(48.0 + field * 12.0 + leaf_wave * 7.0, 43.0, 66.0)
    target[:, :, 2] = np.clip(25.0 + field * 9.0 + leaf_wave * 4.0, 20.0, 42.0)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_light = shadow & (target_luma > 47.5)
    if np.any(too_light):
        scale = 47.5 / np.maximum(target_luma, 1.0)
        target[too_light, 0] *= scale[too_light]
        target[too_light, 1] *= scale[too_light]
        target[too_light, 2] *= scale[too_light]
    pixels[shadow] = pixels[shadow] * (1.0 - local[shadow, None]) + target[shadow] * local[shadow, None]
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def blend_formal_grass_leaf_litter_breakup(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.08) & (green > blue * 1.02) & (luma > 48.0) & (luma < 170.0)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx // 18).astype(np.int64) * 73856093)
        ^ ((yy // 20).astype(np.int64) * 19349663)
        ^ (((xx * 3 + yy * 5) // 37).astype(np.int64) * 83492791)
    ) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=8.0)
        ),
        dtype=np.float32,
    ) / 255.0
    litter = grass & (field > 0.40)
    if not np.any(litter):
        return image.convert("RGB")

    xf = xx.astype(np.float32)
    yf = yy.astype(np.float32)
    grain = (
        np.sin((xf * 0.31 + yf * 0.17) / 11.0)
        + np.cos((xf * 0.13 - yf * 0.29) / 15.0)
        + np.sin((xf + yf * 0.7) / 23.0)
    ) / 3.0
    local = np.power(np.clip((field - 0.40) / 0.42, 0.0, 1.0), 0.78) * strength
    target = pixels.copy()
    target[:, :, 0] = np.clip(76.0 + field * 42.0 + grain * 20.0, 56.0, 142.0)
    target[:, :, 1] = np.clip(62.0 + field * 24.0 + grain * 13.0, 46.0, 112.0)
    target[:, :, 2] = np.clip(36.0 + field * 18.0 + grain * 10.0, 26.0, 82.0)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_dark = litter & (target_luma < 52.0)
    if np.any(too_dark):
        lift = 52.0 / np.maximum(target_luma, 1.0)
        target[too_dark, 0] *= lift[too_dark]
        target[too_dark, 1] *= lift[too_dark]
        target[too_dark, 2] *= lift[too_dark]
    pixels[litter] = pixels[litter] * (1.0 - local[litter, None]) + target[litter] * local[litter, None]
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def break_grass_formal_monotony_with_meadow(image: Image.Image, *, strength: float) -> Image.Image:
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
    seed = (((xx // 24).astype(np.int64) * 73856093) ^ ((yy // 24).astype(np.int64) * 19349663)) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=11.0)
        ),
        dtype=np.float32,
    ) / 255.0
    meadow = grass & (field > 0.66)
    if not np.any(meadow):
        return image.convert("RGB")

    soft = np.clip((field - 0.66) / 0.20, 0.0, 1.0) * strength
    target = pixels.copy()
    target[:, :, 0] = np.clip(126.0 + (field - 0.5) * 28.0, 108.0, 154.0)
    target[:, :, 1] = np.clip(119.0 + (field - 0.5) * 22.0, 102.0, 144.0)
    target[:, :, 2] = np.clip(118.0 + (field - 0.5) * 18.0, 106.0, 138.0)
    local = soft[meadow, None]
    pixels[meadow] = pixels[meadow] * (1.0 - local) + target[meadow] * local
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def consolidate_grass_material_surface(
    image: Image.Image,
    reference: Image.Image,
    *,
    strength: float,
) -> Image.Image:
    output = image.convert("RGB")
    reference = reference.convert("RGB").resize(output.size, Image.Resampling.BICUBIC)
    pixels = np.asarray(output, dtype=np.float32)
    reference_pixels = np.asarray(reference, dtype=np.float32)
    output_mask = detect_grass_surface_pixels(pixels)
    reference_mask = detect_grass_surface_pixels(reference_pixels)

    source_chunks = []
    if np.count_nonzero(output_mask) >= 256:
        source_chunks.append(pixels[output_mask])
    if np.count_nonzero(reference_mask) >= 256:
        source_chunks.append(reference_pixels[reference_mask])
    if not source_chunks:
        return output

    grass_palette = np.concatenate(source_chunks, axis=0)
    median_color = np.median(grass_palette, axis=0)
    median_color = np.clip(median_color, np.array([34.0, 82.0, 28.0]), np.array([128.0, 174.0, 112.0]))
    reference_surface = fill_grass_surface_from_mask(reference_pixels, reference_mask, median_color)
    output_surface = fill_grass_surface_from_mask(pixels, output_mask, median_color)
    target = reference_surface * 0.70 + output_surface * 0.18 + median_color[None, None, :] * 0.12

    ref_luma = reference_pixels[:, :, 0] * 0.299 + reference_pixels[:, :, 1] * 0.587 + reference_pixels[:, :, 2] * 0.114
    ref_blur = np.asarray(
        Image.fromarray(np.asarray(np.clip(ref_luma, 0, 255), dtype=np.uint8), "L")
        .filter(ImageFilter.GaussianBlur(radius=2.0)),
        dtype=np.float32,
    )
    detail = np.clip(ref_luma - ref_blur, -24.0, 24.0)
    target[:, :, 0] += detail * 0.18
    target[:, :, 1] += detail * 0.34
    target[:, :, 2] += detail * 0.12

    target_image = Image.fromarray(np.asarray(np.clip(target, 0, 255), dtype=np.uint8), "RGB")
    target_image = ImageEnhance.Contrast(target_image).enhance(1.12)
    target_image = target_image.filter(ImageFilter.UnsharpMask(radius=0.28, percent=86, threshold=2))
    target = np.asarray(target_image, dtype=np.float32)
    target = normalize_formal_grass_identity(target)

    base_mask = output_mask
    if np.count_nonzero(base_mask) < pixels.shape[0] * pixels.shape[1] * 0.35:
        base_mask = np.ones(pixels.shape[:2], dtype=bool)
    pixels[base_mask] = pixels[base_mask] * (1.0 - strength) + target[base_mask] * strength
    pixels = normalize_formal_grass_identity(pixels)
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def fill_grass_surface_from_mask(
    pixels: np.ndarray,
    mask: np.ndarray,
    fallback_color: np.ndarray,
) -> np.ndarray:
    if np.count_nonzero(mask) < 256:
        return np.broadcast_to(fallback_color[None, None, :], pixels.shape).copy()
    height, width, _ = pixels.shape
    mask_float = mask.astype(np.float32)
    filled = np.zeros_like(pixels, dtype=np.float32)
    filled_mask = np.zeros((height, width), dtype=bool)
    radii = (1.2, 2.6, 5.2, 10.4, 20.8, 41.6, 72.0)
    mask_image = Image.fromarray(np.asarray(mask_float * 255.0, dtype=np.uint8), "L")
    for radius in radii:
        weights = np.asarray(mask_image.filter(ImageFilter.GaussianBlur(radius=radius)), dtype=np.float32) / 255.0
        update = (~filled_mask) & (weights > 0.006)
        if not np.any(update):
            continue
        safe_weights = np.maximum(weights, 0.0001)
        for channel in range(3):
            channel_source = pixels[:, :, channel] * mask_float
            channel_image = Image.fromarray(
                np.asarray(np.clip(channel_source, 0, 255), dtype=np.uint8),
                "L",
            )
            blurred = np.asarray(channel_image.filter(ImageFilter.GaussianBlur(radius=radius)), dtype=np.float32)
            filled[:, :, channel][update] = blurred[update] / safe_weights[update]
        filled_mask[update] = True
        if np.all(filled_mask):
            break
    if not np.all(filled_mask):
        filled[~filled_mask] = fallback_color
    filled[mask] = pixels[mask] * 0.68 + filled[mask] * 0.32
    return filled


def detect_grass_surface_pixels(pixels: np.ndarray) -> np.ndarray:
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    saturation = np.maximum.reduce([red, green, blue]) - np.minimum.reduce([red, green, blue])
    return (
        (green > red * 1.04)
        & (green > blue * 0.96)
        & (green > 64.0)
        & (luma > 46.0)
        & (luma < 178.0)
        & (saturation > 18.0)
    )


def normalize_formal_grass_identity(pixels: np.ndarray) -> np.ndarray:
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0], 24.0, 154.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 16.0, 126.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 76.0, 198.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.11)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.04)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = target_luma > 166.0
    if np.any(too_bright):
        scale = 166.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 0] * 1.11)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.04)
    return target


def suppress_grass_material_cross_contamination(
    image: Image.Image,
    *,
    strength: float,
) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.299 + green * 0.587 + blue * 0.114
    saturation = np.maximum.reduce([red, green, blue]) - np.minimum.reduce([red, green, blue])

    grass = detect_grass_surface_pixels(pixels)
    water_like = (
        (blue > green * 0.88)
        & (blue > red * 1.06)
        & (green > 62.0)
        & (luma_values > 46.0)
        & (luma_values < 190.0)
    )
    path_like = (
        (red > blue * 1.28)
        & (green > blue * 1.08)
        & (red >= green * 0.84)
        & (green <= red * 1.08)
        & (luma_values > 52.0)
        & (luma_values < 196.0)
    )
    pale_paste = (luma_values > 126.0) & (saturation < 54.0)
    dark_object = (luma_values < 58.0) & (saturation > 28.0)
    contaminant = water_like | path_like | pale_paste | dark_object
    if not np.any(contaminant):
        return image.convert("RGB")

    clean_grass = grass & ~contaminant
    fallback = np.array([58.0, 124.0, 48.0], dtype=np.float32)
    if np.count_nonzero(clean_grass) >= 96:
        clean_values = pixels[clean_grass]
        fallback = np.median(clean_values, axis=0)
        fallback = np.clip(fallback, np.array([34.0, 84.0, 28.0]), np.array([124.0, 168.0, 104.0]))
    grass_surface = fill_grass_surface_from_mask(pixels, clean_grass, fallback)
    repaired = normalize_formal_grass_identity(grass_surface)

    height, width = contaminant.shape
    y, x = np.mgrid[0:height, 0:width].astype(np.float32)
    field = (
        np.sin((x * 0.21 + y * 0.11) / 9.0)
        + np.cos((x * 0.13 - y * 0.19) / 13.0)
    ) * 0.5
    repaired[:, :, 0] += field * 7.0
    repaired[:, :, 1] += field * 9.0
    repaired[:, :, 2] += field * 4.0
    repaired = normalize_formal_grass_identity(repaired)

    blend_mask = np.asarray(
        Image.fromarray(np.asarray(contaminant.astype(np.uint8) * 255, dtype=np.uint8), "L")
        .filter(ImageFilter.GaussianBlur(radius=1.4)),
        dtype=np.float32,
    ) / 255.0
    blend_mask = np.clip(blend_mask * strength, 0.0, 1.0)
    output = pixels * (1.0 - blend_mask[:, :, None]) + repaired * blend_mask[:, :, None]
    return Image.fromarray(np.asarray(np.clip(output, 0, 255), dtype=np.uint8), "RGB")


def recover_grass_texture_after_purity_filter(
    image: Image.Image,
    *,
    strength: float,
) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    saturation = np.maximum.reduce([red, green, blue]) - np.minimum.reduce([red, green, blue])
    grass = detect_grass_surface_pixels(pixels)
    if not np.any(grass):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    broad = (
        np.sin((xx * 0.17 + yy * 0.11) / 7.0)
        + np.cos((xx * 0.09 - yy * 0.19) / 9.0)
    ) * 0.5
    micro = (((xx * 37 + yy * 57 + (xx // 2) * 19 + (yy // 3) * 23) % 113) / 112.0 - 0.5)
    palette_tick = (((xx * 71 - yy * 43 + (xx // 5) * 31 + (yy // 7) * 17) % 127) / 126.0 - 0.5)
    blade = grass & ((((xx * 13 + yy * 29) % 97) < 9) | (((xx // 3 + yy * 7) % 89) < 5))
    soft_leaf = grass & ((((xx * 31 - yy * 17) % 157) < 7) | (((xx * 5 + yy * 11) % 131) < 5))
    warm_fleck = grass & (((xx * 97 + yy * 53 + (xx // 4) * 11) % 211) < 5)
    cool_fleck = grass & (((xx * 83 - yy * 61 + (yy // 5) * 19) % 233) < 5)

    target = pixels.copy()
    target[:, :, 0] += broad * 7.0 + micro * 22.0 + palette_tick * 9.0
    target[:, :, 1] += broad * 10.0 + micro * 28.0 + palette_tick * 6.0
    target[:, :, 2] += broad * 5.0 + micro * 14.0 - palette_tick * 5.0

    if np.any(blade):
        target[blade, 0] = np.clip(target[blade, 0] * 0.90 + 5.0, 32.0, 140.0)
        target[blade, 1] = np.clip(target[blade, 1] * 0.96 + 10.0, 82.0, 184.0)
        target[blade, 2] = np.clip(target[blade, 2] * 0.92 + 8.0, 28.0, 112.0)
    if np.any(soft_leaf):
        target[soft_leaf, 0] = np.clip(target[soft_leaf, 0] + 8.0, 32.0, 146.0)
        target[soft_leaf, 1] = np.clip(target[soft_leaf, 1] + 13.0, 86.0, 190.0)
        target[soft_leaf, 2] = np.clip(target[soft_leaf, 2] + 7.0, 30.0, 116.0)
    if np.any(warm_fleck):
        target[warm_fleck, 0] = np.clip(target[warm_fleck, 0] + 18.0, 38.0, 150.0)
        target[warm_fleck, 1] = np.clip(target[warm_fleck, 1] + 12.0, 88.0, 192.0)
        target[warm_fleck, 2] = np.clip(target[warm_fleck, 2] + 8.0, 28.0, 118.0)
    if np.any(cool_fleck):
        target[cool_fleck, 0] = np.clip(target[cool_fleck, 0] - 4.0, 26.0, 138.0)
        target[cool_fleck, 1] = np.clip(target[cool_fleck, 1] + 9.0, 86.0, 190.0)
        target[cool_fleck, 2] = np.clip(target[cool_fleck, 2] + 18.0, 34.0, 124.0)

    dark_like = grass & (luma < 78.0) & (saturation > 45.0)
    if np.any(dark_like):
        target[dark_like, 0] = np.clip(target[dark_like, 0] + 9.0, 36.0, 146.0)
        target[dark_like, 1] = np.clip(target[dark_like, 1] + 13.0, 88.0, 190.0)
        target[dark_like, 2] = np.maximum(target[dark_like, 2], np.minimum(target[dark_like, 0] * 0.42, 66.0))

    target[:, :, 2] = np.maximum(target[:, :, 2], np.minimum(target[:, :, 0] * 0.22 + 18.0, 74.0))
    target[:, :, 0] = np.clip(target[:, :, 0], 26.0, 152.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 76.0, 198.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 20.0, 128.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 1.08)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.04)

    pixels[grass] = pixels[grass] * (1.0 - strength) + target[grass] * strength
    output = Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")
    output = output.filter(ImageFilter.UnsharpMask(radius=0.22, percent=148, threshold=1))
    return output
