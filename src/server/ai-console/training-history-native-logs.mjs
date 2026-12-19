import { lstat, realpath } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { catalogPath, projectRoot } from '../../../scripts/lib/ai-pet-world-storage.mjs'
import { nativeHistoryRoot } from '../local-backup/native-stage0-history.mjs'
import { bytes, HistoryError, requireFact } from './training-history-safe-bytes.mjs'

const kind = 'native_stage0_formal_training'
const conflict = 'history_native_log_conflict'
const maxEvents = 256

// Only the requested logs page needs file reads. Use the complete ordered set
// of bindings for the cursor so a newly committed segment invalidates old pages.
export function nativeProgramLogBindings(db, runId) {
  const root = nativeHistoryRoot(runId)
  const rows = db.prepare(`SELECT event_id, timestamp_utc, action, status, evidence_path,
      CASE WHEN length(CAST(event_json AS BLOB)) <= 16384 THEN event_json END AS payload
    FROM program_events WHERE run_id = ? AND kind = ?
    ORDER BY timestamp_utc DESC, event_id DESC LIMIT ?`).all(runId, kind, maxEvents + 1)
  requireFact(rows.length <= maxEvents, 'history_native_logs_limit', 413)
  return rows.map(row => {
    requireFact(row.payload != null, 'history_native_logs_limit', 413)
    let event
    try { event = JSON.parse(row.payload) } catch { throw new HistoryError(conflict) }
    const id = /^native_stage0_formal_([a-z0-9-]{1,64})$/.exec(row.action)?.[1]
    requireFact(id && event?.id === runId + '-' + id && event.id === row.event_id &&
      event.kind === kind && event.runId === runId && event.action === row.action &&
      event.status === row.status && event.timestamp === row.timestamp_utc &&
      Number.isFinite(Date.parse(event.timestamp)) && event.evidencePath === row.evidence_path &&
      event.evidencePath === root + '/events/' + id + '.json' &&
      /^[0-9a-f]{64}$/.test(event.evidenceSha256), conflict)
    return { runId, eventId: id, atUtc: event.timestamp, status: event.status,
      evidencePath: event.evidencePath, evidenceSha256: event.evidenceSha256 }
  })
}

export async function readNativeProgramLogs(root, runId) {
  // A test checkout or alternate history source cannot borrow the live catalog.
  if (await realpath(root) !== await realpath(projectRoot)) return null
  let db
  try {
    const info = await lstat(catalogPath)
    requireFact(info.isFile() && !info.isSymbolicLink() &&
      path.relative(catalogPath, await realpath(catalogPath)) === '', conflict)
    db = new DatabaseSync(catalogPath, { readOnly: true })
    db.exec('PRAGMA query_only=ON')
    const bindings = nativeProgramLogBindings(db, runId)
    return bindings.length ? bindings : null
  } catch (error) {
    if (error instanceof HistoryError) throw error
    throw new HistoryError('history_native_logs_unreadable', 503)
  } finally { db?.close() }
}

export async function verifyNativeProgramLog(root, binding) {
  let event
  try {
    const file = await bytes(root, binding.evidencePath, 16384, binding.evidenceSha256)
    event = JSON.parse(file.value)
  } catch (error) {
    if (error instanceof HistoryError) throw error
    if (error instanceof SyntaxError) throw new HistoryError(conflict)
    throw new HistoryError('history_native_logs_unreadable', 503)
  }
  requireFact(event?.phase === 'train' && event.runId === binding.runId &&
    event.eventId === binding.eventId && event.atUtc === binding.atUtc &&
    (event.status ?? 'recorded') === binding.status, conflict)
  // Do not return arbitrary titles, process arguments, ticket contents or paths from the payload.
  return { source: 'native_stage0_program_event', ...binding }
}
