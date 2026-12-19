import fs from "node:fs";
import assert from "node:assert/strict";
import { readLastSuccessfulStage4Qualification } from "./lib/ai-painter-stage4-lifecycle-projection.mjs";
import { readNativeTrainingFailure, recheckNativeDispatch, verifyNativeCaseSource, nativeCaseWriter, nativeFailureCapsule, nativeSourceBlocker,
  CURRENT_EXECUTION_REGISTRY_ROOT, CURRENT_EXECUTION_REGISTRY_PATH, readCurrentExecutionRegistry,
  advanceCurrentExecutionRegistry, recoverPreparedCurrentExecutionRegistryAdvance } from "../src/server/ai-painter-current-execution-registry.mjs";
import { adjudicateBoundedDecision } from "./lib/ai-painter-autonomous-package-decision-core-v3.mjs";
import { resolveWritableProjectPath } from "./lib/ai-painter-autonomous-package-validation-v1.mjs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { advanceCapabilityLifecycle, createCapabilityCandidate, CAPABILITY_LIFECYCLE_ROOT, CAPABILITY_LIFECYCLE_CONTRACT_PATH, validateCapabilityLifecycleContract } from "./lib/ai-painter-capability-lifecycle-v1.mjs";

const args = process.argv.slice(2);
const action = valueOf("--action");
const selector = valueOf("--capability-version");
if (["advance", "status"].includes(action) && /^stage0-native-256-support-structure-v[0-9]+$/.test(selector)) {
  await consumeNativeRejection(selector);
} else if (action === "create") {
  const candidatePath = required("--candidate");
  const spec = readProjectJson(candidatePath);
  const created = createCapabilityCandidate(spec, { root: process.cwd() });
  process.stdout.write(`${JSON.stringify({ status: created.state.state, capabilityVersion: spec.capabilityVersion, ownerAuthorizationRequired: false }, null, 2)}\n`);
} else if (action === "advance") {
  const evidencePath = required("--evidence");
  const bytes = readProjectBytes(evidencePath);
  const evidence = JSON.parse(bytes);
  const capabilityVersion = required("--capability-version");
  const targetState = required("--target-state");
  if (targetState === "rejected" && await routeWeatherDelivery({ capabilityVersion, evidencePath, bytes, evidence })) {
    process.exitCode = 1;
  } else {
    try {
      const next = advanceCapabilityLifecycle({ root: process.cwd(), capabilityVersion, targetState, evidence });
      process.stdout.write(`${JSON.stringify(next, null, 2)}\n`);
    } catch (error) {
      // A declined weather experiment has no capability state to advance.
      // Its original review is never converted to generic stage evidence.
      if (error.message !== "capability state is missing" || targetState !== "rejected" ||
          !await recordDeclinedWeatherReview({ capabilityVersion, evidencePath, bytes, reason: error.message })) throw error;
      process.exitCode = 1;
    }
  }
} else if (action === "status") {
  const record = readStatus(required("--capability-version"));
  process.stdout.write(JSON.stringify(record, null, 2) + "\n");
} else {
  throw new Error("--action must be create, advance or status");
}

// A completed development delivery is evidence of the original decision.
// It is never generic stage evidence and cannot request a new model or run.
async function routeWeatherDelivery({ capabilityVersion, evidencePath, bytes, evidence }) {
  if (!weatherRequest(capabilityVersion) || evidence?.assessment !== "declined_at_development") return false;
  const { DECLINED_WEATHER_DELIVERY: delivery } = await import("./inspect-world-weather-handoff.mjs");
  if (evidencePath !== delivery.path || createHash("sha256").update(bytes).digest("hex") !== delivery.sha256)
    return false;
  validateCapabilityLifecycleContract();
  // Only a pinned delivery can select the review. The normal reader below
  // verifies both files, the terminal, diagnostics, charge and Store again.
  const { path: reviewPath, sha256 } = evidence.verdict;
  return recordDeclinedWeatherReview({ capabilityVersion, evidencePath, bytes, delivery,
    review: { path: reviewPath, sha256 }, reason: evidence.assessment });
}

function weatherRequest(capabilityVersion) {
  const flags = ["--action", "--capability-version", "--target-state", "--evidence"];
  return capabilityVersion === "m7-stable-seasonal-anomaly-v1" && args.length === 2 * flags.length &&
    flags.every(flag => args.indexOf(flag) >= 0 && args.indexOf(flag) % 2 === 0);
}

async function recordDeclinedWeatherReview({ capabilityVersion, evidencePath, bytes, delivery, review, reason }) {
  if (!weatherRequest(capabilityVersion)) return false;
  // The original qualification can arrive first. Both inputs must identify
  // the same immutable refusal, even before later evidence is available.
  const source = review ?? { path: evidencePath, sha256: createHash("sha256").update(bytes).digest("hex") };
  if (source.sha256 !== "9eaa17afdbc6787f2fb708cdd30a1f7ec679fe561593a3ae0155f1f1855f8e04" ||
      source.path !== ".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/WORLD-BASELINE-001-weather-stable-anomaly-20261214/qualification.json")
    return false;
  const { inspectWeatherRepairHandoff, prepareWeatherBoundaryTask } = await import("./inspect-world-weather-handoff.mjs");
  const { createEvolutionInputReader } = await import("./lib/natural-world-evolution-input.mjs");
  const repair = inspectWeatherRepairHandoff();
  try {
    if (fs.lstatSync(path.join(CAPABILITY_LIFECYCLE_ROOT, capabilityVersion), { throwIfNoEntry: false }) ||
        !createEvolutionInputReader().read(evidencePath, 65536).equals(bytes)) return false;
  } catch { return false; }

  const report = { status: "weather_review_declined", error: reason, capabilityVersion,
    lifecycleAdvanced: false, mayRun: false };
  if (delivery) Object.assign(report, { delivery, review: source });
  if (!repair.failure) {
    if (!["unavailable", "rejected"].includes(repair.status) || repair.mayRun || repair.eligibilityGranted ||
        !/^repair_(?:evidence|proposal|candidate)_[a-z_]+$/.test(repair.reason)) return false;
    report.reason = repair.evidenceIssue ?? repair.reason;
    if (repair.evidencePath) report.evidencePath = repair.evidencePath;
    if (repair.evidenceCode) report.evidenceCode = repair.evidenceCode;
  } else {
    if (repair.failure.modelVersion !== capabilityVersion || repair.failure.assessment !== "declined_at_development" ||
        repair.failure.source !== source.sha256 || repair.boundary?.terminal.parentReview.path !== source.path ||
        repair.candidateRegistration?.status !== "absent" || repair.caseOutcome !== "inconclusive" ||
        repair.mayRun || repair.eligibilityGranted || repair.registeredSuccessor) return false;
    try {
      report.boundary = await prepareWeatherBoundaryTask(repair.intent, "record_closed");
    } catch (cause) {
      const code = cause.message?.split("\n", 1)[0];
      report.reason = /^(?:weather_boundary|registry)_[a-z_]+$/.test(code) ? code : "weather_boundary_unverified";
      if (["weather_boundary_evidence_changed", "weather_boundary_evidence_unreadable"].includes(code) &&
          repair.intent.candidate.sourceEvidence.some(ref => ref.path === cause.cause?.evidencePath)) {
        report.evidencePath = cause.cause.evidencePath;
        if (cause.cause.evidenceCode) report.evidenceCode = cause.cause.evidenceCode;
      }
    }
  }
  process.stderr.write(JSON.stringify(report) + "\n");
  return true;
}

function readProjectJson(relative) { return JSON.parse(readProjectBytes(relative)); }
function readProjectBytes(relative) { if (path.isAbsolute(relative) || /^[A-Za-z]:[\\/]/.test(relative) || relative.includes("..")) throw new Error("input path must be project-relative"); const absolute = path.resolve(process.cwd(), relative); if (!absolute.startsWith(`${path.resolve(process.cwd())}${path.sep}`) || !fs.existsSync(absolute)) throw new Error("input path is invalid or missing"); return fs.readFileSync(absolute); }
function valueOf(name) { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : null; }
function required(name) { const value = valueOf(name); if (!value) throw new Error(`${name} is required`); return value; }


function readStatus(version) {
  if (!/^[a-z0-9][a-z0-9_-]{7,127}$/.test(version)) throw new Error("invalid capability version");
  const contract = validateCapabilityLifecycleContract();
  const dir = path.join(CAPABILITY_LIFECYCLE_ROOT, version);
  const db = new DatabaseSync(path.join(dir, "lifecycle.sqlite"), { readOnly: true });
  try {
    db.exec("BEGIN");
    const row = db.prepare(`
      SELECT c.state, c.change_class, t.sequence, t.to_state, t.evidence_sha256
      FROM capabilities c JOIN lifecycle_transitions t ON c.capability_version = t.capability_version
      WHERE c.capability_version = ? ORDER BY t.sequence DESC LIMIT 1
    `).get(version);
    const state = readProjectJson(path.join(dir, "state.json"));
    if (!row || !contract.states.includes(row.state) || state.schemaVersion !== "ai-painter-capability-lifecycle-state-v1"
        || state.capabilityVersion !== version || row.change_class !== state.changeClass
        || row.state !== state.state || row.to_state !== state.state || row.sequence !== state.sequence
        || row.evidence_sha256 !== (state.latestEvidence?.sha256 ?? null)) {
      throw new Error("lifecycle state and SQLite transition disagree");
    }
    let evidenceScope = null;
    if (row.sequence > 0) {
      const relative = `evidence/${String(row.sequence).padStart(3, "0")}-${row.state}.json`;
      if (state.latestEvidence?.path !== relative) throw new Error("invalid lifecycle evidence path");
      const bytes = fs.readFileSync(path.join(dir, relative));
      if (createHash("sha256").update(bytes).digest("hex") !== row.evidence_sha256) {
        throw new Error("lifecycle evidence digest mismatch");
      }
      const evidence = JSON.parse(bytes);
      if (evidence.capabilityVersion !== version || evidence.targetState !== state.state) {
        throw new Error("lifecycle evidence identity mismatch");
      }
      evidenceScope = evidence.evidenceScope ?? null;
    }
    return { capabilityVersion: version, state: state.state, sequence: row.sequence,
      latestEvidence: state.latestEvidence, evidenceScope, recordedReleaseIdentity: state.releaseIdentity };
  } finally {
    db.close();
  }
}

// A native run ID selects the failed source, never a generic capability.
// The original formal service owns its terminal. Only consume its existing
// read-only parent rejection (including the independent reload and predictions).
async function nativeParent(runId, terminalPath) {
  const root = ".runtime/ai-painter/native-stage0-formal-training/" + runId;
  assert.equal(terminalPath, root + "/terminal.json");
  const terminalBytes = nativeFile(terminalPath);
  const terminal = JSON.parse(terminalBytes);
  const path = root + "/events/terminal.json";
  const evidence = { terminalEvent: { path, sha256: digest(nativeFile(path)) } };
  const quality = terminal.status === "training_completed_fixed_review_failed";
  assert(Number.isSafeInteger(terminal.reservedSegments) && terminal.reservedSegments > 0);
  const segment = String(terminal.reservedSegments).padStart(2, "0");
  const ticket = JSON.parse(nativeFile(root + (quality ?
    "/segments/" + segment + "/final-readback-result.json" : "/events/start-" + segment + ".json"))).ticket;
  evidence.ticket = { path: ticket.path, sha256: ticket.sha256 };
  const review = terminal.reason?.review;
  if (review) evidence.machineReview = { path: review.path, sha256: review.sha256 };
  const latestTrainingTerminal = {runId, path: terminalPath, sha256: digest(terminalBytes), status: terminal.status, evidence};
  const parent = await readNativeTrainingFailure(process.cwd(), latestTrainingTerminal, []);
  return parent;
}

function digest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function nativeFile(name) {
  const file = resolveWritableProjectPath(process.cwd(), name);
  const info = fs.lstatSync(file);
  assert(info.isFile() && info.size <= 1024 * 1024);
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.length, info.size);
  return bytes;
}

function nativeDisposition({ proof, policy, terminal, registration, latestTrainingTerminal, dispatchSource }) {
  const { runId, terminalStatus, reviewFeedback } = proof;
  if (terminalStatus === "failed_closed" && proof.reason === terminalStatus) {
    return { status: "native_execution_interrupted", runId, terminalStatus, sealedPairs: proof.sealedPairs,
      unconfirmedSegment: proof.unconfirmedSegment, automaticRetries: proof.automaticRetries,
      failureEvidence: proof.failureEvidence, ticketSha256: proof.ticketSha256, latestTrainingTerminal };
  }
  if (proof.reason !== "stage0_quality_rejected" || proof.predictionEvidence !== "verified") {
    return { status: "native_failure_evidence_unavailable", runId, terminalStatus, reason: proof.reason,
      missingOrInvalid: proof.missingOrInvalid, predictionEvidence: proof.predictionEvidence };
  }
  assert.equal(terminalStatus, "training_completed_fixed_review_failed");
  assert.equal(proof.reviewStatus, "stage0_quality_rejected");
  assert.equal(proof.finalReload, "verified_records");
  assert.equal(proof.verifiedPredictions, policy.dataRoles.developmentCount);
  assert.equal(proof.sealedPairs, proof.requiredPairs);
  assert(reviewFeedback.issues.length > 0);
  const review = terminal.reason.review;
  assert.equal(review.sha256, proof.reviewSha256);
  assert.equal(review.path, policy.service.realRunRoot + "/review/epoch-" + reviewFeedback.epoch + ".json");
  const bytes = nativeFile(review.path);
  assert.equal(digest(bytes), review.sha256);
  const reviewedAtUtc = JSON.parse(bytes).reviewedAtUtc;
  assert(Date.parse(reviewedAtUtc) <= Date.parse(terminal.atUtc));
  const source = { path: registration.policy, sha256: registration.policyHash };
  const contractBytes = nativeFile(CAPABILITY_LIFECYCLE_CONTRACT_PATH);
  const contract = JSON.parse(contractBytes);
  assert.deepEqual(contract, validateCapabilityLifecycleContract());
  assert(contract.terminalStates.includes("rejected") && contract.forbidden.includes("reuse_rejected_capability_identity"));
  const lifecycle = { path: CAPABILITY_LIFECYCLE_CONTRACT_PATH, sha256: digest(contractBytes) };
  // A second purported terminal for the same registered run must conflict
  // with the original event, not mint another case.
  const caseId = "native-stage0-" + digest(JSON.stringify([runId, source.sha256]));
  // A registered *input* correction is not a strategy for the rejection
  // it produced. Do not infer a successor from a higher run number.
  const stoppedAtOriginalReview = terminal.reason.qualityPassed === false &&
    policy.stageAdvanceRequiresIndependentReview === true && proof.automaticRetries === 0;
  const decision = adjudicateBoundedDecision({
    decisionSetId: caseId, ruleVersion: "review-8.2",
    optionIds: ["inconclusive", "resolved", "budget_exhausted"],
    matchedOptionIds: stoppedAtOriginalReview ? ["inconclusive"] : [],
    evidenceReferences: [source, proof.terminal, review, lifecycle],
    evidenceComplete: proof.predictionEvidence === "verified" && reviewFeedback.epoch === policy.budget.epochs
  });
  assert.equal(decision.status, "uniquely_adjudicated");
  // The approved native policy identifies a run, not a generic capability.
  // A directory collision cannot supply its last qualification.
  const last = readLastSuccessfulStage4Qualification({ projectRoot: process.cwd(), capabilityVersion: runId });
  assert.equal(last.status, "unknown_or_stale");
  const qualification = {status: last.status, sourceRunId: runId, capabilityVersion: null, lastSuccessfulStage: null,
    reason: "no_verified_native_capability_binding"};
  const failureCase = {
    caseId, runId, sourceTerminal: { ...proof.terminal, status: terminalStatus, atUtc: terminal.atUtc },
    parentReview: review, reviewedAtUtc, sourceRelease: policy.sourceRelease, dispatchSource,
    sealedPairs: proof.sealedPairs, checkpointSha256: proof.lastSealedCheckpointSha256,
    observations: reviewFeedback, hypotheses: [],
    protected: [policy.trainMembership, policy.validationMembership, source]
  };
  return { status: "native_review_declined", runId, caseId, failureCase, decision, latestTrainingTerminal,
    caseOutcome: decision.matchedOption, reason: "no_registered_native_repair_strategy",
    lifecycleStage: last.lifecycleStage, qualification, strategyId: null, registeredSuccessor: null,
    remainingIssues: reviewFeedback.issues, strategyExclusion: "no_bound_strategy_or_successor_budget_in_source",
    failedTrainingStage: policy.stage, failedActionId: proof.reviewStatus,
    reReviewRequest: null, authorizedModelStarts: 0, automaticRetries: proof.automaticRetries };
}

// A registered change candidate pins the rejected case it was built to study.
// Verify the historical writer bytes independently. Never reconstruct a missing
// rejection, substitute a current producer or treat a record as a grant.
async function nativeProducer(report, evidencePath) {
  const names = ["scripts/run-ai-painter-capability-lifecycle.mjs", "src/server/ai-painter-current-execution-registry.mjs",
    "scripts/lib/ai-painter-stage4-lifecycle-projection.mjs", "scripts/lib/ai-painter-autonomous-package-decision-core-v3.mjs",
    "ml/ai-painter/src/ai_painter/complete_world/split_formal_training.py",
    "ml/ai-painter/src/ai_painter/complete_world/native_stage1_train_source.py"];
  const { nativeReviewRuns } = await import("../src/server/local-backup/native-stage0-history.mjs");
  if (report.failureCase.runId !== nativeReviewRuns.v16.runId) {
    return names.map(name => ({ path: name, sha256: digest(fs.readFileSync(new URL("../" + name, import.meta.url))) }));
  }
  const registration = nativeReviewRuns.v17;
  const policy = nativeFile(registration.policy);
  assert.equal(digest(policy), registration.policyHash);
  const change = JSON.parse(policy).changeCandidate;
  assert.equal(change.priorPolicy.sha256, nativeReviewRuns.v16.policyHash);
  assert.equal(change.failureCase.path, evidencePath);
  const original = nativeFile(evidencePath);
  assert.equal(digest(original), change.failureCase.sha256);
  const stored = JSON.parse(original);
  assert.equal(stored.caseId, report.caseId);
  assert.deepEqual(stored.producer.map(row => row.path), names);
  const archive = path.posix.dirname(change.previousPrecisionSource.path);
  for (const row of stored.producer) {
    assert.match(row.sha256, /^[a-f0-9]{64}$/);
    assert.equal(digest(nativeFile(archive + "/" + row.sha256 + ".bin")), row.sha256);
  }
  return stored.producer;
}

async function nativeRecord(report, commit, parent) {
  // This is evidence of a closed inspection, not a new training terminal
  // or a transition in the shared current-execution registry.
  const { catalogPath } = await import("./lib/ai-pet-world-storage.mjs");
  const { indexArtifactFile, readArtifactFileMetadata } = await import("./lib/ai-pet-world-storage-catalog.mjs");
  const { ensureAiPainterProgramEventCommitted, verifyAiPainterProgramEventCommitted, writeImmutableProjectJson } =
    await import("./lib/ai-painter-program-event-store.mjs");
  const taskId = "failure-boundary-" + report.caseId;
  const evidencePath = ".runtime/ai-painter/controller-repair-reviews/" + taskId + "/phase-terminal.json";
  const file = resolveWritableProjectPath(process.cwd(), evidencePath);
  const terminal = {
    ...report, taskId, runId: taskId, taskKind: "failure_boundary_adjudication", executionState: "failed_closed",
    activeExecution: null, nextMachineAction: null, lifecycleAdvanced: false, mayRun: false,
    producer: await nativeProducer(report, evidencePath)
  };
  verifyNativeCaseSource({ ...terminal, terminalEvidence: { path: evidencePath } }, terminal, parent);
  // Never mint a replacement for a published decision whose immutable
  // original went missing. A pre-event file may only be completed unchanged.
  let recorded = false, indexed = false;
  if (commit && fs.existsSync(catalogPath)) {
    const db = new DatabaseSync(path.toNamespacedPath(catalogPath), { readOnly: true });
    try {
      recorded = !!db.prepare("SELECT 1 FROM program_events WHERE event_id = ?").get(taskId);
      indexed = !!db.prepare("SELECT 1 FROM artifacts WHERE logical_path = ?").get(evidencePath);
    } finally { db.close(); }
  }
  await recheckNativeDispatch(parent);
  if (commit && !fs.existsSync(file)) {
    assert(!recorded && !indexed);
    try { writeImmutableProjectJson(file, terminal); }
    catch (error) { if (error.code !== "EEXIST") throw error; }
  }
  const bytes = nativeFile(evidencePath);
  assert(bytes.equals(Buffer.from(JSON.stringify(terminal, null, 2) + "\n")));
  const event = {
    id: taskId, runId: report.runId, action: "failure_boundary_adjudication", kind: "native_stage0_review",
    status: "blocked", title: "Native Stage0 fixed review rejected", caseId: report.caseId,
    caseOutcome: report.caseOutcome, evidencePath, evidenceSha256: digest(bytes)
  };
  await recheckNativeDispatch(parent);
  if (recorded) {
    assert(indexed);
    verifyAiPainterProgramEventCommitted(event);
  } else if (commit) {
    if (!indexed) {
      indexArtifactFile(file, taskId, "hot", event.evidenceSha256);
    }
    ensureAiPainterProgramEventCommitted(event);
  }
  // Status never obtains a commit lock or repairs a missing record.
  const db = new DatabaseSync(path.toNamespacedPath(catalogPath), { readOnly: true });
  try {
    db.exec("BEGIN");
    const row = db.prepare("SELECT event_json, timestamp_utc, action, run_id, status, evidence_path, kind, title FROM program_events WHERE event_id = ?").get(taskId);
    assert(row, "native decision not recorded");
    const record = db.prepare("SELECT run_id, byte_size, sha256, physical_uri FROM artifacts WHERE logical_path = ?").get(evidencePath);
    assert(record && record.sha256 === event.evidenceSha256 && record.byte_size === bytes.length &&
      record.run_id === taskId && record.physical_uri === fs.realpathSync(file));
    const stored = JSON.parse(row.event_json);
    for (const key of Object.keys(event)) assert.deepEqual(stored[key], event[key]);
    assert.deepEqual([row.timestamp_utc, row.action, row.run_id, row.status, row.evidence_path],
      [stored.timestamp, event.action, event.runId, event.status, evidencePath]);
    assert(row.kind === event.kind && row.title === event.title);
    assert(Date.parse(stored.timestamp) >= Date.parse(terminal.failureCase.sourceTerminal.atUtc));
    if (!commit) {
      // The write side already performs this check under the event-store lock.
      // A read-only lookup must not accept a stale SQLite projection alone.
      const ledger = ".runtime/ai-painter/training-process-ledger/events.jsonl";
      const indexedLedger = db.prepare("SELECT byte_size, sha256, physical_uri FROM artifacts WHERE logical_path = ?").get(ledger);
      const actual = readArtifactFileMetadata(resolveWritableProjectPath(process.cwd(), ledger));
      assert(indexedLedger && indexedLedger.sha256 === actual.sha256 && indexedLedger.byte_size === actual.byteSize &&
        indexedLedger.physical_uri === actual.physicalUri);
    }
    await recheckNativeDispatch(parent);
    return { ...terminal, recordedAtUtc: stored.timestamp, evidencePath, evidenceSha256: event.evidenceSha256 };
  } finally { db.close(); }
}


// The service's one-shot dispatch identifies the interrupted run. It is
// not an execution-registry reservation or a retry ticket. A historical
// observation can report an already bound source, never import itself.
async function interruptedRegistration(parent) {
  const unavailable = reason => ({status: "unknown_or_stale", reason, mayRun: false});
  const { latestTrainingTerminal } = parent;
  const dispatch = parent.dispatchSource.grant;
  const writer = await nativeCaseWriter(process.cwd()).catch(() => null);
  if (!writer) return unavailable("native_case_writer_not_registered");
  const current = await readCurrentExecutionRegistry(process.cwd(), {deadlineUnixMs: Date.now() + 10000});
  const blocker = nativeSourceBlocker(current.registry, latestTrainingTerminal);
  if (blocker) return { ...unavailable(blocker), dispatch };
  return {status: "existing_source_verified", registryRevision: current.registry.registryRevision,
    registrySha256: current.registrySha256, dispatch, mayRun: false};
}

// Record an already closed case only. This is not a runnable successor.
// The writer owns revision allocation, liveness, SQLite, events and recovery.
async function registerClosedNativeCase(record, parent, commit) {
  const projectRoot = process.cwd();
  const unavailable = reason => ({ status: "unknown_or_stale", reason, mayRun: false });
  const { taskId, evidencePath, evidenceSha256, latestTrainingTerminal } = record;
  const terminalRef = { path: evidencePath, sha256: evidenceSha256 };
  const taskCapsulePath = path.posix.dirname(evidencePath) + "/task-capsule.json";
  const claimPath = CURRENT_EXECUTION_REGISTRY_ROOT + "/writer.claim.json";
  const deadlineUnixMs = Date.now() + 10000;
  const current = await readCurrentExecutionRegistry(projectRoot, {deadlineUnixMs});
  const claim = fs.lstatSync(claimPath, { throwIfNoEntry: false });
  if (!current.ok && !claim) return unavailable("current_execution_registry_not_verified");
  const replay = current.ok && current.registry.taskId === taskId;
  const terminal = nativeFile(evidencePath);
  assert.equal(digest(terminal), evidenceSha256);
  const task = {
    projectRoot, taskId, taskKind: record.taskKind, runId: taskId, packageId: record.caseId,
    capabilityVersion: latestTrainingTerminal.runId, lifecycleStage: record.lifecycleStage,
    executionState: record.executionState, queueStatus: "failed_closed", priority: 5,
    activity: "native_stage0_rejection_recorded", taskGoal: "Record the original rejected fixed review without advancing training.",
    latestTrainingTerminal, activeExecution: null, nextMachineAction: null, taskCapsulePath, terminalEvidencePath: evidencePath
  };
  function expectedCapsule(revision, prior) {
    const capsule = nativeFailureCapsule(JSON.parse(terminal), terminalRef, parent, revision, prior);
    return Buffer.from(JSON.stringify(capsule, null, 2) + "\n");
  }
  function verifyEntry(entry, revision, prior) {
    const bytes = expectedCapsule(revision, prior);
    assert(nativeFile(taskCapsulePath).equals(bytes));
    const capsule = { path: taskCapsulePath, sha256: digest(bytes) };
    assert.deepEqual(entry.taskCapsule, capsule);
    assert.deepEqual(entry.terminalEvidence, { ...terminalRef, status: record.status });
    assert.equal(entry.registryRevision, revision);
    assert.equal(entry.supersedes.registryRevision, revision - 1);
    assert.equal(entry.supersedes.currentSha256, prior);
    for (const key of ["taskId","taskKind","runId","packageId","capabilityVersion","lifecycleStage","executionState",
      "queueStatus","activity","activeExecution","nextMachineAction","latestTrainingTerminal"])
      assert.deepEqual(entry[key], task[key]);
    return capsule;
  }
  function receipt(result, revision, prior) {
    assert(result.ok);
    const capsule = verifyEntry(result.registry, revision, prior);
    return { status: "closed_case_recorded", registryRevision: revision, registrySha256: result.registrySha256,
      previousRegistrySha256: prior, capsule, mayRun: false };
  }
  if (claim) {
    // Only the exact interrupted publication of this case may be completed.
    if (!commit) return unavailable("registry_writer_pending");
    const id = JSON.parse(nativeFile(claimPath)).transactionId;
    assert.match(id, /^current-execution-registry-advance-[a-z0-9-]+$/);
    const folder = CURRENT_EXECUTION_REGISTRY_ROOT + "/transactions/" + id + "/";
    const pending = JSON.parse(nativeFile(folder + "transaction.pending.json"));
    assert.equal(pending.transactionId, id);
    assert.equal(pending.status, "pending");
    assert(!fs.existsSync(folder + "transaction.aborted.json"));
    const staged = nativeFile(folder + "current.staged.json");
    assert.equal(digest(staged), pending.currentSha256);
    const entry = JSON.parse(staged);
    assert.equal(entry.transactionId, id);
    verifyEntry(entry, pending.registryRevision, pending.previousCurrentSha256);
    const original = digest(nativeFile(CURRENT_EXECUTION_REGISTRY_PATH));
    assert(original === pending.previousCurrentSha256 || original === pending.currentSha256);
    const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({projectRoot, transactionId: id, deadlineUnixMs});
    return receipt(recovered, pending.registryRevision, pending.previousCurrentSha256);
  }
  if (replay) return receipt(current, current.registry.registryRevision, current.registry.supersedes.currentSha256);
  const blocker = nativeSourceBlocker(current.registry, latestTrainingTerminal);
  if (blocker) return unavailable(blocker);
  if (!commit) return unavailable("not_current_registry_task");
  const revision = current.registry.registryRevision + 1;
  const prior = current.registrySha256;
  const bytes = expectedCapsule(revision, prior);
  const file = resolveWritableProjectPath(projectRoot, taskCapsulePath);
  if (!fs.existsSync(file)) {
    const { writeImmutableProjectJson } = await import("./lib/ai-painter-program-event-store.mjs");
    writeImmutableProjectJson(file, JSON.parse(bytes));
  }
  assert(nativeFile(taskCapsulePath).equals(bytes));
  const published = await advanceCurrentExecutionRegistry({ ...task, deadlineUnixMs,
    expectedPreviousRegistryRevision: revision - 1, expectedPreviousRegistrySha256: prior });
  return receipt(published, revision, prior);
}

async function consumeNativeRejection(runId) {
  let report, parent;
  try {
    const commit = action === "advance";
    const flags = commit ? ["--action", "--capability-version", "--target-state", "--evidence"] :
      ["--action", "--capability-version"];
    assert(args.length === flags.length * 2 && flags.every(flag => args.indexOf(flag) >= 0 && args.indexOf(flag) % 2 === 0));
    assert(!commit || required("--target-state") === "rejected");
    assert(!fs.lstatSync(path.join(CAPABILITY_LIFECYCLE_ROOT, runId), { throwIfNoEntry: false }));
    const source = commit ? required("--evidence") : ".runtime/ai-painter/native-stage0-formal-training/" + runId + "/terminal.json";
    parent = await nativeParent(runId, source);
    report = nativeDisposition(parent);
  } catch (error) {
    report = { status: "native_failure_evidence_unavailable", runId, ...error.nativeEvidence };
  }
  if (report.status === "native_execution_interrupted") {
    report.registry = await interruptedRegistration(parent);
  }
  if (report.status === "native_review_declined") {
    try {
      const writer = await nativeCaseWriter(process.cwd()).catch(() => null);
      if (!writer) {
        process.stderr.write(JSON.stringify({status:"unknown_or_stale", reason:"native_case_writer_not_registered",
          runId, caseId:report.caseId, lifecycleAdvanced:false, mayRun:false}) + "\n");
        process.exitCode = 1;
        return;
      }
      const recorded = await nativeRecord({...report, writer}, action === "advance", parent);
      try {
        recorded.registry = await registerClosedNativeCase(recorded, parent, action === "advance");
      } catch {
        recorded.registry = {status: "unknown_or_stale", reason: "native_registry_handoff_unverified", mayRun: false};
      }
      const out = action === "status" ? process.stdout : process.stderr;
      out.write(JSON.stringify(recorded) + "\n");
      if (action === "advance") process.exitCode = 1;
      return;
    } catch (error) {
      report = { status: "native_failure_record_unverified", runId, caseId: report.caseId, ...error.nativeEvidence };
    }
  }
  process.stderr.write(JSON.stringify({ ...report, lifecycleAdvanced: false, mayRun: false }) + "\n");
  process.exitCode = 1;
}
