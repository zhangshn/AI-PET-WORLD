import { calculateCpuEvidenceMaximum, createCpuEvidenceWriter, createCpuOutputByteCounter, cpuRegistryFixtureBudgetTotal, createCpuRegistryFixtureLeaseValidator, createOwnedStopEvidenceRoot, createNativeReceiptBudget, createNativeOrdinaryBudget, createNativeAccountingRoots, createNativeEvidenceNamespace } from "./ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs"
import { createCpuNegativeInputInspector, cpuNegativeInputLayout, createCpuNegativeLinkValidator } from './cpu-negative-input-inspector.mjs'
// Independent quality version; original transport/framing/resource reserves.
// Versioned ecology binding of the existing private Windows Job transport.
// The receipt schema identifies the Job protocol, never model qualification.
// IO and AsyncLocalStorage accounting are shared with the existing store.
// No legacy plan admission, retry, review recovery or resource successor.
// Extracted from frozen detail-weight capture transport SHA-256
// 9b1d4516045fd80d53b2812ce2c3864b31a6c887b653e22c61b7011fccfa5e1e.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { createCpuRegistryFixtureKeeper } from './cpu-registry-fixture-keeper.mjs'
import { createOwnedStopNativeControl, initializeOwnedStopControlEvidence } from "./ai-painter-owned-stop-native-control-v1.mjs"
import { processIdentity } from "./windows-process-identity.mjs"
import { createNativeOwnerCommand, nativeOwnerSourceIdentity, nativeBuildFailureObservation } from "./ai-painter-owned-worker-native-v1.mjs"
import { verifyCpuReport, inside, read, json, bind, write, sha, withOutputBudget, directoryBytes } from "./ai-painter-ecology-quality-package-chain-v1.mjs"
import { validatePlan, ROLES, runtimeIdentity, finalProgramBindings, SPECIFICATION, CANDIDATE, deriveConfiguration } from "./ai-painter-ecology-quality-package-chain-v1.mjs"
const SELF=fileURLToPath(import.meta.url),STREAM=8*1024*1024
const PROOF_BYTES=65536,OUTER_TERMINAL_BYTES=65536
const CAPABILITY="stage4_mvp256_dry_factorized_ecology_quality_v1"
const PROFILE="factorized_ecology_quality_execution_v1"
const ownedStopLedgers=new Map()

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
  assert.equal(requestBinding.path,outputRoot+"/cpu-request.json");assert.equal(request.schema,"ecology-regime-quality-cpu-request-v1")
  assert.equal(outputRoot,".runtime/ai-painter/ecology-regime-quality-executions/"+request.runId)
  assert.equal(request.outputRoot,outputRoot+"/cpu-entry");assert.match(request.packageId,/^[a-z0-9][a-z0-9-]{7,127}$/u);assert.notEqual(request.packageId,request.runId)
  assert.deepEqual(request.formalSpecification,SPECIFICATION);read(root,SPECIFICATION)
  assert.deepEqual(request.configuration,deriveConfiguration(json(root,CANDIDATE)))
  assert.deepEqual(request.programBindings,finalProgramBindings(root),"exact current source closure required")
  assert.deepEqual(request.runtimeIdentity,runtimeIdentity(root));assert.equal(path.resolve(executable),path.resolve(request.runtimeIdentity.python.absolutePath))
  for(const [role,logical]of Object.entries(ROLES))assert.equal(request.programBindings[role]?.path,logical)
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
  return {root,outputRoot,requestBinding,declarationBinding,programBindings:request.programBindings,callIdentity,inspector,layout,acknowledged:new Set(),closed:false}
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
export const validateCpuRegistryFixtureLeaseRequest=createCpuRegistryFixtureLeaseValidator(registryFixtureNames,"registry-fixtures")
function validateCpuRegistryKeeperRequest({root,entryRoot,requestBinding,declarationBinding,callIdentity,persist,measure,ceased,monitorEnded}){
    assert.equal(typeof persist,"function");assert.equal(typeof measure,"function")
    assert.equal(typeof ceased,"function");assert.equal(typeof monitorEnded,"function")
    const request=json(root,requestBinding),declaration=json(root,declarationBinding)
    assert.match(callIdentity,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u)
    assert.equal(declaration.callIdentity,callIdentity);assert.deepEqual(declaration.request,requestBinding)
    assert.equal(request.outputRoot,entryRoot);assert.deepEqual(request.formalSpecification,SPECIFICATION)
    const component=request.schema==="cpu-negative-input-component-request-v1"
    if(component){
      assert.equal(request.taskId,"T-QV12-01");assert.equal(request.nativeOwnerAllowed,false)
      assert.equal(entryRoot,".runtime/ai-painter/controller-parallel-20261011/training-cpu-negative-inputs/quality-v1-t-qv12-01")
      assert.equal(request.callIdentity,callIdentity);assert.equal(requestBinding.path,entryRoot+"/component-request.json")
      assert.equal(declaration.schema,"cpu-negative-input-component-declaration-v1")
      assert.equal(declarationBinding.path,entryRoot+"/cpu-negative-inputs/input-declaration.json")
    }else{
      assert.equal(request.schema,"ecology-regime-quality-cpu-request-v1")
      assert.equal(entryRoot,".runtime/ai-painter/ecology-regime-quality-executions/"+request.runId+"/cpu-entry")
      assert.equal(requestBinding.path,entryRoot.replace(/\/cpu-entry$/u,"")+"/cpu-request.json")
      assert.equal(declaration.schema,"cpu-negative-input-declaration-v1")
      assert.equal(declaration.runId,request.runId);assert.equal(declaration.packageId,request.packageId)
      assert.equal(declarationBinding.path,entryRoot.replace(/\/cpu-entry$/u,"")+"/cpu-negative-inputs/input-declaration.json")
    }
    const inputOwner=component?entryRoot:entryRoot.replace(/\/cpu-entry$/u,"")
    assert.deepEqual(declaration.layout,cpuNegativeInputLayout(inputOwner),"exact current CPU fixture layout")
    const runtime=path.join(root,".runtime"),physicalRuntime=fs.realpathSync.native(runtime)
    assert.deepEqual(declaration.formalMapping,{projectPhysical:fs.realpathSync.native(root),projectIdentity:nodeIdentity(fs.lstatSync(root,{bigint:true})),
      runtimeIdentity:nodeIdentity(fs.lstatSync(runtime,{bigint:true})),physicalRuntime,
      physicalRuntimeIdentity:nodeIdentity(fs.lstatSync(physicalRuntime,{bigint:true})),physicalInputRoot:inside(root,declaration.layout.root)},"actual CPU keeper formal mapping")
    assert.deepEqual(declaration.programBindings,request.programBindings)
    const currentPrograms=finalProgramBindings(root)
    assert.deepEqual(request.programBindings,currentPrograms,"current CPU registry source closure")
    assert.equal(Object.keys(request.programBindings).length,Object.keys(currentPrograms).length)
    assert.equal(new Set(Object.values(request.programBindings).map(b=>b.path)).size,
      new Set(Object.values(currentPrograms).map(b=>b.path)).size)
    assert.ok(Object.keys(currentPrograms).length<=256,"CPU registry source role ceiling")
    const sourcePaths=new Set();let sourceBytes=0
    for(const binding of Object.values(request.programBindings)){
      const raw=read(root,binding)
      assert.ok(raw.length<=1048576,"CPU registry source file byte ceiling")
      if(!sourcePaths.has(binding.path)){sourcePaths.add(binding.path);sourceBytes+=raw.length}
      assert.ok(sourceBytes<=16*1024**2,"CPU registry unique source byte ceiling")
    }
    return {request, currentPrograms: finalProgramBindings}
}

export const CpuRegistryFixtureKeeper = createCpuRegistryFixtureKeeper({
  validateRequest: validateCpuRegistryKeeperRequest,
  inside, nodeIdentity, json, read, bind, registryFixtureNames, validateCpuRegistryFixtureLeaseRequest, cpuRegistryFixtureBudgetTotal, assertCpuNegativeInputBudget, OUTER_TERMINAL_BYTES
})

// Identity checks here remain independent even if the shape validator changes.
// A valid budget is not GPU, production, checkpoint or release admission.
export function nativeBudget(phase,{root,plan}={}) {
  assert.ok(["cpu","qualification","training","review"].includes(phase),"unknown native phase")
  if(phase==="training") assert.ok(plan,"training native budget requires its own immutable ecology plan")
  if(plan) {
    assert.equal(plan.schema,"ecology-regime-quality-plan-v1")
    assert.equal(plan.capabilityVersion,CAPABILITY)
    assert.equal(plan.executionProfile,PROFILE)
    assert.ok(["bounded-quality-training","synthetic-cpu-bootstrap"].includes(plan.executionMode))
    if(phase==="training") assert.equal(plan.executionMode,"bounded-quality-training","bootstrap is not training admission")
    for(const key of ["runId","packageId"]) assert.match(plan[key],/^[a-z0-9][a-z0-9-]{7,127}$/u)
    assert.notEqual(plan.runId,plan.packageId)
    assert.equal(plan.outputRoot,".runtime/ai-painter/ecology-regime-quality-executions/"+plan.runId)
    assert.equal(plan.historicalCheckpointMayInitialize,false)
    assert.equal(plan.trainingRestartAllowed,false)
    assert.equal(Object.hasOwn(plan,"resourcePolicy"),false,"resource successor is not ecology budget authority")
    assert.equal(Object.hasOwn(plan,"effectiveExecutionCeiling"),false,"caller ceiling override prohibited")
    const config=plan.configuration
    assert.equal(config?.capabilityVersion,CAPABILITY)
    for(const [key,value] of Object.entries({maxWallSeconds:2700,maxOutputMiB:128,cpuThreads:2,trainingAttempts:1,automaticRetries:0}))
      assert.equal(config.executionCeiling?.[key],value,"own ecology ceiling differs: "+key)
    assert.equal(config.gpuAdmissionSeconds,600)
    // Source/configuration/program byte verification is the owner's new plan
    // validator. It provides budget shape and integrity, never qualification.
    validatePlan(root,plan)
  }
  return {timeoutMs:phase==="training"?2700000:phase==="qualification"?600000:phase==="cpu"?240000:120000,streamBytes:STREAM,outputBytes:phase==="training"?128*1024**2:phase==="cpu"?8*1024**2:16*1024**2}
}

export function validateNativeReceipt({proof,ownerPid,bindingBase64,ownerClosed,protocolError,stdoutBytes,stderrBytes}) {
  return ownerClosed===true && !protocolError && proof!==null && typeof proof==="object" && Number.isInteger(ownerPid) && ownerPid>0 && proof.ownerPid===ownerPid && Number.isInteger(proof.rootPid) && proof.rootPid>0 && typeof proof.rootCreationDateUtc==="string" && proof.rootCreationDateUtc.length>0 && proof.bindingBase64===bindingBase64
    && proof.assignedBeforeResume===true && proof.killOnJobClose===true && proof.activeProcessesAfterCleanup===0
    && !proof.observationError && !proof.cleanupError && proof.stdoutBytes===stdoutBytes && proof.stderrBytes===stderrBytes
}
const liveReceipts=new WeakSet();
export function hasLiveOwnedProof(receipt){return receipt!==null && typeof receipt==="object" && liveReceipts.has(receipt)}
export function cleanupForCurrentCall(error,lastReceipt){const receipt=Object.hasOwn(error,"ownedReceipt")?error.ownedReceipt:lastReceipt;return hasLiveOwnedProof(receipt)}

const nativeEvidenceNamespace=createNativeEvidenceNamespace({schema:"detail-weight-native-evidence-root-v1",inside,sha,write,bind,json,read})
export const nativeAccountingRoots=createNativeAccountingRoots({schema:"detail-weight-native-evidence-root-v1",inside,json,bind,sha,read})
export const withNativeReceiptBudget=createNativeReceiptBudget({cpuScopes,hasLiveCpuFixtureCleanup,CPU_LINK_RESERVE_BYTES,OUTER_TERMINAL_BYTES,inside,directoryBytes,withOutputBudget})
export const withNativeOrdinaryBudget=createNativeOrdinaryBudget({cpuScopes,hasLiveCpuFixtureCleanup,CPU_LINK_RESERVE_BYTES,withOutputBudget})

export async function runNative(options) {
  assert.ok(options && typeof options === "object")
  const supported = ["root","outputRoot","phase","executable","args","onHeartbeat","abortReason","executionPlan"]
  for (const key of Object.keys(options)) assert.ok(supported.includes(key), "unsupported native option: "+key)
  const {root,outputRoot,phase,executable,args,onHeartbeat=()=>{},abortReason=()=>null,executionPlan=null}=options
  assert.equal(process.platform,"win32")
  assert.equal(typeof root,"string");assert.ok(path.isAbsolute(root))
  assert.equal(typeof executable,"string");assert.ok(path.isAbsolute(executable))
  assert.ok(Array.isArray(args)&&args.every(arg=>typeof arg==="string"&&!arg.includes("\0")))
  assert.equal(typeof onHeartbeat,"function");assert.equal(typeof abortReason,"function")
  assert.match(outputRoot,/^\.runtime\/ai-painter\/ecology-regime-quality-executions\/[a-z0-9][a-z0-9-]{7,127}(?:\/dry-review-owned)?$/u)
  assert.equal(outputRoot.endsWith("/dry-review-owned"),phase==="review")
  if(executionPlan) assert.equal(outputRoot,executionPlan.outputRoot+(phase==="review"?"/dry-review-owned":""))
  const budget=nativeBudget(phase,executionPlan?{root,plan:executionPlan}:undefined)
  const started=Date.now(),deadline=started+budget.timeoutMs-1000
  const guardRoot=inside(root,".runtime/ai-painter/owned-worker-guards"),guardPath=path.join(guardRoot,"active.json")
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
  const accountingRoots=[...new Set(nativeAccountingRoots(root,outputRoot,nativeEvidenceRoot,null,phase))]
  // Review's known final-output root may not yet exist. Materialize the exact
  // phase accounting roots once; live scans never treat vanished roots as empty.
  for(const logical of accountingRoots)fs.mkdirSync(inside(root,logical),{recursive:true})
  let retainedStreamBytes=0,registryKeeper=null,keeperActive=true,keeperCanClose=false,keeperMonitoringEnded=true
  const diskBytes=()=>cpuInputs?cpuDiskBytes(cpuInputs,accountingRoots):accountingRoots.reduce((n,r)=>n+directoryBytes(inside(root,r)),0)
  const persist=(logical,value,maximum)=>cpuInputs?cpuPersist(cpuInputs,accountingRoots,maximum,logical,value):
    withOutputBudget({projectRoot:root,roots:accountingRoots,maximum,reserveBytes:0},()=>write(root,logical,value))
  const outputBytes=()=>{
    if(registryKeeper&&keeperActive)registryKeeper.service()
    let bytes=diskBytes()
    if(cpuInputs){
      for(const link of cpuInputs.inspector.scan().links)if(link.observedIdentity&&!cpuInputs.acknowledged.has(link.name)){
        persist(outputRoot+"/cpu-entry/negative-observation-"+link.name+".json",{schema:"cpu-negative-input-live-observation-v1",callIdentity:id,request:cpuInputs.requestBinding,
          link,observedAtUtc:new Date().toISOString()},(budget.ordinaryOutputLimitBytes??budget.outputBytes)-retainedStreamBytes-Buffer.byteLength(guardBytes))
        cpuInputs.acknowledged.add(link.name)
      }
      bytes=diskBytes()
    }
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
    command=createNativeOwnerCommand(executable,args,root,Math.min(deadline,started+budget.timeoutMs-1000),1000,record,guardBytes)
    // Reserve worst-case serialized live receipts, native observation, and
    // bounded outer terminal records. This partitions, never enlarges, the
    // existing hard ceiling. JSON string escaping needs at most six bytes per
    // retained UTF-16 code unit. Native proof frames are independently bounded.
    const template={schema:"detail-weight-live-native-owner-receipt-v1",phase,budget,ownerIdentity:{pid:4294967295,identitySource:"retained_child_handle"},ownerClosed:false,proof:null,protocolError:null,ownerError:"",workerStderrTail:"",stopReason:null,streamBytes:{stdout:STREAM,stderr:STREAM},nativeBuild:command.nativeBuild,outputAccountingRoots:accountingRoots,guard:{path:guardPath,identity:id,state:"released_after_live_empty_job",nativeEvidenceRoot},cleanupConfirmed:false,elapsedMs:budget.timeoutMs}
    const maximumReceiptBytes=Buffer.byteLength(JSON.stringify(template)+"\n")+2*PROOF_BYTES+6*(8192+8192+2048+2048)+2048+(cpuInputs?PROOF_BYTES:0)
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
    error.ownedReceipt={schema:"detail-weight-pre-spawn-failure-v1",phase,budget,outputAccountingRoots:accountingRoots,cleanupConfirmed:false,guard:{path:guardPath,identity:id,state:"not_acquired"},nativeOwnerSpawnAttempted:false,workerStarted:false,compilerExited,compilerFailure,nativeBuild:command?.nativeBuild??null,error:String(error)}
    try{
      const finalReceipt={...error.ownedReceipt,cleanupConfirmed:true,cleanupBasis:"same_live_call_no_guard_or_native_owner_created"}
      const serialized=Buffer.byteLength(JSON.stringify(error.ownedReceipt)+"\n")+(compilerExited?Buffer.byteLength(JSON.stringify(finalReceipt)+"\n"):0)
      assert.ok(outputBytes()+serialized<=budget.outputBytes-OUTER_TERMINAL_BYTES,"pre-spawn final receipts must fit with reserve")
      const persistFailure=(logical,value)=>persist(logical,value,budget.outputBytes-OUTER_TERMINAL_BYTES)
      persistFailure(scope+"/original-receipt.json",error.ownedReceipt)
      if(compilerExited){
        error.receiptBinding=persistFailure(scope+"/release-receipt.json",finalReceipt);error.ownedReceipt=finalReceipt;liveReceipts.add(finalReceipt)
      }
    }catch(secondary){error.secondaryEvidenceError=String(secondary);error.ownedReceipt.cleanupConfirmed=false}
    throw error
  }
  // Compilation consumes only CPU and private UUID evidence. The GPU/worker
  // lease is acquired afterwards, atomically, and always before owner spawn.
  try{fs.writeFileSync(guardPath,guardBytes,{flag:"wx"})}
  catch(error){error.code="OWNED_GUARD_BUSY";error.ownedReceipt={phase,cleanupConfirmed:false,guard:{path:guardPath,state:"existing_guard_refused"},nativeOwnerSpawnAttempted:false};throw error}
  const workerEnvironment={...process.env,DETAIL_WEIGHT_OUTPUT_ROOTS:JSON.stringify(accountingRoots),DETAIL_WEIGHT_BUDGET_PROJECT_ROOT:root,DETAIL_WEIGHT_OUTPUT_MAX:String(budget.ordinaryOutputLimitBytes-(cpuInputs?CPU_LINK_RESERVE_BYTES:0)),OMP_NUM_THREADS:"2",MKL_NUM_THREADS:"2",OPENBLAS_NUM_THREADS:"2",PYTHONDONTWRITEBYTECODE:"1"}
  if(cpuInputs)for(const key of ["T_Q4_112_COMPONENT_ROOT","T_Q4_112_COMPONENT_CALL","T_Q4_112_COMPONENT_REQUEST","T_Q4_88_REGISTRY_FIXTURE_ROOT"])delete workerEnvironment[key]
  return new Promise((resolve,reject)=>{
    let child;try{child=spawn(command.executable,command.args,{cwd:root,env:workerEnvironment,windowsHide:true,shell:false,stdio:["pipe","pipe","pipe"]})}catch(error){error.ownedReceipt={phase,budget,outputAccountingRoots:accountingRoots,streamBytes:{stdout:0,stderr:0},cleanupConfirmed:false,error:String(error),guard:{path:guardPath,state:"retained"}};try{error.receiptBinding=persist(scope+"/original-receipt.json",error.ownedReceipt,budget.outputBytes-OUTER_TERMINAL_BYTES)}catch(secondary){error.secondaryEvidenceError=String(secondary)}reject(error);return}
    let timer,force,final,stopFastTimer,stopSlowTimer,stopPrepareDeadline;let pending="",proof=null,protocolError=null,ownerError="",closed=false,stopReason=null,settled=false,primaryError=null,failedCpuReceipt=null,retainedGuardReleased=false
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
    const stop=reason=>{if(reason instanceof Error)primaryError??=reason;if(!stopReason){stopReason=String(reason).slice(0,2048);if(!child.stdin.destroyed){try{child.stdin.write(Buffer.from(stopReason).toString("base64")+"\n")}catch(error){protocolError??=String(error)}}}}
    const finish=()=>{
      if(settled)return;settled=true;
      // A closed retained owner cannot consume any newly activated fixture.
      if(cpuInputs&&closed)keeperActive=false
      const confirmed=validateNativeReceipt({proof,ownerPid:child.pid,bindingBase64:command.bindingBase64,ownerClosed:closed,protocolError,stdoutBytes:counts.stdout,stderrBytes:counts.stderr})
      // An unknown CPU child retains its existing monitor and keeper. Deadline
      // failure must not turn into an unproved connection close while alive.
      if(!cpuInputs||confirmed||closed){clearInterval(timer);keeperMonitoringEnded=true}
      clearTimeout(force);clearTimeout(final);clearInterval(stopFastTimer);clearInterval(stopSlowTimer);clearTimeout(stopPrepareDeadline);child.stdin.destroy();child.stdout.destroy();child.stderr.destroy()
      const receipt={schema:"detail-weight-live-native-owner-receipt-v1",phase,budget,processCleanupConfirmed:confirmed,ownerIdentity:{pid:child.pid,identitySource:"retained_child_handle"},ownerClosed:closed,
        proof,protocolError,ownerError,workerStderrTail:Buffer.concat(buffers.stderr).toString("utf8").slice(-8192),stopReason,streamBytes:counts,nativeBuild:command.nativeBuild,outputAccountingRoots:accountingRoots,guard:{path:guardPath,identity:id,state:"retained",nativeEvidenceRoot},cleanupConfirmed:false,elapsedMs:Date.now()-started,operatorStopControl}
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
        }catch(error){fixtureCleanup=false;receipt.cpuRegistryFixtures=registryKeeper.receipt();receipt.cpuRegistryKeeperError=String(error);stopReason??=String(error)}
        try{assert.deepEqual(cpuInputs.programBindings,finalProgramBindings(root),"CPU source closure changed in current call");read(root,cpuInputs.requestBinding);read(root,cpuInputs.declarationBinding);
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
        if(confirmed){assert.equal(fs.readFileSync(guardPath,"utf8"),guardBytes);fs.unlinkSync(guardPath);retainedGuardReleased=true;receipt.cleanupConfirmed=true;receipt.guard.state="released_after_live_empty_job"}
        persistReceipt(scope+"/release-receipt.json",receipt)
        assert.ok(outputBytes()+counts.stdout+counts.stderr<=budget.outputBytes,"owned phase total output budget")
      }catch(error){receipt.cleanupConfirmed=false;receipt.persistenceError=String(error);receipt.secondaryEvidenceError=String(error)}
      let receiptBinding=null
      try{receiptBinding=bind(root,scope+"/release-receipt.json")}catch(error){receipt.persistenceError??=String(error);receipt.secondaryBindingError=String(error)}
      if(confirmed && receipt.cleanupConfirmed && !receipt.persistenceError && receiptBinding)liveReceipts.add(receipt);
      const value={stdout:Buffer.concat(buffers.stdout).toString("utf8"),stderr:Buffer.concat(buffers.stderr).toString("utf8"),ownedReceipt:receipt,receiptBinding}
      if(receipt.persistenceError || !receiptBinding || !receipt.cleanupConfirmed || !fixtureCleanup || protocolError || stopReason || proof?.exitCode!==0 || counts.stdout>STREAM || counts.stderr>STREAM){const error=primaryError??new Error(stopReason??protocolError??(proof?.exitCode ? `worker_exit_${proof.exitCode}` : receipt.persistenceError)??"native worker failed or cleanup unknown");Object.assign(error,value);if(receipt.persistenceError)error.secondaryEvidenceError=receipt.persistenceError;if(receipt.secondaryBindingError)error.secondaryBindingError=receipt.secondaryBindingError;reject(error)}else resolve(value)
    }
    child.stdout.on("data",chunk=>{
      pending+=chunk.toString("ascii");let index
      while((index=pending.indexOf("\n"))>=0){const line=pending.slice(0,index).trimEnd();pending=pending.slice(index+1)
        try{if(line.startsWith("O:")||line.startsWith("E:")){const name=line[0]==="O"?"stdout":"stderr",raw=Buffer.from(line.slice(2),"base64");assert.equal(raw.toString("base64"),line.slice(2));counts[name]+=raw.length;retainedStreamBytes=counts.stdout+counts.stderr;if(counts.stdout+counts.stderr>STREAM)stop("stream_limit");else{buffers[name].push(raw);if(outputBytes()+counts.stdout+counts.stderr>budget.ordinaryOutputLimitBytes)stop("output_budget")}}
          else if(line.startsWith("R:")){assert.equal(proof,null);const raw=Buffer.from(line.slice(2),"base64");assert.equal(raw.toString("base64"),line.slice(2));assert.ok(raw.length<=PROOF_BYTES,"native proof envelope exceeded");proof=JSON.parse(raw.toString("utf8"))}else throw new Error("unknown native frame")
        }catch(error){primaryError??=error;protocolError=String(error).slice(0,2048);stop("native_protocol_error")}}
      if(pending.length>65536){protocolError="native_frame_overflow";pending="";stop(protocolError)}
    })
    child.stderr.on("data",raw=>{ownerError=(ownerError+raw.toString()).slice(0,8192)})
    child.stdin.on("error",error=>{primaryError??=error;protocolError??=String(error).slice(0,2048)})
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
    timer=setInterval(()=>{try{onHeartbeat();const reason=abortReason();if(reason)stop(reason);if(Date.now()>=deadline)stop("wall_timeout");if(outputBytes()+counts.stdout+counts.stderr>budget.ordinaryOutputLimitBytes)stop("output_budget")}catch(error){stop(error)}},1000)
    force=setTimeout(()=>{stop("wall_timeout");try{child.kill("SIGKILL")}catch{}},Math.max(1,started+budget.timeoutMs-Date.now()-250))
    final=setTimeout(()=>{stop("cleanup_deadline");finish()},Math.max(1,started+budget.timeoutMs-Date.now()))
    try{persist(nativeEvidenceRoot+`/${id}-started.json`,{...record,ownerPid:child.pid,commandBinding:command.bindingBase64},budget.ordinaryOutputLimitBytes-Buffer.byteLength(guardBytes)-retainedStreamBytes)}catch(error){primaryError??=error;protocolError=String(error).slice(0,2048);stop(error)}
  })
}

export async function finalizeCpuAcceptance({root,requestBinding,result}){
 
 assert.ok(hasLiveOwnedProof(result.ownedReceipt),'same live CPU call required');assert.equal(result.ownedReceipt.proof?.exitCode,0);
 assert.equal(result.ownedReceipt.phase,'cpu');
 assert.ok(hasLiveCpuFixtureCleanup(result.ownedReceipt),'same retained CPU call must confirm all fixture links removed');
 const request=json(root,requestBinding),reportBinding=JSON.parse(result.stdout),raw=json(root,reportBinding);
 assert.equal(reportBinding.path,request.outputRoot+'/cpu-report.json');assert.deepEqual(raw.request,requestBinding);
 const plan={...request,outputRoot:request.outputRoot.replace(/\/cpu-entry$/u,'')};verifyCpuReport(raw,request,plan);
 assert.deepEqual(raw.initialModel,json(root,request.modelBinding));
 return withNativeOrdinaryBudget(root,result.ownedReceipt,()=>write(root,plan.outputRoot+'/cpu-acceptance.json',{
  schema:'ecology-regime-quality-final-cpu-acceptance-v1',status:'passed',programBindings:request.programBindings,
  report:reportBinding,ownedReceipt:result.receiptBinding}));
}
