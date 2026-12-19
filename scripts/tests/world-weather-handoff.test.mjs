import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {registerHooks} from 'node:module'
import {verifyContinuationWeatherCpu} from '../lib/world-weather-regression.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectScheduledServiceHandoff, inspectWeatherRepairHandoff, inspectWeatherFitUsage, weatherDevelopmentFailures, prepareWeatherBoundaryTask} from '../inspect-world-weather-handoff.mjs'
import {inspectCurrentWeatherInput,inspectCurrentWeatherMemory,prepareCurrentWeatherMemory} from '../lib/world-weather-memory-checkpoint.mjs'
import { inspectWeatherMemory } from '../lib/world-weather-history-selection.mjs'
import { loadLoopRuntime } from '../lib/world-evolution-runtime-loader.mjs'
import {remapJournal} from '../lib/world-initialized-evolution.mjs'
import { BASELINE_IDENTITY, baselineSha256 } from '../lib/natural-world-baseline-proof.mjs'
import { inspectWorldWeatherHandoff, verifyDay30TransferBoundary } from '../lib/world-weather-handoff.mjs'

const epoch = '2020-01-08T00:00:00.000Z'
const version = 'sakaerat-weather-153-scheduled-v5'
function coherentSnapshot() {
  const trace = Array.from({ length: 27 }, (_, i) => {
    const tick = i + 4
    return { tick, fileSha256: 'file-' + tick, eventSha256: 'event-' + tick, businessKey: 'key-' + tick, inputSha256: 'input-' + tick, modelVersion: version }
  })
  return {
    history: {
      identity: { ...BASELINE_IDENTITY }, originalCutoffUtc: epoch, maximumValidatedForecastDays: 30,
      before: { tick:30, stateVersion:31, eventCursor:31, fileSha256:'file-30' },
      head: { eventSha256:'event-30', businessKey:'key-30' }, historyValueSha256:'history',
      verifiedTrace:trace,
    },
    cfg: { identity:{ ...BASELINE_IDENTITY }, originalCutoffUtc:epoch, validatedForecastDays:30, version, origin:{tick:3} },
    ledger: {
      current: { scope:'lifetime', tick:30, file_sha:'file-30', event_sha:'event-30', business_key:'key-30', history_sha:'history' },
      slots:trace.map(e => ({ target_tick:e.tick, status:'committed', commit_file:e.fileSha256, commit_event:e.eventSha256, input_sha:e.inputSha256, token:'slot-' + e.tick })),
      batches:Array.from({length:14},(_,i) => ({ seq:i+1 })),
    },
    loggedUsage: { outstanding:null, scope:'lifetime', chargedModelStartSlots:27, batchesIssued:14, cumulativeIncludingPriorDays:30,
      remainingModelStarts:0,remainingBatchIssues:0,remainingAuthorizedDays:0,remainingOriginalValidatedDays:0,committedTick:30 },
    usage:{ remaining:0, outstanding:null, accounted:27, reserved:27, batches:14 },
  }
}

test('same-world receipt, original lifetime and every settled model charge agree', () => {
  verifyDay30TransferBoundary(coherentSnapshot())
})

test('mixed world, cutoff, version, certificate, stale cursor or historical digest cannot count', () => {
  for (const change of [
    x => { x.history.identity.worldId = 'different' },
    x => { x.cfg.identity.regionId = 'foreign' },
    x => { x.history.originalCutoffUtc = '2020-02-07T00:00:00.000Z' },
    x => { x.cfg.version = 'unsigned-successor' },
    x => { x.cfg.validatedForecastDays = 37 },
    x => { x.history.before.stateVersion = 30 },
    x => { x.history.before.eventCursor = 30 },
    x => { x.ledger.current.file_sha = 'previous-store' },
    x => { x.ledger.current.event_sha = 'previous-event' },
    x => { x.ledger.current.history_sha = 'replaced-history' },
  ]) {
    const x=coherentSnapshot()
    change(x)
    assert.throws(() => verifyDay30TransferBoundary(x))
  }
})

test('unresolved, failed, repeated or missing model claims fail even with an exhausted summary', () => {
  for (const change of [
    x => { x.usage.outstanding = 'reserved' },
    x => { x.loggedUsage.outstanding = { tick:31,status:'failed' } },
    x => { x.ledger.slots[13].status = 'reserved' },
    x => { x.ledger.slots[13].status = 'failed' },
    x => { x.ledger.slots[1].token = x.ledger.slots[0].token },
    x => { x.history.verifiedTrace[1].businessKey = x.history.verifiedTrace[0].businessKey },
    x => { x.ledger.slots[1].target_tick = 4 },
    x => { x.ledger.slots.splice(2,1) },
    x => { x.ledger.batches.pop() },
    x => { x.history.verifiedTrace[4].inputSha256 = 'wrong-input' },
    x => { x.loggedUsage.remainingOriginalValidatedDays = 7 },
    x => { x.loggedUsage.chargedModelStartSlots = 0 },
  ]) {
    const x=coherentSnapshot()
    change(x)
    assert.throws(() => verifyDay30TransferBoundary(x))
  }
})

test('the production inspector accepts no injected path, release or permission', async () => {
  await assert.rejects(inspectWorldWeatherHandoff({path:'fixture', worldId:'other', successorApproved:true}), /fixed production handoff/)
})

test('the first continuation input uses seven committed weather outputs from the fixed world', async () => {
  const {current, predecessor, hypotheticalWindow, evidence} = await inspectWorldWeatherHandoff()
  const input = hypotheticalWindow.firstInput
  assert.equal(hypotheticalWindow.authorizedModelStarts, 0)
  assert.deepEqual(input.identity, BASELINE_IDENTITY)
  assert.equal(input.before.fileSha256, current.fileSha256)
  assert.equal(input.head.eventSha256, current.eventSha256)
  assert.deepEqual(input.history.map(row => row.tick), [24,25,26,27,28,29,30])
  assert.deepEqual(input.fieldOrder, ['PRECTOTCORR', 'RH2M', 'T2M', 'WS2M'])
  assert.deepEqual(input.units, ['mm/day', '%', 'C', 'm/s'])
  assert.equal(input.historyValueSha256, 'd188b9c48c8da35929b9947104aec654ffabafb3283f272aadc0a16063fc60dd')
  assert.deepEqual(input.interval, {logicalStartUtc:'2020-02-07T00:00:00.000Z', logicalEndUtc:'2020-02-08T00:00:00.000Z', durationSeconds:86400})
  for (const [index, row] of input.history.entries()) {
    assert.equal(row.capability.version, version)
    assert.match(row.outputSha256, /^[a-f0-9]{64}$/u)
    if (index) assert.equal(input.history[index - 1].logicalEndUtc, row.logicalStartUtc)
  }
  assert.equal(input.history.at(-1).fileSha256, predecessor.finalCommit.fileSha256)
  assert.equal(input.history.at(-1).eventSha256, predecessor.finalCommit.eventSha256)
  assert.equal(input.before.fileSha256, baselineSha256(fs.readFileSync(evidence.store.path)))
  assert.equal(input.head.eventSha256, evidence.committedEventSha256)
  assert.equal(current.tick, predecessor.finalCommit.tick)
  assert.equal(current.historyValueSha256, predecessor.finalCommit.historyValueSha256)
  assert.equal(input.history.at(-1).logicalEndUtc, input.interval.logicalStartUtc)
})

test('a bounded memory read includes maintenance, reports omitted days, and preserves both budgets', async () => {
  const {current, evidence, predecessorMemory:memory, hypotheticalWindow} = await inspectWorldWeatherHandoff()
  const input = hypotheticalWindow.firstInput
  assert.equal(memory.wholeWindow, 'exceeds_event_budget')
  assert.equal(memory.completeWeatherContext, false)
  assert.equal(memory.limits.maxEvents, 4)
  assert.equal(memory.selected.length, 4)
  assert.equal(memory.suffix.head.eventSha256, current.eventSha256)
  assert.equal(memory.suffix.status, 'chain_matches_supplied_anchors')
  assert(memory.suffix.inputBytes <= memory.limits.maxBytes)
  const readEvent = e => JSON.parse(fs.readFileSync(evidence.store.path + '.evolution/' + e.businessKey + '.' + e.eventSha256 + '.event.json'))
  const currentEvent = readEvent(current)
  const road = currentEvent.eventKind === 'maintenance'
  assert.equal(memory.requiredEventCount, road ? 8 : 7)
  assert.deepEqual(memory.selectedWeatherDays, road ? [28,29,30] : [27,28,29,30])
  assert.deepEqual(memory.missingWeatherDays, road ? [24,25,26,27] : [24,25,26])
  assert.equal(hypotheticalWindow.authorizedModelStarts, 0)

  const policy = JSON.parse(fs.readFileSync(memory.policyRef.id))
  const weatherEvents = input.history.map(readEvent)
  const {history} = await loadLoopRuntime(process.cwd())
  const args = {validate:history.validateWorldEvolutionHistory, policy, policyRef:memory.policyRef,
    input, weatherEvents, currentEvent}
  // A smaller test byte cap must fail closed even if the event count alone fits.
  const single = {...policy, historyPolicy:{...policy.historyPolicy, maxBytes:100}}
  const tooSmall = inspectWeatherMemory({...args, policy:single})
  assert.equal(tooSmall.suffix, null)
  assert.deepEqual(tooSmall.selected, [])
  assert.equal(tooSmall.completeWeatherContext, false)
  // Dropping an interior day must not produce a continuous, usable suffix.
  const incomplete = {...input, history:input.history.filter(row => row.tick !== 29)}
  assert.throws(() => inspectWeatherMemory({...args, input:incomplete,
    weatherEvents:weatherEvents.filter(event => event.toTick !== 29)}), /world_history_invalid:suffix_coverage/)
})

test('weather memory accepts only the fixed world and independently bound source programs', async t => {
  for (const entry of [inspectCurrentWeatherMemory, prepareCurrentWeatherMemory, inspectCurrentWeatherInput]) {
    assert.throws(() => entry({worldId:'other', authorized:true}), /takes no arguments/)
  }
  for (const name of ['world-weather-memory-summary.mjs', 'world-weather-handoff.mjs']) {
    await t.test(name, async child => {
      const original = fs.readFileSync('scripts/lib/' + name)
      const read = fs.readSync
      let observed = false
      child.mock.method(fs, 'readSync', function (fd, buffer, ...args) {
        const count = read.call(this, fd, buffer, ...args)
        if (buffer.subarray(0,count).equals(original)) { buffer[0] ^= 1; observed = true }
        return count
      })
      await assert.rejects(inspectCurrentWeatherMemory(), /weather memory binding changed/)
      assert(observed)
    })
  }
})

test('weather input inspection binds saved values and seven native receipts to the live head', async () => {
  const checkpoint = await inspectCurrentWeatherMemory()
  if (checkpoint.status === 'not_prepared') {
    await assert.rejects(inspectCurrentWeatherInput(), /has not been prepared/)
    return
  }
  const preview = await inspectCurrentWeatherInput()
  assert.deepEqual(preview.checkpoint,checkpoint)
  const {input} = preview
  assert.equal(input.historyInputRef.sha256,checkpoint.artifact.sha256)
  assert.equal(input.before.fileSha256,checkpoint.store.sha256)
  assert.equal(input.cutoffCursor,checkpoint.eventCursor)
  assert.equal(input.history.length,7)
  assert.equal(input.historyValueSha256,checkpoint.historyValueSha256)
  for (const [i,row] of input.history.entries()) {
    assert.equal(row.tick,checkpoint.firstWeatherDay+i)
    assert.equal(row.values.length,4)
    assert.equal(row.receipt.tick,row.tick)
    assert.deepEqual(row.receipt.identity,input.identity)
  }
  assert(preview.inputBytes <= preview.maxHistoryBytes)
  const handoff = await inspectWorldWeatherHandoff()
  assert.deepEqual(preview.serviceRelease, {
    registry:handoff.evidence.registry,
    previousCapability:handoff.predecessor.capability,
    previousBudget:handoff.predecessor.budget,
    previousRemainingStarts:handoff.predecessor.remainingModelStarts,
    successor:handoff.successor,
  })
  assert.equal(preview.serviceRelease.successor.eligible,false)
  assert.equal(preview.authorizedModelStarts,0)
  assert.equal(preview.productionAdmitted,false)
})

async function weatherMemoryFixture(t,handoff,tag) {
  const project = process.cwd()
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'weather-memory-test-')))
  t.after(() => {
    process.chdir(project)
    fs.rmSync(root, {recursive:true, force:true})
  })
  const recipeFile = 'data/ai-painter/system-governance/natural-world-weather-memory-summary-v1.json'
  const recipe = JSON.parse(fs.readFileSync(recipeFile))
  const archive = handoff.evidence.store.path + '.evolution'
  const rows = handoff.hypotheticalWindow.firstInput.history
  const headReceipt = path.join(archive, handoff.current.businessKey + '.receipt.json')
  const maintenance = handoff.current.businessKey !== rows.at(-1).businessKey
  const files = [recipeFile, recipe.summarizerRef.id, recipe.sourceValidationRef.id,
    ...recipe.sourceDependencies.map(r => r.path), handoff.evidence.store.path, handoff.evidence.registry.path,
    handoff.evidence.completed.path, handoff.evidence.terminal.path, finalStdout,
    '.runtime/ai-painter/controller-repair-reviews/first-world-service-offline-214-20261103/verify-through-30.json']
  for (const name of fs.readdirSync(archive)) {
    if (name.startsWith(handoff.current.businessKey + '.') || rows.some(row => name.startsWith(row.businessKey + '.'))) {
      files.push(path.join(archive, name))
    }
  }
  for (const file of files) {
    const dest = path.join(root, file)
    fs.mkdirSync(path.dirname(dest), {recursive:true})
    fs.copyFileSync(path.join(project, file), dest)
  }
  fs.mkdirSync(path.dirname(path.join(root, handoff.evidence.completed.path)), {recursive:true})

  if (maintenance) {
    // Relocate only the private transaction's absolute Store path and its derived id.
    // Keep all snapshot, receipt and event bytes identical to the settled originals.
    const marker = path.join(root, archive, handoff.current.businessKey+'.'+handoff.current.eventSha256+'.commit.json')
    const store = handoff.evidence.store.path
    fs.writeFileSync(marker, remapJournal(fs.readFileSync(marker), path.join(project,store), path.join(root,store)))
  }

  // Replay only the already authenticated handoff. All checkpoint publication,
  // file verification and native receipt reads use the real code on private bytes.
  const moduleUrl = new URL('../lib/world-weather-memory-checkpoint.mjs?'+tag, import.meta.url)
  const cliUrl = new URL('../inspect-world-weather-handoff.mjs?'+tag, import.meta.url)
  const savedHandoff = 'data:text/javascript,' + encodeURIComponent(
    'export let reads=0; export async function inspectWorldWeatherHandoff(){ reads++; return ' + JSON.stringify(handoff) + '}')
  const hook = registerHooks({resolve(spec, context, next) {
    if (context.parentURL === moduleUrl.href && spec === './world-weather-handoff.mjs')
      return {url:savedHandoff, shortCircuit:true}
    if (context.parentURL === cliUrl.href && spec === './lib/world-weather-memory-checkpoint.mjs')
      return {url:moduleUrl.href, shortCircuit:true}
    return next(spec, context)
  }})
  let isolated, service
  try {
    isolated = await import(moduleUrl.href)
    service = await import(cliUrl.href)
  } finally { hook.deregister() }
  const counter = await import(savedHandoff)
  async function readDefault(status) {
    const before = counter.reads
    const result = await service.inspectScheduledServiceHandoff()
    assert.equal(counter.reads, before + 1, 'one authenticated handoff per report')
    assert.equal(result.serviceReturn.status, 'verified')
    assert.equal(result.predecessor.status, 'verified_exhausted')
    assert.equal(result.nextWeatherInput.status, status)
    assert.equal(result.nextWeatherInput.authorizedModelStarts, 0)
    assert.equal(result.nextWeatherInput.productionAdmitted, false)
    assert.equal(result.nextWeatherInput.successorEligible, false)
    assert(!('history' in result.nextWeatherInput))
    return result.nextWeatherInput
  }
  process.chdir(root)
  return {root,archive,rows,headReceipt,maintenance,isolated,service,readDefault}
}

test('weather memory remains bound while projecting all seven native receipts', async t => {
  const handoff = await inspectWorldWeatherHandoff()
  const {root,archive,rows,headReceipt,maintenance,isolated,readDefault} = await weatherMemoryFixture(t,handoff,'private-checkpoint')
  const serviceDir = path.dirname(handoff.evidence.completed.path)
  const beforeFiles = fs.readdirSync(serviceDir)
  await readDefault('not_prepared')
  assert.deepEqual(fs.readdirSync(serviceDir), beforeFiles)
  const [a,b] = await Promise.all([isolated.prepareCurrentWeatherMemory(), isolated.prepareCurrentWeatherMemory()])
  assert.deepEqual(a,b)
  assert.equal(a.status,'verified')
  const artifact = path.join(root,a.artifact.path)
  const original = fs.readFileSync(artifact)
  const summary = await readDefault('verified')
  assert.equal(summary.rowCount, rows.length)
  assert.deepEqual([summary.firstWeatherDay, summary.lastWeatherDay], [rows[0].tick, rows.at(-1).tick])
  assert.equal(summary.cutoffCursor, handoff.current.eventCursor)
  assert.deepEqual(summary.head, handoff.hypotheticalWindow.firstInput.head)
  assert.equal(summary.store.sha256, handoff.current.fileSha256)
  assert.equal(summary.historyInputRef.sha256, baselineSha256(original))
  assert(summary.inputBytes > 0 && summary.inputBytes <= summary.maxHistoryBytes)
  const last = rows.at(-1)
  const lastRecord = path.join(root,archive,last.businessKey+'.'+last.fileSha256+'.record.json')
  for (const fault of ['replaced','missing']) {
    await t.test(fault, async child => {
      let fired = false
      const open = fs.openSync
      child.mock.method(fs,'openSync',function(file,...args) {
        if (!fired && file === lastRecord) {
          fired = true
          if (fault === 'missing') fs.unlinkSync(artifact)
          else {
            const other = Buffer.from(original)
            other[other.length-1] = 0x20 // Valid JSON with different bytes, even at the same size.
            fs.writeFileSync(artifact+'.replacement',other)
            fs.renameSync(artifact+'.replacement',artifact)
          }
        }
        return open.call(this,file,...args)
      })
      try {
        await assert.rejects(isolated.inspectCurrentWeatherInput(),fault === 'missing'
          ? /ENOENT|weather memory.*missing/ : /saved weather memory differs/)
        assert(fired)
        fs.writeFileSync(artifact,original)
        fired = false
        const reported = await readDefault(fault === 'missing' ? 'unavailable' : 'conflict')
        assert(!('historyInputRef' in reported))
      } finally {
        fs.writeFileSync(artifact,original)
        assert(fired, 'fault must occur during the last native history row')
      }
    })
  }
  const first = rows[0]
  const earlier = [
    {suffix:'receipt.json', fault:'missing', status:'unavailable'},
    {suffix:first.eventSha256+'.event.json', fault:'changed', status:'conflict'},
  ]
  for (const {suffix, fault, status} of earlier) {
    await t.test(fault + ' first history source while reading the seventh row', async child => {
      const prior = path.join(root, archive, first.businessKey+'.'+suffix)
      const originalBytes = fs.readFileSync(prior)
      let fired = false
      const open = fs.openSync
      child.mock.method(fs, 'openSync', function (file, ...args) {
        if (!fired && file === lastRecord) {
          fired = true
          if (fault === 'missing') fs.unlinkSync(prior)
          else {
            const changed = Buffer.from(originalBytes)
            changed[changed.length - 1] ^= 1
            fs.writeFileSync(prior, changed)
          }
        }
        return open.call(this, file, ...args)
      })
      try {
        const reported = await readDefault(status)
        assert(fired)
        assert.equal(reported.reason, fault === 'missing' ? 'evidence_missing' : 'saved_input_verification_failed')
        assert(!('historyInputRef' in reported))
        fs.writeFileSync(prior, originalBytes)
        fired = false
        await assert.rejects(isolated.inspectCurrentWeatherInput(), fault === 'missing'
          ? /ENOENT/ : /weather history source changed/)
        assert(fired)
      } finally {
        fs.writeFileSync(prior, originalBytes)
      }
      assert.deepEqual(await readDefault('verified'), summary)
    })
  }
  if (maintenance) {
    for (const [name, suffix, status] of [
      ['missing maintenance event', handoff.current.eventSha256+'.event.json', 'unavailable'],
      ['changed maintenance marker', handoff.current.eventSha256+'.commit.json', 'conflict'],
    ]) {
      await t.test(name + ' during the seventh weather row', async child => {
        const target = path.join(root, archive, handoff.current.businessKey+'.'+suffix)
        const prior = fs.readFileSync(target)
        let fired = false
        const open = fs.openSync
        child.mock.method(fs, 'openSync', function (file, ...args) {
          if (!fired && file === lastRecord) {
            fired = true
            if (status === 'unavailable') fs.unlinkSync(target)
            else fs.writeFileSync(target, JSON.stringify({...JSON.parse(prior), state:'prepared'}))
          }
          return open.call(this, file, ...args)
        })
        try {
          const result = await readDefault(status)
          assert(fired)
          assert.equal(result.reason, status === 'unavailable' ? 'evidence_missing' : 'saved_input_verification_failed')
          assert(!('historyInputRef' in result))
          await assert.rejects(isolated.inspectCurrentWeatherInput(), status === 'unavailable' ? /ENOENT/ : /head_journal/)
        } finally { fs.writeFileSync(target, prior) }
        assert.deepEqual(await readDefault('verified'), summary)
      })
    }
  }
  await t.test('loss of the current receipt during the seventh row leaves the service receipt readable', async child => {
    const originalReceipt = fs.readFileSync(headReceipt)
    const open = fs.openSync
    let removed = false
    child.mock.method(fs, 'openSync', function(file, ...args) {
      if (!removed && file === lastRecord) {
        fs.unlinkSync(headReceipt)
        removed = true
      }
      return open.call(this, file, ...args)
    })
    try {
      const check = await readDefault('unavailable')
      assert.equal(check.reason, 'evidence_missing')
      assert(removed)
    } finally { fs.writeFileSync(headReceipt, originalReceipt) }
  })
  await t.test('a changed same-day head invalidates only the input check', async () => {
    const store = handoff.evidence.store.path
    const saved = fs.readFileSync(store)
    try {
      fs.writeFileSync(store,Buffer.concat([saved,Buffer.from('\n')]))
      const changed = await readDefault('conflict')
      assert(!('head' in changed))
    } finally { fs.writeFileSync(store,saved) }
    assert.deepEqual(await readDefault('verified'),summary)
  })
  const clean = await isolated.inspectCurrentWeatherInput()
  assert.equal(clean.input.history.length,7)
  assert.equal(clean.input.historyInputRef.sha256,baselineSha256(original))
})

test('the historical event budget counts committed sources in each actual seven-row input', async () => {
  const proof = await verifyContinuationWeatherCpu()
  const {scheduled, continuation} = proof.historyPolicyAudit
  assert.equal(scheduled.maxEvents, 4)
  assert.equal(scheduled.maxBytes, 65536)
  assert.equal(scheduled.summaryMode, 'none')
  assert.deepEqual([scheduled.withinEventBudget, scheduled.overEventBudget], [1, 26])
  assert.deepEqual(scheduled.windows.map(row => row.day), Array.from({length:27}, (_, i) => 4+i))
  for (const row of scheduled.windows) {
    const count = Math.min(row.day, 7)
    assert.deepEqual([row.selectedEvents, row.externalRows], [count, 7-count])
    assert.equal(row.status, row.day === 4 ? 'within_event_budget' : 'exceeds_event_budget')
    assert.match(row.inputSha256, /^[a-f0-9]{64}$/u)
  }
  assert.equal(continuation.maxEvents, 4)
  assert.deepEqual(continuation.windows.map(row => row.day), proof.days)
  assert(continuation.windows.every(row => row.selectedEvents === 7 && row.status === 'exceeds_event_budget'))
  assert.equal(proof.lifecycle.state, 'rejected')
  assert.equal(proof.lifecycle.evidence.sha256, '6263f944c4757ccee8a76781b96c7e365836987817435011f08ec2ac011f7e44')
  assert.deepEqual(proof.lifecycle.failureCodes, ['oneNormalizedMaeBelowPersistence', 'oneNormalizedMaeBelowParent'])
  assert.equal(proof.productionAdmitted, false)
})

function hideEvidenceFromReader(t, relative) {
  const original = fs.lstatSync
  const name = path.join(fs.realpathSync('.runtime'), relative)
  let observed = false
  t.mock.method(fs, 'lstatSync', function (file, ...args) {
    if (file === name) {
      observed = true
      throw Object.assign(new Error('missing original ' + relative), {code:'ENOENT'})
    }
    return original.call(this, file, ...args)
  })
  return () => assert.equal(observed, true)
}

test('handoff refuses a road-maintained world if its migration evidence cannot be read', async t => {
  const store = 'data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json'
  const record = JSON.parse(fs.readFileSync(store))
  const commit = record.worldState.payload.environment.evolution.commit
  const event = JSON.parse(fs.readFileSync(store + '.evolution/' + commit.businessKey + '.' + commit.eventSha256 + '.event.json'))
  if (event.eventKind !== 'maintenance') return t.skip('the live Store has no road maintenance')
  const ref = event.evidence.migrationArtifactRef
  assert(ref.id.startsWith('.runtime/'))
  const seen = hideEvidenceFromReader(t, ref.id.slice('.runtime/'.length))
  await assert.rejects(inspectWorldWeatherHandoff(), {code:'ENOENT'})
  seen()
})

test('a missing scheduled model input cannot be replaced by the later CPU summary', async t => {
  const seen = hideEvidenceFromReader(t, 'ai-painter/world-weather-service/mvp-natural-world-001/steps/5/input.json')
  const proof = await verifyContinuationWeatherCpu()
  assert.deepEqual(proof.historyPolicyAudit.scheduled, {status:'unverifiable', reason:'scheduled_history_evidence_missing'})
  assert.deepEqual([proof.verifiedForwards, proof.productionAdmitted], [7, false])
  seen()
})

test('historical CPU evidence remains readable when the lifecycle disposition is unavailable', async t => {
  const seen = hideEvidenceFromReader(t, 'ai-painter/capability-lifecycle/sakaerat-weather-300-continuation-v6/state.json')
  const proof = await verifyContinuationWeatherCpu()
  seen()
  assert.deepEqual(proof.lifecycle, {state:null, evidence:null, reason:'lifecycle_evidence_missing'})
  assert.deepEqual([proof.verifiedForwards, proof.reproduction.valuesCompared, proof.productionAdmitted], [7, 28, false])
})

test('a missing original CPU worker claim invalidates the numerical proof', async t => {
  const contract = JSON.parse(fs.readFileSync('data/ai-painter/system-governance/sakaerat-weather-continuation-cpu-v6.json'))
  const claim = contract.launches[2].claim.path
  const seen = hideEvidenceFromReader(t, path.relative('.runtime', claim))
  await assert.rejects(verifyContinuationWeatherCpu(), {code:'ENOENT'})
  seen()
})

test('the archived history audit binds both the original commit marker and its receipt', async t => {
  const contract = JSON.parse(fs.readFileSync('data/ai-painter/system-governance/sakaerat-weather-continuation-cpu-v6.json'))
  const {formalHead} = JSON.parse(fs.readFileSync(contract.committedResult.path))
  const {head} = JSON.parse(fs.readFileSync(contract.condition.path)).actualInput
  const prefix = formalHead.path + '.evolution/' + head.businessKey + '.'
  for (const [suffix, error] of [[head.eventSha256 + '.commit.json', /unregistered scheduled history marker/], ['receipt.json', /fileSha256/]]) {
    await t.test(suffix, async context => {
      const original = fs.readFileSync(prefix + suffix)
      const modified = Buffer.from(original)
      // Replace one hex digit without altering JSON syntax or byte length.
      const offset = original.indexOf(formalHead.sha256)
      assert(offset >= 0)
      modified[offset] = modified[offset] === 48 ? 49 : 48
      const read = fs.readSync
      let injected = false
      context.mock.method(fs, 'readSync', function (fd, buffer, ...args) {
        const size = read.call(this, fd, buffer, ...args)
        if (size === original.length && buffer.subarray(0, size).equals(original)) {
          modified.copy(buffer)
          injected = true
        }
        return size
      })
      await assert.rejects(verifyContinuationWeatherCpu(), error)
      assert.equal(injected, true)
    })
  }
})

const finalService = '.runtime/ai-painter/world-weather-service/mvp-natural-world-001'
const finalStdout = finalService + '/launches/scheduled-weather-v5-production-14/stdout.log'

test('the service itself returned the final receipt and reported the separate status read at the same committed head', async () => {
  const result = await inspectScheduledServiceHandoff()
  const end = JSON.parse(fs.readFileSync(result.evidence.completed.path))
  const exit = JSON.parse(fs.readFileSync(result.evidence.terminal.path))
  const reported = fs.readFileSync(finalStdout)
  assert.deepEqual(JSON.parse(reported), result.evidence.completed)
  assert.deepEqual(result.serviceReturn, {status:'verified', outcome:'cumulative_lifetime_exhausted', serverPid:exit.processId,
    statusReaderPid:end.recovered.pid, committedTick:30, logicalTimeEarnedDuringDowntime:0,
    stdout:{path:finalStdout, sha256:baselineSha256(reported), bytes:reported.length}})
  assert.notEqual(result.serviceReturn.statusReaderPid, result.serviceReturn.serverPid)
  assert.equal(result.hypotheticalWindow.authorizedModelStarts, 0)
  const next = result.nextWeatherInput
  assert.equal(next.productionAdmitted,false)
  if (next.status === 'verified') {
    assert.equal(next.stateVersion,result.current.stateVersion)
    assert.equal(next.cutoffCursor,result.current.eventCursor)
    assert.equal(next.historyValueSha256,result.current.historyValueSha256)
    assert.equal(next.head.eventSha256,result.current.eventSha256)
    assert.equal(next.lastWeatherDay,result.predecessor.finalCommit.tick)
  } else assert.equal(next.status,'not_prepared')
})

test('missing process evidence leaves the settled ledger readable', async t => {
  for (const [relative, reason] of [
    [finalStdout.slice('.runtime/'.length), 'service_stdout_missing'],
    ['ai-painter/controller-repair-reviews/first-world-service-offline-214-20261103/verify-through-30.json', 'original_service_readback_missing'],
  ]) {
    await t.test(reason, async child => {
      const observed = hideEvidenceFromReader(child, relative)
      const result = await inspectScheduledServiceHandoff()
      observed()
      assert.deepEqual(result.serviceReturn, {status:'unavailable', reason})
      assert.equal(result.predecessor.status, 'verified_exhausted')
    })
  }
})

test('the returned receipt must match the process output, offline clock and original work record', async t => {
  const original = fs.readFileSync(finalService + '/completed-14.json')
  const stdout = fs.readFileSync(finalStdout)
  const pid = JSON.parse(original).recovered.pid
  for (const [field, value, replacement, changeStdout, error] of [
    ['logicalTimeEarnedDuringDowntime', 0, 9, false, /different completion receipt/],
    ['logicalTimeEarnedDuringDowntime', 0, 9, true, /credited offline time/],
    ['pid', pid, 99999, true, /differs from original service work record/],
  ]) {
    await t.test(error.source, async child => {
      const changed = Buffer.from(original.toString().replace(`"${field}": ${value}`, `"${field}": ${replacement}`))
      assert.equal(changed.length, original.length)
      assert.equal(JSON.parse(changed).recovered[field], replacement)
      const newStdout = Buffer.from(stdout.toString().replace(baselineSha256(original), baselineSha256(changed)))
      assert(!newStdout.equals(stdout))
      const read = fs.readSync
      child.mock.method(fs, 'readSync', function (fd, buffer, ...args) {
        const count = read.call(this, fd, buffer, ...args)
        const bytes = buffer.subarray(0, count)
        if (bytes.equals(original)) changed.copy(buffer)
        if (changeStdout && bytes.equals(stdout)) newStdout.copy(buffer)
        return count
      })
      await assert.rejects(inspectScheduledServiceHandoff(), error)
    })
  }
})

test('original service period and accounting resource limits agree with the released budget', async () => {
  const result = await inspectScheduledServiceHandoff()
  const period = result.archivedExecution
  assert.equal(period.status, 'verified')
  assert.equal(period.openedAtUtc, '2026-11-02T21:36:47.483Z')
  assert.equal(period.supervisedDeadlineUtc, '2026-11-02T22:06:47.483Z')
  assert.equal(period.completedAtUtc, '2026-11-02T21:53:06.695Z')
  assert.deepEqual(period.workerLimits, {cpuThreads:2, maxCommitMiB:1536, maxWorkerSeconds:30})
  assert.equal(period.maximumCumulativeWorkerSeconds, 810)
  assert.equal(period.maximumCumulativeWorkerArtifactBytes, 452984832)
  assert.equal(result.predecessor.remainingModelStarts, 0)
})

test('a missing activation leaves the independently verified completion and day 30 readable', async t => {
  const seen = hideEvidenceFromReader(t, finalService.slice('.runtime/'.length) + '/activation-1.json')
  const result = await inspectScheduledServiceHandoff()
  seen()
  assert.deepEqual(result.archivedExecution, {status:'unavailable', reason:'service_period_evidence_missing'})
  assert.equal(result.serviceReturn.status, 'verified')
  assert.equal(result.predecessor.remainingModelStarts, 0)
})

test('changed activation bytes invalidate the reported period even if the final receipt is intact', async t => {
  const bytes = fs.readFileSync(finalService + '/activation-1.json')
  const changed = Buffer.from(bytes.toString().replace('21:36:47.483Z', '21:36:48.483Z'))
  assert.equal(changed.length, bytes.length)
  assert(!changed.equals(bytes))
  const read = fs.readSync
  let observed = false
  t.mock.method(fs, 'readSync', function (fd, buffer, ...args) {
    const count = read.call(this, fd, buffer, ...args)
    if (buffer.subarray(0, count).equals(bytes)) { changed.copy(buffer); observed = true }
    return count
  })
  await assert.rejects(inspectScheduledServiceHandoff(), /service evidence changed during readback/)
  assert(observed)
})

test('historical resource usage comes from the 27 returned jobs and their bound native cleanup receipts', async () => {
  const result = await inspectScheduledServiceHandoff()
  assert.deepEqual(result.archivedWorkerUsage, {
    status:'verified', workers:27, firstTick:4, lastTick:30,
    totalWorkerElapsedMs:74261, maximumWorkerElapsedMs:3206, maximumPeakCommittedBytes:1024995328,
  })
  assert.equal(result.hypotheticalWindow.authorizedModelStarts, 0)
})

test('missing native cleanup leaves the completion readable and the measured usage unavailable', async t => {
  const archive = JSON.parse(fs.readFileSync('.runtime/ai-painter/controller-repair-reviews/first-world-service-offline-214-20261103/verify-through-30.json'))
  const missing = archive.sources[0].cleanup.path.slice('.runtime/'.length)
  const observed = hideEvidenceFromReader(t, missing)
  const result = await inspectScheduledServiceHandoff()
  observed()
  assert.deepEqual(result.archivedWorkerUsage, {status:'unavailable', reason:'worker_usage_evidence_missing'})
  assert.equal(result.serviceReturn.status, 'verified')
  assert.equal(result.archivedExecution.status, 'verified')
})

const repairCaseFile = '.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/WORLD-BASELINE-001-weather-stable-anomaly-20261214/delivery.json'


test('weather repair keeps the actual development refusal separate from completed training', t => {
  const result = inspectWeatherRepairHandoff()
  if (result.status === 'unavailable' && !fs.existsSync(repairCaseFile)) {
    assert.equal(result.mayRun,false)
    return t.skip('private development case not installed')
  }
  assert.equal(result.status,'budget_exhausted')
  assert.equal(result.failure.trainingStatus,'completed')
  assert.equal(result.failure.assessment,'declined_at_development')
  assert.equal(result.failure.passed,11)
  assert.deepEqual(result.failure.failed,['H1BelowPersistence','H1BelowParent','H30HumidityBelowParent'])
  assert.equal(result.failure.worldId,'mvp-natural-world-001')
  assert.deepEqual([result.failure.tick,result.failure.stateVersion,result.failure.eventCursor],[30,32,32])
  assert.equal(result.strategy.caseId,result.failure.caseId)
  assert.equal(result.strategy.retain.gates.length,14)
  assert.deepEqual(result.strategy.retain.stages,['development','2001','2009'])
  assert.equal(result.strategy.retain.requireIndependentReview,true)
  assert.equal(result.strategy.evidenceScope,'training_and_synthetic_only')
  assert.deepEqual([result.budget.maxFits,result.budget.charged,result.budget.remaining],[1,1,0])
  assert.equal(result.budget.reservedSeconds,result.budget.totalSeconds)
  assert.equal(result.registeredSuccessor,null)
  assert.deepEqual([result.mayRun,result.productionAdmitted,result.eligibilityGranted],[false,false,false])
  assert.deepEqual(inspectWeatherRepairHandoff(JSON.parse(JSON.stringify(result.intent))),{...result,replayed:true})
  assert.deepEqual(inspectWeatherRepairHandoff(),result)
  for (const key of Object.keys(result.intent)) {
    const other = inspectWeatherRepairHandoff({...result.intent,[key]:'other'})
    assert.equal(other.status,'rejected')
    assert.equal(other.reason,key === 'businessKey' ? 'foreign_repair_chain' : 'successor_binding_conflict')
    assert.equal(other.mayRun,false)
  }
  for (const extra of [{taskId:'replacement'}, {maxFits:2}, {registryRevision:5}, {mayRun:true}]) {
    assert.equal(inspectWeatherRepairHandoff({...result.intent,...extra}).reason,'successor_binding_conflict')
  }
})

test('weather repair denies substituted or missing evidence, including replacement during inspection', async t => {
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  for (const [name,reason] of [['slot-1.json','missing'],['terminal-1.json','invalid'],['allocation.json','invalid'],
    ['qualification.json','invalid'],['verdict.json','invalid'],['forecast-exit.json','invalid'],
    ['reentry-exit.json','invalid'],['coefficients.json','invalid'],['worker.py','invalid'],['world-weather-regression.mjs','invalid'],
    ['qualify.mjs','invalid'],['stationarity.log','invalid'],['constrained-solver.patch','invalid']]) {
    await t.test(name,child=>{
      let visits=0
      const old=fs.openSync
      child.mock.method(fs,'openSync',function(file,...args){
        if (path.basename(file) === name && ++visits === 2) {
          throw Object.assign(new Error('unavailable'),{code:reason==='missing' ? 'ENOENT' : 'EACCES'})
        }
        return old.call(this,file,...args)
      })
      const result=inspectWeatherRepairHandoff()
      assert.equal(visits,2)
      assert.equal(result.reason,'repair_evidence_'+reason)
      assert.equal(result.mayRun,false)
      assert.equal(result.intent,undefined)
    })
  }
  const old=fs.readSync
  let mutated=false
  t.mock.method(fs,'readSync',function(fd,bytes,offset,length,position){
    const n=old.call(this,fd,bytes,offset,length,position)
    if (position===0 && n>0 && bytes.subarray(0,n).includes('"knownMinimizers"')) {
      bytes[0]^=1
      mutated=true
    }
    return n
  })
  assert.equal(inspectWeatherRepairHandoff().reason,'repair_evidence_invalid')
  assert(mutated)
})

function budgetFixture() {
  const authoritySha = 'a'.repeat(64)
  const allocation = {id:'fixture',maxFits:2,maxConcurrent:1,perJobSeconds:60,totalSeconds:120,authoritySha}
  const limits = {...allocation,hardDeadlineUtc:'2026-01-01T12:00:00Z'}
  const entries = [1,2].map(slot => {
    const bindings = {design:authoritySha,program:String(slot).repeat(64)}
    const task = baselineSha256(Buffer.from(JSON.stringify(bindings)))
    const charge = {slot,budgetId:limits.id,authoritySha,task,bindings,reservedSeconds:60}
    const sha256 = baselineSha256(Buffer.from(JSON.stringify(charge)+'\n'))
    return {charge,sha256,terminal:{slot,chargeSha:sha256,wallMs:400,status:slot === 1 ? 'failed' : 'completed'}}
  })
  return {limits,authoritySha,allocation,entries,nowMs:Date.parse('2026-01-01T11:58:00Z')}
}

test('weather repair counts failed, interrupted and successful reservations across restart without resetting limits', () => {
  const input = budgetFixture()
  const result = inspectWeatherFitUsage(input)
  assert.deepEqual([result.charged,result.reservedSeconds,result.workerWallMs,result.remaining,result.status],
    [2,120,800,0,'budget_exhausted'])
  assert.deepEqual(inspectWeatherFitUsage(structuredClone(input)),result)
  const duplicate = structuredClone(input)
  const last = duplicate.entries[1]
  last.charge = {...duplicate.entries[0].charge,slot:2}
  last.sha256 = baselineSha256(Buffer.from(JSON.stringify(last.charge)+'\n'))
  last.terminal.chargeSha = last.sha256
  assert.throws(()=>inspectWeatherFitUsage(duplicate),/duplicate weather fit/)
  last.charge.bindings = Object.fromEntries(Object.entries(last.charge.bindings).reverse())
  last.charge.task = baselineSha256(Buffer.from(JSON.stringify(last.charge.bindings)))
  assert.notEqual(last.charge.task,duplicate.entries[0].charge.task)
  last.sha256 = baselineSha256(Buffer.from(JSON.stringify(last.charge)+'\n'))
  last.terminal.chargeSha = last.sha256
  assert.throws(()=>inspectWeatherFitUsage(duplicate),/duplicate weather fit/)
  const second = input.entries.pop()
  assert.equal(inspectWeatherFitUsage(input).status,'within_limits')
  input.nowMs += 60000
  assert.equal(inspectWeatherFitUsage(input).status,'deadline_insufficient')
  delete input.entries[0].terminal
  const interrupted = inspectWeatherFitUsage(input)
  assert.deepEqual([interrupted.status,interrupted.charged,interrupted.reservedSeconds],['previous_charge_unsettled',1,60])
  input.entries.push(second)
  assert.throws(()=>inspectWeatherFitUsage(input), /unsettled/)
})

test('weather repair rejects duplicate, foreign, substituted and excess charges before considering a successor', () => {
  for (const mutate of [
    input => input.entries.push(input.entries[0]),
    input => {input.allocation.maxFits++},
    input => {input.allocation.id='renamed'},
    input => {input.limits.totalSeconds--},
    input => {input.authoritySha='b'.repeat(64)},
    input => {input.entries[0].charge.slot=2},
    input => {input.entries[0].charge.budgetId='other'},
    input => {input.entries[0].charge.authoritySha='c'.repeat(64)},
    input => {input.entries[0].charge.bindings.program='d'.repeat(64)},
    input => {input.entries[1].charge.reservedSeconds=1},
    input => {input.entries[1].charge={...input.entries[0].charge,slot:2}},
    input => {input.entries[1].terminal.chargeSha=input.entries[0].sha256},
    input => {input.entries[1].terminal.status='claimed'},
    input => {input.entries[0].terminal.wallMs=60001},
  ]) {
    const input = budgetFixture()
    mutate(input)
    assert.throws(()=>inspectWeatherFitUsage(input),assert.AssertionError)
  }
})

function comparisonFixture() {
  const gates = {withinPhysicalBounds:true,day33ProcessRestart:true}
  const comparison = {}
  for (const [name,n] of Object.entries({H1:1,H7:7,H30:30,H37:37,tail:7,mixed:7})) {
    const row = norm => ({mae:Array(4).fill(norm),norm,n})
    comparison[name] = {candidate:row(1),parent:row(2),persistence:row(3)}
    gates[name+'BelowPersistence'] = true
    if (name === 'H1' || name === 'mixed') gates[name+'BelowParent'] = true
    if (['H30','H37','tail','mixed'].includes(name)) gates[name+'HumidityBelowParent'] = true
  }
  const verdict={origins:1,days:37,checked:6,restartedDays:38,forecast:11,reentry:12,scoreExit:0,passed:true,failures:[]}
  return {summary:{pass:14,gates,comparison},verdict,scale:[1,1,1,1]}
}

test('weather repair re-review preserves non-target humidity, safety and independent restart checks even after target improvement', () => {
  const {summary,verdict,scale} = comparisonFixture()
  assert.deepEqual(weatherDevelopmentFailures(summary,verdict,scale),[])
  summary.comparison.mixed.candidate = {n:7,mae:[0,2,0,0],norm:0.5}
  assert.throws(()=>weatherDevelopmentFailures(summary,verdict,scale))
  summary.gates.mixedHumidityBelowParent = false
  summary.pass--
  verdict.failures=['mixedHumidityBelowParent']
  verdict.passed=false
  assert.deepEqual(weatherDevelopmentFailures(summary,verdict,scale),['mixedHumidityBelowParent'])
  for (const gate of ['withinPhysicalBounds','day33ProcessRestart']) {
    const x = comparisonFixture()
    x.summary.gates[gate]=false
    x.summary.pass--
    assert.deepEqual(weatherDevelopmentFailures(x.summary,{...x.verdict,failures:[gate],passed:false},scale),[gate])
  }
  for (const mutate of [
    x=>{delete x.summary.gates.day33ProcessRestart},
    x=>{x.summary.gates.extra=true},
    x=>{x.summary.comparison.H1.parent.norm=1.9},
    x=>{x.summary.comparison.H30.candidate.n--},
    x=>{x.verdict.reentry=x.verdict.forecast},
    x=>{x.verdict.restartedDays--},
    x=>{x.verdict.scoreExit=1},
    x=>{x.scale[1]=0.9},
  ]) {
    const x=comparisonFixture()
    mutate(x)
    assert.throws(()=>weatherDevelopmentFailures(x.summary,x.verdict,x.scale))
  }
})

function archivedHandoffHook(archive,bytes) {
  return [
    "import fs from 'node:fs'",
    "import {registerHooks} from 'node:module'",
    "import {createHash} from 'node:crypto'",
    'const raw=fs.readFileSync('+JSON.stringify(archive)+')',
    "if(createHash('sha256').update(raw).digest('hex')!=="+JSON.stringify(baselineSha256(bytes))+")throw Error('archive changed')",
    "const data='data:text/javascript,'+encodeURIComponent('export async function inspectWorldWeatherHandoff(){return '+raw+'}')",
    "registerHooks({resolve(spec,c,next){if(c.parentURL?.endsWith('/world-weather-memory-checkpoint.mjs')&&spec==='./world-weather-handoff.mjs')return {url:data,shortCircuit:true};return next(spec,c)}})",
  ].join('\n')
}

test('weather repair in the scheduled report is bound to the verified Store and leaves the old service stop intact', async t => {
  const archive = path.join(path.dirname(path.dirname(repairCaseFile)),'day31-production-consumer-7jGM5R/handoff.json')
  if (!fs.existsSync(archive) || !fs.existsSync(repairCaseFile)) return t.skip('private handoff archive not installed')
  const bytes = fs.readFileSync(archive)
  assert.equal(baselineSha256(bytes),'de7f90fb8728b787b1cc94ac4a8559a93d17ea3247b03b019af311d14f209b36')
  // Use only the previous verified handoff at the historical qualification
  // boundary. No release, session, worker, or new qualification is created.
  const moduleUrl = new URL('../lib/world-weather-memory-checkpoint.mjs?repair-archive',import.meta.url)
  const cliUrl = new URL('../inspect-world-weather-handoff.mjs?repair-archive',import.meta.url)
  const source = 'data:text/javascript,' + encodeURIComponent(
    'export const handoff='+bytes.toString()+';export async function inspectWorldWeatherHandoff(){return structuredClone(handoff)}')
  const hook = registerHooks({resolve(spec, context, next) {
    if (context.parentURL === moduleUrl.href && spec === './world-weather-handoff.mjs')
      return {url:source,shortCircuit:true}
    if (context.parentURL === cliUrl.href && spec === './lib/world-weather-memory-checkpoint.mjs')
      return {url:moduleUrl.href,shortCircuit:true}
    return next(spec,context)
  }})
  let service, archiveModule
  try {
    service = await import(cliUrl.href)
    archiveModule = await import(source)
  } finally { hook.deregister() }
  const {handoff} = archiveModule
  const first = await service.inspectScheduledServiceHandoff()
  assert.equal(first.serviceReturn.status,'verified')
  assert.equal(first.predecessor.status,'verified_exhausted')
  assert.equal(first.nextWeatherInput.authorizedModelStarts,0)
  assert.equal(first.successor.eligible,false)
  assert.equal(first.weatherRepair.status,'budget_exhausted')
  assert.equal(first.weatherRepair.sourceSnapshot,'matches_verified_handoff')
  assert.equal(first.weatherRepair.registeredSuccessor,null)
  assert.equal(first.weatherRepair.reReviewRequest,null)
  assert.deepEqual(first.weatherRepair.intent,inspectWeatherRepairHandoff().intent)
  assert.equal(first.weatherRepair.boundaryTask.mayRun,false)
  // The real no-argument program uses a previously verified service handoff
  // only at the historical qualification boundary. No new qualification.
  const {spawnSync} = await import('node:child_process')
  const replayHook=archivedHandoffHook(archive,bytes)
  const cli = spawnSync(process.execPath,['--v8-pool-size=1','--import','data:text/javascript,'+encodeURIComponent(replayHook),
    'scripts/inspect-world-weather-handoff.mjs'],{cwd:process.cwd(),encoding:'utf8',timeout:20000,maxBuffer:524288,windowsHide:true})
  assert.equal(cli.status,0,cli.stderr.slice(0,240))
  const normal=JSON.parse(cli.stdout)
  assert.deepEqual(normal.serviceReturn,first.serviceReturn)
  assert.deepEqual(normal.nextWeatherInput,first.nextWeatherInput)
  assert.deepEqual(normal.weatherRepair.boundaryTask,first.weatherRepair.boundaryTask)
  assert.equal(normal.weatherRepair.sourceSnapshot,'matches_verified_handoff')
  assert.equal(normal.weatherRepair.status,'budget_exhausted')
  t.diagnostic('CLI archive replay '+cli.pid+' exit '+cli.status+' day '+normal.current.tick+' version '+normal.current.stateVersion+
    ' service '+normal.predecessor.status+' memory '+normal.nextWeatherInput.status+' task '+normal.weatherRepair.boundaryTask.status)
  const original = structuredClone(handoff)
  for (const mutate of [
    h=>{h.current.stateVersion--},h=>{h.current.fileSha256='0'.repeat(64)},
    h=>{h.current.tick++},h=>{h.current.eventCursor--},h=>{h.identity.worldSeed='different'},
  ]) {
    Object.assign(handoff,structuredClone(original))
    mutate(handoff)
    const result = await service.inspectScheduledServiceHandoff()
    assert.equal(result.weatherRepair.reason,'repair_source_snapshot_changed')
    assert.deepEqual(result.weatherRepair.boundaryTask,{status:'blocked',reason:'repair_source_snapshot_changed',mayRun:false})
    assert.equal(result.weatherRepair.mayRun,false)
    assert.equal(result.weatherRepair.intent,undefined)
    assert.equal(result.predecessor.status,'verified_exhausted')
  }
  Object.assign(handoff,original)
  const open = fs.openSync
  t.mock.method(fs,'openSync',function(file,...args){
    if (path.basename(file) === 'stationarity.log') throw Object.assign(new Error('missing'),{code:'ENOENT'})
    return open.call(this,file,...args)
  })
  const missing = await service.inspectScheduledServiceHandoff()
  assert.equal(missing.weatherRepair.status,'unavailable')
  assert.equal(missing.weatherRepair.boundaryTask.reason,'repair_evidence_missing')
  assert.deepEqual(missing.nextWeatherInput,first.nextWeatherInput)
  assert.deepEqual(missing.serviceReturn,first.serviceReturn)
})

test('weather repair replays one private lifecycle proposal and cannot treat registration as a model review', async t => {
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const {createCapabilityCandidate,CAPABILITY_LIFECYCLE_CONTRACT_PATH} =
    await import('../lib/ai-painter-capability-lifecycle-v1.mjs')
  const {DatabaseSync} = await import('node:sqlite')
  const {intent} = inspectWeatherRepairHandoff()
  const {candidate} = intent
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'weather-repair-')))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  for (const name of [CAPABILITY_LIFECYCLE_CONTRACT_PATH,...candidate.sourceEvidence.map(r=>r.path)]) {
    const dest = path.join(root,name)
    fs.mkdirSync(path.dirname(dest),{recursive:true})
    fs.copyFileSync(name,dest,fs.constants.COPYFILE_EXCL)
  }
  const offChain = structuredClone(intent)
  offChain.candidate.sourceEvidence[0].sha256 = '0'.repeat(64)
  assert.equal(inspectWeatherRepairHandoff(offChain).reason,'successor_binding_conflict')
  assert.throws(()=>createCapabilityCandidate(offChain.candidate,{root}),/evidence SHA-256 mismatch/)
  const privateBase = process.cwd()
  process.chdir(root)
  try { assert.equal(inspectWeatherRepairHandoff().candidateRegistration.status,'absent') }
  finally { process.chdir(privateBase) }
  const registration = createCapabilityCandidate(candidate,{root})
  assert.equal(registration.state.state,'change_candidate')
  assert.equal(registration.state.sequence,0)
  assert.equal(registration.state.releaseIdentity,null)
  // Use the original immutable case in a private root. The read-only default
  // must notice the writer's slot on disk even without a caller-supplied key.
  const cwd = process.cwd()
  process.chdir(root)
  try {
    const repeated = inspectWeatherRepairHandoff()
    assert.equal(repeated.proposal,'matching_proposal')
    assert.deepEqual(repeated.intent,intent)
    assert.equal(repeated.registeredSuccessor,null)
    assert.equal(repeated.reReviewRequest,null)
    assert.equal(repeated.mayRun,false)
    assert.deepEqual(repeated.candidateRegistration,{
      status:'verified',capabilityVersion:candidate.capabilityVersion,state:'change_candidate',sequence:0,
      candidateSha:baselineSha256(fs.readFileSync(path.join(registration.candidateRoot,'candidate.json'))),
      recordedAtUtc:registration.state.updatedAtUtc,
    })
    assert.equal(repeated.strategy.registration,'unverified')
    assert.equal(repeated.budget.remaining,0)
    const inspectBad = expected => {
      const bad = inspectWeatherRepairHandoff()
      assert.equal(bad.proposal,'matching_proposal')
      assert.equal(bad.status,'rejected')
      assert.equal(bad.candidateRegistration.status,expected)
      assert.equal(bad.reason,'repair_candidate_'+expected)
      assert.equal(bad.budget.status,'budget_exhausted')
      assert.equal(bad.intent,undefined)
      assert.equal(bad.mayRun,false)
      assert.equal(bad.eligibilityGranted,false)
      return bad.candidateRegistration.reason
    }
    // All perturbations are confined to the test writer's disposable root.
    const artifacts = () => fs.readdirSync(registration.candidateRoot).sort()
    const names = artifacts()
    for (const name of ['state.json','event-ledger.jsonl','lifecycle.sqlite']) {
      await t.test('candidate alone cannot replace '+name,()=>{
        const file = path.join(registration.candidateRoot,name)
        const original = file+'.original'
        fs.renameSync(file,original)
        try {
          inspectBad('incomplete')
          if (name === 'lifecycle.sqlite') {
            fs.copyFileSync(original,file,fs.constants.COPYFILE_EXCL)
            const copy = new DatabaseSync(file)
            try { copy.exec("UPDATE capabilities SET change_class='program_lineage'") }
            finally { copy.close() }
          } else {
            const row = JSON.parse(fs.readFileSync(original))
            if (name === 'state.json') row.releaseIdentity='unverified'
            else row.state='rejected'
            fs.writeFileSync(file,JSON.stringify(row)+'\n',{flag:'wx'})
          }
          inspectBad('conflict')
        } finally {
          if (fs.existsSync(file)) fs.unlinkSync(file)
          fs.renameSync(original,file)
        }
        assert.deepEqual(artifacts(),names)
        assert.deepEqual(inspectWeatherRepairHandoff().candidateRegistration,repeated.candidateRegistration)
      })
    }
    await t.test('an unsettled SQLite writer cannot establish candidate registration',()=>{
      const wal = registration.sqlitePath+'-wal'
      fs.writeFileSync(wal,'pending',{flag:'wx'})
      try { assert.equal(inspectBad('unknown_or_stale'),'lifecycle_database_unsettled') }
      finally { fs.unlinkSync(wal) }
    })
    await t.test('a pending WAL during the final byte check invalidates the earlier registration',child=>{
      const original = fs.readSync
      const wal = registration.sqlitePath+'-wal'
      let seen = 0, created = false
      child.mock.method(fs,'readSync',function(fd,bytes,offset,length,position){
        const n = original.call(this,fd,bytes,offset,length,position)
        if (position === 0 && n > 16 && bytes.subarray(0,15).toString() === 'SQLite format 3' && ++seen === 2) {
          fs.writeFileSync(wal,'pending',{flag:'wx'})
          created = true
        }
        return n
      })
      try {
        const result = inspectWeatherRepairHandoff()
        assert(created)
        assert.equal(result.candidateRegistration.status,'unknown_or_stale')
        assert.equal(result.candidateRegistration.reason,'lifecycle_database_unsettled')
        assert.equal(result.status,'rejected')
        assert.equal(result.mayRun,false)
        assert.equal(result.budget.remaining,0)
      } finally { if (created) fs.unlinkSync(wal) }
    })
    await t.test('an advanced weather record cannot inherit visual stage qualification',()=>{
      const file = path.join(registration.candidateRoot,'state.json')
      const original = fs.readFileSync(file)
      fs.writeFileSync(file,JSON.stringify({...JSON.parse(original),sequence:1,state:'isolated_implementation'}))
      try { assert.equal(inspectBad('unknown_or_stale'),'weather_stage_review_required') }
      finally { fs.writeFileSync(file,original) }
    })
    await t.test('the registration database must still match after the lifecycle read',child=>{
      const original = fs.readSync
      let count = 0
      child.mock.method(fs,'readSync',function(fd,bytes,offset,length,position){
        const n = original.call(this,fd,bytes,offset,length,position)
        if (position === 0 && n > 16 && bytes.subarray(0,15).toString() === 'SQLite format 3' && ++count === 2)
          bytes[0]^=1
        return n
      })
      const rejected = inspectWeatherRepairHandoff()
      assert.equal(count,2)
      assert.equal(rejected.reason,'repair_evidence_invalid')
      assert.equal(rejected.mayRun,false)
    })
    for (const reason of ['incomplete','conflict']) {
      await t.test(reason,child=>{
        if (reason === 'incomplete') {
          const original = fs.openSync
          child.mock.method(fs,'openSync',function(file,...args){
            if (path.basename(file) === 'candidate.json') throw Object.assign(new Error('interrupted'),{code:'ENOENT'})
            return original.call(this,file,...args)
          })
        } else {
          const original = fs.readSync
          child.mock.method(fs,'readSync',function(fd,b,offset,length,position){
            const n = original.call(this,fd,b,offset,length,position)
            if (position === 0 && b.subarray(0,n).includes(candidate.capabilityVersion)) b[0]^=1
            return n
          })
        }
        const rejected = inspectWeatherRepairHandoff()
        assert.equal(rejected.reason,'repair_proposal_'+reason)
        assert.equal(rejected.mayRun,false)
        assert.equal(rejected.intent,undefined)
      })
    }
  } finally { process.chdir(cwd) }
  const load = file => fs.readFileSync(path.join(registration.candidateRoot,file))
  const receipt = JSON.parse(load('candidate.json'))
  const ledger = load('event-ledger.jsonl')
  assert.equal(ledger.toString().trim().split('\n').length,1)
  assert.deepEqual(receipt,candidate)
  const repeated = inspectWeatherRepairHandoff({...receipt.repair,candidate:receipt})
  assert.equal(repeated.replayed,true)
  assert.equal(repeated.status,'budget_exhausted')
  assert.equal(repeated.reReviewRequest,null)
  assert.equal(repeated.eligibilityGranted,false)
  assert.throws(()=>createCapabilityCandidate(receipt,{root}),/already exists/)
  receipt.repair.decisionSha256 = '0'.repeat(64)
  assert.throws(()=>createCapabilityCandidate(receipt,{root}),/already exists/)
  assert.equal(inspectWeatherRepairHandoff({...receipt.repair,candidate:receipt}).reason,'successor_binding_conflict')
  assert.deepEqual(load('event-ledger.jsonl'),ledger)
  const {spawnSync} = await import('node:child_process')
  const reader = new URL('../inspect-world-weather-handoff.mjs',import.meta.url)
  const persisted = path.join(registration.candidateRoot,'candidate.json')
  const before = baselineSha256(load('candidate.json'))
  const child = spawnSync(process.execPath,['--v8-pool-size=1','--input-type=module','-e',[
    "import fs from 'node:fs'",
    "import {inspectWeatherRepairHandoff} from " + JSON.stringify(reader.href),
    'process.chdir('+JSON.stringify(root)+')',
    'const candidate=JSON.parse(fs.readFileSync('+JSON.stringify(persisted)+'))',
    'const r=inspectWeatherRepairHandoff({...candidate.repair,candidate})',
    'console.log(JSON.stringify([process.pid,r.proposal,r.replayed,r.status,r.budget.charged,r.mayRun,r.intent.businessKey,r.candidateRegistration.status]))',
  ].join('\n')],{encoding:'utf8',timeout:10000,maxBuffer:65536,windowsHide:true})
  assert.equal(child.status,0,child.stderr)
  const [pid,...values]=JSON.parse(child.stdout)
  assert.notEqual(pid,process.pid)
  assert.deepEqual(values,['matching_proposal',true,'budget_exhausted',1,false,intent.businessKey,'verified'])
  t.diagnostic('private candidate writer pid '+process.pid+', restart reader pid '+pid+', proposal sha256 '+before)
  assert.equal(baselineSha256(load('candidate.json')),before)
  assert.deepEqual(load('event-ledger.jsonl'),ledger)
  const db = new DatabaseSync(registration.sqlitePath,{readOnly:true})
  try {
    const rows = db.prepare('SELECT capability_version,sequence,to_state FROM lifecycle_transitions').all()
    assert.deepEqual(rows.map(r=>[r.capability_version,r.sequence,r.to_state]),[[candidate.capabilityVersion,0,'change_candidate']])
  } finally { db.close() }
})

async function weatherBoundaryFixture(t,delayed=new Set()) {
  const registry = await import('../../src/server/ai-painter-current-execution-registry.mjs')
  const {createCpuRegistryFixtureActions} = await import('../lib/cpu-registry-fixture-keeper.mjs')
  const {createCapabilityCandidate,CAPABILITY_LIFECYCLE_CONTRACT_PATH} =
    await import('../lib/ai-painter-capability-lifecycle-v1.mjs')
  const {DatabaseSync} = await import('node:sqlite')
  const project = process.cwd()
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'weather-cpu-')))
  const root = path.join(dir,'r')
  fs.mkdirSync(root)
  const original = inspectWeatherRepairHandoff()
  const {intent} = original
  const {spawnSync} = await import('node:child_process')
  function inspectDefault(expected,reason,replayHook='',fault='') {
    // Run the unmodified CLI on the private working directory. This fixture
    // has no service authority. Only the pinned handoff replay can return 0.
    const tree = () => fs.readdirSync(root,{recursive:true}).sort().map(name=>{
      const file = path.join(root,name)
      const info = fs.lstatSync(file)
      return [name,info.isFile() ? baselineSha256(fs.readFileSync(file)) : null]
    })
    const before = tree()
    const launcher = 'data:text/javascript,'+encodeURIComponent('process.chdir(process.env.WEATHER_PRIVATE_TEST_ROOT)\n'+replayHook+fault)
    const r = spawnSync(process.execPath,['--v8-pool-size=1','--import',launcher,'scripts/inspect-world-weather-handoff.mjs'],{
      cwd:project,env:{...process.env,WEATHER_PRIVATE_TEST_ROOT:root},encoding:'utf8',windowsHide:true,maxBuffer:524288,timeout:15000,
    })
    assert.equal(r.status,replayHook ? 0 : 1,r.stderr.slice(0,220))
    let repair
    if (replayHook) {
      const output=JSON.parse(r.stdout)
      assert.equal(output.serviceReturn.status,'verified')
      assert.equal(output.predecessor.status,'verified_exhausted')
      assert.equal(output.nextWeatherInput.authorizedModelStarts,0)
      repair=output.weatherRepair
      assert.equal(repair.sourceSnapshot,'matches_verified_handoff')
    } else {
      assert.equal(r.stdout,'')
      const line=r.stderr.split(/\r?\n/).find(row=>row.startsWith('{"status":"handoff_inspection_rejected"'))
      assert(line,'expected original default refusal')
      const refusal=JSON.parse(line)
      assert(refusal.error)
      repair=refusal.weatherRepair
    }
    assert.deepEqual(tree(),before,'inspection changed private files')
    const report=repair.boundaryTask
    assert(report,'missing task disposition in the default program')
    assert.equal(report.status,expected)
    if (reason) assert.equal(report.reason,reason)
    assert.equal(report.mayRun,false)
    assert.equal(repair.mayRun,false)
    if (reason?.startsWith('repair_evidence_')) {
      assert.equal(repair.reason,reason)
      assert(repair.evidencePath)
      assert.equal(repair.intent,undefined)
      assert.equal(repair.boundary,undefined)
    } else assert.equal(repair.budget.remaining,0)
    assert(!['options','recovery','projectRoot','terminal','capsule','beforeAtomicWrite'].some(key=>Object.hasOwn(report,key)))
    assert(!JSON.stringify(report).includes(root))
    t.diagnostic('CLI '+r.pid+' exit '+r.status+' '+report.status+' '+(report.reason??report.registryError??'')+' '+(report.registryRevision??''))
    return report
  }
  let keeper, total=0
  t.after(()=>{
    process.chdir(project)
    keeper?.close()
    fs.rmSync(dir,{recursive:true,force:true})
  })
  const actions = createCpuRegistryFixtureActions({
    registry,capabilityVersion:'fixture-planning-only',fixtureOutputRoot:()=>dir,
    inside:(base,name)=>path.resolve(base,name),digest:baselineSha256,isManaged:()=>false,
    checkFixtureBudget(bytes=0){total+=bytes;assert(total<=2*1024*1024)},
    acquireRegistryKeeper(isolated){
      assert.equal(isolated,root)
      const folder = path.join(root,registry.CURRENT_EXECUTION_REGISTRY_ROOT)
      fs.mkdirSync(folder,{recursive:true})
      keeper = new DatabaseSync(path.join(folder,'registry.sqlite'))
      keeper.exec('PRAGMA journal_mode=WAL')
    },
  })
  const seed = await actions.initializeIsolatedRegistry(root)
  for(const name of [CAPABILITY_LIFECYCLE_CONTRACT_PATH,...intent.candidate.sourceEvidence.map(row=>row.path)]){
    if (delayed.has(path.basename(name))) continue
    const to=path.join(root,name)
    fs.mkdirSync(path.dirname(to),{recursive:true})
    fs.copyFileSync(name,to,fs.constants.COPYFILE_EXCL)
  }
  const {EVOLUTION_STORE:store} = await import('../lib/natural-world-evolution-input.mjs')
  const live = path.join(root,store)
  const archive = store+'.evolution'
  const snapshot = fs.readFileSync(path.join(project,store))
  assert.equal(baselineSha256(snapshot),original.failure.store)
  const head = JSON.parse(snapshot).worldState.payload.environment.evolution.commit
  const prefix = head.businessKey+'.'
  fs.mkdirSync(live+'.evolution',{recursive:true})
  for (const file of [store,...fs.readdirSync(path.join(project,archive)).filter(name=>name.startsWith(prefix)).map(name=>path.join(archive,name))])
    fs.copyFileSync(path.join(project,file),path.join(root,file),fs.constants.COPYFILE_EXCL)
  const marker = path.join(root,archive,prefix+head.eventSha256+'.commit.json')
  fs.writeFileSync(marker,remapJournal(fs.readFileSync(marker),path.join(project,store),live))
  process.chdir(root)
  const finishFixture = async (initial,id) => {
    const fixture={plan:{runId:id,packageId:id},packageBinding:{path:'fixture/'+id+'.json'}}
    const opts=actions.registryOptions(root,fixture,initial,{executionState:'completed',status:'fixture_only'})
    await actions.publishPrepared(opts)
    return registry.readCurrentExecutionRegistry(root)
  }
  const {spawn} = await import('node:child_process')
  const {once} = await import('node:events')
  const script = new URL('../inspect-world-weather-handoff.mjs',import.meta.url)
  // Only interrupt the actual filesystem operation. No registry hook,
  // supplied result, model, substitute candidate or invented capability.
  const worker = [
    'import fs from "node:fs"',
    'import {syncBuiltinESMExports} from "node:module"',
    'import {prepareWeatherBoundaryTask,inspectWeatherRepairHandoff} from '+JSON.stringify(script.href),
    'process.chdir(process.env.WEATHER_PRIVATE_TEST_ROOT)',
    'const plan=inspectWeatherRepairHandoff()',
    'const {openSync}=fs,{rename,unlink}=fs.promises',
    'const pause=code=>new Promise(()=>{process.send({waiting:true});process.once("message",()=>process.exit(code));setTimeout(()=>process.exit(43),20000)})',
    'if(process.env.STOP==="abort")fs.promises.unlink=async p=>{',
    '  await unlink(p)',
    '  if(p.includes("transaction.pending.json.tmp-")){',
    '    const {DatabaseSync}=await import("node:sqlite")',
    '    const blocker=new DatabaseSync(".runtime/ai-painter/current-execution-registry/registry.sqlite")',
    '    blocker.exec("BEGIN IMMEDIATE")',
    '    globalThis.blocker=blocker',
    '  }',
    '  if(p.includes("transaction.aborted.json.tmp-")) process.exit(45)',
    '}',
    'if(process.env.STOP==="journal")fs.promises.unlink=async p=>{',
    '  await unlink(p)',
    '  if(p.includes("transaction.pending.json.tmp-")) await pause(44)',
    '}',
    'if(process.env.STOP==="terminal")fs.openSync=(p,...args)=>{',
    '  if(String(p).includes("phase-terminal.json.")&&args[0]==="wx") process.exit(41)',
    '  return openSync(p,...args)',
    '}',
    'if(process.env.STOP==="pointer")fs.promises.rename=async (a,b)=>{',
    '  if(b.endsWith("current.json")){',
    '    await pause(42)',
    '  }',
    '  return rename(a,b)',
    '}',
    'syncBuiltinESMExports()',
    'const result=await prepareWeatherBoundaryTask(plan.intent,"record_closed")',
    'process.send({result})',
  ].join('\n')
  const run = async (stop,exitCode,whileActive) => {
    const child = spawn(process.execPath,['--v8-pool-size=1','--input-type=module','-e',worker],{
      cwd:project,env:{...process.env,WEATHER_PRIVATE_TEST_ROOT:root,STOP:stop},
      stdio:['ignore','ignore','pipe','ipc'],windowsHide:true,timeout:30000,
    })
    let error='',report
    child.stderr.on('data',line=>{error+=line})
    child.on('message',message=>{report=message})
    const done = once(child,'close')
    if (whileActive) {
      const ready = await Promise.race([once(child,'message'),done])
      assert.equal(ready[0]?.waiting,true,error)
      try { await whileActive() }
      finally { child.send('exit');await done }
    }
    const [status] = await done
    assert.equal(status,exitCode,error)
    t.diagnostic('weather '+(stop||'reentry')+' pid '+child.pid+' exit '+status)
    return report?.result
  }
  return {registry,root,project,actions,seed,original,live,snapshot,marker,run,inspectDefault,keeper,finishFixture,createCapabilityCandidate,spawnSync,
    closeKeeper(){keeper.close();keeper=null}}
}

test('weather lifecycle refuses a source registration that starts while writing the case',async t=>{
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const {registry,root,project,seed,original,finishFixture,keeper,spawnSync} = await weatherBoundaryFixture(t)
  const parent=await finishFixture(seed,'weather-source-race-idle')
  const {failure,boundary} = original
  const source=path.join(root,'.runtime/ai-painter/capability-lifecycle',failure.modelVersion)
  assert(!fs.existsSync(source))
  // Creating the version directory is the first durable step of registration.
  // Stop there. No state, candidate or successful stage is supplied.
  const hook=[
    'import fs from "node:fs"',
    'const link=fs.linkSync',
    'fs.linkSync=(a,b)=>{',
    '  link(a,b)',
    '  if(b.endsWith("task-capsule.json"))fs.mkdirSync(process.env.PRIVATE_WEATHER_PARENT,{recursive:true})',
    '}',
  ].join('\n')
  const child=spawnSync(process.execPath,['--v8-pool-size=1','--import','data:text/javascript,'+encodeURIComponent(hook),
    path.join(project,'scripts/run-ai-painter-capability-lifecycle.mjs'),'--action','advance','--capability-version',failure.modelVersion,
    '--target-state','rejected','--evidence',boundary.terminal.parentReview.path],{
    cwd:root,env:{...process.env,PRIVATE_WEATHER_PARENT:source},encoding:'utf8',windowsHide:true,timeout:20000,
  })
  assert.equal(child.status,1,child.stderr.slice(0,320))
  assert.deepEqual(fs.readdirSync(source),[])
  const result=JSON.parse(child.stderr.split(/\r?\n/).find(s=>s.startsWith('{"status":"weather_review_declined"')))
  t.diagnostic('source race pid '+child.pid+' '+(result.reason??result.boundary.status))
  assert.equal(result.reason,'weather_boundary_source_lifecycle_changed')
  assert.equal(result.boundary,undefined)
  assert.equal(result.mayRun,false)
  assert(!fs.existsSync(boundary.task.terminalEvidencePath))
  assert.equal(keeper.prepare('SELECT count(*) AS n FROM registry_revisions WHERE task_id=?').get(boundary.task.taskId).n,0)
  assert.equal((await registry.readCurrentExecutionRegistry(root)).registrySha256,parent.registrySha256)
})

function weatherLifecycleCommands(t,{registry,root,project,original,keeper,spawnSync}) {
  const entry = path.join(project,'scripts/run-ai-painter-capability-lifecycle.mjs')
  const {failure,boundary} = original
  const review = boundary.terminal.parentReview.path
  const command = ['--action','advance','--capability-version',failure.modelVersion,'--target-state','rejected','--evidence',review]
  const cli = (args=command,interrupt=false,probe='') => {
    const options = ['--v8-pool-size=1']
    if (interrupt) {
      // Interrupt the real writer after the durable journal and before the SQLite insert.
      const hook = [
        'import fs from "node:fs"',
        'import {syncBuiltinESMExports} from "node:module"',
        'const {unlink} = fs.promises',
        'fs.promises.unlink=async file=>{',
        '  await unlink(file)',
        '  if(String(file).includes("transaction.pending.json.tmp-")) process.exit(44)',
        '}',
        'syncBuiltinESMExports()',
      ].join('\n')
      options.push('--import','data:text/javascript,'+encodeURIComponent(hook))
    }
    if (probe) options.push('--import','data:text/javascript,'+encodeURIComponent(probe))
    const response = spawnSync(process.execPath,[...options,entry,...args],{
      cwd:root,env:process.env,windowsHide:true,encoding:'utf8',timeout:30000,maxBuffer:524288,
    })
    assert.equal(response.status,interrupt?44:1,response.stderr.slice(0,500))
    assert.equal(response.stdout,'')
    const line = response.stderr.split(/\r?\n/).find(s=>s.startsWith('{"status":"weather_review_declined"'))
    const report = line ? JSON.parse(line) : null
    if (report) {
      assert.equal(report.lifecycleAdvanced,false)
      assert.equal(report.mayRun,false)
      assert.equal(report.capabilityVersion,failure.modelVersion)
      assert.equal(report.error,args.includes(repairCaseFile)?'declined_at_development':'capability state is missing')
      assert(!JSON.stringify(report).includes(root))
    }
    t.diagnostic('upstream '+response.pid+' exit '+response.status+' '+(report?.reason??report?.boundary?.status??'no weather disposition'))
    return report
  }
  const rowCount = () => keeper.prepare('SELECT COUNT(*) AS n FROM registry_revisions WHERE task_id=? OR run_id=?')
    .get(boundary.task.taskId,boundary.task.runId).n
  const registered = path.join(root,registry.CURRENT_EXECUTION_REGISTRY_PATH)
  const noTask = parent => {
    assert.equal(rowCount(),0)
    assert.equal(baselineSha256(fs.readFileSync(registered)),parent.registrySha256)
    assert(!fs.existsSync(boundary.task.terminalEvidencePath))
    assert(!fs.existsSync(boundary.task.taskCapsulePath))
  }
  return {command,cli,rowCount,noTask,registered}
}

test('weather lifecycle verifies saved input after the delivery read, including same-day maintenance',async t=>{
  const record=path.join(path.dirname(path.dirname(repairCaseFile)),'day31-production-consumer-7jGM5R/handoff.json')
  if (!fs.existsSync(record)||!fs.existsSync(repairCaseFile)) return t.skip('private handoff archive not installed')
  const bytes=fs.readFileSync(record)
  assert.equal(baselineSha256(bytes),'de7f90fb8728b787b1cc94ac4a8559a93d17ea3247b03b019af311d14f209b36')
  const handoff=JSON.parse(bytes)
  const source=inspectWeatherRepairHandoff()
  const project=process.cwd()
  const {root,archive,rows,maintenance,isolated,service,readDefault}=await weatherMemoryFixture(t,handoff,'delivery-order')
  assert(maintenance)
  for(const ref of source.intent.candidate.sourceEvidence){
    const value=fs.readFileSync(path.join(project,ref.path))
    assert.equal(baselineSha256(value),ref.sha256)
    if (fs.existsSync(ref.path)) assert.deepEqual(fs.readFileSync(ref.path),value)
    else {
      fs.mkdirSync(path.dirname(ref.path),{recursive:true})
      fs.writeFileSync(ref.path,value,{flag:'wx'})
    }
  }
  const saved=await isolated.prepareCurrentWeatherMemory()
  const summary=await readDefault('verified')
  assert.deepEqual([summary.tick,summary.stateVersion,summary.cutoffCursor,summary.rowCount],[30,32,32,7])
  assert.equal(summary.historyInputRef.sha256,saved.artifact.sha256)
  const last=rows.at(-1)
  const preMaintenance=fs.readFileSync(path.join(archive,last.businessKey+'.'+last.fileSha256+'.record.json'))
  assert.equal(JSON.parse(preMaintenance).stateVersion,31)
  const diagnosis=path.join(root,source.intent.candidate.sourceEvidence.find(x=>x.path.endsWith('/stationarity.log')).path)
  for(const [name,file,substitute,expected] of [
    ['same-tick rollback',handoff.evidence.store.path,preMaintenance,'conflict'],
    ['replaced summary',saved.artifact.path,Buffer.from('{}'),'conflict'],
    ['lost receipt',path.join(archive,rows[0].businessKey+'.receipt.json'),null,'unavailable'],
  ]) await t.test(name,async child=>{
    const before=fs.readFileSync(file)
    let fired=false
    const open=fs.openSync
    child.mock.method(fs,'openSync',function(input,...args){
      if(!fired && input===diagnosis){
        fired=true
        if(substitute) fs.writeFileSync(file,substitute)
        else fs.unlinkSync(file)
      }
      return open.call(this,input,...args)
    })
    try {
      const result=await service.inspectScheduledServiceHandoff()
      assert(fired)
      assert.equal(result.weatherRepair.status,'budget_exhausted')
      assert.equal(result.serviceReturn.status,'verified')
      assert.equal(result.predecessor.status,'verified_exhausted')
      t.diagnostic(name+' during repair read: '+result.nextWeatherInput.status)
      assert.equal(result.nextWeatherInput.status,expected)
      assert.equal(result.nextWeatherInput.authorizedModelStarts,0)
      assert(!('historyInputRef' in result.nextWeatherInput))
    } finally { fs.writeFileSync(file,before) }
    assert.deepEqual(await readDefault('verified'),summary)
  })
})

test('weather lifecycle routes a completed delivery through the bound refusal across restart',async t=>{
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const fixture=await weatherBoundaryFixture(t)
  const {original,registry,root,seed,finishFixture,inspectDefault,live,snapshot,marker}=fixture
  const {cli,command,noTask,rowCount,registered}=weatherLifecycleCommands(t,fixture)
  const {failure,boundary,intent}=original
  const delivery=command.with(7,repairCaseFile)
  const bytes=fs.readFileSync(repairCaseFile)
  const {verdict}=JSON.parse(bytes)
  assert.deepEqual([verdict.path,verdict.sha256],[command[7],failure.source])
  const expected={path:repairCaseFile,sha256:baselineSha256(bytes)}
  const send=()=>{
    const report=cli(delivery)
    assert.deepEqual(report?.delivery,expected)
    assert.deepEqual(report.review,boundary.terminal.parentReview)
    return report
  }
  // No caller supplies a precomputed disposition or a registered capability.
  assert.equal(send().reason,'weather_boundary_registry_busy')
  noTask(seed)
  const idle=await finishFixture(seed,'weather-delivery-idle')
  fs.copyFileSync(repairCaseFile,'delivery-copy.json')
  for (const args of [delivery.with(3,'different-source'),delivery.with(5,'released'),delivery.with(7,'delivery-copy.json'),
    [...delivery,'--evidence',verdict.path],[...delivery,'--force']]) {
    assert.equal(cli(args),null)
    noTask(idle)
  }
  const changed=JSON.parse(bytes)
  changed.verdict.path='delivery-copy.json'
  fs.writeFileSync(repairCaseFile,JSON.stringify(changed))
  try { assert.equal(cli(delivery),null);noTask(idle) }
  finally { fs.writeFileSync(repairCaseFile,bytes) }
  const review=fs.readFileSync(verdict.path)
  fs.renameSync(verdict.path,verdict.path+'.held')
  try {
    const missing=send()
    assert.equal(missing.reason,'repair_evidence_missing')
    assert.equal(missing.evidencePath,verdict.path)
    assert.equal(missing.boundary,undefined)
    noTask(idle)
  } finally { fs.renameSync(verdict.path+'.held',verdict.path) }
  fs.appendFileSync(verdict.path,' ')
  try { assert.equal(send().reason,'repair_evidence_invalid');noTask(idle) }
  finally { fs.writeFileSync(verdict.path,review) }
  const before=path.join(path.dirname(marker),JSON.parse(fs.readFileSync(marker)).before.name)
  fs.copyFileSync(before,live)
  try { assert.equal(send().reason,'weather_boundary_snapshot_changed');noTask(idle) }
  finally { fs.writeFileSync(live,snapshot) }
  cli(delivery,true)
  const pending=inspectDefault('recovery_required')
  assert.equal(rowCount(),0)
  const result=send()
  assert.equal(result.boundary.transactionId,pending.transactionId)
  assert.equal(result.boundary.status,'already_recorded')
  const head=await registry.readCurrentExecutionRegistry(root)
  assert(head.ok)
  assert.deepEqual(head.currentTaskTerminal,boundary.terminal)
  assert.equal(head.registry.registryRevision,idle.registry.registryRevision+1)
  assert.equal(head.registry.activeExecution,null)
  assert.equal(head.registry.nextMachineAction,null)
  assert.deepEqual(send(),result)
  assert.deepEqual(cli().boundary,result.boundary)
  assert.equal(inspectDefault('already_recorded').transactionId,pending.transactionId)
  assert.equal(rowCount(),1)
  assert.equal(baselineSha256(fs.readFileSync(registered)),head.registrySha256)
  assert.equal(baselineSha256(fs.readFileSync(boundary.terminal.budget.charge.path)),failure.charge)
  for(const id of [failure.modelVersion,intent.candidate.capabilityVersion])
    assert(!fs.existsSync(path.join(root,'.runtime/ai-painter/capability-lifecycle',id)))
  // A later task owns the live registry. Matching just one of the two
  // keys or a damaged historical transaction must not attest this case.
  const newer=await finishFixture(head,'later-unrelated-task')
  assert(newer.ok)
  const journal=path.join(root,registry.CURRENT_EXECUTION_REGISTRY_ROOT,'transactions',pending.transactionId,'current.staged.json')
  const {keeper}=fixture
  const history=()=>{
    const answer=send()
    assert.equal(answer.boundary,undefined)
    assert.equal(baselineSha256(fs.readFileSync(registered)),newer.registrySha256)
    return answer.reason
  }
  assert.equal(history(),'weather_boundary_already_recorded')
  const observed=[]
  for(const [table,field,value] of [
    ['registry_revisions','run_id','unrelated-run'],
    ['registry_revisions','task_id','unrelated-task'],
    ['registry_transactions','status','prepared'],
    ['registry_transactions','current_sha256','f'.repeat(64)],
  ]){
    const update=keeper.prepare('UPDATE '+table+' SET '+field+'=? WHERE transaction_id=?')
    const id=pending.transactionId
    const old=keeper.prepare('SELECT '+field+' FROM '+table+' WHERE transaction_id=?').get(id)[field]
    assert.equal(update.run(value,id).changes,1)
    try { observed.push(history()) } finally { assert.equal(update.run(old,id).changes,1) }
  }
  const staged=fs.readFileSync(journal)
  fs.appendFileSync(journal,' ')
  try { observed.push(history()) } finally { fs.writeFileSync(journal,staged) }
  const terminal=boundary.task.terminalEvidencePath
  const originalBytes=fs.readFileSync(terminal)
  fs.appendFileSync(terminal,' ')
  try { observed.push(history()) } finally { fs.writeFileSync(terminal,originalBytes) }
  // The shared reader checks the latest event. An older refusal still has
  // to match its own published event, independently of the SQLite index.
  const events=path.join(root,registry.CURRENT_EXECUTION_REGISTRY_ROOT,'events.jsonl')
  const published=fs.readFileSync(events,'utf8')
  const records=published.trimEnd().split('\n')
  const oldEvent=records.find(line=>JSON.parse(line).transactionId===pending.transactionId)
  assert(oldEvent)
  for(const change of [[],[oldEvent,oldEvent],[JSON.stringify({...JSON.parse(oldEvent),runId:'wrong-run'})]]) {
    fs.writeFileSync(events,records.flatMap(line=>line===oldEvent?change:[line]).join('\n')+'\n')
    try { observed.push(history()) } finally { fs.writeFileSync(events,published) }
  }
  t.diagnostic(JSON.stringify({historicalDenials:observed,owner:newer.registry.taskId,rows:rowCount()}))
  // Restore a private snapshot lacking both local outputs and both index
  // keys. The actual published event must still prevent a second advance.
  const lookup=keeper.prepare('UPDATE registry_revisions SET task_id=?,run_id=? WHERE transaction_id=?')
  const detached=[boundary.task.terminalEvidencePath,boundary.task.taskCapsulePath]
  for(const file of detached) fs.renameSync(file,file+'.held')
  assert.equal(lookup.run('unrelated-task','unrelated-run',pending.transactionId).changes,1)
  const orphan=send()
  t.diagnostic(JSON.stringify({orphan:orphan.reason??orphan.boundary?.status,old:pending.transactionId,
    duplicate:orphan.boundary?.transactionId,registryRevision:orphan.boundary?.registryRevision,matchedRows:rowCount()}))
  assert.equal(orphan.reason,'weather_boundary_registry_unverified')
  noTask(newer)
  inspectDefault('blocked','weather_boundary_registry_unverified')
  assert.equal(lookup.run(boundary.task.taskId,boundary.task.runId,pending.transactionId).changes,1)
  for(const file of detached) fs.renameSync(file+'.held',file)
  assert.deepEqual(observed,Array(9).fill('weather_boundary_registry_unverified'))
  assert.equal(history(),'weather_boundary_already_recorded')
  assert.equal(rowCount(),1)
  assert.equal((await registry.readCurrentExecutionRegistry(root)).registrySha256,newer.registrySha256)
  t.diagnostic(JSON.stringify({delivery:expected,review:result.review,restored:pending.transactionId,rows:rowCount(),
    status:head.currentTaskTerminal.status,remaining:head.currentTaskTerminal.budget.remaining}))
})

test('weather lifecycle distinguishes delayed evidence from invalid receipts before one bounded redelivery',async t=>{
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const delayed = new Set(['delivery.json','stationarity-plan.json','stationarity.log','synthetic-kkt.log','constrained-solver.patch'])
  const fixture=await weatherBoundaryFixture(t,delayed)
  const {root,project,original,finishFixture,seed,registry,inspectDefault} = fixture
  const {command,cli,rowCount,noTask} = weatherLifecycleCommands(t,fixture)
  const parent=await finishFixture(seed,'weather-order-idle')
  const {intent,failure,boundary} = original
  const refs=intent.candidate.sourceEvidence
  const ref=name=>refs.find(f=>path.basename(f.path)===name)
  const charge=boundary.terminal.budget.charge
  const arrive=name=>{
    const source=ref(name)
    assert(delayed.delete(name))
    fs.mkdirSync(path.dirname(source.path),{recursive:true})
    fs.copyFileSync(path.join(project,source.path),source.path,fs.constants.COPYFILE_EXCL)
    assert.equal(baselineSha256(fs.readFileSync(source.path)),source.sha256)
  }
  const tree=()=>fs.readdirSync(root,{recursive:true}).sort().map(n=>[n,fs.lstatSync(n).isFile()?baselineSha256(fs.readFileSync(n)):null])
  const reject=(reason,name,options={})=>{
    const before=tree()
    const result=cli(options.args,false,options.hook)
    if (reason===null) assert.equal(result,null)
    else {
      assert.equal(result?.reason,reason)
      assert.equal(result.boundary,undefined)
      assert.equal(result.registeredSuccessor,undefined)
      assert.equal(result.evidencePath,name?ref(name).path:options.file)
      if (options.code) assert.equal(result.evidenceCode,options.code)
    }
    assert.deepEqual(tree(),before)
    noTask(parent)
    assert.equal(baselineSha256(fs.readFileSync(charge.path)),failure.charge)
  }
  assert(!fs.existsSync(repairCaseFile))
  assert.equal(baselineSha256(fs.readFileSync(command[7])),failure.source)
  reject('repair_evidence_missing','delivery.json')
  // Even before the delivery exists, a copied path or another version
  // cannot opt in to the detailed weather rejection.
  fs.copyFileSync(command[7],'review-copy.json')
  for (const [i,value] of [[3,'other-model-v1'],[5,'released'],[7,'review-copy.json']])
    reject(null,null,{args:command.with(i,value)})
  reject(null,null,{args:[...command,'--force']})
  const review=fs.readFileSync(command[7])
  fs.appendFileSync(command[7],' ')
  try { reject(null) } finally { fs.writeFileSync(command[7],review) }
  // With no delivery, a duplicate link or an already started source
  // registration still cannot take the historical decline route.
  fs.linkSync(command[7],'same-review-linked.json')
  try { reject(null) } finally { fs.unlinkSync('same-review-linked.json') }
  const source=path.join(root,'.runtime/ai-painter/capability-lifecycle',failure.modelVersion)
  fs.mkdirSync(source,{recursive:true})
  try { reject(null) } finally { fs.rmdirSync(source) }
  arrive('delivery.json')
  assert.equal(inspectDefault('unavailable','repair_evidence_missing').mayRun,false)
  reject('repair_evidence_missing','stationarity.log')
  const delivery=fs.readFileSync(repairCaseFile)
  fs.writeFileSync(repairCaseFile,'{}')
  try { reject('repair_evidence_invalid','delivery.json') }
  finally { fs.writeFileSync(repairCaseFile,delivery) }
  arrive('stationarity-plan.json')
  arrive('stationarity.log')
  reject('repair_evidence_missing','synthetic-kkt.log')
  arrive('constrained-solver.patch')
  reject('repair_evidence_missing','synthetic-kkt.log')
  arrive('synthetic-kkt.log')
  // Independently remove a referenced file from a complete diagnosis.
  const patch=ref('constrained-solver.patch').path
  fs.renameSync(patch,patch+'.held')
  try { reject('repair_evidence_missing','constrained-solver.patch') }
  finally { fs.renameSync(patch+'.held',patch) }
  assert.equal(delayed.size,0)
  for(const [code,visit,reason] of [
    ['EACCES',1,'repair_evidence_unreadable'],['EIO',1,'repair_evidence_unreadable'],
    ['ENOENT',2,'repair_evidence_changed'],['EACCES',2,'repair_evidence_unreadable'],
    ['ENOENT',3,'weather_boundary_evidence_changed'],['EACCES',3,'weather_boundary_evidence_unreadable'],
  ]) {
    // Visit 2 repeats the source read. Visit 3 crosses from the completed
    // inspection into the writer's independent verification of the intent.
    const hook=[
      'import fs from "node:fs"',
      'const open=fs.openSync;let visits=0',
      'fs.openSync=(file,...rest)=>{',
      ' if(String(file).endsWith("stationarity.log")&&++visits==='+visit+')',
      '   throw Object.assign(Error("isolated denial"),{code:"'+code+'"})',
      ' return open(file,...rest)',
      '}',
    ].join('\n')
    reject(reason,'stationarity.log',{code:code==='ENOENT'?undefined:code,hook})
    if (visit<=2) inspectDefault('blocked',reason,'',hook)
  }
  const conflict=path.join(root,'.runtime/ai-painter/capability-lifecycle',intent.candidate.capabilityVersion)
  fs.mkdirSync(conflict,{recursive:true})
  reject('repair_proposal_incomplete')
  fs.copyFileSync('review-copy.json',path.join(conflict,'candidate.json'))
  const lockedProposal=[
    'import fs from "node:fs"',
    'const open=fs.openSync',
    'fs.openSync=(file,...args)=>{',
    ' if(String(file).endsWith("candidate.json")) throw Object.assign(Error("private access denied"),{code:"EACCES"})',
    ' return open(file,...args)',
    '}',
  ].join('\n')
  const proposalFile=path.relative(root,path.join(conflict,'candidate.json')).split(path.sep).join('/')
  reject('repair_evidence_unreadable',null,{code:'EACCES',hook:lockedProposal,file:proposalFile})
  inspectDefault('blocked','repair_evidence_unreadable','',lockedProposal)
  reject('repair_proposal_conflict')
  fs.renameSync(conflict,conflict+'.held')
  const written=cli()
  assert.equal(written.boundary.status,'already_recorded')
  assert.equal(written.boundary.caseOutcome,'inconclusive')
  assert.equal(written.boundary.failureCode,'budget_exhausted')
  const first=await registry.readCurrentExecutionRegistry(root)
  assert(first.ok)
  assert.equal(inspectDefault('already_recorded').transactionId,written.boundary.transactionId)
  assert.deepEqual(cli(),written)
  assert.equal((await registry.readCurrentExecutionRegistry(root)).registrySha256,first.registrySha256)
  assert.equal(rowCount(),1)
  assert.equal(baselineSha256(fs.readFileSync(charge.path)),failure.charge)
  assert(!fs.existsSync(conflict))
  assert(!fs.existsSync(path.join(root,'.runtime/ai-painter/capability-lifecycle',failure.modelVersion)))
  t.diagnostic(JSON.stringify({arrival:written.boundary.transactionId,review:failure.source,charge:failure.charge,
    revision:first.registry.registryRevision,rows:rowCount(),terminal:first.currentTaskTerminal.status,remaining:first.currentTaskTerminal.budget.remaining}))
})

test('weather lifecycle cannot redirect a refused review to a candidate registered during delivery',async t=>{
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const fixture=await weatherBoundaryFixture(t)
  const {original,seed,finishFixture,root}=fixture
  const parent=await finishFixture(seed,'weather-race-idle')
  const {cli,noTask}=weatherLifecycleCommands(t,fixture)
  const {candidate}=original.intent
  // A second invocation of the unchanged lifecycle command owns this private
  // sequence-zero proposal. It has no trained model or weather authority.
  fs.writeFileSync('competing-change.json',JSON.stringify(candidate),{flag:'wx'})
  const hook=[
    'import fs from "node:fs"',
    'import {spawnSync} from "node:child_process"',
    'const open=fs.openSync;let visits=0',
    'fs.openSync=(file,...rest)=>{',
    ' if(String(file).endsWith("stationarity.log")&&++visits===3){',
    '   const r=spawnSync(process.execPath,["--v8-pool-size=1",process.argv[1],"--action","create","--candidate","competing-change.json"],',
    '     {windowsHide:true,timeout:10000,encoding:"utf8"})',
    '   if(r.status!==0||JSON.parse(r.stdout).status!=="change_candidate") throw Error("competing create failed")',
    ' }',
    ' return open(file,...rest)',
    '}',
  ].join('\n')
  const report=cli(undefined,false,hook)
  const {candidateRegistration}=inspectWeatherRepairHandoff()
  assert.equal(candidateRegistration.status,'verified')
  assert.equal(candidateRegistration.sequence,0)
  assert.equal(candidateRegistration.capabilityVersion,candidate.capabilityVersion)
  const head=await fixture.registry.readCurrentExecutionRegistry(root)
  assert(head.ok)
  t.diagnostic(JSON.stringify({competing:candidateRegistration.capabilityVersion,revision:head.registry.registryRevision,
    recordedFor:head.registry.capabilityVersion,task:head.registry.taskId,outcome:report?.boundary?.status??report?.reason}))
  assert.equal(head.registrySha256,parent.registrySha256)
  assert.equal(report?.reason,'weather_boundary_lifecycle_changed')
  assert.equal(report.boundary,undefined)
  noTask(parent)
  assert.equal(cli(),null)
  noTask(parent)
  assert.equal(baselineSha256(fs.readFileSync(original.boundary.terminal.budget.charge.path)),original.failure.charge)
  assert(!fs.existsSync(path.join(root,'.runtime/ai-painter/capability-lifecycle',original.failure.modelVersion)))
})

test('weather lifecycle consumes only the original refused review and resumes through the real advance command',async t=>{
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const fixture=await weatherBoundaryFixture(t)
  const {registry,root,seed,original,finishFixture,inspectDefault,live,snapshot,marker}=fixture
  const {command,cli,rowCount,noTask,registered}=weatherLifecycleCommands(t,fixture)
  const {failure,intent,boundary}=original
  const review=boundary.terminal.parentReview.path
  const busy = cli()
  assert.equal(busy?.reason,'weather_boundary_registry_busy')
  noTask(seed)
  const parent=await finishFixture(seed,'weather-lifecycle-idle')
  const changed = (index,value) => command.map((v,i)=>i===index?value:v)
  const copy = 'copy-of-original-review.json'
  fs.copyFileSync(review,copy,fs.constants.COPYFILE_EXCL)
  for (const args of [
    changed(3,'unrelated-capability-v1'),changed(5,'released'),changed(7,copy),
    [...command,'--capability-version','wrong'],[...command,'--target-state','released'],
    [...command,'--action','create'],[...command,'--evidence',copy],[...command,'--force'],
    ['--action','status','--capability-version',failure.modelVersion],
    ['--action','create','--candidate',review],
  ]) {
    assert.equal(cli(args)?.boundary,undefined)
    noTask(parent)
  }
  const bytes = fs.readFileSync(review)
  fs.appendFileSync(review,' ')
  try { assert.equal(cli()?.boundary,undefined);noTask(parent) }
  finally { fs.writeFileSync(review,bytes) }
  const foreign = JSON.parse(snapshot)
  foreign.worldId='other-world'
  fs.writeFileSync(live,JSON.stringify(foreign))
  try { assert.equal(cli()?.reason,'weather_boundary_snapshot_changed');noTask(parent) }
  finally { fs.writeFileSync(live,snapshot) }
  const charge = boundary.terminal.budget.charge
  assert.equal(baselineSha256(fs.readFileSync(charge.path)),failure.charge)
  cli(command,true)
  assert.equal(rowCount(),0)
  const orphan=inspectDefault('recovery_required')
  assert.equal(orphan.registryError,'weather_boundary_journal_before_index')
  // On restart the same review still needs all original receipts. Missing
  // evidence may neither recover the journal nor replace its transaction.
  const diagnosis=intent.candidate.sourceEvidence.find(r=>r.path.endsWith('/stationarity.log')).path
  fs.renameSync(diagnosis,diagnosis+'.held')
  try {
    const seen=cli()
    assert.equal(seen.reason,'repair_evidence_missing')
    assert.equal(seen.evidencePath,diagnosis)
    assert.equal(seen.boundary,undefined)
    assert.equal(rowCount(),0)
    inspectDefault('unavailable','repair_evidence_missing')
  } finally { fs.renameSync(diagnosis+'.held',diagnosis) }
  assert.equal(inspectDefault('recovery_required').transactionId,orphan.transactionId)
  const before=path.join(path.dirname(marker),JSON.parse(fs.readFileSync(marker)).before.name)
  fs.copyFileSync(before,live)
  try { assert.equal(cli()?.reason,'weather_boundary_snapshot_changed');assert.equal(rowCount(),0) }
  finally { fs.writeFileSync(live,snapshot) }
  const record=cli()
  assert.equal(record.boundary.status,'already_recorded')
  assert.equal(record.boundary.transactionId,orphan.transactionId)
  assert.equal(record.boundary.caseOutcome,'inconclusive')
  assert.equal(record.boundary.failureCode,'budget_exhausted')
  assert.equal(record.boundary.mayRun,false)
  assert.equal(record.boundary.registeredSuccessor,null)
  assert.equal(record.boundary.registryRevision,parent.registry.registryRevision+1)
  assert.equal(inspectDefault('already_recorded').transactionId,orphan.transactionId)
  const saved=await registry.readCurrentExecutionRegistry(root)
  assert(saved.ok)
  assert.deepEqual(saved.currentTaskTerminal,boundary.terminal)
  assert.equal(saved.registry.transactionId,orphan.transactionId)
  assert.deepEqual(saved.registry.latestTrainingTerminal,parent.registry.latestTrainingTerminal)
  assert.equal(saved.registry.activeExecution,null)
  assert.equal(saved.registry.nextMachineAction,null)
  assert.deepEqual(cli([...command.slice(4),...command.slice(0,4)]),record)
  assert.equal(rowCount(),1)
  assert.equal(baselineSha256(fs.readFileSync(registered)),saved.registrySha256)
  assert.equal(baselineSha256(fs.readFileSync(charge.path)),failure.charge)
  assert.equal(baselineSha256(fs.readFileSync(live)),failure.store)
  assert.equal(baselineSha256(fs.readFileSync(review)),failure.source)
  for(const id of [failure.modelVersion,intent.candidate.capabilityVersion])
    assert(!fs.existsSync(path.join(root,'.runtime/ai-painter/capability-lifecycle',id)))
  t.diagnostic(JSON.stringify({upstream:record,registrations:0,revisionCount:rowCount(),charge:failure.charge,store:failure.store}))
})

test('weather boundary does not revive an aborted SQLite preparation after a writer crash',async t=>{
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const {registry,seed,finishFixture,inspectDefault,keeper,original,root,run} = await weatherBoundaryFixture(t)
  const parent = await finishFixture(seed,'fixture-idle')
  assert(parent.ok)
  await run('abort',45)
  const directory = path.join(root,registry.CURRENT_EXECUTION_REGISTRY_ROOT)
  const claim = fs.readFileSync(path.join(directory,'writer.claim.json'))
  const id = JSON.parse(claim).transactionId
  const aborted = path.join(directory,'transactions',id,'transaction.aborted.json')
  const evidence = JSON.parse(fs.readFileSync(aborted))
  assert.equal(evidence.status,'aborted_before_durable_prepare')
  assert.match(evidence.errorCode,/locked|busy/i)
  t.diagnostic('real SQLite '+evidence.errorCode+' '+evidence.status+' '+id)
  inspectDefault('blocked','weather_boundary_aborted')
  await assert.rejects(prepareWeatherBoundaryTask(original.intent,'record_closed'),/weather_boundary_aborted/)
  assert.deepEqual(fs.readFileSync(path.join(directory,'writer.claim.json')),claim)
  assert.equal((await registry.readCurrentExecutionRegistry(root)).registrySha256,parent.registrySha256)
  assert.equal(keeper.prepare('SELECT COUNT(*) AS n FROM registry_transactions WHERE transaction_id=?').get(id).n,0)
})

test('weather boundary records the original failed review without creating a candidate, and resumes only its own transaction',async t=>{
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const {registry,seed,finishFixture,inspectDefault,keeper,original,live,snapshot,marker,root,run} = await weatherBoundaryFixture(t)
  const {intent,failure,boundary} = original
  assert.equal(original.strategy.registration,'unverified')
  const evidence = hash => intent.candidate.sourceEvidence.find(r=>r.sha256===hash).path
  const charge = evidence(failure.charge)
  const record = (input=intent) => prepareWeatherBoundaryTask(input,'record_closed')
  const current = () => registry.readCurrentExecutionRegistry(root)
  const count = () => keeper.prepare('SELECT COUNT(*) AS n FROM registry_revisions WHERE task_id=? OR run_id=?')
    .get(boundary.task.taskId,boundary.task.runId).n
  const noNewAuthority = () => {
    assert.equal(baselineSha256(fs.readFileSync(charge)),failure.charge)
    assert.equal(inspectWeatherRepairHandoff(intent).candidateRegistration.status,'absent')
    assert(!fs.existsSync(path.join(root,'.runtime/ai-painter/capability-lifecycle',intent.candidate.capabilityVersion)))
  }
  await assert.rejects(record(),/registry_busy/)
  const parent = await finishFixture(seed,'fixture-idle')
  assert(parent.ok)
  await assert.rejects(prepareWeatherBoundaryTask(intent,'record_closed',{authorized:true}),/one verified intent/)
  for (const patch of [{businessKey:'x'},{budgetId:'new'},{additionalFits:1},{caseOutcome:'approved'}])
    await assert.rejects(record({...intent,...patch}),/candidate_not_verified/)
  const previous = path.join(path.dirname(marker),JSON.parse(fs.readFileSync(marker)).before.name)
  const stale = fs.readFileSync(previous)
  assert.equal(JSON.parse(stale).tick,failure.tick)
  assert.equal(JSON.parse(stale).stateVersion,failure.stateVersion-1)
  fs.writeFileSync(live,stale)
  await assert.rejects(record(),/snapshot_changed/)
  fs.writeFileSync(live,snapshot)
  fs.writeFileSync(live+'.transaction.json','{}',{flag:'wx'})
  await assert.rejects(record(),/world_unsettled/)
  fs.unlinkSync(live+'.transaction.json')
  assert.equal(count(),0)
  assert(!fs.existsSync(boundary.task.terminalEvidencePath))
  await run('terminal',41)
  const partial = inspectDefault('disposition_prepared')
  assert.deepEqual(partial.missing,['terminal'])
  // Publish uses link then unlink. Keep both names visible across a rival
  // request. A second link must never be taken over or called a byte overrun.
  const capsule = boundary.task.taskCapsulePath
  const alias = capsule+'.held'
  fs.linkSync(capsule,alias)
  try {
    const stat = fs.statSync(capsule)
    assert.equal(stat.nlink,2)
    assert(stat.size<65536)
    t.diagnostic('racing capsule nlink '+stat.nlink+' bytes '+stat.size+' limit 65536')
    await assert.rejects(record(),/weather_boundary_output_linked/)
    inspectDefault('blocked','weather_boundary_output_linked')
    assert.equal(fs.statSync(alias).nlink,2)
  } finally { fs.unlinkSync(alias) }
  assert.equal(count(),0)
  noNewAuthority()
  await run('journal',44,async()=>{
    const claim = path.join(root,registry.CURRENT_EXECUTION_REGISTRY_ROOT,'writer.claim.json')
    fs.linkSync(claim,claim+'.held')
    try {
      await assert.rejects(record(),/weather_boundary_registry_busy/)
      assert.equal(fs.statSync(claim).nlink,2)
    } finally { fs.unlinkSync(claim+'.held') }
    await assert.rejects(record(),/registry_writer_claim_active/)
    assert.equal(count(),0)
  })
  assert.equal(count(),0)
  const orphan = inspectDefault('recovery_required')
  assert.equal(orphan.registryError,'weather_boundary_journal_before_index')
  const id = orphan.transactionId
  const folder = path.join(root,registry.CURRENT_EXECUTION_REGISTRY_ROOT,'transactions',id)
  const stagedEvent = path.join(folder,'registry-event.staged.jsonl')
  const savedEvent = fs.readFileSync(stagedEvent)
  fs.appendFileSync(stagedEvent,' ')
  await assert.rejects(record(),/weather_boundary_staged_identity/)
  assert.equal(count(),0)
  fs.writeFileSync(stagedEvent,savedEvent)
  await run('pointer',42,async()=>{
    const pending = inspectDefault('recovery_required')
    assert.equal(pending.registryError,'registry_current_behind_committed_revision')
    assert.equal(pending.transactionId,id)
    assert.equal(count(),1)
  })
  fs.writeFileSync(live,stale)
  await assert.rejects(record(),/snapshot_changed/)
  inspectDefault('blocked','weather_boundary_snapshot_changed')
  fs.writeFileSync(live,snapshot)
  const receipt = path.join(path.dirname(marker),JSON.parse(snapshot).worldState.payload.environment.evolution.commit.businessKey+'.receipt.json')
  fs.renameSync(receipt,receipt+'.held')
  try {
    await assert.rejects(record(),/weather_boundary_snapshot_unverified/)
    inspectDefault('blocked','weather_boundary_snapshot_unverified')
    assert.equal(count(),1)
  } finally { fs.renameSync(receipt+'.held',receipt) }
  assert.equal(inspectDefault('recovery_required').transactionId,id)
  const committed = await run('',0)
  assert.equal(committed.status,'already_recorded')
  assert.equal(committed.transactionId,id)
  assert.equal(committed.mayRun,false)
  assert.equal(committed.registeredSuccessor,null)
  assert.equal(committed.registryRevision,parent.registry.registryRevision+1)
  assert.equal(inspectDefault('already_recorded').transactionId,id)
  const saved = await current()
  assert(saved.ok)
  assert.deepEqual(saved.registry.latestTrainingTerminal,parent.registry.latestTrainingTerminal)
  assert.deepEqual(saved.currentTaskTerminal,boundary.terminal)
  assert.equal(saved.registry.capabilityVersion,failure.modelVersion)
  assert.equal(saved.registry.activeExecution,null)
  assert.equal(saved.registry.nextMachineAction,null)
  assert.equal(saved.registry.queueStatus,'failed_closed')
  assert.equal(saved.currentTaskTerminal.strategyRegistration,'unverified')
  assert.equal(saved.currentTaskTerminal.candidateRegistration,'absent')
  assert.deepEqual(saved.currentTaskTerminal.blockers,original.blockers)
  assert.equal(saved.currentTaskTerminal.reviewedAt,failure.reviewedAt)
  assert.equal(saved.currentTaskTerminal.authorizedModelStarts,0)
  assert.equal(saved.currentTaskTerminal.sourceTerminal.status,'completed')
  assert.deepEqual([saved.currentTaskTerminal.budget.charged,saved.currentTaskTerminal.budget.remaining],[1,0])
  assert.deepEqual(await run('',0),committed)
  assert.equal((await current()).registrySha256,saved.registrySha256)
  assert.equal(count(),1)
  noNewAuthority()
  t.diagnostic(JSON.stringify({failure:failure.modelVersion,passed:failure.passed,terminal:saved.currentTaskTerminal.status,
    store:failure.store,charge:failure.charge,registeredCandidates:0,rows:count(),...committed}))
  const outputs = [committed.terminalRef.path,committed.capsuleRef.path]
  for (const name of outputs) fs.renameSync(name,name+'.held')
  try {
    inspectDefault('blocked','weather_boundary_output_missing')
    await assert.rejects(record(),/weather_boundary_registry_unverified/)
    assert(outputs.every(name=>!fs.existsSync(name)))
  } finally { for (const name of outputs) fs.renameSync(name+'.held',name) }
  const later = await finishFixture(saved,'fixture-next')
  assert(later.ok)
  await assert.rejects(record(),/already_recorded/)
  assert.equal((await current()).registrySha256,later.registrySha256)
  assert.equal(count(),1)
})

test('weather boundary routes a real refusal through the private CPU registry once and cannot turn it into a runnable task',async t=>{
  if (!fs.existsSync(repairCaseFile)) return t.skip('private development case not installed')
  const {registry,root,project,actions,seed,original,inspectDefault,keeper,finishFixture,createCapabilityCandidate,spawnSync,closeKeeper} =
    await weatherBoundaryFixture(t)
  const {intent} = original
  await assert.rejects(prepareWeatherBoundaryTask(intent),/candidate_not_verified/)
  inspectDefault('unavailable','weather_boundary_candidate_absent')
  createCapabilityCandidate(intent.candidate,{root})
  const {boundary} = inspectWeatherRepairHandoff()
  inspectDefault('blocked','weather_boundary_registry_busy')
  await assert.rejects(prepareWeatherBoundaryTask(intent),/registry_busy/)
  const parent=await finishFixture(seed,'fixture-idle')
  assert.equal(parent.ok,true)
  const originalHistory=parent.registry.latestTrainingTerminal
  for (const bad of [{...intent,budgetId:'replacement'},{...intent,decisionSha256:'0'.repeat(64)},
    {...intent,sourceTerminal:'1'.repeat(64)},{...intent,sourceReview:'2'.repeat(64)},
    {...intent,businessKey:'3'.repeat(64)},{...intent,additionalFits:1}]) {
    await assert.rejects(prepareWeatherBoundaryTask(bad),/candidate_not_verified/)
  }
  const next = await prepareWeatherBoundaryTask(intent)
  assert.equal(next.status,'disposition_prepared')
  assert.deepEqual(next.terminal,boundary.terminal)
  assert.equal(next.registryRevision,parent.registry.registryRevision+1)
  assert.deepEqual([next.terminal.budget.charged,next.terminal.budget.remaining],[1,0])
  assert.equal(next.terminal.sourceTerminal.status,'completed')
  assert.equal(next.terminal.parentReview.sha256,intent.sourceReview)
  assert.equal(next.terminal.review.gates.length,14)
  assert.equal(next.terminal.review.requireIndependentReview,true)
  assert.equal(next.terminal.authorizedModelStarts,0)
  assert.equal(next.terminal.reReviewRequest,null)
  assert.equal(next.terminal.status,'failed_closed')
  assert.equal(next.terminal.caseOutcome,'inconclusive')
  assert.equal(next.terminal.failureCode,'budget_exhausted')
  assert.equal(next.mayRun,false)
  assert.deepEqual(next,await prepareWeatherBoundaryTask(intent))
  const write = (ref,value) => assert.deepEqual(actions.fixtureWrite(root,ref.path,value),ref)
  assert.equal(next.options,undefined)
  assert.deepEqual(next.missing,[next.terminalRef.path,next.capsuleRef.path])
  write(next.terminalRef,next.terminal)
  const partial=await prepareWeatherBoundaryTask(intent)
  assert.deepEqual(partial.missing,[next.capsuleRef.path])
  assert.equal(partial.options,undefined)
  assert.deepEqual(inspectDefault('disposition_prepared').missing,['capsule'])
  const changed=structuredClone(next.capsule)
  changed.registryRevision++
  actions.fixtureWrite(root,next.capsuleRef.path,changed)
  await assert.rejects(prepareWeatherBoundaryTask(intent),/output_conflict/)
  inspectDefault('blocked','weather_boundary_output_conflict')
  fs.renameSync(path.join(root,next.capsuleRef.path),path.join(root,next.capsuleRef.path+'.stale'))
  write(next.capsuleRef,next.capsule)
  const bound = await prepareWeatherBoundaryTask(intent)
  assert.equal(bound.status,'disposition_bound')
  assert.equal(inspectDefault('disposition_bound').taskId,next.taskId)
  assert.equal(bound.options.expectedPreviousRegistrySha256,parent.registrySha256)
  const options={...bound.options,_testHooks:{currentProcessIdentity:'explicit-isolated-cpu-writer'}}
  const reader = new URL('../inspect-world-weather-handoff.mjs',import.meta.url)
  const writer = new URL('../../src/server/ai-painter-current-execution-registry.mjs',import.meta.url)
  const prep = spawnSync(process.execPath,['--v8-pool-size=1','--input-type=module','-e',[
    'import {prepareWeatherBoundaryTask,inspectWeatherRepairHandoff} from '+JSON.stringify(reader.href),
    'import {prepareCurrentExecutionRegistryAdvance} from '+JSON.stringify(writer.href),
    'process.chdir(process.env.WEATHER_PRIVATE_TEST_ROOT)',
    'const draft=await prepareWeatherBoundaryTask(inspectWeatherRepairHandoff().intent)',
    'const result=await prepareCurrentExecutionRegistryAdvance(draft.options)',
    'console.log(JSON.stringify({pid:process.pid,transactionId:result.transactionId,status:result.status}))',
  ].join('\n')],{cwd:project,env:{...process.env,WEATHER_PRIVATE_TEST_ROOT:root},encoding:'utf8',windowsHide:true,maxBuffer:65536,timeout:20000})
  assert.equal(prep.status,0,prep.stderr)
  const pending=JSON.parse(prep.stdout)
  assert.notEqual(pending.pid,process.pid)
  assert.equal(pending.status,'prepared_not_published')
  const recovery=await prepareWeatherBoundaryTask(intent)
  assert.equal(recovery.status,'recovery_required')
  assert.equal(recovery.transactionId,pending.transactionId)
  assert.equal(recovery.options,undefined)
  assert.equal(recovery.mayRun,false)
  assert.equal(inspectDefault('recovery_required').transactionId,pending.transactionId)
  const finish = () => registry.recoverPreparedCurrentExecutionRegistryAdvance(recovery.recovery)
  const patch = path.join(root,next.terminal.change.path)
  fs.renameSync(patch,patch+'.held')
  try {
    await assert.rejects(finish(),/weather_boundary_lifecycle_changed|weather_boundary_evidence_changed/)
    const active = JSON.parse(fs.readFileSync(path.join(root,registry.CURRENT_EXECUTION_REGISTRY_PATH)))
    assert.equal(active.registryRevision,parent.registry.registryRevision)
  } finally { fs.renameSync(patch+'.held',patch) }
  const transitions = [
    ['after_registry_event_committed','registry_current_behind_published_event'],
    ['after_database_committed','registry_current_behind_committed_revision'],
    ['after_current_publish',null],
  ]
  let resume = recovery
  for (const [step,errorCode] of transitions) {
    const stop = new Error('interrupted during '+step)
    await assert.rejects(registry.recoverPreparedCurrentExecutionRegistryAdvance({
      ...resume.recovery,_testHooks:{onTransactionPoint(point){ if(point===step) throw stop }},
    }),err=>err===stop)
    const observed = await registry.readCurrentExecutionRegistry(root)
    assert.equal(observed.errorCode??null,errorCode)
    t.diagnostic(step+': '+observed.status+' '+(errorCode??'claim still open'))
    resume = await prepareWeatherBoundaryTask(intent)
    assert.equal(resume.status,'recovery_required')
    assert.equal(resume.transactionId,pending.transactionId)
    assert.equal(resume.options,undefined)
    assert.equal(resume.mayRun,false)
    const observedTask=inspectDefault('recovery_required')
    assert.equal(observedTask.registryError,errorCode)
    assert.equal(observedTask.transactionId,pending.transactionId)
  }
  const result=await registry.recoverPreparedCurrentExecutionRegistryAdvance(resume.recovery)
  assert.equal(result.ok,true)
  const read=await registry.readCurrentExecutionRegistry(root)
  assert(read.ok)
  assert.deepEqual(read.registry.latestTrainingTerminal,originalHistory)
  assert.equal(read.registry.activeExecution,null)
  assert.equal(read.registry.nextMachineAction,null)
  assert.equal(read.registry.queueStatus,'failed_closed')
  assert.equal(read.registry.registryRevision,next.registryRevision)
  const replay=await prepareWeatherBoundaryTask(intent)
  assert.equal(replay.status,'already_recorded')
  assert.equal(replay.transactionId,read.registry.transactionId)
  assert.equal(replay.options,undefined)
  assert.equal(replay.mayRun,false)
  assert.equal(inspectDefault('already_recorded').transactionId,pending.transactionId)
  const moduleUrl=new URL('../inspect-world-weather-handoff.mjs',import.meta.url)
  const child=spawnSync(process.execPath,['--v8-pool-size=1','--input-type=module','-e',[
    'import {prepareWeatherBoundaryTask,inspectWeatherRepairHandoff} from '+JSON.stringify(moduleUrl.href),
    'process.chdir(process.env.WEATHER_PRIVATE_TEST_ROOT)',
    'const previous = inspectWeatherRepairHandoff()',
    'const result = await prepareWeatherBoundaryTask(previous.intent)',
    'console.log(JSON.stringify({pid:process.pid,result}))',
  ].join('\n')],{cwd:project,env:{...process.env,WEATHER_PRIVATE_TEST_ROOT:root},encoding:'utf8',windowsHide:true,maxBuffer:65536,timeout:15000})
  assert.equal(child.status,0,child.stderr)
  const restart=JSON.parse(child.stdout)
  assert.notEqual(restart.pid,process.pid)
  assert.deepEqual(restart.result,replay)
  t.diagnostic('private registry writer pid '+pending.pid+', recovered by '+process.pid+', restart pid '+restart.pid)
  await assert.rejects(actions.publishPrepared(options),/expected_previous_revision_mismatch/)
  assert.equal((await registry.readCurrentExecutionRegistry(root)).registrySha256,read.registrySha256)
  const parentFile=path.join(root,next.terminal.parentReview.path)
  fs.renameSync(parentFile,parentFile+'.held')
  try { await assert.rejects(prepareWeatherBoundaryTask(intent),/candidate_not_verified/) }
  finally { fs.renameSync(parentFile+'.held',parentFile) }
  assert.deepEqual(await prepareWeatherBoundaryTask(intent),replay)
  t.diagnostic(JSON.stringify({taskId:replay.taskId,transaction:replay.transactionId,fixtureRevision:replay.registryRevision,
    capsule:next.capsuleRef.sha256,terminal:next.terminalRef.sha256,authorityGranted:false}))
  const archive = path.join(path.dirname(path.dirname(repairCaseFile)),'day31-production-consumer-7jGM5R/handoff.json')
  if (fs.existsSync(path.join(project,archive))) {
    const data=fs.readFileSync(path.join(project,archive))
    assert.equal(baselineSha256(data),'de7f90fb8728b787b1cc94ac4a8559a93d17ea3247b03b019af311d14f209b36')
    const h=JSON.parse(data)
    for (const ref of [h.evidence.completed,h.evidence.terminal,h.serviceReturn.stdout,
      {path:archive,sha256:baselineSha256(data)},
      {path:'.runtime/ai-painter/controller-repair-reviews/first-world-service-offline-214-20261103/verify-through-30.json',
        sha256:'2de08ee6146274a2e67ddb0bcc7a3572da5b6b858f1451d4356da94831f2e828'}]) {
      const file=path.join(root,ref.path)
      const bytes=fs.readFileSync(path.join(project,ref.path))
      assert.equal(baselineSha256(bytes),ref.sha256)
      fs.mkdirSync(path.dirname(file),{recursive:true})
      fs.writeFileSync(file,bytes,{flag:'wx'})
    }
    const combined=inspectDefault('already_recorded',null,archivedHandoffHook(archive,data))
    assert.equal(combined.transactionId,pending.transactionId)
  }
  const after=await finishFixture(read,'fixture-next')
  assert(after.ok)
  await assert.rejects(prepareWeatherBoundaryTask(intent),/already_recorded/)
  inspectDefault('blocked','weather_boundary_already_recorded')
  const rows=keeper.prepare('SELECT task_id,registry_revision FROM registry_revisions WHERE task_id=?').all(next.taskId)
  assert.deepEqual(rows.map(r=>r.registry_revision),[next.registryRevision])
  closeKeeper()
  const closed = inspectDefault('unavailable','weather_boundary_registry_wal_not_open')
  assert.deepEqual(closed.indexOnly,{matched:true,registryRevision:next.registryRevision,transactionState:'committed'})
  assert.equal(closed.transactionId,undefined)
})
