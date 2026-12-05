"""Publish prepared natural-home scene datasets."""
import json
from pathlib import Path

from ai_painter.dataset.publication import dataset_output


def scene_dataset_output(source: Path, target: Path, *, marker: str, reason: str, accepts_manifest,
                        input_paths=None, existing_error=None, preserve_existing: bool = False):
    """Stage derived scene assets without replacing an input or an unrelated dataset."""
    source = source.resolve()
    output = target.parent.resolve() / target.name
    if input_paths is None:
        input_paths = (source / "accepted", source / "indexes", source / "dataset-manifest.json")
    for input_path in input_paths:
        resolved = input_path.resolve()
        if output.is_relative_to(resolved) or resolved.is_relative_to(output):
            raise ValueError(f"scene dataset output overlaps an input: {output}")

    def validate(directory: Path) -> None:
        if existing_error is not None:
            raise existing_error(f"output root already exists; pass --force to replace: {directory}")
        if not any(directory.iterdir()):
            return
        if preserve_existing and not (directory / marker).exists():
            return
        manifest = json.loads((directory / marker).read_text(encoding="utf-8"))
        if not isinstance(manifest, dict) or not accepts_manifest(manifest):
            raise ValueError(f"unexpected existing scene dataset: {directory}")

    return dataset_output(output, force=True, marker=marker, reason=reason, validate_existing=validate,
                          copy_existing=preserve_existing)
