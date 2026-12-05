"""Shared pixel filters and water, shoreline and object finishing."""
from __future__ import annotations

from PIL import Image, ImageEnhance, ImageFilter
import numpy as np


def reinforce_water_identity(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    pixels[:, :, 0] *= 0.82
    pixels[:, :, 1] = pixels[:, :, 1] * 0.88 + 10.0
    pixels[:, :, 2] = pixels[:, :, 2] * 1.05 + 8.0
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    glint_mask = (luma > 112.0) & (blue > green * 0.96) & (green > red * 1.12)
    height, width, _ = pixels.shape
    if height > 18 and width > 18:
        interior = np.zeros((height, width), dtype=bool)
        interior[9 : height - 9, 9 : width - 9] = True
        glint_mask = glint_mask & interior
    if np.any(glint_mask):
        glint_target = pixels.copy()
        glint_target[:, :, 0] = np.maximum(glint_target[:, :, 0], 142.0)
        glint_target[:, :, 1] = np.maximum(glint_target[:, :, 1], 176.0)
        glint_target[:, :, 2] = np.maximum(glint_target[:, :, 2], 194.0)
        pixels[glint_mask] = pixels[glint_mask] * 0.70 + glint_target[glint_mask] * 0.30
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reinforce_water_flow_detail(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    yy, xx = np.indices((height, width))
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    water = (blue > red * 1.55) & (green > red * 1.22)
    ripple = (
        ((xx * 7 + yy * 11) % 41 == 0)
        | ((xx * 5 - yy * 9) % 53 == 0)
        | ((xx + yy * 3) % 67 == 0)
    )
    dark_ripple = water & ripple
    if np.any(dark_ripple):
        darker = pixels.copy()
        darker[:, :, 0] *= 0.80
        darker[:, :, 1] *= 0.86
        darker[:, :, 2] *= 0.92
        pixels[dark_ripple] = pixels[dark_ripple] * 0.58 + darker[dark_ripple] * 0.42
    light_ripple = water & (((xx * 3 + yy * 5) % 71 == 0) | ((xx * 19 - yy * 2) % 89 == 0))
    if np.any(light_ripple):
        lighter = pixels.copy()
        lighter[:, :, 0] = np.maximum(lighter[:, :, 0], 86.0)
        lighter[:, :, 1] = np.maximum(lighter[:, :, 1], 150.0)
        lighter[:, :, 2] = np.maximum(lighter[:, :, 2], 176.0)
        pixels[light_ripple] = pixels[light_ripple] * 0.72 + lighter[light_ripple] * 0.28
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reinforce_water_world_glints(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    yy, xx = np.indices((height, width))
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    water = (blue > red * 1.18) & (green > red * 1.02)
    glint = water & (
        ((xx * 17 + yy * 5) % 97 == 0)
        | ((xx * 11 - yy * 13) % 131 == 0)
    )
    if not np.any(glint):
        return image.convert("RGB")
    target = pixels.copy()
    target[:, :, 0] = np.maximum(target[:, :, 0], 168.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], 210.0)
    target[:, :, 2] = np.maximum(target[:, :, 2], 214.0)
    pixels[glint] = pixels[glint] * 0.28 + target[glint] * 0.72
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def rebalance_water_for_world_composite(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    water = (blue > red * 1.18) & (green > red * 1.02)
    if not np.any(water):
        return image.convert("RGB")
    teal = pixels.copy()
    teal[:, :, 0] = np.maximum(teal[:, :, 0] * 0.94 + 8.0, 42.0)
    teal[:, :, 1] = np.maximum(teal[:, :, 1] * 1.06 + 14.0, 92.0)
    teal[:, :, 2] = np.minimum(teal[:, :, 2] * 0.88 + 12.0, teal[:, :, 1] * 1.055 + 18.0)
    pixels[water] = pixels[water] * 0.30 + teal[water] * 0.70
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def strengthen_water_formal_blue_readability(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32).copy()
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    water = (
        (blue > red * 1.06)
        & (green > red * 1.02)
        & (green > 68.0)
        & (blue > 72.0)
        & (luma > 42.0)
        & (luma < 178.0)
    )
    if not np.any(water):
        return image.convert("RGB")

    height, width = luma.shape
    yy, xx = np.indices((height, width), dtype=np.float32)
    flow = (
        np.sin((xx * 0.28 + yy * 0.72) / 37.0)
        + np.cos((xx * 0.51 - yy * 0.16) / 43.0)
    ) * 0.5
    ripple = (
        np.sin((xx * 1.1 + yy * 0.35) / 13.0)
        + np.cos((xx * 0.42 - yy * 1.0) / 17.0)
    ) * 0.5
    target = pixels.copy()
    target[:, :, 0] = np.clip(target[:, :, 0] * 0.70 + 18.0 + flow * 7.0, 24.0, 92.0)
    target[:, :, 1] = np.clip(target[:, :, 1] * 0.82 + 34.0 + flow * 12.0 + ripple * 5.0, 92.0, 154.0)
    target[:, :, 2] = np.clip(target[:, :, 2] * 0.96 + 42.0 + flow * 16.0 + ripple * 7.0, 118.0, 178.0)
    target[:, :, 2] = np.maximum(target[:, :, 2], target[:, :, 1] * 1.10)
    target[:, :, 2] = np.maximum(target[:, :, 2], target[:, :, 0] * 1.34)
    target[:, :, 2] = np.minimum(target[:, :, 2], 178.0)
    pixels[water] = pixels[water] * (1.0 - strength) + target[water] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reinforce_shoreline_transition_detail(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    yy, xx = np.indices((height, width))
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    shoreline = (green > red * 1.12) & (blue > red * 0.88) & (luma > 58.0)
    grit = shoreline & (
        ((xx * 11 + yy * 5) % 37 == 0)
        | ((xx * 7 - yy * 13) % 47 == 0)
        | ((xx * 17 + yy * 3) % 61 == 0)
        | ((xx * 29 - yy * 7) % 73 == 0)
    )
    if np.any(grit):
        soil = pixels.copy()
        soil[:, :, 0] = soil[:, :, 0] * 1.08 + 18.0
        soil[:, :, 1] = soil[:, :, 1] * 0.92
        soil[:, :, 2] = soil[:, :, 2] * 0.82
        pixels[grit] = pixels[grit] * 0.48 + soil[grit] * 0.52
    reed = shoreline & (
        ((xx * 2 + yy * 17) % 83 == 0)
        | ((xx * 23 + yy) % 97 == 0)
        | ((xx * 13 + yy * 19) % 109 == 0)
    )
    if np.any(reed):
        reed_target = pixels.copy()
        reed_target[:, :, 0] *= 0.72
        reed_target[:, :, 1] = reed_target[:, :, 1] * 1.12 + 10.0
        reed_target[:, :, 2] *= 0.68
        pixels[reed] = pixels[reed] * 0.62 + reed_target[reed] * 0.38
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def compress_shoreline_for_world_composite(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    yy, xx = np.indices((height, width))
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    shoreline = (
        (luma > 54.0)
        & (green > 76.0)
        & (red > 58.0)
        & (blue < green * 1.05)
        & (green > red * 0.74)
    )
    if not np.any(shoreline):
        return image.convert("RGB")

    normalized_x = xx / max(1, width - 1)
    core = np.abs(normalized_x - 0.50) < 0.22
    outer = shoreline & ~core
    inner = shoreline & core

    target = pixels.copy()
    bank_wave = (((xx * 7 + yy * 3) % 41) / 40.0 - 0.5) * 8.0
    target[:, :, 0] = np.minimum(target[:, :, 0] * 0.74 + 18.0 + bank_wave, 122.0)
    target[:, :, 1] = np.minimum(target[:, :, 1] * 0.82 + 18.0, 138.0)
    target[:, :, 2] = np.maximum(target[:, :, 2] * 0.94 + 18.0, 82.0)
    pixels[outer] = pixels[outer] * (1.0 - strength) + target[outer] * strength

    core_target = pixels.copy()
    core_target[:, :, 0] = np.minimum(core_target[:, :, 0] * 0.82 + 16.0, 132.0)
    core_target[:, :, 1] = np.minimum(core_target[:, :, 1] * 0.90 + 14.0, 148.0)
    core_target[:, :, 2] = np.maximum(core_target[:, :, 2] * 0.90 + 12.0, 72.0)
    pixels[inner] = pixels[inner] * 0.58 + core_target[inner] * 0.42
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reinforce_rock_identity(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    gray = pixels[:, :, 0] * 0.26 + pixels[:, :, 1] * 0.52 + pixels[:, :, 2] * 0.22
    neutral = np.stack([gray * 1.03, gray * 1.02, gray * 0.96], axis=2)
    pixels = pixels * 0.48 + neutral * 0.52
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def suppress_neon_highlights(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    mask = (red > 150.0) & (green > 160.0) & (blue < 130.0) & (green >= red * 0.84)
    if not np.any(mask):
        return image.convert("RGB")
    target = pixels.copy()
    target[:, :, 0] = target[:, :, 0] * 0.92
    target[:, :, 1] = target[:, :, 1] * 0.82
    target[:, :, 2] = target[:, :, 2] * 1.45 + 32.0
    pixels[mask] = pixels[mask] * (1.0 - strength) + target[mask] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def settle_transparent_object_edge_rgb(image: Image.Image) -> Image.Image:
    rgba = image.convert("RGBA")
    pixels = np.asarray(rgba, dtype=np.float32).copy()
    alpha = pixels[:, :, 3]
    visible = alpha > 24.0
    if not np.any(visible):
        return rgba
    height, width = alpha.shape
    border = max(2, min(width, height) // 18)
    inner = np.zeros((height, width), dtype=bool)
    inner[border : height - border, border : width - border] = True
    inner_visible = visible & inner
    if not np.any(inner_visible):
        inner_visible = visible
    inner_color = np.median(pixels[inner_visible, :3], axis=0)
    inner_color = np.maximum(inner_color, np.array([46.0, 58.0, 42.0], dtype=np.float32))
    edge = alpha <= 96.0
    outer = np.zeros((height, width), dtype=bool)
    outer[:border, :] = True
    outer[-border:, :] = True
    outer[:, :border] = True
    outer[:, -border:] = True
    edge = edge | outer
    if np.any(edge):
        pixels[edge, :3] = pixels[edge, :3] * 0.18 + inner_color * 0.82
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGBA")


def suppress_warm_neon_highlight_pixels(
    image: Image.Image,
    *,
    preserve_green_identity: bool,
) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    mask = (red > 160.0) & (green > 172.0) & (blue < 120.0) & (green >= red * 0.9)
    if not np.any(mask):
        return image.convert("RGB")
    target = pixels.copy()
    if preserve_green_identity:
        target[:, :, 0] = np.maximum(target[:, :, 0], 218.0)
        target[:, :, 1] = np.maximum(target[:, :, 1], target[:, :, 0] * 0.94)
        target[:, :, 2] = 122.0
        pixels[mask] = target[mask]
        return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")
    target[:, :, 0] = np.maximum(target[:, :, 0], 236.0)
    target[:, :, 1] = np.minimum(np.maximum(target[:, :, 1] * 0.82, 184.0), target[:, :, 0] * 0.84)
    target[:, :, 2] = np.minimum(np.maximum(target[:, :, 2], 100.0), 116.0)
    pixels[mask] = pixels[mask] * 0.18 + target[mask] * 0.82
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reinforce_flower_highlights(image: Image.Image) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    mask = luma > 92.0
    if not np.any(mask):
        return image.convert("RGB")
    target = pixels.copy()
    target[:, :, 0] = np.maximum(target[:, :, 0], 238.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], 206.0)
    target[:, :, 2] = np.minimum(np.maximum(target[:, :, 2], 96.0), 106.0)
    pixels[mask] = pixels[mask] * 0.24 + target[mask] * 0.76
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reinforce_object_detail_highlights(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    yy, xx = np.indices((height, width))
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    natural_detail = (luma > 62.0) & (green >= blue * 0.72) & (red >= blue * 0.68)
    sparkle = natural_detail & (
        ((xx * 11 + yy * 7) % 31 == 0)
        | ((xx * 5 - yy * 13) % 43 == 0)
        | ((xx * 17 + yy * 3) % 59 == 0)
    )
    if not np.any(sparkle):
        return image.convert("RGB")
    target = pixels.copy()
    target[:, :, 0] = np.maximum(target[:, :, 0], 238.0)
    target[:, :, 1] = np.maximum(target[:, :, 1], 206.0)
    target[:, :, 2] = np.minimum(np.maximum(target[:, :, 2], 96.0), 106.0)
    pixels[sparkle] = pixels[sparkle] * (1.0 - strength) + target[sparkle] * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def reinforce_green_material_detail(image: Image.Image, *, strength: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    yy, xx = np.indices((height, width))
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    natural_green = (green >= red * 1.08) & (green >= blue * 0.86)
    vein = natural_green & (
        ((xx * 7 + yy * 11) % 37 == 0)
        | ((xx * 13 - yy * 5) % 53 == 0)
        | ((xx + yy * 17) % 71 == 0)
    )
    shade = natural_green & (
        ((xx * 5 + yy * 3) % 41 == 0)
        | ((xx * 19 - yy * 7) % 67 == 0)
    )
    if np.any(vein):
        target = pixels.copy()
        target[:, :, 0] = np.maximum(target[:, :, 0], 54.0)
        target[:, :, 1] = np.maximum(target[:, :, 1], 116.0)
        target[:, :, 2] = np.maximum(target[:, :, 2], 58.0)
        pixels[vein] = pixels[vein] * (1.0 - strength) + target[vein] * strength
    if np.any(shade):
        target = pixels.copy()
        target[:, :, 0] *= 0.64
        target[:, :, 1] *= 0.70
        target[:, :, 2] *= 0.68
        pixels[shade] = pixels[shade] * (1.0 - strength * 0.72) + target[shade] * (strength * 0.72)
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def inherit_reference_surface_detail(
    image: Image.Image,
    reference: Image.Image,
    *,
    strength: float,
) -> Image.Image:
    output = image.convert("RGB")
    reference = reference.convert("RGB").resize(output.size, Image.Resampling.BICUBIC)
    pixels = np.asarray(output, dtype=np.float32)
    reference_pixels = np.asarray(reference, dtype=np.float32)
    reference_luma = (
        reference_pixels[:, :, 0] * 0.2126
        + reference_pixels[:, :, 1] * 0.7152
        + reference_pixels[:, :, 2] * 0.0722
    )
    reference_blur = np.asarray(
        Image.fromarray(np.asarray(np.clip(reference_luma, 0, 255), dtype=np.uint8), "L")
        .filter(ImageFilter.GaussianBlur(radius=2.4)),
        dtype=np.float32,
    )
    detail = np.clip(reference_luma - reference_blur, -34.0, 34.0)
    red = pixels[:, :, 0]
    green = pixels[:, :, 1]
    blue = pixels[:, :, 2]
    luma = red * 0.299 + green * 0.587 + blue * 0.114
    grass = (green > red * 1.04) & (green > blue * 0.88) & (luma > 48.0) & (luma < 190.0)
    if not np.any(grass):
        return output
    pixels[grass] += detail[grass, None] * strength
    pixels[:, :, 0] = np.minimum(pixels[:, :, 0], 176.0)
    pixels[:, :, 1] = np.minimum(pixels[:, :, 1], 184.0)
    pixels[:, :, 2] = np.minimum(pixels[:, :, 2], 144.0)
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def soften_grid_artifacts(image: Image.Image, *, radius: float, blend: float) -> Image.Image:
    softened = image.filter(ImageFilter.GaussianBlur(radius=radius))
    return Image.blend(image.convert("RGB"), softened.convert("RGB"), blend)


def soften_grid_seams(image: Image.Image, *, grid_size: int, radius: int) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    for x in range(grid_size, width, grid_size):
        left = max(0, x - radius * 3)
        right = min(width - 1, x + radius * 3)
        if left >= x or right <= x:
            continue
        left_band = pixels[:, max(0, x - radius * 4) : max(0, x - radius * 2), :]
        right_band = pixels[:, min(width, x + radius * 2) : min(width, x + radius * 4), :]
        if left_band.size == 0 or right_band.size == 0:
            continue
        target = (left_band.mean(axis=1) + right_band.mean(axis=1)) / 2.0
        for column in range(left, right + 1):
            distance = abs(column - x) / max(1, radius * 3)
            strength = max(0.0, 0.62 * (1.0 - distance))
            pixels[:, column, :] = pixels[:, column, :] * (1.0 - strength) + target * strength
    for y in range(grid_size, height, grid_size):
        top = max(0, y - radius * 3)
        bottom = min(height - 1, y + radius * 3)
        if top >= y or bottom <= y:
            continue
        top_band = pixels[max(0, y - radius * 4) : max(0, y - radius * 2), :, :]
        bottom_band = pixels[min(height, y + radius * 2) : min(height, y + radius * 4), :, :]
        if top_band.size == 0 or bottom_band.size == 0:
            continue
        target = (top_band.mean(axis=0) + bottom_band.mean(axis=0)) / 2.0
        for row in range(top, bottom + 1):
            distance = abs(row - y) / max(1, radius * 3)
            strength = max(0.0, 0.62 * (1.0 - distance))
            pixels[row, :, :] = pixels[row, :, :] * (1.0 - strength) + target * strength
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def ensure_min_luma(image: Image.Image, *, target: float) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32) / 255.0
    current = float((pixels[:, :, 0] * 0.2126 + pixels[:, :, 1] * 0.7152 + pixels[:, :, 2] * 0.0722).mean())
    if current >= target:
        return image.convert("RGB")
    factor = min(1.55, target / max(0.001, current))
    return ImageEnhance.Brightness(image.convert("RGB")).enhance(factor)


def reduce_bright_border(image: Image.Image, *, factor: float = 0.82, border: int | None = None) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    border = border or max(4, min(width, height) // 28)
    if border <= 0:
        return image
    inner = pixels[border : height - border, border : width - border]
    if inner.size == 0:
        return image
    border_mask = np.zeros((height, width), dtype=bool)
    border_mask[:border, :] = True
    border_mask[-border:, :] = True
    border_mask[:, :border] = True
    border_mask[:, -border:] = True
    border_luma = luma(pixels[border_mask])
    inner_luma = luma(inner.reshape(-1, 3))
    delta = float(border_luma.mean() - inner_luma.mean())
    if delta > 0.055:
        pixels[border_mask] = np.clip(pixels[border_mask] * factor, 0, 255)
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def normalize_material_bright_border_to_inner(
    image: Image.Image,
    *,
    border: int,
    target_delta: float,
) -> Image.Image:
    pixels = np.asarray(image.convert("RGB"), dtype=np.float32)
    height, width, _ = pixels.shape
    border = max(2, min(border, max(2, min(width, height) // 8)))
    if width <= border * 2 or height <= border * 2:
        return image.convert("RGB")

    border_mask = np.zeros((height, width), dtype=bool)
    border_mask[:border, :] = True
    border_mask[-border:, :] = True
    border_mask[:, :border] = True
    border_mask[:, -border:] = True

    inner_mask = ~border_mask
    inner = pixels[inner_mask]
    if inner.size == 0 or not np.any(border_mask):
        return image.convert("RGB")

    border_values = pixels[border_mask]
    border_luma = luma(border_values)
    inner_luma_mean = float(luma(inner.reshape(-1, 3)).mean())
    desired_border_luma = (inner_luma_mean / 255.0 + target_delta) * 255.0
    if float(border_luma.mean()) <= desired_border_luma:
        return image.convert("RGB")

    scale = np.minimum(1.0, desired_border_luma / np.maximum(border_luma, 1.0))
    border_values = border_values * scale[:, None]
    pixels[border_mask] = border_values
    return Image.fromarray(np.asarray(np.clip(pixels, 0, 255), dtype=np.uint8), "RGB")


def luma(values: np.ndarray) -> np.ndarray:
    return values[:, 0] * 0.2126 + values[:, 1] * 0.7152 + values[:, 2] * 0.0722


def low_frequency_reference(image: Image.Image) -> Image.Image:
    width, height = image.size
    reduced_size = (max(8, width // 16), max(8, height // 16))
    return image.resize(reduced_size, Image.Resampling.BICUBIC).resize(
        (width, height),
        Image.Resampling.BICUBIC,
    ).filter(ImageFilter.GaussianBlur(radius=1.2))
