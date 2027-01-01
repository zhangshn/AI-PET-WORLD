// Immutable V31 order, distinct from qualification and training tickets.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash,sign,verify} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {ROOT,safe} from './world-initialized-evolution.mjs'
import {BASELINE_DELIVERY,BASELINE_SELECTION,BASELINE_IDENTITY} from './natural-world-baseline-proof.mjs'
import {ensureStage4V2MachineTicketIssuer} from './ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs'
import {publishFileAtomic} from './atomic-file-publication.mjs'

const policy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v31.json'
const digest='ef38faabb9bec7d3c152041fdbcb08b4ddfcb38c14be9137ceb5ba44edaaf1e1'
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
  const request={schema:'stage0-v31-order-1',task:cfg.task,runId:cfg.runId,owner:s.owner,source:contract,publicKey:sha(key),scope:cfg.allow,limits:cfg.limits}
  const publish=(file,body)=>{
    assert(identity)
    const signature=sign(null,bytes(body),identity.privateKey)
    assert(verify(null,bytes(body),key,signature))
    publishFileAtomic(safe(file),bytes({body,signature:signature.toString('base64')}),{exclusive:true})
    return ref(file)
  }
  const read=file=>{
    const {body,signature}=JSON.parse(bound(ref(file)))
    assert(verify(null,bytes(body),key,Buffer.from(signature,'base64')),'V31 signature invalid')
    return body
  }
  if(!exists)publish(location,{issued:now(),request})
  const registered=read(location)
  assert.deepEqual(registered.request,request)
  assert(registered.issued<=now())
  return {cfg,contract,anchor:ref(location),publish,read}
}
