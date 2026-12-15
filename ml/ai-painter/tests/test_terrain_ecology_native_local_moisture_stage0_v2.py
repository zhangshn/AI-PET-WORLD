"""CPU-only contract checks for the unpublished local-moisture candidate."""
import unittest
from unittest.mock import patch

import torch

from ai_painter.complete_world import terrain_ecology_native_local_moisture_input_v3 as checked

from ai_painter.complete_world import terrain_ecology_native_local_moisture_stage0_v2 as local
from ai_painter.complete_world import terrain_ecology_native_recomputed_stage_v1 as sealed
from ai_painter.complete_world.native_stage_geometry_v1 import NativeStageGeometry


class LocalMoistureStage0Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        torch.set_num_threads(2)
        cls.model = local.build_fresh_terrain_ecology_native_recomputed_stage(
            geometry=NativeStageGeometry(0)).eval()

    def test_foreign_state_untrained_parent_and_larger_stage_are_refused(self):
        model = sealed.build_fresh_terrain_ecology_native_recomputed_stage(geometry=NativeStageGeometry(0))
        with self.assertRaises(ValueError):
            self.model.load_state_dict(model.state_dict())
        with self.assertRaises(ValueError):
            model.load_state_dict(self.model.state_dict())
        with self.assertRaisesRegex(ValueError, "formal229"):
            checked.build_from_formal229_generator(model)
        with self.assertRaisesRegex(ValueError, "Stage0"):
            local.build_fresh_terrain_ecology_native_recomputed_stage(geometry=NativeStageGeometry(1))

    def test_candidate_refuses_invalid_raw_proximity_before_any_graph_call(self):
        with patch.object(local, "build_from_formal229_generator", return_value=self.model):
            subject = checked.build_from_formal229_generator(None)
        conditions = torch.zeros(1, 23, 192, 256)
        index = self.model.condition_channel_order.index("moisture_proximity")
        with patch.object(self.model, "forward", side_effect=AssertionError("graph entered")):
            for value in [float("nan"), float("inf"), float("-inf"), -0.01, 1.01]:
                with self.subTest(value=value):
                    conditions[:, index, 0, 0] = value
                    with self.assertRaisesRegex(ValueError, "finite and in"):
                        subject(conditions, [], appearance_regime=None, ecology_regime=None)
            with self.assertRaisesRegex(ValueError, "CPU Stage0 FP32"):
                subject(conditions.double(), [], appearance_regime=None, ecology_regime=None)

    def test_moisture_reaches_rgb_and_trained_column_within_decoder_support(self):
        model = self.model
        with patch.object(local, "build_from_formal229_generator", return_value=model):
            subject = checked.build_from_formal229_generator(None)
        order = model.condition_channel_order
        base = torch.zeros(1, len(order), 192, 256)
        base[:, order.index("terrain_grass")] = 1
        base[:, order.index("coordinate_x")] = torch.linspace(0, 1, 256)
        base[:, order.index("coordinate_y")] = torch.linspace(0, 1, 192)[:, None]
        modified = base.clone()
        channel = order.index("moisture_proximity")
        modified[:, channel, 32, 50] = 1
        modified.requires_grad_()
        regime = dict(appearance_regime=torch.tensor([1., 0., 0., 0.]),
                      ecology_regime=torch.tensor([1., 0., 0., 0., 0., 0., 0.]))
        with torch.no_grad():
            original = subject(base, [], **regime)
        changed = subject(modified, [], **regime)
        delta = (changed - original).abs().amax(dim=1)[0]
        self.assertGreater(float(delta.detach().max()), 1e-8)
        outside = torch.ones_like(delta, dtype=torch.bool)
        outside[28:37, 46:55] = False
        self.assertFalse(bool(delta[outside].any()))
        terrain = model.get_submodule(local.TERRAIN_PATH)
        weight = terrain.base_stem.layers[0].weight
        input_grad, weight_grad = torch.autograd.grad(changed.mean(), (modified, weight))
        self.assertTrue(bool(input_grad[:, channel].isfinite().all()))
        self.assertTrue(bool(input_grad[:, channel].count_nonzero()))
        self.assertTrue(bool(weight_grad[:, terrain.base_indices.index(channel)].count_nonzero()))
        self.assertFalse(torch.cuda.is_initialized())

