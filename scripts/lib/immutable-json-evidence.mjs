import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { createHash } from "node:crypto"
import { publishFileAtomic } from "./atomic-file-publication.mjs"

export function resolveReviewEvidencePath(root, logical) {
  assert.equal(typeof logical, "string")
  assert.ok(logical && !path.isAbsolute(logical) && !/^[A-Za-z]:/u.test(logical)
    && !logical.includes("\\") && logical.split("/").every(part =>
      part && ![".", "..", "latest", "latest.json"].includes(part)))
  const target = path.resolve(root, logical)
  assert.ok(target.startsWith(`${root}${path.sep}`))
  return target
}

export function readReviewEvidence(root, binding) {
  assert.deepEqual(Object.keys(binding ?? {}).sort(), ["path", "sha256"])
  assert.match(binding.sha256, /^[0-9a-f]{64}$/u)
  const payload = fs.readFileSync(resolveReviewEvidencePath(root, binding.path))
  assert.equal(createHash("sha256").update(payload).digest("hex"), binding.sha256, `changed evidence: ${binding.path}`)
  return payload
}

export function createImmutableJsonWriter({ resolvePath = value => value, describeExisting } = {}) {
  return (file, value) => {
    const target = resolvePath(file)
    if (describeExisting) assert.equal(fs.existsSync(target), false, `immutable_file_exists:${describeExisting(target)}`)
    const json = JSON.stringify(value, null, 2)
    if (json === undefined) throw new TypeError("Evidence must be a JSON value")
    publishFileAtomic(target, json + "\n", { exclusive: true })
  }
}

export function writeOrVerifyJsonFile(target, value, { createParent = true, differenceMessage = "closure record differs" } = {}) {
  const json = JSON.stringify(value, null, 2)
  if (json === undefined) throw new TypeError("Evidence must be a JSON value")
  const bytes = Buffer.from(json + "\n")

  function verifyExisting() {
    let existing
    try {
      existing = fs.readFileSync(target)
    } catch (error) {
      if (error.code === "ENOENT") return false
      throw error
    }
    assert.ok(existing.equals(bytes), differenceMessage)
    return true
  }

  if (!verifyExisting()) {
    try {
      publishFileAtomic(target, bytes, { exclusive: true, createParent })
    } catch (error) {
      if (error.code !== "EEXIST" || error.syscall !== "link" || !verifyExisting()) throw error
    }
  }
  return bytes
}

export function createImmutableReviewWriter(directory, resolvePath) {
  return (name, value) => {
    const logical = `${directory}/${name}`
    const bytes = writeOrVerifyJsonFile(resolvePath(logical), value, { createParent: false })
    return { path: logical, sha256: createHash("sha256").update(bytes).digest("hex") }
  }
}
