import { DIAGNOSTIC_EVIDENCE_SOURCE, projectFile, boundJson, bind, verifyBindings, persist, retryTransientIo, validateLaunchSnapshot, heartbeat } from "./diagnostic-shadow-evidence.mjs";
export { projectFile, boundJson, retryTransientIo, validateLaunchSnapshot } from "./diagnostic-shadow-evidence.mjs";

import { DIAGNOSTIC_BUDGET_SOURCE, createDiagnosticProcessRunner, remainingDiagnosticMilliseconds } from "./diagnostic-shadow-budget.mjs";
// Frozen training-result replay and bounded advice through the EXISTING runner.
// Current-registry source only. No training dispatch or capability release.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DIAGNOSTIC_PHASES as PHASES, diagnosticPhasePath as phaseFile,
  loadDiagnosticPhase as loadPhase } from "./diagnostic-phase-ledger.mjs";
export { loadPhase };
import { readCurrentExecutionRegistry, prepareCurrentExecutionRegistryAdvance, finalizePreparedCurrentExecutionRegistryAdvance } from "../../src/server/ai-painter-current-execution-registry.mjs";
import { materializeAutonomousClosedLoopPackage } from "./ai-painter-autonomous-package-materializer-v1.mjs";
import { adjudicateBoundedDecision } from "./ai-painter-autonomous-package-decision-core-v3.mjs";

export const ADAPTER = "scripts/lib/ai-painter-training-result-shadow-v1.mjs";
export const WORKER = "ml/ai-painter/scripts/verify_timestep_experiment_replay.py";
export const NODE_TEST = "scripts/tests/test-ai-painter-training-result-shadow.mjs";
export const PY_TEST = "ml/ai-painter/tests/test_timestep_experiment_replay.py";
const LIMITS = Object.freeze({ wallSeconds: 300, cpuThreads: 4, optimizerSteps: 0,
  fixedSeedRollouts: 12, automaticRetries: 0, maxOutputMiB: 4 });
const processResult = createDiagnosticProcessRunner({ timeoutMs: 240000, maxOutputBytes: 1024 * 1024 });
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const bytes = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");






export function requestOf(context) {
  const matches = context.inputEvidence.filter(b => b.path === `${context.outputRoot}/diagnostic-request.json`);
  assert.equal(matches.length, 1, "one diagnostic request required");
  const request = boundJson(context.projectRoot, matches[0]);
  assert.equal(request.schemaVersion, "ai-painter-training-result-shadow-request-v1");
  assert.equal(request.identity, context.packageIdentity);
  assert.equal(request.outputRoot, context.outputRoot);
  assert.equal(request.mode, "cpu_frozen_training_result_replay_no_training_or_release");
  assert.deepEqual(request.limits, LIMITS, "shadow limits changed");
  return { request, requestBinding: matches[0] };
}

export async function prepareTrainingResultShadowPackage(root = process.cwd()) {
  const current = await readCurrentExecutionRegistry(root);
  assert(current.ok, "current registry unavailable; no historical fallback");
  assert.equal(current.registry.activeExecution, null, "another execution is active");
  const sourceResult = { path: current.registry.terminalEvidence.path, sha256: current.registry.terminalEvidence.sha256 };
  const source = boundJson(root, sourceResult);
  assert.equal(source.schemaVersion, "ai-painter-timestep-ab-result-v1", "current task is not the supported paired training result");
  assert.equal(source.executionState, "completed");
  assert.equal(source.status, "experiment_executed_not_visual_qualified");
  assert.equal(source.runId, current.registry.runId);
  assert.equal(current.registry.latestTrainingTerminal.runId, source.runId, "source is not the current training terminal");
  assert.equal(source.optimizerSteps, 2000); assert.equal(source.checkpointReloadExact, true);
  assert.equal(sourceResult.path, `.runtime/ai-painter/learning-capacity-experiments/${source.runId}/result.json`);
  const sourcePackage = bind(root, path.posix.dirname(sourceResult.path) + "/experiment.json");
  const modelPackage = boundJson(root, sourcePackage);
  assert.equal(modelPackage.experimentIdentity, source.runId);
  assert.equal(modelPackage.schemaVersion, "ai-painter-timestep-ab-package-v1");
  assert(modelPackage.selectedRows.every(row => row.split === "train") && modelPackage.selectedRows.length === 2);
  const files = [ADAPTER, WORKER, NODE_TEST, PY_TEST, DIAGNOSTIC_BUDGET_SOURCE, DIAGNOSTIC_EVIDENCE_SOURCE, "scripts/lib/exclusive-evidence-write.mjs", "scripts/lib/diagnostic-phase-ledger.mjs",
    "scripts/lib/ai-painter-autonomous-closed-loop-v1.mjs",
    "scripts/lib/ai-painter-autonomous-package-materializer-v1.mjs", "scripts/lib/ai-painter-autonomous-package-decision-core-v3.mjs",
    "scripts/lib/ai-painter-local-autonomy-governance-v3.mjs", "scripts/run-ai-painter-autonomous-closed-loop-package.mjs",
    "src/server/ai-painter-current-execution-registry.mjs", "package-lock.json"];
  const receipts = [...modelPackage.inputReceipts, sourceResult, sourcePackage, ...source.artifacts, ...files.map(f => bind(root, f))];
  verifyBindings(root, receipts);
  const inputReceipts = [...new Map(receipts.map(b => [b.path, b])).values()];
  const payload = { schemaVersion: "ai-painter-training-result-shadow-request-v1",
    mode: "cpu_frozen_training_result_replay_no_training_or_release", sourceResult, sourcePackage,
    expectedPreviousRevision: current.registry.registryRevision, expectedPreviousSha256: current.registrySha256,
    latestTrainingRunId: current.registry.latestTrainingTerminal.runId,
    selectedRows: modelPackage.selectedRows, inputReceipts, limits: LIMITS };
  const identity = "training-result-shadow-" + sha(bytes(payload));
  const outputRoot = `.runtime/ai-painter/learning-capacity-experiments/${identity}`;
  fs.mkdirSync(projectFile(root, outputRoot), { recursive: false });
  const requestBinding = persist(root, `${outputRoot}/diagnostic-request.json`, { ...payload, identity, outputRoot });
  return materializeAutonomousClosedLoopPackage({
    schemaVersion: "ai-painter-autonomous-closed-loop-candidate-v1", packageIdentity: identity,
    capabilityVersion: identity, ownerAuthorizationRequired: false, maxInfrastructureRecoveryAttempts: 0,
    outputRoot, programFiles: { adapter: ADAPTER, worker: WORKER },
    inputEvidencePaths: [requestBinding.path, ...inputReceipts.map(b => b.path)],
    phaseAdapters: Object.fromEntries(PHASES.map(phase => [phase, { path: ADAPTER, exportName: phase }])),
  }, { root });
}

function python(root) { return projectFile(root, "ml/ai-painter/.venv/Scripts/python.exe"); }



async function register(context, request, evidence, begin) {
  const root = context.projectRoot, current = await readCurrentExecutionRegistry(root);
  assert(current.ok, "registry unavailable");
  assert.equal(current.registry.latestTrainingTerminal.runId, request.latestTrainingRunId, "training identity changed");
  let activeExecution = null;
  if (begin) {
    validateLaunchSnapshot(request, current);
    const probe = await processResult(root, "powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      `$p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${process.pid}'; [string]$p.ProcessId+':'+$p.CreationDate.ToUniversalTime().ToString('o')`], 10000);
    const identity = { capabilityVersion: request.identity, packageId: request.identity, runId: request.identity,
      processId: process.pid, processStartIdentity: probe.stdout.trim() };
    const lock = persist(root, `${context.outputRoot}/execution-lock.json`, { schemaVersion: "ai-painter-current-active-execution-lock-v1", ...identity });
    persist(root, `${context.outputRoot}/heartbeat.json`, { schemaVersion: "ai-painter-current-active-execution-heartbeat-v1",
      ...identity, executionState: "executing", heartbeatAtUtc: new Date().toISOString(), ttlSeconds: 120 });
    activeExecution = { schemaVersion: "ai-painter-current-active-execution-v1", ...identity, executionState: "executing",
      programLineage: { adapter: bind(root, ADAPTER), worker: bind(root, WORKER) }, lock,
      heartbeat: { path: `${context.outputRoot}/heartbeat.json`, ttlSeconds: 120 } };
  } else {
    assert.equal(current.registry.runId, request.identity, "current task changed");
    assert.equal(current.registry.activeExecution?.processId, process.pid, "execution ownership lost");
  }
  const value = boundJson(root, evidence);
  const capsule = persist(root, `${context.outputRoot}/${begin ? "begin" : "finish"}-capsule.json`, {
    schemaVersion: "ai-painter-local-task-capsule-v1", taskId: request.identity, integrity: { status: "verified" },
    evidence: [bind(root, `${context.outputRoot}/diagnostic-request.json`), evidence].map((b, i) => ({ ...b, kind: `training_result_shadow_${i}`, sha256Verified: true })) });
  const prepared = await prepareCurrentExecutionRegistryAdvance({ projectRoot: root, capabilityVersion: request.identity,
    packageId: request.identity, taskId: request.identity, runId: request.identity, taskKind: "cpu_training_result_shadow",
    taskGoal: "Recompute current paired training metrics and derive bounded advice; no optimization or qualification",
    queueStatus: begin ? "running" : value.executionState, nextMachineAction: null, lifecycleStage: "isolated_implementation",
    executionState: begin ? "executing" : value.executionState, activity: begin ? "training_result_shadow_running" : value.status,
    taskCapsulePath: capsule.path, terminalEvidencePath: evidence.path, activeExecution,
    expectedPreviousRegistryRevision: current.registry.registryRevision, expectedPreviousRegistrySha256: current.registrySha256 });
  // Only finish the SAME prepared transaction again on transient file sharing.
  // Never repeat prepare/advance, the CPU worker, or a training operation.
  let ioRetries = 0;
  const result = await retryTransientIo(() => finalizePreparedCurrentExecutionRegistryAdvance({
    projectRoot: root, transactionId: prepared.transactionId }), { onRetry: () => { ioRetries++; } });
  assert(result.ok, JSON.stringify(result));
  const receipt = { revision: result.registry.registryRevision, sha256: result.registrySha256,
    transactionId: prepared.transactionId, transientCommitRetries: ioRetries };
  persist(root, `${context.outputRoot}/registry-${begin ? "begin" : "finish"}-receipt.json`, receipt);
  return receipt;
}





function remainingMilliseconds(context, request) {
  return remainingDiagnosticMilliseconds(context, request, projectFile);
}

// A passed phase means this diagnostic operation completed, NOT visual approval.
async function phase(context, operation) {
  let request;
  let heartbeatError = null;
  let heartbeatInFlight = null;
  const timer = context.phase === "finalize" ? null : setInterval(() => {
    if (heartbeatInFlight) return;
    heartbeatInFlight = heartbeat(context).then(() => remainingMilliseconds(context, request))
      .catch(error => { heartbeatError = error; }).finally(() => { heartbeatInFlight = null; });
  }, 5000);
  try {
    ({ request } = requestOf(context));
    verifyBindings(context.projectRoot, request.inputReceipts);
    if (context.phase === "preflight") persist(context.projectRoot, `${context.outputRoot}/started.json`, {
      runId: request.identity, startedAtUtc: new Date().toISOString() });
    remainingMilliseconds(context, request);
    await heartbeat(context);
    context.reportProgress({ message: `CPU frozen-result replay: ${context.phase}; no training`, optimizerStep: 0 });
    const value = await operation(request);
    if (heartbeatInFlight) await heartbeatInFlight;
    if (context.phase !== "finalize") {
      verifyBindings(context.projectRoot, request.inputReceipts);
      remainingMilliseconds(context, request);
    }
    if (heartbeatError) throw heartbeatError;
    return value;
  } catch (error) {
    const artifact = persist(context.projectRoot, `${context.outputRoot}/failure-${context.phase}.json`, {
      status: "training_result_shadow_failed_closed", executionState: "failed_closed", runId: context.packageIdentity,
      phase: context.phase, error: String(error.stack ?? error), gpuStarted: false, trainingStarted: false,
      formalQualificationAllowed: false, recordedAtUtc: new Date().toISOString() });
    const current = await readCurrentExecutionRegistry(context.projectRoot);
    if (request && current.ok && current.registry.runId === request.identity && current.registry.activeExecution?.processId === process.pid) {
      await register(context, request, artifact, false);
    }
    return { status: "failed", failureKind: "evidence", failureCode: "training_result_shadow_check_failed", artifact };
  } finally { clearInterval(timer); if (heartbeatInFlight) await heartbeatInFlight; }
}

export const preflight = context => phase(context, async request => {
  assert.equal(path.resolve(process.cwd()), context.projectRoot, "alignment checker requires project cwd");
  const nodeTests = await processResult(context.projectRoot, process.execPath, ["--test", NODE_TEST], Math.min(60000, remainingMilliseconds(context, request)));
  const pythonTests = await processResult(context.projectRoot, python(context.projectRoot), ["-m", "unittest", "discover",
    "-s", "ml/ai-painter/tests", "-p", path.basename(PY_TEST), "-v"], Math.min(60000, remainingMilliseconds(context, request)));
  const artifact = persist(context.projectRoot, phaseFile(context, "preflight"), { status: "training_result_shadow_preflight_passed",
    executionState: "completed", nodeTests, pythonTests, mode: request.mode });
  await register(context, request, artifact, true);
  return { status: "passed", artifact };
});

export const execute = context => phase(context, async request => {
  const result = await processResult(context.projectRoot, python(context.projectRoot), [WORKER,
    "--source", request.sourceResult.path, "--source-sha256", request.sourceResult.sha256],
    Math.min(240000, remainingMilliseconds(context, request)));
  const replay = JSON.parse(result.stdout);
  const artifact = persist(context.projectRoot, phaseFile(context, "execute"), { replay });
  return { status: "passed", artifact };
});

export function summarizeTrainingComparison(source, replay) {
  assert.equal(source.schemaVersion, "ai-painter-timestep-ab-result-v1");
  assert.equal(source.executionState, "completed");
  assert.equal(source.optimizerSteps, 2000); assert.equal(source.checkpointReloadExact, true);
  const expectedKeys = ["formalDatasetQualified","formalGpuQualified","formalTrainingAllowed","checkpointPromotable","formalInferenceEligible","worldEntryAllowed"];
  assert.deepEqual(Object.keys(source.qualification).sort(), expectedKeys.sort());
  assert(Object.values(source.qualification).every(v => v === false));
  assert.equal(replay.status, "metrics_replayed_exactly"); assert.equal(replay.cudaInitialized, false);
  assert.equal(replay.optimizerSteps, 0); assert.equal(replay.fixedSeedRollouts, 12);
  assert.equal(replay.imagesWritten, 0); assert.equal(replay.checkpointsWritten, 0); assert.equal(replay.rowsReplayed, 12);
  assert.deepEqual(replay.summary, source.summary, "Python replay summary differs");
  const arms = ["legacy_global_schedule_control", "per_sample_schedule_candidate"];
  assert.equal(source.rows.length, 12);
  const ids = [...new Set(source.rows.slice(0,6).map(r=>r.sampleId))];
  assert.equal(ids.length, 2);
  const seeds = [[20264008,20264108,20264208],[20264009,20264109,20264209]];
  const expected = arms.flatMap(arm=>ids.flatMap((sampleId,i)=>seeds[i].map(seed=>[arm,sampleId,seed])));
  assert.deepEqual(source.rows.map(r=>[r.arm,r.sampleId,r.seed]), expected, "sample/seed matrix changed");
  const rows = source.rows.slice(0,6).map((left,i)=>{
    const right=source.rows[i+6];
    assert.equal(left.split,"train"); assert.equal(right.split,"train");
    assert.equal(left.targetUsedForInitialization,false); assert.equal(right.targetUsedForInitialization,false);
    assert.deepEqual(left.baseline,right.baseline);
    const changes={};
    for(const metric of ["rgbMae","laplacianMae","phase4ResidualRmsAfterGlobalBiasRemoval"]) {
      const a=left.measurements.final[metric], b=right.measurements.final[metric];
      assert(typeof a==="number" && Number.isFinite(a) && a>=0 && typeof b==="number" && Number.isFinite(b) && b>=0);
      changes[metric]={control:a,candidate:b,delta:b-a};
    }
    return {sampleId:left.sampleId,seed:left.seed,changes};
  });
  return {rows,sceneCount:2,sampleSeedCount:6,purpose:"train_only_paired_timestep_diagnostic",
    allRgbImproved:rows.every(r=>r.changes.rgbMae.delta<0),
    allLaplacianImproved:rows.every(r=>r.changes.laplacianMae.delta<0),
    anyRgbRegression:rows.some(r=>r.changes.rgbMae.delta>0),
    anyLaplacianRegression:rows.some(r=>r.changes.laplacianMae.delta>0),
    anyPhaseRegression:rows.some(r=>r.changes.phase4ResidualRmsAfterGlobalBiasRemoval.delta>0),
    limitations:["All comparisons reuse two seen train scenes and six existing seeds.",
      "Laplacian error is not a semantic VisualJudge approval.",
      "This migrates frozen-result verification and bounded advice, not training dispatch, objective invention or release."]};
}

export const validate = context => phase(context, async request => {
  const result = loadPhase(context, "execute");
  assert.deepEqual(result.replay.sourceResult, request.sourceResult);
  const summary = summarizeTrainingComparison(boundJson(context.projectRoot, request.sourceResult), result.replay);
  return { status: "passed", artifact: persist(context.projectRoot, phaseFile(context, "validate"), summary) };
});

export const review = context => phase(context, async () => {
  const summary = loadPhase(context, "validate");
  return { status: "passed", artifact: persist(context.projectRoot, phaseFile(context, "review"), {
    scope: "diagnostic_evidence_review_not_visual_judge", summary, visualQualification: "not_assessed",
    automaticRepairAllowed: false, originalImagesRetained: true }) };
});

export function decideTrainingComparison(summary, evidence) {
  assert.equal(summary?.rows?.length, 6, "six verified paired rows required");
  for(const row of summary.rows) for(const metric of ["rgbMae","laplacianMae","phase4ResidualRmsAfterGlobalBiasRemoval"]) {
    const v=row.changes?.[metric];
    assert(v && typeof v.control==="number" && Number.isFinite(v.control) && v.control>=0 &&
      typeof v.candidate==="number" && Number.isFinite(v.candidate) && v.candidate>=0);
    assert.equal(v.delta,v.candidate-v.control,"forged delta");
  }
  const rgb=summary.rows.map(r=>r.changes.rgbMae.delta),lap=summary.rows.map(r=>r.changes.laplacianMae.delta),
    phase=summary.rows.map(r=>r.changes.phase4ResidualRmsAfterGlobalBiasRemoval.delta);
  const options=["candidate_improved_train_only","candidate_mixed_train_only","candidate_not_improved_train_only","inconclusive_train_only"];
  const improved=rgb.every(v=>v<0)&&lap.every(v=>v<0)&&phase.every(v=>v<=0);
  const notImproved=[...rgb,...lap,...phase].every(v=>v>=0);
  const mixed=[...rgb,...lap,...phase].some(v=>v>0);
  const option=improved?options[0]:notImproved?options[2]:mixed?options[1]:options[3];
  return {...adjudicateBoundedDecision({decisionSetId:"timestep-result-shadow",ruleVersion:"paired-direction-v1",
    optionIds:options,matchedOptionIds:[option],evidenceReferences:[evidence],evidenceComplete:true}),
    disposition:"advice_only_stop_at_scope_boundary",applied:false,nextMachineAction:null,
    stopReason:"Frozen result verification is migrated; no new training, checkpoint selection or capability release is dispatched."};
}

export const adjudicate = context => phase(context, async () => {
  const reviewValue = loadPhase(context, "review"), evidence = bind(context.projectRoot, phaseFile(context, "review"));
  return { status: "passed", artifact: persist(context.projectRoot, phaseFile(context, "adjudicate"), decideTrainingComparison(reviewValue.summary, evidence)) };
});

export const finalize = context => phase(context, async request => {
  const decision = loadPhase(context, "adjudicate"), reviewValue = loadPhase(context, "review");
  const artifact = persist(context.projectRoot, phaseFile(context, "finalize"), {
    schemaVersion: "ai-painter-training-result-shadow-result-v1", runId: request.identity,
    status: "training_result_shadow_completed_not_visual_qualified", executionState: "completed",
    sourceResult: request.sourceResult, summary: reviewValue.summary, decision,
    evidence: PHASES.slice(0, -1).map(p => bind(context.projectRoot, phaseFile(context, p))),
    gpuStarted: false, trainingStarted: false, optimizerSteps: 0, formalQualificationAllowed: false,
    migrationStatus: "shadow_validated_not_production_cutover", migratedFunctions: ["current_result_binding", "frozen_cpu_metric_replay", "independent_paired_comparison", "bounded_adjudication", "transactional_finalization"], recordedAtUtc: new Date().toISOString() });
  verifyBindings(context.projectRoot, request.inputReceipts);
  remainingMilliseconds(context, request);
  await register(context, request, artifact, false);
  return { status: "passed", artifact };
});
