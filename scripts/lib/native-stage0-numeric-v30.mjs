// Controlled V30 repair transactions. Never use replay outputs as a formal parent.
import assert from 'node:assert/strict'
import {createHash,verify,sign} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
import {ensureStage4V2MachineTicketIssuer} from './ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs'
import {ROOT,safe} from './world-initialized-evolution.mjs'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {loadPlan} from './native-stage0-formal-continuity.mjs'

export const numericRoute='--v30-1699', revision='v30-numeric-r4'
const id='stage0-native-256-support-structure-v30'
const home='.runtime/ai-painter', task=home+'/controller-repair-reviews/world-baseline-001-module2-20261206'
export const numericEvidence=task+'/v30-1699-r3', numericRoot=home+'/native-stage0-formal-training/'+id+'/continuations/owner-1699-r4'
const rules='data/ai-painter/system-governance/ai-painter-native-stage0-formal-recovery-v30-1699-r4-direct.json'
const machine=home+'/machine-keys/native-stage0-formal-recovery-v30'
const worker='ml/ai-painter/scripts/native_stage0_formal_worker.py'
const moduleRoot='ml/ai-painter/src/ai_painter/complete_world/'
const impl=moduleRoot+'native_stage0_numeric_v30.py'
const bytes=x=>Buffer.from(JSON.stringify(x))
const sha=x=>createHash('sha256').update(x).digest('hex')
const iso=()=>new Date().toISOString()
const MiB=2**20,GiB=2**30
const here=numericEvidence,stopFiles=[here+'/stop.json',numericRoot+'/stop.json',home+'/native-stage0-formal-training/'+id+'/stop.json']
const exists=f=>fs.existsSync(safe(f))
function publicKey(){
  const key=fs.readFileSync(safe(machine+'/public-key.pem'))
  assert.equal(sha(key),'6fc3214925aa8eb3c26d4d889986af99285103d3837a73a05c086daf15d6cdc9')
  return key
}
export function authenticate(envelope){
  assert(verify(null,bytes(envelope.body),publicKey(),Buffer.from(envelope.signature,'base64')),'signature mismatch')
  return envelope.body
}
export function issueNumeric(h,file,body){
  assert(file.startsWith(here+'/')||file.startsWith(numericRoot+'/'))
  if(!exists(file)){
    const {privateKey,issuer}=ensureStage4V2MachineTicketIssuer({projectRoot:ROOT,machineKeyRoot:machine})
    assert.equal(issuer.protectedPrivateKey.protectionScheme,'windows_dpapi_local_machine_v1')
    assert.equal(issuer.protectedPrivateKey.plaintextPersistenceAllowed,false)
    h.save(file,{body,signature:sign(null,bytes(body),privateKey).toString('base64')})
  }
  assert.deepEqual(authenticate(h.json(file)),body)
  return h.ref(file)
}
export function authority(h){
  const {verified,ref,json}=h, get=o=>json(verified(o).path)
  const contract=ref(rules)
  assert.equal(contract.sha256,'86abaf39bb7f9f045cb356a0b2eb905c0630a613ffca1ac6e70ecff058f350ff')
  const c=json(rules),owner=get(c.authority),read=get(c.readback),budget=get(c.ledger)
  assert.equal(owner.runId,id)
  assert.deepEqual(owner.approval,c.limits)
  assert.deepEqual(read.owner,c.authority)
  assert.deepEqual(read.approval,c.limits)
  const db=new DatabaseSync(safe('.runtime/local-backup/module.sqlite'),{readOnly:true})
  try{
    const row=db.prepare('select event_id,sha,payload_json from work_events where task_id=? and rowid=?').get(c.taskId,read.rowid)
    assert.equal(row.event_id,read.event)
    assert.equal(row.sha,read.sha)
    assert.equal(JSON.parse(row.payload_json).evidenceReferences[0].sha256,c.authority.sha256)
  }finally{db.close()}
  const initial=authenticate(get(c.prior)),old=get(c.oldTerminal)
  assert.equal(initial.numericRevision,'v30-numeric-r2')
  assert.deepEqual(initial.policy,c.policy)
  assert.equal(initial.runId,id)
  assert.equal(old.status,'failed_closed')
  assert.deepEqual(old.lastSealed,c.seal)
  const seal=get(c.seal)
  assert.equal(seal.endPair,1080)
  assert.deepEqual(seal.checkpoint,c.checkpoint)
  assert.deepEqual(old.mostRecentSealedCheckpoint,c.checkpoint)
  assert.deepEqual(get(seal.result).stateDigest,seal.stateDigest)
  for(const pin of [c.checkpoint,c.failure,c.gradient,c.previousPolicy,...c.qualification,...initial.qualification])verified(pin)
  const history=get(c.history), oldBudget=get(budget.priorSpend.ledger),priorContract=get(c.priorContract)
  assert.deepEqual(initial.budget,oldBudget)
  assert.deepEqual(initial.contract,c.priorContract)
  assert.deepEqual(history.oldTerminal,c.oldTerminal)
  assert.deepEqual(history.loss,budget.priorSpend.loss)
  const loss=get(history.loss),fault=get(history.failure),cleanup=get(history.cleanup).receipt
  assert.equal(loss.segment,46)
  assert.equal(loss.reason,'protected')
  assert.deepEqual(loss.counts,{D:13,G:12})
  assert.deepEqual(loss.frozen,{D:0,G:0})
  assert.equal(fault.firstError,loss.detail)
  assert.deepEqual(fault.prePairState,c.failure)
  assert.deepEqual(fault.failedParameterGradients,c.gradient)
  assert.deepEqual(fault.completedInMemory,{D:1093,G:1092})
  assert(!fault.officialSegmentCommitted&&cleanup.cleanupConfirmed&&cleanup.guardReleaseConfirmed&&cleanup.proof.activeProcessesAfterCleanup===0)
  assert.equal(budget.priorSpend.wallMs,Date.parse(old.atUtc)-Date.parse(json(initial.root+'/opening.json').startedAtUtc))
  assert.equal(budget.priorSpend.wallMs+budget.execution.usableMs,oldBudget.execution.usableMs)
  assert.equal(budget.execution.remainingD,72)
  assert.equal(budget.execution.remainingG,72)
  assert.deepEqual(budget.window,oldBudget.window)
  assert.deepEqual(priorContract.authority,c.authority)
  assert.deepEqual(priorContract.readback,c.readback)
  const repairs=new Map(initial.publicationRepairs.map(x=>[x.before.path,x.after]))
  const programs=get(c.policy).programs.map(x=>repairs.get(x.path)??x).concat(initial.additionalPrograms)
  assert.equal(sha(bytes(programs)),initial.programsSha256)
  const preserved=new Map(history.files.map(x=>[x.pin.path,x]))
  for(const file of history.files)assert.equal(verified(file.archive).sha256,file.pin.sha256)
  for(const pin of programs)assert.equal(pin.sha256,preserved.get(pin.path).pin.sha256)
  const prior={programs}
  let parent=initial.oldSeal
  const lineage=[...initial.lineage]
  for(const row of history.segs){
    assert.equal(row.n,lineage.length+1)
    const s=get(row.committed), result=get(s.result), receipt=get(s.ownership).receipt
    assert.deepEqual(get(row.restored).receipt,parent)
    assert.deepEqual(get(row.restored).stateDigest,get(parent).stateDigest)
    assert.deepEqual(get(row.cost).commit,row.committed)
    assert(receipt.guardReleaseConfirmed&&receipt.cleanupConfirmed&&receipt.proof.activeProcessesAfterCleanup===0)
    assert.equal(result.counts.generator,row.n*24)
    assert.equal(result.counts.discriminator,row.n*24)
    assert.deepEqual(result.checkpoint,s.checkpoint)
    parent=row.committed
    const host=json(initial.root+'/events/dispatch-'+row.n+'-owner-1699-0.json')
    lineage.push({segment:row.n,seal:parent,elapsedMs:receipt.elapsedMs,dropBytes:Math.max(0,host.initial.hostFreeBytes-result.entryAdmission.first.hostFreeBytes),peakBytes:row.peaks.jobBytes})
  }
  assert.deepEqual(parent,c.seal)
  const policy=get(c.policy),python=policy.service.interpreter
  assert.equal(sha(fs.readFileSync(python.path)),python.sha256)
  assert.equal(sha(fs.readFileSync(process.execPath)),get(c.qualification[0]).node.sha256)
  assert.deepEqual(budget.owner,c.authority)
  return {c,contract,budget,policy,python,initial,prior,lineage}
}

export function machinePrograms(h,state,extra=[]){
  const {prior}=state
  const allowed=new Set([worker,impl,...['native_training_bounded_weight_vjp_v1.py','native_stage0_formal_device.py','native_stage0_formal_contract.py','native_stage0_qualification.py'].map(x=>moduleRoot+x)])
  const python=prior.programs.filter(x=>x.path.endsWith('.py')).map(x=>allowed.has(x.path)?h.ref(x.path):h.verified(x))
  const files=[...new Set([impl,'scripts/lib/native-stage0-numeric-v30.mjs','scripts/lib/native-stage0-formal-service.mjs','scripts/lib/ai-painter-owned-worker-v1.mjs','scripts/run-native-stage0-formal-training.mjs','scripts/lib/native-stage0-formal-continuity.mjs',...extra])]
  return [...python,...files.map(h.ref)]
}
export async function safeToEnter(h,state,limit){
  const checks=[]
  while(Date.now()<limit){
    assert(!stopFiles.some(exists),'registered stop')
    assert(!exists(home+'/owned-worker-guards/active.json'),'another job owns the guard')
    assert.equal(h.json(home+'/current-execution-registry/current.json').activeExecution,null)
    const f=loadPlan(os.freemem(),state.lineage),st=fs.statfsSync(safe(here))
    let card=null,reason=null
    try{card=h.gpu(null,true)}catch(err){if(!err.message.includes('GPU guard'))throw err;reason=err.message}
    if(card&&!f.projectedShortfallBytes&&st.bavail*st.bsize>=10*GiB)checks.push({at:iso(),forecast:f,card})
    else checks.length=0
    if(checks.length>=3)return checks
    if(!checks.length)console.error(JSON.stringify({at:iso(),reason,shortfall:f.projectedShortfallBytes,disk:st.bavail*st.bsize,nextCheckMs:15000}))
    await sleep(15000)
  }
  throw Error('numerical allocation expired')
}

export async function numericJob(h,phase){
  const state=authority(h)
  const {budget,python,contract,c}=state
  const decision=h.json(h.verified(c.decision).path)
  assert.equal(decision.revision,revision)
  const previous=h.json(h.verified(decision.failed).path)
  assert.deepEqual(previous,h.json(c.oldTerminal.path))
  for (const pin of decision.terms) {
    const terminal=h.json(h.verified(pin).path)
    assert(terminal.cleaned && terminal.revision==='v30-numeric-r3')
    assert.deepEqual(terminal.counts,{D:1,G:0})
    assert.deepEqual(terminal.frozen,{D:0,G:0})
  }
  assert.equal(previous.status,'failed_closed')
  assert.deepEqual(c.phases,decision.phases)
  assert(Object.keys(c.phases).filter(x=>x.startsWith('replay-')).length<=budget.admission.attemptsPerRevision)
  const folder=here+'/'+phase
  assert(Object.hasOwn(c.phases,phase),'unknown numerical phase')
  if(exists(folder+'/terminal.json'))return h.json(folder+'/terminal.json')
  assert(!exists(folder),'unsettled numerical request')
  const earlier=Object.keys(c.phases).slice(0,Object.keys(c.phases).indexOf(phase))
  for(const key of earlier){
    const prev=h.json(here+'/'+key+'/terminal.json')
    assert(prev.ok&&prev.cleaned&&prev.phase===key)
    h.verified(prev.result)
  }
  const limit=Date.parse(budget.window.origin)+budget.window.numericalMs
  const entry=await safeToEnter(h,state,limit)
  const programs=machinePrograms(h,state)
  assert(h.usage(here)+128*MiB<=budget.storage.engineeringBytes)
  const deadline=Math.min(limit,Date.now()+c.phases[phase]*1000)
  assert(deadline-Date.now()>=c.phases[phase]*1000-10)
  fs.mkdirSync(safe(folder))
  h.save(folder+'/admission.json',{entry,contract,authority:c.authority,phase,preceding:earlier})
  const body={runId:id,revision,phase,domain:c.domain+'/isolated',contract,owner:c.authority,resourceLedger:c.ledger,policy:c.policy,
    checkpoint:c.checkpoint,previous:c.seal,failure:c.failure,programs,programsSha256:sha(bytes(programs)),
    ownerRunnerPid:process.pid,issuedAtUtc:iso(),deadlineUtc:new Date(deadline).toISOString()}
  const ticket=issueNumeric(h,folder+'/ticket.json',body)
  const card=h.phaseCardMonitor(folder+'/card.csv',id)
  const env={...process.env,PYTHONDONTWRITEBYTECODE:'1',CUDA_VISIBLE_DEVICES:h.gpuId,PYTORCH_ALLOC_CONF:'max_split_size_mb:128',MKL_NUM_THREADS:'2',OMP_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'2'}
  delete env.PYTORCH_CUDA_ALLOC_CONF
  delete env.AI_PAINTER_V30_QUALIFICATION_1699
  let last=0, job, error, receipt
  const check=()=>{
    card.check()
    if(stopFiles.some(exists)||Date.now()>=deadline)return 'registered stop or deadline'
    if(Date.now()-last>1500){
      last=Date.now()
      const s=fs.statfsSync(safe(here))
      if(os.freemem()<10*GiB||s.bavail*s.bsize<2*GiB+128*MiB||h.usage(here)+64*MiB>budget.storage.engineeringBytes)return 'resource guard'
    }
    return null
  }
  try{
    const args=['-I','-B',path.join(ROOT,worker),'--candidate',id,'--numeric-v30='+ticket.sha256,phase]
    job=await runOwnedWorker(python.path,args,{cwd:ROOT,env,timeout:deadline-Date.now(),maxBuffer:8*MiB,abortReason:check})
    receipt=job.ownedReceipt
    card.finish()
    for(const pin of programs)h.verified(pin)
  }catch(e){error=e;receipt??=e.ownedReceipt}
  const ownership=h.save(folder+'/ownership.json',{receipt,ok:!error,detail:error?.message??null,stderr:String(error?.stderr??job?.stderr??'').slice(-16000)})
  const cleaned=!!(receipt?.cleanupConfirmed&&receipt.ownerClosed&&receipt.guardReleaseConfirmed&&receipt.proof.activeProcessesAfterCleanup===0&&!exists(home+'/owned-worker-guards/active.json'))
  const counts={D:0,G:0},frozen={D:0,G:0}
  for(const file of fs.readdirSync(safe(folder)).filter(x=>/^update-\d+-(intent|confirmed)\.json$/.test(x))){
    const item=h.json(folder+'/'+file)
    assert(['D','G'].includes(item.name))
    if(item.event==='confirmed')counts[item.name]++
    else if(!exists(folder+'/'+file.replace('intent','confirmed')))frozen[item.name]++
  }
  let result=null
  if(!error&&cleaned){
    const f=folder+'/result.json',out=h.json(f)
    assert.equal(out.pid,receipt.proof.rootPid)
    assert.deepEqual(out.ticket,ticket)
    assert.equal(out.phase,phase)
    assert.equal(out.revision,revision)
    if(phase.startsWith('replay-')){
      assert.deepEqual(out.added,counts)
      assert.equal(out.formalUpdates,0)
      assert.deepEqual(counts,phase==='replay-r4-direct'?{D:14,G:14}:{D:1,G:0})
      if(phase!=='replay-r4-direct')assert(out.reproduced&&out.failure.identical)
      else assert(out.preFailure.trainingRows.length===1&&out.trainingRows.length===13)
      if(phase!=='replay-old')assert(h.json(folder+'/vjp-01.json').spatialSums.length>0)
    }else assert.equal(out.optimizerUpdates,0)
    result=h.ref(f)
  }
  const end={runId:id,revision,phase,ok:!!result,cleaned,counts,frozen,elapsedMs:receipt?.elapsedMs??null,ticket,ownership,result,atUtc:iso()}
  h.save(folder+'/terminal.json',end)
  if(!result)throw Error(JSON.stringify(end)+' '+(error?.message||'incomplete cleanup'))
  return end
}

const dispatch=here+'/formal-dispatch.json',move=here+'/migration.json'
const domain='WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30-1699'
export function migrated(h){
  const b=authenticate(h.json(dispatch))
  assert.equal(b.numericRevision,revision)
  h.verified(b.migration,move)
  const m=authenticate(h.json(move))
  assert.equal(m.domain,domain+'/migration')
  assert.equal(m.revision,revision)
  assert.deepEqual(m.previous,b.oldSeal)
  return h.verified(m.checkpoint,here+'/migrate/recovery.pt')
}
function sealedResult(h,c,phase){
  const f=here+'/'+phase, end=h.json(f+'/terminal.json')
  assert(end.ok&&end.cleaned&&end.phase===phase&&end.revision===revision)
  const r=h.json(h.verified(end.result,f+'/result.json').path)
  const receipt=h.json(h.verified(end.ownership,f+'/ownership.json').path).receipt
  const t=authenticate(h.json(h.verified(end.ticket,f+'/ticket.json').path))
  assert.equal(t.domain,domain+'/isolated')
  assert.equal(t.revision,revision)
  assert.equal(t.phase,phase)
  assert.deepEqual(t.checkpoint,c.checkpoint)
  assert.deepEqual(t.resourceLedger,c.ledger)
  assert.equal(t.programsSha256,sha(bytes(t.programs)))
  for(const pin of t.programs)if(pin.path.endsWith('.py'))h.verified(pin)
  assert(receipt.cleanupConfirmed&&receipt.guardReleaseConfirmed&&receipt.ownerClosed)
  assert.equal(receipt.proof.activeProcessesAfterCleanup,0)
  assert.equal(receipt.proof.exitCode,0)
  assert.equal(receipt.proof.rootPid,r.pid)
  assert.deepEqual(r.ticket,end.ticket)
  assert.deepEqual(end.frozen,{D:0,G:0})
  assert.deepEqual(end.counts,r.added)
  return r
}

// The current revision signs the exact code that passed qualification.
function authorizedHost(h,dependency){
  h.verified(dependency)
  return dependency
}
export function bindFormal(h,independent,issue){
  const {ref,json,verified}=h
  const {c,contract,budget,policy,python,initial,prior,lineage}=authority(h)
  assert.equal(c.domain,domain)
  assert.equal(c.revision,revision)
  assert.equal(c.id,'owner-1699-r4')
  assert.equal(c.executionRoot,numericRoot)
  assert.equal(lineage.length,45)
  assert.equal(independent.state,'completed')
  assert.equal(independent.consumed,true)
  assert.equal(independent.trainingGranted,false)
  assert.deepEqual(independent.added,{D:1,G:1})
  const qualification=c.qualification.map(({path})=>ref(path.replace('qualification-v3','qualification-v5').replace('qualification-independent/','qualification-independent-1699-r4/')))
  const pack=json(qualification[0].path)
  assert.equal(pack.numericRevision,revision)
  assert.deepEqual(pack.base,c.policy)
  for(const pin of pack.dependencies)authorizedHost(h,pin)
  for(const pin of qualification.slice(1)){
    const v=json(pin.path)
    assert.deepEqual(v.package,qualification[0])
    assert.deepEqual(v.policy,c.policy)
    assert.equal(v.status,'completed')
  }
  for(const f of [policy.trainMembership,policy.validationMembership,policy.sourceRelease,policy.sourceOperands])verified(f)
  const data=json(policy.sourceOperands.path)
  assert.equal(new Set(data.historicalTrainOrder).size,48)
  for(const x of data.inputs){verified(x.image);verified(x.pack)}
  const repaired=sealedResult(h,c,'replay-r4-direct')
  assert.deepEqual(repaired.added,{D:14,G:14})
  assert.deepEqual(repaired.counts,{discriminator:1093,generator:1093})
  assert.deepEqual(repaired.preFailure.counts,repaired.counts)
  const m=sealedResult(h,c,'migrate'),r=sealedResult(h,c,'reload')
  const seal=json(c.seal.path),result=json(verified(seal.result).path)
  for(const row of [m,r]){
    assert.deepEqual(row.beforeStates,seal.stateDigest)
    assert.deepEqual(row.stateDigest,seal.stateDigest)
    assert.deepEqual(row.counts,result.counts)
    assert.equal(row.historySha256,result.historySha256)
    assert.deepEqual(row.original,c.checkpoint)
    assert.deepEqual(row.checkpoint,m.checkpoint)
    assert.equal(row.optimizerUpdates,0)
  }
  assert.notEqual(m.pid,r.pid)
  assert.notEqual(m.checkpoint.sha256,c.checkpoint.sha256)
  verified(m.checkpoint,here+'/migrate/recovery.pt')
  assert.deepEqual(r.migration,ref(here+'/migrate/result.json'))
  if(!issue)assert(exists(move)&&exists(dispatch),'unsigned V30 migration or execution')
  const migration=issueNumeric(h,move,{domain:domain+'/migration',revision,previous:c.seal,original:c.checkpoint,
    checkpoint:m.checkpoint,result:r.migration,reload:ref(here+'/reload/result.json'),stateDigest:seal.stateDigest,
    contract,proof:ref(here+'/replay-r4-direct/result.json')})
  const publicationRepairs=pack.changes.map(({before,after})=>({before,after:authorizedHost(h,after)}))
  const changes=new Map(publicationRepairs.map(x=>[x.before.path,x]))
  const programs=policy.programs.map(pin=>{
    const changed=changes.get(pin.path)
    if(!changed)return verified(pin)
    assert.deepEqual(changed.before,pin)
    changes.delete(pin.path)
    return changed.after
  })
  assert.equal(changes.size,0)
  const extraFiles=initial.additionalPrograms.map(x=>x.path)
  const additionalPrograms=extraFiles.map(ref)
  programs.push(...additionalPrograms)
  assert.equal(new Set(programs.map(x=>x.path)).size,programs.length)
  for(const pin of prior.programs)assert(programs.some(x=>x.path===pin.path))
  const permit=issueNumeric(h,dispatch,{domain,request:{owner:c.authority,readback:c.readback},executionId:c.id,runId:id,
    root:numericRoot,policy:c.policy,contract,parentPermit:c.prior,oldTerminal:c.oldTerminal,oldSeal:c.seal,checkpoint:c.checkpoint,
    migration,numericRevision:revision,lineage,qualification,programsSha256:sha(bytes(programs)),publicationRepairs,additionalPrograms,
    originalQualification:initial.originalQualification,interpreter:python,startPair:1080,endPair:1152,sealedSegments:45,
    automaticRetries:'one_per_confirmed_failure',budget})
  return {programs,key:ref(machine+'/public-key.pem'),permit,budget,budgetRef:c.ledger,history:lineage}
}
export function continuity(h){
  return {chainRoot:numericRoot,chainEvidence:here,chainFolder:'owner-1699-r4',migrated:()=>migrated(h),
    publishReplacement(file,details){
      assert.match(details.attemptId,/^owner-1699-r4-([1-9]\d*|review)$/)
      assert.equal(file,numericRoot+'/replacements/'+details.attemptId+'.json')
      h.verified(details.permit,dispatch)
      h.verified(details.resourceLedger,here+'/resource-ledger-v1.json')
      const loss=h.json(h.verified(details.failure).path)
      for(const side of ['D','G'])assert(loss.counts[side]+loss.frozen[side]<=24)
      issueNumeric(h,file,{domain:domain+'/replacement',...details})
    },
    window(a,started,now,remaining,rows,reviewMs){
      const budget=a.bound.budget
      assert.equal(budget.execution.usableMs+budget.priorSpend.wallMs,28800000)
      const hard=Math.min(started+budget.execution.usableMs,Date.parse(budget.window.hardEnd))
      assert(started<=now&&now<hard&&remaining>=0&&remaining<=3)
      return {extensions:0,estimate:remaining*Math.max(...rows.map(x=>x.elapsedMs))+reviewMs,hard,end:hard}
    }}
}
