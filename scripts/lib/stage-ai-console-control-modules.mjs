import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

// The standalone Node checks run the same stores in a temporary directory.
// Node needs explicit extensions for imports that the application bundler resolves.
export function stageAiConsoleControlModules(sourceRoot, targetRoot, moduleNames) {
  const names = new Set(moduleNames)
  const versionHelper = "sqlite-store-version.mjs"
  writeFileSync(path.join(targetRoot, versionHelper), readFileSync(path.join(sourceRoot, versionHelper)), { flag: "wx" })
  for (const name of names) {
    const filename = name + ".ts"
    const source = readFileSync(path.join(sourceRoot, filename), "utf8")
    const staged = source.replace(/from "\.\/([\w-]+)"/gu, (original, dependency) =>
      names.has(dependency) ? `from "./${dependency}.ts"` : original)
    writeFileSync(path.join(targetRoot, filename), staged, { flag: "wx" })
  }
}
