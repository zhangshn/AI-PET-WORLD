import {gradientStop,gradientStopEvidence} from './native-stage0-failure-detail.mjs'
import {readSealedHistory} from './native-stage0-sealed-history.mjs'
import {inheritedPainting} from '../ai-console/native-joint-painting.mjs'
import {readRecoveryState,readSignedResumption,segmentResumption} from './native-stage0-v30-recovery-status.mjs'
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import {isDeepStrictEqual} from 'node:util'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'
import path from 'node:path'
import {readDevelopmentReview} from './native-stage0-development-review.mjs'
import {currentNativeBatch,nativeHistoryRoot,nativeReviewBatches as correctedBatches,nativeReviewBatchInfo,nativeReviewRuns,readNativeStage0HistoricalStop,verifyNativeQueryTimeout} from './native-stage0-history.mjs'

export {nativeReviewRuns}
const {runId,policy,policyHash:approvedPolicy}=nativeReviewRuns.historical
const {runId:correctedRun}=nativeReviewRuns.v9
// Registering another history source cannot select it as the current service.
const currentRun=nativeReviewRuns[currentNativeBatch]
const correctedBatch=id=>correctedBatches.find(key=>nativeReviewRuns[key].runId===id)
const entry='scripts/run-native-stage0-formal-training.mjs',host='scripts/lib/native-stage0-formal-service.mjs'
const admissionSteps=['cpu','gpu-first24','gpu-last24','pair','restore']
const continuationPolicy='data/ai-painter/system-governance/ai-painter-native-stage0-resource-continuation-v1.json'
const approvedContinuationPolicy='21f90e499fc58606c926459be8c2642415e6a6a82b684a49e62cfb6716232878'
const continuationEntry='scripts/run-native-stage0-continuation.mjs'
const originalStop={path:'.runtime/ai-painter/native-stage0-formal-training/'+runId+'/terminal.json',sha256:'3cb0712c1da6921fe6c5d370445679f8895328d51f096ecaa49de19ce3888fa1'}
const continuationStatuses=new Set(['not_started','dispatch_reserved','waiting_resources','running','failed_closed','stopped','training_completed_fixed_review_passed','training_completed_fixed_review_failed','host_exit_unconfirmed'])
const integer=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi
const date=v=>typeof v==='string'&&v.length<=48&&Number.isFinite(Date.parse(v))
const hash=b=>createHash('sha256').update(b).digest('hex')
const statuses=new Set(['not_started','initialization_incomplete','stopping','stopped','active','waiting_resources','recovering','host_not_running','failed_closed',
  'training_completed_fixed_review_passed','training_completed_fixed_review_failed'])
const nonempty=v=>typeof v==='string'&&v.length>0&&v.length<4100
const links=[{label:'第 30 天地图候选与原图',href:'/local-backup/work/codex-818bb0ccda8514712999e4e290d502c1712a7e19184d0ade574f46e02476b9af'},
  {label:'48 张训练图的梯度准入记录',href:'/local-backup/work/codex-f10864d14a1efae5caf5bfbafb8e991644d586ab8f6a0b8c3e9064f43d5c4cfb'}]
function fail(why){throw Error(why)}
// Extract only view fields from the normal reporter. Raw checkpoint paths, environment and process receipts stay local.
export function projectNativeStage0Status(s,root=process.cwd()){
  return projectStatus(s,runId,policy,approvedPolicy,links,root)
}

// The host records the worker's stderr separately from the worker-written failure file.
function correctedTimeoutReason(s,view,root){
  const n=view.currentSegment,run='.runtime/ai-painter/native-stage0-formal-training/'+correctedRun
  if(!root||view.status!=='failed_closed'||!integer(n,1,48)||view.segments!==n-1||s.sourceRunRoot!==run)return null
  const dir=run+'/segments/'+String(n).padStart(2,'0'),workerPath=dir+'/worker-failure.json'
  const mark=s.firstFailure
  if(mark?.path!==workerPath||!integer(mark.bytes,1,4096)||!(/^[0-9a-f]{64}$/).test(mark.sha256))return null
  try{
    const {read}=createEvolutionInputReader(root)
    const json=(file,limit=8192)=>JSON.parse(read(file,limit))
    const terminal=json(run+'/terminal.json'),ticket=json(dir+'/ticket.json')
    const heartbeat=json(dir+'/heartbeat.json')
    if(!isDeepStrictEqual(terminal,s.terminal)||!isDeepStrictEqual(ticket,s.lastSegmentTicket)||
      !isDeepStrictEqual(heartbeat,s.worker?.heartbeat)||view.pendingD===null||view.pendingG===null)return null
    const workerBytes=read(workerPath,mark.bytes)
    if(workerBytes.length!==mark.bytes||hash(workerBytes)!==mark.sha256)return null
    const diagnosis=verifyNativeQueryTimeout({terminal,ticket,heartbeat,worker:JSON.parse(workerBytes),
      pair:json(dir+'/pair-failure.json'),owner:json(dir+'/ownership.json',64*1024)},
      {segment:n,committed:view.committed,hostPid:view.hostPid,startedAt:view.startedAt,endedAt:view.endedAt,observedAt:view.sourceTime})
    return diagnosis ? '第 '+diagnosis.segment+' 段工作进程的 GPU 状态查询（nvidia-smi）超过 '+diagnosis.timeoutSeconds+' 秒，训练已保护停止。' : null
  }catch{return null}
}

export function projectCorrectedStage0Status(s,root){
  const key=correctedBatch(s?.runId)
  const batch=nativeReviewRuns[key]
  if(!batch)fail('报告身份或状态不符')
  const view=projectStatus(s,batch.runId,batch.policy,batch.policyHash,links.slice(0,1),root??process.cwd())
  const phases=s.qualifications
  if(!phases||Object.keys(phases).length!==admissionSteps.length)fail('缺少本次运行的准入检查记录')
  let closed=false
  const admission=admissionSteps.map(name=>{
    const status=phases[name]
    if(![null,'completed','failed_closed','reserved'].includes(status)||(closed&&status!==null))fail('准入顺序或状态不符')
    if(status!=='completed')closed=true
    return {name,status}
  })
  if(closed&&view.status!=='not_started')fail('准入未通过，不能确认本轮训练')
  return {...view,reviewBatch:nativeReviewBatchInfo(key),reason:correctedTimeoutReason(s,view,root)??view.reason,admission,
    stage1Parent:readStage1ParentEvidence(s,view,root??process.cwd(),batch)}
}

// A completed run has one final verdict shared by the report, review event and terminal.
export function verifyStage1FinalVerdict(terminal,receipt,report,reviewEvent){
  const passed=terminal.status==='training_completed_fixed_review_passed'
  assert(passed||terminal.status==='training_completed_fixed_review_failed')
  assert.equal(report.status,passed?'stage0_quality_passed':'stage0_quality_rejected')
  assert.equal(report.qualityPassed,passed)
  assert.equal(reviewEvent.qualityPassed,passed)
  assert.equal(terminal.reason.qualityPassed,passed)
  assert.equal(report.checkpointEligibleForSelection,true)
  assert.equal(terminal.reason.checkpointEligibleForSelection,true)
  assert.deepEqual(terminal.lastSealed,receipt.seal)
  // The frozen review uses fixed(path, hash). The service receipt additionally
  // records byte length, already checked against the seal file by bound().
  const {path,sha256}=receipt.seal
  assert.deepEqual(report.segmentSeal,{path,sha256})
  assert.deepEqual(reviewEvent.review,receipt.report)
  assert.deepEqual(terminal.reason.review,receipt.report)
}

// Stage1 preparation may inspect the producing stage's records without loading a checkpoint.
function readStage1ParentEvidence(s,view,root,{runId:correctedRun,policy:correctedPolicy,policyHash:correctedDigest}){
  const terminalStates=['failed_closed','stopped','training_completed_fixed_review_passed','training_completed_fixed_review_failed']
  if(!s.terminal)return {status:terminalStates.includes(view.status)?'evidence_unavailable':'awaiting_terminal'}
  const base='.runtime/ai-painter/native-stage0-formal-training/'+correctedRun
  try{
    const signed=readSignedResumption(root,{runId:correctedRun,policy:correctedPolicy,policyHash:correctedDigest})
    const run=signed?.runRoot??base
    const {read}=createEvolutionInputReader(root)
    const json=p=>JSON.parse(read(p,1024*1024))
    const bound=(ref,p)=>{
      assert.equal(ref.path,p)
      const bytes=read(p,1024*1024)
      assert.equal(hash(bytes),ref.sha256)
      if(ref.bytes!==undefined)assert.equal(bytes.length,ref.bytes)
      return JSON.parse(bytes)
    }
    const event=(id,source=run)=>{
      const record=json(source+'/events/'+id+'.json')
      assert.equal(record.eventId,id);assert.equal(record.runId,correctedRun);assert.equal(record.phase,'train')
      return record
    }
    const spec=bound({path:correctedPolicy,sha256:correctedDigest},correctedPolicy)
    const release=bound(spec.sourceRelease,spec.sourceRelease.path)
    assert.deepEqual(release.splits.train,spec.trainMembership)
    assert.deepEqual(release.splits.validation,spec.validationMembership)
    const opening=json(run+'/opening.json')
    assert.equal(opening.runId,correctedRun);assert.equal(opening.phase,'train')
    assert.deepEqual(opening.policy,s.policy);assert.equal(opening.startedAtUtc,view.startedAt)
    assert.equal(base,spec.service.realRunRoot);assert.equal(s.sourceRunRoot,run)
    const closed=event(signed?.clockAccepted?'terminal-owner-1689-1':'terminal')
    const terminal=bound(closed.source,run+(signed?.clockAccepted?'/replacements/owner-1689-1-terminal.json':'/terminal.json'))
    assert.deepEqual(terminal,s.terminal);assert.equal(terminal.status,closed.status)
    assert(terminalStates.includes(terminal.status))
    assert.equal(terminal.runId,correctedRun);assert.equal(terminal.phase,'train')
    assert.equal(terminal.atUtc,view.endedAt);assert.equal(terminal.sealedSegments,view.segments)
    assert.equal(terminal.sealedPairs,view.committed)
    const sealRoot=view.segments?segmentResumption(signed,view.segments)?.runRoot??base:base
    const last=String(view.segments).padStart(2,'0'),dir=sealRoot+'/segments/'+last
    let seal,worker
    if(view.segments){
      const commit=event('committed-'+last,sealRoot)
      assert.equal(commit.segment,view.segments);assert.equal(commit.endPair,view.committed)
      assert.deepEqual(commit.receipt,terminal.lastSealed)
      seal=bound(commit.receipt,dir+'/seal.json')
      assert.equal(seal.schema,'native-stage0-durable-segment-v1');assert.equal(seal.runId,correctedRun)
      assert.equal(seal.mode,'train');assert.equal(seal.segment,view.segments);assert.equal(seal.endPair,view.committed)
      assert.deepEqual(seal.checkpoint,terminal.mostRecentSealedCheckpoint)
      assert.equal(seal.checkpoint.path,dir+'/recovery.pt')
      const {path,bytes,sha256}=s.latestCheckpoint
      assert.deepEqual({path,bytes,sha256},seal.checkpoint)
      worker=bound(seal.result,dir+'/result.json')
      assert.equal(worker.runId,correctedRun);assert.equal(worker.policySha256,correctedDigest)
      assert.equal(worker.segment,view.segments);assert.equal(worker.phase,'train');assert.equal(worker.endPair,view.committed)
      const version=segmentResumption(signed,view.segments)?.numericRevision
      if(version)assert.equal(worker.numericRevision,version)
      assert.deepEqual(worker.counts,s.counts);assert.deepEqual(worker.checkpoint,seal.checkpoint)
    }else{
      assert.equal(terminal.lastSealed,null);assert.equal(terminal.mostRecentSealedCheckpoint,null)
    }
    const complete=view.segments===spec.budget.segments&&view.committed===spec.budget.maxG&&view.committed===spec.budget.maxD
    const epoch=spec.budget.epochs,finalDir=run+'/segments/'+spec.budget.segments
    const optional=p=>{try{return json(p)}catch(e){if(e.code==='ENOENT')return null;throw e}}
    const final=optional(finalDir+'/final-readback-seal.json')
    if(final){
      assert(complete)
      const verified=event('independent-final-readback')
      assert.deepEqual(verified.result,final.result);assert.deepEqual(verified.checkpoint,seal.checkpoint)
      const result=bound(final.result,finalDir+'/final-readback-result.json')
      const ownership=bound(final.ownership,finalDir+'/final-readback-ownership.json')
      const proof=ownership.receipt.proof
      assert.equal(ownership.ok,true);assert.equal(ownership.receipt.ownerClosed,true)
      assert.equal(ownership.receipt.cleanupConfirmed,true);assert.equal(ownership.receipt.guardReleaseConfirmed,true)
      assert.equal(proof.exitCode,0);assert.equal(proof.activeProcessesAfterCleanup,0)
      assert.equal(proof.rootPid,final.workerPid);assert.notEqual(final.workerPid,worker.workerPid)
      assert.equal(result.schema,'native-stage0-formal-final-readback-v1');assert.equal(result.policySha256,correctedDigest)
      for(const record of [result,final]){
        assert.equal(record.runId,correctedRun);assert.equal(record.phase,'verify_final');assert.equal(record.segment,view.segments)
        assert.equal(record.workerPid,proof.rootPid);assert.deepEqual(record.checkpoint,seal.checkpoint)
        assert.deepEqual(record.counts,worker.counts);assert.equal(record.optimizerUpdates,0)
        assert.deepEqual(record.modelForwards,{G:8,D:0})
      }
      const ticket=bound(result.ticket,finalDir+'/final-readback-ticket.json')
      assert.equal(ticket.runId,correctedRun);assert.equal(ticket.policySha256,correctedDigest)
      assert.equal(ticket.phase,'verify_final');assert.equal(ticket.segment,view.segments)
      assert.equal(ticket.startPair,view.committed);assert.equal(ticket.endPair,view.committed)
      assert.deepEqual(ticket.previous.receipt,terminal.lastSealed);assert.deepEqual(ticket.previous.checkpoint,seal.checkpoint)
      if(signed?.numericRevision)assert.equal(result.numericRevision,signed.numericRevision)
      assert.deepEqual(result.stateDigest,worker.stateDigest)
      assert.equal(result.rows.length,8)
      for(const [i,row] of result.rows.entries()){
        const saved=worker.validation.rows[i]
        assert.equal(row.sampleId,saved.sampleId);assert.deepEqual(row.originalValidationImage,saved.image)
        assert.equal(row.actualPngSha256,saved.image.sha256);assert.equal(row.actualRawRgbSha256,saved.rawRgbSha256)
        assert.equal(row.expectedRawRgbSha256,saved.rawRgbSha256)
      }
    }
    const receipt=optional(run+'/review/receipt-'+epoch+'.json')
    const passed=terminal.status==='training_completed_fixed_review_passed'
    const completed=passed||terminal.status==='training_completed_fixed_review_failed'
    if(completed)assert(complete&&final&&receipt)
    let reviewStatus='missing'
    if(receipt){
      assert(complete&&view.reviews.some(v=>v.epoch===epoch&&v.reviewAvailable))
      const observed=s.validation.find(v=>v.epoch===epoch)
      assert.deepEqual(receipt.report,observed.review);assert.deepEqual(receipt.seal,terminal.lastSealed)
      assert.deepEqual(receipt.checkpoint,seal.checkpoint)
      const reviewed=event('review-'+epoch)
      assert.deepEqual(reviewed.review,receipt.report)
      const report=bound(receipt.report,run+'/review/epoch-'+epoch+'.json')
      assert.deepEqual(report.checkpoint,seal.checkpoint);assert.deepEqual(report.workerResult,seal.result)
      assert.deepEqual(report.segmentSeal,{path:receipt.seal.path,sha256:receipt.seal.sha256})
      assert.equal(report.qualityPassed,reviewed.qualityPassed);reviewStatus=report.status
      if(completed)verifyStage1FinalVerdict(terminal,receipt,report,reviewed)
    }
    return {status:passed?'parent_evidence_complete':'blocked',sourceRelease:{sha256:spec.sourceRelease.sha256},
      terminalStatus:terminal.status,stopReason:view.reason,committed:view.committed,requiredPairs:spec.budget.maxG,
      finalReload:final?'recorded':'missing',fixedReview:reviewStatus,
      ...(passed?{checkpointSha256:seal.checkpoint.sha256}:{})}
  }catch{return {status:'evidence_unavailable'}}
}

// Bind the reporter's observation to the receipt the review page will open.
function fixedReviewAvailable(s,observation,root){
  const {epoch,review,source}=observation
  const base='.runtime/ai-painter/native-stage0-formal-training/'+s.runId
  const signed=readSignedResumption(root,{...currentRun,runId:s.runId})
  const run=segmentResumption(signed,epoch*2)?.runRoot??base
  if(!review||path.resolve(root)!==path.resolve(process.cwd())||s.sourceRunRoot!==(signed?.runRoot??base)||
    s.sealedSegments<epoch*2||observation.eligibility!==(epoch===12?'observation_only':'sole_selection_candidate'))return false
  try{
    const {read}=createEvolutionInputReader(root)
    const bytes=read(run+'/review/receipt-'+epoch+'.json',16384),receipt=JSON.parse(bytes)
    if(!isDeepStrictEqual(receipt.report,review))return false
    const seal=read(run+'/segments/'+(epoch*2)+'/seal.json',65536)
    if(hash(seal)!==receipt.seal.sha256||!isDeepStrictEqual(JSON.parse(seal).result,source))return false
    const batch=correctedBatch(s.runId)
    const opened=readDevelopmentReview({batch,epoch,token:hash(bytes)})
    return opened.rows.every((row,i)=>row.sample===observation.rows[i]?.sampleId)
  }catch{return false}
}

function projectStatus(s,runId,policy,approvedPolicy,links,root){
  if(s?.runId!==runId||s.phase!=='train'||s.source!=='local_native_stage0_service'||!statuses.has(s.status)||!date(s.snapshotAtUtc))fail('报告身份或状态不符')
  if(s.status==='not_started'||s.status==='initialization_incomplete'){
    if(s.sealedPairs!==0||s.startedAtUtc!==null)fail('未启动状态含训练更新')
    return {kind:'verified',runId,status:s.status,sourceTime:s.snapshotAtUtc,startedAt:null,endedAt:null,elapsedSeconds:null,committed:0,percentage:0,
      segments:0,currentSegment:null,epoch:null,hostPid:null,hostAlive:null,workerPid:null,workerOwned:false,pendingD:null,pendingG:null,heartbeatAt:null,workerPhase:null,
      reason:null,reviews:[],links}
  }
  if(!integer(s.sealedSegments,0,48)||s.sealedPairs!==s.sealedSegments*24||s.counts?.generator!==s.sealedPairs||s.counts.discriminator!==s.sealedPairs||
      s.policy?.path!==policy||s.policy.sha256!==approvedPolicy||!date(s.startedAtUtc)||!Number.isFinite(s.elapsedSeconds)||s.elapsedSeconds<0)fail('封存计数或正式合同不符')
  const n=s.currentSegment
  if(n!==null&&(!integer(n,1,48)||s.currentEpoch!==Math.ceil(n/2)))fail('当前段与轮次不符')
  const heartbeat=s.worker?.heartbeat
  const ticket=s.lastSegmentTicket
  // A D update may have completed while its matching G update is still running.
  // The two in-memory counts are deliberately kept apart from all durable pairs.
  let pendingD=null,pendingG=null,heartbeatAt=null,workerPid=null,workerPhase=null
  if(heartbeat&&ticket?.segment===n&&ticket.runId===runId&&heartbeat.runId===runId&&heartbeat.segment===n&&date(heartbeat.utc)){
    const {D,G}=heartbeat.completedInMemory??{},from=ticket.startPair,to=ticket.endPair
    if(integer(D,from,to)&&integer(G,from,to)&&integer(n,1,48)&&from===(n-1)*24&&to===n*24){
      pendingD=Math.max(0,D-s.sealedPairs);pendingG=Math.max(0,G-s.sealedPairs);heartbeatAt=heartbeat.utc
      workerPid=integer(heartbeat.workerPid,1,2**31-1)?heartbeat.workerPid:null
      workerPhase=nonempty(heartbeat.phase)?heartbeat.phase:null
    }
  }
  const term=s.terminal,reason=typeof term?.reason==='string'?term.reason:
    term?.reason&&typeof term.reason.qualityPassed==='boolean'?(term.reason.qualityPassed?'固定审核通过':'固定审核未通过'):null
  if(term&&term.status!==s.status)fail('终态记录与运行状态不符')
  const reviews=(s.validation??[]).map(v=>{
    if(![12,24].includes(v.epoch)||v.rows?.length!==8)fail('固定观察原件不完整')
    return {epoch:v.epoch,rows:v.rows.length,reviewAvailable:fixedReviewAvailable(s,v,root),eligibility:v.epoch===12?'observation':'selection'}
  })
  return {kind:'verified',runId,status:s.status,sourceTime:s.snapshotAtUtc,startedAt:s.startedAtUtc,endedAt:date(s.endedAtUtc)?s.endedAtUtc:null,
    elapsedSeconds:s.elapsedSeconds,committed:s.sealedPairs,percentage:Math.round(s.sealedPairs/1152*1000)/10,segments:s.sealedSegments,
    currentSegment:n,epoch:s.currentEpoch,hostPid:integer(s.host?.pid,1,2**31-1)?s.host.pid:null,hostAlive:typeof s.host?.alive==='boolean'?s.host.alive:null,
    workerPid,workerOwned:Boolean(s.worker?.currentlyOwned&&s.host?.alive),pendingD,pendingG,heartbeatAt,workerPhase,reason,reviews,links}
}

// The enclosing plan projection is synchronous. Share one bounded asynchronous read per polling interval
// across all tabs, and always show the reporter timestamp of the returned observation.
const cacheKey=Symbol.for('ai-pet-world.local-backup.native-stage0-status.236')
const emptyCache=()=>({pending:false,lastAttempt:0,last:null,problem:null})
const legacyCache=globalThis[cacheKey]??=emptyCache()
const observerContract='data/ai-painter/system-governance/ai-painter-native-stage0-qualification-v3.json'
const observerDigest='3ecb3b2d13ea02ceb38b4e32be7c0d71e89cf8fd65d3b79b8a9a563e5c916f78'
function verifyObserver(root,spec,resume,historyOnly){
  const raw=installedBytes(root,observerContract,32*1024)
  if(hash(raw)!==observerDigest)fail('资格报告程序登记已变化')
  const pack=JSON.parse(raw)
  if(pack.base.sha256!==currentRun.policyHash||pack.candidate!==spec.runId)fail('资格候选不符')
  const hostChange=pack.changes.find(c=>c.before.path===host)
  const original=spec.programs.find(p=>p.path===host)
  if(hostChange.before.sha256!==original.sha256||hostChange.after.path!==host)fail('历史报告程序身份不符')
  // Verify the actual report reader, never attribute its bytes to the historic run.
  // Status reads only. The execution verifier still requires the exact historical pack.
  // The 1683 execution is archived. Before 1689 acceptance, authenticate the
  // successor's read-only reporter separately from the signed historical data.
  let reporting=resume?.programs
  if(resume?.startPair===24){
    const manifest=installedBytes(root,'data/ai-painter/system-governance/ai-painter-native-stage0-formal-recovery-v30-1689.json',32768)
    if(hash(manifest)!=='0789b502ddc9c23b474fded3a7d651ae8dbfbc1a9337462ddddae61d0eb9218f')fail('接续报告程序清单不符')
    const next=JSON.parse(manifest)
    if(!isDeepStrictEqual(next.parentPermit,resume.permit))fail('历史接续身份不符')
    reporting=spec.programs.map(p=>next.publicationRepairs.find(row=>row.before.path===p.path)?.after??p).concat(next.additionalPrograms)
  }
  if(resume?.numericRevision){
    const file=resume.profile
    const bytes=installedBytes(root,file.path,65536)
    assert.equal(hash(bytes),file.sha256)
    const profile=JSON.parse(bytes)
    assert.deepEqual([profile.numericRevision,profile.candidate],[resume.numericRevision,spec.runId])
    for(const binding of profile.dependencies){
      const active=reporting.find(p=>p.path===binding.path)??binding
      if(historyOnly&&resume.archived){
        if(active.path.startsWith('src/'))assert.equal(hash(installedBytes(root,active.path,active.bytes)),active.sha256)
        const archive='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v30-1699-r3/prior/'
        const bytes=createEvolutionInputReader(root).read(archive+active.path,active.bytes)
        assert.equal(bytes.length,active.bytes)
        assert.equal(hash(bytes),active.sha256)
      }else assert.equal(hash(installedBytes(root,active.path,active.bytes)),active.sha256)
    }
    return
  }
  const dependencies=pack.dependencies.map(binding=>{
    const active=reporting?.find(program=>program.path===binding.path)
    if(active)return active
    if(binding.path==='src/server/local-backup/native-stage0-history.mjs'){
      if(binding.bytes!==12153||binding.sha256!=='26bf17a269287b9629f2978884f5d09bfe97cc278d80646df649960fc339e680')
        fail('历史批次读取器前身身份不符')
      return {path:binding.path,bytes:13774,sha256:'d91df9856b219edef51b382440e8499019037617e60f478017969f18218d1723'}
    }
    if(binding.path!=='scripts/lib/ai-painter-autonomous-package-decision-core-v3.mjs')return binding
    if(binding.bytes!==64112||binding.sha256!=='523b0e6a141ab5cf4c98bf17433153ae149c5204b2351389850392288305032d')
      fail('来源读取器前身身份不符')
    return {path:binding.path,bytes:65422,sha256:'37bb30f44e11574c5c1a3469d2a56252c98c075022170e9c6cebbd97304204a1'}
  })
  if(hostChange.after.bytes!==146972||hostChange.after.sha256!=='befece571e495bfe84b6b749d4f5e8356e1becf308c04a60a29f90131c018027')
    fail('历史资格报告程序前身身份不符')
  // Only the read-only observer accepts this successor. Keep the signed execution manifest unchanged.
  const reader={path:host,bytes:148864,sha256:'e864ad462c02878bbc375e75e2438c98b001d427395807d1663e1bee88f1cac0'}
  // Reporter only. Authenticate both sides of the paired supervisor changes.
  // Formal execution continues to use the exact programs in its signed spec.
  const observers=spec.programs.filter(p=>p.path!==host&&p.path.endsWith('.mjs')).map(binding=>{
    if(binding.path==='scripts/lib/ai-painter-owned-worker-v1.mjs'){
      if(binding.bytes!==10271||binding.sha256!=='0e15284e320123e361b49d8b28731559b31f45e3057ac8a6deac99d951672af6')
        fail('历史监管程序前身身份不符')
      return {path:binding.path,bytes:13032,sha256:'8ce42bd237c2b3895df7a100181e6ec44399e124de6e60c78af9015226d2986d'}
    }
    if(binding.path==='scripts/lib/ai-painter-owned-worker-native-v1.mjs'){
      if(binding.bytes!==5726||binding.sha256!=='bce9ab526a10e64ea34e8880230fad79458a78ac7b6b9d7bc2582a78629b1068')
        fail('历史监管适配程序前身身份不符')
      return {path:binding.path,bytes:7747,sha256:'f784611e8b0a3a6d6bc6cf3fa9da1b4cd4e12055bc29ec018adfd1ca9a8cb749'}
    }
    return binding
  })
  // A signed recovery authenticates the active host and its own module graph.
  // The historical reader and every independent qualification dependency
  // still need the checks above even when the old executable is not selected.
  // For the closed 840-pair run the signed sources were checked in the archive.
  // Only the installed read-only support files are used by that projection.
  const installed=historyOnly&&resume?.archived?
    dependencies.filter(d=>!d.path.endsWith('/native_stage0_qualification.py')&&!reporting.some(p=>p.path===d.path)):
    resume?[...dependencies,...reporting.filter(p=>p.path.endsWith('.mjs'))]:[reader,...dependencies,...observers]
  for(const binding of installed){
    const b=installedBytes(root,binding.path,binding.bytes)
    if(b.length!==binding.bytes||hash(b)!==binding.sha256)fail('现行报告程序或依赖校验失败')
  }
}
export const qualificationTask='WORLD-BASELINE-001'
export const qualificationRequest=qualificationTask+'/PLAN-02-005/native-stage0-qualification-v1'
export function qualificationView(q){
  if(!q)return undefined
  const labels={not_issued:'未签发，等待资格，GPU 未启动',issuing:'签发中，GPU 未启动',unresolved:'事务未确认，禁止重放',issued:'已签发，未消费，GPU 未启动',running:'执行中',stopping:'停止中',
    stopped:'已停止（中止）',failed_closed:'保护停机（失败）',interrupted:'宿主中断',completed:'仅隔离资格通过',unavailable:'无法核验'}
  const invalid={state:'unavailable',summary:'独立资格无法核验。',trainingGranted:false}
  if(!Object.hasOwn(labels,q.state)||q.trainingGranted!==false||
    (q.taskId!=null&&q.taskId!==qualificationTask)||(q.requestId!=null&&q.requestId!==qualificationRequest))return invalid
  if(q.state==='completed'&&(!q.id||q.accepted!==5||q.consumed!==true||q.cleanup!==true||q.exited!==true||
    q.added?.D!==1||q.added?.G!==1||q.restored?.D!==1||q.restored?.G!==1||q.checkpointAccepted===false))return invalid
  if(q.id!=null&&!/^[a-f0-9-]{36}$/.test(q.id))return invalid
  if(q.phase!=null&&!admissionSteps.includes(q.phase))return invalid
  if(['issued','running','stopping','stopped','failed_closed','interrupted'].includes(q.state)&&!q.id)return invalid
  if((q.state==='issued'&&q.consumed!==false)||(q.state==='running'&&q.consumed!==true))return invalid
  if(['not_issued','issuing','issued'].includes(q.state)&&(q.phase!=null||q.consumed===true||q.worker!=null))return invalid
  if(q.checkpointAccepted===true&&(!integer(q.accepted,4,5)||q.added?.D!==1||q.added?.G!==1))return invalid
  if(q.restored!=null&&(q.accepted!==5||q.restored.D!==1||q.restored.G!==1))return invalid
  if(q.cleanup===true&&q.exited!==true)return invalid
  let summary='独立资格'+labels[q.state]
  if(q.taskId)summary+=' · '+q.taskId
  const windowLabels={expired:'派发窗口已过期',not_open:'派发窗口尚未开放',unavailable:'缺少可核验的任务窗口',open:'派发窗口内'}
  if(['issued','not_issued'].includes(q.state)&&Object.hasOwn(windowLabels,q.windowState))
    summary+=' · '+windowLabels[q.windowState]
  let preflight=null,worker=null
  if(q.preflight!=null){
    const {at,resources,order}=q.preflight
    const resourceLabels={passed:'资源通过',blocked:'资源阻断',unknown:'资源未核验'}
    const orderLabels={verified:'工单已核验',blocked:'工单阻断',unknown:'工单未核验'}
    if(date(at)&&Object.hasOwn(resourceLabels,resources)&&Object.hasOwn(orderLabels,order)){
      preflight={at,resources,order}
      summary+=' · 上次资格预检 '+at+'，'+resourceLabels[resources]+'，'+orderLabels[order]
    }else summary+=' · 资格预检无法核验'
  }
  if(q.id&&q.state!=='unresolved'){
    if(![q.added?.D,q.added?.G].every(x=>[0,1,null].includes(x)))return invalid
    if(q.consumed===true)summary+=' · 已消费'
    if(q.consumed===false&&q.state!=='issued')summary+=' · 未消费，GPU 未启动'
    summary+=' · '+(q.phase??'尚未派发')
    const w=q.worker
    if(['running','stopping'].includes(q.state)&&q.consumed===true){
      if(w?.owned===true&&integer(w.pid,1,2**31-1)&&date(w.startedAt)&&w.phase===q.phase&&admissionSteps.includes(w.phase)){
        const heartbeatAt=date(w.heartbeatAt)&&Date.parse(w.heartbeatAt)>=Date.parse(w.startedAt)?w.heartbeatAt:null
        worker={pid:w.pid,startedAt:w.startedAt,phase:w.phase,owned:true,heartbeatAt}
        summary+=' · 工作进程 PID '+w.pid+' 已启动 '+w.startedAt+(heartbeatAt?'，运行心跳 '+heartbeatAt:'，运行心跳未确认')
      }else summary+=' · 工作进程运行未确认'
    }
    summary+=' · 本次累计 D '+(q.added.D??'未知')+' / G '+(q.added.G??'未知')
    if(q.checkpointAccepted===true)summary+=' · 断点保存已核验'
    if(q.restored?.D===1&&q.restored?.G===1&&q.accepted===5)summary+=' · 断点恢复 D/G 1/1，恢复新增 0/0'
    if(q.stopRequestedAt)summary+=' · 已收到停止请求'
    if(q.firstError)summary+=' · 原件含首错记录'
    if(q.exited===true)summary+=' · 已退出'
    summary+=q.cleanup===true?' · 已确认清场':' · 清场未确认'
  }
  if(q.historicalMismatch===true)summary+='。历史资格结果 D/G 为 1/1，末次心跳与结果不一致'
  if(q.historicalMismatch===null)summary+='。历史资格心跳无法核验'
  return {state:q.state,windowState:q.windowState,id:q.id,taskId:q.taskId,requestId:q.requestId,preflight,worker,
    consumed:q.consumed,phase:q.phase,added:q.added,accepted:q.accepted,restored:q.restored,checkpointAccepted:q.checkpointAccepted,
    stopRequestedAt:q.stopRequestedAt,cleanup:q.cleanup,exited:q.exited,historicalMismatch:q.historicalMismatch,
    trainingGranted:false,summary:summary+'。不计入正式训练。'}
}

const correctedCache=globalThis[Symbol.for('ai-pet-world.local-backup.'+currentRun.policyHash+'.'+observerDigest+'.official-recovery')]??=emptyCache()
function installedBytes(root,relative,limit){
  const file=path.join(root,relative),st=fs.lstatSync(file)
  if(!st.isFile()||st.nlink!==1||st.size<=0||st.size>limit||fs.realpathSync.native(file).toLowerCase()!==file.toLowerCase())fail('报告程序文件边界不符')
  return fs.readFileSync(file)
}
export function projectStage0Continuation(base,s){
  if(base.kind!=='verified'||base.status!=='failed_closed'||s?.runId!==runId||s.dispatchId!=='resource-continuation-236'||
    s.oldTerminal?.path!==originalStop.path||s.oldTerminal.sha256!==originalStop.sha256||!date(s.sourceTime)||
    s.deadlineUtc!=='2026-11-03T08:09:02.105Z'||!continuationStatuses.has(s.status)||
    !integer(s.completedPairs,312,1152)||s.completedPairs%24!==0)fail('接续身份、原终态或更新数不符')
  if(s.status==='not_started'){
    if(base.committed!==312||s.completedPairs!==312)fail('未启动的接续含新封存')
    return base
  }
  if(!integer(s.segment,13,48)||!base.endedAt)fail('接续分段或原停机时点缺失')
  const alive=s.hostAlive===true&&s.activeProof?.identityVerified===true&&integer(s.activePid,1,2**31-1)&&s.activePid===s.activeProof.pid
  if(['running','waiting_resources'].includes(s.status)&&!alive)fail('接续宿主缺少实际存活身份')
  const terminal=s.terminal,endedAt=terminal?.atUtc??null
  if(terminal&&(!date(endedAt)||terminal.status!==s.status||terminal.completedPairs!==s.completedPairs))fail('接续终态不符')
  const end=endedAt??s.sourceTime
  const worker=alive&&integer(s.workerPid,1,2**31-1)?s.workerPid:null
  const sameSample=worker!==null&&worker===base.workerPid&&s.segment===base.currentSegment&&s.completedPairs===base.committed
  return {...base,status:s.status==='running'?'active':s.status,sourceTime:s.sourceTime,endedAt,
    elapsedSeconds:Math.max(0,(Date.parse(end)-Date.parse(base.startedAt))/1000),committed:s.completedPairs,percentage:Math.round(s.completedPairs*1000/1152)/10,
    segments:s.completedPairs/24,currentSegment:s.segment,epoch:Math.ceil(s.segment/2),hostPid:alive?s.activePid:null,hostAlive:s.hostAlive??null,
    workerOwned:worker!==null,workerPid:worker,pendingD:sameSample?base.pendingD:null,pendingG:sameSample?base.pendingG:null,heartbeatAt:sameSample?base.heartbeatAt:null,workerPhase:sameSample?base.workerPhase:null,
    reason:s.status==='waiting_resources'?'等待达到原资源门槛，尚未签发这一段训练票据。':s.status==='failed_closed'?'接续已保护停机，请查看本地运行记录。':null,
    previousStop:{endedAt:base.endedAt,committed:312},waitingResource:s.waiting&&date(s.waiting.observedAtUtc)&&
      [s.waiting.hostFreeBytes,s.waiting.minHostFreeBytes,s.waiting.diskFreeBytes,s.waiting.minDiskFreeBytes].every(n=>integer(n,0,Number.MAX_SAFE_INTEGER))?
      {at:s.waiting.observedAtUtc,ram:s.waiting.hostFreeBytes,minRam:s.waiting.minHostFreeBytes,disk:s.waiting.diskFreeBytes,minDisk:s.waiting.minDiskFreeBytes}:null,
    links:[...base.links,{label:'首次停机与原始断点',href:'/local-backup/work/codex-bb7cd694064788f4c02c05fac82973eb49f6c7c054961370a279e12fe497dbe8'}]}
}
function report(root,file,args=[],action='--status'){
  return new Promise((resolve,reject)=>execFile(process.execPath,[path.join(root,file),...args,action],{cwd:root,encoding:'utf8',windowsHide:true,timeout:12000,maxBuffer:2*1024*1024},
    (err,stdout)=>{try{if(err)throw Error('本地程序读取失败，请查看运行原件');resolve(JSON.parse(stdout))}catch(e){reject(e)}}))
}
export async function readNativeQualificationForWork(root){
  verifyCorrectedReporter(root)
  const raw=await report(root,entry,['--candidate',currentRun.runId],'--qualification-status')
  verifyCorrectedReporter(root)
  return raw
}
// Never run a replaced executable as a historical reporter. Reconstruct the
// last closed run only from the sealed state, failed attempt and fixed review.
function archivedStatus(root,resume){
  const {opening,runRoot,archived:terminal}=resume
  const {read}=createEvolutionInputReader(root)
  const json=file=>JSON.parse(read(runRoot+'/'+file,1024*1024))
  const n=terminal.unconfirmedSegment
  const ticket=json('segments/'+n+'/ticket.json')
  const heartbeat=json('segments/'+n+'/heartbeat.json')
  const failure=gradientStopEvidence(root,terminal,resume)
  assert(failure&&failure.segment===n)
  assert.deepEqual(heartbeat.completedInMemory,{D:failure.D,G:failure.G})
  const prior=segmentResumption(resume,24).runRoot
  const mid=file=>JSON.parse(read(prior+'/'+file,1024*1024))
  const seal=mid('segments/24/seal.json'),record=mid('segments/24/result.json')
  const receipt=mid('review/receipt-12.json')
  const endedAtUtc=terminal.atUtc,startedAtUtc=opening.startedAtUtc
  const pairs=terminal.sealedPairs
  return {source:'local_native_stage0_service',phase:'train',sourceRunRoot:runRoot,runId:terminal.runId,
    startedAtUtc,endedAtUtc,runDeadlineUtc:opening.runDeadlineUtc,snapshotAtUtc:new Date().toISOString(),
    elapsedSeconds:(Date.parse(endedAtUtc)-Date.parse(startedAtUtc))/1000,terminal,status:terminal.status,
    counts:{generator:pairs,discriminator:pairs},policy:opening.policy,sealedPairs:pairs,sealedSegments:terminal.sealedSegments,
    currentSegment:n,currentEpoch:Math.ceil(n/2),latestCheckpoint:terminal.mostRecentSealedCheckpoint,
    host:{alive:false},worker:{currentlyOwned:false,heartbeat},lastSegmentTicket:ticket,
    validation:[{epoch:12,source:seal.result,review:receipt.report,eligibility:'observation_only',rows:record.validation.rows}]}
}
async function currentProjection(root,corrected){
  if(corrected){
    const resume=readSignedResumption(root,currentRun)
    const result=resume?.runRoot.endsWith('/owner-1699-r4') && fs.existsSync(path.join(root,resume.runRoot,'terminal.json'))?
      readSealedHistory(root,'v30'):resume?.archived?archivedStatus(root,resume):
      await report(root,entry,['--candidate',currentRun.runId,...(resume?[resume.flag]:[])])
    if(resume){
      const again=readSignedResumption(root,currentRun)
      if(!isDeepStrictEqual(again,resume)||result.sourceRunRoot!==resume.runRoot||
         result.startedAtUtc!==resume.opening.startedAtUtc||result.runDeadlineUtc!==resume.opening.runDeadlineUtc||
         result.sealedPairs<resume.startPair||
         (result.currentSegment>1&&result.lastSegmentTicket&&!isDeepStrictEqual(result.lastSegmentTicket.recovery?.permit,segmentResumption(resume,result.currentSegment)?.permit)))
        fail('恢复报告与正式签发不符')
      result.qualifications=resume.qualifications
    }
    if(result.runId!==currentRun.runId)fail('返回的训练批次与当前登记不符')
    const limits=verifyCorrectedReporter(root,!!resume?.archived)
    const view=projectCorrectedStage0Status(result,root)
    view.numericRevision=resume?.numericRevision??'v30-original'
    const detail=gradientStop(root,result.terminal,resume)
    if(detail)view.reason=detail
    view.qualification=resume?{state:'completed',summary:'独立资格已完成。V30 正式恢复单独签发，起点 '+resume.startPair+' 对，数值版本 '+view.numericRevision+'。',trainingGranted:false}:qualificationView(result.qualification)
    if(!result.terminal&&view.hostAlive&&!view.workerOwned&&['active','waiting_resources','recovering'].includes(view.status)){
      const runtime=readRecoveryState(root,resume,view.committed)
      if(runtime&&['waiting_resources','recovering'].includes(runtime.status)){
        view.status=runtime.status
        view.reason=runtime.detail
        view.nextCheckUtc=runtime.nextCheckUtc
        view.shortfallBytes=runtime.shortfallBytes
        view.currentSegment=Math.min(48,view.segments+1)
        view.epoch=Math.ceil(view.currentSegment/2)
        view.pendingD=view.pendingG=view.heartbeatAt=view.workerPhase=view.workerPid=null
      }
    }
    const ticket=result.lastSegmentTicket
    // A guard alone may belong to a final verifier or to an earlier segment.
    view.segmentBound=Boolean(view.status==='active'&&view.workerOwned&&view.workerPid&&view.heartbeatAt&&
      result.worker.guardIdentity&&result.worker.nativeOwnerPid&&ticket?.phase==='train'&&
      ticket.policySha256===currentRun.policyHash&&ticket.ownerRunnerPid===view.hostPid&&
      view.currentSegment===view.segments+1&&view.pendingG<=view.pendingD&&view.pendingD-view.pendingG<=1)
    if(view.status==='not_started'&&view.admission.every(item=>item.status===null||item.status==='completed')){
      const disk=fs.statfsSync(root)
      const reading={at:new Date().toISOString(),ram:os.freemem(),minRam:limits.minimumHostEntryGiB*2**30,
        disk:disk.bavail*disk.bsize,minDisk:limits.minimumDiskMiB*2**20}
      if(reading.ram<reading.minRam||reading.disk<reading.minDisk)view.waitingResource=reading
    }
    return view
  }
  const base=projectNativeStage0Status(await report(root,entry),root)
  if(base.status!=='failed_closed'||!fs.existsSync(path.join(root,continuationPolicy)))return base
  const bytes=installedBytes(root,continuationPolicy,128*1024)
  if(hash(bytes)!==approvedContinuationPolicy)fail('接续合同尚未与工作台登记的版本匹配')
  const spec=JSON.parse(bytes)
  if(spec.dispatchId!=='resource-continuation-236'||spec.runId!==runId||spec.oldTerminal?.sha256!==originalStop.sha256||
     spec.originalPolicy?.sha256!==approvedPolicy||spec.originalPolicy?.path!==policy||spec.entry?.path!==continuationEntry||
     spec.activationRoot!=='.runtime/ai-painter/native-stage0-formal-training/'+runId+'/continuations/resource-continuation-236')fail('接续合同与原运行不符')
  if(!fs.existsSync(path.join(root,spec.activationRoot)))return base
  // Only fixed repository programs may be used by the dashboard, and only after
  // the controller has bound the installed bytes and original terminal evidence.
  const code=[continuationEntry,...['host','proof','resources'].map(n=>'scripts/lib/native-stage0-continuation-'+n+'.mjs')]
  for(const file of code){
    const bound=spec.sources?.find(r=>r.path===file)
    if(!bound||hash(installedBytes(root,file,256*1024))!==bound.sha256)fail('接续报告程序与登记不符')
  }
  return projectStage0Continuation(base,await report(root,continuationEntry))
}
export function projectNativeStage0Polling(cache,now){
  const sinceAttempt=now-cache.lastAttempt
  const shouldPoll=!cache.pending&&(sinceAttempt<0||sinceAttempt>=14500)
  const age=cache.last?now-Date.parse(cache.last.sourceTime):null
  // A wall-clock rollback is not evidence that the worker stopped or that a
  // future observation is fresh. Keep the cached source intact for diagnosis.
  if(cache.last&&(!date(cache.last.sourceTime)||!Number.isFinite(age)||age<0)){
    return {shouldPoll,view:{kind:'unavailable',message:'训练报告观察时间异常，无法确认当前训练状态。'}}
  }
  const view=cache.last&&age<45000?cache.last:
    cache.problem?{kind:'unavailable',message:cache.problem}:{kind:'reading',message:'正在读取本地正式训练服务，结果随看板刷新。'}
  return {shouldPoll,view}
}
function verifyCorrectedReporter(root,historyOnly=false){
  const {policy:correctedPolicy,policyHash:correctedDigest,runId:correctedRun}=currentRun
  const bytes=installedBytes(root,correctedPolicy,256*1024)
  if(hash(bytes)!==correctedDigest)fail('修正数据批次的正式合同已变化')
  const spec=JSON.parse(bytes)
  if(spec.runId!==correctedRun||spec.service.runId!==correctedRun)fail('正式训练批次不符')
  verifyObserver(root,spec,readSignedResumption(root,currentRun),historyOnly)
  return spec.service.resourceLimits
}
export function readNativeStage0TrainingProgress(projectRoot){
  if(path.resolve(projectRoot)!==path.resolve(process.cwd()))return null
  const historicalStop=readNativeStage0HistoricalStop(projectRoot)
  const corrected=correctedBatches.some(key=>fs.existsSync(path.join(projectRoot,nativeReviewRuns[key].policy)))
  const view=pollStage0(projectRoot,corrected,historicalStop)
  return view?{...view,historicalStop}:null
}

// Only the explicitly selected native service can contribute a console observation.
// Reuse the workbench poll, without historical discovery, links, or review artifacts.
export function readDashboardNativeTraining(projectRoot){
  if(path.resolve(projectRoot)!==path.resolve(process.cwd()))return null
  const v32='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-supervision-v32'
  if(fs.existsSync(path.join(projectRoot,v32,'handover.json'))){
    try{
      const {training:t,service,inheritance,joint}=inheritedPainting()
      if(!service||!t||!joint)return {kind:'reading'}
      const live=t.status==='active'&&service.liveCard&&service.formalGranted&&service.phase==='formal'
      return {kind:'verified',source:'local_native_stage0_v32',...service,
        sourceTime:service.verifiedAt,status:t.status==='active'&&!live?'reading':t.status,
        committed:t.committed,epoch:t.epoch,segments:t.segment,currentSegment:t.committed===1152?null:Math.floor(t.committed/24)+1,
        checkpoint:t.checkpoint,reason:t.detail,heartbeatAt:t.heartbeatAt,
        qualification:{summary:(service.formalGranted?'已获正式训练资格。':inheritance.summary.detail)+' 零更新 '+joint.zero+'/48'},pendingG:joint.live,pendingD:joint.liveD,
        workerOwned:false,hostAlive:null,workerPid:null,hostPid:null,workerPhase:t.phase,segmentBound:false}
    }catch{return {kind:'unavailable'}}
  }
  return readCurrentNativeTraining(projectRoot)
}

// The legacy workbench selects its own registered batch. Never substitute a
// different run when reading a historical handoff.
export function readCurrentNativeTraining(projectRoot){
  if(path.resolve(projectRoot)!==path.resolve(process.cwd()))return null
  if(!fs.existsSync(path.join(projectRoot,currentRun.policy))){
    return fs.existsSync(path.join(projectRoot,nativeHistoryRoot(currentRun.runId)))?{kind:'unavailable'}:null
  }
  const view=pollStage0(projectRoot,true,null)
  if(!view||view.kind!=='verified')return {kind:view?.kind==='reading'?'reading':'unavailable'}
  if(view.runId!==currentRun.runId)return {kind:'unavailable'}
  const {runId,status,sourceTime,startedAt,endedAt,committed,segments,currentSegment,epoch,hostPid,hostAlive,
    workerOwned,workerPid,workerPhase,heartbeatAt,pendingG,pendingD,segmentBound}=view
  return {kind:'verified',source:'local_native_stage0_service',runId,status,sourceTime,startedAt,endedAt,
    committed,segments,currentSegment,epoch,hostPid,hostAlive,workerOwned,workerPid,workerPhase,heartbeatAt,
    pendingG,pendingD,segmentBound,numericRevision:view.numericRevision,reason:view.reason,qualification:view.qualification,nextCheckUtc:view.nextCheckUtc,shortfallBytes:view.shortfallBytes}
}
function pollStage0(projectRoot,corrected,historicalStop){
  const cache=corrected?correctedCache:legacyCache
  try{
    if(corrected)verifyCorrectedReporter(projectRoot,true)
    else{
      const bytes=installedBytes(projectRoot,policy,256*1024)
      if(hash(bytes)!==approvedPolicy)fail('正式训练合同已变更')
      const spec=JSON.parse(bytes).service
      for(const [key,file] of [['entry',entry],['host',host]]){
        if(spec[key].path!==file||hash(installedBytes(projectRoot,file,128*1024))!==spec[key].sha256)fail('本地训练报告程序与登记不符')
      }
    }
  }catch(err){return err.code==='ENOENT'&&historicalStop&&historicalStop.status!=='verified'?null:
    {kind:'unavailable',message:'无法校验本地正式训练报告程序。'}}
  const now=Date.now()
  const {shouldPoll,view}=projectNativeStage0Polling(cache,now)
  if(shouldPoll){
    cache.pending=true;cache.lastAttempt=now
    currentProjection(projectRoot,corrected).then(v=>{cache.last=v;cache.problem=null}).catch(e=>{cache.problem=e.message;cache.last=null}).finally(()=>{cache.pending=false})
  }
  return view
}
