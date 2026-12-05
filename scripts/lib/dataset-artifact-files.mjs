import fs from "node:fs"
import path from "node:path"

// Keep the directory order used by artifact indexes and package manifests.
function collect(directory, basename, optional, files) {
  if (optional && !fs.existsSync(directory)) return
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name)
    if (entry.isDirectory()) collect(child, basename, optional, files)
    else if (entry.isFile() && (!optional || entry.name === basename)) files.push(child)
  }
}

export function listArtifactFiles(directory) {
  const files = []
  collect(directory, undefined, false, files)
  return files
}

export function findArtifactFilesByName(directory, basename) {
  const files = []
  collect(directory, basename, true, files)
  return files
}
