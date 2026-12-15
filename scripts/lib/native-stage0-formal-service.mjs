import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {createHash,randomUUID} from 'node:crypto'
import {launchProjectCommandBackground,validateProjectCommandBackgroundReceipt} from './ai-painter-autonomous-background-launcher-v1.mjs'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {ensureAiPainterProgramEventCommitted} from './ai-painter-program-event-store.mjs'
import {ROOT,safe} from './world-initialized-evolution.mjs'

const MiB=1024**2,GiB=1024**3
const task='.runtime/ai-painter/controller-repair-reviews/native-stage0-formal-training-229-20261103'
const paths={entry:'scripts/run-native-stage0-formal-training.mjs',host:'scripts/lib/native-stage0-formal-service.mjs',
  worker:'ml/ai-painter/scripts/native_stage0_formal_worker.py',reviewer:'scripts/lib/native-stage0-formal-review.mjs'}
const historical='.runtime/ai-painter/controller-repair-reviews/'
const sources=[
  {path:historical+'native-stage0-compute-admission-220-20261103/verified-48.json',sha256:'7624533e7bfb6b44bd502bdf3cfbe2200c780c7f077f5a40227d1a67fd51cb7c'},
  {path:historical+'native-stage0-gpu-training-entry-226-20261103/delivery.json',sha256:'ace692e2aaddad399ccb8eedb980b70a6d103e1995fc945f85d1744a0502189b'},
  {path:historical+'native-stage0-checkpoint-continuation-228-20261103/delivery.json',sha256:'d84b813407cc75a4543a425e4e122f0dc8993b5c32d5cbf7255e8dd145aa2f21'},
]
const inputRef={path:historical+'native-stage0-source-gate-219-20261103/cpu-ready.json',sha256:'9e7b4f567faaba6a82c603a8c3b2c6fa205b48962afe017c86bf5fef2a8036f8'}
export const nativeStage0ServiceLimits=Object.freeze({segmentSeconds:840,totalSeconds:32400,segmentPairs:24,segments:48,maxArtifactBytes:128*MiB,
  failureReserveBytes:64*MiB,minimumHostEntryGiB:13,minimumHostRunningGiB:10,minimumDiskMiB:2048,maximumTemperatureC:85,
  wholeCardFraction:0.7,minimumFreeVramMiB:2048,maximumJobBytes:8*GiB,cpuCores:2,maxPerStreamBytes:8*MiB,automaticRetries:0})
const globalGuard='.runtime/ai-painter/owned-worker-guards',gpuId='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
const hx=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)
const same=(a,b)=>a?.path===b?.path&&a.sha256===b.sha256&&(a.bytes===undefined||b.bytes===undefined||a.bytes===b.bytes)
const two=n=>String(n).padStart(2,'0')
const exists=p=>fs.existsSync(safe(p))
const json=p=>JSON.parse(fs.readFileSync(safe(p),'utf8'))
const mkdir=p=>fs.mkdirSync(safe(p),{recursive:true})
const iso=()=>new Date().toISOString()
function ref(p){
  const f=safe(p),fd=fs.openSync(f,'r')
  try{
    const st=fs.fstatSync(fd);assert(st.isFile()&&st.nlink===1&&st.size>0&&st.size<=128*MiB,'invalid file '+p)
    const h=createHash('sha256'),chunk=Buffer.allocUnsafe(Math.min(1024*1024,st.size))
    let n,read=0
    while((n=fs.readSync(fd,chunk,0,chunk.length,null))>0){read+=n;h.update(chunk.subarray(0,n))}
    const end=fs.fstatSync(fd);assert.equal(read,st.size);assert.equal(end.ino,st.ino);assert.equal(end.mtimeMs,st.mtimeMs)
    return {path:p,bytes:read,sha256:h.digest('hex')}
  }finally{fs.closeSync(fd)}
}
function verified(r,expected){assert(r&&hx(r.sha256));if(expected)assert.equal(r.path,expected);assert(same(r,ref(r.path)),'source changed '+r.path);return r}
function save(p,body){
  // Publish immutable records whole; a losing writer can only adopt identical bytes.
  const target=safe(p),tmp=target+'.'+randomUUID()+'.tmp',raw=Buffer.from(JSON.stringify(body,null,2)+'\n')
  if(!exists(p)){
    const run=['.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-formal-229','.runtime/ai-painter/native-stage0-formal-training/'+successorId,'.runtime/ai-painter/native-stage0-formal-training/'+deviceTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+streamTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+fileTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+clockTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+precisionTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+outputTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+correctedTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+ownedSamplingId,'.runtime/ai-painter/native-stage0-formal-training/'+coreTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+sourceTrainingId,'.runtime/ai-painter/native-stage0-formal-training/'+clockSourceId,'.runtime/ai-painter/native-stage0-formal-training/'+guideSourceId,task+'/service/cpu-fixture'].find(v=>p.startsWith(v+'/'))
    if(run)assert(usage(run)+raw.length+(p.endsWith('/terminal.json')||p.endsWith('/terminal.json.tmp')?0:65536)<=128*MiB,'aggregate artifact quota')
  }
  try{
    fs.writeFileSync(tmp,raw,{flag:'wx',flush:true})
    try{fs.linkSync(tmp,target)}catch(e){if(e.code!=='EEXIST')throw e;assert(fs.readFileSync(target).equals(raw),'conflicting '+p)}
  }finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
  return ref(p)
}
function usage(dir){
  let total=0
  function walk(p){for(const e of fs.readdirSync(p,{withFileTypes:true})){const f=path.join(p,e.name);let s
    try{s=fs.lstatSync(f)}catch(err){if(err.code==='ENOENT')continue;throw err}
    assert(!s.isSymbolicLink(),'linked execution artifact')
    if(s.isDirectory())walk(f);else {assert(s.isFile());total+=s.size}
  }}
  if(exists(dir))walk(safe(dir));return total
}
function gpu(a,enter){
  const text=execFileSync('nvidia-smi',['--query-gpu=uuid,memory.total,memory.used,memory.free,temperature.gpu','--format=csv,noheader,nounits'],
    {encoding:'utf8',windowsHide:true,timeout:4000})
  const rows=text.trim().split(/\r?\n/).map(s=>s.split(',').map(v=>v.trim())).filter(row=>row[0]===gpuId)
  assert.equal(rows.length,1);assert.equal(rows[0].length,5);assert(rows[0].slice(1,4).every(v=>/^\d+$/.test(v))&&/^\d+(\.\d+)?$/.test(rows[0][4]))
  const [total,used,free,temp]=rows[0].slice(1).map(Number),margin=enter?3072:0
  assert(total>0&&used+free<=total+1&&(used+margin)*10<=total*7&&free-margin>=2048&&temp<85,'GPU guard '+rows[0].join(','))
  return {gpuId,totalMiB:total,usedMiB:used,freeMiB:free,temperatureC:temp,entryReserveMiB:margin}
}

// Receives raw nvidia-smi stdout from a sampler inside the worker's retained Windows Job.
// Host-side checks also cover pauses in either the model or the GPU driver's output.
// A native Windows timestamp can reach the reader between two updates of its
// wall clock. Reobserve that clock; the sample itself never receives extra lifetime.
const clockWaitWord=new Int32Array(new SharedArrayBuffer(4))
export function confirmCardReceipt(earliest,observed,captured,now=Date.now){
  const gap=earliest-observed
  const maximumWaitMs=25
  if(gap<=0||gap>=maximumWaitMs||observed<captured||earliest-captured>=4000)return observed
  const start=performance.now(),deadline=start+maximumWaitMs
  let current=observed
  while(current<earliest){
    const left=deadline-performance.now()
    if(left<=0)return observed
    Atomics.wait(clockWaitWord,0,0,Math.min(earliest-current+1,left))
    const reading=now()
    if(reading<current||performance.now()-start+observed-captured>=4000)return observed
    current=reading
  }
  return current
}
// On Windows the driver's wall clock can advance before the JS process
// observes a system time adjustment. Read the OS clock through SQLite's
// built-in VFS. This connection is memory-only and never holds project data.
let cardWallStatement
function cardWallTime(){
  if(!cardWallStatement){
    const db=new DatabaseSync(':memory:')
    cardWallStatement=db.prepare("SELECT CAST(round(unixepoch('subsec')*1000) AS INTEGER) AS ms")
  }
  const value=cardWallStatement.get().ms
  assert(Number.isSafeInteger(value)&&Math.abs(value-Date.now())<4000,'unconfirmed GPU measurement clock')
  return value
}
export function nativeStage0CardStream(initial,now=Date.now,confirm=null,steady=()=>performance.now()){
  let captured=now(),previous=null,pending='',failure=null,row=initial,number=0
  let lastRead=steady(),lastWall=captured
  function elapsed(){
    const current=steady()
    assert(current>=lastRead&&current-lastRead<4000,'GPU stream elapsed time outside limits')
    return current
  }
  function wall(){
    const current=now()
    assert(current>=lastWall,'GPU observation clock regressed')
    lastWall=current
    return current
  }
  function check(){
    if(failure)throw failure
    try{
      elapsed()
      const age=wall()-captured
      assert(age>=0&&age<4000,'GPU sample missing or stale')
      return row
    }catch(error){failure=error;throw error}
  }
  function accept(bytes){
    if(failure)throw failure
    try{
      pending+=bytes.toString('ascii')
      let newline
      while((newline=pending.indexOf('\n'))>=0){
        const line=pending.slice(0,newline).trim()
        pending=pending.slice(newline+1)
        if(!line)continue
        const fields=line.split(',').map(s=>s.trim())
        assert.equal(fields.length,6,'invalid card stream row')
        const [stamp,id,...values]=fields
        assert.equal(id,gpuId)
        assert(/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d\.\d{3}$/.test(stamp))
        const at=Date.parse(stamp.replaceAll('/','-').replace(' ','T'))
        const observed=wall()
        // Two independently reported millisecond stamps can straddle the rounding boundary.
        // Use the earliest possible acquisition so rounding can never extend freshness.
        const earliest=at-1
        assert(values.slice(0,3).every(s=>/^\d+$/.test(s))&&/^\d+(\.\d+)?$/.test(values[3]))
        const [total,used,free,temp]=values.map(Number)
        assert(total===initial.totalMiB&&used+free<=total+1&&used*10<=total*7&&free>=2048&&temp<85,'GPU guard '+line)
        const received=earliest>observed&&confirm?confirm(earliest,observed,captured,wall):observed
        assert(observed>=captured&&earliest<=received&&received-earliest<4000&&received-captured<4000&&
          (previous===null||at>previous),'invalid GPU acquisition time '+JSON.stringify({received,at,previous,captured,stamp,firstObserved:observed}))
        row={gpuId,totalMiB:total,usedMiB:used,freeMiB:free,temperatureC:temp,entryReserveMiB:0}
        lastRead=elapsed();number++;captured=earliest;previous=at
      }
      assert(pending.length<512,'oversized card stream row')
    }catch(error){failure=error;throw error}
  }
  return {accept,check,finish(){assert(number>0&&!pending.trim(),'incomplete physical GPU stream');check()}}
}
function phaseCardMonitor(filename,runId){
  const monitor=nativeStage0CardStream(gpu(null,true),usesCardWallTime(runId)?cardWallTime:Date.now,confirmCardReceipt)
  const target=safe(filename)
  let offset=0,identity=null
  function sample(){
    let fd
    try{fd=fs.openSync(target,'r')}catch(error){if(error.code==='ENOENT'&&!identity)return monitor.check();throw error}
    try{
      const st=fs.fstatSync(fd,{bigint:true})
      assert(st.isFile()&&st.nlink===1n&&st.size<=512n*1024n&&Number(st.size)>=offset,'invalid card sample file')
      const key=[String(st.dev),String(st.ino)]
      if(identity)assert.deepEqual(key,identity,'card sample file replaced')
      else identity=key
      if(Number(st.size)>offset){
        const part=Buffer.alloc(Number(st.size)-offset)
        const read=fs.readSync(fd,part,0,part.length,offset)
        assert.equal(read,part.length,'incomplete card sample file read')
        offset+=read;monitor.accept(part)
      }
      return monitor.check()
    }finally{fs.closeSync(fd)}
  }
  return {check:sample,finish(){sample();monitor.finish()}}
}
const heartbeatRoute='--heartbeat-continuation'
const clockRoute=heartbeatRoute+'=2'
const continuationRoutes=new Map([
  [heartbeatRoute,{folder:'heartbeat-1',permit:'data/ai-painter/system-governance/native-stage0-v8-heartbeat-continuation-v1.json'}],
  [clockRoute,{folder:'clock-2',permit:'data/ai-painter/system-governance/native-stage0-v8-clock-continuation-v1.json'}],
])
function verifyHeartbeatContinuation(original,policy,route){
  const permit=json(continuationRoutes.get(route).permit),first=json(original+'/opening.json')
  assert.equal(permit.runId,outputTrainingId)
  assert.equal(permit.policy.sha256,'72ad4863fb17974969c34a94f134fd38460a34c7ac3e67f08ff516d1dcb4575c')
  verified(permit.policy,deviceTrainingPolicies.get(outputTrainingId))
  assert(same(permit.policy,first.policy))
  assert.deepEqual([permit.sealedSegments,permit.startPair,permit.endPair,permit.automaticRetries],[4,96,1152,0])
  assert.deepEqual(permit.repeatedAtMost,route===clockRoute?{D:11,G:10}:{D:9,G:8})
  assert.deepEqual(permit.limits,nativeStage0ServiceLimits)
  assert.equal(permit.runDeadlineUtc,first.runDeadlineUtc)
  const terminal=json(verified(permit.oldTerminal,original+'/terminal.json').path)
  assert.deepEqual([terminal.status,terminal.sealedSegments,terminal.reservedSegments,terminal.unconfirmedSegment,terminal.sealedPairs],['failed_closed',4,5,5,96])
  assert(same(verified(permit.seal,original+'/segments/04/seal.json'),terminal.lastSealed))
  assert(same(permit.checkpoint,terminal.mostRecentSealedCheckpoint))
  const failure=json(verified(permit.failure,original+'/segments/05/pair-failure.json').path)
  assert.equal(failure.errorType,'PermissionError')
  assert(failure.firstError.includes('[WinError 5]')&&failure.firstError.includes('heartbeat.json'))
  assert.deepEqual(failure.completedInMemory,{D:105,G:104});verified(failure.prePairState)
  const owned=json(verified(permit.failedOwnership,original+'/segments/05/ownership.json').path)
  assert(!owned.ok&&owned.receipt.cleanupConfirmed&&owned.receipt.guardReleaseConfirmed&&owned.receipt.proof.activeProcessesAfterCleanup===0)
  verified(permit.archive)
  assert.equal(permit.archive.sha256,permit.checkpoint.sha256)
  assert.equal(permit.archive.bytes,permit.checkpoint.bytes)
  verified(permit.ownerScope);verified(permit.windowsTest)
  if(route===clockRoute){
    const prior=original+'/continuations/heartbeat-1'
    const previous=json(verified(permit.previousContinuation,prior+'/terminal.json').path)
    assert(previous.runId===permit.runId&&previous.status==='failed_closed'&&previous.sealedPairs===96&&
      previous.unconfirmedSegment===5&&same(previous.mostRecentSealedCheckpoint,permit.checkpoint))
    assert(previous.reason.includes('invalid GPU acquisition time'))
    const clock=JSON.parse(previous.reason.slice(previous.reason.indexOf('{"received"')))
    assert.equal(clock.at-clock.received,6)
    const owner=json(verified(permit.previousOwnership,prior+'/segments/05/ownership.json').path)
    assert(!owner.ok&&owner.receipt.cleanupConfirmed&&owner.receipt.guardReleaseConfirmed&&owner.receipt.proof.activeProcessesAfterCleanup===0)
    const current=json(verified(permit.previousActivePair,prior+'/segments/05/active-pair.json').path)
    assert.deepEqual(current.startCounts,{generator:97,discriminator:97})
    const checked=json(verified(permit.clockProbe).path)
    assert.equal(checked.summary.count,128);assert.equal(checked.worker.updates,0)
    assert(checked.ownership.cleanupConfirmed&&checked.ownership.guardReleaseConfirmed&&
      checked.summary.confirmations.length>0&&checked.summary.confirmations.every(c=>c.first<c.earliest&&c.confirmed>=c.earliest))
    assert.equal(json(verified(permit.clockTests).path).status,0)
  }
  const mutable=new Set([paths.host,paths.worker,paths.reviewer,'ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_contract.py','ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_device.py'])
  const selected=new Map()
  for(const {before,after} of permit.publicationRepairs){
    assert(mutable.delete(before.path),'unexpected or duplicate publication source')
    assert(same(before,policy.programs.find(r=>r.path===before.path)))
    selected.set(before.path,verified(after,before.path))
  }
  assert.equal(mutable.size,0)
  return {permit,programs:policy.programs.map(r=>selected.get(r.path)??r)}
}

function formalService(candidate,recoveryRoute=null){
  const recovery=continuationRoutes.get(recoveryRoute),heartbeatPermit=recovery?.permit
  const successor=Boolean(candidate)
  const name=candidate||'stage0-native-256-formal-229'
  const actual='.runtime/ai-painter/native-stage0-formal-training/'+name
  const policyFile=deviceTrainingPolicies.get(candidate)??(successor?successorPolicy:'data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v1.json')
  const prefix=successor?['--candidate',name,...(recovery?[recoveryRoute]:[])]:[]
function settings(cpu){
  const run=recovery?actual+'/continuations/'+recovery.folder:cpu?task+'/service/cpu-fixture':actual
  return {cpu,run,maximum:cpu?2:48,policy:cpu?task+'/service/cpu-policy.json':policyFile,grant:successor?actual+'-qualification/formal-dispatch.json':task+(cpu?'/service/cpu-dispatch.json':'/controller/dispatch.json'),
    phase:cpu?'cpu_rehearsal':'train',segmentSeconds:cpu?180:840,totalSeconds:cpu?600:32400}
}
const segment=(a,n)=>(recovery&&n<=4?actual:a.run)+'/segments/'+two(n)
const seal=(a,n)=>segment(a,n)+'/seal.json'
function verifyPrior(){
  for(const s of sources)verified(s)
  const [gate,one,twoStep]=sources.map(r=>json(r.path)),data=json(verified(inputRef).path)
  assert.deepEqual([gate.actualTrainCases,gate.generatorForwards,gate.discriminatorForwards,gate.fullGeneratorGradients,gate.discriminatorGradients,gate.optimizerUpdates],
    [48,48,144,240,48,0])
  assert.deepEqual(gate.samples.map(s=>s.id),data.gateOrder);for(const r of gate.samples)verified(r)
  assert.deepEqual(one.callbacks,{D:1,G:1});assert(one.jobEmpty&&!one.formalStagePassed)
  assert.deepEqual(twoStep.callbacks,{D:1,G:1});assert(twoStep.exitCode===0&&twoStep.jobEmpty&&twoStep.deviceRngExact&&twoStep.bothDeviceReloadsRgbRawIdentical&&twoStep.freshModelAndAdamWStateStep2IndependentCpuExact)
  verified(twoStep.checkpoint);assert.equal(data.historicalTrainOrder.length,48);return data
}
function configure(cpu){
  const a=settings(cpu),p=ref(a.policy),s=json(a.policy).service
  if(successor){
    assert(!cpu,'successor CPU has its own qualification action')
    const contract=json(a.policy)
    verifyCompletedSuccessor(contract,p)
    const bindings=recovery?verifyHeartbeatContinuation(actual,contract,recoveryRoute).programs:contract.programs
    const components=Object.fromEntries(Object.entries(paths).map(([role,file])=>{
      const component=bindings.find(b=>b.path===file)
      return [role,verified(component,file)]
    }))
    return {...a,p,continuation:recovery?ref(heartbeatPermit):null,s:{...s,...components,sourceBindings:bindings},base:json(verified(contract.sourceOperands).path)}
  }
  assert.equal(s.runId,name);assert.equal(s.realRunRoot,actual);assert.deepEqual(s.resourceLimits,nativeStage0ServiceLimits)
  for(const [k,f] of Object.entries(paths))if(!cpu||k!=='reviewer')verified(s[k],f)
  assert(Array.isArray(s.sourceBindings)&&s.sourceBindings.length>0);for(const r of s.sourceBindings)verified(r)
  assert.equal(s.interpreter.sha256,'dd5f8d19f6755d6491ee7c4bef2fe35ddd521334cc3ca3ed8fc93ebcadf135d0')
  assert.equal(s.interpreter.path.toLowerCase(),'d:\\devcaches\\codex-runtimes\\codex-primary-runtime\\dependencies\\python\\python.exe')
  assert.equal(createHash('sha256').update(fs.readFileSync(s.interpreter.path)).digest('hex'),s.interpreter.sha256)
  if(!cpu){
    assert.deepEqual(json(a.policy).finalReadback,finalLimits)
    verified(s.cpuQualification,task+'/service/cpu-qualification.json')
    const q=json(s.cpuQualification.path);assert(q.success===true&&q.completedSegments===2&&q.actualOptimizerUpdates===0)
    validateCpuReceipt(s)
  }
  return {...a,p,s,base:verifyPrior()}
}
function repeat(a){
  if(recovery){verified(a.continuation,heartbeatPermit);assert(!exists(actual+'/stop.json'),'original stop request')}
  verified(a.p);for(const k of Object.keys(paths))if(!a.cpu||k!=='reviewer')verified(a.s[k],paths[k]);for(const b of a.s.sourceBindings)verified(b)
}
function activation(a,n){return {root:ROOT,launchIdentity:'formal-native-stage0-'+(a.cpu?'cpu':'gpu')+'-'+n,runnerPath:paths.entry,
  runnerArgs:[...prefix,a.cpu?'--cpu-serve':'--serve',String(n)],receiptRoot:a.run+'/launches'}}
function activePid(pid){
  assert(Number.isSafeInteger(pid)&&pid>0)
  const cmd="$ErrorActionPreference='Stop';$p=Get-CimInstance Win32_Process -Filter 'ProcessId = "+pid+"';if($p){$p.CreationDate.ToUniversalTime().ToString('o')}"
  return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{windowsHide:true,encoding:'utf8',timeout:6000,maxBuffer:4096}).trim()||null
}
const hostFile=(a,n)=>a.run+'/activations/'+two(n)+'.json'
function receiptPath(o){return o.receiptRoot+'/'+o.launchIdentity+'/launch-receipt.json'}
function priorHost(a){
  if(!exists(a.run+'/activations'))return null
  const ns=fs.readdirSync(safe(a.run+'/activations')).filter(n=>/^\d{2,}\.json$/.test(n)).map(n=>Number(n.split('.')[0])).sort((x,y)=>x-y)
  for(const [i,n] of ns.entries())assert.equal(i+1,n,'discontinuous host activation')
  if(!ns.length)return null
  const n=ns.at(-1),o=activation(a,n)
  if(!exists(receiptPath(o)))return {n,pid:null,alive:null,creation:null,status:'launch_receipt_pending_or_missing'}
  const r=json(receiptPath(o));validateProjectCommandBackgroundReceipt({...o,receipt:r})
  return {n,pid:r.processId,alive:activePid(r.processId)===r.processCreationDateUtc,creation:r.processCreationDateUtc}
}
async function verifyOwnHost(a,n){
  const o=activation(a,n),h=json(hostFile(a,n));assert.equal(h.activation,n)
  const start=performance.now()
  while(performance.now()-start<20000){
    if(activePid(h.launcherPid)!==h.launcherCreationUtc&&exists(receiptPath(o))){
      const r=json(receiptPath(o));validateProjectCommandBackgroundReceipt({...o,receipt:r})
      assert.equal(r.processId,process.pid);assert.equal(activePid(process.pid),r.processCreationDateUtc)
      return {pid:process.pid,activation:n,originalLauncherExited:true,receipt:ref(receiptPath(o))}
    }
    await delay(250)
  }
  throw Error('detached host or previous launcher could not be verified')
}
function resource(a,enter,gradient=false,stream=null){
  const b=usage(recovery?actual:a.run),d=fs.statfsSync(ROOT),free=os.freemem(),disk=d.bavail*d.bsize
  assert(free>=(enter?13:10)*GiB&&disk>=2048*MiB,'host or disk below floor')
  assert(b+(gradient?64*MiB:0)<=128*MiB,'retention failure reserve exhausted')
  const current=json('.runtime/ai-painter/current-execution-registry/current.json');assert.equal(current.activeExecution,null,'conflicting legacy trainer')
  return {bytes:b,hostFreeBytes:free,diskFreeBytes:disk,card:a.cpu?null:stream?stream.check():gpu(a,enter)}
}
const policyHash=a=>a.cpu?ref(task+'/task-alignment.json').sha256:a.p.sha256
const topology=['networks','adamw','rng','cudaRng','modes','counts','history']
const finalLimits={attempts:1,device:'cuda:0',maxWorkerSeconds:120,maxGeneratorForwards:8,maxDiscriminatorForwards:0,maxOptimizerUpdates:0,automaticRetries:0}
function validateResult(a,n,withCheckpoint){
  const dir=segment(a,n),ticketPath=dir+'/ticket.json',ticket=json(ticketPath),outPath=dir+'/result.json',out=json(outPath)
  const opening=json(a.run+'/opening.json')
  assert(ticket.phase===a.phase&&ticket.runId===name&&ticket.segment===n&&ticket.policySha256===policyHash(a))
  assert.equal(ticket.runDeadlineUtc,opening.runDeadlineUtc)
  assert.equal(ticket.startPair,(n-1)*24);assert.equal(ticket.endPair,n*24)
  assert(Date.parse(ticket.segmentDeadlineUtc)<=Date.parse(ticket.runDeadlineUtc)&&Date.parse(ticket.segmentDeadlineUtc)>Date.parse(ticket.issuedAtUtc))
  assert.equal(out.schema,a.cpu?'native-stage0-formal-cpu-fixture-v1':'native-stage0-formal-segment-result-v1')
  assert.equal(out.runId,name);assert.equal(out.segment,n);assert.equal(out.startPair,ticket.startPair);assert.equal(out.endPair,ticket.endPair)
  assert.equal(out.policySha256,ticket.policySha256);assert(same(out.ticket,ref(ticketPath)));assert.deepEqual(out.counts,{generator:n*24,discriminator:n*24})
  assert.equal(out.checkpoint.path,dir+'/recovery.pt');assert(Number.isSafeInteger(out.checkpoint.bytes)&&out.checkpoint.bytes>0&&out.checkpoint.bytes<=32*MiB&&hx(out.checkpoint.sha256))
  if(withCheckpoint)verified(out.checkpoint)
  assert.deepEqual(Object.keys(out.stateDigest).sort(),[...topology].sort());assert(Object.values(out.stateDigest).every(hx))
  assert(Array.isArray(out.trainingRows)&&out.trainingRows.length===24)
  const ids=new Set()
  for(const [i,row] of out.trainingRows.entries()){
    const pair=ticket.startPair+i,position=row.position
    assert.deepEqual([position.epoch,position.zeroBasedEpochPosition],[Math.floor(pair/48)+1,pair%48])
    assert.equal(position.sampleId,a.base.historicalTrainOrder[position.trainIndex]);assert(!ids.has(position.sampleId));ids.add(position.sampleId)
    assert.deepEqual(row.counts,{generator:pair+1,discriminator:pair+1})
    if(!a.cpu&&usesCoreObjective(name))verifyCoreEvidence(row.lossEvidence,row.generatorLoss)
    if(!a.cpu){assert(Number.isFinite(row.generatorLoss)&&Number.isFinite(row.discriminatorLoss));assert(hx(row.historySha256))}
  }
  if(n%2===0){
    const first=json(segment(a,n-1)+'/result.json').trainingRows.map(row=>row.position.sampleId)
    assert.deepEqual([...first,...ids].sort(),[...a.base.historicalTrainOrder].sort(),'epoch did not use every original training sample exactly once')
  }
  if(a.cpu){assert.equal(out.optimizerUpdates,0);assert.equal(out.scope,'cpu_rehearsal')}
  else{
    assert.equal(out.phase,'train');assert(hx(out.historySha256))
    const check=out.checkpointVerification
    assert(check.independentCpuReconstruction&&check.deviceRngBytesVerified)
    assert.deepEqual(check.stateDigest,out.stateDigest);assert(same(check.checkpoint,out.checkpoint))
    if(n===24||n===48){assert.equal(out.validation.epoch,n/2);assert.equal(out.validation.rows.length,8);assert(same(out.validation.checkpoint,out.checkpoint))}
    else assert.equal(out.validation,null)
  }
  return {dir,ticket,out,outRef:ref(outPath)}
}
function nativeProof(a,n,withCheckpoint=true,closedHistory=false){
  const {dir,ticket,out,outRef}=validateResult(a,n,withCheckpoint),owned=json(dir+'/ownership.json'),r=owned.receipt,p=r?.proof
  assert(owned.ok&&r.ownerClosed&&r.guardReleaseConfirmed&&r.liveOwnerCleanupConfirmed&&r.cleanupConfirmed&&p.killOnJobClose&&p.assignedBeforeResume)
  assert.equal(p.exitCode,0);assert.equal(p.activeProcessesAfterCleanup,0);assert.equal(p.rootPid,out.workerPid);assert.equal(p.ownerPid,r.ownerIdentity.pid)
  assert.equal(r.guard.state,'released_after_confirmed_cleanup')
  const cleanup=globalGuard+'/'+r.guard.identity+'-native/cleanup-observation.json',raw=json(cleanup)
  assert.equal(raw.bindingBase64,p.bindingBase64);assert.equal(raw.rootPid,p.rootPid);assert.equal(raw.activeProcessesAfterCleanup,0)
  const native=JSON.parse(Buffer.from(raw.bindingBase64,'base64'));assert.equal(native.guard.runnerPid,ticket.ownerRunnerPid)
  let observedRoot=ROOT
  if(closedHistory){
    assert(!successor&&json(a.run+'/terminal.json').runId===name,'closed original execution required')
    const started=native.guard.startedEvidence
    assert.equal(native.guard.identity,r.guard.identity)
    assert.equal(started,r.guard.startedEvidence)
    assert(path.win32.isAbsolute(started)&&path.win32.normalize(started)===started)
    observedRoot=path.win32.resolve(path.win32.dirname(started),'../../..')
    assert.equal(path.win32.join(observedRoot,globalGuard,native.guard.identity+'-started.json'),started)
  }
  // The original absolute argument is digest input only. All file reads use ROOT.
  const workerPrefix=recovery&&n<=4?['--candidate',name]:prefix
  const args=['-I','-B',path.join(observedRoot,paths.worker),...workerPrefix,a.cpu?'--cpu-segment':'--segment',String(n)]
  assert.equal(native.guard.commandSha256,createHash('sha256').update(JSON.stringify(args)).digest('hex'))
  assert.equal(native.guard.executableSha256,a.s.interpreter.sha256)
  const prev=n>1?ref(seal(a,n-1)):null
  assert.equal(ticket.previous?.receipt?.sha256??null,prev?.sha256??null)
  if(prev){assert(same(ticket.previous.checkpoint,json(prev.path).checkpoint)&&same(ticket.previous.receipt,prev))}
  else assert.equal(ticket.previous,null)
  return {schema:'native-stage0-durable-segment-v1',mode:a.phase,runId:name,segment:n,endPair:n*24,result:outRef,checkpoint:out.checkpoint,
    ownership:ref(dir+'/ownership.json'),ticket:ref(dir+'/ticket.json'),workerPid:out.workerPid,guardIdentity:r.guard.identity,
    nativeCleanup:ref(cleanup),stateDigest:out.stateDigest,previousSealSha256:prev?.sha256??null}
}
function validateCpuReceipt(service){
  const a=settings(true)
  a.s=service;a.base=json(verified(inputRef).path)
  const final=json(a.run+'/terminal.json')
  assert.equal(final.status,'cpu_rehearsal_completed');assert.equal(final.sealedSegments,2)
  for(let n=1;n<=2;n++){const s=json(seal(a,n));assert.deepEqual(s,nativeProof(a,n,n===2))}
}
function events(a,id,body){
  mkdir(a.run+'/events');const file=a.run+'/events/'+id+'.json'
  if(!exists(file))save(file,{runId:name,phase:a.phase,atUtc:iso(),eventId:id,...body})
  if(!a.cpu){
    const event=json(file),r=ref(file)
    try{ensureAiPainterProgramEventCommitted({id:(successor?name:'native-formal-229')+(recovery?'-'+recovery.folder:'')+'-'+id,timestamp:event.atUtc,runId:name,kind:'native_stage0_formal_training',
      action:'native_stage0_formal_'+id,status:event.status??'recorded',title:'Native Stage0 '+id,titleZh:'原生256正式训练 '+id,
      detailZh:body.receipt?'本段已封存 '+body.endPair+' 对累计更新。':'读取原始运行记录查看实际时点与阶段。',
      evidencePath:r.path,evidenceSha256:r.sha256})}
    catch(error){
      const failure=a.run+'/events/projection-'+id+'.json'
      if(!exists(failure))save(failure,{stage:'platform_projection',reason:error.message.slice(0,1024),source:r,atUtc:iso()})
    }
  }
}
function census(a){
  const root=a.run+'/segments';if(!exists(root))return []
  const ns=fs.readdirSync(safe(root)).map(v=>{assert(/^\d\d$/.test(v),'invalid segment folder');return Number(v)}).sort((x,y)=>x-y)
  if(recovery)ns.unshift(1,2,3,4)
  assert(ns.length<=a.maximum)
  for(const [i,n] of ns.entries()){assert.equal(n,i+1,'gap in reserved segment sequence');if(i<ns.length-1)assert(exists(seal(a,n)),'segment started before preceding commit')}
  return ns
}
function terminal(a,status,reason){
  const file=a.run+'/terminal.json';if(exists(file))return json(file)
  const ns=census(a),all=ns.filter(n=>exists(seal(a,n))),last=all.at(-1),end=last?json(seal(a,last)):null
  const value={runId:name,phase:a.phase,status,reason,atUtc:iso(),reservedSegments:ns.length,sealedSegments:all.length,
    sealedPairs:a.cpu?0:24*all.length,rehearsalPositions:a.cpu?24*all.length:null,unconfirmedSegment:ns.at(-1)!==last?ns.at(-1):null,lastSealed:end?ref(seal(a,last)):null,
    mostRecentSealedCheckpoint:end?.checkpoint??null,actualOutputBytesBeforeTerminal:usage(a.run),stageAdvanceAllowed:false,worldEntryAllowed:false}
  save(file,value);events(a,'terminal',{status,source:ref(file)});return value
}
function reclaim(a,n){
  if(n===1)return
  const current=json(seal(a,n)),old=json(seal(a,n-1));verified(current.checkpoint,segment(a,n)+'/recovery.pt')
  if(recovery&&n===5){
    const permit=json(verified(a.continuation,heartbeatPermit).path)
    assert(same(old.checkpoint,permit.checkpoint)&&verified(permit.archive).sha256===old.checkpoint.sha256,'retained original checkpoint missing')
  }
  const exact=segment(a,n-1)+'/recovery.pt';assert.equal(old.checkpoint.path,exact)
  const dir=segment(a,n-1),intent=dir+'/reap-intent.json',done=dir+'/reaped.json',value={old:old.checkpoint,replacement:current.checkpoint,committed:ref(seal(a,n))}
  if(exists(done)){assert.deepEqual(json(done),value);assert(!exists(exact));return}
  if(exists(intent))assert.deepEqual(json(intent),value)
  else{verified(old.checkpoint,exact);save(intent,value)}
  if(exists(exact)){
    verified(old.checkpoint,exact);const p=safe(exact)
    assert.equal(path.dirname(p),safe(dir));assert.equal(path.basename(p),'recovery.pt');fs.unlinkSync(p)
  }
  save(done,value)
}
async function review(a,n){
  if(a.cpu||![24,48].includes(n))return null
  const epoch=n/2,file=a.run+'/review/epoch-'+epoch+'.json'
  assert(usage(a.run)+256*1024<=128*MiB,'missing bounded review space')
  const {readNativeStage0FormalReview}=await import(pathToFileURL(safe(paths.reviewer)).href)
  const elapsed=performance.now(),verdict=await readNativeStage0FormalReview(epoch,{root:ROOT,runId:name,heartbeatContinuation:recovery?.folder})
  assert(performance.now()-elapsed<120000&&Date.now()<Date.parse(json(a.run+'/opening.json').runDeadlineUtc),'review deadline')
  assert.equal(verdict.runId,name);assert.equal(verdict.epoch,epoch);assert.equal(verdict.stageAdvanceAllowed,false);assert.equal(verdict.worldEntryAllowed,false)
  assert.equal(typeof verdict.qualityPassed,'boolean')
  if(n===24){assert.equal(verdict.checkpointEligibleForSelection,false);assert.equal(verdict.trainingMayContinue,true)}
  mkdir(a.run+'/review')
  if(exists(file)){
    const prior=json(file)
    for(const k of ['runId','epoch','status','qualityPassed','checkpointEligibleForSelection','stageAdvanceAllowed','worldEntryAllowed','segmentSeal','workerResult']){
      assert.deepEqual(prior[k],verdict[k],'review binding changed '+k)
    }
    const receipt=a.run+'/review/receipt-'+epoch+'.json'
    if(exists(receipt))assert(same(json(receipt).report,ref(file)),'stored review bytes changed')
    else assert.deepEqual(prior,verdict,'uncommitted review differs')
  }else save(file,verdict)
  save(a.run+'/review/receipt-'+epoch+'.json',{report:ref(file),seal:ref(seal(a,n)),checkpoint:json(seal(a,n)).checkpoint})
  events(a,'review-'+epoch,{review:ref(file),qualityPassed:verdict.qualityPassed})
  return verdict
}
function verifyFinalReadback(a){
  const d=segment(a,48),s=json(seal(a,48)),record=json(s.result.path),o=json(d+'/final-readback-ownership.json'),p=o.receipt?.proof
  const t=json(d+'/final-readback-ticket.json'),out=json(d+'/final-readback-result.json')
  assert(t.phase==='verify_final'&&t.segment===48&&t.startPair===1152&&t.endPair===1152&&t.runId===name&&t.policySha256===a.p.sha256)
  assert(same(t.previous.receipt,ref(seal(a,48)))&&same(t.previous.checkpoint,s.checkpoint));verified(s.checkpoint)
  assert(o.ok&&o.receipt.ownerClosed&&o.receipt.guardReleaseConfirmed&&o.receipt.cleanupConfirmed&&o.receipt.liveOwnerCleanupConfirmed&&p.assignedBeforeResume&&p.killOnJobClose)
  assert.equal(p.exitCode,0);assert.equal(p.activeProcessesAfterCleanup,0);assert.equal(p.rootPid,out.workerPid);assert.notEqual(out.workerPid,s.workerPid)
  const raw=json(globalGuard+'/'+o.receipt.guard.identity+'-native/cleanup-observation.json')
  assert.equal(raw.bindingBase64,p.bindingBase64);assert.equal(raw.rootPid,p.rootPid);assert.equal(raw.activeProcessesAfterCleanup,0)
  const native=JSON.parse(Buffer.from(raw.bindingBase64,'base64')),args=['-I','-B',path.join(ROOT,paths.worker),...prefix,'--verify-final','48']
  assert.equal(native.guard.commandSha256,createHash('sha256').update(JSON.stringify(args)).digest('hex'));assert.equal(native.guard.runnerPid,t.ownerRunnerPid)
  assert.equal(native.guard.executableSha256,a.s.interpreter.sha256)
  assert.equal(out.schema,'native-stage0-formal-final-readback-v1');assert.equal(out.phase,'verify_final');assert.equal(out.runId,name)
  assert.equal(out.policySha256,a.p.sha256);assert(same(out.ticket,ref(d+'/final-readback-ticket.json')))
  assert(same(out.checkpoint,s.checkpoint));assert.deepEqual(out.stateDigest,s.stateDigest);assert.equal(out.optimizerUpdates,0)
  assert.deepEqual(out.counts,{generator:1152,discriminator:1152});assert.deepEqual(out.modelForwards,{G:8,D:0});assert.equal(out.rows.length,8)
  for(const [i,row] of out.rows.entries()){
    const v=record.validation.rows[i];assert.equal(row.sampleId,v.sampleId);assert(same(row.originalValidationImage,v.image))
    verified(v.image);assert.equal(row.actualPngSha256,v.image.sha256);assert.equal(row.expectedRawRgbSha256,v.rawRgbSha256);assert.equal(row.actualRawRgbSha256,v.rawRgbSha256)
  }
  return {runId:name,phase:'verify_final',segment:48,checkpoint:s.checkpoint,result:ref(d+'/final-readback-result.json'),
    ownership:ref(d+'/final-readback-ownership.json'),workerPid:p.rootPid,counts:out.counts,modelForwards:out.modelForwards,optimizerUpdates:0}
}
async function finalReadback(a){
  const cfg=json(a.policy);assert.deepEqual(cfg.finalReadback,finalLimits)
  const d=segment(a,48),ticket=d+'/final-readback-ticket.json',owner=d+'/final-readback-ownership.json'
  if(!exists(ticket)){
    assert(!exists(globalGuard+'/active.json'),'final verifier Job unavailable')
    const s=json(seal(a,48));repeat(a);resource(a,true)
    const now=Date.now(),overall=json(a.run+'/opening.json').runDeadlineUtc,deadline=Math.min(now+120000,Date.parse(overall))
    assert(deadline-now>=1000,'insufficient existing total budget for final readback')
    save(ticket,{runId:name,phase:'verify_final',segment:48,startPair:1152,endPair:1152,ownerRunnerPid:process.pid,policySha256:a.p.sha256,
      issuedAtUtc:new Date(now).toISOString(),segmentDeadlineUtc:new Date(deadline).toISOString(),runDeadlineUtc:overall,previous:{receipt:ref(seal(a,48)),checkpoint:s.checkpoint}})
    let last=0
    try{
      const env={...process.env,CUDA_VISIBLE_DEVICES:gpuId,PYTORCH_ALLOC_CONF:'max_split_size_mb:128',PYTHONDONTWRITEBYTECODE:'1',
        MKL_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'2',OMP_NUM_THREADS:'2'};delete env.PYTORCH_CUDA_ALLOC_CONF
      const stream=hasCardFile(name)?phaseCardMonitor(d+'/final-card.csv',name):null
      const v=await runOwnedWorker(a.s.interpreter.path,['-I','-B',path.join(ROOT,paths.worker),...prefix,'--verify-final','48'],{
        cwd:ROOT,env,timeout:deadline-Date.now(),maxBuffer:8*MiB,abortReason:()=>{
          if(stream)stream.check()
          if(Date.now()>=deadline||exists(a.run+'/stop.json'))return 'stop/deadline during independent final readback'
          if(Date.now()-last>=2000){last=Date.now();try{resource(a,false,false,stream)}catch(error){return error.message}}
          return null
        }})
      if(stream)stream.finish()
      save(owner,{ok:true,receipt:v.ownedReceipt,stdout:v.stdout,stderr:v.stderr})
    }catch(error){if(!exists(owner))save(owner,{ok:false,error:error.message,receipt:error.ownedReceipt??null,stderr:error.stderr??null});throw error}
  }
  // A consumed readback ticket without genuine terminal evidence may not consume another forward.
  const proof=verifyFinalReadback(a);save(d+'/final-readback-seal.json',proof)
  events(a,'independent-final-readback',{result:proof.result,checkpoint:proof.checkpoint})
}
async function finish(a,n){
  const sf=seal(a,n)
  if(exists(sf))assert.deepEqual(json(sf),nativeProof(a,n))
  else save(sf,nativeProof(a,n))
  events(a,'committed-'+two(n),{segment:n,endPair:n*24,receipt:ref(sf)})
  if(!a.cpu&&n===48)await finalReadback(a)
  await review(a,n)
  reclaim(a,n)
}
function actualEnd(a){
  if(a.cpu)return terminal(a,'cpu_rehearsal_completed','two real CPU Jobs, no model updates')
  const verdict=json(a.run+'/review/epoch-24.json')
  return terminal(a,verdict.qualityPassed?'training_completed_fixed_review_passed':'training_completed_fixed_review_failed',
    {review:ref(a.run+'/review/epoch-24.json'),qualityPassed:verdict.qualityPassed,checkpointEligibleForSelection:verdict.checkpointEligibleForSelection})
}
async function runOne(a,n,opening){
  const dir=segment(a,n),now=Date.now(),deadline=Math.min(now+a.segmentSeconds*1000,Date.parse(opening.runDeadlineUtc))
  assert(deadline-now>=1000,'run budget elapsed')
  assert(!exists(globalGuard+'/active.json'),'original Job unavailable')
  const initial=resource(a,true,true);repeat(a)
  let previous=null
  if(n>1){
    const latest=json(seal(a,n-1));verified(latest.checkpoint,segment(a,n-1)+'/recovery.pt')
    previous={receipt:ref(seal(a,n-1)),checkpoint:latest.checkpoint}
  }
  fs.mkdirSync(safe(dir))
  const t={runId:name,phase:a.phase,segment:n,startPair:(n-1)*24,endPair:n*24,policySha256:policyHash(a),ownerRunnerPid:process.pid,
    issuedAtUtc:new Date(now).toISOString(),segmentDeadlineUtc:new Date(deadline).toISOString(),runDeadlineUtc:opening.runDeadlineUtc,previous}
  const ticket=save(dir+'/ticket.json',t)
  events(a,'start-'+two(n),{ticket,initial,segment:n,startPair:t.startPair})
  const env={...process.env,PYTHONDONTWRITEBYTECODE:'1',CUDA_VISIBLE_DEVICES:a.cpu?'':gpuId,PYTORCH_ALLOC_CONF:'max_split_size_mb:128',
    OMP_NUM_THREADS:'2',MKL_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'2'};delete env.PYTORCH_CUDA_ALLOC_CONF
  const stream=hasCardFile(name)?phaseCardMonitor(dir+'/card.csv',name):null
  let last=0,peak=initial
  const stop=()=>{
    if(stream)stream.check()
    if(Date.now()>=deadline)return 'segment deadline'
    if(exists(a.run+'/stop.json')||(recovery&&exists(actual+'/stop.json')))return 'registered stop'
    if(Date.now()-last>=2000){
      last=Date.now()
      try{
        const sample=resource(a,false,false,stream)
        peak={bytes:Math.max(peak.bytes,sample.bytes),hostFreeBytes:Math.min(peak.hostFreeBytes,sample.hostFreeBytes),
          diskFreeBytes:Math.min(peak.diskFreeBytes,sample.diskFreeBytes),card:sample.card}
      }catch(error){return error.message}
    }
    return null
  }
  try{
    const timeout=Math.min(a.segmentSeconds*1000,deadline-Date.now());assert(Number.isSafeInteger(timeout)&&timeout>0&&timeout<=840000)
    const result=await runOwnedWorker(a.s.interpreter.path,['-I','-B',path.join(ROOT,paths.worker),...prefix,a.cpu?'--cpu-segment':'--segment',String(n)],
      {cwd:ROOT,timeout,maxBuffer:8*MiB,env,abortReason:stop})
    if(stream)stream.finish()
    save(dir+'/ownership.json',{ok:true,timeoutMs:timeout,receipt:result.ownedReceipt,stdout:result.stdout,stderr:result.stderr,peak})
  }catch(error){
    if(!exists(dir+'/ownership.json'))save(dir+'/ownership.json',{ok:false,reason:error.message,code:error.code??null,
      stdout:error.stdout??'',stderr:error.stderr??'',receipt:error.ownedReceipt??null,peak})
    throw error
  }
  await finish(a,n)
}
function status(cpu){
  const a=settings(cpu),root=a.run,snapshotAtUtc=iso()
  if(!exists(root+'/opening.json'))return {runId:name,phase:a.phase,status:exists(root)?'initialization_incomplete':'not_started',
    currentEpoch:null,sealedPairs:0,startedAtUtc:null,elapsedSeconds:null,snapshotAtUtc,source:'local_native_stage0_service'}
  const open=json(root+'/opening.json'),ns=census(a),sealed=ns.filter(n=>exists(seal(a,n))),n=ns.at(-1),last=sealed.at(-1)
  const closedHistory=!successor&&exists(root+'/terminal.json')
  if(sealed.length){
    a.p=verified(open.policy)
    const registered=json(a.p.path)
    a.s=registered.service;a.base=json(verified(successor?registered.sourceOperands:inputRef).path)
    for(const i of sealed)assert.deepEqual(json(seal(a,i)),nativeProof(a,i,false,closedHistory))
  }
  const host=closedHistory?null:priorHost(a),g=exists(globalGuard+'/active.json')?json(globalGuard+'/active.json'):null
  const own=host&&g?.runnerPid===host.pid?g:null
  const started=own&&exists(globalGuard+'/'+own.identity+'-started.json')?json(globalGuard+'/'+own.identity+'-started.json'):null
  const dir=n?segment(a,n):null,ticket=dir&&exists(dir+'/ticket.json')?json(dir+'/ticket.json'):null
  // Heartbeats may be atomically replaced while a consumer polls. Committed counts always come from seals.
  let heartbeat=null
  if(dir&&exists(dir+'/heartbeat.json')){try{heartbeat=json(dir+'/heartbeat.json')}catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}}
  const result=dir&&exists(dir+'/result.json')?json(dir+'/result.json'):null,term=exists(root+'/terminal.json')?json(root+'/terminal.json'):null
  const marked=dir&&exists(dir+'/worker-failure.json')?ref(dir+'/worker-failure.json'):null
  const checkpoint=last?json(seal(a,last)).checkpoint:null,validation=[]
  if(!cpu)for(const [index,epoch] of [[24,12],[48,24]])if(sealed.includes(index)){
    const f=segment(a,index)+'/result.json',v=json(f).validation,reviewFile=root+'/review/epoch-'+epoch+'.json'
    validation.push({epoch,eligibility:v.eligibility,rows:v.rows,source:ref(f),review:exists(reviewFile)?ref(reviewFile):null})
  }
  return {runId:name,phase:a.phase,status:term?.status??(exists(root+'/stop.json')?'stopping':host?.alive?'active':'host_not_running'),
    source:'local_native_stage0_service',snapshotAtUtc,sourceRunRoot:root,policy:open.policy,startedAtUtc:open.startedAtUtc,endedAtUtc:term?.atUtc??null,
    elapsedSeconds:Math.max(0,(Date.parse(term?.atUtc??snapshotAtUtc)-Date.parse(open.startedAtUtc))/1000),runDeadlineUtc:open.runDeadlineUtc,
    currentSegment:n??null,currentEpoch:n?Math.ceil(n/2):null,sealedSegments:sealed.length,sealedPairs:cpu?0:sealed.length*24,
    rehearsalPositions:cpu?sealed.length*24:null,counts:{generator:cpu?0:sealed.length*24,discriminator:cpu?0:sealed.length*24},
    host,worker:{pid:heartbeat?.pid??result?.workerPid??null,nativeOwnerPid:started?.ownerIdentity?.pid??null,guardIdentity:own?.identity??null,
      currentlyOwned:own!==null,heartbeat,committed:false},lastSegmentTicket:ticket,latestCheckpoint:checkpoint?{...checkpoint,retained:exists(checkpoint.path)}:null,
    firstFailure:marked??(term?.status==='failed_closed'?ref(root+'/terminal.json'):null),terminal:term,validation,
    stageAdvanceAllowed:false,worldEntryAllowed:false}
}
function launch(a){
  const o=exists(a.run+'/opening.json')?json(a.run+'/opening.json'):null
  if(recovery){
    if(o)return status(false)
    const validated=verifyHeartbeatContinuation(actual,json(a.policy),recoveryRoute).permit
    verified(validated.checkpoint);repeat(a);resource(a,true,true)
    assert(!exists(globalGuard+'/active.json')&&!exists(actual+'/stop.json'))
    const old=json(actual+'/opening.json')
    assert(Date.now()<Date.parse(old.runDeadlineUtc),'original deadline reached')
    mkdir(path.posix.dirname(a.run));fs.mkdirSync(safe(a.run))
    save(a.run+'/opening.json',{...old,continuation:ref(heartbeatPermit),activatedAtUtc:iso(),startPair:96,repeatedAtMost:validated.repeatedAtMost})
    mkdir(a.run+'/segments');mkdir(a.run+'/activations')
    events(a,'accepted',{policy:a.p,continuation:ref(heartbeatPermit),startPair:96})
  }else if(!o){
    if(successor){
      resource(a,true)
      mkdir(path.posix.dirname(a.grant))
      if(!exists(a.grant))save(a.grant,{mode:'formal_stage0_single_attempt',runId:name,policySha256:a.p.sha256,
        startBeforeUtc:new Date(Date.now()+600000).toISOString(),qualification:verifyCompletedSuccessor(json(a.policy),a.p)})
    }
    const g=ref(a.grant),grant=json(a.grant)
    assert.equal(grant.mode,a.cpu?'cpu_stage0_service_rehearsal':'formal_stage0_single_attempt')
    assert.equal(grant.runId,name);assert.equal(grant.policySha256,a.p.sha256)
    const now=Date.now(),end=Date.parse(grant.startBeforeUtc);assert(end>now&&end<=now+600000,'expired or unbounded first launch')
    assert(!exists(globalGuard+'/active.json'),'native Job is busy at admission')
    mkdir(path.posix.dirname(a.run));fs.mkdirSync(safe(a.run))
    // The durable run root owns one cumulative deadline independent of host activations.
    save(a.run+'/opening.json',{runId:name,phase:a.phase,grant:g,policy:a.p,startedAtUtc:new Date(now).toISOString(),
      runDeadlineUtc:new Date(now+a.totalSeconds*1000).toISOString(),maximumSegments:a.maximum,automaticRetries:0})
    mkdir(a.run+'/segments');mkdir(a.run+'/activations');events(a,'accepted',{policy:a.p})
  }else{assert(same(o.policy,a.p));if(exists(a.run+'/terminal.json'))return status(a.cpu)}
  const current=priorHost(a);if(current?.alive||current?.alive===null)return status(a.cpu)
  if(exists(a.run+'/stop.json'))return terminal(a,'stopped','persistent stop request')
  if(Date.now()>=Date.parse(json(a.run+'/opening.json').runDeadlineUtc))return terminal(a,'failed_closed','absolute run deadline reached')
  const n=(current?.n??0)+1,opt=activation(a,n)
  const dir=a.run+'/activations/claim-'+n
  fs.mkdirSync(safe(dir))
  save(hostFile(a,n),{activation:n,launcherPid:process.pid,launcherCreationUtc:activePid(process.pid),atUtc:iso(),policy:a.p,previous:current??null})
  const receipt=launchProjectCommandBackground(opt);validateProjectCommandBackgroundReceipt({...opt,receipt})
  return {runId:name,phase:a.phase,status:'detached_host_started',activation:n,hostPid:receipt.processId,receipt:ref(receiptPath(opt)),runRoot:a.run}
}
async function serve(a,n){
  const parent=await verifyOwnHost(a,n),opening=json(a.run+'/opening.json')
  assert(same(opening.policy,a.p));events(a,'host-'+n,{parent})
  try{
    for(;;){
      if(exists(a.run+'/terminal.json'))return json(a.run+'/terminal.json')
      if(exists(a.run+'/stop.json'))return terminal(a,'stopped','persistent stop request')
      assert(Date.now()<Date.parse(opening.runDeadlineUtc),'absolute nine-hour run deadline reached')
      const ns=census(a),last=ns.at(-1)
      if(last&&!(recovery&&last===4)){
        // A worker may have returned before a prior host could seal/review/reap its
        // checkpoint. Only genuine completion receipts can finish that transaction.
        assert(exists(segment(a,last)+'/ownership.json'),'reserved segment has no proven completed Job; no rerun')
        await finish(a,last)
      }
      if(last===a.maximum)return actualEnd(a)
      await runOne(a,(last??0)+1,opening)
    }
  }catch(error){
    const stopped=exists(a.run+'/stop.json')
    terminal(a,stopped?'stopped':'failed_closed',String(error.message).slice(0,4096))
    throw error
  }
}
  return async function dispatch(action,...args){
  const commands=new Set(['--status','--start','--resume','--stop','--serve','--preflight',
    '--cpu-status','--cpu-start','--cpu-resume','--cpu-stop','--cpu-serve','--cpu-preflight'])
  assert(commands.has(action),'fixed native Stage0 command required');const cpu=action.startsWith('--cpu-'),route=action.replace('--cpu-','--')
  if(route==='--status'){assert.equal(args.length,0);return status(cpu)}
  if(route==='--stop'){
    assert.equal(args.length,0);const a=settings(cpu)
    if(!exists(a.run+'/opening.json')||exists(a.run+'/terminal.json'))return status(cpu)
    const dest=a.run+'/stop.json';if(!exists(dest))save(dest,{runId:name,phase:a.phase,requestedAtUtc:iso(),requestedBy:'local_service_operator'})
    const active=priorHost(a);if(!active?.alive)return terminal(a,'stopped','persistent stop request, original host no longer live')
    return status(cpu)
  }
  const a=configure(cpu)
  if(route==='--serve'){assert(args.length===1&&/^[1-9][0-9]*$/.test(args[0]));return serve(a,Number(args[0]))}
  assert.equal(args.length,0)
  if(route==='--preflight')return {runId:name,mode:a.phase,policy:a.p,sourceCases:a.base.historicalTrainOrder.length,optimizerUpdates:0,plannedSegments:a.maximum,limits:a.s.resourceLimits}
  if(route==='--resume')assert(exists(a.run+'/opening.json'),'missing original run to resume')
  return launch(a)
}
}
const successorId='stage0-native-256-support-structure-v2'
const successorPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v2.json'
const diagnosticId='stage0-native-256-support-structure-device-diag-v1'
const diagnosticPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-support-structure-device-diag-v1.json'
const deviceTrainingId='stage0-native-256-support-structure-v3'
const deviceTrainingPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v3.json'
const streamTrainingId='stage0-native-256-support-structure-v4'
const streamTrainingPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v4.json'
const fileTrainingId='stage0-native-256-support-structure-v5'
const fileTrainingPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v5.json'
const clockTrainingId='stage0-native-256-support-structure-v6'
const clockTrainingPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v6.json'
const precisionTrainingId='stage0-native-256-support-structure-v7'
const precisionTrainingPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v7.json'
const precisionModule='ml/ai-painter/src/ai_painter/complete_world/native_stage0_p40_precision.py'
const precisionRule='stage0_p40_full_mask_native_dx_db_fp64_unfold_dw_v1'
const outputTrainingId='stage0-native-256-support-structure-v8'
const outputPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v8.json'
const guideSourceId='stage0-native-256-support-structure-v14'
const guideSourcePolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v14.json'
const usesCardWallTime=id=>id===clockSourceId||id===guideSourceId
const clockSourceId='stage0-native-256-support-structure-v13'
const clockSourcePolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v13.json'
const sourceTrainingId='stage0-native-256-support-structure-v12'
const sourceTrainingPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v12.json'
const usesUpdatedSources=id=>id===sourceTrainingId||usesCardWallTime(id)
const usesCoreObjective=id=>id===coreTrainingId||usesUpdatedSources(id)
const coreTrainingId='stage0-native-256-support-structure-v11'
const coreTrainingPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v11.json'
const ownedSamplingId='stage0-native-256-support-structure-v10'
const ownedSamplingPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v10.json'
const correctedTrainingId='stage0-native-256-support-structure-v9'
const correctedPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v9.json'
const outputModule='ml/ai-painter/src/ai_painter/complete_world/native_stage0_output_precision.py'
const outputRule='stage0_p40_p90_full_mask_native_fp64_weight_reductions_v1'
const hasCardFile=id=>[clockTrainingId,precisionTrainingId,outputTrainingId,correctedTrainingId,ownedSamplingId,coreTrainingId,sourceTrainingId,clockSourceId,guideSourceId].includes(id)
function verifyPrecisionReceipt(id,receipt){
  if(id===precisionTrainingId)assert.deepEqual(receipt,{profile:precisionRule,calls:5})
  if(id===outputTrainingId||id===correctedTrainingId||id===ownedSamplingId||usesCoreObjective(id))assert.deepEqual(receipt,{profile:outputRule,terrainCalls:5,outputCalls:5})
}
const deviceTrainingPolicies=new Map([[deviceTrainingId,deviceTrainingPolicy],[streamTrainingId,streamTrainingPolicy],
  [fileTrainingId,fileTrainingPolicy],[clockTrainingId,clockTrainingPolicy],[precisionTrainingId,precisionTrainingPolicy],[outputTrainingId,outputPolicy],[correctedTrainingId,correctedPolicy],[ownedSamplingId,ownedSamplingPolicy],[coreTrainingId,coreTrainingPolicy],[sourceTrainingId,sourceTrainingPolicy],[clockSourceId,clockSourcePolicy],[guideSourceId,guideSourcePolicy]])
const qualificationPhases=['gpu-first24','gpu-last24','pair','restore']
function qualificationFolder(policy,binding,phase){
  return policy.service.realRunRoot+'-qualification/'+phase+'-'+binding.sha256
}
function readSuccessorPhase(policy,binding,phase){
  const dir=qualificationFolder(policy,binding,phase),t=json(dir+'/terminal.json')
  assert.equal(t.status,'completed');assert.equal(t.runId,policy.runId);assert(same(t.policy,binding))
  const ticket=json(verified(t.ticket,dir+'/ticket.json').path)
  assert(same(ticket.policy,binding));assert.equal(ticket.phase,phase);assert.equal(ticket.runId,policy.runId)
  const earlier=qualificationPhases.indexOf(phase)
  if(phase!=='cpu'){
    const required=phase==='gpu163'||earlier===0?'cpu':qualificationPhases[earlier-1]
    assert.equal(ticket.previousPhaseName,required)
    verified(ticket.previousPhase,qualificationFolder(policy,binding,required)+'/terminal.json')
  }
  const owned=json(verified(t.ownership,dir+'/ownership.json').path)
  const result=json(verified(t.result,dir+'/result.json').path)
  const args=['-I','-B',path.join(ROOT,paths.worker),'--candidate',policy.runId,'--qualify',phase]
  assert.equal(result.pid,qualificationOwner(owned,ticket,args,policy.service.interpreter.sha256,0))
  assert.equal(result.phase,phase);assert(same(result.ticket,t.ticket));assert.equal(result.runId,policy.runId)
  if(phase==='cpu'){
    assert(policy.runId===diagnosticId||deviceTrainingPolicies.has(policy.runId))
    assert.equal(result.optimizerCreated,false);assert.equal(result.optimizerUpdates,0)
    assert.equal(result.modelForwards,0);assert.equal(result.cudaInitialized,false)
    assert.deepEqual(result.origin,policy.initialState)
    const expected=json(verified(policy.sourceOperands).path).inputs
    assert.equal(expected.length,48);assert.equal(result.inputs.length,48)
    for(const [i,row] of result.inputs.entries()){
      assert.equal(row.id,expected[i].id);assert.deepEqual(row.facts,expected[i].input);assert.deepEqual(row.image,expected[i].image)
    }
  }else if(phase.startsWith('gpu-')||phase==='gpu163'){
    const offset=phase==='gpu-first24'?0:24,order=json(verified(policy.sourceOperands).path).gateOrder
    assert.deepEqual(result.samples.map(s=>s.id),phase==='gpu163'?[policy.cpuQualificationSample]:order.slice(offset,offset+24))
    for(const row of result.samples){
      const report=json(verified(row.proof,dir+'/sample-'+String(row.index)+'.json').path)
      verifyPrecisionReceipt(policy.runId,report.probe.trainingNumerics)
      assert.equal(report.id,row.id)
      if(usesCoreObjective(policy.runId))verifyCoreEvidence(report.probe.fiveGradientFacts,report.probe.loss)
      else assert.equal(report.probe.fiveGradientFacts.trainingObjective,successorId)
      assert.deepEqual(report.probe.callCounts,{generatorForwards:1,generatorForwardCompleted:1,generatorAutograd:5,discriminatorAutograd:1})
      assert(report.probe.passed&&report.probe.cudaRngChecked&&!report.probe.optimizerCreated&&report.probe.optimizerUpdates===0)
    }
  }else if(phase==='pair'){
    verifyPrecisionReceipt(policy.runId,result.trainRow.trainingNumerics)
    if(usesCoreObjective(policy.runId))verifyCoreEvidence(result.trainRow.lossEvidence,result.trainRow.generatorLoss)
    verified(result.checkpoint,dir+'/recovery.pt');assert.deepEqual(result.updates,['D','G'])
    assert.deepEqual(result.counts,{generator:1,discriminator:1})
  }else{
    const previous=readSuccessorPhase(policy,binding,'pair')
    assert.notEqual(result.pid,previous.pid);assert.deepEqual(result.checkpoint,previous.checkpoint)
    assert.deepEqual(result.states,previous.states);assert.deepEqual(result.rgb,previous.rgb);assert.equal(result.optimizerUpdates,0)
  }
  return result
}
function verifyCompletedSuccessor(policy,binding){
  const cpuDir=qualificationFolder(policy,binding,'cpu')
  let cpuTerminal
  if(deviceTrainingPolicies.has(policy.runId)){
    readSuccessorPhase(policy,binding,'cpu')
    cpuTerminal=ref(cpuDir+'/terminal.json')
  }else{
    const cpu=readSuccessorCpu(cpuDir,binding,policy)
    assert.equal(cpu?.status,'cpu_qualified_single_train_case','CPU acceptance missing or failed')
    cpuTerminal=cpu.terminal
  }
  for(const phase of qualificationPhases)readSuccessorPhase(policy,binding,phase)
  return {cpu:cpuTerminal,phases:qualificationPhases.map(p=>ref(qualificationFolder(policy,binding,p)+'/terminal.json'))}
}

async function qualifyOnDevice(policy,binding,phases=qualificationPhases){
  const root=policy.service.realRunRoot+'-qualification'
  for(const phase of phases){
    const dir=qualificationFolder(policy,binding,phase)
    if(exists(dir+'/terminal.json')){readSuccessorPhase(policy,binding,phase);continue}
    assert(!exists(dir),'phase already reserved without confirmed success: '+phase)
    assert(!exists(globalGuard+'/active.json'),'resource guard busy')
    assert(os.freemem()>=13*GiB&&fs.statfsSync(ROOT).bavail*fs.statfsSync(ROOT).bsize>=2*GiB,'entry headroom')
    const cpu=phase==='cpu'
    if(!cpu)gpu(null,true)
    const all=json('.runtime/ai-painter/current-execution-registry/current.json');assert.equal(all.activeExecution,null)
    mkdir(root)
    const beginPath=root+(cpu?'/cpu-qualification-opening-'+binding.sha256+'.json':'/gpu-qualification-opening.json')
    if(!exists(beginPath))save(beginPath,{runId:policy.runId,policy:binding,deadlineUtc:new Date(Date.now()+2100000).toISOString()})
    const begin=json(beginPath);assert(same(begin.policy,binding))
    const deadline=Math.min(Date.parse(begin.deadlineUtc),Date.now()+(cpu?300000:840000))
    assert(deadline-Date.now()>1000,'qualification deadline elapsed')
    fs.mkdirSync(safe(dir))
    const earlier=qualificationPhases.indexOf(phase)
    const previousPhaseName=phase==='gpu163'||earlier===0?'cpu':qualificationPhases[earlier-1]
    const previousPhase=cpu?null:ref(qualificationFolder(policy,binding,previousPhaseName)+'/terminal.json')
    const ticket=save(dir+'/ticket.json',{runId:policy.runId,phase,ownerRunnerPid:process.pid,policy:binding,previousPhaseName,previousPhase,
      issuedAtUtc:iso(),deadlineUtc:new Date(deadline).toISOString()})
    try{
      const env={...process.env,CUDA_VISIBLE_DEVICES:cpu?'':gpuId,PYTORCH_ALLOC_CONF:'max_split_size_mb:128',PYTHONDONTWRITEBYTECODE:'1',
        MKL_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'2',OMP_NUM_THREADS:'2'}
      delete env.PYTORCH_CUDA_ALLOC_CONF
      const stream=!cpu&&hasCardFile(policy.runId)?phaseCardMonitor(dir+'/card.csv',policy.runId):null
      let sampled=0
      const args=['-I','-B',path.join(ROOT,paths.worker),'--candidate',policy.runId,'--qualify',phase]
      const out=await runOwnedWorker(policy.service.interpreter.path,args,{cwd:ROOT,env,timeout:deadline-Date.now(),maxBuffer:8*MiB,
        abortReason:()=>{if(stream)stream.check();if(Date.now()-sampled<2000)return null;sampled=Date.now()
          try{if(!cpu&&!stream)gpu(null,false);assert(os.freemem()>=10*GiB&&usage(root)<=128*MiB&&fs.statfsSync(ROOT).bavail*fs.statfsSync(ROOT).bsize>=2*GiB);return null}
          catch(e){return e.message}}})
      if(stream)stream.finish()
      const ownership=save(dir+'/ownership.json',out.ownedReceipt)
      qualificationOwner(out.ownedReceipt,json(ticket.path),args,policy.service.interpreter.sha256,0)
      const result=ref(dir+'/result.json')
      save(dir+'/terminal.json',{status:'completed',runId:policy.runId,policy:binding,ticket,ownership,result})
      readSuccessorPhase(policy,binding,phase)
    }catch(e){
      if(!exists(dir+'/terminal.json'))save(dir+'/terminal.json',{status:'failed_closed',runId:policy.runId,policy:binding,ticket,error:e.message,stderr:e.stderr??null,ownership:e.ownedReceipt??null})
      throw e
    }
  }
  if(policy.runId===diagnosticId||phases.length===1&&phases[0]==='cpu')return {runId:policy.runId,phase:phases.at(-1),
    terminal:ref(qualificationFolder(policy,binding,phases.at(-1))+'/terminal.json'),optimizerUpdates:0,trainingGranted:false}
  return verifyCompletedSuccessor(policy,binding)
}

async function deviceDiagnostic(action){
  assert(['--status','--cpu-prepare','--resource-preflight','--gpu-qualify'].includes(action),'zero-update diagnostic actions only')
  const policy=json(diagnosticPolicy),binding=ref(diagnosticPolicy)
  assert.equal(policy.runId,diagnosticId);assert.equal(policy.service.realRunRoot,'.runtime/ai-painter/native-stage0-formal-training/'+diagnosticId)
  assert.deepEqual(policy.limits,{samples:1,generatorVjp:5,discriminatorVjp:1,optimizerUpdates:0,automaticRetries:0})
  assert.equal(policy.cpuQualificationSample,'ai-cold-start-v7-v7-capacity-slot-163-tropical-forest-glade-v2')
  assert.deepEqual(policy.service.resourceLimits,nativeStage0ServiceLimits)
  const original=json(verified(policy.correctionContract,successorPolicy).path)
  for(const field of ['model','geometry','seed','initialState','objective','sourceRelease','sourceOperands','trainMembership','validationMembership','dataRoles'])
    assert.deepEqual(policy[field],original[field])
  assert.deepEqual(policy.service.interpreter,original.service.interpreter)
  const interpreter=policy.service.interpreter
  assert.equal(createHash('sha256').update(fs.readFileSync(interpreter.path)).digest('hex'),interpreter.sha256)
  // A sealed historical result is readable after a source upgrade. Every execution still checks current code.
  if(action!=='--status')for(const b of [...policy.programs,policy.sourceOperands,policy.sourceRelease,policy.trainMembership,policy.validationMembership])verified(b)
  if(action==='--resource-preflight')return gpu(null,true)
  const cpuDir=qualificationFolder(policy,binding,'cpu'),devDir=qualificationFolder(policy,binding,'gpu163')
  if(action==='--status'){
    const state=dir=>{
      if(!exists(dir+'/terminal.json'))return exists(dir)?'reserved':null
      const terminal=json(dir+'/terminal.json')
      if(terminal.status==='completed')readSuccessorPhase(policy,binding,terminal.phase??(dir===cpuDir?'cpu':'gpu163'))
      return {terminal:ref(dir+'/terminal.json'),status:terminal.status}
    }
    return {runId:diagnosticId,policy:binding,cpu:state(cpuDir),gpu:state(devDir),trainingGranted:false}
  }
  if(action==='--gpu-qualify'){
    readSuccessorPhase(policy,binding,'cpu')
    const root=policy.service.realRunRoot+'-qualification'
    const other=fs.readdirSync(safe(root)).some(name=>name.startsWith('gpu163-')&&name!=='gpu163-'+binding.sha256)
    assert(!other,'device diagnostic already reserved under a prior policy digest')
  }
  return qualifyOnDevice(policy,binding,[action==='--cpu-prepare'?'cpu':'gpu163'])
}

function qualificationOwner(owned,ticket,workerArgs,pythonSha,expectedExit){
  const proof=owned?.proof, guard=owned?.guard
  assert(owned?.ownerClosed&&owned.cleanupConfirmed&&owned.liveOwnerCleanupConfirmed&&owned.guardReleaseConfirmed)
  assert(proof?.killOnJobClose&&proof.assignedBeforeResume&&proof.activeProcessesAfterCleanup===0)
  assert.equal(proof.exitCode,expectedExit);assert.equal(guard.state,'released_after_confirmed_cleanup')
  assert.match(guard.identity,/^[a-f0-9-]{36}$/)
  const original=json(globalGuard+'/'+guard.identity+'-native/cleanup-observation.json')
  assert.equal(original.bindingBase64,proof.bindingBase64)
  assert.equal(original.rootPid,proof.rootPid);assert.equal(original.activeProcessesAfterCleanup,0)
  const command=JSON.parse(Buffer.from(original.bindingBase64,'base64')).guard
  assert.equal(command.identity,guard.identity);assert.equal(command.runnerPid,ticket.ownerRunnerPid)
  assert.equal(command.executableSha256,pythonSha)
  assert.equal(command.commandSha256,createHash('sha256').update(JSON.stringify(workerArgs)).digest('hex'))
  return proof.rootPid
}

function readSuccessorCpu(dir,binding,policy){
  if(!exists(dir+'/terminal.json'))return null
  const terminal=json(dir+'/terminal.json')
  assert.equal(terminal.runId,successorId);assert(same(terminal.policy,binding))
  const ticketRef=verified(terminal.ticket,dir+'/ticket.json'),ticket=json(ticketRef.path)
  assert.equal(ticket.runId,successorId);assert.equal(ticket.phase,'cpu');assert(same(ticket.policy,binding))
  const args=['-I','-B',path.join(ROOT,paths.worker),'--successor-cpu-qualify']
  if(terminal.status==='failed_closed'){
    const info={status:terminal.status,terminal:ref(dir+'/terminal.json'),ticket:ticketRef,error:terminal.error}
    if(exists(dir+'/numerical-failure.json')){
      qualificationOwner(terminal.ownership,ticket,args,policy.service.interpreter.sha256,1)
      const r=json(dir+'/numerical-failure.json')
      assert.equal(r.sample,policy.cpuQualificationSample)
      assert.equal(r.inputs.length,48)
      assert.deepEqual(r.inputs.map(i=>i.id),json(verified(policy.sourceOperands).path).gateOrder)
      const tensor=verified(r.capture,dir+'/failure-gradients.pt')
      assert(tensor.bytes<=64*MiB)
      Object.assign(info,{numericalFailure:ref(dir+'/numerical-failure.json'),capture:tensor,
        sample:r.sample,firstError:r.original,calls:r.failure.callCounts})
    }
    return info
  }
  assert.equal(terminal.status,'cpu_qualified_single_train_case')
  verified(terminal.ownership,dir+'/ownership.json');verified(terminal.result,dir+'/result.json')
  const pid=qualificationOwner(json(terminal.ownership.path),ticket,args,policy.service.interpreter.sha256,0)
  const result=json(terminal.result.path)
  assert.equal(result.pid,pid);assert.equal(result.runId,successorId);assert(same(result.ticket,ticketRef))
  assert.deepEqual(result.origin,policy.initialState);assert.equal(result.sample,policy.cpuQualificationSample)
  const expected=json(verified(policy.sourceOperands).path).inputs
  assert.equal(result.inputs.length,48);assert.equal(expected.length,48)
  for(const [i,actual] of result.inputs.entries()){
    assert.equal(actual.id,expected[i].id);assert.deepEqual(actual.facts,expected[i].input)
    assert.deepEqual(actual.image,expected[i].image)
  }
  assert.equal(result.optimizerUpdates,0);assert(result.probe.passed&&!result.probe.optimizerCreated)
  assert.deepEqual(result.probe.callCounts,{generatorForwards:1,generatorForwardCompleted:1,generatorAutograd:5,discriminatorAutograd:1})
  assert.equal(result.probe.fiveGradientFacts.trainingObjective,successorId)
  assert.equal(result.probe.fiveGradientFacts.objectSupportStructureWeight,1)
  return {status:terminal.status,terminal:ref(dir+'/terminal.json'),proof:terminal.result}
}

async function successorQualification(action){
  const policy=json(successorPolicy),binding=ref(successorPolicy)
  assert.equal(policy.runId,successorId);assert.deepEqual(policy.geometry,[256,192])
  assert.equal(policy.schemaVersion,'ai-painter-native-stage0-formal-training-v2')
  assert.equal(policy.model,'terrain_ecology_native_recomputed_stage_v1')
  assert.equal(policy.automaticRetries,0);assert.equal(policy.privateCheckpointsInherited,false)
  verified(policy.frozenCorrection)
  const frozen=json(policy.frozenCorrection.path)
  assert.equal(frozen.runId,successorId);assert.deepEqual(frozen.budget,policy.budget)
  assert.deepEqual(frozen.data,[policy.sourceRelease,policy.trainMembership,policy.validationMembership])
  assert.deepEqual(frozen.roles,policy.dataRoles);assert.deepEqual(frozen.initialization.initialState,policy.initialState)
  assert.equal(frozen.singleChange.objectSupportStructureWeight,policy.objective.objectSupportStructureWeight)
  assert.equal(policy.seed,20260929);assert.equal(policy.origin,'fresh_stage0_no_parent')
  assert.deepEqual(policy.objective,{baseWeight:0.1,objectSupportStructureWeight:1,allOtherTermsUnchanged:true})
  assert.deepEqual(policy.service.resourceLimits,nativeStage0ServiceLimits)
  const formalRoot='.runtime/ai-painter/native-stage0-formal-training/'+successorId
  assert.equal(policy.service.realRunRoot,formalRoot)
  const dir=formalRoot+'-qualification/cpu-'+binding.sha256,terminalPath=dir+'/terminal.json'
  const base=formalRoot+'-qualification'
  if(exists(base)){
    const attempts=fs.readdirSync(safe(base)).filter(k=>/^cpu-[a-f0-9]{64}$/.test(k))
    assert(attempts.every(k=>k==='cpu-'+binding.sha256),'candidate CPU attempt already bound to another policy; original evidence retained')
  }
  const cpu=readSuccessorCpu(dir,binding,policy)
  if(action==='--status')return {runId:successorId,policy:binding,cpu,reserved:exists(dir),formalTrainingStarted:exists(formalRoot+'/opening.json')}
  if(action==='--resource-preflight')return gpu(null,true)
  if(cpu?.status==='failed_closed')throw Error('successor CPU qualification failed closed: '+(cpu.firstError??cpu.error))
  for(const file of [policy.sourceOperands,policy.sourceRelease,policy.trainMembership,policy.validationMembership,...policy.programs])verified(file)
  const interpreter=policy.service.interpreter
  assert.equal(interpreter.path.toLowerCase(),'d:\\devcaches\\codex-runtimes\\codex-primary-runtime\\dependencies\\python\\python.exe')
  assert.equal(createHash('sha256').update(fs.readFileSync(interpreter.path)).digest('hex'),interpreter.sha256)
  if(action==='--gpu-qualify'){
    assert.equal(cpu?.status,'cpu_qualified_single_train_case','same-package CPU acceptance required')
    return qualifyOnDevice(policy,binding)
  }
  if(action==='--verify-training'||action==='--preflight')return verifyCompletedSuccessor(policy,binding)
  if(action==='--cpu-preflight'){
    return {runId:successorId,policy:binding,cpu:exists(terminalPath)?json(terminalPath):null,
      reserved:exists(dir),formalTrainingStarted:exists(formalRoot+'/opening.json'),optimizerUpdatesThisCall:0}
  }
  assert.equal(action,'--cpu-qualify','successor training requires a verified same-package GPU qualification and restart')
  if(exists(terminalPath)){const t=json(terminalPath);assert(same(t.policy,binding));return t}
  assert(!exists(dir),'CPU qualification reserved; inspect its original receipt')
  assert(!exists(globalGuard+'/active.json'),'native Job is busy')
  const disk=fs.statfsSync(ROOT);assert(os.freemem()>=13*GiB&&disk.bavail*disk.bsize>=2*GiB,'host or disk below entry floor')
  mkdir(path.posix.dirname(dir));fs.mkdirSync(safe(dir))
  const deadline=Date.now()+300000
  const ticket=save(dir+'/ticket.json',{runId:successorId,phase:'cpu',ownerRunnerPid:process.pid,policy:binding,
    deadlineUtc:new Date(deadline).toISOString(),issuedAtUtc:iso()})
  const env={...process.env,CUDA_VISIBLE_DEVICES:'',PYTHONDONTWRITEBYTECODE:'1',OMP_NUM_THREADS:'2',MKL_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'2'}
  try{
    const r=await runOwnedWorker(interpreter.path,['-I','-B',path.join(ROOT,paths.worker),'--successor-cpu-qualify'],{
      cwd:ROOT,timeout:deadline-Date.now(),maxBuffer:8*MiB,env,abortReason:()=>os.freemem()<10*GiB?'host below running floor':null})
    const ownership=save(dir+'/ownership.json',r.ownedReceipt), proof=r.ownedReceipt.proof
    const data=json(dir+'/result.json')
    assert(r.ownedReceipt.cleanupConfirmed&&r.ownedReceipt.guardReleaseConfirmed&&proof.activeProcessesAfterCleanup===0&&proof.exitCode===0)
    assert.equal(data.pid,proof.rootPid);assert(same(data.ticket,ticket));assert.equal(data.runId,successorId)
    assert.equal(data.inputs.length,48);assert.deepEqual(data.probe.callCounts,{generatorForwards:1,generatorForwardCompleted:1,generatorAutograd:5,discriminatorAutograd:1})
    assert.equal(data.probe.fiveGradientFacts.trainingObjective,successorId);assert.equal(data.optimizerUpdates,0)
    save(terminalPath,{runId:successorId,policy:binding,ticket,ownership,result:ref(dir+'/result.json'),status:'cpu_qualified_single_train_case',trainingGranted:false})
  }catch(e){
    save(terminalPath,{runId:successorId,policy:binding,ticket,status:'failed_closed',error:e.message,stderr:e.stderr??null,ownership:e.ownedReceipt??null,trainingGranted:false})
    throw e
  }
  return json(terminalPath)
}
function verifySamplingSuccessor(policy){
  const evidence=policy.workerTelemetry
  assert.equal(evidence.mode,'owned_phase_driver_stream')
  const old=verified(evidence.policy,correctedPolicy)
  assert.equal(old.sha256,'aae63fc1f8196bf0b804633a733e7213236239b486be9601fa1f86c0b1e29a50')
  const previous=json(old.path),root=previous.service.realRunRoot
  for(const key of Object.keys(previous)){
    if(!['service','programs','runId','schemaVersion'].includes(key))assert.deepEqual(policy[key],previous[key])
  }
  const event=json(verified(evidence.event,root+'/events/terminal.json').path)
  assert.equal(evidence.event.sha256,'b303410ac9464f511894261270bf35113c4b120fe966d3cc5a7f527a0458a38b')
  const terminal=json(verified(event.source,root+'/terminal.json').path)
  assert(event.runId===previous.runId&&event.eventId==='terminal'&&event.status==='failed_closed')
  assert(terminal.status===event.status&&terminal.runId===event.runId&&!terminal.stageAdvanceAllowed&&!terminal.worldEntryAllowed)
  const n=terminal.unconfirmedSegment,folder=root+'/segments/'+two(n)
  assert(n===terminal.sealedSegments+1&&terminal.sealedPairs===terminal.sealedSegments*previous.budget.pairsPerSegment)
  const ticket=json(verified(evidence.ticket,folder+'/ticket.json').path)
  const worker=json(verified(evidence.worker,folder+'/worker-failure.json').path)
  const pair=json(verified(evidence.failure,folder+'/pair-failure.json').path)
  const owner=json(verified(evidence.ownership,folder+'/ownership.json').path).receipt
  assert(ticket.policySha256===old.sha256&&ticket.runId===previous.runId&&ticket.segment===n&&ticket.startPair===terminal.sealedPairs)
  assert(owner.cleanupConfirmed&&owner.guardReleaseConfirmed&&owner.proof.activeProcessesAfterCleanup===0)
  assert(worker.pid===owner.proof.rootPid&&worker.segment===n&&worker.errorType==='TimeoutExpired')
  assert.equal(worker.detail,"Command '['nvidia-smi', '--query-gpu=uuid,memory.total,memory.used,memory.free,temperature.gpu', '--format=csv,noheader,nounits']' timed out after 4 seconds")
  assert(pair.errorType===worker.errorType&&pair.firstError===worker.detail&&pair.officialSegmentCommitted===false)
}
function verifyCoreEvidence(facts,total){
  assert.equal(facts.trainingObjective,'stage4_two_rock_background_auxiliary_training_candidate_v1')
  assert(!Object.hasOwn(facts,'objectSupportStructureWeight'))
  assert.equal(facts.autogradGradCalls,5)
  const s=facts.scalarValues
  assert.deepEqual(Object.keys(s).sort(),['actualTotal','backgroundAuxiliary','objectCoreRgb','objectSupportStructure',
    'structuredObjective','structuredOriginal','wholeFrameFidelity'])
  assert(Object.values(s).every(Number.isFinite))
  assert.equal(s.structuredObjective,Math.fround(s.structuredOriginal+s.backgroundAuxiliary))
  const fidelity=Math.fround(s.structuredObjective+s.wholeFrameFidelity)
  assert.equal(s.actualTotal,Math.fround(Math.fround(fidelity+s.objectCoreRgb)+s.objectSupportStructure))
  assert.equal(s.actualTotal,total)
}
function verifyCoreBalanceSuccessor(policy){
  assert.equal(policy.frozenCorrection.sha256,'faf2cc97fb081c591158e1622d757fa1ab141ed3db7b289a0dfd1deef0288958')
  const scope=json(verified(policy.frozenCorrection).path)
  assert.equal(scope.runId,coreTrainingId)
  const prior=json(verified(scope.priorPolicy,ownedSamplingPolicy).path),root=prior.service.realRunRoot
  verifySamplingSuccessor(prior)
  const terminal=json(verified(scope.previousTerminal,root+'/terminal.json').path)
  const review=json(verified(scope.previousReview,root+'/review/epoch-24.json').path)
  assert.equal(terminal.runId,prior.runId);assert.equal(terminal.status,'training_completed_fixed_review_failed')
  assert.equal(terminal.sealedPairs,prior.budget.maxG);assert.equal(terminal.sealedSegments,prior.budget.segments)
  assert.deepEqual(terminal.reason.review,scope.previousReview)
  assert(review.runId===prior.runId&&review.epoch===24&&review.status==='stage0_quality_rejected'&&review.qualityPassed===false)
  assert(terminal.stageAdvanceAllowed===false&&terminal.worldEntryAllowed===false)
  for(const item of [scope.alignment,scope.sourceMeasurement,scope.protocol,scope.trainMeasure])verified(item)
  assert.deepEqual(prior.objective,scope.before);assert.deepEqual(policy.objective,scope.after)
  assert.deepEqual(policy.service.resourceLimits,scope.resources)
  for(const key of Object.keys(prior)){
    if(!['service','runId','schemaVersion','programs','comparisonScope','objective','frozenCorrection'].includes(key))
      assert.deepEqual(policy[key],prior[key],'changed original source: '+key)
  }
  assert.deepEqual(prior.programs.filter((row,i)=>!same(row,policy.programs[i])),scope.previousSource)
}
function verifyTrainSourceSuccessor(policy){
  const guide=policy.runId===guideSourceId
  assert.equal(policy.frozenCorrection.sha256,guide
    ?'c485aa647d8b4ace737202869b2dcd0faa5ddfc39e95f71ae1ee702e84267c0b'
    :'a97ec7d053cd6f1b200bd5a6c89f1e79b6ce0e33f8dccdfbaed604f90e88c209')
  const scope=json(verified(policy.frozenCorrection).path)
  assert.equal(scope.runId,guide?guideSourceId:sourceTrainingId)
  const prior=json(verified(scope.priorPolicy,guide?clockSourcePolicy:coreTrainingPolicy).path),root=prior.service.realRunRoot
  if(guide){
    verifyClockSourceSuccessor(prior)
    verified(scope.inputScript)
    assert.equal(scope.intervalMs,250)
    assert.equal(scope.hardExpiryMs,4000)
  }else verifyCoreBalanceSuccessor(prior)
  const terminal=json(verified(scope.previousTerminal,root+'/terminal.json').path)
  assert(terminal.status==='training_completed_fixed_review_failed'&&terminal.runId===prior.runId)
  assert(terminal.sealedPairs===prior.budget.maxG&&terminal.sealedSegments===prior.budget.segments)
  assert(terminal.stageAdvanceAllowed===false&&terminal.worldEntryAllowed===false)
  assert.deepEqual(terminal.reason.review,scope.previousReview)
  const review=json(verified(scope.previousReview,root+'/review/epoch-24.json').path)
  assert(review.runId===prior.runId&&review.epoch===24&&review.status==='stage0_quality_rejected'&&review.qualityPassed===false)
  for(const binding of [scope.alignment,scope.protocol,scope.inputCheck,...scope.sourceEvidence])verified(binding)
  for(const key of Object.keys(prior)){
    if(!['service','schemaVersion','runId','programs','comparisonScope','frozenCorrection','sourceRelease',
      'sourceOperands','trainMembership','validationMembership'].includes(key))
      assert.deepEqual(policy[key],prior[key],'changed inherited rule: '+key)
  }
  assert.deepEqual(policy.service.resourceLimits,prior.service.resourceLimits)
  assert.deepEqual(prior.programs.filter((row,i)=>!same(row,policy.programs[i])),scope.previousSource)
  assert.deepEqual(policy.sourceOperands,scope.operands)
  assert.deepEqual(policy.sourceRelease,scope.release)
  const before=json(verified(prior.sourceOperands).path),after=json(verified(policy.sourceOperands).path)
  const inputs=json(verified(scope.inputCheck).path)
  assert.deepEqual(inputs.release,policy.sourceRelease)
  if(guide){
    assert.deepEqual(inputs.approvedParent,prior.sourceRelease)
    assert.deepEqual(inputs.changes,Object.fromEntries(scope.replacements))
    assert.equal(inputs.operands.sha256,policy.sourceOperands.sha256)
    assert.equal(inputs.matchingNonRGBInputs,prior.budget.trainPerEpoch*4)
    assert.equal(inputs.members,prior.budget.trainPerEpoch)
  }
  const names=new Map(scope.replacements)
  assert.equal(names.size,2)
  const swap=id=>names.get(id)??id
  assert.deepEqual(after.gateOrder,before.gateOrder.map(swap))
  assert.deepEqual(after.historicalTrainOrder,before.historicalTrainOrder.map(swap))
  assert.deepEqual(after.originalInspection,prior.sourceOperands)
  assert.deepEqual(after.trainMembership,policy.trainMembership)
  assert.deepEqual(after.validationMembership,policy.validationMembership)
  assert.equal(before.inputs.length,48)
  const rows=json(verified(json(verified(policy.sourceRelease).path).sourceIndex).path).samples.filter(row=>row.split==='train')
  assert.deepEqual(rows.map(r=>r.sampleId),after.historicalTrainOrder)
  for(const [i,old] of before.inputs.entries()){
    const next=after.inputs[i]
    if(!names.has(old.id)){assert.deepEqual(next,old);continue}
    const row=rows.find(r=>r.sampleId===swap(old.id))
    assert.equal(row.parentSampleId,old.id)
    assert.deepEqual(row.conditionPack,old.pack)
    assert.notEqual(row.image.sha256,old.image.sha256)
    assert.notEqual(next.input.image,old.input.image)
    assert.deepEqual(next,{...old,id:row.sampleId,image:row.image,input:{...old.input,image:next.input.image}})
  }
}
function verifyClockSourceSuccessor(policy){
  assert.equal(policy.frozenCorrection.sha256,'080b215dc93dbfe8af8059112c82a07509056fd73641df160314818942c33ff1')
  const scope=json(verified(policy.frozenCorrection).path)
  assert.equal(scope.runId,clockSourceId)
  assert.equal(scope.intervalMs,250)
  assert.equal(scope.hardExpiryMs,4000)
  verified(scope.alignment)
  const prior=json(verified(scope.priorPolicy,sourceTrainingPolicy).path),root=prior.service.realRunRoot
  verifyTrainSourceSuccessor(prior)
  const evidence=json(verified(scope.previous).path)
  assert.equal(evidence.runId,prior.runId)
  assert.deepEqual(scope.priorPolicy,evidence.policy)
  const terminal=json(verified(evidence.terminal,root+'/terminal.json').path)
  assert(terminal.runId===prior.runId&&terminal.status==='failed_closed'&&!terminal.stageAdvanceAllowed&&!terminal.worldEntryAllowed)
  const n=terminal.unconfirmedSegment,folder=root+'/segments/'+two(n)
  assert(n===terminal.sealedSegments+1&&terminal.sealedPairs===terminal.sealedSegments*prior.budget.pairsPerSegment)
  const ticket=json(verified(evidence.ticket,folder+'/ticket.json').path)
  assert(ticket.policySha256===scope.priorPolicy.sha256&&ticket.runId===prior.runId&&ticket.segment===n&&ticket.startPair===terminal.sealedPairs)
  const owner=json(verified(evidence.ownership,folder+'/ownership.json').path).receipt
  assert(owner.cleanupConfirmed&&owner.guardReleaseConfirmed&&owner.proof.activeProcessesAfterCleanup===0)
  assert.equal(owner.firstStop.reason,terminal.reason)
  assert(terminal.reason.startsWith('AssertionError [ERR_ASSERTION]: invalid GPU acquisition time {'))
  const stop=JSON.parse(terminal.reason.slice(terminal.reason.indexOf('{')))
  const lines=fs.readFileSync(safe(verified(evidence.card,folder+'/card.csv').path),'ascii').trim().split(/\r?\n/)
  const at=line=>Date.parse(line.split(',')[0].replaceAll('/','-').replace(' ','T'))
  assert.equal(at(lines.at(-1)),stop.at);assert.equal(at(lines.at(-2)),stop.previous)
  assert(stop.at-stop.previous>=4000&&stop.at>stop.firstObserved)
  const event=json(verified(evidence.event).path)
  assert(event.Provider==='Microsoft-Windows-Kernel-General'&&event.Event===1)
  assert(stop.previous<Date.parse(event.OldTime)&&Date.parse(event.NewTime)<stop.at&&Number(event.TimeDeltaInMs)>0)
  const active=json(verified(evidence.active,folder+'/active-pair.json').path)
  const heart=json(verified(evidence.heartbeat,folder+'/heartbeat.json').path)
  const rows=fs.readFileSync(safe(verified(evidence.unsealed,folder+'/pairs.jsonl').path),'utf8').trim().split(/\r?\n/)
  assert(heart.runId===prior.runId&&heart.completedInMemory.G===ticket.startPair+rows.length)
  assert.deepEqual(JSON.parse(rows.at(-1)).counts,active.startCounts)
  for(const key of Object.keys(prior)){
    if(!['service','schemaVersion','runId','programs','comparisonScope','frozenCorrection'].includes(key))
      assert.deepEqual(policy[key],prior[key],'changed clock successor rule: '+key)
  }
  assert.deepEqual(policy.service.resourceLimits,prior.service.resourceLimits)
  assert.deepEqual(prior.programs.filter((row,i)=>!same(row,policy.programs[i])),scope.previousSource)
}
async function deviceTrainingCommand(candidate,action,...args){
  const corrected=candidate===correctedTrainingId||candidate===ownedSamplingId||usesCoreObjective(candidate)
  const output=corrected||candidate===outputTrainingId
  const precision=output||candidate===precisionTrainingId
  const streaming=candidate===streamTrainingId
  const ownedFile=candidate===fileTrainingId
  const clockCorrected=candidate===clockTrainingId
  const policyPath=deviceTrainingPolicies.get(candidate)
  const policy=json(policyPath),binding=ref(policyPath)
  assert.equal(policy.schemaVersion,path.posix.basename(policyPath,'.json'))
  assert.equal(policy.runId,candidate)
  assert.equal(policy.service.runId,candidate)
  assert.equal(policy.service.realRunRoot,'.runtime/ai-painter/native-stage0-formal-training/'+candidate)
  if(candidate===ownedSamplingId)verifySamplingSuccessor(policy)
  if(candidate===coreTrainingId)verifyCoreBalanceSuccessor(policy)
  if(candidate===sourceTrainingId||candidate===guideSourceId)verifyTrainSourceSuccessor(policy)
  if(candidate===clockSourceId)verifyClockSourceSuccessor(policy)
  if(streaming||ownedFile||clockCorrected){
    const old=ref(clockCorrected?fileTrainingPolicy:ownedFile?streamTrainingPolicy:deviceTrainingPolicy)
    const predecessor=json(old.path)
    const phase=clockCorrected?'gpu-last24':'gpu-first24'
    const file=qualificationFolder(predecessor,old,phase)+'/terminal.json'
    const terminal=json(verified(policy.previousTelemetryFailure,file).path)
    assert.equal(terminal.runId,predecessor.runId);assert.equal(terminal.status,'failed_closed')
    assert(same(terminal.policy,old)&&terminal.ownership?.cleanupConfirmed&&terminal.ownership?.guardReleaseConfirmed)
    const reason=terminal.ownership.firstStop?.reason
    if(clockCorrected){
      assert(reason.includes('invalid GPU acquisition time'))
      const edge=JSON.parse(reason.slice(reason.indexOf('{"received"')))
      assert.equal(edge.at-edge.received,1)
    }else assert.equal(reason,ownedFile?'GPU acquisition time is stale or discontinuous':'spawnSync nvidia-smi ETIMEDOUT')
  }
  if(precision){
    const prior=ref(clockTrainingPolicy),priorPolicy=json(prior.path)
    const folder=qualificationFolder(priorPolicy,prior,'gpu-last24')
    const terminal=json(verified(policy.precisionEvidence.failureTerminal,folder+'/terminal.json').path)
    assert.equal(terminal.status,'failed_closed');assert(same(terminal.policy,prior)&&terminal.ownership.cleanupConfirmed&&terminal.ownership.guardReleaseConfirmed)
    const failure=json(verified(policy.precisionEvidence.failure,folder+'/numerical-failure.json').path)
    assert.equal(failure.reason,'actual four-term total gradient identity differs at parameter 40')
    const proof=json(verified(policy.precisionEvidence.sameSample).path)
    assert(proof.id===failure.id&&proof.profile===precisionRule&&proof.calls===5&&proof.proof.passed&&proof.optimizerUpdates===0)
    assert.deepEqual(policy.telemetry,priorPolicy.telemetry)
    if(output){
      const reference=policy.outputPrecisionEvidence
      const parentRoot=json(verified(reference.parentPolicy,precisionTrainingPolicy).path).service.realRunRoot
      const terminal=json(verified(reference.failureTerminal,parentRoot+'/terminal.json').path)
      assert.equal(terminal.runId,precisionTrainingId)
      assert.equal(terminal.status,'failed_closed')
      const failure=json(verified(reference.failure,parentRoot+'/segments/'+two(terminal.unconfirmedSegment)+'/pair-failure.json').path)
      assert.equal(failure.firstError,'actual four-term total gradient identity differs at parameter 90')
      const replay=json(verified(reference.restoredSample).path)
      const initial=json(verified(reference.initialSample).path)
      assert(same(replay.prePairState,failure.prePairState)&&replay.sample===failure.position.sampleId)
      assert(replay.unchangedGenerator&&replay.reachedGeneratorOptimizerPreHook&&replay.privateD===1&&replay.privateG===0)
      assert(replay.p40Calls===5&&replay.p90Calls===5&&initial.p90Calls===5&&initial.calls===5&&initial.proof.passed&&initial.proof.optimizerUpdates===0)
      assert.equal(initial.id,proof.id)
      assert.deepEqual(policy.trainingNumerics,{profile:outputRule,parameters:[40,90],callsPerParameter:5})
    }else assert.deepEqual(policy.trainingNumerics,{profile:precisionRule,parameterIndex:40,weight:'core.core.terrain.decode_2.layers.0.weight',callsPerPair:5})
  }
  const previous=json(verified(policy.correctionContract,successorPolicy).path)
  for(const key of ['stage','model','geometry','seed','origin','initialState','objective','budget','dataRoles','automaticRetries',
      'privateCheckpointsInherited','stageAdvanceRequiresIndependentReview','finalReadback','review','frozenCorrection',
      ...(corrected?[]:['sourceRelease','sourceOperands','trainMembership','validationMembership','cpuQualificationSample'])])
    if(!usesCoreObjective(candidate)||!['objective','frozenCorrection'].includes(key))
      assert.deepEqual(policy[key],previous[key],'changed correction contract: '+key)
  verified(policy.frozenCorrection)
  assert.deepEqual(policy.service.interpreter,previous.service.interpreter)
  assert.deepEqual(policy.service.resourceLimits,nativeStage0ServiceLimits)
  const diagnostic=await deviceDiagnostic('--status')
  assert.equal(diagnostic.gpu?.status,'completed')
  assert.deepEqual(policy.deviceDiagnostic,diagnostic.gpu.terminal)
  const sourcePackage=json(diagnosticPolicy)
  const admittedAdapters=new Set([paths.host,paths.worker,paths.reviewer,'ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_device.py'])
  if(usesCoreObjective(candidate))admittedAdapters.add('ml/ai-painter/src/ai_painter/complete_world/native_stage0_training.py')
  if(corrected){
    if(!usesUpdatedSources(candidate)){
      assert.equal(policy.sourceRelease.path,'data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-94c693fad350b3c89e3e7ab159631b7f72f2cc1deafcfc61dfd9608b5b3acd8d/manifest.json')
      assert.equal(policy.sourceRelease.sha256,'db31cac1ac7a88b916ce32fa68ffb0036ea61fd17d8524d4f67bba34ac0ae0a0')
    }
    const release=json(verified(policy.sourceRelease).path)
    assert.deepEqual(policy.trainMembership,release.splits.train)
    assert.deepEqual(policy.validationMembership,release.splits.validation)
    assert.equal(policy.cpuQualificationSample,'mvp64-slot163-guide-20261208')
    if(!usesUpdatedSources(candidate))assert.equal(policy.sourceOperands.sha256,'afc33d5173ecb5b6317df6e0673618959c007703f0ac37bb668f7d058087fd73')
    const operands=json(verified(policy.sourceOperands).path)
    assert.deepEqual(operands.manifest,policy.sourceRelease)
    assert.deepEqual(operands.historicalTrainOrder,json(verified(policy.trainMembership).path).sampleIds)
    assert.deepEqual(operands.inputs.map(r=>r.id),operands.gateOrder)
    assert.deepEqual(operands.state,policy.initialState)
    assert.equal(operands.parentCheckpoint,null)
    if(action==='--cpu-prepare'){
      const {verifyPublishedCorrectionParent}=await import('./ai-painter-corrected-parent-replay.mjs')
      await verifyPublishedCorrectionParent({root:ROOT,binding:policy.sourceRelease})
    }
    for(const file of ['ml/ai-painter/scripts/prepare_native_stage0_gate.py','ml/ai-painter/scripts/prepare_native_stage0_training.py',
      'ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_contract.py'])admittedAdapters.add(file)
  }
  if(streaming)admittedAdapters.add('scripts/lib/ai-painter-owned-worker-v1.mjs')
  const inherited=new Map(sourcePackage.programs.map(r=>[r.path,r]))
  assert.equal(inherited.size,sourcePackage.programs.length)
  const expectedPaths=sourcePackage.programs.map(r=>r.path)
  if(precision){
    expectedPaths.push(precisionModule)
    const implementation=policy.programs.find(item=>item.path===precisionModule)
    assert.equal(implementation?.sha256,policy.precisionEvidence.implementationSha256)
    admittedAdapters.add(precisionModule)
    if(output){
      expectedPaths.push(outputModule)
      const actual=policy.programs.find(row=>row.path===outputModule)
      assert.equal(actual?.sha256,verified(policy.outputPrecisionEvidence.observedImplementation).sha256)
      admittedAdapters.add(outputModule)
    }
  }
  assert.deepEqual(policy.programs.map(r=>r.path),expectedPaths,'numerical program coverage changed')
  for(const entry of policy.programs)if(!admittedAdapters.has(entry.path))assert(same(entry,inherited.get(entry.path)),'mathematical source changed: '+entry.path)
  const root=policy.service.realRunRoot+'-qualification'
  const phases=['cpu',...qualificationPhases]
  if(action==='--status'){
    assert.equal(args.length,0)
    const qualifications=Object.fromEntries(phases.map(phase=>{
      const dir=qualificationFolder(policy,binding,phase)
      if(!exists(dir+'/terminal.json'))return [phase,exists(dir)?'reserved':null]
      const terminal=json(dir+'/terminal.json')
      assert.equal(terminal.runId,policy.runId);assert(same(terminal.policy,binding))
      if(terminal.status==='completed')readSuccessorPhase(policy,binding,phase)
      return [phase,terminal.status]
    }))
    return {...await formalService(candidate)('--status'),qualifications}
  }
  if(action==='--stop')return formalService(candidate)(action,...args)
  if(!clockCorrected){
    for(const phase of qualificationPhases){
      const terminal=qualificationFolder(policy,binding,phase)+'/terminal.json'
      if(exists(terminal))assert.equal(json(terminal).status,'completed','this qualification failed closed')
    }
  }
  for(const b of [...policy.programs,policy.sourceOperands,policy.sourceRelease,policy.trainMembership,policy.validationMembership])verified(b)
  assert.equal(createHash('sha256').update(fs.readFileSync(policy.service.interpreter.path)).digest('hex'),policy.service.interpreter.sha256)
  if(exists(root))for(const item of fs.readdirSync(safe(root))){
    const m=/^(?:cpu|gpu-first24|gpu-last24|pair|restore)-([a-f0-9]{64})$/.exec(item)
    if(m)assert.equal(m[1],binding.sha256,'existing qualification belongs to another immutable package')
  }
  if(action==='--cpu-prepare'||action==='--gpu-qualify'){
    assert.equal(args.length,0)
    if(action==='--cpu-prepare')return qualifyOnDevice(policy,binding,['cpu'])
    readSuccessorPhase(policy,binding,'cpu')
    return qualifyOnDevice(policy,binding)
  }
  if(action==='--resource-preflight'){assert.equal(args.length,0);return gpu(null,true)}
  assert(['--start','--serve','--resume','--preflight'].includes(action),'unregistered training action')
  return formalService(candidate)(action,...args)
}
export async function nativeStage0ServiceCommand(action='--status',...args){
  if(action==='--candidate'){
    if(args[0]===outputTrainingId&&continuationRoutes.has(args[1])){
      const [, ,command,...rest]=args
      assert(['--start','--status','--stop','--serve','--preflight'].includes(command),'only one bounded continuation')
      return formalService(outputTrainingId,args[1])(command,...rest)
    }
    if(deviceTrainingPolicies.has(args[0]))return deviceTrainingCommand(...args)
    if(args[0]===diagnosticId){assert.equal(args.length,2);return deviceDiagnostic(args[1])}
    assert.equal(args[0],successorId,'unregistered native Stage0 successor')
    const [,verb,...extra]=args
    if(['--start','--resume','--serve','--stop'].includes(verb)){
      if(verb!=='--stop')await successorQualification('--verify-training')
      return formalService(successorId)(verb,...extra)
    }
    assert.equal(extra.length,0);return successorQualification(verb)
  }
  return formalService(false)(action,...args)
}
