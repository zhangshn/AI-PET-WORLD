import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'

const ownerId='mvp-natural-owner-001',worldId='mvp-natural-world-001',playerId='mvp-natural-player-001'
const store='data/world-runtime/'+ownerId+'/'+worldId+'.json'
const service='.runtime/ai-painter/world-weather-service/'+worldId
const release='data/ai-painter/capability-releases/sakaerat-weather-153-scheduled-v5/release.json'
const registry='data/ai-painter/system-governance/ai-painter-capability-release-registry-v2.json'
const hash=b=>createHash('sha256').update(b).digest('hex'),isHash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
const TTL=30000
let anchorCache=null,pending=null
function unavailable(){return {status:'unavailable',reason:'evidence_unavailable',day:null,validatedThroughDay:null,daysRemaining:null,
  simulationStartUtc:null,simulationEndUtc:null,verifiedAtUtc:null}}
async function registeredFile(name){
  const url=pathToFileURL(path.join(process.cwd(),'scripts','lib',name))
  return import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url.href)
}
const dependencies=()=>Promise.all([
  registeredFile('natural-world-evolution-input.mjs'),registeredFile('natural-world-current-head-baseline.mjs'),registeredFile('natural-world-scheduled-head.mjs'),
  registeredFile('natural-world-store-relocation.mjs')
])
function grantMatches(grant,record){
 return grant?.ok===true&&grant.permission==='world.read'&&typeof grant.accountId==='string'&&grant.accountId.length>0&&grant.ownerId===ownerId&&grant.playerId===playerId&&grant.worldId===worldId&&
    record?.ownerId===grant.ownerId&&record.playerId===grant.playerId&&record.worldId===grant.worldId
}
function cappedReader(makeReader){
  const r=makeReader(process.cwd())
  return (logical,max=256*1024)=>{const bytes=r.read(logical,max);return {bytes,sha256:hash(bytes)}}
}
// The v5 origin pins a single earlier native record. Walking its three immutable
// predecessor receipts reaches the source seed without walking the world's entire history.
function originalChain(file,readBundle,cfg){
  const o=cfg.origin,archive=store+'.evolution/'
  let current=file(archive+o.businessKey+'.'+o.fileSha256+'.record.json')
  assert.equal(current.sha256,o.fileSha256)
  const early=[];let anchor
  for(let tick=o.tick;tick>=0;tick--){
    const r=JSON.parse(current.bytes),c=r.worldState.payload.environment.evolution.commit
    assert.equal(r.tick,tick);assert(isHash(c.businessKey)&&isHash(c.eventSha256))
    if(tick===o.tick){assert.equal(c.eventSha256,o.eventSha256);assert.equal(c.businessKey,o.businessKey)}
    const marker=JSON.parse(file(archive+c.businessKey+'.'+c.eventSha256+'.commit.json',65536).bytes)
    const head=readBundle(file,process.cwd(),store,current,marker.before.fileSha256)
    if(tick===o.tick)anchor=head
    if(tick===0){assert.equal(head.event.eventKind,'maintenance');assert.equal(head.event.previousEventSha256,null);return {anchor,early,maintenance:head}}
    assert.equal(head.event.eventKind,'evolution');assert.equal(head.event.fromTick,tick-1);assert.equal(head.event.toTick,tick)
    assert.equal(head.event.previousEventSha256,JSON.parse(head.before.bytes).worldState.payload.environment.evolution.commit.eventSha256)
    early.push({tick,eventSha256:head.eventSha,fileSha256:current.sha256});current=head.before
  }
  throw Error('weather origin missing')
}
function maybe(file,p,max){try{return file(p,max).sha256}catch(e){if(e.code==='ENOENT')return 'absent';throw e}}
function chainForSnapshot(file,readBundle,cfg,now){
  const key=cfg.version+'|'+cfg.identity.worldId+'|'+cfg.origin.fileSha256
  if(anchorCache&&key===anchorCache.key&&now>=anchorCache.at&&now-anchorCache.at<TTL){
    for(const [p,max,sha] of anchorCache.files)assert.equal(file(p,max).sha256,sha,'immutable source anchor differs')
    return anchorCache.chain
  }
  const files=[]
  const chain=originalChain((p,max=256*1024)=>{const r=file(p,max);files.push([p,max,r.sha256]);return r},readBundle,cfg)
  anchorCache={key,at:now,files,chain};return chain
}
// The session and completion repeat the same parent. Confirm it against
// the activation and the command that actually started this process. A
// checkpoint handoff has one direct parent, no recursive walk of launches.
function launchEvidence(file,index,tick,markerSha,preMigrationWeatherCommand){
  const prefix=service+'/launches/scheduled-weather-v5-production-'
  const dir=prefix+index+'/',receiptPath=dir+'launch-receipt.json'
  const sessionPath=service+'/session-'+index+'.json'
  const launch=maybe(file,receiptPath,65536),session=maybe(file,sessionPath,65536)
  const exit=maybe(file,dir+'background-process-terminal.json',65536)
  const keys=[index,session,launch,exit]
  if(launch==='absent'){
    assert(session==='absent'&&exit==='absent')
    return keys
  }
  keys.push(file(dir+'spawn-attempt.json',65536).sha256,file('scripts/run-world-weather-service.mjs',65536).sha256,
    maybe(file,dir+'background-observation-binding.json',65536),maybe(file,dir+'background-observation-preload.mjs',65536))
  if(session==='absent')return keys
  const {parent,startingWorld,checkpointRecovery,recoveredOfflineTicks}=JSON.parse(file(sessionPath,65536).bytes)
  assert.equal(recoveredOfflineTicks,0)
  const activation=JSON.parse(file(service+'/activation-'+index+'.json',65536).bytes)
  const receipt=file(receiptPath,65536),command=JSON.parse(receipt.bytes)
  assert(parent.launcherExited===true&&parent.kind===activation.kind&&parent.launcherPid===activation.launcherPid)
  assert(parent.serverPid===command.processId&&parent.serverCreationDateUtc===command.processCreationDateUtc)
  assert.deepEqual(parent.launchReceipt,{path:receiptPath,sha256:launch,bytes:receipt.bytes.length})
  if(activation.kind==='automatic_checkpoint_handoff'){
    assert(index>1)
    assert.deepEqual(startingWorld,activation.before)
    if(checkpointRecovery){
      assert.deepEqual(checkpointRecovery.after,startingWorld)
      assert.deepEqual(activation.head,{businessKey:checkpointRecovery.businessKey,eventSha256:checkpointRecovery.eventSha256})
    }
    const prior=prefix+(index-1)+'/'
    const terminal=file(prior+'background-process-terminal.json',65536),last=JSON.parse(terminal.bytes)
    assert(last.status==='runner_process_exited'&&last.exitCode===0&&last.processId===parent.launcherPid)
    assert.equal(last.processStartIdentity,parent.launcherPid+':'+activation.launcherCreationUtc)
    assert.equal(last.launchIdentity,'scheduled-weather-v5-production-'+(index-1))
    keys.push(terminal.sha256)
    const archived=preMigrationWeatherCommand(store,tick,markerSha,index-1)
    if(archived){
      const priorReceipt=file(prior+'launch-receipt.json',65536)
      assert.equal(hash(priorReceipt.sha256+':'+terminal.sha256),archived.receiptAndTerminalSha256)
    }
  }
  return keys
}
function revision(file,r,sha,preMigrationWeatherCommand){
  const evo=r.worldState.payload.environment.evolution,c=evo.commit
  assert(isHash(c.businessKey)&&isHash(c.eventSha256))
  const dir=store+'.evolution/'+c.businessKey+'.',step=service+'/steps/'+r.tick+'/'
  const markerSha=file(dir+c.eventSha256+'.commit.json',65536).sha256
  const keys=[sha,file(registry,1024*1024).sha256,file(release,256*1024).sha256,
    markerSha,file(dir+c.eventSha256+'.event.json',65536).sha256,file(dir+'receipt.json',65536).sha256,
    file(step+'input.json',128*1024).sha256,file(step+'output.json',8192).sha256,file(step+'process.json',65536).sha256,maybe(file,step+'receipt.json',65536),
    file(accountDb,4*1024*1024).sha256,maybe(file,accountDb+'-wal',4*1024*1024),ledgerState()]
  assert.equal(maybe(file,store+'.transaction.json',65536),'absent','in-flight state cannot be projected as the current committed weather')
  // Absolute bounded original v5 activation count. The production cap and actual
  // phases are revalidated by projectScheduledHead; none of these names originate in the request.
  for(let i=14;i>=1;i--){
    const a=maybe(file,service+'/activation-'+i+'.json',65536)
    if(a==='absent')continue
    keys.push(a,maybe(file,service+'/completed-'+i+'.json',65536),maybe(file,service+'/stopped-'+i+'.json',65536),
      ...launchEvidence(file,i,r.tick,markerSha,preMigrationWeatherCommand))
    break
  }
  return hash(JSON.stringify(keys))
}
// Retain the exact release policy, budget, Store receipts and events used
// by this projection. The scheduled verifier has a separate reader for
// direct worker inputs. Pin these and the verified seven-day outputs too.
function scheduledEvidence(file,tick){
  const refs=new Map()
  const bind=(logical,max=256*1024)=>{
    const source=file(logical,max)
    refs.set(logical,{max,sha256:source.sha256})
    return source
  }
  const step=service+'/steps/'+tick+'/'
  function pinWorker(){
    const observed=JSON.parse(file(step+'process.json',65536).bytes).observationPath.replaceAll('\\','/')
    // Only a bounded logical cleanup path can be read, never the recorded absolute path.
    const native=observed.match(/(?:^|\/)(\.runtime\/ai-painter\/owned-worker-guards\/[a-f0-9-]+-native\/cleanup-observation\.json)$/)
    assert(native)
    bind(native[1],65536)
    bind(service+'/accounting/identity.json',65536)
    bind(service+'/accounting/contract.json',65536)
    bind(step+'request.json',256*1024)
    for(const name of ['reservation','worker-claim','intent'])bind(step+name+'.json',65536)
  }
  function recheck(last,head){
    for(const [logical,ref] of refs)assert.equal(last(logical,ref.max).sha256,ref.sha256)
    // Only follow paths authenticated by the scheduled verifier for this exact input.
    const input=file(step+'input.json',65536)
    assert.equal(input.sha256,head.event.evidence.inputRef.sha256)
    const {rows}=JSON.parse(input.bytes)
    assert.equal(rows.length,7)
    for(const {provenance:p} of rows){
      if(p.kind==='committed_model_weather')assert.equal(last(p.output.path,8192).sha256,p.output.sha256)
    }
  }
  return {bind,pinWorker,recheck}
}
// The service records a separate --status read before reporting completion.
// It must describe the weather commit, even when the live Store now contains
// a later maintenance record at the same tick.
function verifyCompletion(file,scheduled,head){
  const index=scheduled.activation
  const end=JSON.parse(file(service+'/completed-'+index+'.json',65536).bytes)
  const session=JSON.parse(file(service+'/session-'+index+'.json',65536).bytes)
  const {tick,stateVersion,eventCursor,worldFactsPayloadSha256,statePayloadSha256,recordContentSha256}=head.record
  const expected={tick,stateVersion,eventCursor,fileSha256:head.live.sha256,worldFactsPayloadSha256,statePayloadSha256,recordContentSha256}
  const {recovered}=end
  assert.deepEqual(end.after,expected)
  assert.deepEqual(recovered.before,expected)
  assert.deepEqual(recovered.head,{businessKey:head.receipt.businessKey,eventSha256:head.eventSha})
  assert.deepEqual(recovered.currentWeather,head.record.worldState.payload.environment.evolution.weather.values)
  assert.equal(recovered.mode,'production')
  assert(Number.isSafeInteger(recovered.pid)&&recovered.pid>0&&recovered.pid!==session.parent.serverPid)
  assert.equal(recovered.logicalTimeEarnedDuringDowntime,0)
  assert.equal(recovered.remainingValidatedDays,scheduled.remainingDays)
  assert.deepEqual(recovered.capability,end.capability)
  assert.deepEqual(recovered.budget,end.budget)
  assert.deepEqual(end.start,session.startingWorld)
  assert.deepEqual(end.restored,session.restored)
  assert.equal(end.steps.length,tick-end.start.tick)
  if(end.steps.length)assert.deepEqual(end.steps.at(-1).receipt,head.receipt)
}
// Opening a WAL database by pathname can recreate sidecars even with
// readOnly:true. Never repair an incomplete pair or ignore an outstanding WAL.
const accountDb=service+'/accounting/accounting.sqlite'
function ledgerState(){
  const stat=suffix=>fs.lstatSync(path.resolve(accountDb+suffix),{throwIfNoEntry:false})
  assert(!stat('-journal'))
  const wal=stat('-wal'),shm=stat('-shm')
  if(!wal&&!shm)return 'closed'
  assert(wal?.isFile()&&wal.nlink===1&&wal.size===0)
  assert(shm?.isFile()&&shm.nlink===1&&shm.size>0)
  return 'paired'
}

// Use the handoff's bounded immutable snapshot semantics, not the live
// scheduled reader's SQLite open. A missing sidecar pair is not proof of
// settlement. This branch is only reachable for the sealed v5 terminal.
function readClosedLedger(file){
  const {bytes}=file(accountDb,4*1024*1024)
  assert(bytes[18]===2&&bytes[19]===2&&ledgerState()==='closed')
  const physical=path.join(fs.realpathSync('.runtime'),accountDb.slice('.runtime/'.length))
  const stat=fs.lstatSync(physical)
  assert(stat.isFile()&&stat.nlink===1&&stat.size===bytes.length&&fs.realpathSync(physical)===physical)
  const uri=pathToFileURL(physical)
  uri.search='?mode=ro&immutable=1'
  const {DatabaseSync}=process.getBuiltinModule('node:sqlite')
  const db=new DatabaseSync(uri.href,{readOnly:true})
  try{
    db.exec('PRAGMA query_only=ON; BEGIN')
    assert.equal(db.prepare('PRAGMA quick_check').get().quick_check,'ok')
    assert.equal(db.prepare('SELECT count(*) AS n FROM service').get().n,1)
    return {current:db.prepare('SELECT * FROM service WHERE id=1').get(),
      slots:db.prepare('SELECT * FROM slots ORDER BY target_tick LIMIT 28').all(),
      batches:db.prepare('SELECT * FROM batches ORDER BY seq LIMIT 15').all()}
  }finally{
    db.close()
    const after=fs.lstatSync(physical)
    assert(after.ino===stat.ino&&after.size===stat.size&&after.mtimeMs===stat.mtimeMs&&after.ctimeMs===stat.ctimeMs)
    assert.equal(ledgerState(),'closed')
  }
}

// The original FIRST-WORLD-SERVICE-OFFLINE-214 readback also pins the
// request, native cleanup, session and completion, which the day-30 transfer
// alone does not attest. It cannot supply release authority or a new period.
async function closedProgress({file,live,a,chain,readBundle,scheduledReader,preMigrationWeatherCommand}){
  const {cfg}=a,tick=cfg.validatedForecastDays,index=cfg.maximumActivations
  assert(a.historicalDisplay&&tick===30&&index===14)
  const json=name=>JSON.parse(file(name).bytes)
  const bound=ref=>{
    const raw=file(ref.path??ref.id)
    assert.equal(raw.sha256,ref.sha256)
    if(ref.bytes!==undefined)assert.equal(raw.bytes.length,ref.bytes)
    return raw.bytes
  }
  const recipe=JSON.parse(bound({path:'data/ai-painter/system-governance/natural-world-weather-memory-summary-v1.json',
    sha256:'b423c355e3b09b2f18dc2e442448054b765fb3f8d7482d0fb825b42a399ec6a9'}))
  assert.equal(recipe.sourceValidationRef.id,'scripts/lib/world-weather-handoff.mjs')
  bound(recipe.sourceValidationRef)
  for(const ref of recipe.sourceDependencies)bound(ref)
  const archive=JSON.parse(bound({path:'.runtime/ai-painter/controller-repair-reviews/first-world-service-offline-214-20261103/verify-through-30.json',
    sha256:'2de08ee6146274a2e67ddb0bcc7a3572da5b6b858f1451d4356da94831f2e828'}))
  assert.equal(archive.formalWorldId,worldId)
  const last=archive.sources.at(-1),forecast=archive.forecast.at(-1)
  assert.equal(last.tick,tick);assert.equal(forecast.after,live.sha256)
  const session=JSON.parse(bound(archive.sessions.at(-1).ref)),end=JSON.parse(bound(archive.terminal))
  const activation=json(service+'/activation-'+index+'.json')
  assert.equal(activation.index,index);assert.equal(end.status,'cumulative_lifetime_exhausted')
  assert.equal(maybe(file,service+'/stopped-'+index+'.json',65536),'absent')
  for(const item of [activation,session,end]){
    assert.deepEqual(item.budget,a.budget);assert.deepEqual(item.capability,a.capability)
  }
  assert.deepEqual(end.parent,session.parent);assert.deepEqual(end.usage,end.recovered.usage)
  assert.equal(end.after.fileSha256,live.sha256)
  const step=service+'/steps/'+tick+'/',intent=json(step+'intent.json')
  for(const key of ['input','output','process','request']){
    assert.equal(last[key].path,step+key+'.json')
    assert.deepEqual(intent[key],last[key])
  }
  const input=JSON.parse(bound(last.input)),output=JSON.parse(bound(last.output)),request=JSON.parse(bound(last.request))
  const proc=JSON.parse(bound(last.process)),native=JSON.parse(bound(last.cleanup))
  const head=readBundle(file,process.cwd(),store,live,request.expectedFileSha256)
  const {event,record}=head,weather=record.worldState.payload.environment.evolution.weather
  assert.equal(last.receipt.path,step+'receipt.json')
  assert.deepEqual(head.receipt,JSON.parse(bound(last.receipt)))
  assert.deepEqual(request.event,event);assert.deepEqual(request.record.worldState,record.worldState)
  assert.equal(event.businessKey,intent.businessKey);assert.equal(event.businessKey,last.businessKey)
  assert.equal(event.eventSha256,forecast.eventSha)
  assert.deepEqual(event.policyRef,a.policyRef)
  assert.deepEqual(event.evidence.modelRef,a.policy.modelRef)
  assert.deepEqual(event.evidence.validatorRef,a.policy.validatorRef)
  assert.deepEqual(event.evidence.capabilityRef,{id:a.capability.path,sha256:a.capability.sha256,version:cfg.version})
  assert.deepEqual(event.reasonRefs,[intent.output.sha256,intent.input.sha256,intent.process.sha256])
  assert.deepEqual(weather.values,output.values);assert.deepEqual(event.interval,forecast.interval)
  assert.equal(output.checkpointSha256,cfg.model.sha256)
  assert.equal(output.modelForwards,1);assert.equal(output.trainingUpdates,0)
  assert.equal(input.historyValueSha256,output.historyValueSha256)
  assert.equal(input.interval.durationSeconds,cfg.clock.stepSeconds)
  assert.deepEqual(input.interval,event.interval);assert.deepEqual(weather.period,event.interval)
  const name='scheduled-weather-v5-production-'+index,dir=service+'/launches/'+name+'/'
  const launch=json(dir+'launch-receipt.json'),exit=json(dir+'background-process-terminal.json')
  const command=preMigrationWeatherCommand(store,tick,head.markerSha,index)
  assert(command)
  const {readArchivedProjectCommandReceipt}=await registeredFile('ai-painter-autonomous-background-launcher-v1.mjs')
  readArchivedProjectCommandReceipt({root:process.cwd(),launchIdentity:name,runnerPath:cfg.entry.path,
    runnerArgs:['--serve',String(index)],receiptRoot:service+'/launches',receipt:launch},command)
  // The archive binds both halves. Verify the local bytes as well as
  // the registered launch namespace, including its observation preload.
  assert.equal(hash(file(dir+'launch-receipt.json').sha256+':'+file(dir+'background-process-terminal.json').sha256),
    command.receiptAndTerminalSha256)
  assert.equal(file(dir+'spawn-attempt.json').sha256,launch.spawnAttempt.sha256)
  assert.equal(file(dir+'background-observation-binding.json').sha256,launch.backgroundObservation.bindingSha256)
  assert.equal(file(dir+'background-observation-preload.mjs').sha256,launch.backgroundObservation.bootstrapSha256)
  assert.equal(file(cfg.entry.path).sha256,cfg.entry.sha256)
  assert.equal(exit.processId,session.parent.serverPid);assert.equal(exit.exitCode,0)
  assert.equal(exit.launchIdentity,name);assert.equal(exit.status,'runner_process_exited')
  assert.equal(exit.commandIdentitySha256,launch.commandIdentitySha256)
  assert.equal(exit.processStartIdentity,launch.processStartIdentity)
  assert.equal(exit.runnerSha256,cfg.entry.sha256)
  const {verifyDay30TransferBoundary}=await registeredFile('world-weather-handoff.mjs')
  const {featureSha,invariant}=await registeredFile('world-initialized-evolution.mjs')
  assert.deepEqual(invariant(JSON.parse(head.before.bytes)),invariant(record))
  const ledger=readClosedLedger(file)
  const usage=scheduledReader.checkScheduledLedger(a,ledger,json(service+'/accounting/contract.json'),json(service+'/accounting/identity.json'),head)
  assert(ledger.slots.every(slot=>slot.failure===null))
  const {row}=usage,reservation=file(step+'reservation.json'),reserved=JSON.parse(reservation.bytes),claim=json(step+'worker-claim.json')
  assert.deepEqual([reserved.scope,reserved.tick,reserved.worldId,reserved.serverPid,reserved.lifetime,reserved.batchSequence],
    ['production',tick,worldId,exit.processId,ledger.current.scope,index])
  assert.deepEqual(reserved.capability,a.capability);assert.deepEqual(reserved.budget,a.budget)
  assert.equal(reserved.slotToken,row.token);assert.equal(reserved.batchId,row.batch_id);assert.equal(claim.batchId,row.batch_id)
  assert.equal(claim.reservationSha256,reservation.sha256)
  for(const r of [claim,reserved,output]){
    assert.equal(r.inputSha256,last.input.sha256);assert.equal(r.historyValueSha256,row.history_sha)
  }
  assert.equal(row.history_sha,featureSha(input.history))
  assert.deepEqual(reserved.batchBounds,[ledger.batches.at(-1).first_tick,ledger.batches.at(-1).last_tick])
  assert.equal(claim.pid,output.pid);assert.equal(output.pid,forecast.workerPid)
  assert(proc.ownerClosed&&proc.cleanupConfirmed&&proc.liveOwnerCleanupConfirmed&&proc.guardReleaseConfirmed)
  assert(proc.proof.exitCode===0&&proc.proof.rootPid===output.pid&&proc.proof.stdoutBytes===last.output.bytes)
  assert(native.activeProcessesAfterCleanup===0&&native.assignedBeforeResume&&!native.cleanupErrorBase64&&!native.stopReasonBase64)
  assert.equal(native.rootPid,output.pid);assert.equal(native.ownerPid,proc.proof.ownerPid)
  assert.equal(native.bindingBase64,proc.proof.bindingBase64)
  assert(proc.proof.assignedBeforeResume&&proc.proof.killOnJobClose&&proc.proof.activeProcessesAfterCleanup===0)
  assert.equal(proc.proof.ownerPid,proc.ownerIdentity.pid)
  assert(output.job.maxProcesses===1&&output.job.peakCommittedBytes>0&&output.job.peakCommittedBytes<=output.job.maxCommittedBytes)
  assert.equal(output.job.cpuAffinityCount,cfg.workerLimits.cpuThreadsMaximum)
  assert.equal(output.job.maxCommittedBytes,cfg.workerLimits.maxCommittedMemoryMiB*1048576)
  scheduledReader.verifyScheduledWindow({input,tick,cfg,store,file,raw:file,ledger,...chain})
  const history={identity:input.identity,originalCutoffUtc:input.originalCutoffUtc,before:end.after,
    maximumValidatedForecastDays:input.maximumValidatedForecastDays,historyValueSha256:featureSha([...input.history.slice(1),output.values]),
    head:{businessKey:last.businessKey,eventSha256:head.eventSha},verifiedTrace:[...input.verifiedTrace,
      {tick,businessKey:last.businessKey,eventSha256:head.eventSha,fileSha256:live.sha256,inputSha256:last.input.sha256,modelVersion:cfg.version}]}
  verifyDay30TransferBoundary({history,cfg,ledger,loggedUsage:end.usage,usage})
  return {head,scheduled:{status:'completed_exhausted',activation:index,remainingDays:cfg.validatedForecastDays-record.tick,serverExit:{code:exit.exitCode}}}
}
// The read-only snapshot verifier also supports a restored Store with the
// original weather service evidence. The player route supplies neither paths nor readers.
export async function readCommittedWeatherProgress(record,fileSha256,storeRoot=process.cwd(),openFiles=cappedReader){
  try{
    const [{createEvolutionInputReader},{readCommittedHeadBundle,readRoadMaintenanceHead,verifyRoadMaintenanceParent},scheduledReader,{preMigrationWeatherCommand}]=await dependencies()
    const {scheduledPlayerAuthority,projectScheduledHead}=scheduledReader
    const file=openFiles(createEvolutionInputReader),live=file(store)
    assert.equal(live.sha256,fileSha256);assert.deepEqual(JSON.parse(live.bytes),record,'wrong or stale player Store snapshot')
    const road=readRoadMaintenanceHead(file,storeRoot,store,live)
    const weather=road?.before??live,weatherRecord=road?JSON.parse(weather.bytes):record
    assert(weatherRecord.tick>=4&&weatherRecord.stateVersion===weatherRecord.tick+1&&weatherRecord.eventCursor===weatherRecord.stateVersion)
    const key=revision(file,weatherRecord,weather.sha256,preMigrationWeatherCommand),now=Date.now()
    const {bind,pinWorker,recheck}=scheduledEvidence(file,weatherRecord.tick)
    const a=scheduledPlayerAuthority(process.cwd(),bind,weather.sha256),chain=chainForSnapshot(bind,readCommittedHeadBundle,a.cfg,now)
    pinWorker()
    const state=ledgerState()
    const {scheduled,head}=state==='closed'
      ? await closedProgress({file:bind,live:weather,a,chain,readBundle:readCommittedHeadBundle,scheduledReader,preMigrationWeatherCommand})
      : projectScheduledHead({root:process.cwd(),store,live:weather,file:bind,readBundle:readCommittedHeadBundle,...chain,a})
    assert.equal(head.live.sha256,weather.sha256);assert.equal(head.receipt.tick,record.tick)
    if(road)verifyRoadMaintenanceParent(file,road,head)
    const last=openFiles(createEvolutionInputReader),latest=last(store)
    assert.equal(latest.sha256,fileSha256)
    if(road)verifyRoadMaintenanceParent(last,readRoadMaintenanceHead(last,storeRoot,store,latest),head)
    recheck(last,head)
    assert.equal(revision(last,weatherRecord,weather.sha256,preMigrationWeatherCommand),key)
    const done=scheduled.status==='completed_exhausted'&&scheduled.serverExit?.code===0,stopped=scheduled.status==='stopped'
    // An outstanding accounting slot alone does not establish that the service is alive.
    if(!done&&!stopped)return unavailable()
    if(done)verifyCompletion(last,scheduled,head)
    assert.equal(ledgerState(),state)
    const at=Date.now(),v={status:done?'exhausted':stopped?'stopped':'ongoing',reason:done?'validated_horizon_exhausted':stopped?'service_stopped':'within_bound',
      day:record.tick,validatedThroughDay:a.cfg.validatedForecastDays,daysRemaining:scheduled.remainingDays,simulationStartUtc:a.cfg.originalCutoffUtc,
      simulationEndUtc:head.epoch,verifiedAtUtc:new Date(at).toISOString()}
    return v
  }catch{return unavailable()}
}
export async function readNaturalPlayerWeatherProgress(grant,{record,fileSha256}={}){
  if(!grantMatches(grant,record)||!isHash(fileSha256))return unavailable()
  let key
  try{key=[grant.ownerId,grant.playerId,grant.worldId,fileSha256,hash(JSON.stringify(record))].join('|')}catch{return unavailable()}
  if(pending?.key===key)return {...await pending.read}
  const read=readCommittedWeatherProgress(record,fileSha256);pending={key,read}
  try{return {...await read}}finally{if(pending?.read===read)pending=null}
}
