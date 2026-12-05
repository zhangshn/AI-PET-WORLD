// Shared host observations and admission preconditions for owned diagnostics.
// Callers retain their policy, deadlines, resource limits and execution lifecycle.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {readCurrentExecutionRegistry,prepareCurrentExecutionRegistryAdvance,finalizePreparedCurrentExecutionRegistryAdvance} from '../../src/server/ai-painter-current-execution-registry.mjs';

export function isDiagnosticSha256(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
}

export function diagnosticByteBinding(binding) {
  const path = binding?.path;
  const sha256 = binding?.sha256;
  assert(typeof path === 'string' && isDiagnosticSha256(sha256), 'byte binding required');
  return {path, sha256};
}

export function bindDiagnosticPolicy(current, binding, allowedPaths = [current.path]) {
  const requestedPath = binding?.path;
  const requestedSha = binding?.sha256;
  assert(allowedPaths.includes(requestedPath), 'registered policy path required');
  assert(isDiagnosticSha256(requestedSha), 'explicit policy SHA required');
  if (current.sha256 !== null) {
    assert.equal(requestedPath, current.path, 'policy route cannot change');
    assert.equal(requestedSha, current.sha256, 'policy binding cannot change');
  }
  return Object.freeze({path: requestedPath, sha256: requestedSha});
}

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

const gpuQuery = ['--query-gpu=index,uuid,memory.total,memory.free,temperature.gpu', '--format=csv,noheader,nounits'];

function parseGpuObservation(raw, missingMessage) {
  const row = raw.trim().split(/\r?\n/u).find(line => line.trim().startsWith('0,'));
  assert(row, missingMessage);
  const fields = row.split(',').map(field => field.trim());
  assert(fields.length === 5 && fields.every(field => field.length > 0), 'invalid GPU observation');
  const [index, uuid, total, free, temperature] = fields;
  const [gpuIndex, totalMiB, freeMiB, temperatureC] = [index, total, free, temperature].map(Number);
  assert([gpuIndex, totalMiB, freeMiB, temperatureC].every(Number.isFinite), 'invalid GPU observation');
  return {index: gpuIndex, uuid, totalMiB, freeMiB, temperatureC, observedAtUtc: new Date().toISOString()};
}

export function gpuObservation() {
  const raw = execFileSync('nvidia-smi', gpuQuery, {encoding: 'utf8', windowsHide: true, timeout: 2500, maxBuffer: 16384});
  return parseGpuObservation(raw, 'GPU0 observation unavailable');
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

export function observeQualificationGpu(accounting, deadline, {requireDeadline, execFileSync}) {
  requireDeadline(deadline);
  const timeout = Math.max(1, Math.min(2500, deadline - Date.now()));
  const raw = execFileSync('nvidia-smi', gpuQuery, {encoding: 'utf8', windowsHide: true, timeout, maxBuffer: 16384});
  accounting.external(Buffer.byteLength(raw));
  return parseGpuObservation(raw, 'GPU0 missing');
}

export function validateQualificationGpuResources(value, policy, expectedUuid, describeFailure) {
  assert.equal(value.index, 0);
  assert(typeof value.uuid === 'string' && value.uuid.length > 0);
  if (expectedUuid !== null) assert.equal(value.uuid, expectedUuid, 'GPU identity changed');
  const {freeMiB, temperatureC} = value;
  if (!Number.isFinite(freeMiB) || !Number.isFinite(temperatureC) ||
      !(freeMiB >= policy.resources.minimumFreeVramMiB && temperatureC < policy.resources.maximumTemperatureC)) {
    assert.fail(describeFailure ? describeFailure(value, policy) : 'GPU resource guard');
  }
  return true;
}

export function makeQualificationPackage(policy, runId, programBindings, interpreter, nodeInterpreter, version) {
  const value = structuredClone({
    schemaVersion: policy.wireProtocols.package,
    runId,
    capabilityVersion: version.capability,
    modelCapabilityVersion: version.model,
    policy: version.binding,
    programBindings, interpreter, nodeInterpreter,
    scope: policy.scope,
    resources: policy.resources,
    dataBindings: policy.dataBindings,
    frozenCpuModelBindings: policy.frozenCpuModelBindings,
  });
  version.validatePackage(value, policy);
  return value;
}

// Both diagnostics bind a failed training sample and its complete source lineage.
export function resolveGradientDiagnosticPolicy(root, deadline, options) {
  const {binding, createReader, validateGpuPolicy, collectPythonClosure, ownSources, digest} = options;
  assert(isDiagnosticSha256(binding.sha256), 'policy must be explicitly bound');
  const reader = createReader(root);
  const policy = reader.bound(binding);
  validateGpuPolicy(policy);
  reader.bytes(policy.formalSpecification.path, policy.formalSpecification.sha256);
  reader.bytes(policy.designBinding.path, policy.designBinding.sha256);
  const evidence = policy.sourceEvidence.map(item => reader.bound(item));
  const index = policy.sourceEvidence.findIndex(item => item.path.endsWith('/gradient-failure/manifest.json'));
  assert(index >= 0, 'gradient failure manifest required');
  const manifest = evidence[index];
  assert.equal(manifest.context.sampleId, policy.scope.failureSampleId);
  assert.equal(manifest.context.split, 'train');

  const lineage = new Map();
  const sources = collectPythonClosure(root, reader, manifest.context.programBindings, policy.sourceAlgorithmBindings, deadline);
  for (const source of sources) lineage.set(source.path, source);
  for (const {binding} of policy.sourceAlgorithmBindings) reader.bytes(binding.path, binding.sha256);
  for (const logical of ownSources) {
    const bytes = reader.bytes(logical);
    assert(bytes.length <= 1048576, 'program individual byte limit');
    lineage.set(logical, {path: logical, sha256: digest(bytes)});
  }
  assert(lineage.size <= 256, 'program count limit');
  let total = 0;
  for (const source of lineage.values()) total += reader.bytes(source.path, source.sha256).length;
  assert(total <= 16777216, 'program total byte limit');

  reader.bytes(policy.sourceTensorArchive.path, policy.sourceTensorArchive.sha256);
  for (const sample of Object.values(policy.sourceSampleBindings)) reader.bytes(sample.path, sample.sha256);
  const python = path.join(root, 'ml/ai-painter/.venv/Scripts/python.exe');
  const interpreter = {path: python, sha256: digest(fs.readFileSync(python))};
  reader.verifyStable();
  return {reader, policy, lineage: [...lineage.values()], python, interpreter};
}

export function createDiagnosticAbortCheck({ heartbeatFailed, deadline, policy, accounting, gpu, observeGpu }) {
  let lastGpuCheck = 0;
  return () => {
    if (heartbeatFailed()) return 'diagnostic heartbeat persistence failure';
    const { resources } = policy;
    if (Date.now() >= deadline - resources.finalizationReserveMs) return 'diagnostic execution and cleanup budget exhausted';
    accounting.requireBudget();
    if (Date.now() - lastGpuCheck >= resources.temperaturePollMs) {
      lastGpuCheck = Date.now();
      const observation = observeGpu();
      if (observation.uuid !== gpu.uuid || observation.temperatureC >= resources.maximumTemperatureC) {
        return 'GPU identity or temperature guard';
      }
    }
    return null;
  };
}

export function createQualificationAbortCheck({ heartbeatFailed, workDeadline, accounting, mode, policy, gpu, outputDirectory, observeGpu, validateGpu }) {
  let lastGpuCheck = 0;
  return () => {
    if (heartbeatFailed()) return 'qualification heartbeat failure';
    if (Date.now() >= workDeadline) return 'phase execution/cleanup deadline';
    accounting.requireBudget();
    if (mode === 'gpu_qualify' && Date.now() - lastGpuCheck >= 1000) {
      lastGpuCheck = Date.now();
      validateGpu(observeGpu(accounting, workDeadline), policy, gpu.uuid);
      const disk = fs.statfsSync(outputDirectory);
      assert(disk.bavail * disk.bsize >= 2048 * 1048576, 'free disk floor');
    }
    return null;
  };
}

// Only these two functions are inactive in the original Parameter48 single-phase diagnostic.
export function parameter48FrozenInactiveFunctions(logical, bytes, binding) {
  const source = 'ml/ai-painter/src/ai_painter/complete_world/object_appearance_regime_detail_weight_precision.py'
  const expected = '1a5468eb982e786c819861740fdd2921ef4873cebe2145c9d6e27507f70dafa9'
  if (logical !== source) return []
  assert.equal(binding?.sha256, expected, 'inactive-route exclusion requires exact original source binding')
  assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, 'inactive-route exclusion source changed')
  return ['authenticate_diagnostic_capture', '_install_diagnostic_capture']
}
