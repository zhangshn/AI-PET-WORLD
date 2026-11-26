"""Checkpoint metadata interfaces and encoding boundaries; no model calls."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / 'ml/ai-painter/src'))
from ai_painter.complete_world import checkpoint_metadata as shared
from ai_painter.complete_world import ecology_regime_managed_checkpoint as regime
from ai_painter.complete_world import ecology_quality_checkpoint_v1 as quality
from ai_painter.complete_world import ecology_decode1_weight_checkpoint_v1 as decode
from ai_painter.complete_world import ecology_terrain_detail_weight_checkpoint_v1 as terrain

MODULES = (regime, quality, decode, terrain)


class CheckpointMetadataTests(unittest.TestCase):
    def test_existing_interfaces_reference_one_implementation(self):
        for module in MODULES:
            for name in ('exact_binding', '_json_bytes', '_same_json', 'configuration_digest'):
                self.assertIs(getattr(module, name), getattr(shared, name))

    def test_valid_binding_preserves_original_object(self):
        for module in MODULES:
            for path in ('data/a.json', '世界/对象.json'):
                value = {'path': path, 'sha256': 'a1' * 32}
                self.assertIs(module.exact_binding(value), value)

    def test_binding_rejects_wrong_types_fields_paths_and_digest(self):
        class DictSubclass(dict):
            pass
        valid = {'path': 'data/a.json', 'sha256': 'a' * 64}
        invalid = [None, [], DictSubclass(valid), {**valid, 'extra': 1}, {'path': valid['path']}]
        invalid += [{**valid, 'path': path} for path in ('', '/a', 'a/', './a', '../a', 'a//b', 'a/../b', 'C:/a', 'a\\b', 1, True)]
        invalid += [{**valid, 'sha256': digest} for digest in ('A' * 64, 'a' * 63, 'g' * 64, None, True)]
        for module in MODULES:
            for value in invalid:
                with self.subTest(module=module.__name__, value=value):
                    with self.assertRaisesRegex(ValueError, '^exact immutable checkpoint binding required$'):
                        module.exact_binding(value)

    def test_canonical_bytes_and_digest_are_stable(self):
        value = {'z': [True, 1, 1.0, None], 'a': '树'}
        expected = b'{"a":"\\u6811","z":[true,1,1.0,null]}'
        for module in MODULES:
            self.assertEqual(module._json_bytes(value), expected)
            self.assertEqual(module.configuration_digest(configuration=value), hashlib.sha256(expected).hexdigest())
            self.assertEqual(module._json_bytes(dict(reversed(list(value.items())))), expected)

    def test_comparison_distinguishes_boolean_integer_and_float(self):
        for module in MODULES:
            for left, right in ((True, 1), (False, 0), (1, 1.0), ({'a': True}, {'a': 1})):
                self.assertFalse(module._same_json(left, right))
            self.assertTrue(module._same_json({'b': 2, 'a': 1}, {'a': 1, 'b': 2}))
            # Preserve existing JSON normalization of tuple/list values.
            self.assertTrue(module._same_json((1, 2), [1, 2]))

    def test_nonfinite_unsupported_and_circular_inputs_remain_rejected(self):
        circular = []
        circular.append(circular)
        for module in MODULES:
            for value in (float('nan'), float('inf'), float('-inf'), object(), {1: 1, 'x': 2}, circular):
                self.assertFalse(module._same_json(value, value))
                with self.assertRaises((ValueError, TypeError)):
                    module._json_bytes(value)
                with self.assertRaises((ValueError, TypeError)):
                    module.configuration_digest(value)

    def test_unexpected_serializer_errors_are_not_swallowed(self):
        error = RuntimeError('serializer unavailable')
        with patch.object(json, 'dumps', side_effect=error):
            for module in MODULES:
                for function, args in ((module._same_json, ({}, {})), (module._json_bytes, ({},)),
                                       (module.configuration_digest, ({},))):
                    with self.assertRaises(RuntimeError) as raised:
                        function(*args)
                    self.assertIs(raised.exception, error)

    def test_version_configuration_identity_stays_separate(self):
        for attribute in ('CAPABILITY', 'SCHEMA', 'CONFIGURATION_SCHEMA', 'SPEC_SHA'):
            self.assertEqual(len({getattr(module, attribute) for module in MODULES}), 4)
        self.assertFalse(hasattr(shared, 'CAPABILITY'))
        self.assertFalse(hasattr(shared, 'validate_configuration'))

    def test_metadata_source_imports_only_standard_library(self):
        code = """
import builtins, importlib.util, sys
original = builtins.__import__
def guarded(name, *args, **kwargs):
    if name == 'torch' or name.startswith(('ai_painter', 'painter_stage4')):
        raise AssertionError('metadata imported model or execution code: ' + name)
    return original(name, *args, **kwargs)
builtins.__import__ = guarded
spec = importlib.util.spec_from_file_location('metadata_only', sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
assert module._same_json({'a': 1}, {'a': 1})
assert 'torch' not in sys.modules
"""
        result = subprocess.run([sys.executable, '-I', '-B', '-c', code, shared.__file__],
                                capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == '__main__':
    unittest.main()
