"""Pure controls. No model, accelerator, experiment or registry access."""
import sys
from pathlib import Path
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import painter_b09_native_164 as b


class NativeStudyTests(unittest.TestCase):
    def test_split_and_single_frozen_order(self):
        p=b.c.read(b.POLICY)
        b.validate_plan(p)
        for change in ({"target":b.HELD},{"held":b.TARGET},{"budget":51},{"order":[b.HELD]*50},
                       {"retries":1},{"seed":0},{"measure":[]},{"taskId":"other"}):
            with self.subTest(change=change),self.assertRaises(ValueError):
                b.validate_plan({**p,**change})
        self.assertNotEqual(b.history(1),b.history(2))

    def test_control_is_not_a_training_sample_and_binds_both_payloads(self):
        import torch
        source = {"sampleId": b.TARGET, "split": "train"}
        with patch.object(b, "gate", SimpleNamespace(sample_facts=lambda x: dict(x)), create=True), \
                patch.object(b, "torch", torch, create=True):
            token = b.control_digest("move002", source, b"data", b"table")
            item = b.ObservationInput("move002", b"data", b"table", token)
            self.assertNotIn("split", item._fields)
            self.assertNotIn("_appearance_regime_binding", item._fields)
            for change in [("size002", source, b"data", b"table"),
                           ("move002", source, b"changed", b"table"),
                           ("move002", source, b"data", b"other"),
                           ("move002", dict(source, sampleId=b.HELD), b"data", b"table")]:
                self.assertNotEqual(b.control_digest(*change), token)
            with torch.enable_grad(), self.assertRaisesRegex(ValueError, "read-only geometry"):
                b.observation_inputs(source, item, [])
            with torch.no_grad(), self.assertRaisesRegex(ValueError, "wrong source"):
                b.observation_inputs(dict(source, split="validation"), item, [])
            with torch.no_grad(), self.assertRaisesRegex(ValueError, "read-only geometry"):
                b.observation_inputs(source, dict(source), [])

    def test_descent_is_distinct_from_adamw_motion(self):
        with patch.object(b,"np",np,create=True):
            grad=np.array([1.,2.])
            self.assertLess(b.compare(grad,-grad)["dot"],0)
            self.assertGreater(b.compare(grad,np.array([-1.,3.]))["dot"],0)
            self.assertIsNone(b.compare(grad,np.zeros(2))["cosine"])
            target=np.zeros((3,1,2))
            self.assertAlmostEqual(b.weighted(target+[[1.,0.]],target,np.array([[1,3]])),.25)

    def test_count_and_d_before_g_fail_before_snapshot(self):
        for count,key,step in [({"D":0,"G":0},"G",1),({"D":1,"G":0},"D",1),({"D":50,"G":50},"D",51)]:
            guard=SimpleNamespace(check=lambda:None,completed=count)
            opt=SimpleNamespace(register_step_pre_hook=lambda h:h,register_step_post_hook=lambda h:h)
            hook,_=b.measure_update({},[],opt,key)
            with patch.object(b,'step',step,create=True),patch.object(b,'guard',guard,create=True),self.assertRaises(ValueError):
                hook()

    def test_reject_changed_or_nonfinite_vectors(self):
        with patch.object(b,'np',np,create=True):
            with self.assertRaises(ValueError):
                b.vector([np.array([np.nan])],[1])
            with self.assertRaises(ValueError):
                b.vector([], [1])


class NativeWindowTests(unittest.TestCase):
    """Exercise the real sampler, validity gate and derivative on CPU, with no model update."""

    def fixture(self):
        from ai_painter.complete_world import hd_joint_local as hd
        import torch
        labels = {}
        for key,(x,y) in hd.WINDOWS.items():
            raw = np.zeros((768,1024),bool)
            raw[y+30:y+56,x+50:x+67] = True
            labels[key] = raw
            for kind in ("background","shadow","other"):
                labels[key+"_"+kind] = np.zeros_like(raw)
            labels[key+"_background"][y+60:y+64,x+45:x+73] = True
        class Masks(dict):
            @property
            def files(self):
                return self.keys()
        pixels = (torch.arange(1024,dtype=torch.uint8)%2*255).expand(3,768,-1)
        signal = torch.ones((128,128),dtype=torch.bool)
        return hd,pixels,Masks(labels),{"002":{"permit":signal,"native":~signal}}

    def test_source_grid_and_high_frequency_gradient(self):
        import torch
        hd,rgb,labels,inputs = self.fixture()
        rows = hd.targets(rgb,labels,inputs)
        row = rows["002"]
        self.assertEqual(row["B"].shape,(3,128,128))
        self.assertTrue(torch.equal(row["B"],rgb[:,60:188,144:272].float()/255))
        self.assertTrue(torch.all(row["A"]==0.5))
        x = torch.full_like(row["A"],.5,requires_grad=True)
        g = [torch.autograd.grad(hd.objective(x,row,k)[0],x)[0] for k in "AB"]
        self.assertEqual(int(g[0].count_nonzero()),0)
        self.assertGreater(int(g[1].count_nonzero()),0)
        self.assertEqual(int(g[1][:,~row["masks"]["valid"]].count_nonzero()),0)
        with self.assertRaises(ValueError):
            hd.objective(x.detach(),row,"B")
        with self.assertRaises(ValueError):
            hd.objective(x,row,"C")

    def test_no_proxy_resolution_clipping_or_duplicate_fit(self):
        hd,rgb,labels,inputs = self.fixture()
        with self.assertRaisesRegex(ValueError,"release pixels"):
            hd.targets(rgb[:,::4,::4],labels,inputs)
        with patch.dict(hd.WINDOWS,{"036":hd.WINDOWS["002"]}):
            with self.assertRaises(ValueError):
                hd.targets(rgb,labels,inputs)
        labels["002"][61,145] = True
        with self.assertRaisesRegex(ValueError,"visible crop"):
            hd.targets(rgb,labels,inputs)
