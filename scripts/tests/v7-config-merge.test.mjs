import assert from "node:assert/strict"
import test from "node:test"
import { mergeClonedConfig, mergeConfigOverrides } from "../lib/v7-config-merge.mjs"

test("R1 detaches configuration objects and replacement arrays", () => {
  const base = { data: { train: 48 }, keep: ["base"] }
  const patch = { data: { roles: ["train"] }, keep: undefined }
  const merged = mergeClonedConfig(base, patch)
  assert.deepEqual(merged, { data: { train: 48, roles: ["train"] }, keep: ["base"] })
  merged.data.roles.push("new")
  merged.keep.push("new")
  assert.deepEqual(base.keep, ["base"])
  assert.deepEqual(patch.data.roles, ["train"])
})

test("later smoke configurations retain untouched references and explicit overrides", () => {
  const base = { reserved: { validation: 8 }, data: { train: 48 }, clear: 1 }
  const patch = { data: { roles: ["train"] }, clear: undefined }
  const merged = mergeConfigOverrides(base, patch)
  assert.equal(merged.reserved, base.reserved)
  assert.equal(merged.data.roles, patch.data.roles)
  assert.equal(merged.data.train, 48)
  assert.notEqual(merged.data, base.data)
  assert.equal(merged.clear, undefined)
})

test("both configuration policies preserve JSON keys with inherited names as data", () => {
  const fields = JSON.parse('{"__proto__":{"label":"field"},"constructor":{"version":1}}')
  for (const merge of [mergeClonedConfig, mergeConfigOverrides]) {
    const result = merge({}, fields)
    assert.equal(Object.getPrototypeOf(result), Object.prototype)
    assert.deepEqual(JSON.parse(JSON.stringify(result)), fields)
  }
})
