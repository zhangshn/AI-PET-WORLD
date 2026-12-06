import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import childProcess, {spawnSync} from 'node:child_process'
import {syncBuiltinESMExports} from 'node:module'
import {coldRunsRoot} from '../../lib/ai-pet-world-storage.mjs'

// The immutable record names its Windows interpreter. Parse that one recorded
// path with the issuing platform's syntax while running CPU-only fixtures.
export function useFrozenPolicyPathSyntax(t, policy) {
  if (process.platform === 'win32') return
  const interpreter = policy.nodeInterpreter.path
  assert.match(interpreter, /^[A-Za-z]:[\\/]/u)
  const hostIsAbsolute = path.isAbsolute
  t.mock.method(path, 'isAbsolute', file =>
    file === interpreter ? path.win32.isAbsolute(file) : hostIsAbsolute(file))
}

// Frozen hosts select a Windows interpreter. The fixture runs their original
// AST program with the host Python, without provisioning a qualification host.
export function useFixtureAstInterpreter(t, root) {
  const frozen = path.join(root, 'ml/ai-painter/.venv/Scripts/python.exe')
  if (fs.existsSync(frozen)) return
  const system = process.platform === 'win32' ? 'python' : 'python3'
  const run = childProcess.execFileSync
  const mock = t.mock.method(childProcess, 'execFileSync', (executable, args, options) => {
    if (executable !== frozen) return run(executable, args, options)
    assert.deepEqual(args.slice(0, 2), ['-B', '-c'])
    assert.equal(args.length, 3)
    assert(args[2].startsWith('import ast,json,'))
    return run(system, args, options)
  })
  syncBuiltinESMExports()
  t.after(() => {
    mock.mock.restore()
    syncBuiltinESMExports()
  })
}

// Historical test bytes only: never import, execute, restore, or grant eligibility.
export const canonicalFixtureIdentity = Object.freeze({
  path: 'scripts/lib/real-earth-region-governance.mjs',
  commit: 'f2851528e84816aae6fbb42a88ef4769c7c5a803',
  sha256: 'c4ae942c1f44a60fad1650f02c9dccb0f780472638693e7146fbbe9a2dc85af1',
  bytes: 30949,
})
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
export const canonicalFixtureArchiveDirectory = `frozen-qualification-canonical-${canonicalFixtureIdentity.sha256}`

export function readQualificationCanonicalFixture(projectRoot, binding, {coldRoot = coldRunsRoot} = {}) {
  assert.equal(binding.path, canonicalFixtureIdentity.path, 'unknown canonical fixture path')
  assert.equal(binding.sha256, canonicalFixtureIdentity.sha256, 'unknown canonical fixture identity')
  const archiveRoot = path.resolve(coldRoot, canonicalFixtureArchiveDirectory)
  const archived = path.join(archiveRoot, canonicalFixtureIdentity.path)
  const stat = fs.lstatSync(archived, {throwIfNoEntry: false})
  let bytes, origin
  if (stat) {
    assert(stat.isFile() && !stat.isSymbolicLink() && stat.size === canonicalFixtureIdentity.bytes, 'invalid canonical fixture archive')
    const relative = path.relative(fs.realpathSync(coldRoot), fs.realpathSync(archived))
    assert(relative && !relative.startsWith('..') && !path.isAbsolute(relative), 'canonical fixture escapes cold storage')
    bytes = fs.readFileSync(archived)
    origin = 'cold_archive'
  } else {
    const result = spawnSync('git', ['-C', path.resolve(projectRoot), 'show', `${canonicalFixtureIdentity.commit}:${canonicalFixtureIdentity.path}`], {
      windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024,
      env: {...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0'},
    })
    assert(!result.error && result.status === 0, 'frozen canonical fixture unavailable in local Git; no network recovery')
    bytes = result.stdout
    origin = 'local_git'
  }
  assert.equal(bytes.length, canonicalFixtureIdentity.bytes, 'canonical fixture length mismatch')
  assert.equal(digest(bytes), canonicalFixtureIdentity.sha256, 'canonical fixture SHA mismatch')
  return {bytes, origin, sha256: canonicalFixtureIdentity.sha256}
}
