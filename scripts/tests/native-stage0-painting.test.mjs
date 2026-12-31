import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {canLoad,checked,entry,continuationPolicy as policy,previousPolicy,observerPolicyV3,observerPolicyV4,numericPolicy,policy as installedPolicy,framePolicy,sha,verifyImage,nextFrame,source,chain,
  observerBudget,observerDeadline,observerGate,observerRestart,verifyCommit,historicalAudit}
  from '../lib/native-stage0-painting.mjs'
import {imageRequest} from '../../src/server/ai-console/native-painting.mjs'

test('diagnostic uses a fixed read-only purpose with its own caps',()=>{
  const p=policy()
  assert.equal(p.device,'cpu')
  assert.equal(p.frames*p.pairs,1152)
  assert.deepEqual([p.grad,p.updates,p.review,p.release,p.selection,p.formalBudget],[false,0,false,false,false,false])
  assert.deepEqual([p.firstPair,p.normalJobs,p.replacementJobs,p.maximumJobs,p.totalWorkerCpuSeconds],[360,34,4,38,2280])
  assert.deepEqual([p.cpuSeconds,p.wallMs,p.jobBytes,p.threads,p.priority,p.outputCapBytes],[60,90000,1600*2**20,1,'idle',512*2**20])
  assert.equal(p.maximumJobs*p.cpuSeconds,p.totalWorkerCpuSeconds)
  assert.equal(p.normalJobs,(1152-p.firstPair)/p.pairs+1)
  assert.deepEqual(p.sample,previousPolicy().sample)
  assert(p.jobBytes>=p.calculation.priorCPUPeak+
    p.calculation.checkpointCopies*p.calculation.checkpointSize+p.calculation.activationReserveMiB*2**20)
  assert(p.frameCapBytes*p.frames+p.managementBytes<p.outputCapBytes)
  assert.equal(p.sample.id,'mvp64-slot164-objects-v5-20261020')
  assert.deepEqual(p.geometry,[256,192,23])
})
test('protect entry and next load even when current worker can fit',()=>{
  const p=policy()
  const drop=422957056,required=13*2**30+drop+p.jobBytes+p.controllerReserve
  assert(!canLoad(p,required-1,drop))
  assert(canLoad(p,required,drop))
  assert(!canLoad(p,required,undefined))
  assert(!canLoad(p,required,-1))
})
test('the retained initial checkpoint belongs to the original execution only',()=>{
  const p=policy()
  assert(entry(p,1).root!==p.runRoot)
  assert.equal(entry(p,2).root,previousPolicy().runRoot)
  assert.equal(entry(p,15).root,previousPolicy().runRoot)
  assert.equal(entry(p,16).root,p.runRoot)
  assert.equal(entry(p,48).dir,p.runRoot+'/segments/48')
  for(const bad of [0,-1,1.5,'1',49])assert.throws(()=>entry(p,bad))
  const source={path:import.meta.filename}
  const frames=[{pair:24,checkpoint:source},{pair:48,checkpoint:source},{pair:72,checkpoint:{path:import.meta.filename+'.absent'}}]
  assert.equal(nextFrame(frames,new Set()).pair,24)
  assert.equal(nextFrame(frames,new Set([48])).pair,24)
  assert.equal(nextFrame(frames,new Set([24,48])),undefined)
})
test('image access is exact, bounded and never accepts a filename',()=>{
  const ok={pair:'48',kind:'prediction',sha:'a'.repeat(64)}
  assert(imageRequest(ok))
  for(const pair of ['047','048','2.4e1','-24','1176','0','Infinity'])assert(!imageRequest({...ok,pair}))
  for(const kind of ['recovery.pt','../heat','image','__proto__'])assert(!imageRequest({...ok,kind}))
  assert(!imageRequest({...ok,sha:'bad'}))
  assert.throws(()=>checked({path:'wrong',sha256:ok.sha},import.meta.filename))
  assert.throws(()=>checked({path:import.meta.filename,sha256:ok.sha},import.meta.filename))
  const buf=Buffer.from('incomplete')
  assert.throws(()=>verifyImage(buf,sha(buf)))
})

const opening={startedAtUtc:'2026-12-30T00:00:00Z',runDeadlineUtc:'2026-12-30T18:00:00Z',forecast:{observedDropBytes:550000000}}
const started=Date.parse(opening.startedAtUtc),hour=3600000
test('a committed frame never needs the next segment heartbeat, even after termination',()=>{
  const p=policy(),terminal={runId:p.runId,atUtc:new Date(started+10*hour).toISOString()}
  const frames=[24,264,360,384,1152].map(pair=>({pair,checkpoint:{path:import.meta.filename}}))
  const input={opening,now:started+9*hour,availableDisk:3*2**30,used:0,free:16*2**30}
  const spent=new Set()
  assert.equal(observerGate(p,input).ok,true)
  for(const pair of [360,384]){
    assert.equal(nextFrame(frames,spent,p.firstPair).pair,pair)
    spent.add(pair)
  }
  assert.equal(nextFrame(frames,spent,p.firstPair).pair,1152)
  const after={...input,terminal,now:started+11*hour}
  assert.equal(observerGate(p,after).ok,true)
  assert.equal(observerDeadline(p,opening,terminal),started+12*hour)
  assert.equal(observerDeadline(p,opening,null),started+20*hour)
  assert.equal(observerGate(p,{...after,now:started+12*hour-p.wallMs+1}).expired,true)
  assert.equal(observerGate(p,{...after,stopped:true}).ok,false)
  assert.throws(()=>observerDeadline(p,opening,{...terminal,runId:'other'}))
})
test('resource deferral protects the next load and storage, then clears with no job charge',()=>{
  const p=policy()
  const input={opening,now:started+hour,availableDisk:3*2**30,used:0,free:16*2**30,loadDrop:650000000}
  const required=13*2**30+p.workingSetCap+p.controllerReserve+input.loadDrop
  assert.match(observerGate(p,{...input,free:required-1}).reason,/主机尚缺/)
  assert.match(observerGate(p,{...input,loadRequired:required,free:required}).reason,/主机尚缺/)
  assert.match(observerGate(p,{...input,availableDisk:2*2**30}).reason,/磁盘/)
  assert.match(observerGate(p,{...input,used:p.outputCapBytes}).reason,/存储/)
  assert.match(observerGate(p,{...input,opening:{...opening,forecast:{}}}).reason,/预估/)
  assert.equal(observerGate(p,{...input,free:required}).ok,true)
  assert.equal(observerBudget(p,[]).jobs,0)
})
const before=(pair,job)=>({ad:{pair,job},intent:null,end:{ok:false,provenBeforeForward:true}})
const complete=(pair,job)=>({ad:{pair,job},intent:{},end:{ok:true,observation:{beganForward:true,job:{cpuSeconds:5}}}})
test('a restarted service may retry only a proven pre-forward failure',()=>{
  const p=policy()
  const failed=before(360,1)
  assert(!observerBudget(p,[failed]).spent.has(360))
  const rows=[failed,complete(360,2)]
  assert.equal(observerBudget(p,rows).chargedCpuSeconds,65)
  assert.equal(observerBudget(p,rows).replacements,1)
  assert.throws(()=>observerBudget(p,[...rows,complete(360,3)]))
  for(const row of [{...failed,intent:{}},{...failed,end:null},
    {...failed,end:{ok:false,provenBeforeForward:true,observation:{beganForward:true}}}]){
    const state=observerBudget(p,[row])
    assert.deepEqual(state.uncertain,[360])
    assert.equal(state.chargedCpuSeconds,60)
    assert.throws(()=>observerBudget(p,[row,complete(360,2)]))
    assert(observerBudget(p,[row,complete(384,2)]).spent.has(384))
  }
  for(const pair of [24,264,359,361,1176])assert.throws(()=>observerBudget(p,[complete(pair,1)]))
})
test('replacement exhaustion does not consume normal slots or extend the terminal',()=>{
  const p=policy(),rows=[]
  for(let pair=360;pair<=1152;pair+=24){
    if(pair<480)rows.push(before(pair,rows.length+1))
    if(pair!==456)rows.push(complete(pair,rows.length+1))
  }
  const result=observerBudget(p,rows)
  assert.deepEqual([result.normal,result.replacements,result.jobs],[34,4,38])
  assert.deepEqual(result.exhausted,[456])
  assert(result.spent.has(1152))
  assert.throws(()=>observerBudget(p,[...rows,complete(456,39)]))
  assert.throws(()=>observerBudget(p,[...rows.slice(0,9),complete(456,10)]))
})
test('closed historical attempts retain the four images and failed pair 192',
  {skip:!fs.existsSync(previousPolicy().output+'/attempts')},()=>{
    const p=policy(),frames=chain(p,source(p).body)
    assert.equal(frames[14].pair,360)
    assert.equal(verifyCommit(p,frames[14],frames).generatorStateSha256,
      '22b8036f9bc1e0c128a717127888d5cc648cc0a04f9233a272c317608cdf32d3')
    const audit=historicalAudit(p,frames)
    assert.deepEqual(audit.filter(row=>row.status==='verified').map(row=>row.pair),[24,216,240,264])
    assert.equal(audit.find(row=>row.pair===192).status,'failed_after_intent')
    assert.throws(()=>historicalAudit({...p,history:p.history.slice(1)},frames))
  })

test('watcher exits and crashes are distinct and retries cannot loop on a repeated failure',()=>{
  const p=policy(),failed={status:'failed',cause:'publication interrupted'}
  assert.equal(observerRestart(p,null,{status:'ended'},0).restart,false)
  assert.equal(observerRestart(p,null,null,0).restart,true)
  const retry=observerRestart(p,null,failed,0)
  assert.equal(retry.restart,true)
  assert.equal(observerRestart(p,retry.cause,failed,1).restart,false)
  assert.equal(observerRestart(p,null,failed,p.automaticRestarts).restart,false)
})
test('r4 keeps the two signed numeric branches distinct and carries all ten r2 observations',
  {skip:!fs.existsSync(policy().ledger.replace('v30-1689/resource-ledger-v1.json','v30-1699-r3/resource-ledger-v1.json'))},()=>{
    const p=observerPolicyV4(),before=numericPolicy()
    assert.deepEqual(p,installedPolicy())
    assert.deepEqual([p.numericRevision,p.firstPair,p.normalJobs,p.maximumJobs,p.totalWorkerCpuSeconds],
      ['v30-numeric-r4',1104,3,7,420])
    assert.equal(p.maximumJobs+p.carry.jobs,before.maximumJobs)
    assert.equal(p.carry.normal,10)
    assert.equal(entry(p,45).root,before.runRoot)
    assert.equal(entry(p,46).root,p.runRoot)
    assert.equal(framePolicy(p,840).output,policy().output)
    for(const pair of [864,1080])assert.equal(framePolicy(p,pair).output,before.output)
    for(const pair of [1104,1152])assert.equal(framePolicy(p,pair).output,p.output)
    const audit=historicalAudit(p,chain(p,source(p).body))
    assert.equal(audit.filter(r=>r.status==='verified').length,35)
    assert.throws(()=>observerBudget(p,[complete(1080,1)]))
    assert.throws(()=>observerBudget(p,[complete(1176,1)]))
    assert.equal(observerBudget(p,[1104,1128,1152].map((pair,i)=>complete(pair,i+1))).normal,3)
  })


test('V30 numeric continuation retains prior spend and verifies all 25 old predictions',
  {skip:!fs.existsSync(policy().output+'/frames/35/frame.json')||
    !fs.existsSync(policy().ledger.replace('v30-1689/resource-ledger-v1.json','v30-1699/owner.json'))},()=>{
    const p=observerPolicyV3(),frames=chain(p,source(p).body),old=policy()
    assert.deepEqual([p.numericRevision,p.firstPair,p.normalJobs,p.replacementJobs,p.maximumJobs,p.totalWorkerCpuSeconds],
      ['v30-numeric-r2',864,13,4,17,1020])
    assert.deepEqual(p.carry,{jobs:21,normal:21,replacements:0,chargedCpuSeconds:84.609375})
    assert.equal(p.maximumJobs+p.carry.jobs,old.maximumJobs)
    assert.deepEqual(p.sample,old.sample)
    assert.equal(entry(p,15).root,previousPolicy().runRoot)
    assert.equal(entry(p,16).root,old.runRoot)
    assert.equal(entry(p,35).root,old.runRoot)
    assert.equal(entry(p,36).root,p.runRoot)
    assert.equal(framePolicy(p,264).output,previousPolicy().output)
    for(const pair of [360,384,840])assert.equal(framePolicy(p,pair).output,old.output)
    for(const pair of [864,1152])assert.equal(framePolicy(p,pair).numericRevision,p.numericRevision)
    for(const pair of [0,841,1153])assert.throws(()=>framePolicy(p,pair))
    const audit=historicalAudit(p,frames)
    assert.deepEqual(audit.filter(row=>row.status==='verified').map(row=>row.pair),
      [24,216,240,264,...Array.from({length:21},(_,i)=>360+i*24)])
    assert.equal(audit.find(row=>row.pair===192).status,'failed_after_intent')
    assert.throws(()=>historicalAudit({...p,history:p.history.slice(1)},frames))
    for(const pair of [192,360,840,845,1153])assert.throws(()=>observerBudget(p,[complete(pair,1)]))
    const fresh=Array.from({length:13},(_,i)=>complete(864+i*24,i+1))
    assert.equal(observerBudget(p,fresh).normal,13)
    const hard=Date.parse(p.totalDeadlineUtc),at=hard-9*hour
    const session={startedAtUtc:new Date(at).toISOString(),runDeadlineUtc:new Date(at+8*hour).toISOString()}
    assert.equal(observerDeadline(p,session,null),hard)
    assert.equal(observerDeadline(p,session,{runId:p.runId,atUtc:new Date(at+2*hour).toISOString()}),at+4*hour)
    assert.throws(()=>observerDeadline(p,{...session,runDeadlineUtc:p.totalDeadlineUtc},null))
  })
