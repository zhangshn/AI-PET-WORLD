import { DIAGNOSTIC_EVIDENCE_SOURCE, projectFile, boundJson, bind, verifyBindings, persist, retryTransientIo, validateLaunchSnapshot, heartbeat } from "./diagnostic-shadow-evidence.mjs";
export { projectFile, boundJson, retryTransientIo, validateLaunchSnapshot } from "./diagnostic-shadow-evidence.mjs";

import { DIAGNOSTIC_BUDGET_SOURCE, createDiagnosticProcessRunner, remainingDiagnosticMilliseconds } from "./diagnostic-shadow-budget.mjs";
// Fixed-mask local RGB attribution through the EXISTING six-phase runner.
// Current-registry source only. No training dispatch or capability release.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DIAGNOSTIC_PHASES as PHASES, diagnosticPhasePath as phaseFile,
  loadPassedDiagnosticPhase as loadPhase } from "./diagnostic-phase-ledger.mjs";
export { loadPhase };
import { readCurrentExecutionRegistry, prepareCurrentExecutionRegistryAdvance, finalizePreparedCurrentExecutionRegistryAdvance } from "../../src/server/ai-painter-current-execution-registry.mjs";
import { materializeAutonomousClosedLoopPackage } from "./ai-painter-autonomous-package-materializer-v1.mjs";
import { adjudicateBoundedDecision } from "./ai-painter-autonomous-package-decision-core-v3.mjs";

export const ADAPTER = "scripts/lib/ai-painter-rgb-composition-shadow-v1.mjs";
export const WORKER = "ml/ai-painter/scripts/diagnose_paired_rgb_composition.py";
export const NODE_TEST = "scripts/tests/test-ai-painter-rgb-composition-shadow.mjs";
export const PY_TEST = "ml/ai-painter/tests/test_paired_rgb_composition.py";
const LIMITS = Object.freeze({ wallSeconds: 420, cpuThreads: 4, optimizerSteps: 0,
  fixedSeedRollouts: 24, automaticRetries: 0, maxOutputMiB: 8 });
const processResult = createDiagnosticProcessRunner({ timeoutMs: 360000, maxOutputBytes: 8 * 1024 * 1024 });
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const bytes = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");






export function requestOf(context) {
  const matches = context.inputEvidence.filter(b => b.path === `${context.outputRoot}/diagnostic-request.json`);
  assert.equal(matches.length, 1, "one diagnostic request required");
  const request = boundJson(context.projectRoot, matches[0]);
  assert.equal(request.schemaVersion, "ai-painter-rgb-composition-shadow-request-v1");
  assert.equal(request.identity, context.packageIdentity);
  assert.equal(request.outputRoot, context.outputRoot);
  assert.equal(request.mode, "cpu_rgb_composition_attribution_no_repair_or_training");
  assert.deepEqual(request.limits, LIMITS, "shadow limits changed");
  return { request, requestBinding: matches[0] };
}

export function validatePredecessor(previous, registry) {
  assert.equal(previous.schemaVersion, "ai-painter-paired-sampling-shadow-result-v1", "current task is not the prerequisite sampling comparison");
  assert.equal(previous.executionState, "completed");
  assert.equal(previous.status, "paired_sampling_shadow_completed_not_visual_qualified");
  assert.equal(previous.runId, registry.runId);
}

export async function prepareRgbCompositionShadowPackage(root = process.cwd()) {
  const current = await readCurrentExecutionRegistry(root);
  assert(current.ok, "current registry unavailable; no historical fallback");
  assert.equal(current.registry.activeExecution, null, "another execution is active");
  const sourceCurrent = { path: current.registry.terminalEvidence.path, sha256: current.registry.terminalEvidence.sha256 };
  const previous = boundJson(root, sourceCurrent);
  validatePredecessor(previous, current.registry);
  const sourceSampling = previous.evidence.find(b => b.path === path.posix.dirname(sourceCurrent.path)+"/execute.json");
  assert(sourceSampling, "current sampling execute evidence missing");
  const sampled = boundJson(root, sourceSampling).replay;
  const sourceResult = previous.sourceResult;
  assert.deepEqual(sourceResult, {path: current.registry.latestTrainingTerminal.path, sha256: current.registry.latestTrainingTerminal.sha256});
  const source = boundJson(root, sourceResult);
  assert.equal(source.schemaVersion, "ai-painter-timestep-ab-result-v1", "current task is not the supported paired training result");
  assert.equal(source.executionState, "completed");
  assert.equal(source.status, "experiment_executed_not_visual_qualified");
  assert.equal(current.registry.latestTrainingTerminal.runId, source.runId, "source is not the current training terminal");
  assert.equal(source.optimizerSteps, 2000); assert.equal(source.checkpointReloadExact, true);
  assert.equal(sourceResult.path, `.runtime/ai-painter/learning-capacity-experiments/${source.runId}/result.json`);
  summarizePairedSampling(source, sampled, path.posix.dirname(sourceCurrent.path));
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
  const receipts = [...modelPackage.inputReceipts, sourceCurrent, sourceSampling, sourceResult, sourcePackage,
    ...previous.evidence, ...previous.summary.images, ...source.artifacts,
    bind(root,"scripts/lib/ai-painter-paired-sampling-shadow-v1.mjs"),
    bind(root,"ml/ai-painter/scripts/compare_decoder_adapted_sampling.py"),
    bind(root,"ml/ai-painter/scripts/diagnose_learning_capacity_layers.py"), ...files.map(f => bind(root, f))];
  verifyBindings(root, receipts);
  const inputReceipts = [...new Map(receipts.map(b => [b.path, b])).values()];
  const payload = { schemaVersion: "ai-painter-rgb-composition-shadow-request-v1",
    mode: "cpu_rgb_composition_attribution_no_repair_or_training", sourceCurrent, sourceSampling, sourceResult, sourcePackage,
    expectedPreviousRevision: current.registry.registryRevision, expectedPreviousSha256: current.registrySha256,
    latestTrainingRunId: current.registry.latestTrainingTerminal.runId,
    selectedRows: modelPackage.selectedRows, inputReceipts, limits: LIMITS };
  const identity = "rgb-composition-shadow-" + sha(bytes(payload));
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
    evidence: [bind(root, `${context.outputRoot}/diagnostic-request.json`), evidence].map((b, i) => ({ ...b, kind: `rgb_composition_shadow_${i}`, sha256Verified: true })) });
  const prepared = await prepareCurrentExecutionRegistryAdvance({ projectRoot: root, capabilityVersion: request.identity,
    packageId: request.identity, taskId: request.identity, runId: request.identity, taskKind: "cpu_rgb_composition_shadow",
    taskGoal: "Attribute local RGB error on both current checkpoints at 50 and 10 steps; fixed-mask CPU counterfactuals only",
    queueStatus: begin ? "running" : value.executionState, nextMachineAction: null, lifecycleStage: "isolated_implementation",
    executionState: begin ? "executing" : value.executionState, activity: begin ? "rgb_composition_shadow_running" : value.status,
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
      status: "rgb_composition_shadow_failed_closed", executionState: "failed_closed", runId: context.packageIdentity,
      phase: context.phase, error: String(error.stack ?? error), gpuStarted: false, trainingStarted: false,
      formalQualificationAllowed: false, recordedAtUtc: new Date().toISOString() });
    const current = await readCurrentExecutionRegistry(context.projectRoot);
    if (request && current.ok && current.registry.runId === request.identity && current.registry.activeExecution?.processId === process.pid) {
      await register(context, request, artifact, false);
    }
    return { status: "failed", failureKind: "evidence", failureCode: "rgb_composition_shadow_check_failed", artifact };
  } finally { clearInterval(timer); if (heartbeatInFlight) await heartbeatInFlight; }
}

export const preflight = context => phase(context, async request => {
  assert.equal(path.resolve(process.cwd()), context.projectRoot, "alignment checker requires project cwd");
  const nodeTests = await processResult(context.projectRoot, process.execPath, ["--test", NODE_TEST], Math.min(60000, remainingMilliseconds(context, request)));
  const pythonTests = await processResult(context.projectRoot, python(context.projectRoot), ["-m", "unittest", "discover",
    "-s", "ml/ai-painter/tests", "-p", path.basename(PY_TEST), "-v"], Math.min(60000, remainingMilliseconds(context, request)));
  const artifact = persist(context.projectRoot, phaseFile(context, "preflight"), { status: "rgb_composition_shadow_preflight_passed",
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


import { summarizePairedSampling } from "./ai-painter-paired-sampling-shadow-v1.mjs";
const ARMS=["legacy_global_schedule_control","per_sample_schedule_candidate"];
const METRICS=["rgbMae","laplacianMae","edgeMae","phase4ResidualRmsAfterGlobalBiasRemoval"];
const HEADS=["terrain_path_ground","object_footprints","object_tree","object_rock","object_vegetation"];
function number(v,nonnegative=true){assert(typeof v==="number"&&Number.isFinite(v)&&(!nonnegative||v>=0),"invalid numeric evidence");return v;}
function stats(values){values.forEach(v=>number(v,false));return {improvedCount:values.filter(v=>v<0).length,
  worseCount:values.filter(v=>v>0).length,equalCount:values.filter(v=>v===0).length,changeRange:[Math.min(...values),Math.max(...values)]};}
export function checkAttribution(a, measured) {
  assert.equal(a.compositorEquationExact,true);assert.equal(a.outsideChangeMax,0);
  assert.equal(a.counterfactualApplied,false);assert.equal(a.semanticQualification,false);
  assert(number(a.additiveRgbMaxError)<2e-7);assert(number(a.mseAccountingError)<1e-8);assert(number(a.partitionError)<1e-8);
  number(a.mseChange,false);number(a.absoluteRgbErrorSumChange,false);
  assert.deepEqual(Object.keys(a.heads),HEADS);
  for(const metric of METRICS){
    number(a.base[metric]);number(a.final[metric]);
    if(measured){assert.equal(a.final[metric],measured.final[metric]);if(metric!=="edgeMae")assert.equal(a.base[metric],measured.base[metric]);}
  }
  for(const h of Object.values(a.heads)){
    for(const metric of METRICS)number(h.replaceWithBase[metric]);
    number(h.symmetricMseChangeContribution,false);
    number(h.exclusivePixelWeight);number(h.overlapPixelWeight);
    for(const field of ["proposal","base","final"]){
      const r=h[field];assert(number(r.pixelWeight)>0);number(r.rgbMae);number(r.absoluteRgbErrorSum);
      assert(Math.abs(r.rgbMae*3*r.pixelWeight-r.absoluteRgbErrorSum)<1e-8);
    }
    assert.equal(h.proposal.pixelWeight,h.base.pixelWeight);assert.equal(h.base.pixelWeight,h.final.pixelWeight);
    assert(Math.abs(h.exclusivePixelWeight+h.overlapPixelWeight-h.base.pixelWeight)<1e-8);
  }
  assert(Math.abs(Object.values(a.heads).reduce((t,h)=>t+h.symmetricMseChangeContribution,0)-a.mseChange)<1e-8);
  assert.deepEqual(Object.keys(a.regions),["uncovered","coveredInterior","coveredBoundary","overlap","singleResponsibility"]);
  for(const pair of Object.values(a.regions))for(const r of Object.values(pair)){
    number(r.pixelWeight);number(r.absoluteRgbErrorSum);
    if(r.pixelWeight===0)assert.equal(r.rgbMae,null);
    else {number(r.rgbMae);assert(Math.abs(r.rgbMae*3*r.pixelWeight-r.absoluteRgbErrorSum)<1e-8);}
  }
  for(const pair of Object.values(a.regions))assert.equal(pair.base.pixelWeight,pair.final.pixelWeight);
  const partition=["uncovered","coveredInterior","coveredBoundary"];
  assert.equal(partition.reduce((t,k)=>t+a.regions[k].base.pixelWeight,0),256*192);
  assert.deepEqual(a.regions.uncovered.base,a.regions.uncovered.final,"uncovered region changed");
  const change=partition.reduce((t,k)=>t+a.regions[k].final.absoluteRgbErrorSum-a.regions[k].base.absoluteRgbErrorSum,0);
  assert(Math.abs(change-a.absoluteRgbErrorSumChange)<1e-8);
  for(const side of ["base","final"]){
    const mae=partition.reduce((t,k)=>t+a.regions[k][side].absoluteRgbErrorSum,0)/(3*256*192);
    assert(Math.abs(mae-a[side].rgbMae)<1e-7,"regional and global RGB error disagree");
  }
}
export function summarizeRgbComposition(sampled,replay) {
  assert.equal(replay.schemaVersion,"ai-painter-paired-rgb-composition-v1");
  assert.equal(replay.status,"composition_attribution_completed_not_qualified");
  for(const [k,v] of Object.entries({fixedSeedRollouts:24,cachedTrainingInputReplays:2,sourcePngPixelsReproduced:26,
    imagesWritten:0,checkpointsWritten:0,optimizerSteps:0,cudaInitialized:false,modelAndNormalizationUnchanged:true}))assert.equal(replay[k],v);
  const expected=sampled.rows.filter(r=>[50,10].includes(r.steps));
  assert.equal(expected.length,24);assert.equal(replay.rows.length,24);assert.equal(replay.trainingControls.length,2);
  assert.deepEqual(replay.rows.map(r=>[r.arm,r.sampleId,r.seed,r.steps]),expected.map(r=>[r.arm,r.sampleId,r.seed,r.steps]));
  for(let i=0;i<24;i++){
    const r=replay.rows[i],e=expected[i];
    assert.equal(r.split,"train");assert.equal(r.targetUsedForInitialization,false);assert.equal(r.fullEndpoint,true);assert.equal(r.baselineExact,true);
    assert.deepEqual(r.measurements,e.measurements);assert.deepEqual(r.image,e.image);assert.equal(r.noiseStateSha256,e.noiseStateSha256);
    checkAttribution(r.attribution,r.measurements);
  }
  const sampleIds=[...new Set(expected.map(r=>r.sampleId))];assert.equal(sampleIds.length,2);
  assert.deepEqual(replay.trainingControls.map(r=>r.sampleId),sampleIds);
  for(const r of replay.trainingControls){
    assert.equal(r.split,"train");assert.equal(r.purpose,"actual_head_fit_input_replay_not_new_generation");assert.equal(r.baselineExact,true);
    checkAttribution(r.attribution);
  }
  const groups={};
  for(const arm of ARMS){
    groups[arm]={};
    for(const steps of [50,10]){
      const rows=replay.rows.filter(r=>r.arm===arm&&r.steps===steps);assert.equal(rows.length,6);
      const total=Object.fromEntries(METRICS.map(k=>[k,stats(rows.map(r=>r.attribution.final[k]-r.attribution.base[k]))]));
      const heads={};
      for(const head of HEADS){
        heads[head]={
          proposalVsBaseRegionRgb:stats(rows.map(r=>r.attribution.heads[head].proposal.rgbMae-r.attribution.heads[head].base.rgbMae)),
          replaceWithBaseVsFinal:Object.fromEntries(METRICS.map(k=>[k,stats(rows.map(r=>r.attribution.heads[head].replaceWithBase[k]-r.attribution.final[k]))])),
          symmetricMseContribution:stats(rows.map(r=>r.attribution.heads[head].symmetricMseChangeContribution))};
      }
      const regions=Object.fromEntries(["coveredInterior","coveredBoundary","overlap","singleResponsibility"].map(k=>[k,{
        pixelWeightRange:[Math.min(...rows.map(r=>r.attribution.regions[k].base.pixelWeight)),Math.max(...rows.map(r=>r.attribution.regions[k].base.pixelWeight))],
        absoluteRgbErrorSumChange:stats(rows.map(r=>r.attribution.regions[k].final.absoluteRgbErrorSum-r.attribution.regions[k].base.absoluteRgbErrorSum))}]));
      groups[arm][String(steps)]={compositionVsBase:total,heads,regions};
    }
  }
  return {rowsChecked:24,cachedTrainingControlsChecked:2,pngBaselinesExact:26,groups,trainingControls:replay.trainingControls,
    modelChanged:false,headBypassApplied:false,formalVisualQualification:false,limitations:replay.limitations};
}
export const validate = context => phase(context, async request => {
  const replay=loadPhase(context,"execute").replay;
  for(const key of ["sourceResult","sourcePackage","sourceSampling"])assert.deepEqual(replay[key],request[key]);
  assert.equal(replay.inputBindingsReverified,request.inputReceipts.length);
  const sampled=boundJson(context.projectRoot,request.sourceSampling).replay;
  const summary=summarizeRgbComposition(sampled,replay);
  verifyBindings(context.projectRoot,[...replay.rows.map(r=>r.image),...replay.trainingControls.flatMap(r=>[r.sourceTensor,r.sourceImage])]);
  return {status:"passed",artifact:persist(context.projectRoot,phaseFile(context,"validate"),summary)};
});
export const review = context => phase(context, async () => {
  return {status:"passed",artifact:persist(context.projectRoot,phaseFile(context,"review"),{
    scope:"diagnostic_evidence_review_not_visual_judge",summary:loadPhase(context,"validate"),visualQualification:"not_assessed",
    automaticRepairAllowed:false,originalImagesRetained:true})};
});
export function decideRgbComposition(summary,evidence){
  assert.equal(summary.rowsChecked,24);assert.equal(summary.pngBaselinesExact,26);
  assert.equal(summary.formalVisualQualification,false);assert.equal(summary.headBypassApplied,false);
  assert.deepEqual(Object.keys(summary.groups),ARMS);
  for(const arm of ARMS){
    assert.deepEqual(Object.keys(summary.groups[arm]).sort(),["10","50"]);
    for(const group of Object.values(summary.groups[arm])){
      assert.deepEqual(Object.keys(group.heads),HEADS);
      const values=[...Object.values(group.compositionVsBase),...Object.values(group.heads).flatMap(h=>
        [h.proposalVsBaseRegionRgb,h.symmetricMseContribution,...Object.values(h.replaceWithBaseVsFinal)])];
      for(const value of values){
        for(const key of ["improvedCount","worseCount","equalCount"])assert(Number.isInteger(value[key])&&value[key]>=0&&value[key]<=6);
        assert.equal(value.improvedCount+value.worseCount+value.equalCount,6);
      }
    }
  }
  const candidates=HEADS.filter(h=>ARMS.every(arm=>[50,10].every(n=>{
    const g=summary.groups[arm][String(n)].heads[h];
    return g.proposalVsBaseRegionRgb.worseCount===6&&g.replaceWithBaseVsFinal.rgbMae.improvedCount===6;
  })));
  const options=["consistent_local_rgb_regression_identified","mixed_local_rgb_effect"];
  return {...adjudicateBoundedDecision({decisionSetId:"rgb-composition-shadow",ruleVersion:"fixed-mask-all-arms-all-seeds-v1",
    optionIds:options,matchedOptionIds:[candidates.length?options[0]:options[1]],evidenceReferences:[evidence],evidenceComplete:true}),
    consistentlyRegressingHeads:candidates,disposition:"local_rgb_diagnostic_only_no_bypass_or_retraining",
    applied:false,nextMachineAction:null,uniqueRootCauseProven:false,
    stopReason:"Metric attribution does not authorize head removal, weight changes or qualification."};
}
export const adjudicate = context => phase(context, async () => {
  const value=loadPhase(context,"review"),evidence=bind(context.projectRoot,phaseFile(context,"review"));
  return {status:"passed",artifact:persist(context.projectRoot,phaseFile(context,"adjudicate"),decideRgbComposition(value.summary,evidence))};
});
export const finalize = context => phase(context, async request => {
  const decision=loadPhase(context,"adjudicate"),reviewValue=loadPhase(context,"review");
  const artifact=persist(context.projectRoot,phaseFile(context,"finalize"),{
    schemaVersion:"ai-painter-rgb-composition-shadow-result-v1",runId:request.identity,
    status:"rgb_composition_shadow_completed_not_visual_qualified",executionState:"completed",
    sourceCurrent:request.sourceCurrent,sourceSampling:request.sourceSampling,sourceResult:request.sourceResult,
    summary:reviewValue.summary,decision,evidence:PHASES.slice(0,-1).map(p=>bind(context.projectRoot,phaseFile(context,p))),
    gpuStarted:false,trainingStarted:false,optimizerSteps:0,formalQualificationAllowed:false,
    migrationStatus:"shadow_validated_not_production_cutover",
    migratedFunctions:["current_result_binding","fixed_mask_rgb_attribution","exact_training_input_replay","independent_numeric_review","transactional_finalization"],
    recordedAtUtc:new Date().toISOString()});
  verifyBindings(context.projectRoot,request.inputReceipts);remainingMilliseconds(context,request);
  await register(context,request,artifact,false);return {status:"passed",artifact};
});
