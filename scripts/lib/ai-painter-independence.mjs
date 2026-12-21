// One fixed, independently budgeted continuation in the existing research controller.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {inflateSync} from 'node:zlib'
import {managedStudy,checkLineage} from './ai-painter-b09-native-fit.mjs'
import {confirmedResearchCleanup} from './ai-painter-hd-joint.mjs'
import {readResearchObservations,verifyResearchImage} from '../../src/server/ai-console/controlled-research.mjs'

const id='independence-164-v5',dir='.runtime/ai-painter/learning-capacity-experiments/'+id
const policy='data/ai-painter/system-governance/ai-painter-'+id+'.json'
const parent='02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c'
const taskId='WORLD-BASELINE-001',arms=['F','J'],points=[10,11,15,20,25,30],stages=['first','last']
const obs=dir+'/observation.json',worker='ml/ai-painter/scripts/painter_hd_joint_164.py'
const read=p=>JSON.parse(fs.readFileSync(p))
const sha=b=>createHash('sha256').update(b).digest('hex')
const ref=path=>({path,sha256:sha(fs.readFileSync(path))})
export function machineReference(path){
  const stat=fs.lstatSync(path)
  assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1)
  return {...ref(path),bytes:stat.size}
}
function checked(x){
  const s=fs.lstatSync(x.path)
  assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&ref(x.path).sha256===x.sha256,x.path)
  return x.path
}
const at=()=>new Date().toISOString(),file=(stage,k)=>dir+'/'+stage+'/'+k+'.json'
const group=(arm,k)=>dir+'/'+(k<=20?'first':'last')+'/'+arm+'/'
const member=(arm,k)=>group(arm,k)+'obs-'+k+'.json'
const mib=2**20
export function budgetGate(limits,audit,used,elapsed=0,second=false){
  const scoped=audit.runId===id
  const history=scoped?used.history:0
  if(scoped){
    assert.deepEqual(audit.storageContract,storage)
    assert.equal(limits.artifactMiB,128)
    assert(Number.isSafeInteger(history)&&history>=113203891)
    used=used.current
    assert(used>=storage.records)
  }
  assert(Number.isSafeInteger(used)&&used>=0&&Number.isFinite(elapsed)&&elapsed>=0)
  assert(audit.times.length===2&&audit.storage.length>=5)
  assert(audit.times.every(x=>Number.isFinite(x.total)&&x.total>0&&Number.isFinite(x.withMargin)))
  assert(audit.storage.every(x=>Number.isSafeInteger(x.nominal)&&x.nominal>=0&&Number.isSafeInteger(x.peak)&&x.peak>=x.nominal))
  const reserve=72*mib,ceiling=limits.artifactMiB*mib
  const projection=audit.storage.slice(0,5).map((x,i)=>{
    const initial=second?audit.storage[1].nominal:0
    const predicted=used+Math.ceil(1.10*Math.max(0,x.nominal-initial))
    const margin=[1,4].includes(i)?mib:reserve
    return {point:x.point,bytes:Math.max(x.peak,predicted+margin)}
  }).slice(second?2:0)
  const times=audit.times.slice(second?1:0)
  const gates={both:limits.jobs===2&&times.length===(second?1:2)&&projection.length===(second?3:5),
    failure:limits.failureMiB===64&&reserve>limits.failureMiB*mib,storage:projection.every(x=>x.bytes<=ceiling),
    jobs:times.every(x=>x.withMargin>=1.10*x.total-1e-6&&x.withMargin<=limits.jobSeconds),
    time:elapsed+times.length*(limits.jobSeconds+(audit.cpuAllocationMs?.review??0)/1000)<=limits.trainSeconds}
  if(scoped)gates.cumulative=projection.every(x=>researchRoom(x.bytes,history))
  if(audit.cpuAllocationMs){
    const {spent,production,review,closing}=audit.cpuAllocationMs
    gates.cpu=[spent,production,review,closing].every(n=>Number.isSafeInteger(n)&&n>0)&&
      spent+production+review*2+closing<=limits.cpuSeconds*1000&&production>=audit.cpuCalibration.preparation&&
      review>=audit.cpuCalibration.review
  }
  return {gates,projection,elapsed,used,...scoped?{history,shared:storage.shared,confirmation:storage.confirmation}:{},reserve,ceiling,eligible:Object.values(gates).every(Boolean)}
}
const revision='WORLD-BASELINE-001/M02/NATURAL-1466-R1'
const retained=['independence-164-v1','independence-164-v2','independence-164-v3','independence-164-v4']
const work='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/natural-20261220-191620'
const storage={revision,shared:364*mib,confirmation:128*mib,package:128*mib,
  history:36000332,priorRecords:35533827,records:16*mib}
export function directoryBytes(folder){
  try{return scanBytes(folder)}
  catch(error){
    // A worker can atomically rename a staged result between enumeration
    // and stat. Re-enumerate once to count its destination, never skip it.
    if(error.code!=='ENOENT'||!error.path?.endsWith('.pending'))throw error
    return scanBytes(folder)
  }
}
function scanBytes(folder){
  const root=fs.lstatSync(folder)
  assert(root.isDirectory()&&!root.isSymbolicLink(),folder)
  return fs.readdirSync(folder,{recursive:true,withFileTypes:true}).reduce((sum,x)=>{
    assert(!x.isSymbolicLink()&&(x.isDirectory()||x.isFile()),x.name)
    if(!x.isFile())return sum
    const s=fs.lstatSync(x.parentPath+'/'+x.name)
    assert(s.isFile()&&s.nlink===1)
    return sum+s.size
  },0)
}
export function researchRoom(current,history,extra=0,reserve=0){
  for(const n of [current,history,extra,reserve])assert(Number.isSafeInteger(n)&&n>=0)
  const peak=current+extra+reserve
  return peak<=storage.package&&peak+history+storage.confirmation<=storage.shared
}
function usage(){
  const current=(fs.existsSync(dir)?directoryBytes(dir):0)+storage.records
  // The old programme snapshot and isolated receipts already belong to the
  // original offset. Deduct their actual paths once, keep the unused reserve.
  const history=retained.reduce((n,k)=>n+directoryBytes(dir.replace(id,k)),storage.history)
  assert(history>=113203891,'missing research history')
  assert(directoryBytes(work)<=storage.priorRecords+storage.records,'work evidence allocation')
  return {current,history}
}
export function checkPreparationReceipt(x,phase){
  assert(['cpu','reload'].includes(phase)&&x.phase===phase&&x.arm===(phase==='cpu'?'F':'J'))
  assert(x.prepared===true&&x.checkedReload===true&&x.cuda===false&&Number.isSafeInteger(x.forwards)&&x.forwards>0)
  assert.equal(x.status,'research_inputs_verified')
  assert.equal(x.executionState,'completed','CPU terminal cannot be registered')
  assert.deepEqual(x.calls,expectedCalls(0))
  assert.equal(x.forwards,x.calls.G)
}
const controls=['remove002','move002','size002','remove036','remove038','renumber','type002']
export function expectedCalls(pairs,ordinary=0){
  const shared=2+3,local=7,extra=controls.length
  const G=shared+extra+1,native=local+extra+3
  if(!pairs)return {G:G+2,D:0,native:native+2} // partition and replay
  return {G:2*pairs+G+ordinary*(shared+3),D:3*pairs,native:3*pairs+native+ordinary*(local+3)}
}
function verifyArrays(hashes,expanded){
  const names=read(checked(read(policy).inputs.budgetAudit)).arrays
  const expected=names.filter(x=>expanded||!(/^(native_|ground_|ctl_|soil_)/.test(x))||x.includes('remove'))
  assert.deepEqual(Object.keys(hashes).sort(),expected.sort())
  for(const value of Object.values(hashes))assert(/^[a-f0-9]{64}$/.test(value))
}
function installation(){
  const b=read(policy)
  assert(b.runId===id&&b.taskId===taskId&&b.model==='spatial_joint_v1'&&b.budget===40&&b.seed===20260929&&
    b.formalTraining===false&&b.publish===false&&b.retries===0&&b.inputs.parentCheckpoint.sha256===parent)
  assert.deepEqual(b.arms,arms)
  assert.deepEqual(b.observations,points)
  const prior=read(checked(b.inputs.previousPolicy))
  assert.equal(b.inputs.previousPolicy.sha256,'311016dc70c6107ddd4ae8ba5c162c17f2e7e8490575df598e6784d03e43084e')
  for(const key of ['limits','optimizer','target','transfer','held','windows','fit','programBase','currentReaders','objective','variants']){
    assert.deepEqual(b[key],prior[key],key)
  }
  assert.deepEqual(b.orderPerArm,Array(20).fill(prior.target))
  assert.deepEqual(read(checked(b.inputs.parentResult)).checkpoint,b.inputs.parentCheckpoint)
  const audit=read(checked(b.inputs.budgetAudit))
  assert.equal(b.inputs.budgetAudit.sha256,'c2eca5300a4a0d9956cf76daa5e7d5e9dcc082081948db12adee6f9d228d305a')
  assert.deepEqual(audit.limits,b.limits)
  assert.deepEqual(b.storageContract,storage)
  assert.equal(b.factor,'typed-ac-rms-v1')
  assert.equal(b.revision,revision)
  assert.equal(b.inputs.revision.sha256,'b32a7c28a0fcae31c30af3e71885e967288cbda31bdbb6764ed2d2037709bbf7')
  assert.equal(b.inputs.revision.path,work+'/NATURAL-1466-R1.json')
  const adoption=read(checked(b.inputs.revision))
  assert.equal(adoption.revision,revision)
  assert.equal(adoption.sha256,ref(work+'/mandate1466.md').sha256)
  assert.deepEqual(adoption.budget,audit.charge)
  const measured=usage()
  assert(researchRoom(measured.current,measured.history))
  assert(audit.runId===id&&audit.taskId===taskId&&budgetGate(b.limits,audit,{...measured,current:storage.records}).eligible)
  assert.deepEqual(b.criteria,audit.criteria)
  assert.deepEqual(b.trainable,audit.trainable)
  assert.equal(b.inputs.precedingPolicy.sha256,'8cd9ad21fef1768220a943099bafd53430033948ff00fbba5392ecb096a34ea1')
  assert.equal(b.inputs.precedingTerminal.sha256,'4dda2c65d904966ae48d200fea11d81ecf8d36334dcf7ac706894e5bce651ad2')
  const prev=read(checked(b.inputs.precedingPolicy)),done=read(checked(b.inputs.precedingTerminal))
  assert(prev.runId===retained[3]&&done.runId===prev.runId&&done.executionState==='completed')
  assert(done.record.metrics.D===40&&done.record.metrics.G===40&&!done.trainingGranted)
  for(const k of stages){
    const base=dir.replace(id,prev.runId)+'/'+k
    assert.equal(dispatchState(base),'dispatched')
    for(const arm of arms)checked(read(base+'/'+arm+'/arm.json').checkpoint)
    assert(read(base+'/sealed.json').owned.cleanup)
  }
  assert.deepEqual(b.retained,retained)
  assert.equal(b.remainingCpuMs,audit.cpuAllocationMs.production)
  assert.equal(b.reviewMs,audit.cpuAllocationMs.review)
  assert.equal(b.workerAffinity,20)
  assert.equal(b.isolatedBytes,audit.researchOffset)
  const used=audit.charge.spent
  assert(used.packages===2&&used.gpuJobs===3&&used.D===40&&used.G===40&&used.cpuMs+600000<=1200000&&used.gpuSeconds+3600<=7200)
  assert.equal(b.pairsPerArm,20)
  assert.equal(b.stage2.authorizationCeiling,40)
  assert.deepEqual(b.calls.arrays,audit.arrays)
  assert.deepEqual(b.inputs.ownerSource,machineReference('scripts/windows/ai-painter-owned-worker-owner.cs'))
  assert.equal(b.predecessorRegistry,'f0f3d93fb9b87d5e8468533fa210c65d9cec08f7177a7eb883332570e2cd9ebc')
  assert.equal(audit.cpuAllocationMs.spent+2*b.reviewMs+b.remainingCpuMs+audit.cpuAllocationMs.closing,300000)
  assert(audit.cpuAllocationMs.closing>0)
  for(const [i,m] of audit.measurements.entries())assert.equal(b.inputs['validation'+i].sha256,m.sha256)
  assert.equal(b.inputs.consumedPolicy.sha256,'5ec3d96039ef645751a05402f804d7dfb4e7d14e62e2ed4808294060432d7080')
  assert.equal(b.inputs.consumedTerminal.sha256,'cac00065bb88784ad6fdb97ba93debfa8e30b870eef16f4efcb7d2e1f824a990')
  const old=read(checked(b.inputs.consumedPolicy)),stop=read(checked(b.inputs.consumedTerminal))
  assert(old.runId===b.retained[1]&&stop.runId===old.runId&&stop.executionState==='failed_closed')
  assert(stop.record.metrics.G===0&&stop.record.metrics.D===0)
  assert.equal(b.inputs.failedPolicy.sha256,'67631161300e6135ecbb106cae42ba3af5188c7a1197306922bd6df4bdce6229')
  assert.equal(b.inputs.failedTerminal.sha256,'9c1f1b608f7932a5821a7e1c82a90033fc055ad307aaa1f39212887dae6da2ba')
  const priorVersion=read(checked(b.inputs.failedPolicy)),failed=read(checked(b.inputs.failedTerminal))
  const priorDir=dir.replace(id,b.retained[2])
  assert.equal(priorVersion.runId,b.retained[2])
  assert.equal(b.inputs.failedTerminal.path,priorDir+'/terminal.json')
  assert(failed.runId===priorVersion.runId&&failed.executionState==='failed_closed'&&failed.dispatch.first==='dispatched'&&
    failed.record.metrics.G===0&&failed.record.metrics.D===0&&!failed.trainingGranted)
  const error=read(checked(b.inputs.failureTrace))
  assert.equal(error.message,'recomputed strict complete CPU state required')
  assert.deepEqual(error.calls,{D:0,G:0})
  assert.deepEqual(error.counts,{D:10,G:10})
  assert(confirmedResearchCleanup(read(checked(b.inputs.failedOwner)).receipt))
  assert.equal(dispatchState(priorDir+'/first'),'dispatched')
  assert(!fs.readdirSync(priorDir,{recursive:true}).some(f=>/-(D|G)-(intent|confirmed)\.json$/.test(f)))
  assert.deepEqual(b.programs.map(p=>p.path),priorVersion.programs.map(p=>p.path))
  assert.deepEqual(b.programs.map(p=>p.path),old.programs.map(p=>p.path))
  assert.deepEqual(b.predecessors,Object.fromEntries(prev.programs.map(x=>[x.path,x.sha256])))
  for(const [k,v] of Object.entries(old.inputs))if(k!=='budgetAudit')assert.deepEqual(b.inputs[k],v)
  for(const prev of b.retained.slice(0,2))assert(!fs.existsSync(dir.replace(id,prev)+'/first/ticket.json'))
  assert(!fs.existsSync(dir.replace(id,b.retained[0])+'/controller-started.json'))
  assert.equal(checked(b.inputs.consumedTerminal),dir.replace(id,old.runId)+'/terminal.json')
  assert.equal(checked(b.inputs.consumedClaim),dir.replace(id,old.runId)+'/controller-started.json')
  return checkLineage(b,b.currentReaders)
}
function boundVariants(){
  const pkg=read(checked(read(policy).inputs.parentPackage))
  assert.equal(pkg.policy.sha256,read(policy).inputs.previousPolicy.sha256)
  assert.equal(pkg.variants.length,8)
  for(const t of pkg.variants)checked(t.file)
  return pkg.variants
}
function readback(){
  const data=readResearchObservations(process.cwd())
  assert(data?.available,data?.reasonCode??'missing research observations')
  const ids=new Set(['','-f','-j','-offline','-eval'].map(s=>id+s))
  const rows=data.records.filter(x=>ids.has(x.runId))
  assert.equal(rows.length,read(obs).records.length)
  for(const x of rows)for(const image of x.images)verifyResearchImage(process.cwd(),image)
  return rows
}
export function confirmedCounts(arm){
  const counts={G:0,D:0}
  for(let k=11;k<=30;k++)for(const key of ['D','G']){
    const prefix=group(arm,k)+k+'-'+key
    if(fs.existsSync(prefix+'-confirmed.json')){
      const x=read(prefix+'-confirmed.json')
      assert(x.runId===id&&x.step===k&&x.key===key&&counts[key]===k-11)
      assert.equal(checked(x.intent),prefix+'-intent.json')
      const intent=read(x.intent.path)
      assert(intent.runId===id&&intent.key===key&&intent.step===k&&intent.pid===x.pid)
      const stage=k<=20?'first':'last'
      assert.equal(x.pid,read(file(stage,'accepted')).pid)
      assert.deepEqual(x.completed,{D:k,G:key==='D'?k-1:k})
      assert.equal(dispatchState(dir+'/'+stage),'dispatched')
      assert.equal(checked(intent.ticket),file(k<=20?'first':'last','ticket'))
      counts[key]++
    }else if(fs.existsSync(prefix+'-intent.json'))counts[key]=null
  }
  return counts
}
function terminalCounts(k,failed){
  try{return confirmedCounts(k)}
  catch(error){
    if(!failed)throw error
    return {G:null,D:null,计数状态:'无法验证确认收据'}
  }
}
function verify(phase,row){
  const first=phase==='first',end=first?20:30
  for(const arm of arms){
    const x=row.arms[arm]
    assert(x.checkedReload&&x.end===end&&x.arm===arm&&x.inherited===parent&&
      x.armPin===sha(ref(policy).sha256+arm))
    if(first)assert(x.probe.passed&&x.probe.optimizerUpdates===0)
    assert.deepEqual(x.calls,expectedCalls(end-x.start,first?2:1))
    assert.equal(x.start,end-10)
    const prep=expectedCalls(0)
    assert.deepEqual(x.entranceCalls,first?{G:prep.G-1,D:3,native:prep.native-2}:{G:1,D:0,native:1})
    assert.deepEqual(x.reloadCalls,{G:1,D:0,native:1})
    assert.deepEqual(read(group(arm,end)+'arm.json'),x)
    assert.equal(checked(x.checkpoint),group(arm,end)+'research.pt.z')
    const ticket=read(file(phase,'ticket'))
    assert.deepEqual(ticket.policy,machineReference(policy))
    assert.equal(ticket.runId,id)
    assert.equal(ticket.phase,phase)
    assert.deepEqual(read(group(arm,end)+'started.json').ticket,machineReference(file(phase,'ticket')))
    assert.deepEqual(x.counts,{generator:end,discriminator:end})
    assert.deepEqual(confirmedCounts(arm),{D:end-10,G:end-10})
    const prefix=group(arm,end)
    assert.deepEqual(read(prefix+'heartbeat.json').completedInMemory,{D:end,G:end})
    for(let k=end-9;k<=end;k++){
      const step=JSON.parse(inflateSync(fs.readFileSync(prefix+'step-'+k+'.json.z')))
      assert(step.step===k&&step.arm===arm&&step.G.delta.norm>0&&step.D.delta.norm>0&&step.intervention.applied===1)
      assert.deepEqual(step.G.gradient,step.local.projected)
      assert(step.intervention.objectGradientNormSum>0&&step.local.roles.all.effective.norm>0)
      assert(step.intervention.detail===(arm==='J'))
      assert(step.roles.shared.actual.norm===0&&step.roles.terrain.actual.norm===0)
    }
    for(const k of points.filter(n=>n<=end)){
      const frame=read(member(arm,k))
      assert(frame.step===k&&frame.arm===arm)
      verifyArrays(frame.hashes,k%10===0)
      checked(frame.arrays)
      frame.images.forEach(checked)
    }
  }
  assert.deepEqual(row.arms.F.parent,row.arms.J.parent)
}


// Absence of a receipt after a durable dispatch intent is ambiguous. Never resume it.
export function dispatchState(location){
  const intent=location+'/dispatch-intent.json',accepted=location+'/accepted.json'
  if(!fs.existsSync(intent))return fs.existsSync(accepted)?'unknown':'not_dispatched'
  if(!fs.existsSync(accepted))return 'unknown'
  try{
    const proof=read(intent),ack=read(accepted)
    assert.deepEqual(ack.ticket,machineReference(location+'/ticket.json'))
    assert.deepEqual(proof.ticket,ack.ticket)
    assert.deepEqual(ack.dispatch,machineReference(intent))
    assert(Number.isSafeInteger(ack.pid)&&ack.pid>0)
    return 'dispatched'
  }catch{return 'unknown'}
}
export function outcome(depth,status,phase,reason){
  const success=status==='completed',pending=status==='running'
  const last=phase==='last',blocked=status==='blocked'
  if(success)assert.equal(depth,last?30:20)
  if(!pending&&!(success&&last))assert(reason)
  const stage=blocked?'未执行':pending?(last?'执行中':'待判定'):!last?'未执行':
    success?'已完成':depth===null?'未知':'中止'
  return {计划深度:30,已达深度:depth,续段:stage,停止原因:reason,
    结论:pending?'受管对照进行中':blocked?'该臂未开始':success?
      (last?'完成两段对照，尚待能力验收':'仅完成首段，续段未执行'):
      depth===null?'对照停止，深度未确认':'对照停止，仅记录确认进度'}
}
export function gateReason(gates){
  const stopped=Object.keys(gates).filter(k=>gates[k]!==true)
  if(!stopped.length)return null
  if(stopped.includes('active'))return '已取消'
  if(stopped.some(k=>['finite','state','cleanup','unconsumed'].includes(k)))return '状态或安全门未过 '+stopped.join('、')
  if(stopped.some(k=>['signal','stable'].includes(k)))return '学习信号或退化门未过 '+stopped.join('、')
  return '续段资源门未过 '+stopped.join('、')
}

export async function independenceStudy(mode,api){
  if(mode==='hd-read'){console.log(JSON.stringify({records:fs.existsSync(obs)?readback():[],consumed:fs.existsSync(dir+'/controller-started.json'),dispatch:stages.map(k=>dispatchState(dir+'/'+k))}));return}
  const b=read(policy),audit=read(checked(b.inputs.budgetAudit))
  function write(key,value,mutable=false){
    assert(key.startsWith(dir+'/')&&!key.includes('..'))
    const {current,history}=usage()
    const bytes=Buffer.byteLength(JSON.stringify(value,null,2)+'\n')
    assert(researchRoom(current,history,bytes),'research write limit')
    const disk=fs.statfsSync(dir)
    assert(disk.bavail*disk.bsize>=2**31+bytes,'insufficient research disk')
    api.write(key,value,mutable)
  }
  const project=(record,paths)=>{
    const doc=fs.existsSync(obs)?read(obs):{schema:'ai-painter-research-observation-v1',taskId,records:[]}
    const old=doc.records.find(x=>x.runId===record.runId)
    assert(!old?.terminal,'immutable terminal')
    let terminal=null
    if(paths){
      const path=dir+'/'+record.runId+'.json'
      write(path,{schema:'ai-painter-research-record-v1',taskId,record,evidence:paths.filter(fs.existsSync).map(ref)})
      terminal=ref(path)
    }
    write(obs,{...doc,records:[...doc.records.filter(x=>x.runId!==record.runId),{...record,terminal}]},true)
    return record
  }
  function row(kind,suffix,start,phase,status,group='J+F'){
    const per=kind==='research_arm'
    return {kind,runId:id+suffix,modelVersion:b.model,dataIdentity:b.target,phase,status,startedAtUtc:start,
      updatedAtUtc:at(),elapsedSeconds:start?(Date.now()-Date.parse(start))/1000:null,
      errorCode:['running','completed'].includes(status)?null:'INDEPENDENCE_'+status.toUpperCase(),
      updates:0,budget:per?20:kind==='research'?40:0,
      metrics:{实验包:id,实验组:group,父断点:parent,D:0,G:0,整图目标:'256×192',整图预测:'256×192',局部来源:'1024×768',
        局部目标:'128×128',局部预测:'128×128',局部窗口:'128×128',训练对象:'164/002、036、038',保持地图:'157、166、177'},
      images:[],resources:{},loss:{}}
  }
  const tracked=stages.flatMap(k=>[k,'review-'+k])
  const links=k=>['charge','result','ownership','ticket','failure','error','sealed','dispatch-intent','accepted','elapsed'].map(n=>file(k,n))
  function prepared(start){
    const x=row('offline_diagnostic','-offline',start.utc,'父断点与隔离复核','completed')
    const cpu=read(file('cpu','result')),reload=read(file('reload','result'))
    checkPreparationReceipt(cpu,'cpu')
    checkPreparationReceipt(reload,'reload')
    assert(cpu.pid!==reload.pid&&reload.checkedReload)
    assert.deepEqual(cpu.parent,reload.parent)
    assert.deepEqual(cpu.arrays,reload.arrays)
    for(const key of ['fit','native'])assert.notEqual(cpu.spatialFingerprint[key],reload.spatialFingerprint[key])
    verifyArrays(cpu.arrays,true)
    assert.equal(cpu.graph.objects.length,26)
    x.images=cpu.images
    Object.assign(x.metrics,cpu.metrics,{恢复:'F、J 两进程分别核验 B10',冻结参数组:83,对象参数组:26})
    x.resources={清场:'两个受管 CPU 作业已释放'}
    project(x,[...links('cpu'),...links('reload'),cpu.masks.path])
    assert.equal(readback().length,1)
  }
  function preparationFailed(start){
    if(!fs.existsSync(obs))project(row('offline_diagnostic','-offline',start.utc,'准备失败','failed_closed'),
      [dir+'/package.json',...links('cpu'),...links('reload')])
  }
  function admit(){
    const clock=read(dir+'/preparation-time.json')
    assert(clock.allowance===b.remainingCpuMs&&Number.isSafeInteger(clock.elapsedMs)&&clock.elapsedMs>0&&
      Math.max(clock.elapsedMs,Date.parse(clock.end)-Date.parse(clock.start))<=clock.allowance)
    for(const name of ['cpu','reload']){
      assert.equal(dispatchState(dir+'/'+name),'dispatched')
      const seal=read(file(name,'sealed'))
      assert(seal.owned.cleanup&&checked(seal.result)===file(name,'result'))
      checked(seal.receipt)
      const x=read(seal.result.path)
      checkPreparationReceipt(x,name)
      verifyArrays(x.arrays,true)
      assert.equal(read(file(name,'accepted')).pid,x.pid)
      assert.equal(x.pid,seal.owned.workerPid)
      assert.equal(read(file(name,'ticket')).authorization,b.predecessorRegistry)
      assert.equal(read(file(name,'dispatch-intent')).owner,read(file(name,'ticket')).ownerRunnerPid)
      assert.equal(checked(x.ticket),file(name,'ticket'))
      assert.equal(checked(read(x.ticket.path).package),dir+'/package.json')
    }
    const offline=readback()
    assert(offline.length===1&&offline[0].status==='completed'&&offline[0].terminal)
    const estimate=budgetGate(b.limits,audit,usage())
    assert(estimate.eligible,'insufficient envelope for both arms')
    for(const stage of tracked){
      for(const key of ['ticket','accepted','dispatch-intent','result','sealed']){
        assert(!fs.existsSync(file(stage,key)),'existing stage evidence')
      }
    }
    return estimate
  }
  function recheck(phase,elapsed){
    const {current,history}=usage()
    assert(researchRoom(current,history,0,mib),'research stage storage')
    if(phase.startsWith('review-')){
      assert(!fs.existsSync(file(phase,'ticket')))
      const stage=phase.slice(7)
      assert.equal(dispatchState(dir+'/'+stage),'dispatched')
      const seal=read(file(stage,'sealed'))
      assert.equal(seal.owned.cleanup,true)
      assert.equal(checked(seal.result),file(stage,'result'))
      checked(seal.receipt)
      return
    }
    const second=phase==='last'
    assert.equal(dispatchState(dir+'/'+phase),'not_dispatched')
    assert(!fs.existsSync(file(phase,'ticket')))
    assert(budgetGate(b.limits,audit,usage(),elapsed,second).eligible,'insufficient remaining budget')
    for(const name of ['cpu','reload']){
      const seal=read(file(name,'sealed')),x=read(checked(seal.result))
      checkPreparationReceipt(x,name)
      checked(seal.receipt)
      assert.equal(checked(read(checked(x.ticket)).package),dir+'/package.json')
    }
    if(second){
      const gate=read(dir+'/continuation.json')
      assert(gate.eligible&&Object.values(gate.gates).every(Boolean))
      assert.equal(checked(gate.first),file('first','sealed'))
      assert.equal(dispatchState(dir+'/first'),'dispatched')
      verify('first',read(checked(read(gate.first.path).result)))
      validateReview('first')
    }
  }
  function review(phase,x){
    const stage=phase.slice(7),first=stage==='first'
    const seal=read(file(stage,'sealed')),prior=read(checked(seal.result))
    assert(x.pid!==prior.pid&&x.checkedReload&&x.optimizerUpdates===0&&x.cuda===false&&
      x.status==='research_endpoint_verified'&&x.executionState==='completed')
    assert.equal(checked(x.source),file(stage,'sealed'))
    for(const k of arms){
      const a=x.arms[k],source=prior.arms[k]
      assert.equal(a.end,first?20:30)
      assert.deepEqual(a.checkpoint,source.checkpoint)
      checked(a.checkpoint)
      assert.deepEqual(a.frame,read(member(k,a.end)).arrays)
      checked(a.frame)
      assert.deepEqual(a.state,source.endStates)
      assert.deepEqual(a.calls,{G:1,D:0,native:1})
      for(const key of ['fit','002']){
        assert(Number.isFinite(a.errors[key])&&a.errors[key]>=0&&a.errors[key]<1e-5)
        assert(/^[a-f0-9]{64}$/.test(a.outputs[key]))
      }
    }
  }
  function validateReview(stage){
    const phase='review-'+stage,seal=read(file(phase,'sealed'))
    assert(seal.owned.cleanup&&read(file(phase,'charge')).chargedMs<=b.reviewMs)
    checked(seal.receipt)
    review(phase,read(checked(seal.result)))
  }
  let reason=null
  function arm(k,phase,failure,terminal){
    const begin=group(k,10)+'started.json',started=fs.existsSync(begin)
    const sealed=fs.existsSync(file(phase,'sealed')),stage=dir+'/'+phase+'/'+k+'/'
    const done=!failure&&sealed&&fs.existsSync(stage+'arm.json')
    const status=!terminal?'running':done?'completed':!started?'blocked':'failed_closed'
    const current=fs.existsSync(stage+'arm.json')?'重载已核 · 等待统一清场':
      fs.existsSync(stage+'started.json')?'已进入本组':'等待前组'
    const x=row('research_arm','-'+k.toLowerCase(),started?read(begin).at:null,
      (k==='F'?'原类别头对照 · 冻结地形及共享状态':'空间传递候选 · 冻结地形及共享状态')+' · '+(phase==='first'?'首段':'续段'),status,k)
    if(!terminal)x.phase+=' · '+current
    const p=[stage+'progress.json',group(k,10)+'progress.json'].find(fs.existsSync)
    const progress=p?read(p):{}
    const f=terminalCounts(k,failure)
    x.updates=f.G
    Object.assign(x.metrics,progress.metrics,f,{累计对数:!started||f.G===null?null:10+f.G,指标步:progress.observed??null,
      恢复:done?'断点已重载并核对整图与原生局部':started?'父状态核验与研究执行':'未执行'})
    x.loss=progress.loss??{}
    Object.assign(x.metrics,outcome(x.metrics.累计对数,status,phase,reason))
    const error=file(phase,'error')
    const reviewName='review-'+phase,reviewError=file(reviewName,'error')
    const cleaned=(sealed||fs.existsSync(error)&&confirmedResearchCleanup(read(error).receipt))&&
      (!fs.existsSync(file(reviewName,'dispatch-intent'))||fs.existsSync(file(reviewName,'sealed'))||
        fs.existsSync(reviewError)&&confirmedResearchCleanup(read(reviewError).receipt))
    x.resources={...progress.resources,清场:cleaned?'已核受管清场':terminal?'未确认':'运行快照'}
    const frames=points.map(i=>member(k,i)).filter(fs.existsSync)
    x.images=frames.flatMap(path=>read(path).images)
    return project(x,terminal?[...tracked.flatMap(links),...frames,...stages.flatMap(n=>[dir+'/'+n+'/'+k+'/arm.json']),
      dir+'/controller-started.json']:null)
  }
  function main(start,phase,status){
    const x=row('research','',start.utc,'类别头空间传递对照 · '+(phase==='first'?'首段':'续段'),status)
    const a=arms.map(k=>terminalCounts(k,status==='failed_closed'))
    for(const key of ['D','G'])x.metrics[key]=a.some(r=>r[key]===null)?null:a[0][key]+a[1][key]
    x.updates=x.metrics.G
    const depth=a.some((r,i)=>r.G===null||!fs.existsSync(group(arms[i],10)+'started.json'))?null:10+Math.min(...a.map(r=>r.G))
    Object.assign(x.metrics,outcome(depth,status,phase,reason))
    return x
  }
  function live(start,phase){
    for(const k of arms)if(fs.existsSync(group(k,10)+'started.json'))arm(k,phase,null,false)
    project(main(start,phase,'running'))
  }
  function continueStudy(start){
    const seal=machineReference(file('first','sealed')),row=read(checked(read(seal.path).result))
    verify('first',row)
    validateReview('first')
    const estimate=budgetGate(b.limits,audit,usage(),(performance.now()-start.ms)/1000,true)
    const changes=arms.map(k=>{
      const first=read(member(k,10)),last=read(member(k,20))
      return ['body002','body036','body038','mapMAE','held157','held166','held177'].map(t=>last.metrics[t]-first.metrics[t])
    })
    const gates={...estimate.gates,finite:changes.flat().every(Number.isFinite),
      stable:changes.every(x=>x.slice(0,3).filter(y=>y>0.02).length<2&&x.slice(0,3).every(y=>y<=8/255)&&x.slice(3).every(y=>y<=4/255)),
      state:arms.every(k=>row.arms[k].checkedReload&&row.arms[k].probe.passed),
      signal:arms.every(k=>row.arms[k].after.G.some((x,i)=>x.weight!==row.arms[k].before.G[i].weight)),
      cleanup:read(seal.path).owned.cleanup===true,unconsumed:!fs.existsSync(file('last','ticket')),
      active:!fs.existsSync(dir+'/cancel')}
    const eligible=Object.values(gates).every(Boolean)
    reason=gateReason(gates)
    write(dir+'/continuation.json',{...estimate,gates,eligible,first:seal,changes,reason})
    if(!gates.active||!gates.finite||!gates.state||!gates.cleanup||!gates.unconsumed)throw new Error(reason)
    return eligible
  }
  async function close(start,phase,failure,commit){
    const dispatch=Object.fromEntries(tracked.map(k=>[k,dispatchState(dir+'/'+k)]))
    if(failure){
      const review='review-'+phase
      const which=fs.existsSync(file(review,'ticket'))?review:phase
      const error=file(which,'failure'),detail=fs.existsSync(error)?read(error).message:failure.message
      const category=fs.existsSync(dir+'/cancel')?'已取消':which===review?'独立重载失败':dispatch[phase]==='not_dispatched'?'派发前关闭':
        dispatch[phase]==='unknown'?'派发状态未知':/nonfinite|gradient|numerical|probe/i.test(detail)?'数值门拒绝':'受管执行失败'
      reason=(category+' '+detail).replace(/[<>\\\x00-\x1f]/g,' ').slice(0,115)
    }
    const rows=arms.map(k=>arm(k,phase,failure,true))
    const status=failure?'failed_closed':'completed'
    const evaluation=row('research_evaluation','-eval',start.utc,'原生与整图同位置 · 观察结果',failure?'blocked':'completed')
    for(const r of rows){
      for(const k of ['body002','body036','body038','mapMAE','held157','held166','held177']){
        if(Number.isFinite(r.metrics[k]))evaluation.metrics[r.metrics.实验组+'_'+k]=r.metrics[k]
      }
      evaluation.images.push(...r.images.slice(-4))
    }
    project(evaluation,rows.map(x=>dir+'/'+x.runId+'.json'))
    const record=main(start,phase,status),terminal=dir+'/terminal.json'
    const evidence=read(obs).records.filter(x=>x.runId!==id).map(x=>x.terminal)
    assert(evidence.length===4&&evidence.every(x=>x&&checked(x)))
    write(terminal,{runId:id,status,executionState:status,record,package:ref(dir+'/package.json'),
      error:failure?.message??null,trainingGranted:false,evidence,dispatch,reason,
      elapsedMs:Math.ceil(performance.now()-start.ms),stages:tracked.flatMap(links).filter(fs.existsSync).map(ref)})
    if(commit)await commit(null,terminal,!failure)
    project(record,[terminal,dir+'/package.json',file('cpu','result'),dir+'/budget.json',dir+'/continuation.json'])
    assert.equal(readback().length,5)
    console.log(JSON.stringify(record))
    if(failure)throw failure
  }
  return managedStudy(mode,{...api,write},{id,dir,policy,worker,installation,hd:{spatial:true,independent:true,
    boundVariants,checkPreparationReceipt,dispatchState,recheck,prepared,preparationFailed,admit,verify,review,seal:validateReview,continueStudy,live,close}})
}

