"""Read and publish the Stage 0 compilers' UTF-8 JSON configurations."""
from pathlib import Path

from painter_json_publication import read_json, write_json_exclusive


def write_exclusive(path: Path, value: dict) -> None:
    try:
        write_json_exclusive(path, value, newline="\n", creation_mode=0o666)
    except FileExistsError as error:
        raise FileExistsError(f"output already exists: {path}") from error
