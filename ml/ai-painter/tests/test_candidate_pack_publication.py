"""Candidate packs must survive a failed or repeated rebuild through their CLI."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from PIL import Image

PROJECT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT / "scripts"))
from natural_home_candidate_pack import candidate_pack_output


def file_hashes(root):
    return {file.relative_to(root).as_posix(): hashlib.sha256(file.read_bytes()).hexdigest()
            for file in root.rglob("*") if file.is_file()}


class CandidatePackPublicationTests(unittest.TestCase):
    def check_command(self, root, version, kind, option):
        output = root / ".runtime" / "ai-painter" / f"v{version}"
        image = root / "input.png"
        Image.new("RGB", (4, 4), (30, 110, 220)).save(image)
        report = root / "input.json"
        row = {"sampleId": "tree-1", "score": 99, "strictPass": True, "failures": [],
               "status": "passed_for_next_training", "generated": str(image), "target": str(image)}
        report.write_text(json.dumps({"stageId": "test", "rows": [row]}), encoding="utf-8")
        script = PROJECT / "scripts" / f"build_natural_home_v{version}_{kind}_candidate_pack.py"
        command = [sys.executable, "-B", str(script), option, str(report), "--output-root", str(output),
                   "--min-safe-rows", "1", "--force"]
        if version == 76:
            command += ["--min-report-count", "1"]
        def run():
            return subprocess.run(command, cwd=root, capture_output=True, text=True, timeout=30,
                                  env={**os.environ, "PYTHONPATH": str(PROJECT / "src")})
        initial = run()
        self.assertEqual(initial.returncode, 0, initial.stderr)
        manifest = json.loads(initial.stdout)
        self.assertEqual(manifest["status"], "passed_for_next_stage")
        self.assertEqual(json.loads((output / "latest.json").read_bytes()), manifest)
        first = manifest["rows"][0]
        for key in ("target", "generated", "contactSheet"):
            self.assertTrue(Path(first[key]).is_relative_to(output))
            self.assertTrue(Path(first[key]).is_file())
        self.assertEqual(json.loads((Path(first["generated"]).parent / "latest.json").read_bytes()), first)
        self.assertEqual(Path(manifest["contactSheet"]), output / "contact-sheet.png")

        (output / "prior-note.txt").write_bytes(b"retained")
        before = file_hashes(output)
        report_bytes, image_bytes = report.read_bytes(), image.read_bytes()
        report.unlink()
        self.assertNotEqual(run().returncode, 0)
        self.assertEqual(file_hashes(output), before)
        report.write_bytes(report_bytes)
        image.write_bytes(b"incomplete")
        self.assertNotEqual(run().returncode, 0)
        self.assertEqual(file_hashes(output), before)
        image.write_bytes(image_bytes)
        repeated = run()
        self.assertEqual(repeated.returncode, 0, repeated.stderr)
        self.assertEqual(json.loads(repeated.stdout), manifest)
        archived = list((output.parent / "training-run-history" / "pre-clear").rglob("prior-note.txt"))
        self.assertEqual(len(archived), 1)
        self.assertEqual(file_hashes(archived[0].parent), before)
        self.assertFalse((output / "prior-note.txt").exists())

    def test_registered_pack_commands_preserve_previous_generation(self):
        for version, kind, option in [(51, "safe", "--v50-report"), (76, "consensus", "--quality-report")]:
            with self.subTest(version=version), TemporaryDirectory() as tmp:
                self.check_command(Path(tmp).resolve(), version, kind, option)

    def test_consensus_requires_distinct_reports_and_one_vote_per_sample(self):
        script = PROJECT / "scripts" / "build_natural_home_v76_consensus_candidate_pack.py"
        with TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            image = root / "input.png"
            Image.new("RGB", (4, 4)).save(image)
            row = {"sampleId": "tree", "score": 99, "status": "passed_for_next_training",
                   "generated": str(image), "target": str(image)}
            first, second = root / "one.json", root / "two.json"
            target = root / "pack"
            def publish(*reports):
                options = [arg for file in reports for arg in ("--quality-report", str(file))]
                return subprocess.run([sys.executable, "-B", str(script), *options, "--output-root",
                                       str(target), "--min-safe-rows", "1", "--force"], cwd=root,
                                      capture_output=True, text=True, timeout=30)
            report = {"sourceManifest": str(root / "source-1"), "rows": [row]}
            first.write_text(json.dumps(report))
            second.write_text(json.dumps({**report, "sourceManifest": str(root / "source-2")}))
            valid = publish(first, second)
            self.assertEqual(valid.returncode, 0, valid.stderr)
            self.assertEqual(json.loads(valid.stdout)["rows"][0]["consensusReportCount"], 2)
            before = file_hashes(target)
            second.write_text(json.dumps({**report, "contactSheet": "alternate-copy.png"}))
            self.assertIn("duplicate quality report source", publish(first, second).stderr)
            self.assertIn("duplicate quality report source", publish(first, first).stderr)
            first.write_text(json.dumps({"rows": [row]}))
            second.write_text(json.dumps({"rows": [row]}, indent=4))
            self.assertIn("duplicate quality report source", publish(first, second).stderr)
            first.write_text(json.dumps({"rows": [row, row]}))
            self.assertIn("duplicate sample", publish(first).stderr)
            self.assertEqual(file_hashes(target), before)

    def test_cli_recovers_a_process_exit_on_either_side_of_the_switch(self):
        child = """
import os, sys
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, sys.argv[1])
from natural_home_candidate_pack import candidate_pack_output
output, marker, boundary = Path(sys.argv[2]), sys.argv[3], sys.argv[4]
rename = Path.rename
def interrupted(source, destination):
    result = rename(source, destination)
    if source == output and boundary == 'archived' or destination == output and boundary == 'installed':
        os._exit(73)
    return result
with patch.object(Path, 'rename', interrupted):
    with candidate_pack_output(output, force=True, marker=marker, reason='test') as staged:
        (staged / marker).write_bytes(b'new')
"""
        for version, kind, option in [(51, "safe", "--v50-report"), (76, "consensus", "--quality-report")]:
            for boundary in ("archived", "installed"):
                with self.subTest(version=version, boundary=boundary), TemporaryDirectory() as tmp:
                    root = Path(tmp).resolve()
                    output = root / "pack"
                    output.mkdir()
                    marker = kind + "-candidate-pack.json"
                    (output / marker).write_bytes(b"old")
                    result = subprocess.run([sys.executable, "-B", "-c", child, str(PROJECT / "scripts"),
                                             str(output), marker, boundary], cwd=root, timeout=30)
                    self.assertEqual(result.returncode, 73)
                    previous = root / ".candidate-pack-state" / "pack" / "previous"
                    self.assertEqual((previous / marker).read_bytes(), b"old")
                    self.assertEqual(output.exists(), boundary == "installed")
                    script = PROJECT / "scripts" / f"build_natural_home_v{version}_{kind}_candidate_pack.py"
                    for mode in ([], ["--force"]):
                        # Missing input makes any successful readback attributable to recovery alone.
                        result = subprocess.run([sys.executable, "-B", str(script), option, str(root / "missing"),
                                                 "--output-root", str(output), *mode], cwd=root,
                                                capture_output=True, text=True, timeout=30)
                        self.assertIn("FileNotFoundError", result.stderr)
                        self.assertFalse(previous.exists())
                        self.assertEqual((output / marker).read_bytes(), b"old" if boundary == "archived" else b"new")
                        archives = list((root / ".candidate-pack-history").rglob(marker))
                        self.assertEqual([p.read_bytes() for p in archives], [] if boundary == "archived" else [b"old"])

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
                with candidate_pack_output(target, force=True, marker=marker, reason="test") as stage:
                    (stage / marker).write_bytes(b"next")
            self.assertEqual((target / marker).read_bytes(), b"prior")

    def test_unrelated_files_in_an_unrecognized_directory_stay_in_place(self):
        with TemporaryDirectory() as tmp:
            target = Path(tmp).resolve() / "other"
            target.mkdir()
            (target / "notes").write_bytes(b"untouched")
            with self.assertRaisesRegex(ValueError, "safe-candidate-pack.json"):
                with candidate_pack_output(target, force=True, marker="safe-candidate-pack.json", reason="test"):
                    self.fail("unrecognized output must not be rebuilt")
            self.assertEqual((target / "notes").read_bytes(), b"untouched")


if __name__ == "__main__":
    unittest.main()
