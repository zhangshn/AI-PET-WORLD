import {
  heartbeatStatusForScript, labelFor, modelRoleForAction, modelRoleForScript,
  outputDirectoriesFor, scriptsFor, type TrainingAction,
} from "./ai-painter-training-actions"
import { spawn } from "node:child_process"
import { appendFile, lstat, mkdir, rename, rmdir, writeFile } from "node:fs/promises"
import { closeSync, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import path from "node:path"
import { startResourceUsageSession } from "./ai-painter-resource-usage"
import { archiveTrainingResult } from "./ai-painter-training-result-archive"
import { tryPromoteTrainingResultToWorldVisual } from "./ai-painter-training-world-promotion"
import {
  aiPainterRuntimeRoot,
  appendTrainingProcessEvent,
  readTrainingControlState,
  readTrainingLogTail,
  trainingControlDir,
  trainingControlLogPath,
  writeTrainingControlState,
  writeTrainingRuntimeHeartbeat,
  type TrainingControlState,
} from "./ai-painter-training-state"

export type { TrainingAction } from "./ai-painter-training-actions"

export { readTrainingControlState, readTrainingLogTail, type TrainingControlState }

let activeRun: Promise<void> | null = null
const preClearArchiveRoot = path.join(/* turbopackIgnore: true */ aiPainterRuntimeRoot, "training-run-history", "pre-clear")
const trainingProcessLockPath = path.join(/* turbopackIgnore: true */ trainingControlDir, "training-process.lock")
const heartbeatIntervalMs = 25_000

export async function startTrainingAction(action: TrainingAction) {
  if (activeRun) {
    throw new Error("已有本地训练任务正在运行，请等待完成。")
  }
  const stateBeforeLock = await readTrainingControlState()
  assertTrainingControlStateAvailable(stateBeforeLock)
  const releaseProcessLock = acquireTrainingProcessLock(action)

  try {
    const persistedState = await readTrainingControlState()
    assertTrainingControlStateAvailable(persistedState)

    await mkdir(trainingControlDir, { recursive: true })
    await writeFile(trainingControlLogPath, "", "utf8")

    const state: TrainingControlState = {
      status: "running",
      action,
      currentStep: "准备执行",
      startedAt: new Date().toISOString(),
      finishedAt: null,
      error: null,
      controllerPid: process.pid,
      childPid: null,
    }

    await writeTrainingControlState(state)
    const resourceSession = await startResourceUsageSession(action)
    await writeTrainingRuntimeHeartbeat({
      status: "dataset_building",
      activeTaskId: resourceSession.sessionId,
      activeAction: action,
      activeModelRole: modelRoleForAction(action),
      activeStep: state.currentStep,
      lastOutputRef: trainingControlLogPath,
    })
    await appendTrainingProcessEvent({
      action,
      runId: resourceSession.sessionId,
      kind: "run_started",
      status: "running",
      title: "Training run started",
      detail: "The local AI Painter controller accepted the training action.",
      currentStep: state.currentStep ?? undefined,
      resourceSessionId: resourceSession.sessionId,
    })
    activeRun = runAction(action, state, resourceSession).finally(() => {
      activeRun = null
      releaseProcessLock()
    })
    return state
  } catch (error) {
    releaseProcessLock()
    throw error
  }
}

function assertTrainingControlStateAvailable(state: TrainingControlState) {
  if (state.status === "corrupted_state" || state.status === "recovery_required") {
    throw new Error("training_control_state_unavailable", { cause: state.error })
  }
  if (state.status === "running" && isProcessAlive(state.childPid)) {
    throw new Error("已有本地训练任务正在运行，请等待完成。")
  }
}

function acquireTrainingProcessLock(action: TrainingAction): () => void {
  mkdirSync(trainingControlDir, { recursive: true })
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let fd: number
    try {
      fd = openSync(trainingProcessLockPath, "wx")
    } catch (error) {
      if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST") throw error
      const lock = readTrainingProcessLock()
      if (attempt === 0 && lock && !isProcessAlive(lock.controllerPid)) {
        assertTrainingProcessLockIdentity(lock.identity)
        unlinkSync(trainingProcessLockPath)
        continue
      }
      throw new Error("已有本地训练任务持有跨进程运行锁，请等待完成。", { cause: error })
    }
    let identity: { ino: bigint; dev: bigint }
    try {
      writeFileSync(fd, JSON.stringify({ controllerPid: process.pid, action, acquiredAt: new Date().toISOString() }), "utf8")
      identity = fstatSync(fd, { bigint: true })
    } catch (error) {
      try { closeSync(fd) } catch { /* Preserve the initialization error and failed lock. */ }
      throw error
    }
    closeSync(fd)
    let released = false
    return () => {
      if (released) return
      assertTrainingProcessLockIdentity(identity)
      unlinkSync(trainingProcessLockPath)
      released = true
    }
  }
  throw new Error("无法获取本地训练跨进程运行锁。")
}

function assertTrainingProcessLockIdentity(identity: { ino: bigint; dev: bigint }) {
  const current = lstatSync(trainingProcessLockPath, { bigint: true })
  if (!current.isFile() || current.isSymbolicLink() || current.ino !== identity.ino || current.dev !== identity.dev) {
    throw new Error("training_process_lock_identity_changed")
  }
}

function readTrainingProcessLock(): { controllerPid: number; identity: { ino: bigint; dev: bigint } } | null {
  try {
    const identity = lstatSync(trainingProcessLockPath, { bigint: true })
    if (!identity.isFile() || identity.isSymbolicLink()) return null
    const value = JSON.parse(readFileSync(trainingProcessLockPath, "utf8"))
    return Number.isSafeInteger(value?.controllerPid) && value.controllerPid > 0 && value.controllerPid <= 2_147_483_647
      ? { controllerPid: value.controllerPid, identity }
      : null
  } catch {
    return null
  }
}

async function runAction(
  action: TrainingAction,
  state: TrainingControlState,
  resourceSession: Awaited<ReturnType<typeof startResourceUsageSession>>,
) {
  const runId = resourceSession.sessionId
  let currentScript: string | null = null
  try {
    await clearOutputs(action)
    for (const script of scriptsFor(action)) {
      currentScript = script
      state.currentStep = labelFor(script)
      await writeTrainingControlState(state)
      await writeTrainingRuntimeHeartbeat({
        status: heartbeatStatusForScript(script),
        activeTaskId: runId,
        activeAction: action,
        activeModelRole: modelRoleForScript(script),
        activeStep: state.currentStep,
        activeScript: script,
        lastOutputRef: trainingControlLogPath,
        childPid: state.childPid,
      })
      await appendFile(trainingControlLogPath, `\n[${new Date().toISOString()}] ${state.currentStep}\n`, "utf8")
      await appendTrainingProcessEvent({
        action,
        runId,
        kind: "step_started",
        status: "running",
        title: "Training step started",
        detail: state.currentStep,
        script,
        currentStep: state.currentStep ?? undefined,
        resourceSessionId: resourceSession.sessionId,
      })
      const childRun = startNpmScript(script)
      state.childPid = childRun.pid
      await writeTrainingControlState(state)
      const writeActiveHeartbeat = () => writeTrainingRuntimeHeartbeat({
        status: heartbeatStatusForScript(script),
        activeTaskId: runId,
        activeAction: action,
        activeModelRole: modelRoleForScript(script),
        activeStep: state.currentStep,
        activeScript: script,
        lastOutputRef: trainingControlLogPath,
        childPid: state.childPid,
      })
      await writeActiveHeartbeat()
      const stopHeartbeat = startPeriodicHeartbeat(writeActiveHeartbeat)
      try {
        await childRun.completion
      } finally {
        await stopHeartbeat()
        state.childPid = null
        await writeTrainingControlState(state)
      }
      await writeTrainingRuntimeHeartbeat({
        status: heartbeatStatusForScript(script),
        activeTaskId: runId,
        activeAction: action,
        activeModelRole: modelRoleForScript(script),
        activeStep: `${state.currentStep} completed`,
        activeScript: script,
        lastOutputRef: trainingControlLogPath,
        childPid: null,
      })
      await appendTrainingProcessEvent({
        action,
        runId,
        kind: "step_completed",
        status: "success",
        title: "Training step completed",
        detail: state.currentStep,
        script,
        currentStep: state.currentStep ?? undefined,
        resourceSessionId: resourceSession.sessionId,
      })
    }
    state.status = "completed"
    await writeTrainingRuntimeHeartbeat({
      status: "completed_round",
      activeTaskId: runId,
      activeAction: action,
      activeModelRole: modelRoleForAction(action),
      activeStep: "completed",
      activeScript: currentScript,
      lastOutputRef: trainingControlLogPath,
    })
    state.currentStep = "全部完成"
    await appendTrainingProcessEvent({
      action,
      runId,
      kind: "run_completed",
      status: "success",
      title: "Training run completed",
      detail: "All local AI Painter scripts finished.",
      currentStep: state.currentStep ?? undefined,
      resourceSessionId: resourceSession.sessionId,
    })
  } catch (error) {
    state.status = "failed"
    await writeTrainingRuntimeHeartbeat({
      status: "blocked",
      activeTaskId: runId,
      activeAction: action,
      activeModelRole: currentScript ? modelRoleForScript(currentScript) : modelRoleForAction(action),
      activeStep: state.currentStep ?? currentScript,
      activeScript: currentScript,
      lastOutputRef: trainingControlLogPath,
    })
    state.error = error instanceof Error ? error.message : "本地任务执行失败"
    if (currentScript) {
      await appendTrainingProcessEvent({
        action,
        runId,
        kind: "step_failed",
        status: "failed",
        title: "Training step failed",
        detail: state.currentStep ?? currentScript,
        script: currentScript,
        currentStep: state.currentStep ?? undefined,
        error: state.error,
        resourceSessionId: resourceSession.sessionId,
      })
    }
    await appendTrainingProcessEvent({
      action,
      runId,
      kind: "run_failed",
      status: "failed",
      title: "Training run failed",
      detail: "The local AI Painter controller stopped this action after an error.",
      currentStep: state.currentStep ?? undefined,
      error: state.error,
      resourceSessionId: resourceSession.sessionId,
    })
    await appendFile(trainingControlLogPath, `\nERROR: ${state.error}\n`, "utf8")
  } finally {
    state.childPid = null
    state.finishedAt = new Date().toISOString()
    await writeTrainingControlState(state)
    await writeTrainingRuntimeHeartbeat({
      status: state.status === "failed" ? "blocked" : "backwriting",
      activeTaskId: runId,
      activeAction: action,
      activeModelRole: currentScript ? modelRoleForScript(currentScript) : modelRoleForAction(action),
      activeStep: "finalizing resource usage, archive, and promotion evidence",
      activeScript: currentScript,
      lastOutputRef: trainingControlLogPath,
    })

    const resourceSummary = await resourceSession.finish({
      status: state.status === "failed" ? "failed" : "completed",
      error: state.error,
    })

    try {
      const archived = await archiveTrainingResult({ action, resourceSummary })
      await appendTrainingProcessEvent({
        action,
        runId,
        kind: archived ? "archive_completed" : "archive_skipped",
        status: archived ? "success" : "info",
        title: archived ? "Training result archived" : "No generated result to archive",
        detail: archived
          ? "Generated rows, summaries, failure data, and resource usage were retained."
          : "Resource usage was retained, but no generated result was found for this action.",
        resourceSessionId: resourceSession.sessionId,
        archiveId: archived?.id,
      })
      await appendFile(
        trainingControlLogPath,
        archived
          ? `\n[${new Date().toISOString()}] 已自动归档训练结果：${archived.id}\n`
          : `\n[${new Date().toISOString()}] 未找到可归档的训练图；资源账本已保存。\n`,
        "utf8",
      )
    } catch (archiveError) {
      await appendTrainingProcessEvent({
        action,
        runId,
        kind: "archive_failed",
        status: "error",
        title: "Training result archive failed",
        detail: "The run finished, but automatic result retention hit an error.",
        error: archiveError instanceof Error ? archiveError.message : "Training result archive failed.",
        resourceSessionId: resourceSession.sessionId,
      })
      const message = archiveError instanceof Error ? archiveError.message : "训练结果自动归档失败"
      await appendFile(trainingControlLogPath, `\n[${new Date().toISOString()}] 训练结果自动归档失败：${message}\n`, "utf8")
    }

    if (state.status !== "failed") {
      try {
        const promotion = await tryPromoteTrainingResultToWorldVisual({ action })
        await appendTrainingProcessEvent({
          action,
          runId,
          kind: "promotion_completed",
          status: promotion.ok ? "success" : promotion.attempted ? "blocked" : "info",
          title: promotion.ok ? "World visual promotion completed" : "World visual promotion not applied",
          detail: `${promotion.status}: ${promotion.message}`,
          resourceSessionId: resourceSession.sessionId,
        })
        await appendFile(
          trainingControlLogPath,
          `\n[${new Date().toISOString()}] 世界视觉自动晋级：${promotion.status}，${promotion.message}\n`,
          "utf8",
        )
      } catch (promotionError) {
        await appendTrainingProcessEvent({
          action,
          runId,
          kind: "promotion_failed",
          status: "error",
          title: "World visual promotion failed",
          detail: "The run finished, but the world visual promotion bridge hit an error.",
          error: promotionError instanceof Error ? promotionError.message : "World visual promotion failed.",
          resourceSessionId: resourceSession.sessionId,
        })
        const message = promotionError instanceof Error ? promotionError.message : "世界视觉自动晋级失败"
        await appendFile(trainingControlLogPath, `\n[${new Date().toISOString()}] 世界视觉自动晋级失败：${message}\n`, "utf8")
      }
    }
    await writeTrainingRuntimeHeartbeat({
      status: state.status === "failed" ? "blocked" : "completed_round",
      activeTaskId: runId,
      activeAction: action,
      activeModelRole: currentScript ? modelRoleForScript(currentScript) : modelRoleForAction(action),
      activeStep: state.currentStep,
      activeScript: currentScript,
      lastOutputRef: trainingControlLogPath,
    })
  }
}

async function clearOutputs(action: TrainingAction) {
  await clear(...outputDirectoriesFor(action))
}

async function clear(...directories: string[]) {
  if (!directories.length) return

  const stamp = new Date().toISOString().replace(/[:.]/g, "-")
  for (const directory of directories) {
    await archivePreviousOutput(directory, stamp)
  }
}

async function archivePreviousOutput(directory: string, stamp: string) {
  // Output names come from the action catalogue and identify direct children of the Runtime.
  if (!/^[a-zA-Z0-9_-]+$/.test(directory) || directory === "training-run-history") {
    throw new Error(`Invalid training output directory: ${directory}`)
  }
  const outputDir = path.join(/* turbopackIgnore: true */ aiPainterRuntimeRoot, directory)
  try {
    const info = await lstat(outputDir)
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new Error(`Expected a training output directory: ${outputDir}`)
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return
    throw error
  }

  for (const ancestor of [path.dirname(preClearArchiveRoot), preClearArchiveRoot]) {
    try {
      await mkdir(ancestor)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    }
    const info = await lstat(ancestor)
    if (!info.isDirectory() || info.isSymbolicLink()) throw new Error(`Invalid training archive directory: ${ancestor}`)
  }
  const container = path.join(preClearArchiveRoot, `${stamp}-${directory}`)
  await mkdir(container)
  const backupDir = path.join(container, directory)
  try {
    await rename(outputDir, backupDir)
  } catch (error) {
    try {
      await rmdir(container)
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], `Could not archive ${outputDir} or clear the empty archive directory`, { cause: error })
    }
    throw error
  }
  await appendFile(
    trainingControlLogPath,
    `\n[${new Date().toISOString()}] preserved previous training output before clear: ${directory} -> ${path.relative(process.cwd(), backupDir)}\n`,
    "utf8",
  )
}

function startNpmScript(script: string) {
  // Invoke the package manager directly so the same controller works on
  // Windows and POSIX hosts without composing a shell command.  npm.cmd is
  // the native Windows shim; npm is the executable on Linux/macOS.
  const command = process.platform === "win32" ? "npm.cmd" : "npm"
  const child = spawn(command, ["run", script], {
    env: process.env,
    windowsHide: true,
  })
  const completion = new Promise<void>((resolve, reject) => {
    child.stdout.on("data", (chunk) => void appendFile(trainingControlLogPath, chunk))
    child.stderr.on("data", (chunk) => void appendFile(trainingControlLogPath, chunk))
    child.once("error", reject)
    child.once("exit", (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${script} exit code: ${code ?? "unknown"}`))
    })
  })
  return { pid: child.pid ?? null, completion }
}

function startPeriodicHeartbeat(writeHeartbeat: () => Promise<unknown>) {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let inFlight: Promise<void> | null = null

  function schedule() {
    timer = setTimeout(() => {
      inFlight = writeHeartbeat()
        .then(() => undefined, () => undefined)
        .finally(() => {
          inFlight = null
          if (!stopped) schedule()
        })
    }, heartbeatIntervalMs)
  }

  schedule()
  return async () => {
    stopped = true
    if (timer) clearTimeout(timer)
    if (inFlight) await inFlight
  }
}

function isProcessAlive(pid: number | null | undefined) {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return false
    throw error
  }
}
