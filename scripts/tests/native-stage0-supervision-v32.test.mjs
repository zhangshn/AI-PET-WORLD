import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {inheritance,ref,bound,sha} from '../lib/native-stage0-order-v32.mjs'
import {inheritedPainting} from '../../src/server/ai-console/native-joint-painting.mjs'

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
  for(const url of [frame.prediction,frame.target,data.inheritance.parent,...frame.local.map(x=>x.src)]){
    const query=Object.fromEntries(new URL(url,'http://localhost').searchParams)
    assert.equal(sha(inheritedPainting(query)),query.sha)
    for(const patch of [{pair:'24'},{kind:'../other'},{sha:'0'.repeat(64)}])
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
