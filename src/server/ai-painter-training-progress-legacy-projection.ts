// Pure legacy progress projections; no IO, scheduling or qualification authority.
import type { readTrainingControlState, readTrainingRuntimeStatus } from "@/server/ai-painter-training-state"

export function buildLiveControlState(
  control: Awaited<ReturnType<typeof readTrainingControlState>>,
  runtimeStatus: Awaited<ReturnType<typeof readTrainingRuntimeStatus>>,
) {
  const observed = {
    ...control,
    liveDetected: false,
    controlFileStatus: control.status,
    runtimeStatus,
  }
  if (control.status === "corrupted_state" || control.status === "recovery_required") {
    return { ...observed, status: "blocked" as const, statusSource: control.status }
  }
  if (control.status === "completed" || control.status === "failed") {
    return { ...observed, statusSource: "training_control" }
  }
  if (runtimeStatus.statusSource === "corrupted_runtime_heartbeat" || runtimeStatus.statusSource === "future_runtime_heartbeat") {
    return { ...observed, status: "blocked" as const, statusSource: runtimeStatus.statusSource }
  }
  if (control.status === "running") {
    const heartbeat = runtimeStatus.heartbeat
    const startedAt = Date.parse(control.startedAt ?? "")
    const heartbeatAt = Date.parse(heartbeat?.timestampUtc ?? "")
    const matched = heartbeat !== null && !runtimeStatus.stale &&
      Boolean(control.action) && heartbeat.activeAction === control.action &&
      Number.isInteger(control.controllerPid) && (control.controllerPid ?? 0) > 0 &&
      heartbeat.controllerPid === control.controllerPid &&
      (control.childPid == null || heartbeat.childPid === control.childPid) &&
      Number.isFinite(startedAt) && Number.isFinite(heartbeatAt) && heartbeatAt >= startedAt
    if (matched && runtimeStatus.status !== "completed_round" && runtimeStatus.status !== "idle") {
      return {
        ...observed,
        status: runtimeStatusIsActive(runtimeStatus.status) ? "running" as const : runtimeStatus.status,
        currentStep: heartbeat.activeStep ?? heartbeat.activeScript ?? labelRuntimeHeartbeatStatus(runtimeStatus.status),
        liveDetected: true,
        statusSource: "runtime_heartbeat",
      }
    }
    return {
      ...observed,
      status: "unknown" as const,
      currentStep: "登记为运行中，但缺少同次运行的有效心跳；当前状态未确认",
      statusSource: "unverified_training_control",
    }
  }
  return { ...observed, statusSource: "training_control" }
}

function runtimeStatusIsActive(status: Awaited<ReturnType<typeof readTrainingRuntimeStatus>>["status"]) {
  return [
    "dataset_building",
    "training",
    "inferencing",
    "reviewing",
    "diagnosing",
    "backwriting",
  ].includes(status)
}

function labelRuntimeHeartbeatStatus(status: Awaited<ReturnType<typeof readTrainingRuntimeStatus>>["status"]) {
  const labels: Record<Awaited<ReturnType<typeof readTrainingRuntimeStatus>>["status"], string> = {
    idle: "空闲",
    dataset_building: "构建训练数据",
    training: "模型训练中",
    inferencing: "模型推理中",
    reviewing: "自动审核中",
    diagnosing: "自动诊断中",
    backwriting: "自动回写记录中",
    waiting_owner_review: "等待人工审核",
    blocked: "已阻断，等待处理",
    completed_round: "本轮完成",
  }
  return labels[status]
}

type TrainingQualityCandidate = {
  stage: string
  title: string
  latest: Record<string, unknown> | null
}

export function selectBestTrainingQualityCandidate(candidates: TrainingQualityCandidate[]) {
  const ranked = candidates
    .filter((candidate): candidate is TrainingQualityCandidate & { latest: Record<string, unknown> } => Boolean(candidate.latest))
    .map((candidate) => ({ ...candidate, summary: qualitySummary(candidate.latest) }))
    .sort((left, right) => {
      const scoreDiff = right.summary.averageScore - left.summary.averageScore
      if (scoreDiff !== 0) return scoreDiff
      const passRateDiff = passRate(right.summary) - passRate(left.summary)
      if (passRateDiff !== 0) return passRateDiff
      const rejectedDiff = rejectedRate(left.summary) - rejectedRate(right.summary)
      if (rejectedDiff !== 0) return rejectedDiff
      return right.summary.passedForNextTraining - left.summary.passedForNextTraining
    })

  const best = ranked[0]
  if (!best) return null
  return {
    stage: best.stage,
    title: best.title,
    latest: best.latest,
    summary: best.summary,
  }
}

function qualitySummary(latest: Record<string, unknown>) {
  const summary = isRecord(latest.summary) ? latest.summary : {}
  const rows = Array.isArray(latest.rows) ? latest.rows.filter(isRecord) : []
  const passedForNextTraining = optionalNumberValue(summary.passedForNextTraining) ?? countRows(rows, "passed_for_next_training")
  const reviewCandidate = optionalNumberValue(summary.reviewCandidate) ?? countRows(rows, "review_candidate")
  const rejectedTrainingCandidate = optionalNumberValue(summary.rejectedTrainingCandidate) ?? countRows(rows, "rejected_training_candidate")
  const rowCount = optionalNumberValue(summary.rowCount) ?? rows.length
  const averageScore =
    optionalNumberValue(summary.averageScore) ??
    (rows.length
      ? rows.reduce((total, row) => total + (numberValue(row.score) ?? 0), 0) / rows.length
      : 0)
  return {
    rowCount,
    passedForNextTraining,
    reviewCandidate,
    rejectedTrainingCandidate,
    averageScore,
    bestScore: numberValue(summary.bestScore),
    worstScore: numberValue(summary.worstScore),
  }
}

function countRows(rows: Record<string, unknown>[], status: string) {
  return rows.filter((row) => row.status === status).length
}

function optionalNumberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function passRate(summary: ReturnType<typeof qualitySummary>) {
  return summary.rowCount > 0 ? summary.passedForNextTraining / summary.rowCount : 0
}

function rejectedRate(summary: ReturnType<typeof qualitySummary>) {
  return summary.rowCount > 0 ? summary.rejectedTrainingCandidate / summary.rowCount : 1
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value)
}

export function numberValue(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

export function stringValue(value: unknown) {
  return typeof value === "string" && value.length > 0 ? value : null
}
