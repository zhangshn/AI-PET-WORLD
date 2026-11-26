import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { DIAGNOSTIC_BUDGET_SOURCE, createDiagnosticProcessRunner } from '../lib/diagnostic-shadow-budget.mjs'

const file = new URL('../lib/diagnostic-shadow-budget.mjs', import.meta.url)
const runChild = createDiagnosticProcessRunner({ timeoutMs: 10000, maxOutputBytes: 1024 })

test('diagnostic child inherits CPU settings and reports both output streams', async () => {
  const root = process.cwd()
  const script = 'process.stdout.write(JSON.stringify([process.cwd(),process.env.CUDA_VISIBLE_DEVICES,process.env.PYTHONPATH]));process.stderr.write("record")'
  const { stdout, stderr } = await runChild(root, process.execPath, ['-e', script])
  assert.deepEqual(JSON.parse(stdout), [root, '', ['ml/ai-painter/src','ml/ai-painter/scripts'].map(p => path.join(root, p)).join(path.delimiter)])
  assert.equal(stderr, 'record')
})

test('diagnostic child reports output overflow, deadline and nonzero exit separately', async () => {
  const run = (script, timeout) => runChild(process.cwd(), process.execPath, ['-e', script], timeout)
  await assert.rejects(run('process.stdout.write("x".repeat(2048))'), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' })
  await assert.rejects(run('setTimeout(() => {}, 2000)', 25), error => error.killed === true)
  await assert.rejects(run('process.stderr.write("fixture");process.exitCode=7'), error => error.code === 7 && error.stderr === 'fixture')
})

const tree = ts.createSourceFile(file.pathname, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const declaration = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'remainingDiagnosticMilliseconds')
assert.ok(declaration)
const load = new Function('fs', 'path', 'assert', 'Date',
  `${declaration.getText(tree).replace('export function', 'function')};return remainingDiagnosticMilliseconds`)

function fixture({ elapsed = 1000, seconds = 10, startId = 'run', startedAtUtc,
  entries = [{ name: 'one.json', size: 10, file: true }], fault } = {}) {
  const now = Date.parse('2026-01-01T00:00:00Z'), error = new Error('private IO failure'), calls = []
  const context = { projectRoot: 'private-root', outputRoot: '.runtime/private-run' }
  const request = { identity: 'run', limits: { wallSeconds: seconds, maxOutputMiB: 1 } }
  const io = {
    readFileSync(p) {
      calls.push(['read', p]); if (fault === 'read') throw error
      return JSON.stringify({ runId: startId, startedAtUtc: startedAtUtc ?? new Date(now - elapsed).toISOString() })
    },
    readdirSync(p, options) {
      calls.push(['directory', p]); assert.deepEqual(options, { withFileTypes: true })
      if (fault === 'directory') throw error
      return entries.map(e => ({ name: e.name, isFile: () => e.file }))
    },
    statSync(p) {
      calls.push(['stat', p]); if (fault === 'stat') throw error
      return { size: entries.find(e => e.name === path.basename(p)).size }
    },
  }
  const projectFile = (root, relative) => {
    assert.equal(root, context.projectRoot); calls.push(['resolve', relative])
    if (fault === 'path') throw error
    return path.join('private-physical-root', relative)
  }
  const run = load(io, path, assert, { now: () => now, parse: Date.parse })
  return { check: () => run(context, request, projectFile), calls, error }
}

for (const [elapsed, seconds, expected] of [[1000, 10, 9000], [0, 10, 10000], [0, 0.0015, 1], [9999, 10, 1]]) {
  test(`budget returns remaining milliseconds ${expected} without changing its limit`, () => {
    assert.equal(fixture({ elapsed, seconds }).check(), expected)
  })
}

for (const elapsed of [10000, 10001]) {
  test(`deadline at or beyond ${elapsed}ms fails before output enumeration`, () => {
    const f = fixture({ elapsed })
    assert.throws(f.check, /diagnostic wall-time budget exceeded/)
    assert(!f.calls.some(c => c[0] === 'directory'))
  })
}

for (const options of [{ elapsed: -1 }, { startedAtUtc: 'invalid-clock' }]) {
  test(`invalid run clock ${JSON.stringify(options)} is rejected`, () => {
    assert.throws(fixture(options).check, /invalid run clock/)
  })
}

test('another run identity cannot reuse a started timestamp', () => {
  const f = fixture({ startId: 'other-run' })
  assert.throws(f.check)
  assert(!f.calls.some(c => c[0] === 'directory'))
})

for (const [size, allowed] of [[1048576, true], [1048577, false]]) {
  test(`output bound ${size} bytes keeps the exact existing 1MiB threshold`, () => {
    const f = fixture({ entries: [{ name: 'file', size, file: true }] })
    if (allowed) assert.equal(f.check(), 9000)
    else assert.throws(f.check, /diagnostic output budget exceeded/)
  })
}

test('counts multiple direct files; directory entries retain the existing nonrecursive scope', () => {
  const f = fixture({ entries: [{ name: 'first', size: 600000, file: true },
    { name: 'second', size: 600000, file: true }, { name: 'directory', size: 0, file: false }] })
  assert.throws(f.check, /diagnostic output budget exceeded/)
  assert.equal(f.calls.filter(c => c[0] === 'stat').length, 2)
})

for (const fault of ['path', 'read', 'directory', 'stat']) {
  test(`budget preserves ${fault} errors`, () => {
    const f = fixture({ fault })
    assert.throws(f.check, error => error === f.error)
  })
}

for (const name of ['diagnostic', 'endpoint-gradient', 'paired-sampling', 'periodic-layer', 'rgb-composition', 'training-result']) {
  test(`${name}: existing callback and limits are delegated; helper is included in source receipts`, () => {
    const file = new URL(`../lib/ai-painter-${name}-shadow-v1.mjs`, import.meta.url)
    const source = fs.readFileSync(file, 'utf8'), ast = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true)
    const entry = ast.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'remainingMilliseconds')
    const context = {}, request = {}, callback = () => {}, calls = []
    const invoke = new Function('remainingDiagnosticMilliseconds', 'projectFile',
      `${entry.getText(ast)};return remainingMilliseconds`)((...args) => { calls.push(args); return 123 }, callback)
    assert.equal(invoke(context, request), 123)
    assert.deepEqual(calls, [[context, request, callback]])
    const lists = []
    function visit(n) {
      if (ts.isVariableDeclaration(n) && n.name.getText(ast) === 'files' && ts.isArrayLiteralExpression(n.initializer)) lists.push(n.initializer)
      ts.forEachChild(n, visit)
    }
    visit(ast)
    assert.equal(lists.length, 1)
    assert.equal(lists[0].elements.filter(e => e.getText(ast) === 'DIAGNOSTIC_BUDGET_SOURCE').length, 1)
    assert.equal(DIAGNOSTIC_BUDGET_SOURCE, 'scripts/lib/diagnostic-shadow-budget.mjs')
    assert(source.includes('from "./diagnostic-shadow-budget.mjs"'))
  })
}
