// Legacy progress evidence readers; preserve existing compatibility paths and response semantics.
import { runtimeWorkingDirectory } from "../../scripts/lib/runtime-working-directory.mjs"
import { readGpu } from "@/server/ai-painter-training-hardware"
import { readFile, readdir, stat } from "node:fs/promises"
import path from "node:path"
import { isRecord, numberValue, stringValue } from "@/server/ai-painter-training-progress-legacy-projection"

export const aiPainterRuntimeRoot = path.join(/* turbopackIgnore: true */ runtimeWorkingDirectory(), ".runtime", "ai-painter")

export const bootstrapTrainingDir = path.join(aiPainterRuntimeRoot, "bootstrap-training")

export async function readGpuInfo() {
  const { available: gpuAvailable, ...gpu } = await readGpu({ includeProcessDetails: true })
  const busyByUtilization = gpu.utilizationPercent === null ? null : gpu.utilizationPercent >= 20
  const busyByProcesses = gpu.activeComputeProcessCount === null ? null : gpu.activeComputeProcessCount > 0
  const gpuBusy = busyByUtilization === true || busyByProcesses === true
    ? true
    : busyByUtilization === false && busyByProcesses === false ? false : null
  return { ...gpu, gpuAvailable, gpuBusy }
}

export async function readJson(file: string): Promise<Record<string, unknown> | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>
  } catch {
    return null
  }
}

export async function countDirectories(directory: string) {
  try {
    return (await readdir(directory, { withFileTypes: true })).filter((entry) => entry.isDirectory()).length
  } catch {
    return 0
  }
}

export async function readLastJsonLine(file: string): Promise<Record<string, unknown> | null> {
  try {
    const lines = (await readFile(file, "utf8")).trim().split(/\r?\n/)
    return lines.length ? JSON.parse(lines.at(-1)!) as Record<string, unknown> : null
  } catch {
    return null
  }
}

export async function readLatestGameMapRuntimeFramePreview() {
  const record =
    (await readJson(
      path.join(
        runtimeWorkingDirectory(),
        ".runtime",
        "game-map-runtime-frame",
        "latest-runtime-frame.json",
      ),
    )) ??
    (await readJson(
      path.join(
        runtimeWorkingDirectory(),
        ".runtime",
        "game-map-runtime-frame-candidates",
        "latest-runtime-frame.json",
      ),
    ))
  const runtimeFrame = isRecord(record?.runtimeFrame) ? record.runtimeFrame : null
  const composition = isRecord(runtimeFrame?.composition) ? runtimeFrame.composition : null
  const compositeOutput = isRecord(composition?.compositeOutput) ? composition.compositeOutput : null
  const outputTags = Array.isArray(compositeOutput?.tags)
    ? compositeOutput.tags.filter((tag): tag is string => typeof tag === "string")
    : []
  const localImagePath = stringValue(compositeOutput?.imageUrl)
  const formalJudgePath = localImagePath?.endsWith("-composite-output.png")
    ? localImagePath.replace(/-composite-output\.png$/, "-formal-visual-judge.json")
    : null
  const formalJudge = formalJudgePath ? await readJson(formalJudgePath) : null
  const metrics = isRecord(formalJudge?.metrics) ? formalJudge.metrics : null
  const machineReady = outputTags.includes("world_page_ready_after_formal_visual_judge")
  const machinePassed = outputTags.includes("formal_game_map_visual_judge_passed")
  const ownerReview = await readRuntimeFrameOwnerReviewGate({
    runtimeFrameId: stringValue(runtimeFrame?.runtimeFrameId),
    imageSha256: stringValue(compositeOutput?.imageSha256),
  })

  if (!record || !localImagePath) {
    return {
      ready: false,
      canShowInWorld: false,
      status: "missing",
      imageUrl: null,
      recordId: null,
      worldId: null,
      tick: null,
      formalJudge: null,
    }
  }

  return {
    ready: machineReady && ownerReview.status !== "rejected",
    canShowInWorld: Boolean(record.canShowInWorld) && ownerReview.status === "passed",
    status: ownerReview.status === "rejected"
      ? "owner_rejected"
      : machinePassed
        ? ownerReview.status === "passed"
          ? "owner_review_passed"
          : "owner_review_pending"
        : "candidate_only",
    imageUrl: "/api/ai-painter/game-map-runtime-frame/image",
    recordId: stringValue(record.recordId),
    worldId: stringValue(record.worldId),
    tick: numberValue(record.tick),
    ownerReview,
    formalJudge: {
      passed: Boolean(formalJudge?.passed),
      status: stringValue(formalJudge?.status),
      issues: Array.isArray(formalJudge?.issues) ? formalJudge.issues.length : 0,
      metrics: {
        edgeDensity: numberValue(metrics?.edgeDensity),
        washedGrassHazeRatio: numberValue(metrics?.washedGrassHazeRatio),
        pathContaminationRatio: numberValue(metrics?.pathContaminationRatio),
        pathBlackCraterRatio: numberValue(metrics?.pathBlackCraterRatio),
      },
    },
  }
}

async function readRuntimeFrameOwnerReviewGate(input: {
  runtimeFrameId: string | null
  imageSha256: string | null
}) {
  if (!input.runtimeFrameId || !input.imageSha256) {
    return {
      status: "missing_identity",
      canShow: false,
      reason: "runtime_frame_or_image_identity_missing",
    }
  }

  const ledgerPath = path.join(
    runtimeWorkingDirectory(),
    ".runtime",
    "ai-painter",
    "training-process-ledger",
    "events.jsonl",
  )

  try {
    const raw = await readFile(ledgerPath, "utf8")
    const events = raw
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map(parseLedgerLine)
      .filter((event): event is Record<string, unknown> => {
        return (
          isRecord(event) &&
          event.action === "owner_review_game_map_runtime_frame" &&
          event.archiveId === input.runtimeFrameId &&
          event.resourceSessionId === input.imageSha256
        )
      })
    const failures = events.filter((event) => event.status === "failed")
    const passes = events.filter((event) =>
      event.status === "success" || event.status === "passed" || event.status === "approved"
    )

    if (failures.length > 0) {
      const latestFailure = failures.at(-1)
      return {
        status: "rejected",
        canShow: false,
        reason: stringValue(latestFailure?.error) ?? "owner_review_failed_visual_not_final",
      }
    }
    if (passes.length > 0) {
      return {
        status: "passed",
        canShow: true,
        reason: "owner_review_passed",
      }
    }
    return {
      status: "pending",
      canShow: false,
      reason: "owner_review_required_before_world_display",
    }
  } catch {
    return {
      status: "ledger_unreadable",
      canShow: false,
      reason: "owner_review_ledger_unreadable",
    }
  }
}

function parseLedgerLine(line: string): unknown {
  try {
    return JSON.parse(line) as unknown
  } catch {
    return null
  }
}

export async function readLatestTrainingRunArchive() {
  const latest = await readJson(path.join(aiPainterRuntimeRoot, "training-run-archive", "latest.json"))
  if (!latest) {
    return {
      ready: false,
      status: "missing",
      runId: null,
      action: null,
      materialFiles: 0,
      materialPassed: false,
      formalVisualJudgePassed: false,
      manualReviewStatus: null,
      manifestPath: null,
      compositeImagePath: null,
      visualDeltaReview: null,
    }
  }

  const inference = isRecord(latest.inference) ? latest.inference : null
  const quality = isRecord(latest.quality) ? latest.quality : null
  const manualReview = isRecord(latest.manualReview) ? latest.manualReview : null
  const files = isRecord(latest.files) ? latest.files : null
  const output = isRecord(latest.output) ? latest.output : null
  const visualDeltaReview = isRecord(latest.visualDeltaReview) ? latest.visualDeltaReview : null
  const archivedMaterialManifest = stringValue(inference?.archivedMaterialManifest)

  return {
    ready: true,
    status: stringValue(latest.status),
    runId: stringValue(latest.runId),
    action: stringValue(latest.action),
    materialFiles: numberValue(inference?.materialFileCount ?? inference?.materialFiles ?? latest.materialFiles),
    materialPassed: Boolean(quality?.materialPassed),
    formalVisualJudgePassed: Boolean(quality?.formalVisualJudgePassed),
    manualReviewStatus: stringValue(manualReview?.status),
    manifestPath: stringValue(files?.manifest) ?? archivedMaterialManifest,
    compositeImagePath: stringValue(output?.archivedCompositeOutput),
    visualDeltaReview: visualDeltaReview
      ? {
          status: stringValue(visualDeltaReview.status),
          priorityIssueCount: numberValue(visualDeltaReview.priorityIssueCount),
          targetSlots: Array.isArray(visualDeltaReview.targetSlots)
            ? visualDeltaReview.targetSlots.filter((slot): slot is string => typeof slot === "string")
            : [],
          nextAction: stringValue(visualDeltaReview.nextAction),
          reportPath: stringValue(visualDeltaReview.archivedReport),
        }
      : null,
  }
}

export async function exists(file: string) {
  try {
    await stat(file)
    return true
  } catch {
    return false
  }
}
