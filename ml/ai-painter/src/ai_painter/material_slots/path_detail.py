"""Road grain, contrast and world-composite finishing."""
from __future__ import annotations

from PIL import Image, ImageFilter
import numpy as np

from .surface_filters import luma


def restore_path_dust_highlights(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    mask = (luma > 142.0) & (red > blue * 1.45) & (green > blue * 1.35)
    if not np.any(mask):
        return image.convert("RGB")
    target = pixels.copy()
    target[:, :, 0] = np.minimum(np.maximum(target[:, :, 0], 148.0), 164.0)
    target[:, :, 1] = np.minimum(np.maximum(target[:, :, 1], 110.0), 128.0)
    target[:, :, 2] = np.minimum(np.maximum(target[:, :, 2], 62.0), 78.0)
    pixels[mask] = pixels[mask] * 0.22 + target[mask] * 0.78
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def degrid_formal_path_surface(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    path = (
        (red > 95.0)
        & (green > 75.0)
        & (blue < 85.0)
        & (red > blue * 1.35)
        & (green > blue * 1.15)
    )
    if not np.any(path):
        return image.convert("RGB")

    smooth = np.asarray(image.convert("RGB").filter(ImageFilter.GaussianBlur(radius=0.52)), dtype=np.float32)
    pixels[path] = pixels[path] * (1.0 - strength) + smooth[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_formal_path_natural_grain(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 95.0)
        & (green > 75.0)
        & (blue < 85.0)
        & (red > blue * 1.35)
        & (green > blue * 1.15)
        & (luma > 58.0)
        & (luma < 188.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx.astype(np.int64) * 73856093)
        ^ (yy.astype(np.int64) * 19349663)
        ^ ((xx.astype(np.int64) - yy.astype(np.int64)) * 83492791))
        & 0x7FFFFFFF
    )
    fine = (seed % 257).astype(np.float32) / 256.0 - 0.5
    red_bins = (seed % 13).astype(np.float32)
    green_bins = ((seed // 13) % 11).astype(np.float32)
    blue_bins = ((seed // 31) % 8).astype(np.float32)
    pebble = path & (((seed % 127) < 8) | (((xx * 5 + yy * 7) % 97) < 4))
    target = pixels.copy()
    target[:, :, 0] = np.clip(100.0 + red_bins * 9.0 + fine * 28.0, 96.0, 222.0)
    target[:, :, 1] = np.clip(76.0 + green_bins * 8.0 + fine * 18.0, 76.0, 166.0)
    target[:, :, 2] = np.clip(12.0 + blue_bins * 7.0 + fine * 6.0, 12.0, 74.0)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    desired_luma = 114.0 + (((seed // 97) % 7).astype(np.float32) - 3.0) * 1.8
    scale = desired_luma / np.maximum(target_luma, 1.0)
    target[:, :, 0] = np.clip(target[:, :, 0] * scale, 96.0, 222.0)
    target[:, :, 1] = np.clip(target[:, :, 1] * scale, 76.0, 166.0)
    target[:, :, 2] = np.clip(target[:, :, 2] * scale, 12.0, 74.0)
    if np.any(pebble):
        target[pebble, 0] = np.clip(target[pebble, 0] * 0.82, 90.0, 168.0)
        target[pebble, 1] = np.clip(target[pebble, 1] * 0.84, 72.0, 132.0)
        target[pebble, 2] = np.clip(target[pebble, 2] * 0.72, 12.0, 58.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.44)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.22)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_path_broad_material_luma_contrast(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 84.0)
        & (green > 62.0)
        & (blue < 98.0)
        & (red > blue * 1.20)
        & (green > blue * 1.03)
        & (luma > 48.0)
        & (luma < 196.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx // 34).astype(np.int64) * 1597334677)
        ^ ((yy // 30).astype(np.int64) * 3812015801)
        ^ (((xx + yy) // 42).astype(np.int64) * 73856093)
    ) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=14.0)
        ),
        dtype=np.float32,
    ) / 255.0
    field = field - float(field[path].mean())
    field_std = float(field[path].std())
    if field_std > 0.0001:
        field = field / field_std
    field = np.clip(field, -1.55, 1.55)

    shift = field * 21.0 * strength
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] + shift * 1.10, 86.0, 202.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + shift * 0.82, 68.0, 158.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + shift * 0.26, 14.0, 76.0)

    shadow = path & (field < -0.72)
    if np.any(shadow):
        target[shadow, 0] = np.clip(target[shadow, 0] * 0.88, 78.0, 164.0)
        target[shadow, 1] = np.clip(target[shadow, 1] * 0.88, 62.0, 132.0)
        target[shadow, 2] = np.clip(target[shadow, 2] * 0.82, 12.0, 58.0)

    highlight = path & (field > 0.78)
    if np.any(highlight):
        target[highlight, 0] = np.clip(target[highlight, 0] + 10.0, 102.0, 214.0)
        target[highlight, 1] = np.clip(target[highlight, 1] + 7.0, 78.0, 166.0)
        target[highlight, 2] = np.clip(target[highlight, 2] + 2.0, 16.0, 78.0)

    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.42)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.20)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def rebalance_path_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path_surface = (luma > 46.0) & (red > 48.0) & (green > 44.0)
    if not np.any(path_surface):
        return image.convert("RGB")

    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] * 0.76 + 74.0, 104.0, 174.0)
    target[:, :, 1] = np.clip(target[:, :, 1] * 0.64 + 58.0, 82.0, 138.0)
    target[:, :, 2] = np.clip(target[:, :, 2] * 0.46 + 40.0, 48.0, 88.0)
    pixels[path_surface] = pixels[path_surface] * (1.0 - strength) + target[path_surface] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def stabilize_path_surface_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    surface = luma > 18.0
    if not np.any(surface):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    normalized_luma = np.clip((luma - 54.0) / 118.0, 0.0, 1.0)
    grain = (
        (((xx * 13 + yy * 5) % 37) / 36.0 - 0.5) * 26.0
        + (((xx * 3 - yy * 17) % 53) / 52.0 - 0.5) * 16.0
    )
    target = pixels.copy()
    target[:, :, 0] = np.clip(108.0 + normalized_luma * 56.0 + grain * 0.70, 92.0, 174.0)
    target[:, :, 1] = np.clip(80.0 + normalized_luma * 42.0 + grain * 0.42, 68.0, 136.0)
    target[:, :, 2] = np.clip(44.0 + normalized_luma * 24.0 + grain * 0.18, 40.0, 84.0)
    pixels[surface] = pixels[surface] * (1.0 - strength) + target[surface] * strength

    dark_pollution = surface & (luma < 92.0) & (blue < 126.0)
    green_pollution = surface & (green > red * 0.96) & (green > blue * 0.96)
    pollution = dark_pollution | green_pollution
    if np.any(pollution):
        pixels[pollution] = target[pollution]
    pebble = surface & (
        ((xx * 17 + yy * 7) % 67 < 1)
        | ((xx * 5 - yy * 19) % 83 < 1)
    )
    if np.any(pebble):
        darker = pixels.copy()
        darker[:, :, 0] *= 0.78
        darker[:, :, 1] *= 0.74
        darker[:, :, 2] *= 0.68
        pixels[pebble] = pixels[pebble] * 0.46 + darker[pebble] * 0.54
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def recover_path_luma_variance_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    surface = (
        (red > 92.0)
        & (green > 68.0)
        & (blue < 92.0)
        & (red > blue * 1.28)
        & (green > blue * 1.08)
        & (luma > 72.0)
        & (luma < 174.0)
    )
    if not np.any(surface):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    broad = (
        (((xx * 7 + yy * 11) % 97) / 96.0 - 0.5) * 36.0
        + (((xx * 5 - yy * 13) % 131) / 130.0 - 0.5) * 22.0
    )
    highlight = surface & (((xx * 19 + yy * 5) % 149) < 5)
    wear = surface & (((xx * 3 - yy * 23) % 173) < 6)
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] + broad * 0.66, 104.0, 184.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + broad * 0.48, 78.0, 142.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + broad * 0.20, 38.0, 84.0)
    if np.any(highlight):
        target[highlight, 0] = np.clip(target[highlight, 0] + 18.0, 118.0, 188.0)
        target[highlight, 1] = np.clip(target[highlight, 1] + 13.0, 88.0, 148.0)
        target[highlight, 2] = np.clip(target[highlight, 2] + 4.0, 42.0, 86.0)
    if np.any(wear):
        target[wear, 0] = np.clip(target[wear, 0] - 14.0, 98.0, 168.0)
        target[wear, 1] = np.clip(target[wear, 1] - 10.0, 74.0, 132.0)
        target[wear, 2] = np.clip(target[wear, 2] - 5.0, 36.0, 76.0)
    pixels[surface] = pixels[surface] * (1.0 - strength) + target[surface] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def lift_path_material_variance_floor(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    surface = (
        (luma > 34.0)
        & (luma < 210.0)
        & (red > 62.0)
        & (green > 44.0)
        & (blue < 116.0)
        & (red > blue * 1.10)
        & (green > blue * 0.92)
    )
    if not np.any(surface):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    broad_seed = ((xx * 17 + yy * 29 + (xx // 19) * 31 + (yy // 23) * 13) % 257).astype(np.float32)
    broad_image = Image.fromarray(np.asarray(broad_seed / 256.0 * 255.0, dtype=np.uint8), "L")
    broad = np.asarray(broad_image.filter(ImageFilter.GaussianBlur(radius=5.2)), dtype=np.float32) / 255.0 - 0.5
    mid_seed = ((xx * 41 - yy * 23 + (xx // 5) * 7) % 223).astype(np.float32)
    mid_image = Image.fromarray(np.asarray(mid_seed / 222.0 * 255.0, dtype=np.uint8), "L")
    mid = np.asarray(mid_image.filter(ImageFilter.GaussianBlur(radius=1.5)), dtype=np.float32) / 255.0 - 0.5
    warm = (((xx * 11 + yy * 3) % 149) / 148.0 - 0.5).astype(np.float32)
    fine_hash = ((xx.astype(np.int64) * 1103515245) ^ (yy.astype(np.int64) * 12345)) % 251

    target = pixels.copy()
    target[:, :, 0] = 132.0 + broad * 72.0 + mid * 30.0 + warm * 14.0
    target[:, :, 1] = 96.0 + broad * 48.0 + mid * 21.0 + warm * 9.0
    target[:, :, 2] = 48.0 + broad * 18.0 + mid * 8.0 - warm * 4.0

    worn = surface & (fine_hash < 8)
    compact = surface & (fine_hash > 241)
    if np.any(worn):
        target[worn, 0] = np.clip(target[worn, 0] + 20.0, 118.0, 206.0)
        target[worn, 1] = np.clip(target[worn, 1] + 12.0, 86.0, 156.0)
        target[worn, 2] = np.clip(target[worn, 2] + 3.0, 34.0, 78.0)
    if np.any(compact):
        target[compact, 0] = np.clip(target[compact, 0] - 20.0, 92.0, 168.0)
        target[compact, 1] = np.clip(target[compact, 1] - 14.0, 68.0, 132.0)
        target[compact, 2] = np.clip(target[compact, 2] - 8.0, 28.0, 70.0)

    target[:, :, 0] = np.clip(target[:, :, 0], 94.0, 206.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 68.0, 156.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 28.0, 82.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.42)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.18)

    pixels[surface] = pixels[surface] * (1.0 - strength) + target[surface] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def repair_path_black_craters_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    crater = (luma < 78.0) & (red < 106.0) & (green < 96.0) & (blue < 76.0)
    if not np.any(crater):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    variation = (
        (((xx * 7 + yy * 5) % 73) / 72.0 - 0.5) * 18.0
        + (((xx * 13 - yy * 11) % 97) / 96.0 - 0.5) * 12.0
    )
    target = pixels.copy()
    target[:, :, 0] = np.clip(114.0 + variation * 0.42, 96.0, 146.0)
    target[:, :, 1] = np.clip(82.0 + variation * 0.32, 70.0, 112.0)
    target[:, :, 2] = np.clip(42.0 + variation * 0.16, 34.0, 66.0)
    pixels[crater] = pixels[crater] * (1.0 - strength) + target[crater] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def polish_path_runtime_surface_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 88.0)
        & (green > 62.0)
        & (blue < 92.0)
        & (red > blue * 1.22)
        & (green > blue * 1.02)
        & (luma > 62.0)
        & (luma < 176.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    broad = (
        (((xx * 5 + yy * 7) % 127) / 126.0 - 0.5) * 22.0
        + (((xx * 11 - yy * 3) % 181) / 180.0 - 0.5) * 16.0
    )
    target = pixels.copy()
    target[:, :, 0] = np.clip(126.0 + broad * 0.46, 108.0, 166.0)
    target[:, :, 1] = np.clip(92.0 + broad * 0.34, 76.0, 128.0)
    target[:, :, 2] = np.clip(50.0 + broad * 0.16, 38.0, 76.0)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength

    dark_hole = path & (luma < 84.0)
    if np.any(dark_hole):
        pixels[dark_hole] = pixels[dark_hole] * 0.14 + target[dark_hole] * 0.86

    tread = path & (
        ((xx * 19 + yy * 5) % 173 < 3)
        | ((xx * 7 - yy * 23) % 197 < 3)
    )
    if np.any(tread):
        worn = pixels.copy()
        worn[:, :, 0] = np.clip(worn[:, :, 0] * 0.92, 96.0, 168.0)
        worn[:, :, 1] = np.clip(worn[:, :, 1] * 0.90, 70.0, 132.0)
        worn[:, :, 2] = np.clip(worn[:, :, 2] * 0.86, 36.0, 78.0)
        pixels[tread] = pixels[tread] * 0.70 + worn[tread] * 0.30

    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reinforce_path_grain_edges(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    height, width = luma.shape
    yy, xx = np.indices((height, width))
    grain = (
        ((xx * 13 + yy * 7) % 29 == 0)
        | ((xx * 5 - yy * 11) % 37 == 0)
        | ((xx * 17 + yy * 3) % 43 == 0)
    )
    path_color = (red > blue * 1.18) & (green > blue * 1.04) & (red > 105.0) & (green > 82.0)
    mid_luma = (luma > 82.0) & (luma < 190.0)
    mask = grain & path_color & mid_luma
    if not np.any(mask):
        return image.convert("RGB")
    darker = pixels.copy()
    darker[:, :, 0] *= 0.82
    darker[:, :, 1] *= 0.78
    darker[:, :, 2] *= 0.72
    pixels[mask] = pixels[mask] * 0.54 + darker[mask] * 0.46
    pale_mask = (luma > 136.0) & (red > 142.0) & (green > 112.0) & (blue > 76.0)
    if np.any(pale_mask):
        soil = pixels.copy()
        soil[:, :, 0] = np.minimum(soil[:, :, 0], 154.0)
        soil[:, :, 1] = np.minimum(soil[:, :, 1], 116.0)
        soil[:, :, 2] = np.minimum(soil[:, :, 2], 70.0)
        pixels[pale_mask] = pixels[pale_mask] * 0.16 + soil[pale_mask] * 0.84
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def enrich_path_game_surface_detail(image: Image.Image, *, strength: float) -> Image.Image:
    source = image.convert("RGB")
    pixels = np.asarray(source, dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = luma > 8.0
    if not np.any(path):
        return source

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    broad_seed = ((xx * 23 + yy * 31 + (xx // 9) * 43 + (yy // 11) * 17) % 251).astype(np.float32)
    mid_seed = (((xx // 3) * 73856093 ^ ((yy // 3) * 19349663)) % 241).astype(np.float32)
    fine_seed = ((xx.astype(np.int64) * 1597334677) ^ (yy.astype(np.int64) * 3812015801)) % 257
    broad = np.asarray(
        Image.fromarray(np.asarray(broad_seed / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=3.2)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    mid = np.asarray(
        Image.fromarray(np.asarray(mid_seed / 240.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=0.95)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    fine = fine_seed.astype(np.float32) / 256.0 - 0.5
    fine_alt = (((xx * 41 + yy * 17) % 211) / 210.0 - 0.5).astype(np.float32)
    detail = broad * 108.0 + mid * 46.0 + fine * 12.0

    target = pixels.copy()
    target[:, :, 0] = np.clip(132.0 + detail * 0.92 + fine_alt * 10.0, 72.0, 218.0)
    target[:, :, 1] = np.clip(94.0 + detail * 0.66 + fine_alt * 7.0, 48.0, 172.0)
    target[:, :, 2] = np.clip(46.0 + detail * 0.30 - fine_alt * 4.0, 22.0, 96.0)

    pebble = path & ((fine_seed < 4) | (((xx * 7 - yy * 19) % 181) < 2))
    if np.any(pebble):
        target[pebble, 0] = np.clip(target[pebble, 0] * 0.68, 68.0, 132.0)
        target[pebble, 1] = np.clip(target[pebble, 1] * 0.66, 48.0, 104.0)
        target[pebble, 2] = np.clip(target[pebble, 2] * 0.62, 24.0, 66.0)

    dust = path & (fine_seed > 239) & (mid > 0.02)
    if np.any(dust):
        target[dust, 0] = np.clip(target[dust, 0] + 26.0, 118.0, 214.0)
        target[dust, 1] = np.clip(target[dust, 1] + 17.0, 86.0, 166.0)
        target[dust, 2] = np.clip(target[dust, 2] + 5.0, 36.0, 92.0)

    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")
