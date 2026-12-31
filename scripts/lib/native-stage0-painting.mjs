import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash,verify} from 'node:crypto'
import {readSignedResumption} from '../../src/server/local-backup/native-stage0-v30-recovery-status.mjs'

export const policyFile = 'data/ai-painter/system-governance/ai-painter-native-stage0-map164-diagnostic-v2.json'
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
export function policy(){
  const spec=read(policyFile)
  assert.equal(sha(spec),'1cf340b3e9bf754cd7daa8f66d4ebdd38883a217c71e89b2dce349572e154268')
  return JSON.parse(spec)
}
export function previousPolicy(){
  const {previous}=policy()
  return JSON.parse(checked(previous,previous.path))
}
function key(){
  const bytes=read(keyRoot+'/public-key.pem',4096)
  assert.equal(sha(bytes),'6fc3214925aa8eb3c26d4d889986af99285103d3837a73a05c086daf15d6cdc9')
  return bytes
}
export const observerPayload=id=>encoded({domain:'WORLD-BASELINE-001/PLAN-02-005/map164-v2',id})
export function verifyObserverBinding(p,id,profile){
  assert.equal(sha(encoded(profile)),id)
  if(!p.previous)return
  const record=json(p.output+'/binding-'+id+'.sig.json')
  assert(verify(null,observerPayload(id),key(),Buffer.from(record.signature,'base64')))
  assert.deepEqual(profile.permit,pin(p.dispatch.path))
  assert.deepEqual(profile.authority,pin(p.authority))
  assert.deepEqual(profile.policy,pin(policyFile))
}
function signed(p,permit){
  const {body,signature}=JSON.parse(checked(permit,p.dispatch.path))
  assert(verify(null,encoded(body),key(),Buffer.from(signature,'base64')))
  assert.deepEqual([body.runId,body.root,body.policy,body.domain,body.executionId,body.startPair,body.endPair],
    [p.runId,p.runRoot,p.policy,domain+(p.previous?'-1689':''),p.runRoot.split('/').at(-1),p.firstPair??24,1152])
  return body
}
export function source(p,all=false){
  const previous=p.previous?previousPolicy():p
  const old=signed(previous,previous.dispatch)
  const resume=readSignedResumption(process.cwd(),{runId:p.runId,policy:p.policy.path,policyHash:p.policy.sha256})
  const accepted=p.previous&&resume?.runRoot===p.runRoot
  const historical=resume?.runRoot===previous.runRoot?resume:resume?.previous
  assert.deepEqual(historical?.permit,previous.dispatch)
  if(!accepted&&!all)return {body:old,opening:historical.opening}
  // Issuance may precede acceptance. Only an accepted grant supplies the clock for a real job.
  assert(p.previous)
  const permit=pin(p.dispatch.path),body=signed(p,permit)
  if(accepted)assert.deepEqual(resume.permit,permit)
  assert.deepEqual(body.parentPermit,previous.dispatch)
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
    for(const x of resume?.replacement?resume.programs:programs)checked(x,x.path,8*2**20)
    checked(body.interpreter,body.interpreter.path)
    assert.deepEqual(JSON.parse(checked(train.sourceOperands,train.sourceOperands.path)).inputs.find(x=>x.id===p.sample.id),p.sample)
    assert.deepEqual(previous.sample,p.sample)
    checked(p.sample.pack,p.sample.pack.path,8*2**20)
    checked(p.sample.image,p.sample.image.path,8*2**20)
  }
  return {body,permit,opening:accepted?resume.opening:null,activeReplacement:resume?.replacement??null,clockAccepted:resume?.clockAccepted===true}
}
export const pad=n=>String(n).padStart(2,'0')
export function entry(p,n,previousRoot){
  assert(Number.isInteger(n)&&n>=1&&n<=p.frames)
  const root=n===1?p.runRoot.split('/continuations/')[0]:
    p.previous&&n*p.pairs<=p.firstPair?(previousRoot??previousPolicy().runRoot):p.runRoot
  const dir=root+'/segments/'+pad(n)
  return {dir,event:root+'/events/committed-'+pad(n)+'.json',root}
}
export function chain(p,body){
  const frames=[]
  const old=p.previous?previousPolicy():p
  const first=p.previous?signed(old,old.dispatch):body
  const count=p.previous&&body.root===old.runRoot?p.firstPair/p.pairs:p.frames
  for(let n=1;n<=count;n++){
    const {dir,event}=entry(p,n,old.runRoot)
    if(!fs.existsSync(event))break
    const e=json(event)
    assert.deepEqual([e.eventId,e.runId,e.segment,e.endPair,e.phase],['committed-'+pad(n),p.runId,n,n*24,'train'])
    const s=JSON.parse(checked(e.receipt,dir+'/seal.json'))
    assert.deepEqual([s.schema,s.runId,s.mode,s.segment,s.endPair,s.previousSealSha256],
      ['native-stage0-durable-segment-v1',p.runId,'train',n,n*24,frames.at(-1)?.seal.sha256??null])
    assert(Number.isFinite(Date.parse(e.atUtc)))
    assert.equal(s.checkpoint.path,dir+'/recovery.pt')
    if(n===1||n*p.pairs===body.startPair){
      const anchor=n===1?first:body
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
    assert.deepEqual(t.previous,{receipt:frames[n-2].seal,checkpoint:frames[n-2].checkpoint})
    const permit=p.previous?(pair<=p.firstPair?previousPolicy().dispatch:pin(p.dispatch.path)):p.dispatch
    assert.deepEqual(t.recovery.permit,permit)
    if(p.previous&&pair>p.firstPair){
      assert.deepEqual(t.recovery.resourceLedger,pin(p.ledger))
      const id=t.recovery.balance.attemptId
      assert.match(id,/^owner-1689-[0-3]$/)
      if(id==='owner-1689-0')assert(!t.recovery.replacement&&!t.recovery.observationOnly)
      else{
        const file=p.runRoot+'/replacements/'+id+'.json'
        const {body,signature}=JSON.parse(checked(t.recovery.replacement,file))
        assert(verify(null,encoded(body),key(),Buffer.from(signature,'base64')))
        assert.deepEqual([body.domain,body.attemptId,body.permit,body.resourceLedger],
          [domain+'-1689/replacement',id,permit,t.recovery.resourceLedger])
        assert(Number.isInteger(body.segment)&&body.segment>=16&&body.segment<=n)
        const prior=frames[body.segment-2]
        assert.deepEqual(body.previous,{receipt:prior.seal,checkpoint:prior.checkpoint})
      }
    }
  }
  const res=JSON.parse(checked(s.result,dir+'/result.json')),q=res.checkpointVerification
  assert.deepEqual([res.runId,res.policySha256,res.segment,res.startPair,res.endPair,res.workerPid,res.counts],
    [p.runId,p.policy.sha256,n,pair-24,pair,s.workerPid,{discriminator:pair,generator:pair}])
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
  const expected=path.resolve(fs.realpathSync('.runtime'),'ai-painter/native-stage0-diagnostics',p.previous?'owner-1689-map164':'owner-1683-map164')
  assert.equal(fs.realpathSync(p.output).toLowerCase(),expected.toLowerCase())
  return p.output
}

// Legacy work is never charged to the continuation. Validate the closed inventory
// before admitting any new job, including attempts with no publishable image.
export function historicalAudit(p,frames){
  const old=previousPolicy(),dir=storePath(old)+'/attempts'
  const items=fs.readdirSync(dir).sort()
  assert.equal(items.length,p.history.length)
  return items.map((name,index)=>{
    const d=dir+'/'+name
    const request=pin(d+'/request.json'),end=pin(d+'/end.json')
    const ad=json(request.path),result=json(end.path),pair=ad.pair
    assert.deepEqual({pair,request:request.sha256,end:end.sha256},p.history[index])
    assert.equal(name,pad(pair/p.pairs)+'-'+ad.id)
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
}

export function observerDeadline(p,opening,terminal){
  const started=Date.parse(opening.startedAtUtc),hard=Date.parse(opening.runDeadlineUtc)
  assert(hard>started&&hard-started<=p.hostLimitMs-p.terminalDrainMs)
  if(!terminal)return hard+p.terminalDrainMs
  const ended=Date.parse(terminal.atUtc)
  assert(terminal.runId===p.runId&&ended>=started)
  return Math.min(ended,hard)+p.terminalDrainMs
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
