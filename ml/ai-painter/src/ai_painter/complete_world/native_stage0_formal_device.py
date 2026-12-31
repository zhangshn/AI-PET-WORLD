"""Actual formal single-segment numerical driver; no stage selection or release."""
from contextlib import contextmanager, nullcontext
import hashlib
import io
import json
import os
from pathlib import Path
import random
import shutil
import subprocess
import sys
import time

import numpy as np
import psutil
from PIL import Image
import torch
from torch.utils._python_dispatch import TorchDispatchMode

from . import native_stage0_formal_contract as c
from . import native_stage0_numeric_v30 as numeric
from .native_stage0_training import deserialize_checkpoint, optimizer_check, position
from .native_stage0_training import rng
from .native_training_step_v6 import state_fingerprints,_cpu_state
from .detail_weight_checkpoint_codec import serialize_checkpoint


def check_ref(ref):
    path=c.ROOT/ref["path"]
    c.need(c.binding(path)["sha256"]==ref["sha256"],"source hash changed: "+ref["path"])
    if "bytes" in ref:c.need(path.stat().st_size==ref["bytes"],"source bytes changed")


PRECISION_RUN = "stage0-native-256-support-structure-v7"
OUTPUT_RUN = "stage0-native-256-support-structure-v8"
CORRECTED_RUN = "stage0-native-256-support-structure-v9"
OWNED_SAMPLING = "stage0-native-256-support-structure-v10"
CORE_BALANCE = "stage0-native-256-support-structure-v11"
SOURCE_TRAINING = "stage0-native-256-support-structure-v12"
SHARED_HEARTBEAT = "stage0-native-256-support-structure-v16"
CORE_RUNS = (CORE_BALANCE, SOURCE_TRAINING, "stage0-native-256-support-structure-v13",
             "stage0-native-256-support-structure-v14", "stage0-native-256-support-structure-v15", SHARED_HEARTBEAT,
             *c.CONTRAST_RUNS)
CORRECTED_RUNS = (CORRECTED_RUN, OWNED_SAMPLING, *CORE_RUNS)
OUTPUT_RUNS = (OUTPUT_RUN, *CORRECTED_RUNS)
OUTPUT_PROFILE = "stage0_p40_p90_full_mask_native_fp64_weight_reductions_v1"
STEM_PROFILE = "stage0_p1_bias_p40_p90_fp64_reductions_v1"
NORM_PROFILE = "stage0_stem_norm_dx_p1_p40_p90_fp64_reductions_v1"
TERRAIN_INPUT_PROFILE = "stage0_terrain_dx_p1_p40_p90_fp64_reductions_v1"
TERRAIN_BIAS_PROFILE = "stage0_terrain_dx_db_p40_p90_fp64_reductions_v1"
TERRAIN_WEIGHT_PROFILE = "stage0_terrain_dx_db_dw_p40_p90_fp64_reductions_v1"
ORDERED_PROFILE = "stage0_ordered_bilinear_decoder_silu_fp64_v1"
DECODER_WEIGHT_PROFILE = "stage0_decoder_first_filter_fp64_v1"
PAIRED_NORM_PROFILE = "stage0_paired_silu_norm_fp64_v1"
PAIRED_CONV_PROFILE = "stage0_paired_terrain_conv_fp64_v1"
TERRAIN_PLAIN_WEIGHTS = tuple(range(8, 40, 4))
FIRST_NORM = "core.core.terrain.base_stem.layers.1"
STEM_BIAS = "core.core.terrain.base_stem.layers.0.bias"
SUPPORT_RUNS = ("stage0-native-256-support-structure-v2", "stage0-native-256-support-structure-v3", "stage0-native-256-support-structure-v4", "stage0-native-256-support-structure-v5", "stage0-native-256-support-structure-v6", PRECISION_RUN, *OUTPUT_RUNS)


def corrected_policy():
    return c.read(c.POLICY, 8*c.MIB) if c.RUN_ID in CORRECTED_RUNS else None


def _stem_bias_sum(upstream):
    c.need(upstream.shape == (1, 48, 192, 256) and upstream.dtype == torch.float32
           and upstream.layout == torch.strided and not upstream.requires_grad,
           "invalid Stage0 stem adjoint")
    return _terrain_bias_sum(upstream)


def _terrain_bias_sum(upstream):
    # Spatial reduction of the same FP32 adjoint. Never sum the four loss
    # gradients to manufacture a replacement for the independent total.
    c.need(upstream.ndim == 4 and upstream.dtype == torch.float32 and upstream.layout == torch.strided
           and not upstream.requires_grad, "invalid Stage0 terrain adjoint")
    bias = upstream.sum(dim=(0, 2, 3), dtype=torch.float64).to(torch.float32)
    c.need(bool(torch.isfinite(bias).all()), "nonfinite Stage0 stem bias gradient")
    return bias


class _ActivationAdjoint:
    """Carry one activation derivative across an adjacent backward operation."""
    def __init__(self, *, convolution=False):
        self.pending = None
        self.calls = 0
        self.convolution = convolution
        self.probe = numeric.diagnostic()
        self.carry = None if convolution else numeric.new_carry()

    def rounded(self, value):
        if self.convolution:
            c.need(self.pending is None, "unconsumed terrain convolution derivative")
        rounded = value.float()
        # Non-terrain activations have no consumer here and are discarded on replacement.
        self.pending = (rounded, rounded._version, value)
        return rounded

    def take(self, dy):
        c.need(self.pending is not None and self.calls < (75 if self.convolution else 80),
               "missing paired terrain activation")
        rounded, version, value = self.pending
        self.pending = None
        c.need(rounded.device == dy.device == value.device and value.dtype == torch.float64
               and rounded.shape == dy.shape == value.shape and rounded.stride() == dy.stride()
               and rounded.data_ptr() == dy.data_ptr() and rounded._version == version,
               "terrain activation derivative changed")
        self.calls += 1
        return value


def _stem_norm_input_gradient(p, shape=(1, 48, 192, 256), pair=None, conv_pair=None):
    """Use the original forward statistics. Only the input VJP is replaced."""
    tensors = tuple(p[k] for k in ("grad_out", "input", "mean", "rstd", "weight"))
    dy, x, mean, rstd, weight = tensors
    _, channels, height, width = shape
    c.need((p["N"], p["C"], p["HxW"], p["group"]) == (1, channels, height * width, 8)
           and tuple(p["output_mask"]) == (True, True, True)
           and dy.shape == x.shape == shape
           and mean.shape == rstd.shape == (1, 8) and weight.shape == (channels,)
           and all(t.dtype == torch.float32 and t.device == weight.device
                   and t.layout == torch.strided for t in tensors)
           and not torch.is_grad_enabled(), "unexpected stem normalization backward")
    upstream = pair.take(dy) if pair is not None else dy.double()
    dx, _, _ = torch.ops.aten.native_group_norm_backward.default(
        upstream, *(t.double() for t in tensors[1:]), 1, channels, height * width, 8, (True, True, True))
    low = numeric.observe_boundary('terrain.norm', dx, conv_pair.rounded(dx) if conv_pair is not None else dx.float(), pair)
    if conv_pair is None and pair is not None and pair.carry is not None:
        pair.carry.save(dx, low, stem=True)
    dx = low
    c.need(dx.shape == x.shape and bool(torch.isfinite(dx).all()), "invalid stem normalization derivative")
    return dx


class _StemBiasPrecision(TorchDispatchMode):
    """Preserve native output masks and all derivatives outside the registered correction."""
    def __init__(self, model, guard, pair=None):
        self.pair = pair
        from .terrain_ecology_projection_v1 import NativeStageTerrainEcologyStem
        from .terrain_ecology_native_recomputed_stage_v1 import validate_model_identity
        super().__init__()
        c.need(c.RUN_ID in c.STEM_REDUCTION_RUNS, "unregistered stem bias profile")
        validate_model_identity(model, capability=c.CONTRAST_MODEL)
        name, bias = tuple(model.named_parameters())[1]
        layer = model.get_submodule(STEM_BIAS.rsplit(".", 1)[0])
        c.need(name == STEM_BIAS and model.native_stage_geometry.stage == 0
               and type(layer) is NativeStageTerrainEcologyStem and layer.bias is bias
               and bias.is_cuda and bias.shape == (48,), "wrong Stage0 bias identity")
        self.weight, self.guard, self.calls = layer.weight, guard, 0
        self.norm_weight, self.norm_calls = None, 0
        if c.RUN_ID in c.STEM_NORM_RUNS:
            norm = model.get_submodule(FIRST_NORM)
            key, scale = tuple(model.named_parameters())[2]
            c.need(type(norm) is torch.nn.GroupNorm and norm.num_groups == 8 and norm.num_channels == 48
                   and key == FIRST_NORM + ".weight" and norm.weight is scale and scale.device == bias.device,
                   "wrong stem normalization identity")
            self.norm_weight = scale

    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        kwargs = kwargs or {}
        if self.norm_weight is not None and func is torch.ops.aten.native_group_norm_backward.default:
            p = {**dict(zip((arg.name for arg in func._schema.arguments), args)), **kwargs}
            scale = p["weight"]
            if scale is not None and scale.untyped_storage()._cdata == self.norm_weight.untyped_storage()._cdata:
                c.need(self.norm_calls < 5 and scale.data_ptr() == self.norm_weight.data_ptr()
                       and scale.is_contiguous(), "unexpected stem normalization call")
                self.guard()
                dx, dw, db = func(*args, **kwargs)
                c.need(dx is not None and bool(torch.isfinite(dx).all()), "invalid native normalization derivative")
                corrected = _stem_norm_input_gradient(p, pair=self.pair)
                self.norm_calls += 1
                self.guard()
                return corrected, dw, db
        if func is not torch.ops.aten.convolution_backward.default:
            return func(*args, **kwargs)
        p = {**dict(zip((arg.name for arg in func._schema.arguments), args)), **kwargs}
        w = p["weight"]
        if w.untyped_storage()._cdata != self.weight.untyped_storage()._cdata:
            return func(*args, **kwargs)
        x, dy = p["input"], p["grad_output"]
        c.need(w.shape == (48, 31, 3, 3) and w.storage_offset() == 0 and w.is_contiguous()
               and x.shape == (1, 31, 192, 256) and dy.shape == (1, 48, 192, 256)
               and all(t.dtype == torch.float32 and t.device == self.weight.device for t in (w, x, dy))
               and tuple(p["bias_sizes"]) == (48,) and tuple(p["output_mask"]) == (False, True, True)
               and all(tuple(p[k]) == (1, 1) for k in ("stride", "padding", "dilation"))
               and tuple(p["output_padding"]) == (0, 0) and p["groups"] == 1 and not p["transposed"]
               and torch.backends.cudnn.conv.fp32_precision == torch.backends.cuda.matmul.fp32_precision == "ieee"
               and not torch.is_grad_enabled() and self.calls < 5, "unexpected stem backward")
        self.guard()
        dx, dw, db = func(*args, **kwargs)
        c.need(db is not None and db.shape == (48,) and db.dtype == torch.float32
               and db.device == dy.device and bool(torch.isfinite(db).all()), "invalid native bias")
        result = _stem_bias_sum(dy)
        if self.pair is not None and self.pair.carry is not None:
            full = self.pair.carry.source(dy, "stemBias", stem=True)
            c.need(full is not None, "unpaired stem bias")
            result = full.sum(dim=(0, 2, 3)).float()
            c.need(bool(torch.isfinite(result).all()), "nonfinite shared bias")
        self.calls += 1
        self.guard()
        return dx, dw, result


def _terrain_conv_dx(p, shape, mask, conv_pair=None):
    dy, x, w = p["grad_output"], p["input"], p["weight"]
    c.need(x.shape == shape and w.shape == (dy.shape[1], shape[1], 3, 3)
           and dy.shape == (1, w.shape[0], *shape[2:]) and tuple(p["output_mask"]) == mask
           and all(t.dtype == torch.float32 and t.device == w.device and t.layout == torch.strided
                   for t in (dy, x, w)) and not torch.is_grad_enabled()
           and tuple(p["bias_sizes"]) == (w.shape[0],)
           and all(tuple(p[k]) == (1, 1) for k in ("stride", "padding", "dilation"))
           and tuple(p["output_padding"]) == (0, 0) and p["groups"] == 1 and not p["transposed"],
           "unexpected terrain input gradient")
    upstream = conv_pair.take(dy) if conv_pair is not None else dy.double()
    dx, _, _ = torch.ops.aten.convolution_backward.default(
        upstream, x.double(), w.double(), p["bias_sizes"], p["stride"], p["padding"],
        p["dilation"], False, p["output_padding"], 1, (True, False, False))
    low = numeric.observe_boundary('terrain.conv', dx, dx.float(), conv_pair)
    if conv_pair is not None and conv_pair.carry is not None:
        conv_pair.carry.save(dx, low)
    dx = low
    c.need(dx.shape == shape and bool(torch.isfinite(dx).all()), "nonfinite terrain input gradient")
    return dx


def _terrain_plain_weight(p, native, exact=None):
    """After _terrain_conv_dx has verified operands, retain the original input and bias derivatives."""
    dy, x, w = p["grad_output"], p["input"], p["weight"]
    c.need(tuple(p["output_mask"]) == (True, True, True) and native is not None
           and native.shape == w.shape and native.dtype == w.dtype and native.device == w.device
           and bool(torch.isfinite(native).all()), "invalid native terrain weight")
    _, dw, _ = torch.ops.aten.convolution_backward.default(
        dy.double() if exact is None else exact, x.double(), w.double(), p["bias_sizes"], p["stride"], p["padding"],
        p["dilation"], False, p["output_padding"], 1, (False, True, False))
    dw = dw.float()
    c.need(dw.shape == w.shape and bool(torch.isfinite(dw).all()), "invalid terrain weight reduction")
    return dw


class _TerrainInputPrecision(TorchDispatchMode):
    """Version-bound terrain derivatives, leaving existing specialized weight operators alone."""
    def __init__(self, model, pair=None):
        super().__init__()
        self.pair = pair
        self.conv_pair = _ActivationAdjoint(convolution=True) if c.RUN_ID in c.PAIRED_CONV_RUNS else None
        if self.conv_pair is not None and pair is not None:
            self.conv_pair.carry = pair.carry
        from .terrain_ecology_native_recomputed_stage_v1 import TERRAIN_BLOCKS
        c.need(c.RUN_ID in c.TERRAIN_INPUT_RUNS and model.native_stage_geometry.stage == 0,
               "unregistered terrain precision")
        self.targets, self.calls = {}, {}
        for block, divisor in zip(TERRAIN_BLOCKS, (1, 2, 4, 8, 4, 2, 1, 1), strict=True):
            for i in (0, 1, 3, 4):
                # The stem's input is fixed. Its first normalization is already handled below.
                if block == "base_stem" and i in (0, 1):
                    continue
                name = f"core.core.terrain.{block}.layers.{i}"
                layer = model.get_submodule(name)
                w = layer.weight
                norm = i in (1, 4)
                c.need(w.is_cuda and w.is_contiguous() and w.storage_offset() == 0
                       and (type(layer) is torch.nn.GroupNorm and layer.num_groups == 8
                            if norm else w.ndim == 4 and w.shape[2:] == (3, 3)),
                       "terrain precision identity")
                shape = (1, w.shape[0 if norm else 1], 192 // divisor, 256 // divisor)
                mask = (True, not (block == "decode_1" and i == 0), True)
                self.targets[w.untyped_storage()._cdata] = (name, w, norm, shape, mask)
                self.calls[name] = 0
        c.need(len(self.targets) == len(self.calls) == 30, "terrain precision target collision")
        if c.RUN_ID in c.TERRAIN_BIAS_RUNS:
            self.bias_calls = {name: 0 for name, _, norm, _, _ in self.targets.values() if not norm}
        if c.RUN_ID in c.TERRAIN_WEIGHT_RUNS:
            self.weight_calls = {}
            parameters = tuple(model.named_parameters())
            for i, block in enumerate(("down_1", "down_2", "bottleneck", "decode_3")):
                for j, layer_index in enumerate((0, 3)):
                    name = f"core.core.terrain.{block}.layers.{layer_index}"
                    key, weight = parameters[TERRAIN_PLAIN_WEIGHTS[2*i+j]]
                    layer = model.get_submodule(name)
                    c.need(key == name + ".weight" and type(layer) is torch.nn.Conv2d
                           and weight is layer.weight and name in self.bias_calls, "wrong terrain weight identity")
                    self.weight_calls[name] = 0

    def verify(self):
        if c.RUN_ID in c.PAIRED_CONV_RUNS:
            c.need(self.conv_pair is not None and self.conv_pair.calls == 75 and self.conv_pair.pending is None,
                   "incomplete paired terrain convolution gradients")
        c.need(len(self.calls) == 30 and all(n == 5 for n in self.calls.values()),
               "incomplete terrain input gradients")
        if c.RUN_ID in c.TERRAIN_BIAS_RUNS:
            c.need(len(self.bias_calls) == 15 and all(n == 5 for n in self.bias_calls.values()),
                   "incomplete terrain bias gradients")
        if c.RUN_ID in c.TERRAIN_WEIGHT_RUNS:
            c.need(len(self.weight_calls) == 8 and all(n == 5 for n in self.weight_calls.values()),
                   "incomplete terrain weight gradients")

    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        kwargs = kwargs or {}
        if func not in (torch.ops.aten.native_group_norm_backward.default, torch.ops.aten.convolution_backward.default):
            return func(*args, **kwargs)
        p = {**dict(zip((arg.name for arg in func._schema.arguments), args)), **kwargs}
        w = p["weight"]
        target = self.targets.get(w.untyped_storage()._cdata) if w is not None else None
        if target is None:
            return func(*args, **kwargs)
        name, weight, norm, shape, mask = target
        c.need(self.calls[name] < 5 and w.data_ptr() == weight.data_ptr() and w.shape == weight.shape
               and w.is_contiguous() and norm == (func is torch.ops.aten.native_group_norm_backward.default),
               "foreign terrain input gradient")
        dx, dw, db = func(*args, **kwargs)
        c.need(dx is not None and dx.shape == shape and bool(torch.isfinite(dx).all()),
               "invalid native terrain input gradient")
        if (not norm and name == "core.core.terrain.base_stem.layers.3"
                and self.conv_pair is not None and self.conv_pair.probe is not None):
            self.conv_pair.probe.filter_input(p, self.conv_pair.pending)
        exact = None
        if (not norm and self.conv_pair is not None and self.conv_pair.carry is not None
                and self.conv_pair.carry.filter_precision):
            # _terrain_conv_dx below checks this same pending tensor by pointer,
            # shape, stride and version before any parameter reduction can use it.
            exact = self.conv_pair.pending[2]
        corrected = (_stem_norm_input_gradient(p, shape, self.pair, self.conv_pair) if norm
                     else _terrain_conv_dx(p, shape, mask, self.conv_pair))
        if not norm and c.RUN_ID in c.TERRAIN_BIAS_RUNS:
            c.need(db is not None and db.shape == (w.shape[0],) and db.dtype == w.dtype
                   and db.device == w.device and bool(torch.isfinite(db).all()), "invalid native terrain bias")
            db = _terrain_bias_sum(p["grad_output"])
            if exact is not None:
                db = exact.sum(dim=(0, 2, 3), dtype=torch.float64).float()
                c.need(db.shape == w.shape[:1] and torch.isfinite(db).all().item(), "invalid paired bias")
                if name in self.conv_pair.carry.keys:
                    self.conv_pair.carry.bind_operand(name, p["grad_output"], exact)
            self.bias_calls[name] += 1
            if c.RUN_ID in c.TERRAIN_WEIGHT_RUNS and name in self.weight_calls:
                dw = _terrain_plain_weight(p, dw, exact)
                self.weight_calls[name] += 1
        self.calls[name] += 1
        return corrected, dw, db


def _bilinear_adjoint(dy, carry=None):
    """Transpose of 2x bilinear interpolation with clamped, unaligned corners."""
    def along(t):
        lo, hi = t[..., ::2], t[..., 1::2]
        y = (lo + hi) * 0.75
        y[..., 1:] += hi[..., :-1] * 0.25
        y[..., :-1] += lo[..., 1:] * 0.25
        y[..., :1] += lo[..., :1] * 0.25
        y[..., -1:] += hi[..., -1:] * 0.25
        return y

    upstream = carry.upstream(dy, "bilinear") if carry is not None else dy.double()
    value = along(along(upstream).transpose(-1, -2)).transpose(-1, -2).contiguous()
    return carry.save(value, value.float()) if carry is not None else value.float()


@contextmanager
def _fixed_convolutions():
    previous = torch.backends.cudnn.deterministic
    c.need(not torch.backends.cudnn.benchmark, "unexpected cuDNN benchmarking")
    try:
        torch.backends.cudnn.deterministic = True
        yield
    finally:
        torch.backends.cudnn.deterministic = previous


class _OrderedAdjoints(TorchDispatchMode):
    """Order decoder input VJPs with version-bound filter and activation precision."""
    sizes = ((1, 96, 96, 128), (1, 96, 48, 64), (1, 192, 24, 32))
    filters = {86: (48, 111, 3, 3), 88: (48, 48, 3, 3), 90: (3, 48, 1, 1)}

    def __init__(self, model, pair=None):
        super().__init__()
        self.pair = pair
        self.carry = pair.carry if pair is not None else None
        self.decoder = {}
        self.device = next(model.parameters()).device
        params = tuple(model.named_parameters())
        for index, shape in self.filters.items():
            name, weight = params[index]
            c.need(name == f"core.core.final_rgb_decoder.base.layers.{index - 86}.weight"
                   and weight.is_cuda and weight.device == self.device and weight.shape == shape
                   and weight.is_contiguous() and weight.storage_offset() == 0, "decoder weight identity")
            self.decoder[weight.untyped_storage()._cdata] = index
        c.need(len(self.decoder) == 3, "shared decoder storage")
        self.upsamples = self.activations = self.inputs = self.filter_calls = 0

    def verify(self):
        c.need((self.upsamples, self.activations, self.inputs) == (15, 135, 15), "incomplete ordered gradients")
        if numeric.use_high_precision():
            c.need(isinstance(self.carry, numeric.AdjointCarry), "missing V30 adjoints")
            self.carry.verify()
        c.need(self.filter_calls == (5 if c.RUN_ID in c.DECODER_WEIGHT_RUNS else 0),
               "unexpected decoder filter count")
        if c.RUN_ID in c.PAIRED_NORM_RUNS:
            c.need(self.pair is not None and self.pair.calls == 80 and self.pair.pending is None,
                   "incomplete paired terrain activation gradients")

    def _check(self, *values):
        c.need(not torch.is_grad_enabled() and torch.backends.cudnn.deterministic
               and all(t.device == self.device and t.dtype == torch.float32 and t.ndim == 4 for t in values),
               "unexpected adjoint execution")

    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        kw = kwargs or {}
        if self.carry is not None:
            bridged = self.carry.bridge(func, args, kw)
            if bridged is not None:
                return bridged
        if func is torch.ops.aten.silu_backward.default:
            dy, x = args
            self._check(dy, x)
            c.need(not kw and dy.shape == x.shape and self.activations < 135, "SiLU input")
            self.activations += 1
            if self.pair is not None and self.pair.probe is not None:
                self.pair.probe.sample('silu.in', dy)
            upstream = self.carry.upstream(dy, "activation") if self.carry is not None else dy.double()
            value = func(upstream, x.double())
            low = numeric.observe_boundary('silu', value, self.pair.rounded(value) if self.pair is not None else value.float(), self.pair)
            if self.carry is not None and self.inputs % 3 in (1, 2):
                self.carry.save(value, low)
            return low
        if func not in (torch.ops.aten.upsample_bilinear2d_backward.default,
                        torch.ops.aten.convolution_backward.default):
            return func(*args, **kw)
        p = {**dict(zip((a.name for a in func._schema.arguments), args)), **kw}
        dy = p["grad_output"]
        if func is torch.ops.aten.upsample_bilinear2d_backward.default:
            self._check(dy)
            shape = self.sizes[self.upsamples % 3]
            c.need(self.upsamples < 15 and tuple(p["input_size"]) == shape
                   and tuple(p["output_size"]) == dy.shape[-2:]
                   and dy.shape == (*shape[:2], shape[2]*2, shape[3]*2)
                   and not p["align_corners"] and p.get("scales_h") is None and p.get("scales_w") is None,
                   "unexpected bilinear gradient")
            self.upsamples += 1
            return _bilinear_adjoint(dy, self.carry)
        w, x = p["weight"], p["input"]
        index = self.decoder.get(w.untyped_storage()._cdata)
        if index is None:
            return func(*args, **kw)
        self._check(dy, w, x)
        c.need(self.inputs < 15 and index == (90, 88, 86)[self.inputs % 3]
               and w.shape == self.filters[index] and w.is_contiguous() and w.storage_offset() == 0
               and x.shape == (1, w.shape[1], 192, 256) and dy.shape == (1, w.shape[0], 192, 256)
               and tuple(p["output_mask"]) == (True, True, True) and p["groups"] == 1 and not p["transposed"]
               and tuple(p["stride"]) == tuple(p["dilation"]) == (1, 1)
               and tuple(p["padding"]) == (w.shape[-1] // 2,) * 2
               and tuple(p["output_padding"]) == (0, 0), "decoder input gradient")
        _, dw, db = func(*args, **kw)
        joint = index == 86 and c.RUN_ID in c.DECODER_WEIGHT_RUNS
        upstream = self.carry.upstream(dy, "decoder") if self.carry is not None else dy.double()
        if index == 88 and self.carry is not None and self.carry.filter_precision:
            self.carry.bind_operand("core.core.final_rgb_decoder.base.layers.2", dy, upstream)
        dx, filter_grad, _ = func(upstream, x.double(), w.double(), p["bias_sizes"], p["stride"], p["padding"],
                                  p["dilation"], p["transposed"], p["output_padding"], p["groups"], (True, joint, False))
        if joint:
            c.need(filter_grad.shape == w.shape and filter_grad.dtype == torch.float64
                   and filter_grad.device == self.device, "decoder filter gradient")
            dw = filter_grad.float()
            self.filter_calls += 1
        self.inputs += 1
        low = numeric.observe_boundary('decoder.' + str(index), dx, dx.float(), self.pair)
        if self.carry is not None and index != 86:
            self.carry.save(dx, low)
        return low, dw, db


@contextmanager
def _ordered_precision(model, pair=None):
    with _fixed_convolutions(), _OrderedAdjoints(model, pair) as ordered:
        yield ordered
        ordered.verify()


@contextmanager
def output_training_precision(model, guard):
    from .native_stage0_p40_precision import stage0_weight_precision
    from .native_stage0_output_precision import OutputWeightPrecision
    c.need(__debug__, "registered precision checks require assertions")
    pair = _ActivationAdjoint() if c.RUN_ID in c.PAIRED_NORM_RUNS else None
    scope = _StemBiasPrecision(model, guard, pair) if c.RUN_ID in c.STEM_REDUCTION_RUNS else nullcontext()
    extra = _TerrainInputPrecision(model, pair) if c.RUN_ID in c.TERRAIN_INPUT_RUNS else nullcontext()
    ordered = _ordered_precision(model, pair) if c.RUN_ID in c.ORDERED_ADJOINT_RUNS else nullcontext()
    filters = (pair.carry.filter_vjps(model) if pair is not None and pair.carry is not None
               and pair.carry.filter_precision else nullcontext())
    with (filters, ordered as adjoints, extra as inputs, scope as bias, stage0_weight_precision(model, guard) as terrain,
          OutputWeightPrecision(model, guard) as output):
        yield tuple(x for x in (terrain, output, bias, inputs, adjoints) if x is not None)
    if inputs is not None:
        inputs.verify()
    if bias is not None:
        c.need(bias.calls == 5, "incomplete stem bias gradients")
        c.need(bias.norm_calls == (5 if c.RUN_ID in c.STEM_NORM_RUNS else 0),
               "incomplete stem normalization gradients")
    c.need(output.calls == 5, "incomplete output-weight gradients")


def training_precision(model, guard):
    if c.RUN_ID in OUTPUT_RUNS:
        return output_training_precision(model, guard)
    if c.RUN_ID != PRECISION_RUN:
        return nullcontext()
    from .native_stage0_p40_precision import stage0_weight_precision
    return stage0_weight_precision(model, guard)


def precision_receipt(mode):
    if c.RUN_ID in OUTPUT_RUNS:
        terrain, output = mode[:2]
        c.need(terrain.calls == output.calls == 5, "incomplete terrain or RGB weight gradients")
        if c.RUN_ID in c.STEM_REDUCTION_RUNS:
            expanded = c.RUN_ID in c.TERRAIN_INPUT_RUNS
            ordered = c.RUN_ID in c.ORDERED_ADJOINT_RUNS
            c.need(len(mode) == 3 + int(expanded) + int(ordered) and mode[2].calls == 5, "incomplete stem bias gradients")
            if expanded:
                c.need(mode[2].norm_calls == 5, "incomplete stem normalization gradients")
                mode[3].verify()
                receipt = {"profile": TERRAIN_INPUT_PROFILE, "normInputCalls": 80, "convInputCalls": 75,
                           "biasCalls": 5, "terrainCalls": 5, "outputCalls": 5}
                if c.RUN_ID in c.TERRAIN_BIAS_RUNS:
                    receipt.update(profile=TERRAIN_BIAS_PROFILE, terrainConvBiasCalls=sum(mode[3].bias_calls.values()))
                if c.RUN_ID in c.TERRAIN_WEIGHT_RUNS:
                    receipt.update(profile=TERRAIN_WEIGHT_PROFILE, terrainWeightCalls=sum(mode[3].weight_calls.values()))
                if ordered:
                    mode[4].verify()
                    receipt.update(profile=ORDERED_PROFILE, decoderInputCalls=mode[4].inputs,
                                   orderedBilinearCalls=mode[4].upsamples, siluCalls=mode[4].activations)
                    if c.RUN_ID in c.DECODER_WEIGHT_RUNS:
                        receipt.update(profile=DECODER_WEIGHT_PROFILE, decoderFilterCalls=mode[4].filter_calls)
                    if c.RUN_ID in c.PAIRED_NORM_RUNS:
                        receipt.update(profile=PAIRED_NORM_PROFILE, pairedNormCalls=mode[4].pair.calls)
                    if c.RUN_ID in c.PAIRED_CONV_RUNS:
                        receipt.update(profile=PAIRED_CONV_PROFILE, pairedConvCalls=mode[3].conv_pair.calls)
                return receipt
            if c.RUN_ID == c.STEM_NORM_RUN:
                c.need(mode[2].norm_calls == 5, "incomplete stem normalization gradients")
                return {"profile": NORM_PROFILE, "normInputCalls": 5, "biasCalls": 5,
                        "terrainCalls": 5, "outputCalls": 5}
            return {"profile": STEM_PROFILE, "biasCalls": 5, "terrainCalls": 5, "outputCalls": 5}
        c.need(len(mode) == 2, "unexpected precision component")
        return {"profile": OUTPUT_PROFILE, "terrainCalls": terrain.calls, "outputCalls": output.calls}
    from .native_stage0_p40_precision import PROFILE
    c.need(mode.calls == 5, "incomplete P40 gradients")
    return {"profile": PROFILE, "calls": mode.calls}


def bind_training_precision(trial):
    if c.numeric_qualification or c.numeric_recovery():
        trial.lineage["numericRevision"] = c.NUMERIC_REVISION
    if c.RUN_ID in OUTPUT_RUNS:
        trial.lineage["trainingNumericProfile"] = {
            **dict.fromkeys(c.TERRAIN_WEIGHT_RUNS, TERRAIN_WEIGHT_PROFILE),
            c.ORDERED_ADJOINT_RUN: ORDERED_PROFILE,
            **dict.fromkeys(c.DECODER_WEIGHT_RUNS, DECODER_WEIGHT_PROFILE),
            c.PAIRED_NORM_RUN: PAIRED_NORM_PROFILE,
            **dict.fromkeys(c.PAIRED_CONV_RUNS, PAIRED_CONV_PROFILE),
            c.TERRAIN_BIAS_RUN: TERRAIN_BIAS_PROFILE, c.TERRAIN_INPUT_RUN: TERRAIN_INPUT_PROFILE,
            c.STEM_NORM_RUN: NORM_PROFILE,
            c.STEM_BIAS_RUN: STEM_PROFILE}.get(c.RUN_ID, OUTPUT_PROFILE)
    elif c.RUN_ID == PRECISION_RUN:
        from .native_stage0_p40_precision import PROFILE
        trial.lineage["trainingNumericProfile"] = PROFILE


@contextmanager
def capture_failed_gradient(model, guard):
    """Keep only the named failed parameter's five original VJPs on a numerical stop."""
    from .terrain_ecology_native_joint_priority_device_v1 import COMPONENTS_IN_ORDER, observe_generator_gradients, _OBSERVER
    import re
    groups = []
    outer = _OBSERVER.get()
    def observe(stage, label, gradients):
        if outer is not None:
            outer(stage, label, gradients)
        if stage == "complete":
            c.need(label == COMPONENTS_IN_ORDER[len(groups)] and len(gradients) == 109, "wrong gradient capture order")
            groups.append(gradients)
    try:
        with observe_generator_gradients(observe):
            yield
    except ValueError as error:
        match = re.fullmatch(r"actual four-term total gradient identity differs at parameter (\d+)", str(error))
        if match and len(groups) == 5:
            try:
                guard()
                index = int(match[1])
                name, weight = tuple(model.named_parameters())[index]
                values = [group[index] for group in groups]
                c.need(sum(v.numel()*v.element_size() for v in values if v is not None) <= 8*c.MIB, "failure tensor budget")
                payload = {"parameterIndex": index, "name": name, "shape": list(weight.shape),
                           "labels": list(COMPONENTS_IN_ORDER),
                           "gradients": [None if v is None else v.detach().cpu().clone() for v in values]}
                stream = io.BytesIO()
                torch.save(payload, stream)
                c.need(stream.tell() <= 9*c.MIB, "serialized failure tensor budget")
                error.native_failed_gradient = stream.getvalue()
            except Exception as secondary:
                error.native_gradient_capture_issue = str(secondary)[:500]
        raise
    finally:
        groups.clear()


def stage0_objective(profile, model):
    # Use the original native 0.1 term, with no weight override or boundary auxiliary.
    if c.RUN_ID in CORE_RUNS:
        c.need(profile._SUPPORT_SUCCESSOR.get() is None and profile._BOUNDARY.get() is None,
               "foreign loss scope for core balance")
        return nullcontext()
    return profile.native_support_successor(model)


def support_pair(trial, guard):
    import painter_stage4_rock_background_training_profile_v1 as profile
    with stage0_objective(profile, trial.g), training_precision(trial.g, guard) as mode:
        if mode is None:
            return trial.train_one(guard)
        def before_generator_update(*_):
            precision_receipt(mode)
        hook = trial.go.register_step_pre_hook(before_generator_update)
        try:
            scope = capture_failed_gradient(trial.g, guard) if c.RUN_ID in OUTPUT_RUNS else nullcontext()
            with scope:
                row = trial.train_one(guard)
        finally:
            hook.remove()
    row["trainingNumerics"] = precision_receipt(mode)
    return row


def check_policy(policy,trial):
    expected={"runId":c.RUN_ID,"model":c.registered_model(c.RUN_ID),"stage":0,
              "geometry":[256,192],"seed":20260929,"origin":"fresh_stage0_no_parent"}
    c.need(all(policy[k]==v for k,v in expected.items()) and policy["initialState"]==trial.lineage["initialState"],"wrong registered origin")
    if c.RUN_ID in c.STEM_REDUCTION_RUNS:
        profile = {"profile": STEM_PROFILE, "parameters": [1, 40, 90],
                   "bias": STEM_BIAS, "callsPerParameter": 5}
        if c.RUN_ID in c.STEM_NORM_RUNS:
            profile.update(profile=NORM_PROFILE, normInput=FIRST_NORM)
        if c.RUN_ID in c.TERRAIN_INPUT_RUNS:
            profile.update(profile=TERRAIN_INPUT_PROFILE, terrainNormInputs=16, terrainConvInputs=15)
        if c.RUN_ID in c.TERRAIN_BIAS_RUNS:
            profile.update(profile=TERRAIN_BIAS_PROFILE, terrainConvBiases=15)
        if c.RUN_ID in c.TERRAIN_WEIGHT_RUNS:
            profile.update(profile=TERRAIN_WEIGHT_PROFILE, terrainWeights=list(TERRAIN_PLAIN_WEIGHTS))
        if c.RUN_ID in c.ORDERED_ADJOINT_RUNS:
            profile.update(profile=ORDERED_PROFILE, decoderWeights=[86, 88, 90],
                           orderedBilinear=3, silu=27, cudnnDeterministic=True)
        if c.RUN_ID in c.DECODER_WEIGHT_RUNS:
            profile.update(profile=DECODER_WEIGHT_PROFILE, decoderFilter=86)
        if c.RUN_ID in c.PAIRED_NORM_RUNS:
            profile.update(profile=PAIRED_NORM_PROFILE, pairedTerrainNorms=16)
        if c.RUN_ID in c.PAIRED_CONV_RUNS:
            profile.update(profile=PAIRED_CONV_PROFILE, pairedTerrainConvs=15)
        c.need(policy["trainingNumerics"] == profile, "unregistered stem reduction")
    if c.RUN_ID in c.CONTRAST_RUNS:
        c.need(trial.lineage["model"] == trial.g.capability_version == expected["model"]
               and trial.lineage["numericRule"] == trial.g.numeric_rule, "wrong terrain contrast lineage")
    for field,source in (("sourceRelease","dataset"),("trainMembership","trainMembership"),("validationMembership","validationMembership")):
        c.need(all(policy[field][k]==trial.lineage[source][k] for k in ("path","sha256")),"wrong data release")
        check_ref(policy[field])
    numeric={"epochs":24,"trainPerEpoch":48,"segments":48,"pairsPerSegment":24,"maxG":1152,"maxD":1152,
             "maxSegmentSeconds":840,"maxRunSeconds":32400,"maxOutputMiB":128,"maxGpuFraction":.7,"minFreeVramMiB":2048,"maxTemperatureC":85}
    c.need(all(policy["budget"][k]==v for k,v in numeric.items()),"registered ceilings")
    if c.RUN_ID in SUPPORT_RUNS:
        weight = 0.1 if c.RUN_ID in CORE_RUNS else 1.0
        c.need(policy["objective"]=={"baseWeight":0.1,"objectSupportStructureWeight":weight,"allOtherTermsUnchanged":True},
               "unregistered successor objective")
        for item in c.execution_programs(policy):check_ref(item)
        policy_sha=c.binding(c.POLICY)["sha256"]
        base=c.CONTINUATION_BASE if c.CONTINUATION is not None else c.RUN
        root=base.parent/(c.RUN_ID+("-qualification-independent-1699-r4" if c.numeric_recovery() else "-qualification"))
        previous=None
        for phase in ("cpu","gpu-first24","gpu-last24","pair","restore"):
            folder=root/(phase+"-"+policy_sha);term=c.read(folder/"terminal.json")
            c.need(term["status"]==("cpu_qualified_single_train_case" if phase=="cpu" and c.RUN_ID==SUPPORT_RUNS[0] else "completed")
                   and term["runId"]==c.RUN_ID and term["policy"]==c.binding(c.POLICY),"failed qualification")
            ticket=c.read(c.bound(term["ticket"],folder/"ticket.json"))
            result=c.read(c.bound(term["result"],folder/"result.json"))
            owned=c.read(c.bound(term["ownership"],folder/"ownership.json"))
            if c.numeric_recovery():
                c.need(term["package"] == ticket["package"] == c.binding(c.POLICY.with_name(
                       "ai-painter-native-stage0-qualification-v5.json")) and term["attempt"] == ticket["attempt"],
                       "wrong numeric qualification package")
            c.need(result["pid"]==owned["proof"]["rootPid"] and result["ticket"]==term["ticket"]
                   and owned["proof"]["exitCode"]==owned["proof"]["activeProcessesAfterCleanup"]==0
                   and owned["cleanupConfirmed"] and owned["guardReleaseConfirmed"],"qualification owner")
            if previous is not None:c.need(ticket["previousPhase"]==previous,"qualification predecessor")
            previous=c.binding(folder/"terminal.json")
        return
    check_ref(policy["qualification"]);check_ref(policy["optimizerQualification"])
    g=c.read(c.ROOT/policy["qualification"]["path"])
    c.need(g["actualTrainCases"]==48 and g["fullGeneratorGradients"]==240 and g["optimizerUpdates"]==0 and
           {x["id"] for x in g["samples"]}==set(trial.ids),"incomplete current numerical gate")
    for sample in g["samples"]:check_ref(sample)
    q=c.read(c.ROOT/policy["optimizerQualification"]["path"])
    c.need(q["aggregateModelOptimizers"]=={"G":2,"D":2} and q["bothDeviceReloadsRgbRawIdentical"] and q["deviceRngExact"],"missing real optimizer/restore")
    programs={item["path"]:item for item in policy["programs"]}
    required=("ml/ai-painter/scripts/native_stage0_formal_worker.py","ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_contract.py",
              "ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_device.py",*trial.lineage["sources"])
    c.need(all(k in programs for k in required),"missing program identity")
    for item in programs.values():check_ref(item)


class Guard:
    def __init__(self,root,folder,ticket,inspect):
        self.root,self.folder,self.ticket,self.inspect=root,folder,ticket,inspect
        self.charge=False
        self.peaks={"cardUsedMiB":0,"minimumCardFreeMiB":None,"temperatureC":0,"allocatedBytes":0,"reservedBytes":0,"jobBytes":0,"retainedBytes":0}
        self.latest={};self.last_heartbeat=0.;self.completed={"D":ticket["startPair"],"G":ticket["startPair"]}
        self.heartbeat = None
        if c.RUN_ID in (SHARED_HEARTBEAT, *c.CONTRAST_RUNS) and ticket["phase"] != "verify_final":
            deadline = min(c.timestamp(ticket[k]) for k in ("segmentDeadlineUtc", "runDeadlineUtc"))
            self.heartbeat = c.TrainingHeartbeat(root, folder, deadline)

    def check(self,phase="training_guard"):
        if c.RUN_ID in (*SUPPORT_RUNS,"stage0-native-256-support-structure-device-diag-v1"):
            from native_stage0_formal_worker import checked_card as checked_snapshot
        else:
            from telemetry import checked_snapshot
        import run_stage4_mvp_structured_object_v18_readonly_gpu_qualification as mem
        t=self.ticket;now=time.time()
        c.need(now<min(c.timestamp(t["segmentDeadlineUtc"]),c.timestamp(t["runDeadlineUtc"])) and
               not (self.root/"cancel").exists() and not (self.folder/"cancel").exists(),"wall/cancel")
        guard=c.read(c.ACTIVE);c.need(guard["runnerPid"]==t["ownerRunnerPid"],"lost owned resource")
        if self.heartbeat:
            self.heartbeat.check_time()
        c.need(psutil.virtual_memory().available>=10*2**30 and shutil.disk_usage(self.root).free>=2048*c.MIB,"host/disk headroom")
        used=c.room(self.root,reserve=(64*c.MIB+1*c.MIB+65536 if self.charge else 65536))
        if c.RUN_ID in (OWNED_SAMPLING, *CORE_RUNS):
            card=c.owned_card_stream.check(self.folder, t["phase"]=="verify_final", phase=="entry",
                                           min(c.timestamp(t["segmentDeadlineUtc"]),c.timestamp(t["runDeadlineUtc"])))
        else:
            cmd=["nvidia-smi","--query-gpu=uuid,memory.total,memory.used,memory.free,temperature.gpu","--format=csv,noheader,nounits"]
            value=subprocess.run(cmd,capture_output=True,text=True,check=True,timeout=4,creationflags=subprocess.CREATE_NO_WINDOW)
            card=checked_snapshot(value.stdout,phase=="entry")
        job=self.inspect();total=card["totalMiB"]*c.MIB
        allocated=reserved=0
        if torch.cuda.is_initialized():
            torch.cuda.synchronize();avail,ctotal=torch.cuda.mem_get_info(0)
            allocated=torch.cuda.max_memory_allocated(0);reserved=torch.cuda.max_memory_reserved(0)
            c.need(avail>=2048*c.MIB,"CUDA free VRAM")
            mem.check_memory(total=ctotal,reserved=reserved,allocated=allocated,device_used=ctotal-avail,fraction=.7)
            mem.check_memory(total=total,reserved=torch.cuda.memory_reserved(0),allocated=torch.cuda.memory_allocated(0),device_used=card["usedMiB"]*c.MIB,fraction=.7)
        peak=self.peaks
        peak["cardUsedMiB"]=max(peak["cardUsedMiB"],card["usedMiB"])
        peak["minimumCardFreeMiB"]=card["freeMiB"] if peak["minimumCardFreeMiB"] is None else min(peak["minimumCardFreeMiB"],card["freeMiB"])
        for key,x in (("temperatureC",card["temperatureC"]),("allocatedBytes",allocated),("reservedBytes",reserved),("jobBytes",job["peakJobBytes"]),("retainedBytes",used)):
            peak[key]=max(peak[key],x)
        self.latest={"phase":phase,"utc":c.now(),"card":card,"job":job,"completedInMemory":dict(self.completed)}
        if now-self.last_heartbeat>=2 or phase in ("entry","segment_complete"):
            hb="readback-heartbeat.json" if t["phase"]=="verify_final" else "heartbeat.json"
            raw=c.encoded({"workerPid":os.getpid(),"runId":c.RUN_ID,"segment":t["segment"],**self.latest,"peaks":dict(peak)})
            reserve=64*c.MIB+1*c.MIB+65536 if self.charge else 65536
            if self.heartbeat:
                self.heartbeat.update(raw, reserve, final=phase=="segment_complete")
            else:
                c.publish(self.folder/hb,raw,self.root,replace=True,reserve=reserve,
                          deadline=c.timestamp(t["segmentDeadlineUtc"]))
            self.last_heartbeat=now


def device_install():
    uuid="GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd"
    c.need(os.environ.get("CUDA_VISIBLE_DEVICES")==uuid and os.environ.get("PYTORCH_ALLOC_CONF")=="max_split_size_mb:128" and
           not torch.cuda.is_initialized(),"device environment")
    torch.cuda.set_device(0);torch.cuda.set_per_process_memory_fraction(.7,0)
    c.need(str(torch.cuda.get_device_properties(0).uuid).lower().removeprefix("gpu-")==uuid.lower().removeprefix("gpu-") and
           torch.cuda.get_allocator_backend()=="native","device/allocator")
    return torch.device("cuda:0")


def _formal_lineage(trial, policy_sha):
    trial.lineage.update(scope="native_stage0_formal_training_v1", runId=c.RUN_ID,
                         policySha256=policy_sha, executionDevice="cuda:0")
    if c.RUN_ID in SUPPORT_RUNS:
        trial.lineage.update(scope="native_stage0_formal_training_v2", pair=c.RUN_ID,
                             objectSupportStructureWeight=0.1 if c.RUN_ID in CORE_RUNS else 1.0)
        bind_training_precision(trial)


def _isolated_failure_state(ticket, trial):
    """Decode the verified, unpublished CPU capture only into an isolated replay."""
    from .native_stage0_training import GPU_SCHEMA
    path = c.NUMERIC_PRIOR/"segments/46/failed-pre-pair.pt"
    saved = deserialize_checkpoint(c.bound(ticket["failure"], path).read_bytes())
    c.need(ticket["phase"] in ("replay-old", "replay-fixed")
           and saved["role"] == "native_stage0_unpublished_pre_pair_failure_evidence_v1"
           and saved["position"] == position(trial.ids, 1092)
           and saved["counts"] == {"generator":1092, "discriminator":1092}
           and saved["lineage"] == trial.lineage and saved["modes"] == c.primitive_modes(trial.expected_modes),
           "V30 isolated failed-state identity")
    return serialize_checkpoint({"schema": GPU_SCHEMA, "lineage": saved["lineage"], "counts": saved["counts"],
        "historySha256": saved["history"], "models": saved["networks"], "optimizers": saved["optimizers"],
        "modes": trial.expected_modes, "rng": saved["rng"], "accelerator": saved["accelerator"]})


def _numeric_replay(trial, checker, ticket, folder, start):
    phase = ticket["phase"]
    events, rows, hooks = [], [], []
    expected = ["D", "G"]*(1093-start)
    if phase == "replay-old":
        expected = ["D"]  # A successful G step would contradict the old failure.
    def record(name, kind):
        def hook(*_):
            i = len(events)
            c.need(i < len(expected) and name == expected[i] and i < 48, "V30 isolated update limit or order")
            if kind == "confirmed":
                events.append(name)
                checker.completed[name] += 1
            c.publish(folder/f"update-{i+ticket.get('updateOffset',0):02d}-{kind}.json", c.encoded({"event": kind, "name": name,
                      "pair": start+i//2+1, "completedInMemory": checker.completed, "pid":os.getpid(),
                      "atUtc":c.now()}), folder, reserve=65*c.MIB+65536)
            checker.check(name+"_"+kind)
        return hook
    for opt, name in ((trial.do,"D"), (trial.go,"G")):
        hooks.append(opt.register_step_pre_hook(record(name, "intent")))
        hooks.append(opt.register_step_post_hook(record(name, "confirmed")))
    failure = None
    try:
        checker.charge = True
        for index in range(start, 1093):
            checker.check("before_pair")
            try:
                row = support_pair(trial, checker.check)
            except ValueError as error:
                if phase != "replay-old":
                    raise
                folder36 = c.NUMERIC_PRIOR/"segments/46"
                original = c.read(folder36/"pair-failure.json")
                c.need(str(error) == original["firstError"] and checker.completed == original["completedInMemory"],
                       "V30 replay did not reproduce original failure")
                pin = original["failedParameterGradients"]
                archived = deserialize_checkpoint(c.bound(pin, folder36/"failed-parameter-vjps.pt").read_bytes())
                new = deserialize_checkpoint(error.native_failed_gradient)
                c.need(new.keys() == archived.keys() and all(new[k] == archived[k] for k in new if k != "gradients")
                       and len(new["gradients"]) == len(archived["gradients"]) == 5
                       and all((a is None and b is None) or
                               (a is not None and b is not None and a.dtype == b.dtype and torch.equal(a, b))
                               for a,b in zip(new["gradients"], archived["gradients"])), "V30 original VJPs differ")
                failure = {"detail": str(error), "original": pin, "identical": True,
                           "gradients": c.publish(folder/"failed-parameter-vjps.pt", error.native_failed_gradient, folder)}
                break
            c.need(row["position"] == position(trial.ids,index) and row["counts"] ==
                   {"generator":index+1, "discriminator":index+1}, "V30 isolated cursor")
            rows.append(row)
        c.need(events == expected and (failure is not None) == (phase == "replay-old"), "V30 isolated result")
    finally:
        for hook in hooks:
            hook.remove()
    checker.charge = False
    return {"added": {k: events.count(k) for k in ("D","G")}, "reproduced": failure is not None,
            "failure": failure, "trainingRows": rows, "updates": events, "formalUpdates": 0}


def numeric_job(ticket, folder, inspect, shared):
    """Use the original strict GPU loader before changing the one authorized lineage field."""
    import prepare_native_stage0_training as entry
    phase = ticket["phase"]
    start = 1092 if phase in ("replay-old", "replay-fixed") else 1080
    t = dict(ticket, segment=46, startPair=start, segmentDeadlineUtc=ticket["deadlineUtc"], runDeadlineUtc=ticket["deadlineUtc"])
    if phase == "replay-parent":
        checker = shared["guard"]
        c.need(checker.folder == folder and checker.ticket["phase"] == "replay-fixed"
               and checker.ticket["deadlineUtc"] == t["deadlineUtc"] and not checker.charge
               and checker.completed == {"D":1093, "G":1093}, "V30 replay handover")
        checker.ticket = t
        checker.completed = {"D":start, "G":start}
        checker.check("independent_parent_load")
    else:
        checker = Guard(folder, folder, t, inspect)
        checker.check("entry")
        shared["guard"] = checker
    torch.manual_seed(20260929)
    np.random.seed(20260929)
    random.seed(20260929)
    trial, _ = entry.dataset(corrected_policy())
    if phase != "replay-parent":
        device = device_install()
        shared["device"] = device
    else:
        installed = shared["device"]
        c.need(phase == "replay-parent" and ticket["updateOffset"] == 2 and installed == torch.device("cuda:0")
               and torch.cuda.current_device() == 0 and torch.cuda.get_allocator_backend() == "native",
               "V30 combined replay device")
        device = installed
    torch.cuda.manual_seed(20260929)
    _formal_lineage(trial, ticket["policy"]["sha256"])
    trial.lineage["numericRevision"] = "v30-numeric-r2"
    seal = c.read(c.bound(ticket["previous"], c.NUMERIC_PRIOR/"segments/45/seal.json"))
    original = ticket["checkpoint"]
    result = {"original": original, "added":{"D":0, "G":0}, "optimizerUpdates":0}
    if start == 1092:
        raw = _isolated_failure_state(ticket, trial)
        trial.restore(raw, hashlib.sha256(raw).hexdigest(), start, device=device)
    else:
        if phase == "reload":
            prior = folder.parent / "migrate"
            migration = c.binding(prior/"result.json")
            receipt = c.read(prior/"result.json")
            c.need(receipt["pid"] != os.getpid() and receipt["phase"] == "migrate" and receipt["original"] == original
                   and receipt["revision"] == ticket["revision"] and receipt["stateDigest"] == seal["stateDigest"]
                   and receipt["optimizerUpdates"] == 0, "V30 independent migration reload")
            trial.lineage["numericRevision"] = ticket["revision"]
            cp = receipt["checkpoint"]
            path = prior/"recovery.pt"
            result.update(migration=migration, checkpoint=cp)
        else:
            cp = original
            path = c.NUMERIC_PRIOR/"segments/45/recovery.pt"
        trial.restore(c.bound(cp,path).read_bytes(), cp["sha256"], start, device=device)
        c.need(c.state_digests(trial) == seal["stateDigest"], "V30 migration changed sealed state")
    result["beforeStates"] = c.state_digests(trial)
    checker.check("restored")
    if phase in ("replay-fixed", "replay-parent", "migrate"):
        trial.lineage["numericRevision"] = ticket["revision"]
    if phase == "migrate":
        cp = c.publish(folder/"recovery.pt", trial.save_bytes(), folder, reserve=65536)
        result.update(checkpoint=cp, checkpointVerification=verify_checkpoint(folder/"recovery.pt", trial, seal["stateDigest"], 1080))
    elif phase != "reload":
        result.update(_numeric_replay(trial, checker, ticket, folder, start))
        result["optimizerUpdates"] = sum(result["added"].values())
    after = c.state_digests(trial)
    if phase in ("migrate", "reload"):
        c.need(after == result["beforeStates"] == seal["stateDigest"], "V30 migration not lossless")
    checker.check("segment_complete")
    result.update(stateDigest=after, counts=dict(trial.counts), historySha256=trial.history_hash, peaks=dict(checker.peaks))
    return result


def check_v30_anchor():
    """Read-only CPU reconstruction of the signed predecessor. No CUDA, forwards or updates."""
    from .native_stage0_training import restore_rng
    import prepare_native_stage0_training as entry
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    policy = c.binding(c.POLICY)
    c.need(c.RUN_ID == c.WORKER_ENTRY_RUN and c.CONTINUATION is None
           and policy["sha256"] == "a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d"
           and os.environ.get("CUDA_VISIBLE_DEVICES") == "" and not torch.cuda.is_initialized(),
           "V30 CPU reconstruction boundary")
    anchor, result = c.v30_anchor(c.RUN)
    path = c.ROOT / anchor["checkpoint"]["path"]
    trial, _ = entry.dataset(corrected_policy())
    _formal_lineage(trial, policy["sha256"])
    proof = verify_checkpoint(path, trial, result["stateDigest"], 360)
    c.need(proof == result["checkpointVerification"] and proof["checkpoint"] == anchor["checkpoint"],
           "V30 checkpoint reconstruction")
    data = deserialize_checkpoint(path.read_bytes())
    c.need(set(data) == {"schema", "lineage", "counts", "historySha256", "models", "modes", "optimizers", "rng", "accelerator"}
           and len(data["models"]) == len(data["optimizers"]) == 2 and data["modes"] == trial.expected_modes
           and all(torch.isfinite(t).all().item() for net in data["models"] for t in net.values()),
           "V30 network, mode or gradient state")
    history = trial.history_hash
    for index in range(360):
        pos = position(trial.ids, index)
        history = trial.next_hash(history, pos)
        if index >= 336:
            row = result["trainingRows"][index-336]
            c.need(row["position"] == pos and row["historySha256"] == history
                   and row["counts"] == {"generator": index+1, "discriminator": index+1}, "V30 sealed cursor")
    c.need(history == data["historySha256"] == result["historySha256"], "V30 exposure history")
    saved = data["accelerator"]
    c.need(set(saved) == {"device", "uuid", "torch", "cuda", "rng"} and saved["device"] == "cuda:0"
           and saved["uuid"].lower().removeprefix("gpu-") == "48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd"
           and saved["torch"] == str(torch.__version__) and saved["cuda"] == torch.version.cuda
           and saved["rng"].dtype == torch.uint8 and saved["rng"].ndim == 1 and saved["rng"].numel() > 0,
           "V30 CUDA environment or RNG")
    before = rng()
    try:
        restore_rng(data["rng"])
        c.need(state_fingerprints(rng()) == state_fingerprints(data["rng"]), "V30 CPU RNG restore")
    finally:
        restore_rng(before)
    trial.reader_check()
    c.bound(anchor["checkpoint"], path)
    c.need(not torch.cuda.is_initialized(), "unexpected CUDA initialization")
    return {"schema": "native-stage0-v30-1689-anchor-v1", "runId": c.RUN_ID, "policy": policy, **anchor, **proof,
            "counts": data["counts"], "pairs": 360, "historySha256": history, "nextPosition": position(trial.ids, 360),
            "threads": torch.get_num_threads(), "cudaInitialized": False, "cudaRngBytes": saved["rng"].numel(),
            "optimizerUpdates": 0, "modelForwards": {"G": 0, "D": 0}}


def verify_checkpoint(path,trial,expected,count):
    import prepare_native_stage0_training as entry
    from .native_stage0_training import GPU_SCHEMA
    # Independent fresh CPU G/D and AdamW instances, using reread bytes.
    data=deserialize_checkpoint(path.read_bytes())
    c.need(data["schema"]==GPU_SCHEMA and data["lineage"]==trial.lineage and data["counts"]=={"generator":count,"discriminator":count},"disk checkpoint identity")
    fresh,_=entry.dataset(corrected_policy())
    for i,(net,opt) in enumerate(((fresh.g,fresh.go),(fresh.d,fresh.do))):
        net.load_state_dict(data["models"][i],strict=True);opt.load_state_dict(data["optimizers"][i]);optimizer_check(opt,net,count)
    values={"networks":[state_fingerprints(n.state_dict()) for n in (fresh.g,fresh.d)],
        "adamw":[state_fingerprints(o.state_dict()) for o in (fresh.go,fresh.do)],"rng":state_fingerprints(data["rng"]),
        "cudaRng":state_fingerprints(data["accelerator"]["rng"]),"modes":c.primitive_modes(data["modes"]),
        "counts":data["counts"],"history":data["historySha256"]}
    computed={k:hashlib.sha256(c.encoded(v)).hexdigest() for k,v in values.items()}
    c.need(computed==expected,"disk checkpoint field mismatch")
    import painter_stage4_decode1_entry_weight_lifecycle_v1 as lifecycle
    return {"independentCpuReconstruction":True,"deviceRngBytesVerified":True,"checkpoint":c.binding(path),"stateDigest":computed,
            "generatorStateSha256":lifecycle.core.cpu.state_hash(fresh.g)}


def png(array):
    stream=io.BytesIO();Image.fromarray(array).save(stream,format="PNG");return stream.getvalue()


def pre_pair_capture(trial,pos):
    # Stash the real pre-update state on CPU. On an unsafe device measurement
    # the exception path can keep this snapshot without touching CUDA again.
    packet={"role":"native_stage0_unpublished_pre_pair_failure_evidence_v1","position":pos,"lineage":trial.lineage,
            "counts":dict(trial.counts),"history":trial.history_hash,
            "networks":[_cpu_state(n.state_dict()) for n in (trial.g,trial.d)],
            "optimizers":[_cpu_state(o.state_dict()) for o in (trial.go,trial.do)],
            "modes":c.primitive_modes(trial.expected_modes),"rng":rng(),"accelerator":trial.accelerator()}
    return serialize_checkpoint(packet)


def record_failure(folder,root,exc,checker,before,pos):
    record={"atUtc":c.now(),"firstError":str(exc)[:4096],"errorType":type(exc).__name__,"position":pos,"phase":checker.latest,
            "completedInMemory":dict(checker.completed),"officialSegmentCommitted":False,"prePairState":None}
    try:
        if before is not None and shutil.disk_usage(root).free-len(before)>=2048*c.MIB:
            record["prePairState"]=c.publish(folder/"failed-pre-pair.pt",before,root,reserve=c.MIB+65536)
        if c.RUN_ID in OUTPUT_RUNS:
            tensors = getattr(exc, "native_failed_gradient", None)
            record["failedParameterGradients"] = None
            record["gradientCaptureIssue"] = getattr(exc, "native_gradient_capture_issue", None)
            if tensors is not None:
                try:
                    c.need(len(before or b"")+len(tensors) <= 64*c.MIB and
                           shutil.disk_usage(root).free-len(tensors) >= 2048*c.MIB, "failure capture headroom")
                    record["failedParameterGradients"] = c.publish(folder/"failed-parameter-vjps.pt", tensors, root, reserve=c.MIB+65536)
                except Exception as secondary:
                    record["gradientCaptureIssue"] = str(secondary)[:500]
        record["nativeExecutionCalls"]=getattr(exc,"native_execution_calls",None)
        raw=c.encoded(record)
        if len(raw)>c.MIB:
            record["nativeExecutionCalls"]=None;record["metadataOverflow"]=True;raw=c.encoded(record)
        c.publish(folder/"pair-failure.json",raw,root,reserve=65536)
    except Exception as secondary:
        exc.add_note("Failure capture did not replace the original cause: "+str(secondary)[:500])


def append_pair(folder,root,row):
    raw=c.encoded(row)+b"\n"
    c.room(root,len(raw),64*c.MIB+c.MIB+65536)
    with (folder/"pairs.jsonl").open("ab") as stream:
        stream.write(raw);stream.flush();os.fsync(stream.fileno())


def validation(trial,ids,epoch,folder,root,guard,checkpoint):
    import prepare_native_stage0_training as entry
    import painter_stage4_rock_background_training_profile_v1 as profile
    import painter_stage4_decode1_entry_weight_lifecycle_v1 as lifecycle
    import ecology_quality_ranking_v1 as ranking
    import decode1_entry_weight_quality_review_v1 as judge
    import check_stage4_mvp_structured_object_v18_cpu_acceptance as cpu
    from .native_rgb_structured_object_objective_cpu_v17 import OBJECT_CHANNELS,original_object_class_spatial_loss
    class Reader(cpu.BoundReader):
        def path(self,rel):
            return cpu.project_file(self.root,rel)
    reader=Reader(c.ROOT);source_plan=entry.gate.source(reader, corrected_policy())[4] if c.RUN_ID in CORRECTED_RUNS else reader.json(reader.json(entry.gate.R217)["plan"])
    digest=c.state_digests(trial);rows=[];extra={}
    with lifecycle.observation_scope(trial.g,trial.d),torch.no_grad():
        trial.g.eval()
        for i,(sample,identity) in enumerate(entry.development_inputs(corrected_policy())):
            guard.check("evaluation_"+str(i))
            sid=sample["sampleId"];c.need(sid==ids[i],"fixed validation order")
            collect=(epoch==24 and sid==judge.SUBJECT_ID)
            value=profile.sample_forward(trial.g,sample,return_evidence=collect)
            pred,evidence=value if collect else (value,None)
            _,corr=original_object_class_spatial_loss(pred,sample,trial.channels,split="validation",geometry=trial.g.native_stage_geometry)
            b=pred[0].permute(1,2,0).detach().contiguous().cpu().numpy()
            c.need(b.shape==(192,256,3) and np.isfinite(b).all() and b.min()>=0 and b.max()<=1,"bad development RGB")
            image=png(np.rint(255*b).astype(np.uint8))
            ref=c.publish(folder/f"validation-{i:02d}.png",image,root,reserve=65536)
            rows.append({"sampleId":sid,"split":"validation","epoch":epoch,"image":ref,"rawRgbSha256":hashlib.sha256(b.tobytes()).hexdigest(),
                "sourceImage":identity["image"],"conditionPack":identity["conditionPack"],
                "fullRgbMae":float((pred[0]-sample["image"].to(pred.device)).abs().mean()),
                "objectCorrelations":{k:None if k not in corr else float(corr[k]) for k in OBJECT_CHANNELS},
                "maskPixels":{k:int((sample["conditions"][trial.channels.index(k)]>.5).sum()) for k in OBJECT_CHANNELS}})
            if collect:
                def publish(rel,raw):
                    p=c.ROOT/rel
                    c.need(p.parent==folder and p.name in ("responsibilities.f32.zlib","original-256.png"),"189 artifact path")
                    return c.publish(p,raw,root,reserve=65536)
                subject,original,res=judge.subject_artifacts_from_core(reader,source_plan,sample,evidence,trial.g,list(trial.channels),
                    folder.relative_to(c.ROOT).as_posix(),publish,core=lifecycle.core)
                # Retain original interface and exact geometry-bound features.
                extra["responsibility"]={**res,"subject":subject,"original":original}
                with Image.open(io.BytesIO(image)) as src:
                    target=src.resize((1024,768),Image.Resampling.NEAREST)
                    projected=io.BytesIO();target.save(projected,format="PNG")
                c.need(len(projected.getvalue())<=c.MIB,"189 projection budget")
                extra["auditProjection"]=c.publish(folder/"auditor-input-1024.png",projected.getvalue(),root,reserve=65536)
    after=c.state_digests(trial)
    c.need(len(rows)==8 and digest==after and (epoch==12 or "responsibility" in extra),"evaluation incomplete or altered state")
    return {"epoch":epoch,"eligibility":"observation_only" if epoch==12 else "sole_selection_candidate","rows":rows,
            "metrics":ranking.rank_validation_epoch(rows,ids,epoch=epoch,eligible_epochs=(12,24)),"checkpoint":checkpoint,
            "stateBefore":digest,"stateAfter":after,"reloadedBoundary":True,**extra}


class _SegmentTiming:
    """Non-overlapping intervals inside the accepted worker, including CUDA completion."""
    def __init__(self):
        self.start = self.last = time.monotonic_ns()
        self.intervals = {}

    def mark(self, phase):
        if torch.cuda.is_initialized():
            torch.cuda.synchronize()
        stamp = time.monotonic_ns()
        c.need(phase not in self.intervals and stamp >= self.last, "invalid segment clock")
        self.intervals[phase] = stamp - self.last
        self.last = stamp

    def report(self):
        return {"clock": "monotonic_ns", "intervals": self.intervals, "totalNs": self.last-self.start}


def _recover_observation(ticket, root, folder, checker, trial, ids, device, timer):
    """Finish publication from a verified complete segment without calling train_one."""
    n, end = ticket["segment"], ticket["endPair"]
    source = ticket["recovery"]["observationOnly"]
    complete, pairs, raw, restored = c.completed_training(root, folder, ticket)
    trial.restore(raw, complete["checkpoint"]["sha256"], end, device=device)
    states = c.state_digests(trial)
    c.need(states == complete["stateDigest"] and trial.history_hash == complete["historySha256"],
           "V30 recovered observation state")
    for i, row in enumerate(complete["trainingRows"], start=ticket["startPair"]):
        c.need(row["position"] == position(trial.ids, i) and row["counts"] == {"generator": i+1, "discriminator": i+1},
               "V30 recovered observation cursor")
    checker.completed.update(D=end, G=end)
    timer.mark("load")
    checkpoint = c.publish(folder/"recovery.pt", raw, root, reserve=65536)
    proof = verify_checkpoint(folder/"recovery.pt", trial, states, end)
    c.need(checkpoint == complete["checkpoint"] == proof["checkpoint"] and proof["stateDigest"] == states,
           "V30 recovered checkpoint identity")
    if "checkpointVerification" in complete:
        c.need(proof == complete["checkpointVerification"], "V30 recovered checkpoint proof")
    ledger = c.publish(folder/"pairs.jsonl", pairs, root, reserve=65536)
    c.publish(folder/"restore-proof.json", restored, root, reserve=65536)
    c.publish(folder/"observation-restore-proof.json", c.encoded({"runId": c.RUN_ID, "segment": n, "workerPid": os.getpid(),
              "checkpoint": checkpoint, "counts": dict(trial.counts), "stateDigest": states, "receipt": source}), root, reserve=65536)
    timer.mark("verify")
    limit = 8 if n in (24, 48) else 0
    calls = {"G": 0, "D": 0}

    def count(name):
        def observe(*_):
            calls[name] += 1
            c.need(calls[name] <= (limit if name == "G" else 0), "V30 recovery forward limit")
        return observe

    def reject_step(*_):
        c.need(False, "optimizer forbidden in V30 observation recovery")

    hooks = [trial.g.register_forward_pre_hook(count("G")), trial.d.register_forward_pre_hook(count("D")),
             trial.go.register_step_pre_hook(reject_step), trial.do.register_step_pre_hook(reject_step)]
    try:
        observation = validation(trial, ids, n//2, folder, root, checker, checkpoint) if limit else None
    finally:
        for hook in hooks:
            hook.remove()
    timer.mark("observe")
    c.need(calls == {"G": limit, "D": 0} and c.state_digests(trial) == states, "V30 read-only observation changed state")
    checker.check("segment_complete")
    timer.mark("finish")
    return {"schema": "native-stage0-formal-segment-result-v1", "recoveryTiming": timer.report(),
            "counts": trial.counts, "checkpoint": checkpoint, "checkpointVerification": proof,
            "stateDigest": states, "historySha256": trial.history_hash, "trainingRows": complete["trainingRows"],
            "validation": observation, "pairLedger": ledger, "forwardCounts": calls, "peaks": dict(checker.peaks),
            "observationOnly": source, "optimizerUpdates": 0}


def device_segment(ticket,root,folder,inspect):
    timer = _SegmentTiming()
    import prepare_native_stage0_training as entry
    c.need(sys.argv[1]=="--segment","final replay is owned by an independent accepted read-only invocation")
    checker=Guard(root,folder,ticket,inspect);checker.check("entry")
    torch.manual_seed(20260929);np.random.seed(20260929);random.seed(20260929)
    trial,ids=entry.dataset(corrected_policy())
    check_policy(c.read(c.POLICY,8*c.MIB),trial)
    device=device_install();torch.cuda.manual_seed(20260929)
    _formal_lineage(trial, ticket["policySha256"])
    n=ticket["segment"];start=ticket["startPair"];end=ticket["endPair"]
    timer.mark("prepare")
    if c.v30_recovery() and ticket["recovery"].get("observationOnly"):
        return _recover_observation(ticket, root, folder, checker, trial, ids, device, timer)
    if n==1:
        trial.install_cuda(device)
    else:
        prev=c.segment_folder(root,n-1);cp=ticket["previous"]["checkpoint"]
        source = c.NUMERIC_ROOT/"migrate" if c.numeric_recovery() and n == 46 else prev
        trial.restore(c.bound(cp,source/"recovery.pt").read_bytes(),cp["sha256"],start,device=device)
        recovered=c.state_digests(trial);expected=c.read(prev/"result.json")["stateDigest"]
        c.need(recovered==expected,"actual GPU continuation fields")
        c.publish(folder/"restore-proof.json",c.encoded({"runId":c.RUN_ID,"segment":n,"workerPid":os.getpid(),
            "checkpoint":cp,"counts":dict(trial.counts),"stateDigest":recovered,"receipt":ticket["previous"]["receipt"]}),root,reserve=65536)
    timer.mark("load")
    output=[];hooks=[];calls=[0,0];schedule=[]
    journal = c.UpdateJournal(root, folder, ticket) if c.v30_recovery() else None
    def intent(name):
        def cb(*args):
            journal.record("intent", name, checker.completed)
        return cb
    def applied(name):
        def cb(*args):
            checker.completed[name]+=1
            c.need(checker.completed[name]<=end,"optimizer budget")
            if journal:
                journal.record("confirmed", name, checker.completed)
            schedule.append(name);checker.check(name+"_applied")
        return cb
    for net,cap,name,i in ((trial.g,48+(8 if n in (24,48) else 0),"G",0),(trial.d,72,"D",1)):
        def counted(*args,i=i,cap=cap):
            calls[i]+=1;c.need(calls[i]<=cap,"extra forward")
        hooks.append(net.register_forward_pre_hook(counted))
    for opt,name in ((trial.go,"G"),(trial.do,"D")):
        if journal:
            hooks.append(opt.register_step_pre_hook(intent(name)))
        hooks.append(opt.register_step_post_hook(applied(name)))
    try:
        checker.charge=True
        for index in range(start,end):
            pos=position(trial.ids,index);before=None
            try:
                checker.check("before_pair")
                c.publish(folder/"active-pair.json",c.encoded({"position":pos,"startCounts":trial.counts,"atUtc":c.now()}),root,
                          reserve=64*c.MIB+c.MIB+65536,replace=True,deadline=c.timestamp(ticket["segmentDeadlineUtc"]))
                before=pre_pair_capture(trial,pos)
                if c.RUN_ID in SUPPORT_RUNS:
                    row=support_pair(trial,checker.check)
                else:
                    row=trial.train_one(checker.check)
            except BaseException as exc:
                record_failure(folder,root,exc,checker,before,pos)
                raise
            c.need(row["position"]==position(trial.ids,index) and schedule[-2:]==["D","G"] and
                   checker.completed=={"D":index+1,"G":index+1},"real pair not complete")
            append_pair(folder,root,row);output.append(row)
        checker.charge=False
        c.need(len(output)==24 and schedule==["D","G"]*24 and trial.counts=={"generator":end,"discriminator":end},"segment incomplete")
        timer.mark("updates")
        states=c.state_digests(trial)
        raw = trial.save_bytes()
        complete = {}
        if journal:
            c.need(journal.index == 96 and calls == [48, 72], "V30 incomplete training transaction")
            expected = {"path": (folder/"recovery.pt").relative_to(c.ROOT).as_posix(), "bytes": len(raw),
                        "sha256": hashlib.sha256(raw).hexdigest()}
            record = {"schema": "native-stage0-training-prepared-v1", "ticket": c.binding(folder/"ticket.json"),
                      "workerPid": os.getpid(), "attemptId": ticket["recovery"]["balance"]["attemptId"],
                      "counts": trial.counts, "checkpoint": expected, "restoreProof": c.binding(folder/"restore-proof.json"),
                      "stateDigest": states, "historySha256": trial.history_hash, "trainingRows": output,
                      "pairLedger": c.binding(folder/"pairs.jsonl"), "updateLedger": c.binding(journal.path),
                      "forwardCounts": {"G": calls[0], "D": calls[1]}, "peaks": dict(checker.peaks),
                      "trainingTiming": timer.report(), "atUtc": c.now()}
            c.publish(folder/"training-prepared.json", c.encoded(record), root, reserve=len(raw)+65536)
        checkpoint=c.publish(folder/"recovery.pt",raw,root,reserve=65536)
        del raw
        timer.mark("save")
        proof=verify_checkpoint(folder/"recovery.pt",trial,states,end)
        if journal:
            c.need(proof["checkpoint"] == checkpoint == expected, "V30 persisted checkpoint changed")
            record.update(schema="native-stage0-training-complete-v1", checkpointVerification=proof,
                          trainingTiming=timer.report(), atUtc=c.now())
            complete["trainingComplete"] = c.publish(folder/"training-complete.json", c.encoded(record), root, reserve=65536)
        timer.mark("verify")
        observation=validation(trial,ids,n//2,folder,root,checker,checkpoint) if n in (24,48) else None
        timer.mark("observe")
        c.need(calls==[48+(8 if observation else 0),72] and c.state_digests(trial)==states,"forward count or final state changed")
        checker.check("segment_complete")
        timer.mark("finish")
        return {"schema":"native-stage0-formal-segment-result-v1","segmentTiming":timer.report(),"counts":trial.counts,"checkpoint":checkpoint,
            "checkpointVerification":proof,"stateDigest":states,"historySha256":trial.history_hash,"trainingRows":output,
            "validation":observation,"pairLedger":c.binding(folder/"pairs.jsonl"),"forwardCounts":{"G":calls[0],"D":calls[1]},"peaks":dict(checker.peaks),**complete}
    finally:
        for hook in hooks:hook.remove()


def final_readback(ticket,root,folder,inspect):
    import prepare_native_stage0_training as entry
    checker=Guard(root,folder,ticket,inspect);checker.check("entry")
    trial,ids=entry.dataset(corrected_policy());policy=c.read(c.POLICY,8*c.MIB);check_policy(policy,trial)
    dev=device_install()
    _formal_lineage(trial, ticket["policySha256"])
    original=c.read(folder/"result.json");cp=ticket["previous"]["checkpoint"]
    trial.restore(c.bound(cp,folder/"recovery.pt").read_bytes(),cp["sha256"],1152,device=dev)
    expected=original["stateDigest"];c.need(c.state_digests(trial)==expected,"fresh final G/D and optimizer state")
    c.need(os.getpid()!=original["workerPid"],"final readback requires fresh model process")
    rows=[];calls={"G":0,"D":0}
    def observed(name):
        def counter(*args):
            calls[name]+=1;c.need(calls[name] <= (8 if name=="G" else 0),"final readback forward cap")
        return counter
    hooks=[trial.g.register_forward_pre_hook(observed("G")),trial.d.register_forward_pre_hook(observed("D"))]
    try:
        for i,(sample,identity) in enumerate(entry.development_inputs(corrected_policy())):
            checker.check("readback_"+str(i))
            prior=original["validation"]["rows"][i];c.need(sample["sampleId"]==ids[i]==prior["sampleId"],"development identity")
            c.bound(prior["image"],folder/f"validation-{i:02d}.png")
            rgb,metrics=entry.paired_observation(trial,sample)
            raw=hashlib.sha256(rgb.tobytes()).hexdigest();h=hashlib.sha256(png(np.rint(255*rgb).astype(np.uint8))).hexdigest()
            c.need(raw==prior["rawRgbSha256"] and h==prior["image"]["sha256"] and metrics["objectCorrelations"]==prior["objectCorrelations"]
                   and metrics["fullRgbMae"]==prior["fullRgbMae"],"reloaded development pixels/metrics differ")
            rows.append({"sampleId":ids[i],"originalValidationImage":prior["image"],"expectedRawRgbSha256":prior["rawRgbSha256"],
                         "actualRawRgbSha256":raw,"actualPngSha256":h})
    finally:
        for h in hooks:h.remove()
    c.need(calls=={"G":8,"D":0} and len(rows)==8 and c.state_digests(trial)==expected,"incomplete or changed final state")
    checker.check("segment_complete")
    return {"schema":"native-stage0-formal-final-readback-v1","counts":trial.counts,"checkpoint":cp,"stateDigest":expected,
            "optimizerUpdates":0,"modelForwards":calls,"rows":rows,"peaks":checker.peaks}
