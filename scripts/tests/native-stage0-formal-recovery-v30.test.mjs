import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {generateKeyPairSync,sign} from 'node:crypto'
import {verifyClosedEntry,recoveryBudget,verifySignature,recoveryContract} from '../lib/native-stage0-formal-recovery-v30.mjs'
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const cfg=read(recoveryContract)
const root=cfg.oldTerminal.path.slice(0,-'terminal.json'.length)
function evidence(){
  const second=root+'segments/02/'
  const owner=read(second+'ownership.json')
  const cleanup=read('.runtime/ai-painter/owned-worker-guards/'+owner.receipt.guard.identity+'-native/cleanup-observation.json')
  const worker=read(second+'worker-failure.json')
  return {terminal:read(root+'terminal.json'),owner,worker,cleanup,ticket:read(second+'ticket.json'),
    ticketRef:worker.ticket,inventory:fs.readdirSync(second)}
}
test('entry is an observed pre-update failure only after full owner cleanup',()=>{
  const original=evidence()
  assert.equal(verifyClosedEntry(original).D,0)
  for(const corrupt of [x=>x.inventory.push('pairs.jsonl'),x=>x.cleanup.activeProcessesAfterCleanup++,
    x=>x.owner.receipt.guardReleaseConfirmed=false,x=>delete x.worker.entryResources,
    x=>x.ticket.startPair=0,x=>x.worker.pid++,x=>x.terminal.sealedPairs=48]){
    const x=structuredClone(original)
    corrupt(x)
    assert.throws(()=>verifyClosedEntry(x))
  }
})
test('retained history, previous wall and continuation cannot be spent a second time',()=>{
  const basis={originalMs:659802,oldBytes:30460557,firstJobMs:592927,checkpointBytes:30107293,settled:verifyClosedEntry(evidence())}
  const initial=recoveryBudget(basis)
  assert.equal(initial.execution.remainingD,1128)
  assert.equal(initial.execution.workerJobs,48)
  assert.equal(initial.execution.usableMs,31740198)
  assert.equal(initial.storage.totalBytes,30460557+128*1024**2)
  const next=recoveryBudget({...basis,done:48,chargedMs:600000})
  assert.equal(next.execution.remainingG,1104)
  assert.equal(next.execution.usableMs,31140198)
  assert.equal(next.execution.workerJobs,47)
  assert.throws(()=>recoveryBudget({...basis,done:45}))
  assert.throws(()=>recoveryBudget({...basis,chargedMs:31740198}))
  assert.throws(()=>recoveryBudget({...basis,settled:{...basis.settled,G:1}}))
})
test('a changed execution identity or budget invalidates a machine signature',()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const body={domain:cfg.domain,policy:cfg.policy,execution:'fixture',remaining:1128}
  const e={body,signature:sign(null,Buffer.from(JSON.stringify(body)),privateKey).toString('base64')}
  assert.deepEqual(verifySignature(e,publicKey),body)
  for(const update of [{remaining:1152},{execution:'another'},{domain:'qualification'}]){
    assert.throws(()=>verifySignature({...e,body:{...body,...update}},publicKey))
  }
})

import {loadPlan,windowPlan,storagePlan,gateCount,updateCharges,validationCounts,classifyFailure,clockStep,stepFor} from '../lib/native-stage0-formal-continuity.mjs'
import {chainBudget} from '../lib/native-stage0-formal-recovery-v30.mjs'
const GiB=2**30
const sample=Array.from({length:15},()=>({elapsedMs:680000,peakBytes:4400000000,dropBytes:504602624}))
test('360 accepts the next segment only, 576 observes before 25, 1152 never schedules 49',()=>{
  assert.equal(stepFor(15,true),'dispatch')
  assert.equal(stepFor(16,false),'settle')
  assert.equal(stepFor(24,false),'settle')
  assert.equal(stepFor(24,true),'dispatch')
  assert.equal(stepFor(48,false),'settle')
  assert.equal(stepFor(48,true),'final')
  assert.throws(()=>stepFor(49,true))
})
test('static floor alone cannot issue; low sample resets three-poll counter',()=>{
  assert(loadPlan(13*GiB+1,sample).projectedShortfallBytes>0)
  assert.equal(loadPlan(16*GiB,sample).projectedShortfallBytes,0)
  let count=0
  assert.deepEqual([true,true,false,true,true,true].map(x=>(count=gateCount(count,x))),[1,2,0,1,2,3])
})
test('fresh 12h lease survives old nine-hour cutoff, monotonic extension up to 18h',()=>{
  const b={started:1000,now:33001000,remaining:17,observed:[680000],reviewMs:240000}
  assert.equal(windowPlan(b).extensions,1)
  assert.equal(windowPlan({...b,remaining:1,prior:1}).extensions,1)
  assert.equal(windowPlan({...b,remaining:33}).extensions,2)
  assert.throws(()=>windowPlan({...b,prior:2,now:64801000}))
})
test('retained versions, peak staging and prospective storage growth, hard limits and disk floor',()=>{
  const a={used:0,cap:3*GiB,remaining:33,lossJobs:3,free:10*GiB}
  assert.equal(storagePlan(a).total,4*GiB)
  const x=storagePlan({...a,used:2*GiB})
  assert(x.total>4*GiB&&x.total<=8*GiB)
  assert.equal(storagePlan({...a,used:2*GiB,cap:x.bytes}).bytes,x.bytes)
  assert.throws(()=>storagePlan({...a,used:7*GiB}))
  assert(storagePlan({...a,free:2*GiB}).shortfall>0)
})
const journal=(n,pairs=24)=>Array.from({length:pairs*4},(_,i)=>{
  const pair=(n-1)*24+1+Math.floor(i/4),j=i%4
  return JSON.stringify({name:j<2?'D':'G',segment:n,event:j%2?'confirmed':'intent',attemptId:'owner-1689-0',pair,
    completedInMemory:{D:pair-Number(j===0),G:pair-Number(j<3)}})
})
test('before first commit charge asymmetric updates and freeze only ambiguous optimizer calls',()=>{
  const rows=journal(16)
  const check=(arr,full=false)=>updateCharges(arr.join('\n'),16,'owner-1689-0',full)
  assert.deepEqual(check(rows.slice(0,3)),{counts:{D:1,G:0},frozen:{D:0,G:1}})
  assert.deepEqual(check(rows,true).counts,{D:24,G:24})
  assert.throws(()=>check(journal(16,25),true))
  assert.throws(()=>check(journal(17),true))
  assert.throws(()=>check(rows.slice(1)))
  assert.throws(()=>check(rows.slice(0,-1),true))
})
test('fresh lease has 33 normal and 3 replacement workers plus two final jobs only',()=>{
  const b=chainBudget(sample,{normal:{D:792,G:792,jobs:33},engineering:{D:72,G:72,jobs:3},
    initialSeconds:43200,extensions:[10800,10800],maxSeconds:64800,maxGpuJobs:38,storageGiB:[4,8]})
  assert.equal(b.execution.workerJobs,38)
  assert.equal(b.execution.maxActualD,864)
  assert.equal(b.execution.remainingG+360,1152)
})
test('only identified engineering failures recover, immutable parent mismatch refused',()=>{
  for(const cause of ['gradient NaN','digest mismatch','registered stop','source changed','nonfinite'])assert.equal(classifyFailure(cause),'protected')
  assert.equal(classifyFailure('entry headroom host'),'engineering')
  const parent={stateDigest:{rng:'a'},checkpoint:{path:'fixture'},endPair:360}
  const row={...parent,counts:{generator:360,discriminator:360}}
  validationCounts(row,parent)
  assert.throws(()=>validationCounts({...row,counts:{generator:361,discriminator:360}},parent))
})

test('a stale GPU observation remains fatal to its Job; only matching system time evidence admits recovery',()=>{
  const message='invalid GPU acquisition time '+JSON.stringify({captured:1798650735619,previous:1798650735620,at:1798650735872,received:1798650739785})
  const xml="<Provider Name='Microsoft-Windows-Kernel-General'/><EventID>1</EventID><EventRecordID>4431</EventRecordID>"+
    "<Data Name='OldTime'>2026-12-30T17:12:16.1564701Z</Data><Data Name='NewTime'>2026-12-30T17:12:19.7567562Z</Data><Data Name='TimeDeltaInMs'>3600</Data>"
  assert.equal(classifyFailure(message),'protected')
  assert.equal(clockStep(message,xml).delta,3600)
  for(const unrelated of ['',xml.replace('3600','2500'),xml.replace('Kernel-General','Other'),xml.replace('16.156','05.156')])
    assert.equal(clockStep(message,unrelated),null)
  assert.equal(clockStep('nonfinite gradient',xml),null)
  assert.equal(clockStep(message.replace('1798650739785','1798650745785'),xml),null)
})
