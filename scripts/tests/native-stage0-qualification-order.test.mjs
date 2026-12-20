// Offline fixture. No installed worker, production runtime, or production credentials.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import test from 'node:test'

const self=fileURLToPath(import.meta.url)
const repo=path.resolve(path.dirname(self),'../..')
const child=process.argv[2]==='compete'
const root=child?process.cwd():fs.mkdtempSync(path.join(os.tmpdir(),'native-order-test-'))
if(!child){
  fs.mkdirSync(path.join(root,'.runtime'))
  fs.writeFileSync(path.join(root,'test-only'),'no-worker',{flag:'wx'})
  process.chdir(root)
}
assert.equal(fs.readFileSync('test-only','utf8'),'no-worker')
const q=await import('../lib/native-stage0-qualification.mjs')
const order=await import('../lib/native-stage0-qualification-order.mjs')
const {BASELINE_SELECTION,BASELINE_IDENTITY}=await import('../lib/natural-world-baseline-proof.mjs')
const bind=file=>{
  const b=fs.readFileSync(file)
  return {path:file,sha256:createHash('sha256').update(b).digest('hex'),bytes:b.length}
}
const put=(file,value)=>{
  fs.mkdirSync(path.dirname(file),{recursive:true})
  fs.writeFileSync(file,JSON.stringify(value),{flag:'wx'})
  return bind(file)
}
const base='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v30.json'
const installed=()=>({base:bind(base),package:bind(q.manifest)})
function setup(){
  fs.mkdirSync(path.dirname(base),{recursive:true})
  fs.copyFileSync(path.join(repo,base),base)
  const name='.runtime/ai-painter/native-stage0-formal-training/'+q.candidate
  const terminal=put(name+'/terminal.json',{runId:q.candidate,status:'failed_closed',sealedSegments:1,sealedPairs:24})
  const event=put(name+'/events/terminal.json',{eventId:'terminal',source:terminal,runId:q.candidate,status:'failed_closed'})
  const proof=put('.runtime/test-proof.json',{schemaVersion:'natural-world-baseline-compatibility-proof-v1'})
  const baseline=put(BASELINE_SELECTION,{schemaVersion:'natural-world-baseline-compatibility-selection-v1',
    identity:BASELINE_IDENTITY,deliveryId:q.request.taskId,proofRef:proof})
  const plan=put('docs/game-world-generation/CURRENT_EXECUTION_GUIDE_20260710.md',
    {id:'PLAN-02-005',moduleId:'2',dependsOn:['PLAN-02-003']})
  put(q.manifest,{testOnly:true,base:bind(base),request:q.request,candidate:q.candidate,
    orderPath:q.orderPath,source:{plan,event,proof,baseline}})
}
function race(){
  return new Promise((resolve,reject)=>{
    const env={...process.env}
    delete env.NODE_TEST_CONTEXT
    const p=spawn(process.execPath,[self,'compete'],{cwd:root,env,windowsHide:true,timeout:30000})
    let err=''
    p.stderr.on('data',b=>{err+=b})
    p.on('error',reject)
    p.on('close',code=>[0,3].includes(code)?resolve(code):reject(Error(err)))
  })
}
if(child){
  try{order.registerTaskOrder(installed())}
  catch(error){
    if(error.code!=='EEXIST'&&!error.message.includes('already requested'))throw error
    process.exitCode=3
  }
}else{
  test('qualification binds the actual deferred profiles, imported helpers and upstream producer',()=>{
    const real=JSON.parse(fs.readFileSync(path.join(repo,q.manifest)))
    const paths=[
      "ml/ai-painter/scripts/painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1.py",
      "ml/ai-painter/scripts/painter_stage4_support_terrain_gradient_training_profile_v1.py",
      "ml/ai-painter/src/ai_painter/complete_world/checkpoint_metadata.py",
      "ml/ai-painter/src/ai_painter/complete_world/decode1_entry_capability_ids.py",
      "ml/ai-painter/src/ai_painter/complete_world/object_support_terrain_gradient_device_v1.py",
      "ml/ai-painter/src/ai_painter/complete_world/stage4_v24_candidate_contract.py",
      "ml/ai-painter/src/ai_painter/complete_world/state_restoration.py"
    ]
    paths.push('scripts/lib/native-stage0-qualification-order.mjs')
    for(const name of paths){
      const rows=real.dependencies.filter(r=>r.path===name)
      assert.equal(rows.length,1,name)
      const b=fs.readFileSync(path.join(repo,name))
      assert.equal(rows[0].sha256,createHash('sha256').update(b).digest('hex'))
      assert.equal(rows[0].bytes,b.length)
    }
  })
  setup()
  test('task origin, stale packages, deployment, concurrent one-shot order and tampering',async()=>{
    const pack=installed()
    assert.throws(()=>order.registerTaskOrder(pack),/deploy/)
    assert(!fs.existsSync(q.orderPath))
    assert.throws(()=>order.initializeTaskIssuer({...pack,package:{...pack.package,sha256:'0'.repeat(64)}}))
    assert(!fs.existsSync(order.keyRoot))
    const first=order.initializeTaskIssuer(pack)
    assert.deepEqual(order.initializeTaskIssuer(pack),first)
    assert.deepEqual((await Promise.all([race(),race()])).sort(),[0,3])
    const bound=q.bindOrder(pack)
    assert.equal(bound.issuerSha256,first.issuerSha256)
    assert.equal(bound.window.requiredMs,3300000)
    q.checkWindow(bound.window,bound.window.lastStart)
    assert.throws(()=>q.checkWindow(bound.window,bound.window.lastStart+1))
    const requestPath=order.keyRoot+'-work-request.json'
    const request=fs.readFileSync(requestPath)
    fs.appendFileSync(requestPath,' ')
    assert.throws(()=>q.bindOrder(pack),/work request bytes changed/)
    fs.writeFileSync(requestPath,request)
    const original=fs.readFileSync(q.orderPath)
    const changed=JSON.parse(original)
    changed.body.issued++
    fs.writeFileSync(q.orderPath,JSON.stringify(changed))
    assert.throws(()=>q.bindOrder(pack),/untrusted/)
    fs.writeFileSync(q.orderPath,original)
    fs.appendFileSync(BASELINE_SELECTION,' ')
    assert.throws(()=>q.bindOrder(pack))
    fs.writeFileSync(BASELINE_SELECTION,fs.readFileSync(BASELINE_SELECTION).subarray(0,-1))
    fs.renameSync(q.orderPath,q.orderPath+'.moved')
    assert.throws(()=>order.registerTaskOrder(pack),/already requested/)
    assert(!fs.existsSync(q.root))
    fs.renameSync(q.orderPath+'.moved',q.orderPath)
    const admission={atUtc:new Date().toISOString(),fixture:'no-worker'}
    const id=q.issue(bound,undefined,admission)
    const owner={pid:process.pid,created:new Date().toISOString(),machine:'isolated'}
    assert.equal(q.consume(id,bound,owner,admission),true)
    assert.equal(q.consume(id,bound,owner,admission),false)
    assert.equal(q.snapshot(id).events.filter(e=>e.kind==='consumed').length,1)
    q.fail(id,owner,new Error('isolated test stops before dispatch'),{cleanup:null})
    const status=q.control('--qualification-status',[],()=>assert.fail('unexpected phase'))
    assert.equal(status.state,'failed_closed')
    assert.equal(status.accepted,0)
    assert.equal(status.consumed,true)
    assert.equal(status.trainingGranted,false)
  })
  test.after(()=>{
    process.chdir(repo)
    assert.equal(path.dirname(root),path.resolve(os.tmpdir()))
    assert.equal(fs.realpathSync(root),root)
    assert.equal(fs.readFileSync(path.join(root,'test-only'),'utf8'),'no-worker')
    fs.rmSync(root,{recursive:true})
  })
}
