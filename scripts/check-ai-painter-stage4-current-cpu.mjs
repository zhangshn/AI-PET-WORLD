import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

assert.equal(process.argv.length, 2, "This entry checks all registered current CPU subjects.");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const registrationFile = "data/ai-painter/system-governance/stage4-v2-current-cpu-acceptance-v1.json";
const bytes = readFileSync(registrationFile);
const registrationSha256 = digest(bytes);
assert.equal(registrationSha256, "5d9152af1f0df3d1cd1536b0bc4cb5c8f8298a7d63521665c148ec419bb46435", "Stage4 current CPU registration SHA mismatch");
const registration = JSON.parse(bytes);
const evaluator = "scripts/lib/ai-painter-stage4-current-cpu.mjs";
const binding = registration.programBindings.find(b => b.path === evaluator);
assert.equal(digest(readFileSync(evaluator)), binding.sha256, "Stage4 CPU evaluator SHA mismatch");
const { verifyCurrentCpu } = await import("./lib/ai-painter-stage4-current-cpu.mjs");
console.log(JSON.stringify(verifyCurrentCpu(process.cwd(), registration, registrationSha256), null, 2));
