from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import re
import shutil
from tempfile import mkdtemp


def preserve_runtime_dir_before_clear(target: Path, reason: str) -> Path | None:
    target = Path(target)
    if not target.exists() or not target.is_dir():
        return None

    runtime_root = Path(".runtime") / "ai-painter"
    source = target.resolve()
    runtime = runtime_root.resolve()
    history = runtime / "training-run-history"
    if runtime.is_relative_to(source) or source.is_relative_to(history):
        raise ValueError(f"cannot clear the runtime root or its retained history: {target}")
    if not source.is_relative_to(runtime):
        return None
    archive_parent = history / "pre-clear"
    if archive_parent.resolve() != archive_parent:
        raise ValueError(f"runtime archive directory is redirected: {archive_parent}")
    relative = source.relative_to(runtime)

    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%S-%fZ")
    parent = runtime_root / "training-run-history" / "pre-clear"
    parent.mkdir(parents=True, exist_ok=True)
    backup_root = parent / Path(mkdtemp(prefix=f"{stamp}-{_safe_segment(reason)}-", dir=parent)).name
    backup_dir = backup_root / relative
    backup_dir.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(target, backup_dir)
    return backup_dir


def _safe_segment(value: str) -> str:
    segment = re.sub(r"[^a-zA-Z0-9._-]+", "-", value).strip("-")
    return segment or "training-output"
