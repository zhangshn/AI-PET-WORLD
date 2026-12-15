import assert from 'node:assert/strict'
import {BASELINE_IDENTITY,baselineDigest,baselineSha256} from './natural-world-baseline-proof.mjs'

import {roadCoordinatePolicyFile,roadCoordinatePolicyVersion,verifyRoadCoordinateDelta} from './natural-world-road-coordinate-adapter.mjs'
export {roadCoordinateFields} from './natural-world-road-coordinate-adapter.mjs'

export const roadCoordinateTarget = Object.freeze({id:roadCoordinatePolicyFile,version:roadCoordinatePolicyVersion,sha256:'b5347c128cebd35038eae964eadb900e3afa11136faf2d6122c6da8d58be309e'})

const policyFile = 'data/ai-painter/system-governance/mvp-natural-world-road-end-maintenance-v1.json'
const policyContentDigest = '1e81bf2d9881d48a3a30a845d71bfd73f889e51d3eecdca77fb1a699fd1ab90e'
const asRef = v => ({path:v.id,sha256:v.sha256})
const at = r => r.worldState.payload.environment.evolution

export function readRoadMaintenancePolicy(read){
  const raw=read(policyFile,65536),policy=JSON.parse(raw)
  assert.equal(baselineDigest(policy),policyContentDigest,'road policy content changed')
  return {policy,policyRef:{path:policyFile,sha256:baselineSha256(raw)}}
}

export function reconstructRoadGeometry(old,policy,patch,validationSha){
  assert.deepEqual(patch.identity,policy.identity)
  assert.deepEqual(patch.parent,policy.expectedParent)
  assert.equal(baselineDigest(old),policy.beforeGeometrySha256)
  assert.equal(patch.afterDigest,policy.afterGeometrySha256)
  assert.equal(patch.edits.length,policy.regionFields.length)
  const facts=structuredClone(old)
  const changes=patch.edits.map(({collection,sourceId,vertices},i)=>{
    const fieldId=collection+'.'+sourceId+'.polygon'
    assert.equal(fieldId,policy.regionFields[i])
    const poly=facts[collection].find(r=>r.sourceId===sourceId).polygon
    const beforeValueSha256=baselineDigest(poly)
    assert.equal(vertices.length,2)
    assert.equal(new Set(vertices.map(v=>v.index)).size,vertices.length)
    for(const v of vertices){
      assert(Number.isSafeInteger(v.index)&&v.index>=0&&v.index<poly.length)
      assert.deepEqual(poly[v.index],v.from)
      poly[v.index]=structuredClone(v.to)
    }
    return {fieldId,operation:'replace',beforeValueSha256,newValue:poly,reasonRefs:[validationSha]}
  })
  assert.equal(baselineDigest(facts),policy.afterGeometrySha256)
  return {facts,changes}
}

export function readRoadInputs(read){
  const bytes = (r,limit=4*1024*1024) => {
    const raw=read(r.path,limit)
    assert.equal(baselineSha256(raw),r.sha256,r.path)
    return raw
  }
  const json = r => JSON.parse(bytes(r))
  return {bytes,json}
}

// Both consumers verify the native transaction and its weather predecessor before projecting the domain.
export function verifyCommittedRoadMaintenance({saved,before,event,prior,previousSnapshot,read}){
  const {json}=readRoadInputs(read)
  const {policy,policyRef}=readRoadMaintenancePolicy(read)
  const evidence=event.evidence, ctx=evidence?.maintenanceContext
  const typed = ctx?.targetPolicyRef?.id === roadCoordinatePolicyFile
  if (typed) {
    assert.deepEqual(ctx.targetPolicyRef, roadCoordinateTarget, 'wrong road coordinate policy')
    assert.deepEqual(event.policyRef, prior.event.policyRef, 'wrong current road policy')
  } else {
    assert.deepEqual(event.policyRef,{id:policyFile,version:policy.version,sha256:policyRef.sha256},'unregistered road maintenance policy')
  }
  assert(event.eventKind==='maintenance' && evidence?.kind==='maintenance' && ctx?.executorId===policy.executorId,'unregistered road maintenance executor')
  if (!typed) assert.deepEqual(ctx.targetPolicyRef,event.policyRef)
  assert.equal(ctx.targetRuleVersion,policy.retainedRuleVersion)
  assert.deepEqual(ctx.targetModelRef,prior.event.evidence.modelRef)
  assert.deepEqual(ctx.migrationEvidenceRef,evidence.validationRef)
  assert.deepEqual(event.reasonRefs,[evidence.validationRef.sha256])
  assert.deepEqual(event.identity,BASELINE_IDENTITY)
  assert.deepEqual(policy.identity,event.identity)
  assert.equal(previousSnapshot.sha256,policy.expectedParent.sha256)
  assert.deepEqual(prior.event.identity,event.identity)
  assert.equal(prior.event.eventKind,'evolution')
  assert.equal(prior.event.eventSha256,event.previousEventSha256)
  assert.equal(prior.receipt.fileSha256,previousSnapshot.sha256)
  const reference=asRef(event.historyInputRef)
  assert.deepEqual(json(reference),prior.event)
  assert.deepEqual([saved.tick,saved.stateVersion,saved.eventCursor],[before.tick,before.stateVersion+1,before.eventCursor+1])
  assert.deepEqual([event.fromTick,event.toTick,event.fromStateVersion,event.toStateVersion,event.cursor],
    [before.tick,saved.tick,before.stateVersion,saved.stateVersion,saved.eventCursor])
  assert.deepEqual(event.interval,{logicalStartUtc:at(before).logicalEndUtc,logicalEndUtc:at(before).logicalEndUtc,durationSeconds:0})
  assert.equal(at(before).commit.eventSha256,event.previousEventSha256)
  assert.deepEqual(at(saved).commit,{businessKey:event.businessKey,eventId:event.eventId,eventSha256:event.eventSha256,
    historyHead:{cursor:saved.eventCursor,eventSha256:event.eventSha256}})
  const normalized=structuredClone(saved)
  for(const key of ['stateVersion','eventCursor','savedAt','worldFactsPayloadSha256','statePayloadSha256','recordContentSha256'])normalized[key]=before[key]
  normalized.worldFacts.payload=before.worldFacts.payload
  at(normalized).commit=at(before).commit
  assert.deepEqual(normalized,before,'road maintenance changed state outside its spatial scope')
  const facts=saved.worldFacts.payload, old=before.worldFacts.payload
  assert.equal(baselineDigest(facts),policy.afterGeometrySha256)
  const patch=json(asRef(evidence.migrationArtifactRef)), validation=json(asRef(evidence.validationRef))
  assert.deepEqual(patch.sourceBindings,event.externalInputRefs.map(asRef))
  const count=patch.sourceBindings.length
  assert(count>0 && validation.inputs.length===count)
  assert.equal(new Set(patch.sourceBindings.map(r=>r.path)).size,count)
  assert.equal(new Set(validation.inputs.map(r=>r.path)).size,count)
  const {facts:reconstructed,changes}=reconstructRoadGeometry(old,policy,patch,evidence.validationRef.sha256)
  assert.deepEqual(reconstructed,facts)
  if (typed) {
    verifyRoadCoordinateDelta({readPolicy:()=>json(asRef(roadCoordinateTarget)), beforeFacts:old, afterFacts:facts, patch,
      geometryPolicy:policy, event, priorEvent:prior.event})
  } else {
    assert.deepEqual(event.changes,changes)
  }
  assert.deepEqual(event.before,{expectedTick:before.tick,expectedStateVersion:before.stateVersion,expectedFileSha256:previousSnapshot.sha256,
    worldFactsPayloadSha256:before.worldFactsPayloadSha256,statePayloadSha256:before.statePayloadSha256,recordContentSha256:before.recordContentSha256})
  const factHash=baselineDigest({...saved.worldFacts,tick:0})
  const sources=patch.sourceBindings.map((source,i)=>{
    const generated=json(source),manifest=json(validation.inputs[i])
    assert.deepEqual(generated.identity,event.identity)
    assert.deepEqual(Object.fromEntries(Object.keys(facts).map(key=>[key,generated.geometry[key]])),facts)
    assert.equal(manifest.worldId,saved.worldId)
    assert.equal(manifest.regionId,saved.regionId)
    assert.equal(manifest.tick,0)
    assert.equal(manifest.factHash,factHash)
    assert.equal(manifest.identityBindings.factHash,factHash)
    return {generated,manifest}
  })
  return {policy,policyRef,facts,sources}
}
