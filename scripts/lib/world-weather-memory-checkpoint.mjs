import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {publishFileAtomic} from './atomic-file-publication.mjs'
import {baselineCanonical, baselineSha256} from './natural-world-baseline-proof.mjs'
import {createEvolutionInputReader, EVOLUTION_STORE, EVOLUTION_REGISTRY} from './natural-world-evolution-input.mjs'
import {readCommittedHeadBundle} from './natural-world-current-head-baseline.mjs'
import {inspectWorldWeatherHandoff} from './world-weather-handoff.mjs'
import {summarizeVerifiedWeather} from './world-weather-memory-summary.mjs'

const recipeRef = {
  id:'data/ai-painter/system-governance/natural-world-weather-memory-summary-v1.json',
  version:'weather-memory-v1', sha256:'b423c355e3b09b2f18dc2e442448054b765fb3f8d7482d0fb825b42a399ec6a9',
}

function readRecipe(read) {
  function bound(ref) {
    const name = ref.id ?? ref.path
    const bytes = read(name, 1024 * 1024)
    assert.equal(baselineSha256(bytes), ref.sha256, 'weather memory binding changed: ' + name)
    return bytes
  }
  const recipe = JSON.parse(bound(recipeRef))
  for (const entry of [recipe.summarizerRef, recipe.sourceValidationRef, ...recipe.sourceDependencies]) bound(entry)
  return recipe
}

function assertLiveHead(read, handoff) {
  try {
    read(EVOLUTION_STORE + '.transaction.json', 65536)
    throw new Error('unsettled world during weather memory read')
  } catch (error) { if (error.code !== 'ENOENT') throw error }
  assert.equal(baselineSha256(read(EVOLUTION_STORE)), handoff.evidence.store.sha256, 'weather memory head changed')
  assert.equal(baselineSha256(read(EVOLUTION_REGISTRY)), handoff.evidence.registry.sha256, 'weather memory registry changed')
  // Same-day maintenance has its own receipt outside the seven daily weather rows.
  const receipt = EVOLUTION_STORE + '.evolution/' + handoff.current.businessKey + '.receipt.json'
  assert.equal(baselineSha256(read(receipt, 65536)), handoff.evidence.receiptSha256, 'weather memory head receipt changed')
}

async function verifiedSnapshot(read, logical, target, expected, limit) {
  for (let attempt = 0; ; attempt++) {
    try {
      const actual = read(logical, limit)
      assert(actual.equals(expected), 'saved weather memory differs from authenticated sources')
      return actual
    } catch (error) {
      if (error.code === 'ENOENT') return null
      // Exclusive publication briefly has two names before the writer removes its staging link.
      if (attempt >= 4 || error.message !== 'evolution_input_file_or_byte_budget' ||
          fs.lstatSync(target, {throwIfNoEntry:false})?.nlink !== 2) throw error
      await wait(10)
    }
  }
}

// The archived weather worker uses native receipts alongside each observation.
function modelHistoryRows(root, read, saved) {
  const file = (path, limit) => {
    const bytes = read(path, limit)
    return {path,bytes,sha256:baselineSha256(bytes)}
  }
  // Maintenance can advance the cursor without adding a weather observation.
  // Reuse the same bounded reader so its commit, event and sidecars participate
  // in the final source recheck, without taking a slot in the model window.
  if (saved.current.eventSha256 !== saved.finalWeatherEventSha256) {
    const live = file(EVOLUTION_STORE)
    assert.equal(live.sha256, saved.current.store.sha256, 'weather memory head changed')
    const head = readCommittedHeadBundle(file, root, EVOLUTION_STORE, live, saved.rows.at(-1).fileSha256)
    assert.equal(head.event.eventKind, 'maintenance')
    assert.equal(head.eventSha, saved.current.eventSha256)
    assert.equal(head.receiptSha, saved.current.receiptSha256)
    assert.equal(head.event.previousEventSha256, saved.finalWeatherEventSha256)
  }
  return saved.rows.map(row => {
    const prefix = EVOLUTION_STORE + '.evolution/' + row.businessKey + '.'
    const snapshot = file(prefix + row.fileSha256 + '.record.json', 512 * 1024)
    const event = JSON.parse(file(prefix + row.eventSha256 + '.event.json', 65536).bytes)
    assert.equal(snapshot.sha256, row.fileSha256)
    const bundle = readCommittedHeadBundle(file, root, EVOLUTION_STORE, snapshot, event.before.expectedFileSha256)
    assert.equal(bundle.eventSha, row.eventSha256)
    assert.equal(bundle.receipt.businessKey, row.businessKey)
    assert.equal(bundle.receipt.tick, row.tick)
    assert.deepEqual(bundle.receipt.identity, saved.identity)
    assert.deepEqual(bundle.record.worldState.payload.environment.evolution.weather.values, row.values)
    return {tick:row.tick,values:row.values,receipt:bundle.receipt}
  })
}

async function memoryHandoff(mode, verifiedHandoff) {
  const root = process.cwd()
  const freshRead = () => createEvolutionInputReader(root).read
  const recipe = readRecipe(freshRead())
  const handoff = verifiedHandoff ?? await inspectWorldWeatherHandoff()
  const memory = summarizeVerifiedWeather(handoff, recipe)
  const bytes = Buffer.from(baselineCanonical({recipe:recipeRef, memory}) + '\n', 'utf8')
  const cap = handoff.predecessorMemory.limits.maxBytes
  assert(bytes.length <= cap, 'weather memory exceeds history byte budget')
  const digest = baselineSha256(bytes)
  const service = path.posix.dirname(handoff.evidence.completed.path)
  const logical = service + '/weather-memory-' + digest + '.json'
  // The archive directory already belongs to this world. Never follow another
  // mount or create a directory named by a checkpoint supplied by a caller.
  const mount = fs.realpathSync(path.resolve(root,'.runtime'))
  assert(service.startsWith('.runtime/ai-painter/world-weather-service/'))
  const directory = path.join(mount,service.slice('.runtime/'.length))
  const target = path.join(directory,path.posix.basename(logical))
  function recheck(expectedSnapshot, historySources = []) {
    const read = freshRead()
    assert.equal(fs.realpathSync(path.resolve(root,'.runtime')), mount)
    assert.equal(fs.realpathSync(directory), directory)
    // Earlier daily receipts and sidecars can disappear while later rows are
    // assembled. Re-open just the bounded row evidence, outside its read cache.
    for (const source of historySources) {
      assert.equal(baselineSha256(read(source.path, source.bytes)), source.sha256, 'weather history source changed')
    }
    readRecipe(read)
    assertLiveHead(read, handoff)
    if (expectedSnapshot) {
      assert(read(logical, cap).equals(expectedSnapshot), 'saved weather memory differs from authenticated sources')
    }
  }
  recheck()
  let stored = await verifiedSnapshot(freshRead(), logical, target, bytes, cap)
  if (!stored && mode === 'prepare') {
    try { publishFileAtomic(target, bytes, {exclusive:true,createParent:false,beforePublish:() => recheck()}) }
    catch (error) { if (error.code !== 'EEXIST' || error.syscall !== 'link') throw error }
    stored = await verifiedSnapshot(freshRead(), logical, target, bytes, cap)
    assert(stored, 'weather memory publication missing')
  }
  recheck(stored)
  const checkpoint = {status:stored ? 'verified' : 'not_prepared', recipe:recipeRef,
    artifact:stored ? {path:logical,sha256:digest,bytes:bytes.length} : null,
    store:memory.current.store, tick:memory.current.tick, stateVersion:memory.current.stateVersion,
    eventCursor:memory.current.eventCursor, firstWeatherDay:memory.rows[0].tick, lastWeatherDay:memory.rows.at(-1).tick,
    historyValueSha256:memory.historyValueSha256, activeSummaryMode:handoff.predecessorMemory.summaryMode,
    productionAdmitted:false}
  if (mode !== 'input' && mode !== 'report') return checkpoint
  if (mode === 'report' && !stored) return {checkpoint, input:null}
  assert(stored, 'current weather memory has not been prepared')
  const saved = JSON.parse(stored).memory
  const {before,head,interval} = handoff.hypotheticalWindow.firstInput
  const historyReader = createEvolutionInputReader(root)
  const input = {identity:saved.identity, before, head, interval,
    historyInputRef:{id:logical,version:recipe.version,sha256:digest}, cutoffCursor:saved.current.eventCursor,
    fieldOrder:saved.fieldOrder, units:saved.units, history:modelHistoryRows(root, historyReader.read, saved),
    historyValueSha256:saved.historyValueSha256}
  const inputBytes = Buffer.byteLength(baselineCanonical(input),'utf8')
  assert(inputBytes <= cap, 'projected weather input exceeds history byte budget')
  recheck(stored, historyReader.coverage().refs)
  return {checkpoint, input, inputBytes, maxHistoryBytes:cap,
    serviceRelease:{
      registry:handoff.evidence.registry,
      previousCapability:handoff.predecessor.capability,
      previousBudget:handoff.predecessor.budget,
      previousRemainingStarts:handoff.predecessor.remainingModelStarts,
      successor:handoff.successor,
    },
    authorizedModelStarts:handoff.hypotheticalWindow.authorizedModelStarts, productionAdmitted:false}
}

// Keep the authenticated handoff private to the deferred read. The service can
// finish reading its own receipts first, then attest the saved input at return.
export async function openScheduledWeatherHandoff(...args) {
  assert.equal(args.length, 0, 'fixed scheduled weather handoff takes no arguments')
  const verified = await inspectWorldWeatherHandoff()
  async function inspectSavedInput() {
    const limits = {
      maxHistoryBytes:verified.predecessorMemory.limits.maxBytes,
      previousRemainingStarts:verified.predecessor.remainingModelStarts,
      authorizedModelStarts:verified.hypotheticalWindow.authorizedModelStarts,
      successorEligible:verified.successor.eligible, productionAdmitted:false,
    }
    try {
      const {checkpoint, input, inputBytes} = await memoryHandoff('report', verified)
      if (!input) return {status:'not_prepared', ...limits}
      return {status:'verified', store:checkpoint.store, tick:checkpoint.tick,
        stateVersion:checkpoint.stateVersion, head:input.head, receiptSha256:verified.evidence.receiptSha256, cutoffCursor:input.cutoffCursor,
        interval:input.interval, firstWeatherDay:checkpoint.firstWeatherDay, lastWeatherDay:checkpoint.lastWeatherDay,
        rowCount:input.history.length, historyInputRef:input.historyInputRef,
        historyValueSha256:input.historyValueSha256, inputBytes, ...limits}
    } catch (error) {
      if (error.code === 'ENOENT') return {status:'unavailable', reason:'evidence_missing', ...limits}
      if (['EACCES', 'EPERM', 'EIO', 'EBUSY'].includes(error.code))
        return {status:'unavailable', reason:'evidence_unreadable', ...limits}
      return {status:'conflict', reason:'saved_input_verification_failed', ...limits}
    }
  }
  return {handoff:structuredClone(verified), inspectSavedInput}
}

export function inspectCurrentWeatherMemory(...args) {
  assert.equal(args.length, 0, 'fixed weather memory inspection takes no arguments')
  return memoryHandoff('inspect')
}

export function prepareCurrentWeatherMemory(...args) {
  assert.equal(args.length, 0, 'fixed weather memory preparation takes no arguments')
  return memoryHandoff('prepare')
}

export function inspectCurrentWeatherInput(...args) {
  assert.equal(args.length, 0, 'fixed weather input inspection takes no arguments')
  return memoryHandoff('input')
}
