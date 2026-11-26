import fs from 'node:fs'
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
