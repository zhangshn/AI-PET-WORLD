import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { stageAiConsoleControlModules } from '../lib/stage-ai-console-control-modules.mjs'

const initializers = {
  'capability-lifecycle-store': 'initializeAiConsoleCapabilityLifecycleStore',
  'review-adjudication-store': 'initializeAiConsoleReviewAdjudicationStore',
  'runtime-release-registry-store': 'initializeAiConsoleRuntimeReleaseRegistryStore',
  'task-registry-store': 'initializeAiConsoleTaskRegistryStore',
  'training-design-store': 'initializeAiConsoleTrainingDesignStore',
  'world-control-registry-store': 'initializeAiConsoleWorldControlRegistryStore',
}

test('concurrent first use preserves the first metadata record in each command store', async () => {
  const cwd = process.cwd()
  const temporary = mkdtempSync(path.join(tmpdir(), 'console-first-use-'))
  const prepare = DatabaseSync.prototype.prepare
  try {
    stageAiConsoleControlModules(path.join(cwd, 'src/server/ai-console-control'), temporary,
      [...Object.keys(initializers), 'capability-lifecycle-contract', 'world-control-contract'])
    process.chdir(temporary)
    for (const [name, initializer] of Object.entries(initializers)) {
      const store = await import(pathToFileURL(path.join(temporary, name + '.ts')).href)
      let winner
      DatabaseSync.prototype.prepare = function (sql) {
        if (sql.startsWith('INSERT INTO metadata')) {
          DatabaseSync.prototype.prepare = prepare
          winner = store[initializer]()
        }
        return prepare.call(this, sql)
      }
      const result = store[initializer]()
      assert(winner, name)
      assert.deepEqual(result, winner, name)
    }
  } finally {
    DatabaseSync.prototype.prepare = prepare
    process.chdir(cwd)
    rmSync(temporary, { recursive: true, force: true })
  }
})

for (const sameCommand of [true, false]) {
  test(`two capability writers at revision zero, same command = ${sameCommand}`, async () => {
    const cwd = process.cwd()
    const temporary = mkdtempSync(path.join(tmpdir(), 'capability-serialization-'))
    const originalExec = DatabaseSync.prototype.exec
    try {
      stageAiConsoleControlModules(path.join(cwd, 'src/server/ai-console-control'), temporary,
        ['capability-lifecycle-contract', 'capability-lifecycle-store'])
      const store = await import(pathToFileURL(path.join(temporary, 'capability-lifecycle-store.ts')).href)
      process.chdir(temporary)
      store.initializeAiConsoleCapabilityLifecycleStore()
      const command = {
        commandType: 'register_capability_candidate', capabilityDomain: 'text_and_language',
        parentCapabilityVersionId: null, modelIdentity: 'fixture:model', datasetReleaseIdentity: 'fixture:dataset',
        trainingParadigm: 'fixture:training', expectedRegistryRevision: 0, idempotencyKeySha256: 'a'.repeat(64),
        reasonText: 'serialization check', actorIdentity: 'local_console_operator', role: 'operator',
        requestedAtUtc: '2026-01-01T00:00:00.000Z',
      }
      let first
      // A separate SQLite connection wins the lock just before the waiting writer acquires it.
      DatabaseSync.prototype.exec = function (sql) {
        if (sql === 'BEGIN IMMEDIATE' && first === undefined) {
          DatabaseSync.prototype.exec = originalExec
          first = store.executeAiConsoleCapabilityCommand(command)
        }
        return originalExec.call(this, sql)
      }
      const waiting = store.executeAiConsoleCapabilityCommand(sameCommand ? command : {
        ...command, idempotencyKeySha256: 'b'.repeat(64), modelIdentity: 'fixture:other',
      })
      assert.equal(first.httpStatus, 201)
      assert.equal(waiting.replayed, sameCommand)
      if (sameCommand) assert.deepEqual(waiting.receipt, first.receipt)
      else assert.equal(waiting.receipt.resultTerminalId, 'registry_revision_conflict')
      const result = store.readAiConsoleCapabilityLifecycleStore()
      assert.equal(result.status, 'connected')
      assert.equal(result.metadata.registryRevision, 1)
      assert.equal(result.receipts.length, sameCommand ? 1 : 2)
      assert.equal(result.events.length, 1)
    } finally {
      DatabaseSync.prototype.exec = originalExec
      process.chdir(cwd)
      rmSync(temporary, { recursive: true, force: true })
    }
  })
}
