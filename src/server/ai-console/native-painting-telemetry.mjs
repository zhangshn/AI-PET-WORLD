import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import os from 'node:os'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'
import {currentNativeBatch,nativeReviewRuns} from '../local-backup/native-stage0-history.mjs'
import {readSignedResumption} from '../local-backup/native-stage0-v30-recovery-status.mjs'

const batch=nativeReviewRuns.v30
const {runId,policyHash}=batch
const base='.runtime/ai-painter/native-stage0-formal-training/'+runId
const resumed=base+'/continuations/owner-1683'
const guards='.runtime/ai-painter/owned-worker-guards/'
const segmentCode=n=>String(n).padStart(2,'0')
const hash=b=>createHash('sha256').update(b).digest('hex')
const validTime=s=>{const t=Date.parse(s);assert(Number.isFinite(t));return t}
const iso=t=>new Date(t).toISOString()
const limit=256*1024
let prevCpu=null, snapshot=null

// Host utilization between two actual observations, never inferred from a CPU quota.
function hostCpu() {
  let idle=0,total=0
  for(const {times} of os.cpus()){
    idle+=times.idle
    total+=Object.values(times).reduce((sum,v)=>sum+v,0)
  }
  const previous=prevCpu
  prevCpu={idle,total}
  if(!previous||total<=previous.total)return null
  const percent=100*(1-(idle-previous.idle)/(total-previous.total))
  return percent>=0&&percent<=100?percent:null
}

function evidence() {
  const {read}=createEvolutionInputReader(process.cwd())
  function pinned(pin,file){
    assert.equal(pin.path,file)
    const bytes=read(file,limit)
    assert.equal(hash(bytes),pin.sha256)
    if(pin.bytes!=null)assert.equal(bytes.length,pin.bytes)
    return bytes
  }
  function optional(file){
    try{return read(file,limit)}catch(e){if(e.code==='ENOENT')return null;throw e}
  }
  return {read,pinned,optional,load:file=>JSON.parse(read(file,limit)),bound:(pin,file)=>JSON.parse(pinned(pin,file))}
}

function checkPosition(pos,index,ids){
  assert(Number.isInteger(pos.trainIndex)&&pos.trainIndex>=0&&pos.trainIndex<48)
  assert.deepEqual(pos,{epoch:1+Math.floor(index/48),sampleId:ids[pos.trainIndex],
    trainIndex:pos.trainIndex,zeroBasedEpochPosition:index%48})
}

// Recompute the native training order digest, including the transition from the
// original first segment. Never use the failed pre-recovery second segment.
function appendRows(state,bytes,committed) {
  const lines=bytes.toString('utf8').split('\n')
  assert.equal(lines.pop(),'')
  assert(committed?lines.length===24:lines.length<=24)
  const rows=[]
  for(const line of lines){
    const row=JSON.parse(line),pos=row.position,index=state.losses.length
    checkPosition(pos,index,state.ids)
    const ordered={epoch:pos.epoch,sampleId:pos.sampleId,trainIndex:pos.trainIndex,zeroBasedEpochPosition:pos.zeroBasedEpochPosition}
    state.history=hash(Buffer.concat([Buffer.from(state.history,'hex'),Buffer.from(JSON.stringify(ordered))]))
    assert.equal(row.historySha256,state.history)
    assert.deepEqual(row.counts,{discriminator:index+1,generator:index+1})
    assert.deepEqual(row.ledger,{discriminator:1,generator:1,sampleId:pos.sampleId})
    assert(Number.isFinite(row.generatorLoss)&&Number.isFinite(row.discriminatorLoss))
    state.losses.push({pair:index+1,d:row.discriminatorLoss,g:row.generatorLoss})
    rows.push(row)
  }
  return rows
}

function checkSegment(state,ev,n) {
  const code=segmentCode(n),original=n===1,dir=original?base:resumed
  const prefix=dir+'/segments/'+code+'/',start=(n-1)*24
  const event=ev.optional(dir+'/events/committed-'+code+'.json')
  const started=original?null:ev.optional(resumed+'/events/start-'+code+'.json')
  if(!original&&!started){assert(!event);return null}
  const launch=started&&JSON.parse(started)
  const ticket=original?ev.load(prefix+'ticket.json'):ev.bound(launch.ticket,prefix+'ticket.json')
  assert.equal(ticket.runId,runId)
  assert.equal(ticket.phase,'train')
  assert.equal(ticket.policySha256,policyHash)
  assert.equal(ticket.segment,n)
  assert.equal(ticket.startPair,start)
  assert.equal(ticket.endPair,start+24)
  assert.deepEqual(ticket.previous,state.parent)
  if(launch){
    assert.equal(launch.eventId,'start-'+code)
    assert.equal(launch.runId,runId)
    assert.equal(launch.segment,n)
    assert.equal(launch.startPair,start)
    assert.equal(ticket.ownerRunnerPid,state.hostPid)
    assert.equal(ticket.runDeadlineUtc,state.open.runDeadlineUtc)
    assert.deepEqual(ticket.recovery.permit,state.open.continuation)
    assert.deepEqual(ticket.recovery.resourceLedger,state.open.resourceLedger)
    const at=validTime(launch.atUtc)
    assert(at>=validTime(ticket.issuedAtUtc)&&at>state.dispatch)
    // First cycle includes activation; all cycles include normal handoff costs.
    if(n>2){state.dispatch=at;state.cycles++}
  }
  if(!event)return {n,prefix,launch,ticket}
  const commit=JSON.parse(event)
  assert.equal(commit.runId,runId)
  assert.equal(commit.eventId,'committed-'+code)
  assert.equal(commit.segment,n)
  assert.equal(commit.endPair,start+24)
  if(original)assert.deepEqual(commit.receipt,state.permit.oldSeal)
  const seal=ev.bound(commit.receipt,prefix+'seal.json')
  assert.equal(seal.mode,'train')
  assert.equal(seal.runId,runId)
  assert.equal(seal.segment,n)
  assert.equal(seal.endPair,start+24)
  assert.equal(seal.previousSealSha256,state.parent?.receipt.sha256??null)
  if(launch)assert.deepEqual(seal.ticket,launch.ticket)
  assert.deepEqual(ev.bound(seal.ticket,prefix+'ticket.json'),ticket)
  const result=ev.bound(seal.result,prefix+'result.json')
  assert.equal(result.workerPid,seal.workerPid)
  assert.equal(result.runId,runId)
  assert.equal(result.policySha256,policyHash)
  assert.equal(result.segment,n)
  assert.deepEqual(result.checkpoint,seal.checkpoint)
  assert.deepEqual(result.stateDigest,seal.stateDigest)
  assert.deepEqual(result.counts,{discriminator:start+24,generator:start+24})
  const rows=appendRows(state,ev.pinned(result.pairLedger,prefix+'pairs.jsonl'),true)
  assert.deepEqual(result.trainingRows,rows)
  assert.equal(result.historySha256,state.history)
  state.parent={receipt:commit.receipt,checkpoint:seal.checkpoint}
  state.digest=seal.stateDigest
  return undefined
}

function activeSnapshot(state,segment,out) {
  const {n,prefix,launch,ticket}=segment
  const ev=evidence(),restored=ev.optional(prefix+'restore-proof.json')
  if(!restored)return
  const proof=JSON.parse(restored)
  assert.equal(proof.runId,runId)
  assert.equal(proof.segment,n)
  assert.deepEqual(proof.receipt,state.parent.receipt)
  assert.deepEqual(proof.checkpoint,state.parent.checkpoint)
  assert.deepEqual(proof.stateDigest,state.digest)
  const active=ev.optional(guards+'active.json')
  if(!active)return
  const guard=JSON.parse(active)
  assert.match(guard.identity,/^[0-9a-f-]{36}$/)
  assert.equal(guard.runnerPid,state.hostPid)
  assert.equal(guard.executableSha256,state.permit.interpreter.sha256)
  const {ownerIdentity,...confirmed}=ev.load(guards+guard.identity+'-started.json')
  assert.deepEqual(confirmed,guard)
  assert(ownerIdentity.pid>0)
  assert.deepEqual(proof.counts,{discriminator:out.committed,generator:out.committed})
  const raw=ev.optional(prefix+'heartbeat.json')
  if(!raw)return
  const hb=JSON.parse(raw)
  assert.equal(hb.runId,runId)
  assert.equal(hb.segment,n)
  assert.equal(hb.workerPid,proof.workerPid)
  const stamp=validTime(hb.utc)
  assert(stamp>=validTime(ticket.issuedAtUtc)&&stamp<=validTime(ticket.segmentDeadlineUtc))
  const lag=Date.now()-stamp
  if(lag<0||lag>30000){out.status='stale';return}
  const {D,G}=hb.completedInMemory
  assert(Number.isInteger(D)&&Number.isInteger(G)&&G>=ticket.startPair&&D<=ticket.endPair&&D>=G&&D-G<=1)
  const rows=ev.optional(prefix+'pairs.jsonl')
  if(rows)appendRows(state,rows,false)
  const paired=state.losses.length
  // The separately published heartbeat may lag one journal append. Do not
  // count an isolated D step as a completed pair or a durable checkpoint.
  assert(Math.abs(paired-G)<=1)
  const card=hb.card
  assert.equal(card.uuid,launch.initial.card.gpuId)
  assert.equal(card.totalMiB,launch.initial.card.totalMiB)
  assert([card.usedMiB,card.totalMiB,card.temperatureC].every(Number.isFinite))
  Object.assign(out,{status:'active',at:iso(stamp),phase:hb.phase,heartbeatAt:hb.utc,
    D:Math.max(paired,D),G:Math.max(paired,G),gpuUsedMiB:card.usedMiB,gpuTotalMiB:card.totalMiB,temperatureC:card.temperatureC})
  const current=ev.optional(prefix+'active-pair.json')
  if(current){
    const task=JSON.parse(current),index=task.startCounts.generator
    assert.equal(index,task.startCounts.discriminator)
    assert(Number.isInteger(index)&&index>=ticket.startPair&&index<ticket.endPair)
    checkPosition(task.position,index,state.ids)
    if(index===out.G){
      out.sample=task.position.sampleId
      out.sampleName=out.sample.replace(/^.*?slot-?(\d+)-/,'$1 · ').replaceAll('-',' ')
    }
  }
  if(state.cycles){
    const cycle=(state.dispatch-validTime(state.open.startedAtUtc))/state.cycles
    const eta=Math.round(state.dispatch+cycle*(49-n))
    out.secondsPerPair=cycle/24000
    out.eta=iso(eta)
    out.marginSeconds=(validTime(out.deadline)-eta)/1000
  }
}

function inspect(out) {
  assert.equal(currentNativeBatch,'v30')
  const signed=readSignedResumption(process.cwd(),batch)
  assert.equal(signed.runRoot,resumed)
  const open=signed.opening,ev=evidence()
  assert.equal(open.executionId,'owner-1683')
  const permit=ev.bound(signed.permit,signed.permit.path).body
  const policy=ev.bound(open.policy,batch.policy)
  const train=ev.bound(policy.trainMembership,policy.trainMembership.path)
  assert.equal(train.split,'train')
  assert.equal(train.sampleIds.length,48)
  assert.equal(new Set(train.sampleIds).size,48)
  const host=ev.load(resumed+'/events/host-1.json')
  const launcher=ev.bound(host.parent.receipt,resumed+'/launches/formal-native-stage0-gpu-1/launch-receipt.json')
  assert.equal(host.runId,runId)
  assert.equal(launcher.processId,host.parent.pid)
  assert.deepEqual(launcher.runnerArgs,['--candidate',runId,'--v30-recovery','--serve','1'])
  const state={open,permit,hostPid:host.parent.pid,ids:train.sampleIds,
    history:hash('native-stage0-original-order-v1'),losses:[],parent:null,
    dispatch:validTime(open.startedAtUtc),cycles:0}
  let segment=null
  for(let n=1;n<=48;n++){
    const next=checkSegment(state,ev,n)
    if(next!==undefined){segment=next;break}
  }
  const committed=state.losses.length
  assert(committed>=24)
  const step=segment?.n??committed/24
  Object.assign(out,{status:'reading',segment:step,epoch:Math.ceil(step/2),committed,
    losses:state.losses,deadline:open.runDeadlineUtc,dispatchSamples:state.cycles})
  const terminal=ev.optional(resumed+'/terminal.json')
  if(terminal){
    const end=JSON.parse(terminal)
    assert.equal(end.runId,runId)
    assert.equal(end.sealedPairs,committed)
    assert.deepEqual(end.lastSealed,state.parent.receipt)
    assert(['stopped','failed_closed','training_completed_fixed_review_failed','training_completed_fixed_review_passed'].includes(end.status))
    out.status=end.status
    out.at=iso(validTime(end.atUtc))
    if(!end.unconfirmedSegment)out.D=out.G=committed
  }else if(segment)activeSnapshot(state,segment,out)
}

// Bounded read-only projection. It never starts a reporter, GPU probe, or
// diagnostic worker, and never opens a training checkpoint.
export async function readPaintingTraining() {
  const now=Date.now()
  if(snapshot&&now>=snapshot.time&&now-snapshot.time<4000)return snapshot.result
  const empty={status:'unavailable',at:iso(now),phase:null,heartbeatAt:null,
    epoch:null,segment:null,sample:null,sampleName:null,D:null,G:null,committed:null,
    losses:[],secondsPerPair:null,deadline:null,eta:null,marginSeconds:null,dispatchSamples:0,
    cpuPercent:hostCpu(),memoryFreeGiB:os.freemem()/2**30,memoryTotalGiB:os.totalmem()/2**30,
    gpuPercent:null,gpuUsedMiB:null,gpuTotalMiB:null,temperatureC:null}
  const result={...empty}
  try{inspect(result)}catch{
    snapshot={time:now,result:empty}
    return empty
  }
  snapshot={time:now,result}
  return result
}

