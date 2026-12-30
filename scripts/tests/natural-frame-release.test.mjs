import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {registerHooks} from 'node:module'
import {DatabaseSync} from 'node:sqlite'
import {createHash,generateKeyPairSync,sign} from 'node:crypto'
import sharp from 'sharp'
import {canonicalJson,sha256Of,TRUSTED_RELEASE_REGISTRY_PATH,DEFAULT_TICKET_LEDGER_PATH} from '../lib/ai-painter-autonomous-package-decision-core-v3.mjs'
import {currentSpatialChannels} from '../lib/natural-world-current-model-input.mjs'
import {BASELINE_IDENTITY as identity,baselineDigest} from '../lib/natural-world-baseline-proof.mjs'
import {EVOLUTION_STORE} from '../lib/natural-world-evolution-input.mjs'
import {readPublishedNaturalFrame} from '../../src/world/game-map-frame/natural-frame-publication.mjs'

const sha=b=>createHash('sha256').update(b).digest('hex')
const dbPath='.runtime/ai-console/runtime/fixture.sqlite'
const worldId=identity.worldId
const publicationRoot='.runtime/game-map-runtime-frame/worlds/'+worldId
const pointer=publicationRoot+'/current-native-frame.json'
const inputRoot='.runtime/ai-painter/natural-world-live-map-inputs/'+worldId+'/'
const candidateId=sha('fixture-candidate')
const candidateRoot='.runtime/game-map-runtime-frame-candidates/'+worldId+'/'+candidateId+'/'
function put(file,value){
  const bytes=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value))
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file,bytes,{flag:'wx'})
  return {path:file,sha256:sha(bytes)}
}

// Synthetic Store with adjacent events. No local Store, image, key or DB is copied.
async function sources(){
  const layers={terrainRegions:[],walkableRegions:[],collisionRegions:[],
    objectFootprints:[{kind:'rock',footprint:{x:10,y:12,width:6,height:8}}]}
  const evolution=EVOLUTION_STORE+'.evolution/'
  const step=cursor=>{
    const commit={businessKey:sha('business'+cursor),eventSha256:sha('event'+cursor)}
    const state={...identity,tick:cursor,stateVersion:cursor,eventCursor:cursor,randomState:{seed:cursor},ruleVersion:'fixture',
      worldState:{payload:{environment:{evolution:{commit}}}}}
    const worldFacts={payload:layers}
    const record={...state,version:'natural-world-runtime-save-v1',statePayloadSha256:baselineDigest(state),
      worldFacts,worldFactsPayloadSha256:baselineDigest(worldFacts)}
    record.recordContentSha256=baselineDigest(record)
    return {commit,record}
  }
  const {record:world,commit}=step(2),prior=step(1)
  const store=put(EVOLUTION_STORE,world)
  const name=evolution+commit.businessKey+'.'
  const before=put(name+sha(JSON.stringify(prior.record))+'.before.json',prior.record)
  const events=(entry,cursor,fileSha256,more={})=>{
    const prefix=evolution+entry.businessKey+'.'
    return [put(prefix+entry.eventSha256+'.event.json',{identity,...entry,cursor,...more}),
      put(prefix+'receipt.json',{identity,...entry,fileSha256,eventCursor:cursor})]
  }
  const [priorEvent,priorReceipt]=events(prior.commit,1,before.sha256)
  const [event,receipt]=events(commit,2,store.sha256,{previousEventSha256:prior.commit.eventSha256,before:{expectedFileSha256:before.sha256}})
  const currentSnapshot=put(name+store.sha256+'.record.json',world)
  const dir=inputRoot+store.sha256+'/'
  const channels=currentSpatialChannels(layers),inputs=[]
  for(const [id,pixels] of channels){
    const png=await sharp(pixels,{raw:{width:1024,height:768,channels:1}}).toColourspace('b-w').png().toBuffer()
    inputs.push({id,pixelSha256:sha(pixels),...put(dir+'channels/'+id+'.png',png)})
  }
  const contract=put('data/fixture-condition.json',{tensorContract:{channelOrder:[...channels.keys()]}})
  const {tick,eventCursor,stateVersion,recordContentSha256,statePayloadSha256}=world
  const descriptor=put(dir+'input.json',{schemaVersion:'natural-world-live-map-input-v1',identity,head:store,contract,
    nativeShape:[1,23,768,1024],channels:inputs,tick,eventCursor,stateVersion,recordContentSha256,statePayloadSha256,
    factHash:world.worldFactsPayloadSha256,currentSnapshot,previousSnapshot:before,event,receipt,priorEvent,priorReceipt})
  return {world,conditionContract:{...contract,identity:'fixture-condition'},snapshot:{identity,store,descriptor,tick,stateVersion,eventCursor}}
}

function consumedTicket(verified,inputEvidence,privateKey){
  const body={ticketId:'fixture-ticket',issuerIdentity:'fixture-issuer',issuerKeyId:'fixture-key',
    action:'runtime_frame.create',currentState:'adjudicating',targetState:'finalizing',singleUse:true,
    status:'issued_not_consumed',noPrivilegeEscalation:true,outputNamespace:publicationRoot+'/records/'+sha('publication'),
    capabilityReleaseIdentity:verified.release.capabilityReleaseIdentity,capabilityReleasePath:'data/fixture-release.json',
    capabilityReleaseSha256:verified.capabilityReleaseSha256,trustedReleaseRegistryPath:TRUSTED_RELEASE_REGISTRY_PATH,
    trustedReleaseRegistrySha256:verified.trustedReleaseRegistrySha256,policyContractSha256:verified.policySha256,
    programLineage:verified.release.programLineage,inputEvidence,issuedAt:'2026-01-01T01:00:00Z',expiresAt:'2026-01-01T01:01:00Z'}
  const ticket={...body,ticketSha256:sha256Of(body)}
  const machineSignature=sign(null,Buffer.from(canonicalJson(ticket)),privateKey).toString('base64url')
  put(candidateRoot+'runtime-ticket.json',{...ticket,machineSignature})
  const row={schemaVersion:'ai-painter-runtime-capability-consumption-v3',ticketId:ticket.ticketId,
    ticketSha256:ticket.ticketSha256,issuerIdentity:ticket.issuerIdentity,issuerKeyId:ticket.issuerKeyId,
    capabilityReleaseIdentity:ticket.capabilityReleaseIdentity,action:ticket.action,fromState:ticket.currentState,
    toState:ticket.targetState,outputNamespace:ticket.outputNamespace,status:'consumed_once_persisted',consumedAt:'2026-01-01T01:00:01Z'}
  const db=new DatabaseSync(DEFAULT_TICKET_LEDGER_PATH)
  try{
    db.exec('CREATE TABLE runtime_capability_ticket_consumptions(ticket_id TEXT PRIMARY KEY,ticket_sha256,capability_release_identity,action,from_state,to_state,output_namespace,consumed_at_utc,consumption_json)')
    db.prepare('INSERT INTO runtime_capability_ticket_consumptions VALUES(?,?,?,?,?,?,?,?,?)').run(
      row.ticketId,row.ticketSha256,row.capabilityReleaseIdentity,row.action,row.fromState,row.toState,row.outputNamespace,row.consumedAt,JSON.stringify(row))
  }finally{db.close()}
}

async function fixture(){
  const {world,snapshot,conditionContract}=await sources()
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const judge=put('data/fixture-reviewer.json',{test:true})
  const reviewContract={identity:'fixture-rule',...put('data/fixture-rule.json',{reviewContractIdentity:'fixture-rule',
    reviewerProgramPath:judge.path,reviewerProgramSha256:judge.sha256,
    thresholds:[{metricId:'fixture-metric',value:0.5,unit:'ratio',comparator:'greater_or_equal'}]})}
  const modelArtifact={identity:'fixture-model'},runtimeInterfaceContract={identity:'fixture-runtime'}
  const verified={verificationStatus:'verified_from_machine_adjudication_and_trusted_registry',
    capabilityReleaseSha256:sha('release'),trustedReleaseRegistrySha256:sha('registry'),policySha256:sha('policy'),
    ticketIssuer:{identity:'fixture-issuer',keyId:'fixture-key',publicKey},
    release:{outputRoot:'.runtime/game-map-runtime-frame',capabilityScope:'ai_painter',capabilityReleaseIdentity:'fixture-painter',modelCapabilityVersion:'fixture-version',
      programLineage:{fixture:sha('program')},runtimeAutonomyPolicy:{allowedInternalActions:['runtime_frame.create']}},
    verifiedBindings:{conditionContract,reviewContract,modelArtifact,runtimeInterfaceContract,datasetRelease:{identity:'fixture-dataset'}}}
  const pixels=Buffer.alloc(1024*768*3,128)
  const png=await sharp(pixels,{raw:{width:1024,height:768,channels:3}}).png().toBuffer()
  const image=put(candidateRoot+'native-rgb.png',png)
  const frame=put(candidateRoot+'frame.json',{snapshot,capabilityReleaseIdentity:'fixture-painter',modelArtifact,runtimeInterfaceContract,
    image:{format:'png',width:1024,height:768,fileSha256:image.sha256,pixelSha256:sha(pixels)}})
  const evidence=put(candidateRoot+'review.json',{runtimeFrameCandidateIdentity:candidateId,frameManifestSha256:frame.sha256,
    imageSha256:image.sha256,reviewContract,reviewContractId:'fixture-contract',reviewerIdentity:'fixture-judge',
    reviewerVersion:'v1',reviewerProgramSha256:judge.sha256,metricDefinitionId:'fixture-metric',metricValue:0.95})
  consumedTicket(verified,[image,frame,evidence],privateKey)
  const scope={capabilityDomain:'visual_world_generation',activationId:'fixture-active',capabilityReleaseIdentity:'fixture-console-release'}
  const active={...scope,activationStatus:'activated',activationRecordSha256:sha('activation'),capabilityReleaseRecordSha256:sha('console-release'),
    conditionSchemaId:conditionContract.identity,capabilityVersionId:'fixture-version'}
  const fields={...scope,worldId,tick:world.tick,runtimeFrameCandidateIdentity:candidateId,candidateRecordSha256:sha('candidate')}
  const candidate={...fields,activationRecordSha256:active.activationRecordSha256,worldFactIdentity:world.worldFactsPayloadSha256,
    conditionPackageIdentity:snapshot.descriptor.sha256,imageSha256:image.sha256,visualArtifactIdentity:sha(pixels),frameManifestSha256:frame.sha256}
  const publication={...fields,publishIdentity:sha('publication'),runtimeFrameStatus:'registered_formal_unconsumed',
    runtimeFrameIdentity:sha('runtime'),previousRuntimeFrameIdentity:null,reviewResultId:'fixture-result',
    reviewContractId:'fixture-contract',reviewResultRecordSha256:sha('result'),publicationRecordSha256:sha('publication-record')}
  const contract={capabilityDomain:scope.capabilityDomain,contractStatus:'registered_frozen',reviewContractId:publication.reviewContractId,
    reviewerIdentity:'fixture-judge',reviewerVersion:'v1',metricDefinitionId:'fixture-metric',reviewContractRecordSha256:sha('contract'),
    thresholdOperator:'greater_or_equal',thresholdValue:0.5,thresholdUnit:'ratio'}
  const result={...contract,reviewResultId:publication.reviewResultId,reviewResultRecordSha256:publication.reviewResultRecordSha256,
    metricValue:0.95,reviewStatus:'passed',resultTerminalStatus:'review_passed',validationInputIdentity:candidateId,evidenceSha256:evidence.sha256}
  fs.mkdirSync(path.dirname(dbPath),{recursive:true})
  new DatabaseSync(dbPath).close()
  return {world,snapshot,publication,result,verified,png,active,
    runtime:{status:'connected',activations:[active],candidates:[candidate],publications:[publication]},
    review:{status:'connected',reviewResults:[result],reviewContracts:[contract]},
    lifecycle:{status:'connected',releases:[{capabilityReleaseIdentity:scope.capabilityReleaseIdentity,
      releaseRecordSha256:active.capabilityReleaseRecordSha256,modelIdentity:modelArtifact.identity,datasetReleaseIdentity:'fixture-dataset'}]}}
}

// Replace only external registry responses. The ticket verification, consumption,
// current-world checks, immutable publication, interrupted retry and read are real.
function fixtureReaders(t,data){
  const library=new URL('../lib/natural-frame-publication.mjs',import.meta.url).href
  const from=name=>'export * from '+JSON.stringify(new URL(name,library).href)+';'
  const key='__naturalFrameFixture'
  globalThis[key]=data
  const sources=new Map([
    ['ai-painter-capability-scope-admission.mjs',from('./ai-painter-capability-scope-admission.mjs')+
      'export const loadTrustedReleaseRegistry=()=>({value:{releaseRecords:[{capabilityScope:"ai_painter"}]}})'],
    ['ai-painter-autonomous-package-decision-core-v3.mjs',from('./ai-painter-autonomous-package-decision-core-v3.mjs')+
      'export const loadAndValidateReleasedCapabilityBinding=()=>globalThis.'+key+'.verified'],
    ['runtime-release-registry-store.ts','export const runtimeReleaseRegistryStoreLogicalPath='+JSON.stringify(dbPath)+
      ',readAiConsoleRuntimeReleaseRegistryStore=()=>globalThis.'+key+'.runtime'],
    ['review-adjudication-store.ts','export const readAiConsoleReviewAdjudicationStore=()=>globalThis.'+key+'.review'],
    ['capability-lifecycle-store.ts','export const readAiConsoleCapabilityLifecycleStore=()=>globalThis.'+key+'.lifecycle'],
  ])
  const hooks=registerHooks({resolve(name,context,next){
    const stem=name.split('/').at(-1)
    if(context.parentURL===library&&sources.has(stem))
      return {url:'data:text/javascript,'+encodeURIComponent(sources.get(stem)),shortCircuit:true}
    return next(name,context)
  }})
  t.after(()=>{hooks.deregister();delete globalThis[key]})
}

test('isolated natural handoff rejects mismatched review and ticket, retries atomically, rechecks revocation and state',async t=>{
  const project=process.cwd()
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'natural-frame-release-'))
  t.after(()=>{
    process.chdir(project)
    assert.equal(path.dirname(fs.realpathSync(tmp)),fs.realpathSync(os.tmpdir()))
    assert(path.basename(tmp).startsWith('natural-frame-release-'))
    fs.rmSync(tmp,{recursive:true,force:true})
  })
  process.chdir(tmp)
  const data=await fixture()
  fixtureReaders(t,data)
  const {publishReviewedNaturalFrame:publish,readRegisteredNaturalFrame:read}=await import('../lib/natural-frame-publication.mjs')
  const args=[data.world,data.snapshot.store.sha256]
  assert.equal((await readPublishedNaturalFrame({record:args[0],fileSha256:args[1]})).status,'missing')
  data.result.validationInputIdentity=sha('another-candidate')
  await assert.rejects(publish,/strictly equal/)
  data.result.validationInputIdentity=candidateId
  data.result.metricValue=0.4
  await assert.rejects(publish,{code:'ERR_ASSERTION'})
  data.result.metricValue=0.95
  const ticket=candidateRoot+'runtime-ticket.json',original=fs.readFileSync(ticket)
  fs.writeFileSync(ticket,JSON.stringify({...JSON.parse(original),machineSignature:'broken'}))
  await assert.rejects(publish,/signature mismatch/)
  fs.writeFileSync(ticket,original)
  assert.equal(fs.existsSync(pointer),false)
  const rename=fs.renameSync
  const intercept=t.mock.method(fs,'renameSync',(from,to)=>{
    if(path.basename(to)==='current-native-frame.json')throw new Error('fixture interruption')
    return rename(from,to)
  })
  await assert.rejects(publish,/fixture interruption/)
  intercept.mock.restore()
  assert.equal(fs.existsSync(pointer),false)
  assert.equal((await publish()).status,'published')
  const committed=fs.readFileSync(pointer)
  fs.writeFileSync(candidateRoot+'native-rgb.png','candidate no longer available')
  assert.equal((await publish()).status,'already_published')
  assert.deepEqual(fs.readFileSync(pointer),committed)
  assert.deepEqual((await read(...args)).bytes,data.png)
  data.active.activationStatus='revoked'
  await assert.rejects(()=>read(...args),{code:'ERR_ASSERTION'})
  data.active.activationStatus='activated'
  const input=inputRoot+args[1]+'/channels/object_rock.png'
  const plane=fs.readFileSync(input)
  fs.appendFileSync(input,'changed')
  await assert.rejects(()=>read(...args),/changed natural frame evidence/)
  fs.writeFileSync(input,plane)
  fs.appendFileSync(EVOLUTION_STORE,' ')
  await assert.rejects(()=>read(...args),{code:'ERR_ASSERTION'})
  fs.writeFileSync(EVOLUTION_STORE,JSON.stringify(data.world))
  fs.appendFileSync(publicationRoot+'/records/'+data.publication.publishIdentity+'/native-rgb.png','changed')
  await assert.rejects(()=>read(...args),/changed natural frame evidence/)
  assert.deepEqual(fs.readFileSync(pointer),committed)
})
