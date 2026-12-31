// Independent observer. No training commands, reservation APIs or formal locks.
import fs from 'node:fs'
import os from 'node:os'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
import {randomBytes,sign} from 'node:crypto'
import {spawn} from 'node:child_process'
import {setTimeout as wait} from 'node:timers/promises'
import {publishFileAtomic} from './lib/atomic-file-publication.mjs'
import {launchProjectCommandBackground,validateProjectCommandBackgroundReceipt} from './lib/ai-painter-autonomous-background-launcher-v1.mjs'
import {ensureStage4V2MachineTicketIssuer} from './lib/ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs'
import {policy,policyFile,numericPolicy,previousPolicy,continuationPolicy,source,chain,verifyCommit,snapshot,pad,nextFrame,verifyImage,pin,
  checked,storePath,sha,json,historicalAudit,observerBudget,observerGate,keyRoot,observerPayload,
  verifyObserverBinding,observerRestart} from './lib/native-stage0-painting.mjs'

const p=policy(),out=p.output,root=p.runRoot
const worker='ml/ai-painter/scripts/native_stage0_map164_diagnostic.py'
const guard='ml/ai-painter/scripts/native_stage0_painting_guard.py'
const runnerPath='scripts/run-native-stage0-painting.mjs'
const programs=[runnerPath,'scripts/lib/native-stage0-painting.mjs',worker,guard,
  'scripts/lib/atomic-file-publication.mjs','scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs',
  'scripts/lib/ai-painter-exactly-once-background-spawn-v1.mjs','scripts/lib/ai-painter-stage4-v2-readonly-gpu-ticket-v1.mjs',
  'scripts/lib/natural-world-evolution-input.mjs','src/server/local-backup/native-stage0-v30-recovery-status.mjs']
const clock=()=>new Date().toISOString()
const runId=()=>randomBytes(16).toString('hex')
const optional=file=>fs.existsSync(file)?json(file):null
function size(dir,seen=new Set()){
  let total=0
  for(const entry of fs.readdirSync(dir)){
    const path=dir+'/'+entry,st=fs.lstatSync(path,{bigint:true})
    assert(!st.isSymbolicLink())
    if(st.isDirectory()){total+=size(path,seen);continue}
    assert(st.isFile())
    const id=st.dev+':'+st.ino
    if(!seen.has(id))total+=Number(st.size)
    seen.add(id)
  }
  return total
}
const area=()=>{const st=fs.statfsSync(out);return st.bavail*st.bsize}
function save(path,data,exclusive=true){
  const b=Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))
  assert(path.startsWith(out+'/')&&b.length<=p.frameCapBytes)
  assert((size(out)+size(storePath(numericPolicy())))+2*b.length<=p.outputCapBytes&&area()>p.diskFloor+2*b.length)
  publishFileAtomic(path,b,{exclusive})
  assert.equal(pin(path).sha256,sha(b))
}
function keep(path,data){
  if(!fs.existsSync(path))save(path,data)
  const bytes=Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))
  checked({path,sha256:sha(bytes)},path)
}
function binding(){
  const {body,opening,permit,activeReplacement}=source(p,true)
  const authority=body.request.owner,owner=json(authority.path)
  assert.equal(authority.sha256,p.ownerSha256)
  assert.deepEqual([owner.runId,owner.executionId,owner.approval.normal.start,owner.approval.normal.end],
    [p.runId,'owner-1699',840,p.frames*p.pairs])
  assert.deepEqual([body.executionId,body.startPair],['owner-1699-r4',p.firstPair-p.pairs])
  const frames=chain(p,body),anchor=frames[body.startPair/p.pairs-1]
  assert.deepEqual(anchor.checkpoint,body.checkpoint)
  verifyCommit(p,anchor,frames)
  const profile={taskId:p.taskId,kind:p.schema,dispatch:p.dispatch,permit,authority,owner:p.owner,
    policy:pin(policyFile),resourceLedger:pin(p.ledger),numericRevision:body.numericRevision,migration:body.migration,
    carry:p.carry,formalPrograms:activeReplacement?json(activeReplacement.path).body.programsSha256:body.programsSha256,...(activeReplacement?{activeReplacement}:{}),history:historicalAudit(p,frames),
    interpreter:body.interpreter,files:programs.map(pin),contract:sha(Buffer.from(JSON.stringify(p))),sample:p.sample.id,
    control:'read-only independent CPU; no formal reservation or runtime dependency',
    normalJobs:p.normalJobs,replacementJobs:p.replacementJobs,maximumJobs:p.maximumJobs,
    totalWorkerCpuSeconds:p.totalWorkerCpuSeconds,totalWorkerWallMs:p.maximumJobs*p.wallMs,
    workingSetCap:p.workingSetCap,perJobBytes:p.jobBytes,frameReserve:p.normalJobs*p.frameCapBytes,
    management:p.managementBytes,totalBytes:p.outputCapBytes}
  const id=sha(Buffer.from(JSON.stringify(profile)))
  return {profile,body,opening,id,registration:out+'/binding-'+id+'.json',signature:out+'/binding-'+id+'.sig.json'}
}
function readback(){
  storePath(p)
  const b=binding()
  const profile=json(b.registration)
  assert.deepEqual(profile,b.profile)
  verifyObserverBinding(p,b.id,profile)
  return b
}
function issue(){
  const b=binding()
  fs.mkdirSync(out,{recursive:true})
  storePath(p)
  keep(b.registration,b.profile)
  if(!fs.existsSync(b.signature)){
    const {privateKey,issuer}=ensureStage4V2MachineTicketIssuer({projectRoot:process.cwd(),machineKeyRoot:keyRoot})
    assert.equal(issuer.protectedPrivateKey.protectionScheme,'windows_dpapi_local_machine_v1')
    assert.equal(issuer.protectedPrivateKey.plaintextPersistenceAllowed,false)
    save(b.signature,{signature:sign(null,observerPayload(b.id,p),privateKey).toString('base64')})
  }
  const confirmed=readback()
  return {id:confirmed.id,registration:pin(confirmed.registration),signature:pin(confirmed.signature)}
}
const stops=[root,numericPolicy().runRoot,continuationPolicy().runRoot,previousPolicy().runRoot,root.split('/continuations/')[0]].map(dir=>dir+'/stop.json')
const stopped=b=>stops.some(file=>fs.existsSync(file))||optional(out+'/stop-observer.json')?.id===b.id
function activeGate(b){
  assert(b.opening,'formal continuation has not been accepted')
  const terminal=optional(root+'/terminal.json')
  const state=optional(root+'/runtime-state.json')
  const gate=observerGate(p,{opening:b.opening,terminal,now:Date.now(),free:os.freemem(),
    availableDisk:area(),used:(size(out)+size(storePath(numericPolicy()))),loadDrop:state?.forecast?.observedDropBytes,
    loadRequired:state?.forecast?.requiredBytes,stopped:stopped(b)})
  if(!terminal&&state?.status==='waiting_resources'&&!state.consecutive&&Date.now()-Date.parse(state.atUtc)<45000&&gate.ok){
    gate.ok=false
    gate.reason='正式训练正在等待资源，优先满足训练'+(state.shortfallBytes?'，尚缺 '+Math.ceil(state.shortfallBytes/2**20)+' MiB':'')
  }
  return gate
}
async function execute(b,f,q,bytes,gate,dir,request){
  const env={SystemRoot:process.env.SystemRoot,PATH:process.env.SystemRoot+'\\System32',CUDA_VISIBLE_DEVICES:'',
    CUDA_DEVICE_ORDER:'PCI_BUS_ID',CUDA_CACHE_DISABLE:'1',OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',
    MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1',VECLIB_MAXIMUM_THREADS:'1',BLIS_NUM_THREADS:'1',
    V30_NUMERIC_REVISION:b.profile.numericRevision,V30_DIAGNOSTIC_READER:pin(worker).sha256,V30_PARENT_PID:String(process.pid),
    V30_LOAD_RESERVE:String(gate.drop+p.controllerReserve),V30_CHECKPOINT_BYTES:String(bytes.length),
    V30_PAIR:String(f.pair),V30_CHECKPOINT_SHA256:f.checkpoint.sha256,V30_GENERATOR_SHA256:q.generatorStateSha256}
  const child=spawn(b.body.interpreter.path,['-I','-B','-S',guard],{env,windowsHide:true,stdio:'pipe'})
  const stdout=[],stderr=[]
  let bytesOut=0,error=null,minimumFree=gate.free,admitted=false
  const kill=reason=>{if(!error){error=reason;child.kill()}}
  const timeout=setTimeout(()=>kill('诊断作业超时'),p.wallMs)
  function protect(){
    const free=os.freemem()
    minimumFree=Math.min(minimumFree,free)
    if(free<p.hostEntryGiB*2**30+gate.drop+p.controllerReserve)kill('内存下降，优先保障正式训练')
    if(stopped(b))kill('已收到停止指令')
  }
  const interval=setInterval(()=>{try{protect()}catch{kill('无法复核资源保护状态')}},250)
  for(const [s,chunks] of [[child.stdout,stdout],[child.stderr,stderr]])s.on('data',data=>{
    bytesOut+=data.length
    if(bytesOut>p.frameCapBytes)return kill('诊断输出越界')
    chunks.push(data)
    if(s===child.stderr&&!admitted&&!error&&Buffer.concat(stderr).toString().includes('V30_READY_FORWARD')){
      try{
        protect()
        if(error)return
        save(dir+'/intent.json',{request,pid:child.pid,at:clock(),pair:f.pair})
        admitted=true
        child.stdin.end('1')
      }catch{kill('前向意图未能持久登记')}
    }
  })
  child.on('error',e=>{error=e.code})
  child.stdin.on('error',()=>{})
  const closed=new Promise(resolve=>child.once('close',(code,signal)=>resolve({code,signal})))
  child.stdin.write(bytes)
  const exit=await closed
  clearInterval(interval);clearTimeout(timeout)
  const err=Buffer.concat(stderr).toString()
  const marker=err.split(/\r?\n/).find(l=>l.startsWith('V30_CPU_JOB '))
  const observation={...exit,pid:child.pid,error,closedAt:clock(),minimumFree,
    beganForward:err.includes('V30_BEGIN_FORWARD'),stderrSha256:sha(Buffer.from(err)),bytesOut}
  if(exit.code!==0||error||!marker||!admitted||!observation.beganForward)
    return {observation,reason:error||err.trim().split(/\r?\n/).at(-1)?.slice(-350)||'诊断作业异常退出',trace:err.slice(-12500)}
  observation.job=JSON.parse(marker.slice('V30_CPU_JOB '.length))
  return {observation,payload:JSON.parse(Buffer.concat(stdout))}
}

function publish(f,q,id,payload,observation,admission){
  const {target,prediction,heat,...metrics}=payload
  const job=observation.job
  assert(job.pid===observation.pid&&job.priority==='idle'&&job.processCap===1&&job.limit===p.jobBytes)
  assert(job.workingSetCap===p.workingSetCap&&job.freeCommitBeforeLoad>2**31)
  assert(job.committedPeak<=p.jobBytes&&job.cpuSeconds<=p.cpuSeconds)
  assert.equal(metrics.generatorForwards,1)
  assert.equal(metrics.numericRevision,p.numericRevision)
  assert.deepEqual([metrics.pair,metrics.checkpointSha256,metrics.modelSha256,metrics.sampleId],
    [f.pair,f.checkpoint.sha256,q.generatorStateSha256,p.sample.id])
  assert.deepEqual({...metrics.operands,image:p.sample.input.image},p.sample.input)
  assert.equal(metrics.conditionSha256,p.sample.input.conditions)
  assert.deepEqual(metrics.objects.map(x=>x.id),['002','036','038'])
  assert(Number.isFinite(metrics.mae)&&metrics.mae>=0&&metrics.mae<=1)
  const dir=out+'/frames/'+pad(f.n),images={}
  const buffers={target:Buffer.from(target,'base64'),prediction:Buffer.from(prediction,'base64'),heat:Buffer.from(heat,'base64')}
  const fixed={input:metrics.inputSha256,target:sha(buffers.target),sample:metrics.sampleId,boxes:metrics.objects.map(x=>x.box)}
  assert.deepEqual(json(previousPolicy().output+'/input.json'),fixed)
  keep(out+'/input.json',fixed)
  let total=0
  for(const [kind,buf] of Object.entries(buffers)){
    verifyImage(buf,sha(buf));total+=buf.length
    assert(total<=p.frameCapBytes-32768)
    const path=kind==='target'?out+'/target.png':dir+'/'+kind+'.png'
    keep(path,buf)
    images[kind]=pin(path)
    assert.equal(images[kind].sha256,sha(buf))
  }
  keep(dir+'/frame.json',{...metrics,epoch:f.epoch,at:f.at,drawnAt:observation.closedAt,seal:f.seal,images,
    execution:id,admission,observation,mode:'CPU FP32 eval',updates:0})
}

// Keep the result before any image publication. A restart can finish the same
// write transaction without invoking Python again, even after a partial publish.
function settle(row,frames){
  const {dir,ad,request,intent}=row
  const f=frames[ad.pair/p.pairs-1]
  const result=optional(dir+'/outcome.json')
  let end
  if(!result){
    end={request,ok:false,provenBeforeForward:!intent,status:intent?'unknown':'before_forward',
      reason:intent?'观察服务中断，前向消费未知，禁止重算':'观察服务在签发前向凭据前退出'}
  }else{
    const {payload,observation,wallMs,reason,trace}=result
    assert.deepEqual(result.request,request)
    const summary={request,observation,wallMs,outcome:pin(dir+'/outcome.json')}
    if(!payload){
      const before=!intent&&!observation.beganForward
      end={...summary,ok:false,provenBeforeForward:before,status:before?'before_forward':'failed_after_intent',reason,trace}
    }else{
      assert(intent&&intent.pid===observation.pid&&observation.beganForward&&observation.code===0)
      try{
        publish(f,verifyCommit(p,f,frames),ad.id,payload,observation,request)
        end={...summary,ok:true,status:'verified',commit:pin(out+'/frames/'+pad(f.n)+'/frame.json')}
      }catch(err){
        if(err.code!=='ERR_ASSERTION')throw err
        end={...summary,ok:false,provenBeforeForward:false,status:'verification_failed',
          reason:'预测结果校验失败，禁止重算 '+err.message.slice(0,180)}
      }
    }
  }
  save(dir+'/end.json',end)
  return end
}
function loadRows(frames,recover=false){
  const path=out+'/attempts'
  if(!fs.existsSync(path))return []
  const rows=[],signatures=new Set()
  for(const name of fs.readdirSync(path)){
    assert(/^\d\d-[a-f0-9]{64}-\d\d$/.test(name))
    const dir=path+'/'+name
    if(!fs.existsSync(dir+'/request.json')){
      // A crash during atomic publication cannot have started a worker.
      assert(fs.readdirSync(dir).every(f=>f.startsWith('request.json.')&&f.endsWith('.tmp')))
      continue
    }
    const request=pin(dir+'/request.json'),ad=json(request.path)
    const intent=optional(dir+'/intent.json'),end=optional(dir+'/end.json')
    const f=frames[ad.pair/p.pairs-1]
    assert.equal(name,pad(f.n)+'-'+ad.id+'-'+pad(ad.job))
    assert.equal(ad.numericRevision,p.numericRevision)
    assert.deepEqual(ad.checkpoint,f.checkpoint)
    assert.deepEqual(ad.seal,f.seal)
    assert.deepEqual(ad.ledger,pin(out+'/binding-'+ad.id+'.json'))
    if(!signatures.has(ad.id)){
      verifyObserverBinding(p,ad.id,json(ad.ledger.path))
      signatures.add(ad.id)
    }
    if(intent)assert.deepEqual(intent.request,request)
    if(end){
      assert.deepEqual(end.request,request)
      if(end.ok)checked(end.commit,out+'/frames/'+pad(f.n)+'/frame.json')
    }
    rows.push({dir,request,ad,intent,end})
  }
  rows.sort((a,b)=>a.ad.job-b.ad.job)
  for(const [i,row] of rows.entries()){
    assert.equal(row.ad.job,i+1)
    assert.deepEqual(row.ad.previous,i?pin(rows[i-1].dir+'/end.json'):null)
    if(!row.end&&recover)row.end=settle(row,frames)
  }
  return rows
}
async function draw(b,f,frames,rows){
  const q=verifyCommit(p,f,frames)
  const bytes=snapshot(f)
  const gate=activeGate(b)
  if(!gate.ok)return
  const job=rows.length+1
  const dir=out+'/attempts/'+pad(f.n)+'-'+b.id+'-'+pad(job)
  const ad={taskId:p.taskId,numericRevision:b.profile.numericRevision,id:b.id,job,at:clock(),pair:f.pair,gate,checkpoint:f.checkpoint,
    previous:rows.length?pin(rows.at(-1).dir+'/end.json'):null,seal:f.seal,ledger:pin(b.registration),generator:q.generatorStateSha256}
  save(dir+'/request.json',ad)
  const request=pin(dir+'/request.json')
  const begin=performance.now()
  const result=await execute(b,f,q,bytes,gate,dir,request)
  save(dir+'/outcome.json',{...result,request,wallMs:Math.round(performance.now()-begin)})
  return settle({dir,ad,request,intent:optional(dir+'/intent.json')},frames)
}

function queue(b,frames,recover=false){
  const rows=loadRows(frames,recover)
  const {spent,...usage}=observerBudget(p,rows)
  const blocked=[]
  // Do not burn all four replacements on an identical unresolved failure.
  for(const {ad,end} of rows){
    const bindingFault=end?.reason?.includes('diagnostic containment or binding failed')
    if(ad.id===b.id&&end?.provenBeforeForward&&!end.reason.startsWith('内存下降')&&
      (bindingFault||rows.some(r=>r.ad.id===ad.id&&r.ad.pair===ad.pair&&
        r.ad.job<ad.job&&r.end?.reason===end.reason))){
      blocked.push(ad.pair)
      spent.add(ad.pair)
    }
  }
  const pending=frames.filter(f=>f.pair>=p.firstPair&&!spent.has(f.pair)).map(f=>f.pair)
  const f=nextFrame(frames,spent,p.firstPair)
  const gate=activeGate(b)
  const details={...usage,numericRevision:p.numericRevision,carry:p.carry,blocked,pending,gate,committed:frames.at(-1)?.pair,
    lastDrawn:rows.filter(r=>r.end?.ok).at(-1)?.ad.pair}
  return {rows,f,gate,details}
}
async function watch(b,who){
  const set=(status,details={})=>{
    const state={...who,status,numericRevision:p.numericRevision,at:clock(),...details}
    save(out+'/status.json',state,false)
    if(status==='ended'||status==='failed')save(out+'/runs/'+who.run+'-end.json',state)
  }
  try{
    for(;;){
      const frames=chain(p,b.body)
      const {rows,f,gate,details}=queue(b,frames,true)
      if(gate.stopped||gate.expired||details.jobs>=p.maximumJobs||(!details.pending.length&&gate.ended)){
        const reason=gate.reason??(details.jobs>=p.maximumJobs?'观察作业额度已用尽':
          details.uncertain.length||details.blocked.length||details.exhausted.length?'队列处理结束，存在无法安全补绘的节点':'正式训练已结束，观察队列已处理')
        set('ended',{...details,reason})
        return
      }
      if(f&&gate.ok){
        assert.equal(readback().id,b.id)
        set('drawing',{...details,pair:f.pair})
        const end=await draw(b,f,frames,rows)
        if(end?.ok)continue
        if(end)set('deferred',{...details,pair:f.pair,reason:end.reason,nextCheckUtc:new Date(Date.now()+p.pollMs).toISOString()})
      }else{
        const missing=!f&&details.pending.length>0
        const reason=missing?'受保护的检查点实体缺失':f?gate.reason:undefined
        set(f||missing?'deferred':'watching',{...details,reason,pair:f?.pair??details.pending[0],
          nextCheckUtc:new Date(Date.now()+p.pollMs).toISOString()})
      }
      await wait(p.pollMs)
    }
  }catch(err){
    set('failed',{reason:'观察服务异常退出',cause:err.message.slice(0,250)})
    throw err
  }
}


function args(b,run,action){
  assert.match(run,/^[a-f0-9]{32}$/)
  const prefix=action==='--watch'?'map164-':'monitor164-'
  return {root:process.cwd(),runnerPath,launchIdentity:prefix+b.id.slice(0,24)+'-'+run,
    receiptRoot:out+'/launches',runnerArgs:[action,b.id,run]}
}
const launchFile=options=>options.receiptRoot+'/'+options.launchIdentity+'/launch-receipt.json'
function launch(b,action){
  const gate=activeGate(b)
  assert(!gate.expired&&!gate.stopped&&gate.used+p.managementBytes<p.outputCapBytes&&
    gate.availableDisk>p.diskFloor+p.managementBytes,'observer launch budget or stop')
  const run=runId(),options=args(b,run,action)
  const receipt=launchProjectCommandBackground(options)
  return {id:b.id,run,processId:receipt.processId,launch:launchFile(options)}
}
function alive(pid){
  try{process.kill(pid,0);return true}catch(err){if(err.code==='ESRCH')return false;throw err}
}
// A detached low-priority parent can replace an exited reader. Unique launches
// keep all receipts. Restarting does not change deadlines or the admission log.
async function monitor(b,who){
  let lastCause
  for(let i=0;i<=p.automaticRestarts;i++){
    const next=launch(b,'--watch')
    save(out+'/runs/'+who.run+'-'+pad(i)+'.json',{...next,monitor:who.launch,at:clock()})
    while(alive(next.processId)){
      await wait(5000)
      if(Date.now()>Math.min(Date.parse(p.totalDeadlineUtc),Date.parse(b.opening.runDeadlineUtc)+p.terminalDrainMs))return
    }
    const end=optional(out+'/runs/'+next.run+'-end.json')
    const {restart,cause}=observerRestart(p,lastCause,end,i)
    if(!restart){
      if(cause)throw Error(cause)
      return
    }
    lastCause=cause
    await wait(p.pollMs)
    const gate=activeGate(b)
    if(gate.stopped||gate.expired)return
  }
}
async function managed(action){
  os.setPriority(os.constants.priority.PRIORITY_LOW)
  const b=readback(),run=process.argv[4]
  assert(b.opening)
  assert.equal(process.argv[3],b.id)
  const options=args(b,run,action)
  const path=launchFile(options)
  for(let n=0;n<60&&!fs.existsSync(path);n++)await wait(500)
  const receipt=json(path)
  validateProjectCommandBackgroundReceipt({...options,receipt})
  assert.equal(receipt.processId,process.pid)
  // Windows releases the pipe with its owner. Never delete or reuse a stale
  // training lock. This lease spans all observer program versions.
  const lease=createServer(socket=>socket.destroy())
  await new Promise((resolve,reject)=>{
    lease.once('error',reject)
    lease.listen({path:'\\\\.\\pipe\\ai-painter-v30-map164-'+action.slice(2),exclusive:true},resolve)
  })
  try{
    const who={id:b.id,run,pid:process.pid,started:clock(),launch:pin(path)}
    save(out+'/runs/'+run+'.json',who)
    if(action==='--monitor')await monitor(b,who)
    else await watch(b,who)
  }finally{lease.close()}
}
const action=process.argv[2]
if(action==='--issue'){
  console.log(JSON.stringify(issue()))
}else if(action==='--start'){
  const b=readback()
  assert(b.opening,'waiting for the formal continuation acceptance')
  console.log(JSON.stringify(launch(b,'--monitor')))
}else if(action==='--watch'||action==='--monitor'){
  await managed(action)
}else if(action==='--status'){
  const {body}=source(p),frames=chain(p,body)
  const history=historicalAudit(p,frames)
  const report={history,committed:frames.at(-1)?.pair}
  if(p.numericRevision&&body.root===root&&fs.existsSync(out)){
    const b=readback()
    Object.assign(report,{binding:b.id,...queue(b,frames).details,status:optional(out+'/status.json')})
  }
  console.log(JSON.stringify(report))
}else throw Error('unknown observer command')
