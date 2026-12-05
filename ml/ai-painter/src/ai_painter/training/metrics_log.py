"""Write newline-delimited training metrics in the trainer's existing JSON format."""
import json
import os
from pathlib import Path


def append_metric(path: Path, value: dict[str, object], *, ensure_ascii: bool = False) -> None:
    line = json.dumps(value, ensure_ascii=ensure_ascii, allow_nan=False)
    encoded = (line + os.linesep).encode("utf-8")
    with path.open("ab") as stream:
        stream.write(encoded)


def append_ascii_metric(path: Path, value: dict[str, object]) -> None:
    append_metric(path, value, ensure_ascii=True)
