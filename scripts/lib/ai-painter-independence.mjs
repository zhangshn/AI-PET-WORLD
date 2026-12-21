// One fixed, independently budgeted continuation in the existing research controller.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {inflateSync} from 'node:zlib'
import {managedStudy,checkLineage,fileDigest} from './ai-painter-b09-native-fit.mjs'
import {confirmedResearchCleanup} from './ai-painter-hd-joint.mjs'
import {readResearchObservations,verifyResearchImage} from '../../src/server/ai-console/controlled-research.mjs'

const id='independence-164-v8',dir='.runtime/ai-painter/learning-capacity-experiments/'+id
const policy='data/ai-painter/system-governance/ai-painter-'+id+'.json'
const parent='02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c'
const taskId='WORLD-BASELINE-001',shape=researchShape('single',[10,10])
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
const at=()=>new Date().toISOString(),file=(stage,k)=>dir+'/'+stage+'/'+k+'.json'
const group=(arm,k)=>dir+'/'+(k<=firstEnd?'first':'last')+'/'+arm+'/'
const member=(arm,k)=>group(arm,k)+'obs-'+k+'.json'
const mib=2**20
export function budgetGate(limits,audit,used,elapsed=0,second=false){
  const current=audit.runId===id,full=current||audit.runId==='independence-164-v6',scoped=full||audit.runId==='independence-164-v5'
  const contract=current?storage:full?r2Storage:legacyStorage
  const history=scoped?used.history:0
  if(scoped){
    assert.deepEqual(audit.storageContract,contract)
    assert.equal(limits.artifactMiB*mib,contract.package)
    assert(Number.isSafeInteger(history)&&history>=(current?247106352:full?157436598:113203891))
    used=used.current
    assert(used>=contract.records)
  }
  assert(Number.isSafeInteger(used)&&used>=0&&Number.isFinite(elapsed)&&elapsed>=0)
  assert(audit.times.length===2&&audit.storage.length>=5)
  assert(audit.times.every(x=>Number.isFinite(x.total)&&x.total>0&&Number.isFinite(x.withMargin)))
  assert(audit.storage.every(x=>Number.isSafeInteger(x.nominal)&&x.nominal>=0&&Number.isSafeInteger(x.peak)&&x.peak>=x.nominal))
  const reserve=72*mib,ceiling=limits.artifactMiB*mib
  const projection=audit.storage.slice(0,5).map((x,i)=>{
    const initial=second?audit.storage[1].nominal:0
    const predicted=used+Math.ceil(1.10*Math.max(0,x.nominal-initial))
    // R2 keeps the driver's last heartbeat possible even during checkpoint publication.
    const margin=!full&&[1,4].includes(i)?mib:reserve
    return {point:x.point,bytes:Math.max(x.peak,predicted+margin,full?Math.ceil(1.1*x.nominal)+contract.records+mib+reserve:0)}
  }).slice(second?2:0)
  const times=audit.times.slice(second?1:0)
  const gates={both:limits.jobs===2&&times.length===(second?1:2)&&projection.length===(second?3:5),
    failure:limits.failureMiB===64&&reserve>limits.failureMiB*mib,storage:projection.every(x=>x.bytes<=ceiling),
    jobs:times.every(x=>x.withMargin>=1.10*x.total-1e-6&&x.withMargin<=limits.jobSeconds),
    time:elapsed+times.length*(limits.jobSeconds+(audit.cpuAllocationMs?.review??0)/1000)<=limits.trainSeconds}
  if(scoped)gates.cumulative=projection.every(x=>withinRoom(contract,x.bytes,history))
  if(audit.cpuAllocationMs){
    const {spent,production,review,closing}=audit.cpuAllocationMs
    gates.cpu=[spent,production,review,closing].every(n=>Number.isSafeInteger(n)&&n>0)&&
      spent+production+review*2+closing<=limits.cpuSeconds*1000&&production>=audit.cpuCalibration.preparation&&
      review>=audit.cpuCalibration.review
  }
  return {gates,projection,elapsed,used,...scoped?{history,shared:contract.shared,confirmation:contract.confirmation}:{},reserve,ceiling,eligible:Object.values(gates).every(Boolean)}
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
  try{return scanBytes(folder)}
  catch(error){
    // A worker can atomically rename a staged result between enumeration
    // and stat. Re-enumerate once to count its destination, never skip it.
    if(error.code!=='ENOENT'||!error.path?.endsWith('.pending'))throw error
    return scanBytes(folder)
  }
}
function scanBytes(folder){
  const root=fs.lstatSync(folder)
  assert(root.isDirectory()&&!root.isSymbolicLink(),folder)
  return fs.readdirSync(folder,{recursive:true,withFileTypes:true}).reduce((sum,x)=>{
    assert(!x.isSymbolicLink()&&(x.isDirectory()||x.isFile()),x.name)
    if(!x.isFile())return sum
    const s=fs.lstatSync(x.parentPath+'/'+x.name)
    assert(s.isFile()&&s.nlink===1)
    return sum+s.size
  },0)
}
export const researchRoom=(...args)=>withinRoom(legacyStorage,...args)
export const fullResearchRoom=(...args)=>withinRoom(r2Storage,...args)
const successorRoom=(...args)=>withinRoom(storage,...args)
function withinRoom(contract,current,history,extra=0,reserve=0){
  for(const n of [current,history,extra,reserve])assert(Number.isSafeInteger(n)&&n>=0)
  const peak=current+extra+reserve
  return peak<=contract.package&&peak+history+contract.confirmation<=contract.shared
}
function usage(){
  const current=(fs.existsSync(dir)?directoryBytes(dir):0)+storage.records
  // The old programme snapshot and isolated receipts already belong to the
  // original offset. Deduct their actual paths once, keep the unused reserve.
  const history=retained.reduce((n,k)=>n+directoryBytes(dir.replace(id,k)),storage.history)
  assert(history>=247106352,'missing research history')
  assert(directoryBytes(work)<=storage.priorRecords+storage.records,'work evidence allocation')
  return {current,history}
}
export function checkPreparationReceipt(x,phase){
  assert(['cpu','reload'].includes(phase)&&x.phase===phase&&x.arm===(phase==='cpu'?'F':'J'))
  assert(x.prepared===true&&x.checkedReload===true&&x.cuda===false&&Number.isSafeInteger(x.forwards)&&x.forwards>0)
  assert.equal(x.status,'research_inputs_verified')
  assert.equal(x.executionState,'completed','CPU terminal cannot be registered')
  assert.deepEqual(x.calls,x.runId===id&&phase==='reload'?{G:28,D:0,native:36}:expectedCalls(0))
  assert.equal(x.forwards,x.calls.G)
}
const controls=['remove002','move002','size002','remove036','remove038','renumber','type002']
export function expectedCalls(pairs,ordinary=0){
  const shared=2+3,local=7,extra=controls.length
  const G=shared+extra+1,native=local+extra+3
  if(!pairs)return {G:G+2,D:0,native:native+2} // partition and replay
  return {G:2*pairs+G+ordinary*(shared+3),D:3*pairs,native:3*pairs+native+ordinary*(local+3)}
}
function verifyArrays(hashes,expanded){
  const names=read(checked(read(policy).inputs.budgetAudit)).arrays
  const expected=names.filter(x=>expanded||!(/^(native_|ground_|ctl_|soil_)/.test(x))||x.includes('remove'))
  assert.deepEqual(Object.keys(hashes).sort(),expected.sort())
  for(const value of Object.values(hashes))assert(/^[a-f0-9]{64}$/.test(value))
}
// Decode only sealed, lossless CHW observations. The evaluation regions never
// enter a model input. Distinct sites, not channels, determine applicability.
export function decodeObservation(raw,hashes,parent){
  let pos=4+raw.readUInt32LE(0)
  const entries=JSON.parse(raw.subarray(4,pos)),out=Object.create(null)
  for(const [name,shape,mode,length,digest] of entries){
    const [c,h,w]=shape,n=h*w,total=c*n
    assert(shape.length===3&&c===3&&((h===128&&w===128)||(h===192&&w===256)))
    assert(!out[name]&&digest===hashes[name]&&Number.isSafeInteger(length)&&length>0)
    const bytes=inflateSync(raw.subarray(pos,pos+length),{maxOutputLength:4*total})
    assert.equal(bytes.length,4*total)
    pos+=length
    const east=mode.startsWith('east:')
    const base=mode==='xy'?null:mode.startsWith('@')?parent?.[mode.slice(1)]:out[east?mode.slice(5):mode]
    if(mode!=='xy')assert.equal(base?.length,total)
    const anchor=base&&new Uint32Array(base.buffer)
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
function neighborDrift(frame,{windows,footprints},expanded){
  for(const key of ['002','036','038','012'])assert(footprints[key])
  for(const box of Object.values(footprints)){
    const [x,y,w,h]=box
    assert(box.length===4&&box.every(Number.isSafeInteger)&&x>=0&&y>=0&&w>0&&h>0&&x+w<=1024&&y+h<=768)
  }
  const failures=[]
  let max=0,worst=null,checks=0
  for(const name of controls.filter(k=>expanded||k.startsWith('remove'))){
    const target=name.endsWith('036')?'036':name.endsWith('038')?'038':'002'
    const [x0,y0]=windows[target]
    assert(Number.isInteger(x0)&&Number.isInteger(y0)&&x0>=0&&y0>=0&&x0<=896&&y0<=640)
    for(const scale of [1,4]){
      const a=frame[scale===1?target:'fit'],b=frame[(scale===1?'native_':'ctl_')+name]
      assert(a.length===(scale===1?128*128:256*192)*3&&b.length===a.length)
      if(name==='renumber'){
        let peak=0
        const n=a.length/3
        for(let i=0;i<n;i++)peak=Math.max(peak,(Math.abs(a[i]-b[i])+Math.abs(a[i+n]-b[i+n])+Math.abs(a[i+n*2]-b[i+n*2]))/3)
        if(driftViolation(peak,true))failures.push({name,key:'all',scale,peak})
      }
    }
    for(const [key,[x,y,w,h]] of Object.entries(footprints)){
      if(key===target)continue
      for(const scale of [1,4]){
        const a=frame[scale===1?target:'fit'],b=frame[(scale===1?'native_':'ctl_')+name],n=a.length/3
        let sum=0,count=0
        for(let v=y;v<y+h;v++)for(let u=x;u<x+w;u++){
          if(scale===1&&(u<x0+12||v<y0+12||u>=x0+116||v>=y0+116))continue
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
export function researchShape(mode,segments){
  assert(['observe','single','paired'].includes(mode))
  if(mode==='observe')assert.deepEqual(segments,[0])
  else assert([1,2].includes(segments.length)&&segments.every(n=>Number.isInteger(n)&&n>0&&n<=10))
  const arms=mode==='paired'?['F','J']:['J']
  const end=segments.reduce((a,n)=>a+n,10)
  const stops=segments.map((_,i)=>10+segments.slice(0,i+1).reduce((a,b)=>a+b,0))
  const observations=[...new Set([10,11,15,20,25,30,...stops,...stops.map((n,i)=>n-segments[i]+1)])]
    .filter(n=>n<=end).sort((a,b)=>a-b)
  return {mode,segments,arms,observations,stops,pairsPerArm:end-10,budget:(end-10)*arms.length}
}
export function successorOptions(cost,remaining){
  const {cpuMs,windowMs,bytes,slots,unknown}=remaining
  const enough=(a,b)=>Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=b&&b>0
  const options=cost.map(plan=>{
    const {mode,segments,jobsMs,peak,production,review,closing,evidence,safety}=plan
    const shape=researchShape(mode,segments)
    const required=production+review*segments.length+closing
    const causes=[]
    if(!evidence||!Array.isArray(jobsMs)||jobsMs.length!==segments.length||
      !jobsMs.every(ms=>Number.isSafeInteger(ms)&&ms>0))causes.push('unmeasured')
    else if(jobsMs.some(ms=>Math.ceil(ms*11/10)>840000))causes.push('job')
    if(!shape.arms.every(k=>safety?.[k]===true))causes.push('zero')
    if(!enough(Math.min(windowMs,1800000),segments.length*(840000+review)+closing))causes.push('window')
    if(![production,review,closing].every(n=>Number.isSafeInteger(n)&&n>0)||
      !enough(Math.min(cpuMs,300000),required))causes.push('cpu')
    if(!enough(bytes,peak)||peak<72*mib)causes.push('storage')
    if(!enough(slots,1))causes.push('consumed')
    if(unknown!==0&&shape.budget)causes.push('unknown')
    return {...shape,causes,jobsMs,evidence,required,peak}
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
  offer('components',rockSupport===0?null:'no-direct-counterexample')
  offer('geometry',null)
  offer('protection',unsafe?null:'no-drift')
  offer('preflight',null)
  offer('managed',!known?'unknown-update':!plans?.next?'no-eligible-shape':null)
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

function preparedSafety(cpu,reload,policyRow){
  assert.deepEqual(cpu.common,reload.common)
  const zones=read(checked(policyRow.inputs.zones))
  assert.equal(checked(cpu.common),file('cpu','result').replace('result.json','frame-10.bin'))
  const baseline=decodeObservation(fs.readFileSync(cpu.common.path),cpu.arrays)
  assert.deepEqual(researchScores(baseline,zones).neighbors.failures,[])
  assert.deepEqual(Object.keys(reload.effective).sort(),arms)
  for(const k of arms){
    const x=reload.effective[k]
    assert.deepEqual(x.switches,policyRow.switches[k])
    assert.equal(x.baseline,'effective')
    assert.equal(x.arm,k)
    assert.equal(checked(x.arrays),dir+'/reload/frame-'+k+'-zero.bin')
    assert.deepEqual(read(dir+'/reload/obs-'+k+'-zero.json'),x)
    verifyArrays(x.hashes,true)
    const scores=researchScores(decodeObservation(fs.readFileSync(x.arrays.path),x.hashes,baseline),zones)
    assert.deepEqual(scores.neighbors.failures,[])
  }
}

function stageEvidence(policyRow){
  const zones=read(checked(policyRow.inputs.zones))
  const extract=(obs,parent)=>decodeObservation(fs.readFileSync(checked(obs.arrays)),obs.hashes,parent)
  const initial=extract(read(member(arms[0],10))),common=researchScores(initial,zones)
  return arms.map(k=>{
    const zero=read(group(k,10)+'obs-zero.json')
    const start=researchScores(extract(zero,initial),zones)
    const sequence=points.filter(n=>n>10&&n<=firstEnd).map(step=>({
      step,scores:researchScores(extract(read(member(k,step)),initial),zones,step===firstEnd)
    }))
    const end=sequence.at(-1)?.scores??start
    return {arm:k,start,end,vsB10:learningEvidence(common,end),
      ...successorEvidence([{step:'common',scores:common},{step:'zero',scores:start},...sequence]),
      learning:learningEvidence(start,end).learning,vsZero:learningEvidence(start,end)}
  })
}

// Observation only. A selected analysis can run with update accounting unavailable.
export function processSuccessors(state,handlers){
  const history=[],done=[...state.done]
  for(;;){
    const decision=successorDecision({...state,done})
    const key=decision.next
    if(!key||!Object.hasOwn(handlers,key))return {history,...decision}
    const result=handlers[key]()
    assert(result&&typeof result==='object'&&!result.then)
    history.push({key,result})
    done.push(key)
  }
}

export function rockComponents(frame,zones){
  const rows=[]
  for(const {key,scale,positions} of zones.cells.filter(x=>x.key!=='002')){
    const suffix=scale===1?key:'',n=scale===1?16384:49152
    const [ground,typed,base,final]=['terrain'+suffix,'typed'+suffix,'base'+suffix,scale===1?key:'fit'].map(k=>frame[k])
    assert([ground,typed,base,final].every(x=>x?.length===3*n))
    let peak=0
    const samples=positions.map(([i,w,,r,g,b])=>{
      const luma=y=>.2126*y[i]+.7152*y[i+n]+.0722*y[i+n*2]
      const mix=(j,d)=>{
        const g=Math.max(1e-5,Math.min(1-1e-5,ground[j]))
        return 1/(1+Math.exp(-d)*(1-g)/g)
      }
      const layer=x=>.2126*mix(i,x[i])+.7152*mix(i+n,x[i+n])+.0722*mix(i+2*n,x[i+2*n])
      for(let j=i;j<3*n;j+=n)peak=Math.max(peak,Math.abs(mix(j,typed[j]+base[j])-final[j]))
      return {ref:.2126*r+.7152*g+.0722*b,w,levels:[luma(ground),layer(typed),layer(base),luma(final)]}
    }).sort((a,b)=>a.ref-b.ref)
    assert(peak<1e-5&&samples.length>=4)
    const mean=(list,col)=>list.reduce((s,x)=>s+x.w*x.levels[col],0)/list.reduce((s,x)=>s+x.w,0)
    const q=Math.floor(samples.length/4)
    rows.push({key,scale,peak,direction:[0,1,2,3].map(i=>mean(samples.slice(-q),i)-mean(samples.slice(0,q),i))})
  }
  assert.equal(rows.length,4)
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
  return processSuccessors(state,{
    'safety-replay':()=>evidence.firstFailure,
    components:()=>({common:rockComponents(original,zones),endpoint:rockComponents(extract('J/obs-20',original),zones)}),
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
  assert.deepEqual(b.calls.diagnostic,{appearance:12,compose:14})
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
function boundVariants(){
  const pkg=read(checked(read(policy).inputs.parentPackage))
  assert.equal(pkg.policy.sha256,read(policy).inputs.previousPolicy.sha256)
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
export function confirmedCounts(arm){
  const counts={G:0,D:0}
  for(let k=11;k<=finalEnd;k++)for(const key of ['D','G']){
    const prefix=group(arm,k)+k+'-'+key
    if(fs.existsSync(prefix+'-confirmed.json')){
      const x=read(prefix+'-confirmed.json')
      assert(x.runId===id&&x.step===k&&x.key===key&&counts[key]===k-11)
      assert.equal(checked(x.intent),prefix+'-intent.json')
      const intent=read(x.intent.path)
      assert(intent.runId===id&&intent.key===key&&intent.step===k&&intent.pid===x.pid)
      const stage=k<=firstEnd?'first':'last'
      assert.equal(x.pid,read(file(stage,'accepted')).pid)
      assert.deepEqual(x.completed,{D:k,G:key==='D'?k-1:k})
      assert.equal(dispatchState(dir+'/'+stage),'dispatched')
      assert.equal(checked(intent.ticket),file(k<=firstEnd?'first':'last','ticket'))
      counts[key]++
    }else if(fs.existsSync(prefix+'-intent.json'))counts[key]=null
  }
  return counts
}
function terminalCounts(k,failed){
  try{return confirmedCounts(k)}
  catch(error){
    if(!failed)throw error
    return {G:null,D:null,计数状态:'无法验证确认收据'}
  }
}
function verify(phase,row){
  const first=phase==='first',end=first?firstEnd:finalEnd,begin=first?10:firstEnd
  for(const arm of arms){
    const x=row.arms[arm]
    assert(x.checkedReload&&x.end===end&&x.arm===arm&&x.inherited===parent&&
      x.armPin===sha(ref(policy).sha256+arm))
    const detail=false
    assert.equal(x.treatment,read(policy).trainable[arm])
    if(first){
      assert(x.probe.passed&&x.probe.optimizerUpdates===0&&x.probe.arm===arm&&x.probe.detail===detail)
      assert.deepEqual(x.probe.parent,x.parent)
    }
    const common=read(member(arm,10)),zeroPath=group(arm,10)+'obs-zero.json',zero=read(zeroPath)
    assert.deepEqual(x.baseline,machineReference(member(arm,10)))
    assert.deepEqual(x.zero,machineReference(zeroPath))
    assert.deepEqual(x.endpoint,machineReference(member(arm,end)))
    assert.deepEqual(common.hashes,read(member(arms[0],10)).hashes)
    assert(zero.step===10&&zero.arm===arm&&zero.detail===detail&&zero.baseline==='effective')
    assert.deepEqual(zero.state,x.parent)
    assert.deepEqual(zero.switches,read(policy).switches[arm])
    {
      assert.equal(checked(zero.arrays),group(arm,10)+'frame-zero.bin')
      for(const key of ['fit','002'])assert.notEqual(zero.hashes[key],common.hashes[key])
    }
    verifyArrays(zero.hashes,true)
    zero.images.forEach(checked)
    assert.deepEqual(x.calls,expectedCalls(end-begin,points.filter(n=>n>begin&&n<end).length))
    assert.equal(x.start,begin)
    assert.deepEqual(x.entranceCalls,first?{G:27,D:3,native:34}:{G:13,D:0,native:17})
    assert.deepEqual(x.reloadCalls,{G:13,D:0,native:17})
    assert.deepEqual(read(group(arm,end)+'arm.json'),x)
    assert.equal(checked(x.checkpoint),group(arm,end)+'research.pt.z')
    const ticket=read(file(phase,'ticket'))
    assert.deepEqual(ticket.policy,machineReference(policy))
    assert.equal(ticket.runId,id)
    assert.equal(ticket.phase,phase)
    assert.deepEqual(read(group(arm,end)+'started.json').ticket,machineReference(file(phase,'ticket')))
    assert.deepEqual(x.counts,{generator:end,discriminator:end})
    assert.deepEqual(confirmedCounts(arm),{D:end-10,G:end-10})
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
      verifyArrays(frame.hashes,[10,firstEnd,finalEnd].includes(k))
      checked(frame.arrays)
      frame.images.forEach(checked)
    }
  }
  assert.deepEqual(Object.keys(row.arms).sort(),arms)
  if(arms.length===2)assert.deepEqual(row.arms.F.parent,row.arms.J.parent)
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
export function studyStatus(location,armNames,stopAt=30,split=20){
  assert(Array.isArray(armNames)&&armNames.length&&new Set(armNames).size===armNames.length)
  assert(armNames.every(k=>k==='J'||k==='F'))
  assert(Number.isInteger(stopAt)&&stopAt>=10&&stopAt<=30&&Number.isInteger(split)&&split>=10&&split<=stopAt)
  const runId=location.split('/').at(-1),exists=k=>fs.existsSync(location+'/'+k)
  const consumed=exists('package.json')||exists('controller-started.json')||exists('cpu/dispatch-intent.json')
  const gpuClaimed=exists('controller-started.json')
  const phases=Object.fromEntries(['cpu','reload','first','review-first','last','review-last']
    .map(name=>[name,dispatchState(location+'/'+name)]))
  const updates={D:0,G:0,unknown:[]},seen=new Set()
  for(const arm of armNames){
    let gap=false
    for(let step=11;step<=stopAt;step++)for(const key of ['D','G']){
      const phase=step<=split?'first':'last',prefix=phase+'/'+arm+'/'+step+'-'+key
      const intent=prefix+'-intent.json',proof=prefix+'-confirmed.json'
      if(!exists(intent)&&!exists(proof)){gap=true;continue}
      try{
        assert(!gap&&phases[phase]==='dispatched')
        const folder=location+'/'+phase,confirm=read(location+'/'+proof)
        assert.equal(checked(confirm.intent),location+'/'+intent)
        const original=read(location+'/'+intent)
        assert.equal(checked(original.ticket),folder+'/ticket.json')
        for(const item of [original,confirm]){
          assert(item.runId===runId&&item.step===step&&item.key===key&&item.pid===read(folder+'/accepted.json').pid)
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

export function outcome(depth,status,phase,reason){
  const success=status==='completed',pending=status==='running'
  const last=phase==='last',blocked=status==='blocked'
  if(success)assert.equal(depth,last?finalEnd:firstEnd)
  if(!pending&&!(success&&last))assert(reason)
  const stage=blocked?'未执行':pending?(last?'执行中':'待判定'):!last?'未执行':
    success?'已完成':depth===null?'未知':'中止'
  return {计划深度:finalEnd,已达深度:depth,续段:stage,停止原因:reason,
    结论:pending?'受管对照进行中':blocked?'该臂未开始':success?
      (last?'完成两段对照，尚待能力验收':'仅完成首段，续段未执行'):
      depth===null?'对照停止，深度未确认':'对照停止，仅记录确认进度'}
}
const stageKeys=['both','failure','storage','jobs','time','cumulative','cpu','finite','learning','neighbors',
  'stable','state','signal','cleanup','unconsumed','active']
export function verifyContinuation(gate){
  assert.equal(gate.eligible,true)
  assert.deepEqual(Object.keys(gate.gates).sort(),[...stageKeys].sort())
  assert(stageKeys.every(k=>gate.gates[k]===true))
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
      elapsed*1000+840000+audit.cpuAllocationMs.review+audit.cpuAllocationMs.closing<=1800000}
}

export function gateReason(gates){
  const stopped=Object.keys(gates).filter(k=>gates[k]!==true)
  if(!stopped.length)return null
  if(stopped.includes('active'))return '已取消'
  if(stopped.some(k=>['finite','state','cleanup','unconsumed'].includes(k)))return '状态或安全门未过 '+stopped.join('、')
  if(stopped.some(k=>['signal','stable','learning','neighbors'].includes(k)))return '学习信号或退化门未过 '+stopped.join('、')
  return '续段资源门未过 '+stopped.join('、')
}

export async function independenceStudy(mode,api){
  if(mode==='hd-read'){console.log(JSON.stringify({previous:studyStatus(dir.replace(id,retained.at(-1)),['J']),historical:replaySuccessor(),records:fs.existsSync(obs)?readback():[],...studyStatus(dir,arms,finalEnd,firstEnd),dispatch:stages.map(k=>dispatchState(dir+'/'+k))}));return}
  const b=read(policy),audit=read(checked(b.inputs.budgetAudit))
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
      updates:0,budget:per?shape.pairsPerArm:kind==='research'?shape.budget:0,
      metrics:{模式:shape.mode,实验包:id,实验组:group,父断点:parent,D:0,G:0,整图目标:'256×192',整图预测:'256×192',局部来源:'1024×768',
        局部目标:'128×128',局部预测:'128×128',局部窗口:'128×128',训练对象:'164/002、036、038',保持地图:'157、166、177'},
      images:[],resources:{},loss:{}}
  }
  const tracked=stages.flatMap(k=>[k,'review-'+k])
  const links=k=>['charge','result','ownership','ticket','failure','error','sealed','dispatch-intent','accepted','elapsed'].map(n=>file(k,n))
  function prepared(start){
    const x=row('offline_diagnostic','-offline',start.utc,'父断点与隔离复核','completed')
    const cpu=read(file('cpu','result')),reload=read(file('reload','result'))
    checkPreparationReceipt(cpu,'cpu')
    checkPreparationReceipt(reload,'reload')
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
      checkPreparationReceipt(x,name)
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
    verifyContinuation(gate)
    return continuation
  }
  function recheck(phase,elapsed){
    const {current,history}=usage()
    assert(successorRoom(current,history,0,mib),'research stage storage')
    if(phase.startsWith('review-')){
      assert(!fs.existsSync(file(phase,'ticket')))
      const stage=phase.slice(7)
      assert.equal(dispatchState(dir+'/'+stage),'dispatched')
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
      checkPreparationReceipt(x,name)
      checked(seal.receipt)
      assert.equal(checked(read(checked(x.ticket)).package),dir+'/package.json')
    }
    if(second){
      const gate=read(checked(stageDecision()))
      assert.equal(checked(gate.first),file('first','sealed'))
      assert.equal(dispatchState(dir+'/first'),'dispatched')
      verify('first',read(checked(read(gate.first.path).result)))
      validateReview('first')
    }
  }
  function review(phase,x){
    const stage=phase.slice(7),first=stage==='first'
    const seal=read(file(stage,'sealed')),prior=read(checked(seal.result))
    assert(x.pid!==prior.pid&&x.checkedReload&&x.optimizerUpdates===0&&x.cuda===false&&
      x.status==='research_endpoint_verified'&&x.executionState==='completed')
    assert.equal(checked(x.source),file(stage,'sealed'))
    for(const k of arms){
      const a=x.arms[k],source=prior.arms[k]
      assert.equal(a.end,first?firstEnd:finalEnd)
      assert.deepEqual(a.checkpoint,source.checkpoint)
      checked(a.checkpoint)
      assert.equal(a.detail,false)
      for(const name of ['zero','baseline','endpoint'])assert.deepEqual(a[name],source[name])
      assert.deepEqual(a.frame,read(member(k,a.end)).arrays)
      checked(a.frame)
      assert.deepEqual(a.state,source.endStates)
      assert.deepEqual(a.calls,{G:1,D:0,native:1})
      for(const key of ['fit','002']){
        assert(Number.isFinite(a.errors[key])&&a.errors[key]>=0&&a.errors[key]<1e-5)
        assert(/^[a-f0-9]{64}$/.test(a.outputs[key]))
      }
    }
  }
  function validateReview(stage){
    const phase='review-'+stage,seal=read(file(phase,'sealed'))
    assert(seal.owned.cleanup&&read(file(phase,'charge')).chargedMs<=b.reviewMs)
    checked(seal.receipt)
    review(phase,read(checked(seal.result)))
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
    Object.assign(x.metrics,progress.metrics,f,{累计对数:!started||f.G===null?null:10+f.G,指标步:progress.observed??null,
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
    x.images=frames.flatMap(path=>read(path).images)
    return project(x,terminal?[...tracked.flatMap(links),...frames,...stages.flatMap(n=>[dir+'/'+n+'/'+k+'/arm.json']),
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
    const x=row('research','',start.utc,'自然对象单路学习 · '+(phase==='first'?'首段':'续段'),status)
    const a=arms.map(k=>terminalCounts(k,status==='failed_closed'))
    for(const key of ['D','G'])x.metrics[key]=a.some(r=>r[key]===null)?null:a.reduce((sum,r)=>sum+r[key],0)
    totals(x.metrics)
    x.updates=x.metrics.G
    const depth=a.some((r,i)=>r.G===null||!fs.existsSync(group(arms[i],10)+'started.json'))?null:10+Math.min(...a.map(r=>r.G))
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
    const actual=reviseContinuation(audit,estimate.elapsed,Object.values(row.arms),
      (arm,k)=>JSON.parse(inflateSync(fs.readFileSync(group(arm,k)+'step-'+k+'.json.z'))))
    estimate.revised=actual
    estimate.gates.jobs&&=actual.eligible
    const measured=stageEvidence(b)
    const changes=arms.flatMap(k=>{
      const first=read(member(k,10)),last=read(member(k,firstEnd))
      const zero=read(group(k,10)+'obs-zero.json')
      return [first,zero].map(base=>['body002','body036','body038','mapMAE','held157','held166','held177'].map(t=>last.metrics[t]-base.metrics[t]))
    })
    const gates={...estimate.gates,finite:changes.flat().every(Number.isFinite),
      learning:measured.some(x=>x.learning),neighbors:measured.every(x=>x.protected),
      stable:changes.every(x=>x.slice(0,3).filter(y=>y>0.02).length<2&&x.slice(0,3).every(y=>y<=8/255)&&x.slice(3).every(y=>y<=4/255)),
      state:arms.every(k=>row.arms[k].checkedReload&&row.arms[k].probe.passed),
      signal:arms.every(k=>row.arms[k].after.G.some((x,i)=>x.weight!==row.arms[k].before.G[i].weight)),
      cleanup:read(seal.path).owned.cleanup===true,unconsumed:!fs.existsSync(file('last','ticket')),
      active:!fs.existsSync(dir+'/cancel')}
    const eligible=Object.values(gates).every(Boolean)
    reason=gateReason(gates)
    write(dir+'/continuation.json',{...estimate,gates,eligible,first:seal,changes,measured,reason,semantic:'UNKNOWN',acceptance:false})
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
    write(terminal,{runId:id,status,executionState:status,record,package:ref(dir+'/package.json'),
      error:failure?.message??null,trainingGranted:false,evidence,dispatch,reason,
      elapsedMs:Math.ceil(performance.now()-start.ms),stages:tracked.flatMap(links).filter(fs.existsSync).map(ref)})
    if(commit)await commit(null,terminal,!failure)
    project(record,[terminal,dir+'/package.json',file('cpu','result'),dir+'/budget.json',dir+'/continuation.json'])
    assert.equal(readback().length,arms.length+3)
    console.log(JSON.stringify(record))
    if(failure)throw failure
  }
  return managedStudy(mode,{...api,write},{id,dir,policy,worker,installation,hd:{spatial:true,independent:true,
    boundVariants,checkPreparationReceipt,dispatchState,stageDecision,recheck,prepared,preparationFailed,admit,verify,review,seal:validateReview,continueStudy,live,close}})
}

