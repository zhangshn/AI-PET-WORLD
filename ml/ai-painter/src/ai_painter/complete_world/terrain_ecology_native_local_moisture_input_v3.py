"""CPU input adapter for the Stage0 local-moisture renderer.

The underlying graph and its 109 named parameters retain their own identity.
The candidate binds this input adapter as well as the renderer in its lifecycle.
"""
import torch

from . import terrain_ecology_native_local_moisture_stage0_v2 as renderer
from .object_ecology_regime_input_cpu import require


CAPABILITY = 'train_cpu_native_local_moisture_input_v3'


class LocalMoistureCpuCandidate:
    capability_version = CAPABILITY

    def __init__(self, source):
        self.graph = renderer.build_from_formal229_generator(source)
        self._moisture_index = self.graph.condition_channel_order.index('moisture_proximity')

    def __call__(self, conditions, instance_table, *, appearance_regime, ecology_regime, return_evidence=False):
        require(type(conditions) is torch.Tensor and conditions.device.type == 'cpu'
                and conditions.dtype == torch.float32 and conditions.shape == (1, 23, 192, 256),
                'local moisture candidate requires CPU Stage0 FP32 conditions')
        # The graph routes this plane separately before validating the remaining inputs.
        # Check its original value before forwarding any operand to the learned decoder.
        plane = conditions[:, self._moisture_index]
        require(bool(torch.isfinite(plane).all() and ((plane >= 0) & (plane <= 1)).all()),
                'object conditions must be finite and in [0,1]')
        return self.graph(conditions, instance_table, appearance_regime=appearance_regime,
                          ecology_regime=ecology_regime, return_evidence=return_evidence)


def build_from_formal229_generator(source):
    return LocalMoistureCpuCandidate(source)

