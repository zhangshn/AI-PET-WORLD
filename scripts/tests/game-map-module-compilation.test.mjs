import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import childProcess from 'node:child_process'
import {createRequire, syncBuiltinESMExports} from 'node:module'
import {withCompiledGameMapModules} from '../lib/game-map-module-compilation.mjs'

function fixture(t, {realCompiler = false, source = 'export const answer: number = 42;'} = {}) {
  const parent = fs.realpathSync(os.tmpdir())
  const root = fs.mkdtempSync(path.join(parent, 'game-map-compiler-'))
  t.after(() => {
    assert.equal(path.dirname(root), parent)
    assert.equal(fs.realpathSync(root), root)
    assert(!fs.lstatSync(root).isSymbolicLink())
    assert(path.basename(root).startsWith('game-map-compiler-'))
    fs.rmSync(root, {recursive: true})
  })
  const sourceDir = path.join(root, 'src/world/game-map-frame')
  fs.mkdirSync(sourceDir, {recursive: true})
  fs.writeFileSync(path.join(sourceDir, 'example.ts'), source)
  const legacy = path.join(root, '.runtime/check-game-map-frame-current-pipeline')
  fs.mkdirSync(legacy, {recursive: true})
  fs.writeFileSync(path.join(legacy, 'old-evidence.txt'), 'retain me')
  if (realCompiler) {
    fs.symlinkSync(path.resolve('node_modules'), path.join(root, 'node_modules'), 'junction')
  } else {
    const compiler = path.join(root, 'node_modules/typescript/bin/tsc')
    fs.mkdirSync(path.dirname(compiler), {recursive: true})
    fs.writeFileSync(compiler, "const fs=require('fs'),path=require('path'); const out=process.argv[process.argv.indexOf('--outDir')+1]; const target=path.join(out,'src/world/game-map-frame');fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(target,'example.js'),'exports.answer=42');")
  }
  return {root, legacy, runs: path.join(root, '.runtime/game-map-module-compilation')}
}

test('a composite frame run cannot index its private ledger in a different runtime catalog', t => {
  const privateRun = fixture(t), shared = fixture(t)
  const command = path.resolve('scripts/write-current-game-map-composite-runtime-frame.mjs')
  const registered = path.join(shared.root, 'hot', 'runtime')
  fs.mkdirSync(registered, {recursive: true})
  const run = (dataRoot, cwd = privateRun.root) => childProcess.spawnSync(process.execPath, [command], {
    cwd, env: {...process.env, AI_PET_WORLD_DATA_ROOT: dataRoot},
    encoding: 'utf8', windowsHide: true,
  })
  const refused = run(shared.root)
  assert.equal(refused.error, undefined)
  assert.equal(refused.status, 1)
  assert.match(refused.stderr, /game_map_catalog_runtime_mismatch/)
  assert.equal(fs.existsSync(path.join(shared.root, 'catalog')), false)
  const ledger = path.join(privateRun.root, '.runtime', 'ai-painter', 'training-process-ledger', 'events.jsonl')
  assert.equal(fs.existsSync(ledger), false)
  const privateData = path.join(privateRun.root, 'private-data')
  const isolated = run(privateData)
  assert.equal(isolated.error, undefined)
  const report = JSON.parse(isolated.stdout)
  assert.equal(report.ok, false)
  assert.equal(report.ledgerWriteError, undefined)
  assert(fs.existsSync(ledger))
  assert(fs.existsSync(path.join(privateData, 'catalog', 'ai-pet-world-catalog.sqlite')))
  assert.equal(fs.existsSync(path.join(shared.root, 'catalog')), false)
  const mounted = fs.mkdtempSync(path.join(privateRun.root, 'mounted-'))
  fs.symlinkSync(registered, path.join(mounted, '.runtime'), process.platform === 'win32' ? 'junction' : 'dir')
  const valid = run(shared.root, mounted)
  assert.equal(valid.error, undefined)
  assert.equal(JSON.parse(valid.stdout).ledgerWriteError, undefined)
  assert(fs.existsSync(path.join(registered, 'ai-painter', 'training-process-ledger', 'events.jsonl')))
})

test('real TypeScript compile remains usable until callback resolves, then cleans only its own output', async t => {
  const f = fixture(t, {realCompiler: true}); let directory
  const value = await withCompiledGameMapModules(async output => {
    directory = output
    await Promise.resolve()
    return createRequire(import.meta.url)(path.join(output, 'example.js')).answer
  }, f)
  assert.equal(value, 42)
  assert(!fs.existsSync(directory))
  assert.equal(fs.readFileSync(path.join(f.legacy, 'old-evidence.txt'), 'utf8'), 'retain me')
  assert.equal(JSON.parse(fs.readFileSync('node_modules/typescript/package.json', 'utf8')).name, 'typescript')
})

test('real type error retains partial compiler output and never calls the consumer', async t => {
  const f = fixture(t, {realCompiler: true, source: 'export const answer: number = "invalid";'})
  let called = false
  await assert.rejects(withCompiledGameMapModules(() => { called = true }, f), /game_map_frame_compile_failed; compile evidence:/u)
  assert.equal(called, false)
  const runs = fs.readdirSync(f.runs)
  assert.equal(runs.length, 1)
  assert(fs.existsSync(path.join(f.runs, runs[0], 'src/world/game-map-frame/example.js')))
})

test('overlapping consumers get different outputs and completing one leaves the other intact', async t => {
  const f = fixture(t); let finishFirst, finishSecond, firstDir, secondDir
  const first = withCompiledGameMapModules(output => {
    firstDir = output
    fs.writeFileSync(path.join(output, 'first.txt'), 'first')
    return new Promise(resolve => { finishFirst = resolve })
  }, f)
  const second = withCompiledGameMapModules(output => {
    secondDir = output
    assert.notEqual(output, firstDir)
    assert(fs.existsSync(path.join(firstDir, 'first.txt')))
    return new Promise(resolve => { finishSecond = resolve })
  }, f)
  finishFirst('first result')
  assert.equal(await first, 'first result')
  assert(fs.existsSync(path.join(secondDir, 'example.js')))
  finishSecond('second result')
  assert.equal(await second, 'second result')
  assert.deepEqual(fs.readdirSync(f.runs), [])
})

test('consumer failure preserves original cause and its compiled evidence', async t => {
  const f = fixture(t), cause = Object.freeze(new Error('consumer failed')); let directory
  await assert.rejects(withCompiledGameMapModules(output => {
    directory = output; throw cause
  }, f), error => error.cause === cause && error.message.includes(path.resolve(directory, '../../..')))
  assert(fs.existsSync(path.join(directory, 'example.js')))
})

for (const replace of ['directory', 'parent']) {
  test('replaced compile ' + replace + ' is not recursively removed', async t => {
    const f = fixture(t), outside = path.join(f.root, 'unrelated')
    fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, 'keep.txt'), 'untouched')
    let moved
    await assert.rejects(withCompiledGameMapModules(output => {
      const target = replace === 'directory' ? path.resolve(output, '../../..') : f.runs
      moved = target + '-original'
      fs.renameSync(target, moved)
      fs.symlinkSync(outside, target, 'junction')
    }, f), /compile (?:directory redirected|parent changed)/u)
    assert.equal(fs.readFileSync(path.join(outside, 'keep.txt'), 'utf8'), 'untouched')
    assert(fs.existsSync(moved))
  })
}

test('an unregistered external compile parent is refused before any output is created', async t => {
  const f = fixture(t), other = fixture(t)
  fs.symlinkSync(other.root, f.runs, 'junction')
  const before = fs.readdirSync(other.root)
  await assert.rejects(withCompiledGameMapModules(() => assert.fail('consumer must not run'), f), /escapes permitted roots/u)
  assert.deepEqual(fs.readdirSync(other.root), before)
})

test('missing source set fails without calling a compiler or a consumer', async t => {
  const f = fixture(t)
  fs.unlinkSync(path.join(f.root, 'src/world/game-map-frame/example.ts'))
  await assert.rejects(withCompiledGameMapModules(() => assert.fail('consumer must not run'), f), /game map source files missing/u)
  assert.equal(fs.readdirSync(f.runs).length, 1)
})

test('spawn failure remains the cause of the retained compile failure', async t => {
  const f = fixture(t), cause = new Error('cannot start compiler')
  const original = childProcess.spawnSync
  childProcess.spawnSync = () => ({status: null, error: cause})
  syncBuiltinESMExports()
  try {
    await assert.rejects(withCompiledGameMapModules(() => assert.fail('consumer must not run'), f), error => error.cause.cause === cause)
  } finally { childProcess.spawnSync = original; syncBuiltinESMExports() }
  assert.equal(fs.readdirSync(f.runs).length, 1)
})

test('actual project-relative JS helper and AggregateError compile and load without changing source layout', async t => {
  const f = fixture(t, {realCompiler: true, source: 'import {value} from "../../../scripts/lib/value.mjs"; export const answer = new AggregateError([], String(value)).message;'})
  fs.mkdirSync(path.join(f.root, 'scripts/lib'), {recursive: true})
  fs.writeFileSync(path.join(f.root, 'scripts/lib/value.mjs'), 'export const value = 42;')
  assert.equal(await withCompiledGameMapModules(output => createRequire(import.meta.url)(path.join(output, 'example.js')).answer, f), '42')
})

test('cleanup failure reports the original cleanup cause and retains the owned directory', async t => {
  const f = fixture(t), original = fs.rmSync, cause = new Error('cleanup denied'); let directory
  try {
    await assert.rejects(withCompiledGameMapModules(output => {
      directory = path.resolve(output, '../../..')
      fs.rmSync = target => { assert.equal(target, directory); throw cause }
    }, f), error => error.cause === cause && error.message.includes(directory))
  } finally { fs.rmSync = original }
  assert(fs.existsSync(directory))
})
