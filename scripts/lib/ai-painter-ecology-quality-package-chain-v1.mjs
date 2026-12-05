import {buildEcologyCandidate} from './ecology-quality-plan-builders.mjs';
import {managedRegistryFixtureProgramRoles} from './cpu-negative-input-inspector.mjs';
// Own diagnostic plan/package adapter; neutral IO shares the existing budget.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';

import {projectRoot,physicalRuntimeRoot} from './ai-pet-world-storage.mjs';
import * as io from './ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs';
import {CAPABILITY,PLAN_SCHEMA,EXECUTION_PROFILE,OUTPUT_ROOT,SPECIFICATION,CANDIDATE,MODEL_REFERENCE,FROZEN_PLAN,
 binding,deriveConfiguration,validate,validateTerminal,validateCompleted} from './ai-painter-ecology-quality-registration-v1.mjs';
export {CAPABILITY,PLAN_SCHEMA,EXECUTION_PROFILE,SPECIFICATION,CANDIDATE,MODEL_REFERENCE,FROZEN_PLAN,deriveConfiguration,validateTerminal,validateCompleted};
export const ADAPTER='scripts/run-ai-painter-ecology-quality-v1.mjs';
export const sha=io.sha,withOutputBudget=io.withOutputBudget,directoryBytes=io.directoryBytes;
export const ROLES={
 evidenceReader:'ml/ai-painter/scripts/ecology_evidence_io.py',
 nativeStreamReader:'scripts/lib/ai-painter-owned-worker-stream.mjs',
 qualityReviewPhases:'scripts/lib/ai-painter-review-runner.mjs',
 ecologyQualityPlanBuilder:'scripts/lib/ecology-quality-plan-builders.mjs',
 cpuNegativeInputInspector:'scripts/lib/cpu-negative-input-inspector.mjs',
adapter:ADAPTER,packageChain:'scripts/lib/ai-painter-ecology-quality-package-chain-v1.mjs',
 worker:'ml/ai-painter/scripts/painter_stage4_ecology_quality_worker_v1.py',
 gpuQualifier:'ml/ai-painter/scripts/qualify_stage4_ecology_quality_gpu_v1.py',
 executionAuth:'ml/ai-painter/scripts/ecology_quality_auth_v1.py',
 registration:'scripts/lib/ai-painter-ecology-quality-registration-v1.mjs',
 nativeRunner:'scripts/lib/ai-painter-ecology-quality-owned-native-v1.mjs',
 cpuHarness:'ml/ai-painter/tests/test_ecology_quality_execution_cpu.py',
 entryTests:'scripts/tests/ai-painter-ecology-quality-entry.test.mjs',
 capture:'ml/ai-painter/src/ai_painter/complete_world/ecology_regime_gradient_failure_capture.py',
 captureTests:'ml/ai-painter/tests/test_ecology_regime_gradient_failure_capture_cpu.py',
 loop:'ml/ai-painter/scripts/painter_stage4_ecology_quality_lifecycle_v1.py',
 loopTests:'ml/ai-painter/tests/test_ecology_quality_lifecycle_cpu.py',
 trainingProfile:'ml/ai-painter/scripts/painter_stage4_ecology_regime_training_profile.py',
 checkpointMetadataSource:'ml/ai-painter/src/ai_painter/complete_world/checkpoint_metadata.py',
 managedCheckpoint:'ml/ai-painter/src/ai_painter/complete_world/ecology_quality_checkpoint_v1.py',
 ranking:'ml/ai-painter/scripts/ecology_quality_ranking_v1.py',
 checkpointTests:'ml/ai-painter/tests/test_ecology_quality_checkpoint_cpu.py',
 reviewWorker:'ml/ai-painter/scripts/review_stage4_ecology_quality_cpu_v1.py',
 reviewDriver:'scripts/run-ai-painter-ecology-quality-review-v1.mjs',
 reviewTests:'ml/ai-painter/tests/test_ecology_quality_review_cpu.py',
 diagnosticLoop:'ml/ai-painter/scripts/painter_stage4_ecology_regime_failure_capture.py',
 diagnosticLoopTests:'ml/ai-painter/tests/test_ecology_regime_failure_capture_cpu.py',
 localControl:'scripts/run-ai-painter-local-control-v1.mjs',
 localPrepareEntry:'scripts/run-ai-painter-local-control-v2.mjs',
 localPrepare:'scripts/lib/ai-painter-local-prepare-v1.mjs',
 stopNativeControl:'scripts/lib/ai-painter-owned-stop-native-control-v1.mjs',
 stopRequest:'scripts/lib/ai-painter-owned-stop-request-v1.mjs',
 stopExecutionBridge:'scripts/lib/ai-painter-owned-stop-execution-bridge-v1.mjs',
 stopHandoff:'scripts/lib/ai-painter-owned-stop-handoff-v1.mjs',
 operatorSession:'src/server/ai-console-control/operator-session.ts',
 backgroundLauncher:'scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs',
 storageMapping:'scripts/lib/ai-pet-world-storage.mjs',
 exactlyOnceSpawn:'scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs'};
// Additional v2 entry dependencies, not historical model-source roles.
export const LOCAL_DEPLOYMENT_DEPENDENCY_ROLES=Object.freeze({
 localOperatorDeploymentManifest:'node_modules/@next/env/package.json',
 localOperatorDeploymentLoader:'node_modules/@next/env/dist/index.js'});
const PHASES=['preflight','execute','validate','review','adjudicate','finalize'];
const stable=io.createRuntimeRootValidator(projectRoot,physicalRuntimeRoot);
const inputReader=io.createRuntimeInputReader({binding,stable});
const id=s=>[String(s.dev),String(s.ino)].join(':');



export function runtimeIdentity(root){
 stable(root);
 return {python:io.runtimeExecutableIdentity(path.resolve(root,'ml/ai-painter/.venv/Scripts/python.exe')),
  node:io.runtimeExecutableIdentity(process.execPath)};
}

export function inside(root,logical){return inputReader.inside(root,logical);}
export function read(root,b){return inputReader.read(root,b);}
export function json(root,b){const raw=read(root,b);assert.ok(raw.length<=2097152);return JSON.parse(raw.toString('utf8'));}
export function bind(root,logical){const data=fs.readFileSync(inside(root,logical)),b={path:logical,sha256:sha(data)};read(root,b);return b;}
export function write(root,logical,value){
 inside(root,logical);const result=io.write(root,logical,value);read(root,result);return result;
}
export function finalProgramBindings(root){
 const frozen=json(root,FROZEN_PLAN).programBindings;assert.equal(Object.keys(frozen).length,179);
 const programs=Object.fromEntries(Object.entries(frozen).map(([role,b])=>{read(root,b);return ['frozen-'+role,b]}));
 for(const [role,p]of Object.entries(ROLES))programs[role]=bind(root,p);
 const fixtureRoles=managedRegistryFixtureProgramRoles(read(root,programs.entryTests));
 for(const [role,p]of Object.entries(fixtureRoles))programs[role]=bind(root,p);
 // Additional direct neutral imports are explicitly bound, even if not in old closure.
 for(const p of ['scripts/lib/ai-pet-world-storage.mjs','scripts/lib/ai-painter-autonomous-package-materializer-v1.mjs',
  'scripts/lib/ai-painter-autonomous-closed-loop-v1.mjs','src/server/ai-painter-current-execution-registry.mjs'])
  programs['neutral-'+path.basename(p).replaceAll('.','-')]=bind(root,p);
 for(const [role,p]of Object.entries(LOCAL_DEPLOYMENT_DEPENDENCY_ROLES))programs[role]=bind(root,p);
 assert.ok(Object.keys(programs).length<=256);return programs;
}
export function verifyLocalDeploymentDependencyClosure(root, programs) {
  return io.verifyDeploymentSourceRoles(root, programs, LOCAL_DEPLOYMENT_DEPENDENCY_ROLES, read);
}
export function validatePlan(root,plan){
 assert.deepEqual(plan.configuration,deriveConfiguration(json(root,CANDIDATE)));
 const model=json(root,plan.modelBinding);assert.deepEqual(model,json(root,MODEL_REFERENCE));
 const input={plan,planBinding:{path:plan.outputRoot+'/quality-plan.json',sha256:sha(JSON.stringify(plan))},
  packageBinding:{path:'.runtime/ai-painter/autonomous-closed-loop-packages/'+plan.packageId+'/package.json',sha256:sha('shape-only')},modelBinding:plan.modelBinding,modelIdentity:model};validate(input);
 assert.ok(read(root,SPECIFICATION).includes(Buffer.from('9.6.40')));
 const frozen=json(root,FROZEN_PLAN).programBindings;assert.equal(Object.keys(frozen).length,179);
 for(const [role,b]of Object.entries(frozen))assert.deepEqual(plan.programBindings['frozen-'+role],b,'old role omitted');
 for(const [role,p]of Object.entries(ROLES))assert.equal(plan.programBindings[role]?.path,p);
 const fixtureRoles=managedRegistryFixtureProgramRoles(read(root,plan.programBindings.entryTests));
 for(const [role,p]of Object.entries(fixtureRoles))assert.equal(plan.programBindings[role]?.path,p,'fixture dependency omitted or retargeted: '+role);
 verifyLocalDeploymentDependencyClosure(root,plan.programBindings);
 const seen=new Map();let bytes=0;for(const b of Object.values(plan.programBindings)){const raw=read(root,b);assert.ok(raw.length<=1048576);if(!seen.has(b.path))bytes+=raw.length;else assert.equal(seen.get(b.path),b.sha256);seen.set(b.path,b.sha256);assert.ok(bytes<=16777216);}
 const candidate=json(root,CANDIDATE);for(const key of ['datasetManifest','trainSplit','validationSplit'])assert.deepEqual(plan[key],candidate.frozenBindings[key]);
 return plan;
}
export function verifyCpuReport(raw,request,plan){
 assert.equal(raw.schema,'ecology-regime-quality-entry-cpu-report-v1');assert.equal(raw.status,'passed');
 assert.ok(Number.isSafeInteger(raw.passed)&&raw.passed>=20);for(const key of ['failed','errors','skipped'])assert.equal(raw[key],0);
 assert.equal(raw.synthetic,true);assert.equal(raw.gpuInitialized,false);
 assert.deepEqual(raw.actualCalls,Object.fromEntries(['moduleForwardCalls','autogradCalls','optimizerConstructionAttempts','optimizerUpdates','cudaInitializationAttempts'].map(k=>[k,0])));
 for(const key of ['programBindings','configuration','modelBinding','runtimeIdentity']){assert.deepEqual(raw[key],plan[key]);assert.deepEqual(request[key],plan[key]);}
 assert.equal(request.schema,'ecology-regime-quality-cpu-request-v1');assert.equal(request.runId,plan.runId);assert.equal(request.packageId,plan.packageId);
 assert.equal(request.outputRoot,plan.outputRoot+'/cpu-entry');assert.equal(raw.items.length,raw.passed);assert.ok(raw.items.every(x=>x.status==='passed'));
 return raw;
}
export function verifyFinalAcceptance(root,plan){
 const acceptance=json(root,plan.finalCpuAcceptance);assert.equal(acceptance.schema,'ecology-regime-quality-final-cpu-acceptance-v1');
 assert.equal(acceptance.status,'passed');assert.deepEqual(acceptance.programBindings,plan.programBindings);
 const raw=json(root,acceptance.report),request=json(root,raw.request);verifyCpuReport(raw,request,plan);
 assert.deepEqual(raw.initialModel,json(root,plan.modelBinding));
 const receipt=json(root,acceptance.ownedReceipt);assert.equal(receipt.phase,'cpu');assert.equal(receipt.cleanupConfirmed,true);
 assert.equal(receipt.processCleanupConfirmed,true);
 assert.equal(receipt.ownerClosed,true);assert.equal(receipt.proof.exitCode,0);assert.equal(receipt.proof.assignedBeforeResume,true);
 assert.equal(receipt.proof.killOnJobClose,true);assert.equal(receipt.proof.activeProcessesAfterCleanup,0);
 assert.equal(receipt.cpuNegativeInputs?.fixtureLinksRemoved,true);
 assert.equal(receipt.cpuNegativeInputs.linkMetadataReserveBytes,49152);assert.equal(receipt.cpuNegativeInputs.reserveIsMeasurement,false);
 assert.equal(receipt.cpuNegativeInputs.root,plan.outputRoot+'/cpu-negative-inputs');
 assert.equal(receipt.cpuNegativeInputs.declaration.path,receipt.cpuNegativeInputs.root+'/input-declaration.json');
 const declaration=json(root,receipt.cpuNegativeInputs.declaration);assert.deepEqual(declaration.request,raw.request);
 assert.deepEqual(declaration.programBindings,plan.programBindings);assert.equal(declaration.callIdentity,receipt.guard.identity);
 const base=plan.outputRoot+'/cpu-negative-inputs',expected=[{name:'reader',path:base+'/reader-link',target:base+'/reader-target'},
  {name:'snapshot',path:base+'/snapshot-link',target:base+'/snapshot-target'},{name:'program',path:base+'/program-project/scripts/lib',target:base+'/program-target'}];
 assert.equal(receipt.cpuNegativeInputs.links.length,3);
 for(const [i,link] of receipt.cpuNegativeInputs.links.entries()){assert.deepEqual({name:link.name,path:link.path,target:link.target},expected[i]);
  assert.equal(link.present,false);assert.match(link.observedIdentity,/^\d+:\d+$/u);
  assert.equal(fs.existsSync(inside(root,link.path)),false,'CPU fixture link remains');
  const observation=json(root,bind(root,plan.outputRoot+'/cpu-entry/negative-observation-'+link.name+'.json'));
  assert.equal(observation.callIdentity,receipt.guard.identity);assert.deepEqual(observation.request,raw.request);
  assert.deepEqual(observation.link,{...link,present:true});}
 assert.ok(Array.isArray(receipt.cpuNegativeInputs.directoryIdentities)&&receipt.cpuNegativeInputs.directoryIdentities.length>=8);
 for(const entry of receipt.cpuNegativeInputs.directoryIdentities){assert.ok(entry.path===base||entry.path.startsWith(base+'/'));
  const stat=fs.lstatSync(inside(root,entry.path),{bigint:true});assert.ok(stat.isDirectory()&&!stat.isSymbolicLink());
  assert.equal(id(stat),entry.identity,'CPU input directory replaced after cleanup');}
 // Python independently verifies the exact command, native binaries and guard.
 return acceptance;
}
export function prepareCpuRequest({root,runId,packageId}){
 for(const id of [runId,packageId])assert.match(id,/^[a-z0-9][a-z0-9-]{7,127}$/u);assert.notEqual(runId,packageId);
 const candidate=json(root,CANDIDATE),outputRoot=OUTPUT_ROOT+'/'+runId;
 // Expected model bytes only; CPU report must recompute actual fresh factory state.
 const modelBinding=write(root,outputRoot+'/model-identity.json',read(root,MODEL_REFERENCE));
 return write(root,outputRoot+'/cpu-request.json',{schema:'ecology-regime-quality-cpu-request-v1',runId,packageId,
  outputRoot:outputRoot+'/cpu-entry',configuration:deriveConfiguration(candidate),programBindings:finalProgramBindings(root),modelBinding,
  datasetManifest:candidate.frozenBindings.datasetManifest,trainSplit:candidate.frozenBindings.trainSplit,validationSplit:candidate.frozenBindings.validationSplit,
  formalSpecification:SPECIFICATION,sourceCandidate:CANDIDATE,runtimeIdentity:runtimeIdentity(root)});
}

export function preparePlan({root,requestBinding,finalCpuAcceptance}){
 const request=json(root,requestBinding),outputRoot=request.outputRoot.replace(/\/cpu-entry$/u,'');
 const acceptance=json(root,finalCpuAcceptance),raw=json(root,acceptance.report);
 const plan={...Object.fromEntries(['runId','packageId','configuration','programBindings','modelBinding','datasetManifest','trainSplit','validationSplit','formalSpecification','sourceCandidate','runtimeIdentity'].map(k=>[k,request[k]])),dataClosure:raw.dataClosure,
  schema:PLAN_SCHEMA,executionProfile:EXECUTION_PROFILE,executionMode:'bounded-quality-training',capabilityVersion:CAPABILITY,
  outputRoot,finalCpuAcceptance,historicalCheckpointMayInitialize:false,trainingRestartAllowed:false};
 validatePlan(root,plan);verifyFinalAcceptance(root,plan);return write(root,outputRoot+'/quality-plan.json',plan);
}
export function makeInternalCandidate(root, planBinding){
 return buildEcologyCandidate(root, planBinding, {
  capabilityVersion: CAPABILITY, sources: [SPECIFICATION, CANDIDATE, FROZEN_PLAN, MODEL_REFERENCE],
  phases: PHASES, adapter: ADAPTER, json, validatePlan, verifyFinalAcceptance,
 });
}
const contextLoader=io.createQualityContextLoader({validatePlan,verifyFinalAcceptance,json,bind,read,PHASES,ADAPTER,expectedCapability:()=>CAPABILITY});
export function loadContext(context){return contextLoader(context);}
