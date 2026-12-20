import assert from "node:assert/strict"
import path from "node:path"
import sharp from "sharp"
import { sha256, SPLIT_COUNTS } from "./ai-painter-stage4-dataset-audit.mjs"
import { isCurrentPolicyAiAssistedColdStartSource } from "./original-image-library-contract.mjs"
import { GUIDE_REVIEW_PROGRAM, verifyGuideReviewParent, compareGuideIntakeEvidence, readGuideEvidence } from "./ai-painter-guide-source-review-parent.mjs"
import { THRESHOLD } from "./ai-painter-source-correction-review-v1.mjs"
import { auditStyleFeatures, extractStyleFeatures } from "./ai-assisted-style-fingerprint.mjs"
import { auditAiAssistedConditionAlignment } from "./ai-assisted-condition-alignment.mjs"
import { auditCompleteMapWorldFrameIntegrity } from "./complete-map-world-frame-integrity.mjs"

export const packages = "data/world-samples/ai-assisted-cold-start-dataset-packages"
const library = "data/world-samples/original-image-library/natural-home-v1"

const policyPath = "docs/game-world-generation/TRAINING_DATA_AND_SOURCE_POLICY.md"
const conditionContract = { path: "data/ai-painter/system-governance/ai-painter-complete-map-condition-contract-v1.json",
  sha256: "c8941c7730edb73c0b0a733bc877cf550184e2f3ab2adb08102fb0214d38cac2" }
export const originalIntakePrograms = Object.freeze(["scripts/intake-original-image.mjs", "scripts/lib/original-image-library-contract.mjs",
    "scripts/lib/ai-painter-source-correction-intake-v2.mjs", "scripts/lib/ai-painter-corrected-parent-replay.mjs",
    "scripts/lib/ai-painter-stage4-dataset-audit.mjs"])
export const intakePrograms = Object.freeze([...originalIntakePrograms, "scripts/lib/ai-painter-guide-source-dataset.mjs"])
const identity = ({ path, sha256 }) => ({ path, sha256 })

function parentArtifacts(reader, record) {
  if (record.sourceCorrection) {
    const prior = reader.bound(record.sourceCorrection.intakeEvidence)
    assert.equal(prior.split, "train")
    return { task: prior.task, guide: prior.guide }
  }
  const facts = record.conditionBinding
  return { taskPath: facts.taskPackagePath, taskPayloadSha256: facts.taskSha256,
    guide: { path: facts.guidePath, sha256: facts.guideSha256 } }
}

async function normalizedPixels(reader, input) {
  const normalization = reader.bound(input.normalization)
  assert.equal(normalization.candidateId, input.candidateId)
  assert.deepEqual(identity(normalization.raw), input.rawSource)
  assert.deepEqual(identity(normalization.normalized), input.image)
  assert.equal(normalization.sourceCrop, null)
  assert.equal(normalization.resampling.crop, false)
  assert.equal(normalization.resampling.kernel, "nearest")
  assert.equal(normalization.resampling.fit, "fill_exact_four_three_no_crop")
  const raw = reader.bytes(input.rawSource.path, input.rawSource.sha256)
  const normalized = reader.bytes(input.image.path, input.image.sha256)
  const source = sharp(raw, { failOn: "error", limitInputPixels: 64 * 1024 * 1024 })
  const target = sharp(normalized, { failOn: "error", limitInputPixels: 1024 * 768 })
  const sourceMeta = await source.metadata(), targetMeta = await target.metadata()
  assert(sourceMeta.width >= 1024 && sourceMeta.width * 3 === sourceMeta.height * 4 && !sourceMeta.hasAlpha, "opaque native 4:3 raw source required")
  assert(targetMeta.format === "png" && targetMeta.channels === 3 && targetMeta.width === 1024 && targetMeta.height === 768, "opaque 1024x768 RGB PNG required")
  assert.deepEqual(normalization.rawSize, { width: sourceMeta.width, height: sourceMeta.height })
  assert.deepEqual(normalization.normalizedSize, { width: 1024, height: 768 })
  const reproduced = await source.resize(1024, 768, { fit: "fill", kernel: sharp.kernel.nearest }).removeAlpha().raw().toBuffer()
  assert(reproduced.equals(await target.raw().toBuffer()), "normalization did not reproduce actual target pixels")
}

// Reject an invalid intake or policy before walking the published parent chain.
export function beginGuideInspection(reader, request, programs = intakePrograms) {
  assert(isCurrentPolicyAiAssistedColdStartSource(request), "invalid generator declaration")
  assert.equal(request.aiAssistedColdStart.generatorProvider, "openai")
  assert.equal(request.aiAssistedColdStart.generatorSystem, "built_in_image_generation")
  const input = request.sourceCorrection
  assert.equal(input.schemaVersion, "source-correction-intake-evidence-request-v2")
  assert.equal(input.sourcePolicy.path, policyPath)
  const document = reader.bytes(policyPath, input.sourcePolicy.sha256).toString("utf8")
  const version = /^文档版本：`(AI-PAINTER-DATA-PROVENANCE-\d+\.\d+)`$/m.exec(document)?.[1]
  assert(version && version === request.aiAssistedColdStart.policyVersion, "current source policy version differs")
  assert.equal(input.parentCorrectionRecord, undefined, "guide-only request cannot take an edit target")
  assert.equal(input.editTarget, undefined, "guide-only request cannot take an edit target")
  for (const field of ["conditionFiles","layerFiles","reviewFiles","rightsFiles"]) {
    assert(!request[field]?.length, "guide-only intake does not accept auxiliary attachments")
  }
  return parent => inspectGuideSource(reader, request, parent, programs, version)
}

// Re-read both parent files so a changed manifest or index cannot survive
// the handoff from the recursive verifier.
async function inspectGuideSource(reader, request, { manifest, source }, programs, version) {
  const input = request.sourceCorrection
  assert.deepEqual(reader.bound(input.parentDataset), manifest, "parent bytes changed during verification")
  assert.deepEqual(reader.bound(manifest.sourceIndex), source, "parent index changed during verification")
  const parent = source.samples.find(row => row.sampleId === input.parentSampleId)
  assert(parent && parent.split === "train", "same train sample required")
  assert(!source.samples.some(row => row.sampleId === request.recordId), "new correction requires a new identity")
  assert.deepEqual(input.parentSourceRecord, parent.sourceRecord, "parent source record differs")
  assert.deepEqual(input.conditionPack, parent.conditionPack, "parent condition differs")
  const oldRecord = reader.bound(parent.sourceRecord), pack = reader.bound(parent.conditionPack)
  assert.equal(oldRecord.recordId, parent.sampleId)
  assert.equal(pack.worldId, parent.grouping.worldId)
  assert.deepEqual(request.worldBinding, oldRecord.worldBinding)
  assert.deepEqual(request.classification, oldRecord.classification)
  const original = parentArtifacts(reader, oldRecord)
  if (original.task) assert.deepEqual(input.task, original.task, "task file differs from published correction")
  else assert.equal(input.task.path, original.taskPath, "task path differs from published source")
  assert.deepEqual(input.guide, original.guide, "guide differs from published source")
  const task = reader.bound(input.task)
  const { taskSha256, ...taskPayload } = task
  assert.equal(sha256(Buffer.from(JSON.stringify(taskPayload))), taskSha256, "canonical task payload differs")
  assert.equal(taskSha256, pack.taskSha256, "canonical task differs from bound conditions")
  if (original.taskPayloadSha256) assert.equal(taskSha256, original.taskPayloadSha256, "canonical task differs from published source")
  assert.equal(task.worldId, pack.worldId); assert.equal(task.tick, pack.tick); assert.equal(task.taskId, pack.taskId)
  assert.equal(pack.sourceBindings.taskPackagePath, input.task.path)
  assert.equal(request.conditionBinding?.worldId, pack.worldId)
  assert.equal(request.conditionBinding.tick, pack.tick)
  assert.equal(request.conditionBinding.taskId, pack.taskId)
  assert.equal(request.conditionBinding.conditionPackPath, parent.conditionPack.path)
  assert.deepEqual(input.worldFacts, { path: task.sourceBindings.naturalizedWorldFactsPath, sha256: task.sourceBindings.naturalizedWorldFactsSha256 }, "WorldFacts differ")
  reader.bound(input.worldFacts)
  const objects = rows => rows.map(({ objectId, kind, footprint, blocksMovement }) => ({ objectId, kind, footprint, blocksMovement }))
  assert.deepEqual(objects(pack.objectInstanceTable), objects(task.spatialLayers.objectFootprints))
  const order = reader.bound(conditionContract).tensorContract.channelOrder
  assert.equal(order.length, 23); assert.deepEqual(pack.channels.map(c => c.id), order)
  for (const c of pack.channels) {
    const meta = await sharp(reader.bytes(c.path, c.sha256)).metadata()
    assert(meta.format === "png" && meta.width === 1024 && meta.height === 768 && meta.channels === 1, "invalid condition channel")
  }
  const guideManifestPath = path.posix.join(path.posix.dirname(parent.conditionPack.path), "condition-guide-manifest.json")
  assert.equal(input.guideManifest.path, guideManifestPath)
  const guide = reader.bound(input.guideManifest)
  assert.equal(guide.conditionPackPath, parent.conditionPack.path); assert.equal(guide.conditionPackSha256, pack.conditionPackSha256)
  assert.equal(guide.worldId, pack.worldId); assert.equal(guide.taskId, pack.taskId); assert.equal(guide.tick, pack.tick)
  assert.deepEqual(input.guide, { path: guide.guidePath, sha256: guide.guideSha256 })
  reader.bytes(input.guide.path, input.guide.sha256)
  const prompt = reader.bound(input.promptEvidence)
  if (prompt.candidateId !== undefined) assert.equal(prompt.candidateId, request.recordId)
  assert.equal(prompt.sourceSampleId, parent.sampleId)
  assert.deepEqual(identity(prompt.parentDataset), identity(input.parentDataset), "generation parent differs")
  assert.deepEqual(identity(prompt.parentSourceRecord), identity(input.parentSourceRecord))
  assert.equal(prompt.split, "train"); assert.equal(prompt.validationImagesUsed, false); assert.equal(prompt.validationGeometryUsed, false)
  assert.equal(prompt.editTarget, undefined); assert.equal(prompt.parentCorrectionRecord, undefined)
  assert(prompt.priorSourceCorrection == null && prompt.challengeRegressionInputs === false, "only the same-sample guide is permitted")
  assert.deepEqual(prompt.conditionPack, input.conditionPack); assert.deepEqual(prompt.spatialReference, input.guide)
  assert.deepEqual(prompt.toolReferenceImages, [input.guide.path], "only the same-sample guide can be referenced")
  assert.equal(prompt.generationMethod, "built_in_image_generation_authoritative_guide_only")
  assert(typeof prompt.prompt === "string" && prompt.prompt.trim(), "explicit generation instructions required")
  assert.equal(request.imagePath, input.image.path)
  const dir = path.posix.dirname(input.promptEvidence.path)
  assert(dir.startsWith(".runtime/ai-painter/") && dir.endsWith("/"+request.recordId), "artifacts require a candidate-specific runtime directory")
  for (const key of ["rawSource","image","normalization"]) assert.equal(path.posix.dirname(input[key].path), dir)
  assert(!source.samples.some(row => [input.image.sha256,input.rawSource.sha256].includes(row.image.sha256)), "candidate reuses an existing source RGB")
  await normalizedPixels(reader, { ...input, candidateId: request.recordId })
  for (const logical of programs) reader.bytes(logical)
  reader.verifyStable()
  return { verifyStable: () => reader.verifyStable(), receipt: {
    schemaVersion: "source-correction-intake-evidence-v2", checkedAtUtc: new Date().toISOString(),
    sourcePolicy: input.sourcePolicy, policyVersion: version, conditionContract, parentDataset: input.parentDataset,
    parentDatasetId: manifest.packageId, parentSampleId: parent.sampleId, parentSourceRecord: parent.sourceRecord,
    parentRgb: parent.image, conditionPack: parent.conditionPack, task: input.task, worldFacts: input.worldFacts,
    guideManifest: input.guideManifest, guide: input.guide, promptEvidence: input.promptEvidence, rawSource: input.rawSource,
    image: input.image, normalization: input.normalization, capacitySlotId: parent.capacitySlotId, split: "train",
    immutableInputs: reader.receipts(), programBindings: reader.receipts().filter(r => programs.includes(r.path)),
    normalizedPixelsReproduced: true, byteBindingsVerified: true,
    externalGeneratorTransportIndependentlyVerified: false, machineReviewStatus: "not_started", trainingQualified: false
  } }
}

export function readCorrectionRecord(reader, intakeRecord) {
  const record = reader.bound(intakeRecord)
  assert.match(record.recordId, /^[a-z0-9][a-z0-9_-]{1,95}$/)
  const directory = library + "/complete-maps/" + record.recordId
  assert.equal(intakeRecord.path, directory + "/record.json")
  assert.equal(record.recordPath, intakeRecord.path)
  assert.equal(record.relativeDirectory, directory)
  const intake = reader.bound(record.sourceCorrection.intakeRequest)
  if (intake.sourceCorrection.schemaVersion === "source-correction-intake-evidence-request-v1") {
    return null
  }
  assert.equal(intake.sourceCorrection.schemaVersion, "source-correction-intake-evidence-request-v2")
  assert.equal(record.schemaVersion, "original-image-record-v1")
  assert.equal(record.status, "ai_assisted_cold_start_intake")
  assert.equal(record.recordId, intake.recordId)
  assert.equal(record.independentTrainingEligible, false)
  assert.equal(record.aiAssistedColdStartEligible, false)
  for (const field of ["classification","conditionBinding","worldBinding","aiAssistedColdStart"]) {
    assert.deepEqual(record[field], intake[field])
  }
  const members = reader.json(library + "/index.json").records.filter(row => row.recordId === record.recordId)
  assert.equal(members.length, 1, "correction must have one original-library entry")
  assert.equal(members[0].recordPath, record.recordPath)
  assert.equal(members[0].originalImage.sha256, record.originalImage.sha256)

  return { record, intake }
}

export function prepareCorrection(reader, intakeRecord, record, verified) {
  const directory = record.relativeDirectory
  const actual = verified.receipt
  compareGuideIntakeEvidence(reader, reader.bound(record.sourceCorrection.intakeEvidence), actual)
  const parentBinding = actual.parentDataset
  const parent = reader.bound(parentBinding)
  const samples = reader.bound(parent.sourceIndex).samples
  const previous = samples.find(row => row.sampleId === actual.parentSampleId)
  assert(previous && previous.split === "train" && previous.contribution, "one original training contribution is required")
  assert.equal(record.sourceCorrection.parentSampleId, previous.sampleId)
  assert.deepEqual(previous.conditionPack, actual.conditionPack)
  assert.equal(record.originalImage.sha256, actual.image.sha256)
  const image = { path: directory + "/" + record.originalImage.path, sha256: actual.image.sha256 }
  reader.bytes(image.path, image.sha256)
  assert(samples.every(row => row.image.sha256 !== image.sha256 && row.sampleId !== record.recordId),
    "new source duplicates a parent member")

  const replacement = { ...previous, sampleId: record.recordId, image, sourceRecord: intakeRecord,
    sourceCorrection: record.sourceCorrection.intakeEvidence, parentSampleId: previous.sampleId,
    parentContributionForLineageOnly: previous.contribution, useQualification: "draft_not_released" }
  delete replacement.contribution
  delete replacement.sourceSampleIndex
  delete replacement.sourceContributionIndex
  const rows = samples.map(row => row === previous ? replacement : row)
  const identity = "source-correction64-" + sha256(Buffer.from(JSON.stringify({
    parentDataset: parentBinding, intakeRecord, samples: rows,
  })))
  return { identity, record, image, intakeRecord, parent, parentBinding, previous, rows, verified }
}

export function draftArtifacts(prepared, reader, createdAtUtc) {
  const { identity, record, intakeRecord, parent, parentBinding, previous, rows } = prepared
  assert.equal(new Date(createdAtUtc).toISOString(), createdAtUtc, "invalid draft creation date")
  const files = new Map()
  function add(name, payload) {
    const bytes = Buffer.from(JSON.stringify(payload, null, 2) + "\n")
    files.set(name, bytes)
    return { path: packages + "/" + identity + "/" + name, sha256: sha256(bytes) }
  }
  const index = add("source-index.json", { schemaVersion: "source-correction-dataset-source-index-v1",
    packageId: identity, sampleCount: rows.length, parentSourceIndex: parent.sourceIndex, samples: rows })
  const splits = {}
  for (const [split, count] of Object.entries(SPLIT_COUNTS)) {
    const membership = reader.bound(parent.splits[split])
    const sampleIds = membership.sampleIds.map(id => id === previous.sampleId ? record.recordId : id)
    assert.equal(sampleIds.length, count)
    assert.deepEqual(sampleIds, rows.filter(row => row.split === split).map(row => row.sampleId))
    splits[split] = add("splits/" + split + ".json", { schemaVersion: "source-correction-dataset-membership-v1",
      packageId: identity, split, sampleIds })
  }
  const manifest = add("manifest.json", { schemaVersion: "source-correction-dataset-candidate-v1",
    packageId: identity, candidateIdentity: identity, datasetReleaseIdentity: null, createdAtUtc,
    status: "draft_not_released", immutable: true, sampleCount: rows.length, splitCounts: SPLIT_COUNTS,
    parentDataset: parentBinding, sourceIndex: index, splits, replacedSample: previous.sampleId,
    replacementRecord: intakeRecord, inheritedRows: rows.length - 1, blockingGates: ["dataset_release_not_created"],
    canStartFormalTraining: false, trainingEligible: false, capabilityReleased: false,
    original64Modified: false, originalSplitsModified: false, currentDatasetSelected: false })
  return { files, manifest }
}

export async function measureGuideRelease(reader, request, candidate, prepared) {
  const { record, identity, image, verified } = prepared
  const { files, manifest } = draftArtifacts(prepared, reader, candidate.createdAtUtc)
  assert.deepEqual(manifest, request.candidateManifest, "draft identity or manifest differs from direct parent reconstruction")
  for (const [name, bytes] of files) reader.bytes(packages + "/" + identity + "/" + name, sha256(bytes))
  const review = reader.bound(request.sourceReview)
  assert.equal(review.recordId, record.recordId, "foreign source review")
  readGuideEvidence(reader, { path: GUIDE_REVIEW_PROGRAM, sha256: review.reviewerProgramSha256 })
  for (const ref of review.evidencePaths) readGuideEvidence(reader, ref)
  for (const ref of verified.receipt.immutableInputs) reader.bytes(ref.path, ref.sha256)
  const threshold = reader.bound(THRESHOLD)
  const features = await extractStyleFeatures(image.path)
  assert.equal(features.imageSha256, image.sha256)
  const checks = {
    style: auditStyleFeatures(features, reader.bound(threshold.styleFingerprint)),
    condition: await auditAiAssistedConditionAlignment({ record, imagePath: image.path }),
    frame: await auditCompleteMapWorldFrameIntegrity({ record, imagePath: image.path }),
  }
  assert(Object.values(checks).every(check => check.passed === true && check.issues.length === 0),
    "retained source component check failed")
  verifyGuideReviewParent({ reader, directory: record.relativeDirectory, recordId: record.recordId,
    imagePath: image.path, imageSha256: image.sha256, parentReview: request.sourceReview, checks })
  reader.bytes("scripts/lib/ai-painter-guide-source-dataset.mjs")
  verified.verifyStable()
  reader.verifyStable()
  return { manifest, image, inputBindings: reader.receipts().filter(ref => ref.path !== library + "/index.json") }
}
