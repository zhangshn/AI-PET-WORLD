import fs from "node:fs"
import { createReader } from "./lib/ai-painter-stage4-dataset-audit.mjs"
import path from "node:path"
import { createHash } from "node:crypto"
import { parseArgs } from "node:util"
import { ALLOWED_SPLITS } from "./lib/complete-map-training-sample-contract.mjs"
import { ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION, validateOriginalImageIntakeRequest, verifyMeasuredWindowPurpose } from "./lib/original-image-library-contract.mjs"

const ROOT = process.cwd()
const OUTPUT_ROOT = path.join(ROOT, ".runtime", "ai-painter", "project-owned-sample-intake")
const { values } = parseArgs({ options: {
  "purpose-freeze": { type: "string" }, "purpose-freeze-sha256": { type: "string" },
  task: { type: "string" }, split: { type: "string" }, "source-type": { type: "string", default: "owner_created" },
} })
assert(values.task && values.split, "supply the fixed --task and its registered --split")
const split = values.split
assert(ALLOWED_SPLITS.has(split), "unsupported sample split")
const sourceType = values["source-type"]
assert(["owner_created", "commissioned_full_assignment"].includes(sourceType), "unsupported artist source type")

const taskPath = values.task
const task = readJson(taskPath)
const packPath = projectPath(path.join(path.dirname(resolveProjectPath(taskPath)), "compiled-conditions", "condition-pack.json"))
const pack = readJson(packPath)
assert(pack.taskId === task.taskId && pack.taskSha256 === task.taskSha256 && pack.worldId === task.worldId
  && pack.dictionaryVersionId === task.dictionaryVersionId && pack.channels?.length === 23, "condition pack differs from the fixed task")
const freezePath = values["purpose-freeze"]
const freezeDigest = values["purpose-freeze-sha256"]
let purposeFreeze
let freeze
if (freezePath || freezeDigest) {
  assert(freezePath && freezeDigest, "supply both the purpose freeze path and its fixed SHA-256")
  const bytes = fs.readFileSync(resolveProjectPath(freezePath))
  assert(createHash("sha256").update(bytes).digest("hex") === freezeDigest, "purpose freeze digest differs")
  freeze = JSON.parse(bytes)
  purposeFreeze = { path: projectPath(resolveProjectPath(freezePath)), sha256: freezeDigest }
}
const measuredPurpose = verifyMeasuredWindowPurpose(task, pack, split, createReader(ROOT).bound, freeze)
const library = readJson("data/world-samples/original-image-library/natural-home-v1/library.json")
const snapshotPath = library.provisionalVisualSnapshotPath
const snapshot = readJson(snapshotPath)
assert(snapshot.worldProfileId === task.worldProfileId, "visual snapshot and task world profiles differ")

const commissioned = sourceType === "commissioned_full_assignment"
const template = {
  schemaVersion: ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION,
  categoryId: "complete-maps",
  title: "REQUIRED_ORIGINAL_IMAGE_TITLE",
  imagePath: "REQUIRED_ORIGINAL_COMPLETE_MAP.png",
  classification: { mapScope: "complete-natural-home-map" },
  source: {
    sourceType,
    creationMethod: commissioned ? "commissioned_original_full_assignment" : "project_owner_original_human_created",
    rightsHolder: "REQUIRED_RIGHTS_HOLDER_ID",
    thirdPartyContentUsed: false, thirdPartyGenerativeModelUsed: false, copiedFromExistingWork: false,
  },
  worldBinding: {
    worldId: task.worldId, tick: task.tick, taskPackageId: task.taskId, worldProfileId: snapshot.worldProfileId,
    snapshotId: snapshot.snapshotId, snapshotPath, snapshotIsFinal: snapshot.isFinal, biomeType: snapshot.biomeType,
  },
  conditionBinding: { split, taskId: task.taskId, task: binding(taskPath), conditionPack: binding(packPath),
    ...(purposeFreeze ? { purposeFreeze } : {}) },
  conditionFiles: [projectPath(resolveProjectPath(taskPath)), packPath, ...(purposeFreeze ? [purposeFreeze.path] : []),
    ...(measuredPurpose ? [measuredPurpose.sourceGeometry.path, measuredPurpose.measurementPlan.path] : [])],
  layerFiles: ["REQUIRED_LAYERED_SOURCE_FILE.psd"],
  rightsFiles: commissioned ? ["REQUIRED_CREATION_EVIDENCE", "REQUIRED_WRITTEN_ASSIGNMENT"] : ["REQUIRED_CREATION_EVIDENCE"],
}
const failures = validateOriginalImageIntakeRequest(template)
assert(failures.length === 0, failures.join(", "))
const timestamp = new Date().toISOString()
fs.mkdirSync(OUTPUT_ROOT, { recursive: true })
const intakeDir = fs.mkdtempSync(path.join(OUTPUT_ROOT, "project-owned-sample-intake-"))
const templatePath = path.join(intakeDir, "original-image-intake-request-template.json")
writeJson(templatePath, template)
const output = {
  schemaVersion: "project-owned-sample-intake-latest-v1", status: "pending_original_intake",
  intakeId: path.basename(intakeDir), generatedAtUtc: timestamp, generatedAtAsiaShanghai: formatShanghai(timestamp),
  taskId: task.taskId, conditionPackId: pack.conditionPackId, split, templatePath: projectPath(templatePath),
  automaticStorage: true, registeredSampleCreated: false,
}
console.log(JSON.stringify(output, null, 2))

function binding(value) {
  const file = resolveProjectPath(value)
  return { path: projectPath(file), sha256: createHash("sha256").update(fs.readFileSync(file)).digest("hex") }
}

function readJson(value) {
  return JSON.parse(fs.readFileSync(resolveProjectPath(value), "utf8"))
}

function resolveProjectPath(value) {
  const resolved = path.resolve(ROOT, value)
  assert(resolved === ROOT || resolved.startsWith(`${ROOT}${path.sep}`), `path escapes project root: ${value}`)
  return resolved
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`)
}

function projectPath(value) {
  return path.relative(ROOT, path.resolve(value)).replace(/\\/g, "/")
}

function formatShanghai(iso) {
  return `${new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(iso)).replace(" ", "T")}+08:00`
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}
