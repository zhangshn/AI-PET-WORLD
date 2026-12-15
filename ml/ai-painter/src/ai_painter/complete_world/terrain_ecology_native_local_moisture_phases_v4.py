"""Four-stage CPU execution adapter for the frozen local-moisture Stage0 graph."""
import hashlib
import importlib.util
import json
from pathlib import Path
from threading import Lock
from uuid import uuid4

import torch

from . import terrain_ecology_native_local_moisture_input_v3 as parent
from .object_ecology_regime_input_cpu import require
from .seasonal_road_role_stage_v1 import _parent_digest

CAPABILITY = 'train_cpu_native_local_moisture_phases_v4'
PHASES = ('authoritative_world_structure_binding', 'terrain_route_hydrology_spatial_realization',
          'per_class_object_semantic_realization', 'global_visual_harmonization_and_native_complete_rgb_decode')
MODE = 'declared_shared_substrate'
SUCCESS = 'staged_complete_map_phase_completed_closed'
STATE = '22369c6ba7c01996f0153c17ea3835ed70bef6744e778d3e207f63a0e516af6f'
ROOT = Path(__file__).resolve().parents[5]
REVIEW_ROOT = ROOT / '.runtime/ai-painter/controller-repair-reviews'
SPATIAL_ROLES = ('terrain_path_ground', 'terrain_water', 'terrain_shoreline')
OBJECT_ROLES = ('object_footprints', 'object_tree', 'object_rock', 'object_vegetation')
CONTRACT_PATH = ROOT / 'data/ai-painter/system-governance/stage4-native-local-moisture-phases-v4.json'
CONTRACT_SHA256 = '453f2e1125d12d36d88b46a8c5dca753c11d99bd5322b18f4670e468efd49feb'


def _contract():
    data = CONTRACT_PATH.read_bytes()
    require(_sha(data) == CONTRACT_SHA256, 'CPU phase contract digest differs')
    contract = json.loads(data)
    require(contract['capabilityVersion'] == CAPABILITY and contract['responsibilityImplementationMode'] == MODE
            and tuple(p['id'] for p in contract['phases']) == PHASES
            and contract['generatorStateSha256'] == STATE, 'phase implementation binding differs')
    return contract


def _bytes(value):
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def _describe(value):
    if isinstance(value, torch.Tensor):
        require(value.device.type == 'cpu', 'CPU phase artifact required')
        raw = value.detach().contiguous().numpy()
        return {'shape': list(raw.shape), 'dtype': str(value.dtype), 'sha256': _sha(raw.tobytes())}
    if isinstance(value, dict):
        return {k: _describe(v) for k, v in value.items()}
    if isinstance(value, (tuple, list)):
        return [_describe(v) for v in value]
    return value


def _write(path, value):
    data = _bytes(value)
    with path.open('xb') as stream:
        stream.write(data)
    return {'path': path.name, 'sha256': _sha(data)}


class _Run:
    """The producer owns live tensors. Files authenticate them but never reconstruct the graph."""
    def __init__(self, directory, identity):
        self.directory = directory
        self.contract = _contract()
        self.identity = dict(identity, runId=directory.name, capabilityVersion=CAPABILITY,
                             phaseContractSha256=CONTRACT_SHA256)
        self.receipts = []
        self.active = 0
        self.output = None
        self.output_hash = None
        self.failed = False

    def close(self, phase, value, *, rgb=None):
        require(not self.failed and phase == self.active == len(self.receipts), 'wrong phase to seal')
        predecessor = self.receipts[-1] if self.receipts else None
        if predecessor is not None:
            require(self.output_hash == _sha(_bytes(_describe(self.output))),
                    'consumer mutated its sealed input')
        schema = self.contract['phases'][phase]
        artifact = {'phase': PHASES[phase], 'identity': self.identity,
                    'schema': schema['outputSchema'], 'outputs': _describe(value)}
        if rgb is not None:
            artifact['rgb8'] = rgb
        out = _write(self.directory / f'{phase + 1}-output.json', artifact)
        terminal = {'identity': self.identity, 'phase': PHASES[phase], 'status': SUCCESS,
                    'inputSchema': schema['inputSchema'], 'reviewContract': schema['reviewContract'],
                    'predecessor': predecessor, 'output': out}
        receipt = _write(self.directory / f'{phase + 1}-terminal.json', terminal)
        self.output = value
        self.output_hash = _sha(_bytes(artifact['outputs']))
        self.receipts.append(receipt)

    def _read(self, binding):
        require(Path(binding['path']).name == binding['path'], 'phase artifact must be local')
        data = (self.directory / binding['path']).read_bytes()
        require(_sha(data) == binding['sha256'], 'phase receipt digest differs')
        return json.loads(data)

    def consume(self, phase):
        require(not self.failed and phase == self.active + 1 == len(self.receipts), 'out of order or missing predecessor')
        # Verify every inherited terminal and output, including the actual live immediate predecessor.
        previous = None
        for index, receipt in enumerate(self.receipts):
            terminal = self._read(receipt)
            require(terminal['status'] == SUCCESS and terminal['phase'] == PHASES[index]
                    and terminal['identity'] == self.identity and terminal['predecessor'] == previous,
                    'predecessor phase, identity or terminal differs')
            artifact = self._read(terminal['output'])
            require(artifact['identity'] == self.identity and artifact['phase'] == PHASES[index],
                    'foreign phase output')
            require(artifact['schema'] == self.contract['phases'][index]['outputSchema'],
                    'phase output schema differs')
            if 'rgb8' in artifact:
                image = artifact['rgb8']
                require(image['path'] == 'stage0.rgb'
                        and _sha((self.directory / image['path']).read_bytes()) == image['sha256'],
                        'final RGB artifact differs')
            previous = receipt
        require(artifact['outputs'] == _describe(self.output), 'live predecessor output changed')
        self.active = phase
        return self.output

    def fail(self, error):
        self.failed = True
        _write(self.directory / 'failed-terminal.json', {
            'identity': self.identity, 'phase': PHASES[min(self.active, 3)],
            'status': 'staged_complete_map_phase_failed_closed', 'error': str(error),
            'completed': self.receipts})


def _load_gate():
    # Resolve the same current Stage0 loader used by the frozen training diagnostics.
    script = ROOT / 'ml/ai-painter/scripts/prepare_native_stage0_gate.py'
    spec = importlib.util.spec_from_file_location('prepare_native_stage0_gate', script)
    gate = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gate)
    return gate


class StagedLocalMoistureCandidate:
    capability_version = CAPABILITY
    responsibility_implementation_mode = MODE

    def __init__(self, source):
        contract = _contract()
        for record in contract['programs']:
            require(_sha((ROOT / record['path']).read_bytes()) == record['sha256'],
                    'phase program binding differs: ' + record['path'])
        self._candidate = parent.build_from_formal229_generator(source)
        self.graph = self._candidate.graph
        self._lock = Lock()
        for phase in contract['phases'][1:]:
            mapping = phase['parameterMapping']
            for name in mapping['shared']:
                self.graph.get_submodule(name)
            for name in mapping['roles'].values():
                if not name.startswith('responsibilityFeatures.'):
                    self.graph.get_submodule(name)
        self._gate = _load_gate()
        self._program_sha = _sha(Path(__file__).read_bytes())

    def __call__(self, sample_id, *, evidence_directory, return_evidence=False):
        """Load a train member by identity. Each call creates a fresh exclusive evidence directory."""
        from check_stage4_mvp_structured_object_v18_cpu_acceptance import BoundReader
        directory = Path(evidence_directory).resolve(strict=True)
        require(directory.is_relative_to(REVIEW_ROOT.resolve(strict=True)), 'expected CPU review directory')
        directory = directory / uuid4().hex
        directory.mkdir()
        run = _Run(directory, {'sampleId': sample_id, 'implementationSha256': self._program_sha})
        with self._lock:
            try:
                reader = BoundReader(ROOT)
                manifest, rows, expected, _, plan = self._gate.source(reader)
                require(sample_id in rows, 'bound train sample required')
                row = rows[sample_id]
                order = manifest['identityPayload']['channelOrder']
                require(tuple(order) == tuple(self.graph.condition_channel_order), 'wrong 23-channel order')
                sample, ident = self._gate.decode(reader, row, expected[sample_id], order,
                                                  manifest['identityPayload']['continuousChannelIds'])
                region = reader.json(row['regionSource'])['identity']['realEarthRegionId']
                require(isinstance(region, str) and region and _parent_digest(self.graph) == STATE,
                        'region or frozen generator differs')
                run.identity.update(packageId=manifest['packageId'], dataset=plan['datasetManifest'],
                                    worldId=ident['worldId'], regionId=region, tick=ident['tick'],
                                    factHash=ident['factHash'], conditionPackPath=ident['conditionPack']['path'],
                                    conditionPackSha256=ident['conditionPack']['sha256'],
                                    visualFactManifestPath=ident['visualFactManifestFile']['path'],
                                    visualFactManifestSha256=ident['visualFactManifestFile']['sha256'],
                                    taskPackage=ident['taskPackage'], regionSource=row['regionSource'],
                                    orderedChannels=ident['channels'], objectTableSha256=ident['objectTableSha256'],
                                    generatorSha256=STATE)
                operands = (sample['conditions'][None], sample['objectInstanceTable'],
                            sample['appearance_regime'], sample['ecology_regime'])
                facts = self._gate.sample_facts(sample)
                run.close(0, operands)
                rgb, evidence = self._render(run)
                require(facts == self._gate.sample_facts(sample) and _parent_digest(self.graph) == STATE,
                        'phase changed an authoritative operand or model state')
                reader.unchanged()
                # Preserve the actual quantized result, separate from the live FP32/autograd value.
                raw = rgb.detach().clamp(0, 1).mul(255).round().byte()[0].permute(1, 2, 0).contiguous().numpy().tobytes()
                image = directory / 'stage0.rgb'
                with image.open('xb') as stream:
                    stream.write(raw)
                run.close(3, rgb, rgb={'path': image.name, 'sha256': _sha(raw), 'layout': '192x256x3 uint8 HWC'})
                run.consume(4)
                if return_evidence:
                    return rgb, {**evidence, 'phaseDirectory': directory, 'phaseTerminals': tuple(run.receipts)}
                return rgb
            except Exception as error:
                run.fail(error)
                raise

    def _render(self, run):
        inputs, table, season, ecology = run.consume(1)
        order = self.graph.condition_channel_order
        # Guard the two actual return-to-consumer boundaries inside the frozen forward.
        # Only the detached digest calculation leaves autograd. Modules receive their original outputs.
        def spatial_done(module, arguments, output):
            shared, roles = output
            require(set(roles) == set(SPATIAL_ROLES), 'missing spatial responsibility')
            run.close(1, (shared, roles))
            return run.consume(2)

        def objects_done(module, arguments, output):
            terrain_rgb, source = output
            require(set(source['responsibilityFeatures']) == set(OBJECT_ROLES), 'missing object responsibility')
            spatial_roles = run.output[1]
            require(all(source['terrainResponsibilityFeatures'][k] is spatial_roles[k] for k in SPATIAL_ROLES),
                    'object stage lost its spatial responsibility outputs')
            masks = source['responsibilityConditions']
            for role in (*SPATIAL_ROLES, *OBJECT_ROLES):
                require(torch.equal(masks[role], inputs[:, order.index(role):order.index(role) + 1]),
                        'authoritative responsibility mask changed: ' + role)
            run.close(2, (terrain_rgb, source))
            return run.consume(3)

        handles = []
        try:
            handles.append(self.graph.core.core.terrain.register_forward_hook(spatial_done))
            handles.append(self.graph.core.register_forward_hook(objects_done))
            rgb, evidence = self._candidate(inputs, table, appearance_regime=season,
                                            ecology_regime=ecology, return_evidence=True)
            require(run.active == 3 and tuple(rgb.shape) == (1, 3, 192, 256)
                    and bool(torch.isfinite(rgb).all()), 'final Stage0 phase did not complete')
            terrain, source = run.output
            require(evidence['terrainRgb'] is terrain and all(
                evidence['responsibilityFeatures'][k] is source['responsibilityFeatures'][k] for k in OBJECT_ROLES),
                'RGB stage replaced its predecessor outputs')
            with torch.no_grad():
                residual_sum = torch.zeros_like(terrain)
                for role in OBJECT_ROLES:
                    residual = evidence['maskedObjectRgbResiduals'][role]
                    mask = evidence['visibleObjectSupportMasks'][role]
                    require(not bool((residual * (~mask).to(residual.dtype)).any()),
                            'object RGB residual outside its support: ' + role)
                    residual_sum = residual_sum + residual
                actual = torch.sigmoid(torch.logit(terrain.clamp(1e-5, 1 - 1e-5)) + residual_sum)
                require(torch.equal(actual, rgb), 'final RGB differs from the four masked roles and terrain')
            return rgb, evidence
        finally:
            for handle in handles:
                handle.remove()


def build_from_formal229_generator(source):
    return StagedLocalMoistureCandidate(source)
