"""V30: diagnostics for independent backward calls. No trainable state."""
from contextlib import contextmanager
from contextvars import ContextVar
import json
from pathlib import Path

import numpy as np
import torch

from . import native_stage0_formal_contract as contract

_active = ContextVar("v30_numeric_revision", default=None)
_probe = ContextVar("v30_adjoint_diagnostic", default=None)


class _Diagnostic:
    """Keep only per-channel reductions and CPU copies of the real parameter VJPs."""
    def __init__(self, folder):
        self.folder = Path(folder)
        self.groups = []
        self.points = []
        self.counter = 0
        self.current = None
        self.filter_probes = []

    def filter_input(self, p, pending):
        if self.current is None:
            return
        from .native_training_bounded_weight_vjp_v1 import _bounded_weight_gradient
        low, version, high = pending
        dy, x = p["grad_output"], p["input"]
        contract.need(low.data_ptr() == dy.data_ptr() and low._version == version
                      and torch.equal(high.float(), dy), "unpaired filter probe")
        # Same fixed 16-channel reductions, same inputs, only the adjoint boundary differs.
        self.filter_probes.append(tuple(_bounded_weight_gradient(x, v).cpu().numpy().copy() for v in (dy, high)))

    def sample(self, label, tensor):
        if self.current is None:
            return
        # No backward, mutation, or reduction in the registered training path.
        reduced = tensor.detach().sum(dim=(0, 2, 3), dtype=torch.float64)
        contract.need(torch.isfinite(reduced).all().item(), "nonfinite probe reduction")
        self.current.append((label, reduced.cpu().numpy()))

    def observe(self, stage, label, gradients):
        from .terrain_ecology_native_joint_priority_device_v1 import COMPONENTS_IN_ORDER
        if stage == "attempt":
            contract.need(self.current is None and label == COMPONENTS_IN_ORDER[len(self.groups)], "VJP order")
            self.current = []
        elif stage == "complete":
            contract.need(self.current is not None and len(gradients) == 109, "incomplete VJP probe")
            self.points.append(self.current)
            self.current = None
            self.groups.append([None if x is None else x.detach().cpu().numpy().copy() for x in gradients])
            if len(self.groups) == 5:
                self.finish()
                self.groups.clear()
                self.points.clear()
                self.filter_probes.clear()

    def finish(self):
        from .object_joint_rgb_structure_priority_update_cpu_v1 import TOTAL_GRADIENT_ATOL, TOTAL_GRADIENT_RTOL
        data = []
        for index, group in enumerate(zip(*self.groups, strict=True)):
            if all(x is None for x in group):
                data.append(dict(index=index, absent=True))
                continue
            base = next(x for x in group if x is not None)
            t, a, b, c, d = (np.zeros_like(base) if x is None else x for x in group)
            expected = ((a+b)+c)+d
            error = np.abs(t-expected)
            limit = TOTAL_GRADIENT_ATOL+TOTAL_GRADIENT_RTOL*np.abs(expected)
            ratio = error/limit
            i = np.unravel_index(np.argmax(ratio), ratio.shape)
            data.append(dict(index=index, maxRatio=float(ratio[i]), failures=int((error>limit).sum()),
                             position=list(map(int, i)), maxAbs=float(error.max()), count=int(t.size),
                             values=[float(x[i]) for x in (t,a,b,c,d)]))
        trace = []
        for points in zip(*self.points, strict=True):
            name = points[0][0]
            contract.need(all(x[0] == name for x in points), "incomparable VJP boundaries")
            rows = [x[1] for x in points]
            residual = rows[0] - sum(rows[1:])
            trace.append(dict(boundary=name, channels=int(residual.size),
                              channel44=[float(x[44]) for x in rows] if residual.size>44 else None,
                              residual44=float(residual[44]) if residual.size>44 else None,
                              maxAbs=float(np.abs(residual).max()), maxAt=int(np.abs(residual).argmax())))
        self.counter += 1
        content = dict(ordinal=self.counter, atol=TOTAL_GRADIENT_ATOL, rtol=TOTAL_GRADIENT_RTOL,
                       gradients=data, spatialSums=trace)
        if self.filter_probes:
            contract.need(len(self.filter_probes) == 5, "incomplete parameter 4 boundary")
            details = {}
            for name, operands in zip(("rounded", "unrounded"), zip(*self.filter_probes, strict=True), strict=True):
                t, a, b, c, d = operands
                expected = ((a+b)+c)+d
                err = np.abs(t-expected)
                ratio = err/(TOTAL_GRADIENT_ATOL+TOTAL_GRADIENT_RTOL*np.abs(expected))
                pos = tuple(data[4]["position"])
                details[name] = dict(maxRatio=float(ratio.max()), failures=int((ratio>1).sum()),
                                     atWorstActual=[float(v[pos]) for v in operands],
                                     residual=float(t[pos]-expected[pos]), ratio=float(ratio[pos]),
                                     matchesActual=all(np.array_equal(row[4], v)
                                                       for row,v in zip(self.groups,operands,strict=True)))
            content["filterBoundary"] = details
        raw = json.dumps(content, allow_nan=False, separators=(",", ":")).encode()
        contract.need(len(raw) <= 256*1024, "diagnostic quota")
        with (self.folder / f"vjp-{self.counter:02}.json").open("xb") as f:
            f.write(raw)


class AdjointCarry:
    """One VJP at a time. Keep the actual unrounded derivative, never another loss's derivative."""
    def __init__(self):
        self.tensors = {}
        self.pooled = set()
        self.reads = {}
        self.finished = 0
        self.filters, self.keys = {}, set()
        self.filter_calls = {}
        # CUDA autograd callbacks may run outside the caller's ContextVar scope.
        # This object belongs to one backward group and crosses that boundary.
        self.filter_precision = use_filter_precision()

    def bind_operand(self, key, dy, exact):
        """Pair the VJP at the producer. Never infer its role from an unrelated FP64 cast."""
        contract.need(key in self.keys and key not in self.filters and not torch.is_grad_enabled()
                      and dy.dtype == torch.float32 and exact.dtype == torch.float64
                      and dy.ndim == 4 and dy.shape == exact.shape and dy.device == exact.device
                      and not dy.requires_grad and not exact.requires_grad and torch.equal(exact.float(), dy),
                      "unpaired V30 filter " + str(key))
        self.filters[key] = (dy, dy._version, exact)

    def consume_operand(self, key, dy):
        contract.need(key in self.filters and not torch.is_grad_enabled(), "missing V30 filter " + str(key))
        low, version, exact = self.filters.pop(key)
        contract.need(dy.dtype == low.dtype and dy.device == low.device and dy.shape == low.shape
                      and dy.data_ptr() == low.data_ptr() and dy.stride() == low.stride()
                      and dy._version == low._version == version and not dy.requires_grad
                      and not dy.is_neg() and not dy.is_conj() and torch.isfinite(exact).all().item(),
                      "V30 bounded gradient binding " + str(key))
        self.filter_calls[key] = self.filter_calls.get(key, 0) + 1
        return exact

    @contextmanager
    def filter_vjps(self, model):
        from .terrain_ecology_native_recomputed_stage_v1 import TARGETS
        names = tuple(model.named_parameters())
        try:
            for index, name, _ in TARGETS:
                param_name, weight = names[index]
                contract.need(param_name == name + ".weight" and weight.requires_grad and name not in self.keys,
                              "unbound bounded weight")
                self.keys.add(name)
            contract.need(len(self.keys) == 5, "incorrect V30 bounded filter set")
            yield
        finally:
            self.keys.clear()
            self.filters.clear()

    def save(self, high, rounded, *, stem=False):
        contract.need(high.dtype == torch.float64 and rounded.dtype == torch.float32
                      and high.shape == rounded.shape and high.device == rounded.device
                      and not high.requires_grad and not rounded.requires_grad
                      and high.is_contiguous() and rounded.is_contiguous()
                      and rounded.storage_offset() == 0 and not torch.is_grad_enabled(),
                      "unbound adjoint output")
        if stem:
            self.tensors.clear()
            self.pooled.clear()
            self.finished += 1
        contract.need(len(self.tensors) < 48, "unbounded adjoint lifetime")
        self.tensors[rounded.untyped_storage()._cdata] = (rounded, rounded._version, high, stem)
        return rounded

    def source(self, value, kind, *, stem=False):
        if not isinstance(value, torch.Tensor) or value.ndim != 4 or value.dtype != torch.float32:
            return None
        item = self.tensors.get(value.untyped_storage()._cdata)
        if item is None or item[3] != stem:
            return None
        low, version, high, _ = item
        contract.need(value.device == low.device and value._version == low._version == version
                      and not value.requires_grad and not torch.is_grad_enabled()
                      and not value.is_neg() and not value.is_conj(), "adjoint alias changed")
        self.reads[kind] = self.reads.get(kind, 0)+1
        # The only split is a view of the channel dimension of a concatenation.
        contract.need(value.shape[0] == 1 and value.shape[2:] == low.shape[2:] and value.is_contiguous()
                      and value.storage_offset() % (low.shape[2]*low.shape[3]) == 0
                      and value.storage_offset()+value.numel() <= low.numel(), "unexpected adjoint view")
        return high.as_strided(value.shape, value.stride(), value.storage_offset())

    def upstream(self, value, kind):
        source = self.source(value, kind)
        return value.double() if source is None else source

    def bridge(self, op, args, kwargs):
        if op is torch.ops.aten._to_copy.default and kwargs.get("dtype") == torch.float64:
            source = self.source(args[0], "stemReduction", stem=True)
            if source is not None:
                contract.need(kwargs.get("device", source.device) == source.device, "unexpected VJP transfer")
                return op(source, **kwargs)
        elif op is torch.ops.aten.avg_pool2d_backward.default:
            source = self.source(args[0], "pool")
            if source is not None:
                x, kernel, stride, pad, ceil, include, divisor = (list(args[1:]) + [None])[:7]
                contract.need(not kwargs and tuple(kernel) == (2,2) and tuple(stride) in ((),(2,2))
                              and not any(pad) and not ceil and divisor is None
                              and x.shape == (*source.shape[:2], source.shape[2]*2, source.shape[3]*2),
                              "unexpected terrain pooling transpose")
                out = (source * 0.25).repeat_interleave(2, 2).repeat_interleave(2, 3)
                rounded = self.save(out, out.float())
                self.pooled.add(rounded.untyped_storage()._cdata)
                return rounded
        elif op is torch.ops.aten.add.Tensor and self.pooled and any(
                isinstance(x, torch.Tensor) and x.ndim == 4 and x.untyped_storage()._cdata in self.pooled
                for x in args):
            for x in args:
                if isinstance(x, torch.Tensor):
                    self.pooled.discard(x.untyped_storage()._cdata)
            left = self.source(args[0], "merge")
            right = self.source(args[1], "merge")
            if left is not None or right is not None:
                a, b = args
                contract.need(a.dtype == b.dtype == torch.float32 and a.shape == b.shape
                              and kwargs.get("alpha", 1) == 1, "unexpected terrain skip merge")
                y = (left if left is not None else a.double()) + (right if right is not None else b.double())
                return self.save(y, y.float())
        return None

    def verify(self):
        if self.filter_precision:
            contract.need(not self.filters and len(self.filter_calls) == 5
                          and all(count == 5 for count in self.filter_calls.values()),
                          "incomplete filter VJP chain " + str(self.filter_calls))
        contract.need(self.finished == 5 and self.reads.get("stemReduction",0) >= 10
                      and self.reads.get("stemBias",0) == 5 and self.reads.get("activation",0) >= 50
                      and self.reads.get("decoder",0) == 10 and self.reads.get("bilinear",0) == 15,
                      "incomplete V30 unrounded VJP chain " + str(self.reads))


def use_high_precision():
    return _active.get() not in (None, "migrate", "reload")


def use_filter_precision():
    return use_high_precision() and _active.get() != "replay-old"


def new_carry():
    return AdjointCarry() if use_high_precision() else None


def diagnostic():
    return _probe.get()


def observe_boundary(name, high, low, pair):
    probe = pair.probe if pair is not None else None
    if probe is not None:
        probe.sample(name + "/before_fp32", high)
        probe.sample(name + "/after_fp32", low)
    return low


@contextmanager
def numeric_session(phase, output_dir):
    from .terrain_ecology_native_joint_priority_device_v1 import observe_generator_gradients
    contract.need(_active.get() is None, "overlapping numeric scopes")
    active = _active.set(phase)
    try:
        if phase in ("replay-old", "replay-fixed", "replay-parent"):
            observer = _Diagnostic(output_dir)
            observer.counter = int(phase == "replay-parent")
            token = _probe.set(observer)
            try:
                with observe_generator_gradients(observer.observe):
                    yield
            finally:
                _probe.reset(token)
        else:
            yield
    finally:
        _active.reset(active)
