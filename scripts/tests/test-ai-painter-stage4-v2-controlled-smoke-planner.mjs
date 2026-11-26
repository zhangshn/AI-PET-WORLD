import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { materializeStage4V2ControlledSmoke } from "../plan-ai-painter-stage4-v2-controlled-smoke.mjs";
import { materializeStage4V2ReadonlyGpuQualification } from "../plan-ai-painter-stage4-v2-readonly-gpu-qualification.mjs";
import { readSmokePayload, validateSmokeTrainingDataUse } from "../lib/ai-painter-stage4-v2-controlled-smoke-common-v1.mjs";
import {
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
} from "./helpers/controlled-smoke-planner-fixture.mjs";

const positive = fixture();
try {
  const result = await materializeStage4V2ControlledSmoke({
    projectRoot: positive.root,
    now: FIXED_NOW,
    machineKeyProtector: KEY_PROTECTOR,
    commitCurrentRegistry: false,
    appendProgramEvent: false,
    currentRegistryReader: async () => positive.current,
  });
  assert.equal(result.status, "stage4_v2_controlled_smoke_package_materialized");
  assert.equal(result.nextMachineAction, BACKGROUND_ACTION);
  assert.equal(result.ownerAuthorizationRequired, false);
  assert.equal(result.gpuStarted, false);
  assert.equal(result.trainingStarted, false);
  const manifest = readBound(positive.root, result.packageManifest);
  assert.equal(manifest.status, "materialized_not_executed");
  assert.equal(manifest.outputDirectoryCreated, false);
  const payload = readBound(positive.root, manifest.packagePayload);
  // The materialized package must prove that only the qualified train sample
  // can reach the optimizer; validation remains a separate review input.
  const packageRoot = path.dirname(path.join(positive.root, manifest.packagePayload.path));
  const beforeFiles = fs.readdirSync(packageRoot).sort();
  const dataUse = validateSmokeTrainingDataUse(positive.root, payload);
  assert.deepEqual(dataUse.sampleIds, [TRAIN_SAMPLE_ID]);
  assert.deepEqual(fs.readdirSync(packageRoot).sort(), beforeFiles,
    "data-use validation must not consume the ticket or write Trainer state");
  assert.equal(payload.inputEvidence.some((item) =>
    item.path === ".runtime/ai-painter/current-execution-registry/current.json"), false,
  "Smoke payload persisted mutable current.json as evidence");
  assert.equal(payload.inputEvidence.some((item) =>
    item.path.endsWith("/transaction.json")), true,
  "Smoke payload omitted immutable current-registry transaction evidence");
  assert.equal(payload.inputEvidence.some((item) =>
    item.path.endsWith("/current.staged.json")), true,
  "Smoke payload omitted immutable current-registry staged snapshot evidence");
  assert.equal(fs.existsSync(path.join(
    positive.root, ...manifest.outputDirectory.split("/"),
  )), false, "planner must not create the training output directory");
  const terminal = readBound(positive.root, result.terminal);
  assert.equal(terminal.nextMachineAction, BACKGROUND_ACTION);
  assert.equal(terminal.gpuStarted, false);
  assert.equal(terminal.trainingStarted, false);
} finally { positive.cleanup(); }

await testRealQualificationPlannerToSmokePlanner();

for (const [role, relative] of [
  ["launchIntentValidator", "scripts/lib/ai-painter-stage4-v2-controlled-smoke-launch-intent-v1.mjs"],
  ["immutableRegistryEvidence", "scripts/lib/ai-painter-immutable-current-registry-evidence-v1.mjs"],
  ["genericBackgroundLauncher", "scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs"],
  ["exactlyOnceBackgroundSpawn", "scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs"],
  ["transitiveProgramGraphDependency", "scripts/lib/ai-painter-program-event-store.mjs"],
]) {
  const lineageTamper = fixture();
  try {
    const result = await materializeStage4V2ControlledSmoke({
      projectRoot: lineageTamper.root,
      now: FIXED_NOW,
      machineKeyProtector: KEY_PROTECTOR,
      commitCurrentRegistry: false,
      appendProgramEvent: false,
      currentRegistryReader: async () => lineageTamper.current,
    });
    const manifest = readBound(lineageTamper.root, result.packageManifest);
    const payload = readBound(lineageTamper.root, manifest.packagePayload);
    if (role !== "transitiveProgramGraphDependency") {
      assert.equal(payload.programLineage[role].path, relative,
        `Smoke payload omitted ${role} program lineage`);
    }
    mutateValidBytes(lineageTamper, relative);
    assert.throws(() => readSmokePayload(lineageTamper.root, payload.packageId),
      /SHA-256 mismatch|program graph manifest differs/u,
      `Smoke package accepted post-materialization ${role} substitution`);
  } finally { lineageTamper.cleanup(); }
}

const crashRecovery = fixture();
try {
  const eventIds = [];
  let registryPublications = 0;
  const externalDependencyCommitter = (input) => {
    eventIds.push(input.eventInput.id);
    const journal = {
      schemaVersion: input.journalSchemaVersion,
      state: "event_committed",
      operationId: input.operationId,
      packageId: input.packageId,
      runId: input.runId,
      bindings: input.bindings,
      eventId: input.eventInput.id,
    };
    if (fs.existsSync(input.journalPath)) {
      assert.deepEqual(JSON.parse(fs.readFileSync(input.journalPath, "utf8")), journal,
        "planner recovery changed its durable event journal");
    } else {
      fs.writeFileSync(input.journalPath, `${JSON.stringify(journal, null, 2)}\n`, "utf8");
    }
    return {
      journal,
      eventCommit: { event: input.eventInput },
      dependencyManifest: {
        schemaVersion: "ai-painter-current-execution-registry-dependency-manifest-v1",
        mode: "external",
        fixtureOperationId: input.operationId,
      },
    };
  };
  await assert.rejects(() => materializeStage4V2ControlledSmoke({
    projectRoot: crashRecovery.root,
    now: FIXED_NOW,
    machineKeyProtector: KEY_PROTECTOR,
    commitCurrentRegistry: true,
    appendProgramEvent: true,
    currentRegistryReader: async () => crashRecovery.current,
    currentRegistryAdvancer: async () => {
      registryPublications += 1;
      throw new Error("registry must not be reached before injected crash");
    },
    externalDependencyCommitter,
    _testHooks: {
      afterPlannerExternalDependenciesCommitted: () => {
        throw new Error("injected:post-event-pre-registry");
      },
    },
  }), /injected:post-event-pre-registry/u);
  assert.equal(registryPublications, 0);
  const packagesBefore = findSmokePayloads(crashRecovery.root);
  assert.equal(packagesBefore.length, 1);
  const packageRoot = path.dirname(packagesBefore[0]);
  const ticketBefore = sha256(path.join(packageRoot, "smoke-ticket.json"));
  const result = await materializeStage4V2ControlledSmoke({
    projectRoot: crashRecovery.root,
    now: new Date("2026-09-01T01:00:00.000Z"),
    machineKeyProtector: KEY_PROTECTOR,
    commitCurrentRegistry: true,
    appendProgramEvent: true,
    currentRegistryReader: async () => crashRecovery.current,
    currentRegistryAdvancer: async (input) => {
      registryPublications += 1;
      assert.equal(input.packageId, resultIdentityFromPackagePath(packageRoot));
      assert.equal(input.nextMachineAction, BACKGROUND_ACTION);
      assert.equal(input.dependencyManifest.mode, "external");
      return { registry: { registryRevision: 61 }, registrySha256: "e".repeat(64) };
    },
    externalDependencyCommitter,
  });
  assert.equal(result.registryRevision, 61);
  assert.equal(registryPublications, 1);
  assert.equal(findSmokePayloads(crashRecovery.root).length, 1,
    "planner retry created another package");
  assert.equal(sha256(path.join(packageRoot, "smoke-ticket.json")), ticketBefore,
    "planner retry replaced the one-time Smoke ticket");
  assert.equal(eventIds.length, 2);
  assert.equal(eventIds[0], eventIds[1],
    "planner retry emitted a different program event identity");
  assert.equal(fs.existsSync(path.join(
    crashRecovery.root, ...readBound(crashRecovery.root, result.packageManifest)
      .outputDirectory.split("/"),
  )), false);
} finally { crashRecovery.cleanup(); }

const prefixCrashHooks = [
  "afterMaterializationIntentPersisted",
  "afterGenericPackageRootCreated",
  "afterGenericPackagePersisted",
  "afterGenericPackageMaterialized",
  "afterProgramGraphManifestPersisted",
  "afterPayloadPersisted",
  "afterTicketPersisted",
  "afterTicketRegistered",
  "afterSmokeManifestPersisted",
  "afterTerminalPersisted",
  "afterCapsulePersisted",
];
for (const hookName of prefixCrashHooks) {
  const recovery = fixture();
  try {
    await assert.rejects(() => materializeStage4V2ControlledSmoke({
      projectRoot: recovery.root,
      now: FIXED_NOW,
      machineKeyProtector: KEY_PROTECTOR,
      commitCurrentRegistry: false,
      appendProgramEvent: false,
      currentRegistryReader: async () => recovery.current,
      _testHooks: {
        [hookName]: () => {
          throw new Error(`injected:materialization-prefix:${hookName}`);
        },
      },
    }), new RegExp(`injected:materialization-prefix:${hookName}`, "u"));
    const intentPath = findSingle(recovery.root,
      ".runtime/ai-painter/stage4-v2-controlled-smoke-materializations",
      "materialization-intent.json");
    const intentShaBefore = sha256(intentPath);
    const result = await materializeStage4V2ControlledSmoke({
      projectRoot: recovery.root,
      now: new Date("2026-09-01T03:00:00.000Z"),
      machineKeyProtector: KEY_PROTECTOR,
      commitCurrentRegistry: false,
      appendProgramEvent: false,
      currentRegistryReader: async () => recovery.current,
    });
    assert.equal(result.status,
      "stage4_v2_controlled_smoke_package_materialized");
    assert.equal(sha256(intentPath), intentShaBefore,
      `${hookName} recovery replaced the materialization intent`);
    assert.equal(findSmokePayloads(recovery.root).length, 1,
      `${hookName} recovery created a second package`);
    const packageRoot = path.dirname(findSmokePayloads(recovery.root)[0]);
    assert.equal(fs.existsSync(path.join(
      path.dirname(intentPath), "materialization-completed.json",
    )), true, `${hookName} recovery did not close the journal`);
    assert.equal(fs.existsSync(path.join(packageRoot, "task-capsule.json")), true);
    assert.equal(readTicketCount(recovery.root), 1,
      `${hookName} recovery registered more than one ticket`);
  } finally { recovery.cleanup(); }
}

const tamperedPrefix = fixture();
try {
  await assert.rejects(() => materializeStage4V2ControlledSmoke({
    projectRoot: tamperedPrefix.root,
    now: FIXED_NOW,
    machineKeyProtector: KEY_PROTECTOR,
    commitCurrentRegistry: false,
    appendProgramEvent: false,
    currentRegistryReader: async () => tamperedPrefix.current,
    _testHooks: {
      afterPayloadPersisted: () => {
        throw new Error("injected:tamper-prefix");
      },
    },
  }), /injected:tamper-prefix/u);
  const payloadPath = findSmokePayloads(tamperedPrefix.root)[0];
  fs.appendFileSync(payloadPath, " ", "utf8");
  await assert.rejects(() => materializeStage4V2ControlledSmoke({
    projectRoot: tamperedPrefix.root,
    now: new Date("2026-09-01T04:00:00.000Z"),
    machineKeyProtector: KEY_PROTECTOR,
    commitCurrentRegistry: false,
    appendProgramEvent: false,
    currentRegistryReader: async () => tamperedPrefix.current,
  }), /payload recovery differs/u);
  assert.equal(readTicketCount(tamperedPrefix.root), 0,
    "tampered materialization prefix registered a ticket");
} finally { tamperedPrefix.cleanup(); }

for (const [name, mutate, pattern] of [
  ["qualification_terminal", (f) => {
    f.current.currentTaskTerminal.status = "stage4_v2_readonly_gpu_qualification_failed";
  }, /qualification_passed/u],
  ["qualification_finalization_replacement", (f) => {
    fs.appendFileSync(findSingle(f.root,
      ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages",
      "finalization.json"), " ", "utf8");
  }, /SHA-256|hash|differs/u],
  ["qualification_active_config_replacement", (f) => {
    fs.appendFileSync(findSingle(f.root,
      ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages",
      "active-config.json"), " ", "utf8");
  }, /SHA-256|hash|differs/u],
  ["qualification_result_replacement", (f) => {
    fs.appendFileSync(findSingle(f.root,
      ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages",
      "qualification-result.json"), " ", "utf8");
  }, /SHA-256|hash|differs/u],
  ["qualification_gpu_diagnostic_replacement", (f) => {
    fs.appendFileSync(findSingle(f.root,
      ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages",
      "gpu-diagnostic.json"), " ", "utf8");
  }, /SHA-256|hash|differs/u],
  ["qualification_cuda_telemetry_replacement", (f) => {
    fs.appendFileSync(findSingle(f.root,
      ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages",
      "cuda-telemetry.json"), " ", "utf8");
  }, /SHA-256|hash|differs/u],
  ["qualification_preflight_replacement", (f) => {
    fs.appendFileSync(findSingle(f.root,
      ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages",
      "preflight-report.json"), " ", "utf8");
  }, /SHA-256|hash|differs/u],
  ["qualification_ticket_consumption_replacement", (f) => {
    fs.appendFileSync(findSingle(f.root,
      ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages",
      "ticket-consumption.json"), " ", "utf8");
  }, /SHA-256|hash|differs/u],
  ["lifecycle", (f) => {
    f.current.registry.lifecycleStage = "cpu_contract_verified";
  }, /snapshot content mismatch|readonly_gpu_qualified/u],
  ["dataset_release_replacement", (f) => {
    const releasePath = path.join(f.root,
      "data/ai-painter/system-governance/ai-painter-stage4-v2-mvp64-dataset-release-v1.json");
    const release = JSON.parse(fs.readFileSync(releasePath, "utf8"));
    release.datasetReleaseIdentity = "stage4-v2-mvp64-valid-looking-replacement";
    fs.writeFileSync(releasePath, `${JSON.stringify(release, null, 2)}\n`, "utf8");
  }, /qualification inputEvidence\[0\] SHA-256 mismatch|dataset release differs/u],
  ["source_manifest_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/source-manifest.json"), /qualification inputEvidence.*SHA-256 mismatch/u],
  ["source_index_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/source-index.json"), /qualification inputEvidence.*SHA-256 mismatch/u],
  ["sample194_image_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/sample-194.png"), /qualification inputEvidence.*SHA-256 mismatch/u],
  ["sample194_condition_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/condition-pack.json"), /qualification inputEvidence.*SHA-256 mismatch/u],
  ["object_mask_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/object_tree.png"), /object_tree.*SHA-256 mismatch/u],
  ["style_fingerprint_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/style-fingerprint.json"), /style fingerprint SHA-256 mismatch/u],
  ["condition_review_program_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/condition-alignment.mjs"), /condition alignment reviewer SHA-256 mismatch/u],
  ["aesthetic_review_program_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/professional-aesthetic.mjs"), /professional aesthetic reviewer SHA-256 mismatch/u],
  ["style_review_program_replacement", (f) => mutateValidBytes(f,
    ".runtime/fixtures/style-feature-extractor.mjs"), /style feature extractor SHA-256 mismatch/u],
  ["qualification_program_replacement", (f) => mutateValidBytes(f,
    "ml/ai-painter/src/ai_painter/complete_world/model.py"), /ml\/ai-painter\/src\/ai_painter\/complete_world\/model\.py SHA-256 mismatch/u],
  ["qualification_transitive_program_replacement", (f) => mutateValidBytes(f,
    "scripts/lib/ai-painter-program-event-store.mjs"), /program graph manifest differs/u],
  ["review_threshold_replacement", (f) => mutateValidBytes(f,
    "data/ai-painter/system-governance/ai-painter-stage4-v2-machine-review-threshold-contract-v1.json"), /qualification inputEvidence.*SHA-256 mismatch|machine review threshold contract SHA-256 mismatch/u],
  ["threshold", (f) => {
    const qualificationPayloadPath = path.join(f.root,
      ".runtime/ai-painter/stage4-v2-readonly-gpu-qualification-packages/qualification-package/package-payload.json");
    const payload = JSON.parse(fs.readFileSync(qualificationPayloadPath, "utf8"));
    payload.bindings.reviewThresholdContract.sha256 = "f".repeat(64);
    fs.writeFileSync(qualificationPayloadPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
    const manifestPath = path.join(path.dirname(qualificationPayloadPath), "package-manifest.json");
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    manifest.packagePayload = binding(f.root, qualificationPayloadPath);
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  }, /SHA-256|hash|mismatch|differs/u],
]) {
  const negative = fixture();
  try {
    mutate(negative);
    await assert.rejects(() => materializeStage4V2ControlledSmoke({
      projectRoot: negative.root,
      now: FIXED_NOW,
      machineKeyProtector: KEY_PROTECTOR,
      commitCurrentRegistry: false,
      appendProgramEvent: false,
      currentRegistryReader: async () => negative.current,
    }), pattern, `${name} substitution must fail before materialization`);
    assertZeroPlannerWrites(negative, name);
  } finally { negative.cleanup(); }
}

process.stdout.write(`Stage4 V2 Smoke real planner: 3 positive (including real qualification-planner to Smoke-planner handoff) + ${prefixCrashHooks.length} pre-terminal crash recoveries + 23 pre-materialization negative cases + 5 post-materialization program-graph substitutions passed.\n`);

async function testRealQualificationPlannerToSmokePlanner() {
  const value = fixture();
  try {
    const root = value.root;
    const datasetPath = path.join(root,
      "data/ai-painter/system-governance/ai-painter-stage4-v2-mvp64-dataset-release-v1.json");
    const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8"));
    const validationSample = dataset.samples.find((sample) => sample.sampleId === SAMPLE_ID);
    assert.ok(validationSample, "real-chain fixture lost validation sample 194");
    dataset.samples.forEach((sample, index) => {
      if (sample.sampleId === SAMPLE_ID) sample.split = "validation";
      else if (index < 48) sample.split = "train";
      else if (index < 56) sample.split = "validation";
      else if (index < 60) sample.split = "challenge";
      else sample.split = "regression";
    });
    const firstTrain = dataset.samples.find((sample) => sample.sampleId !== SAMPLE_ID);
    firstTrain.sampleId =
      "ai-cold-start-v7-v7-capacity-slot-146-forested-low-mountain-v3";
    fs.writeFileSync(datasetPath, `${JSON.stringify(dataset, null, 2)}\n`, "utf8");
    const datasetRelease = binding(root, datasetPath);
    const thresholdPath = path.join(root,
      "data/ai-painter/system-governance/ai-painter-stage4-v2-machine-review-threshold-contract-v1.json");
    const threshold = binding(root, thresholdPath);
    const condition = binding(root, write(root,
      ".runtime/fixtures/real-chain-condition-contract.json", { status: "fixture" }));
    const loss = binding(root, write(root,
      ".runtime/fixtures/real-chain-loss-contract.json", { status: "fixture" }));
    const autoencoder = binding(root, path.join(root,
      ".runtime/fixtures/project-autoencoder.pt"));
    const autoencoderManifest = binding(root, write(root,
      ".runtime/fixtures/real-chain-autoencoder-source.json", { status: "fixture" }));
    const foundation = binding(root, write(root,
      ".runtime/fixtures/real-chain-foundation-contract.json", {
        assetIdentity: "fixture-autoencoder",
        capabilityReleaseStatus: "not_released",
        lineageInterpretation: { denoiserWeightsMayBeLoaded: false },
        checkpoint: autoencoder,
        sourceManifest: autoencoderManifest,
      }));
    const sourceManifest = dataset.sourcePackage.manifest;
    const sourceIndex = dataset.sourcePackage.sourceIndex;
    const programBindings = {
      modelFactory: binding(root, path.join(root,
        ...QUALIFICATION_PROGRAM_PATHS.modelFactory.split("/"))),
      successorModule: binding(root, path.join(root,
        ...QUALIFICATION_PROGRAM_PATHS.successorModule.split("/"))),
      trainer: binding(root, path.join(root,
        ...QUALIFICATION_PROGRAM_PATHS.trainer.split("/"))),
      trainerSupport: binding(root, path.join(root,
        ...QUALIFICATION_PROGRAM_PATHS.trainerSupport.split("/"))),
    };
    const parentContract = binding(root, write(root,
      ".runtime/fixtures/real-chain-v2-parent-contract.json", {
        schemaVersion:
          "stage4-full-resolution-typed-semantic-transport-rgb-responsibility-contract-v2",
        contractId:
          "stage4-full-resolution-typed-semantic-transport-rgb-responsibility-contract-v2",
        architectureId: ARCHITECTURE,
        status: "cpu_supported_inactive",
        activationGates: { gpuNow: false, trainingNow: false },
        conditionContract: condition,
        datasetBinding: { ...datasetRelease, sourceManifest, sourceIndex },
        lossContract: loss,
        reviewThresholdContract: threshold,
        foundationAssetBinding: { ...foundation, identity: "fixture-autoencoder" },
        programBindings,
      }));
    const cpuReport = binding(root, write(root,
      ".runtime/fixtures/real-chain-cpu-report.json", { status: "fixture" }));
    const sourceTerminal = binding(root, write(root,
      ".runtime/fixtures/real-chain-source-terminal.json", { status: "fixture" }));
    const sourceClassification = binding(root, write(root,
      ".runtime/fixtures/real-chain-source-classification.json", { status: "fixture" }));
    const cpuTerminal = binding(root, write(root,
      ".runtime/fixtures/real-chain-cpu-terminal.json", {
        schemaVersion: "stage4-v2-cpu-contract-acceptance-terminal-v1",
        executionState: "completed",
        status: "stage4_v2_cpu_contract_acceptance_passed_inactive",
        activationState: "inactive",
        ownerAuthorizationRequired: false,
        safety: { gpuStarted: false, trainingStarted: false },
        cpuAcceptanceReport: cpuReport,
        sourceAdjudication: {
          terminal: sourceTerminal,
          classification: sourceClassification,
        },
        successorContract: parentContract,
      }));
    const cpuCapsule = binding(root, write(root,
      ".runtime/fixtures/real-chain-cpu-capsule.json", { status: "fixture" }));
    let visible = installCurrentRegistry(root, {
      registryRevision: 100,
      eventSequence: 100,
      transactionId: "real-chain-cpu-current",
      capabilityVersion: CAPABILITY,
      packageId: "real-chain-cpu-package",
      runId: "real-chain-cpu-run",
      taskId: "plan_stage4_v2_readonly_gpu_qualification",
      taskKind: "cpu_readonly_gpu_qualification_planning",
      nextMachineAction: "plan:ai-painter-stage4-v2-readonly-gpu-qualification",
      lifecycleStage: "cpu_contract_verified",
      executionState: "package_materialized",
      activeExecution: null,
      taskCapsule: cpuCapsule,
      terminalEvidence: cpuTerminal,
    });
    const programEvents = new Map();
    const qualifiedPackage = await materializeStage4V2ReadonlyGpuQualification({
      projectRoot: root,
      now: new Date("2026-09-01T00:10:00.000Z"),
      machineKeyProtector: KEY_PROTECTOR,
      currentRegistryReader: async () => visible,
      registryWriter: async (input) => {
        visible = {
          ok: true,
          registrySha256: "a".repeat(64),
          registry: {
            ...input,
            registryRevision: 101,
            eventSequence: 101,
            activeExecution: null,
            terminalEvidence: binding(root, path.join(root,
              ...input.terminalEvidencePath.split("/"))),
            taskCapsule: binding(root, path.join(root,
              ...input.taskCapsulePath.split("/"))),
          },
          currentTaskTerminal: JSON.parse(fs.readFileSync(path.join(root,
            ...input.terminalEvidencePath.split("/")), "utf8")),
        };
        return visible;
      },
      programEventWriter: (event) => {
        programEvents.set(event.id, structuredClone(event));
        return {
          event,
          ledger: { path: ".runtime/fixtures/events.jsonl", sha256: "1".repeat(64) },
          latest: { path: ".runtime/fixtures/latest.json", sha256: "2".repeat(64) },
          catalog: {
            ledgerArtifact: { path: ".runtime/fixtures/events.jsonl", sha256: "1".repeat(64) },
            latestArtifact: { path: ".runtime/fixtures/latest.json", sha256: "2".repeat(64) },
          },
        };
      },
    });
    assert.equal(programEvents.size, 1,
      "real qualification planner did not commit one materialization event");
    const qualificationManifest = readBound(root, qualifiedPackage.packageManifest);
    const qualificationPayload = readBound(root, qualificationManifest.packagePayload);
    assert.equal(qualificationPayload.programLineage.pythonRunner.path,
      QUALIFICATION_PROGRAM_PATHS.pythonRunner);
    assert.equal(Object.hasOwn(qualificationPayload.programLineage, "runner"), false,
      "real qualification planner revived obsolete runner role");

    const qualificationRoot = path.dirname(path.join(root,
      ...qualifiedPackage.packageManifest.path.split("/")));
    const passedTerminal = materializePassedQualificationEvidence(root, {
      directory: path.relative(root, qualificationRoot).replaceAll("\\", "/"),
      packageId: qualifiedPackage.packageId,
      runId: qualifiedPackage.runId,
      payloadBinding: qualificationManifest.packagePayload,
      payload: qualificationPayload,
    });
    const qualificationCapsule = binding(root, write(root,
      ".runtime/fixtures/real-chain-qualified-capsule.json", { status: "fixture" }));
    visible = installCurrentRegistry(root, {
      registryRevision: 102,
      eventSequence: 102,
      transactionId: "real-chain-qualified-current",
      capabilityVersion: CAPABILITY,
      packageId: qualifiedPackage.packageId,
      runId: qualifiedPackage.runId,
      taskId: "plan_stage4_v2_controlled_smoke",
      taskKind: "readonly_gpu_qualification",
      nextMachineAction: PLAN_ACTION,
      lifecycleStage: "readonly_gpu_qualified",
      executionState: "completed",
      activeExecution: null,
      taskCapsule: qualificationCapsule,
      terminalEvidence: passedTerminal,
    });
    const lifecycleRoot = `.runtime/ai-painter/capability-lifecycle/${CAPABILITY}`;
    write(root, `${lifecycleRoot}/readonly-evidence-real-chain.json`, {
      schemaVersion: "ai-painter-capability-stage-evidence-v1",
      bindings: [passedTerminal],
    });
    write(root, `${lifecycleRoot}/state.json`, {
      schemaVersion: "ai-painter-capability-lifecycle-state-v1",
      state: "readonly_gpu_qualified",
      latestEvidence: { path: "readonly-evidence-real-chain.json" },
    });
    const smoke = await materializeStage4V2ControlledSmoke({
      projectRoot: root,
      now: new Date("2026-09-01T00:20:00.000Z"),
      machineKeyProtector: KEY_PROTECTOR,
      commitCurrentRegistry: false,
      appendProgramEvent: false,
      currentRegistryReader: async () => visible,
    });
    const smokeManifest = readBound(root, smoke.packageManifest);
    const smokePayload = readBound(root, smokeManifest.packagePayload);
    assert.deepEqual(smokePayload.readonlyGpuQualificationTerminal, passedTerminal);
    assert.deepEqual(smokePayload.programLineage.trainer,
      qualificationPayload.programLineage.trainer,
    "full Smoke planner did not consume the real qualification planner lineage");
    assert.equal(smoke.trainingStarted, false);
    assert.equal(smoke.gpuStarted, false);
  } finally {
    value.cleanup();
  }
}
