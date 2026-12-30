import test from 'node:test'
import assert from 'node:assert/strict'
import {canLoad,checked,entry,policy,sha,verifyImage,nextFrame}
  from '../lib/native-stage0-painting.mjs'
import {imageRequest} from '../../src/server/ai-console/native-painting.mjs'

test('diagnostic uses a fixed read-only purpose with its own caps',()=>{
  const p=policy()
  assert.equal(p.device,'cpu')
  assert.equal(p.frames*p.pairs,1152)
  assert.deepEqual([p.grad,p.updates,p.review,p.release,p.selection,p.formalBudget],[false,0,false,false,false,false])
  assert(p.maximumJobs<=48 && p.jobBytes>=p.calculation.priorCPUPeak+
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
  assert(entry(p,2).root===p.runRoot)
  for(const bad of [0,-1,1.5,'1',49])assert.throws(()=>entry(p,bad))
  const source={path:import.meta.filename}
  const frames=[{pair:24,checkpoint:source},{pair:48,checkpoint:source},{pair:72,checkpoint:{path:import.meta.filename+'.absent'}}]
  assert.equal(nextFrame(frames,new Set()).pair,48)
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
