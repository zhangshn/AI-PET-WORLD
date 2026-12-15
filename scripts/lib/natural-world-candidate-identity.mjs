import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {baselineDigest} from './natural-world-baseline-proof.mjs'

const worldId='mvp-natural-world-001'
const storePath='data/world-runtime/mvp-natural-owner-001/'+worldId+'.json'
export const candidateHome='.runtime/ai-painter/natural-world-live-map-candidates/'+worldId
export const originalCandidateKey='c9dc2d0904b8969143d422199c1e81ee3a26626c5669b8e94948f92d76047925'
const originalReservation=candidateHome+'/'+originalCandidateKey+'/reservation.json'
const originalReservationSha='55bae4a51a72b120396ce2180f0021d97c5501a6543298182fbbf366a90ee775'
const identitySource='scripts/lib/natural-world-candidate-identity.mjs'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')

export function naturalCandidateKey(identity){
  assert.equal(identity.stage,2)
  assert.equal(identity.world.worldId,worldId)
  assert.equal(identity.store.path,storePath)
  for(const ref of [identity.store,identity.descriptor,identity.model.checkpoint,identity.numericSource,...identity.programs])
    assert(/^[0-9a-f]{64}$/.test(ref.sha256))
  return baselineDigest(identity)
}

// Both callers start from the same enrolled CPU renderer. Its original sealed
// snapshot keeps its original key even after the installed programs change.
export function identifyNaturalCandidate({world,store,descriptor},read){
  const reservation=read(originalReservation,256*1024)
  assert.equal(sha(reservation),originalReservationSha,'renderer enrollment changed')
  const template=JSON.parse(reservation).plan.identityPayload
  assert.equal(naturalCandidateKey(template),originalCandidateKey)
  assert.deepEqual(world,template.world)
  assert.equal(store.path,storePath)
  assert.equal(descriptor.path,'.runtime/ai-painter/natural-world-live-map-inputs/'+worldId+'/'+store.sha256+'/input.json')
  if(store.sha256===template.store.sha256){
    assert.deepEqual(descriptor,template.descriptor,'original world input differs from its enrollment')
    return {key:originalCandidateKey,payload:template}
  }
  const programs=[...template.programs.map(ref=>ref.path),identitySource].map(path=>{
    const bytes=read(path,4*1024*1024)
    return {path,sha256:sha(bytes),bytes:bytes.length}
  })
  const payload={...template,world,store,descriptor,programs}
  return {key:naturalCandidateKey(payload),payload}
}

export function candidateRequestDirectory(key){
  assert(/^[0-9a-f]{64}$/.test(key),'invalid candidate key')
  return candidateHome+'/requests/'+key
}

// A dispatch is private diagnostic scope. Validate its actual start time again
// when reading the receipt, so historic candidates remain readable after expiry.
export function verifyCandidateDispatch(plan,dispatch,proof,startedMs){
  assert.equal(dispatch.mode,'one_current_native_cpu_candidate')
  assert.equal(dispatch.key,plan.key)
  assert.equal(dispatch.planSha256,baselineDigest(plan))
  assert.equal(dispatch.storeSha256,plan.store.sha256)
  assert.equal(dispatch.descriptorSha256,plan.descriptor.sha256)
  const start=Date.parse(dispatch.issuedAtUtc),end=Date.parse(dispatch.startBeforeUtc)
  assert(start<=startedMs && startedMs<end && end-start<=600000,'invalid diagnostic start window')
  assert.deepEqual(proof.store,plan.store)
  assert.deepEqual(proof.descriptor,plan.descriptor)
  assert.deepEqual(proof.identity,plan.identity)
  assert.deepEqual([proof.tick,proof.stateVersion,proof.eventCursor],[plan.tick,plan.stateVersion,plan.eventCursor])
  assert.deepEqual(proof.input.shape,[1,23,768,1024])
  assert(Number.isSafeInteger(proof.input.instances) && proof.input.instances>0)
  for(const hash of [proof.input.tensorSha256,proof.input.objectTableSha256])assert(/^[0-9a-f]{64}$/.test(hash))
  for(const code of [proof.input.seasonCode,proof.input.ecologyCode])assert(Array.isArray(code)&&code.length>0)
  assert.equal(proof.forwards,0)
  return proof.input
}
