// V23's independent, read-only-to-training discovery source. This module never
// writes producer evidence. A separate bounded worker calls scanHistoryEvidence;
// request handlers only call readHistoryEvidenceIndex.
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync } from 'node:fs'
import { readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { nativeHistorySources, nativeReviewBatches, nativeReviewRuns, readNativeScanBatches } from '../local-backup/native-stage0-history.mjs'
import { bytes, requireFact } from './training-history-safe-bytes.mjs'
import { DRY_RECOVERY_CANDIDATE_SCHEMA, readDryRecoveryCandidate } from './training-history-detail-adapters.mjs'

export const HISTORY_INDEX_PATH = '.runtime/ai-console/training/history-index-v1.sqlite'
const SHA = /^[a-f0-9]{64}$/u
const RUN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,191}$/u
const SCAN_ROOTS = ['.runtime/ai-painter', 'cold/runs']
const within = (parent, child) => { const relative = path.relative(parent, child); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)) }

function openIndex(root, readOnly) {
  const file = path.join(root, HISTORY_INDEX_PATH)
  if (readOnly && !existsSync(file)) return null
  if (!readOnly) mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file, { readOnly })
  try {
    db.exec(readOnly ? 'PRAGMA query_only=ON; PRAGMA busy_timeout=5000' : `PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS meta(id INTEGER PRIMARY KEY CHECK(id=1), schema TEXT NOT NULL, revision INTEGER NOT NULL, scanned_at TEXT, lease_until INTEGER NOT NULL DEFAULT 0, complete INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS queue(logical_path TEXT PRIMARY KEY, cursor TEXT NOT NULL DEFAULT '', priority INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS directories(logical_path TEXT PRIMARY KEY, last_scanned INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sources(logical_path TEXT PRIMARY KEY, content_sha TEXT NOT NULL, run_id TEXT NOT NULL, kind TEXT NOT NULL, terminal_path TEXT, terminal_sha TEXT, parent_path TEXT, parent_sha TEXT, status TEXT NOT NULL, reason_code TEXT, discovered_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS sources_run ON sources(run_id,kind);
    INSERT OR IGNORE INTO meta(id,schema,revision,lease_until,complete) VALUES(1,'ai_console_training_history_index_v1',0,0,0);`)
    if (!readOnly && !db.prepare('PRAGMA table_info(queue)').all().some(column => column.name === 'priority')) db.exec('ALTER TABLE queue ADD COLUMN priority INTEGER NOT NULL DEFAULT 0')
    return db
  } catch (error) {
    try { db.close() } catch (closeError) {
      throw new AggregateError([error, closeError], 'training_history_evidence_index_initialization_and_close_failed', { cause: error })
    }
    throw error
  }
}

function validBinding(value) { return value && typeof value.path === 'string' && SHA.test(value.sha256) }
// Reuse the workbench's pinned policy bindings. Do not infer identity from a folder name.
export const nativeHistoryRunId = nativeReviewRuns.v9.runId
function nativeCatalog(registry, batches = Object.keys(registry)) {
  const runs = new Map(), events = new Map()
  for (const batch of batches) {
    const policy = registry[batch], runId = policy.runId
    requireFact(!runs.has(runId), 'history_native_duplicate_run')
    const root = nativeHistorySources.directory + '/' + runId
    runs.set(runId, { ...policy, batch, root })
    events.set(root + '/events/terminal.json', { runId, kind: 'native_stage0_terminal' })
    if (!policy.terminalEventSha256) events.set(root + '/events/committed-01.json',
      { runId, kind: 'native_stage0_progress' })
  }
  return {runs, events}
}
const installed = nativeCatalog(nativeReviewRuns,nativeReviewBatches)
export const nativeHistoryRunIds = Object.freeze([...installed.runs.keys()])
export function currentNativeHistoryIds() {
  return [...nativeCatalog(readNativeScanBatches()).runs.keys()]
}

// Only follow exact event bindings for an already indexed producer. A start,
// heartbeat or partly written next segment can never count as a committed update.
async function latestNativeEvent(root, run) {
  const logical = nativeHistorySources.ledger
  let ledger
  try { ledger = JSON.parse((await bytes(root, logical, 2 * 1024 * 1024)).value) }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
  requireFact(ledger.schemaVersion === 'ai-painter-training-process-ledger-v1' &&
    Array.isArray(ledger.events) && ledger.events.length <= 120, 'history_native_ledger_conflict')
  const candidates = new Map()
  for (const row of ledger.events) {
    if (row.runId !== run.runId || row.kind !== 'native_stage0_formal_training') continue
    const key = /^native_stage0_formal_(terminal|committed-[0-9]{2})$/.exec(row.action)?.[1]
    if (!key) continue
    const path = run.root + '/events/' + key + '.json'
    requireFact(row.id === run.runId + '-' + key && row.evidencePath === path &&
      SHA.test(row.evidenceSha256) && !candidates.has(key), 'history_native_ledger_conflict')
    candidates.set(key, { path, sha256: row.evidenceSha256, timestamp: row.timestamp, key, logical })
  }
  return candidates.get([...candidates.keys()].sort().at(-1)) ?? null
}

export async function readNativeHistoryRecord(root, source, followLedger = true) {
  const catalog = installed.runs.has(source.runId) ? installed : nativeCatalog(readNativeScanBatches())
  return readNativeRecord(root,source,followLedger,catalog)
}

async function readNativeRecord(root,source,followLedger,catalog) {
  const nativePolicy = catalog.runs.get(source.runId)
  const expected = catalog.events.get(source.logicalPath)
  requireFact(nativePolicy && expected && expected.runId === source.runId && expected.kind === source.kind
    && SHA.test(source.sha256) && (!nativePolicy.terminalEventSha256 || source.sha256 === nativePolicy.terminalEventSha256),
    'history_native_source_conflict')
  const nativeRoot = nativePolicy.root
  async function bound(ref, expectedPath, max) {
    requireFact(validBinding(ref) && ref.path === expectedPath, 'history_native_binding_conflict')
    const data = await bytes(root, expectedPath, max, ref.sha256)
    requireFact(ref.bytes === undefined || ref.bytes === data.value.length, 'history_native_binding_conflict')
    return JSON.parse(data.value)
  }
  const anchor = await bound({path:source.logicalPath,sha256:source.sha256},source.logicalPath,16384)
  const progress = source.kind === 'native_stage0_progress'
  requireFact(anchor.runId === source.runId && anchor.phase === 'train' &&
    anchor.eventId === (progress ? 'committed-01' : 'terminal'), 'history_native_source_conflict')
  const latest = progress && followLedger ? await latestNativeEvent(root,nativePolicy) : null
  const event = latest ? await bound(latest,latest.path,16384) : anchor
  requireFact(event.runId === source.runId && event.phase === 'train' && Number.isFinite(Date.parse(event.atUtc))
    && (!latest || (latest.key === event.eventId && latest.timestamp === event.atUtc
      && Date.parse(event.atUtc) >= Date.parse(anchor.atUtc))), 'history_native_source_conflict')
  const terminal = event.eventId === 'terminal' ? await bound(event.source,nativeRoot + '/terminal.json',16384) : null
  if (source.terminalBinding) requireFact(source.terminalBinding.path === event.source?.path
    && source.terminalBinding.sha256 === event.source?.sha256, 'history_native_terminal_conflict')
  if (terminal) requireFact(terminal.runId === event.runId && terminal.phase === event.phase && terminal.status === event.status
    && ['failed_closed','training_completed_fixed_review_failed','training_completed_fixed_review_passed'].includes(terminal.status)
    && Date.parse(terminal.atUtc) <= Date.parse(event.atUtc), 'history_native_terminal_conflict')
  const spec = await bound({path:nativePolicy.policy,sha256:nativePolicy.policyHash},nativePolicy.policy,128*1024)
  requireFact(spec.runId === event.runId && spec.service.realRunRoot === nativeRoot, 'history_native_policy_conflict')
  const segment = terminal ? terminal.sealedSegments : event.segment
  // A real failure can precede the first seal. Bind it to the accepted
  // opening instead of inventing a checkpoint or inferring in-memory updates.
  if (terminal?.status === 'failed_closed' && segment === 0) {
    const acceptedPath = nativeRoot + '/events/accepted.json'
    const accepted = JSON.parse((await bytes(root,acceptedPath,16384)).value)
    const opening = await bound(accepted.opening,nativeRoot+'/opening.json',16384)
    const started = Date.parse(opening.startedAtUtc)
    requireFact(terminal.sealedPairs === 0 && terminal.lastSealed === null && terminal.mostRecentSealedCheckpoint === null
      && terminal.worldEntryAllowed === false && terminal.stageAdvanceAllowed === false
      && (terminal.reservedSegments === 0 || terminal.reservedSegments === 1)
      && terminal.unconfirmedSegment === (terminal.reservedSegments === 1 ? 1 : null)
      && typeof terminal.reason === 'string' && terminal.reason.length > 0 && terminal.reason.length <= 4096
      && accepted.eventId === 'accepted' && [opening,accepted].every(item=>item.runId === event.runId
        && item.phase === 'train' && item.policy?.path === nativePolicy.policy && item.policy.sha256 === nativePolicy.policyHash)
      && started <= Date.parse(accepted.atUtc) && Date.parse(accepted.atUtc) <= Date.parse(terminal.atUtc)
      && started + spec.budget.maxRunSeconds * 1000 === Date.parse(opening.runDeadlineUtc),'history_native_start_conflict')
    return {runId:event.runId,recordId:event.runId,taskId:null,identityStatus:'verified_independent_source',
      runKind:'native_stage0_formal_training',terminalStatus:terminal.status,sourceRevision:null,
      startedAtUtc:opening.startedAtUtc,finishedAtUtc:terminal.atUtc,recordedAtUtc:event.atUtc,registeredAtUtc:null,
      terminalBinding:{path:event.source.path,sha256:event.source.sha256,runId:event.runId,status:terminal.status},
      batch:nativePolicy.batch,evidenceReferences:[source.logicalPath,event.source.path,nativePolicy.policy,acceptedPath,accepted.opening.path],
      completedEpochs:0,targetEpochs:spec.budget.epochs,stage:spec.stage,resolution:{width:spec.geometry[0],height:spec.geometry[1]},
      sealedSegments:0,sealedPairs:0,optimizerSteps:null,unconfirmedSegment:terminal.unconfirmedSegment,
      failureSummary:{message:terminal.reason},unavailableFields:['registryEvents','samples','metrics','checkpoints','optimizerSteps']}
  }
  const segmentNumber = String(segment).padStart(2,'0')
  requireFact(Number.isSafeInteger(segment) && segment > 0 && segment <= spec.budget.segments
    && (terminal || event.eventId === 'committed-' + segmentNumber), 'history_native_segment_conflict')
  const dir = nativeRoot + '/segments/' + segmentNumber
  const receipt = terminal ? terminal.lastSealed : event.receipt
  const seal = await bound(receipt,dir+'/seal.json',16384)
  if (progress && source.parentBinding) requireFact(source.parentBinding.path === anchor.receipt?.path
    && source.parentBinding.sha256 === anchor.receipt?.sha256, 'history_native_segment_conflict')
  if (terminal && terminal.status !== 'failed_closed') {
    const passed = terminal.status === 'training_completed_fixed_review_passed'
    requireFact(segment === spec.budget.segments && terminal.sealedPairs === spec.budget.maxG
      && terminal.sealedPairs === spec.budget.maxD && terminal.reason?.qualityPassed === passed
      && validBinding(terminal.reason.review) && terminal.reason.review.path === nativeRoot+'/review/epoch-'+spec.budget.epochs+'.json',
      'history_native_terminal_conflict')
  }
  const worker = await bound(seal.result,dir+'/result.json',1024*1024)
  requireFact(seal.schema === 'native-stage0-durable-segment-v1' && seal.mode === 'train'
    && seal.runId === event.runId && seal.segment === segment && seal.endPair === (terminal ? terminal.sealedPairs : event.endPair)
    && seal.endPair === segment * spec.budget.pairsPerSegment
    && worker.schema === 'native-stage0-formal-segment-result-v1' && worker.phase === 'train'
    && worker.runId === seal.runId && worker.segment === seal.segment && worker.policySha256 === nativePolicy.policyHash
    && worker.endPair === seal.endPair && worker.counts?.generator === worker.endPair
    && worker.counts?.discriminator === worker.endPair, 'history_native_segment_conflict')
  const evidenceReferences=[source.logicalPath,...(latest?[latest.logical,latest.path]:[]),
    ...(terminal?[event.source.path]:[]),receipt.path,seal.result.path,nativePolicy.policy]
  const unavailableFields=['registryEvents','samples','metrics','checkpoints']
  let startedAtUtc=null, completedEpochs=null
  const openingPath=nativeRoot+'/opening.json'
  try {
    const opening=JSON.parse((await bytes(root,openingPath,16384)).value)
    const ticket=await bound(seal.ticket,dir+'/ticket.json',16384)
    const start=Date.parse(opening.startedAtUtc)
    requireFact(opening.runId===event.runId && opening.phase==='train' && opening.policy?.path===nativePolicy.policy
      && opening.policy.sha256===nativePolicy.policyHash && ticket.runId===event.runId && ticket.phase==='train'
      && ticket.segment===seal.segment && ticket.policySha256===nativePolicy.policyHash
      && opening.runDeadlineUtc===ticket.runDeadlineUtc && start+spec.budget.maxRunSeconds*1000===Date.parse(ticket.runDeadlineUtc)
      && start<=Date.parse(ticket.issuedAtUtc) && Date.parse(ticket.issuedAtUtc)<=Date.parse(terminal?.atUtc??event.atUtc),'history_native_start_conflict')
    startedAtUtc=opening.startedAtUtc
    evidenceReferences.push(openingPath,seal.ticket.path)
  } catch { unavailableFields.push('startedAtUtc') }
  try {
    const operands=await bound(spec.sourceOperands,spec.sourceOperands.path,1024*1024)
    const train=await bound(spec.trainMembership,spec.trainMembership.path,64*1024)
    const size=spec.budget.trainPerEpoch, order=operands.historicalTrainOrder
    requireFact(operands.trainMembership.sha256===spec.trainMembership.sha256 && operands.manifest.sha256===spec.sourceRelease.sha256
      && train.split==='train' && order.length===size && new Set(order).size===size && train.sampleIds.length===size
      && order.every((id,i)=>id===train.sampleIds[i]) && worker.trainingRows.length===spec.budget.pairsPerSegment
      && worker.startPair+worker.trainingRows.length===worker.endPair,'history_native_training_order_conflict')
    for(const [i,row] of worker.trainingRows.entries()){
      const pair=worker.startPair+i, pos=row.position
      requireFact(Number.isInteger(pos.trainIndex) && pos.trainIndex>=0 && pos.trainIndex<size
        && pos.sampleId===order[pos.trainIndex] && pos.epoch===1+Math.floor(pair/size)
        && pos.zeroBasedEpochPosition===pair%size,'history_native_epoch_conflict')
    }
    const last=worker.trainingRows.at(-1).position
    completedEpochs=last.zeroBasedEpochPosition===size-1 ? last.epoch : last.epoch-1
    evidenceReferences.push(spec.sourceOperands.path,spec.trainMembership.path)
  } catch { unavailableFields.push('completedEpochs') }
  return {runId:event.runId,recordId:event.runId,taskId:null,identityStatus:'verified_independent_source',
    runKind:'native_stage0_formal_training',terminalStatus:terminal?.status??'sealed_progress_only',sourceRevision:null,
    startedAtUtc,finishedAtUtc:terminal?.atUtc??null,recordedAtUtc:event.atUtc,registeredAtUtc:null,
    terminalBinding:terminal?{path:event.source.path,sha256:event.source.sha256,runId:event.runId,status:terminal.status}:null,
    ...(!terminal?{progressBinding:receipt}:{}),batch:nativePolicy.batch,
    ...(terminal?.reason?.review?{reviewBinding:terminal.reason.review}:{}),
    evidenceReferences,completedEpochs,targetEpochs:spec.budget.epochs,
    stage:spec.stage,resolution:{width:spec.geometry[0],height:spec.geometry[1]},
    sealedSegments:seal.segment,sealedPairs:seal.endPair,optimizerSteps:worker.counts,
    unconfirmedSegment:terminal?.unconfirmedSegment??null,
    ...(terminal?.status==='failed_closed'?{failureSummary:{message:terminal.reason}}:{}),
    unavailableFields}
}

function candidateKind(value) {
  if (!value || !RUN.test(value.runId ?? '')) return null
  if (validBinding(value.trainingTerminal)) return 'materialization'
  if (validBinding(value.materialization)) return 'review'
  return null
}

async function validateSource(root, logical, sourceBytes, digest, catalog) {
  const native = catalog.events.get(logical)
  if (native) {
    const {kind,runId} = native
    try {
      const record = await readNativeRecord(root,{logicalPath:logical,sha256:digest,kind,runId},false,catalog)
      const ref = record.terminalBinding ?? record.progressBinding
      return {logical,contentSha:digest,kind,runId,terminalPath:record.terminalBinding?.path??null,
        terminalSha:record.terminalBinding?.sha256??null,parentPath:ref.path,parentSha:ref.sha256,status:'verified',reasonCode:null}
    } catch (error) {
      return {logical,contentSha:digest,kind,runId,terminalPath:null,terminalSha:null,parentPath:logical,
        parentSha:digest,status:'partial',reasonCode:error.code==='ENOENT'?'history_source_parent_missing':'history_native_source_conflict'}
    }
  }
  let value
  try { value = JSON.parse(sourceBytes.toString('utf8')) } catch { return null }
  const kind = candidateKind(value)
  if (!kind) return null
  const parent = kind === 'materialization' ? value.trainingTerminal : value.materialization
  const result = { logical, contentSha: digest, runId: value.runId, kind,
    terminalPath: kind === 'materialization' ? parent.path : null,
    terminalSha: kind === 'materialization' ? parent.sha256 : null,
    parentPath: parent.path, parentSha: parent.sha256, status: 'verified', reasonCode: null }
  if (value.schemaVersion === DRY_RECOVERY_CANDIDATE_SCHEMA) {
    try {
      await readDryRecoveryCandidate({ runId: value.runId, manifest: value, manifestBinding: { path: logical, sha256: digest },
        terminalBinding: parent, readJson: async binding => JSON.parse((await bytes(root, binding.path, 2 * 1024 * 1024, binding.sha256)).value.toString('utf8')),
        requireFact: (condition, code) => { if (!condition) throw new Error(code) } })
    } catch (error) { result.status = 'partial'; result.reasonCode = error.code === 'ENOENT' ? 'history_source_parent_missing' : error.message }
    return result
  }
  if (kind === 'materialization' && (!value.schemaVersion || !validBinding(value.workerTerminal)
      || !validBinding(value.checkpoint) || !validBinding(value.candidate?.referenceRgb)
      || !validBinding(value.candidate?.candidateRgb) || typeof value.candidate?.sampleId !== 'string'
      || value.candidate?.split !== 'validation' || !value.artifacts || Array.isArray(value.artifacts))
    || kind === 'review' && (!value.schemaVersion || !Array.isArray(value.issueCodes)
      || !validBinding(value.candidateRgb))) {
    result.status = 'partial'; result.reasonCode = 'history_source_schema_unsupported'
  }
  try {
    const verified = await bytes(root, parent.path, 8 * 1024 * 1024, parent.sha256)
    const ancestor = JSON.parse(verified.value.toString('utf8'))
    if (ancestor.runId !== value.runId) throw new Error('history_source_parent_run_conflict')
    if (kind === 'review' && !validBinding(ancestor.trainingTerminal)) throw new Error('history_review_materialization_unsupported')
  } catch (error) { result.status = 'partial'; result.reasonCode = error instanceof Error ? error.message : 'history_source_parent_unavailable' }
  return result
}

export async function scanHistoryEvidence({ root = process.cwd(), maxEntries = 2000, maxMs = 5000, now = Date.now } = {}) {
  if (!Number.isInteger(maxEntries) || maxEntries < 1 || maxEntries > 2000 || !Number.isInteger(maxMs) || maxMs < 1 || maxMs > 5000) throw new Error('history_index_budget_invalid')
  const db = openIndex(root, false)
  const errors = []
  let leaseUntil = null
  try {
    const began = now()
    db.exec('BEGIN IMMEDIATE')
    const meta = db.prepare('SELECT * FROM meta WHERE id=1').get()
    if (meta.lease_until > began) { db.exec('COMMIT'); return { status: 'busy', indexRevision: meta.revision } }
    db.prepare('UPDATE meta SET lease_until=? WHERE id=1').run(began + 15_000)
    for (const entry of SCAN_ROOTS) {
      if (existsSync(path.join(root, entry))) db.prepare(`INSERT INTO queue(logical_path,cursor,priority) VALUES(?,?,?)
        ON CONFLICT(logical_path) DO UPDATE SET priority=excluded.priority`).run(entry, '', Number.MAX_SAFE_INTEGER)
    }
    let migrationExamined = 0
    for (const pending of db.prepare('SELECT logical_path FROM queue WHERE priority=0 AND logical_path NOT IN (?,?) LIMIT 2000').all(...SCAN_ROOTS)) {
      if (migrationExamined >= maxEntries || now() - began >= maxMs) break
      migrationExamined++
      let priority
      try { priority = Math.trunc((await stat(path.join(root, pending.logical_path))).mtimeMs) }
      catch { continue /* An inaccessible queued directory is removed by the scanner. */ }
      db.prepare('UPDATE queue SET priority=? WHERE logical_path=?').run(priority, pending.logical_path)
    }
    db.exec('COMMIT')
    leaseUntil = began + 15_000
    // Publish source rows, discovery cursors and revision as one bounded batch.
    // WAL readers keep seeing the previous committed snapshot until COMMIT.
    db.exec('BEGIN IMMEDIATE')
    let examined = migrationExamined, changed = 0
    const catalog = nativeCatalog(readNativeScanBatches())
    async function scanFile(logical) {
      let source
      try {
        const data = await bytes(root, logical, 8 * 1024 * 1024)
        source = await validateSource(root, logical, data.value, data.sha256, catalog)
      } catch { /* A changed, over-limit or inaccessible source remains untrusted. */ }
      if (source) {
        const old = db.prepare('SELECT content_sha,status,reason_code FROM sources WHERE logical_path=?').get(logical)
        if (old && old.content_sha === source.contentSha && old.status === source.status && old.reason_code === source.reasonCode) return
        db.prepare(`INSERT INTO sources VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(logical_path) DO UPDATE SET
          content_sha=excluded.content_sha,run_id=excluded.run_id,kind=excluded.kind,terminal_path=excluded.terminal_path,terminal_sha=excluded.terminal_sha,
          parent_path=excluded.parent_path,parent_sha=excluded.parent_sha,status=excluded.status,reason_code=excluded.reason_code,discovered_at=excluded.discovered_at`)
          .run(logical, source.contentSha, source.runId, source.kind, source.terminalPath, source.terminalSha,
            source.parentPath, source.parentSha, source.status, source.reasonCode, new Date(now()).toISOString())
        changed++
      }
    }
    // Registered events get priority over the directory backlog, within the same
    // budget and transaction. Revalidation on GET still checks the original bytes.
    if (existsSync(path.join(root, nativeHistorySources.directory))) {
      const indexed = db.prepare('SELECT status FROM sources WHERE logical_path=?')
      for (const run of catalog.runs.values()) {
        if (examined >= maxEntries || now() - began >= maxMs) break
        const terminal = run.root + '/events/terminal.json'
        const logical = existsSync(path.join(root, terminal)) ? terminal : run.root + '/events/committed-01.json'
        if (!catalog.events.has(logical) || indexed.get(logical)?.status === 'verified' || !existsSync(path.join(root,logical))) continue
        examined++
        await scanFile(logical)
      }
    }
    while (examined < maxEntries && now() - began < maxMs) {
      const job = db.prepare('SELECT * FROM queue ORDER BY priority DESC,logical_path LIMIT 1').get()
      if (!job) break
      let directory
      try { directory = await realpath(path.join(root, job.logical_path)) } catch {
        db.prepare('DELETE FROM queue WHERE logical_path=?').run(job.logical_path); continue
      }
      // The registered runtime junction is accepted only through safePath;
      // entries and descendants cannot escape its physical directory.
      let rootPhysical
      try { rootPhysical = await realpath(path.join(root, job.logical_path.split('/').slice(0, 2).join('/'))) } catch {
        db.prepare('DELETE FROM queue WHERE logical_path=?').run(job.logical_path); continue
      }
      if (!within(rootPhysical, directory)) { db.prepare('DELETE FROM queue WHERE logical_path=?').run(job.logical_path); continue }
      let entries
      try { entries = (await readdir(directory, { withFileTypes: true })).filter(entry => !entry.isSymbolicLink()).sort((a, b) => a.name.localeCompare(b.name)) }
      catch { db.prepare('DELETE FROM queue WHERE logical_path=?').run(job.logical_path); continue }
      const remaining = maxEntries - examined, selected = entries.filter(entry => entry.name > job.cursor).slice(0, remaining)
      let last = null
      for (const entry of selected) {
        examined++
        last = entry.name
        const logical = `${job.logical_path}/${entry.name}`
        if (entry.isDirectory()) {
          const priority = Math.trunc((await stat(path.join(directory, entry.name))).mtimeMs)
          db.prepare('INSERT OR IGNORE INTO queue(logical_path,cursor,priority) VALUES(?,?,?)').run(logical, '', priority)
          db.prepare('INSERT OR IGNORE INTO directories(logical_path) VALUES(?)').run(logical)
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
          await scanFile(logical)
        }
        if (now() - began >= maxMs) break
      }
      if (!last || entries.every(entry => entry.name <= last)) {
        db.prepare('DELETE FROM queue WHERE logical_path=?').run(job.logical_path)
        db.prepare('INSERT INTO directories(logical_path,last_scanned) VALUES(?,?) ON CONFLICT(logical_path) DO UPDATE SET last_scanned=excluded.last_scanned').run(job.logical_path, now())
      } else db.prepare('UPDATE queue SET cursor=? WHERE logical_path=?').run(last, job.logical_path)
    }
    const complete = db.prepare('SELECT COUNT(*) AS n FROM queue').get().n === 0
    const completed = db.prepare('UPDATE meta SET revision=revision+?,scanned_at=?,lease_until=0,complete=? WHERE id=1 AND lease_until=?')
      .run(changed ? 1 : 0, new Date(now()).toISOString(), complete ? 1 : 0, leaseUntil)
    if (completed.changes !== 1) throw new Error('history_index_lease_lost')
    db.exec('COMMIT')
    leaseUntil = null
    return { status: 'scanned', examined, changed, complete, elapsedMs: now() - began }
  } catch (error) {
    errors.push(error)
    try { if (db.isTransaction) db.exec('ROLLBACK') } catch (rollbackError) { errors.push(rollbackError) }
    if (leaseUntil !== null) {
      try { db.prepare('UPDATE meta SET lease_until=0 WHERE id=1 AND lease_until=?').run(leaseUntil) }
      catch (leaseError) { errors.push(leaseError) }
    }
    throw error
  } finally {
    try { db.close() } catch (closeError) { errors.push(closeError) }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1) throw new AggregateError(errors, 'history_index_scan_and_cleanup_failed', { cause: errors[0] })
  }
}

export function readHistoryEvidenceIndex(root = process.cwd(), runId = null) {
  const db = openIndex(root, true)
  if (!db) return { dataStatus: 'not_connected', reasonCode: 'history_index_not_started', indexRevision: null, sources: [],
    coverage: { scope: 'registered_hot_and_cold_roots_only', roots: SCAN_ROOTS, complete: false, scannedAtUtc: null } }
  const errors = []
  try {
    // Keep metadata, source rows and coverage on the same committed WAL snapshot.
    // Closing this read-only connection ends the transaction without any writes.
    db.exec('BEGIN')
    const meta = db.prepare('SELECT * FROM meta WHERE id=1').get()
    if (!meta || meta.schema !== 'ai_console_training_history_index_v1') throw new Error('history_index_schema_conflict')
    const rows = runId ? db.prepare('SELECT * FROM sources WHERE run_id=? ORDER BY kind,logical_path LIMIT 129').all(runId)
      : db.prepare('SELECT * FROM sources ORDER BY discovered_at DESC LIMIT 2049').all()
    if (runId && rows.length > 128) throw new Error('history_index_run_source_limit')
    const listLimitReached = !runId && rows.length > 2048
    const partialSourceCount = db.prepare('SELECT COUNT(*) AS n FROM sources WHERE status<>?').get('verified').n
    return { dataStatus: listLimitReached || partialSourceCount ? 'partial' : 'connected',
      reasonCode: listLimitReached ? 'history_index_list_limit' : partialSourceCount ? 'history_index_partial_sources' : null, indexRevision: meta.revision,
      sources: rows.slice(0, 2048).map(row => ({ logicalPath: row.logical_path, sha256: row.content_sha, runId: row.run_id, kind: row.kind,
        terminalBinding: row.terminal_path ? { path: row.terminal_path, sha256: row.terminal_sha } : null,
        parentBinding: { path: row.parent_path, sha256: row.parent_sha }, status: row.status, reasonCode: row.reason_code,
        discoveredAtUtc: row.discovered_at })),
      coverage: { scope: 'registered_hot_and_cold_roots_only', roots: SCAN_ROOTS.filter(entry => existsSync(path.join(root, entry))),
        complete: meta.complete === 1 && !listLimitReached && partialSourceCount === 0,
        partialSourceCount, scannedAtUtc: meta.scanned_at } }
  } catch (error) {
    errors.push(error)
    throw error
  } finally {
    try { db.close() } catch (closeError) { errors.push(closeError) }
    if (errors.length === 1) throw errors[0]
    if (errors.length > 1) throw new AggregateError(errors, 'history_index_read_and_close_failed', { cause: errors[0] })
  }
}
