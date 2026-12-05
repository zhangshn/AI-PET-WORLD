import fs from "node:fs"
import path from "node:path"
import { randomUUID } from "node:crypto"
import { projectPath } from "./ai-painter-program-event-store.mjs"
import { writeExclusiveEvidence } from "./exclusive-evidence-write.mjs"

function matchesExisting(file, bytes) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false })
  if (!stat) return false
  if (!stat.isFile() || !fs.readFileSync(file).equals(bytes)) {
    throw new Error(`immutable source differs: ${projectPath(file)}`)
  }
  return true
}

export function writeImmutableBytes(file, bytes) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (matchesExisting(file, bytes)) return
  const staged = path.join(path.dirname(file), `.source-${randomUUID()}.pending`)
  writeExclusiveEvidence(staged, bytes)
  let failure
  try {
    try {
      fs.linkSync(staged, file)
    } catch (error) {
      if (error.code !== "EEXIST" || !matchesExisting(file, bytes)) throw error
    }
  } catch (error) {
    failure = error
  }
  try {
    fs.unlinkSync(staged)
  } catch (cleanupError) {
    if (failure) throw new AggregateError([failure, cleanupError], "Source publication and staging cleanup failed", { cause: failure })
    throw cleanupError
  }
  if (failure) throw failure
}
