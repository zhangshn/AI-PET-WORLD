import crypto from "node:crypto"
import fs from "node:fs"
import { createReader } from "./lib/ai-painter-stage4-dataset-audit.mjs"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import sharp from "sharp"
import {
  ORIGINAL_IMAGE_COLLECTION_ID,
  ORIGINAL_IMAGE_INDEX_SCHEMA_VERSION,
  ORIGINAL_IMAGE_RECORD_SCHEMA_VERSION,
  CURRENT_ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION,
  directorySegmentsForRequest,
  isBlockedOriginalImageSource,
  isCurrentPolicyAiAssistedColdStartSource,
  isSafeOriginalImageId,
  validateOriginalImageIntakeRequest,
  verifyMeasuredWindowPurpose,
} from "./lib/original-image-library-contract.mjs"

const ROOT = process.cwd()
const LIBRARY_ROOT = path.join(ROOT, "data", "world-samples", "original-image-library", ORIGINAL_IMAGE_COLLECTION_ID)
const FAILURE_ROOT = path.join(ROOT, ".runtime", "ai-painter", "original-image-intake-rejections")
const startedAtUtc = new Date().toISOString()
let activeRequestPath = null
let activeRequest = null
let activeStagingDirectory = null
let activeFinalDirectory = null
let indexCommitted = false

let handlingFatalError = false
function handleFatalError(error) {
  if (handlingFatalError) process.exit(1)
  handlingFatalError = true
  const preserveCurrentEvidence = activeRequest?.schemaVersion === CURRENT_ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION
  if (!preserveCurrentEvidence && activeStagingDirectory && fs.existsSync(activeStagingDirectory)) fs.rmSync(activeStagingDirectory, { recursive: true, force: true })
  const rejectionId = `original-image-intake-rejected-${startedAtUtc.replace(/[:.]/g, "-")}`
  const rejection = {
    schemaVersion: "original-image-intake-rejection-v1",
    rejectionId,
    status: "rejected_or_failed",
    timestampUtc: startedAtUtc,
    timestampAsiaShanghai: formatShanghai(startedAtUtc),
    requestPath: activeRequestPath ? projectPath(activeRequestPath) : null,
    requestedCategoryId: activeRequest?.categoryId ?? null,
    requestedTitle: activeRequest?.title ?? null,
    reason: error instanceof Error ? error.message : String(error),
    recordCreated: indexCommitted,
    indexUpdated: indexCommitted,
    ...(preserveCurrentEvidence || activeFinalDirectory ? { preservedStagingDirectory: activeStagingDirectory ? projectPath(activeStagingDirectory) : null,
      preservedRecordDirectory: activeFinalDirectory ? projectPath(activeFinalDirectory) : null } : {}),
    automaticStorage: true,
  }
  const rejectionPath = path.join(FAILURE_ROOT, `${rejectionId}.json`)
  writeJson(rejectionPath, rejection)
  writeJson(path.join(FAILURE_ROOT, "latest.json"), { ...rejection, rejectionPath: projectPath(rejectionPath) })
  console.error(JSON.stringify(rejection, null, 2))
  process.exit(1)
}
process.on("uncaughtException", handleFatalError)
process.on("unhandledRejection", handleFatalError)

const requestArg = argumentValue("--request")
assert(requestArg, "usage: npm run intake:original-image -- --request <original-image-intake-request-v1-or-v2.json>")
const requestPath = resolveProjectPath(requestArg)
const requestBytes = fs.readFileSync(requestPath)
const request = JSON.parse(requestBytes.toString("utf8"))
activeRequestPath = requestPath
activeRequest = request

const failures = validateOriginalImageIntakeRequest(request)
assert(failures.length === 0, `original image intake rejected: ${failures.join(", ")}`)
const currentPolicyIntake = isCurrentPolicyAiAssistedColdStartSource(request)
let currentSourceVerification = null
if (currentPolicyIntake) {
  const verify = request.sourceCorrection.schemaVersion === "source-correction-intake-evidence-request-v2"
    ? (await import("./lib/ai-painter-source-correction-intake-v2.mjs")).verifyGuideOnlySourceCorrection
    : (await import("./lib/ai-painter-source-correction-intake-v1.mjs")).verifyCurrentSourceCorrection
  currentSourceVerification = await verify({ root: ROOT, request })
}

const visualSnapshotPath = resolveProjectPath(request.worldBinding.snapshotPath)
assert(fs.existsSync(visualSnapshotPath) && fs.statSync(visualSnapshotPath).isFile(), "visual snapshot does not exist")
const visualSnapshot = readJson(visualSnapshotPath)
assert(visualSnapshot.snapshotId === request.worldBinding.snapshotId, "visual snapshotId does not match request")
assert(visualSnapshot.worldProfileId === request.worldBinding.worldProfileId, "visual snapshot worldProfileId does not match request")
assert(visualSnapshot.biomeType === request.worldBinding.biomeType, "visual snapshot biomeType does not match request")
assert(visualSnapshot.isFinal === request.worldBinding.snapshotIsFinal, "visual snapshot finality does not match request")
const artistBinding = request.schemaVersion === "original-image-intake-request-v1"
  && request.categoryId === "complete-maps" && Object.hasOwn(request.conditionBinding ?? {}, "split")
  ? request.conditionBinding : null
let measuredPurpose = null
let conditionFiles = request.conditionFiles
let measuredTask = null
if (artistBinding) {
  assert(["train", "validation", "challenge", "regression"].includes(artistBinding.split), "invalid bound sample split")
  const packRef = artistBinding.conditionPack
  const packBytes = fs.readFileSync(resolveProjectPath(packRef.path))
  assert(sha256(packBytes) === packRef.sha256, "bound condition pack digest differs")
  const pack = JSON.parse(packBytes)
  assert(pack.taskId === artistBinding.taskId && pack.worldProfileId === visualSnapshot.worldProfileId
    && pack.channels?.length === 23, "bound condition pack and task differ")
  for (const key of ["worldId", "tick"]) {
    if (request.worldBinding[key] != null) assert(request.worldBinding[key] === pack[key], "bound world " + key + " differs")
  }
  assert(request.conditionFiles?.includes(packRef.path), "bound condition pack missing from intake evidence")
  let task
  if (artistBinding.task) {
    const taskRef = artistBinding.task
    assert(pack.sourceBindings.taskPackagePath === taskRef.path && request.conditionFiles.includes(taskRef.path),
      "bound task missing from condition evidence")
    const taskBytes = fs.readFileSync(resolveProjectPath(taskRef.path))
    assert(sha256(taskBytes) === taskRef.sha256, "bound task digest differs")
    task = JSON.parse(taskBytes)
    assert(task.taskId === pack.taskId && task.taskSha256 === pack.taskSha256 && task.worldId === pack.worldId,
      "bound task identity differs")
  }
  if (!task && pack.datasetReleaseIdentity?.startsWith("unreleased-evaluation-input-")) {
    const taskPath = pack.sourceBindings?.taskPackagePath
    const taskBytes = fs.readFileSync(resolveProjectPath(taskPath))
    measuredTask = { path: taskPath, sha256: sha256(taskBytes) }
    task = JSON.parse(taskBytes)
  }
  let freeze
  if (artistBinding.purposeFreeze) {
    const binding = artistBinding.purposeFreeze
    assert(request.conditionFiles.includes(binding.path), "purpose freeze missing from condition evidence")
    const bytes = fs.readFileSync(resolveProjectPath(binding.path))
    assert(sha256(bytes) === binding.sha256, "purpose freeze digest differs")
    freeze = JSON.parse(bytes)
  }
  measuredPurpose = verifyMeasuredWindowPurpose(task, pack, artistBinding.split, createReader(ROOT).bound, freeze)
  if (measuredPurpose) {
    assert(task.taskId === pack.taskId && task.taskSha256 === pack.taskSha256 && task.worldId === pack.worldId
      && task.regionId === pack.regionId && task.dictionaryVersionId === pack.dictionaryVersionId,
    "measured condition pack and task identity differ")
    const canonicalTask = { ...task }
    delete canonicalTask.taskSha256
    assert(sha256(Buffer.from(JSON.stringify(canonicalTask))) === pack.taskSha256, "measured task canonical digest differs")
    conditionFiles = [...new Set([...conditionFiles, ...(measuredTask ? [measuredTask.path] : []),
      measuredPurpose.sourceGeometry.path, measuredPurpose.measurementPlan.path])]
    const contract = readJson(resolveProjectPath("data/ai-painter/system-governance/ai-painter-complete-map-condition-contract-v1.json"))
    assert(JSON.stringify(pack.channels.map(c => c.id)) === JSON.stringify(contract.tensorContract.channelOrder),
      "bound condition channel order differs")
    for (const channel of pack.channels) {
      assert(sha256(fs.readFileSync(resolveProjectPath(channel.path))) === channel.sha256, "bound condition channel digest differs")
    }
  }
}
const sourceImagePath = resolveProjectPath(request.imagePath)
assert(fs.existsSync(sourceImagePath) && fs.statSync(sourceImagePath).isFile(), "source image does not exist")
const imageBytes = fs.readFileSync(sourceImagePath)
const metadata = await sharp(imageBytes, { failOn: "error" }).metadata()
assert(metadata.width && metadata.height && metadata.format, "source image metadata is incomplete")
if (request.categoryId === "complete-maps") {
  const blockedSource = isBlockedOriginalImageSource(request)
  if (blockedSource) {
    assert(metadata.width * 3 === metadata.height * 4, "blocked complete-map concept reference must use a 4:3 canvas")
  } else {
    assert(metadata.width === 1024 && metadata.height === 768, "formal high-resolution pixel-style complete-map original must be exactly 1024x768")
  }
}

const imageSha256 = sha256(imageBytes)
if (currentSourceVerification) assert(imageSha256 === request.sourceCorrection.image.sha256, "current source bytes changed after verification")
const recordId = request.recordId ?? `${request.categoryId.replace(/s$/, "")}-${imageSha256.slice(0, 16)}`
assert(isSafeOriginalImageId(recordId), "recordId contains unsupported characters or length")
const segments = directorySegmentsForRequest(request)
for (const segment of segments) assert(isSafeOriginalImageId(segment), `unsafe directory segment: ${segment}`)

const categoryDirectory = path.join(LIBRARY_ROOT, ...segments)
const recordDirectory = path.join(categoryDirectory, recordId)
const stagingDirectory = path.join(categoryDirectory, `.${recordId}-${process.pid}.tmp`)
const recordPath = path.join(recordDirectory, "record.json")
const archivedRequestPath = path.join(recordDirectory, "request.json")
const imageExtension = normalizeImageExtension(sourceImagePath)
const storedImagePath = path.join(recordDirectory, "source", `original${imageExtension}`)
const stagingRecordPath = path.join(stagingDirectory, "record.json")
const stagingRequestPath = path.join(stagingDirectory, "request.json")
const stagingImagePath = path.join(stagingDirectory, "source", `original${imageExtension}`)
const indexPath = path.join(LIBRARY_ROOT, "index.json")
const libraryManifestPath = path.join(LIBRARY_ROOT, "library.json")
if (currentPolicyIntake) {
  const physicalLibrary = fs.realpathSync(LIBRARY_ROOT)
  for (const candidate of [categoryDirectory, indexPath, libraryManifestPath]) {
    const relative = path.relative(physicalLibrary, fs.realpathSync(candidate))
    assert(relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative),
      "current intake output escaped the original library")
  }
}
const existingIndexBytes = fs.existsSync(indexPath) ? fs.readFileSync(indexPath) : null
const existingIndex = readIndex(existingIndexBytes)
const existingIndexSha256 = existingIndexBytes ? sha256(existingIndexBytes) : null
const duplicate = existingIndex.records.find((record) => record.originalImage?.sha256 === imageSha256)
if (duplicate) {
  const storedRecord = readJson(resolveProjectPath(duplicate.recordPath))
  if (currentPolicyIntake) {
    assert(storedRecord.recordId === request.recordId
      && storedRecord.sourceCorrection?.intakeRequest?.sha256 === sha256(requestBytes), "duplicate image has a different source identity")
    currentSourceVerification.verifyStable()
    console.log(JSON.stringify({ status: "already_intaked", recordId: duplicate.recordId,
      recordPath: duplicate.recordPath, imageSha256, formalTrainingSampleCreated: false }, null, 2))
    process.exit(0)
  }
  if (artistBinding || Object.hasOwn(storedRecord.conditionBinding ?? {}, "split")) {
    assert(duplicate.recordId === storedRecord.recordId && duplicate.recordPath === storedRecord.recordPath
      && isDeepStrictEqual(duplicate.conditionBinding, storedRecord.conditionBinding)
      && isDeepStrictEqual(duplicate.measuredWindowPurpose, storedRecord.measuredWindowPurpose)
      && (!storedRecord.measuredWindowPurpose || isDeepStrictEqual(storedRecord.measuredWindowPurpose, measuredPurpose))
      && isDeepStrictEqual(duplicate.originalImage, storedRecord.originalImage), "duplicate original index differs from its record")
    assert(artistBinding && storedRecord.conditionBinding?.split === artistBinding.split
      && storedRecord.conditionBinding.taskId === artistBinding.taskId
      && storedRecord.conditionBinding.conditionPack?.sha256 === artistBinding.conditionPack.sha256
      && storedRecord.source?.sourceType === request.source.sourceType
      && storedRecord.source?.rightsHolder === request.source.rightsHolder,
    "duplicate original has a different intake purpose or source")
    const archivedDirectory = path.dirname(resolveProjectPath(duplicate.recordPath))
    const readArchived = filePath => {
      const relative = path.relative(fs.realpathSync(archivedDirectory), fs.realpathSync(filePath))
      assert(relative && relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative),
        "duplicate original evidence is outside its record")
      return fs.readFileSync(filePath)
    }
    assert(readArchived(resolveProjectPath(storedRecord.requestPath)).equals(requestBytes),
      "duplicate original has a different intake request")
    const archivedImage = readArchived(path.resolve(archivedDirectory, storedRecord.originalImage.path))
    assert(storedRecord.originalImage.sha256 === imageSha256 && archivedImage.length === storedRecord.originalImage.byteLength
      && sha256(archivedImage) === imageSha256, "duplicate original archived image differs")
    for (const [group, inputs] of Object.entries({
      layers: request.layerFiles, conditions: storedRecord.measuredWindowPurpose ? conditionFiles : request.conditionFiles, rights: request.rightsFiles, reviews: request.reviewFiles,
    })) {
      const entries = storedRecord.copiedArtifacts?.[group]
      assert(Array.isArray(entries) && entries.length === (inputs?.length ?? 0), "duplicate original evidence list differs")
      for (const [index, item] of entries.entries()) {
        const bytes = readArchived(resolveProjectPath(item.path))
        assert(item.originalPath === projectPath(resolveProjectPath(inputs[index])) && bytes.length === item.byteLength
          && sha256(bytes) === item.sha256, "duplicate original archived evidence differs")
        assert(sha256(fs.readFileSync(resolveProjectPath(inputs[index]))) === item.sha256,
          "duplicate original submitted evidence differs")
      }
    }
    console.log(JSON.stringify({ status: "already_intaked", recordId: storedRecord.recordId,
      recordPath: duplicate.recordPath, imageSha256, formalTrainingSampleCreated: false }, null, 2))
    process.exit(0)
  }
  const hydratedRecords = existingIndex.records.map((item) => item.recordId === duplicate.recordId
    ? hydrateIndexRecord(item, storedRecord)
    : item)
  const hydratedIndex = { ...existingIndex, updatedAt: startedAtUtc, records: hydratedRecords }
  writeJsonAtomic(indexPath, hydratedIndex)
  updateLibraryManifest(libraryManifestPath, hydratedRecords, startedAtUtc)
  console.log(JSON.stringify({ status: "already_intaked", recordId: duplicate.recordId, recordPath: duplicate.recordPath, imageSha256 }, null, 2))
  process.exit(0)
}
assert(!fs.existsSync(recordDirectory), `record directory already exists: ${projectPath(recordDirectory)}`)
assert(!fs.existsSync(stagingDirectory), `staging directory already exists: ${projectPath(stagingDirectory)}`)
activeStagingDirectory = stagingDirectory

const copiedArtifacts = {
  layers: copyEvidenceFiles(request.layerFiles, path.join(stagingDirectory, "layers"), path.join(recordDirectory, "layers")),
  conditions: copyEvidenceFiles(conditionFiles, path.join(stagingDirectory, "conditions"), path.join(recordDirectory, "conditions")),
  rights: copyEvidenceFiles(request.rightsFiles, path.join(stagingDirectory, "rights"), path.join(recordDirectory, "rights")),
  reviews: copyEvidenceFiles(request.reviewFiles, path.join(stagingDirectory, "reviews"), path.join(recordDirectory, "reviews")),
}
if (artistBinding) {
  for (const source of [artistBinding.conditionPack, artistBinding.task ?? measuredTask, artistBinding.purposeFreeze,
      measuredPurpose?.sourceGeometry, measuredPurpose?.measurementPlan].filter(Boolean)) {
    const copied = copiedArtifacts.conditions.find(item => item.originalPath === projectPath(resolveProjectPath(source.path)))
    assert(copied?.sha256 === source.sha256, "bound evidence changed during original intake")
  }
}
fs.mkdirSync(path.dirname(stagingImagePath), { recursive: true })
fs.writeFileSync(stagingImagePath, imageBytes, { flag: "wx" })
fs.writeFileSync(stagingRequestPath, requestBytes, { flag: "wx" })

const createdAtUtc = new Date().toISOString()
const blocked = isBlockedOriginalImageSource(request)
const currentEvidencePath = path.join(recordDirectory, "source-intake-evidence.json")
let currentEvidenceBinding = null
if (currentSourceVerification) {
  const bytes = Buffer.from(`${JSON.stringify(currentSourceVerification.receipt, null, 2)}\n`)
  fs.writeFileSync(path.join(stagingDirectory, "source-intake-evidence.json"), bytes, { flag: "wx" })
  currentEvidenceBinding = { path: projectPath(currentEvidencePath), sha256: sha256(bytes) }
}
const record = {
  schemaVersion: ORIGINAL_IMAGE_RECORD_SCHEMA_VERSION,
  recordId,
  collectionId: ORIGINAL_IMAGE_COLLECTION_ID,
  categoryId: request.categoryId,
  title: request.title.trim(),
  status: blocked ? "blocked" : currentPolicyIntake ? "ai_assisted_cold_start_intake" : "intake",
  blockReasons: blocked ? sourceBlockReasons(request) : [],
  originalImage: {
    path: projectRelativeTo(recordDirectory, storedImagePath),
    fileName: path.basename(sourceImagePath),
    sha256: imageSha256,
    mediaType: mediaTypeForExtension(imageExtension),
    width: metadata.width,
    height: metadata.height,
    byteLength: imageBytes.length,
    originalInputPath: projectPath(sourceImagePath),
  },
  source: request.source,
  aiAssistedColdStart: request.aiAssistedColdStart ?? null,
  conditionBinding: request.conditionBinding ?? null,
  ...(measuredPurpose ? { measuredWindowPurpose: measuredPurpose } : {}),
  rebuild64Sequence: request.rebuild64Sequence ?? null,
  worldBinding: request.worldBinding ?? {},
  classification: request.classification,
  reviews: {
    machineReviewStatus: "not_started",
    ipReviewStatus: currentPolicyIntake ? "provenance_evidence_bound_review_pending"
      : blocked ? "blocked_by_source" : "pending_review",
  },
  ...(currentPolicyIntake ? { sourceCorrection: {
    schemaVersion: "source-correction-original-record-v1",
    intakeRequest: { path: projectPath(archivedRequestPath), sha256: sha256(requestBytes) },
    intakeEvidence: currentEvidenceBinding,
    parentSampleId: request.sourceCorrection.parentSampleId,
    split: "train", trainingQualified: false,
  } } : {}),
  copiedArtifacts,
  requestPath: projectPath(archivedRequestPath),
  recordPath: projectPath(recordPath),
  relativeDirectory: projectPath(recordDirectory),
  trainingEligibility: currentPolicyIntake ? "ai_assisted_cold_start_pending_review" : "not_yet_registered",
  independentTrainingEligible: false,
  aiAssistedColdStartEligible: false,
  registeredSampleId: null,
  createdAtUtc,
  createdAtAsiaShanghai: formatShanghai(createdAtUtc),
  updatedAtUtc: createdAtUtc,
  updatedAtAsiaShanghai: formatShanghai(createdAtUtc),
  automaticStorage: true,
}
writeJson(stagingRecordPath, record)

const indexRecord = {
  recordId: record.recordId,
  categoryId: record.categoryId,
  title: record.title,
  status: record.status,
  originalImage: record.originalImage,
  source: record.source,
  aiAssistedColdStart: record.aiAssistedColdStart,
  conditionBinding: record.conditionBinding,
  ...(record.measuredWindowPurpose ? { measuredWindowPurpose: record.measuredWindowPurpose } : {}),
  ...(record.sourceCorrection ? { sourceCorrection: record.sourceCorrection } : {}),
  rebuild64Sequence: record.rebuild64Sequence,
  worldBinding: record.worldBinding,
  classification: record.classification,
  createdAtUtc: record.createdAtUtc,
  createdAtAsiaShanghai: record.createdAtAsiaShanghai,
  updatedAtUtc: record.updatedAtUtc,
  updatedAtAsiaShanghai: record.updatedAtAsiaShanghai,
  relativeDirectory: record.relativeDirectory,
  recordPath: record.recordPath,
}

function hydrateIndexRecord(indexRecord, storedRecord) {
  return {
    ...indexRecord,
    source: storedRecord.source ?? null,
    aiAssistedColdStart: storedRecord.aiAssistedColdStart ?? null,
    conditionBinding: storedRecord.conditionBinding ?? null,
    rebuild64Sequence: storedRecord.rebuild64Sequence ?? null,
    worldBinding: storedRecord.worldBinding ?? {},
    classification: storedRecord.classification ?? {},
  }
}
const nextIndex = {
  schemaVersion: ORIGINAL_IMAGE_INDEX_SCHEMA_VERSION,
  collectionId: ORIGINAL_IMAGE_COLLECTION_ID,
  updatedAt: createdAtUtc,
  records: [...existingIndex.records, indexRecord],
}
if (currentSourceVerification) {
  currentSourceVerification.verifyStable()
  assert(sha256(fs.readFileSync(stagingImagePath)) === imageSha256, "stored source bytes differ")
  assert(sha256(fs.readFileSync(stagingRequestPath)) === sha256(requestBytes), "archived intake request differs")
}
function publishOriginal() {
  assert((fs.existsSync(indexPath) ? sha256(fs.readFileSync(indexPath)) : null) === existingIndexSha256,
    "original library index changed during intake; candidate evidence retained")
  commitStagingDirectory(stagingDirectory, recordDirectory)
  activeFinalDirectory = recordDirectory
  activeStagingDirectory = null
  writeJsonAtomic(indexPath, nextIndex)
  indexCommitted = true
  updateLibraryManifest(libraryManifestPath, nextIndex.records, createdAtUtc)
  activeFinalDirectory = null
  appendJsonLine(path.join(LIBRARY_ROOT, "events.jsonl"), {
    schemaVersion: "original-image-library-event-v1",
    action: "original_image_intaked",
    recordId,
    categoryId: record.categoryId,
    status: record.status,
    imageSha256,
    recordPath: record.recordPath,
    createdAtUtc,
    createdAtAsiaShanghai: record.createdAtAsiaShanghai,
  })
}

if (artistBinding) {
  const { registryRecordFiles, withRegistryWriter } = await import("./lib/complete-map-training-sample-registry.mjs")
  const registryBase = path.join(ROOT, "data/world-samples/registry")
  const { dictionaryVersionId } = readJson(resolveProjectPath("data/world-visual-data-dictionary/latest.json"))
  assert(typeof dictionaryVersionId === "string" && /^[a-z0-9][a-z0-9._-]+$/i.test(dictionaryVersionId), "invalid active dictionary identity")
  await withRegistryWriter(path.join(registryBase, dictionaryVersionId), () => {
    for (const version of fs.readdirSync(registryBase, { withFileTypes: true })) {
      if (!version.isDirectory()) continue
      for (const file of registryRecordFiles(path.join(registryBase, version.name, "records"))) {
        const row = readJson(file)
        if (row.imageSha256 === imageSha256 || row.taskPackageId === artistBinding.taskId) {
          assert(row.split === artistBinding.split, "original purpose conflicts with existing sample registration")
        }
      }
    }
    publishOriginal()
  })
} else {
  publishOriginal()
}

console.log(JSON.stringify({
  status: "original_image_intaked",
  recordId,
  intakeStatus: record.status,
  recordPath: record.recordPath,
  imagePath: projectPath(storedImagePath),
  imageSha256,
  indexPath: projectPath(indexPath),
  formalTrainingSampleCreated: false,
}, null, 2))

function readIndex(bytes) {
  if (bytes === null) return { schemaVersion: ORIGINAL_IMAGE_INDEX_SCHEMA_VERSION, collectionId: ORIGINAL_IMAGE_COLLECTION_ID, records: [] }
  const value = JSON.parse(bytes.toString("utf8"))
  assert(value.schemaVersion === ORIGINAL_IMAGE_INDEX_SCHEMA_VERSION, "original image index schema is invalid")
  assert(value.collectionId === ORIGINAL_IMAGE_COLLECTION_ID, "original image index collection is invalid")
  assert(Array.isArray(value.records), "original image index records are invalid")
  return value
}

function updateLibraryManifest(filePath, records, updatedAt) {
  const manifest = readJson(filePath)
  const aiColdStartCount = records.filter((item) => item.status === "ai_assisted_cold_start_intake" || item.status === "ai_assisted_cold_start_eligible").length
  writeJsonAtomic(filePath, {
    ...manifest,
    status: records.length === 0
      ? "empty_awaiting_high_resolution_pixel_style_original_records"
      : aiColdStartCount > 0
        ? "active_with_ai_assisted_cold_start_records"
        : "active_with_original_records",
    updatedAt,
    recordCount: records.length,
    aiAssistedColdStartRecordCount: aiColdStartCount,
  })
}

function copyEvidenceFiles(values, stagingRoot, finalRoot) {
  if (!values?.length) return []
  fs.mkdirSync(stagingRoot, { recursive: true })
  return values.map((value, index) => {
    const sourcePath = resolveProjectPath(value)
    assert(fs.existsSync(sourcePath) && fs.statSync(sourcePath).isFile(), `evidence file does not exist: ${value}`)
    const bytes = fs.readFileSync(sourcePath)
    const safeName = `${String(index + 1).padStart(3, "0")}-${path.basename(sourcePath)}`
    const stagingPath = path.join(stagingRoot, safeName)
    const finalPath = path.join(finalRoot, safeName)
    fs.writeFileSync(stagingPath, bytes, { flag: "wx" })
    return { path: projectPath(finalPath), originalPath: projectPath(sourcePath), sha256: sha256(bytes), byteLength: bytes.length }
  })
}

function sourceBlockReasons(request) {
  const reasons = []
  if (request.source.thirdPartyContentUsed) reasons.push("third_party_content_used")
  if (request.source.thirdPartyGenerativeModelUsed) reasons.push("third_party_generative_model_used")
  if (request.source.copiedFromExistingWork) reasons.push("copied_from_existing_work")
  if (["external_unreviewed", "external_model_generated", "online_model_generated", "openai_generated", "unknown"].includes(request.source.sourceType)) {
    reasons.push(`blocked_source_type:${request.source.sourceType}`)
  }
  return reasons
}

function argumentValue(name) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : null
}

function resolveProjectPath(value) {
  const resolved = path.resolve(ROOT, value)
  assert(resolved === ROOT || resolved.startsWith(`${ROOT}${path.sep}`), `path escapes project root: ${value}`)
  return resolved
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"))
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`)
}

function writeJsonAtomic(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${process.pid}.tmp`
  fs.writeFileSync(temporaryPath, `${JSON.stringify(value, null, 2)}\n`)
  fs.renameSync(temporaryPath, filePath)
}

function appendJsonLine(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.appendFileSync(filePath, `${JSON.stringify(value)}\n`)
}

function commitStagingDirectory(stagingDirectory, recordDirectory) {
  try {
    fs.renameSync(stagingDirectory, recordDirectory)
    return
  } catch (error) {
    if (!error || !["EPERM", "EBUSY"].includes(error.code)) throw error
  }

  assert(!fs.existsSync(recordDirectory), `record directory already exists: ${projectPath(recordDirectory)}`)
  fs.cpSync(stagingDirectory, recordDirectory, { recursive: true, errorOnExist: true, force: false })
  fs.rmSync(stagingDirectory, { recursive: true, force: true })
}

function normalizeImageExtension(filePath) {
  const extension = path.extname(filePath).toLowerCase()
  return extension === ".jpeg" ? ".jpg" : extension
}

function mediaTypeForExtension(extension) {
  return { ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" }[extension] ?? "application/octet-stream"
}

function projectPath(value) {
  return path.relative(ROOT, path.resolve(value)).replace(/\\/g, "/")
}

function projectRelativeTo(parent, child) {
  return path.relative(parent, child).replace(/\\/g, "/")
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex")
}

function formatShanghai(iso) {
  return `${new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(iso)).replace(" ", "T")}+08:00`
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
