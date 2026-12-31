import {readSignedResumption,segmentResumption} from './native-stage0-v30-recovery-status.mjs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'

import {rankNativeDevelopment,compareNativeDevelopment} from '../../../scripts/lib/native-stage0-formal-review.mjs'
import {decideMvp256DryReview} from '../../../scripts/lib/ai-painter-mvp256-dry-review-decision-v1.mjs'
import {nativeBatchBinding,nativeReviewRuns} from './native-stage0-history.mjs'

const hash=b=>createHash('sha256').update(b).digest('hex')
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)
const error=(code,status)=>Object.assign(new Error(code),{code,status})
const parse=b=>JSON.parse(b.toString('utf8'))
export function parseDevelopmentQuery(url){
  const p=new URL(url).searchParams,keys=[...p.keys()],epoch=p.get('epoch')
  if(!['12','24'].includes(epoch)||new Set(keys).size!==keys.length)throw error('invalid_epoch_request',400)
  const batch=p.get('batch')
  if(batch!==null&&!nativeBatchBinding(batch))throw error('invalid_review_batch',400)
  const base=batch===null?{epoch:Number(epoch)}:{epoch:Number(epoch),batch}
  const count=keys.length-(batch===null?0:1)
  if(count===1)return base
  const role=p.get('role'),index=p.get('index'),token=p.get('token')
  if(count!==4||!['source','prediction'].includes(role)||!/^\d$/.test(index??'')||Number(index)>7||!digest(token))throw error('invalid_image_request',400)
  return {...base,role,index:Number(index),token}
}
const objectRoles=['object_footprints','object_tree','object_rock','object_vegetation']
function sameBinding(report,binding){
  assert.equal(report.path,binding.path)
  assert.equal(report.sha256,binding.sha256)
}

// A receipt identifies a report. Reconcile what it says with the worker and
// the frozen comparison before displaying scores or attaching any of its PNGs.
function verifyDevelopmentScores(doc,validation,spec,ids,bound){
  const epoch=doc.epoch,ref=spec.review.baselineCpuReport
  const baseline=parse(bound(ref,ref.path)).baseline
  sameBinding(doc.baseline.source,ref)
  sameBinding(doc.baseline.checkpoint,spec.review.baselineCheckpoint)
  sameBinding(baseline.checkpoint,spec.review.baselineCheckpoint)
  const reference=rankNativeDevelopment(spec.review.reference.epoch,ids,baseline.rows)
  const current=rankNativeDevelopment(epoch,ids,validation.rows)
  assert.deepEqual(reference,spec.review.reference)
  assert.deepEqual(doc.baseline.metrics,reference)
  assert.deepEqual(doc.metrics,current)
  for(const [key,value] of Object.entries(current))assert.deepEqual(validation.metrics[key],value)
  const retention=compareNativeDevelopment(current,reference)
  assert.deepEqual(doc.retention,retention)
  for(const [i,row] of doc.rows.entries()){
    const worker=validation.rows[i],before=baseline.rows[i]
    assert.equal(row.epoch,epoch)
    assert.deepEqual(row.maskPixels,worker.maskPixels)
    assert.deepEqual(row.conditionPack,worker.conditionPack)
    assert.equal(row.baselineRgbMae,before.fullRgbMae)
    for(const key of objectRoles){
      assert.equal(row.byObject[key].candidate,worker.objectCorrelations[key])
      assert.equal(row.byObject[key].baseline,before.objectCorrelations[key])
    }
  }
  return {retention,baseline}
}

function verifyDevelopmentVerdict(doc,validation,spec,retention,baseline,bound){
  assert.equal(doc.schema,'native-stage0-fixed-development-review-v1')
  assert.equal(doc.closedSplitsRead,0)
  assert.equal(doc.stageAdvanceAllowed,false)
  assert.equal(doc.worldEntryAllowed,false)
  assert.equal(doc.checkpointEligibleForSelection,doc.epoch===24)
  assert.equal(doc.trainingMayContinue,doc.epoch===12)
  assert.equal(validation.epoch,doc.epoch)
  assert.deepEqual(doc.checkpoint,validation.checkpoint)
  if(doc.epoch===12){
    assert.equal(validation.eligibility,'observation_only')
    assert.equal(doc.status,'observation_only')
    assert.equal(doc.qualityPassed,false)
    assert.equal(doc.absolute,null)
    return null
  }
  assert.equal(validation.eligibility,'sole_selection_candidate')
  const {scopeId,decision,alignment,detail,aesthetic}=doc.absolute
  assert.equal(scopeId,spec.review.subject)
  assert.equal(scopeId,validation.responsibility.subject.sampleId)
  assert.equal(alignment.conditionPackFileSha256,validation.responsibility.subject.conditionPackSha256)
  assert.equal(alignment.conditionPackFileSha256,doc.rows.find(r=>r.sampleId===scopeId).conditionPack.sha256)
  // Follow the same baseline package as the formal audit. No user-supplied scope.
  const load=b=>parse(bound(b,b.path))
  const terminal=load(baseline.trainingTerminal)
  const contract=load(load(terminal.executionPackage).candidateContract)
  const scope=load(contract.frozenBindings.dryScope).preselectedSubject
  assert.equal(scope.conditionPack.sha256,alignment.conditionPackFileSha256)
  const expected=decideMvp256DryReview({scope,candidate:{sampleId:scopeId,split:validation.responsibility.subject.split,resolution:spec.geometry},
    detail,aesthetic,alignment,responsibilityRoleCount:validation.responsibility.evidence.roleOrder.length})
  assert.deepEqual(decision,expected)
  const objects=objectRoles.map(id=>{
    const matches=alignment.objectSemanticAudits.filter(r=>r.channelId===id)
    assert.equal(matches.length,1)
    return matches[0]
  })
  const numeric=decision.status==='dry_single_world_numeric_passed_visual_approval_pending'
  assert.equal(doc.qualityPassed,retention.passed&&numeric)
  assert.equal(doc.status,doc.qualityPassed?'stage0_quality_passed':'stage0_quality_rejected')
  const channelsWith=type=>objects.filter(r=>{
    const code='condition_'+r.channelId+'_'+type
    const present=r.issues.some(x=>x.code===code)
    assert.equal(present,decision.issueCodes.includes(code))
    if(present)assert.equal(r.passed,false)
    return present
  }).map(r=>r.channelId)
  return {sample:scopeId,numericPassed:numeric,detailPassed:detail.passed,aestheticPassed:aesthetic.passed,alignmentPassed:alignment.passed,
    localResponseMissing:channelsWith('visual_response_missing'),referenceMismatch:channelsWith('reference_semantic_mismatch')}
}

export function readDevelopmentReview(query,{root=process.cwd(),includeImageBindings=false}={}){
  const reader=createEvolutionInputReader(root),{epoch}=query
  assert([12,24].includes(epoch))
  const batch=query.batch===undefined?nativeReviewRuns.historical:nativeBatchBinding(query.batch)
  if(!batch)throw error('invalid_review_batch',400)
  const {runId,policy,policyHash}=batch
  const originalRun='.runtime/ai-painter/native-stage0-formal-training/'+runId
  const resumed=segmentResumption(readSignedResumption(root,batch),epoch*2)
  const run=resumed?.runRoot??originalRun
  const dir=run+'/segments/'+epoch*2,review=run+'/review/epoch-'+epoch+'.json',receiptPath=run+'/review/receipt-'+epoch+'.json'
  let receiptBytes
  try{receiptBytes=reader.read(receiptPath,16384)}catch(e){if(e.code==='ENOENT')throw error('fixed_review_not_sealed',404);throw e}
  const bound=(ref,expected,max=4*1024*1024)=>{
    assert.equal(ref.path,expected);assert(digest(ref.sha256))
    const b=reader.read(expected,max);assert.equal(hash(b),ref.sha256)
    if(ref.bytes!==undefined)assert.equal(ref.bytes,b.length)
    return b
  }
  const spec=parse(bound({path:policy,sha256:policyHash},policy))
  assert.equal(spec.runId,runId)
  assert.equal(spec.service.realRunRoot,originalRun)
  const release=parse(bound(spec.sourceRelease,spec.sourceRelease.path))
  assert.equal(release.splits.validation.sha256,spec.validationMembership.sha256)
  const split=parse(bound(spec.validationMembership,release.splits.validation.path))
  const index=parse(bound(release.sourceIndex,release.sourceIndex.path))
  const receipt=parse(receiptBytes),token=hash(receiptBytes)
  if(query.token&&query.token!==token)throw error('review_identity_changed',409)
  const doc=parse(bound(receipt.report,review)),seal=parse(bound(receipt.seal,dir+'/seal.json'))
  assert.equal(seal.schema,'native-stage0-durable-segment-v1');assert.equal(seal.runId,runId);assert.equal(seal.segment,2*epoch);assert.equal(seal.endPair,48*epoch)
  if(resumed){
    const commit=parse(reader.read(run+'/events/committed-'+epoch*2+'.json',16384))
    assert.deepEqual(commit.receipt,receipt.seal)
    const ticket=parse(bound(seal.ticket,dir+'/ticket.json'))
    assert.deepEqual(ticket.recovery.permit,resumed.permit)
    assert.deepEqual(ticket.recovery.resourceLedger,resumed.opening.resourceLedger)
  }
  assert.deepEqual(receipt.checkpoint,seal.checkpoint)
  assert.equal(receipt.checkpoint.path,dir+'/recovery.pt')
  for(const [actual,expected] of [[doc.source,spec.sourceRelease],[doc.validationSplit,spec.validationMembership],
    [doc.segmentSeal,receipt.seal],[doc.workerResult,seal.result]]){
    assert.equal(actual.path,expected.path);assert.equal(actual.sha256,expected.sha256)
  }
  assert.equal(doc.runId,runId);assert.equal(doc.epoch,epoch)
  const result=parse(bound(seal.result,dir+'/result.json'))
  assert.equal(result.runId,runId);assert.equal(result.policySha256,policyHash)
  assert.equal(result.segment,seal.segment);assert.equal(result.endPair,seal.endPair)
  assert.deepEqual(result.checkpoint,receipt.checkpoint)
  assert.deepEqual(result.counts,{generator:48*epoch,discriminator:48*epoch})
  assert.deepEqual(result.validation.stateBefore,result.validation.stateAfter)
  assert.deepEqual(result.validation.stateAfter,result.stateDigest)
  assert.deepEqual(result.validation.checkpoint,receipt.checkpoint)
  assert.equal(split.split,'validation');assert.equal(split.sampleIds.length,8);assert.equal(new Set(split.sampleIds).size,8)
  assert.deepEqual(doc.rows.map(r=>r.sampleId),split.sampleIds);assert.deepEqual(result.validation.rows.map(r=>r.sampleId),split.sampleIds)
  const {retention,baseline:original}=verifyDevelopmentScores(doc,result.validation,spec,split.sampleIds,bound)
  const subject=verifyDevelopmentVerdict(doc,result.validation,spec,retention,original,bound)
  const rows=doc.rows.map((r,i)=>{
    const original=index.samples.find(s=>s.split==='validation'&&s.sampleId===r.sampleId)
    assert(original);assert.deepEqual(r.sourceImage,original.image);assert.deepEqual(r.conditionPack,original.conditionPack)
    const trained=result.validation.rows[i]
    assert.deepEqual(trained.sourceImage,original.image);assert.equal(trained.split,'validation');assert.equal(trained.epoch,epoch)
    const expected=dir+'/validation-'+String(i).padStart(2,'0')+'.png'
    assert.equal(r.prediction.path,expected);assert.deepEqual(r.prediction,trained.image)
    assert(Number.isFinite(r.floatRgbMae)&&r.floatRgbMae===trained.fullRgbMae)
    if(query.index===i){
      const ref=query.role==='source'?original.image:r.prediction
      const b=bound(ref,query.role==='source'?original.image.path:expected)
      assert(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
      if(query.role==='prediction')assert(b.readUInt32BE(16)===256&&b.readUInt32BE(20)===192)
      return {bytes:b}
    }
    assert(Number.isFinite(r.baselineRgbMae))
    return {sample:r.sampleId,rgbMae:r.floatRgbMae,baselineRgbMae:r.baselineRgbMae,
      ...(includeImageBindings?{sourceImage:original.image,prediction:trained.image}:{}),objects:Object.fromEntries(objectRoles.map(id=>{
      const value=r.byObject[id]?.candidate;assert(value===null||Number.isFinite(value));return [id,value]
    }))}
  })
  assert.equal(hash(createEvolutionInputReader(root).read(receiptPath,16384)),token)
  if(query.role)return rows[query.index]
  const current=doc.metrics,baseline=doc.baseline.metrics
  assert([current.meanValidationRgbMae,baseline.meanValidationRgbMae,current.worstApplicableObjectCorrelation,baseline.worstApplicableObjectCorrelation].every(Number.isFinite))
  return {epoch,runId,token,status:doc.status,rows,subject,summary:{retention,rgbMae:current.meanValidationRgbMae,baselineRgbMae:baseline.meanValidationRgbMae,
    worstObject:current.worstApplicableObjectCorrelation,baselineWorstObject:baseline.worstApplicableObjectCorrelation}}
}
