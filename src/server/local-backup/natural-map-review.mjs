import {runtimeWorkingDirectory} from '../../../scripts/lib/runtime-working-directory.mjs'
import {rectsOverlap} from '../../world/game-map-frame/game-map-geometry.ts'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const hex=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
const text=s=>typeof s==='string'&&s.length>0&&s.length<=200
function problem(code,status){return Object.assign(Error(code),{code,status})}
function need(ok){if(!ok)throw problem('natural_map_source_unavailable',503)}
export function parseNaturalMapReview(url){
  const p=new URL(url).searchParams,keys=[...p.keys()]
  if(!keys.length)return {kind:'summary'}
  if(keys.length===1&&p.get('view')==='state')return {kind:'state'}
  if(new Set(keys).size!==keys.length||!hex(p.get('token')))throw problem('invalid_natural_map_query',400)
  const token=p.get('token')
  if(keys.length===2&&p.get('image')==='1')return {kind:'image',token}
  if(keys.length!==3||!p.has('x')||!p.has('y'))throw problem('invalid_natural_map_query',400)
  const axis=(k,max)=>{const v=p.get(k);if(!/^(0|[1-9]\d{0,3})$/.test(v)||Number(v)>=max)throw problem('invalid_natural_map_coordinate',400);return Number(v)}
  return {kind:'point',token,x:axis('x',1024),y:axis('y',768)}
}
export function safeMapSummary(frame){
  const s=frame.snapshot,d=frame.dimensions,i=frame.image
  need(hex(frame.token)&&d.width===1024&&d.height===768&&i.width===d.width&&i.height===d.height&&hex(i.sha256)&&text(s.identity.worldId))
  need([s.tick,s.stateVersion,s.eventCursor].every(n=>Number.isSafeInteger(n)&&n>=0))
  const origin=frame.renderOrigin
  need(hex(origin?.checkpointSha256)&&Number.isSafeInteger(origin.generatorForwards)&&origin.generatorForwards>0&&
    Number.isSafeInteger(origin.sourceRgbReads)&&origin.sourceRgbReads>=0)
  return {scope:'local_candidate_review',token:frame.token,worldId:s.identity.worldId,tick:s.tick,stateVersion:s.stateVersion,eventCursor:s.eventCursor,
    width:d.width,height:d.height,imageSha256:i.sha256,
    renderOrigin:{checkpointSha256:origin.checkpointSha256,generatorForwards:origin.generatorForwards,sourceRgbReads:origin.sourceRgbReads}}
}
function list(values,limit,map){need(Array.isArray(values)&&values.length<=limit);return values.map(map)}
function id(value){need(text(value));return value}
export function safeMapPoint(hit,expected){
  need(hit?.pixel?.x===expected.x&&hit.pixel.y===expected.y&&['walkable_here','blocked_by_collision','outside_walkable_region'].includes(hit.movement))
  return {pixel:{x:hit.pixel.x,y:hit.pixel.y},movement:hit.movement,onPathGround:hit.onPathGround===true,
    terrain:list(hit.terrain,64,r=>({kind:id(r.kind),sourceId:id(r.sourceId)})),
    walkableRegionIds:list(hit.walkableRegionIds,64,id),collisionRegionIds:list(hit.collisionRegionIds,128,id),
    objects:list(hit.objects,128,o=>{const f=o.footprint;need(typeof o.blocksMovement==='boolean'&&f&&[f.x,f.y,f.width,f.height].every(Number.isFinite)&&f.width>0&&f.height>0)
      return {id:id(o.objectId),kind:id(o.kind),blocksMovement:o.blocksMovement,footprint:{x:f.x,y:f.y,width:f.width,height:f.height}}})}
}
// Load source with its original Node filesystem identity (the Store verifies original paths).
// Only the fixed server module is executable. Request values never select an import or file.
function loadOriginal(filename){
  const absolute=path.join(runtimeWorkingDirectory(),'scripts','lib',filename),url=pathToFileURL(absolute)
  url.searchParams.set('revision',createHash('sha256').update(readFileSync(absolute)).digest('hex'))
  return import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url.href)
}
async function currentAudit(frame){
  const {readNaturalFrameAudit}=await loadOriginal('natural-current-frame-review.mjs')
  const report=readNaturalFrameAudit(frame)
  if(report)need(report.token===frame.token&&report.worldId===frame.snapshot.identity.worldId&&report.tick===frame.snapshot.tick&&
    report.stateVersion===frame.snapshot.stateVersion&&report.eventCursor===frame.snapshot.eventCursor&&report.releaseEligible===false)
  return report
}

// Resolve only repository-owned readers. The state view never enters the Painter path.
export async function committedMapSources(){
  const {createEvolutionInputReader,EVOLUTION_STORE}=await loadOriginal('natural-world-evolution-input.mjs')
  const {readCommittedHeadBundle}=await loadOriginal('natural-world-current-head-baseline.mjs')
  const root=runtimeWorkingDirectory(),reader=createEvolutionInputReader(root)
  function file(logical,max=256*1024){
    const bytes=reader.read(logical,max)
    return {bytes,sha256:createHash('sha256').update(bytes).digest('hex')}
  }
  return {
    current:()=>file(EVOLUTION_STORE),
    bundle:(live,key,eventSha)=>{
      need(hex(key)&&hex(eventSha))
      const marker=file(EVOLUTION_STORE+'.evolution/'+key+'.'+eventSha+'.commit.json',65536)
      return readCommittedHeadBundle(file,root,EVOLUTION_STORE,live,JSON.parse(marker.bytes).before.fileSha256)
    }
  }
}
// Coalesce overlapping reads. Retain no settled status between requests.
let weatherRead
export async function weatherServiceEvidence(){
  if(!weatherRead){
    const {Worker}=process.getBuiltinModule('node:worker_threads')
    const entry=path.join(runtimeWorkingDirectory(),'src/server/local-backup/natural-weather-snapshot.mjs')
    weatherRead=new Promise((resolve,reject)=>{
      const worker=new Worker(entry,{execArgv:[]})
      let reply=null
      worker.once('message',data=>{reply=data})
      worker.once('error',reject)
      worker.once('exit',code=>code===0&&reply?resolve(reply):reject(Error('weather_read_unavailable')))
    }).finally(()=>{weatherRead=null})
  }
  return weatherRead
}

async function objectDiagnostics(frame,objects){
  if(!objects.length)return objects
  let figures=[]
  try{
    const report=await currentAudit(frame)
    const {readObjectMorphology}=await loadOriginal('natural-object-foreground-readback.mjs')
    figures=readObjectMorphology(report,runtimeWorkingDirectory()).figures
  }catch{/* A missing or invalid diagnostic does not invalidate the current world geometry. */}
  return objects.map(object=>({...object,diagnostic:projectObjectDiagnostic(object,figures,frame.dimensions,frame.frame.objectLayer.objects)}))
}

export function projectObjectDiagnostic(object,figures,dimensions,worldObjects){
  const matches=figures.filter(row=>row?.objectId===object.id)
  const row=matches[0],f=object.footprint
  const unavailable={status:'unavailable'}
  if(matches.length!==1||row.kind!==object.kind||!['x','y','width','height'].every(k=>row.footprint?.[k]===f[k]))return unavailable
  if(!['rock','vegetation','empty','abstain'].includes(row.prediction))return unavailable
  const w=row.window
  if(!w||![w.left,w.top,w.width,w.height].every(Number.isSafeInteger)||w.width<=0||w.height<=0||
    w.left<0||w.top<0||w.left+w.width>dimensions.width||w.top+w.height>dimensions.height)return unavailable
  const cx=f.x+Math.floor(f.width/2),cy=f.y+Math.floor(f.height/2)
  if(cx<w.left||cx>=w.left+w.width||cy<w.top||cy>=w.top+w.height)return unavailable
  const crop={x:w.left,y:w.top,width:w.width,height:w.height}
  const counts=new Map()
  for(const other of worldObjects){
    if(other.sourceObjectId!==object.id && rectsOverlap(crop,other.footprint)){
      counts.set(other.kind,(counts.get(other.kind)??0)+1)
    }
  }
  const neighborFootprints=Array.from(counts,([kind,count])=>({kind,count}))
  return {status:'diagnostic_only',prediction:row.prediction,
    window:{left:w.left,top:w.top,width:w.width,height:w.height},neighborFootprints}
}
async function reviewSummary(frame){
  let report
  try{report=await currentAudit(frame)}catch{
    return {audit:{status:'unavailable',gates:[]},publication:{status:'unavailable'}}
  }
  if(!report)return {audit:null,publication:{status:'no_matching_receipt'}}
  const audit=await auditSummary(report)
  try{
    const {readNaturalFrameRefusal}=await loadOriginal('natural-frame-publication-admission.mjs')
    return {audit,publication:await readNaturalFrameRefusal(frame,report)}
  }catch(error){
    if(error.code==='natural_frame_review_unavailable'){
      return {audit:{status:'unavailable',gates:[]},publication:{status:'unavailable'}}
    }
    // Keep independent audit results visible if the registry or receipt cannot be verified.
    return {audit,publication:{status:'unavailable'}}
  }
}
async function auditSummary(report){
  try{
    const statuses=['passed','failed','not_qualified','not_applicable']
    need(statuses.includes(report.status))
    const rockGate=report.gates.find(g=>g.id==='object_recognizability' && g.status==='not_qualified')
    let rockFeedback
    if(rockGate){
      const {readObjectMorphology,describeRockReview}=await loadOriginal('natural-object-foreground-readback.mjs')
      rockFeedback=describeRockReview(readObjectMorphology(report,runtimeWorkingDirectory()))
    }
    return {status:report.status,gates:list(report.gates,64,g=>{
      need(statuses.includes(g.status))
      const data={id:id(g.id),status:g.status,summary:id(g.summary),repair:g.repair?id(g.repair):null}
      // A skipped local mask is neutral in the historical evaluator. It supplies no positive visual evidence.
      if(g.id.endsWith('_local_response') && g.measurements?.status==='not_applicable_empty_object_semantic_mask'){
        return {...data,status:'not_applicable',summary:'本区域没有对应的对象条件，未评价局部颜色或边缘。',repair:null}
      }
      if(g===rockGate && rockFeedback){
        data.summary=id(rockFeedback.summary);data.repair=id(rockFeedback.repair)
      }
      if(g.id==='style_fingerprint'){
        const m=g.measurements?.metrics;need(Number.isFinite(m?.nearestApprovedDistance)&&Number.isFinite(m?.approvedEnvelopeRadius))
        data.styleDistance={actual:m.nearestApprovedDistance,maximum:m.approvedEnvelopeRadius}
      }
      return data
    })}
  }catch{return {status:'unavailable',gates:[]}}
}
let retained=null,reading=null
export async function naturalMapReview(query){
  try{
    if(retained){
      try{await retained.assertCurrent()}catch(e){const old=retained;retained=null;if(e?.code==='stale_natural_map_snapshot'&&query.token===old?.token)throw e}
    }
    if(!retained){
      if(!reading)reading=loadOriginal('natural-current-frame-source.mjs')
        .then(m=>m.readCurrentNaturalFrameCandidate()).finally(()=>{reading=null})
      retained=await reading
    }
    const frame=retained
    if(query.token&&frame.token!==query.token)throw problem('stale_natural_map_snapshot',409)
    let result
    if(query.kind==='summary')result={...safeMapSummary(frame),...await reviewSummary(frame)}
    else if(query.kind==='point'){
      const hit=safeMapPoint(await frame.query({space:'native',x:query.x,y:query.y}),query)
      result={token:frame.token,...hit,objects:await objectDiagnostics(frame,hit.objects)}
    }
    else if(query.kind==='image'){
      const data=await frame.readImage();need(Buffer.isBuffer(data)&&data.length>0&&data.length<=4*1024*1024)
      result={bytes:data,sha256:frame.image.sha256}
    }else throw problem('invalid_natural_map_query',400)
    await frame.assertCurrent();return result
  }catch(e){
    if(e?.code==='stale_natural_map_snapshot')throw problem('stale_natural_map_snapshot',409)
    if(e?.code==='current_natural_map_candidate_missing')throw problem(query.token?'stale_natural_map_snapshot':'current_natural_map_candidate_missing',query.token?409:404)
    if(e?.status===400)throw e
    console.error('[natural-map-review] candidate integrity/read error',e)
    retained=null;throw problem('natural_map_source_unavailable',503)
  }
}
