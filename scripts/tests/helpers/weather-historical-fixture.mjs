// Immutable inputs for historical reader tests. Archived programs are never executed.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { coldRunsRoot } from '../../lib/ai-pet-world-storage.mjs'

const DIRECTORY = 'weather-history-fixture-20261123'
const MANIFEST_SHA = '48b5ab4327c28ebb683e7d3063e23ccf19bc4a26ad3bd4c79e9636d2a2c03677'
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

export function createHistoricalWeatherFixture() {
  const archive = fs.realpathSync(path.join(coldRunsRoot, DIRECTORY))
  const raw = fs.readFileSync(path.join(archive, 'manifest.json'))
  assert(raw.length <= 256 * 1024, 'historical weather manifest size')
  assert.equal(digest(raw), MANIFEST_SHA, 'historical weather manifest identity')
  const manifest = JSON.parse(raw)
  assert.equal(manifest.schemaVersion, 'historical-weather-test-input-v1')
  assert.equal(manifest.testOnly, true)
  assert.equal(manifest.sourceExecutionAllowed, false)
  assert(manifest.files.length <= 512 && manifest.totalBytes <= 16 * 1024 * 1024)
  const parent = fs.realpathSync.native(os.tmpdir())
  const root = fs.mkdtempSync(path.join(parent, 'wh-'))
  const dispose = () => {
    assert.equal(path.dirname(fs.realpathSync(root)), parent)
    assert(path.basename(root).startsWith('wh-'))
    assert.equal(fs.realpathSync(root), root)
    fs.rmSync(root, { recursive: true })
  }
  try {
    let totalBytes = 0
    const seen = new Set()
    for (const ref of manifest.files) {
      assert(typeof ref.path === 'string' && !ref.path.includes('\\') && !ref.path.includes(':'))
      assert(ref.path.split('/').every(p => p && p !== '.' && p !== '..'))
      assert(!seen.has(ref.path), 'duplicate historical weather input')
      seen.add(ref.path)
      const source = path.resolve(archive, ref.path), destination = path.resolve(root, ref.path)
      assert(source.startsWith(archive + path.sep) && destination.startsWith(root + path.sep))
      assert.equal(fs.realpathSync(source), source, 'linked historical weather input')
      const stat = fs.lstatSync(source)
      assert(stat.isFile() && stat.nlink === 1 && stat.size === ref.bytes && stat.size <= 8 * 1024 * 1024)
      const bytes = fs.readFileSync(source)
      assert.equal(bytes.length, ref.bytes)
      assert.equal(digest(bytes), ref.sha256, 'historical weather input identity: ' + ref.path)
      totalBytes += bytes.length
      assert(totalBytes <= manifest.totalBytes)
      fs.mkdirSync(path.dirname(destination), { recursive: true })
      fs.writeFileSync(destination, bytes, { flag: 'wx' })
    }
    assert.equal(totalBytes, manifest.totalBytes)
    return { root, dispose }
  } catch (error) {
    try { dispose() } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'historical weather fixture setup and cleanup failed', { cause: error })
    }
    throw error
  }
}
