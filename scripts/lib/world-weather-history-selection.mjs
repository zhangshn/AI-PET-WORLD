import assert from 'node:assert/strict'
import {baselineDigest} from './natural-world-baseline-proof.mjs'

const coreFields = ['identity','eventId','businessKey','cursor','eventKind','fromTick','toTick','fromStateVersion',
  'toStateVersion','interval','previousEventSha256','domainAfterSha256','reasonRefs']

// The caller authenticates the Store, receipts and original events before selection.
export function weatherHistoryQuery(identity, limits, originals, committedEvent) {
  const first = originals[0]
  const events = originals.map(originalEvent => {
    const content = {projectionVersion:'world-evolution-history-projection-v1', origin:'world_lived_event',
      ...Object.fromEntries(coreFields.map(key => [key, originalEvent[key]]))}
    return {originalEvent, content, projectionSha256:baselineDigest(content)}
  })
  return {identity, limits, events,
    startAnchor:{cursor:first.cursor-1, tick:first.fromTick, stateVersion:first.fromStateVersion,
      logicalEndUtc:first.interval.logicalStartUtc, eventSha256:first.previousEventSha256},
    committedHead:{cursor:committedEvent.cursor, tick:committedEvent.toTick, stateVersion:committedEvent.toStateVersion,
      logicalEndUtc:committedEvent.interval.logicalEndUtc, eventSha256:committedEvent.eventSha256}}
}

// Inspect exactly what the recorded predecessor policy can read at the live head.
// A maintenance commit is part of the event chain but supplies no daily observation.
export function inspectWeatherMemory({validate, policy, policyRef, input, weatherEvents, currentEvent}) {
  const {selectorId, summaryMode, maxEvents, maxBytes, minimumContextEvents} = policy.historyPolicy
  assert.equal(selectorId, 'seven-completed-daily-rows')
  assert.equal(summaryMode, 'none')
  const limits = {maxEvents,maxBytes,minimumContextEvents}
  assert.deepEqual(weatherEvents.map(e => e.eventSha256), input.history.map(r => r.eventSha256))
  const chain = [...weatherEvents]
  if (currentEvent.eventSha256 !== chain.at(-1).eventSha256) {
    assert.equal(currentEvent.eventKind, 'maintenance')
    chain.push(currentEvent)
  }
  const check = events => validate(weatherHistoryQuery(input.identity, limits, events, currentEvent))
  let wholeWindow = 'within_budget', selection
  try {
    selection = check(chain)
  } catch (error) {
    if (error.message === 'world_history_invalid:event_budget') wholeWindow = 'exceeds_event_budget'
    else if (error.message === 'world_history_invalid:byte_budget') wholeWindow = 'exceeds_byte_budget'
    else throw error
    // Only shorten the oldest end. Never skip an interior event to make room.
    for (let n = Math.min(maxEvents, chain.length); n >= Math.max(1, minimumContextEvents); n--) {
      try { selection = check(chain.slice(-n)); break }
      catch (suffixError) { if (suffixError.message !== 'world_history_invalid:byte_budget') throw suffixError }
    }
  }
  const selected = selection?.events.map(({originalEvent:e,projectionSha256}) => ({
    kind:e.eventKind, tick:e.toTick, cursor:e.cursor, businessKey:e.businessKey, eventSha256:e.eventSha256, projectionSha256,
  })) ?? []
  const keys = new Set(selected.map(e => e.eventSha256))
  const selectedWeatherDays = input.history.filter(row => keys.has(row.eventSha256)).map(row => row.tick)
  const missingWeatherDays = input.history.filter(row => !keys.has(row.eventSha256)).map(row => row.tick)
  return {policyRef, selectorId, summaryMode, limits, requiredWeatherDays:input.history.map(r => r.tick),
    requiredEventCount:chain.length, wholeWindow, selected, selectedWeatherDays, missingWeatherDays,
    suffix:selection ? {status:selection.status, start:selection.startAnchor, head:selection.committedHead,
      inputBytes:selection.inputBytes, contentSha256:selection.contentSha256} : null,
    completeWeatherContext:wholeWindow === 'within_budget' && selection?.status === 'chain_matches_supplied_anchors' && missingWeatherDays.length === 0}
}
