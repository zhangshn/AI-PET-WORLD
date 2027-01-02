// Read the closed historical reports from their own records. No worker entry,
// dynamic module loading, live launch permission or writes in this adapter.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'
import {nativeReviewRuns} from './native-stage0-history.mjs'
import {readSignedResumption,segmentResumption} from './native-stage0-v30-recovery-status.mjs'

const runner='cce419944ba1ee8cace684244a303ef7ee456a94137f7123068bfb0041a97847'
const archive='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v32-1717/resume-1720/'
const keys={
  v9:['77cfc6a2fecb000865ba4e1749a6aa71e4879efe812c9c454dd88b0cf72cda83','3204f4376510aaf8d9ab0853b86cbb73b0c6bb6198498126b670018a729746c6'],
  v10:['3bc6a3aa9d29a5c450566387a1a1fd7ea3c3ce5ee68b048d706eced84e6df931','31810f971a2262e29c495dd58b83600e35960e1e94676303fda54c3ea97fb297'],
  v30:['f382eedf6612a1142c62382f2333c31ca4a920c30ee41c034bc9fa6a02968740','412867e312205100e88957ed2f4a9b3977e26880045361a97224d220f0668986']
}
const hash=data=>createHash('sha256').update(data).digest('hex')
const two=n=>String(n).padStart(2,'0')

export function readSealedHistory(root,version){
  assert(Object.hasOwn(keys,version))
  const {read}=createEvolutionInputReader(root)
  const refs=[]
  const row=(file,pin)=>{
    const bytes=read(file,4*1024*1024)
    const ref={path:file,bytes:bytes.length,sha256:hash(bytes)}
    if(pin){
      assert.equal(pin.path,file)
      assert.equal(pin.sha256,ref.sha256)
      if(pin.bytes!=null)assert.equal(pin.bytes,ref.bytes)
    }
    refs.push(ref)
    return {data:JSON.parse(bytes),ref}
  }
  const batch=nativeReviewRuns[version],{runId}=batch
  const resume=version==='v30'?readSignedResumption(root,batch):null
  const base='.runtime/ai-painter/native-stage0-formal-training/'+runId
  const dir=resume?.runRoot??base
  const folder=n=>resume?(segmentResumption(resume,n)?.runRoot??base):dir
  const {data:open}=row(dir+'/opening.json')
  const {data:terminal,ref}=row(dir+'/terminal.json')
  assert.equal(ref.sha256,keys[version][0])
  assert.equal(terminal.runId,runId)
  assert.equal(open.policy.sha256,batch.policyHash)
  row(batch.policy,open.policy)
  assert.deepEqual(row(dir+'/events/terminal.json').data.source,ref)
  assert.equal(hash(read(archive+runner+'.source',65536)),runner)
  const path=dir+'/launches/formal-native-stage0-gpu-1/'
  const attempt=row(path+'spawn-attempt.json').data
  const launch=row(path+'launch-receipt.json').data
  const exit=row(path+'background-process-terminal.json').data
  for(const x of [attempt,launch]){
    assert.equal(x.runnerSha256,runner)
    assert.equal(x.runnerPath,'scripts/run-native-stage0-formal-training.mjs')
    assert.deepEqual(x.runnerArgs,['--candidate',runId,...(resume?[resume.flag]:[]),'--serve','1'])
  }
  for(const field of ['commandIdentitySha256','runnerSha256','processId','processStartIdentity','launchIdentity']){
    assert.equal(exit[field],launch[field])
  }
  assert.equal(exit.status,version==='v9'?'background_runner_failed_closed':'runner_process_exited')
  const qualifications={}
  for(const name of ['cpu','gpu-first24','gpu-last24','pair','restore']){
    const q=row(base+'-qualification/'+name+'-'+batch.policyHash+'/terminal.json').data
    assert(q.status==='completed'&&q.runId===runId&&q.policy.sha256===batch.policyHash)
    qualifications[name]=q.status
  }
  if(resume)assert.deepEqual(qualifications,resume.qualifications)
  const validation=[]
  let previous=null,checkpoint
  for(let i=1;i<=terminal.sealedSegments;i++){
    const prior=folder(i),segment=prior+'/segments/'+two(i)+'/'
    const {data:s,ref:digest}=row(segment+'seal.json')
    assert(s.runId===runId&&s.segment===i&&s.endPair===i*24)
    if(previous)assert.equal(s.previousSealSha256,previous.sha256)
    previous=digest
    const ticket=row(segment+'ticket.json',s.ticket).data
    assert(ticket.segment===i&&ticket.runId===runId)
    const result=row(segment+'result.json',s.result).data
    row(segment+'ownership.json',s.ownership)
    assert(/^\.runtime\/ai-painter\/owned-worker-guards\/[a-f0-9-]+-native\/cleanup-observation\.json$/.test(s.nativeCleanup.path))
    assert.equal(row(s.nativeCleanup.path,s.nativeCleanup).data.activeProcessesAfterCleanup,0)
    checkpoint=s.checkpoint
    if(i%24===0){
      const epoch=i/2,receipt=row(prior+'/review/receipt-'+epoch+'.json').data
      row(prior+'/review/epoch-'+epoch+'.json',receipt.report)
      validation.push({epoch,source:s.result,review:receipt.report,eligibility:result.validation.eligibility,rows:result.validation.rows})
    }
  }
  assert.deepEqual(checkpoint,terminal.mostRecentSealedCheckpoint)
  const n=terminal.unconfirmedSegment??terminal.sealedSegments
  const ticket=row(dir+'/segments/'+two(n)+'/ticket.json').data
  const heartbeat=row(dir+'/segments/'+two(n)+'/heartbeat.json').data
  assert.equal(hash(JSON.stringify(refs)),keys[version][1],'historical source inventory changed')
  const startedAtUtc=open.startedAtUtc,endedAtUtc=terminal.atUtc
  return {runId,source:'local_native_stage0_service',phase:'train',sourceRunRoot:dir,status:terminal.status,terminal,
    qualifications,startedAtUtc,endedAtUtc,elapsedSeconds:(Date.parse(endedAtUtc)-Date.parse(startedAtUtc))/1000,
    runDeadlineUtc:open.runDeadlineUtc,snapshotAtUtc:new Date().toISOString(),policy:open.policy,
    counts:{generator:terminal.sealedPairs,discriminator:terminal.sealedPairs},sealedPairs:terminal.sealedPairs,
    sealedSegments:terminal.sealedSegments,currentSegment:n,currentEpoch:Math.ceil(n/2),latestCheckpoint:checkpoint,
    host:{alive:false},worker:{currentlyOwned:false,heartbeat},lastSegmentTicket:ticket,validation,
    stageAdvanceAllowed:false,worldEntryAllowed:false}
}
