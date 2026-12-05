import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { catalogPath } from "./ai-pet-world-storage.mjs"

const ROOT = process.cwd()

export function readJson(value) { try { return JSON.parse(fs.readFileSync(path.join(ROOT, value), "utf8")) } catch { return null } }

export function readText(value) { try { return fs.readFileSync(path.join(ROOT, value), "utf8") } catch { return "" } }

// Read the same bytes for the digest and the JSON. These records describe completed
// historical runs; the reader does not issue a training or world-entry decision.
export function readVerifiedHistoricalJson(file, expectedSha256) {
  try {
    const bytes = fs.readFileSync(path.resolve(ROOT, file))
    if (crypto.createHash("sha256").update(bytes).digest("hex") !== expectedSha256) return null
    return JSON.parse(bytes.toString("utf8"))
  } catch {
    return null
  }
}

const v7ActivationReceipt = {
  path: ".runtime/ai-painter/owner-action-requests/owner-action-request-v7-mvp64-gpu-training-activation-resolution-20260802/request.json",
  sha256: "03f2b9d275a3e42f1086f09cccce86c086afe3c6909650963b88cded62908e62",
}

export function historicalV7TrainingPhase(config) {
  const training = config?.training
  const auth = training?.ownerTrainingAuthorization
  if (config?.status === "repair_implemented_cpu_verified_mvp64_owner_training_authorized_pending_dataset_and_audits"
      && training?.trainingAuthorizationStatus === "owner_authorized_pending_mvp64_dataset_and_audits"
      && auth?.authorizationId === "owner-authorized-v7-local-training-after-mvp64-audit-20260728"
      && auth.status === "owner_authorized_deferred_until_mvp64_dataset_and_audits_pass"
      && auth.gpuTrainingAuthorizedNow === false) return "deferred"
  if (config?.status !== "repair_implemented_cpu_verified_mvp64_gpu_training_owner_authorized_active"
      || training?.trainingAuthorizationStatus !== "owner_authorized_active_mvp64_gpu_training"
      || auth?.authorizationId !== "owner-approved-v7-mvp64-local-gpu-training-activation-20260802"
      || auth.status !== training.trainingAuthorizationStatus || auth.gpuTrainingAuthorizedNow !== true
      || auth.authorizationPath !== v7ActivationReceipt.path || auth.authorizationSha256 !== v7ActivationReceipt.sha256) return null
  const record = readVerifiedHistoricalJson(v7ActivationReceipt.path, v7ActivationReceipt.sha256)
  return record?.status === "resolved_owner_authorized" && record.taskIdentity?.modelId === config.modelId
    && record.resolution?.gpuTrainingActivated === true && record.resolution.formalInferenceAuthorized === false
    && record.resolution.runtimeFrameAuthorized === false && record.resolution.worldEntryAuthorized === false
    ? "historically_activated" : null
}

export function historicalV7ReviewMatches(manifest, checkpoint) {
  if (!checkpoint || !manifest || manifest.modelCheckpointPath !== checkpoint.checkpointPath
      || manifest.datasetPackageId !== checkpoint.datasetPackageId) return false
  const review = readVerifiedHistoricalJson(manifest.machineReviewPath, manifest.machineReviewSha256)
  const model = readVerifiedHistoricalJson(manifest.modelReportPath, manifest.modelReportSha256)
  return Boolean(review && model && review.status === manifest.status && review.status === manifest.machineReviewStatus
    && review.passed === (manifest.status === "machine_passed_waiting_owner_review")
    && review.runId === manifest.runId && review.imageSha256 === manifest.outputImageSha256
    && model.modelId === checkpoint.modelId && model.checkpointSha256 === checkpoint.checkpointSha256
    && model.outputImageSha256 === manifest.outputImageSha256)
}

export function readLatestConditionalStageManifest(modelVersion, stage) {
  const modelRoot = path.join(ROOT, ".runtime", "ai-painter", `project-owned-complete-world-conditional-denoiser-${modelVersion}`)
  try {
    const prefix = `ai-assisted-conditional-denoiser-${modelVersion}-stage-${stage}-`
    const runNames = fs.readdirSync(modelRoot, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith(prefix))
      .map((entry) => entry.name)
      .sort((left, right) => right.localeCompare(left))
    return runNames.length > 0
      ? JSON.parse(fs.readFileSync(path.join(modelRoot, runNames[0], "manifest.json"), "utf8"))
      : null
  } catch {
    return null
  }
}

export function historicalSourceEvidenceIsRecorded(evidence) {
  if (!evidence?.path || !/^[a-f0-9]{64}$/i.test(evidence?.sha256 ?? "")) return false
  return fs.existsSync(path.resolve(ROOT, evidence.path))
}

export function fileHashMatches(filePath, expected) {
  if (!filePath || !expected) return false
  const absolute = path.resolve(ROOT, filePath)
  if (!fs.existsSync(absolute)) return false
  return crypto.createHash("sha256").update(fs.readFileSync(absolute)).digest("hex") === expected
}

export function runDirectoryContainsRgb(checkpointPath) {
  if (!checkpointPath) return true
  try {
    const runDir = path.dirname(path.resolve(ROOT, checkpointPath))
    return fs.readdirSync(runDir, { recursive: true }).some((entry) => /\.(png|jpe?g|webp)$/i.test(String(entry)))
  } catch {
    return true
  }
}

export function readCatalogRunEvidence(runId, databasePath = catalogPath) {
  if (!runId || !fs.existsSync(databasePath)) return { artifacts: [], events: [] }
  let database
  try {
    database = new DatabaseSync(databasePath, { readOnly: true })
    const artifacts = database.prepare(`
      SELECT logical_path, physical_uri, sha256, byte_size
      FROM artifacts WHERE run_id = ? ORDER BY logical_path
    `).all(runId)
    const events = database.prepare(`
      SELECT kind, status, title, title_zh
      FROM program_events WHERE run_id = ? ORDER BY timestamp_utc
    `).all(runId)
    return { artifacts, events }
  } catch {
    return { artifacts: [], events: [] }
  } finally {
    database?.close()
  }
}

export function physicalArtifactHashMatches(artifact) {
  if (!artifact?.physical_uri || !artifact?.sha256 || !fs.existsSync(artifact.physical_uri)) return false
  const contents = fs.readFileSync(artifact.physical_uri)
  return contents.byteLength === Number(artifact.byte_size)
    && crypto.createHash("sha256").update(contents).digest("hex") === artifact.sha256
}
