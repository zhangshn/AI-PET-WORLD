import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { buildStage4V2QualificationProgramGraph } from "../../lib/ai-painter-program-graph-manifest-v1.mjs";
import { bindProjectFile } from "../../lib/ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs";
import { STAGE4_V2_SMOKE_LEDGER_PATH } from "../../lib/ai-painter-stage4-v2-controlled-smoke-ticket-v1.mjs";

const SOURCE_ROOT = process.cwd();
const ARCHITECTURE = "stage4_full_resolution_typed_semantic_transport_rgb_responsibility_v2";
const CAPABILITY = "stage4_v2_machine_review_capability_identity_fixed_program_v6";
const PLAN_ACTION = "plan:ai-painter-stage4-v2-controlled-smoke";
const BACKGROUND_ACTION = "launch:ai-painter-stage4-v2-controlled-smoke-background";
const TRAIN_SAMPLE_ID = "ai-cold-start-v7-v7-capacity-slot-146-forested-low-mountain-v3";
const SAMPLE_ID = "ai-cold-start-v7-v7-capacity-slot-194-wet-season-drainage-hollow-v6";
const FIXED_NOW = new Date("2026-09-01T00:00:00.000Z");
const KEY_PROTECTOR = {
  scheme: "test_copy_protector_v1",
  protect: (bytes) => Buffer.from(bytes),
  unprotect: (bytes) => Buffer.from(bytes),
};
const QUALIFICATION_PROGRAM_PATHS = Object.freeze({
  materializer: "scripts/plan-ai-painter-stage4-v2-readonly-gpu-qualification.mjs",
  backgroundLauncher: "scripts/launch-ai-painter-stage4-v2-readonly-gpu-qualification-background.mjs",
  nodeRunner: "scripts/run-ai-painter-stage4-v2-readonly-gpu-qualification.mjs",
  ticketCore: "scripts/lib/ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs",
  qualificationLifecycle: "scripts/lib/ai-painter-stage4-v2-qualification-lifecycle-v1.mjs",
  pythonRunner: "ml/ai-painter/scripts/run_stage4_semantic_transport_v2_readonly_gpu_qualification.py",
  modelFactory: "ml/ai-painter/src/ai_painter/complete_world/model.py",
  successorModule: "scripts/plan-ai-painter-stage4-v2-controlled-smoke.mjs",
  trainer: "ml/ai-painter/scripts/train_ai_assisted_conditional_denoiser.py",
  trainerSupport: "ml/ai-painter/scripts/ai_painter_stage4_semantic_transport_v2_trainer_support.py",
});
const SOURCE_QUALIFICATION_PROGRAM_GRAPH = buildStage4V2QualificationProgramGraph({
  projectRoot: SOURCE_ROOT,
  programLineage: Object.fromEntries(Object.entries(QUALIFICATION_PROGRAM_PATHS)
    .map(([role, logicalPath]) => [role, bindProjectFile(SOURCE_ROOT, logicalPath)])),
});

function installCurrentRegistry(root, fields) {
  const registry = {
    schemaVersion: "ai-painter-current-execution-registry-v1",
    ...fields,
  };
  const currentPath = write(root,
    ".runtime/ai-painter/current-execution-registry/current.json", registry);
  const stagedPath = write(root,
    `.runtime/ai-painter/current-execution-registry/transactions/${registry.transactionId}/current.staged.json`,
    registry);
  const stagedBinding = binding(root, stagedPath);
  write(root,
    `.runtime/ai-painter/current-execution-registry/transactions/${registry.transactionId}/transaction.json`, {
      schemaVersion: "ai-painter-current-execution-registry-transaction-v1",
      transactionId: registry.transactionId,
      status: "committed",
      registryRevision: registry.registryRevision,
      currentSha256: sha256(currentPath),
      currentStaged: stagedBinding,
    });
  return {
    ok: true,
    registrySha256: sha256(currentPath),
    registry,
    currentTaskTerminal: JSON.parse(fs.readFileSync(path.join(root,
      ...registry.terminalEvidence.path.split("/")), "utf8")),
  };
}

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "stage4-v2-smoke-planner-"));
  for (const relative of new Set([
    "data/ai-painter/system-governance/ai-painter-autonomous-closed-loop-contract-v1.json",
    "scripts/lib/ai-painter-stage4-v2-controlled-smoke-adapters-v1.mjs",
    "scripts/lib/ai-painter-stage4-v2-controlled-smoke-common-v1.mjs",
    "scripts/lib/ai-painter-stage4-v2-controlled-smoke-ticket-v1.mjs",
    "scripts/lib/ai-painter-stage4-v2-machine-review-execution-v1.mjs",
    "scripts/lib/ai-painter-stage4-v2-controlled-smoke-launch-intent-v1.mjs",
    "scripts/lib/ai-painter-immutable-current-registry-evidence-v1.mjs",
    "scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs",
    "scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs",
    "ml/ai-painter/scripts/run_stage4_semantic_transport_v2_controlled_smoke.py",
    "ml/ai-painter/scripts/stage4_semantic_transport_v2_controlled_smoke_training.py",
    "ml/ai-painter/scripts/train_ai_assisted_conditional_denoiser.py",
    "ml/ai-painter/scripts/ai_painter_stage4_semantic_transport_v2_trainer_support.py",
    "ml/ai-painter/src/ai_painter/complete_world/model.py",
    "ml/ai-painter/scripts/ai_painter_stage_mode_registry.py",
    "ml/ai-painter/scripts/ai_painter_authorization_policy.py",
    "src/server/ai-painter-current-execution-registry.mjs",
    "scripts/run-ai-painter-stage4-v2-controlled-smoke.mjs",
    "scripts/launch-ai-painter-stage4-v2-controlled-smoke-background.mjs",
    ...SOURCE_QUALIFICATION_PROGRAM_GRAPH.files.map((entry) => entry.path),
  ])) copy(root, relative);
  write(root, "ml/ai-painter/config/complete-world-ai-assisted-cold-start-v6.json", {});

  const evidence = (name, value = { status: "fixture" }) => binding(
    root, write(root, `.runtime/fixtures/${name}`, value),
  );
  const sourceManifest = evidence("source-manifest.json");
  const sourceIndex = evidence("source-index.json", {
    samples: [
      { sampleId: TRAIN_SAMPLE_ID, split: "train" },
      { sampleId: SAMPLE_ID, split: "validation" },
    ],
    v7CapacityContributions: [
      { sampleId: TRAIN_SAMPLE_ID, split: "train" },
      { sampleId: SAMPLE_ID, split: "validation" },
    ],
  });
  const trainImage = evidence("sample-146.png", { rgb: true });
  const trainConditionPack = evidence("sample-146-condition.json", { channels: 23 });
  const image = evidence("sample-194.png", { rgb: true });
  const masks = Object.fromEntries([
    "object_footprints", "object_tree", "object_rock", "object_vegetation",
  ].map((role) => [role, evidence(`${role}.png`, { role })]));
  const channelIds = [
    ...Object.keys(masks),
    ...Array.from({ length: 19 }, (_, index) => `fixture_channel_${index + 1}`),
  ];
  const conditionPackPath = write(root, ".runtime/fixtures/condition-pack.json", {
    schemaVersion: "fixture-condition-pack-v1",
    channels: channelIds.map((id) => masks[id]
      ? { id, path: masks[id].path, sha256: masks[id].sha256 }
      : { id, ...evidence(`${id}.png`, { id }) }),
  });
  const conditionPack = binding(root, conditionPackPath);
  const samples = Array.from({ length: 64 }, (_, index) => ({
    sampleId: index === 0 ? SAMPLE_ID
      : index === 1 ? TRAIN_SAMPLE_ID
        : `fixture-sample-${String(index).padStart(3, "0")}`,
    split: index === 0 ? "validation" : "train",
    image: index === 0 ? image
      : index === 1 ? trainImage : evidence(`sample-${index}.png`, { index }),
    conditionPack: index === 0 ? conditionPack
      : index === 1 ? trainConditionPack : evidence(`condition-${index}.json`, { index }),
  }));
  const datasetReleasePath = write(root,
    "data/ai-painter/system-governance/ai-painter-stage4-v2-mvp64-dataset-release-v1.json", {
      schemaVersion: "ai-painter-stage4-v2-dataset-release-contract-v1",
      datasetReleaseIdentity: "stage4-v2-mvp64-fixture-release",
      status: "verified_dataset_release",
      immutable: true,
      releaseScope: { releasedSampleCount: 64 },
      sourcePackage: { manifest: sourceManifest, sourceIndex },
      samples,
    });
  const datasetRelease = binding(root, datasetReleasePath);

  const styleFingerprint = evidence("style-fingerprint.json");
  const conditionAlignment = evidence("condition-alignment.mjs");
  const professionalAesthetic = { ...evidence("professional-aesthetic.mjs"), role: "professional_aesthetic" };
  const styleFeatureExtractor = evidence("style-feature-extractor.mjs");
  const thresholdPath = write(root,
    "data/ai-painter/system-governance/ai-painter-stage4-v2-machine-review-threshold-contract-v1.json", {
      schemaVersion: "fixture-threshold-v1",
      styleFingerprint,
      implementationProvenance: {
        conditionAlignment, professionalAesthetic, styleFeatureExtractor,
      },
    });
  const threshold = binding(root, thresholdPath);
  const autoencoder = evidence("project-autoencoder.pt", { frozen: true });
  const qualificationProgramLineage = Object.fromEntries(
    Object.entries(QUALIFICATION_PROGRAM_PATHS).map(([role, logicalPath]) => [
      role,
      binding(root, path.join(root, ...logicalPath.split("/"))),
    ]),
  );
  const qualificationProgramGraphPath = write(root,
    ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages/qualification-package/program-graph-manifest.json",
    buildStage4V2QualificationProgramGraph({
      projectRoot: root,
      programLineage: qualificationProgramLineage,
    }));
  const qualificationProgramGraph = binding(root, qualificationProgramGraphPath);
  const qualificationPayloadPath = write(root,
    ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages/qualification-package/package-payload.json", {
      schemaVersion: "ai-painter-stage4-v2-readonly-gpu-package-payload-v1",
      packageId: "qualification-package",
      runId: "qualification-run",
      capabilityVersion: CAPABILITY,
      outputDirectory: ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification/qualification-run",
      bindings: { datasetRelease, reviewThresholdContract: threshold },
      autoencoderBinding: autoencoder,
      fixedInputs: {
        seed: 20263722,
        resolution: { width: 256, height: 192 },
        firstTrainSampleId: TRAIN_SAMPLE_ID,
        fixedValidationSampleId: SAMPLE_ID,
      },
      inputEvidence: [
        datasetRelease,
        sourceManifest,
        sourceIndex,
        trainImage,
        trainConditionPack,
        image,
        conditionPack,
        autoencoder,
        threshold,
      ],
      programLineage: qualificationProgramLineage,
      programGraphManifest: qualificationProgramGraph,
    });
  const qualificationPayload = binding(root, qualificationPayloadPath);
  write(root,
    ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages/qualification-package/package-manifest.json", {
      schemaVersion: "ai-painter-stage4-v2-readonly-gpu-package-manifest-v1",
      status: "materialized_not_executed",
      packageId: "qualification-package",
      runId: "qualification-run",
      capabilityVersion: CAPABILITY,
      packagePayload: qualificationPayload,
      programGraphManifest: qualificationProgramGraph,
      outputDirectory: ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification/qualification-run",
    });
  const qualificationTerminal = materializePassedQualificationEvidence(root, {
    directory: ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages/qualification-package",
    packageId: "qualification-package",
    runId: "qualification-run",
    payloadBinding: qualificationPayload,
    payload: JSON.parse(fs.readFileSync(qualificationPayloadPath, "utf8")),
  });
  const qualificationTerminalPath = path.join(root,
    ...qualificationTerminal.path.split("/"));

  const capsule = evidence("qualification-capsule.json");
  const transactionId = "current-execution-registry-fixture";
  const registry = {
    schemaVersion: "ai-painter-current-execution-registry-v1",
    registryRevision: 60,
    eventSequence: 60,
    capabilityVersion: CAPABILITY,
    lifecycleStage: "readonly_gpu_qualified",
    nextMachineAction: PLAN_ACTION,
    packageId: "qualification-package",
    runId: "qualification-run",
    transactionId,
    taskCapsule: capsule,
    terminalEvidence: qualificationTerminal,
  };
  const currentPath = write(root,
    ".runtime/ai-painter/current-execution-registry/current.json", registry);
  const stagedPath = write(root,
    `.runtime/ai-painter/current-execution-registry/transactions/${transactionId}/current.staged.json`,
    registry);
  const stagedBinding = binding(root, stagedPath);
  write(root,
    `.runtime/ai-painter/current-execution-registry/transactions/${transactionId}/transaction.json`, {
      schemaVersion: "ai-painter-current-execution-registry-transaction-v1",
      transactionId,
      status: "committed",
      registryRevision: registry.registryRevision,
      currentSha256: sha256(currentPath),
      currentStaged: stagedBinding,
    });
  const lifecycleStatePath = writeQualifiedLifecycle(root, qualificationTerminal);
  const current = {
    ok: true,
    registrySha256: sha256(currentPath),
    registry,
    currentTaskTerminal: JSON.parse(fs.readFileSync(qualificationTerminalPath, "utf8")),
  };
  const currentRegistryRoot = path.join(root, ".runtime", "ai-painter",
    "current-execution-registry");
  return {
    root, current,
    lifecycleStatePath,
    lifecycleStateSha256: sha256(lifecycleStatePath),
    currentRegistryDigest: directoryDigest(currentRegistryRoot),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

function materializePassedQualificationEvidence(root, {
  directory,
  packageId,
  runId,
  payloadBinding,
  payload,
}) {
  const evidence = (name, value) => binding(root, write(root,
    `${directory}/${name}`, value));
  const recordedAtUtc = "2026-09-01T00:15:00.000Z";
  const activeConfig = evidence("active-config.json", {
    schemaVersion: "ai-painter-stage4-v2-readonly-gpu-active-config-v1",
    status: "active",
    packageId,
    runId,
    capabilityVersion: CAPABILITY,
    outputDirectory: payload.outputDirectory,
    ticket: { ticketId: "fixture-ticket", status: "consumed_once" },
    bindings: payload.bindings,
    programLineage: payload.programLineage,
    programGraphManifest: payload.programGraphManifest,
    fixedInputs: payload.fixedInputs,
    autoencoderBinding: payload.autoencoderBinding,
    safety: {
      gpuForwardAllowed: true,
      autogradGradAllowed: true,
      autoencoderCheckpointReadAllowed: true,
      denoiserCheckpointReadAllowed: false,
      optimizerAllowed: false,
      backwardAllowed: false,
      weightMutationAllowed: false,
      checkpointWriteAllowed: false,
      trainingAllowed: false,
      smokeAllowed: false,
      stage0Allowed: false,
      formalInferenceAllowed: false,
      runtimeFrameAllowed: false,
      worldEntryAllowed: false,
    },
    recordedAtUtc,
  });
  const gpuDiagnostic = evidence("gpu-diagnostic.json", {
    schemaVersion: "ai-painter-stage4-v2-readonly-gpu-diagnostic-v1",
    status: "passed",
    packageId,
    runId,
    architectureId: ARCHITECTURE,
    resolution: payload.fixedInputs.resolution,
    all210ParametersReached: true,
    sample194All210ParametersReached: true,
  });
  const cudaTelemetry = evidence("cuda-telemetry.json", {
    schemaVersion: "ai-painter-stage4-v2-readonly-gpu-cuda-telemetry-v1",
    status: "measured",
    packageId,
    runId,
    measuredResolution: payload.fixedInputs.resolution,
    peakGpuMemoryBytes: 1024,
    preflightMemoryUsedAsDiagnosticPeak: false,
  });
  const stateIntegrity = evidence("state-integrity.json", {
    schemaVersion: "ai-painter-stage4-v2-readonly-gpu-state-integrity-v1",
    status: "verified_unchanged",
    denoiserUnchanged: true,
    autoencoderUnchanged: true,
    allParameterGradFieldsRemainNone: true,
    autoencoderRequiresGradParameterCount: 0,
  });
  const preflightReport = evidence("preflight-report.json", {
    schemaVersion: "ai-painter-stage4-v2-readonly-gpu-preflight-report-v1",
    status: "passed_ticket_not_consumed_gpu_workload_not_started",
    packageId,
    runId,
    packagePayload: payloadBinding,
    outputDirectory: payload.outputDirectory,
    outputDirectoryExists: false,
    ticketConsumed: false,
    ownerAuthorizationRequired: false,
    optimizerCreated: false,
    backwardExecuted: false,
    weightsModified: false,
    trainingStarted: false,
  });
  const ticketConsumption = evidence("ticket-consumption.json", {
    schemaVersion: "ai-painter-stage4-v2-pre-release-qualification-ticket-consumption-v1",
    status: "consumed_once",
    ticketId: "fixture-ticket",
    ticketSha256: "1".repeat(64),
    packageId,
    packagePayloadSha256: payloadBinding.sha256,
    runId,
    action: "qualify:fixture",
    outputDirectory: payload.outputDirectory,
    issuerIdentity: "fixture",
    issuerKeyId: "fixture",
    machineSignatureVerified: true,
    evidenceRecomputedAtConsumption: true,
    ownerAuthorizationRequired: false,
    consumedAtUtc: recordedAtUtc,
  });
  const qualificationEvidenceSet = {
    activeConfig,
    ticket: { ticketId: "fixture-ticket", status: "consumed_once" },
    programGraphManifest: { binding: payload.programGraphManifest },
    gpuDiagnostic,
    cudaTelemetry,
    stateIntegrity,
  };
  const qualificationResult = evidence("qualification-result.json", {
    schemaVersion: "ai-painter-stage4-v2-readonly-gpu-qualification-v1",
    artifactClass: "production_qualification",
    syntheticTestFixture: false,
    executionState: "completed",
    status: "stage4_v2_readonly_gpu_qualification_passed",
    packageId,
    runId,
    architectureId: ARCHITECTURE,
    activeConfig,
    programGraphManifest: qualificationEvidenceSet.programGraphManifest,
    ticket: qualificationEvidenceSet.ticket,
    gpuDiagnostic,
    cudaTelemetry,
    stateIntegrity,
    evidenceSha256: canonicalSha256(qualificationEvidenceSet),
    ownerAuthorizationRequired: false,
    automaticSmokeStarted: false,
  });
  const registration = {
    status: "eligible_not_registered",
    nextTaskId: "plan_stage4_v2_controlled_smoke",
    nextMachineAction: PLAN_ACTION,
    capabilityVersion: CAPABILITY,
    parentQualificationRunId: runId,
    fixedInputs: payload.fixedInputs,
    ownerAuthorizationRequired: false,
    automaticExecutionAllowed: true,
  };
  const finalization = evidence("finalization.json", {
    schemaVersion: "ai-painter-stage4-v2-readonly-gpu-finalization-v1",
    executionState: "completed",
    status: "stage4_v2_readonly_gpu_qualification_passed",
    packageId,
    runId,
    capabilityVersion: CAPABILITY,
    ticketConsumption,
    preflightReport,
    activeConfig,
    gpuDiagnostic,
    cudaTelemetry,
    stateIntegrity,
    qualificationResult,
    controlledSmokeRegistration: registration,
    checkpointWritten: false,
    optimizerCreated: false,
    backwardExecuted: false,
    weightsModified: false,
    trainingStarted: false,
    completedAtUtc: recordedAtUtc,
  });
  return evidence("qualification-passed-terminal.json", {
    schemaVersion: "ai-painter-stage4-v2-readonly-gpu-terminal-v1",
    artifactClass: "production_qualification",
    executionState: "completed",
    status: "stage4_v2_readonly_gpu_qualification_passed",
    packageId,
    runId,
    capabilityVersion: CAPABILITY,
    finalization,
    qualificationResult,
    stateIntegrity,
    controlledSmokeRegistration: registration,
    nextMachineAction: PLAN_ACTION,
    ownerAuthorizationRequired: false,
    checkpointWritten: false,
    weightsModified: false,
    trainingStarted: false,
    recordedAtUtc,
  });
}

function copy(root, relative) {
  const source = path.join(SOURCE_ROOT, ...relative.split("/"));
  const target = path.join(root, ...relative.split("/"));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(source, target);
}
export function writeQualifiedLifecycle(root, terminal) {
  const base = `.runtime/ai-painter/capability-lifecycle/${CAPABILITY}`;
  const targetState = "readonly_gpu_qualified";
  const relative = "evidence/003-readonly_gpu_qualified.json";
  const identity = {
    capabilityVersion: CAPABILITY, ownerAuthorizationRequired: false, ownerResponseRequired: false,
  };
  const evidencePath = write(root, `${base}/${relative}`, {
    schemaVersion: "ai-painter-capability-stage-evidence-v1",
    ...identity, targetState, status: "passed", bindings: [terminal],
  });
  return write(root, `${base}/state.json`, {
    schemaVersion: "ai-painter-capability-lifecycle-state-v1",
    ...identity, state: targetState, sequence: 3,
    latestEvidence: { path: relative, sha256: sha256(evidencePath) },
  });
}

function write(root, relative, value) {
  const target = path.join(root, ...relative.split("/"));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const bytes = typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`;
  fs.writeFileSync(target, bytes, "utf8");
  return target;
}
function binding(root, absolute) {
  return {
    path: path.relative(root, absolute).replaceAll("\\", "/"),
    sha256: sha256(absolute),
    byteSize: fs.statSync(absolute).size,
  };
}
function sha256(absolute) {
  return crypto.createHash("sha256").update(fs.readFileSync(absolute)).digest("hex");
}
function canonicalSha256(value) {
  const canonical = (item) => {
    if (Array.isArray(item)) return item.map(canonical);
    if (item && typeof item === "object") {
      return Object.fromEntries(Object.keys(item).sort()
        .map((key) => [key, canonical(item[key])]));
    }
    return item;
  };
  return crypto.createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
}
function readBound(root, value) {
  const target = path.join(root, ...value.path.split("/"));
  assert.equal(sha256(target), value.sha256);
  return JSON.parse(fs.readFileSync(target, "utf8"));
}
function findSmokePayloads(root) {
  const base = path.join(root, ".runtime", "ai-painter", "autonomous-closed-loop-packages");
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base, { recursive: true })
    .filter((item) => String(item).endsWith("package-payload.json"))
    .map((item) => path.join(base, String(item)));
}
function resultIdentityFromPackagePath(packageRoot) {
  return path.basename(packageRoot);
}
function findSmokeOutputs(root) {
  const base = path.join(root, ".runtime", "ai-painter", "stage4-v2-controlled-smoke-executions");
  return fs.existsSync(base) ? fs.readdirSync(base) : [];
}
function findSingle(root, relativeBase, fileName) {
  const base = path.join(root, ...relativeBase.split("/"));
  assert.equal(fs.existsSync(base), true, `missing fixture directory: ${relativeBase}`);
  const matches = fs.readdirSync(base, { recursive: true })
    .filter((item) => path.basename(String(item)) === fileName)
    .map((item) => path.join(base, String(item)));
  assert.equal(matches.length, 1,
    `expected one ${fileName}, found ${matches.length}`);
  return matches[0];
}
function readTicketCount(root) {
  const databasePath = path.join(root, ...STAGE4_V2_SMOKE_LEDGER_PATH.split("/"));
  if (!fs.existsSync(databasePath)) return 0;
  const database = new DatabaseSync(databasePath, { readOnly: true });
  try {
    return Number(database.prepare("SELECT COUNT(*) AS count FROM tickets").get().count);
  } finally {
    database.close();
  }
}

function mutateValidBytes(fixtureValue, relativePath) {
  const target = path.join(fixtureValue.root, ...relativePath.split("/"));
  fs.appendFileSync(target, " \n", "utf8");
}

function assertZeroPlannerWrites(fixtureValue, name) {
  assert.equal(findSmokePayloads(fixtureValue.root).length, 0,
    `${name} substitution created a Smoke package`);
  assert.equal(findSmokeOutputs(fixtureValue.root).length, 0,
    `${name} substitution created a training output`);
  assert.equal(fs.existsSync(path.join(
    fixtureValue.root, ...STAGE4_V2_SMOKE_LEDGER_PATH.split("/"),
  )), false,
  `${name} substitution created the Smoke ticket ledger`);
  assert.equal(fs.existsSync(path.join(fixtureValue.root, ".runtime", "ai-painter",
    "stage4-v2-controlled-smoke-materializations")), false,
  `${name} substitution created a materialization journal`);
  assert.equal(directoryDigest(path.join(fixtureValue.root, ".runtime", "ai-painter",
    "current-execution-registry")), fixtureValue.currentRegistryDigest,
  `${name} substitution changed the current-execution registry`);
  assert.equal(sha256(fixtureValue.lifecycleStatePath),
    fixtureValue.lifecycleStateSha256,
    `${name} substitution changed the capability lifecycle`);
}

function directoryDigest(directory) {
  const entries = fs.readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath ?? entry.path, entry.name))
    .sort()
    .map((filePath) => ({
      path: path.relative(directory, filePath).replaceAll("\\", "/"),
      sha256: sha256(filePath),
    }));
  return crypto.createHash("sha256")
    .update(JSON.stringify(entries))
    .digest("hex");
}

export {
  ARCHITECTURE,
  CAPABILITY,
  PLAN_ACTION,
  BACKGROUND_ACTION,
  TRAIN_SAMPLE_ID,
  SAMPLE_ID,
  FIXED_NOW,
  KEY_PROTECTOR,
  QUALIFICATION_PROGRAM_PATHS,
  installCurrentRegistry,
  fixture,
  materializePassedQualificationEvidence,
  write,
  binding,
  sha256,
  readBound,
  findSmokePayloads,
  resultIdentityFromPackagePath,
  findSingle,
  readTicketCount,
  mutateValidBytes,
  assertZeroPlannerWrites,
};
