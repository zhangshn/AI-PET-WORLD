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
