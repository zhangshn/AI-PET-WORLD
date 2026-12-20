import assert from "node:assert/strict"
import fs from "node:fs"
import * as fsp from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import test from "node:test"
import ts from "typescript"

// CPU-only: actual store and schema, closed import table, private cwd and I/O.
// No real account, service, GPU or production runtime access.
// Each fixture retains its bytes for controller inspection, including failures.
const require = createRequire(import.meta.url)
const sources = new Map()
for (const relative of [
  "game-map-frame/game-map-runtime-frame-store",
  "game-map-frame/game-map-runtime-frame-schema",
  "game-map-frame/game-map-composite-schema",
  "runtime/runtime-path-security",
  "runtime/natural-world-client-access",
  "runtime-core/source-fact-identity",
]) {
  const file = fileURLToPath(new URL(`../../src/world/${relative}.ts`, import.meta.url))
  const result = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  assert.deepEqual(result.diagnostics.filter((d) => d.category === ts.DiagnosticCategory.Error), [])
  sources.set(relative, result.outputText)
}

const timestamp = "2026-10-13T00:00:00.000Z"
function json(value) { return `${JSON.stringify(value, null, 2)}\n` }
function frame(worldId = "world-a", tick = 7, ready = true) {
  const sourceFactIds = [`fact-${worldId}`]
  const bounds = { x: 0, y: 0, width: 1, height: 1 }
  const image = { imageUrl: "/private-fixture.png", imageSha256: "a".repeat(64), imageWidth: 1024, imageHeight: 768, imageFormat: "png" }
  return {
    schemaVersion: "game-map-runtime-frame-v1", runtimeFrameId: `frame-${worldId}-${tick}`,
    gameMapFrameId: "map-fixture", structureId: "structure-fixture", worldId, ownerId: "owner-fixture", tick, sourceFactIds,
    layers: { terrain: [], objects: [], walkable: [], collision: [], interactions: [] },
    runtimeState: { phase: "natural_home_static_mvp", stateRefs: [] },
    composition: {
      schemaVersion: "game-map-composite-manifest-v1", manifestId: "manifest-fixture",
      gameMapFrameId: "map-fixture", structureId: "structure-fixture", worldId, ownerId: "owner-fixture", tick, sourceFactIds,
      tileChunks: [{ chunkId: "chunk-fixture", layer: "terrain", kind: "terrain_region", sourceId: "terrain-fixture", sourceFactIds, bounds, zIndex: 0, canRepeat: false, requiresAiPainterMaterial: true }],
      visualUnitSlots: [{ slotId: "slot-fixture", unitKind: "grass_texture", sourceId: "terrain-fixture", sourceFactIds, bounds,
        maskGeometry: { kind: "rect", rect: bounds }, zIndex: 0,
        painterContract: { inputKind: "condition_mask_region", mustPreserveFacts: [], forbiddenPayloads: ["new_world_fact", "program_final_render"] } }],
      visualMaterialBindings: ready ? [{ bindingId: "binding-fixture", slotId: "slot-fixture", source: "ai_painter_region_texture", approvedAssetId: "approved-fixture", ...image, sourceFactIds, tags: [] }] : [],
      compositeOutput: ready ? { source: "runtime_compositor_from_ai_visual_units", ...image, sourceFactIds, tags: ["runtime_compositor_from_ai_visual_units"] } : null,
      compositionStatus: { mode: "chunked_runtime_map", canEnterWorld: ready, blockedReasons: ready ? [] : ["composite_output_missing"] },
      tags: ["p7_7_composite_map_manifest", "not_program_final_render", ...(ready ? ["composite_game_map_runtime_frame"] : [])],
    },
    visual: { source: "structured_fallback_skin", approvedFrameId: null, candidateId: null, imageUrl: null,
      imageSha256: null, imageWidth: 1024, imageHeight: 768, imageFormat: null },
    worldPageContract: { page: "/world", mode: "game_runtime", canShowInWorld: ready,
      forbiddenPayloads: ["training_image", "candidate_image", "partial_crop_image", "single_model_output_only"] },
    tags: ready ? ["composite_game_map_runtime_frame"] : [],
  }
}

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "game-map-runtime-frame-consistency-"))
  assert.ok(!fs.lstatSync(root).isSymbolicLink())
  const outputRoot = path.join(root, "private-store")
  const io = []
  let hook = async () => undefined
  let bytes = 0
  const limit = 8 * 1024 * 1024
  function account(value) {
    bytes += Buffer.byteLength(typeof value === "string" ? value : json(value))
    assert.ok(bytes <= limit, "private fixture I/O exceeds 8MiB")
  }
  function inside(target) {
    assert.equal(typeof target, "string")
    const relative = path.relative(root, path.resolve(target))
    assert.ok(relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative)), `fixture escape: ${target}`)
    let current = root
    for (const segment of relative.split(path.sep).filter(Boolean)) {
      current = path.join(current, segment)
      if (fs.existsSync(current)) assert.ok(!fs.lstatSync(current).isSymbolicLink(), `fixture link: ${current}`)
    }
  }
  const guarded = {}
  for (const operation of ["mkdir", "open", "readFile", "rename", "rm", "lstat"]) {
    guarded[operation] = async (...args) => {
      inside(args[0])
      if (operation === "rename") inside(args[1])
      if (operation === "rm") {
        assert.ok(args[0].endsWith(".lock"), "store may remove only its own lease")
        assert.equal(args[1], undefined, "no force/recursive removal")
      }
      if (operation === "open") assert.equal(args[1], "wx", "all file creation must be exclusive")
      const event = { operation, path: args[0], target: operation === "rename" ? args[1] : null }
      io.push(event)
      assert.ok(io.length <= 512, "private fixture I/O call limit")
      await hook(event)
      const value = await fsp[operation](...args)
      if (operation === "readFile") account(value)
      if (operation !== "open") return value
      // Restrict every method exposed by the file handle as well as paths.
      return {
        writeFile: async (content, encoding) => {
          account(content)
          await hook({ operation: "handle.writeFile", path: args[0], content })
          return value.writeFile(content, encoding)
        },
        sync: async () => { await hook({ operation: "handle.sync", path: args[0] }); return value.sync() },
        stat: (options) => value.stat(options), close: () => value.close(),
      }
    }
  }
  function loadStore() {
    const cache = new Map()
    function load(name) {
      if (cache.has(name)) return cache.get(name)
      assert.ok(sources.has(name), `unexpected fixture dependency: ${name}`)
      const exports = {}
      cache.set(name, exports)
      const imports = (id) => {
        if (id === "../../../scripts/lib/runtime-working-directory.mjs") return {
          runtimeWorkingDirectory: () => root, resolveRuntimePath: path.resolve,
        }
        if (id === "node:fs/promises") return guarded
        if (["node:crypto", "node:path", "node:os"].includes(id)) return require(id)
        if (id === "../runtime/runtime-path-security") {
          return { assertRuntimePathSegment: load("runtime/runtime-path-security").assertRuntimePathSegment }
        }
        if (id === "../runtime/natural-world-client-access") return load("runtime/natural-world-client-access")
        if (id === "../runtime-core/source-fact-identity") return load("runtime-core/source-fact-identity")
        if (id.startsWith("./")) return load(`game-map-frame/${id.slice(2)}`)
        throw new Error(`unexpected fixture import: ${id}`)
      }
      new Function("require", "exports", "process", sources.get(name))(imports, exports, { cwd: () => root, pid: process.pid })
      return exports
    }
    return load("game-map-frame/game-map-runtime-frame-store")
  }
  const store = loadStore()
  const latest = (world = "world-a") => path.join(outputRoot, "worlds", world, "latest-runtime-frame.json")
  const journal = (world = "world-a") => `${latest(world)}.transaction.json`
  const lock = (world = "world-a") => `${latest(world)}.lock`
  const rootLatest = path.join(outputRoot, "latest-runtime-frame.json")
  function seed(target, value) {
    inside(target)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    const content = typeof value === "string" ? value : json(value)
    account(content)
    fs.writeFileSync(target, content, { flag: "wx" })
  }
  function raw(target) { inside(target); const value = fs.readFileSync(target, "utf8"); account(value); return value }
  function overwrite(target, value) {
    inside(target)
    assert.ok(fs.existsSync(target), "mutation fixture must already exist")
    const content = typeof value === "string" ? value : json(value)
    account(content)
    fs.writeFileSync(target, content, "utf8")
  }
  t.after(() => t.diagnostic(`retained private fixture: ${root}; accounted I/O: ${bytes}/${limit} bytes`))
  return {
    root, outputRoot, io, latest, journal, lock, rootLatest, seed, raw, overwrite, loadStore,
    hook: (next) => { hook = next },
    write: (value = frame(), api = store) => api.writeGameMapRuntimeFrameRecord({ runtimeFrame: value, createdAt: timestamp, outputRoot }),
    read: (worldId = "world-a", extra = {}, api = store) => api.readLatestGameMapRuntimeFrameRecord({ worldId, outputRoot, ...extra }),
  }
}

function legacyJournal(worldId = "world-a", state = "prepared") {
  return { schemaVersion: "game-map-runtime-frame-transaction-v1", worldId, tick: 7, state }
}

test("duplicate stored fact IDs cannot conceal a missing current-world fact", async (t) => {
  const f = fixture(t)
  const candidate = frame()
  candidate.sourceFactIds.push(candidate.sourceFactIds[0])
  const written = await f.write(candidate)
  assert.equal(written.status, "written")
  const original = f.raw(written.recordPath)
  const read = await f.read("world-a", { currentSourceFactIds: ["fact-world-a", "fact-world-b"] })
  assert.equal(read.status, "invalid")
  assert(read.warnings.includes("source_fact_ids_mismatch"))
  assert.equal(f.raw(written.recordPath), original)
})
test("legacy composites cannot publish to the reserved natural world", async (t) => {
  const f = fixture(t)
  for (const worldId of ["mvp-natural-world-001", "MVP-NATURAL-WORLD-001"]) {
    const candidate = frame(worldId, 30)
    candidate.tags.push("painter_release_passed", "visual_judge_passed")
    const result = await f.write(candidate)
    assert.equal(result.status, "blocked_invalid_runtime_frame")
    assert.equal(result.record, null)
    assert.deepEqual(result.warnings, ["legacy_runtime_frame_missing_natural_world_authority"])
  }
  assert.equal(f.io.length, 0)
  assert.equal(fs.existsSync(f.outputRoot), false)
})
test("legacy natural world records stay preserved but cannot be returned as eligible frames", async (t) => {
  const f = fixture(t)
  const worldId = "mvp-natural-world-001"
  const prior = (await f.write(frame())).record
  const runtimeFrame = frame(worldId, 30)
  const raw = json({ ...prior, runtimeFrame, worldId, tick: 30, sourceFactIds: runtimeFrame.sourceFactIds })
  f.seed(f.latest(worldId), raw)
  for (const extra of [{}, { filePath: f.latest(worldId), worldId: undefined }]) {
    const result = await f.read(worldId, extra)
    assert.equal(result.status, "invalid")
    assert.equal(result.record, null)
    assert.deepEqual(result.warnings, ["legacy_runtime_frame_missing_natural_world_authority"])
  }
  assert.equal(f.raw(f.latest(worldId)), raw)
})
function rejected(result, code) {
  assert.equal(result.status, "failed")
  assert.ok(result.warnings.some((warning) => warning.includes(code)), json(result))
}
function gate() {
  let release
  let entered
  return { wait: new Promise((done) => { release = done }), entered: new Promise((done) => { entered = done }), release: () => release(), enter: () => entered() }
}

test("world latest commits with immutable records and retained prepared/committed evidence", async (t) => {
  const f = fixture(t)
  const a = await f.write()
  assert.equal(a.status, "written")
  assert.equal((await f.read()).status, "found")
  const original = f.raw(a.recordPath)
  const b = await f.write(frame("world-a", 8))
  assert.equal(b.status, "written")
  assert.equal(f.raw(a.recordPath), original)
  assert.equal((await f.read()).record.tick, 8)
  const transactionDir = path.join(path.dirname(f.latest()), "transactions")
  assert.equal(fs.readdirSync(transactionDir).length, 4)
  assert.equal(JSON.parse(f.raw(f.journal())).state, "committed")
  assert.equal(fs.existsSync(f.lock()), false)
  assert.ok(f.io.filter((event) => event.operation === "open").every((event) => event.path.startsWith(f.root)))
})

test("stale tick refuses without changing old bytes; same tick/same timestamp republishes separately", async (t) => {
  const f = fixture(t)
  const first = await f.write(frame("world-a", 9))
  assert.equal(first.status, "written")
  const original = f.raw(first.recordPath)
  const latest = f.raw(f.latest())
  const journal = f.raw(f.journal())
  rejected(await f.write(frame("world-a", 8)), "stale_tick")
  assert.equal(f.raw(f.latest()), latest)
  assert.equal(f.raw(f.journal()), journal)
  assert.equal(fs.existsSync(f.lock()), false)
  const republished = await f.write(frame("world-a", 9))
  assert.equal(republished.status, "written")
  assert.notEqual(republished.recordPath, first.recordPath)
  assert.notEqual(republished.record.recordId, first.record.recordId)
  assert.equal(f.raw(first.recordPath), original)
  assert.equal((await f.read()).record.recordId, republished.record.recordId)
})

test("two isolated store instances contend on world A while world B commits", { timeout: 10000 }, async (t) => {
  const f = fixture(t)
  const paused = gate()
  f.hook(async (event) => {
    if (event.operation === "rename" && event.target === f.latest()) {
      paused.enter()
      await paused.wait
    }
  })
  const writer = f.write(frame("world-a", 10))
  try {
    await Promise.race([
      paused.entered,
      writer.then((result) => { throw new Error(`writer finished before barrier: ${json(result)}`) }),
    ])
    const intent = f.raw(f.journal())
    rejected(await f.write(frame("world-a", 11), f.loadStore()), "EEXIST")
    assert.equal(f.raw(f.journal()), intent)
    assert.equal((await f.read()).status, "invalid")
    assert.equal((await f.write(frame("world-b", 3), f.loadStore())).status, "written")
    assert.equal((await f.read("world-b")).record.tick, 3)
  } finally {
    paused.release()
  }
  assert.equal((await writer).status, "written")
  rejected(await f.write(frame("world-a", 9), f.loadStore()), "stale_tick")
  assert.equal((await f.read()).record.tick, 10)
})

for (const stage of ["prepared-evidence-write", "intent", "record", "record-sync", "latest", "commit-evidence", "commit", "release"]) {
  test(`failure at ${stage} keeps evidence and own lock; no replay; other world remains available`, async (t) => {
    const f = fixture(t)
    const previous = await f.write(frame("world-a", 6))
    assert.equal(previous.status, "written")
    const previousBytes = f.raw(previous.recordPath)
    let fired = false
    f.hook(async (event) => {
      const committed = event.operation === "rename" && event.target === f.journal()
        && JSON.parse(f.raw(event.path)).state === "committed"
      const recordFile = event.path.includes(`${path.sep}records${path.sep}world-a${path.sep}7${path.sep}`)
      const match = stage === "prepared-evidence-write" && event.operation === "handle.writeFile" && event.path.endsWith(".prepared.json")
        || stage === "intent" && event.operation === "rename" && event.target === f.journal() && !committed
        || stage === "record" && event.operation === "open" && recordFile
        || stage === "record-sync" && event.operation === "handle.sync" && recordFile
        || stage === "latest" && event.operation === "rename" && event.target === f.latest()
        || stage === "commit-evidence" && event.operation === "open" && event.path.endsWith(".committed.json")
        || stage === "commit" && committed
        || stage === "release" && event.operation === "rm" && event.path === f.lock()
      if (!fired && match) {
        fired = true
        if (stage === "prepared-evidence-write") f.overwrite(event.path, event.content.slice(0, 32))
        throw Object.assign(new Error(`private fault: ${stage}`), { code: "EACCES" })
      }
    })
    const failed = await f.write()
    rejected(failed, "EACCES")
    assert.equal(fired, true)
    assert.equal(f.raw(previous.recordPath), previousBytes)
    assert.equal(fs.existsSync(f.lock()), true)
    const journalBytes = f.raw(f.journal())
    const files = fs.readdirSync(path.join(path.dirname(f.latest()), "transactions"))
    assert.ok(files.filter((file) => file.endsWith(".prepared.json")).length >= 2)
    rejected(await f.write(frame("world-a", 8)), "EEXIST")
    assert.equal(f.raw(f.journal()), journalBytes)
    if (!["prepared-evidence-write", "intent", "release"].includes(stage)) {
      assert.equal((await f.read()).status, "invalid")
      assert.equal(JSON.parse(journalBytes).state, "prepared")
    }
    assert.equal((await f.write(frame("world-b", 2))).status, "written")
    assert.equal((await f.read("world-b")).status, "found")
    assert.ok(!f.io.some((event) => event.operation === "rm" && event.path.endsWith(".transaction.json")))
  })
}

test("root diagnostic rename failure is a warning after a complete world commit", async (t) => {
  const f = fixture(t)
  f.hook(async (event) => {
    if (event.operation === "rename" && event.target === f.rootLatest) throw Object.assign(new Error("private diagnostic fault"), { code: "EACCES" })
  })
  const result = await f.write()
  assert.equal(result.status, "written")
  assert.ok(result.warnings.some((warning) => warning.includes("diagnostic_write_failed:EACCES")))
  assert.equal((await f.read()).status, "found")
  assert.equal(fs.existsSync(f.lock()), false)
})

test("reopened store continues after committed publication and diagnostic failure, retaining original evidence", async (t) => {
  const f = fixture(t)
  f.hook(async (event) => {
    if (event.operation === "rename" && event.target === f.rootLatest) {
      throw Object.assign(new Error("private diagnostic interruption"), { code: "EACCES" })
    }
  })
  const committed = await f.write()
  assert.equal(committed.status, "written")
  assert.ok(committed.warnings.some((warning) => warning.includes("diagnostic_write_failed:EACCES")))
  assert.equal(fs.existsSync(f.lock()), false)
  f.seed(path.join(f.root, "diagnostic-failure-result.json"), committed)
  const originalRecord = f.raw(committed.recordPath)
  const originalJournal = f.raw(f.journal())
  const journal = JSON.parse(originalJournal)
  const transactionDir = path.join(path.dirname(f.latest()), "transactions")
  const preparedPath = path.join(transactionDir, `${journal.transactionId}.prepared.json`)
  const committedPath = path.join(transactionDir, `${journal.transactionId}.committed.json`)
  const preparedEvidence = f.raw(preparedPath)
  const committedEvidence = f.raw(committedPath)
  assert.equal(committedEvidence, originalJournal)
  assert.equal(f.raw(f.latest()), originalRecord)
  assert.equal(journal.worldId, "world-a")
  assert.equal(journal.tick, 7)

  f.hook(async () => undefined)
  const reopened = f.loadStore()
  assert.equal((await f.read("world-a", { currentTick: 7 }, reopened)).status, "found")
  assert.equal((await f.read("world-a", { currentTick: 8 }, reopened)).status, "invalid")
  rejected(await f.write(frame("world-a", 6), reopened), "stale_tick")
  assert.equal(f.raw(f.journal()), originalJournal)
  const next = await f.write(frame("world-a", 8), reopened)
  assert.equal(next.status, "written")
  assert.equal(fs.existsSync(f.lock()), false)
  assert.equal(f.raw(f.latest()), f.raw(next.recordPath))
  assert.equal(JSON.parse(f.raw(f.journal())).recordId, next.record.recordId)
  assert.equal((await f.read("world-a", { currentTick: 8 }, reopened)).record.recordId, next.record.recordId)
  assert.equal((await f.read("world-b", { filePath: f.latest() }, reopened)).status, "invalid")
  assert.equal(f.raw(committed.recordPath), originalRecord)
  assert.equal(f.raw(preparedPath), preparedEvidence)
  assert.equal(f.raw(committedPath), committedEvidence)
})

test("reopened store reads committed frame after lease-release failure but cannot reclaim the retained lock", async (t) => {
  const f = fixture(t)
  f.hook(async (event) => {
    if (event.operation === "rm" && event.path === f.lock()) {
      throw Object.assign(new Error("private lease-release interruption"), { code: "EACCES" })
    }
  })
  const failed = await f.write()
  rejected(failed, "EACCES")
  f.seed(path.join(f.root, "lease-release-failure-result.json"), failed)
  const journalBytes = f.raw(f.journal())
  assert.equal(JSON.parse(journalBytes).state, "committed")
  const lockBytes = f.raw(f.lock())
  const originalRecord = f.raw(failed.recordPath)
  f.hook(async () => undefined)
  const reopened = f.loadStore()
  assert.equal((await f.read("world-a", { currentTick: 7 }, reopened)).status, "found")
  assert.equal((await f.read("world-a", { currentTick: 8 }, reopened)).status, "invalid")
  rejected(await f.write(frame("world-a", 8), reopened), "EEXIST")
  assert.equal(f.raw(f.lock()), lockBytes)
  assert.equal(f.raw(f.journal()), journalBytes)
  assert.equal(f.raw(failed.recordPath), originalRecord)
  assert.equal(f.raw(f.latest()), originalRecord)
  // A valid committed journal is not authority to release a lease from a
  // different invocation. No production recovery operation is defined here.
  assert.equal((await f.write(frame("world-b", 2), reopened)).status, "written")
  assert.equal((await f.read("world-b", { currentTick: 2 }, reopened)).status, "found")
})

test("legacy root prepared affects its world only, even beside a committed scoped journal", async (t) => {
  const f = fixture(t)
  assert.equal((await f.write()).status, "written")
  const rootJournal = `${f.rootLatest}.transaction.json`
  f.seed(rootJournal, legacyJournal())
  const original = f.raw(rootJournal)
  assert.equal((await f.read()).status, "invalid")
  rejected(await f.write(frame("world-a", 8)), "transaction_incomplete")
  assert.equal((await f.write(frame("world-b", 8))).status, "written")
  assert.equal((await f.read("world-b")).status, "found")
  assert.equal(f.raw(rootJournal), original)
})

for (const value of ["{", null, {}, { state: "prepared" }, legacyJournal("../unknown"), { ...legacyJournal(), state: "unknown" }]) {
  test(`unknown legacy root identity refuses without replacing evidence: ${json(value).trim()}`, async (t) => {
    const f = fixture(t)
    const rootJournal = `${f.rootLatest}.transaction.json`
    f.seed(rootJournal, typeof value === "string" ? value : json(value))
    const original = f.raw(rootJournal)
    assert.equal((await f.write()).status, "failed")
    assert.ok(["failed", "invalid"].includes((await f.read()).status))
    assert.equal(f.raw(rootJournal), original)
    assert.equal(fs.existsSync(f.latest()), false)
    assert.equal(fs.existsSync(f.journal()), false)
  })
}

test("old scoped prepared and unknown lock are never overwritten or removed", async (t) => {
  const f = fixture(t)
  f.seed(f.journal(), legacyJournal())
  const original = f.raw(f.journal())
  rejected(await f.write(), "transaction_incomplete")
  assert.equal(f.raw(f.journal()), original)
  f.seed(f.lock(), "unknown lock bytes\n")
  rejected(await f.write(), "EEXIST")
  assert.equal(f.raw(f.lock()), "unknown lock bytes\n")
  assert.equal(f.raw(f.journal()), original)
  assert.equal((await f.write(frame("world-b", 7))).status, "written")
})

test("replaced lock bytes stay intact instead of being cleared by its former writer", async (t) => {
  const f = fixture(t)
  let replaced = false
  f.hook(async (event) => {
    if (!replaced && event.operation === "lstat" && event.path === f.lock()) {
      replaced = true
      f.overwrite(f.lock(), "replacement lock bytes\n")
    }
  })
  rejected(await f.write(), "lock_identity_conflict")
  assert.equal(replaced, true)
  assert.equal(f.raw(f.lock()), "replacement lock bytes\n")
  assert.ok(!f.io.some((event) => event.operation === "rm"))
})

test("legacy world indexes remain readable; wrapper mismatch and corrupt latest refuse writes", async (t) => {
  const f = fixture(t)
  const saved = await f.write()
  assert.equal(saved.status, "written")
  const legacy = fixture(t)
  legacy.seed(legacy.latest(), saved.record)
  assert.equal((await legacy.read()).status, "found")
  assert.equal((await legacy.write(frame("world-a", 8))).status, "written")
  for (const corrupt of ["{", { ...saved.record, tick: 999 }, { ...saved.record, worldId: "world-b" }]) {
    const invalid = fixture(t)
    invalid.seed(invalid.latest(), corrupt)
    const original = invalid.raw(invalid.latest())
    assert.equal((await invalid.write(frame("world-a", 8))).status, "failed")
    assert.equal(invalid.raw(invalid.latest()), original)
    assert.equal(fs.existsSync(invalid.journal()), false)
  }
})

test("current journal digest conflicts refuse reads and writes without overwriting", async (t) => {
  const f = fixture(t)
  const saved = await f.write()
  assert.equal(saved.status, "written")
  const corrupted = { ...saved.record, createdAt: "2026-10-13T01:00:00.000Z" }
  f.overwrite(f.latest(), corrupted)
  const original = f.raw(f.latest())
  rejected(await f.write(frame("world-a", 8)), "committed_record_conflict")
  assert.equal((await f.read()).status, "failed")
  assert.equal(f.raw(f.latest()), original)
})

test("publication changing after record read returns a conflict, not stale success", async (t) => {
  const f = fixture(t)
  assert.equal((await f.write()).status, "written")
  let reads = 0
  f.hook(async (event) => {
    if (event.operation === "readFile" && event.path === f.journal() && ++reads === 2) {
      const current = JSON.parse(f.raw(f.journal()))
      f.overwrite(f.journal(), { ...current, committedAtUtc: "changed-after-read" })
    }
  })
  const read = await f.read()
  assert.equal(read.status, "invalid")
  assert.ok(read.warnings.includes("game_map_runtime_frame_transaction_changed_during_read"))
})

test("root diagnostic bytes never select another world; unrelated root journal changes do not stale its read", async (t) => {
  const f = fixture(t)
  assert.equal((await f.write(frame("world-b", 2))).status, "written")
  assert.equal((await f.write(frame("world-a", 11))).status, "written")
  assert.equal(JSON.parse(f.raw(f.rootLatest)).worldId, "world-a")
  const rootJournal = `${f.rootLatest}.transaction.json`
  f.seed(rootJournal, legacyJournal("world-a"))
  let reads = 0
  f.hook(async (event) => {
    if (event.operation === "readFile" && event.path === rootJournal && ++reads === 2) {
      f.overwrite(rootJournal, { ...legacyJournal("world-a"), tick: 12 })
    }
  })
  const result = await f.read("world-b")
  assert.equal(result.status, "found")
  assert.equal(result.record.worldId, "world-b")
  assert.equal(result.record.tick, 2)
})

test("immutable record collision refuses and retains the preexisting bytes", async (t) => {
  const f = fixture(t)
  let collision = null
  f.hook(async (event) => {
    if (event.operation === "open" && event.path.includes(`${path.sep}records${path.sep}`)) {
      collision = event.path
      f.seed(collision, "preexisting immutable bytes\n")
    }
  })
  rejected(await f.write(), "EEXIST")
  assert.ok(collision)
  assert.equal(f.raw(collision), "preexisting immutable bytes\n")
  assert.equal(JSON.parse(f.raw(f.journal())).state, "prepared")
  assert.equal(fs.existsSync(f.lock()), true)
  assert.equal(fs.existsSync(f.latest()), false)
})

test("input changes while waiting for I/O cannot change this call's identity or record", async (t) => {
  const f = fixture(t)
  const input = frame()
  let changed = false
  f.hook(async (event) => {
    if (!changed && event.operation === "mkdir") {
      changed = true
      input.worldId = "world-b"
      input.tick = 999
      input.sourceFactIds.push("mutated-fact")
    }
  })
  const result = await f.write(input)
  assert.equal(result.status, "written")
  assert.equal(result.record.runtimeFrame.worldId, "world-a")
  assert.equal(result.record.runtimeFrame.tick, 7)
  assert.deepEqual(result.record.sourceFactIds, ["fact-world-a"])
  assert.equal((await f.read()).status, "found")
})

test("explicit file's prepared journal is respected with and without requested world identity", async (t) => {
  const f = fixture(t)
  const saved = await f.write()
  assert.equal(saved.status, "written")
  f.seed(`${saved.recordPath}.transaction.json`, legacyJournal())
  assert.equal((await f.read("world-a", { filePath: saved.recordPath })).status, "invalid")
  assert.equal((await f.read(undefined, { worldId: undefined, filePath: saved.recordPath })).status, "invalid")
})

test("scoped journal world mismatch and missing commit identity fail closed", async (t) => {
  for (const worldId of ["world-b", "world-a"]) {
    const f = fixture(t)
    f.seed(f.journal(), legacyJournal(worldId, "committed"))
    const original = f.raw(f.journal())
    assert.equal((await f.write()).status, "failed")
    assert.equal(f.raw(f.journal()), original)
    assert.equal(fs.existsSync(f.latest()), false)
  }
})

test("immutable record corruption is rejected even while latest and journal still match", async (t) => {
  const f = fixture(t)
  const saved = await f.write()
  assert.equal(saved.status, "written")
  f.overwrite(saved.recordPath, "corrupt original bytes\n")
  const original = f.raw(f.latest())
  rejected(await f.write(frame("world-a", 8)), "committed_record_conflict")
  assert.equal((await f.read()).status, "failed")
  assert.equal(f.raw(f.latest()), original)
  assert.equal(f.raw(saved.recordPath), "corrupt original bytes\n")
})

test("world A journal read denial does not turn empty or touch world B", async (t) => {
  const f = fixture(t)
  f.hook(async (event) => {
    if (event.operation === "readFile" && event.path === f.journal()) {
      throw Object.assign(new Error("private read denial"), { code: "EACCES" })
    }
  })
  assert.equal((await f.read()).status, "failed")
  rejected(await f.write(), "EACCES")
  assert.equal((await f.write(frame("world-b", 7))).status, "written")
  assert.equal((await f.read("world-b")).status, "found")
})

test("a natural frame transaction starting during a missing image lookup is not an empty slot", async (t) => {
  for (const state of ["prepared", "committed"]) {
    const f = fixture(t)
    const world = "mvp-natural-world-001"
    let started = false
    f.hook(async (event) => {
      if (!started && event.operation === "readFile" && event.path === f.latest(world)) {
        started = true
        f.seed(f.journal(world), legacyJournal(world, state))
      }
    })
    const result = await f.read(world)
    assert.ok(started)
    assert.equal(result.status, "invalid")
    assert.deepEqual(result.warnings, [state === "prepared" ?
      "game_map_runtime_frame_transaction_incomplete" : "game_map_runtime_frame_transaction_changed_during_read"])
    assert.equal((await f.read("world-b")).status, "empty")
  }
})

test("a committed journal without a current record is invalid rather than a fresh empty slot", async (t) => {
  const f = fixture(t)
  f.seed(f.journal(), legacyJournal("world-a", "committed"))
  const result = await f.read()
  assert.equal(result.status, "invalid")
  assert.ok(result.warnings.includes("game_map_runtime_frame_committed_record_missing"))
  rejected(await f.write(), "previous_record_missing")
  assert.equal(fs.existsSync(f.latest()), false)
})

test("input/output API, explicit file reads, identity checks and existing display gates remain", async (t) => {
  const f = fixture(t)
  const saved = await f.write()
  assert.equal(saved.status, "written")
  assert.deepEqual(Object.keys(saved).sort(), ["latestPath", "record", "recordPath", "status", "tags", "warnings"])
  assert.equal((await f.read("world-a", { ownerId: "other-owner" })).status, "invalid")
  assert.equal((await f.read("world-a", { currentTick: 8 })).status, "invalid")
  assert.equal((await f.read("world-a", { currentSourceFactIds: ["other-fact"] })).status, "invalid")
  assert.equal((await f.read("world-b")).status, "empty")
  assert.equal((await f.read("world-a", { filePath: saved.recordPath })).status, "found")
  assert.equal((await f.read(undefined, { worldId: undefined, filePath: saved.recordPath })).status, "found")
  const blocked = await f.write(frame("world-a", 8, false))
  assert.equal(blocked.status, "written")
  assert.equal((await f.read()).status, "invalid")
  assert.equal((await f.write(frame("world-a", 8))).status, "written")
  assert.equal((await f.read()).status, "found")
  const broken = frame()
  broken.schemaVersion = "invalid"
  assert.equal((await f.write(broken)).status, "blocked_invalid_runtime_frame")
})

test("world pointer cannot be displaced by a different owner at the same or a later tick", async (t) => {
  const f = fixture(t)
  const first = await f.write()
  assert.equal(first.status, "written")
  const original = f.raw(f.latest())
  const journal = f.raw(f.journal())
  for (const tick of [7, 8]) {
    const foreign = frame("world-a", tick)
    foreign.ownerId = foreign.composition.ownerId = "other-owner"
    const result = await f.write(foreign)
    assert.equal(result.status, "failed")
    rejected(result, "owner_mismatch")
    assert.equal(f.raw(f.latest()), original)
    assert.equal(f.raw(f.journal()), journal)
    assert.equal(fs.existsSync(f.lock()), false)
  }
  assert.equal((await f.read("world-a", {ownerId:first.record.ownerId}, f.loadStore())).record.recordId, first.record.recordId)
})

test("world pointer rejects a manifest for other facts or identity on both write and legacy read", async (t) => {
  const f = fixture(t)
  const first = await f.write()
  const original = f.raw(f.latest())
  for (const replacement of [
    {ownerId:"other-owner"}, {worldId:"mvp-natural-world-001"}, {tick:8},
    {structureId:"foreign-structure"}, {gameMapFrameId:"foreign-map"}, {sourceFactIds:["foreign-fact"]},
  ]) {
    const mixed = frame()
    Object.assign(mixed.composition, replacement)
    const result = await f.write(mixed)
    assert.equal(result.status, "blocked_invalid_runtime_frame")
    assert.equal(f.raw(f.latest()), original)
    const filePath = path.join(f.root, "legacy-" + Object.keys(replacement)[0] + ".json")
    f.seed(filePath, {...first.record, runtimeFrame:mixed})
    const read = await f.read("world-a", {filePath})
    assert.equal(read.status, "invalid")
    assert.equal(read.record, null)
  }
})

for (const changed of ["lock", "latest", "journal", "record"]) {
  test(`world pointer rechecks ${changed} before replacing the prior committed index`, async (t) => {
    const f = fixture(t)
    const first = await f.write()
    assert.equal(first.status, "written")
    const original = f.raw(f.latest())
    let fired = false
    f.hook(async (event) => {
      if (!fired && event.operation === "handle.sync" && event.path.startsWith(f.latest() + ".") &&
          !event.path.startsWith(f.journal()) && event.path.endsWith(".tmp")) {
        fired = true
        const next = JSON.parse(f.raw(f.journal()))
        const target = {lock:f.lock(), latest:f.latest(), journal:f.journal(), record:next.recordPath}[changed]
        f.overwrite(target, "foreign bytes\n")
      }
    })
    const result = await f.write(frame("world-a",8))
    assert(fired)
    assert.equal(result.status, "failed")
    assert.equal(f.raw(f.latest()), changed === "latest" ? "foreign bytes\n" : original)
    assert.equal(f.raw(first.recordPath), original)
    assert(fs.existsSync(f.lock()))
    if (changed === "lock") assert.equal(f.raw(f.lock()), "foreign bytes\n")
    if (changed === "journal") assert.equal(f.raw(f.journal()), "foreign bytes\n")
    assert.notEqual((await f.read("world-a",{currentTick:8},f.loadStore())).status, "found")
  })
}

for (const fault of ["commit receipt", "journal switch"]) {
  test(`world pointer retains exact prior bytes on ${fault} failure and preserves the open intent`, async (t) => {
    const f = fixture(t)
    const first = await f.write()
    const original = f.raw(f.latest())
    let fired = false
    f.hook(async (event) => {
      if (!fired && (fault === "commit receipt" ? event.operation === "open" && event.path.endsWith(".committed.json") :
          event.operation === "rename" && event.target === f.journal() && JSON.parse(f.raw(event.path)).state === "committed")) {
        fired = true
        throw Object.assign(new Error("commit interrupted"), {code:"EIO"})
      }
    })
    const failed = await f.write(frame("world-a", 8))
    assert(fired)
    rejected(failed, "EIO")
    assert.equal(JSON.parse(f.raw(f.latest())).recordId, first.record.recordId)
    assert.equal(f.raw(f.latest()), original)
    assert.equal(f.raw(first.recordPath), original)
    assert.equal(f.raw(f.rootLatest), original)
    assert.equal(JSON.parse(f.raw(f.journal())).state, "prepared")
    assert(fs.existsSync(f.lock()))
    const reopened = f.loadStore()
    assert.equal((await f.read("world-a", {currentTick:8}, reopened)).status, "invalid")
    rejected(await f.write(frame("world-a", 8), reopened), "EEXIST")
    assert.equal(f.raw(f.latest()), original)
  })
}

test("world pointer cannot return a stale current frame if a peer publishes during immutable verification", async (t) => {
  const f = fixture(t)
  const first = await f.write()
  let fired = false
  f.hook(async (event) => {
    if (!fired && event.operation === "readFile" && event.path === first.recordPath) {
      fired = true
      assert.equal((await f.write(frame("world-a", 8), f.loadStore())).status, "written")
    }
  })
  const result = await f.read("world-a", {currentTick:7})
  assert(fired)
  assert.equal(result.status, "invalid")
  assert.equal(result.record, null)
  assert.equal((await f.read("world-a", {currentTick:8})).status, "found")
})

for (const takeover of ["lock", "head", "already committed"]) {
  test(`world pointer recovery never replaces a foreign or uncertain commit after a change to ${takeover}`, async (t) => {
    const f = fixture(t)
    const first = await f.write()
    const original = f.raw(f.latest())
    let observed
    f.hook(async (event) => {
      if (!observed && event.operation === "rename" && event.target === f.journal() && JSON.parse(f.raw(event.path)).state === "committed") {
        if (takeover === "lock") f.overwrite(f.lock(), "different publisher\n")
        if (takeover === "head") f.overwrite(f.latest(), "different index\n")
        if (takeover === "already committed") f.overwrite(f.journal(), f.raw(event.path))
        observed = [f.raw(f.lock()), f.raw(f.journal()), f.raw(f.latest())]
        throw Object.assign(new Error("indeterminate journal write"), {code:"EIO"})
      }
    })
    const result = await f.write(frame("world-a", 8))
    rejected(result, "EIO")
    assert.ok(result.warnings.some(s => s.includes("restore_blocked")))
    assert.deepEqual([f.raw(f.lock()), f.raw(f.journal()), f.raw(f.latest())], observed)
    assert.equal(f.raw(first.recordPath), original)
    const reopened = f.loadStore()
    const current = await f.read("world-a", {currentTick:8}, reopened)
    assert.equal(current.status, takeover === "already committed" ? "found" : "invalid")
    rejected(await f.write(frame("world-a", 8), reopened), "EEXIST")
  })
}

test("world pointer refuses a composite using only part of the bound source facts", async (t) => {
  const f = fixture(t)
  const first = await f.write()
  const partial = frame("world-a", 8)
  partial.composition.compositeOutput.sourceFactIds = partial.sourceFactIds.slice()
  partial.sourceFactIds.push("fact-two")
  const rejectedWrite = await f.write(partial)
  assert.equal(rejectedWrite.status, "blocked_invalid_runtime_frame")
  assert.equal(f.raw(f.latest()), f.raw(first.recordPath))
  const filePath = path.join(f.root, "partial-output.json")
  f.seed(filePath, {...first.record, tick:8, sourceFactIds:partial.sourceFactIds, runtimeFrame:partial})
  assert.equal((await f.read("world-a", {filePath})).status, "invalid")
  partial.composition.compositeOutput.sourceFactIds = partial.sourceFactIds.slice().reverse()
  assert.equal((await f.write(partial)).status, "written")
})

test("world pointer holds its original storage root and requested identity across awaits", async (t) => {
  const f = fixture(t)
  const store = f.loadStore()
  const write = {runtimeFrame:frame(), outputRoot:f.outputRoot}
  const other = path.join(f.root,"changed-root")
  const pending = store.writeGameMapRuntimeFrameRecord(write)
  write.outputRoot = other
  const first = await pending
  assert.equal(first.status, "written")
  assert.equal(fs.existsSync(other), false)
  const read = {worldId:"world-a",ownerId:"other-owner",currentTick:8,currentSourceFactIds:["other"],outputRoot:f.outputRoot}
  const awaiting = store.readLatestGameMapRuntimeFrameRecord(read)
  read.ownerId = first.record.ownerId
  read.currentTick = first.record.tick
  read.currentSourceFactIds[0] = first.record.sourceFactIds[0]
  const result = await awaiting
  assert.equal(result.status, "invalid")
  assert.deepEqual(result.warnings,["owner_id_mismatch","tick_mismatch","source_fact_ids_mismatch"])
})

// Only the restart cases below use subprocesses. They load the same TS writer
// as the app, scoped to this test's private world, without a service or model.
async function frameWorker() {
  const fs = await import("node:fs")
  const path = await import("node:path")
  const { registerHooks, syncBuiltinESMExports } = await import("node:module")
  const { pathToFileURL } = await import("node:url")
  const { mode, outputRoot, runtimeFrame } = JSON.parse(process.env.FRAME_PRIVATE_INPUT)
  const { worldId, ownerId } = runtimeFrame
  if (worldId !== "world-a" || path.basename(outputRoot) !== "private-store" ||
      !path.basename(path.dirname(outputRoot)).startsWith("game-map-runtime-frame-consistency-")) throw Error("fixture root")
  const pipeline = mode.startsWith("pipeline-")
  const index = path.join(outputRoot, "worlds", pipeline ? "sample-natural-home-world" : worldId, "latest-runtime-frame.json")
  const journal = index + ".transaction.json"
  const originalOpen = fs.promises.open
  if (mode === "pause-claim") {
    fs.promises.open = async (file, ...args) => {
      if (typeof file === "string" && file.startsWith(index+".") && !file.startsWith(journal) && file.endsWith(".tmp")) {
        process.stdout.write("ready\n")
        await new Promise(resolve => process.stdin.once("data", resolve))
        process.stdin.pause()
      }
      return originalOpen(file,...args)
    }
  }
  const rename = fs.promises.rename
  fs.promises.rename = async (from, to) => {
    if (to === index && mode === "before-index") process.exit(67)
    if (to === journal && JSON.parse(fs.readFileSync(from)).state === "committed" && mode === "before-commit") process.exit(70)
    if (to === index && mode === "pause") {
      process.stdout.write("ready\n")
      await new Promise(resolve => process.stdin.once("data", resolve))
      process.stdin.pause()
    }
    const result = await rename(from, to)
    if (mode === "after-archive" && to.endsWith(".recovered.lock")) process.exit(71)
    if (to === index && (mode === "after-index" || mode === "pipeline-interrupt")) process.exit(68)
    if (to === journal && JSON.parse(fs.readFileSync(to)).state === "committed" && mode === "after-commit") process.exit(69)
    return result
  }
  syncBuiltinESMExports()
  const prefix = pathToFileURL(path.resolve("src/world") + path.sep).href
  registerHooks({ resolve(id, ctx, next) {
    if (ctx.parentURL?.startsWith(prefix) && id.startsWith(".") && !path.extname(id)) return next(id + ".ts", ctx)
    return next(id, ctx)
  } })
  const store = await import(prefix + "game-map-frame/game-map-runtime-frame-store.ts")
  if (pipeline) {
    const { naturalHomeMvpHomeMapStructure: structure } = await import(prefix + "game-map-frame/natural-home-mvp-sample.ts")
    const { runGameMapRuntimeFramePipeline } = await import(prefix + "game-map-frame/game-map-runtime-frame-pipeline.ts")
    const result = await runGameMapRuntimeFramePipeline({structure,approvedFrame:null,allowStructuredFallback:true,outputRoot})
    console.log(JSON.stringify({status:result.status,warnings:result.writeResult?.warnings,recordId:result.writeResult?.record?.recordId,
      canShow:result.runtimeFrame?.worldPageContract.canShowInWorld,source:result.runtimeFrame?.visual.source,latestPath:result.writeResult?.latestPath}))
    return
  }
  const result = mode === "read"
    ? await store.readLatestGameMapRuntimeFrameRecord({ outputRoot, ownerId, worldId, currentTick: runtimeFrame.tick })
    : await store.writeGameMapRuntimeFrameRecord({ outputRoot, runtimeFrame })
  console.log(JSON.stringify({ status:result.status, warnings:result.warnings, recordId:result.record?.recordId, recordPath:result.recordPath, latestPath:result.latestPath }))
}

async function restartSuite(t) {
  const { spawn, spawnSync } = await import("node:child_process")
  const f = fixture(t)
  // A single V8 worker can abort in libuv during the intentional Windows process.exit.
  // Keep the abrupt exits and their exact codes at the transaction boundaries.
  const pool = process.platform === "win32" ? 2 : 1
  const args = ["--v8-pool-size=" + pool, "--input-type=module", "--eval", "await (" + frameWorker.toString() + ")()"]
  const options = (mode, runtimeFrame) => ({
    cwd:process.cwd(), windowsHide:true, timeout:15000, maxBuffer:131072, encoding:"utf8",
    env:{...process.env, FRAME_PRIVATE_INPUT:JSON.stringify({ mode, outputRoot:f.outputRoot, runtimeFrame })},
  })
  function invoke(mode, request = frame("world-a", 8), code = 0) {
    const child = spawnSync(process.execPath, args, options(mode, request))
    assert.equal(child.status, code, String(child.stderr).slice(0,500))
    const value = code === 0 ? JSON.parse(child.stdout) : null
    t.diagnostic(JSON.stringify({mode, pid:child.pid, exit:child.status, status:value?.status,
      recordId:value?.recordId, warnings:value?.warnings}))
    return value
  }
  async function pause(action, mode = "pause") {
    const child = spawn(process.execPath, args, options(mode, frame("world-a", 8)))
    let out = "", err = ""
    child.stdout.setEncoding("utf8").on("data", chunk => { out += chunk })
    child.stderr.on("data", chunk => { err += chunk })
    const exited = new Promise(resolve => child.once("close", resolve))
    const ready = await Promise.race([exited.then(()=>false),new Promise(resolve=>child.stdout.once("data",()=>resolve(true)))])
    try {
      assert(ready && out.startsWith("ready"), err.slice(0,500) + out)
      action()
    } finally {
      child.stdin.end("resume")
      await exited
    }
    assert.equal(child.exitCode, 0, err.slice(0,500))
    const value = JSON.parse(out.slice(6))
    t.diagnostic(JSON.stringify({mode, pid:child.pid, exit:child.exitCode, status:value.status, recordId:value.recordId}))
    return value
  }
  function inventory() {
    return fs.readdirSync(f.outputRoot,{recursive:true}).sort().map(name=>{
      const file = path.join(f.outputRoot,name)
      return [name,fs.statSync(file).isFile() ? f.raw(file) : null]
    })
  }
  const first = invoke("write", frame())
  assert.equal(first.status, "written")
  return {f, invoke, pause, inventory, first}
}

for (const [phase, exit] of [["before-index",67],["after-index",68],["before-commit",70],["after-commit",69]]) {
  test("same frame restarts a proven local transaction at " + phase, {timeout:60000}, async t => {
    const {f, invoke, inventory, first} = await restartSuite(t)
    invoke(phase, undefined, exit)
    const pending = JSON.parse(f.raw(f.journal()))
    const original = f.raw(pending.recordPath)
    const oldLock = f.raw(f.lock())
    const before = inventory()
    const check = invoke("read")
    assert.equal(check.status, phase === "after-commit" ? "found" : "invalid")
    assert.deepEqual(inventory(), before)
    const recovered = invoke("retry")
    assert.equal(recovered.status, "written", JSON.stringify(recovered.warnings))
    assert.equal(recovered.recordId, pending.recordId)
    assert.equal(recovered.latestPath,f.latest())
    assert.equal(JSON.parse(f.raw(recovered.latestPath)).recordId,pending.recordId)
    assert.deepEqual(recovered.warnings, ["game_map_runtime_frame_recovered"])
    assert.equal(f.raw(f.latest()), original)
    assert.equal(fs.existsSync(f.lock()), false)
    const journal = JSON.parse(f.raw(f.journal()))
    assert.equal(journal.state, "committed")
    assert.equal(journal.transactionId, pending.transactionId)
    const prefix = path.join(path.dirname(f.latest()),"transactions",pending.transactionId)
    assert.equal(f.raw(prefix+".recovered.lock"), oldLock)
    assert.equal(f.raw(prefix+".committed.json"), f.raw(f.journal()))
    assert.equal(invoke("read").recordId,pending.recordId)
    const complete = inventory()
    assert.equal(invoke("retry").recordId, pending.recordId)
    assert.deepEqual(inventory(), complete)
    assert.equal(JSON.parse(f.raw(first.recordPath)).recordId,first.recordId)
    assert.equal(invoke("next",frame("world-a",9)).status,"written")
  })
}

test("same frame recovery survives repeated interruption, a competing process and lost acknowledgement", {timeout:60000}, async t => {
  const {f, invoke, pause, inventory} = await restartSuite(t)
  invoke("before-index", undefined, 67)
  const pending = JSON.parse(f.raw(f.journal()))
  const firstLock = f.raw(f.lock())
  const recovered = await pause(() => {
    const snapshot = inventory()
    const refused = invoke("racing-retry")
    rejected(refused,"owner_unknown_or_live")
    assert.deepEqual(inventory(),snapshot)
  })
  assert.equal(recovered.status, "written")
  assert.equal(recovered.recordId,pending.recordId)
  assert.equal(f.raw(path.join(path.dirname(f.latest()),"transactions",pending.transactionId+".recovered.lock")),firstLock)
  const snapshot = inventory()
  assert.equal(invoke("retry").recordId,pending.recordId)
  assert.deepEqual(inventory(),snapshot)
})

test("same frame retries only the interrupted transaction across three recovery exits", {timeout:60000}, async t => {
  const {f, invoke, inventory} = await restartSuite(t)
  invoke("before-index", undefined, 67)
  const pending = JSON.parse(f.raw(f.journal()))
  const lock = f.raw(f.lock())
  for (const [phase, exit] of [["after-index",68], ["before-commit",70], ["after-commit",69]]) {
    invoke(phase, undefined, exit)
    assert.equal(f.raw(f.lock()), lock)
    assert.equal(JSON.parse(f.raw(f.journal())).transactionId, pending.transactionId)
  }
  const resumed = invoke("retry")
  assert.equal(resumed.status, "written", JSON.stringify(resumed.warnings))
  assert.equal(resumed.recordId,pending.recordId)
  const snapshot = inventory()
  assert.equal(snapshot.filter(([name])=>name.includes(pending.transactionId+".recovery.")).length,4)
  assert.equal(invoke("retry").recordId,pending.recordId)
  assert.deepEqual(inventory(),snapshot)
})

test("same frame recovery rejects alien requests, live and legacy leases and evidence conflicts unchanged", {timeout:90000}, async t => {
  const {f, invoke, pause, inventory, first} = await restartSuite(t)
  const published = await pause(() => {
    const before = inventory()
    rejected(invoke("retry"),"owner_unknown_or_live")
    assert.deepEqual(inventory(),before)
  })
  assert.equal(published.status, "written")
  invoke("before-commit", frame("world-a",9), 70)
  const pending = JSON.parse(f.raw(f.journal()))
  const prefix = path.join(path.dirname(f.latest()),"transactions",pending.transactionId)
  const request = () => frame("world-a",9)
  function refuse(candidate, reason) {
    const snapshot = inventory()
    const denied = invoke("refuse",candidate)
    rejected(denied,reason)
    assert.deepEqual(inventory(),snapshot)
  }
  const differentOwner = request()
  differentOwner.ownerId = differentOwner.composition.ownerId = "other-owner"
  refuse(differentOwner, "request_identity")
  refuse(frame("world-a",10), "request_identity")
  const different = request()
  different.composition.compositeOutput.imageSha256 = "b".repeat(64)
  refuse(different, "different_frame")
  const lease = JSON.parse(f.raw(f.lock()))
  const committed = JSON.parse(f.raw(prefix+".committed.json"))
  const alternatives = [
    [f.lock(),{pid:lease.pid,worldId:lease.worldId,transactionId:lease.transactionId},"lease_identity"],
    [f.lock(),{...lease,host:"another-machine.invalid"},"owner_unknown_or_live"],
    [f.lock(),{...lease,programSha256:"0".repeat(64)},"request_identity"],
    [f.journal(),{...pending,tick:10},"head_conflict"],
    [prefix+".prepared.json",{...pending,leaseSha256:"1".repeat(64)},"intent_conflict"],
    [prefix+".committed.json",{...committed,recordId:"another"},"receipt_conflict"],
    [pending.recordPath,"corrupted record","record_conflict"],
    [f.latest(),f.raw(first.recordPath),"head_conflict"],
    [published.recordPath,"changed predecessor","predecessor_missing"],
  ]
  for (const [file, changed, reason] of alternatives) {
    const saved = f.raw(file)
    f.overwrite(file,changed)
    try { refuse(request(),reason) } finally { f.overwrite(file,saved) }
  }
  const result = invoke("retry",request())
  assert.equal(result.status,"written")
  assert.equal(result.recordId,pending.recordId)
})

test("same frame revalidates prior evidence even after claiming the interrupted write", {timeout:60000}, async t => {
  const {f, first, invoke, pause} = await restartSuite(t)
  invoke("before-index", undefined, 67)
  const previous = f.raw(first.recordPath)
  const journal = f.raw(f.journal())
  const original = f.raw(f.lock())
  const denied = await pause(() => f.overwrite(first.recordPath,"prior bytes changed"), "pause-claim")
  rejected(denied,"evidence_changed")
  assert.equal(f.raw(f.latest()),previous)
  assert.equal(f.raw(f.journal()),journal)
  assert.equal(f.raw(f.lock()),original)
  f.overwrite(first.recordPath,previous)
  invoke("after-archive", undefined, 71)
  assert.equal(fs.existsSync(f.lock()),false)
  assert.equal(invoke("retry").recordId,JSON.parse(journal).recordId)
})

test("same frame pipeline retry completes the initial private fallback transaction without making it visible", {timeout:60000}, async t => {
  const {f,invoke,inventory} = await restartSuite(t)
  const world = "sample-natural-home-world"
  const globalDiagnostic = f.raw(f.rootLatest)
  invoke("pipeline-interrupt",undefined,68)
  const pending = JSON.parse(f.raw(f.journal(world)))
  assert.equal(pending.previousRecordSha256,null)
  assert.equal(pending.state,"prepared")
  const resumed = invoke("pipeline-resume")
  assert.equal(resumed.status,"runtime_frame_written")
  assert.equal(resumed.recordId,pending.recordId)
  assert.equal(resumed.source,"structured_fallback_skin")
  assert.equal(resumed.canShow,false)
  assert.equal(f.raw(f.rootLatest),globalDiagnostic)
  assert.equal(JSON.parse(f.raw(resumed.latestPath)).recordId,pending.recordId)
  assert.equal(resumed.latestPath,f.latest(world))
  assert.equal(JSON.parse(f.raw(f.journal(world))).state,"committed")
  assert.equal((await f.read(world)).status,"invalid")
  const after = inventory()
  assert.equal(invoke("pipeline-retry").recordId,pending.recordId)
  assert.deepEqual(inventory(),after)
})
