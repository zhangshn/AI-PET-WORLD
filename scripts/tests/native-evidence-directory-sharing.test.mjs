import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import * as io from '../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'
import * as legacy from '../run-ai-painter-mvp256-dry-detail-weight-capture-training.mjs'
import * as current from '../lib/ai-painter-decode1-entry-weight-quality-owned-native-v1.mjs'

const files = ['ecology-decode1-quality', 'ecology-failure-capture', 'ecology', 'ecology-quality', 'ecology-terrain-detail-quality', 'decode1-entry-weight-quality', 'object-support-structure-quality'].map(n => `scripts/lib/ai-painter-${n}-owned-native-v1.mjs`).concat('scripts/run-ai-painter-mvp256-dry-detail-weight-capture-training.mjs')
const parse = file => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
function adapter(file, overrides = {}) {
  const tree = parse(file), deps = {...io, ...overrides}, keys = ['createNativeAccountingRoots', 'createNativeEvidenceNamespace', 'inside', 'json', 'bind', 'sha', 'read', 'write']
  return Object.fromEntries(['nativeAccountingRoots', 'nativeEvidenceNamespace'].map(name => {
    const node = tree.statements.filter(ts.isVariableStatement).flatMap(n => n.declarationList.declarations).find(n => n.name.getText(tree) === name)
    assert(node)
    return [name, new Function(...keys, 'return ' + node.initializer.getText(tree))(...keys.map(k => deps[k]))]
  }))
}
function privateRoot(t) {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'native-directories-'))
  t.after(() => { assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('native-directories-')); fs.rmSync(root, {recursive: true}) })
  fs.mkdirSync(path.join(root, 'cpu/run-a'), {recursive: true})
  fs.mkdirSync(path.join(root, '.runtime/ai-painter/owned-worker-guards'), {recursive: true})
  return root
}
function expectedNamespace(output) {
  const key = io.sha(output).slice(0, 32)
  return '.runtime/ai-painter/owned-worker-guards/' + [key.slice(0, 8), key.slice(8, 12), key.slice(12, 16), key.slice(16, 20), key.slice(20)].join('-')
}
function put(root, logical, value) {
  const target = path.resolve(root, logical)
  assert(target.startsWith(root + path.sep))
  fs.mkdirSync(path.dirname(target), {recursive: true})
  fs.writeFileSync(target, JSON.stringify(value) + '\n')
}

for (const file of files) {
  const name = path.basename(file), a = adapter(file)
  for (const mode of ['roundtrip', 'missing-pointer', 'existing-namespace', 'wrong-schema', 'wrong-output', 'wrong-namespace', 'binding-mismatch', 'missing-binding', 'foreign-task', 'prior-missing-pointer', 'bounded-scan']) test(`${name}: directory identity ${mode}`, t => {
    const root = privateRoot(t), output = 'cpu/run-a', pointer = output + '/native-evidence-root.json', expected = expectedNamespace(output)
    if (mode === 'missing-pointer') {
      fs.mkdirSync(path.join(root, output, 'owned-cpu-old'))
      assert.throws(() => a.nativeEvidenceNamespace(root, output, output + '/owned-cpu-current'), /previous call exists/)
      assert(!fs.existsSync(path.join(root, expected))); return
    }
    if (mode === 'existing-namespace') {
      fs.mkdirSync(path.join(root, expected)); put(root, expected + '/untouched.json', {evidence: true})
      assert.throws(() => a.nativeEvidenceNamespace(root, output, null), /existing namespace/)
      assert(fs.existsSync(path.join(root, expected, 'untouched.json'))); assert(!fs.existsSync(path.join(root, pointer))); return
    }
    const actual = a.nativeEvidenceNamespace(root, output, null)
    assert.equal(actual, expected)
    const original = fs.readFileSync(path.join(root, pointer)), value = JSON.parse(original)
    if (mode === 'roundtrip') {
      assert.equal(a.nativeEvidenceNamespace(root, output, null), expected)
      assert.deepEqual(fs.readFileSync(path.join(root, pointer)), original)
      assert.deepEqual(a.nativeAccountingRoots(root, output, actual, 'cpu'), ['cpu', actual])
      assert.deepEqual(a.nativeAccountingRoots(root, 'review-owned', actual, null, 'review'), ['review-owned', 'review', actual])
      assert.deepEqual(a.nativeAccountingRoots(root, output, output), [output]); return
    }
    if (mode === 'foreign-task') { assert.throws(() => a.nativeAccountingRoots(root, 'cpu-other/run-a', actual, 'cpu'), /CPU output must belong/); return }
    if (mode === 'prior-missing-pointer') {
      fs.mkdirSync(path.join(root, 'cpu/run-b/owned-cpu-old'), {recursive: true})
      assert.throws(() => a.nativeAccountingRoots(root, output, actual, 'cpu'), /missing its namespace pointer/); return
    }
    if (mode === 'bounded-scan') {
      fs.mkdirSync(path.join(root, 'unrelated-gpu/owned-cpu-broken'), {recursive: true})
      put(root, 'unrelated-gpu/native-evidence-root.json', {invalid: true})
      assert.deepEqual(a.nativeAccountingRoots(root, output, actual, 'cpu'), ['cpu', actual]); return
    }
    if (mode === 'wrong-schema') {
      value.schema = value.schema.startsWith('detail-') ? 'object-support-structure-quality-native-evidence-root-v1' : 'detail-weight-native-evidence-root-v1'
      put(root, pointer, value); put(root, expected + '/binding.json', value)
    }
    if (mode === 'wrong-output') { value.outputRoot = 'cpu/run-b'; put(root, pointer, value) }
    if (mode === 'wrong-namespace') { value.nativeEvidenceRoot = expectedNamespace('cpu/run-b'); put(root, pointer, value) }
    if (mode === 'binding-mismatch') fs.appendFileSync(path.join(root, expected, 'binding.json'), ' ')
    if (mode === 'missing-binding') { const target = path.resolve(root, expected, 'binding.json'); assert(target.startsWith(root + path.sep)); fs.unlinkSync(target) }
    assert.throws(() => a.nativeEvidenceNamespace(root, output, null))
    assert.throws(() => a.nativeAccountingRoots(root, output, actual, 'cpu'))
  })
  for (const failureAt of ['binding', 'pointer']) test(`${name}: failed ${failureAt} write keeps partial evidence`, t => {
    const root = privateRoot(t), output = 'cpu/run-a', expected = expectedNamespace(output), failure = Error('injected write failure'), writes = []
    const a = adapter(file, {write(r, logical, value) {
      writes.push(logical)
      if ((failureAt === 'binding' && logical.endsWith('/binding.json')) || (failureAt === 'pointer' && logical.endsWith('/native-evidence-root.json'))) throw failure
      return io.write(r, logical, value)
    }})
    assert.throws(() => a.nativeEvidenceNamespace(root, output, null), error => error === failure)
    assert(fs.existsSync(path.join(root, expected))); assert(!fs.existsSync(path.join(root, output, 'native-evidence-root.json')))
    assert.equal(fs.existsSync(path.join(root, expected, 'binding.json')), failureAt === 'pointer')
    assert.equal(writes.length, failureAt === 'binding' ? 1 : 2)
    assert.throws(() => a.nativeEvidenceNamespace(root, output, null), /existing namespace/)
  })
}

for (const file of [files[0], files[5]]) test(`${path.basename(file)}: namespace limit remains 31`, t => {
  const root = privateRoot(t), a = adapter(file)
  for (let i = 0; i < 31; i++) {
    const output = 'cpu/run-' + i
    fs.mkdirSync(path.join(root, output)); a.nativeEvidenceNamespace(root, output, null)
  }
  assert.equal(a.nativeAccountingRoots(root, 'cpu/run-0', null, 'cpu').length, 32)
  fs.mkdirSync(path.join(root, 'cpu/run-31')); a.nativeEvidenceNamespace(root, 'cpu/run-31', null)
  assert.throws(() => a.nativeAccountingRoots(root, 'cpu/run-0', null, 'cpu'), /CPU namespace bound exceeded/)
})

test('actual legacy and current exports preserve review roots and CPU containment', () => {
  for (const exports of [legacy, current]) {
    assert.deepEqual(exports.nativeAccountingRoots('.', 'output/review-owned', 'guard', null, 'review'), ['output/review-owned', 'output/review', 'guard'])
    assert.throws(() => exports.nativeAccountingRoots('.', 'other/run', null, 'cpu'), /CPU output must belong/)
  }
})
