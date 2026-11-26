import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'
import {createCpuOutputByteCounter} from '../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'

const names = ['decode1-entry-weight-quality', 'ecology-decode1-quality', 'ecology-failure-capture', 'ecology-quality', 'ecology-terrain-detail-quality', 'object-support-structure-quality']
const parse = file => ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const helperTree = parse('scripts/lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs')
const helper = helperTree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'createCpuOutputByteCounter').getText(helperTree).replace('export function', 'function')

function fixture(mode) {
  const calls = [], failure = Error('fixture:' + mode)
  const act = name => { calls.push(name); if (mode === name) throw failure }
  const scope = {root: '/private', outputRoot: 'out', requestBinding: {kind: 'request'}, declarationBinding: {kind: 'declaration'}, layout: {root: 'out/arena'}, inspector: {scan() { act('scan'); return {totalBytes: 100} }}, registryKeeper: {closedSidecarDebitBytes() { act('sidecar'); return 17 }}}
  if (mode === 'no-keeper') delete scope.registryKeeper
  const io = {
    readdirSync(p, options) { assert.equal(p, '/private/out'); assert.deepEqual(options, {withFileTypes: true}); act('list'); return ['arena', 'file', 'directory'].map(name => ({name})) },
    lstatSync(p) { const name = p.split('/').at(-1); assert.notEqual(name, 'arena'); act('stat:' + name); return {isSymbolicLink: () => mode === 'link', isDirectory: () => name === 'directory' && mode !== 'unsupported', isFile: () => name === 'file' && mode !== 'unsupported', size: 7} }
  }
  const dependencies = {
    read(root, binding) { assert.equal(root, scope.root); act(binding.kind) },
    inside(root, logical) { assert.equal(root, scope.root); act('path:' + logical); return root + '/' + logical },
    directoryBytes(p) { act('directory:' + p); if (p === '/private/out/directory') return 11; assert.equal(p, '/private/extra'); return 13 },
    inputError(logical, message) { assert.equal(logical, 'out/file'); act(message); return failure }
  }
  const factory = new Function('fs', helper + ';return createCpuOutputByteCounter')(io)
  return {calls, failure, scope, dependencies, factory, roots: mode === 'empty-roots' ? [] : ['out', 'extra']}
}

for (const name of names) {
  const tree = parse(`scripts/lib/ai-painter-${name}-owned-native-v1.mjs`)
  const binding = tree.statements.filter(ts.isVariableStatement).flatMap(n => n.declarationList.declarations).find(n => n.name.getText(tree) === 'cpuDiskBytes')
  assert(binding)
  const initialize = new Function('createCpuOutputByteCounter', 'read', 'inside', 'directoryBytes', 'inputError', 'return ' + binding.initializer.getText(tree))
  for (const mode of ['ok', 'no-keeper', 'empty-roots', 'request', 'declaration', 'scan', 'path:out', 'list', 'stat:file', 'stat:directory', 'directory:/private/out/directory', 'path:extra', 'directory:/private/extra', 'sidecar', 'link', 'unsupported']) {
    test(`${name}: shared CPU byte accounting ${mode}`, () => {
      const f = fixture(mode), d = f.dependencies, counter = initialize(f.factory, d.read, d.inside, d.directoryBytes, d.inputError)
      const run = () => counter(f.scope, f.roots)
      if (['ok', 'no-keeper', 'empty-roots'].includes(mode)) assert.equal(run(), mode === 'no-keeper' ? 131 : mode === 'empty-roots' ? 117 : 148)
      else assert.throws(run, error => error === f.failure)
      assert(!f.calls.some(call => call.includes('path:out/arena') || call.includes('directory:/private/out/arena')))
      assert.deepEqual(f.calls.slice(0, Math.min(3, f.calls.length)), ['request', 'declaration', 'scan'].slice(0, Math.min(3, f.calls.length)))
      if (mode === 'link') assert(f.calls.includes('ordinary output link refused'))
      if (mode === 'unsupported') assert(f.calls.includes('unsupported ordinary output type'))
      if (['request', 'declaration', 'scan'].includes(mode)) assert(!f.calls.includes('list'))
    })
  }
}

test('real private accounting includes the arena exactly once and counts closed sidecar debit', t => {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'cpu-byte-counter-'))
  t.after(() => { assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('cpu-byte-counter-')); fs.rmSync(root, {recursive: true}) })
  for (const directory of ['out/arena', 'out/nested', 'extra']) fs.mkdirSync(path.join(root, directory), {recursive: true})
  for (const [file, size] of [['request', 3], ['declaration', 4], ['out/arena/payload', 100], ['out/result', 7], ['out/nested/data', 11], ['extra/log', 13]]) fs.writeFileSync(path.join(root, file), Buffer.alloc(size), {flag: 'wx'})
  function directoryBytes(p) { return fs.readdirSync(p).reduce((total, name) => { const file = path.join(p, name), s = fs.lstatSync(file); assert(!s.isSymbolicLink()); return total + (s.isDirectory() ? directoryBytes(file) : s.size) }, 0) }
  const readOrder = [], scope = {root, outputRoot: 'out', requestBinding: 'request', declarationBinding: 'declaration', layout: {root: 'out/arena'}, inspector: {scan: () => ({totalBytes: directoryBytes(path.join(root, 'out/arena')) + 48 * 1024})}, registryKeeper: {closedSidecarDebitBytes: () => 17}}
  const counter = createCpuOutputByteCounter({read: (r, name) => { readOrder.push(name); return fs.readFileSync(path.join(r, name)) }, inside: (r, logical) => path.join(r, logical), directoryBytes, inputError: (p, message) => Error(p + ':' + message)})
  assert.equal(counter(scope, ['out', 'extra']), 48 * 1024 + 148)
  assert.deepEqual(readOrder, ['request', 'declaration'])
  scope.registryKeeper.closedSidecarDebitBytes = () => 31
  assert.equal(counter(scope, ['out', 'extra']), 48 * 1024 + 162)
})
