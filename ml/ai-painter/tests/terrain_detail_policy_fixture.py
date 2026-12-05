"""Read the original retired terrain policy for the CPU rejection tests."""
import hashlib
import os
from pathlib import Path


def read_original_terrain_policy():
    project = Path(__file__).resolve().parents[3]
    default_root = Path("D:/AI-PET-WORLD-DATA") if os.name == "nt" else project / ".ai-pet-world-data"
    data_root = Path(os.environ.get("AI_PET_WORLD_DATA_ROOT", default_root))
    if not data_root.is_absolute():
        raise ValueError("The archive data root must be absolute")
    original = (
        data_root / "cold/runs/retired-v7-config-and-historical-contracts-20261205/originals"
        / "data/ai-painter/system-governance/ai-painter-terrain-detail-weight-quality-execution-policy-v1.json"
    )
    raw = original.read_bytes()
    if hashlib.sha256(raw).hexdigest() != "0695a6f736236a278b82cb561dbcb1adf3e0830cda989867fbaeb4039dff7e29":
        raise ValueError(f"Historical terrain execution policy SHA-256 mismatch: {original}")
    return raw
