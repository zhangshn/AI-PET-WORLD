import { publishFileAtomic } from "./atomic-file-publication.mjs"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { gunzipSync, gzipSync } from "node:zlib"

export function readEarthRunManifest(root, latestPath, role) {
  const pointer = JSON.parse(fs.readFileSync(latestPath, "utf8"))
  if (typeof pointer.runPath !== "string" || !pointer.runPath) {
    throw new Error(`latest pointer has no runPath: ${path.relative(root, latestPath)}`)
  }
  const bytes = fs.readFileSync(path.join(root, pointer.runPath))
  const manifest = JSON.parse(bytes)
  if (typeof manifest.runId !== "string" || !manifest.runId ||
      (pointer.runId !== undefined && pointer.runId !== manifest.runId)) {
    throw new Error(`source run identity mismatch: ${role}`)
  }
  const evidence = {
    role, runId: manifest.runId, path: pointer.runPath,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  }
  return { manifest, evidence }
}

export function readVerifiedRasterSource(root, relativePath, expectedSha256) {
  const file = path.join(root, relativePath)
  let compressed
  try {
    compressed = fs.readFileSync(file)
  } catch (error) {
    if (error.code === "ENOENT") throw new Error(`evidence missing: ${relativePath}`, { cause: error })
    throw error
  }
  const actual = createHash("sha256").update(compressed).digest("hex")
  if (actual !== expectedSha256) throw new Error(`evidence hash mismatch: ${relativePath}`)
  return compressed
}

export function decodeRasterBytes(compressed, expectedBytes, sizeError) {
  if (!Number.isSafeInteger(expectedBytes) || expectedBytes < 0) throw new Error(sizeError)
  let bytes
  try {
    bytes = gunzipSync(compressed, { maxOutputLength: Math.max(1, expectedBytes) })
  } catch (error) {
    if (error.code === "ERR_BUFFER_TOO_LARGE") throw new Error(sizeError, { cause: error })
    throw error
  }
  if (bytes.length !== expectedBytes) throw new Error(sizeError)
  return bytes
}

export function writeGzipAtomic(filePath, bytes) {
  publishFileAtomic(filePath, gzipSync(bytes, { level: 9 }))
}
