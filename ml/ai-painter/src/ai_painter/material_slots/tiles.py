"""Direct and tiled model inference with overlap blending."""
from __future__ import annotations

import os


def pad_condition_to_unet_size(condition, torch, multiple: int = 8):
    height = int(condition.shape[1])
    width = int(condition.shape[2])
    pad_height = (multiple - height % multiple) % multiple
    pad_width = (multiple - width % multiple) % multiple
    if pad_height == 0 and pad_width == 0:
        return condition
    return torch.nn.functional.pad(condition, (0, pad_width, 0, pad_height), mode="replicate")


def infer_condition_tiled(
    model,
    condition,
    *,
    device,
    torch,
    original_height: int,
    original_width: int,
    tile_size: int = 128,
    overlap: int = 16,
    allow_direct: bool = True,
):
    if allow_direct and should_try_direct_inference(original_height, original_width):
        direct = try_direct_inference(
            model,
            condition,
            device=device,
            torch=torch,
            original_height=original_height,
            original_width=original_width,
        )
        if direct is not None:
            return direct

    stride = max(8, tile_size - overlap)
    accumulator = torch.zeros((3, original_height, original_width), dtype=torch.float32)
    weights = torch.zeros((1, original_height, original_width), dtype=torch.float32)
    y_values = tile_origins(original_height, tile_size, stride)
    x_values = tile_origins(original_width, tile_size, stride)
    for y in y_values:
        for x in x_values:
            patch = condition[:, y : y + tile_size, x : x + tile_size]
            patch_height = int(patch.shape[1])
            patch_width = int(patch.shape[2])
            padded = pad_condition_to_unet_size(patch, torch).unsqueeze(0).to(device)
            prediction = model(padded)[0][:, :patch_height, :patch_width].clamp(0, 1).cpu()
            blend = tile_blend_weights(
                patch_height,
                patch_width,
                y=y,
                x=x,
                original_height=original_height,
                original_width=original_width,
                overlap=overlap,
                torch=torch,
            )
            accumulator[:, y : y + patch_height, x : x + patch_width] += prediction * blend
            weights[:, y : y + patch_height, x : x + patch_width] += blend
    weights = torch.clamp(weights, min=1.0)
    output = accumulator.div(weights).clamp(0, 1).mul(255).byte().permute(1, 2, 0).numpy()
    return output


def should_try_direct_inference(height: int, width: int) -> bool:
    if os.environ.get("AI_PAINTER_FORCE_TILED") == "1":
        return False
    max_pixels = int(os.environ.get("AI_PAINTER_DIRECT_INFERENCE_MAX_PIXELS", str(1024 * 1024)))
    return height * width <= max_pixels


def try_direct_inference(
    model,
    condition,
    *,
    device,
    torch,
    original_height: int,
    original_width: int,
):
    try:
        padded = pad_condition_to_unet_size(condition, torch).unsqueeze(0).to(device)
        prediction = model(padded)[0][:, :original_height, :original_width]
        return prediction.clamp(0, 1).mul(255).byte().cpu().permute(1, 2, 0).numpy()
    except RuntimeError as error:
        if "out of memory" not in str(error).lower():
            raise
        if str(device).startswith("cuda"):
            torch.cuda.empty_cache()
        return None


def tile_blend_weights(
    height: int,
    width: int,
    *,
    y: int,
    x: int,
    original_height: int,
    original_width: int,
    overlap: int,
    torch,
):
    min_weight = 0.08
    y_weight = torch.ones((height,), dtype=torch.float32)
    x_weight = torch.ones((width,), dtype=torch.float32)
    ramp_height = min(overlap, height)
    ramp_width = min(overlap, width)
    if y > 0 and ramp_height > 1:
        y_weight[:ramp_height] = torch.linspace(min_weight, 1.0, ramp_height)
    if y + height < original_height and ramp_height > 1:
        y_weight[-ramp_height:] = torch.minimum(
            y_weight[-ramp_height:],
            torch.linspace(1.0, min_weight, ramp_height),
        )
    if x > 0 and ramp_width > 1:
        x_weight[:ramp_width] = torch.linspace(min_weight, 1.0, ramp_width)
    if x + width < original_width and ramp_width > 1:
        x_weight[-ramp_width:] = torch.minimum(
            x_weight[-ramp_width:],
            torch.linspace(1.0, min_weight, ramp_width),
        )
    return (y_weight.view(1, height, 1) * x_weight.view(1, 1, width)).clamp(min=min_weight)


def tile_origins(size: int, tile_size: int, stride: int) -> list[int]:
    if size <= tile_size:
        return [0]
    origins = list(range(0, max(1, size - tile_size + 1), stride))
    last = size - tile_size
    if origins[-1] != last:
        origins.append(last)
    return origins
