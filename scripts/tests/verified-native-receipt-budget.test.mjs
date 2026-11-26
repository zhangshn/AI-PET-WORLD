import fs from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import {createVerifiedNativeReceiptBudget} from '../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'
import * as entry from '../lib/ai-painter-decode1-entry-weight-quality-owned-native-v1.mjs'
import * as object from '../lib/ai-painter-object-support-structure-quality-owned-native-v1.mjs'

const names = ['decode1-entry-weight-quality', 'object-support-structure-quality']
for (const [index, name] of names.entries()) {
  const file = `scripts/lib/ai-painter-${name}-owned-native-v1.mjs`, tree = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
  const declaration = tree.statements.filter(ts.isVariableStatement).flatMap(n => n.declarationList.declarations).find(n => n.name.getText(tree) === 'withNativeReceiptBudget')
  assert(declaration)
  const keys = ['verifyLiveReceiptForBudget', 'cpuScopes', 'hasLiveCpuFixtureCleanup', 'CPU_LINK_RESERVE_BYTES', 'OUTER_TERMINAL_BYTES', 'inside', 'directoryBytes', 'withOutputBudget']
  const bind = new Function('createVerifiedNativeReceiptBudget', ...keys, 'return ' + declaration.initializer.getText(tree))
  function fixture(mode) {
    const trace = [], failure = Error('failure:' + mode), root = '/private-verified-fixture'
    let valid = true
    const receipt = {budget: {outputBytes: 1000, terminalReserveBytes: 100}, streamBytes: {stdout: 20, stderr: 30}}
    Object.defineProperty(receipt, 'outputAccountingRoots', {get() { trace.push('accounting-read'); return mode === 'invalid-roots' ? null : ['out'] }})
    if (mode === 'invalid-stream') receipt.streamBytes.stdout = -1
    const cpuScopes = new WeakMap()
    if (mode === 'cleanup') cpuScopes.set(receipt, {registryKeeper: {closedSidecarDebitBytes: () => 11}})
    const deps = {
      verifyLiveReceiptForBudget(r, value) { assert.equal(r, root); assert.equal(value, receipt); trace.push('verify'); if (mode === 'verify-error' || !valid) throw failure },
      cpuScopes, hasLiveCpuFixtureCleanup: () => { trace.push('cleanup'); return false },
      CPU_LINK_RESERVE_BYTES: 50, OUTER_TERMINAL_BYTES: 70,
      inside(r, file) { trace.push('inside'); return r + '/' + file },
      directoryBytes() { trace.push('directory'); return 13 },
      async withOutputBudget(options, action) { trace.push('budget'); assert.equal(options.maximum, 83); if (mode === 'budget-error') throw failure; return action() }
    }
    const action = () => { trace.push('action'); if (mode === 'action-error') throw failure; return 'saved' }
    return {run: bind(createVerifiedNativeReceiptBudget, ...keys.map(k => deps[k])), deps, root, receipt, trace, failure, action, revoke: () => { valid = false }}
  }
  for (const mode of ['success', 'verify-error', 'invalid-roots', 'invalid-stream', 'cleanup', 'budget-error', 'action-error']) test(`${name}: mandatory verifier ${mode}`, async () => {
    const f = fixture(mode), invoke = () => f.run(f.root, f.receipt, f.action)
    if (mode === 'success') assert.equal(await invoke(), 'saved')
    else await assert.rejects(invoke, error => mode.endsWith('error') ? error === f.failure : error instanceof assert.AssertionError)
    assert.equal(f.trace[0], 'verify')
    assert.equal(f.trace.includes('action'), mode === 'success' || mode === 'action-error')
    if (mode === 'verify-error') assert.deepEqual(f.trace, ['verify'])
  })
  test(`${name}: live verification cannot be cached across calls`, async () => {
    const f = fixture('success')
    assert.equal(await f.run(f.root, f.receipt, f.action), 'saved')
    const boundary = f.trace.length
    f.revoke()
    await assert.rejects(() => f.run(f.root, f.receipt, f.action), error => error === f.failure)
    assert.deepEqual(f.trace.slice(boundary), ['verify'])
  })
  test(`${name}: missing verifier fails before any accounting access`, async () => {
    const f = fixture('success'), run = createVerifiedNativeReceiptBudget({...f.deps, verifyLiveReceiptForBudget: undefined})
    await assert.rejects(() => run(f.root, f.receipt, f.action), TypeError)
    assert.deepEqual(f.trace, [])
  })
  test(`${name}: production export rejects fabricated live receipt`, async () => {
    let reads = 0, actions = 0
    const receipt = {get outputAccountingRoots() { reads++; throw Error('must not read unverified receipt') }}
    await assert.rejects(() => [entry, object][index].withNativeReceiptBudget('.', receipt, () => { actions++ }), /same live native call required/)
    assert.equal(reads, 0); assert.equal(actions, 0)
  })
}
