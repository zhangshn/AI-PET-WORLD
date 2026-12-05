import assert from "node:assert/strict"
import { resolveExistingProjectFile, resolveWritableProjectPath, sha256File } from "./ai-painter-autonomous-package-validation-v1.mjs"
import path from "node:path"
import { physicalRuntimeRoot, projectRoot } from "./ai-pet-world-storage.mjs"

export function projectRelativeEvidencePath(value) {
  const absolute = path.resolve(value)
  const relative = path.relative(physicalRuntimeRoot, absolute)
  if (relative === "") return ".runtime"
  if (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative)) {
    return ".runtime/" + relative.split(path.sep).join("/")
  }
  return path.relative(projectRoot, absolute).split(path.sep).join("/")
}

export function resolveStage4EvidencePath(root, relativePath) {
  assert.ok(typeof relativePath === "string" && relativePath.length > 0, "project-relative path required")
  assert.ok(!path.isAbsolute(relativePath) && !path.win32.isAbsolute(relativePath) && !/^[a-z]:/iu.test(relativePath), "project-relative path required")
  assert.ok(!relativePath.split(/[\\/]/u).includes(".."), "path escapes project root")
  return resolveWritableProjectPath(root, relativePath)
}

export function verifyStage4EvidenceBinding(root, binding, role) {
  assert.ok(binding && typeof binding === "object", `${role} binding missing`)
  assert.match(binding.sha256 ?? "", /^[a-f0-9]{64}$/u, `${role} SHA-256 invalid`)
  const file = resolveExistingProjectFile(root, binding.path)
  assert.equal(sha256File(file), binding.sha256, `${role} SHA-256 mismatch`)
  return file
}

export function bindStage4EvidenceFile(root, relativePath, expected = null) {
  const file = resolveExistingProjectFile(root, relativePath)
  const actual = sha256File(file)
  if (expected !== null) assert.equal(actual, expected, `binding_sha_mismatch:${relativePath}`)
  return { path: relativePath.replaceAll("\\", "/"), sha256: actual }
}

export function eligibleStage4EvidencePath(registry, name) {
  const role = registry.roles?.[name]
  if (registry.status !== "stage4_execution_evidence_eligibility_registered" || role?.disposition !== "active_reusable_success_evidence") {
    throw new Error(`canonical role is not eligible: ${name}`)
  }
  return role.canonicalPath
}
