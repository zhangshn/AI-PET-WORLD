import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"
import { buildInitialNaturalWorldVisualTask } from "./lib/natural-world-visual-task.mjs"
export { buildInitialNaturalWorldVisualTask }

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { values } = parseArgs({ options: { request: { type: "string" } } })
  assert(values.request, "an explicit --request with natural-world source bindings is required")
  const request = JSON.parse(fs.readFileSync(values.request, "utf8"))
  for (const name of ["taskPath", "directorPath"]) {
    const target = request[name]
    assert(typeof target === "string" && target.endsWith(".json") && !/[\\:]/.test(target)
      && target.split("/").every(part => part && part !== "." && part !== ".."), "invalid bound " + name)
  }
  const result = await buildInitialNaturalWorldVisualTask(request)
  console.log(JSON.stringify(result))
}
