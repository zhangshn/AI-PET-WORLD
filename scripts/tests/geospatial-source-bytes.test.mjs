import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { writeImmutableBytes } from "../lib/geospatial-source-bytes.mjs"

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geo-source-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return path.join(dir, "raw.tif")
}

test("publishing source bytes is idempotent and refuses conflicting data", (t) => {
  const file = fixture(t), raw = Buffer.from([0, 255, 7])
  writeImmutableBytes(file, raw)
  const before = fs.statSync(file, { bigint: true })
  writeImmutableBytes(file, raw)
  assert.equal(fs.statSync(file, { bigint: true }).mtimeNs, before.mtimeNs)
  assert.throws(() => writeImmutableBytes(file, Buffer.from("other")), /immutable source differs/)
  assert.deepEqual(fs.readFileSync(file), raw)
})

for (const identical of [true, false]) {
  test("a concurrent publisher keeps its complete file, equal bytes " + identical, (t) => {
    const file = fixture(t), requested = Buffer.from("request")
    const winner = identical ? requested : Buffer.from("winner")
    const link = fs.linkSync
    t.mock.method(fs, "linkSync", (staged, target) => {
      assert.deepEqual(fs.readFileSync(staged), requested)
      fs.writeFileSync(target, winner, { flag: "wx" })
      return link(staged, target)
    })
    if (identical) writeImmutableBytes(file, requested)
    else assert.throws(() => writeImmutableBytes(file, requested), /immutable source differs/)
    assert.deepEqual(fs.readFileSync(file), winner)
    assert.deepEqual(fs.readdirSync(path.dirname(file)), [path.basename(file)])
  })
}

test("failure to publish and failure to remove staging are both reported", (t) => {
  const file = fixture(t), primary = Error("link failed"), cleanup = Error("unlink failed")
  t.mock.method(fs, "linkSync", () => { throw primary })
  t.mock.method(fs, "unlinkSync", () => { throw cleanup })
  assert.throws(() => writeImmutableBytes(file, Buffer.from("data")), error => {
    assert.deepEqual(error.errors, [primary, cleanup])
    return error.cause === primary
  })
  assert.equal(fs.existsSync(file), false)
})
