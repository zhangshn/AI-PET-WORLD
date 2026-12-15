import assert from 'node:assert/strict'
import fs from 'node:fs'
import {test} from 'node:test'
import {assertNaturalFrameRenderSnapshot, readCurrentNaturalFrameCandidate} from '../lib/natural-current-frame-source.mjs'
import {compareNaturalFrameSourceSnapshots as compare,inspectNaturalFrameRgbPng as inspect} from '../../src/world/game-map-frame/natural-frame-snapshot.mjs'
import {bound,json,sha} from '../lib/world-initialized-evolution.mjs'
const reports='.runtime/ai-painter/controller-repair-reviews/'
const strict=ref=>JSON.parse(bound(ref))
const readback=json(reports+'natural-frame-snapshot-contract-225-20261103/inspection.json')
const original=readback.history,now=readback.current
const older={record:strict(original.immutableRecord),fileSha256:original.immutableRecord.sha256,descriptor:strict(original.descriptor),descriptorSha256:original.descriptor.sha256}
const currentDescriptor=strict(now.descriptor)
const current={record:strict(currentDescriptor.currentSnapshot),fileSha256:now.file.sha256,descriptor:currentDescriptor,descriptorSha256:now.descriptor.sha256}
test('real first-day native result and final-day snapshot differ despite identical 23 spatial channels and object table',()=>{
  const different=compare(current,older)
  assert.deepEqual(different,readback.comparison);assert.equal(different.sameSnapshot,false)
  for(const k of ['tick','stateVersion','eventCursor','logicalEndUtc','factHash','statePayloadSha256','descriptorSha256'])assert(different.mismatched.includes(k))
  assert(!different.mismatched.includes('geometrySha256')&&!different.mismatched.includes('channels')&&!different.mismatched.includes('objects'))
})
test('foreign owner, stale revision, missing committed state and an altered channel cannot certify a current frame',()=>{
  for(const [key,value] of [['stateVersion',current.record.stateVersion-1],['factHash','0'.repeat(64)]]){
    assert.throws(()=>compare(current,{...current,descriptor:{...current.descriptor,[key]:value}}))
  }
  const other=structuredClone(current);other.record.ownerId=other.descriptor.identity.ownerId='foreign-owner'
  assert(compare(current,other).mismatched.includes('ownerId'))
  const channel=structuredClone(current);channel.descriptor.channels[0].sha256='f'.repeat(64)
  assert(compare(current,channel).mismatched.includes('channels'))
  assert.throws(()=>compare(current,{...current,record:{...current.record,worldState:{}}}))
})
test('fixture quality flags and an actual weather release do not yield authority even when source inputs match',()=>{
  assert.equal(readback.registeredReleases.length,3);assert(readback.registeredReleases.every(x=>x.scope==='world_evolution'))
  const claimed={...current,vj1Status:'vj_1_passed',vj2Status:'vj_2_passed',published:true,canShowInWorld:true,
    release:current.descriptor.capabilityRelease}
  assert.deepEqual(compare(current,claimed),{sameSnapshot:true,mismatched:[]})
  assert.deepEqual(compare(current,{...older,...{tags:['approved','world_page_ready']}}),readback.comparison)
  assert.equal(original.published,false);assert.equal(original.reviewCount,0)
})
test('the recorded RGB PNG requires both real file and decoded pixel identity',async()=>{
  const bytes=bound(original.png),actual=await inspect(bytes,original.png.sha256,original.pixelSha256)
  assert.deepEqual([actual.width,actual.height],[1024,768])
  await assert.rejects(inspect(bytes,'a'.repeat(64),original.pixelSha256),/file bytes/)
  await assert.rejects(inspect(bytes,original.png.sha256,'b'.repeat(64)),/decoded pixels/)
  const invalid=bytes.subarray(0,120)
  await assert.rejects(inspect(invalid,sha(invalid),original.pixelSha256))
})

test('the actual render input must belong to the same day-30 revision as its outer descriptor', () => {
  const home = '.runtime/ai-painter/natural-world-live-map-candidates/mvp-natural-world-001/'
  const revisions = [
    ['c9dc2d0904b8969143d422199c1e81ee3a26626c5669b8e94948f92d76047925', '62526088ad326f0035805e9ab8bfe8439a942eab3f047f63f01c6f8772621b58'],
    ['6a23a531425a3253e7083eb75ef785d114a2575a0d3100de37ea7e9f9e767ab5', '9a5ef8f0d6cc6301306daa62579b0c84f88cfd9c01a652eb51fca21134820bec'],
  ].map(([key, sha256]) => {
    const candidate = strict({path:home + key + '/candidate.json', sha256})
    const descriptor = strict(candidate.descriptor)
    const record = strict(descriptor.currentSnapshot)
    const render = strict(candidate.execution)
    const decoded = {tensorSha256:render.inputs.tensorSha256,objectInstanceTable:descriptor.objectInstanceTable,
      renderInputs:descriptor.renderInputs}
    const verify = input => assertNaturalFrameRenderSnapshot(record, descriptor.head, candidate.descriptor, input, decoded)
    verify(render)
    return {record, render, verify}
  })
  const [before, after] = revisions
  assert.deepEqual(revisions.map(({record}) => [record.tick, record.stateVersion]), [[30,31], [30,32]])
  assert.deepEqual(before.render.provenance.committedWeather, after.render.provenance.committedWeather)
  assert.equal(before.render.inputs.objectTableSha256,after.render.inputs.objectTableSha256)
  assert.notEqual(before.render.inputs.tensorSha256,after.render.inputs.tensorSha256)
  const swapped = structuredClone(after.render)
  swapped.inputs.tensorSha256 = before.render.inputs.tensorSha256
  assert.throws(() => after.verify(swapped), /render tensor differs/)
  for (const change of [
    r => { r.inputs.objectTableSha256 = '0'.repeat(64) },
    r => { r.inputs.instances-- },
    r => { r.inputs.shape[1]-- },
    r => { r.inputs.seasonCode = [1,0,0,0] },
    r => { r.inputs.ecologyCode = [1,0,0,0,0,0,0] },
    r => { r.inputs.seasonCode = [] },
    r => { r.inputs.ecologyCode[0] = 0.5 },
    r => { r.provenance.committedWeather = null },
    r => { r.provenance.weatherFieldsEncoded = ['rain'] },
    r => { r.provenance.executionQualificationGranted = true },
  ]) {
    const changed = structuredClone(after.render)
    change(changed)
    assert.throws(() => after.verify(changed), {code:'ERR_ASSERTION'})
  }
  for (const key of ['path', 'sha256']) {
    const render = structuredClone(after.render)
    render.provenance.snapshot[key] = before.render.provenance.snapshot[key]
    assert.throws(() => after.verify(render), /render input snapshot differs/)
  }
  for (const key of ['stateVersion', 'eventCursor', 'factHash', 'eventSha256']) {
    const render = structuredClone(after.render)
    render.provenance[key] = before.render.provenance[key]
    assert.throws(() => after.verify(render))
  }
  const foreign = structuredClone(after.render)
  foreign.identity.worldId = 'foreign-world'
  assert.throws(() => after.verify(foreign))
})

test('render receipts must match the enrolled worker, model states and saved native floats', async t => {
  const view = await readCurrentNaturalFrameCandidate()
  const candidateBytes = fs.readFileSync(view.sources.candidate.path)
  const candidate = JSON.parse(candidateBytes)
  const executionBytes = fs.readFileSync(candidate.execution.path)
  const render = JSON.parse(executionBytes)
  function substitute(t, replacements) {
    const read = fs.readSync
    const seen = new Set()
    t.mock.method(fs, 'readSync', function (fd, buffer, offset, length, position) {
      const n = read.call(this, fd, buffer, offset, length, position)
      if (position !== 0) return n
      const bytes = buffer.subarray(offset, offset + n)
      for (const [original, replacement] of replacements) {
        if (bytes.equals(original)) {
          assert.equal(replacement.length, n)
          replacement.copy(bytes)
          seen.add(original)
          break
        }
      }
      return n
    })
    return () => assert.equal(seen.size, replacements.length)
  }
  const workerBytes = fs.readFileSync(view.sources.candidate.path.replace(/candidate\.json$/, 'worker-start.json'))
  const guardBase = '.runtime/ai-painter/owned-worker-guards/' + render.guard
  const cleanupBytes = fs.readFileSync(guardBase + '-native/cleanup-observation.json')
  const cleanup = JSON.parse(cleanupBytes)
  const replace = (bytes, from, to) => {
    const result = Buffer.from(bytes.toString().replace(from, to))
    assert(!result.equals(bytes))
    return result
  }
  const wrongPid = replace(workerBytes, render.pid, render.pid + 1)
  for (const [name, original, altered, message] of [
    ['another worker', workerBytes, wrongPid, /worker start differs/],
    ['another request', workerBytes, replace(workerBytes, candidate.key, '0'.repeat(64)), /worker start differs/],
    ['another owner', cleanupBytes, replace(cleanupBytes, cleanup.ownerPid, cleanup.ownerPid + 1), /cleanup differs/],
  ]) {
    await t.test(name, async t => {
      const check = substitute(t, [[original, altered]])
      await assert.rejects(readCurrentNaturalFrameCandidate(), message)
      check()
    })
  }
  await t.test('even mutually consistent process receipts must identify the renderer command', async t => {
    const started = fs.readFileSync(guardBase + '-started.json')
    const owned = fs.readFileSync(candidate.owned.path)
    const native = JSON.parse(Buffer.from(cleanup.bindingBase64, 'base64'))
    const original = native.guard.commandSha256
    native.guard.commandSha256 = '0'.repeat(64)
    native.guardSha256 = sha(Buffer.from(JSON.stringify(native.guard)))
    const binding = Buffer.from(JSON.stringify(native)).toString('base64')
    const changed = replace(owned, cleanup.bindingBase64, binding)
    const check = substitute(t, [
      [candidateBytes, replace(candidateBytes, candidate.owned.sha256, sha(changed))],
      [owned, changed],
      [cleanupBytes, replace(cleanupBytes, cleanup.bindingBase64, binding)],
      [started, replace(started, original, native.guard.commandSha256)],
    ])
    await assert.rejects(readCurrentNaturalFrameCandidate(), /renderer command differs/)
    check()
  })
  await t.test('worker evidence replaced between inspection and use', t => {
    const check = substitute(t, [[workerBytes, wrongPid]])
    assert.throws(() => view.assertCurrent(), {code:'stale_natural_map_snapshot'})
    check()
  })
  for (const [field, message] of [
    ['parentState', /render parent state differs/],
    ['nativeParameters', /render parameters differ/],
    ['nativeState', /render native state differs/],
    ['outputFloatNchwSha256', /render output tensor differs from saved native floats/],
  ]) {
    await t.test(field, async t => {
      const altered = Buffer.from(executionBytes.toString().replace(render[field], 'f'.repeat(64)))
      const alteredCandidate = Buffer.from(candidateBytes.toString().replace(candidate.execution.sha256, sha(altered)))
      const check = substitute(t, [[candidateBytes, alteredCandidate], [executionBytes, altered]])
      await assert.rejects(readCurrentNaturalFrameCandidate(), message)
      check()
    })
  }
  const npy = fs.readFileSync(candidate.artifacts['native-rgb.npy'].path)
  for (const [type, order] of [
    ['reordered', "'fortran_order': False, 'descr': '<f4'"],
    ['wrong endian', "'fortran_order': False, 'descr': '>f4'"],
    ['wrong storage order', "'fortran_order': True,  'descr': '<f4'"],
  ]) {
    await t.test('NPY dictionary ' + type, async t => {
      const replacement = Buffer.from(npy)
      const index = npy.indexOf("'descr': '<f4', 'fortran_order': False")
      assert(index >= 10 && index < 10 + npy.readUInt16LE(8))
      replacement.write(order, index, 'ascii')
      const update = bytes => bytes.toString().replace(sha(npy), sha(replacement))
      const altered = Buffer.from(update(executionBytes))
      const alteredCandidate = Buffer.from(update(candidateBytes).replace(candidate.execution.sha256, sha(altered)))
      const check = substitute(t, [[candidateBytes, alteredCandidate], [executionBytes, altered], [npy, replacement]])
      if (type === 'reordered') assert.equal((await readCurrentNaturalFrameCandidate()).token, view.token)
      else await assert.rejects(readCurrentNaturalFrameCandidate(), /native RGB layout differs/)
      check()
    })
  }
  await view.assertCurrent()
})

test('native RGB identity cannot hide a second display or a rotated raster behind the reviewed plane', async t => {
  const {crc32,deflateSync}=await import('node:zlib')
  const {default:sharp}=await import('sharp')
  const frame=await readCurrentNaturalFrameCandidate()
  const bytes=frame.readImage()
  const pixelSha=frame.image.pixelSha256
  assert.equal(bytes.toString('ascii',12,16),'IHDR')
  assert.equal(bytes.toString('ascii',bytes.length-8,bytes.length-4),'IEND')
  const uint=n=>{const out=Buffer.alloc(4);out.writeUInt32BE(n);return out}
  const chunk=(type,data)=>{
    const body=Buffer.concat([Buffer.from(type),data])
    return Buffer.concat([uint(data.length),body,uint(crc32(body))])
  }
  const verify=input=>inspect(input,sha(input),pixelSha)
  const firstPlane=async input=>assert.equal(sha(await sharp(input).raw().toBuffer()),pixelSha)
  await t.test('APNG has the same first RGB but changes a pixel on its next frame',async()=>{
    const control=(sequence,w,h)=>chunk('fcTL',Buffer.concat([
      uint(sequence),uint(w),uint(h),Buffer.alloc(8),Buffer.from([0,1,0,1,0,0]),
    ]))
    const rgb=await sharp(bytes).raw().toBuffer()
    const patch=Buffer.from([0,rgb[0]^255,rgb[1],rgb[2]])
    const extra=Buffer.concat([
      bytes.subarray(0,33),chunk('acTL',Buffer.concat([uint(2),uint(0)])),
      control(0,1024,768),bytes.subarray(33,-12),
      control(1,1,1),chunk('fdAT',Buffer.concat([uint(2),deflateSync(patch)])),bytes.subarray(-12),
    ])
    await firstPlane(extra)
    await assert.rejects(verify(extra),/single static RGB/)
  })
  await t.test('display orientation must preserve the reviewed positions',async()=>{
    // TIFF orientation in a PNG eXIf chunk. 1 is unchanged, 6 rotates 90 degrees.
    const oriented=value=>{
      const tag=Buffer.from('49492a0008000000010012010300010000000100000000000000','hex')
      tag.writeUInt16LE(value,18)
      return Buffer.concat([bytes.subarray(0,33),chunk('eXIf',tag),bytes.subarray(33)])
    }
    const normal=oriented(1),rotated=oriented(6)
    assert.equal((await verify(normal)).pixelSha256,pixelSha)
    await firstPlane(rotated)
    const {info}=await sharp(rotated).autoOrient().raw().toBuffer({resolveWithObject:true})
    assert.deepEqual([info.width,info.height],[768,1024])
    await assert.rejects(verify(rotated),/orientation/)
  })
  assert.equal(sha(frame.readImage()),frame.image.sha256)
  await frame.assertCurrent()
})
