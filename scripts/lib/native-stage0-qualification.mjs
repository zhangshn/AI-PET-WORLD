// State and receipts for the native service. Never grants a training run.
import assert from 'node:assert/strict'
import {createHash, randomUUID, sign, verify} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {keyRoot,orderPath,verifyTaskOrder} from './native-stage0-qualification-order.mjs'
import {publishFileAtomic} from './atomic-file-publication.mjs'
import {ROOT,safe} from './world-initialized-evolution.mjs'
import {ensureStage4V2MachineTicketIssuer} from './ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs'
import {queryNativeHost} from './ai-painter-owned-worker-recovery-input.mjs'

export const candidate='stage0-native-256-support-structure-v30'
export const root='.runtime/ai-painter/native-stage0-formal-training/'+candidate+'-qualification-independent'
export const historicalManifest='data/ai-painter/system-governance/ai-painter-native-stage0-qualification-v1.json'
export const previousManifest='data/ai-painter/system-governance/ai-painter-native-stage0-qualification-v2.json'
export const manifest='data/ai-painter/system-governance/ai-painter-native-stage0-qualification-v3.json'
export const phases=['cpu','gpu-first24','gpu-last24','pair','restore']
export {orderPath}
// Keep the original slot, namespace and replay key across program and work-order revisions.
const anchor=keyRoot+'/independent-issue.json'
const preflightPath=root+'-preflight.json'
const dbName=root+'/attempt.sqlite'
const scope='WORLD-BASELINE-001/PLAN-02-005/native-stage0-qualification-v1'
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const bytes=value=>Buffer.from(JSON.stringify(value))
const file=p=>fs.existsSync(safe(p))
const done=new Set(['completed','failed_closed','stopped','interrupted'])
const timestamp=()=>new Date().toISOString()
const mib=2**20

function raw(p){
  const f=safe(p),s=fs.statSync(f)
  assert(s.isFile()&&s.nlink===1&&s.size>0&&s.size<=2*mib,'invalid qualification metadata')
  return fs.readFileSync(f)
}
function dbPath(){
  for(const ext of ['','-journal','-wal','-shm']){
    const p=safe(dbName+ext)
    if(fs.existsSync(p))assert(fs.statSync(p).isFile()&&fs.statSync(p).nlink===1,'qualification ledger redirected')
  }
  return safe(dbName)
}
function transaction(write,fn){
  const db=new DatabaseSync(dbPath(),{readOnly:!write})
  try{
    db.exec('PRAGMA busy_timeout=5000; PRAGMA trusted_schema=OFF')
    db.exec(write?'PRAGMA synchronous=FULL; BEGIN IMMEDIATE':'BEGIN')
    const result=fn(db)
    db.exec('COMMIT')
    return result
  }finally{db.close()}
}
function append(db,kind,details){
  db.prepare('INSERT INTO events(kind,utc,body) VALUES(?,?,?)').run(kind,timestamp(),JSON.stringify(details))
}
function read(db,id){
  const row=db.prepare('SELECT * FROM attempt WHERE slot=1').get()
  assert(row&&(!id||row.id===id),'different qualification attempt')
  const issue=JSON.parse(row.issue),pub=raw(keyRoot+'/public-key.pem')
  assert.equal(issue.id,row.id)
  assert.equal(issue.key,digest(pub))
  assert.equal(issue.scope,scope)
  assert.equal(issue.candidate,candidate)
  assert(verify(null,Buffer.from(row.issue),pub,Buffer.from(row.signature,'base64')),'bad qualification signature')
  assert.equal(raw(root+'/issue.json').toString(),row.issue,'issue anchor mismatch')
  if(issue.pack.orderSha256){
    assert.equal(raw(anchor).toString(),row.issue,'issue replay anchor mismatch')
    assert.equal(issue.key,issue.pack.issuerSha256)
    assert.deepEqual(issue.pack.request,request)
    assert.equal(issue.lastStart,issue.pack.window.lastStart)
    assert.equal(issue.deadline,issue.pack.window.deadline)
  }
  const events=db.prepare('SELECT * FROM events ORDER BY seq').all()
  const event=k=>events.find(e=>e.kind===k)
  assert.equal(Boolean(event('consumed')),Boolean(row.owner))
  assert.equal(Boolean(event('stop')),Boolean(row.stop))
  assert.equal(Boolean(event('terminal')),done.has(row.state))
  if(row.owner){
    if(issue.pack.orderSha256){
      const claim=JSON.parse(event('consumed').body)
      assert.equal(claim.id,issue.id)
      assert.equal(claim.issue,digest(bytes(issue)))
      assert.equal(claim.orderSha256,issue.pack.orderSha256)
      checkTime(issue,Date.parse(claim.at))
      checkWindow(issue.pack.window,Date.parse(claim.at))
    }
    assert.deepEqual(JSON.parse(event('consumed').body).owner,JSON.parse(row.owner))
    assert.equal(raw(root+'/claim.json').toString(),event('consumed').body)
  }
  if(event('terminal'))assert.equal(JSON.parse(event('terminal').body).state,row.state)
  if(row.state==='completed')assert(!row.stop&&row.owner&&row.phase==='restore')
  return {...row,issue,events}
}
export const request=Object.freeze({taskId:'WORLD-BASELINE-001',plan:'PLAN-02-005',
  action:'independent-qualification',candidate,scope})

// Only an existing, machine-signed order is admissible. The service never mints
// a work window, not even during the first dispatch or after a restart.
export function resolveWindow(order,key,installed){
  const {body,signature}=order
  assert(typeof signature==='string'&&verify(null,bytes(body),key,Buffer.from(signature,'base64')),
    'untrusted qualification work order')
  assert.deepEqual(body.request,request)
  assert.deepEqual(body.package,installed.package)
  assert.deepEqual(body.base,installed.base)
  assert.equal(body.version,1)
  assert.equal(body.maxAttempts,1)
  assert.equal(body.retries,0)
  const {start,lastStart,deadline,credentialExpiry,taskDeadline,issued,overheadMs}=body
  assert([issued,start,lastStart,deadline,credentialExpiry,taskDeadline,overheadMs].every(Number.isSafeInteger))
  assert(issued>0&&issued<=start&&start<=lastStart&&overheadMs>0,'invalid work-order bounds')
  const end=Math.min(deadline,credentialExpiry,taskDeadline)
  const requiredMs=300000+2100000+600000+overheadMs
  assert(Number.isSafeInteger(requiredMs)&&end-start>=requiredMs,'insufficient qualification budget')
  return {start,lastStart:Math.min(lastStart,end-requiredMs),deadline:end,requiredMs}
}
export function bindOrder(installed){
  assert(file(orderPath),'verified qualification work order unavailable')
  const data=raw(orderPath),key=raw(keyRoot+'/public-key.pem')
  const order=JSON.parse(data)
  const window=resolveWindow(order,key,installed)
  if(installed.package.path===manifest){
    assert(data.equals(bytes({body:order.body,signature:order.signature})),'noncanonical work order')
    verifyTaskOrder(installed,order.body,key)
  }
  return {...installed,request,orderSha256:digest(data),issuerSha256:digest(key),window}
}
export function checkWindow(window,now){
  assert(Number.isSafeInteger(now)&&now>=window.start&&now<=window.lastStart&&
    window.deadline-now>=window.requiredMs,'issuance window closed or insufficient dispatch window')
}
function recheckOrder(pack){
  const {base,package:binding}=pack
  assert.deepEqual(bindOrder({base,package:binding}),pack,'qualification order changed')
}
function checkTime(issue,now){
  assert(Number.isSafeInteger(now)&&now>=issue.issued&&now<issue.deadline,'expired qualification or clock reversal')
}
export function checkLoadRisk(forecast,available){
  const {observedDropBytes,minimumBytes}=forecast
  assert.equal(minimumBytes,13*1024*mib)
  assert(Number.isSafeInteger(available)&&Number.isSafeInteger(observedDropBytes)&&observedDropBytes>=0)
  const predicted=Math.min(available,forecast.availableBytes)-observedDropBytes
  assert(predicted>=minimumBytes,'V30 worker load risk, projected shortfall bytes: '+(minimumBytes-predicted))
}
export function checkResources({free,disk,used,now,deadline,drift,entry}){
  assert(Number.isSafeInteger(now)&&now<deadline&&Math.abs(drift)<4000,'clock or deadline')
  assert(free>=(entry?13:10)*1024*mib,'host memory below '+(entry?13:10)+' GiB')
  assert(disk>=2048*mib,'disk below 2 GiB')
  assert(used>=0&&used+65*mib+65536<=128*mib,'failure reserve unavailable')
}

export function assertIssuerReady(){
  // The generic issuer can provision a key on first use. This route may only
  // open an existing protected key, and cannot repair a partial publication.
  assert(!file(keyRoot+'.staging')&&!file(keyRoot+'.deploy'),'unresolved issuer publication')
  const issuer=JSON.parse(raw(keyRoot+'/issuer.json'))
  assert.equal(issuer.status,'active_os_machine_protected')
  assert.equal(issuer.protectedPrivateKey.protectionScheme,'windows_dpapi_local_machine_v1')
  assert.equal(issuer.protectedPrivateKey.plaintextPersistenceAllowed,false)
  for(const [binding,name] of [[issuer.publicKey,'public-key.pem'],[issuer.protectedPrivateKey,'private-key.pkcs8.dpapi']]){
    assert.equal(binding.path,keyRoot+'/'+name)
    assert.equal(binding.sha256,digest(raw(binding.path)))
  }
}
function existingIssuer(){
  assertIssuerReady()
  return ensureStage4V2MachineTicketIssuer({projectRoot:ROOT,machineKeyRoot:keyRoot})
}
export function assertUnoccupied(){
  for(const relative of ['owned-worker-guards/active.json','owned-worker-guards/reboot-recovery.claim.json',
    'current-execution-registry/writer.claim.json']){
    assert(!file('.runtime/ai-painter/'+relative),'qualification resource conflict: '+relative)
  }
  const registry='.runtime/ai-painter/current-execution-registry/current.json'
  if(file(registry))assert.equal(JSON.parse(raw(registry)).activeExecution,null,'shared execution busy')
  assert(!file(root+'/cancel'),'qualification stop requested')
}

// Reuse only the OS-protected key facility. Action, key namespace and signatures are Stage0-only.
export function issue(pack,issuer=existingIssuer,admission){
  if(pack.package.path===manifest)assert(issuer===existingIssuer&&admission,'missing native issuer or observation')
  recheckOrder(pack)
  const {window}=pack
  checkWindow(window,Date.now())
  assertUnoccupied()
  const {privateKey}=issuer()
  recheckOrder(pack)
  checkWindow(window,Date.now())
  fs.mkdirSync(safe(root),{recursive:true})
  return transaction(true,db=>{
    db.exec(`CREATE TABLE IF NOT EXISTS attempt(
      slot INTEGER PRIMARY KEY CHECK(slot=1), id TEXT NOT NULL UNIQUE,
      issue TEXT NOT NULL,signature TEXT NOT NULL,state TEXT NOT NULL,owner TEXT,
      phase TEXT,ticket TEXT,stop TEXT);
      CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY,kind TEXT NOT NULL UNIQUE,utc TEXT NOT NULL,body TEXT NOT NULL)`)
    if(db.prepare('SELECT slot FROM attempt').get()){
      const prior=read(db)
      assert.deepEqual(prior.issue.pack,pack)
      return prior.id
    }
    assert(!file(anchor)&&fs.readdirSync(safe(root)).every(n=>/^attempt\.sqlite(?:-journal)?$/.test(n)),
      'previous issuance unresolved')
    assertUnoccupied()
    const issued=Date.now()
    recheckOrder(pack)
    checkWindow(window,issued)
    const id=randomUUID()
    const payload=bytes({scope,id,candidate,pack,phases,issued,admission,lastStart:window.lastStart,
      deadline:window.deadline,key:digest(raw(keyRoot+'/public-key.pem'))})
    const signature=sign(null,payload,privateKey).toString('base64')
    assert(verify(null,payload,raw(keyRoot+'/public-key.pem'),Buffer.from(signature,'base64')),'issuer changed')
    checkWindow(window,Date.now())
    // A missing/renamed execution directory must not reset a previously used slot.
    fs.writeFileSync(safe(anchor),payload,{flag:'wx',flush:true})
    fs.writeFileSync(safe(root+'/issue.json'),payload,{flag:'wx',flush:true})
    db.prepare("INSERT INTO attempt(slot,id,issue,signature,state) VALUES(1,?,?,?,'issued')").run(id,payload.toString(),signature)
    append(db,'issued',{id,signature})
    read(db,id)
    return id
  })
}

export function consume(id,pack,owner,admission){
  if(pack.package.path===manifest)assert(admission,'missing consumption observation')
  return transaction(true,db=>{
    const r=read(db,id)
    assert.deepEqual(r.issue.pack,pack)
    if(r.state!=='issued')return false
    recheckOrder(pack)
    const now=Date.now()
    checkWindow(pack.window,now)
    checkTime(r.issue,now)
    assert(now<=r.issue.lastStart&&r.issue.deadline-now>=3000000,'insufficient dispatch window')
    assert(!file(root+'/cancel')&&!file(root+'/claim.json'),'already claimed or stopped')
    assertUnoccupied()
    const claim={id,owner,admission,orderSha256:pack.orderSha256,issue:digest(bytes(r.issue)),at:new Date(now).toISOString()}
    fs.writeFileSync(safe(root+'/claim.json'),bytes(claim),{flag:'wx',flush:true})
    db.prepare("UPDATE attempt SET state='running',owner=? WHERE slot=1").run(JSON.stringify(owner))
    append(db,'consumed',claim)
    return true
  })
}

function assertLive(r,owner){
  assert.deepEqual(JSON.parse(r.owner),owner)
  assert.equal(r.state,'running','qualification no longer running')
  assert.equal(raw(root+'/claim.json').toString(),r.events.find(e=>e.kind==='consumed').body)
  assert(!r.stop&&!file(root+'/cancel'),'qualification stop requested')
  const now=Date.now()
  checkTime(r.issue,now)
  const consumed=JSON.parse(r.events.find(e=>e.kind==='consumed').body)
  assert(now>=Date.parse(consumed.at),'clock reversal since consumption')
}

export function dispatch(id,owner,phase,ticket,launch){
  let child
  transaction(true,db=>{
    const r=read(db,id)
    assertLive(r,owner)
    const previous=r.events.filter(e=>e.kind.startsWith('accepted:'))
    assert(phases.includes(phase)&&phase===phases[previous.length],'qualification out of order')
    assert.equal(r.phase,phases[previous.length-1]??null)
    db.prepare('UPDATE attempt SET phase=?,ticket=? WHERE slot=1').run(phase,ticket.sha256)
    append(db,'dispatched:'+phase,{id,phase,ticket})
  })
  // Serialize the stop decision and creation of the retained Job.
  try{transaction(true,db=>{
    const r=read(db,id)
    assertLive(r,owner)
    assert.equal(r.ticket,ticket.sha256)
    assertUnoccupied()
    append(db,'launched:'+phase,{id,ticket})
    child=launch()
  })}catch(error){
    if(!child)throw error
    // Never drop the owner handle if the launch transaction could not commit.
    return child.then(out=>{throw Object.assign(error,{ownedReceipt:out.ownedReceipt})},
      failure=>{throw Object.assign(error,{ownedReceipt:failure.ownedReceipt,cause:failure})})
  }
  return child
}

function terminal(db,state,body){
  db.prepare('UPDATE attempt SET state=? WHERE slot=1').run(state)
  append(db,'terminal',{state,...body})
}
export function publish(id,owner,phase,verifyEvidence,saveTerminal){
  transaction(true,db=>{
    const r=read(db,id)
    assertLive(r,owner)
    assert.equal(phase,r.phase)
    assert(r.events.some(e=>e.kind==='launched:'+phase))
    const evidence=verifyEvidence(r.ticket)
    assert.equal(evidence.ticket.sha256,r.ticket)
    assertLive(r,owner)
    const receipt=saveTerminal(evidence)
    append(db,'accepted:'+phase,receipt)
    if(phase==='restore')terminal(db,'completed',{receipt})
  })
}

export function fail(id,owner,error,exit){
  transaction(true,db=>{
    const r=read(db,id)
    assert.deepEqual(JSON.parse(r.owner),owner)
    if(done.has(r.state))return
    terminal(db,r.stop&&exit.cleanup===true?'stopped':'failed_closed',
      {firstError:String(error.message).slice(0,1024),code:error.code??null,...exit})
  })
}
function stop(id){
  transaction(true,db=>{
    const r=read(db,id)
    if(done.has(r.state)||r.stop)return
    const at=timestamp()
    append(db,'stop',{id,at,phase:r.phase})
    db.prepare("UPDATE attempt SET state='stopping',stop=? WHERE slot=1").run(at)
    if(!r.owner)terminal(db,file(root+'/claim.json')?'interrupted':'stopped',{dispatched:false,cleanup:null})
  })
  // The database is authoritative even if the secondary signal cannot be written.
  if(snapshot(id).stop&&!file(root+'/cancel')){
    try{fs.writeFileSync(safe(root+'/cancel'),id,{flag:'wx',flush:true})}
    catch(e){if(e.code!=='EEXIST')throw e}
  }
}
export function snapshot(id){
  return transaction(false,db=>read(db,id))
}
export function ownerIdentity(){
  const host=queryNativeHost(),p=host.Processes.find(p=>p.Pid===process.pid)
  assert(host.ProcessQueryComplete&&p?.CreationUtc&&host.MachineIdentitySha256)
  return {pid:process.pid,created:p.CreationUtc,machine:host.MachineIdentitySha256}
}
function recover(id){
  const prior=snapshot(id)
  if(done.has(prior.state))return
  if(!prior.owner){
    if(file(root+'/claim.json'))transaction(true,db=>{
      const current=read(db,id)
      if(!current.owner&&!done.has(current.state))terminal(db,'interrupted',{cleanup:null,firstError:'uncommitted claim; no replay'})
    })
    return
  }
  const owner=JSON.parse(prior.owner),host=queryNativeHost()
  assert(host.ProcessQueryComplete&&host.MachineIdentitySha256===owner.machine)
  assert(!host.Processes.some(p=>p.Pid===owner.pid&&(!p.CreationUtc||p.CreationUtc===owner.created)),'qualification owner still live')
  assert(!file('.runtime/ai-painter/owned-worker-guards/active.json'),'unresolved owned resource')
  transaction(true,db=>{
    const r=read(db,id)
    assert.equal(r.owner,prior.owner)
    if(!done.has(r.state))terminal(db,'interrupted',{cleanup:null,firstError:'owner disappeared; no replay'})
  })
}

export function counts(r){
  const pair=r.events.find(e=>e.kind==='dispatched:pair')
  const added={D:0,G:0}
  if(!pair)return added
  const {ticket}=JSON.parse(pair.body)
  const folder=root+'/pair-'+r.issue.pack.base.sha256
  const disk=p=>folder+'/'+p+'.json'
  assert.equal(ticket.path,disk('ticket'))
  assert.equal(ticket.sha256,digest(raw(ticket.path)))
  let pid=null
  for(const label of ['D','G']){
    const intent=disk(label+'-intent'),confirmed=disk(label+'-confirmed')
    const observe=(p,kind)=>{
      const x=JSON.parse(raw(p))
      assert.equal(x.attempt,r.id)
      assert.equal(x.kind,kind)
      assert.deepEqual(x.ticket,ticket)
      assert.equal(x.step,label)
      assert(Number.isSafeInteger(x.pid)&&x.pid>0)
      pid??=x.pid
      assert.equal(x.pid,pid)
      assert.deepEqual(x.completed,added)
      return x
    }
    const entry=kind=>r.events.find(e=>e.kind===label+'-'+kind)
    if(!file(intent)){
      assert(!file(confirmed)&&!entry('intent')&&!entry('confirmed'),'missing update observation')
      continue
    }
    const binding=p=>({path:p,bytes:raw(p).length,sha256:digest(raw(p))})
    if(!entry('intent')){assert(!file(confirmed));added[label]=null;continue}
    assert.deepEqual(JSON.parse(entry('intent').body),binding(intent))
    if(label==='G')assert.equal(added.D,1)
    assert.equal(observe(intent,'intent').intent,null)
    if(!file(confirmed)||!entry('confirmed')){added[label]=null;continue}
    assert.deepEqual(JSON.parse(entry('confirmed').body),binding(confirmed))
    added[label]=1
    const prior=observe(confirmed,'confirmed').intent
    assert.deepEqual(prior,{path:intent,bytes:raw(intent).length,sha256:digest(raw(intent))})
  }
  const exit=r.events.find(e=>e.kind==='terminal')
  if(r.phase==='pair'&&exit&&pid&&JSON.parse(exit.body).workerPid)assert.equal(pid,JSON.parse(exit.body).workerPid)
  for(const [fileName,key] of [['heartbeat','completedInMemory'],['result','added']]){
    if(file(disk(fileName))){
      const record=JSON.parse(raw(disk(fileName)))
      for(const k of ['D','G'])if(added[k]===0&&record[key]?.[k]===1)added[k]=null
    }
  }
  return added
}
export function checkCounts(r,result,heartbeat){
  const phase=result.phase
  assert.equal(r.id,result.attempt)
  assert(phases.includes(phase))
  const expected=phase==='pair'?{D:1,G:1}:{D:0,G:0}
  assert.deepEqual(result.added,expected)
  if(phase!=='cpu'){
    assert.equal(heartbeat.workerPid,result.pid)
    assert.equal(heartbeat.phase,'segment_complete')
    assert.equal(heartbeat.runId,candidate)
    assert.deepEqual(heartbeat.completedInMemory,expected)
  }
  if(phase==='pair'){
    assert.deepEqual(counts(r),expected)
    for(const label of ['D','G']){
      const event=JSON.parse(raw(root+'/pair-'+r.issue.pack.base.sha256+'/'+label+'-confirmed.json'))
      assert.equal(event.pid,result.pid)
    }
    assert.deepEqual(result.updates,['D','G'])
    assert.deepEqual(result.counts,{discriminator:1,generator:1})
  }
  if(phase==='restore')assert.deepEqual(result.restored,{D:1,G:1})
}
export function checkedOwner(receipt,commandHash,executableHash,runnerPid){
  const {proof,guard}=receipt
  assert(receipt.ownerClosed&&receipt.cleanupConfirmed&&receipt.liveOwnerCleanupConfirmed&&receipt.guardReleaseConfirmed)
  assert.equal(guard.state,'released_after_confirmed_cleanup')
  assert.match(guard.identity,/^[a-f0-9-]{36}$/)
  assert(proof.killOnJobClose&&proof.assignedBeforeResume&&proof.activeProcessesAfterCleanup===0)
  assert.equal(proof.ownerPid,receipt.ownerIdentity.pid)
  const base='.runtime/ai-painter/owned-worker-guards/'+guard.identity
  const start=JSON.parse(raw(base+'-started.json'))
  const observed=JSON.parse(raw(base+'-native/cleanup-observation.json'))
  assert.equal(observed.bindingBase64,proof.bindingBase64)
  const {guard:original}=JSON.parse(Buffer.from(proof.bindingBase64,'base64'))
  assert.deepEqual(start,{...original,ownerIdentity:receipt.ownerIdentity})
  assert.equal(original.identity,guard.identity)
  assert.equal(original.commandSha256,commandHash)
  assert.equal(original.executableSha256,executableHash)
  assert.equal(original.runnerPid,runnerPid)
  assert(proof.rootPid>0&&Number.isSafeInteger(proof.exitCode))
  for(const k of ['rootPid','rootCreationDateUtc','ownerPid','activeProcessesAfterCleanup'])assert.equal(observed[k],proof[k])
  assert.deepEqual(JSON.parse(raw(base+'-terminal.json')).proof,proof)
  assert(Date.parse(proof.rootCreationDateUtc)>=Date.parse(start.recordedAtUtc))
  return {exited:true,workerPid:proof.rootPid,exitCode:proof.exitCode,cleanup:true,guard:guard.identity}
}

export function verifyAccepted(r,validate){
  const accepted=r.events.filter(e=>e.kind.startsWith('accepted:'))
  if(r.state==='completed')assert.equal(accepted.length,phases.length)
  for(const [i,e] of accepted.entries()){
    const phase=phases[i],ref=JSON.parse(e.body)
    assert.equal(e.kind,'accepted:'+phase)
    assert.equal(ref.path,root+'/'+phase+'-'+r.issue.pack.base.sha256+'/terminal.json')
    assert.equal(digest(raw(ref.path)),ref.sha256)
    const launch=r.events.find(a=>a.kind==='dispatched:'+phase)
    const t=JSON.parse(raw(ref.path))
    assert.equal(t.status,'completed')
    assert.equal(t.attempt,r.id)
    assert.deepEqual(t.ticket,JSON.parse(launch.body).ticket)
    assert.equal(digest(raw(t.ticket.path)),t.ticket.sha256)
    validate(phase,t)
  }
  return accepted.length
}

export function windowState(window,now){
  if(!window)return 'unavailable'
  return now<window.start?'not_open':now>window.lastStart||now>=window.deadline?'expired':'open'
}
function pendingWindow(){
  try{
    const data=raw(manifest),pack=JSON.parse(data)
    const installed={base:pack.base,package:{path:manifest,sha256:digest(data),bytes:data.length}}
    return windowState(bindOrder(installed).window,Date.now())
  }catch{return 'unavailable'}
}

// Observation only. It is outside the one-shot attempt, never an input to admission.
export function recordPreflight(installed,resources,order){
  const value={at:timestamp(),resources,order,package:installed.package}
  publishFileAtomic(safe(preflightPath),bytes(value))
}
function latestPreflight(){
  try{
    const {at,resources,order,package:pkg}=JSON.parse(raw(preflightPath))
    if(pkg.path===manifest&&digest(raw(manifest))===pkg.sha256&&Number.isFinite(Date.parse(at))&&
       ['passed','blocked'].includes(resources)&&['verified','blocked','unknown'].includes(order))
      return {at,resources,order}
  }catch{/* No verified observation for this package. */}
  return undefined
}

function liveWorker(r){
  if(!['running','stopping'].includes(r.state)||!r.phase||!r.owner)return
  try{
    const guard=JSON.parse(raw('.runtime/ai-painter/owned-worker-guards/active.json'))
    const owner=JSON.parse(r.owner)
    const {ticket}=JSON.parse(r.events.find(e=>e.kind==='launched:'+r.phase).body)
    const expected=['-I','-B',path.join(ROOT,'ml/ai-painter/scripts/native_stage0_formal_worker.py'),
      '--candidate',candidate,'--qualify',r.phase,r.id,ticket.sha256]
    assert.equal(guard.commandSha256,digest(bytes(expected)))
    assert.equal(guard.runnerPid,owner.pid)
    const host=queryNativeHost()
    assert(host.ProcessQueryComplete&&host.MachineIdentitySha256===owner.machine)
    assert(host.Processes.some(p=>p.Pid===owner.pid&&p.CreationUtc===owner.created))
    const workers=host.Processes.filter(p=>p.ExecutablePath?.toLowerCase()===guard.executable.toLowerCase()&&
      p.CommandLine?.includes(r.id)&&p.CommandLine.includes(ticket.sha256)&&Date.parse(p.CreationUtc)>=Date.parse(guard.recordedAtUtc))
    assert.equal(workers.length,1)
    const {Pid:pid,CreationUtc}=workers[0]
    const heartbeatPath=root+'/'+r.phase+'-'+r.issue.pack.base.sha256+'/heartbeat.json'
    const hb=file(heartbeatPath)?JSON.parse(raw(heartbeatPath)):null
    const heartbeatAt=hb?.workerPid===pid&&hb.runId===candidate&&Date.parse(hb.utc)>=Date.parse(CreationUtc)?hb.utc:null
    return {pid,startedAt:new Date(CreationUtc).toISOString(),heartbeatAt,phase:r.phase,owned:true}
  }catch{return undefined}
}

export function control(action,args,validate){
  const observation={taskId:request.taskId,requestId:request.scope,preflight:latestPreflight()}
  const status=action==='--qualification-status'
  assert.equal(args.length,status?0:1)
  const id=args[0]
  if(!status)assert.match(id,/^[a-f0-9-]{36}$/)
  if(status&&!file(dbName)){
    if(file(anchor)||file(root)&&fs.readdirSync(safe(root)).length)return {state:'unresolved',trainingGranted:false}
    return {...observation,state:'not_issued',windowState:pendingWindow(),trainingGranted:false}
  }
  if(action==='--qualification-stop')stop(id)
  else if(action==='--qualification-recover')recover(id)
  else assert(status,'unknown qualification action')
  if(status){
    const ready=transaction(false,db=>db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='attempt'").get())
    if(!ready)return {state:file(anchor)||file(root+'/issue.json')||file(root+'/claim.json')?'unresolved':'issuing',trainingGranted:false}
  }
  const r=snapshot(id)
  if(!r.owner&&r.state==='issued'&&file(root+'/claim.json'))
    return {id:r.id,state:'unresolved',consumed:null,trainingGranted:false}
  const last=r.events.find(e=>e.kind==='terminal')
  const end=last?JSON.parse(last.body):null
  if(end?.cleanup===true){
    const {receipt,command,executable}=end
    const proof=checkedOwner(receipt,command,executable,JSON.parse(r.owner).pid)
    assert.equal(end.guard,proof.guard)
    assert.equal(end.workerPid,proof.workerPid)
    assert.equal(end.exitCode,proof.exitCode)
  }
  const accepted=verifyAccepted(r,validate)
  const updated=counts(r)
  const confirmed=r.phase&&r.phase===phases[accepted-1]
  return {...observation,id:r.id,state:r.state,phase:r.phase,consumed:Boolean(r.owner),added:updated,
    worker:liveWorker(r),terminalAt:last?.utc??null,terminalSha256:last?digest(Buffer.from(last.body)):null,
    windowState:r.state==='issued'?windowState(r.issue.pack.window,Date.now()):undefined,
    restored:accepted===5?{D:1,G:1}:null,checkpointAccepted:accepted>=4,accepted,
    stopRequestedAt:r.stop,exited:confirmed?true:end?.exited??null,cleanup:confirmed?true:end?.cleanup??null,
    firstError:end?.firstError??null,trainingGranted:false}
}
