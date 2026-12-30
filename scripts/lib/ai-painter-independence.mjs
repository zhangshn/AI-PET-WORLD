// One fixed, independently budgeted continuation in the existing research controller.
import {publishFileAtomic} from './atomic-file-publication.mjs'
import {sign as signH} from 'node:crypto'
import {maintenanceAuthority} from './ai-painter-paired-maintenance.mjs'
import {pairedController,preparedOutput} from './ai-painter-paired-output.mjs'
import {execFileSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {readCurrentExecutionRegistry} from '../../src/server/ai-painter-current-execution-registry.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {freemem,tmpdir} from 'node:os'
import {workerEntryForecast} from './native-stage0-formal-review.mjs'
import assert from 'node:assert/strict'
import {createHash,createPrivateKey,createPublicKey,verify as verifySignature} from 'node:crypto'
import {inflateSync} from 'node:zlib'
import {isDeepStrictEqual} from 'node:util'
import {supervisedWindow,pairedAdmissionReceipt,managedStudy,checkLineage,fileDigest,pairedStudyPredecessor,verifyCompletedTerminal,spatialEntryRequirement} from './ai-painter-b09-native-fit.mjs'
import {confirmedResearchCleanup} from './ai-painter-hd-joint.mjs'
import {readResearchObservations,verifyResearchImage} from '../../src/server/ai-console/controlled-research.mjs'

const layout=new URL(import.meta.url).searchParams.get('layout')
assert(layout===null||['independence-164-v9','independence-164-timing-v1'].includes(layout))
const id=layout??'independence-164-v8'
const execution=new URL(import.meta.url).searchParams.get('execution')??id
const runRoot=key=>'.runtime/ai-painter/learning-capacity-experiments/'+key
const policyFile=key=>'data/ai-painter/system-governance/ai-painter-'+key+'.json'
const dir=runRoot(execution),policy=policyFile(execution)
const executionPattern=(run,physical)=>physical.startsWith(run)&&/^-g[0-9a-f]{32}$/.test(physical.slice(run.length))
assert(execution===id||layout&&executionPattern(id,execution))
function siblings(run){
  const parent=path.dirname(runRoot(run))
  return fs.readdirSync(parent).filter(key=>key===run||executionPattern(run,key))
}
// Only the metadata of a closed, previous logon's private staging tree is
// inaccessible. Pin its measured allocation and recheck every visible sibling.
function retainedBytesFor(root,closed){
  let visible=0
  const incoming='_incoming-'+read(root+'/reservation.json').nonce
  for(const file of fs.readdirSync(root)){
    if(file===incoming)continue
    const full=root+'/'+file,s=fs.lstatSync(full)
    assert(!s.isSymbolicLink()&&(s.isDirectory()||s.isFile()&&s.nlink===1))
    visible+=s.isDirectory()?directoryBytes(full):s.size
  }
  const stage=root+'/'+incoming
  const guard=[stage,...fs.readdirSync(stage).sort().map(f=>stage+'/'+f)].map(folder=>{
    const st=fs.lstatSync(folder,{bigint:true})
    assert(st.isDirectory()&&!st.isSymbolicLink())
    return [folder.slice(root.length),String(st.ino),String(st.mtimeNs)]
  })
  assert.deepEqual(guard,closed.guard)
  assert.equal(visible,closed.visible)
  assert.equal(closed.scope,storageK)
  return closed.allocated
}
function priorBytes(run,physical){
  const frozen=issuedOrdinary?.inputs?.closedRetention
  const sealed=frozen&&read(checked(frozen))
  return siblings(run).filter(key=>key!==physical).reduce((n,key)=>{
    if(sealed&&key===sealed.executionId)return n+retainedBytesFor(runRoot(key),sealed)
    return n+directoryBytes(runRoot(key))
  },0)
}
const parent='02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c'
const extension1642='WORLD-BASELINE-001/M02/1642-C'
const extension1644='WORLD-BASELINE-001/M02/1644-D'
const isContinuous=revision=>revision===extension1642||revision===extension1644
const issuedOrdinary=layout==='independence-164-v9'&&fs.existsSync(policy)?JSON.parse(fs.readFileSync(policy)):null
const continuous=isContinuous(issuedOrdinary?.storageContract?.revision)
const windowDepth=issuedOrdinary?.recovery?.window?.depth??0,windowOrigin=10+windowDepth
const taskId='WORLD-BASELINE-001',shape=continuous?continuousShape(issuedOrdinary.segments,windowDepth):layout?
  researchShape('paired',layout==='independence-164-v9'?[4,1]:[2,1]):researchShape('single',[10,10])
const {arms,observations:points,stops:[firstEnd,finalEnd=firstEnd]}=shape
const stages=shape.segments.length===2?['first','last']:['first']
const obs=dir+'/observation.json',worker='ml/ai-painter/scripts/painter_hd_joint_164.py'
const read=p=>JSON.parse(fs.readFileSync(p))
const sha=b=>createHash('sha256').update(b).digest('hex')
const ref=path=>({path,sha256:fileDigest(path)})
export function machineReference(path){
  const stat=fs.lstatSync(path)
  assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1)
  return {...ref(path),bytes:stat.size}
}
function checked(x){
  const s=fs.lstatSync(x.path)
  assert(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1&&ref(x.path).sha256===x.sha256,x.path)
  return x.path
}
const prefix=layout&&execution!==id&&fs.existsSync(policy)?read(policy).recovery?.prefix:null
if(prefix)assert(id==='independence-164-timing-v1'&&executionPattern(id,prefix.executionId)&&prefix.executionId!==execution)
const stageDir=stage=>prefix&&stage==='first'?runRoot(prefix.executionId):dir
const stagePolicy=stage=>prefix&&stage==='first'?policyFile(prefix.executionId):policy
const at=()=>new Date().toISOString(),file=(stage,k)=>stageDir(stage)+'/'+stage+'/'+k+'.json'
const group=(arm,k)=>(k<=firstEnd?stageDir('first'):dir)+'/'+(k<=firstEnd?'first':'last')+'/'+arm+'/'
const member=(arm,k)=>group(arm,k)+'obs-'+k+'.json'
const mib=2**20
const rockLimit=16*1024
function instanceBudget(audit){
  if(!Object.hasOwn(audit,'instanceTrace'))return 0
  assert.equal(audit.runId,id)
  assert.deepEqual(audit.instanceTrace,rockRequest)
  return instanceTraceBytes(audit.instanceTrace)
}
function stageLayout(count,second=false){
  assert([1,2].includes(count)&&typeof second==='boolean'&&(!second||count===2))
  // Each job computes and seals. Only a continuation has a re-entry point.
  return {jobs:count-Number(second),points:count===1?2:5,skip:second?2:0}
}
function windowCostMs(count,review,closing,job=840000){
  const total=count*(job+review)+closing
  return [count,review,closing,job,total].every(n=>Number.isSafeInteger(n)&&n>=0)?total:Infinity
}
// Recompute from the original review start. File checks and durable writes
// spend review time. A GPU job always needs its complete allocation.
export function dispatchWindowMs(count,phase,elapsed,started,review,closing,trainSeconds){
  const reviewing=phase==='review-first'||phase==='review-last'
  const stage=reviewing?phase.slice(7):phase
  assert(['first','last'].includes(stage))
  const {jobs}=stageLayout(count,stage==='last')
  assert([elapsed,started,review,closing,trainSeconds].every(n=>Number.isSafeInteger(n)&&n>=0))
  assert(started<=elapsed&&review>0&&closing>0&&review*count+closing<=300000&&trainSeconds<=1800)
  const timeout=reviewing?review-(elapsed-started):840000
  assert(timeout>0,'review window exhausted before dispatch')
  const need=reviewing?windowCostMs(1,timeout,closing,0):windowCostMs(jobs,review,closing)
  assert(need<=trainSeconds*1000-elapsed,'insufficient dispatch and closing window')
  return timeout
}
function secondsUp(seconds){
  const ms=Math.round(1000*seconds)
  return seconds===ms/1000?ms:Math.ceil(1000*seconds)
}
function jobFits(ms,job=840000){
  return Number.isSafeInteger(ms*11)&&ms>0&&Math.ceil(ms*11/10)<=job
}
function timingVerified(row,limit){
  // Older receipts carry seconds at source precision, with no integer ms field.
  if(!Object.hasOwn(row,'ms'))return row.withMargin>=row.total*11/10&&row.withMargin<=limit
  const ms=row.ms
  if(!Number.isSafeInteger(ms)||row.total!==ms/1000)return false
  return jobFits(ms,limit*1000)&&row.withMargin>=Math.ceil(ms*11/10)/1000&&row.withMargin<=limit
}
export function budgetGate(limits,audit,used,elapsed=0,second=false){
  assert(!Object.hasOwn(audit,'runId')||audit.runId===id||retained.includes(audit.runId),'unregistered study budget')
  const traceBytes=instanceBudget(audit)
  const current=audit.runId===id,previous=audit.runId==='independence-164-v7'
  const full=current||previous||audit.runId==='independence-164-v6',scoped=full||audit.runId==='independence-164-v5'
  const contract=current||previous?storage:full?r2Storage:legacyStorage
  const history=scoped?used.history:0
  if(scoped){
    assert.deepEqual(audit.storageContract,contract)
    assert.equal(limits.artifactMiB*mib,contract.package)
    assert(Number.isSafeInteger(history)&&history>=(current?247106352:previous?243906298:full?157436598:113203891))
    used=used.current
    assert(used>=contract.records)
  }
  assert(Number.isSafeInteger(used)&&used>=0&&Number.isFinite(elapsed)&&elapsed>=0)
  // Never infer the authorized segment count from an audit's array length.
  const count=current?shape.segments.length:2
  const {jobs,points,skip}=stageLayout(count,second)
  assert(audit.times.length===count&&audit.storage.length===points)
  assert(audit.times.every(x=>Number.isFinite(x.total)&&x.total>0&&Number.isFinite(x.withMargin)))
  assert(audit.storage.every(x=>Number.isSafeInteger(x.nominal)&&x.nominal>=0&&Number.isSafeInteger(x.peak)&&x.peak>=x.nominal))
  const reserve=72*mib,ceiling=limits.artifactMiB*mib
  const projection=audit.storage.map((x,i)=>{
    const initial=second?audit.storage[1].nominal:0
    const nominal=x.nominal+traceBytes
    const predicted=used+Math.ceil(1.10*Math.max(0,x.nominal-initial))
    // R2 keeps the driver's last heartbeat possible even during checkpoint publication.
    const margin=!full&&[1,4].includes(i)?mib:reserve
    return {point:x.point,bytes:Math.max(x.peak+Math.ceil(traceBytes*11/10),predicted+margin,full?Math.ceil(1.1*nominal)+contract.records+mib+reserve:0)}
  }).slice(skip)
  const times=audit.times.slice(second?1:0)
  const window=windowCostMs(times.length,audit.cpuAllocationMs?.review??0,audit.cpuAllocationMs?.closing??0,limits.jobSeconds*1000)
  const gates={both:limits.jobs===2&&times.length===jobs&&projection.length===points-skip,
    failure:limits.failureMiB===64&&reserve>limits.failureMiB*mib,storage:projection.every(x=>x.bytes<=ceiling),
    jobs:times.every(x=>timingVerified(x,limits.jobSeconds)),
    time:secondsUp(elapsed)+window<=limits.trainSeconds*1000}
  if(scoped)gates.cumulative=projection.every(x=>withinRoom(contract,x.bytes,history))
  if(audit.cpuAllocationMs){
    const {spent,production,review,closing}=audit.cpuAllocationMs
    gates.cpu=[spent,production,review,closing].every(n=>Number.isSafeInteger(n)&&n>0)&&
      spent+production+review*audit.times.length+closing<=limits.cpuSeconds*1000&&production>=audit.cpuCalibration.preparation&&
      review>=audit.cpuCalibration.review
  }
  return {gates,projection,elapsed,used,...traceBytes?{traceBytes}:{},...scoped?{history,shared:contract.shared,confirmation:contract.confirmation}:{},reserve,ceiling,eligible:Object.values(gates).every(Boolean)}
}
const revision='WORLD-BASELINE-001/M02/NATURAL-1503-CONTINUE'
const retained=['independence-164-v1','independence-164-v2','independence-164-v3','independence-164-v4','independence-164-v5','independence-164-v6','independence-164-v7']
const work='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/natural-20261220-191620'
const storage={revision,shared:1170*mib,confirmation:128*mib,package:192*mib,
  history:70053200,priorRecords:69586695,records:24*mib}
const r2Storage={revision:'WORLD-BASELINE-001/M02/NATURAL-1483-R2',shared:976*mib,confirmation:128*mib,package:232*mib,
  history:50296223,priorRecords:49829718,records:24*mib}
const legacyStorage={revision:'WORLD-BASELINE-001/M02/NATURAL-1466-R1',shared:364*mib,confirmation:128*mib,package:128*mib,
  history:36000332,priorRecords:35533827,records:16*mib}
export function directoryBytes(folder){
  // After fsync the controller can remove a pinned staged file between
  // readdir and lstat. A retry must re-enumerate the entire tree. Never
  // turn inaccessible files into zero or ignore persistent aliasing.
  for(let attempt=0;;attempt++){
    try{return scanBytes(folder)}
    catch(error){
      const changing=relativeTransferPath(error.path,folder)
      const transient=changing&&['ENOENT','EPERM','EACCES','EBUSY'].includes(error.code)
      const rename=error.code==='ENOENT'&&/\.(pending|tmp)$/.test(error.path??'')
      if(attempt>=2||!transient&&!rename&&error.code!=='RECHECK_ATOMIC_PUBLICATION')throw error
    }
  }
}
function relativeTransferPath(file,folder){
  if(!file)return false
  const rel=path.relative(folder,file).split(path.sep).join('/')
  return /^_incoming-[a-f0-9-]{36}\/(first|last)\/[FJ]\/(arm\.json|research\.pt\.z)$/.test(rel)
}
function scanBytes(folder){
  const root=fs.lstatSync(folder)
  assert(root.isDirectory()&&!root.isSymbolicLink(),folder)
  return fs.readdirSync(folder,{recursive:true,withFileTypes:true}).reduce((sum,x)=>{
    assert(!x.isSymbolicLink()&&(x.isDirectory()||x.isFile()),x.name)
    if(!x.isFile())return sum
    const s=fs.lstatSync(x.parentPath+'/'+x.name)
    if(s.nlink===2)throw Object.assign(new Error('unexpected hard link '+x.name),{code:'RECHECK_ATOMIC_PUBLICATION'})
    assert(s.isFile()&&s.nlink===1)
    return sum+s.size
  },0)
}
export const researchRoom=(...args)=>withinRoom(legacyStorage,...args)
export const fullResearchRoom=(...args)=>withinRoom(r2Storage,...args)
const successorRoom=(...args)=>withinRoom(layout?read(policy).storageContract:storage,...args)
function withinRoom(contract,current,history,extra=0,reserve=0){
  for(const n of [current,history,extra,reserve])assert(Number.isSafeInteger(n)&&n>=0)
  const peak=current+extra+reserve
  const dedicated=layout?(id===timingId?contract.learning:contract.calibration):0
  const extraBytes=layout?contract.isolation+contract.engineeringTemporary+dedicated:0
  return peak<=contract.package&&peak+history+contract.confirmation+extraBytes<=contract.shared
}
// A CPU review cannot write to previous executions. Under the controller's
// exclusive lease, charge their verified sizes once, keep counting every byte
// of the active run, and reconcile before the review can be accepted.
let reviewAllocation
function reviewStorage(enter){
  assert(layout&&!!reviewAllocation!==enter)
  if(enter){
    const before=usage()
    reviewAllocation={retained:before.current-directoryBytes(dir),history:before.history}
  }else{
    const held=reviewAllocation
    reviewAllocation=null
    const after=usage()
    assert.equal(after.current-directoryBytes(dir),held.retained)
    assert.equal(after.history,held.history)
  }
}
function usage(){
  if(reviewAllocation)return {current:directoryBytes(dir)+reviewAllocation.retained,history:reviewAllocation.history}
  const records=layout?read(policy).storageContract.records:storage.records
  const current=(fs.existsSync(dir)?directoryBytes(dir):0)+records+(execution!==id?priorBytes(id,execution):0)
  if(layout){
    assert(directoryBytes(work)===94752227&&directoryBytes(authorityRoot)<=records)
    const history=[...retained,'independence-164-v8'].reduce((n,k)=>n+directoryBytes(runRoot(k)),758307705)
    assert(history>=1005408766)
    return {current,history}
  }
  // The old programme snapshot and isolated receipts already belong to the
  // original offset. Deduct their actual paths once, keep the unused reserve.
  const history=retained.reduce((n,k)=>n+directoryBytes(dir.replace(id,k)),storage.history)
  assert(history>=247106352,'missing research history')
  assert(directoryBytes(work)<=storage.priorRecords+storage.records,'work evidence allocation')
  return {current,history}
}
const pairedId='independence-164-v9'
const pairedRevision='WORLD-BASELINE-001/M02/NATURAL-1617-PAIRED'

// Derive the schedule from the bound study, never from the receipt being checked.
// A schedule is a consistency check only; it cannot issue an execution ticket.
export function pairedSchedule(binding){
  const short=binding.runId===timingId
  assert(short||binding.runId===pairedId)
  assert.equal(binding.revision,short?extension1634:pairedRevision)
  const plan=!short&&isContinuous(binding.storageContract?.revision)?
    continuousShape(binding.segments,binding.recovery?.window?.depth):researchShape('paired',short?[2,1]:[4,1])
  for(const [key,value] of Object.entries(plan))assert.deepEqual(binding[key],value,key)
  assert.deepEqual(binding.calls.instanceTrace,objectRequest)
  const cpu=expectedCalls(0)
  const frame=[cpu.G-2,0,cpu.native-2]
  const verify=[cpu.G+plan.arms.length*frame[0],0,cpu.native+plan.arms.length*frame[2]]
  const schedule={
    cpu:[cpu.G,cpu.D,cpu.native],verify,entrance:[2*frame[0]+1,3,2*frame[2]],
    next:frame,reload:[...frame],review:[1,0,1]
  }
  for(const phase of ['first','last']){
    const {G,D,native}=researchEndpoint(plan,phase).calls
    schedule[phase]=[G,D,native]
  }
  assert.deepEqual(binding.calls.schedule,schedule)
  return schedule
}

export function checkPreparationReceipt(x,phase,binding){
  if(binding!==undefined)assert.equal(x.runId,binding.runId,'preparation study identity')
  const paired=[timingId,pairedId].includes(x.runId)
  const reload=phase==='reload'
  let expected=expectedCalls(0)
  if(paired){
    assert(binding,'paired preparation requires the bound study')
    const schedule=pairedSchedule(binding)
    const [G,D,native]=reload?schedule.verify:schedule.cpu
    expected={G,D,native}
    if(reload){
      assert.deepEqual(Object.keys(x.effective).sort(),binding.arms)
      for(const arm of binding.arms)assert.equal(x.effective[arm].arm,arm)
    }else assert(!Object.hasOwn(x,'effective'))
  }else if(x.runId===id&&reload){
    expected={G:28,D:0,native:36}
  }
  assert(['cpu','reload'].includes(phase)&&x.phase===phase&&x.arm===(phase==='cpu'?'F':'J'))
  assert(x.prepared===true&&x.checkedReload===true&&x.cuda===false&&Number.isSafeInteger(x.forwards)&&x.forwards>0)
  assert.equal(x.status,'research_inputs_verified')
  assert.equal(x.executionState,'completed','CPU terminal cannot be registered')
  assert.deepEqual(x.calls,expected)
  assert.equal(x.forwards,x.calls.G)
  if(x.runId===id||paired){
    const terrain=[64,65,66,67,68,69,70,71,72,73,74,75,86,87,88,89,90,91]
    assert.deepEqual(x.graph.terrain,terrain)
    assert.deepEqual(x.readoutTerrain,phase==='reload'?{fit:terrain,native:terrain}:undefined)
  }
}
const controls=['remove002','move002','size002','remove036','remove038','renumber','type002']
export function expectedCalls(pairs,ordinary=0){
  const shared=2+3,local=7,extra=controls.length
  const G=shared+extra+1,native=local+extra+3
  if(!pairs)return {G:G+2,D:0,native:native+2} // partition and replay
  return {G:2*pairs+G+ordinary*(shared+3),D:3*pairs,native:3*pairs+native+ordinary*(local+3)}
}
function verifyArrays(hashes,expanded,b=read(policy)){
  const names=read(checked(b.inputs.budgetAudit)).arrays
  assert(Array.isArray(names),'missing budget array manifest')
  const expected=names.filter(x=>expanded||!(/^(native_|ground_|ctl_|soil_)/.test(x))||x.includes('remove'))
  assert.deepEqual(Object.keys(hashes).sort(),expected.sort())
  for(const value of Object.values(hashes))assert(/^[a-f0-9]{64}$/.test(value))
}
// Decode only sealed, lossless CHW observations. The evaluation regions never
// enter a model input. Distinct sites, not channels, determine applicability.
export function decodeObservation(raw,hashes,parent){
  const start=4+raw.readUInt32LE(0)
  assert(start>4&&start<=4+65536&&start<=raw.length,'observation header')
  const entries=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw.subarray(4,start)))
  assert(Array.isArray(entries)&&entries.length,'empty observation')
  let end=start,expanded=0
  const names=new Set()
  for(const entry of entries){
    assert(Array.isArray(entry)&&entry.length===5,'observation entry')
    const [name,shape,mode,length,digest]=entry
    assert(typeof name==='string'&&name&&!names.has(name)&&typeof mode==='string'&&mode)
    assert(Object.hasOwn(hashes,name)&&typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest)&&digest===hashes[name])
    names.add(name)
    assert(Array.isArray(shape)&&shape.length===3&&shape[0]===3)
    const [,h,w]=shape
    assert((h===128&&w===128)||(h===192&&w===256))
    assert(Number.isSafeInteger(length)&&length>0)
    end+=length
    expanded+=12*h*w
    assert(end<=raw.length&&expanded<=64*mib,'observation size')
  }
  assert(end===raw.length&&names.size===Object.keys(hashes).length)
  let pos=start
  const out=Object.create(null)
  for(const [name,shape,mode,length,digest] of entries){
    const [c,h,w]=shape,n=h*w,total=c*n
    const {engine,buffer:bytes}=inflateSync(raw.subarray(pos,pos+length),{info:true,maxOutputLength:4*total})
    assert(bytes.length===4*total&&engine.bytesWritten===length,'observation compression')
    pos+=length
    const east=mode.startsWith('east:')
    const base=mode==='xy'?null:mode.startsWith('@')?parent?.[mode.slice(1)]:out[east?mode.slice(5):mode]
    if(mode!=='xy')assert(base instanceof Float32Array&&base.length===total&&base.every(Number.isFinite))
    const anchor=base&&new Uint32Array(base.buffer,base.byteOffset,total)
    const bits=new Uint32Array(total)
    for(let i=0;i<total;i++){
      const z=bytes[i]|bytes[i+total]<<8|bytes[i+2*total]<<16|bytes[i+3*total]<<24
      const x=i%w,top=i%n>=w
      bits[i]=((z>>>1)^-(z&1))+(x?bits[i-1]:0)+(top?bits[i-w]:0)-(x&&top?bits[i-w-1]:0)
    }
    if(anchor)for(let i=0;i<total;i++)bits[i]+=anchor[east?i-i%w+(i%w+40)%w:i]
    assert.equal(sha(bits),digest)
    out[name]=new Float32Array(bits.buffer)
    assert(out[name].every(Number.isFinite))
  }
  assert.equal(pos,raw.length)
  assert.deepEqual(Object.keys(out).sort(),Object.keys(hashes).sort())
  return out
}

function spatialScore({positions,key,scale},frame){
  const width=scale===1?128:256,p=frame[scale===1?key:'fit'],n=p.length/3
  const l=i=>.2126*p[i]+.7152*p[i+n]+.0722*p[i+n*2]
  assert([1,4].includes(scale)&&n===(scale===1?16384:49152)&&positions.length)
  const distinct=new Set()
  let mae=0,mass=0
  const edge=[],body=[]
  for(const [i,b,e,r,g,blue,dy,dx] of positions){
    assert(Number.isSafeInteger(i)&&i>=width&&i<n-width&&i%width>0&&i%width<width-1&&
      [b,e,r,g,blue,dy,dx].every(Number.isFinite)&&b>0&&b<=1&&e>=0&&e<=b&&!distinct.has(i),'invalid scoring site')
    distinct.add(i)
    const y=(l(i+width)-l(i-width))/2,x=(l(i+1)-l(i-1))/2
    const error=(Math.abs(y-dy)+Math.abs(x-dx))/2
    mae+=b*(Math.abs(p[i]-r)+Math.abs(p[i+n]-g)+Math.abs(p[i+2*n]-blue))/3
    mass+=b
    body.push([b,l(i),.2126*r+.7152*g+.0722*blue,error])
    if(e)edge.push([e,y,dy,error],[e,x,dx,error])
  }
  function stats(rows,sites){
    assert(sites>0,'empty score mask')
    const weight=rows.reduce((a,[m])=>a+m,0)
    const mean=fn=>rows.reduce((a,[m,x,y,v])=>a+m*fn(x,y,v),0)/weight
    const x0=mean(x=>x),y0=mean((x,y)=>y)
    const sx=Math.sqrt(mean(x=>(x-x0)**2)),sy=Math.sqrt(mean((x,y)=>(y-y0)**2))
    const corr=sites>=16&&Math.min(sx,sy)>=1e-9?mean((x,y)=>(x-x0)*(y-y0))/(sx*sy):null
    return {sites,corr,error:mean((x,y,v)=>v)}
  }
  return {key,scale,mae:mae/mass,edge:stats(edge,edge.length/2),body:stats(body,body.length)}
}

export function driftViolation(value,reindex=false){
  assert(Number.isFinite(value)&&value>=0)
  return reindex?value>=1/255:value>1/255
}
function verifyEastOverlap(frame){
  for(const [left,right] of [['002','native_originEast'],['native_move002','native_moveEast'],
    ['terrain002','ground_originEast'],['ground_move002','ground_moveEast']]){
    const west=frame[left],east=frame[right]
    for(const plane of [west,east])assert(plane instanceof Float32Array&&
      plane.length===3*128*128&&plane.every(Number.isFinite),'invalid east control '+right)
    for(let row=0;row<east.length;row+=128)for(let i=row;i<row+88;i++)
      assert(Math.abs(Math.fround(west[i+40]-east[i]))<Math.fround(1e-5),'native east overlap mismatch '+right)
  }
}

function neighborDrift(frame,{windows,footprints},expanded){
  assert.deepEqual(Object.keys(footprints).sort(),Array.from({length:52},(_,i)=>String(i+1).padStart(3,'0')))
  for(const box of Object.values(footprints)){
    const [x,y,w,h]=box
    assert(box.length===4&&box.every(Number.isSafeInteger)&&x>=0&&y>=0&&w>0&&h>0&&x+w<=1024&&y+h<=768)
  }
  const failures=[]
  let max=0,worst=null,checks=0
  const names=expanded?[...controls,'moveEast']:controls.filter(k=>k.startsWith('remove'))
  for(const name of names){
    const east=name==='moveEast'
    const target=name.endsWith('036')?'036':name.endsWith('038')?'038':'002'
    const [left,y0]=windows[target]
    const x0=east?left+40:left
    assert(Number.isInteger(left)&&Number.isInteger(y0)&&left>=0&&y0>=0&&x0<=896&&y0<=640)
    const views=[[1,frame[east?'native_originEast':target],frame['native_'+name]]]
    if(!east)views.push([4,frame.fit,frame['ctl_'+name]])
    for(const [scale,a,b] of views){
      for(const data of [a,b])assert(data instanceof Float32Array&&
        data.length===(scale===1?128*128:256*192)*3&&data.every(Number.isFinite),'invalid control '+name)
      if(east)verifyEastOverlap(frame)
      if(name==='renumber'){
        let peak=0,fp32Peak=0
        const n=a.length/3,f=Math.fround
        for(let i=0;i<n;i++){
          const r=Math.abs(a[i]-b[i]),g=Math.abs(a[i+n]-b[i+n]),blue=Math.abs(a[i+n*2]-b[i+n*2])
          peak=Math.max(peak,(r+g+blue)/3)
          const rg=f(f(r)+f(g))
          fp32Peak=Math.max(fp32Peak,f(f(rg+f(blue))/3))
        }
        if(driftViolation(peak,true)||driftViolation(fp32Peak,true))
          failures.push({name,key:'all',scale,peak,fp32Peak})
      }
    }
    // The west interior already owns the shared 64 valid columns.
    const start=x0+(east?116-40:12)
    for(const [key,[x,y,w,h]] of Object.entries(footprints)){
      if(key===target)continue
      for(const [scale,a,b] of views){
        const n=a.length/3
        let sum=0,count=0
        for(let v=y;v<y+h;v++)for(let u=x;u<x+w;u++){
          if(scale===1&&(u<start||v<y0+12||u>=x0+116||v>=y0+116))continue
          const i=scale===1?(v-y0)*128+u-x0:(v>>2)*256+(u>>2)
          for(let j=i;j<a.length;j+=n)sum+=Math.abs(a[j]-b[j])
          count++
        }
        if(!count)continue
        const drift=sum/(count*3)
        assert(Number.isFinite(drift))
        checks++
        const record={name,key,scale,count,drift}
        if(drift>max){max=drift;worst=record}
        if(driftViolation(drift))failures.push(record)
      }
    }
  }
  return {checks,max,worst,failures}
}

export function researchScores(frame,zones,expanded=true){
  assert.deepEqual(zones.cells.map(x=>x.key+'/'+x.scale).sort(),['002/1','002/4','036/1','036/4','038/1','038/4'])
  return {cells:zones.cells.map(x=>spatialScore(x,frame)),neighbors:neighborDrift(frame,zones,expanded)}
}

// The original rejection thresholds are retained for both B10 and the
// effective zero. A learning signal permits further study, never acceptance.
export function learningEvidence(before,after){
  const tests=after.cells.map((cell,i)=>{
    const prev=before.cells[i]
    assert(prev.key===cell.key&&prev.scale===cell.scale)
    const gains={}
    for(const key of ['edge','body']){
      const a=prev[key],b=cell[key]
      const rise=a.corr===null||b.corr===null?null:b.corr-a.corr
      const drop=a.error-b.error
      assert(Number.isFinite(drop)&&(rise===null||Number.isFinite(rise)))
      gains[key]={rise,drop,signal:rise!==null&&rise>0&&drop>0,threshold:rise!==null&&rise>.02&&drop>.001}
    }
    const reduction=prev.mae-cell.mae
    assert(Number.isFinite(reduction))
    return {key:cell.key,scale:cell.scale,reduction,...gains,
      signal:reduction>1/255||reduction>0&&(gains.body.signal||gains.edge.signal)}
  })
  return {tests,learning:tests.some(x=>x.signal),protected:before.neighbors.failures.length===0&&after.neighbors.failures.length===0}
}

// Alternatives are only for non-consuming preflight, never a ticket change.
function validResearchSegments(mode,segments){
  if(!Array.isArray(segments))return false
  if(mode==='observe')return segments.length===1&&segments[0]===0
  return ['single','paired'].includes(mode)&&[1,2].includes(segments.length)&&
    [...segments].every(n=>Number.isInteger(n)&&n>0&&n<=10)
}

// Two serial jobs, four full observations per arm. Depth is selected only
// after timing, then pinned by the policy. A split is never a new B10 start.
export function continuousShape(segments,depth=0){
  assert(Array.isArray(segments)&&segments.length===2&&segments.every(Number.isSafeInteger))
  const [first,last]=segments,total=first+last
  assert(Number.isSafeInteger(depth)&&depth>=0&&first>=2&&last>=1&&depth+total<=97,'continuous depth')
  const origin=10+depth,stops=[origin+first,origin+total]
  return {mode:'paired',segments,arms:['F','J'],observations:[10,origin+1,...stops],stops,pairsPerArm:total,budget:2*total}
}

export function researchShape(mode,segments){
  assert(validResearchSegments(mode,segments))
  const arms=mode==='paired'?['F','J']:['J']
  const end=segments.reduce((a,n)=>a+n,10)
  const stops=segments.map((_,i)=>10+segments.slice(0,i+1).reduce((a,b)=>a+b,0))
  const observations=[...new Set([10,11,15,20,25,30,...stops,...stops.map((n,i)=>n-segments[i]+1)])]
    .filter(n=>n<=end).sort((a,b)=>a-b)
  return {mode,segments,arms,observations,stops,pairsPerArm:end-10,budget:(end-10)*arms.length}
}
// CPU preparation, GPU entrance and replay have separate counters. The
// endpoint of an observation-only job is the switched frame, even at B10.
export function researchEndpoint(plan,phase){
  const index=['first','last'].indexOf(phase)
  assert(index>=0&&index<plan.stops.length,'unregistered segment')
  const start=index?plan.stops[0]:plan.stops[0]-plan.segments[0],end=plan.stops[index]
  assert.equal(end-start,plan.segments[index])
  const ordinary=plan.observations.filter(n=>start<n&&n<end).length
  if(plan.mode==='observe'){
    assert(index===0&&end===10&&plan.stops.length===1)
    return {start,end,tag:'zero',calls:{G:0,D:0,native:0}}
  }
  assert(end>start)
  return {start,end,tag:String(end),calls:expectedCalls(end-start,ordinary)}
}

// Same full-frame fallback and checkpoint as the pinned feasibility receipt.
// Apply only to the three-subject estimate using this cost basis.
const objectStorageFloor={frame:3171459,checkpoint:23059987,other:6*mib}

// Non-consuming floor only. The bound peak, transient publication costs
// and all cumulative checks still apply. Count the two shared B10 frames,
// each arm's CPU and GPU effective zeros, and all reached GPU observations.
function plannedStorage(plan,sizes,recordLimit=storage.records){
  const {frame,checkpoint,trace,other,records}=sizes??{}
  if(![frame,checkpoint,other,records].every(n=>Number.isSafeInteger(n)&&n>0)||
    !Number.isSafeInteger(trace)||trace<0)return null
  if(Object.hasOwn(sizes,'instanceTrace')){
    const request=sizes.instanceTrace
    if(!isDeepStrictEqual(request,rockRequest)&&!isDeepStrictEqual(request,objectRequest))return null
    if(trace<instanceTraceBytes(request))return null
    if(request.schema===objectRequest.schema&&(records!==recordLimit||
      frame<objectStorageFloor.frame||checkpoint<objectStorageFloor.checkpoint||
      other<objectStorageFloor.other))return null
  }
  const frames=2+plan.arms.length*(plan.observations.length+1)
  const checkpoints=plan.arms.length*plan.segments.length
  const nominal=frames*frame+checkpoints*checkpoint+trace+other
  if(!Number.isSafeInteger(nominal*11))return null
  const minimum=Math.ceil(nominal*11/10)+records+73*mib
  return Number.isSafeInteger(minimum)?{frames,checkpoints,minimum}:null
}

// Both Node test reporters appear in the retained receipts. Only direct
// children of the original temporary directory are eligible for this audit.
export function retainedResearchRoots(logs,parent){
  const roots=new Set()
  for(const log of logs)for(const line of log.split(/\r?\n/)){
    if(!line.includes('retained private '))continue
    const entry=/^(?:ℹ|#) retained private (?:fixture|recovery evidence): ([^;]+)(?:; accounted I\/O: \d+\/\d+ bytes)?$/.exec(line)
    assert(entry,'unrecognized retention receipt')
    const folder=entry[1].replaceAll('\\\\','\\')
    const name=path.basename(folder)
    assert(/^[a-z0-9-]+-[a-zA-Z0-9]{6}$/.test(name)&&folder===path.join(parent,name),'invalid fixture root')
    roots.add(folder)
  }
  return [...roots].sort()
}

// Meter legacy evidence only. Do not open symbolic link destinations or
// subtract hard-linked files. Live research writes still reject links.
export function retainedResearchBytes(roots){
  const paths=new Set()
  for(const root of roots){
    const stat=fs.lstatSync(root)
    assert(stat.isDirectory()&&!stat.isSymbolicLink(),'missing or linked root')
    paths.add(fs.realpathSync.native(root))
  }
  for(const root of paths){
    let base=path.dirname(root)
    while(base!==path.dirname(base)){
      assert(!paths.has(base),'overlapping research roots')
      base=path.dirname(base)
    }
  }
  const todo=[...paths]
  let bytes=0,links=0,files=0
  while(todo.length){
    const root=todo.pop()
    for(const name of fs.readdirSync(root)){
      const file=path.join(root,name)
      const stat=fs.lstatSync(file)
      if(stat.isSymbolicLink())links++
      else if(stat.isDirectory()){todo.push(file);continue}
      else{assert(stat.isFile(),'unknown file type');files++}
      bytes+=stat.size
      assert(Number.isSafeInteger(bytes))
    }
  }
  return {roots:paths.size,bytes,links,files}
}

// Non-consuming forecast for the verified v8 closure. The old offset
// includes programme snapshots outside the record directory. Preserve it
// and the entire record allocation, even when a few bytes are unused.
export function successorStorage({runs,review,scratch,fixtures,work:workBytes},sizes){
  const history=storage.history,records=storage.records
  const recordsLeft=storage.priorRecords+records-workBytes
  const retained=runs+review+scratch+fixtures+history+records
  assert([runs,review,scratch,fixtures,workBytes,retained].every(v=>Number.isSafeInteger(v)&&v>0))
  assert(recordsLeft>=0&&sizes.records===records)
  const bound=storage.shared,ceiling=1280*mib,confirmation=storage.confirmation
  const bytes=bound-retained-confirmation
  const minimum={},short={}
  let evaluated=0
  function measure(mode,segments){
    const cost=plannedStorage(researchShape(mode,segments),sizes)
    assert(cost,'missing footprint estimate')
    minimum[mode]=Math.min(minimum[mode]??Infinity,cost.minimum)
    evaluated++
  }
  measure('observe',[0])
  for(const mode of ['single','paired'])for(let n=1;n<=10;n++){
    measure(mode,[n])
    for(let m=1;m<=10;m++)measure(mode,[n,m])
  }
  for(const [key,peak] of Object.entries(minimum))short[key]=Math.max(0,peak-bytes)
  return {retained,bound,ceiling,confirmation,bytes,recordsLeft,minimum,short,evaluated,approval:false}
}

// Forecast a *new* isolated checkout's scratch from the four retained
// measurements. Historical scratch (including every cache) remains charged.
// The optional cache-free case is a sensitivity check, never a measured run.
function measuredIsolation({scratch,samples,peak}={}){
  // Same order as the four non-absent roots in the pinned storage receipt.
  const floors=[55567683,55511700,55515982,55509285]
  if(!Array.isArray(samples)||samples.length!==floors.length||
    !Number.isSafeInteger(scratch)||peak!==undefined&&(!Number.isSafeInteger(peak)||peak<=0))return null
  let sum=0,full=peak??0,disabled=0
  for(const [i,sample] of samples.entries()){
    if(!Array.isArray(sample)||sample.length!==2)return null
    const [total,cache]=sample
    if(!Number.isSafeInteger(total)||total<floors[i]||!Number.isSafeInteger(cache)||cache<=0||cache>=total)return null
    sum+=total
    full=Math.max(full,total)
    disabled=Math.max(disabled,total-cache)
  }
  return sum===scratch?{full,disabled}:null
}

// Read-only sensitivity for one frozen zero-step checkpoint. Neither sparse
// bound covers every input. Never feed these rows back into plannedStorage.
function frozenObservation(sizes,meter,isolation,rawFrame){
  const cost=plannedStorage(researchShape('observe',[0]),sizes)
  assert(cost&&cost.checkpoints===1&&cost.minimum===meter.minimum.observe)
  const {records,other,trace}=sizes
  const staging=mib,protection=72*mib
  function row(frame,checkpoint){
    const files=cost.frames*frame+checkpoint+trace+other
    const margin=Math.ceil(files*11/10)-files
    const total=files+margin+records+staging+protection+isolation
    assert(Number.isSafeInteger(files*11)&&Number.isSafeInteger(total))
    return {frame,checkpoint,files,margin,total,short:Math.max(0,total-meter.bytes),
      ceilingBalance:meter.ceiling-meter.retained-meter.confirmation-total}
  }
  const aligned=12+26286*20+(32768-26286)*1029
  const spans=369*4,literals=32*mib-(29936544-spans*63)
  const runs=12+literals+5*(Math.floor(literals/65535)+spans+1)+20*spans+32*mib/512
  function cases(frame){
    return {fallback:row(frame,sizes.checkpoint),aligned:row(frame,aligned),runs:row(frame,runs)}
  }
  const historicalFrame=cases(sizes.frame)
  assert.equal(historicalFrame.fallback.total,cost.minimum+isolation)
  return {frames:cost.frames,trace,other,records,staging,protection,isolation,
    historicalFrame,expanded:cases(rawFrame),approval:false}
}

export function isolatedStorage(inputs,sizes,samples,expanded){
  const measured=measuredIsolation({scratch:inputs.scratch,samples})
  assert(measured,'missing or inconsistent isolation evidence')
  const {full,disabled}=measured
  assert(Number.isSafeInteger(expanded)&&expanded>=sizes.frame&&expanded<=64*mib)
  const rawFrameBytes=expanded+65536
  const estimate=successorStorage(inputs,sizes)
  const raw=successorStorage(inputs,{...sizes,frame:rawFrameBytes})
  function forecast(meter,bytes){
    const result={bytes}
    for(const [mode,minimum] of Object.entries(meter.minimum)){
      const total=minimum+bytes
      assert(Number.isSafeInteger(total))
      result[mode]={total,short:Math.max(0,total-meter.bytes),
        ceilingBalance:meter.ceiling-meter.retained-meter.confirmation-total}
    }
    return result
  }
  return {count:samples.length,scratch:inputs.scratch,samples:samples.map(row=>[...row]),
    ...(isDeepStrictEqual(sizes.instanceTrace,objectRequest)?
      {frozen:frozenObservation(sizes,estimate,full,rawFrameBytes)}:{}),
    rawFrameBytes,withCache:forecast(estimate,full),
    withoutCache:forecast(estimate,disabled),rawWithoutCache:forecast(raw,disabled),approval:false}
}

// This is a read-only estimate anchored to the v8 closing receipt. It
// does not widen v8's contract or create an identity for the next study.
function readSuccessorStorage(){
  const base=work+'/NATURAL-1503-CONTINUE/'
  let section='closure'
  try{
    const load=(name,sha256)=>read(checked({path:base+name+'.json',sha256}))
    const closed=closedReadout()
    const catalog=load('attribution/storage','8e957b07495d2fcb00595894f7dddd9aff7437b7ffb125e8c466a76d138b885a')
    const sample=load('instance-trace/feasibility','2a8f8973b06c413aec48953756c8423ca09f4910672aad05063f8eb0875f48af')
    assert.equal(closed.runId,id)
    assert.deepEqual(catalog.contract,storage)
    assert.equal(closed.account.ceiling.bytes,1280*mib)
    assert.equal(read(checked(closed.registry)).activeExecution,null)
    for(const file of closed.files)checked(file)
    section='receipts'
    const logs=[
      'console/full','console/initial','console/successor','console/v4-regression','stage4','stage4R1','targeted5','tests','testsR1',
      ...['console1','console2','console3','console4','stage4R2','testsR2'].map(n=>'NATURAL-1483-R2/'+n),
      ...['creation/special','instance-trace/liveCore','instance-trace/liveCoreQuiet','instance-trace/liveTests',
        'instance-trace/p1Node','instance-trace/p2Node','readout/hostCore','readout/hostTests','readout/hostTestsQuiet']
        .map(n=>'NATURAL-1503-CONTINUE/'+n)
    ].map(n=>n+'.out').sort().map(name=>[name,fs.readFileSync(work+'/'+name)])
    const digest=sha(JSON.stringify(logs.map(([name,bytes])=>[name,sha(bytes)])))
    assert.equal(digest,'a158316f9327a9d777c154acf7513913a654b1acc658b031a5b1f90acf2cb265')
    const fixtures=retainedResearchRoots(logs.map(([,b])=>b.toString('utf8')),tmpdir())
    assert.equal(fixtures.length,2189)
    section='retained'
    const studies=[...retained,id].map(run=>dir.replace(id,run))
    const scratch=catalog.trialsRead.filter(t=>!t.absent)
    const groups={fixtures,scratch:scratch.map(t=>t.dir),review:[catalog.reviewRoot],runs:studies,work:[work]}
    const measured={}
    for(const [key,roots] of Object.entries(groups)){
      const result=retainedResearchBytes(roots)
      assert.equal(result.roots,roots.length)
      assert.equal(result.links,key==='scratch'?scratch.reduce((sum,r)=>sum+r.links,0):0)
      measured[key]=result
    }
    const totals=Object.fromEntries(Object.entries(measured).map(([key,t])=>[key,t.bytes]))
    assert(totals.fixtures>=160620524&&totals.scratch>=catalog.temp&&totals.review>=catalog.isolated)
    assert(totals.runs>=catalog.currentRuns.reduce((a,b)=>a+b)&&totals.work>=catalog.workRoot)
    section='estimate'
    assert.equal(sample.frame,objectStorageFloor.frame)
    assert.equal(sample.cp,objectStorageFloor.checkpoint)
    const sizes={...objectStorageFloor,trace:sample.trace,records:storage.records}
    const estimate=successorStorage(totals,sizes)
    const trace=instanceTraceBytes(objectRequest)
    const {minimum,short,evaluated}=successorStorage(totals,{...sizes,trace,instanceTrace:objectRequest})
    section='isolation'
    const samples=scratch.map(t=>{
      const root=retainedResearchBytes([t.dir])
      const cache=retainedResearchBytes([path.join(t.dir,'node-compile-cache')])
      assert(root.bytes>=t.logicalBytes&&root.links===t.links&&cache.links===0&&cache.files>0)
      return [root.bytes,cache.bytes]
    })
    const frames=closed.files.filter(f=>f.path.includes('/frame-')&&f.path.endsWith('.bin'))
    assert.equal(frames.length,10)
    const expanded=Math.max(...frames.map(f=>{
      const raw=fs.readFileSync(f.path)
      assert.equal(sha(raw),f.sha256)
      const end=4+raw.readUInt32LE(0)
      assert(end<=raw.length&&end<=65540)
      const entries=JSON.parse(raw.subarray(4,end))
      return entries.reduce((sum,[,[c,h,w]])=>{
        assert(c===3&&(h===128&&w===128||h===192&&w===256))
        return sum+4*c*h*w
      },0)
    }))
    const isolation=isolatedStorage(totals,{...sizes,trace,instanceTrace:objectRequest},samples,expanded)
    const proposal={schema:objectRequest.schema,trace,minimum,short,evaluated,isolation,approval:false}
    assert.equal(read(checked(closed.registry)).activeExecution,null)
    return {source:id,verified:true,receiptDigest:digest,measured,sizes,...estimate,proposal}
  }catch{
    return {source:id,verified:false,reason:section,approval:false}
  }
}

// Cost proposals have no authority to select an execution identity. Preserve
// codec choices and reject an incompatible proposal before ranking it.
function selectedEncodings(plan,shape){
  const selected={}
  if(Object.hasOwn(plan,'checkpointEncoding')){
    if(plan.checkpointEncoding!=='B10-bits-frozen-v1'||shape.mode!=='observe')return null
    for(const key of ['arms','observations','stops','pairsPerArm','budget']){
      if(Object.hasOwn(plan,key)&&!isDeepStrictEqual(plan[key],shape[key]))return null
    }
    selected.checkpointEncoding=plan.checkpointEncoding
  }
  if(Object.hasOwn(plan,'zeroEncoding')){
    if(plan.zeroEncoding!==zeroEncoding)return null
    selected.zeroEncoding=plan.zeroEncoding
  }
  const inputs=plan.inputs??{}
  if(Object.hasOwn(plan,'commonEncoding')){
    if(plan.commonEncoding!==commonEncoding||
      !isDeepStrictEqual(inputs.commonCpuFrame,commonSources.cpu)||
      !isDeepStrictEqual(inputs.commonGpuFrame,commonSources.gpu))return null
    selected.commonEncoding=plan.commonEncoding
    selected.inputs=structuredClone({commonCpuFrame:inputs.commonCpuFrame,commonGpuFrame:inputs.commonGpuFrame})
  }else if(Object.hasOwn(inputs,'commonCpuFrame')||Object.hasOwn(inputs,'commonGpuFrame'))return null
  return selected
}

// This is a non-consuming estimate. No estimate is a grant or a timing receipt.
const pairedStorage={
  revision:pairedRevision,shared:1792*mib,package:544*mib,confirmation:128*mib,
  records:24*mib,protection:72*mib,failureWithinProtection:64*mib,staging:mib,
  isolation:64*mib,isolationMaximum:72*mib,engineeringTemporary:80*mib
}
// Hash an immutable source through the descriptor that was checked. The
// registered .runtime root may itself be relocated; children may not be links.
export function auditedSource(root,item,inspect){
  assert(item.check==='bound-hash'&&item.bound===item.sha256,'unapproved source')
  assert(Object.hasOwn(item,'f')&&/^(\.runtime\/ai-painter|data|scripts\/windows)\//.test(item.f))
  const parts=item.f.split('/')
  assert(parts.every(k=>k&&k!=='.'&&k!=='..'&&!/[\\:\0]/.test(k)),'unsafe relative path')
  const start=parts[0]==='.runtime'?path.join(root,parts.shift()):root
  const base=fs.realpathSync(start)
  let source=base
  for(const part of parts){
    source=path.join(source,part)
    assert(!fs.lstatSync(source).isSymbolicLink()&&fs.realpathSync(source)===source,'linked source')
  }
  const check=s=>{
    assert(s.isFile()&&s.nlink===1n&&s.dev+'.'+s.ino===item.identity&&s.mtimeNs.toString()===item.mtime&&
      s.size===BigInt(item.bytes),'replaced source')
  }
  check(fs.lstatSync(source,{bigint:true}))
  const fd=fs.openSync(source,'r')
  try{
    const verify=()=>{
      check(fs.fstatSync(fd,{bigint:true}))
      const buf=Buffer.allocUnsafe(256*1024),hash=createHash('sha256')
      let pos=0,n
      while((n=fs.readSync(fd,buf,0,buf.length,pos))>0){hash.update(buf.subarray(0,n));pos+=n}
      assert(pos===item.bytes&&hash.digest('hex')===item.sha256,'source hash')
      check(fs.fstatSync(fd,{bigint:true}))
      check(fs.lstatSync(source,{bigint:true}))
      assert(fs.realpathSync(source)===source&&fs.realpathSync(start)===base,'replaced source path')
    }
    verify()
    if(inspect){
      try{assert.equal(inspect(fd),undefined,'synchronous source inspection only')}finally{verify()}
    }
  }finally{fs.closeSync(fd)}
}

// The owner delta is a ceiling, not an executable ticket. Both consumers use
// the same byte accounting, including the previous 64 -> 72 MiB allowance.
const extension1625='WORLD-BASELINE-001/M02/1625-A'
const calibrationId='independence-164-calibration-v1'
const extension1634='WORLD-BASELINE-001/M02/1634-B'
const timingId='independence-164-timing-v1'
function isolationMaximum(revision){
  assert([extension1625,extension1634,extension1642,extension1644].includes(revision))
  return revision===extension1644?4096:revision===extension1642?2816:revision===extension1634?2048:1024
}

const authorityRoot=work+'-NATURAL-1617-PAIRED'
const authorityHash='89eae93ba987b390c640866985313582a3a67c6cadc324487e0b92296470e99e'
const authorityReadback='f86d513137ac737b46c8fbfbd76332a77faf62d47d22d68684ed2aebb8aba9e5'

const storageK='WORLD-BASELINE-001/M02/1673-K'
const storageKPin='7d69ded65b47aa2dc2ae51393fdf3595dd021d6cbf5ddf9f8d241a25cb4d1c8a'
const storageBase={learning:2176,records:48,shared:8088,maximum:8192,isolation:4096,
  calibration:640,engineeringTemporary:80,confirmation:128}

// The reserve belongs to the purpose, across both arms and all windows.
// Encoded evidence persists. Staging, raw buffers, and closing space are reused.
export function remainingStorageDemand(sizes,retained,stages,depth){
  ordinaryEnvelope(stages,depth)
  assert(stages.length%2===0&&Number.isSafeInteger(retained)&&retained>=0)
  const windows=stages.length/2
  const stageCopy=Math.max(sizes.checkpoint+8*mib,7*6*mib+sizes.trace+sizes.other)
  const perArm=6*6*mib+2*sizes.checkpoint
  const durable=2*perArm+sizes.trace+sizes.other+32*mib
  const live=encodedPeak(sizes)-sizes.records-73*mib
  assert.equal(live,Math.ceil((durable+stageCopy+sizes.frame)*11/10))
  const held=Math.ceil(durable*11/10)
  const peak=retained+(windows?live+(windows-1)*held:0)+73*mib
  assert(Number.isSafeInteger(peak))
  return {windows,retained,perArm:perArm*windows,heldPerWindow:held,stageCopy,raw:sizes.frame,
    close:73*mib,withoutRecords:peak}
}

export function storageDelta(current,need){
  const next={},increase={}
  const charge=(k,n)=>{
    assert(Number.isSafeInteger(n)&&n>=0&&Number.isSafeInteger(current[k])&&current[k]>=storageBase[k],k)
    next[k]=Math.max(current[k],Math.ceil(n/mib))
    increase[k]=next[k]-current[k]
    assert(Number.isSafeInteger(next[k]*mib))
  }
  for(const key of ['records','isolation','calibration','engineeringTemporary','confirmation'])charge(key,need[key])
  assert.equal(next.confirmation,128)
  assert(Number.isSafeInteger(need.withoutRecords)&&need.withoutRecords>=0)
  assert(Number.isSafeInteger(need.history)&&need.history>=1005408766)
  charge('learning',need.withoutRecords+next.records*mib)
  const peak=need.history+(next.confirmation+next.isolation+next.learning+next.calibration+next.engineeringTemporary)*mib
  charge('shared',peak)
  charge('maximum',next.shared*mib)
  return {next,increase,peak}
}

function amendedAllocation(measurement,runId,revision){
  assert.equal(revision,extension1644)
  assert([timingId,pairedId].includes(runId))
  const {logical,physical,calibrationBytes,retained,extension}=measurement
  assert.deepEqual(Object.keys(measurement).sort(),['calibrationBytes','extension','logical','physical','retained'])
  const {scope,authority,current,need}=extension
  assert(scope===storageK&&authority===storageKPin)
  assert([logical,physical,calibrationBytes].every(n=>Number.isSafeInteger(n)&&n>0))
  assert.equal(need.isolation,Math.max(logical,physical))
  assert.equal(need.calibration,calibrationBytes)
  assert.equal(need.history,retained)
  const {next}=storageDelta(current,need)
  const result={...pairedStorage,revision,adjustment:storageK}
  for(const k of Object.keys(storageBase))result[k]=next[k]*mib
  result.package=runId===pairedId?result.learning:result.calibration
  result.isolationMaximum=result.isolation
  return result
}

export function pairedAllocation(measurement,runId,revision=extension1625){
  if(measurement?.extension)return amendedAllocation(measurement,runId,revision)
  const maximum=isolationMaximum(revision)
  const dedicated=revision===extension1625?calibrationId:timingId
  assert([pairedId,dedicated].includes(runId),'unregistered purpose')
  const {logical,physical,retained,calibrationBytes}=measurement
  assert.deepEqual(Object.keys(measurement).sort(),['calibrationBytes','logical','physical','retained'])
  assert([logical,physical,retained,calibrationBytes].every(n=>Number.isSafeInteger(n)&&n>=0))
  assert(logical>0&&retained>=1005408766,'missing source or history')
  const I=Math.max(64,Math.ceil(Math.max(logical,physical)/mib))
  const C=Math.ceil(calibrationBytes/mib)
  assert(I<=maximum&&C<=640&&(!C||calibrationBytes>=97*mib),'isolation or calibration bound')
  assert(runId!==dedicated||C>0,'no calibration reservation')
  // Round up once, without counting a previous package or the record space twice.
  if(isContinuous(revision))assert.equal(calibrationBytes,640*mib,'protected timing reserve')
  const shared=Math.min(revision===extension1644?8192:4408,1792+C+Math.max(0,I-72))*mib
  assert(shared<=(2360+maximum)*mib&&retained+(128+80+544+C+I)*mib<=shared,'cumulative bound')
  return {...pairedStorage,revision,shared,isolation:I*mib,isolationMaximum:maximum*mib,
    package:(runId===pairedId?544:C)*mib,calibration:C*mib,learning:544*mib}
}

// Combine the frozen integration inventory with the actual worker's source
// bindings. Inclusion in the byte total never confers access to a file.
export function loaderExposure(inventory,supplement,tracked,reference,revision=extension1625){
  const byName=new Map(inventory.rows.map(row=>[row.f,row]))
  const identities=new Set(inventory.rows.map(row=>row.identity))
  assert.equal(byName.size,inventory.rows.length)
  assert.equal(identities.size,inventory.rows.length)
  const supplied=new Set()
  let overlaps=0,addedBytes=0,trackedBytes=0,addedFiles=0
  for(const row of supplement.records){
    const {path:name,identity,bytes,sha256,known}=row
    assert(!supplied.has(name)&&Number.isSafeInteger(bytes)&&bytes>0&&typeof name==='string'&&
      /^(data|\.runtime\/ai-painter)\//.test(name)&&!name.split('/').some(x=>!x||x==='.'||x==='..'||/[\\:\0]/.test(x)))
    supplied.add(name)
    const prior=byName.get(name)
    if(prior){
      assert.equal(prior.identity,identity)
      assert.equal(prior.bytes,bytes)
      assert.equal(prior.sha256,sha256)
      assert.equal(prior.check,known)
      overlaps++
      continue
    }
    assert.equal(known,'new-reference')
    assert(!identities.has(identity),'source identity alias')
    identities.add(identity)
    addedFiles++
    addedBytes+=bytes
    if(tracked.has(name)){
      assert.deepEqual(reference(name),{path:name,bytes,sha256})
      trackedBytes+=bytes
    }
  }
  const projected=inventory.count.bytes+addedBytes-trackedBytes
  assert(Number.isSafeInteger(projected)&&projected>=inventory.count.bytes)
  return {overlaps,addedFiles,addedBytes,trackedBytes,additional:addedBytes-trackedBytes,
    listed:identities.size,projected,over:Math.max(0,projected-isolationMaximum(revision)*mib)}
}

// Reuse the actual managed worker forecast. Only the exact inherited entry
// receipts are JSON readers here. The other sources remain metadata only.
export function pairedWorkerForecast(programBase,records,availableBytes,root=process.cwd()){
  const entries=records.filter(r=>r.roles.some(role=>['entry','programBase','base'].includes(role)))
  const available=new Map(entries.map(r=>[r.path,r]))
  assert.equal(available.size,entries.length)
  const readSource=(ref,role)=>{
    const item=available.get(ref.path)
    assert(item&&item.roles.includes(role),'unlisted entry source')
    assert.equal(ref.sha256,item.sha256)
    assert(ref.bytes===undefined||ref.bytes===item.bytes)
    assert(item.bytes<=2*mib)
    let result
    auditedSource(root,{...item,f:item.path,bound:ref.sha256,check:'bound-hash'},fd=>{
      const raw=fs.readFileSync(fd)
      assert.equal(sha(raw),ref.sha256)
      result=JSON.parse(raw)
    })
    available.delete(ref.path)
    return result
  }
  const qualification=readSource(programBase,'programBase')
  const base=readSource(qualification.base,'base')
  assert.equal(base.runId,qualification.candidate)
  const checkedInputs=new Map()
  const forecast=workerEntryForecast(base.workerEntry,{
    verified(ref){
      checkedInputs.set(ref.path,readSource(ref,'entry'))
      return ref
    },
    json(name){
      assert(checkedInputs.has(name),'unverified forecast input')
      return checkedInputs.get(name)
    }
  },availableBytes)
  assert.equal(available.size,0,'unused entry source')
  assert.equal(forecast.minimumBytes,13*2**30)
  const spatialLoad=spatialEntryRequirement(forecast)
  return {...forecast,spatialLoad,entryRequiredBytes:spatialLoad.minimumAvailableBytes,
    entryShortfallBytes:spatialLoad.shortfallBytes,historyRequiredBytes:forecast.observedDropBytes+forecast.minimumBytes,
    afterLoadMeasured:null,sourceCount:entries.length}
}

// Reject an incomplete union before materializing any part. Files already in
// the checkout (including the original six) are not charged a second time.
export function isolationExposure(inventory,trackedBytes,revision=extension1625){
  assert(Number.isSafeInteger(trackedBytes)&&trackedBytes>0)
  const identities=new Set(),names=new Set()
  let all=0,v30=0
  for(const item of inventory.rows){
    assert(!identities.has(item.identity)&&!names.has(item.f)&&typeof item.existing==='boolean'&&
      Number.isSafeInteger(item.bytes)&&item.bytes>0&&['observed-only','bound-hash'].includes(item.check))
    identities.add(item.identity)
    names.add(item.f)
    if(!item.existing){
      all+=item.bytes
      if(item.uses.includes('v30-status-audit'))v30+=item.bytes
    }
  }
  assert(Number.isSafeInteger(all+trackedBytes)&&all===inventory.count.bytes&&
    v30>0&&v30===inventory.count.v30&&identities.size===inventory.count.inventory)
  const cap=isolationMaximum(revision)*mib
  return {trackedBytes,v30,all,cap,checkoutAndV30:trackedBytes+v30,
    checkoutAndV30Over:Math.max(0,trackedBytes+v30-cap),allWithoutCheckoutOver:Math.max(0,all-cap)}
}

// Multiply each per-call bound by the scheduled count. A zero-update
// measurement can never attest to the rows marked "update".
const operationCosts=[
  ['coldStart',[1,1]],['restoreAndEnter',[2,2]],['fitForwardBackward',[8,2]],
  ['momentSnapshotAndGradientProjection',[8,2]],['intentAndConfirmedD',[8,2],'update'],
  ['intentAndConfirmedG',[8,2],'update'],['adamwD',[8,2],'update'],['adamwG',[8,2],'update'],
  ['actualDeltaChecks',[16,4],'update'],['ordinaryObservation',[2,0]],['endObservation',[2,2]],
  ['optimizedCheckpoint',[2,2],'update'],['reloadReplay',[2,2]],['review',[2,2],'cpu'],['cleanup',[1,1]]
]
export function pairedCostCoverage(parts){
  assert.deepEqual(parts.map(row=>row.slice(0,2)),operationCosts.map(row=>row.slice(0,2)))
  return operationCosts.filter(row=>row[2]==='update').map(row=>row[0])
}

// Counts are requirements. Only intervals bound to a specific managed process can satisfy them.
export function pairedClockSchedule(phase,runId,segments,depth=0){
  const index=['first','last'].indexOf(phase)
  assert(index>=0&&[timingId,pairedId].includes(runId))
  const plan=runId===pairedId&&segments?continuousShape(segments,depth):researchShape('paired',runId===timingId?[2,1]:[4,1])
  const {start,end}=researchEndpoint(plan,phase)
  const output=[]
  const add=(arm,pair,names)=>names.split(' ').forEach(name=>output.push({name,arm,pair,
    gpu:!['intentD','intentG','confirmedD','confirmedG','publish'].includes(name)}))
  for(const arm of ['F','J'])add(arm,start,'enter')
  for(const arm of ['F','J']){
    for(let n=start+1;n<=end;n++){
      add(arm,n,'fit snapshotD intentD adamwD confirmedD fitAfterD snapshotG intentG adamwG confirmedG fitAfterG deltaD deltaG projection')
      if(n===end)add(arm,n,'endObservation')
      else if(plan.observations.includes(n))add(arm,n,'ordinaryObservation')
      add(arm,n,'progress')
    }
    add(arm,end,'serialize publish reloadReplay')
  }
  return output
}

function clockProof(proof,context){
  const {runId,phase,identity,wholeMs,ticket,pid}=context
  assert.equal(proof.protocol,'paired-monotonic-v1')
  assert.equal(proof.runId,runId)
  assert.equal(proof.phase,phase)
  assert.deepEqual(proof.ticket,ticket)
  assert.equal(proof.pid,pid)
  assert(Number.isSafeInteger(pid)&&pid>0)
  assert.deepEqual(proof.identity,identity)
  const fields=['program','environment','inputs','device','protocol','shapes','parent','switches','optimizer','paths']
  assert.deepEqual(Object.keys(identity).sort(),fields.sort())
  assert(Object.values(identity).every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))
  assert.equal(identity.parent,parent)
  assert.equal(identity.protocol,sha('paired-monotonic-v1'))
  const ns=x=>{assert(typeof x==='string'&&/^[1-9][0-9]{0,18}$/.test(x));return BigInt(x)}
  const start=ns(proof.startNs),end=ns(proof.endNs)
  assert(Number.isSafeInteger(wholeMs)&&wholeMs>0&&wholeMs<=840000)
  assert(end>start&&end-start<=BigInt(wholeMs)*1000000n,'external interval')
  let cursor=start,total=0n
  const samples={},counts={}
  const expected=pairedClockSchedule(phase,runId,context.segments,context.depth)
  assert.equal(proof.rows.length,expected.length)
  for(const [i,{name,arm,pair,gpu}] of expected.entries()){
    const row=proof.rows[i]
    assert.deepEqual({name:row.name,arm:row.arm,pair:row.pair,gpu:row.gpu},{name,arm,pair,gpu},'event order')
    const a=ns(row.startNs),b=ns(row.endNs)
    assert(cursor<=a&&a<b&&b<=end,'overlapping or empty interval')
    if(gpu){
      const {before,after}=row
      assert(before&&after&&before.device===0&&after.device===0&&before.stream===after.stream&&
        typeof before.stream==='string'&&/^\d+$/.test(before.stream),'device stream')
      assert(cursor<=ns(before.completeNs)&&ns(before.completeNs)<=a&&a<ns(after.completeNs)&&ns(after.completeNs)<=b,'fence')
    }else assert(row.before===null&&row.after===null,'host interval')
    cursor=b
    total+=b-a
    ;(samples[name]??=[]).push(Number((b-a+999999n)/1000000n))
  }
  for(const k of ['D','G']){
    counts['intentAndConfirmed'+k]=samples['confirmed'+k].length
    counts['adamw'+k]=samples['adamw'+k].length
  }
  counts.actualDeltaChecks=samples.deltaD.length+samples.deltaG.length
  counts.optimizedCheckpoint=samples.publish.length
  return {runId,phase,wholeMs,samples,counts,uncoveredMs:wholeMs-Number(total/1000000n)}
}

// The upper bounds are independently authenticated inputs, never inferred from the sample maxima.
export function projectPairedClock(proof,context,bounds,segments){
  assert.equal(context.runId,timingId)
  const measured=clockProof(proof,context)
  const {sourceId,targetId,identity,ceilings,fixedMs,expansionMs,branches}=bounds
  assert.equal(sourceId,timingId)
  assert.equal(targetId,pairedId)
  assert.deepEqual(identity,context.identity)
  assert.deepEqual(branches,['compression-fallback','same-layout','same-path','worst-content'])
  assert.deepEqual(Object.keys(ceilings).sort(),Object.keys(measured.samples).sort())
  const valid=n=>Number.isSafeInteger(n)&&n>0
  assert(valid(fixedMs)&&fixedMs>=measured.uncoveredMs&&valid(expansionMs))
  const target=pairedClockSchedule(context.phase,pairedId,segments)
  let componentMs=fixedMs,crossMs=measured.wholeMs+fixedMs+expansionMs
  const projection={}
  for(const [key,list] of Object.entries(measured.samples)){
    const {upperMs,basis}=ceilings[key]
    const maxMs=Math.max(...list),count=target.filter(x=>x.name===key).length
    assert(valid(upperMs)&&upperMs>=maxMs&&count>=list.length&&
      typeof basis==='string'&&/^[a-f0-9]{64}$/.test(basis),'uncovered operation')
    componentMs+=count*upperMs
    crossMs+=(count-list.length)*upperMs
    projection[key]={sampleCount:list.length,maxMs,count,upperMs,basis}
  }
  const targetBudgetMs=Math.max(componentMs,crossMs)
  assert(jobFits(targetBudgetMs),'projected stage budget')
  return {sourceId,targetId,measured,projection,componentMs,crossMs,targetBudgetMs,
    withMargin:Math.ceil(11*targetBudgetMs/10)}
}

function verifyCostIdentity(identity){
  assert.deepEqual(Object.keys(identity).sort(),['device','environment','inputs','program'])
  for(const x of Object.values(identity))assert(typeof x==='string'&&/^[0-9a-f]{64}$/.test(x))
}

function stageCharges(row,i,identity,updatesOnly){
  assert.equal(row.stage,i?'last':'first')
  assert.deepEqual(row.identity,identity)
  assert(row.clock==='monotonic'&&row.gpuSynchronized===true,'clock proof')
  const required=operationCosts.filter(([,counts,kind])=>counts[i]>0&&(!updatesOnly||kind==='update'))
  assert.deepEqual(Object.keys(row.operations).sort(),required.map(([key])=>key).sort())
  const positive=n=>Number.isSafeInteger(n)&&n>0
  let review=0,compute=0
  for(const [key,counts,kind] of required){
    const op=row.operations[key]
    assert.equal(op.count,counts[i],key)
    assert(positive(op.upperMs)&&positive(op.observedMs)&&op.observedMs<=op.upperMs,key)
    assert.equal(op.source,kind==='update'?'same-path-update':kind==='cpu'?'cpu-review':'same-path')
    assert.equal(op.unit,'per-call-ms',key)
    const charged=op.upperMs*counts[i]
    assert(positive(charged),key)
    if(kind==='cpu')review+=charged
    else compute+=charged
  }
  assert(positive(compute)&&Number.isSafeInteger(review))
  return {review,compute}
}

// Upper limits for the probes, never optimizer calls or update receipts.
// Derive the forward limits from the same two-arm schedule used in learning.
export function calibrationLimits(){
  const arms=2
  const cpu=expectedCalls(0)
  const frame=[cpu.G-2,0,cpu.native-2]
  const shape=researchShape('paired',[4,1])
  const jobs=['first','last'].map((stage,i)=>{
    const fit=researchEndpoint(shape,stage).calls
    const enter=i?frame:[2*frame[0]+1,3,2*frame[2]]
    const calls=[fit.G,fit.D,fit.native].map((n,k)=>arms*(n+enter[k]+frame[k]))
    const probes=Object.fromEntries(operationCosts.filter(([,counts,kind])=>counts[i]&&kind!=='update')
      .map(([k,counts])=>[k,counts[i]]))
    probes.unchangedCheckpoint=arms
    return {stage,calls,probes}
  })
  return {jobs,serial:true,jobSeconds:840,outerSeconds:1800,cpuSeconds:300,
    cpuCalls:[4*cpu.G,0,4*cpu.native],diagnostic:{appearance:12,compose:14},
    D:0,G:0,intents:0,optimizerSteps:0,retries:0}
}

export function pairedTimeBounds(plan,reports,identity,window){
  pairedReadout(plan)
  verifyCostIdentity(identity)
  const {elapsed,production,closing,firstCharge,expanded,gap}=window
  const positive=n=>Number.isSafeInteger(n)&&n>0
  assert([production,closing,expanded,gap].every(positive)&&Number.isSafeInteger(elapsed)&&elapsed>=0)
  assert(firstCharge===null||positive(firstCharge)&&firstCharge<=840000&&elapsed>=firstCharge)
  assert(Array.isArray(reports)&&reports.length===2)
  let review=0
  const jobs=reports.map((row,i)=>{
    const charges=stageCharges(row,i,identity,false)
    assert(positive(row.wholeMs),'whole-stage measurement')
    review=Math.max(review,charges.review)
    const ms=Math.max(row.wholeMs,charges.compute,i&&firstCharge!==null?firstCharge+expanded+gap:0)
    assert(jobFits(ms),'paired stage over budget')
    return {ms,withMargin:Math.ceil(11*ms/10)}
  })
  const cpu=production+2*review+closing
  const outer=elapsed+windowCostMs(firstCharge===null?2:1,review,closing)
  assert(Number.isSafeInteger(cpu)&&cpu<=300000&&Number.isSafeInteger(outer)&&outer<=1800000,'paired CPU or outer window')
  return {jobs,cpu,outer,review}
}

function pairedLimits(plan,remaining,storage,measured,causes){
  const {artifacts:s,allocation,peak}=plan
  try{pairedSchedule(plan)}catch{causes.push('binding')}
  const {retained,elapsedMs,isolation,bytes}=remaining
  let limits=pairedStorage
  if([extension1625,extension1634,extension1642,extension1644].includes(allocation?.revision)){
    try{
      const meter=remaining.measurement
      assert.equal(meter.retained,retained)
      assert.equal(meter.logical,measured.full)
      limits=pairedAllocation(meter,plan.runId,allocation.revision)
      assert.deepEqual(plan.measurement,meter)
      const {reports,identity,window}=plan.costProof
      assert.equal(window.firstCharge,null)
      assert.equal(elapsedMs,window.elapsed)
      const calculated=pairedTimeBounds(plan,reports,identity,window)
      assert.equal(plan.production,window.production)
      assert.equal(plan.closing,window.closing)
      assert.equal(plan.review,calculated.review)
      assert.deepEqual(plan.jobsMs,calculated.jobs.map(t=>t.ms))
    }catch{causes.push('unverified')}
  }else if(remaining.measurement!==undefined||plan.measurement!==undefined)causes.push('revision')
  if(!isDeepStrictEqual(allocation,limits)||!Number.isSafeInteger(retained)||
    retained<1005408766||!Number.isSafeInteger(bytes)||
    bytes>limits.shared-retained-limits.confirmation-limits.engineeringTemporary-
      (plan.runId===timingId?limits.learning:(limits.calibration??0))||
    !storage||storage.frames!==12||storage.checkpoints!==4||
    !isDeepStrictEqual(s.instanceTrace,objectRequest)||s.frame<20709376||s.checkpoint<32*mib||
    !Number.isSafeInteger(peak)||peak>limits.package)causes.push('allocation')
  // Reserve the full default even for a smaller measured peak. Extra space
  // requires independent evidence and a new, pre-issuance allocation check.
  if(!Number.isSafeInteger(isolation?.peak)||isolation.peak<=0||
    !measured||measured.full>limits.isolation||bytes<limits.package+limits.isolation)
    causes.push('reserve')
  if(!Number.isSafeInteger(elapsedMs)||elapsedMs<0||elapsedMs>1800000)causes.push('elapsed')
  if(remaining.slots!==1)causes.push('purpose')
}

export function successorOptions(cost,remaining){
  const {cpuMs,windowMs,bytes,slots,unknown}=remaining
  const enough=(a,b)=>Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=b&&b>0
  const options=Array.from(cost,plan=>{
    const {mode,segments,jobsMs,peak,production,review,closing,evidence,safety}=plan??{}
    const revised=plan?.runId===pairedId&&isContinuous(plan.storageContract?.revision)
    let shape
    try{
      if(revised)assert.equal(mode,'paired')
      shape=revised?continuousShape(segments):researchShape(mode,segments)
    }catch{return {mode,segments,evidence,causes:['shape']}}
    const encodings=selectedEncodings(plan,shape)
    const layout=stageLayout(shape.segments.length)
    const timed=[production,review,closing].every(n=>Number.isSafeInteger(n)&&n>0)
    const required=timed?production+review*layout.jobs+closing:null
    const causes=[]
    if(!encodings)causes.push('encoding')
    if(!evidence||!Array.isArray(jobsMs)||jobsMs.length!==segments.length||
      ![...jobsMs].every(ms=>Number.isSafeInteger(ms)&&ms>0))causes.push('unmeasured')
    else if(jobsMs.some(ms=>!jobFits(ms)))causes.push('job')
    if(!shape.arms.every(k=>safety?.[k]===true))causes.push('zero')
    const paired=[timingId,pairedId].includes(plan.runId)
    const elapsed=paired&&Number.isSafeInteger(remaining.elapsedMs)?remaining.elapsedMs:0
    const windowCost=timed?windowCostMs(layout.jobs,review,closing)+elapsed:null
    if(!enough(windowMs,windowCost)||windowCost>1800000)causes.push('window')
    if(!enough(cpuMs,required)||required>300000)causes.push('cpu')
    const storage=plannedStorage(shape,plan.artifacts)
    const needsIsolation=paired||plan.artifacts?.instanceTrace?.schema===objectRequest.schema||Object.hasOwn(remaining,'isolation')
    const measured=needsIsolation?measuredIsolation(remaining.isolation??{}):null
    if(paired)pairedLimits(plan,remaining,storage,measured,causes)
    if(!storage||!enough(bytes,peak)||peak>(paired?(plan.runId===timingId?640*mib:pairedStorage.package):256*mib)||
      peak<storage.minimum)causes.push('storage')
    // The package cap applies to its own peak. The remaining shared bytes
    // must also cover one new isolation, beyond the retained historical runs.
    if(storage&&needsIsolation){
      const combined=measured&&Number.isSafeInteger(peak)&&peak>0?peak+measured.full:null
      storage.isolation=measured?.full??null
      storage.combined=Number.isSafeInteger(combined)?combined:null
      if(!enough(bytes,storage.combined))causes.push('isolation')
    }
    if(!enough(slots,1))causes.push('consumed')
    for(const [name,minimum] of [['gpuJobs',segments.length],['D',shape.budget],['G',shape.budget]]){
      const count=remaining[name]
      if(!Number.isSafeInteger(count)||count<minimum)causes.push(name)
    }
    if(unknown!==0)causes.push('unknown')
    return {...shape,...encodings,causes,jobsMs,evidence,required,windowMs:windowCost,storagePoints:layout.points,peak,storage}
  })
  const next=options.filter(x=>!x.causes.length).sort((a,b)=>
    b.arms.length-a.arms.length||b.pairsPerArm-a.pairsPerArm||
    a.jobsMs.reduce((x,y)=>x+y)-b.jobsMs.reduce((x,y)=>x+y))[0]??null
  return {options,next}
}

export function successorDecision(state){
  const {stop,unsafe,rockSupport,known,done,actions,plans}=state
  const candidates=[]
  function offer(key,blocked){
    const proof=actions[key]
    const cause=stop?'cancelled':done.includes(key)?'recorded':blocked||(!proof?'missing-evidence':null)
    candidates.push({key,cause,proof:proof??null})
  }
  offer('safety-replay',null)
  offer('components',rockSupport===0||state.rockRegression===true?null:'no-direct-counterexample')
  offer('geometry',null)
  offer('protection',unsafe?null:'no-drift')
  offer('preflight',null)
  offer('managed',known!==true?'unknown-update':!plans?.next?'no-eligible-shape':null)
  offer('independent',null)
  offer('engineering',null)
  offer('delivery',null)
  return {candidates,plans,next:candidates.find(x=>!x.cause)?.key??null}
}

export function successorEvidence(frames){
  assert(frames.length>=2)
  const first=frames[0].scores,end=frames.at(-1).scores
  const trail=frames.map(({step,scores})=>({step,...scores.neighbors}))
  const firstFailure=trail.find(x=>x.failures.length)??null
  return {...learningEvidence(first,end),trail,firstFailure,protected:!firstFailure}
}

const rockSubjects=['036','038']
const rockFields={inputs:23,code:8,transport:8,permit:1,taper:1,strength:1,weight:1,
  value:8,alpha:1,typed:3,raw_base:3}
const rockRequest={schema:'frozen-rock-fields-v2',subjects:rockSubjects,scales:[1,4],
  role:'object_rock',fields:Object.entries(rockFields)}

const objectRequest={schema:'frozen-object-fields-v3',subjects:['002',...rockSubjects],scales:[1,4],
  roles:['object_tree','object_rock','object_rock'],sites:[[8170,483],[2444,156],[1890,120]],fields:Object.entries(rockFields)}

function compactTrace(request){
  const compact=request?.schema===objectRequest.schema
  assert.deepEqual(request,compact?objectRequest:rockRequest)
  return compact
}

function fieldPixels(field,n,m){
  return ['transport','permit','taper','strength','weight'].includes(field)?m:n
}

function traceLayout(side,crown,sites){
  const n=side**2,m=crown?n*3/2:n
  const bytes=4*Object.entries(rockFields).reduce((s,[key,k])=>s+k*fieldPixels(key,n,m),0)
  const packed=sites===undefined?bytes:bytes-4*31*n+24*n+32*sites
  return {n,m,bytes,packed}
}

// Includes each stream's compression bound and all eight retained receipts.
export function instanceTraceBytes(request){
  const compact=compactTrace(request)
  let total=8*rockLimit
  for(const [i] of request.subjects.entries()){
    for(const [j,step] of request.scales.entries()){
      const crown=compact&&request.roles[i]==='object_tree'
      total+=traceLayout(128/step,crown,compact?request.sites[i][j]:undefined).packed+65536
    }
  }
  return total
}

function unpackFields(data,side,support,bytes){
  if(!support)return data
  const [l,t,w,h]=support,n=side*side
  const raw=Buffer.alloc(bytes)
  for(let i=0;i<23*n;i++)raw.writeFloatLE(data[i]/255,4*i)
  let cursor=24*n
  for(let i=0;i<8*n;i++){
    const x=i%side,y=Math.floor(i/side)%side
    const sign=(data[23*n+(i>>3)]>>(i&7))&1
    const at=4*(23*n+i)
    if(l<=x&&x<l+w&&t<=y&&y<t+h){
      const bits=data.readUInt32LE(cursor)
      assert.equal(bits>>>31,sign,'instance trace code sign')
      assert(Math.abs(data.readFloatLE(cursor))<=1)
      raw.writeUInt32LE(bits,at)
      cursor+=4
    }else raw.writeUInt32LE(sign*0x80000000,at)
  }
  assert.equal(data.length-cursor,bytes-124*n)
  data.copy(raw,124*n,cursor)
  return raw
}

// Project each rectangle on this lattice before testing support and ownership.
// Only candidates whose private patch touches this trace can contribute.
function traceSupports(table,rect,step){
  const [left,top,side,height]=rect
  const axis=(start,span,extent)=>{
    const a=Math.ceil((start-Math.floor(step/2))/step)
    const b=Math.floor((start+span-1-Math.floor(step/2))/step)
    assert(0<=a&&a<=b&&b<extent/step,'instance trace permission core')
    return [a,b,Math.floor((a+b)/2)-side/2]
  }
  const supports=[]
  for(const {kind,footprint:p,objectId} of table){
    const rank=['tree','rock','shrub','grass_detail'].indexOf(kind)
    assert(rank>=0,'instance trace permission role')
    const role=Math.min(rank,2),radius=[32,16,24][role]/step
    const [x0,x1,u]=axis(p.x,p.width,1024)
    const [y0,y1,v]=axis(p.y,p.height,768)
    if(x1+radius<left||x0-radius>=left+side||y1+radius<top||y0-radius>=top+height)continue
    supports.push({objectId,role,radius,x0,x1,y0,y1,u,v})
  }
  return supports
}

function tracePermission(supports,id,step,side,x,y,air){
  if(x<0||x>=1024/step||y<0||y>=768/step)return false
  let winner,own,best=0
  for(const obj of supports){
    if(x<obj.u||y<obj.v||x>=obj.u+side||y>=obj.v+side)continue
    const d=Math.max(0,obj.x0-x,x-obj.x1,obj.y0-y,y-obj.y1)
    if(d>obj.radius)continue
    if(obj.objectId===id)own=obj
    if(!winner||d*winner.radius<best*obj.radius||
        (d*winner.radius===best*obj.radius&&obj.role<winner.role)){
      winner=obj
      best=d
    }
  }
  return winner?own?.role===winner.role:air
}

// The appearance crop is square, even when propagation includes a crown.
// In the 23-channel private view, only the instance mask is subject-relative.
// Footprints and typed masks must still describe all objects in the crop.
function verifyInstanceInputs(inputs,supports,id,left,top,side){
  const n=side*side,role=new Uint8Array(n),subject=new Uint8Array(n)
  for(const obj of supports){
    const first=Math.max(left,obj.x0),last=Math.min(left+side-1,obj.x1)
    for(let y=Math.max(top,obj.y0);y<=Math.min(top+side-1,obj.y1);y++){
      for(let x=first;x<=last;x++){
        const i=(y-top)*side+x-left
        assert(!role[i],'instance trace input overlap')
        role[i]=obj.role+1
        if(obj.objectId===id)subject[i]=1
      }
    }
  }
  for(let i=0;i<n;i++){
    assert(inputs[9*n+i]===Number(role[i]!==0)&&
      inputs[10*n+i]===Number(role[i]===1)&&inputs[11*n+i]===Number(role[i]===2)&&
      inputs[12*n+i]===Number(role[i]===3),'instance trace input occupancy')
    assert(inputs[14*n+i]===subject[i],'instance trace input identity')
    assert(inputs[15*n+i]===0&&inputs[16*n+i]===0,'instance trace input coordinates')
  }
}

// Independently reconstruct both samples from the square appearance code.
// The propagation rectangle can start half a patch above the code.
function verifyInstanceTransport({inputs,code,transport,strength,permit,taper},rect,step,footprint,table,id){
  const [left,top,side,height]=rect,extra=height-side
  const n=side*side,m=side*height
  const a=footprint.width/2,b=footprint.height/2
  const cx=footprint.x+a,cy=footprint.y+b
  const radius=4*(extra?8:4)+2
  const rx=a+radius,ry=b+radius
  const up=extra?Math.max(ry,Math.min(120,b+5*a)):ry
  // The horizontal kernel uses FP32 coordinates. The vertical branch
  // selects its extent in double precision before upload to the CPU.
  const f=Math.fround
  function weights(origin,query){
    const index=(query/step)-origin-.5,first=Math.floor(index)
    const result=[]
    for(let j=first;j<=first+1;j++){
      if(j<0||j>=side)continue
      const weight=f(1-Math.abs((origin+j+.5)*step-query)/step)
      if(weight>0)result.push([j,weight])
    }
    return result
  }
  const cols=Array.from({length:side},(_,x)=>{
    const u=f(((left+x+.5)*step-cx)/rx)
    return [rx-3,a].map(span=>weights(left,f(cx+f(u*span))))
  })
  const rows=Array.from({length:height},(_,y)=>{
    const dy=(top+y+.5)*step-cy,v=dy/(dy<0?up:ry)
    return [ry-3,b].map(span=>weights(top+extra,cy+v*span))
  })
  const supports=traceSupports(table,rect,step)
  const fade=z=>{
    const t=Math.min(1,Math.max(0,(1-z*z)/.68))
    return t*t*(3-2*t)
  }
  const joint=new Float64Array(8)
  for(let i=0;i<m;i++){
    const x=left+i%side,y=top+Math.floor(i/side),py=(y+.5)*step
    const u=f(((x+.5)*step-cx)/rx),v=(py-cy)/(py<cy?up:ry)
    const air=extra>0&&Math.abs(u)<1&&v> -1&&py<footprint.y
    const allowed=tracePermission(supports,id,step,side,x,y,air)
    assert(permit[i]===Number(allowed),'instance trace permission')
    assert(taper[i]===(allowed?f(fade(u)*fade(v)):0),'instance trace taper')
    const xx=cols[i%side],yy=rows[Math.floor(i/side)]
    let squares=0
    for(let c=0;c<8;c++){
      let value=0,source=false
      for(let j=0;j<2;j++)for(const [y,wy] of yy[j])for(const [x,wx] of xx[j]){
        const entry=code[c*n+y*side+x]
        source||=entry!==0
        value+=entry*wy*wx
      }
      if(!source)assert.equal(Math.abs(transport[c*m+i]),0,'instance trace transport without source')
      joint[c]=value
      squares+=value*value
    }
    const denom=Math.sqrt(.01+squares/8)
    for(let c=0;c<8;c++)
      assert(Math.abs(transport[c*m+i]-joint[c]/denom)<=1e-5,'instance trace transport')
    const expected=1/(1+Math.exp(transport[m+i]-transport[i]))
    assert(Math.abs(strength[i]-expected)<=4*2**-23,'instance trace strength')
  }
  verifyInstanceInputs(inputs,supports,id,left,top+extra,side)
}

// Recompute J from the unprojected common plane, including other roles
// sharing the crop. A valid final sigmoid alone cannot establish this link.
function relativeAxes({window:[x,y,w,h],step},table){
  const u=new Float64Array(w*h),v=new Float64Array(w*h),seen=new Uint8Array(w*h)
  for(const {footprint:f,kind} of table){
    const a=f.width/2,b=f.height/2,radius={rock:16,tree:32,grass_detail:24,shrub:24}[kind]
    assert(Number.isFinite(radius)&&a>0&&b>0)
    const rx=a+radius+2,ry=b+radius+2
    const up=kind==='tree'?Math.max(ry,Math.min(120,b+5*a)):ry
    for(let j=0;j<h;j++){
      const row=(y+j)*step+Math.floor(step/2)
      if(row<f.y||row>=f.y+f.height)continue
      for(let i=0;i<w;i++){
        const col=(x+i)*step+Math.floor(step/2)
        if(col<f.x||col>=f.x+f.width)continue
        const k=j*w+i
        assert(!seen[k],'overlapping relative footprints')
        seen[k]=1
        u[k]=((x+i+.5)*step-f.x-a)/rx
        const dy=(y+j+.5)*step-f.y-b
        v[k]=dy/(dy<0?up:ry)
      }
    }
  }
  return {u,v}
}

export function verifyInstanceChroma(raw,{ground,typed_sum:total,base},relative=null){
  const n=raw.length/3,luma=[.2126,.7152,.0722]
  assert(Number.isInteger(n)&&n>0&&[ground,total,base].every(x=>x.length===3*n))
  const axes=relative&&relativeAxes(relative.meta,relative.table)
  if(axes)assert.equal(axes.u.length,n)
  const low=Math.fround(1e-5),high=Math.fround(1-1e-5)
  for(let i=0;i<n;i++){
    const green=raw[i+n]
    if(raw[i]===green&&green===raw[i+2*n]){
      assert(base[i]===0&&base[i+n]===0&&base[i+2*n]===0,'instance trace neutral footprint')
      continue
    }
    let weight=0,shift=0,limit=0
    for(let c=0;c<3;c++){
      const j=i+c*n,g=Math.min(high,Math.max(low,ground[j]))
      const z=Math.log(g/(1-g))+total[j]
      const p=1/(1+Math.exp(Math.abs(z)))
      const normal=luma[c]*p*(1-p)
      weight+=normal
      shift+=normal*(raw[j]-green)
      limit=Math.max(limit,Math.abs(raw[j]))
    }
    shift/=Math.max(weight,1e-12)
    if(axes)shift-=(axes.u[i]*(raw[i]-green)+axes.v[i]*(raw[i+2*n]-green))*.25
    const peak=Math.max(Math.abs(raw[i]-green-shift),Math.abs(shift),Math.abs(raw[i+2*n]-green-shift))
    const scale=Math.min(1,limit/Math.max(peak,1e-12))
    for(let j=i;j<3*n;j+=n){
      const expected=(raw[j]-green-shift)*scale
      assert(Math.abs(base[j])<=limit&&Math.abs(base[j]-expected)<1e-5,'instance trace chroma')
    }
  }
}

function verifyInstanceReadout(fields,meta,table,frame,commonBase,stage,paired){
  const [x,y,side]=meta.window,[left,top,,height]=meta.rect
  const {value,alpha,weight,typed,transport,raw_base:rawBase}=fields
  const {ground,typed_sum:total,base,rgb}=frame
  const n=side*side,m=side*height,step=meta.step
  const peers=table.filter(t=>t.objectId!==meta.objectId&&'object_'+t.kind===meta.role)
  const radius=meta.role==='object_tree'?32:16
  const possible=(col,row)=>peers.some(({footprint:p,kind})=>{
    const i=col*step+Math.floor(step/2),j=row*step+Math.floor(step/2)
    if(i>=p.x-radius&&i<p.x+p.width+radius&&j>=p.y-radius&&j<p.y+p.height+radius)return true
    if(kind!=='tree')return false
    const a=p.width/2,b=p.height/2,dx=(col+.5)*step-p.x-a,dy=(row+.5)*step-p.y-b
    const up=Math.max(b+radius+2,Math.min(120,b+5*a))
    return Math.abs(dx)<a+radius+2&&dy> -up&&dy< -b
  })
  assert.equal(sha(rawBase),commonBase,'instance trace footprint')
  if(stage==='J'||paired&&stage==='F'){
    verifyInstanceChroma(rawBase,frame,paired&&stage==='J'?{meta,table}:null)
  }
  for(let i=0;i<n;i++){
    const col=x+i%side,row=y+Math.floor(i/side),u=col-left,v=row-top
    const inside=u>=0&&u<side&&v>=0&&v<height,src=v*side+u
    const w=inside?weight[src]:0,a=alpha[i],isolated=!possible(col,row)
    assert(a>=w&&a<=1&&(!isolated||a===w),'instance trace alpha')
    for(let c=0;c<8;c++){
      const z=inside?transport[c*m+src]:0
      const expected=Math.fround(Math.fround(w*z)/Math.max(.25,w))
      const actual=value[c*n+i]
      assert((a>0||actual===0)&&(!isolated||actual===expected),'instance trace feature')
    }
    let direct=a===0
    for(let j=i;j<3*n;j+=n){
      assert(Math.abs(typed[j])<=a&&(!a||typed[j]===total[j]),'instance trace category')
      assert(ground[j]>=0&&ground[j]<=1&&rgb[j]>=0&&rgb[j]<=1,'instance trace RGB')
      direct=direct&&base[j]===0&&total[j]===0&&ground[j]===rgb[j]
    }
    if(direct)continue
    for(let j=i;j<3*n;j+=n){
      const g=Math.max(1e-5,Math.min(1-1e-5,ground[j]))
      const z=Math.log(g/(1-g))+total[j]+base[j]
      assert(Math.abs(1/(1+Math.exp(-z))-rgb[j])<1e-5,'instance trace composition')
    }
  }
}

export function verifyRockEvidence(request,rows,stage,folder,frame,zones,table,common,binding){
  const compact=compactTrace(request)
  const paired=[timingId,pairedId].includes(binding?.runId)
  if(paired){
    pairedSchedule(binding)
    assert.deepEqual(request,objectRequest)
  }
  const original=compact?originalTraceConditions(binding,table):null
  assert(Buffer.byteLength(JSON.stringify(rows))<=rockLimit)
  assert(['common','F','J'].includes(stage))
  assert.deepEqual(Object.keys(rows).sort(),request.subjects.flatMap(k=>[k+'-1',k+'-4']))
  for(const [i,key] of request.subjects.entries()){
    const role=compact?request.roles[i]:request.role,crown=role==='object_tree'
    const matches=table.filter(row=>row.objectId.split(':').at(-1)===key)
    assert.equal(matches.length,1)
    const [{objectId,value,kind,footprint:f}]=matches
    assert.equal('object_'+kind,role)
    assert.equal(table.filter(x=>x.value===value).length,1)
    assert.deepEqual([f.x,f.y,f.width,f.height],zones.footprints[key])
    const [x,y]=zones.windows[key]
    for(const step of [1,4]){
      const side=128/step,tag=key+'-'+step,row=rows[tag]
      const sites=compact?request.sites[i][request.scales.indexOf(step)]:undefined
      const {n,m,bytes,packed}=traceLayout(side,crown,sites)
      // Independent of the worker's integer bounds. Enumerate the actual
      // occupied centers, then expand in the original, unpartitioned view.
      const axis=(start,length,limit)=>{
        const cells=[]
        for(let k=0;k<limit/step;k++){
          const center=k*step+Math.floor(step/2)
          if(center>=start&&center<start+length)cells.push(k)
        }
        assert(cells.length)
        const origin=Math.floor((cells[0]+cells.at(-1))/2)-side/2
        const radius=(crown?8:4)*4/step
        const left=Math.max(0,cells[0]-radius),right=Math.min(limit/step,cells.at(-1)+radius+1)
        return [origin,left-origin,right-left]
      }
      const [u,l,w]=axis(f.x,f.width,1024),[v,t,h]=axis(f.y,f.height,768)
      const extra=crown?side/2:0,rect=[u,v-extra,side,side+extra]
      const support=compact?[l,t,w,h]:undefined
      if(compact)assert(w*h===sites&&l>=0&&t>=0&&l+w<=side&&t+h<=side)
      const path=folder+'/rock-common-'+tag+'.f32.z'
      assert.equal(row.blob.path,path)
      const blob=machineReference(path)
      assert(blob.bytes>0&&blob.bytes<=packed+65536)
      const {buffer:data,engine}=inflateSync(fs.readFileSync(path),{info:true,maxOutputLength:packed})
      assert.equal(engine.bytesWritten,blob.bytes)
      assert.equal(data.length,packed)
      const buffer=unpackFields(data,side,support,bytes)
      const meta={key,role,objectId,instance:value,step,rect,window:[x/step,y/step,side,side],
        ...compact?{codeRect:[u,v,side,side],support}:{},sha256:sha(buffer),bytes,blob}
      const raw=new Float32Array(buffer.buffer,buffer.byteOffset,bytes/4)
      assert(raw.every(Number.isFinite))
      const fields={}
      let start=0
      for(const [field,channels] of request.fields){
        const length=fieldPixels(field,n,m)*channels
        fields[field]=raw.subarray(start,start+length)
        start+=length
      }
      assert.equal(start,raw.length)
      if(compact){
        verifyInstanceTransport(fields,rect,step,f,table,objectId)
        const source=compiledView(original,f,value,step)
        assert.deepEqual(source.rect,meta.codeRect)
        assert(sha(fields.inputs)===sha(source.inputs),'instance trace input source '+tag)
      }
      assert(fields.alpha.every(x=>0<=x&&x<=1))
      for(let i=0;i<m;i++){
        const {permit,taper,strength,weight}=fields
        assert((permit[i]===0||permit[i]===1)&&weight[i]===Math.fround(taper[i]*strength[i]))
        assert(0<=taper[i]&&taper[i]<=permit[i]&&0<=strength[i]&&strength[i]<=1)
      }
      const pixels={},cuts={}
      for(const [name,prefix] of [['ground','terrain'],['typed_sum','typed'],['base','base'],['rgb','']]){
        const source=frame[step===1?prefix+key:prefix||'fit']
        assert.equal(source.length,3*(step===1?n:256*192))
        const cut=new Float32Array(3*n)
        for(let i=0;i<3*n;i++){
          const index=step===1?i:(Math.floor(i/n)*192+y/step+Math.floor(i%n/side))*256+x/step+i%side
          cut[i]=source[index]
        }
        assert(cut.every(Number.isFinite))
        if(compact)cuts[name]=cut
        pixels[name]=sha(cut)
        assert.equal(row.frame[name],pixels[name],'instance trace frame '+name)
      }
      if(compact)verifyInstanceReadout(fields,meta,table,cuts,stage==='common'?pixels.base:common[tag].frame.base,stage,paired)
      assert.deepEqual(row,{...meta,frame:pixels})
      if(stage!=='common'){
        const source=common[tag]
        assert.deepEqual(row,{...source,frame:{...source.frame,base:pixels.base,rgb:pixels.rgb}})
      }
    }
  }
}

const zeroEncoding='B10-zero-shorter-v1'
const commonEncoding='B10-common-exact-v1'
const commonSources={
  cpu:{path:'.runtime/ai-painter/learning-capacity-experiments/independence-164-v7/cpu/frame-10.bin',
    sha256:'fde48b9bc176238e36d22995ffc63653675c32bd38bb7901ccedd370807714c0',bytes:2726538},
  gpu:{path:'.runtime/ai-painter/learning-capacity-experiments/independence-164-v6/first/F/frame-10.bin',
    sha256:'05a62ca32d466073ffbb3458a71c1564b355b70593667cd3180a51a2efc8972e',bytes:2752529}
}

function pairedReadout(plan){
  pairedSchedule(plan)
  assert.equal(plan.factor,'relative-footprint-luma-v1')
  assert.deepEqual(plan.trainable,{F:'Post-Readout',J:'Relative-Footprint-Luma'})
  const active={detail:false,intrinsic:false,composition:true,readout:true}
  assert.deepEqual(plan.switches,{F:{...active,relative:false},J:{...active,relative:true}})
  assert(!Object.hasOwn(plan,'checkpointEncoding'))
  assert.equal(plan.formalTraining,false)
  assert.equal(plan.publish,false)
  assert.equal(plan.retries,0)
  return {detail:false,intrinsic:false,composition:false,readout:false,relative:false}
}

export function verifyCommonEncoding(policyRow){
  const inputs=policyRow.inputs??{}
  if(!Object.hasOwn(policyRow,'commonEncoding')){
    assert(!Object.hasOwn(inputs,'commonCpuFrame')&&!Object.hasOwn(inputs,'commonGpuFrame'),'unbound common source')
    return false
  }
  if([timingId,pairedId].includes(policyRow.runId))pairedReadout(policyRow)
  else assert.equal(policyRow.runId,id)
  assert.equal(policyRow.commonEncoding,commonEncoding)
  assert.deepEqual(inputs.commonCpuFrame,commonSources.cpu)
  assert.deepEqual(inputs.commonGpuFrame,commonSources.gpu)
  return true
}

// A wire reference has no path. Only the two pinned common-frame dictionaries
// above may be opened by the controller. A changed frame retains all its bytes.
export function commonFramePayload(device,wire,source,ref){
  assert(['cpu','gpu'].includes(device)&&Buffer.isBuffer(wire)&&Buffer.isBuffer(source))
  const prefix=Buffer.from(commonEncoding+'\n')
  const tagged=b=>b.subarray(0,prefix.length).equals(prefix)
  assert(!tagged(source)&&source.length===ref.bytes&&sha(source)===ref.sha256,'common dictionary mismatch')
  if(!tagged(wire)){
    assert(!wire.equals(source),'noncanonical common frame')
    return wire
  }
  const expected=Buffer.from([commonEncoding,device,ref.bytes,ref.sha256,''].join('\n'))
  assert(wire.equals(expected),'common reference mismatch')
  return source
}

export function commonBytes(policyRow,device,item,wire){
  assert(device==='cpu'||device==='gpu')
  const paired=[timingId,pairedId].includes(policyRow.runId)
  if(paired)pairedReadout(policyRow)
  const root=paired?dir.replace(id,policyRow.runId):dir
  const path=device==='cpu'?root+'/cpu/frame-10.bin':paired?(prefix?stageDir('first'):root)+'/first/F/frame-10.bin':group(arms[0],10)+'frame-10.bin'
  assert.deepEqual(item,{path,bytes:wire.length,sha256:sha(wire)},'current common frame identity')
  if(!verifyCommonEncoding(policyRow))return wire
  const ref=commonSources[device]
  return commonFramePayload(device,wire,fs.readFileSync(checked(ref)),ref)
}

export function verifyZeroEncoding(policyRow,row){
  const enabled=Object.hasOwn(policyRow,'zeroEncoding')
  assert.equal(Object.hasOwn(row,'zeroEncoding'),enabled,'zero encoding receipt')
  if(enabled){
    if([timingId,pairedId].includes(policyRow.runId))pairedReadout(policyRow)
    else assert.equal(policyRow.runId,id)
    assert.equal(policyRow.zeroEncoding,zeroEncoding)
    assert.equal(row.zeroEncoding,policyRow.zeroEncoding)
    assert(row.baseline==='effective'&&row.step===10,'zero encoding scope')
  }
}

// Independent of the worker's component_changes receipt. Compare hashes
// only within one device, before scoring the effective treatment.
export function verifyZeroComponents(policyRow,before,row,arm){
  const paired=[timingId,pairedId].includes(policyRow.runId)
  if(paired)pairedReadout(policyRow)
  else assert(policyRow.runId===id&&policyRow.factor==='post-readout-contrast-v1')
  assert(['F','J'].includes(arm)&&policyRow.arms.includes(arm)&&row.arm===arm)
  assert(row.step===10&&row.baseline==='effective'&&row.detail===false)
  assert.deepEqual(row.switches,policyRow.switches[arm])
  if(!paired)assert.deepEqual(row.switches,{detail:false,intrinsic:false,composition:true,readout:arm==='J'})
  verifyZeroEncoding(policyRow,row)
  const after=row.hashes,fields=policyRow.calls.arrays.slice().sort()
  for(const set of [before,after]){
    assert(set&&typeof set==='object')
    assert.deepEqual(Object.keys(set).sort(),fields)
    assert(Object.values(set).every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)))
  }
  for(const k of fields)if(/^(terrain|typed|soil_|ground_)/.test(k))
    assert.equal(after[k],before[k],'zero-step component drift '+k)
  const parts={}
  for(const output of ['fit','002','036','038']){
    const suffix=output==='fit'?'':output,name='base'+suffix
    for(const k of [output,name,'typed'+suffix,'terrain'+suffix])assert(Object.hasOwn(before,k))
    const rgbChanged=before[output]!==after[output]
    const changed=before[name]===after[name]?[]:[name]
    if(paired||output==='fit'||output==='002')assert(rgbChanged&&changed.length,'inactive zero-step treatment '+output)
    parts[output]={rgbChanged,changed}
  }
  assert.deepEqual(row.components,parts,'wrong zero-step component receipt')
  return parts
}

const diagnosticChannels=['collision','object_footprints','object_tree','signed_distance_object_ground']

// The signed 012 crops are interior. Pillow's 4:1 bilinear filter on bytes
// uses a separable triangle and rounds after each pass. Discrete planes
// instead use the original sample at (4x+2,4y+2).
function diagnosticViews(variant,box){
  const objects=variant.table.filter(o=>o.objectId.endsWith(':012'))
  assert.equal(objects.length,1)
  const [{footprint:f,value,kind}]=objects
  assert.equal(kind,'shrub')
  assert.deepEqual([f.x,f.y,f.width,f.height],box)
  assert(Number.isSafeInteger(value)&&value>0&&value<255)
  const raw=compiledConditions(variant)
  return [1,4].map(step=>compiledView(raw,f,value,step))
}

function compiledConditions(variant){
  assert.deepEqual(variant.file,machineReference(variant.file.path))
  const plane=1024*768,length=23*plane
  const {buffer:raw,engine}=inflateSync(fs.readFileSync(variant.file.path),{info:true,maxOutputLength:length})
  assert.equal(engine.bytesWritten,variant.file.bytes)
  assert.equal(raw.length,length)
  assert.equal(sha(raw),variant.digest)
  return raw
}

function originalTraceConditions(binding,table){
  assert(binding?.inputs?.parentPackage&&binding.inputs.conditions,'instance trace input binding')
  const pkg=read(checked(binding.inputs.parentPackage))
  assert.deepEqual(pkg.policy,binding.inputs.previousPolicy,'instance trace predecessor')
  const originals=pkg.variants.filter(row=>row.key==='original')
  assert.equal(originals.length,1,'instance trace original')
  const [original]=originals
  const ordered=rows=>rows.toSorted((a,b)=>a.value-b.value)
  assert.deepEqual(ordered(original.table),ordered(table),'instance trace original table')
  const source=read(checked(binding.inputs.conditions))
  assert.equal(source.sample,binding.target)
  const channels=Object.entries(source.channels)
  assert.equal(channels.length,23)
  const raw=compiledConditions(original),plane=1024*768
  for(const [i,[name,row]] of channels.entries()){
    assert.equal(row.continuous,i>=15,'instance trace input type '+name)
    assert.equal(sha(raw.subarray(i*plane,(i+1)*plane)),row.original,'instance trace input plane '+name)
  }
  return raw
}

function compiledView(raw,f,value,step){
  const plane=1024*768
  const taps=[1,3,5,7,7,5,3,1]
  function continuous(offset){
    let sum=0
    for(let y=0;y<8;y++){
      const start=offset+(y-2)*1024-2
      let row=0
      for(let x=0;x<8;x++)row+=taps[x]*raw[start+x]
      sum+=taps[y]*((row+16)>>5)
    }
    return (sum+16)>>5
  }
  const side=128/step,half=Math.floor(step/2)
  const origin=(start,span)=>{
    const a=Math.ceil((start-half)/step),b=Math.floor((start+span-1-half)/step)
    assert(a<=b)
    return Math.floor((a+b)/2)-side/2
  }
  const left=origin(f.x,f.width),top=origin(f.y,f.height)
  assert(left>0&&top>0&&left+side<1024/step&&top+side<768/step)
  const n=side*side,inputs=new Float32Array(23*n)
  for(let i=0;i<n;i++){
    const x=(left+i%side)*step,y=(top+Math.floor(i/side))*step
    for(let c=0;c<23;c++){
      if(c===15||c===16)continue
      const pos=c*plane+y*1024+x
      const byte=step===4&&c>=17?continuous(pos):raw[pos+half*1025]
      inputs[c*n+i]=c===14?Number(byte===value):byte/255
    }
  }
  return {rect:[left,top,side,side],inputs}
}

function diagnosticDifference(from,to,channels){
  const summarize=(a,b)=>{
    let sum=0,peak=0,changed=0
    for(let i=0;i<a.length;i++){
      const d=Math.abs(a[i]-b[i])
      sum+=d
      peak=Math.max(peak,d)
      if(d)changed++
    }
    return {size:b.length,sha256:sha(b),mae:sum/b.length,peak,changed}
  }
  const changed={},n=from.length/23
  for(const [i,name] of channels.entries()){
    const stats=summarize(from.subarray(i*n,i*n+n),to.subarray(i*n,i*n+n))
    if(stats.changed)changed[name]=stats
  }
  return {...summarize(from,to),channels:changed}
}

// Compare both CPU readers against the compiled conditions, including
// single-channel interventions. Reused inputs do not imply reused outputs.
export function verifyPreparationDiagnostics(root,b,cpu,reload){
  const source=read(checked(b.inputs.conditions)),channels=Object.keys(source.channels)
  assert.equal(source.sample,b.target)
  assert.equal(channels.length,23)
  assert.deepEqual(channels.slice(14,17),['object_instance','coordinate_x','coordinate_y'])
  for(const [i,name] of channels.entries())assert.equal(source.channels[name].continuous,i>=15)
  const zones=read(checked(b.inputs.zones)),box=zones.footprints['012']
  const [x,y]=zones.windows['002']
  const reports=[cpu,reload].map((row,i)=>{
    const phase=i?'reload':'cpu'
    assert.equal(row.phase,phase)
    assert.equal(row.runId,b.runId)
    assert.deepEqual(row.channels,channels)
    const file=root+'/'+phase+'/diagnostic-012.json'
    assert.deepEqual(row.diagnostic,machineReference(file))
    const report=read(file)
    assert.equal(report.key,'012')
    assert.deepEqual(report.box,box)
    assert.deepEqual(report.calls,i?b.calls.diagnostic:{appearance:0,compose:0})
    const baseline=[timingId,pairedId].includes(b.runId)?pairedReadout(b):{detail:false,intrinsic:false,composition:false,readout:false}
    assert.deepEqual(report.switches,i?b.switches.J:baseline)
    assert.deepEqual(Object.keys(report.scales).sort(),['1','4'])
    return report.scales
  })
  const pkg=read(checked(b.inputs.parentPackage))
  assert.equal(pkg.policy.sha256,b.inputs.previousPolicy.sha256)
  const views=['original','remove002','move002'].map(key=>{
    const rows=pkg.variants.filter(row=>row.key===key)
    assert.equal(rows.length,1)
    return diagnosticViews(rows[0],box)
  })
  for(const [i,step] of [1,4].entries()){
    const [original,removed,moved]=views.map(pair=>pair[i])
    const {rect,inputs:before}=original,after=removed.inputs
    assert.deepEqual(removed.rect,rect)
    assert.deepEqual(moved.rect,rect)
    const diff=(a,candidate)=>diagnosticDifference(a,candidate,channels)
    const expected={reference:diff(before,before),remove002:diff(before,after),move002:diff(before,moved.inputs)}
    for(const scales of reports){
      const row=scales[step]
      assert.equal(row.role,'object_vegetation')
      assert.deepEqual(row.rect,rect)
      assert.deepEqual(row.region,step===1?[x-4,y-4,136,136]:[0,0,256,192])
      for(const [key,summary] of Object.entries(expected))assert.deepEqual(row[key].fields.inputs,summary)
    }
    const row=reports[1][step],n=rect[2]**2
    assert.deepEqual(Object.keys(row.channels).sort(),diagnosticChannels)
    assert.deepEqual(Object.keys(expected.remove002.channels).sort(),diagnosticChannels)
    for(const name of diagnosticChannels){
      const start=channels.indexOf(name)*n,replaced=before.slice()
      replaced.set(after.subarray(start,start+n),start)
      assert.deepEqual(row.channels[name].fields.inputs,diff(before,replaced))
    }
    assert.deepEqual(row.reconstruction.fields.inputs,expected.reference)
    const self=diff(after,after)
    for(const key of ['combined','fixedCode'])assert.deepEqual(row[key].fields.inputs,expected.remove002)
    for(const key of ['combinedVsActual','fixedVsActual'])assert.deepEqual(row[key].fields.inputs,self)
  }
}

// Compare F and J in the same signed cores, never against a different
// device, target image or time. No additional frames or forward calls.
export function pairedZeroCores(frame,zones){
  const cores={}
  for(const key of objectRequest.subjects){
    const [x,y,width,height]=zones.footprints[key]
    for(const step of objectRequest.scales){
      const local=step===1,[left,top]=local?zones.windows[key]:[0,0]
      const cols=local?128:256,rows=local?128:192,n=rows*cols
      for(const name of ['base','rgb']){
        const prefix=name==='base'?'base':''
        const data=frame[local?prefix+key:prefix||'fit']
        assert(data instanceof Float32Array&&data.length===3*n,'paired core frame')
        const sites=[]
        for(let v=0;v<rows;v++){
          const py=top+v*step+Math.floor(step/2)
          if(py<y||py>=y+height)continue
          for(let u=0;u<cols;u++){
            const px=left+u*step+Math.floor(step/2)
            if(px<x||px>=x+width)continue
            const i=v*cols+u
            sites.push(data[i],data[i+n],data[i+2*n])
          }
        }
        assert(x>=left&&x+width<=left+step*cols&&y>=top&&y+height<=top+step*rows&&
          sites.length>=6&&sites.every(Number.isFinite),'paired core extent or values')
        cores[[key,step,name].join('/')]=Float32Array.from(sites)
      }
    }
  }
  return cores
}

export function requireZeroContrast(arms){
  assert.deepEqual(Object.keys(arms).sort(),['F','J'])
  for(const key of objectRequest.subjects)for(const step of objectRequest.scales)for(const name of ['base','rgb']){
    const tag=[key,step,name].join('/'),f=arms.F[tag],j=arms.J[tag]
    assert(f&&j&&f.length===j.length&&f.length>=6&&f.length%3===0,'paired core mismatch')
    let lower=-Infinity,upper=Infinity
    for(let i=0;i<f.length;i+=3){
      let delta=0,radius=0
      for(const [c,weight] of [2126,7152,722].entries()){
        delta+=(j[i+c]-f[i+c])*weight
        radius+=(Math.abs(j[i+c])+Math.abs(f[i+c]))*weight
      }
      // Overlapping FP32 error intervals are compatible with a uniform offset.
      lower=Math.max(lower,delta-radius*2**-23)
      upper=Math.min(upper,delta+radius*2**-23)
    }
    assert(lower>upper,'indistinguishable paired zero '+tag)
  }
}

function preparedSafety(cpu,reload,policyRow){
  const paired=[timingId,pairedId].includes(policyRow.runId)
  if(paired)pairedReadout(policyRow)
  else assert.equal(policyRow.runId,id)
  const root=paired?dir.replace(id,policyRow.runId):dir
  const expectedArms=paired?policyRow.arms:arms
  assert.equal(cpu.runId,policyRow.runId)
  assert.equal(reload.runId,policyRow.runId)
  assert.deepEqual(cpu.graph,reload.graph)
  verifyPreparationDiagnostics(root,policyRow,cpu,reload)
  assert.deepEqual(cpu.common,reload.common)
  const zones=read(checked(policyRow.inputs.zones))
  assert.equal(checked(cpu.common),root+'/cpu/frame-10.bin')
  const baseline=decodeObservation(commonBytes(policyRow,'cpu',cpu.common,fs.readFileSync(cpu.common.path)),cpu.arrays)
  assert.deepEqual(researchScores(baseline,zones).neighbors.failures,[])
  const trace=Object.hasOwn(policyRow.calls,'instanceTrace')
  const verify=(row,stage,frame)=>{
    if(!trace){
      assert(!Object.hasOwn(row,'instanceTrace'))
      return
    }
    const [original]=boundVariants(policyRow)
    assert.equal(original.key,'original')
    verifyRockEvidence(policyRow.calls.instanceTrace,row.instanceTrace,stage,
      root+'/cpu',frame,zones,original.table,cpu.instanceTrace,policyRow)
  }
  assert.deepEqual(cpu.instanceTrace,reload.instanceTrace)
  verify(cpu,'common',baseline)
  assert.deepEqual(Object.keys(reload.effective).sort(),expectedArms)
  const cores={}
  for(const k of expectedArms){
    const x=reload.effective[k]
    assert.deepEqual(x.switches,policyRow.switches[k])
    assert.equal(x.baseline,'effective')
    assert.equal(x.arm,k)
    assert.equal(checked(x.arrays),root+'/reload/frame-'+k+'-zero.bin')
    assert.deepEqual(read(root+'/reload/obs-'+k+'-zero.json'),x)
    verifyZeroComponents(policyRow,cpu.arrays,x,k)
    verifyArrays(x.hashes,true,policyRow)
    const effective=decodeObservation(fs.readFileSync(x.arrays.path),x.hashes,baseline)
    verify(x,k,effective)
    if(paired)cores[k]=pairedZeroCores(effective,zones)
    const scores=researchScores(effective,zones)
    assert.deepEqual(scores.neighbors.failures,[])
  }
  if(paired)requireZeroContrast(cores)
}

// Only pure computations over already checked frames belong here. Keep source
// reads, scoring, cancellation and all execution decisions outside this scope.
function reviewRockDiagnostics(state,components,handlers){
  const single=typeof components==='function'
  const failures=[],partial={}
  const analysis=processSuccessors(state,{...handlers,components(){
    const parts=single?{components}:components
    assert(parts&&Object.keys(parts).length)
    for(const [part,compute] of Object.entries(parts)){
      let value
      try{
        value=compute()
      }catch(error){
        if(!(error instanceof assert.AssertionError))throw error
        failures.push({part,code:error.code,reason:error.message.replace(/\s+/g,' ').slice(0,240)})
        continue
      }
      assert(value&&typeof value==='object'&&!value.then)
      partial[part]=value
    }
    return single&&!failures.length?partial.components:partial
  }})
  if(failures.length){
    analysis.candidates.find(x=>x.key==='components').cause='diagnostic-failed'
    analysis.history=analysis.history.filter(x=>x.key!=='components')
    return {...analysis,failures,partial}
  }
  return analysis
}

export function continuationRockReview(arm,common,zero,sequence,components,cancelled){
  assert((arm==='F'||arm==='J')&&sequence.length&&typeof cancelled==='boolean')
  let previous=10
  const trail=sequence.map(({step,scores})=>{
    assert(Number.isSafeInteger(step)&&step>previous)
    previous=step
    const failures=pairedRockFailures({arm,vsB10:learningEvidence(common,scores),vsZero:learningEvidence(zero,scores)})
    return {step,failures}
  })
  const first=trail.find(x=>x.failures.length)??null
  const review={trail,first,analysis:null}
  if(!trail.at(-1).failures.length)return review
  const end=sequence.at(-1).scores
  review.analysis=reviewRockDiagnostics({
    stop:cancelled,rockRegression:true,done:[],known:false,
    actions:{components:'sealed common, effective zero and endpoint',geometry:'scored positions'}
  },components,{
    geometry:()=>end.cells.filter(c=>rockSubjects.includes(c.key)).map(({key,scale,body,edge})=>({
      key,scale,body:body.sites,edge:edge.sites
    }))
  })
  return review
}

// The minimum of sum |error + gain * detail| is at a breakpoint (or
// constant). At most 16 samples. No coefficient or fitted image is retained.
function gainError(errors,detail){
  const loss=gain=>errors.reduce((sum,e,i)=>sum+Math.abs(e+gain*detail[i]),0)
  let minimum=loss(0)
  for(const [i,d] of detail.entries())if(d!==0){
    const gain=-errors[i]/d
    assert(Number.isFinite(gain))
    minimum=Math.min(minimum,loss(gain))
  }
  return minimum
}

function objectCells(zones,key){
  const origin=zones.windows[key]
  assert(Array.isArray(origin)&&origin.length===2&&origin.every(v=>Number.isSafeInteger(v)&&v>=0&&v%4===0))
  const [left,top]=origin
  assert(left+128<=1024&&top+128<=768)
  const pair=zones.cells.filter(c=>c.key===key)
  assert.equal(pair.length,2)
  function positions(scale){
    const rows=pair.find(c=>c.scale===scale)?.positions
    assert(Array.isArray(rows)&&rows.length)
    return rows
  }
  const cells=new Map(),sites=new Set()
  for(const [i,w,edge,r,g,b] of positions(1)){
    assert(Number.isSafeInteger(i)&&i>=0&&i<16384&&!sites.has(i)&&w===1)
    assert([r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=1))
    sites.add(i)
    const x=i%128,y=Math.floor(i/128),dx=x%4,dy=y%4
    const index=((top+y-dy)/4)*256+(left+x-dx)/4
    if(!cells.has(index))cells.set(index,{first:i-dx-128*dy,samples:[]})
    cells.get(index).samples.push({i,edge,rgb:[r,g,b]})
  }
  const seen=new Set()
  for(const [i,w,edge,...values] of positions(4)){
    assert(cells.has(i)&&!seen.has(i)&&w===cells.get(i).samples.length/16)
    Object.assign(cells.get(i),{index:i,edge,reference:values.slice(0,3)})
    seen.add(i)
  }
  assert.equal(seen.size,cells.size)
  return [...cells.values()]
}

// Detail-only reviews can supply just cell indices and areas. Reviews
// separating contours must also prove the edge mask at both resolutions.
function contourCells(zones,key){
  const cells=objectCells(zones,key)
  for(const {edge,samples} of cells){
    const count=samples.reduce((n,s)=>{
      assert(s.edge===0||s.edge===1,'native contour flag')
      return n+s.edge
    },0)
    assert.equal(edge,count/16,'contour projection')
  }
  return cells
}

function nativeDetail(frame,key,cells,sites){
  const y=frame[key],ground=frame['terrain'+key],area=16384
  assert(y?.length===3*area&&ground?.length===3*area)
  let error=0,ac=0,fixed=0,required=0,actual=0
  for(const {first,samples} of cells){
    const n=samples.length
    const goal=Array(n).fill(0),effect=Array(n).fill(0)
    for(const [c,weight] of [.2126,.7152,.0722].entries()){
      const offset=c*area
      let mean=0
      for(let r=0;r<4;r++)for(let col=0;col<4;col++){
        const j=offset+first+128*r+col
        assert(y[j]>=0&&y[j]<=1&&ground[j]>=0&&ground[j]<=1)
        mean+=(y[j]-ground[j])/16
      }
      const errors=[],detail=[]
      for(const [idx,{i,rgb}] of samples.entries()){
        const j=offset+i,value=y[j]-ground[j],e=y[j]-rgb[c]
        goal[idx]+=weight*(rgb[c]-ground[j])
        effect[idx]+=weight*value
        errors.push(e)
        error+=Math.abs(e)
        detail.push(value-mean)
      }
      ac+=gainError(errors,detail)
      // Triangle inequality when the sum on these body sites is fixed.
      fixed+=Math.abs(errors.reduce((a,b)=>a+b,0))
    }
    const energy=values=>{
      const avg=values.reduce((a,b)=>a+b,0)/n
      return values.reduce((s,x)=>s+(x-avg)**2,0)
    }
    required+=energy(goal)
    actual+=energy(effect)
  }
  const floor=sum=>Math.max(0,sum/(3*sites)-1e-10)
  return {mae:error/(3*sites),requiredRms:Math.sqrt(required/sites),objectRms:Math.sqrt(actual/sites),
    gainFloor:floor(ac),fixedBodyMeanFloor:floor(fixed)}
}

// These native-only exclusions neither estimate a map correlation nor
// change any continuation gate. References enter only after observation.
export function rockCellReview(initial,effective,last,zones){
  return rockSubjects.map(key=>{
    const groups=objectCells(zones,key),sites=groups.reduce((n,g)=>n+g.samples.length,0)
    const [common,zero,endpoint]=[initial,effective,last].map(f=>nativeDetail(f,key,groups,sites))
    const limit=Math.min(common.mae,zero.mae)-1/255
    return {key,sites,cells:groups.length,full:groups.filter(g=>g.samples.length===16).length,
      common,zero,endpoint,limit,rejectGain:endpoint.gainFloor>=limit,
      rejectFixedBodyMean:endpoint.fixedBodyMeanFloor>=limit}
  })
}

// An offline bound for the post-readout composition only. Leave the
// unprojected map footprint fixed, not its input-dependent chroma.
const logistic=x=>1/(1+Math.exp(-x))
function transferPixel(frame,key,j){
  const n=key?16384:49152
  const values=['terrain'+key,'typed'+key,'base'+key,key||'fit'].map(name=>{
    const a=frame[name]
    assert(a?.length===3*n&&Number.isFinite(a[j]),'incomplete transfer frame')
    return a[j]
  })
  const [g,typed,base,pixel]=values
  assert(g>=0&&g<=1&&pixel>=0&&pixel<=1&&Math.abs(base)<=1)
  const q=Math.min(1-1e-5,Math.max(1e-5,g)),ground=Math.log(q/(1-q))
  assert(Math.abs(logistic(ground+typed+base)-pixel)<1e-5,'transfer composition')
  return {ground,typed,base,pixel}
}

function transferFloor(map,native,reference,terrain){
  const derivative=x=>{const p=logistic(-Math.abs(x));return p*(1-p)}
  let residual=0,weight=0,minimum=0,change=0
  const range=map.map(({ground,typed,base},c)=>{
    const types=[typed,0,...native[c].map(p=>p.typed)]
    const grounds=terrain?[ground,...native[c].map(p=>p.ground)]:[ground]
    const lo=Math.min(...types)+Math.min(...grounds),hi=Math.max(...types)+Math.max(...grounds)
    const luma=[.2126,.7152,.0722][c]
    const w=luma*derivative(ground+typed)
    const a=luma*Math.min(derivative(lo),derivative(hi))
    const b=luma*derivative(Math.max(lo,Math.min(hi,0)))
    minimum+=a
    weight+=w
    residual+=base*w
    change+=Math.abs(base)*Math.max(b-w,w-a)
    return [lo+base,hi+base]
  })
  assert(minimum>1e-12&&Math.abs(residual)<1e-5*weight,'inconsistent footprint normal')
  // Re-centering the observed chroma shifts all three channels by at most
  // d. Clipping the re-centered vector to the original raw peak can move
  // it by at most d again, since the infinity norm changes by at most d.
  // If the original was already clipped, the new peak lies between the
  // observed peak and the re-centered peak. Include the zero clamp.
  const d=(Math.abs(residual)+change)/minimum,slack=2*d+2e-12
  return range.reduce((sum,[l,h],j)=>sum+Math.max(0,logistic(l-slack)-reference[j],
    reference[j]-logistic(h+slack)),0)/3
}

// Average over a physical 128-pixel square, independent of subject coverage.
// Prefix sums are in map pixels. A fractional boundary cuts a constant cell.
function localTerrainChange(zero,frame){
  const prefix=new Float64Array(257*193*3)
  for(let c=0;c<3;c++){
    const first=c*257*193
    for(let y=0;y<192;y++){
      let row=0
      for(let x=0;x<256;x++){
        const i=c*49152+y*256+x,j=first+y*257+x+1
        const g=frame.terrain[i],b=zero.terrain[i]
        assert(g>=1e-5&&g<=1-1e-5&&b>=1e-5&&b<=1-1e-5,'invalid terrain probability')
        row+=Math.log(g/(1-g))-Math.log(b/(1-b))
        prefix[j+257]=prefix[j]+row
      }
    }
  }
  function integral(c,x,y){
    const i=Math.min(255,Math.floor(x)),j=Math.min(191,Math.floor(y))
    const u=x-i,v=y-j,n=(193*c+j)*257+i
    return (1-v)*((1-u)*prefix[n]+u*prefix[n+1])+v*((1-u)*prefix[n+257]+u*prefix[n+258])
  }
  return (c,x,y)=>{
    const l=Math.max(0,x/4-16),t=Math.max(0,y/4-16)
    const r=Math.min(256,x/4+16),b=Math.min(192,y/4+16)
    return (integral(c,r,b)-integral(c,r,t)-integral(c,l,b)+integral(c,l,t))/((r-l)*(b-t))
  }
}

// Bound the whole coefficient box, including interior mixtures. A sampled
// improvement may disprove exclusion, but never establishes acceptance.
function driftBound(samples,mass,limit,dims){
  const size=Array(dims).fill(0)
  for(const {w,delta} of samples)for(let j=0;j<dims;j++)size[j]+=w*Math.abs(delta[j])
  const half=Array(dims).fill(.5),pending=[[half,half]]
  let lower=1,boxes=0
  while(pending.length){
    if(++boxes>4096)return {excluded:false,reason:'unresolved'}
    const [mid,radius]=pending.pop()
    const gradient=Array(dims).fill(0)
    let direct=0,taylor=0,loss=0
    for(const {w,delta,target,start,groundOnly} of samples){
      let z=dims===2?groundOnly:start,span=0
      for(let j=0;j<dims;j++){
        z+=mid[j]*delta[j]
        span+=radius[j]*Math.abs(delta[j])
      }
      const p=logistic(z),err=p-target
      loss+=w*Math.abs(err)
      direct+=w*Math.max(0,logistic(z-span)-target,target-logistic(z+span))
      // |sigmoid''|/2 <= 1/(12 sqrt(3)). Use a supporting line for |error|.
      taylor+=w*(Math.abs(err)-.049*span*span)
      const slope=w*Math.sign(err)*p*(1-p)
      for(let j=0;j<dims;j++)gradient[j]+=slope*delta[j]
    }
    let axis=0
    for(let j=0;j<dims;j++){
      taylor-=radius[j]*Math.abs(gradient[j])
      if(radius[j]*size[j]>radius[axis]*size[axis])axis=j
    }
    const floor=Math.max(direct,taylor)/mass-1e-5-1e-10
    assert(Number.isFinite(floor)&&floor<=loss/mass)
    // Refine close exclusions when a box still hides a wide loss interval.
    if(floor>=limit&&(floor-limit>=1e-4||loss/mass-floor<=5e-5)){
      lower=Math.min(lower,floor)
      continue
    }
    if(loss/mass<limit-1e-5)return {excluded:false,reason:'interior-mae'}
    if(radius[axis]<1e-10)return {excluded:false,reason:'unresolved'}
    const h=radius.slice()
    h[axis]/=2
    for(const sign of [-1,1]){
      const c=mid.slice()
      c[axis]+=sign*h[axis]
      pending.push([c,h])
    }
  }
  return {excluded:true,lower,boxes}
}

// A removal pair is a counterfactual, not a ground-truth empty background.
// Keep the terrain change fixed, including any measured dependence on the edit.
function responseStencils(f,key,scale,positions){
  const hd=scale===1,w=hd?128:256,n=hd?16384:49152,suffix=hd?key:''
  const removed=f[(hd?'native_':'ctl_')+'remove'+key]
  const soil=f[(hd?'ground_':'soil_')+'remove'+key]
  const terrain=f['terrain'+suffix]
  assert(removed?.length===3*n&&soil?.length===3*n,'incomplete removal')
  const points=new Map()
  function point(i){
    if(points.has(i))return points.get(i)
    const data=[0,0,0]
    for(const [c,luma] of [.2126,.7152,.0722].entries()){
      const j=i+c*n,{pixel}=transferPixel(f,suffix,j)
      assert([removed[j],soil[j]].every(x=>Number.isFinite(x)&&x>=0&&x<=1),'removal color')
      data[0]+=luma*pixel
      data[1]+=luma*removed[j]
      data[2]+=luma*(terrain[j]-soil[j])
    }
    points.set(i,data)
    return data
  }
  return positions.map(([i])=>{
    point(i)
    return [w,1].map(offset=>{
      const lo=point(i-offset),hi=point(i+offset)
      const [full,absent,ground]=hi.map((x,c)=>(x-lo[c])/2)
      return {full,absent,ground,response:full-absent-ground}
    })
  })
}

function removalBounds(samples,limit){
  let fixed=0,prior=0,total=0,delta=0
  for(const {weight,full,absent,ground,target,initial} of samples){
    const base=absent+ground,start=base+initial
    fixed+=weight*Math.abs(base-target)
    prior+=weight*Math.abs(start-target)
    total+=weight*(full-base)**2
    delta+=weight*(full-start)**2
  }
  // Cross-check each decomposition against the response stored at its stencil.
  // A whole-response result must never silently use the update-only baseline.
  let fullError=0,initialError=0,fullEnergy=0,updateEnergy=0
  for(let i=samples.length-1;i>=0;i--){
    const s=samples[i],change=s.response-s.initial
    fullError+=s.weight*Math.abs(s.full-s.target-s.response)
    initialError+=s.weight*Math.abs(s.full-s.target-change)
    fullEnergy+=s.weight*s.response**2
    updateEnergy+=s.weight*change**2
  }
  // A change of fixed RMS can reduce weighted MAE by at most that RMS.
  function bound(error,energy){
    const rms=Math.sqrt(energy),lower=Math.max(0,error-rms)
    return {fixed:error,rms,needed:Math.max(0,error-limit),lower,excluded:lower>limit+1e-5}
  }
  const whole=bound(fixed,total),update=bound(prior,delta)
  assert(Math.abs(whole.fixed-fullError)<1e-10&&Math.abs(update.fixed-initialError)<1e-10&&
    Math.abs(whole.rms-Math.sqrt(fullEnergy))<1e-10&&Math.abs(update.rms-Math.sqrt(updateEnergy))<1e-10,
  'inconsistent removal bounds')
  return {whole,update}
}

export function objectResponseReview(common,zero,frame,zones){
  assert.deepEqual(zones.cells.map(x=>x.key+'/'+x.scale).sort(),['002/1','002/4','036/1','036/4','038/1','038/4'])
  const results=[]
  for(const key of ['002',...rockSubjects]){
    contourCells(zones,key)
    const native=zones.cells.find(c=>c.key===key&&c.scale===1)
    const map=zones.cells.find(c=>c.key===key&&c.scale===4)
    for(const cell of [native,map]){
      const {scale,positions}=cell
      for(const row of positions){
        assert(row.length===8&&row.slice(3,6).every(v=>v>=0&&v<=1)&&
          row.slice(6).every(v=>Number.isFinite(v)&&Math.abs(v)<=.5),'reference gradient')
      }
      const frames=[common,zero,frame]
      const scores=frames.map(f=>spatialScore(cell,f))
      const [before,start,actual]=frames.map(f=>responseStencils(f,key,scale,positions))
      function measure(name,weight){
        const rows=[],samples=[]
        let mass=0
        for(const [i,p] of positions.entries()){
          const w=weight(p)
          if(!w)continue
          rows.push([p[0],w,w,...p.slice(3)])
          mass+=w
          for(const axis of [0,1]){
            samples.push({...actual[i][axis],weight:w,target:p[6+axis],common:before[i][axis].full,
              zero:start[i][axis].full,initial:start[i][axis].response})
          }
        }
        if(!mass)return null
        for(const s of samples)s.weight/=2*mass
        const mean=fn=>samples.reduce((sum,s)=>sum+s.weight*fn(s),0)
        const error=key=>mean(s=>Math.abs(s[key]-s.target))
        const limit=Math.min(error('common'),error('zero'))-.001
        const metric=name==='interior'?spatialScore({...cell,positions:rows},frame).body:scores[2][name]
        assert(Math.abs(error('full')-metric.error)<1e-10,'inconsistent gradient error')
        return {sites:rows.length,area:mass*scale**2,correlation:metric.corr,limit,
          common:error('common'),zero:error('zero'),actual:error('full'),removed:error('absent'),
          terrainRms:Math.sqrt(mean(s=>s.ground**2)),...removalBounds(samples,limit)}
      }
      results.push({key,scale,body:measure('body',p=>p[1]),edge:measure('edge',p=>p[2]),
        interior:measure('interior',p=>p[1]-p[2]),approval:false})
    }
  }
  return results
}

// A retrospective counterexample, chosen after inspecting the archived
// observations. The fixed pair is shared by all subjects and steps.
// Only the removal, terrain and footprint enter the luminance control.
function rectangleLuminance(frame,zones,key){
  const [left,top]=zones.windows[key]
  const rect=zones.footprints?.[key]
  assert(Array.isArray(rect)&&rect.length===4&&rect.every(Number.isSafeInteger),'rectangle geometry')
  const [x,y,w,h]=rect
  assert(x>=0&&y>=0&&w>0&&h>0&&x+w<=1024&&y+h<=768&&x<left+128&&y<top+128&&
    x+w>left&&y+h>top,'rectangle geometry')
  // Rectangular area and its bilinear lift are both separable. Use
  // world grid coordinates so no crop edge changes the footprint.
  function axis(start,end,origin){
    const area=i=>Math.max(0,Math.min(end,4*i+4)-Math.max(start,4*i))/4
    return Array.from({length:128},(_,j)=>{
      const p=origin+j,t=(p+.5)/4-.5,i=Math.floor(t),f=t-i
      return {hard:+(p>=start&&p<end),smooth:(1-f)*area(i)+f*area(i+1)}
    })
  }
  const xs=axis(x,x+w,left),ys=axis(y,y+h,top)
  const removed=frame['native_remove'+key],terrain=frame['terrain'+key],soil=frame['ground_remove'+key]
  const n=16384,gray=new Float64Array(3*n),weights=[.2126,.7152,.0722]
  let min=1,max=0
  for(let i=0;i<n;i++){
    const a=xs[i%128],b=ys[Math.floor(i/128)]
    let base=0
    for(let c=0;c<3;c++){
      const j=i+c*n
      assert([removed[j],terrain[j],soil[j]].every(v=>Number.isFinite(v)&&v>=0&&v<=1),'negative color')
      base+=weights[c]*(removed[j]+(terrain[j]-soil[j]))
    }
    const value=base+(a.hard*b.hard+23*a.smooth*b.smooth)/256
    assert(value>=0&&value<=1,'negative range')
    min=Math.min(min,value)
    max=Math.max(max,value)
    gray[i]=gray[i+n]=gray[i+2*n]=value
  }
  return {luminance:{[key]:gray},range:[min,max]}
}

export function rectangleNegativeReview(common,zero,frame,zones){
  const observations=objectResponseReview(common,zero,frame,zones)
  return observations.filter(r=>r.scale===1).map(({key,body,edge,interior})=>{
    const cell=zones.cells.find(c=>c.key===key&&c.scale===1)
    const {luminance,range}=rectangleLuminance(frame,zones,key)
    const views=[common,zero,luminance],scores=views.map(f=>spatialScore(cell,f))
    function compare(rows,check){
      const [before,start,negative]=rows
      assert(Math.abs(before.error-check.common)<1e-10&&Math.abs(start.error-check.zero)<1e-10)
      const correlationMargin=rows.every(r=>Number.isFinite(r.corr))?
        negative.corr-Math.max(before.corr,start.corr)-.02:null
      return {common:before,zero:start,negative,errorMargin:check.limit-negative.error,correlationMargin}
    }
    const positions=cell.positions.filter(p=>!p[2]).map(p=>[p[0],1,1,...p.slice(3)])
    return {kind:'rectangle-negative',key,scale:1,range,approval:false,
      body:compare(scores.map(r=>r.body),body),edge:compare(scores.map(r=>r.edge),edge),
      interior:interior?compare(views.map(f=>spatialScore({...cell,positions},f).body),interior):null}
  })
}

// The endpoints are the saved pixels. Only the two mixed cases are
// synthesized. Small differences can include endpoint rounding.
function orderEffects(totals,mass){
  if(!mass)return null
  const [zero,terrainOnly,objectOnly,actual]=totals.map(x=>x/mass)
  const effect=(first,last)=>({first,last,average:(first+last)/2,oppositeSigns:first*last<0})
  const terrain=effect(terrainOnly-zero,actual-objectOnly)
  const object=effect(objectOnly-zero,actual-terrainOnly)
  const change=actual-zero
  assert(Math.abs(change-terrain.average-object.average)<1e-12)
  return {zero,terrainOnly,objectOnly,actual,change,terrain,object}
}

function regionalEffects(points,width,region){
  const rgb=[0,0,0,0],gradient=[0,0,0,0]
  let sites=0,mass=0,pairs=0,pairMass=0
  for(const [i,p] of points){
    const w=p[region]
    if(!w)continue
    sites++
    mass+=w
    for(let k=0;k<4;k++)rgb[k]+=w*p.error[k]
    // Each unordered pair contributes once, within the same region.
    for(const offset of [1,width]){
      if(offset===1&&i%width===width-1)continue
      const q=points.get(i+offset)
      if(!q?.[region])continue
      const weight=Math.min(w,q[region])
      pairs++
      pairMass+=weight
      for(let k=0;k<4;k++)gradient[k]+=weight*Math.abs(p.luma[k]-q.luma[k])
    }
  }
  return {sites,mass,pairs,pairMass,mae:orderEffects(rgb,mass),lumaDifference:orderEffects(gradient,pairMass)}
}

export function terrainDriftReview(common,zero,frame,zones){
  assert.deepEqual(zones.cells.map(x=>x.key+'/'+x.scale).sort(),['002/1','002/4','036/1','036/4','038/1','038/4'])
  for(const f of [zero,frame])assert.equal(f.terrain?.length,3*49152)
  const average=localTerrainChange(zero,frame),results=[]
  for(const key of ['002',...rockSubjects]){
    const cells=contourCells(zones,key)
    for(const scale of [1,4]){
      const native=scale===1,suffix=native?key:'',width=native?128:256,n=native?16384:49152
      const [left,top]=native?zones.windows[key]:[0,0]
      const samples=[],points=new Map()
      let mass=0,sites=0
      const scores={common:0,zero:0,actual:0,local:0}
      function add(i,w,rgb,edge){
        const error=[0,0,0,0],luma=[0,0,0,0]
        points.set(i,{body:w,edge,interior:w-edge,error,luma})
        const x=left+scale*(i%width+.5),y=top+scale*(Math.floor(i/width)+.5)
        assert(rgb.length===3&&rgb.every(v=>Number.isFinite(v)&&v>=0&&v<=1))
        sites++
        for(const [c,target] of rgb.entries()){
          const j=i+c*n,before=transferPixel(common,suffix,j)
          const a=transferPixel(zero,suffix,j),b=transferPixel(frame,suffix,j)
          const mean=average(c,x,y),delta=[mean,b.ground-a.ground-mean,b.typed-a.typed,b.base-a.base]
          assert(delta.every(Number.isFinite))
          const start=a.ground+a.typed+a.base,groundOnly=a.ground+b.typed+b.base
          samples.push({start,groundOnly,target,delta,w})
          const pixels=[a.pixel,logistic(b.ground+a.typed+a.base),logistic(groundOnly),b.pixel]
          for(const [k,value] of pixels.entries()){
            const residual=value-target
            error[k]+=Math.abs(residual)/3
            luma[k]+=[.2126,.7152,.0722][c]*residual
          }
          mass+=w
          scores.common+=w*Math.abs(before.pixel-target)
          scores.zero+=w*Math.abs(a.pixel-target)
          scores.actual+=w*Math.abs(b.pixel-target)
          scores.local+=w*Math.abs(logistic(b.ground+b.typed+b.base-mean)-target)
        }
      }
      for(const cell of cells){
        if(native)for(const sample of cell.samples)add(sample.i,1,sample.rgb,sample.edge)
        else add(cell.index,cell.samples.length/16,cell.reference,cell.edge)
      }
      for(const name of Object.keys(scores))scores[name]/=mass
      const limit=Math.min(scores.common,scores.zero)-1/255
      const range=dims=>scores.actual<limit-1e-5?{excluded:false,reason:'observed-mae'}:
        driftBound(samples,mass,limit,dims)
      const orders=Object.fromEntries(['body','edge','interior'].map(name=>[name,regionalEffects(points,width,name)]))
      assert.equal(orders.body.mass,orders.edge.mass+orders.interior.mass)
      assert(Math.abs(orders.body.mae.zero-scores.zero)<1e-10&&Math.abs(orders.body.mae.actual-scores.actual)<1e-10)
      results.push({key,scale,sites,limit,...scores,approval:false,terrain:range(2),combined:range(4),orders})
    }
  }
  return results
}

export function mapTransferReview(common,zero,frame,zones){
  return ['002',...rockSubjects].map(key=>{
    const cells=objectCells(zones,key)
    const score={common:0,zero:0,mae:0,meanMAE:0,typedFloor:0,terrainFloor:0}
    let mass=0
    for(const {first,samples,index,reference} of cells){
      const n=samples.length
      assert(reference.length===3&&reference.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
      const map=[],native=[]
      for(const [c,target] of reference.entries()){
        const i=index+c*49152
        for(const [name,input] of [['common',common],['zero',zero]]){
          const p=input.fit?.[i]
          assert(input.fit?.length===3*49152&&Number.isFinite(p)&&p>=0&&p<=1)
          score[name]+=n*Math.abs(p-target)/3
        }
        const pixel=transferPixel(frame,'',i)
        map.push(pixel)
        score.mae+=n*Math.abs(pixel.pixel-target)/3
        const block=Array.from({length:16},(_,j)=>transferPixel(frame,key,first+128*Math.floor(j/4)+j%4+c*16384))
        native.push(block)
        score.meanMAE+=n*Math.abs(block.reduce((s,p)=>s+p.pixel,0)/16-target)/3
      }
      score.typedFloor+=n*transferFloor(map,native,reference,false)
      score.terrainFloor+=n*transferFloor(map,native,reference,true)
      mass+=n
    }
    for(const name in score)score[name]/=mass
    const limit=Math.min(score.common,score.zero)-1/255
    // Allow the existing reconstruction tolerance against exclusion.
    for(const name of ['typedFloor','terrainFloor'])score[name]=Math.max(0,score[name]-1e-5)
    return {key,cells:cells.length,limit,...score,rejectTyped:score.typedFloor>=limit,
      rejectTerrain:score.terrainFloor>=limit}
  })
}

// Each effect is the native body MAE derivative at the *same* starting
// state, dotted with a descent direction or the actual AdamW displacement.
// A tangent is not a prediction for a separately trained model.
const nativeKeys=['002',...rockSubjects]
const directions=['actualTotal','objectCoreRgb','objectSupportStructure','structuredObjective','wholeFrameFidelity']
const indexRange=(start,length)=>Array.from({length},(_,i)=>start+i)
const nativeGroups={
  terrain:[...indexRange(64,12),...indexRange(86,6)],shared:[...indexRange(0,64),108],
  object:indexRange(76,10),object_footprints:indexRange(92,4),object_tree:indexRange(96,4),
  object_rock:indexRange(100,4),object_vegetation:indexRange(104,4)
}
const bySubject=fn=>Object.fromEntries(nativeKeys.map(k=>[k,fn(k)]))
const flip=(a,b)=>(a<0&&b>0)||(a>0&&b<0)

function measuredDirection(roles,key,measured){
  function values(group){
    const e=roles[group].effects[key]
    assert.deepEqual(Object.keys(e.lossDirections).sort(),directions)
    assert.equal(e.lossDirections.actualTotal,e.rawDescent.dot)
    const v={raw:e.rawDescent.dot,projected:e.projectedDescent.dot,actual:e.actual.dot,decay:e.decay,...e.lossDirections}
    assert(Object.values(v).every(Number.isFinite))
    return v
  }
  const all=values('all')
  const {raw,projected,actual,decay}=all
  const parts=Object.keys(nativeGroups).map(values)
  // Compare only disjoint partitions of the same dot product. Do not
  // reconstruct the independent total gradient by adding the four losses.
  for(const name of Object.keys(all)){
    const sum=parts.reduce((s,p)=>s+p[name],0)
    const magnitude=parts.reduce((s,p)=>s+Math.abs(p[name]),0)
    assert(Math.abs(sum-all[name])<=1e-12*Math.max(1,magnitude),'inconsistent split '+name)
  }
  const groups={terrain:parts[0].actual,shared:parts[1].actual,objects:parts.slice(2).reduce((s,p)=>s+p.actual,0)}
  return {raw,projected,actual,decay,groups,measured,lossDirections:roles.all.effects[key].lossDirections,
    projectionFlip:flip(raw,projected),optimizerFlip:flip(projected,actual),responseFlip:flip(actual,measured)}
}

export function nativeUpdateReview(arm,rows,frames){
  assert(['J','F'].includes(arm)&&rows.length>0&&rows.length<=20&&frames.length>=2)
  const at=new Map()
  for(const f of frames){
    assert(f.arm===arm&&Number.isSafeInteger(f.step)&&f.step>(at.size?[...at.keys()].at(-1):9))
    assert.equal(f.baseline,f.step===10?'effective':'trained')
    assert(f.state&&nativeKeys.every(k=>Number.isFinite(f.mae[k])&&f.mae[k]>=0&&f.mae[k]<=1&&/^[a-f0-9]{64}$/.test(f.hashes[k])))
    at.set(f.step,f)
  }
  assert(at.has(10)&&at.has(11)&&frames.at(-1).step===10+rows.length)
  const steps=rows.map((r,i)=>{
    const step=11+i
    assert(r.step===step&&r.arm===arm)
    assert.deepEqual(r.counts,{generator:step,discriminator:step})
    assert.deepEqual(r.groups,nativeGroups)
    assert.deepEqual(Object.keys(r.roles).sort(),['all',...Object.keys(nativeGroups)].sort())
    assert.deepEqual(Object.keys(r.gradients).sort(),directions)
    assert.deepEqual(Object.keys(r.local.globalGradients).sort(),directions)
    for(const name of ['objectCoreRgb','objectSupportStructure','wholeFrameFidelity'])
      assert.deepEqual(r.gradients[name],r.local.globalGradients[name])
    assert.deepEqual(r.roles.all.raw,r.gradients.actualTotal)
    assert.deepEqual(r.roles.all.projected,r.local.projected)
    assert.deepEqual(r.G.gradient,r.local.projected)
    assert.deepEqual(r.G.delta,r.roles.all.actual)
    assert.deepEqual(r.G.moments,r.roles.all.moments)
    for(const name of ['G','D']){
      const update=r[name]
      assert(update.delta&&update.previous&&update.moments)
      for(const m of ['exp_avg','exp_avg_sq'])assert(update.previous[m]&&update.moments[m])
      if(i)assert.deepEqual(rows[i-1][name].moments,update.previous)
    }
    assert.deepEqual(r.before,r.local.bodies)
    const before=at.get(step-1),after=at.get(step)
    if(after)assert.deepEqual(r.state,after.state)
    const subjects=bySubject(key=>{
      const initial=r.before[key]
      assert(Number.isFinite(initial)&&initial>=0&&initial<=1&&/^[a-f0-9]{64}$/.test(r.local.prediction[key]))
      if(before){
        assert.equal(before.hashes[key],r.local.prediction[key])
        // Independently scored float64 vs the training FP32 reduction on
        // the identical bytes. Never use this check for a quality threshold.
        assert(Math.abs(before.mae[key]-initial)<=2**-23)
      }
      const final=after?after.mae[key]:rows[i+1].before[key]
      const measured=final-(before?before.mae[key]:initial)
      return measuredDirection(r.roles,key,measured)
    })
    return {step,source:after?'observation':'next-training',subjects}
  })
  const first=limit=>steps.find(s=>rockSubjects.every(k=>s.subjects[k].measured>limit))?.step??null
  return {arm,steps,firstBothWorse:first(0),firstBothOverLimit:first(1/255)}
}

// In this study only the total and structured derivatives receive the
// local addend. Bound its effect on native MAE before the head projection.
// No individual derivative, model input or optimizer setting is replaced.
export function mapDirectionBounds(row,key,signals){
  function norm(summary){
    assert(summary?.n===2243023&&Number.isFinite(summary.norm)&&summary.norm>=0)
    return summary.norm
  }
  const probe=norm(row.measurementGradients[key]),local=norm(row.local.roles.all.local)
  return Object.fromEntries(['actualTotal','structuredObjective'].map(name=>{
    const joint=norm(row.gradients[name]),map=norm(row.local.globalGradients[name]),dot=signals[name]
    // Norms square FP32 then sum in FP64. Allow 1e-4 of the sum of
    // magnitudes for FP32 squares and addition, FP64 sums (< 2^22
    // entries) and reconstruction. Pad near zero independently.
    const scale=local+map+joint
    const pad=1e-4*(probe+1e-15)*(scale+1e-15)+1e-12
    const radius=probe*local+pad
    assert(Number.isFinite(dot)&&Number.isFinite(radius)&&Math.abs(dot)<=probe*joint+pad)
    assert(Math.abs(map-joint)<=local+1e-4*scale+1e-12)
    const range=[dot-radius,dot+radius]
    assert(range.every(Number.isFinite)&&range[0]<=probe*map+pad&&range[1]>=-probe*map-pad)
    return [name,range]
  }))
}

function intersectDirections(...bounds){
  const low=Math.max(...bounds.map(x=>x[0])),high=Math.min(...bounds.map(x=>x[1]))
  assert(Number.isFinite(low)&&Number.isFinite(high)&&low<=high,'inconsistent direction evidence')
  return [low,high]
}

// J = map + L before projection. For any t, bound the difference between
// the local descent effect and t times the measured joint effect by
// ||probe|| * ||L - t J||. Choices of t only affect tightness.
function localDirection(l,g,j,p,d,limit=2){
  const scale=l+g+j,pad=1e-4*(p+1e-15)*(scale+1e-15)+1e-12
  assert([l,g,j,p].every(v=>Number.isFinite(v)&&v>=0)&&Number.isFinite(d))
  assert(2*Math.max(l,g,j)<=scale+1e-4*scale+1e-12&&Math.abs(d)<=p*j+pad)
  let range=[-p*l-pad,p*l+pad]
  const product=(l*l+j*j-g*g)/2,center=j?product/(j*j):0
  const offset=Math.sqrt(Math.max(0,l*l-product*center))
  const normal=Math.sqrt(Math.max(0,(p*j)**2-d*d))
  const side=normal?d*offset/(j*normal):0
  for(const guess of [1,center,center-side,center+side]){
    const t=Math.min(limit,Math.max(-limit,guess)),u=1-t
    const square=u*l*l+t*g*g-u*t*j*j
    // Bound the squared norms and FP32 vector addition before any
    // cancellation. Include an absolute allowance at zero.
    const error=1e-4*(Math.abs(u)*l*l+Math.abs(t)*(g+l)**2+Math.abs(u*t)*j*j)+1e-25
    assert(square>=-error)
    const radius=(p*1.00001+1e-15)*Math.sqrt(Math.max(0,square)+error)+pad
    range=intersectDirections(range,[t*d-radius,t*d+radius])
  }
  return range
}

// compare() formed dot and cosine in FP64, summary() squared FP32.
function probeLength(role,e,n){
  const sizes=[]
  for(const [field,source] of [['rawDescent','raw'],['projectedDescent','projected'],['actual','actual']]){
    const vector=role[source],x=e[field]
    assert(vector?.n===n&&Number.isFinite(vector.norm)&&vector.norm>=0)
    assert(Number.isFinite(x?.dot)&&(x.cosine===null||Number.isFinite(x.cosine)&&Math.abs(x.cosine)<=1))
    if(x.cosine===null||x.cosine===0)assert.equal(Math.abs(x.dot),0)
    if(vector.norm<1e-10||x.cosine===0)continue
    const size=x.cosine===null?0:x.dot/(x.cosine*vector.norm)
    assert(Number.isFinite(size)&&size>=0)
    sizes.push(size)
  }
  const high=Math.max(...sizes)
  assert(sizes.length>=2&&high-Math.min(...sizes)<=1e-5*high+1e-12,'inconsistent probe length')
  return high
}

export function sharedLocalBounds(row,key){
  assert.deepEqual(row.groups,nativeGroups)
  const all=row.roles?.all,base=row.local?.roles?.all
  const signals=all?.effects?.[key]?.lossDirections,probe=row.measurementGradients?.[key]?.norm
  assert(signals&&Number.isFinite(probe)&&base?.local&&row.local.globalGradients&&row.gradients,'missing local evidence')
  const old=mapDirectionBounds(row,key,signals)
  assert.deepEqual(all.raw,row.gradients.actualTotal)
  assert.deepEqual(base.globalRaw,row.local.globalGradients.actualTotal)
  const local=base.local.norm
  const terms=Object.keys(old).map(name=>{
    const joint=row.gradients[name].norm,map=row.local.globalGradients[name].norm
    return localDirection(local,map,joint,probe,signals[name])
  })
  let count=0,p2=0,l2=0,g2=0,j2=0,dot=0
  const sum=[0,0]
  for(const name of Object.keys(nativeGroups)){
    const part=row.roles[name],sample=row.local.roles[name]
    assert(part?.raw&&sample?.local&&sample.globalRaw&&part.effects?.[key]?.lossDirections,'missing group evidence')
    const e=part.effects[key],n=part.raw.n
    assert(Number.isSafeInteger(n)&&n>0&&sample.local.n===n&&sample.globalRaw.n===n)
    const p=probeLength(part,e,n),l=sample.local.norm,g=sample.globalRaw.norm,j=part.raw.norm
    const d=e.rawDescent.dot,x=sample.localVsGlobal?.dot
    assert.equal(d,e.lossDirections.actualTotal)
    assert(Number.isFinite(x)&&Math.abs(x)<=l*g*1.00001+1e-12)
    assert(Math.abs(g*g+l*l+2*x-j*j)<=1e-4*(g*g+l*l+j*j)+1e-24)
    const bounds=localDirection(l,g,j,p*1.00001+1e-12,d)
    sum[0]+=bounds[0]
    sum[1]+=bounds[1]
    count+=n
    p2+=p*p
    l2+=l*l
    g2+=g*g
    j2+=j*j
    dot+=d
  }
  assert.equal(count,all.raw.n)
  assert(Math.abs(dot-signals.actualTotal)<=1e-10*(1+probe*all.raw.norm))
  for(const [squared,norm] of [[p2,probe],[l2,local],[g2,base.globalRaw.norm],[j2,all.raw.norm]]){
    assert(Math.abs(Math.sqrt(squared)-norm)<=1e-5*norm+1e-11,'inconsistent group norms')
  }
  const range=intersectDirections(...terms,sum)
  const result={local:range}
  for(const [name,baseline] of Object.entries(old)){
    const pad=1e-4*(probe+1e-15)*(local+row.local.globalGradients[name].norm+row.gradients[name].norm+1e-15)+1e-12
    result[name]=intersectDirections(baseline,[signals[name]-range[1]-pad,signals[name]-range[0]+pad])
  }
  return result
}

export function reviewLocalDirections(row){
  return bySubject(key=>{
    try{
      return {verified:true,...sharedLocalBounds(row,key)}
    }catch(error){
      if(!(error instanceof assert.AssertionError))throw error
      return {verified:false,reason:error.message.replace(/\s+/g,' ').slice(0,200)}
    }
  })
}

// Let A=-.1*g, B=-.9*m_previous and M=-m_current. M=A+B.
// Use the gradient as a common axis for M and the recorded displacement.
// Their angular separation is at least the difference of the polar angles.
function momentGeometry(part,prior,decay,stress){
  const a=.1*part.projected.norm,b=.9*prior.moments.exp_avg.norm,m=part.moments.exp_avg.norm
  const s=part.actual.norm,x=part.projectedDescentVsActual
  assert([a,b,m,s].every(v=>Number.isFinite(v)&&v>1e-12),'degenerate moment')
  assert(Number.isFinite(x?.cosine)&&Math.abs(x.cosine)<=1&&Number.isFinite(x.dot))
  assert(Math.abs(x.dot-x.cosine*10*a*s)<=1e-5*10*a*s+1e-15)
  const term=m*m+a*a-b*b,pad=1e-4*(m*m+a*a+b*b)+1e-25
  const [low,high]=intersectDirections([-1,1],[(term-pad)/(2*a*m),(term+pad)/(2*a*m)])
  const observed=Math.acos(x.cosine)
  const angle=Math.max(0,Math.acos(high)-observed-1e-4,observed-Math.acos(low)-1e-4)
  // Beyond a right angle the nearest point on the nonnegative ray is zero.
  const distance=Math.max(0,s*Math.sin(Math.min(Math.PI/2,angle))-decay-1e-12)
  const subjects=bySubject(key=>{
    const effect=part.effects?.[key]
    assert(effect&&Number.isFinite(effect.decay)&&part.projected.n===part.actual.n)
    const p=probeLength(part,effect,part.actual.n)*1.00001+1e-12
    assert(Math.abs(effect.decay)<=p*decay+1e-12)
    const gradient=.1*effect.projectedDescent.dot
    // localDirection bounds dot(q,L) given J=L+other. For B use J=-A=B-M.
    // The current gradient can be much shorter than either moment.
    // Larger t improves this bound while all cancellation costs remain included.
    const current=localDirection(m,b,a,p,gradient,128)
    const history=localDirection(b,m,a,p,-gradient,128)
    const corrected=effect.actual.dot-effect.decay,radius=p*stress+1e-12
    assert([corrected,radius].every(Number.isFinite))
    return {gradient,history,current,corrected,sensitivity:[corrected-radius,corrected+radius]}
  })
  return {cosine:[low,high],angle,distance,stressDistance:Math.max(0,distance-stress),subjects}
}

export function reviewMomentDirections(row,previous,optimizer){
  try{
    assert.deepEqual(optimizer,{kind:'AdamW',lr:.0001,weight_decay:.01,betas:[.9,.999],
      eps:1e-8,foreach:false,fused:false,initial:'empty'})
    assert(previous&&previous.step===row.step-1&&previous.arm==='J'&&row.arm==='J','missing adjacent J step')
    for(const r of [previous,row]){
      assert(Number.isSafeInteger(r.step)&&r.step>=11&&r.step<=30)
      assert.deepEqual(r.groups,nativeGroups)
      assert.deepEqual(r.counts,{generator:r.step,discriminator:r.step})
      assert(r.G?.moments&&r.D?.moments&&r.roles?.all)
      assert.deepEqual(r.roles.all.moments,r.G.moments)
      for(const group of ['all',...Object.keys(nativeGroups)]){
        const part=r.roles[group],n=part?.projected?.n
        assert(Number.isSafeInteger(n)&&n>0&&part.actual?.n===n&&part.moments)
        assert([part.actual.norm,part.projected.norm].every(v=>Number.isFinite(v)&&v>=0))
        for(const k of ['exp_avg','exp_avg_sq']){
          const v=part.moments[k]
          assert(v?.n===n&&Number.isFinite(v.norm)&&v.norm>=0&&/^[a-f0-9]{64}$/.test(v.sha256))
        }
      }
    }
    for(const k of ['G','D'])assert.deepEqual(row[k].previous,previous[k].moments)
    assert(row.roles.all.raw&&row.roles.all.effects)
    assert.deepEqual(row.roles.all.projected,row.G.gradient)
    assert.deepEqual(row.roles.all.actual,row.G.delta)
    const names=Object.keys(nativeGroups),all=row.roles.all
    for(const r of [row,previous]){
      const parts=names.map(k=>r.roles[k])
      assert.equal(parts.reduce((v,x)=>v+x.projected.n,0),r.roles.all.projected.n)
      for(const get of [x=>x.projected,x=>x.actual,x=>x.moments.exp_avg,x=>x.moments.exp_avg_sq]){
        const total=get(r.roles.all).norm
        assert(Math.abs(Math.hypot(...parts.map(p=>get(p).norm))-total)<=1e-5*total+1e-12)
      }
    }
    for(const key of nativeKeys){
      const probe=row.measurementGradients?.[key]
      assert(probe?.n===all.actual.n&&Number.isFinite(probe.norm)&&probe.norm>=0)
      const full=probeLength(all,all.effects[key]??{},probe.n)
      const split=names.map(name=>{
        const part=row.roles[name]
        assert(part.raw&&part.effects?.[key])
        return probeLength(part,part.effects[key],part.projected.n)
      })
      for(const size of [full,Math.hypot(...split)])
        assert(Math.abs(size-probe.norm)<=1e-5*probe.norm+1e-12,'inconsistent moment probe')
      for(const get of [e=>e.projectedDescent.dot,e=>e.actual.dot,e=>e.decay]){
        const parts=names.map(name=>get(row.roles[name].effects[key]))
        assert(parts.every(Number.isFinite))
        assert(Math.abs(parts.reduce((a,b)=>a+b,0)-get(all.effects[key]))<=
          1e-12*(1+parts.reduce((v,x)=>v+Math.abs(x),0)),'inconsistent moment effect')
      }
    }
    const decay=row.G.decay?.norm
    assert(Number.isFinite(decay)&&decay>=0&&row.G.decay.n===all.actual.n)
    const stress=1e-6*(decay/(optimizer.lr*optimizer.weight_decay)+decay+all.actual.norm)+1e-12
    const groups={}
    for(const name of names){
      assert.equal(row.roles[name].projected.n,previous.roles[name].projected.n)
      try{
        groups[name]={verified:true,...momentGeometry(row.roles[name],previous.roles[name],decay,stress)}
      }catch(error){
        if(!(error instanceof assert.AssertionError))throw error
        groups[name]={verified:false,reason:error.message.slice(0,160)}
      }
    }
    return {verified:true,stress,groups}
  }catch(error){
    if(!(error instanceof assert.AssertionError))throw error
    return {verified:false,reason:error.message.slice(0,160)}
  }
}

// Each grid site supplies its whole intersection with the strip, or none.
function stripCoverage(strip,area,weights){
  const pixels=Math.round(strip.above*area)
  assert(Number.isFinite(strip.above)&&strip.above>=0&&strip.above<=1&&
    Math.abs(strip.above*area-pixels)<1e-8,'nonintegral strip coverage')
  assert((strip.peak>1/255)===(pixels>0)&&strip.mean+1e-12>=strip.above/255&&
    strip.mean<=strip.above*strip.peak+(1-strip.above)/255+1e-12,'inconsistent strip coverage')
  if(!weights)return {sites:area,pixels,minSites:pixels,maxSites:pixels}
  const lo=new Int32Array(pixels+1).fill(weights.size+1),hi=new Int32Array(pixels+1).fill(-1)
  lo[0]=hi[0]=0
  for(const w of weights.values()){
    for(let n=pixels;n>=w;n--)if(hi[n-w]>=0){
      lo[n]=Math.min(lo[n],lo[n-w]+1)
      hi[n]=Math.max(hi[n],hi[n-w]+1)
    }
  }
  assert(hi[pixels]>=0,'unreachable strip coverage')
  return {sites:weights.size,pixels,minSites:lo[pixels],maxSites:hi[pixels]}
}

// A visible crown can react while the physical strip removed by resizing hardly moves.
// Work in native pixel units for geometry. A touched map cell is never exterior.
export function sizeResponseReview(zones,variants,controls){
  const [left,top]=zones.windows['002']
  assert([left,top].every(n=>Number.isSafeInteger(n)&&n>=0&&n%4===0)&&left<=896&&top<=640)
  function table(key){
    const matches=variants.filter(v=>v.key===key)
    assert.equal(matches.length,1)
    return matches[0].table
  }
  const original=table('original'),smaller=table('size002')
  const subjects=original.filter(r=>r.objectId.endsWith(':002'))
  assert.equal(subjects.length,1)
  const item=subjects[0],changed=smaller[original.indexOf(item)]
  assert.deepEqual(smaller,original.map(r=>r===item?{...r,footprint:changed.footprint}:r))
  const box=({footprint:{x,y,width,height}})=>[x,y,width,height]
  const [x,y,w,h]=box(item),[u,v,a,b]=box(changed)
  assert.deepEqual(box(item),zones.footprints['002'])
  assert([...box(item),...box(changed)].every(Number.isSafeInteger))
  assert(x>=left&&y>=top&&x+w<=left+128&&y+h<=top+128&&a>0&&b>0&&a<w&&b<h)
  assert(2*x+w===2*u+a&&2*y+h===2*v+b,'not a concentric shrink')
  const core=w*h,kept=a*b,band=core-kept
  const project=i=>Math.floor((top+Math.floor(i/128))/4)*256+Math.floor((left+i%128)/4)
  for(const row of original){
    const [i,j,r,t]=box(row)
    assert([i,j,r,t].every(Number.isSafeInteger)&&i>=0&&j>=0&&r>0&&t>0&&i+r<=1024&&j+t<=768)
  }
  const stripPixels=[],touched=new Set(),projection=new Map(),weights=new Map()
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++){
    const cell=project((j-top)*128+i-left)
    touched.add(cell)
    if(i<u||i>=u+a||j<v||j>=v+b){
      stripPixels.push([i+.5,j+.5])
      weights.set(cell,(weights.get(cell)??0)+1)
    }
  }
  const size=controls.size002.byScale,remove=controls.remove002.byScale
  const far=size[4].zones.far
  const valid=x=>Number.isFinite(x)&&x>=0&&x<=1
  assert(Number.isSafeInteger(far.mass)&&far.mass>0&&far.mass<=49152&&valid(far.mean))
  const scales={}
  for(const s of [1,4]){
    const cells=zones.cells.filter(c=>c.key==='002'&&c.scale===s)
    assert.equal(cells.length,1)
    const unit=s*s,seen=new Set()
    let body=0,exterior=0,sites=0
    for(const [i,weight] of cells[0].positions){
      assert(Number.isSafeInteger(i)&&i>=0&&i<(s===1?16384:49152)&&!seen.has(i))
      seen.add(i)
      const pixels=weight*unit
      assert(valid(weight)&&weight>0&&Number.isSafeInteger(pixels))
      if(s===1)projection.set(project(i),(projection.get(project(i))??0)+1)
      else assert.equal(projection.get(i),pixels,'inconsistent body projection')
      const outside=s===1?i%128+left<x||i%128+left>=x+w||Math.floor(i/128)+top<y||Math.floor(i/128)+top>=y+h:
        !touched.has(i)
      if(outside){exterior+=pixels;sites++}
      body+=pixels
    }
    if(s===4)assert.equal(seen.size,projection.size)
    assert(body>0&&exterior>0,'missing exterior')
    const z=size[s].zones,removed=remove[s].zones.sizeBand
    for(const [r,mass] of [[z.body,body],[z.core,core],[z.resized,kept],[z.sizeBand,band],[removed,band]]){
      assert(r.mass===mass/unit&&[r.mean,r.peak,r.terrain].every(valid)&&r.mean<=r.peak+1e-12)
    }
    const strip=z.sizeBand
    assert.equal(z.core.peak,Math.max(strip.peak,z.resized.peak))
    assert(Math.abs(z.core.mean*core-z.resized.mean*kept-strip.mean*band)<1e-8,'nonadditive response')
    // A partially occupied cell can carry more visible area than physical area.
    // Bound both by the overlapping body mass and by filling unused cell area at peak.
    const spare=s===1?0:touched.size*unit-core
    const upper=Math.min((body-exterior)*Math.min(z.core.peak,z.body.peak),
      z.core.mean*core+spare*z.core.peak)
    const lower=Math.max(0,(z.body.mean*body-upper-1e-8)/exterior)
    assert(lower<=z.body.peak+1e-12)
    // In the sealed renderer the inner ramp vanishes on and outside each
    // physical edge. Inside is necessary but not sufficient for a contribution.
    const centers=s===1?stripPixels:Array.from(weights.keys(),i=>[4*(i%256)+2,4*Math.floor(i/256)+2])
    const possible=rows=>centers.filter(([i,j])=>rows.some(({footprint:f})=>
      i>f.x&&i<f.x+f.width&&j>f.y&&j<f.y+f.height)).length
    assert(valid(strip.residual)&&valid(removed.residual))
    const net=strip.mean-far.mean
    const gap=Math.abs(removed.residual-strip.residual)-removed.terrain-strip.terrain
    scales[s]={bodySites:seen.size,exteriorSites:sites,exteriorPixels:exterior,stripMean:strip.mean,
      farMean:far.mean,stripNet:net,stripResponds:net>1/255,stripTerrain:strip.terrain,
      aboveThreshold:stripCoverage(strip,band,s===4?weights:null),
      exteriorLower:lower,exteriorNetLower:lower-far.mean,
      innerPossible:{original:possible(original),resized:possible(smaller)},
      stripResidual:strip.residual,removalResidual:removed.residual,removalTerrain:removed.terrain,
      removalMean:removed.mean,removalDistanceLower:Math.max(0,Math.max(gap,Math.abs(removed.mean-strip.mean))-1e-10)}
  }
  return {core,kept,band,touchedCells:touched.size,scales,semantic:'UNKNOWN',acceptance:false}
}

// The archived score is a separate, non-authorizing source. Verify both its
// binding and the observations it describes even when a different review failed.
export function readClosedSizeResponse(){
  let stage='score'
  try{
    const root=work+'/NATURAL-1503-CONTINUE/validation/scores8/'
    const index=read(checked({path:root+'index.json',
      sha256:'24f817a719a7fb4526038e83d774debdbd4c57e4123fbf9d42aca2cbd7fdd8d6'}))
    const archive=machineReference(root+'raw.json.z')
    assert(archive.sha256===index.proof.sha256&&archive.bytes===index.proof.bytes&&archive.bytes<mib)
    const raw=inflateSync(fs.readFileSync(archive.path),{maxOutputLength:mib})
    assert(raw.length===index.rawBytes&&sha(raw)===index.digest)
    const score=JSON.parse(raw)
    stage='lineage'
    const closed=closedReadout()
    assert(closed.runId===id&&closed.execution==='completed'&&closed.policy.path===policy)
    assert(score.run===id&&score.policy===closed.policy.sha256&&score.approval===false)
    const b=read(checked(closed.policy)),zones=read(checked(b.inputs.zones))
    const spatial=b.programs.find(p=>p.path==='ml/ai-painter/src/ai_painter/complete_world/spatial_joint_v1.py')
    checked({path:work+'/NATURAL-1503-CONTINUE/bound8/'+spatial.path,sha256:spatial.sha256})
    const entries=new Map(closed.files.map(f=>[f.path,f]))
    function bind(path){
      const item=entries.get(path)
      assert(item&&score.sources[path]===item.sha256)
      assert.deepEqual(machineReference(path),item)
      return item
    }
    assert.deepEqual(bind(dir+'/terminal.json'),score.terminal)
    const pkg=read(bind(dir+'/package.json').path)
    assert.deepEqual(pkg.policy,closed.policy)
    assert.equal(pkg.runId,id)
    assert.deepEqual(index.frames,['common','zero',...points.slice(1).map(String)])
    const rows=[]
    for(const label of index.frames){
      stage='observation '+label
      const start=label==='common'||label==='zero',step=start?10:Number(label)
      const location=label==='zero'?group('J',10)+'obs-zero.json':member('J',step)
      const row=score.frames[label],record=bind(location),obs=read(location)
      assert.deepEqual(row.record,record)
      assert.equal(obs.step,step)
      assert.equal(obs.arm,'J')
      assert.equal(row.baseline,start?(label==='zero'?'effective':'common'):'trained')
      for(const name of ['arrays','state','baseline','counts'])assert.deepEqual(row[name],obs[name])
      assert.deepEqual(obs.counts,{generator:step,discriminator:step})
      assert.deepEqual(bind(obs.arrays.path),row.arrays)
      if(!start&&!shape.stops.includes(step)){
        assert.deepEqual(row.controls.size002.byScale,{1:null,4:null})
        rows.push({label,status:'UNKNOWN'})
        continue
      }
      stage='size '+label
      const result=sizeResponseReview(zones,pkg.variants,row.controls)
      rows.push({label,record,arrays:row.arrays,result})
    }
    return {verified:true,source:index.digest,rows,acceptance:false}
  }catch{
    return {verified:false,stage,acceptance:false}
  }
}

function closedReadout(){
  const path=work+'/NATURAL-1503-CONTINUE/readout/closed.json'
  return read(checked({path,sha256:'93d7e7e5b8cd77cb892f59544ac3a7528c08f9540713a7abc5273a18ce4ab820'}))
}

// Independent of the storage inventory: losing a temporary log cannot
// erase the update measurements. Losing a measurement cannot free space.
// Optional offline diagnostic only. It shares the sealed observation and
// update checks; no new work is issued by this path or by the default read.
export function readClosedTerrainDrift(){
  return closedFrameReview(terrainDriftReview)
}

export function readClosedObjectResponse(){
  return closedFrameReview(objectResponseReview)
}

export function readClosedRectangleNegative(){
  return closedFrameReview(rectangleNegativeReview)
}

function closedFrameReview(analyze){
  const status=studyStatus(dir,arms,finalEnd,firstEnd)
  const result=readNativeUpdates(status,analyze)
  return result.verified?{source:id,verified:true,rows:result.analysis,approval:false}:
    {...result,approval:false}
}

function readNativeUpdates(status,analyze){
  let reason='closure'
  try{
    const closed=closedReadout()
    assert(closed.runId===id&&closed.execution==='completed'&&closed.policy.path===policy)
    assert.deepEqual(status.updates,{D:20,G:20,unknown:[]})
    assert.deepEqual(closed.updates.unknown,[])
    const b=read(checked(closed.policy))
    assert.deepEqual(b.observations,points)
    assert.deepEqual(b.arms,['J'])
    assert.deepEqual(b.segments,shape.segments)
    for(const name of ['painter_hd_joint_164.py','painter_b09_native_164.py']){
      const source=b.programs.find(item=>item.path==='ml/ai-painter/scripts/'+name)
      checked({path:work+'/NATURAL-1503-CONTINUE/bound8/'+source.path,sha256:source.sha256})
    }
    const entries=new Map(closed.files.map(f=>[f.path,f]))
    const readBytes=path=>{
      const f=entries.get(path)
      assert(f&&f.bytes>0&&f.bytes<=8*mib)
      const data=fs.readFileSync(checked(f))
      assert(data.length===f.bytes&&sha(data)===f.sha256)
      return data
    }
    reason='frames'
    const zones=read(checked(b.inputs.zones))
    function observe(name,anchor){
      const obs=JSON.parse(readBytes(name))
      assert.deepEqual(obs.arrays,entries.get(obs.arrays.path))
      const wire=readBytes(obs.arrays.path)
      const frame=decodeObservation(anchor?wire:commonBytes(b,'gpu',obs.arrays,wire),obs.hashes,anchor)
      return {obs,frame}
    }
    const common=observe(member('J',10))
    assert(common.obs.baseline==='common'&&common.obs.step===10)
    if(analyze){
      assert.equal(common.obs.arm,'J')
      assert.deepEqual(common.obs.counts,{generator:10,discriminator:10})
    }
    const analysis=[]
    let zero
    const frames=points.map(step=>{
      const {obs,frame}=observe(step===10?group('J',step)+'obs-zero.json':member('J',step),common.frame)
      assert.equal(obs.step,step)
      assert.deepEqual(obs.switches,b.switches.J)
      if(step===10)verifyZeroComponents(b,common.obs.hashes,obs,'J')
      if(analyze){
        reason=(analyze===objectResponseReview?'object-response-':'terrain-drift-')+step
        assert(obs.arm==='J'&&obs.baseline===(step===10?'effective':'trained'))
        assert.deepEqual(obs.counts,{generator:step,discriminator:step})
        if(step===10)zero=frame
        else analysis.push({step,arrays:obs.arrays,results:analyze(common.frame,zero,frame,zones)})
        reason='frames'
      }
      const scores=researchScores(frame,zones,[10,firstEnd,finalEnd].includes(step))
      const mae=bySubject(key=>scores.cells.find(c=>c.key===key&&c.scale===1).mae)
      return {arm:obs.arm,step,hashes:obs.hashes,state:obs.state,baseline:obs.baseline,mae}
    })
    reason='updates'
    const confirmed=[]
    const rows=indexRange(11,20).map(step=>{
      const base=group('J',step)
      for(const key of ['D','G']){
        const item=base+step+'-'+key
        const receipt=JSON.parse(readBytes(item+'-confirmed.json'))
        assert.deepEqual(receipt.intent,entries.get(item+'-intent.json'))
        const issued=JSON.parse(readBytes(item+'-intent.json'))
        assert(receipt.runId===id&&issued.runId===id&&issued.pid===receipt.pid&&issued.key===key&&issued.step===step)
        assert.deepEqual(receipt.completed,{D:step,G:key==='D'?step-1:step})
        assert.equal(receipt.step,step)
        assert.equal(receipt.key,key)
        confirmed.push(item.slice(dir.length+1))
      }
      const r=JSON.parse(inflateSync(readBytes(base+'step-'+step+'.json.z'),{maxOutputLength:mib}))
      assert(r.intervention.arm==='J'&&r.local.arm==='B'&&r.intervention.objectOnly===false)
      assert.deepEqual(r.ledger,{generator:1,discriminator:1,sampleId:b.target})
      assert.deepEqual(r.roles.all.change,r.projectionDelta)
      assert.deepEqual(r.intervention.switches,b.switches.J)
      assert.deepEqual(r.intervention.appliedGradient,r.G.gradient)
      assert(r.sample===b.target&&r.intervention.applied===1&&!r.intervention.objectOnly)
      assert.deepEqual(r.diagnosticPrecision,{dtype:'float32',grid:1024,reference:'B'})
      return r
    })
    assert.deepEqual(confirmed,closed.updates.confirmed)
    reason='directions'
    const review=nativeUpdateReview('J',rows,frames)
    reason='map-bounds'
    for(const [i,step] of review.steps.entries()){
      step.mapBeforeLocal=bySubject(key=>mapDirectionBounds(rows[i],key,step.subjects[key].lossDirections))
      step.sharedLocal=reviewLocalDirections(rows[i])
      step.moments=reviewMomentDirections(rows[i],rows[i-1],b.optimizer)
    }
    return {source:id,verified:true,...review,...(analyze?{analysis}:{})}
  }catch{
    return {source:id,verified:false,reason}
  }
}

function stageEvidence(policyRow){
  const zones=read(checked(policyRow.inputs.zones))
  const extract=(obs,parent)=>{
    const wire=fs.readFileSync(checked(obs.arrays))
    if(parent)return decodeObservation(wire,obs.hashes,parent)
    assert(obs.step===10&&obs.baseline==='common')
    return decodeObservation(commonBytes(policyRow,'gpu',obs.arrays,wire),obs.hashes)
  }
  const baseline=read(member(arms[0],10)),initial=extract(baseline),common=researchScores(initial,zones)
  return arms.map(k=>{
    const zero=read(group(k,10)+'obs-zero.json')
    verifyZeroComponents(policyRow,baseline.hashes,zero,k)
    const effective=extract(zero,initial)
    const start=researchScores(effective,zones)
    let endpoint
    const sequence=points.filter(n=>n>10&&n<=firstEnd).map(step=>{
      const frame=extract(read(member(k,step)),initial)
      if(step===firstEnd)endpoint=frame
      return {step,scores:researchScores(frame,zones,step===firstEnd)}
    })
    assert(endpoint&&sequence.at(-1).step===firstEnd)
    const end=sequence.at(-1).scores
    const project=policyRow.switches[k].readout
    const rockReview=continuationRockReview(k,common,start,sequence,{
      common:()=>rockComponents(initial,zones),zero:()=>rockComponents(effective,zones,project),
      endpoint:()=>rockComponents(endpoint,zones,project),detail:()=>rockCellReview(initial,effective,endpoint,zones),
      ...policyRow.switches[k].readout?{transfer:()=>mapTransferReview(initial,effective,endpoint,zones)}:{}
    },fs.existsSync(dir+'/cancel'))
    return {arm:k,start,end,rockReview,vsB10:learningEvidence(common,end),
      ...successorEvidence([{step:'common',scores:common},{step:'zero',scores:start},...sequence]),
      learning:learningEvidence(start,end).learning,vsZero:learningEvidence(start,end)}
  })
}

// Plan selection never issues a ticket. Pending work stays visible while
// unrelated checks proceed. A prior invocation cannot supply today's plan.
export function processSuccessors(state,handlers){
  const history=[],done=[...state.done]
  let plans=null,unknown=false
  for(;;){
    const decision=successorDecision({...state,done,plans,known:!unknown&&state.known===true})
    const item=decision.candidates.find(({key,cause})=>
      !cause&&Object.hasOwn(handlers,key)&&typeof handlers[key]==='function')
    if(!item)return {history,...decision}
    const {key}=item
    let result=key==='managed'?handlers[key](plans.next):handlers[key]()
    assert(!result?.then)
    if(key==='preflight'){
      const {cost,remaining}=result??{}
      if(Array.isArray(cost)&&remaining&&typeof remaining==='object'){
        unknown=remaining.unknown!==0
        plans=successorOptions(cost,remaining)
      }else plans={options:[],next:null,reason:result?.reason??'missing-preflight-evidence'}
      result=plans
    }
    assert(result&&typeof result==='object')
    history.push({key,result})
    done.push(key)
  }
}

const rockLuma=[.2126,.7152,.0722]

function rockShiftSample(i,n,ground,typed,base,project){
  const offset=[i,i+n,i+2*n]
  const logits=offset.map(j=>{
    const p=Math.max(1e-5,Math.min(1-1e-5,ground[j]))
    return Math.log(p/(1-p))+typed[j]+(project?0:base[j])
  })
  if(!project)return {logits,cap:0}
  const seen=offset.map(j=>base[j])
  const normal=logits.map((v,c)=>{
    const p=logistic(-Math.abs(v))
    return rockLuma[c]*p*(1-p)
  })
  const sum=normal.reduce((a,b)=>a+b,0)
  assert(sum>1e-12&&Math.abs(normal.reduce((s,v,c)=>s+v*seen[c],0))<1e-5*sum,
    'inconsistent footprint normal')
  // A clipped observation retains the raw peak. Otherwise its channel
  // range is unchanged. Re-centering cannot exceed that range.
  const cap=Math.max(...seen.map(Math.abs),Math.max(...seen)-Math.min(...seen))+1e-5
  return {logits,cap}
}

// Bound the light-minus-dark gap after any constant shift per channel.
// sigmoid' is in [0,1/4], |sigmoid''| <= 1/(6 sqrt(3)). The linear
// contribution of a reprojected footprint vanishes at the shifted point.
function rockShiftBound(gap,both,mass,hi,lo,project){
  const curvature=1/(12*Math.sqrt(3))
  let upper=both(x=>x.cap**2)*curvature+2.01e-5
  for(const [c,w] of rockLuma.entries()){
    const center=both(x=>x.logits[c])/2
    const delta=x=>x.logits[c]-center
    upper+=w*(Math.max(0,gap(delta))/4+curvature*both(x=>delta(x)**2))
  }
  const slope=Math.hypot(...rockLuma)*Math.sqrt(3*mass*(1/hi+1/lo))/4
  assert(Number.isFinite(upper)&&Number.isFinite(slope)&&slope>0)
  return {project,upper,excluded:upper<=1/255,minSpatialRms:Math.max(0,1/255-upper)/slope}
}

// Match the independent scorer's linear quantiles of reference luminance
// repeated by native coverage. Repetitions never increase the site count.
function rockLightGroups(samples,scale,interior,project){
  const mass=x=>interior?x.w-x.edge:x.w
  const sites=samples.filter(x=>mass(x)>0)
  const area=list=>list.reduce((sum,x)=>sum+mass(x),0)
  const total=area(sites)*scale**2
  function at(rank){
    for(const x of sites){
      rank-=mass(x)*scale**2
      if(rank<0)return x.ref
    }
    assert.fail('missing rock quantile')
  }
  function quantile(p){
    const rank=(total-1)*p,i=Math.floor(rank),t=rank-i
    const a=at(i),b=at(Math.ceil(rank))
    return t<.5?a+(b-a)*t:b-(b-a)*(1-t)
  }
  const lo=total?quantile(.25):null,hi=total?quantile(.75):null
  const light=lo<hi?sites.filter(x=>x.ref>=hi):[]
  const dark=lo<hi?sites.filter(x=>x.ref<=lo):[]
  const hiMass=area(light),loMass=area(dark)
  const sum=(list,value)=>list.reduce((s,x)=>s+mass(x)*value(x),0)
  const gap=value=>hiMass&&loMass?sum(light,value)/hiMass-sum(dark,value)/loMass:null
  const row={support:{hiN:light.length,loN:dark.length,hiMass,loMass},
    reference:gap(x=>x.ref),direction:[0,1,2,3].map(i=>gap(x=>x.levels[i]))}
  if(!interior){
    const both=value=>sum(light,value)/hiMass+sum(dark,value)/loMass
    row.bias=hiMass&&loMass?rockShiftBound(gap,both,area(sites),hiMass,loMass,project):null
  }
  return row
}

export function rockComponents(frame,zones,project=false){
  assert.equal(typeof project,'boolean')
  const rows=[],cells=zones.cells.filter(x=>x.key!=='002')
  assert.deepEqual(cells.map(c=>c.key+'/'+c.scale).sort(),['036/1','036/4','038/1','038/4'])
  for(const {key,scale,positions} of cells){
    assert(rockSubjects.includes(key)&&[1,4].includes(scale)&&Array.isArray(positions))
    const suffix=scale===1?key:'',n=scale===1?16384:49152
    const [ground,typed,base,final]=['terrain'+suffix,'typed'+suffix,'base'+suffix,scale===1?key:'fit'].map(k=>frame[k])
    assert([ground,typed,base,final].every(x=>x?.length===3*n))
    let peak=0
    const used=new Set()
    const samples=positions.map(([i,w,edge,r,g,b])=>{
      assert(Number.isSafeInteger(i)&&i>=0&&i<n&&!used.has(i))
      used.add(i)
      assert([w,edge,r,g,b].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&w>0&&edge<=w)
      assert(Number.isInteger(w*scale**2)&&Number.isInteger(edge*scale**2))
      const luma=y=>.2126*y[i]+.7152*y[i+n]+.0722*y[i+n*2]
      const mix=(j,d)=>{
        const g=Math.max(1e-5,Math.min(1-1e-5,ground[j]))
        return 1/(1+Math.exp(-d)*(1-g)/g)
      }
      const layer=x=>.2126*mix(i,x[i])+.7152*mix(i+n,x[i+n])+.0722*mix(i+2*n,x[i+2*n])
      for(let j=i;j<3*n;j+=n){
        assert([typed[j],base[j]].every(Number.isFinite))
        assert([ground[j],final[j]].every(v=>Number.isFinite(v)&&v>=0&&v<=1))
        peak=Math.max(peak,Math.abs(mix(j,typed[j]+base[j])-final[j]))
      }
      return {i,ref:.2126*r+.7152*g+.0722*b,w,edge,levels:[luma(ground),layer(typed),layer(base),luma(final)],
        ...rockShiftSample(i,n,ground,typed,base,project)}
    }).sort((a,b)=>a.ref-b.ref||a.i-b.i)
    assert(peak<1e-5&&samples.length>=4)
    rows.push({key,scale,peak,...rockLightGroups(samples,scale,false,project),interior:rockLightGroups(samples,scale,true,project)})
  }
  return rows
}

function replaySuccessor(){
  const base=dir.replace(id,retained[5])+'/first/'
  const previous=policy.replace(id,retained[5])
  assert.equal(ref(previous).sha256,'e6cce94a629a3828657f51af6ab46da968f49589d598c97840db325dd003e2a1')
  const zones=read(checked(read(previous).inputs.zones))
  const scope=read(checked({path:work+'/NATURAL-1483-R2/scope.json',sha256:'fd7d86a67e6022e27e30f1317cecc533ba914eb5be0a9b0a12271930436e2130'}))
  const support=Object.values(scope.cells).filter(x=>!x.key.startsWith('002-'))
  assert.equal(support.length,4)
  const extract=(name,parent)=>{
    const obs=read(base+name+'.json')
    return decodeObservation(fs.readFileSync(checked(obs.arrays)),obs.hashes,parent)
  }
  const original=extract('F/obs-10'),zero=extract('J/obs-zero',original)
  const start=researchScores(zero,zones),common=researchScores(original,zones)
  const evidence=successorEvidence([{step:'zero',scores:start},{step:'clean-control',scores:common}])
  assert.equal(evidence.firstFailure?.step,'zero')
  const state={stop:fs.existsSync(dir+'/cancel'),unsafe:!evidence.protected,known:false,done:[],
    rockSupport:support.reduce((s,x)=>s+x.possible,0),actions:{'safety-replay':'sealed v6',components:'B10/J20',geometry:'area sites',protection:'preflight'}}
  const endpoint=!state.stop&&state.rockSupport===0?extract('J/obs-20',original):null
  return reviewRockDiagnostics(state,{
    common:()=>rockComponents(original,zones),endpoint:()=>rockComponents(endpoint,zones)
  },{
    'safety-replay':()=>evidence.firstFailure,
    geometry:()=>common.cells.map(({key,scale,body,edge})=>({key,scale,body:body.sites,edge:edge.sites}))
  })
}

export function priorStopped(run,stop,gate){
  assert(run==='independence-164-v6'&&stop.runId===run&&stop.executionState==='completed'&&stop.trainingGranted===false)
  assert.deepEqual(stop.dispatch,{first:'dispatched','review-first':'dispatched',last:'not_dispatched','review-last':'not_dispatched'})
  assert(stop.record.metrics.G===20&&stop.record.metrics.D===20&&gate.eligible===false)
  assert.deepEqual(Object.keys(gate.gates).filter(k=>gate.gates[k]!==true),['neighbors'])
  assert(gate.measured.find(x=>x.arm==='J').start.neighbors.failures.length===4)
}

function verifyR2(b){
  const before=retained[5],base=dir.replace(id,before)
  const {precedingPolicy:v,precedingTerminal:t,precedingGate:g}=b.inputs
  assert.equal(v.sha256,'e6cce94a629a3828657f51af6ab46da968f49589d598c97840db325dd003e2a1')
  assert.equal(v.path,policy.replace(id,before))
  assert.equal(t.sha256,'2ebd520efbc7d9cdd61798a6df4000a38cfe37d7a680918bfcbe89e83deed156')
  assert.equal(t.path,base+'/terminal.json')
  assert.equal(g.sha256,'9a52f38c63e0e8f9b60b4cf59385535b28df9a755735a106401a0fdebb0b1184')
  assert.equal(g.path,base+'/continuation.json')
  const prev=read(checked(v)),done=read(checked(t)),gate=read(checked(g))
  priorStopped(prev.runId,done,gate)
  for(const phase of Object.keys(done.dispatch)){
    const folder=base+'/'+phase
    assert.equal(dispatchState(folder),done.dispatch[phase])
    if(phase.endsWith('last')){
      assert(!fs.existsSync(folder+'/ticket.json'))
      continue
    }
    const seal=done.stages.find(x=>x.path===folder+'/sealed.json')
    const sealed=read(checked(seal))
    assert(sealed.owned.cleanup&&checked(sealed.result)===folder+'/result.json')
    checked(sealed.receipt)
    if(phase==='first')assert.equal(checked(gate.first),seal.path)
  }
  for(const k of ['F','J'])checked(read(base+'/first/'+k+'/arm.json').checkpoint)
  for(const [v,prior] of [[5,prev],[4,read(checked(prev.inputs.precedingPolicy))]]){
    const name=retained[v-1],folder=dir.replace(id,name),old=read(checked(prior.inputs.precedingTerminal))
    assert.equal(read(checked(prior.inputs.precedingPolicy)).runId,name)
    assert(old.runId===name&&old.executionState==='completed'&&!old.trainingGranted)
    for(const phase of ['first','last']){
      assert.equal(dispatchState(folder+'/'+phase),'dispatched')
      for(const k of ['F','J'])checked(read(folder+'/'+phase+'/'+k+'/arm.json').checkpoint)
      assert(read(folder+'/'+phase+'/sealed.json').owned.cleanup)
    }
  }
  assert.deepEqual(b.predecessors,Object.fromEntries(prev.programs.map(x=>[x.path,x.sha256])))
  assert.deepEqual(b.programs.map(x=>x.path),prev.programs.map(x=>x.path))
  assert.equal(b.currentReaders.at(-1).after.sha256,'a9d4977ff28ab33db7f3efbbdd53928718f27fe7c36bbe7edae91c6721fa17e0')
}
function verifyPredecessor(b){
  const {previousStudy:source,preparationClose:close}=b.inputs
  const before=retained.at(-1),base=dir.replace(id,before)
  assert.equal(source.path,policy.replace(id,before))
  assert.equal(source.sha256,'ad065303c5cb1eca9998e7876598ab47d262a11f96eca051ec22434f75f287ad')
  assert.equal(close.sha256,'47b7e8c9a51b15ef50226f1a748beaf2fbe18dec150075b3593115485e5b661d')
  assert.equal(close.path,work+'/NATURAL-1503-CONTINUE/closed.json')
  const prior=read(checked(source)),proof=read(checked(close))
  assert(prior.runId===before&&proof.runId===before&&proof.registry.sha256===b.predecessorRegistry)
  assert.equal(checked(proof.policy),source.path)
  assert.equal(checked(proof.offline),base+'/'+before+'-offline.json')
  assert.equal(read(proof.offline.path).record.status,'failed_closed')
  assert.equal(checked(proof.cpu),base+'/cpu/sealed.json')
  const seal=read(proof.cpu.path)
  assert(seal.owned.cleanup&&checked(seal.result)===base+'/cpu/result.json')
  checked(seal.receipt)
  assert.equal(read(seal.result.path).cuda,false)
  assert.equal(checked(proof.closure),base+'/preparation-time.json')
  assert.equal(read(proof.closure.path).elapsedMs,56629)
  assert.equal(directoryBytes(base),proof.size)
  for(const item of proof.files)checked(item)
  const state=studyStatus(base,prior.arms)
  assert(state.consumed&&!state.gpuClaimed&&!state.cancelled&&state.phases.cpu==='dispatched')
  assert.deepEqual(state.updates,{D:0,G:0,unknown:[]})
  for(const phase of ['reload','first','review-first','last','review-last'])assert(!fs.existsSync(base+'/'+phase))
  assert(!fs.existsSync(base+'/terminal.json'))
  verifyR2(prior)
  assert.deepEqual(b.predecessors,Object.fromEntries(prior.programs.map(x=>[x.path,x.sha256])))
  assert.deepEqual(b.programs.map(x=>x.path),prior.programs.map(x=>x.path))
  assert.deepEqual(b.currentReaders,[...prior.currentReaders,{before:prior.currentReaders.at(-1).after,
    after:machineReference(prior.currentReaders.at(-1).after.path)}])
  return prior
}
function installation(){
  const b=read(policy),prev=verifyPredecessor(b)
  assert(selectedEncodings(b,shape),'invalid research encoding')
  if(verifyCommonEncoding(b)){
    for(const source of Object.values(commonSources))assert.deepEqual(machineReference(source.path),source)
  }
  assert(b.runId===id&&b.taskId===taskId&&b.model==='spatial_joint_v1'&&b.seed===20260929&&
    b.formalTraining===false&&b.publish===false&&b.retries===0&&b.inputs.parentCheckpoint.sha256===parent)
  for(const [key,value] of Object.entries(shape))assert.deepEqual(b[key],value,key)
  for(const key of ['optimizer','target','transfer','held','windows','fit','programBase','objective','variants',
    'nodeSha256','trainingWorlds','initialState','localPrecision','renumberControl','precision'])assert.deepEqual(b[key],prev[key],key)
  assert.deepEqual(b.limits,{...prev.limits,artifactMiB:192})
  assert.deepEqual(b.trainable,{J:'Post-Readout'})
  assert.deepEqual(b.switches,{J:{detail:false,intrinsic:false,composition:true,readout:true}})
  assert.deepEqual(b.initialization,{...prev.initialization,newPairsPerStage:shape.segments})
  assert.deepEqual(b.orderPerArm,Array(shape.pairsPerArm).fill(prev.target))
  assert.deepEqual(read(checked(b.inputs.parentResult)).checkpoint,b.inputs.parentCheckpoint)
  assert.deepEqual(b.inputs.previousPolicy,prev.inputs.previousPolicy)
  assert.deepEqual(b.inputs.zones,prev.inputs.zones)
  const audit=read(checked(b.inputs.budgetAudit))
  assert.equal(b.inputs.budgetAudit.sha256,'dfb3963675ec412a684e5a8366b88d374a59a24116c9a10192ca424d90a30b73')
  assert.deepEqual(audit.limits,b.limits)
  assert.deepEqual(b.storageContract,storage)
  assert.equal(b.factor,'post-readout-contrast-v1')
  assert.equal(b.revision,revision)
  assert.equal(b.inputs.revision.sha256,'9ff3d480b33bad2481b68ff1fb69c3bb3a857a0c907a904f415715f28ce98f0c')
  assert.equal(b.inputs.revision.path,work+'/NATURAL-1503-CONTINUE/adoption.json')
  const adoption=read(checked(b.inputs.revision))
  assert.equal(adoption.revision,revision)
  assert.equal(adoption.sha256,ref(work+'/NATURAL-1503-CONTINUE/mandate.md').sha256)
  assert.deepEqual(adoption.budget.ceiling,audit.charge.ceiling)
  assert.deepEqual(read(checked(b.inputs.preparationClose)).account,audit.charge)
  const measured=usage()
  assert(successorRoom(measured.current,measured.history))
  assert(audit.runId===id&&audit.taskId===taskId&&budgetGate(b.limits,audit,{...measured,current:storage.records}).eligible)
  assert.deepEqual(b.criteria,audit.criteria)
  assert.deepEqual(b.trainable,audit.trainable)
  assert.deepEqual(b.calls.schedule,audit.schedule)
  assert.deepEqual(b.calls.instanceTrace,audit.instanceTrace)
  assert.deepEqual(b.calls.diagnostic,{appearance:12,compose:14})
  if(Object.hasOwn(b.calls,'instanceTrace'))assert.deepEqual(b.calls.instanceTrace,rockRequest)
  assert.deepEqual(b.retained,retained)
  assert.equal(b.remainingCpuMs,audit.cpuAllocationMs.production)
  assert.equal(b.reloadReserveMs,130000)
  assert.equal(b.releaseWindowMs,25000)
  assert.equal(b.reviewMs,audit.cpuAllocationMs.review)
  assert.equal(b.workerAffinity,20)
  assert.equal(b.isolatedBytes,audit.researchOffset)
  const used=audit.charge.spent
  assert(used.packages===5&&used.gpuJobs===6&&used.D===100&&used.G===100&&used.cpuMs+1500000<=2700000&&used.gpuSeconds+9000<=16200)
  assert.equal(b.pairsPerArm,20)
  assert.deepEqual(b.stage2,audit.stage2)
  assert.deepEqual(b.calls.arrays,audit.arrays)
  assert.deepEqual(b.inputs.ownerSource,machineReference('scripts/windows/ai-painter-owned-worker-owner.cs'))
  assert.equal(b.predecessorRegistry,'1ae1437aacb6d0aafc5a30d9a3303fd967d415edc82dd20dcb1f9f9a39cc62a7')
  assert.equal(audit.cpuAllocationMs.spent+2*b.reviewMs+b.remainingCpuMs+audit.cpuAllocationMs.closing,300000)
  assert(audit.cpuAllocationMs.closing>0)
  for(const [i,m] of audit.measurements.entries())assert.equal(b.inputs['validation'+i].sha256,m.sha256)
  assert.equal(b.inputs.consumedPolicy.sha256,'5ec3d96039ef645751a05402f804d7dfb4e7d14e62e2ed4808294060432d7080')
  assert.equal(b.inputs.consumedTerminal.sha256,'cac00065bb88784ad6fdb97ba93debfa8e30b870eef16f4efcb7d2e1f824a990')
  const old=read(checked(b.inputs.consumedPolicy)),stop=read(checked(b.inputs.consumedTerminal))
  assert(old.runId===b.retained[1]&&stop.runId===old.runId&&stop.executionState==='failed_closed')
  assert(stop.record.metrics.G===0&&stop.record.metrics.D===0)
  assert.equal(b.inputs.failedPolicy.sha256,'67631161300e6135ecbb106cae42ba3af5188c7a1197306922bd6df4bdce6229')
  assert.equal(b.inputs.failedTerminal.sha256,'9c1f1b608f7932a5821a7e1c82a90033fc055ad307aaa1f39212887dae6da2ba')
  const priorVersion=read(checked(b.inputs.failedPolicy)),failed=read(checked(b.inputs.failedTerminal))
  const priorDir=dir.replace(id,b.retained[2])
  assert.equal(priorVersion.runId,b.retained[2])
  assert.equal(b.inputs.failedTerminal.path,priorDir+'/terminal.json')
  assert(failed.runId===priorVersion.runId&&failed.executionState==='failed_closed'&&failed.dispatch.first==='dispatched'&&
    failed.record.metrics.G===0&&failed.record.metrics.D===0&&!failed.trainingGranted)
  const error=read(checked(b.inputs.failureTrace))
  assert.equal(error.message,'recomputed strict complete CPU state required')
  assert.deepEqual(error.calls,{D:0,G:0})
  assert.deepEqual(error.counts,{D:10,G:10})
  assert(confirmedResearchCleanup(read(checked(b.inputs.failedOwner)).receipt))
  assert.equal(dispatchState(priorDir+'/first'),'dispatched')
  assert(!fs.readdirSync(priorDir,{recursive:true}).some(f=>/-(D|G)-(intent|confirmed)\.json$/.test(f)))
  assert.deepEqual(b.programs.map(p=>p.path),priorVersion.programs.map(p=>p.path))
  assert.deepEqual(b.programs.map(p=>p.path),old.programs.map(p=>p.path))
  assert.deepEqual(b.predecessors,Object.fromEntries(prev.programs.map(x=>[x.path,x.sha256])))
  for(const [k,v] of Object.entries(old.inputs))if(k!=='budgetAudit')assert.deepEqual(b.inputs[k],v)
  for(const prev of b.retained.slice(0,2))assert(!fs.existsSync(dir.replace(id,prev)+'/first/ticket.json'))
  assert(!fs.existsSync(dir.replace(id,b.retained[0])+'/controller-started.json'))
  assert.equal(checked(b.inputs.consumedTerminal),dir.replace(id,old.runId)+'/terminal.json')
  assert.equal(checked(b.inputs.consumedClaim),dir.replace(id,old.runId)+'/controller-started.json')
  return checkLineage(b,b.currentReaders)
}
function boundVariants(b=read(policy)){
  const pkg=read(checked(b.inputs.parentPackage))
  assert.equal(pkg.policy.sha256,b.inputs.previousPolicy.sha256)
  assert.equal(pkg.variants.length,8)
  for(const t of pkg.variants)checked(t.file)
  return pkg.variants
}
function readback(){
  const data=readResearchObservations(process.cwd())
  assert(data?.available,data?.reasonCode??'missing research observations')
  const ids=new Set(['','-f','-j','-offline','-eval'].map(s=>id+s))
  const rows=data.records.filter(x=>ids.has(x.runId))
  assert.equal(rows.length,read(obs).records.length)
  for(const x of rows)for(const image of x.images)verifyResearchImage(process.cwd(),image)
  return rows
}
// A zero-update observation still needs negative evidence. The normal loop
// has no iterations at B10 and cannot discover a receipt past a short stop.
function unexpectedUpdates(location,names,stopAt,split){
  const unknown=new Set()
  function scan(folder,relative){
    const stat=fs.lstatSync(folder)
    assert(stat.isDirectory()&&!stat.isSymbolicLink(),'invalid study directory')
    for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
      const file=relative+entry.name
      assert(!entry.isSymbolicLink(),'redirected study evidence')
      if(entry.isDirectory())scan(folder+'/'+entry.name,file+'/')
      if(!/-(D|G)-(intent|confirmed)\.json$/i.test(file))continue
      const prefix=file.replace(/-(intent|confirmed)\.json$/i,'')
      const match=/^(first|last)\/([FJ])\/([1-9]\d*)-[DG]$/.exec(prefix)
      const step=Number(match?.[3])
      if(!entry.isFile()||!match||!names.includes(match[2])||step<=windowOrigin||step>stopAt||
         match[1]!== (step<=split?'first':'last'))unknown.add(prefix)
    }
  }
  if(fs.existsSync(location))scan(location,'')
  return [...unknown].sort()
}

export function confirmedCounts(arm){
  if(shape.mode==='observe')assert.deepEqual(unexpectedUpdates(dir,arms,finalEnd,firstEnd),[])
  const counts={G:0,D:0}
  for(let k=windowOrigin+1;k<=finalEnd;k++)for(const key of ['D','G']){
    const prefix=group(arm,k)+k+'-'+key
    if(fs.existsSync(prefix+'-confirmed.json')){
      const x=read(prefix+'-confirmed.json')
      assert(x.runId===id&&x.step===k&&x.key===key&&counts[key]===k-windowOrigin-1)
      assert.equal(checked(x.intent),prefix+'-intent.json')
      const intent=read(x.intent.path)
      assert(intent.runId===id&&intent.key===key&&intent.step===k&&intent.pid===x.pid)
      const stage=k<=firstEnd?'first':'last'
      assert.equal(x.pid,read(file(stage,'accepted')).pid)
      assert.deepEqual(x.completed,{D:k,G:key==='D'?k-1:k})
      assert.equal(dispatchState(stageDir(stage)+'/'+stage),'dispatched')
      assert.equal(checked(intent.ticket),file(k<=firstEnd?'first':'last','ticket'))
      counts[key]++
    }else if(fs.existsSync(prefix+'-intent.json'))counts[key]=null
  }
  return counts
}
function terminalCounts(k,failed){
  try{
    const counts=confirmedCounts(k)
    if(prefix)for(const side of ['D','G'])if(counts[side]!==null){assert(counts[side]>=prefix.depth);counts[side]-=prefix.depth}
    return counts
  }
  catch(error){
    if(!failed)throw error
    return {G:null,D:null,计数状态:'无法验证确认收据'}
  }
}
// Check a frozen observation against the independently bound parent, including
// optimizer buffers and RNG digests that are outside the update receipt loop.
export function verifyFrozenState(row,expectedParent){
  assert.equal(row.arm,'J')
  assert.equal(row.start,10)
  assert.equal(row.end,10)
  assert.deepEqual(row.counts,{generator:10,discriminator:10})
  assert.deepEqual(row.calls,{G:0,D:0,native:0})
  assert.deepEqual(row.observed,[])
  assert(row.zero&&row.endpoint)
  assert.deepEqual(row.endpoint,row.zero)
  const digest=value=>assert(typeof value==='string'&&/^[a-f0-9]{64}$/.test(value))
  assert.deepEqual(Object.keys(expectedParent).sort(),['adamw','counts','cudaRng','history','modes','networks','rng'])
  Object.values(expectedParent).forEach(digest)
  for(const key of ['parent','initial','endStates'])assert.deepEqual(row[key],expectedParent)
  assert.deepEqual(row.before,row.after)
  assert.deepEqual(Object.keys(row.before).sort(),['D','DBuffers','G','GBuffers'])
  for(const [key,count] of [['G',109],['D',14]]){
    const list=row.before[key]
    assert(Array.isArray(list)&&list.length===count)
    digest(row.before[key+'Buffers'])
    for(const item of list){
      digest(item.weight)
      digest(item.moments)
      assert.equal(item.step,10)
    }
  }
}

// The GPU and independent CPU reader must describe the same ordered frames.
// Derive paths and points from the plan, never from either result's file list.
export function verifyReviewedArm(root,plan,stage,k,source,a){
  assert(selectedEncodings(plan,plan.runId===pairedId&&isContinuous(plan.storageContract?.revision)?
    continuousShape(plan.segments,plan.recovery?.window?.depth):researchShape(plan.mode,plan.segments)),'invalid research encoding')
  const {start,end,tag}=researchEndpoint(plan,stage)
  const steps=plan.observations.filter(n=>start<n&&n<=end)
  assert(['F','J'].includes(k)&&plan.arms.includes(k))
  const original=plan.recovery?.prefix?runRoot(plan.recovery.prefix.executionId):root
  const first=original+'/first/'+k+'/',folder=(stage==='first'?original:root)+'/'+stage+'/'+k+'/'
  const switches=plan.switches[k]
  assert(source.arm===k&&source.checkedReload===true&&source.start===start&&source.end===end)
  assert.deepEqual(source.switches,switches)
  assert.deepEqual(source.observed,steps)
  assert.deepEqual(source.counts,{generator:end,discriminator:end})
  assert(a.end===end&&a.detail===false)
  assert.deepEqual(a.switches,switches)
  assert.deepEqual(a.checkpoint,source.checkpoint)
  assert.deepEqual(a.checkpoint,machineReference(folder+'research.pt.z'))
  assert.deepEqual(a.state,source.endStates)
  assert.deepEqual(a.calls,{G:1,D:0,native:1})
  for(const key of ['zero','baseline','endpoint'])assert.deepEqual(a[key],source[key])
  assert.deepEqual(a.baseline,machineReference(first+'obs-10.json'))
  assert.deepEqual(a.zero,machineReference(first+'obs-zero.json'))
  assert.deepEqual(a.endpoint,machineReference(folder+'obs-'+tag+'.json'))
  const common=read(a.baseline.path),zero=read(a.zero.path)
  verifyZeroComponents(plan,common.hashes,zero,k)
  const check=(frame,step,kind,expected,path)=>{
    assert(frame.arm===k&&frame.step===step&&frame.baseline===kind&&frame.detail===false)
    assert.deepEqual(frame.counts,{generator:step,discriminator:step})
    assert.deepEqual(frame.switches,expected)
    if(kind!=='effective')assert(!Object.hasOwn(frame,'zeroEncoding'))
    assert.deepEqual(frame.arrays,machineReference(path))
    const {checks,max,worst,failures}=frame.neighbors
    assert(Number.isSafeInteger(checks)&&checks>0&&!driftViolation(max))
    assert.deepEqual(failures,[])
    if(max===0)assert.equal(worst,null)
    else assert(worst.drift===max&&Number.isSafeInteger(worst.count)&&worst.count>0)
  }
  const baseline=[timingId,pairedId].includes(plan.runId)?pairedReadout(plan):
    {detail:false,intrinsic:false,composition:false,readout:false}
  check(common,10,'common',baseline,
    original+'/first/'+plan.arms[0]+'/frame-10.bin')
  check(zero,10,'effective',switches,first+'frame-zero.bin')
  for(const row of [common,zero])assert.deepEqual(row.state,source.parent)
  let last=zero
  const observed=steps.map(step=>{
    const row=read(folder+'obs-'+step+'.json')
    check(row,step,'trained',switches,folder+'frame-'+step+'.bin')
    last=row
    return {step,file:row.arrays,neighbors:row.neighbors}
  })
  assert.deepEqual(a.observed,observed)
  assert.equal(last.step,end)
  assert.deepEqual(last.state,a.state)
  assert.deepEqual(last.arrays,a.frame)
  assert.deepEqual(last.neighbors,a.neighbors)
  const keys=['002','fit']
  for(const x of [a.errors,a.outputs])assert.deepEqual(Object.keys(x).sort(),keys)
  for(const key of keys){
    assert(Number.isFinite(a.errors[key])&&a.errors[key]>=0&&a.errors[key]<1e-5)
    assert(typeof a.outputs[key]==='string'&&/^[a-f0-9]{64}$/.test(a.outputs[key]))
  }
}

function verify(phase,row){
  const first=phase==='first',endpoint=researchEndpoint(shape,phase)
  const {start:begin,end}=endpoint
  for(const arm of arms){
    const x=row.arms[arm]
    assert(x.checkedReload&&x.end===end&&x.arm===arm&&x.inherited===parent&&
      x.armPin===sha(ref(stagePolicy(phase)).sha256+arm))
    const detail=false
    assert.equal(x.treatment,read(policy).trainable[arm])
    if(first){
      assert(x.probe.passed&&x.probe.optimizerUpdates===0&&x.probe.arm===arm&&x.probe.detail===detail)
      assert.deepEqual(x.probe.parent,x.parent)
    }
    const common=read(member(arm,10)),zeroPath=group(arm,10)+'obs-zero.json',zero=read(zeroPath)
    assert.deepEqual(x.baseline,machineReference(member(arm,10)))
    assert.deepEqual(x.zero,machineReference(zeroPath))
    assert.deepEqual(x.endpoint,machineReference(group(arm,end)+'obs-'+endpoint.tag+'.json'))
    assert.deepEqual(common.hashes,read(member(arms[0],10)).hashes)
    assert.deepEqual(common.arrays,machineReference(group(arms[0],10)+'frame-10.bin'))
    assert(zero.step===10&&zero.arm===arm&&zero.detail===detail&&zero.baseline==='effective')
    assert.deepEqual(zero.state,x.parent)
    if(shape.mode==='observe'){
      const origin=read(checked(read(policy).inputs.parentResult))
      verifyFrozenState(x,origin.endStates)
      assert.deepEqual(common.state,x.parent)
    }
    verifyZeroComponents(read(policy),common.hashes,zero,arm)
    assert.equal(checked(zero.arrays),group(arm,10)+'frame-zero.bin')
    verifyArrays(zero.hashes,true)
    zero.images.forEach(checked)
    assert.deepEqual(x.calls,endpoint.calls)
    assert.equal(x.start,begin)
    assert.deepEqual(x.entranceCalls,first?{G:27,D:3,native:34}:{G:13,D:0,native:17})
    assert.deepEqual(x.reloadCalls,{G:13,D:0,native:17})
    assert.deepEqual(read(group(arm,end)+'arm.json'),x)
    assert.equal(checked(x.checkpoint),group(arm,end)+'research.pt.z')
    if(layout){
      const committed=read(group(arm,end)+'committed.json')
      assert(committed.complete&&committed.arm===arm&&committed.end===end&&committed.runId===id)
      assert.deepEqual(committed.checkpoint,x.checkpoint)
      assert.deepEqual(committed.state,x.endStates)
      assert.deepEqual(committed.metadata,machineReference(group(arm,end)+'arm.json'))
      assert.deepEqual(committed.parent,first&&!windowDepth?read(policy).inputs.parentCheckpoint:x.prior)
      if(first&&windowDepth){
        const prior=issuedOrdinary.recovery.commits[arm]
        assert.deepEqual(x.prior,prior.checkpoint)
        assert.deepEqual(x.initial,prior.state)
      }
    }
    const ticket=read(file(phase,'ticket'))
    assert.deepEqual(ticket.policy,machineReference(stagePolicy(phase)))
    assert.equal(ticket.runId,id)
    assert.equal(ticket.phase,phase)
    assert.deepEqual(read(group(arm,end)+'started.json').ticket,machineReference(file(phase,'ticket')))
    assert.deepEqual(x.counts,{generator:end,discriminator:end})
    assert.deepEqual(confirmedCounts(arm),{D:end-windowOrigin,G:end-windowOrigin})
    const prefix=group(arm,end)
    assert.deepEqual(read(prefix+'heartbeat.json').completedInMemory,{D:end,G:end})
    for(let k=begin+1;k<=end;k++){
      const step=JSON.parse(inflateSync(fs.readFileSync(prefix+'step-'+k+'.json.z')))
      assert(step.step===k&&step.arm===arm&&step.G.delta.norm>0&&step.D.delta.norm>0&&step.intervention.applied===1)
      assert.deepEqual(step.G.gradient,step.local.projected)
      assert(step.intervention.objectGradientNormSum>0&&step.local.roles.all.effective.norm>0)
      assert.equal(step.intervention.detail,false)
      assert.deepEqual(step.intervention.switches,read(policy).switches[arm])
      assert.equal(step.intervention.objectOnly,false)
      assert.deepEqual(step.intervention.appliedGradient,step.local.projected)
      for(const [role,count] of Object.entries({terrain:18,shared:65,objects:26})){
        const g=step.updateGroups[role]
        assert(g.tensors===count&&[g.raw,g.projected,g.actual].every(n=>Number.isFinite(n)&&n>0))
      }
    }
    for(const k of points.filter(n=>n<=end)){
      const frame=read(member(arm,k))
      assert(frame.step===k&&frame.arm===arm&&frame.detail===(detail&&k>10))
      assert.equal(frame.baseline,k===10?'common':'trained')
      assert(!Object.hasOwn(frame,'zeroEncoding'),'zero encoding outside effective frame')
      verifyArrays(frame.hashes,[10,firstEnd,finalEnd].includes(k))
      checked(frame.arrays)
      frame.images.forEach(checked)
    }
  }
  assert.deepEqual(Object.keys(row.arms).sort(),arms)
  if(arms.length===2)assert.deepEqual(row.arms.F.parent,row.arms.J.parent)
  if(layout){
    assert.deepEqual(row.clock,machineReference(file(phase,'update-clock')))
    assert.deepEqual(unexpectedUpdates(dir,arms,finalEnd,firstEnd),[])
    clockProof(read(checked(row.clock)),{phase,runId:id,segments:continuous?shape.segments:undefined,depth:windowDepth,identity:read(stagePolicy(phase)).clockIdentity,
      ticket:machineReference(file(phase,'ticket')),pid:row.pid,wholeMs:read(file(phase,'elapsed')).chargedMs})
  }
}


// Absence of a receipt after a durable dispatch intent is ambiguous. Never resume it.
export function dispatchState(location){
  const intent=location+'/dispatch-intent.json',accepted=location+'/accepted.json'
  if(!fs.existsSync(intent))return fs.existsSync(accepted)?'unknown':'not_dispatched'
  if(!fs.existsSync(accepted))return 'unknown'
  try{
    const proof=read(intent),ack=read(accepted)
    assert.deepEqual(ack.ticket,machineReference(location+'/ticket.json'))
    assert.deepEqual(proof.ticket,ack.ticket)
    assert.deepEqual(ack.dispatch,machineReference(intent))
    assert(Number.isSafeInteger(ack.pid)&&ack.pid>0)
    return 'dispatched'
  }catch{return 'unknown'}
}
// Read durable facts independently. A failed CPU phase spends an identity
// even if the GPU controller never acquired a lease.
// A worker can finish normally and its controller can reject the clock
// after receipt. The worker exit and the phase qualification are independent.
export function receivedCleanup(location,phase){
  try{
    const dir=location+'/'+phase
    if(dispatchState(dir)!=='dispatched')return false
    const ticket=read(dir+'/ticket.json'),receipt=read(dir+'/ownership.json').ownedReceipt
    const received=read(dir+'/received.json'),accepted=read(dir+'/accepted.json')
    const result=read(dir+'/result.json')
    if(!confirmedResearchCleanup(receipt)||receipt.proof.exitCode!==0)return false
    assert.equal(accepted.pid,receipt.proof.rootPid)
    assert.equal(ticket.phase,phase)
    assert.equal(ticket.executionId,path.basename(location))
    assert.deepEqual(ticket.package,machineReference(location+'/package.json'))
    for(const row of [result,received]){
      assert.equal(row.runId,ticket.runId)
      assert.equal(row.pid,accepted.pid)
      assert.equal(row.phase,phase)
    }
    assert.deepEqual(result.ticket,accepted.ticket)
    assert.equal(received.sha256,read(dir+'/ownership.json').stdout.trim().split(/\r?\n/).at(-1))
    return true
  }catch{return false}
}

export function timingReplayRequirement(rows,remaining){
  const missing=rows.filter(row=>BigInt(row.endNs)===BigInt(row.startNs))
    .map(({name,arm,pair})=>({name,arm,pair}))
  const incomplete=missing.filter(row=>/^adamw[DG]$/.test(row.name))
  const minimum={}
  for(const key of ['D','G']){
    assert(Number.isSafeInteger(remaining[key])&&remaining[key]>=0)
    minimum[key]=new Set(incomplete.filter(row=>row.name==='adamw'+key).map(row=>row.arm+'/'+row.pair)).size
  }
  return {missing,minimum,remaining,insufficient:['D','G'].some(k=>minimum[k]>remaining[k])}
}

function rejectedTiming(issued,registry,program,ledger,forecast){
  const b=issued.b,location=runRoot(b.executionId)
  assert.equal(registry.registry.packageId,b.executionId)
  const end=read(checked(registry.registry.terminalEvidence))
  assert.equal(registry.registry.terminalEvidence.path,location+'/terminal.json')
  assert.equal(end.executionState,'failed_closed')
  assert.equal(end.runId,b.runId)
  assert.deepEqual(machineAdmission(b),read(location+'/controller-started.json').admission)
  const stage='first',stageRoot=location+'/'+stage
  const job=studyStatus(location,b.arms,13,12)
  const cleanup=receivedCleanup(location,stage)&&Object.entries(job.phases).every(([k,v])=>
    ['cpu','reload','first'].includes(k)?v==='dispatched':v==='not_dispatched')
  const charge=chargedUpdates(job.updates,6,!cleanup)
  const first=read(stageRoot+'/result.json'),clock=read(checked(first.clock))
  assert.deepEqual(first.clock,machineReference(stageRoot+'/update-clock.json'))
  assert.deepEqual(clock.ticket,first.ticket)
  assert.deepEqual(clock.identity,b.clockIdentity)
  assert.equal(clock.pid,first.pid)
  assert.deepEqual(clock.rows.map(({name,arm,pair,gpu})=>({name,arm,pair,gpu})),pairedClockSchedule(stage,timingId))
  const replay=timingReplayRequirement(clock.rows,{D:6-charge.accounted.D,G:6-charge.accounted.G})
  const issues=charge.locked?['unconfirmed_cleanup_or_updates']:
    replay.insufficient?['insufficient_timing_updates_for_missing_samples']:['failed_execution_requires_distinct_recovery']
  return {revision:renewed,ownerAuthorized:true,ledger,phase:'failed_closed',executionId:b.executionId,program,
    sourceProgram:b.programDigest,registryRevision:registry.registry.registryRevision,forecast,states:{[timingId]:'failed_closed',[pairedId]:'unused'},
    cleanup,originalCharge:end.charge,charge,replay,issues,reasons:issues,decision:'blocked',
    issued:false,dispatched:false,nextPurpose:null,afterTiming:false,firstMeasurement:false}
}

export function studyStatus(location,armNames,stopAt=30,split=20,begin=windowOrigin){
  assert(begin===windowOrigin||begin===12&&split===12&&stopAt===13&&!fs.existsSync(location+'/first'))
  assert(Array.isArray(armNames)&&armNames.length&&new Set(armNames).size===armNames.length)
  assert(armNames.every(k=>k==='J'||k==='F'))
  assert(Number.isInteger(stopAt)&&stopAt>=10&&stopAt<=(continuous?finalEnd:30)&&Number.isInteger(split)&&split>=10&&split<=stopAt)
  const runId=location.split('/').at(-1),exists=k=>fs.existsSync(location+'/'+k)
  const recovering=[timingId,pairedId].some(k=>executionPattern(k,runId))&&location===runRoot(runId)
  const purpose=recovering?runId.split('-g')[0]:runId
  const admitted=recovering?fs.existsSync(authorityRoot+'/accepted-'+runId+'.json'):
    [timingId,pairedId].includes(runId)&&location===runRoot(runId)&&fs.existsSync(admissionPath(runId))
  const consumed=recovering?admitted:admitted||exists('package.json')||exists('controller-started.json')||exists('cpu/dispatch-intent.json')
  const gpuClaimed=exists('controller-started.json')
  const phases=Object.fromEntries(['cpu','reload','first','review-first','last','review-last']
    .map(name=>[name,dispatchState(location+'/'+name)]))
  const updates={D:0,G:0,unknown:unexpectedUpdates(location,armNames,stopAt,split)},seen=new Set()
  for(const arm of armNames){
    let gap=false
    for(let step=begin+1;step<=stopAt;step++)for(const key of ['D','G']){
      const phase=step<=split?'first':'last',prefix=phase+'/'+arm+'/'+step+'-'+key
      const intent=prefix+'-intent.json',proof=prefix+'-confirmed.json'
      const noted=phase+'/'+arm+'/applied-'+step+'-'+key+'.json'
      if(!exists(intent)&&!exists(proof)&&!exists(noted)){gap=true;continue}
      if(exists('reservation.json')&&exists(noted)&&!exists(phase+'/received.json')){
        const mark=read(location+'/'+noted)
        if(!gap&&mark.arm===arm&&mark.key===key&&mark.step===step&&mark.stage===phase&&
           isDeepStrictEqual(mark.ticket,machineReference(location+'/'+phase+'/ticket.json'))){updates[key]++;continue}
      }
      try{
        assert(!gap&&phases[phase]==='dispatched')
        const folder=location+'/'+phase,confirm=read(location+'/'+proof)
        assert.equal(checked(confirm.intent),location+'/'+intent)
        const original=read(location+'/'+intent)
        assert.equal(checked(original.ticket),folder+'/ticket.json')
        for(const item of [original,confirm]){
          assert(item.runId===purpose&&item.step===step&&item.key===key&&item.pid===read(folder+'/accepted.json').pid)
        }
        if(exists('reservation.json')){
          const receipt=read(folder+'/'+arm+'/applied-'+step+'-'+key+'.json')
          if(recovering){
            const ticket=read(folder+'/ticket.json')
            assert(ticket.executionId===runId&&ticket.runId===purpose&&ticket.phase===phase)
            assert.deepEqual(ticket.package,machineReference(location+'/package.json'))
            assert.deepEqual(receipt.ticket,original.ticket)
            assert(receipt.arm===arm&&receipt.key===key&&receipt.stage===phase&&receipt.step===step)
          }
          assert(receipt.pid===confirm.pid&&receipt.proof===machineReference(location+'/'+proof).sha256)
        }
        assert.deepEqual(confirm.completed,{D:step,G:step-(key==='D'?1:0)})
        assert(!seen.has(confirm.intent.path))
        seen.add(confirm.intent.path)
        updates[key]++
      }catch{gap=true;updates.unknown.push(prefix)}
    }
  }
  const cancelled=exists('cancel')||Object.keys(phases).some(k=>exists(k+'/cancel'))
  const occupied=fs.existsSync(location)
  const cause=cancelled?'cancelled':updates.unknown.length?'unknown-update':
    Object.values(phases).includes('unknown')?'unconfirmed-dispatch':gpuClaimed?'claimed':
      consumed?'package-consumed':occupied?'occupied':null
  return {runId,occupied,consumed,gpuClaimed,phases,updates,cancelled,cause,mayPrepare:!cause}
}

// Intents precede mutation and confirmation precedes checkpointing.
// A missing confirmation cannot be reclaimed by resuming an older model.
export function chargedUpdates(updates,ceiling,dispatchUnknown=false){
  assert(Number.isSafeInteger(ceiling)&&ceiling>=0&&Array.isArray(updates.unknown))
  const held={},accounted={}
  for(const key of ['D','G']){
    assert(Number.isSafeInteger(updates[key])&&updates[key]>=0&&updates[key]<=ceiling)
    const uncertain=updates.unknown.filter(x=>x.endsWith('-'+key)).length
    const ambiguous=updates.unknown.some(x=>!/-[DG]$/.test(x))
    held[key]=dispatchUnknown||ambiguous?ceiling-updates[key]:Math.min(ceiling-updates[key],uncertain)
    accounted[key]=updates[key]+held[key]
  }
  return {confirmed:{D:updates.D,G:updates.G},uncertain:updates.unknown,held,accounted,
    locked:dispatchUnknown||updates.unknown.length>0}
}

export function outcome(depth,status,phase,reason,plan=shape){
  const success=status==='completed',pending=status==='running'
  const last=phase==='last',blocked=status==='blocked'
  const single=plan.stops.length===1
  const endpoint=researchEndpoint(plan,phase)
  if(success)assert.equal(depth,endpoint.end)
  if(!pending&&!(success&&(last||single)))assert(reason)
  if(single)return {计划深度:endpoint.end,已达深度:depth,续段:'不适用',停止原因:reason,
    结论:pending?'受管执行中':blocked?'该臂未开始':!success?'执行停止，仅记录确认进度':
      plan.mode==='observe'?'冻结观察完成，未执行更新':'完成单段，尚待能力验收'}
  const stage=blocked?'未执行':pending?(last?'执行中':'待判定'):!last?'未执行':
    success?'已完成':depth===null?'未知':'中止'
  return {计划深度:plan.stops.at(-1),已达深度:depth,续段:stage,停止原因:reason,
    结论:pending?'受管对照进行中':blocked?'该臂未开始':success?
      (last?'完成两段对照，尚待能力验收':'仅完成首段，续段未执行'):
      depth===null?'对照停止，深度未确认':'对照停止，仅记录确认进度'}
}
const stageKeys=['both','failure','storage','jobs','time','cumulative','cpu','finite','learning','neighbors',
  'stable','state','signal','cleanup','unconsumed','active']
// A gain on another object cannot compensate for both rocks regressing
// at the same scale and against the same starting state.
export function continuationRockFailures(measured,expectedArms=arms){
  assert.deepEqual(expectedArms,expectedArms.length===1?['J']:['F','J'])
  assert.deepEqual(measured.map(x=>x.arm),expectedArms)
  return measured.flatMap(pairedRockFailures)
}

function pairedRockFailures(row){
  const failures=[]
  for(const anchor of ['vsB10','vsZero']){
    const values=new Map(),tests=row[anchor].tests
    assert.equal(tests.length,6)
    for(const {key,scale,reduction} of tests){
      assert(['002','036','038'].includes(key)&&[1,4].includes(scale))
      assert(Number.isFinite(reduction)&&Math.abs(reduction)<=1)
      const id=key+'/'+scale
      assert(!values.has(id))
      values.set(id,-reduction)
    }
    for(const scale of [1,4]){
      const increase036=values.get('036/'+scale),increase038=values.get('038/'+scale)
      if(increase036>1/255&&increase038>1/255)
        failures.push({arm:row.arm,anchor,scale,increase036,increase038})
    }
  }
  return failures
}

export function continuousStability(changes){
  // Rock body MAE is observational. Keep bamboo, map and holds protected.
  return Array.isArray(changes)&&changes.length===4&&changes.every(row=>
    Array.isArray(row)&&row.length===7&&row.every(v=>Number.isFinite(v)&&Math.abs(v)<=1)&&row[0]<=8/255&&row.slice(3).every(v=>v<=4/255))
}

export function verifyContinuation(gate,expectedArms=arms,observeRocks=false){
  assert.equal(gate.eligible,true)
  assert.deepEqual(Object.keys(gate.gates).sort(),[...stageKeys].sort())
  assert(stageKeys.every(k=>gate.gates[k]===true))
  const failures=continuationRockFailures(gate.measured,expectedArms)
  if(observeRocks){
    assert.deepEqual(expectedArms,['F','J'])
    assert(gate.observationOnly===true&&continuousStability(gate.changes)&&gate.measured.every(x=>x.protected===true))
    assert.deepEqual(gate.rockFailures,failures)
  }else{
    assert.deepEqual(gate.rockFailures,[])
    assert.deepEqual(failures,[])
  }
}

export function reviseContinuation(audit,elapsed,armRows,readStep){
  const second=audit.times[1],h=audit.samples.h
  let pair=h.pair,ordinary=h.ordinary,expanded=h.expanded,checkpoint=h.checkpoint
  let maxBytes=h.jobBytes
  const samples=[]
  for(const a of armRows){
    const frame=k=>read(member(a.arm,k))
    const observed=new Set(a.observed)
    let previous
    maxBytes=Math.max(maxBytes,a.peaks.jobBytes)
    for(let k=a.start+1;k<=a.end;k++){
      const step=readStep(a.arm,k)
      const ms=Date.parse(step.at)-Date.parse(step.started)+1
      assert(Number.isSafeInteger(ms)&&ms>0)
      pair=Math.max(pair,ms)
      if(previous&&observed.has(k-1))ordinary=Math.max(ordinary,Date.parse(step.started)-Date.parse(previous.at)+1)
      samples.push(ms)
      previous=step
    }
    const t=Date.parse(frame(a.end).at)
    expanded=Math.max(expanded,t-Date.parse(previous.at)+1)
    checkpoint=Math.max(checkpoint,Date.parse(a.finished)-t+1)
  }
  // Preserve fixed costs. Recompute each changing term, including the
  // extra full replay on the second entrance and the compositing allowance.
  const charge=read(file('first','elapsed')).chargedMs
  const ms=second.ms+(pair-h.pair)*10+(ordinary-h.ordinary)*12+
    (expanded-h.expanded)*5+checkpoint-h.checkpoint
  const total=Math.max(ms,charge+h.expanded+h.gap)
  const withMargin=Math.ceil(total*11/10)
  const memory=Math.ceil(maxBytes*1.1)
  assert([memory,total,withMargin].every(x=>Number.isSafeInteger(x)&&x>0))
  return {charge,pair,ordinary,expanded,checkpoint,samples,ms:total,withMargin,memory,
    eligible:withMargin<=840000&&memory<=8*1024*mib&&
      secondsUp(elapsed)+windowCostMs(1,audit.cpuAllocationMs.review,audit.cpuAllocationMs.closing)<=1800000}
}

export function gateReason(gates){
  const stopped=Object.keys(gates).filter(k=>gates[k]!==true)
  if(!stopped.length)return null
  if(stopped.includes('active'))return '已取消'
  if(stopped.some(k=>['finite','state','cleanup','unconsumed'].includes(k)))return '状态或安全门未过 '+stopped.join('、')
  if(stopped.some(k=>['signal','stable','learning','neighbors'].includes(k)))return '学习信号或退化门未过 '+stopped.join('、')
  return '续段资源门未过 '+stopped.join('、')
}

// This verifies the contents referenced by a policy. Only the managed
// controller can authenticate that policy and issue an execution receipt.
function readCostSource(plan,root,key,name){
  const ref=plan.inputs[key]
  if(plan.executionId&&['budgetAudit','metering','isolationRelease'].includes(key)){
    assert(executionPattern(plan.runId,plan.executionId))
    name+='-'+plan.executionId
  }
  assert.equal(ref.path,root+'/'+name+'.json')
  assert.deepEqual(machineReference(ref.path),ref)
  const data=read(checked(ref))
  assert.deepEqual(machineReference(ref.path),ref)
  return data
}

function storageMandate(){
  const authority=machineReference(authorityRoot+'/owner-1673-k-readback.json')
  assert.equal(authority.sha256,storageKPin)
  const ack=read(checked(authority)),owner=read(checked(ack.authority))
  assert.equal(owner.revision,storageK)
  assert.equal(owner.task,taskId)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    for(const proof of [ack,read(checked(owner.inherited))]){
      const event=db.prepare('SELECT sha,event_id,payload_json FROM work_events WHERE task_id=? AND rowid=?').get(taskId,proof.row)
      assert(event.sha===proof.sha&&event.event_id===proof.eventId)
      assert(JSON.parse(event.payload_json).evidenceReferences.some(x=>x.logicalPath===proof.authority.path&&x.sha256===proof.authority.sha256))
    }
  }finally{db.close()}
  return authority
}
// A single exclusive publication is the commit. A losing writer reads the
// winner, never replaces it, and can retry only from the winning generation.
export function commitSignedBudget(file,body,keys,room){
  if(!fs.existsSync(file)){
    const bytes=Buffer.from(JSON.stringify(body))
    const signature=signH(null,bytes,keys.privateKey()).toString('base64')
    assert(verifySignature(null,bytes,keys.publicKey,Buffer.from(signature,'base64')))
    const payload=Buffer.from(JSON.stringify({body,signature}))
    room(payload.length)
    try{publishFileAtomic(file,payload,{exclusive:true})}catch(error){if(!fs.existsSync(file))throw error}
  }
  const pin=machineReference(file)
  const actual=read(checked(pin))
  assert(verifySignature(null,Buffer.from(JSON.stringify(actual.body)),keys.publicKey,Buffer.from(actual.signature,'base64')))
  if(!isDeepStrictEqual(actual.body,body))throw Object.assign(new Error('budget version conflict'),{current:pin})
  return pin
}
function publishManaged(file,body,limit){
  const publicKey=authorityKey()
  return commitSignedBudget(file,body,{publicKey,privateKey:()=>openPairedSigner(publicKey)},
    bytes=>assert(directoryBytes(authorityRoot)+bytes+65536<=limit))
}

// Same authority as the original ordinary envelope. A version is committed
// against an immutable measurement, before preparing the next request.
export function commitOrdinaryStorage(input){
  const evidence=read(checked(input)),{executionId,source,history,other,records,previous}=evidence
  assert(executionPattern(pairedId,executionId)&&evidence.task===taskId)
  assert.equal(input.path,authorityRoot+'/occupancy-'+executionId+'.json')
  const settled=verifyRecordH(source)
  const registry=machineReference('.runtime/ai-painter/current-execution-registry/current.json')
  const failure=evidence.interruption&&verifiedInterruption(evidence.interruption,source)
  assert.deepEqual(registry,failure?.registry??settled.registry)
  assert(!read(checked(registry)).activeExecution&&!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
  const status=ordinaryRemainder(settled,read(checked(settled.terminal)))
  assert(status.stages.length&&settled.depth.F<97)
  const old=read(checked(settled.policy))
  const authority=storageMandate()
  const baseline=failure?read(checked(failure.policy)).inputs.storageVersion:old.inputs.storageVersion??null
  if(previous!==baseline)assert.deepEqual(previous,baseline)
  const current=previous?verifyRecordH(previous).delta.next:storageBase
  const sizes=read(checked(old.inputs.budgetAudit)).artifacts
  const demand=remainingStorageDemand(sizes,evidence.retained,status.stages,status.depth.F)
  assert(evidence.retained>=settled.storage.current)
  const physical=other.physical,logical=Math.max(other.logical,physical)
  const need={withoutRecords:demand.withoutRecords,history,records,isolation:logical,
    calibration:other.calibration,engineeringTemporary:other.engineering,confirmation:128*mib}
  assert(records>=directoryBytes(authorityRoot)+65536&&other.calibration>=640*mib)
  const delta=storageDelta(current,need)
  const measurement={logical,physical,retained:history,calibrationBytes:need.calibration,
    extension:{scope:storageK,authority:authority.sha256,current,need}}
  const limits=pairedAllocation(measurement,pairedId,extension1644)
  const volume=fs.statfsSync(authorityRoot)
  assert(Number.isSafeInteger(evidence.extra)&&evidence.extra>=0)
  assert(volume.bavail*volume.bsize>=evidence.extra+old.limits.diskGiB*1024*mib,'physical retention')
  const body={scope:storageK+'/allocation',task:taskId,executionId,source,authority,previous,input,
    demand,delta,measurement,limits,registry}
  return publishManaged(authorityRoot+'/storage-1673-k-'+executionId+'.json',body,current.records*mib)
}
export function readOrdinaryStorage(pin){
  const record=verifyRecordH(pin)
  assert.equal(record.scope,storageK+'/allocation')
  assert.equal(record.task,taskId)
  assert.equal(pin.path,authorityRoot+'/storage-1673-k-'+record.executionId+'.json')
  assert.deepEqual(record.authority,storageMandate())
  const detail=read(checked(record.input))
  assert.equal(record.executionId,detail.executionId)
  assert.deepEqual(record.source,detail.source)
  const {current,need}=record.measurement.extension
  assert.deepEqual(record.delta,storageDelta(current,need))
  assert.deepEqual(record.limits,pairedAllocation(record.measurement,pairedId,extension1644))
  return record
}

function verifiedMeter(plan,program,root){
  const meter=readCostSource(plan,root,'metering',plan.storageContract.revision===extension1644?'isolation-meter-1646-e':'isolation-meter')
  assert.equal(meter.revision,plan.storageContract.revision)
  // I and C are one joint commitment, kept with the paired study.
  assert.equal(meter.runId,pairedId)
  assert.equal(meter.programDigest,program)
  assert(Array.isArray(meter.concurrentBytes)&&meter.concurrentBytes.length>0&&
    meter.concurrentBytes.every(n=>Number.isSafeInteger(n)&&n>0&&n<=meter.measurement.logical))
  assert.deepEqual(plan.storageContract,pairedAllocation(meter.measurement,plan.runId,meter.revision))
  if(meter.measurement.extension){
    const version=readOrdinaryStorage(plan.inputs.storageVersion)
    assert.equal(version.executionId,plan.executionId)
    assert.deepEqual(version.measurement,meter.measurement)
    assert.deepEqual(version.authority,plan.inputs.storageReadback)
    assert.deepEqual(read(checked(plan.inputs.storageConfirmation)).version,plan.inputs.storageVersion)
  }
  return meter
}

// Read only the learning operations a zero-update probe cannot measure.
// These are lower bounds on the eventual job budget, never full job timings.
// Authentication of the policy and a machine receipt are separate checks.
export function readCalibrationCoverage(plan,program,root=authorityRoot){
  assert.equal(plan.runId,calibrationId)
  assert.equal(plan.programDigest,program)
  assert.equal(plan.revision,extension1625)
  assert.equal(plan.purpose,'calibration_only')
  assert.equal(plan.formalTraining,false)
  assert.equal(plan.publish,false)
  assert.equal(plan.retries,0)
  assert.deepEqual(plan.arms,['F','J'])
  assert.deepEqual(plan.limits,calibrationLimits())
  assert(!Object.hasOwn(plan.inputs,'budgetAudit'),'calibration cannot use the learning ticket')
  const meter=verifiedMeter(plan,program,root)
  const evidence=readCostSource(plan,root,'updateBounds','paired-update-cost')
  assert.equal(evidence.revision,extension1625)
  assert.equal(evidence.runId,pairedId)
  assert.equal(evidence.identity.program,program)
  verifyCostIdentity(evidence.identity)
  assert.deepEqual(evidence.identity,plan.identity)
  assert.deepEqual(evidence.metering,plan.inputs.metering)
  assert(Array.isArray(evidence.reports)&&evidence.reports.length===2)
  const updateOnlyMs=evidence.reports.map((row,i)=>{
    const {compute}=stageCharges(row,i,evidence.identity,true)
    assert(jobFits(compute),'updates alone exceed learning budget')
    return compute
  })
  return {updateOnlyMs,measurement:meter.measurement,learningTiming:null}
}

export function readPairedCost(plan,program,root=authorityRoot){
  assert.equal(plan.runId,pairedId)
  assert.equal(plan.programDigest,program)
  const audit=readCostSource(plan,root,'budgetAudit','paired-cost')
  const meter=verifiedMeter(plan,program,root)
  assert.equal(audit.identity.program,program)
  assert.deepEqual(meter.measurement,audit.measurement)
  assert.deepEqual(audit.storageContract,plan.storageContract)
  assert.equal(audit.window.firstCharge,null,'only an initial assessment')
  return pairedTimeBounds(plan,audit.reports,audit.identity,audit.window)
}

// Admission proof only. This path does not create a package, consume a slot,
// issue a ticket, start a worker or reuse an earlier installation.
const researchKeys='.runtime/ai-painter/machine-keys/independence-164-paired-v1'
const admissionSlot=run=>run===pairedId?'ordinary':'measurement'
function admissionPath(run){
  return authorityRoot+'/accepted-'+admissionSlot(run)+'-1634-b.json'
}
function admissionBody(b){
  return {scope:extension1634,fixture:false,slot:admissionSlot(b.runId),runId:b.runId,
    policy:machineReference(policyFile(b.executionId??b.runId)).sha256,previous:b.predecessorRegistry,
    parent:b.inputs.parentCheckpoint.sha256,program:b.programDigest,segments:b.segments,
    purpose:b.purpose,meter:b.inputs.metering,budget:b.inputs.budgetAudit}
}
// A paired study uses its own DPAPI domain. Never mint or load a qualification ticket here.
export function checkPairedIssuer(record,publicKey){
  assert.equal(record.schemaVersion,'independence-164-paired-issuer-v1')
  assert.equal(record.status,'active_os_machine_protected')
  assert.deepEqual(record.scope,{revision:extension1634,runIds:[timingId,pairedId],
    qualification:false,formalTraining:false,release:false})
  assert.equal(record.publicKey.algorithm,'Ed25519')
  assert.equal(record.publicKey.path,researchKeys+'/public-key.pem')
  assert.equal(record.publicKey.sha256,sha(publicKey))
  assert.equal(createPublicKey(publicKey).asymmetricKeyType,'ed25519')
  assert.equal(record.protectedPrivateKey.path,researchKeys+'/private-key.pkcs8.dpapi')
  assert.equal(record.protectedPrivateKey.protectionScheme,'windows_dpapi_local_machine_v1')
  assert.equal(record.protectedPrivateKey.plaintextPersistenceAllowed,false)
}
function authorityKey(){
  assert(!fs.existsSync(researchKeys+'.staging')&&!fs.existsSync(researchKeys+'.deploy'))
  assert.equal(fs.realpathSync(researchKeys),path.join(fs.realpathSync('.runtime'),'ai-painter','machine-keys','independence-164-paired-v1'))
  const file=researchKeys+'/issuer.json'
  const stat=fs.lstatSync(file)
  assert(stat.isFile()&&stat.nlink===1&&!stat.isSymbolicLink())
  const record=read(file)
  const bytes=fs.readFileSync(researchKeys+'/public-key.pem')
  checkPairedIssuer(record,bytes)
  checked(record.publicKey)
  checked(record.protectedPrivateKey)
  return bytes
}
function openPairedSigner(publicKey){
  assert.equal(process.platform,'win32')
  const binding=read(researchKeys+'/issuer.json').protectedPrivateKey
  assert.equal(binding.path,researchKeys+'/private-key.pkcs8.dpapi')
  const encrypted=fs.readFileSync(checked(binding))
  const command=[
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    "$stream=New-Object IO.MemoryStream",
    "[Console]::OpenStandardInput().CopyTo($stream)",
    "$salt=[Text.Encoding]::UTF8.GetBytes('WORLD-BASELINE-001/M02/1634-B/input-and-admission')",
    "$plain=[Security.Cryptography.ProtectedData]::Unprotect($stream.ToArray(),$salt,'LocalMachine')",
    "try {[Console]::OpenStandardOutput().Write($plain,0,$plain.Length)} finally {[Array]::Clear($plain,0,$plain.Length)}"
  ].join('\n')
  const tool=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const plain=execFileSync(tool,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(command,'utf16le').toString('base64')],
    {input:encrypted,windowsHide:true,timeout:30000,stdio:['pipe','pipe','ignore']})
  try{
    const key=createPrivateKey({key:plain,type:'pkcs8',format:'der'})
    assert.deepEqual(Buffer.from(createPublicKey(key).export({type:'spki',format:'pem'})),publicKey)
    return key
  }finally{plain.fill(0)}
}
const approvalFile=(b,prep=false)=>b.executionId?authorityRoot+'/'+(prep?'prepare-':'accepted-')+b.executionId+'.json':admissionPath(b.runId)
function machineAdmission(b,accept=false,prep=false){
  const target=approvalFile(b,prep)
  assert(!prep||b.executionId)
  const output=preparedOutput(runRoot(b.executionId??b.runId),b,machineReference(policyFile(b.executionId??b.runId)),machineReference)
  const body={...admissionBody(b),output}
  if(b.executionId){
    const root=runRoot(b.executionId)
    assert(executionPattern(b.runId,b.executionId))
    Object.assign(body,{executionId:b.executionId,requestId:b.requestId,request:b.inputs.executionRequest,
      scope:prep?'WORLD-BASELINE-001/M02/1650-G/cpu':extension1634,stage:prep?'cpu_only':'admitted',
      recovery:b.recovery,authority:b.inputs.recoveryReadback,source:b.inputs.inputAccess,
      deployment:b.inputs.isolationRelease,outputRoot:root,cpuMs:b.remainingCpuMs,
      gpu:!prep,updates:prep?0:b.recovery?.prefix?.remaining??b.budget,packages:prep?0:b.recovery.consumption.packages})
    if(!prep){
      const permit=machineAdmission(b,false,true)
      if(accept){
        assert.equal(pairedAttemptState(root,b.runId,machineReference(policyFile(b.executionId)),b.predecessorRegistry),'prepared')
        assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
      }
      assert.deepEqual(read(root+'/package.json').preparationPermit,permit)
      body.preparationPermit=permit
      body.ready=['cpu','reload'].map(k=>{
        const file=root+'/'+k+'/'
        assert.deepEqual(read(file+'ticket.json').preparationPermit,permit)
        return machineReference(file+'sealed.json')
      })
    }
    if(accept){
      assert.deepEqual(recoveryPolicies(b.runId).policy,machineReference(policyFile(b.executionId)))
      assert(!fs.existsSync(root+'/cancel'))
    }
  }
  const publicKey=authorityKey()
  if(accept){
    assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/reboot-recovery.claim.json'),'maintenance admission fence')
    assert((b.executionId||!fs.existsSync(target))&&directoryBytes(authorityRoot)+65536<=b.storageContract.records)
    assert.equal(checked(read(researchKeys+'/issuer.json').protectedPrivateKey),researchKeys+'/private-key.pkcs8.dpapi')
    const privateKey=openPairedSigner(publicKey)
    return pairedAdmissionReceipt(target,body,publicKey,privateKey)
  }
  return pairedAdmissionReceipt(target,body,publicKey)
}

// A newer, authenticated release may supply the previously missing grants.
// An inventory entry, successful hash comparison or writable mapping cannot.
export function checkPairedReader(body,sid,groups){
  assert.equal(body.workerIntegrity,'S-1-16-4096')
  if(!groups){
    assert.equal(sid.user,body.workerPrincipal)
    assert.equal(sid.integrity,body.workerIntegrity)
    assert.equal(sid.logon,body.controllerLogon)
    assert(sid.restricted.includes(sid.user)&&sid.restricted.includes(sid.logon)&&sid.adminEnabled===false)
    return
  }
  assert(groups.split('"').includes(body.workerIntegrity),'unrestricted worker token')
  assert(sid&&sid[0]===body.workerPrincipal,'unverified execution identity')
}
function authorizedIsolation(b,inventory,supplement,program,registry,minimum){
  const src=readCostSource(b,authorityRoot,'isolationRelease','isolation-release-1646-e-'+admissionSlot(b.runId))
  const {body,signature}=src
  assert(verifySignature(null,Buffer.from(JSON.stringify(body)),authorityKey(),Buffer.from(signature,'base64')))
  assert.equal(body.scope,'WORLD-BASELINE-001/M02/1634-B/input-isolation')
  assert.equal(body.runId,b.runId)
  assert.equal(body.program,program)
  const policyBody=structuredClone(b)
  delete policyBody.inputs.isolationRelease
  assert.equal(body.policyDigest,sha(JSON.stringify(policyBody)))
  // Only the authenticated controller validates the release. The real reader is
  // verified separately, under its own Job, before consumption and at each stage.
  const exe=read(checked(read(checked(b.programBase)).base)).service.interpreter
  checked(exe)
  const controller=pairedController(exe.path,body)
  assert.equal(body.workerIntegrity,'S-1-16-4096')
  assert.equal(body.controllerLogon,controller.logon)
  assert.deepEqual(body.outputAuthority,b.inputs.outputAuthority)
  assert.equal(body.previous,registry)
  assert.deepEqual(body.parent,b.inputs.parentCheckpoint)
  assert.deepEqual(body.policyInputs,{meter:b.inputs.metering,budget:b.inputs.budgetAudit})
  assert.deepEqual(body.split,[48,8,4,4])
  assert.deepEqual(body.observe,[157,166,177])
  assert.equal(body.train,164)
  assert(Date.parse(body.validFrom)<=Date.now()&&Date.parse(body.validUntil)>=Date.now()+2100000)
  const sources=new Map([...inventory.rows.map(x=>[x.f,x]),...supplement.records.map(x=>[x.path,x])])
  assert.deepEqual(body.inputAccess,b.inputs.inputAccess)
  const access=read(checked(body.inputAccess))
  assert(verifySignature(null,Buffer.from(JSON.stringify(access.body)),authorityKey(),Buffer.from(access.signature,'base64')))
  assert.equal(access.body.program,program)
  assert.equal(access.body.workerPrincipal,controller.user)
  assert.equal(access.body.controllerLogon,controller.logon)
  assert.equal(access.body.runId,b.runId)
  assert.equal(access.body.previous,registry)
  assert.equal(access.body.scope,extension1634+'/source-use')
  assert.deepEqual(access.body.metering,b.inputs.metering)
  assert(Date.parse(access.body.validUntil)>=Date.parse(body.validUntil))
  const {files}=read(checked(access.body.manifest)).body
  assert.equal(files.length,sources.size)
  const output=preparedOutput(runRoot(b.executionId??b.runId),b,machineReference(policyFile(b.executionId??b.runId)),machineReference)
  assert.deepEqual(output,body.output)
  const fileIds=new Set()
  for(const row of files){
    const original=sources.get(row.f)
    assert(original&&original.identity===row.sourceIdentity&&original.sha256===row.sha256&&original.bytes===row.bytes)
    assert.equal(row.bound,row.sha256)
    assert.deepEqual(row.roles,[...(original.uses??original.previous??[]),...(original.roles??[])])
    assert(['private-copy','read-only-map'].includes(row.method))
    assert(!fileIds.has(row.identity))
    fileIds.add(row.identity)
    if(row.method==='private-copy')assert.notEqual(row.sourceIdentity,row.identity)
    else assert.equal(row.sourceIdentity,row.identity)
    assert.deepEqual(row.denied,['write','delete','alias-write','change-acl'])
    assert.equal(row.principal,body.workerPrincipal)
    assert.deepEqual(row.accessEvidence,machineReference(row.accessEvidence.path))
    const acl=read(checked(row.accessEvidence))
    assert.equal(acl.principal,body.workerPrincipal)
    assert.deepEqual(acl.files[row.f],{identity:row.identity,denied:row.denied,method:row.method})
    auditedSource(process.cwd(),row)
    sources.delete(row.f)
  }
  assert.equal(sources.size,0)
  const meter=verifiedMeter(b,program,authorityRoot)
  assert(meter.measurement.logical>=minimum&&meter.measurement.physical>0)
  assert.deepEqual(meter.measurement,body.measurement)
  assert.deepEqual(body.engineering.map(x=>x.kind),['core','main','types','lint','build','docs','interfaces','rehearsal'])
  for(const check of body.engineering){
    for(const evidence of [check.workspace,check.isolated]){
      const result=read(checked(evidence))
      assert(result.exit===0&&result.program===program&&result.kind===check.kind)
    }
  }
  return files.length
}

function outputMandate(pinned,prior){
  const owner=pinned('owner-1646-e','4e3cb64b352c5ff4cb0a0407339f01e1a0c37a0f005df987e6af2233b12c9bb7')
  const receipt=pinned('owner-1646-e-readback','97c266301b6da8f68d5f2457780b8dc575dc9480dae8df456841a8d4821fae18')
  assert.equal(owner.revision,'WORLD-BASELINE-001/M02/1646-E')
  assert(owner.ownerAuthorized&&receipt.ownerAuthorized&&receipt.revision===owner.revision&&owner.task===taskId)
  assert.deepEqual(receipt.authority,machineReference(authorityRoot+'/owner-1646-e.json'))
  assert.deepEqual(read(checked(owner.inherited)),prior)
  assert.equal(receipt.ledger.count,1)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    const row=db.prepare('SELECT sha,payload_json FROM work_events WHERE rowid=? AND task_id=?').get(receipt.ledger.row,taskId)
    const event=JSON.parse(row.payload_json)
    assert.equal(row.sha,receipt.ledger.sha)
    assert.equal(event.eventId,receipt.ledger.event)
    assert(event.evidenceReferences.some(x=>x.logicalPath===receipt.authority.path&&x.sha256===receipt.authority.sha256))
  }finally{db.close()}
  return receipt
}

function supervisedMandate(pinned,previous){
  const delta=pinned('owner-1644-d','b1899f420f68966e2573aa3baff7e15b320be1c838518b359fa77449c1558eff')
  const receipt=pinned('owner-1644-d-readback','5dec2068e1166a9a7b82d7c469fc3df072c25b9bef805d13815b4744b3d1b7eb')
  assert(delta.ownerAuthorized&&receipt.ownerAuthorized&&delta.task===taskId&&delta.revision===extension1644)
  assert.equal(receipt.revision,delta.revision)
  assert.deepEqual(receipt.authority,machineReference(authorityRoot+'/owner-1644-d.json'))
  assert.deepEqual(delta.prior.authority,machineReference(authorityRoot+'/owner-1642-c-readback.json'))
  assert.deepEqual(read(checked(delta.prior.authority)),previous)
  assert.equal(receipt.ledger.count,1)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    const event=db.prepare('SELECT sha,payload_json FROM work_events WHERE rowid=? AND task_id=?').get(receipt.ledger.row,taskId)
    assert.equal(event.sha,receipt.ledger.sha)
    const payload=JSON.parse(event.payload_json)
    assert.deepEqual(receipt.ledger.receipt.eventIds,[payload.eventId])
    assert(payload.evidenceReferences.some(x=>x.logicalPath===receipt.authority.path&&x.sha256===receipt.authority.sha256))
  }finally{db.close()}
  return receipt
}

function continuousMandate(pinned){
  const change=pinned('owner-1642-c','223f4f287c82f267bc83b2faaa59ead02bbc736ef639d306541475ccef34707e')
  const receipt=pinned('owner-1642-c-readback','d696ac6e6169e7f1d93b3cf72ba031261363864fd238b6260c18203e25cc71c9')
  assert(change.ownerAuthorized&&receipt.ownerAuthorized&&change.task===taskId)
  assert.equal(change.revision,extension1642)
  assert.equal(change.priorRevision,extension1634)
  assert.equal(receipt.revision,extension1642)
  assert.deepEqual(change.prior.authority,machineReference(authorityRoot+'/authority-1634-b-readback.json'))
  assert.deepEqual(receipt.authority,machineReference(authorityRoot+'/owner-1642-c.json'))
  assert.equal(receipt.ledger.count,1)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    const event=db.prepare('SELECT sha,payload_json FROM work_events WHERE rowid=? AND task_id=?').get(receipt.ledger.row,taskId)
    assert.equal(event.sha,receipt.ledger.sha)
    const payload=JSON.parse(event.payload_json)
    assert.deepEqual(receipt.ledger.receipt.eventIds,[payload.eventId])
    assert(payload.evidenceReferences.some(x=>x.logicalPath===receipt.authority.path&&x.sha256===receipt.authority.sha256))
  }finally{db.close()}
  return receipt
}

function timingMandate(pinned){
  const receipt=pinned('authority-1634-b-readback','792709bd1afda701ce7cfcf877fa4fb84a9dc0a45a6bed3976c04ae99cf51338')
  const delta=pinned('owner-1634-b','4af59df1572928bd51311e7983dbe772e9ede1922c2823b4ad9d2c7cd91d032d')
  const audit=pinned('raw-clock-audit-1634-b','e1c250ee5d57b8c660706c88d20cb2f3d33790f1d879d46855a2d4426567fdf9')
  assert.equal(delta.revision,extension1634)
  assert.equal(delta.task,taskId)
  assert.deepEqual(delta.basis,machineReference(authorityRoot+'/owner-1625-a.json'))
  assert.deepEqual(receipt.authority,machineReference(authorityRoot+'/owner-1634-b.json'))
  assert.deepEqual(delta.original,machineReference(authorityRoot+'/owner-1634-b.md'))
  assert.deepEqual(delta.exclusive,[calibrationId,timingId])
  assert.deepEqual(delta.unchanged.unknown,[])
  assert.equal(receipt.ledger.count,1)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    const event=db.prepare('SELECT sha,payload_json FROM work_events WHERE rowid=? AND task_id=?').get(receipt.ledger.row,taskId)
    assert.equal(event.sha,receipt.ledger.sha)
    const payload=JSON.parse(event.payload_json)
    assert.deepEqual(receipt.ledger.receipt.eventIds,[payload.eventId])
    assert(payload.evidenceReferences.some(x=>x.logicalPath===receipt.authority.path&&x.sha256===receipt.authority.sha256))
  }finally{db.close()}
  assert.equal(audit.revision,extension1634)
  checked(audit.terminal)
  for(const phase of audit.seen){
    for(const source of [phase.seal,phase.result,phase.receipt,...phase.files])checked(source)
  }
  return {delta,audit,receipt}
}

export function pairedAttemptState(root,runId,pin,previous){
  if(!fs.existsSync(root))return 'unused'
  const exists=name=>fs.existsSync(root+'/'+name)
  if(['controller-started.json','terminal.json','cancel','execution-lock.json','first','last'].some(exists))return 'locked'
  try{
    assert(pin&&previous)
    if(!exists('package.json')&&exists('reservation.json')&&exists('reader-proof.json')){
      const b=read(checked(pin))
      assert.equal(b.runId,runId)
      assert.equal(b.predecessorRegistry,previous)
      const {nonce}=preparedOutput(root,b,pin,machineReference)
      assert.deepEqual(fs.readdirSync(root).sort(),['_incoming-'+nonce,'reader-proof.json','reservation.json'])
      return 'reserved'
    }
    const pkg=read(root+'/package.json')
    assert.equal(pkg.runId,runId)
    assert.deepEqual(pkg.policy,pin)
    assert(!exists('cpu/cancel')&&!exists('reload/cancel'))
    const charge=read(root+'/preparation-time.json')
    assert(Number.isSafeInteger(charge.elapsedMs)&&charge.elapsedMs>0&&charge.elapsedMs<=charge.allowance&&charge.allowance<=300000)
    for(const phase of ['cpu','reload']){
      const folder=root+'/'+phase+'/'
      const seal=read(folder+'sealed.json'),ticket=read(folder+'ticket.json')
      assert(seal.runId===runId&&seal.name===phase&&seal.owned.cleanup===true)
      assert.equal(checked(seal.result),folder+'result.json')
      assert.equal(checked(seal.receipt),folder+'ownership.json')
      assert.equal(ticket.runId,runId)
      assert.equal(ticket.phase,phase)
      assert.deepEqual(ticket.policy,pin)
      assert.equal(ticket.authorization,previous)
      assert.deepEqual(ticket.package,machineReference(root+'/package.json'))
      const row=read(seal.result.path)
      assert(row.pid===seal.owned.workerPid&&row.runId===runId&&row.phase===phase)
      assert.deepEqual(row.ticket,machineReference(folder+'ticket.json'))
    }
    assert.deepEqual(unexpectedUpdates(root,[],0,0),[])
    return 'prepared'
  }catch{return 'unresolved'}
}

export function choosePairedPurpose({direct,updateBounds,afterCalibration,afterTiming,missing,states}){
  assert(!(afterCalibration&&afterTiming))
  if(afterCalibration||afterTiming)return pairedId
  const prepared=Object.entries(states).filter(([,v])=>v==='prepared')
  assert(prepared.length<=1,'conflicting preparation')
  if(prepared.length)return prepared[0][0]
  if(direct)return pairedId
  if(updateBounds)return calibrationId
  assert(missing.length,'unknown cost coverage')
  return timingId
}

// A terminal CPU failure consumes the signed use even when no GPU stage was
// reached. This path can only deny further dispatch. Never install the old
// policy as the current executable, nor relabel the old source release.
function closedCpuPreparation(b,pin,previous){
  const name=b.runId,root=dir.replace(id,name)
  const file=key=>root+'/'+key+'.json'
  const item=key=>machineReference(file(key))
  const get=key=>read(checked(item(key)))
  const {records}=get('observation')
  assert.equal(records.length,1)
  const [{terminal,...observation}]=records
  assert(observation.kind==='offline_diagnostic'&&observation.status==='failed_closed'&&observation.runId===name+'-offline')
  assert.equal(checked(terminal),file(name+'-offline'))
  const report=read(terminal.path)
  assert.equal(report.taskId,taskId)
  assert.deepEqual(observation,report.record)
  for(const key of ['package','cpu/ticket','cpu/error','cpu/dispatch-intent','cpu/elapsed']){
    assert.deepEqual(report.evidence.find(row=>row.path===file(key)),ref(file(key)))
  }
  const pkg=get('package'),ticket=get('cpu/ticket'),intent=get('cpu/dispatch-intent')
  assert.equal(pkg.runId,name)
  assert.deepEqual(pkg.policy,pin)
  assert.equal(b.predecessorRegistry,previous)
  assert.equal(b.retries,0)
  assert.equal(ticket.runId,name)
  assert.equal(ticket.phase,'cpu')
  assert.equal(ticket.authorization,previous)
  assert.deepEqual(ticket.package,item('package'))
  assert.deepEqual(ticket.policy,pin)
  assert.deepEqual(intent.ticket,item('cpu/ticket'))
  assert.equal(intent.owner,ticket.ownerRunnerPid)
  assert.equal(intent.authorization,previous)
  const reservation=item('reservation'),proof=item('reader-proof')
  const output={reservation,proof,nonce:get('reservation').nonce}
  assert.deepEqual(get('reader-proof').reservation,reservation)
  assert.deepEqual(ticket.admission,pkg.admission)
  assert.deepEqual(pkg.admission,pairedAdmissionReceipt(admissionPath(name),{...admissionBody(b),output},authorityKey()))
  const {receipt}=get('cpu/error')
  const clock=get('preparation-time')
  assert(Number.isSafeInteger(clock.elapsedMs)&&clock.elapsedMs>0&&clock.allowance===b.remainingCpuMs)
  assert(receipt.ownerClosed&&receipt.liveOwnerCleanupConfirmed&&receipt.cleanupConfirmed&&receipt.guardReleaseConfirmed)
  assert(receipt.proof.activeProcessesAfterCleanup===0&&receipt.proof.exitCode!==0&&!receipt.protocolError)
  assert.equal(receipt.updateObserved,false)
  for(const key of ['controller-started.json','execution-lock.json','cpu/sealed.json','reload','first','last']){
    assert(!fs.existsSync(root+'/'+key),'ambiguous preparation failure')
  }
  return {runId:name,admission:pkg.admission,terminal,sourceProgram:b.programDigest,chargedPreparationMs:clock.elapsedMs,
    workerPid:receipt.proof.rootPid,exitCode:receipt.proof.exitCode,cleanup:true,retries:b.retries}
}

const renewed='WORLD-BASELINE-001/M02/1650-G'
const renewalH='WORLD-BASELINE-001/M02/1660-H'
const inheritedH='0beb3833f5e2a68acbb871daeaa15679f7ecdee1fa508a17f183a1b27f8163d5'
function authorityH(){
  const pin=machineReference(authorityRoot+'/owner-1660-h-readback.json')
  assert.equal(pin.sha256,inheritedH)
  const witness=read(checked(pin)),grant=read(checked(witness.authority))
  assert(grant.ownerAuthorized&&grant.revision===renewalH&&grant.task===taskId)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    const row=db.prepare('SELECT sha,payload_json FROM work_events WHERE rowid=? AND task_id=?').get(witness.ledger.row,taskId)
    assert.equal(row.sha,witness.ledger.sha)
    assert(JSON.parse(row.payload_json).evidenceReferences.some(x=>x.sha256===witness.authority.sha256&&x.logicalPath===witness.authority.path))
  }finally{db.close()}
  return {pin,grant}
}
function verifyRecordH(file){
  return verifyOnce('signed:'+JSON.stringify(file),()=>validateRecordH(file))
}
function validateRecordH(file){
  const {body,signature}=read(checked(file))
  assert(verifySignature(null,Buffer.from(JSON.stringify(body)),authorityKey(),Buffer.from(signature,'base64')))
  return body
}
// The unallocated residue excludes both holds. A dispatch converts its own reservation.
export function pairedBalances(spent,frozen,reserved,limit){
  const result={}
  for(const [key,total] of Object.entries(limit)){
    const used=spent[key],held=frozen[key]??0,earmarked=reserved[key]??0
    const free=total-used-held-earmarked
    assert([total,used,held,earmarked,free].every(n=>Number.isSafeInteger(n)&&n>=0),'balance '+key)
    result[key]={total,used,held,earmarked,free}
  }
  return result
}
export function timingIncrement(balance,needed){
  const increment={},ceiling={}
  for(const side of ['D','G']){
    const {total,held,free}=balance[side],n=needed[side]
    assert(Number.isSafeInteger(n)&&n>=0&&n<=6&&held===0,'unsettled or excessive timing')
    increment[side]=Math.max(0,n-free)
    ceiling[side]=total+increment[side]
  }
  return {increment,ceiling}
}
export function encodedPeak(sizes,resume=false){
  // Enforced on the encoded file before publication. Keep a full frame buffer,
  // the larger of a checkpoint copy and a sealed phase copy, and two CUDA caches.
  assert.equal(sizes.frame,20709376)
  assert.equal(sizes.checkpoint,32*mib)
  assert.equal(sizes.trace,instanceTraceBytes(objectRequest))
  const encoded=6*mib,checkpoint=sizes.checkpoint
  if(resume){
    // Original sealed prefix stays charged in priorBytes. Only CPU preparation,
    // two new endpoints and one device stage can write under this grant.
    const payload=6*encoded+2*checkpoint+sizes.trace+sizes.other
    const copies=Math.max(checkpoint+8*mib,4*encoded+sizes.trace+sizes.other)
    return Math.ceil((payload+copies+sizes.frame+16*mib)*11/10)+sizes.records+73*mib
  }
  const payload=12*encoded+4*checkpoint+sizes.trace+sizes.other
  const copies=Math.max(checkpoint+8*mib,7*encoded+sizes.trace+sizes.other)
  return Math.ceil((payload+copies+sizes.frame+2*16*mib)*11/10)+sizes.records+73*mib
}
export function checkStageCache(folder){
  return enforceCacheLimit(fs.existsSync(folder)?directoryBytes(folder):0)
}
export function enforceCacheLimit(bytes){
  // CUDA_CACHE_MAXSIZE alone did not cap the driver directory in the signed runs.
  assert(Number.isSafeInteger(bytes)&&bytes>=0&&bytes<=16*mib,'paired CUDA cache exceeded: '+bytes+' > '+16*mib)
  return bytes
}
export function remainingWindowStorage(sizes,retained,limit){
  assert([retained,limit].every(n=>Number.isSafeInteger(n)&&n>=0))
  const writePlan=encodedPeak(sizes)
  const required=retained+writePlan
  assert(Number.isSafeInteger(required))
  return {retained,writePlan,required,limit,shortfall:Math.max(0,required-limit),eligible:required<=limit}
}
export function resourceDelta(limit,spent,frozen,other,need){
  const result={}
  for(const key of ['cpuMs','gpuJobs','outerMs']){
    const args=[limit[key],spent[key],frozen[key]??0,other[key]??0,need[key]]
    assert(args.every(x=>Number.isSafeInteger(x)&&x>=0),key)
    const [authorized,used,held,reserved,demand]=args
    const required=used+held+reserved+demand
    assert(Number.isSafeInteger(required))
    result[key]={authorized,used,held,reserved,demand,add:Math.max(0,required-authorized),total:Math.max(required,authorized)}
  }
  return result
}
function allocationH(account,needed){
  assert(account.cleanup&&!account.timingQualified&&!account.charge.actual.locked)
  assert.deepEqual(account.charge.actual.uncertain,[])
  const {spent,remaining}=account.charge
  const ordinary={...remaining.ordinary,packages:2,cpuMs:300000,gpuJobs:2,outerMs:1800000}
  assert(ordinary.D===194&&ordinary.G===194&&remaining.ordinaryUses===1)
  const charges={...spent,packages:spent.packages-(spent.engineering??0)}
  const hard={packages:10,cpuMs:3000000,gpuJobs:20,outerMs:18000000}
  for(const side of ['D','G']){
    assert.equal(remaining[side],remaining.timing[side]+ordinary[side])
    hard[side]=spent[side]+remaining[side]
  }
  const resources=resourceDelta(account.limits??hard,spent,account.charge.actual.held,ordinary,ordinary)
  for(const [key,row] of Object.entries(resources))hard[key]=row.total
  const before=pairedBalances(charges,account.charge.actual.held,ordinary,hard)
  for(const key of ['cpuMs','gpuJobs','outerMs'])assert(before[key].free>=ordinary[key],'timing conflicts with '+key)
  const delta=timingIncrement(before,needed)
  return {...delta,resources,before,ordinary,needed,after:pairedBalances(charges,account.charge.actual.held,ordinary,{...hard,...delta.ceiling})}
}
// Scope reuse to a single synchronous installation check. Every check
// begins with an empty map. Never cache live resources, owners or clocks.
let verificationPass=null
function inVerificationPass(fn){
  assert(!verificationPass)
  verificationPass=new Map()
  try{return fn()}finally{verificationPass=null}
}
function verifyOnce(key,check){
  if(!verificationPass)return check()
  if(!verificationPass.has(key))verificationPass.set(key,check())
  return verificationPass.get(key)
}
export function timingPrefix(account){
  return verifyOnce('timing:'+sha(JSON.stringify(account)),()=>verifiedPrefix(account))
}
function verifiedPrefix(account){
  assert(account.scope===renewalH+'/settlement'&&account.runId===timingId&&account.cleanup===true)
  assert(executionPattern(timingId,account.executionId)&&!account.timingQualified&&account.engineeringFailure)
  const root=runRoot(account.executionId),end=read(checked(account.terminal))
  assert.equal(account.terminal.path,root+'/terminal.json')
  assert.equal(end.error,'endpoint verification window exceeded')
  assert(end.cleanup&&end.executionState==='failed_closed'&&end.dispatch.last==='not_dispatched')
  assert.deepEqual(end.updates,{D:4,G:4,unknown:[]})
  assert.deepEqual(account.charge.actual.confirmed,{D:4,G:4})
  assert(!account.charge.actual.locked&&!fs.existsSync(root+'/cancel')&&!fs.existsSync(root+'/last'))
  const old=read(checked(account.policy))
  assert.equal(account.policy.path,policyFile(account.executionId))
  assert(old.executionId===account.executionId&&old.runId===timingId&&!old.recovery.prefix)
  assert.deepEqual(old.segments,[2,1])
  assert.deepEqual(account.first,machineReference(root+'/first/sealed.json'))
  const seal=read(account.first.path),first=read(checked(seal.result))
  assert(seal.owned.cleanup&&seal.owned.exitCode===0&&seal.owned.workerPid===first.pid)
  assert.equal(checked(first.ticket),root+'/first/ticket.json')
  assert.deepEqual(read(first.ticket.path).policy,account.policy)
  assert.deepEqual(first.clock,account.clock.clock)
  const proof=read(checked(first.clock))
  clockProof(proof,{phase:'first',runId:timingId,identity:old.clockIdentity,ticket:first.ticket,pid:first.pid,
    wholeMs:read(root+'/first/elapsed.json').chargedMs})
  const commits={}
  for(const arm of ['F','J']){
    const source=account.arms[arm],row=first.arms[arm]
    assert.equal(checked(source.commit),root+'/first/'+arm+'/committed.json')
    const c=read(source.commit.path)
    assert(c.arm===arm&&c.end===12&&c.complete&&c.phase==='first'&&c.runId===timingId)
    assert.deepEqual(c.policy,account.policy)
    assert.deepEqual(c.parent,old.inputs.parentCheckpoint)
    assert.deepEqual(c.checkpoint,source.checkpoint)
    assert.deepEqual(c.checkpoint,row.checkpoint)
    assert.deepEqual(c.state,row.endStates)
    assert.deepEqual(c.metadata,machineReference(root+'/first/'+arm+'/arm.json'))
    assert.equal(checked(c.checkpoint),root+'/first/'+arm+'/research.pt.z')
    commits[arm]=source.commit
  }
  return {executionId:account.executionId,policy:account.policy,first:account.first,commits,clock:first.clock,
    package:machineReference(root+'/package.json'),depth:2,remaining:2}
}
function grantBodyH(source,verification){
  const {pin,grant}=authorityH()
  const extension=machineReference(authorityRoot+'/owner-1661-i-readback.json')
  assert.equal(extension.sha256,'3b9a86e979f3ab170a9cb68375b144f5d3f3397f48a099211f8b9ba5d9ceb53c')
  const target=read(checked(read(checked(extension)).authority))
  assert.deepEqual(target.inherited,pin)
  assert.deepEqual(target.target,{F:97,J:97})
  const account=verifyRecordH(source),test=read(checked(verification))
  assert.equal(account.runId,timingId)
  const failure=read(checked(account.terminal))
  assert.equal(failure.executionState,'failed_closed')
  assert(test.repaired&&test.verified&&test.cause===failure.error&&test.scope===renewalH&&test.protocol==='paired-monotonic-v1')
  assert.deepEqual(test.terminal,account.terminal)
  if(account.arms&&account.elapsedMs>account.allowedMs){
    assert.deepEqual(test.prefix,timingPrefix(account))
    assert.deepEqual(test.needed,{D:2,G:2})
  }else assert.deepEqual(test.needed,{D:6,G:6})
  for(const item of test.checks)assert.equal(read(checked(item)).exit,0)
  assert(test.checks.length>=2)
  if(source.sha256!==grant.previous.sha256){
    assert.equal(account.scope,renewalH+'/settlement')
    assert(account.engineeringFailure&&account.unusableProtocol)
    const older=verifyRecordH(account.authorization)
    assert.equal(older.scope,renewalH+'/increment')
    for(const side of ['D','G'])assert.equal(account.charge.spent[side]+account.charge.remaining[side],older.ceiling[side])
  }else{
    assert.deepEqual(source,grant.previous)
    assert.equal(failure.error,'overlapping or empty interval')
    assert.equal(account.assessment.missing.length,5)
  }
  return {scope:renewalH+'/increment',task:taskId,authority:pin,extension,source,verification,registry:account.registry,
    previousExecution:account.executionId,...allocationH(account,test.needed)}
}
export function commitTimingIncrement(source,verification){
  const body=grantBodyH(source,verification)
  const file=authorityRoot+'/increment-1660-h-'+source.sha256+'.json'
  if(!fs.existsSync(file)){
    assert.deepEqual(machineReference('.runtime/ai-painter/current-execution-registry/current.json'),body.registry)
    assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
    const check=read(checked(verification))
    for(const row of check.programs)checked(row)
    assert(directoryBytes(authorityRoot)+65536<24*mib)
    const signature=signH(null,Buffer.from(JSON.stringify(body)),openPairedSigner(authorityKey())).toString('base64')
    try{publishFileAtomic(file,Buffer.from(JSON.stringify({body,signature})),{exclusive:true})}
    catch(error){if(!fs.existsSync(file))throw error}
  }
  const pin=machineReference(file)
  assert.deepEqual(verifyRecordH(pin),body)
  return pin
}
export function readTimingIncrement(pin){
  return verifyOnce('increment:'+JSON.stringify(pin),()=>checkedIncrement(pin))
}
function checkedIncrement(pin){
  const body=verifyRecordH(pin)
  assert.equal(pin.path,authorityRoot+'/increment-1660-h-'+body.source.sha256+'.json')
  assert.deepEqual(body,grantBodyH(body.source,body.verification))
  return body
}
// One chronological schedule for the remaining ordinary study. Reserve the
// entire cost of the legal windows, never the same window a second time.
export function ordinaryEnvelope(stages,depth){
  assert(Number.isInteger(depth)&&depth>=0&&depth<=97)
  assert(Array.isArray(stages)&&stages.every(n=>Number.isSafeInteger(n)&&n>0))
  assert.equal(stages.reduce((a,b)=>a+b,depth),97)
  const windows=Math.ceil(stages.length/2)
  return {cpuMs:windows*300000,outerMs:windows*1800000,gpuJobs:stages.length}
}
// A failed runner cannot certify itself. Cross-check the post-release native
// receipt, the staged acknowledgement, and both arms before adjudicating a hold.
// A settlement is only published after terminal registration and cleanup.
// Use independent runner wall receipts. GPU stages are included in the
// external window and excluded from the managed CPU clock.
// An interrupted second stage has two independent facts: the last admitted
// state and every actual optimizer step. Never treat a staged file as a commit.
export function repairAllowance(limits,spent,held,depth,lost){
  const change={},ceiling={}
  for(const key of ['D','G']){
    const need=194-depth.F-depth.J
    const used=spent[key],blocked=held[key]??0
    assert([need,limits[key],used,blocked,lost[key]].every(t=>Number.isSafeInteger(t)&&t>=0))
    assert.equal(blocked,0,'unresolved update consumption')
    assert(used<=limits[key])
    change[key]=Math.max(0,need-(limits[key]-used))
    assert(change[key]<=lost[key],'unsupported update increase')
    ceiling[key]=limits[key]+change[key]
  }
  return {change,ceiling}
}

function inheritedCommit(account,arm){
  const row=account.arms.find(x=>x.arm===arm)
  return account.partial?row.first:row.last
}

export function settleInterruptedSecond(key,report){
  const registry=machineReference('.runtime/ai-painter/current-execution-registry/current.json')
  const entry=read(registry.path)
  assert(executionPattern(pairedId,key)&&entry.packageId===key&&entry.executionState==='failed_closed'&&!entry.activeExecution)
  const root=runRoot(key),last=root+'/last',terminal=machineReference(root+'/terminal.json')
  assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json')&&!fs.existsSync(root+'/cancel'))
  assert.deepEqual(entry.terminalEvidence,{path:terminal.path,sha256:terminal.sha256,status:'failed_closed'})
  const end=read(terminal.path)
  assert.equal(end.error,'heartbeat_integrity_failure')
  assert.deepEqual(end.dispatch,{first:'dispatched','review-first':'dispatched',last:'unknown','review-last':'not_dispatched'})
  const policy=machineReference(policyFile(key)),b=read(policy.path)
  assert.deepEqual(recoveryPolicies(pairedId).policy,policy)
  const admission=machineAdmission(b),claim=machineReference(root+'/controller-started.json')
  assert.deepEqual(read(claim.path).admission,admission)
  const authorization=b.inputs.ordinaryEnvelope,envelope=readOrdinaryEnvelope(authorization).body
  const previous=b.recovery.balance
  assert.deepEqual(envelope.source,previous)
  const [firstCount,secondCount]=b.segments
  const firstEnd=10+envelope.depth.F+firstCount,finalEnd=firstEnd+secondCount
  const stats=read(checked(report))
  assert.deepEqual(stats.terminal,terminal)
  assert.equal(stats.executionId,key)
  for(const phase of ['cpu','reload','first','review-first']){
    const seal=read(root+'/'+phase+'/sealed.json')
    assert(seal.owned.cleanup&&seal.owned.exited&&seal.owned.exitCode===0)
  }
  const depth={F:firstEnd-10,J:firstEnd-10}
  const arms=['F','J'].map(arm=>{
    const first=machineReference(root+'/first/'+arm+'/committed.json'),c=read(first.path),meta=read(checked(c.metadata))
    assert(c.complete&&c.arm===arm&&c.end===firstEnd&&c.start===10+envelope.depth[arm]&&c.phase==='first')
    assert.deepEqual(c.policy,policy)
    assert.deepEqual(c.parent,b.recovery.commits[arm].checkpoint)
    assert.deepEqual(meta.initial,b.recovery.commits[arm].state)
    assert(meta.checkedReload&&stats.results[arm+firstEnd])
    assert.deepEqual(c.state,meta.endStates)
    assert.deepEqual(c.checkpoint,machineReference(root+'/first/'+arm+'/research.pt.z'))
    assert.equal(end.byArm[arm].end,firstEnd)
    assert(!fs.existsSync(last+'/'+arm+'/committed.json'))
    return {arm,first,depth:depth[arm],continued:true}
  })
  const owner=read(last+'/error.json').receipt
  assert(confirmedResearchCleanup(owner)&&owner.proof.killOnJobClose&&owner.proof.exitCode!==0)
  assert.equal(owner.firstStop.reason,end.error)
  assert.equal(owner.proof.stopReason,end.error)
  assert(!owner.proof.cleanupError&&owner.initialization.bindingBase64===owner.proof.bindingBase64)
  assert.deepEqual(read(owner.guard.terminalEvidence).proof,owner.proof)
  const ticket=machineReference(last+'/ticket.json'),t=read(ticket.path)
  assert.deepEqual(t.policy,policy)
  assert.deepEqual(t.admission,admission)
  assert.deepEqual(t.claim,claim)
  assert.equal(t.outputNonce,read(root+'/reservation.json').nonce)
  assert.match(t.outputNonce,/^[0-9a-f-]{36}$/)
  const staged=root+'/_incoming-'+t.outputNonce+'/last',ack=read(staged+'/accepted.json')
  assert.deepEqual(ack.ticket,ticket)
  assert.deepEqual(ack.dispatch,machineReference(last+'/dispatch-intent.json'))
  assert.equal(ack.pid,owner.proof.rootPid)
  const fail=read(last+'/F/commit-failed.json')
  assert.deepEqual(fail.ticket,ticket)
  assert.equal(fail.error,'checkpoint cancelled or late')
  const rejected=read(last+'/F/arm.json')
  assert.deepEqual(rejected.checkpoint,machineReference(last+'/F/research.pt.z'))
  assert.deepEqual(rejected.prior,read(arms[0].first.path).checkpoint)
  assert.equal(rejected.end,finalEnd)
  const proofs=[]
  for(const arm of ['F','J']){
    const area=staged+'/'+arm
    const rows=fs.readdirSync(area).filter(x=>/-(intent|confirmed)\.json$/.test(x))
    const authoritative=last+'/'+arm
    assert.deepEqual(read(area+'/started.json').ticket,ticket)
    if(arm==='J'){
      assert.equal(rows.length,0)
      assert(!fs.existsSync(authoritative)&&!fs.existsSync(area+'/progress.json'))
      assert.equal(read(area+'/restored.json').step,firstEnd)
      continue
    }
    assert.equal(rows.length,4*secondCount)
    assert.equal(fs.readdirSync(authoritative).filter(x=>x.startsWith('applied-')).length,2*secondCount)
    for(let step=firstEnd+1;step<=finalEnd;step++)for(const k of ['D','G']){
      const name=step+'-'+k
      const intent=machineReference(area+'/'+name+'-intent.json'),confirmed=machineReference(area+'/'+name+'-confirmed.json')
      const applied=machineReference(authoritative+'/applied-'+name+'.json')
      const actual=read(confirmed.path),command=read(intent.path),record=read(applied.path)
      for(const v of [command,actual,record])assert(v.step===step&&v.key===k&&v.pid===ack.pid)
      assert.deepEqual(command.ticket,ticket)
      assert.deepEqual(record.ticket,ticket)
      assert.equal(record.proof,confirmed.sha256)
      assert.equal(record.arm,arm)
      // The worker signs the controller destination, before transfer. Bind the
      // physical staged file by the same exact digest and byte length.
      assert.deepEqual(actual.intent,{...intent,path:authoritative+'/'+name+'-intent.json'})
      assert(!fs.existsSync(actual.intent.path))
      assert.deepEqual(actual.completed,{D:step,G:k==='D'?step-1:step})
      proofs.push([intent.sha256,confirmed.sha256,applied.sha256])
    }
  }
  const updates={D:2*firstCount+secondCount,G:2*firstCount+secondCount,unknown:[]}
  const actual=chargedUpdates(updates,b.budget)
  assert.deepEqual(end.charge.confirmed,actual.confirmed)
  assert.deepEqual(end.updates,{D:firstCount*2,G:firstCount*2,unknown:[]})
  const lost={D:secondCount,G:secondCount}
  const cpu=machineReference(authorityRoot+'/cpu-k-'+key+'.json'),gpu=machineReference(authorityRoot+'/gpu-k-'+key+'.json')
  const job=read(gpu.path),pre=read(cpu.path)
  for(const r of [pre,job]){assert.deepEqual(r.policy,policy);assert.equal(r.executionId,key);assert(!r.guard)}
  assert(job.accepted&&job.exit!==0&&!pre.accepted&&pre.exit===0)
  assert.deepEqual(job.registry,registry)
  const phaseMs=['first','last'].map(phase=>read(root+'/'+phase+'/elapsed.json').chargedMs)
  const cpuMs=read(checked(b.inputs.deploymentCharge)).cpuMs-envelope.charge.cpuMs+pre.elapsedMs+job.elapsedMs-phaseMs[0]-phaseMs[1]
  const use={D:updates.D,G:updates.G,packages:b.recovery.consumption.packages,engineering:b.recovery.consumption.engineering,
    gpuJobs:2,outerMs:job.elapsedMs,cpuMs}
  const spent={...envelope.charge},limits={...envelope.ceiling},holds={},other={}
  for(const [k,v] of Object.entries(use)){assert(Number.isSafeInteger(v)&&v>=0);spent[k]+=v}
  for(const [k,r] of Object.entries(envelope.resources)){limits[k]=r.total;holds[k]=r.held;other[k]=r.reserved}
  const pending=97-depth.F
  const next=[...envelope.stages.slice(2),secondCount]
  if(next.length%2===1){
    const count=next.pop()
    assert(count>=4)
    next.push(Math.floor(count/2),Math.ceil(count/2))
  }
  const reserve=resourceDelta(limits,spent,holds,other,ordinaryEnvelope(next,depth.F))
  const remaining={ordinaryUses:0,ordinaryOnly:envelope.packages,timing:{D:0,G:0},F:pending,J:pending}
  for(const k of Object.keys(limits))remaining[k]=limits[k]-spent[k]-(holds[k]??0)-(other[k]??0)
  const claimLoss=repairAllowance(limits,spent,holds,depth,lost)
  const charge={new:use,spent,actual,reserve,remaining}
  const body={scope:renewalH+'/settlement',runId:pairedId,executionId:key,program:b.programDigest,task:taskId,head:job.head,
    registry,terminal,policy,admission,authorization,previous,partial:true,complete:false,cleanup:true,receiptCount:proofs.length,
    sequenceDigest:sha(JSON.stringify(proofs)),lost,claimLoss,lossArm:'F',uncorrected:end.charge,updates,arms,charge,limits,
    depth,next,phaseMs,receipts:[report,cpu,gpu,ticket,...[last+'/error.json',last+'/F/commit-failed.json',staged+'/accepted.json'].map(machineReference)],
    common:stats.common,storage:stats.storage,storageConformant:stats.storageConformant,results:stats.results,formalTraining:false,publish:false}
  ordinaryRemainder(body,end)
  return publishManaged(authorityRoot+'/settled-1661-i-'+key+'.json',body,b.storageContract.records)
}

// Keep the original failed terminal and its deadline. This separate,
// zero-update controller operation may only admit already committed states
// whose independent endpoint review had reached trusted storage in time.
export function reserveReviewAdjudication(key,checks){
  assert(executionPattern(pairedId,key))
  const root=runRoot(key),policy=machineReference(policyFile(key)),b=read(policy.path)
  const registry=machineReference('.runtime/ai-painter/current-execution-registry/current.json')
  const entry=read(registry.path),terminal=machineReference(root+'/terminal.json'),end=read(terminal.path)
  assert(entry.packageId===key&&entry.executionState==='failed_closed'&&!entry.activeExecution)
  assert.equal(terminal.sha256,entry.packageSha256)
  assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
  assert(end.cleanup&&!end.charge.locked&&end.charge.uncertain.length===0)
  assert.deepEqual(end.updates,{D:b.budget,G:b.budget,unknown:[]})
  assert(end.error==='late or cancelled, no seal'&&end.dispatch['review-last']==='dispatched')
  const envelope=readOrdinaryEnvelope(b.inputs.ordinaryEnvelope).body
  const receipts=['cpu-k-','gpu-k-'].map(t=>machineReference(authorityRoot+'/'+t+key+'.json'))
  const [cpu,gpu]=receipts.map(t=>read(t.path))
  assert.deepEqual(gpu.registry,registry)
  assert(!cpu.guard&&!gpu.guard&&gpu.accepted&&gpu.exit!==0&&cpu.exit===0)
  for(const row of [cpu,gpu])assert.deepEqual(row.policy,policy)
  const spent=read(checked(b.inputs.deploymentCharge)).cpuMs+cpu.elapsedMs+gpu.elapsedMs-
    read(root+'/first/elapsed.json').chargedMs-read(root+'/last/elapsed.json').chargedMs
  const schedule=ordinaryEnvelope(envelope.stages.slice(2),envelope.depth.F+b.pairsPerArm)
  const old=envelope.resources.cpuMs
  const need=schedule.cpuMs+spent+old.held+old.reserved+b.reviewMs
  const add=Math.max(0,need-old.total)
  const body={task:taskId,scope:storageK+'/review-reserve',key,policy,registry,terminal,receipts,checks,
    deadline:b.reviewMs,updates:0,spent,prior:old.total,held:old.held,planned:schedule.cpuMs,add,total:old.total+add}
  assert.equal(b.reviewMs,22000)
  for(const pin of checks)assert.equal(read(checked(pin)).exit,0)
  assert(checks.length>=2)
  return publishManaged(authorityRoot+'/review-reserve-k-'+key+'.json',body,b.storageContract.records)
}

export function adjudicateReceivedReview(pin){
  const begun=performance.now(),grant=verifyRecordH(pin),key=grant.key,root=runRoot(key)
  assert.equal(grant.scope,storageK+'/review-reserve')
  assert.deepEqual(grant.registry,machineReference('.runtime/ai-painter/current-execution-registry/current.json'))
  assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
  const policy=machineReference(policyFile(key)),b=read(checked(grant.policy))
  assert.deepEqual(grant.policy,policy)
  const file=authorityRoot+'/review-resolution-k-'+key+'.json'
  if(fs.existsSync(file)){
    const record=machineReference(file)
    assert.deepEqual(verifyRecordH(record).authority,pin)
    return record
  }
  const folder=root+'/review-last/',stage=root+'/last/'
  assert(!fs.existsSync(folder+'sealed.json')&&!fs.existsSync(root+'/cancel')&&!fs.existsSync(folder+'cancel'))
  const seal=machineReference(stage+'sealed.json'),sealed=read(seal.path)
  const source=read(checked(sealed.result))
  assert(sealed.owned.cleanup&&sealed.owned.exitCode===0&&source.pid===sealed.owned.workerPid)
  const refs=['ticket','accepted','received','result','ownership','elapsed'].map(k=>machineReference(folder+k+'.json'))
  const [ticket,accepted,receipt,result,owner,elapsed]=refs.map(k=>read(k.path))
  const proof=owner.ownedReceipt
  assert(confirmedResearchCleanup(proof)&&proof.proof.exitCode===0&&!proof.firstStop&&!proof.termination)
  assert.equal(dispatchState(root+'/review-last'),'dispatched')
  assert.equal(dispatchState(root+'/last'),'dispatched')
  assert.deepEqual(result.ticket,refs[0])
  assert.deepEqual(ticket.policy,policy)
  assert.deepEqual(result.source,seal)
  assert.deepEqual(ticket.previous,seal)
  assert.equal(ticket.executionId,key)
  assert.equal(source.runId,pairedId)
  assert.deepEqual(read(checked(source.ticket)).policy,policy)
  assert.equal(result.runId,pairedId)
  assert(result.pid===proof.proof.rootPid&&result.pid===accepted.pid&&result.pid!==source.pid)
  assert(result.phase==='review-last'&&result.status==='research_endpoint_verified'&&result.executionState==='completed')
  assert(result.checkedReload&&result.optimizerUpdates===0&&result.cuda===false)
  const manifest=[refs[1],refs[3]].map(x=>[path.basename(x.path),x.bytes,x.sha256])
  assert.equal(sha(JSON.stringify(manifest)),receipt.sha256)
  assert.equal(receipt.sha256,owner.stdout.trim())
  assert(receipt.files===2&&receipt.pid===result.pid&&receipt.phase===result.phase)
  assert(elapsed.chargedMs>0&&elapsed.chargedMs<=b.reviewMs)
  assert(Date.parse(result.finished.at)<=Date.parse(ticket.deadlineUtc))
  for(const item of refs)assert(fs.statSync(item.path).mtimeMs<=Date.parse(ticket.deadlineUtc))
  assert.deepEqual(Object.keys(result.arms).sort(),['F','J'])
  for(const arm of ['F','J']){
    const c=read(stage+arm+'/committed.json')
    assert(c.complete&&c.arm===arm&&c.phase==='last'&&c.runId===pairedId)
    assert.deepEqual(c.policy,policy)
    assert.deepEqual(c.checkpoint,result.arms[arm].checkpoint)
    assert.deepEqual(c.state,result.arms[arm].state)
    verifyReviewedArm(root,b,'last',arm,source.arms[arm],result.arms[arm])
  }
  const chargedMs=Math.ceil(performance.now()-begun)
  assert(chargedMs>0&&chargedMs<grant.deadline)
  const decision=publishManaged(file,{task:taskId,scope:storageK+'/review-resolution',authority:pin,seal,refs,
    key,chargedMs,received:receipt.sha256,updates:0,originalStatus:'failed_closed',endpointsVerified:true},b.storageContract.records)
  assert(performance.now()-begun<=grant.deadline)
  return decision
}

export function settleOrdinaryWindow(key,report,resolution){
  assert(executionPattern(pairedId,key))
  const registry=machineReference('.runtime/ai-painter/current-execution-registry/current.json')
  const entry=read(registry.path),root=runRoot(key)
  assert(!entry.activeExecution&&entry.packageId===key&&entry.executionState===(resolution?'failed_closed':'completed'))
  assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
  const terminal=machineReference(root+'/terminal.json')
  const end=resolution?read(terminal.path):verifyCompletedTerminal(entry.terminalEvidence,terminal)
  const ruling=resolution&&verifyRecordH(resolution),reserveReview=ruling&&verifyRecordH(ruling.authority)
  if(ruling){
    assert.equal(ruling.scope,storageK+'/review-resolution')
    assert.equal(ruling.key,key)
    assert.equal(reserveReview.key,key)
    assert.deepEqual(reserveReview.registry,registry)
    assert.deepEqual(reserveReview.terminal,terminal)
    assert.equal(entry.packageSha256,terminal.sha256)
    assert(ruling.endpointsVerified&&ruling.chargedMs<=reserveReview.deadline&&end.cleanup)
    for(const pin of ruling.refs)assert.deepEqual(pin,machineReference(pin.path))
  }
  const policy=machineReference(policyFile(key)),b=read(policy.path)
  assert.deepEqual(recoveryPolicies(pairedId).policy,policy)
  const admission=machineAdmission(b)
  assert.deepEqual(admission,read(root+'/controller-started.json').admission)
  const authorization=b.inputs.ordinaryEnvelope,previous=b.recovery.balance
  const envelope=readOrdinaryEnvelope(authorization).body
  assert.deepEqual(envelope.source,previous)
  const phases=['first','last']
  const phaseMs=phases.map(k=>read(root+'/'+k+'/elapsed.json').chargedMs)
  const reviews=phases.map(k=>ruling&&k==='last'?null:read(root+'/review-'+k+'/charge.json').chargedMs)
  for(const step of ['cpu','reload','first','review-first','last','review-last']){
    if(ruling&&step==='review-last')continue
    const owner=read(root+'/'+step+'/sealed.json').owned
    assert(owner.exited&&owner.cleanup&&owner.exitCode===0)
  }
  const cpu=machineReference(authorityRoot+'/cpu-k-'+key+'.json'),gpu=machineReference(authorityRoot+'/gpu-k-'+key+'.json')
  const receipts=[b.inputs.deploymentCharge,cpu,gpu,report],billing=read(checked(gpu)),pre=read(checked(cpu))
  for(const log of [billing,pre]){
    assert.deepEqual(log.policy,policy)
    assert(log.executionId===key&&log.exit===(ruling&&log===billing?1:0)&&!log.guard&&log.program===b.programDigest)
  }
  assert(billing.accepted&&!pre.accepted&&billing.elapsedMs>=end.elapsedMs)
  assert(pre.elapsedMs>=read(root+'/preparation-time.json').elapsedMs)
  assert.deepEqual(billing.registry,registry)
  const stats=read(checked(report))
  assert.equal(stats.executionId,key)
  assert.deepEqual(stats.terminal,terminal)
  const limits={...envelope.ceiling}
  const holds={},other={}
  for(const [name,row] of Object.entries(envelope.resources)){
    limits[name]=row.total
    holds[name]=row.held
    other[name]=row.reserved
  }
  const spent={...envelope.charge}
  const spentCpu=read(checked(b.inputs.deploymentCharge)).cpuMs
  const cpuMs=spentCpu-spent.cpuMs+pre.elapsedMs+billing.elapsedMs-phaseMs[0]-phaseMs[1]
  if(ruling){
    assert.equal(spent.cpuMs+cpuMs,reserveReview.spent)
    limits.cpuMs=reserveReview.total
    receipts.push(resolution,ruling.authority)
  }
  const use={cpuMs:cpuMs+(ruling?.chargedMs??0),outerMs:billing.elapsedMs,gpuJobs:2,packages:b.recovery.consumption.packages,
    engineering:b.recovery.consumption.engineering,D:end.updates.D,G:end.updates.G}
  for(const [k,v] of Object.entries(use)){
    assert(Number.isSafeInteger(v)&&v>=0)
    spent[k]+=v
  }
  assert.deepEqual(end.updates,{D:b.budget,G:b.budget,unknown:[]})
  const next=envelope.stages.slice(2)
  const depth={},remaining={ordinaryUses:0,ordinaryOnly:envelope.packages,timing:{D:0,G:0}}
  const arms=['F','J'].map(arm=>{
    let from=b.recovery.commits[arm],step=from.end
    const row={arm}
    for(const [i,phase] of phases.entries()){
      const pin=machineReference(root+'/'+phase+'/'+arm+'/committed.json'),commit=read(pin.path)
      assert(commit.arm===arm&&commit.phase===phase&&commit.complete&&commit.runId===pairedId)
      assert.deepEqual(commit.policy,policy)
      assert.deepEqual(commit.parent,from.checkpoint)
      assert.equal(commit.start,step)
      step+=b.segments[i]
      assert.equal(commit.end,step)
      assert.deepEqual(commit.checkpoint,machineReference(root+'/'+phase+'/'+arm+'/research.pt.z'))
      const state=read(checked(commit.metadata))
      assert.deepEqual(state.initial,from.state)
      assert.deepEqual(state.prior,from.checkpoint)
      assert.deepEqual(state.endStates,commit.state)
      assert(state.checkedReload&&state.counts.generator===step&&state.counts.discriminator===step)
      assert(stats.results[arm+step])
      row[phase]=pin
      from=commit
    }
    depth[arm]=step-10
    remaining[arm]=97-depth[arm]
    return {...row,depth:depth[arm],continued:true}
  })
  for(const k of Object.keys(limits)){
    remaining[k]=limits[k]-spent[k]-(holds[k]??0)-(other[k]??0)
    assert(remaining[k]>=0,'settlement overrun '+k)
  }
  const reserve=resourceDelta(limits,spent,holds,other,ordinaryEnvelope(next,depth.F))
  const charge={new:use,spent,remaining,actual:end.charge,reserve}
  const settlement={...(resolution?{resolution}:{}),task:taskId,scope:renewalH+'/settlement',runId:pairedId,executionId:key,head:billing.head,
    registry,terminal,program:b.programDigest,policy,admission,authorization,previous,cleanup:true,updates:end.updates,
    charge,limits,cpuMs:spent.cpuMs,arms,depth,next,phaseMs,reviews,receipts,results:stats.results,
    common:stats.common,storage:stats.storage,storageConformant:stats.storageConformant,
    protocolTimingComplete:true,complete:depth.F===97&&depth.J===97,formalTraining:false,publish:false}
  ordinaryRemainder(settlement,end)
  return publishManaged(authorityRoot+'/settled-1661-i-'+key+'.json',settlement,b.storageContract.records)
}

function verifiedInterruption(pin,source){
  const note=verifyRecordH(pin)
  assert.equal(note.scope,storageK+'/engineering-settlement')
  assert.deepEqual(note.source,source)
  assert.equal(note.task,taskId)
  assert(note.cleanup&&!note.charge.actual.locked&&note.charge.actual.uncertain.length===0)
  assert.deepEqual(note.terminal,machineReference(runRoot(note.executionId)+'/terminal.json'))
  assert.equal(read(checked(note.terminal)).executionState,'failed_closed')
  assert.deepEqual(note.admission,machineReference(approvalFile(read(checked(note.policy)))))
  for(const item of note.receipts)checked(item)
  return note
}

export function reconcileUnstartedWindow(b,status,owner,failure){
  assert.equal(status.executionState,'failed_closed')
  assert.equal(status.runId,pairedId)
  assert.equal(status.dispatch.first,'unknown')
  for(const step of ['review-first','last','review-last'])assert.equal(status.dispatch[step],'not_dispatched')
  assert.deepEqual(status.updates,{D:0,G:0,unknown:[]})
  assert.deepEqual(status.charge,chargedUpdates(status.updates,b.budget,true))
  assert(confirmedResearchCleanup(owner)&&owner.ownerClosed&&owner.liveOwnerCleanupConfirmed)
  assert(owner.cleanupConfirmed&&owner.guardReleaseConfirmed&&owner.guard.state==='released_after_confirmed_cleanup')
  assert(!owner.protocolError&&!owner.ownerError&&!owner.updateObserved&&!owner.firstStop&&!owner.termination)
  const {proof,initialization:init}=owner
  assert(init.assigned&&init.jobCreated&&init.childCreated&&init.rootPid===proof.rootPid&&init.ownerPid===proof.ownerPid)
  assert(init.bindingBase64===proof.bindingBase64&&proof.assignedBeforeResume&&proof.killOnJobClose)
  assert(proof.exitCode!==0&&proof.activeProcessesAfterCleanup===0&&!proof.cleanupError&&!proof.observationError)
  assert.equal(failure.phase,'first')
  assert.equal(failure.message,'native_stage0_formal/inconsistent parent')
  const origin=10+b.recovery.window.depth
  assert.deepEqual(failure.counts,{D:origin,G:origin})
  assert.deepEqual(failure.completedInMemory,failure.counts)
  for(const arm of ['F','J']){
    assert.deepEqual(failure.updates[arm],{startDepth:origin,confirmed:{D:0,G:0},depth:failure.counts,intents:{D:0,G:0},unknown:[]})
    assert.deepEqual(failure.callsByArm[arm],{entrance:{D:3,G:27,native:34}})
  }
  return chargedUpdates(status.updates,b.budget,false)
}

export function closeInterruptedWindow(key){
  assert(executionPattern(pairedId,key))
  const folder=runRoot(key),root=folder+'/first'
  const registry=machineReference('.runtime/ai-painter/current-execution-registry/current.json')
  const entry=read(registry.path)
  assert(entry.packageId===key&&entry.executionState==='failed_closed'&&!entry.activeExecution)
  assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json')&&!fs.existsSync(folder+'/cancel'))
  const policy=machineReference(policyFile(key)),b=read(policy.path)
  assert.equal(b.executionId,key)
  assert.deepEqual(recoveryPolicies(pairedId).policy,policy)
  const source=b.recovery.balance,prior=verifyRecordH(source)
  const admission=machineAdmission(b),start=read(folder+'/controller-started.json')
  assert.deepEqual(start.admission,admission)
  assert.equal(start.previous,prior.registry.sha256)
  const terminal=machineReference(folder+'/terminal.json'),end=read(terminal.path)
  assert.equal(terminal.sha256,entry.packageSha256)
  assert.deepEqual(entry.terminalEvidence,{path:terminal.path,sha256:terminal.sha256,status:'failed_closed'})
  const ticket=machineReference(root+'/ticket.json'),intent=machineReference(root+'/dispatch-intent.json')
  const request=read(ticket.path)
  assert.deepEqual(request.policy,policy)
  assert.deepEqual(request.admission,admission)
  assert.equal(request.ownerRunnerPid,start.processId)
  assert.equal(request.executionId,key)
  assert.deepEqual(request.claim,machineReference(folder+'/controller-started.json'))
  assert.deepEqual(read(intent.path).ticket,ticket)
  const nonce=read(folder+'/reservation.json').nonce
  assert.equal(nonce,request.outputNonce)
  assert.match(nonce,/^[0-9a-f-]{36}$/)
  const incoming=folder+'/_incoming-'+nonce+'/first'
  const accepted=read(incoming+'/accepted.json')
  assert.deepEqual(accepted.dispatch,intent)
  assert.deepEqual(accepted.ticket,ticket)
  const {receipt:owner,stderr}=read(root+'/error.json')
  const guard=owner.guard
  const location='.runtime/ai-painter/owned-worker-guards/'+guard.identity
  assert.match(guard.identity,/^[0-9a-f-]{36}$/)
  assert.equal(guard.terminalEvidence,path.resolve(location+'-terminal.json'))
  const preRelease=read(guard.terminalEvidence)
  assert.deepEqual(preRelease.proof,owner.proof)
  assert.equal(preRelease.guard.identity,guard.identity)
  assert.equal(read(location+'-started.json').runnerPid,start.processId)
  assert.equal(accepted.pid,owner.proof.rootPid)
  const failure=read(incoming+'/failure.json')
  assert(stderr.includes(failure.message)&&failure.trace.includes('inconsistent parent'))
  const actual=reconcileUnstartedWindow(b,end,owner,failure)
  const signatures=[]
  for(const arm of ['F','J']){
    const path=incoming+'/'+arm
    assert.deepEqual(read(path+'/started.json').ticket,ticket)
    assert.equal(read(path+'/probe.json').optimizerUpdates,0)
    for(const base of [path,root+'/'+arm]){
      if(fs.existsSync(base))assert(!fs.readdirSync(base).some(x=>/intent|progress|heartbeat|step-|committed|research\.pt|arm\.json/.test(x)))
    }
    const seal=read(checked(b.recovery.commits[arm].commit))
    const state=read(checked(seal.metadata))
    assert.deepEqual(state.parent,read(path+'/probe.json').parent)
    assert.deepEqual(seal.state,b.recovery.commits[arm].state)
    assert.deepEqual(seal.checkpoint,machineReference(seal.checkpoint.path))
    signatures.push(state.after)
  }
  assert.notDeepEqual(signatures[0],signatures[1])
  const cpu=machineReference(authorityRoot+'/cpu-k-'+key+'.json'),gpu=machineReference(authorityRoot+'/gpu-k-'+key+'.json')
  const prep=read(cpu.path),job=read(gpu.path),outerMs=job.elapsedMs
  assert.deepEqual(job.policy,policy)
  assert.equal(job.executionId,key)
  assert(!job.guard&&job.accepted&&job.exit!==0)
  assert.equal(prep.executionId,key)
  assert.equal(prep.exit,0)
  assert.deepEqual(prep.prepare,machineReference(folder+'/preparation-time.json'))
  assert(prep.elapsedMs>=read(prep.prepare.path).elapsedMs)
  const stage=read(root+'/elapsed.json').chargedMs
  assert(stage>0&&outerMs>=stage&&outerMs<=1800000)
  const chargeCpu=read(checked(b.inputs.deploymentCharge)).cpuMs-prior.charge.spent.cpuMs+prep.elapsedMs+outerMs-stage
  assert(chargeCpu>0&&Number.isSafeInteger(prep.heldMs)&&prep.heldMs>=0)
  const add={D:0,G:0,...b.recovery.consumption,gpuJobs:1,cpuMs:chargeCpu,outerMs}
  const spent=Object.fromEntries(Object.entries(prior.charge.spent).map(([k,v])=>[k,v+add[k]]))
  const held={cpuMs:prep.heldMs}
  const demand=ordinaryEnvelope(prior.next,prior.depth.F)
  const reserve=resourceDelta(prior.limits,spent,held,{},demand)
  const notes={task:taskId,scope:storageK+'/engineering-settlement',source,registry,policy,admission,
    executionId:key,runId:pairedId,program:b.programDigest,terminal,cleanup:true,preReleaseOnly:true,
    reason:failure.message,correctedDispatch:'first',adjudication:'post-release receipt plus staged acknowledgement, both arms zero',
    charge:{actual,new:add,spent,held,reserve},depth:prior.depth,unspent:end.charge.held,receipts:[
      cpu,gpu,b.inputs.deploymentCharge,ticket,intent,...[root+'/error.json',location+'-terminal.json',
        incoming+'/accepted.json',incoming+'/failure.json',root+'/elapsed.json'].map(machineReference)]}
  return publishManaged(authorityRoot+'/settled-k-'+key+'.json',notes,b.storageContract.records)
}

function ordinaryDemand(source,stages,interruption){
  const initial=verifyRecordH(source)
  const current=initial.runId===pairedId
  let settled=initial
  const seen=new Set()
  while(settled.runId===pairedId){
    assert(settled.task===taskId&&!seen.has(settled.executionId))
    seen.add(settled.executionId)
    ordinaryRemainder(settled,read(checked(settled.terminal)))
    settled=verifyRecordH(settled.previous)
  }
  assert(settled.scope===renewalH+'/settlement'&&settled.runId===timingId&&settled.cleanup&&settled.timingQualified)
  assert.deepEqual(settled.protocol,{D:6,G:6,unknown:[]})
  const terminal=read(checked(settled.terminal))
  assert(terminal.cleanup&&terminal.executionState==='completed'&&!terminal.charge.locked)
  assert.deepEqual(terminal.protocol,settled.protocol)
  const grant=readTimingIncrement(settled.authorization)
  const prior=verifyRecordH(grant.source)
  assert.deepEqual(settled.prefix,timingPrefix(prior))
  assert.deepEqual(terminal.updates,{D:2,G:2,unknown:[]})
  const clocks=[prior,settled],data=clocks.map((run,i)=>{
    const phase=i?'last':'first',folder=runRoot(run.executionId)+'/'+phase+'/'
    const result=read(folder+'result.json'),proof=read(checked(result.clock))
    const identity=read(checked(run.policy)).clockIdentity
    assert.deepEqual(run.clock.clock,result.clock)
    const context={runId:timingId,phase,identity,ticket:result.ticket,pid:result.pid,wholeMs:read(folder+'elapsed.json').chargedMs}
    return {proof,context,...clockProof(proof,context)}
  })
  const extra=read(checked(read(checked(settled.policy)).inputs.budgetAudit)).continuation
  const bound=data.map(x=>({
    sourceId:timingId,targetId:pairedId,identity:x.context.identity,
    branches:['compression-fallback','same-layout','same-path','worst-content'],
    evidence:clocks.map(v=>v.clock.clock),method:'observed component maxima, 110% schedule, supervised cancellation',
    fixedMs:Math.max(...data.map(v=>v.uncoveredMs)),expansionMs:extra.expandedMs+extra.gapMs,
    ceilings:Object.fromEntries(Object.keys(x.samples).map(k=>{
      const values=data.map(d=>Math.max(0,...d.samples[k]??[]))
      const upperMs=Math.max(...values)
      return [k,{upperMs,basis:clocks[values.indexOf(upperMs)].clock.clock.sha256}]
    }))
  }))
  const depth=current?initial.depth.F:0
  const demand=ordinaryEnvelope(stages,depth)
  assert.equal(stages.length%2,0)
  const forecasts=[]
  for(let i=0;i<stages.length;i+=2){
    const pair=stages.slice(i,i+2)
    const rows=data.map((x,j)=>projectPairedClock(x.proof,x.context,bound[j],pair))
    forecasts.push(rows.map(({targetBudgetMs,withMargin})=>({targetBudgetMs,withMargin})))
  }
  const {spent,actual,remaining}=settled.charge
  assert(!actual.locked&&actual.uncertain.length===0&&remaining.ordinaryUses===1)
  assert.deepEqual(remaining.ordinary,{D:194,G:194})
  const authorized=Object.fromEntries(Object.entries(grant.resources).map(([k,v])=>[k,v.total]))
  const failed=interruption&&verifiedInterruption(interruption,source)
  const consumed=failed?.charge.spent??initial.charge.spent
  const resources=failed?resourceDelta(initial.limits,consumed,failed.charge.held,{},demand):
    current?resourceDelta(initial.limits,initial.charge.spent,
    Object.fromEntries(Object.entries(initial.charge.reserve).map(([k,x])=>[k,x.held])),
    Object.fromEntries(Object.entries(initial.charge.reserve).map(([k,x])=>[k,x.reserved])),demand):
    resourceDelta(authorized,spent,actual.held,{},demand)
  const replacement=initial.partial?repairAllowance(initial.limits,consumed,initial.charge.actual.held,initial.depth,initial.lost):null
  const ceiling=replacement?.ceiling??(current?{D:initial.limits.D,G:initial.limits.G}:grant.ceiling)
  const body={scope:'WORLD-BASELINE-001/M02/1661-I/full',...(replacement?{replacement}:{}),task:taskId,authority:grant.extension,source,
    ...(failed?{interruption}:{}),timingAuthorization:settled.authorization,registry:failed?.registry??initial.registry,depth:{F:depth,J:depth},target:{F:97,J:97},
    stages,forecasts,resources,ceiling,charge:consumed,packages:initial.charge.remaining.ordinaryOnly}
  return {body,bound,projections:data.map((x,j)=>projectPairedClock(x.proof,x.context,bound[j],stages.slice(0,2)))}
}
export function commitOrdinaryEnvelope(source,stages,interruption){
  const {body}=ordinaryDemand(source,stages,interruption)
  const file=authorityRoot+'/resources-1661-i-'+(interruption??source).sha256+'.json'
  if(!fs.existsSync(file)){
    assert.deepEqual(machineReference('.runtime/ai-painter/current-execution-registry/current.json'),body.registry)
    assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
    const signature=signH(null,Buffer.from(JSON.stringify(body)),openPairedSigner(authorityKey())).toString('base64')
    const payload=Buffer.from(JSON.stringify({body,signature}))
    const available=body.depth.F?read(checked(storageMandate())).base.recordsWithinLearning*mib:24*mib
    assert(directoryBytes(authorityRoot)+payload.length+65536<=available)
    try{publishFileAtomic(file,payload,{exclusive:true})}catch(e){if(!fs.existsSync(file))throw e}
  }
  const pin=machineReference(file)
  assert.deepEqual(verifyRecordH(pin),body)
  return pin
}
export function readOrdinaryEnvelope(pin){
  return verifyOnce('envelope:'+JSON.stringify(pin),()=>checkedEnvelope(pin))
}
function checkedEnvelope(pin){
  const body=verifyRecordH(pin)
  assert.equal(pin.path,authorityRoot+'/resources-1661-i-'+(body.interruption??body.source).sha256+'.json')
  const value=ordinaryDemand(body.source,body.stages,body.interruption)
  assert.deepEqual(value.body,body)
  return value
}
function auditH(b,charge){
  const pin=b.inputs.updateAuthorization
  let grant=readTimingIncrement(pin)
  const witness=read(checked(b.inputs.updateReadback))
  assert.deepEqual(witness.authorization,pin)
  assert.deepEqual(witness.ceiling,grant.ceiling)
  assert.deepEqual(charge.authorization,pin)
  assert.deepEqual(charge.unknown,[])
  const timing=b.runId===timingId,{spent,reserved}=charge
  if(!timing){
    const record=b.inputs.ordinaryEnvelope
    const {body}=readOrdinaryEnvelope(record)
    assert.deepEqual(body.source,b.recovery.balance)
    assert.deepEqual(read(checked(b.inputs.envelopeReadback)).authorization,record)
    assert.deepEqual(body.timingAuthorization,pin)
    assert.deepEqual(body.stages.slice(0,2),b.segments)
    grant={...grant,resources:body.resources,ceiling:body.ceiling}
  }
  const hard={packages:10,gpuJobs:20,outerMs:18000000,cpuMs:3000000,...grant.ceiling}
  for(const [key,row] of Object.entries(grant.resources))hard[key]=row.total
  const baseline=verifyRecordH(b.recovery.balance)
  assert(baseline.cleanup&&!baseline.charge.actual.locked&&baseline.charge.actual.uncertain.length===0)
  if(timing)assert.deepEqual(b.recovery.balance,grant.source)
  else if(b.recovery.window){
    assert.equal(baseline.runId,pairedId)
    assert.equal(baseline.executionId,b.recovery.window.executionId)
    const old=read(checked(baseline.policy))
    assert.equal(old.recovery.timingExecution,b.recovery.timingExecution)
    assert.deepEqual(old.inputs.updateAuthorization,pin)
    assert.deepEqual(old.inputs.calibrationTerminal,b.inputs.calibrationTerminal)
    assert.deepEqual(baseline.depth,{F:b.recovery.window.depth,J:b.recovery.window.depth})
    assert(b.budget+2*b.recovery.window.depth<=194)
  }else{
    assert(baseline.timingQualified&&baseline.executionId===b.recovery.timingExecution)
    assert.deepEqual(baseline.authorization,pin)
  }
  const failure=b.recovery.interruption&&verifiedInterruption(b.recovery.interruption,b.recovery.balance)
  const base=failure?.charge.spent??baseline.charge.spent
  assert.deepEqual(spent,{engineering:0,...base,cpuMs:read(checked(b.inputs.deploymentCharge)).cpuMs})
  assert(spent.cpuMs>=base.cpuMs)
  assert.deepEqual(reserved,timing?grant.ordinary:{D:0,G:0,packages:1,cpuMs:0,outerMs:0,gpuJobs:0})
  const balance=pairedBalances({...spent,packages:spent.packages-spent.engineering},failure?.charge.held??Object.fromEntries(Object.entries(baseline.charge.reserve??{}).map(([k,v])=>[k,v.held])),reserved,hard)
  const suffix=timing&&grant.needed.D===2
  if(suffix){
    const prior=read(checked(b.recovery.prefix.policy))
    assert.deepEqual(b.recovery.prefix,read(checked(grant.verification)).prefix)
    for(const key of ['runId','programBase','parent','model','precision','trainable','seed','trainingWorlds','target','held','optimizer','objective','switches','calls','segments','arms','initialState','windows','storageContract','operationWindow'])
      assert.deepEqual(prior[key],b[key],'prefix mismatch '+key)
    for(const key of ['parentCheckpoint','parentResult','zones'])assert.deepEqual(prior.inputs[key],b.inputs[key])
    assert.deepEqual({...prior.clockIdentity,program:b.programDigest},b.clockIdentity)
    assert(!fs.existsSync(runRoot(b.executionId)+'/first'))
  }else assert(!b.recovery.prefix)
  const updates=suffix?2:b.budget
  const request={packages:Number(!b.recovery.window&&b.recovery.kind!=='engineering'),D:updates,G:updates,gpuJobs:suffix?1:2,cpuMs:300000,outerMs:1800000}
  for(const [key,n] of Object.entries(request))assert(balance[key].free>=n,'insufficient '+key)
  assert(Number.isSafeInteger(b.budget)&&b.budget===2*b.pairsPerArm&&b.pairsPerArm>0)
  if(timing){
    assert.equal(b.budget,6)
    assert.deepEqual(b.segments,[2,1])
  }else assert(b.budget<=194&&(b.recovery.window||b.recovery.timingExecution===baseline.executionId))
  return grant
}

function recoveryAuthority(){
  const pin=machineReference(authorityRoot+'/owner-1650-g.json')
  const witness=machineReference(authorityRoot+'/owner-1650-g-readback.json')
  assert.equal(pin.sha256,'2d8c9c175423cc9e47810af677c0d8cc06fa46c171b3859b53c6c568947ec335')
  assert.equal(witness.sha256,'a1fb24e46f74073df4cab1ee85fd970d3e04c20e72c766e086b706bf4493b4e3')
  const grant=read(pin.path),proof=read(witness.path)
  assert.deepEqual(proof.authority,pin)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    const event=db.prepare('SELECT sha,payload_json FROM work_events WHERE rowid=? AND task_id=?').get(proof.ledger.row,taskId)
    assert.equal(event.sha,proof.ledger.sha)
    const payload=JSON.parse(event.payload_json)
    assert.equal(payload.eventId,proof.ledger.receipt.eventIds[0])
    assert(payload.evidenceReferences.some(x=>x.logicalPath===pin.path&&x.sha256===pin.sha256))
  }finally{db.close()}
  const failed=read(checked(grant.failure))
  assert(failed.accepted&&failed.status==='failed_closed'&&failed.control.cleanupConfirmed&&failed.gpuJobs===0)
  assert.deepEqual(failed.updates,{D:0,G:0,unknown:[]})
  checked(failed.policy)
  checked(failed.machine)
  const history=read(checked(grant.budget)).accounting
  assert.equal(history.remainingAuthorized.timingUses,0)
  return {pin,witness,grant,history,row:proof.ledger.row}
}

// Every signed successor names the closed predecessor. A preparation
// failure keeps its resource bill, but consumes no admission.
export function recoveryCharge({kind,runId,spent,reserved,updates,previouslyAdmitted,attemptSpend}){
  assert([timingId,pairedId].includes(runId)&&['timing_recovery','ordinary','engineering'].includes(kind))
  const timing=runId===timingId
  assert.equal(kind,previouslyAdmitted?'engineering':timing?'timing_recovery':'ordinary')
  assert(Number.isSafeInteger(updates)&&updates>0&&updates%2===0&&updates<=(timing?6:194))
  for(const side of ['D','G']){
    assert.equal(reserved[side],timing?194:0)
    assert(Number.isSafeInteger(spent[side])&&spent[side]>=(timing?120:126))
    assert(spent[side]+updates+reserved[side]<=320,'cumulative updates')
    for(const arm of ['F','J']){
      const paid=attemptSpend[arm][side]
      assert(Number.isSafeInteger(paid)&&paid>=0&&paid+updates/2<=(timing?3:97),'arm allocation')
    }
    assert.equal(spent[side],(timing?120:126)+attemptSpend.F[side]+attemptSpend.J[side])
  }
  assert(Number.isSafeInteger(spent.packages)&&spent.packages>=7+(timing?0:1))
  assert(Number.isSafeInteger(spent.engineering)&&spent.engineering>=0)
  assert.equal(spent.packages-spent.engineering,7+Number(!timing)+Number(previouslyAdmitted))
  for(const [key,n,cap,min] of [['gpuJobs',2,20,8],['cpuMs',300000,3000000,1233579],['outerMs',1800000,18000000,4383217]]){
    assert(Number.isSafeInteger(spent[key])&&spent[key]>=min&&Number.isSafeInteger(reserved[key])&&reserved[key]>=0)
    assert(spent[key]+reserved[key]+n*(timing?2:1)<=cap,'protected '+key)
  }
  return {packages:1,engineering:Number(previouslyAdmitted),timingUses:0,ordinaryUses:Number(kind==='ordinary')}
}
// Retain an issued but never dispatched request in the immutable chain.
// Only its admission-free reservation can be superseded, never a running Job.
function windowParent(plan,latest){
  if(plan.recovery.interruption){
    const note=verifiedInterruption(plan.recovery.interruption,plan.recovery.balance)
    assert.deepEqual(note.policy,latest.policy)
    assert.equal(plan.recovery.kind,'engineering')
    assert.equal(note.executionId,latest.b.executionId)
    assert.equal(plan.predecessorRegistry,note.registry.sha256)
    assert.notEqual(plan.executionId,latest.b.executionId)
    assert.notEqual(plan.requestId,latest.b.requestId)
    assert(!fs.existsSync(runRoot(note.executionId)+'/cancel'))
    const cause=read(checked(plan.recovery.remedy))
    assert.deepEqual(cause.interruption,plan.recovery.interruption)
    assert.equal(cause.program,plan.programDigest)
    assert(cause.fix&&cause.engineering&&cause.afterAdmission&&cause.cleanupConfirmed)
    assert.deepEqual(cause.failed,latest.policy)
    assert.equal(read(checked(cause.verification)).program,plan.programDigest)
    const pin=latest.b.recovery.window.policy
    assert.deepEqual(pin,plan.recovery.window.policy)
    return {policy:pin,b:read(checked(pin))}
  }
  if(!plan.recovery.supersedes)return latest
  const {policy,b}=latest,pin=plan.recovery.supersedes
  const failure=read(checked(pin))
  assert.deepEqual(failure.failed,policy)
  assert.equal(failure.source.sha256,plan.recovery.balance.sha256)
  assert.equal(failure.registry.sha256,b.predecessorRegistry)
  assert.equal(plan.predecessorRegistry,b.predecessorRegistry)
  assert.equal(failure.admitted,false)
  assert.equal(failure.started,false)
  assert(failure.stage&&failure.stack&&failure.cleanupConfirmed)
  assert(b.executionId!==plan.executionId&&b.requestId!==plan.requestId)
  assert(!fs.existsSync(approvalFile(b))&&!fs.existsSync(approvalFile(b,true)))
  assert.equal(pairedAttemptState(runRoot(b.executionId),pairedId,policy,b.predecessorRegistry),'reserved')
  assert.deepEqual(failure.deployment,b.inputs.deploymentCharge)
  assert.deepEqual(failure.proof,machineReference(runRoot(b.executionId)+'/reader-proof.json'))
  assert(read(checked(verifyRecordH(b.inputs.isolationRelease).actualReader)).cleanup)
  assert(read(checked(plan.inputs.deploymentCharge)).cpuMs>=read(checked(failure.deployment)).cpuMs)
  const parent=b.recovery.window.policy
  assert.deepEqual(parent,plan.recovery.window.policy)
  return {policy:parent,b:read(checked(parent))}
}
function recoveryPolicies(run){
  const {pin,witness,grant}=recoveryAuthority()
  let result=null,last=null,admissions=0
  const entries=fs.readdirSync(authorityRoot).filter(x=>x.startsWith('issued-1650-g-'+run+'-')&&x.endsWith('.json'))
  for(let i=1;i<=entries.length;i++){
    const file=machineReference(authorityRoot+'/issued-1650-g-'+run+'-'+i+'.json')
    const {body,signature}=read(file.path)
    assert(verifySignature(null,Buffer.from(JSON.stringify(body)),authorityKey(),Buffer.from(signature,'base64')))
    assert.equal(body.scope,renewed+'/issue')
    assert.deepEqual(body.previous,last)
    assert.equal(body.sequence,i)
    const b=read(checked(body.policy))
    assert.deepEqual(b.inputs.recoveryOwner,pin)
    assert.deepEqual(b.inputs.recoveryReadback,witness)
    assert.deepEqual(b.recovery.original,grant.failure)
    assert.equal(b.runId,run)
    assert.equal(body.policy.path,policyFile(b.executionId))
    assert(executionPattern(run,b.executionId)&&b.requestId===body.requestId&&b.executionId===body.executionId)
    assert.match(b.requestId,/^[0-9a-f]{32}$/)
    assert.deepEqual(b.recovery.coverage,{arms:['F','J'],start:'B10',resume:'same-arm-committed',normalSegmentPackageCost:0})
    const continuing=b.recovery.kind==='continuation'
    if(continuing||b.recovery.interruption||b.recovery.fromFirst||b.recovery.afterReview){
      assert(result&&run===pairedId&&b.inputs.updateAuthorization)
      const parentWindow=windowParent(b,result)
      const prior=parentWindow.b
      const bill=verifyRecordH(b.recovery.balance)
      assert.equal(bill.executionId,prior.executionId)
      assert.deepEqual(bill.policy,parentWindow.policy)
      assert.deepEqual(bill.admission,machineReference(approvalFile(prior)))
      assert.deepEqual(bill.policy,b.recovery.window.policy)
      assert(bill.cleanup&&bill.charge.remaining.ordinaryUses===0)
      assert.equal(read(checked(bill.terminal)).executionState,bill.partial||bill.resolution?'failed_closed':'completed')
      assert.equal(!!b.recovery.fromFirst,!!bill.partial)
      assert.equal(!!b.recovery.afterReview,!!bill.resolution)
      if(bill.partial||bill.resolution){
        const remedy=read(checked(b.recovery.remedy))
        assert(b.recovery.kind==='engineering'&&remedy.afterAdmission&&remedy.engineering&&remedy.cleanupConfirmed)
        assert.deepEqual(remedy.failed,bill.policy)
        assert.deepEqual(remedy.charge,b.recovery.balance)
        assert(remedy.fix&&remedy.program===b.programDigest&&read(checked(remedy.verification)).program===b.programDigest)
      }
      assert(!fs.existsSync(runRoot(prior.executionId)+'/cancel'))
      assert.notEqual(prior.executionId,b.executionId)
      assert.notEqual(prior.requestId,b.requestId)
      for(const k of ['factor','objective','optimizer','switches','model','seed','trainable','held','target','initialState','precision','trainingWorlds','variants','windows'])assert.deepEqual(prior[k],b[k],k)
      for(const arm of ['F','J'])assert.deepEqual(inheritedCommit(bill,arm),b.recovery.commits[arm].commit)
      if(!b.recovery.supersedes)admissions++
    }else if(result){
      const prior=result.b
      const evidence=read(checked(b.recovery.remedy))
      assert.deepEqual(evidence.failed,result.policy)
      assert(evidence.stage&&evidence.engineering===true&&evidence.cause&&evidence.fix&&evidence.cleanupConfirmed===true)
      for(const key of ['failure','cleanup','verification','charge'])checked(evidence[key])
      assert.equal(evidence.program,b.programDigest)
      assert.equal(evidence.afterAdmission,fs.existsSync(approvalFile(prior)))
      assert(evidence.verification.sha256!==evidence.failure.sha256&&prior.requestId!==b.requestId&&prior.executionId!==b.executionId)
      assert(!fs.existsSync(runRoot(prior.executionId)+'/cancel'),'operator stop')
      if(evidence.afterAdmission){
        machineAdmission(prior)
        assert.equal(read(checked(evidence.failure)).executionState,'failed_closed')
        admissions++
      }
      const raw=read(checked(evidence.charge))
      const settled=raw.signature?verifyRecordH(evidence.charge):raw
      assert(Number.isSafeInteger(settled.cpuMs)&&settled.cpuMs>=0)
      if(raw.signature){
        assert.equal(settled.scope,renewalH+'/settlement')
        assert.equal(settled.executionId,prior.executionId)
        assert.equal(settled.cpuMs,settled.charge.spent.cpuMs)
      }
      assert(read(checked(b.inputs.deploymentCharge)).cpuMs>=settled.cpuMs)
    }
    const {spent,reserved}=read(checked(b.inputs.budgetAudit)).charge
    let consumption
    if(b.inputs.updateAuthorization){
      const source=read(checked(b.inputs.budgetAudit)).charge
      const increment=auditH(b,source)
      assert.deepEqual(body.authorization,b.inputs.updateAuthorization)
      assert.deepEqual(b.recovery.authorization,b.inputs.updateAuthorization)
      const timing=run===timingId
      if(timing)assert.equal(increment.previousExecution,verifyRecordH(b.recovery.balance).executionId)
      assert.equal(b.recovery.kind,continuing?'continuation':admissions?'engineering':'ordinary')
      assert(!timing||admissions>0)
      consumption=continuing?{packages:0,engineering:0,timingUses:0,ordinaryUses:0}:
        {packages:1,engineering:Number(admissions>0),timingUses:0,ordinaryUses:Number(!admissions)}
    }else consumption=recoveryCharge({kind:b.recovery.kind,runId:run,spent,reserved,updates:b.budget,previouslyAdmitted:admissions>0,attemptSpend:b.recovery.spent})
    assert.deepEqual(consumption,b.recovery.consumption)
    result={policy:body.policy,b,consumption}
    last=file
  }
  return result
}

// Read the signed, committed ordinary window before selecting another purpose.
// A settlement can prove depth and charges. It cannot authorize another dispatch.
export function ordinaryRemainder(account,end){
  assert.equal(account.runId,pairedId)
  assert.equal(end.runId,pairedId)
  assert(account.cleanup)
  if(account.partial){
    assert(end.executionState==='failed_closed'&&account.lossArm==='F'&&account.receiptCount===account.lost.D+account.lost.G)
    assert.deepEqual(account.uncorrected,end.charge)
    assert.deepEqual(end.charge.confirmed,account.charge.actual.confirmed)
    for(const k of ['D','G'])assert.equal(account.updates[k],end.updates[k]+account.lost[k])
  }else if(account.resolution){
    const decision=verifyRecordH(account.resolution)
    assert(end.cleanup&&end.executionState==='failed_closed'&&decision.key===account.executionId&&decision.endpointsVerified)
  }else assert(end.cleanup&&end.executionState==='completed')
  const {actual,remaining,spent,reserve}=account.charge
  assert(!actual.locked&&actual.uncertain.length===0)
  if(!account.partial){
    assert.deepEqual(end.charge,actual)
    assert.deepEqual(end.updates,account.updates)
  }
  assert.deepEqual(end.updates.unknown,[])
  assert.equal(remaining.ordinaryUses,0)
  const {F,J}=account.depth
  assert.equal(F,J)
  assert(Number.isSafeInteger(F)&&F>0&&F<=97)
  assert.deepEqual(account.arms.map(x=>x.arm).sort(),['F','J'])
  for(const {arm,depth} of account.arms){
    assert.equal(depth,account.depth[arm])
    assert.equal(end.byArm[arm].end,10+depth)
    assert.equal(remaining[arm],97-depth)
  }
  assert.equal(account.next.length%2,0)
  const demand=ordinaryEnvelope(account.next,F)
  const holds={},others={}
  for(const k of Object.keys(demand)){
    holds[k]=reserve[k].held
    others[k]=reserve[k].reserved
    assert.equal(reserve[k].used,spent[k])
  }
  const resources=resourceDelta(account.limits,spent,holds,others,demand)
  return {depth:{F,J},remaining:{F:97-F,J:97-J},stages:account.next,resources}
}

export function readSettledOrdinary(registry){
  const entry=registry.registry
  assert(executionPattern(pairedId,entry.packageId)&&entry.activeExecution===null)
  const partial=entry.executionState==='failed_closed'&&fs.existsSync(authorityRoot+'/settled-1661-i-'+entry.packageId+'.json')
  const failed=entry.executionState==='failed_closed'&&!partial
  const interruption=failed&&machineReference(authorityRoot+'/settled-k-'+entry.packageId+'.json')
  const caseFile=failed&&verifiedInterruption(interruption,verifyRecordH(interruption).source)
  if(failed){
    assert.equal(caseFile.executionId,entry.packageId)
    assert.deepEqual(caseFile.registry,machineReference('.runtime/ai-painter/current-execution-registry/current.json'))
    assert.equal(caseFile.registry.sha256,registry.registrySha256)
    assert.equal(caseFile.terminal.sha256,entry.packageSha256)
  }else if(!partial)assert.equal(entry.executionState,'completed')
  const key=failed?verifyRecordH(caseFile.source).executionId:entry.packageId
  const root=runRoot(key)
  const source=machineReference(authorityRoot+'/settled-1661-i-'+key+'.json')
  const account=verifyRecordH(source)
  assert(account.scope===renewalH+'/settlement'&&account.task===taskId&&account.executionId===key)
  assert.equal(!!(account.partial||account.resolution),partial)
  if(failed){
    assert.deepEqual(source,caseFile.source)
    assert.equal(account.registry.sha256,read(checked(caseFile.policy)).predecessorRegistry)
  }else{
    assert.deepEqual(account.registry,machineReference('.runtime/ai-painter/current-execution-registry/current.json'))
    assert.equal(account.registry.sha256,registry.registrySha256)
    assert.equal(account.terminal.sha256,entry.packageSha256)
  }
  assert.equal(account.terminal.path,root+'/terminal.json')
  assert.equal(account.policy.path,policyFile(key))
  const plan=read(checked(account.policy)),end=read(checked(account.terminal))
  assert(plan.runId===pairedId&&plan.executionId===key&&plan.purpose==='ordinary_learning')
  const admitted=read(checked(account.admission)).body
  assert(admitted.executionId===key&&admitted.slot==='ordinary'&&admitted.stage==='admitted')
  assert.equal(admitted.policy,account.policy.sha256)
  const progress=ordinaryRemainder(account,end)
  const envelope=verifyRecordH(account.authorization)
  assert.equal(envelope.scope,'WORLD-BASELINE-001/M02/1661-I/full')
  assert.deepEqual(plan.inputs.ordinaryEnvelope,account.authorization)
  assert.deepEqual(envelope.source,account.previous)
  assert.equal(plan.inputs.parentCheckpoint.sha256,parent)
  checked(plan.inputs.parentCheckpoint)
  const commits={}
  const previousAccount=verifyRecordH(account.previous)
  assert(previousAccount.cleanup&&!previousAccount.charge.actual.locked)
  if(previousAccount.runId===timingId){
    assert(previousAccount.timingQualified)
    assert.deepEqual(envelope.depth,{F:0,J:0})
  }else{
    assert.equal(previousAccount.runId,pairedId)
    assert.deepEqual(previousAccount.depth,envelope.depth)
  }
  for(const row of account.arms){
    const arm=row.arm
    let previous=plan.recovery.commits?.[arm],start=10+envelope.depth[arm]
    if(start===10)assert(!previous)
    else{
      const pin=inheritedCommit(previousAccount,arm)
      const sealed=read(checked(pin))
      assert(sealed.complete&&sealed.end===start&&sealed.arm===arm&&sealed.runId===pairedId)
      assert.deepEqual(previous,{arm,end:start,commit:pin,checkpoint:sealed.checkpoint,state:sealed.state})
      checked(previous.checkpoint)
    }
    for(const [i,phase] of (account.partial?['first']:['first','last']).entries()){
      const base=root+'/'+phase+'/'+arm+'/'
      assert.equal(row[phase].path,base+'committed.json')
      const commit=read(checked(row[phase]))
      assert(commit.complete&&commit.runId===pairedId&&commit.arm===arm&&commit.phase===phase)
      assert.deepEqual(commit.policy,account.policy)
      assert.equal(commit.start,start)
      assert.equal(commit.end,start+plan.segments[i])
      assert.deepEqual(commit.parent,previous?.checkpoint??plan.inputs.parentCheckpoint)
      assert.equal(commit.metadata.path,base+'arm.json')
      assert.equal(commit.checkpoint.path,base+'research.pt.z')
      const meta=read(checked(commit.metadata))
      assert(meta.arm===arm&&meta.start===start&&meta.end===commit.end&&meta.checkedReload)
      assert.deepEqual(meta.checkpoint,commit.checkpoint)
      assert.deepEqual(meta.endStates,commit.state)
      assert.deepEqual(meta.counts,{generator:commit.end,discriminator:commit.end})
      if(previous){
        assert.deepEqual(meta.prior,previous.checkpoint)
        assert.deepEqual(meta.initial,previous.state)
      }else assert.deepEqual(meta.initial,meta.parent)
      assert.deepEqual(machineReference(commit.checkpoint.path),commit.checkpoint)
      previous=commit
      start=commit.end
    }
    assert.equal(start,end.byArm[arm].end)
    commits[arm]={arm,end:start,commit:inheritedCommit(account,arm),checkpoint:previous.checkpoint,state:previous.state}
  }
  const audit=read(checked(plan.inputs.budgetAudit))
  const storage=remainingWindowStorage(audit.artifacts,account.storage.current,plan.storageContract.learning)
  const records=directoryBytes(authorityRoot)
  const guardBytes=65536
  const recordRoom=plan.storageContract.records-records-guardBytes
  const reasons=[]
  const access=verifyRecordH(plan.inputs.inputAccess)
  const release=verifyRecordH(plan.inputs.isolationRelease)
  const expires=Math.min(Date.parse(access.validUntil),Date.parse(release.validUntil))
  assert(Number.isSafeInteger(expires))
  let retainedLogical=null
  try{retainedLogical=priorBytes(pairedId,null)}
  catch(error){
    if(!['EPERM','EACCES'].includes(error.code))throw error
    reasons.push('retained_storage_unreadable:'+error.code+':'+path.relative(process.cwd(),error.path))
  }
  if(!storage.eligible)reasons.push('ordinary_storage_shortfall:'+storage.shortfall)
  if(expires<=Date.now())reasons.push('previous_machine_grant_expired')
  if(fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))reasons.push('active_worker_guard')
  return {source,...progress,commits,retainedLogical,storageAtSettlement:storage,records,guardBytes,recordRoom,
    validUntil:new Date(expires).toISOString(),reasons}
}

// A normal window has a new immutable execution identity, but keeps the
// original purpose and package. Checkpoints are explicit read-only inputs.
function windowAuthority(plan){
  assert(plan.taskId===taskId&&plan.runId===pairedId&&plan.purpose==='ordinary_learning')
  assert(plan.formalTraining===false&&plan.publish===false&&plan.retries===0)
  assert(executionPattern(pairedId,plan.executionId)&&plan.recovery.kind===((plan.recovery.interruption||plan.recovery.fromFirst||plan.recovery.afterReview)?'engineering':'continuation'))
  const key=plan.executionId,version=readOrdinaryStorage(plan.inputs.storageVersion)
  assert(version.executionId===key&&version.registry.sha256===plan.predecessorRegistry)
  assert.deepEqual(version.limits,plan.storageContract)
  assert.deepEqual(version.source,plan.recovery.balance)
  const current=machineReference('.runtime/ai-painter/current-execution-registry/current.json')
  assert.deepEqual(current,version.registry)
  assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
  const progress=readSettledOrdinary({registry:read(current.path),registrySha256:current.sha256})
  assert.deepEqual(progress.commits,plan.recovery.commits)
  const prior=verifyRecordH(version.source)
  assert.deepEqual(plan.recovery.window,{executionId:prior.executionId,depth:prior.depth.F,policy:prior.policy})
  assert.equal(!!prior.partial,!!plan.recovery.fromFirst)
  assert.equal(!!prior.resolution,!!plan.recovery.afterReview)
  const cost=Number(!!(plan.recovery.interruption||plan.recovery.fromFirst||plan.recovery.afterReview))
  assert.deepEqual(plan.recovery.consumption,{packages:cost,ordinaryUses:0,timingUses:0,engineering:cost})
  assert.deepEqual(read(checked(plan.inputs.envelopeReadback)).authorization,plan.inputs.ordinaryEnvelope)
  const envelope=readOrdinaryEnvelope(plan.inputs.ordinaryEnvelope).body
  assert.deepEqual(envelope.source,version.source)
  assert.deepEqual(envelope.interruption,plan.recovery.interruption)
  assert.deepEqual(envelope.registry,version.registry)
  assert.deepEqual(progress.stages.slice(0,2),plan.segments)
  assert.equal(plan.recovery.retainedBytes,version.demand.retained)
  const closed=read(checked(plan.inputs.closedRetention))
  assert.equal(plan.inputs.closedRetention.sha256,'a1a68a78bc574c847dda3f3b011c8d45c21b7a5836630d287d68801a75dacb65')
  const measured=retainedBytesFor(runRoot(closed.executionId),closed)
  assert.equal(measured,verifyRecordH(closed.source).storage.current)
  assert.equal(plan.storageContract.records,plan.isolatedBytes)
  assert.equal(plan.limits.artifactMiB,plan.storageContract.learning/mib)
  assert.deepEqual(plan.programs,plan.programs.map(row=>machineReference(row.path)))
  assert.equal(sha(JSON.stringify(plan.programs)),plan.programDigest)
  pairedSchedule(plan)
  const old=read(checked(prior.policy))
  for(const name of ['model','trainable','initialState','seed','held','trainingWorlds','target','factor','optimizer','switches','parent','objective','arms','precision','variants','fit','windows'])assert.deepEqual(plan[name],old[name],name)
  return {old,version,progress}
}

export function renewWindowSources(plan){
  const {old,version}=windowAuthority(plan)
  const meter=verifiedMeter(plan,plan.programDigest,authorityRoot)
  assert.deepEqual(meter.measurement,version.measurement)
  const prior=verifyRecordH(old.inputs.inputAccess),inventory=verifyRecordH(prior.manifest)
  assert.equal(inventory.files.length,1066)
  const exe=read(checked(read(checked(plan.programBase)).base)).service.interpreter
  checked(exe)
  const {logon}=pairedController(exe.path,prior)
  const control=authorityRoot+'/access-1673-k-'+plan.executionId+'.json'
  const validFrom=fs.existsSync(control)?verifyRecordH(machineReference(control)).validFrom:at()
  const common={validFrom,validUntil:new Date(Date.parse(validFrom)+86400000).toISOString(),
    program:plan.programDigest,previous:plan.predecessorRegistry}
  const lease=authorityRoot+'/source-grants-1673-k-'+plan.executionId+'.json'
  for(const row of inventory.files)auditedSource(process.cwd(),row)
  const manifest=publishManaged(lease,{...inventory,...common},plan.storageContract.records)
  const checkpoints=[],resumePhase=plan.recovery.fromFirst?'first':'last'
  for(const arm of plan.arms){
    const endpoint=plan.recovery.commits[arm]
    const proof=read(checked(endpoint.commit))
    const meta=read(checked(proof.metadata))
    for(const item of [endpoint.commit,proof.metadata,proof.checkpoint,meta.endpoint]){
      assert(item.path.startsWith(runRoot(plan.recovery.window.executionId)+'/'+resumePhase+'/'+arm+'/'))
      assert.deepEqual(machineReference(item.path),item)
      checkpoints.push(item)
    }
    const frame=read(checked(meta.endpoint)).arrays
    assert.equal(checked(frame),runRoot(plan.recovery.window.executionId)+'/'+resumePhase+'/'+arm+'/frame-'+endpoint.end+'.bin')
    checkpoints.push(frame)
  }
  return publishManaged(control,{...prior,...common,controllerLogon:logon,manifest,checkpoints,resumePhase,
    metering:plan.inputs.metering,authorization:plan.inputs.ordinaryEnvelope,
    readback:plan.inputs.envelopeReadback},plan.storageContract.records)
}

export function sealOrdinaryWindow(plan,proof){
  const {old}=windowAuthority(plan)
  const current=machineReference('.runtime/ai-painter/current-execution-registry/current.json')
  pairedStudyPredecessor({registry:read(current.path),registrySha256:current.sha256},plan)
  verifyCompletedTerminal(plan.inputs.calibrationTerminal,machineReference(runRoot(plan.recovery.timingExecution)+'/terminal.json'))
  const root=runRoot(plan.executionId),limit=plan.storageContract.records
  const access=verifyRecordH(plan.inputs.inputAccess)
  assert.equal(access.program,plan.programDigest)
  const prior=verifyRecordH(old.inputs.isolationRelease)
  const evidence=read(checked(proof.actualReader))
  assert(evidence.cleanup&&evidence.executionId===plan.executionId&&evidence.program===plan.programDigest)
  const delta=read(checked(proof.delta))
  assert.equal(delta.program,plan.programDigest)
  for(const pin of delta.checkRefs)assert.equal(read(checked(pin)).exit,0)
  const output=preparedOutput(root,plan,plan.inputs.executionRequest,machineReference)
  const outputProof=read(checked(output.proof))
  assert.equal(outputProof.reader.protectedCheckpoints,access.checkpoints.length)
  const body={...prior,...proof,program:plan.programDigest,previous:plan.predecessorRegistry,
    controllerLogon:access.controllerLogon,output,validFrom:access.validFrom,validUntil:access.validUntil,
    policyDigest:sha(JSON.stringify(plan)),inputAccess:plan.inputs.inputAccess,
    policyInputs:{meter:plan.inputs.metering,budget:plan.inputs.budgetAudit},
    measurement:verifiedMeter(plan,plan.programDigest,authorityRoot).measurement,
    authorization:plan.inputs.ordinaryEnvelope}
  const file=authorityRoot+'/isolation-release-1646-e-'+admissionSlot(pairedId)+'-'+plan.executionId+'.json'
  const release=publishManaged(file,body,limit)
  const complete={...plan,inputs:{...plan.inputs,isolationRelease:release}}
  auditH(complete,read(checked(complete.inputs.budgetAudit)).charge)
  checkLineage(complete,complete.currentReaders)
  const target=policyFile(plan.executionId)
  if(!fs.existsSync(target))publishFileAtomic(target,Buffer.from(JSON.stringify(complete)),{exclusive:true})
  const policy=machineReference(target)
  assert.deepEqual(read(target),complete)
  const stem=authorityRoot+'/issued-1650-g-'+pairedId+'-'
  const prefix=path.basename(stem)
  const count=fs.readdirSync(authorityRoot).filter(x=>x.startsWith(prefix)&&x.endsWith('.json')).length
  const previous=machineReference(stem+count+'.json')
  const last=verifyRecordH(previous)
  if(last.executionId===plan.executionId){assert.deepEqual(last.policy,policy);return previous}
  const priorWindow=windowParent(complete,{policy:last.policy,b:read(checked(last.policy))})
  assert.deepEqual(priorWindow.policy,plan.recovery.window.policy)
  const issue={at:at(),scope:renewed+'/issue',authority:plan.inputs.recoveryReadback,policy,
    sequence:count+1,previous,executionId:plan.executionId,requestId:plan.requestId,
    authorization:plan.inputs.updateAuthorization,ordinaryEnvelope:plan.inputs.ordinaryEnvelope}
  return publishManaged(stem+issue.sequence+'.json',issue,limit)
}

export async function readPairedAdmission(){
  const pinned=(name,digest)=>read(checked({path:authorityRoot+'/'+name+'.json',sha256:digest}))
  const owner=pinned('owner-1625-a',authorityHash)
  const readback=pinned('authority-1625-a-readback',authorityReadback)
  assert.equal(owner.task,taskId)
  assert.equal(owner.revision,extension1625)
  assert.equal(owner.ownerAuthorized,true)
  assert.equal(readback.authority.sha256,authorityHash)
  assert.equal(readback.revision,owner.revision)
  assert.equal(readback.ledger.count,1)
  assert.equal(readback.ledger.receipt.eventIds.length,1)
  const db=new DatabaseSync('.runtime/local-backup/module.sqlite',{readOnly:true})
  try{
    const entry=db.prepare('SELECT sha,payload_json FROM work_events WHERE rowid=? AND task_id=?')
      .get(readback.ledger.row,taskId)
    assert.equal(entry.sha,readback.ledger.sha)
    const event=JSON.parse(entry.payload_json)
    assert.equal(event.eventId,readback.ledger.receipt.eventIds[0])
    assert(event.evidenceReferences.some(x=>x.logicalPath===readback.authority.path&&x.sha256===authorityHash))
  }finally{db.close()}
  const prior=read(checked(owner.basis))
  assert.equal(prior.revision,pairedRevision)
  assert.deepEqual(prior.previous.unknown,[])
  assert.deepEqual(prior.previous.consumed,owner.unchanged.consumed)
  assert.equal(prior.scope.ordinary,1)
  assert.equal(prior.parent.sha256,parent)
  checked(prior.parent)
  const priorTerminal=read(checked(prior.previous.terminal))
  assert.equal(priorTerminal.runId,id)
  assert.equal(priorTerminal.status,'completed')
  assert.equal(priorTerminal.executionState,'completed')
  assert.equal(prior.previous.terminal.status,priorTerminal.status)
  const inherited=read(checked(prior.previous.policy))
  assert.equal(inherited.runId,id)
  const registry=await readCurrentExecutionRegistry(process.cwd())
  assert(registry.ok,registry.errorCode)
  const issues=[]
  const revised=fs.existsSync(authorityRoot+'/owner-1634-b.json')?timingMandate(pinned):null
  const change=continuousMandate(pinned)
  assert(revised,'missing original timing mandate')
  const revisionReceipt=supervisedMandate(pinned,change)
  const outputReceipt=outputMandate(pinned,revisionReceipt)
  const maintenance=maintenanceAuthority()
  assert.deepEqual(maintenance.scope.inherited,machineReference(authorityRoot+'/owner-1646-e-readback.json'))
  const version=extension1644
  let priorWindow=null
  const repairing=registry.registry.runId===pairedId&&registry.registry.executionState==='failed_closed'
  if(registry.registry.runId===pairedId&&(registry.registry.executionState==='completed'||repairing)&&
      registry.registry.activeExecution===null&&executionPattern(pairedId,registry.registry.packageId)){
    const progress=readSettledOrdinary(registry)
    const issued=recoveryPolicies(pairedId)
    // Only describe the already closed attempt here. Never replay a receipt,
    // or apply its expired credentials to a newly bound request.
    if(issued?.b.executionId!==registry.registry.packageId){
      const b=issued.b
      if(repairing&&!b.recovery.fromFirst&&!b.recovery.afterReview)assert.deepEqual(b.recovery.interruption,machineReference(authorityRoot+'/settled-k-'+registry.registry.packageId+'.json'))
      assert.deepEqual(b.recovery.balance,progress.source)
      assert.deepEqual(b.recovery.commits,progress.commits)
      assert.equal(b.predecessorRegistry,registry.registrySha256)
      assert.equal(b.recovery.window.depth,progress.depth.F)
      assert.deepEqual(b.segments,progress.stages.slice(0,2))
      const version=readOrdinaryStorage(b.inputs.storageVersion)
      assert.deepEqual(version.source,progress.source)
      assert.deepEqual(version.limits,b.storageContract)
      priorWindow={...progress,version}
    }else if(progress.reasons.length){
      return {revision:version,registry:registry.registrySha256,ownerAuthorized:true,phase:'window_settled',
        nextPurpose:pairedId,firstMeasurement:false,progress,issued:false,dispatched:false,
        reasons:progress.reasons,decision:'blocked'}
    }
  }
  const failedTiming=registry.registry.runId===timingId&&registry.registry.executionState==='failed_closed'
  const latestTiming=failedTiming&&fs.existsSync(authorityRoot+'/owner-1660-h-readback.json')?recoveryPolicies(timingId):null
  const retry=!!(latestTiming?.b.inputs.updateAuthorization&&latestTiming.b.predecessorRegistry===registry.registrySha256&&
    latestTiming.b.executionId!==registry.registry.packageId&&verifyRecordH(latestTiming.b.recovery.balance).executionId===registry.registry.packageId)
  const afterTiming=!!revised&&(registry.registry.runId===timingId||!!priorWindow)&&!retry
  const afterCalibration=registry.registry.runId===calibrationId
  if(!afterCalibration&&!afterTiming&&!retry&&registry.registrySha256!==prior.previous.registry.sha256||
     registry.registry.activeExecution!==null||!retry&&!(repairing&&priorWindow)&&registry.registry.executionState!=='completed')issues.push('registry_changed')
  const inventory=pinned('source-inventory-1625-a','a6dd3e59b1dc616062f88bd83aaa2045e7cc48560b861c0369e21729c2c923fe')
  const coverage=pinned('cost-coverage-1625-a','9d95371c82316009314fbe90e75933578a62af8d672d9c77ecba05989a096319')
  const priorPrograms=pinned('programs-peak','bf2a2d41d00ff9087a6f28ae55bc84384af143868589ea94a2b6e022425e934c')
  const code=priorPrograms.programs.map(item=>machineReference(item.path))
  for(const file of ["scripts/windows/ai-painter-paired-reader.cs","ml/ai-painter/scripts/paired_output_164.py","scripts/lib/ai-painter-paired-output.mjs","scripts/lib/ai-painter-owned-worker-native-v1.mjs","scripts/lib/ai-painter-owned-worker-v1.mjs","scripts/lib/ai-painter-paired-maintenance.mjs","ml/ai-painter/scripts/paired_maintenance_164.py"]){
    if(!code.some(x=>x.path===file))code.push(machineReference(file))
  }
  if(revised){
    const metadata='src/server/local-backup/native-stage0-batches.json'
    if(!code.some(item=>item.path===metadata))code.push(machineReference(metadata))
  }
  const program=sha(JSON.stringify(code.map(({path,sha256,bytes})=>({path,sha256,bytes}))))
  const files=execFileSync('git',['--no-optional-locks','ls-files','-z'],{encoding:'utf8',windowsHide:true,maxBuffer:8*mib})
  const requiredFiles=new Set(files.split('\0').filter(Boolean))
  for(const item of code)requiredFiles.add(item.path)
  const tracked=[...requiredFiles].reduce((n,f)=>n+fs.lstatSync(f).size,0)
  const isolation=isolationExposure(inventory,tracked,version)
  const supplement=pinned('loader-1625-a','f6a130cf66e570512573119bf0ba28a6a41f0ba5dce62e75f619a092b22bee24')
  assert.equal(supplement.revision,extension1625)
  assert.equal(supplement.owner.sha256,authorityHash)
  assert.deepEqual(supplement.source,machineReference(authorityRoot+'/source-inventory-1625-a.json'))
  isolation.loader=loaderExposure(inventory,supplement,requiredFiles,machineReference,version)
  const forecast=pairedWorkerForecast(inherited.programBase,supplement.records,freemem())
  const resource=[]
  if(forecast.projectedShortfallBytes>0)resource.push('worker_entry_forecast_below_13_GiB')
  if(forecast.entryShortfallBytes)resource.push('spatial_entry_insufficient_RAM')
  isolation.checkoutAndLoader=tracked+isolation.loader.projected
  isolation.minimumOver=Math.max(0,isolation.checkoutAndLoader-isolation.cap)
  // This ceiling precedes the actual meter. Never substitute a floor for
  // the signed concurrent charge or for observed post-load memory.
  const fixed=priorWindow?['calibration','confirmation','learning','engineeringTemporary'].reduce((n,k)=>n+priorWindow.version.limits[k],0):(640+128+544+80)*mib
  isolation.sharedCeiling=priorWindow?.version.limits.shared??8192*mib
  isolation.priorRetained=prior.previous.retained
  isolation.maximumAfterReserves=Math.min(isolation.cap,Math.floor((isolation.sharedCeiling-fixed-prior.previous.retained)/mib)*mib)
  if(isolation.checkoutAndV30Over)resource.push('full_checkout_with_v30_exceeds_'+isolationMaximum(version)+'_MiB')
  if(isolation.loader.over)resource.push('all_extra_sources_exceed_'+isolationMaximum(version)+'_MiB')
  if(isolation.minimumOver)resource.push('combined_sources_exceed_isolation')
  if(!fs.existsSync(authorityRoot+'/isolation-meter-1646-e.json'))issues.push('no_bound_isolation_peak')
  const view=inventory.rows.filter(x=>x.check!=='bound-hash').length
  let licensed=0
  const required=pairedCostCoverage(coverage.parts)
  const costGaps=revised?revised.audit.missing:required
  if(revised)assert.deepEqual([...revised.audit.verified,...costGaps].sort(),[...required].sort())
  // These operation counts come from the bound coverage table, not a grant.
  const recovery=fs.existsSync(authorityRoot+'/owner-1650-g-readback.json')?recoveryAuthority():null
  if(recovery&&afterTiming&&!repairing&&registry.registry.executionState==='failed_closed'&&!registry.registry.activeExecution){
    const failed=recoveryPolicies(timingId)
    if(failed&&failed.b.executionId===registry.registry.packageId&&
       read(checked(registry.registry.terminalEvidence)).error==='overlapping or empty interval'){
      return rejectedTiming(failed,registry,program,recovery.row,forecast)
    }
  }
  const purpose=afterTiming?pairedId:timingId
  const issued=recovery?recoveryPolicies(purpose):null
  const policies={}
  const installation=[]
  for(const name of revised?[calibrationId,timingId,pairedId]:[calibrationId,pairedId]){
    if((afterTiming&&name===timingId)||(afterCalibration&&name===calibrationId))continue
    const location=name===purpose&&issued?issued.policy.path:policy.replace(id,name)
    if(!fs.existsSync(location)){
      installation.push({runId:name,policy:null,reason:'no_issued_policy'})
      continue
    }
    // An unverified file at a policy path is never an authorization.
    const item=machineReference(location)
    const submitted=read(location)
    assert.equal(submitted.runId,name)
    if(submitted.executionId)assert.deepEqual(issued.policy,item)
    if(name===timingId&&!issued&&!afterTiming&&fs.existsSync(admissionPath(name))&&
       fs.existsSync(dir.replace(id,name)+'/cpu/error.json')){
      const failure=closedCpuPreparation(submitted,item,registry.registrySha256)
      const states={[calibrationId]:pairedAttemptState(dir.replace(id,calibrationId),calibrationId,null,registry.registrySha256),[name]:'failed_closed',
        [pairedId]:pairedAttemptState(dir.replace(id,pairedId),pairedId,null,registry.registrySha256)}
      issues.push('already_accepted:'+name,'preparation_failed_closed:'+name,'timing_terminal_required:'+pairedId)
      if(fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))issues.push('active_worker_guard')
      return {revision:version,ownerAuthorized:true,ledger:maintenance.receipt.ledger.row,states,failure,
        phase:'failed_closed',registryRevision:registry.registry.registryRevision,program,
        installation:[...installation,{runId:name,policy:item,reason:'consumed_closed'}],
        issues,resource,isolation,forecast,sourceChecks:{integrityOnly:view,licensed:0},costGaps,
        nextPurpose:null,afterTiming:false,afterCalibration:false,firstMeasurement:false,
        issued:false,dispatched:false,reasons:[...issues,...resource],decision:'blocked'}
    }
    assert.equal(submitted.programDigest,program)
    assert.equal(submitted.storageContract.revision,version)
    assert.deepEqual(submitted.inputs.maintenance,maintenance.receipt.authority)
    assert.deepEqual(submitted.inputs.maintenanceReadback,machineReference(authorityRoot+'/owner-1648-f-readback.json'))
    assert.deepEqual(submitted.inputs.outputAuthority,outputReceipt.authority)
    assert.deepEqual(submitted.inputs.outputReadback,machineReference(authorityRoot+'/owner-1646-e-readback.json'))
    for(const row of code)assert.deepEqual(submitted.programs.find(p=>p.path===row.path),row)
    assert.deepEqual(submitted.inputs.supervised,revisionReceipt.authority)
    assert.deepEqual(submitted.inputs.supervisedReadback,machineReference(authorityRoot+'/owner-1644-d-readback.json'))
    assert.deepEqual(submitted.inputs.amendment,change.authority)
    assert.deepEqual(submitted.inputs.amendmentReadback,machineReference(authorityRoot+'/owner-1642-c-readback.json'))
    assert.equal(name,afterTiming?pairedId:timingId,'timing terminal required before learning')
    assert.deepEqual(submitted.inputs.authority,machineReference(authorityRoot+'/owner-1625-a.json'))
    assert.equal(submitted.taskId,taskId)
    assert.equal(submitted.formalTraining,false)
    assert.equal(submitted.publish,false)
    assert.equal(submitted.retries,0)
    assert.deepEqual(submitted.inputs.precedingTerminal,machineReference(prior.previous.terminal.path))
    assert.deepEqual(submitted.inputs.parentCheckpoint,prior.parent)
    policies[name]=submitted
    installation.push({runId:name,policy:item,reason:'requires_machine_receipt'})
  }
  const states={}
  for(const {runId:name,policy:item} of installation){
    const candidate=policies[name]
    const activeRoot=runRoot(candidate?.executionId??name)
    const state=pairedAttemptState(activeRoot,name,item,registry.registrySha256)
    states[name]=state
    if(!['unused','reserved','prepared'].includes(state))issues.push(state+':'+name)
    if(candidate?.executionId){
      if(fs.existsSync(approvalFile(candidate))){
        machineAdmission(candidate)
        issues.push('already_accepted:'+candidate.executionId)
      }else if(state==='prepared'){
        assert.deepEqual(machineAdmission(candidate,false,true),read(activeRoot+'/package.json').preparationPermit)
      }else if(state!=='reserved')issues.push('reservation_required:'+name)
    }else if(revised&&name!==calibrationId&&fs.existsSync(admissionPath(name))){
      if(state!=='prepared'||!policies[name])issues.push('already_accepted:'+name)
      else assert.deepEqual(machineAdmission(policies[name]),read(dir.replace(id,name)+'/package.json').admission)
    }else if(revised&&name!==calibrationId&&state==='prepared')issues.push('unverified_admission:'+name)
  }
  if(!priorWindow&&(afterTiming||afterCalibration)){
    const expected=afterTiming?timingId:calibrationId
    const end=read(checked(registry.registry.terminalEvidence))
    if(end.runId!==expected||end.cleanup!==true||end.executionState!=='completed'||
      !isDeepStrictEqual(end.protocol??end.updates,{D:afterTiming?6:0,G:afterTiming?6:0,unknown:[]}))issues.push('unverified_predecessor')
  }
  let timing=null,calibration=null
  const registered=Object.keys(policies)
  if(registered.length>1)issues.push('ambiguous_preregistration')
  if(afterTiming){
    const timed=recovery?recoveryPolicies(timingId):null
    const source=timed?.b??read(policyFile(timingId))
    const folder=runRoot(source.executionId??timingId)
    const stored=read(folder+'/package.json')
    if(timed){
      assert.deepEqual(read(folder+'/controller-started.json').admission,machineAdmission(source))
      if(priorWindow)verifyCompletedTerminal(issued.b.inputs.calibrationTerminal,machineReference(folder+'/terminal.json'))
      else assert.equal(registry.registry.terminalEvidence.path,folder+'/terminal.json')
      if(issued)assert.equal(issued.b.recovery.timingExecution,source.executionId)
    }else assert.deepEqual(stored.admission,machineAdmission(source))
    assert.deepEqual(stored.policy,machineReference(policyFile(source.executionId??timingId)))
  }
  if(registered.length===1&&policies[pairedId]&&!afterTiming){
    const plan=policies[pairedId]
    pairedStudyPredecessor(registry,plan)
    timing=readPairedCost(plan,program)
  }else if(afterCalibration)issues.push('requires_verified_calibration_terminal')
  else if(registered.length===1&&policies[calibrationId]&&!afterTiming){
    const plan=policies[calibrationId]
    pairedStudyPredecessor(registry,plan)
    calibration=readCalibrationCoverage(plan,program)
  }
  const skipCalibration=timing!==null&&!afterCalibration
  const nextPurpose=revised?choosePairedPurpose({direct:!!timing,updateBounds:!!calibration,afterTiming,afterCalibration,
    missing:costGaps,states}):timing||afterCalibration?pairedId:calibrationId
  if(revised&&policies[nextPurpose]?.inputs.isolationRelease){
    licensed=authorizedIsolation(policies[nextPurpose],inventory,supplement,program,registry.registrySha256,
      isolation.checkoutAndLoader+12902057)
  }
  if(view&&!licensed)issues.push('manifest_not_mount_authority')
  if(revised&&!fs.existsSync(researchKeys+'/issuer.json'))issues.push('research_issuer_not_installed')
  // A scope-bound seal is required before taking the slot. Preparing an
  // untrusted candidate cannot cause a new machine identity to be generated.
  if(revised&&!licensed&&!view)issues.push('unverified_source_release')
  const firstMeasurement=nextPurpose===timingId
  if(firstMeasurement){
    assert(revised&&costGaps.length&&!afterCalibration&&!afterTiming)
    if(states[calibrationId]!=='unused'||states[pairedId]!=='unused')issues.push('exclusive_purpose_conflict')
    if(!fs.existsSync(issued?.b.inputs.budgetAudit.path??authorityRoot+'/timing-plan-1646-e.json'))issues.push('no_frozen_timing_plan')
  }
  if(fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))issues.push('active_worker_guard')
  const reasons=[...issues,...resource]
  // The v9 time receipt is an output dependency of useful calibration.
  // Never require it to assess a calibration-only submission.
  const needed=installation.find(t=>t.runId===nextPurpose)
  if(!needed.policy)reasons.push(nextPurpose+':'+needed.reason)
  if(!timing&&!calibration&&!firstMeasurement&&!afterTiming)reasons.push(afterCalibration?'missing_learning_timing':'missing_update_bounds')
  return {revision:version,ownerAuthorized:true,ledger:recovery?.row??maintenance.receipt.ledger.row,
    executionId:issued?.b.executionId,requestId:issued?.b.requestId,states,afterTiming,afterCalibration,firstMeasurement,required,verified:timing||calibration?required:revised?.audit.verified??[],
    phase:states[nextPurpose]==='prepared'?'ready_to_resume':'preparation_required',
    registryRevision:registry.registry.registryRevision,program,installation,issues,resource,isolation,forecast,
    sourceChecks:{integrityOnly:view,licensed},costGaps:timing||calibration?[]:costGaps,
    timing,calibration,nextPurpose,skipCalibration,issued:false,dispatched:false,
    reasons,decision:reasons.length?'blocked':'requires_machine_review'}
}

const legacyBudget=budgetGate

// Instances are separate ES modules. A purpose in the URL selects only the immutable
// layout. The ordinary entry module authenticates the installation before dispatch.
async function executePairedStudy(mode,api,assessment){
  assert(['hd-run','hd-prepare'].includes(mode))
  assert([pairedId,timingId].includes(assessment.nextPurpose))
  const pairedModule=await import(import.meta.url+'?layout='+assessment.nextPurpose+(assessment.executionId?'&execution='+assessment.executionId:''))
  return pairedModule.independenceStudy(mode,api)
}

export function pairedContinuation(audit,charge,elapsed,recovered=false){
  const {expandedMs,gapMs}=audit.continuation
  const bound=audit.times[1].ms
  const {review,closing}=audit.cpuAllocationMs
  assert([charge,expandedMs,gapMs,bound,review,closing].every(n=>Number.isSafeInteger(n)&&n>0))
  assert(Number.isFinite(elapsed)&&elapsed>=0&&(recovered||elapsed*1000>=charge))
  const total=Math.max(bound,charge+expandedMs+gapMs)
  const withMargin=Math.ceil(total*11/10)
  return {charge,expandedMs,gapMs,bound,total,withMargin,
    eligible:jobFits(total)&&secondsUp(elapsed)+windowCostMs(1,review,closing)<=1800000}
}

function pairedBudget(b,audit,used,elapsed=0,second=false){
  pairedReadout(b)
  const {measurement,storageContract:limits}=audit
  assert.deepEqual(pairedAllocation(measurement,id,limits.revision),limits)
  assert.deepEqual(limits,b.storageContract)
  const {review,closing,production,spent}=audit.cpuAllocationMs
  const clocks=[review,closing,production,spent]
  assert(clocks.every(x=>Number.isSafeInteger(x)&&x>0))
  assert.equal(b.remainingCpuMs,production)
  assert.equal(b.reviewMs,review)
  const storage=plannedStorage(shape,audit.artifacts,limits.records)
  assert(storage&&storage.frames===12&&storage.checkpoints===4)
  assert.deepEqual(audit.artifacts.instanceTrace,objectRequest)
  assert(audit.artifacts.frame>=20709376&&audit.artifacts.checkpoint>=32*mib)
  const minimum=b.inputs.updateAuthorization?encodedPeak(audit.artifacts,!!b.recovery?.prefix):storage.minimum
  if(b.inputs.updateAuthorization&&id===pairedId){
    const storage=remainingWindowStorage(audit.artifacts,b.recovery.retainedBytes,limits.package)
    assert(storage.eligible,'ordinary storage shortfall: '+storage.shortfall)
  }
  assert(Number.isSafeInteger(audit.peak)&&audit.peak>=minimum&&audit.peak<=limits.package)
  const window=windowCostMs(second?1:2,review,closing)
  const {current,history}=used
  const peak=Math.max(current+72*mib,audit.peak+(b.executionId?(reviewAllocation?reviewAllocation.retained-limits.records:priorBytes(id,execution)):0))
  const jobs=audit.times.slice(second?1:0)
  assert.equal(jobs.length,second?1:2)
  const gates={both:b.limits.jobs===2,failure:limits.failureWithinProtection===64*mib,
    storage:peak<=limits.package,cumulative:withinRoom(limits,peak,history),
    cpu:spent+production+2*review+closing<=300000,
    time:secondsUp(elapsed)+window<=1800000,
    jobs:jobs.every(x=>timingVerified(x,840))}
  return {gates,elapsed,peak,eligible:Object.values(gates).every(Boolean)}
}

function pairedInstallation(assessment){
  return inVerificationPass(()=>validateInstallation(assessment))
}
function validateInstallation(assessment){
  const b=read(policy)
  const item=assessment.installation.find(x=>x.runId===id)
  assert.deepEqual(machineReference(policy),item.policy)
  assert.equal(execution,b.executionId??b.runId)
  assert.equal(assessment.nextPurpose,id)
  assert.equal(b.runId,id)
  assert.equal(b.programDigest,assessment.program)
  assert.deepEqual(b.inputs.extension,machineReference(authorityRoot+'/owner-1634-b.json'))
  assert.deepEqual(b.inputs.storageAdoption,machineReference(authorityRoot+'/adoption.json'))
  assert.deepEqual(b.inputs.precedingPolicy,machineReference(policyFile('independence-164-v8')))
  const base=read(checked(b.inputs.precedingPolicy))
  assert.equal(base.runId,'independence-164-v8')
  for(const k of ['target','held','model','seed','optimizer','transfer','trainingWorlds','windows','fit','programBase',
    'precision','objective','variants','nodeSha256','initialState','localPrecision','renumberControl'])assert.deepEqual(b[k],base[k])
  assert.deepEqual(b.parent,b.inputs.parentCheckpoint)
  assert.equal(b.parent.sha256,parent)
  assert.deepEqual(b.orderPerArm,Array(shape.pairsPerArm).fill(base.target))
  assert.deepEqual(b.limits,{...base.limits,artifactMiB:b.storageContract.package/mib})
  assert.deepEqual(b.initialization,{...base.initialization,newPairsPerStage:shape.segments})
  assert.deepEqual(b.calls.diagnostic,{appearance:12,compose:14})
  assert.equal(b.workerAffinity,20)
  const first=id===timingId
  const meter=verifiedMeter(b,assessment.program,authorityRoot)
  const audit=readCostSource(b,authorityRoot,'budgetAudit',first?'timing-plan-1646-e':'paired-projection-1646-e')
  assert.equal(audit.runId,id)
  if(b.executionId)assert.deepEqual(audit.arrays,b.calls.arrays,'unbound array manifest')
  assert.deepEqual(audit.measurement,meter.measurement)
  assert.deepEqual(b.clockIdentity,audit.identity)
  assert.equal(audit.identity.program,assessment.program)
  assert.equal(audit.identity.parent,parent)
  assert.equal(audit.identity.protocol,sha('paired-monotonic-v1'))
  assert.equal(audit.identity.switches,sha(JSON.stringify(b.switches)))
  assert.equal(audit.identity.optimizer,sha(JSON.stringify(b.optimizer)))
  const increment=b.inputs.updateAuthorization?auditH(b,audit.charge):null
  const resources=increment?.resources
  assert.deepEqual(audit.charge.ceiling,{packages:10,gpuJobs:resources?.gpuJobs.total??20,outerSeconds:(resources?.outerMs.total??18000000)/1000,cpuSeconds:(resources?.cpuMs.total??3000000)/1000,...(increment?.ceiling??{D:320,G:320})})
  const spent=audit.charge.spent
  if(b.executionId){
    assert.deepEqual(recoveryPolicies(id).policy,item.policy)
    assert.equal(assessment.executionId,b.executionId)
    assert.equal(b.recovery.retainedBytes,reviewAllocation?reviewAllocation.retained-b.storageContract.records:priorBytes(id,execution))
    assert.equal(assessment.requestId,b.requestId)
  }else{
    assert.equal(spent.packages,assessment.afterTiming?7:6)
    assert.equal(spent.gpuJobs,assessment.afterTiming?10:8)
    for(const key of ['D','G'])assert.equal(spent[key],assessment.afterTiming?126:120)
  }
  assert.deepEqual(audit.operationWindow,b.operationWindow)
  for(const phase of ['first','last']){
    assert.equal(b.storageContract.revision,extension1644)
    assert.deepEqual(b.operationWindow[phase],supervisedWindow())
  }
  assert.deepEqual(audit.charge.unknown,[])
  if(!increment)for(const key of ['cpuMs','outerMs','packages','gpuJobs','D','G']){
    const other=audit.charge.reserved[key],value=spent[key]
    assert([other,value].every(x=>Number.isSafeInteger(x)&&x>=0))
    const future=first?2:1
    const maximum={cpuMs:3000000,outerMs:18000000,packages:10,gpuJobs:20,D:320,G:320}
    const revised=isContinuous(b.storageContract.revision)
    const updates=revised?shape.budget:(first?16:10)
    const next={cpuMs:300000*future,outerMs:1800000*future,packages:future,gpuJobs:2*future,D:updates,G:updates}
    if(key==='packages'&&b.executionId){
      const base=value-spent.engineering+Number(b.recovery.kind!=='engineering')
      assert(base+other+(first?2:1)<=maximum.packages,'ordinary package reservation')
    }else assert(other+value+next[key]<=maximum[key],'combined budget '+key)
  }
  const deployment=read(checked(b.inputs.deploymentCharge))
  assert(deployment.revision===(b.executionId?renewed:'WORLD-BASELINE-001/M02/1648-F')&&deployment.program===b.programDigest&&deployment.cpuMs>=1171788&&spent.cpuMs>=deployment.cpuMs)
  const previousSpend=read(checked(b.inputs.engineeringCharge))
  assert.deepEqual(b.inputs.engineeringCharge,machineReference(authorityRoot+'/output-charge-1646-e.json'))
  assert.equal(previousSpend.revision,'WORLD-BASELINE-001/M02/1646-E')
  assert(previousSpend.cpuMs>=1154783&&spent.cpuMs>=previousSpend.cpuMs&&spent.outerMs>=4383217)
  assert.equal(audit.times.length,2)
  if(first){
    assert.equal(b.purpose,'timing_with_updates')
    assert.equal(b.revision,extension1634)
    assert.deepEqual(audit.missing,assessment.costGaps)
    assert.equal(audit.known.length,2)
    for(const [i,phase] of ['first','last'].entries()){
      const known=audit.known[i]
      assert.deepEqual(known.schedule,pairedClockSchedule(phase,id))
      assert(known.lowerMs>0&&known.lowerMs<=audit.times[i].ms&&known.unknownMs===null)
      assert.deepEqual(known.control,b.operationWindow[phase])
      assert(!Object.hasOwn(known,'nextAtomicMs')&&!Object.hasOwn(known,'stopReserveMs'))
    }
  }else{
    assert(assessment.afterTiming&&b.purpose==='ordinary_learning')
    const root=runRoot(b.recovery?.timingExecution??timingId)
    const timed=read(checked(b.inputs.calibrationTerminal))
    assert.deepEqual(timed.protocol??timed.updates,{D:6,G:6,unknown:[]})
    const earlier=read(policyFile(b.recovery?.timingExecution??timingId))
    assert.deepEqual({...earlier.clockIdentity,program:b.programDigest},b.clockIdentity)
    const approved=readOrdinaryEnvelope(b.inputs.ordinaryEnvelope)
    assert.deepEqual(audit.projections,approved.projections)
    // The timing path stays immutable. Only the independently reviewed
    // quota, admission and same-arm reload deltas can use this clock profile.
    const checkedChanges={
      "ml/ai-painter/src/ai_painter/complete_world/native_stage0_formal_contract.py": [
        "75024e195e5e7f37f9a44f330f64b2ebb1c79a46c0a5cb570db3fee5fa6a796b",
        "288e02feb8c157f6aafe01d66304d72eb12b6e7085f8d9d774df70fa4d5e2221"
      ],
      "ml/ai-painter/scripts/painter_independence_164.py": [
        "8e45f37cb0968a0ff00d27a3ebc02529f28bcbcdb52eacc32995424cb102206c",
        "10f978572ae93dd0f140c4c4f9d02ebd815bdb9ed40d6619914c066ff9b823d7"
      ],
      "ml/ai-painter/scripts/painter_hd_joint_164.py": [
        "d2a9115ff7c910d1e643b52d2e1289646bf06265330e3c936ef18e4280174277",
        "97d2ba877b3fac737f982cbca9ad1faf31b5ee5904b4d2aed72658ef7e9ea264"
      ],
      "ml/ai-painter/scripts/paired_output_164.py": [
        "a3b53a57d45d0a32682270f43ca3901f3b8c464907f19552c90c3fb08b81ec28",
        "bfb6148de7acef64a0bde4eb0fe5bf333bf0e42e42f7c7588078ba6959954be6"
      ],
      "scripts/lib/ai-painter-paired-output.mjs": [
        "ca75052c574a2497cd905f69d3541cdc5ab23c9cac685dcf46f681663dc1c045",
        "be98a11ff76f9929ebbd3e450c1c8e259fc65b92bf22068144c76d5e051e212a"
      ]
    }
    for(const item of earlier.programs){
      if(windowDepth&&Object.hasOwn(checkedChanges,item.path)){
        assert.deepEqual(checkedChanges[item.path],[item.sha256,machineReference(item.path).sha256])
        assert.deepEqual(b.programs.find(x=>x.path===item.path),machineReference(item.path))
        continue
      }
      if(['scripts/lib/ai-painter-independence.mjs','scripts/lib/ai-painter-b09-native-fit.mjs','src/server/ai-console/controlled-research.mjs'].includes(item.path))continue
      assert.deepEqual(b.programs.find(x=>x.path===item.path),item,'incompatible measured path '+item.path)
    }
    for(const [i,phase] of ['first','last'].entries()){
      const resumed=phase==='first'&&earlier.recovery?.prefix
      const location=(resumed?runRoot(resumed.executionId):root)+'/'+phase+'/'
      const seal=read(location+'sealed.json'),result=read(checked(seal.result))
      assert(seal.owned.cleanup&&result.pid===seal.owned.workerPid&&result.phase===phase)
      assert.deepEqual(result.clock,machineReference(location+'update-clock.json'))
      const source=read(checked(result.clock)),basis=approved.bound[i]
      for(const ceiling of Object.values(basis.ceilings)){
        const evidence=basis.evidence.find(item=>item.sha256===ceiling.basis)
        assert(evidence&&checked(evidence),'missing ceiling basis')
      }
      const target=projectPairedClock(source,{runId:timingId,identity:resumed?read(checked(resumed.policy)).clockIdentity:earlier.clockIdentity,phase,ticket:result.ticket,
        pid:result.pid,wholeMs:read(location+'elapsed.json').chargedMs},basis,continuous?shape.segments:undefined)
      assert.deepEqual(target,audit.projections[i])
      assert.equal(target.targetBudgetMs,audit.times[i].ms)
    }
  }
  assert(pairedBudget(b,audit,usage()).eligible,'paired envelope')
  return checkLineage(b,b.currentReaders)
}

export async function independenceStudy(mode,api){
  let admitted
  if(layout){
    const original=await import(import.meta.url.split('?')[0])
    admitted=await original.readPairedAdmission()
    assert(['hd-prepare','hd-run'].includes(mode)&&!admitted.reasons.length)
    assert.equal(admitted.nextPurpose,id)
    assert.equal(admitted.phase,mode==='hd-prepare'?'preparation_required':'ready_to_resume')
    const prior=await readCurrentExecutionRegistry(process.cwd())
    assert(prior.ok)
    pairedStudyPredecessor(prior,read(policy))
    pairedInstallation(admitted)
  }else if(mode!=='hd-read'&&fs.existsSync(dir+'/terminal.json')&&fs.existsSync(authorityRoot+'/owner-1625-a.json')){
    // A sealed v8 may not fall through to the historical J-only installation.
    const assessment=await readPairedAdmission()
    console.log(JSON.stringify(assessment))
    if(mode==='hd-assess')return assessment
    if(assessment.reasons.length)throw new Error('paired prerequisites: '+assessment.reasons.join(', '))
    assert.equal(assessment.phase,mode==='hd-prepare'?'preparation_required':'ready_to_resume')
    return executePairedStudy(mode,api,assessment)
  }
  assert(mode!=='hd-assess','missing paired study adoption')
  if(mode==='hd-read'){
    const status=studyStatus(dir,arms,finalEnd,firstEnd)
    console.log(JSON.stringify({previous:studyStatus(dir.replace(id,retained.at(-1)),['J']),historical:replaySuccessor(),
      successorStorage:readSuccessorStorage(),nativeUpdates:readNativeUpdates(status),
      sizeResponse:readClosedSizeResponse(),
      records:fs.existsSync(obs)?readback():[],...status,dispatch:stages.map(k=>dispatchState(dir+'/'+k))}))
    return
  }
  const b=read(policy),audit=read(checked(b.inputs.budgetAudit))
  const budgetGate=(limits,proof,used,elapsed,second)=>layout?pairedBudget(b,proof,used,elapsed,second):
    legacyBudget(limits,proof,used,elapsed,second)
  function write(key,value,mutable=false){
    assert(key.startsWith(dir+'/')&&!key.includes('..'))
    const {current,history}=usage()
    const bytes=Buffer.byteLength(JSON.stringify(value,null,2)+'\n')
    const computing=stages.some(k=>fs.existsSync(file(k,'dispatch-intent'))&&!fs.existsSync(file(k,'elapsed'))&&
      !fs.existsSync(file(k,'failure'))&&!fs.existsSync(file(k,'error'))&&!fs.existsSync(file(k,'sealed')))
    const reserve=(computing&&!key.endsWith('/error.json')?72:1)*mib
    assert(successorRoom(current,history,bytes,reserve),'research write limit')
    const disk=fs.statfsSync(dir)
    assert(disk.bavail*disk.bsize>=2**31+bytes,'insufficient research disk')
    api.write(key,value,mutable)
  }
  const project=(record,paths)=>{
    const doc=fs.existsSync(obs)?read(obs):{schema:'ai-painter-research-observation-v1',taskId,records:[]}
    const old=doc.records.find(x=>x.runId===record.runId)
    assert(!old?.terminal,'immutable terminal')
    let terminal=null
    if(paths){
      const path=dir+'/'+record.runId+'.json'
      write(path,{schema:'ai-painter-research-record-v1',taskId,record,evidence:paths.filter(fs.existsSync).map(ref)})
      terminal=ref(path)
    }
    write(obs,{...doc,records:[...doc.records.filter(x=>x.runId!==record.runId),{...record,terminal}]},true)
    return record
  }
  function row(kind,suffix,start,phase,status,group=arms.join('+')){
    const per=kind==='research_arm'
    return {kind,runId:id+suffix,modelVersion:b.model,dataIdentity:b.target,phase,status,startedAtUtc:start,
      updatedAtUtc:at(),elapsedSeconds:start?(Date.now()-Date.parse(start))/1000:null,
      errorCode:['running','completed'].includes(status)?null:'INDEPENDENCE_'+status.toUpperCase(),
      updates:0,budget:per?shape.pairsPerArm-(prefix?.depth??0):kind==='research'?prefix?.remaining??shape.budget:0,
      metrics:{模式:shape.mode,实验包:id,实验组:group,父断点:parent,D:0,G:0,整图目标:'256×192',整图预测:'256×192',局部来源:'1024×768',
        局部目标:'128×128',局部预测:'128×128',局部窗口:'128×128',训练对象:'164/002、036、038',保持地图:'157、166、177'},
      images:[],resources:{},loss:{}}
  }
  const tracked=stages.flatMap(k=>[k,'review-'+k]).filter(k=>!prefix||k!=='first')
  const links=k=>['charge','result','ownership','ticket','failure','error','sealed','dispatch-intent','accepted','elapsed','update-clock'].map(n=>file(k,n))
  function prepared(start){
    const x=row('offline_diagnostic','-offline',start.utc,'父断点与隔离复核','completed')
    const cpu=read(file('cpu','result')),reload=read(file('reload','result'))
    checkPreparationReceipt(cpu,'cpu',b)
    checkPreparationReceipt(reload,'reload',b)
    assert(cpu.pid!==reload.pid&&reload.checkedReload)
    assert.deepEqual(cpu.parent,reload.parent)
    assert.deepEqual(cpu.arrays,reload.arrays)
    preparedSafety(cpu,reload,b)
    for(const key of ['fit','native'])assert.notEqual(cpu.spatialFingerprint[key],reload.spatialFingerprint[key])
    verifyArrays(cpu.arrays,true)
    assert.equal(cpu.graph.objects.length,26)
    x.images=cpu.images
    Object.assign(x.metrics,cpu.metrics,{恢复:'共同 B10 与候选生效起点分进程核验',冻结参数组:0,共享参数组:65,地形参数组:18,对象参数组:26})
    x.resources={清场:'两个受管 CPU 作业已释放'}
    project(x,[...links('cpu'),...links('reload'),cpu.masks.path])
    assert.equal(readback().length,1)
  }
  function preparationFailed(start){
    if(!fs.existsSync(obs))project(row('offline_diagnostic','-offline',start.utc,'准备失败','failed_closed'),
      [dir+'/package.json',...links('cpu'),...links('reload')])
  }
  function admit(){
    const clock=read(dir+'/preparation-time.json')
    assert(clock.allowance===b.remainingCpuMs&&Number.isSafeInteger(clock.elapsedMs)&&clock.elapsedMs>0&&
      Math.max(clock.elapsedMs,Date.parse(clock.end)-Date.parse(clock.start))<=clock.allowance)
    for(const name of ['cpu','reload']){
      assert.equal(dispatchState(dir+'/'+name),'dispatched')
      const seal=read(file(name,'sealed'))
      assert(seal.owned.cleanup&&checked(seal.result)===file(name,'result'))
      checked(seal.receipt)
      const x=read(seal.result.path)
      checkPreparationReceipt(x,name,b)
      verifyArrays(x.arrays,true)
      assert.equal(read(file(name,'accepted')).pid,x.pid)
      assert.equal(x.pid,seal.owned.workerPid)
      assert.equal(read(file(name,'ticket')).authorization,b.predecessorRegistry)
      assert.equal(read(file(name,'dispatch-intent')).owner,read(file(name,'ticket')).ownerRunnerPid)
      assert.equal(checked(x.ticket),file(name,'ticket'))
      assert.equal(checked(read(x.ticket.path).package),dir+'/package.json')
    }
    preparedSafety(read(file('cpu','result')),read(file('reload','result')),b)
    const offline=readback()
    assert(offline.length===1&&offline[0].status==='completed'&&offline[0].terminal)
    const estimate=budgetGate(b.limits,audit,usage())
    assert(estimate.eligible,'insufficient research envelope')
    for(const stage of tracked){
      for(const key of ['ticket','accepted','dispatch-intent','result','sealed']){
        assert(!fs.existsSync(file(stage,key)),'existing stage evidence')
      }
    }
    return estimate
  }
  let continuation
  function stageDecision(){
    assert(continuation,'no continuation issued')
    const gate=read(checked(continuation))
    verifyContinuation(gate,arms,continuous)
    return continuation
  }
  function recheck(phase,elapsed){
    if(shape.mode==='observe')assert.deepEqual(unexpectedUpdates(dir,arms,finalEnd,firstEnd),[])
    const {current,history}=usage()
    assert(successorRoom(current,history,0,mib),'research stage storage')
    if(phase.startsWith('review-')){
      assert(!fs.existsSync(file(phase,'ticket')))
      const stage=phase.slice(7)
      assert.equal(dispatchState(stageDir(stage)+'/'+stage),'dispatched')
      const seal=read(file(stage,'sealed'))
      assert.equal(seal.owned.cleanup,true)
      assert.equal(checked(seal.result),file(stage,'result'))
      checked(seal.receipt)
      return
    }
    const second=phase==='last'
    assert.equal(dispatchState(dir+'/'+phase),'not_dispatched')
    assert(!fs.existsSync(file(phase,'ticket')))
    assert(budgetGate(b.limits,audit,usage(),elapsed,second).eligible,'insufficient remaining budget')
    for(const name of ['cpu','reload']){
      const seal=read(file(name,'sealed')),x=read(checked(seal.result))
      checkPreparationReceipt(x,name,b)
      checked(seal.receipt)
      assert.equal(checked(read(checked(x.ticket)).package),dir+'/package.json')
    }
    const cpu=read(file('cpu','result')),reload=read(file('reload','result'))
    if(Object.hasOwn(b.calls,'instanceTrace'))preparedSafety(cpu,reload,b)
    else verifyPreparationDiagnostics(dir,b,cpu,reload)
    if(second){
      const gate=read(checked(stageDecision()))
      assert.equal(checked(gate.first),file('first','sealed'))
      assert.equal(dispatchState(stageDir('first')+'/first'),'dispatched')
      verify('first',read(checked(read(gate.first.path).result)))
      validateReview('first')
    }
  }
  function sealedResult(phase){
    const seal=read(file(phase,'sealed'))
    assert(seal.runId===id&&seal.name===phase&&seal.owned.exited===true&&
      seal.owned.cleanup===true&&seal.owned.exitCode===0)
    assert.deepEqual(seal.receipt,machineReference(file(phase,'ownership')))
    assert.deepEqual(seal.result,machineReference(file(phase,'result')))
    const result=read(seal.result.path)
    assert.equal(result.pid,seal.owned.workerPid)
    return result
  }
  function review(phase,x){
    const stage=phase.slice(7)
    assert(phase==='review-'+stage&&stages.includes(stage))
    const prior=sealedResult(stage)
    for(const [name,row] of [[stage,prior],[phase,x]]){
      assert(row.runId===id&&row.phase===name)
      assert.equal(dispatchState(stageDir(name)+'/'+name),'dispatched')
      assert.equal(row.pid,read(file(name,'accepted')).pid)
      assert.deepEqual(row.ticket,machineReference(file(name,'ticket')))
      const ticket=read(row.ticket.path)
      assert(ticket.phase===name&&ticket.runId===id)
      assert.deepEqual(ticket.policy,machineReference(stagePolicy(name)))
      assert.deepEqual(Object.keys(row.arms).sort(),arms)
    }
    assert(x.pid!==prior.pid&&x.checkedReload===true&&x.optimizerUpdates===0&&x.cuda===false&&
      x.status==='research_endpoint_verified'&&x.executionState==='completed')
    assert.deepEqual(x.source,machineReference(file(stage,'sealed')))
    assert.deepEqual(x.source,read(x.ticket.path).previous)
    for(const k of arms){
      const source=prior.arms[k]
      if(shape.mode==='observe')verifyFrozenState(source,read(checked(b.inputs.parentResult)).endStates)
      verifyReviewedArm(dir,b,stage,k,source,x.arms[k])
    }
  }
  function validateReview(stage){
    const phase='review-'+stage,{chargedMs}=read(file(phase,'charge'))
    assert(Number.isFinite(chargedMs)&&chargedMs>=0&&chargedMs<=b.reviewMs)
    review(phase,sealedResult(phase))
  }
  let reason=null
  function arm(k,phase,failure,terminal){
    const begin=group(k,10)+'started.json',started=fs.existsSync(begin)
    const sealed=fs.existsSync(file(phase,'sealed')),stage=dir+'/'+phase+'/'+k+'/'
    const done=!failure&&sealed&&fs.existsSync(stage+'arm.json')
    const status=!terminal?'running':done?'completed':!started?'blocked':'failed_closed'
    const current=fs.existsSync(stage+'arm.json')?'重载已核 · 等待统一清场':
      fs.existsSync(stage+'started.json')?'已进入本组':'等待前组'
    const x=row('research_arm','-'+k.toLowerCase(),started?read(begin).at:null,
      (b.trainable[k]+' · 全模型')+' · '+(phase==='first'?'首段':'续段'),status,k)
    if(!terminal)x.phase+=' · '+current
    const p=[stage+'progress.json',group(k,10)+'progress.json'].find(fs.existsSync)
    const progress=p?read(p):{}
    const f=terminalCounts(k,failure)
    x.updates=f.G
    Object.assign(x.metrics,progress.metrics,f,{累计对数:!started||f.G===null?null:windowOrigin+(prefix?.depth??0)+f.G,指标步:progress.observed??null,
      恢复:done?'断点已重载并核对整图与原生局部':started?'父状态核验与研究执行':'未执行'})
    x.loss=progress.loss??{}
    totals(x.metrics)
    Object.assign(x.metrics,outcome(x.metrics.累计对数,status,phase,reason))
    const error=file(phase,'error')
    const reviewName='review-'+phase,reviewError=file(reviewName,'error')
    const cleaned=(sealed||fs.existsSync(error)&&confirmedResearchCleanup(read(error).receipt))&&
      (!fs.existsSync(file(reviewName,'dispatch-intent'))||fs.existsSync(file(reviewName,'sealed'))||
        fs.existsSync(reviewError)&&confirmedResearchCleanup(read(reviewError).receipt))
    x.resources={...progress.resources,清场:cleaned?'已核受管清场':terminal?'未确认':'运行快照'}
    const frames=[member(k,10),group(k,10)+'obs-zero.json',...points.slice(1).map(i=>member(k,i))].filter(fs.existsSync)
    x.images=frames.filter(path=>path.startsWith(dir+'/')).flatMap(path=>read(path).images)
    return project(x,terminal?[...tracked.flatMap(links),...frames.filter(path=>path.startsWith(dir+'/')),...stages.flatMap(n=>[dir+'/'+n+'/'+k+'/arm.json']),
      dir+'/controller-started.json']:null)
  }
  function totals(metrics){
    metrics.未知更新=0
    for(const k of ['D','G']){
      const n=metrics[k],unknown=n===null
      if(unknown)metrics.未知更新++
      metrics['新增'+k]=n
      metrics['累计'+k]=unknown?null:audit.charge.spent[k]+n
      metrics['剩余'+k]=unknown?null:audit.charge.ceiling[k]-metrics['累计'+k]
    }
  }
  function main(start,phase,status){
    const title={observe:'自然对象冻结观察',single:'自然对象单路学习',paired:id===timingId?'实测有更新':'普通学习'}[shape.mode]
    const x=row('research','',start.utc,title+' · '+(phase==='first'?'首段':'续段'),status)
    const a=arms.map(k=>terminalCounts(k,status==='failed_closed'))
    for(const key of ['D','G'])x.metrics[key]=a.some(r=>r[key]===null)?null:a.reduce((sum,r)=>sum+r[key],0)
    totals(x.metrics)
    x.updates=x.metrics.G
    const depth=a.some((r,i)=>r.G===null||!fs.existsSync(group(arms[i],10)+'started.json'))?null:windowOrigin+(prefix?.depth??0)+Math.min(...a.map(r=>r.G))
    Object.assign(x.metrics,outcome(depth,status,phase,reason))
    return x
  }
  function live(start,phase){
    for(const k of arms)if(fs.existsSync(group(k,10)+'started.json'))arm(k,phase,null,false)
    project(main(start,phase,'running'))
  }
  function continueStudy(start){
    const seal=machineReference(file('first','sealed')),row=read(checked(read(seal.path).result))
    verify('first',row)
    validateReview('first')
    const estimate=budgetGate(b.limits,audit,usage(),(performance.now()-start.ms)/1000,true)
    const actual=layout?pairedContinuation(audit,read(file('first','elapsed')).chargedMs,estimate.elapsed,!!prefix):
      reviseContinuation(audit,estimate.elapsed,Object.values(row.arms),
      (arm,k)=>JSON.parse(inflateSync(fs.readFileSync(group(arm,k)+'step-'+k+'.json.z'))))
    estimate.revised=actual
    estimate.gates.jobs&&=actual.eligible
    const measured=stageEvidence(b)
    const changes=arms.flatMap(k=>{
      const first=read(member(k,10)),last=read(member(k,firstEnd))
      const zero=read(group(k,10)+'obs-zero.json')
      return [first,zero].map(base=>['body002','body036','body038','mapMAE','held157','held166','held177'].map(t=>last.metrics[t]-base.metrics[t]))
    })
    const rockFailures=continuationRockFailures(measured)
    const gates={...estimate.gates,finite:changes.flat().every(Number.isFinite),
      learning:continuous||measured.some(x=>x.learning),neighbors:measured.every(x=>x.protected),
      stable:continuous?continuousStability(changes):rockFailures.length===0&&changes.every(x=>x.slice(0,3).filter(y=>y>0.02).length<2&&x.slice(0,3).every(y=>y<=8/255)&&x.slice(3).every(y=>y<=4/255)),
      state:arms.every(k=>row.arms[k].checkedReload&&row.arms[k].probe.passed),
      signal:arms.every(k=>row.arms[k].after.G.some((x,i)=>x.weight!==row.arms[k].before.G[i].weight)),
      cleanup:read(seal.path).owned.cleanup===true,unconsumed:!fs.existsSync(file('last','ticket')),
      active:!fs.existsSync(dir+'/cancel')}
    const eligible=Object.values(gates).every(Boolean)
    reason=gateReason(gates)
    write(dir+'/continuation.json',{...estimate,gates,eligible,first:seal,changes,measured,rockFailures,
      learningObserved:measured.some(x=>x.learning),observationOnly:continuous,reason,semantic:'UNKNOWN',acceptance:false})
    if(eligible)continuation=machineReference(dir+'/continuation.json')
    if(!gates.active||!gates.finite||!gates.state||!gates.cleanup||!gates.unconsumed)throw new Error(reason)
    return eligible
  }
  async function close(start,phase,failure,commit){
    const dispatch=Object.fromEntries(tracked.map(k=>[k,dispatchState(dir+'/'+k)]))
    if(failure){
      const review='review-'+phase
      const which=fs.existsSync(file(review,'ticket'))?review:phase
      const error=file(which,'failure'),detail=fs.existsSync(error)?read(error).message:failure.message
      const category=fs.existsSync(dir+'/cancel')?'已取消':which===review?'独立重载失败':dispatch[phase]==='not_dispatched'?'派发前关闭':
        dispatch[phase]==='unknown'?'派发状态未知':/nonfinite|gradient|numerical|probe/i.test(detail)?'数值门拒绝':'受管执行失败'
      reason=(category+' '+detail).replace(/[<>\\\x00-\x1f]/g,' ').slice(0,115)
    }
    const rows=arms.map(k=>arm(k,phase,failure,true))
    const status=failure?'failed_closed':'completed'
    const evaluation=row('research_evaluation','-eval',start.utc,'原生与整图同位置 · 观察结果',failure?'blocked':'completed')
    for(const r of rows){
      for(const k of ['body002','body036','body038','mapMAE','held157','held166','held177']){
        if(Number.isFinite(r.metrics[k]))evaluation.metrics[r.metrics.实验组+'_'+k]=r.metrics[k]
      }
      evaluation.images.push(...r.images.slice(-4))
    }
    project(evaluation,rows.map(x=>dir+'/'+x.runId+'.json'))
    const record=main(start,phase,status),terminal=dir+'/terminal.json'
    const evidence=read(obs).records.filter(x=>x.runId!==id).map(x=>x.terminal)
    assert(evidence.length===arms.length+2&&evidence.every(x=>x&&checked(x)))
    let accounting={}
    if(layout){
      const byArm=Object.fromEntries(arms.map((k,i)=>{
        const {D,G}=rows[i].metrics
        return [k,{D,G,end:G===null?null:windowOrigin+(prefix?.depth??0)+G}]
      }))
      const {D,G}=record.metrics
      const unknown=arms.flatMap(k=>['D','G'].filter(key=>byArm[k][key]===null).map(key=>k+'-'+key))
      const cleanup=tracked.filter(k=>dispatch[k]!=='not_dispatched').every(k=>dispatch[k]==='dispatched'&&
        (fs.existsSync(file(k,'sealed'))&&read(file(k,'sealed')).owned.cleanup===true||
         !!b.executionId&&receivedCleanup(dir,k)))
      const journal=studyStatus(dir,arms,finalEnd,firstEnd,prefix?firstEnd:windowOrigin)
      const charge=chargedUpdates(journal.updates,prefix?.remaining??shape.budget,!cleanup||Object.values(dispatch).includes('unknown'))
      if(!failure){
        assert(!charge.locked&&cleanup)
        assert.deepEqual(charge.confirmed,{D,G})
      }
      accounting={purpose:b.purpose,byArm,updates:{D,G,unknown},cleanup,charge,...prefix?{prefix,protocol:{D:D===null?null:D+4,G:G===null?null:G+4,unknown}}:{}}
    }
    write(terminal,{runId:id,...accounting,status,executionState:status,record,package:ref(dir+'/package.json'),
      error:failure?.message??null,trainingGranted:false,evidence,dispatch,reason,
      ...(failure?.evidenceWriteErrors?.length?{evidenceWriteErrors:failure.evidenceWriteErrors}:{}),
      elapsedMs:Math.ceil(performance.now()-start.ms),stages:tracked.flatMap(links).filter(fs.existsSync).map(ref)})
    if(commit)await commit(null,terminal,!failure)
    project(record,[terminal,dir+'/package.json',file('cpu','result'),dir+'/budget.json',dir+'/continuation.json'])
    assert.equal(readback().length,arms.length+3)
    console.log(JSON.stringify(record))
    if(failure)throw failure
  }
  return managedStudy(mode,{...api,write},{id,dir,policy,worker,installation:layout?()=>pairedInstallation(admitted):installation,hd:{spatial:true,independent:true,stages,
    ...layout?{reviewStorage,checkStageCache,permit:take=>machineAdmission(b,take,true),accept:take=>machineAdmission(b,take),verifyReader:(body,token)=>
      checkPairedReader(body,token)}:{},
    dispatchWindow(phase,elapsed,started){
      return dispatchWindowMs(stages.length,phase,elapsed,started,b.reviewMs,audit.cpuAllocationMs.closing,b.limits.trainSeconds)
    },
    boundVariants,checkPreparationReceipt(result,phase){
      checkPreparationReceipt(result,phase,b)
      assert.deepEqual(result.diagnostic,machineReference(file(phase,'diagnostic-012')))
    },dispatchState,stageDecision,recheck,prepared,preparationFailed,admit,verify,review,seal:validateReview,continueStudy,live,close}})
}

