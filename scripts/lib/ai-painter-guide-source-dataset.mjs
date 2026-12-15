import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { createReader, sha256, SPLIT_COUNTS } from "./ai-painter-stage4-dataset-audit.mjs"
import { verifyGuideOnlySourceCorrection } from "./ai-painter-source-correction-intake-v2.mjs"
import { buildSourceCorrectionDatasetCandidate } from "./ai-painter-source-correction-intake-v1.mjs"
import { verifySourceCorrectionPublication } from "./ai-painter-source-correction-publication-v1.mjs"
import { GUIDE_REVIEW_PROGRAM, verifyGuideReviewParent, compareGuideIntakeEvidence, readGuideEvidence } from "./ai-painter-guide-source-review-parent.mjs"
import { THRESHOLD } from "./ai-painter-source-correction-review-v1.mjs"
import { auditStyleFeatures, extractStyleFeatures } from "./ai-assisted-style-fingerprint.mjs"
import { auditAiAssistedConditionAlignment } from "./ai-assisted-condition-alignment.mjs"
import { auditCompleteMapWorldFrameIntegrity } from "./complete-map-world-frame-integrity.mjs"

const packages = "data/world-samples/ai-assisted-cold-start-dataset-packages"
const library = "data/world-samples/original-image-library/natural-home-v1"

async function prepareCorrection(root, reader, intakeRecord) {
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

  const verified = await verifyGuideOnlySourceCorrection({ root, request: intake })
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

function draftArtifacts(prepared, reader, createdAtUtc) {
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

export async function buildRegisteredCorrectionDraft({ root, request }) {
  assert.equal(request.schemaVersion, "source-correction-dataset-request-v1")
  const reader = createReader(root)
  const prepared = await prepareCorrection(root, reader, request.intakeRecord)
  if (!prepared) return buildSourceCorrectionDatasetCandidate({ root, request })
  const { identity, verified } = prepared
  const rootPath = fs.realpathSync(root)
  const outputRoot = fs.realpathSync(path.join(root, packages))
  assert.equal(outputRoot, path.join(rootPath, packages), "package output outside project package directory")
  const destination = path.join(outputRoot, identity)
  assert(!fs.existsSync(destination), "candidate already exists; immutable packages cannot be overwritten")
  const temporary = fs.mkdtempSync(path.join(outputRoot, ".draft-"))
  try {
    const { files, manifest } = draftArtifacts(prepared, reader, new Date().toISOString())
    fs.mkdirSync(path.join(temporary, "splits"))
    for (const [name, bytes] of files) fs.writeFileSync(path.join(temporary, name), bytes, { flag: "wx" })
    verified.verifyStable()
    reader.verifyStable()
    fs.renameSync(temporary, destination)
    return { status: "draft_not_released", packageId: identity, manifest, datasetReleaseIdentity: null,
      trainingStarted: false, trainingEligible: false }
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true })
  }
}

export async function verifyRegisteredCorrectionRelease({ root, request }) {
  assert.equal(path.resolve(root), process.cwd())
  assert.equal(request.schemaVersion, "source-correction-dataset-release-request-v1")
  assert.equal(request.operation, "verify")
  const reader = createReader(root)
  const candidate = reader.bound(request.candidateManifest)
  const prepared = await prepareCorrection(root, reader, candidate.replacementRecord)
  if (!prepared) return verifySourceCorrectionPublication({ root, request })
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
  return { schemaVersion: "source-correction-publication-verification-v1", candidateManifest: manifest,
    sourceReview: request.sourceReview, replacementRecord: candidate.replacementRecord,
    parentDataset: prepared.parentBinding, parentSampleId: prepared.previous.sampleId, imageSha256: image.sha256,
    inputBindings: reader.receipts().filter(ref => ref.path !== library + "/index.json"),
    reviewScope: "retained_mvp_source_components_only", omittedAuditsClaimedPassed: false }
}
