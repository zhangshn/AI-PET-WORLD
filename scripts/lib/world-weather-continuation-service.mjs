import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {setTimeout as wait} from 'node:timers/promises'
import {bind, bound, digest, featureSha, idOf, invariant, json, runtime, safe, sha} from './world-initialized-evolution.mjs'
import {inspectWorldWeatherHandoff} from './world-weather-handoff.mjs'
import {verifyContinuationWeatherCpu} from './world-weather-regression.mjs'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {validateNativeJobReceipt} from './ai-painter-owned-worker-native-v1.mjs'
import {launchProjectCommandBackground, validateProjectCommandBackgroundReceipt} from './ai-painter-autonomous-background-launcher-v1.mjs'

const version = 'sakaerat-weather-300-continuation-v6'
const entry = 'scripts/lib/world-weather-continuation-service.mjs'
const worker = 'ml/ai-painter/scripts/world_weather_continuation_worker.py'
const cpuPath = 'data/ai-painter/system-governance/sakaerat-weather-continuation-cpu-v6.json'
const cpuSha = 'b523206a940445f682ec2eca7631287d7ceb1dcc80e93fd103e25eced9f3e107'
const cpu = JSON.parse(bound({path:cpuPath, sha256:cpuSha}))
const here = path.posix.dirname(cpu.committedResult.path) + '/service-smoke'
const life = '.runtime/ai-painter/capability-lifecycle/' + version
const args = process.argv.slice(2)
const mode = args[0]
const server = mode === '--qualify-serve'
assert(server ? args.length === 2 && ['1','2'].includes(args[1]) :
  args.length === 1 && ['--qualify-launch','--qualify-status'].includes(mode), 'fixed qualification command required')
const put = (name, value) => {
  const p = here + '/' + name
  fs.writeFileSync(safe(p), JSON.stringify(value, null, 2) + '\n', {flag:'wx', flush:true})
  return bind(p)
}
const clean = record => {
  const next = structuredClone(record)
  for (const key of ['worldFactsPayloadSha256','statePayloadSha256','recordContentSha256']) delete next[key]
  return next
}
const asRef = ref => ({id:ref.path, sha256:ref.sha256, version:version+'-private'})
const cfgPath = here + '/contract.json'
const contract = bind(cfgPath), cfg = JSON.parse(bound(contract))
const policy = json(here+'/policy.json'), policyRef = asRef(bind(here+'/policy.json'))
const stage = json(life+'/state.json')
assert.equal(stage.capabilityVersion, version)
assert(['cpu_contract_verified','controlled_smoke_completed','formal_stage_validation_completed','independent_regression_completed',
  'machine_release_adjudicated','released'].includes(stage.state), 'candidate CPU stage required')
assert.equal(bind(life+'/evidence/002-cpu_contract_verified.json').sha256,'acff44e1666960edb80ad4e73e07119ec2ea9693bdc58e530cc489fb72f8cd78')
assert.deepEqual(cfg.cpu, bind(cpuPath))
assert.deepEqual([cfg.scope,cfg.version,cfg.window,cfg.maxNewForwards,cfg.batchSize,cfg.maxNewBatches,cfg.concurrency,
  cfg.automaticRetries,cfg.productionWrites,cfg.jobWallMs,cfg.totalWallMs,cfg.minimumFreeBytes],
  ['qualification',version,[31,37],7,2,4,1,0,0,60000,900000,2*2**30])
assert.deepEqual(cfg.driver, bind(entry))
assert.deepEqual(cfg.worker, bind(worker))
const preflight = await verifyContinuationWeatherCpu()
assert.deepEqual([preflight.capabilityVersion,preflight.verifiedForwards,preflight.productionAdmitted],[version,7,false])
const formal = await inspectWorldWeatherHandoff(), id = formal.identity, source = formal.evidence.store, prior = formal.evidence.ledger
assert.deepEqual([formal.current.tick,formal.predecessor.remainingModelStarts,formal.successor.eligible],[30,0,false])
assert.deepEqual([cfg.anchor,cfg.registry,cfg.prior,cfg.lifetime,cfg.identity],[source,formal.evidence.registry,prior,formal.predecessor.lifetime,id])
assert.deepEqual(cfg.model,cpu.model)
const qualifiedPrograms = [
  'scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs',
  'scripts/lib/ai-painter-owned-worker-v1.mjs',
  'scripts/lib/ai-painter-owned-worker-native-v1.mjs',
  'scripts/windows/ai-painter-owned-worker-owner.cs',
  'src/world/runtime/world-evolution-clock.ts',
  'src/world/runtime/world-runtime-production-store.ts',
  'src/world/runtime/world-evolution-transaction.ts',
  'src/world/runtime/world-environment-validator.ts',
  'scripts/lib/world-weather-handoff.mjs'
]
assert.deepEqual(cfg.bindings,qualifiedPrograms.map(bind))
const infer = JSON.parse(bound(cpu.model))
assert.equal(sha(fs.readFileSync(infer.interpreter.path)),infer.interpreter.sha256)
const api = await runtime()
assert.equal(api.policy.validateWorldEvolutionPolicy(policy,id).productionAdmitted,false)
const oldResult = JSON.parse(bound(cpu.committedResult))
const expectedPolicy = JSON.parse(bound(oldResult.policy))
delete expectedPolicy.contentSha256
expectedPolicy.resourceContractRef = expectedPolicy.executionPolicyRef = asRef(contract)
expectedPolicy.registrationEvidenceRefs = [asRef(contract)]
expectedPolicy.contentSha256 = api.policy.computeWorldEvolutionPolicySha(expectedPolicy)
assert.deepEqual(policy,expectedPolicy)
assert.deepEqual(policy.resourceContractRef, asRef(contract))
assert.deepEqual(policy.timePolicy, json('data/ai-painter/system-governance/sakaerat-scheduled-weather-runtime-v5.json').clock)
const file = here+'/store/'+id.ownerId+'/'+id.worldId+'.json'
const scope = {ownerId:id.ownerId,worldId:id.worldId,expectedPlayerId:id.playerId}
const store = api.store.createProductionWorldRuntimeStore(safe(here+'/store'))
const loadHead = () => store.readNatural(scope)
const db = new DatabaseSync(safe(here+'/accounting.sqlite'), {readOnly:!server})
db.exec('PRAGMA busy_timeout=2000')
function transaction(fn) {
  db.exec('BEGIN IMMEDIATE')
  try { const value = fn(); db.exec('COMMIT'); return value }
  catch (error) { db.exec('ROLLBACK'); throw error }
}
function originalBudget() {
  const counts = ['slots','batches'].map(table => db.prepare('SELECT count(*) AS n FROM '+table).get().n)
  const original = db.prepare('SELECT scope,tick,file_sha FROM service WHERE id=1').get()
  assert.deepEqual([...counts,original.scope,original.tick,original.file_sha],[27,14,cfg.lifetime,30,source.sha256])
}
const rows = () => db.prepare('SELECT * FROM tail ORDER BY day').all()
function checkNext(day,head) {
  assert(Number.isInteger(day) && day>=31 && day<=37, 'outside continuation window')
  const debits = rows()
  assert.equal(debits.length,day-31)
  assert(debits.every((r,i) => r.day===31+i && r.settled && r.contract===contract.sha256 && r.lifetime===cfg.lifetime))
  assert.equal(head.fileSha256,debits.at(-1)?.settled ?? source.sha256)
  assert.equal(head.record.tick,day-1)
  assert.deepEqual(idOf(head.record),id)
  assert(Date.now()>=cfg.created && Date.now()<cfg.created+cfg.totalWallMs, 'service window expired')
}

function confirmWorker(native, runner, argv, executableHash) {
  const proof=native.proof, observer=json('.runtime/ai-painter/owned-worker-guards/'+native.guard.identity+'-native/cleanup-observation.json')
  assert(validateNativeJobReceipt({proof,ownerPid:native.ownerIdentity.pid,bindingBase64:observer.bindingBase64,ownerClosed:native.ownerClosed,
    protocolError:native.protocolError,stdoutBytes:native.streamBytes.stdout,stderrBytes:native.streamBytes.stderr}))
  const guard=JSON.parse(Buffer.from(observer.bindingBase64,'base64').toString('utf8')).guard
  assert.deepEqual([guard.runnerPid,guard.identity,guard.commandSha256,guard.executableSha256],
    [runner,native.guard.identity,sha(JSON.stringify(argv)),executableHash])
  assert.deepEqual([proof.exitCode,observer.rootPid,observer.rootCreationDateUtc,observer.activeProcessesAfterCleanup,
    native.guardReleaseConfirmed,native.liveOwnerCleanupConfirmed],[0,proof.rootPid,proof.rootCreationDateUtc,0,true,true])
  return proof.rootPid
}
async function history(head){
  const rows=[];let r=head.record,current=head.fileSha256
  for(let i=0;i<7;i++){
    const k=r.worldState.payload.environment.evolution.commit.businessKey
    const tr=await store.readNaturalTransition({identity:id,businessKey:k});assert.equal(tr.status,'found');assert.equal(tr.receipt.fileSha256,current)
    assert.deepEqual(tr.receipt.identity,id);assert.equal(r.tick,head.record.tick-i)
    assert.equal(tr.event.toTick,r.tick);assert.equal(tr.event.cursor,r.eventCursor)
    const weather=r.worldState.payload.environment.evolution.weather;assert.deepEqual(weather.period,tr.event.interval)
    assert.deepEqual(weather.fieldOrder,cpu.fieldOrder);assert.deepEqual(weather.units,cpu.units)
    assert.equal(tr.event.eventSha256,r.worldState.payload.environment.evolution.commit.eventSha256)
    rows.unshift({tick:r.tick,values:weather.values,receipt:tr.receipt})
    current=tr.event.before.expectedFileSha256;r=JSON.parse(bound({path:file+'.evolution/'+k+'.'+current+'.before.json',sha256:current}))
  }
  return rows
}
async function settle(day){
  const dir=here+'/'+day,r=db.prepare('SELECT * FROM tail WHERE day=?').get(day),intent=json(dir+'/intent.json')
  assert.equal(r.input,intent.input.sha256);assert.equal(r.contract,contract.sha256)
  const request=JSON.parse(bound(intent.request));assert.equal(r.before_file,request.expectedFileSha256);bound(intent.output);bound(intent.process)
  for(const [key,name] of Object.entries({request:'request.json',input:'input.json',output:'output.json',process:'native.json',reservation:'reservation.json'})) {
    assert.equal(intent[key].path,dir+'/'+name);bound(intent[key])
  }
  const native=JSON.parse(bound(intent.process)),reservation=JSON.parse(bound(intent.reservation)),output=JSON.parse(bound(intent.output))
  assert.equal(reservation.contract,contract.sha256);assert.equal(output.inputSha256,r.input)
  assert.equal(confirmWorker(native,reservation.pid,['-I','-X','utf8','-B',path.resolve(worker),String(day),contract.sha256],infer.interpreter.sha256),output.pid)
  const tr=await store.readNaturalTransition({identity:id,businessKey:request.event.businessKey})
  assert.equal(tr.status,'found');assert.equal(tr.receipt.eventSha256,request.event.eventSha256)
  assert.deepEqual(tr.event,request.event);assert.deepEqual(tr.event.policyRef,policyRef)
  assert.equal(tr.event.toTick,day);assert.equal(tr.event.before.expectedFileSha256,r.before_file)
  assert.deepEqual((await loadHead()).record.worldState.payload.environment.evolution.weather.values,output.values)
  assert.equal(tr.event.evidence.outputRef.sha256,intent.output.sha256);assert.equal(tr.receipt.fileSha256,(await loadHead()).fileSha256)
  transaction(()=>{if(r.settled){assert.equal(r.settled,tr.receipt.fileSha256);assert.equal(r.business_key,tr.receipt.businessKey)}else assert.equal(db.prepare('UPDATE tail SET settled=?,business_key=? WHERE day=? AND settled IS NULL').run(tr.receipt.fileSha256,tr.receipt.businessKey,day).changes,1)})
  return tr.receipt
}
async function step(day,dueInterval,expectedHead,clockObservation){
  const h=await loadHead();checkNext(day,h);const r=h.record,rows=await history(h),old=r.worldState.payload.environment.evolution.weather
  assert.equal(h.fileSha256,expectedHead,'head changed since clock proposal')
  const interval=dueInterval
  assert.equal(interval.logicalStartUtc,old.period.logicalEndUtc)
  assert.equal(interval.durationSeconds,86400)
  const input={identity:id,before:{tick:r.tick,fileSha256:h.fileSha256},history:rows,historyValueSha256:featureSha(rows.map(x=>x.values)),fieldOrder:old.fieldOrder,units:old.units,interval}
  if(day===31){const baseline=formal.hypotheticalWindow.firstInput;assert.deepEqual(rows.map(x=>x.values),baseline.history.map(x=>x.values));assert.equal(input.historyValueSha256,baseline.historyValueSha256);assert.deepEqual(interval,baseline.interval)}
  const localItem=(name,obj)=>put(day+'/'+name,obj),dir=here+'/'+day,cache=safe(dir+'/torch-cache')
  fs.mkdirSync(safe(dir));fs.mkdirSync(cache)
  localItem('clock.json',{...clockObservation,interval,head:h.fileSha256})
  assert(!fs.existsSync(safe('.runtime/ai-painter/owned-worker-guards/active.json')),'occupied native worker')
  const available=()=>{const d=fs.statfsSync(safe(dir));return !fs.existsSync(safe(here+'/stop')) && os.freemem()>cfg.minimumFreeBytes && d.bavail*d.bsize>cfg.minimumFreeBytes}
  assert(available(),'free resources');const inputRef=localItem('input.json',input)
  const batch=Math.floor((day-31)/cfg.batchSize)+1,until=Math.min(Date.now()+cfg.jobWallMs,cfg.created+cfg.totalWallMs)
  transaction(()=>{originalBudget();checkNext(day,h);db.prepare('INSERT INTO tail(day,lifetime,contract,input,before_file,batch) VALUES(?,?,?,?,?,?)').run(day,cfg.lifetime,contract.sha256,inputRef.sha256,h.fileSha256,batch)})
  const reservation=localItem('reservation.json',{pid:process.pid,version,day,batch,until,input:inputRef,contract:contract.sha256})
  const args=['-I','-X','utf8','-B',path.resolve(cfg.worker.path),String(day),contract.sha256]
  const env={...process.env,CUDA_VISIBLE_DEVICES:'',TORCHINDUCTOR_CACHE_DIR:cache,OMP_NUM_THREADS:'2',MKL_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'2',NUMEXPR_NUM_THREADS:'2',PYTHONDONTWRITEBYTECODE:'1',TEMP:'D:/AI-PET-WORLD/temp',TMP:'D:/AI-PET-WORLD/temp'}
  let owned
  try{owned=await runOwnedWorker(infer.interpreter.path,args,{cwd:process.cwd(),env,timeout:until-Date.now(),abortReason:()=>Date.now()>=until||!available()?'contract_resource_limit':null})}
  catch(e){localItem('failure.json',{day,reservation,reason:String(e),stderr:String(e.stderr??'').slice(-3000),receipt:e.ownedReceipt??null,retry:false});throw e}
  const pid=confirmWorker(owned.ownedReceipt,process.pid,args,infer.interpreter.sha256),claim=json(dir+'/claimed.json'),out=JSON.parse(owned.stdout)
  assert.deepEqual([pid,claim.input,claim.contract,claim.day],[out.pid,inputRef.sha256,contract.sha256,day]);assert.equal(pid,claim.pid)
  assert.deepEqual([out.day,out.inputSha256,out.historyValueSha256,out.forwards,out.training,out.cuda],[day,inputRef.sha256,input.historyValueSha256,1,0,false])
  assert.deepEqual([out.job.cpuAffinityCount,out.job.maxProcesses,out.job.maxCommittedBytes],[2,1,1536*2**20]);assert(out.job.peakCommittedBytes>0&&out.job.peakCommittedBytes<=out.job.maxCommittedBytes)
  assert.deepEqual(fs.readdirSync(cache),[])
  const output=localItem('output.json',out),proof=localItem('native.json',owned.ownedReceipt)
  const changes=policy.domainFields.flatMap((f,i)=>old.values[i]===out.values[i]?[]:[{fieldId:f.fieldId,operation:'replace',beforeValueSha256:digest(old.values[i]),newValue:out.values[i],reasonRefs:[output.sha256]}])
  const domain=api.domain.validateWorldEnvironmentDelta({policy,identity:id,interval,beforeValues:Object.fromEntries(policy.domainFields.map((f,i)=>[f.fieldId,old.values[i]])),changes,result:changes.length?'changes':'no_change'});assert.equal(domain.domainValid,true)
  const next=clean(r);next.tick++;next.eventCursor++;next.stateVersion++;next.worldFacts.tick=next.worldState.tick=next.tick;next.savedAt=new Date().toISOString()
  const ev=next.worldState.payload.environment.evolution;ev.logicalEndUtc=interval.logicalEndUtc;ev.weather={fieldOrder:old.fieldOrder,units:old.units,period:interval,values:out.values,origin:'model_predicted_private_simulation'}
  const event={schemaVersion:'world-evolution-event-v1',eventKind:'evolution',eventId:'private-v6-cpu-day-'+day,identity:id,cursor:next.eventCursor,fromTick:r.tick,toTick:next.tick,fromStateVersion:r.stateVersion,toStateVersion:next.stateVersion,
    before:{expectedTick:r.tick,expectedStateVersion:r.stateVersion,expectedFileSha256:h.fileSha256,worldFactsPayloadSha256:r.worldFactsPayloadSha256,statePayloadSha256:r.statePayloadSha256,recordContentSha256:r.recordContentSha256},interval,policyRef,
    externalInputRefs:[],historyInputRef:asRef(inputRef),evidence:{kind:'evolution',capabilityRef:policy.capabilityRef,modelRef:policy.modelRef,inputRef:asRef(inputRef),outputRef:asRef(output),validatorRef:policy.validatorRef},
    changes,previousEventSha256:rows.at(-1).receipt.eventSha256,reasonRefs:[inputRef.sha256,output.sha256,proof.sha256],domainAfterSha256:api.transaction.computeWorldEvolutionDomainSha(next)}
  event.businessKey=api.transaction.computeWorldEvolutionBusinessKey(event);const sealed=api.transaction.sealWorldEvolutionEvent(event)
  ev.commit={businessKey:sealed.businessKey,eventId:sealed.eventId,eventSha256:sealed.eventSha256,historyHead:{cursor:next.eventCursor,eventSha256:sealed.eventSha256}}
  const request={record:next,event:sealed,expectedTick:r.tick,expectedStateVersion:r.stateVersion,expectedFileSha256:h.fileSha256}
  const reqRef=localItem('request.json',request);localItem('intent.json',{request:reqRef,input:inputRef,output,process:proof,reservation})
  assert.deepEqual(invariant(next),invariant(r))
  bound(cfg.anchor);bound(cfg.registry);bound(prior);assert(Date.now()<until);const applied=await store.writeNaturalTransition(request)
  assert.equal(applied.ok,true,applied.message);assert.equal(applied.replayed,false)
  return applied.receipt
}

function processCreation(pid) {
  assert(Number.isSafeInteger(pid) && pid > 0)
  const script = "$ErrorActionPreference='Stop';$p=Get-CimInstance Win32_Process -Filter 'ProcessId = "+pid+"';if($p){$p.CreationDate.ToUniversalTime().ToString('o')}"
  return execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{timeout:6000,windowsHide:true,encoding:'utf8'}).trim() || null
}
function launchOptions(index) {
  assert(index === 1 || index === 2)
  return {root:process.cwd(), launchIdentity:'continuation-weather-v6-qualification-'+index, runnerPath:entry,
    runnerArgs:['--qualify-serve',String(index)], receiptRoot:here+'/launches'}
}
function launchFile(index,name) {
  const opt=launchOptions(index)
  return opt.receiptRoot+'/'+opt.launchIdentity+'/'+name
}
function dispatch(index) {
  assert(Date.now()<cfg.created+cfg.totalWallMs, 'qualification window expired')
  const activation='activation-'+index+'.json'
  if (fs.existsSync(safe(here+'/'+activation))) {
    const receipt=json(launchFile(index,'launch-receipt.json'))
    validateProjectCommandBackgroundReceipt({...launchOptions(index),receipt})
    return {activation:index,pid:receipt.processId,alreadyIssued:true}
  }
  put(activation,{index,launcherPid:process.pid,launcherCreated:processCreation(process.pid),contract,atUtc:new Date().toISOString()})
  const opt=launchOptions(index)
  const receipt=launchProjectCommandBackground(opt)
  validateProjectCommandBackgroundReceipt({...opt,receipt})
  return {activation:index,pid:receipt.processId,alreadyIssued:false}
}
async function detached(index) {
  const activation=json(here+'/activation-'+index+'.json'),opt=launchOptions(index)
  assert.deepEqual(activation.contract,contract)
  const ownCreation=processCreation(process.pid)
  const deadline=Math.min(Date.now()+30000,cfg.created+cfg.totalWallMs)
  while(Date.now()<deadline) {
    if(fs.existsSync(safe(launchFile(index,'launch-receipt.json'))) && processCreation(activation.launcherPid)!==activation.launcherCreated) {
      const receipt=json(launchFile(index,'launch-receipt.json'))
      validateProjectCommandBackgroundReceipt({...opt,receipt})
      assert.deepEqual([receipt.processId,receipt.processCreationDateUtc,receipt.detachedFromCodex],[process.pid,ownCreation,true])
      if(index===2) {
        const prev=launchFile(1,'background-process-terminal.json')
        if(!fs.existsSync(safe(prev))){await wait(200);continue}
        const priorExit=json(prev)
        assert.deepEqual([priorExit.status,priorExit.processId,priorExit.exitCode],['runner_process_exited',activation.launcherPid,0])
      }
      return {index,launcherPid:activation.launcherPid,launcherCreated:activation.launcherCreated,serverPid:process.pid,
        serverCreated:ownCreation,launcherExited:true,observedAtUtc:new Date().toISOString(),receipt:bind(launchFile(index,'launch-receipt.json'))}
    }
    await wait(250)
  }
  throw Error('launcher exit or previous service terminal unverified')
}
async function serve(index) {
  const owner=await detached(index)
  if(index===2) {
    const pending=rows().at(-1),checkpoint=json(here+'/checkpoint.json')
    assert.deepEqual([pending.day,pending.settled,checkpoint.processId],[33,null,owner.launcherPid])
    const recovered=await settle(33)
    assert.deepEqual(recovered,checkpoint.receipt)
    assert.deepEqual(await settle(33),recovered)
  }
  const initial=await loadHead(),initialDay=index===1?30:33,lastDay=index===1?33:37
  assert.equal(initial.record.tick,initialDay)
  checkNext(initialDay+1,initial)
  const origin=performance.now()
  const clock=api.clock.createWorldEvolutionClockAnchor({policy:policy.timePolicy,
    lastCommittedLogicalEndUtc:initial.record.worldState.payload.environment.evolution.weather.period.logicalEndUtc,
    monotonicNowMs:origin,recoveredPendingSteps:0})
  put('session-'+index+'.json',{owner,initialDay,initialFile:initial.fileSha256,priorDebits:rows().length,origin,recoveredPendingSteps:0})
  for(let day=initialDay+1;day<=lastDay;day++) {
    const head=await loadHead(),end=head.record.worldState.payload.environment.evolution.weather.period.logicalEndUtc
    const propose=() => api.clock.planWorldEvolutionBatch(clock,{monotonicNowMs:performance.now(),committedLogicalEndUtc:end,
      remainingStepBudget:38-day,remainingLogicalSeconds:(38-day)*86400,maxBatchSteps:1})
    let batch=propose()
    if(day===initialDay+1) assert.equal(batch.dueSteps,0,'offline time cannot fund first proposal')
    while (!batch.proposedSteps) {
      assert(Date.now()<cfg.created+cfg.totalWallMs && !fs.existsSync(safe(here+'/stop')),'service stopped')
      await wait(Math.min(500,batch.nextScheduleInMilliseconds))
      batch=propose()
    }
    const elapsed=performance.now()-origin
    const receipt=await step(day,batch.intervals[0],head.fileSha256,{index,elapsed,origin,day,initialDay,owner})
    if(day===33) {
      put('checkpoint.json',{processId:process.pid,day,receipt,remaining:7-rows().length,settled:rows().at(-1).settled})
      return {status:'checkpoint_handoff',next:dispatch(2)}
    }
    assert.deepEqual(await settle(day),receipt)
  }
  const head=await loadHead(),all=rows()
  assert.equal(all.length,7)
  assert(all.every(row=>row.settled && row.business_key))
  assert.equal(head.record.tick,37)
  assert.deepEqual(invariant(head.record),invariant(json(source.path)))
  return put('completed.json',{status:'qualification_exhausted',pid:process.pid,atUtc:new Date().toISOString(),
    head:head.fileSha256,day:head.record.tick,remaining:0,modelStarts:all.length,batches:new Set(all.map(row=>row.batch)).size,formalWrites:0})
}
try {
  originalBudget()
  const head=await loadHead()
  assert.equal(head.status,'found')
  let result
  if(server) result=await serve(Number(args[1]))
  else if(mode==='--qualify-launch' && !fs.existsSync(safe(here+'/completed.json'))) result=dispatch(1)
  else {
    const debits=rows()
    result={status:debits.length===7 && debits.every(r=>r.settled)?'qualification_exhausted':'qualification_snapshot',
      day:head.record.tick,remaining:7-debits.length,settled:debits.filter(r=>r.settled).length,formalDay:formal.current.tick}
  }
  console.log(JSON.stringify(result))
} finally {
  db.close()
}
