"""Execute actual consumer bodies with synthetic providers, never models or GPU."""
import ast
import builtins
from copy import deepcopy
import hashlib
import json
from pathlib import Path
from types import SimpleNamespace
import unittest

ROOT = Path(__file__).resolve().parents[3]
DEVICE = ROOT / 'ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_device.py'
REVIEW = ROOT / 'ml/ai-painter/scripts/decode1_entry_weight_quality_review_v1.py'


def need(value, message):
    if not value:
        raise ValueError(message)


def load_functions(path, names, namespace, imports, source=None):
    def controlled_import(name, *args, **kwargs):
        if name not in imports:
            raise AssertionError('unplanned provider import: ' + name)
        return imports[name]
    namespace = {**namespace, '__builtins__': {**vars(builtins), '__import__': controlled_import}}
    tree = ast.parse(path.read_text(encoding='utf-8-sig') if source is None else source)
    nodes = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in names]
    need(len(nodes) == len(names), 'consumer functions missing')
    exec(compile(ast.Module(body=nodes, type_ignores=[]), str(path), 'exec'), namespace)
    return namespace


def readback_fixture(source=None):
    calls = []
    class State:
        def __init__(self, kind):
            self.kind, self.value = kind, None
        def load_state_dict(self, value, **options):
            self.value = deepcopy(value); calls.append((self.kind, options))
        def state_dict(self):
            return self.value
    fresh = SimpleNamespace(g=State('g'), d=State('d'), go=State('go'), do=State('do'))
    data = {'schema': 'private-schema', 'lineage': 'private-lineage', 'counts': {'generator': 2, 'discriminator': 2},
            'models': [{'g': 1}, {'d': 2}], 'optimizers': [{'go': 3}, {'do': 4}], 'rng': [5],
            'accelerator': {'rng': [6]}, 'modes': {'training': True}, 'historySha256': '7' * 64}
    encoded = lambda value: json.dumps(value, sort_keys=True).encode()
    values = {'networks': data['models'], 'adamw': data['optimizers'], 'rng': data['rng'],
              'cudaRng': data['accelerator']['rng'], 'modes': data['modes'],
              'counts': data['counts'], 'history': data['historySha256']}
    expected = {k: hashlib.sha256(encoded(v)).hexdigest() for k, v in values.items()}
    def state_hash(network):
        need(network is fresh.g, 'wrong network'); calls.append(('state_hash', network.kind)); return '8' * 64
    core = SimpleNamespace(cpu=SimpleNamespace(state_hash=state_hash))
    namespace = {'hashlib': hashlib, 'deserialize_checkpoint': lambda raw: deepcopy(data),
                 'optimizer_check': lambda optimizer, network, count: need(count == 2, 'count changed'),
                 'state_fingerprints': lambda value: value,
                 'c': SimpleNamespace(need=need, encoded=encoded, primitive_modes=lambda value: value,
                                      binding=lambda path: {'path': 'private-checkpoint', 'sha256': '9' * 64})}
    imports = {'prepare_native_stage0_training': SimpleNamespace(dataset=lambda: (fresh, None)),
               'native_stage0_training': SimpleNamespace(GPU_SCHEMA='private-schema'),
               'painter_stage4_decode1_entry_weight_lifecycle_v1': SimpleNamespace(core=core)}
    fn = load_functions(DEVICE, ('verify_checkpoint',), namespace, imports, source)['verify_checkpoint']
    return fn, SimpleNamespace(read_bytes=lambda: b'private-only'), SimpleNamespace(lineage='private-lineage'), expected, calls


def artifact_fixture(source=None, legacy_only=False):
    calls, published = [], []
    schema = json.dumps({'candidatePackSchemaVersion': 'private-pack'}).encode()
    identity = {'worldId': 'world', 'tick': 7, 'factHash': 'f', 'visualFactManifestContentSha256': 'm',
                'conditionPack': {'path': 'private-condition', 'sha256': 'c'}}
    records = {'dataset': {'sourceIndex': 'index', 'identityPayload': {'continuousChannelIds': []}},
               'index': {'samples': [{'sampleId': 'subject', 'split': 'validation', 'image': 'reference'}]},
               'candidate': {'frozenBindings': {'dryScope': 'scope'}},
               'scope': {'preselectedSubject': {'regionId': 'region'}}}
    def decode(*args):
        calls.append('load_sample'); return None, deepcopy(identity)
    def state_hash(model):
        calls.append('state_hash'); return 'state'
    def png_bytes(value):
        need(value == 'private-image', 'image changed'); calls.append('png_bytes'); return b'private-png'
    core = SimpleNamespace(cpu=SimpleNamespace(load_sample=decode, state_hash=state_hash), png_bytes=png_bytes)
    def encode(tensors, **kwargs):
        need(tensors == {}, 'fixture must not use tensors')
        need(kwargs['identity']['modelStateSha256'] == 'state', 'state hash missing')
        calls.append('encode'); return b'private-archive', {'tensorArchive': {'path': kwargs['archive_path']}}
    def publish(path, raw):
        published.append((path, raw)); return {'path': path, 'sha256': hashlib.sha256(raw).hexdigest()}
    imports = {'ai_painter.complete_world.stage4_v17_responsibility_artifact':
               SimpleNamespace(INTERFACE_ID='private-interface', encode_responsibility_artifact=encode)}
    namespace = {'hashlib': hashlib, 'json': json, 'SUBJECT_ID': 'subject', 'require': need,
                 'read_json': lambda reader, binding: deepcopy(records[binding]),
                 'read_bytes': lambda reader, binding: schema}
    names = ('subject_artifacts',) if legacy_only else ('subject_artifacts', 'subject_artifacts_from_core')
    funcs = load_functions(REVIEW, names, namespace, imports, source)
    args = (SimpleNamespace(path=lambda value: SimpleNamespace(read_bytes=lambda: schema)),
            {'datasetManifest': 'dataset', 'sourceCandidate': 'candidate'}, {'image': 'private-image'},
            {'terrainResponsibilityFeatures': {}, 'responsibilityFeatures': {}}, object(), [], 'private/output', publish)
    return funcs, args, core, calls, published, records


class LifecycleReadbackConsumerTests(unittest.TestCase):
    def test_actual_readback_uses_current_core_and_returns_hash(self):
        fn, path, trial, expected, calls = readback_fixture()
        result = fn(path, trial, expected, 2)
        self.assertEqual(result['generatorStateSha256'], '8' * 64)
        self.assertEqual(result['stateDigest'], expected)
        self.assertEqual(calls[-1], ('state_hash', 'g'))
        self.assertEqual(calls[:4], [('g', {'strict': True}), ('go', {}), ('d', {'strict': True}), ('do', {})])

    def test_readback_mismatch_still_rejects_before_hash_publication(self):
        fn, path, trial, expected, calls = readback_fixture()
        expected['networks'] = 'wrong'
        with self.assertRaisesRegex(ValueError, 'disk checkpoint field mismatch'):
            fn(path, trial, expected, 2)
        self.assertFalse(any(row[0] == 'state_hash' for row in calls))

    def test_artifact_core_and_legacy_interfaces_have_identical_outputs(self):
        outputs = []
        for legacy in (False, True):
            funcs, args, core, calls, published, _ = artifact_fixture()
            result = (funcs['subject_artifacts'](*args, shared=SimpleNamespace(v24=SimpleNamespace(core=core)))
                      if legacy else funcs['subject_artifacts_from_core'](*args, core=core))
            self.assertEqual(calls, ['load_sample', 'state_hash', 'encode', 'png_bytes'])
            self.assertEqual([p[0] for p in published], ['private/output/responsibilities.f32.zlib', 'private/output/original-256.png'])
            outputs.append((result, published))
        self.assertEqual(outputs[0], outputs[1])

    def test_artifact_bad_subject_still_rejects_before_any_publish(self):
        funcs, args, core, calls, published, records = artifact_fixture()
        records['index']['samples'][0]['split'] = 'train'
        with self.assertRaisesRegex(ValueError, 'preselected189 source differs'):
            funcs['subject_artifacts_from_core'](*args, core=core)
        self.assertEqual(calls, []); self.assertEqual(published, [])

    def test_native_consumer_passes_current_core_to_artifact_helper(self):
        tree = ast.parse(DEVICE.read_text(encoding='utf-8-sig'))
        calls = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and
                 isinstance(n.func, ast.Attribute) and n.func.attr == 'subject_artifacts_from_core']
        self.assertEqual(len(calls), 1)
        self.assertEqual([(k.arg, ast.unparse(k.value)) for k in calls[0].keywords], [('core', 'lifecycle.core')])
        self.assertNotIn('lifecycle.shared', ast.unparse(tree))


if __name__ == '__main__':
    unittest.main()
