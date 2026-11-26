"""Fixed-partition and state-guard wiring checks without model execution."""
import ast
from copy import deepcopy
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'ml/ai-painter/src'), str(ROOT / 'ml/ai-painter/scripts')]
import torch
from ai_painter.complete_world import stage4_v24_candidate_contract as contract
from ai_painter.complete_world.state_restoration import preserve_torch_rng_and_mode


def samples():
    return ([{'sampleId': f'train-{i}', 'split': 'train'} for i in range(48)],
            [{'sampleId': f'validation-{i}', 'split': 'validation'} for i in range(8)])


class LifecycleValidationDependencyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        for owner, name in ((torch.nn.Module, '__init__'), (torch.nn.Module, '_call_impl'),
                            (torch.optim.Optimizer, '__init__'), (torch.cuda, '_lazy_init')):
            guard = patch.object(owner, name, side_effect=AssertionError('model execution forbidden'))
            guard.start(); cls.addClassCleanup(guard.stop)
        import painter_stage4_v24_dry_single_world_checkpoint_worker as worker
        import painter_stage4_decode1_entry_weight_lifecycle_v1 as decode
        import painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1 as terrain
        import ecology_quality_ranking_v1 as ranking
        cls.worker, cls.lifecycles, cls.ranking = worker, (decode, terrain), ranking

    def test_old_worker_aliases_are_the_same_functions(self):
        self.assertIs(self.worker._validate_samples, contract.validate_training_samples)
        self.assertIs(self.worker._preserve_rng_and_mode, preserve_torch_rng_and_mode)

    def test_fixed_split_counts_are_shared_and_unchanged(self):
        self.assertEqual((contract.TRAIN_ROWS, contract.VALIDATION_ROWS), (48, 8))
        self.assertEqual(self.worker.TRAIN_ROWS, contract.TRAIN_ROWS)
        self.assertEqual(self.worker.VALIDATION_ROWS, contract.VALIDATION_ROWS)
        self.assertEqual(self.ranking.VALIDATION_ROWS, contract.VALIDATION_ROWS)

    def test_valid_sequences_are_not_modified(self):
        train, validation = samples()
        before = deepcopy((train, validation))
        self.assertIsNone(contract.validate_training_samples(train, validation))
        self.assertIsNone(contract.validate_training_samples(tuple(train), tuple(validation)))
        self.assertEqual((train, validation), before)

    def test_wrong_counts_and_non_sequences_reject(self):
        train, validation = samples()
        for a, b in ((train[:-1], validation), (train, validation[:-1]), (train + train[:1], validation),
                     (train, validation + validation[:1]), (None, validation), (train, iter(validation))):
            with self.subTest(train_type=type(a).__name__), self.assertRaisesRegex(ValueError, 'frozen 48 train and 8 validation'):
                contract.validate_training_samples(a, b)

    def test_cross_split_and_unidentified_samples_reject(self):
        for index in (0, 1):
            for bad in (None, {}, {'sampleId': '', 'split': ('train', 'validation')[index]},
                        {'sampleId': 7, 'split': ('train', 'validation')[index]},
                        {'sampleId': 'x', 'split': ('validation', 'train')[index]}):
                partitions = samples(); partitions[index][0] = bad
                with self.subTest(index=index, bad=bad), self.assertRaisesRegex(ValueError, 'cross-split or unidentified'):
                    contract.validate_training_samples(*partitions)

    def test_duplicate_ids_reject_in_both_partitions(self):
        for index, split in enumerate(('train', 'validation')):
            partitions = samples(); partitions[index][1] = dict(partitions[index][0])
            with self.subTest(split=split), self.assertRaisesRegex(ValueError, 'duplicate sample identity: ' + split):
                contract.validate_training_samples(*partitions)

    def test_lifecycles_use_the_same_underlying_providers(self):
        for lifecycle in self.lifecycles:
            self.assertIs(lifecycle.core, self.worker.v24.core)
            self.assertIs(lifecycle.core.cpu.state_hash, self.worker.v24.core.cpu.state_hash)
            self.assertIs(lifecycle.validate_training_samples, contract.validate_training_samples)
            self.assertIs(lifecycle.preserve_torch_rng_and_mode, preserve_torch_rng_and_mode)
            self.assertIs(lifecycle.OBJECT_CHANNELS, self.worker.OBJECT_CHANNELS)
            self.assertIs(lifecycle.original_object_class_spatial_loss, self.worker.original_object_class_spatial_loss)

    def test_current_lifecycles_have_no_direct_old_worker_import(self):
        for lifecycle in self.lifecycles:
            tree = ast.parse(Path(lifecycle.__file__).read_text(encoding='utf-8-sig'))
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    self.assertNotIn('painter_stage4_v24_dry_single_world_checkpoint_worker', [a.name for a in node.names])
                elif isinstance(node, ast.ImportFrom):
                    self.assertNotEqual(node.module, 'painter_stage4_v24_dry_single_world_checkpoint_worker')

    def test_actual_cpu_rng_and_mode_restore_on_success_and_failure(self):
        for fail in (False, True):
            module = SimpleNamespace(training=True)
            model = SimpleNamespace(modules=lambda: iter((module,)))
            before = torch.get_rng_state().clone()
            primary = ValueError('observation failure')
            try:
                with preserve_torch_rng_and_mode(model):
                    torch.rand(3)
                    module.training = False
                    if fail:
                        raise primary
            except ValueError as error:
                self.assertTrue(fail); self.assertIs(error, primary)
            self.assertTrue(torch.equal(torch.get_rng_state(), before))
            self.assertTrue(module.training)
            self.assertFalse(torch.cuda.is_initialized())


if __name__ == '__main__':
    unittest.main()
