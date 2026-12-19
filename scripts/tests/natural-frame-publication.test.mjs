import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {tmpdir} from 'node:os'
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
  const fixture = await isolatedPublication(t)
  if (!fixture) return
  const {frame, root, runWriter, readBack} = fixture
  const previous = digest(pointer)
  const result = runWriter()
  if (!frame) {
    assert.equal(result.status,'current_natural_map_candidate_missing')
    return
  }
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
    assert.equal(digest(path.join(root,result.refusal.path)), result.refusal.sha256)
    const {refusal, ...decision} = result
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,refusal.path))), decision)
    const expected={status:'refused',receiptSha256:refusal.sha256,
      registeredPainters:result.capability.registeredInScope,
      failed:report.gates.filter(g=>g.status==='failed').length,
      notQualified:report.gates.filter(g=>g.status==='not_qualified').length}
    assert.deepEqual(readBack(),expected)
    const file = path.join(root,refusal.path)
    const original = fs.readFileSync(file)
    const changed = Buffer.from(original)
    changed[0] ^= 1
    fs.writeFileSync(file,changed)
    try { assert.throws(readBack,/stored refusal differs/) }
    finally { fs.writeFileSync(file,original) }
    assert.equal(digest(path.join(root,refusal.path)),refusal.sha256)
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

async function isolatedPublication(t) {
  if (!fs.existsSync(store)) return t.skip('no production world installed')
  const {readCurrentNaturalFrameCandidate} = await import('../lib/natural-current-frame-source.mjs')
  const {readNaturalFrameAudit} = await import('../lib/natural-current-frame-review.mjs')
  const {readNaturalFrameRefusal} = await import('../lib/natural-frame-publication-admission.mjs')
  // Collect only the files opened by the existing bounded reader. The child
  // runs the installed code with a private working directory, never a real
  // output path or a caller-supplied verdict.
  const inputs = new Set()
  const cwd = process.cwd(), mount = fs.realpathSync('.runtime')
  const open = fs.openSync
  const trace = t.mock.method(fs, 'openSync', function(file, flags, ...args) {
    const fd = open.call(this, file, flags, ...args)
    if ((flags === fs.constants.O_RDONLY || flags === 'r') && typeof file === 'string') {
      const absolute = path.resolve(file)
      const relative = absolute.startsWith(mount + path.sep)
        ? path.join('.runtime',path.relative(mount,absolute)) : path.relative(cwd,absolute)
      if (!relative.startsWith('..') && !path.isAbsolute(relative)) inputs.add(relative)
    }
    return fd
  })
  // Input collection stops before opening the installed catalog. The actual
  // receipt status is measured by the unmodified reader in the private child.
  const {catalogPath} = await import('../lib/ai-pet-world-storage.mjs')
  const collected = new Error('input collection complete')
  const lstat = fs.lstatSync
  const guard = t.mock.method(fs,'lstatSync',function(file,...args) {
    if (file === catalogPath) throw collected
    return lstat.call(this,file,...args)
  })
  let frame, observed
  try {
    frame = await readCurrentNaturalFrameCandidate()
    observed = await readNaturalFrameRefusal(frame, readNaturalFrameAudit(frame))
  } catch (error) {
    if (error !== collected && (frame || error.code !== 'current_natural_map_candidate_missing')) throw error
  } finally { guard.mock.restore(); trace.mock.restore() }
  const root = fs.mkdtempSync(path.join(tmpdir(),'m7-'))
  t.after(() => fs.rmSync(root,{recursive:true,force:true}))
  const put = (file,bytes) => {
    const p = path.resolve(root,file)
    assert(p.startsWith(root + path.sep))
    fs.mkdirSync(path.dirname(p), {recursive:true})
    fs.writeFileSync(p,bytes)
    return digest(p)
  }
  for (const file of inputs) put(file, fs.readFileSync(file))
  if (frame && observed?.status === 'no_matching_receipt') {
    const d = JSON.parse(fs.readFileSync(frame.sources.descriptor.path))
    for (const ref of [d.currentSnapshot,d.previousSnapshot,d.event,d.receipt,d.priorEvent,d.priorReceipt]) {
      if (digest(ref.path) === ref.sha256) put(ref.path, fs.readFileSync(ref.path))
    }
  }
  const dataRoot = path.join(root, 'storage')
  const options = {cwd:root, env:{...process.env, AI_PET_WORLD_DATA_ROOT:dataRoot}, encoding:'utf8', timeout:60000}
  const runWriter = () => {
    const child = spawnSync(process.execPath, ['--v8-pool-size=1',path.resolve(entry),'--world-id',worldId],
      options)
    assert.ifError(child.error)
    assert.equal(child.status,1,child.stderr)
    const result = JSON.parse(child.stdout)
    assert.equal(result.ok,false)
    assert.equal(result.recordPath,null)
    assert.equal(digest(path.join(root,pointer)),null)
    return result
  }
  // The sealed reviewer remains installed. Reopen the actual private Store,
  // its candidate, receipts and any refusal in the same isolated directory.
  const readBack = () => {
    const moduleUrl = name => JSON.stringify(new URL('../lib/'+name+'.mjs',import.meta.url).href)
    const child = spawnSync(process.execPath, ['--v8-pool-size=1','--input-type=module','-e',`
      import {readCurrentNaturalFrameCandidate} from ${moduleUrl('natural-current-frame-source')}
      import {readNaturalFrameAudit} from ${moduleUrl('natural-current-frame-review')}
      import {readNaturalFrameRefusal} from ${moduleUrl('natural-frame-publication-admission')}
      const frame = await readCurrentNaturalFrameCandidate()
      console.log(JSON.stringify(await readNaturalFrameRefusal(frame, readNaturalFrameAudit(frame))))
    `], options)
    assert.ifError(child.error)
    if (child.status !== 0) throw new Error(child.stderr)
    return JSON.parse(child.stdout)
  }
  const before = frame && readBack()
  const initializeCatalog = () => {
    const url = new URL('../lib/ai-pet-world-storage-catalog.mjs',import.meta.url).href
    const child = spawnSync(process.execPath,['--v8-pool-size=1','--input-type=module','-e',`
      import {openStorageCatalog,closeStorageCatalog} from ${JSON.stringify(url)}
      openStorageCatalog()
      closeStorageCatalog()
    `],options)
    assert.ifError(child.error)
    assert.equal(child.status,0,child.stderr)
  }
  return {root, dataRoot, frame, before, put, runWriter, readBack, initializeCatalog}
}

test('natural Painter release checks use the registered original and the same render through the real writer', async t => {
  const fixture = await isolatedPublication(t)
  if (!fixture) return
  const {frame, before, root, put, runWriter} = fixture
  if (before?.status !== 'refused' || before.registeredPainters !== 0) return t.skip('requires the pre-release refusal')
  const {sha256Of, REQUIRED_BINDING_ROLES, CAPABILITY_RELEASE_SCHEMA, RUNTIME_AUTONOMY_POLICY_PATH,
    TRUSTED_RELEASE_REGISTRY_PATH:registryPath} = await import('../lib/ai-painter-autonomous-package-decision-core-v3.mjs')

  const writerPath = 'scripts/lib/ai-painter-machine-capability-release-orchestrator-v1.mjs'
  for (const file of [writerPath,RUNTIME_AUTONOMY_POLICY_PATH]) put(file,fs.readFileSync(file))
  const read = file => JSON.parse(fs.readFileSync(file))
  const registry = read(registryPath)
  const candidate = read(frame.sources.candidate.path)
  const descriptor = read(frame.sources.descriptor.path)
  const original = [store,pointer,registryPath].map(digest)
  const run = () => {
    put(registryPath,registry.releaseRecords.some(row => row.capabilityScope === 'ai_painter')
      ? JSON.stringify(registry) : fs.readFileSync(registryPath))
    const result = runWriter()
    assert.notEqual(result.status,'natural_frame_evidence_unavailable',result.message)
    assert.equal(digest(path.join(root,store)),original[0])
    assert.equal(digest(path.join(root,pointer)),null)
    assert.deepEqual([store,pointer,registryPath].map(digest),original)
    if (result.refusal) {
      const {refusal,...decision} = result
      assert.equal(result.token,frame.token)
      assert(result.blockedReasons.includes('diagnostic_candidate_unpublished'))
      assert.equal(digest(path.join(root,refusal.path)),refusal.sha256)
      assert.deepEqual(read(path.join(root,refusal.path)),decision)
    }
    return result
  }

  // All records are deliberately unusable. No issuer, ledger, real training
  // data, professional review, successful qualification or release is made.
  const unknown = '0'.repeat(64)
  const add = id => {
    const prefix = registry.releaseRoot + '/' + id + '/'
    const row = {capabilityScope:'ai_painter',capabilityReleaseIdentity:id,
      registryRevision:++registry.registryRevision,status:'released_trusted',releasePath:prefix+'release.json',
      ticketIssuerIdentity:'absent',ticketIssuerKeyId:'absent',ticketIssuerPublicKeySha256:unknown,
      policyContractSha256:unknown,machineReleaseAdjudicationPath:prefix+'missing.json',machineReleaseAdjudicationSha256:unknown}
    registry.releaseRecords.push(row)
    return row
  }
  const bind = (row, overrides = {}) => {
    const bindings = Object.fromEntries(REQUIRED_BINDING_ROLES.map(name =>
      [name,{identity:'absent-'+name,path:'missing/'+name,sha256:unknown}]))
    bindings.modelArtifact = {identity:'diagnostic',...candidate.model}
    bindings.conditionContract = {identity:read(descriptor.contract.path).conditionContractIdentity,...descriptor.contract}
    const release = {schemaVersion:CAPABILITY_RELEASE_SCHEMA,capabilityScope:'ai_painter',status:'released',
      modelCapabilityVersion:'unqualified',capabilityReleaseIdentity:row.capabilityReleaseIdentity,
      programLineage:{releaseOrchestrator:digest(writerPath)},bindings,...overrides}
    row.bindingSetSha256 = sha256Of(release.bindings)
    row.releaseSha256 = put(row.releasePath,JSON.stringify(release))
    return release
  }
  await t.test('old receipt remains byte-identical without Painter, even with world evolution releases', () => {
    const r = run()
    assert.equal(r.refusal.sha256,before.receiptSha256)
    assert(r.blockedReasons.includes('painter_release_not_registered'))
  })
  const row = add('unqualified-first')
  const body = bind(row)
  await t.test('withdrawn entry stops before receipt issuance', () => {
    row.status = 'revoked'
    const r = run()
    assert.equal(r.status,'painter_release_not_trusted')
    assert.equal(r.refusal,undefined)
    row.status = 'released_trusted'
  })
  await t.test('a record beyond the trusted registry revision retains the domain refusal', () => {
    row.registryRevision = registry.registryRevision + 1
    try {
      const r = run()
      assert.equal(r.status,'painter_release_not_trusted')
      assert.equal(r.refusal,undefined)
    } finally { row.registryRevision = registry.registryRevision }
  })
  await t.test('changed registered binding set cannot be hidden by a valid artifact SHA', () => {
    row.bindingSetSha256 = unknown
    assert.equal(run().capability.releaseCheck.status,'painter_registered_binding_mismatch')
    row.bindingSetSha256 = sha256Of(body.bindings)
  })
  await t.test('a world capability version in the Painter slot fails domain verification', () => {
    bind(row,{modelCapabilityVersion:registry.releaseRecords.find(item => item.releasePath === descriptor.capabilityRelease.path).capabilityReleaseIdentity})
    assert.equal(run().capability.releaseCheck.status,'painter_scope_mismatch')
  })
  const newer = add('unqualified-newer')
  await t.test('same model with a different condition and same condition with a different model are unrelated', () => {
    const wrong = structuredClone(body.bindings)
    wrong.conditionContract.sha256 = unknown
    bind(row,{bindings:wrong})
    const other = structuredClone(body.bindings)
    other.modelArtifact.path = 'wrong/checkpoint.pt'
    bind(newer,{bindings:other})
    const r = run()
    assert(r.blockedReasons.includes('painter_frame_binding_mismatch'))
    assert.equal(r.capability.releaseCheck,undefined)
  })
  await t.test('the exact older binding reaches the semantic gate, not the latest row', () => {
    bind(row)
    const r = run()
    assert.equal(r.capability.releaseCheck.capabilityReleaseIdentity,row.capabilityReleaseIdentity)
    assert.equal(r.capability.releaseCheck.sha256,row.releaseSha256)
    assert.equal(r.capability.releaseCheck.status,'painter_dataset_or_lineage_invalid')
    assert(r.blockedReasons.includes(r.capability.releaseCheck.status))
  })
  await t.test('well-shaped synthetic metadata cannot establish model, review, Runtime or independent qualification', () => {
    // No sample index, split, image, answer or evaluation data. These hash
    // placeholders let the real reader reach its unregistered-domain refusal.
    const c = read(descriptor.contract.path)
    const splitCounts = {train:48,validation:8,challenge:4,regression:4}
    const files = Object.keys(splitCounts).map(split => 'splits/'+split+'.json')
    const schemaVersion = 'ai-painter-stage4-source-correction-release-v1'
    const identityPayload = {schemaVersion,splitCounts,channelOrder:c.tensorContract.channelOrder,
      continuousChannelIds:c.channelDefinitions.filter(x=>x.type==='continuous').map(x=>x.id),
      artifactHashes:Object.fromEntries(['source-index.json',...files].map(name=>[name,unknown])),
      verifierPrograms:[{path:writerPath,sha256:digest(writerPath)}]}
    const identity = 'stage4-src64-'+sha256Of(identityPayload)
    const dir = 'data/world-samples/ai-assisted-cold-start-dataset-packages/'+identity+'/'
    const file = name => ({path:dir+name,sha256:unknown})
    const m = {schemaVersion,immutable:true,packageId:identity,datasetReleaseIdentity:identity,
      identityPayload,sampleCount:64,splitCounts,sourceIndex:file('source-index.json'),
      splits:Object.fromEntries(Object.keys(splitCounts).map(split=>[split,file('splits/'+split+'.json')]))}
    const manifest = dir+'manifest.json'
    const datasetRelease = {identity,path:manifest,sha256:put(manifest,JSON.stringify(m))}
    const bindings = {...body.bindings,datasetRelease}
    bind(row,{bindings})
    assert.equal(run().capability.releaseCheck.status,'painter_model_dataset_conflict')
    bind(row,{bindings,modelCapabilityVersion:'distinct-unqualified-model'})
    const r = run()
    assert.equal(r.capability.releaseCheck.status,'painter_domain_qualification_unregistered')
    assert.deepEqual(r.capability.releaseCheck.unverified,
      ['modelArtifact','reviewContract','runtimeInterfaceContract','independent_regression_completed'])
  })
  await t.test('two exact references cannot invent a unique release identity', () => {
    bind(newer)
    const r = run()
    assert(r.blockedReasons.includes('painter_frame_release_ambiguous'))
    assert.equal(r.capability.releaseCheck,undefined)
  })
  await t.test('a missing original cannot silently fall back to another record', () => {
    fs.unlinkSync(path.join(root,row.releasePath))
    assert.equal(run().status,'painter_release_artifact_unavailable')
  })
})

test('diagnostic problem follows only the failed render and survives an interrupted catalog write', async t => {
  const fixture = await isolatedPublication(t)
  if (!fixture) return
  const {frame, before, root, dataRoot, put, runWriter, readBack, initializeCatalog} = fixture
  if (before?.status !== 'refused') return t.skip('requires the historical diagnostic refusal')
  const {readNaturalFrameAudit} = await import('../lib/natural-current-frame-review.mjs')
  const report = readNaturalFrameAudit(frame)
  const style = report.gates.find(g => g.id === 'style_fingerprint')
  if (style?.status !== 'failed') return t.skip('requires the measured style failure')
  const dir = path.posix.dirname(report.reportPath)
  const refusalPath = dir+'/publication-refused-'+before.receiptSha256+'.json'
  const note = dir+'/diagnostic-problem.json'
  const file = p => path.join(root,p)
  const read = p => JSON.parse(fs.readFileSync(file(p)))
  const dbPath = path.join(dataRoot, 'catalog', 'ai-pet-world-catalog.sqlite')
  const descriptor = read(frame.sources.descriptor.path)
  const render = read(frame.sources.render.path)
  const protectedPaths = [store, pointer, report.reportPath, refusalPath, note]
  const original = protectedPaths.map(digest)
  const {DatabaseSync} = await import('node:sqlite')
  function rows() {
    const db = new DatabaseSync(dbPath,{readOnly:true})
    try { return db.prepare('SELECT * FROM artifacts').all() }
    finally { db.close() }
  }
  // Old sealed refusal only. A GET must not backfill even the directory.
  if (fs.existsSync(file(note))) fs.unlinkSync(file(note))
  assert.deepEqual(readBack(), before)
  assert.equal(digest(file(note)), null)
  assert.equal(fs.existsSync(dataRoot),false)

  // Interrupt between immutable evidence and SQLite indexing. The original
  // refusal remains a refusal. GET can verify the file but must not repair it.
  initializeCatalog()
  const catalog = new DatabaseSync(dbPath)
  try {
    catalog.exec("CREATE TRIGGER interrupt_index BEFORE INSERT ON artifacts BEGIN SELECT RAISE(ABORT,'interrupted diagnostic index'); END")
  } finally { catalog.close() }
  const closed = digest(dbPath)
  assert.deepEqual(readBack(),before)
  assert.equal(digest(dbPath),closed)
  assert(!fs.existsSync(dbPath+'-wal') && !fs.existsSync(dbPath+'-shm'))
  const interrupted = runWriter()
  assert.equal(interrupted.status,'natural_frame_evidence_unavailable',interrupted.message)
  assert.equal(digest(file(refusalPath)),before.receiptSha256)
  const bytes = fs.readFileSync(file(note))
  const first = fs.statSync(file(note),{bigint:true})
  assert.deepEqual(readBack(),before)
  assert.match(interrupted.message,/interrupted diagnostic index/)
  assert.equal(rows().length,0)
  const recovering = new DatabaseSync(dbPath)
  try { recovering.exec('DROP TRIGGER interrupt_index') }
  finally { recovering.close() }
  const restored = runWriter()
  assert.equal(restored.status,'blocked_natural_frame_publication',restored.message)
  assert.equal(restored.refusal.sha256,before.receiptSha256)
  const evidence = read(note)
  assert.deepEqual(evidence.parentReview,restored.review.report)
  assert.equal(evidence.classification.matchedOption,'failed')
  assert.equal(evidence.classification.status,'uniquely_adjudicated')
  assert.deepEqual(evidence.notQualified,report.gates.filter(g => g.status === 'not_qualified').map(g => g.id))
  assert.deepEqual(evidence.problems.map(p => p.gate),report.gates.filter(g => g.status === 'failed').map(g => g.id))
  const problem = evidence.problems.find(p => p.gate === style.id)
  assert.deepEqual(problem.metrics,style.measurements.metrics)
  assert.deepEqual(problem.observations,style.issues.map(({code,affectedRegion}) => ({code,affectedRegion})))
  assert.deepEqual(evidence.world,{worldId,tick:frame.snapshot.tick,stateVersion:frame.snapshot.stateVersion,
    eventCursor:frame.snapshot.eventCursor,currentSnapshot:descriptor.currentSnapshot,
    event:descriptor.event,receipt:descriptor.receipt,input:frame.sources.descriptor})
  assert.deepEqual(evidence.production.render,frame.sources.render)
  for (const k of ['key','scope','outputPixelSha256','forwardStartedUtc','forwardFinishedUtc']) {
    assert.equal(evidence.production[k],render[k])
  }
  for (const ref of evidence.classification.evidenceReferences) assert.equal(digest(file(ref.path)),ref.sha256)
  assert.equal(evidence.conclusion,'inconclusive')
  assert.equal(evidence.mayExecute,false)
  assert.deepEqual([evidence.caseId,evidence.sourceTerminal,evidence.successor],[null,null,null])
  assert.deepEqual(evidence.hypotheses,[])
  const indexed = rows()
  assert.equal(indexed.length,1)
  assert.equal(indexed[0].logical_path,note)
  assert.equal(indexed[0].sha256,digest(file(note)))
  assert.equal(indexed[0].byte_size,bytes.length)
  assert.equal(indexed[0].physical_uri,fs.realpathSync(file(note)))
  assert.deepEqual(runWriter(),restored)
  assert.equal(fs.statSync(file(note),{bigint:true}).mtimeNs,first.mtimeNs)
  assert.deepEqual(rows(),indexed)

  // The registry bytes participate in the refusal, not the measured problem.
  // Keep the entries and revision unchanged. No release or credentials are created.
  const registry = restored.sources.registry.path
  const originalRegistry = fs.readFileSync(file(registry))
  put(registry,Buffer.concat([originalRegistry,Buffer.from('\n')]))
  const different = runWriter()
  assert.equal(different.status,restored.status,different.message)
  assert.notEqual(different.refusal.sha256,before.receiptSha256)
  assert.deepEqual(different.review,restored.review)
  assert.deepEqual(rows(),indexed)
  assert.equal(digest(file(note)),indexed[0].sha256)
  put(registry,originalRegistry)

  // Keep size and problem identity intact. A caller's altered metric is
  // invalid even when the rest of the record still names the same report.
  const changed = JSON.parse(bytes)
  const metrics = changed.problems.find(p => p.gate === style.id).metrics
  metrics.nearestApprovedDistance += 1
  const conflict = put(note,JSON.stringify(changed,null,2)+'\n')
  assert.notEqual(conflict,indexed[0].sha256)
  assert.throws(readBack,/publication evidence changed|file_or_byte_budget/)
  assert.equal(runWriter().status,'natural_frame_evidence_unavailable')
  assert.equal(digest(file(note)),conflict)
  put(note,bytes)
  const oldHead = fs.readFileSync(file(descriptor.previousSnapshot.path))
  const prior = JSON.parse(oldHead)
  assert.equal(prior.tick,evidence.world.tick)
  assert.notEqual(prior.stateVersion,evidence.world.stateVersion)
  put(store,oldHead)
  const stale = runWriter()
  assert(['current_natural_map_candidate_missing','stale_natural_map_snapshot','natural_frame_evidence_unavailable'].includes(stale.status))
  assert.equal(stale.refusal,undefined)
  put(store,fs.readFileSync(store))
  assert.deepEqual(rows(),indexed)
  assert.equal(digest(file(refusalPath)),before.receiptSha256)
  assert.deepEqual(protectedPaths.map(digest),original)
  assert.deepEqual(readBack(),before)
  // An existing row claiming another digest cannot be fixed by an upsert.
  const db = new DatabaseSync(dbPath)
  try {
    const update = db.prepare('UPDATE artifacts SET run_id=?, sha256=? WHERE logical_path=?')
    update.run('wrong-run', indexed[0].sha256, note)
    const wal = digest(dbPath+'-wal')
    assert(wal)
    assert.throws(readBack,/conflicting diagnostic evidence index/)
    assert.equal(digest(dbPath+'-wal'),wal)
    update.run(indexed[0].run_id,'0'.repeat(64),note)
  } finally { db.close() }
  const closedCatalog = ['', '-wal', '-shm', '-journal'].map(suffix => digest(dbPath+suffix))
  assert.throws(readBack,/conflicting diagnostic evidence index/)
  assert.deepEqual(['', '-wal', '-shm', '-journal'].map(suffix => digest(dbPath+suffix)),closedCatalog)
  const rejected = runWriter()
  assert.equal(rejected.status,'natural_frame_evidence_unavailable')
  assert.match(rejected.message,/conflicting diagnostic evidence index/)
  assert.deepEqual({...rows()[0]}, {...indexed[0],sha256:'0'.repeat(64)})
  assert.equal(digest(file(note)),indexed[0].sha256)

  t.diagnostic(JSON.stringify({worldId, tick:prior.tick, staleVersion:prior.stateVersion, stale:stale.status,
    currentVersion:frame.snapshot.stateVersion, eventCursor:frame.snapshot.eventCursor, receipt:before.receiptSha256,
    interrupted:interrupted.status,retry:restored.status,differentReceipt:different.refusal.sha256,
    indexConflict:rejected.status, evidence,
    indexRows:indexed.length, problemSha256:indexed[0].sha256, bytes:bytes.length, conflict}))
})

test('registered diagnostic loss cannot be hidden by a retry with the same or a conflicting digest', async t => {
  const fixture = await isolatedPublication(t)
  if (!fixture) return
  const {before,root,dataRoot,runWriter,readBack} = fixture
  if (before?.status !== 'refused' || !before.failed) return t.skip('requires a measured diagnostic failure')
  const {DatabaseSync} = await import('node:sqlite')
  const first = runWriter()
  assert.equal(first.refusal?.sha256,before.receiptSha256,first.message)
  const logical = path.posix.dirname(first.review.report.path)+'/diagnostic-problem.json'
  const file = path.join(root,logical)
  const dbPath = path.join(dataRoot,'catalog','ai-pet-world-catalog.sqlite')
  const getRow = db => db.prepare('SELECT * FROM artifacts WHERE logical_path=?').get(logical)
  const db = new DatabaseSync(dbPath)
  let original
  try { original = getRow(db) }
  finally { db.close() }
  assert.equal(original.sha256,digest(file))
  const catalog = () => ['', '-wal', '-shm', '-journal'].map(suffix => digest(dbPath+suffix))
  const results = []
  for (const conflict of [false,true]) {
    if (conflict) {
      const index = new DatabaseSync(dbPath)
      try { index.prepare('UPDATE artifacts SET sha256=? WHERE logical_path=?').run('0'.repeat(64),logical) }
      finally { index.close() }
    }
    // Move only a file from the private writer. Keep any unexpected copy
    // the old implementation recreated so both outcomes are observable.
    if (fs.existsSync(file)) fs.renameSync(file,file+(conflict ? '.unexpected' : '.detached'))
    assert.equal(digest(file),null)
    const snapshot = catalog()
    let query
    try { query = readBack().status }
    catch (error) {
      if (!/registered diagnostic evidence missing|conflicting diagnostic evidence index/.test(error.message)) throw error
      query = 'rejected'
    }
    assert.deepEqual(catalog(),snapshot,'a read created or changed catalog files')
    assert.equal(digest(file),null)
    const retry = runWriter()
    const reopened = new DatabaseSync(dbPath)
    try { assert.deepEqual({...getRow(reopened)}, {...original,sha256:conflict ? '0'.repeat(64) : original.sha256}) }
    finally { reopened.close() }
    assert.equal(digest(path.join(root,first.refusal.path)),before.receiptSha256)
    assert.equal(digest(path.join(root,store)),first.sources.store.sha256)
    results.push({conflict,query,status:retry.status,reason:retry.message,after:digest(file)})
  }
  t.diagnostic(JSON.stringify({receipt:before.receiptSha256,indexed:original.sha256,results}))
  for (const result of results) {
    assert.equal(result.after,null,'registered evidence was silently reconstructed')
    assert.equal(result.status,'natural_frame_evidence_unavailable')
    assert.match(result.reason,/registered diagnostic evidence missing|conflicting diagnostic evidence index/)
    assert.equal(result.query,'rejected')
  }
})

test('diagnostic refusal sees a registration still in the live catalog WAL', async t => {
  const fixture = await isolatedPublication(t)
  if (!fixture) return
  const {before,root,dataRoot,runWriter,readBack,initializeCatalog} = fixture
  if (before?.status !== 'refused' || !before.failed) return t.skip('requires a measured diagnostic failure')
  const {DatabaseSync} = await import('node:sqlite')
  const dbPath = path.join(dataRoot,'catalog','ai-pet-world-catalog.sqlite')
  initializeCatalog()
  const earlier = new DatabaseSync(dbPath)
  try {
    earlier.exec('PRAGMA wal_checkpoint(TRUNCATE); BEGIN')
    const count = () => earlier.prepare('SELECT count(*) AS n FROM artifacts').get().n
    assert.equal(count(),0)
    assert.deepEqual(readBack(),before)
    const first = runWriter()
    assert.equal(first.refusal?.sha256,before.receiptSha256,first.message)
    assert.equal(count(),0,'the original catalog reader must still see its old snapshot')
    const file = path.join(root,path.posix.dirname(first.review.report.path),'diagnostic-problem.json')
    fs.renameSync(file,file+'.detached')
    const size = fs.statSync(dbPath+'-wal').size
    assert(size>0)
    const revisions = () => [digest(dbPath),digest(dbPath+'-wal'),fs.statSync(dbPath+'-shm').size]
    const snapshot = revisions()
    assert.throws(readBack,/registered diagnostic evidence missing/)
    assert.deepEqual(revisions(),snapshot)
    assert.equal(digest(file),null)
    const result = runWriter()
    assert.equal(result.status,'natural_frame_evidence_unavailable')
    assert.match(result.message,/registered diagnostic evidence missing/)
    assert.equal(digest(file),null)
    assert.equal(count(),0)
    earlier.exec('ROLLBACK')
    assert.equal(count(),1)
    t.diagnostic(JSON.stringify({receipt:first.refusal.sha256,walBytesAtRead:size,oldRows:0,committedRows:count(),
      read:'rejected',retry:result.status,reason:result.message,after:digest(file)}))
  } finally { earlier.close() }
})
