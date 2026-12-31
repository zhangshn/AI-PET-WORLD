import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'

// A supervisor exit alone cannot distinguish a numerical stop from missing
// cleanup. Project the worker's reason only when the attempt and exit agree.
export function gradientStopEvidence(root,terminal,signed){
  const n=terminal?.unconfirmedSegment
  if(!signed?.clockAccepted||terminal?.status!=='failed_closed'||!Number.isInteger(n)||n<33||n>48)return null
  try{
    const {read}=createEvolutionInputReader(root)
    const base=signed.runRoot,dir=base+'/segments/'+n
    const get=(file,pin)=>{
      const bytes=read(file,256*1024)
      if(pin)assert.deepEqual(pin,{path:file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})
      return JSON.parse(bytes)
    }
    const event=get(base+'/events/terminal-owner-1689-1.json')
    assert.deepEqual(get(base+'/replacements/owner-1689-1-terminal.json',event.source),terminal)
    const start=(n-1)*24
    assert.equal(start,terminal.sealedPairs)
    const ticket=get(dir+'/ticket.json')
    const attempt=ticket.recovery.balance.attemptId
    assert.match(attempt,/^owner-1689-[1-3]$/)
    const loss=get(base+'/failures/'+attempt+'/loss.json')
    assert.deepEqual(ticket,get(dir+'/ticket.json',loss.ticket))
    assert.deepEqual(ticket.recovery.permit,signed.permit)
    assert.deepEqual(ticket.previous.receipt,terminal.lastSealed)
    assert.deepEqual(ticket.previous.checkpoint,terminal.mostRecentSealedCheckpoint)
    assert.equal(ticket.runId,terminal.runId)
    const own=get(dir+'/ownership.json',loss.ownership),r=own.receipt
    const pair=get(dir+'/pair-failure.json'),worker=get(dir+'/worker-failure.json')
    const match=/^actual four-term total gradient identity differs at parameter (\d{1,4})$/.exec(worker.detail)
    assert(match&&pair.firstError===worker.detail&&loss.detail===worker.detail)
    assert(!own.ok&&r.cleanupConfirmed&&r.liveOwnerCleanupConfirmed&&r.ownerClosed&&r.guardReleaseConfirmed)
    assert.equal(r.proof.activeProcessesAfterCleanup,0)
    assert.equal(worker.pid,r.proof.rootPid)
    assert.equal(worker.segment,n)
    assert.equal(loss.segment,n)
    assert.equal(loss.attemptId,attempt)
    assert.equal(pair.officialSegmentCommitted,false)
    assert.deepEqual(loss.frozen,{D:0,G:0})
    const {D,G}=loss.counts
    assert(Number.isInteger(D)&&Number.isInteger(G)&&D>=G&&D-G<=1&&D<=24&&G>=0)
    assert.deepEqual(pair.completedInMemory,{D:start+D,G:start+G})
    const slot=pair.position.sampleId.match(/-slot-(\d{3})-/)?.[1]
    return {D:start+D,G:start+G,segment:n,epoch:Math.ceil(n/2),sample:slot??null,detail:'第 '+n+' 段'+(slot?' · 样本 '+slot:'')+' · 参数 '+match[1]+' 四项梯度不一致。该段 D '+D+'、G '+G+' 未提交，已清场。最近有效检查点为 '+start+' 对。'}
  }catch{return null}
}

export function gradientStop(...args){
  return gradientStopEvidence(...args)?.detail??null
}
