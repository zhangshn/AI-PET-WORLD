// V32 branch of run-native-stage0-formal-training. A single controller owns
// qualification, reservations and publication. The worker never signs a result.
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import {correction,exclusive,inheritance,now,ref,bound,sha} from './native-stage0-order-v32.mjs'
import {observeOne,observations} from './native-stage0-joint-observation-v31.mjs'
import {actualCost,measuredBlocks} from './native-stage0-joint-v31.mjs'
import {entryChecks,monitor} from './native-stage0-engineering-v32.mjs'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {evaluateV32Review} from './native-stage0-formal-review.mjs'
import {safe,ROOT} from './world-initialized-evolution.mjs'

const MiB=2**20,GiB=2**30,worker='ml/ai-painter/scripts/native_stage0_joint_worker.py'
const controller='scripts/lib/native-stage0-joint-v32.mjs'
const exists=f=>fs.existsSync(safe(f))
const load=r=>JSON.parse(bound(r))
const sum=(rows,k)=>rows.reduce((s,t)=>s+(t[k]??0),0)
const read=(o,r)=>{bound(r);return o.read(r.path)}
const list=dir=>fs.readdirSync(safe(dir))
const same=(a,b)=>a.sha256===b.sha256
function receipt(o,file,body){
  if(!exists(file))o.publish(file,body)
  const binding=ref(file)
  assert.deepEqual(inheritance().read(file),body)
  return binding
}

function preparation(o){
  const root=o.cfg.root
  const path=root+'/preparation/'
  const jobs=list(path.slice(0,-1)).map(id=>{
    const terminal=ref(path+id+'/terminal.json')
    const t=read(o,terminal)
    assert(t.id===id&&t.cleanup&&t.ownership.cleanupConfirmed&&t.ownership.guardReleaseConfirmed)
    assert.deepEqual(t.ticket,ref(path+id+'/ticket.json'))
    assert.equal(read(o,t.ticket).run,o.cfg.runId)
    return {...t,terminal}
  }).sort((a,b)=>a.issued-b.issued)
  assert.equal(jobs[0].issued,o.history.budget.first)
  for(const h of o.history.prior)assert.deepEqual(jobs.find(t=>t.id===h.id).terminal,h.terminal)
  const filename=list(root).filter(f=>/^status-[0-9]{13}\.json$/.test(f)).sort().at(-1)
  const status=ref(root+'/'+filename),s=read(o,status)
  assert(s.run===o.cfg.runId&&s.summary.ready&&s.handover===o.handover.sha256)
  assert.deepEqual(s.history,jobs.map(j=>j.terminal))
  const corrected=correction(o)
  assert(corrected.receipt)
  const find=r=>jobs.find(j=>same(j.terminal,r))
  const calibration=find(s.gradient),ticket=read(o,calibration.ticket)
  assert.deepEqual(ticket.correction,corrected.receipt)
  assert.deepEqual(ticket.args.slice(1,3),[s.plan,s.verification])
  const [,, ,zero,weights]=ticket.args
  assert.equal(zero.sha256,s.zero)
  bound(zero)
  const cases=calibration.result.summary.cases
  assert.deepEqual(cases.map(c=>c.count),[1,2,3])
  for(const c of cases){
    const d=load(c.evidence)
    assert(d.comparison.maxReductionError===0&&d.comparison.maxInputError===0)
    assert(c.count===1||d.comparison.primaryChange>0)
    assert(d.windows.length===c.count&&d.windows.every(w=>w.gradient&&w.retained&&w.descent))
    bound(c.checkpoint)
  }
  const recovery=jobs.findLast(t=>t.result?.summary?.discardedD===1)
  const replay=read(o,recovery.ticket)
  assert.deepEqual(replay.args[5],s.gradient)
  assert.deepEqual(replay.args[4],weights)
  assert.deepEqual(replay.correction,ticket.correction)
  const test=recovery.result.summary
  assert(test.formalPairs===0&&test.engineeringPairs===1&&recovery.D===2&&recovery.G===1)
  bound(test.checkpoint)
  const audit=load(s.verification),plan=load(s.plan)
  assert.deepEqual(audit.plan,s.plan)
  assert(plan.coverageReady&&audit.ready&&plan.rows.length===1152&&audit.positions===1152)
  assert.deepEqual(plan.prior,corrected.source.sourceRelease)
  for(const name of o.cfg.math.heads){
    const v=audit.roles[name]
    assert(v.qualifiedMaps===48&&v.raw===48&&v.passes&&v.maxAbsent<=2&&Math.min(...v.perEpoch)>=16)
    assert(Object.values(v.slots).every(h=>h.covered>=8&&h.gap<=2))
  }
  for(const id of [2,36,38])assert(audit.priority[id].passes)
  const seq=plan.rows.map(r=>r.fullId)
  const ids=load(corrected.source.trainMembership).sampleIds
  for(let i=0;i<1152;i+=48)assert.deepEqual(seq.slice(i,i+48).sort(),[...ids].sort())
  const windows=plan.rows.map(()=>[])
  for(const v of audit.windows)windows[v.step-1].push(v)
  assert.deepEqual(test.committedTokens,windows.slice(0,2).flatMap(x=>x.map(v=>v.token)))
  assert.equal(new Set(audit.windows.map(v=>v.token)).size,audit.windows.length)
  const baseline={cpu:sum(jobs,'cpu'),frozen:sum(jobs,'frozen'),gpu:jobs.filter(t=>t.gpu).length,D:sum(jobs,'D'),G:sum(jobs,'G'),
    first:jobs[0].issued,rate:Math.max(...jobs.filter(t=>t.gpu).flatMap(t=>t.result?.summary?.secondsPerPair??[]),jobs.at(-1).budget.rate),
    ...Object.fromEntries(['until','coreSeconds','capacityMiB'].map(k=>[k,Math.max(...jobs.map(j=>j.budget?.[k]??0))]))}
  const files=new Set([worker,controller,'ml/ai-painter/scripts/native_stage0_joint_observer.py','scripts/lib/native-stage0-joint-observation-v31.mjs','scripts/run-native-stage0-formal-training.mjs',
    'scripts/windows/ai-painter-owned-worker-owner.cs',
    ...['native-stage0-order-v32','native-stage0-engineering-v32','native-stage0-joint-v31','native-stage0-formal-review',
        'native-stage0-formal-service','ai-painter-owned-worker-native-v1','ai-painter-owned-worker-v1'].map(x=>'scripts/lib/'+x+'.mjs'),
    ...['native_stage0_formal_worker','native_stage0_map164_diagnostic','decode1_entry_weight_quality_review_v1',
        'painter_stage4_decode1_entry_weight_lifecycle_v1','check_stage4_mvp_structured_object_v18_cpu_acceptance'].map(x=>'ml/ai-painter/scripts/'+x+'.py'),
    ...ticket.files.map(r=>r.path)])
  const base='ml/ai-painter/src/ai_painter/'
  for(const file of fs.readdirSync(base,{recursive:true}))if(file.endsWith('.py'))files.add(base+file.replaceAll('\\','/'))
  for(const f of ticket.files)bound(f)
  const body={schema:'native-stage0-v32-frozen-program-1',order:o.anchor.sha256,amendment:o.amendment,handover:o.handover,
    correction:corrected.receipt,status,zero,weights,recovery:recovery.terminal,schedule:s.plan,audit:s.verification,
    math:o.cfg.math,limits:o.cfg.limits,baseline,files:[...files].sort().map(ref),interpreter:o.cfg.source.interpreter,
    node:{path:process.execPath,sha256:sha(fs.readFileSync(process.execPath))}}
  const identity=sha(JSON.stringify(body))
  const program=receipt(o,root+'/versions/'+identity+'.json',{identity,...body})
  return {program,body,seq,windows,ids}
}


function withObserverCost(o,c){
  const rows=observations(o)
  for(const {t,e} of rows){
    assert.deepEqual(t.program,c.program)
    assert.deepEqual(t.handover,o.handover)
    assert.equal(t.cores,1)
    assert(!t.gpu&&t.reserve.cpu===120&&!t.pairs)
    if(e)assert(e.cleanup&&e.ticket.sha256===ref(t.dir+'/ticket.json').sha256&&e.cpu<=120)
  }
  const b=c.body.baseline
  return {...b,cpu:b.cpu+rows.reduce((total,x)=>total+(x.e?.cpu??x.t.reserve.cpu),0)}
}

function queueDrawing(o,c,jobs,step,parent,admission){
  if(c.graphics||exists(o.cfg.root+'/cancel'))return
  const b=jobs.at(-1),root=o.cfg.root
  const disk=fs.statfsSync(root)
  const base=withObserverCost(o,c)
  const preparation={load:4*GiB,until:b.until,coreSeconds:b.coreSeconds,capacity:b.capacity,
    committed:measuredBlocks(root)+320*MiB,free:disk.bavail*disk.bsize,next:320*MiB,cpu:base.cpu+sum(jobs,'cpu')+1680}
  const node={step,parent,admission,correction:c.body.correction}
  c.graphics=observeOne(o,c.program,node,preparation).catch(error=>{
    console.error(JSON.stringify({phase:'observe',step,error:String(error.message).slice(-250)}))
  }).finally(()=>{c.graphics=null})
}

export function segmentSize(math,step,maximum){
  assert(Number.isInteger(step)&&step>=0&&step<1152)
  const n=math.physical.find(k=>k<=maximum&&k<=24-step%24)
  assert(n>0&&n+step<=1152)
  return n
}

const bucket=phase=>phase==='formal'?'formal':['observe','review','reload'].includes(phase)?'review':'qualification'

export function allowance(lim,base,jobs,phase,step,n,wall,used){
  const gpu=phase!=='cpu'&&phase!=='observe',group=bucket(phase),updates=['formal','pair'].includes(phase)?n:0
  if(phase==='formal')assert(step>=0&&n>0&&step+n<=1152&&step%24+n<=24)
  const cost={cpu:sum(jobs,'cpu')+base.cpu,gpu:jobs.filter(x=>x.gpu).length+base.gpu}
  assert(cost.gpu+Number(gpu)<=lim.totalJobs)
  for(const name of Object.keys(lim.jobs)){
    const part=jobs.filter(t=>t.bucket===name)
    const eng=name==='engineering'
    const issue=name===group||name==='loss'&&phase==='formal'
    assert(part.filter(t=>t.gpu).length+(eng?base.gpu:0)+Number(issue&&gpu)<=lim.jobs[name],name+' job limit')
    if(name in lim.updatesPerNet)for(const k of ['D','G']){
      const spent=sum(part,k)+(eng?base[k]:0)
      assert(spent+(issue?updates:0)<=lim.updatesPerNet[name],name+' update limit')
      assert(sum(jobs,k)+base[k]+updates<=lim.totalPerNet)
    }
  }
  const trained=jobs.filter(t=>t.phase==='formal'&&t.ok)
  const observed=trained.slice(-8).map(t=>t.elapsedMs/1000/(t.end-t.start))
  const rate=Math.max(base.rate,...observed,...jobs.filter(t=>t.phase==='zero'&&t.ok).map(t=>t.elapsedMs/1000/(t.sampleCount??6)))
  const remaining=1152-(trained.at(-1)?.end??0)
  const size=lim.physicalSeconds
  const physical=[24,12,8,6,4,3,2,1].find(k=>k*rate*lim.margin+65<=size)??1
  const pending=Math.ceil(remaining/physical)
  const seconds=Math.ceil(lim.margin*(wall/1000+remaining*rate+pending*90+size*16+49*180))
  const first=base.first+lim.initialSeconds*1000,inc=lim.extendSeconds*1000
  const until=Math.max(base.until,...jobs.map(j=>j.until),first+inc*Math.ceil((now()+seconds*1000-first)/inc))
  const coreSeconds=Math.max(base.coreSeconds,...jobs.map(j=>j.coreSeconds),Math.ceil(cost.cpu+seconds*2))
  const bytes=(phase==='observe'?128:320)*MiB
  const required=used+Math.ceil(lim.margin*(bytes+(pending*80+49*12+1024)*MiB))
  const capacity=Math.max(base.capacityMiB,...jobs.map(t=>t.capacity/MiB),lim.initialMiB+
    lim.extendMiB*Math.ceil((required/MiB-lim.initialMiB)/lim.extendMiB))*MiB
  assert(capacity<=lim.maximumMiB*MiB&&required<=capacity,'storage limit')
  const reserve={cpu:wall/500,cores:2,bytes,updates}
  assert(cost.cpu+reserve.cpu<=coreSeconds&&until>=now()+wall+6000)
  return {gpu,group,cost,rate,physical,seconds,until,coreSeconds,capacity,required,used,reserve,step}
}

// The zero-update scan advances its input offset but never the inherited model.
export function verifyCursors(t,r){
  if(t.phase==='zero'){
    assert(Number.isSafeInteger(t.start)&&t.start>=0&&t.sequence.length>0&&t.start+t.sequence.length<=48)
    assert.deepEqual([t.pairs,r.start,r.end,r.evidence.length],[0,0,0,t.sequence.length])
  }else assert.deepEqual([r.start,r.end],[t.start,t.start+t.pairs])
}

function checkEvidence(context,t,result){
  const {windows,seq}=context
  if(!['formal','pair','zero'].includes(t.phase))return null
  assert.equal(result.evidence.length,t.sequence.length)
  const records=[]
  for(const [index,r] of result.evidence.entries()){
    assert.equal(r.path,t.dir+'/'+String(index).padStart(3,'0')+'.json')
    const v=load(r),position=t.start+index
    assert.equal(v.sample,seq[position])
    assert(Number.isFinite(v.d)&&Number.isFinite(v.g))
    assert.equal(Object.keys(v.norms).length,113)
    assert(v.full.calls.stem>=6&&v.full.losses.length===5)
    const expected=windows[position]
    assert.equal(v.windows.length,expected.length)
    for(const [i,w] of v.windows.entries()){
      const a=expected[i],m=w.meta
      assert.deepEqual([m.token,m.step,m.ordinal,m.slot,m.instance,m.role,m.core,m.boundary],
        [a.token,position+1,i,a.slot,a.key,a.role,a.core,a.boundary])
      assert(w.loss.calls.stem>=3&&w.loss.losses.length===2&&w.weight===1/expected.length)
      const z=w.independent.structure
      assert(Number.isFinite(z.norm)&&Number.isFinite(z.after.total)&&Number.isFinite(z.before.total))
      assert.equal(w.gradient,z.norm>0&&['typed','detail','encoder'].some(key=>z.arrivals[key]>0))
      assert.equal(w.retained,w.gradient&&z.after.total>0)
      if(t.phase!=='zero'){
        assert(Number.isFinite(z.motion.total))
        assert.equal(w.descent,w.gradient&&z.motion.total<0)
      }
      records.push({step:m.step,ordinal:i,slot:a.slot,key:a.key,role:a.role,token:a.token,
        gradient:w.gradient,retained:w.retained,descent:w.descent})
    }
  }
  return records
}

function settle(o,c,t,ownership){
  const d=t.dir,ticket=ref(d+'/ticket.json'),close=read(o,ownership)
  assert.deepEqual(read(o,ticket),t)
  const proof=close.ownership
  assert(proof.cleanupConfirmed&&proof.guardReleaseConfirmed&&proof.proof.activeProcessesAfterCleanup===0,'unconfirmed cleanup')
  const cost=actualCost(t,list(d),name=>load(ref(d+'/'+name)))
  const b=read(o,t.budget)
  assert.deepEqual(b.reserve,t.reserve)
  let failure=close.error,commit=null,result=null,windows=null
  if(!failure)try{
    assert.equal(proof.proof.exitCode,0)
    assert.equal(close.result.path,d+'/result.json')
    const r=load(close.result)
    assert.deepEqual([r.id,r.phase,r.ticket,r.program,r.parent,r.budget],[t.id,t.phase,ticket.sha256,t.program,t.parent,t.budget])
    verifyCursors(t,r)
    assert(r.job.cpuAffinityCount===2&&r.job.maxCommittedBytes===8*GiB&&r.job.peakCommittedBytes<8*GiB)
    assert(r.cpu<=t.reserve.cpu&&Number.isFinite(r.cpu))
    for(const k of ['D','G'])assert(cost[k+'confirmed']===t.pairs&&!cost[k+'frozen'])
    windows=checkEvidence(c,t,r)
    if(['formal','initial','pair'].includes(t.phase)){
      assert.equal(r.state.path,d+'/state.pt')
      bound(r.state)
      commit=receipt(o,d+'/commit.json',{state:r.state,step:r.end,job:t.id,kind:t.phase==='pair'?'qualification':'formal',
        parent:t.parent,cleanup:true,program:t.program,initFrom:c.body.zero,result:close.result,owner:ownership,ticket,
        windowCursor:c.windows.slice(0,r.end).reduce((n,v)=>n+v.length,0),windows})
    }
    result=close.result
  }catch(e){failure=String(e.stack).slice(0,1300)}
  if(!commit)assert(!exists(d+'/commit.json'))
  const ok=!failure,elapsedMs=close.elapsedMs
  const record={id:t.id,phase:t.phase,program:t.program,sampleCount:t.sequence.length,issued:t.issued,elapsedMs,budget:t.budget,ownership,ticket,
    gpu:t.gpu,cleanup:true,ok,error:failure??null,bucket:!ok&&t.phase==='formal'?'loss':b.group,...cost,
    start:t.start,end:ok?t.start+t.pairs:t.start,commit,result,actualCpu:result?load(result).cpu:null,
    cpu:result?Math.max(load(result).cpu,2*elapsedMs/1000):t.reserve.cpu,frozen:result?0:t.reserve.cpu,
    capacity:b.capacity,coreSeconds:b.coreSeconds,until:b.until,storage:measuredBlocks(d)}
  receipt(o,d+'/terminal.json',record)
  return record
}

function history(o,c){
  const jobs=[],base=o.cfg.root+'/jobs'
  fs.mkdirSync(safe(base),{recursive:true})
  for(const id of list(base)){
    assert(/^[a-f0-9-]{36}$/.test(id))
    const dir=base+'/'+id
    if(!exists(dir+'/ticket.json')){
      assert(!list(dir).some(x=>x!=='budget.json'),'unresolved job directory')
      continue
    }
    const ticket=ref(dir+'/ticket.json'),t=read(o,ticket)
    assert.equal(t.id,id)
    assert.equal(t.dir,dir)
    assert.deepEqual(t.order,o.anchor)
    const terminal=dir+'/terminal.json'
    if(!exists(terminal)){
      assert.deepEqual(t.program,c.program)
      settle(o,c,t,ref(dir+'/ownership.json'))
    }
    const e=o.read(terminal)
    assert.deepEqual(e.ticket,ticket)
    assert(e.cleanup&&e.id===id)
    if(e.commit){
      const seal=read(o,e.commit)
      assert.deepEqual(seal.ticket,ticket)
      assert.deepEqual(seal.result,e.result)
      assert.deepEqual(seal.program,t.program)
      if(seal.kind==='formal')assert.deepEqual(seal.program,c.program)
      assert.equal(seal.step,e.end)
    }
    jobs.push(e)
  }
  return jobs.sort((x,y)=>x.issued-y.issued)
}

async function launch(o,c,jobs,phase,{start=0,n=0,parent=null,prior=null,admission=null}={}){
  const {cfg}=o,root=cfg.root,wall=phase==='cpu'?300000:cfg.limits.physicalSeconds*1000
  const gpu=phase!=='cpu'&&phase!=='observe'
  const id=randomUUID(),dir=root+'/jobs/'+id
  const checks=await entryChecks(cfg,gpu,phase)
  const b=allowance(cfg.limits,withObserverCost(o,c),jobs,phase,start,n,wall,measuredBlocks(root))
  const free=()=>{const v=fs.statfsSync(root);return v.bavail*v.bsize}
  if(free()<2*GiB+b.required-b.used){
    await delay(cfg.limits.safety.waitSeconds*1000)
    return launch(o,c,jobs,phase,{start,n,parent,prior,admission})
  }
  assert(!exists(root+'/cancel'))
  assert.deepEqual(ref(o.handover.path),o.handover)
  assert.deepEqual(read(o,c.program),{identity:sha(JSON.stringify(c.body)),...c.body})
  for(const f of c.body.files)bound(f)
  if(parent)assert.equal(read(o,parent).step,start)
  if(phase==='formal'){
    assert(start+n<=1152&&start%24+n<=24&&cfg.math.physical.includes(n))
    assert.equal(read(o,admission).trainingGranted,true)
  }
  fs.mkdirSync(safe(dir))
  const budget=receipt(o,dir+'/budget.json',{id,order:o.anchor.sha256,...b})
  const issued=now(),deadline=issued+wall
  assert(deadline<b.until)
  const t={id,dir,phase,runId:cfg.runId,order:o.anchor,amendment:o.amendment,handover:o.handover,
    correction:c.body.correction,controller:ref(controller),runner:process.pid,program:c.program,admission,prior,parent,
    budget,reserve:b.reserve,issued,deadline,checks,gpu,start,pairs:b.reserve.updates,cores:phase==='observe'?1:2,
    sequence:c.seq.slice(start,start+n)}
  const ticket=receipt(o,dir+'/ticket.json',t)
  const env={...process.env,CUDA_VISIBLE_DEVICES:gpu?checks.at(-1).card.gpuId:'',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1',
    OPENBLAS_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1',PYTORCH_ALLOC_CONF:'max_split_size_mb:128'}
  delete env.PYTORCH_CUDA_ALLOC_CONF
  let ownership,error=null,result=null
  try{
    const poll=gpu?monitor(dir,checks.at(-1).card):null
    let at=0
    const response=await runOwnedWorker(cfg.source.interpreter.path,['-I','-B',worker,ticket.path,ticket.sha256],{
      cwd:ROOT,env,timeout:deadline-now(),abortReason:()=>{
        if(exists(root+'/cancel')||now()>=deadline-6000)return 'controlled stop'
        poll?.(false)
        if(performance.now()-at>1000){
          at=performance.now()
          if(os.freemem()<10*GiB||free()<2*GiB+t.reserve.bytes||measuredBlocks(dir)>t.reserve.bytes)return 'resource protection'
        }
        return null
      }})
    ownership=response.ownedReceipt
    poll?.(true)
    result=ref(dir+'/result.json')
    for(const f of c.body.files)bound(f)
  }catch(e){
    ownership??=e.ownedReceipt
    error=String(e.message).slice(0,450)+' '+String(e.stderr??'').slice(-2000)
  }
  const close=receipt(o,dir+'/ownership.json',{ownership:ownership??null,error,result,elapsedMs:now()-issued})
  const terminal=settle(o,c,t,close)
  jobs.push(terminal)
  console.log(JSON.stringify({at:new Date(),phase,id,start,end:terminal.end,ok:terminal.ok,error:terminal.error?.slice(-500)}))
  return terminal
}

async function execute(o,c,action){
  const jobs=history(o,c),root=o.cfg.root
  const current=e=>same(e.program,c.program)
  const transient=error=>/controlled stop|resource protection|timeout|memory guard|CUDA free memory|disk guard|out of memory|temperature|GPU free memory/i.test(error)
  const passed=(phase,start=0)=>jobs.find(e=>e.phase===phase&&e.start===start&&e.ok&&current(e))
  const prior=(phase,start)=>jobs.filter(e=>current(e)&&e.phase===phase&&e.start===start).at(-1)
  const run=async(phase,opts={})=>{
    const existing=passed(phase,opts.start)
    if(existing)return existing
    const result=await launch(o,c,jobs,phase,opts)
    if(!result.ok)throw Error(result.error)
    return result
  }
  const cpu=await run('cpu')
  const ready=load(cpu.result)
  assert.equal(ready.forwardCount,0)
  assert.deepEqual(ready.trainOrder,c.ids)
  assert(ready.cpu<300&&ready.resources.at(-1).wall<300)
  assert.equal(ready.firstSample,c.seq[0])
  if(action==='cpu')return cpu.result
  const zeros=[]
  for(let start=0;start<48;){
    let n=6,job=passed('zero',start)
    while(!job){
      const previous=prior('zero',start)
      if(previous&&!previous.ok){
        const size=read(o,previous.ticket).sequence.length
        if(!transient(previous.error)||size===1&&/timeout|controlled stop/i.test(previous.error))throw Error(previous.error)
        n=size===6?3:1
      }
      const row=await launch(o,c,jobs,'zero',{start,n,prior:zeros.at(-1)??cpu.result})
      if(row.ok)job=row
    }
    const t=read(o,job.ticket),result=load(job.result)
    assert.deepEqual(result.initial,ready.initial)
    assert.deepEqual(t.sequence,c.seq.slice(start,start+t.sequence.length))
    assert(t.sequence.length>0&&start+t.sequence.length<=48)
    checkEvidence(c,t,result)
    zeros.push(job.result)
    start+=t.sequence.length
  }
  const pair=await run('pair',{n:1,prior:zeros.at(-1)})
  const restore=await run('restore',{start:1,parent:pair.commit,prior:pair.result})
  const update=load(pair.result)
  assert.deepEqual(update.initial,ready.initial)
  assert.deepEqual(update.fixed,load(restore.result).fixed)
  assert(update.initial.every((v,i)=>v!==update.fixed.state[i]))
  assert(restore.start===1&&restore.end===1&&restore.D===0&&restore.G===0)
  const version=root+'/versions/'+c.program.sha256
  const qualification=receipt(o,version+'-qualification.json',{order:o.anchor,program:c.program,cpu:cpu.result,zeros,
    pair:pair.commit,restore:restore.result,zero:c.body.zero,correction:c.body.correction,trainingGranted:false})
  if(action==='qualify')return qualification
  assert.equal(action,'run')
  const admission=receipt(o,version+'-formal.json',{order:o.anchor.sha256,program:c.program,qualification,
    handover:o.handover,trainingGranted:true,maximumPairs:1152,limits:o.cfg.limits,advance:false,publish:false})
  const initial=await run('initial',{admission,prior:restore.result})
  const z=load(initial.result)
  assert.deepEqual(z.initial,ready.initial)
  assert.deepEqual(z.sequence,c.seq)
  let parent=initial.commit,step=0
  const seen=[]
  for(;;){
    const seal=read(o,parent)
    assert.equal(seal.step,step)
    assert.deepEqual(seal.program,c.program)
    assert.equal(seal.windowCursor,seen.length)
    if(step&&step%24===0){
      assert.deepEqual(seen.map(w=>w.token),c.windows.slice(0,step).flatMap(rows=>rows.map(v=>v.token)))
      const group=seen.filter(v=>v.step>step-24)
      const facts={step,parent,program:c.program,count:seen.length,windows:group,roles:{}}
      for(const role of o.cfg.math.heads){
        const rows=group.filter(v=>v.role===role)
        facts.roles[role]={windows:rows.length,gradient:rows.filter(w=>w.gradient).length,
          retained:rows.filter(w=>w.retained).length,descent:rows.filter(w=>w.descent).length}
        if(step%48===0){
          const epoch=seen.filter(w=>w.step>step-48&&w.role===role)
          assert(new Set(epoch.map(w=>w.slot)).size>=16)
          assert(epoch.some(w=>w.gradient&&w.retained&&w.descent),'sustained inactive structural supervision')
        }
      }
      receipt(o,version+'-checkpoint-'+step+'.json',facts)
      if(step===576||step===1152){
        const file=root+'/review-'+step+'.json'
        if(!exists(file)){
          if(step===1152)await run('reload',{start:step,parent,admission})
          const audit=await run('review',{start:step,parent,admission})
          const review=await evaluateV32Review(audit.id)
          receipt(o,file,{commit:parent,review})
        }
        assert.deepEqual(o.read(file).commit,parent)
      }
      queueDrawing(o,c,jobs,step,parent,admission)
      if(step===1152){
        const review=ref(root+'/review-1152.json')
        return receipt(o,root+'/final.json',{order:o.anchor.sha256,program:c.program,step,parent,trainingComplete:true,
          qualityPassed:read(o,review).review.qualityPassed,review,stageAdvance:false,publish:false})
      }
    }
    let formal=passed('formal',step)
    if(!formal){
      const lim=o.cfg.limits
      let n=allowance(lim,withObserverCost(o,c),jobs,'formal',step,1,lim.physicalSeconds*1000,measuredBlocks(root)).physical
      const last=prior('formal',step)
      if(last&&!last.ok){
        const old=read(o,last.ticket)
        assert.deepEqual(old.parent,parent)
        assert(transient(last.error)&&(old.pairs>1||!/timeout|controlled stop/i.test(last.error)),last.error)
        n=Math.min(n,Math.max(1,old.pairs-1))
      }
      n=segmentSize(o.cfg.math,step,n)
      formal=await launch(o,c,jobs,'formal',{start:step,n,parent,admission})
      if(!formal.ok)continue
    }
    const commit=read(o,formal.commit)
    assert.deepEqual(commit.parent,parent)
    assert(commit.step>step&&commit.step<=1152&&commit.kind==='formal')
    seen.push(...commit.windows)
    step=commit.step
    parent=formal.commit
  }
}
export async function jointCommand(action,args){
  assert(!args.length&&['cpu','qualify','run'].includes(action))
  return exclusive(async o=>{
    const c=preparation(o)
    try{return await execute(o,c,action)}
    finally{await c.graphics}
  })
}
