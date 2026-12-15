"""Diagnostic backward scope for the Stage0 final RGB output weight."""
import torch
from torch.utils._python_dispatch import TorchDispatchMode
from ai_painter.complete_world.object_appearance_regime_bias_precision import PrecisionFinalRGBConv

class OutputWeightPrecision(TorchDispatchMode):
    def __init__(self, model, guard):
        super().__init__()
        name, self.weight = tuple(model.named_parameters())[90]
        self.layer = model.get_submodule(name.rsplit(".", 1)[0])
        assert name == "core.core.final_rgb_decoder.base.layers.4.weight"
        assert type(self.layer) is PrecisionFinalRGBConv and self.weight is self.layer.weight
        assert model.native_stage_geometry.stage == 0 and self.weight.is_cuda
        self.guard, self.calls = guard, 0

    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        kwargs = kwargs or {}
        if func is not torch.ops.aten.convolution_backward.default:
            return func(*args, **kwargs)
        values = dict(zip((a.name for a in func._schema.arguments), args))
        values.update(kwargs)
        w = values["weight"]
        if w.untyped_storage()._cdata != self.weight.untyped_storage()._cdata:
            return func(*args, **kwargs)
        x, dy = values["input"], values["grad_output"]
        assert w.shape == (3, 48, 1, 1) and w.storage_offset() == 0 and w.is_contiguous()
        assert x.shape == (1, 48, 192, 256) and dy.shape == (1, 3, 192, 256)
        assert all(t.device == self.weight.device and t.dtype == torch.float32 for t in (x, dy, w))
        assert x.is_contiguous() and tuple(values["output_mask"]) == (True, True, True)
        assert tuple(values["bias_sizes"]) == (3,) and not torch.is_grad_enabled()
        assert tuple(values["stride"]) == tuple(values["dilation"]) == (1, 1)
        assert tuple(values["padding"]) == tuple(values["output_padding"]) == (0, 0)
        assert values["groups"] == 1 and not values["transposed"] and self.calls < 5
        assert torch.backends.cuda.matmul.fp32_precision == torch.backends.cudnn.conv.fp32_precision == "ieee"
        self.guard()
        dx, _, db = func(*args, **kwargs)
        columns = x.to(torch.float64).reshape(48, -1)
        upstream = dy.to(torch.float64).reshape(3, -1)
        dw = (upstream @ columns.T).reshape_as(w).to(torch.float32)
        assert torch.isfinite(dw).all()
        self.calls += 1
        self.guard()
        return dx, dw, db
