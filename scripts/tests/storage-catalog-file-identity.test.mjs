import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, before, test } from "node:test"

let root, runtime, catalog, previousRoot
const hash = bytes => createHash("sha256").update(bytes).digest("hex")
const lookup = name => catalog.openStorageCatalog().prepare(
  "SELECT * FROM artifacts WHERE logical_path=?"
).get(".runtime/" + name)

before(async () => {
  root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "catalog-identity-test-"))
  previousRoot = process.env.AI_PET_WORLD_DATA_ROOT
  process.env.AI_PET_WORLD_DATA_ROOT = root
  const storage = await import("../lib/ai-pet-world-storage.mjs")
  assert.equal(storage.dataRoot, root)
  runtime = storage.physicalRuntimeRoot
  catalog = await import("../lib/ai-pet-world-storage-catalog.mjs")
  storage.ensureStorageRoots()
})

after(() => {
  try {
    catalog?.closeStorageCatalog()
  } finally {
    if (previousRoot === undefined) delete process.env.AI_PET_WORLD_DATA_ROOT
    else process.env.AI_PET_WORLD_DATA_ROOT = previousRoot
    if (root) {
      assert.equal(path.dirname(root), fs.realpathSync(os.tmpdir()))
      assert(path.basename(root).startsWith("catalog-identity-test-"))
      fs.rmSync(root, { recursive: true })
    }
  }
})

for (const size of [0, 17, 1024 * 1024 + 9]) {
  test(`catalog binds metadata and SHA-256 for a stable ${size}-byte file`, () => {
    const name = `sample-${size}.bin`, file = path.join(runtime, name)
    const bytes = Buffer.alloc(size, 91)
    fs.writeFileSync(file, bytes)
    catalog.indexArtifactFile(file, "run-a", "project")
    const row = lookup(name)
    assert.equal(row.run_id, "run-a")
    assert.equal(row.storage_layer, "project")
    assert.equal(row.physical_uri, fs.realpathSync(file))
    assert.equal(row.modified_at_utc, fs.statSync(file).mtime.toISOString())
    assert.equal(row.byte_size, size)
    assert.equal(row.sha256, hash(bytes))
  })
}

test("file changed during hashing leaves the previous catalog entry available", t => {
  const name = "changed.bin", file = path.join(runtime, name)
  fs.writeFileSync(file, "first")
  catalog.indexArtifactFile(file, "before")
  const previous = lookup(name)
  assert.equal(previous.storage_layer, "hot")
  const read = fs.readSync
  const change = t.mock.method(fs, "readSync", (...args) => {
    const count = read(...args)
    fs.appendFileSync(file, " more")
    return count
  })
  try {
    assert.throws(() => catalog.indexArtifactFile(file, "after"), /changed while indexing/)
  } finally {
    change.mock.restore()
  }
  assert.deepEqual(lookup(name), previous)
  catalog.indexArtifactFile(file, "after")
  assert.equal(lookup(name).sha256, hash("first more"))
})

test("a read error and a close error are both retained and no row is committed", t => {
  const name = "errors.bin", file = path.join(runtime, name)
  fs.writeFileSync(file, "evidence")
  const primary = new Error("read failure"), secondary = new Error("close failure")
  const close = fs.closeSync
  const readFailure = t.mock.method(fs, "readSync", () => { throw primary })
  const closeFailure = t.mock.method(fs, "closeSync", fd => { close(fd); throw secondary })
  try {
    assert.throws(() => catalog.indexArtifactFile(file, "failed"), error => {
      assert(error instanceof AggregateError)
      assert.equal(error.cause, primary)
      assert.deepEqual(error.errors, [primary, secondary])
      return true
    })
  } finally {
    readFailure.mock.restore()
    closeFailure.mock.restore()
  }
  assert.equal(lookup(name), undefined)
})
