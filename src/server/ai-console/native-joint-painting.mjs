// Read only signed local V31 and V32 projections. No arbitrary file or candidate selection.
import fs from 'node:fs'
import {trainingTime} from './native-training-time.mjs'
import {createHash,verify} from 'node:crypto'
import assert from 'node:assert/strict'
import os from 'node:os'
const runId='stage0-native-256-joint-structure-v31'
const root='.runtime/ai-painter/native-stage0-formal-training/'+runId
const order='efcd73d8f52fdd5f43c521bf27039ad1e1d24c50c1281ff96fd6f47a1cf3f4dc'
const keyPath='.runtime/ai-painter/machine-keys/native-stage0-joint-v31/public-key.pem'
const world='mvp64-slot164-objects-v5-20261020'
const iso=n=>new Date(n).toISOString()
const sha=x=>createHash('sha256').update(x).digest('hex')
const exists=fs.existsSync
const folder=(id,base=root)=>{
  assert(/^[a-f0-9-]{36}$/.test(id))
  return base+'/jobs/'+id
}
function raw(file){
  const st=fs.lstatSync(file)
  assert(st.isFile()&&st.size<=2**21)
  return fs.readFileSync(file)
}
function read(ref,dir){
  assert(ref.path.startsWith(dir+'/')&&/^[a-zA-Z0-9_.-]+$/.test(ref.path.slice(dir.length+1)))
  const out=raw(ref.path)
  assert(out.length===ref.bytes&&sha(out)===ref.sha256)
  return out
}
function reader(){
  const key=raw(keyPath)
  assert.equal(sha(key),'130602f1c249cdc3c3fce08ad14e574b05dcf6e8d1818037b8c3124df4dfc0cb')
  return file=>{
    const {body,signature}=JSON.parse(raw(file))
    assert(verify(null,Buffer.from(JSON.stringify(body)),key,Buffer.from(signature,'base64')))
    return body
  }
}
function previousProfile(){return {root,runId,order,signed:reader()}}
function ledger(profile=previousProfile()){
  const {root,runId,order,signed}=profile, jobs=[]
  for(const source of ['jobs','observation']){
   if(!exists(root+'/'+source))continue
   for(const id of fs.readdirSync(root+'/'+source)){
    const dir=folder(id,root).replace('/jobs/','/'+source+'/')
    if(!exists(dir+'/ticket.json'))continue
    const t=signed(dir+'/ticket.json')
    assert(t.order.sha256===order&&t.id===id&&t.runId===runId&&dir===t.dir)
    if(profile.amendment){
      assert.equal(t.amendment.sha256,profile.amendment)
      assert.equal(t.handover.sha256,profile.handover)
      if(['formal','initial','observe','review','reload'].includes(t.phase)){
        const grant=profile.signed(t.admission.path)
        assert.equal(sha(raw(t.admission.path)),t.admission.sha256)
        assert.equal(grant.order,order)
        assert.equal(grant.handover.sha256,profile.handover)
        assert.deepEqual(grant.program,t.program)
        assert(grant.trainingGranted===true&&grant.maximumPairs===1152&&!grant.advance&&!grant.publish)
      }
      assert.equal(source==='observation',t.phase==='observe')
      if(t.phase==='observe')assert(!t.gpu&&t.cores===1)
    }
    const e=exists(dir+'/terminal.json')?signed(dir+'/terminal.json'):null
    if(e)assert(e.id===id&&e.ticket.sha256===sha(raw(dir+'/ticket.json')))
    jobs.push({dir,t,e})
   }
  }
  return jobs.sort((a,b)=>a.t.issued-b.t.issued)
}
function committed(jobs,profile=null){
  const sealed=new Map()
  let parent=null
  for(const {e,t,dir} of jobs){
    if(!e?.ok||!e.cleanup||!e.commit||!['initial','formal'].includes(t.phase))continue
    const commit=JSON.parse(read(e.commit,dir)).body
    assert(commit.kind==='formal'&&commit.job===t.id&&commit.step===e.end&&commit.cleanup)
    assert.equal(commit.parent?.sha256??null,parent)
    if(profile){
      assert.deepEqual(commit,profile.signed(e.commit.path))
      assert.equal(commit.step,t.start+t.sequence.length)
      assert.equal(t.start,[...sealed.keys()].at(-1)??0)
      assert(commit.step<=1152&&commit.step>=0)
      if(t.phase==='formal')assert(commit.step>t.start&&commit.step<=24*(1+Math.floor(t.start/24)))
      else assert(commit.step===0&&commit.initFrom.sha256===profile.zero)
    }
    assert(!sealed.has(commit.step))
    parent=e.commit.sha256
    sealed.set(commit.step,{t,e,commit,dir})
  }
  return sealed
}
function framesFor(jobs,seals,image,profile=null){
  const url=(n,k,r)=>'/api/ai-console/training/painting?candidate='+(profile?'v32':'v31')+'&pair='+n+'&kind='+k+'&sha='+r.sha256
  const seen=new Set(),frames=[]
  for(const {dir,t,e} of jobs){
    if(t.phase!=='observe'||!e?.ok||!e.cleanup)continue
    const n=t.start,s=seals.get(n)
    assert(s&&n>0&&n%24===0&&s.e.commit.sha256===t.parent.sha256&&!seen.has(n))
    seen.add(n)
    const result=JSON.parse(read(e.result,dir))
    assert(result.parent.sha256===t.parent.sha256&&result.evidence.every(v=>v.window.sampleId===world))
    const f=result.evidence[0].detail.full
    if(profile){
      assert.deepEqual(result.evidence.map(v=>Number(v.window.instance)),[2,36,38])
      assert(result.evidence.every(v=>!v.detail.full||v.detail.full.input===f.input))
      assert.equal(f.target.sha256,profile.target)
      assert.equal(f.input,profile.input)
    }
    const images={prediction:f.prediction,target:f.target,heat:f.error}
    const local=result.evidence.map(v=>{
      const key=String(v.window.instance)
      images['hd'+key]=v.detail.local.prediction
      return {id:key.padStart(3,'0'),src:url(n,'hd'+key,images['hd'+key]),error:v.detail.local.mae,
        structure:v.detail.local.instances[key]?.scales?.['1']??null}
    })
    if(image&&n===Number(image.pair)){
      assert(Object.hasOwn(images,image.kind))
      const r=images[image.kind]
      assert(r.sha256===image.sha)
      const bytes=read(r,dir)
      assert(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')
      return bytes
    }
    frames.push({pair:n,epoch:Math.ceil(n/48),checkpoint:s.commit.state.sha256,at:iso(s.e.issued+s.e.elapsedMs),
      drawnAt:iso(e.issued+e.elapsedMs),objects:f.objects,inputSha256:f.input,mae:f.mae,local,terrain:f.terrain,
      spatial:f.spatial,regions:f.regions,prediction:url(n,'prediction',images.prediction),target:url(n,'target',images.target),
      heat:url(n,'heat',images.heat)})
  }
  assert(!image,'not published')
  return frames.sort((a,b)=>a.pair-b.pair)
}
export function jointImage(query){
  const jobs=ledger()
  return framesFor(jobs,committed(jobs),query)
}
export function jointSnapshot(){
  const jobs=ledger(),seals=committed(jobs),frames=framesFor(jobs,seals)
  return snapshotFor(jobs,seals,frames)
}
// Immutable per-pair evidence can be large. Cache only the numbers shown on screen.
const metricsCache=new Map()
function pairMetrics(item,dir,pair,inherited){
  const info=fs.lstatSync(item.path,{bigint:true})
  assert(info.isFile()&&Number(info.size)===item.bytes)
  const key=[item.path,item.sha256,info.ino,info.mtimeNs,info.ctimeNs,pair].join('|')
  if(metricsCache.has(key))return metricsCache.get(key)
  const v=JSON.parse(read(item,dir))
  const result={pair,d:v.d,g:v.g}
  assert(Number.isFinite(v.d)&&Number.isFinite(v.g))
  if(inherited){
    result.gradients=v.windows.map(w=>{
      const z=w.independent.structure
      assert(w.meta.step===pair&&Number.isFinite(z.motion.total))
      return {slot:w.meta.slot,instance:w.meta.instance,norm:z.norm,projection:z.after.total,motion:z.motion.total}
    })
  }
  if(metricsCache.size>=3500)metricsCache.delete(metricsCache.keys().next().value)
  metricsCache.set(key,result)
  return result
}
function readTimer(jobs,profile,count,live,at,card){
  const {root,runId,signed}=profile
  const first=jobs.findIndex(x=>x.t.phase==='formal')
  if(first<0)return null
  let probes=null
  try{
    const data=raw(root+'/waiting.jsonl').toString()
    probes=data.slice(0,data.lastIndexOf('\n')).split('\n').filter(Boolean).map(line=>JSON.parse(line))
  }catch{probes=null}
  const rows=jobs.slice(first).filter(x=>x.t.phase!=='observe').map(({t,e,dir})=>{
    let start=null
    if(t.phase==='formal'&&e){
      const path=dir+'/ownership.json'
      const link=e.ownership??(e.commit&&JSON.parse(read(e.commit,dir)).body.owner)
      if(link)read(link,dir)
      const owner=signed(path).ownership
      if(owner?.cleanupConfirmed)start=Date.parse(owner.proof.rootCreationDateUtc)
    }else if(t.phase==='formal'&&card){
      try{
        const g=JSON.parse(raw('.runtime/ai-painter/owned-worker-guards/active.json'))
        const file=dir+'/ticket.json'
        const command=sha(JSON.stringify(['-I','-B','ml/ai-painter/scripts/native_stage0_joint_worker.py',file,sha(raw(file))]))
        if(g.runnerPid===t.runner&&g.commandSha256===command&&/^[a-f0-9-]{36}$/.test(g.identity)){
          const o=JSON.parse(raw('.runtime/ai-painter/owned-worker-guards/'+g.identity+'-started.json'))
          if(o.identity===g.identity&&o.commandSha256===command)start=Date.parse(o.ownerIdentity.spawnedAtUtc)
        }
      }catch{start=null}
    }
    if(start<t.issued||start>t.deadline)start=null
    return {issued:t.issued,phase:t.phase,start,end:e?e.issued+e.elapsedMs:null,ok:e?.ok,pairs:t.pairs,
      fresh:!!card&&at<t.deadline,lastSeen:!e&&exists(dir+'/card.csv')?fs.statSync(dir+'/card.csv').mtimeMs:null}
  })
  return trainingTime(rows,probes,at,count,live,runId)
}

function snapshotFor(jobs,seals,frames,profile=previousProfile()){
  const {root,order,runId,signed}=profile
  const current=jobs.filter(x=>x.t.phase!=='observe').at(-1)
  assert(current)
  const {dir,t,e}=current
  const budget=signed(t.budget.path)
  assert(budget.id===t.id&&budget.order===order)
  const count=Math.max(0,...seals.keys())
  const missing=[],reasons={}
  for(let n=24;n<=count;n+=24)if(!frames.some(x=>x.pair===n)){
    missing.push(n)
    reasons[n]=jobs.some(x=>x.t.phase==='observe'&&x.t.start===n&&x.e&&!x.e.ok)?'观察失败，未发布':'尚无已验收的画面'
  }
  const totals={D:0,G:0,lossD:0,lossG:0,frozenD:0,frozenG:0,engineeringD:0,engineeringG:0,qualD:0,qualG:0,zero:0,cpuUpper:0,gpu:0}
  if(profile.baseline){
    const b=profile.baseline
    totals.cpuUpper=b.cpu??(b.paid+b.frozen)
    totals.engineeringD=b.D
    totals.engineeringG=b.G
    totals.gpu=b.gpu??b.gpuJobs
    totals.frozenD=b.Dfrozen??0
    totals.frozenG=b.Gfrozen??0
  }
  const losses=[]
  for(const {e,t,dir} of jobs){
    if(!e)continue
    totals.cpuUpper+=e.cpu
    totals.gpu+=Number(e.gpu)
    for(const k of ['D','G']){
      if(t.phase==='formal')totals[k]+=e[k+'confirmed']
      if(t.phase==='formal'&&!e.ok)totals['loss'+k]+=e[k+'confirmed']
      if(e.bucket==='engineering')totals['engineering'+k]+=e[k+'confirmed']
      if(e.bucket==='qualification')totals['qual'+k]+=e[k+'confirmed']
      totals['frozen'+k]+=e[k+'frozen']
    }
    if(!e.ok)continue
    if(t.phase==='zero'&&t.program.sha256===current.t.program.sha256)totals.zero+=t.sequence.length
    if(t.phase==='formal'){
      const r=JSON.parse(read(e.result,dir))
      for(const [i,item] of r.evidence.entries()){
        const metrics=pairMetrics(item,dir,e.start+i+1,!!profile.amendment)
        losses.push(metrics)
      }
    }
  }
  let live=0,liveD=0,last=null,unsettled=0,card=null
  if(!e){
    const progress=fs.readdirSync(dir).filter(f=>/^\d{3}-progress\.json$/.test(f)).sort().at(-1)
    if(progress){
      const row=JSON.parse(raw(dir+'/'+progress))
      assert(row.id===t.id&&row.completed<=t.sequence.length)
      unsettled=row.completed
      last={at:row.at,sample:t.sequence[unsettled-1]}
    }
    if(t.gpu&&exists(dir+'/card.csv')){
      const lines=raw(dir+'/card.csv').toString().split('\n')
      const row=lines.at(-2)?.trim().split(',').map(x=>x.trim())
      if(row?.length===6&&row[1]===(t.checks.at(-1).sample??t.checks.at(-1).card).gpuId&&Date.now()-fs.statSync(dir+'/card.csv').mtimeMs<4000){
        card={gpuTotalMiB:Number(row[2]),gpuUsedMiB:Number(row[3]),temperatureC:Number(row[5])}
      }
    }
    for(const f of fs.readdirSync(dir).filter(x=>/^\d{4}-[DG]-applied\.json$/.test(x)).sort()){
      const a=JSON.parse(raw(dir+'/'+f))
      assert(a.id===t.id&&a.status==='applied')
      if(!last||a.at>=last.at)last=a
      if(t.phase==='formal'){
        totals[a.network]++
        if(a.network==='G')live++
        if(a.network==='D')liveD++
      }
    }
  }
  const elapsed=jobs.filter(x=>x.t.phase==='formal'&&x.e?.ok).reduce((v,x)=>v+x.e.elapsedMs/1000,0)
  const speed=count?elapsed/count:null
  const d=Date.now()
  const labels={cpu:'CPU 资格',check:'设备验证',zero:'零更新梯度核验',calibrate:'独立工程校准',pair:'真实更新资格',
    restore:'资格重载',initial:'零步封存',formal:'正式训练',observe:'CPU 观察',review:'固定审核',reload:'终态重载'}
  const text=labels[t.phase]??t.phase
  const w=root+'/waiting.jsonl'
  let wait
  if(e&&exists(w)&&Date.now()-fs.statSync(w).mtimeMs<33000){
    const fd=fs.openSync(w,'r')
    try{
      const size=fs.fstatSync(fd).size,len=Math.min(4096,size),data=Buffer.alloc(len)
      fs.readSync(fd,data,0,len,size-len)
      const tail=data.toString().split('\n').at(-2)
      const row=tail?JSON.parse(tail):null
      if(row&&row.at>t.issued+e.elapsedMs&&row.at<=d&&row.at>d-33000)wait=row
    }finally{fs.closeSync(fd)}
  }
  const bill=budget.operatorChecks||[]
  for(const x of bill){
    assert(x.path.endsWith('-check.json')&&sha(raw(x.path))===x.sha256)
    totals.cpuUpper+=signed(x.path).cpu
  }
  // These signed CPU-only comparisons ran after the last job's budget snapshot.
  if(!profile.amendment&&count===1152&&exists(root+'/post-review-cpu.json')){
    const statement=reader()(root+'/post-review-cpu.json')
    const terminal=reader()(root+'/final.json')
    assert(terminal.order===order&&terminal.trainingComplete&&terminal.step===count)
    assert(statement.order===order&&statement.run===runId&&statement.phase==='post_review_regions')
    assert(statement.terminal.sha256===sha(raw(root+'/final.json'))&&statement.prior===totals.cpuUpper)
    assert(statement.gpu===false&&statement.D===0&&statement.G===0)
    const ids=new Set()
    let additional=0
    for(const row of statement.charges){
      assert(!ids.has(row.ticket.sha256))
      ids.add(row.ticket.sha256)
      assert(Number.isFinite(row.cpuHeld)&&row.cpuHeld>=0&&row.cpuHeld<=120)
      assert(row.cpuHeld===(row.actual??120)&&row.cpuFrozen===(row.actual==null?120:0))
      additional+=row.cpuHeld
    }
    assert(additional===statement.additional&&statement.total===totals.cpuUpper+additional&&statement.total<=691200)
    totals.cpuUpper=statement.total
  }
  const review=count===1152&&exists(root+'/review-1152.json')?signed(root+'/review-1152.json').review:null
  const status=review?(review.qualityPassed?'训练结束，数值通过，待独立审核':'training_completed_fixed_review_failed'):wait?'waiting_resources':!e?(d>=t.deadline?'stale':t.phase==='formal'?'active':'核验中'):!e.ok?'failed_closed':count===1152?'已提交全部更新':'本作业已清场'
  const stamp=wait?iso(wait.at):e?iso(e.issued+e.elapsedMs):iso((last?.at??t.issued/1000)*1000)
  const detail=wait?(labels[wait.phase]+' · '+(wait.sufficient?'正在连续复测资源':'资源或运行锁尚未就绪')):text+(t.phase==='zero'?' · 已清场 '+totals.zero+'/48 张'+(e?'':' · 本次已计算 '+unsettled+'/'+t.sequence.length+' 张'):'')+' · '+(e?e.ok?'已结束':e.cleanup?'失败，已清场':'清场未确认':'已受理')+' · '+t.id.slice(0,8)
  const drawing=jobs.filter(x=>x.t.phase==='observe').at(-1)
  const drawDetail=drawing&&!drawing.e?(d>=drawing.t.deadline?'绘制超时，等待清场':'绘制中 · '+drawing.t.start+' 对'):
    missing.length?'待绘制或待恢复 '+missing.length+' 帧':frames.length?'已发布 '+frames.length+' 帧':'等待第 24 对逻辑提交'
  const observing=jobs.filter(x=>x.t.phase==='observe'&&!x.e).reduce((s,x)=>s+x.t.reserve.cpu,0)
  const sample=last?.sample??(t.phase==='formal'&&!e?t.sequence[0]:null)
  let timer=null
  try{timer=readTimer(jobs,profile,count,live,d,card)}catch{timer=null}
  const eta=timer&&!timer.terminal?timer.estimate:null
  const service=profile.amendment?{taskId:'WORLD-BASELINE-001',runId,startedAt:timer?iso(timer.start):null,endedAt:timer?.terminal?iso(timer.until):null,
    formalGranted:!!t.admission,phase:t.phase,verifiedAt:iso(d),liveCard:!!card}:undefined
  return {candidate:'v31',service,timer,world,frames,missing,reasons,diagnostic:{status:'V31',at:stamp,detail:drawDetail},
    joint:{...totals,coreSeconds:budget.coreSeconds??691200,windowHours:profile.baseline?(budget.until-profile.first)/3600000:undefined,capacity:budget.capacity,allocated:budget.used,remainingJobs:(profile.amendment?1792:1600)-totals.gpu-Number(!e&&t.gpu),
      remainingCPU:(profile.amendment?budget.coreSeconds:691200)-totals.cpuUpper-observing-(!e?t.reserve.cpu:0),live,liveD},
    training:{status,detail,at:stamp,epoch:Math.ceil(count/48),segment:Math.floor(count/24),
      sample,sampleName:null,dispatchSamples:live,phase:text,heartbeatAt:card?iso(fs.statSync(dir+'/card.csv').mtimeMs):last?stamp:null,
      D:totals.D,G:totals.G,committed:count,losses,checkpoint:seals.get(count)?.commit.state.sha256??profile.zero,
      secondsPerPair:timer?.average!=null?timer.average/1000:speed,estimateSeconds:timer?.done?0:eta?(eta-d)/1000:null,estimateBasis:timer?'按最近最多 8 个有效段和累计每对耗时估算，计入等待及恢复开销。':null,nextCheckUtc:timer?.nextCheck?iso(timer.nextCheck):null,deadline:iso(budget.until),eta:eta?iso(eta):null,marginSeconds:eta?(budget.until-eta)/1000:null,
      nextCommit:count<1152?(Math.floor(count/24)+1)*24:null,cpuPercent:null,memoryFreeGiB:os.freemem()/2**30,
      memoryTotalGiB:os.totalmem()/2**30,gpuPercent:null,gpuUsedMiB:null,gpuTotalMiB:null,temperatureC:null,...card}}
}

// The inherited run has its own pinned issuer and a zero-step image, independent of V31.
const inheritedRun='stage0-native-256-supervision-v32'
const inheritedRoot='.runtime/ai-painter/native-stage0-formal-training/'+inheritedRun
function committedSummary(status,seals){
  if(!status||seals.size<2)return status?.summary??null
  const f=status.verification
  assert(f.path.startsWith(inheritedRoot+'/preparation/')&&/^[a-z0-9-]+\/audit\.json$/.test(f.path.slice(inheritedRoot.length+13)))
  const {windows}=JSON.parse(read(f,f.path.slice(0,-11)))
  const summary=structuredClone(status.summary)
  for(const stats of Object.values(summary.counts))stats[5]=0
  let cursor=0
  for(const {commit} of seals.values()){
    for(const row of commit.windows??[]){
      const x=windows[cursor++]
      assert(x.token===row.token&&row.step===x.step&&row.ordinal===x.ordinal)
      const groups=[x.ordinal?'extra':'主窗']
      if(x.role==='object_vegetation')groups.push('植被')
      const kind={tree:'树木',rock:'岩石',shrub:'灌木',grass_detail:'细草'}[x.kind]
      if(kind)groups.push(kind)
      if(x.slot===164&&[2,36,38].includes(x.key))groups.push('164 / '+String(x.key).padStart(3,'0'))
      for(const [field,label] of Object.entries({inside:'内侧',outside:'外侧',direct:'直接邻接',bridge:'跨带'})){
        if(x.boundary[field]>0)groups.push(label)
      }
      for(const group of groups){
        const stats=summary.counts[group]
        stats[2]++
        if(row.gradient)stats[3]++
        if(row.retained)stats[4]++
        if(row.descent)stats[5]=(stats[5]??0)+1
        assert(stats[2]<=stats[1])
      }
    }
    assert.equal(cursor,commit.windowCursor)
  }
  summary.detail='正式已提交 '+cursor+' / '+windows.length+' 个监督窗口。'
  return summary
}
function inheritedReader(){
  const key=raw('.runtime/ai-painter/machine-keys/native-stage0-supervision-v32/public-key.pem')
  assert.equal(sha(key),'771c99656b1ef7505b6c44b0e7333d11cc9575350cb461bec185f42e9a15746e')
  return file=>{
    const {body,signature}=JSON.parse(raw(inheritedRoot+'/'+file))
    assert(verify(null,Buffer.from(JSON.stringify(body)),key,Buffer.from(signature,'base64')))
    return body
  }
}

/** @param {Record<string,string> | null} [query] */
export function inheritedPainting(query=null){
  const signed=inheritedReader()
  const anchor=signed('inheritance.json').request
  assert(anchor.run===inheritedRun&&anchor.extra.sha256==='03bfec33a741cb31c4464a8aa2f2017114db87b28cc9c00fc1110dca9d3c160e')
  const dir=inheritedRoot+'/preparation/zero-reload'
  const terminal=signed('preparation/zero-reload/terminal.json')
  assert(terminal.cleanup&&terminal.id==='zero-reload')
  const zero=terminal.result.summary
  const bytes=raw(dir+'/migration.json')
  assert(sha(bytes)===zero.report)
  const report=JSON.parse(bytes)
  const frames=report.audit.filter(x=>x.sid===world)
  const full=frames.find(x=>x.size==='full')
  assert(full&&frames.length===4&&frames.every(x=>x.maxDiff===0))
  const urls={}
  function imageLink(entry,kind,version){
    const file='164-'+entry.key+'-'+entry.size+'-'+version+'.png'
    const digest=entry.files[file]
    assert(/^[a-f0-9]{64}$/.test(digest))
    urls[kind]={file,digest}
    return '/api/ai-console/training/painting?candidate=v32&pair=0&kind='+kind+'&sha='+digest
  }
  const stamp=iso(terminal.issued+terminal.clock)
  const frame={pair:0,epoch:0,checkpoint:zero.weights,at:stamp,drawnAt:stamp,
    target:imageLink(full,'target','target'),prediction:imageLink(full,'prediction','zero'),heat:'',
    mae:full.mae,objects:[],inputSha256:'b698bf3e02ecf3716aa2d680e6123d7c4ca6aaae91474272f125f8ae827c8e0b',
    local:frames.filter(x=>x.size==='local').map(x=>({id:String(x.key).padStart(3,'0'),src:imageLink(x,'hd'+x.key,'zero'),error:x.mae}))}
  const parent=imageLink(full,'parent','parent')
  if(query?.pair==='0'){
    const item=urls[query.kind]
    assert(query.pair==='0'&&Object.hasOwn(urls,query.kind)&&item.digest===query.sha)
    const png=raw(dir+'/'+item.file)
    assert(sha(png)===query.sha&&png.subarray(0,8).toString('hex')==='89504e470d0a1a0a')
    return png
  }
  const handover=signed('handover.json')
  const active=sha(raw(inheritedRoot+'/handover.json'))
  const amendment=sha(raw(inheritedRoot+'/inheritance.json'))
  assert.equal(handover.amendment.sha256,amendment)
  const permitted=new Set([active])
  if(handover.schema==='stage0-v32-handover-2'){
    assert.equal(handover.previous.path,inheritedRoot+'/handover-1.json')
    assert.equal(sha(raw(handover.previous.path)),handover.previous.sha256)
    const old=signed('handover-1.json')
    assert(old.amendment.sha256===amendment&&old.issued<=handover.issued)
    permitted.add(handover.previous.sha256)
  }
  const reports=fs.readdirSync(inheritedRoot).filter(f=>/^status-[0-9]{13}\.json$/.test(f)).sort()
  const status=reports.length?signed(reports.at(-1)):null
  if(status){
    assert(status.run===inheritedRun&&status.zero===zero.weights&&status.initFrom===report.source.step)
    assert(status.amendment===handover.amendment.sha256&&permitted.has(status.handover))
  }
  const profile={root:inheritedRoot,runId:inheritedRun,order:anchor.order.sha256,amendment,handover:active,
    zero:zero.weights,target:full.files['164-2-full-target.png'],input:frame.inputSha256,signed:path=>{
      assert(path.startsWith(inheritedRoot+'/')&&!path.includes('..')&&!path.includes('\\'))
      return signed(path.slice(inheritedRoot.length+1))
    }}
  const jobs=ledger(profile)
  if(jobs.length){
    const seals=committed(jobs,profile)
    const rendered=framesFor(jobs,seals,query,profile)
    if(query)return rendered
    const initial=JSON.parse(raw(handover.report.path))
    assert.equal(sha(raw(handover.report.path)),handover.report.sha256)
    const result=snapshotFor(jobs,seals,rendered,{...profile,first:initial.budget.first,baseline:status?.ledger??initial.budget})
    return {...result,candidate:'v32',frames:[frame,...rendered],diagnostic:{...result.diagnostic,status:'V32'},
      inheritance:{parent,step:report.source.step,summary:committedSummary(status,seals)}}
  }
  assert(!query,'frame not published')
  return {candidate:'v32',world,frames:[frame],missing:[],inheritance:{parent,step:report.source.step,summary:status?.summary??null},
    diagnostic:{status:'V32',at:stamp,detail:'已核验继承初态 · 后续 48 个位置待正式提交'},
    training:{status:!status?'监督覆盖待核实':status.summary.ready?'待训练资格核验':'覆盖未通过',at:status?iso(status.at):stamp,epoch:0,segment:0,
      dispatchSamples:0,phase:'准备',heartbeatAt:null,sample:null,sampleName:null,D:0,G:0,committed:0,losses:[],
      checkpoint:zero.weights,secondsPerPair:null,deadline:status?iso(status.until):null,eta:null,marginSeconds:null,
      cpuPercent:null,memoryFreeGiB:os.freemem()/2**30,memoryTotalGiB:os.totalmem()/2**30,
      gpuPercent:null,gpuUsedMiB:null,gpuTotalMiB:null,temperatureC:null,
      detail:status?.summary.detail??'继承来源与零步已核实，正式训练未开始。'}}
}
