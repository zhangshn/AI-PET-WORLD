import fs from 'node:fs'
import assert from 'node:assert/strict'
import {readPaintingTraining} from './native-painting-telemetry.mjs'
import {chain,checked,json,pad,policy,previousPolicy,numericPolicy,continuationPolicy,framePolicy,sha,source,storePath,verifyCommit,verifyImage,verifyObserverBinding} from '../../../scripts/lib/native-stage0-painting.mjs'

const kinds=['target','prediction','heat']
const endpoint='/api/ai-console/training/painting'
const digest=/^[a-f0-9]{64}$/
const signature=obj=>sha(Buffer.from(JSON.stringify(obj)))
const address=(pair,kind,value)=>endpoint+'?pair='+pair+'&kind='+kind+'&sha='+value
const validId=id=>{assert(digest.test(id)&&id.length===64);return id}
const basedir=(p,n)=>p.output+'/frames/'+pad(n)
const imageFile=(p,n,kind)=>kind==='target'?p.output+'/target.png':basedir(p,n)+'/'+kind+'.png'

function readBinding(p,id){
  const data=JSON.parse(checked({sha256:validId(id),path:p.output+'/binding-'+id+'.json'},p.output+'/binding-'+id+'.json'))
  assert.equal(data.contract,signature(p))
  assert.equal(data.taskId,p.taskId)
  assert.equal(data.sample,p.sample.id)
  assert.deepEqual(data.dispatch,p.dispatch)
  if(p.previous)verifyObserverBinding(p,id,data)
  return data
}

function verified(p,frames,f,verifyImages=false){
  const dir=basedir(p,f.n)
  const frame=json(dir+'/frame.json')
  const owner=validId(frame.execution)
  const prefix=p.output+'/attempts/'+pad(f.n)+'-'+owner
  const suffix=p.previous?frame.admission.path.slice(prefix.length,-'/request.json'.length):''
  if(p.previous)assert(/^-\d\d$/.test(suffix)&&Number(suffix.slice(1))>=1&&Number(suffix.slice(1))<=p.maximumJobs)
  const attempt=prefix+suffix
  const end=json(attempt+'/end.json')
  assert(end.ok)
  assert.deepEqual(JSON.parse(checked(end.commit,dir+'/frame.json')),frame)
  const request=JSON.parse(checked(frame.admission,attempt+'/request.json'))
  if(p.previous){
    assert.equal(request.job,Number(suffix.slice(1)))
    const intent=json(attempt+'/intent.json')
    assert.deepEqual(intent.request,frame.admission)
    assert.equal(intent.pair,f.pair)
    assert.equal(intent.pid,end.observation.pid)
    assert.equal(end.status,'verified')
  }
  assert.deepEqual(frame.admission,end.request)
  assert.deepEqual(frame.observation,end.observation)
  assert.equal(end.observation.code,0)
  assert.equal(end.observation.beganForward,true)
  // V1 stamped publication just after worker exit. V2 reuses the exit
  // timestamp so an interrupted publication can be replayed byte-for-byte.
  if(p.previous)assert.equal(end.observation.closedAt,frame.drawnAt)
  else assert(Date.parse(end.observation.closedAt)<=Date.parse(frame.drawnAt))
  assert.equal(request.ledger.path,p.output+'/binding-'+owner+'.json')
  assert.equal(request.ledger.sha256,owner)
  assert.equal(request.id,owner)
  assert.equal(request.pair,f.pair)
  assert.deepEqual(request.checkpoint,f.checkpoint)
  assert.deepEqual(request.seal,f.seal)
  const binding=readBinding(p,owner)
  assert.equal(binding.interpreter.sha256,json(p.dispatch.path).body.interpreter.sha256)
  if(p.numericRevision)assert.deepEqual([request.numericRevision,frame.numericRevision,binding.numericRevision],
    [p.numericRevision,p.numericRevision,p.numericRevision])
  const proof=verifyCommit(p,f,frames)
  assert.equal(frame.modelSha256,proof.generatorStateSha256)
  assert.deepEqual(frame.seal,f.seal)
  assert.deepEqual([frame.pair,frame.at,frame.epoch,frame.checkpointSha256,frame.sampleId,frame.updates,frame.generatorForwards],
    [f.pair,f.at,f.epoch,f.checkpoint.sha256,p.sample.id,0,1])
  assert.deepEqual({...frame.operands,image:p.sample.input.image},p.sample.input)
  assert.equal(frame.conditionSha256,p.sample.input.conditions)
  const fixed=json(p.output+'/input.json')
  if(p.previous)assert.deepEqual(fixed,json(previousPolicy().output+'/input.json'))
  assert.equal(fixed.sample,p.sample.id)
  assert(Number.isFinite(Date.parse(frame.drawnAt)))
  assert.equal(frame.inputSha256,fixed.input)
  assert.equal(frame.images.target.sha256,fixed.target)
  assert.deepEqual(frame.objects.map(x=>x.id),['002','036','038'])
  assert.deepEqual(frame.objects.map(x=>x.box),fixed.boxes)
  const projection={pair:f.pair,epoch:f.epoch,at:f.at,drawnAt:frame.drawnAt,checkpoint:f.checkpoint.sha256,
    mae:frame.mae,objects:frame.objects,inputSha256:frame.inputSha256,numericRevision:frame.numericRevision??'v30-original'}
  for(const kind of kinds){
    const ref=frame.images[kind]
    assert.equal(ref.path,imageFile(p,f.n,kind))
    if(verifyImages)verifyImage(checked(ref,ref.path),ref.sha256)
    projection[kind]=address(f.pair,kind,validId(ref.sha256))
  }
  return {frame,projection}
}
function snapshot(p){
  storePath(previousPolicy())
  if(p.numericRevision)storePath(continuationPolicy())
  if(fs.existsSync(p.output))storePath(p)
  return chain(p,source(p).body)
}
export function imageRequest(query){
  const {pair,kind,sha:value}=query
  return typeof pair==='string'&&String(Number(pair))===pair&&Number(pair)>0&&Number(pair)<=1152&&
    Number(pair)%24===0&&kinds.includes(kind)&&typeof value==='string'&&digest.test(value)
}
export function paintingImage(query){
  assert(imageRequest(query))
  const current=Number(query.pair)<=840?continuationPolicy():Number(query.pair)<=1080?numericPolicy():policy()
  const frames=snapshot(current)
  const f=frames[Number(query.pair)/24-1]
  assert(f)
  const p=framePolicy(current,f.pair)
  const {frame}=verified(p,frames,f)
  const ref=frame.images[query.kind]
  assert.equal(query.sha,ref.sha256)
  const bytes=checked(ref,imageFile(p,f.n,query.kind))
  verifyImage(bytes,query.sha)
  return bytes
}
const publicReason=reason=>typeof reason==='string'&&reason.length<=200&&!/[\\/\r\n]/.test(reason)?reason:null
function status(p){
  const s=json(p.output+'/status.json')
  readBinding(p,s.id)
  assert.match(s.run,/^[a-f0-9]{32}$/)
  const launch=JSON.parse(checked(s.launch,p.output+'/launches/map164-'+s.id.slice(0,24)+'-'+s.run+'/launch-receipt.json'))
  assert.equal(s.pid,launch.processId)
  const age=Date.now()-Date.parse(s.at)
  assert(Number.isFinite(age)&&age>=0)
  const stale=!['ended','failed'].includes(s.status)&&age>120000
  const info={drawing:'正在绘制第 '+s.pair+' 对',watching:'等待下一次正式提交',deferred:'为正式训练保留资源，暂缓第 '+s.pair+' 对',
    failed:'绘制进程已停止，请查看诊断记录',ended:'本次观察结束'}
  assert(Object.hasOwn(info,s.status))
  const reason=publicReason(s.reason)
  const detail=stale?'绘制心跳已过期':[...new Set([info[s.status],reason].filter(Boolean))].join(' · ')
  const nextCheckUtc=!stale&&Date.parse(s.nextCheckUtc)>=Date.parse(s.at)?s.nextCheckUtc:null
  if(p.numericRevision)assert.equal(s.numericRevision,p.numericRevision)
  return {status:stale?'stale':s.status,at:s.at,pair:s.pair,detail,nextCheckUtc,numericRevision:p.numericRevision??'v30-original'}
}

function attemptFailure(p,f){
  const dir=p.output+'/attempts'
  if(!fs.existsSync(dir))return null
  const pattern=p.previous?/^\d\d-[a-f0-9]{64}-(?:0[1-9]|[12]\d|3[0-8])$/:/^\d\d-[a-f0-9]{64}$/
  const attempts=fs.readdirSync(dir).filter(a=>a.startsWith(pad(f.n)+'-')&&pattern.test(a))
  const latest=attempts.sort((a,b)=>Number(b.slice(-2))-Number(a.slice(-2)))[0]
  if(!latest)return null
  const prefix=dir+'/'+latest+'/'
  if(!fs.existsSync(prefix+'end.json'))return '诊断尚未结算'
  const end=json(prefix+'end.json')
  const request=JSON.parse(checked(end.request,prefix+'request.json'))
  assert.deepEqual(request.seal,f.seal)
  assert.equal(request.pair,f.pair)
  if(end.ok)return '缺少已登记的预测图'
  if(end.reason?.includes('precompile already registered'))return '前向阶段失败，预编译组件重复注册'
  return publicReason(end.reason)??(end.provenBeforeForward?'前向前出现工程故障':'诊断失败，无法排除已执行前向')
}

export async function readPainting(){
  const training=await readPaintingTraining().catch(()=>null)
  const p=policy(),world=p.sample.id,frames=[],missing=[],reasons={}
  let diagnostic={status:'unavailable',detail:'绘制服务记录暂时无法核实'}
  try{
    let commits,historicalOnly=false
    try{commits=snapshot(p)}catch(error){
      if(!p.numericRevision)throw error
      // A partial or unverifiable new acceptance cannot authorize new frames.
      // Retain the last independently authenticated branch.
      commits=snapshot(p.numericRevision==='v30-numeric-r4'?numericPolicy():continuationPolicy())
      historicalOnly=true
    }
    const previous=p.numericRevision==='v30-numeric-r4'?numericPolicy():continuationPolicy()
    const active=p.numericRevision&&!fs.existsSync(p.runRoot+'/events/accepted.json')?previous:p
    if(historicalOnly)diagnostic.detail='新接续凭据尚未核验，仅显示已核验的历史画面'
    else if(!fs.existsSync(active.output+'/status.json'))diagnostic.detail='等待本次绘制服务启动'
    else try{diagnostic=status(active)}catch{/* Preserve verified frames even if the observer has stopped. */}
    for(const f of commits){
      const profile=framePolicy(p,f.pair)
      const file=basedir(profile,f.n)+'/frame.json'
      try{
        if(fs.existsSync(file)){
          frames.push(verified(profile,commits,f,true).projection)
          continue
        }
        const recycled=!fs.existsSync(f.checkpoint.path)
        if(recycled)missing.push(f.pair)
        const live=diagnostic.pair===f.pair&&['drawing','deferred'].includes(diagnostic.status)
        reasons[f.pair]=live?diagnostic.detail:attemptFailure(profile,f)??
          (recycled?'检查点已回收':profile.output!==p.output?'历史诊断未生成画面':'等待独立绘制')
      }catch{reasons[f.pair]='画面或诊断凭据未通过核验'}
    }
  }catch{diagnostic.detail='无法核验正式提交链或绘制目录'}
  return {world,training,frames,missing,reasons,diagnostic}
}
