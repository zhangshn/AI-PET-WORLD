import * as v24 from '../run-ai-painter-mvp256-dry-v24-training.mjs'
import * as v24Recovery from '../run-ai-painter-mvp256-dry-v24-training-recovery-v2.mjs'
import { publishFileAtomic } from "../lib/atomic-file-publication.mjs"
import fs from 'node:fs'
import os from 'node:os'
import { createImmutableReviewWriter, createVerifiedJsonBindingReader, writeOrVerifyJsonFile } from '../lib/immutable-json-evidence.mjs'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'

const targets = ['decode1-entry-weight-quality', 'ecology-decode1-quality', 'ecology-quality',
  'ecology-failure-capture', 'ecology-terrain-detail-quality', 'object-support-structure-quality']
function declaration(file, name) {
  const tree = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const node = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name)
  assert(node)
  return node.getText(tree).replace('export function', 'function')
}
const helper = declaration('scripts/lib/exclusive-evidence-write.mjs', 'writeExclusiveEvidence')
const writerModule = './ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'
const writerFactory = declaration('scripts/lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs', 'createCpuEvidenceWriter')
function writerBinding(file, source = fs.readFileSync(file, 'utf8')) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const imports = tree.statements.filter(ts.isImportDeclaration)
  const provider = imports.find(node => node.moduleSpecifier.text === writerModule)
  assert(provider?.importClause?.namedBindings && ts.isNamedImports(provider.importClause.namedBindings))
  assert(provider.importClause.namedBindings.elements.some(node => node.name.text === 'createCpuEvidenceWriter' && !node.propertyName))
  const binding = tree.statements.filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations])
    .find(node => ts.isIdentifier(node.name) && node.name.text === 'cpuPersist')
  const call = binding?.initializer
  assert(call && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === 'createCpuEvidenceWriter')
  assert.equal(call.arguments.length, 1)
  const options = call.arguments[0]
  assert(ts.isObjectLiteralExpression(options))
  assert(options.properties.every(ts.isShorthandPropertyAssignment))
  assert.deepEqual(options.properties.map(node => node.name.text).sort(),
    ['inside', 'sha', 'read', 'cpuDiskBytes', 'assertCpuNegativeInputBudget'].sort())
  return 'const ' + binding.getText(tree)
}
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
for (const name of targets) {
  const file = `scripts/lib/ai-painter-${name}-owned-native-v1.mjs`
  const source = writerFactory + ';' + writerBinding(file), budget = declaration(file, 'assertCpuNegativeInputBudget')
  test(`${name}: CPU writer is connected to the shared implementation with unchanged local providers`, () => {
    const actual = fs.readFileSync(file, 'utf8')
    assert.throws(() => writerBinding(file, actual.replace(writerModule, './unrelated-writer.mjs')))
    assert.throws(() => writerBinding(file, actual.replace('cpuPersist=createCpuEvidenceWriter(', 'cpuPersist=unrelatedWriter(')))
    assert.throws(() => writerBinding(file, actual.replace('{inside,sha,read,cpuDiskBytes,assertCpuNegativeInputBudget}', '{inside,sha,read,cpuDiskBytes}')))
    assert.throws(() => writerBinding(file, actual.replace('{inside,sha,read,cpuDiskBytes,assertCpuNegativeInputBudget}', '{inside,sha,read,cpuDiskBytes,assertCpuNegativeInputBudget: otherBudget}')))
  })
  function fixture(failures = [], {disk = 10, maximum = 1024} = {}) {
    const calls = [], errors = new Map(failures.map(s => [s, new Error('fixture:' + s)]))
    const root = path.resolve('private-cpu-evidence'), scope = {root, outputRoot: 'out', layout: {root: 'out/cpu-negative-inputs'}}
    let written
    const stage = name => { calls.push(name); if (errors.has(name)) throw errors.get(name) }
    const io = {
      mkdirSync: () => stage('mkdir'),
      openSync: (file, flags) => { assert.equal(file, path.join(root, 'out/result.json')); assert.equal(flags, 'wx'); stage('open'); return 9 },
      writeFileSync: (fd, data) => { assert.equal(fd, 9); written = Buffer.from(data); stage('write') },
      fsyncSync: fd => { assert.equal(fd, 9); stage('sync') },
      closeSync: fd => { assert.equal(fd, 9); stage('close') },
    }
    const shared = new Function('fs', helper + ';return writeExclusiveEvidence')(io)
    const persist = new Function('assert', 'path', 'fs', 'Buffer', 'inside', 'sha', 'read', 'cpuDiskBytes', 'writeExclusiveEvidence',
      budget + ';' + source + ';return cpuPersist')(assert, path, io, Buffer, (r,p) => path.join(r,p), sha,
      (r,b) => { assert.equal(r, root); assert.equal(b.sha256, sha(written)); stage('readback') },
      s => { assert.equal(s, scope); stage('accounting'); return disk }, shared)
    return {calls, errors, written: () => written, run: (value = {count: 1}, logical = 'out/result.json') => persist(scope, ['out'], maximum, logical, value)}
  }
  for (const failures of [[], ['mkdir'], ['open'], ['write'], ['sync'], ['close'], ['write', 'close'], ['sync', 'close'], ['readback']]) {
    test(`${name}: CPU evidence ${failures.join('+') || 'success'} preserves errors and requires readback`, () => {
      const f = fixture(failures), bytes = Buffer.from('{"count":1}\n')
      let result, failure
      try { result = f.run() } catch (error) { failure = error }
      if (!failures.length) assert.deepEqual(result, {path: 'out/result.json', sha256: sha(bytes)})
      else {
        assert.equal(result, undefined)
        if (failures.length === 1) assert.equal(failure, f.errors.get(failures[0]))
        else { assert(failure instanceof AggregateError); assert.equal(failure.cause, f.errors.get(failures[0])); assert.deepEqual(failure.errors, failures.map(s => f.errors.get(s))) }
      }
      const expected = ['accounting', 'mkdir']
      if (!failures.includes('mkdir')) expected.push('open')
      if (!failures.includes('mkdir') && !failures.includes('open')) {
        expected.push('write'); if (!failures.includes('write')) expected.push('sync'); expected.push('close')
        if (!failures.some(s => ['write','sync','close'].includes(s))) expected.push('readback')
      }
      assert.deepEqual(f.calls, expected)
      if (f.calls.includes('write')) assert.deepEqual(f.written(), bytes)
    })
  }
  test(`${name}: CPU output scope and negative input arena remain excluded before IO`, () => {
    for (const logical of ['outside/result.json', 'out/cpu-negative-inputs/result.json']) {
      const f = fixture(); assert.throws(() => f.run({}, logical)); assert.deepEqual(f.calls, [])
    }
  })
  test(`${name}: CPU aggregate budget and exact boundary remain enforced before creation`, () => {
    const allowed = fixture([], {disk: 10, maximum: 22}); assert.equal(allowed.run().path, 'out/result.json')
    const denied = fixture([], {disk: 11, maximum: 22}); assert.throws(() => denied.run(), /CPU combined output budget/)
    assert.deepEqual(denied.calls, ['accounting'])
  })
  test(`${name}: CPU JSON size limit rejects before accounting or creation`, () => {
    const f = fixture(); assert.throws(() => f.run({text: 'x'.repeat(2097152)}), /single JSON budget/); assert.deepEqual(f.calls, [])
  })
}

const remainingBudgetFactory = declaration('scripts/lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs', 'calculateCpuEvidenceMaximum')
function remainingBudgetBinding(file) {
  const tree = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const provider = tree.statements.filter(ts.isImportDeclaration).find(n => n.moduleSpecifier.text === writerModule)
  assert(provider.importClause.namedBindings.elements.some(n => n.name.text === 'calculateCpuEvidenceMaximum' && !n.propertyName))
  const found = []
  function walk(n) { if (ts.isVariableDeclaration(n) && n.name.getText(tree) === 'cpuEvidenceMaximum') found.push(n); ts.forEachChild(n, walk) }
  walk(tree); assert.equal(found.length, 1)
  const expression = found[0].initializer
  assert(ts.isArrowFunction(expression) && ts.isCallExpression(expression.body))
  assert.equal(expression.body.expression.getText(tree), 'calculateCpuEvidenceMaximum')
  assert.equal(expression.body.arguments.length, 1)
  assert.deepEqual(expression.body.arguments[0].properties.map(n => { assert(ts.isShorthandPropertyAssignment(n)); return n.name.text }),
    ['cpuInputs', 'retainedGuardReleased', 'guardPath', 'guardBytes', 'budget', 'counts', 'OUTER_TERMINAL_BYTES'])
  return expression.getText(tree)
}
for (const name of targets) {
  const file = `scripts/lib/ai-painter-${name}-owned-native-v1.mjs`, expression = remainingBudgetBinding(file)
  function fixture(overrides = {}, failure = null) {
    const state = {cpuInputs: {}, retainedGuardReleased: false, guardPath: 'private/guard', guardBytes: 'bound-guard',
      budget: {outputBytes: 70000}, counts: {stdout: 100, stderr: 200}, OUTER_TERMINAL_BYTES: 65536, ...overrides}
    const calls = [], error = new Error('guard IO failed'), io = {
      lstatSync(file) { calls.push(['stat', file]); if (failure === 'stat') throw error; return {size: 20, isFile: () => failure !== 'directory', isSymbolicLink: () => failure === 'symlink'} },
      readFileSync(file, encoding) { calls.push(['read', file, encoding]); if (failure === 'read') throw error; return failure === 'replaced' ? 'changed' : 'bound-guard' }
    }
    const calculate = new Function('assert', 'fs', remainingBudgetFactory + ';return calculateCpuEvidenceMaximum')(assert, io)
    // These lexical cells represent one adapter invocation, not shared factory state.
    const build = new Function('calculateCpuEvidenceMaximum', 'state',
      'let {cpuInputs,retainedGuardReleased,guardPath,guardBytes,budget,counts,OUTER_TERMINAL_BYTES}=state;const run=' + expression +
      ';return {run,release(){retainedGuardReleased=true},deny(){cpuInputs=null}}')
    return {...build(calculate, state), state, calls, error}
  }
  test(`${name}: live evidence allowance updates streams and budget without cached snapshots`, () => {
    const f = fixture(); assert.equal(f.run(), 4144)
    f.state.counts.stdout += 123; f.state.counts.stderr += 17; assert.equal(f.run(), 4004)
    f.state.budget.outputBytes += 50; assert.equal(f.run(), 4054)
    assert.equal(f.calls.length, 6)
    f.release(); assert.equal(f.run(), 4074); assert.equal(f.calls.length, 6)
    f.deny(); assert.throws(f.run, /CPU-only retained-call evidence accounting/); assert.equal(f.calls.length, 6)
  })
  test(`${name}: released guard avoids filesystem access and separate calls stay isolated`, () => {
    const a = fixture(), b = fixture({retainedGuardReleased: true}, 'stat')
    assert.equal(a.run(), 4144); assert.equal(b.run(), 4164); assert.deepEqual(b.calls, [])
    a.state.counts.stdout += 4000; assert.equal(a.run(), 144); assert.equal(b.run(), 4164)
  })
  test(`${name}: exact zero allowance is accepted and negative/nonintegral/unsafe allowance fails`, () => {
    assert.equal(fixture({budget:{outputBytes:65856}}).run(), 0)
    for (const outputBytes of [65855, 65856.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 100000])
      assert.throws(fixture({budget:{outputBytes}}).run, /retained CPU streams\/guard exhausted evidence budget/)
  })
  for (const failure of ['stat', 'read', 'directory', 'symlink', 'replaced']) {
    test(`${name}: ${failure} guard failure prevents usable allowance`, () => {
      const f = fixture({}, failure)
      if (failure === 'stat' || failure === 'read') assert.throws(f.run, e => e === f.error)
      else assert.throws(f.run, /retained CPU guard must remain ordinary|current CPU guard bytes changed/)
      assert.equal(f.calls.length, ['stat','directory','symlink'].includes(failure) ? 1 : 2)
    })
  }
}

test("interrupted review records can be retried and competing writes preserve the winner", t => {
  const parent = fs.realpathSync(os.tmpdir())
  const root = fs.mkdtempSync(path.join(parent, "review-write-"))
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), parent)
    assert(path.basename(root).startsWith("review-write-"))
    fs.rmSync(root, { recursive: true })
  })
  const write = createImmutableReviewWriter("review", logical => path.join(root, logical))
  const folder = path.join(root, "review")
  fs.mkdirSync(folder)
  const value = { review: "failed_closed" }
  const bytes = Buffer.from(JSON.stringify(value, null, 2) + "\n")
  const originalWrite = fs.writeFileSync
  const interruption = t.mock.method(fs, "writeFileSync", (fd, contents) => {
    originalWrite(fd, Buffer.from(contents).subarray(0, 3))
    throw Object.assign(new Error("test write interruption"), {code: "EIO"})
  })
  assert.throws(() => write("terminal.json", value), /test write interruption/)
  interruption.mock.restore()
  assert.deepEqual(fs.readdirSync(folder), [])

  const link = fs.linkSync
  for (const [name, winner, equal] of [["terminal.json", bytes, true], ["capsule.json", Buffer.from("{}"), false]]) {
    const race = t.mock.method(fs, "linkSync", (from, to) => {
      originalWrite(to, winner, {flag: "wx"})
      link(from, to)
    })
    if (equal) {
      const binding = write(name, value)
      assert.deepEqual(binding, {path: "review/" + name, sha256: sha(bytes)})
      assert.deepEqual(write(name, value), binding)
    } else {
      assert.throws(() => write(name, value), /closure record differs/)
    }
    race.mock.restore()
    assert.deepEqual(fs.readFileSync(path.join(folder, name)), winner)
  }
})

const reconciliationScripts = [
  'reconcile-ai-painter-stage4-v2-qualified-successor-change',
  'reconcile-ai-painter-stage4-v2-readonly-gpu-binding-failure',
  'reconcile-ai-painter-stage4-v2-readonly-gpu-materialization-failure',
  'reconcile-ai-painter-stage4-v2-wddm-resource-boundary',
]
const closureScripts = [
  'adjudicate-ai-painter-stage4-mvp-single-world-256-visual-false-positive',
  'close-ai-painter-stage4-mvp-single-natural-world-256',
]

function privateEvidenceFolder(t) {
  const parent = fs.realpathSync(os.tmpdir())
  const root = fs.mkdtempSync(path.join(parent, 'stage4-evidence-'))
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), parent)
    assert(path.basename(root).startsWith('stage4-evidence-'))
    fs.rmSync(root, { recursive: true })
  })
  return root
}

for (const script of reconciliationScripts) {
  test(script + ' reads each bound JSON payload once', t => {
    const file = 'scripts/' + script + '.mjs'
    const source = fs.readFileSync(file, 'utf8')
    assert.match(source, /import \{ createVerifiedJsonBindingReader \} from "\.\/lib\/immutable-json-evidence\.mjs"/u)
    assert.match(source, /const readBinding = createVerifiedJsonBindingReader\(inside, projectPath\)/u)
    const root = privateEvidenceFolder(t)
    const make = Function('ROOT', 'assert', 'path', 'createVerifiedJsonBindingReader',
      declaration(file, 'inside') + '\n' + declaration(file, 'projectPath') + '\nreturn createVerifiedJsonBindingReader(inside, projectPath)')
    const read = make(root, assert, path, createVerifiedJsonBindingReader)
    const input = path.join(root, 'object.json')
    const bytes = Buffer.from('{"name":"石头"}\r\n')
    fs.writeFileSync(input, bytes)
    const original = fs.readFileSync
    const counter = t.mock.method(fs, 'readFileSync', (...args) => original(...args))
    const expected = sha(bytes)
    assert.deepEqual(read({ path: input, sha256: expected }, 'fixture'), {
      value: { name: '石头' }, binding: { path: 'object.json', sha256: expected, byteSize: bytes.length },
    })
    assert.equal(counter.mock.callCount(), 1)
    assert.throws(() => read({ path: input, sha256: '0'.repeat(64) }, 'fixture'), /fixture SHA-256 mismatch/u)
    assert.throws(() => read({ path: input, sha256: '' }, 'fixture'), /fixture SHA-256 invalid/u)
    assert.throws(() => read({ path: root, sha256: expected }, 'fixture'), /fixture is not a file/u)
    const invalid = Buffer.from('{')
    fs.writeFileSync(input, invalid)
    assert.throws(() => read({ path: 'object.json', sha256: sha(invalid) }, 'fixture'), SyntaxError)
  })
}

for (const script of closureScripts) {
  test(script + ' retries interrupted publication and preserves existing evidence', t => {
    const file = 'scripts/' + script + '.mjs'
    assert.match(fs.readFileSync(file, 'utf8'), /import \{ writeOrVerifyJsonFile \} from "\.\/lib\/immutable-json-evidence\.mjs"/u)
    const root = privateEvidenceFolder(t)
    const make = Function('inside', 'writeOrVerifyJsonFile', declaration(file, 'writeOrVerifyJson') + '\nreturn writeOrVerifyJson')
    const write = make(logical => path.resolve(root, logical), writeOrVerifyJsonFile)
    const logical = 'entry/terminal.json'
    const folder = path.join(root, 'entry')
    const value = { result: 'completed' }
    const original = fs.writeFileSync
    const failure = t.mock.method(fs, 'writeFileSync', (fd, content) => {
      original(fd, Buffer.from(content).subarray(0, 3))
      throw new Error('private interrupted write')
    })
    assert.throws(() => write(logical, value), /private interrupted write/u)
    failure.mock.restore()
    assert.deepEqual(fs.readdirSync(folder), [])
    write(logical, value)
    write(logical, value)
    assert.throws(() => write(logical, { result: 'changed' }), /terminal.json differs/u)
    assert.equal(fs.readFileSync(path.join(root, logical), 'utf8'), JSON.stringify(value, null, 2) + '\n')
  })
}

test('V13 terminal and heartbeat can retry after interrupted publication', t => {
  const file = 'scripts/run-ai-painter-stage4-mvp-v13-stage0-closed-loop.mjs'
  const source = fs.readFileSync(file, 'utf8')
  assert.match(source, /import \{ publishFileAtomic \} from "\.\/lib\/atomic-file-publication\.mjs"/u)
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const programs = tree.statements.filter(ts.isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations])
    .find(item => item.name.getText(tree) === 'PROGRAMS')?.initializer
  assert.ok(programs && ts.isArrayLiteralExpression(programs))
  assert.ok(programs.elements.some(item => ts.isStringLiteral(item) && item.text === 'scripts/lib/atomic-file-publication.mjs'))
  const fns = ['projectFile', 'sha', 'bind', 'writeExclusive', 'updateHeartbeat']
  const create = Function('fs', 'path', 'crypto', 'assert', 'publishFileAtomic',
    fns.map(n => declaration(file, n)).join('\n') + '\nreturn {writeExclusive, updateHeartbeat}')
  const api = create(fs, path, crypto, assert, publishFileAtomic)
  const root = privateEvidenceFolder(t)
  const folder = path.join(root, 'run')
  fs.mkdirSync(folder)
  const heartbeat = path.join(folder, 'heartbeat.json')
  const original = { runId: 'private', processId: process.pid, heartbeatAtUtc: '2000-01-01T00:00:00Z' }
  fs.writeFileSync(heartbeat, JSON.stringify(original))
  const originalWrite = fs.writeFileSync
  const interruption = t.mock.method(fs, 'writeFileSync', (fd, content) => {
    originalWrite(fd, Buffer.from(content).subarray(0, 2))
    throw new Error('interrupted by fixture')
  })
  assert.throws(() => api.writeExclusive(root, 'run/end.json', { ok: true }), /interrupted by fixture/u)
  assert.throws(() => api.updateHeartbeat(root, 'run', 'private'), /interrupted by fixture/u)
  interruption.mock.restore()
  assert.deepEqual(fs.readdirSync(folder), ['heartbeat.json'])
  assert.deepEqual(JSON.parse(fs.readFileSync(heartbeat)), original)
  const binding = api.writeExclusive(root, 'run/end.json', { ok: true })
  assert.equal(binding.sha256, sha(fs.readFileSync(path.join(folder, 'end.json'))))
  assert.throws(() => api.writeExclusive(root, 'run/end.json', { ok: false }))
  assert.throws(() => api.updateHeartbeat(root, 'run', 'other-run'))
  api.updateHeartbeat(root, 'run', 'private')
  assert.notEqual(JSON.parse(fs.readFileSync(heartbeat)).heartbeatAtUtc, original.heartbeatAtUtc)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(folder, 'end.json'))), { ok: true })
})

for (const [label, api] of [['initial', v24], ['recovery', v24Recovery]]) {
  test('V24 ' + label + ' publishes a complete immutable record after storage recovers', t => {
    const root = privateEvidenceFolder(t)
    const logical = 'attempt/terminal.json'
    const value = { outcome: 'recorded', runId: 'private-cpu-test' }
    const write = fs.writeFileSync
    const failure = t.mock.method(fs, 'writeFileSync', (fd, bytes) => {
      write(fd, Buffer.from(bytes).subarray(0, 3))
      throw new Error('interrupted record')
    })
    assert.throws(() => api.writeExclusive(root, logical, value), /interrupted record/u)
    failure.mock.restore()
    assert.deepEqual(fs.readdirSync(path.join(root, 'attempt')), [])
    const binding = api.writeExclusive(root, logical, value)
    const expected = Buffer.from(JSON.stringify(value, null, 2) + '\n')
    assert.deepEqual(binding, { path: logical, sha256: sha(expected) })
    assert.deepEqual(api.readBound(root, binding), expected)
    assert.throws(() => api.writeExclusive(root, logical, { changed: true }), { code: 'EEXIST' })
    assert.deepEqual(api.boundJson(root, binding), value)
    assert.throws(() => api.readBound(root, { ...binding, sha256: '0'.repeat(64) }), /bound evidence changed/u)
    assert.throws(() => api.inside(root, '../terminal.json'), /unsafe project-relative path/u)
    assert.equal(api.REQUIRED_PROGRAMS.executionEvidence, 'scripts/lib/ai-painter-mvp256-dry-v24-execution-evidence.mjs')
    assert.equal(api.REQUIRED_PROGRAMS.atomicPublisher, 'scripts/lib/atomic-file-publication.mjs')
  })
}
