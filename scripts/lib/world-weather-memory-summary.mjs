import assert from 'node:assert/strict'
import {featureSha} from './world-initialized-evolution.mjs'

// Only the service handoff authenticates the Store, output files, receipts and
// any maintenance between the final weather observation and the current head.
export function summarizeVerifiedWeather(handoff, recipe) {
  const {current, predecessor, hypotheticalWindow, evidence, identity} = handoff
  const {history, fieldOrder, units, before, head, historyValueSha256} = hypotheticalWindow.firstInput
  assert.deepEqual(hypotheticalWindow.firstInput.identity, identity)
  assert.equal(current.fileSha256, evidence.store.sha256)
  assert.equal(before.fileSha256, current.fileSha256)
  assert.equal(head.eventSha256, current.eventSha256)
  assert.equal(evidence.committedEventSha256, current.eventSha256)
  assert.equal(history.length, recipe.days)
  assert.deepEqual(fieldOrder, recipe.fields)
  assert.deepEqual(units, recipe.units)
  assert.equal(new Set(history.map(row => row.eventSha256)).size, history.length)
  for (const [index, row] of history.entries()) {
    assert.equal(row.tick, current.tick - history.length + index + 1)
    if (index) assert.equal(row.logicalStartUtc, history[index-1].logicalEndUtc)
  }
  const last = history.at(-1)
  assert.equal(last.fileSha256, predecessor.finalCommit.fileSha256)
  assert.equal(last.eventSha256, predecessor.finalCommit.eventSha256)
  const valueDigest = featureSha(history.map(row => row.values))
  assert.equal(valueDigest, historyValueSha256)
  assert.equal(valueDigest, current.historyValueSha256)
  return {schemaVersion:'natural-world-weather-memory-v1', identity, summarizerRef:recipe.summarizerRef,
    sourceValidationRef:recipe.sourceValidationRef, sourcePolicy:handoff.predecessorMemory.policyRef,
    current:{tick:current.tick, stateVersion:current.stateVersion, eventCursor:current.eventCursor,
      store:evidence.store, businessKey:current.businessKey, eventSha256:current.eventSha256, receiptSha256:evidence.receiptSha256},
    finalWeatherEventSha256:last.eventSha256, fieldOrder, units, rows:history,
    historyValueSha256:valueDigest}
}
