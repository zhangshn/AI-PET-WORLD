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

export function verifySignature(envelope,key){
  assert.equal(envelope.body.domain,'WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30')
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

export function bindRecovery({ref,verified,json,usage,policy,p,originalQualification,independent,issue=false}){
  assert.equal(p.sha256,'a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d')
  assert.equal(policy.runId,id)
  const request=delegation(ref)
  const rules=json(recoveryContract)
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
  const changes=new Map(rules.publicationRepairs.map(q=>[q.before.path,q]))
  const programs=policy.programs.map(x=>{
    const y=changes.get(x.path)
    if(y){assert.deepEqual(y.before,x);changes.delete(x.path)}
    return verified(y?y.after:x,x.path)
  })
  assert.equal(changes.size,0)
  for(const file of rules.additionalPrograms)programs.push(verified(file))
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
