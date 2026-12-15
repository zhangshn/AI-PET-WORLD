import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {prepareNaturalRoadMaintenance} from '../prepare-natural-world-road-maintenance.mjs'
import {readRoadMaintenancePolicy,reconstructRoadGeometry,roadCoordinateFields} from '../lib/natural-world-road-maintenance.mjs'
import {roadCoordinatePolicyFile,verifyRoadCoordinateDelta} from '../lib/natural-world-road-coordinate-adapter.mjs'
import {runtime} from '../lib/world-initialized-evolution.mjs'

const {policy}=readRoadMaintenancePolicy(p=>fs.readFileSync(p))
const ref=policy.expectedParent
const sourceDir='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/path-maintenance-c44d922f'
const patch=JSON.parse(fs.readFileSync(sourceDir+'/candidate.json'))
const checkSha='db3020397a0dd06fce664400c5742dbb28cc10aac2af7b8780a58380b3718c83'
// Read the immutable old record even after the live world advances.
const files=fs.readdirSync(ref.path+'.evolution').filter(n=>n.endsWith('.'+ref.sha256+'.record.json'))
assert.equal(files.length,1)
const old=JSON.parse(fs.readFileSync(ref.path+'.evolution/'+files[0])).worldFacts.payload

test('only registered road and walkable vertices change, and replay preserves its input',()=>{
  const before=structuredClone(old)
  const rebuilt=reconstructRoadGeometry(old,policy,patch,checkSha)
  assert.deepEqual(old,before)
  assert.deepEqual(rebuilt.changes.map(c=>c.fieldId),policy.regionFields)
  for(const [index,edit] of patch.edits.entries()){
    const previous=old[edit.collection].find(s=>s.sourceId===edit.sourceId).polygon
    const next=rebuilt.changes[index].newValue
    assert.equal(next.length,previous.length)
    assert.deepEqual(next.flatMap((v,i)=>v.x===previous[i].x&&v.y===previous[i].y?[]:[i]),edit.vertices.map(v=>v.index))
    assert.deepEqual(rebuilt.changes[index].reasonRefs,[checkSha])
  }
})
test('a duplicate vertex, wrong field, incorrect source point or different final geometry fails',()=>{
  for(const mutate of [
    p=>p.edits[0].vertices[1].index=p.edits[0].vertices[0].index,
    p=>p.edits[1].sourceId=p.edits[0].sourceId,
    p=>p.edits[0].vertices[0].from.x++,
    p=>p.edits[0].vertices[0].to.x++,
    p=>p.parent.sha256='0'.repeat(64)
  ]){
    const changed=structuredClone(patch);mutate(changed)
    assert.throws(()=>reconstructRoadGeometry(old,policy,changed,checkSha))
  }
})
test('both polygons are represented by six bounded integer changes; the weather adapter keeps its original four-field scope',async()=>{
  const {facts}=reconstructRoadGeometry(old,policy,patch,checkSha)
  const review={id:sourceDir+'/validation.json',version:policy.version,sha256:checkSha}
  const {domainFields,changes}=roadCoordinateFields(old,facts,patch,policy,[1,23,768,1024],[review])
  const suffix=['160.x','160.y','161.x']
  assert.deepEqual(changes.map(c=>c.fieldId),policy.regionFields.flatMap(f=>suffix.map(s=>f+'.'+s)))
  assert.deepEqual(changes.map(c=>c.newValue),[506,768,542,506,768,542])
  assert.deepEqual(domainFields.map(f=>f.constraints.max),[1024,768,1024,1024,768,1024])
  const native=(await runtime()).policy
  // Substitute only domainFields on an isolated shape probe. Keep all persisted policies intact.
  const {contentSha256:oldDigest,...probe}=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/mvp-natural-world-weather-policy-v5.json'))
  assert.equal(native.computeWorldEvolutionPolicySha(probe),oldDigest)
  probe.domainFields=domainFields
  const shape=native.validateWorldEvolutionPolicy({...probe,contentSha256:native.computeWorldEvolutionPolicySha(probe)},policy.identity)
  assert.equal(shape.evidenceVerified,false)
  assert.deepEqual(shape.policy.domainFields,domainFields)
  assert.throws(()=>native.validateFixedEnvironmentPolicyFields(domainFields),/fixed_environment_fields/)
  assert.throws(()=>native.validateFixedEnvironmentPolicyFields(domainFields.slice(0,1)),/fixed_environment_descriptor/)
  const polluted=structuredClone(facts),edit=patch.edits[0]
  polluted[edit.collection].find(r=>r.sourceId===edit.sourceId).polygon[0].x++
  assert.throws(()=>roadCoordinateFields(old,polluted,patch,policy,[1,23,768,1024],[review]))
  const invalid=structuredClone(domainFields);invalid[0].dataType='polygon'
  assert.throws(()=>native.computeWorldEvolutionPolicySha({...probe,domainFields:invalid}),/data_type/)
})
test('the normal entry refuses a caller-provided world or request',async()=>{
  await assert.rejects(()=>prepareNaturalRoadMaintenance({request:patch}),/one fixed Store/)
})


test('the coordinate policy accepts the six source values together and rejects changes outside their exact bounds',()=>{
  const configuration=JSON.parse(fs.readFileSync(roadCoordinatePolicyFile))
  const previousPolicy=JSON.parse(fs.readFileSync(configuration.historyPolicy.evidenceRefs[0].id)).policyRef
  const [migrationArtifactRef,validationRef]=configuration.domainFields[0].evidenceRefs
  const {facts}=reconstructRoadGeometry(old,policy,patch,validationRef.sha256)
  const {changes}=roadCoordinateFields(old,facts,patch,policy,[1,23,768,1024],[migrationArtifactRef,validationRef])
  const event={policyRef:previousPolicy,changes,evidence:{migrationArtifactRef,validationRef,
    maintenanceContext:{targetModelRef:configuration.modelRef}}}
  const verify=(proposed,config=configuration)=>verifyRoadCoordinateDelta({
    readPolicy:()=>config,beforeFacts:old,afterFacts:facts,patch,geometryPolicy:policy,event:proposed,
    priorEvent:{policyRef:previousPolicy,evidence:{modelRef:configuration.modelRef}}
  })
  verify(event)
  for(const mutate of [
    e=>e.changes.splice(3),
    e=>e.changes[1].newValue=769,
    e=>e.changes[0].newValue=507,
    e=>e.changes[3].beforeValueSha256='0'.repeat(64),
    e=>e.changes[0].fieldId='objects.unrelated.x',
    e=>e.changes[0].operation='set',
    e=>e.changes[0].reasonRefs=[],
    e=>e.changes.reverse(),
    e=>e.changes.push(e.changes[0]),
    e=>e.policyRef.sha256='0'.repeat(64)
  ]){
    const bad=structuredClone(event);mutate(bad);assert.throws(()=>verify(bad))
  }
  const wrongUnit=structuredClone(configuration);wrongUnit.domainFields[0].unit='m'
  assert.throws(()=>verify(event,wrongUnit))
})
