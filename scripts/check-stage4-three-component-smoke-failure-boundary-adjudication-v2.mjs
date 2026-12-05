import { makeThreeComponentSmokeFailureFixture as fixture } from "./tests/helpers/three-component-smoke-failure-fixture.mjs"
import {readRetiredSource} from './lib/ai-painter-retired-source.mjs';
import { adjudicateThreeComponentSmokeFailure } from "./lib/ai-painter-stage4-three-component-smoke-failure-boundary-adjudication.mjs";

const runnerSource = readRetiredSource(process.cwd(), "scripts/run-stage4-three-component-smoke-failure-boundary-adjudication-v2.mjs").bytes.toString("utf8");
const positive = [
  ["complete_exact_chain_with_persistent_semantic_failure_selects_A", () => adjudicateThreeComponentSmokeFailure(fixture()).selectedCause === "A"],
  ["explicit_wiring_defect_selects_B", () => adjudicateThreeComponentSmokeFailure({ ...fixture(), directWiringDefectEvidence: true }).selectedCause === "B"],
  ["bound_final_erasure_comparison_selects_C", () => adjudicateThreeComponentSmokeFailure({ ...fixture(), finalErasureComparisonEvidence: true }).selectedCause === "C"],
  ["current_runner_uses_local_internal_package", () => runnerSource.includes("local_internal_package") && runnerSource.includes("ownerAuthorizationRequired, false")],
  ["current_runner_writes_no_owner_request", () => !runnerSource.includes("owner-decision-request.json") && !runnerSource.includes("owner-action-request.json")],
  ["current_runner_does_not_wait_for_owner", () => !runnerSource.includes("waiting_owner") && !runnerSource.includes("owner_project_level_route_decision")],
  ["current_runner_routes_to_local_capability_lifecycle", () => runnerSource.includes("local_ai_materialize_bounded_generation_or_model_family_change_candidate")],
];
const negative = [
  ["broken_predecessor_hash_cannot_select_A", () => { const value = fixture(); value.manifests[1].predecessorConsumption.outputIdentitySha256 = "wrong"; return adjudicateThreeComponentSmokeFailure(value).selectedCause !== "A"; }],
  ["missing_epoch_evidence_selects_D", () => { const value = fixture(); value.manifests[0].metrics.pop(); return adjudicateThreeComponentSmokeFailure(value).selectedCause === "D"; }],
  ["missing_review_node_rejected", () => { const value = fixture(); value.review.reviews.pop(); try { adjudicateThreeComponentSmokeFailure(value); return false; } catch { return true; } }],
  ["nonpersistent_semantic_failure_cannot_select_A", () => { const value = fixture(); value.review.reviews[4].issueCodes = []; return adjudicateThreeComponentSmokeFailure(value).selectedCause !== "A"; }],
  ["final_erasure_not_inferred_without_comparison", () => adjudicateThreeComponentSmokeFailure(fixture()).selectedCause !== "C"],
];
const evaluate = ([name, test]) => { try { return { name, passed: test() === true }; } catch (error) { return { name, passed: false, error: String(error?.message ?? error) }; } };
const positiveResults = positive.map(evaluate);
const negativeResults = negative.map(evaluate);
const report = {
  schemaVersion: "stage4-three-component-smoke-failure-boundary-cpu-report-v2",
  status: [...positiveResults, ...negativeResults].every((item) => item.passed) ? "passed" : "failed_closed",
  positiveResults, negativeResults,
  positivePassed: positiveResults.filter((item) => item.passed).length, positiveTotal: positiveResults.length,
  negativePassed: negativeResults.filter((item) => item.passed).length, negativeTotal: negativeResults.length,
  ownerAuthorizationRequired: false,
  ownerActionRequestGenerated: false,
  checkpointWeightsRead: false,
  gpuStarted: false,
  trainingStarted: false,
  recordedAtUtc: new Date().toISOString(),
};
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
process.exit(report.status === "passed" ? 0 : 1);
