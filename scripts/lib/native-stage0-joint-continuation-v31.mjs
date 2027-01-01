// Invoked only by the existing Stage0 service with retained exclusive ownership.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import {ref,bound,now,order} from './native-stage0-order-v31.mjs'
import {observations,observeOne} from './native-stage0-joint-observation-v31.mjs'
import {setTimeout as sleep} from 'node:timers/promises'
import {safe} from './world-initialized-evolution.mjs'

const exists=p=>fs.existsSync(safe(p))
const load=r=>JSON.parse(bound(r))
const folder=(o,id)=>o.cfg.root+'/jobs/'+id
const prior=(o,s)=>{
  bound(s)
  return o.read(s.path)
}

export function checkChain(o,history,program,sequence){
  let step=0,parent=null
  const logical=[]
  for(const e of history){
    if(!e.ok||!['initial','formal'].includes(e.phase))continue
    assert(e.cleanup&&e.commit&&e.start===step)
    const saved=prior(o,e.commit),t=prior(o,e.ticket)
    assert.equal(t.program.sha256,program.sha256)
    assert.equal(saved.job,e.id)
    assert.equal(saved.kind,'formal')
    assert.deepEqual(saved.ticket,e.ticket)
    assert.deepEqual(saved.parent,parent)
    assert.deepEqual(t.parent,parent)
    assert.equal(saved.step,e.end)
    assert.equal(saved.state.path,folder(o,e.id)+'/state.pt')
    assert.equal(t.pairs,e.end-step)
    assert.equal(e.D,t.pairs)
    assert.equal(e.G,t.pairs)
    assert.equal(e.Dfrozen+e.Gfrozen,0)
    if(t.phase==='initial'){
      assert.equal(parent,null)
      assert.equal(t.pairs,0)
    }else{
      assert(parent&&t.pairs>0&&step%24+t.pairs<=24&&e.end<=1152)
      assert.deepEqual(t.sequence,sequence.slice(step,e.end))
    }
    step=e.end
    parent=e.commit
    if(step&&step%24===0)logical.push({step,parent})
  }
  if(parent)bound(prior(o,parent).state)
  return {step,parent,logical}
}

export function physicalSize(cfg,entries,step){
  assert(step>=0&&step<1152&&Number.isInteger(step))
  const times=entries.filter(e=>e.ok&&e.phase==='formal').map(e=>e.elapsedMs/(e.end-e.start))
  const measured=entries.filter(e=>e.ok&&['zero','pair','restore','calibrate'].includes(e.phase))
  const pair=measured.filter(e=>e.phase!=='restore').map(e=>e.elapsedMs/Math.max(1,load(e.result).evidence.length))
  const loadTime=measured.filter(e=>e.phase==='restore').map(e=>e.elapsedMs)
  assert(pair.length&&loadTime.length)
  const reserve=Math.max(...loadTime)*2+6000
  const estimate=Math.max(...(times.length?times.slice(-8):pair))*1.2
  const size=cfg.math.physical.find(n=>n<=24-step%24&&n*estimate+reserve<=840000)
  assert(size,'single sample and measured safe close do not fit')
  return {size,estimate,reserve,basis:'observed duration with 20% schedule margin and twice the independent reload duration, not a hard bound'}
}

function receipt(o,path,body){
  if(!exists(path))o.publish(path,body)
  assert.deepEqual(order().read(path),body)
  return ref(path)
}

// Resolve only structurally empty native windows. Never consult the target, losses or validation split.
export function executableWindows(records,sequence){
  assert.equal(sequence.length,1152)
  const byId=new Map(),schedule=[]
  for(const r of records){
    if(!byId.has(r.sid))byId.set(r.sid,[])
    const same=byId.get(r.sid)
    assert(r.epoch===same.length+1&&!same.some(v=>v.key===r.key))
    for(const v of [r.valid,r.support,r.intersection])assert(Number.isInteger(v)&&v>=0&&v<=128**2)
    same.push(r)
  }
  assert.equal(byId.size,48)
  const used=new Map()
  for(const [index,sid] of sequence.entries()){
    const candidates=byId.get(sid),epoch=Math.floor(index/48)+1
    assert(candidates&&candidates.length>=24)
    const r=candidates[epoch-1]
    assert.equal(r.sid,sid)
    let selected=r
    if(!r.valid||!r.support){
      const replacements=candidates.slice(24).filter(c=>c.role===r.role&&c.support&&c.valid&&c.intersection&&!used.has(sid+'/'+c.key))
      assert(replacements.length,'no unused same-class eligible window: '+sid)
      selected=replacements[0]
      assert(index>=168,'would change an already committed window')
    }
    const unique=sid+'/'+selected.key
    assert(!used.has(unique))
    used.set(unique,true)
    schedule.push({pair:index+1,epoch,sample:sid,original:r.key,key:selected.key,role:r.role,
      valid:selected.valid,support:selected.support,x:selected.x,y:selected.y,focus:r===selected?null:selected.key})
  }
  return schedule
}
export function windowSpan(cfg,plan,step,maximum){
  const head=plan[step]
  assert(head&&head.pair===step+1&&step<1152)
  const boundary=Math.min(maximum,24-step%24)
  let count=1
  if(head.focus===null)while(count<boundary&&plan[step+count].focus===null)count++
  const size=cfg.math.physical.find(k=>k<=count)
  assert(size&&size<=boundary)
  return {size,focus:head.focus}
}

function validateExecutedWindows(all,plan){
  for(const e of all){
    if(!e.ok||e.phase!=='formal')continue
    const r=load(e.result)
    assert.equal(r.evidence.length,e.end-e.start)
    for(const [i,v] of r.evidence.entries()){
      const {sample,window}=load(v),expected=plan[e.start+i]
      assert.equal(expected.sample,sample)
      assert.equal(window.sampleId,sample)
      assert.equal(window.instance,expected.key)
      assert.equal(window.role,expected.role)
      assert.equal(window.left,expected.x)
      assert.equal(window.top,expected.y)
      assert.equal(window.valid,expected.valid)
      assert.equal(window.support,expected.support)
    }
  }
}

export async function continueFormal(o,program,proofRef,api){
  const {launch,history,free,usage}=api
  const {cfg}=o,root=cfg.root
  const proof=prior(o,proofRef)
  assert.deepEqual(proof.program,program)
  assert.equal(proof.trainingGranted,false)
  const first=load(proof.cpu)
  assert(first.forwardCount===0&&first.params&&first.shape.parameters===2243119)
  const rows=proof.zero.flatMap(v=>load(v).evidence.map(load))
  assert.deepEqual(rows.map(x=>x.sample),load(cfg.source.trainMembership).sampleIds)
  const q=prior(o,proof.pair)
  assert(q.kind==='qualification'&&q.step===1&&q.cleanup)
  const check=load(proof.restore)
  assert.deepEqual(check.parent,proof.pair)
  assert.deepEqual(check.fixed,load(q.result).fixed)
  const pair=history().find(e=>e.commit?.sha256===proof.pair.sha256)
  assert(pair.ok&&pair.D===1&&pair.G===1&&pair.cleanup&&pair.Dfrozen+pair.Gfrozen===0)
  const version=prior(o,program)
  for(const ref of version.files)bound(ref)
  const admission=receipt(o,root+'/versions/'+program.sha256+'-formal.json',
    {order:o.anchor.sha256,program,qualification:proofRef,trainingGranted:true,initialSeed:cfg.math.initialSeed,
    parent:null,only:'Stage0 full and native patches',maxPairs:1152,successors:'same-purpose committed physical checkpoint only',
    noSelection:true,rights:{release:false,advance:false,closedSplits:false},limits:cfg.limits})
  const find=(phase,n)=>history().find(e=>e.ok&&e.phase===phase&&e.end===n)
  const run=(phase,params)=>launch(phase,{admission,...params})
  const init=find('initial',0)??await run('initial',{prior:proof.restore})
  const zero=load(init.result)
  assert.deepEqual(zero.initial,first.initial)
  assert.equal(zero.sequence.length,1152)
  for(let i=0;i<24;i++)assert.deepEqual(zero.sequence.slice(48*i,48*i+48).sort(),[...first.trainOrder].sort())
  const windowLedger=ref(root+'/versions/window-eligibility-170.json')
  const index=prior(o,windowLedger)
  assert.deepEqual(index.order,o.anchor)
  const facts=prior(o,index.scan)
  assert(facts.ownership.cleanupConfirmed&&facts.ownership.guardReleaseConfirmed&&facts.status===0)
  const plan=executableWindows(facts.result.records,zero.sequence)
  assert.deepEqual(plan,index.windows)
  const audit=async(n,parent)=>{
    const out=root+'/review-'+n+'.json'
    if(exists(out)){
      const r=o.read(out)
      assert.deepEqual(r.commit,parent)
      return ref(out)
    }
    if(n===1152&&!find('reload',n))await run('reload',{parent})
    const job=find('review',n)??await run('review',{parent})
    const {evaluateV31Review}=await import('./native-stage0-formal-review.mjs')
    const result=await evaluateV31Review(job.id)
    return receipt(o,out,{commit:parent,source:job.result,review:result})
  }
  let drawing=null
  for(;;){
    const all=history()
    const {step,parent,logical}=checkChain(o,all,program,zero.sequence)
    validateExecutedWindows(all,plan)
    const due=logical.find(x=>[576,1152].includes(x.step)&&!exists(root+'/review-'+x.step+'.json'))
    if(due)await audit(due.step,due.parent)
    // Each drawing is independent of the trainer's lock, GPU and update budget.
    const queue=observations(o)
    const missing=logical.filter(x=>!queue.some(y=>y.t.start===x.step&&y.e?.ok))
    const pending=missing.filter(x=>!queue.some(y=>y.t.start===x.step&&(!y.e||y.t.observer.sha256===ref('ml/ai-painter/scripts/native_stage0_joint_observer.py').sha256&&y.e.process?.code!==76)))
    const finished=step===1152
    const last=all.filter(e=>e.ok&&e.phase==='formal').at(-1)
    const expired=finished&&now()>=last.issued+last.elapsedMs+7200000
    if(pending.length&&!expired&&!drawing){
      const load=finished?0:Math.max(4*2**30,...all.map(e=>e.loadDrop))
      const next=320*2**20
      const prep={until:all.at(-1).until,load,next,capacity:all.at(-1).capacity,
        committed:usage(root)+next,free:free(root),cpu:all.reduce((s,e)=>s+e.cpu,0)+1680+queue.reduce((s,e)=>s+(e.e?.cpu??120),0)}
      drawing=observeOne(o,program,pending.at(-1),prep).catch(error=>{
        fs.appendFileSync(safe(root+'/observation-deferred.jsonl'),JSON.stringify({at:now(),step:pending.at(-1).step,reason:error.message.slice(0,220)})+'\n')
      }).finally(()=>{drawing=null})
    }
    if(finished){
      const review=await audit(step,parent)
      if(!expired&&drawing){
        const actual=await drawing
        if(!actual)await sleep(15000)
        continue
      }
      const result={order:o.anchor.sha256,program,step,parent,review,qualityPassed:prior(o,review).review.qualityPassed,
        trainingComplete:true,stageAdvanceAllowed:false,release:false,missing:missing.map(x=>x.step)}
      return receipt(o,root+'/final.json',result)
    }
    const schedule=physicalSize(cfg,all,step)
    const previous=all.filter(e=>e.phase==='formal').at(-1)
    if(previous&&!previous.ok){
      const cap=api.limit(previous)
      if(cap){schedule.size=cfg.math.physical.find(n=>n<=cap&&n<=schedule.size);assert(schedule.size)}
    }
    const limit=schedule.size
    const {size,focus}=windowSpan(cfg,plan,step,limit)
    // Only the present job is capped by its remaining logical tail.
    const nextLimit=cfg.math.physical.find(n=>n*schedule.estimate+schedule.reserve<=840000)
    assert(nextLimit)
    let predicted=1
    for(let cursor=step+size;cursor<1152;){
      const span=windowSpan(cfg,plan,cursor,nextLimit)
      cursor+=span.size
      predicted++
    }
    Object.assign(schedule,{size,windowLedger,predicted,focus,nextLimit})
    const sequence=zero.sequence.slice(step,step+schedule.size)
    assert.equal(sequence.length,schedule.size)
    assert(usage(root)<cfg.limits.storageMiB.maximum*2**20)
    const active=await run('formal',{parent,sequence,schedule,focus})
    if(!active.ok){
      assert(active.cleanup&&active.start===step&&active.end===step&&!active.commit)
      continue
    }
    assert.equal(active.end,step+schedule.size)
  }
}
