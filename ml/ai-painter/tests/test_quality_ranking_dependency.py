"""CPU-only rank compatibility; no model construction or training."""
from copy import deepcopy
import os
from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "ml/ai-painter/src"), str(ROOT / "ml/ai-painter/scripts")]

import torch
import ecology_quality_ranking_v1 as ranking
import painter_stage4_v24_dry_single_world_checkpoint_worker as worker
from ai_painter.complete_world.native_rgb_structured_object_objective_cpu_v17 import OBJECT_CHANNELS

IDS = [f"validation-{index}" for index in range(8)]


def rows(epoch=24, correlation=0.2, mae=0.3):
    return [{"sampleId": name, "split": "validation", "epoch": epoch,
             "fullRgbMae": mae,
             "objectCorrelations": {key: correlation for key in OBJECT_CHANNELS}}
            for name in IDS]


def outcome(function, *args, **kwargs):
    try:
        return ("returned", function(*args, **kwargs))
    except Exception as error:
        return (type(error).__name__, str(error))


class RankingDependencyTests(unittest.TestCase):
    def test_ranking_loads_without_execution_worker(self):
        code = """
import builtins, sys
sys.path[:0] = ['ml/ai-painter/src', 'ml/ai-painter/scripts']
original = builtins.__import__
def guarded(name, *args, **kwargs):
    if name == 'painter_stage4_v24_dry_single_world_checkpoint_worker':
        raise AssertionError('ranking imported training executor')
    return original(name, *args, **kwargs)
builtins.__import__ = guarded
import ecology_quality_ranking_v1
import torch
assert not torch.cuda.is_initialized()
assert 'painter_stage4_v24_dry_single_world_checkpoint_worker' not in sys.modules
"""
        result = subprocess.run([sys.executable, "-B", "-c", code], cwd=ROOT,
                                capture_output=True, text=True, timeout=45,
                                env={**os.environ, "CUDA_VISIBLE_DEVICES": "-1"})
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_worker_reexports_shared_primitives_and_constants(self):
        self.assertIs(worker.require, ranking.require)
        self.assertIs(worker._finite_number, ranking._finite_number)
        self.assertIs(worker.ELIGIBLE_EPOCHS, ranking.ELIGIBLE_EPOCHS)
        self.assertEqual(ranking.ELIGIBLE_EPOCHS, (24, 36, 48))
        self.assertEqual(worker.VALIDATION_ROWS, ranking.VALIDATION_ROWS)
        self.assertEqual(ranking.VALIDATION_ROWS, 8)
        self.assertIs(ranking.OBJECT_CHANNELS, OBJECT_CHANNELS)

    def test_valid_ranks_match_worker_formula(self):
        for epoch in (24, 36, 48):
            for correlation in (-1, -0.5, 0, 0.5, 1):
                for mae in (0, 0.1, 1):
                    with self.subTest(epoch=epoch, correlation=correlation, mae=mae):
                        data = rows(epoch, correlation, mae)
                        self.assertEqual(ranking.rank_validation_epoch(data, IDS, epoch=epoch),
                                         worker.rank_validation_epoch(data, IDS, epoch=epoch))

    def test_invalid_observations_match_exception_type_and_message(self):
        candidates = [None, [], rows()[:-1], list(reversed(rows()))]
        changes = [("sampleId", "wrong"), ("split", "train"), ("epoch", True),
                   ("fullRgbMae", True), ("fullRgbMae", float("nan")),
                   ("fullRgbMae", float("inf")), ("fullRgbMae", -0.1),
                   ("fullRgbMae", 1.1), ("objectCorrelations", {})]
        for key, value in changes:
            data = rows()
            data[0][key] = value
            candidates.append(data)
        for value in (True, float("nan"), float("inf"), -1.1, 1.1, "0.5"):
            data = rows()
            data[0]["objectCorrelations"][OBJECT_CHANNELS[0]] = value
            candidates.append(data)
        for data in candidates:
            with self.subTest(data=data):
                expected = outcome(worker.rank_validation_epoch, data, IDS, epoch=24)
                self.assertNotEqual(expected[0], "returned")
                self.assertEqual(outcome(ranking.rank_validation_epoch, data, IDS, epoch=24), expected)

    def test_coverage_requires_each_class_but_allows_missing_instances(self):
        data = rows()
        data[0]["objectCorrelations"] = dict.fromkeys(OBJECT_CHANNELS)
        self.assertEqual(ranking.rank_validation_epoch(data, IDS, epoch=24),
                         worker.rank_validation_epoch(data, IDS, epoch=24))
        for row in data:
            row["objectCorrelations"][OBJECT_CHANNELS[0]] = None
        self.assertEqual(outcome(ranking.rank_validation_epoch, data, IDS, epoch=24),
                         outcome(worker.rank_validation_epoch, data, IDS, epoch=24))
        self.assertRaises(ValueError, ranking.rank_validation_epoch, data, IDS, epoch=24)

    def test_identity_and_epoch_rejections_match(self):
        for ids in (None, "12345678", IDS[:-1], [IDS[0]] * 8, IDS[:-1] + [""]):
            self.assertEqual(outcome(ranking.rank_validation_epoch, rows(), ids, epoch=24),
                             outcome(worker.rank_validation_epoch, rows(), ids, epoch=24))
        for epoch in (0, 12, 25, True, "24"):
            self.assertEqual(outcome(ranking.rank_validation_epoch, rows(), IDS, epoch=epoch),
                             outcome(worker.rank_validation_epoch, rows(), IDS, epoch=epoch))

    def test_explicit_schedule_remains_supported(self):
        early = ranking.rank_validation_epoch(rows(12), IDS, epoch=12, eligible_epochs=(12, 24))
        later = ranking.rank_validation_epoch(rows(24, 0.5), IDS, epoch=24, eligible_epochs=(12, 24))
        self.assertTrue(ranking.prefer_checkpoint(later, early, eligible_epochs=(12, 24)))
        self.assertRaises(ValueError, ranking.rank_validation_epoch, rows(12), IDS, epoch=12)

    def test_preference_ties_improvements_and_invalid_order_match(self):
        ranks = [worker.rank_validation_epoch(rows(epoch, corr, mae), IDS, epoch=epoch)
                 for epoch in (24, 36, 48) for corr, mae in ((0.2, 0.3), (0.4, 0.3), (0.2, 0.1))]
        for candidate in ranks:
            for incumbent in [None, *ranks]:
                self.assertEqual(outcome(ranking.prefer_checkpoint, candidate, incumbent),
                                 outcome(worker.prefer_checkpoint, candidate, incumbent))

    def test_forged_rank_rejections_match(self):
        original = worker.rank_validation_epoch(rows(), IDS, epoch=24)
        for key, value in (("qualificationGranted", True), ("checkpointPromotionEligible", True),
                           ("rank", [1, 0, -24]), ("applicableImageCounts", {}),
                           ("epoch", 25), ("meanValidationRgbMae", True),
                           ("worstApplicableObjectCorrelation", float("nan"))):
            data = {**original, key: value}
            expected = outcome(worker.prefer_checkpoint, data, None)
            self.assertNotEqual(expected[0], "returned")
            self.assertEqual(outcome(ranking.prefer_checkpoint, data, None), expected)

    def test_number_and_require_semantics(self):
        for value, expected in ((0, True), (1.5, True), (True, False), (None, False),
                                (float("nan"), False), (float("inf"), False), ("1", False)):
            self.assertIs(ranking._finite_number(value), expected)
        self.assertIsNone(ranking.require(1, "ignored"))
        self.assertEqual(outcome(ranking.require, 0, "original failure"), ("ValueError", "original failure"))

    def test_invalid_numeric_types_never_qualify_a_checkpoint_rank(self):
        for api in (ranking, worker):
            with self.subTest(api=api.__name__):
                with self.assertRaisesRegex(ValueError, "ineligible checkpoint-selection epoch"):
                    api.rank_validation_epoch(rows(), IDS, epoch=24.0)
                with self.assertRaisesRegex(ValueError, "invalid validation RGB MAE"):
                    api.rank_validation_epoch(rows(mae=10**500), IDS, epoch=24)
                original = api.rank_validation_epoch(rows(correlation=1, mae=0), IDS, epoch=24)
                for index, value in ((0, True), (1, False)):
                    candidate = deepcopy(original)
                    candidate["rank"][index] = value
                    with self.assertRaisesRegex(ValueError, "checkpoint rank fields disagree"):
                        api.prefer_checkpoint(candidate, None)

    def test_worker_global_schedule_lookup_preserved(self):
        with patch.object(worker, "ELIGIBLE_EPOCHS", (12,)):
            self.assertEqual(worker.rank_validation_epoch(rows(12), IDS, epoch=12)["epoch"], 12)
            self.assertRaises(ValueError, worker.rank_validation_epoch, rows(), IDS, epoch=24)
        self.assertEqual(ranking.ELIGIBLE_EPOCHS, (24, 36, 48))

    def test_ranking_does_not_mutate_inputs_or_initialize_cuda(self):
        data = rows()
        before = deepcopy(data)
        ranking.rank_validation_epoch(data, IDS, epoch=24)
        self.assertEqual(data, before)
        self.assertFalse(torch.cuda.is_initialized())


if __name__ == "__main__":
    unittest.main()
