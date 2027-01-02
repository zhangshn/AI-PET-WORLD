// CPU diagnostic lane. No acquisition of the native trainer guard.
import {spawn} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {ROOT,safe} from './world-initialized-evolution.mjs'
import {ref,bound,order,now} from './native-stage0-order-v31.mjs'

const worker='ml/ai-painter/scripts/native_stage0_joint_observer.py'
const GiB=2**30
const exists=f=>fs.existsSync(safe(f))
export function observations(o){
  const dir=o.cfg.root+'/observation'
  if(!exists(dir))return []
  return fs.readdirSync(safe(dir)).map(id=>{
    const path=dir+'/'+id
    if(!exists(path+'/ticket.json'))return null
    const t=o.read(path+'/ticket.json')
    assert.equal(t.phase,'observe')
    const e=exists(path+'/terminal.json')?o.read(path+'/terminal.json'):null
    return {t,e}
  }).filter(Boolean)
}

export async function observeOne(o,program,node,preparation){
  const inherited=o.cfg.runId==='stage0-native-256-supervision-v32'
  const reader=()=>inherited?o:order()
  const root=o.cfg.root,observer=ref(worker),issued=now()
  const previous=observations(o)
  if(previous.some(x=>!x.e||!x.e.cleanup))return
  const attempts=previous.filter(x=>x.t.start===node.step)
  if(attempts.some(x=>x.e.ok||x.t.observer.sha256===observer.sha256&&x.e.process?.code!==76))return
  const charged=previous.reduce((s,x)=>s+(x.e?.cpu??120),0)
  const replacements=previous.length-new Set(previous.map(x=>x.t.start)).size
  if(charged+120>7200||previous.length>=72||(attempts.length&&replacements>=24))return
  const reserve={bytes:64*2**20,cpu:120,cores:1,updates:0,gpu:0}
  const loadReserve=preparation.load
  if(os.freemem()<13*GiB+loadReserve+896*2**20||preparation.until<issued+300000||
     preparation.committed+reserve.bytes>preparation.capacity||preparation.free<2*GiB+reserve.bytes+preparation.next||
     preparation.cpu+120>(inherited?preparation.coreSeconds:691200))return
  const id=randomUUID(),dir=root+'/observation/'+id
  fs.mkdirSync(safe(dir),{recursive:true})
  const budget=o.publish(dir+'/budget.json',{id,order:o.anchor.sha256,reserve,charged,...preparation})
  assert.equal(reader().read(budget.path).id,id)
  const t={...(inherited?{cores:1,handover:o.handover,amendment:o.amendment,correction:node.correction,admission:node.admission}:{}),
           observer,id,dir,program,order:o.anchor,runId:o.cfg.runId,issued,runner:process.pid,loadReserve,deadline:issued+300000,
           phase:'observe',start:node.step,pairs:0,parent:node.parent,gpu:false,budget,reserve}
  const ticket=o.publish(dir+'/ticket.json',t)
  assert.deepEqual(reader().read(ticket.path),t)
  const env={...process.env,CUDA_VISIBLE_DEVICES:'',PYTHONDONTWRITEBYTECODE:'1',OMP_NUM_THREADS:'1',
    OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1',V31_LOAD_RESERVE:String(loadReserve)}
  const child=spawn(o.cfg.source.interpreter.path,['-I','-B',path.join(ROOT,worker),ticket.path,ticket.sha256],
    {cwd:ROOT,timeout:Math.max(1,t.deadline-now()),stdio:['ignore','pipe','pipe'],env,windowsHide:true})
  let stdout='',stderr=''
  for(const [pipe,collect] of [[child.stdout,s=>{stdout=(stdout+s).slice(-8192)}],[child.stderr,s=>{stderr=(stderr+s).slice(-8192)}]]){
    pipe.setEncoding('utf8').on('data',collect)
  }
  const end=await new Promise(resolve=>{
    child.once('error',e=>{stderr+=e.message})
    child.once('close',(code,signal)=>resolve({code,signal,pid:child.pid??null}))
  })
  let result=null,actualCpu=null,error=null
  try{
    assert.equal(end.code,0)
    const job=JSON.parse(stdout.trim())
    assert(job.pid===child.pid&&job.processCap===1&&job.priority==='idle'&&job.cpuSeconds<=120)
    actualCpu=job.cpuSeconds
    const candidate=ref(dir+'/result.json')
    const r=JSON.parse(bound(candidate))
    assert(r.ticket===ticket.sha256&&r.start===node.step&&r.end===r.start&&r.phase==='observe')
    assert.deepEqual(r.evidence.map(x=>x.window.instance),[2,36,38])
    for(const frame of r.evidence){
      for(const detail of Object.values(frame.detail)){
        for(const image of [detail.prediction,detail.error,detail.target]){
          assert(image.path.startsWith(dir+'/'))
          bound(image)
        }
      }
    }
    assert.equal(r.evidence[0].detail.full.objects.length,3)
    if(inherited){
      assert.deepEqual(r.parent,node.parent)
      assert.deepEqual(r.program,program)
      assert.deepEqual(r.budget,budget)
      const f=r.evidence[0].detail.full
      assert.equal(f.input,'b698bf3e02ecf3716aa2d680e6123d7c4ca6aaae91474272f125f8ae827c8e0b')
      assert.equal(f.target.sha256,'2a514a2311143704818cc24546689159f27e02e30374cd00d4bc5d76e8c33359')
      assert(r.evidence.every(v=>v.window.sampleId==='mvp64-slot164-objects-v5-20261020'))
    }
    result=candidate
  }catch(e){error=e.message+' '+stderr.slice(-1900)}
  const terminal={ticket,id,phase:'observe',ok:!!result,result,issued,program,start:node.step,end:node.step,
    elapsedMs:now()-issued,cleanup:true,process:end,error,actualCpu,cpu:actualCpu??120,D:0,G:0,Dconfirmed:0,Gconfirmed:0,
    Dfrozen:0,Gfrozen:0,bucket:'observation',gpu:false}
  o.publish(dir+'/terminal.json',terminal)
  assert.deepEqual(reader().read(dir+'/terminal.json'),terminal)
  return terminal
}
