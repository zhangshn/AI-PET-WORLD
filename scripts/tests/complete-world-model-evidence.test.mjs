import assert from "node:assert/strict"
import fs from "node:fs"
import { createHash } from "node:crypto"
import os from "node:os"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import test from "node:test"
import { historicalV7ReviewMatches, historicalV7TrainingPhase, readCatalogRunEvidence, readVerifiedHistoricalJson } from "../lib/complete-world-model-evidence.mjs"

test("a partial catalog cannot leak either its artifacts or its read connection", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "world-model-catalog-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, "catalog.sqlite")
  const writer = new DatabaseSync(file)
  try {
    writer.exec(`
      CREATE TABLE artifacts (logical_path, physical_uri, sha256, byte_size, run_id);
      INSERT INTO artifacts VALUES ('evidence', 'local', 'digest', 23, 'run');
    `)
    const close = t.mock.method(DatabaseSync.prototype, "close")
    assert.deepEqual(readCatalogRunEvidence("run", file), { artifacts: [], events: [] })
    assert.equal(close.mock.callCount(), 1)
    writer.exec(`
      CREATE TABLE program_events (kind, status, title, title_zh, run_id, timestamp_utc);
      INSERT INTO program_events VALUES ('training_run_started', 'running', 'Start', '开始', 'run', 1);
    `)
    const evidence = readCatalogRunEvidence("run", file)
    assert.equal(evidence.artifacts[0].logical_path, "evidence")
    assert.equal(evidence.events[0].title_zh, "开始")
    assert.equal(close.mock.callCount(), 2)
  } finally {
    writer.close()
  }
})

test("historical evidence must decode from the exact recorded bytes", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "world-model-history-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, "receipt.json")
  const bytes = Buffer.from('{"stage":2}')
  const digest = (value) => createHash("sha256").update(value).digest("hex")
  assert.equal(readVerifiedHistoricalJson(file, digest(bytes)), null)
  fs.writeFileSync(file, bytes)
  assert.deepEqual(readVerifiedHistoricalJson(file, digest(bytes)), { stage: 2 })
  fs.appendFileSync(file, "\n")
  assert.equal(readVerifiedHistoricalJson(file, digest(bytes)), null)
  fs.writeFileSync(file, "{")
  assert.equal(readVerifiedHistoricalJson(file, digest("{")), null)
})

test("the deferred V7 record cannot turn into an activation via a flag or an unbound receipt", () => {
  const config = {
    status: "repair_implemented_cpu_verified_mvp64_owner_training_authorized_pending_dataset_and_audits",
    training: {
      trainingAuthorizationStatus: "owner_authorized_pending_mvp64_dataset_and_audits",
      ownerTrainingAuthorization: {
        authorizationId: "owner-authorized-v7-local-training-after-mvp64-audit-20260728",
        status: "owner_authorized_deferred_until_mvp64_dataset_and_audits_pass",
        gpuTrainingAuthorizedNow: false,
      },
    },
  }
  assert.equal(historicalV7TrainingPhase(config), "deferred")
  config.training.ownerTrainingAuthorization.gpuTrainingAuthorizedNow = true
  assert.equal(historicalV7TrainingPhase(config), null)
  config.status = "repair_implemented_cpu_verified_mvp64_gpu_training_owner_authorized_active"
  config.training.trainingAuthorizationStatus = "owner_authorized_active_mvp64_gpu_training"
  Object.assign(config.training.ownerTrainingAuthorization, {
    authorizationId: "owner-approved-v7-mvp64-local-gpu-training-activation-20260802",
    status: config.training.trainingAuthorizationStatus, authorizationPath: "different.json",
    authorizationSha256: "0".repeat(64),
  })
  assert.equal(historicalV7TrainingPhase(config), null)
  assert.equal(historicalV7TrainingPhase(null), null)
})

test("a V7 challenge result must agree with its model and machine review", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "world-model-review-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  function save(name, data) {
    const file = path.join(dir, name)
    const bytes = Buffer.from(JSON.stringify(data))
    fs.writeFileSync(file, bytes)
    return [file, createHash("sha256").update(bytes).digest("hex")]
  }
  const checkpoint = { modelId: "v7", checkpointPath: "v7.pt", checkpointSha256: "abc", datasetPackageId: "data" }
  const [machineReviewPath, machineReviewSha256] = save("review.json", {
    status: "machine_rejected", passed: false, runId: "run", imageSha256: "img",
  })
  const [modelReportPath, modelReportSha256] = save("model.json", {
    modelId: "v7", checkpointSha256: "abc", outputImageSha256: "img",
  })
  const manifest = {
    modelCheckpointPath: "v7.pt", datasetPackageId: "data", status: "machine_rejected",
    machineReviewStatus: "machine_rejected", runId: "run", outputImageSha256: "img",
    machineReviewPath, machineReviewSha256, modelReportPath, modelReportSha256,
  }
  assert.equal(historicalV7ReviewMatches(manifest, checkpoint), true)
  for (const change of [
    { status: "machine_passed_waiting_owner_review", machineReviewStatus: "machine_passed_waiting_owner_review" },
    { runId: "other" }, { outputImageSha256: "other" }, { modelCheckpointPath: "v4.pt" },
    { datasetPackageId: "other" }, { modelReportSha256: machineReviewSha256 },
  ]) assert.equal(historicalV7ReviewMatches({ ...manifest, ...change }, checkpoint), false)
  assert.equal(historicalV7ReviewMatches(manifest, { ...checkpoint, checkpointSha256: "other" }), false)
})
