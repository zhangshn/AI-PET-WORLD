import fs from 'node:fs'
import assert from 'node:assert/strict'
import os from 'node:os'
import {correction, inheritance, exclusive, bound, ref, now} from './native-stage0-order-v32.mjs'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {measuredBlocks} from './native-stage0-joint-v31.mjs'
const entry='ml/ai-painter/scripts/native_stage0_engineering_v32.py'
import {execFileSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {nativeStage0CardStream,confirmCardReceipt} from './native-stage0-formal-service.mjs'
import {order as predecessor} from './native-stage0-order-v31.mjs'
import {acquisitionWall} from './native-stage0-joint-v31.mjs'

const gpuId='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
const MiB=2**20,GiB=2**30
export async function entryChecks(cfg,gpu,phase=null){
  const checks=[],limits=cfg.limits.safety
  for(;;){
    assert(!fs.existsSync(cfg.root+'/cancel'),'controlled stop')
    const host=os.freemem(),sample={at:now(),host}
    let ready=host>=(limits.hostGiB[0]+(gpu?4:0))*GiB
    if(gpu){
      const [id,...values]=execFileSync('nvidia-smi',['--id='+gpuId,'--query-gpu=uuid,memory.total,memory.used,memory.free,temperature.gpu',
        '--format=csv,noheader,nounits'],{encoding:'utf8',windowsHide:true,timeout:4000}).trim().split(',').map(s=>s.trim())
      const [totalMiB,usedMiB,freeMiB,temperatureC]=values.map(Number)
      assert(id===gpuId&&totalMiB>0&&usedMiB>=0&&temperatureC>=0&&usedMiB+freeMiB<=totalMiB+1)
      sample.card={gpuId,totalMiB,usedMiB,freeMiB,temperatureC,entryReserveMiB:limits.entryGpuMiB}
      ready&&=(usedMiB+limits.entryGpuMiB)<=limits.gpuFraction*totalMiB&&
        freeMiB>=limits.minFreeMiB+limits.entryGpuMiB&&temperatureC<limits.temperatureExclusive
    }
    if(phase)fs.appendFileSync(cfg.root+'/waiting.jsonl',JSON.stringify({...sample,phase,sufficient:ready})+'\n')
    if(ready)checks.push(sample)
    else checks.length=0
    if(checks.length===(gpu?limits.entrySamples:1))return checks
    await delay(limits.waitSeconds*1000)
  }
}

export function monitor(dir,initial){
  const stream=nativeStage0CardStream(initial,acquisitionWall,confirmCardReceipt)
  let offset=0
  return final=>{
    if(fs.existsSync(dir+'/card.csv')){
      const data=fs.readFileSync(dir+'/card.csv')
      assert(data.length>=offset&&data.length<=512*1024)
      if(data.length>offset)stream.accept(data.subarray(offset))
      offset=data.length
    }
    return final?stream.finish():stream.check()
  }
}

function forecast(o,prior,first,spent,room,wall,gpu,n){
  const lim=o.cfg.limits,old=predecessor(),dir=old.cfg.root+'/jobs/'
  let ms=0,pairs=0
  for(const id of fs.readdirSync(dir)){
    const f=dir+id+'/terminal.json'
    if(!fs.existsSync(f))continue
    const t=old.read(f)
    if(t.phase==='formal'&&t.ok&&t.cleanup){ms+=t.elapsedMs;pairs+=t.end-t.start}
  }
  assert.equal(pairs,1152)
  const jobs=prior.filter(t=>t.gpu)
  assert(jobs.length+Number(gpu)<=lim.jobs.engineering)
  const totals={}
  for(const net of ['D','G']){
    totals[net]=jobs.reduce((s,t)=>s+t[net],0)
    assert(totals[net]+n[net]<=lim.updatesPerNet.engineering)
  }
  const latest=prior.filter(t=>t.result?.summary?.windows?.internal).sort((a,b)=>b.issued-a.issued)[0]
  const scheduled=latest?.result.summary.windows.internal??1152
  const rate=Math.max(ms/pairs/1000*scheduled/1152,...jobs.flatMap(t=>t.result?.summary?.secondsPerPair??[]))
  const estimated=o.cfg.math.physical.find(q=>q*rate+60<=lim.physicalSeconds)??1
  const physical=1152/estimated
  const seconds=Math.ceil(lim.margin*(wall/1000+rate*1152+60*physical+840*(12+2+2)+49*120))
  const usage=measuredBlocks(o.cfg.root)
  const required=usage+Math.ceil(lim.margin*(room+(physical*64+49*8+512+3*64)*MiB))
  const capacity=Math.max(lim.initialMiB,...prior.map(t=>t.budget?.capacityMiB??0),
    lim.initialMiB+Math.ceil((required/MiB-lim.initialMiB)/lim.extendMiB)*lim.extendMiB)
  assert(capacity<=lim.maximumMiB)
  const base=first+lim.initialSeconds*1000,inc=lim.extendSeconds*1000
  const until=Math.max(base,...prior.map(t=>t.budget?.until??0),base+inc*Math.ceil((now()+seconds*1000-base)/inc))
  const cores=Math.max(lim.initialCoreSeconds,...prior.map(t=>t.budget?.coreSeconds??0),Math.ceil(spent+2*seconds))
  return {totals,jobs:jobs.length,usage,required,capacityMiB:capacity,until,coreSeconds:cores,rate,physical,seconds,
    scheduled,measuredV31:ms/pairs/1000,remainingFormal:1152,margin:lim.margin}
}

export async function engineering(id,files,args=[],wall=840000,room=256*MiB) {
  assert(/^[a-z0-9-]{2,60}$/.test(id)&&wall>0&&wall<=840000)
  return exclusive(async o=>{
    const {cfg}=o,root=cfg.root,folder=root+'/preparation',dir=folder+'/'+id
    const prior=fs.readdirSync(folder).map(k=>{
      const e=o.read(folder+'/'+k+'/terminal.json')
      assert(e.id===k&&e.cleanup&&e.ownership.cleanupConfirmed)
      bound(e.ticket)
      return e
    })
    const spent=prior.reduce((s,x)=>s+x.cpu,0)
    assert(!fs.existsSync(dir)&&!fs.existsSync(root+'/final.json')&&!fs.existsSync(root+'/jobs'))
    const gpu=['gradient-check','resume-check'].includes(args[0])
    const updates=args[0]==='resume-check'?{D:2,G:1}:gpu?{D:3,G:3}:{D:0,G:0}
    const checks=await entryChecks(cfg,gpu)
    const cpus=wall/500,first=Math.min(...prior.map(x=>x.issued))
    const budget=forecast(o,prior,first,spent,room,wall,gpu,updates)
    const usage=budget.usage,v=fs.statfsSync(root),cap=budget.capacityMiB*MiB
    assert(usage+room<=cap&&v.bavail*v.bsize>=2*GiB+budget.required-usage)
    assert(spent+cpus<=budget.coreSeconds&&now()+wall<=budget.until)
    const issued=now(),deadline=issued+wall
    const revision=correction(o)
    assert(revision.receipt,'missing signed correction')
    const t={correction:revision.receipt,order:o.anchor,amendment:o.amendment,handover:o.handover,limits:cfg.limits,run:cfg.runId,
      controller:ref('scripts/lib/native-stage0-engineering-v32.mjs'),id,dir,entry:ref(entry),files:files.map(ref),args,
      runner:process.pid,cores:2,memory:8*GiB,gpu,...updates,checks,deadline,budget,
      usage,room,cap,first,issued,spent,cpus,wall}
    fs.mkdirSync(dir)
    const ticket=o.publish(dir+'/ticket.json',t)
    assert.deepEqual(inheritance().read(ticket.path),t)
    let failure,result=null,ownership=null
    try{
      for(const f of t.files)bound(f)
      const poll=gpu?monitor(dir,checks.at(-1).card):null
      const env={...process.env,CUDA_VISIBLE_DEVICES:gpu?gpuId:'',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1',
        OPENBLAS_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1',PYTORCH_ALLOC_CONF:'max_split_size_mb:128'}
      delete env.PYTORCH_CUDA_ALLOC_CONF
      let at=0
      const e=await runOwnedWorker(cfg.source.interpreter.path,['-B','-I',entry,ticket.path,ticket.sha256],{
        cwd:process.cwd(),timeout:deadline-now(),env,abortReason:()=>{
          if(fs.existsSync(root+'/cancel')||now()>=deadline-6000)return 'controlled stop'
          poll?.(false)
          if(performance.now()-at>1000){
            at=performance.now()
            const v=fs.statfsSync(root)
            if(os.freemem()<10*GiB||v.bavail*v.bsize<2*GiB+room||measuredBlocks(dir)>room)return 'resource protection'
          }
          return null
        }})
      ownership=e.ownedReceipt
      poll?.(true)
      const out=JSON.parse(String(e.stdout))
      assert(out.ticket===ticket.sha256&&out.cpu<=cpus&&out.D===updates.D&&out.G===updates.G&&out.job.cpuAffinityCount===2)
      assert(out.job.maxCommittedBytes===8*GiB&&out.job.peakCommittedBytes<out.job.maxCommittedBytes)
      assert(ownership.cleanupConfirmed&&ownership.guardReleaseConfirmed&&measuredBlocks(dir)<room)
      for(const f of [...t.files,t.controller,t.entry])bound(f)
      result=out
    }catch(err){failure=String(err.stack).slice(-540)+' '+String(err.stderr??'').slice(-1800);ownership=err.ownedReceipt??ownership}
    const data={id,ticket,issued,clock:now()-issued,cpu:result?.cpu??cpus,frozen:result?0:cpus,
      gpu,budget,cleanup:ownership?.cleanupConfirmed===true,result,ownership,error:failure??null}
    for(const net of ['D','G']){
      const files=fs.readdirSync(dir)
      const applied=files.filter(k=>k.endsWith('-'+net+'-applied.json')).length
      const intents=files.filter(k=>k.endsWith('-'+net+'-intent.json')).length
      data[net]=data.cleanup?intents:updates[net]
      data[net+'frozen']=data[net]-applied
      assert(applied<=intents&&intents<=updates[net]&&(!result||applied===updates[net]))
    }
    const proof=o.publish(dir+'/terminal.json',data)
    assert.deepEqual(inheritance().read(proof.path),data)
    if(failure)throw Error(failure)
    return {proof,cpu:data.cpu,result:result.summary}
  })
}

export async function supervisionReadback(planId,verificationId,gradientId){
  return exclusive(async o=>{
    const {cfg}=o,root=cfg.root,p=root+'/preparation/'
    assert(!fs.existsSync(root+'/jobs')&&!fs.existsSync(root+'/final.json'))
    const history=fs.readdirSync(p).map(id=>{
      const e=o.read(p+id+'/terminal.json')
      assert(e.id===id&&e.cleanup&&e.ownership.cleanupConfirmed)
      bound(e.ticket)
      assert.equal(o.read(e.ticket.path).run,cfg.runId)
      return e
    }).sort((a,b)=>a.issued-b.issued)
    const terminal=id=>history.find(e=>e.id===id)
    function verified(id,name,field='digest'){
      const f=ref(p+id+'/'+name)
      assert.equal(f.sha256,terminal(id).result.summary[field])
      return JSON.parse(bound(f))
    }
    const schedule=verified(planId,'schedule.json')
    const audit=verified(verificationId,'audit.json')
    assert.deepEqual(audit.plan,ref(p+planId+'/schedule.json'))
    assert.equal(audit.ready,schedule.coverageReady)
    const selection=verified('parent-compare','selection.json')
    const zero=terminal('zero-reload').result.summary.weights
    const migration=verified('zero-reload','migration.json','report')
    assert.equal(zero,ref(p+'zero-base/weights.pt').sha256)
    assert.deepEqual(selection.chosen,migration.source)
    const counts={}
    const windows=schedule.rows.flatMap(x=>[x,...x.extra])
    assert.equal(windows.length,audit.windows.length)
    const groups={
      '主窗':x=>x.ordinal===0,'extra':x=>x.ordinal>0,'树木':x=>x.kind==='tree','岩石':x=>x.kind==='rock',
      '植被':x=>x.role==='object_vegetation','灌木':x=>x.kind==='shrub','细草':x=>x.kind==='grass_detail',
      '内侧':x=>x.boundary.inside>0,'外侧':x=>x.boundary.outside>0,'直接邻接':x=>x.boundary.direct>0,'跨带':x=>x.boundary.bridge>0,
      ...Object.fromEntries([2,36,38].map(k=>['164 / '+String(k).padStart(3,'0'),x=>x.slot===164&&x.key===k]))}
    for(const [name,select] of Object.entries(groups)){
      const planned=windows.filter(select).length
      const valid=audit.windows.filter(select).length
      assert.equal(planned,valid)
      counts[name]=[planned,valid,0,0,0]
    }
    const maps=Object.fromEntries(schedule.A.map(a=>[a.slot,
      cfg.math.heads.map((key,j)=>['树','石','植被'][j]+' '+a.byRole[key].measured+' / '+audit.roles[key].slots[a.slot].total).join(' · ')]))
    const calibration=[]
    const gradient=terminal(gradientId)
    if(gradient?.result){
      const ticket=o.read(gradient.ticket.path)
      assert(ticket.gpu&&ticket.args[0]==='gradient-check'&&ticket.args[1].sha256===audit.plan.sha256)
      for(const item of gradient.result.summary.cases){
        const data=JSON.parse(bound(item.evidence))
        bound(item.checkpoint)
        assert(data.windows.length===item.count&&data.comparison.primaryChange===item.change)
        const motion=Math.sqrt(Object.values(data.motion).reduce((s,x)=>s+x[0]**2,0))
        const projected=Object.values(data.projection).filter(x=>x.coefficient!==undefined).length
        const signal=data.windows.filter(x=>x.gradient).length
        const descent=data.windows.filter(x=>x.descent).length
        calibration.push(item.count+' 窗 · 结构梯度 '+signal+' · 投影 '+projected+' 组 · 沿下降方向 '+descent+' 窗 · G 位移 '+motion.toPrecision(4)+' · 相较单窗输入差 '+item.change.toPrecision(4))
      }
    }
    const recovery=history.findLast(x=>x.result?.summary?.discardedD&&x.cleanup&&o.read(x.ticket.path).args[1].sha256===audit.plan.sha256)
    if(recovery){
      const replay=recovery.result.summary
      const data=JSON.parse(bound(replay.evidence))
      bound(replay.checkpoint)
      assert.equal(new Set(replay.committedTokens).size,replay.committedTokens.length)
      calibration.push('恢复试验 · 仅 D 损耗 '+replay.discardedD+' 次，重载后隔离提交 '+replay.engineeringPairs+' 对，累计唯一窗口 '+replay.committedTokens.length+' 个。')
      for(const w of data.windows){
        const k=w.meta.instance
        const before=w.loss.instances[k].scales['1'].correlation,after=w.afterHd.instances[k].scales['1'].correlation
        calibration.push(w.meta.slot+'/'+String(k).padStart(3,'0')+' · '+(w.descent?'沿结构梯度下降':'未沿结构梯度下降')+' · 相关性 '+(before?.toFixed(4)??'未知')+' → '+(after?.toFixed(4)??'未知'))
      }
    }
    const diag=history.findLast(x=>x.result?.summary?.numbers===migration.manifest.filter(x=>x.net==='G').reduce((s,x)=>s+x.count,0))
    if(diag){
      const maps=Object.values(verified(diag.id,'control.json'))
      calibration.push('独立地形对照 · '+maps.filter(x=>x.balanced.backgroundMae>x.original.backgroundMae).length+'/'+maps.length+
        ' 图可信背景误差增加，'+maps.filter(x=>x.balanced.mae>x.original.mae).length+' 图整图误差增加。')
    }
    const cpu=history.reduce((n,e)=>n+e.cpu,0),frozen=history.reduce((n,e)=>n+e.frozen,0)
    const gpu=history.filter(x=>x.gpu)
    const D=gpu.reduce((n,e)=>n+e.D,0),G=gpu.reduce((n,e)=>n+e.G,0)
    const limits=cfg.limits
    const last=history.at(-1)
    const until=last.budget?.until??history[0].issued+limits.initialSeconds*1000
    const remaining=(last.budget?.coreSeconds??limits.initialCoreSeconds)-cpu
    const missing=audit.roles.object_rock.missing
    const detail='独立核验 '+audit.positions+' 个位置，'+audit.windows.length+' 个窗口。'+(audit.ready?'覆盖通过，待资格。':'覆盖未通过，保留全部地图。')
    const summary={detail,ready:audit.ready,maps,counts,missing,calibration,
      migration:terminal('zero-reload').result.summary.counts,
      resources:'工程 D / G '+D+' / '+G+'，GPU 作业 '+gpu.length+'，CPU 剩余 '+remaining.toFixed(2)+' 核秒，冻结 '+frozen+' 核秒。'}
    const at=now()
    const status={run:cfg.runId,at,amendment:o.amendment.sha256,handover:o.handover.sha256,zero,initFrom:migration.source.step,
      until,summary,plan:audit.plan,verification:ref(p+verificationId+'/audit.json'),gradient:gradient?ref(p+gradientId+'/terminal.json'):null,
      history:history.map(e=>ref(p+e.id+'/terminal.json')),ledger:{cpu,frozen,remaining,gpu:gpu.length,D,G,used:measuredBlocks(root),limits}}
    const proof=o.publish(root+'/status-'+at+'.json',status)
    assert.deepEqual(inheritance().read(proof.path),status)
    return {proof,detail,calibration,remaining}
  })
}
