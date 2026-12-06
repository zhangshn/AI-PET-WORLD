import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { loadCurrentExecutionProjectionForCpu } from "./tests/helpers/current-execution-projection-cpu.mjs"
import {
  CURRENT_EXECUTION_REGISTRY_PATH,
  readCurrentExecutionRegistry,
} from "../src/server/ai-painter-current-execution-registry.mjs"

const projectRoot = process.cwd()
const projectionPath = "src/server/ai-console/ai-painter-current-execution-projection.ts"
const apiPath = "src/app/api/ai-console/observability/current-execution/route.ts"
const pageStatusPath = "src/app/ai-console/ai-console-current-execution-status.tsx"

const [projectionSource, apiSource, pageStatusSource] = await Promise.all([
  readText(projectionPath),
  readText(apiPath),
  readText(pageStatusPath),
])

assert.match(projectionSource, /readCurrentExecutionRegistry/u)
assert.match(projectionSource, /CURRENT_EXECUTION_REGISTRY_PATH/u)
assert.match(projectionSource, /currentProjectTask/u)
assert.match(projectionSource, /activeExecution/u)
assert.match(projectionSource, /latestTrainingTerminal/u)
assert.match(projectionSource, /selectedHistoricalRun/u)
assert.match(projectionSource, /machine_review_timeline_sha256_mismatch/u)
assert.match(projectionSource, /nextMachineAction: task\.nextMachineAction/u)
assert.match(projectionSource, /queueStatus: task\.queueStatus/u)
assert.doesNotMatch(projectionSource, /nextMachineAction:\s*null/u)
assert.doesNotMatch(projectionSource, /readdir|globSync|fast-glob|mtimeMs|birthtime/u)
assert.match(apiSource, /readAiPainterCurrentExecutionSnapshot/u)
assert.match(apiSource, /Cache-Control/u)
const currentStoreSource = await readText("src/app/ai-console/ai-console-current-execution-store.ts")
assert.match(pageStatusSource, /useAiConsoleCurrentExecution/u)
assert.match(currentStoreSource, /\/api\/ai-console\/observability\/current-execution/u)
assert.match(currentStoreSource, /currentExecutionRefreshMs = 1_000/u)
assert.match(currentStoreSource, /if \(inFlight\) return inFlight/u)
assert.match(currentStoreSource, /AbortController/u)
assert.match(currentStoreSource, /connection: "failed"/u)
assert.doesNotMatch(pageStatusSource, /setInterval|fetch\(/u)

if (process.argv.includes("--static-only")) {
  console.log(JSON.stringify({
    status: "passed",
    mode: "static_projection_contract",
    reason: "current runtime evidence is not part of the source checkout",
    dynamicEvidenceCoveredBy: "scripts/tests/test-ai-painter-current-execution-registry-atomic-advance.mjs",
  }, null, 2))
  process.exit(0)
}

const registryRead = await readCurrentExecutionRegistry(projectRoot)
assert.equal(registryRead.ok, true, registryRead.errorCode ?? "current registry must verify")
const registry = registryRead.registry
assert.ok(registry && typeof registry === "object")
assert.equal(registry.registryIdentity, "ai-painter-current-execution")
assert.ok(Number.isInteger(registry.registryRevision))
assert.equal(typeof registry.taskId, "string")
assert.equal(typeof registry.runId, "string")
assert.equal(typeof registry.lifecycleStage, "string")
assert.equal(typeof registry.executionState, "string")
if (Object.prototype.hasOwnProperty.call(registry, "taskGoal")) {
  assert.equal(typeof registry.taskGoal, "string")
  assert.ok(Number.isInteger(registry.priority))
  assert.equal(typeof registry.queueStatus, "string")
  assert.equal(typeof registry.nextMachineAction === "string" || registry.nextMachineAction === null, true)
  assert.equal(typeof registry.queuedAtUtc, "string")
}
assert.ok(Object.prototype.hasOwnProperty.call(registry, "activeExecution"))
assert.ok(Object.prototype.hasOwnProperty.call(registry, "latestTrainingTerminal"))
assert.ok(Object.prototype.hasOwnProperty.call(registry, "selectedHistoricalRun"))

const latest = registry.latestTrainingTerminal
assert.ok(latest && typeof latest === "object")
const timelineBinding = latest.evidence?.machineReviewTimeline
const terminalDetailReviewBinding = registryRead.currentTaskTerminal?.detailReview
const terminalReviewBinding = registryRead.currentTaskTerminal?.machineReview
const { readAiPainterCurrentExecutionSnapshot } = loadCurrentExecutionProjectionForCpu(projectRoot)
const snapshot = await readAiPainterCurrentExecutionSnapshot(projectRoot)
assert.equal(snapshot.ok, true, snapshot.reasonCode ?? "live projection must verify")
assert.equal(snapshot.registryRevision, registry.registryRevision, "registry changed during projection check")
assert.equal(snapshot.currentProjectTask?.taskId, registry.taskId)
assert.equal(snapshot.latestTrainingTerminal?.runId, latest.runId)
let machineReview
if (terminalDetailReviewBinding !== undefined) {
assert.ok(terminalDetailReviewBinding && typeof terminalDetailReviewBinding === "object", "malformed terminal detail review binding")
const reportBytes = await readProjectFile(terminalDetailReviewBinding.path)
assert.equal(sha256(reportBytes), terminalDetailReviewBinding.sha256)
const report = JSON.parse(reportBytes.toString("utf8"))
assert.equal(report.schemaVersion, "stage4-mvp-256-detail-sufficiency-review-v1")
assert.equal(report.runId, registry.runId)
assert.equal(report.reviews.length, report.candidateCount)
assert.equal(report.candidatePassCount + report.candidateFailCount, report.candidateCount)
assert.equal(snapshot.machineReview.availability, "available")
assert.equal(snapshot.machineReview.sourceSha256, terminalDetailReviewBinding.sha256)
machineReview = { availability: "available", passed: report.candidatePassCount,
  failed: report.candidateFailCount, target: report.candidateCount,
  evidenceSha256: terminalDetailReviewBinding.sha256 }
} else if (terminalReviewBinding !== undefined) {
assert.ok(terminalReviewBinding && typeof terminalReviewBinding === "object", "malformed terminal review binding")
const reportBytes = await readProjectFile(terminalReviewBinding.path)
assert.equal(sha256(reportBytes), terminalReviewBinding.sha256)
const report = JSON.parse(reportBytes.toString("utf8"))
assert.equal(report.runId, registry.runId)
assert.equal(report.reviews.length, report.candidateCount)
assert.equal(report.candidatePassCount + report.candidateFailCount, report.candidateCount)
assert.equal(snapshot.machineReview.availability, "available")
assert.equal(snapshot.machineReview.sourceSha256, terminalReviewBinding.sha256)
machineReview = { availability: "available", passed: report.candidatePassCount,
  failed: report.candidateFailCount, target: report.candidateCount,
  evidenceSha256: terminalReviewBinding.sha256 }
} else if (registryRead.currentTaskTerminal?.schemaVersion === "ai-painter-replay-retention-review-terminal-v1") {
  const binding = registryRead.currentTaskTerminal.report
  const bytes = await readProjectFile(binding.path)
  assert.equal(sha256(bytes), binding.sha256)
  const report = JSON.parse(bytes)
  assert.equal(report.schemaVersion, "ai-painter-replay-retention-review-result-v1")
  assert.equal(report.reviewId, registry.runId)
  assert.equal(report.sourceRunId, registryRead.currentTaskTerminal.sourceRunId)
  let passed = 0
  const ids = new Set()
  for (const {sampleId, split, binding: rowBinding} of report.rowBindings) {
    const rowBytes = await readProjectFile(rowBinding.path)
    assert.equal(sha256(rowBytes), rowBinding.sha256)
    const row = JSON.parse(rowBytes)
    assert.equal(row.reviewId, report.reviewId)
    assert.equal(row.sampleId, sampleId)
    assert.equal(row.split, split)
    assert.ok(!ids.has(sampleId))
    ids.add(sampleId)
    assert.equal(typeof row.absolute.candidatePassed, "boolean")
    if (row.absolute.candidatePassed) passed++
  }
  const projected = snapshot.machineReview
  assert.equal(projected.availability, "available")
  assert.equal(projected.sourceSha256, binding.sha256)
  assert.equal(projected.completedReviewCount, ids.size)
  assert.equal(projected.previewPassCount, passed)
  assert.equal(projected.previewFailCount, ids.size - passed)
  machineReview = {availability: "available", passed, failed: ids.size - passed, target: ids.size, evidenceSha256: binding.sha256}
} else if (timelineBinding !== undefined) {
assert.ok(timelineBinding && typeof timelineBinding === "object", "malformed timeline binding")
const timelineBytes = await readProjectFile(timelineBinding.path)
assert.equal(sha256(timelineBytes), timelineBinding.sha256)
const timeline = JSON.parse(timelineBytes.toString("utf8"))
assert.equal(timeline.runId, latest.runId)
assert.equal(timeline.reviews.length, timeline.completedReviewCount)
assert.equal(timeline.previewPassCount + timeline.previewFailCount, timeline.completedReviewCount)
assert.ok(timeline.completedReviewCount <= timeline.targetReviewCount)
assert.notEqual(sha256(Buffer.concat([timelineBytes, Buffer.from("\n", "utf8")])), timelineBinding.sha256)
assert.equal(snapshot.machineReview.availability, "available")
assert.equal(snapshot.machineReview.sourceSha256, timelineBinding.sha256)
machineReview = { availability: "available", passed: timeline.previewPassCount, failed: timeline.previewFailCount,
  target: timeline.targetReviewCount, evidenceSha256: timelineBinding.sha256 }
} else {
  // A train-only experiment need not have a formal machine-review timeline.
  // Validate the real projection's missing-data state, not a fabricated pass.
  assert.equal(snapshot.machineReview.availability, "unavailable")
  assert.ok(["machine_review_timeline_not_bound", "latest_training_evidence_not_structured"].includes(snapshot.machineReview.reasonCode))
  assert.equal(snapshot.machineReview.completedReviewCount, null)
  assert.equal(snapshot.machineReview.previewPassCount, null)
  assert.equal(snapshot.machineReview.previewFailCount, null)
  assert.deepEqual(snapshot.machineReview.reviews, [])
  machineReview = { availability: "unavailable", reasonCode: snapshot.machineReview.reasonCode, passed: null, failed: null, target: null }
}
await assert.rejects(() => readProjectFile("../outside-current-execution.json"))

console.log(JSON.stringify({
  status: "passed",
  sourcePath: CURRENT_EXECUTION_REGISTRY_PATH,
  registryRevision: registry.registryRevision,
  taskId: registry.taskId,
  runId: registry.runId,
  activeExecution: registry.activeExecution !== null,
  latestTrainingStatus: latest.status,
  machineReview,
}, null, 2))

async function readText(relativePath) {
  return readFile(path.join(projectRoot, ...relativePath.split("/")), "utf8")
}

async function readProjectFile(relativePath) {
  assert.equal(typeof relativePath, "string")
  const normalized = path.posix.normalize(relativePath.replaceAll("\\", "/"))
  assert.equal(path.posix.isAbsolute(normalized), false)
  assert.equal(normalized === ".." || normalized.startsWith("../"), false)
  const absoluteRoot = path.resolve(projectRoot)
  const absolutePath = path.resolve(absoluteRoot, ...normalized.split("/"))
  const relative = path.relative(absoluteRoot, absolutePath)
  assert.equal(relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative), false)
  return readFile(absolutePath)
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex")
}
