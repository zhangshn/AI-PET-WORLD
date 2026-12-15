import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const entry = 'scripts/write-current-game-map-runtime-frame.mjs'
const worldId = 'mvp-natural-world-001'
const store = 'data/world-runtime/mvp-natural-owner-001/' + worldId + '.json'
const pointer = '.runtime/game-map-runtime-frame/worlds/' + worldId + '/latest-runtime-frame.json'

function digest(path) {
  return fs.existsSync(path) ? createHash('sha256').update(fs.readFileSync(path)).digest('hex') : null
}

function writer(...args) {
  const run = spawnSync(process.execPath, [entry, ...args], {encoding:'utf8', timeout:30000})
  assert.ifError(run.error)
  return {code:run.status, result:JSON.parse(run.stdout)}
}

test('native frame writer accepts only the fixed world selector and its own evidence', () => {
  for (const args of [['--world-id','unregistered'], ['--world-id',worldId,'--approved'], ['--world-id']]) {
    const {code,result} = writer(...args)
    assert.equal(code,1)
    assert.equal(result.status,'invalid_natural_frame_request')
    assert.equal(result.ok,false)
  }
})

test('diagnostic report gates must agree with the sealed measurements and recomputed style', async t => {
  if (!fs.existsSync(store)) { t.skip('no production world installed'); return }
  const {readCurrentNaturalFrameCandidate} = await import('../lib/natural-current-frame-source.mjs')
  const {readNaturalFrameAudit} = await import('../lib/natural-current-frame-review.mjs')
  const {assertNaturalFrameGateEvidence, readNaturalFrameRefusal} = await import('../lib/natural-frame-publication-admission.mjs')
  const {extractStyleFeatures, auditStyleFeatures} = await import('../lib/ai-assisted-style-fingerprint.mjs')
  let frame
  try { frame = await readCurrentNaturalFrameCandidate() } catch (error) {
    if (error.code !== 'current_natural_map_candidate_missing') throw error
    t.skip('no current diagnostic candidate'); return
  }
  const original = readNaturalFrameAudit(frame)
  if (!original) { t.skip('no sealed diagnostic report'); return }
  const load = ref => JSON.parse(fs.readFileSync(ref.path))
  const adapter = load(original.channelAdapter)
  const machine = load(original.originalConditionAudit)
  const features = await extractStyleFeatures(frame.sources.image.path)
  const style = auditStyleFeatures(features, load(original.calibration))
  const verify = report => assertNaturalFrameGateEvidence(report, frame, adapter, machine, style)
  await verify(original)
  const grade = (r, id) => r.gates.find(row => row.id === id)
  const corruptions = {
    duplicate:r => r.gates.push(r.gates[0]),
    missing:r => r.gates.splice(r.gates.indexOf(grade(r, 'object_recognizability')), 1),
    overall:r => { r.status = 'passed' },
    qualification:r => { grade(r, 'formal_visual_judge').status = 'passed' },
    diagnosticSource:r => {
      grade(r, 'object_recognizability').measurements.diagnosticQualification.sha256 = '0'.repeat(64)
    },
    wrongIndependentSource:r => {
      const m = grade(r, 'object_recognizability').measurements
      m.independentExtentCohort = m.diagnosticQualification
    },
    referenceLeak:r => { grade(r, 'object_recognizability').measurements.noReferenceMaskedCorrelation = false },
    falsePairedReference:r => { grade(r, 'paired_reference_fidelity').measurements.exactSceneReference = r.sources.image },
    substitutedArt:r => { grade(r, 'paired_reference_fidelity').measurements.sourceArtReplaced = true },
    releasedDespiteRefusal:r => { grade(r, 'formal_visual_judge').measurements.formallyReleased = true },
    legacyEvidence:r => { grade(r, 'formal_visual_judge').measurements.legacyCompositorEvidenceUsed = true },
    trainingTarget:r => { grade(r, 'formal_visual_judge').measurements.trainingReferenceForThisExactWorld = true },
    channel:r => { grade(r, 'terrain_path_ground').measurements.expectedChannelSha256 = '0'.repeat(64) },
    mask:r => { grade(r, 'focal_area_local_response').measurements.expectedNonZeroRatio += 1 },
    style:r => { grade(r, 'style_fingerprint').status = style.passed ? 'failed' : 'passed' },
    distance:r => { grade(r, 'style_fingerprint').measurements.metrics.nearestApprovedDistance += 1 },
    routeMeasurement:r => {
      const route = grade(r, 'current_region_path').measurements
      if (route.status === 'not_qualified') route.reason = 'different_path_graph'
      else {
        route.traversableCells += 1
        route.reachedFromEntry += 1
      }
    },
    routeIssue:r => { grade(r, 'current_region_path').issues.push('unverified_route_issue') },
    aestheticMeasurement:r => {
      const candidate = grade(r, 'professional_aesthetic').measurements.candidate
      candidate.quietRegionVariance = Number((candidate.quietRegionVariance + 0.000001).toFixed(6))
    },
    aestheticCalibration:r => {
      const {calibration} = grade(r, 'professional_aesthetic').measurements
      calibration.approvedRecordIds.pop()
      calibration.approvedSampleCount -= 1
    },
  }
  for (const [name, change] of Object.entries(corruptions)) {
    const edited = structuredClone(original)
    change(edited)
    await t.test(name, () => assert.rejects(verify(edited), {code:'ERR_ASSERTION'}))
  }
  const sealed = fs.readFileSync(original.morphology.path)
  for (const [fields, failure] of [
    [['window', 'rgbSha256', 'prediction', 'reason'], /diagnostic window differs from registered footprint/],
    [['rgbSha256'], /sealed RGB crop differs/],
    [['prediction', 'reason'], /sealed object prediction differs from native RGB/],
  ]) {
    await t.test('matching object totals cannot hide exchanged ' + fields.join(', '), async t => {
      const draft = structuredClone(original)
      const {figures} = JSON.parse(sealed)
      const first = figures.find(a => figures.some(b => a.kind === b.kind && a.prediction !== b.prediction &&
        a.rgbSha256 !== b.rgbSha256))
      if (!first) { t.skip('no distinguishable same-kind pair on this map'); return }
      const second = figures.find(b => first.kind === b.kind && first.prediction !== b.prediction &&
        first.rgbSha256 !== b.rgbSha256)
      for (const key of fields) [first[key], second[key]] = [second[key], first[key]]
      const changed = Buffer.from(JSON.stringify({...JSON.parse(sealed), figures}, null, 2) + '\n')
      assert.equal(changed.length, sealed.length)
      draft.morphology.sha256 = createHash('sha256').update(changed).digest('hex')
      grade(draft, 'object_recognizability').measurements.readback = draft.morphology
      const read = fs.readSync
      let substitutions = 0
      t.mock.method(fs, 'readSync', function (fd, buffer, offset, length, position) {
        const n = read.call(this, fd, buffer, offset, length, position)
        if (position === 0 && n === sealed.length && buffer.subarray(offset, offset + n).equals(sealed)) {
          changed.copy(buffer, offset)
          substitutions++
        }
        return n
      })
      await assert.rejects(verify(draft), failure)
      assert.equal(substitutions, 1)
    })
  }
  await t.test('mismatched adapter path is rejected before condition evaluation', async () => {
    const wrong = structuredClone(adapter)
    const rock = wrong.channels.find(channel => channel.id === 'object_rock')
    rock.path = wrong.channels.find(channel => channel.id === 'object_tree').path
    await assert.rejects(assertNaturalFrameGateEvidence(original, frame, wrong, machine, style),
      /condition adapter channel differs from current frame: object_rock/)
  })
  for (const id of ['terrain_water', 'object_rock', 'walkable']) {
    await t.test('matching adapter and report cannot change the native pixel count: ' + id, async () => {
      const draft = structuredClone(original)
      const projection = structuredClone(adapter)
      const row = projection.channels.find(ch => ch.id === id)
      const count = row.statistics.nonZeroCount === 0 ? 1 : row.statistics.nonZeroCount - 1
      row.statistics = {nonZeroCount:count, nonZeroRatio:count / (projection.canvas.width * projection.canvas.height)}
      if (id === 'terrain_water') {
        const water = grade(draft, 'water_connectivity')
        water.measurements.waterPixels = count
        water.status = count ? 'not_qualified' : 'not_applicable'
      }
      const bytes = Buffer.from(JSON.stringify(projection, null, 2) + '\n')
      draft.channelAdapter = {path:original.channelAdapter.path,
        sha256:createHash('sha256').update(bytes).digest('hex'), bytes:bytes.length}
      grade(draft, 'native_binding').measurements.source = draft.channelAdapter
      const response = {...machine, conditionPackFileSha256:draft.channelAdapter.sha256}
      await assert.rejects(assertNaturalFrameGateEvidence(draft, frame, projection, response, style),
        new RegExp('condition adapter statistics differ from native pixels: ' + id))
    })
  }
  await t.test('a correct count cannot hide a wrong native ratio', async () => {
    const projection = structuredClone(adapter)
    const pathMask = projection.channels.find(ch => ch.id === 'terrain_path_ground')
    pathMask.statistics.nonZeroRatio += 1 / (projection.canvas.width * projection.canvas.height)
    await assert.rejects(assertNaturalFrameGateEvidence(original, frame, projection, machine, style),
      /condition adapter statistics differ from native pixels: terrain_path_ground/)
  })
  for (const [group, channel, gateId, field] of [
    ['channelAudits', 'terrain_path_ground', 'terrain_path_ground', 'coverageRatio'],
    ['objectSemanticAudits', 'object_rock', 'object_rock_local_response', 'colorDistance'],
  ]) {
    await t.test('native measurements detect a matching edit to report and response: ' + field, async t => {
      const edited = structuredClone(original)
      const response = structuredClone(machine)
      const row = response[group].find(audit => audit.channelId === channel)
      if (!Number.isFinite(row[field])) { t.skip('measurement absent for this frame'); return }
      row[field] -= 0.00001
      grade(edited, gateId).measurements[field] = row[field]
      await assert.rejects(assertNaturalFrameGateEvidence(edited, frame, adapter, response, style),
        /sealed condition response differs from native measurements/)
    })
  }
  await t.test('refusal reader fails closed when a registered route mask is unavailable', async t => {
    const mask = fs.realpathSync(frame.sources.channels.find(ch => ch.id === 'walkable').path)
    const open = fs.openSync
    let denied = 0
    t.mock.method(fs, 'openSync', function (file, ...args) {
      if (typeof file === 'string' && path.resolve(file) === mask) {
        denied++
        throw Object.assign(new Error('private route mask read denied'), {code:'EACCES'})
      }
      return open.call(this, file, ...args)
    })
    await assert.rejects(readNaturalFrameRefusal(frame, original), err =>
      err.code === 'natural_frame_review_unavailable' && err.cause?.code === 'EACCES')
    assert.equal(denied, 1)
  })
  await frame.assertCurrent()
})

test('a current refusal binds both Store receipts even when the day did not change', async t => {
  if (!fs.existsSync(store)) { t.skip('no production world installed'); return }
  const {readCurrentNaturalFrameCandidate} = await import('../lib/natural-current-frame-source.mjs')
  const {readNaturalFrameAudit} = await import('../lib/natural-current-frame-review.mjs')
  const {readNaturalFrameRefusal} = await import('../lib/natural-frame-publication-admission.mjs')
  let frame
  try { frame = await readCurrentNaturalFrameCandidate() } catch (error) {
    if (error.code !== 'current_natural_map_candidate_missing') throw error
    t.skip('no current diagnostic candidate'); return
  }
  const report = readNaturalFrameAudit(frame)
  if (!report) { t.skip('no sealed diagnostic report'); return }
  const status = await readNaturalFrameRefusal(frame, report)
  if (status.status === 'no_matching_receipt') { t.skip('no current refusal on disk'); return }
  assert.equal(status.status, 'refused')
  const descriptor = JSON.parse(fs.readFileSync(frame.sources.descriptor.path))
  const original = fs.lstatSync
  const refusal = 'publication-refused-' + status.receiptSha256 + '.json'
  const {sources} = JSON.parse(fs.readFileSync(path.join(path.dirname(report.reportPath), refusal)))
  const {diagnosticQualification, independentExtentCohort} =
    report.gates.find(row => row.id === 'object_recognizability').measurements
  const bindings = {diagnosticQualification, independentExtentCohort, receipt:descriptor.receipt, priorReceipt:descriptor.priorReceipt, head:descriptor.head,
    model:sources.model, registry:sources.registry}
  for (const [field, binding] of Object.entries(bindings)) {
    await t.test('loss of ' + field + ' at the saved refusal read', async t => {
      const missing = fs.realpathSync.native(binding.path)
      const fault = Object.assign(new Error('isolated interrupted evidence'), {code:'ENOENT'})
      let readingRefusal = false
      t.mock.method(fs, 'lstatSync', function (file, ...args) {
        if (typeof file === 'string') {
          if (path.basename(file) === refusal) readingRefusal = true
          if (readingRefusal && file === missing) throw fault
        }
        return original.call(this, file, ...args)
      })
      await assert.rejects(readNaturalFrameRefusal(frame, report), error => {
        if (binding === diagnosticQualification || binding === independentExtentCohort) {
          return error.code === 'natural_frame_review_unavailable' && error.cause === fault
        }
        return error === fault
      })
    })
  }
  for (const field of ['image', 'descriptor']) {
    await t.test('seal must bind the original ' + field + ' path as well as the digest', async t => {
      const originalRead = fs.readSync
      let changed = false
      t.mock.method(fs, 'readSync', function (fd, buffer, offset, length, position) {
        const n = originalRead.call(this, fd, buffer, offset, length, position)
        if (position === 0 && buffer.includes('current-natural-frame-audit-seal-v1')) {
          const index = buffer.indexOf(frame.sources[field].path)
          assert(index >= 0)
          buffer[index] ^= 1
          changed = true
        }
        return n
      })
      await assert.rejects(readNaturalFrameRefusal(frame, report), error =>
        error.code === 'natural_frame_review_unavailable' && error.cause?.message.includes('sealed ' + field + ' binding changed'))
      assert(changed)
    })
  }
  await frame.assertCurrent()
})

test('registered current world uses the real model, sealed per-frame verdict and scope-specific registry', async t => {
  if (!fs.existsSync(store)) { t.skip('no production world installed'); return }
  const {readCurrentNaturalFrameCandidate} = await import('../lib/natural-current-frame-source.mjs')
  let frame
  try { frame = await readCurrentNaturalFrameCandidate() } catch (error) {
    if (error.code !== 'current_natural_map_candidate_missing') throw error
    const {code,result} = writer('--world-id',worldId)
    assert.equal(code,1)
    assert.equal(result.status,'current_natural_map_candidate_missing')
    return
  }
  const previous = digest(pointer)
  const {code,result} = writer('--world-id',worldId)
  assert.equal(code,1)
  assert.equal(result.status,'blocked_natural_frame_publication')
  assert.equal(result.worldId,worldId)
  assert.equal(result.stateVersion,frame.snapshot.stateVersion)
  assert.equal(result.token,frame.token)
  assert.equal(result.sources.image.sha256,frame.image.sha256)
  assert.equal(result.sources.model.sha256,frame.renderOrigin.checkpointSha256)
  assert.equal(result.sources.model.sha256,digest(result.sources.model.path))
  assert.equal(result.sources.model.bytes,fs.statSync(result.sources.model.path).size)
  assert.equal(result.sources.registry.sha256,digest(result.sources.registry.path))
  assert.equal(result.capability.requiredCapabilityScope,'ai_painter')
  assert(result.blockedReasons.includes('diagnostic_candidate_unpublished'))
  if (result.review) {
    assert.equal(result.review.report.sha256,digest(result.review.report.path))
    const report = JSON.parse(fs.readFileSync(result.review.report.path))
    assert.equal(report.token,result.token)
    const candidate = JSON.parse(fs.readFileSync(report.sources.candidate.path))
    assert.equal(digest(report.sources.candidate.path), result.sources.candidate.sha256)
    assert.equal(candidate.model.sha256, result.sources.model.sha256)
    assert.equal(candidate.execution.sha256, result.sources.render.sha256)
    assert.equal(digest(result.refusal.path), result.refusal.sha256)
    const {refusal, ...decision} = result
    assert.deepEqual(JSON.parse(fs.readFileSync(refusal.path)), decision)
    const {readNaturalFrameRefusal}=await import('../lib/natural-frame-publication-admission.mjs')
    const expected={status:'refused',receiptSha256:refusal.sha256,
      registeredPainters:result.capability.registeredInScope,
      failed:report.gates.filter(g=>g.status==='failed').length,
      notQualified:report.gates.filter(g=>g.status==='not_qualified').length}
    assert.deepEqual(await readNaturalFrameRefusal(frame,report),expected)
    const original=fs.readSync
    let intercepted=false
    const mock=t.mock.method(fs,'readSync',function(fd,buffer,offset,length,position){
      const n=original.call(this,fd,buffer,offset,length,position)
      if(position===0 && n===refusal.bytes && buffer.includes(refusalMarker)){
        buffer[0]^=1
        intercepted=true
      }
      return n
    })
    const refusalMarker='"blocked_natural_frame_publication"'
    try{
      await assert.rejects(readNaturalFrameRefusal(frame,report),/stored refusal differs/)
      assert(intercepted)
    }finally{mock.mock.restore()}
    assert.equal(digest(refusal.path),refusal.sha256)
    assert.deepEqual(result.review.blockingGates,report.gates.filter(g=>['failed','not_qualified'].includes(g.status)).map(({id,status})=>({id,status})))
  } else {
    assert(result.blockedReasons.includes('current_visual_review_missing'))
  }
  assert.equal(digest(pointer),previous)
  await frame.assertCurrent()
})

test('publication evidence cannot attest detached world layers for an unchanged Store and image', async t => {
  if (!fs.existsSync(store)) { t.skip('no production world installed'); return }
  const {readCurrentNaturalFrameCandidate} = await import('../lib/natural-current-frame-source.mjs')
  const {readNaturalFrameAudit} = await import('../lib/natural-current-frame-review.mjs')
  const {readNaturalFrameRefusal} = await import('../lib/natural-frame-publication-admission.mjs')
  let current
  try { current = await readCurrentNaturalFrameCandidate() } catch (error) {
    if (error.code !== 'current_natural_map_candidate_missing') throw error
    t.skip('no current diagnostic candidate'); return
  }
  const report = readNaturalFrameAudit(current)
  if (!report) { t.skip('no sealed diagnostic report'); return }
  const copy = () => ({...current, frame:structuredClone(current.frame), state:structuredClone(current.state),
    condition:structuredClone(current.condition), sources:structuredClone(current.sources)})
  const reject = view => assert.rejects(readNaturalFrameRefusal(view,report), e =>
    e.code === 'natural_frame_review_unavailable' && /world layer/.test(e.cause.message))
  const changes = {
    collision:v => { v.frame.collisionLayer.regions[0].polygon[0].x += 1 },
    blocker:v => { v.frame.collisionLayer.blockedObjectIds.pop() },
    object:v => { v.frame.objectLayer.objects[0].position.x += 1 },
    footprint:v => { v.frame.objectLayer.objects[0].footprint.width += 1 },
    terrain:v => { v.frame.terrainLayer.regions[0].polygon[0].y += 1 },
    walkable:v => { v.frame.walkableLayer.regions[0].polygon[0].x += 1 },
    interaction:v => { v.frame.interactionLayer.items[0].sourceObjectId = v.frame.objectLayer.objects[1].sourceObjectId },
    sources:v => { v.frame.sourceFactIds.pop() },
    event:v => { v.state.event.eventSha256 = '0'.repeat(64) },
    weather:v => { v.state.weather.values[0] += 1 },
    runtime:v => { v.frame.runtimeLayer.stateRefs.pop() },
    instance:v => { v.condition.channels.find(x=>x.id === 'object_instance').pixelSha256 = '0'.repeat(64) },
    channel:v => { v.sources.channels.find(x=>x.id === 'collision').pixelSha256 = '0'.repeat(64) },
  }
  for (const [name,change] of Object.entries(changes)) {
    await t.test(name, async () => {
      const view = copy()
      change(view)
      await reject(view)
    })
  }
  const descriptor = JSON.parse(fs.readFileSync(current.sources.descriptor.path))
  if (descriptor.spatialRevision?.kind === 'road_end_maintenance') {
    const prior = descriptor.previousSnapshot
    assert.equal(digest(prior.path),prior.sha256)
    const old = JSON.parse(fs.readFileSync(prior.path))
    assert.equal(old.tick,current.state.tick)
    assert.equal(old.stateVersion+1,current.state.stateVersion)
    assert.notEqual(old.worldFactsPayloadSha256,current.state.worldFactsPayloadSha256)
    await t.test('same-tick prior state with the current frame ID', async () => {
      const view = copy()
      for (const key of ['stateVersion','eventCursor','recordContentSha256','statePayloadSha256','worldFactsPayloadSha256']) {
        view.state[key] = old[key]
      }
      await reject(view)
    })
    await t.test('same-tick road from before maintenance', async () => {
      const view = copy()
      const previous = old.worldFacts.payload.walkableRegions
      assert.notDeepEqual(view.frame.walkableLayer.regions.map(r=>r.polygon),previous.map(r=>r.polygon))
      for (const region of view.frame.walkableLayer.regions) {
        region.polygon = previous.find(o=>o.sourceId === region.sourceId).polygon
      }
      await reject(view)
    })
  }
  await t.test('a layer replaced during the receipt lookup is not covered by that receipt', async t => {
    const view = copy()
    let changed = false
    const lstat = fs.lstatSync
    t.mock.method(fs,'lstatSync',function(file,...args) {
      if (!changed && typeof file === 'string' && /^publication-refused-[a-f0-9]{64}\.json$/.test(path.basename(file))) {
        changes.blocker(view)
        changed = true
      }
      return lstat.call(this,file,...args)
    })
    await reject(view)
    assert(changed)
  })
  await current.assertCurrent()
})
