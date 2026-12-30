import fs from 'node:fs'
import assert from 'node:assert/strict'
import {readPaintingTraining} from './native-painting-telemetry.mjs'
import {chain,checked,json,pad,policy,sha,source,storePath,verifyCommit,verifyImage} from '../../../scripts/lib/native-stage0-painting.mjs'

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
  return data
}

function verified(p,frames,f){
  const dir=basedir(p,f.n)
  const frame=json(dir+'/frame.json')
  const owner=validId(frame.execution)
  const attempt=p.output+'/attempts/'+pad(f.n)+'-'+owner
  const end=json(attempt+'/end.json')
  assert(end.ok)
  assert.deepEqual(JSON.parse(checked(end.commit,dir+'/frame.json')),frame)
  const request=JSON.parse(checked(frame.admission,attempt+'/request.json'))
  assert.deepEqual(frame.admission,end.request)
  assert.deepEqual(frame.observation,end.observation)
  assert.equal(request.ledger.sha256,owner)
  assert.equal(request.id,owner)
  assert.equal(request.pair,f.pair)
  assert.deepEqual(request.checkpoint,f.checkpoint)
  assert.deepEqual(request.seal,f.seal)
  const binding=readBinding(p,owner)
  assert.equal(binding.interpreter.sha256,json(p.dispatch.path).body.interpreter.sha256)
  const proof=verifyCommit(p,f,frames)
  assert.equal(frame.modelSha256,proof.generatorStateSha256)
  assert.deepEqual(frame.seal,f.seal)
  assert.deepEqual([frame.pair,frame.at,frame.epoch,frame.checkpointSha256,frame.sampleId,frame.updates,frame.generatorForwards],
    [f.pair,f.at,f.epoch,f.checkpoint.sha256,p.sample.id,0,1])
  assert.deepEqual({...frame.operands,image:p.sample.input.image},p.sample.input)
  assert.equal(frame.conditionSha256,p.sample.input.conditions)
  const fixed=json(p.output+'/input.json')
  assert.equal(frame.inputSha256,fixed.input)
  assert.equal(frame.images.target.sha256,fixed.target)
  assert.deepEqual(frame.objects.map(x=>x.id),['002','036','038'])
  assert.deepEqual(frame.objects.map(x=>x.box),fixed.boxes)
  const projection={pair:f.pair,epoch:f.epoch,at:f.at,drawnAt:frame.drawnAt,checkpoint:f.checkpoint.sha256,
    mae:frame.mae,objects:frame.objects,inputSha256:frame.inputSha256}
  for(const kind of kinds){
    const ref=frame.images[kind]
    assert.equal(ref.path,imageFile(p,f.n,kind))
    projection[kind]=address(f.pair,kind,validId(ref.sha256))
  }
  return {frame,projection}
}
function snapshot(p){
  storePath(p)
  return chain(p,source(p).body)
}
export function imageRequest(query){
  const {pair,kind,sha:value}=query
  return typeof pair==='string'&&String(Number(pair))===pair&&Number(pair)>0&&Number(pair)<=1152&&
    Number(pair)%24===0&&kinds.includes(kind)&&typeof value==='string'&&digest.test(value)
}
export function paintingImage(query){
  assert(imageRequest(query))
  const p=policy(),frames=snapshot(p)
  const f=frames[Number(query.pair)/24-1]
  assert(f)
  const {frame}=verified(p,frames,f)
  const ref=frame.images[query.kind]
  assert.equal(query.sha,ref.sha256)
  const bytes=checked(ref,imageFile(p,f.n,query.kind))
  verifyImage(bytes,query.sha)
  return bytes
}
function status(p,failed,invalid){
  const s=json(p.output+'/status.json')
  readBinding(p,s.id)
  const launch=JSON.parse(checked(s.launch,p.output+'/launches/map164-'+s.id.slice(0,24)+'/launch-receipt.json'))
  assert.equal(s.pid,launch.processId)
  const stale=!['ended','failed'].includes(s.status)&&Date.now()-Date.parse(s.at)>120000
  const info={drawing:'正在绘制第 '+s.pair+' 对',watching:'等待下一次正式提交',deferred:'为正式训练保留资源，暂缓第 '+s.pair+' 对',
    failed:'绘制进程已停止，请查看诊断记录',ended:'本次观察结束'}
  const detail=[stale?'绘制心跳已过期':info[s.status]??'状态未知']
  if(failed.length)detail.push('未成图 '+failed.join('、')+' 对')
  if(invalid.length)detail.push('证据异常 '+invalid.join('、')+' 对')
  return {status:stale?'stale':s.status,at:s.at,detail:detail.join(' · ')}
}

export async function readPainting(){
  const training=await readPaintingTraining().catch(()=>null)
  const p=policy(),world=p.sample.id,frames=[],missing=[],failed=[],invalid=[]
  let diagnostic={status:'unavailable',detail:'绘制记录暂时无法核实'}
  try{
    const commits=snapshot(p)
    const attempts=fs.readdirSync(p.output+'/attempts')
    for(const f of commits){
      const file=basedir(p,f.n)+'/frame.json'
      try{
        if(fs.existsSync(file)){
          frames.push(verified(p,commits,f).projection)
          continue
        }
        if(!fs.existsSync(f.checkpoint.path))missing.push(f.pair)
        if(attempts.some(a=>{
          if(!a.startsWith(pad(f.n)+'-')||!digest.test(a.slice(3)))return false
          const path=p.output+'/attempts/'+a+'/end.json'
          return fs.existsSync(path)&&!json(path).ok
        }))failed.push(f.pair)
      }catch{invalid.push(f.pair)}
    }
    diagnostic=status(p,failed,invalid)
  }catch{/* Training remains independently readable. */}
  return {world,training,frames,missing,diagnostic}
}
