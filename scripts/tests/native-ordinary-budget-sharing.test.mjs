import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import {createNativeOrdinaryBudget, createVerifiedNativeOrdinaryBudget, withOutputBudget, write} from '../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'
import * as decode from '../lib/ai-painter-ecology-decode1-quality-owned-native-v1.mjs'
import * as capture from '../lib/ai-painter-ecology-failure-capture-owned-native-v1.mjs'
import * as ecology from '../lib/ai-painter-ecology-quality-owned-native-v1.mjs'
import * as terrain from '../lib/ai-painter-ecology-terrain-detail-quality-owned-native-v1.mjs'
import * as entry from '../lib/ai-painter-decode1-entry-weight-quality-owned-native-v1.mjs'
import * as object from '../lib/ai-painter-object-support-structure-quality-owned-native-v1.mjs'

const names = ['ecology-decode1-quality', 'ecology-failure-capture', 'ecology-quality', 'ecology-terrain-detail-quality', 'decode1-entry-weight-quality', 'object-support-structure-quality']
const modes = ['normal', 'ordinary-lower', 'ordinary-higher', 'ordinary-zero', 'missing-ordinary', 'null-ordinary', 'cpu', 'foreign-scope', 'no-streams', 'no-guard', 'guard-released', 'guard-missing', 'unsafe-stream', 'negative-stream', 'fractional-stream', 'too-many-roots', 'stale-cleanup', 'guard-stat-failure', 'sidecar-failure', 'budget-failure', 'action-failure']
const parse = file => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const tree = parse('scripts/lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs')
const source = ['createNativeOrdinaryBudget', 'createVerifiedNativeOrdinaryBudget'].map(name => tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name).getText(tree).replace('export function', 'function')).join('\n')

function fixture(mode, rejectIdentity = false) {
  const trace = [], failure = Error('fixture:' + mode), root = '/private-ordinary-fixture'
  const receipt = {outputAccountingRoots: ['out'], budget: {outputBytes: 100000, ordinaryOutputLimitBytes: 90000}, streamBytes: {stdout: 100, stderr: 200}, guard: {state: 'retained', path: '/guard'}}
  if (mode === 'ordinary-lower') receipt.budget.ordinaryOutputLimitBytes = 80000
  if (mode === 'ordinary-higher') receipt.budget.ordinaryOutputLimitBytes = 120000
  if (mode === 'ordinary-zero') receipt.budget.ordinaryOutputLimitBytes = 0
  if (mode === 'missing-ordinary') delete receipt.budget.ordinaryOutputLimitBytes
  if (mode === 'null-ordinary') receipt.budget.ordinaryOutputLimitBytes = null
  if (mode === 'no-streams') delete receipt.streamBytes
  if (mode === 'no-guard') delete receipt.guard
  if (mode === 'guard-released') receipt.guard.state = 'released'
  if (mode === 'unsafe-stream') receipt.streamBytes.stdout = Number.MAX_SAFE_INTEGER + 1
  if (mode === 'negative-stream') receipt.streamBytes.stdout = -1
  if (mode === 'fractional-stream') receipt.streamBytes.stderr = 0.5
  if (mode === 'too-many-roots') receipt.outputAccountingRoots = Array(33).fill('out')
  const cpuScopes = new WeakMap(), scope = {registryKeeper: {closedSidecarDebitBytes() { trace.push('sidecar'); if (mode === 'sidecar-failure') throw failure; return 700 }}}
  if (['cpu', 'stale-cleanup', 'sidecar-failure'].includes(mode)) cpuScopes.set(receipt, scope)
  if (mode === 'foreign-scope') cpuScopes.set({}, scope)
  const io = {
    existsSync(file) { assert.equal(file, '/guard'); trace.push('guard-exists'); return mode !== 'guard-missing' },
    statSync(file) { assert.equal(file, '/guard'); trace.push('guard-stat'); if (mode === 'guard-stat-failure') throw failure; return {size: 50} }
  }
  const deps = {
    cpuScopes, CPU_LINK_RESERVE_BYTES: 3000,
    verifyLiveReceiptForBudget(r, value) { assert.equal(r, root); assert.equal(value, receipt); trace.push('verify'); if (rejectIdentity) throw failure },
    hasLiveCpuFixtureCleanup(value) { assert.equal(value, receipt); trace.push('cleanup'); return mode !== 'stale-cleanup' },
    async withOutputBudget(options, action) { trace.push(['budget', options]); assert(options.maximum > options.reserveBytes); if (mode === 'budget-failure') throw failure; return action() }
  }
  const action = () => { trace.push('action'); if (mode === 'action-failure') throw failure; return 'written' }
  return {io, deps, root, receipt, action, trace, failure}
}

for (const [index, name] of names.entries()) {
  const verified = index >= 4, t = parse(`scripts/lib/ai-painter-${name}-owned-native-v1.mjs`)
  const declaration = t.statements.filter(ts.isVariableStatement).flatMap(n => n.declarationList.declarations).find(n => n.name.getText(t) === 'withNativeOrdinaryBudget')
  assert(declaration)
  const factoryName = verified ? 'createVerifiedNativeOrdinaryBudget' : 'createNativeOrdinaryBudget'
  const keys = ['cpuScopes', 'hasLiveCpuFixtureCleanup', 'CPU_LINK_RESERVE_BYTES', 'withOutputBudget', 'verifyLiveReceiptForBudget']
  const bind = new Function(factoryName, ...keys, 'return ' + declaration.initializer.getText(t))
  for (const mode of modes) test(`${name}: ordinary budget ${mode}`, async () => {
    const f = fixture(mode), factory = new Function('fs', 'assert', source + ';return ' + factoryName)(f.io, assert), run = bind(factory, ...keys.map(k => f.deps[k]))
    const rejected = mode === 'ordinary-zero' || modes.indexOf(mode) >= modes.indexOf('unsafe-stream')
    if (rejected) await assert.rejects(() => run(f.root, f.receipt, f.action), error => mode.endsWith('failure') ? error === f.failure : error instanceof assert.AssertionError)
    else {
      assert.equal(await run(f.root, f.receipt, f.action), 'written')
      const ceiling = mode === 'ordinary-lower' ? 80000 : ['ordinary-higher', 'missing-ordinary', 'null-ordinary'].includes(mode) ? 100000 : 90000
      const streams = mode === 'no-streams' ? 0 : 300, guard = ['no-guard', 'guard-released', 'guard-missing'].includes(mode) ? 0 : 50, cpu = mode === 'cpu' ? 3700 : 0
      assert.deepEqual(f.trace.find(row => Array.isArray(row))[1], {projectRoot: f.root, roots: f.receipt.outputAccountingRoots, maximum: ceiling - streams - guard - cpu, reserveBytes: 65536})
      assert.equal(f.trace.includes('cleanup'), mode === 'cpu'); assert.equal(f.trace.includes('sidecar'), mode === 'cpu')
    }
    assert.equal(f.trace.includes('action'), !rejected || mode === 'action-failure')
    assert.equal(f.trace.includes('verify'), verified)
    if (verified) assert.equal(f.trace[0], 'verify')
  })
  if (verified) test(`${name}: identity failure prevents accounting`, async () => {
    const f = fixture('normal', true), factory = new Function('fs', 'assert', source + ';return ' + factoryName)(f.io, assert), run = bind(factory, ...keys.map(k => f.deps[k]))
    await assert.rejects(() => run(f.root, f.receipt, f.action), error => error === f.failure)
    assert.deepEqual(f.trace, ['verify'])
  })
  test(`${name}: production export rejects invalid receipt`, async () => {
    await assert.rejects(() => [decode, capture, ecology, terrain, entry, object][index].withNativeOrdinaryBudget('.', {outputAccountingRoots: null}, () => assert.fail('must not execute')), error => verified ? /same live native call required/.test(error.message) : error instanceof assert.AssertionError)
  })
}

for (const verified of [false, true]) test(`real writer preserves terminal space at exact ordinary boundary; verified=${verified}`, async t => {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'ordinary-budget-'))
  t.after(() => { assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('ordinary-budget-')); fs.rmSync(root, {recursive: true}) })
  fs.mkdirSync(path.join(root, 'out')); fs.writeFileSync(path.join(root, 'out/existing.bin'), Buffer.alloc(20)); fs.writeFileSync(path.join(root, 'guard'), Buffer.alloc(7))
  const receipt = {outputAccountingRoots: ['out'], streamBytes: {stdout: 11, stderr: 19}, guard: {state: 'retained', path: path.join(root, 'guard')}, budget: {outputBytes: 200000, ordinaryOutputLimitBytes: 65656}}
  const cpuScopes = new WeakMap(); cpuScopes.set(receipt, {registryKeeper: {closedSidecarDebitBytes: () => 23}})
  let valid = true, verifications = 0, actions = 0
  const deps = {cpuScopes, hasLiveCpuFixtureCleanup: () => true, CPU_LINK_RESERVE_BYTES: 29, withOutputBudget, verifyLiveReceiptForBudget: (r, value) => { assert.equal(r, root); assert.equal(value, receipt); verifications++; assert(valid, 'receipt expired') }}
  const run = (verified ? createVerifiedNativeOrdinaryBudget : createNativeOrdinaryBudget)(deps)
  await run(root, receipt, () => { actions++; write(root, 'out/exact.bin', Buffer.alloc(11)) })
  assert.equal(fs.statSync(path.join(root, 'out/exact.bin')).size, 11)
  await assert.rejects(() => run(root, receipt, () => { actions++; write(root, 'out/overflow.bin', Buffer.alloc(1)) }), /total output reserve/)
  assert(!fs.existsSync(path.join(root, 'out/overflow.bin')))
  assert.equal(fs.readFileSync(path.join(root, 'out/existing.bin')).length, 20)
  if (verified) { valid = false; await assert.rejects(() => run(root, receipt, () => { actions++ }), /receipt expired/); assert.equal(verifications, 3) }
  assert.equal(actions, 2)
})
