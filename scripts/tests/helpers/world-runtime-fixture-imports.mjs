import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {isRelocatedCommittedWorldPath} from '../../lib/natural-world-store-relocation.mjs'

const allowedBuiltins = new Map([
  ['node:crypto', crypto],
  ['node:os', os],
  ['node:path', path],
])

export function createWorldRuntimeFixtureRequire({ privateRoot, guarded, inside, load }) {
  return function fixtureRequire(id) {
    if (id === '../../../scripts/lib/runtime-working-directory.mjs') {
      return { runtimeWorkingDirectory: () => privateRoot, resolveRuntimePath: path.resolve }
    }
    if (id === '../../../scripts/lib/natural-world-store-relocation.mjs') return {isRelocatedCommittedWorldPath}
    if (id === 'node:fs/promises') return guarded
    if (id === 'node:fs') {
      return {
        existsSync(file) {
          inside(file)
          return fs.existsSync(file)
        },
      }
    }
    if (id.startsWith('./')) return load(id.slice(2))
    assert(allowedBuiltins.has(id), 'unexpected dependency ' + id)
    return allowedBuiltins.get(id)
  }
}
