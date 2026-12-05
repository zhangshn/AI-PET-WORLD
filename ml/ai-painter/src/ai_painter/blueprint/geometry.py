from collections.abc import Callable
from math import hypot


def build_box_polygon(
    polygon: Callable[[str, str, list[list[int]], int], dict[str, object]],
    item_id: str, item_type: str, x: int, y: int, width: int, height: int, layer: int,
) -> dict[str, object]:
    inset = max(1, min(4, width // 6, height // 6))
    return polygon(item_id, item_type, [
        [x + inset, y], [x + width - inset, y], [x + width, y + inset],
        [x + width, y + height - inset], [x + width - inset, y + height],
        [x + inset, y + height], [x, y + height - inset], [x, y + inset],
    ], layer)


def build_depth_polygon(
    polygon: Callable[[str, str, list[list[int]], int], dict[str, object]],
    item_id: str, points: list[list[int]], value: int, layer: int,
) -> dict[str, object]:
    item = polygon(item_id, "depth", points, layer)
    item["depthValue"] = value
    return item


def offset_polyline(points: list[list[int]], distance: float) -> tuple[list[list[int]], list[list[int]]]:
    left: list[list[int]] = []
    right: list[list[int]] = []
    for index, (x, y) in enumerate(points):
        before = points[max(0, index - 1)]
        after = points[min(len(points) - 1, index + 1)]
        dx, dy = after[0] - before[0], after[1] - before[1]
        length = hypot(dx, dy) or 1.0
        nx, ny = -dy / length * distance, dx / length * distance
        left.append([round(x + nx), round(y + ny)])
        right.append([round(x - nx), round(y - ny)])
    return left, right
