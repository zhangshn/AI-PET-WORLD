import assert from 'node:assert/strict'
import {createHash,verify} from 'node:crypto'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'

const runId='stage0-native-256-support-structure-v30'
const base='.runtime/ai-painter/native-stage0-formal-training/'+runId
const resumed=base+'/continuations/owner-1683'
const proof='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/formal-resume-1683-v30/'
const keyRoot='.runtime/ai-painter/machine-keys/native-stage0-formal-recovery-v30/'
const hex=bytes=>createHash('sha256').update(bytes).digest('hex')

// A read-only consumer. Never dispatch from a query parameter or a latest pointer.
export function readSignedResumption(root,batch){
  if(batch.runId!==runId)return null
  const reader=createEvolutionInputReader(root)
  const get=(file,max=1024*1024)=>reader.read(file,max)
  let bytes
  try{bytes=get(resumed+'/opening.json',16384)}
  catch(err){if(err.code==='ENOENT')return null;throw err}
  const open=JSON.parse(bytes)
  const read=(pin,expected)=>{
    assert.equal(pin.path,expected)
    const b=get(expected)
    assert.equal(hex(b),pin.sha256)
    if(pin.bytes!=null)assert.equal(pin.bytes,b.length)
    return b
  }
  const accepted=JSON.parse(get(resumed+'/events/accepted.json',16384))
  assert.equal(accepted.opening.path,resumed+'/opening.json')
  assert.equal(accepted.opening.sha256,hex(bytes))
  assert.equal(accepted.eventId,'accepted')
  assert.equal(accepted.runId,runId)
  assert.equal(accepted.startPair,24)
  assert.deepEqual(accepted.continuation,open.continuation)
  const key=get(keyRoot+'public-key.pem',4096)
  assert.equal(hex(key),'6fc3214925aa8eb3c26d4d889986af99285103d3837a73a05c086daf15d6cdc9')
  const {body,signature}=JSON.parse(read(open.continuation,proof+'formal-dispatch.json'))
  assert(verify(null,Buffer.from(JSON.stringify(body)),key,Buffer.from(signature,'base64')))
  assert.equal(body.domain,'WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30')
  assert.equal(body.root,resumed)
  assert.equal(body.runId,runId)
  assert.equal(body.policy.sha256,batch.policyHash)
  assert.deepEqual(open.policy,body.policy)
  const policy=JSON.parse(read(body.policy,batch.policy))
  assert.equal(policy.service.realRunRoot,base)
  assert.deepEqual(JSON.parse(read(open.resourceLedger,proof+'resource-ledger-v1.json')),body.budget)
  assert.equal(Date.parse(open.runDeadlineUtc)-Date.parse(open.startedAtUtc),body.budget.execution.usableMs)
  const before=JSON.parse(read(body.oldTerminal,base+'/terminal.json'))
  assert.equal(before.status,'failed_closed')
  assert.deepEqual(before.lastSealed,body.oldSeal)
  assert.equal(before.sealedPairs,24)
  const replacements=new Map(body.publicationRepairs.map(q=>[q.before.path,q]))
  const programs=policy.programs.map(x=>{
    const update=replacements.get(x.path)
    if(!update)return x
    assert.deepEqual(x,update.before)
    assert.equal(update.after.path,x.path)
    replacements.delete(x.path)
    return update.after
  }).concat(body.additionalPrograms)
  assert.equal(replacements.size,0)
  assert.equal(hex(Buffer.from(JSON.stringify(programs))),body.programsSha256)
  // Only the actual reporter is executed here. The formal service verifies
  // all Python dependencies before executing any worker.
  for(const program of programs)if(program.path.endsWith('.mjs'))read(program,program.path)
  const phases=['cpu','gpu-first24','gpu-last24','pair','restore']
  const qualifications={}
  for(const phase of phases){
    const filename=base+'-qualification/'+phase+'-'+batch.policyHash+'/terminal.json'
    const binding=[body.originalQualification.cpu,...body.originalQualification.phases].find(f=>f.path===filename)
    const record=JSON.parse(read(binding,filename))
    assert.equal(record.status,'completed')
    assert.equal(record.runId,runId)
    qualifications[phase]=record.status
  }
  return {runRoot:resumed,permit:open.continuation,qualifications,opening:open}
}
