import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { inside } from "../../run-ai-painter-mvp256-dry-v24-training.mjs"

// The V26/V27 reports bind source bytes from these existing archived workspaces.
const archives = [
  ".runtime/ai-painter/native-startup-recovery-t-q4-55/cpu/training/final-source/isolated-project",
  ".runtime/ai-painter/controller-repair-reviews/backup-docs-diagrams-005-20261022/build-workspace",
]

export function historicalProofFixture(t, projectRoot, records, substitutions = []) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "painter-proof-"))
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir())
    fs.rmSync(root, { recursive: true })
  })
  stageHistoricalProofInputs(projectRoot, root, records, substitutions)
  return root
}

export function stageHistoricalProofInputs(projectRoot, root, records, substitutions = []) {
  const copies = new Map()
  function publish(destination, logical, sha256, bytes) {
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.writeFileSync(destination, bytes, { flag: "wx" })
    copies.set(logical, sha256)
  }
  function copy(binding) {
    let { path: logical, sha256 } = binding
    const substitute = substitutions.find(([original, snapshot]) => original === logical && snapshot.sha256 === sha256)
    if (substitute) {
      logical = substitute[1].path
    }
    if (copies.has(logical)) {
      assert.equal(copies.get(logical), sha256, logical)
      return
    }
    const destination = inside(root, logical)
    if (fs.existsSync(destination)) {
      assert.equal(createHash("sha256").update(fs.readFileSync(destination)).digest("hex"), sha256, logical)
      copies.set(logical, sha256)
      return
    }
    for (const directory of [projectRoot, ...archives.map(p => inside(projectRoot, p))]) {
      const file = inside(directory, logical)
      let bytes
      try { bytes = fs.readFileSync(file) }
      catch (error) {
        if (error.code === "ENOENT") continue
        throw error
      }
      if (createHash("sha256").update(bytes).digest("hex") !== sha256) continue
      publish(destination, logical, sha256, bytes)
      return
    }
    if (/^(?:scripts|src|ml|docs|data)\//u.test(logical)) {
      // V25–V27 share this local historical tree. Each record still specifies its own SHA.
      const blob = spawnSync("git", ["show", `6131acbb46574f67cfc688ecfd9b5c5fcf106ba7:${logical}`], {
        cwd: projectRoot, windowsHide: true, timeout: 10000, maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0" },
      })
      if (blob.status === 0 && createHash("sha256").update(blob.stdout).digest("hex") === sha256) {
        publish(destination, logical, sha256, blob.stdout)
        return
      }
    }
    assert.fail(`missing historical bytes for ${logical} (${sha256})`)
  }
  function visit(value) {
    if (!value || typeof value !== "object") return
    if (typeof value.path === "string" && typeof value.sha256 === "string") copy(value)
    for (const child of Object.values(value)) visit(child)
  }
  visit(records)
}
