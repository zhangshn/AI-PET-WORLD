// One Stage0 service entry. Signed per-invocation budgets and append-only terminals.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {DatabaseSync} from 'node:sqlite'
import {continueFormal} from './native-stage0-joint-continuation-v31.mjs'
import {observations} from './native-stage0-joint-observation-v31.mjs'
import {order,sha,ref,bound,now} from './native-stage0-order-v31.mjs'
import {ROOT,safe} from './world-initialized-evolution.mjs'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {nativeStage0CardStream,confirmCardReceipt,checkNativeClock} from './native-stage0-formal-service.mjs'
const MiB=2**20,GiB=2**30,gpuId='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
const worker='ml/ai-painter/scripts/native_stage0_joint_worker.py'
const slot='mvp64-slot164-objects-v5-20261020'
const globalGuard='.runtime/ai-painter/owned-worker-guards/active.json'
const exists=f=>fs.existsSync(safe(f))
const json=f=>JSON.parse(fs.readFileSync(safe(f)))
const dir=f=>fs.mkdirSync(safe(f),{recursive:true})
const phases={cpu:'qualification',check:'engineering',calibrate:'engineering',zero:'qualification',pair:'qualification',restore:'qualification',
  initial:'qualification',formal:'formal',observe:'observation',review:'review',reload:'review'}
const location=t=>t.dir+'/terminal.json'
function walk(folder){
  const files=[]
  for(const s of fs.readdirSync(safe(folder),{withFileTypes:true})){
    const n=folder+'/'+s.name
    if(s.isDirectory())files.push(...walk(n))
    else{assert(s.isFile(),n);files.push(n)}
  }
  return files
}
export function measuredBlocks(folder,list=walk,stat=f=>fs.statSync(safe(f))){
  // A win32 rename publishes a pending file between enumeration and stat.
  // Discard that entire pass. Require the successor in the fresh listing.
  const published=new Set()
  for(let attempt=0;attempt<4;attempt++){
    const paths=list(folder)
    for(const f of published)assert(paths.includes(f),'expected published file missing: '+f)
    let bytes=0,changed=false
    for(const f of paths){
      try{
        const file=stat(f)
        assert(file.isFile()&&Number.isSafeInteger(file.size)&&file.size>=0)
        bytes+=4096*Math.ceil(file.size/4096)
      }catch(err){
        if(err.code!=='ENOENT'||!f.endsWith('.pending'))throw err
        published.add(f.slice(0,-'.pending'.length))
        changed=true
        break
      }
    }
    if(!changed)return bytes
  }
  throw Error('storage publication still unstable')
}
function usage(folder){
  return measuredBlocks(folder)
}
function free(folder){
  const s=fs.statfsSync(safe(folder))
  return s.bavail*s.bsize
}
function card(){
  const row=execFileSync('nvidia-smi',['--id='+gpuId,'--query-gpu=uuid,memory.total,memory.used,memory.free,temperature.gpu','--format=csv,noheader,nounits'],
    {encoding:'utf8',windowsHide:true,timeout:4000}).trim().split(',').map(x=>x.trim())
  assert.equal(row.length,5);assert.equal(row[0],gpuId)
  const [total,used,available,temp]=row.slice(1).map(Number)
  assert(total>0&&used+available<=total+1&&temp>=0)
  return {gpuId,totalMiB:total,usedMiB:used,freeMiB:available,temperatureC:temp,entryReserveMiB:3072}
}
const ready=c=>!c||((c.usedMiB+3072)*10<=c.totalMiB*7&&c.freeMiB>=5120&&c.temperatureC<85)
// Same Windows VFS source and skew guard as the native service.
let osStatement
export function acquisitionWall(){
  osStatement??=new DatabaseSync(':memory:').prepare("SELECT CAST(round(unixepoch('subsec')*1000) AS INTEGER) AS ms")
  return checkNativeClock(osStatement.get().ms,Date.now()).osMs
}
function observeCard(folder,initial){
  const stream=nativeStage0CardStream(initial,acquisitionWall,confirmCardReceipt)
  const filename=folder+'/card.csv'
  let read=0
  return final=>{
    if(exists(filename)){
      const raw=fs.readFileSync(safe(filename))
      assert(raw.length>=read&&raw.length<=512*1024)
      if(raw.length>read)stream.accept(raw.subarray(read))
      read=raw.length
    }
    return final?stream.finish():stream.check()
  }
}

export function allowance(cfg,entries,phase,n,used,at,load,forecastJobs=null){
  const lim=cfg.limits, first=entries[0]?.issued??at
  const until0=Math.max(first+86400000,...entries.map(t=>t.until))
  const cpu=entries.reduce((s,e)=>s+e.cpu,0)
  const mode=phases[phase],gpu=!['cpu','observe'].includes(phase)
  const count=(k,net)=>entries.reduce((s,e)=>s+(e.bucket===k?(net?e[net]:+e.gpu):0),0)
  const number=entries.filter(t=>t.gpu).length
  const totals={cpu,number,first}
  for(const [k,q] of Object.entries(lim.updatesPerNet)){
    totals[k]={D:count(k,'D'),G:count(k,'G')}
    for(const v of ['D','G'])assert(totals[k][v]+(mode===k?n:0)<=q,k+' '+v+' hard limit')
  }
  assert(!gpu||count(mode)+1<=lim.jobs[mode]&&number+1<=lim.totalJobs,'GPU budget')
  if(phase==='formal'){
    assert(count('loss')<lim.jobs.loss,'failure budget')
    for(const net of ['D','G'])assert(count('loss',net)+n<=lim.updatesPerNet.loss,'fault reserve')
  }
  if(phase==='pair')assert(entries.filter(e=>e.phase==='pair').length<6,'pair identities')
  if(phase==='observe'){
    const past=entries.filter(e=>e.phase==='observe')
    assert(past.length<72&&past.reduce((s,e)=>s+e.cpu,0)+840<=7200,'CPU queue')
  }
  const left=1152-count('formal','G')
  const mean=entries.filter(x=>x.phase==='formal'&&x.ok)
  const rate=mean.length?mean.reduce((s,e)=>s+e.elapsedMs/1000,0)/Math.max(1,1152-left):840/24
  const demand=Math.ceil(rate*left)+840*(1+2)+60
  const until=Math.min(first+345600000,until0+Math.max(0,Math.ceil((at+demand*1000-until0)/21600000))*21600000)
  const per=phase==='observe'?1:2
  assert(at+1440000<until&&cpu+per*850<=691200,'execution time protection')
  const reserve={bytes:(n?320:192)*MiB,cores:per,cpu:per*840,updates:n,gpu:+gpu,exitMs:6000}
  const prior=Math.max(8192*MiB,...entries.map(t=>t.capacity))
  const pendingObservers=entries.filter(e=>e.bucket==='observation'&&e.ok===undefined).length
  const stateBytes=entries.filter(e=>e.bucket==='formal'&&e.ok).map(e=>e.storage)
  const physicalCount=forecastJobs??Math.ceil(left/(phase==='formal'?n:24))
  assert(Number.isInteger(physicalCount)&&physicalCount>=Math.ceil(left/24)&&physicalCount<=left)
  const planned=physicalCount*Math.max(64*MiB,...stateBytes)
  const required=used+reserve.bytes+Math.max(0,physicalCount-1)*Math.max(64*MiB,...stateBytes)+Math.ceil(left/24)*8*MiB+(256+64+pendingObservers*64)*MiB
  const capacity=Math.max(prior,Math.ceil(required/MiB)*MiB)
  assert(capacity<=32768*MiB,'storage hard limit')
  const costs={}
  for(const k of Object.keys(lim.updatesPerNet)){
    const spent=entries.filter(e=>e.bucket===k)
    const frozen=net=>spent.reduce((s,e)=>s+(e[net+'frozen']??0),0)
    costs[k]={charged:totals[k],frozenD:frozen('D'),frozenG:frozen('G'),jobs:count(k)}
  }
  const allocation={version:'stage0-v31-budget-2',costs,remainingCoreSeconds:lim.maxCoreSeconds-cpu,
    operatorChecks:entries.filter(x=>x.receipt).map(x=>x.receipt),remainingGpuJobs:lim.totalJobs-number,sharedCapacity:capacity,incrementBytes:capacity-prior,
    extraWindowMs:until-until0,plan:{physicalCount,planned},observationHeld:pendingObservers*64*MiB}
  return {...allocation,until,until0,first,load,capacity,prior,required,used,remainingPairs:left,remainingSeconds:demand,reserve,totals}
}

export function retryChoice(t,state){
  if(state.ok||state.phase!=='formal'||!state.cleanup||state.commit||t.pairs<=1)return null
  if(state.end!==state.start||state.id!==t.id||t.pairs!==t.schedule?.size)return null
  const deadline=/controlled stop|deadline|timed out/.test(state.error)&&state.elapsedMs>=830000
  const pressure=/memory guard|physical resource protection/.test(state.error)
  if(!deadline&&!pressure)return null
  if(/gradient|nonfinite|mismatch|ownership|checkpoint scope/.test(state.error))return null
  return {resolved:t.id,action:'smaller physical job after fresh entry samples',maximum:Math.floor(t.pairs/2),
          reason:deadline?'watchdog':'resource protection',prior:state.ticket,parent:t.parent,start:t.start,
          D:state.D,G:state.G,Dfrozen:state.Dfrozen,Gfrozen:state.Gfrozen}
}
function retry(o,last){
  const t=o.read(last.ticket.path)
  const change=retryChoice(t,last)
  const file=o.cfg.root+'/fix-'+last.id+'.json'
  if(change){
    if(!exists(file))o.publish(file,change)
    assert.deepEqual(order().read(file),change)
    return change
  }
  const fix=o.read(file)
  assert.equal(fix.resolved,last.id)
  assert.deepEqual(fix.prior,last.ticket)
  assert(fix.correction&&fix.verification&&fix.controller)
  bound(fix.verification)
  bound(fix.correction)
  assert.deepEqual(fix.controller,ref('scripts/lib/native-stage0-joint-v31.mjs'))
  assert.notEqual(t.controller.sha256,fix.controller.sha256)
  return fix
}

export function actualCost(t,readNames,readEvent){
  const cost={}
  for(const net of ['D','G']){
    const sets={intent:new Set(),applied:new Set()}
    for(const file of readNames){
      const m=/^(\d{4})-([DG])-(intent|applied)\.json$/.exec(file)
      if(!m||m[2]!==net)continue
      const step=Number(m[1]),r=readEvent(file)
      assert(r.id===t.id&&r.step===step&&r.network===net&&r.status===m[3])
      assert(step>t.start&&step<=t.start+t.pairs&&r.sample===t.sequence[step-t.start-1])
      sets[m[3]].add(step)
    }
    for(const s of sets.applied)assert(sets.intent.has(s))
    cost[net]=sets.intent.size
    cost[net+'confirmed']=sets.applied.size
    cost[net+'frozen']=cost[net]-sets.applied.size
  }
  return cost
}

function settle(o,t){
  const folder=t.dir, ticket=ref(folder+'/ticket.json'), ownershipFile=folder+'/ownership.json'
  assert(exists(ownershipFile),'unsettled ownership, use guard recovery: '+t.id)
  const close=o.read(ownershipFile)
  const {ownership}=close
  const cleanup=ownership?.cleanupConfirmed===true&&ownership.guardReleaseConfirmed===true
  assert(cleanup,'unconfirmed cleanup '+t.id)
  const {id,issued,program,budget,gpu,phase,start,checks}=t
  bound(budget)
  const allocation=o.read(budget.path)
  assert.deepEqual(allocatedReserve(allocation,t),t.reserve)
  const cost=actualCost(t,fs.readdirSync(safe(folder)),f=>json(folder+'/'+f))
  let error=close.error,result=null,commit=null
  if(!error){
    assert(ownership.proof.exitCode===0)
    const raw=folder+'/result.json'
    if(close.result)bound(close.result)
    result=json(raw)
    assert.equal(result.id,t.id)
    assert.equal(result.phase,phase)
    assert.equal(result.ticket,ticket.sha256)
    assert.deepEqual(result.program,program)
    assert.deepEqual(result.budget,budget)
    assert.deepEqual(result.parent,t.parent)
    assert.equal(result.start,start)
    assert.equal(result.end,start+t.pairs)
    assert(result.job.cpuAffinityCount===2&&result.job.maxCommittedBytes===8*GiB&&result.job.peakCommittedBytes<=8*GiB)
    for(const k of ['D','G'])if(cost[k+'confirmed']!==t.pairs||cost[k+'frozen'])error='unsettled update'
    if(['initial','formal','pair'].includes(phase)&&!error){
      assert(result.state)
      if(phase!=='initial'){
        assert.equal(result.evidence.length,t.pairs)
        for(const r of result.evidence)bound(r)
      }
      commit=publishCommit(o,t,result,phase==='pair'?'qualification':'formal')
    }
  }
  if(!commit)assert(!exists(folder+'/commit.json'),'commit and failure conflict')
  const elapsedMs=close.elapsedMs??ownership.elapsedMs
  assert(Number.isFinite(elapsedMs)&&elapsedMs>=0)
  const ok=!error
  const state={id,phase,issued,elapsedMs,program,budget,ticket,gpu,cleanup,ok,error:error??null,
    bucket:phase==='formal'&&!ok?'loss':phases[phase],...cost,start,end:ok?result.end:start,commit,
    actualCpu:result?.cpu??null,cpu:Math.max(result?.cpu??0,t.reserve.cores*elapsedMs/1000),
    loadDrop:Math.max(0,...(result?.resources??[]).map(x=>checks.at(-1).host-x.hostFree)),
    capacity:allocation.capacity,until:allocation.until,storage:usage(folder),result:ok?ref(folder+'/result.json'):null}
  o.publish(location(t),state)
  assert.deepEqual(order().read(location(t)),state)
  return state
}

function allocatedReserve(a,t){
  assert.equal(a.id,t.id)
  assert.equal(a.order,t.order.sha256)
  assert.equal(a.reserve.updates,t.pairs)
  return a.reserve
}

function reconcile(o){
  const root=o.cfg.root
  for(const id of fs.readdirSync(safe(root+'/jobs'))){
    const folder=root+'/jobs/'+id
    if(!exists(folder+'/ticket.json')||exists(folder+'/terminal.json'))continue
    const t=o.read(folder+'/ticket.json')
    assert(t.id===id&&t.dir===folder&&t.order.sha256===o.anchor.sha256)
    assert(!exists(globalGuard),'owned worker active')
    settle(o,t)
  }
}

function readHistory(o){
  const root=o.cfg.root,entries=[]
  if(!exists(root+'/jobs'))return entries
  for(const id of fs.readdirSync(safe(root+'/jobs'))){
    const folder=root+'/jobs/'+id
    if(!exists(folder+'/ticket.json'))continue
    const t=o.read(folder+'/ticket.json')
    assert(t.id===id&&t.dir===folder&&t.order.sha256===o.anchor.sha256)
    assert(exists(location(t)),'unsettled execution '+id)
    const e=o.read(location(t))
    assert.equal(e.ticket.sha256,ref(folder+'/ticket.json').sha256)
    assert(e.cleanup,'unconfirmed cleanup '+id)
    entries.push(e)
  }
  return entries.sort((a,b)=>a.issued-b.issued)
}

function manifest(o){
  const py='ml/ai-painter/src/ai_painter'
  const files=[worker,'ml/ai-painter/scripts/native_stage0_formal_worker.py','ml/ai-painter/scripts/native_stage0_map164_diagnostic.py',
    'ml/ai-painter/scripts/decode1_entry_weight_quality_review_v1.py','ml/ai-painter/scripts/painter_stage4_decode1_entry_weight_lifecycle_v1.py','scripts/run-native-stage0-formal-training.mjs',
   'scripts/windows/ai-painter-owned-worker-owner.cs',...['native-stage0-formal-service','native-stage0-order-v31',
     'ai-painter-owned-worker-native-v1','ai-painter-owned-worker-v1'].map(k=>'scripts/lib/'+k+'.mjs'),
   ...walk(py).filter(k=>k.endsWith('.py'))].sort().map(ref)
  const calibration=ref(".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v31-1707/engineering-a.json")
  assert.equal(calibration.sha256,'50227d0475f8a5139e2e81775952d94a9938b2edb6c2e90f1dedcc566943dac6')
  const weights=JSON.parse(bound(calibration)).weights
  const freeze={order:o.anchor.sha256,node:{path:process.execPath,sha256:sha(fs.readFileSync(process.execPath))},files,calibration,weights,math:o.cfg.math,interpreter:o.cfg.source.interpreter}
  const identity=sha(JSON.stringify(freeze))
  const file=o.cfg.root+'/versions/'+identity+'.json'
  dir(o.cfg.root+'/versions')
  if(!exists(file))o.publish(file,{identity,...freeze})
  assert.deepEqual(o.read(file),{identity,...freeze})
  return ref(file)
}

async function entry(o,history,phase,n,forecastJobs=null){
  const root=o.cfg.root,gpu=!['cpu','observe'].includes(phase)
  const peak=Math.max(0,...history.map(e=>e.loadDrop??0))
  const forecast=Math.max(peak, gpu?4*GiB:3*GiB)
  const checks=[]
  for(;;){
    assert(!exists(root+'/cancel'),'owner stop')
    const at=now(),sample=gpu?card():null
    const c={at,host:os.freemem(),disk:free(root),sample}
    if(fs.existsSync(safe(root+'/cancel')))throw Error('controller fence')
    const allocation=allowance(o.cfg,history,phase,n,usage(root),at,forecast,forecastJobs)
    const sufficient=ready(sample)&&c.host>=13*GiB+forecast&&c.disk>=2*GiB+allocation.required-allocation.used&&!exists(globalGuard)
    if(!sufficient)checks.length=0
    else checks.push(c)
    if(checks.length===(gpu?3:1))return {checks,allocation}
    if(phase==='observe')return null
    fs.appendFileSync(safe(root+'/waiting.jsonl'),JSON.stringify({...c,phase,forecast,sufficient})+'\n')
    await sleep(15000)
  }
}

function publishCommit(o,t,result,kind){
  const file=t.dir+'/commit.json'
  const payload={state:result.state,step:result.end,job:t.id,kind,parent:t.parent,cleanup:true,program:t.program,
    result:ref(t.dir+'/result.json'),owner:ref(t.dir+'/ownership.json'),ticket:ref(t.dir+'/ticket.json')}
  assert.equal(result.state.path,t.dir+'/state.pt')
  bound(result.state)
  if(!exists(file))o.publish(file,payload)
  assert.deepEqual(o.read(file),payload)
  return ref(file)
}

async function launch(o,program,phase,{parent=null,sequence=[],focus=null,admission=null,prior=null,schedule=null}={}){
  const {cfg}=o,root=cfg.root,history=readHistory(o),gpu=!['cpu','observe'].includes(phase)
  assert(Object.hasOwn(phases,phase))
  const n=['pair','formal','calibrate'].includes(phase)?sequence.length:0
  const id=randomUUID(),folder=root+'/jobs/'+id
  const start=parent?o.read(parent.path).step:0
  const last=history.filter(e=>e.phase===phase).at(-1)
  let recovery=null
  if(last&&!last.ok&&last.program.sha256===program.sha256){
    recovery=retry(o,last)
    if(recovery.maximum)assert(n<=recovery.maximum&&recovery.start===start)
  }
  const diagnostic=observations(o).map(x=>x.e??{cpu:x.t.reserve.cpu,gpu:false,bucket:'observation'})
  const operatorFiles=['operator-check','operator-b-check','selected-check'].map(k=>path.posix.dirname(o.cfg.source.owner.path)+'/'+k+'.json')
  const fixtures=operatorFiles.map(f=>{
    const e=o.read(f),r=o.read(e.ticket.path)
    bound(e.ticket)
    assert.equal(r.order.sha256,o.anchor.sha256)
    assert(r.gpu===false&&r.updates===0&&r.readOnly===true&&e.cpu>=0&&e.cpu<=r.cpu)
    return {bucket:'engineering',cpu:e.cpu,D:0,G:0,gpu:false,until:0,capacity:0,receipt:ref(f)}
  })
  const ledger=ref(root+'/versions/window-eligibility-170.json')
  const decision=o.read(ledger.path)
  assert.deepEqual(decision.order,o.anchor)
  bound(decision.scan)
  bound(decision.source)
  bound(decision.bill)
  assert.equal(o.read(decision.bill.path).cpu,decision.costs.charge)
  fixtures.push({bucket:'engineering',cpu:decision.costs.charge,D:0,G:0,gpu:false,until:0,capacity:0,receipt:decision.bill})
  if(phase==='formal'){
    assert.deepEqual(schedule.windowLedger,ledger)
    assert.deepEqual(sequence,decision.windows.slice(start,start+n).map(x=>x.sample))
    assert(sequence.length&&decision.windows.slice(start,start+n).every(x=>x.focus===focus))
  }
  const preparation=await entry(o,[...history,...fixtures,...diagnostic.map(x=>({...x,capacity:0,until:0}))],phase,n,schedule?.predicted??null)
  if(!preparation)return null
  const {checks,allocation}=preparation
  assert.deepEqual(manifest(o),program,'program changed before ticket')
  dir(folder)
  const budget=o.publish(folder+'/budget.json',{id,order:o.anchor.sha256,...allocation})
  const back=order()
  assert.deepEqual(back.read(budget.path),{id,order:o.anchor.sha256,...allocation})
  const issued=now(),deadline=issued+(phase==='cpu'?300000:840000)
  assert(deadline+6000<=allocation.until)
  const t={id,recovery,schedule,executor:[ref('scripts/lib/native-stage0-joint-continuation-v31.mjs'),ref('scripts/lib/native-stage0-joint-observation-v31.mjs'),ref('scripts/lib/native-stage0-formal-review.mjs')],controller:ref('scripts/lib/native-stage0-joint-v31.mjs'),runId:cfg.runId,order:o.anchor,runner:process.pid,dir:folder,phase,program,budget,
    issued,deadline,checks,prior,admission,parent,start,pairs:n,gpu,sequence,focus,reserve:allocation.reserve,
    priorFailure:last&&!last.ok?last.ticket:null}
  const ticket=o.publish(folder+'/ticket.json',t)
  assert.deepEqual(back.read(ticket.path),t)
  let ownership,error,result=null,monitor=null
  const env={...process.env,CUDA_VISIBLE_DEVICES:gpu?gpuId:'',PYTORCH_ALLOC_CONF:'max_split_size_mb:128',PYTHONDONTWRITEBYTECODE:'1',
    OMP_NUM_THREADS:String(t.reserve.cores),OPENBLAS_NUM_THREADS:String(t.reserve.cores),MKL_NUM_THREADS:String(t.reserve.cores)}
  delete env.PYTORCH_CUDA_ALLOC_CONF
  try{
    if(gpu)monitor=observeCard(folder,checks.at(-1).sample)
    let sample=0
    const response=await runOwnedWorker(cfg.source.interpreter.path,['-I','-B',path.join(ROOT,worker),ticket.path,ticket.sha256],
      {cwd:ROOT,env,timeout:deadline-now(),abortReason:()=>{
        if(exists(root+'/cancel')||acquisitionWall()>=deadline-6000)return 'controlled stop'
        if(monitor)monitor(false)
        if(performance.now()-sample>1000){
          sample=performance.now()
          if(os.freemem()<10*GiB||free(folder)<2*GiB+t.reserve.bytes||usage(folder)>t.reserve.bytes)return 'physical resource protection'
        }
        return null
      }})
    ownership=response.ownedReceipt
    if(monitor)monitor(true)
    assert(ownership.cleanupConfirmed&&ownership.guardReleaseConfirmed&&ownership.proof.exitCode===0)
    result=json(folder+'/result.json')
    assert.equal(result.ticket,ticket.sha256)
    assert.equal(result.end,start+n)
    assert.deepEqual(result.program,program)
    assert.deepEqual(result.budget,budget)
    assert(result.job.cpuAffinityCount===2&&result.job.maxCommittedBytes===8*GiB&&result.job.peakCommittedBytes<=8*GiB)
  }catch(e){
    ownership??=e.ownedReceipt
    error=String(e.message)+'\n'+String(e.stderr||'').slice(-3300)
  }
  const close={ownership:ownership??null,error:error??null,elapsedMs:now()-issued,
    result:error?null:ref(folder+'/result.json')}
  o.publish(folder+'/ownership.json',close)
  const state=settle(o,t)
  if(!state.ok&&retryChoice(t,state)&&!exists(root+'/cancel')){
    retry(o,state)
    return state
  }
  if(!state.ok)throw new Error(id+' '+state.error)
  return state
}

export async function jointCommand(action,args){
  assert.equal(args.length,0)
  const o=order(action!=='status'),root=o.cfg.root
  if(action==='status')return (await import('../../src/server/ai-console/native-joint-painting.mjs')).jointSnapshot()
  dir(root+'/jobs')
  const db=new DatabaseSync(safe(root+'/service.sqlite'))
  try{
    db.exec('BEGIN IMMEDIATE')
    const program=manifest(o)
    reconcile(o)
    const history=readHistory(o)
    const current=history.filter(e=>e.program.sha256===program.sha256)
    const passed=p=>current.find(e=>e.phase===p&&e.ok)
    assert(['cpu','verify','qualify','run'].includes(action))
    const success=(p,match=()=>true)=>readHistory(o).find(e=>e.phase===p&&e.ok&&e.program.sha256===program.sha256&&match(o.read(e.ticket.path)))
    const engineeringRef=ref(path.posix.dirname(o.cfg.source.owner.path)+'/engineering-b.json')
    assert.equal(engineeringRef.sha256,'258b641a6547a6270ba8684f4553e88e6327df9cbc25f49674b6285943d5136f')
    const engineering=JSON.parse(bound(engineeringRef))
    const version=o.read(program.path)
    const checks=engineering.jobs.map(job=>{
      const row=history.find(e=>e.id===job.id)
      assert(row.ok&&row.cleanup&&row.phase==='calibrate'&&row.D===1&&row.G===1)
      const prog=o.read(row.program.path)
      assert.deepEqual(prog.weights,version.weights)
      for(const x of prog.files.filter(x=>x.path.startsWith('ml/ai-painter/src/')))assert.deepEqual(x,ref(x.path))
      assert.equal(row.result.sha256,job.result.sha256)
      return row.result
    })
    assert.equal(checks.length,3)
    const cpu=passed('cpu')??await launch(o,program,'cpu')
    const ready=JSON.parse(bound(cpu.result))
    assert.equal(ready.forwardCount,0)
    assert(ready.cpu<300&&ready.resources.at(-1).wall<300)
    if(action==='cpu')return cpu
    const ids=JSON.parse(bound(o.cfg.source.trainMembership)).sampleIds
    const zeros=[]
    for(let half=0;half<2;half++){
      for(let offset=0;offset<24;offset+=12){
        const sequence=ids.slice(half*24+offset,half*24+offset+12)
        zeros.push(success('zero',t=>JSON.stringify(t.sequence)===JSON.stringify(sequence))??
          await launch(o,program,'zero',{sequence,prior:zeros.at(-1)?.result??cpu.result}))
      }
    }
    const records=zeros.flatMap(e=>JSON.parse(bound(e.result)).evidence.map(r=>JSON.parse(bound(r))))
    assert.deepEqual(records.map(r=>r.sample),ids)
    for(const row of records){
      assert.equal(Object.keys(row.norms).length,111)
      assert(row.full.calls.stem===6&&row.hd.calls.stem===3)
      assert(row.full.losses.length===5&&row.hd.losses.length===2)
    }
    if(action==='verify')return zeros.map(e=>e.result)
    const first=ready.firstSample
    assert(ids.includes(first))
    const pair=success('pair')??await launch(o,program,'pair',{sequence:[first],prior:zeros.at(-1).result})
    const restore=success('restore',t=>t.parent.sha256===pair.commit.sha256)??await launch(o,program,'restore',{parent:pair.commit,prior:pair.result})
    assert(restore.start===1&&restore.end===1&&!restore.D&&!restore.G)
    const applied=JSON.parse(bound(pair.result))
    assert.deepEqual(applied.initial,ready.initial)
    assert.deepEqual(applied.fixed,JSON.parse(bound(restore.result)).fixed)
    assert(applied.initial.every((value,i)=>value!==applied.fixed.state[i]))
    const proof={program,order:o.anchor.sha256,cpu:cpu.result,zero:zeros.map(e=>e.result),
      engineering:checks,pair:pair.commit,restore:restore.result,trainingGranted:false}
    const proofFile=root+'/versions/'+program.sha256+'-qualification.json'
    if(!exists(proofFile))o.publish(proofFile,proof)
    assert.deepEqual(order().read(proofFile),proof)
    if(action==='qualify')return ref(proofFile)
    const hostDir=root+'/supervision'
    dir(hostDir)
    const serviceId=randomUUID(),started=now()
    const opening=o.publish(hostDir+'/'+serviceId+'-open.json',{
      id:serviceId,pid:process.pid,started,action,order:o.anchor,qualification:ref(proofFile),
      program,controller:ref('scripts/lib/native-stage0-joint-v31.mjs'),
      components:['native-stage0-joint-continuation-v31','native-stage0-joint-observation-v31','native-stage0-formal-review'].map(x=>ref('scripts/lib/'+x+'.mjs'))})
    const frozen=order().read(opening.path)
    const verify=()=>{bound(frozen.controller);for(const f of frozen.components)bound(f)}
    verify()
    try{
      const final=await continueFormal(o,program,ref(proofFile),{limit:e=>retry(o,e).maximum,launch:(p,b)=>{verify();return launch(o,program,p,b)},history:()=>readHistory(o),free,usage})
      o.publish(hostDir+'/'+serviceId+'-close.json',{opening,finished:now(),final})
      return final
    }catch(e){
      o.publish(hostDir+'/'+serviceId+'-close.json',{opening,finished:now(),error:String(e.stack).slice(0,2300)})
      throw e
    }
  }finally{db.close()}
}
