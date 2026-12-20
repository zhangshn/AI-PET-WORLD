import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { createReader } from "./ai-painter-stage4-dataset-audit.mjs"
import { verifyPublishedCorrectionParent } from "./ai-painter-corrected-parent-replay.mjs"
import { buildSourceCorrectionDatasetCandidate } from "./ai-painter-source-correction-intake-v1.mjs"
import { readCorrectionRecord, beginGuideInspection, prepareCorrection, draftArtifacts,
  packages } from "./ai-painter-guide-source-dataset.mjs"

// A new intake always uses the live policy, programs and registered parent.
export async function verifyGuideOnlySourceCorrection({ root, request }) {
  const inspect = beginGuideInspection(createReader(root), request)
  const parent = await verifyPublishedCorrectionParent({ root, binding: request.sourceCorrection.parentDataset })
  return inspect(parent)
}

export async function buildRegisteredCorrectionDraft({ root, request }) {
  assert.equal(request.schemaVersion, "source-correction-dataset-request-v1")
  const reader = createReader(root)
  const input = readCorrectionRecord(reader, request.intakeRecord)
  if (!input) return buildSourceCorrectionDatasetCandidate({ root, request })
  const verified = await verifyGuideOnlySourceCorrection({ root, request: input.intake })
  const prepared = prepareCorrection(reader, request.intakeRecord, input.record, verified)
  const { identity } = prepared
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
