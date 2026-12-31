import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash,verify} from 'node:crypto'
import {readSignedResumption,readNumericMigration,segmentParent} from '../../src/server/local-backup/native-stage0-v30-recovery-status.mjs'

const previousFile='data/ai-painter/system-governance/ai-painter-native-stage0-map164-diagnostic-v2.json'
const v3File=previousFile.replace('-v2.json','-v3.json')
export const policyFile=previousFile.replace('-v2.json','-v4.json')
const latest=p=>p.numericRevision==='v30-numeric-r4'
const review='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v30-1699'
const revision='v30-numeric-r2'
export const keyRoot = '.runtime/ai-painter/machine-keys/native-stage0-formal-recovery-v30'
const domain='WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30'
const encoded=value=>Buffer.from(JSON.stringify(value))
export const sha = b => createHash('sha256').update(b).digest('hex')
export const read = (f,max=2**20) => {
  const st=fs.lstatSync(f)
  assert(st.isFile() && st.size<=max && st.size>0)
  const b=fs.readFileSync(f)
  assert.equal(b.length,st.size)
  return b
}
export const json = f => JSON.parse(read(f))
export const pin = f => {
  const b=read(f,8*2**20)
  return {path:f,bytes:b.length,sha256:sha(b)}
}
export function checked(ref,expected,limit=2**20) {
  assert.equal(ref.path,expected)
  const buf=read(expected,limit)
  assert.equal(sha(buf),ref.sha256)
  if(ref.bytes!=null) assert.equal(ref.bytes,buf.length)
  return buf
}
export function continuationPolicy(){
  const spec=read(previousFile)
  assert.equal(sha(spec),'1cf340b3e9bf754cd7daa8f66d4ebdd38883a217c71e89b2dce349572e154268')
  return JSON.parse(spec)
}
export function previousPolicy(){
  const {previous}=continuationPolicy()
  return JSON.parse(checked(previous,previous.path))
}
// The controller publishes this object to policyFile. No new observation or
// runtime registration is performed while constructing the allocation.
export function observerPolicyV3(){return allocate(continuationPolicy(),false)}
export function observerPolicyV4(){return allocate(numericPolicy(),true)}
function allocate(old,later){
  const evidence=later?review+'-r3':review
  const start=later?1080:840
  const prior=later?'owner-1699':'owner-1689',next=later?'owner-1699-r4':'owner-1699'
  const owner=pin(review+'/alignment.json'),authority=review+'/owner.json'
  const request=pin(authority),approval=json(authority).approval
  assert.deepEqual(json(owner.path).owner,request)
  assert.equal(request.sha256,'9c6f9c45355311e3f842ed29f2018c4110e1eaf363cc2f1f014e0b8b6c1f9355')
  const dir=storePath(old)+'/attempts'
  let previous=null
  const rows=fs.readdirSync(dir).sort().map((name,index)=>{
    const base=dir+'/'+name,ad=json(base+'/request.json'),end=json(base+'/end.json')
    const intent=json(base+'/intent.json')
    assert.equal(name,pad(old.firstPair/old.pairs+index)+'-'+ad.id+'-'+pad(index+1))
    assert.equal(ad.pair,old.firstPair+index*old.pairs)
    assert.deepEqual(ad.previous,previous)
    assert.deepEqual(end.request,pin(base+'/request.json'))
    assert.deepEqual(intent.request,end.request)
    assert.equal(intent.pid,end.observation.pid)
    assert.equal(end.ok,true)
    previous=pin(base+'/end.json')
    return {ad,end,intent,record:{pair:ad.pair,request:end.request.sha256,end:previous.sha256}}
  })
  const {jobs,normal,replacements,chargedCpuSeconds}=observerBudget(old,rows)
  assert.deepEqual([jobs,normal,replacements,rows.at(-1).ad.pair],later?[10,10,0,start]:[21,21,0,approval.normal.start])
  const maximumJobs=old.maximumJobs-jobs
  const totalWorkerCpuSeconds=maximumJobs*old.cpuSeconds
  assert(chargedCpuSeconds+totalWorkerCpuSeconds<=old.totalWorkerCpuSeconds)
  assert.equal(old.normalJobs-normal,(approval.normal.end-start)/old.pairs)
  const ledger=evidence+'/resource-ledger-v1.json'
  return {...old,schema:later?'native-stage0-map164-diagnostic/v4':'native-stage0-map164-diagnostic/v3',numericRevision:later?'v30-numeric-r4':revision,owner,authority,ownerSha256:request.sha256,
    dispatch:{path:evidence+'/formal-dispatch.json'},ledger,
    runRoot:old.runRoot.replace(prior,next),output:old.output.replace(prior,next),
    firstPair:start+old.pairs,maximumJobs,normalJobs:old.normalJobs-normal,replacementJobs:old.replacementJobs-replacements,
    totalWorkerCpuSeconds,hostLimitMs:(later?json(ledger).execution.usableMs:approval.normal.seconds*1000)+old.terminalDrainMs,
    totalDeadlineUtc:new Date(Date.parse(json(authority).at)+approval.totalSeconds*1000).toISOString(),
    previous:pin(later?v3File:previousFile),history:rows.map(row=>row.record),carry:{jobs,normal,replacements,chargedCpuSeconds}}
}
export function numericPolicy(){
  const data=json(v3File)
  assert.equal(sha(encoded(data)),'73897152af5ef02e291c74dc7923b98ef04cae467ab6d04c5a928c43c55af85d')
  return data
}
export function policy(){
  if(!fs.existsSync(policyFile))return fs.existsSync(v3File)?numericPolicy():continuationPolicy()
  const data=json(policyFile)
  assert.equal(sha(encoded(data)),'6ce621c697fab8a207bad1c54291a45bad1b8a2c13739cfd6d85eb664d48e3b3')
  return data
}
function predecessor(p){
  return latest(p)?numericPolicy():p.numericRevision?continuationPolicy():previousPolicy()
}
export function framePolicy(p,pair){
  assert(Number.isSafeInteger(pair)&&pair>=p.pairs&&pair<=p.frames*p.pairs&&pair%p.pairs===0)
  if(!p.previous||pair>=p.firstPair)return p
  return pair<360?previousPolicy():pair<864?continuationPolicy():numericPolicy()
}
function key(){
  const bytes=read(keyRoot+'/public-key.pem',4096)
  assert.equal(sha(bytes),'6fc3214925aa8eb3c26d4d889986af99285103d3837a73a05c086daf15d6cdc9')
  return bytes
}
export const observerPayload=(id,p)=>encoded({domain:'WORLD-BASELINE-001/PLAN-02-005/map164-'+(latest(p)?'v4':p.numericRevision?'v3':'v2'),id})
export function verifyObserverBinding(p,id,profile){
  assert.equal(sha(encoded(profile)),id)
  if(!p.previous)return
  const record=json(p.output+'/binding-'+id+'.sig.json')
  assert(verify(null,observerPayload(id,p),key(),Buffer.from(record.signature,'base64')))
  assert.deepEqual(profile.permit,pin(p.dispatch.path))
  assert.deepEqual(profile.authority,pin(p.authority))
  assert.deepEqual(profile.policy,pin(latest(p)?policyFile:p.numericRevision?v3File:previousFile))
  if(p.numericRevision){
    assert.equal(profile.numericRevision,p.numericRevision)
    assert.deepEqual(profile.migration,json(p.dispatch.path).body.migration)
  }
}
function signed(p,permit){
  const {body,signature}=JSON.parse(checked(permit,p.dispatch.path))
  assert(verify(null,encoded(body),key(),Buffer.from(signature,'base64')))
  assert.deepEqual([body.runId,body.root,body.policy,body.domain,body.executionId,body.startPair,body.endPair],
    [p.runId,p.runRoot,p.policy,domain+(p.numericRevision?'-1699':p.previous?'-1689':''),p.runRoot.split('/').at(-1),latest(p)?1080:p.numericRevision?840:p.firstPair??24,1152])
  if(p.numericRevision)assert.equal(body.numericRevision,p.numericRevision)
  return body
}
export function source(p,all=false){
  const previous=predecessor(p)
  const previousPermit=previous.previous?pin(previous.dispatch.path):previous.dispatch
  const old=signed(previous,previousPermit)
  const resume=readSignedResumption(process.cwd(),{runId:p.runId,policy:p.policy.path,policyHash:p.policy.sha256},latest(p)?1080:p.numericRevision?840:360)
  let historical=resume
  while(historical&&historical.runRoot!==previous.runRoot)historical=historical.previous
  assert.deepEqual(historical?.permit,previousPermit)
  const accepted=resume?.runRoot===p.runRoot
  if(!accepted&&!all)return {body:old,opening:historical.opening}
  // Historical launches are immutable. Never execute the installed reader
  // against an expired grant when a successor has not yet been accepted.
  if(all)assert(latest(p))
  const permit=pin(p.dispatch.path),body=signed(p,permit)
  if(accepted)assert.deepEqual(resume.permit,permit)
  assert.deepEqual(body.parentPermit,p.numericRevision===revision?historical.replacement:previousPermit)
  if(p.numericRevision){
    assert.equal(body.budget.window.hardEnd,p.totalDeadlineUtc)
    if(!accepted)readNumericMigration(body,checked,key())
  }
  assert.deepEqual(body.request.owner,pin(p.authority))
  assert.deepEqual(body.budget,json(p.ledger))
  assert.equal(body.budget.storage.diagnosticBytes,p.outputCapBytes)
  assert.deepEqual(body.budget.observer,{jobs:p.maximumJobs,normal:p.normalJobs,replacements:p.replacementJobs,
    cpuSeconds:p.totalWorkerCpuSeconds,jobSeconds:p.wallMs/1000,jobCpuSeconds:p.cpuSeconds,maxJobMiB:p.jobBytes/2**20})
  const alignment=JSON.parse(checked(p.owner,p.owner.path))
  assert.equal(alignment.owner.sha256,p.ownerSha256)
  if(all){
    const train=JSON.parse(checked(p.policy,p.policy.path))
    const repl=new Map(body.publicationRepairs.map(x=>[x.before.path,x.after]))
    const programs=train.programs.map(x=>repl.get(x.path)??x).concat(body.additionalPrograms)
    assert.equal(sha(encoded(programs)),body.programsSha256)
    for(const x of accepted&&resume.replacement?resume.programs:programs)checked(x,x.path,8*2**20)
    checked(body.interpreter,body.interpreter.path)
    assert.deepEqual(JSON.parse(checked(train.sourceOperands,train.sourceOperands.path)).inputs.find(x=>x.id===p.sample.id),p.sample)
    assert.deepEqual(previous.sample,p.sample)
    checked(p.sample.pack,p.sample.pack.path,8*2**20)
    checked(p.sample.image,p.sample.image.path,8*2**20)
  }
  return {body,permit,opening:accepted?resume.opening:null,activeReplacement:accepted?resume.replacement:null}
}
export const pad=n=>String(n).padStart(2,'0')
export function entry(p,n){
  assert(Number.isInteger(n)&&n>=1&&n<=p.frames)
  // Segment 15 was trained by 1683, then observed under the 1689 allocation.
  const root=n===1?p.runRoot.split('/continuations/')[0]:n<=15?previousPolicy().runRoot:
    n<=35&&p.numericRevision?continuationPolicy().runRoot:n<=45&&latest(p)?numericPolicy().runRoot:p.runRoot
  const dir=root+'/segments/'+pad(n)
  return {dir,event:root+'/events/committed-'+pad(n)+'.json',root}
}
export function chain(p,body){
  const frames=[]
  const first=previousPolicy(),second=continuationPolicy()
  const anchors=new Map([[1,signed(first,first.dispatch)]])
  if(body.startPair>=360)anchors.set(15,signed(second,pin(second.dispatch.path)))
  if(body.startPair===840)anchors.set(35,body)
  if(body.startPair===1080){
    const prev=numericPolicy()
    anchors.set(35,signed(prev,pin(prev.dispatch.path)))
    anchors.set(45,body)
  }
  const count=body.startPair===1080?p.frames:body.startPair===840?45:body.startPair===360?35:15
  for(let n=1;n<=count;n++){
    const {dir,event}=entry(p,n)
    if(!fs.existsSync(event))break
    const e=json(event)
    assert.deepEqual([e.eventId,e.runId,e.segment,e.endPair,e.phase],['committed-'+pad(n),p.runId,n,n*24,'train'])
    const s=JSON.parse(checked(e.receipt,dir+'/seal.json'))
    assert.deepEqual([s.schema,s.runId,s.mode,s.segment,s.endPair,s.previousSealSha256],
      ['native-stage0-durable-segment-v1',p.runId,'train',n,n*24,frames.at(-1)?.seal.sha256??null])
    assert(Number.isFinite(Date.parse(e.atUtc)))
    assert.equal(s.checkpoint.path,dir+'/recovery.pt')
    if(anchors.has(n)){
      const anchor=anchors.get(n)
      assert.deepEqual(anchor.oldSeal,e.receipt)
      assert.deepEqual(anchor.checkpoint,s.checkpoint)
    }
    frames.push({n,pair:n*24,epoch:Math.ceil(n/2),at:e.atUtc,seal:e.receipt,checkpoint:s.checkpoint,dir})
  }
  return frames
}
export function verifyCommit(p,f,frames){
  const {dir,n,pair}=f
  const s=JSON.parse(checked(f.seal,dir+'/seal.json'))
  const t=JSON.parse(checked(s.ticket,dir+'/ticket.json'))
  assert.deepEqual([t.runId,t.policySha256,t.segment,t.phase,t.startPair,t.endPair],[p.runId,p.policy.sha256,n,'train',pair-24,pair])
  if(n>1){
    const parent=segment=>{
      const prior=frames[segment-2]
      const version=segment===36?numericPolicy():segment===46?p:null
      const migration=version?readNumericMigration(signed(version,pin(version.dispatch.path)),checked,key()):null
      return segmentParent({receipt:prior.seal,checkpoint:prior.checkpoint},segment,migration)
    }
    assert.deepEqual(t.previous,parent(n))
    const owner=n<=15?previousPolicy():n<=35?continuationPolicy():n<=45?numericPolicy():p
    const permit=owner.previous?pin(owner.dispatch.path):owner.dispatch
    assert.deepEqual(t.recovery.permit,permit)
    if(n>=16){
      assert.deepEqual(t.recovery.resourceLedger,pin(owner.ledger))
      const id=t.recovery.balance.attemptId
      assert.match(id,n>=46?/^owner-1699-r4-(?:0|[1-9][0-9]*)$/:n<=35?/^owner-1689-[0-3]$/:/^owner-1699-(?:0|[1-9]\d?)$/)
      if(id.endsWith('-0'))assert(!t.recovery.replacement&&!t.recovery.observationOnly)
      else{
        const file=owner.runRoot+'/replacements/'+id+'.json'
        const {body,signature}=JSON.parse(checked(t.recovery.replacement,file))
        assert(verify(null,encoded(body),key(),Buffer.from(signature,'base64')))
        assert.deepEqual([body.domain,body.attemptId,body.permit,body.resourceLedger],
          [domain+(n<=35?'-1689':'-1699')+'/replacement',id,permit,t.recovery.resourceLedger])
        assert(Number.isInteger(body.segment)&&body.segment>=(n<=35?16:n<=45?36:46)&&body.segment<=n)
        assert.deepEqual(body.previous,parent(body.segment))
      }
    }
  }
  const res=JSON.parse(checked(s.result,dir+'/result.json')),q=res.checkpointVerification
  assert.deepEqual([res.runId,res.policySha256,res.segment,res.startPair,res.endPair,res.workerPid,res.counts],
    [p.runId,p.policy.sha256,n,pair-24,pair,s.workerPid,{discriminator:pair,generator:pair}])
  if(n>=36)assert.equal(res.numericRevision,n<=45?revision:p.numericRevision)
  assert.deepEqual(res.ticket,s.ticket)
  assert(q.independentCpuReconstruction&&q.deviceRngBytesVerified)
  assert.deepEqual(q.stateDigest,s.stateDigest)
  assert.deepEqual(res.stateDigest,s.stateDigest)
  assert.deepEqual(q.checkpoint,f.checkpoint)
  assert.deepEqual(res.checkpoint,f.checkpoint)
  const owner=JSON.parse(checked(s.ownership,dir+'/ownership.json'))
  const c=owner.receipt
  assert(owner.ok&&c.ownerClosed&&c.guardReleaseConfirmed&&c.cleanupConfirmed)
  assert.deepEqual([c.proof.rootPid,c.proof.exitCode,c.proof.activeProcessesAfterCleanup,c.guard.identity],[s.workerPid,0,0,s.guardIdentity])
  assert(c.liveOwnerCleanupConfirmed&&c.proof.killOnJobClose&&c.proof.assignedBeforeResume)
  const cleanup=JSON.parse(checked(s.nativeCleanup,'.runtime/ai-painter/owned-worker-guards/'+s.guardIdentity+'-native/cleanup-observation.json'))
  assert.deepEqual([cleanup.rootPid,cleanup.activeProcessesAfterCleanup,cleanup.bindingBase64],
    [s.workerPid,0,c.proof.bindingBase64])
  return q
}
export function snapshot(f){
  // One bounded in-memory read. Node's Windows filesystem opens share delete.
  // No hard link, on-disk copy, retry or training-side handle survives the read.
  return checked(f.checkpoint,f.dir+'/recovery.pt',36*2**20)
}
export function canLoad(p,free,drop){
  return Number.isFinite(free)&&Number.isFinite(drop)&&drop>=0 && free>=p.hostEntryGiB*2**30+p.jobBytes+p.controllerReserve+drop
}
export function nextFrame(frames,spent,firstPair=0){
  return frames.find(f=>f.pair>=firstPair&&!spent.has(f.pair)&&fs.existsSync(f.checkpoint.path))
}
export function verifyImage(b,hash){
  assert.equal(sha(b),hash)
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(b.readUInt32BE(16),256)
  assert.equal(b.readUInt32BE(20),192)
}
export function storePath(p){
  const expected=path.resolve(fs.realpathSync('.runtime'),'ai-painter/native-stage0-diagnostics',latest(p)?'owner-1699-r4-map164':p.numericRevision?'owner-1699-map164':p.previous?'owner-1689-map164':'owner-1683-map164')
  assert.equal(fs.realpathSync(p.output).toLowerCase(),expected.toLowerCase())
  return p.output
}

// Legacy work is never charged to the continuation. Validate the closed inventory
// before admitting any new job, including attempts with no publishable image.
export function historicalAudit(p,frames){
  const old=predecessor(p),dir=storePath(old)+'/attempts'
  const previous=old.previous?historicalAudit(old,frames):[]
  let prior=null
  const items=fs.readdirSync(dir).sort()
  assert.equal(items.length,p.history.length)
  const audited=items.map((name,index)=>{
    const d=dir+'/'+name
    const request=pin(d+'/request.json'),end=pin(d+'/end.json')
    const ad=json(request.path),result=json(end.path),pair=ad.pair
    assert.deepEqual({pair,request:request.sha256,end:end.sha256},p.history[index])
    assert.equal(name,pad(pair/p.pairs)+'-'+ad.id+(old.previous?'-'+pad(index+1):''))
    if(old.previous){
      assert.equal(ad.job,index+1)
      assert.deepEqual(ad.previous,prior)
      prior=end
      const intent=json(d+'/intent.json')
      assert.deepEqual(intent.request,request)
      assert.equal(intent.pid,result.observation.pid)
      assert.equal(result.status,'verified')
      assert.equal(result.observation.beganForward,true)
    }
    assert.deepEqual(request,result.request)
    const f=frames[pair/p.pairs-1]
    assert.deepEqual(ad.checkpoint,f.checkpoint)
    assert.deepEqual(ad.seal,f.seal)
    const profile=JSON.parse(checked(ad.ledger,old.output+'/binding-'+ad.id+'.json'))
    verifyObserverBinding(old,ad.id,profile)
    assert.deepEqual(profile.dispatch,old.dispatch)
    assert.equal(profile.contract,sha(encoded(old)))
    if(result.ok){
      const frame=JSON.parse(checked(result.commit,old.output+'/frames/'+pad(f.n)+'/frame.json'))
      assert.deepEqual(frame.admission,request)
      assert.deepEqual(frame.observation,result.observation)
      assert.deepEqual(frame.seal,f.seal)
      assert.deepEqual([frame.pair,frame.sampleId,frame.checkpointSha256],[pair,p.sample.id,f.checkpoint.sha256])
      assert.equal(frame.generatorForwards,1)
      assert.equal(frame.modelSha256,verifyCommit(old,f,frames).generatorStateSha256)
      for(const kind of ['target','prediction','heat']){
        const file=old.output+(kind==='target'?'':'/frames/'+pad(f.n))+'/'+kind+'.png'
        verifyImage(checked(frame.images[kind],file),frame.images[kind].sha256)
      }
    }
    return {pair,status:result.ok?'verified':result.observation?.beganForward?'failed_after_intent':
      result.provenBeforeForward?'before_forward':'unknown',request,end}
  })
  return previous.concat(audited)
}

export function observerDeadline(p,opening,terminal){
  const started=Date.parse(opening.startedAtUtc),hard=Date.parse(opening.runDeadlineUtc)
  assert(hard>started&&hard-started<=p.hostLimitMs-p.terminalDrainMs)
  const total=p.totalDeadlineUtc?Date.parse(p.totalDeadlineUtc):Infinity
  assert(total>started)
  if(!terminal)return Math.min(total,hard+p.terminalDrainMs)
  const ended=Date.parse(terminal.atUtc)
  assert(terminal.runId===p.runId&&ended>=started)
  return Math.min(total,Math.min(ended,hard)+p.terminalDrainMs)
}

export function observerGate(p,{opening,terminal,now,free,availableDisk,used,loadDrop,loadRequired,stopped}){
  const deadline=observerDeadline(p,opening,terminal)
  const headroom=Math.max(opening.forecast?.requiredBytes??0,loadRequired??0)-p.hostEntryGiB*2**30
  const drop=terminal?0:Math.max(p.minimumDropBytes,opening.forecast?.observedDropBytes,loadDrop??0,headroom)
  const reserve=p.workingSetCap+p.controllerReserve
  const required=p.hostEntryGiB*2**30+drop+reserve
  const diskRequired=p.diskFloor+Math.max(0,p.outputCapBytes-used)
  let reason=null
  if(stopped)reason='已收到停止指令'
  else if(now+p.wallMs>deadline)reason='观察剩余时间不足一个作业'
  else if(!Number.isFinite(drop))reason='正式装载内存预估缺失'
  else if(!canLoad({...p,jobBytes:p.workingSetCap},free,drop))
    reason='已为训练预留装载空间，主机尚缺 '+Math.ceil((required-free)/2**20)+' MiB'
  else if(availableDisk<diskRequired)reason='磁盘安全余量尚缺 '+Math.ceil((diskRequired-availableDisk)/2**20)+' MiB'
  else if(used+p.managementBytes+3*p.frameCapBytes>p.outputCapBytes)reason='观察存储子额度不足'
  return {ok:!reason,reason,free,drop,reservedResident:p.workingSetCap,forecast:free-reserve-drop,
    required,used,availableDisk,ended:!!terminal,deadlineUtc:new Date(deadline).toISOString(),
    expired:now+p.wallMs>deadline,stopped}
}

// Admissions are globally numbered under a single live observer. A missing
// completion is charged at the full CPU cap. A persisted forward permit always
// consumes the pair, even when no output or stderr survived a host crash.
export function observerBudget(p,rows){
  const spent=new Set(),attempted=new Map(),uncertain=[],failed=[]
  let replacements=0,chargedCpuSeconds=0
  assert(rows.length<=p.maximumJobs)
  for(const [index,{ad,intent,end}] of rows.entries()){
    const {pair}=ad
    assert(Number.isSafeInteger(pair)&&pair>=p.firstPair&&pair<=p.frames*p.pairs&&pair%p.pairs===0)
    assert.equal(ad.job,index+1)
    assert(!spent.has(pair),'duplicate or ambiguous diagnostic forward')
    if(attempted.has(pair))replacements++
    attempted.set(pair,ad)
    assert(replacements<=p.replacementJobs&&attempted.size<=p.normalJobs)
    const cpu=end?.observation?.job?.cpuSeconds??p.cpuSeconds
    assert(Number.isFinite(cpu)&&cpu>=0&&cpu<=p.cpuSeconds)
    chargedCpuSeconds+=cpu
    if(end?.ok){
      assert(intent&&end.observation.beganForward)
      spent.add(pair)
    }else{
      failed.push({pair,reason:end?.reason??'结算中断'})
      if(intent||!end?.provenBeforeForward||end.observation?.beganForward){
        spent.add(pair)
        uncertain.push(pair)
      }
    }
  }
  assert(chargedCpuSeconds<=p.totalWorkerCpuSeconds)
  const exhausted=[]
  if(replacements>=p.replacementJobs){
    for(const pair of attempted.keys())if(!spent.has(pair)){spent.add(pair);exhausted.push(pair)}
  }
  return {jobs:rows.length,normal:attempted.size,replacements,chargedCpuSeconds,spent,uncertain,failed,exhausted}
}

export function observerRestart(p,previousCause,end,attempt){
  if(end?.status==='ended')return {restart:false}
  const cause=end?.cause??'观察进程未登记退出原因'
  return {restart:previousCause!==cause&&attempt<p.automaticRestarts,cause}
}
