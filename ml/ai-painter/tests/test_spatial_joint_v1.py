"""CPU geometry, appearance, seam and isolation tests for the opt-in study."""
import unittest
from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from ai_painter.complete_world import spatial_joint_v1 as spatial
from ai_painter.complete_world.object_instance_supervision_cpu import ObjectView
from ai_painter.complete_world.stage4_semantic_transport_v2 import FORMAL_CONDITION_CHANNEL_ORDER as ORDER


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
    view = ObjectView(**vars(view), subject_conditions=torch.zeros(23, p, p),
                      subject_mask=torch.from_numpy(facts[None]), support_mask=torch.from_numpy(permit[None]),
                      valid_mask=torch.from_numpy(valid[None]))
    count = np.zeros((768//step, 1024//step), dtype=np.int16)
    return spatial._planes(view, row, step, permit, facts, count)


def opposing_heads():
    # SiLU(t) - SiLU(-t) = t. A contrasting category and a stronger,
    # oppositely shaded footprint expose a sign error in the summed logits.
    def head(gain):
        pair = nn.Conv2d(8, 2, 3, padding=1)
        rgb = nn.Conv2d(2, 3, 1)
        with torch.no_grad():
            pair.bias.zero_()
            pair.weight.zero_()
            pair.weight[:, 2, 1, 1] = torch.tensor([1., -1.])
            rgb.bias.zero_()
            rgb.weight[:, 0].fill_(gain)
            rgb.weight[:, 1].fill_(-gain)
        return nn.Sequential(pair, nn.SiLU(), rgb)
    g = nn.Module()
    g.object_rgb_heads = nn.ModuleDict({k: head(.15) for k in spatial.TYPED_ROLES})
    g.object_rgb_heads[spatial.ROLES[0]] = head(-1.)
    g.core = nn.Module()
    g.core.core = nn.Module()
    layer = g.core.core.footprint_head = nn.Conv2d(9, 8, 1)
    with torch.no_grad():
        layer.bias.zero_()
        layer.weight.zero_()
        layer.weight[2, 2] = 1.
        layer.weight[2, 8] = .25
    return g.eval()


def ramp_code(step):
    n = 128//step
    code = torch.zeros(8, n, n)
    code[2] = torch.linspace(1., -1., n)
    code[3] = .4
    return code.requires_grad_()


def flat_ground(_, scene, region, latent=None):
    _, _, w, h = region
    core = torch.zeros((1, 1, h, w))
    for r in scene["records"]:
        hit = spatial._overlap(region, r["rect"])
        if hit:
            core[0, 0][hit[0]] += torch.from_numpy(r["core"][hit[1]])
    return torch.full((1, 3, h, w), .5), core


def trace_fixture(step):
    # A one-pixel synthetic CNN. Its direct channel response is independent
    # of the production appearance assembly used to reconstruct ablations.
    g, r = opposing_heads(), tree(step=step)
    g.condition_channel_order = ORDER
    g._natural_intrinsic = g._natural_r1_detail = g._natural_composition = True
    app = g.core.core.appearance = nn.Module()
    app.base = nn.Module()
    first = nn.Conv2d(31, 8, 1)
    first.season_branch = nn.Conv2d(2, 8, 1, bias=False)
    first.ecology_branch = nn.Conv2d(3, 8, 1, bias=False)
    app.base.layers = nn.Sequential(first, nn.SiLU())
    first.weight.zero_()
    first.bias.zero_()
    first.bias[3] = .4
    first.season_branch.weight.zero_()
    first.ecology_branch.weight.zero_()
    first.weight[2, :23] = .5
    def stage_codes(views, patches):
        facts = torch.stack([v.subject_conditions for v in views])
        z = torch.zeros((len(views), 8, 32, 32))
        z[:, 2] = facts.sum(1)*.5
        z[:, 3] = .4
        return torch.tanh(F.silu(z))*torch.stack([v.support_mask for v in views])
    app.forward = stage_codes
    def forward(scene, table, **kwargs):
        ground, core = flat_ground(g, scene, (0, 0, 256, 192))
        app([v["view"] for v in scene["records"]], torch.zeros(1, 1, 32, 32))
        mask = torch.ones_like(core).bool()
        for obj in scene["records"]:
            hit = spatial._overlap((0, 0, 256, 192), obj["rect"])
            mask[0, 0][hit[0]] = torch.from_numpy(obj["permit"][hit[1]])
        return ground, dict(terrainRgb=ground, typedSupportOwnerMasks={r["role"]: mask},
                            responsibilityConditions={spatial.ROLES[0]: core})
    g.forward = forward
    def draw(record):
        scene = dict(records=[record], channels=ORDER, season=torch.zeros(2), ecology=torch.zeros(3))
        if step == 4:
            row = dict(objectId="test:"+r["key"], kind="tree", value=record["view"].instance_value,
                       footprint=dict(x=195, y=148, width=31, height=22))
            return g(scene, [row], appearance_regime=scene["season"], ecology_regime=scene["ecology"])[0]
        window = dict(region=(140, 90, 128, 128), halo=4, scene=scene)
        with patch.object(spatial, "_decode", flat_ground):
            return spatial._render(g, window, torch.zeros((1, 1, 192, 256)))[0]
    return g.eval(), r, draw


class SpatialJoint(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.addClassCleanup(torch.set_num_threads, torch.get_num_threads())
        torch.set_num_threads(1)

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

    def test_composition_removes_opposing_shade_but_preserves_coverage_colour_and_gradients(self):
        foot = spatial.ROLES[0]
        for step in (1, 4):
            r, g, code = tree(step=step), opposing_heads(), ramp_code(step)
            core = torch.from_numpy(r["core"])[None, None].float()
            ground = torch.full((1, 3, *core.shape[-2:]), .5)
            def draw():
                return spatial._compose(g, r["rect"], [r], {2: code}, ground, core)
            def contrast(rgb):
                i = 158//step-r["rect"][1]
                j = 206//step-r["rect"][0]
                return float((rgb[0, 0, i, j]-rgb[0, 0, i, j+8//step]).detach())
            old, before = draw()
            original = before["maskedObjectRgbResiduals"]
            self.assertGreater(contrast(torch.sigmoid(original[r["role"]])), 0)
            self.assertLess(contrast(old), 0)
            g._natural_composition = True
            rgb, after = draw()
            self.assertGreater(contrast(rgb), 0)
            for group in ("spatialPermit", "spatialAlpha", "responsibilityFeatures"):
                for role in spatial.ROLES:
                    self.assertTrue(torch.equal(before[group][role], after[group][role]))
            residuals = after["maskedObjectRgbResiduals"]
            for role in spatial.TYPED_ROLES:
                self.assertTrue(torch.equal(residuals[role], original[role]))
            base = residuals[foot]
            inner = torch.from_numpy(r["inner"])[None, None].float()
            expected = original[foot].sum((-2, -1), keepdim=True)/inner.sum()
            self.assertGreater(expected.abs().min(), .001)
            torch.testing.assert_close(base, inner*expected, atol=2e-6, rtol=0)
            self.assertFalse(bool(base.masked_select(~core.bool()).any()))
            grads = torch.autograd.grad(base.sum(), (code, g.core.core.footprint_head.weight,
                                                      g.object_rgb_heads[foot][2].weight))
            for grad in grads:
                self.assertTrue(torch.isfinite(grad).all() and grad.abs().max() > 0)
            g._natural_composition = False
            self.assertTrue(torch.equal(old, draw()[0]))

    def test_intrinsic_switch_is_independent_and_keeps_remote_permission_out_of_core(self):
        for step in (1, 4):
            g, r, code = opposing_heads(), tree(step=step), ramp_code(step)
            allowed = r["permit"] & (r["xy"][0] < .55)
            cut = dict(r, permit=allowed, taper=r["taper"]*allowed)
            core = torch.from_numpy(r["core"])[None, None].float()
            ground = torch.full((1, 3, *core.shape[-2:]), .5)
            def draw(record):
                return spatial._compose(g, r["rect"], [record], {2: code}, ground, core)
            g._natural_r1_detail = True
            for composition in (False, True):
                g._natural_composition = composition
                g._natural_intrinsic = False
                normal, _ = draw(r)
                old, old_ev = draw(cut)
                self.assertGreater((normal-old).abs().masked_select(core.bool()).max(), .0001)
                g._natural_intrinsic = True
                fixed, ev = draw(cut)
                self.assertTrue(torch.equal((draw(r)[0]-fixed)*core, torch.zeros_like(fixed)))
                self.assertTrue(torch.equal(ev["maskedObjectRgbResiduals"][spatial.ROLES[0]],
                                            old_ev["maskedObjectRgbResiduals"][spatial.ROLES[0]]))
                self.assertFalse(bool((fixed-ground)[:, :, ~torch.from_numpy(allowed)].any()))
            g._natural_r1_detail = False
            with self.assertRaisesRegex(ValueError, "require the detail"):
                draw(cut)

    def test_native_crop_uses_whole_separate_footprints_including_outside_the_window(self):
        g, a, b = opposing_heads(), tree(), tree(width=19, x=316, instance=3)
        g._natural_composition = True
        scene = dict(records=[a, b])
        codes = {2: ramp_code(1), 3: ramp_code(1)*-1}
        def draw(region):
            window = dict(scene=scene, region=region, halo=4)
            return spatial._render(g, window, None, overrides=codes)
        with patch.object(spatial, "_decode", flat_ground):
            full = draw((160, 120, 210, 80))
            cut = draw((214, 145, 110, 30))
            for large, small in zip(full, cut, strict=True):
                torch.testing.assert_close(large[:, 25:55, 54:164], small, atol=1e-6, rtol=0)
            codes[3] = torch.ones_like(codes[3])
            changed = draw((214, 145, 110, 30))
            self.assertTrue(torch.equal(cut[3][:, :, :12], changed[3][:, :, :12]))
            self.assertGreater((cut[3]-changed[3]).abs().max(), .001)
            scene["records"] = [dict(b, view=replace(b["view"], instance_value=17)), a]
            codes[17] = codes.pop(3)
            for u, v in zip(changed, draw((214, 145, 110, 30)), strict=True):
                self.assertTrue(torch.equal(u, v))

    @torch.no_grad()
    def test_frozen_trace_and_local_channel_ablation_on_both_entry_points(self):
        names = ("collision", "object_footprints", "object_tree", "signed_distance_object_ground")
        for step in (1, 4):
            g, r, draw = trace_fixture(step)
            facts = r["view"].subject_conditions.clone()
            for j, name in enumerate(names):
                facts[ORDER.index(name), :, j::4] = .1*(j+1)
            other = dict(r, view=replace(r["view"], subject_conditions=facts))
            weights = {k: t.clone() for k, t in g.state_dict().items()}
            def trace(record):
                with spatial.frozen_trace(g, r["key"], channels=ORDER, retain=True) as t:
                    actual = draw(record)
                self.assertEqual(tuple(t["rect"]), r["rect"])
                if step == 1:
                    self.assertTrue(torch.equal(t["rgb"][:, 4:-4, 4:-4], actual))
                else:
                    self.assertTrue(torch.equal(t["rgb"], actual))
                self.assertFalse(torch.equal(t["raw_base"], t["base"]))
                expected = (t["transport"]*t["stats"]).sum((-1, -2), keepdim=True)/t["stats"].sum()
                torch.testing.assert_close(t["mean"], expected)
                return t
            with spatial.candidate(g):
                unchanged = draw(r)
                a, b = trace(r), trace(other)
                for selected, expected in (((), a), (None, a), (names, b)):
                    replay = spatial.frozen_ablation(g, a, b, selected)
                    for field in ("code", "transport", "mean", "variance", "value", "alpha",
                                  "typed", "base", "ground", "rgb"):
                        torch.testing.assert_close(replay[field], expected[field], atol=1e-6, rtol=0)
                for name in names:
                    replay = spatial.frozen_ablation(g, a, b, (name,))
                    diff = (replay["inputs"] != a["inputs"]).flatten(1).any(1)
                    self.assertEqual(torch.where(diff)[0].tolist(), [ORDER.index(name)])
                    self.assertGreater((replay["rgb"]-a["rgb"]).abs().max(), .001)
                allowed = r["permit"] & (r["xy"][0] < .5)
                clipped = dict(other, permit=allowed, taper=r["taper"]*allowed)
                c = trace(clipped)
                self.assertTrue(torch.equal(c["stats"], b["stats"]))
                self.assertFalse(torch.equal(c["alpha"], b["alpha"]))
                fixed = spatial.frozen_ablation(g, a, c, None)
                self.assertTrue(torch.equal(fixed["code"], a["code"]))
                self.assertTrue(torch.equal(fixed["alpha"], c["alpha"]))
                self.assertFalse(torch.equal(fixed["rgb"], c["rgb"]))
                with self.assertRaisesRegex(ValueError, "invalid spatial ablation"):
                    spatial.frozen_ablation(g, a, b, ("unknown",))
                g._natural_composition = False
                with self.assertRaisesRegex(ValueError, "incompatible spatial traces"):
                    spatial.frozen_ablation(g, a, b, ())
                g._natural_composition = True
                self.assertFalse(bool(r["view"].subject_conditions.any()))
                self.assertTrue(torch.equal(unchanged, draw(r)))
                for name, tensor in g.state_dict().items():
                    self.assertTrue(torch.equal(tensor, weights[name]))

    def test_trace_requires_no_grad_and_confines_scope_even_on_failure(self):
        g = opposing_heads()
        with self.assertRaisesRegex(ValueError, "frozen CPU eval"):
            with spatial.frozen_trace(g, "a", channels=ORDER):
                self.fail("enabled training diagnostic")
        with torch.no_grad():
            with self.assertRaisesRegex(ValueError, "nested spatial trace"):
                with spatial.frozen_trace(g, "a", channels=ORDER), spatial.frozen_trace(g, "b", channels=ORDER):
                    self.fail("nested diagnostic")
            with self.assertRaisesRegex(ValueError, "missing spatial trace"):
                with spatial.frozen_trace(g, "a", channels=ORDER):
                    pass
        for name in ("_natural_composition", "_natural_intrinsic", "_natural_readout"):
            setattr(g, name, "false")
            with self.assertRaisesRegex(ValueError, "explicit boolean"):
                spatial._compose(g, (0, 0, 4, 4), [], {}, torch.zeros(1, 3, 4, 4), torch.zeros(1, 1, 4, 4))
            delattr(g, name)

    def test_readout_matches_the_fp64_tangent_and_preserves_pixel_bounds(self):
        generator = torch.Generator().manual_seed(31)
        logits = (torch.rand(1, 3, 13, 17, generator=generator)*28-14).requires_grad_()
        b = torch.rand(logits.shape, generator=generator)*2-1
        b[..., 0] = 0.
        b[..., 1] = .123
        b[..., 2] *= 1e-14
        b.requires_grad_()
        actual = spatial._footprint_chroma(b, logits)
        self.assertEqual(actual.dtype, torch.float32)
        y = torch.sigmoid(logits.double())
        normal = y*(1-y)*y.new_tensor([.2126, .7152, .0722])[None, :, None, None]
        limit = b.abs().amax(1, keepdim=True)
        expected = b.double()-(b*normal).sum(1, keepdim=True)/normal.sum(1, keepdim=True)
        size = expected.abs().amax(1, keepdim=True)
        self.assertTrue((size > limit).any())
        expected = expected*(limit/size.clamp_min(1e-12)).clamp_max(1.)
        torch.testing.assert_close(actual.double(), expected, rtol=0, atol=4e-7)
        self.assertTrue((actual.abs() <= limit).all())
        self.assertFalse(actual[..., :2].any())
        self.assertLess((actual*normal).sum(1).abs().max().item(), 1e-7)
        gradients = torch.autograd.grad(actual.square().sum(), (b, logits))
        for grad in gradients:
            self.assertTrue(torch.isfinite(grad).all() and grad.abs().max() > 0)
        with self.assertRaisesRegex(ValueError, "FP32"):
            spatial._footprint_chroma(b.half(), logits)

    def test_readout_preserves_class_logits_permissions_and_live_gradients_at_both_scales(self):
        foot = spatial.ROLES[0]
        for step in (1, 4):
            g, r, code = opposing_heads(), tree(step=step), ramp_code(step)
            with torch.no_grad():
                g.object_rgb_heads[foot][2].weight[1].mul_(-.5)
                g.object_rgb_heads[foot][2].weight[2].mul_(.25)
            core = torch.from_numpy(r["core"])[None, None].float()
            ground = torch.tensor([.05, .6, .92]).view(1, 3, 1, 1).expand(
                1, 3, *core.shape[-2:]).clone().requires_grad_()
            def draw():
                return spatial._compose(g, r["rect"], [r], {2: code}, ground, core)
            old, before = draw()
            g._natural_readout = True
            with self.assertRaisesRegex(ValueError, "readout"):
                draw()
            g._natural_composition = True
            g._natural_r1_detail = True
            with self.assertRaisesRegex(ValueError, "readout"):
                draw()
            g._natural_r1_detail = False
            rgb, after = draw()
            self.assertFalse(torch.equal(rgb, old))
            for group in ("spatialPermit", "spatialAlpha", "responsibilityFeatures"):
                for role in spatial.ROLES:
                    self.assertTrue(torch.equal(before[group][role], after[group][role]))
            prev, curr = (e["maskedObjectRgbResiduals"] for e in (before, after))
            for role in spatial.TYPED_ROLES:
                self.assertTrue(torch.equal(prev[role], curr[role]))
            self.assertTrue((curr[foot].abs() <= prev[foot].abs().amax(1, keepdim=True)).all())
            self.assertFalse(curr[foot].masked_select(~core.bool()).any())
            self.assertTrue(torch.equal(rgb.masked_select(~core.bool()), old.masked_select(~core.bool())))
            # The projected branch itself must still see terrain, category and opacity.
            grads = torch.autograd.grad(curr[foot].square().sum(), (
                ground, code, after["spatialAlpha"][foot], g.core.core.footprint_head.weight,
                g.object_rgb_heads[foot][2].weight, g.object_rgb_heads[r["role"]][2].weight))
            for grad in grads:
                self.assertTrue(torch.isfinite(grad).all() and grad.abs().max() > 0)
            g._natural_readout = g._natural_composition = False
            self.assertTrue(torch.equal(draw()[0], old))

    @torch.no_grad()
    def test_readout_trace_replays_without_statistics_or_extra_core_context(self):
        for step in (1, 4):
            g, r, draw = trace_fixture(step)
            g._natural_r1_detail = g._natural_intrinsic = False
            g._natural_composition = g._natural_readout = True
            donor = r["view"].subject_conditions.clone()
            donor[ORDER.index("collision")] = .6
            other = dict(r, view=replace(r["view"], subject_conditions=donor))
            with spatial.candidate(g), patch.object(spatial, "_footprints", side_effect=AssertionError):
                with spatial.frozen_trace(g, r["key"], channels=ORDER, retain=True) as original:
                    draw(r)
                with spatial.frozen_trace(g, r["key"], channels=ORDER, retain=True) as changed:
                    draw(other)
                self.assertTrue(all(changed[n] is None for n in ("stats", "mean", "variance")))
                self.assertFalse(changed["base"].any())  # Neutral footprint.
                self.assertTrue(changed["raw_base"].any())
                self.assertFalse(torch.equal(changed["rgb"], original["rgb"]))
                for fields, expected in (((), original), (None, original), (("collision",), changed)):
                    replay = spatial.frozen_ablation(g, original, changed, fields)
                    self.assertTrue(torch.equal(replay["rgb"], expected["rgb"]))
                g._natural_readout = False
                with self.assertRaisesRegex(ValueError, "incompatible spatial traces"):
                    spatial.frozen_ablation(g, original, changed, ())

    def test_readout_at_a_cut_core_agrees_with_the_full_window(self):
        g, r = opposing_heads(), tree()
        g._natural_composition = g._natural_readout = True
        with torch.no_grad():
            g.object_rgb_heads[spatial.ROLES[0]][2].weight[1].neg_()
        codes = {2: ramp_code(1)}
        def render(region):
            window = dict(scene=dict(records=[r]), region=region, halo=4)
            return spatial._render(g, window, None, overrides=codes)
        with patch.object(spatial, "_decode", flat_ground), patch.object(
                spatial, "_footprints", side_effect=AssertionError):
            large = render((160, 120, 128, 80))
            cut = render((211, 151, 11, 15))
            self.assertTrue(cut[3].any())
            for full, partial in zip(large, cut, strict=True):
                torch.testing.assert_close(partial, full[:, 31:46, 51:62], atol=1e-6, rtol=0)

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
