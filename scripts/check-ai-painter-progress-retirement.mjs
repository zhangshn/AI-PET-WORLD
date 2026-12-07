import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const legacyUiRoot = path.join(projectRoot, "src", "app", "ai-painter-progress");
const sharedTypesPath = path.join(projectRoot, "src", "server", "ai-painter-current-training-types.ts");
const currentTrainingServerPath = path.join(projectRoot, "src", "server", "ai-painter-current-training.ts");
const localTaskServerPath = path.join(projectRoot, "src", "server", "ai-painter-local-task-console.ts");
const sharedApiRoot = path.join(projectRoot, "src", "app", "api", "ai-painter");

function listFiles(root) {
  if (!fs.existsSync(root)) return [];
  const entries = fs.readdirSync(root, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const target = path.join(root, entry.name);
    return entry.isDirectory() ? listFiles(target) : [target];
  });
}

assert.deepEqual(listFiles(legacyUiRoot), [], "retired UI route is present");

assert.ok(fs.existsSync(sharedTypesPath), "server-owned training snapshot types must exist");
const currentTraining = fs.readFileSync(currentTrainingServerPath, "utf8");
assert.match(currentTraining, /@\/server\/ai-painter-current-training-types/u);
assert.doesNotMatch(currentTraining, /@\/app\/ai-painter-progress/u);
assert.equal(fs.existsSync(localTaskServerPath), false, "retired Phase 1 preview implementation is present");
assert.equal(fs.existsSync(path.join(sharedApiRoot, "task-console", "route.ts")), false, "retired Phase 1 preview route is present");

assert.ok(fs.existsSync(sharedApiRoot), "shared AI Painter APIs must remain available for non-retired consumers");
for (const requiredApi of [
  "current-training/route.ts",
  "original-images/[categoryId]/[recordId]/route.ts",
]) {
  assert.ok(fs.existsSync(path.join(sharedApiRoot, ...requiredApi.split("/"))), `shared API removed: ${requiredApi}`);
}

for (const retiredApi of [
  "original-images/[categoryId]/[recordId]/owner-review/route.ts",
  "assets/[assetId]/[view]/route.ts",
  "candidate-reviews/route.ts",
  "quality-samples/[sampleId]/image/route.ts",
]) {
  assert.equal(fs.existsSync(path.join(sharedApiRoot, retiredApi)), false, "retired single-asset API present: " + retiredApi);
}

const archivedDocsRoot = path.join(projectRoot, "docs", "ai-painter-progress");
assert.deepEqual(listFiles(archivedDocsRoot), [], "retired page documents must stay outside the project");
const scripts = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8")).scripts;
for (const name of ["ai-painter-local-task-console-phase1", "ai-painter-current-training-dashboard", "ai-painter-model-training-alignment", "ai-painter-generated-results-page-lock", "ai-painter-admin-backend-automation"]) {
  assert.equal(Object.hasOwn(scripts, "check:" + name), false, "retired command is still registered: " + name);
  assert.equal(fs.existsSync(path.join(projectRoot, "scripts", "check-" + name + ".mjs")), false, "retired checker still present: " + name);
}
console.log("Retired dashboard routes and commands are absent. Current shared API entries are present.");
