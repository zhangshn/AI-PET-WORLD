import test from 'node:test'
import assert from 'node:assert/strict'
import {measureIntervals,trainingTime} from '../../src/server/ai-console/native-training-time.mjs'

const done={phase:'formal',issued:900,start:1000,end:11000,ok:true,pairs:12}
const active={phase:'formal',issued:42000,start:43000,end:null,fresh:true,pairs:12}
const checks=[{at:11500,sufficient:false,host:8*2**30},{at:26500,sufficient:true},{at:41500,sufficient:true}]
test('only intervals within the first formal worker and the selected end can be counted',()=>{
  const sum=measureIntervals(20,100,[[0,70,'running'],[30,40,'running'],[55,90,'recovery'],[70,130,'waiting']])
  assert.deepEqual(sum,{running:35,recovery:35,waiting:10})
})
test('mandatory checks, blocking and resume survive a new projection',()=>{
  const wait=trainingTime([done],checks.slice(0,1),15000,12,0,'v32')
  assert(wait.waiting&&wait.estimate===null&&wait.waitSince===11500)
  assert.equal(wait.nextCheck,26500)
  assert.equal(wait.wait,3500)
  assert.match(wait.reason,/主存/)
  const rows=[done,active]
  const a=trainingTime(rows,checks,48000,12,3,'v32')
  const b=trainingTime(structuredClone(rows),checks,49000,12,3,'v32')
  assert.deepEqual([a.elapsed,a.running,a.wait,a.segment],[47000,15000,30000,5000])
  assert.equal(b.running-a.running,1000)
  assert.equal(b.start,a.start)
  assert(b.estimate>b.until)
})
test('failure, retries and resource checks never double count',()=>{
  const a=trainingTime([{...done,ok:false},active],checks,50000,0,0,'v32')
  assert.deepEqual([a.recovery,a.running,a.wait],[42000,7000,0])
  assert.equal(a.average,null)
  assert.equal(a.estimate,null)
  const b=trainingTime([{...done,ok:false}],[],90000,0,0,'v32')
  assert(b.terminal&&!b.ticking)
  assert.equal(b.elapsed,10000)
})
test('later review, other phases and repeated reads never extend a finished run',()=>{
  const end=1000+26*3600000
  const rows=[{phase:'zero',issued:0,end:800},{...done,end,pairs:1152},{phase:'review',issued:end+1000,end:end+99000,ok:true}]
  const a=trainingTime(rows,[],end+1000000,1152,0,'v31')
  const b=trainingTime(rows,[],end+2000000,1152,0,'v31')
  assert.deepEqual(a,b)
  assert(a.done&&!a.ticking)
  assert.equal(a.elapsed,26*3600000)
  assert.equal(a.estimate,end)
})
test('missing evidence cannot create an elapsed or waiting value',()=>{
  assert.equal(trainingTime([{...done,start:null}],[],0,0,0,'v32'),null)
  assert.equal(trainingTime([done,active],null,45000,12,0,'v32').wait,null)
})
