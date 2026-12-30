import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {win32} from 'node:path'
import {isDeepStrictEqual} from 'node:util'
import sharp from 'sharp'
import {validateNativeJobReceipt} from './ai-painter-owned-worker-native-v1.mjs'
import {baselineDigest} from './natural-world-baseline-proof.mjs'
import {createEvolutionInputReader} from './natural-world-evolution-input.mjs'
import {candidateHome, candidateRequestDirectory, identifyNaturalCandidate, naturalCandidateKey, originalCandidateKey, verifyCandidateDispatch} from './natural-world-candidate-identity.mjs'
import {inspectNaturalFrameRgbPng} from '../../src/world/game-map-frame/natural-frame-snapshot.mjs'
import {assembleNaturalCurrentFrame,staleNaturalMap} from '../../src/world/game-map-frame/natural-current-frame.mjs'

const worldId='mvp-natural-world-001',ownerId='mvp-natural-owner-001'
const storePath='data/world-runtime/'+ownerId+'/'+worldId+'.json'
const inputs='.runtime/ai-painter/natural-world-live-map-inputs/'+worldId+'/'
const hash=b=>createHash('sha256').update(b).digest('hex')
const parse=bytes=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
const binding=(path,bytes)=>({path,sha256:hash(bytes),bytes:bytes.length})
const pair=b=>({path:b.path,sha256:b.sha256})
const MiB=1024**2
// The enrolled renderer uses these ordered one-hot vocabularies in addition to its 23 spatial planes.
const seasons = ['dry_season', 'dry_to_wet_transition', 'wet_season', 'wet_to_dry_transition']
const landscapes = ['bamboo-grove', 'dry-dipterocarp-woodland', 'forested-low-mountain',
  'grassland-forest-transition', 'seasonal-evergreen-semi-evergreen-forest', 'tropical-forest-glade', 'wet-season-drainage-hollow']

function checkRegime(code, value, vocabulary, name) {
  const index = vocabulary.indexOf(value)
  assert(index >= 0, 'unknown renderer ' + name)
  assert.deepEqual(code, vocabulary.map((_, i) => Number(i === index)), 'render ' + name + ' differs from world')
}

// Compare the renderer's recorded input against the authenticated Store and the decoded channels.
export function assertNaturalFrameRenderSnapshot(record, storeRef, descriptorRef, render, decoded) {
  const identity = Object.fromEntries(['ownerId','playerId','worldId','worldSeed','worldProfileId','regionId'].map(key => [key, record[key]]))
  assert.deepEqual(render.identity, identity)
  assert.deepEqual(render.store, storeRef)
  assert.deepEqual(render.descriptor, descriptorRef)
  const provenance = render.provenance
  assert.deepEqual(provenance.snapshot, descriptorRef, 'render input snapshot differs from the current descriptor')
  for (const key of ['tick', 'stateVersion', 'eventCursor']) assert.equal(provenance[key], record[key])
  assert.equal(provenance.factHash, record.worldFactsPayloadSha256)
  assert.equal(provenance.eventSha256, record.worldState.payload.environment.evolution.commit.eventSha256)
  assert.deepEqual(provenance.committedWeather, record.worldState.payload.environment.evolution.weather)
  assert.deepEqual(provenance.weatherFieldsEncoded, [])
  assert.equal(provenance.executionQualificationGranted, false)
  assert.deepEqual(render.inputs.shape, [1,23,768,1024])
  assert.equal(render.inputs.instances, decoded.objectInstanceTable.length)
  assert.equal(render.inputs.objectTableSha256, baselineDigest(decoded.objectInstanceTable), 'render object table differs')
  assert.equal(render.inputs.tensorSha256, decoded.tensorSha256, 'render tensor differs from decoded world channels')
  const {season, regionalLandscapeType} = decoded.renderInputs
  assert.deepEqual(season, record.worldState.payload.environment.seasonScenario)
  checkRegime(render.inputs.seasonCode, season.season, seasons, 'season')
  checkRegime(render.inputs.ecologyCode, regionalLandscapeType, landscapes, 'landscape')
}

// The renderer stores interleaved float32 RGB but hashes the original planar tensor.
// Stream one plane at a time and bind its round-to-even uint8 pixels to the verified PNG.
function checkNativeOutput(npy, render) {
  const pixelCount = 1024 * 768
  assert.equal(npy.subarray(0, 8).toString('hex'), '934e554d50590100', 'native RGB requires NPY v1')
  const start = 10 + npy.readUInt16LE(8)
  assert(start <= 512 && npy.length === start + pixelCount * 3 * 4, 'invalid native RGB byte length')
  const header = npy.subarray(10, start).toString('latin1').trim()
  // NPY v1 uses a dictionary. Key order is immaterial, duplicate or extra keys are not.
  assert(header.startsWith('{') && header.endsWith('}'), 'native RGB layout differs')
  const fields = header.slice(1, -1).trim().replace(/,$/, '').split(/,\s*(?=')/).sort()
  assert.deepEqual(fields, ["'descr': '<f4'", "'fortran_order': False", "'shape': (768, 1024, 3)"], 'native RGB layout differs')
  const pixels = new Uint8ClampedArray(pixelCount * 3)
  const plane = Buffer.allocUnsafe(pixelCount * 4)
  const tensor = createHash('sha256')
  for (let channel = 0; channel < 3; channel++) {
    for (let i = 0; i < pixelCount; i++) {
      const index = 3 * i + channel
      const value = npy.readFloatLE(start + 4 * index)
      assert(value >= 0 && value <= 1, 'native RGB float outside [0,1]')
      pixels[index] = Math.fround(value * 255)
      plane.writeFloatLE(value, 4 * i)
    }
    tensor.update(plane)
  }
  assert.equal(tensor.digest('hex'), render.outputFloatNchwSha256, 'render output tensor differs from saved native floats')
  assert.equal(hash(pixels), render.outputPixelSha256, 'native RGB floats differ from decoded pixels')
}

// Replay the producer's worker identity checks without resolving archived absolute
// paths on this machine. All files are read by the bounded snapshot reader.
function checkRendererJob(read, base, reservation, render, owned) {
  const {receipt, ok} = owned
  const {proof, ownerIdentity, guard, streamBytes} = receipt
  const start = parse(read(base + 'worker-start.json', 65536))
  assert.deepEqual([start.key, start.pid, start.guard], [render.key, render.pid, render.guard], 'worker start differs')
  assert.equal(render.job.limitBytes, 8 * 1024 ** 3)
  assert.equal(render.job.cores.length, 2)
  assert.equal(start.job.limitBytes, render.job.limitBytes)
  assert.deepEqual(start.job.cores, render.job.cores)
  assert(render.forwardSeconds > 0 && Date.parse(render.forwardFinishedUtc) >= Date.parse(render.forwardStartedUtc))
  assert.equal(ok, true)
  for (const name of ['liveOwnerCleanupConfirmed', 'cleanupConfirmed', 'guardReleaseConfirmed']) assert.equal(receipt[name], true)
  assert.equal(guard.identity, render.guard)
  assert(/^[a-f0-9-]{36}$/.test(render.guard))
  const guardBase = '.runtime/ai-painter/owned-worker-guards/' + render.guard
  const cleanup = parse(read(guardBase + '-native/cleanup-observation.json', 65536))
  assert(validateNativeJobReceipt({
    proof, ownerPid: ownerIdentity.pid, bindingBase64: cleanup.bindingBase64, ownerClosed: receipt.ownerClosed,
    protocolError: receipt.protocolError, stdoutBytes: streamBytes.stdout, stderrBytes: streamBytes.stderr,
  }), 'invalid native renderer receipt')
  assert.equal(proof.exitCode, 0)
  assert.equal(proof.rootPid, render.pid)
  for (const field of ['ownerPid', 'rootPid', 'rootCreationDateUtc', 'assignedBeforeResume', 'activeProcessesAfterCleanup', 'totalProcesses']) {
    assert.equal(cleanup[field], proof[field], 'renderer cleanup differs: ' + field)
  }
  const native = parse(Buffer.from(cleanup.bindingBase64, 'base64'))
  const started = parse(read(guardBase + '-started.json', 65536))
  assert.deepEqual(started, {...native.guard, ownerIdentity}, 'renderer launcher differs')
  assert.equal(native.guardSha256, hash(JSON.stringify(native.guard)))
  assert.equal(native.guard.identity, render.guard)
  assert.equal(native.guard.runnerPid, reservation.launcherPid)
  assert.equal(native.guard.executableSha256, reservation.plan.identityPayload.interpreterSha256)
  assert.equal(guard.startedEvidence, win32.join(native.scope, guardBase + '-started.json'))
  assert.equal(native.guard.startedEvidence, guard.startedEvidence)
  const worker = 'ml/ai-painter/scripts/render_current_natural_world_candidate.py'
  assert(reservation.plan.identityPayload.programs.some(p => p.path === worker))
  const argv = ['-I', '-B', win32.join(native.scope, worker), render.key]
  assert.equal(native.guard.commandSha256, hash(JSON.stringify(argv)), 'renderer command differs')
}

// The maintained day-30 image has its own sealed enrollment. Changing the
// supervisor must not relabel an old diagnostic as a new render. Only read
// these exact bytes on the same Store and descriptor, after normal lookup.
// No history scan, caller-selected path or transfer of execution authority.
const maintained = {
  key:'6a23a531425a3253e7083eb75ef785d114a2575a0d3100de37ea7e9f9e767ab5',
  candidate:'9a5ef8f0d6cc6301306daa62579b0c84f88cfd9c01a652eb51fca21134820bec',
  reservation:'9ca10d19a23ee07c506a220cfdcb32ffa40f0e331ee88ebfcce10352c7676620',
  store:'c332e70428226a65c4c467ad3a5a8f7b80a79d5820a3b59899b480832ce9f719',
  descriptor:'77d098d4a4b25a411d17060c93bdb7e6bccd2d7a8c5f16ae29801d91181c6d38',
}
function readDiagnosticEnrollment(installed,read){
  const name=candidateHome+'/'+installed.key+'/candidate.json'
  try{return {...installed,candidateBytes:read(name,65536)}}catch(error){
    if(error.code!=='ENOENT'||installed.key===maintained.key||
       installed.payload.store.sha256!==maintained.store||installed.payload.descriptor.sha256!==maintained.descriptor)throw error
    const base=candidateHome+'/'+maintained.key+'/'
    const raw=read(base+'reservation.json',256*1024)
    assert.equal(hash(raw),maintained.reservation,'maintained reservation changed')
    const old=parse(raw).plan.identityPayload
    assert.equal(naturalCandidateKey(old),maintained.key)
    const supervisor=new Set(['scripts/lib/ai-painter-owned-worker-v1.mjs','scripts/lib/ai-painter-owned-worker-native-v1.mjs'])
    const programs=installed.payload.programs.map((row,i)=>supervisor.has(row.path)&&old.programs[i]?.path===row.path?old.programs[i]:row)
    if(!isDeepStrictEqual({...installed.payload,programs},old))throw error
    const candidateBytes=read(base+'candidate.json',65536)
    assert.equal(hash(candidateBytes),maintained.candidate,'maintained candidate changed')
    return {key:maintained.key,payload:old,candidateBytes,absent:name}
  }
}

function fixedMissing(error){
  if(error?.code==='ENOENT')throw Object.assign(new Error('no immutable candidate for current natural map'),{code:'current_natural_map_candidate_missing'})
  throw error
}
export async function readCurrentNaturalFrameCandidate({expectedToken}={}){
  if(expectedToken!==undefined&&!/^[0-9a-f]{64}$/.test(expectedToken))throw staleNaturalMap()
  const root=process.cwd(),reader=createEvolutionInputReader(root)
  const read=(path,max=4*MiB)=>reader.read(path,max)
  const bound=(ref,path,max)=>{
    assert.equal(ref.path,path,'unexpected source path');const bytes=read(path,max)
    assert.equal(hash(bytes),ref.sha256,'immutable source has changed: '+path)
    if(ref.bytes!==undefined)assert.equal(ref.bytes,bytes.length)
    return bytes
  }
  const storeBytes=read(storePath),store=binding(storePath,storeBytes),record=parse(storeBytes)
  assert.equal(record.ownerId,ownerId);assert.equal(record.worldId,worldId)
  const descriptorPath=inputs+store.sha256+'/input.json'
  let descriptorBytes
  try{descriptorBytes=read(descriptorPath,256*1024)}catch(error){if(expectedToken&&error.code==='ENOENT')throw staleNaturalMap();fixedMissing(error)}
  const descriptor=binding(descriptorPath,descriptorBytes),d=parse(descriptorBytes)
  const installed=identifyNaturalCandidate({world:d.identity,store:pair(store),descriptor:pair(descriptor)},read)
  let enrollment
  try{enrollment=readDiagnosticEnrollment(installed,read)}catch(error){
    if(expectedToken&&error.code==='ENOENT')throw staleNaturalMap()
    fixedMissing(error)
  }
  const {key,payload,candidateBytes,absent}=enrollment
  const base=candidateHome+'/'+key+'/'
  const path=base+'candidate.json'
  const candidate=binding(path,candidateBytes),c=parse(candidateBytes)
  // The original enrolled image already has an independently read-back receipt.
  if(key===originalCandidateKey){
    assert.equal(candidate.sha256,'62526088ad326f0035805e9ab8bfe8439a942eab3f047f63f01c6f8772621b58','enrolled current candidate differs')
    const archived={path:'.runtime/ai-painter/controller-repair-reviews/natural-world-current-map-render-227-20261103/repeat.stdout',
      sha256:'b4f72c2a51ead70fcfdff716bc396c2fd664e41adca00181f7d3e8a46a16c3b0'}
    const replay=parse(bound(archived,archived.path,65536))
    assert.equal(replay.cacheHit,true);assert.equal(replay.modelForwardsThisCall,0);assert.deepEqual(replay.candidate,c)
  }
  const reservationBytes=read(base+'reservation.json',256*1024),reservation=parse(reservationBytes)
  assert.equal(c.key,key);assert.deepEqual(reservation.plan.identityPayload,payload)
  if(key!==originalCandidateKey){
    const request=candidateRequestDirectory(key),plan=reservation.plan
    assert.equal(plan.key,key);assert.deepEqual(plan.store,payload.store);assert.deepEqual(plan.descriptor,payload.descriptor)
    assert.deepEqual(plan.identity,payload.world);assert.deepEqual(plan.programs,payload.programs)
    assert.deepEqual([plan.tick,plan.stateVersion,plan.eventCursor],[record.tick,record.stateVersion,record.eventCursor])
    const dispatch=parse(bound(reservation.dispatch,request+'/dispatch.json',65536))
    const input=parse(bound(reservation.independentInput,request+'/input-check.json',65536))
    assert.equal(dispatch.independentInputSha256,reservation.independentInput.sha256)
    assert.deepEqual(verifyCandidateDispatch(plan,dispatch,input,Date.parse(reservation.startedAt)),reservation.independentExpected)
  }
  assert.deepEqual(c.world,payload.world);assert.deepEqual(c.model,payload.model.checkpoint);assert.deepEqual(c.store,pair(store));assert.deepEqual(c.descriptor,pair(descriptor))
  assert.deepEqual([c.tick,c.stateVersion,c.eventCursor],[record.tick,record.stateVersion,record.eventCursor])
  assert.equal(c.status,'current_native_candidate_unpublished');assert.equal(c.published,false);assert.equal(c.formalVisualReviews,0)
  const render=parse(bound(c.execution,base+'render.json',65536)),owned=parse(bound(c.owned,base+'ownership.json',65536))
  assert.deepEqual(render.inputs,reservation.independentExpected)
  assert.equal(render.key,key)
  assert.deepEqual(render.parent,payload.model);assert.deepEqual(render.counts,{checkpointLoads:1,generatorForwards:1,criticForwards:0,gradientCalls:0,optimizerStarts:0,cudaStarts:0,sourceRgbReads:0})
  assert.equal(render.status,'private_native_candidate');assert.equal(render.scope,'diagnostic_unpublished')
  assert.equal(render.published,false);assert.equal(render.formalImageReviews,0);assert.deepEqual(render.outputShape,[1,3,768,1024])
  assert.equal(render.snapshot,payload.numericSource.sha256)
  // identifyNaturalCandidate authenticated this immutable enrollment in the
  // same reader. Its migration receipt is independent of the later reservation.
  const enrolled = parse(read(candidateHome+'/'+originalCandidateKey+'/reservation.json',256*1024)).plan
  assert.deepEqual(reservation.plan.trainingSource, enrolled.trainingSource)
  assert.deepEqual(reservation.plan.nativeSource, payload.numericSource)
  bound(payload.numericSource, enrolled.nativeSource.path, 256*1024)
  const migration = parse(bound(enrolled.trainingSource, enrolled.trainingSource.path, 256*1024))
  assert.deepEqual(migration.parentBindings, payload.model)
  assert.equal(migration.parentParameterSha256, migration.nativeParameterSha256)
  assert.equal(render.parentState, migration.parentStateSha256, 'render parent state differs from enrolled model')
  assert.equal(render.nativeParameters, migration.nativeParameterSha256, 'render parameters differ from enrolled migration')
  assert.equal(render.nativeState, migration.before.modelStateSha256, 'render native state differs from enrolled migration')
  checkRendererJob(read,base,reservation,render,owned)
  assert.equal(render.outputPixelSha256,c.pixelSha256)
  const n='native-rgb.npy',png='native-rgb.png',imageBytes=bound(c.artifacts[png],base+png,4*MiB)
  for(const name of [n,png]){assert.equal(c.artifacts[name].sha256,render.artifacts[name].sha256);assert.equal(c.artifacts[name].bytes,render.artifacts[name].bytes)}
  checkNativeOutput(bound(c.artifacts[n],base+n,12*MiB), render)
  await inspectNaturalFrameRgbPng(imageBytes,c.artifacts[png].sha256,c.pixelSha256)
  const contract=parse(bound(d.contract,'data/ai-painter/system-governance/ai-painter-complete-map-condition-contract-v1.json',65536)).tensorContract
  assert.equal(contract.channelCount,23)
  assert.equal(contract.modelInput.dtype,'float32')
  assert.equal(contract.modelInput.normalizationFormula,'float32(storage_uint8) / 255.0')
  assert.deepEqual(d.channels.map(ch=>ch.id),contract.channelOrder,'world channel order differs')
  // Stream the same contiguous float32 CHW bytes the native CPU reader passed to Painter.
  // Reuse one plane instead of allocating a second full tensor for a diagnostic read.
  const channelSources=[],tensor=createHash('sha256'),plane=new Float32Array(1024*768)
  for(const ch of d.channels){
    assert(/^[a-z][a-z0-9_]{0,63}$/.test(ch.id),'unexpected channel name')
    const bytes=bound(ch,inputs+store.sha256+'/channels/'+ch.id+'.png',2*MiB)
    const data=await sharp(bytes,{limitInputPixels:1024*768,failOn:'error'}).greyscale().raw().toBuffer({resolveWithObject:true})
    assert.deepEqual([data.info.width,data.info.height,data.info.channels],[1024,768,1]);assert.equal(hash(data.data),ch.pixelSha256)
    const pixels=data.data
    // Capture the adapter's applicability measurements from the same native pixels as the tensor.
    let nonZeroCount=0
    for(let i=0;i<pixels.length;i++){
      const value=pixels[i]
      plane[i]=value/255
      if(value!==0)nonZeroCount++
    }
    tensor.update(plane)
    channelSources.push({...ch,bytes:bytes.length,statistics:{nonZeroCount,nonZeroRatio:nonZeroCount/pixels.length}})
  }
  const directors = record.sourceBindings.filter(b => b.role === 'world_director')
  assert.equal(directors.length, 1)
  const director = parse(bound(d.creation.world_director, directors[0].uri))
  assert.equal(d.creation.world_director.sha256, directors[0].fileSha256)
  assert.equal(director.singleMapEcologyPlan.regionalLandscapeType, d.renderInputs.regionalLandscapeType)
  assertNaturalFrameRenderSnapshot(record,pair(store),pair(descriptor),render,
    {tensorSha256:tensor.digest('hex'),objectInstanceTable:d.objectInstanceTable,renderInputs:d.renderInputs})
  const snapshot={identity:d.identity,tick:record.tick,stateVersion:record.stateVersion,eventCursor:record.eventCursor,storeFileSha256:store.sha256,descriptorSha256:descriptor.sha256}
  // Capture the original reader's entire source set, including the native tensor and
  // enrollment receipts. Callers receive separate objects for display and review.
  const verifiedSources = reader.coverage().refs
  // Queries close over the original geometry. A retained view must not pair
  // that geometry or its image with a modified public layer or state.
  let opened
  const assertCurrent = () => {
    if (opened && !isDeepStrictEqual(opened.view, opened.expected)) throw staleNaturalMap()
    const fresh = createEvolutionInputReader(root)
    try {
      for (const source of verifiedSources) {
        const bytes = fresh.read(source.path, source.bytes)
        if (hash(bytes) !== source.sha256) throw staleNaturalMap()
      }
      if(absent){
        try{fresh.read(absent,65536);throw staleNaturalMap()}catch(error){if(error.code!=='ENOENT')throw error}
      }
      // Take a fresh Store read after the other sources, outside the reader's cache.
      const head = createEvolutionInputReader(root).read(store.path, store.bytes)
      if (hash(head) !== store.sha256) throw staleNaturalMap()
    } catch (error) {
      if (error.code === 'ENOENT' || error.message === 'evolution_input_file_or_byte_budget') throw staleNaturalMap()
      throw error
    }
  }
  const frame=assembleNaturalCurrentFrame({storeBytes,descriptorBytes,snapshot,candidate:c,imageBytes,assertCurrent})
  if(expectedToken!==undefined&&expectedToken!==frame.token)throw staleNaturalMap()
  const view={...frame,renderOrigin:{checkpointSha256:render.parent.checkpoint.sha256,
    ...(absent?{readOnlyHistoricalSupervisor:true,installedCandidateKey:installed.key,sealedCandidateKey:key}:{}),
    generatorForwards:render.counts.generatorForwards,sourceRgbReads:render.counts.sourceRgbReads},
    sources:{store,descriptor,candidate,image:c.artifacts[png],render:c.execution,ownership:c.owned,channels:channelSources}}
  const {query, readImage, assertCurrent:guard, ...data} = view
  opened = {view, expected:{...structuredClone(data), query, readImage, assertCurrent:guard}}
  return view
}
