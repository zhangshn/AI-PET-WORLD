import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { publishFileAtomic } from "./atomic-file-publication.mjs"

export const CAPABILITY = "stage4_mvp256_dry_v24_closed_loop_candidate_v1"
const sha = bytes => crypto.createHash("sha256").update(bytes).digest("hex")

export function inside(root, logical) {
  assert.equal(typeof logical, "string")
  assert.ok(logical && !path.isAbsolute(logical) && !/^[A-Za-z]:/u.test(logical)
    && !logical.includes("\\") && logical.split("/").every(part =>
      part && part !== "." && part !== ".." && part !== "latest"
        && part !== "latest.json"), "unsafe project-relative path")
  const absolute = path.resolve(root, logical)
  assert.ok(absolute.startsWith(`${root}${path.sep}`), "path escaped project")
  return absolute
}

export function bind(root, logical) {
  const target = inside(root, logical)
  assert.equal(fs.statSync(target).isFile(), true, `binding is not a file: ${logical}`)
  return { path: logical, sha256: sha(fs.readFileSync(target)) }
}

export function readBound(root, binding) {
  assert.deepEqual(Object.keys(binding ?? {}).sort(), ["path", "sha256"])
  assert.match(binding.sha256, /^[0-9a-f]{64}$/u)
  const bytes = fs.readFileSync(inside(root, binding.path))
  assert.equal(sha(bytes), binding.sha256, `bound evidence changed: ${binding.path}`)
  return bytes
}

export function boundJson(root, binding) {
  return JSON.parse(readBound(root, binding).toString("utf8"))
}

export function writeExclusive(root, logical, value) {
  const target = inside(root, logical)
  const encoded = Buffer.from(`${JSON.stringify(value, null, 2)}\n`)
  publishFileAtomic(target, encoded, { exclusive: true })
  return { path: logical, sha256: sha(encoded) }
}

function exactTrainIds(root, candidate) {
  const split = boundJson(root, candidate.frozenBindings.trainSplit)
  assert.equal(split.split, "train")
  assert.equal(split.sampleIds?.length, 48)
  assert.equal(new Set(split.sampleIds).size, 48)
  return split.sampleIds
}

export function validateGpuGate({ root, gpu, base, baseBinding, candidate }) {
  const expected = exactTrainIds(root, candidate)
  assert.equal(gpu.schemaVersion, "ai-painter-stage4-mvp256-dry-v24-zero-update-gpu-gate-v1")
  assert.equal(gpu.status, "current_candidate_zero_update_gpu_qualification_passed")
  assert.equal(gpu.runId, base.runId)
  assert.equal(gpu.packageId, base.packageId)
  assert.deepEqual(gpu.executionPackage, baseBinding)
  assert.deepEqual(gpu.candidateContract, base.candidateContract)
  assert.equal(gpu.caseCount, 48)
  assert.equal(gpu.generatorAutogradGradCalls, 192)
  assert.equal(gpu.discriminatorAutogradGradCalls, 48)
  assert.deepEqual(gpu.optimizerSteps, { generator: 0, discriminator: 0 })
  assert.equal(gpu.optimizerCreated, false)
  assert.equal(gpu.weightsModified, false)
  assert.equal(gpu.trainingAllowedByThisArtifact, false)
  assert.deepEqual(gpu.finalStateSha256, gpu.initialStateSha256)
  assert.deepEqual(gpu.cases?.map(row => row.case?.sampleId), expected)
  for (const [ordinal, row] of gpu.cases.entries()) {
    assert.equal(row.case.trainOrdinal, ordinal)
    assert.equal(row.case.split, "train")
    assert.equal(row.generatorCandidate?.autogradGradCalls, 4)
    assert.equal(row.discriminatorAutogradGradCalls, 1)
    assert.equal(row.optimizerCreated, false)
    assert.deepEqual(row.optimizerSteps, { generator: 0, discriminator: 0 })
    assert.equal(row.sourceTensorsUnchanged, true)
    assert.equal(row.rngRestored, true)
    assert.deepEqual(row.initialStateSha256, gpu.initialStateSha256)
    assert.deepEqual(row.finalStateSha256, gpu.initialStateSha256)
    assert.deepEqual(Object.keys(row.sourceTensorHashesBeforeAndAfter ?? {}).sort(),
      ["conditions", "image"])
  }
  return true
}

export function validateWorkerTerminal({ root, terminal, base, ticketBinding }) {
  assert.equal(terminal.schemaVersion,
    "ai-painter-stage4-mvp256-dry-v24-worker-terminal-v1")
  assert.equal(terminal.status, "training_completed_review_pending")
  assert.equal(terminal.executionState, "completed")
  assert.equal(terminal.runId, base.runId)
  assert.equal(terminal.packageId, base.packageId)
  assert.equal(terminal.capabilityVersion, CAPABILITY)
  assert.equal(terminal.optimizerStepsGenerator, 2304)
  assert.equal(terminal.optimizerStepsDiscriminator, 2304)
  assert.deepEqual(terminal.eligibleCheckpointEpochs, [24, 36, 48])
  assert.equal(terminal.checkpoints?.length, 3)
  assert.deepEqual(terminal.checkpoints.map(row => row.epoch), [24, 36, 48])
  for (const row of terminal.checkpoints) {
    assert.equal(row.validation?.length, 8)
    assert.deepEqual(row.selection?.rank,
      [row.selection.worstApplicableObjectCorrelation,
        -row.selection.meanValidationRgbMae, -row.epoch])
    assert.deepEqual(row.checkpoint, { path: row.checkpoint.path,
      sha256: row.checkpointSha256 })
    readBound(root, row.checkpoint)
  }
  assert.ok([24, 36, 48].includes(terminal.selectedEpoch))
  const selected = terminal.checkpoints.find(row => row.epoch === terminal.selectedEpoch)
  assert.ok(selected)
  assert.deepEqual(terminal.selectedCheckpoint, selected.checkpoint)
  assert.deepEqual(terminal.selectedRank, selected.selection.rank)
  assert.equal(terminal.selectedModelStateSha256, selected.stateSha256.Model)
  assert.equal(terminal.selectedCriticStateSha256, selected.stateSha256.Critic)
  assert.equal(terminal.checkpointReloadVerified, true)
  assert.equal(terminal.checkpointPromotable, false)
  assert.equal(terminal.challengeContentRead, false)
  assert.equal(terminal.regressionContentRead, false)
  assert.equal(terminal.historicalCheckpointLoaded, false)
  assert.equal(terminal.formalStage4QualificationAllowed, false)
  assert.equal(terminal.stage4QualificationGranted, false)
  assert.equal(terminal.runtimePublicationAllowed, false)
  const claim = boundJson(root, terminal.trainingTicketConsumption)
  assert.deepEqual(claim.trainingTicket, ticketBinding)
  assert.equal(claim.optimizerCreatedAtConsumption, false)
  assert.equal(claim.gpuInitializedAtConsumption, false)
  return selected
}
