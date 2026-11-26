import { createCpuNegativeInputInspector, cpuNegativeInputLayout, createCpuNegativeLinkValidator } from './cpu-negative-input-inspector.mjs'
import { calculateCpuEvidenceMaximum, createCpuEvidenceWriter, createCpuOutputByteCounter, cpuRegistryFixtureBudgetTotal, createCpuRegistryFixtureLeaseValidator, createOwnedStopEvidenceRoot, createVerifiedNativeReceiptBudget, createVerifiedNativeOrdinaryBudget, createNativeAccountingRoots, createNativeEvidenceNamespace } from "./ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs"
// OSS-BIND-01-JS: support-structure binding; original Job and stop transport.
// Versioned ecology binding of the existing private Windows Job transport.
// The retained detail-weight receipt identifies transport, never candidate qualification.
// IO and AsyncLocalStorage accounting are shared with the existing store.
// No legacy plan admission, retry or resource successor; recovery is case-bound.
// Extracted from frozen detail-weight capture transport SHA-256
// 9b1d4516045fd80d53b2812ce2c3864b31a6c887b653e22c61b7011fccfa5e1e.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { performance } from "node:perf_hooks"
import { createCpuRegistryFixtureKeeper } from './cpu-registry-fixture-keeper.mjs'
import { createOwnedStopNativeControl, initializeOwnedStopControlEvidence } from "./ai-painter-owned-stop-native-control-v1.mjs"
import { processIdentity } from "./windows-process-identity.mjs"
import { createNativeOwnerCommand, nativeOwnerSourceIdentity, nativeBuildFailureObservation,
 createCompletionNativeFrameParser, createCompletionCleanupClock, validateCompletionNativeTimingProof } from "./ai-painter-decode1-entry-completion-native-owner-v1.mjs"
import { verifyCpuReport, inside, read, json, bind, write, sha, withOutputBudget, directoryBytes } from "./ai-painter-decode1-entry-weight-quality-package-chain-v1.mjs"
import { validatePlan, ROLES, runtimeIdentity, finalProgramBindings, deriveConfiguration,
 executionRoute, requiredProgramRoles, sourceFileCountMaximum, gpuAdmissionSeconds as admissionSeconds } from "./ai-painter-decode1-entry-weight-quality-package-chain-v1.mjs"
import {registeredTrainingInterfaces,validateModelIdentity} from "./ai-painter-decode1-entry-weight-quality-registration-v1.mjs"
import {consumeNativeOwnerChunk,deferCompletionParserUntilSpawn,createRetainedNativeStopSender,
 primaryErrorBeforeNativeFinalization} from "./ai-painter-owned-worker-stream.mjs"
export {consumeNativeOwnerChunk,deferCompletionParserUntilSpawn,primaryErrorBeforeNativeFinalization}
const SELF=fileURLToPath(import.meta.url),STREAM=8*1024*1024
const PROOF_BYTES=65536,OUTER_TERMINAL_BYTES=65536
const CAPABILITY="stage4_mvp256_dry_decode1_entry_weight_quality24_v1"
const ownedStopLedgers=new Map()
const prelaunchFailures=new WeakMap()

export function verifiedPrelaunchFailure(error,root,planBinding){
  const proof=prelaunchFailures.get(error)
  if(!proof)return null
  assert.equal(proof.root,path.resolve(root));assert.deepEqual(proof.reviewRecoveryPlan,planBinding)
  if(fs.existsSync(inside(root,'.runtime/ai-painter/owned-worker-guards/active.json')))return null
  return {...proof,nativeNotLaunched:true,nativeCleanupCertified:false}
}

const stopEvidenceRoot=createOwnedStopEvidenceRoot({inside,initializeOwnedStopControlEvidence,ownedStopLedgers})

export function operatorStopControlAvailability(environment=process.env) {
  return Buffer.byteLength(environment.AI_PET_WORLD_OPERATOR_SESSION_SECRET?.trim()??"")>=32
    ? {available:true,status:"stable_operator_secret_configured_not_authenticated"}
    : {available:false,status:"unavailable_stable_operator_secret_missing"}
}

// Inspection is read-only. It never installs an IO permission or a budget scope.
export const CPU_LINK_RESERVE_BYTES=3*16384
export { cpuNegativeInputLayout }
const nodeIdentity=s=>`${s.dev}:${s.ino}`
function inputError(logical,message,cause){return Object.assign(new Error(`${message}: ${logical}`,{cause}),{logicalPath:logical})}
export const validateCpuNegativeLink=createCpuNegativeLinkValidator({nodeIdentity,inputError})
export const CpuNegativeInputInspector = createCpuNegativeInputInspector({ inside, cpuNegativeInputLayout, nodeIdentity, inputError, validateCpuNegativeLink, CPU_LINK_RESERVE_BYTES })
const cpuScopes=new WeakMap()
function mintCpuInputs(root,outputRoot,executable,args,callIdentity){
  if(args.length!==6||args[2]!=="--cpu-request")return null
  assert.deepEqual(args.slice(0,3),["-B",inside(root,ROLES.cpuHarness),"--cpu-request"])
  assert.equal(args[4],"--sha256");const requestBinding={path:args[3],sha256:args[5]},request=json(root,requestBinding)
  const route=executionRoute(request.configuration.capabilityVersion)
  assert.equal(requestBinding.path,outputRoot+"/cpu-request.json");assert.equal(request.schema,"object-support-structure-quality-cpu-request-v1")
  assert.equal(outputRoot,route.OUTPUT_ROOT+"/"+request.runId)
  assert.equal(request.outputRoot,outputRoot+"/cpu-entry");assert.match(request.packageId,/^[a-z0-9][a-z0-9-]{7,127}$/u);assert.notEqual(request.packageId,request.runId)
  assert.deepEqual(request.formalSpecification,route.SPECIFICATION);read(root,route.SPECIFICATION)
  assert.deepEqual(request.configuration,deriveConfiguration(json(root,request.sourceCandidate),{capabilityVersion:route.CAPABILITY,trainingPreviewPolicy:request.configuration.trainingPreviewPolicy}))
  assert.deepEqual(request.programBindings,finalProgramBindings(root,{capabilityVersion:route.CAPABILITY}),"exact current source closure required")
  assert.deepEqual(request.runtimeIdentity,runtimeIdentity(root));assert.equal(path.resolve(executable),path.resolve(request.runtimeIdentity.python.absolutePath))
  for(const [role,logical]of Object.entries(requiredProgramRoles(root,route.CAPABILITY)))assert.equal(request.programBindings[role]?.path,logical)
  for(const value of Object.values(request.programBindings))read(root,value)
  const layout=cpuNegativeInputLayout(outputRoot);assert.equal(fs.existsSync(inside(root,layout.root)),false,"old CPU input arena cannot mint current scope")
  for(const logical of [layout.root,...layout.links.map(v=>v.target),layout.root+"/program-project/scripts",layout.root+"/program-data/hot/runtime"])
    fs.mkdirSync(inside(root,logical),{recursive:true})
  const inspector=new CpuNegativeInputInspector(root,layout)
  const runtime=path.join(root,".runtime"),physicalRuntime=fs.realpathSync.native(runtime)
  const declarationBinding=write(root,layout.root+"/input-declaration.json",{schema:"cpu-negative-input-declaration-v1",request:requestBinding,runId:request.runId,packageId:request.packageId,
    programBindings:request.programBindings,callIdentity,layout,formalMapping:{projectPhysical:fs.realpathSync.native(root),projectIdentity:nodeIdentity(fs.lstatSync(root,{bigint:true})),
      runtimeIdentity:nodeIdentity(fs.lstatSync(runtime,{bigint:true})),physicalRuntime,physicalRuntimeIdentity:nodeIdentity(fs.lstatSync(physicalRuntime,{bigint:true})),physicalInputRoot:inside(root,layout.root)},
    linkMetadataReserveBytes:CPU_LINK_RESERVE_BYTES,reserveIsMeasurement:false})
  return {root,outputRoot,requestBinding,declarationBinding,capabilityVersion:route.CAPABILITY,programBindings:request.programBindings,callIdentity,inspector,layout,acknowledged:new Set(),closed:false}
}
const cpuDiskBytes=createCpuOutputByteCounter({read,inside,directoryBytes,inputError})
const cpuPersist=createCpuEvidenceWriter({inside,sha,read,cpuDiskBytes,assertCpuNegativeInputBudget})
export function assertCpuNegativeInputBudget(diskBytes,newBytes,maximum){
  for(const value of [diskBytes,newBytes,maximum])assert.ok(Number.isSafeInteger(value)&&value>=0)
  assert.ok(maximum<=8*1024**2,"CPU ceiling may not expand")
  assert.ok(diskBytes+newBytes<=maximum,"CPU combined output budget")
}
export function hasLiveCpuFixtureCleanup(receipt){
  const scope=cpuScopes.get(receipt)
  if(!scope||!scope.closed||receipt.cpuNegativeInputs?.fixtureLinksRemoved!==true)return false
  scope.inspector.scan({requireRemoved:true,requireObserved:true});return true
}

// These ordinary CPU-fixture connections do not grant IO exceptions or native
// authority. Retain failed/unknown calls strongly; never close through GC.

const registryFixtureNames=Object.freeze(["dispatch","finalization","failure"])
export {cpuRegistryFixtureBudgetTotal}
export const validateCpuRegistryFixtureLeaseRequest=createCpuRegistryFixtureLeaseValidator(registryFixtureNames,"r")
function validateCpuRegistryKeeperRequest({root,entryRoot,requestBinding,declarationBinding,callIdentity,persist,measure,ceased,monitorEnded}){
    assert.equal(typeof persist,"function");assert.equal(typeof measure,"function")
    assert.equal(typeof ceased,"function");assert.equal(typeof monitorEnded,"function")
    const request=json(root,requestBinding),declaration=json(root,declarationBinding)
    assert.match(callIdentity,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u)
    assert.equal(declaration.callIdentity,callIdentity);assert.deepEqual(declaration.request,requestBinding)
    const route=executionRoute(request.configuration.capabilityVersion)
    assert.equal(request.outputRoot,entryRoot);assert.deepEqual(request.formalSpecification,route.SPECIFICATION)
    assert.equal(request.schema,"object-support-structure-quality-cpu-request-v1")
    assert.equal(entryRoot,route.OUTPUT_ROOT+"/"+request.runId+"/cpu-entry")
    assert.equal(requestBinding.path,entryRoot.replace(/\/cpu-entry$/u,"")+"/cpu-request.json")
    assert.equal(declaration.schema,"cpu-negative-input-declaration-v1")
    assert.equal(declaration.runId,request.runId);assert.equal(declaration.packageId,request.packageId)
    assert.equal(declarationBinding.path,entryRoot.replace(/\/cpu-entry$/u,"")+"/cpu-negative-inputs/input-declaration.json")
    const inputOwner=entryRoot.replace(/\/cpu-entry$/u,"")
    assert.deepEqual(declaration.layout,cpuNegativeInputLayout(inputOwner),"exact current CPU fixture layout")
    const runtime=path.join(root,".runtime"),physicalRuntime=fs.realpathSync.native(runtime)
    assert.deepEqual(declaration.formalMapping,{projectPhysical:fs.realpathSync.native(root),projectIdentity:nodeIdentity(fs.lstatSync(root,{bigint:true})),
      runtimeIdentity:nodeIdentity(fs.lstatSync(runtime,{bigint:true})),physicalRuntime,
      physicalRuntimeIdentity:nodeIdentity(fs.lstatSync(physicalRuntime,{bigint:true})),physicalInputRoot:inside(root,declaration.layout.root)},"actual CPU keeper formal mapping")
    assert.deepEqual(declaration.programBindings,request.programBindings)
    const currentPrograms=finalProgramBindings(root,{capabilityVersion:route.CAPABILITY})
    assert.deepEqual(request.programBindings,currentPrograms,"current CPU registry source closure")
    assert.equal(Object.keys(request.programBindings).length,Object.keys(currentPrograms).length)
    assert.equal(new Set(Object.values(request.programBindings).map(b=>b.path)).size,
      new Set(Object.values(currentPrograms).map(b=>b.path)).size)
    assert.ok(Object.keys(currentPrograms).length<=sourceFileCountMaximum(route.CAPABILITY),"CPU registry source role ceiling")
    const sourcePaths=new Set();let sourceBytes=0
    for(const binding of Object.values(request.programBindings)){
      const raw=read(root,binding)
      assert.ok(raw.length<=1048576,"CPU registry source file byte ceiling")
      if(!sourcePaths.has(binding.path)){sourcePaths.add(binding.path);sourceBytes+=raw.length}
      assert.ok(sourceBytes<=16*1024**2,"CPU registry unique source byte ceiling")
    }
    const capabilityVersion=route.CAPABILITY
    return {request, currentPrograms: root => finalProgramBindings(root, {capabilityVersion})}
}

export const CpuRegistryFixtureKeeper = createCpuRegistryFixtureKeeper({
  validateRequest: validateCpuRegistryKeeperRequest,
  inside, nodeIdentity, json, read, bind, registryFixtureNames, validateCpuRegistryFixtureLeaseRequest, cpuRegistryFixtureBudgetTotal, assertCpuNegativeInputBudget, OUTER_TERMINAL_BYTES
})

// Identity checks here remain independent even if the shape validator changes.
// A valid budget is not GPU, production, checkpoint or release admission.
export function nativeBudget(phase,{root,plan}={}) {
  assert.ok(["cpu","qualification","training","review"].includes(phase),"unknown native phase")
  if(phase!=="cpu") assert.ok(plan,"non-CPU native phase requires its own immutable support plan")
  let gpuAdmissionSeconds=720
  let completion=false
  if(plan) {
    const route=executionRoute(plan.capabilityVersion)
    completion=route.completion===true
    assert.equal(plan.schema,"object-support-structure-quality-plan-v1")
    assert.equal(plan.capabilityVersion,route.CAPABILITY)
    assert.equal(plan.executionProfile,route.EXECUTION_PROFILE)
    assert.ok(["bounded-quality-training","synthetic-cpu-bootstrap"].includes(plan.executionMode))
    if(phase==="training") assert.equal(plan.executionMode,"bounded-quality-training","bootstrap is not training admission")
    for(const key of ["runId","packageId"]) assert.match(plan[key],/^[a-z0-9][a-z0-9-]{7,127}$/u)
    assert.notEqual(plan.runId,plan.packageId)
    assert.equal(plan.outputRoot,route.OUTPUT_ROOT+"/"+plan.runId)
    assert.equal(plan.historicalCheckpointMayInitialize,false)
    assert.equal(plan.trainingRestartAllowed,false)
    assert.equal(Object.hasOwn(plan,"resourcePolicy"),false,"resource successor is not support budget authority")
    assert.equal(Object.hasOwn(plan,"effectiveExecutionCeiling"),false,"caller ceiling override prohibited")
    const config=plan.configuration
    assert.equal(config?.capabilityVersion,route.CAPABILITY)
    for(const [key,value] of Object.entries({maxWallSeconds:completion?null:8400,maxOutputMiB:128,cpuThreads:2,trainingAttempts:1,automaticRetries:0}))
      assert.equal(config.executionCeiling?.[key],value,"own support ceiling differs: "+key)
    if(completion)assert.equal(config.executionCeiling.trainingWallMode,"completion")
    gpuAdmissionSeconds=admissionSeconds(plan.capabilityVersion)
    assert.equal(config.gpuAdmissionSeconds,gpuAdmissionSeconds)
    // Source/configuration/program byte verification is the owner's new plan
    // validator. It provides budget shape and integrity, never qualification.
    validatePlan(root,plan)
  }
  return {timeoutMs:phase==="training"?(completion?null:8400000):phase==="qualification"?(gpuAdmissionSeconds===null?null:gpuAdmissionSeconds*1000):phase==="cpu"?240000:120000,streamBytes:STREAM,outputBytes:phase==="training"?128*1024**2:phase==="cpu"?8*1024**2:16*1024**2,
   ...(completion&&phase==="training"?{trainingWallMode:"completion",startupTimeoutMs:8400000}:{}),
   ...(gpuAdmissionSeconds===null&&phase==="qualification"?{gpuAdmissionWallMode:"completion",startupTimeoutMs:720000}:{})}
}

export function validateNativeReceipt({proof,ownerPid,bindingBase64,ownerClosed,protocolError,stdoutBytes,stderrBytes}) {
  return ownerClosed===true && !protocolError && proof!==null && typeof proof==="object" && Number.isInteger(ownerPid) && ownerPid>0 && proof.ownerPid===ownerPid && Number.isInteger(proof.rootPid) && proof.rootPid>0 && typeof proof.rootCreationDateUtc==="string" && proof.rootCreationDateUtc.length>0 && proof.bindingBase64===bindingBase64
    && proof.assignedBeforeResume===true && proof.killOnJobClose===true && proof.activeProcessesAfterCleanup===0
    && !proof.observationError && !proof.cleanupError && proof.stdoutBytes===stdoutBytes && proof.stderrBytes===stderrBytes
    && proof.streamClosureVersion==="bounded-stream-capture-v2" && proof.stdoutClosed===true && proof.stderrClosed===true
    && proof.transportCompleted===true && proof.streamCaptureError===null && proof.streamTransportError===null
}
const liveReceipts=new WeakSet();
const retainedReceiptBindings=new Map();
const liveReceiptSnapshots=new WeakMap();
const currentFailureCalls=new WeakMap();
export function hasLiveOwnedProof(receipt){
  if(receipt===null||typeof receipt!=="object"||!liveReceipts.has(receipt))return false
  const retained=liveReceiptSnapshots.get(receipt)
  try{return Boolean(retained&&JSON.stringify(receipt)===retained.snapshot)}catch{return false}
}
export function cleanupForCurrentCall(error,lastReceipt){const receipt=Object.hasOwn(error,"ownedReceipt")?error.ownedReceipt:lastReceipt;return hasLiveOwnedProof(receipt)}
function retainLiveOwnedReceipt(root,binding,receipt){
  assert.ok(liveReceipts.has(receipt),"same live native call required")
  const key=JSON.stringify([path.resolve(root),binding.path,binding.sha256])
  const snapshot=JSON.stringify(receipt)
  assert.equal(sha(snapshot+"\n"),binding.sha256,"live receipt bytes differ")
  read(root,binding)
  assert.equal(retainedReceiptBindings.has(key),false,"live receipt already retained")
  const retained={receipt,snapshot,root:path.resolve(root),binding:Object.freeze({...binding})}
  retainedReceiptBindings.set(key,retained);liveReceiptSnapshots.set(receipt,retained)
}
// A binding is only a lookup key. No disk proof can populate this private map.
export function requireLiveOwnedReceipt(root,binding){
  const key=JSON.stringify([path.resolve(root),binding?.path,binding?.sha256])
  const retained=retainedReceiptBindings.get(key)
  assert.ok(retained,"same retained native call required; stored proof grants no authority")
  assert.ok(hasLiveOwnedProof(retained.receipt),"same live native call required")
  assert.equal(JSON.stringify(retained.receipt),retained.snapshot,"retained live receipt mutated")
  read(root,binding)
  return retained.receipt
}
function verifyLiveReceiptForBudget(root,receipt){
  assert.ok(hasLiveOwnedProof(receipt),"same live native call required")
  const retained=liveReceiptSnapshots.get(receipt)
  assert.equal(path.resolve(root),retained.root,"live native root differs")
  read(root,retained.binding)
}

// Error records carry observations, never successful cleanup or write authority.
const SAFE_FAILURE_REASONS=new Set(["wall_timeout","cleanup_deadline","stream_limit","output_budget","native_protocol_error","native_frame_overflow","incomplete_frame",
 "stdout_close_failed","stderr_close_failed","stream_capture_error","stream_transport_error","native worker failed or cleanup unknown",
 "CPU registry keeper child cleanup unknown; connections retained","current CPU fixture cleanup required",
 "stream close unconfirmed","stream forwarding deadline",
 "same live CPU call required","same retained CPU call must confirm all fixture links removed","current native failure call required",
 "native failure parent changed","native failure source changed","native failure runtime changed","native failure evidence budget",
 "native failure evidence already exhausted","native failure root differs"]);
const SAFE_FAILURE_CODES=new Set(["ENOENT","EACCES","EPERM","EBUSY","EEXIST","ETIMEDOUT","ENOSPC","EIO","EINVAL","EPIPE","ERR_ASSERTION","OWNED_GUARD_BUSY"]);
export function primaryErrorForControlStream(primaryError,stopReason,error){
 if(primaryError)return primaryError;
 // A pipe failure after a requested stop is a secondary transport failure,
 // not a replacement for the already observed timeout/resource stop.
 return typeof stopReason==="string"&&(SAFE_FAILURE_REASONS.has(stopReason)||isResourceGuardMessage(stopReason))?new Error(stopReason):error;
}
export function boundedNativeFailureMetadata(error){
 const name=["Error","AssertionError","TypeError","SyntaxError","RangeError"].includes(error?.name)?error.name:"Error";
 const code=SAFE_FAILURE_CODES.has(error?.code)?error.code:null;
 const message=typeof error?.message==="string"?error.message:"";
 const resource=isResourceGuardMessage(message);
 const known=resource?"gpu_resource_guard":[...SAFE_FAILURE_REASONS].find(s=>message===s||message.startsWith(s+"\n"));
 const reason=known??(/^worker_exit_[0-9]{1,3}$/u.test(message)&&Number(message.slice(12))<=255?message:
  code==="ERR_ASSERTION"?"contract_assertion":code?"native_io_failure":"runtime_exception");
 const value={type:name,code,reason,messageRecorded:Boolean(known),untrustedMessageSuppressed:!known,rawStackRecorded:false};
 if(resource)value.message=message;
 if(Number.isSafeInteger(error?.errno)&&Math.abs(error.errno)<=2147483647)value.errno=error.errno;
 if(Number.isSafeInteger(error?.status)&&error.status>=-1&&error.status<=255)value.exitStatus=error.status;
 if(["open","read","write","mkdir","rename","unlink","stat","lstat","fstat","spawn"].includes(error?.syscall))value.operation=error.syscall;
 return value;
}
export function isResourceGuardMessage(message){
 if(typeof message!=="string"||!message.startsWith("GPU resource guard: ")||Buffer.byteLength(message)>2048)return false;
 try{
  const poll=JSON.parse(message.slice("GPU resource guard: ".length)),reasons=poll.triggered??poll.reasonCodes;
  return poll.gpuIndex===0&&typeof poll.gpuUuid==="string"&&/^GPU-[A-Za-z0-9-]+$/u.test(poll.gpuUuid)
   &&typeof (poll.sampledAtUtc??poll.observedAtUtc)==="string"&&Number.isFinite(Date.parse(poll.sampledAtUtc??poll.observedAtUtc))
   &&Number.isFinite(poll.freeVramMiB??poll.freeMiB)&&Number.isFinite(poll.temperatureC)
   &&poll.minimumFreeVramMiB===2048&&poll.maximumTemperatureC===85
   &&Array.isArray(reasons)&&reasons.length>0&&reasons.every(reason=>["free_vram_below_minimum","temperature_at_or_above_maximum"].includes(reason));
 }catch{return false;}
}
function rememberFailureCall(receipt,context){currentFailureCalls.set(receipt,context);return receipt;}
export function currentNativeFailureScope(root,receipt){
 const context=currentFailureCalls.get(receipt);assert.ok(context,"current native failure call required");
 assert.equal(path.resolve(root),context.root,"native failure root differs");context.verify();
 return Object.freeze({...context.identity,outputRoot:context.parentLogical,callIdentity:context.callIdentity,phase:context.phase});
}
export async function persistNativeFailureEvidence(root,receipt,error,stage){
 const context=currentFailureCalls.get(receipt);assert.ok(context,"current native failure call required");
 assert.equal(path.resolve(root),context.root,"native failure root differs");
 assert.ok(["preparation","preflight","qualification","training","review"].includes(stage),"native failure stage invalid");
 context.verify();
 const primaryError=boundedNativeFailureMetadata(error),value={schema:"object-support-structure-quality-native-failure-v1",status:"failed_closed",executionState:"failed_closed",
  ...context.identity,phase:context.phase,stage,callIdentity:context.callIdentity,recordedAtUtc:new Date().toISOString(),primaryError,
  streamObservation:context.streamObservation(),cleanupQualificationGranted:false,guardReleaseGranted:false,normalWriteQualificationGranted:false,
  automaticRetries:0,privateCpuFixture:context.privateCpuFixture===true};
 const bytes=Buffer.byteLength(JSON.stringify(value)+"\n");assert.ok(bytes<=16384,"native failure evidence budget");
 assert.ok(context.failureBytes+bytes<=OUTER_TERMINAL_BYTES,"native failure evidence already exhausted");
 const maximum=context.maximum();assert.ok(Number.isSafeInteger(maximum)&&maximum>=0,"native failure evidence budget");
 const disk=context.measure();assert.ok(disk+bytes<=maximum,"native failure evidence budget");
 const file=context.parentLogical+"/native-failure-"+context.callIdentity+"-"+crypto.randomUUID()+".json";
 const binding=context.persist(file,value,Math.min(maximum,disk+OUTER_TERMINAL_BYTES-context.failureBytes));
 context.failureBytes+=bytes;context.verify();return binding;
}
// CPU protocol fixture has real bounded file IO, but no native/production call.
// It can mint a diagnostic-only receipt solely in one fresh explicit child.
export function createNativeFailureProtocolFixtureForIsolatedTests(root){
 const declared=process.env.AI_PAINTER_STREAM_REPAIR_COMPONENT_ROOT;
 assert.ok(typeof declared==="string"&&path.isAbsolute(declared),"explicit failure fixture root required");
 const base=fs.realpathSync.native(declared),target=path.resolve(root),relative=path.relative(base,target);
 const project=path.resolve(path.dirname(SELF),"../.."),taskBase=inside(project,".runtime/ai-painter/controller-repair-reviews/fix-a69-20261014");
 const standalone=path.dirname(base)===taskBase&&/^private-cpu-fixtures-[a-f0-9-]{36}$/u.test(path.basename(base));
 const owned=[".runtime/ai-painter/object-support-structure-quality-executions",
  ".runtime/ai-painter/final-rgb-base-weight-quality-executions",
  ".runtime/ai-painter/joint-object-priority-quality-executions",
  ".runtime/ai-painter/decode1-entry-weight-quality-executions",
  ".runtime/ai-painter/decode1-entry-weight-quality-completion-executions",
  ".runtime/ai-painter/decode1-entry-weight-quality-completion-v2-executions",
  ".runtime/ai-painter/decode1-entry-weight-quality-same-call-v1-executions",...registeredTrainingInterfaces(project).map(profile=>profile.OUTPUT_ROOT)].some(logical=>{
   const ownedRelative=path.relative(inside(project,logical),base).replaceAll("\\","/");
   return /^[a-z0-9][a-z0-9-]{7,127}\/cpu-entry\/stream-failure-fixtures$/u.test(ownedRelative);
  });
 assert.ok(standalone||owned,"failure fixture outside declared task");
 assert.ok(relative&&!relative.startsWith("..")&&!path.isAbsolute(relative)&&!/[\\/]/u.test(relative),"failure fixture outside private parent");
 for(let current=base;;current=path.dirname(current)){assert.equal(fs.lstatSync(current).isSymbolicLink(),false);if(current===path.dirname(current))break;}
 assert.equal(fs.existsSync(target),false,"fresh failure fixture required");fs.mkdirSync(target);
 const source=path.join(target,"source.mjs"),runtime=path.join(target,"runtime.bin"),sourceBytes=Buffer.from("// isolated protocol source\n"),runtimeBytes=Buffer.from("not-an-executable\n");
 fs.writeFileSync(source,sourceBytes,{flag:"wx"});fs.writeFileSync(runtime,runtimeBytes,{flag:"wx"});
 const parentIdentity=nodeIdentity(fs.lstatSync(target,{bigint:true})),sourceHash=sha(sourceBytes),runtimeHash=sha(runtimeBytes),callIdentity=crypto.randomUUID();
 let debit=0;
 const receipt={phase:"cpu",cleanupConfirmed:false,processCleanupConfirmed:false,outputAccountingRoots:[target],budget:{outputBytes:8388608},cpuNegativeInputs:{fixtureLinksRemoved:false},streamBytes:{stdout:0,stderr:0}};
 cpuScopes.set(receipt,{closed:false,inspector:{scan:()=>({})},registryKeeper:{closedSidecarDebitBytes:()=>0}});
 const context={root:target,parentLogical:"",callIdentity,phase:"cpu",failureBytes:0,privateCpuFixture:true,
  identity:{capabilityVersion:CAPABILITY,runId:"private-stream-repair-run",packageId:"private-stream-repair-package"},
  verify:()=>{const stat=fs.lstatSync(target,{bigint:true});assert.ok(stat.isDirectory()&&!stat.isSymbolicLink()&&nodeIdentity(stat)===parentIdentity,"native failure parent changed");
   assert.equal(sha(fs.readFileSync(source)),sourceHash,"native failure source changed");assert.equal(sha(fs.readFileSync(runtime)),runtimeHash,"native failure runtime changed");},
  maximum:()=>8388608-debit,measure:()=>directoryBytes(target),
  streamObservation:()=>({closureVersion:"bounded-stream-capture-v2",stdoutClosed:false,stderrClosed:false,transportCompleted:false,captureErrorPresent:true,transportErrorPresent:null,streamBytes:debit}),
  persist:(logical,value,maximum)=>{context.verify();const filename=path.join(target,path.basename(logical));assert.match(path.basename(logical),/^native-failure-[a-f0-9-]{36}-[a-f0-9-]{36}\.json$/u);
   const raw=Buffer.from(JSON.stringify(value)+"\n");assert.ok(directoryBytes(target)+raw.length<=maximum,"native failure evidence budget");fs.writeFileSync(filename,raw,{flag:"wx"});return {path:filename,sha256:sha(raw)};}};
 rememberFailureCall(receipt,context);
 return Object.freeze({root:target,receipt,source,runtime,setDebit:bytes=>{assert.ok(Number.isSafeInteger(bytes)&&bytes>=0&&bytes<=8388608);debit=bytes;},
  evidenceFiles:()=>fs.readdirSync(target).filter(n=>n.startsWith("native-failure-"))});
}

const nativeEvidenceNamespace=createNativeEvidenceNamespace({schema:"object-support-structure-quality-native-evidence-root-v1",inside,sha,write,bind,json,read})
export const nativeAccountingRoots=createNativeAccountingRoots({schema:"object-support-structure-quality-native-evidence-root-v1",inside,json,bind,sha,read})
export const withNativeReceiptBudget=createVerifiedNativeReceiptBudget({verifyLiveReceiptForBudget,cpuScopes,hasLiveCpuFixtureCleanup,CPU_LINK_RESERVE_BYTES,OUTER_TERMINAL_BYTES,inside,directoryBytes,withOutputBudget})
export const withNativeOrdinaryBudget=createVerifiedNativeOrdinaryBudget({verifyLiveReceiptForBudget,cpuScopes,hasLiveCpuFixtureCleanup,CPU_LINK_RESERVE_BYTES,withOutputBudget})

export async function runNative(options) {
  assert.ok(options && typeof options === "object")
  const supported = ["root","outputRoot","phase","executable","args","onHeartbeat","abortReason","executionPlan","reviewRecoveryPlan"]
  for (const key of Object.keys(options)) assert.ok(supported.includes(key), "unsupported native option: "+key)
  const {root,outputRoot,phase,executable,args,onHeartbeat=()=>{},abortReason=()=>null,executionPlan=null,reviewRecoveryPlan=null}=options
  let nativePreparationEntered=false
  try{
  assert.equal(process.platform,"win32")
  assert.equal(typeof root,"string");assert.ok(path.isAbsolute(root))
  assert.equal(typeof executable,"string");assert.ok(path.isAbsolute(executable))
  assert.ok(Array.isArray(args)&&args.every(arg=>typeof arg==="string"&&!arg.includes("\0")))
  assert.equal(typeof onHeartbeat,"function");assert.equal(typeof abortReason,"function")
  let recovery=null
  if(reviewRecoveryPlan){
    assert.equal(executionPlan,null);assert.equal(phase,"review")
    const entry=await import('./ai-painter-decode1-entry-weight-quality-review-context.mjs')
    recovery=entry.recoveryNativeContext(root,reviewRecoveryPlan,onHeartbeat)
    assert.equal(outputRoot,recovery.plan.outputRoot+'/dry-review-owned')
    assert.equal(path.resolve(executable),path.resolve(recovery.original.runtimeIdentity.node.absolutePath))
    assert.deepEqual(args,[inside(root,ROLES.reviewDriver),'--independent-review-child',reviewRecoveryPlan.path,reviewRecoveryPlan.sha256])
  }
  const registeredExecution=executionPlan?executionRoute(executionPlan.capabilityVersion):phase==='cpu'?
    registeredTrainingInterfaces(root).find(route=>outputRoot.startsWith(route.OUTPUT_ROOT+'/')):null
  if(registeredExecution?.interfaceContract){
    if(executionPlan)assert.equal(outputRoot,registeredExecution.OUTPUT_ROOT+'/'+executionPlan.runId+(phase==='review'?'/dry-review-owned':''))
    else {const id=outputRoot.slice(registeredExecution.OUTPUT_ROOT.length+1);assert.ok(id.startsWith(registeredExecution.runPrefix)
      &&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id.slice(registeredExecution.runPrefix.length)),'registered CPU namespace required')}
  }else if(!recovery)assert.match(outputRoot,
    /^\.runtime\/ai-painter\/decode1-entry-weight-quality(?:-completion(?:-v2)?|-same-call-v1)?-executions\/[a-z0-9][a-z0-9-]{7,127}(?:\/dry-review-owned)?$/u)
  assert.equal(outputRoot.endsWith("/dry-review-owned"),phase==="review")
  if(executionPlan) assert.equal(outputRoot,executionPlan.outputRoot+(phase==="review"?"/dry-review-owned":""))
  const budget=recovery?{timeoutMs:recovery.budget.timeoutMs,streamBytes:recovery.budget.streamBytes,outputBytes:recovery.budget.outputBytes}:
    nativeBudget(phase,executionPlan?{root,plan:executionPlan}:undefined)
  if(executionPlan){
    const packagePath=".runtime/ai-painter/autonomous-closed-loop-packages/"+executionPlan.packageId+"/package.json",packageBinding=bind(root,packagePath)
    const base=["--package",packageBinding.path,"--sha256",packageBinding.sha256]
    assert.equal(path.resolve(executable),path.resolve(executionPlan.runtimeIdentity[phase==="review"?"node":"python"].absolutePath),"exact bound runtime required")
    if(phase==="qualification")assert.deepEqual(args,["-B",inside(root,ROLES.gpuQualifier),...base])
    else if(phase==="training"){const admission=bind(root,executionPlan.outputRoot+"/gpu-acceptance.json");assert.deepEqual(args,["-B",inside(root,ROLES.worker),...base,"--gpu",admission.path,"--gpu-sha256",admission.sha256])}
    else if(phase==="review"){const terminal=bind(root,executionPlan.outputRoot+"/worker-terminal.json");assert.deepEqual(args,[inside(root,ROLES.reviewDriver),...base,"--terminal",terminal.path,"--terminal-sha256",terminal.sha256])}
    else assert.deepEqual(args,["-B",inside(root,ROLES.worker),"--preflight",...base])
  }else if(!recovery){
    assert.equal(phase,"cpu");assert.equal(args.length,6);assert.deepEqual(args.slice(0,3),["-B",inside(root,ROLES.cpuHarness),"--cpu-request"]);assert.equal(args[4],"--sha256")
    const request=json(root,{path:args[3],sha256:args[5]});assert.equal(request.schema,"object-support-structure-quality-cpu-request-v1")
    assert.equal(path.resolve(executable),path.resolve(request.runtimeIdentity.python.absolutePath));assert.deepEqual(request.runtimeIdentity,runtimeIdentity(root))
  }
  const completionCall=phase==="training"&&budget.trainingWallMode==="completion"||phase==="qualification"&&budget.gpuAdmissionWallMode==="completion"
  const started=Date.now(),startedMonotonic=performance.now(),deadline=(recovery?.deadline??started+(completionCall?budget.startupTimeoutMs:budget.timeoutMs))-1000
  const guardRoot=inside(root,".runtime/ai-painter/owned-worker-guards"),guardPath=path.join(guardRoot,"active.json")
  nativePreparationEntered=true
  fs.mkdirSync(guardRoot,{recursive:true});const id=crypto.randomUUID(),scope=`${outputRoot}/owned-${phase}-${id}`
  if(fs.existsSync(guardPath))throw Object.assign(new Error("existing unknown guard refused"),{code:"OWNED_GUARD_BUSY",ownedReceipt:{cleanupConfirmed:false,guard:{path:guardPath,state:"existing_guard_refused"}}})
  fs.mkdirSync(inside(root,scope),{recursive:true})
  const cpuInputs=phase==="cpu"?mintCpuInputs(root,outputRoot,executable,args,id):null
  // Reuse the existing guard store's per-call namespace, not a long Run path.
  // Legacy csc creates temporary resources next to its output executable.
  const nativeEvidenceRoot=nativeEvidenceNamespace(root,outputRoot,scope)
  const record={identity:id,runnerPid:process.pid,recordedAtUtc:new Date().toISOString(),executable,
    executableSha256:sha(fs.readFileSync(executable)),helperSha256:sha(fs.readFileSync(SELF)),nativeOwnerSource:nativeOwnerSourceIdentity(),
    commandSha256:sha(JSON.stringify(args)),startedEvidence:inside(root,nativeEvidenceRoot+`/${id}-started.json`)},guardBytes=JSON.stringify(record)
  const accountingRoots=[...new Set(recovery?
    [recovery.plan.outputRoot,nativeEvidenceRoot,...recovery.accountingRoots]:
    nativeAccountingRoots(root,outputRoot,nativeEvidenceRoot,null,phase))]
  // Review's known final-output root may not yet exist. Materialize the exact
  // phase accounting roots once; live scans never treat vanished roots as empty.
  for(const logical of accountingRoots)fs.mkdirSync(inside(root,logical),{recursive:true})
  let retainedStreamBytes=0,registryKeeper=null,keeperActive=true,keeperCanClose=false,keeperMonitoringEnded=true,ownGuardHeld=false
  const diskBytes=()=>cpuInputs?cpuDiskBytes(cpuInputs,accountingRoots):accountingRoots.reduce((n,r)=>n+directoryBytes(inside(root,r)),0)
  const persist=(logical,value,maximum)=>cpuInputs?cpuPersist(cpuInputs,accountingRoots,maximum,logical,value):
    withOutputBudget({projectRoot:root,roots:accountingRoots,maximum,reserveBytes:0},()=>write(root,logical,value))
  const callInput=executionPlan??recovery?.plan??json(root,{path:args[3],sha256:args[5]});
  const failurePrograms=structuredClone(callInput.programBindings),parent=inside(root,outputRoot),parentIdentity=nodeIdentity(fs.lstatSync(parent,{bigint:true}));
  const runtimeStamp=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].map(String).join(":");
  const runtimePinned=runtimeStamp(fs.lstatSync(executable,{bigint:true}));
  const failureContext={root:path.resolve(root),parentLogical:outputRoot,callIdentity:id,phase,failureBytes:0,
    identity:{capabilityVersion:executionRoute(callInput.capabilityVersion??callInput.configuration?.capabilityVersion).CAPABILITY,runId:callInput.runId,packageId:callInput.packageId},
    verify:()=>{
      const current=inside(root,outputRoot),stat=fs.lstatSync(current,{bigint:true});
      assert.ok(stat.isDirectory()&&!stat.isSymbolicLink()&&nodeIdentity(stat)===parentIdentity,"native failure parent changed");
      for(const b of Object.values(failurePrograms))read(root,b);
      if(cpuInputs){read(root,cpuInputs.requestBinding);read(root,cpuInputs.declarationBinding);}
      assert.equal(runtimeStamp(fs.lstatSync(executable,{bigint:true})),runtimePinned,"native failure runtime changed");
    },
    maximum:()=>{
      let guardCharge=0;
      if(ownGuardHeld){const stat=fs.lstatSync(guardPath);assert.ok(stat.isFile()&&!stat.isSymbolicLink());assert.equal(fs.readFileSync(guardPath,"utf8"),guardBytes,"current CPU guard bytes changed");guardCharge=stat.size;}
      return budget.outputBytes-retainedStreamBytes-guardCharge;
    },measure:diskBytes,persist,
    streamObservation:()=>({closureVersion:null,stdoutClosed:null,stderrClosed:null,transportCompleted:null,captureErrorPresent:null,transportErrorPresent:null,streamBytes:retainedStreamBytes})};
  const outputBytes=()=>{
    if(registryKeeper&&keeperActive)registryKeeper.service()
    if(cpuInputs){
      for(const link of cpuInputs.inspector.scan().links)if(link.observedIdentity&&!cpuInputs.acknowledged.has(link.name)){
        persist(outputRoot+"/cpu-entry/negative-observation-"+link.name+".json",{schema:"cpu-negative-input-live-observation-v1",callIdentity:id,request:cpuInputs.requestBinding,
          link,observedAtUtc:new Date().toISOString()},(budget.ordinaryOutputLimitBytes??budget.outputBytes)-retainedStreamBytes-Buffer.byteLength(guardBytes))
        cpuInputs.acknowledged.add(link.name)
      }
    }
    // Include any observation writes and concurrent worker output in the same
    // fresh full scan. The former initial full scan counted the same files twice.
    const bytes=diskBytes()
    const total=bytes+Buffer.byteLength(guardBytes)
    registryKeeper?.recordScan({diskBytes:bytes-CPU_LINK_RESERVE_BYTES-registryKeeper.closedSidecarDebitBytes(),
      streamBytes:retainedStreamBytes,guardBytes:Buffer.byteLength(guardBytes),linkReserveBytes:CPU_LINK_RESERVE_BYTES})
    return total
  }
  if(cpuInputs){
    const entryRoot=outputRoot+"/cpu-entry";fs.mkdirSync(inside(root,entryRoot),{recursive:true})
    registryKeeper=new CpuRegistryFixtureKeeper({root,entryRoot,requestBinding:cpuInputs.requestBinding,
      declarationBinding:cpuInputs.declarationBinding,callIdentity:id,
      persist:(logical,value)=>persist(logical,value,budget.ordinaryOutputLimitBytes-retainedStreamBytes-Buffer.byteLength(guardBytes)),
      measure:()=>({diskBytes:diskBytes()-CPU_LINK_RESERVE_BYTES-registryKeeper.closedSidecarDebitBytes(),
        streamBytes:retainedStreamBytes,guardBytes:Buffer.byteLength(guardBytes),linkReserveBytes:CPU_LINK_RESERVE_BYTES}),
      ceased:()=>keeperCanClose,monitorEnded:()=>keeperMonitoringEnded})
    cpuInputs.registryKeeper=registryKeeper
  }
  let command
  try{
    const timing=completionCall?{mode:phase==="qualification"?"registered_qualification_completion":"registered_training_completion",phase,startupDeadlineUnixMs:deadline,
      policy:executionRoute(executionPlan.capabilityVersion).EXECUTION_POLICY,runId:executionPlan.runId,packageId:executionPlan.packageId}:
      Math.min(deadline,started+budget.timeoutMs-1000)
    if(recovery)onHeartbeat()
    command=createNativeOwnerCommand(executable,args,root,timing,1000,record,guardBytes)
    if(recovery)onHeartbeat()
    // Reserve worst-case serialized live receipts, native observation, and
    // bounded outer terminal records. This partitions, never enlarges, the
    // existing hard ceiling. JSON string escaping needs at most six bytes per
    // retained UTF-16 code unit. Native proof frames are independently bounded.
    const template={schema:"detail-weight-live-native-owner-receipt-v1",phase,budget,ownerIdentity:{pid:4294967295,identitySource:"retained_child_handle"},ownerClosed:false,proof:null,protocolError:null,ownerError:"",workerStderrTail:"",stopReason:null,streamBytes:{stdout:STREAM,stderr:STREAM},nativeBuild:command.nativeBuild,outputAccountingRoots:accountingRoots,guard:{path:guardPath,identity:id,state:"released_after_live_empty_job",nativeEvidenceRoot},cleanupConfirmed:false,elapsedMs:budget.timeoutMs}
    const maximumReceiptBytes=Buffer.byteLength(JSON.stringify(template)+"\n")+2*PROOF_BYTES+6*(8192+8192+2048+2048)+2048+(completionCall?4096:0)+(cpuInputs?PROOF_BYTES:0)
    const startedBytes=Buffer.byteLength(JSON.stringify({...record,ownerPid:4294967295,commandBinding:command.bindingBase64})+"\n")
    budget.maximumReceiptBytes=maximumReceiptBytes
    budget.terminalReserveBytes=Math.ceil((2*maximumReceiptBytes+PROOF_BYTES+OUTER_TERMINAL_BYTES+startedBytes)/65536)*65536
    budget.ordinaryOutputLimitBytes=budget.outputBytes-budget.terminalReserveBytes
    assert.ok(budget.ordinaryOutputLimitBytes>65536,"native terminal reservation exceeds phase ceiling")
    assert.ok(outputBytes()+startedBytes<=budget.ordinaryOutputLimitBytes,"native finalization capacity unavailable before guard")
  }
  catch(error){
    const compilerFailure=nativeBuildFailureObservation(error)
    const compilerExited=Boolean(command)||Boolean(compilerFailure&&compilerFailure.runnerPid===process.pid&&compilerFailure.guardIdentity===id&&compilerFailure.guardSha256===sha(guardBytes))
    error.ownedReceipt={schema:"object-support-structure-quality-pre-spawn-failure-v1",phase,budget,outputAccountingRoots:accountingRoots,cleanupConfirmed:false,guard:{path:guardPath,identity:id,state:"not_acquired"},nativeOwnerSpawnAttempted:false,workerStarted:false,compilerExited,compilerFailure,nativeBuild:command?.nativeBuild??null,error:String(error)}
    rememberFailureCall(error.ownedReceipt,failureContext);
    try{
      const finalReceipt={...error.ownedReceipt,cleanupConfirmed:true,cleanupBasis:"same_live_call_no_guard_or_native_owner_created"}
      const serialized=Buffer.byteLength(JSON.stringify(error.ownedReceipt)+"\n")+(compilerExited?Buffer.byteLength(JSON.stringify(finalReceipt)+"\n"):0)
      assert.ok(outputBytes()+serialized<=budget.outputBytes-OUTER_TERMINAL_BYTES,"pre-spawn final receipts must fit with reserve")
      const persistFailure=(logical,value)=>persist(logical,value,budget.outputBytes-OUTER_TERMINAL_BYTES)
      persistFailure(scope+"/original-receipt.json",error.ownedReceipt)
      if(compilerExited){
        error.receiptBinding=persistFailure(scope+"/release-receipt.json",finalReceipt);error.ownedReceipt=finalReceipt;rememberFailureCall(finalReceipt,failureContext);liveReceipts.add(finalReceipt);retainLiveOwnedReceipt(root,error.receiptBinding,finalReceipt)
      }
    }catch(secondary){liveReceipts.delete(error.ownedReceipt);error.secondaryEvidenceError=String(secondary);error.ownedReceipt.cleanupConfirmed=false}
    throw error
  }
  // Compilation consumes only CPU and private UUID evidence. The GPU/worker
  // lease is acquired afterwards, atomically, and always before owner spawn.
  try{fs.writeFileSync(guardPath,guardBytes,{flag:"wx"});ownGuardHeld=true}
  catch(error){error.code="OWNED_GUARD_BUSY";error.ownedReceipt={phase,cleanupConfirmed:false,guard:{path:guardPath,state:"existing_guard_refused"},nativeOwnerSpawnAttempted:false};rememberFailureCall(error.ownedReceipt,failureContext);throw error}
  const workerEnvironment={...process.env,DETAIL_WEIGHT_OUTPUT_ROOTS:JSON.stringify(accountingRoots),DETAIL_WEIGHT_BUDGET_PROJECT_ROOT:root,DETAIL_WEIGHT_OUTPUT_MAX:String(budget.ordinaryOutputLimitBytes-(cpuInputs?CPU_LINK_RESERVE_BYTES:0)),OMP_NUM_THREADS:"2",MKL_NUM_THREADS:"2",OPENBLAS_NUM_THREADS:"2",PYTHONDONTWRITEBYTECODE:"1"}
  if(recovery)Object.assign(workerEnvironment,{CUDA_VISIBLE_DEVICES:"-1",VIPS_CONCURRENCY:"2",UV_THREADPOOL_SIZE:"2",
    DETAIL_WEIGHT_OUTPUT_MAX:String(budget.ordinaryOutputLimitBytes-Buffer.byteLength(guardBytes))})
  if(cpuInputs){const tests=inside(root,outputRoot+"/cpu-entry/stream-failure-fixtures");fs.mkdirSync(tests,{recursive:false});workerEnvironment.AI_PAINTER_STREAM_REPAIR_COMPONENT_ROOT=tests;}
  if(cpuInputs)for(const key of ["T_Q4_112_COMPONENT_ROOT","T_Q4_112_COMPONENT_CALL","T_Q4_112_COMPONENT_REQUEST","T_Q4_88_REGISTRY_FIXTURE_ROOT"])delete workerEnvironment[key]
  return new Promise((resolve,reject)=>{
    let child;try{child=spawn(command.executable,command.args,{cwd:root,env:workerEnvironment,windowsHide:true,shell:false,stdio:["pipe","pipe","pipe"]})}catch(error){error.ownedReceipt={phase,budget,outputAccountingRoots:accountingRoots,streamBytes:{stdout:0,stderr:0},cleanupConfirmed:false,error:String(error),guard:{path:guardPath,state:"retained"}};rememberFailureCall(error.ownedReceipt,failureContext);try{error.receiptBinding=persist(scope+"/original-receipt.json",error.ownedReceipt,budget.outputBytes-OUTER_TERMINAL_BYTES)}catch(secondary){error.secondaryEvidenceError=boundedNativeFailureMetadata(secondary)}reject(error);return}
    let timer,force,final,stopFastTimer,stopSlowTimer,stopPrepareDeadline;let pending="",proof=null,protocolError=null,ownerError="",closed=false,stopReason=null,settled=false,primaryError=null,failedCpuReceipt=null,retainedGuardReleased=false
    let startedFrame=null,cleanupFrame=null
    let completionParser=null
    const completionCleanup=completionCall?createCompletionCleanupClock():null
    const armCompletionCleanup=(observedAt,reason)=>{
      if(!completionCall||completionCleanup.current())return
      const bounds=completionCleanup.start(observedAt,reason)
      clearTimeout(force);clearTimeout(final)
      force=setTimeout(()=>{try{child.kill("SIGKILL")}catch{}},Math.max(1,bounds.forceAt-Date.now()))
      final=setTimeout(()=>{stop("cleanup_deadline");finish()},Math.max(1,bounds.finalAt-Date.now()))
    }
    let stopControl=null,stopPreparing=false,operatorStopControl=operatorStopControlAvailability()
    if(operatorStopControl.available&&executionPlan&&["qualification","training"].includes(phase)) {
      try {
        const packagePath=".runtime/ai-painter/autonomous-closed-loop-packages/"+executionPlan.packageId+"/package.json"
        const packageBinding=bind(root,packagePath),registered=json(root,bind(root,".runtime/ai-painter/current-execution-registry/current.json")).activeExecution
        assert.equal(registered?.processId,process.pid,"stop supervisor differs from current process")
        const creation=processIdentity(process.pid)
        assert.equal(registered.processStartIdentity,creation,"stop supervisor creation differs")
        assert.equal(registered.runId,executionPlan.runId);assert.equal(registered.packageId,executionPlan.packageId)
        const descriptor=Object.freeze({callId:id,runId:executionPlan.runId,packageId:executionPlan.packageId,
          executionPackageSha256:packageBinding.sha256,supervisorProcessId:process.pid,
          supervisorProcessStartIdentity:creation,phase})
        const {callId,...callContext}=descriptor
        const readRetainedNativeCall=()=>child&&!closed&&!settled?descriptor:null
        const evidenceRoot=stopEvidenceRoot(root,executionPlan,packageBinding)
        stopControl=createOwnedStopNativeControl({projectRoot:root,evidenceRoot,
          expectedContext:Object.freeze({...callContext,executionPackagePath:packagePath}),readRetainedNativeCall})
        operatorStopControl={available:true,status:"same_retained_call_control_active",callId:id}
      } catch(error) {operatorStopControl={available:false,status:"unavailable_control_initialization_refused",error:String(error.message??error).slice(0,256)}}
    } else if(operatorStopControl.available) operatorStopControl={available:false,status:"unavailable_no_active_training_call"}
    keeperMonitoringEnded=false
    const buffers={stdout:[],stderr:[]},counts={stdout:0,stderr:0}
    const cpuEvidenceMaximum=()=>calculateCpuEvidenceMaximum({cpuInputs,retainedGuardReleased,guardPath,guardBytes,budget,counts,OUTER_TERMINAL_BYTES})
    const sendStop=createRetainedNativeStopSender(child,{isClosed:()=>closed,isSettled:()=>settled,hasTerminalFrame:()=>proof!==null,
      onError:error=>{primaryError=primaryErrorForControlStream(primaryError,stopReason,error);protocolError??=String(error).slice(0,2048)}})
    const stop=reason=>{if(reason instanceof Error)primaryError??=reason;if(!stopReason){stopReason=String(reason).slice(0,2048);armCompletionCleanup(Date.now(),stopReason);try{sendStop(stopReason)}catch(error){protocolError??=String(error)}}}
    const finish=()=>{
      if(settled)return;settled=true;
      // A closed retained owner cannot consume any newly activated fixture.
      if(cpuInputs&&closed)keeperActive=false
      const confirmed=validateNativeReceipt({proof,ownerPid:child.pid,bindingBase64:command.bindingBase64,ownerClosed:closed,protocolError,stdoutBytes:counts.stdout,stderrBytes:counts.stderr})
      primaryError=primaryErrorBeforeNativeFinalization({primaryError,stopReason,protocolError,proof});
      // An unknown CPU child retains its existing monitor and keeper. Deadline
      // failure must not turn into an unproved connection close while alive.
      if(!cpuInputs||confirmed||closed){clearInterval(timer);keeperMonitoringEnded=true}
      clearTimeout(force);clearTimeout(final);clearInterval(stopFastTimer);clearInterval(stopSlowTimer);clearTimeout(stopPrepareDeadline);child.stdin.destroy();child.stdout.destroy();child.stderr.destroy()
      const receipt={schema:"detail-weight-live-native-owner-receipt-v1",phase,budget,processCleanupConfirmed:confirmed,ownerIdentity:{pid:child.pid,identitySource:"retained_child_handle"},ownerClosed:closed,
        proof,protocolError,ownerError,workerStderrTail:Buffer.concat(buffers.stderr).toString("utf8").slice(-8192),stopReason,streamBytes:counts,nativeBuild:command.nativeBuild,outputAccountingRoots:accountingRoots,guard:{path:guardPath,identity:id,state:"retained",nativeEvidenceRoot},cleanupConfirmed:false,elapsedMs:completionCall?performance.now()-startedMonotonic:Date.now()-started,operatorStopControl,
        ...(completionCall?{startedAtUtc:new Date(started).toISOString(),endedAtUtc:new Date().toISOString(),
          durationScope:"owned_native_phase_including_build_start_transport_cleanup",nativeTimingObservation:{
            started:startedFrame?Object.fromEntries(Object.entries(startedFrame).filter(([key])=>key!=="bindingBase64")):null,
            cleanup:cleanupFrame?Object.fromEntries(Object.entries(cleanupFrame).filter(([key])=>key!=="bindingBase64")):null}}:{})}
      failureContext.streamObservation=()=>({closureVersion:proof?.streamClosureVersion==="bounded-stream-capture-v2"?proof.streamClosureVersion:null,
        stdoutClosed:typeof proof?.stdoutClosed==="boolean"?proof.stdoutClosed:null,stderrClosed:typeof proof?.stderrClosed==="boolean"?proof.stderrClosed:null,
        transportCompleted:typeof proof?.transportCompleted==="boolean"?proof.transportCompleted:null,
        captureErrorPresent:proof?.streamCaptureError==null?null:true,transportErrorPresent:proof?.streamTransportError==null?null:true,streamBytes:retainedStreamBytes});
      rememberFailureCall(receipt,failureContext);
      let fixtureCleanup=true
      if(cpuInputs){
        failedCpuReceipt=receipt
        keeperCanClose=confirmed&&closed
        try{
          if(keeperCanClose&&keeperMonitoringEnded){keeperActive=false;receipt.cpuRegistryFixtures=registryKeeper.release()}
          else {receipt.cpuRegistryFixtures=registryKeeper.receipt();throw new Error("CPU registry keeper child cleanup unknown; connections retained")}
          assert.equal(receipt.cpuRegistryFixtures.opened.length,3,"all three current SQLite fixture keepers required")
          assert.equal(receipt.cpuRegistryFixtures.childConsumptions.length,3,"all three current child keeper consumptions required")
          assert.deepEqual(receipt.cpuRegistryFixtures.consumptionErrors,[],"CPU registry keeper consumption invalid")
        }catch(error){fixtureCleanup=false;receipt.cpuRegistryFixtures=registryKeeper.receipt();receipt.cpuRegistryKeeperError=String(error);receipt.cpuRegistryKeeperErrorIsSecondary=primaryError!==null;stopReason??=String(error)}
        try{assert.deepEqual(cpuInputs.programBindings,finalProgramBindings(root,{capabilityVersion:cpuInputs.capabilityVersion}),"CPU source closure changed in current call");read(root,cpuInputs.requestBinding);read(root,cpuInputs.declarationBinding);
          receipt.cpuNegativeInputs={...cpuInputs.inspector.scan({requireRemoved:true,requireObserved:true}),declaration:cpuInputs.declarationBinding};cpuInputs.closed=true}
        catch(error){fixtureCleanup=false;receipt.cpuNegativeInputs={root:cpuInputs.layout.root,fixtureLinksRemoved:false,linkMetadataReserveBytes:CPU_LINK_RESERVE_BYTES,reserveIsMeasurement:false,error:String(error),logicalPath:error.logicalPath??cpuInputs.layout.root};stopReason??=String(error)}
        receipt.stopReason=stopReason;cpuScopes.set(receipt,cpuInputs)
      }
      try{
        // Original compact live receipt is persisted before optional audits.
        const finalShape={...receipt,cleanupConfirmed:confirmed,guard:{...receipt.guard,state:confirmed?"released_after_live_empty_job":"retained"}}
        const originalBytes=Buffer.byteLength(JSON.stringify(receipt)+"\n"),finalBytes=Buffer.byteLength(JSON.stringify(finalShape)+"\n")
        assert.ok(originalBytes<=budget.maximumReceiptBytes&&finalBytes<=budget.maximumReceiptBytes,"live receipt envelope exceeded")
        assert.ok(outputBytes()+counts.stdout+counts.stderr+originalBytes+finalBytes<=budget.outputBytes-OUTER_TERMINAL_BYTES,"final live receipts must fit reserved capacity")
        const persistReceipt=(logical,value)=>persist(logical,value,cpuInputs?cpuEvidenceMaximum():budget.outputBytes-counts.stdout-counts.stderr-OUTER_TERMINAL_BYTES)
        persistReceipt(scope+"/original-receipt.json",receipt)
        if(confirmed){assert.equal(fs.readFileSync(guardPath,"utf8"),guardBytes);fs.unlinkSync(guardPath);retainedGuardReleased=true;ownGuardHeld=false;receipt.cleanupConfirmed=true;receipt.guard.state="released_after_live_empty_job"}
        persistReceipt(scope+"/release-receipt.json",receipt)
        assert.ok(outputBytes()+counts.stdout+counts.stderr<=budget.outputBytes,"owned phase total output budget")
      }catch(error){receipt.cleanupConfirmed=false;receipt.persistenceError=String(error);receipt.secondaryEvidenceError=String(error)}
      let receiptBinding=null
      try{receiptBinding=bind(root,scope+"/release-receipt.json")}catch(error){receipt.persistenceError??=String(error);receipt.secondaryBindingError=String(error)}
      if(confirmed && receipt.cleanupConfirmed && !receipt.persistenceError && receiptBinding){
        try{liveReceipts.add(receipt);retainLiveOwnedReceipt(root,receiptBinding,receipt)}
        catch(error){liveReceipts.delete(receipt);receipt.cleanupConfirmed=false;receipt.persistenceError=String(error);receipt.secondaryEvidenceError=String(error)}
      }
      const value={stdout:Buffer.concat(buffers.stdout).toString("utf8"),stderr:Buffer.concat(buffers.stderr).toString("utf8"),ownedReceipt:receipt,receiptBinding}
      if(receipt.persistenceError || !receiptBinding || !receipt.cleanupConfirmed || !fixtureCleanup || protocolError || stopReason || proof?.exitCode!==0 || counts.stdout>STREAM || counts.stderr>STREAM){const error=primaryError??new Error(stopReason??protocolError??(proof?.exitCode ? `worker_exit_${proof.exitCode}` : receipt.persistenceError)??"native worker failed or cleanup unknown");Object.assign(error,value);if(receipt.persistenceError)error.secondaryEvidenceError=receipt.persistenceError;if(receipt.secondaryBindingError)error.secondaryBindingError=receipt.secondaryBindingError;reject(error)}else resolve(value)
    }
    child.stdout.on("data",chunk=>{
      pending=consumeNativeOwnerChunk(pending,chunk,{
        onFrame:line=>{if(line.startsWith("O:")||line.startsWith("E:")){const name=line[0]==="O"?"stdout":"stderr",raw=Buffer.from(line.slice(2),"base64");assert.equal(raw.toString("base64"),line.slice(2));counts[name]+=raw.length;retainedStreamBytes=counts.stdout+counts.stderr;if(counts.stdout+counts.stderr>budget.streamBytes)stop("stream_limit");else buffers[name].push(raw)}
          else if(completionCall&&(line.startsWith("S:")||line.startsWith("C:"))){assert.equal(typeof completionParser,"function","completion frame before retained owner spawn");const event=completionParser(line);
            if(event.kind==="started"){startedFrame=event.frame;if(!completionCleanup.current()){clearTimeout(force);clearTimeout(final)}}
            else{cleanupFrame=event.frame;armCompletionCleanup(event.frame.cleanupStartedAtUnixMs,event.frame.stopReason)}}
          else if(line.startsWith("R:")){assert.equal(proof,null);const raw=Buffer.from(line.slice(2),"base64");assert.equal(raw.toString("base64"),line.slice(2));assert.ok(raw.length<=PROOF_BYTES,"native proof envelope exceeded");proof=JSON.parse(raw.toString("utf8"));
            if(completionCall)validateCompletionNativeTimingProof(proof,{started:startedFrame,cleanup:cleanupFrame,ownerPid:child.pid,bindingBase64:command.bindingBase64})}else throw new Error("unknown native frame")
        },
        onError:error=>{primaryError??=error;protocolError=String(error).slice(0,2048);stop("native_protocol_error")},
        onOverflow:()=>{protocolError="native_frame_overflow";stop(protocolError)},
        account:()=>{if(outputBytes()+counts.stdout+counts.stderr>budget.ordinaryOutputLimitBytes)stop("output_budget")}
      });
    })
    child.stderr.on("data",raw=>{ownerError=(ownerError+raw.toString()).slice(0,8192)})
    child.on("error",error=>{primaryError??=error;protocolError=String(error).slice(0,2048);stop(error)})
    child.once("close",()=>{closed=true;clearInterval(stopFastTimer);clearInterval(stopSlowTimer);clearTimeout(stopPrepareDeadline);
      try{stopControl?.dispose()}catch(error){operatorStopControl={...operatorStopControl,disposeError:String(error?.message??error).slice(0,256)}}
      if(pending.trim())protocolError??="incomplete_frame";
      if(settled&&cpuInputs){
        keeperCanClose=validateNativeReceipt({proof,ownerPid:child.pid,bindingBase64:command.bindingBase64,ownerClosed:closed,protocolError,stdoutBytes:counts.stdout,stderrBytes:counts.stderr})
        if(!keeperCanClose){
          // A closed owner can no longer deliver a proof. End this observer,
          // retain unknown cleanup/guard/handles, and never turn it into a daemon.
          clearInterval(timer);keeperMonitoringEnded=true;keeperActive=false
          registryKeeper.recordEvidenceError("closed_owner_terminal_unknown_cleanup","owner closed without a usable current empty-Job proof; handles and guard retained")
          try{persist(scope+"/cpu-registry-terminal-unknown.json",{ownerClosed:true,processTreeCleanupConfirmed:false,
            observerEnded:true,handlesRetained:true,qualificationGranted:false,lifecycle:registryKeeper.receipt()},cpuEvidenceMaximum())}
          catch(error){registryKeeper.recordEvidenceError("terminal_unknown_evidence",error)}
          if(failedCpuReceipt)failedCpuReceipt.cpuRegistryFixtures=registryKeeper.receipt()
          return
        }
        clearInterval(timer);keeperMonitoringEnded=true;keeperActive=false
        // The earlier deadline path never attempted release. Complete only
        // that pending cleanup, once, with this call's real empty-Job proof.
        try{const cleanup=registryKeeper.release();persist(scope+"/late-cpu-registry-cleanup.json",cleanup,cpuEvidenceMaximum())}
        catch(error){registryKeeper.recordEvidenceError("late_cleanup",error)
          try{persist(scope+"/late-cpu-registry-cleanup-error.json",{error:String(error).slice(0,2048),lifecycle:registryKeeper.receipt()},cpuEvidenceMaximum())}
          catch(secondary){registryKeeper.recordEvidenceError("late_cleanup_error_persistence",secondary)}}
        if(failedCpuReceipt)failedCpuReceipt.cpuRegistryFixtures=registryKeeper.receipt()
        return
      }
      finish()})
    if(completionCall)deferCompletionParserUntilSpawn(child,pid=>createCompletionNativeFrameParser({
      bindingBase64:command.bindingBase64,ownerPid:pid,startupDeadlineUnixMs:deadline}),
      parser=>{completionParser=parser},error=>{primaryError??=error;protocolError=String(error).slice(0,2048);stop("native_protocol_error")})
    if(stopControl){
      stopFastTimer=setInterval(()=>{try{const reason=stopControl.abortReason();if(reason)stop(reason)}catch(error){stop(error)}},100)
      stopSlowTimer=setInterval(()=>{
        if(stopPreparing||closed||settled)return
        stopPreparing=true
        stopPrepareDeadline=setTimeout(()=>{
          try{stopControl.dispose()}catch(error){operatorStopControl={...operatorStopControl,disposeError:String(error?.message??error).slice(0,256)}}
          operatorStopControl={...operatorStopControl,available:false,status:"unavailable_prepare_deadline"}
          clearInterval(stopFastTimer);clearInterval(stopSlowTimer)
        },2000)
        Promise.resolve().then(()=>stopControl.preparePending()).catch(error=>{
          operatorStopControl={...operatorStopControl,lastPrepareError:String(error?.message??error).slice(0,256)}
        }).finally(()=>{clearTimeout(stopPrepareDeadline);stopPreparing=false})
      },500)
    }
    timer=setInterval(()=>{try{onHeartbeat(recovery?{roots:accountingRoots,maximum:budget.outputBytes-counts.stdout-counts.stderr-Buffer.byteLength(guardBytes)}:undefined);const reason=abortReason();if(reason)stop(reason);if((!completionCall||!startedFrame)&&Date.now()>=deadline)stop("wall_timeout");if(outputBytes()+counts.stdout+counts.stderr>budget.ordinaryOutputLimitBytes)stop("output_budget")}catch(error){stop(error)}},1000)
    const startupOrFiniteMs=completionCall?budget.startupTimeoutMs:budget.timeoutMs
    force=setTimeout(()=>{stop("wall_timeout");if(!completionCall)try{child.kill("SIGKILL")}catch{}},Math.max(1,started+startupOrFiniteMs-Date.now()-250))
    final=setTimeout(()=>{if(completionCall)stop("wall_timeout");else{stop("cleanup_deadline");finish()}},Math.max(1,started+startupOrFiniteMs-Date.now()))
    try{persist(nativeEvidenceRoot+`/${id}-started.json`,{...record,ownerPid:child.pid,commandBinding:command.bindingBase64},budget.ordinaryOutputLimitBytes-Buffer.byteLength(guardBytes)-retainedStreamBytes)}catch(error){primaryError??=error;protocolError=String(error).slice(0,2048);stop(error)}
  })
  }catch(error){
    // This capability exists only before any mkdir/build/guard/owner operation.
    // It certifies non-launch in this live call, never native Job cleanup.
    if(!nativePreparationEntered&&reviewRecoveryPlan&&phase==='review'
      &&!fs.existsSync(inside(root,'.runtime/ai-painter/owned-worker-guards/active.json'))){
      prelaunchFailures.set(error,{schema:'review-live-call-prelaunch-failure-v2',root:path.resolve(root),
        reviewRecoveryPlan:Object.freeze({path:reviewRecoveryPlan.path,sha256:reviewRecoveryPlan.sha256}),
        outputRoot,phase,supervisorPid:process.pid,observedAtUtc:new Date().toISOString(),
        actualNativeRunnerSha256:sha(fs.readFileSync(SELF)),nativePreparationEntered:false,
        nativeOwnerSpawnAttempted:false,guardAcquired:false,error:String(error).slice(0,4096)})
    }
    throw error
  }
}




export async function finalizeCpuAcceptance({root,requestBinding,result}){
 
 assert.ok(hasLiveOwnedProof(result.ownedReceipt),'same live CPU call required');assert.equal(result.ownedReceipt.proof?.exitCode,0);
 assert.equal(result.ownedReceipt.phase,'cpu');
 assert.ok(hasLiveCpuFixtureCleanup(result.ownedReceipt),'same retained CPU call must confirm all fixture links removed');
 const request=json(root,requestBinding),reportBinding=JSON.parse(result.stdout),raw=json(root,reportBinding);
 assert.equal(reportBinding.path,request.outputRoot+'/cpu-report.json');assert.deepEqual(raw.request,requestBinding);
 const plan={...request,outputRoot:request.outputRoot.replace(/\/cpu-entry$/u,'')};verifyCpuReport(raw,request,plan);
 assert.deepEqual(raw.initialModel,validateModelIdentity(json(root,raw.modelBinding)));
 return withNativeOrdinaryBudget(root,result.ownedReceipt,()=>write(root,plan.outputRoot+'/cpu-acceptance.json',{
  schema:'object-support-structure-quality-final-cpu-acceptance-v1',status:'passed',programBindings:request.programBindings,
  report:reportBinding,ownedReceipt:result.receiptBinding}));
}
