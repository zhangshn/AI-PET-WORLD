"""Incomplete local qualification receipts must never consume the only attempt."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import os
import sys
from threading import Event
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

painter_root = Path(__file__).resolve().parents[1]
for source_folder in ("scripts", "src"):
    source_path = str(painter_root / source_folder)
    if source_path not in sys.path:
        sys.path.insert(0, source_path)

from painter_json_publication import write_json_exclusive
from run_stage4_isolated_responsibility_component_readonly_gpu_qualification import write_json_exclusive as isolated
from run_stage4_direct_responsibility_residual_readonly_gpu_qualification import write_exclusive as direct
from run_stage4_native_condition_encoder_readonly_gpu_qualification import write_exclusive as encoder
from run_stage4_native_responsibility_residual_readonly_gpu_qualification import write_exclusive as residual
from run_stage4_route_counterfactual_compositor_readonly_gpu_qualification import write_exclusive as route


def write_receipt(writer, path, value):
    if writer in (write_json_exclusive, isolated):
        writer(path=path, value=value)
    else:
        writer(value=path, payload=value)


class QualificationTicketPublicationTests(unittest.TestCase):
    writers = (write_json_exclusive, isolated, direct, encoder, residual, route)

    def test_failed_serialization_can_retry_same_path(self):
        for writer in self.writers:
            with self.subTest(writer=writer), TemporaryDirectory() as directory:
                target = Path(directory) / 'consumption.json'
                with self.assertRaises(TypeError):
                    write_receipt(writer, target, {'unserializable': object()})
                self.assertEqual(list(target.parent.iterdir()), [])
                write_receipt(writer, target, {'记录': '完成'})
                self.assertEqual(target.read_bytes(), ('{' + os.linesep + '  "记录": "完成"'
                                                        + os.linesep + '}' + os.linesep).encode())
                with self.assertRaises(FileExistsError):
                    write_receipt(writer, target, {'unserializable': object()})

    def test_flush_failure_leaves_no_consumption_record(self):
        for writer in self.writers:
            with self.subTest(writer=writer), TemporaryDirectory() as directory:
                target = Path(directory) / 'consumption.json'
                with patch.object(os, 'fsync', side_effect=OSError('disk write failed')):
                    with self.assertRaisesRegex(OSError, 'disk write failed'):
                        write_receipt(writer, target, {'once': True})
                self.assertEqual(list(target.parent.iterdir()), [])
                write_receipt(writer, target, {'once': True})
                self.assertEqual(json.loads(target.read_bytes()), {'once': True})

    def test_receipt_becomes_visible_only_after_sync(self):
        with TemporaryDirectory() as directory:
            target = Path(directory) / 'consumption.json'
            sync_entered, release = Event(), Event()
            fsync = os.fsync

            def delayed_sync(descriptor):
                sync_entered.set()
                if not release.wait(timeout=10):
                    raise TimeoutError('reader did not finish checking the receipt')
                fsync(descriptor)

            with ThreadPoolExecutor(max_workers=1) as pool, patch.object(os, 'fsync', delayed_sync):
                future = pool.submit(write_json_exclusive, target, {'once': True})
                try:
                    self.assertTrue(sync_entered.wait(timeout=10))
                    self.assertFalse(target.exists())
                finally:
                    release.set()
                future.result(timeout=10)
            self.assertEqual(json.loads(target.read_bytes()), {'once': True})

    def test_different_writers_competing_publish_one_complete_receipt(self):
        with TemporaryDirectory() as directory:
            target = Path(directory) / 'consumption.json'

            def attempt(index):
                try:
                    write_receipt(self.writers[index], target, {'writer': index})
                except FileExistsError:
                    return None
                return index

            with ThreadPoolExecutor(max_workers=len(self.writers)) as pool:
                results = list(pool.map(attempt, range(len(self.writers))))
            self.assertEqual([r for r in results if r is not None], [json.loads(target.read_bytes())['writer']])
            self.assertEqual(list(target.parent.iterdir()), [target])


if __name__ == '__main__':
    unittest.main()
