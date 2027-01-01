// Immutable V32 order, distinct from qualification and training tickets.
import assert from 'node:assert/strict'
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

export async function exclusive(action){
  const o=inheritance(true),root=o.cfg.root
  const handover=ref(root+'/handover.json'),owner=o.read(handover.path)
  assert.deepEqual(owner.amendment,o.amendment)
  const history=JSON.parse(bound(owner.report))
  bound(history.owner)
  assert.equal(history.thread,owner.thread)
  assert.equal(process.env.CODEX_THREAD_ID,owner.thread,'stale V32 controller')
  const lock=new DatabaseSync(safe(root+'/controller.sqlite'))
  try {
    lock.exec('BEGIN EXCLUSIVE')
    assert.deepEqual(ref(handover.path),handover)
    assert(!fs.existsSync(safe('.runtime/ai-painter/owned-worker-guards/active.json')),'worker guard active')
    return await action({...o,handover,history})
  } finally {lock.close()}
}
