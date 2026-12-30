import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {readSignedResumption} from '../../src/server/local-backup/native-stage0-v30-recovery-status.mjs'

const file = 'data/ai-painter/system-governance/ai-painter-native-stage0-map164-diagnostic-v1.json'
export const sha = b => createHash('sha256').update(b).digest('hex')
export const read = (f,max=2**20) => {
  const st=fs.lstatSync(f)
  assert(st.isFile() && st.size<=max && st.size>0)
  const b=fs.readFileSync(f)
  assert.equal(b.length,st.size)
  return b
}
export const json = f => JSON.parse(read(f))
export const pin = f => {
  const b=read(f,8*2**20)
  return {path:f,bytes:b.length,sha256:sha(b)}
}
export function checked(ref,expected,limit=2**20) {
  assert.equal(ref.path,expected)
  const buf=read(expected,limit)
  assert.equal(sha(buf),ref.sha256)
  if(ref.bytes!=null) assert.equal(ref.bytes,buf.length)
  return buf
}
export function policy(){
  const spec=read(file)
  assert.equal(sha(spec),'1f13fc3cbf30a5d6b31ce60aeb45aaf4b6425e982dbbc16001cd81658165efae')
  return JSON.parse(spec)
}
export function source(p,all=false){
  const resume=readSignedResumption(process.cwd(),{runId:p.runId,policy:p.policy.path,policyHash:p.policy.sha256})
  assert.equal(resume.runRoot,p.runRoot)
  assert.deepEqual(resume.permit,p.dispatch)
  const {body}=JSON.parse(checked(p.dispatch,resume.permit.path))
  assert.deepEqual(body.policy,p.policy)
  assert.equal(body.executionId,'owner-1683')
  if(all){
    const train=JSON.parse(checked(p.policy,p.policy.path))
    const repl=new Map(body.publicationRepairs.map(x=>[x.before.path,x.after]))
    const programs=train.programs.map(x=>repl.get(x.path)??x).concat(body.additionalPrograms)
    assert.equal(sha(Buffer.from(JSON.stringify(programs))),body.programsSha256)
    for(const x of programs)checked(x,x.path,8*2**20)
    checked(body.interpreter,body.interpreter.path)
    assert.deepEqual(JSON.parse(checked(train.sourceOperands,train.sourceOperands.path)).inputs.find(x=>x.id===p.sample.id),p.sample)
    checked(p.sample.pack,p.sample.pack.path,8*2**20)
    checked(p.sample.image,p.sample.image.path,8*2**20)
  }
  return {body,opening:resume.opening}
}
export const pad=n=>String(n).padStart(2,'0')
export function entry(p,n){
  assert(Number.isInteger(n)&&n>=1&&n<=p.frames)
  const root=n===1?p.runRoot.split('/continuations/')[0]:p.runRoot
  const dir=root+'/segments/'+pad(n)
  return {dir,event:root+'/events/committed-'+pad(n)+'.json',root}
}
export function chain(p,body){
  const frames=[]
  for(let n=1;n<=p.frames;n++){
    const {dir,event}=entry(p,n)
    if(!fs.existsSync(event))break
    const e=json(event)
    assert.deepEqual([e.eventId,e.runId,e.segment,e.endPair,e.phase],['committed-'+pad(n),p.runId,n,n*24,'train'])
    const s=JSON.parse(checked(e.receipt,dir+'/seal.json'))
    assert.deepEqual([s.schema,s.runId,s.mode,s.segment,s.endPair,s.previousSealSha256],
      ['native-stage0-durable-segment-v1',p.runId,'train',n,n*24,frames.at(-1)?.seal.sha256??null])
    assert(Number.isFinite(Date.parse(e.atUtc)))
    assert.equal(s.checkpoint.path,dir+'/recovery.pt')
    if(n===1){
      assert.deepEqual(body.oldSeal,e.receipt)
      assert.deepEqual(body.checkpoint,s.checkpoint)
    }
    frames.push({n,pair:n*24,epoch:Math.ceil(n/2),at:e.atUtc,seal:e.receipt,checkpoint:s.checkpoint,dir})
  }
  return frames
}
export function verifyCommit(p,f,frames){
  const {dir,n,pair}=f
  const s=JSON.parse(checked(f.seal,dir+'/seal.json'))
  const t=JSON.parse(checked(s.ticket,dir+'/ticket.json'))
  assert.deepEqual([t.runId,t.policySha256,t.segment,t.phase,t.startPair,t.endPair],[p.runId,p.policy.sha256,n,'train',pair-24,pair])
  if(n>1){
    assert.deepEqual(t.previous,{receipt:frames[n-2].seal,checkpoint:frames[n-2].checkpoint})
    assert.deepEqual(t.recovery.permit,p.dispatch)
  }
  const res=JSON.parse(checked(s.result,dir+'/result.json')),q=res.checkpointVerification
  assert.deepEqual([res.runId,res.policySha256,res.segment,res.startPair,res.endPair,res.workerPid,res.counts],
    [p.runId,p.policy.sha256,n,pair-24,pair,s.workerPid,{discriminator:pair,generator:pair}])
  assert.deepEqual(res.ticket,s.ticket)
  assert(q.independentCpuReconstruction&&q.deviceRngBytesVerified)
  assert.deepEqual(q.stateDigest,s.stateDigest)
  assert.deepEqual(res.stateDigest,s.stateDigest)
  assert.deepEqual(q.checkpoint,f.checkpoint)
  assert.deepEqual(res.checkpoint,f.checkpoint)
  const owner=JSON.parse(checked(s.ownership,dir+'/ownership.json'))
  const c=owner.receipt
  assert(owner.ok&&c.ownerClosed&&c.guardReleaseConfirmed&&c.cleanupConfirmed)
  assert.deepEqual([c.proof.rootPid,c.proof.exitCode,c.proof.activeProcessesAfterCleanup,c.guard.identity],[s.workerPid,0,0,s.guardIdentity])
  checked(s.nativeCleanup,'.runtime/ai-painter/owned-worker-guards/'+s.guardIdentity+'-native/cleanup-observation.json')
  return q
}
export function snapshot(f){
  // One bounded in-memory read. Node's Windows filesystem opens share delete.
  // No hard link, on-disk copy, retry or training-side handle survives the read.
  return checked(f.checkpoint,f.dir+'/recovery.pt',36*2**20)
}
export function canLoad(p,free,drop){
  return Number.isFinite(drop)&&drop>=0 && free>=p.hostEntryGiB*2**30+p.jobBytes+p.controllerReserve+drop
}
export function nextFrame(frames,spent){
  return frames.findLast(f=>!spent.has(f.pair)&&fs.existsSync(f.checkpoint.path))
}
export function verifyImage(b,hash){
  assert.equal(sha(b),hash)
  assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(b.readUInt32BE(16),256)
  assert.equal(b.readUInt32BE(20),192)
}
export function storePath(p){
  const expected=path.resolve(fs.realpathSync('.runtime'),'ai-painter/native-stage0-diagnostics/owner-1683-map164')
  assert.equal(fs.realpathSync(p.output).toLowerCase(),expected.toLowerCase())
  return p.output
}
