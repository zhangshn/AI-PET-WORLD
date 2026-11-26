"""Filesystem-only checkpoint publication failures; no torch/model calls."""
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "ml/ai-painter/src"))
from ai_painter.training import checkpoint


class CheckpointReplacePreservationTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="checkpoint-preservation-")
        self.root = Path(temporary.name).resolve()
        self.assertEqual(self.root.parent, Path(tempfile.gettempdir()).resolve())
        self.addCleanup(temporary.cleanup)
        self.source = self.root / "candidate.tmp"
        self.target = self.root / "checkpoint.pt"
        self.source.write_bytes(b"complete new checkpoint")
        self.target.write_bytes(b"previous good checkpoint")

    def test_final_permission_failure_keeps_previous_and_staged_bytes(self):
        retry_error = PermissionError("destination busy")
        final_error = PermissionError("still busy on final replacement")
        with patch.object(checkpoint.os, "replace", side_effect=retry_error) as replace, \
                patch.object(checkpoint.time, "sleep") as sleep, \
                patch.object(Path, "replace", side_effect=final_error) as final:
            with self.assertRaises(PermissionError) as raised:
                checkpoint.replace_with_retry(self.source, self.target)
        self.assertIs(raised.exception, final_error)
        self.assertEqual(replace.call_count, 8)
        self.assertEqual(final.call_count, 1)
        self.assertEqual([call.args[0] for call in sleep.call_args_list],
                         [0.15 * (attempt + 1) for attempt in range(8)])
        self.assertEqual(self.target.read_bytes(), b"previous good checkpoint")
        self.assertEqual(self.source.read_bytes(), b"complete new checkpoint")

    def test_successful_final_replace_has_no_missing_destination_window(self):
        real_replace = checkpoint.os.replace
        observations = []

        def final(source, target):
            observations.append(target.read_bytes())
            real_replace(source, target)
            return target

        with patch.object(checkpoint.os, "replace", side_effect=PermissionError("busy")), \
                patch.object(checkpoint.time, "sleep"), \
                patch.object(Path, "replace", final):
            checkpoint.replace_with_retry(self.source, self.target)
        self.assertEqual(observations, [b"previous good checkpoint"])
        self.assertEqual(self.target.read_bytes(), b"complete new checkpoint")
        self.assertFalse(self.source.exists())

    def test_successful_retry_preserves_old_file_until_atomic_replacement(self):
        real_replace = checkpoint.os.replace
        observations = []

        def replace(source, target):
            observations.append(target.read_bytes())
            if len(observations) < 3:
                raise PermissionError("temporarily busy")
            return real_replace(source, target)

        with patch.object(checkpoint.os, "replace", side_effect=replace), \
                patch.object(checkpoint.time, "sleep") as sleep, \
                patch.object(Path, "replace", side_effect=AssertionError("unexpected fallback")):
            checkpoint.replace_with_retry(self.source, self.target)
        self.assertEqual(observations, [b"previous good checkpoint"] * 3)
        self.assertEqual(sleep.call_count, 2)
        self.assertEqual(self.target.read_bytes(), b"complete new checkpoint")
        self.assertFalse(self.source.exists())

    def test_first_attempt_success_replaces_without_retry_or_unlink(self):
        with patch.object(checkpoint.time, "sleep", side_effect=AssertionError("unexpected retry")), \
                patch.object(Path, "unlink", side_effect=AssertionError("unexpected delete")):
            checkpoint.replace_with_retry(self.source, self.target)
        self.assertEqual(self.target.read_bytes(), b"complete new checkpoint")
        self.assertFalse(self.source.exists())

    def test_nonpermission_error_is_not_retried_or_replaced(self):
        error = OSError("disk I/O failure")
        with patch.object(checkpoint.os, "replace", side_effect=error) as replace, \
                patch.object(checkpoint.time, "sleep", side_effect=AssertionError("unexpected retry")):
            with self.assertRaises(OSError) as raised:
                checkpoint.replace_with_retry(self.source, self.target)
        self.assertIs(raised.exception, error)
        self.assertEqual(replace.call_count, 1)
        self.assertEqual(self.target.read_bytes(), b"previous good checkpoint")
        self.assertEqual(self.source.read_bytes(), b"complete new checkpoint")

    def test_final_failure_without_previous_destination_retains_candidate(self):
        self.target.unlink()
        error = PermissionError("directory busy")
        with patch.object(checkpoint.os, "replace", side_effect=error), \
                patch.object(checkpoint.time, "sleep"), \
                patch.object(Path, "replace", side_effect=error):
            with self.assertRaises(PermissionError) as raised:
                checkpoint.replace_with_retry(self.source, self.target)
        self.assertIs(raised.exception, error)
        self.assertFalse(self.target.exists())
        self.assertEqual(self.source.read_bytes(), b"complete new checkpoint")

    def test_save_failure_keeps_previous_checkpoint_and_actual_staged_file(self):
        serialized = []

        def save(payload, staged):
            serialized.append(payload)
            staged.write_bytes(b"serialized test payload")

        error = PermissionError("publication denied")
        state = SimpleNamespace(state_dict=lambda: {"test": "metadata"})
        with patch.object(checkpoint, "require_torch", return_value=SimpleNamespace(save=save)), \
                patch.object(checkpoint.os, "replace", side_effect=error), \
                patch.object(checkpoint.time, "sleep"), \
                patch.object(Path, "replace", side_effect=error):
            with self.assertRaises(PermissionError) as raised:
                checkpoint.save_checkpoint(self.target, model=state, optimizer=state,
                                           epoch=2, step=3, loss=0.5, config={"test": True})
        self.assertIs(raised.exception, error)
        self.assertEqual(self.target.read_bytes(), b"previous good checkpoint")
        staged = list(self.root.glob("checkpoint.pt.*.tmp"))
        self.assertEqual(len(staged), 1)
        self.assertEqual(staged[0].read_bytes(), b"serialized test payload")
        self.assertEqual(serialized[0]["schemaVersion"], "ai-painter-checkpoint-v0")
        self.assertEqual((serialized[0]["epoch"], serialized[0]["step"]), (2, 3))

    def test_save_success_publishes_and_consumes_only_its_staged_file(self):
        def save(payload, staged):
            staged.write_bytes(b"serialized test payload")

        state = SimpleNamespace(state_dict=lambda: {})
        with patch.object(checkpoint, "require_torch", return_value=SimpleNamespace(save=save)):
            checkpoint.save_checkpoint(self.target, model=state, optimizer=state,
                                       epoch=0, step=0, loss=0, config={})
        self.assertEqual(self.target.read_bytes(), b"serialized test payload")
        self.assertEqual(list(self.root.glob("checkpoint.pt.*.tmp")), [])
        self.assertEqual(self.source.read_bytes(), b"complete new checkpoint")


if __name__ == "__main__":
    unittest.main()
