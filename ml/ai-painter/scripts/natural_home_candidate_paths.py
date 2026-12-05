"""Resolve natural-home sample and archived candidate references."""
from hashlib import sha256
from pathlib import Path, PureWindowsPath


def validate_sample_id(sample_id: str) -> None:
    relative = PureWindowsPath(sample_id)
    if not relative.parts or relative.anchor or ".." in relative.parts or ":" in sample_id:
        raise ValueError(f"invalid curriculum sample path: {sample_id!r}")


def checked_sample_path(root: Path, sample_id: str) -> Path:
    validate_sample_id(sample_id)
    candidate = root / sample_id
    resolved = candidate.resolve()
    parent = root.resolve()
    if resolved == parent or not resolved.is_relative_to(parent):
        raise ValueError(f"sample path leaves its dataset: {sample_id!r}")
    return candidate


def candidate_reference(value: str) -> str:
    """Translate the archived project runtime prefix without opening the former drive."""
    historical = PureWindowsPath(value)
    former_runtime = PureWindowsPath("F:/ai-pet-world/.runtime/ai-painter")
    if not historical.is_relative_to(former_runtime):
        return value
    relative = historical.relative_to(former_runtime)
    runtime = (Path(__file__).resolve().parents[3] / ".runtime/ai-painter").resolve()
    return str(checked_sample_path(runtime, relative.as_posix()))


def read_candidate_image(reference: str, expected: str | None, sample_id: str) -> tuple[Path, bytes]:
    location = candidate_reference(reference)
    if location != reference and not expected:
        raise ValueError(f"relocated generated image lacks sourceSha256: {sample_id}")
    path = Path(location)
    data = path.read_bytes()
    if expected is not None and sha256(data).hexdigest() != expected:
        raise ValueError(f"generated image differs from sourceSha256: {sample_id}")
    return path, data
