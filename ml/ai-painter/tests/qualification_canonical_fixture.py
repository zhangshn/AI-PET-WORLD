"""Read the canonical program as data for historical CPU identity tests."""
import json
from pathlib import Path
import subprocess


def read_canonical_fixture(root: Path, node: Path, binding: dict) -> bytes:
    script = (
        "import {readQualificationCanonicalFixture as read} "
        "from './scripts/tests/helpers/qualification-canonical-fixture.mjs';"
        "process.stdout.write(read(process.cwd(), JSON.parse(process.argv[1])).bytes)"
    )
    return subprocess.run(
        [str(node), "--input-type=module", "-e", script, json.dumps(binding)],
        cwd=root, capture_output=True, timeout=20, check=True,
    ).stdout
