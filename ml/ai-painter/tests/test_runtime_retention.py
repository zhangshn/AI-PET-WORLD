"""Pre-clear snapshots must keep source data and archive storage disjoint."""
from contextlib import chdir
from datetime import datetime, timezone
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from ai_painter.runtime_retention import preserve_runtime_dir_before_clear


class RuntimeRetentionTests(unittest.TestCase):
    def test_runtime_ancestors_and_history_cannot_be_cleared(self):
        with TemporaryDirectory() as temp, chdir(temp):
            runtime = Path(".runtime/ai-painter")
            archive = runtime / "training-run-history"
            saved = archive / "pre-clear" / "old"
            saved.mkdir(parents=True)
            (saved / "data").write_bytes(b"old")
            with patch("shutil.copytree") as copy:
                for target in (Path.cwd(), runtime.parent, runtime, archive, saved.parent, saved):
                    with self.subTest(target=target), self.assertRaises(ValueError):
                        preserve_runtime_dir_before_clear(target, "test")
                copy.assert_not_called()
            self.assertEqual((saved / "data").read_bytes(), b"old")

    def test_normal_snapshots_preserve_bytes_and_other_roots_keep_their_contract(self):
        with TemporaryDirectory() as temp, chdir(temp):
            target = Path(".runtime/ai-painter/run/output")
            target.mkdir(parents=True)
            (target / "sample.bin").write_bytes(b"first")
            with patch("ai_painter.runtime_retention.datetime") as clock:
                clock.now.return_value = datetime(2026, 1, 1, tzinfo=timezone.utc)
                first = preserve_runtime_dir_before_clear(target, "test")
                (target / "sample.bin").write_bytes(b"second")
                second = preserve_runtime_dir_before_clear(target, "test")
            self.assertFalse(first.is_absolute())
            self.assertNotEqual(first, second)
            self.assertEqual((first / "sample.bin").read_bytes(), b"first")
            self.assertEqual((second / "sample.bin").read_bytes(), b"second")
            self.assertEqual((target / "sample.bin").read_bytes(), b"second")
            other = Path("other")
            other.mkdir()
            self.assertIsNone(preserve_runtime_dir_before_clear(other, "test"))
            self.assertIsNone(preserve_runtime_dir_before_clear(Path("missing"), "test"))
