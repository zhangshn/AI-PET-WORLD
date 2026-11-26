import { DIAGNOSTIC_EVIDENCE_SOURCE, projectFile, boundJson, bind, verifyBindings, persist, retryTransientIo, validateLaunchSnapshot, heartbeat } from "./diagnostic-shadow-evidence.mjs";
export { projectFile, boundJson, retryTransientIo, validateLaunchSnapshot } from "./diagnostic-shadow-evidence.mjs";

import { DIAGNOSTIC_BUDGET_SOURCE, createDiagnosticProcessRunner, remainingDiagnosticMilliseconds } from "./diagnostic-shadow-budget.mjs";
// Paired sampling grids through the EXISTING six-phase runner.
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

export const ADAPTER = "scripts/lib/ai-painter-paired-sampling-shadow-v1.mjs";
export const WORKER = "ml/ai-painter/scripts/compare_paired_sampling_grids.py";
export const NODE_TEST = "scripts/tests/test-ai-painter-paired-sampling-shadow.mjs";
export const PY_TEST = "ml/ai-painter/tests/test_paired_sampling_grids.py";
const LIMITS = Object.freeze({ wallSeconds: 420, cpuThreads: 4, optimizerSteps: 0,
  fixedSeedRollouts: 36, automaticRetries: 0, maxOutputMiB: 8 });
const processResult = createDiagnosticProcessRunner({ timeoutMs: 360000, maxOutputBytes: 1024 * 1024 });
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const bytes = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");






export function requestOf(context) {
  const matches = context.inputEvidence.filter(b => b.path === `${context.outputRoot}/diagnostic-request.json`);
  assert.equal(matches.length, 1, "one diagnostic request required");
  const request = boundJson(context.projectRoot, matches[0]);
  assert.equal(request.schemaVersion, "ai-painter-paired-sampling-shadow-request-v1");
  assert.equal(request.identity, context.packageIdentity);
  assert.equal(request.outputRoot, context.outputRoot);
  assert.equal(request.mode, "cpu_paired_sampling_grids_no_training_or_release");
  assert.deepEqual(request.limits, LIMITS, "shadow limits changed");
  return { request, requestBinding: matches[0] };
}

export async function preparePairedSamplingShadowPackage(root = process.cwd()) {
  const current = await readCurrentExecutionRegistry(root);
  assert(current.ok, "current registry unavailable; no historical fallback");
  assert.equal(current.registry.activeExecution, null, "another execution is active");
  const sourceCurrent = { path: current.registry.terminalEvidence.path, sha256: current.registry.terminalEvidence.sha256 };
  const previous = boundJson(root, sourceCurrent);
  assert.equal(previous.schemaVersion, "ai-painter-periodic-layer-shadow-result-v1", "current task is not the prerequisite layer diagnosis");
  assert.equal(previous.executionState, "completed");
  assert.equal(previous.status, "periodic_layer_shadow_completed_not_visual_qualified");
  assert.equal(previous.runId, current.registry.runId);
  const sourceResult = previous.sourceResult;
  assert.deepEqual(sourceResult, {path: current.registry.latestTrainingTerminal.path, sha256: current.registry.latestTrainingTerminal.sha256});
  const source = boundJson(root, sourceResult);
  assert.equal(source.schemaVersion, "ai-painter-timestep-ab-result-v1", "current task is not the supported paired training result");
  assert.equal(source.executionState, "completed");
  assert.equal(source.status, "experiment_executed_not_visual_qualified");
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
    "src/server/ai-painter-current-execution-registry.mjs", "package-lock.json",
    "scripts/lib/ai-painter-training-result-shadow-v1.mjs", "ml/ai-painter/scripts/verify_timestep_experiment_replay.py"];
  const receipts = [...modelPackage.inputReceipts, sourceCurrent, sourceResult, sourcePackage, ...source.artifacts, ...files.map(f => bind(root, f))];
  verifyBindings(root, receipts);
  const inputReceipts = [...new Map(receipts.map(b => [b.path, b])).values()];
  const payload = { schemaVersion: "ai-painter-paired-sampling-shadow-request-v1",
    mode: "cpu_paired_sampling_grids_no_training_or_release", sourceCurrent, sourceResult, sourcePackage,
    expectedPreviousRevision: current.registry.registryRevision, expectedPreviousSha256: current.registrySha256,
    latestTrainingRunId: current.registry.latestTrainingTerminal.runId,
    selectedRows: modelPackage.selectedRows, inputReceipts, limits: LIMITS };
  const identity = "paired-sampling-shadow-" + sha(bytes(payload));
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
    evidence: [bind(root, `${context.outputRoot}/diagnostic-request.json`), evidence].map((b, i) => ({ ...b, kind: `paired_sampling_shadow_${i}`, sha256Verified: true })) });
  const prepared = await prepareCurrentExecutionRegistryAdvance({ projectRoot: root, capabilityVersion: request.identity,
    packageId: request.identity, taskId: request.identity, runId: request.identity, taskKind: "cpu_paired_sampling_shadow",
    taskGoal: "Compare 50, 25 and 10 complete sampling grids on both current frozen checkpoints; no selection or training",
    queueStatus: begin ? "running" : value.executionState, nextMachineAction: null, lifecycleStage: "isolated_implementation",
    executionState: begin ? "executing" : value.executionState, activity: begin ? "paired_sampling_shadow_running" : value.status,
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
      status: "paired_sampling_shadow_failed_closed", executionState: "failed_closed", runId: context.packageIdentity,
      phase: context.phase, error: String(error.stack ?? error), gpuStarted: false, trainingStarted: false,
      formalQualificationAllowed: false, recordedAtUtc: new Date().toISOString() });
    const current = await readCurrentExecutionRegistry(context.projectRoot);
    if (request && current.ok && current.registry.runId === request.identity && current.registry.activeExecution?.processId === process.pid) {
      await register(context, request, artifact, false);
    }
    return { status: "failed", failureKind: "evidence", failureCode: "paired_sampling_shadow_check_failed", artifact };
  } finally { clearInterval(timer); if (heartbeatInFlight) await heartbeatInFlight; }
}

export const preflight = context => phase(context, async request => {
  assert.equal(path.resolve(process.cwd()), context.projectRoot, "alignment checker requires project cwd");
  const nodeTests = await processResult(context.projectRoot, process.execPath, ["--test", NODE_TEST], Math.min(60000, remainingMilliseconds(context, request)));
  const pythonTests = await processResult(context.projectRoot, python(context.projectRoot), ["-m", "unittest", "discover",
    "-s", "ml/ai-painter/tests", "-p", path.basename(PY_TEST), "-v"], Math.min(60000, remainingMilliseconds(context, request)));
  const artifact = persist(context.projectRoot, phaseFile(context, "preflight"), { status: "paired_sampling_shadow_preflight_passed",
    executionState: "completed", nodeTests, pythonTests, mode: request.mode });
  await register(context, request, artifact, true);
  return { status: "passed", artifact };
});

export const execute = context => phase(context, async request => {
  const result = await processResult(context.projectRoot, python(context.projectRoot), [WORKER,
    "--request", `${context.outputRoot}/diagnostic-request.json`, "--request-sha256",
    bind(context.projectRoot,`${context.outputRoot}/diagnostic-request.json`).sha256],
    Math.min(360000, remainingMilliseconds(context, request)));
  const replay = JSON.parse(result.stdout);
  const artifact = persist(context.projectRoot, phaseFile(context, "execute"), { replay });
  return { status: "passed", artifact };
});

import { summarizeTrainingComparison } from "./ai-painter-training-result-shadow-v1.mjs";
const ARMS=["legacy_global_schedule_control","per_sample_schedule_candidate"];
const STEPS=[50,25,10];
const METRICS=["rgbMae","laplacianMae","edgeMae","phase4ResidualRmsAfterGlobalBiasRemoval"];
const HEADS=["terrain_path_ground","object_footprints","object_tree","object_rock","object_vegetation"];
function finite(v){assert(typeof v==="number"&&Number.isFinite(v)&&v>=0,"invalid nonnegative metric");return v;}
export function summarizePairedSampling(source,replay,outputRoot) {
  summarizeTrainingComparison(source,replay.baselineReplay);
  assert.equal(replay.schemaVersion,"ai-painter-paired-sampling-comparison-v1");
  assert.equal(replay.status,"sampling_comparison_completed_not_qualified");
  for(const [k,v] of Object.entries({fixedSeedRollouts:36,imagesWritten:24,checkpointsWritten:0,
    optimizerSteps:0,cudaInitialized:false,modelAndNormalizationUnchanged:true,sourcePngPixelsReproduced:12}))assert.equal(replay[k],v);
  assert.equal(replay.rows.length,36);assert.equal(replay.images.length,24);
  const expected=source.rows.flatMap(r=>STEPS.map(steps=>[r.arm,r.sampleId,r.seed,steps]));
  assert.deepEqual(replay.rows.map(r=>[r.arm,r.sampleId,r.seed,r.steps]),expected);
  const imagePaths=new Set();
  for(let i=0;i<36;i++){
    const row=replay.rows[i],baseline=source.rows[Math.floor(i/3)];
    assert.equal(row.split,"train");assert.equal(row.targetUsedForInitialization,false);assert.equal(row.fullEndpoint,true);
    assert(/^[a-f0-9]{64}$/.test(row.noiseStateSha256));
    assert.equal(row.noiseStateSha256,replay.rows[i-i%3].noiseStateSha256);
    if(i>=18)assert.equal(row.noiseStateSha256,replay.rows[i-18].noiseStateSha256);
    for(const metric of METRICS)finite(row.measurements.final[metric]);
    for(const name of HEADS){
      finite(row.measurements.semanticRegions[name].rgbMae);
      assert.equal(row.measurements.semanticRegions[name].pixelWeight,baseline.measurements.semanticRegions[name].pixelWeight);
    }
    assert.equal(row.measurements.outsideCoverageMaxAbsoluteChange,0);
    assert.equal(row.measurements.coverageFraction,baseline.measurements.coverageFraction);
    const sampleIndex=Math.floor((i%18)/9),seedIndex=Math.floor((i%9)/3);
    if(row.steps===50){
      assert.equal(row.baselinePixelsAndMeasurementsExact,true);
      assert.deepEqual(row.measurements,baseline.measurements);
      const expectedPath=path.posix.dirname(replay.sourceResult.path)+"/"+row.arm+"-"+sampleIndex+"-"+seedIndex+".png";
      assert.equal(row.image.path,expectedPath);
      assert(source.artifacts.some(b=>b.path===row.image.path&&b.sha256===row.image.sha256));
    }else{
      assert.equal(row.baselinePixelsAndMeasurementsExact,false);
      assert.equal(row.image.path,outputRoot+"/"+row.arm+"-"+row.steps+"-"+sampleIndex+"-"+seedIndex+".png");
      assert(/^[a-f0-9]{64}$/.test(row.image.sha256));
      assert(replay.images.some(b=>b.path===row.image.path&&b.sha256===row.image.sha256));
      assert(!imagePaths.has(row.image.path));imagePaths.add(row.image.path);
    }
  }
  assert.equal(imagePaths.size,24);assert.equal(new Set(replay.images.map(b=>b.path)).size,24);
  const groups={};
  for(const arm of ARMS){
    groups[arm]={};
    const rows=replay.rows.filter(r=>r.arm===arm);assert.equal(rows.length,18);
    for(const steps of [25,10]){
      const stats={};
      for(const metric of [...METRICS,...HEADS]){
        const value=r=>METRICS.includes(metric)?r.measurements.final[metric]:r.measurements.semanticRegions[metric].rgbMae;
        const pairs=Array.from({length:6},(_,i)=>[value(rows[i*3]),value(rows[i*3+STEPS.indexOf(steps)])]);
        const changes=pairs.map(([a,b])=>b-a),pct=pairs.every(([a])=>a>0)?pairs.map(([a,b])=>(a-b)/a*100):null;
        stats[metric]={improvedCount:changes.filter(v=>v<0).length,worseCount:changes.filter(v=>v>0).length,
          equalCount:changes.filter(v=>v===0).length,absoluteChangeRange:[Math.min(...changes),Math.max(...changes)],
          relativeReductionPercentRange:pct?[Math.min(...pct),Math.max(...pct)]:null};
      }
      groups[arm][String(steps)]=stats;
    }
  }
  const calculated={comparedWithOwn50Steps:groups,checkpointSelected:false,samplerSelected:false,rootCauseProven:false,formalVisualQualification:false};
  assert.deepEqual(calculated,replay.summary,"independent sampling summary mismatch");
  return {...calculated,images:replay.images,rowsChecked:36,pngBaselinesExact:12,limitations:replay.limitations};
}

export const validate = context => phase(context, async request => {
  const result = loadPhase(context, "execute");
  assert.deepEqual(result.replay.sourceResult, request.sourceResult);
  assert.deepEqual(result.replay.sourcePackage,request.sourcePackage);
  verifyBindings(context.projectRoot,result.replay.images);
  const summary = summarizePairedSampling(boundJson(context.projectRoot, request.sourceResult), result.replay, context.outputRoot);
  return { status: "passed", artifact: persist(context.projectRoot, phaseFile(context, "validate"), summary) };
});

export const review = context => phase(context, async () => {
  const summary = loadPhase(context, "validate");
  return { status: "passed", artifact: persist(context.projectRoot, phaseFile(context, "review"), {
    scope: "diagnostic_evidence_review_not_visual_judge", summary, visualQualification: "not_assessed",
    automaticRepairAllowed: false, originalImagesRetained: true }) };
});

export function decidePairedSampling(summary,evidence) {
  assert.equal(summary.rowsChecked,36);assert.equal(summary.pngBaselinesExact,12);
  assert.equal(summary.samplerSelected,false);assert.equal(summary.checkpointSelected,false);assert.equal(summary.formalVisualQualification,false);
  const stats=[];
  assert.deepEqual(Object.keys(summary.comparedWithOwn50Steps).sort(),[...ARMS].sort());
  for(const arm of ARMS) {
    assert.deepEqual(Object.keys(summary.comparedWithOwn50Steps[arm]).sort(),["10","25"]);
    for(const steps of ["25","10"]){
      const m=summary.comparedWithOwn50Steps[arm][steps];
      assert.deepEqual(Object.keys(m).sort(),[...METRICS,...HEADS].sort());
      for(const value of Object.values(m)){
        for(const k of ["improvedCount","worseCount","equalCount"])assert(Number.isInteger(value[k])&&value[k]>=0&&value[k]<=6);
        assert.equal(value.improvedCount+value.worseCount+value.equalCount,6);stats.push(value);
      }
    }
  }
  const options=["short_grids_reduce_recorded_errors","mixed_short_grid_effect","short_grids_not_improved"];
  const option=stats.every(s=>s.improvedCount===6)?options[0]:stats.some(s=>s.improvedCount>0)?options[1]:options[2];
  return {...adjudicateBoundedDecision({decisionSetId:"paired-sampling-shadow",ruleVersion:"all-seed-all-metric-directions-v1",
    optionIds:options,matchedOptionIds:[option],evidenceReferences:[evidence],evidenceComplete:true}),
    disposition:"sampling_evidence_only_no_automatic_selection",applied:false,nextMachineAction:null,uniqueRootCauseProven:false,
    stopReason:"Shorter-grid comparisons do not select a sampler, qualify a model, or authorize more training."};
}

export const adjudicate = context => phase(context, async () => {
  const reviewValue = loadPhase(context, "review"), evidence = bind(context.projectRoot, phaseFile(context, "review"));
  return { status: "passed", artifact: persist(context.projectRoot, phaseFile(context, "adjudicate"), decidePairedSampling(reviewValue.summary, evidence)) };
});

export const finalize = context => phase(context, async request => {
  const decision = loadPhase(context, "adjudicate"), reviewValue = loadPhase(context, "review");
  verifyBindings(context.projectRoot, reviewValue.summary.images);
  const artifact = persist(context.projectRoot, phaseFile(context, "finalize"), {
    schemaVersion: "ai-painter-paired-sampling-shadow-result-v1", runId: request.identity,
    status: "paired_sampling_shadow_completed_not_visual_qualified", executionState: "completed",
    sourceCurrent: request.sourceCurrent, sourceResult: request.sourceResult, summary: reviewValue.summary, decision,
    evidence: PHASES.slice(0, -1).map(p => bind(context.projectRoot, phaseFile(context, p))),
    gpuStarted: false, trainingStarted: false, optimizerSteps: 0, formalQualificationAllowed: false,
    migrationStatus: "shadow_validated_not_production_cutover", migratedFunctions: ["current_result_binding", "frozen_sampling_grid_comparison", "exact_source_png_replay", "independent_all_seed_metric_comparison", "bounded_sampling_advice", "transactional_finalization"], recordedAtUtc: new Date().toISOString() });
  verifyBindings(context.projectRoot, request.inputReceipts);
  remainingMilliseconds(context, request);
  await register(context, request, artifact, false);
  return { status: "passed", artifact };
});
