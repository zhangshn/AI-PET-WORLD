import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { publishFileAtomic } from "./lib/atomic-file-publication.mjs"
import { indexArtifact, indexProgramEvent, openStorageCatalog, readArtifactFileMetadata } from "./lib/ai-pet-world-storage-catalog.mjs"
import { logicalProjectPath, physicalPathForLogical, physicalRuntimeRoot, projectRoot } from "./lib/ai-pet-world-storage.mjs"

const args = parseArgs(process.argv.slice(2))
const runRoot = resolveLogical(args.runRoot)
const terminal = resolveLogical(args.terminal)
if (!fs.statSync(runRoot).isDirectory()) throw new Error("run root is not a directory")
if (!fs.statSync(terminal).isFile()) throw new Error("terminal is not a file")
const terminalBytes = fs.readFileSync(terminal)
const terminalValue = JSON.parse(terminalBytes.toString("utf8"))
const terminalSha256 = crypto.createHash("sha256").update(terminalBytes).digest("hex")
const eventLedger = path.join(runRoot, "program-event.json")
const db = openStorageCatalog()
db.exec("BEGIN IMMEDIATE")
let event
try {
  const prior = fs.existsSync(eventLedger) ? JSON.parse(fs.readFileSync(eventLedger, "utf8")) : undefined
  const timestamp = terminalValue.recordedAtUtc ?? prior?.timestamp ?? new Date().toISOString()
  event = {
    id: `${args.runId}:${args.kind}`,
    timestamp,
    action: args.action,
    runId: args.runId,
    kind: args.kind,
    status: terminalValue.status ?? "unknown",
    title: args.title,
    titleZh: args.titleZh,
    evidencePath: logicalProjectPath(terminal),
    terminalSha256,
  }
  if (prior !== undefined && !isDeepStrictEqual(prior, event)) throw new Error("existing program event differs")
  const existing = db.prepare("SELECT event_json FROM program_events WHERE event_id = ?").get(event.id)
  if (existing) {
    if (!isDeepStrictEqual(JSON.parse(existing.event_json), event)) throw new Error("catalog program event differs")
    throw new Error("program event already exists")
  }
  if (prior === undefined) publishFileAtomic(eventLedger, JSON.stringify(event, null, 2) + "\n", { exclusive: true })
  for (const file of walk(runRoot)) {
    indexArtifact({
      logicalPath: logicalProjectPath(file),
      storageLayer: "hot",
      runId: args.runId,
      artifactType: args.kind,
      ...readArtifactFileMetadata(file),
    })
  }
  if (readArtifactFileMetadata(terminal).sha256 !== terminalSha256) throw new Error("terminal changed during indexing")
  indexProgramEvent(event)
  db.exec("COMMIT")
} catch (error) {
  try {
    db.exec("ROLLBACK")
  } catch (rollbackError) {
    throw new AggregateError([error, rollbackError], "Catalog update and rollback failed", { cause: error })
  }
  throw error
}
process.stdout.write(`${JSON.stringify({ status: "indexed", runId: args.runId, event, eventLedger: logicalProjectPath(eventLedger) }, null, 2)}\n`)

function parseArgs(values) {
  const result = {}
  for (let i = 0; i < values.length; i += 2) {
    const name = values[i]
    if (!name?.startsWith("--") || !values[i + 1]) throw new Error(`invalid argument: ${name}`)
    result[name.slice(2)] = values[i + 1]
  }
  for (const name of ["runRoot", "terminal", "runId", "kind", "action", "title", "titleZh"]) {
    if (!result[name]) throw new Error(`--${name} is required`)
  }
  return result
}

function resolveLogical(value) {
  if (path.isAbsolute(value)) throw new Error("absolute logical path is forbidden")
  const resolved = physicalPathForLogical(value)
  const permitted = resolved.startsWith(projectRoot + path.sep) || resolved.startsWith(physicalRuntimeRoot + path.sep)
  if (!permitted) throw new Error("logical path escapes registered storage")
  return resolved
}

function walk(directory) {
  const files = []
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...walk(child))
    else if (entry.isFile()) files.push(child)
  }
  return files
}
