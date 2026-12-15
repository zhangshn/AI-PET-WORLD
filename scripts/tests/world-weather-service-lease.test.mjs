import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {spawn,spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {after,before,test} from 'node:test'
import {bound,digest,featureSha,runtime,safe} from '../lib/world-initialized-evolution.mjs'
import {scheduledWeatherInterval,checkScheduledHistoryLink,WEATHER_NEXT_VERSION} from '../lib/world-weather-scheduled-history.mjs'
import {weatherServiceContract,initializeIsolatedWeatherLease,openIsolatedWeatherService,resumeIsolatedWeatherService} from '../lib/world-weather-service-lease.mjs'

import {failWeatherStep} from '../lib/world-weather-step-failure.mjs'

let anchor
// Exercise the isolated ledger with its verified day-three input. Live enrollment is tested separately.
before(()=>{
  anchor=JSON.parse(bound({path:'.runtime/ai-painter/controller-repair-reviews/world-service-lease-206-20261103/current-readonly-input.json',
    sha256:'0a0e5116a20a02c260cbf8c44e2b2deab7c6c4650ac7e5b7d28479813aed0928'}))
  assert.equal(anchor.scope,'production')
})
const folder='.runtime/ai-painter/controller-repair-reviews/world-service-lease-206-20261103/fixtures'
const wall=1800000000000
const fixturesToClean=[]
after(()=>{
  for(const name of fixturesToClean){
    const base=safe(folder),tmp=safe(folder+'/'+name)
    assert.equal(path.dirname(tmp),base);assert.equal(fs.realpathSync.native(tmp).toLowerCase(),tmp.toLowerCase())
    fs.rmSync(tmp,{recursive:true,force:true})
  }
})
function newFixture(opts){
  const name='lease-'+randomUUID().replaceAll('-',''),cfg=weatherServiceContract(anchor,opts)
  initializeIsolatedWeatherLease(name,anchor,cfg)
  fixturesToClean.push(name)
  return {name,cfg}
}
// Explicit synthetic receipt/history values only for testing the isolated ledger's atomic transitions.
// This helper neither calls a model nor creates a release or a world record.
function fixtureAfter(old,slot){
  const v=structuredClone(old),tick=old.before.tick+1
  const event=digest(['synthetic-fixture-event',tick]),biz=digest(['synthetic-fixture-biz',tick]),out=digest(['synthetic-fixture-output',tick])
  const file=digest(['synthetic-fixture-file',tick]),values=[0,60+tick,25,1]
  Object.assign(v.before,{tick,stateVersion:tick+1,eventCursor:tick+1,fileSha256:file,recordContentSha256:digest([file,'content'])})
  v.head={businessKey:biz,eventSha256:event}
  const provenance={kind:'committed_model_weather',worldId:old.identity.worldId,tick,businessKey:biz,eventSha256:event,previousEventSha256:old.head.eventSha256,
    input:{sha256:slot.inputSha256},output:{sha256:out}}
  v.rows=[...old.rows.slice(1),{period:old.interval,values,provenance}]
  v.history=v.rows.map(r=>r.values);v.historyValueSha256=featureSha(v.history);v.interval=scheduledWeatherInterval(tick)
  v.remainingValidatedDays=30-tick
  v.verifiedTrace.push({tick,businessKey:biz,eventSha256:event,inputSha256:slot.inputSha256,outputSha256:out,fileSha256:file,modelVersion:WEATHER_NEXT_VERSION})
  return v
}
test('actual original 3/4/4 provides seven verified daily rows and inherits the original day-30 ceiling',async()=>{
  assert.deepEqual([anchor.before.tick,anchor.before.stateVersion,anchor.before.eventCursor],[3,4,4])
  assert.deepEqual(anchor.verifiedTrace.map(x=>x.modelVersion),['sakaerat-weather-153-runtime-v3','sakaerat-weather-153-rolling-v4','sakaerat-weather-153-rolling-v4'])
  assert.deepEqual(anchor.historyValueSha256,'58b332b94470ba155fb3719678c78975d1c6a01d8fcf79f728c3a9d9e5c416f3')
  assert.equal(anchor.interval.logicalEndUtc,'2020-01-12T00:00:00.000Z')
  assert.equal(scheduledWeatherInterval(29).logicalEndUtc,'2020-02-07T00:00:00.000Z')
  assert.equal(scheduledWeatherInterval(30),null);assert.throws(()=>scheduledWeatherInterval(31),/horizon/)
  assert.equal(weatherServiceContract(anchor,{maxNewSteps:27,batchSize:2,maxBatchIssues:20}).lastEligibleTick,30)
  assert.throws(()=>weatherServiceContract(anchor,{maxNewSteps:28}),/horizon/)
})
test('server requests two short batches under the same durable lifetime, survives restart while days remain and stops on the original quota',async t=>{
  const {name,cfg}=newFixture()
  let db=await openIsolatedWeatherService(name,anchor,cfg)
  let h=anchor,clock=db.openOnlineSession(h,0)
  const early=clock.claimDue(h,{monotonicNowMs:14999,wallNowMs:wall});assert.equal(early.status,'not_due_online')
  const first=clock.claimDue(h,{monotonicNowMs:15000,wallNowMs:wall+1});assert(first.mayStart);assert.equal(first.targetTick,4)
  assert.equal(first.batch.seq,1);assert.equal(first.batch.last_tick,5)
  // Actual persistence: close the only local engine handle immediately after charged dispatch.
  db.close();db=await resumeIsolatedWeatherService(name);t.after(()=>db.close())
  assert.equal(db.usage().chargedModelStartSlots,1)
  clock=db.openOnlineSession(h,1000000)
  assert.equal(clock.claimDue(h,{monotonicNowMs:1000000,wallNowMs:wall+5}).mayStart,false)
  const fresh=fixtureAfter(h,first)
  const fork=structuredClone(fresh);fork.rows.at(-1).provenance.previousEventSha256='0'.repeat(64)
  assert.throws(()=>db.reconcileVerifiedFixtureHead(fork),/unbound/)
  assert.equal(db.reconcileVerifiedFixtureHead(fresh).replayed,false);assert.equal(db.reconcileVerifiedFixtureHead(fresh).replayed,true)
  h=fresh;clock=db.openOnlineSession(h,1000000)
  assert.equal(clock.claimDue(h,{monotonicNowMs:1000000,wallNowMs:wall+6}).status,'not_due_online')
  assert.equal(clock.claimDue(h,{monotonicNowMs:1014999,wallNowMs:wall+7}).status,'not_due_online')
  const second=clock.claimDue(h,{monotonicNowMs:1015000,wallNowMs:wall+8});assert.equal(second.batch.batch_id,first.batch.batch_id)
  h=fixtureAfter(h,second);db.reconcileVerifiedFixtureHead(h)
  const third=clock.claimDue(h,{monotonicNowMs:1030000,wallNowMs:wall+9});assert.equal(third.batch.seq,2);assert.equal(third.batch.first_tick,6)
  assert.equal(third.batch.last_tick,6);h=fixtureAfter(h,third);db.reconcileVerifiedFixtureHead(h)
  const stop=db.acquireBatch(h,wall+10)
  assert.equal(stop.status,'lifetime_exhausted');assert.equal(stop.usage.chargedModelStartSlots,3);assert.equal(stop.usage.cumulativeIncludingPriorDays,6)
  assert.equal(stop.usage.remainingOriginalValidatedDays,24);assert.equal(stop.usage.remainingModelStarts,0)
})
test('reentry cannot replenish a failed attempt, import a different model, reset the anchor or expand the budget',async()=>{
  const {name,cfg}=newFixture(),db=await openIsolatedWeatherService(name,anchor,cfg)
  const session=db.openOnlineSession(anchor,0),s=session.claimDue(anchor,{monotonicNowMs:15000,wallNowMs:wall})
  assert.equal(db.markFailed(s.token,'simulated worker loss').outstanding.status,'failed');db.close()
  assert.throws(()=>initializeIsolatedWeatherLease(name,anchor,cfg),/EEXIST/)
  const reset=await openIsolatedWeatherService(name,anchor,cfg)
  try{
    const f=reset.openOnlineSession(anchor,9999999).claimDue(anchor,{monotonicNowMs:10099999,wallNowMs:wall+999999})
    assert.equal(f.mayStart,false);assert.equal(f.usage.outstanding.status,'failed');assert.equal(f.usage.batchesIssued,1)
  }finally{reset.close()}
  await assert.rejects(openIsolatedWeatherService(name,anchor,{...cfg,modelSha256:'0'.repeat(64)}))
  await assert.rejects(openIsolatedWeatherService(name,anchor,weatherServiceContract(anchor,{maxNewSteps:4})),/cannot be reset/)
  const wrong=structuredClone(anchor);wrong.identity.worldId+='-other';assert.throws(()=>weatherServiceContract(wrong))
  const old=structuredClone(anchor);old.before.fileSha256='0'.repeat(64);assert.throws(()=>weatherServiceContract(old),/checkpoint/)
})
test('expired short grants are superseded only with unconsumed capacity; no infinite grant renewal from a watchdog',async t=>{
  const {name,cfg}=newFixture({maxNewSteps:2,batchSize:2,maxBatchIssues:2,batchLeaseMs:30000})
  const db=await openIsolatedWeatherService(name,anchor,cfg);t.after(()=>db.close())
  const s=db.openOnlineSession(anchor,0),first=db.acquireBatch(anchor,wall),second=db.acquireBatch(anchor,wall+30000)
  assert.equal(first.batch.seq,1);assert.equal(second.batch.seq,2);assert.equal(second.usage.chargedModelStartSlots,0)
  assert.throws(()=>s.claimDue(anchor,{monotonicNowMs:15000,wallNowMs:wall+30001,expectedBatchId:first.batch.batch_id}),/superseded/)
  assert.throws(()=>db.acquireBatch(anchor,wall+1),/regressed/)
  assert.equal(db.acquireBatch(anchor,wall+60000).status,'batch_issuance_exhausted')
})
test('two independent processes contending for the same due tick produce exactly one charged reservation',async()=>{
  const {name,cfg}=newFixture()
  fs.writeFileSync(path.join(safe(folder+'/'+name),'test-input.json'),JSON.stringify({anchor,cfg}))
  const childCode="import fs from 'node:fs';import{resumeIsolatedWeatherService}from './scripts/lib/world-weather-service-lease.mjs';"+
    "const f=process.argv[1],v=JSON.parse(fs.readFileSync('.runtime/ai-painter/controller-repair-reviews/world-service-lease-206-20261103/fixtures/'+f+'/test-input.json'));"+
    "const db=await resumeIsolatedWeatherService(f);try{const r=db.openOnlineSession(v.anchor,0).claimDue(v.anchor,{monotonicNowMs:15000,wallNowMs:1800000000000});console.log(JSON.stringify({pid:process.pid,mayStart:r.mayStart,status:r.status}))}finally{db.close()}"
  const run=()=>new Promise((resolve,reject)=>{
    const p=spawn(process.execPath,['--input-type=module','-e',childCode,name],{windowsHide:true,stdio:['ignore','pipe','pipe']})
    let output='',err='';p.stdout.on('data',b=>output+=b);p.stderr.on('data',b=>err+=b)
    p.on('error',reject);p.on('close',code=>{if(code!==0)reject(Error(err));else resolve(JSON.parse(output))})
  })
  const results=await Promise.all([run(),run()])
  assert.notEqual(results[0].pid,results[1].pid);assert.equal(results.filter(r=>r.mayStart).length,1)
  assert.equal(results.filter(r=>r.status==='consumed_slot_requires_recovery').length,1)
  const db=await openIsolatedWeatherService(name,anchor,cfg);try{assert.equal(db.usage().chargedModelStartSlots,1);assert.equal(db.usage().batchesIssued,1)}finally{db.close()}
})
test('history linking checks source world, cursor, hash, previous time and known version',()=>{
  const run=JSON.parse(fs.readFileSync('.runtime/ai-painter/world-rolling-weather-runtime/v4/steps/3/request.json')).event
  const input=JSON.parse(fs.readFileSync('.runtime/ai-painter/world-rolling-weather-runtime/v4/steps/3/input.json'))
  const h={...input.before,eventSha256:input.head.eventSha256};checkScheduledHistoryLink(h,run,input.identity)
  for(const change of [v=>{v.identity.worldId+='-foreign'},v=>{v.toTick++},v=>{v.before.expectedFileSha256='0'.repeat(64)},
    v=>{v.previousEventSha256='f'.repeat(64)},v=>{v.interval.logicalStartUtc='2020-01-10T01:00:00Z'},v=>{v.evidence.capabilityRef.version='new-unverified'}]){
    const bad=structuredClone(run);change(bad);assert.throws(()=>checkScheduledHistoryLink(h,bad,input.identity))
  }
})

// Stop only a disposable test process. Its isolated SQLite handle is deliberately left
// open to exercise recovery without normal shutdown or a simulated model invocation.
function interruptWeatherLease(name, cut, transition) {
  const root = safe(folder+'/'+name)
  const script = `
    import assert from 'node:assert/strict'
    import fs from 'node:fs'
    import path from 'node:path'
    import {resumeIsolatedWeatherService} from './scripts/lib/world-weather-service-lease.mjs'
    import {fixture,faultAt} from './scripts/tests/helpers/world-evolution-transaction-worker.mjs'
    const [name,root,cut]=process.argv.slice(1)
    const input=JSON.parse(fs.readFileSync(path.join(root,'initial-input.json')))
    const db=await resumeIsolatedWeatherService(name)
    const slot=db.openOnlineSession(input,0).claimDue(input,{monotonicNowMs:15000,wallNowMs:1800000000000})
    assert(slot.mayStart && slot.targetTick===4)
    if(cut==='after-reservation')process.exit(74)
    const f=fixture('production',root)
    const recordPath=path.join(f.runtimeRoot,input.identity.ownerId,input.identity.worldId+'.json')
    faultAt({...f,recordPath},cut,()=>process.exit(75))
    const result=await f.store.writeNaturalTransition(JSON.parse(fs.readFileSync(0)))
    assert.fail('interruption not reached: '+result.message)
  `
  const child=spawnSync(process.execPath,['--input-type=module','-e',script,name,root,cut],
    {input:JSON.stringify(transition??null),windowsHide:true,encoding:'utf8',timeout:30000})
  assert.ifError(child.error)
  assert.equal(child.status,cut==='after-reservation'?74:75,child.stderr)
  return child.pid
}

test('abrupt exit after charging and before persisting input cannot issue a second worker slot',async t=>{
  const {name}=newFixture()
  const pid=interruptWeatherLease(name,'after-reservation')
  const db=await resumeIsolatedWeatherService(name)
  try{
    const session=db.openOnlineSession(anchor,1000000)
    const blocked=session.claimDue(anchor,{monotonicNowMs:1015000,wallNowMs:wall+86400000})
    assert.deepEqual([blocked.status,blocked.mayStart],['consumed_slot_requires_recovery',false])
    assert.deepEqual(blocked.usage.outstanding,{tick:4,status:'reserved'})
    assert.deepEqual([blocked.usage.chargedModelStartSlots,blocked.usage.committedTick,blocked.usage.batchesIssued],[1,3,1])
    t.diagnostic(JSON.stringify({pid,reopenedBy:process.pid,phase:'after-reservation',status:blocked.status,usage:blocked.usage}))
  }finally{db.close()}
})

test('a real day-four Store replacement survives abrupt exit and reconciles exactly one weather charge',async t=>{
  const {name}=newFixture(),root=safe(folder+'/'+name)
  const {fixture}=await import('./helpers/world-evolution-transaction-worker.mjs')
  const {store,runtimeRoot}=fixture('production',root)
  const {ownerId,worldId,playerId}=anchor.identity
  const lookup={ownerId,worldId,expectedPlayerId:playerId}
  const file=path.join(runtimeRoot,ownerId,worldId+'.json')
  const original='data/world-runtime/'+ownerId+'/'+worldId+'.json'
  const live=(await runtime()).store.createProductionWorldRuntimeStore(safe('data/world-runtime'))
  // Replay only the original bootstrap and four weather records. Pin the archive
  // at day four so a later world commit cannot become an input to this test.
  const next=JSON.parse(bound({path:'.runtime/ai-painter/world-weather-service/mvp-natural-world-001/steps/5/input.json',
    sha256:'a6040ecf3957bed91ea4a635b8ee69882f777a60a08e9941fbf30ddbb66d53df'}))
  const requests=[]
  let key=next.head.businessKey,expected=next.before.fileSha256
  for(let cursor=5;cursor>=1;cursor--){
    const {status,receipt,event}=await live.readNaturalTransition({identity:anchor.identity,businessKey:key})
    assert.equal(status,'found')
    assert.deepEqual([event.cursor,receipt.fileSha256],[cursor,expected])
    const saved=JSON.parse(bound({path:original+'.evolution/'+key+'.'+expected+'.record.json',sha256:expected}))
    const record={...saved}
    for(const field of ['worldFactsPayloadSha256','statePayloadSha256','recordContentSha256'])delete record[field]
    const {expectedTick,expectedStateVersion,expectedFileSha256}=event.before
    const previous=bound({path:original+'.evolution/'+key+'.'+expectedFileSha256+'.before.json',sha256:expectedFileSha256})
    requests.unshift({receipt,input:{record,event,expectedTick,expectedStateVersion,expectedFileSha256}})
    expected=expectedFileSha256
    if(cursor>1)key=JSON.parse(previous).worldState.payload.environment.evolution.commit.businessKey
    else{
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file,previous,{flag:'wx'})
    }
  }
  const last=requests.pop()
  for(const {input,receipt} of requests)assert.deepEqual((await store.writeNaturalTransition(input)).receipt,receipt)
  assert.equal((await store.readNatural(lookup)).fileSha256,anchor.before.fileSha256)
  const pid=interruptWeatherLease(name,'after-state',last.input)
  assert.equal(JSON.parse(fs.readFileSync(file+'.lock')).pid,pid)
  assert.equal(JSON.parse(fs.readFileSync(file+'.transaction.json')).state,'prepared')
  assert.notEqual((await store.readNatural(lookup)).status,'found')
  const query={identity:anchor.identity,businessKey:next.head.businessKey}
  const recovered=await store.recoverNaturalTransition(query)
  assert.equal(recovered.ok,true,recovered.message)
  assert.deepEqual(recovered.receipt,last.receipt)
  const restored=await store.readNatural(lookup)
  assert.equal(restored.fileSha256,next.before.fileSha256)
  assert.equal(digest(restored.record.randomState),next.randomBeforeSha256)
  const replay=await store.writeNaturalTransition(last.input)
  assert(replay.replayed);assert.deepEqual(replay.receipt,recovered.receipt)
  const db=await resumeIsolatedWeatherService(name)
  try{
    const before=db.usage()
    assert.deepEqual([before.committedTick,before.chargedModelStartSlots,before.outstanding.tick],[3,1,4])
    assert.equal(db.reconcileVerifiedFixtureHead(next).replayed,false)
  }finally{db.close()}
  const again=await resumeIsolatedWeatherService(name)
  try{
    const {replayed,usage}=again.reconcileVerifiedFixtureHead(next)
    assert(replayed)
    assert.deepEqual([usage.committedTick,usage.chargedModelStartSlots,usage.outstanding],[4,1,null])
    const session=again.openOnlineSession(next,1000000)
    const decision=session.claimDue(next,{monotonicNowMs:1000000,wallNowMs:wall+86400000})
    assert.equal(decision.status,'not_due_online')
    assert.equal(again.usage().chargedModelStartSlots,1)
    t.diagnostic(JSON.stringify({pid,reopenedBy:process.pid,phase:'after-state',receipt:recovered.receipt,
      rng:next.randomBeforeSha256,replayed,usage,afterDowntime:decision.status}))
  }finally{again.close()}
})

function saveFailure(root, record) {
  fs.writeFileSync(path.join(root,'failure.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx',flush:true})
}

test('weather step failure keeps its primary cause when either or both sinks fail', async t=>{
  const primary=Object.freeze(Object.assign(new Error('scheduled_service_stopped'),{code:'ABORT_ERR',stderr:'original'}))
  const logs=[]
  t.mock.method(console,'error',(...args)=>logs.push(args))
  for (const receiptFailure of [false,true]) for (const ledgerFailure of [false,true]) {
    const attempts=[]
    let saved,reason
    const offset=logs.length
    await assert.rejects(failWeatherStep(primary,{
      submitted:false,
      writeFailure:record=>{
        attempts.push('receipt')
        if(receiptFailure)throw Object.assign(new Error('already exists'),{code:'EEXIST'})
        saved=record
      },
      markFailed:async message=>{
        attempts.push('ledger')
        if(ledgerFailure)throw Object.assign(new Error('busy'),{code:'SQLITE_BUSY'})
        reason=message
      },
    }),e=>e===primary)
    assert.deepEqual(attempts,['receipt','ledger'])
    assert.equal(logs.length-offset,Number(receiptFailure)+Number(ledgerFailure))
    assert.equal(reason,ledgerFailure?undefined:primary.message)
    if(!receiptFailure) {
      assert.equal(saved.message,primary.message)
      assert.equal(saved.stderr,'original')
      assert.equal(saved.submitted,false)
      assert.equal(saved.automaticRetries,0)
      assert(Number.isFinite(Date.parse(saved.atUtc)))
    }
  }
})

test('weather step failure never marks a submitted or ambiguous Store transaction failed', async t=>{
  const error=new Error('no confirmation from Store')
  let marks=0
  t.mock.method(console,'error',()=>{throw Error('stderr unavailable')})
  for(const submitted of [true,undefined,null]) {
    let record
    await assert.rejects(failWeatherStep(error,{
      submitted, managed:{ownedReceipt:{ownerClosed:true}},
      async writeFailure(value){record=value;throw Error('output full')},
      markFailed(){marks++},
    }),e=>e===error)
    assert.equal(record.submitted,submitted)
    assert.equal(record.message,error.message)
    assert.equal(record.owned.ownerClosed,true)
  }
  assert.equal(marks,0)
})

test('weather step failure retains the original message but bounds the ledger reason',async()=>{
  const error=new Error('error '.repeat(128))
  let saved,reason
  await assert.rejects(failWeatherStep(error,{submitted:false,
    writeFailure:record=>{saved=record},markFailed:message=>{reason=message}}),e=>e===error)
  assert.equal(saved.message,error.message)
  assert.equal(reason,error.message.slice(0,512))
})

async function stopManagedWeatherFixture(root) {
  const {setTimeout:delay}=await import('node:timers/promises')
  const {runOwnedWorker}=await import('../lib/ai-painter-owned-worker-v1.mjs')
  // Keep the legacy Windows compiler's temporary paths within MAX_PATH.
  const job=fs.mkdtempSync(path.join(safe(folder),'job-'))
  fixturesToClean.push(path.basename(job))
  const ready=path.join(job,'worker-ready'),stop=path.join(root,'stop')
  let paused
  // The worker publishes its PID and then waits inside the retained Windows Job.
  // The same stop sentinel and abort reason are used by the weather service.
  const code="const fs=require('node:fs');fs.writeFileSync('worker-ready.tmp',String(process.pid),{flag:'wx'});fs.renameSync('worker-ready.tmp','worker-ready');setInterval(()=>{},1000)"
  const worker=runOwnedWorker(process.execPath,['--v8-pool-size=1','-e',code],{
    cwd:job,timeout:20000,env:{...process.env,CUDA_VISIBLE_DEVICES:'',UV_THREADPOOL_SIZE:'1',OMP_NUM_THREADS:'1'},
    abortReason:()=>fs.existsSync(stop)?'scheduled_service_stopped':null,
  }).catch(error=>error)
  try {
    const until=performance.now()+12000
    while (!fs.existsSync(ready)&&performance.now()<until) await delay(25)
    assert(fs.existsSync(ready),'managed worker did not reach its running state')
    fs.writeFileSync(stop,'maintenance '+fs.readFileSync(ready,'utf8')+'\n',{flag:'wx'})
  } finally {
    paused=await worker
  }
  assert.equal(paused.code,'ABORT_ERR',paused.message)
  assert.equal(paused.message,'scheduled_service_stopped')
  const receipt=paused.ownedReceipt
  assert.equal(receipt.cleanupConfirmed,true)
  assert.equal(receipt.proof.rootPid,Number(fs.readFileSync(ready,'utf8')))
  assert.equal(receipt.proof.activeProcessesAfterCleanup,0)
  const terminal=JSON.parse(fs.readFileSync(receipt.guard.terminalEvidence,'utf8'))
  assert.deepEqual(terminal.proof,receipt.proof)
  return paused
}

test('weather step failure survives a locked database and a process restart after a real stop', {skip:process.platform!=='win32'}, async t=>{
  const {DatabaseSync}=await import('node:sqlite')
  const root=fs.mkdtempSync(path.join(safe(folder),'failure-'))
  fixturesToClean.push(path.basename(root))
  const file=path.join(root,'busy.sqlite')
  const db=new DatabaseSync(file),locker=new DatabaseSync(file)
  const log=[]
  const logError=console.error
  t.mock.method(console,'error',(...args)=>{
    if (String(args[0]).startsWith('weather step ')) log.push(args)
    else logError(...args)
  })
  let cause,sqlite
  try {
    locker.exec('BEGIN IMMEDIATE')
    cause=await stopManagedWeatherFixture(root)
    await assert.rejects(failWeatherStep(cause,{
      submitted:false,writeFailure:record=>saveFailure(root,record),
      markFailed:()=>{
        // Fail at the real first statement of the accounting transaction. This
        // isolated lock probe has no weather entitlement and no chargeable slot.
        try { db.exec('BEGIN IMMEDIATE') }
        catch(error) { sqlite=error.errcode;throw error }
      },
    }),e=>e===cause)
    assert.equal(sqlite,5)
    assert.deepEqual(log,[['weather step failure accounting incomplete','ERR_SQLITE_ERROR']])
  } finally { locker.close();db.close() }
  const receiptFile=path.join(root,'failure.json')
  const bytes=fs.readFileSync(receiptFile)
  const child=spawnSync(process.execPath,['--v8-pool-size=1','--input-type=module','-e',`
    import fs from 'node:fs'
    import assert from 'node:assert/strict'
    const record=JSON.parse(fs.readFileSync(process.argv[1]))
    const terminal=JSON.parse(fs.readFileSync(record.owned.guard.terminalEvidence))
    assert.deepEqual(terminal.proof,record.owned.proof)
    assert.equal(terminal.firstStop.reason,record.message)
    assert.equal(record.submitted,false)
    assert.equal(record.automaticRetries,0)
    assert(record.owned.cleanupConfirmed && record.owned.guardReleaseConfirmed)
    console.log(JSON.stringify({pid:process.pid,worker:terminal.proof.rootPid,reason:record.message}))
  `,receiptFile],{timeout:10000,windowsHide:true,encoding:'utf8'})
  assert.ifError(child.error)
  assert.equal(child.status,0,child.stderr)
  const recovered=JSON.parse(child.stdout)
  assert.equal(recovered.pid,child.pid)
  assert.notEqual(child.pid,process.pid)
  assert.equal(recovered.worker,cause.ownedReceipt.proof.rootPid)
  assert.equal(recovered.reason,'scheduled_service_stopped')
  const other=new Error('subsequent failure')
  await assert.rejects(failWeatherStep(other,{submitted:true,
    writeFailure:record=>saveFailure(root,record)}),e=>e===other)
  assert.deepEqual(log.at(-1),['weather step failure receipt incomplete','EEXIST'])
  assert.deepEqual(fs.readFileSync(receiptFile),bytes)
  t.diagnostic(JSON.stringify({case:'failure_receipt_restart',writer:process.pid,owner:cause.ownedReceipt.ownerIdentity.pid,
    ...recovered,sqlite,duplicate:'EEXIST',receipt:digest(JSON.parse(bytes)),newClaims:0,modelStarts:0}))
})

test('an in-flight stop survives a busy failure ledger without refund or duplicate dispatch', {skip:process.platform!=='win32'}, async t=>{
  const {DatabaseSync}=await import('node:sqlite')
  const {name,cfg}=newFixture()
  const root=safe(folder+'/'+name),database=path.join(root,'accounting.sqlite')
  const {ownerId,worldId}=anchor.identity
  const original='data/world-runtime/'+ownerId+'/'+worldId+'.json.evolution/'+anchor.head.businessKey+'.'+anchor.before.fileSha256+'.record.json'
  const privateHead=path.join(root,'saved-head.json')
  const originalBytes=bound({path:original,sha256:anchor.before.fileSha256})
  fs.writeFileSync(privateHead,originalBytes,{flag:'wx'})
  const db=await openIsolatedWeatherService(name,anchor,cfg)
  const locker=new DatabaseSync(database)
  let claim,paused,busy,terminalSha256
  try {
    claim=db.openOnlineSession(anchor,0).claimDue(anchor,{monotonicNowMs:15000,wallNowMs:Date.now()})
    assert.equal(claim.status,'fresh_slot')
    assert.equal(claim.targetTick,4)
    locker.exec('BEGIN IMMEDIATE')
    paused=await stopManagedWeatherFixture(root)
    const terminal=JSON.parse(fs.readFileSync(paused.ownedReceipt.guard.terminalEvidence,'utf8'))
    terminalSha256=digest(terminal)
    await assert.rejects(failWeatherStep(paused,{
      submitted:false,writeFailure:record=>saveFailure(root,record),
      markFailed:message=>{
        try { db.markFailed(claim.token,message) }
        catch(error) { busy={code:error.code,sqlite:error.errcode};throw error }
      },
    }),error=>error===paused)
    assert.deepEqual(busy,{code:'ERR_SQLITE_ERROR',sqlite:5})
    assert.equal(JSON.parse(fs.readFileSync(path.join(root,'failure.json'))).message,paused.message)
    assert.deepEqual(db.usage().outstanding,{tick:4,status:'reserved'})
    const row=locker.prepare('SELECT status,failure FROM slots WHERE target_tick=4').get()
    assert.deepEqual([row.status,row.failure],['reserved',null])
  } finally { locker.close();db.close() }

  // Reopen exactly what survived. An observed worker stop or a wall-clock gap cannot
  // settle an uncertain debit. Only the explicit same-token failure writes its reason.
  const reopened=await resumeIsolatedWeatherService(name)
  try {
    const session=reopened.openOnlineSession(anchor)
    const decision=session.claimDue(anchor,{wallNowMs:Date.now()+86400000})
    assert.deepEqual([decision.status,decision.mayStart],['consumed_slot_requires_recovery',false])
    const before=reopened.usage()
    assert.deepEqual([before.committedTick,before.batchesIssued,before.chargedModelStartSlots,before.remainingModelStarts],[3,1,1,cfg.maximumNewModelStarts-1])
    assert.throws(()=>reopened.markFailed(randomUUID(),paused.message),/unknown or terminal/)
    assert.deepEqual(reopened.usage(),before)
    assert.equal(reopened.markFailed(claim.token,paused.message).outstanding.status,'failed')
    assert.throws(()=>reopened.markFailed(claim.token,'second reason'),/unknown or terminal/)
  } finally { reopened.close() }
  const restartCode=`
    import fs from 'node:fs'
    import {resumeIsolatedWeatherService} from './scripts/lib/world-weather-service-lease.mjs'
    const [name,inputFile]=process.argv.slice(1)
    const input=JSON.parse(fs.readFileSync(inputFile))
    const ledger=await resumeIsolatedWeatherService(name)
    try {
      const decision=ledger.openOnlineSession(input).claimDue(input,{wallNowMs:Date.now()+2*86400000})
      console.log(JSON.stringify({pid:process.pid,decision}))
    } finally { ledger.close() }
  `
  const restarted=spawnSync(process.execPath,['--v8-pool-size=1','--input-type=module','-e',restartCode,name,path.join(root,'initial-input.json')],
    {cwd:process.cwd(),timeout:10000,windowsHide:true,encoding:'utf8'})
  assert.ifError(restarted.error)
  assert.equal(restarted.status,0,restarted.stderr)
  const {pid,decision}=JSON.parse(restarted.stdout)
  assert.equal(pid,restarted.pid)
  assert.notEqual(pid,process.pid)
  const audit=new DatabaseSync(database,{readOnly:true})
  try {
    assert.deepEqual([decision.status,decision.mayStart],['consumed_slot_requires_recovery',false])
    assert.deepEqual([decision.usage.committedTick,decision.usage.outstanding,decision.usage.batchesIssued,decision.usage.chargedModelStartSlots],
      [3,{tick:4,status:'failed'},1,1])
    const row=audit.prepare('SELECT target_tick,status,failure,before_file,commit_file,commit_event FROM slots').all()
    assert.deepEqual(row.map(x=>Object.values(x)),[[4,'failed','scheduled_service_stopped',anchor.before.fileSha256,null,null]])
    assert.deepEqual(fs.readFileSync(privateHead),originalBytes)
    t.diagnostic(JSON.stringify({case:'stop_while_failure_ledger_locked',worker:paused.ownedReceipt.proof.rootPid,owner:paused.ownedReceipt.ownerIdentity.pid,
      reopenedBy:pid,terminalCanonicalSha256:terminalSha256,guard:paused.ownedReceipt.guard.identity,nativeCleanup:paused.ownedReceipt.cleanupConfirmed,busy,terminalCode:paused.code,stopReason:paused.message,
      status:decision.status,usage:decision.usage,slots:row,sourceRecordSha256:anchor.before.fileSha256}))
  } finally { audit.close() }
})
