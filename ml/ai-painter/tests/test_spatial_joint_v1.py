"""CPU geometry, appearance, seam and isolation tests for the opt-in study."""
import unittest
from types import SimpleNamespace

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from ai_painter.complete_world import spatial_joint_v1 as spatial


def tree(width=31, x=195, y=148, instance=2, step=1):
    p = 128//step
    left, top = (x+(width-1)//2)//step-p//2, (y+10)//step-p//2
    view = SimpleNamespace(left=left, top=top, kind="tree", role="object_tree",
                           instance_value=instance)
    row = dict(objectId="study:object:"+str(instance), kind=view.kind,
               value=instance, footprint=dict(x=x, y=y, width=width, height=22))
    u = (np.arange(p)[None, :]+left+.5)*step
    v = (np.arange(p)[:, None]+top+.5)*step
    facts = (x <= u) & (u < x+width) & (y <= v) & (v < y+22)
    valid = (0 < u) & (u < 1024) & (0 < v) & (v < 768)
    permit = (x-32 <= u) & (u < x+width+32) & (y-32 <= v) & (v < y+54) & valid
    count = np.zeros((768//step, 1024//step), dtype=np.int16)
    return spatial._planes(view, row, step, permit, facts, count)


class SpatialJoint(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(2)

    def test_no_width_threshold_or_coordinate_clipping(self):
        records = [tree(n) for n in (29, 30, 31)]
        counts = [int(r["permit"].sum()) for r in records]
        self.assertLess(max(abs(n-m) for n, m in zip(counts, counts[1:])), 512)
        for r in records:
            self.assertTrue((r["permit"] & ~r["native"]).any())
            self.assertLessEqual(abs(r["xy"][:, r["permit"]]).max(), 1)
            self.assertGreater(abs(r["xy"]).max(), 1)
            self.assertTrue((np.diff(r["xy"][0], axis=1) > 0).all())
            self.assertTrue((np.diff(r["xy"][1], axis=0) > 0).all())
            self.assertTrue((r["taper"][~r["permit"]] == 0).all())

    def test_map_edge_does_not_recenter_extend_or_wrap(self):
        for step in (1, 4):
            for x, y in ((0, 0), (993, 746), (0, 746), (993, 0)):
                r = tree(x=x, y=y, step=step)
                left, top = r["rect"][:2]
                yy, xx = np.where(r["permit"])
                self.assertTrue(((0 <= xx+left) & (xx+left < 1024//step)).all())
                self.assertTrue(((0 <= yy+top) & (yy+top < 768//step)).all())
                self.assertTrue(np.isfinite(r["xy"]).all())

    def test_translation_moves_the_field_without_relabeling_directions(self):
        a, b = tree(), tree(x=235, y=164)
        self.assertEqual(tuple(u-v for u, v in zip(b["rect"], a["rect"])), (40, 16, 0, 0))
        for key in ("permit", "native", "core", "xy", "taper", "inner"):
            np.testing.assert_array_equal(a[key], b[key])
        for u, v in zip(a["kernel"], b["kernel"]):
            np.testing.assert_allclose(u, v, atol=4e-5)

    def test_equal_mass_swaps_and_core_vjp_reach_different_crown_positions(self):
        r = tree()
        kernel = tuple(torch.from_numpy(a[None]).float() for a in r["kernel"])
        def response(y, x):
            source = torch.zeros((1, 8, 128, 128))
            source[0, 0, y:y+3, x:x+3] = 1
            z = spatial._transport(source, kernel)[0, 0]
            yy, xx = torch.where(z > .01)
            return z, float(xx.float().mean()), float(yy.float().mean())
        a, x, y = response(56, 57)
        b, x2, _ = response(56, 69)
        c, _, y2 = response(69, 57)
        self.assertLess(x, x2)
        self.assertLess(y, y2)
        self.assertTrue(bool((a-b).abs().max() > .1 and (a-c).abs().max() > .1))
        distant = torch.from_numpy(r["permit"] & ~r["native"])
        source = torch.zeros((1, 8, 128, 128), requires_grad=True)
        out = spatial._transport(source, kernel)
        grad, = torch.autograd.grad(out[0, 0][distant].sum(), source)
        self.assertGreater(grad[0, 0][torch.from_numpy(r["core"][-128:])].abs().sum(), 0)

    def test_neighbor_occupancy_blocks_air_extension(self):
        r = tree()
        extra = r["permit"] & ~r["native"]
        yy, xx = np.where(extra)
        y, x = int(yy[10]), int(xx[10])
        occupied = np.zeros((768, 1024), dtype=np.int16)
        occupied[r["rect"][1]+y, r["rect"][0]+x] = 1
        row = dict(objectId="subject:2", footprint=dict(x=195, y=148, width=31, height=22))
        other = spatial._planes(r["view"], row, 1, r["native"][-128:],
                                r["core"][-128:], occupied)
        self.assertFalse(other["permit"][y, x])
        self.assertEqual(int((r["permit"] ^ other["permit"]).sum()), 1)

    def test_zero_input_head_and_empty_window(self):
        def head():
            return nn.Sequential(nn.Conv2d(8, 16, 3, padding=1), nn.SiLU(), nn.Conv2d(16, 3, 1))
        model = SimpleNamespace(object_rgb_heads={k: head() for k in spatial.ROLES},
                                core=SimpleNamespace(core=SimpleNamespace(
                                    footprint_head=nn.Conv2d(9, 8, 1))))
        out = spatial._delta(head(), torch.zeros(1, 8, 32, 32), torch.ones(1, 1, 32, 32))
        self.assertLess(out.abs().max(), 2e-7)
        ground = torch.rand(1, 3, 32, 32)
        pred, ev = spatial._compose(model, (0, 0, 32, 32), [], {}, ground, ground[:, :1]*0)
        self.assertTrue(torch.equal(ground, pred))
        self.assertFalse(bool(ev["objectResidualSum"].any()))
        self.assertFalse(any(bool(mask.any()) for mask in ev["spatialPermit"].values()))

    def test_latent_coordinates_match_full_interior_and_map_edges(self):
        base = torch.randn((1, 3, 192, 256))
        full = F.interpolate(base, scale_factor=4, mode="bilinear", align_corners=False)
        for x, y, w, h in ((0, 0, 128, 128), (113, 391, 129, 127), (896, 640, 128, 128)):
            crop = spatial._latent(base, (x, y, w, h))
            torch.testing.assert_close(crop, full[:, :, y:y+h, x:x+w], atol=1e-6, rtol=0)
        edge = spatial._latent(base, (-52, 696, 128, 128))
        self.assertTrue(torch.equal(edge[:, :, :72, 52:], full[:, :, 696:, :76]))
        self.assertFalse(edge[:, :, :, :52].any())
        self.assertFalse(edge[:, :, 72:].any())


if __name__ == "__main__":
    unittest.main()
