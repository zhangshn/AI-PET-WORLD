import assert from 'node:assert/strict'
import {baselineDigest} from './natural-world-baseline-proof.mjs'

export const roadCoordinatePolicyFile = 'data/ai-painter/system-governance/mvp-natural-world-road-coordinate-policy-v1.json'
export const roadCoordinatePolicyVersion = 'natural-first-region-road-coordinate-v1'

// Coordinates are derived from the two controlled polygon collections. Field IDs
// describe already-resolved vertices and are never interpreted as object paths.
export function roadCoordinateFields(old,facts,patch,policy,nativeShape,evidenceRefs){
  const [, ,height,width]=nativeShape
  assert.deepEqual(nativeShape,[1,23,768,1024])
  const domainFields=[],changes=[]
  for(const [i,edit] of patch.edits.entries()){
    const {collection,sourceId}=edit
    assert.equal(collection+'.'+sourceId+'.polygon',policy.regionFields[i])
    const find=geometry=>geometry[collection].find(region=>region.sourceId===sourceId).polygon
    const previous=find(old),next=find(facts)
    assert.equal(previous.length,next.length)
    const declared=new Map(edit.vertices.map(v=>[v.index,v]))
    for(const [index,point] of previous.entries()){
      if(!declared.has(index)){assert.deepEqual(point,next[index]);continue}
      const {from,to}=declared.get(index)
      assert.deepEqual(point,from);assert.deepEqual(next[index],to)
      for(const axis of ['x','y']){
        if(from[axis]===to[axis])continue
        const max=axis==='x'?width:height
        for(const value of [from[axis],to[axis]])assert(Number.isSafeInteger(value)&&value>=0&&value<=max)
        const fieldId=policy.regionFields[i]+'.'+index+'.'+axis
        domainFields.push({fieldId,adapterFieldId:fieldId,dataType:'integer',unit:'游戏坐标单位',
          constraints:{min:0,max},missingPolicy:'reject',allowedOps:['replace'],evidenceRefs})
        changes.push({fieldId,operation:'replace',beforeValueSha256:baselineDigest(from[axis]),newValue:to[axis],
          reasonRefs:[evidenceRefs.at(-1).sha256]})
      }
    }
  }
  return {domainFields,changes}
}

export function verifyRoadCoordinateDelta({readPolicy, beforeFacts, afterFacts, patch, geometryPolicy, event, priorEvent}) {
  const configuration = readPolicy()
  const context = event.evidence.maintenanceContext
  assert.equal(configuration.policyVersion, roadCoordinatePolicyVersion)
  assert.equal(configuration.scopeId, geometryPolicy.scope)
  assert.deepEqual(configuration.identity, geometryPolicy.identity)
  assert.equal(configuration.ruleVersion, geometryPolicy.retainedRuleVersion)
  assert.deepEqual(event.policyRef, priorEvent.policyRef, 'wrong current policy')
  assert.deepEqual(configuration.modelRef, priorEvent.evidence.modelRef)
  assert.deepEqual(configuration.maintenancePolicy.migrationEvidenceRef, event.evidence.validationRef)
  assert.deepEqual(context.targetModelRef, configuration.modelRef)
  const scope = roadCoordinateFields(beforeFacts, afterFacts, patch, geometryPolicy, [1,23,768,1024],
    [event.evidence.migrationArtifactRef, event.evidence.validationRef])
  assert.deepEqual(configuration.domainFields, scope.domainFields, 'road field descriptors differ')
  assert.deepEqual(event.changes, scope.changes, 'road coordinate transaction differs from the approved footprint')
}
