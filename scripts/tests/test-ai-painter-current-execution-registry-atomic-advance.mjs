import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import fsPromises, { readFile } from "node:fs/promises"
import { syncBuiltinESMExports } from "node:module"
import { DatabaseSync } from "node:sqlite"
import test from "node:test"
import {
  CURRENT_EXECUTION_REGISTRY_PATH,
  advanceCurrentExecutionRegistry,
  finalizePreparedCurrentExecutionRegistryAdvance,
  prepareCurrentExecutionRegistryAdvance,
  readCurrentExecutionRegistry,
  recoverPreparedCurrentExecutionRegistryAdvance,
} from "../../src/server/ai-painter-current-execution-registry.mjs"
import {
  withFixture,
  createExternalDependencies,
  createActiveExecution,
  hooks,
  sqliteTransactionStatus,
  registryEvents,
  writerClaimPath,
  eventsPath,
  transactionRootFor,
  writeJson,
  appendFileAt,
  readJson,
  readFileAt,
  sha256File,
  exists,
  absolute,
} from "./helpers/execution-registry-fixture.mjs"
import { registerExpiredExecutionRecoveryTests } from "./helpers/expired-execution-recovery-cases.mjs"
import { registerRegistryPublicationTests } from "./helpers/registry-publication-cases.mjs"

test("isolated experimental terminals retain exact identity without formal qualification", async (context) => {
  for (const [name, mutate, error] of [
    ["experiment identity only", () => {}, null],
    ["matching runId alias", t => { t.runId = t.experimentIdentity }, null],
    ["conflicting alias", t => { t.runId = "wrong" }, /experiment_terminal_identity_conflict/],
    ["cross experiment", t => { t.experimentIdentity = "wrong" }, /latest_training_run_id_mismatch/],
    ["formal claim", t => { t.formalTrainingQualified = true }, /experiment_terminal_formal_claim_forbidden/],
    ["false terminal state", t => { t.executionState = "completed" }, /experiment_terminal_state_invalid/],
    ["unknown schema cannot borrow identity", t => { t.schemaVersion = "unknown" }, /latest_training_run_id_mismatch/],
  ]) {
    await context.test(name, async () => withFixture(async ({ root, advance }) => {
      const logical = "data/fixture/experiment-terminal.json"
      const terminal = { schemaVersion: "ai-painter-learning-capacity-experiment-terminal-v1", experimentIdentity: "experiment-fixture",
        executionState: "failed_closed", status: "experiment_failed_closed", formalTrainingQualified: false,
        formalStageAdvanced: false, checkpointPromotable: false, worldEntryAllowed: false }
      mutate(terminal)
      await writeJson(root, logical, terminal)
      const latestTrainingTerminal = { runId: "experiment-fixture", path: logical, sha256: await sha256File(root, logical), status: terminal.status, evidence: {} }
      const before = await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH), "utf8")
      const run = () => advanceCurrentExecutionRegistry({ ...advance, latestTrainingTerminal, _testHooks: hooks() })
      if (error) {
        await assert.rejects(run(), error)
        assert.equal(await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH), "utf8"), before)
      } else {
        assert.equal((await run()).ok, true)
        assert.equal((await readCurrentExecutionRegistry(root)).ok, true)
      }
    }))
  }
})

test("generic advance publishes the registry last and verifies every local projection", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const result = await advanceCurrentExecutionRegistry({
      ...advance,
      _testHooks: hooks(),
    })
    assert.equal(result.ok, true)
    assert.equal(result.registry.registryRevision, 2)
    assert.equal(result.registry.taskGoal, "Execute cpu_readonly_fixture task fixture-next-task within the bound AI Painter capability lifecycle.")
    assert.equal(result.registry.priority, 5)
    assert.equal(result.registry.queueStatus, "ready")
    assert.equal(result.registry.nextMachineAction, "fixture-next-task")
    assert.match(result.registry.queuedAtUtc, /^\d{4}-\d{2}-\d{2}T/u)
    assert.equal(result.registry.supersedes.currentSha256, before.registrySha256)
    const initialSnapshot = `${transactionRootFor(before.registry.transactionId)}/current.staged.json`
    assert.equal(await sha256File(root, initialSnapshot), before.registrySha256)
    assert.deepEqual(await readJson(root, initialSnapshot), before.registry)
    assert.equal(await exists(root, writerClaimPath()), false)
    assert.equal((await registryEvents(root)).length, 2)

    const transactionRoot = transactionRootFor(result.registry.transactionId)
    assert.equal(await exists(root, `${transactionRoot}/current.staged.json`), true)
    assert.equal(await exists(root, `${transactionRoot}/registry-event.staged.jsonl`), true)
    assert.equal(await exists(root, `${transactionRoot}/dependency-manifest.json`), true)
    const committed = await readJson(root, `${transactionRoot}/transaction.json`)
    assert.equal(committed.status, "committed")
    assert.equal(committed.dependencyVerification.status, "verified")
  })
})

test("ready task control metadata requires an executable next machine action", async () => {
  await withFixture(async ({ advance }) => {
    await assert.rejects(
      advanceCurrentExecutionRegistry({
        ...advance,
        taskGoal: "Adjudicate a bound Stage4 failure without restarting training.",
        priority: 1,
        queueStatus: "ready",
        nextMachineAction: null,
        _testHooks: hooks(),
      }),
      /registry_ready_task_next_machine_action_missing/,
    )
  })
})

test("terminal evidence accepts every formal terminal execution state", async (context) => {
  for (const executionState of ["completed", "failed_closed", "blocked_policy_boundary"]) {
    await context.test(executionState, async () => {
      await withFixture(async ({ root, advance }) => {
        const terminal = await readJson(root, advance.terminalEvidencePath)
        terminal.executionState = executionState
        await writeJson(root, advance.terminalEvidencePath, terminal)
        const result = await advanceCurrentExecutionRegistry({
          ...advance,
          _testHooks: hooks(),
        })
        assert.equal(result.ok, true)
        assert.equal(result.currentTaskTerminal.executionState, executionState)
      })
    })
  }
  await context.test("nonterminal state rejected", async () => {
    await withFixture(async ({ root, advance }) => {
      const terminal = await readJson(root, advance.terminalEvidencePath)
      terminal.executionState = "executing"
      await writeJson(root, advance.terminalEvidencePath, terminal)
      await assert.rejects(
        advanceCurrentExecutionRegistry({ ...advance, _testHooks: hooks() }),
        /advanced_terminal_not_completed/,
      )
    })
  })
})

test("active execution is published only with bound lock, live heartbeat and program lineage", async () => {
  await withFixture(async ({ root, advance }) => {
    const activeExecution = await createActiveExecution(root, {
      ...advance,
      executionState: "preflight",
    })
    const result = await advanceCurrentExecutionRegistry({
      ...advance,
      executionState: "preflight",
      activity: "preflight",
      queueStatus: "running",
      nextMachineAction: null,
      activeExecution,
      _testHooks: hooks(),
    })
    assert.equal(result.ok, true)
    assert.deepEqual(result.registry.activeExecution, activeExecution)
    assert.equal(result.registry.queueStatus, "running")

    const heartbeat = await readJson(root, activeExecution.heartbeat.path)
    heartbeat.heartbeatAtUtc = new Date(Date.now() - 61_000).toISOString()
    await writeJson(root, activeExecution.heartbeat.path, heartbeat)
    const stale = await readCurrentExecutionRegistry(root)
    assert.equal(stale.ok, false)
    assert.equal(stale.errorCode, "registry_active_execution_heartbeat_expired")
  })
})

test("active execution rejects identity, path, process, lineage and TTL defects", async (context) => {
  const cases = [
    ["capability mismatch", async ({ activeExecution }) => {
      activeExecution.capabilityVersion = "different-capability"
    }, /registry_active_execution_capability_mismatch/],
    ["package mismatch", async ({ activeExecution }) => {
      activeExecution.packageId = "different-package"
    }, /registry_active_execution_package_mismatch/],
    ["run mismatch", async ({ activeExecution }) => {
      activeExecution.runId = "different-run"
    }, /registry_active_execution_run_mismatch/],
    ["absolute lock path", async ({ root, activeExecution }) => {
      activeExecution.lock.path = absolute(root, activeExecution.lock.path)
    }, /absolute_path_forbidden/],
    ["parent heartbeat path", async ({ activeExecution }) => {
      activeExecution.heartbeat.path = "../outside-heartbeat.json"
    }, /parent_path_forbidden/],
    ["invalid process id", async ({ activeExecution }) => {
      activeExecution.processId = 0
    }, /registry_active_execution_pid_invalid/],
    ["active process start mismatch", async ({ activeExecution }) => {
      activeExecution.processStartIdentity = "different-process-start"
    }, /registry_active_execution_process_start_identity_mismatch/],
    ["blank process start", async ({ activeExecution }) => {
      activeExecution.processStartIdentity = " "
    }, /registry_active_execution_process_start_invalid/],
    ["process start mismatch", async ({ root, activeExecution }) => {
      const heartbeat = await readJson(root, activeExecution.heartbeat.path)
      heartbeat.processStartIdentity = "different-process-start"
      await writeJson(root, activeExecution.heartbeat.path, heartbeat)
    }, /registry_active_execution_heartbeat_process_start_mismatch/],
    ["program lineage hash mismatch", async ({ root, activeExecution }) => {
      await appendFileAt(root, activeExecution.programLineage.runner.path, "// tampered\n")
    }, /registry_active_execution_program_runner_hash_mismatch/],
    ["absolute program lineage path", async ({ root, activeExecution }) => {
      activeExecution.programLineage.runner.path = absolute(root, activeExecution.programLineage.runner.path)
    }, /absolute_path_forbidden/],
    ["invalid heartbeat TTL", async ({ activeExecution }) => {
      activeExecution.heartbeat.ttlSeconds = 0
    }, /registry_active_execution_heartbeat_ttl_invalid/],
    ["lock identity mismatch", async ({ root, activeExecution }) => {
      const lock = await readJson(root, activeExecution.lock.path)
      lock.runId = "different-run"
      await writeJson(root, activeExecution.lock.path, lock)
      activeExecution.lock.sha256 = await sha256File(root, activeExecution.lock.path)
    }, /registry_active_execution_lock_run_mismatch/],
  ]
  for (const [name, mutate, expected] of cases) {
    await context.test(name, async () => {
      await withFixture(async ({ root, advance }) => {
        const activeExecution = await createActiveExecution(root, {
          ...advance,
          executionState: "preflight",
        })
        await mutate({ root, advance, activeExecution })
        await assert.rejects(
          advanceCurrentExecutionRegistry({
            ...advance,
            executionState: "preflight",
            activity: "preflight",
            queueStatus: "running",
            nextMachineAction: null,
            activeExecution,
            _testHooks: hooks(),
          }),
          expected,
        )
      })
    })
  }
})

test("finalization rechecks mutable heartbeat freshness before current publication", async () => {
  await withFixture(async ({ root, advance }) => {
    const activeExecution = await createActiveExecution(root, {
      ...advance,
      executionState: "preflight",
    })
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      executionState: "preflight",
      activity: "preflight",
      queueStatus: "running",
      nextMachineAction: null,
      activeExecution,
      _testHooks: hooks(),
    })
    const heartbeat = await readJson(root, activeExecution.heartbeat.path)
    heartbeat.heartbeatAtUtc = new Date(Date.now() - 61_000).toISOString()
    await writeJson(root, activeExecution.heartbeat.path, heartbeat)
    await assert.rejects(
      finalizePreparedCurrentExecutionRegistryAdvance({
        projectRoot: root,
        transactionId: prepared.transactionId,
        _testHooks: hooks(),
      }),
      /registry_active_execution_heartbeat_expired/,
    )
    const current = await readCurrentExecutionRegistry(root)
    assert.equal(current.registry.registryRevision, 1)
  })
})

registerExpiredExecutionRecoveryTests()

test("prepare is private: reader remains on the old current and no implicit recovery occurs", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      _testHooks: hooks(),
    })
    const during = await readCurrentExecutionRegistry(root)
    assert.equal(during.ok, true)
    assert.equal(during.registrySha256, before.registrySha256)
    assert.equal(during.registry.registryRevision, 1)
    assert.equal(await exists(root, writerClaimPath()), true)
    assert.equal(
      sqliteTransactionStatus(root, prepared.transactionId),
      "prepared",
    )

    const published = await finalizePreparedCurrentExecutionRegistryAdvance({
      projectRoot: root,
      transactionId: prepared.transactionId,
      _testHooks: hooks(),
    })
    assert.equal(published.registry.registryRevision, 2)
  })
})

test("global writer claim admits one concurrent writer and rejects the loser", async () => {
  await withFixture(async ({ root, advance }) => {
    const outcomes = await Promise.allSettled([
      prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() }),
      prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() }),
    ])
    assert.equal(outcomes.filter((item) => item.status === "fulfilled").length, 1)
    const loser = outcomes.find((item) => item.status === "rejected")
    assert.match(String(loser.reason?.message), /registry_global_writer_claim_conflict/)
    const winner = outcomes.find((item) => item.status === "fulfilled").value
    await finalizePreparedCurrentExecutionRegistryAdvance({
      projectRoot: root,
      transactionId: winner.transactionId,
      _testHooks: hooks(),
    })
  })
})

test("database begin, insert and commit failures abort preparation and release the writer claim", async (context) => {
  for (const faultPoint of [
    "before_prepare_database_begin",
    "after_prepare_transaction_insert",
    "before_prepare_database_commit",
  ]) {
    await context.test(faultPoint, async () => {
      await withFixture(async ({ root, advance }) => {
        const before = await readCurrentExecutionRegistry(root)
        let failedTransactionId = null
        await assert.rejects(
          prepareCurrentExecutionRegistryAdvance({
            ...advance,
            _testHooks: hooks({
              failAt: faultPoint,
              observe(_point, detail) {
                failedTransactionId = detail.transactionId
              },
            }),
          }),
          new RegExp(`injected_${faultPoint}`),
        )
        assert.match(
          failedTransactionId,
          /^current-execution-registry-advance-/u,
        )
        assert.equal(await exists(root, writerClaimPath()), false)
        assert.equal(sqliteTransactionStatus(root, failedTransactionId), undefined)
        const aborted = await readJson(
          root,
          `${transactionRootFor(failedTransactionId)}/transaction.aborted.json`,
        )
        assert.equal(aborted.status, "aborted_before_durable_prepare")
        assert.equal(aborted.errorCode, `injected_${faultPoint}`)
        const unchanged = await readCurrentExecutionRegistry(root)
        assert.equal(unchanged.registrySha256, before.registrySha256)

        const retry = await advanceCurrentExecutionRegistry({
          ...advance,
          _testHooks: hooks(),
        })
        assert.equal(retry.registry.registryRevision, 2)
      })
    })
  }
})

test("explicit recovery rejects an active writer and accepts a dead writer", async () => {
  await withFixture(async ({ root, advance }) => {
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      _testHooks: hooks(),
    })
    await assert.rejects(
      recoverPreparedCurrentExecutionRegistryAdvance({
        projectRoot: root,
        transactionId: prepared.transactionId,
        _testHooks: hooks({ probe: "active" }),
      }),
      /registry_writer_claim_active/,
    )
    const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({
      projectRoot: root,
      transactionId: prepared.transactionId,
      _testHooks: hooks({ probe: "dead" }),
    })
    assert.equal(recovered.registry.registryRevision, 2)
    assert.equal(await exists(root, writerClaimPath()), false)
  })
})

test("indeterminate claim liveness fails closed without publishing", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      _testHooks: hooks(),
    })
    await assert.rejects(
      recoverPreparedCurrentExecutionRegistryAdvance({
        projectRoot: root,
        transactionId: prepared.transactionId,
        _testHooks: hooks({ probe: "indeterminate" }),
      }),
      /registry_writer_claim_liveness_indeterminate/,
    )
    const after = await readCurrentExecutionRegistry(root)
    assert.equal(after.registrySha256, before.registrySha256)
  })
})

test("power loss after SQLite commit recovers while current.json remains the final marker", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      _testHooks: hooks(),
    })
    await assert.rejects(
      finalizePreparedCurrentExecutionRegistryAdvance({
        projectRoot: root,
        transactionId: prepared.transactionId,
        _testHooks: hooks({ failAt: "after_database_committed" }),
      }),
      /injected_after_database_committed/,
    )
    assert.equal(sqliteTransactionStatus(root, prepared.transactionId), "committed")
    const interrupted = await readCurrentExecutionRegistry(root)
    assert.equal(interrupted.ok, false)
    assert.equal(interrupted.status, "unknown_or_stale")
    assert.equal(interrupted.errorCode, "registry_current_behind_committed_revision")
    assert.equal(await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH), before.registrySha256)

    const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({
      projectRoot: root,
      transactionId: prepared.transactionId,
      _testHooks: hooks({ probe: "dead" }),
    })
    assert.equal(recovered.registry.registryRevision, 2)
  })
})

test("power loss after current publish only completes bookkeeping and releases the claim", async () => {
  await withFixture(async ({ root, advance }) => {
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      _testHooks: hooks(),
    })
    await assert.rejects(
      finalizePreparedCurrentExecutionRegistryAdvance({
        projectRoot: root,
        transactionId: prepared.transactionId,
        _testHooks: hooks({ failAt: "after_current_publish" }),
      }),
      /injected_after_current_publish/,
    )
    const visible = await readCurrentExecutionRegistry(root)
    assert.equal(visible.ok, true)
    assert.equal(visible.registry.registryRevision, 2)
    assert.equal(await exists(root, writerClaimPath()), true)

    const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({
      projectRoot: root,
      transactionId: prepared.transactionId,
      _testHooks: hooks({ probe: "dead" }),
    })
    assert.equal(recovered.registrySha256, visible.registrySha256)
    assert.equal(await exists(root, writerClaimPath()), false)
    assert.equal(
      (await registryEvents(root)).filter(
        (event) => event.transactionId === prepared.transactionId,
      ).length,
      1,
    )
  })
})

test("recovery repairs a partial registry JSONL event atomically", async () => {
  await withFixture(async ({ root, advance }) => {
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      _testHooks: hooks(),
    })
    const staged = await readFileAt(
      root,
      `${prepared.transactionRoot}/registry-event.staged.jsonl`,
    )
    await appendFileAt(root, eventsPath(), staged.subarray(0, 31))
    const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({
      projectRoot: root,
      transactionId: prepared.transactionId,
      _testHooks: hooks({ probe: "dead" }),
    })
    assert.equal(recovered.registry.registryRevision, 2)
    assert.equal(
      (await registryEvents(root)).filter(
        (event) => event.transactionId === prepared.transactionId,
      ).length,
      1,
    )
  })
})

test("recovery accepts an already complete event and removes a matching duplicate fragment", async () => {
  await withFixture(async ({ root, advance }) => {
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      _testHooks: hooks(),
    })
    const staged = await readFileAt(
      root,
      `${prepared.transactionRoot}/registry-event.staged.jsonl`,
    )
    await appendFileAt(root, eventsPath(), staged)
    await appendFileAt(root, eventsPath(), staged.subarray(0, 19))
    const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({
      projectRoot: root,
      transactionId: prepared.transactionId,
      _testHooks: hooks({ probe: "dead" }),
    })
    assert.equal(recovered.registry.registryRevision, 2)
    assert.equal(
      (await registryEvents(root)).filter(
        (event) => event.transactionId === prepared.transactionId,
      ).length,
      1,
    )
  })
})

test("staged bytes are rehashed during recovery and tampering fails closed", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      _testHooks: hooks(),
    })
    await appendFileAt(root, `${prepared.transactionRoot}/current.staged.json`, " ")
    await assert.rejects(
      recoverPreparedCurrentExecutionRegistryAdvance({
        projectRoot: root,
        transactionId: prepared.transactionId,
        _testHooks: hooks({ probe: "dead" }),
      }),
      /registry_staged_current_hash_mismatch/,
    )
    const after = await readCurrentExecutionRegistry(root)
    assert.equal(after.registrySha256, before.registrySha256)
  })
})

test("incomplete external dependencies block publication", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const dependency = await createExternalDependencies(root, {
      outerState: "artifacts_staged",
    })
    const prepared = await prepareCurrentExecutionRegistryAdvance({
      ...advance,
      dependencyManifest: dependency.manifest,
      _testHooks: hooks(),
    })
    await assert.rejects(
      finalizePreparedCurrentExecutionRegistryAdvance({
        projectRoot: root,
        transactionId: prepared.transactionId,
        _testHooks: hooks(),
      }),
      /registry_dependency_outer_journal_incomplete/,
    )
    const after = await readCurrentExecutionRegistry(root)
    assert.equal(after.registrySha256, before.registrySha256)
    assert.equal(sqliteTransactionStatus(root, prepared.transactionId), "prepared")
  })
})

test("complete external receipt, plan, event, latest and SQLite catalog are read back before publish", async () => {
  await withFixture(async ({ root, advance }) => {
    const dependency = await createExternalDependencies(root, {
      outerState: "event_committed",
    })
    const result = await advanceCurrentExecutionRegistry({
      ...advance,
      dependencyManifest: dependency.manifest,
      _testHooks: hooks(),
    })
    assert.equal(result.registry.registryRevision, 2)
    const committed = await readJson(
      root,
      `${transactionRootFor(result.registry.transactionId)}/transaction.json`,
    )
    assert.equal(committed.dependencyVerification.mode, "external")
    assert.equal(
      committed.dependencyVerification.programEventId,
      dependency.event.id,
    )
  })
})

test("external dependency outer journal bytes are immutable at registry commit", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const dependency = await createExternalDependencies(root, {
      outerState: "event_committed",
    })
    await appendFileAt(root, dependency.manifest.outerJournal.path, " ")
    await assert.rejects(
      advanceCurrentExecutionRegistry({
        ...advance,
        dependencyManifest: dependency.manifest,
        _testHooks: hooks(),
      }),
      /registry_dependency_outer_journal_hash_mismatch/,
    )
    const after = await readCurrentExecutionRegistry(root)
    assert.equal(after.registrySha256, before.registrySha256)
  })
})

test("external dependency outer journal operation identity is immutable", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const dependency = await createExternalDependencies(root, {
      outerState: "event_committed",
    })
    await writeJson(root, dependency.manifest.outerJournal.path, {
      schemaVersion: "fixture-outer-journal-v1",
      operationId: "fixture-registry-dependency-operation-replaced",
      state: "event_committed",
    })
    dependency.manifest.outerJournal.sha256 = await sha256File(
      root,
      dependency.manifest.outerJournal.path,
    )
    await assert.rejects(
      advanceCurrentExecutionRegistry({
        ...advance,
        dependencyManifest: dependency.manifest,
        _testHooks: hooks(),
      }),
      /registry_dependency_outer_journal_operation_mismatch/,
    )
    const after = await readCurrentExecutionRegistry(root)
    assert.equal(after.registrySha256, before.registrySha256)
  })
})

test("external dependency outer journal hash and operation are mandatory", async () => {
  for (const missingField of ["sha256", "operationId"]) {
    await withFixture(async ({ root, advance }) => {
      const dependency = await createExternalDependencies(root, {
        outerState: "event_committed",
      })
      delete dependency.manifest.outerJournal[missingField]
      await assert.rejects(
        advanceCurrentExecutionRegistry({
          ...advance,
          dependencyManifest: dependency.manifest,
          _testHooks: hooks(),
        }),
        new RegExp(`registry_dependency_outer_journal_${missingField === "sha256" ? "hash" : "operation"}_missing`),
      )
    })
  }
})

test("retired dependency-input manifests are rejected before registry preparation", async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    await assert.rejects(
      advanceCurrentExecutionRegistry({
        ...advance,
        dependencyManifest: {
          schemaVersion: "ai-painter-current-execution-dependency-input-v1",
          entries: [],
        },
        _testHooks: hooks(),
      }),
      /registry_dependency_manifest_schema_invalid/,
    )
    const after = await readCurrentExecutionRegistry(root)
    assert.equal(after.registrySha256, before.registrySha256)
    assert.equal((await registryEvents(root)).length, 1)
  })
})

registerRegistryPublicationTests()

test("registry public read: keeps the query error code when connection close also fails", async (context) => {
  await withFixture(async ({ root }) => {
    const before = await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH)
    const primary = Object.freeze(new Error("fixture_readonly_original_failure")), cleanup = new Error("fixture_readonly_close_failure")
    const originalClose = DatabaseSync.prototype.close
    let closes = 0
    context.mock.method(DatabaseSync.prototype, "prepare", () => { throw primary })
    context.mock.method(DatabaseSync.prototype, "close", function () {
      closes++; originalClose.call(this); throw cleanup
    })
    try {
      const result = await readCurrentExecutionRegistry(root)
      assert.equal(result.ok, false)
      assert.equal(result.errorCode, primary.message)
      assert.equal(result.registry, null)
      assert.equal(closes, 1)
    } finally { context.mock.restoreAll() }
    assert.equal(await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH), before)
    const reopened = await readCurrentExecutionRegistry(root)
    assert.equal(reopened.ok, true)
    assert.equal(reopened.registrySha256, before)
  })
})

for (const blockAbort of [false, true]) test(`registry prepare cleanup: retains original and real cleanup failures, blockAbort=${blockAbort}`, async () => {
  await withFixture(async ({ root, advance }) => {
    const before = await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH)
    const primary = Object.freeze(new Error("fixture_outer_prepare_failed"))
    let transactionId, foreignClaimBytes
    await assert.rejects(prepareCurrentExecutionRegistryAdvance({ ...advance,
      _testHooks: hooks({ observe(point, detail) {
        if (point !== "before_prepare_database_begin") return
        transactionId = detail.transactionId
        const claimPath = absolute(root, writerClaimPath()), claim = JSON.parse(readFileSync(claimPath, "utf8"))
        foreignClaimBytes = JSON.stringify({ ...claim, transactionId: `${transactionId}-foreign` })
        writeFileSync(claimPath, foreignClaimBytes)
        if (blockAbort) mkdirSync(absolute(root, `${transactionRootFor(transactionId)}/transaction.aborted.json`))
        throw primary
      } }),
    }), error => {
      assert(error instanceof AggregateError)
      assert.equal(error.cause, primary)
      assert.equal(error.message, primary.message)
      assert.equal(error.errors[0], primary)
      assert.equal(error.errors.length, blockAbort ? 3 : 2)
      if (blockAbort) assert.equal(error.errors[1].code, "EISDIR")
      assert.equal(error.errors.at(-1).message, "registry_writer_claim_transaction_mismatch")
      return true
    })
    assert.equal(await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH), before)
    assert.equal(await readFile(absolute(root, writerClaimPath()), "utf8"), foreignClaimBytes)
    assert.equal(sqliteTransactionStatus(root, transactionId), undefined)
    assert.equal(await exists(root, `${transactionRootFor(transactionId)}/transaction.pending.json`), true)
    if (!blockAbort) {
      const aborted = await readJson(root, `${transactionRootFor(transactionId)}/transaction.aborted.json`)
      assert.equal(aborted.status, "aborted_before_durable_prepare")
      assert.equal(aborted.errorCode, primary.message)
    }
  })
})

for (const stage of ["prepare", "finalize"]) {
  for (const phase of ["query", "commit"]) {
    test(`registry ${stage}: retains ${phase}, rollback and close failures and recovers without false publication`, async (context) => {
      await withFixture(async ({ root, advance }) => {
        const before = await readCurrentExecutionRegistry(root)
        const prepared = stage === "finalize"
          ? await prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() }) : null
        let transactionId = prepared?.transactionId ?? null
        let armed = false, closes = 0, rollbacks = 0
        const targets = new WeakSet()
        const primary = Object.freeze(new Error(`fixture_registry_${phase}_failed`))
        const rollback = new Error("fixture registry rollback failed"), cleanup = new Error("fixture registry close failed")
        const originalExec = DatabaseSync.prototype.exec, originalPrepare = DatabaseSync.prototype.prepare
        const originalClose = DatabaseSync.prototype.close
        const faultHooks = hooks({ observe(point, detail) {
          if (detail?.transactionId) transactionId = detail.transactionId
          if (point === (stage === "prepare" ? "before_prepare_database_begin" : "after_registry_event_committed")) armed = true
        } })
        context.mock.method(DatabaseSync.prototype, "exec", function (sql) {
          if (armed && sql === "BEGIN IMMEDIATE") { targets.add(this); armed = false }
          if (targets.has(this)) {
            if (sql === "ROLLBACK") { rollbacks++; throw rollback }
            if (phase === "commit" && sql === "COMMIT") throw primary
          }
          return originalExec.call(this, sql)
        })
        context.mock.method(DatabaseSync.prototype, "prepare", function (sql) {
          if (targets.has(this) && phase === "query") throw primary
          return originalPrepare.call(this, sql)
        })
        context.mock.method(DatabaseSync.prototype, "close", function () {
          originalClose.call(this)
          if (targets.has(this)) { closes++; throw cleanup }
        })
        try {
          await assert.rejects(stage === "prepare"
            ? prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: faultHooks })
            : finalizePreparedCurrentExecutionRegistryAdvance({ projectRoot: root, transactionId, _testHooks: faultHooks }),
          error => error instanceof AggregateError && error.cause === primary &&
            error.errors.length === 3 && error.errors[0] === primary && error.errors[1] === rollback && error.errors[2] === cleanup)
          assert.equal(closes, 1)
          assert.equal(rollbacks, 1)
        } finally { context.mock.restoreAll() }
        const after = await readCurrentExecutionRegistry(root)
        assert.equal(await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH), before.registrySha256)
        if (stage === "prepare") {
          assert.equal(after.ok, true)
          assert.equal(after.registrySha256, before.registrySha256)
        } else {
          // An event published ahead of current must remain unavailable until recovery.
          assert.equal(after.ok, false)
          assert.equal(after.errorCode, "registry_current_behind_published_event")
          assert.equal(after.registry, null)
        }
        assert.equal(sqliteTransactionStatus(root, transactionId), stage === "prepare" ? undefined : "prepared")
        if (stage === "prepare") {
          assert.equal(await exists(root, writerClaimPath()), false)
          const aborted = await readJson(root, `${transactionRootFor(transactionId)}/transaction.aborted.json`)
          assert.equal(aborted.status, "aborted_before_durable_prepare")
          assert.equal(aborted.errorCode, primary.message)
          const retry = await advanceCurrentExecutionRegistry({ ...advance, _testHooks: hooks() })
          assert.equal(retry.ok, true)
          assert.equal(retry.registry.registryRevision, 2)
        } else {
          assert.equal(await exists(root, writerClaimPath()), true)
          assert.equal(await exists(root, `${transactionRootFor(transactionId)}/transaction.pending.json`), true)
          const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({
            projectRoot: root, transactionId, _testHooks: hooks({ probe: "dead" }),
          })
          assert.equal(recovered.ok, true)
          assert.equal(recovered.registry.registryRevision, 2)
          assert.equal(sqliteTransactionStatus(root, transactionId), "committed")
        }
      })
    })
  }
}

async function interruptRegistryRecord(context, matchesTarget, operation) {
  const primary = Object.assign(new Error("record write interrupted"), { code: "EIO" })
  const originalWrite = fsPromises.writeFile.bind(fsPromises)
  const originalOpen = fsPromises.open.bind(fsPromises)
  let targetName
  let observedPartial = false
  let hits = 0
  const interrupt = async (file, write) => {
    targetName = String(file).replace(/\.tmp-\d+-[0-9a-f-]+$/iu, "")
    await write(Buffer.from("{"))
    observedPartial = existsSync(targetName)
    hits += 1
    throw primary
  }
  const writeMock = context.mock.method(fsPromises, "writeFile", (file, bytes, options) =>
    matchesTarget(String(file)) ? interrupt(file, part => originalWrite(file, part, options)) : originalWrite(file, bytes, options))
  const openMock = context.mock.method(fsPromises, "open", async (file, flags, ...rest) => {
    const handle = await originalOpen(file, flags, ...rest)
    if (matchesTarget(String(file)) && flags === "wx") {
      const realWrite = handle.writeFile.bind(handle)
      context.mock.method(handle, "writeFile", () => interrupt(file, realWrite))
    }
    return handle
  })
  syncBuiltinESMExports()
  try {
    await assert.rejects(operation, error => error === primary)
  } finally {
    writeMock.mock.restore()
    openMock.mock.restore()
    syncBuiltinESMExports()
  }
  assert.equal(hits, 1)
  assert.equal(observedPartial, false, "readers saw a partial transaction record")
  await assert.rejects(fsPromises.stat(targetName), { code: "ENOENT" })
}

test("interrupted writer claim leaves the previous revision available for retry", async (context) => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    const finalName = absolute(root, writerClaimPath())
    await interruptRegistryRecord(context, file => file === finalName || file.startsWith(finalName + ".tmp-"),
      () => prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() }))
    assert.equal(await exists(root, writerClaimPath()), false)
    const after = await readCurrentExecutionRegistry(root)
    assert.equal(after.ok, true)
    assert.equal(after.registrySha256, before.registrySha256)
    assert.equal((await registryEvents(root)).length, 1)
    const retry = await advanceCurrentExecutionRegistry({ ...advance, _testHooks: hooks() })
    assert.equal(retry.ok, true)
    assert.equal(retry.registry.registryRevision, 2)
  })
})

test("interrupted committed record can recover the same transaction exactly once", async context => {
  await withFixture(async ({ root, advance }) => {
    const prepared = await prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() })
    const transactionId = prepared.transactionId
    const finalName = absolute(root, transactionRootFor(transactionId) + "/transaction.json")
    await interruptRegistryRecord(context, file => file === finalName || file.startsWith(finalName + ".tmp-"),
      () => finalizePreparedCurrentExecutionRegistryAdvance({ projectRoot: root, transactionId, _testHooks: hooks() }))
    assert.equal(sqliteTransactionStatus(root, transactionId), "committed")
    const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({
      projectRoot: root, transactionId, _testHooks: hooks({ probe: "dead" }),
    })
    assert.equal(recovered.ok, true)
    assert.equal(recovered.registry.transactionId, transactionId)
    assert.equal(recovered.registry.registryRevision, 2)
    const events = await registryEvents(root)
    assert.equal(events.filter(event => event.transactionId === transactionId).length, 1)
    assert.equal(await exists(root, writerClaimPath()), false)
  })
})

test("interrupted staged bytes leave no public fragment and permit a fresh transaction", async context => {
  await withFixture(async ({ root, advance }) => {
    const before = await readCurrentExecutionRegistry(root)
    await interruptRegistryRecord(context, file => /[\\/]current\.staged\.json(?:\.tmp-|$)/u.test(file),
      () => prepareCurrentExecutionRegistryAdvance({ ...advance, _testHooks: hooks() }))
    assert.equal(await exists(root, writerClaimPath()), false)
    assert.equal((await readCurrentExecutionRegistry(root)).registrySha256, before.registrySha256)
    assert.equal((await registryEvents(root)).length, 1)
    const retried = await advanceCurrentExecutionRegistry({ ...advance, _testHooks: hooks() })
    assert.equal(retried.ok, true)
    assert.equal(retried.registry.registryRevision, 2)
  })
})
