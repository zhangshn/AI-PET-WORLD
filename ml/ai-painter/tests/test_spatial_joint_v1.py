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
    def origin(start, length):
        # Center the actual raster footprint. Dividing the native midpoint
        # can move the view by one map cell at the bottom or right edge.
        first = (start+step-1-step//2)//step
        last = (start+length-1-step//2)//step
        return (first+last)//2-p//2
    left, top = origin(x, width), origin(y, 22)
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


def trace_fixture(step, *, shared_gate=0.):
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
    first.bias[:2] = shared_gate
    first.bias[3] = .4
    first.season_branch.weight.zero_()
    first.ecology_branch.weight.zero_()
    first.weight[2, :23] = .5
    def stage_codes(views, patches):
        facts = torch.stack([v.subject_conditions for v in views])
        z = torch.zeros((len(views), 8, 32, 32))
        z[:, :2] = shared_gate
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
        return ground, dict(terrainRgb=ground, typedSupportOwnerMasks={v["role"]: mask for v in scene["records"]},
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

    def test_distance_protects_same_role_cores_without_altering_context_statistics(self):
        for step in (1, 4):
            a, b = tree(step=step), tree(x=235, instance=53, step=step)
            old = [r["taper"].copy() for r in (a, b)]
            records = spatial.instance_distance_control([a, b])
            for i, r in enumerate((a, b)):
                np.testing.assert_array_equal(r["taper"], old[i])
                self.assertIs(records[i]["permit"], r["permit"])
                self.assertFalse(np.shares_memory(records[i]["taper"], r["taper"]))
            size = 128//step
            codes = {2: torch.zeros(8, size, size), 53: torch.zeros(8, size, size)}
            codes[53][2].fill_(1.)
            region = (176//step, 120//step, size, size)
            def observe(scene):
                trace = {"key": b["key"], "instance_value": 53}
                value = spatial._field(scene, codes, a["role"], region,
                                       torch.zeros(1), detail=True, traces=[trace])
                return value, trace
            raw, before = observe([a, b])
            fixed, after = observe(records)
            y, x = (158//step - region[1], 222//step - region[0])
            self.assertGreater(raw[0, 2, y, x].item(), 0.)
            self.assertEqual(fixed[0, 2, y, x].item(), 0.)
            self.assertGreater(fixed[0, 2, y, 240//step-region[0]].item(), 0.)
            self.assertTrue(torch.equal(raw[:, 9:11], fixed[:, 9:11]))
            for key in ("transport", "strength", "stats", "mean", "variance"):
                self.assertTrue(torch.equal(before[key], after[key]), key)

    def test_distance_reordering_renumbering_ties_and_edges(self):
        control = spatial.instance_distance_control
        a, b = tree(), tree(x=235, instance=53)
        controlled = control([a, b])
        for first, second in ((b, a), (tree(x=235, instance=1), tree(instance=93))):
            for r, v in zip(controlled, reversed(control([first, second])), strict=True):
                np.testing.assert_array_equal(r["taper"], v["taper"])
        for r, v in zip([a, b], controlled, strict=True):
            x, y = r["rect"][:2]
            self.assertGreater(r["taper"][158-y, 230-x], 0)
            self.assertEqual(r["taper"][158-y, 230-x], v["taper"][158-y, 230-x])
        x, y = b["rect"][:2]
        self.assertAlmostEqual(controlled[1]["taper"][158-y, 227-x],
                               b["taper"][158-y, 227-x]*2/8)
        for r, v in [(tree(x=0, y=0), tree(x=993, y=746, instance=53)),
                     (a, dict(b, role="object_rock", view=replace(b["view"], role="object_rock")))]:
            for original, adjusted in zip([r, v], control([r, v]), strict=True):
                np.testing.assert_array_equal(original["taper"], adjusted["taper"])
        self.assertEqual(control([]), [])

    def test_distance_rejects_ambiguous_and_corrupted_layouts(self):
        control = spatial.instance_distance_control
        a, b = tree(), tree(x=235, instance=53)
        broken = b["core"].copy()
        yy, xx = np.nonzero(broken)
        broken[int(yy.mean()), int(xx.mean())] = False
        for bad in (a, tree(x=205, instance=53), tree(x=235, instance=3, step=4),
                    dict(b, object_id=a["object_id"]), dict(b, view=a["view"]),
                    dict(b, taper=b["taper"][:-1]), dict(b, core=broken),
                    dict(b, core=np.zeros_like(broken)), dict(b, permit=np.zeros_like(broken)),
                    dict(b, taper=np.full_like(b["taper"], np.nan)),
                    dict(b, taper=np.ones_like(b["taper"])), control([b])[0]):
            with self.assertRaises(ValueError):
                control([a, bad])

    @torch.no_grad()
    def test_instance_readout_isolates_the_entire_core_after_spatial_convolution(self):
        for step in (1, 4):
            a, b = tree(step=step), tree(step=step, x=235, instance=53)
            p, role = 128//step, a["role"]
            region = (176//step, 120//step, p, p)
            codes = {2: torch.zeros(8, p, p), 53: torch.zeros(8, p, p)}
            codes[53][2].fill_(1.)
            head = opposing_heads().object_rgb_heads[role]
            head[0].weight[0, 2].fill_(1/9)
            head[0].weight[1, 2].fill_(-1/9)
            def core(r):
                hit, sub = spatial._overlap(region, r["rect"])
                mask = torch.zeros((p, p), dtype=torch.bool)
                mask[hit] = torch.from_numpy(r["core"][sub])
                self.assertEqual(int(mask.sum()), int(r["core"].sum()))
                return mask
            own, new = core(a), core(b)
            before = spatial._field(spatial.instance_distance_control([a, b]), codes,
                                    role, region, torch.zeros(1))
            opacity = before[:, 8:9].clamp(max=1)
            feature = before[:, :8]/before[:, 8:9].clamp_min(.25)
            self.assertFalse(feature[0, 2][own].any())
            mixed = spatial._delta(head, feature, opacity)
            self.assertTrue((mixed[0, 0][own] > 0).any())
            # The old head mixes a neighbor into core pixels even though the
            # marker is zero at every single center of the protected object.
            def evaluate(scene, values=codes, window=region):
                return spatial.instance_readout_control(scene, values, role, window, head)
            rgb, alpha, permit = evaluate([a, b])
            self.assertFalse(rgb[0, :, own].any())
            self.assertTrue((rgb[0, 0][new] > 0).all())
            self.assertTrue(torch.equal(alpha, opacity))
            self.assertTrue(torch.equal(permit, before[:, 9:10] > 0))
            self.assertTrue(torch.equal(rgb, evaluate([b, a])[0]))
            renamed = [tree(step=step, x=235, instance=3), tree(step=step, instance=51)]
            self.assertTrue(torch.equal(rgb, evaluate(renamed, {3: codes[53], 51: codes[2]})[0]))
            codes[2][2].fill_(.4)
            own_rgb, _, _ = evaluate([a])
            combined, _, _ = evaluate([a, b])
            self.assertTrue((own_rgb[0, 0][own] > 0).all())
            self.assertTrue(torch.equal(own_rgb[0, :, own], combined[0, :, own]))
            cut = (region[0]+p//4, region[1]+p//4, p//2, p//2)
            cropped = evaluate([a, b], window=cut)[0]
            torch.testing.assert_close(cropped, combined[..., p//4:3*p//4, p//4:3*p//4],
                                       rtol=1e-6, atol=1e-7)

    @torch.no_grad()
    def test_instance_readout_matches_singletons_and_normalizes_actual_overlap(self):
        for step in (1, 4):
            p = 128//step
            r = tree(x=0, y=0, step=step)
            region = (0, 0, p, p)
            head = opposing_heads().object_rgb_heads[r["role"]]
            head[0].weight[0, 2].fill_(1/9)
            head[0].weight[1, 2].fill_(-1/9)
            head[0].bias.fill_(.35)
            head[2].bias.fill_(.25)
            codes = {2: ramp_code(step).detach()}
            data = spatial._field([r], codes, r["role"], region, torch.zeros(1))
            expected = spatial._delta(head, data[:, :8]/data[:, 8:9].clamp_min(.25), data[:, 8:9])
            readout = spatial.instance_readout_control
            value, alpha, mask = readout([r], codes, r["role"], region, head)
            torch.testing.assert_close(value, expected, rtol=1e-6, atol=1e-7)
            self.assertTrue(torch.equal(alpha, data[:, 8:9]))
            self.assertTrue(torch.equal(mask, data[:, 9:10] > 0))
            for v in readout([], {}, r["role"], region, head):
                self.assertFalse(v.any())
            a, b = tree(step=step), tree(step=step, x=235, instance=53)
            region = (176//step, 120//step, p, p)
            signals = {i: torch.zeros(8, p, p) for i in (2, 53)}
            for i, v in signals.items():
                v[0].fill_(1.)
                v[1].fill_(-1.)
                v[2].fill_(.2 if i == 2 else .8)
            def observe(rows):
                return readout(rows, signals, a["role"], region, head)
            scaled = spatial.instance_distance_control([a, b])
            masses = [spatial._field([r], signals, a["role"], region, torch.zeros(1))[:, 8:9]
                      for r in scaled]
            total = sum(masses)
            self.assertTrue((total > 1).any())
            terms = []
            for obj, mass in zip((a, b), masses, strict=True):
                single, weight, _ = observe([obj])
                terms.append(single * (mass/weight.clamp_min(1e-20)))
            got, alpha, _ = observe([a, b])
            torch.testing.assert_close(got, sum(terms)/total.clamp_min(1), rtol=1e-6, atol=1e-7)
            self.assertTrue(torch.equal(alpha, total.clamp(max=1)))
            self.assertTrue((got.abs() <= alpha+1e-7).all())

    def test_instance_readout_rejects_unsafe_inputs(self):
        obj = tree()
        head = opposing_heads().object_rgb_heads[obj["role"]]
        codes = {2: torch.zeros(8, 128, 128)}
        readout = spatial.instance_readout_control
        def attempt(h=head, c=codes, region=(175, 135, 64, 64)):
            return readout([obj], c, obj["role"], region, h)
        with self.assertRaises(ValueError):
            attempt()
        with torch.no_grad():
            for bad in ({}, {2: torch.zeros(8, 32, 32)}, {2: torch.full((8, 128, 128), float("nan"))}):
                with self.assertRaises(ValueError):
                    attempt(c=bad)
            for where in ((-1, 0, 10, 10), (0, 0, 0, 1), (1023, 767, 2, 1)):
                with self.assertRaises(ValueError):
                    attempt(region=where)
            with self.assertRaises(ValueError):
                attempt(h=head.train())
            head.eval()
            head[0].dilation = (2, 2)
            with self.assertRaises(ValueError):
                attempt()

    @staticmethod
    def _scale_pair(x=195, y=148, width=31, value=2):
        row = dict(objectId="study:object:"+str(value), value=value, kind="tree",
                   footprint=dict(x=x, y=y, width=width, height=22))
        hi, lo = [tree(x=x, y=y, width=width, step=s, instance=value) for s in (1, 4)]
        for record in (hi, lo):
            v = record["view"]
            for name in ("object_instance", "object_tree", "object_footprints", "collision"):
                v.subject_conditions[ORDER.index(name)] = v.subject_mask[0]
        code = ramp_code(1).detach()
        code[3] = code[2].T
        code[0] = .45
        code[1] = -.2
        return hi, lo, row, code*hi["view"].support_mask

    @torch.no_grad()
    def test_scale_centers_use_world_positions_not_local_resize(self):
        for x, y in ((195, 148), (0, 0), (992, 744), (235, 148)):
            hi, lo, row, code = self._scale_pair(x, y)
            a, b = hi["view"], lo["view"]
            yy, xx = torch.meshgrid(torch.arange(32), torch.arange(32), indexing="ij")
            grid = torch.stack([(4*(xx+b.left)+2-a.left)/64-1,
                                (4*(yy+b.top)+2-a.top)/64-1], dim=-1)
            expected = F.grid_sample(code[None], grid[None], align_corners=False)[0]*b.support_mask
            direct = F.interpolate(code[None], size=32, mode="bilinear", align_corners=False)[0]
            self.assertFalse(torch.equal(direct*b.support_mask, expected))
            saved = code.clone()
            sample = spatial.instance_scale_control(hi, lo, row, code, ORDER)
            torch.testing.assert_close(sample, expected, rtol=0, atol=1e-7)
            self.assertTrue(torch.equal(code, saved))
            self.assertFalse(sample[:, ~b.support_mask[0].bool()].any())
        for width in (23, 31):
            baseline = spatial.instance_scale_control(*self._scale_pair(width=width), ORDER)
            for moved in (dict(x=235), dict(value=53)):
                translated = spatial.instance_scale_control(*self._scale_pair(width=width, **moved), ORDER)
                self.assertTrue(torch.equal(baseline, translated))

    @torch.no_grad()
    def test_scale_readout_keeps_map_gates_and_category_halo(self):
        hi, lo, row, code = self._scale_pair()
        role = lo["role"]
        head = opposing_heads().object_rgb_heads[role]
        head[0].weight[0, 2].fill_(1/9)
        head[0].weight[1, 2].fill_(-1/9)
        head[0].weight[0, 0, 1, 1] = .4
        m = lo["view"].support_mask
        original = torch.zeros(8, 32, 32)
        original[1] = .1*m[0]
        table = {row["objectId"]: (hi, row, code)}
        def read(box, **options):
            return spatial.instance_readout_control([lo], {2: original}, role, box, head, **options)
        box = (0, 0, 256, 192)
        old, alpha, allowed = read(box)
        new, after, mask = read(box, native_sources=table)
        self.assertTrue(torch.equal(alpha, after) and torch.equal(allowed, mask))
        self.assertGreater((new-old).abs().max().item(), .01)
        self.assertFalse(new.masked_select(~allowed).any())
        # Independently transport the replacement, applying the original
        # per-pixel weights before the full-map convolution.
        replacement = spatial.instance_scale_control(hi, lo, row, code, ORDER)
        base = spatial._field([lo], {2: original}, role, box, old)
        y, x, v, u = (torch.from_numpy(k).double() for k in lo["kernel"])
        combined = (y@replacement.double())@x.T + (v@replacement.double())@u.T
        tr = (combined / torch.sqrt(.01+combined.square().mean(0)))[None].float()
        alternate = torch.zeros_like(base[:, :8])
        on, patch = spatial._overlap(box, lo["rect"])
        alternate[..., on[0], on[1]] = tr[..., patch[0], patch[1]]
        data = torch.cat([base[:, :2], alternate[:, 2:]*alpha], dim=1)
        expected = spatial._delta(head, data/alpha.clamp_min(.25), alpha)
        torch.testing.assert_close(new, expected, rtol=1e-6, atol=1e-7)
        for other, reference in zip(read((49, 35, 8, 9), native_sources=table), (new, after, mask), strict=True):
            torch.testing.assert_close(other, reference[..., 35:44, 49:57], rtol=1e-6, atol=1e-7)
        self.assertTrue(torch.equal(read(box)[0], old))
        original[1] = .3*m[0]
        weak, low_alpha, _ = read(box)
        weak_new, same_alpha, _ = read(box, native_sources=table)
        self.assertTrue(torch.equal(low_alpha, same_alpha))
        self.assertLess(low_alpha.max(), alpha.max())
        self.assertGreater((weak_new-weak).abs().max().item(), 0.)
        self.assertLess((weak_new-weak).abs().max(), (new-old).abs().max())
        for sources in ({}, {"unrelated": (hi, row, code)}, {**table, "extra": (hi, row, code)}):
            with self.assertRaises(ValueError):
                read(box, native_sources=sources)

    @torch.no_grad()
    def test_native_near_matches_all_native_centers_and_map_edges(self):
        for x, y, width in ((195, 148, 31), (235, 148, 23), (0, 0, 31), (992, 746, 31)):
            hi, lo, row, code = self._scale_pair(x, y, width)
            v = hi["view"]
            code[2] = (torch.arange(128) % 2 * 2 - 1)*v.support_mask[0]
            left, top, w, h = lo["rect"]
            a, b = width/2, 11
            cx, cy = x+a, y+b
            rx, ry = a+34, b+34
            up = max(ry, min(120., b+5*a))
            outputs = []
            for area in (False, True):
                n = 4 if area else 1
                u = (torch.arange(w*n, dtype=torch.float32)+.5)*(4/n)+4*left
                t = (torch.arange(h*n, dtype=torch.float64)+.5)*(4/n)+4*top
                sx = cx+(u-cx)/rx*(rx-3)
                sy = cy+(t-cy)/torch.where(t < cy, float(up), float(ry))*(ry-3)
                grid = torch.stack(torch.broadcast_tensors((sx.double()[None]-v.left)/64-1,
                                                           (sy[:, None]-v.top)/64-1), dim=-1)
                sampled = F.grid_sample(code[None].double(), grid[None], align_corners=False)
                expected = F.avg_pool2d(sampled, n)[0]
                actual = spatial.instance_near_control(hi, lo, row, code, ORDER, area=area)
                torch.testing.assert_close(actual.double(), expected, atol=2e-7, rtol=0)
                outputs.append(actual)
            self.assertGreater((outputs[0]-outputs[1]).abs().max().item(), .1)

    @torch.no_grad()
    def test_native_near_preserves_map_gates_far_field_and_crop(self):
        hi, lo, row, code = self._scale_pair()
        role = lo["role"]
        head = opposing_heads().object_rgb_heads[role]
        head[0].weight[0, 2].fill_(1/9)
        head[0].weight[1, 2].fill_(-1/9)
        head[0].weight[0, 0, 1, 1] = .4
        low = ramp_code(4).detach()*lo["view"].support_mask
        low[1] = .5*lo["view"].support_mask[0]
        sources = {row["objectId"]: (hi, row, code)}
        def read(region, **kwargs):
            return spatial.instance_readout_control([lo], {2: low}, role, region, head, **kwargs)
        box = lo["rect"]
        old, opacity, permit = read(box)
        saved = code.clone()
        for mode in ("center", "area"):
            options = dict(native_sources=sources, native_near=mode)
            new, a, m = read(box, **options)
            self.assertTrue(torch.equal(a, opacity) and torch.equal(m, permit))
            self.assertFalse(new.masked_select(~permit).any())
            self.assertGreater((new-old).abs().max().item(), .001)
            near = spatial.instance_near_control(hi, lo, row, code, ORDER, area=mode == "area")
            fy, fx = (torch.from_numpy(k).float() for k in lo["kernel"][2:])
            joint = near + fy @ low @ fx.T
            z = joint/(.01+joint.square().mean(0, keepdim=True)).sqrt()
            original = spatial._field([lo], {2: low}, role, box, a)
            original[:, 2:8] = z[None, 2:]*original[:, 8:9]
            ref = spatial._delta(head, original[:, :8]/original[:, 8:9].clamp_min(.25), a)
            torch.testing.assert_close(new, ref, rtol=1e-6, atol=1e-7)
            crop = (box[0]+10, box[1]+19, 11, 12)
            for part, expected in zip(read(crop, **options), (new, a, m), strict=True):
                torch.testing.assert_close(part, expected[..., 19:31, 10:21], rtol=1e-6, atol=1e-7)
        self.assertTrue(torch.equal(saved, code) and torch.equal(read(box)[0], old))

    @torch.no_grad()
    def test_native_near_rejects_mismatches_truncation_and_combined_controls(self):
        hi, lo, row, code = self._scale_pair()
        sample = spatial.instance_near_control
        for at in (hi, lo):
            for i in range(4):
                kernels = [k.copy() for k in at["kernel"]]
                kernels[i][0, 0] += .25
                altered = dict(at, kernel=tuple(kernels))
                with self.assertRaisesRegex(ValueError, "original instance kernel"):
                    sample(altered if at is hi else hi, altered if at is lo else lo, row, code, ORDER, area=True)
        with self.assertRaises(ValueError):
            sample(hi, self._scale_pair(x=235)[1], row, code, ORDER, area=True)
        with self.assertRaises(ValueError):
            sample(hi, lo, row, code, ORDER, area=1)
        with self.assertRaisesRegex(ValueError, "incomplete native near interpolation"):
            sample(*self._scale_pair(x=192, width=104), ORDER, area=True)
        edge = self._scale_pair(992, 746)
        self.assertEqual(edge[1]["view"].top, 172)
        shifted = dict(edge[1], view=replace(edge[1]["view"], top=173))
        with self.assertRaisesRegex(ValueError, "not centered"):
            sample(edge[0], shifted, edge[2], edge[3], ORDER, area=True)
        role = lo["role"]
        src = {row["objectId"]: (hi, row, code)}
        head = opposing_heads().object_rgb_heads[role]
        def run(codes, sources=src, mode="area", **opts):
            return spatial.instance_readout_control([lo], {2: codes}, role, lo["rect"], head,
                                                    native_sources=sources, native_near=mode, **opts)
        zero = torch.zeros(8, 32, 32)
        for other in (None, {}, {"wrong": src[row["objectId"]]}):
            with self.assertRaises(ValueError):
                run(zero, sources=other)
        for bad in (torch.ones_like(zero), zero.clone().requires_grad_(), zero + torch.nan):
            with self.assertRaises(ValueError):
                run(bad)
        with self.assertRaises(ValueError):
            run(zero, mode=True)
        with self.assertRaises(ValueError):
            run(zero, far_rows={row["objectId"]: row})
        with self.assertRaises(ValueError):
            run(zero, far_area=True)
        for area in (True, False):
            original = sample(hi, lo, row, code, ORDER, area=area)
            renamed = sample(*self._scale_pair(value=53), ORDER, area=area)
            self.assertTrue(torch.equal(original, renamed))

    @torch.no_grad()
    def test_native_near_preserves_surviving_core_after_deletion_and_reindex(self):
        a = self._scale_pair(value=2)
        b = self._scale_pair(x=235, value=3)
        role = b[1]["role"]
        head = opposing_heads().object_rgb_heads[role]
        head[0].weight[0, 2].fill_(1/9)
        head[0].weight[1, 2].fill_(-1/9)
        # Removing the first item shifts the numeric tensor key, not the
        # surviving object's world ID or its physical footprint.
        def reindex(r):
            return dict(r, view=replace(r["view"], instance_value=2))
        shifted = (reindex(b[0]), reindex(b[1]), dict(b[2], value=2), b[3])
        box = b[1]["rect"]
        core = torch.from_numpy(b[1]["core"])
        def read(pairs, mode):
            records, codes, sources = [], {}, {}
            for high, low, row, signal in pairs:
                records.append(low)
                codes[row["value"]] = ramp_code(4).detach()*low["view"].support_mask
                sources[row["objectId"]] = (high, row, signal)
            return spatial.instance_readout_control(records, codes, role, box, head, native_sources=sources,
                                                    native_near=mode)
        for mode in ("center", "area"):
            both, alone, moved = [read(pairs, mode) for pairs in ((a, b), (b,), (shifted,))]
            self.assertGreater((both[0]-alone[0]).abs().max().item(), 1e-5)
            for old, keep, after in zip(both, alone, moved, strict=True):
                self.assertTrue(torch.equal(old[..., core], after[..., core]))
                self.assertTrue(torch.equal(keep, after))
            with self.assertRaises(ValueError):
                read([(b[0], *shifted[1:])], mode)

    @torch.no_grad()
    def test_far_coordinates_stay_inside_both_footprints(self):
        for x, y, width in ((195, 148, 31), (199, 152, 23), (0, 0, 31), (992, 744, 31)):
            hi, lo, row, _ = self._scale_pair(x, y, width)
            for record in (hi, lo):
                step, view = record["step"], record["view"]
                kernels = spatial.instance_far_control(record, row, ORDER)
                for i, (start, length, origin) in enumerate(((y, 22, view.top), (x, width, view.left))):
                    self.assertIs(kernels[i], record["kernel"][i])
                    k = kernels[i+2]
                    axis = (np.arange(128//step)+origin+.5)*step
                    self.assertFalse(k[:, (axis < start) | (axis >= start+length)].any())
                    np.testing.assert_allclose(k.sum(1), 1., rtol=0, atol=1e-7)
                    # Enumerate both lattices independently of the analytic bounds.
                    grids = [np.arange(s/2, 1024, s) for s in (1, 4)]
                    valid = [a[(a >= start) & (a < start+length)] for a in grids]
                    c = start+length/2
                    d = (np.arange(len(k))+record["rect"][1-i]+.5)*step-c
                    r = np.where(d < 0, c-max(a[0] for a in valid), min(a[-1] for a in valid)-c)
                    np.testing.assert_allclose(k @ (axis-c), d*r/np.sqrt(d*d+r*r), rtol=0, atol=1e-6)

    @torch.no_grad()
    def test_far_readout_preserves_gates_crops_and_translations(self):
        head = opposing_heads().object_rgb_heads["object_tree"]
        head[0].weight[0, 2].fill_(1/9)
        head[0].weight[1, 2].fill_(-1/9)
        head[0].weight[0, 0, 1, 1] = .4
        for step in (1, 4):
            baseline = None
            for x, value in ((195, 2), (235, 2), (195, 53)):
                hi, lo, row, code = self._scale_pair(x=x, value=value)
                r = hi if step == 1 else lo
                if step == 4:
                    code = spatial.instance_scale_control(hi, lo, row, code, ORDER)
                def read(box, **options):
                    return spatial.instance_readout_control([r], {value: code}, r["role"], box, head, **options)
                rows = {row["objectId"]: row}
                box = r["rect"]
                old, alpha, allowed = read(box)
                new, after, mask = read(box, far_rows=rows)
                self.assertTrue(torch.equal(alpha, after) and torch.equal(allowed, mask))
                self.assertGreater((new-old).abs().max().item(), 1e-4)
                self.assertFalse(new.masked_select(~allowed).any())
                self.assertTrue(torch.equal(read(box)[0], old))
                if baseline is None:
                    baseline = new
                else:
                    torch.testing.assert_close(baseline, new, rtol=0, atol=1e-6)
                a, b = 55//step, 96//step
                crop = read((box[0]+a, box[1]+b, 9, 8), far_rows=rows)
                for part, full in zip(crop, (new, after, mask), strict=True):
                    torch.testing.assert_close(part, full[..., b:b+8, a:a+9], rtol=1e-6, atol=1e-7)
                code.zero_()
                self.assertTrue(torch.equal(read(box)[0], read(box, far_rows=rows)[0]))

    @torch.no_grad()
    def test_far_rejects_wrong_source_kernel_or_incomplete_grid(self):
        hi, lo, row, code = self._scale_pair()
        key = row["objectId"]
        rows = {key: row}
        head = opposing_heads().object_rgb_heads[hi["role"]]
        def attempt(table=rows, data=code, **options):
            # Even instances outside a crop must have valid frozen inputs.
            spatial.instance_readout_control([hi], {2: data}, hi["role"], (0, 0, 2, 2),
                                             head, far_rows=table, **options)
        for invalid in ({}, {**rows, "extra": row}, {key: dict(row, value=5)}, {key: None}):
            with self.assertRaises(ValueError):
                attempt(invalid)
        with self.assertRaises(ValueError):
            attempt(native_sources={key: (hi, row, code)})
        for invalid in (code.clone().requires_grad_(), code+1, torch.ones_like(code)):
            with self.assertRaises(ValueError):
                attempt(data=invalid)
        for index in range(4):
            bad = list(lo["kernel"])
            bad[index] = bad[index].copy()
            bad[index][0, 0] += .001
            with self.assertRaises(ValueError):
                spatial.instance_far_control(dict(lo, kernel=tuple(bad)), row, ORDER)
        narrow, _, tiny, _ = self._scale_pair(x=197, width=3)
        with self.assertRaisesRegex(ValueError, "common"):
            spatial.instance_far_control(narrow, tiny, ORDER)

    @torch.no_grad()
    def test_far_small_rock_keeps_neighbor_out_of_core_after_convolution(self):
        role = "object_rock"
        head = opposing_heads().object_rgb_heads[role]
        head[0].weight[0, 2].fill_(1/9)
        head[0].weight[1, 2].fill_(-1/9)
        head[0].weight[0, 0, 1, 1] = .4
        for step in (1, 4):
            n = 128//step
            records, rows, codes = [], {}, {}
            for value, x in ((7, 423), (8, 435)):
                row = dict(value=value, objectId=f"study:{value}", kind="rock",
                           footprint=dict(x=x, y=554, width=10, height=13))
                def origin(start, length):
                    samples = np.arange(step/2, 1024, step)
                    indices = np.flatnonzero((samples >= start) & (samples < start+length))
                    return int((indices[0]+indices[-1])//2)-n//2
                left, top = origin(x, 10), origin(554, 13)
                u = (np.arange(n)[None]+left+.5)*step
                v = (np.arange(n)[:, None]+top+.5)*step
                core = (x <= u) & (u < x+10) & (554 <= v) & (v < 567)
                permit = (x-16 <= u) & (u < x+26) & (538 <= v) & (v < 583)
                mask = torch.from_numpy(core[None])
                facts = torch.zeros(23, n, n)
                for name in ("object_instance", role, "object_footprints", "collision"):
                    facts[ORDER.index(name)] = mask[0]
                view = ObjectView(kind="rock", role=role, instance_value=value, left=left, top=top,
                                  subject_conditions=facts, subject_mask=mask,
                                  support_mask=torch.from_numpy(permit[None]), valid_mask=torch.ones_like(mask))
                count = np.broadcast_to(np.int16(0), (768//step, 1024//step))
                records.append(spatial._planes(view, row, step, permit, core, count))
                rows[row["objectId"]] = row
                code = ramp_code(step).detach()
                code[0], code[1], code[3] = .25, -.15, code[2].T
                codes[value] = code*view.support_mask
            a, b = records
            def read(scene):
                table = {r["object_id"]: rows[r["object_id"]] for r in scene}
                return spatial.instance_readout_control(scene, codes, role, a["rect"], head, far_rows=table)[0]
            alone = read([a])
            both = read([a, b])
            self.assertTrue(torch.equal(both, read([b, a])))
            own = torch.from_numpy(a["core"])
            self.assertTrue(torch.equal(alone[..., own], both[..., own]))
            self.assertGreater((both-alone).abs().max().item(), 1e-4)
            # Reconstruct the full singleton independently, including the
            # original first two channels and eight-channel joint normalization.
            field = spatial._field([a], codes, role, a["rect"], alone)
            alpha = field[:, 8:9]
            ky, kx, fy, fx = (torch.from_numpy(k).double() for k in
                              spatial.instance_far_control(a, rows[a["object_id"]], ORDER))
            z = codes[7].double()
            mix = ky@z@kx.T + fy@z@fx.T
            normalized = mix/torch.sqrt(.01+mix.square().mean(0))
            data = torch.cat((field[:, :2], normalized[None, 2:].float()*alpha), dim=1)
            expected = spatial._delta(head, data/alpha.clamp_min(.25), alpha)
            torch.testing.assert_close(alone, expected, rtol=1e-6, atol=1e-7)

    @torch.no_grad()
    def test_far_area_integrates_each_native_center_on_the_same_map_code(self):
        high, low, row, code = self._scale_pair()
        role = low["role"]
        head = opposing_heads().object_rgb_heads[role]
        head[0].weight[0, 2].fill_(1/9)
        head[0].weight[1, 2].fill_(-1/9)
        z = spatial.instance_scale_control(high, low, row, code, ORDER)
        v = low["view"]
        z[2] = ((torch.arange(32) % 2)*2-1)*v.support_mask[0]
        ky, kx, fy, fx = spatial.instance_far_control(low, row, ORDER, area=True)
        for k in (fy, fx):
            np.testing.assert_allclose(k.sum(1), 1., rtol=0, atol=2e-7)
        # Explicitly sample the 4x4 grid at every output, including the crown.
        def axis(start, length, origin, count, source):
            centers = np.arange(2, 1024, 4)
            valid = centers[(centers >= start) & (centers < start+length)]
            c = start+length/2
            d = torch.arange(4*count, dtype=torch.float64)+origin*4+.5-c
            r = torch.where(d < 0, c-max(valid[0], start+.5), min(valid[-1], start+length-.5)-c)
            return (c+d*r/torch.sqrt(d*d+r*r)-4*source)/64-1
        left, top, w, h = low["rect"]
        y = axis(148, 22, top, h, v.top)
        x = axis(195, 31, left, w, v.left)
        grid = torch.stack(torch.broadcast_tensors(x[None, :], y[:, None]), dim=-1)
        sampled = F.grid_sample(z[None].double(), grid[None], align_corners=False)
        expected = F.avg_pool2d(sampled, 4)[0]
        actual = torch.from_numpy(fy).double()@z.double()@torch.from_numpy(fx).double().T
        torch.testing.assert_close(actual, expected, atol=2e-7, rtol=0)
        centroid = F.avg_pool2d(grid.permute(2, 0, 1), 4).permute(1, 2, 0)
        once = F.grid_sample(z[None].double(), centroid[None], align_corners=False)[0]
        self.assertGreater((actual-once).abs().max().item(), .1)
        def read(region, **kwargs):
            return spatial.instance_readout_control([low], {2: z}, role, region, head, **kwargs)
        options = dict(far_rows={row["objectId"]: row})
        single, before, permit = read(low["rect"], **options)
        result, alpha, allowed = read(low["rect"], **options, far_area=True)
        self.assertTrue(torch.equal(before, alpha) and torch.equal(permit, allowed))
        self.assertGreater((single-result).abs().max().item(), 1e-4)
        part = read((left+13, top+25, 7, 11), **options, far_area=True)[0]
        torch.testing.assert_close(part, result[..., 25:36, 13:20], atol=1e-7, rtol=1e-6)
        with self.assertRaises(ValueError):
            read(low["rect"], far_area=True)
        with self.assertRaises(ValueError):
            read(low["rect"], **options, far_area=1)
        with self.assertRaises(ValueError):
            spatial.instance_far_control(high, row, ORDER, area=True)

    def test_scale_control_rejects_mismatched_sources_and_missing_support(self):
        high, low, row, code = self._scale_pair()
        sample = spatial.instance_scale_control
        with self.assertRaises(ValueError):
            sample(high, low, row, code, ORDER)
        src = high["view"]
        with torch.no_grad():
            for broken in (dict(high, step=4), dict(high, object_id="foreign"),
                           dict(high, role="object_rock"), dict(high, view=replace(src, left=src.left+1)),
                           dict(high, view=replace(src, support_mask=torch.zeros_like(src.support_mask)))):
                with self.assertRaises(ValueError):
                    sample(broken, low, row, code, ORDER)
            for bad in (code.double(), code[:, :127], torch.full_like(code, float("nan")),
                        code+1., torch.ones_like(code), code.clone().requires_grad_()):
                with self.assertRaises(ValueError):
                    sample(high, low, row, bad, ORDER)
            for wrong in (dict(row, objectId="another"), dict(row, kind="rock"),
                          dict(row, footprint=dict(row["footprint"], x=197))):
                with self.assertRaises(ValueError):
                    sample(high, low, wrong, code.detach(), ORDER)
            with self.assertRaises(ValueError):
                sample(high, low, row, code.detach(), ORDER[::-1])

    @staticmethod
    def _distance_fixture(step, x=195, y=148, width=31, value=2):
        view = tree(width=width, x=x, y=y, step=step, instance=value)["view"]
        for field in ("object_instance", "object_tree", "object_footprints", "collision"):
            view.subject_conditions[ORDER.index(field)] = view.subject_mask[0]
        row = dict(value=value, kind=view.kind, footprint=dict(x=x, y=y, width=width, height=22))
        return view, row

    @torch.no_grad()
    def test_instance_distance_view_matches_full_native_raster_before_crop(self):
        from PIL import Image
        for x, y in ((195, 148), (0, 0), (992, 744)):
            # Full independent raster using orthogonal plus diagonal steps.
            yy, xx = np.ogrid[:768, :1024]
            dx = abs(xx-np.clip(xx, x, x+30))
            dy = abs(yy-np.clip(yy, y, y+21))
            outside = abs(dx-dy)+np.sqrt(2.)*np.minimum(dx, dy)
            inside = np.minimum(np.minimum(xx-x+1, x+31-xx), np.minimum(yy-y+1, y+22-yy))
            dist = np.where(outside > 0, -outside, inside)
            raster = np.floor(128.5+np.clip(dist, -96, 96)*(127./96)).astype(np.uint8)
            for step in (1, 4):
                v, r = self._distance_fixture(step, x, y)
                native = Image.fromarray(raster)
                data = raster if step == 1 else np.array(native.resize((256, 192), Image.Resampling.BILINEAR))
                sl, local = spatial._overlap((0, 0, 1024//step, 768//step),
                                             (v.left, v.top, 128//step, 128//step))
                want = torch.zeros_like(v.subject_mask[0], dtype=torch.float32)
                want[local] = torch.from_numpy(data[sl]).float()/255.
                changed = spatial.instance_view_control(v, r, ORDER, step)
                self.assertTrue(torch.equal(changed.subject_conditions[ORDER.index("signed_distance_object_ground")],
                                            want), (x, y, step))

    @torch.no_grad()
    def test_instance_distance_view_keeps_context_but_not_the_neighbor_distance(self):
        field = ORDER.index("signed_distance_object_ground")
        keep = [i for i in range(23) if i != field]
        for step in (1, 4):
            a, r = self._distance_fixture(step)
            other = a.subject_conditions.clone()
            other[field][a.valid_mask[0].bool()] = .6
            other[ORDER.index("object_rock"), :, -1] = 1.
            b = replace(a, subject_conditions=other)
            original = a.subject_conditions.clone()
            before = other.clone()
            def take(pair):
                return spatial.instance_view_control(*pair, ORDER, step)
            ref, changed = take((a, r)), take((b, r))
            self.assertTrue(torch.equal(ref.subject_conditions[field], changed.subject_conditions[field]))
            self.assertTrue(torch.equal(changed.subject_conditions[keep], before[keep]))
            self.assertFalse(torch.equal(ref.subject_conditions, changed.subject_conditions))
            self.assertTrue(torch.equal(a.subject_conditions, original))
            self.assertTrue(torch.equal(other, before))
            self.assertNotEqual(changed.subject_conditions.data_ptr(), other.data_ptr())
            for key in ("subject_mask", "support_mask", "valid_mask"):
                self.assertIs(getattr(changed, key), getattr(b, key))
            for case in (self._distance_fixture(step, x=235), self._distance_fixture(step, value=51)):
                self.assertTrue(torch.equal(ref.subject_conditions[field], take(case).subject_conditions[field]))
            resized = take(self._distance_fixture(step, width=23))
            self.assertFalse(torch.equal(ref.subject_conditions[field], resized.subject_conditions[field]))

    @torch.no_grad()
    def test_distance_channel_can_reach_an_unchanged_core_through_the_appearance_cnn(self):
        # The two object centers move by an integral number of map cells.
        # Keep the first object's geometry, the head, and its coverage fixed.
        step = 4
        v, row = self._distance_fixture(step)
        neighbor, item = self._distance_fixture(step, x=235, value=53)
        control = spatial.instance_view_control
        single = control(v, row, ORDER, step)
        other = control(neighbor, item, ORDER, step)
        field = ORDER.index("signed_distance_object_ground")
        both = single.subject_conditions.clone()
        overlap = spatial._overlap((v.left, v.top, 32, 32), (neighbor.left, neighbor.top, 32, 32))
        a, b = overlap
        # A synthetic increase outside the protected core. This is only
        # a dependency witness, not an alternative condition compiler.
        both[field][a] = torch.maximum(both[field][a], other.subject_conditions[field][b])
        core = v.subject_mask[0].bool()
        self.assertTrue(torch.equal(both[field][core], single.subject_conditions[field][core]))
        self.assertFalse(torch.equal(both[field], single.subject_conditions[field]))
        changed = replace(single, subject_conditions=both)
        record = tree(step=step)
        head = opposing_heads().object_rgb_heads[v.role]
        head[0].weight[0, 2].fill_(1/9)
        head[0].weight[1, 2].fill_(-1/9)
        def responses(view):
            z = view.subject_conditions[field][None, None]-.5
            for _ in range(2):
                z = F.silu(F.avg_pool2d(z, 3, 1, 1))
            code = torch.zeros(8, 32, 32)
            code[2] = torch.tanh(z[0, 0])*view.support_mask[0]
            region = (v.left, v.top, 32, 32)
            rgb, alpha, _ = spatial.instance_readout_control([record], {2: code}, v.role, region, head)
            return rgb[0, 0][core], alpha[0, 0][core]
        base, alpha = responses(single)
        mixed, weight = responses(changed)
        held, final = responses(control(changed, row, ORDER, step))
        self.assertTrue(torch.equal(alpha, weight) and torch.equal(weight, final))
        self.assertTrue(torch.all(alpha > 0))
        self.assertFalse(torch.equal(mixed, base))
        self.assertTrue(torch.equal(held, base))
        self.assertTrue(held.any())

    def test_instance_distance_view_rejects_unbound_and_invalid_conditions(self):
        view, row = self._distance_fixture(1)
        def attempt(v=view, r=row, order=ORDER, step=1):
            return spatial.instance_view_control(v, r, order, step)
        with self.assertRaises(ValueError):
            attempt()
        with torch.no_grad():
            for changed in (dict(value=77), dict(kind="rock"),
                            dict(footprint=dict(row["footprint"], x=-1)),
                            dict(footprint=dict(row["footprint"], width=30))):
                with self.assertRaises(ValueError):
                    attempt(r=dict(row, **changed))
            for v in (replace(view, valid_mask=0*view.valid_mask), replace(view, left=view.left+1),
                      replace(view, subject_mask=0*view.subject_mask),
                      replace(view, subject_conditions=torch.full_like(view.subject_conditions, float("nan")))):
                with self.assertRaises(ValueError):
                    attempt(v=v)
            with self.assertRaises(ValueError):
                attempt(order=tuple(reversed(ORDER)))
            with self.assertRaises(ValueError):
                attempt(step=4)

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

    @torch.no_grad()
    def test_two_rocks_one_forward_keeps_instance_and_role_fields_separate(self):
        for step in (1, 4):
            g, _, _ = trace_fixture(step)
            g._natural_intrinsic = g._natural_r1_detail = False
            g._natural_readout = True
            records, table = [], []
            for n, left, signal in ((36, 195, .2), (38, 231, .75)):
                obj = tree(width=15, x=left, instance=n, step=step)
                facts = obj["view"].subject_conditions.clone()
                facts[ORDER.index("collision")] = signal
                view = replace(obj["view"], kind="rock", role="object_rock", subject_conditions=facts)
                item = dict(objectId=f"test:{n:03}", value=n, kind="rock",
                            footprint=dict(x=left, y=148, width=15, height=22))
                table.append(item)
                records.append(spatial._planes(view, item, step, view.support_mask[0].numpy(),
                                               view.subject_mask[0].numpy(), np.zeros((768//step, 1024//step))))
            # Opposite appearance-batch, sorted-layout and request order.
            scene = dict(records=records[::-1], channels=ORDER, season=torch.zeros(2), ecology=torch.zeros(3))
            def draw():
                if step == 4:
                    return g(scene, table[::-1], return_evidence=True, appearance_regime=scene["season"],
                             ecology_regime=scene["ecology"])[0][0]
                window = dict(region=(162, 90, 128, 128), halo=4, scene=scene)
                with patch.object(spatial, "_decode", flat_ground):
                    return spatial._render(g, window, torch.zeros(1, 1, 192, 256))[0]
            calls = []
            handle = g.object_rgb_heads["object_rock"].register_forward_hook(lambda *args: calls.append(1))
            try:
                with spatial.candidate(g):
                    before = draw()
                    rng = torch.get_rng_state()
                    weights = {k: v.clone() for k, v in g.state_dict().items()}
                    with spatial.frozen_trace(g, ("038", "036"), channels=ORDER) as captures:
                        actual = draw()
                    self.assertEqual(len(calls), 2)
                    # Only one selected neighbor retains the ablation inputs,
                    # even when it is not first in the request.
                    with spatial.frozen_trace(g, ("038", "036"), channels=ORDER, retain_key="036") as both:
                        repeated = draw()
                    self.assertEqual(len(calls), 3)
                    self.assertTrue(torch.equal(repeated, actual))
                    self.assertNotIn("_fixed", both["038"])
                    self.assertEqual(both["036"]["_fixed"]["record"]["key"], "036")
                    for key in captures:
                        for name, tensor in captures[key].items():
                            if isinstance(tensor, torch.Tensor):
                                self.assertTrue(torch.equal(tensor, both[key][name]), name)
                    with self.assertRaisesRegex(ValueError, "single instance"):
                        with spatial.frozen_trace(g, ("038", "036"), channels=ORDER, retain_key="002"):
                            self.fail("missing neighbor accepted")
                    self.assertTrue(torch.equal(before, actual))
                    self.assertTrue(torch.equal(rng, torch.get_rng_state()))
                    self.assertTrue(all(torch.equal(t, weights[k]) for k, t in g.state_dict().items()))
                    self.assertEqual(set(captures), {"036", "038"})
                    for key in captures:
                        obj = captures[key]
                        self.assertEqual(obj["key"], key)
                        self.assertEqual(obj["instance_value"], int(key))
                        self.assertEqual(obj["role"], "object_rock")
                        self.assertEqual(obj["step"], step)
                        self.assertEqual(obj["rect"], records[key == "038"]["rect"])
                        rgb = obj["rgb"]
                        self.assertEqual(actual.shape, (3, 128//step, 128//step) if step == 1 else (3, 192, 256))
                        self.assertTrue(torch.equal(rgb[:, 4:-4, 4:-4] if step == 1 else rgb, actual))
                        self.assertTrue(torch.equal(obj["weight"], obj["taper"] * obj["strength"]))
                        self.assertFalse(obj["weight"][~obj["permit"]].any())
                        self.assertTrue(torch.equal(obj["typed"], obj["typed_sum"]))
                        with spatial.frozen_trace(g, key, channels=ORDER) as one:
                            draw()
                        for k, v in obj.items():
                            if isinstance(v, torch.Tensor):
                                self.assertTrue(torch.equal(v, one[k]), k)
                    a, b = captures["036"], captures["038"]
                    self.assertFalse(torch.equal(a["code"], b["code"]))
                    self.assertFalse(torch.equal(a["transport"], b["transport"]))
                    self.assertTrue(torch.equal(a["value"], b["value"]))
                    self.assertTrue(torch.equal(a["typed"], b["typed"]))
                    self.assertGreater(float(b["inputs"][ORDER.index("collision")].max()),
                                       float(a["inputs"][ORDER.index("collision")].max()))
                    self.assertFalse(any("_fixed" in t for t in captures.values()))
                    with self.assertRaisesRegex(ValueError, "missing or ambiguous spatial trace"):
                        with spatial.frozen_trace(g, ("036", "099"), channels=ORDER):
                            draw()
                    self.assertTrue(torch.equal(before, draw()))
            finally:
                handle.remove()

    @torch.no_grad()
    def test_multi_trace_rejects_duplicate_or_ambiguous_instances_and_modified_state(self):
        g, r, draw = trace_fixture(1)
        for bad in ((), ("",), ("2", "2"), ("2", 2)):
            with self.assertRaisesRegex(ValueError, "spatial trace keys"):
                with spatial.frozen_trace(g, bad, channels=ORDER):
                    self.fail("invalid request admitted")
        with self.assertRaisesRegex(ValueError, "single instance"):
            with spatial.frozen_trace(g, ("2", "3"), channels=ORDER, retain=True):
                self.fail("ambiguous ablation")
        with self.assertRaisesRegex(ValueError, "ambiguous spatial trace"):
            with spatial.frozen_trace(g, ("2", "3"), channels=ORDER):
                spatial._trace_record(g, [r, dict(r, key="3")], r["rect"])
        with self.assertRaisesRegex(ValueError, "trace state"):
            with spatial.frozen_trace(g, ("2",), channels=ORDER):
                draw(r)
                g._natural_composition = False
        self.assertIsNone(spatial._TRACE.get())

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

    def test_category_odds_mixture_preserves_zero_and_has_the_probability_derivative(self):
        # Columns are opacities. Check the probability and both derivatives
        # independently, including the sign switch at zero.
        x = torch.tensor([-12., -4., -1., -.001, 0., .001, 1., 4., 12.])
        z = x[None, None, :, None].expand(1, 3, -1, 5).clone().requires_grad_()
        alpha = torch.tensor([0., .125, .5, .875, 1.])[None, None, None, :].expand(1, 1, len(x), -1)
        alpha = alpha.clone().requires_grad_()
        result = spatial._category_odds(z, alpha)
        p = .5 + alpha.double() * (z.double().sigmoid() - .5)
        expected = torch.logit(p)
        self.assertTrue(torch.allclose(result.double(), expected, rtol=2e-6, atol=1e-7))
        self.assertFalse(result[..., 0].any())
        self.assertFalse(result[:, :, 4].any())
        self.assertTrue(torch.equal(result, -result.flip(2)))
        dz, da = torch.autograd.grad(result.sum(), (z, alpha))
        rz, ra = torch.autograd.grad(expected.sum(), (z, alpha))
        self.assertTrue(torch.allclose(dz, rz, rtol=2e-5, atol=1e-7))
        self.assertTrue(torch.allclose(da, ra, rtol=2e-5, atol=1e-7))
        self.assertTrue(torch.equal(dz[:, :1, 4], alpha[:, :, 4]))
        self.assertTrue((dz >= 0).all() and (dz <= alpha + 1e-6).all())
        self.assertTrue((result.abs() <= z.abs() + 1e-6).all())
        # The old residual can never raise a background of .2 above .405.
        old = (torch.logit(torch.tensor(.2)) + z.tanh() * alpha).sigmoid()
        new = (torch.logit(torch.tensor(.2)) + result).sigmoid()
        self.assertLess(old.max().item(), .405)
        self.assertGreater(new[0, 0, -1, -2].item(), .6)
        self.assertTrue(((new-.2).abs() <= alpha + 1e-6).all())

    def test_category_odds_rejects_invalid_opacity_geometry_and_unsafe_arithmetic(self):
        x = torch.zeros(1, 3, 2, 3)
        a = torch.ones(1, 1, 2, 3)
        for bad, mask in ((x.double(), a), (x, a.double()), (x, a[..., :1]), (x[:, 0:1], a),
                          (x + torch.nan, a), (x, a + torch.inf), (x, -a), (x, a + .01),
                          (x + 1000, a)):
            with self.assertRaises(ValueError):
                spatial._category_odds(bad, mask)

    @torch.no_grad()
    def test_frozen_category_odds_reuses_identical_features_at_both_scales(self):
        for step in (1, 4):
            g, r, draw = trace_fixture(step)
            # The fixture's only category-responsive channel starts empty.
            # Supply a nonzero test pattern once, before either observation.
            facts = r["view"].subject_conditions.clone()
            facts[ORDER.index("collision")] = .6
            r = dict(r, view=replace(r["view"], subject_conditions=facts))
            g._natural_r1_detail = g._natural_intrinsic = False
            g._natural_composition = g._natural_readout = True
            with spatial.candidate(g):
                with spatial.frozen_trace(g, r["key"], channels=ORDER, retain=True) as original:
                    before = draw(r)
                replay = spatial.frozen_ablation
                with patch.object(spatial, "_appearance_codes", side_effect=AssertionError):
                    ordinary = replay(g, original, original, None)
                    changed = replay(g, original, original, None, mix_odds=True)
                self.assertTrue(torch.equal(ordinary["rgb"], original["rgb"]))
                for field in ("inputs", "code", "transport", "weight", "permit", "alpha", "value", "ground", "raw_base"):
                    self.assertTrue(torch.equal(changed[field], original[field]), field)
                self.assertTrue(changed["mix_odds"])
                self.assertFalse(torch.equal(changed["typed"], ordinary["typed"]))
                self.assertFalse(torch.equal(changed["rgb"], ordinary["rgb"]))
                self.assertFalse(changed["typed"].masked_select(changed["alpha"] == 0).any())
                self.assertTrue(torch.equal(draw(r), before))
                # Modifying the replay input and reading it back from itself
                # must not count as retaining the original foreground or terrain.
                for field in ("ground", "rgb", "typed_sum", "raw_base", "code"):
                    saved = original[field].clone()
                    original[field].add_(.002)
                    with self.assertRaisesRegex(ValueError, "retained trace changed"):
                        replay(g, original, original, None, mix_odds=True)
                    original[field].copy_(saved)

                self.assertTrue(torch.equal(replay(g, original, original, None, mix_odds=True)["rgb"], changed["rgb"]))
                for donor, names, flag in ((original, (), True), (dict(original), None, True), (original, None, 1)):
                    with self.assertRaises(ValueError):
                        replay(g, original, donor, names, mix_odds=flag)
                with self.assertRaises(ValueError):
                    with torch.enable_grad():
                        replay(g, original, original, None, mix_odds=True)
                g._natural_readout = False
                with self.assertRaises(ValueError):
                    replay(g, original, original, None, mix_odds=True)

    @torch.no_grad()
    def test_odd_response_matches_explicit_patches_without_padding_or_extra_bias(self):
        g = torch.Generator().manual_seed(64)
        feature = torch.randn((1, 8, 36, 13), generator=g)
        head = nn.Sequential(nn.Conv2d(8, 5, 3, padding=1), nn.SiLU(), nn.Conv2d(5, 3, 1)).eval()
        result = spatial._odd_response(head, feature)
        expected = head(feature)
        for y in (1, 16, 17, 32, 33, 34):
            for x in (1, 4, 11):
                block = feature[:, :, y-1:y+2, x-1:x+2]
                diff = (block - block.rot90(2, (2, 3))) / 2
                inputs = block + diff / (.01 + diff.square().mean()).sqrt()
                torch.testing.assert_close(result[:, :, y, x], head(inputs)[:, :, 1, 1],
                                           rtol=1e-5, atol=1e-6)
        for a, b in ((result, expected), (result.transpose(2, 3), expected.transpose(2, 3))):
            self.assertTrue(torch.equal(a[:, :, [0, -1]], b[:, :, [0, -1]]))
        for block in (torch.ones_like(feature), feature[:, :, :3, :3]):
            symmetric = block + block.flip((2, 3))
            y, x = symmetric.shape[2]//2, symmetric.shape[3]//2
            self.assertTrue(torch.equal(spatial._odd_response(head, symmetric)[:, :, y, x],
                                        head(symmetric)[:, :, y, x]))

    @torch.no_grad()
    def test_odd_readout_direction_and_rejection(self):
        head = opposing_heads().object_rgb_heads["object_tree"]
        first = head[0]
        first.weight.zero_()
        first.weight[:, 2, 1, 2] = torch.tensor([1., -1.])
        feature = torch.zeros(1, 8, 3, 3)
        feature[0, 2, 1] = torch.tensor([-1., 0., 1.])
        positive = spatial._odd_response(head, feature)
        negative = spatial._odd_response(head, feature.flip(-1))
        self.assertGreater(positive[0, 0, 1, 1], head(feature)[0, 0, 1, 1])
        torch.testing.assert_close(positive[:, :, 1, 1], -negative[:, :, 1, 1])
        for invalid in (feature[:, :, :2], feature.double(), feature + torch.nan, feature*1e30):
            with self.assertRaises(ValueError):
                spatial._odd_response(head, invalid)
        with torch.enable_grad(), self.assertRaises(ValueError):
            spatial._odd_response(head, feature)
        with self.assertRaises(ValueError):
            spatial._odd_response(head.train(), feature)

    @torch.no_grad()
    def test_odd_readout_rejects_overflow_before_tanh_can_hide_it(self):
        head = opposing_heads().object_rgb_heads["object_tree"]
        feature = torch.ones((1, 8, 3, 3))
        alpha = feature[:, :1]
        for opacity in (alpha + .01, alpha - 2, alpha * torch.nan, alpha.double(), alpha[:, :, :2]):
            with self.assertRaisesRegex(ValueError, "opacity"):
                spatial._delta(head, feature, opacity, odd_readout=True)
        # The actual input cancels a huge bias, but the zero-feature
        # response overflows. tanh alone would return a finite correction.
        head[0].weight.zero_()
        head[0].weight[0, 2, 1, 1] = -1.e22
        head[0].bias[0] = 1.e22
        head[2].weight[:, 0].fill_(1.e20)
        self.assertTrue(torch.isfinite(spatial._odd_response(head, feature)).all())
        with self.assertRaisesRegex(ValueError, "centered response"):
            spatial._delta(head, feature, alpha, odd_readout=True)

    @torch.no_grad()
    def test_odd_readout_uses_only_one_unchanged_scene_at_both_scales(self):
        replay = spatial.frozen_ablation
        for step in (1, 4):
            g, r, draw = trace_fixture(step)
            g._natural_r1_detail = g._natural_intrinsic = False
            g._natural_composition = g._natural_readout = True
            facts = r["view"].subject_conditions.clone()
            facts[ORDER.index("collision")] = torch.linspace(.2, .8, facts.size(2))
            r = dict(r, view=replace(r["view"], subject_conditions=facts))
            g.object_rgb_heads[r["role"]][0].weight[:, 2, 1, 2] = torch.tensor([.2, -.2])
            with spatial.candidate(g):
                with spatial.frozen_trace(g, r["key"], channels=ORDER, retain=True) as source:
                    original = draw(r)
                with patch.object(spatial, "_appearance_codes", side_effect=AssertionError):
                    ordinary = replay(g, source, source, None)
                    tested = replay(g, source, source, None, odd_readout=True)
                self.assertTrue(tested["odd_readout"])
                self.assertTrue(torch.equal(ordinary["rgb"], source["rgb"]))
                self.assertFalse(torch.equal(tested["rgb"], ordinary["rgb"]))
                for label in ("inputs", "code", "transport", "weight", "permit", "alpha", "value", "ground", "raw_base"):
                    self.assertTrue(torch.equal(tested[label], source[label]), label)
                for label in ("rgb", "typed", "base"):
                    blank = source["alpha"] == 0
                    self.assertTrue(blank.any())
                    self.assertTrue(torch.equal(tested[label].masked_select(blank), source[label].masked_select(blank)))
                self.assertTrue(torch.equal(draw(r), original))
                for donor, names, flag, odds in ((source, (), True, False), (dict(source), None, True, False),
                                                 (source, None, 1, False), (source, None, True, True)):
                    with self.assertRaises(ValueError):
                        replay(g, source, donor, names, odd_readout=flag, mix_odds=odds)
                source["value"].add_(.01)
                with self.assertRaisesRegex(ValueError, "retained trace changed"):
                    replay(g, source, source, None, odd_readout=True)

    @torch.no_grad()
    def test_center_contrast_matches_nine_repeated_values_and_keeps_the_spatial_part(self):
        generator = torch.Generator().manual_seed(128)
        head = nn.Sequential(nn.Conv2d(8, 16, 3, padding=1), nn.SiLU(), nn.Conv2d(16, 3, 1)).eval()
        for parameter in head.parameters():
            parameter.uniform_(-.15, .15, generator=generator)
        z = torch.randn(1, 8, 7, 11, generator=generator)
        alpha = torch.rand(1, 1, 7, 11, generator=generator)
        alpha[:, :, 1, 2] = 0
        before = z.clone()
        dc = head(torch.zeros(1, 8, 3, 3))[:, :, 1, 1]

        def point(x):
            # Each sample is an independent constant 3x3 convolution patch.
            flat = x.permute(0, 2, 3, 1).reshape(-1, 8)
            patches = flat[:, :, None, None].expand(-1, -1, 3, 3)
            response = head(patches)[:, :, 1, 1]
            modulation = torch.tanh(flat.mean(1, keepdim=True))
            return (response-dc*(1-modulation)).T.reshape(1, 3, 7, 11)

        other = z.clone()
        other[:, :2] -= z[:, :2].mean(1, keepdim=True)
        original = head(z)-dc[:, :, None, None]*(1-torch.tanh(z.mean(1, keepdim=True)))
        expected = alpha*torch.tanh(original-point(z)+point(other))
        actual = spatial._delta(head, z, alpha, center_contrast=True)
        torch.testing.assert_close(actual, expected, rtol=1e-5, atol=5e-7)
        self.assertTrue(torch.equal(z, before))
        self.assertFalse(actual[:, :, 1, 2].any())
        self.assertFalse(torch.allclose(actual, alpha*torch.tanh(point(other))))
        self.assertFalse(torch.allclose(actual, spatial._delta(head, other, alpha)))
        z[:, 1] = -z[:, 0]
        self.assertTrue(torch.equal(spatial._delta(head, z, alpha, center_contrast=True),
                                    spatial._delta(head, z, alpha)))

    @torch.no_grad()
    def test_center_contrast_isolated_replay_and_both_scales(self):
        for step in (1, 4):
            g, r, draw = trace_fixture(step, shared_gate=.3)
            g._natural_r1_detail = g._natural_intrinsic = False
            g._natural_composition = g._natural_readout = True
            head = g.object_rgb_heads[r["role"]]
            head[0].weight[:, 0, 0, 2] = torch.tensor([.25, -.25])
            with spatial.candidate(g):
                with spatial.frozen_trace(g, r["key"], channels=ORDER, retain=True) as source:
                    original = draw(r)
                replay = spatial.frozen_ablation
                with patch.object(spatial, "_appearance_codes", side_effect=AssertionError):
                    control = replay(g, source, source, None, center_contrast=True)
                self.assertTrue(control["center_contrast"])
                self.assertNotIn("odd_readout", control)
                self.assertFalse(torch.equal(control["typed"], source["typed"]))
                self.assertFalse(torch.equal(control["rgb"], source["rgb"]))
                for key in ("value", "alpha", "weight", "raw_base", "ground", "code", "permit", "transport"):
                    self.assertTrue(torch.equal(control[key], source[key]), key)
                blank = source["alpha"] == 0
                self.assertTrue(blank.any())
                for key in ("rgb", "base", "typed", "typed_sum"):
                    self.assertTrue(torch.equal(control[key].masked_select(blank), source[key].masked_select(blank)))
                self.assertTrue(torch.equal(draw(r), original))
                for donor, names, flag, extra in ((source, (), True, {}), (dict(source), None, True, {}),
                                                  (source, None, 1, {}), (source, None, True, {"mix_odds": True}),
                                                  (source, None, True, {"odd_readout": True})):
                    with self.assertRaises(ValueError):
                        replay(g, source, donor, names, center_contrast=flag, **extra)
                source["value"][0].add_(.1)
                with self.assertRaisesRegex(ValueError, "retained trace changed"):
                    replay(g, source, source, None, center_contrast=True)

    @torch.no_grad()
    def test_center_contrast_rejects_hidden_overflow_and_mixed_factors(self):
        head = nn.Sequential(nn.Conv2d(8, 2, 3, padding=1), nn.SiLU(), nn.Conv2d(2, 3, 1)).eval()
        feature = torch.zeros(1, 8, 4, 6)
        alpha = torch.ones_like(feature[:, :1])
        for extra in ({"mix_odds": True}, {"odd_readout": True}):
            with self.assertRaises(ValueError):
                spatial._delta(head, feature, alpha, center_contrast=True, **extra)
        for x, a in ((feature+float("nan"), alpha), (feature, alpha*2), (feature, alpha.double())):
            with self.assertRaises(ValueError):
                spatial._delta(head, x, a, center_contrast=True)
        with torch.enable_grad(), self.assertRaises(ValueError):
            spatial._delta(head, feature, alpha, center_contrast=True)
        # Ordinary convolution is finite. The summed kernel alone overflows.
        head[0].weight.fill_(torch.finfo(torch.float32).max/4)
        self.assertTrue(torch.isfinite(spatial._delta(head, feature, alpha)).all())
        with self.assertRaises(ValueError):
            spatial._delta(head, feature, alpha, center_contrast=True)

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
            with spatial.readout_sources(g) as sources:
                large = render((160, 120, 128, 80))
                cut = render((211, 151, 11, 15))
                self.assertEqual(len(sources), 2)
                self.assertTrue(all(raw.grad_fn is not None for _, raw in sources))
                with self.assertRaisesRegex(ValueError, "unexpected readout source"):
                    render((211, 151, 11, 15))
            self.assertEqual(sources, [])
            self.assertTrue(torch.equal(cut[3], render((211, 151, 11, 15))[3]))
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
