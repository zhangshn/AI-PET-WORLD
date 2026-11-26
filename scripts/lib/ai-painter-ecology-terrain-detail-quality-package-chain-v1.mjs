// Own diagnostic plan/package adapter; neutral IO shares the existing budget.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';

import {projectRoot,physicalRuntimeRoot} from './ai-pet-world-storage.mjs';
import * as io from './ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs';
import {CAPABILITY,MODEL_CAPABILITY,PLAN_SCHEMA,EXECUTION_PROFILE,OUTPUT_ROOT,SPECIFICATION,EXECUTION_POLICY,CANDIDATE,FROZEN_PLAN,
 binding,deriveConfiguration,validate,validateModelIdentity,validateTerminal,validateCompleted} from './ai-painter-ecology-terrain-detail-quality-registration-v1.mjs';
export {CAPABILITY,MODEL_CAPABILITY,PLAN_SCHEMA,EXECUTION_PROFILE,SPECIFICATION,CANDIDATE,FROZEN_PLAN,deriveConfiguration,validateTerminal,validateCompleted};
export const ADAPTER='scripts/run-ai-painter-ecology-terrain-detail-quality-v1.mjs';
export const sha=io.sha,withOutputBudget=io.withOutputBudget,directoryBytes=io.directoryBytes;
export const ROLES={
 cpuNegativeInputInspector:'scripts/lib/cpu-negative-input-inspector.mjs',
adapter:ADAPTER,packageChain:'scripts/lib/ai-painter-ecology-terrain-detail-quality-package-chain-v1.mjs',
 frozenProjectManifest:'.runtime/ai-painter/ecology-quality-v1-repair/t-qv12-r1/ns003-original-package.json',
 currentLegacyNativeTests:'scripts/tests/ai-painter-ecology-owned-native.test.mjs',
 currentExecutionRegistry:'src/server/ai-painter-current-execution-registry.mjs',
 worker:'ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_quality_worker_v1.py',
 gpuQualifier:'ml/ai-painter/scripts/qualify_stage4_ecology_terrain_detail_weight_quality_gpu_v1.py',
 executionAuth:'ml/ai-painter/scripts/ecology_terrain_detail_weight_quality_auth_v1.py',
 registration:'scripts/lib/ai-painter-ecology-terrain-detail-quality-registration-v1.mjs',
 nativeRunner:'scripts/lib/ai-painter-ecology-terrain-detail-quality-owned-native-v1.mjs',
 nativeOwnerBuilder:'scripts/lib/ai-painter-ecology-decode1-native-owner-v2.mjs',
 nativeOwnerSource:'scripts/windows/ai-painter-owned-worker-owner-stream-v2.cs',
 nativeStreamTests:'scripts/tests/ai-painter-owned-worker-stream-v2.test.mjs',
 cpuHarness:'ml/ai-painter/tests/test_ecology_terrain_detail_weight_quality_execution_cpu.py',
 entryTests:'scripts/tests/ai-painter-ecology-terrain-detail-quality-entry.test.mjs',
 capture:'ml/ai-painter/src/ai_painter/complete_world/ecology_regime_gradient_failure_capture.py',
 captureTests:'ml/ai-painter/tests/test_ecology_regime_gradient_failure_capture_cpu.py',
 loop:'ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1.py',
 loopTests:'ml/ai-painter/tests/test_ecology_terrain_detail_weight_quality_lifecycle_cpu.py',
 trainingProfile:'ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_training_profile_v1.py',
 managedCheckpoint:'ml/ai-painter/src/ai_painter/complete_world/ecology_terrain_detail_weight_checkpoint_v1.py',
 ranking:'ml/ai-painter/scripts/ecology_quality_ranking_v1.py',
 checkpointTests:'ml/ai-painter/tests/test_ecology_terrain_detail_weight_checkpoint_cpu.py',
 decode1Model:'ml/ai-painter/src/ai_painter/complete_world/object_ecology_terrain_detail_weight_precision_v1.py',
 decode1Operator:'ml/ai-painter/src/ai_painter/complete_world/decode1_weight_reduction_precision_v1.py',
 decode1Bridge:'ml/ai-painter/src/ai_painter/complete_world/object_ecology_terrain_detail_weight_priority_update_v1.py',
 decode1CoreTests:'ml/ai-painter/tests/test_ecology_terrain_detail_precision_cpu.py',
 reviewWorker:'ml/ai-painter/scripts/review_stage4_ecology_terrain_detail_weight_quality_cpu_v1.py',
 reviewDriver:'scripts/run-ai-painter-ecology-terrain-detail-quality-review-v1.mjs',
 reviewRecovery:'scripts/lib/ai-painter-ecology-terrain-detail-review-recovery-v1.mjs',
 reviewTests:'ml/ai-painter/tests/test_ecology_terrain_detail_weight_quality_review_cpu.py',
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
 exactlyOnceSpawn:'scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs',
 executionPolicy:'data/ai-painter/system-governance/ai-painter-terrain-detail-weight-quality-execution-policy-v3.json',
 terrainDetailOperator:'ml/ai-painter/src/ai_painter/complete_world/terrain_detail_weight_reduction_precision_v1.py',
 parentDecode1Model:'ml/ai-painter/src/ai_painter/complete_world/object_ecology_decode1_weight_precision_v1.py',
 parentDecode1Bridge:'ml/ai-painter/src/ai_painter/complete_world/object_ecology_decode1_weight_priority_update_v1.py'};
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
export const ORIGINAL_NATIVE_TESTS={path:'.runtime/ai-painter/ecology-quality-v1-repair/t-qv12-r1/ns003-original-native-tests.mjs',sha256:'f5c0a559f5cd1fa915dc0ec4c456bbf58c8edd298596e1a5bd5e6cdf9f93b73b'};
// Exact pre-repair bytes preserve historical source-19; the live writer is an
// independent current role, never inferred from this historical snapshot.
export const ORIGINAL_REGISTRY={path:'.runtime/ai-painter/controller-parallel-20261011/controller-27-next-20261013/interrupted-training-20261013/inputs/original-registry.mjs',sha256:'159d8d7b4e0d425271b0181aba4732e6b2c20efc4211e69583701e124adf488d'};
export function historicalSourceBinding(role,sourceBinding){
 if(role!=='source-19')return historicalNativeTestBinding(role,sourceBinding);
 assert.deepEqual(sourceBinding,{path:ROLES.currentExecutionRegistry,sha256:ORIGINAL_REGISTRY.sha256},'exact historical registry source required');
 return ORIGINAL_REGISTRY;
}
export function verifyHistoricalProgramBindings(frozen,programs,currentManifest){
 assert.equal(Object.keys(frozen).length,179,'exact historical source count required');
 for(const [role,b]of Object.entries(frozen))assert.deepEqual(programs['frozen-'+role],
  role==='source-137'?currentManifest:historicalSourceBinding(role,b),'old role omitted/changed');
 return true;
}
export function historicalNativeTestBinding(role,binding){
 if(!['source-151','nativeTests'].includes(role))return binding;
 assert.deepEqual(binding,{path:ROLES.currentLegacyNativeTests,sha256:ORIGINAL_NATIVE_TESTS.sha256},'exact historical native test role required');
 return ORIGINAL_NATIVE_TESTS;
}
export function verifyNativeTestRename(original,current){
 const baseline=Buffer.from(original).toString('utf8').replaceAll('\r\n','\n'),updated=Buffer.from(current).toString('utf8').replaceAll('\r\n','\n');
 assert.equal((baseline.match(/\bmodule\b/gu)??[]).length,4,'exact four legacy test identifiers required');
 assert.equal(updated,baseline.replace(/\bmodule\b/gu,'nativeModule'),'native test change beyond identifier rename');return true;
}
export function finalProgramBindings(root){
 const frozen=json(root,FROZEN_PLAN).programBindings;assert.equal(Object.keys(frozen).length,179);
 const manifest=currentProjectManifestBinding(root,frozen);
 const programs=Object.fromEntries(Object.entries(frozen).map(([role,b])=>{if(role==='source-137')return ['frozen-'+role,manifest];const historical=historicalSourceBinding(role,b);read(root,historical);return ['frozen-'+role,historical]}));
 verifyNativeTestRename(read(root,ORIGINAL_NATIVE_TESTS),read(root,bind(root,ROLES.currentLegacyNativeTests)));
 for(const [role,p]of Object.entries(ROLES))programs[role]=bind(root,p);
 // Additional direct neutral imports are explicitly bound, even if not in old closure.
 for(const p of ['scripts/lib/ai-pet-world-storage.mjs','scripts/lib/ai-painter-autonomous-package-materializer-v1.mjs',
  'scripts/lib/ai-painter-autonomous-closed-loop-v1.mjs','src/server/ai-painter-current-execution-registry.mjs'])
  programs['neutral-'+path.basename(p).replaceAll('.','-')]=bind(root,p);
 for(const [role,p]of Object.entries(LOCAL_DEPLOYMENT_DEPENDENCY_ROLES))programs[role]=bind(root,p);
 assert.deepEqual(programs.frozenProjectManifest,{path:ROLES.frozenProjectManifest,sha256:frozen['source-137'].sha256},'original manifest changed during collection');
 assert.ok(Object.keys(programs).length<=256);
 let bytes=0;const seen=new Map();
 for(const b of Object.values(programs)){const raw=read(root,b);assert.ok(raw.length<=1048576,'source file ceiling');
  if(seen.has(b.path))assert.equal(seen.get(b.path),b.sha256);else{seen.set(b.path,b.sha256);bytes+=raw.length;}
  assert.ok(bytes<=16777216,'unique source closure ceiling');}
 return programs;
}
export function verifyProjectManifestTransition(original,current){
 const alias='control:ai-painter-ecology-terrain-detail-quality',command='node scripts/run-ai-painter-ecology-terrain-detail-quality-v1.mjs';
 const parentAlias='control:ai-painter-ecology-decode1-quality',parentCommand='node scripts/run-ai-painter-ecology-decode1-quality-v1.mjs';
 assert.equal(Object.hasOwn(original.scripts,alias),false,'historical manifest already has new alias');
 assert.equal(current.scripts?.[alias],command,'exact single new control alias required');
 assert.equal(current.scripts?.[parentAlias],parentCommand,'parent alias changed');
 const remaining=structuredClone(current);delete remaining.scripts[alias];delete remaining.scripts[parentAlias];assert.deepEqual(remaining,original,'other manifest change refused');return true;
}
function currentProjectManifestBinding(root,frozen){
 const original=frozen['source-137'];assert.equal(original?.path,'package.json','exact historical source137 manifest required');
 const historical={path:ROLES.frozenProjectManifest,sha256:original.sha256},baseline=json(root,historical),current=bind(root,'package.json');
 verifyProjectManifestTransition(baseline,json(root,current));return current;
}
export function verifyLocalDeploymentDependencyClosure(root,programs){
 assert.ok(programs&&typeof programs==='object'&&!Array.isArray(programs),'deployment source closure required');
 for(const [role,p]of Object.entries(LOCAL_DEPLOYMENT_DEPENDENCY_ROLES)){
  assert.equal(programs[role]?.path,p,'deployment source role omitted/retargeted: '+role);
  read(root,programs[role]);
 }
 return {dependenciesVerified:Object.keys(LOCAL_DEPLOYMENT_DEPENDENCY_ROLES).length};
}
export function validatePlan(root,plan){
 assert.deepEqual(plan.configuration,deriveConfiguration(json(root,CANDIDATE)));
 verifyExecutionPolicy(root,plan.configuration);
 const model=validateModelIdentity(json(root,plan.modelBinding));
 const input={plan,planBinding:{path:plan.outputRoot+'/quality-plan.json',sha256:sha(JSON.stringify(plan))},
  packageBinding:{path:'.runtime/ai-painter/autonomous-closed-loop-packages/'+plan.packageId+'/package.json',sha256:sha('shape-only')},modelBinding:plan.modelBinding,modelIdentity:model};validate(input);
 assert.ok(read(root,SPECIFICATION).includes(Buffer.from('AI-PAINTER-SPEC-1.69')));
 assert.ok(read(root,SPECIFICATION).includes(Buffer.from('17.1')));
 const frozen=json(root,FROZEN_PLAN).programBindings;assert.equal(Object.keys(frozen).length,179);
 const currentManifest=currentProjectManifestBinding(root,frozen);
 verifyHistoricalProgramBindings(frozen,plan.programBindings,currentManifest);
 verifyNativeTestRename(read(root,ORIGINAL_NATIVE_TESTS),read(root,plan.programBindings.currentLegacyNativeTests));
 assert.deepEqual(plan.programBindings.frozenProjectManifest,{path:ROLES.frozenProjectManifest,sha256:frozen['source-137'].sha256},'historical manifest must retain original bytes');
 for(const [role,p]of Object.entries(ROLES))assert.equal(plan.programBindings[role]?.path,p);
 verifyLocalDeploymentDependencyClosure(root,plan.programBindings);
 const seen=new Map();let bytes=0;for(const b of Object.values(plan.programBindings)){const raw=read(root,b);assert.ok(raw.length<=1048576);if(!seen.has(b.path))bytes+=raw.length;else assert.equal(seen.get(b.path),b.sha256);seen.set(b.path,b.sha256);assert.ok(bytes<=16777216);}
 const candidate=json(root,CANDIDATE);for(const key of ['datasetManifest','trainSplit','validationSplit'])assert.deepEqual(plan[key],candidate.frozenBindings[key]);
 return plan;
}
export function verifyExecutionPolicy(root,configuration){
 const policy=json(root,EXECUTION_POLICY);
 assert.equal(policy.schemaVersion,'ai-painter-terrain-detail-weight-quality-execution-policy-v3');
 assert.equal(policy.status,'registered_bounded_candidate_route_not_qualified');
 assert.equal(policy.candidate,CAPABILITY);assert.equal(policy.modelCapability,MODEL_CAPABILITY);
 assert.equal(policy.executionProfile,EXECUTION_PROFILE);assert.equal(policy.entrypointPath,ADAPTER);
 assert.deepEqual({path:policy.formalSpecification.path,sha256:policy.formalSpecification.sha256},SPECIFICATION);
 assert.deepEqual(policy.sourceCandidate,CANDIDATE);assert.deepEqual(policy.executionCeiling,configuration.executionCeiling);
 assert.deepEqual(policy.dataUse,configuration.dataUse);assert.deepEqual(policy.optimizer,configuration.optimizer);
 assert.deepEqual(policy.scope,configuration.scope && Object.fromEntries(Object.keys(policy.scope).map(k=>[k,configuration.scope[k]])));
 assert.equal(policy.gpuAdmission.sampleCount,48);assert.equal(policy.gpuAdmission.sampleSplit,'train');
 assert.equal(policy.gpuAdmission.optimizerUpdates,0);assert.equal(policy.gpuAdmission.optimizerConstruction,0);
 assert.equal(policy.phaseResources.gpuAdmissionSeconds,configuration.gpuAdmissionSeconds);
 assert.equal(policy.phaseResources.cpuPreparationSeconds,240);assert.equal(policy.phaseResources.reviewSeconds,120);
 assert.equal(policy.modelBoundary.changedTargetIndex,60);assert.equal(policy.modelBoundary.parameterCount,108);
 assert.equal(policy.modelBoundary.changedTargetName,'core.core.terrain.full_resolution_detail.layers.3.weight');
 assert.equal(policy.modelBoundary.parameterElements,2242687);assert.deepEqual(policy.modelBoundary.targetShape,[48,48,3,3]);
 assert.equal(policy.modelBoundary.freshInitializationOnly,true);assert.equal(policy.modelBoundary.failedStateMayInitialize,false);
 assert.equal(policy.modelBoundary.historicalCheckpointMayInitialize,false);assert.equal(policy.modelBoundary.otherLayersMayChange,false);
 read(root,policy.priorCpuEvidence.originalNormativeBytes);
 const prior=json(root,policy.priorCpuEvidence.acceptance),terminal=json(root,policy.priorCpuEvidence.terminal);
 assert.equal(prior.candidate,MODEL_CAPABILITY);assert.equal(prior.qualification.cpuSupportVerified,true);
 assert.deepEqual(prior.actualCpu.terminal,policy.priorCpuEvidence.terminal);
 assert.equal(terminal.status,'cpu_candidate_verified_inactive');assert.equal(terminal.worker.cudaInitialized,false);
 return policy;
}
export function verifyCpuReport(raw,request,plan){
 assert.equal(raw.schema,'ecology-terrain-detail-weight-quality-entry-cpu-report-v1');assert.equal(raw.status,'passed');
 assert.ok(Number.isSafeInteger(raw.passed)&&raw.passed>=20);for(const key of ['failed','errors','skipped'])assert.equal(raw[key],0);
 assert.equal(raw.synthetic,true);assert.equal(raw.gpuInitialized,false);
 assert.deepEqual(raw.actualCalls,Object.fromEntries(['moduleForwardCalls','autogradCalls','optimizerConstructionAttempts','optimizerUpdates','cudaInitializationAttempts'].map(k=>[k,0])));
 for(const key of ['programBindings','configuration','runtimeIdentity']){assert.deepEqual(raw[key],plan[key]);assert.deepEqual(request[key],plan[key]);}
 assert.equal(Object.hasOwn(request,'modelBinding'),false,'CPU bootstrap must not import a reference identity');
 assert.equal(request.modelIdentityOutput,plan.outputRoot+'/model-identity.json');
 assert.equal(request.modelCapabilityVersion,MODEL_CAPABILITY);
 assert.equal(raw.modelBinding.path,request.modelIdentityOutput);binding(raw.modelBinding);
 if(plan.modelBinding)assert.deepEqual(raw.modelBinding,plan.modelBinding);
 validateModelIdentity(raw.initialModel);
 assert.equal(request.schema,'ecology-terrain-detail-weight-quality-cpu-request-v1');assert.equal(request.runId,plan.runId);assert.equal(request.packageId,plan.packageId);
 assert.equal(request.outputRoot,plan.outputRoot+'/cpu-entry');assert.equal(raw.items.length,raw.passed);assert.ok(raw.items.every(x=>x.status==='passed'));
 return raw;
}
export function verifyFinalAcceptance(root,plan){
 const acceptance=json(root,plan.finalCpuAcceptance);assert.equal(acceptance.schema,'ecology-terrain-detail-weight-quality-final-cpu-acceptance-v1');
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
export function validatePreparationNamespace(bindingValue,request,expected){
 binding(bindingValue);assert.equal(bindingValue.path,expected.outputRoot+'/local-prepare/request.json');
 assert.equal(request.schema,'ai-painter-local-prepare-request-v1');
 assert.equal(request.protocol,'ai-painter-local-control-v2');
 assert.equal(request.capabilityVersion,CAPABILITY);assert.equal(request.candidateSelection,'ecology-terrain-detail-quality-v1');
 for(const key of ['runId','packageId','outputRoot','programBindings','runtimeIdentity'])assert.deepEqual(request[key],expected[key]);
 assert.equal(request.requestId,expected.runId);assert.deepEqual(request.candidateBinding,CANDIDATE);
 assert.equal(request.executionPackage,null);assert.equal(request.automaticRetries,0);return request;
}
export function prepareCpuRequest({root,runId,packageId,preparationRequestBinding=null}){
 for(const id of [runId,packageId])assert.match(id,/^[a-z0-9][a-z0-9-]{7,127}$/u);assert.notEqual(runId,packageId);
 const candidate=json(root,CANDIDATE),outputRoot=OUTPUT_ROOT+'/'+runId;
 // The owned CPU harness constructs and validates the actual fresh new factory;
 // only that report may introduce the newly computed immutable model binding.
 const programBindings=finalProgramBindings(root),runtime=runtimeIdentity(root),directory=inside(root,outputRoot);
 if(fs.existsSync(directory)){
  assert.ok(preparationRequestBinding,'existing Run requires its exact registered preparation request');
  assert.deepEqual(fs.readdirSync(directory).sort(),['local-prepare'],'existing model/CPU/consumed namespace refused');
  validatePreparationNamespace(preparationRequestBinding,json(root,preparationRequestBinding),{outputRoot,runId,packageId,programBindings,runtimeIdentity:runtime});
 }else assert.equal(preparationRequestBinding,null,'missing preparation namespace cannot borrow a request');
 return write(root,outputRoot+'/cpu-request.json',{schema:'ecology-terrain-detail-weight-quality-cpu-request-v1',runId,packageId,
  outputRoot:outputRoot+'/cpu-entry',configuration:deriveConfiguration(candidate),programBindings,
  modelIdentityOutput:outputRoot+'/model-identity.json',modelCapabilityVersion:MODEL_CAPABILITY,
  datasetManifest:candidate.frozenBindings.datasetManifest,trainSplit:candidate.frozenBindings.trainSplit,validationSplit:candidate.frozenBindings.validationSplit,
  formalSpecification:SPECIFICATION,sourceCandidate:CANDIDATE,runtimeIdentity:runtime});
}

export function preparePlan({root,requestBinding,finalCpuAcceptance}){
 const request=json(root,requestBinding),outputRoot=request.outputRoot.replace(/\/cpu-entry$/u,'');
 const acceptance=json(root,finalCpuAcceptance),raw=json(root,acceptance.report);
 const plan={...Object.fromEntries(['runId','packageId','configuration','programBindings','datasetManifest','trainSplit','validationSplit','formalSpecification','sourceCandidate','runtimeIdentity'].map(k=>[k,request[k]])),modelBinding:raw.modelBinding,dataClosure:raw.dataClosure,
  schema:PLAN_SCHEMA,executionProfile:EXECUTION_PROFILE,executionMode:'bounded-quality-training',capabilityVersion:CAPABILITY,
  outputRoot,finalCpuAcceptance,historicalCheckpointMayInitialize:false,trainingRestartAllowed:false};
 validatePlan(root,plan);verifyFinalAcceptance(root,plan);return write(root,outputRoot+'/quality-plan.json',plan);
}
export function makeInternalCandidate(root,planBinding){
 const plan=validatePlan(root,json(root,planBinding));verifyFinalAcceptance(root,plan);
 return {schemaVersion:'ai-painter-autonomous-closed-loop-candidate-v1',packageIdentity:plan.packageId,capabilityVersion:CAPABILITY,
  ownerAuthorizationRequired:false,maxInfrastructureRecoveryAttempts:0,outputRoot:plan.outputRoot,
  programFiles:Object.fromEntries(Object.entries(plan.programBindings).map(([role,b])=>[role,b.path])),
  inputEvidencePaths:[planBinding.path,...[SPECIFICATION,EXECUTION_POLICY,CANDIDATE,FROZEN_PLAN,plan.modelBinding,
   plan.datasetManifest,plan.trainSplit,plan.validationSplit,plan.finalCpuAcceptance,plan.dataClosure].map(b=>b.path)].filter((v,i,a)=>a.indexOf(v)===i),
  phaseAdapters:Object.fromEntries(PHASES.map(exportName=>[exportName,{path:ADAPTER,exportName}]))};
}
const contextLoader=io.createQualityContextLoader({validatePlan,verifyFinalAcceptance,json,bind,read,PHASES,ADAPTER,expectedCapability:()=>CAPABILITY});
export function loadContext(context){return contextLoader(context);}
