"""Serialize and recover publication of locally prepared datasets."""
from contextlib import contextmanager
from datetime import datetime, timezone
import shutil
import stat
from tempfile import TemporaryDirectory
from uuid import uuid4
from pathlib import Path

from .publication_lock import publication_lock, world_sample_write_lock


def _directory_identity(directory: Path):
    try:
        info = directory.lstat()
    except FileNotFoundError:
        return None
    if not stat.S_ISDIR(info.st_mode) or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT:
        raise ValueError(f"ordinary candidate output directory required: {directory}")
    return info.st_dev, info.st_ino


def _finish_swap(target, previous, history, relative, reason, marker):
    if _directory_identity(previous) is None:
        return
    if _directory_identity(target) is None:
        previous.rename(target)
        return
    if not (target / marker).is_file():
        raise ValueError(f"cannot finish interrupted publication without manifest: {target}")
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%S-%fZ")
    archive = history / f"{stamp}-{reason}-{uuid4().hex}" / relative
    archive.parent.mkdir(parents=True, exist_ok=False)
    previous.rename(archive)


def _ordinary_entries(directory, names):
    for name in names:
        path = Path(directory) / name
        info = path.lstat()
        if (not (stat.S_ISDIR(info.st_mode) or stat.S_ISREG(info.st_mode))
                or getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT):
            raise ValueError(f"cannot merge a linked or special dataset entry: {path}")
    return set()


def dataset_output(target: Path, *, force: bool, marker: str, reason: str, validate_existing=None,
                   copy_existing: bool = False):
    """Recover the last switch before opening a new generation of the same pack."""
    if not reason or not all(ch.isalnum() or ch in "-_." for ch in reason) or not marker or Path(marker).name != marker:
        raise ValueError("invalid candidate pack archive label or manifest filename")
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    target = target.parent.resolve() / target.name
    if target.name in ("", ".", "..") or target in (Path.cwd(), *Path.cwd().parents):
        raise ValueError(f"refusing candidate output at a working directory or drive root: {target}")
    runtime = (Path.cwd() / ".runtime" / "ai-painter").resolve()
    history = runtime / "training-run-history" / "pre-clear"
    if target in history.parents or target.is_relative_to(history):
        raise ValueError(f"candidate output overlaps runtime history: {target}")
    if target.is_relative_to(runtime):
        relative = target.relative_to(runtime)
    else:
        history = target.parent / ".candidate-pack-history"
        if history.is_relative_to(target) or ".candidate-pack-history" in target.parts:
            raise ValueError(f"candidate output overlaps archive: {target}")
        relative = Path(target.name)

    state_root = target.parent / ".candidate-pack-state"
    if state_root.is_relative_to(target) or ".candidate-pack-state" in target.parts:
        raise ValueError(f"candidate output overlaps publication state: {target}")
    return _prepared_output(target, state_root / target.name, history, relative, marker, reason,
                            force=force, copy_existing=copy_existing, validate_existing=validate_existing)


@contextmanager
def _prepared_output(target, state, history, relative, marker, reason, *, force, copy_existing, validate_existing=None, staging_name="output"):
    previous = state / "previous"
    with publication_lock(state):
        _finish_swap(target, previous, history, relative, reason, marker)
        original = _directory_identity(target)
        if original is not None and validate_existing is not None:
            validate_existing(target)
        if not force:
            target.mkdir(exist_ok=True)
            yield target
            return
        if original is not None and not copy_existing and any(target.iterdir()) and not (target / marker).is_file():
            raise ValueError(f"existing directory has no {marker}: {target}")

    with TemporaryDirectory(prefix="attempt-", dir=state) as work:
        staged = Path(work) / staging_name
        if copy_existing and original is not None:
            with publication_lock(state):
                if _directory_identity(target) != original:
                    raise RuntimeError(f"candidate output changed before preparation: {target}")
                shutil.copytree(target, staged, symlinks=True, ignore=_ordinary_entries)
        else:
            staged.mkdir()
        yield staged
        if not (staged / marker).is_file():
            raise ValueError(f"completed candidate manifest missing: {marker}")
        with publication_lock(state):
            # Another publisher may have exited during this render.
            _finish_swap(target, previous, history, relative, reason, marker)
            if _directory_identity(target) != original:
                raise RuntimeError(f"candidate output changed during preparation: {target}")
            if original is not None:
                target.rename(previous)
            try:
                staged.rename(target)
            except BaseException as error:
                try:
                    _finish_swap(target, previous, history, relative, reason, marker)
                except OSError as restore_error:
                    error.add_note(f"prior pack retained at {previous}; recovery failed: {restore_error}")
                raise
            _finish_swap(target, previous, history, relative, reason, marker)


def _sample_state_directory(world: Path) -> Path:
    return world.parent / ".v1-sample-write-state" / world.name / "samples"


@contextmanager
def world_sample_transaction(world: Path):
    """Recover interrupted accepted-sample switches before enumerating the world."""
    with world_sample_write_lock(world):
        batch_previous = world.parent / ".candidate-pack-state" / world.name / "previous"
        if _directory_identity(batch_previous) is not None:
            with dataset_output(world, force=False, marker="engineering-batch-01.json", reason="engineering-batch-01"):
                pass
        state = _sample_state_directory(world)
        history = world.parent / ".v1-sample-history"
        for previous in state.glob("*/previous"):
            name = previous.parent.name
            _finish_swap(world / name, previous, history, Path(world.name, name), "v1-sample", "target.png")
        yield


def v1_sample_output(sample: Path):
    """Stage one accepted scene while the caller holds its world write lock."""
    world = sample.parent
    return _prepared_output(
        sample, _sample_state_directory(world) / sample.name, world.parent / ".v1-sample-history",
        Path(world.name, sample.name), "target.png", "v1-sample", force=True, copy_existing=True, staging_name=sample.name,
    )
