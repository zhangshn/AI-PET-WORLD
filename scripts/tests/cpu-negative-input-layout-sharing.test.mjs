import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { cpuNegativeInputLayout, createCpuNegativeLinkValidator } from '../lib/cpu-negative-input-inspector.mjs'
import * as decode from '../lib/ai-painter-decode1-entry-weight-quality-owned-native-v1.mjs'
import * as ecologyDecode from '../lib/ai-painter-ecology-decode1-quality-owned-native-v1.mjs'
import * as failure from '../lib/ai-painter-ecology-failure-capture-owned-native-v1.mjs'
import * as ecology from '../lib/ai-painter-ecology-quality-owned-native-v1.mjs'
import * as terrain from '../lib/ai-painter-ecology-terrain-detail-quality-owned-native-v1.mjs'
import * as support from '../lib/ai-painter-object-support-structure-quality-owned-native-v1.mjs'

const adapters = [decode, ecologyDecode, failure, ecology, terrain, support]

test('all six public layout exports use the existing shared owner', () => {
  for (const adapter of adapters) assert.equal(adapter.cpuNegativeInputLayout, cpuNegativeInputLayout)
  const layout = cpuNegativeInputLayout('private/output')
  assert.equal(layout.root, 'private/output/cpu-negative-inputs')
  assert.deepEqual(layout.links.map(row => row.name), ['reader', 'snapshot', 'program'])
  assert.equal(layout.links[2].path, layout.root + '/program-project/scripts/lib')
  assert.equal(layout.links[2].target, layout.root + '/program-target')
  assert(Object.isFrozen(layout)); assert(Object.isFrozen(layout.links))
  for (const row of layout.links) assert(Object.isFrozen(row))
  assert.throws(() => { layout.links[0].target = 'changed' }, TypeError)
})

test('layout results are separate frozen values, never shared mutable state', () => {
  const first = cpuNegativeInputLayout('one'), second = cpuNegativeInputLayout('two')
  assert.notEqual(first, second); assert.notEqual(first.links, second.links)
  assert.equal(first.links[0].target, 'one/cpu-negative-inputs/reader-target')
  assert.equal(second.links[0].target, 'two/cpu-negative-inputs/reader-target')
})

test('validator and inspector instances retain per-adapter identities', () => {
  assert.equal(new Set(adapters.map(a => a.validateCpuNegativeLink)).size, 6)
  assert.equal(new Set(adapters.map(a => a.CpuNegativeInputInspector)).size, 6)
  for (const adapter of adapters) {
    assert.equal(adapter.validateCpuNegativeLink.name, 'validateCpuNegativeLink')
    assert.equal(adapter.validateCpuNegativeLink.length, 5)
  }
})

test('all validators preserve normalized paths and bigint file identity', () => {
  const stat = { dev: 3n, ino: 9007199254740993n, isSymbolicLink: () => true }
  const target = path.resolve('private/target')
  for (const adapter of adapters) {
    assert.equal(adapter.validateCpuNegativeLink('logical/link', stat, target, target), '3:9007199254740993')
    assert.equal(adapter.validateCpuNegativeLink('logical/link', stat, target, target, '3:9007199254740993'), '3:9007199254740993')
    assert.throws(() => adapter.validateCpuNegativeLink('logical/link', { ...stat, isSymbolicLink: () => false }, target, target),
      error => error.message.includes('registered input must be a directory link') && error.logicalPath === 'logical/link')
    assert.throws(() => adapter.validateCpuNegativeLink('logical/link', stat, target, target + '-other'), /target differs/u)
    assert.throws(() => adapter.validateCpuNegativeLink('logical/link', stat, target, target, '3:1'), /identity replaced/u)
  }
})

test('validator factory preserves injected identity and error providers', () => {
  const calls = [], primary = new RangeError('owned error')
  const validate = createCpuNegativeLinkValidator({
    nodeIdentity: stat => { calls.push(stat); return 'own-id' },
    inputError: (logical, message) => { calls.push([logical, message]); return primary },
  })
  const stat = { isSymbolicLink: () => true }
  assert.equal(validate('link', stat, '.', '.', 'own-id'), 'own-id')
  assert.deepEqual(calls, [stat, stat])
  calls.length = 0
  assert.throws(() => validate('link', stat, '.', './different'), error => error === primary)
  assert.deepEqual(calls, [['link', 'CPU input link target differs']])
})

test('provider and stat failures propagate without wrapping or retries', () => {
  const original = new Error('identity unavailable')
  let count = 0
  const validate = createCpuNegativeLinkValidator({ nodeIdentity: () => { count++; throw original }, inputError: () => new Error('unused') })
  assert.throws(() => validate('link', { isSymbolicLink: () => true }, '.', '.'), error => error === original)
  assert.equal(count, 1)
  assert.throws(() => validate('link', { isSymbolicLink: () => { throw original } }, '.', '.'), error => error === original)
  assert.equal(count, 1)
})
