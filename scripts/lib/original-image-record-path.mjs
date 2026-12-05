import fs from "node:fs"
import path from "node:path"
import { ORIGINAL_IMAGE_CATEGORIES } from "./original-image-library-contract.mjs"

function requireDescendant(parent, file) {
  const relative = path.relative(fs.realpathSync(parent), fs.realpathSync(file))
  if (!relative || relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
    throw new Error("original image record is outside its library category")
  }
}

function collectRecordMatches(directory, recordId, matches) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith(".")) continue
    const child = path.join(directory, entry.name)
    const record = path.join(child, "record.json")
    if (entry.name === recordId && fs.existsSync(record)) matches.push(record)
    else collectRecordMatches(child, recordId, matches)
  }
}

export function findOriginalImageRecord(libraryRoot, categoryId, recordId) {
  if (!ORIGINAL_IMAGE_CATEGORIES.has(categoryId)) throw new Error("invalid original image category")
  if (typeof recordId !== "string" || !/^[a-z0-9][a-z0-9_-]{1,95}$/.test(recordId)) {
    throw new Error("invalid original image record id")
  }
  const category = path.join(libraryRoot, categoryId)
  const direct = path.join(category, recordId, "record.json")
  if (!fs.existsSync(category)) {
    if (categoryId === "complete-maps") return direct
    throw new Error(`original image category directory is missing: ${categoryId}`)
  }
  requireDescendant(libraryRoot, category)
  if (categoryId === "complete-maps") {
    if (fs.existsSync(direct)) requireDescendant(category, direct)
    return direct
  }
  const matches = []
  collectRecordMatches(category, recordId, matches)
  if (matches.length !== 1) {
    throw new Error(`expected one record for ${categoryId}/${recordId}, found ${matches.length}`)
  }
  requireDescendant(category, matches[0])
  return matches[0]
}
