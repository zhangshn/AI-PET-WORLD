import fs from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {withReadHandle} from '../read-handle.mjs'

export const researchRoot='.runtime/ai-painter/learning-capacity-experiments/b09-native-164-v1'
export const researchSource=researchRoot+'/observation.json'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const equalPath=(a,b)=>path.relative(a,b)===''
const stamp=s=>[s.dev,s.ino,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':')
const check=(ok,code)=>{if(!ok)throw Error('research_'+code)}

function runtimeRoot(projectRoot){
  const root=fs.realpathSync(projectRoot)
  const dir=path.join(root,'.runtime'),physical=fs.realpathSync(dir)
  if(!equalPath(dir,physical)){
    const data=process.env.AI_PET_WORLD_DATA_ROOT??(process.platform==='win32'?'D:/AI-PET-WORLD-DATA':path.join(root,'.ai-pet-world-data'))
    check(equalPath(root,fs.realpathSync(process.cwd()))&&equalPath(physical,fs.realpathSync(path.join(data,'hot/runtime'))),'mount_conflict')
  }
  return physical
}

// Only a fixed observation and its own named artifacts. No URL supplies a path.
// Bind both the opened descriptor and the final name to the same physical file.
function read(root,logical,limit,expected){
  check(typeof logical==='string'&&logical.length<=512&&logical.startsWith(researchRoot+'/')&&
    logical.split('/').slice(1).every(p=>/^[a-z0-9][a-z0-9_.-]*$/i.test(p)),'path_invalid')
  const locate=()=>{
    let file=root
    for(const part of logical.slice(9).split('/')){
      file=path.join(file,part)
      check(!fs.lstatSync(file).isSymbolicLink()&&equalPath(file,fs.realpathSync.native(file)),'redirected')
    }
    const info=fs.lstatSync(file,{bigint:true})
    check(info.isFile()&&info.nlink===1n&&info.size>0n&&info.size<=limit,'file_limit')
    return {file,info}
  }
  const {file,info}=locate()
  return withReadHandle(file,fd=>{
    const unchanged=()=>stamp(fs.fstatSync(fd,{bigint:true}))===stamp(info)
    check(unchanged(),'file_changed')
    const bytes=Buffer.alloc(Number(info.size))
    let used=0
    while(used<bytes.length){
      const size=fs.readSync(fd,bytes,used,bytes.length-used,used)
      check(size>0,'short_read')
      used+=size
    }
    check(unchanged()&&stamp(locate().info)===stamp(info),'file_changed')
    const sha256=sha(bytes)
    if(expected!==undefined)check(digest(expected)&&expected===sha256,'hash_conflict')
    return {bytes,sha256}
  })
}

function observation(root){
  const result=read(root,researchSource,1024*1024)
  const doc=JSON.parse(result.bytes)
  check(doc.schema==='ai-painter-research-observation-v1'&&doc.taskId==='WORLD-BASELINE-001'&&
    Array.isArray(doc.records)&&doc.records.length<=3,'source_invalid')
  return {...result,doc}
}

export function readResearchObservations(projectRoot){
  let root,source
  try{
    root=runtimeRoot(projectRoot)
    source=observation(root)
  }catch(error){
    if(error.code==='ENOENT')return null
    return {available:false,source:researchSource,reasonCode:'research_source_unverified',records:[]}
  }
  const records=[],errors=[]
  for(const item of source.doc.records){
    try{
      check(source.doc.records.filter(r=>r?.runId===item?.runId).length===1,'duplicate_run')
      records.push(verifyRecord(root,item))
    }catch(error){
      errors.push(/^research_[a-z_]+$/.test(error.message)?error.message:'research_artifact_unavailable')
    }
  }
  return {available:errors.length===0,reasonCode:errors[0]??null,source:researchSource,
    sourceSha256:source.sha256,taskId:source.doc.taskId,records}
}

const text=(v,max=120)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\\<>]/.test(v)
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?(?:Z|\+00:00)$/.test(v)&&Number.isFinite(Date.parse(v))
function facts(input){
  if(input==null)return {}
  check(typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).length<=64,'metrics_invalid')
  for(const [label,value] of Object.entries(input)){
    check(text(label,90)&&!['__proto__','constructor','prototype'].includes(label)&&
      (value===null||Number.isFinite(value)||text(value,120)),'metric_invalid')
  }
  return input
}
function bind(runId,item,kind){
  check(item?.path?.startsWith(researchRoot+'/')&&item.path.length<=512&&
    item.path.slice(researchRoot.length+1).split('/').every(part=>/^[a-z0-9][a-z0-9_.-]*$/i.test(part))&&
    item.path.endsWith(kind)&&digest(item.sha256),'binding_invalid')
  const id=sha(JSON.stringify([runId,item.path,item.sha256]))
  return {path:item.path,sha256:item.sha256,href:'/api/ai-console/training/history/'+runId+'/artifacts/'+id}
}

export function verifyResearchImage(projectRoot,image){
  const root=runtimeRoot(projectRoot)
  const {bytes}=read(root,image.path,1024*1024,image.sha256)
  check(bytes.length>=45&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&
    bytes.readUInt32BE(8)===13&&bytes.toString('ascii',12,16)==='IHDR'&&
    bytes.readUInt32BE(16)===256&&bytes.readUInt32BE(20)===192&&
    bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')),'image_invalid')
  return bytes
}

// Artifact requests use the existing guarded handler. Never trust an old URL
// or a client-supplied file name as the authority for a new source revision.
export function researchArtifact(projectRoot,runId,id){
  const source=readResearchObservations(projectRoot)
  const row=source?.records.find(r=>r.runId===runId)
  if(!row)return null
  if(row.terminal?.href.endsWith('/'+id)){
    return {json:{taskId:source.taskId,source:source.source,sourceSha256:source.sourceSha256,record:row}}
  }
  const binding=row.images.find(item=>item.href.endsWith('/'+id))
  if(!binding)return null
  return {bytes:verifyResearchImage(projectRoot,binding),contentType:'image/png'}
}

const kinds={
  'b09-native-164-v1':'research',
  'b09-offline-164-v1':'offline_diagnostic',
  'b09-history-164-v1':'historical_failure_review'
}
export const isResearchRun=id=>typeof id==='string'&&Object.hasOwn(kinds,id)

function verifyRecord(root,item){
  const {runId,kind,status,updatedAtUtc,phase,modelVersion,dataIdentity,startedAtUtc,
    elapsedSeconds,updates,budget,errorCode,terminal,...other}=item
  check(isResearchRun(runId)&&kind===kinds[runId],'identity_conflict')
  check(['running','completed','failed_closed','stopped','blocked'].includes(status)&&text(phase),'status_invalid')
  check(utc(updatedAtUtc)&&(startedAtUtc===null||utc(startedAtUtc)&&Date.parse(startedAtUtc)<=Date.parse(updatedAtUtc))&&
    (elapsedSeconds===null||Number.isFinite(elapsedSeconds)&&elapsedSeconds>=0),'timing_invalid')
  check([modelVersion,dataIdentity,errorCode].every(value=>value===null||text(value,400)),'metadata_invalid')
  check([updates,budget].every(n=>n===null||Number.isSafeInteger(n)&&n>=0&&n<=200)&&
    (updates===null||budget===null||updates<=budget),'updates_invalid')
  let bound=null,evidence=[]
  if(status==='running'){
    check(terminal===null,'running_terminal_conflict')
  }else{
    check(terminal?.path===researchRoot+'/'+runId+'.json','terminal_invalid')
    bound=bind(runId,terminal,'.json')
    const original=JSON.parse(read(root,bound.path,1024*1024,bound.sha256).bytes)
    const record={...item}
    delete record.terminal
    check(original.schema==='ai-painter-research-record-v1'&&original.taskId==='WORLD-BASELINE-001'&&
      isDeepStrictEqual(original.record,record),'terminal_conflict')
    check(Array.isArray(original.evidence)&&original.evidence.length<=128,'evidence_invalid')
    evidence=original.evidence.map(ref=>{
      check(ref?.path?.startsWith('.runtime/ai-painter/')&&ref.path.length<=512&&
        ref.path.slice(9).split('/').every(p=>/^[a-z0-9][a-z0-9._-]*$/i.test(p))&&digest(ref.sha256),'evidence_invalid')
      return {path:ref.path,sha256:ref.sha256}
    })
  }
  if(bound&&kind==='research'){
    const raw=evidence.filter(b=>b.path===researchRoot+'/terminal.json')
    check(raw.length===1,'controller_terminal_missing')
    const terminal=JSON.parse(read(root,raw[0].path,1024*1024,raw[0].sha256).bytes)
    const record={...item}
    delete record.terminal
    check(terminal.runId===runId&&terminal.status===status&&terminal.trainingGranted===false&&
      isDeepStrictEqual(terminal.record,record),'controller_terminal_conflict')
  }
  check(Array.isArray(other.images)&&other.images.length<=9,'images_invalid')
  const images=other.images.map(image=>{
    check(text(image?.label)&&image.path?.startsWith(researchRoot+'/images/')&&
      !image.path.slice(researchRoot.length+8).includes('/'),'image_invalid')
    return {...bind(runId,image,'.png'),label:image.label}
  })
  return {runId,kind,modelVersion,dataIdentity,startedAtUtc,elapsedSeconds,updatedAtUtc,updates,budget,phase,status,errorCode,
    loss:facts(other.loss),metrics:facts(other.metrics),resources:facts(other.resources),images,terminal:bound,evidence}
}
