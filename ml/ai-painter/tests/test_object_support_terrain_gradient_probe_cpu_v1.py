import unittest
from terrain_gradient_routing_checks import TerrainGradientRoutingChecks
from ai_painter.complete_world.object_support_terrain_gradient_probe_cpu_v1 import support_routed_prediction, ROLES


class RoutingTests(TerrainGradientRoutingChecks, unittest.TestCase):
    roles = ROLES
    route = staticmethod(support_routed_prediction)


if __name__=='__main__':unittest.main()
