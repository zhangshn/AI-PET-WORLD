import { writeExclusiveEvidence } from './exclusive-evidence-write.mjs';
// Internal immutable plan/package checks. No qualification by caller flags.
import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { AsyncLocalStorage } from "node:async_hooks"
import { physicalRuntimeRoot } from "./ai-pet-world-storage.mjs"
const outputBudgetContext=new AsyncLocalStorage()
export const CAPABILITY = "stage4_mvp256_dry_appearance_regime_detail_weight_precision_v1"
export const PLAN_SCHEMA = "detail-weight-capture-managed-plan-v1"
export const EXECUTION_PROFILE = "detail_weight_failure_capture_execution_v1"
export const PHASE_EXPORTS = { preflight: "preflight", execute: "execute", validate: "validate", review: "review", adjudicate: "adjudicate", finalize: "finalize" }
const dryReviewReadback = 'scripts/lib/ai-painter-mvp256-dry-review-readback.mjs'
export const ADAPTER = "scripts/run-ai-painter-mvp256-dry-detail-weight-capture-training.mjs"
export const sha = value => crypto.createHash("sha256").update(value).digest("hex")
export const RESOURCE_POLICY = Object.freeze({path:"data/ai-painter/system-governance/stage4-mvp256-dry-detail-weight-capture-resource-policy-v3.json",sha256:"edc444bd4b0fe1b9257103342a5cbe4b30794b907081cd80c8bf77b2cdffe63c"})
export function effectiveExecutionCeiling(root,plan){
  const baseline=plan.configuration.executionCeiling
  if(!Object.hasOwn(plan,"resourcePolicy"))return {...baseline}
  assert.deepEqual(plan.resourcePolicy,RESOURCE_POLICY,"unknown execution resource version")
  const policy=json(root,plan.resourcePolicy)
  assert.deepEqual(policy,{schemaVersion:"detail-weight-capture-resource-policy-v3",resourceVersion:"detail_weight_capture_70_minute_v3",capabilityVersion:CAPABILITY,
    sourceCandidate:plan.sourceCandidate,formalSpecification:plan.formalSpecification,baselineConfiguration:plan.configuration,
    override:{maxWallSeconds:4200},baselineMaxWallSeconds:2700,clockScope:"one_training_native_call_including_setup_checkpoint_reload_and_terminal_persistence",
    gpuQualificationMaxWallSeconds:600,cpuAndReviewMaxWallSeconds:120,freshRunAndPackageRequired:true,historicalExecutionMutationAllowed:false,automaticRetries:0,modelDataStepsSelectionAndReviewUnchanged:true})
  assert.deepEqual(plan.configuration,policy.baselineConfiguration,"resource policy baseline configuration differs")
  assert.equal(baseline.maxWallSeconds,policy.baselineMaxWallSeconds)
  return {...baseline,...policy.override}
}
export function inside(root, logical) {
  assert.equal(typeof logical,"string")
  assert.ok(logical && !path.isAbsolute(logical) && !/[\\:]/u.test(logical) && logical.split("/").every(v=>v && v!=="." && v!==".."))
  const target=path.resolve(root,logical), realRoot=fs.realpathSync(root)
  assert.ok(target.startsWith(path.resolve(root)+path.sep))
  // Validate the closest existing ancestor before mkdir can follow a junction.
  let ancestor=target
  while(!fs.existsSync(ancestor)){const parent=path.dirname(ancestor);assert.notEqual(parent,ancestor);ancestor=parent}
  const physical=fs.realpathSync(ancestor), runtime=path.join(root,".runtime")
  const beneath=(value,base)=>value===base || value.startsWith(base+path.sep)
  assert.ok(beneath(physical,realRoot) || (logical.startsWith(".runtime/") && fs.existsSync(runtime) && beneath(physical,fs.realpathSync(runtime))),"source escaped registered roots")
  return target
}
export function exactBinding(value) { assert.deepEqual(Object.keys(value??{}).sort(),["path","sha256"]);assert.match(value.sha256,/^[a-f0-9]{64}$/u);return value }
export function read(root,binding) { exactBinding(binding);const data=fs.readFileSync(inside(root,binding.path));assert.equal(sha(data),binding.sha256,"immutable source changed: "+binding.path);return data }
export const json=(root,binding)=>JSON.parse(read(root,binding))
export const bind=(root,logical)=>({path:logical,sha256:sha(fs.readFileSync(inside(root,logical)))})
// Parent-only scope. Children receive the smaller ordinary-output ceiling;
// no environment flag can turn an observation into cleanup authority.
export function withOutputBudget(options,action){
  assert.ok(Array.isArray(options.roots)&&options.roots.length>0&&options.roots.length<=32)
  assert.ok(Number.isSafeInteger(options.maximum)&&options.maximum>0)
  assert.ok(Number.isSafeInteger(options.reserveBytes)&&options.reserveBytes>=0&&options.reserveBytes<options.maximum)
  for(const logical of options.roots)inside(options.projectRoot,logical)
  const files=options.files??[];assert.ok(Array.isArray(files)&&files.length<=2)
  assert.equal(new Set(files).size,files.length)
  for(const logical of files){inside(options.projectRoot,logical);assert.ok(!options.roots.some(r=>logical===r||logical.startsWith(r+"/")),"explicit budget file already counted by root")}
  assert.equal(typeof action,"function")
  return outputBudgetContext.run(Object.freeze({...options,roots:[...options.roots],files:[...files]}),action)
}
class AtomicOutputReplacement extends Error {}
export function directoryBytes(file) {
  const rootStat=fs.lstatSync(file)
  assert.ok(rootStat.isDirectory()&&!rootStat.isSymbolicLink(),"output root must be a regular directory")
  const resolvedRoot=path.resolve(file),namespace=path.basename(path.dirname(resolvedRoot))
  const timingPattern=namespace==="final-rgb-base-weight-quality-executions"?/^final-rgb-base-quality-v1-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u:
    namespace==="joint-object-priority-quality-executions"?/^joint-object-quality-v1-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u:null
  const timingRoot=Boolean(timingPattern?.test(path.basename(resolvedRoot)))
    &&path.dirname(fs.realpathSync(resolvedRoot))===path.join(fs.realpathSync(physicalRuntimeRoot),"ai-painter",namespace)
  const walk=directory=>fs.readdirSync(directory,{withFileTypes:true}).reduce((sum,entry)=>{
    const child=path.join(directory,entry.name)
    const timing=timingRoot&&directory===file&&(entry.name==="gpu-qualification-timing.json"||entry.name==="gpu-qualification-timing.json.staged")
    let stat
    try{stat=fs.lstatSync(child)}catch(error){
      const target=entry.name.match(/^(progress\.json)\.staged-[a-f0-9]{16}$/u)
        ??entry.name.match(/^(heartbeat\.json)\.staged-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u)
        ??(timing&&entry.name==="gpu-qualification-timing.json.staged"&&entry.isFile()&&!entry.isSymbolicLink()?[entry.name,"gpu-qualification-timing.json"]:null)
      if(error.code!=="ENOENT"||!target)throw error
      const replacement=fs.lstatSync(path.join(directory,target[1]))
      assert.ok(replacement.isFile()&&!replacement.isSymbolicLink(),"atomic output replacement must be regular")
      if(timing)assert.ok(replacement.size<=32768,"timing32768 byte ceiling")
      throw new AtomicOutputReplacement("atomic output changed during accounting")
    }
    assert.equal(stat.isSymbolicLink(),false,"output junction prohibited")
    if(timing)assert.ok(stat.isFile()&&stat.size<=32768,"timing output must be regular within32768 bytes")
    return sum+(stat.isDirectory()?walk(child):stat.isFile()?stat.size:0)
  },0)
  for(let attempt=0;attempt<3;attempt++){
    try{return walk(file)}catch(error){if(!(error instanceof AtomicOutputReplacement))throw error}
  }
  throw new Error("atomic output accounting did not settle within three scans")
}
export function write(root,logical,value) { const file=inside(root,logical),data=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value)+"\n");
  if(!Buffer.isBuffer(value))assert.ok(data.length<=2097152,"single JSON budget")
  const scoped=outputBudgetContext.getStore()
  if(scoped){assert.equal(path.resolve(root),path.resolve(scoped.projectRoot));assert.ok(scoped.roots.some(r=>logical.startsWith(r+"/"))||scoped.files.includes(logical),"write outside explicit accounting scope")}
  if(scoped||process.env.DETAIL_WEIGHT_OUTPUT_ROOTS){const roots=scoped?.roots??JSON.parse(process.env.DETAIL_WEIGHT_OUTPUT_ROOTS),maximum=scoped?.maximum??Number(process.env.DETAIL_WEIGHT_OUTPUT_MAX),reserve=scoped?.reserveBytes??65536,budgetRoot=scoped?.projectRoot??process.env.DETAIL_WEIGHT_BUDGET_PROJECT_ROOT??root;const fileBytes=(scoped?.files??[]).reduce((n,r)=>{const f=inside(budgetRoot,r);if(!fs.existsSync(f))return n;const stat=fs.lstatSync(f);assert.ok(stat.isFile()&&!stat.isSymbolicLink(),"explicit budget file must be regular");return n+stat.size},0);assert.ok(roots.reduce((n,r)=>n+directoryBytes(inside(budgetRoot,r)),0)+fileBytes+data.length<=maximum-reserve,"total output reserve")}
  fs.mkdirSync(path.dirname(file),{recursive:true});writeExclusiveEvidence(file,data);return {path:logical,sha256:sha(data)} }
export function validatePlan(root,plan) {
  assert.equal(plan.schema,PLAN_SCHEMA);assert.equal(plan.executionProfile,EXECUTION_PROFILE);assert.equal(plan.capabilityVersion,CAPABILITY)
  assert.ok(["managed-training","synthetic-cpu-bootstrap"].includes(plan.executionMode))
  for(const name of ["runId","packageId"])assert.match(plan[name],/^[a-z0-9][a-z0-9-]{7,127}$/u)
  assert.notEqual(plan.runId,plan.packageId);assert.equal(plan.historicalCheckpointMayInitialize,false);assert.equal(plan.trainingRestartAllowed,false)
  assert.ok(plan.outputRoot.startsWith(".runtime/ai-painter/detail-weight-capture-managed-executions/"));inside(root,plan.outputRoot)
  const candidate=json(root,plan.sourceCandidate),configuration=plan.configuration
  assert.equal(plan.sourceCandidate.path,"data/ai-painter/system-governance/stage4-mvp256-dry-v24-closed-loop-candidate-v1.json")
  assert.deepEqual(plan.formalSpecification,{path:"docs/game-world-generation/AI_PAINTER_FORMAL_IMPLEMENTATION_SPEC.md",sha256:"b7a15e6bab4733fc7b9311d3625d047c5a222ae69e3c2024745ef23b41367600"})
  assert.ok(read(root,plan.formalSpecification).includes(Buffer.from("9.6.35")))
  assert.equal(configuration.capabilityVersion,CAPABILITY);assert.deepEqual(configuration.sourceCandidate,plan.sourceCandidate);assert.deepEqual(configuration.formalSpecification,plan.formalSpecification)
  assert.deepEqual(configuration.executionCeiling,candidate.executionCeiling);assert.deepEqual(configuration.checkpointSelection,candidate.checkpointSelection)
  assert.deepEqual(configuration.dataUse,candidate.dataUse);assert.deepEqual(configuration.scope,candidate.scope)
  assert.equal(configuration.seed,20260929);assert.equal(configuration.gpuAdmissionSeconds,600)
  assert.deepEqual(configuration.checkpointSelection.eligibleEpochs,[24,36,48]);assert.equal(configuration.executionCeiling.maxWallSeconds,2700)
  effectiveExecutionCeiling(root,plan)
  for(const split of ["datasetManifest","trainSplit","validationSplit"])assert.deepEqual(plan[split],candidate.frozenBindings[split])
  assert.equal(plan.programBindings.worker.path,"ml/ai-painter/scripts/painter_stage4_detail_weight_capture_execution_worker.py")
  assert.equal(plan.programBindings.adapter.path,ADAPTER)
  assert.equal(plan.programBindings.dryReviewReadback?.path, dryReviewReadback, 'dry review readback source required')
  for(const b of Object.values(plan.programBindings))read(root,b)
  return plan
}
export function makeInternalCandidate(root,planBinding) {
  const plan=validatePlan(root,json(root,planBinding))
  const recoverySpecification=bind(root,"docs/game-world-generation/REVIEW_AUTOMATION_AND_STORAGE_SPEC.md")
  const recoveryText=read(root,recoverySpecification).toString("utf8");assert.ok(recoveryText.includes("AI-PAINTER-REVIEW-STORAGE-1.10")&&recoveryText.includes("11.9 原生执行器启动前失败")&&recoveryText.includes("11.10 执行输出与终态回执")&&recoveryText.includes("REC-BOOT-001"))
  return {schemaVersion:"ai-painter-autonomous-closed-loop-candidate-v1",packageIdentity:plan.packageId,capabilityVersion:CAPABILITY,
    ownerAuthorizationRequired:false,maxInfrastructureRecoveryAttempts:0,outputRoot:plan.outputRoot,
    programFiles:Object.fromEntries(Object.entries(plan.programBindings).map(([role,b])=>[role,b.path])),
    inputEvidencePaths:[planBinding.path,recoverySpecification.path,...[plan.sourceCandidate,plan.formalSpecification,plan.modelCpuReport,plan.modelCpuReceipt,plan.lifecycleCpuAcceptance,...(plan.resourcePolicy?[plan.resourcePolicy]:[]),...plan.modelContextSnapshots.map(x=>x.snapshotBinding)].map(b=>b.path)],
    phaseAdapters:Object.fromEntries(Object.entries(PHASE_EXPORTS).map(([phase,exportName])=>[phase,{path:ADAPTER,exportName}]))}
}
export function loadContext(context) {
  const root=context.projectRoot,plans=context.inputEvidence.filter(b=>b.path.endsWith("/detail-weight-capture-plan.json"));assert.equal(plans.length,1)
  const plan=validatePlan(root,json(root,plans[0]));assert.equal(plan.executionMode,"managed-training","CPU bootstrap cannot dispatch production phases");assert.equal(context.capabilityVersion,CAPABILITY);assert.equal(context.packageIdentity,plan.packageId);assert.equal(context.outputRoot,plan.outputRoot)
  const packageBinding=bind(root,`.runtime/ai-painter/autonomous-closed-loop-packages/${context.packageIdentity}/package.json`)
  const spec=json(root,packageBinding);assert.deepEqual(spec.inputEvidence,context.inputEvidence)
  for(const [role,b] of Object.entries(plan.programBindings))assert.equal(spec.programLineage[role],b.sha256)
  return {root,plan,packageBinding,spec}
}
export function validateCompleted(value,packageBinding,plan) {
  assert.equal(value.schema,"detail-weight-managed-worker-terminal-v1");assert.equal(value.executionProfile,EXECUTION_PROFILE);assert.equal(value.status,"training_completed_review_pending")
  assert.equal(value.capabilityVersion,CAPABILITY);assert.equal(value.runId,plan.runId);assert.equal(value.packageId,plan.packageId)
  assert.deepEqual(value.executionPackage,packageBinding);assert.equal(value.completedEpochs,48);assert.deepEqual(value.optimizerSteps,{generator:2304,discriminator:2304})
  assert.deepEqual(value.checkpoints.map(r=>r.epoch),[24,36,48]);assert.equal(value.checkpointReloadVerified,true)
  for(const key of ["challengeContentRead","regressionContentRead","checkpointPromotable","formalStage4QualificationAllowed","runtimePublicationAllowed"])assert.equal(value[key],false)
  for(const r of value.checkpoints){assert.deepEqual(r.counts,{generator:r.epoch*48,discriminator:r.epoch*48});assert.deepEqual(r.selection.rank,[r.selection.worstApplicableObjectCorrelation,-r.selection.meanValidationRgbMae,-r.epoch])}
  const winner=[...value.checkpoints].sort((a,b)=>{for(let i=0;i<3;i++){const d=b.selection.rank[i]-a.selection.rank[i];if(d)return d}return 0})[0]
  assert.deepEqual(winner,value.selectedCheckpointRecord);return winner
}

// Controller supplies frozen source identities, never qualification booleans.
export function finalProgramBindings(root,frozen){
  const result=Object.fromEntries(frozen.map((b,i)=>{read(root,b);return ["frozen-"+String(i).padStart(4,"0"),b]}))
  const tests="ml/ai-painter/tests/test_painter_stage4_detail_weight_capture_execution_worker.py"
  const roles={dryReviewReadback,adapter:ADAPTER,worker:"ml/ai-painter/scripts/painter_stage4_detail_weight_capture_execution_worker.py",gpuQualifier:"ml/ai-painter/scripts/qualify_stage4_detail_weight_capture_execution_gpu.py",cpuReview:"ml/ai-painter/scripts/review_stage4_detail_weight_capture_execution_cpu.py",managedCheckpoint:"ml/ai-painter/src/ai_painter/complete_world/detail_weight_managed_checkpoint.py",checkpointTests:tests,workerTests:tests,gpuTests:tests,reviewTests:tests,packageChain:"scripts/lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs",cpuAcceptance:"scripts/run-ai-painter-mvp256-dry-detail-weight-capture-cpu-acceptance.mjs",integrationTests:"scripts/tests/ai-painter-mvp256-dry-detail-weight-capture-integration.test.mjs"}
  for(const [role,file]of Object.entries(roles))result[role]=bind(root,file)
  return result
}
export function prepareManagedPlan({root,runId,packageId,outputRoot,lifecycleCpuAcceptance,modelCpuReport,modelCpuReceipt,modelContextSnapshots,resourcePolicy}){
  const acceptance=json(root,lifecycleCpuAcceptance);assert.equal(acceptance.schema,"detail-weight-capture-lifecycle-cpu-acceptance-v1");assert.equal(acceptance.status,"passed")
  const raw=json(root,acceptance.testResult),owned=json(root,acceptance.ownedReceipt),registry=json(root,acceptance.isolatedRegistryProof)
  assert.ok(raw.passed>0&&raw.failed===0&&raw.errors===0&&raw.skipped===0&&raw.items.length===raw.passed&&raw.items.every(x=>x.status==="passed"));assert.equal(owned.cleanupConfirmed,true);assert.equal(owned.proof.assignedBeforeResume,true);assert.equal(owned.proof.activeProcessesAfterCleanup,0)
  assert.equal(registry.status,"isolated_registry_roundtrip_verified");assert.equal(registry.productionRegistryChanged,false);assert.deepEqual(registry.programBindings,acceptance.programBindings)
  const configuration=raw.configuration,sourceCandidate=configuration.sourceCandidate,formalSpecification=configuration.formalSpecification,candidate=json(root,sourceCandidate)
  const model=json(root,modelCpuReport)
  const numericalSourceBindings=model.inputBindings.filter(b=>b.path.endsWith(".py")&&(b.path.startsWith("ml/ai-painter/src/")||b.path.startsWith("ml/ai-painter/scripts/")))
  assert.equal(numericalSourceBindings.length,97);for(const b of numericalSourceBindings)read(root,b)
  const numericalIdentity={graph:model.graph,initialState:model.initialState,datasetManifest:model.datasetManifest}
  const plan={schema:PLAN_SCHEMA,executionProfile:EXECUTION_PROFILE,executionMode:"managed-training",capabilityVersion:CAPABILITY,runId,packageId,outputRoot,configuration,sourceCandidate,formalSpecification,programBindings:acceptance.programBindings,lifecycleCpuAcceptance,modelCpuReport,modelCpuReceipt,numericalSourceBindings,numericalIdentity,modelContextSnapshots,historicalCheckpointMayInitialize:false,trainingRestartAllowed:false,...Object.fromEntries(["datasetManifest","trainSplit","validationSplit"].map(k=>[k,candidate.frozenBindings[k]]))}
  if(resourcePolicy)plan.resourcePolicy=resourcePolicy
  assert.deepEqual(raw.resourcePolicy??null,plan.resourcePolicy??null,"CPU resource version differs")
  if(resourcePolicy)assert.deepEqual(raw.effectiveExecutionCeiling,effectiveExecutionCeiling(root,plan))
  validatePlan(root,plan);read(root,modelCpuReport);read(root,modelCpuReceipt)
  return write(root,outputRoot+"/detail-weight-capture-plan.json",plan)
}

// Shared immutable executable reader. Version-specific entry/root checks remain
// in each caller. Verification never launches the executable or grants authority.
const stamp=s=>[s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].map(String).join(':');
function runtimePlain(filename){
 for(let current=filename;;current=path.dirname(current)){
  assert.equal(fs.lstatSync(current,{bigint:true}).isSymbolicLink(),false,'runtime path redirection refused');
  if(path.dirname(current)===current)break;
 }
}
export function runtimeExecutableIdentity(filename){
 const original=path.resolve(filename);runtimePlain(original);
 const before=fs.lstatSync(original,{bigint:true});assert.ok(before.isFile(),'regular runtime executable required');
 const canonical=fs.realpathSync.native(original);runtimePlain(canonical);
 assert.equal(stamp(fs.lstatSync(canonical,{bigint:true})),stamp(before),'canonical runtime file identity differs');
 const hasher=crypto.createHash('sha256'),buffer=Buffer.alloc(1048576);
 const fd=fs.openSync(canonical,'r'),errors=[];
 const handleStamp=s=>[s.dev,s.ino,s.size,s.mtimeNs].map(String).join(':');let bytes=0;
 try{
  const handleBefore=fs.fstatSync(fd,{bigint:true});
  assert.equal(handleStamp(handleBefore),handleStamp(before),'runtime handle identity differs');
  for(;;){const count=fs.readSync(fd,buffer,0,buffer.length,null);if(count===0)break;bytes+=count;
   assert.ok(BigInt(bytes)<=before.size,'runtime executable grew during hash');hasher.update(buffer.subarray(0,count));}
  assert.equal(BigInt(bytes),before.size,'runtime executable size changed');
  assert.equal(stamp(fs.fstatSync(fd,{bigint:true})),stamp(handleBefore),'runtime handle changed during hash');
 }catch(error){errors.push(error);}
 finally{try{fs.closeSync(fd);}catch(error){errors.push(error);}}
 if(errors.length===1)throw errors[0];
 if(errors.length>1)throw new AggregateError(errors,'Runtime executable read and close failed',{cause:errors[0]});
 runtimePlain(original);runtimePlain(canonical);
 assert.equal(stamp(fs.lstatSync(original,{bigint:true})),stamp(before),'original runtime executable changed');
 assert.equal(stamp(fs.lstatSync(canonical,{bigint:true})),stamp(before),'canonical runtime executable changed');
 return {absolutePath:canonical,sha256:hasher.digest('hex')};
}

// Each adapter owns its observed-root identities and configuration snapshot.
// Sharing the checker must never share its mutable observations.
export function createRuntimeRootValidator(projectRoot,physicalRuntimeRoot){
 const scopes=new Map(),environment=process.env.AI_PET_WORLD_DATA_ROOT;
 const id=s=>[String(s.dev),String(s.ino)].join(':');
 return function stable(root){
 root=path.resolve(root);assert.equal(root,path.resolve(projectRoot),'configured project root required');
 assert.equal(process.env.AI_PET_WORLD_DATA_ROOT,environment,'storage configuration changed');
 const logical=path.join(root,'.runtime'),p=fs.lstatSync(root,{bigint:true}),link=fs.lstatSync(logical,{bigint:true});
 const target=fs.lstatSync(physicalRuntimeRoot,{bigint:true});
 assert.ok(p.isDirectory()&&!p.isSymbolicLink()&&target.isDirectory()&&!target.isSymbolicLink());
 assert.equal(fs.realpathSync(logical),fs.realpathSync(physicalRuntimeRoot),'formal runtime target differs');
 const current={project:id(p),projectPhysical:fs.realpathSync(root),link:id(link),redirected:link.isSymbolicLink(),
  linkTarget:link.isSymbolicLink()?fs.readlinkSync(logical):null,target:id(target),physical:fs.realpathSync(physicalRuntimeRoot)};
 if(scopes.has(root))assert.deepEqual(current,scopes.get(root),'project/logical/physical root identity changed');else scopes.set(root,current);
 return current;
};
}

// Shared byte checks. Each package supplies its own roles, path policy and allowed manifest transition.
export function verifyDeploymentSourceRoles(root, programs, roles, readSource) {
  assert.ok(programs && typeof programs === "object" && !Array.isArray(programs), "deployment source closure required")
  for (const [role, logical] of Object.entries(roles)) {
    assert.equal(programs[role]?.path, logical, "deployment source role omitted/retargeted: " + role)
    readSource(root, programs[role])
  }
  return { dependenciesVerified: Object.keys(roles).length }
}

export function verifyLegacyNativeTestRename(original, current) {
  const baseline = Buffer.from(original).toString("utf8").replaceAll("\r\n", "\n")
  const updated = Buffer.from(current).toString("utf8").replaceAll("\r\n", "\n")
  const identifier = /\bmodule\b/gu
  assert.equal((baseline.match(identifier) ?? []).length, 4, "exact four legacy test identifiers required")
  assert.equal(updated, baseline.replace(identifier, "nativeModule"), "native test change beyond identifier rename")
  return true
}

export function verifyLegacy179ProgramBindings(frozen, programs, currentManifest, historicalBinding) {
  assert.equal(Object.keys(frozen).length, 179, "exact historical source count required")
  for (const [role, binding] of Object.entries(frozen)) {
    const expected = role === "source-137" ? currentManifest : historicalBinding(role, binding)
    assert.deepEqual(programs["frozen-" + role], expected, "old role omitted/changed")
  }
  return true
}

export function bindLegacy179ProjectManifest(root, frozen, { historicalPath, json, bind, verifyTransition }) {
  const original = frozen["source-137"]
  assert.equal(original?.path, "package.json", "exact historical source137 manifest required")
  const baseline = json(root, { path: historicalPath, sha256: original.sha256 })
  const current = bind(root, "package.json")
  verifyTransition(baseline, json(root, current))
  return current
}

// Preserve caller-specific binding and root rules while sharing bounded reads.
export function createRuntimeInputReader({binding,stable}){
 function inside(root,logical){
 binding({path:logical,sha256:'0'.repeat(64)});const scope=stable(root),parts=logical.split('/');
 let physical=scope.projectPhysical;
 if(parts[0]==='.runtime'){physical=scope.physical;parts.shift();}
 for(const part of parts){physical=path.join(physical,part);if(fs.existsSync(physical))assert.equal(fs.lstatSync(physical).isSymbolicLink(),false,'descendant redirect refused');}
 stable(root);return physical;
}
 function read(root,b){
 binding(b);const file=inside(root,b.path),before=fs.lstatSync(file,{bigint:true});
 assert.ok(before.isFile()&&!before.isSymbolicLink()&&before.size<=67108864n,'bounded regular input required');
 const fd=fs.openSync(file,'r'),errors=[];let data;
 try{assert.equal(stamp(fs.fstatSync(fd,{bigint:true})),stamp(before),'input identity changed');
  data=Buffer.alloc(Number(before.size));let n=0;while(n<data.length){const got=fs.readSync(fd,data,n,data.length-n,null);assert.ok(got>0);n+=got;}
  assert.equal(stamp(fs.fstatSync(fd,{bigint:true})),stamp(before),'input changed during read');
 }catch(error){errors.push(error);}
 finally{try{fs.closeSync(fd);}catch(error){errors.push(error);}}
 if(errors.length===1)throw errors[0];
 if(errors.length>1)throw new AggregateError(errors,'Runtime input read and close failed',{cause:errors[0]});
 assert.equal(stamp(fs.lstatSync(inside(root,b.path),{bigint:true})),stamp(before),'input replaced');assert.equal(sha(data),b.sha256,'input SHA differs');return data;
}
 return {inside,read};
}

// Each native adapter keeps its bound IO and error semantics. The inspector
// already counts the negative-input arena; do not charge that directory twice.
// One writer, with each adapter retaining its own authenticated IO and budget.
export function createCpuEvidenceWriter({inside,sha,read,cpuDiskBytes,assertCpuNegativeInputBudget}){
  return function cpuPersist(scope, roots, maximum, logical, value) {
    assert.ok(roots.some(r => logical.startsWith(r + "/")), "CPU write outside accounting roots");
    assert.ok(!logical.startsWith(scope.layout.root + "/"), "ordinary output cannot write negative inputs");
    const physical = inside(scope.root, logical), raw = Buffer.from(JSON.stringify(value) + "\n");
    assert.ok(raw.length <= 2097152, "single JSON budget");
    assertCpuNegativeInputBudget(cpuDiskBytes(scope, roots), raw.length, maximum);
    fs.mkdirSync(path.dirname(physical), { recursive: true });
    writeExclusiveEvidence(physical, raw);
    const binding = { path: logical, sha256: sha(raw) };
    read(scope.root, binding);
    return binding;
}
}

export function measureNativeOutput({
  registryKeeper, keeperActive, cpuInputs, outputRoot, callIdentity, persist,
  outputLimit, streamBytes, guardBytes, linkReserveBytes, diskBytes, scanBeforeObservation,
}) {
  if (registryKeeper && keeperActive) registryKeeper.service();
  // Two older contracts validate the disk before permitting observation writes.
  if (cpuInputs && scanBeforeObservation) diskBytes();
  if (cpuInputs) {
    for (const link of cpuInputs.inspector.scan().links) {
      if (!link.observedIdentity || cpuInputs.acknowledged.has(link.name)) continue;
      persist(outputRoot + "/cpu-entry/negative-observation-" + link.name + ".json", {
        schema: "cpu-negative-input-live-observation-v1", callIdentity,
        request: cpuInputs.requestBinding, link, observedAtUtc: new Date().toISOString(),
      }, outputLimit - streamBytes - guardBytes);
      cpuInputs.acknowledged.add(link.name);
    }
  }
  const bytes = diskBytes();
  if (registryKeeper) {
    registryKeeper.recordScan({
      diskBytes: bytes - linkReserveBytes - registryKeeper.closedSidecarDebitBytes(),
      streamBytes, guardBytes, linkReserveBytes,
    });
  }
  return bytes + guardBytes;
}

export function createCpuOutputByteCounter({read,inside,directoryBytes,inputError}){
  return function cpuDiskBytes(scope,roots){
  read(scope.root,scope.requestBinding);read(scope.root,scope.declarationBinding)
  const observation=scope.inspector.scan();let total=observation.totalBytes
  for(const logical of roots){
    if(logical!==scope.outputRoot){total+=directoryBytes(inside(scope.root,logical));continue}
    const base=inside(scope.root,logical)
    for(const entry of fs.readdirSync(base,{withFileTypes:true})){
      const child=logical+"/"+entry.name;if(child===scope.layout.root)continue
      const physical=inside(scope.root,child),stat=fs.lstatSync(physical)
      if(stat.isSymbolicLink())throw inputError(child,"ordinary output link refused")
      if(stat.isDirectory())total+=directoryBytes(physical)
      else if(stat.isFile())total+=stat.size
      else throw inputError(child,"unsupported ordinary output type")
    }
  }
  return total+(scope.registryKeeper?.closedSidecarDebitBytes()??0)
}
}

// CPU fixture contracts are shared; each adapter supplies its original fixed directory.
export function cpuRegistryFixtureBudgetTotal({diskBytes,closedSidecarDebitBytes=0,streamBytes=0,guardBytes=0,linkReserveBytes=0,reserveBytes=0}){
  const values=[diskBytes,closedSidecarDebitBytes,streamBytes,guardBytes,linkReserveBytes,reserveBytes]
  for(const value of values)assert.ok(Number.isSafeInteger(value)&&value>=0,"CPU fixture accounting requires actual nonnegative byte charges")
  const total=values.reduce((a,b)=>a+b,0);assert.ok(Number.isSafeInteger(total));return total
}
export function createCpuRegistryFixtureLeaseValidator(registryFixtureNames,fixtureDirectory){
  return function validateCpuRegistryFixtureLeaseRequest(context,value){
  assert.deepEqual(Object.keys(value).sort(),["callIdentity","declaration","name","request","root","rootIdentity","schema"].sort(),"exact CPU registry request fields")
  assert.equal(value.schema,"cpu-registry-fixture-keeper-request-v1")
  assert.ok(registryFixtureNames.includes(value.name),"exact CPU registry fixture name")
  assert.equal(value.callIdentity,context.callIdentity,"current CPU registry call required")
  assert.deepEqual(value.request,context.request,"current CPU registry request required")
  assert.deepEqual(value.declaration,context.declaration,"current CPU registry declaration required")
  // Keep the same ordinary private fixture under this call. The compact
  // directory leaves room for SQLite WAL/journal sidecars on Windows.
  assert.equal(value.root,context.entryRoot+"/"+fixtureDirectory+"/"+value.name,"exact CPU registry fixture root")
  assert.match(value.rootIdentity,/^[1-9][0-9]*:[1-9][0-9]*$/u,"actual ordinary fixture root identity required")
  return value
}
}

// The adapter owns its map; sharing code must not share retained directory identities.
export function createOwnedStopEvidenceRoot({inside,initializeOwnedStopControlEvidence,ownedStopLedgers}){
  return function stopEvidenceRoot(root,plan,packageBinding) {
  const parent=fs.realpathSync(inside(root,plan.outputRoot))
  const evidenceRoot=path.join(parent,"operator-stop-control")
  const key=JSON.stringify([plan.runId,plan.packageId,packageBinding.path,packageBinding.sha256])
  const pinned=ownedStopLedgers.get(evidenceRoot)
  if(pinned){
    const actual=fs.lstatSync(evidenceRoot,{bigint:true})
    assert.equal(pinned.key,key,"owned stop ledger package changed")
    assert.ok(actual.isDirectory()&&!actual.isSymbolicLink(),"owned stop ledger redirected")
    assert.equal(fs.realpathSync(evidenceRoot),evidenceRoot)
    assert.equal(actual.dev,pinned.dev);assert.equal(actual.ino,pinned.ino)
  }else{
    initializeOwnedStopControlEvidence(evidenceRoot)
    const actual=fs.lstatSync(evidenceRoot,{bigint:true})
    ownedStopLedgers.set(evidenceRoot,Object.freeze({key,dev:actual.dev,ino:actual.ino}))
  }
  return evidenceRoot
}
}

// Each owner creates one store alongside its private set of live native calls.
// Each supervisor owns its own receipt map. Reading a file or copying a receipt cannot recreate membership.
// File access for isolated CPU fixtures. Receipt ownership belongs to the caller.
export function isolatedFailureFixtureFiles({target, parentIdentity, nodeIdentity, source,
  sourceHash, runtime, runtimeHash, directoryBytes}) {
  function verify() {
    const stat = fs.lstatSync(target, {bigint: true})
    assert.ok(stat.isDirectory() && !stat.isSymbolicLink() && nodeIdentity(stat) === parentIdentity, "native failure parent changed")
    assert.equal(sha(fs.readFileSync(source)), sourceHash, "native failure source changed")
    assert.equal(sha(fs.readFileSync(runtime)), runtimeHash, "native failure runtime changed")
  }
  function persist(logical, value, maximum) {
    verify()
    const name = path.basename(logical)
    assert.match(name, /^native-failure-[a-f0-9-]{36}-[a-f0-9-]{36}\.json$/u)
    const filename = path.join(target, name)
    const raw = Buffer.from(JSON.stringify(value) + "\n")
    assert.ok(directoryBytes(target) + raw.length <= maximum, "native failure evidence budget")
    writeExclusiveEvidence(filename, raw)
    return {path: filename, sha256: sha(raw)}
  }
  return {verify, persist}
}

export function createNativeFailureReceiptStore({ schema, terminalLimit, describeError }) {
  const calls = new WeakMap()
  function rememberFailureCall(receipt, context) {
    calls.set(receipt, context)
    return receipt
  }
  function contextFor(root, receipt) {
    const context = calls.get(receipt)
    assert.ok(context, "current native failure call required")
    assert.equal(path.resolve(root), context.root, "native failure root differs")
    return context
  }
  function currentNativeFailureScope(root, receipt) {
    const context = contextFor(root, receipt)
    context.verify()
    return Object.freeze({ ...context.identity, outputRoot: context.parentLogical,
      callIdentity: context.callIdentity, phase: context.phase })
  }
  async function persistNativeFailureEvidence(root, receipt, error, stage) {
    const context = contextFor(root, receipt)
    assert.ok(["preparation", "preflight", "qualification", "training", "review"].includes(stage), "native failure stage invalid")
    context.verify()
    const primaryError = describeError(error)
    const value = { schema, status: "failed_closed", executionState: "failed_closed", ...context.identity,
      phase: context.phase, stage, callIdentity: context.callIdentity, recordedAtUtc: new Date().toISOString(), primaryError,
      streamObservation: context.streamObservation(), cleanupQualificationGranted: false, guardReleaseGranted: false,
      normalWriteQualificationGranted: false, automaticRetries: 0, privateCpuFixture: context.privateCpuFixture === true }
    const bytes = Buffer.byteLength(JSON.stringify(value) + "\n")
    assert.ok(bytes <= 16384, "native failure evidence budget")
    assert.ok(context.failureBytes + bytes <= terminalLimit, "native failure evidence already exhausted")
    const maximum = context.maximum()
    assert.ok(Number.isSafeInteger(maximum) && maximum >= 0, "native failure evidence budget")
    const disk = context.measure()
    assert.ok(disk + bytes <= maximum, "native failure evidence budget")
    const file = context.parentLogical + "/native-failure-" + context.callIdentity + "-" + crypto.randomUUID() + ".json"
    const binding = context.persist(file, value, Math.min(maximum, disk + terminalLimit - context.failureBytes))
    context.failureBytes += bytes
    context.verify()
    return binding
  }
  return { rememberFailureCall, currentNativeFailureScope, persistNativeFailureEvidence }
}

export function verifyNativeFailureInputs({ root, outputRoot, inside, nodeIdentity, parentIdentity,
  failurePrograms, read, cpuInputs, runtimeStamp, executable, runtimePinned }) {
  const stat = fs.lstatSync(inside(root, outputRoot), { bigint: true })
  assert.ok(stat.isDirectory() && !stat.isSymbolicLink() && nodeIdentity(stat) === parentIdentity, "native failure parent changed")
  for (const binding of Object.values(failurePrograms)) read(root, binding)
  if (cpuInputs) {
    read(root, cpuInputs.requestBinding)
    read(root, cpuInputs.declarationBinding)
  }
  assert.equal(runtimeStamp(fs.lstatSync(executable, { bigint: true })), runtimePinned, "native failure runtime changed")
}

export function nativeFailureEvidenceMaximum(outputLimit, streamBytes, ownGuardHeld, guardPath, guardBytes) {
  let guardCharge = 0
  if (ownGuardHeld) {
    const stat = fs.lstatSync(guardPath)
    assert.ok(stat.isFile() && !stat.isSymbolicLink())
    assert.equal(fs.readFileSync(guardPath, "utf8"), guardBytes, "current CPU guard bytes changed")
    guardCharge = stat.size
  }
  return outputLimit - streamBytes - guardCharge
}

export function createLiveOwnedReceiptStore({ liveReceipts, read, sha }) {
  const byBinding = new Map()
  const byReceipt = new WeakMap()

  function bindingKey(root, binding) {
    return JSON.stringify([path.resolve(root), binding?.path, binding?.sha256])
  }

  function hasLiveOwnedProof(receipt) {
    if (!receipt || typeof receipt !== "object" || !liveReceipts.has(receipt)) return false
    const retained = byReceipt.get(receipt)
    try {
      return Boolean(retained && JSON.stringify(receipt) === retained.snapshot)
    } catch {
      return false
    }
  }

  function retainLiveOwnedReceipt(root, binding, receipt) {
    assert.ok(liveReceipts.has(receipt), "same live native call required")
    const key = bindingKey(root, binding)
    const snapshot = JSON.stringify(receipt)
    assert.equal(sha(snapshot + "\n"), binding.sha256, "live receipt bytes differ")
    read(root, binding)
    assert.ok(!byBinding.has(key), "live receipt already retained")
    const retained = {receipt, snapshot, root: path.resolve(root), binding: Object.freeze({...binding})}
    byBinding.set(key, retained)
    byReceipt.set(receipt, retained)
  }

  function requireLiveOwnedReceipt(root, binding) {
    const retained = byBinding.get(bindingKey(root, binding))
    assert.ok(retained, "same retained native call required; stored proof grants no authority")
    assert.ok(hasLiveOwnedProof(retained.receipt), "same live native call required")
    assert.equal(JSON.stringify(retained.receipt), retained.snapshot, "retained live receipt mutated")
    read(root, binding)
    return retained.receipt
  }

  function verifyLiveReceiptForBudget(root, receipt) {
    assert.ok(hasLiveOwnedProof(receipt), "same live native call required")
    const retained = byReceipt.get(receipt)
    assert.equal(path.resolve(root), retained.root, "live native root differs")
    read(root, retained.binding)
  }

  return {hasLiveOwnedProof, retainLiveOwnedReceipt, requireLiveOwnedReceipt, verifyLiveReceiptForBudget}
}

// Share accounting logic, while each adapter retains its own scope and budget policy.
export function persistNativeReleaseReceipts({
  receipt, confirmed, budget, counts, terminalReserve, outputBytes, scope, persist, evidenceMaximum, releaseGuard,
}) {
  try {
    const finalShape = {...receipt, cleanupConfirmed: confirmed, guard: {
      ...receipt.guard, state: confirmed ? 'released_after_live_empty_job' : 'retained',
    }}
    const originalBytes = Buffer.byteLength(JSON.stringify(receipt) + '\n')
    const finalBytes = Buffer.byteLength(JSON.stringify(finalShape) + '\n')
    assert.ok(originalBytes <= budget.maximumReceiptBytes && finalBytes <= budget.maximumReceiptBytes, 'live receipt envelope exceeded')
    const remaining = () => budget.outputBytes - counts.stdout - counts.stderr - terminalReserve
    assert.ok(outputBytes() + originalBytes + finalBytes <= remaining(), 'final live receipts must fit reserved capacity')
    const maximum = evidenceMaximum ?? remaining
    persist(scope + '/original-receipt.json', receipt, maximum())
    if (confirmed) {
      releaseGuard()
      receipt.cleanupConfirmed = true
      receipt.guard.state = 'released_after_live_empty_job'
    }
    persist(scope + '/release-receipt.json', receipt, maximum())
    assert.ok(outputBytes() + counts.stdout + counts.stderr <= budget.outputBytes, 'owned phase total output budget')
  } catch (error) {
    receipt.cleanupConfirmed = false
    receipt.persistenceError = String(error)
    receipt.secondaryEvidenceError = String(error)
  }
}

export function createNativeBudgetHeartbeat({publish, abortReason, deadline, stop, outputExceeded}) {
  return () => {
    try {
      publish()
      const reason = abortReason()
      if (reason) stop(reason)
      if (Date.now() >= deadline) stop("wall_timeout")
      if (outputExceeded()) stop("output_budget")
    } catch (error) {
      stop(error)
    }
  }
}

// A tracked CPU fixture also pays for its link and retained sidecars.
function nativeOutputBalance(receipt, ordinary, fixture) {
  assert.ok(Array.isArray(receipt.outputAccountingRoots) && receipt.outputAccountingRoots.length <= 32)
  const {stdout, stderr} = receipt.streamBytes ?? {stdout: 0, stderr: 0}
  const isInteger = ordinary ? Number.isSafeInteger : Number.isInteger
  assert.ok(isInteger(stdout) && stdout >= 0 && isInteger(stderr) && stderr >= 0)
  const guard = receipt.guard
  const guardBytes = guard?.state === "retained" && typeof guard.path === "string" && fs.existsSync(guard.path)
    ? fs.statSync(guard.path).size : 0

  let linkBytes = 0
  let sidecarBytes = 0
  if (fixture !== null) {
    const {cpuScopes, hasLiveCpuFixtureCleanup, CPU_LINK_RESERVE_BYTES} = fixture
    if (cpuScopes.has(receipt)) {
      assert.ok(hasLiveCpuFixtureCleanup(receipt), "current CPU fixture cleanup required")
      linkBytes = CPU_LINK_RESERVE_BYTES
    }
    sidecarBytes = cpuScopes.get(receipt)?.registryKeeper.closedSidecarDebitBytes() ?? 0
  }

  const {outputBytes} = receipt.budget
  const limit = ordinary ? Math.min(outputBytes, receipt.budget.ordinaryOutputLimitBytes ?? outputBytes) : outputBytes
  return limit - stdout - stderr - guardBytes - linkBytes - sidecarBytes
}

function terminalBudget({inside, directoryBytes, withOutputBudget, OUTER_TERMINAL_BYTES}, fixture) {
  return async function withNativeReceiptBudget(root, receipt, action, files = []) {
    const maximum = nativeOutputBalance(receipt, false, fixture)
    const roots = receipt.outputAccountingRoots
    assert.ok(Array.isArray(files) && files.length <= 2)
    let disk = 0
    for (const logical of files) {
      const file = inside(root, logical)
      if (!fs.existsSync(file)) continue
      const stat = fs.lstatSync(file)
      assert.ok(stat.isFile() && !stat.isSymbolicLink(), "explicit terminal file must be regular")
      disk += stat.size
    }
    if (!Number.isInteger(receipt.budget.terminalReserveBytes)) {
      return withOutputBudget({projectRoot: root, roots, files, maximum, reserveBytes: 65536}, action)
    }
    for (const logical of roots) disk += directoryBytes(inside(root, logical))
    return withOutputBudget({
      projectRoot: root, roots, files, maximum: Math.min(maximum, disk + OUTER_TERMINAL_BYTES), reserveBytes: 0
    }, action)
  }
}

export function createNativeReceiptBudget(accounting) {
  return terminalBudget(accounting, accounting)
}

// These two older transports have no CPU fixture registry.
export function createUnscopedNativeReceiptBudget(terminalBytes) {
  return terminalBudget({inside, directoryBytes, withOutputBudget, OUTER_TERMINAL_BYTES: terminalBytes}, null)
}

// These adapters require a live receipt check on every call, before any accounting I/O.
export function createVerifiedNativeReceiptBudget({verifyLiveReceiptForBudget,...accounting}){
  const withReceiptBudget=createNativeReceiptBudget(accounting)
  return async function withNativeReceiptBudget(root,receipt,action,files=[]){
    verifyLiveReceiptForBudget(root,receipt)
    return withReceiptBudget(root,receipt,action,files)
  }
}

// Ordinary output retains its terminal reserve and safe-integer stream accounting.
function ordinaryBudget(withOutputBudget, fixture) {
  return async function withNativeOrdinaryBudget(root, receipt, action) {
    const maximum = nativeOutputBalance(receipt, true, fixture)
    return withOutputBudget({projectRoot: root, roots: receipt.outputAccountingRoots, maximum, reserveBytes: 65536}, action)
  }
}

export function createNativeOrdinaryBudget(accounting) {
  return ordinaryBudget(accounting.withOutputBudget, accounting)
}

export const withUnscopedNativeOrdinaryBudget = ordinaryBudget(withOutputBudget, null)

export function createVerifiedNativeOrdinaryBudget({verifyLiveReceiptForBudget,...accounting}){
  const withOrdinaryBudget=createNativeOrdinaryBudget(accounting)
  return async function withNativeOrdinaryBudget(root,receipt,action){
    verifyLiveReceiptForBudget(root,receipt)
    return withOrdinaryBudget(root,receipt,action)
  }
}

// Adapters keep explicit schema identities and their own bound IO operations.
export function createNativeAccountingRoots({schema,inside,json,bind,sha,read}){
  return function nativeAccountingRoots(root,outputRoot,nativeEvidenceRoot,cpuAccountingRoot=null,phase="cpu"){
  const roots=cpuAccountingRoot?[cpuAccountingRoot]:phase==="review"?[outputRoot,outputRoot.replace(/-owned$/u,"")]:[outputRoot]
  const namespaces=new Set(nativeEvidenceRoot?[nativeEvidenceRoot]:[])
  if(cpuAccountingRoot){
    assert.ok(outputRoot.startsWith(cpuAccountingRoot+"/"),"CPU output must belong to its accounting task")
    // Only this explicitly bound CPU task is inspected, never historical GPU
    // directories or alternative current execution registries.
    const visit=logical=>{const entries=fs.readdirSync(inside(root,logical),{withFileTypes:true})
      if(entries.some(entry=>entry.isDirectory()&&entry.name.startsWith("owned-cpu-")))assert.ok(entries.some(entry=>entry.isFile()&&entry.name==="native-evidence-root.json"),"prior CPU owned call is missing its namespace pointer")
      for(const entry of entries){
      const child=logical+"/"+entry.name;assert.equal(fs.lstatSync(inside(root,child)).isSymbolicLink(),false,"output junction prohibited")
      if(entry.isDirectory())visit(child)
      else if(entry.isFile()&&entry.name==="native-evidence-root.json"){
        const value=json(root,bind(root,child)),runRoot=logical,key=sha(runRoot).slice(0,32)
        const expected=".runtime/ai-painter/owned-worker-guards/"+[key.slice(0,8),key.slice(8,12),key.slice(12,16),key.slice(16,20),key.slice(20)].join("-")
        assert.deepEqual(Object.keys(value).sort(),["nativeEvidenceRoot","outputRoot","schema"])
        assert.equal(value.schema,schema);assert.equal(value.outputRoot,runRoot);assert.equal(value.nativeEvidenceRoot,expected,"CPU namespace must derive from its Run")
        assert.deepEqual(read(root,bind(root,child)),read(root,bind(root,expected+"/binding.json")))
        namespaces.add(expected);assert.ok(namespaces.size<=31,"CPU namespace bound exceeded")
      }
    }}
    if(fs.existsSync(inside(root,cpuAccountingRoot)))visit(cpuAccountingRoot)
  }
  return [...new Set([...roots,...namespaces])]
}
}

export function createNativeEvidenceNamespace({schema,inside,sha,write,bind,json,read}){
  return function nativeEvidenceNamespace(root,outputRoot,currentScope){
  const logical=outputRoot+"/native-evidence-root.json",file=inside(root,logical)
  const key=sha(outputRoot).slice(0,32),namespace=[key.slice(0,8),key.slice(8,12),key.slice(12,16),key.slice(16,20),key.slice(20)].join("-")
  const expectedRoot=`.runtime/ai-painter/owned-worker-guards/${namespace}`
  if(!fs.existsSync(file)){
    const siblings=fs.readdirSync(inside(root,outputRoot)).filter(name=>name.startsWith("owned-")&&outputRoot+"/"+name!==currentScope)
    assert.equal(siblings.length,0,"previous call exists but namespace pointer is missing")
    const nativeEvidenceRoot=expectedRoot
    assert.equal(fs.existsSync(inside(root,nativeEvidenceRoot)),false,"existing namespace cannot be silently replaced")
    fs.mkdirSync(inside(root,nativeEvidenceRoot),{recursive:false})
    const value={schema:schema,outputRoot,nativeEvidenceRoot}
    write(root,nativeEvidenceRoot+"/binding.json",value);write(root,logical,value)
  }
  const binding=bind(root,logical),value=json(root,binding)
  assert.deepEqual(Object.keys(value).sort(),["nativeEvidenceRoot","outputRoot","schema"])
  assert.equal(value.schema,schema);assert.equal(value.outputRoot,outputRoot)
  assert.equal(value.nativeEvidenceRoot,expectedRoot,"namespace identity must derive from this Run outputRoot")
  assert.match(value.nativeEvidenceRoot,/^\.runtime\/ai-painter\/owned-worker-guards\/[a-f0-9-]{36}$/u)
  assert.deepEqual(read(root,bind(root,value.nativeEvidenceRoot+"/binding.json")),read(root,binding))
  return value.nativeEvidenceRoot
}
}

// Preserve each execution entry's bounded metadata policy.
export function createPreparationFailureClassifier(boundedNativeFailureMetadata) {
 return function classifyPreparationFailure(error,stage){
 const reasons=new Map([
  ['active execution refused','active_execution'],['concurrent active execution refused','active_execution'],['unknown or active guard refused','owned_guard'],
  ['same live CPU call required','cpu_live_proof'],['same retained CPU call must confirm all fixture links removed','cpu_fixture_cleanup'],
  ['GPU qualification cannot be consumed twice','qualification_consumed'],['consumed qualification cannot retry','qualification_consumed'],
  ['consumed qualification without accepted result cannot retry','qualification_consumed'],['CPU preparation deadline','cpu_deadline'],
  ['existing Run requires its exact registered preparation request','existing_run'],['existing model/CPU/consumed namespace refused','existing_run'],
  ['source file ceiling','source_limit'],['unique source closure ceiling','source_limit'],
  ...['key_missing','key_short','key_conflict','load_failed','root_mismatch','loader_source_mismatch','loader_version_mismatch','state_changed'].map(s=>['local_v2_deployment_'+s,'stable_configuration_'+s])
 ]);
 const ioCodes=new Set(['ENOENT','EACCES','EPERM','EBUSY','EEXIST','ETIMEDOUT','ENOSPC','EIO','OWNED_GUARD_BUSY']);
 const observed=boundedNativeFailureMetadata(error);
 const reason=reasons.get(error?.message)??(ioCodes.has(error?.code)?'io_'+error.code.toLowerCase():error?.code==='ERR_ASSERTION'?'contract_refused':observed.reason.replace(/[^a-z0-9]+/giu,'_').toLowerCase().slice(0,120));
 const type=['Error','AssertionError','TypeError','SyntaxError','RangeError'].includes(error?.name)?error.name:'Error';
 return {errorCode:'decode1_'+stage+'_'+reason,primaryError:{...observed,type,reason,code:ioCodes.has(error?.code)?error.code:observed.code},messageRecorded:observed.messageRecorded,rawStackRecorded:false};
}
}

// Read one retained call's current evidence budget. Callers pass fresh local state
// on each observation; no guard or stream accounting is cached across calls.
export function createPreparationFailureRecorder({
  classifyPreparationFailure, currentNativeFailureScope, persistNativeFailureEvidence, boundedNativeFailureMetadata,
}) {
  return async function preservePreparationCliFailure({request, error, root = process.cwd()}) {
    const phase = request?.mode === 'qualify-only' ? 'qualification' : 'preparation'
    const failure = classifyPreparationFailure(error, request?.mode === 'prepare-only' || request?.mode === 'qualify-only' ? phase : 'arguments')
    const refusal = {
      schema: 'object-support-structure-quality-entry-refusal-v1', status: 'failed_closed',
      ...failure, automaticRetries: 0,
    }
    if (!request?.mode) return refusal
    try {
      const receipt = error?.ownedReceipt
      const scope = currentNativeFailureScope(root, receipt)
      const evidence = await persistNativeFailureEvidence(root, receipt, error, phase)
      return {...refusal, runId: scope.runId, evidence, evidenceStatus: 'preserved_from_current_call'}
    } catch (secondary) {
      return {...refusal, evidenceStatus: 'failed_to_preserve', secondaryEvidenceFailure: boundedNativeFailureMetadata(secondary)}
    }
  }
}

export function calculateCpuEvidenceMaximum({cpuInputs,retainedGuardReleased,guardPath,guardBytes,budget,counts,OUTER_TERMINAL_BYTES}){
      assert.ok(cpuInputs,"CPU-only retained-call evidence accounting")
      let guardCharge=0
      if(!retainedGuardReleased){const stat=fs.lstatSync(guardPath)
        assert.ok(stat.isFile()&&!stat.isSymbolicLink(),"retained CPU guard must remain ordinary")
        assert.equal(fs.readFileSync(guardPath,"utf8"),guardBytes,"current CPU guard bytes changed")
        guardCharge=stat.size
      }
      const maximum=budget.outputBytes-counts.stdout-counts.stderr-guardCharge-OUTER_TERMINAL_BYTES
      assert.ok(Number.isSafeInteger(maximum)&&maximum>=0,"retained CPU streams/guard exhausted evidence budget")
      return maximum // cpuPersist additionally charges links and exact closed sidecars.
    }

// Version adapters retain their validators and identities; all evidence is read in the original order.
export function createQualityContextLoader({validatePlan,verifyFinalAcceptance,json,bind,read,PHASES,ADAPTER,expectedCapability}){
 return function loadContext(context){
 const root=context.projectRoot,plans=context.inputEvidence.filter(b=>b.path.endsWith('/quality-plan.json'));assert.equal(plans.length,1);
 const plan=validatePlan(root,json(root,plans[0]));verifyFinalAcceptance(root,plan);
 assert.equal(context.capabilityVersion,expectedCapability(plan));assert.equal(context.packageIdentity,plan.packageId);assert.equal(context.outputRoot,plan.outputRoot);
 const packageBinding=bind(root,'.runtime/ai-painter/autonomous-closed-loop-packages/'+plan.packageId+'/package.json'),spec=json(root,packageBinding);
 assert.equal(spec.schemaVersion,'ai-painter-autonomous-closed-loop-package-v1');assert.equal(spec.maxInfrastructureRecoveryAttempts,0);
 assert.equal(spec.ownerAuthorizationRequired,false);assert.equal(spec.ownerInStateMachine,false);assert.deepEqual(spec.inputEvidence,context.inputEvidence);
 assert.deepEqual(spec.programLineage,Object.fromEntries(Object.entries(plan.programBindings).map(([k,b])=>[k,b.sha256])));
 assert.deepEqual(Object.keys(spec.phaseAdapters).sort(),[...PHASES].sort());
 for(const phase of PHASES)assert.deepEqual(spec.phaseAdapters[phase],{kind:'project_module_export',path:ADAPTER,sha256:plan.programBindings.adapter.sha256,exportName:phase});
 for(const b of spec.inputEvidence)read(root,b);
 return {root,plan,packageBinding,spec,planBinding:plans[0],input:{plan,planBinding:plans[0],packageBinding,modelBinding:plan.modelBinding,modelIdentity:json(root,plan.modelBinding)}};
};
}
