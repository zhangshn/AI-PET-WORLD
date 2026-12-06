"""Regression tests for replacement of qualification reports and step telemetry."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import os
import sys
from tempfile import TemporaryDirectory
from threading import Barrier, local
import unittest
from unittest.mock import patch

painter_root = Path(__file__).resolve().parents[1]
for source_folder in ("scripts", "src"):
    source_path = str(painter_root / source_folder)
    if source_path not in sys.path:
        sys.path.insert(0, source_path)

from run_stage4_controlled_structure_arm_readonly_gpu_qualification import write_json_atomic as controlled
from painter_json_publication import write_synced_report
from run_stage4_isolated_responsibility_component_readonly_gpu_qualification import write_json_atomic as isolated
from run_stage4_terrain_parameter_graph_boundary_adjudication import write_json_atomic as graph
from run_stage4_direct_responsibility_residual_readonly_gpu_qualification import write_atomic as direct
from run_stage4_native_condition_encoder_readonly_gpu_qualification import write_atomic as encoder
from run_stage4_native_responsibility_residual_readonly_gpu_qualification import write_atomic as residual
from run_stage4_route_counterfactual_compositor_readonly_gpu_qualification import write_atomic as route
from run_stage4_epoch_worst_sample_class_replay_gpu_qualification import write_json_atomic as epoch
from run_stage4_full_rollout_final_visible_gpu_qualification import write_json_atomic as rollout
from run_stage4_full_rollout_per_class_final_visible_luminance_structure_gpu_qualification import write_json_atomic as per_class
from run_stage4_per_class_worst_sample_reference_feature_structure_gpu_qualification import write_json_atomic as features
from run_stage4_frozen_autoencoder_semantic_retention_audit import write_json_atomic as frozen
from run_stage4_multisample_capacity_gradient_interference_readonly_diagnostic import write_json_atomic as multisample

durable_writers = (controlled, write_synced_report, isolated, graph, direct, encoder, residual, route)
telemetry_writers = (epoch, rollout, per_class, features, frozen, multisample)


def write_report(writer, target, report):
    if writer in (direct, encoder, residual, route):
        writer(value=target, payload=report)
    else:
        writer(path=target, value=report)


class QualificationReportPublicationTests(unittest.TestCase):
    def test_failed_replace_preserves_old_report_and_cleans_staging(self):
        for writer in durable_writers + telemetry_writers:
            with self.subTest(writer=writer), TemporaryDirectory() as directory:
                target = Path(directory) / 'report.json'
                target.write_bytes(b'{"version":1}')
                with patch.object(os, 'replace', side_effect=PermissionError('busy destination')):
                    with self.assertRaisesRegex(PermissionError, 'busy destination'):
                        write_report(writer, target, {'version': 2})
                self.assertEqual(target.read_bytes(), b'{"version":1}')
                self.assertEqual(list(target.parent.iterdir()), [target])
                with patch.object(os, 'fsync', wraps=os.fsync) as sync:
                    write_report(writer, target, {'version': 2})
                self.assertEqual(sync.call_count, int(writer in durable_writers))
                self.assertEqual(json.loads(target.read_bytes()), {'version': 2})

    def test_temporary_windows_sharing_failure_retries_without_dropping_old_report(self):
        with TemporaryDirectory() as directory:
            target = Path(directory) / 'report.json'
            target.write_bytes(b'{"version":0}')
            replace = os.replace
            attempts = []

            def sharing_delay(staged, destination):
                attempts.append(Path(staged))
                if len(attempts) == 1:
                    self.assertEqual(target.read_bytes(), b'{"version":0}')
                    error = PermissionError('sharing violation')
                    error.winerror = 32
                    raise error
                replace(staged, destination)

            with patch.object(os, 'replace', sharing_delay):
                write_report(write_synced_report, target, {'version': 1})
            self.assertEqual(len(attempts), 2)
            self.assertEqual(attempts[0], attempts[1])
            self.assertEqual(json.loads(target.read_bytes()), {'version': 1})

    def test_wrap_failure_closes_the_owned_descriptor(self):
        with TemporaryDirectory() as directory:
            target = Path(directory) / "report.json"
            calls = []
            failure = OSError("cannot create text stream")

            def fail_wrap(descriptor, *args, **kwargs):
                calls.append(descriptor)
                raise failure

            real_close = os.close
            with patch.object(os, "close", wraps=real_close) as close:
                with patch.object(os, "fdopen", fail_wrap):
                    with self.assertRaises(OSError) as caught:
                        write_report(write_synced_report, target, {"version": 2})
            self.assertEqual(len(calls), 1)
            if not close.called:
                real_close(calls[0])
            close.assert_called_once_with(calls[0])
            self.assertIs(caught.exception, failure)
            self.assertEqual(list(target.parent.iterdir()), [])

    def test_sync_failure_retains_close_and_unlink_errors(self):
        with TemporaryDirectory() as directory:
            target = Path(directory) / "report.json"
            target.write_bytes(b'{"version":1}')
            first = OSError("cannot sync report")
            open_stream = os.fdopen

            class FailingClose:
                def __init__(self, *args, **kwargs):
                    self.stream = open_stream(*args, **kwargs)

                def __getattr__(self, name):
                    return getattr(self.stream, name)

                def __enter__(self):
                    return self

                def __exit__(self, *_):
                    self.close()

                def close(self):
                    self.stream.close()
                    raise OSError("cannot close stream")

            with patch.object(os, "fdopen", FailingClose), patch.object(os, "fsync", side_effect=first), \
                    patch.object(Path, "unlink", side_effect=PermissionError("cannot remove staging")):
                with self.assertRaises(OSError) as caught:
                    write_report(write_synced_report, target, {"version": 2})
            self.assertIs(caught.exception, first)
            self.assertEqual(target.read_bytes(), b'{"version":1}')
            pending, = target.parent.glob(".painter-*.tmp")
            notes = first.__notes__
            self.assertEqual(len(notes), 2)
            self.assertIn("cannot close stream", notes[0])
            self.assertIn("cannot remove staging", notes[1])
            self.assertIn(str(pending), notes[1])

    def test_publication_failure_reports_retained_stage(self):
        with TemporaryDirectory() as directory:
            target = Path(directory) / "report.json"
            target.write_bytes(b'{"version":1}')
            failure = PermissionError("destination is locked")
            with patch.object(os, "replace", side_effect=failure), \
                    patch.object(Path, "unlink", side_effect=PermissionError("staging is locked")):
                with self.assertRaises(PermissionError) as caught:
                    write_report(write_synced_report, target, {"version": 2})
            self.assertIs(caught.exception, failure)
            pending, = target.parent.glob(".painter-*.tmp")
            self.assertIn(str(pending), failure.__notes__[0])
            self.assertEqual(json.loads(pending.read_bytes()), {"version": 2})
            self.assertEqual(target.read_bytes(), b'{"version":1}')

    def test_concurrent_replacements_use_independent_staging_files(self):
        with TemporaryDirectory() as directory:
            target = Path(directory) / 'report.json'
            target.write_bytes(b'{"version":0}')
            barrier = Barrier(2, timeout=10)
            replace = os.replace
            staged_paths = []
            thread = local()

            def collide(staged, destination):
                if not getattr(thread, "arrived", False):
                    thread.arrived = True
                    staged_paths.append(Path(staged))
                    barrier.wait()
                replace(staged, destination)

            with patch.object(os, 'replace', collide), ThreadPoolExecutor(max_workers=2) as pool:
                jobs = [pool.submit(write_report, writer, target, {'version': i + 1})
                        for i, writer in enumerate((controlled, write_synced_report))]
                for job in jobs:
                    job.result(timeout=10)
            self.assertEqual(len(set(staged_paths)), 2)
            self.assertIn(json.loads(target.read_bytes()), ({'version': 1}, {'version': 2}))
            self.assertEqual(list(target.parent.iterdir()), [target])


if __name__ == '__main__':
    unittest.main()
