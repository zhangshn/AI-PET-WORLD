import { copyFile, cp, mkdir, readFile, readdir, stat } from "node:fs/promises"
import path from "node:path"
import type { ResourceUsageSessionSummary } from "./ai-painter-resource-usage"
import { buildTrainingQualityGateReport } from "./ai-painter-training-quality-gate"
import { aiPainterRuntimeRoot, writeJsonAtomic } from "./ai-painter-training-state"
import { indexRuntimeArtifactPaths } from "./ai-pet-world-storage-catalog"

type ResultManifest = {
  schemaVersion?: string
  status?: string
  stageId?: string
  trainingVersion?: string
  modelVersion?: string
  contactSheet?: string
  generated?: string
  rows?: Array<Record<string, unknown>>
  resourceEstimate?: Record<string, unknown>
  qualityGate?: Record<string, unknown>
}

export type ArchivedTrainingResult = {
  id: string
  action: string
  stage: string
  title: string
  description: string
  reviewStatus: "failed" | "candidate" | "approved"
  imageFile: string
  sourceFile?: string
  summaryFile: string
  diagnosisFile: string
  qualityGateFile?: string
  rowArchiveDir?: string
  rowCount?: number
  rejectedRowCount?: number
  dataRetention?: {
    rowArchiveStored: boolean
    rowArchiveDir?: string
    rowCount: number
    rejectedRowCount: number
    preservedFields: string[]
  }
  trainingStartedAt?: string
  trainingFinishedAt?: string | null
  trainingDurationSeconds?: number
  trainingDurationText?: string
  resourceEstimate?: Record<string, unknown>
  archivedAt: string
  modifiedAt: string
  sizeKiB: number
}

type GeneratedResultsIndex = {
  schemaVersion: "ai-painter-generated-results-index-v1"
  updatedAt: string
  results: ArchivedTrainingResult[]
}

const archiveDir = path.join(aiPainterRuntimeRoot, "generated-results")
const archivedImageDir = path.join(archiveDir, "images")
const summaryDir = path.join(archiveDir, "summaries")
const diagnosisDir = path.join(archiveDir, "diagnoses")
const qualityGateDir = path.join(archiveDir, "quality-gates")
const rowArchiveRoot = path.join(archiveDir, "rows")
const indexPath = path.join(archiveDir, "index.json")

const actionLabels: Record<string, { stage: string; title: string; description: string }> = {
}

export async function archiveTrainingResult(input: {
  action: string
  resourceSummary: ResourceUsageSessionSummary
}) {
  const manifestEntry = await findLatestResultManifest(input.resourceSummary.startedAt)
  if (!manifestEntry) return null

  const manifest = {
    ...manifestEntry.manifest,
    resourceEstimate: buildResourceEstimate(input.resourceSummary),
  }
  const qualityGate = buildTrainingQualityGateReport(manifest)
  manifest.qualityGate = qualityGate
  await writeJson(manifestEntry.file, manifest)

  const imagePath = resolveImagePath(manifest)
  if (!imagePath) return null

  const imageMeta = await stat(imagePath)
  const labels = actionLabels[input.action] ?? buildGenericLabels(input.action, manifest)
  const id = buildArchiveId(manifest.stageId ?? manifest.trainingVersion ?? input.action, input.resourceSummary.sessionId)
  await mkdir(archivedImageDir, { recursive: true })
  await mkdir(summaryDir, { recursive: true })
  await mkdir(diagnosisDir, { recursive: true })
  await mkdir(qualityGateDir, { recursive: true })
  await mkdir(rowArchiveRoot, { recursive: true })
  const archivedImageFile = path.join(archivedImageDir, `${id}.png`)
  const summaryFile = path.join(summaryDir, `${id}.json`)
  const diagnosisFile = path.join(diagnosisDir, `${id}.json`)
  const qualityGateFile = path.join(qualityGateDir, `${id}.json`)
  const rowArchiveDir = path.join(rowArchiveRoot, id)
  await copyFile(imagePath, archivedImageFile)
  await writeJson(summaryFile, manifest)
  await writeJson(diagnosisFile, manifest)
  await writeJson(qualityGateFile, qualityGate)
  const rowArchive = await archiveRowAssets(manifest, rowArchiveDir)

  const record: ArchivedTrainingResult = {
    id,
    action: input.action,
    stage: labels.stage,
    title: labels.title,
    description: labels.description,
    reviewStatus: reviewStatusForManifest(manifest),
    imageFile: toProjectRelativePath(archivedImageFile),
    sourceFile: toProjectRelativePath(imagePath),
    summaryFile: toProjectRelativePath(summaryFile),
    diagnosisFile: toProjectRelativePath(diagnosisFile),
    qualityGateFile: toProjectRelativePath(qualityGateFile),
    rowArchiveDir: rowArchive.rowCount > 0 ? toProjectRelativePath(rowArchiveDir) : undefined,
    rowCount: rowArchive.rowCount,
    rejectedRowCount: rowArchive.rejectedRowCount,
    dataRetention: {
      rowArchiveStored: rowArchive.rowCount > 0,
      rowArchiveDir: rowArchive.rowCount > 0 ? toProjectRelativePath(rowArchiveDir) : undefined,
      rowCount: rowArchive.rowCount,
      rejectedRowCount: rowArchive.rejectedRowCount,
      preservedFields: ["generated", "target", "contactSheet", "blueprint", "masks_v1", "row.json"],
    },
    trainingStartedAt: input.resourceSummary.startedAt,
    trainingFinishedAt: input.resourceSummary.finishedAt,
    trainingDurationSeconds: input.resourceSummary.durationSeconds,
    trainingDurationText: formatDuration(input.resourceSummary.durationSeconds),
    resourceEstimate: manifest.resourceEstimate,
    archivedAt: new Date().toISOString(),
    modifiedAt: imageMeta.mtime.toISOString(),
    sizeKiB: Math.round(imageMeta.size / 1024),
  }

  await upsertGeneratedResult(record)
  await indexRuntimeArtifactPaths(
    [
      path.dirname(manifestEntry.file),
      archivedImageFile,
      summaryFile,
      diagnosisFile,
      qualityGateFile,
      rowArchiveDir,
      indexPath,
    ],
    id,
  )
  return record
}

export async function readGeneratedResultsIndex(): Promise<GeneratedResultsIndex> {
  let parsed: GeneratedResultsIndex
  try {
    parsed = JSON.parse(await readFile(indexPath, "utf8")) as GeneratedResultsIndex
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === "ENOENT") {
      return { schemaVersion: "ai-painter-generated-results-index-v1", updatedAt: new Date(0).toISOString(), results: [] }
    }
    throw error
  }
  // Historical rows may omit later metadata. Validate the envelope and fields
  // used by merging/sorting without inventing or dropping historical content.
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)
    || parsed.schemaVersion !== "ai-painter-generated-results-index-v1"
    || typeof parsed.updatedAt !== "string" || !Array.isArray(parsed.results)
    || !parsed.results.every(record => record && typeof record === "object" && !Array.isArray(record)
      && typeof record.id === "string" && record.id.length > 0
      && (record.archivedAt == null || typeof record.archivedAt === "string")
      && (record.modifiedAt == null || typeof record.modifiedAt === "string"))) {
    throw new Error("training_archive_index_invalid")
  }
  return {
    schemaVersion: "ai-painter-generated-results-index-v1",
    updatedAt: parsed.updatedAt,
    results: parsed.results,
  }
}

async function upsertGeneratedResult(record: ArchivedTrainingResult) {
  await mkdir(archiveDir, { recursive: true })
  const index = await readGeneratedResultsIndex()
  const results = [record, ...index.results.filter((item) => item.id !== record.id)]
    .sort(compareArchivedResultDesc)
  await writeJson(indexPath, {
    schemaVersion: "ai-painter-generated-results-index-v1",
    updatedAt: new Date().toISOString(),
    results,
  } satisfies GeneratedResultsIndex)
}

function compareArchivedResultDesc(left: ArchivedTrainingResult, right: ArchivedTrainingResult) {
  return archiveTime(right).localeCompare(archiveTime(left))
}

function archiveTime(record: ArchivedTrainingResult) {
  return record.archivedAt ?? record.modifiedAt ?? ""
}

async function archiveRowAssets(manifest: ResultManifest, outputDir: string) {
  const rows = Array.isArray(manifest.rows) ? manifest.rows : []
  if (!rows.length) return { rowCount: 0, rejectedRowCount: 0 }

  await mkdir(outputDir, { recursive: true })
  let rejectedRowCount = 0
  const archivedRows = await Promise.all(
    rows.map(async (row, index) => {
      const sampleId = stringValue(row.sampleId ?? row.sourceId ?? row.id) ?? `row-${index + 1}`
      const status = stringValue(row.status ?? row.diagnosisStatus) ?? "unknown"
      if (isRejectedRowStatus(status)) rejectedRowCount += 1

      const rowId = `${String(index + 1).padStart(3, "0")}-${sanitizeId(sampleId)}`
      const rowDir = path.join(outputDir, rowId)
      await mkdir(rowDir, { recursive: true })

      const copiedFiles: Record<string, string> = {}
      for (const field of ["generated", "target", "contactSheet", "blueprint"]) {
        const source = stringValue(row[field])
        if (!source) continue
        const copied = await copyOptionalRowFile(source, rowDir, field)
        if (copied) copiedFiles[field] = toProjectRelativePath(copied)
      }
      const copiedMaskDir = await copySiblingMaskDirectory(stringValue(row.blueprint), rowDir)
      if (copiedMaskDir) copiedFiles.masks_v1 = toProjectRelativePath(copiedMaskDir)

      const archivedRow = {
        ...row,
        archive: {
          rowId,
          status,
          files: copiedFiles,
        },
      }
      await writeJson(path.join(rowDir, "row.json"), archivedRow)
      return archivedRow
    }),
  )

  await writeJson(path.join(outputDir, "rows-index.json"), {
    schemaVersion: "ai-painter-generated-result-row-archive-v1",
    archivedAt: new Date().toISOString(),
    rowCount: archivedRows.length,
    rejectedRowCount,
    rows: archivedRows,
  })

  return { rowCount: archivedRows.length, rejectedRowCount }
}

async function copyOptionalRowFile(source: string, outputDir: string, field: string) {
  const sourceFile = resolveProjectPath(source)
  if (!sourceFile) return null
  try {
    const info = await stat(sourceFile)
    if (!info.isFile()) return null
    const extension = path.extname(sourceFile) || ".dat"
    const outputFile = path.join(outputDir, `${field}${extension}`)
    await copyFile(sourceFile, outputFile)
    return outputFile
  } catch {
    return null
  }
}

async function copySiblingMaskDirectory(blueprintSource: string | null, outputDir: string) {
  if (!blueprintSource) return null
  const blueprintFile = resolveProjectPath(blueprintSource)
  if (!blueprintFile) return null
  const sourceDir = path.join(path.dirname(blueprintFile), "masks_v1")
  const outputMaskDir = path.join(outputDir, "masks_v1")
  try {
    const info = await stat(sourceDir)
    if (!info.isDirectory()) return null
    await cp(sourceDir, outputMaskDir, { recursive: true })
    return outputMaskDir
  } catch {
    return null
  }
}

function resolveProjectPath(value: string) {
  const resolved = path.isAbsolute(value) ? value : path.join(/* turbopackIgnore: true */ process.cwd(), value)
  const relative = path.relative(/* turbopackIgnore: true */ process.cwd(), resolved)
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) return null
  return resolved
}

function reviewStatusForManifest(manifest: ResultManifest): ArchivedTrainingResult["reviewStatus"] {
  if (manifest.status === "approved_frame") return "approved"
  if (
    manifest.status === "pass_candidate" ||
    manifest.status === "passed_for_next_training" ||
    manifest.status === "warning_keep_candidate" ||
    manifest.status === "needs_visual_judge" ||
    manifest.status === "needs_manual_review"
  ) {
    return "candidate"
  }
  return "failed"
}

function isRejectedRowStatus(status: string) {
  return status.includes("reject") || status.includes("failed") || status.includes("failure")
}

function buildArchiveId(base: string, sessionId: string) {
  return sanitizeId(`${base}-${sessionId}`)
}

function stringValue(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null
}

async function findLatestResultManifest(startedAt: string) {
  const files = await findFiles(aiPainterRuntimeRoot, "latest.json")
  const startedMs = Date.parse(startedAt) - 10000
  const candidates = await Promise.all(
    files
      .filter((file) => !file.includes(`${path.sep}generated-results${path.sep}`))
      .filter((file) => !file.includes(`${path.sep}training-resource-usage${path.sep}`))
      .map(async (file) => {
        const manifest = await readJson<ResultManifest>(file)
        if (!manifest || (!manifest.contactSheet && !manifest.generated)) return null
        const info = await stat(file)
        return info.mtime.getTime() >= startedMs ? { file, manifest, modifiedAt: info.mtime.getTime() } : null
      }),
  )
  return (
    candidates
      .filter((item): item is { file: string; manifest: ResultManifest; modifiedAt: number } => Boolean(item))
      .sort((left, right) => right.modifiedAt - left.modifiedAt)[0] ?? null
  )
}

async function findFiles(root: string, fileName: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { withFileTypes: true })
    const children = await Promise.all(
      entries.map(async (entry) => {
        const fullPath = path.join(root, entry.name)
        if (entry.isDirectory()) return findFiles(fullPath, fileName)
        return entry.isFile() && entry.name === fileName ? [fullPath] : []
      }),
    )
    return children.flat()
  } catch {
    return []
  }
}

function resolveImagePath(manifest: ResultManifest) {
  const candidate = manifest.contactSheet ?? manifest.generated
  if (!candidate) return null
  return path.isAbsolute(candidate) ? candidate : path.join(/* turbopackIgnore: true */ process.cwd(), candidate)
}

function buildResourceEstimate(summary: ResourceUsageSessionSummary) {
  return {
    source: "training_controller_gpu_sampler",
    sessionId: summary.sessionId,
    startedAt: summary.startedAt,
    finishedAt: summary.finishedAt,
    trainingStartedAt: summary.startedAt,
    trainingFinishedAt: summary.finishedAt,
    trainingDurationSeconds: summary.durationSeconds,
    trainingDurationText: formatDuration(summary.durationSeconds),
    totalExpertTrainingSeconds: summary.durationSeconds,
    gpuName: summary.gpuName,
    driver: summary.driver,
    averageGpuUtilizationPercent: summary.averageGpuUtilizationPercent,
    maxGpuUtilizationPercent: summary.maxGpuUtilizationPercent,
    maxMemoryUsedMiB: summary.maxMemoryUsedMiB,
    maxTemperatureCelsius: summary.maxTemperatureCelsius,
    estimatedPowerWatts: summary.averagePowerWatts,
    maxPowerWatts: summary.maxPowerWatts,
    estimatedKwh: summary.electricity.estimatedKwh,
    estimatedCny: summary.electricity.estimatedCny,
    cnyPerKwh: summary.electricity.cnyPerKwh,
    externalApiTokens: summary.tokenLedger.externalApiTokens,
    externalApiCostCny: summary.tokenLedger.externalApiCostCny,
    localComputeTokenEstimate: summary.tokenLedger.localComputeTokens,
    note: "Archived automatically by the local training controller from sampled GPU telemetry.",
  }
}

function formatDuration(seconds: number) {
  const safeSeconds = Math.max(0, Math.round(seconds))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const restSeconds = safeSeconds % 60
  if (hours > 0) return `${hours}h ${minutes}m ${restSeconds}s`
  if (minutes > 0) return `${minutes}m ${restSeconds}s`
  return `${restSeconds}s`
}

function buildGenericLabels(action: string, manifest: ResultManifest) {
  const version = manifest.stageId ?? manifest.trainingVersion ?? action
  return {
    stage: version.toUpperCase(),
    title: `Local Model Training Result ${version}`,
    description:
      "Local model candidate evidence only. It cannot enter /world without VisualJudge and ApprovedFrame.",
  }
}

function sanitizeId(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "generated-result"
}

function toProjectRelativePath(file: string) {
  const relative = path.relative(/* turbopackIgnore: true */ process.cwd(), file)
  return relative && !relative.startsWith("..") ? relative : file
}

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T
  } catch {
    return null
  }
}

async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true })
  await writeJsonAtomic(file, value)
}
