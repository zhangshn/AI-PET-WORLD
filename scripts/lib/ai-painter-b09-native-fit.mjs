// Fixed single-map study within the learning capacity controller. No Stage0 lease or model promotion.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {deflateSync} from 'node:zlib'
import {createHash,randomUUID,sign,verify as verifySignature} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import os from 'node:os'
import {preparePairedOutput,preparedOutput,receivePairedOutput,stageChannel,phaseEnvironment} from './ai-painter-paired-output.mjs'
import {runOwnedWorker} from './ai-painter-owned-worker-v1.mjs'
import {checkedOwner} from './native-stage0-qualification.mjs'
import {workerEntryForecast} from './native-stage0-formal-review.mjs'
import {readCurrentExecutionRegistry,advanceCurrentExecutionRegistry} from '../../src/server/ai-painter-current-execution-registry.mjs'
import {publishFileAtomic} from './atomic-file-publication.mjs'

export const id='b09-native-164-v1'
const controller='scripts/run-ai-painter-learning-capacity-experiment.mjs'
const worker='ml/ai-painter/scripts/painter_b09_native_164.py'
const policy='data/ai-painter/system-governance/ai-painter-b09-native-164-v1.json'
const target='mvp64-slot164-objects-v5-20261020',held='ai-cold-start-v7-v7-capacity-slot-157-grassland-forest-transition-v2'
const gpu='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
const dir='.runtime/ai-painter/learning-capacity-experiments/'+id,root=process.cwd()
const read=p=>JSON.parse(fs.readFileSync(p))
const sha=b=>createHash('sha256').update(b).digest('hex')
const utc=()=>new Date().toISOString()
// A full executable and several checkpoints are checked on every heartbeat.
// Hash the same bytes without keeping whole binaries in the controller heap.
const digestBuffer=Buffer.allocUnsafe(256*1024)
export function fileDigest(p){
  const fd=fs.openSync(p,'r')
  try{
    const before=fs.fstatSync(fd),hash=createHash('sha256')
    let total=0,count
    while((count=fs.readSync(fd,digestBuffer,0,digestBuffer.length,null))!==0){
      total+=count
      hash.update(digestBuffer.subarray(0,count))
    }
    const after=fs.fstatSync(fd)
    assert(total===before.size&&total===after.size&&before.mtimeMs===after.mtimeMs,'file changed during verification')
    return hash.digest('hex')
  }finally{fs.closeSync(fd)}
}
function ref(p){
  const s=fs.lstatSync(p)
  assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1,p)
  return {path:p,sha256:fileDigest(p),bytes:s.size}
}
function verify(b){
  const x=ref(b.path)
  assert(x.sha256===b.sha256&&(b.bytes===undefined||b.bytes===x.bytes),'changed binding '+b.path)
  return b
}
const json=p=>read(typeof p==='string'?p:verify(p).path)

export function installation(){
  const b=read(policy)
  assert.equal(b.runId,id)
  assert.equal(b.taskId,'WORLD-BASELINE-001')
  assert.equal(b.budget,50)
  assert.deepEqual(b.observations,[0,1,5,10,25,50])
  assert.equal(b.target,target)
  assert.equal(b.held,held)
  assert.equal(b.retries,0)
  assert.deepEqual(b.order,Array(50).fill(target))
  return checkLineage(b)
}

export function checkLineage(b,readers=[]){
  const v=json(b.programBase),m=json(v.base)
  assert.equal(v.base.sha256,'a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d')
  assert.equal(v.candidate,m.runId)
  const files=[...m.programs.map(t=>v.changes.find(y=>y.before.path===t.path)?.after??t),...v.dependencies]
  for(const {before,after} of readers){
    const row=files.find(x=>x.path===before.path)
    assert(row&&row.sha256===before.sha256&&before.path===after.path,'reader predecessor')
    files[files.indexOf(row)]=after
  }
  for(const x of [...files,
    m.service.interpreter,m.sourceRelease,m.sourceOperands,m.trainMembership,...b.programs,...Object.values(b.inputs)])verify(x)
  assert.equal(ref(process.execPath).sha256,b.nodeSha256)
  const slots=json(m.trainMembership).sampleIds
  assert(slots.length===48&&new Set(slots).size===48&&slots.includes(target)&&slots.includes(held))
  const entry=read('data/ai-painter/system-governance/ai-painter-current-entrypoint-registry-v1.json')
  assert(entry.currentEntrypoints.some(e=>e.entryFile===controller))
  return {b,m}
}

// Only the compiler's original rasterization and distance operators run. No publication,
// world mutation or channel patching. Both the source digest and 23 reconstructed planes must match.
function conditionCompiler(b){
  const identity=json(b.inputs.conditions)
  const geo=json(identity.blueprint).geometry
  const task=json(identity.task)
  for(const [key,val] of Object.entries(task.spatialLayers))assert.deepEqual(geo[key],val)
  const order=json(identity.pack).channels.map(x=>x.id)
  const compiler=fs.readFileSync(verify(identity.compiler).path,'utf8').split(/\r?\n/)
  const section=(i,j)=>compiler.slice(i-1,j).join('\n')+'\n'
  const render=new vm.Script(section(475,587)+section(609,616)+section(641,644)+
    'const width=1024,height=768, {terrainRegions,walkableRegions,objectFootprints,collisionRegions}=geo\n'+
    section(168,187)+section(231,237)+
    "binaryMasks.set('focal_area',Buffer.alloc(width*height))\n"+
    "binaryMasks.set('object_instance',rasterizeInstances(objectFootprints,width,height))\n"+
    "for(const a of ['x','y'])binaryMasks.set('coordinate_'+a,coordinateChannel(width,height,a))\n"+
    "for(const [id,m] of distanceSources)binaryMasks.set(id,signedDistanceChannel(m,width,height,96))\n"+
    "binaryMasks.set('moisture_proximity',proximityChannel(binaryMasks.get('terrain_water'),width,height,160))\n"+
    'Buffer.concat(order.map(k=>binaryMasks.get(k)))')
  const source=json(identity.pack).objectInstanceTable
  return {identity,geo,order,source,render}
}

// Compile an additive observation in isolation. No model call, package mutation or lease.
const conditionSource={
  path:'data/ai-painter/system-governance/ai-painter-spatial-164-v1.json',
  sha256:'311016dc70c6107ddd4ae8ba5c162c17f2e7e8490575df598e6784d03e43084e',bytes:33730,
}

function inZone(polygon,x,y){
  let inside=false
  for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
    const a=polygon[j],b=polygon[i]
    if((a.y>y)!==(b.y>y)&&x<a.x+(y-a.y)*(b.x-a.x)/(b.y-a.y))inside=!inside
  }
  return inside
}

function validateExtent({x,y,width,height}){
  assert([x,y,width,height].every(Number.isSafeInteger)&&width>=4&&height>=4&&x>0&&y>0&&
    x+width<1024&&y+height<768,'creation footprint')
}

const rectangle=({x,y,width:w,height:h})=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
export function creationGeometry(geo,request,window){
  assert.deepEqual(Object.keys(request).sort(),['sourceId','x','y'])
  const {sourceId,x,y}=request
  assert.equal(typeof sourceId,'string')
  const objects=geo.objectFootprints
  assert(objects.length>0&&objects.length<254&&new Set(objects.map(o=>o.objectId)).size===objects.length)
  const prototype=objects.find(o=>o.objectId===sourceId)
  assert(prototype&&prototype.blocksMovement===true&&['rock','tree'].includes(prototype.kind),'unsupported creation prototype')
  const instances=sourceId.match(/^(.+:object:)\d{3}$/)
  assert(instances,'creation world')
  const objectId=instances[1]+String(objects.length+1).padStart(3,'0')
  assert(!objects.some(o=>o.objectId===objectId),'creation identity collision')
  const f=prototype.footprint,footprint={...f,x,y}
  validateExtent(footprint)
  const dx=x-f.x,dy=y-f.y
  assert((dx!==0||dy!==0)&&dx%4===0&&dy%4===0,'creation requires a distinct aligned position')
  const zones=geo.compositionArchitecture.objectPlacementZones.filter(z=>z.zoneId===prototype.compositionZoneId)
  assert(zones.length===1&&zones[0].kinds.includes(prototype.kind)&&zones[0].ecologyRole===prototype.ecologyRole,
    'creation ecology')
  const {width:w,height:h}=f
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
    assert(inZone(zones[0].polygon,i+.5,j+.5),'creation outside ecology')
  }
  // Separate by an empty cell so adding a rectangle cannot merge two interiors.
  for(const {footprint:g} of objects)assert(g.x+g.width<x||x+w<g.x||g.y+g.height<y||y+h<g.y,'creation overlaps an existing instance')
  const collisions=geo.collisionRegions
  const source=collisions.filter(c=>c.sourceId===sourceId+'-collision')
  assert.equal(source.length,1,'creation prototype collision')
  assert.deepEqual(source[0].polygon,rectangle(f))
  const collision={sourceId:objectId+'-collision',polygon:rectangle(footprint)}
  assert(!collisions.some(c=>c.sourceId===collision.sourceId),'creation collision identity')
  assert(Array.isArray(window)&&window.length===2&&window.every(Number.isSafeInteger))
  const left=window[0]+dx,top=window[1]+dy
  assert(left%4===0&&top%4===0&&left>=0&&top>=0&&left+128<=1024&&top+128<=768&&
    x>=left+12&&x+w<=left+116&&y>=top+12&&y+h<=top+116,'creation observation window')
  const entry={...structuredClone(prototype),objectId,footprint,source:'research_observation_only'}
  const copy=structuredClone(geo)
  copy.objectFootprints.push(entry)
  copy.collisionRegions.push(collision)
  return {copy,entry,collision,region:[left,top,128,128]}
}

// Independently check the compiler's 8-neighbour distance to a disjoint rectangle.
function addedDistance(x,y,w,h){
  const dx=Math.max(-x,0,x-w+1),dy=Math.max(-y,0,y-h+1)
  const signed=dx||dy?-(Math.max(dx,dy)+(Math.SQRT2-1)*Math.min(dx,dy)):Math.min(x+1,w-x,y+1,h-y)
  return Math.round(128+Math.max(-96,Math.min(96,signed))/96*127)
}

export function verifyCreationPlanes(before,after,order,entry,value){
  const count=1024*768,{footprint:f,kind}=entry
  validateExtent(f)
  assert(['tree','rock'].includes(kind)&&Number.isSafeInteger(value)&&value>1&&value<=254)
  assert(Buffer.isBuffer(before)&&Buffer.isBuffer(after)&&before.length===23*count&&after.length===before.length)
  assert(order.length===23&&new Set(order).size===23)
  const plane=(data,k)=>{
    const n=order.indexOf(k)
    assert(n>=0,'missing '+k)
    return data.subarray(n*count,(n+1)*count)
  }
  const role='object_'+kind,dist='signed_distance_object_ground'
  const changed=['collision','object_footprints',role,'object_instance',dist]
  const report={}
  for(const k of order)if(!changed.includes(k))assert(plane(before,k).equals(plane(after,k)),'creation changed '+k)
  for(const k of ['terrain_grass','terrain_water','terrain_path_ground','terrain_shoreline','terrain_natural_boundary',
    'terrain_mud_patch','terrain_tall_grass','walkable','collision','object_footprints','object_tree','object_rock',
    'object_vegetation','focal_area','object_instance']){
    const old=plane(before,k),expected=k==='terrain_grass'?255:0
    for(let y=f.y;y<f.y+f.height;y++){
      const start=y*1024+f.x
      assert(old.subarray(start,start+f.width).every(v=>v===expected),'creation site is not clear: '+k)
    }
  }
  for(const k of changed){
    const old=plane(before,k),actual=plane(after,k),expected=Buffer.from(old)
    if(k===dist){
      for(let j=Math.max(0,f.y-96);j<Math.min(768,f.y+f.height+96);j++){
        for(let i=Math.max(0,f.x-96);i<Math.min(1024,f.x+f.width+96);i++){
          const at=j*1024+i,d=addedDistance(i-f.x,j-f.y,f.width,f.height)
          expected[at]=d>128?d:Math.max(d,old[at])
        }
      }
    }else for(let j=f.y;j<f.y+f.height;j++){
      const start=j*1024+f.x
      expected.fill(k==='object_instance'?value:255,start,start+f.width)
    }
    assert(expected.equals(actual)&&!old.equals(actual),'creation raster mismatch: '+k)
    report[k]={original:sha(old),created:sha(actual)}
  }
  return report
}

// Keep the registered primary view. Cover both grids including possible tree air,
// even if occupation later cuts the writable support down. Only interior pixels count.
export function creationWindows(entry,region){
  const {x,y,width:w,height:h}=entry.footprint
  validateExtent(entry.footprint)
  assert(['tree','rock'].includes(entry.kind))
  const radius=entry.kind==='tree'?32:16
  const crown=entry.kind==='tree'?y+h/2-Math.min(120,h/2+5*w/2):y
  const floor=n=>Math.floor(n/4)*4,ceil=n=>Math.ceil(n/4)*4
  const bounds=[floor(x-radius-2),floor(Math.min(y-radius-2,crown)),ceil(x+w+radius+2),ceil(y+h+radius+2)]
  const [left,top,right,bottom]=bounds
  assert(left>=12&&top>=12&&right<=1012&&bottom<=756,'creation lacks complete support context')
  const [u,v]=region
  assert.deepEqual(region,[u,v,128,128])
  assert([u,v].every(n=>Number.isSafeInteger(n)&&n%4===0&&n>=0)&&u<=896&&v<=640,'invalid observation origin')
  const starts=(min,max,primary)=>{
    if(min>=primary+12&&max<=primary+116)return [primary]
    const out=[min-12]
    while(out.at(-1)+116<max)out.push(Math.min(max-116,out.at(-1)+104))
    return out
  }
  const windows=[[...region]]
  for(const x0 of starts(left,right,u))for(const y0 of starts(top,bottom,v)){
    if(x0!==u||y0!==v)windows.push([x0,y0,128,128])
  }
  return {bounds,halo:12,windows}
}

export function creationObservation(request){
  const b=json(conditionSource)
  const {identity,geo,order,source,render}=conditionCompiler(b)
  assert.equal(identity.sample,target)
  json(identity.facts)
  const key=request.sourceId.split(':').at(-1)
  assert(b.fit.includes(key),'unbound creation prototype')
  const {copy,entry,collision,region}=creationGeometry(geo,request,b.windows[key])
  const table=copy.objectFootprints.map(({objectId,kind,footprint,blocksMovement},i)=>
    ({value:i+1,objectId,kind,footprint,blocksMovement}))
  assert.deepEqual(table.slice(0,-1),source)
  const run=g=>render.runInNewContext({geo:g,order,Buffer},{timeout:30000})
  const original=run(geo)
  assert.equal(sha(original),identity.fullA)
  const raw=run(copy),digest=sha(raw)
  const planes=verifyCreationPlanes(original,raw,order,entry,table.length)
  const scope={schema:'new-instance-observation-v1',sample:identity.sample,conditions:b.inputs.conditions.sha256,
    compiler:identity.compiler.sha256,original:identity.fullA,sourceId:request.sourceId,entry,collision,region,table,digest}
  const binding=sha(JSON.stringify(scope)),coverage=creationWindows(entry,region)
  return {observationOnly:true,scope,binding,planes,bytes:deflateSync(raw),coverage,
    coverageBinding:sha(JSON.stringify({binding,coverage}))}
}

export function conditions(b,{renumber=false,category=false}={}){
  const {identity,geo,order,source,render}=conditionCompiler(b)
  return ['original','remove002','move002','size002','remove036','remove038',...(renumber?['renumber']:[]),...(category?['type002']:[])].map(key=>{
    const g=structuredClone(geo)
    if(key==='renumber')g.objectFootprints.reverse()
    else if(key!=='original'){
      const i=Number(key.slice(-3))-1,o=g.objectFootprints[i],cid=o.objectId+'-collision'
      assert(o.objectId.endsWith(':'+key.slice(-3))&&o.blocksMovement)
      const collisions=g.collisionRegions.filter(r=>r.sourceId===cid)
      assert.equal(collisions.length,1)
      if(key==='type002'){
        assert(category&&o.kind==='tree'&&g.objectFootprints.some(x=>x.kind==='rock'&&x.blocksMovement))
        o.kind='rock'
      }else if(key.startsWith('remove')){
        g.objectFootprints.splice(i,1)
        g.collisionRegions=g.collisionRegions.filter(r=>r.sourceId!==cid)
      }else{
        if(key==='move002')o.footprint.x+=40
        else Object.assign(o.footprint,{x:199,y:152,width:23,height:14})
        const {x,y,width:w,height:h}=o.footprint
        assert(x>=0&&x+w<=1024&&y>=0&&y+h<=768&&g.objectFootprints.every(({footprint:f},k)=>
          k===i||f.x+f.width<=x||x+w<=f.x||f.y+f.height<=y||y+h<=f.y))
        collisions[0].polygon=[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
      }
    }
    const table=g.objectFootprints.map(({objectId,kind,footprint,blocksMovement},i)=>({value:i+1,objectId,kind,footprint,blocksMovement}))
    const raw=render.runInNewContext({geo:g,order,Buffer},{timeout:30000})
    assert.equal(raw.length,23*1024*768)
    if(key==='original'){assert.deepEqual(table,source);assert.equal(sha(raw),identity.fullA)}
    if(key==='remove002')assert.equal(sha(raw),identity.fullB)
    return {key,table,digest:sha(raw),bytes:deflateSync(raw)}
  })
}

export function entryResources(m){
  const forecast=workerEntryForecast(m.workerEntry,{json,verified:verify},os.freemem())
  const disk=fs.statfsSync(root)
  const query=arg=>execFileSync('nvidia-smi.exe',['--id='+gpu,arg,'--format=csv,noheader,nounits'],{timeout:6000,windowsHide:true,encoding:'utf8'}).trim()
  const card=query('--query-gpu=uuid,memory.total,memory.used,memory.free,temperature.gpu').split(',').map(x=>x.trim())
  const other=query('--query-compute-apps=pid,process_name,used_gpu_memory')
  assert(!forecast.projectedShortfallBytes&&disk.bavail*disk.bsize>=2**31,'forecast/disk')
  assert(card[0]===gpu&&(+card[2]+3072)*10<=7*card[1]&&+card[3]>=5120&&+card[2]+Number(card[3])<=Number(card[1])+1&&+card[4]<85,'card')
  assert(!/(python|torchrun|training)/i.test(other),'another accelerator worker')
  for(const key of ['active.json','reboot-recovery.claim.json'])assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/'+key),'occupied')
  return {forecast,diskFreeBytes:disk.bavail*disk.bsize,ram:os.totalmem(),card,other,at:utc()}
}
function resultCounts(){
  const counts={D:0,G:0},unknown=[]
  for(let step=1;step<=50;step++)for(const key of ['D','G']){
    const p=dir+'/'+(step<=25?'first':'last')+'/'+step+'-'+key
    if(fs.existsSync(p+'-confirmed.json')){
      const row=read(p+'-confirmed.json')
      assert.deepEqual(row.intent,ref(p+'-intent.json'))
      assert(row.step===step&&row.key===key&&row.runId===id&&step===counts[key]+1)
      counts[key]++
    }else if(fs.existsSync(p+'-intent.json'))unknown.push(key)
  }
  for(const k of unknown)counts[k]=null
  return counts
}
const observation=dir+'/observation.json'
function project(write,record,evidence){
  const source=fs.existsSync(observation)?read(observation):{schema:'ai-painter-research-observation-v1',taskId:'WORLD-BASELINE-001',records:[]}
  const rows=source.records.filter(r=>r.kind!==record.kind)
  let terminal=null
  if(evidence){
    const p=dir+'/'+record.runId+'.json'
    const doc={schema:'ai-painter-research-record-v1',taskId:source.taskId,record,evidence:evidence.map(p=>ref(p)).map(({path,sha256})=>({path,sha256}))}
    if(!fs.existsSync(p))write(p,doc)
    assert.deepEqual(read(p),doc)
    terminal={path:p,sha256:ref(p).sha256}
  }
  write(observation,{...source,records:[...rows,{...record,terminal}]},true)
}
function summarize(b,start,phase,status){
  const data=dir+'/progress.json',p=fs.existsSync(data)?read(data):{},counts=resultCounts()
  const images=b.observations.map(k=>[k,dir+'/images/fit-'+k+'.png']).filter(([,v])=>fs.existsSync(v)).map(([k,path])=>({path,sha256:ref(path).sha256,label:'164 · '+k}))
  return {kind:'research',runId:id,modelVersion:b.model,dataIdentity:target,startedAtUtc:start.utc,
    elapsedSeconds:(performance.now()-start.ms)/1000,updatedAtUtc:utc(),updates:counts.G,budget:b.budget,phase,status,
    loss:p.loss??{},metrics:{...p.metrics,...counts},resources:p.resources??{},images,errorCode:status==='failed_closed'?'B09_FAILED_CLOSED':null}
}
function archive(write){
  for(const [kind,runId] of [['offline_diagnostic','b09-offline-164-v1'],['historical_failure_review','b09-history-164-v1']]){
    const prefix='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/b09-learning-20261220-093615/'
    const file=prefix+runId+'.json',data=read(file),record=data.record
    assert(record.kind===kind&&record.runId===runId&&record.updates===0&&record.budget===0&&data.evidence.length>0)
    for(const b of data.evidence){
      assert(b.path.startsWith(prefix)&&!b.path.includes('..')&&!b.path.includes('\\'))
      verify(b)
    }
    project(write,record,[file,...data.evidence.map(x=>x.path)])
  }
}
export async function nativeFit(mode,{processIdentity,write,bind}){
  if(mode==='b09-read'){console.log(JSON.stringify(read(observation)));return}
  if(mode==='b09-archive'){archive(write);return}
  return managedStudy(mode,{processIdentity,write,bind},{id,dir,worker,policy,installation})
}

// Only consume stages that both installation and the signed schedule declare.
const supervisedRevision='WORLD-BASELINE-001/M02/1644-D'
const continuousRevisions=['WORLD-BASELINE-001/M02/1642-C',supervisedRevision]

// Match runOwnedWorker's 500 ms poll, 1000 ms cleanup and 250 ms
// retained-handle escalation. These are deadlines, not latency estimates.
export function supervisedWindow(){
  return {mode:'supervised_cancel_no_partial_commit',requestBeforeMs:1500,
    jobStopBeforeMs:1000,escalateBeforeMs:250,confirm:'closed_empty_job_guard_released'}
}

export function supervisedDeadline(window,deadlineUtc,now){
  assert.deepEqual(window,supervisedWindow())
  const end=Date.parse(deadlineUtc)
  assert(Number.isSafeInteger(now)&&end-now>window.requestBeforeMs&&end-now<=840000,'no cancellation window')
  return {request:end-window.requestBeforeMs,jobStop:end-window.jobStopBeforeMs,
    escalate:end-window.escalateBeforeMs,confirm:end}
}

export function independentStages(segments,stages,plan){
  assert(Array.isArray(segments)&&[1,2].includes(segments.length))
  if(plan?.runId==='independence-164-v9'&&continuousRevisions.includes(plan.storageContract?.revision)){
    assert.deepEqual(segments,plan.segments)
    assert(segments.length===2&&Array.from(segments).every(Number.isSafeInteger)&&
      segments[0]>=2&&segments[1]>0&&segments[0]+segments[1]<=97)
  }else assert(segments.length===1&&segments[0]===0||
    Array.from(segments).every(n=>Number.isInteger(n)&&n>0&&n<=10))
  const expected=['first','last'].slice(0,segments.length)
  assert.deepEqual(stages,expected)
  return expected
}

// Called only after an independent study has already failed. No callback may launch a worker.
export async function finishFailedResearch(primary,records){
  for(const [artifact,save] of Object.entries(records)){
    try{
      await save()
    }catch(secondary){
      // A completed close rethrows the worker failure by design.
      if(secondary===primary)continue
      const kind=secondary instanceof assert.AssertionError?'AssertionError':
        secondary instanceof TypeError?'TypeError':secondary instanceof RangeError?'RangeError':
        secondary instanceof SyntaxError?'SyntaxError':'Error'
      const note='Research evidence unavailable: '+artifact+' ('+kind+')'
      try{
        primary.evidenceWriteErrors??=[]
        primary.evidenceWriteErrors.push({artifact,kind})
        primary.stack=(primary.stack??String(primary))+'\n'+note
      }catch{
        // A frozen error must still leave the controller with its original identity.
        console.error(note)
      }
    }
  }
  throw primary
}

export async function dispatchWithReceipts(run,write,location,recordTime){
  let result
  try{
    result=await run()
  }catch(error){
    const report=()=>write(location+'/error.json',{message:error.message,
      receipt:error.ownedReceipt??null,stderr:error.stderr??null,stdout:error.stdout??null})
    if(recordTime)return finishFailedResearch(error,{'error.json':report,'elapsed.json':recordTime})
    await report()
    throw error
  }
  if(recordTime)await recordTime()
  return result
}

// CPU acceptance has a separate durable anchor. A missing directory, interrupted
// publication or a renamed policy cannot make the exclusive slot reusable.
export function pairedAdmissionReceipt(anchor,body,publicKey,privateKey=null){
  const {runId,previous,policy,program,slot}=body
  assert(['measurement','ordinary'].includes(slot))
  assert([previous,policy,program].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))
  if(body.scope==='WORLD-BASELINE-001/M02/1650-G/cpu'){
    assert(!body.fixture&&body.stage==='cpu_only'&&body.gpu===false&&body.updates===0)
    assert.equal(anchor.split('/').at(-1),'prepare-'+body.executionId+'.json')
  }else assert.equal(body.scope,'WORLD-BASELINE-001/M02/1634-B')
  assert.equal(body.fixture,runId.startsWith('fixture-paired-'))
  if(!body.fixture){
    assert.equal(runId,slot==='measurement'?'independence-164-timing-v1':'independence-164-v9')
    assert.equal(body.parent,'02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c')
  }
  const content=(nonce,at)=>Buffer.from(JSON.stringify({body,nonce,at}))
  if(privateKey&&!(body.executionId&&fs.existsSync(anchor))){
    const nonce=randomUUID(),at=utc()
    const signature=sign(null,content(nonce,at),privateKey)
    assert(verifySignature(null,content(nonce,at),publicKey,signature))
    fs.writeFileSync(anchor,JSON.stringify({body,nonce,at,signature:signature.toString('base64')}),
      {flag:'wx',flush:true,mode:0o600})
  }
  const pin=ref(anchor)
  const receipt=read(anchor)
  assert.deepEqual(receipt.body,body,'crossed admission')
  assert(verifySignature(null,content(receipt.nonce,receipt.at),publicKey,Buffer.from(receipt.signature,'base64')),
    'untrusted admission')
  assert.deepEqual(ref(anchor),pin)
  return pin
}

export function spatialEntryRequirement(forecast,comparison=true,name='first'){
  const {availableBytes,minimumBytes,observedDropBytes}=forecast
  assert([availableBytes,minimumBytes,observedDropBytes].every(n=>Number.isSafeInteger(n)&&n>=0))
  const demand=!comparison&&name==='reload'?1024**3:2764365824
  const minimumAvailableBytes=minimumBytes+Math.max(observedDropBytes,demand)
  assert(Number.isSafeInteger(minimumAvailableBytes))
  return {demand,projectedFree:availableBytes-demand,minimumAvailableBytes,
    shortfallBytes:Math.max(0,minimumAvailableBytes-availableBytes)}
}

// A registry event carries status. A file pin instead carries byte length.
export function verifyCompletedTerminal(event,pin){
  assert(Number.isSafeInteger(pin.bytes)&&pin.bytes>0)
  assert.deepEqual(event,{path:pin.path,sha256:pin.sha256,status:'completed'})
  const end=json(pin)
  assert(end.executionState==='completed'&&end.cleanup===true)
  return end
}
export function pairedStudyPredecessor(previous,plan){
  const pairedId='independence-164-v9',calibrationId='independence-164-calibration-v1'
  const extension1625='WORLD-BASELINE-001/M02/1625-A'
  const parent='02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c'
  const {registry,registrySha256}=previous
  assert.equal(registrySha256,plan.predecessorRegistry)
  assert.equal(registry.activeExecution,null)
  const timingId='independence-164-timing-v1',extension1634='WORLD-BASELINE-001/M02/1634-B'
  if(![pairedId,calibrationId,timingId].includes(plan.runId)){
    assert.equal(registry.runId,'independence-164-v6')
    return
  }
  const revised=[extension1634,...continuousRevisions].includes(plan.storageContract.revision)
  if(plan.runId===timingId)assert(revised&&plan.storageContract.calibration>0)
  if(!revised||plan.runId===calibrationId)assert.equal(plan.storageContract.revision,extension1625)
  assert.equal(plan.inputs.precedingTerminal.path,'.runtime/ai-painter/learning-capacity-experiments/independence-164-v8/terminal.json')
  assert.equal(plan.inputs.parentCheckpoint.path,'.runtime/ai-painter/learning-capacity-experiments/spatial-164-v1/B/research.pt')
  assert(Number.isSafeInteger(plan.storageContract.calibration)&&plan.storageContract.calibration>=0)
  if(plan.runId===calibrationId)assert(plan.storageContract.calibration>0)
  assert.equal(plan.inputs.precedingTerminal.sha256,'628c86ea5f5aaf9cd7aaebad7ab543cfed889b917beea66f3067dbcdd8f9156c')
  assert.equal(plan.inputs.parentCheckpoint.sha256,parent)
  if(plan.runId===timingId&&plan.inputs.updateAuthorization){
    assert.equal(registry.executionState,'failed_closed')
    assert.equal(registry.runId,timingId)
    assert.equal(plan.recovery.kind,'engineering')
    assert.notEqual(plan.executionId,registry.packageId)
    const bill=json(plan.recovery.balance).body
    assert(bill.cleanup&&!bill.timingQualified&&bill.executionId===registry.packageId)
    assert.equal(bill.registry.sha256,registrySha256)
    assert.equal(bill.terminal.sha256,registry.terminalEvidence.sha256)
    assert.equal(bill.terminal.path,registry.terminalEvidence.path)
    assert.equal(json(bill.terminal).executionState,'failed_closed')
    return
  }
  if(plan.runId===pairedId&&plan.recovery?.interruption){
    assert.equal(registry.executionState,'failed_closed')
    const verdict=json(plan.recovery.interruption).body
    assert(verdict.executionId===registry.packageId&&verdict.runId===pairedId&&verdict.cleanup)
    assert.equal(verdict.registry.sha256,registrySha256)
    assert.deepEqual(verdict.source,plan.recovery.balance)
    assert.deepEqual(registry.terminalEvidence,{path:verdict.terminal.path,sha256:verdict.terminal.sha256,status:'failed_closed'})
    assert.equal(json(verdict.terminal).executionState,'failed_closed')
    assert(!verdict.charge.actual.locked&&verdict.charge.actual.uncertain.length===0)
  }else if(plan.runId===pairedId&&(plan.recovery?.fromFirst||plan.recovery?.afterReview)){
    assert.equal(registry.executionState,'failed_closed')
    const verdict=json(plan.recovery.balance).body
    assert((verdict.partial||verdict.resolution)&&verdict.cleanup&&verdict.executionId===registry.packageId)
    assert.equal(verdict.registry.sha256,registrySha256)
    assert.deepEqual(registry.terminalEvidence,{path:verdict.terminal.path,sha256:verdict.terminal.sha256,status:'failed_closed'})
    assert.equal(json(verdict.terminal).executionState,'failed_closed')
    assert(!verdict.charge.actual.locked&&verdict.charge.actual.uncertain.length===0)
  }else assert.equal(registry.executionState,'completed')
  if(plan.runId===pairedId&&plan.storageContract.calibration>0){
    if(plan.recovery?.window){
      const {window,commits}=plan.recovery
      const bill=json(plan.recovery.balance).body
      assert(revised&&bill.cleanup&&bill.executionId===window.executionId)
      assert.equal(registry.runId,pairedId)
      assert.equal(bill.runId,pairedId)
      if(plan.recovery.interruption){
        const failed=json(json(plan.recovery.interruption).body.policy)
        assert.equal(failed.predecessorRegistry,bill.registry.sha256)
        assert.deepEqual(failed.recovery.window,window)
        assert.deepEqual(failed.recovery.commits,commits)
        assert.notEqual(failed.executionId,plan.executionId)
      }else{
        assert.equal(bill.executionId,registry.packageId)
        assert.equal(bill.registry.sha256,registrySha256)
        if(!bill.partial&&!bill.resolution)verifyCompletedTerminal(registry.terminalEvidence,bill.terminal)
        else assert(plan.recovery.fromFirst&&bill.partial||plan.recovery.afterReview&&bill.resolution)
      }
      assert.deepEqual(window.policy,bill.policy)
      assert.notEqual(plan.executionId,registry.packageId)
      for(const arm of ['F','J']){
        assert.equal(bill.depth[arm],window.depth)
        assert.deepEqual(bill.arms.find(x=>x.arm===arm)[bill.partial?'first':'last'],commits[arm].commit)
        assert.equal(commits[arm].end,10+window.depth)
      }
      const receipt=json(plan.inputs.calibrationTerminal)
      assert(receipt.runId===timingId&&receipt.cleanup&&receipt.executionState==='completed')
      assert.deepEqual(receipt.protocol??receipt.updates,{D:6,G:6,unknown:[]})
      return
    }
    const predecessor=revised?timingId:calibrationId
    assert.equal(registry.runId,predecessor)
    assert.equal(plan.inputs.calibrationTerminal.path,'.runtime/ai-painter/learning-capacity-experiments/'+(plan.recovery?.timingExecution??predecessor)+'/terminal.json')
    assert(registry.registryRevision>632)
    assert.deepEqual(registry.terminalEvidence,plan.inputs.calibrationTerminal)
    const end=json(plan.inputs.calibrationTerminal)
    assert.equal(end.runId,predecessor)
    assert(end.executionState==='completed'&&end.cleanup===true)
    if(revised){
      if(plan.inputs.updateAuthorization)assert(registry.registryRevision>634&&registry.packageId===plan.recovery.timingExecution)
      else assert.equal(registry.registryRevision,634)
      assert.equal(end.purpose,'timing_with_updates')
      assert.deepEqual(end.protocol??end.updates,{D:6,G:6,unknown:[]})
      if(end.prefix){
        assert.deepEqual(end.byArm,{F:{D:1,G:1,end:13},J:{D:1,G:1,end:13}})
        assert.deepEqual(end.updates,{D:2,G:2,unknown:[]})
        assert.equal(end.prefix.depth,2)
        assert.deepEqual(end.prefix,json(plan.recovery.balance).body.prefix)
      }else assert.deepEqual(end.byArm,{F:{D:3,G:3,end:13},J:{D:3,G:3,end:13}})
    }else assert.deepEqual(end.updates,{D:0,G:0,unknown:[]})
  }else{
    assert.equal(registry.registryRevision,632)
    assert.equal(registry.runId,'independence-164-v8')
    assert.equal(registrySha256,'bc5d0a90892cf53c16687b7f8bd5b8e97283db522ca51e516280af005694b717')
    assert.equal(registry.terminalEvidence.sha256,plan.inputs.precedingTerminal.sha256)
    assert(!Object.hasOwn(plan.inputs,'calibrationTerminal'))
  }
}

export async function managedStudy(mode,{processIdentity,write,bind},config){
  const {id,dir,worker,policy,installation,hd}=config
  const comparison=hd?.independent===true
  const {b,m}=installation(),pin=ref(policy),exe=m.service.interpreter
  const resume=comparison&&b.recovery?.prefix
  const phases=comparison?independentStages(b.segments,hd.stages,b):hd?['A','B']:['first','last']
  const registry=async()=>{
    const seen=await readCurrentExecutionRegistry(root)
    assert(seen.ok,seen.errorCode)
    return seen
  }
  const previous=await registry()
  if(comparison){
    assert.equal(b.runId,id)
    pairedStudyPredecessor(previous,b)
  }
  assert.equal(previous.registry.activeExecution,null)
  assert(!fs.existsSync(dir+'/controller-started.json'),'one research attempt only')
  const cpu=mode===(hd?'hd-prepare':'b09-prepare'),pkg=dir+'/package.json'
  const cpuBudgetMs=comparison?b.remainingCpuMs:300000
  assert(Number.isSafeInteger(cpuBudgetMs)&&cpuBudgetMs>0&&cpuBudgetMs<=300000)
  const start={utc:utc(),ms:performance.now()}
  let failure,phase=cpu?'cpu':hd&&!comparison?'A':'first',timer,heartbeatFailure,registered=false
  const cpuPath=dir+'/cpu/result.json',task={projectRoot:root,capabilityVersion:id,packageId:b.executionId??id,taskId:id,runId:id,
    taskKind:'bounded_train_only_learning_capacity_experiment',taskGoal:comparison?'164 '+b.mode+' '+b.factor+' from B10, research only':hd?'164 joint native windows A/B, no formal training':'164 full native object fitting, no promotion or formal training',lifecycleStage:'isolated_implementation',nextMachineAction:null}
  async function commit(active,evidence,succeeded){
    const file=dir+(active?'/cpu-capsule.json':'/terminal-capsule.json')
    write(file,{schemaVersion:'ai-painter-local-task-capsule-v1',taskId:id,integrity:{status:'verified'},
      evidence:[pkg,cpuPath,...(active?[]:[evidence])].map((p,i)=>({...bind(p),kind:'experiment_'+i,sha256Verified:true}))})
    const prev=active?previous:await registry()
    if(!active){
      assert.equal(prev.registry.runId,id)
      if(comparison)assert.deepEqual(prev.registry.activeExecution,lease)
    }
    const state=active?'running':succeeded?'completed':'failed_closed'
    const out=await advanceCurrentExecutionRegistry({...task,queueStatus:state,executionState:active?'executing':state,
      activity:active?'experiment_running_not_formal_stage4':'experiment_'+state,taskCapsulePath:file,terminalEvidencePath:evidence,
      activeExecution:active,expectedPreviousRegistryRevision:prev.registry.registryRevision,expectedPreviousRegistrySha256:prev.registrySha256})
    assert(out.ok,'registry '+out.errorCode)
  }
  const check=()=>{
    assert.deepEqual(ref(policy),pin)
    installation()
    if(hd?.accept&&fs.existsSync(dir+'/package.json')){
      const pkg=read(dir+'/package.json')
      if(b.executionId){
        assert.deepEqual(pkg.preparationPermit,hd.permit(false))
        if(!cpu&&claim)hd.accept(false)
      }else assert.deepEqual(pkg.admission,hd.accept(false))
    }
  }
  let lease,claim,registeredSha
  const cancelled=name=>heartbeatFailure||fs.existsSync(dir+'/cancel')||fs.existsSync(dir+'/'+name+'/cancel')
  const elapsed=()=>Math.ceil(performance.now()-start.ms)
  const reviewStage=name=>comparison&&['review-first','review-last'].includes(name)
  async function checkOwner(name,started){
    const now=await registry()
    if(cpu){
      assert.equal(now.registrySha256,previous.registrySha256)
      assert(!fs.existsSync(dir+'/controller-started.json'))
    }else{
      assert(registered&&now.registry.registryRevision===previous.registry.registryRevision+1)
      assert.equal(now.registrySha256,registeredSha)
      assert.deepEqual(now.registry.activeExecution,lease)
      assert.deepEqual(ref(lock),{...lease.lock,bytes:fs.statSync(lock).size})
      assert.deepEqual(ref(dir+'/controller-started.json'),claim)
      assert.deepEqual(read(dir+'/controller-started.json').package,ref(pkg))
      assert.equal(read(hb).processStartIdentity,identity.processStartIdentity)
      assert(Date.now()-Date.parse(read(hb).heartbeatAtUtc)<120000)
      hd.dispatchWindow(name,elapsed(),started)
      hd.recheck(name,elapsed()/1000)
    }
    assert(!cancelled(name),'stop before dispatch')
    return now.registrySha256
  }
  function checkEntry(name){
    const resources=entryResources(m)
    if(hd?.spatial){
      resources.spatialLoad=spatialEntryRequirement(resources.forecast,comparison,name)
      assert.equal(resources.spatialLoad.shortfallBytes,0,'native windows RAM')
    }
    return resources
  }
  async function launch(name,timeout,reviewStart){
    check()
    const review=reviewStage(name),started=review?reviewStart:elapsed()
    function refreshWindow(){
      if(!comparison||cpu)return
      const remaining=hd.dispatchWindow(name,elapsed(),started)
      assert(remaining>0&&remaining<=timeout)
      timeout=remaining
    }
    const location=dir+'/'+name,resources=checkEntry(name)
    assert(timeout>0&&timeout<=(cpu?300000:840000))
    const args=['-I','-B',path.resolve(worker),comparison?'independence-'+name:hd?.spatial?'spatial-'+name:name,pin.sha256],cmd=sha(JSON.stringify(args))
    const ticket={runId:id,phase:name,policy:pin,package:ref(pkg),ownerRunnerPid:process.pid,resources,
      deadlineUtc:new Date(Date.now()+timeout).toISOString(),previous: name==='cpu'||resume&&(name==='last'||name==='review-first')?null:ref(dir+'/'+(comparison?{reload:'cpu',first:'reload',last:'first','review-first':'first','review-last':'last'}[name]:hd?{reload:'cpu',A:'reload',B:'A'}[name]:name==='first'?'cpu':'first')+'/sealed.json')}
    if(resume&&(name==='last'||name==='review-first')){
      assert.deepEqual(resume.first,ref(resume.first.path))
      ticket.previous=resume.first
    }
    const authorization=comparison?await checkOwner(name,started):null
    if(comparison){
      if(cpu)timeout=cpuBudgetMs-elapsed()
      assert(timeout>0)
      Object.assign(ticket,{authorization,claim:cpu?null:claim})
      if(hd.accept){
        if(b.executionId)Object.assign(ticket,{executionId:b.executionId,preparationPermit:hd.permit(false)})
        if(!cpu||!b.executionId)ticket.admission=hd.accept(false)
        ticket.outputNonce=preparedOutput(dir,b,pin,ref).nonce
      }
      if(name==='last')ticket.continuation=hd.stageDecision()
      refreshWindow()
      ticket.deadlineUtc=new Date(Date.now()+timeout).toISOString()
    }
    const supervised=comparison&&!cpu&&!review&&b.storageContract?.revision===supervisedRevision
    if(supervised)ticket.control=supervisedDeadline(b.operationWindow[name],ticket.deadlineUtc,Date.now())
    write(location+'/ticket.json',ticket)
    const env={...process.env,CUDA_VISIBLE_DEVICES:cpu||review?'':gpu,PYTORCH_ALLOC_CONF:'max_split_size_mb:128',
      MKL_NUM_THREADS:'2',OPENBLAS_NUM_THREADS:'2',OMP_NUM_THREADS:'2',PYTHONDONTWRITEBYTECODE:'1'}
    if(hd?.accept)Object.assign(env,phaseEnvironment(dir,id,ticket.outputNonce,name))
    const checkStorage=()=>{
      if(supervised&&b.inputs.updateAuthorization)hd.checkStageCache(env.CUDA_CACHE_PATH)
    }
    checkStorage()
    delete env.PYTORCH_CUDA_ALLOC_CONF
    const dispatchAt=performance.now()
    if(comparison){
      assert(!cancelled(name),'stop before dispatch intent')
      refreshWindow()
      write(location+'/dispatch-intent.json',{runId:id,owner:process.pid,phase:name,at:utc(),
        ticket:ref(location+'/ticket.json'),authorization,claim:ticket.claim})
    }
    const recordTime=()=>write(location+'/elapsed.json',{phase:name,finished:utc(),
      durationMs:Math.ceil(performance.now()-dispatchAt),chargedMs:elapsed()-started,elapsedMs:elapsed()})
    const stream=hd?.accept&&supervised?stageChannel({b,ticket,dir,exe,write,ref,cancelled:()=>cancelled(name)}):null
    const out=await dispatchWithReceipts(async()=>{
      assert(!cancelled(name),'stop during dispatch')
      refreshWindow()
      if(supervised){
        const now=Date.now()
        assert.deepEqual(ticket.control,supervisedDeadline(b.operationWindow[name],ticket.deadlineUtc,now))
        timeout=Math.min(timeout,ticket.control.confirm-now)
        assert(timeout>b.operationWindow[name].requestBeforeMs,'no cancellation window')
      }
      try{
        const value=await runOwnedWorker(exe.path,args,{cwd:root,timeout,env,pairedReader:!!hd?.accept,onEvidence:stream?.record,
        abortReason:()=>{
          try{checkStorage()}catch(error){return error.message}
          return heartbeatFailure?'heartbeat_integrity_failure':cancelled(name)?'stop':supervised&&Date.now()>=ticket.control.request?'supervised_deadline':null
        }})
        if(stream)await stream.settled()
        return value
      }catch(error){
        if(stream)await stream.settled().catch(()=>{})
        throw error
      }
    },write,location,comparison?recordTime:null)
    write(location+'/ownership.json',out)
    checkStorage()
    if(supervised){
      const receipt=out.ownedReceipt
      assert(receipt.ownerClosed&&receipt.cleanupConfirmed&&receipt.guardReleaseConfirmed&&
        receipt.proof.activeProcessesAfterCleanup===0&&!receipt.firstStop&&!receipt.termination&&
        Date.now()<=ticket.control.confirm,'supervised result unconfirmed or late')
    }
    const owned=checkedOwner(out.ownedReceipt,cmd,exe.sha256,process.pid)
    assert.equal(owned.exitCode,0)
    if(hd?.accept){
      assert(!cancelled(name),'stop before receipt')
      const deadline=Date.parse(ticket.deadlineUtc)
      const receipt=receivePairedOutput(exe,b,name,ticket.outputNonce,out,owned.workerPid,deadline)
      write(location+'/received.json',receipt)
    }
    const result=read(location+'/result.json')
    assert(result.runId===id&&result.phase===name&&result.pid===owned.workerPid)
    assert.deepEqual(result.ticket,ref(location+'/ticket.json'))
    if(comparison){
      assert.equal(hd.dispatchState(location),'dispatched')
      assert.equal(result.affinity,b.workerAffinity)
      assert.equal(result.threads,2)
      assert.equal(result.job.cpuAffinityCount,2)
      assert.equal(result.job.maxCommittedBytes,8*1024**3)
      assert.equal(read(location+'/accepted.json').pid,owned.workerPid)
      assert(!cancelled(name),'stop after worker')
      assert(elapsed()<=(cpu?cpuBudgetMs:1800000))
    }
    if(cpu&&comparison)hd.checkPreparationReceipt(result,name)
    else if(cpu)assert(result.prepared&&result.cuda===false&&result.forwards===(hd?.spatial?(name==='cpu'?26:2):hd?(name==='cpu'?10:1):0))
    else if(review)hd.review(name,result)
    else if(hd)hd.verify(name,result)
    else{
      const end=name==='first'?25:50
      assert.deepEqual(resultCounts(),{D:end,G:end})
      assert.deepEqual(result.counts,{generator:end,discriminator:end})
      assert.deepEqual(read(location+'/heartbeat.json').completedInMemory,resultCounts())
      assert(result.checkedReload&&result.calls.G>0&&result.calls.D>=75)
      verify(result.checkpoint)
      if(name==='first')assert(result.probe.passed&&result.probe.optimizerUpdates===0)
    }
    check()
    if(hd?.accept)assert(Date.now()<=Date.parse(ticket.deadlineUtc)&&!cancelled(name),'late or cancelled, no seal')
    write(location+'/sealed.json',{runId:id,name,owned,receipt:ref(location+'/ownership.json'),result:ref(location+'/result.json')})
    if(hd?.accept)assert(Date.now()<=Date.parse(ticket.deadlineUtc)&&!cancelled(name),'seal confirmation late')
  }
  if(cpu){
    const reserved=!!(hd?.accept&&b.inputs.executionRequest)
    assert(reserved||!fs.existsSync(dir),'dedicated directory occupied')
    const inputs=comparison?hd.boundVariants():conditions(b,{renumber:!!hd,category:!!hd?.spatial})
    if(comparison){await checkOwner('cpu');check();checkEntry('cpu')}
    if(!reserved)fs.mkdirSync(dir,{recursive:!comparison})
    if(hd?.accept){
      // An exclusive directory serializes reservations. A crash at any boundary
      // leaves either an unconsumed reservation or one durable admission anchor.
      try{
        if(reserved){
          const slot=preparedOutput(dir,b,pin,ref)
          assert.deepEqual(fs.readdirSync(dir).sort(),['_incoming-'+slot.nonce,'reader-proof.json','reservation.json'])
        }else await preparePairedOutput({dir,b,pin,exe,ref,write,verifyReader:hd.verifyReader,timeout:()=>cpuBudgetMs-elapsed()})
        check();checkEntry('cpu');await checkOwner('cpu')
        assert(elapsed()<cpuBudgetMs&&!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
      }catch(error){
        write(dir+'/reservation-failed.json',{at:utc(),elapsedMs:elapsed(),message:error.message,
          accepted:false,receipt:error.ownedReceipt??null})
        throw error
      }
    }
    const preparationPermit=b.executionId?hd.permit(true):null
    const admission=preparationPermit?null:hd?.accept?.(true)
    const variants=comparison?inputs:inputs.map(({key,table,digest,bytes})=>{
      const file=dir+'/'+key+'.deflate'
      publishFileAtomic(file,bytes,{exclusive:true})
      return {key,table,digest,file:ref(file)}
    })
    const display=b.runId==='independence-164-v9'&&continuousRevisions.includes(b.storageContract?.revision)?
      {policyText:fs.readFileSync(policy,'utf8')}:{}
    if(display.policyText!==undefined)assert.deepEqual(ref(policy),pin)
    write(pkg,{policy:pin,runId:id,variants,...display,...preparationPermit?{executionId:b.executionId,preparationPermit}:{},...admission?{admission}:{}})
    const recordPreparation=()=>write(dir+'/preparation-time.json',{
      start:start.utc,end:utc(),elapsedMs:elapsed(),allowance:cpuBudgetMs})
    try{
      await launch('cpu',Math.floor(cpuBudgetMs-(performance.now()-start.ms)))
      if(hd){
        if(comparison){
          // Pre-dispatch only. The first process has exited and the OS may
          // still be releasing its pages. Never retry a resource rejection.
          const sealed=read(dir+'/cpu/sealed.json'),first=read(dir+'/cpu/ticket.json')
          assert(sealed.owned.cleanup&&first.runId===id&&first.phase==='cpu')
          const minimum=first.resources.spatialLoad.minimumAvailableBytes
          const remaining=cpuBudgetMs-elapsed()-b.reloadReserveMs
          const until=elapsed()+Math.max(0,Math.min(remaining,b.releaseWindowMs))
          const samples=[]
          let sufficient=0
          do{
            assert(!cancelled('reload')&&!fs.existsSync(dir+'/reload/ticket.json'))
            const available=os.freemem()
            samples.push({available,elapsed:elapsed()})
            sufficient=available>=minimum?sufficient+1:0
            if(sufficient>=2||elapsed()+500>until)break
            await new Promise(resolve=>setTimeout(resolve,500))
          }while(elapsed()<until)
          write(dir+'/release-check.json',{minimum,samples,sufficient})
          assert(sufficient>0&&elapsed()+b.reloadReserveMs<=cpuBudgetMs,'CPU reload resources unavailable')
        }
        await launch('reload',Math.floor(cpuBudgetMs-(performance.now()-start.ms)))
        hd.prepared(start)
      }
    }catch(error){
      if(comparison)return finishFailedResearch(error,{
        ...(hd.spatial?{'preparation projection':()=>hd.preparationFailed(start)}:{}),
        'preparation-time.json':recordPreparation})
      if(hd?.spatial)hd.preparationFailed(start)
      throw error
    }
    if(comparison)recordPreparation()
    console.log(JSON.stringify(read(cpuPath)))
    return
  }
  assert.equal(mode,hd?'hd-run':'b09-run')
  const estimate=hd?.admit()
  const prep=read(dir+'/cpu/sealed.json')
  assert.deepEqual(prep.result,ref(cpuPath));verify(prep.receipt)
  assert.deepEqual(read(cpuPath).ticket,ref(dir+'/cpu/ticket.json'))
  assert.deepEqual(read(dir+'/cpu/ticket.json').package,ref(pkg))
  assert.deepEqual(read(pkg).policy,pin)
  const initial=entryResources(m)
  assert(!fs.existsSync(dir+'/cancel'),'experiment stopped')
  const identity={capabilityVersion:id,packageId:b.executionId??id,runId:id,processId:process.pid,processStartIdentity:processIdentity()}
  const lock=dir+'/execution-lock.json',hb=dir+'/heartbeat.json'
  if(comparison){
    check()
    assert.deepEqual(hd.admit(),estimate)
    const seen=await registry()
    assert.equal(seen.registrySha256,previous.registrySha256)
    assert(!cancelled('first')&&!fs.existsSync(lock)&&!fs.existsSync(hb),'owner conflict or stop')
    checkEntry('first')
    hd.dispatchWindow('first',elapsed(),0)
  }
  // The signed admission is the single charge. Exclusive controller-started
  // remains the dispatch fence even if a response is lost.
  const accepted=b.executionId?{admission:hd.accept(true),executionId:b.executionId}:{}
  write(dir+'/controller-started.json',{...identity,...accepted,at:start.utc,package:ref(pkg),initial,
    ...(comparison?{previous:previous.registrySha256,revision:previous.registry.registryRevision}: {})})
  const beat=()=>write(hb,{schemaVersion:'ai-painter-current-active-execution-heartbeat-v1',...identity,executionState:'executing',heartbeatAtUtc:utc(),ttlSeconds:120},true)
  try{
    if(comparison){
      claim=ref(dir+'/controller-started.json')
      write(dir+'/budget.json',estimate)
    }
    write(lock,{schemaVersion:'ai-painter-current-active-execution-lock-v1',...identity})
    beat()
    lease={schemaVersion:'ai-painter-current-active-execution-v1',...identity,executionState:'executing',
      programLineage:{controller:bind(controller),worker:bind(worker)},lock:bind(lock),heartbeat:{path:hb,ttlSeconds:120}}
    if(comparison)assert(!cancelled('first'),'stop before registration')
    await commit(lease,cpuPath)
    registered=true
    if(comparison)registeredSha=(await registry()).registrySha256
    const live=()=>hd?hd.live(start,phase):project(write,summarize(b,start,phase,'running'))
    live()
    timer=setInterval(()=>{
      if(heartbeatFailure)return
      let source='heartbeat'
      try{
        beat()
        source='projection'
        live()
        source='binding'
        check()
      }catch(e){
        heartbeatFailure=e
        console.error(JSON.stringify({source,phase,at:utc(),error:e.stack??String(e)}))
      }
    },10000)
    for(phase of phases){
      if(comparison&&phase==='last'&&!hd.continueStudy(start)){phase='first';break}
      assert(performance.now()-start.ms+840000<=1800000&&!heartbeatFailure&&!fs.existsSync(dir+'/cancel'))
      if(!(resume&&phase==='first'))await launch(phase,840000)
      if(heartbeatFailure)throw heartbeatFailure
      if(comparison){
        const since=elapsed()
        if(b.inputs.updateAuthorization)hd.reviewStorage(true)
        try{await launch('review-'+phase,b.reviewMs,since)}
        finally{if(b.inputs.updateAuthorization)hd.reviewStorage(false)}
        const chargedMs=elapsed()-since
        write(dir+'/review-'+phase+'/charge.json',{chargedMs,at:utc()})
        assert(chargedMs<=b.reviewMs,'endpoint verification window exceeded')
        if(heartbeatFailure)throw heartbeatFailure
      }
      if(hd)hd.seal(phase)
    }
  }catch(e){failure=e}finally{clearInterval(timer)}
  const terminal=dir+'/terminal.json',status=failure?'failed_closed':'completed'
  if(hd){
    const close=()=>hd.close(start,phase,failure,registered?commit:null)
    return comparison&&failure?finishFailedResearch(failure,{'research close':close}):close()
  }
  const record=summarize(b,start,phase,status)
  write(terminal,{runId:id,status,executionState:status,record,package:ref(pkg),error:failure?.message??null,trainingGranted:false,
    evidence:['cpu','first','last'].flatMap(k=>['sealed','error','failure'].map(f=>dir+'/'+k+'/'+f+'.json')).filter(f=>fs.existsSync(f)).map(ref)})
  if(registered)await commit(null,terminal,!failure)
  project(write,record,[terminal,pkg,cpuPath])
  console.log(JSON.stringify(record))
  if(failure)throw failure
}
