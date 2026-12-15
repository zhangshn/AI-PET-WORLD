import assert from 'node:assert/strict'
import fs from 'node:fs'
import {test} from 'node:test'
import {currentNaturalCandidate,naturalCandidateKey,verifyNativeCandidateRasters} from '../prepare-natural-world-live-map-candidate.mjs'
import {identifyNaturalCandidate, verifyCandidateDispatch, originalCandidateKey} from '../lib/natural-world-candidate-identity.mjs'
import {digest,json,safe} from '../lib/world-initialized-evolution.mjs'
const base='.runtime/ai-painter/controller-repair-reviews/',before=json(base+'natural-world-current-map-render-227-20261103/preflight.json')
test('candidate key binds current snapshot, condition, trained model and executed numeric code',()=>{
  const p=before.plan.identityPayload;assert.equal(naturalCandidateKey(p),before.key)
  for(const mutate of [v=>v.store.sha256='a'.repeat(64),v=>v.descriptor.sha256='b'.repeat(64),v=>v.model.checkpoint.sha256='c'.repeat(64),v=>v.programs[0].sha256='d'.repeat(64)]){
    const v=structuredClone(p);mutate(v);assert.notEqual(naturalCandidateKey(v),before.key)
  }
  assert.throws(()=>naturalCandidateKey({...p,stage:0}));assert.throws(()=>naturalCandidateKey({...p,world:{worldId:'foreign'}}))
})
test('the existing historical native bytes validate the complete float-to-PNG mapping; a changed float or pixel digest fails',async()=>{
  const old=base+'world-first-current-rgb-192-20261103/run/',out=json(old+'inference-result.json')
  const npy=fs.readFileSync(safe(old+'natural-world-native1024.npy')),png=fs.readFileSync(safe(old+'natural-world-native1024.png'))
  await verifyNativeCandidateRasters(npy,png,out.outputPixelSha256,out.output.sha256)
  await assert.rejects(verifyNativeCandidateRasters(npy,png,'0'.repeat(64),out.output.sha256))
  const wrong=Buffer.from(npy);wrong.writeFloatLE(Number.NaN,wrong.length-4)
  await assert.rejects(verifyNativeCandidateRasters(wrong,png,out.outputPixelSha256,out.output.sha256))
})
test('unknown action never opens the worker or a supplied image',async()=>{
  await assert.rejects(currentNaturalCandidate('force'))
})

test('the private reviewer and renderer keep the sealed key and bind installed program changes on later world revisions',()=>{
  const original=before.plan.identityPayload,read=file=>fs.readFileSync(safe(file))
  const source={world:original.world,store:original.store,descriptor:original.descriptor}
  assert.deepEqual(identifyNaturalCandidate(source,read),{key:originalCandidateKey,payload:original})
  const sha='b'.repeat(64),store={...source.store,sha256:sha}
  const descriptor={path:source.descriptor.path.replace(original.store.sha256,sha),sha256:'c'.repeat(64)}
  const later={world:source.world,store,descriptor}
  const current=identifyNaturalCandidate(later,read)
  assert.equal(current.key,naturalCandidateKey(current.payload))
  assert.deepEqual(current.payload.model,original.model)
  const altered=identifyNaturalCandidate(later,file=>file===original.programs[0].path?Buffer.concat([read(file),Buffer.from(' ')]):read(file))
  assert.notEqual(altered.key,current.key)
  assert.throws(()=>identifyNaturalCandidate({...source,descriptor:{...source.descriptor,sha256:descriptor.sha256}},read))
})

test('diagnostic dispatch binds one exact plan, independently read input and original start window',()=>{
  const plan=before.plan
  const proof={store:plan.store,descriptor:plan.descriptor,identity:plan.identity,tick:plan.tick,stateVersion:plan.stateVersion,eventCursor:plan.eventCursor,
    forwards:0,input:{tensorSha256:'1'.repeat(64),objectTableSha256:'2'.repeat(64),shape:[1,23,768,1024],instances:52,seasonCode:[0,0,1,0],ecologyCode:[0,0,1,0,0,0,0]}}
  const start=Date.parse('2026-12-10T00:00:00Z')
  const dispatch={mode:'one_current_native_cpu_candidate',key:plan.key,storeSha256:plan.store.sha256,descriptorSha256:plan.descriptor.sha256,
    planSha256:digest(plan),issuedAtUtc:new Date(start).toISOString(),startBeforeUtc:new Date(start+600000).toISOString()}
  assert.deepEqual(verifyCandidateDispatch(plan,dispatch,proof,start),proof.input)
  for(const time of [start-1,start+600000,NaN])assert.throws(()=>verifyCandidateDispatch(plan,dispatch,proof,time))
  for(const [d,p] of [[{...dispatch,key:'3'.repeat(64)},proof],[{...dispatch,planSha256:'4'.repeat(64)},proof],
    [dispatch,{...proof,stateVersion:plan.stateVersion+1}],[dispatch,{...proof,forwards:1}],[dispatch,{...proof,descriptor:proof.store}]]){
    assert.throws(()=>verifyCandidateDispatch(plan,d,p,start))
  }
})
