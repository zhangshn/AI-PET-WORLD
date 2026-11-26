// Shared host observations and admission preconditions for owned diagnostics.
// Callers retain their policy, deadlines, resource limits and execution lifecycle.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {readCurrentExecutionRegistry,prepareCurrentExecutionRegistryAdvance,finalizePreparedCurrentExecutionRegistryAdvance} from '../../src/server/ai-painter-current-execution-registry.mjs';

export function environment(root,cpu){
  return {...process.env,CUDA_VISIBLE_DEVICES:cpu?"":"0",PYTHONDONTWRITEBYTECODE:"1",PYTHONNOUSERSITE:"1",
    PYTHONPATH:[path.join(root,"ml/ai-painter/src"),path.join(root,"ml/ai-painter/scripts")].join(path.delimiter),
    OMP_NUM_THREADS:"2",MKL_NUM_THREADS:"2",OPENBLAS_NUM_THREADS:"2"};
}

export async function emptyRegistry(root,deadlineUnixMs){
  const value=await readCurrentExecutionRegistry(root,{deadlineUnixMs});
  assert(value.ok,"verified registry required: "+value.errorCode);assert.equal(value.registry.activeExecution,null,"active execution refused");
  assert(!fs.existsSync(path.join(root,".runtime/ai-painter/owned-worker-guards/active.json")),"existing guard refused; no cleanup inferred");
  return value;
}

export function gpuObservation(){
  const value=execFileSync("nvidia-smi",["--query-gpu=index,uuid,memory.total,memory.free,temperature.gpu","--format=csv,noheader,nounits"],
    {encoding:"utf8",windowsHide:true,timeout:2500,maxBuffer:16384}).trim().split(/\r?\n/).find(v=>v.trim().startsWith("0,"));
  assert(value,"GPU0 observation unavailable");
  const [index,uuid,total,free,temp]=value.split(",").map(v=>v.trim());
  assert([+index,+total,+free,+temp].every(Number.isFinite),"invalid GPU observation");
  return {index:+index,uuid,totalMiB:+total,freeMiB:+free,temperatureC:+temp,observedAtUtc:new Date().toISOString()};
}

export function processIdentity(){
  const command="$p=Get-CimInstance Win32_Process -Filter 'ProcessId = "+process.pid+"'; $p.CreationDate.ToUniversalTime().ToString('o')";
  const creation=execFileSync("powershell.exe",["-NoProfile","-Command",command],{encoding:"utf8",windowsHide:true,timeout:3000,maxBuffer:4096}).trim();
  assert(creation,"supervisor process creation identity missing");return process.pid+":"+creation;
}


// A prepared transaction is not admission until the published registry reads back verified.
export async function publishDiagnosticRegistry(options,accounting,requireDeadline){
  requireDeadline(options.deadlineUnixMs);
  const prepared=await prepareCurrentExecutionRegistryAdvance(options);
  assert(prepared.ok,prepared.errorCode);
  let result;
  try {
    accounting.observeRegistryTransaction(prepared.transactionRoot);accounting.requireBudget();
    requireDeadline(options.deadlineUnixMs);
    result=await finalizePreparedCurrentExecutionRegistryAdvance({projectRoot:options.projectRoot,
    transactionId:prepared.transactionId,deadlineUnixMs:options.deadlineUnixMs,beforeAtomicWrite:accounting.beforeAtomicWrite});
    assert(result.ok,result.errorCode);
    requireDeadline(options.deadlineUnixMs);return result;
  }catch(error){error.registryTransactionId=prepared.transactionId;error.registryTransactionRoot=prepared.transactionRoot;throw error;}
}

// Qualification preserves its post-publication accounting and deadline order.
export async function publishQualificationRegistry(options,accounting,requireDeadline){requireDeadline(options.deadlineUnixMs);const prepared=await prepareCurrentExecutionRegistryAdvance(options);
  accounting.observeRegistryTransaction(prepared.transactionRoot);requireDeadline(options.deadlineUnixMs);
  const result=await finalizePreparedCurrentExecutionRegistryAdvance({projectRoot:options.projectRoot,transactionId:prepared.transactionId,
    deadlineUnixMs:options.deadlineUnixMs,beforeAtomicWrite:accounting.beforeAtomicWrite});accounting.requireBudget();requireDeadline(options.deadlineUnixMs);assert(result.ok,result.errorCode);return result;}

// Version hooks retain their own policy and provenance; shared evidence checks keep one order.
export function createQualificationResolver({ROOT,getPolicy,bindPolicy,createReader,validatePolicy,verifyVersionBindings,byteBinding,collectSourceClosure,hash,requireDeadline}){
 return function dryResolve(root=ROOT,value=getPolicy(),deadline=Date.now()+240000){
  bindPolicy(value);const reader=createReader(root),p=reader.bound(getPolicy());validatePolicy(p);
  reader.bytes(p.formalSpecification.path,p.formalSpecification.sha256);
  if(verifyVersionBindings)verifyVersionBindings(reader,p);
  const prior=p.priorCpuEvidence,terminal=reader.bound(prior.terminal),request=reader.bound(prior.request);
  reader.bound(prior.acceptance);reader.bound(prior.policy);reader.bytes(prior.originalNormativeBytes.path,prior.originalNormativeBytes.sha256);
  assert.equal(terminal.runId,request.runId);assert.deepEqual(byteBinding(terminal.request),byteBinding(prior.request));
  assert.deepEqual(request.policy,byteBinding(prior.policy));assert.equal(terminal.worker.status,'cpu_candidate_verified_inactive');
  assert.equal(terminal.worker.strictReloadPassed,true);assert.equal(terminal.worker.trainingAllowed,false);
  for(const b of p.frozenCpuModelBindings){reader.bytes(b.path,b.sha256);assert.deepEqual(request.programBindings.find(row=>row.path===b.path),b);}
  for(const row of p.sourceAlgorithmBindings)reader.bytes(row.binding.path,row.binding.sha256);
  for(const b of Object.values(p.dataBindings))reader.bound(b);
  const programBindings=collectSourceClosure(root,reader,p,deadline);
  const python=path.join(root,'ml/ai-painter/.venv/Scripts/python.exe'),interpreter={path:python,sha256:hash(fs.readFileSync(reader.paths.file('ml/ai-painter/.venv/Scripts/python.exe')))};
  const nodeInterpreter={path:process.execPath,sha256:hash(fs.readFileSync(process.execPath))};assert.deepEqual(nodeInterpreter,p.nodeInterpreter);
  reader.verifyStable();requireDeadline(deadline);return {reader,policy:p,programBindings,python,interpreter,nodeInterpreter};
};
}

// These arguments are supplied for each call: policy binding and clock state are never cached.
export function validateQualificationRequest(value,p,pkg,{policy,byteBinding,requireDeadline}){
  const mode=value.mode;assert(p.allowedModes.includes(mode));const keys=['schemaVersion','runId','mode','outputRoot','policy','package','deadlineUnixMs'];
  if(mode==='gpu_qualify')keys.push('cpuAcceptance');assert.deepEqual(Object.keys(value).sort(),keys.sort());
  assert.equal(value.schemaVersion,p.wireProtocols.request);assert.equal(value.runId,pkg.runId);
  assert.equal(value.outputRoot,p.outputRoot+'/'+pkg.runId);assert.deepEqual(value.policy,policy);byteBinding(value.package);
  if(mode==='gpu_qualify')byteBinding(value.cpuAcceptance);requireDeadline(value.deadlineUnixMs);return true;
}

export function observeQualificationGpu(accounting,deadline,{requireDeadline,execFileSync}){requireDeadline(deadline);
  const raw=execFileSync('nvidia-smi',['--query-gpu=index,uuid,memory.total,memory.free,temperature.gpu','--format=csv,noheader,nounits'],
    {encoding:'utf8',windowsHide:true,timeout:Math.max(1,Math.min(2500,deadline-Date.now())),maxBuffer:16384});
  accounting.external(Buffer.byteLength(raw));const row=raw.trim().split(/\r?\n/).find(value=>value.trim().startsWith('0,'));assert(row,'GPU0 missing');
  const [index,uuid,total,free,temp]=row.split(',').map(value=>value.trim());assert([+index,+total,+free,+temp].every(Number.isFinite));
  return {index:+index,uuid,totalMiB:+total,freeMiB:+free,temperatureC:+temp,observedAtUtc:new Date().toISOString()};
}
