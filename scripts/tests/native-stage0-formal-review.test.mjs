import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {nativeReviewBatches} from '../../src/server/local-backup/native-stage0-history.mjs'
import {rankNativeDevelopment,compareNativeDevelopment,readNativeStage0ReviewReferences,inspectNativeStage0ReviewComponent,readNativeStage0FormalReview} from '../lib/native-stage0-formal-review.mjs'

const base='.runtime/ai-painter/controller-repair-reviews/native-stage0-formal-training-229-20261103'
const folder=base+'/worker/cpu-review-component-v2/segments/48'
const observed=JSON.parse(fs.readFileSync(folder+'/observation.json','utf8')),ids=observed.rows.map(r=>r.sampleId)
test('verified fixed sources match all eight original V24 CPU baseline rows, unchanged despite 164 train replacement',()=>{
  const v=readNativeStage0ReviewReferences()
  assert.deepEqual(v.ids,ids);assert.equal(v.reference.meanValidationRgbMae,0.06140733743086457)
  assert.equal(v.reference.worstApplicableObjectCorrelation,-0.08459185063838959)
  assert.equal(v.baselineCheckpoint.sha256,'17ef6676f9fc99cf87cd3e75462d9fe052b6ceff40546b3c0c83f9652ff14e1e')
})
test('fixed order, numeric rank, applicable classes and split reject rebinding or missing evidence',()=>{
  const expected=rankNativeDevelopment(24,ids,observed.rows)
  assert.deepEqual(expected.rank,observed.metrics.rank)
  for(const tweak of [r=>r.reverse(),r=>r.pop(),r=>r[0].split='train',r=>r[0].epoch=12,r=>r[0].fullRgbMae=NaN,
    r=>r[0].objectCorrelations.object_tree=1.1,r=>r.forEach(x=>x.objectCorrelations.object_rock=null)]){
    const r=structuredClone(observed.rows);tweak(r);assert.throws(()=>rankNativeDevelopment(24,ids,r))
  }
  const noTarget=structuredClone(observed.rows);noTarget[0].objectCorrelations.object_rock=null
  assert.equal(rankNativeDevelopment(24,ids,noTarget).applicableImageCounts.object_rock,7)
})
test('old retention inequality is inclusive on mean RGB and strictly improves worst applicable correlation',()=>{
 const original=readNativeStage0ReviewReferences().reference
 const measure=(mae,r)=>compareNativeDevelopment({meanValidationRgbMae:mae,worstApplicableObjectCorrelation:r},original)
 assert.equal(measure(original.meanValidationRgbMae,original.worstApplicableObjectCorrelation).passed,false)
 assert.equal(measure(original.meanValidationRgbMae,original.worstApplicableObjectCorrelation+0.001).passed,true)
 assert.equal(measure(original.meanValidationRgbMae+0.001,0.9).passed,false)
})
test('actual untrained component binds all saved PNGs and yields separate per-gate machine verdict, never a formal checkpoint',async()=>{
 const result=await inspectNativeStage0ReviewComponent({folder})
 assert.equal(result.formalRunReviewed,false);assert.equal('stageAdvanceAllowed' in result,false);assert.equal(result.absolute.decision.status,'dry_single_world_review_failed_closed')
 assert.equal(result.absolute.decision.waterAbsencePassed,true);assert.equal(result.absolute.decision.aestheticPassed,true)
 assert.equal(result.absolute.decision.detailPassed,false);assert.equal(result.absolute.decision.objectSemanticsPassed,false)
 assert.equal(result.absolute.decision.runtimePublicationGranted,false);assert.equal(result.retention.passed,false)
 assert.deepEqual(result.rows.map(r=>r.sampleId),ids);assert(result.rows.every(r=>r.independentMaskReadback.object_tree.pixels===r.maskPixels.object_tree))
 assert(result.issues.includes('condition_object_rock_reference_semantic_mismatch'))
 assert(result.issues.includes('validation_not_improved_without_mean_rgb_regression'))
})
test('rehearsal files cannot be reinterpreted as a sealed formal run, and non-review epochs are prohibited',async()=>{
 await assert.rejects(()=>inspectNativeStage0ReviewComponent({folder:folder+'/../48'}),/outside component/)
 await assert.rejects(()=>inspectNativeStage0ReviewComponent({folder:'.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-formal-229/segments/48'}),/outside component/)
 for(const value of [0,1,36,'24'])await assert.rejects(()=>readNativeStage0FormalReview(value),/only immutable/)
})

test('numeric V30 continuation cannot request a second midterm or another candidate',async()=>{
  const heartbeatContinuation='owner-1699-r4'
  await assert.rejects(readNativeStage0FormalReview(12,{runId:'stage0-native-256-support-structure-v30',heartbeatContinuation}),/cannot repeat the midterm/)
  await assert.rejects(readNativeStage0FormalReview(24,{runId:'stage0-native-256-support-structure-v29',heartbeatContinuation}),{code:'ERR_ASSERTION'})
})

test('unregistered versions cannot fall back to the V2 review policy',async()=>{
  await assert.rejects(readNativeStage0FormalReview(12,{runId:'stage0-native-256-support-structure-v9999999'}),
    /differs from registered/)
})

for(const batch of nativeReviewBatches)test(batch+' reference bindings resolve to the registered seal without prior batch fallback',async()=>{
  const runId='stage0-native-256-support-structure-'+batch
  for (const epoch of [12,24]){
    const seal=path.resolve('.runtime/ai-painter/native-stage0-formal-training',runId,'segments',String(2*epoch),'seal.json')
    if(!fs.existsSync(seal))await assert.rejects(readNativeStage0FormalReview(epoch,{runId}),
      e=>e.code==='ENOENT'&&e.path?.includes(runId))
  }
  await assert.rejects(readNativeStage0FormalReview(12,{runId,heartbeatContinuation:true}),{code:'ERR_ASSERTION'})
})

test('successor reviews resolve the registered run, frozen inputs and seal before reading any images',async t=>{
  const temp=fs.realpathSync(os.tmpdir())
  const root=fs.mkdtempSync(path.join(temp,'stage0-review-'))
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(root)),temp)
    fs.rmSync(root,{recursive:true,force:true})
  })
  const governance='data/ai-painter/system-governance'
  const runId='stage0-test-successor'
  const runRoot='.runtime/ai-painter/native-stage0-formal-training/'+runId
  const original=JSON.parse(fs.readFileSync(governance+'/ai-painter-native-stage0-formal-training-v1.json'))
  const policy={runId,stage:0,seed:original.seed,geometry:original.geometry,sourceRelease:original.sourceRelease,
    validationMembership:original.validationMembership,service:{realRunRoot:runRoot}}
  fs.mkdirSync(path.join(root,governance),{recursive:true})
  fs.mkdirSync(path.join(root,runRoot,'segments','48'),{recursive:true})
  const writePolicy=body=>fs.writeFileSync(path.join(root,governance,'ai-painter-native-stage0-formal-training-v2.json'),JSON.stringify(body))
  const review=id=>readNativeStage0FormalReview(24,{root,runId:id})
  writePolicy(policy)
  await assert.rejects(()=>review('../historical'),/invalid training run identity/)
  await assert.rejects(()=>review('unregistered'),/differs from registered/)
  writePolicy({...policy,service:{realRunRoot:original.service.realRunRoot}})
  await assert.rejects(()=>review(runId),/different formal training root/)
  writePolicy({...policy,validationMembership:original.trainMembership})
  await assert.rejects(()=>review(runId),/fixed review inputs differ/)
  writePolicy(policy)
  const seal={schema:'native-stage0-durable-segment-v1',runId:original.runId}
  fs.writeFileSync(path.join(root,runRoot,'segments','48','seal.json'),JSON.stringify(seal))
  await assert.rejects(()=>review(runId),e=>e.code==='ERR_ASSERTION'&&e.actual===original.runId&&e.expected===runId)
})
