// Shared by the registered server adapter and isolated transaction tests. This
// module owns no Store path, registry, release writer, worker command or credit.
// The server supplies its existing scoped lease, verified artifacts and Store.
import assert from 'node:assert/strict'
import {BASELINE_IDENTITY} from './natural-world-baseline-proof.mjs'
import {weatherHistoryQuery} from './world-weather-history-selection.mjs'
import {validateNativeJobReceipt} from './ai-painter-owned-worker-native-v1.mjs'
import {bound, digest, featureSha, idOf, invariant, json, read, sha} from './world-initialized-evolution.mjs'
import {WEATHER_EPOCH, WEATHER_STEP_SECONDS} from './world-weather-scheduled-history.mjs'

const query = {ownerId:BASELINE_IDENTITY.ownerId, worldId:BASELINE_IDENTITY.worldId, expectedPlayerId:BASELINE_IDENTITY.playerId}
const dayEnd = tick => new Date(Date.parse(WEATHER_EPOCH) + tick * WEATHER_STEP_SECONDS * 1000).toISOString()
const evolution = record => record.worldState.payload.environment.evolution
const day = tick => ({logicalStartUtc:dayEnd(tick-1), logicalEndUtc:dayEnd(tick), durationSeconds:WEATHER_STEP_SECONDS})
const head = current => {
  assert.equal(current.status, 'found', 'expected a committed natural world')
  const r = current.record
  assert.deepEqual(idOf(r), BASELINE_IDENTITY)
  assert.deepEqual([r.tick, r.tick], [r.worldFacts.tick, r.worldState.tick])
  const {logicalEndUtc, weather, commit} = evolution(r)
  assert.deepEqual([logicalEndUtc, weather.period, commit.historyHead],
    [dayEnd(r.tick),day(r.tick),{cursor:r.eventCursor,eventSha256:commit.eventSha256}])
  return {tick:r.tick, stateVersion:r.stateVersion, eventCursor:r.eventCursor, fileSha256:current.fileSha256,
    worldFactsPayloadSha256:r.worldFactsPayloadSha256, statePayloadSha256:r.statePayloadSha256,
    recordContentSha256:r.recordContentSha256}
}

// The same-tick road maintenance is the latest event, not an eighth forecast.
// Its actual event hash remains the parent even when the last weather row is older.
export function bindWeatherHistory(current, rows) {
  const before = head(current), {weather,commit} = evolution(current.record)
  assert.equal(rows.length, 7)
  const history = rows.map((row, i) => {
    const tick = before.tick - 6 + i
    assert.equal(row.tick, tick, 'noncontiguous weather input')
    assert.equal(row.logicalStartUtc, dayEnd(tick-1))
    assert.equal(row.logicalEndUtc, dayEnd(tick))
    assert(row.values.length === 4 && row.values.every(Number.isFinite))
    return [...row.values]
  })
  assert.deepEqual(history.at(-1), weather.values)
  return {identity:idOf(current.record), before, head:{businessKey:commit.businessKey,eventSha256:commit.eventSha256},
    history, historyValueSha256:featureSha(history), fieldOrder:[...weather.fieldOrder], units:[...weather.units],
    interval:day(before.tick+1), randomBeforeSha256:digest(current.record.randomState)}
}

// Read back the exact already-committed tail, including its worker artifacts.
// The seed rows come from the authenticated predecessor memory. In particular,
// never substitute a second day-30 row for the same-tick maintenance event.
async function readRolledRows(adapter, parent) {
  const {memory, store, release, policy} = adapter
  const anchor = memory.current
  const current = head(parent)
  const original = structuredClone(memory.rows)
  assert.equal(anchor.tick,adapter.contract.firstDay-1)
  assert.equal(original.length,7)
  assert.equal(original.at(-1).tick,anchor.tick)
  assert.equal(featureSha(original.map(r => r.values)),memory.historyValueSha256)
  const chain = []
  let file = current.fileSha256, key = evolution(parent.record).commit.businessKey
  let previous = evolution(parent.record).commit.eventSha256
  for (let tick = current.tick; tick > anchor.tick; tick--) {
    const tr = await store.readNaturalTransition({identity:BASELINE_IDENTITY,businessKey:key})
    assert.equal(tr.status,'found',tr.message)
    const {receipt,event} = tr
    const offset = tick - anchor.tick
    assert.deepEqual([receipt.tick,receipt.stateVersion,receipt.eventCursor,receipt.fileSha256,receipt.eventSha256],
      [tick,anchor.stateVersion+offset,anchor.eventCursor+offset,file,previous])
    assert.deepEqual([event.businessKey,event.eventKind,event.interval,event.eventSha256],[key,'evolution',day(tick),previous])
    const {capabilityRef,modelRef,inputRef,outputRef} = event.evidence
    assert.deepEqual([capabilityRef.id,capabilityRef.sha256,modelRef],[release.path,release.sha256,policy.modelRef])
    const artifact = ref => JSON.parse(bound({path:ref.id,sha256:ref.sha256}))
    const input = artifact(inputRef), output = artifact(outputRef)
    assert.deepEqual([input.identity,input.before.fileSha256,input.before.tick,input.before.eventCursor,input.head.eventSha256],
      [BASELINE_IDENTITY,event.before.expectedFileSha256,tick-1,receipt.eventCursor-1,event.previousEventSha256])
    assert.equal(input.randomBeforeSha256,digest(parent.record.randomState))
    assert.deepEqual([input.interval,output.inputSha256,output.historyValueSha256],
      [event.interval,inputRef.sha256,input.historyValueSha256])
    assert.equal(output.checkpointSha256,policy.modelRef.sha256)
    assert(output.values.length === 4 && output.values.every(Number.isFinite))
    chain.unshift({input,row:{tick,logicalStartUtc:event.interval.logicalStartUtc,logicalEndUtc:event.interval.logicalEndUtc,
      values:output.values,capability:capabilityRef,businessKey:key,eventSha256:previous,fileSha256:file,outputSha256:outputRef.sha256}})
    file = event.before.expectedFileSha256
    key = input.head.businessKey
    previous = event.previousEventSha256
  }
  assert.deepEqual([file,key,previous],[anchor.store.sha256,anchor.businessKey,anchor.eventSha256],'unrelated weather ancestor')
  for (const {input,row} of chain) {
    assert.deepEqual(input.history,original.map(r => r.values),'weather history differs from the previous seven commits')
    assert.equal(input.historyValueSha256,featureSha(input.history))
    original.shift()
    original.push(row)
  }
  return original
}

async function verifyHistoryBudget(adapter, rows, parent) {
  const {historyPolicy:p} = adapter.policy
  if (p.summaryMode !== 'none') return
  const {maxBytes,maxEvents,minimumContextEvents} = p
  const originals = []
  const fetch = async ref => {
    const tr = await adapter.store.readNaturalTransition({identity:BASELINE_IDENTITY,businessKey:ref.businessKey})
    assert.equal(tr.status,'found',tr.message)
    assert.equal(tr.event.eventSha256,ref.eventSha256)
    return tr.event
  }
  for (const row of rows) {
    originals.push(await fetch(row))
    if (row.tick === adapter.memory.current.tick && row.eventSha256 !== adapter.memory.current.eventSha256) {
      const maintenance = await fetch(adapter.memory.current)
      assert.equal(maintenance.eventKind,'maintenance')
      originals.push(maintenance)
    }
  }
  const current = originals.at(-1)
  assert.equal(current.eventSha256,evolution(parent.record).commit.eventSha256)
  const history = weatherHistoryQuery(BASELINE_IDENTITY,{maxBytes,maxEvents,minimumContextEvents},originals,current)
  const receipt = adapter.api.history.validateWorldEvolutionHistory(history)
  assert.equal(receipt.status,'chain_matches_supplied_anchors')
}

function verifyPrepared(api, parent, original, step, policy, release, limits) {
  const {reservation, intent, input, output, request, native} = step
  const {record, event} = request
  const prior = parent.record
  const target = prior.tick+1
  const directory = intent.request.path.slice(0,-'request.json'.length)
  assert(directory.startsWith('.runtime/ai-painter/world-weather-service/'+BASELINE_IDENTITY.worldId+'/'))
  assert(directory.endsWith('/steps/'+target+'/'))
  assert.deepEqual(json(directory+'intent.json'),intent)
  for (const [key,record] of Object.entries({request, input, output, process:native})) {
    assert.equal(intent[key].path,directory+key+'.json')
    assert.deepEqual(JSON.parse(bound(intent[key])),record,'prepared '+key+' bytes do not match')
  }
  const originalReservation = read(directory+'reservation.json',65536)
  assert.deepEqual(JSON.parse(originalReservation),reservation)
  const claim = json(directory+'worker-claim.json')
  assert.deepEqual([claim.pid,claim.reservationSha256,claim.inputSha256,claim.historyValueSha256,claim.batchId],
    [output.pid,sha(originalReservation),intent.input.sha256,original.historyValueSha256,reservation.batchId])
  assert.match(native.guard.identity,/^[0-9a-f-]{36}$/)
  const observed = json('.runtime/ai-painter/owned-worker-guards/'+native.guard.identity+'-native/cleanup-observation.json')
  assert(validateNativeJobReceipt({proof:native.proof,ownerPid:native.ownerIdentity.pid,bindingBase64:observed.bindingBase64,
    ownerClosed:native.ownerClosed,protocolError:native.protocolError,stdoutBytes:native.streamBytes.stdout,stderrBytes:native.streamBytes.stderr}))
  const {guard} = JSON.parse(Buffer.from(observed.bindingBase64,'base64'))
  assert.deepEqual([guard.identity,guard.runnerPid,observed.rootPid,observed.activeProcessesAfterCleanup],
    [native.guard.identity,reservation.serverPid,output.pid,0])
  assert.deepEqual(head(parent), original.before)
  assert.deepEqual([reservation.worldId,reservation.tick,reservation.inputSha256,reservation.historyValueSha256],
    [BASELINE_IDENTITY.worldId,target,intent.input.sha256,original.historyValueSha256])
  assert.deepEqual(reservation.capability, release)
  assert.equal(reservation.budget.sha256, policy.resourceContractRef.sha256)
  assert.equal(reservation.budget.path, policy.resourceContractRef.id)
  assert(reservation.batchBounds[0] <= target && reservation.batchBounds[1] >= target)
  for (const [k,v] of Object.entries(original)) assert.deepEqual(input[k], v, 'weather input mismatch: '+k)
  assert.deepEqual([native.proof.stopReason,native.proof.cleanupError,native.proof.observationError], [null,null,null])
  assert(Number.isFinite(native.elapsedMs) && native.elapsedMs > 0 && native.elapsedMs <= limits.workerSecondsMaximum * 1000)
  assert.deepEqual([native.proof.exitCode,native.proof.rootPid,native.ownerClosed,native.liveOwnerCleanupConfirmed,
    native.guardReleaseConfirmed,native.cleanupConfirmed], [0,output.pid,true,true,true,true])
  const job = output.job
  assert(job.cpuAffinityCount === limits.cpuThreadsMaximum && job.maxProcesses === 1 &&
    job.maxCommittedBytes === limits.maxCommittedMemoryMiB * 2**20 &&
    Number.isSafeInteger(job.peakCommittedBytes) && job.peakCommittedBytes > 0 && job.peakCommittedBytes <= job.maxCommittedBytes)
  assert.deepEqual([output.inputSha256,output.historyValueSha256,output.checkpointSha256,output.modelForwards,output.trainingUpdates],
    [intent.input.sha256,original.historyValueSha256,policy.modelRef.sha256,1,0])
  assert.equal(input.modelSha256,output.checkpointSha256)
  assert.deepEqual([input.scope,input.originalCutoffUtc],['production',WEATHER_EPOCH])
  api.transaction.snapshotNaturalWorldTransition(request)
  assert.deepEqual([request.expectedTick,request.expectedStateVersion,request.expectedFileSha256],
    [prior.tick,prior.stateVersion,parent.fileSha256])
  const {weather} = evolution(record)
  assert.equal(event.eventKind,'evolution')
  assert.equal(event.policyRef.version,policy.capabilityRef.version)
  assert.deepEqual(JSON.parse(bound({path:event.policyRef.id,sha256:event.policyRef.sha256})),policy)
  assert.deepEqual(event.identity,original.identity)
  assert.deepEqual(event.interval,original.interval)
  assert.deepEqual([record.tick,record.eventCursor,record.stateVersion],[target,prior.eventCursor+1,prior.stateVersion+1])
  assert.deepEqual([event.previousEventSha256,event.businessKey],[original.head.eventSha256,intent.businessKey])
  assert.deepEqual(event.evidence.modelRef,policy.modelRef)
  assert.deepEqual(event.evidence.validatorRef,policy.validatorRef)
  const ref = a => ({id:a.path,version:policy.capabilityRef.version,sha256:a.sha256})
  assert.deepEqual(event.evidence.capabilityRef,ref(release))
  assert.deepEqual(event.evidence.inputRef,ref(intent.input))
  assert.deepEqual(event.historyInputRef,event.evidence.inputRef)
  assert.deepEqual(event.evidence.outputRef,ref(intent.output))
  assert.deepEqual(event.reasonRefs,[intent.output.sha256,intent.input.sha256,intent.process.sha256])
  assert.deepEqual(invariant(record),invariant(prior))
  assert.deepEqual(record.randomState,prior.randomState)
  assert.deepEqual([weather.origin,weather.period,weather.fieldOrder,weather.units,weather.values],
    ['model_predicted',original.interval,original.fieldOrder,original.units,output.values])
  const beforeValues = {}, changes = []
  assert.equal(output.values.length,4)
  for (const [i,field] of policy.domainFields.entries()) {
    const fieldId = field.fieldId, previous = original.history.at(-1)[i]
    assert.equal(fieldId,'environment.'+original.fieldOrder[i])
    beforeValues[fieldId] = previous
    if (previous !== output.values[i]) changes.push({fieldId, operation:'replace', beforeValueSha256:digest(previous),
      newValue:output.values[i], reasonRefs:[intent.output.sha256]})
  }
  assert.deepEqual(changes,event.changes)
  const domain = api.domain.validateWorldEnvironmentDelta({policy,identity:original.identity,
    interval:original.interval,beforeValues,changes,result:changes.length ? 'changes' : 'no_change'})
  assert.equal(domain.domainValid,true)
}

// A crash after rename, or after receipt publication and before settlement,
// must never be paid for by another model call. The adapter verifies the native
// owner/claim, the charged slot and the immutable intent on each read.
async function settle(adapter, parent, input, pending) {
  const {api, store, policy, release, limits} = adapter
  const sealed = structuredClone(await adapter.verifyIntent(pending))
  assert.deepEqual([sealed.reservation.slotToken, sealed.reservation.batchId, sealed.reservation.lifetime],
    [pending.token,pending.batchId,adapter.contract.lifetime])
  verifyPrepared(api,parent,input,sealed,policy,release,limits)
  const {event} = sealed.request
  const q = {identity:input.identity,businessKey:event.businessKey}
  await adapter.recheck(pending)
  let tr = await store.readNaturalTransition(q)
  if (pending.journal) {
    assert.deepEqual([pending.journal.businessKey,pending.journal.eventSha256],[event.businessKey,event.eventSha256])
    assert.equal(pending.journal.before.fileSha256, input.before.fileSha256)
    await adapter.recheck(pending)
    const recovered = await store.recoverNaturalTransition(q)
    assert.equal(recovered.ok,true,recovered.message)
  } else if (tr.status === 'empty') {
    const current = await store.readNatural(query)
    assert.deepEqual(head(current),input.before)
    await adapter.recheck(pending)
    const applied = await store.writeNaturalTransition(sealed.request)
    assert.equal(applied.ok,true,applied.message)
  } else assert.equal(tr.status,'found',tr.message)
  tr = await store.readNaturalTransition(q)
  assert.equal(tr.status,'found',tr.message)
  assert.deepEqual(tr.event,event)
  const current = await store.readNatural(query)
  const after = head(current)
  assert.deepEqual([after.fileSha256,after.tick,after.stateVersion,after.eventCursor],
    [tr.receipt.fileSha256,event.toTick,event.toStateVersion,event.cursor])
  assert.deepEqual(current.record.randomState,parent.record.randomState)
  assert.deepEqual(evolution(current.record).weather.values,sealed.output.values)
  await adapter.settleOnce(pending, tr.receipt)
  return current
}

export async function serveWeatherWindow(adapter) {
  const {clock} = adapter.api
  const {firstDay,lastDay,maximumNewSteps} = adapter.contract
  assert(Number.isSafeInteger(firstDay) && Number.isSafeInteger(lastDay) && firstDay >= 1 && lastDay <= 37)
  assert(Number.isSafeInteger(maximumNewSteps) && maximumNewSteps > 0 && maximumNewSteps <= lastDay - firstDay + 1)
  assert(maximumNewSteps <= 7)
  const last = firstDay + maximumNewSteps - 1
  const policy = adapter.policy.timePolicy
  assert.deepEqual([policy.simulationEpochUtc,policy.downtimeMode,policy.stepSeconds,policy.modelHorizonSeconds],
    [WEATHER_EPOCH,'freeze',WEATHER_STEP_SECONDS,WEATHER_STEP_SECONDS])
  let anchor, expected, committed = 0, recovered = 0
  for (;;) {
    const {parent, pending, remaining, charged, lifetime} = structuredClone(await adapter.readBoundState())
    assert.equal(lifetime,adapter.contract.lifetime)
    const before = head(parent)
    if (expected) assert.deepEqual(before,expected,'settled Store and accounting disagree')
    assert(before.tick >= firstDay-1 && before.tick <= last)
    assert.equal(charged, before.tick - firstDay + 1 + (pending ? 1 : 0))
    assert.equal(remaining,maximumNewSteps-charged)
    const rows = await readRolledRows(adapter,parent)
    if (before.tick === last) {
      assert(!pending && remaining === 0)
      assert.deepEqual(rows.at(-1).values, evolution(parent.record).weather.values)
      assert.deepEqual(head(await adapter.store.readNatural(query)),before)
      return {status:'window_exhausted',before,committed,recovered}
    }
    if (firstDay === 31) await verifyHistoryBudget(adapter,rows,parent)
    const input = bindWeatherHistory(parent,rows)
    if (pending) {
      assert.equal(pending.tick, before.tick + 1)
      if (!pending.intent) return {status:'charged_without_verified_intent',before,committed,recovered}
      expected = head(await settle(adapter,parent,input,pending))
      recovered++
      continue
    }
    const current = await adapter.store.readNatural(query)
    assert.deepEqual(head(current),before)
    await adapter.recheck()
    if (!anchor) anchor = clock.createWorldEvolutionClockAnchor({policy,
      lastCommittedLogicalEndUtc:input.interval.logicalStartUtc,monotonicNowMs:adapter.now(),recoveredPendingSteps:0})
    let batch
    do {
      await adapter.recheck()
      batch = clock.planWorldEvolutionBatch(anchor,{monotonicNowMs:adapter.now(),committedLogicalEndUtc:input.interval.logicalStartUtc,
        remainingStepBudget:remaining,remainingLogicalSeconds:remaining*WEATHER_STEP_SECONDS,maxBatchSteps:1})
      if (!batch.proposedSteps) await adapter.wait(batch.nextScheduleInMilliseconds)
    } while (!batch.proposedSteps)
    assert.deepEqual(batch.intervals,[input.interval])
    await adapter.recheck()
    const slot = await adapter.reserveOnce(structuredClone(input))
    assert.equal(slot.tick,before.tick+1)
    assert.equal(slot.mayStart,true,'charged slot cannot be reissued')
    const prepared = await adapter.runSupervised(structuredClone(slot),structuredClone(input))
    assert.deepEqual([prepared.tick,prepared.token,prepared.batchId],[slot.tick,slot.token,slot.batchId])
    expected = head(await settle(adapter,parent,input,prepared))
    committed++
  }
}
