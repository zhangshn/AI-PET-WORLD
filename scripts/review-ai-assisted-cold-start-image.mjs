import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"
import { findOriginalImageRecord } from "./lib/original-image-record-path.mjs"

export async function reviewColdStartSource(args) {
  const { values } = parseArgs({ args, options: {
    "record-id": { type: "string" },
    "category-id": { type: "string", default: "complete-maps" },
    "parent-review": { type: "string" },
    "parent-review-sha256": { type: "string" },
  } })
  const recordId = values["record-id"]
  const category = values["category-id"]
  const priorPath = values["parent-review"]
  const priorSha = values["parent-review-sha256"]
  assert(Boolean(priorPath) === Boolean(priorSha), "parent review path and SHA must be supplied together")
  assert.equal(category, "complete-maps", "source correction requires a complete map")
  const root = process.cwd()
  const library = path.join(root, "data/world-samples/original-image-library/natural-home-v1")
  const file = findOriginalImageRecord(library, category, recordId)
  const record = JSON.parse(fs.readFileSync(file, "utf8"))
  assert.equal(record.recordId, recordId, "record id mismatch")
  assert.equal(record.categoryId, category, "record category mismatch")
  assert(record.sourceCorrection, "new machine review requires a source correction; historical reviews are read-only")
  const parentReview = priorPath ? { path: priorPath, sha256: priorSha } : null
  if (record.aiAssistedColdStart?.policyVersion === "AI-PAINTER-DATA-PROVENANCE-1.8") {
    const { reviewCurrentSourceCorrection } = await import("./lib/ai-painter-source-correction-review-v1.mjs")
    return reviewCurrentSourceCorrection({ root, recordPath: path.relative(root, file).split(path.sep).join("/"), parentReview })
  }
  const { reviewGuideSource } = await import("./lib/ai-painter-guide-source-review.mjs")
  return reviewGuideSource({ recordId, parentReview })
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const review = await reviewColdStartSource(process.argv.slice(2))
  console.log(JSON.stringify(review, null, 2))
  process.exitCode = review.passed ? 0 : 1
}
