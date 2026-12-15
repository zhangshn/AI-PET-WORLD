import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {publishFileAtomic} from './lib/atomic-file-publication.mjs'
import {baselineSha256 as sha} from './lib/natural-world-baseline-proof.mjs'
import {createEvolutionInputReader} from './lib/natural-world-evolution-input.mjs'
import {prepareNaturalWorldLiveMapInput} from './lib/natural-world-live-map-input.mjs'
import {readRoadInputs,readRoadMaintenancePolicy,reconstructRoadGeometry,roadCoordinateFields,roadCoordinateTarget} from './lib/natural-world-road-maintenance.mjs'
import {projectCommittedRoadInputs} from './lib/natural-world-road-visual-revision.mjs'
import {loadLoopRuntime} from './lib/world-evolution-runtime-loader.mjs'
import {safe} from './lib/world-initialized-evolution.mjs'

const evidenceRoot='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/path-maintenance-c44d922f'
const correction={path:evidenceRoot+'/candidate.json',sha256:'eee58d6879d03eb49f704a82e1ed107de318a4995489fdc895cdd363b6e7f700'}
const review={path:evidenceRoot+'/validation.json',sha256:'db3020397a0dd06fce664400c5742dbb28cc10aac2af7b8780a58380b3718c83'}
const encode=v=>Buffer.from(JSON.stringify(v,null,2)+'\n')
const ref=(binding,version)=>({id:binding.path,version,sha256:binding.sha256})

function confirmParent(expected){
  const fresh=createEvolutionInputReader().read
  try{fresh(expected.path+'.transaction.json',65536);throw Error('a world transaction is in progress')}
  catch(error){if(error.code!=='ENOENT')throw error}
  assert.equal(sha(fresh(expected.path,4*1024*1024)),expected.sha256,'world advanced during road preparation')
}

export async function prepareNaturalRoadMaintenance(...args){
  assert.equal(args.length,0,'this preparation has one fixed Store, region and correction')
  const read=createEvolutionInputReader().read
  const {policy}=readRoadMaintenancePolicy(read),bound=readRoadInputs(read)
  confirmParent(policy.expectedParent)
  const input=await prepareNaturalWorldLiveMapInput()
  assert.deepEqual(input.head,policy.expectedParent)
  assert.equal(input.descriptor.sha256,policy.parentDescriptorSha256)
  const descriptor=bound.json(input.descriptor)
  const before=bound.json(input.head)
  assert.deepEqual(bound.json(descriptor.currentSnapshot),before)
  const prior={event:bound.json(descriptor.event),receipt:bound.json(descriptor.receipt)}
  const patch=bound.json(correction)
  const {facts}=reconstructRoadGeometry(before.worldFacts.payload,policy,patch,review.sha256)
  const {transaction}=await loadLoopRuntime(process.cwd())
  const record=structuredClone(before)
  record.worldFacts.payload=facts
  record.stateVersion++;record.eventCursor++
  const priorEvolution=before.worldState.payload.environment.evolution
  const stamp=priorEvolution.logicalEndUtc, version=policy.version, target=roadCoordinateTarget
  const validationRef=ref(review,version)
  const coordinateScope=roadCoordinateFields(before.worldFacts.payload,facts,patch,policy,descriptor.nativeShape,
    [ref(correction,version),validationRef])
  const draft={schemaVersion:'world-evolution-event-v1',eventKind:'maintenance',eventId:policy.executorId,
    identity:policy.identity,fromTick:before.tick,toTick:record.tick,fromStateVersion:before.stateVersion,toStateVersion:record.stateVersion,cursor:record.eventCursor,
    before:{expectedTick:before.tick,expectedStateVersion:before.stateVersion,expectedFileSha256:input.head.sha256,
      worldFactsPayloadSha256:before.worldFactsPayloadSha256,statePayloadSha256:before.statePayloadSha256,recordContentSha256:before.recordContentSha256},
    interval:{logicalStartUtc:stamp,logicalEndUtc:stamp,durationSeconds:0},policyRef:prior.event.policyRef,previousEventSha256:prior.event.eventSha256,
    externalInputRefs:patch.sourceBindings.map(source=>ref(source,bound.json(source).schemaVersion)),historyInputRef:ref(descriptor.event,prior.event.schemaVersion),
    evidence:{kind:'maintenance',maintenanceContext:{targetPolicyRef:target,targetRuleVersion:record.ruleVersion,targetModelRef:prior.event.evidence.modelRef,
      migrationEvidenceRef:validationRef,executorId:policy.executorId},migrationArtifactRef:ref(correction,version),validationRef},changes:coordinateScope.changes,reasonRefs:[review.sha256]}
  const businessKey=transaction.computeWorldEvolutionBusinessKey(draft)
  const event=transaction.sealWorldEvolutionEvent({...draft,businessKey,domainAfterSha256:transaction.computeWorldEvolutionDomainSha(record)})
  record.worldState.payload.environment.evolution.commit={businessKey,eventId:event.eventId,eventSha256:event.eventSha256,
    historyHead:{cursor:event.cursor,eventSha256:event.eventSha256}}
  const candidatePath='.runtime/ai-painter/natural-world-maintenance/'+before.worldId+'/'+businessKey+'/request.json'
  function makeRequest(savedAt){
    assert.equal(new Date(savedAt).toISOString(),savedAt,'invalid request timestamp')
    return transaction.snapshotNaturalWorldTransition({record:{...record,savedAt},event,
      expectedFileSha256:input.head.sha256,expectedTick:before.tick,expectedStateVersion:before.stateVersion})
  }
  const request=makeRequest(new Date().toISOString())
  // Recompile the native masks and compare both independent condition packs before saving a candidate.
  const {fields}=await projectCommittedRoadInputs({saved:request.record,before,event,prior,previousSnapshot:input.head,
    parentRef:input.descriptor,archive:path.posix.dirname(candidatePath),read})
  confirmParent(input.head)
  const readRequest=()=>createEvolutionInputReader().read(candidatePath,4*1024*1024)
  let raw
  try{raw=readRequest()}catch(error){if(error.code!=='ENOENT')throw error}
  if(!raw){
    try{
      publishFileAtomic(safe(candidatePath),encode(request),{exclusive:true,beforePublish:()=>confirmParent(input.head)})
    }catch(error){if(error.code!=='EEXIST')throw error}
    raw=readRequest()
  }
  // The winning writer's actual save time is part of the immutable record. A restart
  // must reconstruct all its other bytes from the original Store and evidence.
  const original=JSON.parse(raw)
  const expected=makeRequest(original.record.savedAt)
  assert(raw.equals(encode(expected)),'stored road request differs from its source')
  confirmParent(input.head)
  return {status:'prepared',identity:policy.identity,source:input.head,sourceDescriptor:input.descriptor,
    request:{path:candidatePath,sha256:sha(raw)},businessKey,eventSha256:event.eventSha256,domainAfterSha256:event.domainAfterSha256,
    tick:record.tick,fromVersion:before.stateVersion,toVersion:record.stateVersion,fieldChanges:coordinateScope.changes.map(c=>c.fieldId),coordinateScope,
    changedChannels:fields.spatialRevision.changedChannels,route:fields.spatialRevision.route,formalCommits:0,trainingUpdates:0}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  assert.equal(process.argv.length,2,'road preparation accepts no arguments')
  console.log(JSON.stringify(await prepareNaturalRoadMaintenance(),null,2))
}

