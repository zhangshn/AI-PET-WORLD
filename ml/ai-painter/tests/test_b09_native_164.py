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

