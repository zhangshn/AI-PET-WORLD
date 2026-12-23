// The paired controller owns every durable receipt. A low token can only
// populate a private, metered phase. Never derive a destination from stdout.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {checkedOwner} from './native-stage0-qualification.mjs'

const tree='.runtime/ai-painter',studies=tree+'/learning-capacity-experiments'
const tools='ml/ai-painter/scripts/paired_output_164.py'
const phases=['cpu','reload','first','review-first','last','review-last']
const sha=data=>createHash('sha256').update(data).digest('hex')
const read=file=>JSON.parse(fs.readFileSync(file))
const command=(exe,timeout,...args)=>JSON.parse(execFileSync(exe,['-I','-B',path.resolve(tools),...args],
  {encoding:'utf8',windowsHide:true,timeout,env:{...process.env,CUDA_VISIBLE_DEVICES:''}}))
const guard=tree+'/owned-worker-guards/active.json'
const low='S-1-16-4096'
const purposeNames=['independence-164-timing-v1','independence-164-v9']

export function pairedController(exe,body){
  const who=command(exe,undefined,'identity')
  assert(['S-1-16-8192','S-1-16-12288'].includes(who.integrity)&&!who.restricted.length)
  assert.equal(who.user,body.workerPrincipal)
  assert.match(who.user,/^S-1-5-21-(\d+-){3}\d+$/)
  assert.match(who.logon,/^S-1-5-5-\d+-\d+$/)
  return who
}

export function verifyPairedOutputToken(token,binding){
  assert.equal(token.user,binding.user)
  assert.equal(token.logon,binding.logon)
  assert.equal(token.integrity,low)
  assert.equal(token.adminEnabled,false)
  // These are the restricting SIDs returned by the kernel, not new grants.
  assert.deepEqual(token.restricted,[binding.user,binding.logon,'S-1-5-12','S-1-5-33','S-1-1-0'].sort())
}

export function validateOutputExit(receipt){
  assert(receipt.ownerClosed&&receipt.liveOwnerCleanupConfirmed&&receipt.cleanupConfirmed&&
    receipt.guardReleaseConfirmed&&receipt.proof.activeProcessesAfterCleanup===0&&receipt.proof.exitCode===0&&
    !receipt.firstStop&&!receipt.termination&&!receipt.protocolError,'unconfirmed output owner')
  assert.equal(receipt.nativeBuild.readerBuild.sha256,sha(fs.readFileSync('scripts/windows/ai-painter-paired-reader.cs')))
  const source=JSON.parse(Buffer.from(receipt.proof.bindingBase64,'base64'))
  assert(source.guard.pairedReader===true&&source.guard.identity===receipt.guard.identity)
  assert.deepEqual(source.nativeBuild.readerBuild,receipt.nativeBuild.readerBuild)
}

function privatePhase(area,who){
  fs.mkdirSync(area)
  const acl=(...args)=>execFileSync(path.join(process.env.SystemRoot,'System32','icacls.exe'),
    [path.resolve(area),...args],{windowsHide:true})
  // No DELETE on the phase root, MODIFY on descendants. Nothing is propagated upwards.
  const sid='*'+who.logon
  acl('/setintegritylevel','(OI)(CI)L')
  acl('/inheritance:r','/grant:r','*S-1-5-18:(OI)(CI)F',sid+':(RX,W)',sid+':(OI)(CI)(IO)M')
}

function checkRoot(dir,id){
  assert(purposeNames.includes(id)&&dir===studies+'/'+id)
  const root=fs.realpathSync('.runtime')
  for(const f of [tree,studies,dir]){
    assert.equal(fs.realpathSync(f),path.join(root,path.relative('.runtime',f)))
    assert(!fs.lstatSync(f).isSymbolicLink())
  }
}

function canRecord(base){
  const file=base+'/.output-'+randomUUID()+'.tmp'
  const bytes=Buffer.from(randomUUID())
  fs.writeFileSync(file,bytes,{flag:'wx',flush:true})
  assert.deepEqual(fs.readFileSync(file),bytes)
  fs.unlinkSync(file)
}

export function preparedOutput(dir,b,pin,ref){
  checkRoot(dir,b.runId)
  const reservation=dir+'/reservation.json',proof=dir+'/reader-proof.json'
  const slot=read(reservation),evidence=read(proof)
  assert.equal(slot.runId,b.runId)
  assert.equal(slot.program,b.programDigest)
  assert.equal(slot.state,'reserved_not_accepted')
  assert.deepEqual(slot.policy,pin)
  assert.deepEqual(slot.grant,b.inputs.isolationRelease)
  assert.deepEqual(slot.meter,b.inputs.metering)
  assert.deepEqual(evidence.reservation,ref(reservation))
  assert.equal(evidence.reader.nonce,slot.nonce)
  assert.equal(evidence.reader.runId,slot.runId)
  assert.equal(evidence.reader.pid,evidence.owner.workerPid)
  assert(evidence.owner.cleanup&&evidence.reader.roundTrip&&evidence.reader.protected===1066)
  assert.deepEqual(evidence.reader.phases,phases)
  verifyPairedOutputToken(evidence.reader.token,slot)
  return {reservation:ref(reservation),proof:ref(proof),nonce:slot.nonce}
}

export async function preparePairedOutput({dir,b,pin,exe,ref,timeout,verifyReader,write}){
  assert(!fs.existsSync(guard),'live or unresolved owner')
  checkRoot(dir,b.runId)
  const grant=b.inputs.isolationRelease
  assert.deepEqual(ref(grant.path),grant)
  const {body}=read(grant.path)
  assert.equal(body.program,b.programDigest)
  assert.equal(body.runId,b.runId)
  const {user,logon}=pairedController(exe.path,body)
  const nonce=randomUUID(),incoming=dir+'/_incoming-'+nonce
  const {package:limit,records,staging}=b.storageContract
  assert.equal(limit,(b.runId===purposeNames[0]?640:544)*1048576)
  const record={nonce,user,logon,policy:pin,runId:b.runId,program:b.programDigest,meter:b.inputs.metering,
    grant,state:'reserved_not_accepted',package:limit,records,staging,previous:b.predecessorRegistry,
    reserved:{packages:1,D:b.budget,G:b.budget,cpuMs:b.remainingCpuMs},at:new Date().toISOString()}
  const reservation=dir+'/reservation.json'
  assert(!fs.existsSync(reservation),'reservation already exists')
  write(reservation,record)
  const anchor=ref(reservation)
  fs.mkdirSync(incoming)
  for(const phase of phases)privatePhase(incoming+'/'+phase,record)
  for(const base of [dir,path.dirname(grant.path),tree+'/current-execution-registry',tree+'/owned-worker-guards'])canRecord(base)
  const args=['-I','-B',path.resolve(tools),'probe',b.runId,nonce]
  const out=await runOwnedWorker(exe.path,args,{cwd:process.cwd(),timeout:timeout(),pairedReader:true,
    env:{...process.env,CUDA_VISIBLE_DEVICES:''},abortReason:()=>fs.existsSync(dir+'/cancel')?'stop':null})
  const receipt=out.ownedReceipt
  validateOutputExit(receipt)
  const owner=checkedOwner(receipt,sha(JSON.stringify(args)),exe.sha256,process.pid)
  const reader=JSON.parse(out.stdout)
  verifyPairedOutputToken(reader.token,record)
  verifyReader(body,reader.token)
  assert.deepEqual(anchor,ref(reservation))
  write(dir+'/reader-proof.json',{reservation:anchor,owner,reader,receipt})
  return preparedOutput(dir,b,pin,ref)
}

export function receivePairedOutput(exe,b,name,nonce,out,workerPid,deadline){
  validateOutputExit(out.ownedReceipt)
  assert.equal(workerPid,out.ownedReceipt.proof.rootPid)
  assert(phases.includes(name)&&purposeNames.includes(b.runId))
  const manifest=out.stdout.trim()
  assert.match(manifest,/^[a-f0-9]{64}$/)
  const remaining=deadline-Date.now()
  assert(Number.isSafeInteger(remaining)&&remaining>0,'receipt deadline reached')
  const result=command(exe.path,remaining,'receive',b.runId,name,nonce,manifest,String(workerPid))
  assert(result.files>=2&&result.pid===workerPid&&result.phase===name&&result.runId===b.runId)
  assert(Date.now()<=deadline,'late receipt, cannot seal')
  assert.equal(result.sha256,manifest)
  return result
}
