import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { STRICT_PROJECT_OWNED_IP_POLICY_VERSION } from "./lib/complete-map-training-sample-contract.mjs"

if (process.argv.length > 2 && process.argv.slice(2).some(arg=>arg.startsWith("--world-weather"))) {
  if (process.argv.length !== 3 || process.argv[2] !== "--world-weather-153") throw new Error("invalid weather dataset arguments")
  const { publishWeatherDataset } = await import("./lib/world-weather-dataset-release.mjs")
  console.log(JSON.stringify(publishWeatherDataset(),null,2))
  process.exit(0)
}

const ROOT = process.cwd()
const [option, taskManifestPath, ...extra] = process.argv.slice(2)
assert(option === "--task-manifest" && taskManifestPath && extra.length === 0, "supply a fixed --task-manifest for the dataset")
const taskManifest = readRequiredJson(taskManifestPath)
assert(taskManifest.schemaVersion === "world-visual-generation-task-manifest-v1", "unsupported task manifest")
const taskBytes = fs.readFileSync(resolveProjectPath(taskManifest.taskPath))
const directorBytes = fs.readFileSync(resolveProjectPath(taskManifest.directorPath))
const { taskSha256, ...taskBody } = JSON.parse(taskBytes)
assert(taskBody.taskId === taskManifest.taskId && taskSha256 === taskManifest.taskSha256
  && sha256(JSON.stringify(taskBody)) === taskSha256, "task identity differs from the manifest")
assert(sha256(JSON.stringify(JSON.parse(directorBytes))) === taskManifest.directorSha256, "director differs from the manifest")
const conditionPath = path.join(path.dirname(resolveProjectPath(taskManifest.taskPath)), "compiled-conditions", "manifest.json")
const conditionBytes = fs.readFileSync(conditionPath)
assert(JSON.parse(conditionBytes).taskSha256 === taskSha256, "compiled conditions belong to a different task")
const OUTPUT_ROOT = path.join(ROOT, "data", "world-samples", "dataset-packages")
const auditPointer = readRequiredJson("data/world-samples/dataset-blueprints/latest-natural-home-complete-map-audit.json")
const audit = readRequiredJson(auditPointer.auditPath)
const dictionaryPointer = readRequiredJson("data/world-visual-data-dictionary/latest.json")
const dictionaryPath = resolveProjectPath(dictionaryPointer.dictionaryPath)
const timestamp = new Date().toISOString()
const packageId = `natural-home-complete-map-${dictionaryPointer.dictionaryVersionId}-${timestamp.replace(/[:.]/g, "-")}`
const packageDir = path.join(OUTPUT_ROOT, packageId)

assert(audit.dictionaryVersionId === dictionaryPointer.dictionaryVersionId, "data audit dictionary is stale")
assert(audit.validatedSamples && typeof audit.validatedSamples === "object", "invalid audit validated sample collection")

const samples = []
for (const [classification, validated] of Object.entries(audit.validatedSamples)) {
  for (const item of validated) {
    const record = readRequiredJson(item.recordPath)
    assert(record.sampleType !== "complete_map_positive", "historical positive approval is ineligible for current packaging")
    assert(record.sampleType !== "negative_sample", "historical owner rejection is ineligible for current packaging")
    samples.push({
      classification,
      sampleId: item.sampleId,
      sampleType: record.sampleType,
      split: record.split,
      trainingUsage: record.trainingUsage,
      imagePath: item.imagePath,
      imageSha256: item.imageSha256,
      recordPath: item.recordPath,
      blueprintHash: record.blueprintHash,
      conditionHashes: record.conditionHashes,
      taskPackageId: record.taskPackageId,
      directorPlanId: record.directorPlanId,
      sourceType: record.sourceType,
      independentTrainingEligible: record.independentTrainingEligible === true,
      trainingDataProvenance: record.trainingDataProvenance ?? null,
      modelOwnership: record.modelOwnership ?? null,
      upstreamModelIds: record.upstreamModelIds ?? [],
      thirdPartyGeneratedTrainingOutputUsed: record.thirdPartyGeneratedTrainingOutputUsed ?? null,
      conditionPackPath: record.conditionPackPath ?? null,
      ipProvenance: record.ipProvenance ?? null,
      ipEvidenceHashes: record.ipEvidenceHashes ?? [],
      sourceFileSha256: record.sourceFileSha256 ?? null,
      conditionPackFileSha256: record.conditionPackFileSha256 ?? null,
      ipProvenanceVerifiedByProgram: record.ipProvenanceVerifiedByProgram === true,
      ownerReviewStatus: record.ownerReviewStatus,
      machineReviewStatus: record.machineReviewStatus,
      failureCodes: record.failureCodes ?? [],
      affectedRegions: record.affectedRegions ?? record.failureRegions ?? [],
    })
  }
}

const isolationFailures = validateSplitIsolation(samples)
const splitIndex = Object.fromEntries(["train", "validation", "challenge", "regression"].map((split) => [split, samples.filter((sample) => sample.split === split)]))
const status = audit.status === "training_data_sufficient" && isolationFailures.length === 0
  ? "training_ready"
  : "blocked_insufficient_or_invalid_training_data"

fs.mkdirSync(OUTPUT_ROOT, { recursive: true })
fs.mkdirSync(packageDir, { recursive: false })
const snapshotDir = path.join(packageDir, "snapshots")
fs.mkdirSync(snapshotDir, { recursive: true })
const dictionarySnapshotPath = path.join(snapshotDir, "world-visual-dictionary.json")
fs.copyFileSync(dictionaryPath, dictionarySnapshotPath)

const taskSnapshot = snapshotBytes(taskBytes, path.join(snapshotDir, "generation-task-package.json"))
const directorSnapshot = snapshotBytes(directorBytes, path.join(snapshotDir, "world-director-output.json"))
const conditionSnapshot = snapshotBytes(conditionBytes, path.join(snapshotDir, "compiled-condition-manifest.json"))
const reviewSnapshotPath = path.join(snapshotDir, "review-gates.json")
writeJson(reviewSnapshotPath, buildReviewSnapshot())

const sourceIndex = {
  schemaVersion: "complete-map-dataset-source-index-v1",
  ipPolicyVersion: STRICT_PROJECT_OWNED_IP_POLICY_VERSION,
  packageId,
  dictionaryVersionId: dictionaryPointer.dictionaryVersionId,
  sampleCount: samples.length,
  samples,
}
writeJson(path.join(packageDir, "source-index.json"), sourceIndex)
for (const [split, rows] of Object.entries(splitIndex)) {
  writeJson(path.join(packageDir, "splits", `${split}.json`), {
    schemaVersion: "complete-map-dataset-split-v1",
    packageId,
    split,
    sampleCount: rows.length,
    samples: rows,
  })
}

writeClassificationIndex("positive/complete-map", samples.filter((sample) => sample.classification === "completeMapPositive"))
writeClassificationIndex("negative/complete-map", samples.filter((sample) => sample.classification === "completeMapNegative"))
writeClassificationIndex("transition", samples.filter((sample) => /^(grassToPath|grassToWater)/.test(sample.classification)))
writeClassificationIndex("object-grounding", samples.filter((sample) => /^objectToGround/.test(sample.classification)))
writeClassificationIndex("blocked", [])
writeJson(path.join(packageDir, "reports", "data-sufficiency-audit.json"), audit)

const manifest = {
  schemaVersion: "complete-map-dataset-package-v1",
  ipPolicyVersion: STRICT_PROJECT_OWNED_IP_POLICY_VERSION,
  packageId,
  parentPackageId: readOptionalJson(path.join(OUTPUT_ROOT, "latest.json"))?.packageId ?? null,
  createdAtUtc: timestamp,
  createdAtAsiaShanghai: formatShanghai(timestamp),
  status,
  immutable: true,
  dictionaryVersionId: dictionaryPointer.dictionaryVersionId,
  dataAuditId: audit.auditId,
  dataAuditStatus: audit.status,
  sampleCount: samples.length,
  observed: audit.observed,
  blockingGates: audit.blockingGates,
  splitCounts: Object.fromEntries(Object.entries(splitIndex).map(([split, rows]) => [split, rows.length])),
  splitIsolationFailures: isolationFailures,
  snapshots: {
    dictionary: snapshotRecord(dictionarySnapshotPath),
    taskPackage: taskSnapshot,
    directorOutput: directorSnapshot,
    compiledConditions: conditionSnapshot,
    reviewGates: snapshotRecord(reviewSnapshotPath),
  },
  sourceIndexPath: projectPath(path.join(packageDir, "source-index.json")),
  auditReportPath: projectPath(path.join(packageDir, "reports", "data-sufficiency-audit.json")),
  canStartFormalTraining: status === "training_ready",
  automaticStorage: true,
}
writeJson(path.join(packageDir, "manifest.json"), manifest)
writeJson(path.join(OUTPUT_ROOT, "latest.json"), {
  schemaVersion: "complete-map-dataset-package-latest-v1",
  packageId,
  status,
  dictionaryVersionId: manifest.dictionaryVersionId,
  createdAtUtc: timestamp,
  packagePath: projectPath(packageDir),
  manifestPath: projectPath(path.join(packageDir, "manifest.json")),
  sourceIndexPath: manifest.sourceIndexPath,
  auditReportPath: manifest.auditReportPath,
  sampleCount: samples.length,
  canStartFormalTraining: manifest.canStartFormalTraining,
})

console.log(JSON.stringify({
  status,
  packageId,
  packagePath: projectPath(packageDir),
  sampleCount: samples.length,
  splitCounts: manifest.splitCounts,
  blockingGateCount: audit.blockingGates.length,
  splitIsolationFailures: isolationFailures,
  canStartFormalTraining: manifest.canStartFormalTraining,
}, null, 2))

function writeClassificationIndex(relativeDir, rows) {
  writeJson(path.join(packageDir, relativeDir, "index.json"), {
    schemaVersion: "complete-map-dataset-classification-index-v1",
    packageId,
    classificationPath: relativeDir,
    sampleCount: rows.length,
    samples: rows,
  })
}

function validateSplitIsolation(rows) {
  const failures = []
  const identities = new Map()
  for (const row of rows) {
    const keys = [row.imageSha256, row.blueprintHash, ...(row.conditionHashes ?? [])].filter(Boolean)
    for (const key of keys) {
      const existing = identities.get(key)
      if (existing && existing !== row.split) failures.push({ identityHash: key, firstSplit: existing, conflictingSplit: row.split, sampleId: row.sampleId })
      else identities.set(key, row.split)
    }
  }
  return failures
}

function buildReviewSnapshot() {
  const files = [
    "docs/game-world-generation/REVIEW_AUTOMATION_AND_STORAGE_SPEC.md",
    "scripts/check-current-world-visual-conditions.mjs",
    "scripts/check-ai-painter-contract-semantic-alignment.mjs",
    "scripts/audit-complete-map-data-sufficiency.mjs",
  ]
  return {
    schemaVersion: "complete-map-review-gate-snapshot-v1",
    createdAtUtc: timestamp,
    files: files.map((file) => snapshotRecord(resolveProjectPath(file))),
    requiredPositiveEvidence: ["machine_qualified_positive", "datasetReleaseIdentity", "machineReviewChain"],
  }
}

function snapshotBytes(bytes, destinationPath) {
  fs.writeFileSync(destinationPath, bytes, { flag: "wx" })
  return snapshotRecord(destinationPath)
}

function snapshotRecord(filePath) {
  const bytes = fs.readFileSync(filePath)
  return { path: projectPath(filePath), sha256: sha256(bytes), bytes: bytes.length }
}

function readRequiredJson(value) {
  const result = readOptionalJson(value)
  assert(result, `required JSON missing: ${value}`)
  return result
}

function readOptionalJson(value) {
  try {
    return JSON.parse(fs.readFileSync(resolveProjectPath(value), "utf8"))
  } catch {
    return null
  }
}

function resolveProjectPath(value) {
  const resolved = path.resolve(ROOT, value)
  assert(resolved === ROOT || resolved.startsWith(`${ROOT}${path.sep}`), `path escapes project root: ${value}`)
  return resolved
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`)
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex")
}

function projectPath(filePath) {
  return path.relative(ROOT, path.resolve(filePath)).replace(/\\/g, "/")
}

function formatShanghai(iso) {
  return `${new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(iso)).replace(" ", "T")}+08:00`
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
