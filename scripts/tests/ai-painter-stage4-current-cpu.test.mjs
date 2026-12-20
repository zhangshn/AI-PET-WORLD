import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { verifyCurrentCpu } from "../lib/ai-painter-stage4-current-cpu.mjs";

const entry = path.resolve("scripts/check-ai-painter-stage4-current-cpu.mjs");
const file = "data/ai-painter/system-governance/stage4-v2-current-cpu-acceptance-v4.json";
const current = JSON.parse(readFileSync(file));
const previous = JSON.parse(readFileSync(current.predecessor.path));
const changes = [
  "ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py",
  "scripts/lib/ai-painter-stage4-current-cpu.mjs",
];
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

function fixture(t) {
  const base = path.resolve(tmpdir());
  const root = mkdtempSync(path.join(base, "inactive-stage4-cpu-"));
  t.after(() => {
    assert.equal(path.dirname(root), base);
    rmSync(root, { recursive: true, force: true });
  });
  for (const source of [file, current.predecessor.path, ...changes]) {
    const target = path.join(root, source);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(source, target);
  }
  return root;
}

test("frozen V3 still differs from V2 only in the three previously reviewed identities", () => {
  const bytes = readFileSync(previous.predecessor.path);
  assert.equal(digest(bytes), previous.predecessor.sha256);
  const expected = JSON.parse(bytes);
  expected.schemaVersion = "stage4-v2-current-cpu-acceptance-v3";
  expected.predecessor = previous.predecessor;
  const revised = [...changes, "scripts/lib/ai-painter-capability-scope-admission.mjs"];
  for (const binding of expected.programBindings) {
    if (!revised.includes(binding.path)) continue;
    const prior = previous.programBindings.find(ref => ref.path === binding.path);
    assert.notEqual(prior.sha256, binding.sha256);
    binding.sha256 = prior.sha256;
  }
  assert.deepEqual(previous, expected);
});

test("inactive CPU revision retains the entire V3 contract except reviewed program identities", () => {
  assert.equal(digest(readFileSync(current.predecessor.path)), current.predecessor.sha256);
  assert.equal(current.programBindings.length, 82);
  const expected = structuredClone(previous);
  expected.schemaVersion = "stage4-v2-current-cpu-acceptance-v4";
  expected.predecessor = current.predecessor;
  for (const item of expected.programBindings) {
    const actual = digest(readFileSync(item.path));
    if (changes.includes(item.path)) assert.notEqual(actual, item.sha256);
    else assert.equal(actual, item.sha256, item.path);
    item.sha256 = actual;
  }
  assert.deepEqual(current, expected);
  assert.equal(current.status, "cpu_supported_inactive");
  assert.deepEqual(current.activation, { training: false, gpu: false, release: false });
});

test("CPU entry rejects stale or edited registrations before importing the evaluator", t => {
  const root = fixture(t);
  for (const value of [previous, { ...current, expectedSamples: [] }]) {
    writeFileSync(path.join(root, file), JSON.stringify(value));
    const check = spawnSync(process.execPath, [entry], { cwd: root, encoding: "utf8", windowsHide: true });
    assert.equal(check.status, 1);
    assert.match(check.stderr, /Stage4 current CPU registration SHA mismatch/);
  }
});

test("CPU evaluator rejects drift in any frozen field or revised source before running prerequisites", t => {
  const root = fixture(t);
  const reject = value => assert.throws(
    () => verifyCurrentCpu(root, value, digest(JSON.stringify(value))),
    /CPU revision must preserve frozen inputs/,
  );
  reject(previous);
  for (const mutate of [
    value => { value.activation.training = true; },
    value => { value.parent.sha256 = "a".repeat(64); },
    value => { value.components.pop(); },
    value => { value.expectedSamples[0].split = "validation"; },
    value => { value.derivedCpuConfigSha256 = "b".repeat(64); },
    value => { value.programBindings[0].sha256 = "c".repeat(64); },
    value => { value.programBindings.pop(); },
  ]) {
    const altered = structuredClone(current);
    mutate(altered);
    reject(altered);
  }
  for (const source of changes) {
    const target = path.join(root, source);
    writeFileSync(target, Buffer.concat([readFileSync(source), Buffer.from("\n")]));
    reject(current);
    copyFileSync(source, target);
  }
  writeFileSync(path.join(root, current.predecessor.path), "{}");
  assert.throws(() => verifyCurrentCpu(root, current, digest(readFileSync(file))), /SHA mismatch/);
});
