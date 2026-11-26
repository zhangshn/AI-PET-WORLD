import { currentProcessStartIdentity } from "./current-process-start-identity.mjs"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { CURRENT_EXECUTION_REGISTRY_ROOT, initializeCurrentExecutionRegistry } from "../../../src/server/ai-painter-current-execution-registry.mjs"

const TEST_PROCESS_IDENTITY = "registry-atomic-test-process-start"
const TEST_ACTIVE_PROCESS_START_IDENTITY = currentProcessStartIdentity()
const REGISTRY_DEPENDENCY_SCHEMA =
  "ai-painter-current-execution-registry-dependency-manifest-v1"

async function withFixture(callback) {
  const root = await mkdtemp(path.join(os.tmpdir(), "ai-painter-registry-atomic-"))
  try {
    const fixture = await initializeFixture(root)
    await callback({ root, ...fixture })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

async function initializeFixture(root) {
  const planningRoot = ".runtime/fixture/current-plan"
  const formalRoot = ".runtime/fixture/current-formal"
  const candidatePath = `${planningRoot}/bounded-candidate.json`
  const taskTerminalPath = `${planningRoot}/phase-terminal.json`
  const taskCapsulePath = `${planningRoot}/local-task-capsule.json`
  const latestTrainingTerminalPath = `${formalRoot}/phase-terminal.json`
  const recordedAtUtc = "2026-08-29T01:00:00.000Z"

  await writeJson(root, candidatePath, {
    schemaVersion: "stage4-post-decode-bounded-candidate-v1",
    status: "cpu_inactive_candidate_planned_not_implemented",
    selectedCandidate: { candidateKind: "fixture_candidate" },
    recordedAtUtc,
  })
  const candidateSha256 = await sha256File(root, candidatePath)
  await writeJson(root, taskTerminalPath, {
    schemaVersion: "stage4-post-decode-failure-bounded-planning-terminal-v1",
    executionState: "completed",
    status: "bounded_candidate_planning_completed",
    planningRunId: "fixture-current-plan",
    nextAction: "fixture_initial_task",
    candidate: { path: candidatePath, sha256: candidateSha256 },
    fixedTotalProgress: { completedStages: 3, totalStages: 5, percent: 60 },
    recordedAtUtc,
  })
  await writeJson(root, taskCapsulePath, {
    schemaVersion: "ai-painter-local-task-capsule-v2",
    latestTerminal: {
      path: taskTerminalPath,
      sha256: await sha256File(root, taskTerminalPath),
    },
    recordedAtUtc,
  })
  await writeJson(root, latestTrainingTerminalPath, {
    schemaVersion: "stage4-post-decode-object-rgb-stage0-terminal-v1",
    executionState: "completed",
    status: "post_decode_object_rgb_stage0_real_visual_failure",
    runId: "fixture-current-formal",
    recordedAtUtc,
  })
  await writeJson(root, `${formalRoot}/execution-state.json`, {
    status: "completed",
    phase: "machine_review_completed",
    updatedAtUtc: recordedAtUtc,
  })
  await writeJson(root, `${formalRoot}/machine-review.json`, {
    previewCount: 6,
    previewPassCount: 2,
    previewFailCount: 4,
    recordedAtUtc,
  })
  await writeJson(root, `${formalRoot}/training-output/progress.json`, {
    phase: "training_completed",
    epoch: 40,
    epochTarget: 40,
    updatedAtUtc: recordedAtUtc,
  })

  const initial = await initializeCurrentExecutionRegistry({
    projectRoot: root,
    currentTaskCapsulePath: taskCapsulePath,
    currentTaskTerminalPath: taskTerminalPath,
    currentCandidatePath: candidatePath,
    latestTrainingTerminalPath,
    archivedEvidenceNamespaces: [".runtime/fixture/archive"],
  })
  assert.equal(initial.ok, true)

  const evidencePath = ".runtime/fixture/next/evidence.json"
  const terminalEvidencePath = ".runtime/fixture/next/phase-terminal.json"
  const nextTaskCapsulePath = ".runtime/fixture/next/local-task-capsule.json"
  await writeJson(root, evidencePath, {
    schemaVersion: "fixture-evidence-v1",
    status: "verified",
    recordedAtUtc,
  })
  const evidenceSha256 = await sha256File(root, evidencePath)
  await writeJson(root, terminalEvidencePath, {
    schemaVersion: "fixture-terminal-v1",
    executionState: "completed",
    status: "fixture_next_task_completed",
    recordedAtUtc,
  })
  await writeJson(root, nextTaskCapsulePath, {
    schemaVersion: "ai-painter-local-task-capsule-v1",
    integrity: { status: "verified" },
    evidence: [
      {
        kind: "fixture_evidence",
        path: evidencePath,
        sha256: evidenceSha256,
        sha256Verified: true,
      },
    ],
    recordedAtUtc,
  })
  return {
    advance: {
      projectRoot: root,
      capabilityVersion: "fixture-capability-v2",
      packageId: "fixture-package-v2",
      taskId: "fixture-next-task",
      taskKind: "cpu_readonly_fixture",
      runId: "fixture-next-run",
      lifecycleStage: "qualification",
      executionState: "package_materialized",
      activity: "ready",
      taskCapsulePath: nextTaskCapsulePath,
      terminalEvidencePath,
      expectedPreviousRegistryRevision: initial.registry.registryRevision,
      expectedPreviousRegistrySha256: initial.registrySha256,
    },
  }
}

async function createExternalDependencies(root, { outerState }) {
  const base = ".runtime/fixture/dependencies"
  const operationId = "fixture-registry-dependency-operation-1"
  const outerJournalPath = `${base}/outer-journal.json`
  const receiptPath = `${base}/receipt.json`
  const planPath = `${base}/plan.json`
  const ledgerPath = `${base}/events.jsonl`
  const latestPath = `${base}/latest.json`
  const catalogDatabasePath = `${base}/catalog.sqlite`
  const event = {
    id: "fixture-program-event-1",
    type: "fixture_registry_dependency_completed",
    recordedAtUtc: "2026-08-29T01:02:03.000Z",
  }
  await writeJson(root, outerJournalPath, {
    schemaVersion: "fixture-outer-journal-v1",
    operationId,
    state: outerState,
  })
  await writeJson(root, receiptPath, {
    schemaVersion: "fixture-receipt-v1",
    status: "committed",
  })
  await writeJson(root, planPath, {
    schemaVersion: "fixture-plan-v1",
    status: "updated",
  })
  await writeText(root, ledgerPath, `${JSON.stringify(event)}\n`)
  await writeJson(root, latestPath, { events: [event] })

  const receiptSha256 = await sha256File(root, receiptPath)
  const planSha256 = await sha256File(root, planPath)
  const outerJournalSha256 = await sha256File(root, outerJournalPath)
  const catalogPath = absolute(root, catalogDatabasePath)
  await mkdir(path.dirname(catalogPath), { recursive: true })
  const catalog = new DatabaseSync(catalogPath)
  try {
    catalog.exec(`
      CREATE TABLE program_events (event_id TEXT PRIMARY KEY, event_json TEXT NOT NULL);
      CREATE TABLE artifacts (logical_path TEXT PRIMARY KEY, sha256 TEXT NOT NULL);
    `)
    catalog.prepare("INSERT INTO program_events (event_id, event_json) VALUES (?, ?)")
      .run(event.id, JSON.stringify(event))
    catalog.prepare("INSERT INTO artifacts (logical_path, sha256) VALUES (?, ?)")
      .run(receiptPath, receiptSha256)
    catalog.prepare("INSERT INTO artifacts (logical_path, sha256) VALUES (?, ?)")
      .run(planPath, planSha256)
  } finally {
    catalog.close()
  }
  return {
    event,
    manifest: {
      schemaVersion: REGISTRY_DEPENDENCY_SCHEMA,
      mode: "external",
      outerJournal: {
        path: outerJournalPath,
        sha256: outerJournalSha256,
        requiredState: "event_committed",
        operationId,
      },
      bindings: [
        { role: "receipt", path: receiptPath, sha256: receiptSha256 },
        { role: "plan", path: planPath, sha256: planSha256 },
      ],
      programEvent: {
        event,
        eventId: event.id,
        ledgerPath,
        latestPath,
        catalogDatabasePath,
      },
      catalogArtifacts: [
        { logicalPath: receiptPath, sha256: receiptSha256 },
        { logicalPath: planPath, sha256: planSha256 },
      ],
    },
  }
}

async function createActiveExecution(root, {
  capabilityVersion,
  packageId,
  runId,
  executionState,
}) {
  const activeRoot = `.runtime/fixture/active/${runId}`
  const programPath = `${activeRoot}/programs/runner.mjs`
  const lockPath = `${activeRoot}/execution.lock.json`
  const heartbeatPath = `${activeRoot}/heartbeat.json`
  const processId = process.pid
  const processStartIdentity = TEST_ACTIVE_PROCESS_START_IDENTITY
  const ttlSeconds = 60
  await writeText(root, programPath, "export const fixtureRunner = true\n")
  await writeJson(root, lockPath, {
    schemaVersion: "ai-painter-current-active-execution-lock-v1",
    capabilityVersion,
    packageId,
    runId,
    processId,
    processStartIdentity,
  })
  await writeJson(root, heartbeatPath, {
    schemaVersion: "ai-painter-current-active-execution-heartbeat-v1",
    capabilityVersion,
    packageId,
    runId,
    executionState,
    processId,
    processStartIdentity,
    heartbeatAtUtc: new Date().toISOString(),
    ttlSeconds,
  })
  return {
    schemaVersion: "ai-painter-current-active-execution-v1",
    capabilityVersion,
    packageId,
    runId,
    executionState,
    processId,
    processStartIdentity,
    programLineage: {
      runner: { path: programPath, sha256: await sha256File(root, programPath) },
    },
    lock: { path: lockPath, sha256: await sha256File(root, lockPath) },
    heartbeat: { path: heartbeatPath, ttlSeconds },
  }
}

async function expireActiveHeartbeat(root, activeExecution) {
  const heartbeat = await readJson(root, activeExecution.heartbeat.path)
  heartbeat.heartbeatAtUtc = new Date(
    Date.now() - (activeExecution.heartbeat.ttlSeconds + 1) * 1000,
  ).toISOString()
  await writeJson(root, activeExecution.heartbeat.path, heartbeat)
}

async function createExpiredActiveRecoveryEvidence(root, registry) {
  const recoveryRoot = `.runtime/fixture/recovery/${registry.runId}`
  const reportPath = `${recoveryRoot}/recovery-report.json`
  const terminalPath = `${recoveryRoot}/phase-terminal.json`
  const capsulePath = `${recoveryRoot}/local-task-capsule.json`
  await writeJson(root, reportPath, {
    schemaVersion: "fixture-expired-active-recovery-report-v1",
    status: "expired_dead_execution_verified_failed_closed",
    capabilityVersion: registry.capabilityVersion,
    packageId: registry.packageId,
    runId: registry.runId,
    gpuReplayStarted: false,
    recordedAtUtc: new Date().toISOString(),
  })
  const reportSha256 = await sha256File(root, reportPath)
  await writeJson(root, terminalPath, {
    schemaVersion: "fixture-expired-active-recovery-terminal-v1",
    executionState: "failed_closed",
    status: "expired_active_execution_recovery_failed_closed",
    capabilityVersion: registry.capabilityVersion,
    packageId: registry.packageId,
    runId: registry.runId,
    recoveryReport: { path: reportPath, sha256: reportSha256 },
    gpuReplayStarted: false,
    recordedAtUtc: new Date().toISOString(),
  })
  await writeJson(root, capsulePath, {
    schemaVersion: "ai-painter-local-task-capsule-v1",
    integrity: { status: "verified" },
    evidence: [{
      kind: "expired_active_recovery_report",
      path: reportPath,
      sha256: reportSha256,
      sha256Verified: true,
    }],
    recordedAtUtc: new Date().toISOString(),
  })
  return { reportPath, terminalPath, capsulePath }
}

function baseExpiredRecoveryOptions(root, active, recovery, testHooks) {
  return {
    projectRoot: root,
    capabilityVersion: active.registry.capabilityVersion,
    packageId: active.registry.packageId,
    runId: active.registry.runId,
    taskCapsulePath: recovery.capsulePath,
    terminalEvidencePath: recovery.terminalPath,
    expectedPreviousRegistryRevision: active.registry.registryRevision,
    expectedPreviousRegistrySha256: active.registrySha256,
    _testHooks: testHooks,
  }
}

function recoveryHooks(processStatus, failAt = null) {
  return {
    ...hooks({ failAt }),
    probeActiveExecutionProcess: () => processStatus === "active"
      ? { status: "active", identity: TEST_ACTIVE_PROCESS_START_IDENTITY }
      : { status: processStatus },
  }
}

function hooks({ probe = null, failAt = null, observe = null } = {}) {
  return {
    currentProcessIdentity: TEST_PROCESS_IDENTITY,
    ...(probe === null
      ? {}
      : { probeClaimProcess: () => ({ status: probe }) }),
    ...(failAt === null
      ? {}
      : {
          onTransactionPoint(point, detail) {
            if (typeof observe === "function") observe(point, detail)
            if (point === failAt) throw new Error(`injected_${point}`)
          },
        }),
    ...(failAt === null && typeof observe === "function"
      ? { onTransactionPoint: observe }
      : {}),
  }
}

function sqliteTransactionStatus(root, transactionId) {
  const database = new DatabaseSync(
    absolute(root, `${CURRENT_EXECUTION_REGISTRY_ROOT}/registry.sqlite`),
    { readOnly: true },
  )
  try {
    return database
      .prepare("SELECT status FROM registry_transactions WHERE transaction_id = ?")
      .get(transactionId)?.status
  } finally {
    database.close()
  }
}

async function registryEvents(root) {
  const source = (await readFileAt(root, eventsPath())).toString("utf8")
  assert.equal(source.endsWith("\n"), true)
  return source
    .split(/\r?\n/u)
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line))
}

function writerClaimPath() {
  return `${CURRENT_EXECUTION_REGISTRY_ROOT}/writer.claim.json`
}

function eventsPath() {
  return `${CURRENT_EXECUTION_REGISTRY_ROOT}/events.jsonl`
}

function transactionRootFor(transactionId) {
  return `${CURRENT_EXECUTION_REGISTRY_ROOT}/transactions/${transactionId}`
}

async function writeJson(root, relativePath, value) {
  await writeText(root, relativePath, `${JSON.stringify(value, null, 2)}\n`)
}

async function writeText(root, relativePath, value) {
  const target = absolute(root, relativePath)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, value, "utf8")
}

async function appendFileAt(root, relativePath, value) {
  await appendFile(absolute(root, relativePath), value)
}

async function readJson(root, relativePath) {
  return JSON.parse((await readFileAt(root, relativePath)).toString("utf8"))
}

async function readFileAt(root, relativePath) {
  return readFile(absolute(root, relativePath))
}

async function sha256File(root, relativePath) {
  return createHash("sha256").update(await readFileAt(root, relativePath)).digest("hex")
}

async function exists(root, relativePath) {
  return readFileAt(root, relativePath).then(() => true, (error) => {
    if (error?.code === "ENOENT") return false
    throw error
  })
}

function absolute(root, relativePath) {
  return path.join(root, ...relativePath.split("/"))
}

export {
  TEST_ACTIVE_PROCESS_START_IDENTITY,
  withFixture,
  createExternalDependencies,
  createActiveExecution,
  expireActiveHeartbeat,
  createExpiredActiveRecoveryEvidence,
  baseExpiredRecoveryOptions,
  recoveryHooks,
  hooks,
  sqliteTransactionStatus,
  registryEvents,
  writerClaimPath,
  eventsPath,
  transactionRootFor,
  writeJson,
  writeText,
  appendFileAt,
  readJson,
  readFileAt,
  sha256File,
  exists,
  absolute,
}
