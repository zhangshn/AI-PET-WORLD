import fs from 'node:fs'
import assert from 'node:assert/strict'
import os from 'node:os'
import {order, bound, ref, now} from './native-stage0-order-v32.mjs'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {measuredBlocks} from './native-stage0-joint-v31.mjs'
const entry='ml/ai-painter/scripts/native_stage0_engineering_v32.py'
export async function engineering(id,files,args=[],wall=840000,room=256*2**20) {
  assert(/^[a-z0-9-]{2,60}$/.test(id)&&wall>0&&wall<=840000)
  const o=order(true),cfg=o.cfg,root=cfg.root,folder=root+'/preparation',dir=folder+'/'+id
  fs.mkdirSync(folder,{recursive:true})
  const prior=fs.readdirSync(folder).map(k=>o.read(folder+'/'+k+'/terminal.json'))
  const spent=prior.reduce((s,x)=>{assert(x.cleanup);return s+x.cpu},0)
  assert(!fs.existsSync(dir)&&!fs.existsSync(root+'/final.json'))
  const cpus=wall/500,first=prior.length?Math.min(...prior.map(x=>x.issued)):now()
  const cap=cfg.limits.storageMiB.initial*2**20
  const usage=measuredBlocks(root),v=fs.statfsSync(root)
  assert(os.freemem()>=13*2**30&&usage+room<=cap&&v.bavail*v.bsize>=2*2**30+room)
  assert(spent+cpus+2*48000<cfg.limits.maxCoreSeconds&&now()+wall<=first+86400000)
  const t={order:o.anchor,run:cfg.runId,controller:ref('scripts/lib/native-stage0-engineering-v32.mjs'),
    id,dir,entry:ref(entry),files:files.map(ref),args,cores:2,memory:8*2**30,gpu:false,D:0,G:0,
    usage,room,cap,first,issued:now(),spent,cpus,wall}
  fs.mkdirSync(dir)
  const ticket=o.publish(dir+'/ticket.json',t)
  assert.deepEqual(order().read(ticket.path),t)
  let failure,result=null,ownership=null
  try{
    for(const f of t.files)bound(f)
    const e=await runOwnedWorker(cfg.source.interpreter.path,['-B','-I',entry,ticket.path,ticket.sha256],{
      cwd:process.cwd(),timeout:wall,env:{...process.env,CUDA_VISIBLE_DEVICES:'',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1'}})
    ownership=e.ownedReceipt
    const out=JSON.parse(String(e.stdout))
    assert(out.ticket===ticket.sha256&&out.cpu<=cpus&&out.D===0&&out.G===0&&out.job.cpuAffinityCount===2)
    assert(out.job.maxCommittedBytes===8*2**30&&out.job.peakCommittedBytes<out.job.maxCommittedBytes)
    assert(ownership.cleanupConfirmed&&measuredBlocks(dir)<room)
    result=out
  }catch(err){failure=String(err.stack).slice(-540)+' '+String(err.stderr??'').slice(-1800);ownership=err.ownedReceipt??ownership}
  const data={id,ticket,issued:t.issued,clock:now()-t.issued,cpu:result?.cpu??cpus,frozen:result?0:cpus,cleanup:ownership?.cleanupConfirmed===true,result,ownership,error:failure??null}
  const proof=o.publish(dir+'/terminal.json',data)
  assert.deepEqual(order().read(proof.path),data)
  if(failure)throw Error(failure)
  return {proof,cpu:data.cpu,result:result.summary}
}
