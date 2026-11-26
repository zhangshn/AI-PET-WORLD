"""Seasonal metadata ownership and authentication, without model execution."""
import ast
from copy import deepcopy
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'ml/ai-painter/src'), str(ROOT / 'ml/ai-painter/scripts'),
               str(ROOT / 'ml/ai-painter/tests')]
import torch
import painter_stage4_appearance_regime_probe as legacy
from ai_painter.complete_world import object_appearance_regime_input_cpu as inputs
from ai_painter.complete_world import native_stage1_train_source as native
from test_check_stage4_mvp256_dry_appearance_regime_cpu import metadata_fixture


class SeasonalMetadataDependencyTests(unittest.TestCase):
    def setUp(self):
        self.reader, bindings, self.values = metadata_fixture()
        self.identity = {'split': 'train', 'sampleId': 'private-metadata',
                         'conditionPack': deepcopy(bindings['conditionPack']),
                         'taskPackage': deepcopy(bindings['taskPackage'])}
        self.snapshots = []

        def snapshot(path):
            self.snapshots.append(path)
            digest = 'c' * 64 if path in ('regionSourcePackage.json', 'scripts/lib/real-earth-region-governance.mjs') else 'a' * 64
            return b'private fixture', {'path': path, 'sha256': digest}

        self.reader.snapshot = snapshot
        self.canonical = self.enterContext(patch.object(inputs, '_canonical_node'))
        self.canonical.return_value.stdout = 'b' * 64
        # Fail immediately if metadata verification ever calls a model or optimizer.
        self.enterContext(patch.object(torch.nn.Module, '_call_impl', side_effect=AssertionError('model call')))
        self.enterContext(patch.object(torch.optim.Optimizer, '__init__', side_effect=AssertionError('optimizer')))
        self.enterContext(patch.object(torch.cuda, '_lazy_init', side_effect=AssertionError('CUDA')))

    def test_legacy_exports_same_functions_and_actual_bound_regime(self):
        self.assertIs(legacy.derive_regime_record, inputs.derive_regime_record)
        self.assertIs(legacy._binding_from_source, inputs._binding_from_source)
        self.assertIs(legacy.derive_regime_record.__globals__['bound_regime'], inputs.bound_regime)

    def test_valid_metadata_keeps_byte_and_canonical_identities_separate(self):
        record, code, facts = inputs.derive_regime_record(self.reader, self.identity)
        self.assertEqual(record['regionSourcePackage']['sha256'], 'c' * 64)
        self.assertEqual(record['regionSourcePackage']['taskBoundCanonicalPackageSha256'], 'b' * 64)
        self.assertEqual(code.tolist(), [1.0, 0.0, 0.0, 0.0])
        self.assertFalse(facts['executionAuthorityGranted'])
        self.assertEqual(facts['canonicalPackageSha256'], 'b' * 64)
        self.assertEqual(self.snapshots, ['regionSourcePackage.json', 'seasonSnapshot.json',
                                         'regionalProfile.json', 'scripts/lib/real-earth-region-governance.mjs'])

    def test_legacy_and_direct_interfaces_return_same_results(self):
        old = legacy.derive_regime_record(self.reader, self.identity)
        new = inputs.derive_regime_record(self.reader, self.identity)
        self.assertEqual(old[0], new[0])
        self.assertTrue(torch.equal(old[1], new[1]))
        self.assertEqual(old[2], new[2])

    def test_unsupported_split_fails_before_any_reader_access(self):
        identity = {**self.identity, 'split': 'challenge'}
        with patch.object(self.reader, 'json', side_effect=AssertionError('unexpected read')):
            with self.assertRaisesRegex(ValueError, 'unsupported metadata split'):
                inputs.derive_regime_record(self.reader, identity)
        self.assertEqual(self.snapshots, [])

    def test_raw_source_mismatch_fails_before_canonical_check(self):
        self.values['taskPackage.json']['sourceBindings']['seasonSnapshotSha256'] = 'd' * 64
        with self.assertRaisesRegex(ValueError, 'source raw identity differs: seasonSnapshot'):
            inputs.derive_regime_record(self.reader, self.identity)
        self.canonical.assert_not_called()

    def test_canonical_mismatch_remains_rejected(self):
        self.canonical.return_value.stdout = 'd' * 64
        with self.assertRaisesRegex(ValueError, 'region recomputed canonical identity differs'):
            inputs.derive_regime_record(self.reader, self.identity)

    def test_season_mismatch_remains_rejected(self):
        self.values['seasonSnapshot.json']['environment'] = {
            **self.values['seasonSnapshot.json']['environment'], 'season': inputs.SEASONS[1]}
        with self.assertRaisesRegex(ValueError, 'season binding differs'):
            inputs.derive_regime_record(self.reader, self.identity)

    def test_reader_error_identity_propagates(self):
        error = OSError('private fixture unavailable')
        with patch.object(self.reader, 'snapshot', side_effect=error):
            with self.assertRaises(OSError) as raised:
                inputs.derive_regime_record(self.reader, self.identity)
        self.assertIs(raised.exception, error)

    def test_output_binding_mutation_does_not_change_input(self):
        before = deepcopy(self.identity)
        record, _, _ = inputs.derive_regime_record(self.reader, self.identity)
        record['conditionPack']['path'] = 'changed'
        record['taskPackage']['sha256'] = '0' * 64
        self.assertEqual(self.identity, before)

    def test_native_reader_imports_metadata_from_input_owner(self):
        tree = ast.parse(Path(native.__file__).read_text(encoding='utf-8-sig'))
        imports = [node.module for node in ast.walk(tree) if isinstance(node, ast.ImportFrom)
                   and any(alias.name == 'derive_regime_record' for alias in node.names)]
        self.assertEqual(imports, ['ai_painter.complete_world.object_appearance_regime_input_cpu'])
        owner = ast.parse(Path(inputs.__file__).read_text(encoding='utf-8-sig'))
        self.assertFalse(any(isinstance(n, ast.Import) and any(a.name == 'painter_stage4_appearance_regime_probe' for a in n.names)
                             or isinstance(n, ast.ImportFrom) and n.module == 'painter_stage4_appearance_regime_probe'
                             for n in ast.walk(owner)))
        self.assertFalse(torch.cuda.is_initialized())


if __name__ == '__main__':
    unittest.main()
