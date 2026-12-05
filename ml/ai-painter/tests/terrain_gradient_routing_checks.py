"""CPU assertions shared by the probe and device terrain gradient routing tests."""

import torch


class TerrainGradientRoutingChecks:
    def setUp(self):
        super().setUp()
        self.addCleanup(torch.set_num_threads, torch.get_num_threads())
        torch.set_num_threads(2)

    def fixture(self):
        terrain = torch.full((1, 3, 192, 256), 0.4, requires_grad=True)
        residual = torch.full_like(terrain, 0.1, requires_grad=True)
        masks = {role: torch.zeros((1, 1, 192, 256), dtype=torch.bool) for role in self.roles}
        masks["object_tree"][..., 40:50, 60:70] = True
        prediction = torch.sigmoid(torch.logit(terrain.clamp(1e-5, 1 - 1e-5)) + residual)
        return prediction, {
            "terrainRgb": terrain,
            "objectResidualSum": residual,
            "visibleObjectSupportMasks": masks,
        }

    def test_forward_and_object_derivative_preserved_terrain_masked(self):
        prediction, evidence = self.fixture()
        routed, mask = self.route(prediction, evidence)
        self.assertTrue(torch.equal(prediction, routed))
        inputs = (evidence["terrainRgb"], evidence["objectResidualSum"])
        original_gradients = torch.autograd.grad(prediction.sum(), inputs, retain_graph=True)
        routed_gradients = torch.autograd.grad(routed.sum(), inputs)
        mask = mask.expand_as(prediction)
        self.assertEqual(int(routed_gradients[0][mask].count_nonzero()), 0)
        self.assertTrue(torch.equal(original_gradients[0][~mask], routed_gradients[0][~mask]))
        self.assertTrue(torch.equal(original_gradients[1], routed_gradients[1]))

    def test_cannot_reinterpret_other_renderer_or_invalid_mask(self):
        prediction, evidence = self.fixture()
        with self.assertRaisesRegex(ValueError, "composition"):
            self.route(prediction + 0.001, evidence)
        evidence["visibleObjectSupportMasks"]["object_tree"] = torch.full((1, 1, 192, 256), 0.5)
        with self.assertRaisesRegex(ValueError, "binary"):
            self.route(prediction, evidence)

    def test_empty_full_and_differentiable_support_refused(self):
        for value in (0.0, 1.0):
            prediction, evidence = self.fixture()
            evidence["visibleObjectSupportMasks"] = {role: torch.full((1, 1, 192, 256), value) for role in self.roles}
            with self.assertRaisesRegex(ValueError, "partial"):
                self.route(prediction, evidence)
        prediction, evidence = self.fixture()
        masks = evidence["visibleObjectSupportMasks"]
        masks["object_tree"] = masks["object_tree"].float().requires_grad_()
        with self.assertRaisesRegex(ValueError, "detached"):
            self.route(prediction, evidence)
