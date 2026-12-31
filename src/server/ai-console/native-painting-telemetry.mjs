import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import os from 'node:os'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'
import {currentNativeBatch,nativeReviewRuns} from '../local-backup/native-stage0-history.mjs'
import {gradientStopEvidence} from '../local-backup/native-stage0-failure-detail.mjs'
import {readRecoveryState,readSignedResumption,segmentResumption,segmentParent} from '../local-backup/native-stage0-v30-recovery-status.mjs'

const batch=nativeReviewRuns.v30
const {runId,policyHash}=batch
const base='.runtime/ai-painter/native-stage0-formal-training/'+runId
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
    state.losses.push({pair:index+1,d:row.discriminatorLoss,g:row.generatorLoss,numericRevision:state.permit?.numericRevision??'v30-original'})
    rows.push(row)
  }
  return rows
}

function hostPids(signed,ev) {
  const pids=[]
  // Replacements have separate host receipts. Never attribute a predecessor's
  // PID or training ticket to a newly launched host.
  for(let i=1;i<=(signed.startPair>=840?15:signed.startPair===360?5:1);i++){
    const bytes=ev.optional(signed.runRoot+'/events/host-'+i+'.json')
    if(!bytes)break
    const host=JSON.parse(bytes)
    const launcher=ev.bound(host.parent.receipt,signed.runRoot+'/launches/formal-native-stage0-gpu-'+i+'/launch-receipt.json')
    assert.equal(host.runId,runId)
    assert.equal(host.eventId,'host-'+i)
    assert.equal(launcher.processId,host.parent.pid)
    assert.deepEqual(launcher.runnerArgs,['--candidate',runId,signed.flag,'--serve',String(i)])
    pids.push(launcher.processId)
  }
  return pids
}

function checkSegment(state,ev,n) {
  const signed=segmentResumption(state.signed,n)
  const code=segmentCode(n),original=n===1,dir=signed?.runRoot??base
  if(signed&&n===signed.startPair/24+1){
    const permit=ev.bound(signed.permit,signed.permit.path).body
    assert.deepEqual(state.parent,{receipt:permit.oldSeal,checkpoint:permit.checkpoint})
    const pids=hostPids(signed,ev)
    Object.assign(state,{open:signed.opening,permit,pids,hostPid:pids.at(-1),
      dispatch:validTime(signed.opening.startedAtUtc),cycles:0})
  }
  const prefix=dir+'/segments/'+code+'/',start=(n-1)*24
  const event=ev.optional(dir+'/events/committed-'+code+'.json')
  let launch=null
  if(!original){
    const ticketBytes=ev.optional(prefix+'ticket.json')
    if(!ticketBytes){assert(!event);return null}
    let id='start-'+code
    if(signed.startPair>=360){
      const attempt=JSON.parse(ticketBytes).recovery.balance.attemptId
      assert.match(attempt,signed.startPair===1080?/^owner-1699-r4-(?:0|[1-9][0-9]*)$/:signed.numericRevision?/^owner-1699-(?:0|[1-9]\d?)$/:/^owner-1689-[0-3]$/)
      id='dispatch-'+code+'-'+attempt
    }
    const started=ev.optional(dir+'/events/'+id+'.json')
    if(!started){assert(!event);return null}
    launch=JSON.parse(started)
    assert.equal(launch.eventId,id)
    assert.equal(launch.ticket.sha256,hash(ticketBytes))
  }
  const ticket=original?ev.load(prefix+'ticket.json'):ev.bound(launch.ticket,prefix+'ticket.json')
  assert.equal(ticket.runId,runId)
  assert.equal(ticket.phase,'train')
  assert.equal(ticket.policySha256,policyHash)
  assert.equal(ticket.segment,n)
  assert.equal(ticket.startPair,start)
  assert.equal(ticket.endPair,start+24)
  assert.deepEqual(ticket.previous,segmentParent(state.parent,n,signed?.migration))
  if(launch){
    assert.equal(launch.runId,runId)
    assert.equal(launch.segment,n)
    assert.equal(launch.startPair,start)
    assert(state.pids.includes(ticket.ownerRunnerPid))
    assert.equal(ticket.runDeadlineUtc,state.open.runDeadlineUtc)
    assert.deepEqual(ticket.recovery.permit,state.open.continuation)
    assert.deepEqual(ticket.recovery.resourceLedger,state.open.resourceLedger)
    const at=validTime(launch.atUtc)
    assert(at>=validTime(ticket.issuedAtUtc)&&at>state.dispatch)
    // First cycle includes activation; all cycles include normal handoff costs.
    if(start>signed.startPair){state.dispatch=at;state.cycles++}
  }
  if(!event)return {n,prefix,launch,ticket}
  const commit=JSON.parse(event)
  assert.equal(commit.runId,runId)
  assert.equal(commit.eventId,'committed-'+code)
  assert.equal(commit.segment,n)
  assert.equal(commit.endPair,start+24)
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
  if(signed?.numericRevision)assert.equal(result.numericRevision,signed.numericRevision)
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
  if(ticket.ownerRunnerPid!==state.hostPid)return
  const ev=evidence(),restored=ev.optional(prefix+'restore-proof.json')
  if(!restored)return
  const proof=JSON.parse(restored)
  assert.equal(proof.runId,runId)
  assert.equal(proof.segment,n)
  assert.deepEqual(proof.receipt,state.parent.receipt)
  assert.deepEqual(proof.checkpoint,ticket.previous.checkpoint)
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
  if(state.cycles&&out.estimateSeconds==null){
    const cycle=(state.dispatch-validTime(state.open.startedAtUtc))/state.cycles
    const eta=Math.round(state.dispatch+cycle*(49-n))
    out.secondsPerPair=cycle/24000
    out.eta=iso(eta)
    out.estimateSeconds=Math.max(0,Math.round((eta-Date.now())/1000))
    out.estimateBasis='按本次接续 '+state.cycles+' 个完整段的实测派发间隔估算，未计入额外审核和故障耗时。'
    out.marginSeconds=(validTime(out.deadline)-eta)/1000
  }
}

function inspect(out) {
  assert.equal(currentNativeBatch,'v30')
  const signed=readSignedResumption(process.cwd(),batch)
  const open=signed.opening,ev=evidence()
  const policy=ev.bound(open.policy,batch.policy)
  const train=ev.bound(policy.trainMembership,policy.trainMembership.path)
  assert.equal(train.split,'train')
  assert.equal(train.sampleIds.length,48)
  assert.equal(new Set(train.sampleIds).size,48)
  const state={signed,ids:train.sampleIds,history:hash('native-stage0-original-order-v1'),losses:[],parent:null}
  let segment=null
  for(let n=1;n<=48;n++){
    const next=checkSegment(state,ev,n)
    if(next!==undefined){segment=next;break}
  }
  const committed=state.losses.length
  assert(committed>=signed.startPair)
  const terminal=ev.optional(signed.runRoot+(signed.clockAccepted?'/replacements/owner-1689-1-terminal.json':'/terminal.json'))
  const step=segment?.n??Math.min(48,committed/24+(terminal?0:1))
  Object.assign(out,{status:'reading',segment:step,epoch:Math.ceil(step/2),committed,
    losses:state.losses,deadline:open.runDeadlineUtc,dispatchSamples:state.cycles,
    numericRevision:signed.numericRevision??'v30-original',checkpointNumericRevision:state.losses.at(-1).numericRevision,
    checkpoint:state.parent.checkpoint.sha256,nextCommit:committed<1152?committed+24:null})
  if(state.cycles)out.secondsPerPair=(state.dispatch-validTime(open.startedAtUtc))/state.cycles/24000
  if(terminal){
    const end=JSON.parse(terminal)
    assert.equal(end.runId,runId)
    assert.equal(end.sealedPairs,committed)
    assert.deepEqual(end.lastSealed,state.parent.receipt)
    assert(['stopped','failed_closed','training_completed_fixed_review_failed','training_completed_fixed_review_passed'].includes(end.status))
    out.status=end.status
    out.at=iso(validTime(end.atUtc))
    out.nextCommit=null
    if(typeof end.reason==='string'&&end.reason.length<=240&&!/[\\/]/.test(end.reason))out.detail=end.reason
    const stopped=gradientStopEvidence(process.cwd(),end,signed)
    if(stopped)Object.assign(out,stopped)
    if(!end.unconfirmedSegment)out.D=out.G=committed
    return
  }
  const runtime=readRecoveryState(process.cwd(),signed,committed)
  if(runtime){
    Object.assign(out,runtime,{status:runtime.status==='running'?'reading':runtime.status})
    if(runtime.estimateSeconds!=null){
      const eta=validTime(runtime.at)+runtime.estimateSeconds*1000
      out.eta=iso(eta)
      out.estimateSeconds=Math.max(0,Math.round((eta-Date.now())/1000))
      out.marginSeconds=(validTime(runtime.deadline)-eta)/1000
    }
  }
  if(segment)activeSnapshot(state,segment,out)
  else if(runtime?.status==='waiting_resources')out.D=out.G=committed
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

