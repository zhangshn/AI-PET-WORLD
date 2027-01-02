// Immutable V32 order, distinct from qualification and training tickets.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import {createHash,sign,verify} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {ROOT,safe} from './world-initialized-evolution.mjs'
import {BASELINE_DELIVERY,BASELINE_SELECTION,BASELINE_IDENTITY} from './natural-world-baseline-proof.mjs'
import {ensureStage4V2MachineTicketIssuer} from './ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs'
import {publishFileAtomic} from './atomic-file-publication.mjs'

const policy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v32.json'
const digest='4cd369bec43d1bfe07eb29a8d541f16e10f14d527690e983cc7a4f1b6398590d'
const bytes=x=>Buffer.from(JSON.stringify(x))
export const sha=b=>createHash('sha256').update(b).digest('hex')
export function ref(path){
  const f=safe(path)
  assert(fs.lstatSync(f).isFile(),path)
  const b=fs.readFileSync(f)
  return {path,bytes:b.length,sha256:sha(b)}
}
export function bound(r){
  const b=fs.readFileSync(safe(r.path))
  assert.equal(sha(b),r.sha256,r.path)
  assert.equal(b.length,r.bytes)
  return b
}
export function now(){
  const db=new DatabaseSync(':memory:')
  try{
    const t=db.prepare("SELECT CAST(round(unixepoch('subsec')*1000) AS INTEGER) AS ms").get().ms
    assert(Number.isSafeInteger(t)&&Math.abs(t-Date.now())<4000)
    return t
  }finally{db.close()}
}
export function order(deploy=false){
  const contract=ref(policy)
  assert.equal(contract.sha256,digest)
  const cfg=JSON.parse(bound(contract))
  const s=cfg.source
  for(const b of Object.values(s)){
    if(b!==s.interpreter){bound(b);continue}
    assert(fs.lstatSync(b.path).isFile())
    const file=fs.readFileSync(b.path)
    assert.equal(file.length,b.bytes)
    assert.equal(sha(file),b.sha256)
  }
  const selected=JSON.parse(bound(s.baseline))
  assert.equal(s.baseline.path,BASELINE_SELECTION)
  assert.equal(selected.deliveryId,BASELINE_DELIVERY)
  assert.deepEqual(selected.identity,BASELINE_IDENTITY)
  assert.deepEqual(selected.proofRef,s.proof)
  for(const id of cfg.plans)assert.equal(bound(s.plan).toString().split(/\r?\n/).filter(l=>l.startsWith('{"id":"'+id+'",')).length,1)
  const review=JSON.parse(bound(s.review)),diag=JSON.parse(bound(s.diagnosis))
  assert.equal(review.epoch,24)
  assert.equal(review.qualityPassed,false)
  assert.equal(review.runId,diag.runId)
  assert.equal(diag.checks.end,1152)
  assert.equal(cfg.math.parent,null)
  const location=cfg.machineRoot+'/work-order.json'
  const exists=fs.existsSync(safe(location))
  if(!deploy||exists)assert(fs.existsSync(safe(cfg.machineRoot+'/issuer.json'))&&exists,'missing installed order')
  const identity=deploy?ensureStage4V2MachineTicketIssuer({projectRoot:ROOT,machineKeyRoot:cfg.machineRoot}):null
  if(identity)assert.equal(identity.issuer.protectedPrivateKey.protectionScheme,'windows_dpapi_local_machine_v1')
  const key=fs.readFileSync(safe(cfg.machineRoot+'/public-key.pem'))
  const old=JSON.parse(bound(s.predecessor)).body
  assert(old.step===1152&&old.trainingComplete&&!old.qualityPassed)
  assert.deepEqual(old.review,s.predecessorAudit)
  assert.equal(s.owner.sha256,'36fc4b7d9eacb608a4eeb8bd6c69e84547072010c00dc3d3c7b1ccc2079c8a4a')
  assert.equal(cfg.runId,'stage0-native-256-supervision-v32')
  const request={schema:'stage0-v32-order-1',task:cfg.task,runId:cfg.runId,owner:s.owner,source:contract,publicKey:sha(key),scope:cfg.allow,limits:cfg.limits}
  const publish=(file,body)=>{
    assert(identity)
    const signature=sign(null,bytes(body),identity.privateKey)
    assert(verify(null,bytes(body),key,signature))
    publishFileAtomic(safe(file),bytes({body,signature:signature.toString('base64')}),{exclusive:true})
    return ref(file)
  }
  const read=file=>{
    const {body,signature}=JSON.parse(bound(ref(file)))
    assert(verify(null,bytes(body),key,Buffer.from(signature,'base64')),'V32 signature invalid')
    return body
  }
  if(!exists)publish(location,{issued:now(),request})
  const registered=read(location)
  assert.deepEqual(registered.request,request)
  assert(registered.issued<=now())
  return {cfg,contract,anchor:ref(location),publish,read}
}

export function inheritance(deploy=false){
  const o=order(deploy), extra=ref('data/ai-painter/system-governance/native-stage0-v32-inheritance.json')
  assert.equal(extra.sha256,'03bfec33a741cb31c4464a8aa2f2017114db87b28cc9c00fc1110dca9d3c160e')
  const spec=JSON.parse(bound(extra))
  bound(spec.owner)
  const takeover=ref(spec.owner.path.replace('/owner.txt','/takeover.json'))
  const old=JSON.parse(bound(takeover))
  assert.equal(o.cfg.runId,spec.runId)
  assert.deepEqual(old.order,o.anchor)
  assert.deepEqual(old.owner,spec.owner)
  const anchor=o.cfg.root+'/inheritance.json'
  const request={order:o.anchor,extra,takeover,run:spec.runId}
  if(deploy&&!fs.existsSync(anchor))o.publish(anchor,{issued:now(),request})
  const registered=o.read(anchor)
  assert.deepEqual(registered.request,request)
  assert(registered.issued<=now())
  const limits={...spec.limits,safety:o.cfg.limits.safety}
  assert.equal(Object.values(limits.jobs).reduce((s,v)=>s+v,0),limits.totalJobs)
  assert.equal(Object.values(limits.updatesPerNet).reduce((s,v)=>s+v,0),limits.totalPerNet)
  const math={...o.cfg.math}
  delete math.supervision
  const cfg={...o.cfg,limits,math:{...math,coverage:spec.coverage}}
  return {...o,cfg,extra,spec,takeover,amendment:ref(anchor)}
}

const succession={
  thread:'01a2d14d-39c2-73f2-9183-29ea2bcd2e89',
  owner:'fd5e10f5b42cf41d04a377791de5cced9b50f25af4d95188913e58913720fceb',
  previous:'31d1bf2e20e539fa54413439f14cae15abe9aab5713c65b07126bf78e1b20b4c',
  publicKey:'771c99656b1ef7505b6c44b0e7333d11cc9575350cb461bec185f42e9a15746e',
  folder:'.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v32-1717/resume-1720'
}
function verifyAuthority(o){
  const alignment=ref(succession.folder+'/alignment.json')
  assert.equal(alignment.sha256,'ce0bb8d58f62bd9d4ed3a6ba4f5bc63a548ad3ca73434236e7b18b961c2449a0')
  const a=JSON.parse(bound(alignment))
  assert.equal(a.owner.sha256,succession.owner)
  bound(a.owner)
  assert.equal(a.thread,succession.thread)
  assert.equal(a.task,o.cfg.task)
  assert.equal(a.run,o.cfg.runId)
  assert.equal(o.read(o.anchor.path).request.publicKey,succession.publicKey)
  return {alignment,owner:a.owner,thread:a.thread,task:a.task,run:a.run,plans:a.plans}
}
function predecessor(o,previous){
  assert.equal(previous.sha256,succession.previous)
  bound(previous)
  const old=o.read(previous.path)
  assert.deepEqual(old.amendment,o.amendment)
  const report=JSON.parse(bound(old.report))
  bound(report.owner)
  assert.equal(report.thread,old.thread)
  assert.equal(report.run,o.cfg.runId)
  assert.notEqual(old.thread,succession.thread)
  assert(old.issued<=now())
  return old
}
function verifyController(o,file){
  const authority=verifyAuthority(o)
  const head=o.read(file)
  assert.equal(head.schema,'stage0-v32-handover-2')
  assert.equal(head.thread,authority.thread)
  assert.deepEqual(head.amendment,o.amendment)
  const old=predecessor(o,head.previous)
  assert(head.issued>=old.issued&&head.issued<=now())
  const history=JSON.parse(bound(head.report))
  for(const [k,v] of Object.entries({...authority,previous:head.previous,amendment:o.amendment}))
    assert.deepEqual(history[k],v)
  assert.deepEqual(history.priorReport,old.report)
  return history
}
function unlockedSite(root){
  for(const name of [root+'/jobs',root+'/final.json',root+'/cancel','.runtime/ai-painter/owned-worker-guards/active.json'])
    assert(!fs.existsSync(safe(name)),name)
  const ps=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop';Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(pythonw?|owner|node|supervisor)\\.exe$' -and $_.ProcessId -ne "+process.pid+" -and ($_.Name -ne 'node.exe' -or !$_.CommandLine -or $_.CommandLine -match 'stage0|ai-painter|v32') } | ForEach-Object { $_.ProcessId }"],
    {encoding:'utf8',windowsHide:true,timeout:15000})
  assert.equal(ps.trim(),'','active controller or native process')
}
function settlement(o){
  const path=o.cfg.root+'/preparation/'
  const prior=fs.readdirSync(safe(path.slice(0,-1))).map(id=>{
    const terminal=ref(path+id+'/terminal.json')
    const t=o.read(terminal.path),w=t.ownership
    assert(t.id===id&&t.cleanup&&w.cleanupConfirmed&&w.ownerClosed&&w.guardReleaseConfirmed&&w.liveOwnerCleanupConfirmed)
    assert(w.proof.assignedBeforeResume&&w.proof.killOnJobClose&&w.proof.activeProcessesAfterCleanup===0)
    const receipt=JSON.parse(fs.readFileSync(w.guard.terminalEvidence))
    assert.deepEqual(receipt.proof,w.proof)
    assert.equal(receipt.guard.identity,w.guard.identity)
    assert.equal(receipt.liveOwnerCleanupConfirmed,true)
    assert.deepEqual(t.ticket,ref(path+id+'/ticket.json'))
    const ticket=o.read(t.ticket.path)
    assert(ticket.id===id&&ticket.run===o.cfg.runId&&ticket.issued===t.issued)
    assert.deepEqual(ticket.order,o.anchor)
    if(ticket.handover)assert.equal(ticket.handover.sha256,succession.previous)
    const files=fs.readdirSync(safe(path+id))
    for(const net of ['D','G']){
      const intents=files.filter(k=>k.endsWith('-'+net+'-intent.json')).length
      const applied=files.filter(k=>k.endsWith('-'+net+'-applied.json')).length
      assert.equal(intents,t[net]??0)
      assert.equal(intents-applied,t[net+'frozen']??0)
    }
    assert(t.cpu>=t.frozen&&t.frozen>=0)
    return {id,terminal,issued:t.issued,cleanup:true,cpu:t.cpu,frozen:t.frozen,gpu:t.gpu,
      D:t.D,G:t.G,Dfrozen:t.Dfrozen,Gfrozen:t.Gfrozen,budget:t.budget}
  }).sort((x,y)=>x.issued-y.issued)
  const sum=k=>prior.reduce((n,t)=>n+(t[k]??0),0)
  const first=prior[0].issued,limits=o.cfg.limits
  const coreSeconds=Math.max(limits.initialCoreSeconds,...prior.map(t=>t.budget?.coreSeconds??0))
  const until=Math.max(first+limits.initialSeconds*1000,...prior.map(t=>t.budget?.until??0))
  const capacityMiB=Math.max(limits.initialMiB,...prior.map(t=>t.budget?.capacityMiB??0))
  const budget={paid:sum('cpu')-sum('frozen'),frozen:sum('frozen'),remaining:coreSeconds-sum('cpu'),
    coreSeconds,until,capacityMiB,first,D:sum('D'),G:sum('G'),Dfrozen:sum('Dfrozen'),Gfrozen:sum('Gfrozen'),
    gpuJobs:prior.filter(t=>t.gpu).length,formal:0}
  return {prior:JSON.parse(bytes(prior)),budget}
}

// This authorization fences the pre-training controller only. Never take over an active job.
export function transferController(){
  assert.equal(process.env.CODEX_THREAD_ID,succession.thread)
  const o=inheritance(true),root=o.cfg.root,file=root+'/handover.json'
  const lock=new DatabaseSync(safe(root+'/controller.sqlite'))
  try{
    lock.exec('BEGIN EXCLUSIVE')
    const authority=verifyAuthority(o),current=ref(file)
    if(current.sha256!==succession.previous)return verifyController(o,file).budget
    const old=predecessor(o,current)
    unlockedSite(root)
    const {prior,budget}=settlement(o)
    const hold=ref(root+'/coverage-hold-1719.json'),decision=o.read(hold.path)
    assert.equal(decision.formalAllowed,false)
    bound(decision.delivery)
    bound(decision.status)
    o.read(decision.status.path)
    const archive=root+'/handover-1.json',next=root+'/handover-2.json'
    if(!fs.existsSync(safe(archive)))publishFileAtomic(safe(archive),bound(current),{exclusive:true})
    const previous=ref(archive)
    predecessor(o,previous)
    const reportPath=succession.folder+'/handover.json'
    const data={...authority,previous,priorReport:old.report,amendment:o.amendment,hold,prior,budget}
    if(!fs.existsSync(safe(reportPath)))publishFileAtomic(safe(reportPath),bytes(data),{exclusive:true})
    const report=ref(reportPath)
    assert.deepEqual(JSON.parse(bound(report)),data)
    if(!fs.existsSync(safe(next)))o.publish(next,{schema:'stage0-v32-handover-2',thread:authority.thread,
      previous,report,amendment:o.amendment,issued:now()})
    assert.deepEqual(verifyController(o,next),data)
    publishFileAtomic(safe(file),bound(ref(next)),{beforePublish(){
      unlockedSite(root)
      assert.deepEqual(ref(file),current)
    }})
    return verifyController(inheritance(),file).budget
  }finally{lock.close()}
}

export function correction(o){
  const file=o.cfg.root+'/correction.json'
  const request=ref(succession.folder+'/rebind.json')
  assert.equal(request.sha256,'62ae81efb56aba7a8269e0058a1f8d7374b7d5bfeede4b1cbecd2db6232c5d61')
  const data=JSON.parse(bound(request))
  const {previous,run,task,...source}=data
  assert.equal(run,o.cfg.runId)
  assert.equal(task,o.cfg.task)
  assert.deepEqual(previous,o.cfg.source.sourceRelease)
  for(const f of Object.values(source))bound(f)
  if(!fs.existsSync(safe(file)))return {request,source}
  const body=o.read(file)
  assert.deepEqual(body.request,request)
  assert.deepEqual(body.amendment,o.amendment)
  assert.deepEqual(body.handover,o.handover)
  assert(body.issued<=now())
  return {request,source,receipt:ref(file)}
}

export async function bindCorrection(){
  return exclusive(async o=>{
    const {request,source,receipt}=correction(o)
    if(receipt)return receipt
    unlockedSite(o.cfg.root)
    const {verifyPublishedCorrectionParent}=await import('./ai-painter-corrected-parent-replay.mjs')
    const {path,sha256}=source.sourceRelease
    const {manifest,source:index}=await verifyPublishedCorrectionParent({root:ROOT,binding:{path,sha256}})
    assert.equal(manifest.qualification.dataQualifiedForTraining,true)
    const old=JSON.parse(bound(o.cfg.source.sourceRelease))
    for(const k of ['channelOrder','continuousChannelIds'])assert.deepEqual(manifest.identityPayload[k],old.identityPayload[k])
    for(const k of Object.keys(old.splits))if(k!=='train')assert.equal(manifest.splits[k].sha256,old.splits[k].sha256)
    assert.equal(manifest.splits.train.sha256,source.trainMembership.sha256)
    const rows=JSON.parse(bound(ref(old.sourceIndex.path))).samples
    assert.equal(ref(old.sourceIndex.path).sha256,old.sourceIndex.sha256)
    assert.equal(rows.length,64)
    const changed=[]
    for(const [i,prior] of rows.entries()){
      const next=index.samples[i]
      if(prior.sampleId===next.sampleId){assert.deepEqual(prior,next);continue}
      assert.equal(next.split,'train')
      assert.equal(prior.split,'train')
      assert.deepEqual(prior.conditionPack,next.conditionPack)
      assert.equal(prior.capacitySlotId,next.capacitySlotId)
      changed.push(next.capacitySlotId)
    }
    assert.deepEqual(changed.sort(),[160,162,169,171].map(n=>'v7-capacity-slot-'+n))
    const operands=JSON.parse(bound(source.sourceOperands))
    const before=JSON.parse(bound(o.cfg.source.sourceOperands))
    assert.deepEqual(operands.historicalTrainOrder,JSON.parse(bound(source.trainMembership)).sampleIds)
    assert.equal(operands.inputs.length,48)
    for(const [i,item] of operands.inputs.entries()){
      const prev=before.inputs[i]
      const next=index.samples.find(x=>x.sampleId===item.id)
      assert.equal(next.split,'train')
      assert.equal(next.capacitySlotId,rows.find(x=>x.sampleId===prev.id).capacitySlotId)
      assert.deepEqual(item.image,next.image)
      assert.deepEqual(item.pack,next.conditionPack)
      assert.deepEqual({...item.input,image:prev.input.image},prev.input)
    }
    const labels=JSON.parse(bound(source.correctionLabels))
    for(const f of [labels.review,...labels.sheets])bound(f)
    const result=o.publish(o.cfg.root+'/correction.json',{issued:now(),request,amendment:o.amendment,handover:o.handover,changed})
    assert.deepEqual(correction(o).receipt,result)
    return result
  })
}

export async function exclusive(action){
  const o=inheritance(true),root=o.cfg.root
  const lock=new DatabaseSync(safe(root+'/controller.sqlite'))
  try{
    lock.exec('BEGIN EXCLUSIVE')
    const handover=ref(root+'/handover.json')
    const history=verifyController(o,handover.path)
    assert.equal(process.env.CODEX_THREAD_ID,history.thread,'stale V32 controller')
    assert.deepEqual(ref(handover.path),handover)
    assert.equal(handover.sha256,ref(root+'/handover-2.json').sha256)
    assert(!fs.existsSync(safe('.runtime/ai-painter/owned-worker-guards/active.json')),'worker guard active')
    return await action({...o,handover,history})
  }finally{lock.close()}
}
