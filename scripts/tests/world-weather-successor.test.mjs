import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {bound, json, sha, runtime, remapJournal} from '../lib/world-initialized-evolution.mjs'
import {BASELINE_IDENTITY} from '../lib/natural-world-baseline-proof.mjs'
import {EVOLUTION_STORE} from '../lib/natural-world-evolution-input.mjs'
import {bindWeatherHistory, serveWeatherWindow} from '../lib/world-weather-successor-service.mjs'
import {inspectWorldWeatherSuccessor, checkWeatherContinuationScores, checkWeatherHistoryCapacity} from '../lib/world-weather-successor.mjs'

const archive = '.runtime/ai-painter/world-weather-service/' + BASELINE_IDENTITY.worldId + '/steps/'
const hasArchive = fs.existsSync(archive+'30/intent.json')
const hasFixedHead = hasArchive && fs.existsSync(EVOLUTION_STORE) &&
  sha(fs.readFileSync(EVOLUTION_STORE)) === 'c332e70428226a65c4c467ad3a5a8f7b80a79d5820a3b59899b480832ce9f719'
const query = {ownerId:BASELINE_IDENTITY.ownerId, worldId:BASELINE_IDENTITY.worldId, expectedPlayerId:BASELINE_IDENTITY.playerId}

test('the independent one-step strict comparisons cannot be masked by the tail', () => {
  const metric = (days,x) => ({days,mae:[x,x,x,x],meanNormalizedMae:x})
  const totals = Object.fromEntries(Object.entries({one:12,h7:84,h30:360,h37:444,tail31to37:84}).map(([key,n]) =>
    [key, {candidate300:metric(n,key === 'one' ? 2 : 1),parent153:metric(n,2),constantLastDay:metric(n,2)}]))
  const total = {parentSeededCandidate300:metric(84,1),originalParent153:metric(84,2),persistParentDay30:metric(84,2)}
  const score = {origins:Array.from({length:12},(_,i) => i),targets:444,mixedTailDays:84,full:{totals},tail:{total}}
  const scales = {std:[1,1,1,1],fittedOnHoldout:false}
  const checked = checkWeatherContinuationScores(score,scales)
  assert.deepEqual(checked.failureCodes,['oneNormalizedMaeBelowPersistence','oneNormalizedMaeBelowParent'])
  totals.h37.candidate300.days--
  assert.throws(() => checkWeatherContinuationScores(score,scales))
  totals.h37.candidate300.days++
  totals.h37.candidate300.mae[0] = Infinity
  assert.throws(() => checkWeatherContinuationScores(score,scales))
})

test('fixed Store keeps the road change in the CAS anchor but not the seven weather rows', {skip:!hasFixedHead}, async () => {
  const before = fs.readFileSync(EVOLUTION_STORE)
  const r = await inspectWorldWeatherSuccessor()
  assert.equal(r.savedInput.status,'verified')
  const raw = bound({path:r.savedInput.historyInputRef.id,sha256:r.savedInput.historyInputRef.sha256})
  const {memory} = JSON.parse(raw)
  const old = json('data/ai-painter/system-governance/mvp-natural-world-weather-policy-v5.json')
  assert.throws(() => checkWeatherHistoryCapacity(old,memory,raw.length),/event budget/)
  const required=r.successor.historyRequirement
  assert.equal(required.events,8)
  assert.equal(required.memoryBytes,raw.length)
  assert.deepEqual(required.initialMemory,r.savedInput.historyInputRef)
  assert.equal(checkWeatherHistoryCapacity({historyPolicy:{...old.historyPolicy,maxEvents:8}},memory,raw.length).events,8)
  assert.throws(()=>checkWeatherHistoryCapacity({historyPolicy:{...required.historyPolicy,maxBytes:raw.length-1}},memory,raw.length))
  assert.throws(()=>checkWeatherHistoryCapacity(required,{...memory,rows:[memory.rows[1],...memory.rows.slice(1)]},raw.length))
  assert.throws(()=>checkWeatherHistoryCapacity(required,{...memory,sourceValidationRef:null},raw.length))
  const current = {status:'found',fileSha256:sha(before),record:JSON.parse(before)}
  const input = bindWeatherHistory(current,r.hypotheticalWindow.firstInput.history)
  assert.equal(input.before.stateVersion,32)
  assert.equal(input.before.eventCursor,32)
  assert.equal(input.head.eventSha256,r.current.eventSha256)
  assert.notEqual(input.head.eventSha256,r.predecessor.finalCommit.eventSha256)
  assert.equal(input.historyValueSha256,r.savedInput.historyValueSha256)
  assert.equal(input.interval.logicalStartUtc,'2020-02-07T00:00:00.000Z')
  assert.equal(r.successor.qualification.status,'rejected')
  assert.deepEqual(r.successor.qualification.failureCodes,['oneNormalizedMaeBelowPersistence','oneNormalizedMaeBelowParent'])
  if (r.successor.registryRevision === 4) {
    assert.equal(r.successor.binding.status,'no_registered_weather_successor')
    assert.equal(r.successor.eligible,false)
  }
  assert(fs.readFileSync(EVOLUTION_STORE).equals(before))
  await assert.rejects(inspectWorldWeatherSuccessor({eligible:true}))
})

// Only the isolated Store receives writes. Consume the exact immutable day 28–30
// artifacts; none of these callbacks starts a worker or grants a model release.
function archived(tick) {
  const dir = archive+tick+'/', intent = json(dir+'intent.json')
  const read = key => {
    assert.equal(intent[key].path,dir+key+'.json')
    return JSON.parse(bound(intent[key]))
  }
  const reservation = json(dir+'reservation.json')
  return {tick,token:reservation.slotToken,batchId:reservation.batchId,intent,input:read('input'),output:read('output'),request:read('request'),native:read('process'),
    reservation}
}

async function fixture(t) {
  const api = await runtime()
  const base = fs.realpathSync(os.tmpdir()), dir = fs.mkdtempSync(path.join(base,'weather-window-'))
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(dir)),base)
    assert(path.basename(dir).startsWith('weather-window-'))
    fs.rmSync(dir,{recursive:true})
  })
  const p = path.join(dir,query.ownerId,query.worldId+'.json')
  fs.mkdirSync(p+'.evolution',{recursive:true})
  const initial = json(archive+'27/receipt.json')
  const name = initial.businessKey+'.'
  for (const filename of fs.readdirSync(EVOLUTION_STORE+'.evolution').filter(f => f.startsWith(name))) {
    const raw = fs.readFileSync(path.join(EVOLUTION_STORE+'.evolution',filename))
    fs.writeFileSync(path.join(p+'.evolution',filename), filename.endsWith('.commit.json')
      ? remapJournal(raw,JSON.parse(raw).recordPath,p) : raw,{flag:'wx'})
  }
  fs.copyFileSync(path.join(p+'.evolution',name+initial.fileSha256+'.record.json'),p,fs.constants.COPYFILE_EXCL)
  const first = archived(28)
  const policy = json(first.request.event.policyRef.id), budget = JSON.parse(bound(first.reservation.budget))
  const contract = {firstDay:28,lastDay:30,maximumNewSteps:3,lifetime:first.reservation.lifetime}
  const ids = [], waits = []
  let parent, now = 0, pending = null
  const adapter = {
    contract,api,policy,release:first.reservation.capability,limits:budget.workerLimits,
    memory:{current:{...initial,store:{sha256:initial.fileSha256}},
      rows:first.input.rows.map(({period,values,provenance}) => ({tick:provenance.tick,values,...period})),
      historyValueSha256:first.input.historyValueSha256},
    store:api.store.createProductionWorldRuntimeStore(dir),
    now:() => now, wait:async ms => { waits.push(ms); now += ms },
    readBoundState() {
      const tick = parent.record.tick, charged = tick - 27 + Number(Boolean(pending))
      return {parent,pending,remaining:3-charged,charged,lifetime:first.reservation.lifetime}
    },
    recheck() {assert.equal(fs.realpathSync(dir),dir)},
    reserveOnce(input) {
      assert(!pending)
      const tick = input.before.tick+1
      assert.equal(input.historyValueSha256,archived(tick).input.historyValueSha256)
      const {token,batchId} = archived(tick)
      return pending = {tick,token,batchId,mayStart:true}
    },
    runSupervised(slot) {
      ids.push(slot.tick)
      return pending = archived(slot.tick)
    },
    verifyIntent:slot => slot,
    async settleOnce(slot,receipt) {
      assert.deepEqual(receipt,json(archive+slot.tick+'/receipt.json'))
      parent = await this.store.readNatural(query)
      pending = null
    }
  }
  parent = await adapter.store.readNatural(query)
  assert.equal(parent.status,'found',parent.message)
  return {adapter,waits,ids,p,setPending(value) {pending=value},reopen() {adapter.store = api.store.createProductionWorldRuntimeStore(dir)}}
}

test('isolated replay resumes after Store commit before accounting, without double charge or downtime credit',
  {skip:!hasArchive}, async t => {
  const {adapter,reopen,ids,waits} = await fixture(t)
  const settle = adapter.settleOnce
  adapter.settleOnce = () => { throw Error('receipt interrupted') }
  await assert.rejects(serveWeatherWindow(adapter),/receipt interrupted/)
  assert.deepEqual(ids,[28])
  reopen()
  adapter.settleOnce = settle
  const r = await serveWeatherWindow(adapter)
  assert.deepEqual([r.status,r.before.tick,r.committed,r.recovered],['window_exhausted',30,2,1])
  assert.deepEqual(ids,[28,29,30])
  assert.deepEqual(waits,[15000,15000,15000])
  assert.equal((await serveWeatherWindow(adapter)).committed,0)
  assert.deepEqual(ids,[28,29,30])
})

test('a charged slot without an intent cannot start a second worker', {skip:!hasArchive}, async t => {
  const {adapter,ids} = await fixture(t)
  adapter.runSupervised = () => {throw Error('worker shutdown')}
  await assert.rejects(serveWeatherWindow(adapter),/worker shutdown/)
  assert.equal((await serveWeatherWindow(adapter)).status,'charged_without_verified_intent')
  assert.deepEqual(ids,[])
  assert.equal((await adapter.store.readNatural(query)).record.tick,27)
})

test('mismatched identity, time, RNG or output are rejected before Store CAS', {skip:!hasArchive}, async t => {
  const {adapter,p} = await fixture(t)
  const original = fs.readFileSync(p)
  for (const mutate of [
    step => {step.input.identity.worldId = 'other'},
    step => {step.input.interval.durationSeconds = 1},
    step => {step.request.record.randomState.state.drawCount++},
    step => {step.output.values[1] = Infinity}
  ]) {
    adapter.verifyIntent = slot => {
      const step = structuredClone(slot)
      mutate(step)
      return step
    }
    await assert.rejects(serveWeatherWindow(adapter))
    assert(fs.readFileSync(p).equals(original))
    assert(!fs.existsSync(p+'.transaction.json'))
  }
})

test('a prepared journal is completed only for its exact slot and committed once', {skip:!hasArchive}, async t => {
  const {adapter,p,setPending,reopen,ids} = await fixture(t)
  const slot = archived(28)
  const {event} = slot.request
  const base = event.businessKey+'.'
  const root = EVOLUTION_STORE+'.evolution'
  for (const name of fs.readdirSync(root).filter(file => file.startsWith(base))) {
    if (name.endsWith('.receipt.json')) continue
    const bytes = fs.readFileSync(path.join(root,name))
    if (name.endsWith('.commit.json')) {
      slot.journal = JSON.parse(remapJournal(bytes,JSON.parse(bytes).recordPath,p))
      slot.journal.state = 'prepared'
      fs.writeFileSync(p+'.transaction.json',JSON.stringify(slot.journal),{flag:'wx'})
    } else fs.writeFileSync(path.join(p+'.evolution',name),bytes,{flag:'wx'})
  }
  reopen()
  setPending({...slot,token:'unrelated'})
  await assert.rejects(serveWeatherWindow(adapter))
  assert.equal(JSON.parse(fs.readFileSync(p)).tick,27)
  assert(fs.existsSync(p+'.transaction.json'))
  setPending(slot)
  const result = await serveWeatherWindow(adapter)
  assert.deepEqual([result.recovered,result.committed,result.before.tick],[1,2,30])
  assert.deepEqual(ids,[29,30])
  assert(!fs.existsSync(p+'.transaction.json'))
})
