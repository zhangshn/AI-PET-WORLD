import fs from "node:fs"
import { createHash } from "node:crypto"
import { withReadHandle } from "../../src/server/read-handle.mjs"

export function sameFileRevision(a, b) {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
    a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs
}

export function readDescriptorSha256(descriptor, size, truncated) {
  const digest = createHash("sha256")
  const chunkLimit = 1024n * 1024n
  const chunk = Buffer.allocUnsafe(Number(size < chunkLimit ? size : chunkLimit))
  let remaining = size
  while (remaining > 0n) {
    const length = remaining < chunkLimit ? Number(remaining) : chunk.length
    const count = fs.readSync(descriptor, chunk, 0, length, null)
    if (!count) throw truncated()
    digest.update(chunk.subarray(0, count))
    remaining -= BigInt(count)
  }
  return digest.digest("hex")
}

export function streamedFileSha256(file) {
  return withReadHandle(file, descriptor => {
    const initial = fs.fstatSync(descriptor, { bigint: true })
    if (!initial.isFile()) throw new Error(`Expected a regular file: ${file}`)
    const digest = readDescriptorSha256(descriptor, initial.size, () => new Error(`File was truncated while hashing: ${file}`))
    if (!sameFileRevision(initial, fs.statSync(file, { bigint: true }))) {
      throw new Error(`File changed while hashing: ${file}`)
    }
    return digest
  })
}
