import test from "node:test"
import assert from "node:assert/strict"
import { rename, writeFile } from "node:fs/promises"
import {
  CURRENT_EXECUTION_REGISTRY_PATH,
  advanceCurrentExecutionRegistry,
  finalizePreparedCurrentExecutionRegistryAdvance,
  prepareCurrentExecutionRegistryAdvance,
  readCurrentExecutionRegistry,
  recoverExpiredActiveExecutionToFailedClosed,
  recoverPreparedCurrentExecutionRegistryAdvance,
} from "../../../src/server/ai-painter-current-execution-registry.mjs"
import {
  TEST_ACTIVE_PROCESS_START_IDENTITY,
  withFixture,
  createActiveExecution,
  expireActiveHeartbeat,
  createExpiredActiveRecoveryEvidence,
  baseExpiredRecoveryOptions,
  recoveryHooks,
  hooks,
  writerClaimPath,
  transactionRootFor,
  writeJson,
  writeText,
  readJson,
  readFileAt,
  sha256File,
  exists,
  absolute,
} from "./execution-registry-fixture.mjs"

export function registerRegistryPublicationTests() {
  test("publication024 retries only current transient rename with one temporary file", async () => withFixture(async ({ root, advance }) => {
    const seen = [], original = Object.assign(new Error("original EPERM fixture"), { code: "EPERM", errno: -4048, syscall: "rename" })
    const result = await advanceCurrentExecutionRegistry({ ...advance, _testHooks: { ...hooks(),
      renameCurrent: async (source, destination, attempt) => {
        seen.push(source)
        assert.equal(destination, absolute(root, CURRENT_EXECUTION_REGISTRY_PATH))
        if (attempt < 3) throw original
        await rename(source, destination)
      },
    } })
    assert.equal(result.ok, true)
    assert.equal(new Set(seen).size, 1)
    assert.equal(result.publicationDiagnostics.attempts.length, 3)
    assert.equal(result.publicationDiagnostics.attempts[0].message, original.message)
    assert.equal(await exists(root, writerClaimPath()), false)
  }))

  test("publication024 permanent rename preserves first system error and claim", async () => withFixture(async ({ root, advance }) => {
    const original = Object.assign(new Error("first EPERM"), { code: "EPERM", errno: -4048, syscall: "rename", path: "source", dest: "target" })
    let calls = 0
    await assert.rejects(advanceCurrentExecutionRegistry({ ...advance, _testHooks: { ...hooks(), renameCurrent: async () => {
      calls++
      if (calls === 1) throw original
      throw Object.assign(new Error("later EPERM"), { code: "EPERM" })
    } } }), error => {
      assert.equal(error, original)
      assert.equal(error.errno, -4048)
      assert.equal(error.path, "source")
      assert.equal(error.publicationDiagnostics.attempts.length, 3)
      assert.equal(error.publicationDiagnostics.status, "failed_closed")
      return true
    })
    assert.equal(calls, 3)
    assert.equal((await readJson(root, CURRENT_EXECUTION_REGISTRY_PATH)).registryRevision, 1)
    assert.equal((await readCurrentExecutionRegistry(root)).status, "unknown_or_stale")
    assert.equal(await exists(root, writerClaimPath()), true)
  }))

  test("publication024 retries recheck immutable identities and preserve first error", async context => {
    for (const [name, mutate, expected] of [
      ["claim", async (root) => { const value = await readJson(root, writerClaimPath()); value.processStartIdentity += "-changed"; await writeJson(root, writerClaimPath(), value) }, /registry_writer_claim_changed/],
      ["current", async root => { const value = await readJson(root, CURRENT_EXECUTION_REGISTRY_PATH); value.runId += "-changed"; await writeJson(root, CURRENT_EXECUTION_REGISTRY_PATH, value) }, /registry_previous_current_changed/],
      ["staged", async root => { const claim = await readJson(root, writerClaimPath()); const pending = await readJson(root, transactionRootFor(claim.transactionId) + "/transaction.pending.json"); await writeText(root, pending.currentStaged.path, "{}") }, /registry_staged_current_hash_mismatch/],
      ["temporary", async (_root, temporary) => { await writeFile(temporary, "{}") }, /registry_publication_temporary_hash_changed/],
    ]) await context.test(name, async () => withFixture(async ({ root, advance }) => {
      const original = Object.assign(new Error("original rename refused"), { code: "EPERM" })
      let count = 0
      await assert.rejects(advanceCurrentExecutionRegistry({ ...advance, _testHooks: { ...hooks(), renameCurrent: async source => {
        count++
        await mutate(root, source)
        throw original
      } } }), error => {
        assert.equal(error, original)
        assert.match(error.publicationDiagnostics.secondaryError.message, expected)
        return true
      })
      assert.equal(count, 1)
    }))
  })

  test("publication024 deadline is absolute and never grants another rename", async () => withFixture(async ({ root, advance }) => {
    const prepared = await prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() })
    const original = Object.assign(new Error("original at deadline"), { code: "EPERM" })
    const deadlineUnixMs = Date.now() + 5000
    let calls = 0
    await assert.rejects(finalizePreparedCurrentExecutionRegistryAdvance({ projectRoot: root, transactionId: prepared.transactionId,
      deadlineUnixMs, _testHooks: { ...hooks(), renameCurrent: async () => {
        calls++
        await new Promise(resolve => setTimeout(resolve, Math.max(0, deadlineUnixMs - Date.now() + 1)))
        throw original
      } },
    }), error => {
      assert.equal(error, original)
      assert.equal(error.publicationDiagnostics.secondaryError.message, "registry_deadline_exhausted")
      return true
    })
    assert.equal(calls, 1)
  }))

  test("publication024 event ahead of current fails closed even before SQLite commit", async () => withFixture(async ({ root, advance }) => {
    const prepared = await prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() })
    await assert.rejects(finalizePreparedCurrentExecutionRegistryAdvance({ projectRoot: root, transactionId: prepared.transactionId,
      _testHooks: hooks({ failAt: "after_registry_event_committed" }) }), /injected_after_registry_event_committed/)
    const observed = await readCurrentExecutionRegistry(root)
    assert.equal(observed.ok, false)
    assert.equal(observed.errorCode, "registry_current_behind_published_event")
    assert.equal(observed.registry, null)
  }))

  test("publication024 resource failure after rename error preserves primary without another attempt", async () => withFixture(async ({ root, advance }) => {
    const prepared = await prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() })
    const original = Object.assign(new Error("rename first"), { code: "EPERM" })
    let calls = 0, checks = 0
    await assert.rejects(finalizePreparedCurrentExecutionRegistryAdvance({ projectRoot: root, transactionId: prepared.transactionId,
      beforeAtomicWrite: (logical, bytes) => {
        if (logical === CURRENT_EXECUTION_REGISTRY_PATH && bytes === 0 && ++checks === 2) throw new Error("resource guard exhausted")
      },
      _testHooks: { ...hooks(), renameCurrent: async () => { calls++; throw original } },
    }), error => {
      assert.equal(error, original)
      assert.equal(error.publicationDiagnostics.secondaryError.message, "resource guard exhausted")
      return true
    })
    assert.equal(calls, 1)
  }))

  test("publication024 expired recovery observes caller absolute deadline before any registry operation", async () => {
    await assert.rejects(recoverExpiredActiveExecutionToFailedClosed({ projectRoot: "unused-private-fixture",
      deadlineUnixMs: Date.now() - 1 }), /registry_deadline_exhausted/)
  })

  test("publication024 public mutation APIs reject invalid resource guards before any IO", async () => {
    const options = { projectRoot: "unused-private-fixture", beforeAtomicWrite: true }
    await assert.rejects(advanceCurrentExecutionRegistry(options), /registry_atomic_write_guard_invalid/)
    await assert.rejects(recoverPreparedCurrentExecutionRegistryAdvance(options), /registry_atomic_write_guard_invalid/)
    await assert.rejects(recoverExpiredActiveExecutionToFailedClosed(options), /registry_atomic_write_guard_invalid/)
  })

  test("publication024 advance forwards its caller resource guard to current publication", async () => withFixture(async ({ root, advance }) => {
    const before = await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH)
    const exhausted = new Error("caller resource budget exhausted")
    let checks = 0
    await assert.rejects(advanceCurrentExecutionRegistry({ ...advance, _testHooks: hooks(),
      beforeAtomicWrite: (logical, bytes) => {
        assert.ok(Number.isSafeInteger(bytes) && bytes >= 0)
        if (logical === CURRENT_EXECUTION_REGISTRY_PATH) { checks++; throw exhausted }
      },
    }), error => error === exhausted)
    assert.equal(checks, 1)
    assert.equal(await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH), before)
    assert.equal(await exists(root, writerClaimPath()), true)
    assert.equal((await readCurrentExecutionRegistry(root)).status, "unknown_or_stale")
  }))

  test("publication024 both recovery APIs forward resource guards without replay", async () => withFixture(async ({ root, advance }) => {
    const f = await committedDeadActiveFixture(root, advance)
    const originalCurrent = await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH)
    const exhausted = new Error("recovery resource budget exhausted")
    let checks = 0
    const beforeAtomicWrite = logical => {
      if (logical === CURRENT_EXECUTION_REGISTRY_PATH) { checks++; throw exhausted }
    }
    await assert.rejects(recoverPreparedCurrentExecutionRegistryAdvance({ ...f.options, beforeAtomicWrite }), error => error === exhausted)
    assert.equal(checks, 1)
    assert.equal(await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH), originalCurrent)
    assert.equal(await exists(root, writerClaimPath()), true)
    const historical = await recoverPreparedCurrentExecutionRegistryAdvance(f.options)
    assert.equal(historical.publicationRecovered, true)
    assert.equal(historical.trainingContinuationAllowed, false)
    const evidence = await createExpiredActiveRecoveryEvidence(root, f.registry)
    await assert.rejects(recoverExpiredActiveExecutionToFailedClosed({ ...baseExpiredRecoveryOptions(root,
      { registry: f.registry, registrySha256: f.pending.currentSha256 }, evidence, recoveryHooks("dead")),
      historicalSourceManifest: f.options.historicalSourceManifest, beforeAtomicWrite }), error => error === exhausted)
    assert.equal(checks, 2)
    assert.equal(await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH), f.pending.currentSha256)
    assert.equal(await exists(root, writerClaimPath()), true)
    assert.equal((await readCurrentExecutionRegistry(root)).status, "unknown_or_stale")
  }))

  async function committedDeadActiveFixture(root, advance, { sourceCount = 1, sourceBytes = null } = {}) {
    const activeExecution = await createActiveExecution(root, { ...advance, executionState: "executing" })
    for (let index = 0; index < sourceCount; index++) {
      const role = index === 0 ? "runner" : `runner${index}`
      const logical = index === 0 ? activeExecution.programLineage.runner.path : `.runtime/fixture/program-${index}.mjs`
      if (sourceBytes !== null || index !== 0) await writeText(root, logical, Buffer.alloc(sourceBytes ?? 0, 32))
      activeExecution.programLineage[role] = { path: logical, sha256: await sha256File(root, logical) }
    }
    const ownerHooks = { ...hooks(), currentProcessIdentity: TEST_ACTIVE_PROCESS_START_IDENTITY }
    const prepared = await prepareCurrentExecutionRegistryAdvance({ ...advance, executionState: "executing", queueStatus: "running",
      nextMachineAction: null, activeExecution, _testHooks: ownerHooks })
    await assert.rejects(finalizePreparedCurrentExecutionRegistryAdvance({ projectRoot: root, transactionId: prepared.transactionId,
      _testHooks: { ...ownerHooks, ...hooks({ failAt: "before_current_publish" }), currentProcessIdentity: TEST_ACTIVE_PROCESS_START_IDENTITY } }), /injected_before_current_publish/)
    const pending = await readJson(root, transactionRootFor(prepared.transactionId) + "/transaction.pending.json")
    const registry = await readJson(root, pending.currentStaged.path)
    const source = activeExecution.programLineage.runner
    const sources = []
    for (const [role, binding] of Object.entries(activeExecution.programLineage)) {
      const snapshotPath = `.runtime/ai-painter/controller-repair-reviews/fixture/baseline/${role}.mjs`
      await writeText(root, snapshotPath, await readFileAt(root, binding.path))
      sources.push({ ...binding, snapshot: { path: snapshotPath, sha256: binding.sha256 } })
    }
    const manifestPath = ".runtime/ai-painter/controller-repair-reviews/fixture/historical-sources.json"
    const manifest = { schemaVersion: "ai-painter-registry-historical-sources-v1", transactionId: prepared.transactionId,
      registryRevision: registry.registryRevision, currentSha256: pending.currentSha256, capabilityVersion: registry.capabilityVersion,
      packageId: registry.packageId, runId: registry.runId, sources }
    await writeJson(root, manifestPath, manifest)
    await expireActiveHeartbeat(root, activeExecution)
    await writeText(root, source.path, "repaired source bytes")
    return { registry, activeExecution, manifest, manifestPath, pending, source, prepared,
      options: { projectRoot: root, transactionId: prepared.transactionId,
        historicalSourceManifest: { path: manifestPath, sha256: await sha256File(root, manifestPath) },
        _testHooks: { ...recoveryHooks("dead"), probeClaimProcess: () => ({ status: "dead" }) } } }
  }

  test("publication024 dead committed active publishes history without continuation then fail closes", async () => withFixture(async ({ root, advance }) => {
    const f = await committedDeadActiveFixture(root, advance)
    const historical = await recoverPreparedCurrentExecutionRegistryAdvance(f.options)
    assert.equal(historical.ok, false)
    assert.equal(historical.status, "unknown_or_stale")
    assert.equal(historical.publicationRecovered, true)
    assert.equal(historical.trainingContinuationAllowed, false)
    assert.equal(historical.recoveredRegistrySha256, f.pending.currentSha256)
    assert.equal(await exists(root, writerClaimPath()), false)
    assert.equal((await readCurrentExecutionRegistry(root)).ok, false)
    const evidence = await createExpiredActiveRecoveryEvidence(root, f.registry)
    const result = await recoverExpiredActiveExecutionToFailedClosed({ ...baseExpiredRecoveryOptions(root,
      { registry: f.registry, registrySha256: f.pending.currentSha256 }, evidence, recoveryHooks("dead")),
      historicalSourceManifest: f.options.historicalSourceManifest })
    assert.equal(result.ok, true)
    assert.equal(result.registry.registryRevision, 3)
    assert.equal(result.registry.activeExecution, null)
    assert.equal(result.registry.executionState, "failed_closed")
    assert.deepEqual(result.registry.latestTrainingTerminal, f.registry.latestTrainingTerminal)
  }))

  test("publication024 historical recovery rejects untrusted source and liveness", async context => {
    for (const [name, mutate] of [
      ["live writer", f => { f.options._testHooks.probeClaimProcess = () => ({ status: "active" }) }],
      ["indeterminate writer", f => { f.options._testHooks.probeClaimProcess = () => ({ status: "indeterminate" }) }],
      ["live active", f => { f.options._testHooks.probeActiveExecutionProcess = () => ({ status: "active", identity: TEST_ACTIVE_PROCESS_START_IDENTITY }) }],
      ["unexpired heartbeat", async (f, root) => { const h = await readJson(root, f.activeExecution.heartbeat.path); h.heartbeatAtUtc = new Date().toISOString(); await writeJson(root, f.activeExecution.heartbeat.path, h) }],
      ["wrong run", f => { f.manifest.runId += "wrong" }],
      ["missing source", f => { f.manifest.sources = [] }],
      ["duplicate source", f => { f.manifest.sources.push(f.manifest.sources[0]) }],
      ["snapshot tampering", async (f, root) => { await writeText(root, f.manifest.sources[0].snapshot.path, "wrong") }],
      ["snapshot file bound", async (f, root) => { await writeFile(absolute(root, f.manifest.sources[0].snapshot.path), Buffer.alloc(1024 * 1024 + 1)) }],
    ]) await context.test(name, async () => withFixture(async ({ root, advance }) => {
      const f = await committedDeadActiveFixture(root, advance)
      const before = await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH)
      await mutate(f, root)
      await writeJson(root, f.manifestPath, f.manifest)
      f.options.historicalSourceManifest.sha256 = await sha256File(root, f.manifestPath)
      await assert.rejects(recoverPreparedCurrentExecutionRegistryAdvance(f.options))
      assert.equal(await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH), before)
      assert.equal(await exists(root, writerClaimPath()), true)
    }))
  })

  test("publication024 historical source limits accept exact caps and reject overages", async context => {
    for (const [name, dimensions, error] of [
      ["exact 256 files", { sourceCount: 256 }, null],
      ["257 files", { sourceCount: 257 }, /registry_historical_source_count_mismatch/],
      ["exact 16 MiB", { sourceCount: 16, sourceBytes: 1024 * 1024 }, null],
      ["over 16 MiB", { sourceCount: 17, sourceBytes: 1024 * 1024 }, /registry_historical_total_size_exceeded/],
    ]) await context.test(name, async () => withFixture(async ({ root, advance }) => {
      const f = await committedDeadActiveFixture(root, advance, dimensions)
      if (error) await assert.rejects(recoverPreparedCurrentExecutionRegistryAdvance(f.options), error)
      else assert.equal((await recoverPreparedCurrentExecutionRegistryAdvance(f.options)).publicationRecovered, true)
    }))
  })

  test("publication024 active source mutation between retries aborts without replacing original", async () => withFixture(async ({ root, advance }) => {
    const activeExecution = await createActiveExecution(root, { ...advance, executionState: "executing" })
    const original = Object.assign(new Error("original source test rename"), { code: "EPERM" })
    let attempts = 0
    await assert.rejects(advanceCurrentExecutionRegistry({ ...advance, executionState: "executing", queueStatus: "running", nextMachineAction: null,
      activeExecution, _testHooks: { ...hooks(), renameCurrent: async () => {
        attempts++
        await writeText(root, activeExecution.programLineage.runner.path, "source changed")
        throw original
      } },
    }), error => {
      assert.equal(error, original)
      assert.match(error.publicationDiagnostics.secondaryError.message, /registry_active_execution_program_runner_hash_mismatch/)
      return true
    })
    assert.equal(attempts, 1)
  }))

  test("publication024 ordinary live active recovery retains existing live-byte verification", async () => withFixture(async ({ root, advance }) => {
    const activeExecution = await createActiveExecution(root, { ...advance, executionState: "executing" })
    const prepared = await prepareCurrentExecutionRegistryAdvance({ ...advance, executionState: "executing", queueStatus: "running",
      nextMachineAction: null, activeExecution, _testHooks: hooks() })
    const result = await recoverPreparedCurrentExecutionRegistryAdvance({ projectRoot: root, transactionId: prepared.transactionId,
      _testHooks: hooks({ probe: "dead" }) })
    assert.equal(result.ok, true)
    assert.equal(result.publicationRecovered, undefined)
    assert.deepEqual(result.registry.activeExecution, activeExecution)
  }))
}
