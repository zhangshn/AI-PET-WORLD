import os
from pathlib import Path
import tempfile
import unittest

from ai_painter.training.metrics_log import append_ascii_metric, append_metric


class TrainingMetricsLogTests(unittest.TestCase):
    def test_each_wire_format_appends_a_complete_record(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "training-log.jsonl"
            append_metric(path, {"name": "海"})
            append_ascii_metric(path, {"name": "海"})
            lines = ['{"name": "海"}', '{"name": "\\u6d77"}', ""]
            self.assertEqual(path.read_bytes(), os.linesep.join(lines).encode("utf-8"))

    def test_nonfinite_metrics_preserve_the_previous_record(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "training-log.jsonl"
            for append in (append_metric, append_ascii_metric):
                for number in (float("inf"), float("-inf"), float("nan")):
                    with self.subTest(append=append.__name__, number=number):
                        path.write_bytes(b'{"epoch":1}\n')
                        with self.assertRaises(ValueError):
                            append(path, {"epoch": 2, "losses": [number]})
                        self.assertEqual(path.read_bytes(), b'{"epoch":1}\n')

    def test_serialization_failure_precedes_file_creation(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "training-log.jsonl"
            for record, error in (({"loss": object()}, TypeError), ({"name": chr(0xD800)}, UnicodeEncodeError)):
                with self.assertRaises(error):
                    append_metric(path, record)
                self.assertFalse(path.exists())
