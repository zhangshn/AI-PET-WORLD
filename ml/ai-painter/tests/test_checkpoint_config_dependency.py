"""Configuration-only dependency tests; no networks, tensors or training."""
from copy import deepcopy
import builtins
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "ml/ai-painter/src"), str(ROOT / "ml/ai-painter/scripts")]

import torch
import painter_stage4_v21_full_train_exposure_probe as origin
import painter_stage4_appearance_regime_probe as appearance
from ai_painter.complete_world import detail_weight_checkpoint_codec as codec


class CheckpointConfigurationDependencyTests(unittest.TestCase):
    def test_original_alias_and_direct_owner_are_the_same_module(self):
        self.assertIs(appearance.core, origin)
        self.assertIs(appearance.core.TRAINING, origin.TRAINING)

    def test_configuration_keeps_exact_values_and_nested_copies(self):
        result = codec.frozen_training_config()
        self.assertEqual(result, origin.TRAINING)
        self.assertIsNot(result, origin.TRAINING)
        self.assertIsNot(result["optimizer"], origin.TRAINING["optimizer"])
        self.assertEqual(json.dumps(result, sort_keys=True, allow_nan=False),
                         json.dumps(origin.TRAINING, sort_keys=True, allow_nan=False))

    def test_read_does_not_import_the_appearance_execution_facade(self):
        original_import = builtins.__import__
        observed = []

        def guarded(name, *args, **kwargs):
            observed.append(name)
            if name == "painter_stage4_appearance_regime_probe":
                raise AssertionError("unnecessary appearance execution facade import")
            return original_import(name, *args, **kwargs)

        with patch.object(builtins, "__import__", guarded):
            self.assertEqual(codec.frozen_training_config(), origin.TRAINING)
        self.assertIn("painter_stage4_v21_full_train_exposure_probe", observed)

    def test_call_time_configuration_replacement_is_observed_without_caching(self):
        # In-memory isolation only: retain the predecessor's call-time semantics.
        replacement = {"optimizer": {"nested": [1, {"value": 2}]}, "marker": "private"}
        with patch.object(origin, "TRAINING", replacement):
            result = codec.frozen_training_config()
            self.assertEqual(result, replacement)
            result["optimizer"]["nested"][1]["value"] = 99
            self.assertEqual(replacement["optimizer"]["nested"][1]["value"], 2)
            self.assertEqual(codec.frozen_training_config(), replacement)

    def test_returned_mutation_cannot_change_later_reads(self):
        before = deepcopy(origin.TRAINING)
        first = codec.frozen_training_config()
        first["epochs"] = -1
        first["optimizer"].clear()
        self.assertEqual(origin.TRAINING, before)
        self.assertEqual(codec.frozen_training_config(), before)

    def test_original_import_failure_propagates(self):
        original_import = builtins.__import__
        failure = ImportError("private configuration provider unavailable")

        def guarded(name, *args, **kwargs):
            if name == "painter_stage4_v21_full_train_exposure_probe":
                raise failure
            return original_import(name, *args, **kwargs)

        with patch.object(builtins, "__import__", guarded):
            with self.assertRaises(ImportError) as caught:
                codec.frozen_training_config()
        self.assertIs(caught.exception, failure)

    def test_checkpoint_binding_validation_is_unchanged(self):
        config = codec.frozen_training_config()
        options = dict(run_id="private-config-test", dataset_identity={"version": "private"},
                       synthetic=True, training_config=config)
        value = codec._bindings(**options)
        self.assertEqual(value["trainingConfig"], config)
        for key, changed in [("run_id", ""), ("dataset_identity", {}),
                             ("synthetic", 1), ("training_config", {"epochs": 1})]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                codec._bindings(**{**options, key: changed})

    def test_configuration_reads_do_not_initialize_cuda(self):
        self.assertFalse(torch.cuda.is_initialized())
        codec.frozen_training_config()
        self.assertFalse(torch.cuda.is_initialized())


if __name__ == "__main__":
    unittest.main()
