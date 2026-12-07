import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"
import { buildWorldVisualFactManifestFromNaturalFacts } from "./lib/natural-world-visual-manifest.mjs"
export { buildWorldVisualFactManifestFromNaturalFacts }

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { request: { type: "string" } } })
  assert(values.request, "an explicit --request with natural-world source bindings is required")
  const request = JSON.parse(fs.readFileSync(values.request, "utf8"))
  const result = await buildWorldVisualFactManifestFromNaturalFacts(request)
  console.log(JSON.stringify(result))
}
