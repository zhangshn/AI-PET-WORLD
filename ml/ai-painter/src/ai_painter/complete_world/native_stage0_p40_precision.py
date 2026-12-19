"""Stage0 GPU training-only numerical profile for a single registered weight VJP."""
from contextlib import contextmanager

import torch
from torch.nn import functional as F
from torch.utils._python_dispatch import TorchDispatchMode

from ai_painter.complete_world.terrain_ecology_native_recomputed_stage_v1 import validate_model_identity

PROFILE = "stage0_p40_full_mask_native_dx_db_fp64_unfold_dw_v1"
TARGET = "core.core.terrain.decode_2.layers.0.weight"


def require(condition, message):
    if not condition:
        raise ValueError("Stage0 P40 precision: " + message)


class _WeightReduction(TorchDispatchMode):
    def __init__(self, model, guard):
        super().__init__()
        validate_model_identity(model, capability=getattr(model, 'capability_version', None))
        name, self.weight = tuple(model.named_parameters())[40]
        self.layer = model.get_submodule(TARGET.rsplit(".", 1)[0])
        require(name == TARGET and type(self.layer) is torch.nn.Conv2d and self.layer.weight is self.weight
                and model.native_stage_geometry.stage == 0 and self.weight.device.type == "cuda"
                and self.weight.is_contiguous() and self.weight.storage_offset() == 0, "wrong model, device or geometry")
        self.guard = guard
        self.calls = 0

    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        kwargs = kwargs or {}
        if func is not torch.ops.aten.convolution_backward.default:
            return func(*args, **kwargs)
        fields = [arg.name for arg in func._schema.arguments]
        values = {**dict(zip(fields, args)), **kwargs}
        w = values["weight"]
        if w.untyped_storage()._cdata != self.weight.untyped_storage()._cdata:
            return func(*args, **kwargs)
        x, dy = values["input"], values["grad_output"]
        require(tuple(w.shape) == (96, 192, 3, 3) and w.storage_offset() == 0 and w.is_contiguous()
                and x.shape == (1, 192, 96, 128) and dy.shape == (1, 96, 96, 128)
                and all(t.dtype == torch.float32 and t.device == self.weight.device for t in (w, x, dy))
                and x.is_contiguous() and not torch.is_grad_enabled()
                and tuple(values["output_mask"]) == (True, True, True) and tuple(values["bias_sizes"]) == (96,)
                and all(tuple(values[key]) == (1, 1) for key in ("padding", "stride", "dilation"))
                and values["groups"] == 1 and not values["transposed"] and tuple(values["output_padding"]) == (0, 0)
                and torch.backends.cuda.matmul.fp32_precision == "ieee" and torch.backends.cudnn.conv.fp32_precision == "ieee"
                and self.calls < 5, "unexpected registered backward call")
        self.guard()
        dx, _, db = func(*args, **kwargs)
        columns = F.unfold(x.to(torch.float64), (3, 3), padding=1)
        upstream = dy.to(torch.float64).reshape(1, 96, -1)
        dw = (upstream @ columns.transpose(1, 2)).reshape_as(w).to(torch.float32)
        require(bool(torch.isfinite(dw).all()), "nonfinite weight gradient")
        self.calls += 1
        self.guard()
        return dx, dw, db


@contextmanager
def stage0_weight_precision(model, guard):
    mode = _WeightReduction(model, guard)
    with mode:
        yield mode
    require(mode.calls == 5, "expected one P40 computation for each of the five generator gradients")
