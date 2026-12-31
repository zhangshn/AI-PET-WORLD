// V30 continuity accounting. Called only by the existing formal service under its
// single activation and native Job ownership. Never chooses weights by mtime.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {publishFileAtomic} from './atomic-file-publication.mjs'
import {safe} from './world-initialized-evolution.mjs'
import {chainRoot,chainEvidence,chainFolder,recoveryRoot,publishReplacement} from './native-stage0-formal-recovery-v30.mjs'
const MiB=2**20,GiB=2**30
const two=n=>String(n).padStart(2,'0')
const iso=ms=>new Date(ms).toISOString()
const stamp=()=>new Date().toISOString()
const exists=f=>fs.existsSync(safe(f))
const read=f=>JSON.parse(fs.readFileSync(safe(f)))
const guard='.runtime/ai-painter/owned-worker-guards'
export function windowPlan({started,now,prior=0,remaining,observed,reviewMs,waitingMs=0}){
  assert([started,now,remaining,prior,reviewMs,waitingMs,...observed].every(Number.isSafeInteger))
  assert(now>=started&&remaining>=0&&remaining<=33&&prior>=0&&prior<=2&&observed.length>0)
  const estimate=remaining*Math.max(...observed)+reviewMs
  const hard=started+64800000
  let extensions=prior,end=started+43200000+extensions*10800000
  assert(now<end,'active allocation already expired')
  while(extensions<2&&now+estimate+waitingMs>=end){extensions++;end+=10800000}
  return {extensions,estimate,hard,end}
}
export function storagePlan({used,cap,remaining,lossJobs,free,sideUsed=0,sideMiB=1024}){
  assert([used,cap,remaining,lossJobs,free].every(x=>Number.isSafeInteger(x)&&x>=0))
  // Per segment 32 MiB state, two bounded streams after JSON escaping are
  // checked by the parent at publication. Reserve image/row and guard receipts.
  const pending=(remaining+lossJobs)*(32+16+4)*MiB
  const concurrent=(32+64+16+2)*MiB
  const required=used+pending+concurrent
  const bytes=Math.max(cap,Math.ceil(required/MiB)*MiB)
  assert([1024,3072].includes(sideMiB))
  assert(bytes>=3072*MiB&&bytes<=(8192-sideMiB)*MiB,'signed storage capacity exhausted')
  return {bytes,required,pending,concurrent,total:bytes+sideMiB*MiB,
    shortfall:Math.max(0,2*GiB+bytes-used+sideMiB*MiB-sideUsed-free)}
}
export function loadPlan(free,rows){
  assert(rows.length>=15)
  const drop=Math.max(...rows.map(r=>r.dropBytes))
  const peak=Math.max(...rows.map(r=>r.peakBytes))
  assert(Number.isSafeInteger(drop)&&drop>=0&&Number.isSafeInteger(peak)&&peak>0&&peak<=8*GiB)
  const required=Math.max(13*GiB+drop,10*GiB+peak)+64*MiB
  return {observedDropBytes:drop,peakBytes:peak,requiredBytes:required,availableBytes:free,minimumBytes:13*GiB,
    estimatedWorkerFreeBytes:free-drop,projectedShortfallBytes:Math.max(0,required-free)}
}
export function updateCharges(text,n,attempt,complete=false){
  const counts={D:0,G:0},frozen={D:0,G:0}
  let pending=null
  for(const line of text.trim().split('\n').filter(Boolean)){
    const e=JSON.parse(line),k=counts.D===counts.G?'D':'G'
    assert.equal(e.attemptId,attempt);assert.equal(e.segment,n)
    assert.equal(e.name,k);assert.equal(e.pair,(n-1)*24+counts.G+1)
    assert(counts[k]<24)
    if(e.event==='intent'){assert(!pending);pending=k}
    else{assert.equal(e.event,'confirmed');assert.equal(pending,k);counts[k]++;pending=null}
    assert.deepEqual(e.completedInMemory,{D:(n-1)*24+counts.D,G:(n-1)*24+counts.G})
  }
  if(pending)frozen[pending]=1
  if(complete)assert.deepEqual(counts,{D:24,G:24})
  return {counts,frozen}
}
export function stepFor(last,settled){
  assert(Number.isInteger(last)&&last>=15&&last<=48)
  if(last>15&&!settled)return 'settle'
  return last===48?'final':'dispatch'
}
export function gateCount(previous,ok){return ok?previous+1:0}

// A time correction never makes a stale reading valid. A failed worker can be
// replaced only after cleanup and independent evidence of a forward clock step.
export function clockStep(message,xml){
  const match=/invalid GPU acquisition time (\{[^\n]+\})$/.exec(message)
  if(!match||!xml.includes("Provider Name='Microsoft-Windows-Kernel-General'")||!xml.includes('<EventID>1</EventID>'))return null
  const e=JSON.parse(match[1]),field=k=>xml.split("<Data Name='"+k+"'>")[1]?.split('</Data>')[0]
  const old=Date.parse(field('OldTime')),now=Date.parse(field('NewTime')),delta=Number(field('TimeDeltaInMs'))
  const record=Number(xml.match(/<EventRecordID>(\d+)<\/EventRecordID>/)?.[1])
  if(!(Number.isSafeInteger(record)&&delta>0&&Math.abs(now-old-delta)<=2&&
    old>=e.at&&e.at>e.previous&&e.captured===e.previous-1&&now<=e.received&&
    e.received-e.captured>=4000&&e.received-e.captured-delta<4000&&e.received-e.captured-delta>0))return null
  return {record,old,now,delta}
}
function clockEvidence(detail){
  if(!detail.includes('invalid GPU acquisition time '))return null
  try{
    const output=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      "Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-General';Id=1;StartTime=(Get-Date).AddMinutes(-2)} -MaxEvents 10 | ForEach-Object { $_.ToXml() }"],
      {timeout:8000,windowsHide:true,encoding:'utf8',maxBuffer:65536})
    for(const line of output.split(/\r?\n/)){
      const record=clockStep(detail,line)
      if(record)return record
    }
  }catch{return null}
  return null
}
export function classifyFailure(message){
  if(/non.?finite|nan\b|gradient|numeri|identity|digest|mismatch|source changed|unauthor|explicit stop|registered stop|invalid|inconsistent|temperature|corrupt|integrity|protection|artifac[t] quota|signature/i.test(message))return 'protected'
  if(/entry headroom|below floor|host memory|load risk|out of memory|temporarily unavailable|GPU guard|resource busy|ETIMEDOUT|EBUSY|EMFILE|ENOSPC|EAGAIN|EIO|EPERM|sharing violation|broken pipe|segment deadline|worker time[o ]?ut|host exit after cleanup/i.test(message))return 'engineering'
  return 'unresolved'
}
export function validationCounts(row,prior){
  assert.deepEqual(row.stateDigest,prior.stateDigest)
  assert.deepEqual(row.checkpoint,prior.checkpoint)
  assert.deepEqual(row.counts,{generator:prior.endPair,discriminator:prior.endPair})
}
const defaults={chainRoot,chainEvidence,chainFolder,publishReplacement}
export function makeContinuity({ref,verified,usage,save,mkdir,gpu,events,numeric}){
  const {chainRoot,chainEvidence,chainFolder,publishReplacement}=numeric||defaults
  const authority=chainRoot+'/allocations', latest=chainRoot+'/runtime-state.json'
  const segment=n=>chainRoot+'/segments/'+two(n)
  const first=numeric?46:16
  const replacements=()=>{
    const folder=chainRoot+'/replacements'
    if(!exists(folder))return []
    const list=numeric?fs.readdirSync(safe(folder)).filter(x=>/^owner-1699-r4-([1-9]\d*|review)\.json$/.test(x)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})):
      ['1','2','3','review'].map(i=>chainFolder+'-'+i+'.json')
    return list.map(name=>folder+'/'+name).filter(exists)
  }
  function accounting(){
    const losses={D:0,G:0},frozen={D:0,G:0},used=replacements()
    const failures=used.map(x=>read(verified(read(x).body.failure).path))
    for(const f of failures)for(const k of ['D','G']){
      if(!f.observationOnly)losses[k]+=f.counts[k]
      frozen[k]+=f.frozen[k]
      assert(f.counts[k]+f.frozen[k]<=24)
      assert(losses[k]+frozen[k]<=(numeric?24*used.length:72))
    }
    return {losses,frozen,failures,replacements:used.length,trainingReplacements:failures.filter(f=>!f.final).length}
  }
  function history(a,done){
    const rows=[...a.bound.history]
    for(let i=first;i<=done;i++){
      const folder=segment(i),seal=read(folder+'/seal.json')
      const out=read(verified(seal.result).path),owner=read(verified(seal.ownership).path)
      const host=read(chainRoot+'/events/dispatch-'+two(i)+'-'+read(seal.ticket.path).recovery.balance.attemptId+'.json')
      rows.push({elapsedMs:owner.receipt.elapsedMs,dropBytes:Math.max(0,host.initial.hostFreeBytes-out.entryAdmission.first.hostFreeBytes),
        peakBytes:read(folder+'/heartbeat.json').peaks.jobBytes})
    }
    return rows
  }
  function budgetState(a,done,waiting=0){
    const o=read(chainRoot+'/opening.json'),now=Date.now(),started=Date.parse(o.startedAtUtc)
    const rows=history(a,done),account=accounting(),remaining=48-done
    const reviewMs=(Number(done<=24)+Number(!exists(segment(48)+'/final-readback-seal.json'))+Number(!exists(chainRoot+'/review/receipt-24.json')))*120000
    const prior=[1,2].filter(i=>exists(authority+'/extension-'+i+'.json')).length
    const plan=numeric?numeric.window(a,started,now,remaining,rows,reviewMs):windowPlan({started,now,prior,remaining,observed:rows.map(x=>x.elapsedMs),reviewMs,waitingMs:waiting})
    assert.equal(Date.parse(o.runDeadlineUtc),plan.hard)
    mkdir(authority)
    for(let i=prior+1;i<=plan.extensions;i++){
      const f=authority+'/extension-'+i+'.json'
      save(f,{permit:a.bound.permit,atUtc:stamp(),startingPair:done*24,projectedRemainingMs:plan.estimate,waiting,
        activeDeadline:iso(started+43200000+10800000*i),additionalMs:10800000})
      assert.deepEqual(read(f).permit,a.bound.permit)
    }
    const stat=fs.statfsSync(safe(chainRoot)),free=stat.bavail*stat.bsize
    let used=usage(chainRoot)
    const cap=storageLimit(chainRoot)
    const carry=numeric?a.bound.budget.storage.carry:null
    if(carry){
      used+=carry.formal
      assert(used<cap,'prior V30 files exhaust combined storage')
    }
    const engineering=usage(chainEvidence)+(carry?.engineering??0)
    const diagnostics=usage('.runtime/ai-painter/native-stage0-diagnostics/'+chainFolder+'-map164')+(carry?.observer??0)
    assert(diagnostics<=512*MiB)
    const storage=storagePlan({used,cap,remaining,lossJobs:numeric?1:3-account.trainingReplacements,free,sideUsed:engineering+diagnostics,
      sideMiB:numeric?3072:1024})
    assert(engineering<=(numeric?1536:512)*MiB,'engineering evidence quota')
    if(storage.bytes>cap&&storage.shortfall===0){
      const f=authority+'/storage-'+storage.bytes+'.json'
      save(f,{atUtc:stamp(),ledger:a.bound.budgetRef,used,cap,storage})
      assert.equal(storageLimit(chainRoot),storage.bytes)
    }
    return {started,now,plan,account,storage,used,free,forecast:loadPlan(os.freemem(),rows)}
  }
  function report(a,done,details,waiting=0){
    const {started,now,plan,account,storage,used,free,forecast}=budgetState(a,done,waiting)
    const value={executionId:chainFolder,atUtc:iso(now),startedAtUtc:iso(started),runDeadlineUtc:iso(plan.end),
      hardDeadlineUtc:iso(plan.hard),extensions:plan.extensions,committedPairs:done*24,estimateSeconds:Math.ceil(plan.estimate/1000),
      estimateBasis:'历史最慢段 × 剩余段数，加待执行固定审核及独立重载各 120 秒，等待另计',
      nextCheckUtc:null,shortfallBytes:forecast.projectedShortfallBytes,forecast,storage,used,free,
      accounting:account,elapsedMs:now-started,coreMsUpperBound:(now-started)*2,
      effectiveNew:{D:(done-first+1)*24,G:(done-first+1)*24},...details}
    publishFileAtomic(safe(latest),Buffer.from(JSON.stringify(value)))
    return value
  }
  async function wait(a,done,final=false){
    let consecutive=0
    for(;;){
      assert(!exists(chainRoot+'/stop.json')&&!exists(recoveryRoot+'/stop.json')&&!exists(path.posix.dirname(path.posix.dirname(chainRoot))+'/stop.json'),'registered stop')
      const {plan,storage,forecast}=budgetState(a,done,45000)
      const needed=final?120000:840000
      assert(Date.now()+needed<=plan.end,'not enough authorized wall time')
      let card=null
      try{card=gpu(a,true)}catch(e){if(!e.message.includes('GPU guard'))throw e}
      const busy=exists(guard+'/active.json')
      const reason=forecast.projectedShortfallBytes?'主机装载余量不足':storage.shortfall?'输出盘空间不足':busy?'监管作业占用':!card?'显存或温度未达标':''
      consecutive=gateCount(consecutive,!reason)
      const ready=consecutive>=3
      report(a,done,{status:ready?'running':'waiting_resources',consecutive,card,
        detail:reason||(ready?'资源已连续三次达标':'连续确认入口资源 '+consecutive+'/3'),
        nextCheckUtc:ready?null:iso(Date.now()+15000)},45000)
      if(ready)return forecast
      await delay(15000)
    }
  }
  function ticket(a,t,final=false){
    const {plan,account,storage}=budgetState(a,t.startPair/24)
    assert(!storage.shortfall&&Date.parse(t.segmentDeadlineUtc)<=plan.end)
    const n=account.trainingReplacements
    const attemptId=chainFolder+'-'+(final&&account.replacements>n?'review':n)
    const balance={attemptId,execution:{remainingD:1152-t.startPair,remainingG:1152-t.startPair,
      usableMs:plan.hard-Date.parse(t.issuedAtUtc)},storage:{recoveryBytes:storage.bytes}}
    const result={permit:a.bound.permit,resourceLedger:a.bound.budgetRef,balance}
    if(attemptId!==chainFolder+'-0'){
      const file=chainRoot+'/replacements/'+attemptId+'.json',body=read(file).body
      publishReplacement(file,body)
      assert.deepEqual(body.permit,a.bound.permit)
      result.replacement=ref(file)
      if(!final&&body.segment===t.segment&&body.observationOnly)result.observationOnly=verified(body.observationOnly)
    }
    return result
  }
  function verifyUpdates(n,t,dir){
    const f=dir+'/updates.jsonl'
    if(t.recovery.observationOnly){
      verified(t.recovery.observationOnly)
      assert(!exists(f))
    }else updateCharges(fs.readFileSync(safe(f),'utf8'),n,t.recovery.balance.attemptId,true)
    const previous=read(verified(t.previous.receipt).path)
    const proof=read(dir+'/restore-proof.json')
    assert.deepEqual(proof.receipt,t.previous.receipt)
    validationCounts(proof,numeric&&n===46?{...previous,checkpoint:numeric.migrated()}:previous)
  }

  function settle(a,n){
    const d=segment(n),s=read(verified(ref(d+'/seal.json')).path)
    const ticket=read(verified(s.ticket).path)
    verifyUpdates(n,ticket,d)
    const receipt=read(verified(s.ownership).path).receipt
    const row={segment:n,checkpoint:s.checkpoint,commit:ref(d+'/seal.json'),parent:ticket.previous.receipt,
      attemptId:ticket.recovery.balance.attemptId,elapsedMs:receipt.elapsedMs,peaks:read(d+'/heartbeat.json').peaks,
      restore:ref(d+'/restore-proof.json'),effective:{D:24,G:24},observedUpdates:ticket.recovery.observationOnly??ref(d+'/updates.jsonl')}
    mkdir(chainRoot+'/settlements')
    save(chainRoot+'/settlements/'+two(n)+'.json',row)
    report(a,n,{status:'running',detail:'已封存 '+n*24+' 对'})
  }
  function authorizeReview(a,n,err){
    const f=chainRoot+'/review/repair-'+n+'.json'
    if(exists(f)||classifyFailure(String(err.message))!=='engineering')throw err
    const at=Date.now()
    assert(at+120000<=Date.parse(read(chainRoot+'/opening.json').runDeadlineUtc))
    mkdir(chainRoot+'/review')
    save(f,{permit:a.bound.permit,seal:ref(segment(n)+'/seal.json'),atUtc:stamp(),error:String(err.message).slice(0,512)})
  }
  function recover(a,n,error,final=false){
    const d=segment(n),ticketName=final?'final-readback-ticket.json':'ticket.json'
    if(!exists(d+'/'+ticketName)||exists(guard+'/active.json')||exists(chainRoot+'/stop.json'))return false
    if(exists(d+(final?'/final-readback-seal.json':'/seal.json')))return false
    const t=read(d+'/'+ticketName),attempt=t.recovery.balance.attemptId
    const failure=final?'final-readback-failure.json':'worker-failure.json'
    const own=d+'/'+(final?'final-readback-ownership.json':'ownership.json')
    if(!exists(own))return false
    const owner=read(own),p=owner.receipt?.proof
    const detail=(exists(d+'/'+failure)?read(d+'/'+failure).detail:'')||owner.reason||owner.error||error.message
    const message=String(detail).slice(0,1024)
    const preSpawn=owner.receipt?.spawnAttempted===false&&owner.receipt.guard?.state==='not_acquired_build_failed'||
      owner.receipt?.childCreated===false&&owner.receipt.guardReleaseConfirmed===true
    if(!preSpawn){
    if(owner.ok||!p||!owner.receipt.ownerClosed||!owner.receipt.cleanupConfirmed||
      !owner.receipt.guardReleaseConfirmed||!owner.receipt.liveOwnerCleanupConfirmed||p.activeProcessesAfterCleanup!==0)return false
    const cleanup=read(guard+'/'+owner.receipt.guard.identity+'-native/cleanup-observation.json')
    assert.equal(cleanup.bindingBase64,p.bindingBase64)
    assert.equal(cleanup.activeProcessesAfterCleanup,0)
    assert.equal(JSON.parse(Buffer.from(p.bindingBase64,'base64')).guard.runnerPid,t.ownerRunnerPid)
    }
    const log=d+'/updates.jsonl'
    let charge={counts:{D:0,G:0},frozen:{D:0,G:0}}
    if(!preSpawn&&!final&&!t.recovery.observationOnly){
      if(exists(log)){
        try{charge=updateCharges(fs.readFileSync(safe(log),'utf8'),n,attempt)}
        catch{charge.frozen={D:24,G:24}}
      }else if(!exists(d+'/'+failure)||!read(d+'/'+failure).entryResources)charge.frozen={D:24,G:24}
    }
    const complete=d+(exists(d+'/training-complete.json')?'/training-complete.json':'/training-prepared.json')
    const observationOnly=!final&&exists(complete)&&exists(d+'/recovery.pt')&&charge.counts.G===24
    const evidence=clockEvidence(message),reason=evidence?'engineering':classifyFailure(message)
    const item={attemptId:attempt,segment:n,final,detail:message,reason,...(evidence?{clockStep:evidence}:{}),observationOnly,preSpawn,ticket:ref(d+'/'+ticketName),
      ownership:ref(own),elapsedMs:owner.receipt.elapsedMs,...charge}
    const parent=chainRoot+'/failures/'+attempt
    const location=parent+'/'+(final?'final':'segments/'+two(n)),receipt=parent+(final?'/final.json':'/loss.json')
    mkdir(parent);save(receipt,item)
    if(reason!=='engineering'||exists(d+'/result.json')&&!final||exists(d+'/final-readback-result.json'))return false
    if(!final&&(t.recovery.observationOnly||(!observationOnly&&(exists(d+'/recovery.pt')||n===48&&(charge.counts.G+charge.frozen.G===24)))))return false
    const account=accounting()
    if(final?account.failures.some(x=>x.final):(!numeric&&account.trainingReplacements>=3))return false
    if(account.failures.some(x=>x.detail===message||(evidence&&x.clockStep?.record===evidence.record)))return false
    for(const k of ['D','G']){
      if(account.losses[k]+account.frozen[k]+charge.frozen[k]+(observationOnly?0:charge.counts[k])>(numeric?24*(account.trainingReplacements+1):72))return false
    }
    const attemptId=chainFolder+'-'+(final?'review':account.trainingReplacements+1)
    const next={attemptId,permit:a.bound.permit,resourceLedger:a.bound.budgetRef,segment:n,previous:t.previous,reason,
      failure:ref(receipt),archived:location,observationOnly:observationOnly?{...ref(complete),path:location+'/'+path.posix.basename(complete)}:null}
    mkdir(chainRoot+'/replacements')
    publishReplacement(chainRoot+'/replacements/'+attemptId+'.json',next)
    finishArchive(next)
    report(a,final?n:n-1,{status:'recovering',detail:'原尝试清场已核实，保留实际消费，等待复核资源'})
    events(a,'replacement-'+attemptId,{failure:next.failure,attemptId})
    return true
  }
  function finishArchive(body){
    const f=read(verified(body.failure).path),d=segment(body.segment),dest=body.archived
    assert.equal(dest,chainRoot+'/failures/'+f.attemptId+'/'+(f.final?'final':'segments/'+two(f.segment)))
    const leaf=f.final?'final-readback-ticket.json':'ticket.json'
    if(exists(dest+'/'+leaf)){
      verified({...f.ticket,path:dest+'/'+leaf})
      return
    }
    verified(f.ticket,d+'/'+leaf)
    assert(!exists(guard+'/active.json'))
    if(f.final){
      mkdir(dest)
      const files=fs.readdirSync(safe(d)).filter(x=>/^final-readback-/.test(x))
      for(const x of [...files.filter(x=>x!==leaf),leaf]){
        assert(!exists(dest+'/'+x));fs.renameSync(safe(d+'/'+x),safe(dest+'/'+x))
      }
    }else{
      assert(!exists(d+'/seal.json'))
      mkdir(path.posix.dirname(dest))
      assert(!exists(dest))
      fs.renameSync(safe(d),safe(dest))
    }
  }
  function reconcile(){
    for(const file of replacements()){
      const body=read(file).body
      publishReplacement(file,body)
      finishArchive(body)
    }
  }
  return {wait,report,ticket,settle,recover,reconcile,authorizeReview,verifyUpdates}
}
export function storageLimit(root=chainRoot){
  const authority=root+'/allocations'
  let cap=3072*MiB
  if(exists(authority)){
    for(const name of fs.readdirSync(safe(authority)).filter(x=>/^storage-\d+\.json$/.test(x)).sort()){
      const x=read(authority+'/'+name)
      assert.equal(x.cap,cap)
      assert.equal(x.storage.bytes,Number(name.slice(8,-5)))
      assert.equal(x.storage.bytes,Math.ceil(x.storage.required/MiB)*MiB)
      assert(x.storage.bytes<=(root===chainRoot?7168:5120)*MiB&&x.storage.bytes>cap)
      cap=x.storage.bytes
    }
  }
  return cap
}
