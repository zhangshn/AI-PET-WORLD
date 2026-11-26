import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import ts from 'typescript'

// Execute the actual private reader with deterministic IO faults. No executable
// is launched and no training package, registry or real descriptor is opened.
const readers = ['decode1-entry-weight-quality', 'ecology-decode1-quality',
  'ecology-quality', 'ecology-failure-capture', 'ecology-terrain-detail-quality',
  'object-support-structure-quality']

for (const name of readers) {
  const file = new URL(`../lib/ai-painter-${name}-package-chain-v1.mjs`, import.meta.url)
  const source = fs.readFileSync(file, 'utf8')
  const tree = ts.createSourceFile(file.pathname, source, ts.ScriptTarget.Latest, true)
  const sharedFile = new URL('../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs', import.meta.url)
  const sharedTree = ts.createSourceFile(sharedFile.pathname, fs.readFileSync(sharedFile, 'utf8'), ts.ScriptTarget.Latest, true)
  const reader = sharedTree.statements.find(n => ts.isFunctionDeclaration(n)
    && n.name?.text === 'runtimeExecutableIdentity')
  assert.ok(reader)
  const create = new Function('fs', 'path', 'assert', 'crypto', 'Buffer', 'runtimePlain', 'stamp',
    `${reader.getText(sharedTree).replace('export function', 'function')}; return runtimeExecutableIdentity`)

  test(`${name}: public runtime identity validates its root and delegates both executables`, () => {
    const entry = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'runtimeIdentity')
    assert.ok(entry)
    assert.equal(tree.statements.some(n => ts.isFunctionDeclaration(n)
      && n.name?.text === 'runtimeExecutableIdentity'), false)
    assert.ok(source.includes("import * as io from './ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'"))
    const calls = [], root = path.resolve('private-runtime-fixture')
    const entryFactory = new Function('stable', 'io', 'path', 'process',
      `${entry.getText(tree).replace('export function', 'function')}; return runtimeIdentity`)
    const marker = file => ({ absolutePath: file, sha256: 'private-result' })
    const resolve = entryFactory(value => { assert.equal(value, root); calls.push('root') },
      { runtimeExecutableIdentity: file => { calls.push(file); return marker(file) } }, path, { execPath: 'private-node.exe' })
    const python = path.resolve(root, 'ml/ai-painter/.venv/Scripts/python.exe')
    assert.deepEqual(resolve(root), { python: marker(python), node: marker('private-node.exe') })
    assert.deepEqual(calls, ['root', python, 'private-node.exe'])
    const invalid = new Error('invalid root')
    const rejected = entryFactory(() => { throw invalid },
      { runtimeExecutableIdentity: () => assert.fail('root rejection must precede executable reads') }, path, {})
    assert.throws(() => rejected(root), error => error === invalid)
  })

  for (const failures of [[], ['hash'], ['buffer'], ['open'], ['stat'], ['read'],
    ['close'], ['stat', 'close'], ['read', 'close'], ['identity'], ['identity', 'close'],
    ['growth'], ['growth', 'close'], ['shrink'], ['shrink', 'close']]) {
    test(`${name}: executable identity ${failures.join('+') || 'success'}`, () => {
      const calls = [], errors = new Map(failures.map(stage => [stage, new Error(`fixture:${stage}`)]))
      const bytes = Buffer.from('private executable bytes')
      const stat = { dev: 1n, ino: 2n, size: BigInt(bytes.length), mtimeNs: 3n, ctimeNs: 4n, isFile: () => true }
      const stamp = s => [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].map(String).join(':')
      const invoke = stage => { calls.push(stage); if (errors.has(stage)) throw errors.get(stage) }
      let reads = 0
      const io = {
        lstatSync: () => stat, realpathSync: { native: p => p },
        openSync: () => { invoke('open'); return 17 },
        fstatSync: () => {
          invoke('stat')
          return errors.has('identity') ? { ...stat, ino: 99n } : stat
        },
        readSync: (_fd, target) => {
          invoke('read')
          if (reads++) return 0
          if (errors.has('shrink')) return 0
          bytes.copy(target)
          return bytes.length + (errors.has('growth') ? 1 : 0)
        },
        closeSync: () => invoke('close'),
      }
      const read = create(io, path, assert,
        { createHash: algorithm => { invoke('hash'); return crypto.createHash(algorithm) } },
        { alloc: size => { invoke('buffer'); return Buffer.alloc(size) } }, () => {}, stamp)
      let result, failure
      try { result = read('private-executable.bin') } catch (error) { failure = error }
      if (!failures.length) {
        assert.equal(failure, undefined)
        assert.deepEqual(result, { absolutePath: path.resolve('private-executable.bin'),
          sha256: crypto.createHash('sha256').update(bytes).digest('hex') })
      } else {
        assert.equal(result, undefined, 'failed verification cannot return an identity')
        const primary = failures[0]
        const semantic = { identity: /runtime handle identity differs/,
          growth: /runtime executable grew during hash/, shrink: /runtime executable size changed/ }
        if (failures.length === 2) {
          assert(failure instanceof AggregateError)
          assert.equal(failure.errors.length, 2)
          assert.equal(failure.cause, failure.errors[0])
          assert.equal(failure.errors[1], errors.get('close'))
          if (semantic[primary]) assert.match(failure.errors[0].message, semantic[primary])
          else assert.equal(failure.errors[0], errors.get(primary))
        } else if (semantic[primary]) assert.match(failure.message, semantic[primary])
        else assert.equal(failure, errors.get(primary))
      }
      assert.equal(calls.filter(c => c === 'close').length,
        failures.some(f => ['hash', 'buffer', 'open'].includes(f)) ? 0 : 1)
      if (failures.some(f => ['hash', 'buffer'].includes(f))) assert(!calls.includes('open'))
    })
  }
}
