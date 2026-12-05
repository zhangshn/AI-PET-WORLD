import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { findOriginalImageRecord } from "../lib/original-image-record-path.mjs"

test("direct maps and uniquely nested category records use their existing locations", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "original-records-"))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const id = "forest-01"
  function record(...parts) {
    const file = path.join(root, ...parts, id, "record.json")
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, "{}")
    return file
  }
  assert.equal(findOriginalImageRecord(root, "complete-maps", id), path.join(root, "complete-maps", id, "record.json"))
  assert.equal(record("complete-maps"), findOriginalImageRecord(root, "complete-maps", id))
  const first = record("terrain", "region-a")
  record("terrain", ".private")
  assert.equal(findOriginalImageRecord(root, "terrain", id), first)
  record("terrain", "region-b")
  assert.throws(() => findOriginalImageRecord(root, "terrain", id), /found 2/)
  assert.throws(() => findOriginalImageRecord(root, "terrain", "absent"), /found 0/)
  assert.throws(() => findOriginalImageRecord(root, "vegetation", id), /directory is missing/)
  assert.throws(() => findOriginalImageRecord(root, "earth-parameter-snapshots", id), /invalid original image category/)
  assert.throws(() => findOriginalImageRecord(root, "terrain", ""), /invalid original image record id/)
})

test("a linked category cannot lead a reviewer outside the image library", (t) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "original-record-category-"))
  t.after(() => fs.rmSync(work, { recursive: true, force: true }))
  const root = path.join(work, "library")
  const sibling = path.join(work, "alternate")
  fs.mkdirSync(root)
  fs.mkdirSync(sibling)
  fs.symlinkSync(sibling, path.join(root, "terrain"), process.platform === "win32" ? "junction" : "dir")
  assert.throws(() => findOriginalImageRecord(root, "terrain", "sample-01"), /outside its library category/)
})
