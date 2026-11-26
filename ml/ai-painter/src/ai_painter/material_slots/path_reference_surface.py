"""Road surface reconstruction from references and masks."""
from __future__ import annotations

from PIL import Image, ImageEnhance, ImageFilter
import numpy as np

from .path_palette import expand_path_palette_density
from .surface_filters import luma, soften_grid_artifacts


def blend_reference_path_surface_from_baseline(
    image: Image.Image, reference_image: Image.Image, *, strength: float
) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 86.0)
        & (green > 62.0)
        & (blue < 104.0)
        & (red > blue * 1.16)
        & (green > blue * 1.02)
        & (luma_values > 48.0)
        & (luma_values < 202.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    ref = np.asarray(reference_image.convert("RGB"), dtype=np.float32)
    rr = ref[:, :, 0]
    rg = ref[:, :, 1]
    rb = ref[:, :, 2]
    ref_luma = rr * 0.299 + rg * 0.587 + rb * 0.114
    road_ref = (
        (rr > 86.0)
        & (rg > 58.0)
        & (rb < 92.0)
        & (rr > rg * 1.04)
        & (rg > rb * 1.28)
        & (ref_luma > 62.0)
        & (ref_luma < 184.0)
    )
    road_pixels = ref[road_ref]
    if road_pixels.size == 0:
        return image.convert("RGB")

    height, width = luma_values.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx.astype(np.int64) * 1103515245)
        ^ (yy.astype(np.int64) * 12345)
        ^ ((xx.astype(np.int64) + yy.astype(np.int64)) * 2654435761))
        & 0x7FFFFFFF
    )
    choice = seed % int(road_pixels.shape[0])
    sampled = road_pixels[choice]
    grain = (
        (((xx * 17 + yy * 7) % 41).astype(np.float32) / 40.0 - 0.5)
        + (((xx * 3 - yy * 13) % 37).astype(np.float32) / 36.0 - 0.5)
    ) * 0.5
    target = sampled.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] + grain * 18.0, 92.0, 178.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + grain * 12.0, 68.0, 150.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + grain * 7.0, 24.0, 88.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.34)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.16)
    local = np.clip(strength + grain * 0.10, 0.0, 1.0)
    pixels[path] = pixels[path] * (1.0 - local[path, None]) + target[path] * local[path, None]
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def add_formal_path_earth_grain(image: Image.Image, *, strength: float) -> Image.Image:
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
        ((xx.astype(np.int64) * 1103515245)
        ^ (yy.astype(np.int64) * 12345)
        ^ ((xx.astype(np.int64) - yy.astype(np.int64)) * 2654435761))
        & 0x7FFFFFFF
    )
    small = (seed % 257).astype(np.float32) / 256.0 - 0.5
    pebble = path & (((seed % 149) < 10) | (((xx * 7 + yy * 11) % 113) < 5))
    target = pixels.copy()
    red_step = ((seed % 11).astype(np.float32) - 5.0) * 3.2
    green_step = (((seed // 11) % 9).astype(np.float32) - 4.0) * 2.9
    blue_step = (((seed // 37) % 7).astype(np.float32) - 3.0) * 2.4
    target[:, :, 0] = np.clip(target[:, :, 0] + red_step + small * 18.0, 96.0, 178.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + green_step + small * 13.0, 74.0, 148.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + blue_step + small * 8.0, 28.0, 88.0)
    if np.any(pebble):
        target[pebble, 0] = np.clip(target[pebble, 0] * 0.86, 88.0, 154.0)
        target[pebble, 1] = np.clip(target[pebble, 1] * 0.88, 68.0, 128.0)
        target[pebble, 2] = np.clip(target[pebble, 2] * 0.82, 24.0, 72.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.38)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.18)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def blend_formal_path_packed_soil_breakup(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 86.0)
        & (green > 66.0)
        & (blue < 98.0)
        & (red > blue * 1.12)
        & (green > blue * 1.02)
        & (luma_values > 58.0)
        & (luma_values < 202.0)
    )
    if not np.any(path):
        return image.convert("RGB")

    height, width = luma_values.shape
    yy, xx = np.indices((height, width))
    seed = (
        ((xx // 11).astype(np.int64) * 1597334677)
        ^ ((yy // 13).astype(np.int64) * 3812015801)
        ^ (((xx * 5 + yy * 3) // 29).astype(np.int64) * 73856093)
    ) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=3.4)
        ),
        dtype=np.float32,
    ) / 255.0
    worn = path & (field > 0.18)
    if not np.any(worn):
        return image.convert("RGB")

    xf = xx.astype(np.float32)
    yf = yy.astype(np.float32)
    grain = (
        np.sin((xf * 0.23 + yf * 0.41) / 9.0)
        + np.cos((xf * 0.37 - yf * 0.17) / 13.0)
        + np.sin((xf * 0.11 + yf * 0.19) / 5.0)
    ) / 3.0
    local = np.power(np.clip((field - 0.18) / 0.66, 0.0, 1.0), 0.72) * strength
    target = pixels.copy()
    target[:, :, 0] = np.clip(82.0 + field * 30.0 + grain * 14.0, 76.0, 132.0)
    target[:, :, 1] = np.clip(80.0 + field * 28.0 + grain * 13.0, 72.0, 128.0)
    target[:, :, 2] = np.clip(62.0 + field * 20.0 + grain * 10.0, 48.0, 96.0)
    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    too_dark = worn & (target_luma < 86.0)
    if np.any(too_dark):
        lift = 86.0 / np.maximum(target_luma, 1.0)
        target[too_dark, 0] *= lift[too_dark]
        target[too_dark, 1] *= lift[too_dark]
        target[too_dark, 2] *= lift[too_dark]
    pixels[worn] = pixels[worn] * (1.0 - local[worn, None]) + target[worn] * local[worn, None]
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def repair_formal_path_black_crater_pixels_only(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.299 + green * 0.587 + blue * 0.114
    crater = (luma_values < 58.0) & (red < 82.0) & (green < 78.0) & (blue < 70.0)
    if not np.any(crater):
        return image.convert("RGB")

    height, width = luma_values.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    grain = (
        np.sin((xx * 0.37 + yy * 0.13) / 11.0)
        + np.cos((xx * 0.19 - yy * 0.41) / 17.0)
    ) * 0.5
    target = pixels.copy()
    target[:, :, 0] = np.clip(88.0 + grain * 8.0, 82.0, 102.0)
    target[:, :, 1] = np.clip(62.0 + grain * 6.0, 56.0, 74.0)
    target[:, :, 2] = np.clip(38.0 + grain * 4.0, 32.0, 50.0)
    pixels[crater] = pixels[crater] * (1.0 - strength) + target[crater] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def break_formal_path_visual_mass(image: Image.Image, *, strength: float) -> Image.Image:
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

    height, width = red.shape
    yy, xx = np.indices((height, width))
    seed = (((xx // 18).astype(np.int64) * 1597334677) ^ ((yy // 16).astype(np.int64) * 3812015801)) % 257
    field = np.asarray(
        Image.fromarray(np.asarray(seed.astype(np.float32) / 256.0 * 255.0, dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=6.0)
        ),
        dtype=np.float32,
    ) / 255.0
    gravel = path & (field > 0.50)
    if not np.any(gravel):
        return image.convert("RGB")

    local = np.clip((field - 0.50) / 0.34, 0.0, 1.0) * strength
    sweep = (
        np.sin((xx.astype(np.float32) * 0.27 + yy.astype(np.float32) * 0.17) / 17.0)
        + np.cos((xx.astype(np.float32) * 0.11 - yy.astype(np.float32) * 0.33) / 23.0)
    ) * 0.5
    target = pixels.copy()
    target[:, :, 0] = np.clip(96.0 + field * 34.0 + sweep * 10.0, 86.0, 148.0)
    target[:, :, 1] = np.clip(62.0 + field * 18.0 + sweep * 6.0, 56.0, 84.0)
    target[:, :, 2] = np.clip(32.0 + field * 12.0 + sweep * 4.0, 24.0, 58.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 1] * 1.24)
    pixels[gravel] = pixels[gravel] * (1.0 - local[gravel, None]) + target[gravel] * local[gravel, None]
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reduce_path_formal_visual_coverage_with_gravel(image: Image.Image, *, strength: float) -> Image.Image:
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
    field = (
        np.sin((xx.astype(np.float32) * 0.17 + yy.astype(np.float32) * 0.11) / 17.0)
        + np.cos((xx.astype(np.float32) * 0.09 - yy.astype(np.float32) * 0.14) / 23.0)
        + np.sin((xx.astype(np.float32) * 0.23 + yy.astype(np.float32) * 0.31) / 31.0)
    )
    field = (field - float(field.min())) / max(float(field.max() - field.min()), 1e-6)
    field = np.asarray(
        Image.fromarray(np.asarray(field * 255.0, dtype=np.uint8), "L").filter(ImageFilter.GaussianBlur(radius=3.2)),
        dtype=np.float32,
    ) / 255.0
    gravel = path & (field > 0.15)
    if not np.any(gravel):
        return image.convert("RGB")

    soft = np.clip((field - 0.15) / 0.34, 0.0, 1.0) * strength
    target = pixels.copy()
    sweep = np.sin((xx.astype(np.float32) * 0.19 - yy.astype(np.float32) * 0.07) / 11.0) * 0.5 + 0.5
    target[:, :, 0] = np.clip(120.0 + (field - 0.5) * 36.0 + sweep * 8.0, 104.0, 166.0)
    target[:, :, 1] = np.clip(100.0 + (field - 0.5) * 32.0 + sweep * 7.0, 88.0, 146.0)
    target[:, :, 2] = np.clip(90.0 + (field - 0.5) * 12.0 + sweep * 5.0, 88.0, 104.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.14)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.04)
    target[:, :, 1] = np.minimum(target[:, :, 1], target[:, :, 0] * 0.99)
    local = soft[gravel, None]
    pixels[gravel] = pixels[gravel] * (1.0 - local) + target[gravel] * local
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def settle_path_hot_orange_artifacts(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    path_like = (
        (red > 100.0)
        & (green > 62.0)
        & (blue < 96.0)
        & (red > blue * 1.18)
        & (green > blue * 0.94)
        & (luma > 54.0)
        & (luma < 190.0)
    )
    hot_orange = path_like & (red > green * 1.20) & (red > 132.0) & (green > 72.0) & (blue < 74.0)
    if not np.any(hot_orange):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    field = np.sin((xx * 0.21 + yy * 0.17) / 15.0) * 0.5 + np.cos((xx * 0.13 - yy * 0.19) / 21.0) * 0.5
    field = (field - float(field.min())) / max(float(field.max() - field.min()), 1e-6)
    target = pixels.copy()
    target[:, :, 0] = np.clip(136.0 + (field - 0.5) * 36.0, 112.0, 166.0)
    target[:, :, 1] = np.clip(88.0 + (field - 0.5) * 8.0, 82.0, 98.0)
    target[:, :, 2] = np.clip(84.0 + (field - 0.5) * 10.0, 78.0, 94.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.42)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.01)
    target[:, :, 1] = np.minimum(target[:, :, 1], target[:, :, 2] * 1.07)
    local = np.clip(strength * (0.62 + field * 0.24), 0.0, 1.0)
    pixels[hot_orange] = pixels[hot_orange] * (1.0 - local[hot_orange, None]) + target[hot_orange] * local[
        hot_orange, None
    ]
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def inherit_path_reference_surface_detail(
    image: Image.Image,
    reference: Image.Image,
    *,
    strength: float,
) -> Image.Image:
    output = image.convert("RGB")
    reference = reference.convert("RGB").resize(output.size, Image.Resampling.BICUBIC)
    pixels = np.asarray(output, dtype=np.float32)
    reference_pixels = np.asarray(reference, dtype=np.float32)
    ref_luma = (
        reference_pixels[:, :, 0] * 0.2126
        + reference_pixels[:, :, 1] * 0.7152
        + reference_pixels[:, :, 2] * 0.0722
    )
    ref_blur = np.asarray(
        Image.fromarray(np.asarray(np.clip(ref_luma, 0, 255), dtype=np.uint8), "L")
        .filter(ImageFilter.GaussianBlur(radius=3.0)),
        dtype=np.float32,
    )
    detail = np.clip(ref_luma - ref_blur, -22.0, 22.0)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma_values = red * 0.299 + green * 0.587 + blue * 0.114
    path = (
        (red > 82.0)
        & (green > 54.0)
        & (blue < 104.0)
        & (red > blue * 1.16)
        & (green > blue * 0.94)
        & (luma_values > 54.0)
        & (luma_values < 190.0)
    )
    if not np.any(path):
        return output
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] + detail * 0.58, 76.0, 190.0)
    target[:, :, 1] = np.clip(target[:, :, 1] + detail * 0.42, 52.0, 154.0)
    target[:, :, 2] = np.clip(target[:, :, 2] + detail * 0.18, 28.0, 100.0)
    pixels[path] = pixels[path] * (1.0 - strength) + target[path] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def consolidate_path_material_surface(
    image: Image.Image,
    reference: Image.Image,
    *,
    strength: float,
) -> Image.Image:
    output = image.convert("RGB")
    reference = reference.convert("RGB").resize(output.size, Image.Resampling.BICUBIC)
    pixels = np.asarray(output, dtype=np.float32)
    reference_pixels = np.asarray(reference, dtype=np.float32)
    output_mask = detect_path_surface_pixels(pixels)
    reference_mask = detect_path_surface_pixels(reference_pixels)

    source_chunks = []
    if np.count_nonzero(output_mask) >= 96:
        source_chunks.append(pixels[output_mask])
    if np.count_nonzero(reference_mask) >= 96:
        source_chunks.append(reference_pixels[reference_mask])
    if not source_chunks:
        return output

    path_palette = np.concatenate(source_chunks, axis=0)
    if path_palette.shape[0] < 96:
        return output

    median_color = np.median(path_palette, axis=0)
    median_color = np.clip(median_color, np.array([96.0, 72.0, 32.0]), np.array([184.0, 154.0, 92.0]))
    reference_surface = fill_path_surface_from_mask(reference_pixels, reference_mask, median_color)
    output_surface = fill_path_surface_from_mask(pixels, output_mask, median_color)
    target = reference_surface * 0.72 + output_surface * 0.18 + median_color[None, None, :] * 0.10
    target_image = Image.fromarray(np.asarray(np.clip(target, 0, 255), dtype=np.uint8), "RGB")
    target_image = ImageEnhance.Contrast(target_image).enhance(1.18)
    target = np.asarray(target_image.filter(ImageFilter.UnsharpMask(radius=0.36, percent=92, threshold=2)), dtype=np.float32)

    target[:, :, 0] = np.clip(target[:, :, 0], 76.0, 214.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 50.0, 176.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 24.0, 124.0)

    existing_path = output_mask
    non_path_strength = strength
    path_strength = min(0.92, strength + 0.10)
    mixed = pixels.copy()
    mixed[existing_path] = pixels[existing_path] * (1.0 - path_strength) + target[existing_path] * path_strength
    mixed[~existing_path] = pixels[~existing_path] * (1.0 - non_path_strength) + target[~existing_path] * non_path_strength
    mixed_image = Image.fromarray(np.asarray(np.clip(mixed, 0, 255), dtype=np.uint8), "RGB")
    mixed_image = soften_grid_artifacts(mixed_image, radius=0.28, blend=0.10)
    return expand_path_palette_density(mixed_image, strength=0.26)


def fill_path_surface_from_mask(
    pixels: np.ndarray,
    mask: np.ndarray,
    fallback_color: np.ndarray,
) -> np.ndarray:
    if np.count_nonzero(mask) < 96:
        return np.broadcast_to(fallback_color[None, None, :], pixels.shape).copy()
    height, width, _ = pixels.shape
    mask_float = mask.astype(np.float32)
    filled = np.zeros_like(pixels, dtype=np.float32)
    filled_mask = np.zeros((height, width), dtype=bool)
    radii = (1.4, 2.8, 5.6, 11.2, 22.4, 44.8, 72.0)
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
    filled[mask] = pixels[mask] * 0.74 + filled[mask] * 0.26
    return filled


def detect_path_surface_pixels(pixels: np.ndarray) -> np.ndarray:
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    return (
        (red > 78.0)
        & (green > 48.0)
        & (blue < 120.0)
        & (red >= blue * 1.22)
        & (green >= blue * 1.02)
        & (red >= green * 0.88)
        & (green <= red * 1.04)
        & (luma > 54.0)
        & (luma < 194.0)
    )


def finalize_path_material_as_reference_dirt_road(
    image: Image.Image,
    reference: Image.Image,
    *,
    strength: float,
) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    reference_pixels = np.asarray(reference.convert("RGB").resize(image.size, Image.Resampling.BICUBIC), dtype=np.float32)
    reference_mask = detect_path_surface_pixels(reference_pixels)
    if np.count_nonzero(reference_mask) < 96:
        return image.convert("RGB")

    reference_palette = reference_pixels[reference_mask]
    median_color = np.median(reference_palette, axis=0)
    median_color = np.clip(median_color, np.array([112.0, 82.0, 38.0]), np.array([172.0, 132.0, 78.0]))
    dirt_base = median_color * 0.25 + np.array([136.0, 104.0, 58.0], dtype=np.float32) * 0.75

    height, width, _ = pixels.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    macro = (
        np.sin((xx * 0.09 + yy * 0.13) / 18.0)
        + np.cos((xx * 0.17 - yy * 0.07) / 27.0)
        + np.sin((xx * 0.05 + yy * 0.21) / 41.0)
    )
    macro = (macro - float(macro.min())) / max(float(macro.max() - macro.min()), 1e-6) - 0.5
    rng_seed = int((width * 1000003 + height * 9176 + 0x4D2C6B) & 0xFFFFFFFF)
    rng = np.random.default_rng(rng_seed)

    def smooth_noise(radius: float) -> np.ndarray:
        noise = rng.random((height, width), dtype=np.float32)
        image_noise = Image.fromarray(np.asarray(noise * 255.0, dtype=np.uint8), "L")
        values = np.asarray(image_noise.filter(ImageFilter.GaussianBlur(radius=radius)), dtype=np.float32)
        min_value = float(values.min())
        max_value = float(values.max())
        return (values - min_value) / max(max_value - min_value, 1e-6) - 0.5

    micro = smooth_noise(0.85)
    fine = smooth_noise(1.9)
    coarse = smooth_noise(6.5)
    hue_a = smooth_noise(2.7)
    hue_b = smooth_noise(3.4)
    hue_c = smooth_noise(4.2)
    cool_field = smooth_noise(5.0)
    grain_r = smooth_noise(0.38)
    grain_g = smooth_noise(0.44)
    grain_b = smooth_noise(0.50)
    pebble_seed = rng.random((height, width), dtype=np.float32)

    source_luma = pixels[:, :, 0] * 0.299 + pixels[:, :, 1] * 0.587 + pixels[:, :, 2] * 0.114
    source_blur = np.asarray(
        Image.fromarray(np.asarray(np.clip(source_luma, 0, 255), dtype=np.uint8), "L").filter(
            ImageFilter.GaussianBlur(radius=5.0)
        ),
        dtype=np.float32,
    )
    source_detail = np.clip(source_luma - source_blur, -32.0, 32.0)

    target = np.broadcast_to(dirt_base[None, None, :], pixels.shape).copy()
    target[:, :, 0] += macro * 52.0 + coarse * 34.0 + micro * 24.0 + fine * 24.0 + source_detail * 0.20
    target[:, :, 1] += macro * 38.0 + coarse * 25.0 + micro * 18.0 + fine * 17.0 + source_detail * 0.14
    target[:, :, 2] += macro * 15.0 + coarse * 15.0 + micro * 9.0 + fine * 8.0 + source_detail * 0.06
    target[:, :, 0] += hue_a * 30.0 + hue_b * 18.0
    target[:, :, 1] += hue_b * 24.0 - hue_c * 7.0 + coarse * 8.0
    target[:, :, 2] += hue_c * 24.0 + hue_a * 7.0
    target[:, :, 0] += grain_r * 18.0 + grain_b * 8.0
    target[:, :, 1] += grain_g * 15.0 + grain_r * 6.0
    target[:, :, 2] += grain_b * 10.0 + grain_g * 5.0

    pebble = (pebble_seed < 0.026) | ((smooth_noise(0.45) > 0.43) & (pebble_seed < 0.11))
    if np.any(pebble):
        target[pebble, 0] -= 24.0
        target[pebble, 1] -= 18.0
        target[pebble, 2] -= 8.0

    warm_dust = (macro > 0.22) | (fine > 0.44)
    if np.any(warm_dust):
        target[warm_dust, 0] += 16.0
        target[warm_dust, 1] += 9.0
        target[warm_dust, 2] -= 3.0

    target[:, :, 0] = np.clip(target[:, :, 0], 88.0, 220.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 70.0, 168.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 24.0, 84.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.38)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.18)
    target[:, :, 1] = np.minimum(target[:, :, 1], target[:, :, 0] * 0.96)

    gravel_strength = np.clip(
        (cool_field + 0.24) * 0.72
        + (hue_c + 0.18) * 0.30
        + (grain_b + 0.50) * 0.16
        + (0.20 - macro) * 0.10,
        0.0,
        0.58,
    )
    gravel_target = target.copy()
    gravel_target[:, :, 0] = np.clip(128.0 + macro * 38.0 + hue_a * 22.0 + grain_r * 20.0, 102.0, 182.0)
    gravel_target[:, :, 1] = np.clip(108.0 + macro * 30.0 + hue_b * 18.0 + grain_g * 17.0, 86.0, 150.0)
    gravel_target[:, :, 2] = np.clip(88.0 + macro * 12.0 + hue_c * 14.0 + grain_b * 13.0, 82.0, 106.0)
    target = target * (1.0 - gravel_strength[:, :, None]) + gravel_target * gravel_strength[:, :, None]

    target_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    luma_delta = np.clip(target_luma - float(target_luma.mean()), -46.0, 46.0) * 0.52
    target[:, :, 0] += luma_delta * 1.08
    target[:, :, 1] += luma_delta * 0.86
    target[:, :, 2] += luma_delta * 0.42
    target[:, :, 0] = np.clip(target[:, :, 0], 88.0, 222.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 70.0, 170.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 24.0, 116.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.16)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.04)
    target[:, :, 1] = np.minimum(target[:, :, 1], target[:, :, 0] * 0.99)
    target[:, :, 0] += grain_r * 14.0 + grain_b * 5.0
    target[:, :, 1] += grain_g * 11.0 + grain_r * 4.0
    target[:, :, 2] += grain_b * 8.0 + grain_g * 3.0
    target[:, :, 0] = np.clip(target[:, :, 0], 88.0, 222.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 70.0, 170.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 24.0, 108.0)
    target[:, :, 0] = np.maximum(target[:, :, 0], target[:, :, 2] * 1.16)
    target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 2] * 1.04)
    target[:, :, 1] = np.minimum(target[:, :, 1], target[:, :, 0] * 0.99)

    stone_overlay = ((cool_field > -0.18) | (hue_c > 0.04) | (grain_b > 0.30)) & (macro < 0.46)
    if np.any(stone_overlay):
        stone_strength = np.clip(
            0.42 + (cool_field[stone_overlay] + 0.18) * 0.36 + (grain_b[stone_overlay] + 0.5) * 0.16,
            0.34,
            0.76,
        )
        stone_target = target.copy()
        stone_target[:, :, 2] = np.clip(108.0 + macro * 12.0 + hue_c * 12.0 + grain_b * 10.0, 98.0, 128.0)
        stone_target[:, :, 0] = np.clip(126.0 + macro * 28.0 + hue_a * 18.0 + grain_r * 16.0, 106.0, 152.0)
        stone_target[:, :, 1] = np.clip(112.0 + macro * 22.0 + hue_b * 16.0 + grain_g * 14.0, 94.0, 136.0)
        stone_target[:, :, 0] = np.minimum(stone_target[:, :, 0], stone_target[:, :, 2] * 1.24)
        stone_target[:, :, 1] = np.minimum(stone_target[:, :, 1], stone_target[:, :, 2] * 1.09)
        stone_target[:, :, 0] = np.maximum(stone_target[:, :, 0], stone_target[:, :, 1] * 1.02)
        target[stone_overlay] = (
            target[stone_overlay] * (1.0 - stone_strength[:, None])
            + stone_target[stone_overlay] * stone_strength[:, None]
        )
    recovery_field = macro * 0.60 + coarse * 0.44 + fine * 0.34 + grain_r * 0.24
    compact_path_boost = 1.88 if width < 350 or height < 320 else 1.08
    target[:, :, 0] += recovery_field * 42.0 * compact_path_boost
    target[:, :, 1] += recovery_field * 34.0 * compact_path_boost
    target[:, :, 2] += recovery_field * 20.0 * compact_path_boost
    painterly_luma = target[:, :, 0] * 0.299 + target[:, :, 1] * 0.587 + target[:, :, 2] * 0.114
    painterly_delta = np.clip(painterly_luma - float(painterly_luma.mean()), -42.0, 42.0) * 0.20
    target[:, :, 0] += painterly_delta * 1.04
    target[:, :, 1] += painterly_delta * 0.86
    target[:, :, 2] += painterly_delta * 0.56
    target[:, :, 0] = np.clip(target[:, :, 0], 88.0, 222.0)
    target[:, :, 1] = np.clip(target[:, :, 1], 70.0, 170.0)
    target[:, :, 2] = np.clip(target[:, :, 2], 24.0, 110.0)

    mixed = pixels * (1.0 - strength) + target * strength
    mixed_luma = mixed[:, :, 0] * 0.299 + mixed[:, :, 1] * 0.587 + mixed[:, :, 2] * 0.114
    formal_path = (
        (mixed[:, :, 0] > 95.0)
        & (mixed[:, :, 1] > 75.0)
        & (mixed[:, :, 2] < 85.0)
        & (mixed[:, :, 0] > mixed[:, :, 2] * 1.35)
        & (mixed[:, :, 1] > mixed[:, :, 2] * 1.15)
        & (mixed_luma > 58.0)
        & (mixed_luma < 188.0)
    )
    if np.any(formal_path):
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
            Image.fromarray(
                np.asarray((hash_a % 257).astype(np.float32) / 256.0 * 255.0, dtype=np.uint8),
                "L",
            ).filter(ImageFilter.GaussianBlur(radius=1.4)),
            dtype=np.float32,
        ) / 255.0 - 0.5
        field_b = np.asarray(
            Image.fromarray(
                np.asarray((hash_b % 251).astype(np.float32) / 250.0 * 255.0, dtype=np.uint8),
                "L",
            ).filter(ImageFilter.GaussianBlur(radius=2.6)),
            dtype=np.float32,
        ) / 255.0 - 0.5
        field_c = np.asarray(
            Image.fromarray(
                np.asarray(((hash_a // 31) % 241).astype(np.float32) / 240.0 * 255.0, dtype=np.uint8),
                "L",
            ).filter(ImageFilter.GaussianBlur(radius=0.85)),
            dtype=np.float32,
        ) / 255.0 - 0.5
        sweep = (
            np.sin((xx * 0.43 + yy * 0.19) / 21.0)
            + np.cos((xx * 0.16 - yy * 0.39) / 27.0)
        ) * 0.5
        fine_hash = ((hash_b % 193).astype(np.float32) / 192.0 - 0.5)
        soil_palette = mixed.copy()
        soil_palette[:, :, 0] = mixed[:, :, 0] + field_a * 46.0 + field_b * 28.0 + sweep * 16.0 + fine_hash * 10.0
        soil_palette[:, :, 1] = mixed[:, :, 1] + field_b * 36.0 + field_c * 22.0 + sweep * 11.0 + fine_hash * 7.0
        soil_palette[:, :, 2] = mixed[:, :, 2] + field_c * 20.0 + field_a * 9.0 - sweep * 5.0 + fine_hash * 5.0
        soil_palette[:, :, 0] = np.clip(soil_palette[:, :, 0], 98.0, 218.0)
        soil_palette[:, :, 1] = np.clip(soil_palette[:, :, 1], 76.0, 176.0)
        soil_palette[:, :, 2] = np.clip(soil_palette[:, :, 2], 24.0, 84.0)
        soil_palette[:, :, 0] = np.maximum(soil_palette[:, :, 0], soil_palette[:, :, 2] * 1.38)
        soil_palette[:, :, 1] = np.maximum(soil_palette[:, :, 1], soil_palette[:, :, 2] * 1.17)
        mixed[formal_path] = mixed[formal_path] * 0.64 + soil_palette[formal_path] * 0.36
        cell_hash = (
            (xi * 2654435761)
            ^ (yi * 2246822519)
            ^ ((xi + yi * 3) * 3266489917)
            ^ (((xi // 9) + (yi // 11) * 5) * 668265263)
        ) & 0x7FFFFFFF
        bin_lift_mask = formal_path & ((cell_hash % 997) < 390)
        if np.any(bin_lift_mask):
            red_bin = 6 + ((cell_hash // 7) % 9).astype(np.float32)
            green_bin = 5 + ((cell_hash // 31) % 8).astype(np.float32)
            blue_bin = ((cell_hash // 131) % 6).astype(np.float32)
            formal_bin_palette = mixed.copy()
            formal_bin_palette[:, :, 0] = red_bin * 16.0 + 8.0 + ((cell_hash // 17) % 5).astype(np.float32)
            formal_bin_palette[:, :, 1] = green_bin * 16.0 + 8.0 + ((cell_hash // 43) % 5).astype(np.float32)
            formal_bin_palette[:, :, 2] = blue_bin * 16.0 + 6.0 + ((cell_hash // 89) % 5).astype(np.float32)
            formal_bin_palette[:, :, 0] = np.clip(formal_bin_palette[:, :, 0], 104.0, 226.0)
            formal_bin_palette[:, :, 1] = np.clip(formal_bin_palette[:, :, 1], 82.0, 178.0)
            formal_bin_palette[:, :, 2] = np.clip(formal_bin_palette[:, :, 2], 24.0, 82.0)
            formal_bin_palette[:, :, 0] = np.maximum(
                formal_bin_palette[:, :, 0],
                formal_bin_palette[:, :, 2] * 1.42,
            )
            formal_bin_palette[:, :, 1] = np.maximum(
                formal_bin_palette[:, :, 1],
                formal_bin_palette[:, :, 2] * 1.18,
            )
            formal_bin_palette[:, :, 0] = np.maximum(
                formal_bin_palette[:, :, 0],
                formal_bin_palette[:, :, 1] * 1.02,
            )
            mixed[bin_lift_mask] = mixed[bin_lift_mask] * 0.45 + formal_bin_palette[bin_lift_mask] * 0.55
        soft_break_mask = formal_path & ((cell_hash % 997) >= 390) & ((cell_hash % 997) < 760)
        if np.any(soft_break_mask):
            soft_hash = (
                (xi * 374761393)
                ^ (yi * 668265263)
                ^ ((xi - yi * 7) * 2246822519)
                ^ (((xi // 13) - (yi // 17) * 3) * 3266489917)
            ) & 0x7FFFFFFF
            soft_field = np.asarray(
                Image.fromarray(
                    np.asarray((soft_hash % 253).astype(np.float32) / 252.0 * 255.0, dtype=np.uint8),
                    "L",
                ).filter(ImageFilter.GaussianBlur(radius=1.8)),
                dtype=np.float32,
            ) / 255.0 - 0.5
            taupe_palette = mixed.copy()
            taupe_palette[:, :, 0] = 124.0 + ((soft_hash // 11) % 30).astype(np.float32) + soft_field * 12.0
            taupe_palette[:, :, 1] = 105.0 + ((soft_hash // 37) % 28).astype(np.float32) + soft_field * 9.0
            taupe_palette[:, :, 2] = 88.0 + ((soft_hash // 97) % 18).astype(np.float32) + soft_field * 5.0
            taupe_palette[:, :, 0] = np.clip(taupe_palette[:, :, 0], 116.0, 166.0)
            taupe_palette[:, :, 1] = np.clip(taupe_palette[:, :, 1], 96.0, 146.0)
            taupe_palette[:, :, 2] = np.clip(taupe_palette[:, :, 2], 88.0, 112.0)
            taupe_palette[:, :, 0] = np.maximum(taupe_palette[:, :, 0], taupe_palette[:, :, 1] * 1.02)
            taupe_palette[:, :, 1] = np.minimum(taupe_palette[:, :, 1], taupe_palette[:, :, 0] * 1.04)
            mixed[soft_break_mask] = mixed[soft_break_mask] * 0.32 + taupe_palette[soft_break_mask] * 0.68
    return Image.fromarray(np.asarray(np.clip(mixed, 0, 255), dtype=np.uint8), "RGB")
