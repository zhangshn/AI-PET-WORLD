import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createHash } from "node:crypto";
import { createReader } from "./ai-painter-stage4-dataset-audit.mjs";

const selectionChecker = "ml/ai-painter/scripts/check_stage4_current_split_selection_cpu.py";
const testModules = [
  "ml.ai-painter.tests.test_stage4_semantic_transport_v2",
  "ml.ai-painter.tests.test_stage4_semantic_transport_v2_trainer_support",
  "ml.ai-painter.tests.test_stage4_joint_condition_local_transport",
  "ml.ai-painter.tests.test_stage4_full_backbone_spatial_affine_conditioned_denoiser",
];
const prerequisiteFields = {
  condition_contract: "conditionContract",
  dataset_release: "datasetBinding",
  trainer_loss_support: "lossContract",
  machine_review_threshold: "reviewThresholdContract",
  foundation_autoencoder_lineage: "foundationAssetBinding",
};

const predecessor = {
  path: "data/ai-painter/system-governance/stage4-v2-current-cpu-acceptance-v2.json",
  sha256: "c019d94bf2da165c4c30e0ca88ec15444713734c76fb1c6d61255435a6e4ce90",
};

// The CLI pins the entire new registration. Also constrain the revision itself:
// only the two reviewed readers and this evaluator have new program identities.
function verifyRevision(reader, registration) {
  const previous = reader.bound(predecessor);
  const revised = new Set([
    "ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py",
    "scripts/lib/ai-painter-capability-scope-admission.mjs",
    "scripts/lib/ai-painter-stage4-current-cpu.mjs",
  ]);
  for (const binding of previous.programBindings) {
    if (revised.delete(binding.path)) {
      const current = createHash("sha256").update(reader.bytes(binding.path)).digest("hex");
      assert.notEqual(current, binding.sha256, "CPU revision missing: " + binding.path);
      binding.sha256 = current;
    }
  }
  assert.equal(revised.size, 0);
  assert.deepEqual(registration, {
    ...previous,
    schemaVersion: "stage4-v2-current-cpu-acceptance-v3",
    predecessor,
  }, "CPU revision must preserve frozen inputs and match reviewed program bytes");
}

export function verifyCurrentCpu(root, registration, registrationSha256) {
  const reader = createReader(root);
  verifyRevision(reader, registration);
  assert.equal(registration.status, "cpu_supported_inactive");
  assert.deepEqual(registration.activation, { training: false, gpu: false, release: false });
  const programs = new Map(registration.programBindings.map(b => [b.path, b.sha256]));
  assert.equal(programs.size, registration.programBindings.length);
  for (const [file, digest] of programs) reader.bytes(file, digest);

  const parent = reader.bound(registration.parent);
  assert.equal(parent.status, registration.status);
  assert.ok(Object.values(parent.activationGates).every(value => value === false));
  function requireBound(file) {
    assert.ok(programs.has(file), `CPU program missing from current registration: ${file}`);
  }
  for (const binding of Object.values(parent.programBindings)) requireBound(binding.path);
  const python = process.env.AI_PAINTER_PYTHON || (process.platform === "win32"
    ? path.join(root, "ml/ai-painter/.venv/Scripts/python.exe") : "python3");
  const env = { ...process.env, CUDA_VISIBLE_DEVICES: "-1", NVIDIA_VISIBLE_DEVICES: "none",
    AI_PAINTER_CPU_ONLY: "1", AI_PAINTER_ALLOW_GPU: "0", PYTHONDONTWRITEBYTECODE: "1",
    PYTHONOPTIMIZE: "", PYTHONNOUSERSITE: "1" };
  function run(command, args) {
    const result = spawnSync(command, args, { cwd: root, env, encoding: "utf8",
      windowsHide: true, timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, `${args.join(" ")} failed\n${result.stdout}\n${result.stderr}`);
    return result;
  }

  const prerequisites = {};
  assert.deepEqual(Object.keys(parent.prerequisiteBindings).sort(), Object.keys(prerequisiteFields).sort());
  for (const [id, field] of Object.entries(prerequisiteFields)) {
    const binding = parent.prerequisiteBindings[id];
    assert.equal(binding.path, parent[field].path);
    assert.equal(binding.sha256, parent[field].sha256);
    reader.bound(binding);
    assert.equal(binding.executionClass, "cpu_readonly");
    assert.equal(binding.required, true);
    const { command, args } = binding.checkerCommand;
    assert.equal(args.length, 1);
    assert.ok(["node", "python"].includes(command));
    requireBound(args[0]);
    prerequisites[id] = JSON.parse(run(command === "node" ? process.execPath : python, args).stdout);
    if (id === "foundation_autoencoder_lineage") {
      const current = registration.foundationLineageContract;
      const definition = reader.bound(current);
      const output = prerequisites[id];
      assert.equal(current.path, "data/ai-painter/system-governance/ai-painter-stage4-v2-project-foundation-autoencoder-lineage-contract-v2.json");
      assert.equal(output.contractPath, current.path);
      assert.equal(output.contractSha256, current.sha256);
      assert.equal(output.checkpointSha256, definition.checkpoint.sha256);
      assert.equal(output.loadingProofProgramSha256, programs.get(output.loadingProofProgramPath));
      assert.equal(output.checkpointDeserialized, false);
      assert.equal(output.staticQualificationOnly, true);
    }
    if (id === "trainer_loss_support") {
      const current = registration.trainerLossContract;
      const definition = reader.bound(current);
      assert.equal(current.path, "data/ai-painter/system-governance/stage4-semantic-transport-v2-trainer-loss-support-contract-v2.json");
      assert.equal(definition.programBindings.trainer.sha256, programs.get(definition.programBindings.trainer.path));
      assert.equal(definition.programBindings.trainerSupport.sha256, programs.get(definition.programBindings.trainerSupport.path));
      assert.equal(prerequisites[id].contractPath, current.path);
      assert.equal(prerequisites[id].contractSha256, current.sha256);
      assert.equal(prerequisites[id].contractId, definition.contractId);
    }
  }
  for (const test of testModules) requireBound(test.replaceAll(".", "/") + ".py");
  const regression = run(python, ["-B", "-m", "unittest", ...testModules]);
  assert.match(regression.stderr, /Ran 30 tests? in [\d.]+s\s+OK\s*$/u);

  function subject(role, definition) {
    const identity = createHash("sha256").update([registrationSha256, role, definition.sha256].join("\n")).digest("hex");
    return { role, identity: `stage4-v2-current-cpu-${identity}`, definition, status: "passed" };
  }
  const subjects = [subject("parent", registration.parent)];
  requireBound(selectionChecker);
  assert.equal(registration.components.length, 3);
  for (const binding of registration.components) {
    const component = reader.bound(binding);
    assert.deepEqual(component.parentCapability, registration.parent);
    assert.deepEqual(component.frozenProgramBindings, parent.programBindings);
    assert.equal(component.qualification.trainingAllowed, false);
    assert.equal(component.qualification.capabilityReleased, false);
    const lineage = reader.bound(component.compilerLineage);
    for (const entry of [...component.programBindings, ...Object.values(lineage.effectiveProgramBindings),
      ...lineage.evaluatorBindings]) requireBound(entry.path);
    const receipt = JSON.parse(run(python, ["-B", selectionChecker, "--contract", binding.path, "--sha256", binding.sha256,
      "--current-config-sha256", registration.derivedCpuConfigSha256]).stdout);
    assert.deepEqual(receipt.sourceContract, binding);
    assert.equal(receipt.derivedCpuConfigSha256, registration.derivedCpuConfigSha256);
    assert.deepEqual(receipt.samples, registration.expectedSamples);
    subjects.push({ ...subject("component", binding), ...receipt });
  }
  assert.equal(new Set(subjects.map(s => s.identity)).size, 4);
  reader.verifyStable();
  return { status: "passed", scope: "current_inactive_cpu_only", registrationSha256, subjects,
    prerequisites, regression: regression.stderr.trim(), testModules, inputReceipts: reader.receipts(),
    inheritedQualification: false, gpuStarted: false, trainingStarted: false, capabilityReleased: false };
}
