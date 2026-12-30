import assert from 'node:assert/strict'
import fs from 'node:fs'
import sharp from 'sharp'
import {registerHooks} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {createEvolutionInputReader,EVOLUTION_STORE} from './natural-world-evolution-input.mjs'
import {BASELINE_IDENTITY as identity,baselineDigest} from './natural-world-baseline-proof.mjs'
import {currentSpatialChannels} from './natural-world-current-model-input.mjs'
import {TRUSTED_RELEASE_REGISTRY_PATH,loadTrustedReleaseRegistry} from './ai-painter-capability-scope-admission.mjs'
import {DEFAULT_TICKET_LEDGER_PATH,loadAndValidateReleasedCapabilityBinding,validateRuntimeCapabilityTicketIntegrity} from './ai-painter-autonomous-package-decision-core-v3.mjs'
import {resolveWritableProjectPath} from './ai-painter-autonomous-package-validation-v1.mjs'
import {publishFileAtomic} from './atomic-file-publication.mjs'
import {inspectNaturalFrameRgbPng} from '../../src/world/game-map-frame/natural-frame-snapshot.mjs'

const root='.runtime/game-map-runtime-frame/worlds/'+identity.worldId
const pointer=root+'/current-native-frame.json'
const domain='visual_world_generation'
const sha=b=>createHash('sha256').update(b).digest('hex')
const valid=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x)
const json=b=>JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(b))
const encode=x=>Buffer.from(JSON.stringify(x))
const own=x=>Object.fromEntries(Object.keys(identity).map(k=>[k,x[k]]))
const reader=()=>createEvolutionInputReader(process.cwd())
function original(read,file,digest,limit=1024**2){
  assert(valid(digest))
  const bytes=read(file,limit)
  assert.equal(sha(bytes),digest,'changed natural frame evidence')
  return bytes
}

let stores
// Use the same verified SQLite readers as the control API. Limit the Node
// TS resolver to the three extensionless imports made by those readers.
async function loadStores(){
  const base=new URL('../../src/server/ai-console-control/',import.meta.url)
  const names=['runtime-release-registry-store','capability-lifecycle-store','review-adjudication-store','capability-lifecycle-contract']
  const file=i=>new URL(names[i]+'.ts',base).href
  const hook=registerHooks({resolve(name,ctx,next){
    const index=names.findIndex(stem=>name==='./'+stem)
    if((ctx.parentURL===file(0)&&(index===1||index===2))||
       (ctx.parentURL===file(1)&&index===3))return next(file(index),ctx)
    return next(name,ctx)
  }})
  try{
    const runtime=await import(file(0))
    const capability=await import(file(1))
    const review=await import(file(2))
    return {...runtime,...capability,...review}
  }finally{hook.deregister()}
}
function exact(rows,predicate){
  const matches=rows.filter(predicate)
  assert.equal(matches.length,1,'ambiguous or missing formal evidence')
  return matches[0]
}
function authority(api){
  const runtime=api.readAiConsoleRuntimeReleaseRegistryStore()
  if(runtime.status==='not_connected')return null
  assert.equal(runtime.status,'connected','runtime publication registry unavailable')
  // The last append for this world is the control registry's committed
  // handoff. Never search backwards for a convenient passing result.
  const publication=runtime.publications.findLast(p=>p.worldId===identity.worldId)
  if(!publication)return null
  const {publishIdentity,activationId,capabilityReleaseIdentity,runtimeFrameCandidateIdentity}=publication
  assert(valid(publishIdentity)&&valid(runtimeFrameCandidateIdentity))
  assert.equal(publication.runtimeFrameStatus,'registered_formal_unconsumed')
  assert.equal(publication.capabilityDomain,domain)
  const active=runtime.activations.findLast(a=>a.capabilityDomain===domain)
  assert(active?.activationId===activationId&&active.activationStatus==='activated')
  assert.equal(active.capabilityReleaseIdentity,capabilityReleaseIdentity)
  const candidate=exact(runtime.candidates,c=>c.runtimeFrameCandidateIdentity===runtimeFrameCandidateIdentity)
  assert.equal(candidate.candidateRecordSha256,publication.candidateRecordSha256)
  assert.deepEqual([candidate.worldId,candidate.tick,candidate.activationId,candidate.capabilityDomain,candidate.capabilityReleaseIdentity],
    [publication.worldId,publication.tick,activationId,domain,capabilityReleaseIdentity])
  assert.equal(candidate.activationRecordSha256,active.activationRecordSha256)
  const lifecycle=api.readAiConsoleCapabilityLifecycleStore(),reviews=api.readAiConsoleReviewAdjudicationStore()
  assert(lifecycle.status==='connected'&&reviews.status==='connected')
  const release=exact(lifecycle.releases,r=>r.capabilityReleaseIdentity===capabilityReleaseIdentity)
  assert.equal(release.releaseRecordSha256,active.capabilityReleaseRecordSha256)
  const result=exact(reviews.reviewResults,r=>r.reviewResultId===publication.reviewResultId)
  const contract=exact(reviews.reviewContracts,r=>r.reviewContractId===publication.reviewContractId)
  assert.equal(result.reviewResultRecordSha256,publication.reviewResultRecordSha256)
  assert.equal(result.validationInputIdentity,runtimeFrameCandidateIdentity)
  assert.equal(result.reviewContractRecordSha256,contract.reviewContractRecordSha256)
  assert.equal(result.reviewContractId,contract.reviewContractId)
  assert.equal(result.capabilityDomain,domain)
  assert.equal(result.reviewStatus,'passed')
  assert.equal(result.resultTerminalStatus,'review_passed')
  assert.equal(contract.contractStatus,'registered_frozen')
  for(const key of ['capabilityDomain','metricDefinitionId','reviewerIdentity','thresholdOperator','thresholdValue','thresholdUnit'])
    assert.equal(contract[key],result[key])
  assert(Number.isFinite(result.metricValue)&&Number.isFinite(contract.thresholdValue))
  assert(contract.thresholdOperator==='greater_or_equal'?result.metricValue>=contract.thresholdValue:
    contract.thresholdOperator==='less_or_equal'&&result.metricValue<=contract.thresholdValue)
  return {publication,candidate,active,release,result,contract}
}

function checkLedger(ticket){
  const filename=resolveWritableProjectPath(process.cwd(),DEFAULT_TICKET_LEDGER_PATH)
  const st=fs.lstatSync(filename)
  assert(st.isFile()&&st.nlink===1)
  const db=new DatabaseSync(filename,{readOnly:true})
  try{
    const row=db.prepare("SELECT * FROM runtime_capability_ticket_consumptions WHERE ticket_id=?").get(ticket.ticketId)
    assert(row&&row.ticket_sha256===ticket.ticketSha256&&row.capability_release_identity===ticket.capabilityReleaseIdentity)
    assert.equal(row.action,ticket.action)
    assert.equal(row.from_state,ticket.currentState)
    assert.equal(row.to_state,ticket.targetState)
    assert.equal(row.output_namespace,ticket.outputNamespace)
    assert(Date.parse(ticket.issuedAt)<=Date.parse(row.consumed_at_utc)&&Date.parse(row.consumed_at_utc)<=Date.parse(ticket.expiresAt))
    assert.deepEqual(JSON.parse(row.consumption_json),{
      schemaVersion:'ai-painter-runtime-capability-consumption-v3',ticketId:ticket.ticketId,ticketSha256:ticket.ticketSha256,
      issuerIdentity:ticket.issuerIdentity,issuerKeyId:ticket.issuerKeyId,capabilityReleaseIdentity:ticket.capabilityReleaseIdentity,
      action:ticket.action,fromState:ticket.currentState,toState:ticket.targetState,outputNamespace:ticket.outputNamespace,
      status:'consumed_once_persisted',consumedAt:row.consumed_at_utc,
    })
  }finally{db.close()}
}

// A console command is only a handoff. Reverify the Painter domain, its
// originals and its consumed, machine-signed frame ticket on both paths.
function painter(ticket,control){
  const verified=loadAndValidateReleasedCapabilityBinding({projectRoot:process.cwd(),requiredCapabilityScope:'ai_painter',
    trustedReleaseRegistryPath:TRUSTED_RELEASE_REGISTRY_PATH,capabilityReleasePath:ticket.capabilityReleasePath})
  assert.equal(verified.verificationStatus,'verified_from_machine_adjudication_and_trusted_registry')
  const {release,verifiedBindings:bound,ticketIssuer}=verified
  assert.equal(release.capabilityScope,'ai_painter')
  assert.equal(release.capabilityReleaseIdentity,ticket.capabilityReleaseIdentity)
  assert.equal(release.modelCapabilityVersion,control.active.capabilityVersionId)
  assert.equal(bound.modelArtifact.identity,control.release.modelIdentity)
  assert.equal(bound.conditionContract.identity,control.active.conditionSchemaId)
  assert.equal(bound.datasetRelease.identity,control.release.datasetReleaseIdentity)
  validateRuntimeCapabilityTicketIntegrity(ticket,{issuerIdentity:ticketIssuer.identity,
    issuerKeyId:ticketIssuer.keyId,publicKey:ticketIssuer.publicKey})
  assert.equal(ticket.action,'runtime_frame.create')
  assert(ticket.outputNamespace.startsWith(release.outputRoot+'/'))
  assert.equal(ticket.outputNamespace,recordRoot+control.publication.publishIdentity)
  assert(release.runtimeAutonomyPolicy.allowedInternalActions.includes(ticket.action))
  assert.equal(ticket.currentState,'adjudicating')
  assert.equal(ticket.targetState,'finalizing')
  assert.equal(ticket.capabilityReleaseSha256,verified.capabilityReleaseSha256)
  assert.equal(ticket.trustedReleaseRegistryPath,TRUSTED_RELEASE_REGISTRY_PATH)
  assert.equal(ticket.trustedReleaseRegistrySha256,verified.trustedReleaseRegistrySha256)
  assert.equal(ticket.policyContractSha256,verified.policySha256)
  assert.deepEqual(ticket.programLineage,release.programLineage)
  checkLedger(ticket)
  return bound
}

const candidateRoot='.runtime/game-map-runtime-frame-candidates/'+identity.worldId+'/'
const recordRoot=root+'/records/'
// Artifacts are looked up only by the registered candidate or publication.
// A manifest never supplies a filesystem path or a replacement review.
function readBundle(control,committed){
  const {candidate,publication,result}=control
  const source=candidateRoot+candidate.runtimeFrameCandidateIdentity+'/'
  const folder=committed?recordRoot+publication.publishIdentity+'/':source
  const {read}=reader()
  const ticketBytes=read(folder+'runtime-ticket.json',65536)
  const ticket=json(ticketBytes),binding=painter(ticket,control)
  const entries={'frame.json':candidate.frameManifestSha256,'review.json':result.evidenceSha256,'native-rgb.png':candidate.imageSha256}
  const files={'runtime-ticket.json':ticketBytes}
  for(const [name,digest] of Object.entries(entries)){
    const proof=exact(ticket.inputEvidence,x=>x.path===source+name)
    assert.equal(proof.sha256,digest)
    files[name]=original(read,folder+name,digest,4*1024**2)
  }
  return {files,binding,ticket}
}

function reference(control,files,storeSha){
  const {publication,candidate}=control
  return {worldId:identity.worldId,tick:publication.tick,publishIdentity:publication.publishIdentity,
    runtimeFrameIdentity:publication.runtimeFrameIdentity,publicationRecordSha256:publication.publicationRecordSha256,
    storeFileSha256:storeSha,frameManifestSha256:candidate.frameManifestSha256,
    reviewSha256:control.result.evidenceSha256,ticketSha256:sha(files['runtime-ticket.json']),
    imageSha256:candidate.imageSha256,pixelSha256:candidate.visualArtifactIdentity}
}
async function verifyFiles(control,bundle,world,storeSha){
  const {candidate,publication,contract,result}=control
  const {files,binding,ticket}=bundle
  const {read}=reader()
  assert.deepEqual(own(world),identity)
  assert.equal(world.version,'natural-world-runtime-save-v1')
  assert.equal(world.tick,publication.tick)
  const {recordContentSha256,...payload}=world
  const {worldState,randomState,ruleVersion,eventCursor,tick,stateVersion}=payload
  assert.equal(baselineDigest(payload),recordContentSha256)
  assert.equal(baselineDigest({...identity,worldState,randomState,ruleVersion,eventCursor,tick,stateVersion}),world.statePayloadSha256)
  assert.equal(baselineDigest(world.worldFacts),world.worldFactsPayloadSha256)
  assert.equal(world.worldFactsPayloadSha256,candidate.worldFactIdentity)
  const inputRoot='.runtime/ai-painter/natural-world-live-map-inputs/'+identity.worldId+'/'+storeSha+'/'
  const descriptorPath=inputRoot+'input.json'
  const descriptor={path:descriptorPath,sha256:candidate.conditionPackageIdentity}
  const store={path:EVOLUTION_STORE,sha256:storeSha}
  const {assertPublicationTransitions}=await import('./natural-frame-publication-admission.mjs')
  const input=assertPublicationTransitions({sources:{store,descriptor},snapshot:{identity}})
  assert.equal(input.schemaVersion,'natural-world-live-map-input-v1')
  assert.deepEqual(input.nativeShape,[1,23,768,1024])
  for(const field of ['tick','stateVersion','eventCursor','statePayloadSha256','recordContentSha256'])assert.equal(input[field],world[field])
  assert.equal(input.factHash,candidate.worldFactIdentity)
  assert.equal(input.contract.path,binding.conditionContract.path)
  assert.equal(input.contract.sha256,binding.conditionContract.sha256)
  const channelContract=json(original(read,input.contract.path,input.contract.sha256)).tensorContract
  const channels=currentSpatialChannels(world.worldFacts.payload)
  assert.equal(channels.size,23)
  assert.deepEqual([...channels.keys()],channelContract.channelOrder)
  assert.deepEqual(input.channels.map(c=>c.id),channelContract.channelOrder)
  for(const c of input.channels){
    assert.equal(c.path,inputRoot+'channels/'+c.id+'.png')
    const raw=original(read,c.path,c.sha256,2*1024**2)
    const decoded=await sharp(raw,{limitInputPixels:1024*768,failOn:'error'}).greyscale().raw().toBuffer({resolveWithObject:true})
    assert.deepEqual([decoded.info.width,decoded.info.height,decoded.info.channels],[1024,768,1])
    assert.equal(sha(decoded.data),c.pixelSha256)
    assert(decoded.data.equals(channels.get(c.id)),'condition bytes differ from the current world')
  }
  const image=await inspectNaturalFrameRgbPng(files['native-rgb.png'],candidate.imageSha256,candidate.visualArtifactIdentity)
  const snapshot={identity,store,descriptor,tick:world.tick,stateVersion:world.stateVersion,eventCursor:world.eventCursor}
  const manifest=json(files['frame.json'])
  assert.deepEqual(manifest.snapshot,snapshot)
  assert.deepEqual(manifest.image,image)
  assert.equal(manifest.capabilityReleaseIdentity,ticket.capabilityReleaseIdentity)
  assert.deepEqual(manifest.modelArtifact,binding.modelArtifact)
  assert.deepEqual(manifest.runtimeInterfaceContract,binding.runtimeInterfaceContract)
  const review=json(files['review.json'])
  assert.equal(review.runtimeFrameCandidateIdentity,candidate.runtimeFrameCandidateIdentity)
  assert.equal(review.frameManifestSha256,candidate.frameManifestSha256)
  assert.equal(review.imageSha256,candidate.imageSha256)
  assert.deepEqual(review.reviewContract,binding.reviewContract)
  assert.equal(review.reviewContractId,contract.reviewContractId)
  assert.equal(review.metricDefinitionId,contract.metricDefinitionId)
  assert.equal(review.metricValue,result.metricValue)
  assert.equal(review.reviewerIdentity,contract.reviewerIdentity)
  assert.equal(review.reviewerVersion,contract.reviewerVersion)
  const rules=json(original(read,binding.reviewContract.path,binding.reviewContract.sha256))
  assert.equal(rules.reviewContractIdentity,binding.reviewContract.identity)
  original(read,rules.reviewerProgramPath,rules.reviewerProgramSha256,4*1024**2)
  assert.equal(review.reviewerProgramSha256,rules.reviewerProgramSha256)
  const metric=exact(rules.thresholds,t=>t.metricId===contract.metricDefinitionId)
  assert.equal(metric.value,contract.thresholdValue)
  assert.equal(metric.unit,contract.thresholdUnit)
  assert.equal(metric.comparator,contract.thresholdOperator)
  return reference(control,files,storeSha)
}

function head(){
  const bytes=reader().read(EVOLUTION_STORE,4*1024**2)
  return {world:json(bytes),storeSha:sha(bytes)}
}

function readPointer(){
  try{return json(reader().read(pointer,8192))}
  catch(error){if(error.code!=='ENOENT')throw error;return null}
}

function checkFresh(api,control,bundle,storeSha){
  assert.deepEqual(authority(api),control,'changed formal publication or activation')
  assert.deepEqual(readBundle(control,true),bundle,'changed formal evidence')
  assert.equal(head().storeSha,storeSha,'world changed before publication')
}

export async function readRegisteredNaturalFrame(record,fileSha256){
  const before=readPointer()
  if(!before)return {status:'missing'}
  assert.equal(before.storeFileSha256,fileSha256)
  const {world,storeSha}=head()
  assert.equal(storeSha,fileSha256)
  assert.deepEqual(world,record)
  const api=await(stores??=loadStores())
  const control=authority(api)
  if(!control)return {status:'unverified'}
  assert.equal(before.publishIdentity,control.publication.publishIdentity)
  const bundle=readBundle(control,true)
  const current=await verifyFiles(control,bundle,world,storeSha)
  assert.deepEqual(before,current)
  checkFresh(api,control,bundle,storeSha)
  assert.deepEqual(readPointer(),before)
  const {publishIdentity,imageSha256,pixelSha256}=current
  return {status:'published',publishIdentity,imageSha256,pixelSha256,width:1024,height:768,bytes:bundle.files['native-rgb.png']}
}

function sameOrCreate(logical,bytes){
  const target=resolveWritableProjectPath(process.cwd(),logical)
  try{publishFileAtomic(target,bytes,{exclusive:true})}
  catch(error){if(error.code!=='EEXIST')throw error}
  assert(reader().read(logical,4*1024**2).equals(bytes),'different bytes at immutable publication path')
}

// The runtime registry transaction has already admitted this candidate and
// consumed its review. Serialize its pending file handoff with the existing
// single writer. A crash can leave unreferenced immutable files, never a
// pointer to a partially written frame. Recovery uses this same identity.
export async function publishReviewedNaturalFrame(){
  const registry=loadTrustedReleaseRegistry(process.cwd(),TRUSTED_RELEASE_REGISTRY_PATH).value
  if(!registry.releaseRecords.some(x=>x.capabilityScope==='ai_painter'))return null
  const api=await(stores??=loadStores())
  const control=authority(api)
  if(!control)return null
  const {world,storeSha}=head()
  const previous=readPointer()
  const {publication}=control
  const replay=previous?.publishIdentity===publication.publishIdentity
  const bundle=readBundle(control,replay)
  const current=await verifyFiles(control,bundle,world,storeSha)
  if(!replay)assert.equal(previous?.runtimeFrameIdentity??null,publication.previousRuntimeFrameIdentity)
  const dbPath=resolveWritableProjectPath(process.cwd(),api.runtimeReleaseRegistryStoreLogicalPath)
  const st=fs.lstatSync(dbPath)
  assert(st.isFile()&&st.nlink===1)
  const db=new DatabaseSync(dbPath)
  try{
    db.exec('BEGIN IMMEDIATE')
    const verify=()=>{
      checkFresh(api,control,bundle,storeSha)
      assert.deepEqual(readPointer(),previous,'natural pointer changed')
    }
    if(replay){
      assert.deepEqual(current,previous)
      verify()
    }else{
      assert.deepEqual(authority(api),control)
      assert.equal(head().storeSha,storeSha)
      assert.deepEqual(readPointer(),previous)
      for(const [name,bytes] of Object.entries(bundle.files))
        sameOrCreate(recordRoot+publication.publishIdentity+'/'+name,bytes)
      publishFileAtomic(resolveWritableProjectPath(process.cwd(),pointer),encode(current),{beforePublish:verify})
    }
    db.exec('COMMIT')
  }finally{db.close()}
  assert.deepEqual(readPointer(),current)
  return {ok:true,status:replay?'already_published':'published',worldId:identity.worldId,
    publishIdentity:publication.publishIdentity,recordPath:pointer,storeFileSha256:storeSha}
}
