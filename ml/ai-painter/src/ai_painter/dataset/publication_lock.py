from contextlib import contextmanager
from pathlib import Path
import sqlite3


@contextmanager
def publication_lock(state: Path):
    # BEGIN IMMEDIATE serializes writers across processes. The OS releases the
    # SQLite lock even if a process exits without unwinding this context.
    state.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(state / "publication.sqlite", timeout=5)
    try:
        connection.execute("BEGIN IMMEDIATE")
        yield
    finally:
        connection.close()


def world_sample_write_lock(world: Path):
    """Coordinate V1 review, migration and relabel writes across a directory switch."""
    return publication_lock(world.parent / ".v1-sample-write-state" / world.name)
