"""Source bytes used by historical, synthetic same-call bridge tests."""
import hashlib
from pathlib import Path
from tempfile import TemporaryDirectory


def original_bytes(root: Path, archive: Path, logical: str, expected: str) -> bytes:
    current = root / logical
    if current.is_file():
        raw = current.read_bytes()
        if hashlib.sha256(raw).hexdigest() == expected:
            return raw
    archived = (archive / logical).read_bytes()
    if hashlib.sha256(archived).hexdigest() != expected:
        raise ValueError(f"historical source identity differs: {logical}")
    return archived


def prepare_source_tree(case, root, archive, bridge, reader):
    """Create the on-disk counterpart of this test's synthetic binding table."""
    temporary = TemporaryDirectory()
    case.addCleanup(temporary.cleanup)
    reader.root = Path(temporary.name)
    expected = dict(bridge.capture.SOURCE_BINDINGS)
    expected[bridge.PROFILE_SOURCE] = bridge.PROFILE_SHA
    programs = {}
    for index, logical in enumerate(sorted(set(bridge.REQUIRED) | expected.keys())):
        raw = (original_bytes(root, archive, logical, expected[logical])
               if logical in expected else (root / logical).read_bytes())
        target = reader.root / logical
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(raw)
        programs[str(index)] = reader.add(logical, raw)
    return programs
