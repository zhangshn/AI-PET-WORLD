"""Sample identities, variant ordering and JSON output for natural-home datasets."""
import json
from pathlib import Path


_VARIANT_ORDER = {
    "copy": 0, "hflip": 1, "shift-northwest": 2, "shift-southeast": 3,
    "remix-water-rock": 4, "remix-road-tree": 5,
}


def unique_sample_ids(values: list[str]) -> list[str]:
    return list(dict.fromkeys(values))


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def variant_id(sample_id: str) -> str:
    _, separator, variant = sample_id.partition("__v28-")
    return variant if separator else "source"


def variant_sort_key(sample_id: str) -> tuple[int, str]:
    variant = variant_id(sample_id)
    return _VARIANT_ORDER.get(variant, 99), variant


def read_index(path: Path) -> list[str]:
    data = json.loads(path.read_text(encoding="utf-8"))
    ids = data.get("sampleIds")
    if not isinstance(ids, list) or not all(isinstance(value, str) for value in ids):
        raise ValueError(f"invalid index: {path}")
    return ids


def index_payload(split: str, sample_ids: list[str]) -> dict:
    return {"schemaVersion": "dataset-index-v1", "split": split, "sampleIds": sample_ids}


def write_index(root: Path, split: str, sample_ids: list[str], *, include_count: bool = False) -> None:
    data = index_payload(split, sample_ids)
    if include_count:
        data["count"] = len(sample_ids)
    write_json(root / "indexes" / f"{split}.json", data)


def write_counted_index(root: Path, split: str, sample_ids: list[str]) -> None:
    write_index(root, split, sample_ids, include_count=True)
