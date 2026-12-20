import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { NATURAL_BOOTSTRAP_CONTRACT, naturalWorldDigest, validateNaturalWorldCreationInput } from '../../lib/real-earth-region-governance.mjs'

// Only the source provider is replaced in the isolated geometry test. The
// generator still uses the real connectivity, hashing and structural logic.
export {
  buildCompleteMapStructuralIdentities, buildIndependentTrainingRegionConnectivity,
  naturalWorldDigest, readNaturalWorldBinding,
} from '../../lib/real-earth-region-governance.mjs'

export const naturalWorldInput = Object.freeze({
  schemaVersion: 'natural-world-bootstrap-input-v1',
  ownerId: 'mvp-natural-owner-001', playerId: 'mvp-natural-player-001', worldId: 'mvp-natural-world-001',
  worldSeed: 'mvp-natural-world-001-seed-v1', regionId: 'mvp-natural-region-001',
  worldProfileId: 'mainland-southeast-asia-tropical-monsoon-natural-home-v1', createdAtUtc: '2026-10-29T07:11:53.915Z',
})

export const measuredInput = Object.freeze({
  path: 'scripts/tests/fixtures/southern-dry-path.json',
  sha256: '518218a523de5a0d2fbd86b6c5c50903c35692434b1cb22bd28b99b5219ab199',
})

// These two repository files must never resolve through a runtime junction.
function checkedJson(root, binding) {
  const file = path.join(fs.realpathSync(root), binding.path)
  assert.equal(fs.realpathSync(file), file, 'redirected geometry test input')
  const info = fs.lstatSync(file)
  assert(info.isFile() && info.nlink === 1 && info.size <= 8192)
  const bytes = fs.readFileSync(file)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), binding.sha256, 'geometry test input SHA mismatch')
  return JSON.parse(bytes)
}

// Captured from qualifyNaturalWorldSources. The local regression compares
// every field with freshly qualified measurements and replays the full map.
export function qualifyNaturalWorldSources({ root, input }) {
  validateNaturalWorldCreationInput(input)
  assert.deepEqual(input, naturalWorldInput)
  const facts = checkedJson(root, measuredInput)
  assert.equal(facts.schemaVersion, 'measured-geometry-test-input-v1')
  assert.deepEqual(facts.contract, NATURAL_BOOTSTRAP_CONTRACT)
  const contract = checkedJson(root, NATURAL_BOOTSTRAP_CONTRACT)
  assert.equal(facts.assignment.measurementWindowId, contract.sourceSelection.candidateId)
  assert.equal(facts.assignment.fingerprints.direct, contract.sourceSelection.measurementFingerprint)
  assert.equal(facts.assignment.monsoonSeason, contract.state.seasonScenario.season)
  assert.equal(facts.sourcePackageIdentity, facts.newSourcePackage.packageId)
  return { ...facts, contract }
}

export function assertMeasuredResult({ geometry, connectivity }) {
  assert.equal(naturalWorldDigest(geometry), '0157cccfd9d76c0248c4619de9dd10c27e5c792986af36322903255e4472026f')
  assert.equal(naturalWorldDigest(connectivity), 'c41e5e21c30772b8bb5ecfec3d053b0a370039fda9550eb6e192f78e935d1068')
}
