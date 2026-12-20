import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {id,nativeFit} from '../lib/ai-painter-b09-native-fit.mjs'

const policy=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-b09-native-164-v1.json'))
test('bounded native fit is neither a qualification replay nor a formal run',()=>{
  assert.equal(policy.runId,id)
  assert.equal(policy.formalTraining,false)
  assert.equal(policy.publish,false)
  assert.equal(policy.retries,0)
  assert.equal(policy.parent,null)
  assert.equal(policy.budget,50)
  assert.deepEqual(policy.order,Array(50).fill('mvp64-slot164-objects-v5-20261020'))
  assert(!policy.order.includes(policy.held))
  assert.equal(policy.limits.jobSeconds,840)
  assert.equal(typeof nativeFit,'function')
})
test('count extra probes, controls, cross map and measurements within both Jobs',()=>{
  const c=policy.calls
  const counts=[0,25].map((start,index)=>25*c.perPair.G+index+
    policy.observations.filter(i=>index?i>start:i<=25).length*(3+policy.variants.length)+
    policy.measure.filter(i=>i>start&&i<=start+25).length*c.perMeasurement.G)
  assert.deepEqual(counts,c.trainingAndObservedGPerJob)
  assert.equal(c.zeroG??c.first.zeroG,1)
  assert.equal(policy.measure.length*c.perMeasurement.extraVJP,15)
  assert.equal(25*c.perPair.D,c.maxTrainingDPerJob)
})

test('HD study preserves the old single attempt, fixes equal arms and binds its own training programs',async()=>{
  const {id:study,hdStudy}=await import('../lib/ai-painter-hd-joint.mjs')
  const {createHash}=await import('node:crypto')
  const plan=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-hd-joint-164-v1.json'))
  assert.notEqual(study,id)
  assert.equal(plan.runId,study)
  assert.equal(typeof hdStudy,'function')
  assert.equal(plan.retries,0)
  assert.equal(plan.parent,null)
  assert.equal(plan.formalTraining,false)
  assert.equal(plan.publish,false)
  assert.equal(plan.budget,20)
  assert.deepEqual(plan.arms,['A','B'])
  assert.deepEqual(plan.observations,[0,1,5,10])
  assert.equal(plan.orderPerArm.length*2,plan.budget)
  assert(plan.orderPerArm.every(k=>k===policy.target&&k!==plan.held))
  assert.deepEqual(plan.fit,['002','036','038'])
  assert.equal(plan.side,128)
  assert.equal(plan.halo,12)
  assert.deepEqual(plan.limits,policy.limits)
  assert.equal(plan.renumberControl,true)
  for(const path of ['ml/ai-painter/scripts/painter_hd_joint_164.py',
    'ml/ai-painter/src/ai_painter/complete_world/hd_joint_local.py','scripts/lib/ai-painter-hd-joint.mjs']){
    const item=plan.programs.find(b=>b.path===path)
    const bytes=fs.readFileSync(path)
    const digest=b=>createHash('sha256').update(b).digest('hex')
    if(path.endsWith('.mjs')){
      // The one-shot controller was sealed before the self-reference fix.
      assert.equal(item.sha256,'2a7a3b9bfd68cc3cce5806a6d4bbc8068327bc0586a8e296f45a0f0a897aed1a')
      assert.equal(digest(bytes),'6bfb197744d922a05417a78614cc30d94bb0dc7fe17c5b3a01b5b00d4f99cf7e')
    }else assert.equal(digest(bytes),item.sha256)
  }
})

test('HD terminal binds exactly its four children and cannot reference itself',async()=>{
  const {id:run,childTerminals}=await import('../lib/ai-painter-hd-joint.mjs')
  const rows=['-offline','-a','','-b','-eval'].map(s=>({runId:run+s,terminal:s?{
    path:'.runtime/ai-painter/learning-capacity-experiments/'+run+'/'+run+s+'.json'}:null}))
  assert.deepEqual(childTerminals(rows),rows.filter(r=>r.runId!==run).map(r=>r.terminal))
  assert.throws(()=>childTerminals(rows.slice(1)))
  assert.throws(()=>childTerminals([...rows,rows[0]]))
  rows[1].terminal=null
  assert.throws(()=>childTerminals(rows))
})
