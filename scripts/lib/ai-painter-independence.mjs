// One fixed, independently budgeted continuation in the existing research controller.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {inflateSync} from 'node:zlib'
import {managedStudy,checkLineage} from './ai-painter-b09-native-fit.mjs'
import {confirmedResearchCleanup} from './ai-painter-hd-joint.mjs'
import {readResearchObservations,verifyResearchImage} from '../../src/server/ai-console/controlled-research.mjs'

const id='independence-164-v2',dir='.runtime/ai-painter/learning-capacity-experiments/'+id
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
    time:elapsed+times.length*limits.jobSeconds<=limits.trainSeconds}
  return {gates,projection,elapsed,used,reserve,ceiling,eligible:Object.values(gates).every(Boolean)}
}
function usage(){
  return [dir,dir.replace(id,'independence-164-v1')].reduce((n,folder)=>n+fs.readdirSync(folder,{recursive:true,withFileTypes:true}).reduce((sum,x)=>{
    assert(!x.isSymbolicLink())
    return sum+(x.isFile()?fs.statSync(x.parentPath+'/'+x.name).size:0)
  },0),0)
}
export function checkPreparationReceipt(x,phase){
  assert(['cpu','reload'].includes(phase)&&x.phase===phase&&x.arm===(phase==='cpu'?'F':'J'))
  assert(x.prepared===true&&x.checkedReload===true&&x.cuda===false&&x.forwards===15)
  assert.equal(x.status,'research_inputs_verified')
  assert.equal(x.executionState,'completed','CPU terminal cannot be registered')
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
  assert.equal(b.inputs.budgetAudit.sha256,'a55bd39cc9bc0c65ec4c95466cf2a551332b15ea0b8ed07a817e667c4ac914a6')
  assert.deepEqual(audit.limits,b.limits)
  assert(audit.runId===b.preparationOnly&&audit.taskId===taskId&&budgetGate(b.limits,audit,0).eligible)
  const priorCpu=read(checked(b.inputs.priorCpu))
  assert(priorCpu.exit===0&&b.remainingCpuMs===300000-(Date.parse(priorCpu.end)-Date.parse(priorCpu.start)))
  assert.equal(b.preparationOnly,'independence-164-v1')
  assert(!fs.existsSync(dir.replace(id,b.preparationOnly)+'/controller-started.json'))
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
    assert.deepEqual(x.calls,{G:first?49:41,D:30})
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
      if(arm==='F')assert(step.roles.shared.actual.norm===0&&step.roles.terrain.actual.norm===0)
    }
    for(const k of points.filter(n=>n<=end)){
      const frame=read(member(arm,k))
      assert(frame.step===k&&frame.arm===arm&&Object.keys(frame.hashes).length>=25)
      checked(frame.arrays)
      frame.images.forEach(checked)
    }
  }
  assert.deepEqual(row.arms.F.parent,row.arms.J.parent)
}


export async function independenceStudy(mode,api){
  if(mode==='hd-read'){console.log(JSON.stringify(readback()));return}
  const b=read(policy),audit=read(checked(b.inputs.budgetAudit)),{write}=api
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
  const links=k=>['result','ownership','ticket','failure','error','sealed'].map(n=>file(k,n))
  function prepared(start){
    const x=row('offline_diagnostic','-offline',start.utc,'父断点与隔离复核','completed')
    const cpu=read(file('cpu','result')),reload=read(file('reload','result'))
    checkPreparationReceipt(cpu,'cpu')
    checkPreparationReceipt(reload,'reload')
    assert(cpu.pid!==reload.pid&&reload.checkedReload)
    assert.deepEqual(cpu.parent,reload.parent)
    assert.deepEqual(cpu.arrays,reload.arrays)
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
    for(const name of ['cpu','reload']){
      const seal=read(file(name,'sealed'))
      assert(seal.owned.cleanup&&checked(seal.result)===file(name,'result'))
      checked(seal.receipt)
      const x=read(seal.result.path)
      checkPreparationReceipt(x,name)
      assert.equal(checked(x.ticket),file(name,'ticket'))
      assert.equal(checked(read(x.ticket.path).package),dir+'/package.json')
    }
    const offline=readback()
    assert(offline.length===1&&offline[0].status==='completed'&&offline[0].terminal)
    const estimate=budgetGate(b.limits,audit,usage())
    assert(estimate.eligible,'insufficient envelope for both arms')
    write(dir+'/budget.json',estimate)
  }
  function arm(k,phase,failure,terminal){
    const begin=group(k,10)+'started.json',started=fs.existsSync(begin)
    const sealed=fs.existsSync(file(phase,'sealed')),stage=dir+'/'+phase+'/'+k+'/'
    const done=sealed&&fs.existsSync(stage+'arm.json')
    const status=!terminal?'running':done?'completed':!started?'blocked':'failed_closed'
    const current=fs.existsSync(stage+'arm.json')?'重载已核 · 等待统一清场':
      fs.existsSync(stage+'started.json')?'已进入本组':'等待前组'
    const x=row('research_arm','-'+k.toLowerCase(),started?read(begin).at:null,
      (k==='F'?'冻结地形及共享状态':'联合更新')+' · '+(phase==='first'?'首段':'续段'),status,k)
    if(!terminal)x.phase+=' · '+current
    const p=[stage+'progress.json',group(k,10)+'progress.json'].find(fs.existsSync)
    const progress=p?read(p):{}
    const f=terminalCounts(k,failure)
    x.updates=f.G
    Object.assign(x.metrics,progress.metrics,f,{累计对数:!started||f.G===null?null:10+f.G,指标步:progress.observed??null,
      恢复:done?'断点已重载并核对整图与原生局部':started?'父状态核验与研究执行':'未执行'})
    x.loss=progress.loss??{}
    if(terminal&&failure)x.metrics.结论=started?'研究停止，按确认收据计数':'未派发'
    const error=file(phase,'error')
    const cleaned=sealed||fs.existsSync(error)&&confirmedResearchCleanup(read(error).receipt)
    x.resources={...progress.resources,清场:cleaned?'已核受管清场':terminal?'未确认':'运行快照'}
    const frames=points.map(i=>member(k,i)).filter(fs.existsSync)
    x.images=frames.flatMap(path=>read(path).images)
    return project(x,terminal?[...stages.flatMap(links),...frames,...stages.flatMap(n=>[dir+'/'+n+'/'+k+'/arm.json']),
      dir+'/controller-started.json']:null)
  }
  function main(start,phase,status){
    const x=row('research','',start.utc,'地形冻结对照 · '+(phase==='first'?'首段':'续段'),status)
    const a=arms.map(k=>terminalCounts(k,status==='failed_closed'))
    for(const key of ['D','G'])x.metrics[key]=a.some(r=>r[key]===null)?null:a[0][key]+a[1][key]
    x.updates=x.metrics.G
    x.metrics.结论=status==='running'?'实验进行中':status==='completed'?'完成受控对照，未授予正式训练资格':'停止并保留已确认更新'
    return x
  }
  function live(start,phase){
    for(const k of arms)if(fs.existsSync(group(k,10)+'started.json'))arm(k,phase,null,false)
    project(main(start,phase,'running'))
  }
  function continueStudy(start){
    const seal=machineReference(file('first','sealed')),row=read(checked(read(seal.path).result))
    verify('first',row)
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
    write(dir+'/continuation.json',{...estimate,gates,eligible,first:seal,changes})
    return eligible
  }
  async function close(start,phase,failure,commit){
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
      error:failure?.message??null,trainingGranted:false,evidence})
    if(commit)await commit(null,terminal,!failure)
    project(record,[terminal,dir+'/package.json',file('cpu','result'),dir+'/budget.json',dir+'/continuation.json'])
    assert.equal(readback().length,5)
    console.log(JSON.stringify(record))
    if(failure)throw failure
  }
  return managedStudy(mode,api,{id,dir,policy,worker,installation,hd:{spatial:true,independent:true,
    boundVariants,prepared,preparationFailed,admit,verify,seal:()=>{},continueStudy,live,close}})
}

