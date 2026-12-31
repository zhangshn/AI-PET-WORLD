import unittest

from ai_painter.complete_world import native_stage0_formal_contract as contract
import torch
from torch.utils._python_dispatch import TorchDispatchMode
from ai_painter.complete_world import native_stage0_numeric_v30 as numeric


class Forwarding(TorchDispatchMode):
    def __init__(self, carry):
        super().__init__()
        self.carry = carry

    def __torch_dispatch__(self, op, types, args=(), kwargs=None):
        result = self.carry.bridge(op, args, kwargs or {})
        return op(*args, **(kwargs or {})) if result is None else result


class PrecisionTests(unittest.TestCase):
    @torch.no_grad()
    def test_bounded_reduction_across_worker_contexts(self):
        import contextvars
        from ai_painter.complete_world.native_training_bounded_weight_vjp_v1 import _bounded_weight_gradient
        with numeric.numeric_session("train", None):
            c = numeric.new_carry()
        def backward():
            self.assertFalse(numeric.use_filter_precision())
            self.assertTrue(c.filter_precision)
            dy = torch.ones(1, 48, 3, 3, dtype=torch.float64)
            dy[:, :, 0, 0] += 2**-29
            x = torch.zeros(1, 48, 3, 3)
            x[:, :, 0, 0] = 1
            x[:, :, 0, 1] = -1
            low = dy.float()
            c.keys.add("p4")
            c.bind_operand("p4", low, dy)
            with self.assertRaises(ValueError):
                c.consume_operand("p52", low)
            high = _bounded_weight_gradient(x, c.consume_operand("p4", low))
            self.assertTrue(torch.equal(high, _bounded_weight_gradient(x, dy)))
            self.assertFalse(torch.equal(_bounded_weight_gradient(x, low), high))
            with self.assertRaises(ValueError):
                c.consume_operand("p4", low)
            c.bind_operand("p4", low, dy)
            low.add_(1)
            with self.assertRaises(ValueError):
                c.consume_operand("p4", low)
        contextvars.Context().run(backward)

    @torch.no_grad()
    def test_filter_refuses_nonpaired_conversion(self):
        c = numeric.AdjointCarry()
        c.keys.add("p4")
        x = torch.ones(1, 48, 3, 3)
        with self.assertRaises(ValueError):
            c.bind_operand("p4", x, x.double()+1)

    @torch.no_grad()
    def test_stem_uses_own_full_derivative_and_invalidates_on_write(self):
        carry = numeric.AdjointCarry()
        full = torch.full((1, 4, 2, 2), 1+2**-30, dtype=torch.float64)
        fp = carry.save(full, full.float(), stem=True)
        with Forwarding(carry):
            self.assertTrue(torch.equal(fp.to(torch.float64), full))
            self.assertFalse(torch.equal(fp.clone().double(), full))
            fp[0,0,0,0] = 3
            with self.assertRaises(ValueError):
                fp.double()

    @torch.no_grad()
    def test_merges_are_limited_to_terrain_skip(self):
        carry = numeric.AdjointCarry()
        a = torch.full((1, 4, 2, 2), 1+2**-30, dtype=torch.float64)
        fp = carry.save(a, a.float())
        with Forwarding(carry):
            for _ in range(80):
                v = fp + torch.ones_like(fp)
                self.assertIsNone(carry.source(v, "merge"))
        self.assertEqual(len(carry.tensors), 1)

    @torch.no_grad()
    def test_terrain_split_pool_and_skip(self):
        carry = numeric.AdjointCarry()
        a = torch.full((1, 4, 2, 2), 1+2**-30, dtype=torch.float64)
        fp = carry.save(a, a.float())
        x = torch.zeros(1, 2, 4, 4)
        with Forwarding(carry):
            out = torch.ops.aten.avg_pool2d_backward.default(fp[:, 2:], x, [2,2], [2,2], [0,0], False, True, None)
            y = out+torch.full_like(x, -.25)
            self.assertTrue(torch.equal(y, torch.full_like(x, 2**-32)))
            self.assertEqual(carry.reads, {"pool":1, "merge":1})

    @torch.no_grad()
    def test_per_vjp_isolation(self):
        self.assertEqual(contract.NUMERIC_REVISION, "v30-numeric-r4")
        self.assertIsNone(numeric.new_carry())
        c = numeric.AdjointCarry()
        a = torch.ones(1, 3, 4, 5, dtype=torch.float64)
        old = c.save(a, a.float(), stem=True)
        c.save(2*a, (2*a).float(), stem=True)
        self.assertIsNone(c.source(old, 'stemBias', stem=True))
        with self.assertRaises(ValueError):
            c.verify()
