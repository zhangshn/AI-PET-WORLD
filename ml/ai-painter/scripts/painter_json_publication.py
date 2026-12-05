"""Publish complete Painter reports and create one-time receipts on the same filesystem."""
import errno
import json
import os
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4


def read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


@contextmanager
def _release_after(action, operation, pending):
    try:
        yield
    except BaseException as primary:
        try:
            action()
        except BaseException as secondary:
            try:
                detail = str(secondary)
            except BaseException:
                detail = "(error text unavailable)"
            BaseException.add_note(primary, f"{operation} {pending}: {type(secondary).__name__}: {detail}")
        raise
    else:
        action()


@contextmanager
def _staged_json(path, value, *, newline, creation_mode, sync):
    path.parent.mkdir(parents=True, exist_ok=True)
    pending = path.with_name(f".painter-{uuid4().hex}.tmp")
    descriptor = os.open(pending, os.O_WRONLY | os.O_CREAT | os.O_EXCL, creation_mode)
    with _release_after(lambda: pending.unlink(missing_ok=True), "remove staging file", pending):
        with _release_after(lambda: os.close(descriptor), "close staging descriptor", pending):
            # The descriptor has one owner even when constructing the text stream fails.
            stream = os.fdopen(descriptor, "w", encoding="utf-8", newline=newline, closefd=False)
            with _release_after(stream.close, "close staging stream", pending):
                json.dump(value, stream, ensure_ascii=False, indent=2)
                stream.write("\n")
                if sync:
                    stream.flush()
                    os.fsync(descriptor)
        yield pending


def write_json_exclusive(path: Path, value, *, newline=None, creation_mode=0o777) -> None:
    if os.path.lexists(path):
        raise FileExistsError(errno.EEXIST, os.strerror(errno.EEXIST), str(path))

    with _staged_json(path, value, newline=newline, creation_mode=creation_mode, sync=True) as pending:
        # Both operations publish on the same filesystem and reject an existing destination.
        if os.name == "nt":
            os.rename(pending, path)
        else:
            os.link(pending, path)


def write_ticket_consumption(value: Path, payload) -> None:
    """Preserve the value/payload keyword interface of the qualification runners."""
    write_json_exclusive(value, payload)


def write_json_atomic(path: Path, value, *, newline=None, sync=False) -> None:
    with _staged_json(path, value, newline=newline, creation_mode=0o666, sync=sync) as pending:
        # Concurrent Windows replacements may briefly hold a handle that prevents renaming.
        for attempt in range(4):
            try:
                os.replace(pending, path)
                return
            except PermissionError as error:
                if attempt == 3 or getattr(error, "winerror", None) not in (5, 32, 33):
                    raise
                time.sleep(0.01 * (2 ** attempt))


def write_synced_report(path: Path, value) -> None:
    write_json_atomic(path, value, newline="\n", sync=True)


def write_atomic(value: Path, payload) -> None:
    """Preserve the value/payload keywords of the synchronized report writers."""
    write_synced_report(value, payload)
