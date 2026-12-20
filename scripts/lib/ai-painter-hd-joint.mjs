// One pre-registered two-arm study. The shared controller owns the lease and all worker launches.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { checkLineage, managedStudy } from './ai-painter-b09-native-fit.mjs'
import { readResearchObservations, verifyResearchImage } from '../../src/server/ai-console/controlled-research.mjs'

export const id='hd-joint-164-v1'
const dir='.runtime/ai-painter/learning-capacity-experiments/'+id
const policy='data/ai-painter/system-governance/ai-painter-hd-joint-164-v1.json'
const worker='ml/ai-painter/scripts/painter_hd_joint_164.py'
const obs=dir+'/observation.json',taskId='WORLD-BASELINE-001'
const read=f=>JSON.parse(fs.readFileSync(f))
const sha=path=>createHash('sha256').update(fs.readFileSync(path)).digest('hex')
const ref=path=>({path,sha256:sha(path)})
const checked=x=>{assert.equal(sha(x.path),x.sha256,x.path);return x.path}
const now=()=>new Date().toISOString()
const arms=['A','B'],points=[0,1,5,10],steps=10
const result=k=>dir+'/'+k+'/result.json'
const base=k=>dir+'/'+k+'/'
const dimensions={整图目标:'256×192',整图预测:'256×192',局部来源:'1024×768',局部目标:'128×128',局部预测:'128×128',局部窗口:'128×128',有效内区:'104×104'}

export function installation(){
  const b=read(policy)
  assert.equal(b.taskId,taskId)
  assert.equal(b.runId,id)
  assert.equal(b.budget,2*steps)
  assert.deepEqual(b.arms,arms)
  assert.deepEqual(b.observations,points)
  assert(b.renumberControl&&b.seed===20260929&&b.retries===0&&b.publish===false&&b.formalTraining===false)
  assert.deepEqual(b.currentReaders.map(r=>r.before.path),['scripts/lib/ai-painter-autonomous-package-decision-core-v3.mjs'])
  assert.equal(b.inputs.source.sha256,'0a2a523794fa1a1f1d95d73663b2be729262625e3a45aa49ea3f8e5666f7736b')
  const out=checkLineage(b,b.currentReaders)
  assert.deepEqual(b.initialState,out.m.initialState)
  return out
}

function counts(k){
  const out={D:0,G:0}
  for(let i=1;i<=steps;i++)for(const key of ['D','G']){
    const file=base(k)+i+'-'+key
    if(fs.existsSync(file+'-confirmed.json')){
      const v=read(file+'-confirmed.json')
      assert(v.runId===id&&v.key===key&&v.step===i&&out[key]===i-1)
      assert.equal(checked(v.intent),file+'-intent.json')
      assert.equal(checked(read(v.intent.path).ticket),base(k)+'ticket.json')
      out[key]=i
    }else if(fs.existsSync(file+'-intent.json'))out[key]=null
  }
  return out
}

function verify(k,row){
  assert.deepEqual(counts(k),{D:steps,G:steps})
  assert.deepEqual(row.counts,{generator:steps,discriminator:steps})
  assert.deepEqual(read(base(k)+'heartbeat.json').completedInMemory,counts(k))
  assert(row.checkedReload&&row.probe.passed&&row.probe.optimizerUpdates===0)
  assert.deepEqual(row.calls,{G:steps*2+points.length*9,D:steps*3})
  checked(row.checkpoint)
  for(let i=1;i<=steps;i++){
    const s=read(base(k)+'step-'+i+'.json')
    assert(s.step===i&&s.local.arm===k&&s.local.roles.all.effective.norm>0&&s.G.delta.norm>0&&s.D.delta.norm>0)
    assert.deepEqual(s.G.gradient,s.local.projected)
    assert.equal(Object.keys(s.after).length,3)
  }
  for(const i of points){
    const frame=read(base(k)+'obs-'+i+'.json')
    checked(frame.arrays)
    frame.images.forEach(checked)
  }
}

export function readback(){
  const x=readResearchObservations(process.cwd())
  assert(x?.available,x?.reasonCode??'missing observation')
  const rows=x.records.filter(t=>t.runId.startsWith(id))
  assert.equal(rows.length,read(obs).records.length)
  for(const r of rows)for(const image of r.images)verifyResearchImage(process.cwd(),image)
  return rows
}

function images(items){
  return items.map(x=>({path:x.path,sha256:x.sha256,label:x.path.split('/').at(-1).slice(0,-4)}))
}

export function childTerminals(records){
  const children=records.filter(row=>row.runId!==id)
  assert.deepEqual(children.map(row=>row.runId).sort(),['-a','-b','-eval','-offline'].map(s=>id+s))
  return children.map(row=>{
    assert(row.terminal&&row.terminal.path===dir+'/'+row.runId+'.json')
    return row.terminal
  })
}

export async function hdStudy(mode,api){
  if(mode==='hd-read'){console.log(JSON.stringify(readback()));return}
  const {write}=api
  const b=read(policy)
  function project(record,paths){
    const doc=fs.existsSync(obs)?read(obs):{schema:'ai-painter-research-observation-v1',taskId,records:[]}
    const old=doc.records.find(t=>t.runId===record.runId)
    if(old?.terminal)return
    let terminal=null
    if(paths){
      const path=dir+'/'+record.runId+'.json'
      write(path,{schema:'ai-painter-research-record-v1',taskId,record,evidence:paths.map(ref)})
      terminal=ref(path)
    }
    write(obs,{...doc,records:[...doc.records.filter(t=>t.runId!==record.runId),{...record,terminal}]},true)
  }
  function row(kind,suffix,start,phase,status){
    return {kind,runId:id+suffix,modelVersion:b.model,dataIdentity:b.target,phase,status,
      startedAtUtc:start,updatedAtUtc:now(),elapsedSeconds:start?(Date.now()-Date.parse(start))/1000:null,
      errorCode:['completed','running'].includes(status)?null:'HD_'+status.toUpperCase(),
      updates:0,budget:0,metrics:{...dimensions},loss:{},resources:{},images:[]}
  }
  function prepared(start){
    const a=read(result('cpu')),r=read(result('reload'))
    assert(a.prepared&&r.checkedReload&&r.pid!==a.pid)
    checked(a.checkpoint)
    const x=row('offline_diagnostic','-offline',start.utc,'CPU 原生梯度与跨进程重载','completed')
    x.images=images(a.frames.images)
    Object.assign(x.metrics,{...a.frames.metrics,重编号最大变化:a.frames.controls.renumber.peak,
      全图前向:a.forwards+r.forwards,局部前向:a.localForwards+r.localForwards,更新:0,
      高清梯度:a.B.roles.all.local.norm,投影后增量:a.B.roles.all.effective.norm})
    x.resources={清场:'两个 CPU Job 已释放'}
    project(x,[result('cpu'),result('reload'),base('reload')+'sealed.json',base('cpu')+'sealed.json'])
    admit()
  }
  function admit(){
    for(const k of ['cpu','reload']){
      const seal=read(base(k)+'sealed.json')
      assert.equal(checked(seal.result),result(k))
      checked(seal.receipt)
      const r=read(result(k))
      assert(seal.owned.cleanup&&r.prepared&&!r.cuda&&r.status==='research_inputs_verified')
      assert.equal(checked(r.ticket),base(k)+'ticket.json')
      assert.equal(checked(read(r.ticket.path).package),dir+'/package.json')
    }
    assert(read(result('reload')).checkedReload)
    assert.deepEqual(readback().map(r=>r.runId),[id+'-offline'])
  }
  function arm(k,status,terminal){
    const folder=base(k),p=folder+'progress.json',progress=fs.existsSync(p)?read(p):{}
    const accepted=folder+'accepted.json'
    const start=fs.existsSync(accepted)?read(accepted).entered:null
    const x=row('research_arm','-'+k.toLowerCase(),start,k==='A'?'同源低通对照':'原生高清监督',status)
    const facts=counts(k)
    x.metrics={...x.metrics,...progress.metrics,...facts,指标步:progress.observed??null}
    x.loss=progress.loss??{}
    x.resources={...progress.resources,清场:clearance(k)}
    x.budget=steps
    x.updates=facts.G
    const frames=points.map(i=>folder+'obs-'+i+'.json').filter(f=>fs.existsSync(f))
    x.images=images(frames.flatMap(f=>read(f).images))
    project(x,terminal?[folder+'sealed.json',folder+'error.json',folder+'failure.json',folder+'ownership.json',
      result(k),dir+'/controller-started.json',...frames].filter(f=>fs.existsSync(f)):null)
    return x
  }
  function clearance(k){
    if(fs.existsSync(base(k)+'sealed.json'))return '已核受管进程清场'
    const err=base(k)+'error.json'
    if(fs.existsSync(err)&&read(err).receipt?.cleanup)return '失败后已核清场'
    return fs.existsSync(base(k)+'ticket.json')?'尚未核实':'未启动'
  }
  function main(start,phase,status){
    const x=row('research','',start.utc,'联合研究 · '+phase,status)
    const [a,b]=arms.map(counts)
    const sum=k=>a[k]===null||b[k]===null?null:a[k]+b[k]
    x.updates=sum('G')
    x.budget=steps*2
    Object.assign(x.metrics,{D:sum('D'),G:sum('G')})
    x.resources={A:clearance('A'),B:clearance('B')}
    return x
  }
  function live(start,phase){
    arm(phase,'running',false)
    project(main(start,phase,'running'),null)
  }
  const seal=k=>arm(k,'completed',true)
  async function close(start,phase,failure,commit){
    const status=failure?'failed_closed':'completed'
    const rows=arms.map(k=>arm(k,fs.existsSync(base(k)+'sealed.json')?'completed':k===phase?'failed_closed':'blocked',true))
    const ev=row('research_evaluation','-eval',start.utc,'同一高清参考与 157 保持观察',failure?'blocked':'completed')
    if(!failure){
      for(const [i,r] of rows.entries()){
        for(const key of ['body002','body036','body038','mapMAE','heldMAE'])ev.metrics[arms[i]+'_'+key]=r.metrics[key]
        ev.images.push(...r.images.filter(image=>image.label.startsWith(arms[i]+'-'+steps+'-')))
      }
    }
    project(ev,arms.map(k=>dir+'/'+id+'-'+k.toLowerCase()+'.json'))
    const record=main(start,phase,status),terminal=dir+'/terminal.json'
    const evidence=childTerminals(read(obs).records)
    write(terminal,{runId:id,status,executionState:status,record,package:ref(dir+'/package.json'),
      error:failure?.message??null,trainingGranted:false,evidence})
    if(commit)await commit(null,terminal,!failure)
    project(record,[terminal,dir+'/package.json',result('cpu')])
    assert.equal(readback().length,5)
    console.log(JSON.stringify(record))
    if(failure)throw failure
  }
  return managedStudy(mode,api,{id,dir,policy,worker,installation,hd:{prepared,admit,verify,seal,live,close}})
}
