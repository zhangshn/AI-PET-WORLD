import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import { bind, boundJson, inside, writeExclusive } from "./ai-painter-mvp256-dry-v24-execution-evidence.mjs"

export const BOUNDED_SUPERVISOR_PROGRAMS = Object.freeze({
  boundedSupervisor: "scripts/lib/mvp256-bounded-supervisor.mjs",
  executionEvidence: "scripts/lib/ai-painter-mvp256-dry-v24-execution-evidence.mjs",
  atomicPublisher: "scripts/lib/atomic-file-publication.mjs",
})

const executeFile = promisify(execFile)

export function createSupervisorCommand(maxBuffer, { includeScriptsDirectory = true } = {}) {
  return ({ file, args, root, timeout, signal }) => executeFile(file, args, {
    cwd: root, windowsHide: true, timeout, signal, maxBuffer, encoding: "utf8",
    env: {
      ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUNBUFFERED: "1",
      PYTHONDONTWRITEBYTECODE: "1", OMP_NUM_THREADS: "2", MKL_NUM_THREADS: "2",
      PYTHONPATH: includeScriptsDirectory
        ? [path.join(root, "ml/ai-painter/src"), path.join(root, "ml/ai-painter/scripts")].join(path.delimiter)
        : path.join(root, "ml/ai-painter/src"),
    },
  })
}

export function createSupervisorPreflight({ defaultRoot, defaultRegistry, defaultCommand,
  capabilityVersion, policyPath, pythonPath, workerPath, qualifierPath, validatePolicy, collectProgramBindings }) {
  return async function preflight({ projectRoot = defaultRoot, registry = defaultRegistry, command = defaultCommand } = {}) {
    const root = fs.realpathSync(projectRoot)
    const policyBinding = bind(root, policyPath)
    const policy = boundJson(root, policyBinding)
    const parent = boundJson(root, policy.predecessorCandidate)
    validatePolicy({ root, policy, policyBinding, parent, proposal: null })

    const programBindings = await collectProgramBindings(root, command)
    assert.deepEqual(programBindings, policy.programBindings)
    const current = await registry.read(root)
    assert.equal(current.ok, true, current.errorCode ?? "current registry invalid")
    assert.equal(current.registry.activeExecution, null, "another managed execution is active")

    const file = inside(root, pythonPath)
    const worker = JSON.parse((await command({ file, args: ["-B", inside(root, workerPath), "--cpu-preflight"],
      root, timeout: 120_000 })).stdout)
    assert.equal(worker.status, "cpu_preflight_passed_training_not_started")
    assert.equal(worker.capabilityVersion, capabilityVersion)
    assert.equal(worker.gpuInitialized, false)
    assert.equal(worker.trainingStarted, false)
    const qualifier = JSON.parse((await command({ file, args: ["-B", inside(root, qualifierPath)],
      root, timeout: 120_000 })).stdout)
    assert.equal(qualifier.status, "cpu_preflight_only_gpu_not_initialized")
    assert.equal(qualifier.trainingStarted, false)
    assert.equal(qualifier.optimizerSteps, 0)
    return { root, policy, policyBinding, proposal: null, parent, programBindings,
      registryRevision: current.registry.registryRevision, registrySha256: current.registrySha256 }
  }
}

export function createSupervisorTransition({ capabilityVersion, taskKind, taskGoal, failureMessage }) {
  return async function advance(registry, root, { runId, packageId, outputRoot, evidence,
    activeExecution, activity, state, latestTrainingTerminal = null }) {
    const current = await registry.read(root)
    assert.equal(current.ok, true, current.errorCode ?? "current registry invalid")
    if (activeExecution) assert.equal(current.registry.activeExecution, null)
    else if (current.registry.activeExecution) assert.equal(current.registry.activeExecution.runId, runId)

    const phase = activeExecution ? "begin" : state === "completed" ? "training-complete" : "training-failed"
    const capsule = writeExclusive(root, `${outputRoot}/${phase}-capsule.json`, {
      schemaVersion: "ai-painter-local-task-capsule-v1", taskId: runId,
      integrity: { status: "verified" }, evidence: [{ ...evidence, kind: taskKind, sha256Verified: true }],
    })
    const result = await registry.advance({ projectRoot: root, capabilityVersion, packageId, taskId: runId,
      taskKind, taskGoal, priority: 5, queueStatus: activeExecution ? "running" : state,
      nextMachineAction: null, queuedAtUtc: new Date().toISOString(), runId, lifecycleStage: "dry_single_world_256x192",
      executionState: state, activity, taskCapsulePath: capsule.path, terminalEvidencePath: evidence.path, activeExecution,
      ...(latestTrainingTerminal ? { latestTrainingTerminal } : {}),
      expectedPreviousRegistryRevision: current.registry.registryRevision, expectedPreviousRegistrySha256: current.registrySha256,
    })
    assert.equal(result.ok, true, failureMessage)
    return result
  }
}

export function collectFailureDiagnostics({ root, outputRoot, runId, packageId, capabilityVersion, capture = false }) {
  const available = {}, records = {}, diagnosticErrors = []
  const files = { workerTerminal: "phase-terminal.json", progress: "progress.json",
    ...(capture ? { captureStarted: "failure-capture-started.json" } : {}), gpuFailure: "zero-update-gpu-qualification-failure.json" }
  for (const [name, filename] of Object.entries(files)) {
    const logical = path.posix.join(outputRoot, filename)
    try {
      const target = fs.lstatSync(inside(root, logical), { throwIfNoEntry: false })
      if (!target) continue
      assert.ok(target.isFile(), "diagnostic is not a regular file: " + logical)
      const binding = bind(root, logical)
      available[name] = binding
      if (name === "gpuFailure") continue
      const value = boundJson(root, binding)
      assert.equal(value.runId, runId)
      assert.equal(value.packageId, packageId)
      assert.equal(value.capabilityVersion, capabilityVersion)
      records[name] = value
    } catch (secondary) {
      diagnosticErrors.push({ name, binding: available[name] ?? null, path: logical, error: String(secondary.stack ?? secondary) })
    }
  }
  return { available, records, diagnosticErrors }
}
