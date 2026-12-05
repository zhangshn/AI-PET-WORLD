import ast
from pathlib import Path
import unittest
from unittest.mock import patch

from ai_painter.training.dataset import MASK_NAMES
from ai_painter.training.torch_runtime import describe_torch_runtime


ROOT = Path(__file__).resolve().parents[1]


class TrainingContractTests(unittest.TestCase):
    def test_condition_channel_order_is_fixed(self):
        self.assertEqual(MASK_NAMES, ("grass", "water", "road", "tree", "rock", "shelter", "walkable", "depth"))

    def test_training_sources_parse_without_torch_installed(self):
        for path in (ROOT / "src/ai_painter/training").glob("*.py"):
            ast.parse(path.read_text(encoding="utf-8"), filename=str(path))

    def test_runtime_check_reports_missing_dependency_cleanly(self):
        with patch.dict("sys.modules", {"torch": None}):
            runtime = describe_torch_runtime()
        self.assertFalse(runtime["ready"])
        self.assertIsNone(runtime["device"])
        self.assertIn("PyTorch is not installed", runtime["reason"])


if __name__ == "__main__":
    unittest.main()
