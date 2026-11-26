import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import {createNativeReceiptBudget} from '../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'
import * as decode1 from '../lib/ai-painter-ecology-decode1-quality-owned-native-v1.mjs'
import * as capture from '../lib/ai-painter-ecology-failure-capture-owned-native-v1.mjs'
import * as ecology from '../lib/ai-painter-ecology-quality-owned-native-v1.mjs'
import * as terrain from '../lib/ai-painter-ecology-terrain-detail-quality-owned-native-v1.mjs'

const names = ['ecology-decode1-quality', 'ecology-failure-capture', 'ecology-quality', 'ecology-terrain-detail-quality']
const parse = file => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const tree = parse('scripts/lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs')
const factorySource = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'createNativeReceiptBudget').getText(tree).replace('export function', 'function')
// The initializer is evaluated with the actual adapter's dependency names below.
const modes = ['normal', 'fallback', 'cpu', 'cpu-fallback', 'foreign-scope', 'no-streams', 'no-guard', 'missing-file', 'clamped', 'stale-cleanup', 'negative-stream', 'fractional-stream', 'too-many-roots', 'too-many-files', 'directory-file', 'link-file', 'stat-failure', 'sidecar-failure', 'inside-failure', 'directory-failure', 'budget-failure', 'action-failure']

function fixture(mode) {
  const trace = [], failure = Error('fixture:' + mode), root = '/private-receipt-fixture'
  const receipt = {outputAccountingRoots: ['out'], budget: {outputBytes: mode === 'clamped' ? 2500 : 100000, terminalReserveBytes: 4000}, streamBytes: {stdout: 100, stderr: 200}, guard: {state: 'retained', path: '/guard'}}
  const files = ['receipt.json'], cpuScopes = new WeakMap()
  if (mode === 'fallback' || mode === 'cpu-fallback') delete receipt.budget.terminalReserveBytes
  if (mode === 'no-streams') delete receipt.streamBytes
  if (mode === 'no-guard') delete receipt.guard
  if (mode === 'negative-stream') receipt.streamBytes.stdout = -1
  if (mode === 'fractional-stream') receipt.streamBytes.stderr = 0.5
  if (mode === 'too-many-roots') receipt.outputAccountingRoots = Array(33).fill('out')
  if (mode === 'too-many-files') files.push('second.json', 'third.json')
  const scope = {registryKeeper: {closedSidecarDebitBytes() { trace.push('sidecar'); if (mode === 'sidecar-failure') throw failure; return 700 }}}
  if (['cpu', 'cpu-fallback', 'stale-cleanup', 'sidecar-failure'].includes(mode)) cpuScopes.set(receipt, scope)
  if (mode === 'foreign-scope') cpuScopes.set({}, scope)
  const io = {
    existsSync(file) { trace.push(['exists', file]); return !(mode === 'missing-file' && file.endsWith('receipt.json')) },
    statSync(file) { trace.push(['guard-stat', file]); if (mode === 'stat-failure') throw failure; return {size: 50} },
    lstatSync(file) { trace.push(['file-stat', file]); return {size: 40, isFile: () => mode !== 'directory-file', isSymbolicLink: () => mode === 'link-file'} }
  }
  const deps = {
    cpuScopes,
    hasLiveCpuFixtureCleanup(value) { assert.equal(value, receipt); trace.push('cleanup'); return mode !== 'stale-cleanup' },
    CPU_LINK_RESERVE_BYTES: 3000, OUTER_TERMINAL_BYTES: 2000,
    inside(r, file) { assert.equal(r, root); trace.push(['inside', file]); if (mode === 'inside-failure') throw failure; return r + '/' + file },
    directoryBytes(file) { trace.push(['directory', file]); if (mode === 'directory-failure') throw failure; return 1000 },
    async withOutputBudget(options, action) { trace.push(['budget', options]); if (mode === 'budget-failure') throw failure; return action() }
  }
  const action = async () => { trace.push('action'); if (mode === 'action-failure') throw failure; return 'written' }
  return {io, deps, root, receipt, files, action, trace, failure}
}

for (const name of names) {
  const t = parse(`scripts/lib/ai-painter-${name}-owned-native-v1.mjs`)
  const declaration = t.statements.filter(ts.isVariableStatement).flatMap(n => n.declarationList.declarations).find(n => n.name.getText(t) === 'withNativeReceiptBudget')
  assert(declaration)
  const parameters = ['cpuScopes', 'hasLiveCpuFixtureCleanup', 'CPU_LINK_RESERVE_BYTES', 'OUTER_TERMINAL_BYTES', 'inside', 'directoryBytes', 'withOutputBudget']
  const bind = new Function('createNativeReceiptBudget', ...parameters, 'return ' + declaration.initializer.getText(t))
  for (const mode of modes) test(`${name}: receipt accounting ${mode}`, async () => {
    const f = fixture(mode), factory = new Function('fs', 'assert', factorySource + ';return createNativeReceiptBudget')(f.io, assert)
    const run = bind(factory, ...parameters.map(k => f.deps[k])), invoke = () => run(f.root, f.receipt, f.action, f.files)
    const rejected = modes.indexOf(mode) >= modes.indexOf('stale-cleanup')
    if (rejected) {
      await assert.rejects(invoke, error => mode.endsWith('failure') ? error === f.failure : error instanceof assert.AssertionError)
      assert.equal(f.trace.includes('action'), mode === 'action-failure')
    } else {
      assert.equal(await invoke(), 'written')
      const options = f.trace.find(row => Array.isArray(row) && row[0] === 'budget')[1]
      const maximum = f.receipt.budget.outputBytes - (mode === 'no-streams' ? 0 : 300) - (mode === 'no-guard' ? 0 : 50) - (mode.startsWith('cpu') ? 3700 : 0)
      const fallback = mode.endsWith('fallback')
      assert.deepEqual(options, {projectRoot: f.root, roots: f.receipt.outputAccountingRoots, files: f.files, maximum: fallback ? maximum : Math.min(maximum, 1000 + (mode === 'missing-file' ? 0 : 40) + 2000), reserveBytes: fallback ? 65536 : 0})
      assert.equal(f.trace.filter(row => Array.isArray(row) && row[0] === 'directory').length, fallback ? 0 : 1)
      assert.equal(f.trace.includes('cleanup'), mode.startsWith('cpu'))
      assert.equal(f.trace.includes('sidecar'), mode.startsWith('cpu'))
    }
  })
}

test('real terminal files charge exact bytes and scopes remain isolated', async t => {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'receipt-budget-share-'))
  t.after(() => { assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('receipt-budget-share-')); fs.rmSync(root, {recursive: true}) })
  fs.mkdirSync(path.join(root, 'out')); fs.writeFileSync(path.join(root, 'out/data.bin'), Buffer.alloc(17)); fs.writeFileSync(path.join(root, 'terminal.json'), Buffer.alloc(13)); fs.writeFileSync(path.join(root, 'guard'), Buffer.alloc(7))
  const receipt = {outputAccountingRoots: ['out'], streamBytes: {stdout: 11, stderr: 19}, guard: {state: 'retained', path: path.join(root, 'guard')}, budget: {outputBytes: 200, terminalReserveBytes: 1}}
  const scopes = new WeakMap(); scopes.set(receipt, {registryKeeper: {closedSidecarDebitBytes: () => 23}})
  const make = cpuScopes => createNativeReceiptBudget({cpuScopes, hasLiveCpuFixtureCleanup: () => true, CPU_LINK_RESERVE_BYTES: 29, OUTER_TERMINAL_BYTES: 1000, inside: path.join, directoryBytes: dir => fs.readdirSync(dir).reduce((n, file) => n + fs.statSync(path.join(dir, file)).size, 0), withOutputBudget: async (options, action) => ({options, value: await action()})})
  const runA = make(scopes), runB = make(new WeakMap())
  assert.equal((await runA(root, receipt, () => 'a', ['terminal.json'])).options.maximum, 111)
  assert.equal((await runB(root, receipt, () => 'b', ['terminal.json'])).options.maximum, 163)
  await assert.rejects(() => runA(root, receipt, () => assert.fail('directory accepted'), ['out']), /explicit terminal file must be regular/)
})

for (const [index, name] of names.entries()) test(`${name}: production export remains callable`, async () => {
  const adapter = [decode1, capture, ecology, terrain][index]
  assert.equal(typeof adapter.withNativeReceiptBudget, 'function')
  await assert.rejects(() => adapter.withNativeReceiptBudget('.', {outputAccountingRoots: null}, () => assert.fail('invalid receipt reached action')), assert.AssertionError)
})
