"""Pixel statistics and patch coordinates shared by local-detail tools."""
from __future__ import annotations

import numpy as np


def edge_magnitude(image: np.ndarray) -> np.ndarray:
    horizontal = np.abs(image[:, 1:, :] - image[:, :-1, :]).mean(axis=2)
    vertical = np.abs(image[1:, :, :] - image[:-1, :, :]).mean(axis=2)
    height = min(horizontal.shape[0], vertical.shape[0])
    width = min(horizontal.shape[1], vertical.shape[1])
    return (horizontal[:height, :width] + vertical[:height, :width]) * 0.5


def style_vector(target: np.ndarray, focus: np.ndarray) -> list[float]:
    if not np.any(focus):
        focus = np.ones(target.shape[:2], dtype=bool)
    pixels = target[focus]
    mean = pixels.mean(axis=0)
    std = pixels.std(axis=0)
    edges = edge_magnitude(target)
    edge_focus = focus[: edges.shape[0], : edges.shape[1]]
    edge_density = float(np.mean(edges[edge_focus] > 0.08)) if np.any(edge_focus) else 0.0
    contrast = float(np.mean(np.abs(pixels - mean)))
    values = [*mean.tolist(), *std.tolist(), edge_density, contrast]
    return [round(float(max(0.0, min(1.0, value))), 6) for value in values]


def patch_origins(focus: np.ndarray, patch_size: int, stride: int) -> list[tuple[int, int]]:
    height, width = focus.shape
    origins: list[tuple[int, int]] = []
    ys = list(range(0, max(1, height - patch_size + 1), stride))
    xs = list(range(0, max(1, width - patch_size + 1), stride))
    if ys[-1] != height - patch_size:
        ys.append(height - patch_size)
    if xs[-1] != width - patch_size:
        xs.append(width - patch_size)
    for y in ys:
        for x in xs:
            if int(np.count_nonzero(focus[y : y + patch_size, x : x + patch_size])) > 0:
                origins.append((x, y))
    return origins


def choose_patch_origins(focus: np.ndarray, forbidden: np.ndarray, patch_size: int, limit: int) -> list[tuple[int, int]]:
    height, width = focus.shape
    stride = patch_size // 2
    grid: list[tuple[int, int, int]] = []
    for y in range(0, max(1, height - patch_size + 1), stride):
        for x in range(0, max(1, width - patch_size + 1), stride):
            focus_count = int(np.count_nonzero(focus[y : y + patch_size, x : x + patch_size]))
            forbidden_count = int(np.count_nonzero(forbidden[y : y + patch_size, x : x + patch_size]))
            if focus_count >= 12 and forbidden_count == 0:
                grid.append((focus_count, x, y))
    grid.sort(key=lambda item: (-item[0], item[2], item[1]))
    selected: list[tuple[int, int]] = []
    for _score, x, y in grid:
        if all(abs(x - sx) + abs(y - sy) >= patch_size // 2 for sx, sy in selected):
            selected.append((x, y))
        if len(selected) >= limit:
            break
    return selected
