import assert from 'node:assert/strict'
import {createEvolutionInputReader} from './natural-world-evolution-input.mjs'
import {baselineDigest,baselineSha256} from './natural-world-baseline-proof.mjs'
import {readRoadInputs,roadCoordinateTarget,verifyCommittedRoadMaintenance} from './natural-world-road-maintenance.mjs'

export const ROAD_POLICY_PATH = roadCoordinateTarget.id
export const ROAD_BINDING_ROLES = ['datasetRelease','modelArtifact','reviewContract','runtimeInterfaceContract','conditionContract']
const evidenceRef = {
  path:'.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/road-coordinate-release-20261210-052355/scope-evidence.json',
  sha256:'6f660bc8ad424b0288640ca8de7b9f86e45e03dbb6cf674140aa65109ade1899'
}
const consumerEvidenceRef = {
  path:'.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/road-coordinate-release-20261210-052355/consumer-qualification.json',
  sha256:'6e1a22ecd1126811151c2eb24885adf9c074cd559e171c1376b90b5c27a42b0b'
}
const binding = (identity,ref) => ({identity,path:ref.path,sha256:ref.sha256})
const asFile = ref => ({path:ref.id,sha256:ref.sha256})

function verifyRoadConsumer({json,bytes}, proof, request, event, expectedTensor) {
  const corpus=json(consumerEvidenceRef)
  assert.equal(corpus.executor.path,'scripts/apply-natural-world-road-maintenance.mjs')
  bytes(corpus.executor)
  const committed=json(corpus.commit), duplicate=json(corpus.repeat)
  const player=json(corpus.player), painter=json(corpus.painter)
  assert.equal(committed.status,'committed')
  assert.deepEqual(duplicate,{...committed,status:'already_committed'})
  assert.deepEqual(committed.request,proof.request)
  assert.deepEqual([committed.modelCalls,committed.trainingUpdates],[0,0])
  const receipt=committed.receipt
  assert.deepEqual(receipt.identity,event.identity)
  assert.equal(receipt.eventSha256,event.eventSha256)
  assert.equal(receipt.businessKey,event.businessKey)
  assert.equal(receipt.recordContentSha256,request.record.recordContentSha256)
  const snapshot=Buffer.from(JSON.stringify(request.record,null,2)+'\n')
  assert.equal(receipt.fileSha256,baselineSha256(snapshot))
  assert.deepEqual(committed.current,{fileSha256:receipt.fileSha256,tick:receipt.tick,stateVersion:receipt.stateVersion})
  assert.deepEqual(player.expected.identity,event.identity)
  assert.deepEqual([player.expected.tick,player.expected.stateVersion,player.expected.eventCursor],[receipt.tick,receipt.stateVersion,receipt.eventCursor])
  assert.equal(player.expected.storeFileSha256,receipt.fileSha256)
  assert.deepEqual([player.entry.cursor,player.entry.tick,player.entry.kind,player.entry.changeCount],[receipt.eventCursor,receipt.tick,event.eventKind,event.changes.length])
  assert.equal(player.previousEntries,receipt.eventCursor-1)
  assert.equal(player.weatherRetained,true)
  assert.deepEqual(player.at,{x:524,y:767})
  assert.equal(player.port,'walkable_here')
  assert.equal(painter.descriptor.sha256,player.expected.descriptorSha256)
  assert.deepEqual(painter.head,{path:proof.parent.path,sha256:receipt.fileSha256})
  assert.equal(painter.event,event.eventSha256)
  assert.equal(painter.device,'cpu')
  for(const key of ['shape','objects','sha256'])assert.deepEqual(painter[key],expectedTensor[key])
  return corpus
}

export function verifyRoadMaintenanceReleaseDomain(root) {
  const {read}=createEvolutionInputReader(root)
  const {json,bytes}=readRoadInputs(read)
  const proof=json(evidenceRef)
  const policy=json(asFile(roadCoordinateTarget))
  const {contentSha256,...policyBody}=policy
  assert.equal(baselineDigest(policyBody),contentSha256)
  const prep=json(proof.runs['typed-preparation'])
  const initial=json(proof.parentDescriptor), before=json(initial.currentSnapshot)
  const prior={event:json(initial.event),receipt:json(initial.receipt)}
  const request=json(proof.request), event=json(proof.privateEvent), receipt=json(proof.privateReceipt)
  const saved=json(proof.privateRecord), descriptor=json(proof.privateDescriptor)
  assert.deepEqual(initial.head,proof.parent)
  assert.equal(initial.currentSnapshot.sha256,proof.parent.sha256)
  assert.deepEqual(request.event,event)
  const {eventSha256,...body}=event
  assert.equal(baselineDigest(body),eventSha256)
  assert.equal(request.expectedFileSha256,proof.parent.sha256)
  assert.deepEqual([request.expectedTick,request.expectedStateVersion],[before.tick,before.stateVersion])
  assert.deepEqual([before.tick,before.stateVersion,before.eventCursor],[30,31,31])
  assert.deepEqual(receipt.identity,policy.identity)
  assert.equal(receipt.fileSha256,proof.privateRecord.sha256)
  assert.equal(receipt.eventSha256,eventSha256)
  assert.equal(receipt.businessKey,event.businessKey)
  assert.deepEqual([receipt.tick,receipt.stateVersion,receipt.eventCursor],[30,32,32])
  for(const record of [saved,request.record]) {
    verifyCommittedRoadMaintenance({saved:record,before,event,prior,previousSnapshot:initial.head,read})
  }
  assert.deepEqual(descriptor.head,{path:initial.head.path,sha256:receipt.fileSha256})
  assert.deepEqual(descriptor.spatialRevision.parentDescriptor,proof.parentDescriptor)
  assert.equal(descriptor.receipt.sha256,proof.privateReceipt.sha256)
  assert.equal(descriptor.event.sha256,proof.privateEvent.sha256)
  assert.deepEqual(descriptor.weather,initial.weather)
  const route=descriptor.spatialRevision.route
  assert.equal(route.status,'passed')
  assert.deepEqual(route.port,{x:524,y:767})
  assert.deepEqual(prep.route,route)
  const iface=json(asFile(policy.executionPolicyRef))
  assert.deepEqual(policy.resourceContractRef,policy.executionPolicyRef)
  assert.deepEqual(policy.capabilityRef,policy.executionPolicyRef)
  assert.deepEqual(iface.parent,initial.head)
  assert.deepEqual(iface.identity,policy.identity)
  assert.equal(iface.executorId,event.evidence.maintenanceContext.executorId)
  assert(iface.taskKind==='maintenance' && iface.device==='cpu' && iface.maxCommitsForParent===1)
  assert.deepEqual([iface.simulationDurationSeconds,iface.modelForwards,iface.trainingUpdates,iface.framePublications],[0,0,0,0])
  assert.deepEqual(iface.domainFields,event.changes.map(c=>c.fieldId))
  assert.deepEqual(iface.retainedWorldPolicy,prior.event.policyRef)
  assert.deepEqual(iface.retainedWeatherModel,policy.modelRef)
  assert.deepEqual(initial.capabilityRelease,proof.weatherSource)
  assert.deepEqual(asFile(prior.event.evidence.capabilityRef),proof.weatherSource)
  const weather=json(proof.weatherSource)
  const {datasetRelease,modelArtifact}=weather.bindings
  bytes(datasetRelease)
  assert.equal(modelArtifact.path,policy.modelRef.id)
  assert.equal(modelArtifact.sha256,policy.modelRef.sha256)
  bytes(modelArtifact)
  const source=json(proof.naturalSource)
  assert.deepEqual(proof.naturalSource,initial.creation.natural_source_fact_release)
  assert.deepEqual(source.generatedFactsBinding,initial.creation.natural_generated_facts)
  const regional=json(source.sourcePackageBinding)
  assert.equal(regional.packageId,source.sourcePackageIdentity)
  assert.equal(source.worldId,event.identity.worldId)
  assert.equal(source.regionId,event.identity.regionId)
  const visual=json(initial.contract)
  assert.equal(visual.contractId,'ai-painter-complete-map-condition-contract-v1')
  assert.deepEqual(descriptor.contract,initial.contract)
  const painter=json(proof.runs['painter-read'])
  assert.deepEqual(painter.coordinateEvent.shape,[1,23,768,1024])
  assert.equal(painter.coordinateEvent.event,eventSha256)
  assert.equal(painter.coordinateEvent.objects,descriptor.objectInstanceTable.length)
  assert.equal(painter.coordinateEvent.sha256,painter.priorPolygonEvent.sha256)
  const regressions=json(proof.runs['painter-negative-controls'])
  assert.equal(new Set(regressions.map(row=>row.control)).size,9)
  const recovery=json(proof.runs['road-recovery-results'])
  assert.deepEqual(recovery.trial,descriptor.head)
  assert.deepEqual(recovery.official,initial.head)
  assert.deepEqual(recovery.rows.map(row=>[row.cut,row.recovery.ok,row.recovery.stateVersion,row.recovery.oldFilesUnchanged]),
    [['after-prepared',false,31,155],...['before-state','after-state','after-committed','before-receipt'].map(cut=>[cut,true,32,155])])
  const implementation=json(proof.initialStages[0])
  const lineage={}
  const roles=['producer','coordinateValidator','storeVerifier','painterReader']
  assert.equal(roles.length,implementation.bindings.length)
  for(const [i,ref] of implementation.bindings.entries()) {
    bytes(ref);lineage[roles[i]]=ref.sha256
  }
  assert.equal(lineage.coordinateValidator,policy.validatorRef.sha256)
  for(const ref of [...policy.registrationEvidenceRefs,policy.inputSchemaRef,...policy.historyPolicy.evidenceRefs])bytes(asFile(ref))
  for(const ref of proof.initialStages)for(const item of json(ref).bindings)bytes(item)
  const qualification=json(proof.runs.qualification)
  assert.deepEqual(qualification.applied.receipt,receipt)
  assert.equal(qualification.applied.duplicate,true)
  assert.equal(qualification.staleHeadRejected,true)
  assert.equal(qualification.corruptRequestRejected,true)
  const readback=json(proof.runs['stage-readback'])
  assert.equal(readback.typedEvent,eventSha256)
  assert.equal(readback.gamePoint.movement,'walkable_here')
  assert.equal(readback.fieldCount,event.changes.length)
  const consumer=verifyRoadConsumer({json,bytes},proof,request,event,painter.coordinateEvent)
  lineage.executor=consumer.executor.sha256
  return {
    bindings:{datasetRelease,modelArtifact,reviewContract:binding(roadCoordinateTarget.version,asFile(roadCoordinateTarget)),
      runtimeInterfaceContract:binding(iface.version,asFile(policy.executionPolicyRef)),
      conditionContract:binding(visual.contractId,initial.contract)},
    programLineage:lineage,
    releaseEvidence:[evidenceRef,consumerEvidenceRef,...Object.values(consumer),proof.parentDescriptor,proof.request,proof.privateEvent,proof.privateReceipt,proof.privateRecord,
      proof.privateDescriptor,proof.naturalSource,source.sourcePackageBinding,...Object.values(proof.runs),...proof.initialStages]
  }
}

function roadStageBindings(root) {
  const {read}=createEvolutionInputReader(root)
  const {json}=readRoadInputs(read)
  const proof=json(evidenceRef)
  const domain=verifyRoadMaintenanceReleaseDomain(root)
  const file = binding => ({path:binding.path,sha256:binding.sha256})
  return [
    {stage:'formal_stage_validation_completed',bindings:[file(domain.bindings.reviewContract),proof.request,proof.privateRecord,proof.privateReceipt,proof.privateDescriptor]},
    {stage:'independent_regression_completed',bindings:[proof.runs['road-recovery-results'],proof.runs['painter-negative-controls'],proof.runs['painter-read'],...proof.initialStages]},
    {stage:'machine_release_adjudicated',bindings:domain.releaseEvidence}
  ]
}

// Read the contiguous lifecycle history from the same SQLite snapshot used by the
// registry reader. Each row must match the persisted evidence for that stage.
export function verifyRoadReleaseStages(root,db) {
  const version=roadCoordinateTarget.version
  const {read}=createEvolutionInputReader(root),{json}=readRoadInputs(read)
  const proof=json(evidenceRef), later=roadStageBindings(root)
  const names=['change_candidate','isolated_implementation','cpu_contract_verified','controlled_smoke_completed',...later.map(row=>row.stage)]
  const ledger=db.prepare('SELECT sequence,from_state,to_state,evidence_sha256 FROM lifecycle_transitions WHERE capability_version=? AND sequence <= 6 ORDER BY sequence').all(version)
  assert.deepEqual(ledger.map(row=>row.to_state),names,'incomplete road maintenance lifecycle')
  for(const [i,row] of ledger.entries()) {
    assert.equal(row.sequence,i);assert.equal(row.from_state,i ? names[i-1] : null)
    if(i===0)continue
    const file='.runtime/ai-painter/capability-lifecycle/'+version+'/evidence/'+String(i).padStart(3,'0')+'-'+names[i]+'.json'
    const ref={path:file,sha256:row.evidence_sha256}
    const stage=json(ref)
    if (i<=3) assert.deepEqual(ref,proof.initialStages[i-1])
    else assert.deepEqual(stage.bindings,later[i-4].bindings)
    assert.equal(stage.capabilityVersion,version)
    assert.equal(stage.targetState,names[i]);assert.equal(stage.status,'passed')
  }
}

export async function qualifyRoadMaintenanceCandidate(...args) {
  assert.equal(args.length,0,'fixed road candidate accepts no external evidence')
  const root=process.cwd(),version=roadCoordinateTarget.version
  const {read}=createEvolutionInputReader(root),{json}=readRoadInputs(read)
  const proof=json(evidenceRef)
  const api=await import('./ai-painter-autonomous-package-decision-core-v3.mjs')
  const release=api.roadReleaseProfile
  const statePath='.runtime/ai-painter/capability-lifecycle/'+version+'/state.json'
  let state=JSON.parse(read(statePath,65536))
  if(state.state==='released'){
    const verified=api.loadAndValidateReleasedCapabilityBinding({projectRoot:root,capabilityReleasePath:release.releasePath,
      requiredCapabilityScope:'world_evolution',trustedReleaseRegistryPath:api.TRUSTED_RELEASE_REGISTRY_PATH})
    return {state:'released',version,releaseSha256:verified.capabilityReleaseSha256}
  }
  assert.equal(baselineSha256(read(proof.parent.path,4*1024*1024)),proof.parent.sha256,'road enrollment parent changed')
  const {advanceCapabilityLifecycle}=await import('./ai-painter-capability-lifecycle-v1.mjs')
  const stages=roadStageBindings(root),initial=['change_candidate','isolated_implementation','cpu_contract_verified','controlled_smoke_completed']
  const names=[...initial,...stages.map(s=>s.stage)]
  assert(state.sequence>=3 && state.sequence<=6 && names[state.sequence]===state.state,'road enrollment state differs')
  for(const [index,{stage,bindings}] of stages.entries()){
    if(index+4<=state.sequence)continue
    state=advanceCapabilityLifecycle({root,capabilityVersion:version,targetState:stage,evidence:{
      schemaVersion:'ai-painter-capability-stage-evidence-v1',capabilityVersion:version,targetState:stage,status:'passed',bindings}})
  }
  api.verifyWorldEvolutionReleaseLifecycle(root,version,['machine_release_adjudicated'])
  return {state:state.state,version,sequence:state.sequence,worldWrites:0,registryWrites:0}
}

export function readRoadReleaseRequest(root) {
  const {read}=createEvolutionInputReader(root)
  const {request,parent}=readRoadInputs(read).json(evidenceRef)
  return {request,parent}
}
