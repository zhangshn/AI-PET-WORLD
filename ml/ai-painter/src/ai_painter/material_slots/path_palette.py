"""Road palette, dust, gravel and color distribution."""
from __future__ import annotations

from PIL import Image, ImageFilter
import numpy as np

from .surface_filters import luma


def expand_path_palette_density(image: Image.Image, *, strength: float) -> Image.Image:
    source = image.convert("RGB")
    pixels = np.asarray(source, dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 88.0)
        & (green > 60.0)
        & (blue < 96.0)
        & (red > blue * 1.18)
        & (green > blue * 1.00)
        & (luma > 58.0)
        & (luma < 188.0)
    )
    # A path slot is clipped by the runtime corridor mask later, so the whole
    # material field must stay in a clean dirt-road range.
    path = path | (luma > 8.0)
    if not np.any(path):
        return source

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    broad_seed = ((xx * 31 + yy * 43 + (xx // 7) * 23) % 251).astype(np.float32)
    broad_image = Image.fromarray(np.asarray(broad_seed / 250.0 * 255.0, dtype=np.uint8), "L")
    broad = np.asarray(broad_image.filter(ImageFilter.GaussianBlur(radius=1.8)), dtype=np.float32) / 255.0 - 0.5
    warm_seed = ((xx * 11 - yy * 37 + (yy // 5) * 19) % 197).astype(np.float32)
    warm_image = Image.fromarray(np.asarray(warm_seed / 196.0 * 255.0, dtype=np.uint8), "L")
    warm = np.asarray(warm_image.filter(ImageFilter.GaussianBlur(radius=0.9)), dtype=np.float32) / 255.0 - 0.5
    gravel_seed = (
        (((xx // 4).astype(np.int64) * 73856093) ^ ((yy // 4).astype(np.int64) * 19349663))
        % 241
    ).astype(np.float32)
    gravel_image = Image.fromarray(np.asarray(gravel_seed / 240.0 * 255.0, dtype=np.uint8), "L")
    gravel_field = np.asarray(gravel_image.filter(ImageFilter.GaussianBlur(radius=0.7)), dtype=np.float32) / 255.0 - 0.5
    hash_seed = (
        ((xx.astype(np.int64) * 1597334677) ^ (yy.astype(np.int64) * 3812015801))
        % 257
    ).astype(np.float32)
    mineral = (
        (hash_seed / 256.0 - 0.5) * 28.0
        + (((xx * 5 - yy * 31) % 149) / 148.0 - 0.5) * 14.0
    )
    pebble = (hash_seed < 8) | ((((xx // 3) * 47 + (yy // 3) * 71) % 191) < 4)
    worn = (hash_seed > 242) | (((xx * 3 + yy * 19) % 197) < 3)
    compacted = path & (gravel_field < -0.22) & (hash_seed > 218)
    dry_dust = path & (gravel_field > 0.18) & (hash_seed < 78)
    pale_dust = path & (gravel_field > 0.24) & (hash_seed > 18) & (hash_seed < 62)

    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + mineral * 0.52 + broad * 58.0 + warm * 30.0 + gravel_field * 42.0
    target[:, :, 1] = target[:, :, 1] - mineral * 0.02 + broad * 44.0 + warm * 24.0 + gravel_field * 34.0
    target[:, :, 2] = target[:, :, 2] + mineral * 0.12 + broad * 20.0 - warm * 14.0 + gravel_field * 16.0
    target[:, :, 0] = np.clip(target[:, :, 0], 98.0, 230.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 78.0, 170.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 14.0, 78.0)
    if np.any(pebble & path):
        target[pebble & path, 0] = np.clip(target[pebble & path, 0] - 10.0, 82.0, 174.0)
        target[pebble & path, 1] = np.clip(target[pebble & path, 1] - 5.0, 58.0, 138.0)
        target[pebble & path, 2] = np.clip(target[pebble & path, 2] + 2.0, 24.0, 84.0)
    if np.any(worn & path):
        target[worn & path, 0] = np.clip(target[worn & path, 0] + 12.0, 106.0, 204.0)
        target[worn & path, 1] = np.clip(target[worn & path, 1] + 5.0, 76.0, 164.0)
        target[worn & path, 2] = np.clip(target[worn & path, 2] - 3.0, 26.0, 82.0)
    if np.any(compacted):
        target[compacted, 0] = np.clip(target[compacted, 0] * 0.82, 86.0, 174.0)
        target[compacted, 1] = np.clip(target[compacted, 1] * 0.84, 62.0, 142.0)
        target[compacted, 2] = np.clip(target[compacted, 2] * 0.72, 18.0, 66.0)
    if np.any(dry_dust):
        target[dry_dust, 0] = np.clip(target[dry_dust, 0] + 22.0, 116.0, 226.0)
        target[dry_dust, 1] = np.clip(target[dry_dust, 1] + 12.0, 88.0, 170.0)
        target[dry_dust, 2] = np.clip(target[dry_dust, 2] + 2.0, 22.0, 78.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], 100.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], 78.0)
    target[:, :, 2] = np.minimum(target[:, :, 2], 78.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.44)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.24)
    if np.any(pale_dust):
        dust = target.copy()
        dust[:, :, 0] = np.clip(dust[:, :, 0] * 0.46 + 82.0, 118.0, 186.0)
        dust[:, :, 1] = np.clip(dust[:, :, 1] * 0.40 + 66.0, 92.0, 148.0)
        dust[:, :, 2] = np.clip(dust[:, :, 2] * 0.24 + 40.0, 42.0, 82.0)
        target[pale_dust] = target[pale_dust] * 0.36 + dust[pale_dust] * 0.64
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def boost_formal_path_palette_density(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 92.0)
        & (green > 70.0)
        & (blue < 90.0)
        & (red > blue * 1.28)
        & (green > blue * 1.08)
        & (luma > 58.0)
        & (luma < 186.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    broad_seed = ((xx * 29 + yy * 37 + (xx // 13) * 41 + (yy // 17) * 23) % 251).astype(np.float32)
    mid_seed = ((xx * 47 - yy * 19 + (xx // 5) * 31) % 239).astype(np.float32)
    broad = np.asarray(
        Image.fromarray(np.asarray(broad_seed / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=4.8)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    mid = np.asarray(
        Image.fromarray(np.asarray(mid_seed / 238.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=1.9)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    fine = (((xx // 3) * 73856093 ^ ((yy // 3) * 19349663)) % 257).astype(np.float32) / 256.0 - 0.5
    target = pixels.copy()
    undulation = (
        np.sin((xx.astype(np.float32) * 0.74 + yy.astype(np.float32) * 0.21) / 23.0)
        + np.cos((xx.astype(np.float32) * 0.18 - yy.astype(np.float32) * 0.62) / 19.0)
    ) * 0.5
    target[:, :, 0] = target[:, :, 0] + broad * 96.0 + mid * 58.0 + fine * 10.0 + undulation * 24.0
    target[:, :, 1] = target[:, :, 1] + broad * 68.0 + mid * 42.0 + fine * 7.0 + undulation * 18.0
    target[:, :, 2] = target[:, :, 2] + broad * 34.0 + mid * 24.0 + fine * 4.0 + undulation * 10.0
    compact = path & (((xx // 9 + yy // 7) % 11) == 0)
    dust = path & (((xx // 11 - yy // 13) % 13) == 0)
    if np.any(compact):
        target[compact, 0] -= 24.0
        target[compact, 1] -= 17.0
        target[compact, 2] -= 8.0
    if np.any(dust):
        target[dust, 0] += 26.0
        target[dust, 1] += 16.0
        target[dust, 2] += 4.0

    target[:, :, 0] = np.clip(target[:, :, 0], 88.0, 238.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 68.0, 194.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 8.0, 88.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.42)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.20)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def nudge_path_quantized_palette_bins(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 88.0)
        & (green > 58.0)
        & (blue < 94.0)
        & (red > blue * 1.22)
        & (green > blue * 1.02)
        & (luma > 54.0)
        & (luma < 194.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed_a = ((xx.astype(np.int64) * 1597334677) ^ (yy.astype(np.int64) * 3812015801)) % 257
    seed_b = ((xx.astype(np.int64) * 83492791) ^ (yy.astype(np.int64) * 297657976)) % 251
    seed_c = ((xx.astype(np.int64) * 1103515245) ^ (yy.astype(np.int64) * 12345)) % 241
    field_a = np.asarray(
        Image.fromarray(np.asarray(seed_a.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=0.95)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_b = np.asarray(
        Image.fromarray(np.asarray(seed_b.astype(np.float32) / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=1.10)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_c = np.asarray(
        Image.fromarray(np.asarray(seed_c.astype(np.float32) / 240.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=0.85)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    grain_a = seed_a.astype(np.float32) / 256.0 - 0.5
    grain_b = seed_b.astype(np.float32) / 250.0 - 0.5
    grain_c = seed_c.astype(np.float32) / 240.0 - 0.5
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] + (hash_a.astype(np.float32) / 256.0 - 0.5) * 24.0, 88.0, 226.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + (hash_b.astype(np.float32) / 250.0 - 0.5) * 20.0, 64.0, 178.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + (hash_c.astype(np.float32) / 240.0 - 0.5) * 12.0, 8.0, 86.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.44)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.22)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_path_smooth_palette_sweep(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 88.0)
        & (green > 58.0)
        & (blue < 94.0)
        & (red > blue * 1.22)
        & (green > blue * 1.02)
        & (luma > 54.0)
        & (luma < 194.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    sweep = (
        np.sin((xx * 0.74 + yy * 0.18) / 47.0)
        + np.cos((xx * 0.22 - yy * 0.63) / 53.0)
        + np.sin((xx + yy) / 89.0)
    ) / 3.0
    stone = (np.sin(xx / 29.0) + np.cos(yy / 31.0)) * 0.5
    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + sweep * 86.0 + stone * 34.0
    target[:, :, 1] = target[:, :, 1] + sweep * 62.0 + stone * 24.0
    target[:, :, 2] = target[:, :, 2] + sweep * 28.0 + stone * 10.0
    target[:, :, 0] = np.clip(target[:, :, 0], 88.0, 238.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 68.0, 196.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 8.0, 86.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.44)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.20)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def blend_path_formal_dust_patches(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 88.0)
        & (green > 58.0)
        & (blue < 94.0)
        & (red > blue * 1.22)
        & (green > blue * 1.02)
        & (luma > 54.0)
        & (luma < 194.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed = (((xx // 18).astype(np.int64) * 1597334677) ^ ((yy // 18).astype(np.int64) * 3812015801)) % 257
    field = Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L")
    field_values = np.asarray(field.filter(ImageFilter.GaussianBlur(radius=8.0)), dtype=np.float32) / 255.0
    dust = path & (field_values > 0.54)
    if not np.any(dust):
        return image.convert("RGB")

    soft = np.clip((field_values - 0.54) / 0.32, 0.0, 1.0) * strength
    target = pixels.copy()
    target[:, :, 0] = np.clip(148.0 + (field_values - 0.5) * 34.0, 108.0, 194.0)
    target[:, :, 1] = np.clip(112.0 + (field_values - 0.5) * 26.0, 82.0, 152.0)
    target[:, :, 2] = np.clip(88.0 + (field_values - 0.5) * 14.0, 70.0, 104.0)
    local = soft[dust, None]
    pixels[dust] = pixels[dust] * (1.0 - local) + target[dust] * local
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def repair_path_formal_black_craters(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    crater = (luma < 72.0) & (red < 98.0) & (green < 94.0) & (blue < 84.0)
    if not np.any(crater):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    sweep = (
        np.sin((xx * 0.33 + yy * 0.17) / 23.0)
        + np.cos((xx * 0.21 - yy * 0.39) / 29.0)
    ) * 0.5
    target = pixels.copy()
    target[:, :, 0] = np.clip(126.0 + sweep * 28.0, 104.0, 172.0)
    target[:, :, 1] = np.clip(94.0 + sweep * 18.0, 78.0, 132.0)
    target[:, :, 2] = np.clip(46.0 + sweep * 9.0, 34.0, 68.0)
    local = np.full(np.count_nonzero(crater), strength, dtype=np.float32)[:, None]
    pixels[crater] = pixels[crater] * (1.0 - local) + target[crater] * local
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_path_formal_micro_palette_detail(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 92.0)
        & (green > 70.0)
        & (blue < 92.0)
        & (red > blue * 1.24)
        & (green > blue * 1.08)
        & (luma > 62.0)
        & (luma < 188.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed_a = ((xx.astype(np.int64) * 1597334677) ^ (yy.astype(np.int64) * 3812015801)) % 257
    seed_b = ((xx.astype(np.int64) * 83492791) ^ (yy.astype(np.int64) * 297657976)) % 251
    seed_c = ((xx.astype(np.int64) * 1103515245) ^ (yy.astype(np.int64) * 12345)) % 241
    field_a = np.asarray(
        Image.fromarray(np.asarray(seed_a.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=0.95)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_b = np.asarray(
        Image.fromarray(np.asarray(seed_b.astype(np.float32) / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=1.10)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_c = np.asarray(
        Image.fromarray(np.asarray(seed_c.astype(np.float32) / 240.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=0.85)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    grain_a = seed_a.astype(np.float32) / 256.0 - 0.5
    grain_b = seed_b.astype(np.float32) / 250.0 - 0.5
    grain_c = seed_c.astype(np.float32) / 240.0 - 0.5
    broad = (
        np.sin((xx.astype(np.float32) * 0.23 + yy.astype(np.float32) * 0.19) / 17.0)
        + np.cos((xx.astype(np.float32) * 0.11 - yy.astype(np.float32) * 0.31) / 21.0)
    ) * 0.5
    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + field_a * 64.0 + field_b * 18.0 + grain_a * 24.0 + broad * 14.0
    target[:, :, 1] = target[:, :, 1] + field_b * 50.0 + field_c * 14.0 + grain_b * 20.0 + broad * 10.0
    target[:, :, 2] = target[:, :, 2] + field_c * 30.0 + field_a * 8.0 + grain_c * 12.0 + broad * 5.0
    target[:, :, 0] = np.clip(target[:, :, 0], 98.0, 238.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 76.0, 188.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 8.0, 82.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.42)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.18)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def expand_path_formal_smooth_palette_bins(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 92.0)
        & (green > 70.0)
        & (blue < 92.0)
        & (red > blue * 1.24)
        & (green > blue * 1.08)
        & (luma > 58.0)
        & (luma < 190.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    sweep_a = (
        np.sin((xx * 0.55 + yy * 0.21) / 23.0)
        + np.cos((xx * 0.17 - yy * 0.47) / 31.0)
    ) * 0.5
    sweep_b = (
        np.cos((xx * 0.37 + yy * 0.33) / 29.0)
        + np.sin((xx * 0.25 - yy * 0.19) / 19.0)
    ) * 0.5
    gravel = (
        np.sin((xx * 1.3 + yy * 0.7) / 9.0)
        + np.cos((xx * 0.6 - yy * 1.1) / 11.0)
    ) * 0.5

    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + sweep_a * 54.0 + sweep_b * 30.0 + gravel * 10.0
    target[:, :, 1] = target[:, :, 1] + sweep_b * 46.0 + sweep_a * 16.0 + gravel * 8.0
    target[:, :, 2] = target[:, :, 2] + sweep_a * 16.0 - sweep_b * 8.0 + gravel * 5.0
    target[:, :, 0] = np.clip(target[:, :, 0], 98.0, 238.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 76.0, 188.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 8.0, 82.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.44)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.18)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def inject_path_formal_pebble_palette_grains(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 92.0)
        & (green > 70.0)
        & (blue < 92.0)
        & (red > blue * 1.24)
        & (green > blue * 1.08)
        & (luma > 58.0)
        & (luma < 190.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    hash_base = (
        ((xx.astype(np.int64) // 3) * 1597334677)
        ^ ((yy.astype(np.int64) // 3) * 3812015801)
        ^ ((xx.astype(np.int64) // 9) * 83492791)
        ^ ((yy.astype(np.int64) // 9) * 297657976)
    ) & 0x7FFFFFFF
    pebble = path & ((hash_base % 541) < 68)
    if not np.any(pebble):
        return image.convert("RGB")

    rb = (hash_base % 16).astype(np.float32)
    gb = ((hash_base // 13) % 13).astype(np.float32)
    bb = ((hash_base // 83) % 8).astype(np.float32)
    target = pixels.copy()
    target[:, :, 0] = 100.0 + rb * 8.0
    target[:, :, 1] = 78.0 + gb * 7.0
    target[:, :, 2] = 8.0 + bb * 7.0
    target[:, :, 0] = np.clip(target[:, :, 0], 100.0, 226.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 78.0, 166.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 8.0, 62.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.58)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.34)
    local = np.full(np.count_nonzero(pebble), strength, dtype=np.float32)[:, None]
    pixels[pebble] = pixels[pebble] * (1.0 - local) + target[pebble] * local
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def spread_path_formal_palette_fields(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 92.0)
        & (green > 70.0)
        & (blue < 92.0)
        & (red > blue * 1.24)
        & (green > blue * 1.08)
        & (luma > 58.0)
        & (luma < 190.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width))
    seed_a = (((xx // 11).astype(np.int64) * 1597334677) ^ ((yy // 11).astype(np.int64) * 3812015801)) % 257
    seed_b = (((xx // 7).astype(np.int64) * 83492791) ^ ((yy // 13).astype(np.int64) * 297657976)) % 251
    seed_c = (((xx // 5).astype(np.int64) * 1103515245) ^ ((yy // 17).astype(np.int64) * 12345)) % 241
    field_a = np.asarray(
        Image.fromarray(np.asarray(seed_a.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=6.5)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_b = np.asarray(
        Image.fromarray(np.asarray(seed_b.astype(np.float32) / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=4.2)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_c = np.asarray(
        Image.fromarray(np.asarray(seed_c.astype(np.float32) / 240.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=3.2)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    sweep = (
        np.sin((xx.astype(np.float32) * 0.37 + yy.astype(np.float32) * 0.23) / 31.0)
        + np.cos((xx.astype(np.float32) * 0.18 - yy.astype(np.float32) * 0.41) / 47.0)
    ) * 0.5

    target = pixels.copy()
    target[:, :, 0] = 146.0 + field_a * 86.0 + field_b * 38.0 + sweep * 18.0
    target[:, :, 1] = 106.0 + field_b * 58.0 + field_c * 28.0 + sweep * 12.0
    target[:, :, 2] = 42.0 + field_c * 42.0 + field_a * 14.0 - sweep * 6.0
    light = field_a * 42.0 + field_b * 24.0 + sweep * 14.0
    target[:, :, 0] += light * 0.86
    target[:, :, 1] += light * 0.64
    target[:, :, 2] += light * 0.28
    target[:, :, 0] = np.clip(target[:, :, 0], 96.0, 232.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 76.0, 174.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 8.0, 82.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.45)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.20)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = path & (target_luma > 178.0)
    if np.any(too_bright):
        scale = 178.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 0] = np.maximum(target[too_bright, 0], target[too_bright, 2] * 1.45)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.20)

    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def diversify_formal_path_palette(image: Image.Image, *, strength: float) -> Image.Image:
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
    xi = xx.astype(np.int64)
    yi = yy.astype(np.int64)
    hash_a = (
        (xi * 1597334677)
        ^ (yi * 3812015801)
        ^ ((xi + yi * 3) * 83492791)
        ^ ((xi * 5 - yi) * 297657976)
    ) & 0x7FFFFFFF
    hash_b = ((xi * 1103515245) ^ (yi * 12345) ^ (hash_a // 17)) & 0x7FFFFFFF
    field_a = np.asarray(
        Image.fromarray(np.asarray((hash_a % 257).astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=0.55)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    field_b = np.asarray(
        Image.fromarray(np.asarray((hash_b % 251).astype(np.float32) / 250.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=1.15)
        ),
        dtype=np.float32,
    ) / 255.0 - 0.5
    sweep = (
        np.sin((xx.astype(np.float32) * 0.41 + yy.astype(np.float32) * 0.17) / 19.0)
        + np.cos((xx.astype(np.float32) * 0.13 - yy.astype(np.float32) * 0.37) / 23.0)
    ) * 0.5
    fine = ((hash_b % 257).astype(np.float32) / 256.0 - 0.5)
    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] + field_a * 58.0 + field_b * 34.0 + sweep * 20.0 + fine * 18.0
    target[:, :, 1] = target[:, :, 1] + field_b * 42.0 + field_a * 22.0 + sweep * 14.0 + fine * 11.0
    target[:, :, 2] = target[:, :, 2] + field_a * 16.0 - field_b * 8.0 - sweep * 4.0 + fine * 5.0
    target[:, :, 0] = np.clip(target[:, :, 0], 98.0, 222.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 78.0, 166.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 12.0, 74.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.46)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.22)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_bright = path & (target_luma > 178.0)
    if np.any(too_bright):
        scale = 178.0 / np.maximum(target_luma, 1.0)
        target[too_bright, 0] *= scale[too_bright]
        target[too_bright, 1] *= scale[too_bright]
        target[too_bright, 2] *= scale[too_bright]
        target[too_bright, 0] = np.maximum(target[too_bright, 0], target[too_bright, 2] * 1.46)
        target[too_bright, 1] = np.maximum(target[too_bright, 1], target[too_bright, 2] * 1.22)

    local_field = np.clip(field_b + 0.5, 0.0, 1.0)
    local_strength = np.clip(strength * (0.72 + local_field * 0.42), 0.0, 0.68)
    pixels[path] = pixels[path] * (1.0 - local_strength[path, None]) + target[path] * local_strength[path, None]
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def expand_formal_path_chroma_quantized_bins(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 95.0)
        & (green > 75.0)
        & (blue < 85.0)
        & (red > blue * 1.35)
        & (green > blue * 1.15)
        & (luma_values > 58.0)
        & (luma_values < 188.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma_values.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx.astype(np.int64) * 2654435761)
        ^ (yy.astype(np.int64) * 2246822519)
        ^ ((xx.astype(np.int64) + yy.astype(np.int64)) * 3266489917))
        & 0x7FFFFFFF
    )

    red_bin = 6 + (seed % 9).astype(np.float32)
    green_bin = 5 + ((seed // 11) % 8).astype(np.float32)
    blue_bin = 2 + ((seed // 37) % 4).astype(np.float32)

    target = pixels.copy()
    target[:, :, 0] = red_bin * 16.0 + 8.0 + ((seed // 101) % 7).astype(np.float32)
    target[:, :, 1] = green_bin * 16.0 + 4.0 + ((seed // 131) % 7).astype(np.float32)
    target[:, :, 2] = blue_bin * 16.0 + 6.0 + ((seed // 173) % 5).astype(np.float32)

    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.28)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.12)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 1] * 1.01)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    luma_delta = luma_values - target_luma
    target[:, :, 0] = np.clip(target[:, :, 0] + luma_delta * 0.58, 92.0, 218.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + luma_delta * 0.54, 76.0, 190.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + luma_delta * 0.24, 26.0, 84.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.28)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.12)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 1] * 1.01)

    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def normalize_formal_path_to_earth_tone(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 90.0)
        & (green > 68.0)
        & (blue < 96.0)
        & (red > blue * 1.20)
        & (green > blue * 1.06)
        & (luma_values > 54.0)
        & (luma_values < 196.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma_values.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx // 14).astype(np.int64) * 1597334677)
        ^ ((yy // 16).astype(np.int64) * 3812015801)
        ^ (((xx + yy) // 31).astype(np.int64) * 73856093)
    ) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=5.5)
        ),
        dtype=np.float32,
    ) / 255.0
    fine = (
        (((xx * 17 + yy * 11) % 53).astype(np.float32) / 52.0 - 0.5)
        + (((xx * 5 - yy * 19) % 47).astype(np.float32) / 46.0 - 0.5)
    ) * 0.5
    target = pixels.copy()
    target[:, :, 0] = np.clip(118.0 + field * 34.0 + fine * 18.0, 96.0, 174.0)
    target[:, :, 1] = np.clip(94.0 + field * 26.0 + fine * 12.0, 76.0, 142.0)
    target[:, :, 2] = np.clip(48.0 + field * 18.0 + fine * 8.0, 30.0, 84.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.42)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.20)

    dark_patch = path & (luma_values < 82.0)
    if np.any(dark_patch):
        target[dark_patch, 0] = np.clip(target[dark_patch, 0] + 18.0, 108.0, 178.0)
        target[dark_patch, 1] = np.clip(target[dark_patch, 1] + 15.0, 86.0, 146.0)
        target[dark_patch, 2] = np.clip(target[dark_patch, 2] + 6.0, 36.0, 88.0)

    hot_orange = path & (red > green * 1.34)
    if np.any(hot_orange):
        target[hot_orange, 0] = np.clip(target[hot_orange, 0] * 0.88, 96.0, 160.0)
        target[hot_orange, 1] = np.clip(target[hot_orange, 1] * 1.05, 82.0, 148.0)
        target[hot_orange, 2] = np.clip(target[hot_orange, 2] * 1.10, 36.0, 88.0)

    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")
