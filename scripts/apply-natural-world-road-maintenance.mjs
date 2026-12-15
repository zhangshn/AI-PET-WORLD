import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {prepareNaturalRoadMaintenance} from './prepare-natural-world-road-maintenance.mjs'
import {createEvolutionInputReader} from './lib/natural-world-evolution-input.mjs'
import {readRoadInputs,roadCoordinateTarget} from './lib/natural-world-road-maintenance.mjs'
import {loadLoopRuntime} from './lib/world-evolution-runtime-loader.mjs'
import {roadReleaseProfile,TRUSTED_RELEASE_REGISTRY_PATH,loadAndValidateReleasedCapabilityBinding} from './lib/ai-painter-autonomous-package-decision-core-v3.mjs'
import {readRoadReleaseRequest} from './lib/natural-world-road-release-qualification.mjs'

export async function applyReleasedRoadMaintenance(...args) {
  assert.equal(args.length,0,'fixed road maintenance accepts no parameters')
  const root=fs.realpathSync(process.cwd()),storeRoot=path.join(root,'data','world-runtime')
  const configured=process.env.AI_PET_WORLD_RUNTIME_STORE_ROOT?.trim()
  if(configured)assert.equal(fs.realpathSync(path.resolve(configured)),fs.realpathSync(storeRoot),'different configured Store')
  const admission=()=>loadAndValidateReleasedCapabilityBinding({projectRoot:root,requiredCapabilityScope:'world_evolution',
    capabilityReleasePath:roadReleaseProfile.releasePath,trustedReleaseRegistryPath:TRUSTED_RELEASE_REGISTRY_PATH})
  const release=admission()
  assert.equal(release.release.capabilityReleaseIdentity,roadCoordinateTarget.version)
  assert.equal(release.verifiedBindings.reviewContract.sha256,roadCoordinateTarget.sha256)
  const {request:binding,parent}=readRoadReleaseRequest(root)
  const {read}=createEvolutionInputReader(root)
  const request=readRoadInputs(read).json(binding)
  const gate=readRoadInputs(read).json(release.release.machineReleaseAdjudication)
  assert(gate.evidence.some(r=>r.path===binding.path&&r.sha256===binding.sha256),'request not adjudicated')
  const {transaction,store:factory}=await loadLoopRuntime(root)
  const frozen=transaction.snapshotNaturalWorldTransition(request),{event}=frozen
  assert.deepEqual(event.evidence.maintenanceContext.targetPolicyRef,roadCoordinateTarget)
  assert.equal(frozen.expectedFileSha256,parent.sha256)
  const query={identity:event.identity,businessKey:transaction.computeWorldEvolutionBusinessKey(event)}
  assert.equal(query.businessKey,event.businessKey)
  const store=factory.createProductionWorldRuntimeStore(storeRoot)
  const original=await store.readNaturalTransition(query)
  let status
  let journal
  try{journal=JSON.parse(read(parent.path+'.transaction.json',65536))}catch(error){if(error.code!=='ENOENT')throw error}
  if(journal) {
    assert.equal(journal.businessKey,event.businessKey,'another world transaction is pending')
    assert.equal(journal.eventSha256,event.eventSha256)
    const result=await store.recoverNaturalTransition(query)
    assert(result.ok,result.message)
    status='recovered'
  }else if(original.status==='found'){
    status='already_committed'
  }else{
    assert.equal(original.status,'empty',original.message)
    const prepared=await prepareNaturalRoadMaintenance()
    assert.deepEqual(prepared.request,binding)
    assert.equal(prepared.eventSha256,event.eventSha256)
    assert.equal(admission().capabilityReleaseSha256,release.capabilityReleaseSha256,'road release changed before commit')
    const result=await store.writeNaturalTransition(frozen)
    assert(result.ok,result.message)
    status=result.replayed?'already_committed':'committed'
  }
  const stored=await store.readNaturalTransition(query)
  assert.equal(stored.status,'found',stored.message);assert.deepEqual(stored.event,event)
  assert.equal(stored.receipt.recordContentSha256,frozen.record.recordContentSha256)
  const head=await store.readNatural({ownerId:event.identity.ownerId,worldId:event.identity.worldId,expectedPlayerId:event.identity.playerId})
  assert.equal(head.status,'found',head.message)
  if(head.record.stateVersion===event.toStateVersion)assert.equal(head.fileSha256,stored.receipt.fileSha256)
  else assert(head.record.stateVersion>event.toStateVersion,'world head precedes the verified receipt')
  return {status,releaseSha256:release.capabilityReleaseSha256,request:binding,receipt:stored.receipt,
    current:{fileSha256:head.fileSha256,tick:head.record.tick,stateVersion:head.record.stateVersion},modelCalls:0,trainingUpdates:0}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  console.log(JSON.stringify(await applyReleasedRoadMaintenance(...process.argv.slice(2)),null,2))
}
