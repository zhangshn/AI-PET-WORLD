import {isResearchRun,researchArtifact} from './controlled-research.mjs'
import { createHash } from 'node:crypto'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { readCurrentExecutionRegistry, CURRENT_EXECUTION_REGISTRY_ROOT as REG } from '../ai-painter-current-execution-registry.mjs'
import { adaptLegacyTrainingDetail, legacyRunKind, DRY_RECOVERY_CANDIDATE_SCHEMA, readDryRecoveryCandidate, readCompletionTrainingObservation } from './training-history-detail-adapters.mjs'
import { isReadonlyPostReviewTerminal, readReadonlyPostReviewEnvelope, publicReadonlyReviewArtifact } from './readonly-post-review-history.mjs'
import { readBoundLargeExperimentProjection } from './training-history-large-result-projection.mjs'
import { nativeHistoryRunId, currentNativeHistoryIds, readNativeHistoryRecord, readHistoryEvidenceIndex, HISTORY_INDEX_PATH } from './training-history-evidence-index.mjs'
import { nativeHistoryRoot, nativeReviewRuns, verifyNativeQueryTimeout } from '../local-backup/native-stage0-history.mjs'
import { isDeepStrictEqual } from 'node:util'
import { HistoryError, requireFact, safePath, bytes } from './training-history-safe-bytes.mjs'
import { readNativeProgramLogs, verifyNativeProgramLog } from './training-history-native-logs.mjs'
import { OBSERVATION_CONTRACT, publicObservationTiming, publicControllerTiming, sameBinding } from './training-observation-contract.mjs'
import { readObservationRecord, readInterruptedObservation, legacySingleMapElapsed } from './training-observation-history.mjs'
import {publicObservationArtifact} from './training-observation-public-fields.mjs'
export { HistoryError, safePath, bytes } from './training-history-safe-bytes.mjs'

const JSON_LIMIT = 8 * 1024 * 1024
const IMAGE_LIMIT = 16 * 1024 * 1024
const SHA = /^[a-f0-9]{64}$/
const ID = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,191}$/
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export function historyRoot() { return process.env.AI_CONSOLE_HISTORY_ROOT || process.cwd() }
const parsedEvidenceCache = new Map()
const PARSED_EVIDENCE_ENTRIES = 32, PARSED_EVIDENCE_BYTES = 16 * 1024 * 1024
let parsedEvidenceBytes = 0
function evictParsedEvidence(key) {
  const prior = parsedEvidenceCache.get(key)
  if (prior) { parsedEvidenceBytes -= prior.byteLength; parsedEvidenceCache.delete(key) }
}
async function json(root, binding, { cacheParsed = false, maximumBytes = JSON_LIMIT } = {}) {
  requireFact(binding && typeof binding.path === 'string', 'history_binding_missing')
  const key = cacheParsed ? JSON.stringify([path.resolve(root), binding.path, binding.sha256]) : null
  let read
  // Cached parsing never bypasses safe-path, bounded fresh bytes or SHA checks.
  try { read = await bytes(root, binding.path, Math.min(JSON_LIMIT, maximumBytes), binding.sha256) }
  catch (error) { if (key) evictParsedEvidence(key); throw error }
  const cached = key && parsedEvidenceCache.get(key)
  let value
  if (cached) {
    parsedEvidenceCache.delete(key); parsedEvidenceCache.set(key, cached)
    value = structuredClone(cached.value)
  } else {
    try { value = JSON.parse(read.value.toString('utf8').replace(/^\uFEFF/, '')) }
    catch { throw new HistoryError('history_json_invalid') }
    if (key) {
      parsedEvidenceCache.set(key, { value: structuredClone(value), byteLength: read.value.length })
      parsedEvidenceBytes += read.value.length
      while (parsedEvidenceCache.size > PARSED_EVIDENCE_ENTRIES || parsedEvidenceBytes > PARSED_EVIDENCE_BYTES) {
        evictParsedEvidence(parsedEvidenceCache.keys().next().value)
      }
    }
  }
  return { value, sha256: read.sha256, byteLength: read.value.length, ...(cacheParsed ? { parseCache: {
    hit: Boolean(cached), verification: 'fresh_bytes_sha256', retainedEntries: parsedEvidenceCache.size,
    retainedSourceBytes: parsedEvidenceBytes, maxEntries: PARSED_EVIDENCE_ENTRIES, maxSourceBytes: PARSED_EVIDENCE_BYTES,
  } } : {}) }
}
const caches = new Map()
const inFlight = new Map()
const latestHeads = new Map()
async function verifiedHistory(root) {
  // The official current reader remains the authority; history never writes it.
  await safePath(root, `${REG}/current.json`)
  const current = await readCurrentExecutionRegistry(root)
  requireFact(current.ok, current.errorCode || 'history_current_unreadable', 503)
  const key = path.resolve(root)
  if ((latestHeads.get(key)?.revision ?? 0) <= current.registry.registryRevision) latestHeads.set(key, { revision: current.registry.registryRevision, sha256: current.registrySha256 })
  const cached = caches.get(key)
  if (cached?.sha256 === current.registrySha256 && Date.now() - cached.at < 2000) return cached.value
  const flightKey = `${key}:${current.registrySha256}`
  if (inFlight.has(flightKey)) return inFlight.get(flightKey)
  const promise = traverse(root, current).then(value => { if (latestHeads.get(key)?.sha256 === current.registrySha256) caches.set(key, { sha256: current.registrySha256, value, at: Date.now() }); return value }).finally(() => inFlight.delete(flightKey))
  inFlight.set(flightKey, promise)
  return promise
}
async function traverse(root, current) {
  const eventBytes = await bytes(root, `${REG}/events.jsonl`, JSON_LIMIT)
  let events
  try { events = eventBytes.value.toString('utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) }
  catch { throw new HistoryError('history_events_invalid') }
  const database = new DatabaseSync(await safePath(root, `${REG}/registry.sqlite`), { readOnly: true })
  const records = new Map()
  const runEvents = new Map(), runCapsules = new Map(), runKinds = new Map(), runTaskTerminals = new Map(), eventArtifacts = new Map()
  // One lookup per event, retaining duplicate detection. A short window of
  // committed files avoids thousands of sequential filesystem round trips.
  // Prefetch is not verification: consume only in supersedes order, with the
  // exact expected identity. Do not admit any row beyond a gap.
  const byTransaction = new Map()
  for (const event of events) {
    const id = event.transactionId
    if (!byTransaction.has(id)) byTransaction.set(id,[])
    byTransaction.get(id).push(event)
  }
  const pending = new Map()
  const preload = revision => {
    const rows = database.prepare(`SELECT r.transaction_id AS id,r.current_sha256 AS sha
      FROM registry_revisions r JOIN registry_transactions t ON r.transaction_id=t.transaction_id
      WHERE r.registry_revision<=? AND r.registry_revision>? AND t.status='committed'
      AND r.current_sha256=t.current_sha256 ORDER BY r.registry_revision DESC LIMIT 6`).all(revision,revision-6)
    for (const {id,sha} of rows) {
      if (!ID.test(id) || !SHA.test(sha) || byTransaction.get(id)?.length!==1) continue
      const dir = REG+'/transactions/'+id
      for (const [file,expected] of [['transaction.json',undefined],['current.staged.json',sha]]) {
        if (expected && revision===current.registry.registryRevision && id===current.registry.transactionId) continue
        const path=dir+'/'+file
        pending.set(path,{expected,result:json(root,{path,sha256:expected},{maximumBytes:65536})
          .then(data=>({data}),error=>({error}))})
      }
    }
  }
  const readIndexed = async (path,sha256,revision) => {
    if (!pending.has(path) && pending.size===0) preload(revision)
    const item=pending.get(path)
    pending.delete(path)
    if (item && item.expected===sha256) {
      const {data,error}=await item.result
      if (data) return data
      if (error.message!=='history_byte_limit') throw error
    }
    return json(root,{path,sha256})
  }
  let snapshot = current.registry, digest = current.registrySha256, visited = 0, coverageGap = null
  try {
    database.prepare('BEGIN').run()
    while (snapshot) {
      requireFact(++visited <= 2048, 'history_revision_coverage_limit')
      requireFact(ID.test(snapshot.transactionId), 'history_transaction_identity_invalid')
      const txRoot = `${REG}/transactions/${snapshot.transactionId}`
      const txRead = await readIndexed(`${txRoot}/transaction.json`, undefined, snapshot.registryRevision)
      const tx = txRead.value
      const revision = database.prepare('SELECT * FROM registry_revisions WHERE registry_revision = ?').get(snapshot.registryRevision)
      const row = database.prepare('SELECT * FROM registry_transactions WHERE transaction_id = ?').get(snapshot.transactionId)
      requireFact(tx.status === 'committed' && row?.status === 'committed', 'history_transaction_not_committed')
      requireFact(tx.transactionId === snapshot.transactionId && tx.registryRevision === snapshot.registryRevision && tx.eventSequence === snapshot.eventSequence && tx.currentSha256 === digest, 'history_transaction_conflict')
      requireFact(revision?.transaction_id === snapshot.transactionId && revision?.event_sequence === snapshot.eventSequence && revision?.current_sha256 === digest && row?.current_sha256 === digest, 'history_sqlite_conflict')
      requireFact(revision.task_id === snapshot.taskId && revision.run_id === snapshot.runId, 'history_sqlite_run_conflict')
      const matches = byTransaction.get(snapshot.transactionId) ?? []
      requireFact(matches.length === 1 && matches[0].registryRevision === snapshot.registryRevision && matches[0].eventSequence === snapshot.eventSequence && matches[0].currentSha256 === digest, 'history_event_conflict')
      requireFact(matches[0].taskId === snapshot.taskId && matches[0].runId === snapshot.runId, 'history_event_run_conflict')
      requireFact((tx.previousCurrentSha256 ?? null) === (snapshot.supersedes?.currentSha256 ?? null) && (matches[0].previousCurrentSha256 ?? null) === (snapshot.supersedes?.currentSha256 ?? null), 'history_previous_sha_conflict')
      requireFact(snapshot.schemaVersion === 'ai-painter-current-execution-registry-v1' && snapshot.writerIdentity === 'local_ai_capability_lifecycle_orchestrator', 'history_snapshot_schema_invalid')
      const event = matches[0]
      const ownEvents = runEvents.get(event.runId) ?? []
      ownEvents.push({ eventSequence: event.eventSequence, registryRevision: event.registryRevision, transactionId: event.transactionId, taskId: event.taskId, runId: event.runId, action: event.action ?? null, recordedAtUtc: event.recordedAtUtc ?? null, currentSha256: event.currentSha256, evidenceReferences: [`${txRoot}/transaction.json`, `${txRoot}/current.staged.json`] })
      runEvents.set(event.runId, ownEvents)
      const ownArtifacts = eventArtifacts.get(event.runId) ?? []
      ownArtifacts.push({ role: 'registry_transaction', path: `${txRoot}/transaction.json`, sha256: txRead.sha256 })
      eventArtifacts.set(event.runId, ownArtifacts)
      if (!runCapsules.has(snapshot.runId) && snapshot.taskCapsule) runCapsules.set(snapshot.runId, { ...snapshot.taskCapsule, taskId: snapshot.taskId })
      if (!runKinds.has(snapshot.runId) && snapshot.taskKind) runKinds.set(snapshot.runId, snapshot.taskKind)
      // Traversal is newest-first. Preserve the newest terminal explicitly
      // owned by this Run so a training adapter can follow a later review
      // terminal without scanning directories or borrowing another Run.
      const newestOwnTerminal = !runTaskTerminals.has(snapshot.runId) && snapshot.terminalEvidence
      if (newestOwnTerminal) {
        runTaskTerminals.set(snapshot.runId, { ...snapshot.terminalEvidence, taskId: snapshot.taskId, taskKind: snapshot.taskKind ?? null, registryRevision: snapshot.registryRevision })
      }
      // Retain a Run's newest own dispatch or parent execution failure, even
      // after it ceases to be current and the last worker pointer is unchanged.
      // These sources never advance latestTrainingTerminal or discover files.
      const candidates = [{ binding: snapshot.latestTrainingTerminal, owned: false }]
      if (newestOwnTerminal && ['training_pending', 'qualification_pending', 'failed_closed',
        'experiment_completed_not_formal_qualified','experiment_failed_closed',
        'post_training_visual_review_failed','post_training_component_checks_passed_not_qualified',
        'post_training_review_execution_failed','replay_retention_review_evidence_unknown',
        'replay_retention_review_completed_absolute_failed','replay_retention_review_completed_not_qualified',
        'replay_retention_review_execution_failed'].includes(snapshot.terminalEvidence.status)) {
        candidates.unshift({ binding: { ...snapshot.terminalEvidence, runId: snapshot.runId }, owned: true })
      }
      for (const { binding, owned } of candidates) {
        if (!binding?.runId || !owned && records.has(binding.runId)) continue
        requireFact(ID.test(binding.runId) && SHA.test(binding.sha256), 'history_run_binding_invalid')
        const terminal = (await json(root, binding)).value
        requireFact((terminal.runId ?? terminal.experimentIdentity) === binding.runId && terminal.status === binding.status, 'history_terminal_identity_conflict')
        if (owned) {
          const observedExperiment=terminal.schemaVersion==='ai-painter-learning-capacity-experiment-terminal-v1'
            &&['experiment_completed_not_formal_qualified','experiment_failed_closed'].includes(terminal.status)
          if(isReadonlyPostReviewTerminal(terminal)) {
            await readReadonlyPostReviewEnvelope({ terminal, runId: snapshot.runId,
              readJson: async (b, maximumBytes) => (await json(root,b,{maximumBytes})).value })
          } else if(observedExperiment) {
            // A failed admission/launcher need not have performed an update and
            // must not advance latestTrainingTerminal. Its own committed task
            // terminal still belongs in history; never borrow the prior Run.
            if(!terminal.executionPackage)continue // Explicit legacy compatibility remains below.
            const pkg=(await json(root,terminal.executionPackage,{maximumBytes:2*1024*1024})).value
            if(!Object.hasOwn(pkg,'interfaceContract'))continue
            requireFact(terminal.runId===snapshot.runId&&terminal.experimentIdentity===snapshot.runId
              &&['formalTrainingQualified','formalStageAdvanced','checkpointPromotable','worldEntryAllowed'].every(k=>terminal[k]===false)
              &&terminal.executionState===(terminal.status==='experiment_failed_closed'?'failed_closed':'completed')
              &&(pkg.runId??pkg.experimentIdentity)===snapshot.runId&&typeof pkg.outputRoot==='string'
              &&pkg.outputRoot.startsWith('.runtime/ai-painter/')&&pkg.outputRoot===path.posix.dirname(terminal.executionPackage.path)
              &&binding.path.startsWith(pkg.outputRoot+'/'),'history_observation_terminal_identity_conflict')
          } else {
          const dispatch = ['training_pending', 'qualification_pending'].includes(terminal.status)
          const failure = terminal.status === 'failed_closed' && terminal.executionState === 'failed_closed'
            && !terminal.schema && !terminal.schemaVersion
            && ['training', 'qualification', 'gpu_qualification'].includes(terminal.phase)
          if (!dispatch && !failure) continue
          requireFact(terminal.runId === snapshot.runId && (snapshot.packageId == null || terminal.packageId === snapshot.packageId)
            && (snapshot.capabilityVersion == null || terminal.capabilityVersion === snapshot.capabilityVersion)
            && typeof terminal.packageId === 'string' && ID.test(terminal.packageId)
            && typeof terminal.capabilityVersion === 'string' && ID.test(terminal.capabilityVersion)
            && terminal.executionPackage?.path && SHA.test(terminal.executionPackage.sha256)
            && (!dispatch || terminal.executionState === 'completed'), 'history_dispatch_identity_conflict')
          const pkg = (await json(root, terminal.executionPackage, { maximumBytes: 2 * 1024 * 1024 })).value
          requireFact(pkg.schemaVersion === 'ai-painter-autonomous-closed-loop-package-v1'
            && pkg.packageIdentity === terminal.packageId && pkg.capabilityVersion === terminal.capabilityVersion
            && typeof pkg.outputRoot === 'string' && pkg.outputRoot.startsWith('.runtime/ai-painter/')
            && binding.path.startsWith(`${pkg.outputRoot}/`), 'history_execution_package_identity_conflict')
          }
        }
        records.set(binding.runId, {
          runId: binding.runId, taskId: snapshot.runId === binding.runId ? snapshot.taskId : null,
          runKind: snapshot.runId === binding.runId ? snapshot.taskKind ?? 'unclassified' : 'unclassified',
          terminalStatus: terminal.status, sourceRevision: snapshot.registryRevision,
          startedAtUtc: terminal.startedAtUtc ?? null, finishedAtUtc: terminal.finishedAtUtc ?? terminal.completedAtUtc ?? null, recordedAtUtc: terminal.recordedAtUtc ?? null,
          unavailableFields: ['trainingPlanId', 'manifestEvidenceId', ...(!terminal.startedAtUtc ? ['startedAtUtc'] : []), ...(!(terminal.finishedAtUtc ?? terminal.completedAtUtc) ? ['finishedAtUtc'] : [])],
          trainingPlanId: null, manifestEvidenceId: null, finalizationEvidenceId: binding.sha256,
          terminalBinding: binding, terminalSchema: terminal.schemaVersion ?? terminal.schema,
          evidenceReferences: [binding.path, `${txRoot}/transaction.json`],
        })
      }
      const previous = snapshot.supersedes
      if (!previous) { requireFact(snapshot.registryRevision === 1, 'history_chain_truncated'); break }
      requireFact(previous.registryRevision === snapshot.registryRevision - 1 && previous.eventSequence === snapshot.eventSequence - 1 && ID.test(previous.transactionId) && SHA.test(previous.currentSha256), 'history_supersedes_conflict')
      let old
      try { old = await readIndexed(`${REG}/transactions/${previous.transactionId}/current.staged.json`, previous.currentSha256, previous.registryRevision) }
      catch (error) {
        coverageGap = { fromRevision: previous.registryRevision, reasonCode: error.code === 'ENOENT' ? 'history_snapshot_missing' : error.message }
        break // Preserve only the verified prefix; never skip to an older success.
      }
      requireFact(old.value.registryRevision === previous.registryRevision && old.value.transactionId === previous.transactionId && old.value.runId === previous.runId && old.value.taskId === previous.taskId, 'history_snapshot_identity_conflict')
      snapshot = old.value; digest = old.sha256
    }
  } finally { database.close() }
  for (const record of records.values()) {
    record.runKind = runKinds.get(record.runId) ?? legacyRunKind(record.terminalSchema)
    const ownEvents = runEvents.get(record.runId) ?? []
    if (record.taskId === null && ownEvents.length) record.taskId = ownEvents[0].taskId
    record.registeredAtUtc = ownEvents[0]?.recordedAtUtc ?? null
  }
  return { records: [...records.values()], runEvents, runCapsules, runTaskTerminals, eventArtifacts, sourceRevision: current.registry.registryRevision, sourceSha256: current.registrySha256, verifiedAtUtc: new Date().toISOString(), revisionsVerified: visited, coverageGap }
}
function envelope(history) {
  const observedAtUtc = new Date().toISOString()
  return { dataStatus: 'connected', sourceIdentity: 'ai-painter-training-history', sourceRevision: history.sourceRevision, observedAtUtc, reasonCode: null, unavailableFields: [], provenance: { sourceIdentity: 'ai-painter-training-history', writerIdentity: 'ai_console_training_history_reader_v1', sourceRevision: history.sourceRevision, observedAtUtc, verifiedAtUtc: history.verifiedAtUtc, evidenceReferences: [`${REG}/current.json`, `${REG}/events.jsonl`, `${REG}/registry.sqlite`], trustStatus: 'verified_registry' } }
}
/** @param {{root?: string, cursor?: string|null, limit?: number}} options */
export async function listTrainingHistory({ root = historyRoot(), cursor = null, limit = 20 } = {}) {
  requireFact(Number.isInteger(limit) && limit >= 1 && limit <= 50, 'history_limit_invalid', 400)
  return readHistoryPage(root, await verifiedHistory(root), cursor, limit, true)
}
// Independent evidence cannot confer current registry identity. A terminal, even
// one whose verification fails, supersedes the earlier progress-only anchor.
async function nativeHistoryEntry(root, index, registered, runId) {
  const entries=index.sources.filter(s=>s.runId===runId)
  const terminal=entries.filter(s=>s.kind==='native_stage0_terminal')
  const native=terminal.length ? terminal : entries.filter(s=>s.kind==='native_stage0_progress')
  const others=entries.filter(s=>s.kind==='materialization'&&s.status==='verified')
  if(!native.length&&!others.length)return {}
  if(native.length!==1||native[0].status!=='verified'||(terminal.length&&!native[0].terminalBinding))
    return {reason:native[0]?.reasonCode??'history_independent_run_conflict'}
  try {
    const record = await readNativeHistoryRecord(root,native[0])
    const binding=record.terminalBinding
    if([...others, ...(registered?[registered]:[])].some(s=>!binding || s.terminalBinding?.path!==binding.path||s.terminalBinding?.sha256!==binding.sha256))
      return {reason:'history_independent_run_conflict'}
    if (registered) {
      if (registered.terminalStatus !== record.terminalStatus) return {reason:'history_independent_run_conflict'}
      for (const key of ['identityStatus','taskId','sourceRevision','registeredAtUtc']) record[key]=registered[key]
      record.unavailableFields=record.unavailableFields.filter(key=>key!=='registryEvents')
    }
    return {record}
  } catch { return {reason:'history_native_source_conflict'} }
}

async function readHistoryPage(root, history, cursor, limit, includeRunSummaries) {
  const index = readHistoryEvidenceIndex(root)
  const nativeIds = new Set(currentNativeHistoryIds())
  const nativeSources = []
  const nativeRecords = new Map()
  const runtimeCoverage = []
  const registeredIds = new Set(history.records.map(record => record.runId))
  const independentByRun = new Map()
  const independentConflicts = new Set()
  for (const runId of nativeIds) {
    const subset = index.reasonCode==='history_index_list_limit' ? readHistoryEvidenceIndex(root,runId) : index
    requireFact(subset.indexRevision===index.indexRevision,'history_index_revision_conflict')
    nativeSources.push(...subset.sources.filter(source=>source.runId===runId))
    const registration = history.records.find(r=>r.runId===runId)
    const {record,reason} = await nativeHistoryEntry(root,subset,registration,runId)
    if (reason) independentConflicts.add(runId)
    if (record) nativeRecords.set(runId,record)
    if (record || reason) runtimeCoverage.push({runId,verified:!!record,reasonCode:reason??null,
      scope:record?.progressBinding?'native_stage0_progress':'native_stage0_terminal'})
  }
  for (const source of index.sources) {
    if(nativeIds.has(source.runId))continue
    if (source.kind !== 'materialization' || source.status !== 'verified' || !source.terminalBinding || registeredIds.has(source.runId)) continue
    const previous = independentByRun.get(source.runId)
    if (previous && (previous.logicalPath !== source.logicalPath || previous.sha256 !== source.sha256
      || previous.terminalBinding.path !== source.terminalBinding.path || previous.terminalBinding.sha256 !== source.terminalBinding.sha256)) {
      independentConflicts.add(source.runId); continue
    }
    independentByRun.set(source.runId, source)
  }
  const independentRecords = [...independentByRun.values()].filter(source => !independentConflicts.has(source.runId)).map(source => ({
    runId: source.runId, recordId: source.runId, identityStatus: 'verified_independent_source', taskId: null,
    runKind: 'independent_materialization', terminalStatus: 'independent_evidence_only', sourceRevision: null,
    startedAtUtc: null, finishedAtUtc: null, recordedAtUtc: null, registeredAtUtc: null,
    terminalBinding: { ...source.terminalBinding, runId: source.runId }, evidenceReferences: [source.logicalPath],
    unavailableFields: ['registryEvents', 'trainingPlanId', 'startedAtUtc', 'finishedAtUtc'] }))
  const orderedNative = [...nativeRecords.values()].sort((a,b)=>
    Date.parse(b.recordedAtUtc)-Date.parse(a.recordedAtUtc) || a.runId.localeCompare(b.runId))
  independentRecords.unshift(...orderedNative.filter(r=>!registeredIds.has(r.runId)))
  const registryRows = history.records.filter(r=>!independentConflicts.has(r.runId))
    .map(r=>nativeRecords.get(r.runId)??r)
  const combined = [...independentRecords, ...registryRows]
  const cursorParts=[history.sourceSha256,index.indexRevision,runtimeCoverage,
    orderedNative.map(r=>[r.runId,r.terminalBinding?.sha256??r.progressBinding.sha256])]
  const cursorIdentity = hash(JSON.stringify(cursorParts))
  const indexIncomplete = index.indexRevision !== null && (!index.coverage.complete || independentConflicts.size > 0 || independentRecords.length > 0)
  let offset = 0
  if (cursor !== null) {
    let decoded
    try { requireFact(typeof cursor === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(cursor), 'history_cursor_invalid', 400); decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) } catch { throw new HistoryError('history_cursor_invalid', 400) }
    requireFact(Number.isInteger(decoded.offset) && decoded.offset >= 0 && SHA.test(decoded.sha256), 'history_cursor_invalid', 400)
    requireFact(decoded.sha256 === cursorIdentity, 'history_cursor_revision_conflict')
    requireFact(decoded.offset <= combined.length, 'history_cursor_invalid', 400)
    offset = decoded.offset
  }
  const next = offset + limit
  const pageRecords = combined.slice(offset, next)
  const page = includeRunSummaries ? await Promise.all(pageRecords.map(async record => nativeRecords.has(record.runId)?record:({ ...record,
    ...(await verifiedListReviewSummary(root, record, index.sources)),
    ...(await verifiedListWorkerTiming(root, record, history.runCapsules.get(record.runId))) }))) : pageRecords
  return { ...envelope(history), dataStatus: history.coverageGap || indexIncomplete ? 'partial' : 'connected', reasonCode: history.coverageGap?.reasonCode ?? index.reasonCode ?? (independentConflicts.size ? 'history_independent_run_conflict' : independentRecords.length ? 'history_independent_only_records' : indexIncomplete ? 'history_index_coverage_incomplete' : null), schemaVersion: 'ai_console_training_history_v1', records: page, total: history.coverageGap || indexIncomplete ? null : combined.length, nextCursor: next < combined.length ? Buffer.from(JSON.stringify({ sha256: cursorIdentity, offset: next })).toString('base64url') : null, refreshIntervalMs: 2000,
    indexRevision: index.indexRevision,
    coverage: { scope: 'registered_training_terminals_and_dispatches', revisionsVerified: history.revisionsVerified, verifiedRecordCount: history.records.length,
      gap: history.coverageGap, independentRecordCount: independentRecords.length,
      independentConflicts: [...independentConflicts],
      conflictingSources: [...index.sources.filter(s=>!nativeIds.has(s.runId)), ...nativeSources].filter(source => independentConflicts.has(source.runId)).map(source => ({
        runId: source.runId, logicalPath: source.logicalPath, sha256: source.sha256, status: source.status })),
      directoryDiscovery: index.indexRevision !== null ? 'bounded_background_index' : 'not_connected',
      sources: { registry: { complete: history.coverageGap === null, gap: history.coverageGap },
        ...(runtimeCoverage.length?{runtime_manifest:runtimeCoverage.length===1 ? runtimeCoverage[0] : {
          scope:'native_stage0_formal_training',verified:runtimeCoverage.every(r=>r.verified),records:runtimeCoverage}}:{}),
        generated_result: { complete: index.coverage.complete, scannedAtUtc: index.coverage.scannedAtUtc,
          partialSourceCount: index.coverage.partialSourceCount ?? 0, reasonCode: index.reasonCode,
          sourceGaps: index.sources.filter(source => source.status !== 'verified').slice(0, 20).map(source => ({
            logicalPath: source.logicalPath, reasonCode: source.reasonCode })) } },
      detailSupport: 'registry_and_explicit_parent_bound_independent_evidence; overall_index_coverage_may_be_incomplete' } }
}
export async function listTrainingCheckpoints({ root = historyRoot() } = {}) {
  const history = await verifiedHistory(root)
  const page = await readHistoryPage(root, history, null, 20, false)
  const records = []
  const unavailableFields = ['sourceStage', 'parentCheckpointIdentity', 'qualificationStatus', 'reusePolicy']
  for (const run of page.records) {
    const detail = await readRunFromHistory(root, history, run.runId, null)
    if (detail.dataStatus === 'partial') unavailableFields.push(`${run.runId}:${detail.reasonCode}`)
    for (const cp of detail.record.checkpoints) {
      records.push({
        checkpointIdentity: cp.sha256, sourceRunId: run.runId, artifactId: cp.artifactId,
        logicalPath: cp.logicalPath, byteLength: cp.byteLength, verificationStatus: cp.verificationStatus,
        sourceStage: null, parentCheckpointIdentity: null, qualificationStatus: null, reusePolicy: null,
      })
    }
  }
  // Detail adapters may read the independent index. Reject a page assembled across revisions.
  const { readHistoryEvidenceIndex } = await import('./training-history-evidence-index.mjs')
  requireFact(readHistoryEvidenceIndex(root).indexRevision === page.indexRevision, 'history_index_revision_conflict')
  await safePath(root, `${REG}/current.json`)
  const current = await readCurrentExecutionRegistry(root)
  requireFact(current.ok, current.errorCode || 'history_current_unreadable', 503)
  requireFact(current.registrySha256 === history.sourceSha256, 'history_checkpoint_revision_conflict')
  return { ...page, records, total: null, dataStatus: 'partial', unavailableFields,
    reasonCode: page.reasonCode ?? 'checkpoint_metadata_coverage_partial' }
}
async function verifiedListWorkerTiming(root, record, capsuleBinding = null) {
  if (!record.terminalBinding) return null
  try {
    // Enrich only this bounded page, not the entire registry traversal. Reuse
    // detail's strict explicit parent/package/plan/policy/timing SHA chain;
    // never load images, weights or full details just to display a list card.
    const terminal = (await json(root, record.terminalBinding, { maximumBytes: 2 * 1024 * 1024 })).value
    requireFact((terminal.runId ?? terminal.experimentIdentity) === record.runId
      && (record.terminalStatus === 'independent_evidence_only' || terminal.status === record.terminalStatus),
    'history_terminal_identity_conflict')
    if (terminal.schemaVersion === 'ai-painter-learning-capacity-experiment-terminal-v1') {
      let packageBinding = terminal.executionPackage
      if (capsuleBinding) {
        const capsule = (await json(root,capsuleBinding,{maximumBytes:128*1024})).value
        requireFact(capsule.schemaVersion === 'ai-painter-local-task-capsule-v1'
          && capsule.taskId === capsuleBinding.taskId && capsule.integrity?.status === 'verified'
          && Array.isArray(capsule.evidence) && capsule.evidence.length <= 128, 'history_capsule_schema_conflict')
        const packages = capsule.evidence.filter(b=>b.kind==='experiment_0'&&b.sha256Verified===true)
        requireFact(packages.length===1,'history_package_binding_conflict')
        if(packageBinding)requireFact(sameBinding(packageBinding,packages[0]),'history_package_binding_conflict')
        packageBinding=packages[0]
      }
      if (packageBinding) {
        const pkg=(await json(root,packageBinding,{maximumBytes:2*1024*1024})).value
        requireFact((pkg.experimentIdentity??pkg.runId)===record.runId,'history_package_run_conflict')
        if (pkg.interfaceContract?.schemaVersion === OBSERVATION_CONTRACT) {
          const interrupted=await readInterruptedObservation({pkg,packageBinding,runId:record.runId,terminal,
            readJson:async b=>(await json(root,b,{maximumBytes:65536})).value})
          if(interrupted) return {workerExecutionTiming:interrupted.workerExecutionTiming,
            controllerExecutionTiming:publicControllerTiming(terminal,record.terminalBinding)}
          const {value}=await readObservationRecord({pkg,packageBinding,runId:record.runId,terminal,
            readJson:async b=>(await json(root,b,{maximumBytes:512*1024})).value})
          return {workerExecutionTiming:publicObservationTiming(value,terminal.trainingObservation),
            controllerExecutionTiming:publicControllerTiming(terminal,record.terminalBinding)}
        }
        if (Object.hasOwn(pkg,'interfaceContract')) throw new HistoryError('training_observation_contract_unsupported')
        if (pkg.schemaVersion==='single-map-checkpoint-fit-package-v1'&&terminal.result) {
          const result=(await json(root,terminal.result,{maximumBytes:512*1024})).value
          requireFact(result.experimentIdentity===record.runId&&terminal.result.path.startsWith(pkg.outputRoot+'/'), 'history_result_run_conflict')
          return {experimentTiming:legacySingleMapElapsed(result,terminal.result)}
        }
      }
    }
    const observation = await readCompletionTrainingObservation(root, terminal)
    return observation ? { workerExecutionTiming: observation.workerExecutionTiming,
      ...(observation.workerExecutionTiming.availability !== 'available'
        ? { unavailableFields: [...new Set([...(record.unavailableFields ?? []), 'workerExecutionTiming'])] } : {}) } : null
  } catch (error) {
    // Timing is an independently unavailable field, not a reason to hide the
    // verified catalog row. Raw Run dates keep their original scope and nulls.
    return { unavailableFields: [...new Set([...(record.unavailableFields ?? []), 'workerExecutionTiming'])],
      workerExecutionTiming: { availability: 'unavailable',
      reasonCode: error.code === 'ENOENT' ? 'worker_timing_missing' : error instanceof HistoryError ? error.message : 'worker_timing_unavailable',
      sourcePath: null, sourceSha256: null, scope: null, startedAtUtc: null, endedAtUtc: null,
      elapsedSeconds: null, status: null, stopReason: null } }
  }
}
async function verifiedListReviewSummary(root, record, sources) {
  const terminal = record.terminalBinding
  if (!terminal) return null
  const materializations = sources.filter(source => source.runId === record.runId && source.kind === 'materialization'
    && source.status === 'verified' && source.terminalBinding?.path === terminal.path
    && source.terminalBinding.sha256 === terminal.sha256)
  if (materializations.length !== 1) return null
  const materialization = materializations[0]
  const reviews = sources.filter(source => source.runId === record.runId && source.kind === 'review'
    && source.status === 'verified' && source.parentBinding.path === materialization.logicalPath
    && source.parentBinding.sha256 === materialization.sha256)
  if (reviews.length !== 1) return null
  try {
    // List refreshes every two seconds. Bound each read independently; detail
    // remains the full 8 MiB path when a verified report exceeds this budget.
    const read = async source => JSON.parse((await bytes(root, source.logicalPath, 128 * 1024, source.sha256)).value.toString('utf8'))
    const [training, report, review] = await Promise.all([
      read({ logicalPath: terminal.path, sha256: terminal.sha256 }), read(materialization), read(reviews[0]),
    ])
    const candidate = report.candidate?.candidateRgb
    if (training.runId !== record.runId || (record.terminalStatus !== 'independent_evidence_only'
      && training.status !== record.terminalStatus)
      || report.runId !== record.runId || report.trainingTerminal?.path !== terminal.path
      || report.trainingTerminal.sha256 !== terminal.sha256 || review.runId !== record.runId
      || report.workerTerminal?.path !== training.workerTerminal?.path
      || report.workerTerminal?.sha256 !== training.workerTerminal?.sha256
      || report.checkpoint?.path !== training.checkpoint?.path
      || report.checkpoint?.sha256 !== training.checkpoint?.sha256
      || review.materialization?.path !== materialization.logicalPath
      || review.materialization.sha256 !== materialization.sha256
      || !candidate?.path || !SHA.test(candidate.sha256)
      || review.candidateRgb?.path !== candidate.path || review.candidateRgb.sha256 !== candidate.sha256
      || typeof review.status !== 'string' || review.status.length > 192
      || !Array.isArray(review.issueCodes) || review.issueCodes.length > 128
      || !review.issueCodes.every(code => typeof code === 'string' && code.length <= 192)) return null
    return { independentReviewStatus: review.status, independentReviewIssueCodes: review.issueCodes,
      reviewStatusSource: 'verified_independent_parent_binding' }
  } catch { return null }
}
function artifact(runId, role, binding, metadata = {}) {
  requireFact(binding && typeof binding.path === 'string' && SHA.test(binding.sha256), 'history_artifact_binding_invalid')
  const identity = [runId, role, binding.path, binding.sha256]
  if (metadata.observationToken && metadata.batch !== 'v9') identity.push(metadata.epoch,metadata.observationToken)
  const artifactId = hash(JSON.stringify(identity))
  return { artifactId, role, logicalPath: binding.path, sha256: binding.sha256, verificationStatus: 'binding_verified_bytes_not_read', ...metadata, url: `/api/ai-console/training/history/${encodeURIComponent(runId)}/artifacts/${artifactId}` }
}
async function augmentIndexedEvidence(root, runId, registration, terminal, detail) {
  const { readHistoryEvidenceIndex, HISTORY_INDEX_PATH } = await import('./training-history-evidence-index.mjs')
  const index = readHistoryEvidenceIndex(root, runId)
  if (terminal.schemaVersion === 'ai-painter-mvp256-dry-v24-training-lifecycle-v1') {
    return augmentDryRecoveryEvidence(root, runId, registration, terminal, detail, index)
  }
  const matches = index.sources.filter(source => source.kind === 'materialization' && source.status === 'verified'
    && source.terminalBinding?.path === registration.terminalBinding.path && source.terminalBinding.sha256 === registration.terminalBinding.sha256)
  if (matches.length === 0) {
    const unsupported = index.sources.find(source => source.kind === 'materialization'
      && source.terminalBinding?.path === registration.terminalBinding.path
      && source.terminalBinding.sha256 === registration.terminalBinding.sha256)
    detail.record.detailCoverage = { ...(detail.record.detailCoverage ?? {}), independentIndex: index.dataStatus,
      indexRevision: index.indexRevision, indexCoverage: index.coverage,
      reason: unsupported?.reasonCode ?? index.reasonCode ?? 'history_independent_materialization_not_indexed' }
    return detail
  }
  requireFact(matches.length === 1, 'history_independent_materialization_conflict')
  const source = matches[0]
  const report = (await json(root, { path: source.logicalPath, sha256: source.sha256 })).value
  requireFact(report.runId === runId && report.schemaVersion && typeof report.schemaVersion === 'string', 'history_independent_materialization_identity_conflict')
  requireFact(report.trainingTerminal?.path === registration.terminalBinding.path && report.trainingTerminal.sha256 === registration.terminalBinding.sha256,
    'history_independent_materialization_parent_conflict')
  const same = (left, right, code) => requireFact(left?.path === right?.path && left?.sha256 === right?.sha256, code)
  same(report.workerTerminal, terminal.workerTerminal, 'history_independent_worker_conflict')
  same(report.checkpoint, terminal.checkpoint, 'history_independent_checkpoint_conflict')
  requireFact(report.candidate && typeof report.candidate.sampleId === 'string' && report.candidate.sampleId.length <= 192
    && report.candidate.split === 'validation' && report.artifacts && !Array.isArray(report.artifacts)
    && Object.keys(report.artifacts).length <= 128, 'history_independent_materialization_schema_unsupported')
  const record = detail.record
  const seen = new Map(record.artifacts.map(item => [item.logicalPath, item]))
  const append = (role, binding, metadata = {}) => {
    requireFact(binding?.path && SHA.test(binding.sha256), 'history_independent_artifact_binding_invalid')
    const prior = seen.get(binding.path)
    if (prior) { requireFact(prior.sha256 === binding.sha256, 'history_independent_artifact_conflict'); return prior }
    requireFact(record.artifacts.length < 256, 'history_record_limit', 413)
    const item = artifact(runId, role, binding, metadata)
    record.artifacts.push(item); seen.set(binding.path, item)
    return item
  }
  append('evidence', { path: source.logicalPath, sha256: source.sha256 }, { evidenceKind: 'independent_materialization' })
  const phase = (await json(root, terminal.workerTerminal)).value
  requireFact(phase.runId === runId, 'history_independent_worker_run_conflict')
  record.optimizerSteps = phase.optimizerStepsGenerator ?? phase.optimizerSteps ?? record.optimizerSteps
  record.resolution = phase.stage?.width && phase.stage?.height ? { width: phase.stage.width, height: phase.stage.height } : record.resolution
  if (terminal.checkpoint) {
    const item = append('checkpoint', terminal.checkpoint, { optimizerSteps: record.optimizerSteps, promotable: false })
    const info = await stat(await safePath(root, item.logicalPath))
    requireFact(info.isFile(), 'history_checkpoint_not_file')
    item.byteLength = info.size
    if (!record.checkpoints.some(checkpoint => checkpoint.artifactId === item.artifactId)) record.checkpoints.push(item)
  }
  const sampleId = report.candidate.sampleId
  const original = append('original', report.candidate.referenceRgb, { sampleId, split: report.candidate.split, sourceRole: 'held_out_reference_rgb' })
  const output = append('output', report.candidate.candidateRgb, { sampleId, split: report.candidate.split,
    inferenceMode: report.candidate.artifactIdentity?.inferenceMode ?? null, formalQualification: false })
  const condition = report.candidate.conditionPack ? append('condition', report.candidate.conditionPack, { sampleId, split: report.candidate.split }) : null
  record.samples.push({ sampleId, split: report.candidate.split, original, condition, output })
  const unsupportedArtifacts = []
  for (const [label, binding] of Object.entries(report.artifacts)) {
    requireFact(label.length <= 128 && binding?.path && SHA.test(binding.sha256), 'history_independent_artifact_binding_invalid')
    if (/\.(?:png|jpe?g)$/iu.test(binding.path)) append('image', binding, { sampleId, split: report.candidate.split,
      sourceLabel: label, associationStatus: 'declared_in_materialization_no_role_inferred_from_filename' })
    else unsupportedArtifacts.push({ sourceLabel: label, logicalPath: binding.path, sha256: binding.sha256,
      contentStatus: 'unsupported_schema' })
  }
  if (report.metrics && typeof report.metrics === 'object') record.metrics.push({ source: 'independent_materialization', sampleId, measurements: report.metrics })
  const reviews = index.sources.filter(item => item.kind === 'review' && item.status === 'verified'
    && item.parentBinding.path === source.logicalPath && item.parentBinding.sha256 === source.sha256)
  const unsupportedReview = index.sources.find(item => item.kind === 'review' && item.status !== 'verified'
    && item.parentBinding.path === source.logicalPath && item.parentBinding.sha256 === source.sha256)
  requireFact(reviews.length <= 1, 'history_independent_review_conflict')
  let reviewStatus = 'not_indexed'
  if (reviews.length) {
    const review = (await json(root, { path: reviews[0].logicalPath, sha256: reviews[0].sha256 })).value
    requireFact(review.runId === runId && review.materialization?.path === source.logicalPath
      && review.materialization.sha256 === source.sha256 && Array.isArray(review.issueCodes)
      && review.issueCodes.length <= 128 && review.issueCodes.every(code => typeof code === 'string' && code.length <= 192),
    'history_independent_review_identity_conflict')
    same(review.candidateRgb, report.candidate.candidateRgb, 'history_independent_candidate_conflict')
    append('evidence', { path: reviews[0].logicalPath, sha256: reviews[0].sha256 }, { evidenceKind: 'independent_review' })
    reviewStatus = review.status
    record.qualification = { ...record.qualification, independentReviewStatus: review.status, issueCodes: review.issueCodes,
      independentReviewClaims: { formalStage0QualificationGranted: review.formalStage0QualificationGranted === true,
        runtimePublicationGranted: review.runtimePublicationGranted === true, visualQualityGranted: review.visualQualityGranted === true },
      formalGrantNotInferredFromIndependentEvidence: true }
    record.metrics.push({ source: 'independent_review', sampleId, issueCodes: review.issueCodes,
      measurements: { detail: review.detail?.status ?? null, aesthetic: review.aesthetic?.status ?? null, alignment: review.alignment?.status ?? null } })
  }
  detail.unavailableFields = detail.unavailableFields.filter(field => !['samples', 'metrics', 'checkpoints', 'resolution'].includes(field))
  record.detailCoverage = { adapter: 'explicit_parent_bound_independent_evidence', supported: true,
    sourcePolicy: 'bounded_index_and_rechecked_sha256_parent_bindings', indexRevision: index.indexRevision,
    indexCoverage: index.coverage, materializationStatus: 'verified', reviewStatus,
    reviewGap: reviews.length ? null : unsupportedReview?.reasonCode ?? null,
    unsupportedArtifacts,
    candidateQualification: 'unqualified_until_independent_review_and_formal_gate' }
  detail.provenance.evidenceReferences = [...detail.provenance.evidenceReferences, HISTORY_INDEX_PATH, source.logicalPath,
    ...(reviews.length ? [reviews[0].logicalPath] : [])]
  detail.dataStatus = index.coverage.complete && reviews.length ? 'connected' : 'partial'
  detail.reasonCode = !reviews.length ? 'history_independent_review_not_indexed'
    : !index.coverage.complete ? 'history_index_coverage_incomplete' : null
  return detail
}
async function augmentDryRecoveryEvidence(root, runId, registration, terminal, detail, index) {
  const sources = index.sources.filter(source => source.kind === 'materialization'
    && source.terminalBinding?.path === registration.terminalBinding.path
    && source.terminalBinding.sha256 === registration.terminalBinding.sha256)
  const record = detail.record, coverage = record.detailCoverage ?? {}, availability = { ...(coverage.availability ?? {}) }
  const candidates = [], gaps = []
  let reads = coverage.jsonReads ?? 0
  const readBound = async bound => {
    requireFact(++reads <= 16, 'history_dry_read_limit', 413)
    return (await json(root, bound, { maximumBytes: 2 * 1024 * 1024 })).value
  }
  const note = (source, status, reasonCode) => gaps.push({ logicalPath: source.logicalPath, status, reasonCode })
  // An old partial index row is only a discovery hint. Fresh source bytes and
  // every parent are verified below; GET never upgrades or rewrites that row.
  for (const source of sources.slice(0, 8)) {
    try {
      const bound = { path: source.logicalPath, sha256: source.sha256 }
      const manifest = await readBound(bound)
      if (manifest.schemaVersion !== DRY_RECOVERY_CANDIDATE_SCHEMA) { note(source, 'unsupported_schema', 'history_dry_candidate_schema_unsupported'); continue }
      const candidate = await readDryRecoveryCandidate({ runId, manifest, manifestBinding: bound,
        terminalBinding: registration.terminalBinding, terminal, requireFact,
        readJson: readBound })
      candidates.push({ source, candidate })
    } catch (error) {
      if (['ENOENT', 'EACCES', 'EPERM'].includes(error.code) || error.status === 413
        || ['history_dry_candidate_binding_missing', 'history_dry_candidate_schema_unsupported'].includes(error.message)) {
        note(source, error.status === 413 ? 'over_limit' : error.code === 'ENOENT' ? 'missing'
          : ['EACCES', 'EPERM'].includes(error.code) ? 'unreadable' : 'unsupported_schema', error.message)
      } else throw error
    }
  }
  if (sources.length > 8) { availability.candidateManifest = 'over_limit'; candidates.length = 0 }
  else availability.candidateManifest = candidates.length ? 'available' : gaps[0]?.status ?? 'not_recorded'
  requireFact(candidates.length <= 1, 'history_independent_materialization_conflict')
  if (candidates.length) {
    const { source, candidate } = candidates[0]
    const append = (role, binding, metadata = {}) => {
      const prior = record.artifacts.find(item => item.role === role && item.logicalPath === binding.path)
      if (prior) { requireFact(prior.sha256 === binding.sha256, 'history_artifact_binding_conflict'); return prior }
      requireFact(record.artifacts.length < 256, 'history_record_limit', 413)
      const item = artifact(runId, role, binding, metadata); record.artifacts.push(item); return item
    }
    const metadata = { sampleId: candidate.sampleId, split: candidate.split, epoch: candidate.epoch,
      purpose: 'validation_prediction', formalQualification: false, sourcePath: source.logicalPath, sourceSha256: source.sha256 }
    append('evidence', { path: source.logicalPath, sha256: source.sha256 }, { evidenceKind: 'dry_recovery_candidate_manifest' })
    const output = append('output', candidate.output, metadata)
    const original = candidate.original ? append('original', candidate.original, { ...metadata, purpose: 'held_out_reference_rgb' }) : null
    const condition = candidate.condition ? append('condition', candidate.condition, { ...metadata, purpose: 'declared_subject_condition' }) : null
    const sample = record.samples.find(row => row.sampleId === candidate.sampleId)
    if (sample) Object.assign(sample, { original, condition, output })
    else record.samples.push({ sampleId: candidate.sampleId, split: candidate.split, original, condition, output })
    const metric = record.metrics.find(row => row.sampleId === candidate.sampleId && row.epoch === candidate.epoch)
    if (metric) metric.image = output
    record.resolution = candidate.resolution
    availability.candidateImages = 'available'
    availability.samples = 'available'; availability.resolution = 'available'
    for (const field of ['original', 'condition']) {
      availability[`samples.${field}`] = candidate[field] ? 'available' : 'not_recorded'
      if (coverage[field === 'original' ? 'originals' : 'conditions']) {
        const fieldCoverage = coverage[field === 'original' ? 'originals' : 'conditions']
        fieldCoverage.availableSampleIds = [...new Set([...fieldCoverage.availableSampleIds, ...(candidate[field] ? [candidate.sampleId] : [])])]
        fieldCoverage.notRecordedSampleIds = fieldCoverage.notRecordedSampleIds.filter(id => !fieldCoverage.availableSampleIds.includes(id))
        fieldCoverage.complete = fieldCoverage.notRecordedSampleIds.length === 0
      }
    }
    detail.unavailableFields = detail.unavailableFields.filter(field => !['samples', 'candidateImages', 'resolution'].includes(field)
      && !(['samples.original', 'samples.condition'].includes(field)
        && coverage[field === 'samples.original' ? 'originals' : 'conditions']?.complete))
    detail.provenance.evidenceReferences = [...new Set([...detail.provenance.evidenceReferences, source.logicalPath])]
  }
  record.detailCoverage = { ...coverage, availability, independentIndex: index.dataStatus,
    indexRevision: index.indexRevision, indexCoverage: index.coverage,
    jsonReads: Math.min(reads, 16), candidateCount: record.artifacts.filter(item => item.role === 'output').length,
    candidateMaterialization: { supported: candidates.length > 0, sourcePolicy: 'indexed_hint_fresh_sha256_explicit_parents_only',
      scope: 'explicit_validation_subject_only', sourceGaps: gaps, sourceLimit: 8,
      jsonReadLimit: 16, parentJsonBytesLimit: 2 * 1024 * 1024 }, complete: false }
  detail.dataStatus = 'partial' // This adds one subject, not all validation images or a review.
  detail.reasonCode ??= 'history_dry_detail_partial'
  return detail
}

// Only the history detail needs the terminal's optional diagnosis. Sections, image
// requests and listings keep their existing read sets.
async function readHistoryDetail(runId, { root = historyRoot(), previewArtifactId = null } = {}) {
  requireFact(typeof runId === 'string' && ID.test(runId), 'history_run_id_invalid', 400)
  return readRunFromHistory(root, await verifiedHistory(root), runId, previewArtifactId)
}
export async function readTrainingRun(runId, {root=historyRoot(),previewArtifactId=null}={}) {
  const detail=await readHistoryDetail(runId,{root,previewArtifactId})
  const record=detail.record
  if(runId!==nativeHistoryRunId || record.runKind!=='native_stage0_formal_training' ||
      record.terminalStatus!=='failed_closed' || !record.startedAtUtc)return detail
  const diagnosis=await readNativeFailureDiagnosis(root,record)
  if(diagnosis)record.failureSummary={...record.failureSummary,diagnosis}
  return detail
}

async function readNativeFailureDiagnosis(root,record) {
  const segment=record.unconfirmedSegment
  if(!Number.isInteger(segment)||segment<1||segment>48||segment!==record.sealedSegments+1)return null
  const run=nativeHistoryRoot(nativeHistoryRunId)
  const number=String(segment).padStart(2,'0'),dir=run+'/segments/'+number
  const read=async(path,limit=8192)=>JSON.parse((await bytes(root,path,limit)).value)
  const bound=async(ref,path,limit=16384)=>{
    requireFact(ref.path===path && SHA.test(ref.sha256),'history_native_failure_binding_conflict')
    const data=await bytes(root,path,limit,ref.sha256)
    requireFact(ref.bytes===undefined || ref.bytes===data.value.length,'history_native_failure_size_conflict')
    return JSON.parse(data.value)
  }
  try{
    const terminal=await bound(record.terminalBinding,run+'/terminal.json')
    const pinned=nativeReviewRuns.v9.stopReadback
    const snapshot=await bound(pinned,pinned.path,64*1024), status=snapshot.source
    if(snapshot.terminal?.path!==record.terminalBinding.path || snapshot.terminal.sha256!==record.terminalBinding.sha256 ||
      status?.runId!==record.runId || status.sourceRunRoot!==run || status.source!=='local_native_stage0_service' ||
      !isDeepStrictEqual(status.terminal,terminal) || status.startedAtUtc!==record.startedAtUtc)return null
    const stopRef=name=>{
      const path=dir+'/'+name+'.json',refs=snapshot.stopEvidence.filter(ref=>ref.path===path)
      requireFact(refs.length===1,'history_native_failure_binding_conflict')
      return refs[0]
    }
    const stopped=(name,limit)=>bound(stopRef(name),dir+'/'+name+'.json',limit)
    const start=await read(run+'/events/start-'+number+'.json')
    if(start.runId!==record.runId||start.phase!=='train'||start.eventId!=='start-'+number||
      start.segment!==segment||start.startPair!==record.sealedPairs)return null
    const ticket=await bound(start.ticket,dir+'/ticket.json')
    if(!isDeepStrictEqual(ticket.previous?.receipt,terminal.lastSealed)||
      !isDeepStrictEqual(ticket.previous?.checkpoint,terminal.mostRecentSealedCheckpoint))return null
    if(!isDeepStrictEqual(start.ticket,stopRef('ticket')) ||
      !isDeepStrictEqual(ticket,status.lastSegmentTicket) || !isDeepStrictEqual(status.firstFailure,stopRef('worker-failure')))return null
    const [heartbeat,worker,pair,owner,active]=await Promise.all([
      stopped('heartbeat',8192),stopped('worker-failure',4096),stopped('pair-failure',8192),
      stopped('ownership',64*1024),stopped('active-pair',8192)])
    if(!pair.position || !isDeepStrictEqual(pair.position,active.position) ||
      pair.phase?.phase!=='before_pair' || pair.phase.utc!==active.atUtc ||
      !isDeepStrictEqual(pair.phase.completedInMemory,pair.completedInMemory) ||
      active.startCounts?.generator!==pair.completedInMemory.G ||
      active.startCounts.discriminator!==pair.completedInMemory.D ||
      !(Date.parse(ticket.issuedAtUtc)<=Date.parse(start.atUtc) &&
        Date.parse(start.atUtc)<=Date.parse(owner.receipt?.proof?.rootCreationDateUtc) &&
        Date.parse(heartbeat.utc)<=Date.parse(active.atUtc) && Date.parse(active.atUtc)<=Date.parse(pair.atUtc)) ||
      !isDeepStrictEqual(heartbeat,status.worker.heartbeat))return null
    return verifyNativeQueryTimeout({terminal,ticket,heartbeat,worker,pair,owner},
      {segment,committed:record.sealedPairs,hostPid:status.host.pid,
        startedAt:record.startedAtUtc,endedAt:record.finishedAtUtc,observedAt:record.recordedAtUtc})
  }catch{return null}
}

// Original receipt of the eight-image development observation for the sealed V9 run.
const nativeObservation = Object.freeze({epoch:12,batch:'v9',token:'f183e9a55f885e86064a64f02af738c6b227863eb3ca90bcf072310fadc5f692'})

async function nativeObservationQuery(root,record,epoch) {
  if (record.runId===nativeHistoryRunId) return nativeObservation
  const base=nativeHistoryRoot(record.runId)
  const event=JSON.parse((await bytes(root,base+'/events/review-'+epoch+'.json',16384)).value)
  const receipt=await bytes(root,base+'/review/receipt-'+epoch+'.json',16384)
  const {report}=JSON.parse(receipt.value)
  requireFact(event.runId===record.runId && event.phase==='train' && event.eventId==='review-'+epoch
    && report.path===base+'/review/epoch-'+epoch+'.json' && isDeepStrictEqual(event.review,report)
    && (epoch!==24 || !record.reviewBinding || isDeepStrictEqual(report,record.reviewBinding)),
    'history_native_observation_conflict')
  return {batch:record.batch,epoch,token:receipt.sha256}
}

async function addNativeDevelopmentObservation(root, detail) {
  const record = detail.record
  const observations=[]
  const {readDevelopmentReview} = await import('../local-backup/native-stage0-development-review.mjs')
  // Fixed validation checkpoints only. Keep either verified set if the other is missing.
  for (const epoch of [24,12]) {
    if (record.sealedPairs < epoch*48) continue
    try {
      const query=await nativeObservationQuery(root,record,epoch)
      const review=readDevelopmentReview(query,{root,includeImageBindings:true})
      requireFact(review.runId===record.runId && review.epoch===epoch && review.rows.length===8 &&
        (epoch===12 ? review.status==='observation_only' :
          ['stage0_quality_passed','stage0_quality_rejected'].includes(review.status) &&
          (!record.reviewBinding || (review.status==='stage0_quality_passed')===(record.terminalStatus==='training_completed_fixed_review_passed'))),
        'history_native_observation_conflict')
      const samples=[], metrics=[], artifacts=[]
      for (const [index,row] of review.rows.entries()) {
        const identity={sampleId:row.sample,split:'validation',epoch}
        const metadata={...identity,evidenceKind:'native_stage0_fixed_observation',observationIndex:index,
          batch:query.batch,observationToken:review.token}
        const original=artifact(record.runId,'original',row.sourceImage,{...metadata,resolution:[1024,768]})
        const output=artifact(record.runId,'output',row.prediction,{...metadata,resolution:[256,192]})
        artifacts.push(original,output)
        samples.push({...identity,original,output})
        metrics.push({...identity,rgbMae:row.rgbMae,baselineRgbMae:row.baselineRgbMae,objectCorrelations:row.objects})
      }
      record.samples.push(...samples)
      record.metrics.push(...metrics)
      record.artifacts.push(...artifacts)
      observations.push({epoch,status:review.status,sampleCount:samples.length,
        ...(epoch===12?{checkpointEligibleForSelection:false}:{})})
    } catch (error) {
      observations.push({epoch,status:'unavailable',
        reasonCode:error?.status===409?'history_native_observation_identity_changed':'history_native_observation_unavailable'})
    }
  }
  if (record.metrics.length) {
    record.unavailableFields=detail.unavailableFields=detail.unavailableFields.filter(key=>key!=='metrics'&&key!=='samples')
  }
  record.detailCoverage.fixedObservations=observations
  record.detailCoverage.fixedObservation=observations[0]??{status:'not_reached',epoch:12}
  return detail
}

async function readRunFromHistory(root, history, runId, previewArtifactId) {
  const registration = history.records.find(record => record.runId === runId)
  if(currentNativeHistoryIds().includes(runId)){
    const index=readHistoryEvidenceIndex(root,runId)
    const native=await nativeHistoryEntry(root,index,registration,runId)
    requireFact(!native.reason,native.reason??'history_native_source_conflict')
    if(native.record){
      const base=envelope(history),r=native.record
      const sourceIdentity=registration?base.sourceIdentity:'ai-painter-independent-training-history'
      const gap=history.coverageGap??(registration?null:{reasonCode:'history_run_not_in_verified_registry_prefix'})
      return addNativeDevelopmentObservation(root,{...base,schemaVersion:'ai_console_training_run_detail_v1',sourceIdentity,
        sourceRevision:r.sourceRevision,dataStatus:'partial',reasonCode:registration?'history_native_metadata_only':'history_independent_not_in_verified_registry_prefix',
        unavailableFields:r.unavailableFields,provenance:{...base.provenance,sourceIdentity,
          sourceRevision:r.sourceRevision,writerIdentity:'ai_console_training_history_independent_reader_v1',trustStatus:'verified_independent_parent_binding',
          evidenceReferences:[HISTORY_INDEX_PATH,...r.evidenceReferences]},record:{...r,artifacts:[],samples:[],metrics:[],checkpoints:[],
          events:registration?[...(history.runEvents.get(runId)??[])].sort((a,b)=>a.eventSequence-b.eventSequence):[],
          eventCoverage:{scope:'verified_registry_events_only',complete:gap===null,gap},
          detailCoverage:{indexRevision:index.indexRevision,registryAssociation:registration?'verified_registry':'not_in_verified_prefix'}}})
    }
    requireFact(registration,'history_run_not_found',404)
  }
  if (!registration) {
    const index = readHistoryEvidenceIndex(root, runId)
    const sources = index.sources.filter(source => source.kind === 'materialization' && source.status === 'verified' && source.terminalBinding)
    requireFact(sources.length > 0, 'history_run_not_found', 404)
    requireFact(sources.length === 1, 'history_independent_run_conflict')
    const binding = sources[0].terminalBinding
    const terminal = (await json(root, binding)).value
    requireFact(terminal.runId === runId && typeof terminal.status === 'string', 'history_independent_terminal_identity_conflict')
    const base = envelope(history)
    base.sourceIdentity = 'ai-painter-independent-training-history'
    base.sourceRevision = null
    base.dataStatus = 'partial'
    base.reasonCode = 'history_independent_not_in_verified_registry_prefix'
    base.unavailableFields = ['registryEvents', 'trainingPlanId', 'startedAtUtc', 'finishedAtUtc', 'samples', 'metrics', 'checkpoints', 'resolution']
    base.provenance = { ...base.provenance, sourceIdentity: base.sourceIdentity, sourceRevision: null,
      writerIdentity: 'ai_console_training_history_independent_reader_v1', trustStatus: 'verified_independent_parent_binding',
      evidenceReferences: [HISTORY_INDEX_PATH, sources[0].logicalPath] }
    const record = { runId, recordId: runId, identityStatus: 'verified_independent_source', taskId: null,
      runKind: 'independent_materialization', terminalStatus: terminal.status, sourceRevision: null,
      startedAtUtc: null, finishedAtUtc: null, recordedAtUtc: terminal.recordedAtUtc ?? null,
      registeredAtUtc: null, terminalBinding: { ...binding, runId, status: terminal.status },
      artifacts: [artifact(runId, 'terminal', binding)], samples: [], metrics: [], checkpoints: [], optimizerSteps: null,
      resolution: null, qualification: { formalQualificationAllowed: null, worldEntryAllowed: null },
      events: [], eventCoverage: { scope: 'verified_registry_events_only', complete: false,
        gap: history.coverageGap ?? { reasonCode: 'history_run_not_in_verified_registry_prefix' } } }
    const detail = await augmentIndexedEvidence(root, runId, record, terminal, { ...base, schemaVersion: 'ai_console_training_run_detail_v1', record })
    detail.record.detailCoverage = { ...detail.record.detailCoverage, registryAssociation: 'not_in_verified_prefix' }
    return detail
  }
  // Revalidate parents for each detail/artifact request, regardless of list cache.
  const terminal = (await json(root, registration.terminalBinding)).value
  requireFact((terminal.runId ?? terminal.experimentIdentity) === runId && terminal.status === registration.terminalStatus, 'history_terminal_identity_conflict')
  const base = envelope(history)
  const artifacts = [artifact(runId, 'terminal', registration.terminalBinding)]
  const record = { ...registration, artifacts, samples: [], metrics: [], checkpoints: [], optimizerSteps: terminal.optimizerSteps ?? null, resolution: null, qualification: { formalQualificationAllowed: terminal.formalQualificationAllowed ?? null, checkpointSelected: terminal.checkpointSelected ?? null, worldEntryAllowed: terminal.worldEntryAllowed ?? null } }
  record.events = [...(history.runEvents.get(runId) ?? [])].sort((a, b) => a.eventSequence - b.eventSequence)
  record.eventCoverage = { scope: 'verified_registry_events_only', complete: history.coverageGap === null, gap: history.coverageGap }
  for (const binding of history.eventArtifacts.get(runId) ?? []) artifacts.push(artifact(runId, binding.role, binding))
  base.unavailableFields = [...registration.unavailableFields, 'resolution']
  const endpointVersions = { 'ai-painter-endpoint-ab-terminal-v1': ['ai-painter-endpoint-ab-result-v1', 'ai-painter-endpoint-ab-request-v1'], 'ai-painter-endpoint-ab-terminal-v2': ['ai-painter-endpoint-ab-result-v2', 'ai-painter-endpoint-ab-request-v2'], 'ai-painter-endpoint-ab-terminal-v3': ['ai-painter-endpoint-ab-result-v3', 'ai-painter-endpoint-ab-request-v3'] }
  const endpointSchemas = endpointVersions[terminal.schemaVersion]
  if (!endpointSchemas) {
    const detail = await adaptLegacyTrainingDetail({ runId, terminal, record, base, capsuleBinding: history.runCapsules.get(runId), taskTerminalBinding: history.runTaskTerminals.get(runId),
      previewReadOptions: { metadataOnly: previewArtifactId === null, artifactId: previewArtifactId },
      readJson: async (binding, maximumBytes = JSON_LIMIT) => (await json(root, binding, {maximumBytes})).value,
      readEvidenceJson: (binding, maximumBytes) => json(root, binding, { cacheParsed: true, maximumBytes }),
      readLargeResultProjection: (binding, request) => readBoundLargeExperimentProjection(root, binding, request),
      makeArtifact: (role, binding, metadata) => artifact(runId, role, binding, metadata),
      checkpointMetadata: async item => { const meta = await stat(await safePath(root, item.logicalPath)); requireFact(meta.isFile(), 'history_checkpoint_not_file'); return { ...item, byteLength: meta.size } },
      requireFact,
    })
    return detail.reasonCode === 'history_terminal_schema_unsupported'
      || terminal.schemaVersion === 'ai-painter-mvp256-dry-v24-training-lifecycle-v1'
      ? augmentIndexedEvidence(root, runId, registration, terminal, detail) : detail
  }
  const resultBinding = terminal.workerResult ?? terminal.result
  if (!resultBinding) return { ...base, dataStatus: 'partial', reasonCode: 'history_result_schema_unsupported', unavailableFields: ['samples', 'metrics', 'checkpoints'], schemaVersion: 'ai_console_training_run_detail_v1', record }
  const result = (await json(root, resultBinding)).value
  requireFact(result.schemaVersion === endpointSchemas[0], 'history_result_schema_conflict')
  requireFact((result.runId ?? result.experimentIdentity) === runId, 'history_result_run_conflict')
  artifacts.push(artifact(runId, 'result', resultBinding))
  if (!result.request?.path) return { ...base, dataStatus: 'partial', reasonCode: 'history_request_schema_unsupported', unavailableFields: ['samples', 'metrics', 'checkpoints'], schemaVersion: 'ai_console_training_run_detail_v1', record }
  const request = (await json(root, result.request)).value
  requireFact(request.schemaVersion === endpointSchemas[1], 'history_request_schema_conflict')
  requireFact((request.identity ?? request.runId ?? request.experimentIdentity) === runId, 'history_request_run_conflict')
  artifacts.push(artifact(runId, 'request', result.request))
  if (!Array.isArray(request.selectedRows) || !Array.isArray(result.rows) || !Array.isArray(result.arms)) return { ...base, dataStatus: 'partial', reasonCode: 'history_rows_schema_unsupported', unavailableFields: ['samples', 'metrics', 'checkpoints'], schemaVersion: 'ai_console_training_run_detail_v1', record }
  requireFact(request.selectedRows.length <= 128 && result.rows.length <= 1024 && result.arms.length <= 32, 'history_record_limit', 413)
  record.resolution = request.training?.resolution ?? request.training?.imageSize ?? null
  for (const sample of request.selectedRows) {
    const original = artifact(runId, 'original', sample.image, { sampleId: sample.sampleId, split: sample.split })
    artifacts.push(original)
    let condition = null
    if (sample.conditionPack?.path) { condition = artifact(runId, 'condition', sample.conditionPack, { sampleId: sample.sampleId }); artifacts.push(condition) }
    record.samples.push({ sampleId: sample.sampleId, split: sample.split, original, condition, conditionLabel: sample.conditionLabel ?? null })
  }
  for (const row of result.rows) {
    requireFact(record.samples.some(sample => sample.sampleId === row.sampleId && sample.split === row.split), 'history_sample_binding_conflict')
    const image = artifact(runId, 'output', row.image, { sampleId: row.sampleId, split: row.split, arm: row.arm, seed: row.seed, samplingSteps: row.steps })
    artifacts.push(image)
    record.metrics.push({ sampleId: row.sampleId, split: row.split, arm: row.arm, seed: row.seed, samplingSteps: row.steps, measurements: row.measurements ?? null, baseline: row.baseline ?? null, image })
  }
  for (const arm of result.arms) {
    if (!arm.checkpoint) continue
    const cp = artifact(runId, 'checkpoint', arm.checkpoint, { arm: arm.arm, optimizerSteps: arm.optimizerSteps ?? null })
    const file = await safePath(root, cp.logicalPath)
    const meta = await stat(file)
    requireFact(meta.isFile(), 'history_checkpoint_not_file')
    cp.byteLength = meta.size // Metadata only. Never deserialize or hash weights on polling.
    artifacts.push(cp); record.checkpoints.push(cp)
    if (arm.stepEvidence) artifacts.push(artifact(runId, 'steps', arm.stepEvidence, { arm: arm.arm }))
  }
  record.optimizerSteps = result.optimizerSteps ?? record.optimizerSteps
  return { ...base, schemaVersion: 'ai_console_training_run_detail_v1', record }
}
/** @param {string} runId @param {{root?: string, section: string, cursor?: string|null, limit?: number}} options */
export async function readTrainingRunSection(runId, { root = historyRoot(), section, cursor = null, limit = 20 } = {}) {
  requireFact(['artifacts', 'metrics', 'events', 'logs'].includes(section), 'history_section_invalid', 400)
  requireFact(Number.isInteger(limit) && limit >= 1 && limit <= 50, 'history_limit_invalid', 400)
  const detail = await readHistoryDetail(runId, { root })
  const nativeLogs = section === 'logs' && detail.record.runKind === 'native_stage0_formal_training'
    ? await readNativeProgramLogs(root, detail.record.runId) : null
  const artifactOrder = { output: 0, image: 1, original: 2, checkpoint: 3 }
  const rows = section === 'artifacts' ? [...(detail.record.artifacts ?? [])].sort((a, b) =>
    detail.record.runKind === 'native_stage0_formal_training' ? 0 : (artifactOrder[a.role] ?? 4) - (artifactOrder[b.role] ?? 4))
    : section === 'metrics' ? detail.record.metrics ?? []
      : section === 'events' ? detail.record.events ?? [] : nativeLogs ?? detail.record.logs ?? []
  const sourceIdentity = hash(JSON.stringify([runId, section, detail.sourceRevision,
    detail.record.terminalBinding?.sha256 ?? detail.record.progressBinding?.sha256 ?? null, detail.record.detailCoverage?.indexRevision ?? null,
    (section === 'artifacts' ? rows : detail.record.artifacts)?.map(item => item.artifactId) ?? [], rows.length,
    ...(nativeLogs ? [nativeLogs] : [])]))
  let offset = 0
  if (cursor !== null) {
    let decoded
    try {
      requireFact(typeof cursor === 'string' && /^[A-Za-z0-9_-]{1,512}$/u.test(cursor), 'history_cursor_invalid', 400)
      decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'))
    } catch { throw new HistoryError('history_cursor_invalid', 400) }
    requireFact(decoded.runId === runId && decoded.section === section && Number.isInteger(decoded.offset)
      && decoded.offset >= 0 && SHA.test(decoded.sourceIdentity), 'history_cursor_invalid', 400)
    requireFact(decoded.sourceIdentity === sourceIdentity, 'history_cursor_revision_conflict')
    requireFact(decoded.offset <= rows.length, 'history_cursor_invalid', 400)
    offset = decoded.offset
  }
  const logsMissing = section === 'logs' && nativeLogs == null && detail.record.logs == null
  const unavailable = logsMissing || (section === 'metrics' && detail.unavailableFields?.includes('metrics') && rows.length === 0)
  const nextOffset = offset + limit
  const page = rows.slice(offset, nextOffset)
  const items = nativeLogs ? await Promise.all(page.map(binding => verifyNativeProgramLog(root, binding))) : page
  return { schemaVersion: 'ai_console_training_run_detail_v1', dataStatus: unavailable || detail.dataStatus !== 'connected' ? 'partial' : 'connected',
    reasonCode: logsMissing ? 'history_logs_not_indexed' : unavailable ? detail.reasonCode ?? 'history_section_not_recorded' : detail.reasonCode,
    sourceRevision: detail.sourceRevision, indexRevision: detail.record.detailCoverage?.indexRevision ?? null,
    observedAtUtc: detail.observedAtUtc, record: { runId, terminalStatus: detail.record.terminalStatus },
    section, items, knownItemCount: rows.length,
    total: unavailable || detail.dataStatus !== 'connected' ? null : rows.length,
    nextCursor: nextOffset < rows.length ? Buffer.from(JSON.stringify({ runId, section, offset: nextOffset, sourceIdentity })).toString('base64url') : null,
    coverage: { scope: 'verified_record_section_only', complete: !unavailable && detail.dataStatus === 'connected',
      parentReasonCode: detail.reasonCode, unavailableFields: detail.unavailableFields ?? [] } }
}
export async function readTrainingArtifact(runId, artifactId, options = {}) {
  requireFact(typeof artifactId === 'string' && SHA.test(artifactId), 'history_artifact_id_invalid', 400)
  if(isResearchRun(runId)){
    let result
    try{result=researchArtifact(options.root??historyRoot(),runId,artifactId)}
    catch{throw new HistoryError('research_artifact_conflict')}
    if(!result)throw new HistoryError('research_artifact_not_found',404)
    return result.bytes ? {bytes:result.bytes,contentType:'image/png'} : {json:result.json}
  }
  // Preview metadata is pageable; before returning a preview's actual bytes,
  // recheck its own complete provenance and source/image bytes within the same
  // original per-request bounds, rather than eagerly opening every epoch.
  const detail = await readHistoryDetail(runId, { ...options, previewArtifactId: artifactId })
  const item = detail.record.artifacts.find(value => value.artifactId === artifactId)
  requireFact(item, 'history_artifact_not_found', 404)
  if (item.role === 'checkpoint') return { json: item }
  const root = options.root ?? historyRoot()
  if (item.evidenceKind==='native_stage0_fixed_observation') {
    const {readDevelopmentReview}=await import('../local-backup/native-stage0-development-review.mjs')
    try {
      const role=item.role==='original'?'source':'prediction'
      const image=readDevelopmentReview({epoch:item.epoch,batch:item.batch,token:item.observationToken,
        role,index:item.observationIndex},{root}).bytes
      if (!Buffer.isBuffer(image) || image.length < 24) throw new HistoryError('history_native_observation_image_conflict')
      requireFact(hash(image)===item.sha256 && image.readUInt32BE(16)===item.resolution[0]
        && image.readUInt32BE(20)===item.resolution[1],'history_native_observation_image_conflict')
      return {bytes:image,contentType:'image/png'}
    } catch (error) {
      if(error.code==='ENOENT')throw new HistoryError('history_native_observation_image_missing',404)
      throw new HistoryError('history_native_observation_image_conflict')
    }
  }
  const isImage = ['output', 'original', 'image'].includes(item.role)
  const read = await bytes(root, item.logicalPath, isImage ? IMAGE_LIMIT
    : item.evidenceKind === 'workerExecutionTiming' ? 32768 : JSON_LIMIT, item.sha256)
  if (isImage) {
    const png = read.value.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    const jpeg = read.value[0] === 255 && read.value[1] === 216 && read.value[2] === 255
    requireFact(png || jpeg, 'history_image_signature_invalid')
    if(item.role==='output'&&detail.record.detailCoverage?.adapter==='training_observation_v1'
      ||detail.record.detailCoverage?.adapter==='readonly_post_review_v1'&&item.resolution!==undefined) {
      requireFact(png&&read.value.length>=24&&Array.isArray(item.resolution)
        &&read.value.readUInt32BE(16)===item.resolution[0]&&read.value.readUInt32BE(20)===item.resolution[1], 'training_observation_image_dimensions_conflict')
    }
    return { bytes: read.value, contentType: png ? 'image/png' : 'image/jpeg' }
  }
  if (item.evidenceKind === 'workerExecutionTiming') {
    const timing = JSON.parse(read.value.toString('utf8'))
    const preview = Object.fromEntries(['schemaVersion', 'capabilityVersion', 'runId', 'packageId', 'executionPackage',
      'scope', 'startedAtUtc', 'endedAtUtc', 'elapsedSeconds', 'status', 'stopReason'].map(key => [key, timing[key]]))
    preview.executionPackage = { path: timing.executionPackage.path, sha256: timing.executionPackage.sha256 }
    return { json: { ...item, verificationStatus: 'bytes_verified', byteLength: read.value.length,
      previewStatus: 'controlled_worker_timing_fields_only', truncated: false, text: JSON.stringify(preview, null, 2) } }
  }
  if(detail.record.detailCoverage?.adapter==='training_observation_v1') {
    const value=item.role==='condition'?{}:JSON.parse(read.value.toString('utf8'))
    const preview=Buffer.from(JSON.stringify(publicObservationArtifact(item.role,value),null,2))
    return {json:{...item,verificationStatus:'bytes_verified',byteLength:read.value.length,
      previewStatus:'controlled_training_observation_fields_only',truncated:preview.length>65536,
      text:preview.subarray(0,65536).toString('utf8')}}
  }
  if(detail.record.detailCoverage?.adapter==='readonly_post_review_v1') {
    const value=item.role==='condition'?{}:JSON.parse(read.value.toString('utf8'))
    const preview=Buffer.from(JSON.stringify(publicReadonlyReviewArtifact(value),null,2))
    return {json:{...item,verificationStatus:'bytes_verified',byteLength:read.value.length,
      previewStatus:'controlled_readonly_review_fields_only',truncated:false,text:preview.toString('utf8')}}
  }
  if (item.evidenceKind === 'dry_recovery_candidate_manifest') {
    const manifest = JSON.parse(read.value.toString('utf8'))
    const select = (value, fields) => Object.fromEntries(fields.map(key => [key, value?.[key]]))
    const bound = value => value == null ? null : select(value, ['path', 'sha256'])
    const preview = select(manifest, ['schemaVersion', 'status', 'runId', 'packageId', 'capabilityVersion', 'inputPath',
      'selectedEpoch', 'recordedAtUtc'])
    for (const field of ['trainingTerminal', 'workerTerminal', 'executionPackage', 'selectedCheckpoint']) preview[field] = bound(manifest[field])
    preview.subject = { ...select(manifest.subject, ['sampleId', 'split']),
      referenceRgb: bound(manifest.subject.referenceRgb), conditionPack: bound(manifest.subject.conditionPack) }
    preview.candidate = { ...select(manifest.candidate, ['sampleId', 'split', 'resolution', 'sourceCheckpointSha256']), rgb: bound(manifest.candidate.rgb) }
    const text = Buffer.from(JSON.stringify(preview, null, 2))
    return { json: { ...item, verificationStatus: 'bytes_verified', byteLength: read.value.length,
      previewStatus: 'controlled_candidate_fields_only', truncated: text.length > 65536, text: text.subarray(0, 65536).toString('utf8') } }
  }
  if (detail.record.detailCoverage?.adapter === 'training_system_interruption_v1'
    && item.evidenceKind === 'systemInterruptionReport') {
    // The report contains raw host process command lines. Preview only the
    // supported evidence fields, after the normal fresh source SHA check.
    const report = JSON.parse(read.value.toString('utf8'))
    const fields = ['schemaVersion', 'recordedAtUtc', 'runId', 'packageId', 'capabilityVersion', 'profileSha256',
      'modelRootCauseEstablished', 'historicalCleanupCertified', 'oldExecutionMayReplay', 'trainingQualificationGranted']
    const preview = Object.fromEntries(fields.map(key => [key, report[key]]))
    preview.originalRegistry = Object.fromEntries(['path', 'sha256', 'revision'].map(key => [key, report.originalRegistry[key]]))
    preview.lastDurableProgress = Object.fromEntries(['schemaVersion', 'runId', 'packageId', 'capabilityVersion',
      'executionState', 'status', 'actualEpoch', 'completedEpochs', 'optimizerStepsGenerator', 'optimizerStepsDiscriminator',
      'updatedAtUtc', 'selectedCheckpoint'].map(key => [key, report.lastDurableProgress[key]]))
    const text = Buffer.from(JSON.stringify(preview, null, 2))
    return { json: { ...item, verificationStatus: 'bytes_verified', byteLength: read.value.length,
      previewStatus: 'controlled_report_fields_only', truncated: text.length > 65536, text: text.subarray(0, 65536).toString('utf8') } }
  }
  return { json: { ...item, verificationStatus: 'bytes_verified', byteLength: read.value.length, truncated: read.value.length > 65536, text: read.value.subarray(0, 65536).toString('utf8') } }
}
