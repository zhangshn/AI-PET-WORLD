"""Sealed Stage0 development feedback and predictions only. No targets, weights or services."""
import hashlib
import json
from pathlib import Path
import unittest

from ai_painter.complete_world.native_stage1_train_source import (
    SOURCE_POLICIES, V10_RUN, V11_RUN, V13_RUN, _checked_review,
)

ROOT = Path(__file__).resolve().parents[3]
REPORTS = {
    V10_RUN: "e3488751bbb22c81f8f773fe8a483d070dc9088274e07038ff5e231d2e66f86c",
    V11_RUN: "4ae2058418d4614d290286e48f0f2276f9a186466e79a12691edf2cd1ac8d2c3",
    V13_RUN: "ab40bb1d98f141c18cf7237d1fa4b1395a3994f6ab533599edcb3f90caddb1d0",
}


def archived(run):
    policy = SOURCE_POLICIES[run]
    raw = (ROOT / policy["path"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != policy["sha256"]:
        raise ValueError("policy changed")
    spec = json.loads(raw)
    raw = (ROOT / spec["service"]["realRunRoot"] / "review/epoch-24.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != REPORTS[run]:
        raise ValueError("report changed")
    report = json.loads(raw)
    return ({"reason": report["status"], "reviewStatus": report["status"], "reviewSha256": REPORTS[run]},
            spec, report)


class FixedReviewFeedbackTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not all((ROOT / ".runtime/ai-painter/native-stage0-formal-training" / run /
                    "review/epoch-24.json").is_file() for run in REPORTS):
            raise unittest.SkipTest("local fixed development reports unavailable")

    def load_rejection(self, run):
        from ai_painter.complete_world.split_formal_training import load_formal_parent_checkpoint
        directory = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / run
        event = json.loads((directory / "events/terminal.json").read_bytes())
        self.assertEqual((event["runId"], event["status"]), (run, "training_completed_fixed_review_failed"))
        with self.assertRaisesRegex(ValueError, "native parent not loadable") as failure:
            load_formal_parent_checkpoint(root=ROOT, source_run_id=run, parent_terminal_binding=event["source"],
                                          stage_index=1, model=None, package_id=None, batch_run_id=None,
                                          max_checkpoint_bytes=1)
        evidence = failure.exception.parent_evidence
        self.assertEqual(evidence["terminal"], event["source"])
        self.assertEqual(evidence["terminalStatus"], event["status"])
        self.assertEqual(evidence["reviewSha256"], REPORTS[run])
        self.assertEqual(evidence["reviewStatus"], "stage0_quality_rejected")
        self.assertEqual(evidence["reviewFeedback"], _checked_review(*archived(run))["reviewFeedback"])
        return evidence

    def test_disagreeing_subject_records_are_not_prediction_proof(self):
        from unittest.mock import patch
        from ai_painter.complete_world.native_stage1_train_source import _NativeParent
        from ai_painter.complete_world.split_formal_training import load_formal_parent_checkpoint
        event = json.loads((ROOT / ".runtime/ai-painter/native-stage0-formal-training" /
                            V13_RUN / "events/terminal.json").read_bytes())
        original = _NativeParent.read
        for fault in ("roles", "role_digest", "projection", "archive", "subject", "wrong_segment"):
            def disagree(proof, name, *args):
                record = original(proof, name, *args)
                if name == "segments/48/result.json":
                    evidence = record["validation"]["responsibility"]["evidence"]
                    if fault == "roles":
                        evidence["roleOrder"].reverse()
                    if fault == "role_digest":
                        evidence["roleSha256"][evidence["roleOrder"][0]] = ""
                    if fault == "wrong_segment":
                        record["validation"]["auditProjection"]["path"] = "segments/47/auditor-input-1024.png"
                    if fault == "archive":
                        evidence["tensorArchive"]["sha256"] = "0"*64
                    if fault == "subject":
                        evidence["conditionPackSha256"] = "0"*64
                if name == "review/epoch-24.json" and fault == "projection":
                    record["absolute"]["projection"]["sha256"] = "0"*64
                if name == "review/epoch-24.json" and fault == "wrong_segment":
                    record["absolute"]["projection"]["path"] = "segments/47/auditor-input-1024.png"
                return record
            with self.subTest(fault=fault), patch.object(_NativeParent, "read", disagree), \
                    self.assertRaisesRegex(ValueError, "fixed_review_evidence_unavailable") as failure:
                load_formal_parent_checkpoint(root=ROOT, source_run_id=V13_RUN, parent_terminal_binding=event["source"],
                                              stage_index=1, model=None, package_id=None, batch_run_id=None,
                                              max_checkpoint_bytes=1)
            rejected = failure.exception.parent_evidence
            self.assertEqual((rejected["missingOrInvalid"], rejected["reviewStatus"]),
                             ("subject", "stage0_quality_rejected"))
            self.assertNotIn("verifiedPredictions", rejected)
            self.assertNotIn("reviewFeedback", rejected)

    def test_registered_terminal_passes_feedback_through_real_loader(self):
        for run in REPORTS:
            with self.subTest(run=run):
                evidence = self.load_rejection(run)
                self.assertEqual(evidence["reason"], "stage0_quality_rejected")
                self.assertEqual((evidence["predictionEvidence"], evidence["verifiedPredictions"]), ("verified", 8))
                self.assertEqual(evidence["sealedPairs"], 1152)
                self.assertEqual(evidence["finalReload"], "verified_records")

    def test_loader_preserves_report_feedback_when_prediction_unavailable(self):
        from unittest.mock import patch
        original = Path.open
        for mode, status in (("missing", "missing"), ("substitution", "invalid"), ("unstable", "changed")):
            reads = []
            def altered(path, *args, **kwargs):
                if path.name == "validation-05.png":
                    reads.append(path)
                    if mode == "missing":
                        raise FileNotFoundError(path)
                    if mode == "substitution" or len(reads) > 1:
                        path = path.with_name("validation-04.png")
                return original(path, *args, **kwargs)
            with self.subTest(mode=mode), patch.object(Path, "open", altered):
                evidence = self.load_rejection(V13_RUN)
                self.assertTrue(reads)
                self.assertEqual(evidence["reason"], "fixed_review_evidence_unavailable")
                self.assertEqual((evidence["missingOrInvalid"], evidence["predictionIndex"]), ("prediction", 5))
                self.assertEqual(evidence["predictionEvidence"], status)
                self.assertNotIn("verifiedPredictions", evidence)

    def test_original_rejections_and_distinct_scopes(self):
        for run, rgb_worse, footprint in ((V10_RUN, 7, False), (V11_RUN, 6, False), (V13_RUN, 5, True)):
            with self.subTest(run=run):
                receipt, spec, report = archived(run)
                result = _checked_review(receipt, spec, report)
                self.assertEqual(result["reason"], "stage0_quality_rejected")
                feedback = result["reviewFeedback"]
                self.assertEqual(feedback["issues"], report["issues"])
                eight, dry = feedback["fixedEight"], feedback["drySubject"]
                self.assertFalse(eight["meanRgbDoesNotRegress"])
                self.assertFalse(eight["worstObjectStrictlyImproves"])
                self.assertEqual(eight["worst"]["channelId"], "object_rock")
                self.assertIn("slot-199-", eight["worst"]["sampleId"])
                self.assertEqual(sum(row["rgbMaeDelta"] > 0 for row in eight["regressions"]), rgb_worse)
                self.assertEqual(dry["sampleId"], spec["review"]["subject"])
                self.assertNotEqual(dry["sampleId"], eight["worst"]["sampleId"])
                self.assertEqual(dry["positiveWaterAndShorelineCapability"], "unverified_not_passed")
                self.assertTrue(dry["waterAbsencePassed"] and dry["channels"]["terrain_path_ground"])
                self.assertTrue(all(row["localResponsePassed"] for row in dry["objects"].values()))
                self.assertIs(dry["objects"]["object_footprints"]["referenceMatched"], footprint)
                for role in ("object_tree", "object_rock", "object_vegetation"):
                    self.assertFalse(dry["objects"][role]["referenceMatched"])

    def test_reject_omissions_and_contradictions_even_when_overall_rejected(self):
        for key, mutate in (
            ("run", lambda r: r.update(runId=V10_RUN)),
            ("baseline", lambda r: r["baseline"]["source"].update(sha256="0"*64)),
            ("mean", lambda r: r["retention"].update(meanRgbDoesNotRegress=True)),
            ("worst", lambda r: r["retention"].update(worstObjectStrictlyImproves=True)),
            ("rank", lambda r: r["metrics"]["rank"].reverse()),
            ("report_issue", lambda r: r["issues"].pop()),
            ("single_issue", lambda r: r["absolute"]["decision"]["issueCodes"].pop()),
            ("subject", lambda r: r["absolute"].update(scopeId=r["rows"][1]["sampleId"])),
            ("object", lambda r: r["absolute"]["alignment"]["objectSemanticAudits"][1]["issues"].clear()),
            ("water", lambda r: r["absolute"]["alignment"]["channelAudits"][0].update(absenceExpected=False)),
            ("local", lambda r: r["absolute"]["alignment"]["objectSemanticAudits"][1].update(localResponsePassed=False)),
            ("missing_path", lambda r: r["absolute"]["alignment"]["channelAudits"].pop()),
            ("path", lambda r: r["absolute"]["alignment"]["channelAudits"][1].update(passed=False)),
            ("row", lambda r: r["rows"][0]["issues"].pop()),
            ("row_scope", lambda r: r["rows"][3].update(absoluteScope="frozen_preselected_dry_subject")),
            ("delta", lambda r: r["rows"][0]["byObject"]["object_tree"].update(difference=0)),
            ("quantized", lambda r: r["rows"][0].update(floatRgbMae=r["rows"][0]["pngRgbMae"])),
        ):
            with self.subTest(key=key):
                original, spec, report = archived(V13_RUN)
                mutate(report)
                refused = _checked_review(original, spec, report)
                self.assertEqual(refused["reason"], "fixed_review_evidence_unavailable")
                self.assertEqual(refused["missingOrInvalid"], "review_components")
                self.assertEqual(refused["reviewStatus"], "stage0_quality_rejected")
                self.assertNotIn("reviewFeedback", refused)

    def test_png_values_do_not_participate_in_float_comparison(self):
        receipt, spec, report = archived(V11_RUN)
        expected = _checked_review(receipt, spec, report)
        for row in report["rows"]:
            del row["pngRgbMae"]
        self.assertEqual(_checked_review(receipt, spec, report), expected)
