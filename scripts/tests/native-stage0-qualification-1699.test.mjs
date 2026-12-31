// Read-only. No production key deployment, work-order creation or GPU calls.
import assert from 'node:assert/strict'
import test from 'node:test'
import {qualificationPin1699} from '../lib/native-stage0-qualification-1699.mjs'

process.argv.push('--v30-1699')
const q=await import('../lib/native-stage0-qualification.mjs')
const order=await import('../lib/native-stage0-qualification-order.mjs')
process.argv.pop()

test('1699 has an isolated request, key, ledger and five original phases',()=>{
  assert.equal(q.numeric1699,true)
  assert.equal(q.root,'.runtime/ai-painter/native-stage0-formal-training/'+q.candidate+'-qualification-independent-1699-r4')
  assert.equal(q.manifest,'data/ai-painter/system-governance/ai-painter-native-stage0-qualification-v5.json')
  assert.equal(q.orderPath,'.runtime/ai-painter/machine-keys/native-stage0-qualification-1699-r4/work-order.json')
  assert.equal(q.request.scope,'WORLD-BASELINE-001/PLAN-02-005/native-stage0-qualification-1699/v30-numeric-r4')
  assert.deepEqual(q.phases,['cpu','gpu-first24','gpu-last24','pair','restore'])
  const body=order.orderBody({issued:1000,request:q.request,base:{},package:{path:q.manifest}})
  assert.equal(body.deadline-body.lastStart,300000+2100000+600000+body.overheadMs)
  assert.equal(body.maxAttempts,1)
  assert.equal(body.retries,0)
  assert.throws(()=>q.checkWindow({...body,requiredMs:3000000},body.lastStart+1),/window/)
})

test('only the self-verified service digest is excluded from the acyclic pin',()=>{
  const pack={changes:[{before:{path:'scripts/lib/native-stage0-formal-service.mjs'},after:{sha256:'1'}},
    {before:{path:'worker.py'},after:{sha256:'2'}}],
    source:{readback:{sha256:'3'}},dependencies:[{sha256:'4'}],numericRevision:'v30-numeric-r4'}
  const first=qualificationPin1699(pack)
  assert.equal(pack.changes[0].after.sha256,'1')
  pack.changes[0].after.sha256='5'
  assert.equal(qualificationPin1699(pack),first)
  for(const field of [pack.changes[1].after,pack.source.readback,pack.dependencies[0]]){
    const prior=field.sha256
    field.sha256='invalid'
    assert.notEqual(qualificationPin1699(pack),first)
    field.sha256=prior
  }
  pack.changes.reverse()
  assert.throws(()=>qualificationPin1699(pack))
})

test('numeric qualification keeps all safety budgets and forbids an extra restore update',()=>{
  const GiB=2**30
  const start={free:13*GiB,disk:2*GiB,used:0,entry:true,now:10,deadline:11,drift:0}
  q.checkResources(start)
  for(const edit of [{free:start.free-1},{disk:start.disk-1},{used:63*2**20},{now:11}]){
    assert.throws(()=>q.checkResources({...start,...edit}))
  }
  const result={attempt:'a',phase:'restore',added:{D:0,G:0},pid:3,restored:{D:1,G:1}}
  const heartbeat={workerPid:3,phase:'segment_complete',runId:q.candidate,completedInMemory:result.added}
  q.checkCounts({id:'a'},result,heartbeat)
  assert.throws(()=>q.checkCounts({id:'a'},{...result,added:{D:1,G:1}},heartbeat))
  assert.throws(()=>q.checkCounts({id:'other'},result,heartbeat))
})
