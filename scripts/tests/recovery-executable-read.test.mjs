import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'

const file = 'scripts/lib/ai-painter-owned-worker-recovery-input.mjs'
const tree = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const source = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'verifyExecutable').getText(tree)
const expected = 'a'.repeat(64)
const requireValue = (value, code) => { if (!value) throw Error(code) }
const compile = (io, createHash, buffer = Buffer) => new Function('fs', 'createHash', 'Buffer', 'requireValue', 'digest', source + ';return verifyExecutable')(
  io, createHash, buffer, requireValue, value => /^[a-f0-9]{64}$/.test(value))

for (const faults of [[], ['stat'], ['hash-init'], ['buffer-init'], ['open'], ['read'], ['update'], ['digest'], ['close'],
  ['read', 'close'], ['update', 'close'], ['digest', 'close'], ['mismatch'], ['mismatch', 'close']]) {
  test(`executable verification: ${faults.join('+') || 'success'} preserves errors and closes only owned fd`, () => {
    const calls = [], failures = new Map(faults.map(stage => [stage, Error(stage)]))
    const stage = name => { calls.push(name); if (failures.has(name)) throw failures.get(name) }
    let reads = 0
    const io = {
      lstatSync(p) { assert.equal(p, 'private-executable'); stage('stat'); return {isFile: () => true, isSymbolicLink: () => false, size: 2} },
      openSync(p, flags) { assert.equal(p, 'private-executable'); assert.equal(flags, 'r'); stage('open'); return 0 },
      readSync(fd, chunk, offset, length, position) { assert.equal(fd, 0); assert.equal(offset, 0); assert.equal(length, 65536); assert.equal(position, null); stage('read'); chunk[0] = 42; return reads++ === 0 ? 1 : 0 },
      closeSync(fd) { assert.equal(fd, 0); stage('close') }
    }
    const createHash = algorithm => {
      assert.equal(algorithm, 'sha256'); stage('hash-init')
      return {update(bytes) { assert.deepEqual([...bytes], [42]); stage('update') }, digest(encoding) { assert.equal(encoding, 'hex'); stage('digest'); return faults.includes('mismatch') ? 'b'.repeat(64) : expected }}
    }
    const buffer = {alloc(size) { assert.equal(size, 65536); stage('buffer-init'); return Buffer.alloc(size) }}
    const run = () => compile(io, createHash, buffer)('private-executable', expected)
    if (!faults.length) assert.equal(run(), undefined)
    else assert.throws(run, error => {
      if (faults.length === 2) { assert(error instanceof AggregateError); assert.equal(error.errors.length, 2); assert.equal(error.cause, error.errors[0]); assert.equal(error.errors[1], failures.get('close')); error = error.errors[0] }
      if (faults[0] === 'mismatch') assert.equal(error.message, 'executable_sha256_mismatch')
      else assert.equal(error, failures.get(faults[0]))
      return true
    })
    const initialized = !['stat', 'hash-init', 'buffer-init'].some(s => faults.includes(s))
    assert.equal(calls.includes('open'), initialized)
    assert.equal(calls.includes('close'), initialized && !faults.includes('open'))
    assert.equal(calls.filter(s => s === 'close').length, initialized && !faults.includes('open') ? 1 : 0)
  })
}

for (const mode of ['directory', 'symlink', 'over-size', 'invalid-digest']) {
  test(`executable verification rejects ${mode} before allocation/open`, () => {
    const io = {lstatSync: () => ({isFile: () => mode !== 'directory', isSymbolicLink: () => mode === 'symlink', size: mode === 'over-size' ? 256 * 1024 * 1024 + 1 : 0}), openSync() { assert.fail('unexpected open') }}
    const f = compile(io, () => assert.fail('unexpected hash allocation'))
    assert.throws(() => f('private', mode === 'invalid-digest' ? 'not-a-sha' : expected), /invalid_executable_binding/)
  })
}

test('real private executable bytes: correct hash passes, mismatch and directory fail without executing file', t => {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'recovery-executable-test-'))
  t.after(() => { assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('recovery-executable-test-')); fs.rmSync(root, {recursive: true}) })
  const target = path.join(root, 'not-executed.bin'), bytes = Buffer.alloc(140000, 73)
  fs.writeFileSync(target, bytes, {flag: 'wx'})
  const f = compile(fs, crypto.createHash), digest = crypto.createHash('sha256').update(bytes).digest('hex')
  assert.equal(f(target, digest), undefined)
  assert.throws(() => f(target, expected), /executable_sha256_mismatch/)
  assert.throws(() => f(root, digest), /invalid_executable_binding/)
  assert.deepEqual(fs.readFileSync(target), bytes)
})
