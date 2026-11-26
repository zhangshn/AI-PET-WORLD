import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import ts from 'typescript'

function declaration(file, name) {
  const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8')
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const node = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name)
  assert.ok(node)
  return node.getText(tree).replace('export function', 'function')
}

const exclusive = declaration('../lib/exclusive-evidence-write.mjs', 'writeExclusiveEvidence')
const writers = ['ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1',
  'ai-painter-decode1-entry-weight-output-accounting-v1']
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

for (const name of writers) {
  const writerSource = declaration(`../lib/${name}.mjs`, 'write')
  const budgetSource = declaration(`../lib/${name}.mjs`, 'withOutputBudget')
  function fixture(failedStages = [], { disk = 40, explicit = 15 } = {}) {
    const calls = [], errors = new Map(failedStages.map(stage => [stage, new Error(`fixture:${stage}`)]))
    const root = path.resolve('private-budget-root'), target = path.join(root, 'out', 'evidence.bin')
    let scope, written
    const stage = name => { calls.push(name); if (errors.has(name)) throw errors.get(name) }
    const io = {
      mkdirSync: () => stage('mkdir'),
      openSync: (p, flags) => { assert.equal(p, target); assert.equal(flags, 'wx'); stage('open'); return 17 },
      writeFileSync: (fd, bytes) => { assert.equal(fd, 17); written = Buffer.from(bytes); stage('write') },
      fsyncSync: fd => { assert.equal(fd, 17); stage('sync') },
      closeSync: fd => { assert.equal(fd, 17); stage('close') },
      existsSync: () => true,
      lstatSync: () => ({ size: explicit, isFile: () => true, isSymbolicLink: () => false }),
    }
    const inside = (r, logical) => path.join(r, logical)
    const context = { getStore: () => scope, run: (value, action) => {
      const prior = scope; scope = value
      try { return action() } finally { scope = prior }
    } }
    const helper = new Function('fs', `${exclusive};return writeExclusiveEvidence`)(io)
    const load = new Function('fs', 'path', 'assert', 'Buffer', 'process', 'inside', 'sha',
      'directoryBytes', 'historicalIo', 'outputBudgetContext', 'budgetContext', 'writeExclusiveEvidence',
      `${writerSource};${budgetSource};return {write,withOutputBudget}`)
    const api = load(io, path, assert, Buffer, { env: {} }, inside, digest,
      () => disk, { inside, sha: digest }, context, context, helper)
    const options = { projectRoot: root, roots: ['out'], files: ['receipt.json'], maximum: 80, reserveBytes: 20 }
    return { calls, errors, root, options, api, written: () => written,
      write: bytes => api.write(root, 'out/evidence.bin', bytes),
      scoped: bytes => api.withOutputBudget(options, () => api.write(root, 'out/evidence.bin', bytes)) }
  }

  for (const failures of [[], ['mkdir'], ['open'], ['write'], ['sync'], ['close'], ['write', 'close'], ['sync', 'close']]) {
    test(`${name}: ${failures.join('+') || 'success'} preserves failure order and never returns false success`, () => {
      const f = fixture(failures), bytes = Buffer.from('bytes')
      let result, failure
      try { result = f.write(bytes) } catch (error) { failure = error }
      if (!failures.length) assert.deepEqual(result, { path: 'out/evidence.bin', sha256: digest(bytes) })
      else {
        assert.equal(result, undefined)
        if (failures.length === 1) assert.equal(failure, f.errors.get(failures[0]))
        else {
          assert(failure instanceof AggregateError)
          assert.deepEqual(failure.errors, failures.map(stage => f.errors.get(stage)))
          assert.equal(failure.cause, f.errors.get(failures[0]))
          for (const stage of failures) assert(failure.message.includes(`fixture:${stage}`))
        }
      }
      const expected = ['mkdir']
      if (!failures.includes('mkdir')) expected.push('open')
      if (!failures.includes('mkdir') && !failures.includes('open')) {
        expected.push('write')
        if (!failures.includes('write')) expected.push('sync')
        expected.push('close')
      }
      assert.deepEqual(f.calls, expected)
      if (f.calls.includes('write')) assert.deepEqual(f.written(), bytes, 'failed output is not deleted or overwritten by cleanup')
    })
  }

  test(`${name}: JSON encoding and returned digest stay unchanged`, () => {
    const f = fixture(), value = { marker: 'private', count: 2 }
    const result = f.write(value)
    assert.deepEqual(f.written(), Buffer.from(JSON.stringify(value) + '\n'))
    assert.equal(result.sha256, digest(f.written()))
  })

  test(`${name}: exact ordinary budget includes existing files and reserve once`, () => {
    const f = fixture()
    assert.equal(f.scoped(Buffer.alloc(5)).sha256, digest(Buffer.alloc(5)))
    const over = fixture()
    assert.throws(() => over.scoped(Buffer.alloc(6)), /total output reserve/)
    assert.deepEqual(over.calls, [], 'budget rejection must precede mkdir/open')
  })

  test(`${name}: each counted byte affects the boundary`, () => {
    for (const sizes of [{ disk: 41, explicit: 15 }, { disk: 40, explicit: 16 }]) {
      const f = fixture([], sizes)
      assert.throws(() => f.scoped(Buffer.alloc(5)), /total output reserve/)
      assert.deepEqual(f.calls, [])
    }
  })

  test(`${name}: duplicate explicit files and files already covered by a root are rejected`, () => {
    for (const files of [['receipt.json', 'receipt.json'], ['out/receipt.json']]) {
      const f = fixture(); let ran = false
      assert.throws(() => f.api.withOutputBudget({ ...f.options, files }, () => { ran = true }))
      assert.equal(ran, false); assert.deepEqual(f.calls, [])
    }
  })

  test(`${name}: reserve and write scope cannot be bypassed`, () => {
    const f = fixture()
    assert.throws(() => f.api.withOutputBudget({ ...f.options, reserveBytes: 80 }, () => f.write(Buffer.alloc(1))))
    assert.throws(() => f.api.withOutputBudget(f.options, () => f.api.write(f.root, 'outside.bin', Buffer.alloc(1))), /write outside explicit accounting scope/)
    assert.deepEqual(f.calls, [])
  })
}
