"""Image rendering and replacement of natural-home candidate packs."""
from contextlib import contextmanager
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sqlite3
import stat
from tempfile import TemporaryDirectory
from typing import Any
from uuid import uuid4

from PIL import Image, ImageDraw


CANVAS_WIDTH = 256
CANVAS_HEIGHT = 192


def build_pair_sheet(target_path: Path, generated_path: Path, sample_id: str, output_path: Path) -> None:
    sheet = Image.new("RGB", (CANVAS_WIDTH * 2 + 24, CANVAS_HEIGHT + 34), "#071510")
    draw = ImageDraw.Draw(sheet)
    draw.text((8, 6), sample_id[:62], fill="#dff8e6")
    with Image.open(target_path) as target, Image.open(generated_path) as generated:
        sheet.paste(target.convert("RGB"), (8, 34))
        sheet.paste(generated.convert("RGB"), (CANVAS_WIDTH + 16, 34))
    sheet.save(output_path)


def render_candidate_sheet(rows: list[dict[str, Any]], output_path: Path, *, label: str) -> Path:
    gap = 12
    label_height = 34
    columns = 4
    cell_w = CANVAS_WIDTH
    cell_h = CANVAS_HEIGHT + label_height
    rows_count = max(1, math.ceil(len(rows) / columns))
    sheet = Image.new("RGB", (columns * cell_w + (columns + 1) * gap, rows_count * cell_h + (rows_count + 1) * gap), "#071510")
    draw = ImageDraw.Draw(sheet)
    for index, row in enumerate(rows):
        col = index % columns
        line = index // columns
        x = gap + col * (cell_w + gap)
        y = gap + line * (cell_h + gap)
        draw.text((x, y), f"{index + 1:02d} {float(row.get('score', 0)):05.1f} {label}", fill="#79f2a6")
        draw.text((x, y + 15), str(row.get("sampleId", ""))[:36], fill="#dff8e6")
        with Image.open(str(row["generated"])) as image:
            sheet.paste(image.convert("RGB"), (x, y + label_height))
    sheet.save(output_path)
    return output_path


def safe_name(value: str) -> str:
    return "".join(ch if ch.isalnum() or ch in "-_." else "_" for ch in value)[:160]


def average(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def round_float(value: float) -> float:
    return round(float(value), 6)


def read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, value: dict[str, Any]) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def finalize_candidate_paths(rows: list[dict], staged: Path, target: Path, write_json) -> None:
    """Publish asset paths in both the per-sample JSON and the pack manifest."""
    for row in rows:
        latest = Path(row["generated"]).parent / "latest.json"
        for key in ("generated", "target", "contactSheet"):
            row[key] = str(target.resolve() / Path(row[key]).relative_to(staged))
        write_json(latest, row)


@contextmanager
def _publish_lock(state: Path):
    # BEGIN IMMEDIATE serializes writers across processes. The OS releases the
    # SQLite lock even if a process exits without unwinding this context.
    state.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(state / "publication.sqlite", timeout=5)
    try:
        connection.execute("BEGIN IMMEDIATE")
        yield
    finally:
        connection.close()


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


@contextmanager
def candidate_pack_output(target: Path, *, force: bool, marker: str, reason: str):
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
        if history.is_relative_to(target):
            raise ValueError(f"candidate output overlaps archive: {target}")
        relative = Path(target.name)

    state_root = target.parent / ".candidate-pack-state"
    if state_root.is_relative_to(target) or ".candidate-pack-state" in target.parts:
        raise ValueError(f"candidate output overlaps publication state: {target}")
    state = state_root / target.name
    previous = state / "previous"
    with _publish_lock(state):
        _finish_swap(target, previous, history, relative, reason, marker)
        original = _directory_identity(target)
        if not force:
            target.mkdir(exist_ok=True)
            yield target
            return
        if original is not None and any(target.iterdir()) and not (target / marker).is_file():
            raise ValueError(f"existing directory has no {marker}: {target}")

    with TemporaryDirectory(prefix="attempt-", dir=state) as work:
        staged = Path(work) / "output"
        staged.mkdir()
        yield staged
        if not (staged / marker).is_file():
            raise ValueError(f"completed candidate manifest missing: {marker}")
        with _publish_lock(state):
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
