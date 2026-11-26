import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {resolveWritableProjectPath} from './ai-painter-autonomous-package-validation-v1.mjs'

// One invocation owns one directory. Never clear a previous invocation's output.
export async function withCompiledGameMapModules(action, {root = process.cwd()} = {}) {
  assert.equal(typeof action, 'function')
  root = fs.realpathSync(root)
  const parentLogical = '.runtime/game-map-module-compilation'
  const parent = resolveWritableProjectPath(root, parentLogical)
  fs.mkdirSync(parent, {recursive: true})
  resolveWritableProjectPath(root, parentLogical)
  const realParent = fs.realpathSync(parent)
  const directory = fs.mkdtempSync(path.join(realParent, 'run-'))
  const identity = fs.lstatSync(directory, {bigint: true})
  const verify = () => {
    resolveWritableProjectPath(root, parentLogical)
    assert.equal(fs.realpathSync(parent), realParent, 'compile parent changed')
    assert.equal(path.dirname(directory), realParent, 'compile directory escaped')
    const current = fs.lstatSync(directory, {bigint: true})
    assert(current.isDirectory() && !current.isSymbolicLink(), 'compile directory redirected')
    assert.equal(current.dev, identity.dev, 'compile directory device changed')
    assert.equal(current.ino, identity.ino, 'compile directory identity changed')
    assert.equal(fs.realpathSync(directory), directory, 'compile real directory changed')
  }
  try {
    const sourceDir = 'src/world/game-map-frame'
    const sourceFiles = fs.readdirSync(path.join(root, sourceDir))
      .filter(file => file.endsWith('.ts')).map(file => `${sourceDir}/${file}`)
    assert(sourceFiles.length > 0, 'game map source files missing')
    verify()
    const compile = spawnSync(process.execPath, [
      'node_modules/typescript/bin/tsc', ...sourceFiles, '--outDir', directory,
      '--module', 'commonjs', '--target', 'es2020', '--moduleResolution', 'node',
      '--skipLibCheck', '--esModuleInterop', '--strict', '--noEmit', 'false',
      '--allowJs', '--lib', 'esnext', '--rootDir', '.',
    ], {cwd: root, stdio: 'inherit', windowsHide: true})
    if (compile.error || compile.status !== 0) {
      throw new Error('game_map_frame_compile_failed', {cause: compile.error ?? {
        exitCode: compile.status, signal: compile.signal,
      }})
    }
    verify()
    // Keep project-relative JS helpers beside emitted TS. Dependencies resolve
    // through the deployment's real node_modules even when .runtime is mounted.
    fs.symlinkSync(fs.realpathSync(path.join(root, 'node_modules')),
      path.join(directory, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
    const result = await action(path.join(directory, 'src/world/game-map-frame'))
    verify()
    // Both the absolute parent and this invocation's directory identity were checked.
    fs.rmSync(directory, {recursive: true})
    return result
  } catch (cause) {
    // Failed output is evidence; leave it available and identify its exact location.
    throw new Error(`${cause instanceof Error ? cause.message : String(cause)}; compile evidence: ${directory}`, {cause})
  }
}
