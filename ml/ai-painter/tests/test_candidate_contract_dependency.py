"""CPU metadata checks; no model construction, optimizer, forward or CUDA."""
import builtins
from copy import deepcopy
import hashlib
import importlib
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'ml/ai-painter/src'), str(ROOT / 'ml/ai-painter/scripts')]
import torch

WORKER = 'painter_stage4_v24_dry_single_world_checkpoint_worker'
CODECS = ('ecology_quality_checkpoint_v1', 'ecology_decode1_weight_checkpoint_v1',
          'ecology_terrain_detail_weight_checkpoint_v1')


class CandidateContractDependencyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        for owner, name in ((torch.nn.Module, '__init__'), (torch.nn.Module, '_call_impl'),
                            (torch.optim.Optimizer, '__init__'), (torch.cuda, '_lazy_init')):
            guard = patch.object(owner, name, side_effect=AssertionError('model execution forbidden'))
            guard.start()
            cls.addClassCleanup(guard.stop)
        cls.worker = importlib.import_module(WORKER)
        cls.contract = importlib.import_module('ai_painter.complete_world.stage4_v24_candidate_contract')
        cls.training = importlib.import_module('painter_stage4_v21_full_train_exposure_probe')
        cls.codecs = [importlib.import_module('ai_painter.complete_world.' + name) for name in CODECS]
        cls.managed = importlib.import_module('ai_painter.complete_world.ecology_regime_managed_checkpoint')
        raw = (ROOT / cls.contract.CANDIDATE_PATH).read_bytes()
        cls.binding = {'path': cls.contract.CANDIDATE_PATH, 'sha256': hashlib.sha256(raw).hexdigest()}
        cls.candidate = json.loads(raw)

    def test_frozen_candidate_is_returned_without_mutation_or_qualification(self):
        before = deepcopy(self.candidate)
        self.assertIs(self.contract.validate_candidate_contract(self.candidate), self.candidate)
        self.assertEqual(self.candidate, before)
        self.assertFalse(self.candidate['activation']['trainingAllowed'])
        self.assertFalse(self.candidate['activation']['runtimePublicationAllowed'])

    def test_contract_leaf_has_no_training_or_tensor_imports(self):
        original = builtins.__import__
        seen = []
        def guarded(name, *args, **kwargs):
            seen.append(name)
            if name.startswith(('torch', 'painter_', 'train_')):
                raise AssertionError('contract leaf imported execution dependency: ' + name)
            return original(name, *args, **kwargs)
        spec = importlib.util.spec_from_file_location('private_candidate_contract', self.contract.__file__)
        module = importlib.util.module_from_spec(spec)
        with patch.object(builtins, '__import__', guarded):
            spec.loader.exec_module(module)
            module.validate_candidate_contract(deepcopy(self.candidate))
        self.assertIn('collections.abc', seen)

    def test_every_scope_and_execution_boundary_rejects_changed_values(self):
        cases = [('schemaVersion', None), ('capabilityVersion', 'wrong'), ('status', 'active')]
        for field, value in cases:
            with self.subTest(field=field), self.assertRaises(ValueError):
                self.contract.validate_candidate_contract({**self.candidate, field: value})
        for section, keys in {
            'scope': ('resolution', 'worldCount', 'subjectSampleId', 'subjectSplit', 'waterFactPresent',
                      'formalStage4Qualification', 'runtimePublication'),
            'dataUse': tuple(self.candidate['dataUse']),
            'executionCeiling': tuple(self.candidate['executionCeiling']),
            'checkpointSelection': tuple(self.candidate['checkpointSelection']),
            'activation': tuple(self.candidate['activation']),
        }.items():
            for key in keys:
                altered = deepcopy(self.candidate)
                altered[section][key] = None
                with self.subTest(section=section, key=key), self.assertRaises(ValueError):
                    self.contract.validate_candidate_contract(altered)

    def test_frozen_binding_shape_and_digest_rejections(self):
        for value in (None, {}, {'path': '', 'sha256': 'a' * 64},
                      {'path': 'x', 'sha256': 'A' * 64}, {'path': 'x', 'sha256': 'a' * 63},
                      {'path': 'x', 'sha256': 'a' * 64, 'extra': True}):
            altered = deepcopy(self.candidate)
            altered['frozenBindings']['dryScope'] = value
            with self.subTest(value=value), self.assertRaises(ValueError):
                self.contract.validate_candidate_contract(altered)

    def test_old_worker_exports_same_contract_objects(self):
        for name in ('CAPABILITY', 'CANDIDATE_SCHEMA', 'CANDIDATE_PATH', 'SUBJECT_ID',
                     'RESOURCE_CEILING', 'SELECTION_CONTRACT', 'validate_candidate_contract'):
            self.assertIs(getattr(self.worker, name), getattr(self.contract, name))
        self.assertIs(self.worker.v24.core, self.training)

    def test_legacy_loader_retains_read_and_parse_errors(self):
        with tempfile.TemporaryDirectory() as directory:
            file = Path(directory) / 'candidate.json'
            file.write_text(json.dumps(self.candidate), encoding='utf-8')
            self.assertEqual(self.worker.load_candidate_contract(file), self.candidate)
            file.write_text('{', encoding='utf-8')
            with self.assertRaises(json.JSONDecodeError):
                self.worker.load_candidate_contract(file)
            with self.assertRaises(FileNotFoundError):
                self.worker.load_candidate_contract(Path(directory) / 'missing.json')

    def test_configuration_reads_do_not_import_old_worker(self):
        original = builtins.__import__
        def guarded(name, *args, **kwargs):
            if name == WORKER:
                raise AssertionError('configuration imported old worker')
            return original(name, *args, **kwargs)
        with patch.object(builtins, '__import__', guarded):
            for codec in self.codecs:
                configuration = codec.expected_configuration(self.binding)
                codec.validate_configuration(configuration)
            # Build the managed configuration from the actual frozen candidate;
            # validating metadata does not authenticate the historical spec bytes.
            c = self.candidate
            configuration = {
                'schema': self.managed.CONFIGURATION_SCHEMA, 'capabilityVersion': self.managed.CAPABILITY,
                'sourceCandidate': dict(self.binding),
                'formalSpecification': {'path': self.managed.SPEC_PATH, 'sha256': self.managed.SPEC_SHA},
                **{key: deepcopy(c[key]) for key in ('executionCeiling', 'checkpointSelection', 'scope', 'dataUse')},
                'seed': 20260929, 'gpuAdmissionSeconds': 600, 'freshInitializationOnly': True,
                'historicalCheckpointMayInitialize': False, 'automaticResumeAllowed': False,
                'optimizer': deepcopy(self.training.TRAINING['optimizer']),
            }
            self.managed.validate_configuration(configuration)

    def test_optimizer_owner_is_read_at_call_time_and_result_is_copied(self):
        replacement = {'optimizer': {'private': [1, {'value': 2}]}}
        with patch.object(self.training, 'TRAINING', replacement):
            for codec in self.codecs:
                config = codec.expected_configuration(self.binding)
                self.assertEqual(config['optimizer'], replacement['optimizer'])
                config['optimizer']['private'][1]['value'] = 99
                self.assertEqual(replacement['optimizer']['private'][1]['value'], 2)

    def test_configuration_rejects_unknown_candidate_and_changed_budget(self):
        for codec in self.codecs:
            with self.subTest(codec=codec.__name__), self.assertRaises(ValueError):
                codec.expected_configuration({**self.binding, 'sha256': '0' * 64})
            config = codec.expected_configuration(self.binding)
            config['executionCeiling']['maxWallSeconds'] += 1
            with self.subTest(codec=codec.__name__), self.assertRaises(ValueError):
                codec.validate_configuration(config)

    def test_legacy_configuration_remains_explicit_opt_in(self):
        codec = self.codecs[-1]
        legacy = codec.expected_configuration(self.binding, legacy=True)
        codec.validate_configuration(legacy, allow_legacy=True)
        with self.assertRaises(ValueError):
            codec.validate_configuration(legacy)

    def test_real_current_spec_does_not_pass_a_historical_frozen_binding(self):
        class Reader:
            def read(self, binding):
                return (ROOT / binding['path']).read_bytes()
            def unchanged(self):
                raise AssertionError('historical authority mismatch should reject first')
        for codec in [*self.codecs, self.managed]:
            with self.subTest(codec=codec.__name__), self.assertRaisesRegex(ValueError, 'bytes differ'):
                codec.derive_configuration(Reader(), self.binding,
                                           {'path': codec.SPEC_PATH, 'sha256': codec.SPEC_SHA})


if __name__ == '__main__':
    unittest.main()
