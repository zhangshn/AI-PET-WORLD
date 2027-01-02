import assert from 'node:assert/strict'
import {createHash,verify} from 'node:crypto'
import {createEvolutionInputReader} from '../../../scripts/lib/natural-world-evolution-input.mjs'

const runId='stage0-native-256-support-structure-v30'
const base='.runtime/ai-painter/native-stage0-formal-training/'+runId
const proofRoot='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/'
const domain='WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30'
const lineage=[
  {id:'owner-1683',startPair:24,proof:'formal-resume-1683-v30',suffix:'',flag:'--v30-recovery'},
  {id:'owner-1689',startPair:360,proof:'v30-1689',suffix:'-1689',flag:'--v30-1689'},
  {id:'owner-1699',startPair:840,proof:'v30-1699',suffix:'-1699',flag:'--v30-1699'},
  {id:'owner-1699-r4',startPair:1080,proof:'v30-1699-r3',suffix:'-1699',flag:'--v30-1699'},
]
const keyRoot='.runtime/ai-painter/machine-keys/native-stage0-formal-recovery-v30/'
const hex=bytes=>createHash('sha256').update(bytes).digest('hex')

// Only the first new segment restores the migrated serialization. The old
// receipt and its committed checkpoint are never rewritten or promoted.
export function segmentParent(parent,n,migration){
  if(!migration||n!==(migration.revision==='v30-numeric-r4'?46:36))return parent
  assert.deepEqual([parent.receipt,parent.checkpoint],[migration.previous,migration.original])
  return {receipt:parent.receipt,checkpoint:migration.checkpoint}
}

export function readNumericMigration(body,read,key){
  const later=body.startPair===1080
  const path=proofRoot+(later?'v30-1699-r3/':'v30-1699/')
  const old=base+'/continuations/'+(later?'owner-1699/segments/45/':'owner-1689/segments/35/')
  const {body:q,signature}=JSON.parse(read(body.migration,path+'migration.json'))
  assert(verify(null,Buffer.from(JSON.stringify(q)),key,Buffer.from(signature,'base64')))
  assert.deepEqual([q.domain,q.revision,q.original,q.previous],
    [domain+'-1699/migration',body.numericRevision,body.checkpoint,body.oldSeal])
  assert.equal(q.checkpoint.path,path+'migrate/recovery.pt')
  assert.match(q.checkpoint.sha256,/^[a-f0-9]{64}$/)
  assert.notEqual(q.checkpoint.sha256,q.original.sha256)
  const seal=JSON.parse(read(body.oldSeal,old+'seal.json'))
  const saved=JSON.parse(read(seal.result,old+'result.json'))
  assert.deepEqual([seal.endPair,seal.checkpoint,seal.stateDigest],[body.startPair,q.original,q.stateDigest])
  const migrated=JSON.parse(read(q.result,path+'migrate/result.json'))
  const reloaded=JSON.parse(read(q.reload,path+'reload/result.json'))
  verifyMigrationResults(q,saved,migrated,reloaded)
  return q
}

export function verifyMigrationResults(q,saved,migrated,reloaded){
  const count=q.revision==='v30-numeric-r4'?1080:840
  assert.deepEqual([saved.checkpoint,saved.stateDigest,saved.counts],
    [q.original,q.stateDigest,{discriminator:count,generator:count}])
  for(const [phase,result] of [['migrate',migrated],['reload',reloaded]]){
    assert.deepEqual([result.phase,result.runId,result.revision,result.original,result.checkpoint],
      [phase,runId,q.revision,q.original,q.checkpoint])
    assert.deepEqual([result.added,result.optimizerUpdates,result.counts],[{D:0,G:0},0,{discriminator:count,generator:count}])
    assert.deepEqual([result.beforeStates,result.stateDigest,result.historySha256],[q.stateDigest,q.stateDigest,saved.historySha256])
    assert(Number.isSafeInteger(result.pid)&&result.pid>0)
  }
  assert.notEqual(migrated.pid,reloaded.pid)
  assert.deepEqual(reloaded.migration,q.result)
}

// A read-only consumer. Never dispatch from a query parameter or a latest pointer.
function readAccepted(get,batch,{id,startPair,proof:folder,suffix,flag},previous){
  const later=startPair===1080,numeric=startPair===840||later
  const resumed=base+'/continuations/'+id,proof=proofRoot+folder+'/'
  let bytes
  try{bytes=get(resumed+'/opening.json',16384)}
  catch(err){
    if(err.code!=='ENOENT')throw err
    try{get(resumed+'/events/accepted.json',16384)}catch(e){if(e.code==='ENOENT')return null;throw e}
    throw Error('受理记录缺少正式接续原件')
  }
  const open=JSON.parse(bytes)
  assert.equal(open.executionId,id)
  assert.equal(open.runId,runId)
  assert.equal(open.phase,'train')
  assert.equal(open.startPair,startPair)
  assert.deepEqual(open.grant,open.continuation)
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
  assert.equal(accepted.startPair,startPair)
  assert.deepEqual(accepted.policy,open.policy)
  assert.deepEqual(accepted.continuation,open.continuation)
  const key=get(keyRoot+'public-key.pem',4096)
  assert.equal(hex(key),'6fc3214925aa8eb3c26d4d889986af99285103d3837a73a05c086daf15d6cdc9')
  const {body,signature}=JSON.parse(read(open.continuation,proof+'formal-dispatch.json'))
  assert(verify(null,Buffer.from(JSON.stringify(body)),key,Buffer.from(signature,'base64')))
  assert.equal(body.domain,domain+suffix)
  assert.equal(body.executionId,id)
  assert.equal(body.startPair,startPair)
  assert.equal(body.endPair,1152)
  assert.equal(body.sealedSegments,startPair/24)
  const contract=JSON.parse(read(body.contract,'data/ai-painter/system-governance/ai-painter-native-stage0-formal-recovery-v30'+suffix+(later?'-r4-direct':numeric?'-r2':'')+'.json'))
  assert.equal(body.root,resumed)
  assert.equal(body.runId,runId)
  assert.equal(body.policy.sha256,batch.policyHash)
  assert.deepEqual(open.policy,body.policy)
  const policy=JSON.parse(read(body.policy,batch.policy))
  assert.equal(policy.service.realRunRoot,base)
  assert.deepEqual(JSON.parse(read(open.resourceLedger,proof+'resource-ledger-v1.json')),body.budget)
  const started=Date.parse(open.startedAtUtc)
  const deadline=started+body.budget.execution.usableMs
  assert.equal(Date.parse(open.runDeadlineUtc),numeric?Math.min(deadline,Date.parse(body.budget.window.hardEnd)):deadline)
  assert(Date.parse(open.runDeadlineUtc)>started)
  if(suffix)assert.equal(body.budget.execution.usableMs,later?22030179:numeric?28800000:64800000)
  if(numeric){
    assert(previous?.archived&&(later?previous.numericRevision==='v30-numeric-r2':previous.clockAccepted))
    assert.equal(body.numericRevision,later?'v30-numeric-r4':'v30-numeric-r2')
    assert.deepEqual([contract.id,contract.revision,contract.ledger,contract.prior],
      [id,body.numericRevision,open.resourceLedger,later?previous.permit:previous.replacement])
    assert.deepEqual([body.oldSeal,body.checkpoint,body.oldTerminal],[contract.seal,contract.checkpoint,contract.oldTerminal])
    assert.deepEqual(body.request.owner,contract.authority)
    assert.deepEqual(body.budget.owner,contract.authority)
    assert(started>=Date.parse(body.budget.window.origin))
  }
  const priorRoot=previous?.runRoot??base
  const before=JSON.parse(read(body.oldTerminal,priorRoot+(numeric&&!later?'/replacements/owner-1689-1-terminal.json':'/terminal.json')))
  assert.equal(before.status,'failed_closed')
  assert.equal(before.runId,runId)
  assert.deepEqual(before.lastSealed,body.oldSeal)
  assert.equal(before.sealedPairs,startPair)
  assert.deepEqual(before.mostRecentSealedCheckpoint,body.checkpoint)
  const dir=priorRoot+'/segments/'+String(startPair/24).padStart(2,'0')
  const seal=JSON.parse(read(body.oldSeal,dir+'/seal.json'))
  assert.equal(seal.runId,runId)
  assert.equal(seal.endPair,startPair)
  assert.deepEqual(seal.checkpoint,body.checkpoint)
  assert.equal(body.checkpoint.path,dir+'/recovery.pt')
  if(previous){
    assert.deepEqual(body.parentPermit,numeric&&!later?previous.replacement:previous.permit)
    const ticket=JSON.parse(read(seal.ticket,dir+'/ticket.json'))
    assert.deepEqual(ticket.recovery.permit,previous.permit)
    assert.deepEqual(ticket.recovery.resourceLedger,previous.opening.resourceLedger)
  }
  const migration=numeric?readNumericMigration(body,read,key):null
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
  // Archived modules are identified by the signed manifest. The reporter
  // independently checks the installed modules before executing anything.
  let active=programs,replacement=null,clockAccepted=false,archived=null
  if(startPair===360){
    const id='owner-1689-1',replacementFile=resumed+'/replacements/'+id+'.json'
    let data
    try{data=get(replacementFile)}catch(e){if(e.code!=='ENOENT')throw e}
    if(data){
      const signed=JSON.parse(data),q=signed.body
      assert(verify(null,Buffer.from(JSON.stringify(q)),key,Buffer.from(signed.signature,'base64')))
      assert.deepEqual([q.domain,q.attemptId,q.segment,q.rootCause.record],[domain+suffix+'/replacement',id,33,4431])
      assert.deepEqual(q.permit,open.continuation)
      assert.deepEqual(q.resourceLedger,open.resourceLedger)
      const failure=JSON.parse(read(q.failedTerminal,resumed+'/terminal.json'))
      assert.equal(q.failedTerminal.sha256,'c41707faa497677ff244a28f2a08b64bbc14a52511b6e4d1383fbbe228e08e1e')
      assert.deepEqual(q.previous,{receipt:failure.lastSealed,checkpoint:failure.mostRecentSealedCheckpoint})
      const changes=JSON.parse(read(q.contract,'data/ai-painter/system-governance/ai-painter-native-stage0-formal-recovery-v30-1689-clock1.json'))
      assert.deepEqual(changes.programs,q.programs)
      assert.deepEqual(q.programs.map(x=>x.path),programs.map(x=>x.path))
      assert.equal(q.programsSha256,hex(Buffer.from(JSON.stringify(q.programs))))
      replacement={path:replacementFile,sha256:hex(data),bytes:data.length}
      active=q.programs
      let accepted
      try{accepted=JSON.parse(get(resumed+'/events/accepted-owner-1689-1.json'))}catch(e){if(e.code!=='ENOENT')throw e}
      if(accepted){
        assert.deepEqual(accepted.replacement,replacement)
        assert.deepEqual(accepted.previous,q.previous)
        assert.equal(accepted.startPair,768)
        clockAccepted=true
      }
    }
    if(clockAccepted){
      const file=resumed+'/replacements/owner-1689-1-terminal.json'
      let data
      try{data=get(file)}catch(e){if(e.code!=='ENOENT')throw e}
      if(data){
        assert.equal(hex(data),'bdeffe928c1c82af82c91f7cceeb17bf64fdc57974f3f3d2df05da005ec793d0')
        archived=JSON.parse(data)
        assert.deepEqual([archived.runId,archived.status,archived.sealedPairs],[runId,'failed_closed',840])
      }
    }
  }
  if(startPair===840){
    const bytes=get(resumed+'/terminal.json')
    assert.equal(hex(bytes),'d128ed34252749d36ed0f6defd93f325fd1a15d6890681c6536c86316e4db206')
    archived=JSON.parse(bytes)
    assert.deepEqual([archived.runId,archived.status,archived.sealedPairs],[runId,'failed_closed',1080])
  }
  const archiveRoot=proofRoot+(startPair===840?'v30-1699-r3/prior/':'v30-1699/prior/')
  // A closed run is verified against its own preserved sources. Its caller
  // can display records, never execute those historical programs.
  if(suffix)for(const program of active)if(program.path.endsWith('.mjs')){
    let file=archived?archiveRoot+program.path:program.path
    if(later && ['scripts/run-native-stage0-formal-training.mjs','scripts/lib/native-stage0-formal-review.mjs'].includes(program.path)){
      const terminal=get(resumed+'/terminal.json')
      assert.equal(hex(terminal),'f382eedf6612a1142c62382f2333c31ca4a920c30ee41c034bc9fa6a02968740')
      const closed=JSON.parse(terminal)
      assert.deepEqual([closed.runId,closed.status,closed.sealedPairs],[runId,'training_completed_fixed_review_failed',1152])
      assert.match(program.sha256,/^[a-f0-9]{64}$/)
      file=proofRoot+'v32-1717/resume-1720/'+program.sha256+'.source'
    }
    read({...program,path:file},file)
  }
  const phases=['cpu','gpu-first24','gpu-last24','pair','restore']
  const qualifications={}
  const profile=body.qualification[0]
  const pack=JSON.parse(read(profile,'data/ai-painter/system-governance/ai-painter-native-stage0-qualification-v'+(later?5:numeric?4:3)+'.json'))
  if(archived){
    const source=pack.dependencies.find(row=>row.path.endsWith('/native_stage0_qualification.py'))
    const file=archiveRoot+source.path
    read({...source,path:file},file)
  }
  if(numeric)assert.deepEqual([pack.candidate,pack.numericRevision,pack.base],[runId,body.numericRevision,body.policy])
  for(const phase of phases){
    const filename=base+'-qualification/'+phase+'-'+batch.policyHash+'/terminal.json'
    const binding=[body.originalQualification.cpu,...body.originalQualification.phases].find(f=>f.path===filename)
    const record=JSON.parse(read(binding,filename))
    assert.equal(record.status,'completed')
    assert.equal(record.runId,runId)
    const current=base+(later?'-qualification-independent-1699-r4/':numeric?'-qualification-independent-1699/':'-qualification-independent/')+phase+'-'+batch.policyHash+'/terminal.json'
    const independent=JSON.parse(read(body.qualification.find(f=>f.path===current),current))
    assert.deepEqual(independent.package,profile)
    assert.deepEqual(independent.policy,body.policy)
    assert.equal(independent.runId,runId)
    assert.equal(independent.status,'completed')
    qualifications[phase]=independent.status
  }
  return {runRoot:resumed,permit:open.continuation,qualifications,profile,opening:open,startPair,flag,previous,programs:active,replacement,clockAccepted,archived,migration,numericRevision:body.numericRevision??null}
}

export function readSignedResumption(root,batch,through=1080){
  if(batch.runId!==runId)return null
  const reader=createEvolutionInputReader(root)
  const get=(file,max=1024*1024)=>reader.read(file,max)
  let current=null
  for(const entry of lineage){
    if(entry.startPair>through)break
    const accepted=readAccepted(get,batch,entry,current)
    if(!accepted)continue
    if(entry.startPair>24)assert(current)
    current=accepted
  }
  return current
}

// A successor cannot replace a predecessor's committed segments or reviews.
export function segmentResumption(signed,n){
  assert(Number.isInteger(n)&&n>=1&&n<=48)
  while(signed&&n*24<=signed.startPair)signed=signed.previous
  return signed
}

// The controller's estimate and wait observations never establish an update,
// a terminal state or a live worker. Only the verified journals can do that.
export function readRecoveryState(root,signed,committed,now=Date.now()){
  if(![360,840,1080].includes(signed?.startPair))return null
  const {read}=createEvolutionInputReader(root)
  let state
  try{state=JSON.parse(read(signed.runRoot+'/runtime-state.json',65536))}
  catch(e){if(e.code==='ENOENT')return null;throw e}
  const {status,atUtc,nextCheckUtc,shortfallBytes,detail,runDeadlineUtc,estimateSeconds,estimateBasis,committedPairs}=state
  const start=Date.parse(signed.opening.startedAtUtc),at=Date.parse(atUtc),deadline=Date.parse(runDeadlineUtc)
  if(state.executionId!==signed.opening.executionId||state.startedAtUtc!==signed.opening.startedAtUtc||
    state.hardDeadlineUtc!==signed.opening.runDeadlineUtc||committedPairs!==committed||
    !['waiting_resources','recovering','running'].includes(status)||
    !(at>=start&&at<=now&&at<=deadline&&deadline<=Date.parse(signed.opening.runDeadlineUtc))||
    !(signed.startPair>=840?deadline===Date.parse(signed.opening.runDeadlineUtc)&&deadline-start<=28800000:
      [12,15,18].includes((deadline-start)/3600000)))return null
  const stale=now>deadline||now-at>(status==='running'?840000:45000)
  const present=text=>typeof text==='string'&&text.length<=240&&!/[\\\r\n]|\/(?!\d)/.test(text)?text:null
  const check=Date.parse(nextCheckUtc)
  return {status:stale?'stale':status,at:atUtc,deadline:runDeadlineUtc,
    nextCheckUtc:!stale&&check>=at&&check<=deadline?nextCheckUtc:null,
    shortfallBytes:!stale&&Number.isSafeInteger(shortfallBytes)&&shortfallBytes>=0?shortfallBytes:null,
    detail:stale?'训练服务状态已过期':present(detail),
    estimateSeconds:!stale&&Number.isFinite(estimateSeconds)&&estimateSeconds>=0?estimateSeconds:null,
    estimateBasis:present(estimateBasis)}
}
