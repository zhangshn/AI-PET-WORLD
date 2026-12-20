"""Behavior of read-only study interventions, independent of ledger state or CUDA."""
import sys
import unittest
from contextlib import nullcontext
from pathlib import Path
from unittest.mock import patch
import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"scripts"))
import painter_hd_joint_164 as runner
import painter_spatial_164 as spatial


class SpatialObserverTests(unittest.TestCase):
    def test_single_category_only(self):
        tree = dict(kind="tree", blocksMovement=True, footprint={"width":31}, objectId="002")
        original = [{"objectId":"001"}, tree]
        source = {"objectInstanceTable": original}
        rock = dict(tree, kind="rock")
        changes = {"object_tree":1,"object_rock":1}

        def check(item, diff):
            spatial.category([original[0], item], source, diff, [[],["002"],[],[]], [])
        check(rock, changes)
        for invalid in (tree, dict(rock, blocksMovement=False), dict(rock, footprint={"width":30})):
            with self.assertRaises(ValueError):
                check(invalid, changes)
        with self.assertRaises(ValueError):
            check(rock, dict(changes, collision=1))

    def test_transfer_uses_only_registered_observer_and_region(self):
        samples = {"target":None,"hold":{"image":torch.ones(3,192,256)}}
        def forward(x):
            self.assertIs(x, samples["hold"])
            out=np.ones((3,192,256))
            out[:,3:5,7:9]=0
            return out,None
        metrics={}
        saved=[]
        spatial.transfer({"observers":[dict(slot=166,sampleId="hold",roi256=[7,3,9,5])]},
                         samples,forward,metrics,lambda name, rgb:saved.append(name))
        self.assertEqual(saved,["held166"])
        self.assertEqual(metrics["held166ROI"],1)
        self.assertEqual(metrics["held166"],4/(192*256))
        self.assertTrue(torch.all(samples["hold"]["image"]==1))

    def test_empty_and_reindex_are_distinct(self):
        g=torch.nn.Linear(1,1)
        ref={"002":np.zeros((3,4,4))}
        def run(value):
            return spatial.compare_windows(g,{"controls":{"A":{"remove002":None,"renumber":value}}},
                "A", lambda _,v:(torch.full((3,4,4),v),), ref, lambda:None,None,lambda dev:nullcontext())
        result=run(0.)
        self.assertEqual(result["remove002"],{"status":"baseline_missing_instance"})
        self.assertEqual(result["renumber"]["peak"],0.)
        with self.assertRaises(ValueError):
            run(.1)
        with self.assertRaises(ValueError):
            run(float("nan"))

    def test_only_candidate_swaps_local_renderer(self):
        baseline=object()
        candidate=object()
        with patch.object(runner,"hd",spatial.hd,create=True), patch.object(runner,"spatial",spatial):
            scenes={"A":baseline,"B":candidate}
            self.assertEqual(runner.renderer(scenes,"A"),(spatial.hd.render,baseline))
            self.assertEqual(runner.renderer(scenes,"B"),(spatial.model.render,candidate))
        with patch.object(runner,"hd",spatial.hd,create=True), patch.object(runner,"spatial",None):
            self.assertEqual(runner.renderer(baseline,"B"),(spatial.hd.render,baseline))
