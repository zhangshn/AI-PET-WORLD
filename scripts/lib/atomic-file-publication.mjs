import fs from "node:fs"
import path from "node:path"
import { randomUUID } from "node:crypto"

export function publishFileAtomic(filePath, contents, { exclusive = false, beforePublish, createParent = true, mode } = {}) {
  if (createParent) fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const temp = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  let descriptor = null
  let tempIdentity = null
  const ownsTemp = () => {
    if (tempIdentity === null) return false
    const current = fs.lstatSync(temp, { bigint: true })
    return current.isFile() && current.dev === tempIdentity.dev && current.ino === tempIdentity.ino
  }
  try {
    descriptor = fs.openSync(temp, "wx", mode)
    tempIdentity = fs.fstatSync(descriptor, { bigint: true })
    fs.writeFileSync(descriptor, contents, "utf8")
    fs.fsyncSync(descriptor)
    const closingDescriptor = descriptor
    descriptor = null
    fs.closeSync(closingDescriptor)
    if (beforePublish) beforePublish({ filePath, temp })
    if (!ownsTemp()) throw new Error(`temporary file identity changed: ${temp}`)
    if (exclusive) {
      // A same-directory hard link publishes complete bytes without replacing an
      // existing name. Do not fall back to rename: it can overwrite a racing run.
      fs.linkSync(temp, filePath)
      if (!ownsTemp()) throw new Error(`temporary file identity changed: ${temp}`)
      fs.unlinkSync(temp)
    } else {
      fs.renameSync(temp, filePath)
    }
    tempIdentity = null
    fsyncDirectoryBestEffort(path.dirname(filePath))
  } catch (error) {
    // Cleanup must neither replace the write failure nor skip independent cleanup.
    // A failed close may already have consumed its descriptor; never retry it.
    try { if (descriptor !== null) fs.closeSync(descriptor) } catch { /* Preserve the primary failure. */ }
    try { if (tempIdentity && fs.existsSync(temp) && ownsTemp()) fs.unlinkSync(temp) } catch { /* Leave the temporary file for diagnosis. */ }
    throw error
  }
}

export function fsyncDirectoryBestEffort(directory) {
  let descriptor = null
  let syncFailed = false
  try {
    descriptor = fs.openSync(directory, "r")
    fs.fsyncSync(descriptor)
  } catch (error) {
    if (!["EACCES", "EBADF", "EINVAL", "EISDIR", "EPERM"].includes(error?.code)) {
      syncFailed = true
      throw error
    }
  } finally {
    try {
      if (descriptor !== null) fs.closeSync(descriptor)
    } catch (closeError) {
      if (!syncFailed) throw closeError
    }
  }
}
