import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {inheritance,ref,bound,sha} from '../lib/native-stage0-order-v32.mjs'
import {allowance,segmentSize,verifyCursors} from '../lib/native-stage0-joint-v32.mjs'
import {inheritedPainting} from '../../src/server/ai-console/native-joint-painting.mjs'

test('zero qualification walks the 48 inputs without moving model state',()=>{
  for(let start=0;start<48;start+=6){
    const t={phase:'zero',start,sequence:Array(6),pairs:0}
    const r={start:0,end:0,evidence:Array(6)}
    verifyCursors(t,r)
    for(const bad of [{start:1},{end:1},{evidence:Array(5)}])assert.throws(()=>verifyCursors(t,{...r,...bad}))
    assert.throws(()=>verifyCursors({...t,start:43},r))
    verifyCursors({phase:'formal',start,pairs:6},{start,end:start+6})
  }
})

const root='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-supervision-v32'
const local=fs.existsSync(root+'/handover.json')
test('amendment supersedes historical caps without changing prior order',{skip:!local},()=>{
  const o=inheritance()
  const {limits,math}=o.cfg
  assert.equal(limits.totalJobs,1792)
  assert.equal(limits.totalPerNet,1932)
  assert.equal(limits.initialMiB,32768)
  assert.equal(limits.maximumMiB,131072)
  assert.equal(limits.physicalSeconds,840)
  assert.equal(limits.nativeSeconds,900)
  assert.equal(limits.safety.gpuFraction,.7)
  assert.equal(math.atol,1e-6)
  assert.equal(math.rtol,1e-5)
  assert(!math.supervision)
  const history=o.read(root+'/handover.json')
  assert.deepEqual(history.amendment,o.amendment)
  const old=JSON.parse(bound(history.report))
  assert(old.prior.every(x=>x.cleanup))
  assert.equal(old.budget.paid+old.budget.frozen+old.budget.remaining,limits.initialCoreSeconds)
})
test('loader measurements match each actual HD slot, no missing-map waiver',{skip:!local},()=>{
  const o=inheritance()
  const d=root+'/preparation/verify-plan/'
  const terminal=o.read(d+'terminal.json')
  const file=ref(d+'audit.json')
  assert(terminal.cleanup&&file.sha256===terminal.result.summary.digest)
  const report=JSON.parse(bound(file))
  const schedule=JSON.parse(bound(report.plan))
  const windows=schedule.rows.flatMap(x=>[x,...x.extra])
  assert.equal(schedule.rows.length,1152)
  assert.equal(windows.length,report.windows.length)
  assert.equal(new Set(report.windows.map(x=>x.token)).size,windows.length)
  for(const [i,w] of windows.entries()){
    const result=report.windows[i]
    assert.deepEqual([w.step,w.ordinal,w.slot,w.key,w.role,w.core,w.pairs,w.boundary],
      [result.step,result.ordinal,result.slot,result.key,result.role,result.core,result.horizontal+result.vertical,result.boundary])
    assert(w.core>=16&&w.pairs>=16&&result.variance>0)
  }
  for(const c of Object.values(report.roles)){
    assert.equal(c.raw,48)
    if(c.missing.length)assert(!c.passes&&!report.ready&&!schedule.coverageReady)
    for(const slot of Object.values(c.slots))for(let j=0;j<=21;j++){
      const ok=slot.epochs.slice(j,j+3).some(x=>x.primary+x.extra>0)
      if(!ok)assert(!c.passes)
    }
  }
})
test('zero images are signed, bounded and indexed separately from formal commits',{skip:!local},()=>{
  const data=inheritedPainting()
  assert.equal(data.candidate,'v32')
  const frame=data.frames[0]
  assert.equal(frame.pair,0)
  assert.equal(frame.inputSha256,'b698bf3e02ecf3716aa2d680e6123d7c4ca6aaae91474272f125f8ae827c8e0b')
  assert(data.frames.every((v,i)=>v.inputSha256===frame.inputSha256&&v.pair%24===0&&v.pair<=1152&&(!i||data.frames[i-1].pair<v.pair)))
  assert.throws(()=>inheritedPainting({pair:'24',kind:'prediction',sha:'0'.repeat(64)}))
  for(const url of [frame.prediction,frame.target,data.inheritance.parent,...frame.local.map(x=>x.src)]){
    const query=Object.fromEntries(new URL(url,'http://localhost').searchParams)
    assert.equal(sha(inheritedPainting(query)),query.sha)
    for(const patch of [{pair:'25'},{kind:'../other'},{sha:'0'.repeat(64)}])
      assert.throws(()=>inheritedPainting({...query,...patch}))
  }
})

test('engineering gradients and interrupted D stay outside formal progress',{skip:!fs.existsSync(root+'/preparation/resume-check/terminal.json')},()=>{
  const o=inheritance()
  const completed=id=>{
    const t=o.read(root+'/preparation/'+id+'/terminal.json')
    assert(t.cleanup&&t.ownership.guardReleaseConfirmed)
    assert.equal(t.Gfrozen+t.Dfrozen,0)
    return t
  }
  const first=completed('gradient-1')
  assert.deepEqual([first.D,first.G],[3,3])
  const probe=first.result.summary
  assert.deepEqual(probe.rejected,['missing','duplicate','order','identity','wrong target'])
  for(const item of probe.cases){
    const trial=JSON.parse(bound(item.evidence))
    assert.equal(trial.windows.length,item.count)
    assert.equal(trial.comparison.maxInputError,0)
    assert.equal(trial.comparison.maxReductionError,0)
    assert.equal(item.change>0,item.count>1)
    for(const w of trial.windows){
      assert(w.gradient&&w.independent.structure.arrivals.detail>0)
      assert.equal(w.descent,w.independent.structure.motion.total<0)
    }
  }
  const resumed=completed('resume-check')
  const summary=resumed.result.summary
  assert.deepEqual([resumed.D,resumed.G,summary.discardedD,summary.formalPairs],[2,1,1,0])
  assert.equal(new Set(summary.committedTokens).size,4)
  const after=JSON.parse(bound(summary.evidence))
  assert.deepEqual(after.windows.map(w=>w.meta.token),summary.committedTokens.slice(2))
  assert.equal(after.windows[0].meta.role,after.windows[1].meta.role)
  assert(after.windows.every(w=>w.descent===(w.gradient&&w.independent.structure.motion.total<0)))
})

test('rebound training is bound to its new audit and all protected slots',{skip:!fs.existsSync(root+'/correction.json')},()=>{
  const o=inheritance()
  const head=o.read(root+'/handover.json')
  assert.deepEqual(head.previous,ref(root+'/handover-1.json'))
  assert.deepEqual(ref(root+'/handover-2.json').sha256,ref(root+'/handover.json').sha256)
  assert.notEqual(head.thread,o.read(head.previous.path).thread)
  const latest=o.read(root+'/'+fs.readdirSync(root).filter(x=>/^status-\d+\.json$/.test(x)).sort().at(-1))
  assert.equal(latest.handover,ref(root+'/handover.json').sha256)
  const audit=JSON.parse(bound(latest.verification))
  assert.deepEqual(audit.plan,latest.plan)
  assert(audit.ready&&audit.positions===1152)
  assert.equal(new Set(audit.windows.map(x=>x.token)).size,1950)
  for(const g of Object.values(audit.roles)){
    assert(g.passes&&g.qualifiedMaps===48&&g.maxAbsent<=2)
    assert(g.perEpoch.length===24&&Math.min(...g.perEpoch)>=16)
    assert(Object.values(g.slots).every(s=>s.covered>=8&&s.gap<=2))
  }
  for(const k of [2,36,38])assert(audit.priority[k].passes)
  const screen=inheritedPainting()
  if(screen.joint){
    assert.equal(screen.joint.engineeringD,latest.ledger.D)
    assert.equal(screen.joint.engineeringG,latest.ledger.G)
    assert.equal(screen.inheritance.summary.counts['主窗'][2],screen.training.committed)
    assert(screen.joint.remainingJobs<=1792-latest.ledger.gpu)
  }
})
test('inherited spend, frozen CPU and update limits survive physical splits',{skip:!local},()=>{
  const {limits:l,math}=inheritance().cfg
  const base={cpu:4000,frozen:2000,gpu:5,D:13,G:11,first:Date.now()-36*3600000,
    rate:43.375,until:Date.now()+6*3600000,capacityMiB:32768,coreSeconds:691200}
  const first=allowance(l,base,[],'formal',0,1,840000,0)
  assert.equal(first.cost.cpu,base.cpu)
  assert(first.until>=base.until&&first.gpu&&math.physical.includes(first.physical))
  assert.equal(segmentSize(math,23,12),1)
  assert.equal(segmentSize(math,1144,12),8)
  assert.throws(()=>segmentSize(math,1152,1))
  assert.equal((first.until-base.first)%21600000,0)
  const old={...first,bucket:'formal',phase:'formal',ok:true,start:0,end:1152,D:1152,G:1152,elapsedMs:1152*43000}
  assert.throws(()=>allowance(l,base,[old],'formal',1152,1,840000,0))
  assert.throws(()=>allowance(l,base,[],'formal',0,1,840000,131072*2**20))
  assert.throws(()=>allowance(l,{...base,gpu:1792},[],'zero',0,1,840000,0))
})
