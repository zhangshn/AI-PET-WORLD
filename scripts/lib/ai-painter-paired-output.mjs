// The paired controller owns every durable receipt. A low token can only
// populate a private, metered phase. Never derive a destination from stdout.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {createHash,randomUUID} from 'node:crypto'
import {promisify} from 'node:util'
import {execFile,execFileSync} from 'node:child_process'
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
  assert(!fs.existsSync(path.dirname(guard)+'/reboot-recovery-'+receipt.guard.identity+'/invalidated.json'),'retired worker')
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
  assert(purposeNames.includes(id))
  const suffix=dir.slice((studies+'/'+id).length)
  assert(dir===studies+'/'+id+suffix&&(!suffix||/^-g[0-9a-f]{32}$/.test(suffix)))
  const root=fs.realpathSync('.runtime')
  for(const f of [tree,studies,dir]){
    assert.equal(fs.realpathSync(f),path.join(root,path.relative('.runtime',f)))
    assert(!fs.lstatSync(f).isSymbolicLink())
  }
}


export function phaseEnvironment(dir,runId,nonce,phase){
  checkRoot(dir,runId)
  assert(phases.includes(phase)&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(nonce))
  const slot=read(dir+'/reservation.json')
  assert.equal(slot.nonce,nonce)
  assert.equal(slot.runId,runId)
  const incoming=dir+'/_incoming-'+nonce,local=incoming+'/tmp-'+phase
  for(const place of [incoming,local]){
    assert(!fs.lstatSync(place).isSymbolicLink())
    assert.equal(fs.realpathSync(place),path.join(fs.realpathSync(dir),path.relative(dir,place)))
  }
  assert.deepEqual(fs.readdirSync(local),[],'occupied temporary area')
  const temp=path.resolve(local)
  return {AI_PAINTER_EXECUTION:path.basename(dir),TEMP:temp,TMP:temp,TMPDIR:temp,TORCHINDUCTOR_CACHE_DIR:path.join(temp,'inductor'),
    TRITON_CACHE_DIR:path.join(temp,'triton'),CUDA_CACHE_DISABLE:'1',CUDA_CACHE_MAXSIZE:String(16*1048576),CUDA_CACHE_PATH:path.join(temp,'cuda'),
    TORCH_EXTENSIONS_DIR:path.join(temp,'extensions')}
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
  assert.equal(path.basename(dir),b.executionId??b.runId)
  const reservation=dir+'/reservation.json',proof=dir+'/reader-proof.json'
  const slot=read(reservation),evidence=read(proof)
  assert.equal(slot.runId,b.runId)
  assert.equal(slot.program,b.programDigest)
  assert.equal(slot.state,'reserved_not_accepted')
  assert.deepEqual(slot.policy,b.inputs.executionRequest??pin)
  assert.deepEqual(slot.grant,b.inputs.inputAccess??b.inputs.isolationRelease)
  if(b.inputs.executionRequest){
    assert.deepEqual(ref(slot.policy.path),slot.policy)
    const request=read(slot.policy.path)
    for(const field of ['executionId','requestId','recovery'])assert.deepEqual(request[field],b[field])
    for(const key of ['runId','programDigest','predecessorRegistry','segments','storageContract','parent','budget'])assert.deepEqual(request[key],b[key])
    assert.deepEqual(request.inputAccess,slot.grant)
  }
  assert.deepEqual(slot.meter,b.inputs.metering)
  assert.deepEqual(evidence.reservation,ref(reservation))
  assert.equal(evidence.reader.nonce,slot.nonce)
  assert.equal(evidence.reader.runId,slot.runId)
  assert.equal(evidence.reader.pid,evidence.owner.workerPid)
  assert(evidence.owner.cleanup&&evidence.reader.roundTrip&&evidence.reader.protected===1066)
  assert.deepEqual(evidence.reader.phases,phases)
  assert.deepEqual(evidence.reader.temporary,phases)
  verifyPairedOutputToken(evidence.reader.token,slot)
  return {reservation:ref(reservation),proof:ref(proof),nonce:slot.nonce}
}

export async function preparePairedOutput({dir,b,pin,exe,ref,timeout,verifyReader,write}){
  assert(!fs.existsSync(guard)&&!fs.existsSync(path.dirname(guard)+'/reboot-recovery.claim.json'),'live or unresolved owner')
  checkRoot(dir,b.runId)
  assert.equal(path.basename(dir),b.executionId??b.runId)
  const grant=b.inputs.inputAccess??b.inputs.isolationRelease
  assert.deepEqual(ref(grant.path),grant)
  const {body}=read(grant.path)
  assert.equal(body.program,b.programDigest)
  assert.equal(body.runId,b.runId)
  const {user,logon}=pairedController(exe.path,body)
  const nonce=randomUUID(),incoming=dir+'/_incoming-'+nonce
  const {package:limit,records,staging}=b.storageContract
  if(b.storageContract.adjustment){
    const {readOrdinaryStorage}=await import('./ai-painter-independence.mjs')
    const version=readOrdinaryStorage(b.inputs.storageVersion)
    assert.deepEqual(version.limits,b.storageContract)
    assert.equal(version.executionId,b.executionId)
    assert.deepEqual(read(b.inputs.storageConfirmation.path).version,b.inputs.storageVersion)
    assert.equal(limit,b.storageContract.learning)
  }else assert.equal(limit,(b.runId===purposeNames[0]?640:544)*1048576)
  const record={nonce,user,logon,policy:b.inputs.executionRequest??pin,runId:b.runId,program:b.programDigest,meter:b.inputs.metering,
    grant,state:'reserved_not_accepted',package:limit,records,staging,previous:b.predecessorRegistry,
    ...(b.storageContract.adjustment?{storageVersion:b.inputs.storageVersion}:{}),
    reserved:{packages:b.recovery?.consumption?.packages??1,D:b.budget,G:b.budget,cpuMs:b.remainingCpuMs},at:new Date().toISOString()}
  const reservation=dir+'/reservation.json'
  assert(!fs.existsSync(reservation),'reservation already exists')
  write(reservation,record)
  const anchor=ref(reservation)
  fs.mkdirSync(incoming)
  // This newly created, controller-owned directory alone supplies WRITE_OWNER
  // on child directories before setting their individual low integrity labels.
  assert(!fs.lstatSync(incoming).isSymbolicLink())
  assert.equal(fs.realpathSync(incoming),path.join(fs.realpathSync(dir),path.basename(incoming)))
  execFileSync(path.join(process.env.SystemRoot,'System32','icacls.exe'),
    [path.resolve(incoming),'/inheritance:r','/grant:r','*S-1-5-18:(OI)(CI)F','*'+user+':(OI)(CI)F'],{windowsHide:true})
  for(const phase of phases){
    privatePhase(incoming+'/'+phase,record)
    privatePhase(incoming+'/tmp-'+phase,record)
    phaseEnvironment(dir,b.runId,nonce,phase)
  }
  for(const base of [dir,path.dirname(grant.path),tree+'/current-execution-registry',tree+'/owned-worker-guards'])canRecord(base)
  const args=['-I','-B',path.resolve(tools),'probe',b.runId,nonce]
  const out=await runOwnedWorker(exe.path,args,{cwd:process.cwd(),timeout:timeout(),pairedReader:true,
    env:{...process.env,...phaseEnvironment(dir,b.runId,nonce,'cpu'),CUDA_VISIBLE_DEVICES:''},abortReason:()=>fs.existsSync(dir+'/cancel')?'stop':null})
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
  const manifest=out.stdout.trim().split(/\r?\n/).filter(x=>!/^([PU]):/.test(x)).join('\n')
  assert.match(manifest,/^[a-f0-9]{64}$/)
  const remaining=deadline-Date.now()
  assert(Number.isSafeInteger(remaining)&&remaining>0,'receipt deadline reached')
  const result=command(exe.path,remaining,'receive',b.executionId??b.runId,name,nonce,manifest,String(workerPid))
  assert(result.files>=2&&result.pid===workerPid&&result.phase===name&&result.runId===b.runId)
  assert(Date.now()<=deadline,'late receipt, cannot seal')
  assert.equal(result.sha256,manifest)
  return result
}

// The pipe carries evidence only. Paths always come from the bound ticket.
// The single worker waits for this durable response, never for its own exit.
export function stageChannel({b,ticket,dir,exe,write,ref,cancelled}){
  const stage=ticket.phase,location=dir+'/'+stage,until=ticket.control.request
  assert(['first','last'].includes(stage)&&ticket.runId===b.runId)
  const start=10+(b.recovery?.window?.depth??0)+(stage==='first'?0:b.segments[0]),end=start+b.segments[stage==='first'?0:1]
  const receipt=ref(location+'/ticket.json')
  const progress={F:{D:start,G:start},J:{D:start,G:start}}
  const commits=new Map()
  let pending=Promise.resolve(),failure
  function record(line,workerPid){
    assert(line.length<1024&&/^[UP]:/.test(line),'invalid phase message')
    const msg=JSON.parse(line.slice(2))
    const {arm,pid}=msg
    assert(pid===workerPid&&['F','J'].includes(arm)&&!failure)
    const row=progress[arm],base=location+'/'+arm
    if(line.startsWith('U:')){
      assert(!commits.has(arm))
      const key=row.D===row.G?'D':'G'
      assert(key===msg.key&&msg.step===row[key]+1&&msg.step<=end)
      assert.match(msg.proof,/^[0-9a-f]{64}$/)
      row[key]++
      write(base+'/applied-'+msg.step+'-'+key+'.json',{...msg,stage,ticket:receipt,at:new Date().toISOString()})
      return
    }
    assert(msg.phase===stage&&row.D===end&&row.G===end)
    assert.match(msg.manifest,/^[0-9a-f]{64}$/)
    if(commits.has(arm)){assert.equal(commits.get(arm),msg.manifest);return}
    commits.set(arm,msg.manifest)
    const ack=base+'/committed.json'
    pending=pending.then(async()=>{
      if(fs.existsSync(ack)){
        const prior=read(ack)
        assert(prior.complete&&prior.manifest===msg.manifest&&prior.pid===pid)
        assert.deepEqual(prior.ticket,receipt)
        return
      }
      const timeout=until-Date.now()
      assert(timeout>0&&!cancelled())
      const args=['-I','-B',path.resolve(tools),'checkpoint',b.executionId??b.runId,stage,ticket.outputNonce,msg.manifest,String(pid),arm]
      const {stdout}=await promisify(execFile)(exe.path,args,{timeout,windowsHide:true,encoding:'utf8',env:{...process.env,CUDA_VISIBLE_DEVICES:''}})
      const received=JSON.parse(stdout)
      assert(received.sha256===msg.manifest&&received.files===2&&received.pid===pid)
      const metadata=ref(base+'/arm.json'),cp=ref(base+'/research.pt.z')
      const x=read(metadata.path)
      assert.equal(x.arm,arm)
      assert.equal(x.armPin,sha(ticket.policy.sha256+arm))
      assert.equal(x.inherited,b.inputs.parentCheckpoint.sha256)
      assert(x.checkedReload&&x.start===start&&x.end===end&&x.reloaded.arm===arm&&x.reloaded.step===end)
      assert.deepEqual(x.counts,{generator:end,discriminator:end})
      assert.deepEqual(x.checkpoint,cp)
      assert.deepEqual(x.reloaded.state,x.endStates)
      for(const k of ['networks','adamw','cudaRng','rng','modes','history','counts'])assert.match(x.endStates[k],/^[a-f0-9]{64}$/)
      let parent=b.inputs.parentCheckpoint
      if(stage==='last'){
        const prefix=b.recovery?.prefix
        const version=prefix?.commits[arm]
        if(prefix)assert.deepEqual(ref(version.path),version)
        const prior=read(prefix?version.path:dir+'/first/'+arm+'/committed.json')
        assert(prior.complete&&prior.arm===arm&&prior.runId===b.runId&&prior.end===start)
        assert.deepEqual(prior.policy,prefix?.policy??ticket.policy)
        assert.deepEqual(x.initial,prior.state)
        assert.deepEqual(x.before,prior.after)
        parent=prior.checkpoint
        assert.deepEqual(x.prior,parent)
      }else if(b.recovery?.window){
        const c=b.recovery.commits[arm]
        const from=b.recovery.fromFirst?'first':'last'
        assert.equal(c.commit.path,studies+'/'+b.recovery.window.executionId+'/'+from+'/'+arm+'/committed.json')
        assert.deepEqual(ref(c.commit.path),c.commit)
        const prior=read(c.commit.path)
        assert(prior.complete&&prior.runId===b.runId&&prior.phase===from&&prior.arm===arm&&prior.end===start)
        assert.deepEqual(prior.policy,b.recovery.window.policy)
        assert.deepEqual(prior.state,c.state)
        assert.deepEqual(x.before,prior.after)
        assert.deepEqual(x.initial,prior.state)
        parent=prior.checkpoint
        assert.deepEqual(c.checkpoint,parent)
        assert.deepEqual(x.prior,parent)
      }else assert.deepEqual(x.initial,x.parent)
      assert.deepEqual(ref(parent.path),parent)
      assert.deepEqual(ref(receipt.path),receipt)
      assert(!cancelled()&&Date.now()<until,'checkpoint cancelled or late')
      write(ack,{...msg,runId:b.runId,ticket:receipt,policy:ticket.policy,metadata,checkpoint:cp,parent,
        complete:true,start,end,state:x.endStates,after:x.after,received,committedAt:new Date().toISOString()})
    }).catch(error=>{
      failure=error
      if(!fs.existsSync(ack))write(base+'/commit-failed.json',{ticket:receipt,arm,error:error.message.slice(0,512)})
    })
  }
  return {record,async settled(){
    await pending
    if(failure)throw failure
    assert(commits.size===2,'missing paired checkpoint')
  }}
}
