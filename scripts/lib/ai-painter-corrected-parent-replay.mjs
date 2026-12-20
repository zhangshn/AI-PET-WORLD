import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { AsyncLocalStorage } from "node:async_hooks"
import {fileURLToPath} from "node:url"
import sharp from "sharp"
import {createReader, sha256, SPLIT_COUNTS} from "./ai-painter-stage4-dataset-audit.mjs"
import {extractStyleFeatures, auditStyleFeatures} from "./ai-assisted-style-fingerprint.mjs"
import {auditAiAssistedConditionAlignment} from "./ai-assisted-condition-alignment.mjs"
import {auditCompleteMapWorldFrameIntegrity} from "./complete-map-world-frame-integrity.mjs"
import { verifySourceCorrectionPublication } from "./ai-painter-source-correction-publication-v1.mjs"
import { retainedGuidePath } from "./ai-painter-guide-source-review-parent.mjs"
import { openStorageCatalog } from "./ai-pet-world-storage-catalog.mjs"
import { verifyAiPainterProgramEventCommitted } from "./ai-painter-program-event-store.mjs"

const project = fs.realpathSync(fileURLToPath(new URL("../../", import.meta.url)))
const packageId = "stage4-src64-4c32aee371b5fcaaa36b316199c7e7560892af7c0a5b908cfd6a6d44b4f0e6f7"
const publishedPath = "data/world-samples/ai-assisted-cold-start-dataset-packages/" + packageId + "/manifest.json"
const publishedSha = "499daf40061da91ce1e367ee5c4e3493491b5e5c1701806d8c4246502e73cd23"
const archive = ".runtime/ai-painter/source-correction-publications/9840bc46c6e63484e458b6e76e757b107438ffca1e3c521d5965a24c2d883812/"
const docs = "data/ai-painter/system-governance/document-baselines/"
const dataPolicy = "docs/game-world-generation/TRAINING_DATA_AND_SOURCE_POLICY.md"
const entry = "scripts/build-ai-assisted-cold-start-dataset-package.mjs"
// Resolve only registered (logical name, digest) pairs to retained bytes.
const snapshots = [
  ...[
    ["ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py", "70719b2644e72ecccd744c710a7a9fdeaeb7138a1002f2d9a81fa7b60c9e64d4"],
    ["scripts/lib/ai-painter-source-correction-publication-v1.mjs", "fa967badeb11962a4938d319a4f818bd5548c6a203b7f944fd7fded8b6411fb6"],
  ].map(([name, hash]) => [name, hash, archive + "retained-programs/" + hash + ".source"]),
  [entry, "b627612714dc1e8d5ce4196b21dfe0ed0008f517cf7b01a570dbbb4346e33dec",
    ".runtime/ai-painter/controller-repair-reviews/historical-source-replay-295-20261104/historical-inputs/" + entry],
  [dataPolicy, "e1555cd191c87766fc29b55b56616991cfdf8c5fc7f69f1fa5bc22718b763db6", docs + "ai-painter-data-policy-1.7-e1555cd1.txt"],
  [dataPolicy, "66c537ceba18642698173c79d4f1d0aa2440cf6502ef6e5c6972402eb12b9448", docs + "ai-painter-data-policy-1.10-66c537ce.txt"],
  ["docs/game-world-generation/REVIEW_AUTOMATION_AND_STORAGE_SPEC.md", "48d9b177df5936bdd3898e6743f703a97a2f5f490ec0ba22d748601aa1493909", docs + "review-storage-1.25-48d9b177.txt"],
  ["data/world-samples/original-image-library/natural-home-v1/index.json", "a90920224d7ed8c79f7530f600d9cc7ebe76f35aec0ce848c6ab73c8059bc7a4", archive + "original-library-index-a9092022.json"],
  ["scripts/review-ai-assisted-cold-start-image.mjs", "ea46241fc667795faa7685699cc0859a9838b7753e78dd36e42191551e4419dd", archive + "review-entry-ea46241f.mjs"],
  ["scripts/run-ai-assisted-cold-start-review-pipeline.mjs", "3206698a963fc0ea8318b7a460abe09f0daf1593b359564545da8b5ad563ff83", archive + "pipeline-entry-3206698a.mjs"],
]
const digest = value => sha256(Buffer.from(JSON.stringify(value)))
const lineage = new AsyncLocalStorage()
const correctionSchema = "ai-painter-stage4-source-correction-release-v1"
const replayProgram = "scripts/lib/ai-painter-corrected-parent-replay.mjs"
const previousReplay = "2e5d0cbeb92231d2a575ff6339595fc10e1d57c1f83ea91dc2352506094a043d"
const guideArchive = ".runtime/ai-painter/source-correction-publications/25688fdaa2a29dd38d4eb7a139353e05fe8c8e5582f33b6b704e74a5ab21ec67/retained-programs/"
const guideSnapshots = new Map([
  [replayProgram, previousReplay],
  ["ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py", "86fdb716fabc209db4b58e8694ae611391174c9d677c7cfdaca39ca9b8cb63a1"],
])

// These seven immutable evidence files belong to the last release before
// separating the intake and dataset readers. Their contents are never executed.
const retainedDirectory = ".runtime/ai-painter/source-correction-publications/47a93bcdcd24e3dd5c29621edd7af0f38fee285ce5ae08a7364bfc77d9e665ce/retained-programs/"
const retainedFiles = new Map([
  [entry, "d8eb33e0b8ee7aaa3c0c77b25ee100611fc98f45d91b86387b51db1359d37018"],
  ["ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py", "414b3acab93ed12830d6a6604d7db636822ebc7cc7a831b36d6966cfcc64457e"],
  ["scripts/lib/ai-painter-guide-source-dataset.mjs", "fa4b627db8c7881606460d5b567f27a4d015f1c930de4af6a55a4bf3c48325bc"],
  ["scripts/lib/ai-painter-source-correction-intake-v2.mjs", "3440108c0526cfb0bc2da7e317c2a8a3166b848e353ef5d7ab99124cf772ba8d"],
  [replayProgram, "e178641726d2e73394131103f0646a97fc12a983857bde83c63623efa14db3e9"],
  ["docs/game-world-generation/REVIEW_AUTOMATION_AND_STORAGE_SPEC.md", "6b3d3eb0c1385d8e0bede9053aa4a8bed0819613bab477f3995562175f3fa408"],
  [dataPolicy, "3a98a62e719a793ed55173688434cbb655ff12b9bc077fab5eac8ace2fd5a93e"],
])
const datasetProgram = "scripts/lib/ai-painter-guide-source-dataset.mjs"
const intakeProgram = "scripts/lib/ai-painter-source-correction-intake-v2.mjs"
const reviewPolicy = "docs/game-world-generation/REVIEW_AUTOMATION_AND_STORAGE_SPEC.md"

// Keep original receipt paths when reconstructing a committed verification.
// The underlying reader verifies the physical retained bytes again on close.
// Only the intake and dataset programs and the two policy documents require
// logical projection. Parent readers retain their explicit dual bindings.
function publicationReader(root) {
  const reader = createReader(root)
  const logicalNames = new Map()
  return {
    ...reader,
    bytes(logical, expected) {
      if (![datasetProgram, intakeProgram, dataPolicy, reviewPolicy].includes(logical)) {
        return reader.bytes(logical, expected)
      }
      const digest = retainedFiles.get(logical)
      if (expected !== undefined) assert.equal(expected, digest, "unrecognized retained evidence SHA")
      const physical = retainedDirectory + digest + ".source"
      logicalNames.set(physical, logical)
      return reader.bytes(physical, digest)
    },
    receipts() {
      return reader.receipts().map(ref => ({ ...ref, path: logicalNames.get(ref.path) ?? ref.path }))
        .sort((a,b) => a.path.localeCompare(b.path))
    },
  }
}

export function verifyRegisteredCorrectionRelease({ root, request }) {
  return verifyRelease(root, request, createReader)
}

async function verifyRelease(root, request, openReader) {
  assert.equal(path.resolve(root), process.cwd())
  assert.equal(request.schemaVersion, "source-correction-dataset-release-request-v1")
  assert.equal(request.operation, "verify")
  const { readCorrectionRecord, beginGuideInspection, prepareCorrection, measureGuideRelease,
    intakePrograms, originalIntakePrograms } = await import("./ai-painter-guide-source-dataset.mjs")
  const reader = openReader(root)
  const candidate = reader.bound(request.candidateManifest)
  const input = readCorrectionRecord(reader, candidate.replacementRecord)
  if (!input) return verifySourceCorrectionPublication({ root, request })
  const programs = openReader === publicationReader ? originalIntakePrograms : intakePrograms
  const inspect = beginGuideInspection(openReader(root), input.intake, programs)
  const parent = await verifyPublishedCorrectionParent({ root, binding: input.intake.sourceCorrection.parentDataset })
  const verified = await inspect(parent)
  const prepared = prepareCorrection(reader, candidate.replacementRecord, input.record, verified)
  const { manifest, image, inputBindings } = await measureGuideRelease(reader, request, candidate, prepared)
  return { schemaVersion: "source-correction-publication-verification-v1", candidateManifest: manifest,
    sourceReview: request.sourceReview, replacementRecord: candidate.replacementRecord,
    parentDataset: prepared.parentBinding, parentSampleId: prepared.previous.sampleId, imageSha256: image.sha256,
    inputBindings, reviewScope: "retained_mvp_source_components_only", omittedAuditsClaimedPassed: false }
}

function committedArtifact(reader, id, ref) {
  const row = openStorageCatalog().prepare("SELECT run_id, artifact_type, sha256, byte_size, physical_uri FROM artifacts WHERE logical_path=?").get(ref.path)
  assert(row && row.run_id === id && row.artifact_type === "dataset_release", "dataset artifact is not registered to this release")
  assert.equal(row.sha256, ref.sha256, "registered dataset digest differs")
  const bytes = reader.bytes(ref.path, ref.sha256)
  assert.equal(row.byte_size, bytes.length)
  assert.equal(row.physical_uri, fs.realpathSync(ref.path))
  if (ref.bytes !== undefined) assert.equal(bytes.length, ref.bytes, "binding size differs")
  return JSON.parse(bytes)
}

function retainedInput(reader, ref) {
  const archived = guideSnapshots.get(ref.path) === ref.sha256
  const physical = archived ? guideArchive + ref.sha256 + ".source"
    : retainedFiles.get(ref.path) === ref.sha256 ? retainedDirectory + ref.sha256 + ".source"
    : retainedGuidePath(ref)
  const bytes = reader.bytes(physical, ref.sha256)
  if (ref.bytes !== undefined) assert.equal(bytes.length, ref.bytes)
}

async function replayGuideRelease(root, binding, id) {
  const reader = createReader(root)
  const manifest = committedArtifact(reader, id, binding)
  const payload = manifest.identityPayload
  assert.equal(manifest.schemaVersion, correctionSchema)
  assert.equal(payload.schemaVersion, correctionSchema)
  assert.equal("stage4-src64-" + digest(payload), id, "published payload identity differs")
  assert.equal(manifest.packageId, id)
  assert.equal(manifest.datasetReleaseIdentity, id)
  assert.equal(manifest.status, "immutable_corrected_data_release_execution_pending")
  assert.equal(manifest.immutable, true)
  assert.equal(manifest.sampleCount, 64)
  assert.deepEqual(payload.splitCounts, SPLIT_COUNTS)
  verifyAiPainterProgramEventCommitted({id, runId:id, action:"publish_source_correction_dataset_v1",
    script:entry, kind:"review_completed", status:"info", evidencePath:binding.path})
  assert.equal(fs.realpathSync(payload.nodeRuntime.path), fs.realpathSync(process.execPath))
  assert.equal(payload.nodeRuntime.sha256, sha256(fs.readFileSync(process.execPath)))
  const firstPrograms = reader.json(publishedPath, publishedSha).identityPayload.verifierPrograms.map(ref => ref.path)
  assert.deepEqual(payload.verifierPrograms.map(ref => ref.path), [...firstPrograms,
    "scripts/lib/ai-painter-guide-source-dataset.mjs", "scripts/lib/ai-painter-source-correction-intake-v2.mjs",
    replayProgram, "scripts/lib/ai-painter-guide-source-review.mjs", "scripts/lib/ai-painter-guide-source-review-parent.mjs"])
  const original = payload.verifierPrograms.some(ref =>
    ref.path === datasetProgram && ref.sha256 === retainedFiles.get(datasetProgram))
  for (const ref of payload.verifierPrograms) {
    if (!original) {
      reader.bytes(ref.path, ref.sha256)
      continue
    }
    if ([entry, intakeProgram].includes(ref.path)) {
      assert.equal(ref.sha256, retainedFiles.get(ref.path), "mixed publication verifier versions")
    }
    retainedInput(reader, ref)
    // Bind the current verifier separately while replaying historical evidence.
    reader.bytes(ref.path)
  }

  const request = reader.bound(payload.verificationRequest)
  assert.deepEqual(request, {schemaVersion:"source-correction-dataset-release-request-v1", operation:"verify",
    candidateManifest:payload.candidateManifest, sourceReview:payload.sourceReview})
  const candidate = reader.bound(request.candidateManifest)
  assert.deepEqual(candidate.parentDataset, payload.parentDatasetRelease)
  const record = reader.bound(candidate.replacementRecord)
  const intake = reader.bound(record.sourceCorrection.intakeRequest)
  assert.equal(intake.sourceCorrection.schemaVersion, "source-correction-intake-evidence-request-v2")
  assert.deepEqual(intake.sourceCorrection.parentDataset, payload.parentDatasetRelease)
  // This also verifies the direct parent, original source pixels, registered
  // review and all six draft artifacts. The active ancestry is shared by the recursion.
  const actual = await verifyRelease(root, request, original ? publicationReader : createReader)
  const expected = structuredClone(payload.verification)
  for (const ref of expected.inputBindings) retainedInput(reader, ref)
  const oldReader = expected.inputBindings.find(ref => ref.path === replayProgram && [previousReplay, retainedFiles.get(replayProgram)].includes(ref.sha256))
  if (oldReader) {
    const bytes = reader.bytes(replayProgram)
    assert.equal(sha256(bytes), sha256(fs.readFileSync(fileURLToPath(import.meta.url))))
    oldReader.sha256 = sha256(bytes)
    oldReader.bytes = bytes.length
  }
  // The registered intake and reviewer referenced the then-live readers.
  // Their bytes remain mandatory in addition to the current readers used now.
  const priorBindings = expected.inputBindings.filter(ref => retainedGuidePath(ref) !== ref.path)
  for (const binding of priorBindings) {
    const logical = binding.path
    binding.path = retainedGuidePath(binding)
    const bytes = reader.bytes(logical)
    expected.inputBindings.push({path:logical, sha256:sha256(bytes), bytes:bytes.length})
  }
  if (priorBindings.length) expected.inputBindings.sort((a,b) => a.path.localeCompare(b.path))
  assert.deepEqual(actual, expected, "retained publication verification did not reproduce")
  const parent = reader.bound(payload.parentDatasetRelease)
  for (const field of ["channelOrder", "continuousChannelIds"]) assert.deepEqual(payload[field], parent.identityPayload[field])
  for (const field of ["requirements", "foundationQualification", "foundationCheckpoint"]) assert.deepEqual(manifest[field], parent[field])
  assert.deepEqual(manifest.foundationQualificationOrigin, parent.foundationQualificationOrigin ?? payload.parentDatasetRelease)
  assert.deepEqual(manifest.qualification, {datasetIdentityAndAssetsVerified:true, splitMembershipVerified:true,
    singleTrainReplacementVerified:true, retainedMvpSourceComponentsRecomputed:true, dataQualifiedForTraining:true,
    denoiserTrainingAllowed:true, foundationQualified:parent.qualification.foundationQualified, foundationRetrainedOnCorrection:false,
    oldDenoiserWeightInheritanceAllowed:false, executionQualified:false, gpuQualified:false, trainingAllowed:false})

  const directory = path.posix.dirname(binding.path)
  function artifact(name, ref) {
    assert.deepEqual(ref, {path:directory + "/" + name, sha256:payload.artifactHashes[name]})
    return committedArtifact(reader, id, ref)
  }
  const source = artifact("source-index.json", manifest.sourceIndex)
  const proposed = reader.bound(candidate.sourceIndex).samples
  const rows = proposed.map(row => row.sampleId === record.recordId
    ? {...row, sourceReview:request.sourceReview, useQualification:"retained_mvp_source_components_verified"} : row)
  assert.equal(rows.filter(row => row.sampleId === record.recordId).length, 1)
  assert.deepEqual(source, {schemaVersion:correctionSchema+":source-index", sampleCount:64, samples:rows, parentSourceIndex:parent.sourceIndex})
  assert.equal(digest(source.samples), payload.selectionReproductionSha256)
  assert.deepEqual(manifest.splitCounts, SPLIT_COUNTS)
  assert.deepEqual(Object.keys(manifest.splits).sort(), Object.keys(SPLIT_COUNTS).sort())
  for (const [split, count] of Object.entries(SPLIT_COUNTS)) {
    const ids = rows.filter(row => row.split === split).map(row => row.sampleId)
    assert.equal(ids.length, count)
    assert.deepEqual(artifact("splits/"+split+".json", manifest.splits[split]),
      {schemaVersion:correctionSchema+":membership", split, sampleIds:ids})
  }
  reader.verifyStable()
  return {manifest, source}
}

function checkMembership(manifest, rows, json) {
  assert.equal(rows.length, 64)
  assert.equal(new Set(rows.map(row => row.sampleId)).size, 64)
  assert.deepEqual(manifest.splitCounts, SPLIT_COUNTS)
  for (const [split, count] of Object.entries(SPLIT_COUNTS)) {
    const membership = json(manifest.splits[split])
    const ids = rows.filter(row => row.split === split).map(row => row.sampleId)
    assert.equal(ids.length, count)
    assert.equal(membership.split, split)
    assert.deepEqual(membership.sampleIds, ids, "split order differs: " + split)
  }
}

function checkParentLineage(parent, rows, bytes, json) {
  const fresh = json(parent.identityPayload.parentDatasetRelease)
  assert.deepEqual(parent.sourceIndex, fresh.sourceIndex)
  assert.deepEqual(parent.splits, fresh.splits)
  assert.deepEqual(parent.qualificationEvidence, fresh.qualificationEvidence)
  bytes(fresh.qualificationEvidence)
  for (const ref of Object.values(fresh.identityPayload)) if (ref?.path) bytes(ref)
  const foundation = json(parent.foundationQualification)
  assert.deepEqual(foundation.datasetManifest, parent.identityPayload.parentDatasetRelease)
  assert.deepEqual(foundation.checkpoint, parent.foundationCheckpoint)
  assert.equal(foundation.foundationStateSha256, parent.identityPayload.foundationStateSha256)
  assert.equal(foundation.foundationQualified, true)
  bytes(foundation.terminal)
  bytes(foundation.checkpoint)

  const regroup = json(fresh.identityPayload.candidateMembershipSource)
  assert.deepEqual(json(regroup.sourceIndex).samples, rows)
  checkMembership(regroup, rows, json)
  const proposal = json(regroup.identityPayload.proposal)
  assert.deepEqual(regroup.identityPayload.dependencyEvidence, regroup.identityPayload.proposal)
  assert.deepEqual(proposal.parentManifest, regroup.identityPayload.parentManifest)
  assert.equal(proposal.fullDataQualificationGranted, false)
  assert.equal(proposal.splitPlan.witness.length, rows.length)
  const original = json(regroup.identityPayload.parentManifest)
  for (const ref of Object.values(original.identityPayload)) if (ref?.path) bytes(ref)
  const originalRows = json(original.sourceIndex).samples
  checkMembership(original, originalRows, json)
  const base = json(original.identityPayload.parentRelease)
  assert.equal(base.samples.length, rows.length)
  for (const [i, row] of rows.entries()) {
    const old = originalRows[i], decision = proposal.splitPlan.witness[i]
    assert.deepEqual(decision, {sampleId:old.sampleId, split:old.split, proposedSplit:row.split})
    assert.deepEqual(row, {...old, sourceSplit:old.split, split:decision.proposedSplit, useQualification:"unverified_not_training_eligible"})
    for (const key of Object.keys(base.samples[i])) assert.deepEqual(originalRows[i][key], base.samples[i][key])
  }
}

async function checkCorrectionReview(identity, candidate, bytes, json) {
  const receipt = identity.verification
  const request = json(identity.verificationRequest)
  assert.deepEqual(request, {schemaVersion: "source-correction-dataset-release-request-v1", operation: "verify",
    candidateManifest: identity.candidateManifest, sourceReview: identity.sourceReview})
  const review = json(request.sourceReview), record = json(candidate.replacementRecord)
  const bindings = [...review.evidencePaths, request.candidateManifest, request.sourceReview].map(ref => ({
    path: ref.path, sha256: ref.sha256, bytes: bytes(ref).length,
  })).sort((a, b) => a.path.localeCompare(b.path))
  assert.deepEqual(receipt, {schemaVersion: "source-correction-publication-verification-v1", candidateManifest: request.candidateManifest,
    sourceReview: request.sourceReview, replacementRecord: candidate.replacementRecord, parentDataset: candidate.parentDataset,
    parentSampleId: candidate.replacedSample, imageSha256: record.originalImage.sha256, inputBindings: bindings,
    reviewScope: "retained_mvp_source_components_only", omittedAuditsClaimedPassed: false})

  const intake = json(record.sourceCorrection.intakeRequest).sourceCorrection
  const evidence = json(record.sourceCorrection.intakeEvidence)
  assert.equal(review.recordId, record.recordId)
  assert.deepEqual(review.identityPayload.record, bindings.find(ref => ref.path === candidate.replacementRecord.path))
  assert.equal(review.reviewerVersion, "source-correction-mvp-components-v2")
  assert.equal(review.passed, true)
  assert.deepEqual(review.issues, [])
  assert.equal(evidence.trainingQualified, false)
  assert.equal(evidence.split, "train")
  const prompt = json(intake.promptEvidence)
  assert.equal(prompt.sourceSampleId, candidate.replacedSample)
  assert.deepEqual(prompt.spatialReference, intake.guide)
  assert.deepEqual(prompt.inputRoles, ["same_train_edit_target", "same_train_authoritative_guide"])
  assert.equal(prompt.validationImagesUsed, false)
  assert.equal(prompt.validationGeometryUsed, false)
  assert.deepEqual(evidence.sourceDerivation.editTarget, intake.editTarget)
  assert.deepEqual(evidence.sourceDerivation.authoritativeGuide, intake.guide)
  bytes(intake.editTarget)
  bytes(intake.guide)
  assert.equal(review.reviewId, "source-correction-review-" + digest(review.identityPayload))
  assert.deepEqual(review.identityPayload.intakeRequest, record.sourceCorrection.intakeRequest)
  assert.deepEqual(review.identityPayload.intakeEvidence, record.sourceCorrection.intakeEvidence)
  assert.deepEqual(intake.parentDataset, candidate.parentDataset)
  assert.equal(intake.parentSampleId, candidate.replacedSample)
  assert.deepEqual(evidence.conditionPack, intake.conditionPack)
  assert.deepEqual(evidence.image, intake.image)
  assert.equal(evidence.image.sha256, record.originalImage.sha256)
  assert.equal(review.inputImageSha256, record.originalImage.sha256)
  const normalization = json(intake.normalization)
  assert.equal(normalization.raw.sha256, intake.rawSource.sha256)
  assert.equal(normalization.normalized.sha256, intake.image.sha256)
  assert.equal(normalization.sourceCrop, null)
  assert.equal(normalization.resampling.crop, false)
  assert.equal(normalization.resampling.fit, "fill_exact_four_three_no_crop")
  assert.equal(normalization.resampling.kernel, "nearest")
  const expectedPixels = await sharp(bytes(intake.rawSource)).resize(1024, 768, {fit: "fill", kernel: "nearest"}).removeAlpha().raw().toBuffer()
  assert(expectedPixels.equals(await sharp(bytes(intake.image)).removeAlpha().raw().toBuffer()), "source RGB normalization differs")
  const imagePath = record.relativeDirectory + "/" + record.originalImage.path
  const threshold = json(review.identityPayload.thresholdContract)
  const features = await extractStyleFeatures(imagePath)
  assert.equal(features.imageSha256, record.originalImage.sha256)
  const measurements = [auditStyleFeatures(features, json(threshold.styleFingerprint)),
    await auditAiAssistedConditionAlignment({record, imagePath}), await auditCompleteMapWorldFrameIntegrity({record, imagePath})]
  assert(measurements.every(check => check.passed && check.issues.length === 0))
  assert.deepEqual(measurements, [review.styleFingerprintAudit, review.semanticConditionAudit, review.worldFrameIntegrityAudit])
  assert.equal(review.status, "review_passed")
  assert.equal(review.formalQualificationGranted, false)
  return record
}

export async function verifyPublishedCorrectionParent({root, binding}) {
  assert.equal(fs.realpathSync(root), project, "historical parent must use the original repository")
  if (binding?.path !== publishedPath) {
    const match = /^data\/world-samples\/ai-assisted-cold-start-dataset-packages\/(stage4-src64-[a-f0-9]{64})\/manifest\.json$/.exec(binding?.path)
    assert(match, "unsupported published correction parent path")
    assert.match(binding.sha256, /^[a-f0-9]{64}$/, "invalid published parent SHA")
    const ancestors = lineage.getStore() ?? new Set()
    assert(!ancestors.has(match[1]), "cyclic published correction lineage")
    return lineage.run(new Set([...ancestors, match[1]]), () => replayGuideRelease(root, binding, match[1]))
  }
  assert.equal(binding.sha256, publishedSha, "unsupported published correction parent SHA")
  const reader = createReader(project)
  function bytes(ref) {
    assert.match(ref.sha256, /^[0-9a-f]{64}$/)
    const archived = snapshots.find(([name, hash]) => name === ref.path && hash === ref.sha256)
    const data = reader.bytes(archived ? archived[2] : ref.path, ref.sha256)
    if (ref.bytes !== undefined) assert.equal(data.length, ref.bytes, "binding size differs: " + ref.path)
    return data
  }
  const json = ref => JSON.parse(bytes(ref))
  const manifest = json(binding), identity = manifest.identityPayload
  assert.equal("stage4-src64-" + digest(identity), packageId)
  assert.equal(manifest.datasetReleaseIdentity, packageId)
  assert.equal(manifest.packageId, packageId)
  assert.equal(manifest.immutable, true)
  assert.equal(manifest.qualification.gpuQualified, false)
  assert.equal(manifest.qualification.executionQualified, false)
  assert.equal(manifest.qualification.trainingAllowed, false)
  for (const ref of identity.verifierPrograms) bytes(ref)
  assert.equal(fs.realpathSync(process.execPath), fs.realpathSync(identity.nodeRuntime.path))
  assert.equal(sha256(fs.readFileSync(process.execPath)), identity.nodeRuntime.sha256)

  const candidate = json(identity.candidateManifest), parent = json(identity.parentDatasetRelease)
  assert.deepEqual(candidate.parentDataset, identity.parentDatasetRelease)
  assert.equal(candidate.status, "draft_not_released")
  assert.equal(candidate.datasetReleaseIdentity, null)
  const parentRows = json(parent.sourceIndex).samples, draft = json(candidate.sourceIndex)
  checkParentLineage(parent, parentRows, bytes, json)
  checkMembership(parent, parentRows, json)
  checkMembership(candidate, draft.samples, json)
  const record = await checkCorrectionReview(identity, candidate, bytes, json)
  const source = json(manifest.sourceIndex)
  assert.deepEqual(source.parentSourceIndex, parent.sourceIndex)
  assert.equal(digest(source.samples), identity.selectionReproductionSha256)
  checkMembership(manifest, source.samples, json)
  for (const [name, ref] of [["source-index.json", manifest.sourceIndex],
    ...Object.entries(manifest.splits).map(([split, ref]) => ["splits/" + split + ".json", ref])]) {
    assert.equal(ref.path, path.posix.dirname(publishedPath) + "/" + name)
    assert.equal(ref.sha256, identity.artifactHashes[name])
  }

  for (const role of ["image", "conditionPack"]) {
    for (const key of ["sha256", "path"]) {
      assert.equal(new Set(source.samples.map(row => row[role][key])).size, 64, "duplicate " + role + " " + key)
    }
  }
  let replacements = 0
  for (const [index, row] of source.samples.entries()) {
    const old = parentRows[index], proposed = draft.samples[index]
    if (old.sampleId === candidate.replacedSample) {
      assert.equal(old.split, "train")
      const {contribution, ...preserved} = old
      // The replacement has its own source record and no inherited source indexes.
      delete preserved.sourceSampleIndex
      delete preserved.sourceContributionIndex
      assert.deepEqual(proposed, {...preserved, sampleId: record.recordId, parentContributionForLineageOnly: contribution,
        sourceRecord: candidate.replacementRecord, sourceCorrection: record.sourceCorrection.intakeEvidence,
        parentSampleId: old.sampleId, useQualification: "draft_not_released",
        image: {path: record.relativeDirectory + "/" + record.originalImage.path, sha256: record.originalImage.sha256}})
      assert.deepEqual(row, {...proposed, sourceReview: identity.sourceReview, useQualification: "retained_mvp_source_components_verified"})
      bytes(contribution)
      bytes(old.image)
      bytes(old.sourceRecord)
      replacements++
    } else {
      assert.deepEqual(proposed, old)
      assert.deepEqual(row, old)
      bytes(row.contribution)
    }
    bytes(row.image)
    bytes(row.sourceRecord)
    bytes(row.regionSource)
    const pack = json(row.conditionPack)
    assert.deepEqual(pack.channels.map(channel => channel.id), identity.channelOrder)
    for (const channel of pack.channels) bytes(channel)
  }
  assert.equal(replacements, 1)
  reader.verifyStable()
  return {manifest, source}
}
