import assert from 'node:assert/strict'

export const styleDistanceProgram = 'scripts/lib/ai-assisted-style-distance-attribution.mjs'
const mean = xs => xs.reduce((sum, x) => sum + x, 0) / xs.length

// Allocate each peer's normalized RMS distance before averaging the three
// distances. Pooling squared residuals first would explain a different score.
export function decomposeApprovedStyleDistance(features, fingerprint, audit) {
  const {featureNames, vector} = features
  const model = fingerprint.model
  const scale = model.normalization.scale
  assert.equal(features.featureVersion, model.featureVersion)
  assert.deepEqual(featureNames, model.featureNames)
  assert(featureNames.length > 0 && new Set(featureNames).size === featureNames.length)
  assert.equal(vector.length, featureNames.length)
  assert.equal(scale.length, featureNames.length)
  assert(vector.every(Number.isFinite) && scale.every(v => Number.isFinite(v) && v > 0))
  const ids = audit.metrics.nearestApprovedRecordIds
  assert(Array.isArray(ids) && ids.length === 3 && new Set(ids).size === 3, 'three distinct approved peers required')
  const peers = ids.map(id => {
    const matches = fingerprint.positiveSamples.filter(sample => sample.recordId === id)
    assert.equal(matches.length, 1, 'approved peer identity mismatch')
    const peer = matches[0].features
    assert.equal(peer.featureVersion, features.featureVersion)
    assert.deepEqual(peer.featureNames, featureNames)
    assert(peer.vector.length === vector.length && peer.vector.every(Number.isFinite))
    const squared = vector.map((value, i) => ((value - peer.vector[i]) / scale[i]) ** 2)
    return {values:peer.vector, squared, distance:Math.sqrt(mean(squared))}
  })
  const distance = mean(peers.map(peer => peer.distance))
  assert(Number.isFinite(distance) && Math.abs(distance - audit.metrics.nearestApprovedDistance) <= 0.00000051,
    'contributions do not reproduce the recorded style distance')
  const terms = featureNames.map((_, i) => mean(peers.map(peer =>
    peer.distance === 0 ? 0 : peer.squared[i] / (featureNames.length * peer.distance))))
  assert(Math.abs(terms.reduce((sum, term) => sum + term, 0) - distance) <= 1e-10 * Math.max(1, distance))
  return {distance, terms, peerValues:peers.map(peer => peer.values)}
}
