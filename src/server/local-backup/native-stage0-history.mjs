import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import fs from 'node:fs'
import path from 'node:path'
import {withReadHandle} from '../read-handle.mjs'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'
import registered from './native-stage0-batches.json' with {type:'json'}

const runId='stage0-native-256-formal-229',run='.runtime/ai-painter/native-stage0-formal-training/'+runId
const openingSha='dd63aa4efbe7e54116a8f443943e9794a71fa4952757c9b7bbc72af19b17de27'
const terminalSha='3cb0712c1da6921fe6c5d370445679f8895328d51f096ecaa49de19ce3888fa1'
const policyPath='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v1.json'
const policySha='3f00ea5bb99997ddbdd4f051b424bd9177b1305591504874394370be461887e1'
function validateBatches(data){
  assert(Array.isArray(data.batches)&&data.batches.length<=128,'native training batch list')
  const runs=Object.create(null)
  for(const {batch,label,runId,policy,policyHash} of data.batches){
    assert(typeof batch==='string'&&/^v[1-9]\d{1,5}$/.test(batch)&&!runs[batch],'native training batch identity')
    assert.equal(runId,'stage0-native-256-support-structure-'+batch)
    assert.equal(policy,'data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-'+batch+'.json')
    assert(typeof label==='string'&&label.length>0&&label.length<=100)
    assert(typeof policyHash==='string'&&/^[0-9a-f]{64}$/.test(policyHash))
    runs[batch]=Object.freeze({label,runId,policy,policyHash})
  }
  assert(typeof data.current==='string'&&runs[data.current],'native training current batch')
  return runs
}

export const currentNativeBatch=registered.current
// The workbench serves fixed reviews only for these registered runs.
export const nativeReviewRuns=Object.freeze({
  historical:Object.freeze({runId,policy:policyPath,policyHash:policySha}),
  ...validateBatches(registered),
  v9:Object.freeze({label:'V9 修正数据批次',runId:'stage0-native-256-support-structure-v9',
    policy:'data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v9.json',
    policyHash:'aae63fc1f8196bf0b804633a733e7213236239b486be9601fa1f86c0b1e29a50',
    terminalEventSha256:'b303410ac9464f511894261270bf35113c4b120fe966d3cc5a7f527a0458a38b',
    // Independent historical capture of the service's firstFailure and its stop evidence.
    // Used only for this terminal's optional diagnosis, never execution or registration.
    stopReadback:Object.freeze({
      path:'.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v9-device-and-formal-rXWNL8/stop-readback.json',
      sha256:'fa3e301d22db4eb9c361e5302b207a86d0f6f531e7beff2914ba23eea6963c28',
    })}),
})
// One set of explicit batch selectors for the console, workbench and image API.
// The original 229 records are only available through the legacy, omitted selector.
export const nativeReviewBatches=Object.freeze(Object.keys(nativeReviewRuns).filter(key=>key!=='historical'))
// The scanner needs only the installed batch list. Keep runtime mount
// checks on the separate evidence reader used for actual stop records.
function installedManifest(){
  const root=fs.realpathSync(process.cwd())
  const segments=['src','server','local-backup','native-stage0-batches.json']
  const file=path.join(root,...segments)
  const checked=()=>{
    let name=root
    for(const part of segments){
      name=path.join(name,part)
      const stat=fs.lstatSync(name,{bigint:true})
      assert(!stat.isSymbolicLink(),'linked native manifest path')
      if(name===file){
        assert(stat.isFile()&&stat.nlink===1n&&stat.size<=65536n,'native manifest file')
        assert.equal(fs.realpathSync(file),file,'native manifest resolution')
        return stat
      }
      assert(stat.isDirectory(),'native manifest directory')
    }
  }
  const before=checked()
  const verify=stat=>{
    assert(stat.isFile()&&stat.nlink===1n&&stat.dev===before.dev&&stat.ino===before.ino&&
      stat.size===before.size&&stat.mtimeNs===before.mtimeNs&&stat.ctimeNs===before.ctimeNs,
    'native manifest changed during read')
  }
  return withReadHandle(file,fd=>{
    verify(fs.fstatSync(fd,{bigint:true}))
    const data=Buffer.alloc(Number(before.size)+1)
    let offset=0
    while(offset<data.length){
      const n=fs.readSync(fd,data,offset,data.length-offset,offset)
      if(!n)break
      offset+=n
    }
    verify(fs.fstatSync(fd,{bigint:true}))
    verify(checked())
    assert.equal(offset,Number(before.size),'native manifest read length')
    return data.subarray(0,offset)
  })
}

// The long-lived observer must not depend on Node's import cache. Always
// read the installed registry, never a file under a caller-supplied history root.
export function readNativeScanBatches(){
  const bytes=installedManifest()
  const runs=validateBatches(JSON.parse(bytes))
  for(const key of nativeReviewBatches){
    if(key!=='v9')assert.equal(runs[key]?.policyHash,nativeReviewRuns[key].policyHash,'installed batch binding changed')
  }
  return {...runs,v9:nativeReviewRuns.v9}
}
// Only registered service runs can supply a native receipt or a review path.
export const nativeHistorySources=Object.freeze({
  directory:'.runtime/ai-painter/native-stage0-formal-training',
  ledger:'.runtime/ai-painter/training-process-ledger/latest.json',
})
const registeredNativeRoots=new Map(nativeReviewBatches.map(key=>{
  const {runId}=nativeReviewRuns[key]
  return [runId,nativeHistorySources.directory+'/'+runId]
}))
export function nativeHistoryRoot(id){
  if(registeredNativeRoots.has(id))return registeredNativeRoots.get(id)
  assert(Object.values(readNativeScanBatches()).some(item=>item.runId===id),'unregistered native training run')
  return nativeHistorySources.directory+'/'+id
}
export function nativeBatchBinding(key) {
  if(nativeReviewBatches.includes(key))return nativeReviewRuns[key]
  if(typeof key!=='string'||!/^v[1-9]\d{1,5}$/.test(key))return null
  return readNativeScanBatches()[key]??null
}
export function nativeReviewBatchInfo(key) {
  const binding=nativeBatchBinding(key)
  if(!binding)return null
  const {runId,label}=binding
  return {key,runId,label:label??key.toUpperCase()}
}
const hash=b=>createHash('sha256').update(b).digest('hex')

// Shared classification for a live status projection and a sealed history detail.
const telemetryTimeout = "Command '['nvidia-smi', '--query-gpu=uuid,memory.total,memory.used,memory.free,temperature.gpu', '--format=csv,noheader,nounits']' timed out after 4 seconds"
const integer = (value,min,max) => Number.isSafeInteger(value) && value >= min && value <= max
const timestamp = value => typeof value === 'string' && value.length <= 48 && Number.isFinite(Date.parse(value))

export function verifyNativeQueryTimeout({terminal,ticket,heartbeat,worker,pair,owner}, context) {
  const {runId,policyHash} = nativeReviewRuns.v9
  const {segment,committed,hostPid,startedAt,endedAt,observedAt} = context
  if (!integer(segment,1,48) || committed !== (segment-1)*24 ||
      terminal.runId !== runId || terminal.phase !== 'train' || terminal.status !== 'failed_closed' ||
      terminal.reason !== 'owned worker failed or cleanup unconfirmed' || terminal.atUtc !== endedAt ||
      terminal.unconfirmedSegment !== segment || terminal.reservedSegments !== segment ||
      terminal.sealedSegments !== segment-1 || terminal.sealedPairs !== committed) return null
  if (ticket.runId !== runId || ticket.phase !== 'train' || ticket.policySha256 !== policyHash ||
      ticket.segment !== segment || ticket.startPair !== committed || ticket.endPair !== segment*24 ||
      !integer(hostPid,1,2**31-1) || ticket.ownerRunnerPid !== hostPid) return null
  const counts = heartbeat.completedInMemory
  if (heartbeat.runId !== runId || heartbeat.segment !== segment ||
      !integer(counts?.D,committed,ticket.endPair) || !integer(counts?.G,committed,ticket.endPair) ||
      worker.segment !== segment || !integer(worker.pid,1,2**31-1) || worker.pid !== heartbeat.workerPid ||
      worker.errorType !== 'TimeoutExpired' || worker.detail !== telemetryTimeout ||
      pair.errorType !== worker.errorType || pair.firstError !== worker.detail ||
      pair.officialSegmentCommitted !== false || !isDeepStrictEqual(pair.completedInMemory,counts)) return null
  const proof = owner.receipt?.proof
  if (owner.ok !== false || owner.reason !== terminal.reason || proof?.rootPid !== worker.pid ||
      !integer(owner.code,1,2**31-1) || proof.exitCode !== owner.code || typeof owner.stderr !== 'string' ||
      Buffer.byteLength(owner.stderr) !== proof.stderrBytes ||
      owner.stderr.trimEnd().split(/\r?\n/).at(-1) !== 'subprocess.TimeoutExpired: '+telemetryTimeout) return null
  const times = [startedAt,ticket.issuedAtUtc,proof.rootCreationDateUtc,heartbeat.utc,pair.atUtc,worker.atUtc,endedAt,observedAt]
  if (!times.every(timestamp) || times.some((v,i)=>i>0 && Date.parse(v)<Date.parse(times[i-1])) ||
      !timestamp(ticket.segmentDeadlineUtc) || Date.parse(worker.atUtc)>Date.parse(ticket.segmentDeadlineUtc)) return null
  return {code:'gpu_status_query_timeout',segment,timeoutSeconds:4}
}

function readBoundHistoryRecord(read,logical,expected,bytes){
  const raw=read(logical,16*1024)
  assert(Buffer.isBuffer(raw)&&raw.length<=16*1024)
  assert.equal(hash(raw),expected,'historical record digest differs')
  if(bytes!==undefined)assert.equal(raw.length,bytes)
  return JSON.parse(raw.toString('utf8'))
}

// Verify saved record bytes, never installed training programs or execution admission.
// This projection does not revalidate checkpoint contents or current execution state.
export function verifyNativeStage0HistoricalStop(read){
  const bound=(...args)=>readBoundHistoryRecord(read,...args)
  const opening=bound(run+'/opening.json',openingSha)
  const terminal=bound(run+'/terminal.json',terminalSha)
  assert.equal(opening.runId,runId);assert.equal(opening.phase,'train')
  assert.equal(opening.policy.path,policyPath);assert.equal(opening.policy.sha256,policySha)
  assert.equal(terminal.runId,runId);assert.equal(terminal.phase,'train');assert.equal(terminal.status,'failed_closed')
  assert.equal(terminal.stageAdvanceAllowed,false);assert.equal(terminal.worldEntryAllowed,false)
  assert.equal(terminal.sealedSegments,13);assert.equal(terminal.sealedPairs,312)
  assert.equal(terminal.lastSealed.path,run+'/segments/13/seal.json')
  const seal=bound(terminal.lastSealed.path,terminal.lastSealed.sha256,terminal.lastSealed.bytes)
  assert.equal(seal.schema,'native-stage0-durable-segment-v1');assert.equal(seal.mode,'train');assert.equal(seal.runId,runId)
  assert.equal(seal.segment,13);assert.equal(seal.endPair,312)
  assert.deepEqual(seal.checkpoint,terminal.mostRecentSealedCheckpoint)
  const started=Date.parse(opening.startedAtUtc),ended=Date.parse(terminal.atUtc)
  assert(Number.isFinite(started)&&Number.isFinite(ended)&&ended>=started)
  return {status:'verified',runId,runStatus:terminal.status,startedAt:opening.startedAtUtc,endedAt:terminal.atUtc,
    recordedPairs:terminal.sealedPairs,recordedSegments:terminal.sealedSegments,reason:terminal.reason,
    terminalSha256:terminalSha,checkpointRevalidated:false}
}

const continuationSha='b3b02f10f0c4c35f73e212ad12e000c0955ac39b60f2ebdc6a07d2378c0bea14'
function verifyHistoricalContinuation(read,firstStop){
  assert.equal(firstStop.status,'verified');assert.equal(firstStop.terminalSha256,terminalSha)
  const bound=(...args)=>readBoundHistoryRecord(read,...args)
  const terminal=bound(run+'/continuations/resource-continuation-236/terminal.json',continuationSha)
  assert.equal(terminal.runId,runId);assert.equal(terminal.dispatchId,'resource-continuation-236')
  assert.equal(terminal.originalTerminal.path,run+'/terminal.json');assert.equal(terminal.originalTerminal.sha256,terminalSha)
  assert.equal(terminal.status,'training_completed_fixed_review_failed');assert.equal(terminal.completedPairs,1152)
  assert.equal(terminal.stageAdvanceAllowed,false);assert.equal(terminal.worldEntryAllowed,false)
  assert.equal(terminal.lastSeal.path,run+'/segments/48/seal.json')
  const seal=bound(terminal.lastSeal.path,terminal.lastSeal.sha256,terminal.lastSeal.bytes)
  assert.equal(seal.runId,runId);assert.equal(seal.schema,'native-stage0-durable-segment-v1');assert.equal(seal.mode,'train')
  assert.equal(seal.segment,48);assert.equal(seal.endPair,1152)
  const ref=terminal.reason.finalReadback
  assert.equal(ref.path,run+'/segments/48/final-readback-seal.json')
  const final=bound(ref.path,ref.sha256,ref.bytes)
  assert.equal(final.runId,runId);assert.equal(final.phase,'verify_final');assert.equal(final.segment,48)
  assert.deepEqual(final.counts,{generator:1152,discriminator:1152});assert.equal(final.optimizerUpdates,0)
  assert.deepEqual(final.checkpoint,seal.checkpoint)
  assert(Date.parse(terminal.atUtc)>=Date.parse(firstStop.endedAt))
  return {status:'verified',runStatus:terminal.status,endedAt:terminal.atUtc,recordedPairs:1152,recordedSegments:48,
    terminalSha256:continuationSha,checkpointRevalidated:false,reviewRecomputed:false}
}

export function readNativeStage0HistoricalStop(root){
  try{
    const reader=createEvolutionInputReader(root)
    const first=verifyNativeStage0HistoricalStop(reader.read)
    let continuation
    try{continuation=verifyHistoricalContinuation(reader.read,first)}
    catch{continuation={status:'unavailable',message:'接续终态记录缺失或校验未通过；首次停机记录仍独立有效。'}}
    return {...first,continuation,verifiedAtUtc:new Date().toISOString()}
  }catch{
    return {status:'unavailable',message:'首次停机历史记录缺失或校验未通过。'}
  }
}
