import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { load } from "./helpers/training-process-fixture.mjs"
import { after, before, test } from "node:test"

let root, runtime, catalog, previousRoot
const hash = bytes => createHash("sha256").update(bytes).digest("hex")
const lookup = name => catalog.openStorageCatalog().prepare(
  "SELECT * FROM artifacts WHERE logical_path=?"
).get(".runtime/" + name)

before(async () => {
  root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "catalog-identity-test-"))
  previousRoot = process.env.AI_PET_WORLD_DATA_ROOT
  // Exercise SQLite path handling across the Windows legacy path limit.
  const catalogRoot = path.join(root, "catalog-path-".repeat(10), "catalog-path-".repeat(10))
  process.env.AI_PET_WORLD_DATA_ROOT = catalogRoot
  const storage = await import("../lib/ai-pet-world-storage.mjs")
  assert.equal(storage.dataRoot, catalogRoot)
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

test("the console reads events from the same deeply nested catalog as the writer", () => {
  const catalogPath = path.join(process.env.AI_PET_WORLD_DATA_ROOT, "catalog", "ai-pet-world-catalog.sqlite")
  const consoleCatalog = load("src/server/ai-pet-world-storage-catalog.ts", id => {
    if (id === "node:path") return path
    if (id === "node:fs/promises") return fs.promises
    if (id === "node:module") return { createRequire: () => name => {
      assert.equal(name, "node:sqlite")
      return { DatabaseSync }
    } }
    if (id === "@/server/ai-pet-world-storage") return { aiPetWorldCatalogPath: catalogPath }
    throw new Error("Unexpected catalog dependency " + id)
  })
  const event = { id: "deep-catalog-event", timestamp: new Date(0).toISOString(), status: "success", action: "catalog-test" }
  catalog.indexProgramEvent(event)
  catalog.closeStorageCatalog()
  assert.deepEqual(consoleCatalog.readIndexedTrainingProcessLedger().events, [event])
})

test("a report replaced before indexing cannot be registered as the previous writer's output", async t => {
  const { writeIndexedJson } = await import("../lib/ai-painter-program-event-store.mjs")
  const name = "published-report.json", file = path.join(runtime, name)
  writeIndexedJson("first", file, { revision: 1 })
  const first = lookup(name)
  assert.equal(first.run_id, "first")
  assert.equal(first.sha256, hash(fs.readFileSync(file)))

  const rename = fs.renameSync
  const replacement = t.mock.method(fs, "renameSync", (from, to) => {
    rename(from, to)
    if (to === file) fs.writeFileSync(to, "different writer")
  })
  try {
    assert.throws(() => writeIndexedJson("second", file, { revision: 2 }), /differs from published contents/)
  } finally {
    replacement.mock.restore()
  }
  assert.equal(fs.readFileSync(file, "utf8"), "different writer")
  assert.deepEqual(lookup(name), first)
  writeIndexedJson("third", file, { revision: 3 })
  assert.equal(lookup(name).run_id, "third")
  assert.equal(lookup(name).sha256, hash(fs.readFileSync(file)))
})

test("a delayed index cannot overwrite a newer process's report entry", async t => {
  const { writeIndexedJson } = await import("../lib/ai-painter-program-event-store.mjs")
  const name = "interleaved-report.json", file = path.join(runtime, name)
  const open = fs.openSync, close = fs.closeSync
  const program = new URL("../lib/ai-painter-program-event-store.mjs", import.meta.url).href
  const catalogModule = new URL("../lib/ai-pet-world-storage-catalog.mjs", import.meta.url).href
  const child = `
    import { writeIndexedJson } from ${JSON.stringify(program)}
    import { closeStorageCatalog } from ${JSON.stringify(catalogModule)}
    writeIndexedJson("newer", process.argv[1], { revision: "newer" })
    closeStorageCatalog()
  `
  let observedFd
  const opens = t.mock.method(fs, "openSync", (name, flags, ...args) => {
    const fd = open(name, flags, ...args)
    if (flags === "r" && name === file) observedFd = fd
    return fd
  })
  const replace = t.mock.method(fs, "closeSync", fd => {
    close(fd)
    if (fd !== observedFd) return
    observedFd = undefined
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", child, file], {
      encoding: "utf8", windowsHide: true, timeout: 15000,
    })
    assert.equal(result.status, 0, result.stderr || String(result.error))
  })
  let delayedError
  try {
    writeIndexedJson("older", file, { revision: "older" })
  } catch (error) {
    delayedError = error
  } finally {
    replace.mock.restore()
    opens.mock.restore()
  }
  assert.equal(JSON.parse(fs.readFileSync(file)).revision, "newer")
  const row = lookup(name)
  assert.equal(row.run_id, "newer")
  assert.equal(row.sha256, hash(fs.readFileSync(file)))
  assert.match(delayedError?.message ?? "", /changed while indexing/)
})
