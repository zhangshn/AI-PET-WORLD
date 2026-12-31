// Producer for the existing native service. The consumer has no order creation route.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash,sign,verify} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {ROOT,safe} from './world-initialized-evolution.mjs'
import {BASELINE_DELIVERY,BASELINE_SELECTION,BASELINE_IDENTITY} from './natural-world-baseline-proof.mjs'
import {ensureStage4V2MachineTicketIssuer} from './ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs'
import {publishFileAtomic} from './atomic-file-publication.mjs'

import {buildQualification1699,key1699,schema1699,scope1699} from './native-stage0-qualification-1699.mjs'

// Route selection alone never authorises a run. The service verifies the
// frozen manifest pin, then taskSource replays its owner and program bindings.
export const numeric1699=process.argv.includes('--v30-1699')
export const keyRoot=numeric1699?key1699:'.runtime/ai-painter/machine-keys/native-stage0-qualification-v1'
export const scope=numeric1699?scope1699:'WORLD-BASELINE-001/PLAN-02-005/native-stage0-qualification-v1'
export const qualificationSuffix=numeric1699?'-qualification-independent-1699-r4':'-qualification-independent'
export const schemaVersion=numeric1699?schema1699:'ai-painter-native-stage0-qualification-v3'
export const orderPath=keyRoot+'/work-order.json'
const requestPath=keyRoot+'-work-request.json'
const deployment=keyRoot+'.deploy'
const basePath='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v30.json'
export const manifest='data/ai-painter/system-governance/'+schemaVersion+'.json'
const expectedBase='a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d'
const guide='docs/game-world-generation/CURRENT_EXECUTION_GUIDE_20260710.md'
const bytes=x=>Buffer.from(JSON.stringify(x))
const hash=b=>createHash('sha256').update(b).digest('hex')
const present=p=>fs.existsSync(safe(p))
function read(path){
  const file=safe(path),stat=fs.statSync(file)
  assert(stat.isFile()&&stat.nlink===1&&stat.size>0&&stat.size<=2**21,'invalid qualification task source')
  return fs.readFileSync(file)
}
function bound(ref,path){
  assert.equal(ref.path,path)
  const b=read(path)
  assert.equal(ref.bytes,b.length)
  assert.equal(ref.sha256,hash(b),'changed task source '+path)
  return b
}

// The active baseline identifies the business delivery only. It grants no
// technical qualification. The pinned failure and plan select this single action.
export function taskSource(installed){
  const policy=JSON.parse(bound(installed.base,basePath))
  assert.equal(installed.base.sha256,expectedBase)
  const pack=JSON.parse(bound(installed.package,manifest))
  assert.deepEqual(pack.base,installed.base)
  if(numeric1699)assert.deepEqual(pack,buildQualification1699().pack,'unbound 1699 qualification')
  const {source,request}=pack
  const origin=JSON.parse(bound(source.baseline,BASELINE_SELECTION))
  assert.equal(origin.schemaVersion,'natural-world-baseline-compatibility-selection-v1')
  assert.equal(origin.deliveryId,BASELINE_DELIVERY)
  assert.deepEqual(origin.identity,BASELINE_IDENTITY)
  assert.deepEqual(origin.proofRef,source.proof)
  assert.equal(JSON.parse(bound(origin.proofRef,source.proof.path)).schemaVersion,'natural-world-baseline-compatibility-proof-v1')
  const plan=bound(source.plan,guide).toString().split(/\r?\n/).filter(l=>l.startsWith('{"id":"PLAN-02-005",'))
  assert.equal(plan.length,1)
  const item=JSON.parse(plan[0].replace(/,$/,''))
  assert.equal(item.moduleId,'2')
  assert.deepEqual(item.dependsOn,['PLAN-02-003'])
  const root=policy.service.realRunRoot
  const event=JSON.parse(bound(source.event,root+'/events/terminal.json'))
  const failed=JSON.parse(bound(event.source,root+'/terminal.json'))
  assert.equal(event.eventId,'terminal')
  assert.equal(event.runId,policy.runId)
  assert.equal(event.status,'failed_closed')
  assert.equal(failed.runId,event.runId)
  assert.equal(failed.status,event.status)
  assert.equal(failed.sealedSegments,1)
  assert.equal(failed.sealedPairs,24)
  assert.equal(policy.automaticRetries,0)
  assert.equal(policy.dataRoles.optimizerSplit,'train')
  assert.deepEqual(request,{taskId:origin.deliveryId,plan:item.id,action:'independent-qualification',
    candidate:event.runId,scope})
  assert.equal(pack.candidate,event.runId)
  assert.equal(pack.orderPath,orderPath)
  return {source,request,...installed}
}

function clock(){
  const db=new DatabaseSync(':memory:')
  try{
    const {ms}=db.prepare("SELECT CAST(round(unixepoch('subsec')*1000) AS INTEGER) AS ms").get()
    assert(Number.isSafeInteger(ms)&&Math.abs(ms-Date.now())<4000,'unverified native order clock')
    return ms
  }finally{db.close()}
}

// Keep all five worker limits separate from the scheduling allowance. One
// CPU-sized slot is reserved for handoff and one for dispatch, never for work.
export function orderBody(registration){
  const {issued,request,base,package:pkg}=registration
  assert(Number.isSafeInteger(issued)&&issued>0)
  const overheadMs=300000,lastStart=issued+300000
  const deadline=lastStart+300000+2100000+600000+overheadMs
  return {version:1,request,base,package:pkg,maxAttempts:1,retries:0,issued,start:issued,
    lastStart,deadline,credentialExpiry:deadline,taskDeadline:deadline,overheadMs,
    registrationSha256:hash(bytes(registration))}
}

export function verifyTaskOrder(installed,body,key){
  const raw=read(requestPath)
  const registration=JSON.parse(raw)
  assert(raw.equals(bytes(registration))&&body.registrationSha256===hash(raw),'work request bytes changed')
  const source=taskSource(installed)
  assert.deepEqual(registration,{...source,issuerSha256:hash(key),issued:registration.issued})
  assert.deepEqual(body,orderBody(registration),'work order does not match the machine request')
}

function checkVacant(source){
  const root='.runtime/ai-painter/native-stage0-formal-training/'+source.request.candidate+qualificationSuffix
  assert(!present(keyRoot+'.staging')&&!present(keyRoot+'/independent-issue.json')&&!present(root),
    'unresolved native qualification or issuer publication')
  assert(!present(orderPath)&&!present(requestPath),'native work order already requested')
}

// Deployment is explicit. No generation on preflight, issue, consume or restart.
export function initializeTaskIssuer(installed){
  const source=taskSource(installed)
  checkVacant(source)
  fs.mkdirSync(safe('.runtime/ai-painter/machine-keys'),{recursive:true})
  const lock=safe(deployment)
  fs.mkdirSync(lock)
  try{
    checkVacant(source)
    if(present(keyRoot))assert(present(keyRoot+'/issuer.json'),'incomplete native issuer')
    const {privateKey,issuer}=ensureStage4V2MachineTicketIssuer({projectRoot:ROOT,machineKeyRoot:keyRoot})
    assert.equal(issuer.protectedPrivateKey.protectionScheme,'windows_dpapi_local_machine_v1')
    assert.equal(issuer.protectedPrivateKey.plaintextPersistenceAllowed,false)
    const key=read(keyRoot+'/public-key.pem')
    const challenge=bytes({purpose:'native-issuer-readback',...source})
    assert(verify(null,challenge,key,sign(null,challenge,privateKey)))
    return {taskId:source.request.taskId,issuerSha256:hash(key),verified:true}
  }finally{fs.rmdirSync(lock)}
}

export function registerTaskOrder(installed){
  const source=taskSource(installed)
  checkVacant(source)
  assert(!present(deployment)&&present(keyRoot+'/issuer.json'),'deploy the machine identity first')
  const {privateKey}=ensureStage4V2MachineTicketIssuer({projectRoot:ROOT,machineKeyRoot:keyRoot})
  const key=read(keyRoot+'/public-key.pem')
  const registration={...source,issuerSha256:hash(key),issued:clock()}
  const body=orderBody(registration)
  const signature=sign(null,bytes(body),privateKey)
  assert(verify(null,bytes(body),key,signature))
  checkVacant(source)
  assert.deepEqual(taskSource(installed),source)
  publishFileAtomic(safe(requestPath),bytes(registration),{exclusive:true,createParent:false})
  verifyTaskOrder(installed,body,key)
  const now=clock()
  assert(now>=body.start&&now<=body.lastStart,'machine task window closed')
  const data=bytes({body,signature:signature.toString('base64')})
  publishFileAtomic(safe(orderPath),data,{exclusive:true,createParent:false})
  assert.equal(hash(read(orderPath)),hash(data))
  return {taskId:source.request.taskId,requestId:source.request.scope,orderSha256:hash(data),
    registrationSha256:body.registrationSha256,deadline:body.deadline,lastStart:body.lastStart}
}
