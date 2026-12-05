"""Isolate the source versions named by the parameter-88 CPU fixture's policy."""
import hashlib
import json
import re
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory


def _source_bytes(root, binding):
    logical = Path(binding["path"])
    expected = binding["sha256"]
    review = root / ".runtime/ai-painter/controller-repair-reviews"
    coordination = review / "fix-a69-20261014"
    candidates = (
        root / logical,
        review / "registry-publication-repair-024-20261024/baseline" / logical,
        coordination / "coordination-20261016/pre-preview-source-bytes" / (expected + ".txt"),
        coordination / "parameter88-review-20261016/synthetic-main-93pquwip" / logical,
    )
    for path in candidates:
        if path.is_file():
            raw = path.read_bytes()
            if hashlib.sha256(raw).hexdigest() == expected:
                return raw
    raise ValueError(f"parameter88 source unavailable for {logical}: expected {expected}")


def isolated_source_tree(case, root, policy_path, suite_file):
    policy_file = root / policy_path
    policy_bytes = policy_file.read_bytes()
    roots = (root / "ml/ai-painter/scripts", root / "ml/ai-painter/src")
    algorithms = set()
    replacements = {}
    for item in json.loads(policy_bytes)["sourceAlgorithmBindings"]:
        binding = item["binding"]
        logical = Path(binding["path"])
        target = (root / logical).resolve()
        if (logical.anchor or ".." in logical.parts or not any(target.is_relative_to(r) for r in roots)
                or target.suffix != ".py" or target.stem != item["role"]
                or not re.fullmatch(r"[0-9a-f]{64}", binding["sha256"])):
            raise ValueError(f"invalid parameter88 algorithm binding: {logical}")
        algorithms.add(target)
        if not target.is_file() or hashlib.sha256(target.read_bytes()).hexdigest() != binding["sha256"]:
            replacements[target] = _source_bytes(root, binding)
    if not replacements:
        return None

    temporary = TemporaryDirectory(prefix="parameter88-source-")
    case.addClassCleanup(temporary.cleanup)
    dest = Path(temporary.name)
    # Copy the modules actually imported by the current diagnostic. Override only
    # the algorithms for which its policy specifies exact source bytes.
    files = {Path(__file__).resolve(), Path(suite_file).resolve()}
    for module in tuple(sys.modules.values()):
        origin = getattr(module, "__file__", None)
        if origin:
            source = Path(origin).resolve()
            if source.suffix == ".py" and any(source.is_relative_to(r) for r in roots):
                files.add(source)
    for source in files | algorithms:
        target = dest / source.relative_to(root)
        target.parent.mkdir(parents=True, exist_ok=True)
        if source in replacements:
            target.write_bytes(replacements[source])
        else:
            shutil.copyfile(source, target)
    target = dest / policy_path
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(policy_bytes)
    return dest
