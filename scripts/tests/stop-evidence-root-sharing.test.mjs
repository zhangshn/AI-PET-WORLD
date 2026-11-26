import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import {createOwnedStopEvidenceRoot} from '../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'

const names = ['decode1-entry-weight-quality', 'ecology-decode1-quality', 'ecology-quality', 'ecology-terrain-detail-quality', 'object-support-structure-quality']
const parse = file => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const tree = parse('scripts/lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs')
const source = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'createOwnedStopEvidenceRoot').getText(tree).replace('export function', 'function')

function fixture(mode) {
  const calls = [], failure = Error('fixture:' + mode), root = path.resolve('private-stop'), output = path.join(root, 'output'), expected = path.join(output, 'operator-stop-control')
  const plan = {outputRoot: 'output', runId: 'run-a', packageId: 'package-a'}, binding = {path: 'package.json', sha256: 'a'.repeat(64)}
  const map = new Map(), original = Object.freeze({key: JSON.stringify([plan.runId, plan.packageId, binding.path, binding.sha256]), dev: 11n, ino: 22n})
  const initial = ['create', 'init-failure', 'initial-stat-failure'].includes(mode)
  if (!initial) map.set(expected, original)
  if (mode === 'run') plan.runId = 'run-b'
  if (mode === 'package') plan.packageId = 'package-b'
  if (mode === 'package-path') binding.path = 'other.json'
  if (mode === 'package-sha') binding.sha256 = 'b'.repeat(64)
  const io = {
    realpathSync(file) {
      calls.push(file === output ? 'resolve-output' : 'resolve-ledger')
      if (mode === 'parent-failure' && file === output) throw failure
      assert(file === output || file === expected)
      return mode === 'realpath-redirect' && file === expected ? path.join(output, 'elsewhere') : file
    },
    lstatSync(file, options) {
      assert.equal(file, expected); assert.deepEqual(options, {bigint: true}); calls.push('stat')
      if (mode === 'initial-stat-failure' || mode === 'stat-failure') throw failure
      return {isDirectory: () => mode !== 'not-directory', isSymbolicLink: () => mode === 'link', dev: mode === 'device' ? 12n : 11n, ino: mode === 'inode' ? 23n : 22n}
    }
  }
  const inside = (r, logical) => { calls.push('inside'); assert.equal(r, root); assert.equal(logical, 'output'); if (mode === 'inside-failure') throw failure; return output }
  const initialize = file => { assert.equal(file, expected); calls.push('initialize'); if (mode === 'init-failure') throw failure }
  const factory = new Function('fs', 'path', 'assert', source + ';return createOwnedStopEvidenceRoot')(io, path, assert)
  return {factory, inside, initialize, map, root, plan, binding, calls, failure, expected, original, initial}
}

for (const name of names) {
  const t = parse(`scripts/lib/ai-painter-${name}-owned-native-v1.mjs`)
  const declaration = t.statements.filter(ts.isVariableStatement).flatMap(n => n.declarationList.declarations).find(n => n.name.getText(t) === 'stopEvidenceRoot')
  assert(declaration)
  const bind = new Function('createOwnedStopEvidenceRoot', 'inside', 'initializeOwnedStopControlEvidence', 'ownedStopLedgers', 'return ' + declaration.initializer.getText(t))
  for (const mode of ['create', 'repeat', 'run', 'package', 'package-path', 'package-sha', 'link', 'not-directory', 'realpath-redirect', 'device', 'inode', 'inside-failure', 'parent-failure', 'stat-failure', 'init-failure', 'initial-stat-failure']) {
    test(`${name}: retained stop directory ${mode}`, () => {
      const f = fixture(mode), resolve = bind(f.factory, f.inside, f.initialize, f.map), invoke = () => resolve(f.root, f.plan, f.binding)
      if (mode === 'create' || mode === 'repeat') {
        assert.equal(invoke(), f.expected)
        assert.equal(f.map.size, 1); assert(Object.isFrozen(f.map.get(f.expected)))
      } else assert.throws(invoke, error => mode.endsWith('failure') ? error === f.failure : error instanceof assert.AssertionError)
      if (f.initial && mode !== 'create') assert.equal(f.map.size, 0)
      if (!f.initial) { assert.equal(f.map.get(f.expected), f.original); assert(!f.calls.includes('initialize')) }
      assert.equal(f.calls.filter(c => c === 'initialize').length, f.initial ? 1 : 0)
    })
  }
}

function privateRoot(t) {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'stop-root-share-'))
  t.after(() => { assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('stop-root-share-')); fs.rmSync(root, {recursive: true}) })
  fs.mkdirSync(path.join(root, 'output'))
  return root
}
test('real directory reuse remains private to one adapter map', t => {
  const root = privateRoot(t), mapA = new Map(), mapB = new Map(), plan = {outputRoot: 'output', runId: 'run-a', packageId: 'package-a'}, binding = {path: 'package.json', sha256: 'a'.repeat(64)}
  const make = ownedStopLedgers => createOwnedStopEvidenceRoot({inside: path.join, initializeOwnedStopControlEvidence: file => fs.mkdirSync(file), ownedStopLedgers})
  const resolveA = make(mapA), resolveB = make(mapB), target = resolveA(root, plan, binding)
  assert.equal(resolveA(root, plan, binding), target)
  assert.throws(() => resolveB(root, plan, binding), {code: 'EEXIST'})
  assert.equal(mapB.size, 0); assert.equal(mapA.size, 1)
  assert.throws(() => resolveA(root, {...plan, runId: 'run-b'}, binding), /package changed/)
})
test('real directory replacement cannot inherit the pinned directory identity', t => {
  const root = privateRoot(t), ownedStopLedgers = new Map(), plan = {outputRoot: 'output', runId: 'run', packageId: 'package'}, binding = {path: 'package.json', sha256: 'a'.repeat(64)}
  const resolve = createOwnedStopEvidenceRoot({inside: path.join, initializeOwnedStopControlEvidence: file => fs.mkdirSync(file), ownedStopLedgers}), target = resolve(root, plan, binding), saved = path.join(root, 'original-ledger')
  assert(target.startsWith(root + path.sep)); assert(saved.startsWith(root + path.sep))
  fs.renameSync(target, saved); fs.mkdirSync(target)
  assert.throws(() => resolve(root, plan, binding), assert.AssertionError)
  assert(fs.existsSync(saved)); assert(fs.existsSync(target)); assert.equal(ownedStopLedgers.size, 1)
})
test('partial initialization failure leaves evidence but no retained ownership', t => {
  const root = privateRoot(t), ownedStopLedgers = new Map(), failure = Error('private initialization failed'), plan = {outputRoot: 'output', runId: 'run', packageId: 'package'}
  let attempts = 0
  const resolve = createOwnedStopEvidenceRoot({inside: path.join, initializeOwnedStopControlEvidence: file => { attempts++; fs.mkdirSync(file); throw failure }, ownedStopLedgers})
  assert.throws(() => resolve(root, plan, {path: 'package.json', sha256: 'a'.repeat(64)}), error => error === failure)
  assert.equal(attempts, 1); assert.equal(ownedStopLedgers.size, 0); assert(fs.existsSync(path.join(root, 'output/operator-stop-control')))
})
