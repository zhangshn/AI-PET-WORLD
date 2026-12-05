import { makeThreeComponentSmokeFailureFixture as fixture } from "./tests/helpers/three-component-smoke-failure-fixture.mjs"
import fs from "node:fs"
import path from "node:path"
import { adjudicateThreeComponentSmokeFailure } from "./lib/ai-painter-stage4-three-component-smoke-failure-boundary-adjudication.mjs"

const positive = [
  ["complete_exact_chain_with_persistent_semantic_failure_selects_A", () => adjudicateThreeComponentSmokeFailure(fixture()).selectedCause === "A"],
  ["explicit_wiring_defect_selects_B", () => adjudicateThreeComponentSmokeFailure({ ...fixture(), directWiringDefectEvidence: true }).selectedCause === "B"],
  ["bound_final_erasure_comparison_selects_C", () => adjudicateThreeComponentSmokeFailure({ ...fixture(), finalErasureComparisonEvidence: true }).selectedCause === "C"],
  ["fixed_parent_namespace_is_created_before_fresh_run_directory", () => {
    const source = fs.readFileSync(path.resolve(process.cwd(), "scripts/run-stage4-three-component-smoke-failure-boundary-adjudication.mjs"), "utf8")
    const parentIndex = source.indexOf("fs.mkdirSync(path.dirname(output), { recursive: true })")
    return parentIndex >= 0 && parentIndex < source.indexOf("fs.mkdirSync(output, { recursive: false })")
  }],
]
const negative = [
  ["broken_predecessor_hash_cannot_select_A", () => { const value = fixture(); value.manifests[1].predecessorConsumption.outputIdentitySha256 = "wrong"; return adjudicateThreeComponentSmokeFailure(value).selectedCause !== "A" }],
  ["missing_epoch_evidence_selects_D", () => { const value = fixture(); value.manifests[0].metrics.pop(); return adjudicateThreeComponentSmokeFailure(value).selectedCause === "D" }],
  ["missing_review_node_rejected", () => { const value = fixture(); value.review.reviews.pop(); try { adjudicateThreeComponentSmokeFailure(value); return false } catch { return true } }],
  ["nonpersistent_semantic_failure_cannot_select_A", () => { const value = fixture(); value.review.reviews[4].issueCodes = []; return adjudicateThreeComponentSmokeFailure(value).selectedCause !== "A" }],
  ["final_erasure_not_inferred_without_comparison", () => adjudicateThreeComponentSmokeFailure(fixture()).selectedCause !== "C"],
]
const evaluate = ([name, test]) => { try { return { name, passed: test() === true } } catch (error) { return { name, passed: false, error: String(error?.message ?? error) } } }
const positiveResults = positive.map(evaluate); const negativeResults = negative.map(evaluate)
const report = {
  schemaVersion: "stage4-three-component-smoke-failure-boundary-cpu-report-v1",
  status: [...positiveResults, ...negativeResults].every((item) => item.passed) ? "passed" : "failed_closed",
  positiveResults, negativeResults,
  positivePassed: positiveResults.filter((item) => item.passed).length, positiveTotal: positiveResults.length,
  negativePassed: negativeResults.filter((item) => item.passed).length, negativeTotal: negativeResults.length,
  checkpointWeightsRead: false, gpuStarted: false, optimizerCreated: false, backwardExecuted: false, trainingStarted: false,
  recordedAtUtc: new Date().toISOString(),
}
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
process.exit(report.status === "passed" ? 0 : 1)
