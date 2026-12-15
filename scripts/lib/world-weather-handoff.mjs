import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { featureSha } from './world-initialized-evolution.mjs'
import { BASELINE_IDENTITY, baselineSha256 } from './natural-world-baseline-proof.mjs'
import { createEvolutionInputReader, EVOLUTION_STORE } from './natural-world-evolution-input.mjs'
import { readCommittedHeadBundle, readRoadMaintenanceHead, verifyRoadMaintenanceParent } from './natural-world-current-head-baseline.mjs'
import { scheduledPlayerAuthority, checkScheduledLedger } from './natural-world-scheduled-head.mjs'
import { inspectWeatherMemory } from './world-weather-history-selection.mjs'
import { loadLoopRuntime } from './world-evolution-runtime-loader.mjs'
import { WEATHER_NEXT_VERSION, WEATHER_EPOCH } from './world-weather-scheduled-history.mjs'
import { loadAndValidateReleasedCapabilityBinding, TRUSTED_RELEASE_REGISTRY_PATH } from './ai-painter-autonomous-package-decision-core-v3.mjs'
import { preMigrationWeatherCommand } from './natural-world-store-relocation.mjs'
import { readArchivedProjectCommandReceipt, validateProjectCommandBackgroundReceipt } from './ai-painter-autonomous-background-launcher-v1.mjs'

const service = '.runtime/ai-painter/world-weather-service/' + BASELINE_IDENTITY.worldId
const database = service + '/accounting/accounting.sqlite'
const journal = EVOLUTION_STORE + '.transaction.json'
const parse = r => JSON.parse(r.bytes)
const binding = r => ({ path: r.path, sha256: r.sha256, bytes: r.bytes.length })

// This inspector only accepts a settled database. Immutable SQLite ignores WAL,
// so reject a nonempty WAL both before and after the read instead of hiding charges.
function frozenLedger(root, read) {
  const dbFile = read(database)
  const walSize = () => {
    try { return fs.lstatSync(path.resolve(root, database + '-wal')).size }
    catch (error) { if (error.code === 'ENOENT') return 0; throw error }
  }
  assert.equal(walSize(), 0, 'ledger WAL contains an uncheckpointed transaction')
  const uri = pathToFileURL(fs.realpathSync(path.resolve(root, database)))
  uri.search = '?mode=ro&immutable=1'
  const db = new DatabaseSync(uri.href, { readOnly: true })
  try {
    db.exec('PRAGMA query_only=ON; BEGIN')
    assert.equal(db.prepare('PRAGMA quick_check').get().quick_check, 'ok', 'damaged accounting database')
    const current = db.prepare('SELECT * FROM service WHERE id=1').get()
    const slots = db.prepare('SELECT * FROM slots ORDER BY target_tick LIMIT 28').all()
    const batches = db.prepare('SELECT * FROM batches ORDER BY seq LIMIT 15').all()
    assert.equal(walSize(), 0, 'ledger changed while reading')
    return { current, slots, batches, binding: binding(dbFile) }
  } finally { db.close() }
}

// Pure comparison of individually authenticated ledger and history artifacts.
// No caller-supplied facts enter the production inspector.
export function verifyDay30TransferBoundary({ history, cfg, ledger, loggedUsage, usage }) {
  assert.deepEqual(history.identity, BASELINE_IDENTITY, 'wrong history world')
  assert.deepEqual(cfg.identity, BASELINE_IDENTITY, 'wrong accounting world')
  assert.equal(history.originalCutoffUtc, WEATHER_EPOCH)
  assert.equal(cfg.originalCutoffUtc, WEATHER_EPOCH)
  assert.equal(cfg.version, WEATHER_NEXT_VERSION)
  assert.equal(history.maximumValidatedForecastDays, 30)
  assert.equal(cfg.validatedForecastDays, 30)
  const h = history.before
  assert.deepEqual([h.tick, h.stateVersion, h.eventCursor], [30, 31, 31], 'not the terminal day-30 head')
  assert.equal(ledger.current.tick, h.tick)
  assert.equal(ledger.current.file_sha, h.fileSha256)
  assert.equal(ledger.current.event_sha, history.head.eventSha256)
  assert.equal(ledger.current.business_key, history.head.businessKey)
  assert.equal(ledger.current.history_sha, history.historyValueSha256)
  assert.equal(usage.remaining, 0)
  assert.equal(usage.outstanding, null)
  assert.equal(loggedUsage.outstanding, null)
  assert.equal(loggedUsage.remainingOriginalValidatedDays, 0)
  assert.equal(loggedUsage.scope, ledger.current.scope)
  assert.deepEqual([loggedUsage.chargedModelStartSlots, loggedUsage.batchesIssued, loggedUsage.cumulativeIncludingPriorDays,
    loggedUsage.remainingModelStarts, loggedUsage.remainingBatchIssues, loggedUsage.remainingAuthorizedDays, loggedUsage.committedTick],
    [27, 14, 30, 0, 0, 0, 30], 'incomplete original lifetime')
  assert.equal(cfg.origin.tick, 3)
  assert.equal(usage.accounted, 27)
  assert.equal(usage.reserved, 27)
  assert.equal(usage.batches, 14)
  assert.equal(ledger.slots.length, 27)
  assert.equal(ledger.batches.length, 14)
  const trace = history.verifiedTrace.filter(x => x.tick > cfg.origin.tick)
  assert.equal(trace.length, ledger.slots.length, 'weather event count differs')
  const keys = new Set(), events = new Set(), tokens = new Set()
  for (const [index, slot] of ledger.slots.entries()) {
    const event = trace[index], day = 4 + index
    assert.equal(event.tick, day)
    assert.equal(slot.target_tick, day)
    assert.equal(slot.status, 'committed', 'pending/failed model charge')
    assert.equal(slot.commit_file, event.fileSha256)
    assert.equal(slot.commit_event, event.eventSha256)
    assert.equal(slot.input_sha, event.inputSha256)
    assert.equal(event.modelVersion, cfg.version)
    assert(!keys.has(event.businessKey) && !events.has(event.eventSha256) && !tokens.has(slot.token), 'duplicate event or model charge')
    keys.add(event.businessKey); events.add(event.eventSha256); tokens.add(slot.token)
  }
}

function registryPosition(root, reg, authority) {
  const rows = reg.releaseRecords
  assert(Array.isArray(rows) && rows.length <= 256, 'invalid registry size')
  const scoped = rows.filter(r => r.capabilityScope === 'world_evolution')
  const preceding = scoped.filter(r => r.capabilityReleaseIdentity === WEATHER_NEXT_VERSION)
  assert.equal(preceding.length, 1, 'v5 registry identity must be unique')
  const v5 = preceding[0]
  assert.equal(v5.status, 'released_trusted')
  assert.equal(v5.releaseSha256, authority.capability.sha256)
  const newer = scoped.filter(r => r.registryRevision > v5.registryRevision)
  assert(newer.length <= 8, 'successor inspection exceeds bounded release count')
  const inspected = newer.map(r => {
    const id = r.capabilityReleaseIdentity
    assert(typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id))
    assert.equal(r.releasePath, 'data/ai-painter/capability-releases/' + id + '/release.json')
    try {
      const verified = loadAndValidateReleasedCapabilityBinding({ projectRoot: root, capabilityReleasePath: r.releasePath,
        trustedReleaseRegistryPath: TRUSTED_RELEASE_REGISTRY_PATH, requiredCapabilityScope: 'world_evolution' })
      assert.equal(verified.verificationStatus, 'verified_from_machine_adjudication_and_trusted_registry')
      assert.equal(verified.release.capabilityReleaseIdentity, id)
      assert.equal(verified.capabilityReleaseSha256, r.releaseSha256)
      // The current business contract defines no successor admission from registry membership alone.
      return { id, releaseSha256: r.releaseSha256, status: 'release_verified_no_day30_continuation_contract' }
    } catch {
      return { id, releaseSha256: r.releaseSha256, status: 'release_not_independently_verified' }
    }
  })
  return { verifiedPredecessor: v5.capabilityReleaseIdentity, predecessorRegistryRevision: v5.registryRevision,
    registryRevision: reg.registryRevision, worldEvolutionReleaseIdentities: scoped.map(r => r.capabilityReleaseIdentity),
    status: inspected.length ? 'no_qualified_continuation' : 'no_successor_release_registered',
    inspected, eligible: false }
}

function commitState(bundle) {
  const {tick, stateVersion, eventCursor, worldFactsPayloadSha256, statePayloadSha256, recordContentSha256} = bundle.record
  return {tick, stateVersion, eventCursor, fileSha256:bundle.live.sha256, worldFactsPayloadSha256, statePayloadSha256, recordContentSha256}
}

function readCompletedHistory(root, read, live, cfg) {
  const record = parse(live)
  assert.equal(record.tick, 30)
  assert.equal(live.sha256, '690f3ae2d6882391323fa8403e9c2a27ccb6a718de758619aedd7e5941f58b6f')
  const step = service + '/steps/30'
  const input = read(step + '/input.json'), output = read(step + '/output.json')
  const payload = parse(input), result = parse(output)
  const head = readCommittedHeadBundle(read, root, EVOLUTION_STORE, live, payload.before.fileSha256)
  assert.equal(head.event.evidence.inputRef.id, input.path)
  assert.equal(head.event.evidence.inputRef.sha256, input.sha256)
  assert.equal(head.event.evidence.outputRef.id, output.path)
  assert.equal(head.event.evidence.outputRef.sha256, output.sha256)
  assert.equal(result.inputSha256, input.sha256)
  assert.equal(result.checkpointSha256, cfg.model.sha256)
  assert.equal(result.historyValueSha256, featureSha(payload.history))
  assert.deepEqual(payload.identity, BASELINE_IDENTITY)
  assert.equal(payload.verifiedTrace.length, 29)
  // The final committed model input binds the prior 29 verified steps. Read each
  // original transaction and model result again against this sealed trace.
  const window = [], weatherEvents = []
  // Collect the seven committed rows while their original record, receipt and output are open.
  function addWeatherDay(bundle, modelOutput) {
    const {event, record, receipt} = bundle
    const tick = record.tick, weather = record.worldState.payload.environment.evolution.weather
    const start = new Date(Date.parse(WEATHER_EPOCH) + (tick - 1) * 86400000).toISOString()
    const end = new Date(Date.parse(start) + 86400000).toISOString()
    assert.equal(event.toTick, tick)
    assert.equal(event.evidence.capabilityRef.version, cfg.version)
    for (const period of [event.interval, weather.period]) {
      assert.equal(new Date(period.logicalStartUtc).toISOString(), start)
      assert.equal(new Date(period.logicalEndUtc).toISOString(), end)
      assert.equal(period.durationSeconds, 86400)
    }
    assert.deepEqual(weather.fieldOrder, payload.fieldOrder)
    assert.deepEqual(weather.units, payload.units)
    assert.deepEqual(weather.values, modelOutput.values)
    weatherEvents.push(event)
    window.push({ tick, logicalStartUtc:start, logicalEndUtc:end, values:weather.values,
      capability:event.evidence.capabilityRef, businessKey:receipt.businessKey,
      eventSha256:receipt.eventSha256, fileSha256:receipt.fileSha256, outputSha256:event.evidence.outputRef.sha256 })
  }
  let previous
  for (const [index, row] of payload.verifiedTrace.entries()) {
    assert.equal(row.tick, index + 1)
    assert.match(row.businessKey, /^[a-f0-9]{64}$/u)
    assert.match(row.fileSha256, /^[a-f0-9]{64}$/u)
    assert.match(row.eventSha256, /^[a-f0-9]{64}$/u)
    const prefix = EVOLUTION_STORE + '.evolution/' + row.businessKey + '.'
    const event = parse(read(prefix + row.eventSha256 + '.event.json'))
    const stored = read(prefix + row.fileSha256 + '.record.json')
    assert.equal(stored.sha256, row.fileSha256)
    const bundle = readCommittedHeadBundle(read, root, EVOLUTION_STORE, stored, event.before.expectedFileSha256)
    assert.equal(bundle.eventSha, row.eventSha256)
    if (previous) {
      assert.equal(bundle.before.sha256, previous.fileSha256)
      assert.equal(event.previousEventSha256, previous.eventSha256)
    }
    assert.equal(event.evidence.capabilityRef.version, row.modelVersion)
    assert.equal(read(event.evidence.inputRef.id).sha256, row.inputSha256)
    assert.equal(event.evidence.inputRef.sha256, row.inputSha256)
    const priorOutput = read(event.evidence.outputRef.id)
    assert.equal(priorOutput.sha256, row.outputSha256)
    assert.equal(event.evidence.outputRef.sha256, row.outputSha256)
    if (row.tick >= record.tick - 6) addWeatherDay(bundle, parse(priorOutput))
    previous = row
  }
  assert.equal(previous.fileSha256, head.before.sha256)
  assert.equal(previous.eventSha256, head.event.previousEventSha256)
  const before = commitState(head)
  const {tick} = before
  const {businessKey} = head.event
  const verifiedTrace = [...payload.verifiedTrace, {tick, businessKey, eventSha256: head.eventSha, inputSha256: input.sha256,
    outputSha256: output.sha256, modelVersion: head.event.evidence.capabilityRef.version, fileSha256: live.sha256}]
  const history = {before, head: {businessKey, eventSha256: head.eventSha}, verifiedTrace, identity: payload.identity,
    originalCutoffUtc: payload.originalCutoffUtc, maximumValidatedForecastDays: payload.maximumValidatedForecastDays,
    historyValueSha256: featureSha([...payload.history.slice(1), result.values])}
  addWeatherDay(head, result)
  assert.deepEqual(window.map(row => row.tick), [24,25,26,27,28,29,30])
  assert.deepEqual(window.map(row => row.values), [...payload.history.slice(1), result.values])
  const logicalStartUtc = window.at(-1).logicalEndUtc
  const continuationInput = { identity:payload.identity, before, head:history.head, fieldOrder:payload.fieldOrder,
    units:payload.units, history:window, historyValueSha256:history.historyValueSha256,
    interval:{ logicalStartUtc, logicalEndUtc:new Date(Date.parse(logicalStartUtc) + 86400000).toISOString(), durationSeconds:86400 } }
  return {history, head, continuationInput, weatherEvents}
}

export async function inspectWorldWeatherHandoff(...args) {
  assert.equal(args.length, 0, 'fixed production handoff inspection takes no arguments')
  const root = process.cwd(), sources = new Map()
  const reader = createEvolutionInputReader(root)
  const read = (logical, maxBytes = 1024 * 1024) => {
    const bytes = reader.read(logical, maxBytes), item = { path: logical, bytes, sha256: baselineSha256(bytes) }
    sources.set(logical, {sha256:item.sha256, length:bytes.length})
    return item
  }
  function noJournal() {
    try { fs.lstatSync(path.resolve(root,journal)) }
    catch (error) { if (error.code === 'ENOENT') return; throw error }
    throw new Error('world transaction outstanding; handoff not settled')
  }
  noJournal()
  const live = read(EVOLUTION_STORE), registry = read(TRUSTED_RELEASE_REGISTRY_PATH)
  const road = readRoadMaintenanceHead(read, root, EVOLUTION_STORE, live)
  const weatherStore = road ? road.before : live
  const authority = scheduledPlayerAuthority(root, read, weatherStore.sha256)
  const { cfg } = authority
  const { history, head, continuationInput, weatherEvents } = readCompletedHistory(root, read, weatherStore, cfg)
  if (road) verifyRoadMaintenanceParent(read, road, head)
  const currentHead = road ?? head
  const currentState = commitState(currentHead)
  const currentEvent = {businessKey:currentHead.event.businessKey, eventSha256:currentHead.eventSha}
  const finalWeatherCommit = {...history.before, ...history.head, historyValueSha256:history.historyValueSha256}
  const marker = read(service + '/accounting/identity.json'), account = read(service + '/accounting/contract.json')
  const ledger = frozenLedger(root, read)
  const usage = checkScheduledLedger(authority, ledger, parse(account), parse(marker), head)
  const last = cfg.maximumActivations
  assert.equal(last, 14)
  const name = 'scheduled-weather-v5-production-' + last, launchDir = service + '/launches/' + name
  const terminal = read(launchDir+'/background-process-terminal.json'), completed = read(service+'/completed-'+last+'.json')
  const end = parse(completed), exit = parse(terminal), launch = parse(read(launchDir+'/launch-receipt.json'))
  const command = { root, launchIdentity: name, runnerPath: cfg.entry.path, runnerArgs: ['--serve',String(last)], receiptRoot: service + '/launches', receipt: launch }
  const archive = preMigrationWeatherCommand(EVOLUTION_STORE, history.before.tick, head.markerSha, last)
  if (archive) readArchivedProjectCommandReceipt(command, archive)
  else validateProjectCommandBackgroundReceipt(command)
  assert.equal(end.status, 'cumulative_lifetime_exhausted')
  assert.deepEqual(end.after, history.before)
  assert.equal(end.parent.serverPid, launch.processId)
  assert.equal(exit.status, 'runner_process_exited')
  assert.equal(exit.commandIdentitySha256, launch.commandIdentitySha256)
  assert.equal(exit.processStartIdentity, launch.processStartIdentity)
  assert.equal(exit.runnerSha256, cfg.entry.sha256)
  assert.equal(exit.exitCode, 0)
  assert.equal(exit.processId, launch.processId)
  verifyDay30TransferBoundary({ history, cfg, ledger, loggedUsage:end.usage, usage })
  const successor = registryPosition(root, parse(registry), authority)
  const runtime = await loadLoopRuntime(root)
  const predecessorMemory = inspectWeatherMemory({validate:runtime.history.validateWorldEvolutionHistory,
    policy:authority.policy, policyRef:authority.policyRef, input:continuationInput, weatherEvents, currentEvent:currentHead.event})
  // Reject a live revision change instead of mixing a previous Store with a newer release/ledger.
  noJournal()
  const fresh = createEvolutionInputReader(root)
  for (const [name, expected] of sources) {
    assert.equal(baselineSha256(fresh.read(name, Math.max(1, expected.length))), expected.sha256, 'handoff source changed: '+name)
  }
  try { assert.equal(fs.statSync(path.resolve(root,database+'-wal')).size,0,'new ledger transaction') }
  catch (error) { if(error.code!=='ENOENT')throw error }
  return { schema:'natural-world-weather-handoff-inspection-v1', checkedAtUtc:new Date().toISOString(), identity:cfg.identity,
    originalCutoffUtc:cfg.originalCutoffUtc, current:{...currentState,...currentEvent,historyValueSha256:history.historyValueSha256},
    predecessor:{ status:'verified_exhausted', finalCommit:finalWeatherCommit, capability:authority.capability, budget:authority.budget, lifetime:ledger.current.scope,
      committedModelStarts:ledger.slots.length, committedRange:[4,30], priorDays:3, cumulativeDays:30,
      batchesIssued:ledger.batches.length, remainingModelStarts:0, outstanding:null, nativeExitCode:exit.exitCode },
    successor, predecessorMemory, hypotheticalWindow:{ firstDay:31,lastDay:37,maximumAdditionalDays:7,authorizedModelStarts:0, firstInput:{...continuationInput,before:currentState,head:currentEvent} },
    evidence:{ store:binding(live),registry:binding(registry),ledger:ledger.binding,marker:binding(marker),accountingContract:binding(account),
      terminal:binding(terminal),completed:binding(completed),committedEventSha256:currentHead.eventSha,receiptSha256:currentHead.receiptSha } }
}
