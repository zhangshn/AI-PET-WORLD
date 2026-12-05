import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'

test('retired dashboard has no executable route and current shared APIs remain registered', () => {
  const result = spawnSync(process.execPath, ['scripts/check-ai-painter-progress-retirement.mjs'], {
    cwd: process.cwd(), windowsHide: true, encoding: 'utf8', timeout: 10000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
})
