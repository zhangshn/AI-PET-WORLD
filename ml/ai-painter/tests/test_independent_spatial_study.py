"""Lossless evidence, optimizer boundaries and inputs, CPU only."""
from pathlib import Path
import sys
import unittest
import numpy as np
import torch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import painter_independence_164 as study


class TestSpatialStudy(unittest.TestCase):
    def test_float_roundtrip_and_identity(self):
        rng=np.random.default_rng(10)
        x=rng.normal(size=(3,128,128)).astype("float32")
        x[0,0,0]=-0.0
        base={"terrain":x,"fit":x*.5,"ctl_remove002":x*.2,"held157":x*.4}
        child={k:v+.0000001 for k,v in base.items()}
        raw=study.encode(child,base)
        out=study.decode(raw,base)
        self.assertEqual({k:v.tobytes() for k,v in child.items()},{k:v.tobytes() for k,v in out.items()})
        with self.assertRaises(ValueError):
            study.decode(raw,child)
        with self.assertRaises(ValueError):
            study.decode(raw+b"x",base)
        child["fit"][1,0,0]=np.nan
        with self.assertRaises(ValueError):
            study.encode(child,base)

    def test_freeze_prevents_clock_decay_and_momentum(self):
        from types import SimpleNamespace
        g=torch.nn.ParameterList([torch.nn.Parameter(torch.ones(1)) for _ in range(109)])
        d=torch.nn.Linear(1,1)
        go=torch.optim.AdamW(g.parameters(),lr=.1,weight_decay=.03)
        do=torch.optim.AdamW(d.parameters(),lr=.1)
        for v in [*g,*d.parameters()]:
            v.grad=torch.ones_like(v)
        go.step()
        do.step()
        grad=study.w
        grad.np=np
        grad.torch=torch
        joint=SimpleNamespace(expected=grad.summary(np.ones(109,dtype=np.float32)),meta={})
        trial=SimpleNamespace(go=go,do=do,g=g,d=d)
        previous=study.signatures(trial)
        with study.intervention(trial,"F",joint):
            do.step()
            go.step()
        now=study.signatures(trial)
        for i in study.FIXED:
            self.assertEqual(previous["G"][i],now["G"][i])
        self.assertEqual(len(study.FIXED),83)
        self.assertEqual(len(study.ONLY),26)
        for i in study.ONLY:
            self.assertNotEqual(previous["G"][i]["weight"],now["G"][i]["weight"])
        now["G"][0]["step"]+=1
        with self.assertRaises(ValueError):
            study.verify_update(previous,now,"F")

    def test_preparation_is_completed_cpu_evidence(self):
        receipt=study.preparation_receipt()
        self.assertEqual(receipt,dict(prepared=True,checkedReload=True,status="research_inputs_verified",
                                      executionState="completed",cuda=False,forwards=15))

    def test_bad_shape(self):
        with self.assertRaises(ValueError):
            study.encode({"fit":np.zeros((2,2),np.float32)})

    def test_unknown_arm(self):
        trial=object()
        with self.assertRaises(ValueError):
            with study.intervention(trial,"A",None):
                self.fail("unregistered arm")

