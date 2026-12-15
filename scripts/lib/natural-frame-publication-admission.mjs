import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import path from 'node:path'
import sharp from 'sharp'
import {currentSpatialChannels} from './natural-world-current-model-input.mjs'
import {assembleNaturalCurrentFrame} from '../../src/world/game-map-frame/natural-current-frame.mjs'
import {writeImmutableBytes} from './geospatial-source-bytes.mjs'
import {resolveWritableProjectPath} from './ai-painter-autonomous-package-validation-v1.mjs'
import {inspectCapabilityScopeAdmission} from './ai-painter-capability-scope-admission.mjs'
import {readCurrentNaturalFrameCandidate} from './natural-current-frame-source.mjs'
import {readNaturalFrameAudit} from './natural-current-frame-review.mjs'
import {assertNaturalObjectCrops} from './natural-object-foreground-readback.mjs'
import {auditStyleFeatures, extractStyleFeatures} from './ai-assisted-style-fingerprint.mjs'
import {pathChannelIds, reviewCurrentRegionPath} from './natural-current-path-review.mjs'
import {auditAiAssistedConditionAlignment} from './ai-assisted-condition-alignment.mjs'
import {auditAiAssistedProfessionalAesthetic} from './ai-assisted-professional-aesthetic.mjs'
import {createEvolutionInputReader} from './natural-world-evolution-input.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')

// Preserve the auditor's original program identity, which selects historical sealed reports.
function readPublicationAudit(frame) {
  const report = readNaturalFrameAudit(frame)
  if (!report) return null
  const {snapshot, sources} = frame
  assert.deepEqual([report.worldId, report.tick, report.stateVersion, report.eventCursor],
    [snapshot.identity.worldId, snapshot.tick, snapshot.stateVersion, snapshot.eventCursor])
  for (const name of ['store', 'descriptor', 'image', 'candidate']) assert.deepEqual(report.sources[name], sources[name])
  const directory = path.posix.dirname(report.reportPath)
  assert.equal(path.posix.basename(report.reportPath), 'report.json')
  assert.equal(path.posix.basename(path.posix.dirname(directory)), frame.token)
  assert.match(path.posix.basename(directory), /^[0-9a-f]{64}$/)
  const reader = createEvolutionInputReader(process.cwd())
  const bytes = reader.read(report.reportPath)
  assert.deepEqual(JSON.parse(bytes), report)
  const binding = {path:report.reportPath, sha256:sha(bytes), bytes:bytes.length}
  const seal = JSON.parse(reader.read(directory + '/seal.json', 65536))
  assert.equal(seal.schema, 'current-natural-frame-audit-seal-v1')
  assert.equal(seal.token, frame.token)
  assert.deepEqual(seal.image, sources.image, 'sealed image binding changed')
  assert.deepEqual(seal.descriptor, sources.descriptor, 'sealed descriptor binding changed')
  assert.deepEqual(seal.report, binding)
  return {report, binding}
}

function readBound(reader, ref, limit) {
  const bytes = reader.read(ref.path, limit)
  assert.equal(sha(bytes), ref.sha256, 'publication evidence changed: ' + ref.path)
  if (ref.bytes !== undefined) assert.equal(bytes.length, ref.bytes)
  return bytes
}

// These are the two diagnostic sources used by the sealed v1 reviewer.
// Resolve the registered paths first. A receipt cannot nominate another file.
function checkObjectQualification(reader, measurements) {
  const {diagnosticQualification, independentExtentCohort} = measurements
  assert.equal(diagnosticQualification.path,
    '.runtime/ai-painter/controller-repair-reviews/natural-object-discrimination-208-20261103/delivery.json')
  assert.equal(independentExtentCohort.path,
    '.runtime/ai-painter/controller-repair-reviews/game-map-object-source-review-223-20261103/delivery.json')
  const classifier = JSON.parse(readBound(reader, diagnosticQualification))
  const cohort = JSON.parse(readBound(reader, independentExtentCohort))
  assert.equal(classifier.status, 'actual_rgb_competing_class_probe_failed_real_world_qualification')
  assert(cohort.verdict.startsWith('no_new_registered_independent_game_object_visible_extent_cohort'))
  assert.equal(measurements.noReferenceMaskedCorrelation, true)
}

async function readCurrentRegionPath(frame) {
  const reader = createEvolutionInputReader(process.cwd())
  const {sources, snapshot, image} = frame
  const store = JSON.parse(readBound(reader, sources.store))
  const bindings = store.sourceBindings.filter(binding => binding.role === 'natural_generated_facts')
  assert.equal(bindings.length, 1)
  const origin = {path:bindings[0].uri, sha256:bindings[0].fileSha256}
  const generated = JSON.parse(readBound(reader, origin))
  assert.deepEqual(generated.identity, snapshot.identity)
  assert.equal(generated.connectivity.currentRegion.regionId, snapshot.identity.regionId)

  const {width, height} = image
  const masks = {}
  for (const id of pathChannelIds) {
    const channel = sources.channels.find(ch => ch.id === id)
    assert(channel, 'missing current route mask: ' + id)
    const bytes = readBound(reader, channel)
    const {data, info} = await sharp(bytes, {failOn:'error', limitInputPixels:width * height})
      .greyscale().raw().toBuffer({resolveWithObject:true})
    assert.deepEqual([info.width, info.height, info.channels], [width, height, 1])
    assert.equal(sha(data), channel.pixelSha256, 'decoded route mask differs: ' + id)
    masks[id] = data
  }
  const route = reviewCurrentRegionPath({connectivity:generated.connectivity, facts:store.worldFacts.payload, masks, width, height})
  return {origin, ...route}
}

// The v1 report is a projection. A valid file digest alone does not establish
// that each projected grade agrees with its original measurement.
export async function assertNaturalFrameGateEvidence(report, frame, adapter, machine, style) {
  const {channels} = frame.sources
  const gates = new Map(report.gates.map(g => [g.id, g]))
  assert.equal(gates.size, report.gates.length, 'duplicate frame gate')
  function take(id, expected) {
    const row = gates.get(id)
    assert(row && row.status === expected, 'missing or inconsistent frame gate: ' + id)
    gates.delete(id)
    return row
  }
  function grade(measurement) {
    assert.equal(typeof measurement.passed, 'boolean')
    return measurement.passed ? 'passed' : 'failed'
  }
  assert.equal(adapter.schemaVersion, 'current-world-native-channel-auditor-projection-v1')
  assert.equal(report.channelAdapter.path, path.posix.join(path.posix.dirname(report.reportPath), 'condition-adapter.json'))
  assert.deepEqual(adapter.originalDescriptor, frame.sources.descriptor)
  assert.deepEqual(adapter.originalDescriptor, report.sources.descriptor)
  assert.deepEqual([adapter.worldId, adapter.tick], [report.worldId, report.tick])
  assert.equal(adapter.conditionPackId, 'current-' + report.sources.descriptor.sha256)
  assert.equal(machine.schemaVersion, 'ai-assisted-condition-alignment-audit-v1')
  assert.equal(machine.conditionPackId, adapter.conditionPackId)
  assert.equal(machine.conditionPackPath, report.channelAdapter.path)
  assert.equal(machine.conditionPackFileSha256, report.channelAdapter.sha256)
  assert.deepEqual(machine.canvas, adapter.canvas)
  const {width, height} = adapter.canvas
  assert.deepEqual(take('native_binding', 'passed').measurements, {
    channels:23, worldId:report.worldId, tick:report.tick, shape:[width, height], source:report.channelAdapter,
  })
  const inputs = new Map(adapter.channels.map(c => [c.id, c]))
  assert.equal(inputs.size, 23)
  assert.equal(adapter.channels.length, channels.length)
  for (const ch of channels) {
    const input = inputs.get(ch.id)
    assert(input && input.path === ch.path && input.sha256 === ch.sha256 && input.pixelSha256 === ch.pixelSha256,
      'condition adapter channel differs from current frame: ' + ch.id)
    // The condition auditor reads the masks but does not validate adapter statistics.
    // Water and empty-object applicability use those counts, including exact zero.
    assert.deepEqual(input.statistics, ch.statistics,
      'condition adapter statistics differ from native pixels: ' + ch.id)
  }
  function compare(audit, local) {
    const ch = inputs.get(audit.channelId)
    assert.equal(audit.expectedChannelPath, ch.path)
    assert.equal(audit.expectedChannelSha256, ch.sha256)
    const row = take(audit.channelId + (local ? '_local_response' : ''), grade(audit))
    assert.deepEqual(row.measurements, audit)
    assert.deepEqual(row.issues, audit.issues ?? [])
    if (local) {
      const empty = ch.statistics.nonZeroCount === 0
      assert.equal(audit.status === 'not_applicable_empty_object_semantic_mask', empty)
      if (empty) assert(audit.passed && audit.expectedNonZeroRatio === 0)
    }
  }
  assert.deepEqual(machine.channelAudits.map(c => c.channelId), ['terrain_water', 'terrain_path_ground'])
  assert.deepEqual(machine.objectSemanticAudits.map(c => c.channelId),
    ['object_footprints', 'object_tree', 'object_rock', 'object_vegetation', 'focal_area'])
  for (const audit of machine.channelAudits) compare(audit, false)
  for (const audit of machine.objectSemanticAudits) compare(audit, true)
  const waterPixels = inputs.get('terrain_water').statistics.nonZeroCount
  assert.deepEqual(take('water_connectivity', waterPixels ? 'not_qualified' : 'not_applicable').measurements,
    {waterPixels, originalOutcome:machine.hydrologyConnectivityAudit})
  const fingerprint = take('style_fingerprint', grade(style))
  assert.equal(style.candidateImageSha256, report.sources.image.sha256)
  assert.deepEqual(fingerprint.measurements.calibration, report.calibration)
  assert.deepEqual(fingerprint.measurements.metrics, style.metrics)
  assert.deepEqual(fingerprint.issues, style.issues)
  const paired = take('paired_reference_fidelity', 'not_applicable').measurements
  assert.equal(paired.exactSceneReference, null)
  assert.equal(paired.sourceArtReplaced, false)
  const objects = take('object_recognizability', 'not_qualified').measurements
  assert.deepEqual(objects.readback, report.morphology)
  checkObjectQualification(createEvolutionInputReader(process.cwd()), objects)
  assert.deepEqual(take('formal_visual_judge', 'not_qualified').measurements, {
    trainingReferenceForThisExactWorld:false, legacyCompositorEvidenceUsed:false, formallyReleased:false,
  })
  assert.equal(report.status, report.gates.some(g => g.status === 'failed') ? 'failed' : 'not_qualified')

  const route = await readCurrentRegionPath(frame)
  assert.deepEqual(route.origin, report.sources.generatedFacts)
  const routeGate = take('current_region_path', route.status)
  assert.deepEqual(routeGate.measurements, route)
  const routeIssues = route.status === 'not_qualified' ? [route.reason]
    : route.status === 'failed' ? ['registered_port_unreachable_from_entry'] : []
  assert.deepEqual(routeGate.issues, routeIssues)

  await assertNaturalObjectCrops(frame, report)
  const aesthetic = await auditAiAssistedProfessionalAesthetic(path.resolve(frame.sources.image.path))
  assert.equal(aesthetic.candidate.imageSha256, frame.sources.image.sha256)
  assert.equal(aesthetic.calibration.fingerprintSha256, report.calibration.sha256)
  const aestheticGate = take('professional_aesthetic', grade(aesthetic))
  assert.deepEqual(aestheticGate.measurements, aesthetic)
  assert.deepEqual(aestheticGate.issues, aesthetic.issues)
  assert.equal(gates.size, 0, 'unknown frame gate')

  // Replay the sealed producer's original record after the adapter and gate checks.
  const descriptor = JSON.parse(readBound(createEvolutionInputReader(process.cwd()), frame.sources.descriptor))
  const {season, regionalLandscapeType} = descriptor.renderInputs
  assert(['dry_season', 'wet_season', 'transition_season'].includes(season.season))
  const record = {
    conditionBinding:{conditionPackPath:report.channelAdapter.path, worldId:descriptor.identity.worldId, tick:descriptor.tick},
    classification:{monsoonSeason:season.season, regionalLandscapeType},
  }
  const recomputed = await auditAiAssistedConditionAlignment({record, imagePath:frame.sources.image.path})
  assert.deepEqual(machine, JSON.parse(JSON.stringify(recomputed)), 'sealed condition response differs from native measurements')
}

// The visual input producer already verified this pair of Store transitions.
// Rebind the exact six files it enrolled, without a writable Store or recovery.
// A detached audit can still be inspected without claiming a current refusal.
function assertPublicationTransitions(frame) {
  const reader = createEvolutionInputReader(process.cwd())
  const {store:head, descriptor} = frame.sources
  const d = JSON.parse(readBound(reader, descriptor, 256 * 1024))
  assert.deepEqual(d.head, {path:head.path, sha256:head.sha256})
  assert.deepEqual(d.identity, frame.snapshot.identity)
  const source = (ref, name) => {
    assert.equal(ref.path, head.path + '.evolution/' + name)
    return JSON.parse(readBound(reader, ref))
  }
  const transition = (record, fileSha256, eventRef, receiptRef) => {
    const {businessKey, eventSha256} = record.worldState.payload.environment.evolution.commit
    assert.match(businessKey, /^[0-9a-f]{64}$/)
    assert.match(eventSha256, /^[0-9a-f]{64}$/)
    const event = source(eventRef, businessKey + '.' + eventSha256 + '.event.json')
    const receipt = source(receiptRef, businessKey + '.receipt.json')
    for (const item of [event, receipt]) {
      assert.deepEqual(item.identity, d.identity)
      assert.equal(item.businessKey, businessKey)
      assert.equal(item.eventSha256, eventSha256)
    }
    assert.equal(receipt.fileSha256, fileSha256)
    assert.equal(receipt.eventCursor, record.eventCursor)
    assert.equal(event.cursor, record.eventCursor)
    return event
  }
  const record = JSON.parse(readBound(reader, head))
  const key = record.worldState.payload.environment.evolution.commit.businessKey
  const event = transition(record, head.sha256, d.event, d.receipt)
  assert.equal(d.currentSnapshot.sha256, head.sha256)
  source(d.currentSnapshot, key + '.' + head.sha256 + '.record.json')
  assert.equal(d.previousSnapshot.sha256, event.before.expectedFileSha256)
  const previous = source(d.previousSnapshot, key + '.' + d.previousSnapshot.sha256 + '.before.json')
  const prior = transition(previous, d.previousSnapshot.sha256, d.priorEvent, d.priorReceipt)
  assert.equal(prior.eventSha256, event.previousEventSha256)
  // A concurrent head replacement must not be hidden by the first reader's cache.
  readBound(createEvolutionInputReader(process.cwd()), head)
}

// Source hashes authenticate the files, not a caller's materialized game layers.
// Rebuild from the same Store and descriptor as the map query. Keep the expected
// projection private across the asynchronous checks and the separate receipt read.
function bindWorldLayers(reader, view) {
  const sources = structuredClone(view.sources)
  const storeBytes = readBound(reader, sources.store)
  const descriptorBytes = readBound(reader, sources.descriptor, 256 * 1024)
  const descriptor = JSON.parse(descriptorBytes)
  assert.deepEqual(descriptor.head, {path:sources.store.path, sha256:sources.store.sha256})
  const projected = assembleNaturalCurrentFrame({
    storeBytes, descriptorBytes, snapshot:structuredClone(view.snapshot),
    candidate:JSON.parse(readBound(reader, sources.candidate, 65536)),
    imageBytes:readBound(reader, sources.image, 4 * 1024 * 1024),
    assertCurrent:() => readBound(createEvolutionInputReader(process.cwd()), sources.store),
  })
  const check = () => {
    for (const key of ['token', 'snapshot', 'state', 'frame', 'condition', 'dimensions', 'image']) {
      assert.deepEqual(view[key], projected[key], 'world layer differs from the current Store: ' + key)
    }
    assert.deepEqual(view.sources, sources, 'world layer sources changed during review')
  }
  check()
  // The live producer and the same-tick road migration use this exact compiler.
  // Bind each decoded channel to WorldFacts, including instances and distances.
  const channels = currentSpatialChannels(JSON.parse(storeBytes).worldFacts.payload)
  assert.deepEqual([...channels.keys()], descriptor.channels.map(c => c.id), 'world layer channel order differs')
  assert.equal(sources.channels.length, channels.size, 'world layer channel count differs')
  for (const [i, channel] of descriptor.channels.entries()) {
    const {id, path, sha256, pixelSha256} = sources.channels[i]
    assert.deepEqual([id, path, sha256, pixelSha256], [channel.id, channel.path, channel.sha256, channel.pixelSha256],
      'world layer channel binding differs: ' + channel.id)
    assert.equal(sha(channels.get(id)), pixelSha256, 'world layer pixels differ from the current Store: ' + id)
  }
  return check
}

// Recompute the bound decision without creating any publication or receipt.
async function resolveRefusal(frame) {
  const root = process.cwd()
  const {snapshot, sources} = frame
  const reader = createEvolutionInputReader(root)
  let sealed, checkLayers
  try {
    sealed = readPublicationAudit(frame)
    checkLayers = bindWorldLayers(reader, frame)
    if (sealed) {
      const {report} = sealed
      const adapter = JSON.parse(readBound(reader, report.channelAdapter))
      const machine = JSON.parse(readBound(reader, report.originalConditionAudit))
      const calibration = JSON.parse(readBound(reader, report.calibration))
      const features = await extractStyleFeatures(sources.image.path)
      await assertNaturalFrameGateEvidence(report, frame, adapter, machine, auditStyleFeatures(features, calibration))
    }
  } catch (cause) {
    throw Object.assign(new Error('natural frame review evidence unavailable', {cause}), {code:'natural_frame_review_unavailable'})
  }
  const candidateBytes = readBound(reader, sources.candidate, 65536)
  const candidate = JSON.parse(candidateBytes)
  assert.equal(candidate.status, 'current_native_candidate_unpublished')
  assert.equal(candidate.model.sha256, frame.renderOrigin.checkpointSha256)
  const modelBytes = readBound(reader, candidate.model)
  const model = {...candidate.model, bytes:modelBytes.length}

  const scope = inspectCapabilityScopeAdmission({projectRoot:root, requiredCapabilityScope:'ai_painter'})
  const registry = JSON.parse(readBound(reader, scope.registry))
  const painterRecords = registry.releaseRecords.filter(entry => entry.capabilityScope === scope.requiredCapabilityScope)
  const blockedReasons = ['diagnostic_candidate_unpublished']
  if (!painterRecords.length) blockedReasons.push('painter_release_not_registered')
  if (!scope.productionAdmitted) blockedReasons.push('painter_scope_not_verified')

  let review = null
  if (sealed) {
    const {report, binding} = sealed
    assert.equal(report.releaseEligible, false)
    const blockingGates = report.gates.filter(g => g.status === 'failed' || g.status === 'not_qualified')
      .map(({id, status}) => ({id, status}))
    review = {report:binding, status:report.status, blockingGates}
    blockedReasons.push('current_visual_review_not_release_eligible', ...blockingGates.map(g => g.id))
  } else {
    blockedReasons.push('current_visual_review_missing')
  }

  const decision = {
    ok:false, status:'blocked_natural_frame_publication', worldId:snapshot.identity.worldId,
    tick:snapshot.tick, stateVersion:snapshot.stateVersion, eventCursor:snapshot.eventCursor, token:frame.token,
    sources:{store:sources.store, descriptor:sources.descriptor, candidate:sources.candidate,
      image:sources.image, render:sources.render, model, registry:scope.registry},
    capability:{requiredCapabilityScope:scope.requiredCapabilityScope, scopeStatus:scope.status,
      registeredInScope:painterRecords.length, registryRevision:scope.registry.revision},
    review, blockedReasons, recordPath:null,
  }
  if (!sealed) return {decision, checkLayers, report:null, receipt:null}
  const bytes = Buffer.from(JSON.stringify(decision,null,2)+'\n')
  const digest = sha(bytes)
  const logical = path.posix.join(path.posix.dirname(sealed.binding.path), 'publication-refused-'+digest+'.json')
  return {decision, checkLayers, report:sealed.report, receipt:{bytes, ref:{path:logical, sha256:digest, bytes:bytes.length}}}
}

// The receipt is a separate disk read. Check the decision's sources after that
// lookup, outside the initial reader's cache, or immediately before a write.
// The model checkpoint and release registry are not part of frame.assertCurrent().
async function assertDecisionBindings(frame, decision, checkLayers) {
  const current = createEvolutionInputReader(process.cwd())
  readBound(current, decision.sources.model)
  readBound(current, decision.sources.registry)
  try {
    const audit = readPublicationAudit(frame)
    assert.deepEqual(audit?.binding ?? null, decision.review?.report ?? null)
    if (audit) {
      const gate = audit.report.gates.find(item => item.id === 'object_recognizability')
      checkObjectQualification(current, gate.measurements)
    }
  } catch (cause) {
    throw Object.assign(new Error('natural frame review evidence unavailable', {cause}), {code:'natural_frame_review_unavailable'})
  }
  await frame.assertCurrent()
  try {
    checkLayers()
  } catch (cause) {
    throw Object.assign(new Error('natural frame review evidence unavailable', {cause}), {code:'natural_frame_review_unavailable'})
  }
}

/** The operator GET may verify an existing refusal, never issue one or authorize a player frame. */
export async function readNaturalFrameRefusal(frame, displayedReport) {
  const {decision, checkLayers, report, receipt} = await resolveRefusal(frame)
  assert.deepEqual(report, displayedReport, 'review changed during publication lookup')
  let saved
  if (receipt) {
    const reader = createEvolutionInputReader(process.cwd())
    try {
      saved = reader.read(receipt.ref.path, receipt.ref.bytes)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    if (saved) {
      assert(saved.equals(receipt.bytes), 'stored refusal differs from current evidence')
      assertPublicationTransitions(frame)
    }
  }
  await assertDecisionBindings(frame, decision, checkLayers)
  if (!saved) return {status:'no_matching_receipt'}
  const gates = decision.review.blockingGates
  return {status:'refused', receiptSha256:receipt.ref.sha256,
    registeredPainters:decision.capability.registeredInScope,
    failed:gates.filter(g => g.status === 'failed').length,
    notQualified:gates.filter(g => g.status === 'not_qualified').length}
}

/** Resolve the diagnostic candidate from the registered Store head, never from a caller's draft. */
export async function assessCurrentNaturalFrameForPublication({expectedToken} = {}) {
  const frame = await readCurrentNaturalFrameCandidate({expectedToken})
  const {decision, checkLayers, receipt} = await resolveRefusal(frame)
  await assertDecisionBindings(frame, decision, checkLayers)
  if (!receipt) return {...decision, refusal:null}
  assertPublicationTransitions(frame)
  writeImmutableBytes(resolveWritableProjectPath(process.cwd(), receipt.ref.path), receipt.bytes)
  return {...decision, refusal:receipt.ref}
}
