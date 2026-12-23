// Only the failed 1646-E no-model probe. No study or boot-replay authority.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash,randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {queryNativeHost} from './ai-painter-owned-worker-recovery-input.mjs'
import {readCurrentExecutionRegistry} from '../../src/server/ai-painter-current-execution-registry.mjs'

const caseId='9cd071e6-7649-42f7-af64-83fb42bbfd59'
const root='.runtime/ai-painter',base=root+'/owned-worker-guards',dir=base+'/reboot-recovery-'+caseId
const records=root+'/controller-repair-reviews/world-baseline-001-module2-20261206/natural-20261220-191620-NATURAL-1617-PAIRED/'
const guard=base+'/active.json',archive=dir+'/guard.json'
const digest=b=>createHash('sha256').update(b).digest('hex')
const read=file=>JSON.parse(fs.readFileSync(file))
const now=()=>new Date().toISOString()
function bound(file,sha256){
  const st=fs.lstatSync(file)
  assert(st.isFile()&&st.nlink===1&&!st.isSymbolicLink(),file)
  const bytes=fs.readFileSync(file)
  assert.equal(digest(bytes),sha256,file)
  return bytes
}
const json=ref=>JSON.parse(bound(ref.path,ref.sha256))
function write(file,data){
  fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx',flush:true})
  assert.deepEqual(read(file),data)
}

export function maintenanceAuthority(){
  const receipt=JSON.parse(bound(records+'owner-1648-f-readback.json','94913d940773f687f1127f68edbc730d4cb6a06f6510198176e9beb84b41d4f8'))
  const scope=json(receipt.authority)
  assert.equal(scope.caseId,caseId)
  assert.equal(scope.task,'WORLD-BASELINE-001')
  assert.equal(scope.revision,receipt.revision)
  assert(scope.ownerAuthorized&&receipt.ownerAuthorized&&receipt.ledger.count===1)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    const entry=db.prepare('SELECT sha,payload_json FROM work_events WHERE rowid=? AND task_id=?').get(receipt.ledger.row,scope.task)
    assert.equal(entry.sha,receipt.ledger.sha)
    const event=JSON.parse(entry.payload_json)
    assert.equal(receipt.ledger.event,event.eventId)
    assert(event.evidenceReferences.some(x=>x.logicalPath===receipt.authority.path&&x.sha256===receipt.authority.sha256))
  }finally{db.close()}
  return {scope,receipt}
}

export function verifyProbeStage(source,reader,error){
  function ordered(text,values){
    let offset=-1
    for(const value of values){
      const i=text.indexOf(value)
      assert(i>offset,value)
      offset=i
    }
  }
  ordered(source,['job=CreateJobObject(IntPtr.Zero,null)','kill_on_close','Check(StartRestricted(executable,',
    'Check(AssignProcessToJobObject','Check(ResumeThread','if(job!=IntPtr.Zero)CloseHandle(job)'])
  ordered(reader,['if(logon==null)throw new InvalidOperationException("missing logon SID")','Check(CreateProcessAsUser('])
  assert(error.startsWith('System.InvalidOperationException: missing logon SID')&&error.includes('EndpointCpuOwnedJob.StartRestricted('))
  return {jobCreated:true,jobName:null,handleInherited:false,workerCreated:false,assigned:false,
    actualUpdateStarted:false,recordedChildren:[],jobMembersByConstruction:0,jobReopened:false,
    observation:'unnamed Job, no durable handle. Exception precedes suspended child creation and assignment.'}
}

function historical(scope){
  const original=json(scope.target),failure=json(scope.failure),initial=json(failure.terminal).ownedReceipt
  assert.equal(original.identity,caseId)
  assert.equal(original.runnerPid,23952)
  assert.equal(original.pairedReader,true)
  const bytes=new Map()
  for(const item of failure.sources){
    const raw=Buffer.from(item.data,'base64')
    assert.equal(digest(raw),item.source.sha256)
    bytes.set(item.source.path,raw)
  }
  for(const item of failure.inputs)assert.equal(digest(bytes.get(item.path)??bound(item.path,item.sha256)),item.sha256)
  const owner=initial.ownerIdentity
  assert.deepEqual(read(original.startedEvidence),{...original,ownerIdentity:owner})
  const end=read(base+'/'+caseId+'-terminal.json')
  assert.deepEqual(end.ownerIdentity,owner)
  assert.equal(owner.pid,14356)
  assert.equal(end.guard.identity,caseId)
  assert(end.ownerClosed&&!end.cleanupConfirmed&&!end.proof&&!end.guardReleaseConfirmed)
  assert.equal(digest(bytes.get('scripts/lib/ai-painter-owned-worker-v1.mjs')),original.helperSha256)
  const build=json(scope.build)
  assert.deepEqual(build,end.nativeBuild)
  assert.equal(owner.executable,build.binary)
  assert.equal(digest(fs.readFileSync(build.binary)),build.binarySha256)
  assert(!fs.lstatSync(end.observationPath,{throwIfNoEntry:false}))
  const stage=verifyProbeStage(bound(build.readerBuild.derived,build.readerBuild.ownerSha256).toString(),
    bound(build.readerBuild.extra,build.readerBuild.sha256).toString(),fs.readFileSync(end.observationPath+'.error','utf8'))
  const boot=json(scope.boot).host
  assert(Date.parse(boot.OsBootUtc)<Date.parse(original.recordedAtUtc)&&Date.parse(original.recordedAtUtc)<=Date.parse(owner.spawnedAtUtc))
  assert(Date.parse(owner.spawnedAtUtc)<Date.parse(boot.ObservedUtc))
  return {original,owner,stage,boot}
}

export function verifyStopped(host,observed,history){
  const {boot,owner,original}=history
  assert(host.ProcessQueryComplete&&host.Processes.length>0)
  assert.equal(host.MachineIdentitySha256,boot.MachineIdentitySha256)
  assert.equal(host.BootProvider,'Microsoft-Windows-Kernel-General')
  assert.equal(host.BootEventId,12)
  assert.equal(host.BootEventRecordId,boot.BootEventRecordId)
  assert.equal(host.OsBootUtc,boot.OsBootUtc)
  assert.equal(host.BootEventUtc,boot.BootEventUtc)
  assert.deepEqual(observed.processes.map(p=>p.pid),[owner.pid,original.runnerPid])
  for(const p of observed.processes){
    assert(p.status==='terminated'||(p.status==='no_process'&&p.win32===87),'process status unknown '+p.pid)
  }
  for(const p of host.Processes){
    const samePath=p.ExecutablePath?.toLowerCase()===owner.executable.toLowerCase()
    const sameCommand=p.CommandLine&&digest(p.CommandLine)===owner.commandSha256
    assert(!samePath&&!sameCommand&&p.Pid!==owner.pid&&p.Pid!==original.runnerPid,'candidate still present '+p.Pid)
    if(p.Name?.toLowerCase()==='owner.exe')assert(p.ExecutablePath&&p.CreationUtc,'unresolved owner process')
  }
  return true
}

export async function recoverPairedProbe(){
  assert.equal(fs.realpathSync(base),path.join(fs.realpathSync('.runtime'),'ai-painter','owned-worker-guards'))
  const {scope,receipt}=maintenanceAuthority()
  const record=dir+'/result.json',intent=dir+'/invalidated.json',exit=dir+'/exit.json'
  const lease=base+'/reboot-recovery.claim.json',writer=root+'/current-execution-registry/writer.claim.json'
  const claim={recoveryCaseId:caseId,operator:scope.operator,token:randomUUID(),processId:process.pid,claimedAtUtc:now()}
  const exe=json(scope.failure).inputs.find(x=>path.resolve(x.path)===path.resolve(scope.target.path))
  assert.equal(exe.sha256,scope.target.sha256)
  const helper='ml/ai-painter/scripts/paired_maintenance_164.py'
  const fixed=JSON.parse(bound(fs.existsSync(archive)?archive:guard,scope.target.sha256))
  const python=fixed.executable
  bound(python,fixed.executableSha256)
  const call=mode=>execFileSync(python,['-I','-B',path.resolve(helper),mode],{windowsHide:true,encoding:'utf8'})
  const identify=()=>{
    const observed=JSON.parse(call('observe'))
    assert.equal(observed.caller.user,scope.operator)
    assert(['S-1-16-8192','S-1-16-12288'].includes(observed.caller.integrity)&&!observed.caller.restricted.length)
    return observed
  }
  const authenticate=()=>{
    const x=JSON.parse(execFileSync(python,['-I','-B',path.resolve('ml/ai-painter/scripts/paired_output_164.py'),'identity'],{windowsHide:true,encoding:'utf8'}))
    assert.equal(x.user,scope.operator)
    assert(!x.restricted.length&&['S-1-16-8192','S-1-16-12288'].includes(x.integrity))
    return x
  }
  const caller=authenticate()
  if(fs.existsSync(record)){
    bound(archive,scope.target.sha256)
    const done=read(record)
    assert(done.caseId===caseId&&done.status==='archived_failed_initialization')
    return done
  }
  const release=file=>{
    assert.deepEqual(read(file),claim)
    fs.unlinkSync(file)
  }
  write(lease,claim)
  try{
    write(writer,claim)
    try{
      const hasArchive=fs.existsSync(archive)
      if(!hasArchive)bound(guard,scope.target.sha256)
      else bound(archive,scope.target.sha256)
      if(!fs.existsSync(dir))fs.mkdirSync(dir)
      assert(!fs.lstatSync(dir).isSymbolicLink()&&fs.realpathSync(dir)===path.join(fs.realpathSync(base),path.basename(dir)))
      const transaction={caseId,guardSha256:scope.target.sha256,authority:receipt.authority,failed:true,
        replay:false,renew:false,submit:false,charge:false,releaseNewOwner:false}
      if(!hasArchive){
        const history=historical(scope)
        const registry=await readCurrentExecutionRegistry(process.cwd())
        assert(registry.ok&&registry.registry.activeExecution===null&&registry.registrySha256===scope.registry.sha256)
        if(!fs.existsSync(intent))write(intent,transaction)
        assert.deepEqual(read(intent),transaction)
        const observed=identify(),{Processes,...host}=queryNativeHost()
        verifyStopped({...host,Processes},observed,history)
        const fact={...transaction,stage:history.stage,owner:history.owner,oldObservationMissing:true,
          historicalCleanupCertified:false,currentExecutionEnded:true,caller,host,processCount:Processes.length,observed,
          registry:scope.registry,previousCharge:scope.charge,recordedAtUtc:now()}
        if(!fs.existsSync(exit))write(exit,fact)
        const prior=read(exit)
        assert(prior.currentExecutionEnded&&prior.caseId===caseId&&prior.guardSha256===scope.target.sha256)
        assert.deepEqual(read(lease),claim)
        assert.deepEqual(read(writer),claim)
        bound(scope.registry.path,scope.registry.sha256)
        call('archive')
      }
      assert.deepEqual(read(intent),transaction)
      bound(archive,scope.target.sha256)
      const stopped=read(exit)
      assert(stopped.currentExecutionEnded&&stopped.caseId===caseId&&!stopped.historicalCleanupCertified)
      const done={...transaction,status:'archived_failed_initialization',at:now(),archive,
        exitSha256:digest(fs.readFileSync(exit)),historicalCleanupCertified:false,trainingQualificationGranted:false}
      write(record,done)
      return done
    }finally{release(writer)}
  }finally{release(lease)}
}
