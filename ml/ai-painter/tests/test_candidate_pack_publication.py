"""A failed dataset installation must preserve the previously published directory."""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / "scripts"))
from natural_home_dataset_publication import dataset_output


class DatasetPublicationTests(unittest.TestCase):
    def test_failed_install_restores_the_old_directory(self):
        with TemporaryDirectory() as tmp:
            target = Path(tmp).resolve() / "pack"
            target.mkdir()
            marker = "safe-candidate-pack.json"
            (target / marker).write_bytes(b"prior")
            original_rename = Path.rename
            def fail_install(source, dest):
                if source.name == "output" and dest == target:
                    raise OSError("install unavailable")
                return original_rename(source, dest)
            with patch.object(Path, "rename", fail_install), self.assertRaisesRegex(OSError, "install unavailable"):
                with dataset_output(target, force=True, marker=marker, reason="test") as stage:
                    (stage / marker).write_bytes(b"next")
            self.assertEqual((target / marker).read_bytes(), b"prior")

    def test_unrelated_files_in_an_unrecognized_directory_stay_in_place(self):
        with TemporaryDirectory() as tmp:
            target = Path(tmp).resolve() / "other"
            target.mkdir()
            (target / "notes").write_bytes(b"untouched")
            with self.assertRaisesRegex(ValueError, "safe-candidate-pack.json"):
                with dataset_output(target, force=True, marker="safe-candidate-pack.json", reason="test"):
                    self.fail("unrecognized output must not be rebuilt")
            self.assertEqual((target / "notes").read_bytes(), b"untouched")


if __name__ == "__main__":
    unittest.main()
