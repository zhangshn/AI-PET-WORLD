import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import sharp from "sharp"
import { isDeepStrictEqual } from "node:util"
import { publishFileAtomic } from "./lib/atomic-file-publication.mjs"
import { archiveProblems, completeRegistrationJournal, registryRecordFiles, withRegistryWriter } from "./lib/complete-map-training-sample-registry.mjs"
import {
  REGISTRATION_REQUEST_SCHEMA_VERSION,
  SAMPLE_SCHEMA_VERSION,
  validateRegistrationRequest,
  validateRegisteredSampleRecord,
} from "./lib/complete-map-training-sample-contract.mjs"

const ROOT = process.cwd()
const registrationStartedAt = new Date().toISOString()
let activeRequestPath = null
let activeRequest = null
let registeredSampleCreated = false
process.on("uncaughtException", (error) => {
  const rejectionId = `sample-registration-rejected-${registrationStartedAt.replace(/[:.]/g, "-")}-${crypto.randomUUID()}`
  const record = {
    schemaVersion: "complete-map-sample-registration-rejection-v1",
    status: "rejected_or_failed",
    rejectionId,
    timestampUtc: registrationStartedAt,
    timestampAsiaShanghai: formatShanghai(registrationStartedAt),
    requestPath: activeRequestPath ? projectPath(activeRequestPath) : null,
    sampleType: activeRequest?.sampleType ?? null,
    sourceType: activeRequest?.sourceType ?? null,
    independentTrainingEligible: activeRequest?.independentTrainingEligible === true,
    reason: error instanceof Error ? error.message : String(error),
    registeredSampleCreated,
    automaticStorage: true,
  }
  const failureRoot = path.join(ROOT, ".runtime", "ai-painter", "sample-registration-rejections")
  const failurePath = path.join(failureRoot, `${rejectionId}.json`)
  writeJson(failurePath, record)
  writeJson(path.join(failureRoot, "latest.json"), { ...record, failurePath: projectPath(failurePath) })
  console.error(JSON.stringify(record, null, 2))
  process.exit(1)
})
const requestArg = argumentValue("--request")
assert(requestArg, `usage: node scripts/register-complete-map-training-sample.mjs --request <${REGISTRATION_REQUEST_SCHEMA_VERSION}.json>`)
const requestPath = resolveProjectPath(requestArg)
const requestBytes = fs.readFileSync(requestPath)
const request = JSON.parse(requestBytes.toString("utf8"))
activeRequestPath = requestPath
activeRequest = request
const dictionaryPointer = readJson(resolveProjectPath("data/world-visual-data-dictionary/latest.json"))
const dictionaryVersionId = dictionaryPointer.dictionaryVersionId
const requestFailures = validateRegistrationRequest(request, dictionaryVersionId)
assert(requestFailures.length === 0, `sample registration rejected: ${requestFailures.join(", ")}`)
const registryRoot = path.join(ROOT, "data", "world-samples", "registry", dictionaryVersionId)
const historicalOwnerDecision = ["complete_map_positive", "negative_sample"].includes(request.sampleType)
const historicalNotice = request.sampleType === "complete_map_positive"
  ? "historical positive approval cannot issue current qualification; submit the original to intake:original-image"
  : "historical owner rejection cannot create a current negative; use the applicable machine review"
if (historicalOwnerDecision) {
  const recorded = registryRecordFiles(path.join(registryRoot, "records")).some(file => {
    const row = readJson(file)
    return row.sampleType === request.sampleType && (!request.sampleId || row.sampleId === request.sampleId)
      && isDeepStrictEqual(readJson(resolveProjectPath(row.sourceRegistrationRequestPath)), request)
  })
  assert(recorded, historicalNotice)
}
const originalIndex = path.join(ROOT, "data/world-samples/original-image-library/natural-home-v1/index.json")
function checkOriginalPurpose(imageSha) {
  if (historicalOwnerDecision || !fs.existsSync(originalIndex)) return false
  let pendingOriginal = false
  const { records } = readJson(originalIndex)
  for (const row of records) {
    if (row.categoryId !== "complete-maps") continue
    const sameArchivedImage = row.originalImage?.path && row.relativeDirectory
      && sourceImagePath === path.resolve(ROOT, row.relativeDirectory, row.originalImage.path)
    const sameImage = sameArchivedImage || (imageSha && row.originalImage?.sha256 === imageSha)
    if (!sameImage && row.conditionBinding?.taskId !== request.taskPackageId) continue
    const original = readJson(resolveProjectPath(row.recordPath))
    assert(row.recordId === original.recordId && row.originalImage.sha256 === original.originalImage.sha256
      && isDeepStrictEqual(row.conditionBinding, original.conditionBinding)
      && isDeepStrictEqual(row.measuredWindowPurpose, original.measuredWindowPurpose), "original index differs from its record")
    const binding = original.conditionBinding
    if (original.measuredWindowPurpose)
      assert(original.measuredWindowPurpose.split === binding?.split, "original split differs from measured window purpose")
    if (!binding?.split) continue
    assert(binding.split === request.split, "registered split conflicts with bound original purpose")
    if (sameImage && (original.measuredWindowPurpose || original.trainingEligibility === "not_yet_registered"))
      pendingOriginal = true
  }
  return pendingOriginal
}
const sourceImagePath = resolveProjectPath(request.imagePath)
checkOriginalPurpose(null)
const independentEvidence = request.independentTrainingEligible === true
  ? validateAndHashIndependentEvidence(request, dictionaryVersionId)
  : null

assert(fs.existsSync(sourceImagePath) && fs.statSync(sourceImagePath).isFile(), "source image does not exist")
const imageBytes = fs.readFileSync(sourceImagePath)
const imageSha256 = sha256(imageBytes)
checkOriginalPurpose(imageSha256)
const imagePerceptualHash = await differenceHash(imageBytes)
const extension = path.extname(sourceImagePath).toLowerCase() === ".jpeg" ? ".jpg" : path.extname(sourceImagePath).toLowerCase()
const sampleId = request.sampleId ?? `sample-${request.sampleType}-${imageSha256.slice(0, 16)}`
assert(/^[a-z0-9][a-z0-9._-]{5,127}$/i.test(sampleId), "sampleId contains unsupported characters or length")

const imagePath = path.join(registryRoot, "images", `${imageSha256}${extension}`)
const recordPath = path.join(registryRoot, "records", `${sampleId}.json`)
const requestArchivePath = path.join(registryRoot, "requests", `${sampleId}.json`)
const createdAtUtc = new Date().toISOString()
const record = {
  ...request,
  schemaVersion: SAMPLE_SCHEMA_VERSION,
  sampleId,
  dictionaryVersionId,
  sourceRegistrationRequestOriginalPath: projectPath(requestPath),
  sourceRegistrationRequestPath: projectPath(requestArchivePath),
  sourceImageOriginalPath: projectPath(sourceImagePath),
  imagePath: projectPath(imagePath),
  imageSha256,
  imagePerceptualHash,
  recordPath: projectPath(recordPath),
  createdAtUtc,
  createdAtAsiaShanghai: formatShanghai(createdAtUtc),
  registeredByProgram: true,
  manualRecordFabrication: false,
  ...(independentEvidence ?? {}),
}
delete record.imagePathOriginal

const recordFailures = validateRegisteredSampleRecord(record, dictionaryVersionId)
assert(recordFailures.length === 0, `normalized sample record rejected: ${recordFailures.join(", ")}`)

const result = await withRegistryWriter(registryRoot, async () => {
  const pendingOriginal = checkOriginalPurpose(imageSha256)
  const records = registryRecordFiles(path.join(registryRoot, "records")).map(readJson)
  const existing = records.find(row => row.sampleId === sampleId)
  if (existing) {
    assert(existing.recordPath === projectPath(recordPath), "existing sample record path mismatch")
    const failures = validateRegisteredSampleRecord(existing, dictionaryVersionId)
    assert(!failures.length, `invalid existing sample record: ${failures.join(", ")}`)
    assert(existing.imageSha256 === imageSha256 && existing.imagePath === projectPath(imagePath), "registered image identity mismatch")
    assert(existing.sourceRegistrationRequestPath === projectPath(requestArchivePath), "registration archive path mismatch")
    const archived = readJson(requestArchivePath)
    assert(isDeepStrictEqual(archived, request), "archived and submitted requests differ")
    assert(!archiveProblems(archived, existing, dictionaryVersionId).length, "archived request differs from record")
    for (const [key, value] of Object.entries(independentEvidence ?? {}))
      assert(isDeepStrictEqual(existing[key], value), `independent evidence differs: ${key}`)
    assert(fs.existsSync(imagePath) && sha256(fs.readFileSync(imagePath)) === imageSha256, "registered image missing or altered")
    completeRegistrationJournal(registryRoot, records, null, verifyRecovery)
    return { status: "already_registered", sampleId, recordPath: projectPath(recordPath), imageSha256 }
  }
  // Only an exact replay above can reuse an archived Owner decision.
  assert(!historicalOwnerDecision, historicalNotice)
  assert(!pendingOriginal, "pending original has no verified machine decision for sample registration")
  completeRegistrationJournal(registryRoot, records, null, verifyRecovery)
  for (const existing of records) {
    assert(existing.imageSha256 !== imageSha256, `image already registered as sampleId=${existing.sampleId}`)
    const existingImagePath = resolveProjectPath(existing.imagePath)
    assert(fs.existsSync(existingImagePath), `registered image is missing: ${existing.sampleId}`)
    const existingBytes = fs.readFileSync(existingImagePath)
    assert(sha256(existingBytes) === existing.imageSha256, `registered image is altered: ${existing.sampleId}`)
    const existingPerceptualHash = existing.imagePerceptualHash ?? await differenceHash(existingBytes)
    const distance = hammingDistance(imagePerceptualHash, existingPerceptualHash)
    const normalizedDifference = await normalizedThumbnailDifference(imageBytes, existingBytes)
    if (distance <= 6 || normalizedDifference <= 4) {
      return { status: "near_duplicate_not_registered", sampleId, imageSha256, imagePerceptualHash, duplicateOfSampleId: existing.sampleId, duplicateOfImageSha256: existing.imageSha256, perceptualDistance: distance, normalizedThumbnailDifference }
    }
  }
  if (fs.existsSync(imagePath)) {
    assert(sha256(fs.readFileSync(imagePath)) === imageSha256, "existing image bytes differ")
  } else publishFileAtomic(imagePath, imageBytes, { exclusive: true })
  if (fs.existsSync(requestArchivePath)) {
    assert(isDeepStrictEqual(readJson(requestArchivePath), request), "existing request archive differs")
  } else publishFileAtomic(requestArchivePath, requestBytes, { exclusive: true })
  publishFileAtomic(recordPath, JSON.stringify(record, null, 2) + "\n", { exclusive: true })
  registeredSampleCreated = true
  completeRegistrationJournal(registryRoot, [...records, record], sampleId, verifyRecovery)
  return { status: "sample_registered", sampleId, recordPath: projectPath(recordPath), imagePath: projectPath(imagePath), imageSha256 }
})
console.log(JSON.stringify(result, null, 2))

function verifyRecovery(row) {
  const source = readJson(resolveProjectPath(row.sourceRegistrationRequestPath))
  const failures = [...validateRegisteredSampleRecord(row, dictionaryVersionId), ...archiveProblems(source, row, dictionaryVersionId)]
  assert(!failures.length, `cannot recover event for ${row.sampleId}: ${failures.join(", ")}`)
  assert(row.registeredByProgram === true && row.manualRecordFabrication === false, "missing program registration identity")
  assert(Number.isFinite(Date.parse(row.createdAtUtc)) && formatShanghai(row.createdAtUtc) === row.createdAtAsiaShanghai, "invalid original registration time")
  assert(row.recordPath === projectPath(path.join(registryRoot, "records", row.sampleId + ".json")), "registered path mismatch")
  assert(sha256(fs.readFileSync(resolveProjectPath(row.imagePath))) === row.imageSha256, "registered image bytes differ")
  if (source.independentTrainingEligible === true) {
    for (const [key, value] of Object.entries(validateAndHashIndependentEvidence(source, dictionaryVersionId)))
      assert(isDeepStrictEqual(row[key], value), `independent evidence differs: ${key}`)
  }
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

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex")
}

async function differenceHash(bytes) {
  const { data } = await sharp(bytes, { failOn: "error" }).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true })
  let bits = ""
  for (let y = 0; y < 8; y += 1) {
    for (let x = 0; x < 8; x += 1) bits += data[y * 9 + x] > data[y * 9 + x + 1] ? "1" : "0"
  }
  return BigInt(`0b${bits}`).toString(16).padStart(16, "0")
}

function hammingDistance(left, right) {
  let value = BigInt(`0x${left}`) ^ BigInt(`0x${right}`)
  let distance = 0
  while (value > 0n) {
    distance += Number(value & 1n)
    value >>= 1n
  }
  return distance
}

async function normalizedThumbnailDifference(leftBytes, rightBytes) {
  const left = await sharp(leftBytes, { failOn: "error" }).greyscale().resize(64, 48, { fit: "fill" }).raw().toBuffer()
  const right = await sharp(rightBytes, { failOn: "error" }).greyscale().resize(64, 48, { fit: "fill" }).raw().toBuffer()
  let total = 0
  for (let index = 0; index < left.length; index += 1) total += Math.abs(left[index] - right[index])
  return Math.round((total / left.length) * 10000) / 10000
}

function validateAndHashIndependentEvidence(value, currentDictionaryVersion) {
  const conditionPackPath = resolveProjectPath(value.conditionPackPath)
  assert(fs.existsSync(conditionPackPath) && fs.statSync(conditionPackPath).isFile(), "independent condition pack does not exist")
  const conditionPackBytes = fs.readFileSync(conditionPackPath)
  const conditionPack = JSON.parse(conditionPackBytes.toString("utf8"))
  assert(conditionPack.schemaVersion === "complete-world-visual-condition-pack-v1", "independent condition pack schema is invalid")
  assert(conditionPack.dictionaryVersionId === currentDictionaryVersion, "independent condition pack dictionary is stale")
  assert(conditionPack.taskId === value.taskPackageId, "independent condition pack task mismatch")
  const actualConditionHashes = conditionPack.channels?.map((channel) => channel.sha256) ?? []
  assert(JSON.stringify(actualConditionHashes) === JSON.stringify(value.conditionHashes), "independent condition hashes do not match condition pack")
  for (const channel of conditionPack.channels ?? []) {
    const channelPath = resolveProjectPath(channel.path)
    assert(fs.existsSync(channelPath) && fs.statSync(channelPath).isFile(), `condition channel missing: ${channel.id}`)
    assert(sha256(fs.readFileSync(channelPath)) === channel.sha256, `condition channel hash mismatch: ${channel.id}`)
  }

  const sourcePath = resolveProjectPath(value.sourcePath)
  assert(fs.existsSync(sourcePath) && fs.statSync(sourcePath).isFile(), "original visual source evidence does not exist")
  const evidencePaths = [...new Set([
    ...(value.ipProvenance.evidencePaths ?? []),
    ...(value.ipProvenance.assignmentAgreementPath ? [value.ipProvenance.assignmentAgreementPath] : []),
  ])]
  const ipEvidenceHashes = evidencePaths.map((evidencePath) => {
    const resolved = resolveProjectPath(evidencePath)
    assert(fs.existsSync(resolved) && fs.statSync(resolved).isFile(), `IP evidence file does not exist: ${evidencePath}`)
    const bytes = fs.readFileSync(resolved)
    return { path: projectPath(resolved), sha256: sha256(bytes), bytes: bytes.length }
  })
  return {
    sourceFileSha256: sha256(fs.readFileSync(sourcePath)),
    conditionPackFileSha256: sha256(conditionPackBytes),
    ipEvidenceHashes,
    ipProvenanceVerifiedByProgram: true,
  }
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
