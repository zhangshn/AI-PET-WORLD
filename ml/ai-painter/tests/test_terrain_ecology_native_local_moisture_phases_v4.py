import json
import tempfile
import unittest
from pathlib import Path

import torch

from ai_painter.complete_world import terrain_ecology_native_local_moisture_phases_v4 as phases


class CpuPhaseLineageTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def run_for(self, name, sample):
        directory = self.root / name
        directory.mkdir()
        return phases._Run(directory, {'sampleId': sample})

    def test_live_tensors_and_autograd_survive_each_hash_boundary(self):
        run = self.run_for('run1', 'sample')
        x = torch.tensor([2.], requires_grad=True)
        current = x
        for phase in range(4):
            produced = current * 2
            run.close(phase, produced)
            current = run.consume(phase + 1)
            self.assertIs(current, produced)
        self.assertEqual(torch.autograd.grad(current, x)[0].item(), 16.)
        self.assertEqual(len(run.receipts), 4)

    def test_missing_reordered_and_repeated_stages_are_rejected(self):
        run = self.run_for('run1', 'sample')
        with self.assertRaises(ValueError):
            run.consume(1)
        with self.assertRaises(ValueError):
            run.close(1, 1)
        run.close(0, 1)
        with self.assertRaises(ValueError):
            run.consume(2)
        run.consume(1)
        with self.assertRaises(ValueError):
            run.consume(1)

    def test_foreign_and_failed_receipts_rejected_even_with_matching_digest(self):
        foreign = self.run_for('foreign', 'other-sample')
        foreign.close(0, 7)
        for case in ('foreign', 'failed'):
            with self.subTest(case=case):
                run = self.run_for('local-' + case, 'sample')
                run.close(0, 7)
                source = foreign if case == 'foreign' else run
                terminal = json.loads((source.directory / source.receipts[0]['path']).read_bytes())
                if case == 'failed':
                    terminal['status'] = 'staged_complete_map_phase_failed_closed'
                run.receipts[0] = phases._write(run.directory / 'replacement.json', terminal)
                with self.assertRaisesRegex(ValueError, 'identity or terminal'):
                    run.consume(1)

    def test_changed_live_tensor_output_file_and_missing_terminal_fail_closed(self):
        for case in ('tensor', 'artifact', 'missing'):
            with self.subTest(case=case):
                run = self.run_for(case, 'sample')
                live = torch.ones(2)
                run.close(0, live)
                if case == 'tensor':
                    live.zero_()
                elif case == 'artifact':
                    (run.directory / '1-output.json').write_text('{}', encoding='utf8')
                else:
                    (run.directory / '1-terminal.json').unlink()
                with self.assertRaises((ValueError, FileNotFoundError)):
                    run.consume(1)

    def test_inherited_output_and_final_image_rechecked(self):
        for case in ('inherited', 'rgb'):
            with self.subTest(case=case):
                run = self.run_for(case, 'sample')
                for phase in range(3):
                    run.close(phase, phase)
                    run.consume(phase + 1)
                image = run.directory / 'stage0.rgb'
                image.write_bytes(b'abc')
                run.close(3, 1, rgb={'path': image.name, 'sha256': phases._sha(b'abc')})
                if case == 'inherited':
                    (run.directory / '2-output.json').write_bytes(b'changed')
                else:
                    image.write_bytes(b'def')
                with self.assertRaises(ValueError):
                    run.consume(4)
