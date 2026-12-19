// Windows fault tests. Only the calculation and key material are fixture-specific.
// Launch explicitly with node --test --test-concurrency=1 scripts/tests/native-stage0-qualification.test.mjs
import assert from 'node:assert/strict'
import {spawn,spawnSync} from 'node:child_process'
import {createHash,generateKeyPairSync,createPrivateKey,sign} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import test from 'node:test'
import {runOwnedWorker} from '../lib/ai-painter-owned-worker-v1.mjs'

const self=fileURLToPath(import.meta.url)
const repo=path.resolve(path.dirname(self),'../..')
const entry=path.join(repo,'scripts/run-native-stage0-formal-training.mjs')
const fixture=path.join(repo,'ml/ai-painter/tests/test_native_stage0_qualification.py')
const read=f=>JSON.parse(fs.readFileSync(f))
const sha=b=>createHash('sha256').update(b).digest('hex')
const env={...process.env,CUDA_VISIBLE_DEVICES:'',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',NODE_NO_WARNINGS:'1'}
delete env.NODE_TEST_CONTEXT
const installed={base:{sha256:sha('cpu fixture')},package:{sha256:sha('isolated')}}
const mode=process.argv[2]
const tmp=mode?process.cwd():fs.mkdtempSync(path.join(os.tmpdir(),'stage0-q-'))
if(!mode){
  fs.writeFileSync(path.join(tmp,'fixture-only'),'cpu-qualification',{flag:'wx'})
  process.chdir(tmp)
  fs.mkdirSync('.runtime')
}
assert.equal(fs.readFileSync('fixture-only','utf8'),'cpu-qualification')
const q=await import('../lib/native-stage0-qualification.mjs')
const owner={pid:process.pid,created:new Date().toISOString(),machine:'fixture'}
function write(file,value){
  const b=Buffer.from(JSON.stringify(value))
  fs.writeFileSync(file,b,{flag:'wx',flush:true})
  return {path:file,bytes:b.length,sha256:sha(b)}
}
const encode=body=>Buffer.from(JSON.stringify(body))
function order(body,key){
  return {body,signature:sign(null,encode(body),key).toString('base64')}
}
const keyDir=path.dirname(q.orderPath)
if(!fs.existsSync(q.orderPath)){
  fs.mkdirSync(keyDir,{recursive:true})
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  fs.writeFileSync(keyDir+'/public-key.pem',publicKey.export({type:'spki',format:'pem'}),{flag:'wx'})
  const start=Date.now()-1000,deadline=start+3600000
  write(q.orderPath,order({request:q.request,version:1,...installed,maxAttempts:1,retries:0,
    start,issued:start,lastStart:start+300000,deadline,credentialExpiry:deadline,taskDeadline:deadline,overheadMs:1000},privateKey))
  env.FIXTURE_KEY=privateKey.export({type:'pkcs8',format:'pem'})
}
const pack=q.bindOrder(installed)
const issue=()=>q.issue(pack,()=>({privateKey:createPrivateKey(env.FIXTURE_KEY)}))
function command(args){
  const v=spawnSync(process.execPath,args,{cwd:process.cwd(),env,encoding:'utf8',windowsHide:true,timeout:30000})
  assert.equal(v.status,0,v.stderr)
  return JSON.parse(v.stdout)
}
const cli=(action,...args)=>command([entry,'--candidate',q.candidate,'--qualification-'+action,...args])
function compete(verb,id=''){
  return Promise.all([1,2].map(()=>new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[self,verb,id],{env,windowsHide:true,timeout:20000})
    let out='',err=''
    child.stdout.on('data',x=>{out+=x});child.stderr.on('data',x=>{err+=x})
    child.on('error',reject)
    child.on('close',code=>{
      if(code!==0)return reject(new Error(err))
      try{resolve(JSON.parse(out))}catch(e){reject(e)}
    })
  })))
}
const folder=phase=>q.root+'/'+phase+'-'+pack.base.sha256
function ref(f){
  const data=fs.readFileSync(f)
  return {path:f,bytes:data.length,sha256:sha(data)}
}
function stage(id,phase){
  const dir=folder(phase)
  fs.mkdirSync(dir)
  const prior=q.phases[q.phases.indexOf(phase)-1]
  const previousPhase=prior?ref(folder(prior)+'/terminal.json'):null
  return write(dir+'/ticket.json',{phase,attempt:id,runId:q.candidate,
    orderSha256:pack.orderSha256,issuedAtUtc:new Date().toISOString(),deadlineUtc:new Date(Date.now()+60000).toISOString(),
    policy:pack.base,package:pack.package,previousPhase})
}
function publish(id,phase,ticket,validate=()=>{}){
  const dir=folder(phase)
  return q.publish(id,owner,phase,expected=>{
    assert.equal(ticket.sha256,expected)
    validate()
    const meta={ticket,status:'completed',attempt:id,package:pack.package}
    if(phase==='pair'||phase==='restore')return meta
    // The CPU fault fixture substitutes only prior numerical operands and proofs.
    const samples=phase==='cpu'?[]:Array.from({length:24},(_,index)=>({
      index,proof:write(dir+'/sample-'+index+'.json',{index,fixture:true})}))
    return {...meta,ownership:write(dir+'/ownership.json',{fixture:true}),
      heartbeat:write(dir+'/heartbeat.json',{fixture:true}),result:write(dir+'/result.json',{samples})}
  },t=>write(folder(phase)+'/terminal.json',t))
}
function start(){
  const id=issue()
  assert(q.consume(id,pack,owner))
  return id
}
function prepare(){
  const id=start()
  for(const p of q.phases.slice(0,3)){
    const ticket=stage(id,p)
    q.dispatch(id,owner,p,ticket,()=>{})
    publish(id,p,ticket)
  }
  return id
}
function fresh(label){
  const dir=path.join(tmp,label)
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir,'fixture-only'),'cpu-qualification')
  fs.mkdirSync(path.join(dir,'.runtime'))
  return commandIn(dir,['case',label])
}
function commandIn(dir,args){
  const v=spawnSync(process.execPath,[self,...args],{cwd:dir,env,encoding:'utf8',windowsHide:true,timeout:140000})
  assert.equal(v.status,0,v.stderr+' '+v.stdout)
  console.log(v.stdout.trim())
}
async function job(id,phase,point){
  const dir=folder(phase),ticket=stage(id,phase)
  const python=read(path.join(repo,'data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v30.json')).service.interpreter
  const args=['-I','-B',fixture,dir,point]
  assert.equal(sha(fs.readFileSync(python.path)),python.sha256)
  let receipt,error,signal,stopSent=false
  try{
    const result=await q.dispatch(id,owner,phase,ticket,()=>runOwnedWorker(python.path,args,{cwd:process.cwd(),env,timeout:45000,
      abortReason(){
        if(!fs.existsSync(dir+'/sync.json'))return null
        signal=read(dir+'/sync.json')
        if(point==='before_pair'&&!stopSent){
          assert(!fs.existsSync(q.root+'/opening.json'))
          cli('stop',id);stopSent=true
        }
        if(point==='before_pair')return q.snapshot(id).state==='stopping'?'qualification stop':null
        return 'controlled termination after '+point
      }}))
    receipt=result.ownedReceipt
  }catch(e){error=e;receipt=e.ownedReceipt}
  assert(receipt,error?.stack)
  write(dir+'/receipt.json',receipt)
  const exit=q.checkedOwner(receipt,sha(JSON.stringify(args)),python.sha256,process.pid)
  assert(!fs.existsSync('.runtime/ai-painter/owned-worker-guards/active.json'))
  if(error){
    assert(signal,error.stack+' '+error.stderr)
    assert.equal(signal.pid,receipt.proof.rootPid)
    assert.equal(signal.point,point)
    assert.notEqual(exit.exitCode,0)
    assert.equal(error.code,'ABORT_ERR')
    if(point==='before_confirmation')assert.deepEqual(signal.values,[4,7])
    if(point==='after_result')assert(fs.existsSync(dir+'/result.json'))
    q.fail(id,owner,error,{...exit,receipt,command:sha(JSON.stringify(args)),executable:python.sha256})
    assert(!fs.existsSync(dir+'/terminal.json'))
    assert(!q.consume(id,pack,owner))
    assert.throws(()=>q.dispatch(id,owner,'restore',ticket,()=>assert.fail()))
    return {signal,exit,stopSent,command:[python.path,...args]}
  }
  assert.equal(exit.exitCode,0)
  assert.equal(point,'normal')
  publish(id,phase,ticket,()=>q.checkCounts(q.snapshot(id),read(dir+'/result.json'),read(dir+'/heartbeat.json')))
  return {exit,command:[python.path,...args]}
}

const expected={during_restore:[1,1],before_pair:[0,0],before_confirmation:[null,0],after_D:[1,0],after_G:[1,1],after_result:[1,1],normal:[1,1]}
const view=()=>q.control('--qualification-status',[],()=>{})
if(mode==='issue')console.log(JSON.stringify(issue()))
else if(mode==='consume')console.log(JSON.stringify(q.consume(process.argv[3],pack,owner)))
else if(mode==='read')console.log(JSON.stringify(view()))
else if(mode==='owner-exit'){
  const id=issue()
  assert(q.consume(id,pack,q.ownerIdentity()))
  console.log(JSON.stringify({id,pid:process.pid}))
}else if(mode==='window-boundary'){
  const id=issue()
  const issued=q.snapshot(id).issue.issued
  Date.now=()=>issued-1
  assert.throws(()=>q.consume(id,pack,owner),/clock reversal|issuance window/)
  assert.equal(q.snapshot(id).owner,null)
  command([self,'expired',id])
  assert.equal(view().state,'stopped')
  fs.renameSync(q.root,q.root+'-retained')
  assert.equal(view().state,'unresolved')
  assert.throws(issue,/previous issuance unresolved/)
  assert.equal(read(keyDir+'/independent-issue.json').id,id)
}else if(mode==='expired'){
  const id=process.argv[3]
  Date.now=()=>pack.window.deadline+86400000
  assert.equal(view().windowState,'expired')
  assert.throws(()=>q.consume(id,pack,owner),/issuance window/)
  assert.equal(q.control('--qualification-stop',[id],()=>{}).state,'stopped')
  assert.equal(view().consumed,false)
  console.log(JSON.stringify(view()))
}else if(mode==='crash-boundary'){
  const id=issue()
  write(q.root+'/claim.json',{id})
  assert.equal(view().state,'unresolved')
  assert.equal(cli('run',id).state,'unresolved')
  assert.equal(cli('recover',id).state,'interrupted')
  assert(!q.consume(id,pack,owner))
  console.log(JSON.stringify({id,refused:true}))
}else if(mode==='issue-boundary'){
  fs.mkdirSync(q.root,{recursive:true})
  write(q.root+'/issue.json',{fixture:true})
  assert.equal(cli('status').state,'unresolved')
  assert.throws(issue,/previous issuance unresolved/)
  assert.equal(cli('status').state,'unresolved')
  console.log(JSON.stringify({unresolved:true}))
}else if(mode==='recover'){
  const {id,pid}=command([self,'owner-exit'])
  const recovery=cli('recover',id)
  assert.equal(recovery.state,'interrupted')
  assert.equal(recovery.cleanup,null)
  assert.equal(cli('run',id).state,'interrupted')
  assert(!q.consume(id,pack,owner))
  console.log(JSON.stringify({pid,id,recovery}))
}else if(mode==='reject'){
  assert.throws(()=>q.issue({...pack,window:{start:0,lastStart:1,deadline:2}}),/order changed/)
  assert.throws(()=>q.issue(pack),/issuer.json|ENOENT/)
  assert(!fs.existsSync(q.root))
  for(const p of ['current-execution-registry/writer.claim.json','owned-worker-guards/reboot-recovery.claim.json']){
    const marker='.runtime/ai-painter/'+p
    fs.mkdirSync(path.dirname(marker),{recursive:true})
    write(marker,{unresolved:true})
    assert.throws(issue,/resource conflict/)
    assert(!fs.existsSync(q.root))
    fs.renameSync(marker,marker+'.retained')
  }
  const id=start(),ticket=stage(id,'cpu')
  q.dispatch(id,owner,'cpu',ticket,()=>{})
  const output=folder('cpu')+'/result.json'
  assert.throws(()=>publish(id,'cpu',ticket,()=>read(output)),/ENOENT/)
  const expected=write(output,{optimizerUpdates:0})
  fs.appendFileSync(output,' ')
  assert.throws(()=>publish(id,'cpu',ticket,()=>assert.deepEqual(ref(output),expected)))
  assert.throws(()=>publish(id,'cpu',ticket,()=>q.checkedOwner({cleanupConfirmed:false})))
  assert(!fs.existsSync(folder('cpu')+'/terminal.json'))
  assert.throws(()=>q.dispatch(id,owner,'gpu-first24',ticket,()=>{}))
  assert.equal(cli('stop',id).state,'stopping')
  assert.throws(()=>publish(id,'cpu',ticket))
  assert(!q.consume(id,pack,owner))
  console.log(JSON.stringify({id,refused:true}))
}else if(mode==='case'){
  const point=process.argv[3]
  const id=point==='before_pair'?start():prepare()
  const jobs=[await job(id,point==='before_pair'?'cpu':'pair',point==='during_restore'?'normal':point)]
  if(point==='normal'||point==='during_restore')jobs.push(await job(id,'restore',point))
  const result=command([self,'read'])
  assert.deepEqual([result.added.D,result.added.G],expected[point])
  assert.equal(result.state,point==='normal'?'completed':point==='before_pair'?'stopped':'failed_closed')
  assert.equal(result.cleanup,true)
  assert.equal(result.accepted,point==='normal'?5:point==='during_restore'?4:point==='before_pair'?0:3)
  assert.equal(result.trainingGranted,false)
  if(point==='normal')assert.deepEqual(result.restored,{D:1,G:1})
  console.log(JSON.stringify({point,id,jobs,result,dir:process.cwd()}))
  if(point==='after_G'){
    const p=folder('pair')+'/G-confirmed.json'
    fs.renameSync(p,p+'.withheld')
    assert.equal(command([self,'read']).added.G,null)
    fs.renameSync(p+'.withheld',p)
    const proof=folder('pair')+'/receipt.json'
    const cleanup=read(proof).observationPath
    fs.renameSync(cleanup,cleanup+'.withheld')
    assert.throws(view,/ENOENT/)
    fs.renameSync(cleanup+'.withheld',cleanup)
  }
  if(point==='normal'){
    const f=folder('cpu')+'/terminal.json'
    fs.appendFileSync(f,' ')
    assert.throws(view)
    assert(!q.consume(id,pack,owner))
  }
}else{
  test('separate issuers, consumers, idempotent stop and cross-attempt rejection',async()=>{
    console.log('isolated fixture '+tmp)
    const [a,b]=await compete('issue')
    assert.equal(a,b)
    assert.deepEqual((await compete('consume',a)).sort(),[false,true])
    assert.throws(()=>q.consume(a,{...pack,other:true},owner))
    assert.throws(()=>q.control('--qualification-stop',['a'.repeat(36)],()=>{}))
    assert.equal(q.snapshot(a).state,'running')
    assert.equal(cli('issue').id,a)
    assert.equal(cli('run',a).id,a)
    const stop=cli('stop',a)
    assert.deepEqual(cli('stop',a),stop)
    assert.equal(stop.state,'stopping')
    assert.equal(q.snapshot(a).events.filter(x=>x.kind==='consumed').length,1)
    assert.equal(q.snapshot(a).events.filter(x=>x.kind==='stop').length,1)
    assert(!q.consume(a,pack,owner))
    assert.throws(()=>q.dispatch(a,owner,'cpu',{sha256:'bad'},()=>{}))
  })
  test('authenticated task, effective expiry, overhead, rollback and latest instant',()=>{
    const {publicKey,privateKey}=generateKeyPairSync('ed25519')
    const start=Date.UTC(2026,11,19,23,35),end=start+3600000
    const body={...read(q.orderPath).body,issued:start,start,lastStart:end,taskDeadline:end+1,
      credentialExpiry:end,deadline:end+2,overheadMs:5000}
    const resolve=b=>q.resolveWindow(order(b,privateKey),publicKey,installed)
    const w=resolve(body)
    assert.equal(w.deadline,end)
    assert.equal(w.lastStart,end-3005000)
    q.checkWindow(w,w.lastStart)
    for(const tick of [start-1,w.lastStart+1,end,end+86400000])assert.throws(()=>q.checkWindow(w,tick))
    for(const change of [{credentialExpiry:start+3000000},{issued:start+1},{retries:1},{overheadMs:0},
      {request:{...q.request,taskId:'other'}},{package:{}},{base:{}}])assert.throws(()=>resolve({...body,...change}))
    const forged=order(body,privateKey)
    forged.body.deadline++
    assert.throws(()=>q.resolveWindow(forged,publicKey,installed),/untrusted/)
    const forecast={observedDropBytes:42,minimumBytes:13*2**30,availableBytes:14*2**30}
    q.checkLoadRisk(forecast,forecast.minimumBytes+42)
    assert.throws(()=>q.checkLoadRisk(forecast,forecast.minimumBytes+41))
    assert.throws(()=>q.checkLoadRisk({...forecast,availableBytes:forecast.minimumBytes},15*2**30))
  })
  test('resource boundaries, reserve and wall clock',()=>{
    const inputs={now:1,deadline:2,free:13*2**30,disk:2*2**30,drift:0,entry:true,used:0}
    q.checkResources(inputs)
    for(const delta of [{free:inputs.free-1},{entry:false,free:10*2**30-1},{disk:inputs.disk-1},
      {now:2},{drift:-4000},{drift:4000},{used:64*2**20}]){
      assert.throws(()=>q.checkResources({...inputs,...delta}))
    }
    assert.throws(()=>q.checkedOwner({cleanupConfirmed:false},'','',1))
  })
  test('mismatched candidate, expired window, missing and corrupt output never publish success',()=>{
    assert.throws(()=>q.consume(q.snapshot().id,{base:{sha256:'other'}},owner))
    const base=path.join(tmp,'rejections')
    fs.mkdirSync(base)
    fs.mkdirSync(path.join(base,'.runtime'))
    fs.writeFileSync(path.join(base,'fixture-only'),'cpu-qualification')
    commandIn(base,['reject'])
  })
  for(const label of ['recover','issue-boundary','crash-boundary','window-boundary'])test('no replay after '+label,{skip:process.platform!=='win32'},()=>{
    const dir=path.join(tmp,label)
    fs.mkdirSync(dir)
    fs.mkdirSync(path.join(dir,'.runtime'))
    fs.writeFileSync(path.join(dir,'fixture-only'),'cpu-qualification')
    commandIn(dir,[label])
  })
  for(const point of Object.keys(expected))test('owned CPU '+point,{skip:process.platform!=='win32'},()=>fresh(point))
}
