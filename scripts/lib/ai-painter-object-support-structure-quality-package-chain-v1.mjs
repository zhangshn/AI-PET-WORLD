// OSS-BIND-01-JS: independent support-structure candidate; shared bounded IO.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';

import {verifyObjectSupportCpuReport,readObjectSupportCpuAcceptance} from './ai-painter-review-runner.mjs';
import {localPreparationRoute} from './ai-painter-local-prepare-v1.mjs';
import {projectRoot,physicalRuntimeRoot} from './ai-pet-world-storage.mjs';
import * as io from './ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs';
import {CAPABILITY,MODEL_CAPABILITY,PLAN_SCHEMA,EXECUTION_PROFILE,OUTPUT_ROOT,SPECIFICATION,EXECUTION_POLICY,CANDIDATE,FROZEN_PLAN,
 binding,deriveConfiguration,validate,validateModelIdentity,validateTerminal,validateCompleted,
 LOSS,GRADIENT,INTEGRATION_POLICY,CPU_BASELINE_SPECIFICATION,PREVIOUS_EXECUTION_POLICY,
 gpuAdmissionSeconds,sourceFileCountMaximum,executionRoute} from './ai-painter-object-support-structure-quality-registration-v1.mjs';
export {CAPABILITY,MODEL_CAPABILITY,PLAN_SCHEMA,EXECUTION_PROFILE,OUTPUT_ROOT,SPECIFICATION,EXECUTION_POLICY,CANDIDATE,FROZEN_PLAN,deriveConfiguration,validateTerminal,validateCompleted};
export const ADAPTER='scripts/run-ai-painter-object-support-structure-quality-v1.mjs';
export {gpuAdmissionSeconds,sourceFileCountMaximum,executionRoute};
export const sha=io.sha,withOutputBudget=io.withOutputBudget,directoryBytes=io.directoryBytes;
export const ROLES={
 evidenceReader:'ml/ai-painter/scripts/ecology_evidence_io.py',
 cpuAcceptanceReview:'scripts/lib/ai-painter-review-runner.mjs',
 cpuNegativeInputInspector:'scripts/lib/cpu-negative-input-inspector.mjs',
adapter:ADAPTER,packageChain:'scripts/lib/ai-painter-object-support-structure-quality-package-chain-v1.mjs',
 frozenProjectManifest:'.runtime/ai-painter/ecology-quality-v1-repair/t-qv12-r1/ns003-original-package.json',
 currentLegacyNativeTests:'scripts/tests/ai-painter-ecology-owned-native.test.mjs',
 currentExecutionRegistry:'src/server/ai-painter-current-execution-registry.mjs',
 worker:'ml/ai-painter/scripts/painter_stage4_object_support_structure_quality_worker_v1.py',
 gpuQualifier:'ml/ai-painter/scripts/qualify_stage4_object_support_structure_quality_gpu_v1.py',
 executionAuth:'ml/ai-painter/scripts/object_support_structure_quality_auth_v1.py',
 registration:'scripts/lib/ai-painter-object-support-structure-quality-registration-v1.mjs',
 nativeRunner:'scripts/lib/ai-painter-object-support-structure-quality-owned-native-v1.mjs',
 nativeOwnerBuilder:'scripts/lib/ai-painter-ecology-decode1-native-owner-v2.mjs',
 nativeOwnerSource:'scripts/windows/ai-painter-owned-worker-owner-stream-v2.cs',
 nativeStreamTests:'scripts/tests/ai-painter-owned-worker-stream-v2.test.mjs',
 cpuHarness:'ml/ai-painter/tests/test_object_support_structure_execution_cpu_v1.py',
 entryTests:'scripts/tests/ai-painter-object-support-structure-quality-entry.test.mjs',
 capture:'ml/ai-painter/src/ai_painter/complete_world/object_support_structure_failure_capture_v1.py',
 captureTests:'ml/ai-painter/tests/test_ecology_regime_gradient_failure_capture_cpu.py',
 loop:'ml/ai-painter/scripts/painter_stage4_object_support_structure_lifecycle_v1.py',
 loopTests:'ml/ai-painter/tests/test_object_support_structure_lifecycle_cpu_v1.py',
 trainingProfile:'ml/ai-painter/scripts/painter_stage4_object_support_structure_training_profile_v1.py',
 managedCheckpoint:'ml/ai-painter/src/ai_painter/complete_world/object_support_structure_checkpoint_v1.py',
 ranking:'ml/ai-painter/scripts/ecology_quality_ranking_v1.py',
 decode1Model:'ml/ai-painter/src/ai_painter/complete_world/object_ecology_terrain_detail_weight_precision_v1.py',
 decode1Operator:'ml/ai-painter/src/ai_painter/complete_world/decode1_weight_reduction_precision_v1.py',
 decode1Bridge:'ml/ai-painter/src/ai_painter/complete_world/object_ecology_terrain_detail_weight_priority_update_v1.py',
 decode1CoreTests:'ml/ai-painter/tests/test_ecology_terrain_detail_precision_cpu.py',
 reviewWorker:'ml/ai-painter/scripts/review_stage4_object_support_structure_quality_cpu_v1.py',
 reviewDriver:'scripts/run-ai-painter-object-support-structure-quality-review-v1.mjs',
 reviewRecovery:'scripts/lib/ai-painter-ecology-terrain-detail-review-recovery-v1.mjs',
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
 executionPolicy:EXECUTION_POLICY.path,
 terrainDetailOperator:'ml/ai-painter/src/ai_painter/complete_world/terrain_detail_weight_reduction_precision_v1.py',
 parentDecode1Model:'ml/ai-painter/src/ai_painter/complete_world/object_ecology_decode1_weight_precision_v1.py',
 parentDecode1Bridge:'ml/ai-painter/src/ai_painter/complete_world/object_ecology_decode1_weight_priority_update_v1.py'};
// Explicit shared imports and frozen CPU references remain in this closure.
// The legacy specification is configuration/history only, never execution authority.
export const SUPPORT_DEPENDENCY_ROLES=Object.freeze({
 "packageTests": "scripts/tests/ai-painter-object-support-structure-quality-package.test.mjs",
 "supportLoss": "ml/ai-painter/src/ai_painter/complete_world/native_rgb_object_support_structure_candidate_cpu_v1.py",
 "supportDeviceLoss": "ml/ai-painter/src/ai_painter/complete_world/native_rgb_object_support_structure_device_v1.py",
 "supportCpuBridge": "ml/ai-painter/src/ai_painter/complete_world/object_support_structure_priority_update_cpu_v1.py",
 "supportDeviceBridge": "ml/ai-painter/src/ai_painter/complete_world/object_support_structure_priority_update_device_v1.py",
 "supportCpuProfile": "ml/ai-painter/scripts/painter_stage4_object_support_structure_training_profile_cpu_v1.py",
 "supportLossPolicy": "data/ai-painter/system-governance/ai-painter-object-support-structure-cpu-policy-v1.json",
 "supportGradientPolicy": "data/ai-painter/system-governance/ai-painter-object-support-structure-integration-cpu-policy-v1.json",
 "supportLifecyclePolicy": "data/ai-painter/system-governance/ai-painter-object-support-structure-lifecycle-integration-policy-v1.json",
 "supportLossTests": "ml/ai-painter/tests/test_native_rgb_object_support_structure_candidate_cpu_v1.py",
 "supportCpuBridgeTests": "ml/ai-painter/tests/test_object_support_structure_integration_cpu_v1.py",
 "supportDeviceTests": "ml/ai-painter/tests/test_object_support_structure_device_integration_cpu_v1.py",
 "legacyConfigurationSpecification": "data/ai-painter/system-governance/document-baselines/ai-painter-spec-1.69-792bf647.txt",
 "sharedQualityChain": "scripts/lib/ai-painter-ecology-terrain-detail-quality-package-chain-v1.mjs",
 "sharedQualityNative": "scripts/lib/ai-painter-ecology-terrain-detail-quality-owned-native-v1.mjs",
 "sharedQualityRegistration": "scripts/lib/ai-painter-ecology-terrain-detail-quality-registration-v1.mjs",
 "sharedQualityReviewDriver": "scripts/run-ai-painter-ecology-terrain-detail-quality-review-v1.mjs",
 "sharedQualityLifecycle": "ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1.py",
 "sharedQualityProfile": "ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_training_profile_v1.py",
 "checkpointMetadataSource": "ml/ai-painter/src/ai_painter/complete_world/checkpoint_metadata.py",
 "sharedQualityCheckpoint": "ml/ai-painter/src/ai_painter/complete_world/ecology_terrain_detail_weight_checkpoint_v1.py",
 "sharedQualityCapture": "ml/ai-painter/src/ai_painter/complete_world/ecology_regime_gradient_failure_capture.py",
 "sharedQualityAuth": "ml/ai-painter/scripts/ecology_terrain_detail_weight_quality_auth_v1.py",
 "sharedQualityCpuHarness": "ml/ai-painter/tests/test_ecology_terrain_detail_weight_quality_execution_cpu.py",
 "sharedQualityEntryTests": "scripts/tests/ai-painter-ecology-terrain-detail-quality-entry.test.mjs",
 "consoleTrainingPresentation": "src/server/ai-console/bound-training-presentation.mjs",
 "consoleTrainingHistoryAdapters": "src/server/ai-console/training-history-detail-adapters.mjs",
 "registeredEntrypoints": "data/ai-painter/system-governance/ai-painter-current-entrypoint-registry-v1.json"
});
// Additional v2 entry dependencies, not historical model-source roles.
export const LOCAL_DEPLOYMENT_DEPENDENCY_ROLES=Object.freeze({
 localOperatorDeploymentManifest:'node_modules/@next/env/package.json',
 localOperatorDeploymentLoader:'node_modules/@next/env/dist/index.js'});
export function requiredProgramRoles(root,capabilityVersion=CAPABILITY){
 executionRoute(capabilityVersion);
 return {...ROLES,...LOCAL_DEPLOYMENT_DEPENDENCY_ROLES};
}
const PHASES=['preflight','execute','validate','review','adjudicate','finalize'];
const stable=io.createRuntimeRootValidator(projectRoot,physicalRuntimeRoot);
const inputReader=io.createRuntimeInputReader({binding,stable});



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
export function verifyHistoricalProgramBindings(frozen, programs, currentManifest) {
  return io.verifyLegacy179ProgramBindings(frozen, programs, currentManifest, historicalSourceBinding);
}
export function historicalNativeTestBinding(role,binding){
 if(!['source-151','nativeTests'].includes(role))return binding;
 assert.deepEqual(binding,{path:ROLES.currentLegacyNativeTests,sha256:ORIGINAL_NATIVE_TESTS.sha256},'exact historical native test role required');
 return ORIGINAL_NATIVE_TESTS;
}
export const verifyNativeTestRename = io.verifyLegacyNativeTestRename;
export function finalProgramBindings(root,{capabilityVersion=CAPABILITY}={}){
 executionRoute(capabilityVersion);
 const frozen=json(root,FROZEN_PLAN).programBindings;assert.equal(Object.keys(frozen).length,179);
 const manifest=currentProjectManifestBinding(root,frozen);
 const programs=Object.fromEntries(Object.entries(frozen).map(([role,b])=>{if(role==='source-137')return ['frozen-'+role,manifest];const historical=historicalSourceBinding(role,b);read(root,historical);return ['frozen-'+role,historical]}));
 verifyNativeTestRename(read(root,ORIGINAL_NATIVE_TESTS),read(root,bind(root,ROLES.currentLegacyNativeTests)));
 for(const [role,p]of Object.entries(ROLES))programs[role]=bind(root,p);
 // Existing closed-loop/materializer code is already bound as frozen source
 // 153/155. Avoid redundant role aliases while retaining both exact sources.
 assert.equal(programs['frozen-source-153'].path,'scripts/lib/ai-painter-autonomous-closed-loop-v1.mjs');
 assert.equal(programs['frozen-source-155'].path,'scripts/lib/ai-painter-autonomous-package-materializer-v1.mjs');
 for(const [role,p]of Object.entries({...LOCAL_DEPLOYMENT_DEPENDENCY_ROLES,...SUPPORT_DEPENDENCY_ROLES}))programs[role]=bind(root,p);
 assert.deepEqual(programs.frozenProjectManifest,{path:ROLES.frozenProjectManifest,sha256:frozen['source-137'].sha256},'original manifest changed during collection');
 verifyProgramBindingAliases(programs);
 let bytes=0;const seen=new Map();
 for(const b of Object.values(programs)){const raw=read(root,b);assert.ok(raw.length<=1048576,'source file ceiling');
  if(seen.has(b.path))assert.equal(seen.get(b.path),b.sha256);else{seen.set(b.path,b.sha256);bytes+=raw.length;}
  assert.ok(bytes<=16777216,'unique source closure ceiling');}
 return programs;
}
export function verifyProgramBindingAliases(programs,{capabilityVersion=CAPABILITY}={}){
 assert.ok(programs&&typeof programs==='object'&&!Array.isArray(programs),'program bindings required');
 assert.ok(Object.keys(programs).length>=179&&Object.keys(programs).length<=sourceFileCountMaximum(capabilityVersion),'source role ceiling');
 const paths=new Map();
 for(const [role,b]of Object.entries(programs)){
  assert.match(role,/^[A-Za-z0-9._-]{1,80}$/u);
  assert.ok(!['__proto__','constructor','prototype'].includes(role),'unsafe source role');binding(b);
  if(paths.has(b.path)){assert.equal(paths.get(b.path),b.sha256,'source alias conflict');}
  paths.set(b.path,b.sha256);
 }
 return {roles:Object.keys(programs).length,uniquePaths:paths.size};
}
export function verifyProjectManifestTransition(original,current){
 assert.ok(original&&current&&original.scripts&&current.scripts,'manifest/scripts required');
 const additions={
  'control:ai-painter-ecology-decode1-quality':'node scripts/run-ai-painter-ecology-decode1-quality-v1.mjs',
  'control:ai-painter-ecology-terrain-detail-quality':'node scripts/run-ai-painter-ecology-terrain-detail-quality-v1.mjs',
  'control:ai-painter-object-support-structure-quality':'node scripts/run-ai-painter-object-support-structure-quality-v1.mjs'};
 const remaining=structuredClone(current);
 for(const [alias,command]of Object.entries(additions)){
  assert.equal(Object.hasOwn(original.scripts,alias),false,'historical manifest already has new alias');
  assert.equal(current.scripts[alias],command,'exact registered control alias required: '+alias);
  delete remaining.scripts[alias];
 }
 assert.deepEqual(remaining,original,'other manifest change refused');return true;
}
function currentProjectManifestBinding(root, frozen) {
  return io.bindLegacy179ProjectManifest(root, frozen, {
    historicalPath: ROLES.frozenProjectManifest, json, bind, verifyTransition: verifyProjectManifestTransition,
  });
}
export function verifyLocalDeploymentDependencyClosure(root, programs) {
  return io.verifyDeploymentSourceRoles(root, programs, { ...LOCAL_DEPLOYMENT_DEPENDENCY_ROLES, ...SUPPORT_DEPENDENCY_ROLES }, read);
}
export function validatePlan(root,plan){
 assert.equal(Object.hasOwn(plan,'resourceSuccessor'),false,'caller resource successor prohibited');
 assert.deepEqual(plan.configuration,deriveConfiguration(json(root,CANDIDATE)));
 verifyExecutionPolicy(root,plan.configuration);
 const model=validateModelIdentity(json(root,plan.modelBinding));
 const input={plan,planBinding:{path:plan.outputRoot+'/quality-plan.json',sha256:sha(JSON.stringify(plan))},
  packageBinding:{path:'.runtime/ai-painter/autonomous-closed-loop-packages/'+plan.packageId+'/package.json',sha256:sha('shape-only')},modelBinding:plan.modelBinding,modelIdentity:model};validate(input);
 assert.ok(read(root,SPECIFICATION).includes(Buffer.from('AI-PAINTER-SPEC-1.72')));
 assert.ok(read(root,SPECIFICATION).includes(Buffer.from('17.1')));
 const frozen=json(root,FROZEN_PLAN).programBindings;assert.equal(Object.keys(frozen).length,179);
 const currentManifest=currentProjectManifestBinding(root,frozen);
 verifyHistoricalProgramBindings(frozen,plan.programBindings,currentManifest);
 verifyNativeTestRename(read(root,ORIGINAL_NATIVE_TESTS),read(root,plan.programBindings.currentLegacyNativeTests));
 assert.deepEqual(plan.programBindings.frozenProjectManifest,{path:ROLES.frozenProjectManifest,sha256:frozen['source-137'].sha256},'historical manifest must retain original bytes');
 for(const [role,p]of Object.entries(ROLES))assert.equal(plan.programBindings[role]?.path,p);
 verifyLocalDeploymentDependencyClosure(root,plan.programBindings);
 const seen=new Map();let bytes=0;for(const b of Object.values(plan.programBindings)){const raw=read(root,b);assert.ok(raw.length<=1048576);if(!seen.has(b.path))bytes+=raw.length;else assert.equal(seen.get(b.path),b.sha256);seen.set(b.path,b.sha256);assert.ok(bytes<=16777216);}
 assert.deepEqual(plan.programBindings,finalProgramBindings(root),'exact current source closure required');
 const candidate=json(root,CANDIDATE);for(const key of ['datasetManifest','trainSplit','validationSplit'])assert.deepEqual(plan[key],candidate.frozenBindings[key]);
 return plan;
}
export const PRIOR_SUPPORT_CPU_ACCEPTANCE=Object.freeze({
 path:'.runtime/ai-painter/controller-repair-reviews/fix-a69-20261014/object-support-device-lifecycle-acceptance-v1.json',
 sha256:'9d693f0700ba9d2f445b01ea362894f030f2314852c039df9b80878a7d787ec4'});
export function verifySupportStructurePriorCpuEvidence(root){
 const prior=json(root,PRIOR_SUPPORT_CPU_ACCEPTANCE);
 assert.equal(prior.schemaVersion,'object-support-device-lifecycle-acceptance-v1');
 assert.equal(prior.status,'inactive_device_and_lifecycle_cpu_integration_completed');
 assert.equal(prior.capabilityVersion,CAPABILITY);assert.equal(prior.modelCapabilityVersion,MODEL_CAPABILITY);
 const summary=prior.testSummary;
 for(const key of ['passed','run','expected'])assert.equal(summary[key],90);
 for(const key of ['failures','errors','skipped'])assert.equal(summary[key],0);
 assert.equal(summary.success,true);assert.equal(summary.cudaInitialized,false);
 assert.equal(summary.cpuThreads,2);assert.equal(summary.interopThreads,2);
 assert.deepEqual(summary.guardedCalls,{cudaInitializationAttempts:0,realOptimizerConstruction:0,
  productionCheckpointLoads:0,realGeneratorForwards:0,imageDecodes:0,checkpointFileWrites:0});
 for(const flag of ['realGpuExecuted','realDataDecoded','realModelForwardExecuted','trainingStarted',
  'gpuQualified','visualQualified','formalStage4Qualified','runtimePublicationGranted'])assert.equal(prior[flag],false);
 assert.ok(Array.isArray(prior.sourceBindings)&&prior.sourceBindings.length===8,'exact prior eight-source CPU evidence');
 const expected=new Set([SUPPORT_DEPENDENCY_ROLES.supportLifecyclePolicy,SUPPORT_DEPENDENCY_ROLES.supportDeviceLoss,
  SUPPORT_DEPENDENCY_ROLES.supportDeviceBridge,ROLES.trainingProfile,ROLES.managedCheckpoint,ROLES.loop,
  SUPPORT_DEPENDENCY_ROLES.supportDeviceTests,ROLES.loopTests]);
 assert.deepEqual(new Set(prior.sourceBindings.map(b=>b.path)),expected);
 for(const b of prior.sourceBindings)read(root,b);
 assert.equal(prior.policy.path,SUPPORT_DEPENDENCY_ROLES.supportLifecyclePolicy);read(root,prior.policy);
 const tests=json(root,prior.tests);assert.ok(tests&&typeof tests==='object','bound CPU test evidence required');
 read(root,prior.priorRealCpuEvidence);
 return prior;
}
export function verifyExecutionPolicy(root,configuration){
 const policy=json(root,EXECUTION_POLICY);
 assert.equal(policy.schemaVersion,'ai-painter-object-support-structure-quality-execution-policy-v3');
 assert.equal(policy.status,'registered_bounded_candidate_route_not_qualified');
 assert.equal(policy.candidate,CAPABILITY);assert.equal(policy.modelCapability,MODEL_CAPABILITY);
 assert.equal(policy.executionProfile,EXECUTION_PROFILE);assert.equal(policy.entrypointPath,ADAPTER);
 assert.deepEqual({path:policy.formalSpecification.path,sha256:policy.formalSpecification.sha256},SPECIFICATION);
 const formal=read(root,SPECIFICATION);
 assert.ok(formal.includes(Buffer.from('AI-PAINTER-SPEC-1.72'))&&formal.includes(Buffer.from(EXECUTION_POLICY.path.split('/').at(-1))),
  'current execution specification required; historical CPU template is not admission');
 assert.deepEqual(policy.sourceCandidate,CANDIDATE);assert.deepEqual(policy.executionCeiling,configuration.executionCeiling);
 assert.deepEqual(policy.dataUse,configuration.dataUse);assert.deepEqual(policy.optimizer,configuration.optimizer);
 assert.deepEqual(policy.scope,configuration.scope && Object.fromEntries(Object.keys(policy.scope).map(k=>[k,configuration.scope[k]])));
 assert.equal(policy.gpuAdmission.sampleCount,48);assert.equal(policy.gpuAdmission.sampleSplit,'train');
 assert.equal(policy.gpuAdmission.optimizerUpdates,0);assert.equal(policy.gpuAdmission.optimizerConstruction,0);
 assert.equal(policy.gpuAdmission.generatorForwardsPerSample,1);
 assert.equal(policy.gpuAdmission.generatorAutogradPerSample,5);assert.equal(policy.gpuAdmission.discriminatorAutogradPerSample,1);
 assert.equal(policy.gpuAdmission.totalGeneratorAutograd,240);assert.equal(policy.gpuAdmission.totalDiscriminatorAutograd,48);
 assert.equal(policy.phaseResources.gpuAdmissionSeconds,configuration.gpuAdmissionSeconds);
 assert.equal(policy.phaseResources.cpuPreparationSeconds,240);assert.equal(policy.phaseResources.reviewSeconds,120);
 assert.deepEqual(policy.phaseResources,{cpuPreparationSeconds:240,gpuAdmissionSeconds:600,reviewSeconds:120,
  maxStreamBytes:8388608,cpuOutputBytes:8388608,qualificationAndReviewOutputBytes:16777216,
  captureMiB:64,captureMetadataReserveBytes:1048576,terminalReserveBytes:65536,
  programFileCountMaximum:256,programFileBytesMaximum:1048576,totalProgramBytesMaximum:16777216});
 assert.equal(policy.modelBoundary.changedTargetIndex,60);assert.equal(policy.modelBoundary.parameterCount,108);
 assert.equal(policy.modelBoundary.changedTargetName,'core.core.terrain.full_resolution_detail.layers.3.weight');
 assert.equal(policy.modelBoundary.parameterElements,2242687);assert.deepEqual(policy.modelBoundary.targetShape,[48,48,3,3]);
 assert.equal(policy.modelBoundary.freshInitializationOnly,true);assert.equal(policy.modelBoundary.failedStateMayInitialize,false);
 assert.equal(policy.modelBoundary.historicalCheckpointMayInitialize,false);assert.equal(policy.modelBoundary.otherLayersMayChange,false);
 assert.deepEqual(policy.lossDefinition,LOSS);assert.deepEqual(configuration.lossDefinition,LOSS);read(root,LOSS);
 assert.deepEqual(policy.gradientDefinition,GRADIENT);assert.deepEqual(configuration.gradientDefinition,GRADIENT);read(root,GRADIENT);
 assert.deepEqual(policy.integrationPolicy,INTEGRATION_POLICY);assert.deepEqual(configuration.integrationPolicy,INTEGRATION_POLICY);read(root,INTEGRATION_POLICY);
 assert.deepEqual(policy.priorCpuEvidence.originalNormativeBytes,CPU_BASELINE_SPECIFICATION);
 assert.ok(read(root,CPU_BASELINE_SPECIFICATION).includes(Buffer.from('AI-PAINTER-SPEC-1.69')));
 assert.equal(policy.priorCpuEvidence.normativeVersion,'AI-PAINTER-SPEC-1.69');
 assert.equal(policy.priorCpuEvidence.oldAttemptReplayAllowed,false);
 assert.equal(policy.priorCpuEvidence.grantsGpuOrTrainingQualification,false);
 assert.deepEqual(policy.priorCpuEvidence.integrationAcceptance,PRIOR_SUPPORT_CPU_ACCEPTANCE);
 const prior=verifySupportStructurePriorCpuEvidence(root);
 assert.deepEqual(policy.priorCpuEvidence.acceptance,prior.priorRealCpuEvidence);
 assert.deepEqual(policy.checkpointIdentity,{schema:'object-support-structure-quality-checkpoint-v1',
  configurationSchema:'object-support-structure-quality-configuration-v1',implementation:ROLES.managedCheckpoint,historicalMetadataRenamingAllowed:false});
 assert.deepEqual(policy.failureCapture,{gradientLabels:['actualTotal','structuredObjective','wholeFrameFidelity','objectCoreRgb','objectSupportStructure'],
  maxEpoch:24,maxGeneratorOptimizerSteps:1152,maxDiscriminatorOptimizerSteps:1152,maxCaptureBytes:67108864,retainPrimaryError:true});
 assert.equal(Object.hasOwn(policy,'currentExternalWorkBoundary'),false,'temporary external scope must not become local lifecycle policy');
 assert.deepEqual(policy.lifecycleBoundary,{"managedCpuPreparation":true,"samePackageGpuAdmission":true,"boundedTrainingAfterSamePackageGpuAdmission":true,"productionRegistryWrite":true,"oldEvidenceMutation":false,"qualificationOnlyStopsBeforeTraining":true,"cpuPreparationValidationLoaderReadOnly":{"split":"validation","exactSampleCount":8,"originalRgbAndConditionsOnly":true,"trainImageRead":false,"challengeImageRead":false,"regressionImageRead":false,"sourceMutation":false,"autograd":false,"checkpointSelection":false}});
 assert.deepEqual(policy.previousExecutionPolicy,PREVIOUS_EXECUTION_POLICY);read(root,PREVIOUS_EXECUTION_POLICY);
 assert.equal(policy.outputRoot,OUTPUT_ROOT);
 assert.equal(policy.sourceAssetsUse,'data_review_and_base_schedule_only_not_execution_qualification');
 assert.equal(configuration.sourceAssetsUse,policy.sourceAssetsUse);assert.deepEqual(configuration.sourceAssetsCandidate,CANDIDATE);
 assert.equal(Object.hasOwn(configuration,'sourceCandidate'),false,'configuration is an asset template, not old execution permission');
 return policy;
}
export function verifyCpuReport(raw,request,plan){
 const route=executionRoute(plan.capabilityVersion??request.configuration?.capabilityVersion??CAPABILITY);
 return verifyObjectSupportCpuReport(raw,request,plan,route.MODEL_CAPABILITY,{binding,validateModelIdentity});
}
export function verifyFinalAcceptance(root,plan){
 return readObjectSupportCpuAcceptance(root,plan,{json,bind,inside,verifyCpuReport});
}
export function validatePreparationNamespace(bindingValue,request,expected){
 binding(bindingValue);assert.equal(bindingValue.path,expected.outputRoot+'/local-prepare/request.json');
 assert.equal(request.schema,'ai-painter-local-prepare-request-v1');
 assert.equal(request.protocol,'ai-painter-local-control-v2');
 const route=executionRoute(request.capabilityVersion);
 assert.equal(request.candidateSelection,'object-support-structure-quality-v1');
 assert.equal(expected.outputRoot,route.OUTPUT_ROOT+'/'+expected.runId);
 for(const key of ['runId','packageId','outputRoot','programBindings','runtimeIdentity'])assert.deepEqual(request[key],expected[key]);
 assert.equal(request.requestId,expected.runId);assert.deepEqual(request.candidateBinding,CANDIDATE);
 assert.equal(request.executionPackage,null);assert.equal(request.automaticRetries,0);return request;
}
export function prepareCpuRequest({root,runId,packageId,preparationRequestBinding=null,capabilityVersion=CAPABILITY}){
 executionRoute(capabilityVersion);
 for(const id of [runId,packageId])assert.match(id,/^[a-z0-9][a-z0-9-]{7,127}$/u);assert.notEqual(runId,packageId);
 const candidate=json(root,CANDIDATE),outputRoot=OUTPUT_ROOT+'/'+runId,configuration=deriveConfiguration(candidate);
 verifyExecutionPolicy(root,configuration);
 // The owned CPU harness constructs and validates the actual fresh new factory;
 // only that report may introduce the newly computed immutable model binding.
 const programBindings=finalProgramBindings(root),runtime=runtimeIdentity(root),directory=inside(root,outputRoot);
 if(fs.existsSync(directory)){
  assert.ok(preparationRequestBinding,'existing Run requires its exact registered preparation request');
  assert.deepEqual(fs.readdirSync(directory).sort(),['local-prepare'],'existing model/CPU/consumed namespace refused');
  validatePreparationNamespace(preparationRequestBinding,json(root,preparationRequestBinding),{outputRoot,runId,packageId,programBindings,runtimeIdentity:runtime});
 }else assert.equal(preparationRequestBinding,null,'missing preparation namespace cannot borrow a request');
 return write(root,outputRoot+'/cpu-request.json',{schema:'object-support-structure-quality-cpu-request-v1',runId,packageId,
  outputRoot:outputRoot+'/cpu-entry',configuration,programBindings,
  modelIdentityOutput:outputRoot+'/model-identity.json',modelCapabilityVersion:MODEL_CAPABILITY,
  datasetManifest:candidate.frozenBindings.datasetManifest,trainSplit:candidate.frozenBindings.trainSplit,validationSplit:candidate.frozenBindings.validationSplit,
  formalSpecification:SPECIFICATION,sourceCandidate:CANDIDATE,runtimeIdentity:runtime});
}

export function preparePlan({root,requestBinding,finalCpuAcceptance}){
 const request=json(root,requestBinding),outputRoot=request.outputRoot.replace(/\/cpu-entry$/u,'');
 const acceptance=json(root,finalCpuAcceptance),raw=json(root,acceptance.report);
 const plan={...Object.fromEntries(['runId','packageId','configuration','programBindings','datasetManifest','trainSplit','validationSplit','formalSpecification','sourceCandidate','runtimeIdentity'].map(k=>[k,request[k]])),modelBinding:raw.modelBinding,dataClosure:raw.dataClosure,
   schema:PLAN_SCHEMA,executionProfile:executionRoute(request.configuration.capabilityVersion).EXECUTION_PROFILE,executionMode:'bounded-quality-training',capabilityVersion:request.configuration.capabilityVersion,
  outputRoot,finalCpuAcceptance,historicalCheckpointMayInitialize:false,trainingRestartAllowed:false};
 validatePlan(root,plan);verifyFinalAcceptance(root,plan);return write(root,outputRoot+'/quality-plan.json',plan);
}
export function makeInternalCandidate(root,planBinding){
 const plan=validatePlan(root,json(root,planBinding));verifyFinalAcceptance(root,plan);
 return {schemaVersion:'ai-painter-autonomous-closed-loop-candidate-v1',packageIdentity:plan.packageId,capabilityVersion:CAPABILITY,
  ownerAuthorizationRequired:false,maxInfrastructureRecoveryAttempts:0,outputRoot:plan.outputRoot,
  programFiles:Object.fromEntries(Object.entries(plan.programBindings).map(([role,b])=>[role,b.path])),
  inputEvidencePaths:[planBinding.path,...[SPECIFICATION,EXECUTION_POLICY,PREVIOUS_EXECUTION_POLICY,CPU_BASELINE_SPECIFICATION,LOSS,GRADIENT,INTEGRATION_POLICY,CANDIDATE,FROZEN_PLAN,plan.modelBinding,
   plan.datasetManifest,plan.trainSplit,plan.validationSplit,plan.finalCpuAcceptance,plan.dataClosure].map(b=>b.path)].filter((v,i,a)=>a.indexOf(v)===i),
  phaseAdapters:Object.fromEntries(PHASES.map(exportName=>[exportName,{path:ADAPTER,exportName}]))};
}
const contextLoader=io.createQualityContextLoader({validatePlan,verifyFinalAcceptance,json,bind,read,PHASES,ADAPTER,expectedCapability:plan=>plan.capabilityVersion});
export function loadContext(context){return contextLoader(context);}
