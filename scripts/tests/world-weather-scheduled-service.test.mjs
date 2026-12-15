import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {test} from 'node:test'
import {ROOT,bind,bound,digest,featureSha,json,safe,sha} from '../lib/world-initialized-evolution.mjs'
import {executeScheduledWeatherCommand} from '../lib/world-weather-scheduled-service.mjs'
import {inspectScheduledServiceHandoff} from '../inspect-world-weather-handoff.mjs'
import {readWeatherServiceReadiness,openRegisteredWeatherServiceAccounting,resumeIsolatedWeatherService,weatherServiceContract} from '../lib/world-weather-service-lease.mjs'
import {readScheduledWeatherEnrollmentAnchor,readScheduledWeatherQualificationEnrollmentAnchor,scheduledWeatherInterval} from '../lib/world-weather-scheduled-history.mjs'

const base='.runtime/ai-painter/controller-repair-reviews/world-service-scheduled-runtime-210-20261103'
const cfg=json(base+'/qualification/budget.json')
const opts={maxNewSteps:cfg.maximumNewSteps,batchSize:cfg.batchSize,maxBatchIssues:cfg.maximumBatchIssues,batchLeaseMs:cfg.batchLeaseMs}
const qualifiedInput = () => JSON.parse(bound({path:base+'/qualification/initial-input.json',
  sha256:'bc6636ff462f5cb051d292b771f46b7d3d8daf876b61474c4c3dbaac210f008d'}))

test('commissioned production and qualification inputs have distinct scopes and the same opening weather', () => {
  const official = JSON.parse(bound({path:'.runtime/ai-painter/controller-repair-reviews/world-service-lease-206-20261103/current-readonly-input.json',
    sha256:'0a0e5116a20a02c260cbf8c44e2b2deab7c6c4650ac7e5b7d28479813aed0928'}))
  const clone = qualifiedInput()
  assert.equal(clone.scope,'qualification')
  assert.deepEqual({...clone,scope:'production'},official)
  assert.deepEqual(official.verifiedTrace.map(x=>x.modelVersion),['sakaerat-weather-153-runtime-v3','sakaerat-weather-153-rolling-v4','sakaerat-weather-153-rolling-v4'])
  assert.equal(official.before.fileSha256,'812125a94cf1a1704d4dfff46b2ac218bb31a9ac4a7bc277144331610e827898')
})

test('both live enrollment readers require original trial bindings and the old service rejects later maintenance', async () => {
  const trial=JSON.parse(bound({path:'.runtime/ai-painter/controller-repair-reviews/world-server-rolling-schedule-190-20261103/qualification-evidence.json',
    sha256:'64c49d65a766051d3f881960d0feeb95a55a128e65b23519f9357572c7d1c458'}))
  const changed=trial.sourceBindings.find(ref=>bind(ref.path).sha256!==ref.sha256)
  const enlarged=changed && fs.statSync(safe(changed.path)).size>changed.bytes
  const fromTrial=error=>error.stack.includes('verifyServerTrial') && (enlarged
      ? error.message==='evolution_input_file_or_byte_budget'
      : error.message.includes(changed.path) && error.expected===changed.sha256)
  if(changed){
    await assert.rejects(readScheduledWeatherEnrollmentAnchor(),fromTrial)
    await assert.rejects(readScheduledWeatherQualificationEnrollmentAnchor(),fromTrial)
  }else{
    assert.deepEqual(await readScheduledWeatherQualificationEnrollmentAnchor(),qualifiedInput())
    assert.deepEqual(await readScheduledWeatherEnrollmentAnchor(),{...qualifiedInput(),scope:'production'})
  }

  // Same-day road maintenance adds one event without consuming another forecast day.
  // Verify the actual current head before requiring the old weather-only reader to reject it.
  const store='data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json'
  const event=json(store).worldState.payload.environment.evolution.commit
  if(event.eventId==='natural-world-road-end-maintenance-v1'){
    const {current,serviceReturn}=await inspectScheduledServiceHandoff()
    assert.deepEqual([current.tick,current.stateVersion,current.eventCursor],[30,32,32])
    assert.equal(current.eventSha256,event.eventSha256)
    assert.equal(current.fileSha256,bind(store).sha256)
    assert.equal(serviceReturn.outcome,'cumulative_lifetime_exhausted')
    const mismatch={code:'ERR_ASSERTION',actual:[32,32],expected:[31,31]}
    await assert.rejects(readWeatherServiceReadiness(),mismatch)
    await assert.rejects(executeScheduledWeatherCommand('--preflight'),mismatch)
    return
  }
  if(changed){
    await assert.rejects(readWeatherServiceReadiness(),fromTrial)
    await assert.rejects(executeScheduledWeatherCommand('--preflight'),fromTrial)
    return
  }
  const readiness=await readWeatherServiceReadiness()
  assert.equal(readiness.modelCalls,0);assert.equal(readiness.remainingOriginalValidatedDays,30-readiness.before.tick)
  const pre=await executeScheduledWeatherCommand('--preflight')
  assert.equal(pre.modelStarts,0);assert.equal(pre.worldWrites,0);assert.equal(pre.remainingValidatedDays,30-pre.before.tick)
})

test('registered accounting fixes its locations and limits; the lease contract rejects a fabricated opening head',async()=>{
  const original=qualifiedInput()
  const forged=structuredClone(original);forged.head.eventSha256='0'.repeat(64)
  assert.throws(()=>weatherServiceContract(forged,opts), {code:'ERR_ASSERTION'})
  await assert.rejects(openRegisteredWeatherServiceAccounting('qualification',forged,opts,false,true))
  await assert.rejects(openRegisteredWeatherServiceAccounting('qualification',original,{...opts,maxNewSteps:27},false,true))
  await assert.rejects(openRegisteredWeatherServiceAccounting('qualification',original,opts,true,true))
  await assert.rejects(executeScheduledWeatherCommand('--qualify-status',ROOT),/no caller supplied/)
  await assert.rejects(executeScheduledWeatherCommand('--force'),/fixed scheduled weather command/)
  await assert.rejects(executeScheduledWeatherCommand('--serve','0'))
  assert.throws(()=>readScheduledWeatherQualificationEnrollmentAnchor('production'))
})
test('production launch in an unregistered installation fails before enrollment or native processes',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pet-world-weather-v5-install-'))
  try{
    const c=spawnSync(process.execPath,[safe('scripts/run-world-weather-service.mjs'),'--launch'],{cwd:dir,encoding:'utf8',windowsHide:true})
    assert.equal(c.status,1);assert.match(c.stderr,/unsupported_scope|binding|trusted|missing/i)
    assert.deepEqual(fs.readdirSync(dir),[])
  }finally{fs.rmdirSync(dir)}
})
test('original v3 and v4 immutable interface sources survive the two explicitly scoped 206 updates',()=>{
  for(const contract of ['sakaerat-first-committed-weather-runtime-v3','sakaerat-rolling-weather-runtime-v4']){
    const previous=json('data/ai-painter/system-governance/'+contract+'.json')
    for(const [key,v] of Object.entries(previous)){
      if(v?.path&&v?.sha256){bound(v);if(key==='runner'||key==='entry')assert.notEqual(v.path,cfg[key].path)}
    }
  }
  const verified=json(base+'/source-freeze-final.json')
  for(const v of verified){assert.deepEqual(bind(v.path),v)}
})

test('continuation qualification refuses production, arbitrary stores and unregistered activations', () => {
  const entry = safe('scripts/lib/world-weather-continuation-service.mjs')
  for (const args of [['--launch'], ['--qualify-serve','0'], ['--qualify-serve','3'], ['--qualify-launch','data/world-runtime']]) {
    const child = spawnSync(process.execPath, [entry, ...args], {cwd: ROOT, encoding:'utf8', windowsHide:true, timeout:15000})
    assert.equal(child.status, 1)
    assert.match(child.stderr, /fixed qualification command required/)
  }
})

test('a copied exhausted service ledger survives a real SQLite write lock and reopens at the same committed head',async t=>{
  const dir=base+'/qualification', terminal=JSON.parse(bound({path:dir+'/completed-2.json',
    sha256:'986ba083b0d2c6cf565a6fd1bad5b48d8527f2bd286a8b0cfb288f9315ca4584'})).recovered
  const step=dir+'/steps/6', previous=json(step+'/input.json'), {event,record}=json(step+'/request.json')
  const published=key=>({path:event.evidence[key+'Ref'].id,sha256:event.evidence[key+'Ref'].sha256})
  const {values}=JSON.parse(bound(published('output'))), tick=record.tick, fileSha256=terminal.before.fileSha256
  const {businessKey,eventSha256,previousEventSha256,reasonRefs}=event
  const row={period:scheduledWeatherInterval(tick-1),values,provenance:{kind:'committed_model_weather',worldId:record.worldId,
    tick,businessKey,eventSha256,previousEventSha256,fileSha256,input:published('input'),output:published('output'),
    model:published('model'),capability:published('capability'),reasonRefs}}
  const rows=[...previous.rows.slice(1),row], history=rows.map(x=>x.values)
  const trace={tick,businessKey,eventSha256,inputSha256:published('input').sha256,outputSha256:published('output').sha256,
    modelVersion:event.evidence.capabilityRef.version,fileSha256}
  const current={...previous,before:terminal.before,head:terminal.head,history,rows,historyValueSha256:featureSha(history),
    randomBeforeSha256:digest(record.randomState),interval:scheduledWeatherInterval(tick),remainingValidatedDays:30-tick,
    verifiedTrace:[...previous.verifiedTrace,trace]}
  assert.equal(sha(Buffer.from(JSON.stringify(current,null,2)+'\n')),terminal.inputSha256)
  const name='lease-'+randomUUID().replaceAll('-','')
  const fixtures=safe('.runtime/ai-painter/controller-repair-reviews/world-service-lease-206-20261103/fixtures')
  const copy=path.join(fixtures,name);fs.mkdirSync(copy)
  t.after(()=>{assert.equal(path.dirname(fs.realpathSync.native(copy)),fixtures);fs.rmSync(copy,{recursive:true})})
  const source=safe(dir+'/accounting')
  const wal=path.join(source,'accounting.sqlite-wal');assert(!fs.existsSync(wal)||fs.statSync(wal).size===0)
  for(const part of ['accounting.sqlite','identity.json','contract.json','initial-input.json']){
    fs.copyFileSync(path.join(source,part),path.join(copy,part),fs.constants.COPYFILE_EXCL)
  }
  const db=await resumeIsolatedWeatherService(name)
  try{
    const lock=new DatabaseSync(path.join(copy,'accounting.sqlite'))
    try{
      lock.exec('BEGIN IMMEDIATE')
      assert.throws(()=>db.reconcileVerifiedHead(current),error=>error.code==='ERR_SQLITE_ERROR' && error.errcode===5)
      assert.deepEqual(db.usage(),terminal.usage)
    }finally{lock.close()}
  }finally{db.close()}
  const restored=await resumeIsolatedWeatherService(name)
  try{
    assert.equal(restored.reconcileVerifiedHead(current).replayed,true)
    const decision=restored.openOnlineSession(current).claimDue(current)
    assert.deepEqual([decision.status,decision.mayStart],['lifetime_exhausted',false])
    assert.deepEqual(restored.usage(),terminal.usage)
  }finally{restored.close()}
})
