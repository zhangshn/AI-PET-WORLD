import unittest
from terrain_gradient_routing_checks import TerrainGradientRoutingChecks
from ai_painter.complete_world.object_support_terrain_gradient_device_v1 import support_routed_prediction, ROLES


class RoutingTests(TerrainGradientRoutingChecks, unittest.TestCase):
    roles = ROLES
    route = staticmethod(support_routed_prediction)


class ProfileTests(unittest.TestCase):
    def test_component_identity(self):
        import painter_stage4_decode1_entry_weight_training_profile_v1 as old
        import painter_stage4_support_terrain_gradient_training_profile_v1 as new
        self.assertIs(old._component_profile(None),old)
        self.assertIs(old._component_profile(new),new)
        with self.assertRaises(ValueError):old._component_profile(object())

if __name__=='__main__':unittest.main()
