"""Publication safety for the three natural-home curriculum builders."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from natural_home_curriculum_io import curriculum_output


class CurriculumPublicationTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        base = Path(temporary.name)
        self.source = base / "source"
        self.source.mkdir()
        self.output = base / "published"
        self.output.mkdir()
        self.summary = self.output / "summary.json"
        self.original = json.dumps({
            "schemaVersion": "natural-home-local-detail-visual-curriculum-dataset-v1",
            "status": "completed",
        }).encode()
        self.summary.write_bytes(self.original)

    def test_failed_build_preserves_previous_dataset_and_releases_workspace(self):
        with self.assertRaisesRegex(ValueError, "bad sample"):
            with curriculum_output(self.source, self.output) as stage:
                (stage / "partial").write_text("partial")
                raise ValueError("bad sample")
        self.assertEqual(self.summary.read_bytes(), self.original)
        with curriculum_output(self.source, self.output) as stage:
            (stage / "summary.json").write_text("replacement")
        self.assertEqual(self.summary.read_text(), "replacement")

    def test_publish_failure_restores_previous_directory(self):
        rename = Path.rename
        published = self.output.resolve()

        def fail_publish(path, destination):
            if path.name == "output" and destination == published:
                raise OSError("publish failed")
            return rename(path, destination)

        with patch.object(Path, "rename", fail_publish), self.assertRaisesRegex(OSError, "publish failed"):
            with curriculum_output(self.source, self.output) as stage:
                (stage / "summary.json").write_bytes(b'{"status":"replacement"}')
        self.assertEqual(self.summary.read_bytes(), self.original)

    def test_overlap_foreign_destination_and_concurrent_update_preserve_files(self):
        for output in (self.source, self.source.parent, self.source / "grass" / "samples"):
            with self.subTest(output=output), self.assertRaises(ValueError):
                with curriculum_output(self.source, output):
                    self.fail("overlap accepted")
        with self.assertRaisesRegex(RuntimeError, "changed during preparation"):
            with curriculum_output(self.source, self.output) as first:
                (first / "summary.json").write_bytes(self.original)
                with curriculum_output(self.source, self.output) as second:
                    (second / "summary.json").write_bytes(self.original)
        self.assertEqual(self.summary.read_bytes(), self.original)
        (self.output / "personal.txt").write_bytes(b"keep")
        with self.assertRaises(ValueError):
            with curriculum_output(self.source, self.output):
                self.fail("foreign file accepted")
        self.assertEqual((self.output / "personal.txt").read_bytes(), b"keep")
