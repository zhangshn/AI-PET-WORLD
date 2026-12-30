// Independent observer. No training commands, reservation APIs or formal locks.
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {publishFileAtomic} from './lib/atomic-file-publication.mjs'
import {launchProjectCommandBackground,validateProjectCommandBackgroundReceipt} from './lib/ai-painter-autonomous-background-launcher-v1.mjs'
import {policy,source,chain,verifyCommit,snapshot,pad,canLoad,nextFrame,verifyImage,pin,checked,storePath,sha,json} from './lib/native-stage0-painting.mjs'

const p=policy()
const out=p.output, root=p.runRoot
const workingSetCap=768*2**20
const worker='ml/ai-painter/scripts/native_stage0_map164_diagnostic.py'
const guard='ml/ai-painter/scripts/native_stage0_painting_guard.py'
const runnerPath='scripts/run-native-stage0-painting.mjs'
const programs=[runnerPath,'scripts/lib/native-stage0-painting.mjs',worker,guard,
  'scripts/lib/atomic-file-publication.mjs','scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs',
  'src/server/local-backup/native-stage0-v30-recovery-status.mjs']
const clock=()=>new Date().toISOString()
const size=dir=>fs.readdirSync(dir,{withFileTypes:true}).reduce((s,f)=>{
  assert(!f.isSymbolicLink())
  return s+(f.isDirectory()?size(dir+'/'+f.name):fs.statSync(dir+'/'+f.name).size)
},0)
const area=()=>{const st=fs.statfsSync(out);return st.bavail*st.bsize}
function save(path,data,exclusive=true){
  const b=Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))
  assert(path.startsWith(out+'/')&&b.length<=p.frameCapBytes)
  assert(size(out)+2*b.length<=p.outputCapBytes && area()>p.diskFloor+2*b.length)
  publishFileAtomic(path,b,{exclusive})
  assert.equal(pin(path).sha256,sha(b))
}
function binding(){
  const {body,opening}=source(p,true)
  checked(p.owner,p.owner.path)
  const files=programs.map(pin)
  const profile={taskId:p.taskId,kind:p.schema,dispatch:p.dispatch,owner:p.owner,formalPrograms:body.programsSha256,
    interpreter:body.interpreter,files,contract:sha(Buffer.from(JSON.stringify(p))),sample:p.sample.id,
    control:'read-only independent CPU; no formal reservation or runtime dependency',
    maximumJobs:p.maximumJobs,totalWorkerCpuSeconds:p.maximumJobs*p.cpuSeconds,totalWorkerWallMs:p.maximumJobs*p.wallMs,
    workingSetCap,perJobBytes:p.jobBytes,frameReserve:p.frames*p.frameCapBytes,management:p.managementBytes,totalBytes:p.outputCapBytes}
  const id=sha(Buffer.from(JSON.stringify(profile)))
  return {profile,body,opening,id,registration:out+'/binding-'+id+'.json'}
}
function readback(){
  const b=binding()
  assert.deepEqual(json(b.registration),b.profile)
  storePath(p)
  return b
}
const args=b=>({root:process.cwd(),runnerPath,launchIdentity:'map164-'+b.id.slice(0,24),
  receiptRoot:out+'/launches',runnerArgs:['--watch',b.id]})
const launchFile=b=>args(b).receiptRoot+'/'+args(b).launchIdentity+'/launch-receipt.json'
function activeGate(){
  // The formal host publishes the directory, ticket, launch and first
  // heartbeat in that order. Missing files during handoff are not a failure.
  try{return inspectGate()}catch(error){
    if(error.code==='ENOENT')return {ok:false,ended:false,waitingFor:'published segment'}
    throw error
  }
}
function inspectGate(){
  const ended=fs.existsSync(root+'/terminal.json')
  const latest=fs.readdirSync(root+'/segments').filter(x=>/^\d\d$/.test(x)).sort().at(-1)
  if(!latest)return {ok:false,ended:false,waitingFor:'segment'}
  const dir=root+'/segments/'+latest
  const start=json(root+'/events/start-'+latest+'.json')
  const drop=start.initial.workerEntryForecast.observedDropBytes
  const free=os.freemem()
  const result={free,drop,reservedResident:workingSetCap,forecast:free-workingSetCap-p.controllerReserve-drop,latest,ended,ok:false}
  if(!canLoad({...p,jobBytes:workingSetCap},free,drop)||area()<p.diskFloor+p.outputCapBytes||size(out)+p.frameCapBytes+p.managementBytes>p.outputCapBytes)return result
  if(ended){
    result.ok=!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json')
    return result
  }
  const h=json(dir+'/heartbeat.json'), ticket=json(dir+'/ticket.json')
  result.ok=h.runId===p.runId && h.segment===Number(latest)&&start.segment===h.segment&&
    h.completedInMemory.D>=ticket.startPair && h.completedInMemory.D<=ticket.startPair+p.earlySegmentPairs &&
    !fs.existsSync(root+'/stop.json') && !fs.existsSync(dir+'/ownership.json') &&
    Date.now()-Date.parse(h.utc)<20000 && Date.parse(ticket.segmentDeadlineUtc)-Date.now()>p.wallMs &&
    Date.parse(ticket.runDeadlineUtc)-Date.now()>p.wallMs
  return result
}
async function execute(b,bytes,gate){
  const env={SystemRoot:process.env.SystemRoot,PATH:process.env.SystemRoot+'\\System32',CUDA_VISIBLE_DEVICES:'',
    CUDA_DEVICE_ORDER:'PCI_BUS_ID',CUDA_CACHE_DISABLE:'1',OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',
    MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1',VECLIB_MAXIMUM_THREADS:'1',BLIS_NUM_THREADS:'1',
    V30_DIAGNOSTIC_READER:pin(worker).sha256}
  const child=spawn(b.body.interpreter.path,['-I','-B','-S',guard],{env,windowsHide:true,stdio:'pipe'})
  const stdout=[],stderr=[]
  let bytesOut=0,error=null,minimumFree=gate.free
  const kill=reason=>{if(!error){error=reason;child.kill()}}
  const timeout=setTimeout(()=>kill('diagnostic wall limit'),p.wallMs)
  const interval=setInterval(()=>{
    const free=os.freemem()
    minimumFree=Math.min(minimumFree,free)
    if(free<13*2**30+gate.drop+p.controllerReserve||(!gate.ended&&
       (fs.existsSync(root+'/segments/'+gate.latest+'/ownership.json')||fs.existsSync(root+'/terminal.json'))))kill('training priority')
  },250)
  for(const [s,chunks] of [[child.stdout,stdout],[child.stderr,stderr]])s.on('data',data=>{
    bytesOut+=data.length
    if(bytesOut>2*p.frameCapBytes)kill('output limit')
    else chunks.push(data)
  })
  child.on('error',e=>{error=e.code})
  child.stdin.on('error',()=>{})
  const closed=new Promise(resolve=>child.once('close',(code,signal)=>resolve({code,signal})))
  child.stdin.end(bytes)
  const exit=await closed
  clearInterval(interval);clearTimeout(timeout)
  const err=Buffer.concat(stderr).toString()
  const marker=err.split(/\r?\n/).find(l=>l.startsWith('V30_CPU_JOB '))
  const observation={...exit,pid:child.pid,error,closedAt:clock(),minimumFree,
    beganForward:err.includes('V30_BEGIN_FORWARD'),stderrSha256:sha(Buffer.from(err)),bytesOut}
  if(exit.code!==0||error||!marker)return {observation,reason:err.slice(-12500)}
  observation.job=JSON.parse(marker.slice('V30_CPU_JOB '.length))
  return {observation,buffer:Buffer.concat(stdout)}
}
function publish(f,q,b,payload,observation,admission){
  const {target,prediction,heat,...metrics}=payload
  const job=observation.job
  assert(job.pid===observation.pid&&job.priority==='idle'&&job.processCap===1&&job.limit===p.jobBytes)
  assert(job.workingSetCap===workingSetCap&&job.freeCommitBeforeLoad>2**31)
  assert(job.committedPeak<=p.jobBytes&&job.cpuSeconds<=p.cpuSeconds)
  assert.equal(metrics.generatorForwards,1)
  assert.deepEqual([metrics.pair,metrics.checkpointSha256,metrics.modelSha256,metrics.sampleId],
    [f.pair,f.checkpoint.sha256,q.generatorStateSha256,p.sample.id])
  assert.deepEqual({...metrics.operands,image:p.sample.input.image},p.sample.input)
  assert.equal(metrics.conditionSha256,p.sample.input.conditions)
  assert.deepEqual(metrics.objects.map(x=>x.id),['002','036','038'])
  assert(Number.isFinite(metrics.mae)&&metrics.mae>=0&&metrics.mae<=1)
  const dir=out+'/frames/'+pad(f.n),images={}
  const buffers={target:Buffer.from(target,'base64'),prediction:Buffer.from(prediction,'base64'),heat:Buffer.from(heat,'base64')}
  const fixed={input:metrics.inputSha256,target:sha(buffers.target),sample:metrics.sampleId,boxes:metrics.objects.map(x=>x.box)}
  if(!fs.existsSync(out+'/input.json'))save(out+'/input.json',fixed)
  assert.deepEqual(json(out+'/input.json'),fixed)
  let total=0
  for(const [kind,buf] of Object.entries(buffers)){
    verifyImage(buf,sha(buf));total+=buf.length
    assert(total<=p.frameCapBytes-32768)
    const path=kind==='target'?out+'/target.png':dir+'/'+kind+'.png'
    if(kind!=='target'||!fs.existsSync(path))save(path,buf)
    images[kind]=pin(path)
    assert.equal(images[kind].sha256,sha(buf))
  }
  save(dir+'/frame.json',{...metrics,epoch:f.epoch,at:f.at,drawnAt:clock(),seal:f.seal,images,
    execution:b.id,admission,observation,mode:'CPU FP32 eval',updates:0})
}

// One immutable job admission per attempt. A replacement reader can recover
// a known pre-forward failure only. Uncertain forwards remain charged.
function budget(id,inspect=false){
  const spent=new Set(),dir=out+'/attempts'
  const items=fs.existsSync(dir)?fs.readdirSync(dir):[]
  for(const name of items){
    const d=dir+'/'+name, ad=json(d+'/request.json')
    if(!fs.existsSync(d+'/end.json')){
      if(inspect){spent.add(ad.pair);continue}
      throw Error('unsettled CPU diagnostic attempt')
    }
    const end=json(d+'/end.json')
    if(end.ok||!end.provenBeforeForward||ad.id===id)spent.add(ad.pair)
  }
  return {spent,jobs:items.length}
}
async function draw(b,f,frames,gate){
  const q=verifyCommit(p,f,frames)
  const bytes=snapshot(f)
  const before=activeGate()
  if(!before.ok||before.latest!==gate.latest)return false
  const dir=out+'/attempts/'+pad(f.n)+'-'+b.id
  save(dir+'/request.json',{taskId:p.taskId,id:b.id,at:clock(),pair:f.pair,gate:before,checkpoint:f.checkpoint,
    seal:f.seal,ledger:pin(b.registration),generator:q.generatorStateSha256})
  const request=pin(dir+'/request.json')
  const begin=performance.now()
  const {observation,buffer,reason}=await execute(b,bytes,before)
  const summary={request,observation,wallMs:Math.round(performance.now()-begin)}
  if(!buffer){
    const provenBeforeForward=observation.code===1&&!observation.beganForward&&!observation.error&&
      reason.includes('Traceback')&&reason.includes('.py"')
    save(dir+'/end.json',{...summary,ok:false,reason,provenBeforeForward})
    throw Error('diagnostic worker stopped')
  }
  try{
    publish(f,q,b,JSON.parse(buffer),observation,request)
  }catch(err){
    save(dir+'/end.json',{...summary,ok:false,reason:String(err).slice(0,1000)})
    throw Error('output verification failed')
  }
  save(dir+'/end.json',{...summary,ok:true,commit:pin(out+'/frames/'+pad(f.n)+'/frame.json')})
  return true
}
async function watch(b){
  assert.equal(process.argv[3],b.id)
  const path=launchFile(b)
  for(let n=0;n<60&&!fs.existsSync(path);n++)await wait(500)
  const receipt=json(path)
  validateProjectCommandBackgroundReceipt({...args(b),receipt})
  assert.equal(receipt.processId,process.pid)
  const started=Date.now(),who={id:b.id,pid:process.pid,started:clock(),launch:pin(path)}
  save(out+'/runs/'+b.id+'.json',who)
  const set=(status,details={})=>save(out+'/status.json',{...who,status,at:clock(),...details},false)
  let last=0,lastStatus
  try{
    while(Date.now()-started<p.hostLimitMs){
      const {spent,jobs}=budget(b.id)
      const frames=chain(p,b.body)
      const f=nextFrame(frames,spent)
      const gate=activeGate()
      if(jobs>=p.maximumJobs||(!f&&gate.ended)){
        set('ended',{jobs});return
      }
      if(f&&gate.ok){
        set('drawing',{pair:f.pair,jobs})
        assert.equal(readback().id,b.id)
        try{
          if(await draw(b,f,frames,gate))set('watching',{jobs:jobs+1,lastDrawn:f.pair})
        }
        catch(err){if(err.code!=='ENOENT'||fs.existsSync(f.checkpoint.path))throw err}
        last=0
      }else{
        const status=f?'deferred':'watching'
        if(Date.now()-last>30000||status!==lastStatus){
          set(status,{jobs,gate,pair:f?.pair});last=Date.now();lastStatus=status
        }
      }
      if(fs.existsSync(out+'/stop-observer.json')&&json(out+'/stop-observer.json').id===b.id)break
      await wait(6000)
    }
    set('ended')
  }catch(err){
    set('failed',{cause:err.message.slice(0,250)})
    process.exitCode=1
  }
}
const action=process.argv[2]
if(action==='--issue'){
  const b=binding()
  fs.mkdirSync(out,{recursive:true});storePath(p)
  if(!fs.existsSync(b.registration))save(b.registration,b.profile)
  const confirmed=readback()
  console.log(JSON.stringify({id:confirmed.id,registration:pin(confirmed.registration),gate:activeGate()}))
}else if(action==='--start'){
  const b=readback()
  if(fs.existsSync(out+'/status.json')){
    const prev=json(out+'/status.json')
    assert(prev.status==='failed'||(prev.status==='ended'&&json(out+'/stop-observer.json').id===prev.id))
    assert.notEqual(prev.id,b.id)
    try{process.kill(prev.pid,0);throw Error('prior observer has not exited')}catch(e){assert.equal(e.code,'ESRCH')}
    save(out+'/runs/'+prev.id+'-'+prev.status+'.json',prev)
  }
  budget(b.id)
  assert(!fs.existsSync(launchFile(b)))
  const result=launchProjectCommandBackground(args(b))
  console.log(JSON.stringify({id:b.id,processId:result.processId,launch:launchFile(b)}))
}else if(action==='--watch'){
  os.setPriority(os.constants.priority.PRIORITY_LOW)
  await watch(readback())
}else if(action==='--status'){
  const b=readback()
  const {spent,jobs}=budget(b.id,true)
  console.log(JSON.stringify({binding:b.id,jobs,spent:[...spent],gate:activeGate(),status:json(out+'/status.json')}))
}else throw Error('unknown observer command')
