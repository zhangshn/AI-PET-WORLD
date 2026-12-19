import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { scanHistoryEvidence, readHistoryEvidenceIndex } from '../../src/server/ai-console/training-history-evidence-index.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
async function put(root, logical, value) {
  const content = Buffer.from(JSON.stringify(value))
  const absolute = path.join(root, logical)
  await mkdir(path.dirname(absolute), { recursive: true })
  await writeFile(absolute, content)
  return { path: logical, sha256: digest(content) }
}
async function indexed(root, runId) {
  for (let attempt = 0; attempt < 8; attempt++) {
    await scanHistoryEvidence({ root, maxEntries: 2000, maxMs: 5000 })
    const rows = readHistoryEvidenceIndex(root, runId).sources
    if (rows.some(row => row.kind === 'materialization')) return rows
  }
  return readHistoryEvidenceIndex(root, runId).sources
}

test('new source is discovered without a server restart or version-specific schema branch', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'ai-console-index-test-'))
  try {
    const runId = 'dynamic-run-1'
    const terminal = await put(root, '.runtime/ai-painter/new-capability/terminal.json', { runId, status: 'completed' })
    const worker = await put(root, '.runtime/ai-painter/new-capability/worker.json', { runId, optimizerSteps: 1 })
    const checkpoint = await put(root, '.runtime/ai-painter/new-capability/checkpoint.json', { runId })
    const reference = await put(root, '.runtime/ai-painter/new-capability/reference.json', { runId })
    const candidate = await put(root, '.runtime/ai-painter/new-capability/candidate.json', { runId })
    await scanHistoryEvidence({ root })
    assert.equal(readHistoryEvidenceIndex(root, runId).sources.length, 0)
    const report = await put(root, '.runtime/ai-painter/new-capability/materialized.json', {
      schemaVersion: 'future-materialization-v27', runId, trainingTerminal: terminal, workerTerminal: worker, checkpoint,
      candidate: { sampleId: 'sample-1', split: 'validation', referenceRgb: reference, candidateRgb: candidate }, artifacts: {},
    })
    let rows = await indexed(root, runId)
    assert.equal(rows.find(row => row.kind === 'materialization')?.status, 'verified')
    await put(root, '.runtime/ai-painter/new-capability/review.json', {
      schemaVersion: 'future-review-v27', runId, materialization: report, candidateRgb: candidate, issueCodes: ['visual_failure'],
    })
    for (let attempt = 0; attempt < 8; attempt++) {
      await scanHistoryEvidence({ root })
      rows = readHistoryEvidenceIndex(root, runId).sources
      if (rows.some(row => row.kind === 'review')) break
    }
    assert.equal(rows.find(row => row.kind === 'review')?.status, 'verified')
    assert.equal(rows.find(row => row.kind === 'review')?.parentBinding.sha256, report.sha256)
    await put(root, '.runtime/ai-painter/new-capability/wrong-run-review.json', {
      schemaVersion: 'future-review-v27', runId: 'different-run', materialization: report,
      candidateRgb: candidate, issueCodes: ['visual_failure'],
    })
    for (let attempt = 0; attempt < 8; attempt++) {
      await scanHistoryEvidence({ root })
      rows = readHistoryEvidenceIndex(root, 'different-run').sources
      if (rows.length) break
    }
    assert.equal(rows[0]?.status, 'partial')
    assert.equal(rows[0]?.reasonCode, 'history_source_parent_run_conflict')
  } finally {
    if (root.startsWith(path.join(tmpdir(), 'ai-console-index-test-'))) await rm(root, { recursive: true, force: true })
  }
})

test('unknown shape and broken parent stay visible as partial, never trusted', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'ai-console-index-test-'))
  try {
    const runId = 'dynamic-run-2'
    const terminal = await put(root, '.runtime/ai-painter/new-capability/terminal.json', { runId, status: 'completed' })
    await put(root, '.runtime/ai-painter/new-capability/unknown.json', {
      schemaVersion: 'future-unknown-v1', runId, trainingTerminal: terminal,
    })
    let rows = await indexed(root, runId)
    assert.equal(rows[0].status, 'partial')
    assert.equal(rows[0].reasonCode, 'history_source_schema_unsupported')
    await put(root, '.runtime/ai-painter/new-capability/broken.json', {
      schemaVersion: 'future-materialization-v1', runId, trainingTerminal: { ...terminal, sha256: '0'.repeat(64) },
      candidate: { sampleId: 'sample-1' }, artifacts: {},
    })
    for (let attempt = 0; attempt < 8; attempt++) {
      await scanHistoryEvidence({ root })
      rows = readHistoryEvidenceIndex(root, runId).sources
      if (rows.length === 2) break
    }
    assert.equal(rows.find(row => row.logicalPath.endsWith('/broken.json'))?.status, 'partial')
  } finally {
    if (root.startsWith(path.join(tmpdir(), 'ai-console-index-test-'))) await rm(root, { recursive: true, force: true })
  }
})

// Actual initializer/scanner/reader bodies, backed by disposable real SQLite.
// Only injected failure points and filesystem discovery are controlled here.
async function historyStorageFixture(options = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'history-storage-errors-'))
  const sourcePath = 'src/server/ai-console/training-history-evidence-index.mjs'
  const source = ts.createSourceFile(sourcePath, fs.readFileSync(sourcePath, 'utf8'), ts.ScriptTarget.Latest, true)
  assert.equal(source.parseDiagnostics.length, 0)
  const declarations = ['openIndex', 'nativeCatalog', 'scanHistoryEvidence', 'readHistoryEvidenceIndex'].map(name => {
    const declaration = source.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name)
    assert(declaration, name)
    return declaration.getText(source).replace(/^export\s+/u, '')
  }).join('\n')
  const primary = Object.hasOwn(options, 'primary') ? options.primary : Object.freeze(new Error('history primary'))
  const rollback = new Error('history rollback'), lease = new Error('history lease cleanup'), close = new Error('history close')
  const state = { armed: false, begin: 0, commit: 0, closes: 0, rollbacks: 0, resets: 0, handles: [] }
  const file = path.join(root, '.runtime/ai-console/training/history-index-v1.sqlite')
  class ProbeDatabase {
    constructor(databasePath, settings) {
      const real = new DatabaseSync(databasePath, settings)
      state.handles.push(real)
      return {
        get isTransaction() { return real.isTransaction },
        exec(sql) {
          if (state.armed) {
            if (sql === 'BEGIN' && options.phase === 'readBegin') throw primary
            if (sql === 'BEGIN IMMEDIATE') {
              state.begin++
              if (options.replaceLease && state.begin === 2) {
                const other = new DatabaseSync(databasePath)
                try { other.prepare('UPDATE meta SET lease_until=99999 WHERE id=1').run() } finally { other.close() }
              }
              if (options.phase === 'begin' + state.begin) throw primary
            }
            if (sql === 'COMMIT' && options.phase === 'commit' + (++state.commit)) throw primary
            if (sql === 'ROLLBACK') { state.rollbacks++; if (options.cleanupFails) throw rollback }
          }
          return real.exec(sql)
        },
        prepare(sql) {
          if (state.armed) {
            if (options.phase === 'metadata' && sql.startsWith('SELECT * FROM meta')) throw primary
            if (options.advanceAfterMeta && !state.advanced && sql.startsWith('SELECT * FROM meta')) {
              const statement = real.prepare(sql)
              return { get(...args) {
                const snapshot = statement.get(...args)
                state.advanced = true
                const writer = new DatabaseSync(databasePath)
                try {
                  writer.exec('BEGIN IMMEDIATE')
                  writer.prepare('INSERT INTO sources VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(
                    'cold/runs/private/source.json', 'a'.repeat(64), 'private-run', 'materialization',
                    null, null, null, null, 'verified', null, '2026-01-01T00:00:00.000Z')
                  writer.exec('UPDATE meta SET revision=revision+1; COMMIT')
                } finally { writer.close() }
                return snapshot
              } }
            }
            if (sql.startsWith('SELECT * FROM queue ORDER')) {
              if (options.phase === 'queue') throw primary
            }
            if (options.phase === 'finish' && sql.startsWith('UPDATE meta SET revision=')) throw primary
            if (sql.startsWith('UPDATE meta SET lease_until=0')) { state.resets++; if (options.cleanupFails) throw lease }
          }
          return real.prepare(sql)
        },
        close() {
          real.close()
          if (state.armed) { state.closes++; if (options.cleanupFails) throw close }
        },
      }
    }
  }
  const context = vm.createContext({ Error, AggregateError, Date, path, DatabaseSync: ProbeDatabase,
    existsSync: fs.existsSync, mkdirSync: fs.mkdirSync,
    nativeHistorySources: {directory: '.runtime/ai-painter/native-stage0-formal-training'}, readNativeScanBatches: () => ({}),
    HISTORY_INDEX_PATH: '.runtime/ai-console/training/history-index-v1.sqlite', SCAN_ROOTS: ['.runtime/ai-painter', 'cold/runs'],
  })
  vm.runInContext(declarations + '\nglobalThis.baseOpen = openIndex; globalThis.scan = scanHistoryEvidence; globalThis.read = readHistoryEvidenceIndex;', context)
  context.baseOpen(root, false).close()
  const setup = new DatabaseSync(file)
  setup.prepare('UPDATE meta SET lease_until=? WHERE id=1').run(options.foreignLease ?? 0)
  setup.close()
  context.fixtureOpen = (...args) => { state.armed = false; const db = context.baseOpen(...args); state.armed = true; return db }
  vm.runInContext('openIndex = fixtureOpen', context)
  const readMeta = () => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare('SELECT * FROM meta').get() } finally { db.close() } }
  return { primary, rollback, lease, close, state, file, readMeta,
    scan: () => context.scan({ root, now: () => { if (options.phase === 'clock') throw primary; return 1000 } }),
    read: () => context.read(root),
    async dispose() {
      for (const db of state.handles) if (db.isOpen) db.close()
      assert(path.resolve(root).startsWith(path.resolve(tmpdir()) + path.sep))
      await rm(root, { recursive: true, force: true })
    },
  }
}

for (const [kind, primary] of [['undefined', undefined], ['null', null], ['false', false],
  ['frozen Error', Object.freeze(new Error('history primary'))]]) {
  for (const phase of ['clock', 'begin1', 'metadata', 'commit1', 'queue', 'begin2', 'finish', 'commit2']) {
    test('history storage scan: ' + kind + ' at ' + phase + ' retains all cleanup failures', async () => {
      const f = await historyStorageFixture({ phase, primary, cleanupFails: true })
      try {
        const inTransaction = ['metadata', 'commit1', 'queue', 'finish', 'commit2'].includes(phase)
        const claimed = ['queue', 'begin2', 'finish', 'commit2'].includes(phase)
        let thrown = false
        try { await f.scan() } catch (error) {
          thrown = true
          assert.equal(error.name, 'AggregateError')
          assert.equal(error.cause, primary)
          assert.deepEqual([...error.errors], [primary, ...(inTransaction ? [f.rollback] : []), ...(claimed ? [f.lease] : []), f.close])
        }
        assert.equal(thrown, true)
        assert.equal(f.state.closes, 1)
        assert.equal(f.state.resets, claimed ? 1 : 0)
      } finally { await f.dispose() }
    })
  }
  for (const cleanupFails of [false, true]) {
    test('history storage read: ' + kind + ', close failure ' + cleanupFails, async () => {
      const f = await historyStorageFixture({ phase: 'metadata', primary, cleanupFails })
      try {
        const before = fs.readFileSync(f.file)
        let thrown = false
        try { f.read() } catch (error) {
          thrown = true
          if (cleanupFails) {
            assert.equal(error.name, 'AggregateError'); assert.equal(error.cause, primary)
            assert.deepEqual([...error.errors], [primary, f.close])
          } else assert.equal(error, primary)
        }
        assert.equal(thrown, true); assert.equal(f.state.closes, 1)
        assert.deepEqual(fs.readFileSync(f.file), before)
      } finally { await f.dispose() }
    })
  }
}
for (const phase of ['clock', 'begin1', 'metadata', 'commit1', 'queue', 'begin2', 'finish', 'commit2']) {
  test('history storage scan: lone original error at ' + phase, async () => {
    const f = await historyStorageFixture({ phase })
    try { await assert.rejects(f.scan, e => e === f.primary); assert.equal(f.state.closes, 1) }
    finally { await f.dispose() }
  })
}
for (const mode of ['scanned', 'busy', 'read']) for (const cleanupFails of [false, true]) {
  test('history storage normal ' + mode + ', close failure ' + cleanupFails, async () => {
    const f = await historyStorageFixture({ foreignLease: mode === 'busy' ? 99999 : 0, cleanupFails })
    try {
      if (cleanupFails) await assert.rejects(async () => mode === 'read' ? f.read() : await f.scan(), e => e === f.close)
      else {
        const result = mode === 'read' ? f.read() : await f.scan()
        assert.equal(mode === 'read' ? result.dataStatus : result.status, mode === 'read' ? 'connected' : mode)
        if (mode === 'scanned') { assert.equal(result.complete, true); assert.equal(result.changed, 0) }
      }
      assert.equal(f.state.closes, 1); assert.equal(f.state.rollbacks, 0); assert.equal(f.state.resets, 0)
      assert.equal(f.readMeta().lease_until, mode === 'busy' ? 99999 : 0)
    } finally { await f.dispose() }
  })
}
for (const phase of ['clock', 'begin1', 'metadata', 'commit1']) {
  test('history storage failed ' + phase + ' cannot release a foreign lease', async () => {
    const f = await historyStorageFixture({ phase, foreignLease: 99999 })
    try { await assert.rejects(f.scan, e => e === f.primary); assert.equal(f.readMeta().lease_until, 99999); assert.equal(f.state.closes, 1) }
    finally { await f.dispose() }
  })
}
test('history storage finishing scan cannot release a replaced lease or report completion', async () => {
  const f = await historyStorageFixture({ replaceLease: true })
  try {
    await assert.rejects(f.scan, /history_index_lease_lost/u)
    const meta = f.readMeta()
    assert.equal(meta.lease_until, 99999); assert.equal(meta.complete, 0); assert.equal(meta.scanned_at, null)
  } finally { await f.dispose() }
})

// Exercise the public scanner with real SQLite triggers, not substituted statements.
async function historyWriteFixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'history-write-errors-'))
  const runId = 'history-write-errors-run'
  const logical = '.runtime/ai-painter/write-fixture/materialized.json'
  await scanHistoryEvidence({ root })
  const terminal = await put(root, '.runtime/ai-painter/write-fixture/terminal.json', { runId, status: 'completed' })
  const manifest = { schemaVersion: 'test-materialization-v1', runId, trainingTerminal: terminal,
    workerTerminal: terminal, checkpoint: terminal,
    candidate: { sampleId: 'sample-1', split: 'validation', referenceRgb: terminal, candidateRgb: terminal }, artifacts: {} }
  await put(root, logical, manifest)
  const file = path.join(root, '.runtime/ai-console/training/history-index-v1.sqlite')
  function inspect(fn) {
    const db = new DatabaseSync(file)
    try { return fn(db) } finally { db.close() }
  }
  return { root, runId, logical, manifest, inspect,
    async dispose() {
      assert(path.resolve(root).startsWith(path.resolve(tmpdir()) + path.sep + 'history-write-errors-'))
      await rm(root, { recursive: true, force: true })
    } }
}

for (const operation of ['INSERT', 'UPDATE']) test(`history persistence: source ${operation} failure is surfaced and retries remain possible`, async () => {
  const f = await historyWriteFixture()
  try {
    if (operation === 'UPDATE') {
      assert.equal((await indexed(f.root, f.runId))[0].status, 'verified')
      await put(f.root, f.logical, { ...f.manifest, observation: 'changed source' })
    }
    const evidence = fs.readFileSync(path.join(f.root, f.logical))
    const before = f.inspect(db => ({ meta: db.prepare('SELECT * FROM meta').get(), rows: db.prepare('SELECT * FROM sources').all() }))
    f.inspect(db => db.exec(`CREATE TRIGGER reject_source_write BEFORE ${operation} ON sources BEGIN SELECT RAISE(ABORT,'injected_source_write_failure'); END;`))
    await assert.rejects(scanHistoryEvidence({ root: f.root }), /injected_source_write_failure/)
    const after = f.inspect(db => ({ meta: db.prepare('SELECT * FROM meta').get(), rows: db.prepare('SELECT * FROM sources').all() }))
    assert.deepEqual(after.rows, before.rows)
    assert.equal(after.meta.lease_until, 0)
    assert.equal(after.meta.revision, before.meta.revision)
    assert.equal(after.meta.scanned_at, before.meta.scanned_at)
    assert.deepEqual(fs.readFileSync(path.join(f.root, f.logical)), evidence)
    f.inspect(db => db.exec('DROP TRIGGER reject_source_write'))
    const rows = await indexed(f.root, f.runId)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].sha256, digest(evidence))
    assert.equal(rows[0].status, 'verified')
  } finally { await f.dispose() }
})

test('history persistence: queue migration SQL failure is surfaced and rolled back', async () => {
  const f = await historyWriteFixture()
  try {
    const logical = '.runtime/ai-painter/legacy-queued-directory'
    await mkdir(path.join(f.root, logical))
    f.inspect(db => {
      db.prepare('INSERT INTO queue(logical_path,cursor,priority) VALUES(?,?,0)').run(logical, '')
      db.exec(`CREATE TRIGGER reject_queue_priority BEFORE UPDATE OF priority ON queue
        WHEN OLD.logical_path='.runtime/ai-painter/legacy-queued-directory'
        BEGIN SELECT RAISE(ABORT,'injected_queue_priority_failure'); END;`)
    })
    const before = f.inspect(db => db.prepare('SELECT * FROM meta').get())
    await assert.rejects(scanHistoryEvidence({ root: f.root }), /injected_queue_priority_failure/)
    f.inspect(db => {
      assert.deepEqual(db.prepare('SELECT * FROM meta').get(), before)
      assert.equal(db.prepare('SELECT priority FROM queue WHERE logical_path=?').get(logical).priority, 0)
      db.exec('DROP TRIGGER reject_queue_priority')
    })
    assert.equal((await indexed(f.root, f.runId))[0].status, 'verified')
  } finally { await f.dispose() }
})

test('history persistence: malformed input and missing queued directory remain nonfatal', async () => {
  const f = await historyWriteFixture()
  try {
    await writeFile(path.join(f.root, '.runtime/ai-painter/write-fixture/invalid.json'), '{not-json')
    f.inspect(db => db.prepare('INSERT INTO queue(logical_path,cursor,priority) VALUES(?,?,0)')
      .run('.runtime/ai-painter/missing-directory', ''))
    const rows = await indexed(f.root, f.runId)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].status, 'verified')
    assert.equal(f.inspect(db => db.prepare('SELECT COUNT(*) AS n FROM queue WHERE logical_path=?')
      .get('.runtime/ai-painter/missing-directory').n), 0)
  } finally { await f.dispose() }
})

for (const phase of ['second source', 'publication']) test(`history atomic batch: ${phase} failure rolls back partial discovery and can retry`, async () => {
  const f = await historyWriteFixture()
  try {
    await put(f.root, '.runtime/ai-painter/write-fixture/z-failing.json', { ...f.manifest, observation: 'second source' })
    const before = f.inspect(db => ({ meta: db.prepare('SELECT * FROM meta').get(),
      sources: db.prepare('SELECT * FROM sources ORDER BY logical_path').all(), directories: db.prepare('SELECT * FROM directories ORDER BY logical_path').all() }))
    f.inspect(db => db.exec(phase === 'publication'
      ? `CREATE TRIGGER reject_batch BEFORE UPDATE OF revision ON meta BEGIN SELECT RAISE(ABORT,'injected_batch_failure'); END;`
      : `CREATE TRIGGER reject_batch BEFORE INSERT ON sources WHEN NEW.logical_path LIKE '%/z-failing.json'
          BEGIN SELECT RAISE(ABORT,'injected_batch_failure'); END;`))
    await assert.rejects(scanHistoryEvidence({ root: f.root }), /injected_batch_failure/)
    const after = f.inspect(db => ({ meta: db.prepare('SELECT * FROM meta').get(),
      sources: db.prepare('SELECT * FROM sources ORDER BY logical_path').all(), directories: db.prepare('SELECT * FROM directories ORDER BY logical_path').all() }))
    assert.deepEqual(after, before)
    f.inspect(db => {
      const queue = db.prepare('SELECT * FROM queue').all()
      assert.deepEqual(queue.map(row => row.logical_path), ['.runtime/ai-painter'])
      assert.equal(queue[0].cursor, '')
      db.exec('DROP TRIGGER reject_batch')
    })
    const retry = await scanHistoryEvidence({ root: f.root })
    assert.equal(retry.status, 'scanned'); assert.equal(retry.changed, 2); assert.equal(retry.complete, true)
    const result = readHistoryEvidenceIndex(f.root, f.runId)
    assert.equal(result.sources.length, 2); assert.equal(result.indexRevision, before.meta.revision + 1)
  } finally { await f.dispose() }
})

test('history atomic batch: independent readers only see the previous snapshot until commit', async () => {
  const f = await historyWriteFixture()
  try {
    const before = readHistoryEvidenceIndex(f.root, f.runId), observations = []
    const result = await scanHistoryEvidence({ root: f.root, now: () => {
      const leased = f.inspect(db => db.prepare('SELECT lease_until FROM meta').get().lease_until > 0)
      if (leased) observations.push(readHistoryEvidenceIndex(f.root, f.runId))
      return Date.now()
    } })
    assert(observations.length > 0)
    for (const observed of observations) {
      assert.deepEqual(observed.sources, before.sources)
      assert.equal(observed.indexRevision, before.indexRevision)
      assert.deepEqual(observed.coverage, before.coverage)
    }
    assert.equal(result.changed, 1)
    const after = readHistoryEvidenceIndex(f.root, f.runId)
    assert.equal(after.sources.length, 1); assert.equal(after.indexRevision, before.indexRevision + 1)
  } finally { await f.dispose() }
})

test('history atomic batch: budget-limited progress commits and resumes without losing sources', async () => {
  const f = await historyWriteFixture()
  try {
    const result = await scanHistoryEvidence({ root: f.root, maxEntries: 2 })
    assert.equal(result.examined, 2); assert.equal(result.complete, false)
    assert.equal(result.changed, 1)
    const partial = readHistoryEvidenceIndex(f.root, f.runId)
    assert.equal(partial.sources.length, 1); assert.equal(partial.coverage.complete, false)
    const rest = await scanHistoryEvidence({ root: f.root })
    assert.equal(rest.complete, true)
    const final = readHistoryEvidenceIndex(f.root, f.runId)
    assert.equal(final.sources.length, 1); assert.equal(final.indexRevision, partial.indexRevision)
    assert.equal(final.coverage.complete, true)
  } finally { await f.dispose() }
})

test('history read snapshot: independent commit between queries cannot mix revision and rows', async () => {
  const f = await historyStorageFixture({ advanceAfterMeta: true })
  try {
    const snapshot = f.read()
    assert.equal(snapshot.indexRevision, 0)
    assert.equal(snapshot.sources.length, 0)
    assert.equal(f.state.advanced, true)
    const next = f.read()
    assert.equal(next.indexRevision, 1)
    assert.equal(next.sources.length, 1)
    assert.equal(next.sources[0].runId, 'private-run')
  } finally { await f.dispose() }
})

test('history read snapshot: transaction start failure retains primary and close errors', async () => {
  for (const cleanupFails of [false, true]) {
    const f = await historyStorageFixture({ phase: 'readBegin', cleanupFails })
    try {
      const before = fs.readFileSync(f.file)
      assert.throws(f.read, error => {
        if (cleanupFails) {
          assert.equal(error.name, 'AggregateError'); assert.equal(error.cause, f.primary)
          assert.deepEqual([...error.errors], [f.primary, f.close])
        } else assert.equal(error, f.primary)
        return true
      })
      assert.equal(f.state.closes, 1)
      assert.deepEqual(fs.readFileSync(f.file), before)
    } finally { await f.dispose() }
  }
})
