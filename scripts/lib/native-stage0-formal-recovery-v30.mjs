import assert from 'node:assert/strict'
import {createHash,sign,verify} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {ensureStage4V2MachineTicketIssuer} from './ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs'
import {ROOT,safe} from './world-initialized-evolution.mjs'
import {publishFileAtomic} from './atomic-file-publication.mjs'

const MiB=1024**2
const id='stage0-native-256-support-structure-v30'
const base='.runtime/ai-painter/native-stage0-formal-training/'+id
const gov='data/ai-painter/system-governance/ai-painter-'
const keys='.runtime/ai-painter/machine-keys/native-stage0-formal-recovery-v30'
const evidence='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/formal-resume-1683-v30'
const ledger=evidence+'/owner.json'
export const ownerRoute='--v30-recovery'
export const ownerFolder='owner-1683'
export const recoveryRoot=base+'/continuations/'+ownerFolder
export const recoveryContract=gov+'native-stage0-formal-recovery-v30.json'
export const packagePath=evidence+'/formal-dispatch.json'
const encoded=o=>Buffer.from(JSON.stringify(o))
const sha=b=>createHash('sha256').update(b).digest('hex')
const digest=o=>sha(encoded(o))
const protectedKey=keys+'/public-key.pem'

export function verifyClosedEntry({terminal,worker,owner,ticket,ticketRef,inventory,cleanup}){
  assert.equal(terminal.status,'failed_closed')
  assert.equal(terminal.runId,id)
  assert.deepEqual([terminal.reservedSegments,terminal.sealedSegments,terminal.unconfirmedSegment,terminal.sealedPairs],[2,1,2,24])
  assert.deepEqual(inventory.slice().sort(),['card.csv','ownership.json','ticket.json','worker-failure.json'])
  assert.equal(worker.runId,id)
  assert.deepEqual(worker.ticket,ticketRef)
  assert.equal(worker.policySha256,ticket.policySha256)
  assert.equal(worker.segment,2)
  assert.equal(ticket.runId,id)
  assert.deepEqual([ticket.segment,ticket.startPair,ticket.endPair],[2,24,48])
  // Only the frozen checking_entry exception path emits entryResources.
  const e=worker.entryResources
  assert.deepEqual(e,worker.entryAdmission.last)
  assert(worker.detail.startsWith('native_stage0_formal/entry headroom host '))
  assert.equal(e.hostMinimumBytes,13*2**30)
  assert(e.hostFreeBytes>=0&&e.hostFreeBytes<e.hostMinimumBytes&&e.diskFreeBytes>=e.diskMinimumBytes)
  const {receipt:r}=owner,p=r.proof
  assert(owner.ok===false&&r.ownerClosed&&r.cleanupConfirmed&&r.guardReleaseConfirmed&&r.liveOwnerCleanupConfirmed)
  assert.equal(r.guard.state,'released_after_confirmed_cleanup')
  assert.equal(p.exitCode,1)
  assert.equal(p.activeProcessesAfterCleanup,0)
  assert.equal(p.rootPid,worker.pid)
  assert(p.assignedBeforeResume&&p.killOnJobClose&&p.stopReason===null)
  assert.equal(cleanup.bindingBase64,p.bindingBase64)
  assert.equal(cleanup.rootPid,worker.pid)
  assert.equal(cleanup.activeProcessesAfterCleanup,0)
  const binding=JSON.parse(Buffer.from(p.bindingBase64,'base64'))
  assert.equal(binding.guard.identity,r.guard.identity)
  assert.equal(binding.guard.runnerPid,ticket.ownerRunnerPid)
  return {phase:'entry_before_model',D:0,G:0,jobMs:r.elapsedMs,unknownFrozen:{D:0,G:0},clean:true}
}

export function recoveryBudget({originalMs,oldBytes,firstJobMs,checkpointBytes,settled,done=24,chargedMs=0}){
  for(const n of [originalMs,oldBytes,firstJobMs,checkpointBytes,done,chargedMs])
    assert(Number.isSafeInteger(n)&&n>=0)
  assert(originalMs>=firstJobMs+settled.jobMs&&firstJobMs>0&&firstJobMs<=840000)
  assert(settled.clean&&settled.D===0&&settled.G===0)
  assert(done>=24&&done<=1152&&done%24===0)
  const remaining=1152-done,segments=remaining/24
  const usableMs=32400000-originalMs-chargedMs
  assert(usableMs>0,'cumulative run window exhausted')
  const fullEstimateMs=segments*firstJobMs+120000
  const recoveryBytes=128*MiB
  assert(checkpointBytes*2+65536<recoveryBytes)
  return {version:'owner-1683/v1',units:'bytes and milliseconds',
    original:{D:24,G:24,jobCount:2,elapsedMs:originalMs,failed: settled,retainedBytes:oldBytes},
    admission:{qualification:'reuse_verified_v3_separate',trainingUpdates:0},
    execution:{segments,remainingD:remaining,remainingG:remaining,unconfirmedD:0,unconfirmedG:0,
      workerJobs:segments+1,finalReadbackJobs:1,coreLimit:2,jobMemory:8*2**30,
      segmentMs:840000,fullEstimateMs,usableMs,runCumulativeMs:32400000,
      preparationIncluded:true,preparationAndCleanupCoreMs:usableMs*2,
      finalReadbackMs:120000,observation:[24,48],formalPackages:1},
    storage:{oldBytes,recoveryBytes,totalBytes:oldBytes+recoveryBytes,checkpointBytes,
      transientAndPrevious:checkpointBytes*2,gradientReserve:64*MiB,controlReserve:65536,minimumFree:2048*MiB}}
}

function delegation(ref){
  const owner=ref(ledger)
  assert.equal(owner.sha256,'069bdf8e57031c79a7b49d3c8039992a94cfa1f03c646dea1f181d0d45373108')
  const db=new DatabaseSync(safe('.runtime/local-backup/module.sqlite'),{readOnly:true})
  try{
    const e=db.prepare("SELECT sha,event_id,payload_json FROM work_events WHERE rowid=1684 AND task_id='WORLD-BASELINE-001'").get()
    assert.equal(e.sha,'6305f30f8c19a6dec7aa86789ab4fec96a37ff33c7178b90ce16f1ba4c5055b1')
    const body=JSON.parse(e.payload_json)
    assert.equal(body.planReferenceResolution,'resolved')
    assert(body.evidenceReferences.some(x=>x.logicalPath===owner.path&&x.sha256===owner.sha256))
    return {event:e.event_id,sha:e.sha,owner}
  }finally{db.close()}
}

export const chainRoute='--v30-1689'
export const chainFolder='owner-1689'
export const chainRoot=base+'/continuations/'+chainFolder
export const chainEvidence='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v30-1689'
export const chainContract=gov+'native-stage0-formal-recovery-v30-1689.json'
export const chainPackage=chainEvidence+'/formal-dispatch.json'
const domain='WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30'
export function verifySignature(envelope,key,chain=false){
  assert.equal(envelope.body.domain,domain+(chain?'-1689':''))
  assert(verify(null,encoded(envelope.body),key,Buffer.from(envelope.signature,'base64')),'invalid formal recovery signature')
  return envelope.body
}

function put(file,body){
  const bytes=encoded(body)
  const dest=safe(file)
  if(!fs.existsSync(dest)){
    assert(fs.statfsSync(path.dirname(dest)).bavail*fs.statfsSync(path.dirname(dest)).bsize>2048*MiB+2*bytes.length+65536)
    try{publishFileAtomic(dest,bytes,{exclusive:true})}catch(e){if(e.code!=='EEXIST')throw e}
  }
  assert(fs.readFileSync(dest).equals(bytes),'existing immutable authorization differs')
}

export function bindRecovery({ref,verified,json,usage,policy,p,originalQualification,independent,issue=false,chain=false,inherit,clockStep,updateCharges,readAnchor}){
  const contractFile=chain?chainContract:recoveryContract
  assert.equal(p.sha256,'a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d')
  assert.equal(policy.runId,id)
  const request=delegation(ref)
  const rules=json(contractFile)
  assert.equal(rules.policy.sha256,p.sha256)
  assert.deepEqual(rules.owner,request.owner)
  assert.deepEqual(rules.budget,policy.budget)
  assert.deepEqual(rules.limits,policy.service.resourceLimits)
  verified(rules.policy)
  verified(rules.guide)
  assert.equal(rules.id,id)
  const old=base+'/terminal.json',terminal=json(old)
  assert.deepEqual(ref(old),rules.oldTerminal)
  const opening=json(base+'/opening.json')
  assert.deepEqual(opening.policy,p)
  const prior=json(verified(opening.grant).path)
  assert.equal(prior.mode,'formal_stage0_single_attempt')
  assert.deepEqual(prior.qualification,originalQualification)
  const seal=json(verified(terminal.lastSealed,base+'/segments/01/seal.json').path)
  assert.deepEqual(verified(seal.checkpoint,base+'/segments/01/recovery.pt'),terminal.mostRecentSealedCheckpoint)
  const second=base+'/segments/02/',ticketRef=ref(second+'ticket.json'),ticket=json(ticketRef.path)
  assert.deepEqual(ticket.previous,{receipt:terminal.lastSealed,checkpoint:seal.checkpoint})
  assert.equal(ticket.policySha256,p.sha256)
  const owner=json(second+'ownership.json'),cleanupPath='.runtime/ai-painter/owned-worker-guards/'+owner.receipt.guard.identity+'-native/cleanup-observation.json'
  const settled=verifyClosedEntry({terminal,worker:json(second+'worker-failure.json'),owner,ticket,ticketRef,
    inventory:fs.readdirSync(safe(base+'/segments/02')),cleanup:json(cleanupPath)})
  const rebind=chain&&fs.existsSync(safe(chainRoot+'/terminal.json'))&&ref(chainRoot+'/terminal.json').sha256==='c41707faa497677ff244a28f2a08b64bbc14a52511b6e4d1383fbbe228e08e1e'
  // Verify the parent against its original signed list. The replacement
  // separately verifies every installed byte and every changed predecessor.
  const priorFile=(pin,name)=>rebind?pin:verified(pin,name)
  const changes=new Map(rules.publicationRepairs.map(q=>[q.before.path,q]))
  const programs=policy.programs.map(x=>{
    const y=changes.get(x.path)
    if(y){assert.deepEqual(y.before,x);changes.delete(x.path)}
    return priorFile(y?y.after:x,x.path)
  })
  assert.equal(changes.size,0)
  for(const file of rules.additionalPrograms)programs.push(priorFile(file))
  assert.equal(sha(fs.readFileSync(policy.service.interpreter.path)),policy.service.interpreter.sha256)
  assert.equal(sha(fs.readFileSync(process.execPath)),rules.nodeSha256)
  for(const f of [policy.trainMembership,policy.validationMembership,policy.sourceRelease,policy.sourceOperands])verified(f)
  const data=json(policy.sourceOperands.path)
  assert.equal(new Set(data.historicalTrainOrder).size,48)
  for(const x of data.inputs){verified(x.image);verified(x.pack)}
  assert.equal(independent.state,'completed')
  assert.equal(independent.consumed,true)
  assert.equal(independent.trainingGranted,false)
  assert.deepEqual(independent.added,{D:1,G:1})
  for(const file of rules.qualification)verified(file)
  if(chain){
    const previous=verifySignature(json(verified(rules.parentPermit,packagePath).path),fs.readFileSync(safe(protectedKey)))
    assert.deepEqual(previous.request,request)
    assert.deepEqual(previous.policy,p)
    assert.equal(previous.root,recoveryRoot)
    assert.deepEqual(previous.originalQualification,originalQualification)
    assert.deepEqual(previous.qualification,rules.qualification)
    assert.deepEqual(previous.oldTerminal,ref(old))
    assert.deepEqual(previous.contract,ref(recoveryContract))
    const parent=json(recoveryRoot+'/opening.json')
    assert.deepEqual(parent.continuation,rules.parentPermit)
    assert.deepEqual(json(verified(parent.resourceLedger,evidence+'/resource-ledger-v1.json').path),previous.budget)
    const next=json(verified(rules.parentTerminal,recoveryRoot+'/terminal.json').path)
    assert.deepEqual([next.status,next.runId,next.sealedSegments,next.sealedPairs,next.reservedSegments,next.unconfirmedSegment],['failed_closed',id,15,360,15,null])
    assert.equal(next.reason,'V30 worker load risk, projected shortfall bytes: 222810112')
    const anchor=verified(next.lastSealed,recoveryRoot+'/segments/15/seal.json')
    assert.deepEqual(verified(json(anchor.path).checkpoint,recoveryRoot+'/segments/15/recovery.pt'),next.mostRecentSealedCheckpoint)
    const lineage=inherit()
    const owner=verified(rules.delegation,chainEvidence+'/owner.json')
    assert.equal(owner.sha256,'5a53120f2fee135d501242b8f74ca8a2188c1575d2a19bc70353191508ea72e0')
    const ack=json(verified(rules.readback,chainEvidence+'/owner-readback.json').path)
    assert.deepEqual(ack.owner,owner)
    const db=new DatabaseSync(safe('.runtime/local-backup/module.sqlite'),{readOnly:true})
    try{
      const row=db.prepare("select sha,event_id,payload_json from work_events where rowid=1690 and task_id='WORLD-BASELINE-001'").get()
      assert.equal(row.sha,'a5d3051f8f5ed808eb1a802ccef0503d591c57928f7d19ac759c6b870e9be47e')
      assert.equal(row.event_id,ack.event);assert.equal(row.sha,ack.sha)
      const detail=JSON.parse(row.payload_json)
      assert.equal(detail.planReferenceResolution,'resolved')
      assert(detail.evidenceReferences.some(x=>x.logicalPath===owner.path&&x.sha256===owner.sha256))
    }finally{db.close()}
    const authority=json(owner.path)
    assert.deepEqual(authority.approval,ack.approval)
    assert.deepEqual(authority.anchor,next.mostRecentSealedCheckpoint)
    const precheck=json(verified(rules.precheck,chainEvidence+'/anchor-check.json').path)
    assert.deepEqual(precheck.checkpoint,authority.anchor)
    assert.deepEqual(precheck.stateDigest,json(anchor.path).stateDigest)
    assert.equal(precheck.pairs,360)
    const budget=chainBudget(lineage,authority.approval)
    const body={domain:domain+'-1689',request:{owner,event:ack.event,sha:ack.sha,readback:rules.readback},
      executionId:chainFolder,runId:id,root:chainRoot,policy:p,contract:ref(chainContract),
      parentPermit:rules.parentPermit,oldTerminal:rules.parentTerminal,oldSeal:anchor,checkpoint:authority.anchor,
      precheck:rules.precheck,lineage,qualification:rules.qualification,programsSha256:digest(programs),
      publicationRepairs:rules.publicationRepairs,additionalPrograms:rules.additionalPrograms,originalQualification,
      interpreter:policy.service.interpreter,startPair:360,endPair:1152,sealedSegments:15,automaticRetries:3,budget}
    const file=chainEvidence+'/resource-ledger-v1.json'
    if(issue&&!fs.existsSync(safe(chainPackage))){
      assert(!fs.existsSync(safe(chainRoot+'/opening.json')),'already accepted')
      put(file,budget);assert.deepEqual(json(file),budget)
      signedPublication(chainPackage,body)
    }
    assert.deepEqual(json(file),budget)
    assert.deepEqual(verifySignature(json(chainPackage),fs.readFileSync(safe(protectedKey)),true),body)
    const install=rebind?bindClockReplacement({programs,ref,json,verified,issue,clockStep,updateCharges,readAnchor}):{programs}
    return {...install,permit:ref(chainPackage),budget,budgetRef:ref(file),key:ref(protectedKey)}
  }
  const oldBytes=usage(base)-usage(recoveryRoot)
  const budget=recoveryBudget({originalMs:Date.parse(terminal.atUtc)-Date.parse(opening.startedAtUtc),oldBytes,
    firstJobMs:json(seal.ownership.path).receipt.elapsedMs,checkpointBytes:seal.checkpoint.bytes,settled})
  assert.equal(budget.original.elapsedMs,659802)
  const body={domain:'WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30',request,
    executionId:ownerFolder,runId:id,root:recoveryRoot,policy:p,contract:ref(recoveryContract),
    oldTerminal:ref(old),oldSeal:terminal.lastSealed,checkpoint:seal.checkpoint,
    failure:[ticketRef,ref(second+'ownership.json'),ref(second+'worker-failure.json'),ref(cleanupPath)],
    qualification:rules.qualification,programsSha256:digest(programs),publicationRepairs:rules.publicationRepairs,
    additionalPrograms:rules.additionalPrograms,originalQualification,interpreter:policy.service.interpreter,
    startPair:24,endPair:1152,sealedSegments:1,automaticRetries:0,budget}
  const budgetPath=evidence+'/resource-ledger-v1.json'
  if(issue&&!fs.existsSync(safe(packagePath))){
    assert(!fs.existsSync(safe(recoveryRoot+'/opening.json')),'cannot replace a signed package in use')
    put(budgetPath,budget)
    assert.deepEqual(json(budgetPath),budget)
    const {privateKey,issuer}=ensureStage4V2MachineTicketIssuer({projectRoot:ROOT,machineKeyRoot:keys})
    assert.equal(issuer.protectedPrivateKey.protectionScheme,'windows_dpapi_local_machine_v1')
    assert.equal(issuer.protectedPrivateKey.plaintextPersistenceAllowed,false)
    put(packagePath,{body,signature:sign(null,encoded(body),privateKey).toString('base64')})
  }
  assert.deepEqual(json(budgetPath),budget)
  const verifiedBody=verifySignature(json(packagePath),fs.readFileSync(safe(protectedKey)))
  assert.deepEqual(verifiedBody,body,'signed formal recovery differs from current evidence')
  return {programs,permit:ref(packagePath),budget,budgetRef:ref(budgetPath),key:ref(protectedKey)}
}

function signedPublication(file,body){
  if(!fs.existsSync(safe(file))){
    const {privateKey,issuer}=ensureStage4V2MachineTicketIssuer({projectRoot:ROOT,machineKeyRoot:keys})
    assert.equal(issuer.protectedPrivateKey.protectionScheme,'windows_dpapi_local_machine_v1')
    assert.equal(issuer.protectedPrivateKey.plaintextPersistenceAllowed,false)
    put(file,{body,signature:sign(null,encoded(body),privateKey).toString('base64')})
  }
  const envelope=JSON.parse(fs.readFileSync(safe(file)))
  assert(verify(null,encoded(envelope.body),fs.readFileSync(safe(protectedKey)),Buffer.from(envelope.signature,'base64')))
  assert.deepEqual(envelope.body,body)
}

// Reconcile exactly the failed 33rd attempt. Neither the old dispatch nor its
// terminal, budget, first acceptance time or update depths are rewritten.
function bindClockReplacement({programs,ref,json,verified,issue,clockStep,updateCharges,readAnchor}){
  const folder=chainEvidence+'/clock-1',snapshot=ref(folder+'/failure.json')
  assert.equal(snapshot.sha256,'436d0c60752dad6606ea29c457113fa47bcae980ba8c7d82a37646e86ee93cd0')
  const proof=json(snapshot.path),loss=verified(proof.loss,chainRoot+'/failures/owner-1689-0/loss.json')
  const original=json(verified(proof.terminal,chainRoot+'/terminal.json').path)
  assert.deepEqual(json(chainRoot+'/events/terminal.json').source,proof.terminal)
  assert.deepEqual([original.status,original.sealedPairs,original.unconfirmedSegment],['failed_closed',768,33])
  const failed=json(loss.path),prior={receipt:verified(proof.previous,chainRoot+'/segments/32/seal.json'),checkpoint:verified(proof.checkpoint)}
  assert.deepEqual(original.lastSealed,prior.receipt)
  assert.deepEqual(original.mostRecentSealedCheckpoint,prior.checkpoint)
  assert.deepEqual(json(prior.receipt.path).checkpoint,prior.checkpoint)
  assert.deepEqual(json(chainRoot+'/settlements/32.json').commit,prior.receipt)
  const step=clockStep(failed.detail,fs.readFileSync(safe(verified(proof.event,folder+'/4431.xml').path),'utf8'))
  assert.deepEqual([step?.record,step?.delta],[4431,3600])
  assert.equal(failed.detail,original.reason)
  const attemptId='owner-1689-1',file=chainRoot+'/replacements/'+attemptId+'.json'
  const archived=chainRoot+'/failures/owner-1689-0/segments/33'
  const dir=fs.existsSync(safe(archived+'/ticket.json'))?archived:chainRoot+'/segments/33'
  assert.deepEqual(fs.readdirSync(safe(dir)).sort(),proof.files.map(f=>path.posix.basename(f.path)).sort())
  for(const f of proof.files)verified({...f,path:dir+'/'+path.posix.basename(f.path)})
  const own=json(dir+'/ownership.json'),ticket=json(dir+'/ticket.json')
  assert.deepEqual(ticket.previous,prior)
  assert.deepEqual(ticket.recovery.permit,ref(chainPackage))
  assert.equal(ticket.recovery.balance.attemptId,'owner-1689-0')
  assert.deepEqual({...ref(dir+'/ticket.json'),path:failed.ticket.path},failed.ticket)
  assert.deepEqual({...ref(dir+'/ownership.json'),path:failed.ownership.path},failed.ownership)
  const receipt=own.receipt,job=receipt.proof
  assert(!own.ok&&receipt.ownerClosed&&receipt.cleanupConfirmed&&receipt.guardReleaseConfirmed&&receipt.liveOwnerCleanupConfirmed)
  const cleanup=json(verified(proof.guard,'.runtime/ai-painter/owned-worker-guards/'+receipt.guard.identity+'-native/cleanup-observation.json').path)
  assert.equal(cleanup.bindingBase64,job.bindingBase64)
  assert.equal(cleanup.activeProcessesAfterCleanup,0)
  assert.equal(job.activeProcessesAfterCleanup,0)
  assert.equal(JSON.parse(Buffer.from(job.bindingBase64,'base64')).guard.runnerPid,ticket.ownerRunnerPid)
  const charges=updateCharges(fs.readFileSync(safe(dir+'/updates.jsonl'),'utf8'),33,'owner-1689-0')
  assert.deepEqual(charges,{counts:{D:5,G:4},frozen:{D:0,G:0}})
  assert.deepEqual(charges.counts,failed.counts);assert.deepEqual(charges.frozen,failed.frozen)
  const contract=ref(chainContract.replace('.json','-clock1.json')),change=json(contract.path)
  assert.deepEqual(change.proof,snapshot)
  assert.deepEqual(change.permit,ref(chainPackage))
  assert.deepEqual(change.checkpoint,prior.checkpoint)
  assert.equal(change.attemptId,attemptId)
  const adapted=programs.map(before=>{
    const old=proof.origins.slice(0,4).find(x=>x.original.path===before.path)
    if(!old)return verified(before)
    assert.deepEqual(old.original,before)
    assert.equal(verified(old.snapshot).sha256,before.sha256)
    return ref(before.path)
  })
  assert.deepEqual(change.programs,adapted)
  const opening=json(verified(proof.run,chainRoot+'/opening.json').path)
  assert.deepEqual(opening.continuation,change.permit)
  assert.equal(change.deadline,opening.runDeadlineUtc)
  const next={attemptId,permit:change.permit,resourceLedger:opening.resourceLedger,segment:33,previous:prior,reason:'engineering',
    failure:loss,archived,observationOnly:null,rootCause:step,failedTerminal:proof.terminal,programs:adapted,programsSha256:digest(adapted),contract}
  if(!fs.existsSync(safe(file))){
    assert(issue&&Date.now()<Date.parse(opening.runDeadlineUtc)&&!fs.existsSync(safe(chainRoot+'/stop.json')))
    readAnchor()
    fs.mkdirSync(safe(chainRoot+'/replacements'),{recursive:true})
  }
  publishReplacement(file,next)
  return {programs:adapted,replacement:ref(file)}
}
export function publishReplacement(file,details){
  assert.match(details.attemptId,/^owner-1689-(1|2|3|review)$/)
  assert.equal(file,chainRoot+'/replacements/'+details.attemptId+'.json')
  assert.equal(details.permit.path,chainPackage)
  assert.equal(details.resourceLedger.path,chainEvidence+'/resource-ledger-v1.json')
  signedPublication(file,{domain:domain+'-1689/replacement',...details})
}
export function chainBudget(lineage,authority){
  assert.deepEqual(authority.normal,{D:792,G:792,jobs:33})
  assert.deepEqual(authority.engineering,{D:72,G:72,jobs:3})
  assert.deepEqual([authority.initialSeconds,...authority.extensions,authority.maxSeconds,authority.maxGpuJobs,...authority.storageGiB],[43200,10800,10800,64800,38,4,8])
  const samples=lineage.map(x=>x.elapsedMs)
  assert.equal(samples.length,15)
  assert(samples.every(x=>Number.isSafeInteger(x)&&x>0&&x<=840000))
  return {version:'owner-1689/v1',units:'bytes and milliseconds',original:{D:360,G:360,confirmedJobs:15,jobMs:samples.reduce((x,y)=>x+y,0),failedEntryMs:59686},
    admission:{trainingUpdates:0,qualification:'reuse_verified_v3_separate',preparationCoreSeconds:28800},
    execution:{segments:33,remainingD:792,remainingG:792,lossD:72,lossG:72,maxActualD:864,maxActualG:864,
      segmentMs:840000,baseMs:43200000,usableMs:64800000,extensionsMs:[10800000,10800000],
      fullEstimateMs:Math.max(...samples)*33+360000,trainingJobs:33,replacementJobs:3,workerJobs:38,
      finalReadbackJobs:2,finalReadbackMs:120000,reviewMs:120000,reviewAttemptsPerEpoch:2,
      coreLimit:2,maxCoreSeconds:129600,jobMemory:8*2**30,formalPackages:1,replacementPackages:3,reviewRecoveryPackages:1},
    storage:{oldBytes:lineage[14].retainedBytes,recoveryBytes:3072*MiB,diagnosticBytes:512*MiB,engineeringBytes:512*MiB,
      totalBytes:4096*MiB,maxBytes:8192*MiB,checkpointBytes:32*MiB,gradientReserve:64*MiB,controlReserve:MiB,minimumFree:2048*MiB},
    observer:{jobs:38,normal:34,replacements:4,cpuSeconds:2280,jobSeconds:90,jobCpuSeconds:60,maxJobMiB:1600}}
}
