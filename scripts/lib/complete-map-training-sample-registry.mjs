import fs from "node:fs"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { DatabaseSync } from "node:sqlite"
import { publishFileAtomic } from "./atomic-file-publication.mjs"
import { validateRegistrationRequest } from "./complete-map-training-sample-contract.mjs"

export function registryRecordFiles(directory) {
  if (!fs.existsSync(directory)) return []
  const files = []
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...registryRecordFiles(file))
    else if (entry.isFile() && entry.name.endsWith(".json")) files.push(file)
  }
  return files
}

export async function withRegistryWriter(registryRoot, operation) {
  fs.mkdirSync(registryRoot, { recursive: true })
  const db = new DatabaseSync(path.join(registryRoot, ".registration-lock.sqlite"))
  try {
    db.exec("PRAGMA busy_timeout=10000; BEGIN IMMEDIATE")
    return await operation()
  } finally {
    db.close()
  }
}

const derivedRecordFields = new Set([
  "sampleId", "sourceRegistrationRequestOriginalPath", "sourceRegistrationRequestPath", "sourceImageOriginalPath",
  "imageSha256", "imagePerceptualHash", "recordPath", "createdAtUtc", "createdAtAsiaShanghai", "registeredByProgram",
  "manualRecordFabrication", "sourceFileSha256", "conditionPackFileSha256", "ipEvidenceHashes", "ipProvenanceVerifiedByProgram",
])

export function archiveProblems(request, record, dictionaryVersionId) {
  const failures = validateRegistrationRequest(request, dictionaryVersionId)
  if (failures.length) return failures
  const normalize = value => path.relative(process.cwd(), path.resolve(value)).split(path.sep).join("/")
  if (normalize(request.imagePath) !== record.sourceImageOriginalPath) failures.push("archive_source_image_mismatch")
  const requestId = request.sampleId ?? `sample-${request.sampleType}-${record.imageSha256.slice(0, 16)}`
  if (requestId !== record.sampleId) failures.push("archive_sample_id_mismatch")
  for (const [key, value] of Object.entries(request)) {
    if (key === "schemaVersion" || key === "imagePath" || key === "imagePathOriginal") continue
    if (!isDeepStrictEqual(record[key], value)) failures.push(`archive_field_mismatch:${key}`)
  }
  for (const key of Object.keys(record)) {
    if (!Object.hasOwn(request, key) && !derivedRecordFields.has(key)) failures.push(`record_field_absent_from_archive:${key}`)
  }
  return failures
}

function registryEvent(record) {
  const { sampleId, sampleType, imageSha256, recordPath, createdAtUtc, createdAtAsiaShanghai } = record
  return { schemaVersion: "complete-map-sample-registry-event-v1", action: "sample_registered",
    sampleId, sampleType, imageSha256, recordPath, createdAtUtc, createdAtAsiaShanghai }
}

function latestRecord(record) {
  const { sampleId, imageSha256, recordPath, createdAtUtc } = record
  return { schemaVersion: "complete-map-sample-registry-latest-v1", sampleId, imageSha256, recordPath, createdAtUtc }
}

export function registrationJournal(root, records) {
  const ledger = path.join(root, "events.jsonl")
  const latest = path.join(root, "latest.json")
  const bytes = fs.existsSync(ledger) ? fs.readFileSync(ledger) : Buffer.alloc(0)
  const current = fs.existsSync(latest) ? JSON.parse(fs.readFileSync(latest, "utf8")) : null
  const registered = new Map(records.map(row => [row.sampleId, row]))
  const seen = new Set()
  const events = []
  for (const line of bytes.toString("utf8").split("\n").filter(line => line.trim())) {
    const event = JSON.parse(line)
    if (event.action !== "sample_registered") continue
    const record = registered.get(event.sampleId)
    if (!record || seen.has(event.sampleId) || Object.entries(registryEvent(record)).some(([k, v]) => event[k] !== v))
      throw new Error(`registration_event_conflict:${event.sampleId}`)
    seen.add(event.sampleId)
    events.push(record)
  }
  const missing = records.filter(row => !seen.has(row.sampleId)).sort((a,b) => a.createdAtUtc.localeCompare(b.createdAtUtc))
  const last = [...events, ...missing].sort((a,b) => a.createdAtUtc.localeCompare(b.createdAtUtc)).at(-1)
  const expected = last ? latestRecord(last) : null
  return { ledger, latest, bytes, missing, expected, latestMatches: isDeepStrictEqual(current, expected) }
}

export function completeRegistrationJournal(root, records, newSampleId, verifyRecovery) {
  const state = registrationJournal(root, records)
  if (state.missing.length) {
    const lines = state.missing.map(record => {
      const event = registryEvent(record)
      if (record.sampleId !== newSampleId) {
        verifyRecovery(record)
        event.recoveredAtUtc = new Date().toISOString()
      }
      return JSON.stringify(event) + "\n"
    })
    const separator = state.bytes.length && state.bytes.at(-1) !== 10 ? "\n" : ""
    publishFileAtomic(state.ledger, Buffer.concat([state.bytes, Buffer.from(separator + lines.join(""))]))
  }
  if (!state.latestMatches && state.expected) {
    publishFileAtomic(state.latest, JSON.stringify(state.expected, null, 2) + "\n")
  }
}
