import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { nativeHistoryRoot, nativeReviewBatches, nativeReviewRuns } from '../../src/server/local-backup/native-stage0-history.mjs'
import { nativeProgramLogBindings, readNativeProgramLogs, verifyNativeProgramLog } from '../../src/server/ai-console/training-history-native-logs.mjs'

const runId = nativeReviewRuns[nativeReviewBatches[0]].runId
const timestamp = '2026-01-01T00:00:01.000Z'
const kind = 'native_stage0_formal_training'
function setup(t) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec('CREATE TABLE program_events(event_id TEXT PRIMARY KEY, timestamp_utc, run_id, kind, action, status, evidence_path, event_json)')
  return db
}
function add(db, id, eventId, atUtc, status, patch = {}, extra = {}) {
  const payload = JSON.stringify({ runId: id, phase: 'train', atUtc, eventId, status, privateDetail: 'not public', ...extra })
  const event = { id: id + '-' + eventId, kind, runId: id, timestamp: atUtc, status,
    action: 'native_stage0_formal_' + eventId, evidencePath: nativeHistoryRoot(id) + '/events/' + eventId + '.json',
    evidenceSha256: createHash('sha256').update(payload).digest('hex') }
  db.prepare('INSERT INTO program_events VALUES(?,?,?,?,?,?,?,?)').run(event.id, atUtc, id, kind,
    event.action, status, event.evidencePath, JSON.stringify({ ...event, ...patch }))
  return { payload, event }
}
async function fixture(t, row) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'log-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const file = path.join(root, row.event.evidencePath)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, row.payload)
  return { root, file }
}

test('native event selection follows the installed catalog, isolates runs and returns newest first', t => {
  const db = setup(t)
  for (const key of nativeReviewBatches) {
    const id = nativeReviewRuns[key].runId
    add(db, id, 'accepted', '2026-01-01T00:00:00.000Z', 'recorded')
    add(db, id, 'terminal', timestamp, 'failed_closed')
  }
  for (const key of nativeReviewBatches) {
    const id = nativeReviewRuns[key].runId
    assert.deepEqual(nativeProgramLogBindings(db, id).map(row => [row.runId, row.eventId]),
      [[id, 'terminal'], [id, 'accepted']])
  }
})

for (const status of ['failed_closed', 'training_completed_fixed_review_failed', 'training_completed_fixed_review_passed']) {
  test('verified native logs preserve ' + status + ' and recheck bytes on reread', async t => {
    const db = setup(t)
    const { root, file } = await fixture(t, add(db, runId, 'terminal', timestamp, status))
    assert.equal(await readNativeProgramLogs(root, runId), null)
    const [binding] = nativeProgramLogBindings(db, runId)
    const log = await verifyNativeProgramLog(root, binding)
    assert.equal(log.status, status)
    assert.equal(log.source, 'native_stage0_program_event')
    assert.equal('privateDetail' in log, false)
    await writeFile(file, '{}')
    await assert.rejects(verifyNativeProgramLog(root, binding), /history_sha_mismatch/)
  })
}

test('conflicting catalog identity, timestamp, status and noncanonical paths are rejected', t => {
  for (const patch of [{ runId: 'other' }, { evidencePath: '../other' }, { timestamp: 'later' }, { status: 'other' }]) {
    const db = setup(t)
    add(db, runId, 'terminal', timestamp, 'failed_closed', patch)
    assert.throws(() => nativeProgramLogBindings(db, runId), /history_native_log_conflict/)
  }
})

test('matching file digest cannot authorize a different run', async t => {
  const db = setup(t)
  const { root } = await fixture(t, add(db, runId, 'terminal', timestamp, 'failed_closed', {}, { runId: 'other' }))
  await assert.rejects(verifyNativeProgramLog(root, nativeProgramLogBindings(db, runId)[0]), /history_native_log_conflict/)
})
