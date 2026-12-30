import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {id,nativeFit,creationGeometry,creationWindows,verifyCreationPlanes} from '../lib/ai-painter-b09-native-fit.mjs'

const policy=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-b09-native-164-v1.json'))
test('bounded native fit is neither a qualification replay nor a formal run',()=>{
  assert.equal(policy.runId,id)
  assert.equal(policy.formalTraining,false)
  assert.equal(policy.publish,false)
  assert.equal(policy.retries,0)
  assert.equal(policy.parent,null)
  assert.equal(policy.budget,50)
  assert.deepEqual(policy.order,Array(50).fill('mvp64-slot164-objects-v5-20261020'))
  assert(!policy.order.includes(policy.held))
  assert.equal(policy.limits.jobSeconds,840)
  assert.equal(typeof nativeFit,'function')
})
test('count extra probes, controls, cross map and measurements within both Jobs',()=>{
  const c=policy.calls
  const counts=[0,25].map((start,index)=>25*c.perPair.G+index+
    policy.observations.filter(i=>index?i>start:i<=25).length*(3+policy.variants.length)+
    policy.measure.filter(i=>i>start&&i<=start+25).length*c.perMeasurement.G)
  assert.deepEqual(counts,c.trainingAndObservedGPerJob)
  assert.equal(c.zeroG??c.first.zeroG,1)
  assert.equal(policy.measure.length*c.perMeasurement.extraVJP,15)
  assert.equal(25*c.perPair.D,c.maxTrainingDPerJob)
})

test('HD study preserves the old single attempt, fixes equal arms and binds its own training programs',async()=>{
  const {id:study,hdStudy}=await import('../lib/ai-painter-hd-joint.mjs')
  const {createHash}=await import('node:crypto')
  const successor=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-spatial-164-v1.json'))
  const plan=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-hd-joint-164-v1.json'))
  assert.notEqual(study,id)
  assert.equal(plan.runId,study)
  assert.equal(typeof hdStudy,'function')
  assert.equal(plan.retries,0)
  assert.equal(plan.parent,null)
  assert.equal(plan.formalTraining,false)
  assert.equal(plan.publish,false)
  assert.equal(plan.budget,20)
  assert.deepEqual(plan.arms,['A','B'])
  assert.deepEqual(plan.observations,[0,1,5,10])
  assert.equal(plan.orderPerArm.length*2,plan.budget)
  assert(plan.orderPerArm.every(k=>k===policy.target&&k!==plan.held))
  assert.deepEqual(plan.fit,['002','036','038'])
  assert.equal(plan.side,128)
  assert.equal(plan.halo,12)
  assert.deepEqual(plan.limits,policy.limits)
  assert.equal(plan.renumberControl,true)
  for(const path of ['ml/ai-painter/scripts/painter_hd_joint_164.py',
    'ml/ai-painter/src/ai_painter/complete_world/hd_joint_local.py','scripts/lib/ai-painter-hd-joint.mjs']){
    const item=plan.programs.find(b=>b.path===path)
    const bytes=fs.readFileSync(path)
    const digest=b=>createHash('sha256').update(b).digest('hex')
    if(path.endsWith('.mjs')){
      // The one-shot controller was sealed before the self-reference fix.
      assert.equal(item.sha256,'2a7a3b9bfd68cc3cce5806a6d4bbc8068327bc0586a8e296f45a0f0a897aed1a')
      assert.equal(successor.predecessors[path],'6bfb197744d922a05417a78614cc30d94bb0dc7fe17c5b3a01b5b00d4f99cf7e')
      assert.equal(digest(bytes),successor.programs.find(row=>row.path===path).sha256)
    }else if(path.endsWith('painter_hd_joint_164.py')){
      assert.equal(item.sha256,'2674b9aea46bbf4281f4450a46b8933ee5b683910301c86ea7c406d29096b7a8')
      assert.equal(successor.predecessors[path],item.sha256)
      const next=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v2.json'))
      assert.equal(next.predecessors[path],successor.programs.find(row=>row.path===path).sha256)
      const current=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v3.json'))
      assert.equal(current.predecessors[path],next.programs.find(row=>row.path===path).sha256)
      const repair=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v4.json'))
      assert.equal(repair.predecessors[path],current.programs.find(row=>row.path===path).sha256)
      assert.equal(repair.inputs.failedPolicy.sha256,digest(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v3.json')))
      const r1=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v5.json'))
      assert.equal(r1.predecessors[path],repair.programs.find(row=>row.path===path).sha256)
      const r2=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v6.json'))
      assert.equal(r2.predecessors[path],r1.programs.find(row=>row.path===path).sha256)
      const single=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v7.json'))
      assert.equal(single.predecessors[path],r2.programs.find(row=>row.path===path).sha256)
      const issued=fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json')
      assert.equal(digest(issued),'6d29a6469c299bf4d37df0772b880de077a7ebe147de8c5749a1b532d42ce1c2')
      const readout=JSON.parse(issued)
      assert.equal(readout.predecessors[path],single.programs.find(row=>row.path===path).sha256)
      assert.deepEqual(readout.programs.find(row=>row.path===path),{
        path,bytes:41425,sha256:'42ea017390609148057cb39a969705f436240880bf31f34cde65cd4802ffa16e'})
      assert.equal(readout.inputs.previousStudy.sha256,digest(fs.readFileSync(readout.inputs.previousStudy.path)))
      assert.equal(readout.factor,'post-readout-contrast-v1')
      assert.deepEqual(readout.switches.J,{detail:false,intrinsic:false,composition:true,readout:true})
      assert.equal(single.inputs.precedingPolicy.sha256,digest(fs.readFileSync(single.inputs.precedingPolicy.path)))
      assert.equal(single.mode,'single')
      assert.deepEqual(single.arms,['J'])
      assert.equal(single.budget,20)
      assert.deepEqual(single.observations,[10,11,15,20,21,25,30])
      assert.equal(r2.inputs.precedingPolicy.sha256,digest(fs.readFileSync(r2.inputs.precedingPolicy.path)))
      assert.equal(r1.inputs.precedingPolicy.sha256,digest(fs.readFileSync(r1.inputs.precedingPolicy.path)))
      assert.deepEqual(r1.limits,repair.limits)
      assert.equal(r1.trainable.F,r1.trainable.J)
      assert.equal(r1.factor,'typed-ac-rms-v1')
      assert.doesNotMatch(r1.criteria.metrics.I,/vs A endpoint/)
      assert.match(r1.criteria.metrics.units,/R1 J to matched R1 F/)
    }else assert.equal(digest(bytes),item.sha256)
  }
})

test('failure capture workers have exact development bytes and cannot act as the sealed v8 programs',async()=>{
  const {machineReference}=await import('../lib/ai-painter-independence.mjs')
  const issued=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json'))
  // Test-only fingerprints. Neither development version is an execution credential.
  const workers=[
    ['hd_joint',41425,'42ea017390609148057cb39a969705f436240880bf31f34cde65cd4802ffa16e',
      48219,'97d2ba877b3fac737f982cbca9ad1faf31b5ee5904b4d2aed72658ef7e9ea264'],
    ['b09_native',40295,'f87a1fad84ea4a9a497033a8a32a9df2a2619cdecac1e562519a7f20b9772f04',
      47497,'bec54f9ca260206340a27b98fddd4f1dd897c8ccbb270aa89a52923a9d6ac416']
  ]
  for(const [name,oldBytes,oldDigest,bytes,sha256] of workers){
    const path='ml/ai-painter/scripts/painter_'+name+'_164.py'
    const sealed=issued.programs.filter(row=>row.path===path)
    assert.deepEqual(sealed,[{path,bytes:oldBytes,sha256:oldDigest}])
    const current=machineReference(path)
    assert.deepEqual(current,{path,bytes,sha256})
    assert.notEqual(current.sha256,sealed[0].sha256)
  }
})

test('HD terminal binds exactly its four children and cannot reference itself',async()=>{
  const {id:run,childTerminals}=await import('../lib/ai-painter-hd-joint.mjs')
  const rows=['-offline','-a','','-b','-eval'].map(s=>({runId:run+s,terminal:s?{
    path:'.runtime/ai-painter/learning-capacity-experiments/'+run+'/'+run+s+'.json'}:null}))
  assert.deepEqual(childTerminals(rows),rows.filter(r=>r.runId!==run).map(r=>r.terminal))
  assert.throws(()=>childTerminals(rows.slice(1)))
  assert.throws(()=>childTerminals([...rows,rows[0]]))
  rows[1].terminal=null
  assert.throws(()=>childTerminals(rows))
})

test('spatial protocol binds the released targets, unique observers and four exact child identities',async()=>{
  const {spatialProtocol:study}=await import('../lib/ai-painter-hd-joint.mjs')
  const p=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-spatial-164-v1.json'))
  assert.equal(study.id,'spatial-164-v1')
  assert.equal(study.id,p.runId)
  assert.equal(p.stage2.authorizationCeiling,40)
  assert.equal(p.budget,20)
  assert.equal(p.reference,'B')
  assert.deepEqual(p.orderPerArm,Array(10).fill(policy.target))
  assert.equal(new Set([policy.target,policy.held,...p.transfer]).size,4)
  assert.deepEqual(p.variants,[...policy.variants,'renumber','type002'])
  assert.deepEqual(p.limits,policy.limits)
  const rows=['-offline','-a','-b','-eval'].map(s=>({runId:p.runId+s,terminal:{
    path:'.runtime/ai-painter/learning-capacity-experiments/'+p.runId+'/'+p.runId+s+'.json'}}))
  assert.equal(study.childTerminals(rows).length,4)
  assert.throws(()=>study.childTerminals([...rows.slice(0,3),{...rows[3],runId:id+'-eval'}]))
  assert.throws(()=>study.childTerminals(rows.map(r=>({...r,terminal:rows[0].terminal}))))
})

test('continuation requires two reloadable arms, evidence, headroom and two remaining Jobs',async()=>{
  const {continuationFacts:decide}=await import('../lib/ai-painter-hd-joint.mjs')
  const row={sealed:true,reload:true,identity:true,D:10,G:10,numeric:true,changes:[-.01,0,0,0,0,0,0],checkpointBytes:30107229}
  const limits=policy.limits, both=[row,row], hypothetical={...limits,jobs:4}
  const actual=decide(limits,2*row.checkpointBytes+10059457,750,both)
  assert(!actual.eligible&&!actual.gates.reserve&&!actual.gates.jobs&&!actual.gates.time)
  assert(decide(hypothetical,0,10,both).eligible)
  for(const delta of [{sealed:false},{identity:false},{D:null},{G:9},{reload:false},{numeric:false},
    {changes:[]},{changes:[NaN,0,0,0,0,0,0]},{changes:[0,0,0,0,.02,0,0]},{changes:[0,.04,0,0,0,0,0]}]){
    assert.equal(decide(hypothetical,0,10,[row,{...row,...delta}]).eligible,false)
  }
  assert(!decide(hypothetical,0,10,both.map(r=>({...r,changes:Array(7).fill(0)}))).eligible)
  assert(!decide(hypothetical,0,10,[row]).eligible)
  assert(!decide(hypothetical,65*2**20,10,both).eligible)
})

test('worker failure survives either or both receipt refusals without losing ownership or charging twice',async()=>{
  const {dispatchWithReceipts}=await import('../lib/ai-painter-b09-native-fit.mjs')
  for(const missing of [[],['error.json'],['elapsed.json'],['error.json','elapsed.json']]){
    const receipt={cleanupConfirmed:false,cleanupState:'unknown'}
    const primary=Object.assign(new Error('worker failed'),{ownedReceipt:receipt,stderr:'x'.repeat(380053),stdout:'before stop'})
    const calls=[],saved={}
    const write=(path,body)=>{
      calls.push(path)
      const artifact=path.split('/').at(-1)
      if(missing.includes(artifact))assert.fail('private write error')
      saved[artifact]=body
    }
    const run=async()=>{calls.push('run');throw primary}
    const time=()=>write('first/elapsed.json',{chargedMs:240})
    await assert.rejects(dispatchWithReceipts(run,write,'first',time),e=>e===primary)
    assert.deepEqual(calls,['run','first/error.json','first/elapsed.json'])
    assert.equal(primary.message,'worker failed')
    assert.equal(primary.ownedReceipt,receipt)
    assert.equal(primary.ownedReceipt.cleanupConfirmed,false)
    assert.deepEqual(primary.evidenceWriteErrors??[],missing.map(artifact=>({artifact,kind:'AssertionError'})))
    assert.doesNotMatch(primary.stack,/private write error/)
    for(const artifact of missing)assert(primary.stack.includes(artifact))
    if(!missing.includes('error.json'))assert.deepEqual(saved['error.json'],{
      message:primary.message,receipt,stderr:primary.stderr,stdout:primary.stdout})
    if(!missing.includes('elapsed.json'))assert.deepEqual(saved['elapsed.json'],{chargedMs:240})
  }
})

test('a failed clock stops a successful dispatch and legacy dispatch has no research clock',async()=>{
  const {dispatchWithReceipts}=await import('../lib/ai-painter-b09-native-fit.mjs')
  const result={ownedReceipt:{}},save=()=>assert.fail('unexpected error receipt')
  let launches=0,times=0
  const run=()=>{launches++;return result}
  const time=()=>{times++;throw new Error('clock refused')}
  await assert.rejects(dispatchWithReceipts(run,save,'first',time),/clock refused/)
  assert.equal(launches,1)
  assert.equal(times,1)
  await assert.rejects(dispatchWithReceipts(run,save,'first',async()=>{throw new Error('late clock')}),/late clock/)
  assert.equal(launches,2)
  assert.equal(await dispatchWithReceipts(run,save,'first',null),result)
  assert.equal(await dispatchWithReceipts(run,save,'first',()=>{times++}),result)
  assert.equal(times,2)
  await assert.rejects(dispatchWithReceipts(()=>{throw new Error('worker')},
    ()=>{throw new Error('legacy receipt')},'first',null),/legacy receipt/)
})

test('failed preparation and asynchronous close retain the primary, including a normal close rethrow',async()=>{
  const {finishFailedResearch}=await import('../lib/ai-painter-b09-native-fit.mjs')
  const primary=new Error('nonfinite gradient'),calls=[]
  const run=records=>assert.rejects(finishFailedResearch(primary,records),e=>e===primary)
  await run({'preparation projection':()=>{calls.push('project');throw new TypeError('private')},
    'preparation-time.json':()=>calls.push('time')})
  await run({'research close':async()=>{calls.push('closed');throw primary}})
  assert.deepEqual(primary.evidenceWriteErrors,[{artifact:'preparation projection',kind:'TypeError'}])
  await run({'research close':async()=>{calls.push('rejected');throw new RangeError('private')}})
  assert.deepEqual(calls,['project','time','closed','rejected'])
  assert.deepEqual(primary.evidenceWriteErrors.at(-1),{artifact:'research close',kind:'RangeError'})
  assert.doesNotMatch(primary.stack,/private/)
})

test('research failure reports cleanup only with live ownership, an empty job and released guard',async()=>{
  const {confirmedResearchCleanup:check}=await import('../lib/ai-painter-hd-joint.mjs')
  const r={ownerClosed:true,liveOwnerCleanupConfirmed:true,cleanupConfirmed:true,
    cleanupState:'confirmed_empty_job',guardReleaseConfirmed:true,guard:{state:'released_after_confirmed_cleanup'},
    proof:{assignedBeforeResume:true,activeProcessesAfterCleanup:0,exitCode:1}}
  assert(check(r))
  for(const value of [null,{cleanup:true},...Object.keys(r).map(k=>({...r,[k]:null})),
    {...r,protocolError:'lost'},{...r,proof:{...r.proof,activeProcessesAfterCleanup:1}},
    {...r,guard:{...r.guard,error:'bad'}}])assert(!check(value))
})

test('dispatch checks all pending jobs and closing after owner and source checks',async()=>{
  const {dispatchWindowMs:window}=await import('../lib/ai-painter-independence.mjs')
  for(const [jobs,phase,boundary] of [[2,'first',60000],[2,'last',922000],[1,'first',922000]]){
    const check=now=>window(jobs,phase,now,boundary-69,22000,16000,1800)
    assert.equal(check(boundary-69),840000)
    assert.equal(check(boundary),840000)
    assert.throws(()=>check(boundary+1),/closing window/)
    assert.throws(()=>window(jobs,phase,boundary,0,22000,16001,1800),/closing window/)
  }
  for(const args of [[0,'first'],[1,'last'],[1,'review-last'],[2,'review'],[3,'first']]){
    assert.throws(()=>window(...args,0,0,22000,16000,1800))
  }
  const args=[2,'first',60000,0,22000,16000,1800]
  for(const [i,value] of [[2,59999.5],[2,NaN],[3,-1],[3,60001],[4,0],[5,0],[5,undefined],
    [4,150000],[5,Infinity],[6,1799],[6,1801]]){
    assert.throws(()=>window(...args.with(i,value)))
  }
})

test('review only has its original time left at each write and must still leave room to close',async()=>{
  const {dispatchWindowMs:window}=await import('../lib/ai-painter-independence.mjs')
  for(const [jobs,phase] of [[1,'review-first'],[2,'review-first'],[2,'review-last']]){
    const check=(elapsed,start=1762000)=>window(jobs,phase,elapsed,start,22000,16000,1800)
    assert.equal(check(1762000),22000)
    assert.equal(check(1762070),21930)
    assert.equal(check(1762080),21920)
    assert.equal(check(1783999),1)
    assert.throws(()=>check(1784000),/review window exhausted/)
    assert.throws(()=>check(1762070,1762001),/closing window/)
  }
})

test('joint/frozen continuation budgets both phases, failure space and the actual remaining window',async()=>{
  const {budgetGate}=await import('../lib/ai-painter-independence.mjs')
  const p=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v2.json'))
  assert.equal(p.parent.sha256,'02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c')
  assert.equal(p.model,'spatial_joint_v1')
  assert.deepEqual(p.observations,[10,11,15,20,25,30])
  assert.deepEqual(p.limits,policy.limits)
  assert.deepEqual(p.arms,['F','J'])
  assert.deepEqual(p.orderPerArm,Array(20).fill(policy.target))
  assert(p.formalTraining===false&&p.publish===false&&p.retries===0&&p.budget===40)
  const times=[{total:750,withMargin:825},{total:700,withMargin:770}]
  const storage=[15,42,43,51,78].map(n=>({nominal:n*1e6,peak:n*1e6}))
  const audit={times,storage}
  const go=(used,elapsed=0,second=false)=>budgetGate(p.limits,audit,used,elapsed,second).eligible
  assert(go(0)&&go(42e6,800,true))
  assert(!go(0,121)&&!go(53e6,800,true)&&!go(42e6,961,true))
  times[1].withMargin=841
  assert(!go(0))
  times[1].withMargin=701
  assert(!go(0))
  times[1].withMargin=770
  storage[3].peak=128*2**20+1
  assert(!go(0))
  assert.throws(()=>go(-1))
})


test('both CPU terminals must be registerable before exclusive consumption',async()=>{
  const {checkPreparationReceipt:check}=await import('../lib/ai-painter-independence.mjs')
  for(const [phase,arm] of [['cpu','F'],['reload','J']]){
    const row={prepared:true,checkedReload:true,cuda:false,phase,arm,forwards:15,calls:{G:15,native:19,D:0},
      status:'research_inputs_verified',executionState:'completed'}
    check(row,phase)
    for(const k of Object.keys(row))assert.throws(()=>check({...row,[k]:undefined},phase))
    for(const bad of [{executionState:'failed_closed'},{cuda:true},{phase:'first'},{forwards:14},{checkedReload:1}]){
      assert.throws(()=>check({...row,...bad},phase))
    }
  }
})

async function exerciseCpuEvidence(legacy,corrected){
  const {withFixture,createActiveExecution,writeJson,hooks,sha256File}=await import('./helpers/execution-registry-fixture.mjs')
  const {advanceCurrentExecutionRegistry:advanceRegistry}=await import('../../src/server/ai-painter-current-execution-registry.mjs')
  const {checkPreparationReceipt:validate}=await import('../lib/ai-painter-independence.mjs')
  await withFixture(async({root,advance})=>{
    const executionState='executing'
    const activeExecution=await createActiveExecution(root,{...advance,executionState})
    const publish=async receipt=>{
      const path=advance.terminalEvidencePath
      await writeJson(root,path,receipt)
      await writeJson(root,advance.taskCapsulePath,{
        schemaVersion:'ai-painter-local-task-capsule-v1',integrity:{status:'verified'},
        evidence:[{kind:'experiment_1',path,sha256:await sha256File(root,path),sha256Verified:true}]
      })
      return advanceRegistry({...advance,activeExecution,executionState,lifecycleStage:'isolated_implementation',
        activity:'experiment_running_not_formal_stage4',queueStatus:'running',nextMachineAction:null,_testHooks:hooks()})
    }
    assert.throws(()=>validate(legacy,'cpu'),/CPU terminal cannot be registered/)
    await assert.rejects(()=>publish(legacy),/advanced_terminal_not_completed/)
    validate(corrected,'cpu')
    const registered=await publish(corrected)
    assert.equal(registered.ok,true)
    assert.equal(registered.registry.registryRevision,advance.expectedPreviousRegistryRevision+1)
    assert.deepEqual(registered.registry.activeExecution,activeExecution)
  })
}

test('isolated registry rejects the incomplete CPU terminal and accepts completed evidence',async()=>{
  const legacy={prepared:true,checkedReload:true,cuda:false,phase:'cpu',arm:'F',forwards:15,status:'research_inputs_verified'}
  await exerciseCpuEvidence(legacy,{...legacy,executionState:'completed',calls:{G:15,D:0,native:19}})
})

test('neighbor diagnostics bind original, moved, removed and replacement views at both scales',async t=>{
  const {verifyPreparationDiagnostics:verify,machineReference:pin}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const {deflateSync}=await import('node:zlib')
  const {createHash}=await import('node:crypto')
  const hash=x=>createHash('sha256').update(x).digest('hex')
  const root=fs.mkdtempSync(tmpdir()+'/prepared-inputs-')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  for(const name of ['cpu','reload'])fs.mkdirSync(root+'/'+name)
  const put=(name,data)=>{
    const file=root+'/'+name
    fs.writeFileSync(file,Buffer.isBuffer(data)?data:JSON.stringify(data))
    return pin(file)
  }
  const channels=Array.from({length:23},(_,i)=>'field'+i)
  const names=['collision','object_footprints','object_tree','signed_distance_object_ground']
  for(const [i,c] of [8,9,10,20].entries())channels[c]=names[i]
  channels.splice(14,3,'object_instance','coordinate_x','coordinate_y')
  const box=[164,141,11,21],plane=768*1024
  // The neighbor stays at x=164. Its instance value changes after removal.
  const variants=['original','remove002','move002'].map((key,index)=>{
    const value=index===1?11:12,table=[{value,objectId:'fixture:012',kind:'shrub',
      footprint:{x:164,y:141,width:11,height:21}}]
    const raw=Buffer.alloc(23*plane)
    const rect=(c,n,x,y,w,h)=>{
      for(let j=y;j<y+h;j++)raw.fill(n,c*plane+j*1024+x,c*plane+j*1024+x+w)
    }
    rect(14,value,...box)
    rect(9,255,...box)
    rect(12,255,...box)
    if(index!==1)for(const c of [8,9,10])rect(c,255,index?235:195,148,31,22)
    raw.fill(127,15*plane,17*plane)
    raw.fill(31+index*40,20*plane,21*plane)
    raw[21*plane+121*1024+161]=255
    return {key,table,digest:hash(raw),file:put(key+'.z',deflateSync(raw,{level:1}))}
  })
  const policy={sha256:'a'.repeat(64)},switches={composition:true,detail:false,intrinsic:false,readout:true}
  const b={target:'test',runId:'local',switches:{J:switches},calls:{diagnostic:{appearance:12,compose:14}},inputs:{
    previousPolicy:policy,parentPackage:put('parent.json',{variants,policy}),
    zones:put('zones.json',{windows:{'002':[144,60]},footprints:{'012':box}}),
    conditions:put('conditions.json',{sample:'test',channels:Object.fromEntries(channels.map((c,i)=>[c,{continuous:i>=15}]))})}}
  function scale(step,reload){
    const rect=step===1?[105,87,128,128]:[26,21,32,32],side=rect[2],n=side**2
    const sample=variant=>{
      const data=new Float32Array(23*n)
      for(let i=0;i<n;i++){
        const u=rect[0]+i%side,v=rect[1]+Math.floor(i/side)
        const x=u*step+(step===1?0:2),y=v*step+(step===1?0:2)
        const own=x>=164&&x<175&&y>=141&&y<162
        const tree=variant===0&&x>=195&&x<226&&y>=148&&y<170
        for(const c of [8,10])data[c*n+i]=Number(tree)
        data[9*n+i]=Number(tree||own)
        for(const c of [12,14])data[c*n+i]=Number(own)
        data[20*n+i]=(31+variant*40)/255
        // Known responses to a single white pixel after two byte-rounded passes.
        if(step===1)data[21*n+i]=Number(x===161&&y===121)
        else if(u===40&&v===30)data[21*n+i]=12/255
        else if(u===40&&v===29||u===39&&v===30)data[21*n+i]=2/255
      }
      return data
    }
    const a=sample(0),d=sample(1)
    const stats=(a,b)=>{
      let changed=0,sum=0,peak=0
      for(let i=0;i<a.length;i++)if(a[i]!==b[i]){
        const delta=Math.abs(a[i]-b[i])
        changed++
        sum+=delta
        peak=Math.max(peak,delta)
      }
      return {changed,size:b.length,sha256:hash(b),mae:sum/b.length,peak}
    }
    const row=(from,to)=>{
      const inputs={...stats(from,to),channels:{}}
      channels.forEach((name,i)=>{
        const slice=x=>x.subarray(i*n,(i+1)*n)
        const field=stats(slice(from),slice(to))
        if(field.changed)inputs.channels[name]=field
      })
      return {fields:{inputs}}
    }
    const measurements={role:'object_vegetation',rect,region:step===1?[140,56,136,136]:[0,0,256,192],
      reference:row(a,a),remove002:row(a,d),move002:row(a,sample(2))}
    if(!reload)return measurements
    const changed={}
    for(const name of names){
      const edited=a.slice(),i=channels.indexOf(name)
      edited.set(d.subarray(i*n,i*n+n),i*n)
      changed[name]=row(a,edited)
    }
    return {...measurements,reconstruction:row(a,a),channels:changed,combined:row(a,d),combinedVsActual:row(d,d),
      fixedCode:row(a,d),fixedVsActual:row(d,d)}
  }
  function receipt(phase,diagnostic){return {phase,runId:b.runId,channels,diagnostic:put(phase+'/diagnostic-012.json',diagnostic)}}
  const common={key:'012',box,calls:{appearance:0,compose:0},switches:{...switches,composition:false,readout:false},
    scales:{1:scale(1,false),4:scale(4,false)}}
  const effective={...common,calls:b.calls.diagnostic,switches,scales:{1:scale(1,true),4:scale(4,true)}}
  const cpu=receipt('cpu',common),reload=receipt('reload',effective)
  verify(root,b,cpu,reload)
  for(const diagnostic of [undefined,cpu.diagnostic,{...reload.diagnostic,bytes:0},{...reload.diagnostic,sha256:'0'.repeat(64)}])
    assert.throws(()=>verify(root,b,cpu,{...reload,diagnostic}))
  // Repinning the file must not make a false measurement authoritative.
  for(const change of [
    d=>d.calls.appearance--,d=>d.switches.readout=false,d=>d.scales[4].rect[0]++,
    d=>d.scales[4].move002.fields.inputs.sha256='0'.repeat(64),
    d=>d.scales[1].remove002.fields.inputs.channels.collision.changed--,
    d=>d.scales[4].channels.collision=d.scales[4].channels.object_tree,
    d=>d.scales[1].fixedVsActual=d.scales[1].fixedCode,d=>delete d.scales[4].combined
  ]){
    const bad=structuredClone(effective)
    change(bad)
    assert.throws(()=>verify(root,b,cpu,receipt('reload',bad)))
  }
})

test('paired 1617 replay separates control, position, and the two axes',async()=>{
  const {verifyInstanceChroma:verify}=await import('../lib/ai-painter-independence.mjs')
  const table=[{footprint:{x:8,y:8,width:16,height:16},kind:'rock'}]
  for(const step of [1,4]){
    const w=32/step,n=w*w,meta={window:[0,0,w,w],step}
    const raw=[.29,.17,.22].flatMap(x=>Array(n).fill(x))
    const shift=.2126*.12+.0722*.05
    const base=[.12,0,.05].flatMap(x=>Array(n).fill(x-shift))
    const frame={base,ground:Array(3*n).fill(.5),typed_sum:Array(3*n).fill(0)}
    verify(raw,frame)
    assert.throws(()=>verify(raw,frame,{meta,table}))
    const candidate=base.map((x,k)=>{
      const dx=(k%w+.5)*step-16,dy=(Math.floor((k%n)/w)+.5)*step-16
      return Math.max(Math.abs(dx),Math.abs(dy))<8?x+(.12*dx+.05*dy)/104:x
    })
    const result={...frame,base:candidate}
    verify(raw,result,{meta,table})
    assert.throws(()=>verify(raw,result))
    assert.throws(()=>verify(raw,result,{meta,table:[...table,...table]}))
    assert.throws(()=>verify(raw,result,{meta:{...meta,window:[1,0,w,w]},table}))
    candidate[n/2+w/2]+=.001
    assert.throws(()=>verify(raw,result,{meta,table}))
  }
})

test('paired 1617 rejects equal arms and flat or misplaced changes on every signed core',async()=>{
  const {pairedZeroCores:sample,requireZeroContrast:check}=await import('../lib/ai-painter-independence.mjs')
  const zones={footprints:{},windows:{}},keys=['002','036','038'],frame={}
  for(const [i,key] of keys.entries()){
    const x=160*(i+1)
    zones.footprints[key]=[x,64,12,12]
    zones.windows[key]=[x-32,32]
    for(const name of ['base'+key,key])frame[name]=new Float32Array(3*128*128).fill(.125)
  }
  for(const name of ['base','fit'])frame[name]=new Float32Array(3*256*192).fill(.125)
  const F=sample(frame,zones)
  assert.throws(()=>check({F}))
  assert.throws(()=>check({F,J:F}),/indistinguishable/)
  for(const data of Object.values(frame)){data.fill(.25);data[0]=.5}
  assert.throws(()=>check({F,J:sample(frame,zones)}),/indistinguishable/)
  for(const key of keys){
    for(const name of ['base'+key,key])frame[name][128*128+32*128+32]=.375
    for(const name of ['base','fit'])frame[name][256*192+16*256+zones.footprints[key][0]/4]=.375
  }
  const J=sample(frame,zones)
  assert.equal(Object.keys(J).length,12)
  check({F,J})
  for(const [tag,data] of Object.entries(J)){
    assert.equal(data.length,3*(tag.includes('/1/')?144:9))
    const flat=new Float32Array(data.length).fill(.25)
    flat[1]+=2**-25
    assert.throws(()=>check({F,J:{...J,[tag]:flat}}),e=>e.message.includes('indistinguishable paired zero '+tag))
  }
  frame['038'][32*128+32]=NaN
  assert.throws(()=>sample(frame,zones),/paired core/)
})

test('paired 1617 resource bounds are exclusive to the frozen plan',async()=>{
  const {successorOptions,researchShape}=await import('../lib/ai-painter-independence.mjs')
  const instanceTrace={schema:'frozen-object-fields-v3',subjects:['002','036','038'],scales:[1,4],
    roles:['object_tree','object_rock','object_rock'],sites:[[8170,483],[2444,156],[1890,120]],
    fields:Object.entries({inputs:23,code:8,transport:8,permit:1,taper:1,strength:1,weight:1,
      value:8,alpha:1,typed:3,raw_base:3})}
  const schedule={cpu:[15,0,19],verify:[41,0,53],entrance:[27,3,34],first:[29,12,39],
    next:[13,0,17],last:[15,3,20],reload:[13,0,17],review:[1,0,1]}
  const b={runId:'independence-164-v9',revision:'WORLD-BASELINE-001/M02/NATURAL-1617-PAIRED',
    ...researchShape('paired',[4,1]),calls:{instanceTrace,schedule}}
  const mib=2**20
  const allocation={revision:b.revision,shared:1792*mib,package:544*mib,confirmation:128*mib,
    records:24*mib,protection:72*mib,failureWithinProtection:64*mib,staging:mib,
    isolation:64*mib,isolationMaximum:72*mib,engineeringTemporary:80*mib}
  const plan={...b,allocation,production:180000,review:50000,closing:19999,jobsMs:[763636,763636],
    safety:{F:true,J:true},peak:allocation.package,evidence:'fixture',
    artifacts:{frame:20709376,checkpoint:32*mib,trace:8260064,instanceTrace,other:6*mib,records:24*mib}}
  const remaining={bytes:1792*mib-1005408766-208*mib,cpuMs:300000,windowMs:1800000,elapsedMs:1,
    slots:1,unknown:0,D:10,G:10,gpuJobs:2,retained:1005408766,
    isolation:{peak:64*mib,scratch:222104650,samples:[[55567683,13634928],[55511700,13650608],
      [55515982,13654816],[55509285,13648256]]}}
  const run=(p={},r={})=>successorOptions([{...plan,...p}],{...remaining,...r}).next
  const ok=run()
  assert.equal(ok?.storage.minimum,538721808)
  assert.equal(ok.windowMs,1800000)
  for(const p of [{peak:plan.peak+1},{peak:538721807},{arms:['J']},{segments:[1,4]},
    {allocation:null},{runId:'independence-164-v8'},{revision:'old'},{safety:{F:true,J:false}},
    {closing:20000},{production:180002},{jobsMs:[763637,763636]},{evidence:null}]){
    assert.equal(run(p),null)
  }
  for(const r of [{unknown:1},{D:9},{G:9},{gpuJobs:1},{slots:2},{elapsedMs:2},{elapsedMs:-1},
    {retained:1005408765},{bytes:608*mib-1},{isolation:{...remaining.isolation,peak:64*mib+1}}]){
    assert.equal(run({},r),null)
  }
  // The declared peak cannot hide a larger measured sample in the free shared balance.
  for(let i=0;i<remaining.isolation.samples.length;i++){
    for(const extra of [0,1,8*mib+1]){
      const isolation=structuredClone(remaining.isolation)
      const sample=isolation.samples[i]
      isolation.scratch+=allocation.isolation+extra-sample[0]
      sample[0]=allocation.isolation+extra
      const {next,options}=successorOptions([plan],{...remaining,isolation})
      assert.equal(options[0].storage.isolation,sample[0])
      if(extra===0)assert(next)
      else{
        assert.equal(next,null)
        assert(options[0].causes.includes('reserve'))
      }
    }
  }
  for(const field of ['frame','checkpoint','trace','other','records']){
    assert.equal(run({artifacts:{...plan.artifacts,[field]:plan.artifacts[field]-1}}),null)
  }
  const {pairedTimeBounds,pairedAllocation}=await import('../lib/ai-painter-independence.mjs')
  const measurement={logical:64*mib+1,physical:0,retained:remaining.retained,calibrationBytes:0}
  const choose=(delta={},id=b.runId)=>pairedAllocation({...measurement,...delta},id)
  const active={detail:false,intrinsic:false,composition:true,readout:true}
  const identity={program:'a'.repeat(64),inputs:'b'.repeat(64),device:'c'.repeat(64),environment:'d'.repeat(64)}
  const counts={coldStart:[1,1],restoreAndEnter:[2,2],fitForwardBackward:[8,2],
    momentSnapshotAndGradientProjection:[8,2],intentAndConfirmedD:[8,2],intentAndConfirmedG:[8,2],
    adamwD:[8,2],adamwG:[8,2],actualDeltaChecks:[16,4],ordinaryObservation:[2,0],
    endObservation:[2,2],optimizedCheckpoint:[2,2],reloadReplay:[2,2],review:[2,2],cleanup:[1,1]}
  const reports=['first','last'].map((stage,i)=>({
    stage,identity,wholeMs:763636,clock:'monotonic',gpuSynchronized:true,
    operations:Object.fromEntries(Object.entries(counts).filter(([,v])=>v[i]).map(([key,v])=>[key,{
      count:v[i],unit:'per-call-ms',observedMs:1000,upperMs:key==='review'?25000:1000,
      source:key==='review'?'cpu-review':/^(intent|adamw|actualDelta|optimized)/.test(key)?'same-path-update':'same-path'}]))
  }))
  const window={elapsed:1,production:180000,closing:19999,firstCharge:null,expanded:500,gap:1}
  const bound={...plan,allocation:choose(),measurement,factor:'relative-footprint-luma-v1',
    switches:{F:{...active,relative:false},J:{...active,relative:true}},
    trainable:{F:'Post-Readout',J:'Relative-Footprint-Luma'},formalTraining:false,publish:false,retries:0,
    costProof:{identity,reports,window}}
  const revised=(delta={},p={})=>{
    const m={...measurement,...delta}
    return run({...bound,measurement:m,allocation:choose(delta),...p},{measurement:m,
      isolation:{...remaining.isolation,peak:m.logical},bytes:choose(delta).isolation+544*mib})
  }
  // Exercise the file reader with an isolated receipt. No registry or ticket is created.
  const {readPairedCost,machineReference}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const root=fs.mkdtempSync(tmpdir()+'/cost-1625-')
  try{
    const storageContract=choose(),programDigest=identity.program
    const receipt=(name,value)=>{
      const location=root+'/'+name+'.json'
      fs.writeFileSync(location,JSON.stringify(value),{flag:'wx'})
      return machineReference(location)
    }
    const budgetAudit=receipt('paired-cost',{identity,measurement,reports,window,storageContract})
    const metering=receipt('isolation-meter',{measurement,runId:b.runId,revision:storageContract.revision,
      programDigest,concurrentBytes:[1,measurement.logical]})
    const submitted={...bound,inputs:{budgetAudit,metering},programDigest,storageContract}
    assert.equal(readPairedCost(submitted,programDigest,root).outer,1800000)
    assert.throws(()=>readPairedCost(submitted,'f'.repeat(64),root))
    assert.throws(()=>readPairedCost({...submitted,storageContract:allocation},programDigest,root))
    fs.appendFileSync(metering.path,' ')
    assert.throws(()=>readPairedCost(submitted,programDigest,root))
  }finally{fs.rmSync(root,{recursive:true,force:true})}
  assert.equal(choose().isolation,65*mib)
  assert.equal(run(bound),null)
  for(const logical of [64*mib+1,72*mib,72*mib+1,1024*mib])assert(revised({logical}))
  for(const p of [{allocation},{measurement:null},{costProof:null},{jobsMs:[1,1]},
    {allocation:{...choose(),isolation:choose().isolation+1}}])assert.equal(revised({},p),null)
  assert.equal(choose({physical:1024*mib,calibrationBytes:640*mib}).shared,3384*mib)
  for(const delta of [{logical:1024*mib+1},{physical:1024*mib+1},{retained:1005408765},
    {calibrationBytes:640*mib+1},{calibrationBytes:true}])assert.throws(()=>choose(delta))
  assert.throws(()=>choose({},'independence-164-calibration-v1'))
  for(const mutate of [r=>r[0].wholeMs++,r=>r[0].gpuSynchronized=false,r=>r[1].operations.adamwG.source='same-path',
    r=>r[1].operations.adamwG.count++,r=>delete r[0].operations.optimizedCheckpoint,
    r=>r[0].identity.device='x',r=>r[1].operations.review.upperMs++]){
    const invalid=structuredClone(reports)
    mutate(invalid)
    assert.throws(()=>pairedTimeBounds(bound,invalid,identity,window))
  }
  const counted=structuredClone(reports)
  for(const row of counted)row.wholeMs=1000
  const estimate=pairedTimeBounds(bound,counted,identity,window)
  for(const [stage,job] of estimate.jobs.entries()){
    const calls=Object.entries(counts).filter(([k])=>k!=='review').reduce((n,[,v])=>n+v[stage],0)
    assert.equal(job.ms,calls*1000)
  }
  assert.equal(estimate.review,2*25000)
  assert.equal(estimate.cpu,299999)
  assert.equal(estimate.outer,1800000)
  // Eight optimizer calls alone exceed the 763636 ms pre-margin limit.
  counted[0].operations.adamwD.upperMs=96000
  assert.throws(()=>pairedTimeBounds(bound,counted,identity,window),/over budget/)
  counted[0].operations.adamwD.upperMs=1000
  delete counted[1].operations.review.unit
  assert.throws(()=>pairedTimeBounds(bound,counted,identity,window),/review/)
  assert.throws(()=>pairedTimeBounds(bound,reports,identity,{...window,firstCharge:1000}))
  assert.throws(()=>pairedTimeBounds(bound,reports,identity,{...window,elapsed:800000,firstCharge:763136}))
  assert.equal(pairedTimeBounds(bound,reports,identity,{...window,elapsed:800000,firstCharge:763135}).jobs[1].withMargin,840000)
})

test('1625 listed sources refuse absent, unbound, writable, replaced or aliased bytes',async t=>{
  const {auditedSource}=await import('../lib/ai-painter-independence.mjs')
  const {createHash}=await import('node:crypto')
  const path=await import('node:path')
  const {tmpdir}=await import('node:os')
  const root=fs.mkdtempSync(path.join(tmpdir(),'paired-1625-'))
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}))
  fs.mkdirSync(path.join(root,'data'))
  const file=path.join(root,'data','a')
  fs.writeFileSync(file,'abc')
  const s=fs.statSync(file,{bigint:true})
  const bound=createHash('sha256').update('abc').digest('hex')
  const item={f:'data/a',identity:s.dev+'.'+s.ino,bytes:3,mtime:String(s.mtimeNs),sha256:bound,bound,check:'bound-hash'}
  const audit=(d,inspect)=>auditedSource(root,{...item,...d},inspect)
  audit({},fd=>{assert.throws(()=>fs.writeSync(fd,'x'))})
  for(const d of [{check:'observed-only'},{f:'data/b'},{f:'data/../data/a'},{f:'other/a'},
    {sha256:'x',bound:'x'},{identity:'0.0'}])assert.throws(()=>audit(d))
  const link=path.join(root,'link')
  fs.linkSync(file,link)
  assert.throws(()=>audit({}))
  fs.unlinkSync(link)
  assert.throws(()=>audit({},()=>{fs.renameSync(file,link);fs.writeFileSync(file,'abc')}),/replaced source/)
})

test('1625 calibration requires only real update-side cost coverage, never a v9 job time',async t=>{
  const {readCalibrationCoverage:check,calibrationLimits,readPairedCost,pairedAllocation,machineReference}=
    await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const root=fs.mkdtempSync(tmpdir()+'/calibration-coverage-')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const save=(name,v)=>{
    const path=root+'/'+name+'.json'
    fs.writeFileSync(path,JSON.stringify(v))
    return machineReference(path)
  }
  const runId='independence-164-calibration-v1',revision='WORLD-BASELINE-001/M02/1625-A'
  const paired='independence-164-v9'
  const programDigest='0'.repeat(64)
  const identity={device:'1'.repeat(64),environment:'2'.repeat(64),inputs:'3'.repeat(64),program:programDigest}
  const limits=calibrationLimits()
  assert.deepEqual(limits.jobs.map(j=>j.calls),[[138,30,180],[82,6,108]])
  assert.deepEqual(limits.cpuCalls,[60,0,76])
  assert.deepEqual(limits.jobs.map(j=>j.probes.fitForwardBackward),[8,2])
  assert.deepEqual(limits.jobs.map(j=>j.probes.unchangedCheckpoint),[2,2])
  assert.deepEqual(limits.jobs.map(j=>j.probes.ordinaryObservation??0),[2,0])
  assert.deepEqual([limits.intents,limits.optimizerSteps,limits.D,limits.G],[0,0,0,0])
  const measurement={logical:72*2**20,physical:0,retained:1005408766,calibrationBytes:128*2**20}
  const storageContract=pairedAllocation(measurement,runId)
  const metering=save('isolation-meter',{revision,runId:paired,measurement,programDigest,concurrentBytes:[measurement.logical]})
  const counts={intentAndConfirmedD:[8,2],intentAndConfirmedG:[8,2],adamwD:[8,2],adamwG:[8,2],
    actualDeltaChecks:[16,4],optimizedCheckpoint:[2,2]}
  const reports=['first','last'].map((stage,i)=>({stage,identity,clock:'monotonic',gpuSynchronized:true,
    operations:Object.fromEntries(Object.entries(counts).map(([k,v])=>[k,{
      source:'same-path-update',unit:'per-call-ms',observedMs:300,upperMs:500,count:v[i]}]))}))
  const evidence={runId:paired,revision,identity,metering,reports}
  const plan={revision,runId,programDigest,purpose:'calibration_only',arms:['F','J'],limits,
    formalTraining:false,publish:false,retries:0,identity,storageContract,
    inputs:{metering,updateBounds:save('paired-update-cost',evidence)}}
  const quote=check(plan,programDigest,root)
  assert.deepEqual(quote.updateOnlyMs,[25000,7000])
  assert.equal(quote.learningTiming,null)
  assert.equal(fs.existsSync(root+'/paired-cost.json'),false)
  assert.throws(()=>readPairedCost(plan,programDigest,root))
  for(const delta of [{runId:paired},{purpose:'learning'},{inputs:{...plan.inputs,budgetAudit:metering}},
    {limits:{...limits,optimizerSteps:1}},{limits:{...limits,intents:1}},{limits:{...limits,D:1}},
    {limits:{...limits,serial:false}},{retries:1},{storageContract:pairedAllocation(measurement,paired)}])
    assert.throws(()=>check({...plan,...delta},programDigest,root))
  const wrong=structuredClone(plan)
  wrong.limits.jobs[0].calls[2]++
  assert.throws(()=>check(wrong,programDigest,root))
  for(const change of [v=>v.reports[0].operations.adamwD.upperMs=96000,
    v=>v.reports[1].operations.adamwG.source='same-path',v=>v.reports[0].gpuSynchronized=false,
    v=>v.reports[1].operations.actualDeltaChecks.count--,v=>v.reports[1].stage='first',
    v=>v.identity.device='a'.repeat(64),v=>v.runId=runId,v=>v.metering.sha256='f'.repeat(64),
    ...Object.keys(counts).map(key=>v=>delete v.reports[1].operations[key])]){
    const copy=structuredClone(evidence)
    change(copy)
    const inputs={metering,updateBounds:save('paired-update-cost',copy)}
    assert.throws(()=>check({...plan,inputs},programDigest,root))
  }
  assert.throws(()=>check(plan,programDigest,root))
})

test('1625 worker forecast verifies the sealed chain and preserves the 13 GiB floor',async t=>{
  const {pairedWorkerForecast}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const {createHash}=await import('node:crypto')
  const root=fs.mkdtempSync(tmpdir()+'/loader-1625-')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  fs.mkdirSync(root+'/data')
  const records=[]
  const put=(value,role='entry')=>{
    const path='data/'+records.length+'.json',bytes=Buffer.from(JSON.stringify(value))
    fs.writeFileSync(root+'/'+path,bytes,{flag:'wx'})
    const stat=fs.statSync(root+'/'+path,{bigint:true})
    const ref={path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
    records.push({...ref,roles:[role],identity:stat.dev+'.'+stat.ino,mtime:String(stat.mtimeNs)})
    return ref
  }
  const min=13*2**30,runId='historical',ticket={number:1}
  const event=(segment,drop)=>({runId,segment,ticket,initial:{hostFreeBytes:min+drop}})
  const entryResources={hostFreeBytes:min,hostMinimumBytes:min},entryAdmission={first:entryResources,last:entryResources}
  const result=put({runId,segment:1,ticket,entryAdmission})
  const receipt=put({runId,segment:1,ticket,result})
  const workerEntry={
    priorEntries:[{startEvent:put(event(1,200)),commit:put({runId,segment:1,receipt})}],
    failure:{terminal:put({runId,sealedSegments:1,unconfirmedSegment:2}),
      workerFailure:put({runId,ticket,entryResources,entryAdmission}),startEvent:put(event(2,100))}
  }
  const base=put({runId,workerEntry},'base')
  const program=put({candidate:runId,base},'programBase')
  const run=(list=records,bytes=min+200)=>pairedWorkerForecast(program,list,bytes,root)
  const forecast=run()
  assert.equal(forecast.sourceCount,9)
  assert.equal(forecast.historyRequiredBytes,min+200)
  assert.equal(forecast.entryRequiredBytes,min+2764365824)
  assert.equal(run(records,forecast.entryRequiredBytes-1).entryShortfallBytes,1)
  assert.equal(run(records,forecast.entryRequiredBytes).entryShortfallBytes,0)
  assert.equal(forecast.projectedShortfallBytes,0)
  assert.equal(forecast.afterLoadMeasured,null)
  assert.equal(run(records,min+199).projectedShortfallBytes,1)
  assert.throws(()=>run(records.slice(1)),/unlisted entry/)
  assert.throws(()=>run([...records,records[0]]))
  assert.throws(()=>run(records.map((r,i)=>i===0?{...r,roles:['fit164']}:r)))
  fs.appendFileSync(root+'/'+result.path,' ')
  assert.throws(()=>run(),/replaced source/)
})

test('1625 counts inherited and additional loader files by verified identity once',async()=>{
  const {loaderExposure}=await import('../lib/ai-painter-independence.mjs')
  const a={path:'data/a',sha256:'a',bytes:25,identity:'1.3',known:'bound-hash'}
  const b={path:'data/b',sha256:'b',bytes:40,identity:'1.4',known:'new-reference'}
  const c={path:'data/c',sha256:'c',bytes:8,identity:'1.5',known:'new-reference'}
  const inventory={rows:[{...a,f:a.path,check:a.known}],count:{bytes:1024*2**20-7}}
  const run=(records,reference=()=>({path:b.path,sha256:b.sha256,bytes:b.bytes}))=>
    loaderExposure(inventory,{records},new Set(['data/b']),reference)
  const added=run([a,b,c])
  assert.deepEqual([added.overlaps,added.addedFiles,added.addedBytes,added.trackedBytes,added.additional,added.over],
    [1,2,48,40,8,1])
  for(const r of [[a,a],[{...a,sha256:'changed'}],[{...b,identity:a.identity}],
    [{...b,path:'data/../escape'}],[{...a,known:'new-reference'}]])assert.throws(()=>run(r))
  assert.throws(()=>run([b],()=>({path:b.path,sha256:'other',bytes:b.bytes})))
})

test('1625 separates v8 provenance, B10 and a later calibration registry',async()=>{
  const {pairedStudyPredecessor:check}=await import('../lib/ai-painter-b09-native-fit.mjs')
  const precedingTerminal={path:'.runtime/ai-painter/learning-capacity-experiments/independence-164-v8/terminal.json',
    sha256:'628c86ea5f5aaf9cd7aaebad7ab543cfed889b917beea66f3067dbcdd8f9156c'}
  const parentCheckpoint={path:'.runtime/ai-painter/learning-capacity-experiments/spatial-164-v1/B/research.pt',
    sha256:'02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c'}
  const registrySha256='bc5d0a90892cf53c16687b7f8bd5b8e97283db522ca51e516280af005694b717'
  const registry={registryRevision:632,runId:'independence-164-v8',activeExecution:null,
    executionState:'completed',terminalEvidence:precedingTerminal}
  const storageContract={revision:'WORLD-BASELINE-001/M02/1625-A',calibration:0}
  const p={runId:'independence-164-v9',inputs:{precedingTerminal,parentCheckpoint},predecessorRegistry:registrySha256,storageContract}
  const run=(d={},plan=p)=>check({registrySha256,registry:{...registry,...d}},plan)
  run()
  const c={...storageContract,calibration:640*2**20}
  run({},{...p,runId:'independence-164-calibration-v1',storageContract:c})
  assert.throws(()=>run({},{...p,storageContract:c}))
  assert.throws(()=>run({},{...p,inputs:{precedingTerminal,parentCheckpoint:precedingTerminal}}))
  for(const d of [{activeExecution:{}},{registryRevision:633},{executionState:'failed'},
    {runId:p.runId},{runId:'independence-164-v6'}])assert.throws(()=>run(d))
})

test('paired 1617 receipts derive both arms and reject a legacy single-arm CPU reload',async()=>{
  const {checkPreparationReceipt:check,researchShape}=await import('../lib/ai-painter-independence.mjs')
  const terrain=[64,65,66,67,68,69,70,71,72,73,74,75,86,87,88,89,90,91]
  const instanceTrace={schema:'frozen-object-fields-v3',subjects:['002','036','038'],scales:[1,4],
    roles:['object_tree','object_rock','object_rock'],sites:[[8170,483],[2444,156],[1890,120]],
    fields:Object.entries({inputs:23,code:8,transport:8,permit:1,taper:1,strength:1,weight:1,
      value:8,alpha:1,typed:3,raw_base:3})}
  const schedule={cpu:[15,0,19],verify:[41,0,53],entrance:[27,3,34],first:[29,12,39],
    next:[13,0,17],last:[15,3,20],reload:[13,0,17],review:[1,0,1]}
  const b={runId:'independence-164-v9',revision:'WORLD-BASELINE-001/M02/NATURAL-1617-PAIRED',
    ...researchShape('paired',[4,1]),calls:{instanceTrace,schedule}}
  const common={runId:b.runId,phase:'cpu',arm:'F',graph:{terrain},calls:{G:15,D:0,native:19},forwards:15,
    status:'research_inputs_verified',executionState:'completed',prepared:true,checkedReload:true,cuda:false}
  const both={...common,phase:'reload',arm:'J',readoutTerrain:{fit:terrain,native:terrain},
    calls:{G:41,D:0,native:53},forwards:41,effective:{F:{arm:'F'},J:{arm:'J'}}}
  assert.throws(()=>check({...common,phase:'reload',arm:'J'},'reload',b))
  check(common,'cpu',b)
  check(both,'reload',b)
  for(const wrong of [{runId:'independence-164-v8'},{arm:'F'},{effective:{J:{arm:'J'}}},
    {effective:{F:{arm:'J'},J:{arm:'F'}}},{calls:{G:28,D:0,native:36},forwards:28},
    {calls:{G:41,D:0,native:52}},{calls:{G:41,D:1,native:53}},{forwards:28}]){
    assert.throws(()=>check({...both,...wrong},'reload',b))
  }
  for(const bad of [{arms:['J']},{arms:['J','F']},{revision:'old'},{segments:[1,4]},
    {observations:[10,11,15]},{stops:[14,16]},{budget:5},{pairsPerArm:10},
    {calls:{...b.calls,instanceTrace:{...instanceTrace,schema:'frozen-rock-fields-v2'}}}]){
    assert.throws(()=>check(both,'reload',{...b,...bad}))
  }
  for(const k of Object.keys(schedule)){
    const bad=structuredClone(b)
    bad.calls.schedule[k][0]++
    assert.throws(()=>check(both,'reload',bad))
  }
  assert.throws(()=>check(both,'reload'))
  assert.throws(()=>check({...both,runId:'independence-164-v8'},'reload'))
})

test('dual-scale measured counts require native controls in both processes and stages',async()=>{
  const {checkPreparationReceipt:check,expectedCalls}=await import('../lib/ai-painter-independence.mjs')
  const terrain=[64,65,66,67,68,69,70,71,72,73,74,75,86,87,88,89,90,91]
  const x={runId:'independence-164-v8',phase:'reload',arm:'J',graph:{terrain},
    readoutTerrain:{fit:terrain,native:terrain},calls:{G:28,D:0,native:36},forwards:28,
    status:'research_inputs_verified',executionState:'completed',prepared:true,checkedReload:true,cuda:false}
  check(x,'reload')
  for(const readoutTerrain of [undefined,{}, {fit:terrain,native:terrain.slice(1)}, {fit:[...terrain,92],native:terrain}]){
    assert.throws(()=>check({...x,readoutTerrain},'reload'))
  }
  const common={...x,phase:'cpu',arm:'F',forwards:15,calls:expectedCalls(0)}
  assert.throws(()=>check(common,'cpu'))
  check({...common,readoutTerrain:undefined},'cpu')
  assert.deepEqual(expectedCalls(10,2),{G:49,D:30,native:67})
  assert.deepEqual(expectedCalls(10,1),{G:41,D:30,native:57})
  for(const [phase,arm] of [['cpu','F'],['reload','J']]){
    const x={prepared:true,checkedReload:true,cuda:false,phase,arm,forwards:15,
      status:'research_inputs_verified',executionState:'completed'}
    for(const calls of [undefined,{G:15,D:0},{G:15,D:0,native:9},{G:15,D:1,native:19},{G:15,D:0,native:20}]){
      assert.throws(()=>check({...x,calls},phase))
    }
  }
})

test('preflight, interrupted publication, unknown dispatch and confirmed worker remain distinct',async t=>{
  const {dispatchState:status,machineReference:pin}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const dir=fs.mkdtempSync(tmpdir()+'/dispatch-test-')
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const put=(key,data)=>{const p=dir+'/'+key+'.json';fs.writeFileSync(p,JSON.stringify(data),{flag:'wx'});return pin(p)}
  const ticket=put('ticket',{phase:'first'})
  assert.equal(status(dir),'not_dispatched')
  const dispatch=put('dispatch-intent',{ticket})
  assert.equal(status(dir),'unknown')
  put('accepted',{ticket,dispatch,pid:process.pid})
  assert.equal(status(dir),'dispatched')
  fs.appendFileSync(ticket.path,' ')
  assert.equal(status(dir),'unknown')
})

test('continuation rejection must record a reason and cannot display full completion',async()=>{
  const {outcome,gateReason}=await import('../lib/ai-painter-independence.mjs')
  const refusal=gateReason({time:false,jobs:true,storage:false})
  assert.match(refusal,/资源门/)
  assert.match(gateReason({stable:false}),/退化/)
  assert.equal(gateReason({active:false}),'已取消')
  assert.equal(gateReason({signal:true,state:true}),null)
  assert.throws(()=>outcome(20,'completed','first',null))
  assert.throws(()=>outcome(20,'completed','last',null))
  assert.equal(outcome(20,'completed','first',refusal).续段,'未执行')
  assert.equal(outcome(null,'failed_closed','last','中断').续段,'未知')
  assert.equal(outcome(27,'failed_closed','last','数值拒绝').续段,'中止')
  assert.equal(outcome(30,'completed','last',null).续段,'已完成')
})

test('R1 checks one package and full history including a separate confirmation allocation',async()=>{
  const {researchRoom:room,budgetGate}=await import('../lib/ai-painter-independence.mjs')
  const mib=2**20
  assert(room(56*mib,108*mib,0,72*mib))
  assert(!room(56*mib,108*mib,1,72*mib))
  assert(!room(56*mib,108*mib+1,0,72*mib))
  assert(!room(56*mib,100*mib,1,72*mib))
  assert(room(127*mib,109*mib))
  assert(!room(127*mib,109*mib,1))
  for(const n of [NaN,-1,.25,Infinity])assert.throws(()=>room(n,0))
  const p=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v5.json'))
  const audit={storageContract:p.storageContract,runId:p.runId,storage:Array(5).fill({nominal:1,peak:2}),
    times:Array(2).fill({total:700,withMargin:770})}
  const x={current:56*mib-2,history:108*mib}
  assert(budgetGate(p.limits,audit,x).eligible)
  assert(!budgetGate(p.limits,audit,{...x,current:x.current+1}).eligible)
  assert(!budgetGate(p.limits,audit,{...x,history:x.history+1}).eligible)
  assert.throws(()=>budgetGate(p.limits,{...audit,storageContract:{...p.storageContract,shared:385*mib}},x))
  assert.throws(()=>budgetGate(p.limits,audit,0))
  const previous={...audit,runId:'independence-164-v4'}
  assert(!budgetGate(p.limits,previous,80873114).eligible)
})

test('an atomic .pending rename is counted at the destination and never treated as free space',async t=>{
  const {directoryBytes}=await import('../lib/ai-painter-independence.mjs')
  const path=await import('node:path'),os=await import('node:os')
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r1-stage-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const pending=path.join(dir,'.frame.bin.1.pending')
  fs.writeFileSync(pending,'12345')
  const list=fs.readdirSync
  let first=true
  t.mock.method(fs,'readdirSync',(root,...args)=>{
    const files=list(root,...args)
    if(first&&root===dir){first=false;fs.renameSync(pending,path.join(dir,'frame.bin'))}
    return files
  })
  assert.equal(directoryBytes(dir),5)
  assert(!first)
  assert.throws(()=>directoryBytes(path.join(dir,'missing')),e=>e.code==='ENOENT')
})

test('Full-Base and Full-Detail preserve the R1 parent and have a separate bounded scope',async()=>{
  const {fullResearchRoom:room,budgetGate}=await import('../lib/ai-painter-independence.mjs')
  const mib=2**20,amount=232*mib,history=616*mib
  assert(room(amount,history))
  assert(room(160*mib,history,0,72*mib))
  assert(!room(160*mib,history,1,72*mib))
  assert(!room(amount,history+1))
  const p=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v6.json'))
  const prev=JSON.parse(fs.readFileSync(p.inputs.precedingPolicy.path))
  assert.deepEqual(p.trainable,{F:'Full-Base',J:'Full-Detail'})
  assert.equal(p.factor,prev.factor)
  assert.deepEqual(p.parent,prev.parent)
  assert.deepEqual(p.optimizer,prev.optimizer)
  assert.equal(p.initialization.constructor,'empty')
  assert.match(p.initialization.beforeFirstUpdate,/B10/)
  assert.deepEqual(p.trainingWorlds,[policy.target])
  assert.deepEqual(p.orderPerArm,Array(20).fill(policy.target))
  assert.deepEqual(p.calls.schedule.entrance,{F:[14,3,17],J:[27,3,34]})
  assert.deepEqual(p.limits,{...prev.limits,artifactMiB:232})
  assert.deepEqual(p.retained,[...prev.retained,prev.runId])
  assert.deepEqual([p.formalTraining,p.publish,p.retries],[false,false,0])
  const audit={storageContract:p.storageContract,runId:p.runId,storage:Array(5).fill({nominal:1,peak:2}),
    times:Array(2).fill({total:700,withMargin:771})}
  const x={current:160*mib-2,history}
  assert(budgetGate(p.limits,audit,x).eligible)
  assert(!budgetGate(p.limits,audit,{...x,current:x.current+1}).eligible)
  assert(!budgetGate(p.limits,audit,{...x,history:history+1}).eligible)
  assert.throws(()=>budgetGate(p.limits,audit,{...x,history:157436597}))
  assert.throws(()=>budgetGate(prev.limits,audit,x))
  for(const change of [{confirmation:0},{shared:1280*mib},{records:0},{revision:prev.revision}]){
    assert.throws(()=>budgetGate(p.limits,{...audit,storageContract:{...audit.storageContract,...change}},x))
  }
})

test('same-depth study separates weight change, useful learning and harmful neighbor drift',async()=>{
  const {learningEvidence,gateReason}=await import('../lib/ai-painter-independence.mjs')
  const row=(mae,corr,error,failures=[])=>({neighbors:{failures},
    cells:[{key:'038',scale:4,mae,edge:{corr,error},body:{corr,error}}]})
  const b=row(.25,null,.09)
  assert.equal(learningEvidence(b,b).learning,false)
  assert.equal(learningEvidence(b,row(.249,null,.08)).learning,false)
  const hit=learningEvidence(b,row(.23,null,.08,['012']))
  assert(hit.learning&&!hit.protected&&!hit.tests[0].edge.threshold)
  assert.equal(hit.tests[0].edge.rise,null)
  assert.match(gateReason({signal:true,learning:true,neighbors:false}),/退化/)
  assert.match(gateReason({signal:true,learning:false,neighbors:true}),/学习/)
  const rise=learningEvidence(row(.25,.1,.09),row(.249,.14,.08))
  assert(rise.learning&&rise.tests[0].body.threshold)
  assert.throws(()=>learningEvidence(b,row(NaN,null,.1)))
})

function rockLightFixture(){
  const zones={cells:[]},frame={}
  for(const key of ['036','038'])for(const scale of [1,4]){
    const n=scale===1?16384:49152,suffix=scale===1?key:''
    const ground=frame['terrain'+suffix]??=new Float32Array(3*n)
    const final=frame[suffix||'fit']??=new Float32Array(3*n)
    frame['typed'+suffix]??=new Float32Array(3*n)
    frame['base'+suffix]??=new Float32Array(3*n)
    const positions=[1,2,3,5,6,7].map((v,j)=>{
      const i=(key==='036'?2050:4098)+j,ref=v/8
      const area=scale===1?1:[1,12,3,3,12,1][j]/16
      for(const c of [0,n,2*n])ground[i+c]=final[i+c]=[1,7,4,4,1,7][j]/8
      return [i,area,j===1||j===4?area:0,ref,ref,ref,0,0]
    })
    zones.cells.push({key,scale,positions})
  }
  return {zones,frame}
}

test('rock light and dark groups use coverage for thresholds and means, including partial interiors',async()=>{
  const {rockComponents}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=rockLightFixture()
  const rows=rockComponents(frame,zones)
  for(const row of rows){
    if(row.scale===1){
      assert.deepEqual(row.support,{hiN:2,loN:2,hiMass:2,loMass:2})
      assert(Math.abs(row.reference-.625)<1e-12)
      continue
    }
    // Extreme sites alone give +.75. Including the two heavy sites reverses it.
    for(const gap of row.direction)assert(Math.abs(gap+8.25/13)<1e-12)
    assert(Math.abs(row.reference-6.75/13)<1e-12)
    assert.deepEqual(row.support,{hiN:2,loN:2,hiMass:13/16,loMass:13/16})
    const inner=row.interior
    assert.deepEqual(inner.support,{hiN:2,loN:2,hiMass:.25,loMass:.25})
    for(const gap of inner.direction)assert(Math.abs(gap-.1875)<1e-12)
  }
  for(const c of zones.cells)c.positions.reverse()
  assert.deepEqual(rockComponents(frame,zones),rows)
})

test('rock light and dark groups include ties and leave indistinct or empty regions unscored',async()=>{
  const {rockComponents}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=rockLightFixture()
  const [a,b]=zones.cells
  for(const [i,p] of a.positions.entries()){
    const v=[1,2,2,6,6,7][i]/8
    p.splice(3,3,v,v,v)
    p[2]=p[1]
  }
  for(const p of b.positions)p.splice(3,3,.25,.25,.25)
  const [native,map]=rockComponents(frame,zones)
  assert.deepEqual(native.support,{hiN:3,loN:3,hiMass:3,loMass:3})
  for(const row of [native.interior,map,map.interior]){
    assert.equal(row.reference,null)
    assert.deepEqual(row.direction,[null,null,null,null])
    assert.deepEqual(row.support,{hiN:0,loN:0,hiMass:0,loMass:0})
  }
})

test('rock light and dark groups reject invalid areas, aliases, and corrupt samples',async()=>{
  const {rockComponents}=await import('../lib/ai-painter-independence.mjs')
  for(const mutate of [
    ([a,b])=>{a[0]=b[0]},([a])=>{a[0]=-1},([a])=>{a[0]=49152},
    ([a])=>{a[1]=.1},([a])=>{a[1]=0},([a])=>{a[1]=2},
    ([a])=>{a[2]=.01},([a])=>{a[2]=1},([a])=>{a[2]=-.25},
    ([a])=>{a[3]=NaN},([a])=>{a[4]=1.01},
    (p,c)=>{c[1]=c[3]},(p,c)=>{c[1].scale=2},(p,c)=>{c[1].key='012'},
    ([a],c,f)=>{f.typed[a[0]]=Infinity},([a],c,f)=>{f.fit[a[0]]=0}
  ]){
    const {frame,zones}=rockLightFixture()
    mutate(zones.cells[1].positions,zones.cells,frame)
    assert.throws(()=>rockComponents(frame,zones),assert.AssertionError)
  }
})

test('rock uniform logit offsets cannot add missing detail, with or without projection',async()=>{
  const {rockComponents}=await import('../lib/ai-painter-independence.mjs')
  const {zones,frame}=rockLightFixture()
  for(const [key,x] of Object.entries(frame))x.fill(/^(typed|base)/.test(key)?0:.5)
  for(const project of [false,true]){
    const result=rockComponents(frame,zones,project)
    for(const r of result){
      assert.equal(r.bias.project,project)
      assert.equal(r.bias.excluded,true)
      assert(r.bias.upper>=2e-5&&r.bias.upper<2.1e-5)
      assert(r.bias.minSpatialRms>.003)
    }
  }
  for(const p of zones.cells[0].positions)p.splice(3,3,.25,.25,.25)
  assert.equal(rockComponents(frame,zones,true)[0].bias,null)
  assert.throws(()=>rockComponents(frame,zones,'J'),assert.AssertionError)
  const i=zones.cells[1].positions[0][0]
  frame.base[i]=.1
  frame.fit[i]=1/(1+Math.exp(-frame.base[i]))
  assert(rockComponents(frame,zones)[1].bias)
  assert.throws(()=>rockComponents(frame,zones,true),/footprint normal/)
})

test('rock uniform offset bound covers re-centering, clipping and unequal cell coverage',async()=>{
  const {rockComponents}=await import('../lib/ai-painter-independence.mjs')
  const {zones,frame}=rockLightFixture()
  const {positions}=zones.cells[1],n=49152,weights=[.2126,.7152,.0722]
  const sigmoid=x=>1/(1+Math.exp(-x)),peak=a=>Math.max(...a.map(Math.abs))
  const dot=(a,b)=>a.reduce((s,x,j)=>s+x*b[j],0)
  const clipped=new Set()
  function gap(shift,write=false){
    const values=positions.map(([i],j)=>{
      const raw=j%2?[.12,-.12,.05]:[.045,.06,.055]
      const typed=[j/70,-j/45,j/51]
      const x=typed.map((t,k)=>t+shift[k])
      const normal=x.map((v,k)=>weights[k]*sigmoid(v)*sigmoid(-v))
      const mean=dot(normal,raw)/normal.reduce((s,t)=>s+t,0)
      const delta=raw.map(v=>v-mean)
      const scale=Math.min(1,peak(raw)/peak(delta))
      const out=x.map((v,k)=>sigmoid(v+scale*delta[k]))
      if(write){
        clipped.add(scale<1)
        for(let k=0;k<3;k++){
          frame.terrain[i+k*n]=.5
          frame.typed[i+k*n]=typed[k]
          frame.base[i+k*n]=scale*delta[k]
          frame.fit[i+k*n]=out[k]
        }
      }
      return dot(weights,out)
    })
    return (values[5]+12*values[4]-values[0]-12*values[1])/13
  }
  gap([0,0,0],true)
  assert.equal(clipped.size,2)
  const before=structuredClone(frame)
  const {bias}=rockComponents(frame,zones,true)[1]
  assert(bias.upper<.02&&!bias.excluded)
  assert.equal(bias.minSpatialRms,0)
  for(const x of [-12,0,1])for(const y of [0,4,28])for(const z of [-4,0,10])
    assert(gap([x,y,z])<=bias.upper)
  assert.deepEqual(frame,before)
})

function detailFixture(){
  const zones={windows:{'036':[4,8],'038':[8,8]},cells:[]},frame={}
  for(const key of ['036','038']){
    const pixels=[],cells=[],origin=769+zones.windows[key][0]/4
    const y=frame[key]=new Float32Array(3*128*128).fill(.5)
    frame['terrain'+key]=new Float32Array(y.length).fill(.5)
    for(let j=4;j<8;j++)for(let x=4;x<8;x++){
      const i=j*128+x,r=x%2?.375:.625
      for(let c=0;c<3;c++)y[i+c*16384]=r
      pixels.push([i,1,1,r+.125,r+.125,r+.125,0,0])
    }
    cells.push([origin,1])
    zones.cells.push({key,scale:1,positions:pixels},{key,scale:4,positions:cells})
  }
  return {zones,frame}
}

test('rock detail separates signed texture from a missing cell mean without inflating positions',async()=>{
  const {rockCellReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=detailFixture()
  const original=structuredClone(frame)
  const check=()=>rockCellReview(frame,frame,frame,zones)
  const rows=check()
  assert.deepEqual(rows.map(x=>x.key),['036','038'])
  for(const r of rows){
    assert.equal(r.cells,1)
    assert.equal(r.sites,16)
    assert.equal(r.full,1)
    assert.equal(r.limit,.125-1/255)
    assert(r.rejectGain&&r.rejectFixedBodyMean)
    for(const s of [r.common,r.zero,r.endpoint]){
      assert(Math.abs(s.requiredRms-.125)<1e-12)
      assert(Math.abs(s.objectRms-.125)<1e-12)
      assert(Math.abs(s.gainFloor-.125)<1e-9)
      assert(Math.abs(s.fixedBodyMeanFloor-.125)<1e-9)
    }
  }
  assert.deepEqual(frame,original)
  const native=zones.cells[0].positions
  native.splice(2)
  zones.cells[1].positions[0][1]=2/16
  for(const row of native)row.splice(3,3,.5,.5,.5)
  const partial=check()[0]
  assert.equal(partial.full,0)
  assert.equal(partial.sites,2)
  assert.equal(partial.endpoint.requiredRms,0)
  assert(partial.endpoint.gainFloor<1e-10&&!partial.rejectGain)
  // An unlabelled pixel belongs to the full cell but not to its body.
  for(let c=0;c<3;c++)frame['036'][6*128+4+c*16384]=1
  // Detail is 13/128 and -19/128. The larger slope fixes the minimum.
  assert(Math.abs(check()[0].endpoint.gainFloor-3/152)<1e-9)
  assert.equal(check()[0].endpoint.fixedBodyMeanFloor,0)
})

test('rock detail rejects repeated sites, wrong grid phase, mismatched areas and missing evidence',async()=>{
  const {rockCellReview}=await import('../lib/ai-painter-independence.mjs')
  for(const change of [
    z=>{z.windows['036'][0]++},z=>{z.windows['038'][1]+=4},
    z=>{z.cells[0].positions[0][0]++},z=>{z.cells[1].positions[0][1]=.5},
    z=>{z.cells[1].positions.push(z.cells[1].positions[0])},
    z=>{z.cells[0].positions=[]},z=>{z.cells.push(z.cells[0])},
    z=>{z.cells.pop()},(_,f)=>{delete f.terrain036},
    (_,f)=>{f['036'][4*128+4]=NaN},(_,f)=>{f.terrain038[4*128+4]=-1},
  ]){
    const {frame,zones}=detailFixture()
    change(zones,frame)
    assert.throws(()=>rockCellReview(frame,frame,frame,zones),assert.AssertionError)
  }
})

test('continuation review runs component and geometry checks on a harmful endpoint without a dispatch',async()=>{
  const {continuationRockReview}=await import('../lib/ai-painter-independence.mjs')
  const stats={corr:null,error:.02,sites:15}
  const scores=mae=>({neighbors:{failures:[]},cells:continuationMeasurements()[0].vsB10.tests.map(({key,scale})=>({
    key,scale,mae:key==='002'?.2:mae,body:stats,edge:stats
  }))})
  const history=[{step:11,scores:scores(.201)},{step:15,scores:scores(.209)},{step:20,scores:scores(.21)}]
  let calls=0
  const run=(sequence,cancelled=false)=>continuationRockReview('F',scores(.2),scores(.205),sequence,
    ()=>{calls++;return {example:true}},cancelled)
  assert.equal(run(history.slice(0,1)).analysis,null)
  assert.equal(run([...history,{step:21,scores:scores(.2)}]).analysis,null)
  const cancelled=run(history,true)
  assert(cancelled.analysis.candidates.every(x=>x.cause==='cancelled'))
  assert.equal(calls,0)
  const {analysis,first,trail}=run(history)
  assert.equal(first.step,15)
  assert.equal(trail.at(-1).failures.length,4)
  assert.deepEqual(analysis.history.map(x=>x.key),['components','geometry'])
  assert.equal(analysis.history[1].result.length,4)
  assert.equal(analysis.next,null)
  assert.equal(calls,1)
  assert.throws(()=>run([...history].reverse()))
  assert.throws(()=>run([]))
})

test('rejected rock endpoint keeps geometry and valid attribution when a component is missing',async()=>{
  const {continuationRockReview,rockComponents}=await import('../lib/ai-painter-independence.mjs')
  const stats={corr:null,error:.02,sites:15}
  const scores=mae=>({neighbors:{failures:[]},cells:continuationMeasurements()[0].vsB10.tests.map(({key,scale})=>({
    key,scale,mae:key==='002'?.2:mae,body:stats,edge:stats
  }))})
  const run=(components,stop=false)=>continuationRockReview('J',scores(.2),scores(.205),
    [{step:11,scores:scores(.201)},{step:15,scores:scores(.21)}],components,stop)
  const missing=()=>rockComponents({},{cells:[{key:'038',scale:4,positions:[]}]})
  const original=run(()=>({ok:true}))
  const failed=run(missing)
  assert.deepEqual(failed.first,original.first)
  assert.deepEqual(failed.trail,original.trail)
  assert.equal(failed.first.step,15)
  assert.equal(failed.first.failures.length,4)
  const {analysis}=failed
  assert.deepEqual(analysis.history,[original.analysis.history[1]])
  assert.equal(analysis.history[0].key,'geometry')
  assert.equal(analysis.history[0].result.length,4)
  assert.equal(analysis.candidates.find(x=>x.key==='components').cause,'diagnostic-failed')
  assert.equal(analysis.candidates.find(x=>x.key==='managed').cause,'unknown-update')
  assert.equal(analysis.next,null)
  assert.equal(analysis.plans,null)
  assert.equal(analysis.failures[0].code,'ERR_ASSERTION')
  assert(analysis.failures[0].reason)
  const calls=[]
  const parts={
    common:()=>{calls.push('common');return [1]},
    zero:missing,endpoint:()=>{calls.push('endpoint');return [2]},
    detail:()=>assert.fail('wrong phase'),transfer:()=>{calls.push('transfer');return [3]}
  }
  assert(run(parts,true).analysis.candidates.every(x=>x.cause==='cancelled'))
  assert.deepEqual(calls,[])
  const mixed=run(parts).analysis
  assert.deepEqual(calls,['common','endpoint','transfer'])
  assert.deepEqual(mixed.partial,{common:[1],endpoint:[2],transfer:[3]})
  assert.deepEqual(mixed.failures.map(x=>x.part),['zero','detail'])
  assert.deepEqual(mixed.history,analysis.history)
  assert.equal(mixed.next,null)
  assert.deepEqual(run({common:()=>[1],zero:()=>[2]}).analysis.history[0].result,{common:[1],zero:[2]})
  for(const code of ['ABORT_ERR','ENOMEM','EACCES','ENOENT','ERR_ASSERTION']){
    const error=Object.assign(new Error(code),{code})
    assert.throws(()=>run({common:()=>{throw error}}),e=>e===error)
  }
  assert.throws(()=>run({zero:()=>Promise.resolve({})}))
  assert.throws(()=>run({zero:()=>null}))
})

function continuationMeasurements(arms=['J']){
  const branch=()=>({tests:['002','036','038'].flatMap(key=>[1,4].map(scale=>({
    key,scale,reduction:key==='002'?.08:0
  })))})
  return arms.map(arm=>({arm,vsB10:branch(),vsZero:branch()}))
}

test('continuation rejects paired rock regression despite a learning signal, for each arm, anchor and scale',async()=>{
  const {continuationRockFailures,verifyContinuation}=await import('../lib/ai-painter-independence.mjs')
  const keys='both failure storage jobs time cumulative cpu finite learning neighbors stable state signal cleanup unconsumed active'.split(' ')
  const gates=Object.fromEntries(keys.map(k=>[k,true]))
  const run=(measured,arms)=>verifyContinuation({eligible:true,gates,measured,rockFailures:[]},arms)
  for(const arms of [['J'],['F','J']])for(const arm of arms){
    for(const anchor of ['vsB10','vsZero'])for(const scale of [1,4]){
      const m=continuationMeasurements(arms)
      const tests=m.find(a=>a.arm===arm)[anchor].tests.filter(t=>t.scale===scale)
      tests[1].reduction=-.014
      tests[2].reduction=-1/255
      run(m,arms)
      tests[2].reduction-=1e-10
      assert.deepEqual(continuationRockFailures(m,arms),[
        {arm,anchor,scale,increase036:.014,increase038:1/255+1e-10}
      ])
      assert.throws(()=>run(m,arms))
    }
  }
  const m=continuationMeasurements(['F','J'])
  m[0].vsZero.tests[2].reduction=-.01
  m[0].vsZero.tests[5].reduction=-.01
  m[0].vsB10.tests[4].reduction=-.01
  m[1].vsZero.tests[4].reduction=-.01
  run(m,['F','J'])
  assert.throws(()=>run(m,['J']))
  for(const change of [x=>x.pop(),x=>x.push(x[2]),x=>x[2]=x[3],x=>x[0].key='036',
    x=>x[4].scale='1',x=>x[4].reduction=NaN,x=>x[1].reduction=null,x=>x[3].reduction=1.1]){
    const arr=continuationMeasurements()
    change(arr[0].vsB10.tests)
    assert.throws(()=>run(arr,['J']))
  }
  assert.throws(()=>run([],['J']))
  assert.throws(()=>run(continuationMeasurements(['J','J']),['F','J']))
})

test('continuation requires the entire set of literal gates, including learning and protection',async()=>{
  const {verifyContinuation}=await import('../lib/ai-painter-independence.mjs')
  const keys='both failure storage jobs time cumulative cpu finite learning neighbors stable state signal cleanup unconsumed active'.split(' ')
  const gates=Object.fromEntries(keys.map(k=>[k,true]))
  const verify=g=>verifyContinuation({gates:g,eligible:true,measured:continuationMeasurements(),rockFailures:[]})
  verify(gates)
  for(const key of keys){
    const missing={...gates}
    delete missing[key]
    assert.throws(()=>verify(missing))
    for(const value of [false,1,'true'])assert.throws(()=>verify({...gates,[key]:value}))
  }
  assert.throws(()=>verify({...gates,other:true}))
})

test('expanded neighbor checks cover the new east strip and both renumber precisions',async()=>{
  const {researchScores}=await import('../lib/ai-painter-independence.mjs')
  const frame={},local=new Float32Array(3*128*128),world=new Float32Array(3*256*192)
  const zones={windows:{'002':[144,60],'036':[184,436],'038':[364,492]},cells:[],
    footprints:Object.fromEntries(Array.from({length:52},(_,i)=>[String(i+1).padStart(3,'0'),[8*(i+1),640,3,2]]))}
  Object.assign(zones.footprints,{'002':[195,148,31,22],'012':[164,141,11,21],
    '013':[286,147,19,14],'036':[241,494,15,20],'038':[423,554,10,13]})
  for(const key of ['002','036','038']){
    frame[key]=local
    for(const scale of [1,4])zones.cells.push({key,scale,positions:[[1025,1,1,0,0,0,0,0]]})
  }
  frame.fit=world
  for(const name of ['remove002','move002','size002','remove036','remove038','renumber','type002']){
    frame['native_'+name]=local
    frame['ctl_'+name]=world
  }
  frame.native_originEast=local
  frame.native_moveEast=local.slice()
  Object.assign(frame,{terrain002:local,ground_originEast:local,ground_move002:local,ground_moveEast:local})
  for(let y=87;y<101;y++)frame.native_moveEast.fill(.015,y*128+102,y*128+116)
  const reindex=world.slice()
  const channels=[.0001,.003,.00866470579]
  channels.forEach((v,c)=>{reindex[c*49152]=v})
  const score=(fields=frame,regions=zones,expanded=true)=>researchScores(fields,regions,expanded).neighbors
  const east=score()
  assert.deepEqual(east.failures,[{name:'moveEast',key:'013',scale:1,count:196,drift:Math.fround(.015)/3}])
  assert.deepEqual(east.worst,east.failures[0])
  const clean={...frame,native_moveEast:local}
  assert.equal(score(clean).failures.length,0)
  assert.equal(score(clean).checks,east.checks)
  const fp=score({...clean,ctl_renumber:reindex}).failures
  assert.equal(fp.length,1)
  assert(fp[0].peak<1/255&&fp[0].fp32Peak>=1/255)
  const partial={...frame}
  delete partial.native_moveEast
  delete partial.native_originEast
  delete partial.ground_originEast
  delete partial.ground_moveEast
  delete partial.ground_move002
  assert.equal(score(partial,zones,false).failures.length,0)
  assert.throws(()=>score(partial))
  const shifted=local.slice()
  shifted[87]=.1
  for(const key of ['native_originEast','native_moveEast','ground_originEast','ground_moveEast']){
    assert.throws(()=>score({...clean,[key]:shifted}),/overlap/)
    assert.throws(()=>score({...clean,[key]:world}))
    assert.throws(()=>score({...clean,[key]:local.slice().fill(NaN,127,128)}))
  }
  shifted[87]=1e-5
  assert.throws(()=>score({...clean,native_originEast:shifted}),/overlap/)
  shifted[87]=9.99e-6
  assert.equal(score({...clean,native_originEast:shifted}).failures.length,0)
  // RGB stays fixed. Only terrain in the same condition may match.
  for(const [west,east] of [['terrain002','ground_originEast'],['ground_move002','ground_moveEast']]){
    const a=local.slice(),b=local.slice(),last=3*128*128-128
    a[last+40]=.125
    a[last+127]=.25
    b[last]=.125
    b[last+87]=.25
    b[last+88]=.5 // unseen in the west
    const aligned={...clean,[west]:a,[east]:b}
    assert.deepEqual(score(aligned),score(clean))
    a[last+127]=0
    assert.throws(()=>score(aligned),/overlap/)
    for(const key of [west,east]){
      const missing={...clean}
      delete missing[key]
      assert.throws(()=>score(missing),/east control/)
      assert.throws(()=>score({...clean,[key]:new Float64Array(local.length)}))
    }
    b.fill(0)
    b[last+87]=1e-5
    assert.throws(()=>score({...clean,[east]:b}),/overlap/)
    b[last+87]=9.99e-6
    assert.deepEqual(score({...clean,[east]:b}),score(clean))
  }
  const westOnly=structuredClone(zones)
  delete westOnly.footprints['013']
  assert.throws(()=>score(clean,westOnly))
  assert.throws(()=>score(clean,{...zones,windows:{...zones.windows,'002':[860,60]}}))
  // A core spanning the two valid interiors is counted once per physical pixel.
  const boundary=structuredClone(zones)
  boundary.footprints['013']=[258,147,5,1]
  const moved=local.slice(),copy=local.slice()
  moved.fill(.03,87*128+114,87*128+119)
  copy.fill(.03,87*128+74,87*128+79)
  const split=score({...frame,native_move002:moved,native_moveEast:copy},boundary)
  assert.deepEqual(split.failures.map(r=>[r.name,r.key,r.count]),[['move002','013',2],['moveEast','013',3]])
})

test('unsafe zero cannot disappear at a recovered endpoint, equal thresholds differ',async()=>{
  const {driftViolation,successorEvidence}=await import('../lib/ai-painter-independence.mjs')
  for(const reindex of [false,true]){
    assert.equal(driftViolation(1/255-1e-10,reindex),false)
    assert.equal(driftViolation(1/255,reindex),reindex)
    assert.equal(driftViolation(1/255+1e-10,reindex),true)
  }
  assert.throws(()=>driftViolation(NaN))
  const frame=(step,fail)=>({step,scores:{cells:[],neighbors:{failures:fail?[{key:'012'}]:[]}}})
  for(const k of [0,1,2]){
    const frames=[0,1,2].map(i=>frame(i,i===k))
    assert.equal(successorEvidence(frames).protected,false)
    assert.equal(successorEvidence(frames).firstFailure.step,k)
  }
})

function concentricSizeFixture(){
  // The first visible 4x4 cell touches one corner pixel of a 6x6 footprint.
  // Its other fifteen pixels are not a separate exterior observation.
  const box=(x,w)=>({x,y:x,width:w,height:w})
  const variant=(key,footprint)=>({key,table:[{objectId:'test:002',kind:'tree',footprint}]})
  const variants=[variant('original',box(7,6)),variant('size002',box(9,2))]
  const pixels=[]
  for(const start of [4,16])for(let y=start;y<start+4;y++)for(let x=start;x<start+4;x++)pixels.push([128*y+x,1])
  const zones={footprints:{'002':[7,7,6,6]},windows:{'002':[0,0]},cells:[
    {key:'002',scale:1,positions:pixels},{key:'002',scale:4,positions:[[257,1],[1028,1]]}]}
  const controls={size002:{byScale:{}},remove002:{byScale:{}}}
  for(const scale of [1,4]){
    const metric=(pixels,mean,peak)=>({mass:pixels/(scale*scale),mean,peak,terrain:0,residual:.01})
    controls.size002.byScale[scale]={zones:{body:metric(32,.021,.04),core:metric(36,.04/36,.04),
      resized:metric(4,0,0),sizeBand:{...metric(32,.04/32,.04),above:1/32},far:{mass:1,mean:0}}}
    controls.remove002.byScale[scale]={zones:{sizeBand:metric(32,.02,.02)}}
  }
  return {zones,variants,controls}
}

test('size review excludes whole touched cells and never promotes exterior change to a strip response',async()=>{
  const {sizeResponseReview}=await import('../lib/ai-painter-independence.mjs')
  const {zones,variants,controls}=concentricSizeFixture()
  const result=sizeResponseReview(zones,variants,controls)
  assert.equal(result.touchedCells,9)
  assert.equal(result.band,32)
  assert.equal(result.acceptance,false)
  assert.equal(result.semantic,'UNKNOWN')
  const local=result.scales[1],map=result.scales[4]
  assert.equal(local.exteriorSites,31)
  assert.equal(map.exteriorSites,1)
  assert.equal(map.exteriorPixels,16)
  assert.deepEqual(local.innerPossible,{original:32,resized:0})
  assert.deepEqual(map.innerPossible,{original:1,resized:1})
  const neighbor={objectId:'test:003',kind:'tree',footprint:{x:7,y:7,width:1,height:1}}
  for(const row of variants)row.table.push(neighbor)
  assert.equal(sizeResponseReview(zones,variants,controls).scales[1].innerPossible.resized,1)
  for(const row of variants)row.table.pop()
  assert.deepEqual(map.aboveThreshold,{sites:9,pixels:1,minSites:1,maxSites:1})
  assert(local.exteriorLower>1/255&&local.stripResponds===false)
  assert(map.exteriorLower<=.002&&map.exteriorLower>.00199&&!map.stripResponds)
  assert(map.removalDistanceLower>1/255)
  const z=controls.size002.byScale[4].zones
  // Subtracting only the occupied fraction would produce a false positive.
  assert((z.body.mean*32-z.core.mean*36)/16>1/255)
  for(const net of [1/255-1e-9,1/255,1/255+1e-9]){
    z.sizeBand.mean=net
    z.core.mean=net*32/36
    assert.equal(sizeResponseReview(zones,variants,controls).scales[4].stripResponds,net>1/255)
  }
  z.far.mean=.001
  assert(!sizeResponseReview(zones,variants,controls).scales[4].stripResponds)
})

test('a fractional map cell cannot report an unattainable number of covered native pixels',async()=>{
  const {sizeResponseReview}=await import('../lib/ai-painter-independence.mjs')
  const {zones,variants,controls}=concentricSizeFixture()
  zones.footprints['002']=[4,4,8,8]
  for(const [i,x,w] of [[0,4,8],[1,6,4]])variants[i].table[0].footprint={x,y:x,width:w,height:w}
  for(const s of [1,4]){
    const z=controls.size002.byScale[s].zones
    z.sizeBand.mass=controls.remove002.byScale[s].zones.sizeBand.mass=48/(s*s)
    z.core.mass=64/(s*s)
    z.resized.mass=16/(s*s)
    z.sizeBand.above=1/48
    z.sizeBand.mean=.04/48
    z.core.mean=.04/64
  }
  // Each of the four touched cells contributes 12 pixels, never one.
  assert.throws(()=>sizeResponseReview(zones,variants,controls),/unreachable strip coverage/)
})

test('size evidence refuses mismatched phases, masks, incomplete changes and inconsistent observations',async()=>{
  const {sizeResponseReview}=await import('../lib/ai-painter-independence.mjs')
  for(const alter of [
    x=>x.zones.windows['002'][0]++,
    x=>x.zones.cells[0].positions.pop(),
    x=>x.zones.cells[1].positions[0][0]++,
    x=>x.zones.cells[1].positions[0][1]=.5,
    x=>x.zones.cells[1].positions.push([257,1]),
    x=>x.zones.cells[1].positions.pop(),
    x=>x.variants[1].table[0].footprint.x++,
    x=>x.variants[1].table[0].kind='rock',
    x=>x.variants.push(x.variants[1]),
    x=>x.controls.size002.byScale[1]=null,
    x=>x.controls.size002.byScale[4].zones.sizeBand.mass++,
    x=>x.controls.size002.byScale[4].zones.sizeBand.above=.01,
    x=>x.controls.size002.byScale[4].zones.sizeBand.above=0,
    x=>x.controls.size002.byScale[4].zones.core.mean=0,
    x=>x.controls.size002.byScale[4].zones.body.peak=NaN,
    x=>x.controls.size002.byScale[4].zones.far.mass=0,
    x=>x.controls.size002.byScale[4].zones.sizeBand.residual=Infinity,
    x=>x.controls.remove002.byScale[1].zones.sizeBand.mean=-.1
  ]){
    const f=concentricSizeFixture()
    alter(f)
    assert.throws(()=>sizeResponseReview(f.zones,f.variants,f.controls))
  }
})

test('common B10 references require both exact dictionaries and preserve historical policy behavior',async()=>{
  const {verifyCommonEncoding:verify}=await import('../lib/ai-painter-independence.mjs')
  const legacy=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json'))
  assert.equal(verify(legacy),false)
  const commonCpuFrame={path:'.runtime/ai-painter/learning-capacity-experiments/independence-164-v7/cpu/frame-10.bin',
    sha256:'fde48b9bc176238e36d22995ffc63653675c32bd38bb7901ccedd370807714c0',bytes:2726538}
  const commonGpuFrame={path:'.runtime/ai-painter/learning-capacity-experiments/independence-164-v6/first/F/frame-10.bin',
    sha256:'05a62ca32d466073ffbb3458a71c1564b355b70593667cd3180a51a2efc8972e',bytes:2752529}
  const inputs={commonCpuFrame,commonGpuFrame}
  const candidate={runId:legacy.runId,commonEncoding:'B10-common-exact-v1',inputs}
  assert.equal(verify(candidate),true)
  const {successorOptions}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const propose=patch=>successorOptions([{...plan,...patch}],remaining)
  const selected=propose(candidate).next
  assert.deepEqual(selected.inputs,inputs)
  assert.notEqual(selected.inputs.commonCpuFrame,inputs.commonCpuFrame)
  assert.equal(selected.commonEncoding,candidate.commonEncoding)
  assert(!Object.hasOwn(selected,'runId'))
  for(const patch of [{inputs},{commonEncoding:candidate.commonEncoding},{...candidate,inputs:{commonCpuFrame}},
    {...candidate,inputs:{...inputs,commonGpuFrame:commonCpuFrame}}]){
    assert.equal(propose(patch).next,null)
    assert.deepEqual(propose(patch).options[0].causes,['encoding'])
  }
  for(const bad of [{inputs},{...candidate,runId:'independence-164-v7'},
    {...candidate,commonEncoding:null},{...candidate,inputs:{commonCpuFrame}},
    {...candidate,inputs:{...inputs,commonGpuFrame:commonCpuFrame}},
    ...[{bytes:1},{sha256:'e'.repeat(64)},{path:'other/frame-10.bin'}].map(change=>({
      ...candidate,inputs:{...inputs,commonCpuFrame:{...commonCpuFrame,...change}}
    }))])assert.throws(()=>verify(bad),assert.AssertionError)
})

test('common B10 reference reconstructs the same bytes and rejects mismatched roles or extra content',async()=>{
  const {commonFramePayload:resolve,commonBytes}=await import('../lib/ai-painter-independence.mjs')
  const {createHash}=await import('node:crypto')
  const description=bytes=>({bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')})
  const source=Buffer.from('isolated dictionary bytes')
  const ref=description(source)
  const root='.runtime/ai-painter/learning-capacity-experiments/independence-164-v8/'
  const current={...ref,path:root+'first/J/frame-10.bin'}
  assert.equal(commonBytes({},'gpu',current,source),source)
  for(const patch of [{bytes:ref.bytes+1},{sha256:'1'.repeat(64)},{path:root+'cpu/frame-10.bin'},
    {path:root+'first/J/frame-zero.bin'},{path:root+'first/J/frame-11.bin'}])
    assert.throws(()=>commonBytes({},'gpu',{...current,...patch},source),assert.AssertionError)
  const marker=Buffer.from(['B10-common-exact-v1','cpu',ref.bytes,ref.sha256,''].join('\n'))
  const read=(b,device='cpu')=>resolve(device,b,source,ref)
  assert.deepEqual(read(marker),source)
  const changed=Buffer.from(source)
  changed[0]^=1
  assert.deepEqual(read(changed),changed)
  for(const invalid of [()=>read(marker,'gpu'),()=>read(marker,'other'),()=>read(source),
    ()=>read(marker.subarray(0,-1)),()=>read(Buffer.concat([marker,marker])),
    ()=>resolve('cpu',marker,changed,ref),()=>resolve('cpu',marker,marker,description(marker))]){
    assert.throws(invalid,assert.AssertionError)
  }
})

test('effective readout recomputes all four component records and checks all frozen fields independently',async()=>{
  const {verifyZeroComponents:verify}=await import('../lib/ai-painter-independence.mjs')
  const contract=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json'))
  const keys=contract.calls.arrays,frozen=keys.filter(k=>/^(terrain|typed|soil_|ground_)/.test(k))
  assert.equal(frozen.length,26)
  const before=Object.fromEntries(keys.map((k,i)=>[k,i.toString(16).padStart(64,'0')]))
  const hashes={...before},components={}
  for(const output of ['fit','002','036','038']){
    const field=output==='fit'?'base':'base'+output
    const rgbChanged=output!=='036',changed=output==='038'?[]:[field]
    if(rgbChanged)hashes[output]='a'.repeat(64)
    if(changed.length)hashes[field]='b'.repeat(64)
    components[output]={rgbChanged,changed}
  }
  const row={arm:'J',step:10,baseline:'effective',detail:false,switches:contract.switches.J,hashes,components}
  const check=obs=>verify(contract,before,obs,'J')
  assert.deepEqual(check(row),components)
  for(const key of frozen){
    const changed=structuredClone(row)
    changed.hashes[key]='c'.repeat(64)
    assert.throws(()=>check(changed),/zero-step component drift/)
  }
  for(const key of ['native_remove036','held157','ctl_size002'])
    assert.deepEqual(check({...row,hashes:{...hashes,[key]:'c'.repeat(64)}}),components)
  for(const mutate of [
    x=>{x.baseline='common'},x=>{x.step=11},x=>{x.arm='F'},x=>{x.detail=true},
    x=>{x.switches.readout=false},x=>{delete x.hashes.ground_originEast},
    x=>{x.hashes['036']=123},x=>{x.hashes.fit=before.fit},x=>{x.hashes.base002=before.base002},
    x=>{x.components['036'].rgbChanged=true},x=>{x.components['038'].changed=['base038']},
    x=>{delete x.components.fit},x=>{x.components.extra={}}
  ]){
    const obs=structuredClone(row)
    mutate(obs)
    assert.throws(()=>check(obs),assert.AssertionError)
  }
  const off={...contract.switches.J,readout:false}
  const paired={...contract,arms:['F','J'],switches:{...contract.switches,F:off}}
  assert.deepEqual(verify(paired,before,{...row,arm:'F',switches:off},'F'),components)
  assert.throws(()=>verify(paired,before,{...row,arm:'F'},'F'))
})

test('zero encoding is bound to the effective frame only, separately from the checkpoint',async()=>{
  const {verifyZeroEncoding:verify}=await import('../lib/ai-painter-independence.mjs')
  const runId='independence-164-v8',zeroEncoding='B10-zero-shorter-v1'
  const policy={runId,zeroEncoding},frame={baseline:'effective',step:10,zeroEncoding}
  verify(policy,frame)
  verify({runId,checkpointEncoding:'B10-bits-frozen-v1'},{baseline:'effective',step:10})
  assert.throws(()=>verify(policy,{baseline:'effective',step:10}))
  assert.throws(()=>verify({runId},frame))
  assert.throws(()=>verify({...policy,runId:'independence-164-v7'},frame))
  for(const invalid of [null,undefined,true,'B10-bits-frozen-v1','']){
    assert.throws(()=>verify({runId,zeroEncoding:invalid},{...frame,zeroEncoding:invalid}))
    assert.throws(()=>verify(policy,{...frame,zeroEncoding:invalid}))
  }
  for(const patch of [{step:11},{baseline:'common'},{baseline:'trained'}]){
    assert.throws(()=>verify(policy,{...frame,...patch}))
  }
})

test('independent review binds the full observation sequence to each segment and its effective zero',async t=>{
  const {verifyReviewedArm:verify,researchShape,machineReference:pin}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const root=fs.mkdtempSync(tmpdir()+'/review-frames-')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const put=(path,body)=>{fs.writeFileSync(path,JSON.stringify(body),{flag:'wx'});return pin(path)}
  const contract=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json'))
  const switches=contract.switches.J,off={...switches,composition:false,readout:false}
  const before=Object.fromEntries(contract.calls.arrays.map(k=>[k,'a'.repeat(64)]))
  const after={...before},components={}
  for(const key of ['fit','002','036','038']){
    const name=key==='fit'?'base':'base'+key
    after[key]=after[name]='b'.repeat(64)
    components[key]={rgbChanged:true,changed:[name]}
  }
  const parent={id:10},neighbors={checks:1,max:0,worst:null,failures:[]}
  const counts=step=>({generator:step,discriminator:step})
  for(const [mode,segments,stage,start,end,steps] of [
    ['observe',[0],'first',10,10,[]],['single',[1],'first',10,11,[11]],
    ['single',[8,5],'first',10,18,[11,15,18]],['single',[8,5],'last',18,23,[19,20,23]]
  ]){
    const plan={...contract,...researchShape(mode,segments)}
    const base=root+'/'+end,first=base+'/first/J/',folder=base+'/'+stage+'/J/'
    for(const path of [first,folder])fs.mkdirSync(path,{recursive:true})
    const frame=(dir,tag,step,baseline,extra={})=>{
      const arrays=put(dir+'frame-'+tag+'.bin',[tag])
      const row={step,baseline,arm:'J',detail:false,arrays,counts:counts(step),switches,neighbors,state:{id:step},...extra}
      return {row,ref:put(dir+'obs-'+tag+'.json',row)}
    }
    const baseline=frame(first,10,10,'common',{hashes:before,switches:off}).ref
    const zero=frame(first,'zero',10,'effective',{hashes:after,components})
    const trained=steps.map(step=>frame(folder,step,step,'trained'))
    const endpoint=trained.at(-1)??zero,checkpoint=put(folder+'research.pt.z',[end])
    const refs={end,baseline,checkpoint,zero:zero.ref,endpoint:endpoint.ref,switches}
    const source={...refs,arm:'J',start,checkedReload:true,observed:steps,counts:counts(end),parent,endStates:{id:end}}
    const observed=trained.map(({row})=>({step:row.step,file:row.arrays,neighbors:row.neighbors}))
    const proof={...refs,detail:false,state:{id:end},calls:{G:1,D:0,native:1},frame:endpoint.row.arrays,
      neighbors,observed,errors:{fit:0,'002':0},outputs:{fit:after.fit,'002':after['002']}}
    const check=(s,a)=>verify(base,plan,stage,'J',s,a)
    check(source,proof)
    const frozen={...plan,checkpointEncoding:'B10-bits-frozen-v1'}
    if(mode==='observe')verify(base,frozen,stage,'J',source,proof)
    else assert.throws(()=>verify(base,frozen,stage,'J',source,proof),/invalid research encoding/)
    assert.throws(()=>verify(base,{...plan,checkpointEncoding:null},stage,'J',source,proof),/invalid research encoding/)
    for(const patch of [{checkedReload:'false'},{start:start-1},{observed:[start,...steps]},{arm:'F'}])
      assert.throws(()=>check({...source,...patch},proof))
    for(const patch of [{observed:undefined},{observed:[...observed,{}]},{neighbors:{...neighbors,max:1}},
      {frame:{...proof.frame,bytes:0}},{switches:off},{state:{}},{calls:{G:2,D:0,native:1}},
      {errors:{...proof.errors,fit:1e-5}},{outputs:{...proof.outputs,fit:[after.fit]}},{outputs:{...proof.outputs,extra:after.fit}}])
      assert.throws(()=>check(source,{...proof,...patch}))
    if(!steps.length){
      assert.throws(()=>check({...source,endpoint:baseline},{...proof,endpoint:baseline}))
      continue
    }
    if(steps.length>1){
      for(const list of [observed.slice(1),[...observed].reverse(),[observed[0],...observed.slice(0,-1)]])
        assert.throws(()=>check({...source,observed:list.map(item=>item.step)},{...proof,observed:list}))
    }
    const [head,...rest]=observed
    for(const patch of [{step:start},{file:zero.row.arrays},{neighbors:{...neighbors,failures:[{key:'012'}]}}])
      assert.throws(()=>check(source,{...proof,observed:[{...head,...patch},...rest]}))
    if(steps.length>1){
      const {row,ref}=trained[0]
      const atLimit={checks:1,max:1/255,worst:{key:'012',count:1,drift:1/255},failures:[]}
      const sameReceipt=neighbors=>{
        fs.writeFileSync(ref.path,JSON.stringify({...row,neighbors}))
        check(source,{...proof,observed:[{...head,neighbors},...rest]})
      }
      sameReceipt(atLimit)
      for(const item of [{...neighbors,checks:0},{...neighbors,failures:[{key:'012'}]},
        {...atLimit,max:0.004,worst:{...atLimit.worst,drift:0.004}}])assert.throws(()=>sameReceipt(item))
      sameReceipt(neighbors)
    }
    fs.appendFileSync(head.file.path,' ')
    assert.throws(()=>check(source,proof))
  }
})

test('frozen state binds both clocks, all parameters and the effective endpoint to the parent',async()=>{
  const {verifyFrozenState}=await import('../lib/ai-painter-independence.mjs')
  const digest='b'.repeat(64),different='d'.repeat(64)
  const parent=Object.fromEntries(['networks','adamw','rng','cudaRng','modes','counts','history'].map(k=>[k,digest]))
  const group=n=>Array.from({length:n},()=>({weight:digest,moments:digest,step:10}))
  const state={G:group(109),D:group(14),GBuffers:digest,DBuffers:digest}
  const zero={path:'first/J/obs-zero.json',bytes:10,sha256:digest}
  const row={arm:'J',start:10,end:10,parent,initial:parent,endStates:parent,before:state,after:state,
    counts:{generator:10,discriminator:10},observed:[],calls:{G:0,D:0,native:0},zero,endpoint:zero}
  verifyFrozenState(row,parent)
  for(const key of Object.keys(parent)){
    const changed={...parent,[key]:different}
    for(const field of ['parent','initial','endStates']){
      assert.throws(()=>verifyFrozenState({...row,[field]:changed},parent))
    }
    assert.throws(()=>verifyFrozenState(row,changed))
  }
  for(const key of ['G','D']){
    const change=structuredClone(state)
    change[key][0].moments=different
    assert.throws(()=>verifyFrozenState({...row,after:change},parent))
    change[key][0].step=11
    assert.throws(()=>verifyFrozenState({...row,before:change,after:change},parent))
    change[key].shift()
    assert.throws(()=>verifyFrozenState({...row,before:change,after:change},parent))
  }
  for(const overrides of [{endpoint:{...zero,path:'obs-10.json'}},{observed:[10]},
    {after:{...state,GBuffers:different}},{before:null,after:null},{calls:{G:0,D:1,native:0}}]){
    assert.throws(()=>verifyFrozenState({...row,...overrides},parent))
  }
})

test('zero-update preflight accounts for the sealed checkpoint and all four frames',async()=>{
  const {successorOptions}=await import('../lib/ai-painter-independence.mjs')
  const mib=2**20
  const artifacts={frame:3171459,checkpoint:23059987,trace:8470528,other:6*mib,records:24*mib}
  const remaining={cpuMs:300000,windowMs:1800000,bytes:192*mib,slots:1,gpuJobs:1,D:0,G:0,unknown:0}
  const plan={mode:'observe',segments:[0],jobsMs:[248955],safety:{J:true},production:220000,
    review:22000,closing:26000,evidence:'fixture',artifacts,peak:131904475}
  const preflight=(changes,limits={})=>successorOptions([{...plan,...changes}],{...remaining,...limits})
  assert.equal(preflight({}).next,null)
  const peak=97*mib+Math.ceil(11*(4*3171459+23059987+8470528+6*mib)/10)
  const valid=preflight({peak},{bytes:peak}).next
  assert.equal(valid.budget,0)
  assert.deepEqual(valid.storage,{frames:4,checkpoints:1,minimum:peak})
  for(const patch of [{peak:peak-1},{peak,artifacts:null},{peak,artifacts:{...artifacts,checkpoint:0}},
    {peak,artifacts:{...artifacts,trace:NaN}},{peak,artifacts:{...artifacts,frame:Number.MAX_SAFE_INTEGER}},
    {peak,safety:{J:false}},{peak:256*mib+1}]){
    assert.equal(preflight(patch,{bytes:300*mib}).next,null)
  }
  assert.equal(preflight({peak},{bytes:peak-1}).next,null)
})

test('successor audit includes literal and escaped private recovery receipts without reading unrelated paths',async t=>{
  const {retainedResearchRoots,retainedResearchBytes}=await import('../lib/ai-painter-independence.mjs')
  const path=await import('node:path'),os=await import('node:os')
  const parent=fs.mkdtempSync(path.join(os.tmpdir(),'study-meter-'))
  t.after(()=>fs.rmSync(parent,{recursive:true,force:true}))
  const a=path.join(parent,'local-backup-work-AA001b')
  const b=path.join(parent,'world-runtime-store-consistency-9AZb7m')
  fs.mkdirSync(a)
  fs.mkdirSync(b)
  fs.writeFileSync(path.join(a,'p.bin'),Buffer.alloc(33))
  fs.linkSync(path.join(a,'p.bin'),path.join(b,'copy.bin'))
  fs.writeFileSync(path.join(parent,'unrelated'),Buffer.alloc(999))
  const literal='ℹ retained private fixture: '+a
  const escaped='# retained private recovery evidence: '+b.replaceAll('\\','\\\\')
  const log=literal+'\r\n'+escaped+'\n'+literal+'; accounted I/O: 3/100 bytes\nother output\n'
  const roots=retainedResearchRoots([log],parent)
  assert.deepEqual(roots,[a,b].sort())
  assert.equal(retainedResearchBytes(roots).bytes,66)
  assert.equal(retainedResearchBytes([a,a,b]).bytes,66)
  assert.throws(()=>retainedResearchBytes([parent,b]))
  for(const bad of [parent+'/../elsewhere-AA001b',b+'/nested-AA001b',parent,'','relative-9AZb7m',a+' trailing']){
    assert.throws(()=>retainedResearchRoots([literal+'\n# retained private recovery evidence: '+bad],parent))
  }
  assert.throws(()=>retainedResearchRoots(['# retained private unknown: '+a],parent))
  const missing=path.join(parent,'unknown-ABC123')
  assert.throws(()=>retainedResearchBytes([...roots,missing]))
  assert.throws(()=>retainedResearchBytes([path.join(a,'p.bin')]))
  fs.symlinkSync(a,missing,process.platform==='win32'?'junction':'dir')
  assert.throws(()=>retainedResearchBytes([missing]))
  const snapshot=retainedResearchBytes([parent])
  assert.equal(snapshot.links,1)
  assert.equal(snapshot.bytes,999+66+fs.lstatSync(missing).size)
})

test('sealed frame blocks reject hidden tails and oversized inventories before inflating',async()=>{
  const {decodeObservation}=await import('../lib/ai-painter-independence.mjs')
  const {createHash}=await import('node:crypto')
  const {deflateSync}=await import('node:zlib')
  const pixels=Buffer.alloc(3*128*128*4)
  const hash=createHash('sha256').update(pixels).digest('hex')
  const block=deflateSync(pixels)
  function pack(entries,data){
    const head=Buffer.from(JSON.stringify(entries)),n=Buffer.alloc(4)
    n.writeUInt32LE(head.length)
    return Buffer.concat([n,head,data])
  }
  const field=b=>[['002',[3,128,128],'xy',b.length,hash]]
  assert.equal(decodeObservation(pack(field(block),block),{'002':hash})['002'].length,pixels.length/4)
  for(const tail of [Buffer.of(0),deflateSync(Buffer.alloc(0))]){
    const extra=Buffer.concat([block,tail])
    assert.throws(()=>decodeObservation(pack(field(extra),extra),{'002':hash}),/observation compression/)
  }
  assert.throws(()=>decodeObservation(pack([],Buffer.alloc(0)),{}))
  const many=Array.from({length:114},(_,i)=>[String(i),[3,192,256],'xy',1,hash])
  const refs=Object.fromEntries(many.map(([name])=>[name,hash]))
  assert.throws(()=>decodeObservation(pack(many,Buffer.alloc(many.length)),refs),/observation size/)
})

test('bit recovery reads the exact parent window and rejects non-FP32 baselines',async()=>{
  const {decodeObservation}=await import('../lib/ai-painter-independence.mjs')
  const {createHash}=await import('node:crypto')
  const {deflateSync}=await import('node:zlib')
  const n=3*128*128,storage=new Float32Array(n+2)
  storage[0]=17
  const parent=storage.subarray(1,n+1)
  parent[0]=-0
  parent[n-1]=.25
  const hash=createHash('sha256').update(parent).digest('hex')
  const block=deflateSync(Buffer.alloc(4*n))
  const head=Buffer.from(JSON.stringify([['base',[3,128,128],'@base',block.length,hash]]))
  const size=Buffer.alloc(4)
  size.writeUInt32LE(head.length)
  const raw=Buffer.concat([size,head,block])
  assert.deepEqual(decodeObservation(raw,{base:hash},{base:parent}).base,parent)
  const ints=new Uint32Array(parent.slice().buffer)
  assert.throws(()=>decodeObservation(raw,{base:hash},{base:ints}))
})

test('isolated storage adds one future sample and never refunds the old caches',async()=>{
  const {isolatedStorage}=await import('../lib/ai-painter-independence.mjs')
  const mib=2**20
  const inputs={runs:247101061,review:280363507,scratch:222104650,fixtures:160620524,work:94752227}
  const sizes={frame:3171459,checkpoint:23059987,trace:8260064,records:24*mib,other:6*mib}
  const samples=[[55567683,13634928],[55511700,13650608],[55515982,13654816],[55509285,13648256]]
  const raw=20643840
  const meter=isolatedStorage(inputs,sizes,samples,raw)
  assert.equal(meter.approval,false)
  assert.equal(meter.count,4)
  assert.equal(meter.withCache.bytes,55567683)
  assert.equal(meter.scratch,inputs.scratch)
  assert.deepEqual(meter.samples,samples)
  assert.notEqual(meter.samples[0],samples[0])
  assert.equal(meter.withoutCache.bytes,41932755)
  assert.equal(meter.withCache.single.short,73320129+55567683)
  assert.equal(meter.withCache.observe.ceilingBalance,3579081+41932755-55567683)
  assert.equal(meter.withoutCache.single.short,73320129+41932755)
  assert.equal(meter.withoutCache.single.ceilingBalance,90476)
  assert.equal(meter.withoutCache.paired.ceilingBalance,-35741324)
  assert.equal(meter.withoutCache.observe.total,157038950+41932755)
  assert.equal(meter.rawFrameBytes,raw+65536)
  assert.equal(meter.rawWithoutCache.single.total,41932755+97*mib+
    Math.ceil((5*(raw+65536)+23059987+8260064+6*mib)*11/10))
  assert(meter.rawWithoutCache.observe.ceilingBalance<0)
  const uneven=samples.map(([n,c],i)=>[n,i?c:20000000])
  assert.equal(isolatedStorage(inputs,sizes,uneven,raw).withoutCache.bytes,41861166)
  for(const invalid of [[],samples.slice(1),[...samples,[1,1]],[[1],...samples.slice(1)],
    ...[0,-1,NaN,.1,55567683].map(n=>[[55567683,n],...samples.slice(1)])]){
    assert.throws(()=>isolatedStorage(inputs,sizes,invalid,raw))
  }
  for(const bad of [0,raw+.1,Number.MAX_SAFE_INTEGER,sizes.frame-1]){
    assert.throws(()=>isolatedStorage(inputs,sizes,samples,bad))
  }
})

test('isolation preflight rejects the larger reservation and continues the available checks',async()=>{
  const {isolatedStorage,processSuccessors}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const inputs={runs:247101061,review:280363507,scratch:222104650,fixtures:160620524,work:94752227}
  const samples=[[55567683,13634928],[55511700,13650608],[55515982,13654816],[55509285,13648256]]
  const isolation=isolatedStorage(inputs,plan.artifacts,samples,20643840)
  const smaller={...plan,peak:plan.peak-1,segments:[1],jobsMs:[200000],evidence:'short'}
  const actions={preflight:'current',managed:'selection',independent:'geometry'}
  const available=smaller.peak+isolation.withCache.bytes
  for(const [bytes,expected] of [[available-1,[]],[available,['short']],[available+1,[plan.evidence]]]){
    const selected=[]
    const result=processSuccessors({actions,done:[],known:true},{
      preflight(){return {cost:[plan,smaller],remaining:{...remaining,bytes,isolation}}},
      managed(choice){selected.push(choice.evidence);return {checked:true}},
      independent(){return {geometry:true}}
    })
    assert.deepEqual(selected,expected)
    assert.deepEqual(result.history.at(-1),{key:'independent',result:{geometry:true}})
    assert.deepEqual(result.plans.options[0].causes,bytes<=available?['isolation']:[])
    assert.equal(result.next,null)
  }
})

test('successor estimate keeps the old charge and confirmation separate from conditional headroom',async()=>{
  const {successorStorage}=await import('../lib/ai-painter-independence.mjs')
  const mib=2**20
  const inputs={runs:247101061,review:280363507,scratch:222104650,fixtures:160620524,work:94752227}
  const sizes={frame:3171459,checkpoint:23059987,trace:8470528,records:24*mib,other:6*mib}
  const meter=successorStorage(inputs,sizes)
  assert.equal(meter.retained,1005408766)
  assert.equal(meter.bytes,87207426)
  assert.equal(meter.recordsLeft,292)
  assert.equal(meter.bound,1170*mib)
  assert.equal(meter.ceiling,1280*mib)
  assert.equal(meter.confirmation,128*mib)
  assert.equal(meter.evaluated,221)
  assert.deepEqual(meter.minimum,{observe:157270460,single:160759065,paired:196590865})
  assert.equal(meter.short.observe,70063034)
  assert.equal(meter.short.single,73551639)
  assert.equal(meter.short.paired,109383439)
  assert.equal(meter.approval,false)
  assert.equal(successorStorage({...inputs,work:inputs.work+292},sizes).bytes,meter.bytes)
  assert.equal(successorStorage({...inputs,fixtures:inputs.fixtures+1},sizes).short.observe,70063035)
  for(const name of Object.keys(inputs))for(const bad of [0,undefined,NaN,Infinity,-1,Number.MAX_SAFE_INTEGER]){
    assert.throws(()=>successorStorage({...inputs,[name]:bad},sizes))
  }
  assert.throws(()=>successorStorage({...inputs,work:inputs.work+293},sizes))
  assert.throws(()=>successorStorage(inputs,{...sizes,records:1}))
})

test('execution budget counts closing and rejects fractional or understated timing at the job boundary',async()=>{
  const {budgetGate}=await import('../lib/ai-painter-independence.mjs')
  const b=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json'))
  const times=[{total:700,withMargin:770},{total:763.636,ms:763636,withMargin:840}]
  const audit={runId:b.runId,storageContract:b.storageContract,times,storage:Array(5).fill({nominal:1,peak:10}),
    cpuAllocationMs:{spent:10000,production:230000,review:22000,closing:16000},
    cpuCalibration:{preparation:212978,review:18731}}
  const used={current:24*2**20,history:247106352}
  const go=(elapsed,second,patch={})=>budgetGate(b.limits,{...audit,times:[times[0],{...times[1],...patch}]},used,elapsed,second)
  assert(go(60,false).eligible)
  assert.equal(go(60.001,false).gates.time,false)
  assert(go(922,true).eligible)
  assert.equal(go(922.001,true).gates.time,false)
  assert.equal(go(0,false,{ms:763636.364,total:763.636364}).gates.jobs,false)
  assert.equal(go(0,false,{ms:763637}).gates.jobs,false)
  assert.equal(go(0,false,{ms:763636,total:763.636364}).gates.jobs,false)
  assert.throws(()=>go(0,true,{total:Infinity}))
})

test('bound execution refuses extra storage rows and unregistered study identities',async()=>{
  const {budgetGate}=await import('../lib/ai-painter-independence.mjs')
  const b=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json'))
  const used={current:24*2**20,history:247106352}
  const times=Array(2).fill({total:700,withMargin:770})
  const storage=Array(5).fill({nominal:0,peak:0})
  const audit={runId:b.runId,storageContract:b.storageContract,times,storage}
  assert.throws(()=>budgetGate(b.limits,{...audit,storage:[...storage,{nominal:1,peak:300*2**20}]},used))
  assert.throws(()=>budgetGate(b.limits,{...audit,runId:'independence-164-v9'},0))
  assert.throws(()=>budgetGate(b.limits,{...audit,times:times.slice(0,1),storage:storage.slice(0,2)},used))
  assert.equal(budgetGate(b.limits,{...audit,times:[{total:763.636364,withMargin:840},times[1]]},used).gates.jobs,false)
  assert.equal(budgetGate(b.limits,{...audit,times:[{total:758.257,withMargin:834.0827},times[1]]},used).gates.jobs,true)
})

test('single stage estimates charge two storage points, one review and closing exactly once',async()=>{
  const {successorOptions}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const check=(mode,segments,patch={})=>successorOptions([{...plan,mode,segments,jobsMs:segments.map(()=>500000)}],
    {...remaining,...patch})
  for(const [mode,segments] of [['observe',[0]],['single',[5]],['paired',[5]]]){
    const exact={windowMs:880000,cpuMs:260000,gpuJobs:1}
    const result=check(mode,segments,exact)
    assert.equal(result.next.windowMs,880000)
    assert.equal(result.next.required,260000)
    assert.equal(result.next.storagePoints,2)
    assert.equal(check(mode,segments,{...exact,windowMs:879999}).next,null)
    assert.equal(check(mode,segments,{...exact,cpuMs:259999}).next,null)
  }
  const both=check('paired',[5,4])
  assert.equal(both.next.windowMs,1740000)
  assert.equal(both.next.required,280000)
  assert.equal(both.next.storagePoints,5)
})

function freshResearchData(){
  const mib=2**20
  const plan={mode:'paired',segments:[8,5],jobsMs:[600000,590000],peak:192*mib,
    artifacts:{frame:mib,checkpoint:mib,trace:0,other:mib,records:24*mib},
    safety:{J:true,F:true},production:220000,review:20000,closing:20000,evidence:'measured'}
  const remaining={cpuMs:300000,windowMs:1800000,bytes:192*mib,slots:1,gpuJobs:2,D:26,G:26,unknown:0}
  return {plan,remaining}
}

test('preflight preserves explicit encodings and skips incompatible learning before dispatch',async()=>{
  const {successorOptions,processSuccessors}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const checkpointEncoding='B10-bits-frozen-v1',zeroEncoding='B10-zero-shorter-v1'
  const observe={...plan,mode:'observe',segments:[0],jobsMs:[200000],checkpointEncoding,zeroEncoding}
  const invalid=[{...plan,checkpointEncoding},{...plan,mode:'single',checkpointEncoding},
    ...[{arms:['F','J']},{observations:[10,11]},{stops:[20]},{budget:1},{pairsPerArm:1},
      {checkpointEncoding:null},{checkpointEncoding:zeroEncoding},{zeroEncoding:checkpointEncoding},
      {zeroEncoding:undefined}].map(patch=>({...observe,...patch}))]
  const {options,next}=successorOptions(invalid,remaining)
  assert.equal(next,null)
  for(const item of options)assert.deepEqual(item.causes,['encoding'])
  const actions={preflight:'test',managed:'test',engineering:'test'}
  const result=processSuccessors({known:true,actions,done:[]},{
    preflight:()=>({cost:[...invalid,observe],remaining}),
    managed:choice=>{
      assert.equal(choice.mode,'observe')
      assert.equal(choice.checkpointEncoding,checkpointEncoding)
      assert.equal(choice.zeroEncoding,zeroEncoding)
      assert.equal(choice.storage.checkpoints,1)
      assert.equal(choice.storage.frames,4)
      return {fixture:true}
    },
    engineering:()=>({checked:true})
  })
  assert.deepEqual(result.history.map(h=>h.key),['preflight','managed','engineering'])
  const legacy=successorOptions([plan],remaining).next
  for(const key of ['commonEncoding','zeroEncoding','checkpointEncoding'])assert(!Object.hasOwn(legacy,key))
  const learning=successorOptions([{...plan,zeroEncoding}],remaining).next
  assert.equal(learning.zeroEncoding,zeroEncoding)
  assert.deepEqual(learning.storage,legacy.storage)
})

test('successor preflight requires remaining GPU jobs and both update counts independently',async()=>{
  const {successorOptions}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const tryLimits=(limits,changes={})=>successorOptions([{...plan,...changes}],{...remaining,...limits})
  assert.equal(tryLimits({}).next.budget,26)
  for(const name of ['gpuJobs','D','G']){
    for(const low of [remaining[name]-1,undefined,null,NaN,Infinity,-1,remaining[name]+.5]){
      const attempt=tryLimits({[name]:low})
      assert.equal(attempt.next,null,name)
      assert(attempt.options[0].causes.includes(name))
    }
  }
  const shorter={mode:'single',segments:[8],jobsMs:[620000]}
  assert.equal(tryLimits({gpuJobs:1,D:8,G:8},shorter).next.budget,8)
  const frozen={...shorter,mode:'observe',segments:[0]}
  assert.equal(tryLimits({gpuJobs:1,D:0,G:0},frozen).next.budget,0)
  assert.equal(tryLimits({gpuJobs:0,D:0,G:0},frozen).next,null)
  assert.equal(tryLimits({D:-1},frozen).next,null)
})

test('invalid preflight measurements stay local and unknown state prevents even a frozen dispatch',async()=>{
  const {successorOptions,processSuccessors}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const frozen={...plan,mode:'observe',segments:[0],jobsMs:[450000]}
  for(const name of ['cpuMs','windowMs','bytes','slots']){
    for(const bad of [Infinity,String(remaining[name]),remaining[name]+.5])
      assert.equal(successorOptions([plan],{...remaining,[name]:bad}).next,null)
  }
  const invalid=[null,{...plan,segments:Array(2)},{...plan,mode:'paired',segments:[0]},
    {...plan,jobsMs:Array(2)},{...plan,production:null}]
  const mixed=successorOptions([...invalid,frozen],remaining)
  assert.deepEqual(mixed.options.map(x=>x.causes[0]),['shape','shape','shape','unmeasured','window',undefined])
  assert.equal(mixed.next.mode,'observe')
  const actions={preflight:'measure',managed:'frozen',independent:'audit'}
  for(const [known,unknown] of [[true,1],[true,null],[null,0],['false',0],[false,0]]){
    const r=processSuccessors({actions,done:[],known},{
      preflight(){return {cost:[frozen],remaining:{...remaining,unknown}}},
      managed(){assert.fail('unknown ledger')},
      independent(){return {checked:true}}
    })
    assert.equal(r.candidates.find(x=>x.key==='managed').cause,'unknown-update')
    assert.deepEqual(r.history.map(x=>x.key),['preflight','independent'])
    if(unknown!==0)assert.deepEqual(r.plans.options[0].causes,['unknown'])
  }
})

test('fresh successor preflight discards stale choices and continues independent work',async()=>{
  const {successorOptions,processSuccessors}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const previous=successorOptions([plan],remaining)
  const actions={preflight:'measured costs',managed:'separate authorization',independent:'audit'}
  const state={done:[],known:true,actions,plans:previous}
  for(const input of [{cost:[plan],remaining:{...remaining,bytes:1}},
    {cost:[plan],remaining:{...remaining,unknown:1}},{cost:[],remaining},previous,{},null]){
    const ran=[]
    const result=processSuccessors(state,{
      preflight(){return input},
      managed(){ran.push('managed');return {}},
      independent(){ran.push('read');return {}}
    })
    assert.deepEqual(ran,['read'])
    assert.equal(result.plans?.next??null,null)
    assert.deepEqual(result.history.map(x=>x.key),['preflight','independent'])
    assert(result.candidates.find(x=>x.key==='managed').cause)
  }
  assert.equal(previous.next.budget,26)
  assert.deepEqual(state.done,[])
})

test('successor selection uses the freshly recomputed shorter plan with no inherited ticket',async()=>{
  const {processSuccessors,successorOptions}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const shorter={...plan,mode:'single',segments:[5],jobsMs:[300000],evidence:'short measurement'}
  const state={done:[],known:true,plans:successorOptions([plan],remaining),
    actions:{preflight:'new costs',managed:'candidate review',independent:'audit'}}
  const handlers={
    preflight(){return {cost:[plan,shorter],remaining:{...remaining,gpuJobs:1,D:5,G:5}}},
    managed(choice){return {shape:choice.segments,proof:choice.evidence}},
    independent(){return {reviewed:true}}
  }
  const result=processSuccessors(state,handlers)
  assert.deepEqual(result.history.map(x=>x.key),['preflight','managed','independent'])
  assert.deepEqual(result.history[1].result,{shape:[5],proof:'short measurement'})
  assert.deepEqual(result.plans.options[0].causes,['gpuJobs','D','G'])
  assert.equal(result.plans.next.budget,5)
  assert.equal(state.plans.next.budget,26)
  const cancelled=processSuccessors(state,{...handlers,preflight(){
    state.stop=true
    return handlers.preflight()
  }})
  assert.deepEqual(cancelled.history.map(x=>x.key),['preflight'])
  assert(cancelled.candidates.every(x=>x.cause==='cancelled'))
})

test('successor audit passes pending work without treating it as handled or consuming old acceptance',async()=>{
  const {successorOptions,processSuccessors}=await import('../lib/ai-painter-independence.mjs')
  const {plan,remaining}=freshResearchData()
  const state={known:true,plans:successorOptions([plan],remaining),
    actions:{preflight:'costs',managed:'old choice',independent:'read',engineering:'check'}}
  for(const done of [[],['preflight']]){
    const ran=[]
    const result=processSuccessors({...state,done},{
      managed(){ran.push('managed');return {}},
      independent(){ran.push('read');return {}},
      engineering(){ran.push('check');return {}}
    })
    assert.deepEqual(ran,['read','check'])
    assert.equal(result.next,done.length?null:'preflight')
    assert.equal(result.candidates.find(x=>x.key==='managed').cause,'no-eligible-shape')
    assert.equal(result.candidates.find(x=>x.key==='preflight').cause,done.length?'recorded':null)
  }
})

test('effective zero owns the observation endpoint and has no update-loop calls',async()=>{
  const {researchShape,researchEndpoint,expectedCalls,outcome}=await import('../lib/ai-painter-independence.mjs')
  const {independentStages}=await import('../lib/ai-painter-b09-native-fit.mjs')
  assert.deepEqual(independentStages([0],['first']),['first'])
  assert.deepEqual(independentStages([10,10],['first','last']),['first','last'])
  assert.throws(()=>independentStages([0],['first','last']))
  assert.throws(()=>independentStages([1,1],['first']))
  assert.throws(()=>independentStages([1,0],['first','last']))
  assert.throws(()=>independentStages([0],[]))
  const observe=researchShape('observe',[0])
  const end=researchEndpoint(observe,'first')
  assert.equal(end.tag,'zero')
  assert.deepEqual(end.calls,{G:0,D:0,native:0})
  assert.deepEqual(expectedCalls(0),{G:15,D:0,native:19})
  assert.throws(()=>researchEndpoint(observe,'last'))
  assert.throws(()=>researchEndpoint(observe,'unknown'))
  const status=outcome(10,'completed','first',null,observe)
  assert.equal(status.续段,'不适用')
  assert.equal(status.结论,'冻结观察完成，未执行更新')
  assert.throws(()=>outcome(11,'completed','first',null,observe))
  const short=researchShape('single',[1])
  assert.equal(researchEndpoint(short,'first').tag,'11')
  assert.equal(outcome(11,'completed','first',null,short).续段,'不适用')
  const two=researchShape('single',[8,5])
  assert.deepEqual(researchEndpoint(two,'first'),{start:10,end:18,tag:'18',calls:expectedCalls(8,2)})
  assert.deepEqual(researchEndpoint(two,'last'),{start:18,end:23,tag:'23',calls:expectedCalls(5,2)})
})

test('successor planning keeps CPU, window, reserve and job boundaries',async()=>{
  const {researchShape,successorOptions,processSuccessors}=await import('../lib/ai-painter-independence.mjs')
  const plan={mode:'paired',segments:[10,10],jobsMs:[765054,650000],peak:192*2**20,
    artifacts:{frame:524288,checkpoint:2**20,other:2**20,trace:0,records:2**20},
    safety:{F:true,J:true},production:240000,review:20000,closing:20000,evidence:'measured'}
  const remaining={cpuMs:300000,windowMs:1740000,bytes:plan.peak,slots:1,gpuJobs:2,D:40,G:40,unknown:0}
  const alt={...plan,mode:'single',segments:[8,5],jobsMs:[763636,350000]}
  const result=successorOptions([plan,alt],remaining)
  assert.deepEqual(result.options[0].causes,['job'])
  assert.deepEqual(result.next.observations,[10,11,15,18,19,20,23])
  assert.equal(result.next.budget,13)
  for(const name of ['cpuMs','windowMs','bytes','slots']){
    assert.equal(successorOptions([alt],{...remaining,[name]:remaining[name]-1}).next,null)
  }
  for(const fields of [{jobsMs:[763637,1]},{evidence:null},{safety:{J:false}},{jobsMs:[1]}]){
    assert.equal(successorOptions([{...alt,...fields}],remaining).next,null)
  }
  assert.equal(successorOptions([alt],{...remaining,unknown:1}).next,null)
  assert.equal(researchShape('observe',[0]).budget,0)
  assert.throws(()=>researchShape('single',[0]))
  assert.throws(()=>researchShape('paired',[10,11]))
  assert.throws(()=>researchShape('unknown',[1]))
  const ran=[]
  const state={rockSupport:0,done:['safety-replay'],actions:{components:'fixture',managed:'ticket',independent:'review'},plans:result,known:false}
  const r=processSuccessors(state,{components(){ran.push('rocks');return {}},independent(){ran.push('audit');return {}}})
  assert.deepEqual(ran,['rocks','audit'])
  assert.equal(r.next,null)
  assert(r.candidates.every(x=>x.cause))
  assert.equal(r.candidates.find(x=>x.key==='managed').cause,'unknown-update')
  assert(processSuccessors({...state,stop:true},{}).candidates.every(x=>x.cause==='cancelled'))
})

test('observation recovery refuses any update intent, even outside the scheduled arm',async t=>{
  const {studyStatus}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const root=fs.mkdtempSync(tmpdir()+'/observation-')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const read=()=>studyStatus(root,['J'],10,10)
  fs.writeFileSync(root+'/package.json','{}')
  assert.deepEqual(read().updates,{D:0,G:0,unknown:[]})
  fs.mkdirSync(root+'/first/J',{recursive:true})
  fs.writeFileSync(root+'/first/J/11-D-intent.json','{}')
  assert.equal(read().cause,'unknown-update')
  fs.mkdirSync(root+'/last/F',{recursive:true})
  fs.writeFileSync(root+'/last/F/27-G-confirmed.json','{}')
  assert.deepEqual(read().updates.unknown,['first/J/11-D','last/F/27-G'])
  assert.equal(read().mayPrepare,false)
})

test('restart preserves consumed CPU attempts and does not infer G from a confirmed D',async t=>{
  const {studyStatus,machineReference:pin}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const root=fs.mkdtempSync(tmpdir()+'/restart-')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const runId='independence-164-v8',location=root+'/'+runId
  const state=()=>studyStatus(location,['J'])
  const put=(name,value={})=>{
    const f=location+'/'+name+'.json'
    fs.mkdirSync(f.slice(0,f.lastIndexOf('/')),{recursive:true})
    fs.writeFileSync(f,JSON.stringify(value),{flag:'wx'})
    return pin(f)
  }
  assert.equal(state().mayPrepare,true)
  put('package')
  assert(state().consumed&&!state().gpuClaimed&&!state().mayPrepare)
  put('controller-started')
  assert.equal(state().cause,'claimed')
  const ticket=put('first/ticket',{runId}),pid=process.pid
  const dispatch=put('first/dispatch-intent',{ticket})
  assert.equal(state().cause,'unconfirmed-dispatch')
  put('first/accepted',{ticket,dispatch,pid})
  const entry={runId,step:11,key:'D',pid}
  const intent=put('first/J/11-D-intent',{...entry,ticket})
  put('first/J/11-D-confirmed',{...entry,intent,completed:{D:11,G:10}})
  put('first/J/11-G-intent',{...entry,key:'G',ticket})
  const first=state()
  assert.deepEqual(first.updates,{D:1,G:0,unknown:['first/J/11-G']})
  assert.equal(first.cause,'unknown-update')
  assert.deepEqual(state(),first)
  assert.throws(()=>put('first/J/11-G-intent',entry),/EEXIST/)
  fs.writeFileSync(location+'/cancel','')
  assert.equal(state().cause,'cancelled')
  assert.equal(state().mayPrepare,false)
})

test('frozen rock evidence binds individual origins, roles and assembled RGB at both resolutions',async t=>{
  const {verifyRockEvidence:verify,machineReference:pin}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const {createHash}=await import('node:crypto')
  const {deflateSync}=await import('node:zlib')
  const root=fs.mkdtempSync(tmpdir()+'/rock-fields-')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const fields={inputs:23,code:8,transport:8,permit:1,taper:1,strength:1,weight:1,
    value:8,alpha:1,typed:3,raw_base:3}
  const request={schema:'frozen-rock-fields-v2',subjects:['036','038'],scales:[1,4],
    role:'object_rock',fields:Object.entries(fields)}
  const zones={windows:{'036':[184,436],'038':[364,492]},footprints:{'036':[241,494,15,20],'038':[423,554,10,13]}}
  const table=[],rows={},frame={}
  const rects={'036-1':[184,439],'036-4':[45,109],'038-1':[363,496],'038-4':[90,123]}
  const channels=Object.values(fields).reduce((a,b)=>a+b)
  for(const key of request.subjects){
    const [x,y,width,height]=zones.footprints[key]
    table.push({objectId:'world:object:'+key,kind:'rock',value:Number(key),footprint:{x,y,width,height}})
    for(const step of request.scales){
      const tag=key+'-'+step,side=128/step,[u,v]=zones.windows[key].map(a=>a/step)
      const raw=new Float32Array(channels*side*side)
      const target=step===1?key:'fit',w=step===1?128:256,h=step===1?128:192
      for(const prefix of ['','typed','base','terrain']){
        const name=step===1?prefix+key:prefix||target
        frame[name]??=new Float32Array(3*h*w)
      }
      const assembled=new Float32Array(3*side*side)
      assembled[assembled.length-1]=.125
      const empty=createHash('sha256').update(new Float32Array(3*side*side)).digest('hex')
      frame[target][step===1?3*h*w-1:2*h*w+(v+side-1)*w+u+side-1]=.125
      const path=root+'/rock-common-'+tag+'.f32.z'
      fs.writeFileSync(path,deflateSync(raw),{flag:'wx'})
      const rgb=createHash('sha256').update(assembled).digest('hex')
      rows[tag]={key,objectId:'world:object:'+key,role:request.role,instance:Number(key),step,
        frame:{rgb,ground:empty,typed_sum:empty,base:empty},rect:[...rects[tag],side,side],
        window:[u,v,side,side],sha256:createHash('sha256').update(raw).digest('hex'),bytes:raw.byteLength,blob:pin(path)}
    }
  }
  const check=(data=rows,contract=request)=>verify(contract,data,'common',root,frame,zones,table)
  check()
  const effective=structuredClone(rows)
  const again=()=>verify(request,effective,'J',root,frame,zones,table,rows)
  again()
  effective['036-4'].frame.typed_sum='0'.repeat(64)
  assert.throws(again,/instance trace frame typed_sum/)
  for(const [key,value] of Object.entries({step:1,instance:38,objectId:'other:object:036',role:'object_tree',rect:[46,109,32,32],
    window:[45,109,32,32],bytes:4,sha256:'0'.repeat(64),blob:rows['038-4'].blob})){
    assert.throws(()=>check({...rows,'036-4':{...rows['036-4'],[key]:value}}))
  }
  assert.throws(()=>check(rows,{...request,subjects:['036']}))
  assert.throws(()=>check({...rows,extra:{}}))
  frame.fit[2*256*192+140*256+77]=0
  assert.throws(()=>check(),/instance trace frame rgb/)
  frame.fit[2*256*192+140*256+77]=.125
  const row=rows['036-4']
  fs.appendFileSync(row.blob.path,Buffer.from([1]))
  row.blob=pin(row.blob.path)
  assert.throws(()=>check())
})

test('instance trace charges full streams before dispatch without changing an older budget',async()=>{
  const {budgetGate}=await import('../lib/ai-painter-independence.mjs')
  const bound=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json'))
  const request={schema:'frozen-rock-fields-v2',subjects:['036','038'],scales:[1,4],role:'object_rock',
    fields:Object.entries({inputs:23,code:8,transport:8,permit:1,taper:1,strength:1,weight:1,
      value:8,alpha:1,typed:3,raw_base:3})}
  const times=[{total:700,withMargin:770},{total:700,withMargin:770}]
  const storage=[28491669,51545820,51545820,61060197,84114348].map(n=>({nominal:n,peak:n}))
  const audit={runId:bound.runId,times,storageContract:bound.storageContract,storage}
  const used={current:bound.storageContract.records,history:247106352}
  const check=a=>budgetGate(bound.limits,a,used)
  assert(check(audit).eligible)
  const extended={...audit,instanceTrace:request}
  const result=check(extended)
  assert.equal(result.gates.storage,false)
  assert.equal(result.traceBytes,8077312+4*65536+8*16384)
  assert.equal(result.projection.at(-1).bytes,Math.ceil((84114348+result.traceBytes)*11/10)+used.current+73*2**20)
  assert.throws(()=>check({...extended,instanceTrace:{...request,scales:[1]}}))
  assert(check(audit).eligible)
})

test('creation preserves the source world and appends an independent blocking instance',()=>{
  const {geo,request,window}=creationFixture()
  const before=structuredClone(geo)
  const {copy,entry,collision,region}=creationGeometry(geo,request,window)
  assert.deepEqual(geo,before)
  assert.deepEqual(copy.objectFootprints.slice(0,-1),before.objectFootprints)
  assert.deepEqual(copy.collisionRegions.slice(0,-1),before.collisionRegions)
  assert.deepEqual(entry,copy.objectFootprints.at(-1))
  assert.deepEqual(collision,copy.collisionRegions.at(-1))
  assert.equal(entry.objectId,'test:object:002')
  assert.equal(entry.kind,'tree')
  assert.deepEqual(entry.footprint,{x:240,y:150,width:16,height:16})
  assert.deepEqual(collision,{sourceId:entry.objectId+'-collision',polygon:box(240,150,16,16)})
  assert.deepEqual(region,[184,60,128,128])
  copy.objectFootprints[0].footprint.x=1
  assert.deepEqual(geo,before)
})

function box(x,y,w,h){return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]}
function creationFixture(){
  const sourceId='test:object:001'
  const object={objectId:sourceId,kind:'tree',footprint:{x:200,y:150,width:16,height:16},
    blocksMovement:true,compositionZoneId:'forest',ecologyRole:'bamboo'}
  const zone={zoneId:'forest',polygon:box(140,80,200,200),kinds:['tree'],ecologyRole:'bamboo'}
  return {geo:{objectFootprints:[object],collisionRegions:[{sourceId:sourceId+'-collision',polygon:box(200,150,16,16)}],
    compositionArchitecture:{objectPlacementZones:[zone]}},request:{sourceId,x:240,y:150},window:[144,60]}
}

test('creation rejects identity spoofing, restore, collision, wrong ecology, phase and missing window context',()=>{
  for(const change of [
    a=>{a.request.objectId='test:object:007'},a=>{a.request.x=200},a=>{a.request.x=212},
    a=>{a.request.sourceId='foreign:object:001'},a=>{a.request.x=241},a=>{a.request.x=240.5},
    a=>{a.request.x=332},a=>{a.request.y=-2},a=>{a.window=[144,152]},
    a=>{a.geo.collisionRegions.length=0},a=>{a.geo.objectFootprints[0].blocksMovement=false},
    a=>{a.geo.compositionArchitecture.objectPlacementZones[0].kinds=['rock']},
    a=>{a.geo.compositionArchitecture.objectPlacementZones[0].ecologyRole='other'},
    a=>{a.geo.collisionRegions.push({sourceId:'test:object:002-collision',polygon:box(240,150,16,16)})},
  ]){
    const fixture=creationFixture()
    change(fixture)
    const {geo,request,window}=fixture
    assert.throws(()=>creationGeometry(geo,request,window))
  }
})

test('creation checks the entire raster and rejects an altered immutable channel or missing instance',()=>{
  const raster=(c,n)=>c*1024*768+n
  const channels=['terrain_grass','terrain_water','terrain_path_ground','terrain_shoreline','terrain_natural_boundary',
    'terrain_mud_patch','terrain_tall_grass','walkable','collision','object_footprints','object_tree','object_rock',
    'object_vegetation','focal_area','object_instance','coordinate_x','coordinate_y','signed_distance_path',
    'signed_distance_water','signed_distance_shoreline','signed_distance_object_ground','signed_distance_boundary','moisture_proximity']
  const original=Buffer.alloc(23*768*1024);original.fill(255,0,768*1024)
  original.fill(1,20*768*1024,21*768*1024)
  const changed=Buffer.from(original),entry={kind:'tree',footprint:{x:200,y:200,width:8,height:8}}
  for(let y=200;y<208;y++)for(let x=200;x<208;x++){
    for(let c of [8,9,10])changed[raster(c,y*1024+x)]=255
    changed[raster(14,y*1024+x)]=2
  }
  for(let y=104;y<304;y++)for(let x=104;x<304;x++){
    const dx=Math.max(200-x,x-207,0),dy=Math.max(200-y,y-207,0)
    const d=dx||dy?-Math.min(96,Math.abs(dx-dy)+Math.SQRT2*Math.min(dx,dy)):Math.min(x-199,208-x,y-199,208-y)
    changed[raster(20,y*1024+x)]=Math.round(128+d*127/96)
  }
  const verify=()=>verifyCreationPlanes(original,changed,channels,entry,2)
  assert.equal(Object.keys(verify()).length,5)
  for(const [target,channel,position] of [[original,1,200*1024+200],[changed,14,200*1024+200],[changed,20,1],
    [changed,9,199*1024+199],[changed,22,199*1024+199],[changed,11,200*1024+200]]){
    const at=raster(channel,position)
    target[at]^=255
    assert.throws(verify)
    target[at]^=255
  }
})

test('creation coverage retains the base view and covers crown and lower support inside valid interiors',()=>{
  const {geo,request,window}=creationFixture()
  const {entry,region}=creationGeometry(geo,request,window)
  const tree={...entry,footprint:{x:235,y:148,width:31,height:22}}
  const {bounds,halo,windows}=creationWindows(tree,region)
  assert.deepEqual(windows[0],region)
  assert.equal(halo,12)
  assert.equal(windows.length,3)
  assert.deepEqual(bounds,[200,68,300,204])
  for(let y=68;y<204;y++)for(let x=200;x<300;x++){
    assert(windows.some(([u,v])=>x>=u+12&&x<u+116&&y>=v+12&&y<v+116))
  }
  const normal={...entry,kind:'rock',footprint:{x:281,y:494,width:15,height:20}}
  assert.equal(creationWindows(normal,[224,436,128,128]).windows.length,1)
  assert.throws(()=>creationWindows({...tree,footprint:{...tree.footprint,y:40}},[184,0,128,128]),/context/)
  assert.throws(()=>creationWindows(tree,[185,60,128,128]),/origin/)
})

test('three subject storage includes the canopy and all signs without borrowing a historical ticket',async()=>{
  const {instanceTraceBytes}=await import('../lib/ai-painter-independence.mjs')
  const rockSubjects=['036','038']
  const rockFields={inputs:23,code:8,transport:8,permit:1,taper:1,strength:1,weight:1,
    value:8,alpha:1,typed:3,raw_base:3}
  const objectRequest={schema:'frozen-object-fields-v3',subjects:['002',...rockSubjects],scales:[1,4],
  roles:['object_tree','object_rock','object_rock'],sites:[[8170,483],[2444,156],[1890,120]],fields:Object.entries(rockFields)}
  const pixels=128**2+32**2
  const six=3*pixels*(23+1+27*4)+8*4*(8170+483+2444+156+1890+120)+12*4*pixels/2
  assert.equal(instanceTraceBytes(objectRequest),six+6*65536+8*16384)
  for(const bad of [{subjects:rockSubjects},{sites:[[8170,482],[2444,156],[1890,120]]},{roles:['object_rock']}])
    assert.throws(()=>instanceTraceBytes({...objectRequest,...bad}))
  const {successorOptions,successorStorage,budgetGate}=await import('../lib/ai-painter-independence.mjs')
  const trace=instanceTraceBytes(objectRequest),peak=200*2**20
  const row={mode:'observe',segments:[0],jobsMs:[755000],peak,production:200000,review:20000,
    closing:10000,evidence:'fixture',safety:{J:true}}
  const artifacts={instanceTrace:objectRequest,frame:3171459,checkpoint:23059987,other:6*2**20,records:24*2**20,trace}
  const cost=[{...artifacts,trace:trace-1},{...artifacts,instanceTrace:{}},artifacts].map(a=>({...row,artifacts:a}))
  const limits={cpuMs:300000,windowMs:1800000,bytes:peak,slots:1,unknown:0,gpuJobs:1,D:0,G:0}
  const samples=[[55567683,13634928],[55511700,13650608],[55515982,13654816],[55509285,13648256]]
  const isolation={scratch:222104650,samples}
  const sum=peak+55567683
  const candidate=cost.at(-1)
  const choose=(bytes,extra={})=>successorOptions([candidate],{...limits,bytes,isolation,...extra})
  const inputs={runs:247101061,review:280363507,scratch:222104650,fixtures:160620524,work:94752227}
  const baseline=successorStorage(inputs,artifacts)
  const {isolatedStorage}=await import('../lib/ai-painter-independence.mjs')
  const forecast=isolatedStorage(inputs,artifacts,samples,20643840)
  const {frozen}=forecast
  assert.equal(frozen.approval,false)
  assert.equal(frozen.frames,4)
  assert.equal(frozen.historicalFrame.fallback.total,forecast.withCache.observe.total)
  assert.equal(frozen.isolation,55567683)
  assert.equal(frozen.staging,2**20)
  assert.equal(frozen.protection,72*2**20)
  assert.equal(frozen.records,24*2**20)
  for(const [series,frame] of [[frozen.historicalFrame,3171459],[frozen.expanded,20709376]]){
    for(const [key,checkpoint] of [['fallback',23059987],['aligned',7195710],['runs',3813609]]){
      const files=4*frame+checkpoint+trace+6*2**20
      const total=Math.ceil(files*11/10)+97*2**20+55567683
      assert.deepEqual(series[key],{frame,checkpoint,files,margin:Math.ceil(files*11/10)-files,
        total,short:total-baseline.bytes,ceilingBalance:baseline.ceiling-baseline.retained-baseline.confirmation-total})
    }
  }
  assert(frozen.historicalFrame.runs.ceilingBalance>0&&frozen.expanded.runs.ceilingBalance<0)
  assert.deepEqual(successorStorage(inputs,artifacts),baseline)
  for(const patch of [{records:1024},{records:artifacts.records+1},
    {checkpoint:frozen.historicalFrame.runs.checkpoint},{checkpoint:frozen.historicalFrame.aligned.checkpoint},
    ...['frame','checkpoint','other'].map(key=>({[key]:artifacts[key]-1}))]){
    const low={...artifacts,...patch}
    const found=successorOptions([{...candidate,artifacts:low},candidate],{...limits,bytes:sum,isolation})
    assert.deepEqual(found.options[0].causes,['storage'],JSON.stringify(patch))
    assert.equal(found.next,found.options[1])
    assert.throws(()=>successorStorage(inputs,low))
  }
  for(const key of ['frame','checkpoint','other','trace']){
    const larger={...artifacts,[key]:artifacts[key]+1024}
    const high=successorOptions([{...candidate,artifacts:larger}],{...limits,bytes:sum,isolation})
    assert(high.next.storage.minimum>baseline.minimum.observe)
    assert.equal(high.next.storage.minimum,successorStorage(inputs,larger).minimum.observe)
  }
  assert.equal(choose(sum-1).next,null)
  assert.equal(choose(peak+41932755).next,null)
  assert.equal(choose(sum).next.storage.combined,sum)
  assert.equal(choose(sum).next.storage.isolation,55567683)
  assert.equal(choose(sum,{isolation:{...isolation,peak:55567684}}).next,null)
  assert.equal(choose(sum,{isolation:{...isolation,peak:1}}).next.storage.combined,sum)
  for(const invalid of [undefined,null,{}, {...isolation,scratch:222104651},
    {...isolation,samples:samples.slice(1)},{...isolation,samples:[[1,1],...samples.slice(1)]},
    {...isolation,samples:samples.map(([,c])=>[2,c]),scratch:8},
    {...isolation,samples:[[10,1],[10,1],[10,1],[10,1]],scratch:40},
    ...[0,NaN,Number.MAX_SAFE_INTEGER,.1].map(peak=>({...isolation,peak}))]){
    const blocked=choose(Number.MAX_SAFE_INTEGER,{isolation:invalid})
    assert.equal(blocked.next,null)
    assert(blocked.options[0].causes.includes('isolation'))
  }
  const over=256*2**20
  assert.equal(successorOptions([{...candidate,peak:over}],{...limits,bytes:over+55567683,isolation}).next.peak,over)
  const result=successorOptions(cost,{...limits,bytes:sum,isolation})
  assert.deepEqual(result.options.map(x=>x.causes),[['storage'],['storage'],[]])
  assert.equal(result.next,result.options[2])
  assert.equal(baseline.evaluated,221)
  assert.deepEqual(baseline.short,{observe:69831524,single:73320129,paired:109151929})
  assert.throws(()=>budgetGate({},{runId:'independence-164-v8',instanceTrace:objectRequest},{}),assert.AssertionError)
})

test('frozen tree and rocks validate the original support, signed zeros, crown rows and compact input',async t=>{
  const {verifyRockEvidence:verify,machineReference:pin}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const {createHash}=await import('node:crypto')
  const {deflateSync}=await import('node:zlib')
  const root=fs.mkdtempSync(tmpdir()+'/frozen-fields-')
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const digest=x=>createHash('sha256').update(x).digest('hex')
  const rockSubjects=['036','038']
  const rockFields={inputs:23,code:8,transport:8,permit:1,taper:1,strength:1,weight:1,
    value:8,alpha:1,typed:3,raw_base:3}
  const objectRequest={schema:'frozen-object-fields-v3',subjects:['002',...rockSubjects],scales:[1,4],
  roles:['object_tree','object_rock','object_rock'],sites:[[8170,483],[2444,156],[1890,120]],fields:Object.entries(rockFields)}
  const zones={windows:{'002':[144,60],'036':[184,436],'038':[364,492]},
    footprints:{'002':[195,148,31,22],'036':[241,494,15,20],'038':[423,554,10,13]}}
  const patches={'002':[[146,94,17,22,95,86],[36,23,5,6,23,21]],
    '036':[[184,439,41,39,47,52],[45,109,11,10,12,13]],
    '038':[[363,496,44,42,42,45],[90,123,12,11,10,12]]}
  const shrub={kind:'shrub',objectId:'fixture:012',value:12,footprint:{x:164,y:141,width:11,height:21}}
  const table=[shrub,...Object.entries(zones.footprints).map(([key,[x,y,width,height]])=>({
    objectId:'fixture:'+key,kind:key==='002'?'tree':'rock',value:Number(key),footprint:{x,y,width,height}
  }))],rows={},frame={}
  const publish=(file,data)=>{
    fs.writeFileSync(root+'/'+file,Buffer.isBuffer(data)?data:JSON.stringify(data),{flag:'wx'})
    return pin(root+'/'+file)
  }
  const native=1024*768,source=Buffer.alloc(23*native)
  source.fill(37,0,native)
  source.fill(121,15*native,17*native)
  for(let y=0;y<768;y++)source[20*native+y*1024+146]=255
  for(const {kind,footprint:f,value} of table){
    for(let y=f.y;y<f.y+f.height;y++){
      for(const c of [9,{tree:10,rock:11,shrub:12}[kind],14]){
        const start=c*native+y*1024+f.x
        source.fill(c===14?value:255,start,start+f.width)
      }
    }
  }
  const original={key:'original',table,digest:digest(source),file:publish('original.z',deflateSync(source))}
  const previousPolicy={sha256:'1'.repeat(64)}
  const channels=Object.fromEntries(Array.from({length:23},(_,i)=>['channel'+i,{
    original:digest(source.subarray(i*native,(i+1)*native)),continuous:i>=15}]))
  const binding={target:'fixture',inputs:{previousPolicy,
    conditions:publish('conditions.json',{sample:'fixture',channels}),
    parentPackage:publish('source.json',{policy:previousPolicy,variants:[original]})}}
  const rebind=(name,variants)=>({...binding,inputs:{...binding.inputs,
    parentPackage:publish(name,{policy:previousPolicy,variants})}})
  let example
  for(const [key,grids] of Object.entries(patches)){
    const [x,y,width,height]=zones.footprints[key],kind=key==='002'?'tree':'rock'
    const objectId='fixture:'+key
    for(const [j,[u,v,l,top,w,h]] of grids.entries()){
      const step=j?4:1,side=128/step,n=side*side,extra=kind==='tree'?side/2:0
      const m=n+extra*side,tag=key+'-'+step
      const packed=Buffer.alloc(24*n+32*w*h+4*(12*m+15*n))
      const raw=new Float32Array(46*n+12*m)
      packed.fill(37,0,n)
      raw.fill(37/255,0,n)
      // At 4:1 the single stripe contributes taps 7 and 1 at columns 36 and 37.
      if(key==='002')for(let y=0;y<side;y++){
        for(const [x,v] of (j?[[0,56],[1,8]]:[[0,255]])){
          const offset=20*n+y*side+x
          packed[offset]=v
          raw[offset]=v/255
        }
      }
      for(let i=0;i<n;i++){
        const x=(u+i%side)*step+Math.floor(step/2),y=(v+Math.floor(i/side))*step+Math.floor(step/2)
        const obj=table.find(({footprint:p})=>x>=p.x&&x<p.x+p.width&&y>=p.y&&y<p.y+p.height)
        if(!obj)continue
        for(const channel of [9,{tree:10,rock:11,shrub:12}[obj.kind],...(obj.objectId===objectId?[14]:[])]){
          packed[channel*n+i]=255
          raw[channel*n+i]=1
        }
      }
      packed[23*n]=2
      raw[23*n+1]=-0
      // One isolated code impulse. Compute its contribution directly, without
      // using the production sampler or its field reconstruction.
      const mid=side/2
      packed.writeFloatLE(.25,24*n+4*(2*w*h+(mid-top)*w+mid-l))
      raw[25*n+mid*side+mid]=.25
      const tail=24*n+32*w*h
      const a=width/2,b=height/2,cx=x+a,cy=y+b
      const rx=a+(extra?34:18),ry=b+(extra?34:18)
      const sourceX=(u+mid+.5)*step,sourceY=(v+mid+.5)*step
      for(let i=0;i<m;i++){
        const dx=(u+i%side+.5)*step-cx,dy=(v-extra+Math.floor(i/side)+.5)*step-cy
        const up=extra&&dy<0?Math.max(ry,Math.min(120,b+5*a)):ry
        const sample=(wx,wy)=>{
          const px=Math.fround(cx+Math.fround(Math.fround(dx/rx)*wx)),py=cy+dy/up*wy
          return Math.max(0,1-Math.abs(px-sourceX)/step)*Math.max(0,1-Math.abs(py-sourceY)/step)
        }
        const t=.25*(sample(rx-3,ry-3)+sample(a,b))
        raw[31*n+2*m+i]=t/Math.sqrt(.01+t*t/8)
        const col=i%side,line=Math.floor(i/side)-extra
        const own=col>=l&&col<l+w&&line>=top&&line<top+h
        const u0=Math.fround(dx/rx),v0=dy/up
        const air=extra&&Math.abs(u0)<1&&v0> -1&&dy< -b
        const ramp=d=>{
          const p=Math.min(1,Math.max(0,(1-d*d)/.68))
          return p*p*(3-2*p)
        }
        // The shrub projects onto x=166..174 and y=142..158 on the map.
        // Compare distances in native units, with the tree winning ties.
        const px=(u+col)*step+Math.floor(step/2),py=(v+line)*step+Math.floor(step/2)
        const ds=Math.max(0,(j?166:164)-px,px-174,(j?142:141)-py,py-(j?158:161))
        const dt=Math.max(0,(j?198:195)-px,px-(j?222:225),(j?150:148)-py,py-(j?166:169))
        const allowed=ds>24?Boolean(own||air):own&&3*dt<=4*ds
        raw[31*n+8*m+i]=Number(allowed)
        raw[31*n+9*m+i]=allowed?ramp(u0)*ramp(v0):0
        raw[31*n+10*m+i]=.5
        raw[31*n+11*m+i]=raw[31*n+9*m+i]*.5
      }
      // World-aligned output crop, including the part above the square code.
      const start=31*n+12*m
      for(let i=0;i<n;i++){
        const col=zones.windows[key][0]/step+i%side-u
        const line=zones.windows[key][1]/step+Math.floor(i/side)-v+extra
        if(col<0||col>=side||line<0||line>=side+extra)continue
        const pos=line*side+col,alpha=raw[31*n+11*m+pos]
        raw[start+8*n+i]=alpha
        raw[start+2*n+i]=Math.fround(raw[31*n+2*m+pos]*alpha)/Math.max(.25,alpha)
      }
      Buffer.from(raw.buffer,31*n*4).copy(packed,tail)
      if(tag==='002-1')example={raw,packed,tail,n,m}
      for(const prefix of ['','typed','terrain','base']){
        const name=j?prefix||'fit':prefix+key
        frame[name]??=new Float32Array(j?3*192*256:3*n).fill(prefix==='terrain'||prefix===''?0.5:0)
      }
      const empty=digest(new Float32Array(3*n)),grey=digest(new Float32Array(3*n).fill(.5))
      const path=root+'/rock-common-'+tag+'.f32.z'
      fs.writeFileSync(path,deflateSync(packed),{flag:'wx'})
      rows[tag]={key,role:'object_'+kind,objectId,instance:Number(key),step,rect:[u,v-extra,side,side+extra],
        codeRect:[u,v,side,side],support:[l,top,w,h],window:[...zones.windows[key].map(q=>q/step),side,side],
        sha256:digest(raw),bytes:raw.byteLength,blob:pin(path),frame:{rgb:grey,base:empty,ground:grey,typed_sum:empty}}
    }
  }
  const check=()=>verify(objectRequest,rows,'common',root,frame,zones,table,undefined,binding)
  const verifySource=src=>verify(objectRequest,rows,'common',root,frame,zones,table,undefined,src)
  assert.throws(()=>verifySource(undefined),/instance trace input binding/)
  assert.throws(()=>verifySource(rebind('duplicated.json',[original,original])),/instance trace original/)
  assert.throws(()=>verifySource(rebind('wrong.json',[{...original,key:'move002'}])),/instance trace original/)
  const changed=Buffer.from(source)
  changed[8*native+1]=255
  assert.throws(()=>verifySource(rebind('changed.json',[{...original,digest:digest(changed),
    file:publish('changed.z',deflateSync(changed))}])),/instance trace input plane/)
  check()
  verify(objectRequest,structuredClone(rows),'J',root,frame,zones,table,rows,binding)
  const row=rows['002-1']
  // Change the stored values and recompute *both* digests. Shape and
  // ownership alone cannot establish the link between code and transport.
  const {raw,packed,tail,n,m}=example
  // The private input starts at (146,94), not at the top of the crown.
  const core=(148-94)*128+195-146,neighbor=(141-94)*128+164-146
  for(const [channel,pos,value] of [[9,core,0],[10,core,0],[11,core,255],[12,neighbor,0],
    [14,core,2],[14,neighbor,255],[15,0,1],[16,n-1,255],
    ...[0,1,2,3,4,5,6,7,8,13,17,18,19,20,21,22].map(c=>[c,125,1])]){
    const i=channel*n+pos,old=packed[i]
    assert.notEqual(old,value)
    packed[i]=value
    raw[i]=value/255
    fs.writeFileSync(row.blob.path,deflateSync(packed))
    row.blob=pin(row.blob.path)
    row.sha256=digest(raw)
    assert.throws(check,/instance trace input/)
    packed[i]=old
    raw[i]=old/255
  }
  const point=96*128+66
  for(const [channel,reason] of [[0,/feature/],[8,/alpha/],[9,/category/],[12,/footprint/]]){
    const i=12*m+channel*n+point,old=raw[31*n+i]
    raw[31*n+i]=.0625
    packed.writeFloatLE(.0625,tail+4*i)
    fs.writeFileSync(row.blob.path,deflateSync(packed))
    row.blob=pin(row.blob.path)
    row.sha256=digest(raw)
    assert.throws(check,reason)
    raw[31*n+i]=old
    packed.writeFloatLE(old,tail+4*i)
  }
  fs.writeFileSync(row.blob.path,deflateSync(packed))
  row.blob=pin(row.blob.path)
  row.sha256=digest(raw)
  frame['002'][point]=.51
  row.frame.rgb=digest(frame['002'])
  assert.throws(check,/instance trace composition/)
  frame['002'][point]=.5
  row.frame.rgb=digest(frame['002'])
  const current=structuredClone(rows),effective=structuredClone(frame)
  effective.base002[point]=.125
  effective['002'][point]=1/(1+Math.exp(-.125))
  current['002-1'].frame.base=digest(effective.base002)
  current['002-1'].frame.rgb=digest(effective['002'])
  const checkJ=()=>verify(objectRequest,current,'J',root,effective,zones,table,rows,binding)
  assert.throws(checkJ,/instance trace neutral footprint/)
  // A nonzero common input may produce a different, peak-limited J
  // footprint. Update the fixture's retained bytes, frame and digests.
  function replaceBase(values,output,metadata){
    for(const [c,value] of values.entries()){
      const j=point+c*n
      output.base002[j]=value
      output['002'][j]=1/(1+Math.exp(-value))
    }
    metadata.frame.base=digest(output.base002)
    metadata.frame.rgb=digest(output['002'])
  }
  const saveRaw=values=>{
    for(const [c,value] of values.entries()){
      const j=12*m+(12+c)*n+point
      raw[31*n+j]=value
      packed.writeFloatLE(value,tail+4*j)
    }
    fs.writeFileSync(row.blob.path,deflateSync(packed))
    row.blob=pin(row.blob.path)
    row.sha256=digest(raw)
    replaceBase(values,frame,row)
    current['002-1']=structuredClone(row)
  }
  saveRaw([.125,-.125,0])
  check()
  const neutral=.125*(.2126-.7152),scale=.125/(.125-neutral)
  const projected=[.125,(-.125-neutral)*scale,-neutral*scale]
  replaceBase(projected,effective,current['002-1'])
  checkJ()
  for(const values of [[.125,-.125,0],[.1250001,...projected.slice(1)]]){
    replaceBase(values,effective,current['002-1'])
    assert.throws(checkJ,/instance trace chroma/)
  }
  saveRaw([0,0,0])
  const at=x=>raw[31*n+8*m+(153-30)*128+x-146]
  assert.equal(at(182),0)
  assert.equal(at(183),1) // 12/32 == 9/24
  // A legitimate shrub correction can occupy part of the tree's crop.
  const other=(153-60)*128+182-144
  frame.typed002[other]=.125
  frame['002'][other]=1/(1+Math.exp(-.125))
  row.frame.typed_sum=digest(frame.typed002)
  row.frame.rgb=digest(frame['002'])
  verify(objectRequest,rows,'common',root,frame,zones,table.toReversed(),undefined,binding)
  frame.typed002[other]=0
  frame['002'][other]=.5
  row.frame.typed_sum=digest(frame.typed002)
  row.frame.rgb=digest(frame['002'])
  check()
  const reduced=table.slice(1)
  assert.throws(()=>verify(objectRequest,rows,'common',root,frame,zones,reduced,undefined,binding),/instance trace original table/)
  const reducedSource=rebind('reduced.json',[{...original,table:reduced}])
  assert.throws(()=>verify(objectRequest,rows,'common',root,frame,zones,reduced,undefined,reducedSource),/instance trace permission/)
  for(const [point,permit,taper] of [[128*128+64,0,0],[128*128+64,1,.5],[0,1,0],[64*128+64,0,0]]){
    const original=[]
    for(const [field,value] of [[8,permit],[9,taper],[11,taper*.5]]){
      const offset=field*m+point
      original.push([offset,raw[31*n+offset]])
      raw[31*n+offset]=value
      packed.writeFloatLE(value,tail+4*offset)
    }
    assert(original.some(([offset,v])=>raw[31*n+offset]!==v))
    fs.writeFileSync(row.blob.path,deflateSync(packed))
    row.blob=pin(row.blob.path)
    row.sha256=digest(raw)
    assert.throws(check,/instance trace (permission|taper)/)
    for(const [offset,v] of original){
      raw[31*n+offset]=v
      packed.writeFloatLE(v,tail+4*offset)
    }
  }
  for(const [offset,bad] of [[0,1e-7],[2*m+128*128+64,.5],[10*m,.75]]){
    const i=31*n+offset,old=raw[i]
    raw[i]=bad
    packed.writeFloatLE(bad,tail+4*offset)
    fs.writeFileSync(row.blob.path,deflateSync(packed))
    row.blob=pin(row.blob.path)
    row.sha256=digest(raw)
    assert.throws(check,/instance trace (transport|strength)/)
    raw[i]=old
    packed.writeFloatLE(old,tail+4*offset)
  }
  fs.writeFileSync(row.blob.path,deflateSync(packed))
  row.blob=pin(row.blob.path)
  row.sha256=digest(raw)
  check()
  for(const field of ['support','codeRect','rect','window']){
    row[field][1]++
    assert.throws(check)
    row[field][1]--
  }
  const {inflateSync}=await import('node:zlib')
  const data=inflateSync(fs.readFileSync(row.blob.path))
  const bit=22*128+17
  data[23*128**2+(bit>>3)]^=1<<(bit&7)
  fs.writeFileSync(row.blob.path,deflateSync(data))
  row.blob=pin(row.blob.path)
  assert.throws(check,/code sign/)
})

function transferFixture(){
  const {frame,zones}=detailFixture()
  zones.windows['002']=[12,8]
  for(const cell of zones.cells.slice(0,2)){
    const copy=structuredClone(cell)
    copy.key='002'
    if(copy.scale===4)copy.positions[0][0]+=2
    zones.cells.push(copy)
  }
  for(const c of zones.cells.filter(r=>r.scale===4))c.positions[0].push(1,.75,.75,.75,0,0)
  for(const key of ['002','036','038','']){
    const n=key?16384:49152
    frame[key||'fit']=new Float32Array(3*n).fill(.5)
    frame['terrain'+key]=new Float32Array(3*n).fill(.5)
    frame['typed'+key]=new Float32Array(3*n)
    frame['base'+key]=new Float32Array(3*n)
  }
  return {frame,zones}
}

function responseFixture(){
  const {frame,zones}=transferFixture()
  for(const key of ['002','036','038']){
    for(const [prefix,label] of [['native_',key],['ground_',key],['ctl_','fit'],['soil_','fit']]){
      frame[prefix+'remove'+key]=frame[label].slice()
    }
    const pair=zones.cells.filter(c=>c.key===key)
    const rows=pair.find(c=>c.scale===1).positions
    for(const [j,p] of rows.entries()){
      p[2]=j<4?1:0
      p[7]=.125
    }
    const cell=pair.find(c=>c.scale===4).positions[0]
    cell[2]=.25
    cell[7]=.125
  }
  return {frame,zones}
}

function rectangleFixture(){
  const x=responseFixture()
  x.zones.footprints={'002':[16,12,4,4],'036':[8,12,4,4],'038':[12,12,4,4]}
  return x
}

test('rectangle negative uses physical cell coverage and centered interpolation without granting approval',async()=>{
  const {rectangleNegativeReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=rectangleFixture()
  const before=structuredClone(frame)
  const results=rectangleNegativeReview(frame,frame,frame,zones)
  assert.deepEqual(results.map(r=>r.key),['002','036','038'])
  for(const r of results){
    assert.equal(r.approval,false)
    assert.equal(r.kind,'rectangle-negative')
    assert.deepEqual(r.range,[.5,.5+(1+23*(7/8)**2)/256])
    assert.equal(r.edge.negative.corr,null)
    assert.equal(r.interior.correlationMargin,null)
    assert.equal(r.body.correlationMargin,null)
    // At y=4 the smoothed indicator is 5/8 vertically. Its centered
    // y-derivative is 1/4. The x-derivatives cancel across this row.
    const expected=.0625+(.5+23*.25*.75)/512
    assert(Math.abs(r.edge.negative.error-expected)<1e-12)
    assert(Math.abs(r.edge.errorMargin-(.0625-.001-expected))<1e-12)
  }
  assert.deepEqual(frame,before)
  // A single corner covers only 1/16 of this cell.
  zones.footprints['038']=[12,12,1,1]
  const small=rectangleNegativeReview(frame,frame,frame,zones)[2]
  assert.equal(small.range[1],.5+(1+23*(5/8)**2/16)/256)
})

test('rectangle negative can reduce all three gradient errors while reversing interior brightness',async()=>{
  const {rectangleNegativeReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=rectangleFixture()
  const pixels=zones.cells.find(c=>c.key==='038'&&c.scale===1).positions
  const inside=x=>x===5||x===6
  const ref=(x,y)=>x<4||x>7||y<4||y>7 ? .125:.75-.125*(Number(inside(x))+Number(inside(y)))
  for(const row of pixels){
    const i=row[0],x=i%128,y=Math.floor(i/128)
    row.fill(ref(x,y),3,6)
    row[6]=(ref(x,y+1)-ref(x,y-1))/2
    row[7]=(ref(x+1,y)-ref(x-1,y))/2
    const value=.5+(x-5.5)/4096
    for(let j=i;j<3*16384;j+=16384){
      frame['038'][j]=value
      frame.typed038[j]=Math.log(value/(1-value))
    }
  }
  const r=rectangleNegativeReview(frame,frame,frame,zones)[2]
  assert([r.body,r.edge,r.interior].every(m=>m.errorMargin>0))
  assert(r.body.negative.corr<-.98&&r.body.correlationMargin<-.98)
  assert.equal(r.approval,false)
})

test('rectangle negative rejects invalid geometry and bad data even off the score mask',async()=>{
  const {rectangleNegativeReview}=await import('../lib/ai-painter-independence.mjs')
  for(const box of [[4,12,0,1],[8.5,12,1,1],[1023,0,2,1],[0,768,1,1],[300,300,4,4]]){
    const {frame,zones}=rectangleFixture()
    zones.footprints['002']=box
    assert.throws(()=>rectangleNegativeReview(frame,frame,frame,zones),/rectangle geometry/)
  }
  for(const value of [NaN,1]){
    const {frame,zones}=rectangleFixture()
    for(let j=0;j<3*16384;j+=16384){
      frame.native_remove002[j]=value
      frame.ground_remove002[j]=.25
    }
    assert.throws(()=>rectangleNegativeReview(frame,frame,frame,zones),/negative (color|range)/)
  }
})

test('removal gradient keeps fractional area, axes and the two baselines separate',async()=>{
  const {objectResponseReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=responseFixture(),zero=structuredClone(frame)
  const left=4*128+3
  // One x derivative in a four-site edge. None of the interior stencils use it.
  for(let i=left;i<3*16384;i+=16384){
    frame.native_remove002[i]=.75
    zero.native_remove002[i]=.625
    zero['002'][i]=.375
    zero.terrain002[i]=.375
  }
  const result=objectResponseReview(frame,zero,frame,zones)
  assert.equal(result.length,6)
  const find=(key,scale)=>result.find(r=>r.key===key&&r.scale===scale)
  const {edge,body,interior}=find('002',1)
  assert.deepEqual([edge.sites,body.sites,interior.sites],[4,16,12])
  assert.deepEqual([edge.area,body.area,interior.area],[4,16,12])
  const map=find('002',4)
  assert.deepEqual([map.edge.area,map.body.area,map.interior.area],[4,16,12])
  assert.equal(map.body.sites,1)
  assert.equal(map.body.correlation,null)
  assert.equal(map.approval,false)
  assert(Math.abs(edge.whole.rms-.125/Math.sqrt(8))<1e-12)
  assert(Math.abs(edge.update.rms-.0625/Math.sqrt(8))<1e-12)
  assert(Math.abs(edge.common-.0625)<1e-12)
  assert(Math.abs(edge.zero-(.0625-.0625/8))<1e-12)
  assert.equal(edge.limit,Math.min(edge.common,edge.zero)-.001)
  assert.equal(interior.whole.rms,0)
  assert.equal(find('036',1).body.whole.rms,0)
  assert.equal(edge.whole.excluded,false)
  assert.equal(interior.whole.excluded,true)
})

test('removal gradient separates the full and learned responses on a large interior',async()=>{
  const {objectResponseReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=responseFixture(),zero=structuredClone(frame)
  const pixels=[],cells=new Map()
  for(let j=0;j<2036;j++){
    const x=4+j%44,y=4+Math.floor(j/44),edge=Number(j<1226)
    pixels.push([128*y+x,1,edge,.5,.5,.5,0,.125])
    const id=256*Math.floor((8+y)/4)+Math.floor((12+x)/4)
    const cell=cells.get(id)??[id,0,0,.5,.5,.5,0,.125]
    cell[1]+=1/16
    cell[2]+=edge/16
    cells.set(id,cell)
  }
  zones.cells.find(c=>c.key==='002'&&c.scale===1).positions=pixels
  zones.cells.find(c=>c.key==='002'&&c.scale===4).positions=[...cells.values()]
  for(let i=0;i<3*16384;i++){
    frame.native_remove002[i]=.25+(i%128)/256
    zero.native_remove002[i]=.25+(i%128)/512
  }
  const {body,edge,interior}=objectResponseReview(frame,zero,frame,zones)[0]
  assert.deepEqual([body.sites,edge.sites,interior.sites],[2036,1226,810])
  for(const {whole,update,removed} of [body,edge,interior]){
    assert(Math.abs(whole.fixed-removed)<1e-12)
    assert(Math.abs(whole.fixed-(.125-1/256)/2)<1e-12)
    assert(Math.abs(update.fixed-(.125-1/512)/2)<1e-12)
    assert(Math.abs(whole.rms-1/(256*Math.SQRT2))<1e-12)
    assert(Math.abs(update.rms-1/(512*Math.SQRT2))<1e-12)
  }
})

test('removal gradient distinguishes ground changes and declines to infer approval',async()=>{
  const {objectResponseReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=responseFixture(),actual=structuredClone(frame)
  const left=4*128+3
  for(let i=left;i<3*16384;i+=16384){
    actual['002'][i]=.25
    actual.terrain002[i]=.25
  }
  const pick=()=>objectResponseReview(frame,frame,actual,zones).find(r=>r.key==='002'&&r.scale===1)
  const {edge}=pick()
  assert(edge.actual<edge.limit)
  assert.equal(edge.whole.excluded,false)
  assert.equal(edge.whole.rms,0)
  assert.equal(edge.whole.fixed,edge.actual)
  assert.equal(edge.whole.lower,edge.actual)
  assert(edge.terrainRms>0)
  assert.equal(pick().approval,false)
  for(let i=left;i<3*16384;i+=16384)actual.terrain002[i]=.5
  assert.throws(pick,/transfer composition/)
})

test('removal gradient rejects broken masks, coordinate mismatches and missing control pixels',async()=>{
  const {objectResponseReview}=await import('../lib/ai-painter-independence.mjs')
  for(const damage of [
    (f,z)=>{z.cells[0].positions[0][2]=0},
    (f,z)=>{z.cells[1].positions[0][0]++},
    (f,z)=>{z.cells[0].positions[0][7]=NaN},
    (f,z)=>{z.cells[0].positions.push(z.cells[0].positions[0])},
    (f,z)=>{z.cells.pop()},
    f=>{delete f.ctl_remove038},
    f=>{f.ground_remove002[4*128+3]=Infinity},
    f=>{f.native_remove002[4*128+3]=1.125},
    f=>{f.soil_remove036=f.terrain002}
  ]){
    const {frame,zones}=responseFixture(),bad=structuredClone(frame)
    damage(bad,zones)
    assert.throws(()=>objectResponseReview(frame,frame,bad,zones),assert.AssertionError)
  }
})

test('terrain drift keeps both replacement orders, measured endpoints and unsupported scores',async()=>{
  const {terrainDriftReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=transferFixture(),after=structuredClone(frame)
  // From .5 to .75: terrain alone overshoots to .9, object alone drops to .25.
  after.terrain.fill(.9)
  after.typed.fill(.5-Math.log(3))
  after.base.fill(-.5)
  after.fit.fill(.75)
  const row=terrainDriftReview(frame,frame,after,zones).find(r=>r.key==='038'&&r.scale===4)
  const {body,edge,interior}=row.orders
  assert.deepEqual(body,edge)
  assert.equal(body.pairs,0)
  assert.equal(body.lumaDifference,null)
  assert.equal(interior.sites,0)
  assert.equal(interior.mae,null)
  assert.equal(interior.lumaDifference,null)
  const {zero,actual,change,terrain,object}=body.mae
  assert.equal(zero,.25)
  assert.equal(actual,0)
  assert.equal(change,-.25)
  assert.equal(object.oppositeSigns,true)
  assert.equal(terrain.oppositeSigns,false)
  assert(Math.abs(object.first-.25)<1e-7&&Math.abs(object.last+.15)<1e-7)
  assert(Math.abs(terrain.first+.1)<1e-7&&Math.abs(terrain.last+.5)<1e-7)
  assert(Math.abs(object.average+terrain.average-change)<1e-12)
  assert.equal(row.approval,false)
})

test('terrain drift weights mixed cells and does not wrap contour pairs across rows',async()=>{
  const {terrainDriftReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=transferFixture()
  // Native 639 and 640 straddle a row break. Map cell 769 has both regions.
  zones.cells[0].positions=[639,640,641,644,645,646,648].map(i=>[i,1,Number(i<=640),.5,.5,.5,0,0])
  zones.cells[1].positions=[[800,1,1,.5],[769,2,1,.5],[770,3,0,.75],[771,1,0,.125]]
    .map(([i,n,e,v])=>[i,n/16,e/16,v,v,v,0,0])
  const [native,map]=terrainDriftReview(frame,frame,frame,zones).filter(r=>r.key==='036').map(r=>r.orders)
  assert.equal(native.body.pairs,3)
  assert.equal(native.edge.pairs,0)
  assert.equal(native.edge.lumaDifference,null)
  assert.equal(native.interior.pairs,2)
  assert.equal(native.interior.lumaDifference.actual,0)
  assert.equal(map.edge.sites,2)
  assert.equal(map.interior.sites,3)
  assert.equal(map.body.sites,4)
  assert.equal(map.edge.mass,2/16)
  assert.equal(map.interior.mass,5/16)
  assert.equal(map.body.pairMass,3/16)
  assert.equal(map.interior.pairMass,2/16)
  assert(Math.abs(map.body.lumaDifference.actual-.375)<1e-12)
  assert(Math.abs(map.interior.lumaDifference.actual-.4375)<1e-12)
})

test('terrain drift separates common and effective scores from an unchanged observation',async()=>{
  const {terrainDriftReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=transferFixture(),common=structuredClone(frame)
  common.fit.fill(.625)
  common.typed.fill(Math.log(5/3))
  const rows=terrainDriftReview(common,frame,frame,zones)
  assert.equal(rows.length,6)
  for(const row of rows){
    assert.equal(row.sites,row.scale===1?16:1)
    assert(row.terrain.excluded&&row.combined.excluded)
    assert.equal(row.limit,.125-1/255)
    assert(Math.abs(row.combined.lower-row.zero+1e-5)<1e-8)
    assert.equal(row.approval,false)
  }
})

test('terrain drift uses the full map and clips fractional windows in world coordinates',async()=>{
  const {terrainDriftReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=transferFixture(),after=structuredClone(frame)
  for(let c=0;c<3;c++)after.fit[c*49152]=after.terrain[c*49152]=.75
  const rows=terrainDriftReview(frame,frame,after,zones).filter(r=>r.key==='036')
  // One full corner pixel contributes, well outside the labelled cell.
  const shift=(x,y)=>.5-1/(1+Math.exp(16*Math.log(3)/((x+64)*(y+64))))
  let sum=0
  for(let y=12;y<16;y++)for(let x=8;x<12;x++)sum+=shift(x+.5,y+.5)
  for(const {scale,local,zero} of rows){
    assert(Math.abs(local-zero-(scale===4?shift(10,14):sum/16))<1e-10)
  }
})

test('terrain drift does not exclude an interior solution or use independent RGB coefficients',async()=>{
  const {terrainDriftReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=transferFixture(),after=structuredClone(frame)
  after.typed.fill(Math.log(999))
  after.fit.fill(.999)
  const map=()=>terrainDriftReview(frame,frame,after,zones).find(r=>r.key==='036'&&r.scale===4)
  assert(map().terrain.excluded)
  assert.deepEqual(map().combined,{excluded:false,reason:'interior-mae'})
  // Three different reference colors cannot be matched by one neutral offset.
  zones.cells[1].positions[0].splice(3,3,.75,.5,.5)
  const row=map()
  assert(row.combined.excluded&&row.combined.lower<=1/12)
})

test('terrain drift rejects missing origins, repeated sites, malformed colors and inconsistent layers',async()=>{
  const {terrainDriftReview}=await import('../lib/ai-painter-independence.mjs')
  for(const damage of [
    (f,z)=>{z.windows['036'][0]=5},
    (f,z)=>{z.cells[0].positions[0][2]=.5;z.cells[1].positions[0][2]=15.5/16},
    (f,z)=>{z.cells[1].positions[0][2]=15/16},
    (f,z)=>{z.cells[0].positions[0][2]=NaN},
    (f,z)=>{z.cells[0].positions.push(z.cells[0].positions[0])},
    (f,z)=>{z.cells[1].positions[0][3]=NaN},
    f=>{f.terrain[0]=NaN},
    f=>{f.terrain036[4*128+4]=1},
    f=>{f.base038[4*128+4]=.1},
    f=>{delete f.typed002}
  ]){
    const {frame,zones}=transferFixture(),after=structuredClone(frame)
    damage(after,zones)
    assert.throws(()=>terrainDriftReview(frame,frame,after,zones),assert.AssertionError)
  }
})

test('terrain drift removes a uniform offset equally at both scales without granting acceptance',async()=>{
  const {terrainDriftReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=transferFixture(),after=structuredClone(frame)
  for(const k of ['','002','036','038']){
    after['terrain'+k].fill(.75)
    after[k||'fit'].fill(.75)
  }
  for(const row of terrainDriftReview(frame,frame,after,zones)){
    assert(Math.abs(row.local-row.zero)<1e-10)
    assert.equal(row.approval,false)
    if(row.scale===4){
      assert.equal(row.actual,0)
      assert.deepEqual(row.terrain,{excluded:false,reason:'observed-mae'})
      assert.deepEqual(row.combined,row.terrain)
    }
  }
})

test('map transfer uses the entire native cell even with only one labelled pixel',async()=>{
  const {mapTransferReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=transferFixture(),after=structuredClone(frame)
  const check=()=>mapTransferReview(frame,frame,after,zones)
  for(const x of check()){
    assert.equal(x.cells,1)
    assert.equal(x.limit,.25-1/255)
    assert.equal(x.meanMAE,.25)
    assert(x.rejectTyped&&x.rejectTerrain)
  }
  zones.cells[0].positions.splice(1)
  zones.cells[1].positions[0][1]=1/16
  for(let c=0;c<3;c++){
    const i=c*16384+7*128+7
    after.typed036[i]=Math.log(3)
    after['036'][i]=.75
    after.terrain038[i]=.75
    after['038'][i]=.75
  }
  const [tree,a,b]=check()
  assert(tree.rejectTyped&&tree.rejectTerrain)
  assert(!a.rejectTyped&&!a.rejectTerrain)
  assert(a.meanMAE>.23&&a.typedFloor===0)
  assert(b.rejectTyped&&!b.rejectTerrain)
  assert.equal(b.terrainFloor,0)
})

test('the footprint can change direction and hit its peak bound when the background changes',async()=>{
  const {mapTransferReview}=await import('../lib/ai-painter-independence.mjs')
  const {frame,zones}=transferFixture(),before=structuredClone(frame)
  const sig=x=>1/(1+Math.exp(-x)),brightness=[.2126,.7152,.0722]
  const colors=[.6,-.6,.3],index=zones.cells[1].positions[0][0]
  function paint(x){
    const n=x.map((v,c)=>brightness[c]*sig(v)*(1-sig(v)))
    const mean=n.reduce((s,v,c)=>s+v*colors[c],0)/n.reduce((s,v)=>s+v,0)
    const delta=colors.map(v=>v-mean),peak=Math.max(...delta.map(Math.abs))
    return delta.map(a=>a*Math.min(1,.6/peak))
  }
  const ground=[.5,.5,.5],target=[.5,.0625,.75],zero=ground.map(()=>0)
  const a=paint(zero),u=target.map(v=>Math.log(v/(1-v))),b=paint(u)
  assert(Math.abs(a[1]-b[1])>.05)
  const rgb=u.map((v,c)=>sig(v+b[c]))
  zones.cells[1].positions[0].splice(3,3,...rgb)
  for(let c=0;c<3;c++){
    const i=c*49152+index
    frame.base[i]=a[c]
    frame.fit[i]=sig(a[c])
    const j=c*16384+4*128+4
    frame.terrain036[j]=frame['036'][j]=target[c]
  }
  const row=mapTransferReview(before,frame,frame,zones)[1]
  assert(row.typedFloor>0&&row.terrainFloor===0&&!row.rejectTerrain)
  assert.equal(Math.abs(Math.max(...a.map(Math.abs))-.6)<1e-10,true)
})

test('map transfer rejects mismatched projections, missing positions, invalid colors and partial archives',async()=>{
  const {mapTransferReview}=await import('../lib/ai-painter-independence.mjs')
  for(const bad of [(z,f)=>{f.typed002[7*128+4]=NaN},(z,f)=>{delete f.base038},
    (z,f)=>{f.terrain036[4*128+4]=1.1},(z,f)=>{f.fit[z.cells[1].positions[0][0]]=.1},
    z=>{z.cells[1].positions[0][1]=.5},z=>{z.cells[1].positions[0][3]=Infinity},
    z=>{z.cells[1].positions.push(z.cells[1].positions[0])},z=>{z.windows['002'][0]+=1},
    (z,f)=>{const i=z.cells[1].positions[0][0];f.base[i]=.5;f.fit[i]=1/(1+Math.exp(-.5))}]){
    const {frame,zones}=transferFixture()
    bad(zones,frame)
    assert.throws(()=>mapTransferReview(frame,frame,frame,zones),assert.AssertionError)
  }
})

// Small directional fixture. The middle update has a training measurement,
// but no saved image. Its first-order sign differs from its measured change.
function updateFixture(){
  const keys=['002','036','038'],perKey=fn=>Object.fromEntries(keys.map(k=>[k,fn(k)]))
  const digest=n=>n.toString(16).padStart(64,'0')
  const values=step=>perKey(k=>k==='002'?.3-step/200:[.15,.14,.17,.16][step-10])
  const frame=step=>({arm:'J',step,baseline:step===10?'effective':'trained',state:{networks:digest(step)},
    hashes:perKey(()=>digest(step)),mae:values(step)})
  const range=(i,n)=>Array.from({length:n},(_,j)=>i+j)
  const groups={terrain:[...range(64,12),...range(86,6)],shared:[...range(0,64),108],object:range(76,10),
    object_footprints:range(92,4),object_tree:range(96,4),object_rock:range(100,4),object_vegetation:range(104,4)}
  const gradients={actualTotal:1,structuredObjective:2,objectCoreRgb:3,wholeFrameFidelity:4,objectSupportStructure:5}
  const rows=[11,12,13].map(step=>{
    const effect=(key,role)=>{
      const sign=key==='002'||step!==12?-1:1
      const actual=sign*({terrain:1,shared:4,object_rock:-1,all:4}[role]??0)/1000
      const dot=step===12?-actual:actual
      return {rawDescent:{dot},projectedDescent:{dot},actual:{dot:actual},decay:0,
        lossDirections:{actualTotal:dot,structuredObjective:dot,objectCoreRgb:0,wholeFrameFidelity:0,objectSupportStructure:0}}
    }
    const roles=Object.fromEntries([...Object.keys(groups),'all'].map(role=>[role,{effects:perKey(k=>effect(k,role))}]))
    const moments=n=>({exp_avg:digest(n),exp_avg_sq:digest(n+10)})
    const update={previous:moments(step-1),moments:moments(step),delta:6,gradient:7}
    Object.assign(roles.all,{raw:1,actual:6,projected:7,moments:update.moments})
    return {arm:'J',step,groups,roles,gradients,state:frame(step).state,G:update,D:structuredClone(update),
      before:values(step-1),local:{bodies:values(step-1),prediction:frame(step-1).hashes,
        projected:7,globalGradients:{...gradients}},counts:{generator:step,discriminator:step}}
  })
  return {rows,frames:[10,11,13].map(frame)}
}

test('native update review distinguishes measured signs, joint directions and disjoint parameter groups',async()=>{
  const {nativeUpdateReview}=await import('../lib/ai-painter-independence.mjs')
  const {rows,frames}=updateFixture()
  const original=structuredClone(rows)
  const result=nativeUpdateReview('J',rows,frames)
  assert.deepEqual(rows,original)
  assert.equal(result.firstBothWorse,12)
  assert.equal(result.firstBothOverLimit,12)
  const [a,b,c]=result.steps
  assert.deepEqual([a.source,b.source,c.source],['observation','next-training','observation'])
  const x=b.subjects['036']
  assert.deepEqual(x.groups,{terrain:.001,shared:.004,objects:-.001})
  assert.equal(x.actual,.004)
  assert.equal(x.raw,-.004)
  assert.equal(x.projected,-.004)
  assert.equal(x.optimizerFlip,true)
  assert.equal(x.projectionFlip,false)
  assert.equal(x.responseFlip,false)
  assert(Math.abs(x.measured-.03)<1e-14)
  assert.equal(c.subjects['036'].optimizerFlip,false)
  assert.equal(result.steps[0].subjects['002'].measured<0,true)
})

test('native update review keeps endpoints separate and never counts an equality as exceeding the limit',async()=>{
  const {nativeUpdateReview}=await import('../lib/ai-painter-independence.mjs')
  const {rows,frames}=updateFixture()
  for(const key of ['036','038']){
    frames[1].mae[key]=rows[1].before[key]=rows[1].local.bodies[key]=0
    rows[2].before[key]=rows[2].local.bodies[key]=1/255
    frames[2].mae[key]=0
  }
  const first=nativeUpdateReview('J',rows,frames)
  assert.equal(first.firstBothWorse,12)
  assert.equal(first.firstBothOverLimit,null)
  assert.equal(first.steps[2].subjects['036'].measured,-1/255)
  assert.equal(nativeUpdateReview('J',rows.slice(0,1),frames.slice(0,2)).steps.length,1)
})

test('native update review rejects gaps, unverified anchors and inconsistent per-role or optimizer evidence',async()=>{
  const {nativeUpdateReview}=await import('../lib/ai-painter-independence.mjs')
  for(const change of [
    r=>r.splice(1,1),r=>{r[1].arm='F'},r=>{r[2].D.previous.exp_avg='bad'},r=>{r[1].G.previous.exp_avg_sq='bad'},
    r=>{r[1].groups.terrain[0]=0},r=>{r[1].local.prediction['038']='bad'},
    r=>{r[1].roles.shared.effects['036'].actual.dot+=1e-4},r=>{r[1].roles.object_rock.effects['002'].decay=Infinity},
    r=>{delete r[1].roles.terrain.effects['036'].lossDirections.structuredObjective},
    r=>{r[0].local.globalGradients.objectCoreRgb=13},r=>{r[0].local.bodies['036']=.4},
    (_,f)=>{f[0].baseline='common'},(_,f)=>{f[2].step=14},(_,f)=>{f[1].state.networks='bad'},
    (_,f)=>{f[1].mae['038']=.3},(_,f)=>{f[1].arm='F'},(_,f)=>{f.pop()},(_,f)=>{f.splice(1,0,f[1])}
  ]){
    const {rows,frames}=updateFixture()
    change(rows,frames)
    assert.throws(()=>nativeUpdateReview('J',rows,frames),assert.AssertionError)
  }
})

function directionFixture(turn=0,zeroProbe=false){
  const {groups}=updateFixture().rows[0]
  const sizes=[81291,2121600,35256,1219,1219,1219,1219]
  const row={groups,local:{roles:{},globalGradients:{}},roles:{},measurementGradients:{},gradients:{}}
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
  const norm=a=>Math.sqrt(dot(a,a))
  const blocks=Object.keys(groups).map((name,i)=>{
    const q=zeroProbe&&i===0?[0,0]:turn?[Math.sin(i+turn),Math.cos(3*i+turn)]:[1,0]
    const local=turn?[Math.cos(i-turn),Math.sin(2*turn-i)]:[1,0]
    const map=turn?[Math.sin(turn-i),Math.cos(i+turn)]:[.25,0]
    const structure=turn?[Math.cos(i+turn),Math.sin(2*i+turn)]:[-.25,0]
    return {q,local,map,structure,raw:local.map((x,j)=>Math.fround(x+map[j])),
      joint:local.map((x,j)=>Math.fround(x+structure[j]))}
  })
  const whole=Object.fromEntries(Object.keys(blocks[0]).map(k=>[k,blocks.flatMap(b=>b[k])]))
  for(const [index,name] of [...Object.keys(groups),'all'].entries()){
    const {q,local,map,structure,raw,joint}=blocks[index]??whole
    const n=sizes[index]??2243023
    const summary=v=>({n,norm:norm(v)})
    const compare=(v,sign=-1)=>{
      const d=sign*dot(q,v)
      return {dot:d,cosine:norm(q)*norm(v)?Math.max(-1,Math.min(1,d/(norm(q)*norm(v)))):null}
    }
    const actual=raw.map(v=>-v/8)
    const lossDirections={actualTotal:-dot(q,raw),structuredObjective:-dot(q,joint)}
    row.roles[name]={raw:summary(raw),projected:summary(raw),actual:summary(actual),
      effects:{'036':{lossDirections,rawDescent:compare(raw),projectedDescent:compare(raw),actual:compare(actual,1)}}}
    row.local.roles[name]={globalRaw:summary(map),local:summary(local),localVsGlobal:{dot:dot(local,map)}}
    if(name==='all'){
      row.gradients={actualTotal:summary(raw),structuredObjective:summary(joint)}
      row.local.globalGradients={actualTotal:summary(map),structuredObjective:summary(structure)}
      row.measurementGradients['036']=summary(q)
    }
  }
  return {row,truth:{local:-dot(whole.q,whole.local),actualTotal:-dot(whole.q,whole.map),
    structuredObjective:-dot(whole.q,whole.structure)}}
}

test('same local derivative bounds keep the original test and enclose the independently known directions',async()=>{
  const {sharedLocalBounds,mapDirectionBounds}=await import('../lib/ai-painter-independence.mjs')
  for(let i=0;i<=60;i++){
    const {row,truth}=directionFixture(i/8,i%2===1)
    const old=mapDirectionBounds(row,'036',row.roles.all.effects['036'].lossDirections)
    const result=sharedLocalBounds(row,'036')
    for(const [name,v] of Object.entries(truth)){
      const [lo,hi]=result[name]
      assert(lo<=v&&v<=hi)
      if(name!=='local')assert(old[name][0]<=lo&&hi<=old[name][1])
    }
    if(!i){
      assert(old.structuredObjective[0]<0&&old.structuredObjective[1]>0)
      assert(result.local[1]<0&&result.structuredObjective[0]>0&&result.actualTotal[1]<0)
    }
  }
})

test('an incomplete group rejects only its diagnostic and cannot hide runtime errors',async()=>{
  const {reviewLocalDirections}=await import('../lib/ai-painter-independence.mjs')
  const {row}=directionFixture()
  const partial=reviewLocalDirections(row)
  assert.equal(partial['002'].verified,false)
  assert.equal(partial['036'].verified,true)
  assert.equal(partial['038'].verified,false)
  delete row.local.roles.terrain.local
  const failed=reviewLocalDirections(row)
  assert.equal(failed['036'].verified,false)
  assert.match(failed['036'].reason,/missing group/)
  Object.defineProperty(row.local.roles.terrain,'local',{get(){throw new Error('interrupted')}})
  assert.throws(()=>reviewLocalDirections(row),/interrupted/)
})

test('same local derivative bounds refuse contradictory group, size, cosine and direction evidence',async()=>{
  const {sharedLocalBounds}=await import('../lib/ai-painter-independence.mjs')
  for(const change of [
    r=>{r.local.roles.shared.local.n++},
    r=>{r.local.roles.shared.local.norm*=2},
    r=>{r.roles.shared.effects['036'].actual.cosine=.8},
    r=>{r.roles.shared.effects['036'].rawDescent.cosine=null},
    r=>{r.roles.shared.effects['036'].projectedDescent.dot=Infinity},
    r=>{r.measurementGradients['036'].norm+=.01},
    r=>{r.local.roles.shared.localVsGlobal.dot+=1},
    r=>{r.local.globalGradients.structuredObjective.norm=20},
    r=>{r.roles.all.effects['036'].lossDirections.structuredObjective*=-1}
  ]){
    const {row}=directionFixture()
    change(row)
    assert.throws(()=>sharedLocalBounds(row,'036'),assert.AssertionError)
  }
})

function momentFixture(turn=0,scalar=false){
  const {rows:[prev,row]}=updateFixture()
  const opt={kind:'AdamW',lr:.0001,weight_decay:.01,betas:[.9,.999],eps:1e-8,foreach:false,fused:false,initial:'empty'}
  const dot=(u,v)=>u.reduce((s,x,i)=>s+x*v[i],0)
  const norm=u=>Math.sqrt(dot(u,u))
  const summary=u=>({n:u.length,norm:norm(u),sha256:'e'.repeat(64)})
  const compare=(u,v)=>({dot:dot(u,v),cosine:Math.min(1,Math.max(-1,dot(u,v)/(norm(u)*norm(v))))})
  const names=Object.keys(row.groups)
  const vectors=names.map((name,i)=>{
    const g=[Math.sin(turn+i),Math.cos(turn-i),.02]
    const prior=[Math.cos(2*turn+i),Math.sin(i-turn),.3]
    const m=g.map((x,j)=>Math.fround(.9*prior[j]+.1*x))
    const q=[Math.sin(i-turn),Math.cos(3*turn+i),1]
    const actual=m.map((x,j)=>-x*(scalar ? .25 : [.03,.2,.8][j]))
    return {g,prior,m,q,actual}
  })
  const all=Object.fromEntries(Object.keys(vectors[0]).map(k=>[k,vectors.flatMap(v=>v[k])]))
  const truth={}
  for(const [i,name] of [...names,'all'].entries()){
    const {g,prior,m,q,actual}=vectors[i]??all
    const descent=g.map(x=>-x)
    for(const r of [prev,row]){
      const moment=r===prev?prior:m
      const moments={exp_avg:summary(moment),exp_avg_sq:summary(moment.map(x=>x*x))}
      const part=r.roles[name]
      Object.assign(part,{raw:summary(g),projected:summary(g),actual:summary(actual),moments,
        projectedDescentVsActual:compare(descent,actual)})
      for(const e of Object.values(part.effects)){
        Object.assign(e,{projectedDescent:compare(q,descent),rawDescent:compare(q,descent),actual:compare(q,actual)})
      }
      if(name==='all')Object.assign(r.G,{moments,gradient:part.projected,delta:part.actual})
    }
    const k=Math.max(0,-dot(actual,m)/dot(m,m))
    truth[name]={history:-.9*dot(q,prior),current:-dot(q,m),distance:norm(actual.map((x,j)=>x+k*m[j]))}
  }
  row.measurementGradients=Object.fromEntries(Object.keys(row.roles.all.effects).map(k=>[k,summary(all.q)]))
  row.G.previous=structuredClone(prev.G.moments)
  row.G.decay={n:all.q.length,norm:0}
  return {row,prev,opt,truth}
}

test('adjacent AdamW evidence encloses the true moments and bounds distance to any uniform scaling',async()=>{
  const {reviewMomentDirections}=await import('../lib/ai-painter-independence.mjs')
  for(const scalar of [false,true])for(let i=0;i<=48;i++){
    const {row,prev,opt,truth}=momentFixture(i/7,scalar)
    const check=reviewMomentDirections(row,prev,opt)
    assert(check.verified)
    for(const [name,group] of Object.entries(check.groups)){
      assert(group.verified,group.reason)
      const x=group.subjects['036'],t=truth[name]
      for(const k of ['current','history'])assert(x[k][0]<=t[k]&&t[k]<=x[k][1])
      assert(group.stressDistance<=group.distance&&group.distance<=t.distance+1e-12)
      if(scalar)assert.equal(group.distance,0)
      assert(x.sensitivity[0]<=x.corrected&&x.corrected<=x.sensitivity[1])
    }
  }
})

test('adjacent moment evidence rejects a broken chain and isolates a missing group comparison',async()=>{
  const {reviewMomentDirections}=await import('../lib/ai-painter-independence.mjs')
  for(const change of [
    x=>{x.prev=undefined},x=>{x.opt.betas[0]=.99},x=>{x.row.arm='F'},x=>{x.row.step++},
    x=>{x.row.G.previous.exp_avg.sha256='a'.repeat(64)},x=>{x.row.D.previous.exp_avg_sq='changed'},
    x=>{x.row.roles.shared.moments.exp_avg.norm*=2},x=>{x.row.roles.object.actual.n++},
    x=>{x.row.measurementGradients['036'].norm++},x=>{x.row.G.decay.norm=Infinity},
    x=>{delete x.prev.roles.shared.moments.exp_avg_sq},
    x=>{x.row.roles.shared.effects['036'].decay=.001},
    x=>{const e=x.row.roles.shared.effects['036']
      for(const k of ['rawDescent','projectedDescent','actual'])e[k].dot*=2}
  ]){
    const x=momentFixture()
    change(x)
    assert.equal(reviewMomentDirections(x.row,x.prev,x.opt).verified,false)
  }
  const {row,prev,opt}=momentFixture(2)
  delete row.roles.shared.projectedDescentVsActual
  const result=reviewMomentDirections(row,prev,opt)
  assert.equal(result.groups.shared.verified,false)
  assert.equal(result.groups.object_rock.verified,true)
  assert(result.groups.object_rock.distance>0)
})

test('native direction interval separates the map signal from local addition without inferring a sign across zero',async()=>{
  const {mapDirectionBounds}=await import('../lib/ai-painter-independence.mjs')
  const vector=norm=>({n:2243023,norm})
  const row={measurementGradients:{'036':vector(.5)},local:{roles:{all:{local:vector(.25)}},
    globalGradients:{actualTotal:vector(1),structuredObjective:vector(.75)}},
    gradients:{actualTotal:vector(1.125),structuredObjective:vector(.875)}}
  const check=(a,s)=>mapDirectionBounds(row,'036',{actualTotal:a,structuredObjective:s})
  const x=check(.25,-.25)
  assert(x.actualTotal[0]>0&&x.actualTotal[0]<.125&&x.actualTotal[1]>.375)
  assert(x.structuredObjective[1]<0&&x.structuredObjective[1]>-.125&&x.structuredObjective[0]<-.375)
  const y=check(.125,-.125)
  for(const [lo,hi] of Object.values(y))assert(lo<0&&hi>0)
  assert.throws(()=>check(1,.2),assert.AssertionError)
  assert.throws(()=>check(.2,null),assert.AssertionError)
  row.local.roles.all.local.n=1
  assert.throws(()=>check(.25,-.25),assert.AssertionError)
  row.local.roles.all.local=vector(NaN)
  assert.throws(()=>check(.25,-.25),assert.AssertionError)
})

test('1634-B keeps a distinct metered identity, both budgets and the 1 byte boundary',async()=>{
  const {pairedAllocation,pairedSchedule,researchShape}=await import('../lib/ai-painter-independence.mjs')
  const m=2**20,run='independence-164-timing-v1',revision='WORLD-BASELINE-001/M02/1634-B'
  const measure={logical:2048*m,physical:1,retained:1005408766,calibrationBytes:640*m}
  const plan=pairedAllocation(measure,run,revision)
  assert.equal(plan.shared,4408*m)
  assert.equal(plan.isolation,2048*m)
  for(const key of ['logical','physical','calibrationBytes','retained']){
    const value={physical:2048*m,retained:(4408-2048-640-128-80-544)*m}[key]??measure[key]
    assert.throws(()=>pairedAllocation({...measure,[key]:value+1},run,revision))
  }
  assert.throws(()=>pairedAllocation(measure,run))
  assert.throws(()=>pairedAllocation(measure,'independence-164-calibration-v1',revision))
  const shape=researchShape('paired',[2,1])
  assert.deepEqual(shape.stops,[12,13])
  assert.throws(()=>pairedSchedule({...shape,runId:'independence-164-v9',revision}))
})

test('1634-B timing evidence distinguishes measured pairs from projected pairs and validates every fence',async()=>{
  const {createHash}=await import('node:crypto')
  const {projectPairedClock,pairedClockSchedule}=await import('../lib/ai-painter-independence.mjs')
  const runId='independence-164-timing-v1',targetId='independence-164-v9'
  const hash=x=>createHash('sha256').update(x).digest('hex')
  const identity=Object.fromEntries(['program','environment','inputs','device','shapes','switches','optimizer','paths'].map(x=>[x,hash(x)]))
  identity.protocol=hash('paired-monotonic-v1')
  identity.parent='02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c'
  for(const phase of ['first','last']){
    const context={runId,phase,identity,wholeMs:200,ticket:{sha256:hash('fixture')},pid:3}
    const rows=pairedClockSchedule(phase,runId).map((x,i)=>{
      const start=i*1000000+10
      const fence=t=>x.gpu?{completeNs:String(t),device:0,stream:'0'}:null
      return {...x,startNs:String(start),endNs:String(start+10),before:fence(start-1),after:fence(start+9)}
    })
    const proof={...context,protocol:'paired-monotonic-v1',startNs:'1',endNs:'190000000',rows}
    const bounds={sourceId:runId,targetId,identity,ceilings:Object.fromEntries(rows.map(x=>[x.name,{upperMs:2,basis:hash(x.name)}])),
      branches:['compression-fallback','same-layout','same-path','worst-content'],fixedMs:201,expansionMs:1}
    const check=()=>projectPairedClock(proof,context,bounds)
    const {measured,projection,crossMs}=check()
    assert.equal(measured.counts.adamwD,phase==='first'?4:2)
    assert.equal(projection.adamwD.count,phase==='first'?8:2)
    const long=projectPairedClock(proof,context,bounds,[49,48])
    for(const key of ['adamwD','adamwG'])assert.equal(long.projection[key].count,phase==='first'?98:96)
    assert.equal(measured.counts.optimizedCheckpoint,2)
    bounds.expansionMs+=763636-crossMs
    assert.equal(check().withMargin,840000)
    bounds.expansionMs++
    assert.throws(check)
    bounds.expansionMs=1
    for(const bad of [{endNs:rows[0].startNs},{before:null},{after:{...rows[0].after,stream:'1'}},{pair:99},{name:'intentD'},{endNs:rows[1].endNs}]){
      const original=rows[0]
      rows[0]={...original,...bad}
      assert.throws(check)
      rows[0]=original
    }
    assert.throws(()=>projectPairedClock({...proof,runId:targetId},context,bounds))
    bounds.branches.pop()
    assert.throws(check)
  }
})

test('paired purpose selection and charge expansion are independent of policy file order',async()=>{
  const {choosePairedPurpose,pairedContinuation}=await import('../lib/ai-painter-independence.mjs')
  const choose=extra=>choosePairedPurpose({missing:['adamwD'],states:{},...extra})
  assert.equal(choose({}),'independence-164-timing-v1')
  assert.equal(choose({updateBounds:true}),'independence-164-calibration-v1')
  assert.equal(choose({direct:true}),'independence-164-v9')
  assert.equal(choose({afterTiming:true}),'independence-164-v9')
  assert.throws(()=>choose({afterTiming:true,afterCalibration:true}))
  assert.throws(()=>choose({states:{a:'prepared',b:'prepared'}}))
  const proof={times:[{}, {ms:763630}],continuation:{expandedMs:5,gapMs:1},cpuAllocationMs:{review:30000,closing:20000}}
  assert.equal(pairedContinuation(proof,763630,800).eligible,true)
  assert.equal(pairedContinuation(proof,763631,800).eligible,false)
  assert.equal(pairedContinuation(proof,763630,910.001).eligible,false)
})

test('a separate admission anchor survives process replacement and rejects forged tickets',async t=>{
  const {generateKeyPairSync}=await import('node:crypto')
  const {pairedAdmissionReceipt}=await import('../lib/ai-painter-b09-native-fit.mjs')
  const {pairedAttemptState}=await import('../lib/ai-painter-independence.mjs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const here=fs.mkdtempSync(join(tmpdir(),'paired-admission-'))
  t.after(()=>fs.rmSync(here,{recursive:true,force:true}))
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const file=join(here,'accept.json'),runId='fixture-paired-timing'
  const body={scope:'WORLD-BASELINE-001/M02/1634-B',fixture:true,slot:'measurement',runId,
    previous:'e'.repeat(64),program:'d'.repeat(64),policy:'b'.repeat(64)}
  const issue=()=>pairedAdmissionReceipt(file,body,publicKey,privateKey)
  assert.throws(()=>pairedAdmissionReceipt(file,body,publicKey))
  const pin=issue()
  assert.throws(issue,{code:'EEXIST'})
  assert.deepEqual(pairedAdmissionReceipt(file,body,publicKey),pin)
  for(const patch of [{slot:'ordinary'},{runId:'independence-164-timing-v1'},{previous:'a'.repeat(64)}]){
    assert.throws(()=>pairedAdmissionReceipt(file,{...body,...patch},publicKey))
  }
  assert.throws(()=>pairedAdmissionReceipt(file,body,generateKeyPairSync('ed25519').publicKey))
  const folder=join(here,'job')
  assert.equal(pairedAttemptState(folder,runId,null,null),'unused')
  fs.mkdirSync(folder)
  assert.equal(pairedAttemptState(folder,runId,null,null),'unresolved')
  fs.writeFileSync(join(folder,'controller-started.json'),'{}',{flag:'wx'})
  assert.equal(pairedAttemptState(folder,runId,null,null),'locked')
  assert.throws(issue,{code:'EEXIST'})
})

test('1634-B paired issuer rejects unrelated capabilities, keys and plaintext persistence',async()=>{
  const {generateKeyPairSync,createHash}=await import('node:crypto')
  const {checkPairedIssuer}=await import('../lib/ai-painter-independence.mjs')
  const root='.runtime/ai-painter/machine-keys/independence-164-paired-v1/'
  const pem=()=>generateKeyPairSync('ed25519').publicKey.export({type:'spki',format:'pem'})
  const key=pem()
  const record={schemaVersion:'independence-164-paired-issuer-v1',status:'active_os_machine_protected',
    scope:{revision:'WORLD-BASELINE-001/M02/1634-B',runIds:['independence-164-timing-v1','independence-164-v9'],
      qualification:false,formalTraining:false,release:false},
    publicKey:{algorithm:'Ed25519',path:root+'public-key.pem',sha256:createHash('sha256').update(key).digest('hex')},
    protectedPrivateKey:{path:root+'private-key.pkcs8.dpapi',protectionScheme:'windows_dpapi_local_machine_v1',plaintextPersistenceAllowed:false}}
  checkPairedIssuer(record,key)
  assert.throws(()=>checkPairedIssuer(record,pem()))
  for(const patch of [{qualification:true},{formalTraining:true},{release:true},{runIds:['independence-164-v8']}]){
    assert.throws(()=>checkPairedIssuer({...record,scope:{...record.scope,...patch}},key))
  }
  for(const patch of [{plaintextPersistenceAllowed:true},{path:'../private-key.pkcs8.dpapi'},{protectionScheme:'fixture'}]){
    assert.throws(()=>checkPairedIssuer({...record,protectedPrivateKey:{...record.protectedPrivateKey,...patch}},key))
  }
})

test('1634-B restricted source grants cannot be replayed by an elevated desktop with the same SID',async()=>{
  const {checkPairedReader}=await import('../lib/ai-painter-independence.mjs')
  const body={workerPrincipal:'S-1-5-21-123',workerIntegrity:'S-1-16-4096'}
  const low='"label","S-1-16-4096"'
  checkPairedReader(body,[body.workerPrincipal],low)
  assert.throws(()=>checkPairedReader(body,[body.workerPrincipal],'"label","S-1-16-12288"'))
  assert.throws(()=>checkPairedReader(body,['S-1-5-21-456'],low))
  assert.throws(()=>checkPairedReader({...body,workerIntegrity:'S-1-16-12288'},[body.workerPrincipal],low))
})

test('1642-C continuous schedule, two independent arm budgets and real aggregate ceiling',async()=>{
  const {continuousShape,pairedAllocation,researchEndpoint,pairedClockSchedule}=await import('../lib/ai-painter-independence.mjs')
  const id='independence-164-v9',m=2**20,rev='WORLD-BASELINE-001/M02/1642-C'
  const plan=continuousShape([49,48])
  const {independentStages}=await import('../lib/ai-painter-b09-native-fit.mjs')
  const binding={...plan,runId:id,storageContract:{revision:rev}}
  assert.deepEqual(independentStages(plan.segments,['first','last'],binding),['first','last'])
  assert.throws(()=>independentStages(plan.segments,['first','last']))
  assert.throws(()=>independentStages([49,49],['first','last'],{...binding,segments:[49,49]}))
  assert.deepEqual(plan.observations,[10,11,59,107])
  assert.equal(plan.budget,194)
  assert.equal(researchEndpoint(plan,'last').start,59)
  for(const segments of [[50,48],[97,0],[49,48,1],[1,96],[2,1.5]])assert.throws(()=>continuousShape(segments))
  const events=['first','last'].flatMap(k=>pairedClockSchedule(k,id,plan.segments))
  for(const name of ['adamwD','adamwG'])for(const arm of ['F','J']){
    assert.deepEqual(events.filter(x=>x.name===name&&x.arm===arm).map(x=>x.pair),Array.from({length:97},(_,i)=>11+i))
  }
  assert.equal(events.filter(x=>x.name==='ordinaryObservation').length,2)
  const meter={logical:2057*m,physical:0,retained:1005408766,calibrationBytes:640*m}
  for(const name of [id,'independence-164-timing-v1']){
    const limits=pairedAllocation(meter,name,rev)
    assert.equal(limits.shared,4408*m)
    assert.equal(limits.isolationMaximum,2816*m)
    for(const patch of [{physical:2057*m+1},{logical:2816*m},{calibrationBytes:640*m-1}])
      assert.throws(()=>pairedAllocation({...meter,...patch},name,rev))
  }
})

test('1642-C preserves failures as data, protects bamboo, adjacent subjects, holds and numerical checks',async()=>{
  const {continuationRockFailures,verifyContinuation}=await import('../lib/ai-painter-independence.mjs')
  const keys='both failure storage jobs time cumulative cpu finite learning neighbors stable state signal cleanup unconsumed active'.split(' ')
  const gates=Object.fromEntries(keys.map(k=>[k,true]))
  const arms=['F','J'],measured=continuationMeasurements(arms)
  for(const row of measured){
    row.protected=true
    for(const t of row.vsZero.tests)t.reduction=t.key==='002'?0:-.09
  }
  const changes=Array.from({length:4},()=>[0,.09,.09,0,0,0,0])
  const gate={eligible:true,measured,gates,changes,observationOnly:true,rockFailures:continuationRockFailures(measured,arms)}
  assert.equal(gate.rockFailures.length,4)
  verifyContinuation(gate,arms,true)
  assert.throws(()=>verifyContinuation(gate,arms))
  assert.throws(()=>verifyContinuation({...gate,rockFailures:[]},arms,true))
  for(const key of keys)assert.throws(()=>verifyContinuation({...gate,gates:{...gates,[key]:false}},arms,true))
  for(const [k,v] of [[0,.05],[2,NaN],[3,.02],[4,.02],[5,.02],[6,.02]]){
    const copy=structuredClone(gate)
    copy.changes[0][k]=v
    assert.throws(()=>verifyContinuation(copy,arms,true))
  }
})

test('1644-D binds simultaneous reservations and enforces supervisor deadlines',async()=>{
  const {pairedAllocation,chargedUpdates}=await import('../lib/ai-painter-independence.mjs')
  const {supervisedWindow,supervisedDeadline}=await import('../lib/ai-painter-b09-native-fit.mjs')
  const rev='WORLD-BASELINE-001/M02/1644-D',m=2**20
  const measurement={logical:4096*m,physical:1922357912,retained:1005615092,calibrationBytes:640*m}
  for(const run of ['independence-164-timing-v1','independence-164-v9']){
    const limit=pairedAllocation(measurement,run,rev)
    assert.equal(limit.isolation,4096*m)
    assert.equal(limit.shared,6456*m)
    assert.equal(limit.calibration,640*m)
    for(const patch of [{physical:4096*m+1},{calibrationBytes:640*m-1},{retained:969*m}]){
      assert.throws(()=>pairedAllocation({...measurement,...patch},run,rev))
    }
  }
  const end=new Date(9000).toISOString(),plan=supervisedWindow()
  assert.deepEqual(supervisedDeadline(plan,end,3000),{request:7500,jobStop:8000,escalate:8750,confirm:9000})
  assert.throws(()=>supervisedDeadline(plan,end,7500))
  assert.throws(()=>supervisedDeadline({...plan,stopReserveMs:0},end,3000))
  const held=chargedUpdates({D:3,G:2,unknown:['first/F/13-G']},6)
  assert.deepEqual(held.accounted,{D:3,G:3})
  assert.deepEqual(held.held,{D:0,G:1})
  assert.equal(held.locked,true)
  assert.deepEqual(chargedUpdates({D:3,G:2,unknown:[]},6,true).held,{D:3,G:4})
  assert.deepEqual(chargedUpdates({D:4,G:3,unknown:[]},6).accounted,{D:4,G:3})
})

test('1646-E requires the paired token, login, restricted set, and the original machine principal',async()=>{
  const {verifyPairedOutputToken,validateOutputExit}=await import('../lib/ai-painter-paired-output.mjs')
  const {checkPairedReader}=await import('../lib/ai-painter-independence.mjs')
  const user='S-1-5-21-1-2-3-4',logon='S-1-5-5-1-2'
  const release={workerPrincipal:user,controllerLogon:logon,workerIntegrity:'S-1-16-4096'}
  const token={user,logon,integrity:release.workerIntegrity,adminEnabled:false,
    restricted:[user,logon,'S-1-5-12','S-1-5-33','S-1-1-0'].sort()}
  verifyPairedOutputToken(token,{user,logon})
  checkPairedReader(release,token)
  for(const mutation of [{user:'other'},{logon:'other'},{adminEnabled:true},{integrity:'S-1-16-8192'},{restricted:[]}]){
    assert.throws(()=>verifyPairedOutputToken({...token,...mutation},{user,logon}))
    assert.throws(()=>checkPairedReader(release,{...token,...mutation}))
  }
  assert.throws(()=>verifyPairedOutputToken({...token,restricted:[user,logon]},{user,logon}))
  const ready={ownerClosed:true,liveOwnerCleanupConfirmed:true,cleanupConfirmed:true,
    guardReleaseConfirmed:true,proof:{activeProcessesAfterCleanup:0,exitCode:0}}
  for(const field of ['ownerClosed','liveOwnerCleanupConfirmed','cleanupConfirmed','guardReleaseConfirmed']){
    assert.throws(()=>validateOutputExit({...ready,[field]:false}),/unconfirmed/)
  }
  assert.throws(()=>validateOutputExit({...ready,firstStop:{code:'stop'}}),/unconfirmed/)
  assert.throws(()=>validateOutputExit({...ready,proof:{...ready.proof,activeProcessesAfterCleanup:1}}),/unconfirmed/)
})

test('1646-E reservations block competing starts and cannot certify or refund incomplete updates',async t=>{
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const {pairedAttemptState,studyStatus,chargedUpdates}=await import('../lib/ai-painter-independence.mjs')
  const dir=fs.mkdtempSync(join(tmpdir(),'paired-output-'))
  const write=name=>fs.writeFileSync(join(dir,name),'{}',{flag:'wx'})
  const names=['reservation.json','reservation-failed.json','first/dispatch-intent.json',
    '_incoming-test/first/F/11-D-intent.json']
  t.after(()=>{
    for(const file of names)if(fs.existsSync(join(dir,file)))fs.unlinkSync(join(dir,file))
    for(const folder of ['_incoming-test/first/F','_incoming-test/first','_incoming-test','first','']){
      if(fs.existsSync(join(dir,folder)))fs.rmdirSync(join(dir,folder))
    }
  })
  write(names[0])
  write(names[1])
  const reservation=studyStatus(dir,['F','J'],13,12)
  assert(!reservation.mayPrepare&&!reservation.consumed&&!reservation.gpuClaimed)
  assert.equal(pairedAttemptState(dir,'test',{},'previous'),'unresolved')
  fs.mkdirSync(join(dir,'first'))
  fs.mkdirSync(join(dir,'_incoming-test/first/F'),{recursive:true})
  write(names[2])
  write(names[3])
  const interrupted=studyStatus(dir,['F','J'],13,12)
  assert.equal(interrupted.phases.first,'unknown')
  assert.equal(pairedAttemptState(dir,'test',{},'previous'),'locked')
  const charge=chargedUpdates(interrupted.updates,6,true)
  assert(charge.locked)
  assert.deepEqual(charge.held,{D:6,G:6})
  assert.deepEqual(charge.confirmed,{D:0,G:0})
})

test('1648-F corroborates creation order, rejects uncertain PID or live Job owner',async()=>{
  const {verifyProbeStage,verifyStopped}=await import('../lib/ai-painter-paired-maintenance.mjs')
  const src=fs.readFileSync('scripts/windows/ai-painter-owned-worker-owner.cs','utf8')
    .replace('Check(CreateProcess(executable,','Check(StartRestricted(executable,')
  const sid='if(logon==null)throw new InvalidOperationException("missing logon SID"); Check(CreateProcessAsUser('
  const msg='System.InvalidOperationException: missing logon SID\nEndpointCpuOwnedJob.StartRestricted('
  assert.equal(verifyProbeStage(src,sid,msg).workerCreated,false)
  assert.throws(()=>verifyProbeStage(src,'Check(CreateProcessAsUser('+sid,msg))
  assert.throws(()=>verifyProbeStage(src,sid,'access denied'))
  const boot={MachineIdentitySha256:'fixture',OsBootUtc:'start',BootEventRecordId:1,BootEventUtc:'event'}
  const history={boot,owner:{pid:7,executable:'owner.exe'},original:{runnerPid:9}}
  const host={...boot,BootEventId:12,BootProvider:'Microsoft-Windows-Kernel-General',ProcessQueryComplete:true,Processes:[{Pid:12}]}
  const seen={processes:[7,9].map(pid=>({pid,status:'no_process',win32:87}))}
  assert(verifyStopped(host,seen,history))
  assert.throws(()=>verifyStopped({...host,Processes:[{Pid:7}]},seen,history))
  assert.throws(()=>verifyStopped({...host,BootEventRecordId:2},seen,history))
  assert.throws(()=>verifyStopped({...host,ProcessQueryComplete:false},seen,history))
  seen.processes[0].win32=5
  assert.throws(()=>verifyStopped(host,seen,history))
})

test('1648-F accepts ordered live update receipts and refuses mixed arms and premature publication',async()=>{
  const {stageChannel}=await import('../lib/ai-painter-paired-output.mjs')
  const output=[]
  const write=(key,value)=>output.push([key,value])
  const ref=path=>({path,sha256:'a'.repeat(64)})
  const b={runId:'independence-164-v9',segments:[10,87]}
  const ticket={phase:'last',runId:b.runId,control:{request:Date.now()+5000}}
  const channel=stageChannel({b,ticket,dir:'unit-only',write,ref})
  const send=(key,step=21,pid=123,arm='F')=>channel.record('U:'+JSON.stringify({pid,arm,key,step,proof:'a'.repeat(64)}),123)
  assert.throws(()=>send('D',11))
  assert.throws(()=>send('G'))
  assert.throws(()=>send('D',21,321))
  assert.throws(()=>send('D',21,123,'B'))
  send('D')
  assert.throws(()=>send('D'))
  assert.throws(()=>send('G',21,123,'J'))
  send('G')
  assert.throws(()=>channel.record('P:'+JSON.stringify({pid:123,arm:'F',phase:'last',manifest:'b'.repeat(64)}),123))
  assert.deepEqual(output.map(x=>x[0]),['unit-only/last/F/applied-21-D.json','unit-only/last/F/applied-21-G.json'])
  await assert.rejects(channel.settled(),/missing paired checkpoint/)
})

test('1650-G preserves zero-width clock failures and counts distinct missing optimizer updates',async()=>{
  const {timingReplayRequirement}=await import('../lib/ai-painter-independence.mjs')
  const row={name:'adamwD',arm:'F',pair:12,startNs:'500',endNs:'500'}
  const rows=[row,{...row,name:'snapshotD'},{...row,arm:'J',pair:11},{...row,arm:'J'},
    {...row,name:'adamwG',endNs:'501'}]
  const result=timingReplayRequirement(rows,{D:2,G:2})
  assert.equal(result.missing.length,4)
  assert.deepEqual(result.minimum,{D:3,G:0})
  assert(result.insufficient)
  assert.throws(()=>timingReplayRequirement(rows,{D:-1,G:2}))
})

test('1650-G bounds charged attempts, protects F/J and separates engineering spending',async()=>{
  const {recoveryCharge}=await import('../lib/ai-painter-independence.mjs')
  const input={runId:'independence-164-timing-v1',kind:'timing_recovery',updates:6,
    spent:{packages:7,engineering:0,cpuMs:1233579,gpuJobs:8,outerMs:4383217,D:120,G:120},
    reserved:{cpuMs:0,gpuJobs:0,outerMs:0,D:194,G:194},previouslyAdmitted:false,attemptSpend:{F:{D:0,G:0},J:{D:0,G:0}}}
  assert.deepEqual(recoveryCharge(input),{packages:1,engineering:0,timingUses:0,ordinaryUses:0})
  for(const key of ['D','G','cpuMs','gpuJobs','outerMs']){
    assert.throws(()=>recoveryCharge({...input,spent:{...input.spent,[key]:1e8}}))
  }
  const retry={...input,kind:'engineering',previouslyAdmitted:true,spent:{...input.spent,engineering:4,packages:12}}
  assert.equal(recoveryCharge(retry).engineering,1)
  assert.throws(()=>recoveryCharge({...retry,kind:'ordinary'}))
  assert.throws(()=>recoveryCharge({...retry,reserved:{...input.reserved,G:0}}))
  const normal={...input,kind:'ordinary',runId:'independence-164-v9',updates:194,
    reserved:{...input.reserved,D:0,G:0},spent:{...input.spent,packages:8,D:126,G:126,gpuJobs:10}}
  assert.equal(recoveryCharge(normal).ordinaryUses,1)
  assert.throws(()=>recoveryCharge({...normal,updates:196}))
  assert.throws(()=>recoveryCharge({...normal,attemptSpend:{...input.attemptSpend,F:{D:1,G:0}}}))
})

test('1650-G CPU permit cannot admit GPU and retry reads one signed receipt',async t=>{
  const {generateKeyPairSync}=await import('node:crypto')
  const {pairedAdmissionReceipt}=await import('../lib/ai-painter-b09-native-fit.mjs')
  const {tmpdir}=await import('node:os')
  const here=fs.mkdtempSync(tmpdir()+'/paired-permit-')
  t.after(()=>fs.rmSync(here,{recursive:true,force:true}))
  const {publicKey,privateKey}=generateKeyPairSync('ed25519')
  const runId='independence-164-timing-v1',executionId=runId+'-g'+'a'.repeat(32)
  const body={scope:'WORLD-BASELINE-001/M02/1650-G/cpu',fixture:false,runId,executionId,slot:'measurement',
    stage:'cpu_only',gpu:false,updates:0,parent:'02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c',
    previous:'e'.repeat(64),program:'d'.repeat(64),policy:'b'.repeat(64)}
  const name=here+'/prepare-'+executionId+'.json',accepted=here+'/accepted-'+executionId+'.json'
  const issue=(f,b)=>pairedAdmissionReceipt(f,b,publicKey,privateKey)
  const a=issue(name,body)
  assert.throws(()=>issue(name,{...body,gpu:true}))
  assert.throws(()=>issue(accepted,body))
  assert(!fs.existsSync(accepted))
  const admit={...body,scope:'WORLD-BASELINE-001/M02/1634-B',stage:'admitted',gpu:true,updates:6,preparationPermit:a}
  const receipt=issue(accepted,admit)
  assert.deepEqual(issue(accepted,admit),receipt)
  assert.throws(()=>issue(accepted,{...admit,policy:'f'.repeat(64)}))
})

test('1660-H settles prior charges once, protects ordinary holds and only grants the shortfall',async()=>{
  const {pairedBalances,timingIncrement,encodedPeak}=await import('../lib/ai-painter-independence.mjs')
  const used={D:124,G:123,cpuMs:1648665}
  const held={D:194,G:194,cpuMs:300000}
  const total={D:320,G:320,cpuMs:3000000}
  const balances=pairedBalances(used,{},held,total)
  const need={D:6,G:6}
  assert.equal(balances.cpuMs.free,1051335)
  const next=timingIncrement(balances,need)
  assert.deepEqual(next,{increment:{D:4,G:3},ceiling:{D:324,G:323}})
  assert.deepEqual(timingIncrement(pairedBalances(used,{},held,next.ceiling),need).increment,{D:0,G:0})
  assert.throws(()=>timingIncrement(pairedBalances(used,{D:1},held,total),need))
  assert.throws(()=>timingIncrement(balances,{D:7,G:6}))
  assert.throws(()=>pairedBalances(used,{D:3},held,total))
  const peak=encodedPeak({frame:20709376,checkpoint:33554432,trace:8260064,other:6291456,records:25165824})
  assert.equal(peak,472546336)
  assert(peak+155411902<=640*1048576)
  assert(peak+200000000>640*1048576)
})

test('1661-I requests the residual once, never charges own reservation twice',async()=>{
  const {resourceDelta}=await import('../lib/ai-painter-independence.mjs')
  const limit={cpuMs:3000000,gpuJobs:20,outerMs:18000000}
  const used={cpuMs:1648665,gpuJobs:9,outerMs:4733753}
  const need={cpuMs:300000,gpuJobs:2,outerMs:1800000}
  assert.deepEqual(Object.values(resourceDelta(limit,used,{},need,need)).map(x=>x.add),[0,0,0])
  const result=resourceDelta(limit,used,{gpuJobs:1},{},{...need,gpuJobs:13})
  assert.equal(result.gpuJobs.add,3)
  assert.equal(resourceDelta({...limit,gpuJobs:23},used,{gpuJobs:1},{},{...need,gpuJobs:13}).gpuJobs.add,0)
})

test('1661-I limits a sealed timing prefix to the remaining two updates and one device stage',async()=>{
  const {encodedPeak,timingPrefix,pairedContinuation}=await import('../lib/ai-painter-independence.mjs')
  const sizes={frame:20709376,checkpoint:33554432,trace:8260064,other:6291456,records:25165824}
  assert.equal(encodedPeak(sizes,true),320434500)
  assert(encodedPeak(sizes,true)<encodedPeak(sizes))
  assert.throws(()=>timingPrefix({scope:'wrong'}))
  const audit={continuation:{expandedMs:8863,gapMs:807},times:[{},{ms:300000}],cpuAllocationMs:{review:22000,closing:16000}}
  assert.throws(()=>pairedContinuation(audit,298654,30))
  assert(pairedContinuation(audit,298654,30,true).eligible)
  assert(!pairedContinuation(audit,298654,950,true).eligible)
})

test('1661-I covers the full remaining inherited depth without recharging a consumed hold',async()=>{
  const {ordinaryEnvelope,resourceDelta}=await import('../lib/ai-painter-independence.mjs')
  const stages=[8,9,...Array(10).fill(8)]
  const demand=ordinaryEnvelope(stages,0)
  assert.deepEqual(demand,{cpuMs:1800000,outerMs:10800000,gpuJobs:12})
  assert.deepEqual(ordinaryEnvelope(stages.slice(2),17),{cpuMs:1500000,outerMs:9000000,gpuJobs:10})
  assert.throws(()=>ordinaryEnvelope(stages,1))
  const need=resourceDelta({cpuMs:3000000,outerMs:18000000,gpuJobs:20},{cpuMs:2321071,outerMs:5415059,gpuJobs:12},{},{},demand)
  assert.deepEqual([need.cpuMs.add,need.gpuJobs.add,need.outerMs.add],[1121071,4,0])
})

test('1661-I retains earlier storage on re-entry and detects CUDA cache overrun',async()=>{
  const {remainingWindowStorage,enforceCacheLimit}=await import('../lib/ai-painter-independence.mjs')
  const sizes={frame:20709376,checkpoint:33554432,trace:8260064,other:6291456,records:25165824}
  assert.equal(remainingWindowStorage(sizes,278208840,570425344).shortfall,180329832)
  assert.equal(remainingWindowStorage(sizes,123478328,570425344).shortfall,25599320)
  const bytes=16*1048576
  assert.equal(enforceCacheLimit(bytes),bytes)
  assert.throws(()=>enforceCacheLimit(bytes+1),/CUDA cache exceeded/)
})

test('1661-I resumes the committed ordinary depth and accounts remaining windows only',async()=>{
  const {ordinaryRemainder}=await import('../lib/ai-painter-independence.mjs')
  const runId='independence-164-v9',actual={locked:false,uncertain:[]}
  const spent={cpuMs:2573155,gpuJobs:14,outerMs:6912044}
  const limits={cpuMs:4121071,gpuJobs:24,outerMs:18000000}
  const reserve=Object.fromEntries(Object.entries(spent).map(([k,used])=>[k,{used,held:0,reserved:0}]))
  const remaining={ordinaryUses:0,F:80,J:80}
  const updates={D:34,G:34,unknown:[]}
  const account={runId,limits,depth:{F:17,J:17},next:Array(10).fill(8),cleanup:true,updates,
    arms:['F','J'].map(arm=>({arm,depth:17})),charge:{spent,reserve,actual,remaining}}
  const end={runId,updates,charge:actual,executionState:'completed',cleanup:true,byArm:{F:{end:27},J:{end:27}}}
  const progress=ordinaryRemainder(account,end)
  assert.deepEqual(progress.remaining,{F:80,J:80})
  assert.deepEqual(Object.values(progress.resources).map(x=>x.demand),[1500000,10,9000000])
  assert.deepEqual(Object.values(progress.resources).map(x=>x.add),[0,0,0])
  assert.equal(ordinaryRemainder({...account,limits:{...limits,gpuJobs:23}},end).resources.gpuJobs.add,1)
  for(const override of [{runId:'independence-164-timing-v1'},{cleanup:false},{depth:{F:17,J:16}},
    {next:Array(12).fill(8)},{arms:[account.arms[0],account.arms[0]]},{charge:{...account.charge,actual:{locked:true,uncertain:[]}}}]){
    assert.throws(()=>ordinaryRemainder({...account,...override},end))
  }
  assert.throws(()=>ordinaryRemainder(account,{...end,byArm:{F:{end:27},J:{end:12}}}))
})

test('1673-K allocates shared durable storage once and enforces the exact execution contract',async()=>{
  const {remainingStorageDemand,storageDelta,pairedAllocation,continuousShape,pairedClockSchedule}=await import('../lib/ai-painter-independence.mjs')
  const unit=2**20,run='independence-164-v9'
  const current={learning:2176,records:48,shared:8088,maximum:8192,isolation:4096,calibration:640,engineeringTemporary:80,confirmation:128}
  const depth=17,steps=Array(10).fill(8)
  const demand=remainingStorageDemand({frame:20709376,checkpoint:32*unit,trace:8260064,records:48*unit,other:6*unit},278208840,steps,depth)
  assert.equal(demand.perArm,500*unit)
  assert.equal(demand.windows,5)
  assert.equal(demand.stageCopy,58591712)
  assert.equal(demand.withoutRecords,1860002424)
  const need={withoutRecords:demand.withoutRecords,history:1013531310,records:36*unit,isolation:4096*unit,
    calibration:640*unit,engineeringTemporary:80*unit,confirmation:128*unit}
  const charge=storageDelta(current,need)
  assert.deepEqual(charge.next,current)
  const expanded={...need,withoutRecords:2400*unit+1,records:49*unit+1}
  const value=storageDelta(current,expanded)
  assert.equal(value.next.records,50)
  assert.equal(value.next.learning,2451)
  assert.equal(value.next.maximum,value.next.shared)
  assert(value.next.shared>8192)
  assert.equal(value.next.engineeringTemporary,80)
  assert.deepEqual(storageDelta(value.next,expanded).next,value.next)
  assert.throws(()=>storageDelta(current,{...need,history:null}))
  const extension={scope:'WORLD-BASELINE-001/M02/1673-K',authority:'7d69ded65b47aa2dc2ae51393fdf3595dd021d6cbf5ddf9f8d241a25cb4d1c8a',current,need:expanded}
  const meter={logical:need.isolation,physical:4209618608,calibrationBytes:need.calibration,retained:need.history,extension}
  const rev='WORLD-BASELINE-001/M02/1644-D'
  assert.equal(pairedAllocation(meter,run,rev).package,2451*unit)
  assert.equal(pairedAllocation(meter,'independence-164-timing-v1',rev).package,640*unit)
  assert.throws(()=>pairedAllocation({...meter,physical:need.isolation+1},run,rev))
  assert.throws(()=>pairedAllocation({...meter,extension:{...extension,authority:'stale'}},run,rev))
  assert.deepEqual(continuousShape([8,8],depth).observations,[10,28,35,43])
  assert.deepEqual(continuousShape([8,8],81).stops,[99,107])
  assert.throws(()=>continuousShape([8,8],82))
  assert.equal(pairedClockSchedule('last',run,[8,8],depth)[0].pair,35)
})

test('1673-K signed reservation is atomic, idempotent and read back before using the same request',async t=>{
  const {generateKeyPairSync}=await import('node:crypto')
  const {commitSignedBudget,resourceDelta,storageDelta}=await import('../lib/ai-painter-independence.mjs')
  const path=await import('node:path'),os=await import('node:os')
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'budget-'))
  const files=['refused','version'].map(n=>path.join(root,n+'.json'))
  t.after(()=>{for(const f of files)if(fs.existsSync(f))fs.unlinkSync(f);fs.rmdirSync(root)})
  const {publicKey,privateKey}=generateKeyPairSync('ed25519'),keys={publicKey,privateKey:()=>privateKey}
  const unit=2**20,current={learning:2176,records:48,shared:8088,maximum:8192,isolation:4096,calibration:640,engineeringTemporary:80,confirmation:128}
  const need={withoutRecords:2350*unit,records:48*unit+1,history:1013531310,isolation:4096*unit,calibration:640*unit,
    engineeringTemporary:80*unit,confirmation:128*unit}
  const request={id:'fixture-study',storage:storageDelta(current,need),
    time:resourceDelta({cpuMs:3000,gpuJobs:2,outerMs:8000},{cpuMs:2800,gpuJobs:1,outerMs:7300},{cpuMs:1},{gpuJobs:1},
      {cpuMs:350,gpuJobs:2,outerMs:900})}
  assert.equal(request.time.cpuMs.add,151)
  assert.equal(request.time.gpuJobs.add,2)
  assert.throws(()=>commitSignedBudget(files[0],request,keys,()=>assert.fail('no room')))
  assert(!fs.existsSync(files[0]))
  let winner,conflict
  try{
    commitSignedBudget(files[1],{...request,id:'stale'},keys,()=>{
      winner=commitSignedBudget(files[1],request,keys,n=>assert(n<65536))
    })
  }catch(error){conflict=error.current}
  assert.deepEqual(conflict,winner)
  assert(winner)
  const same=commitSignedBudget(files[1],request,keys,()=>assert.fail('already committed'))
  assert.deepEqual(same,winner)
  const bound=JSON.parse(fs.readFileSync(same.path)).body
  assert.equal(bound.id,request.id)
  assert.equal(bound.storage.next.learning,2399)
  assert.deepEqual(storageDelta(bound.storage.next,need).next,bound.storage.next)
  assert.throws(()=>commitSignedBudget(files[1],{...bound,id:'previous'},keys,()=>{}))
  assert.deepEqual(JSON.parse(fs.readFileSync(same.path)).body,bound)
})

test('1673-K verify registry event and file reference by their actual schemas',async t=>{
  const {verifyCompletedTerminal,fileDigest}=await import('../lib/ai-painter-b09-native-fit.mjs')
  const path=await import('node:path'),os=await import('node:os')
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'terminal-'))
  const file=path.join(root,'terminal.json')
  t.after(()=>{fs.unlinkSync(file);fs.rmdirSync(root)})
  fs.writeFileSync(file,JSON.stringify({executionState:'completed',cleanup:true}))
  const pin={path:file,sha256:fileDigest(file),bytes:fs.statSync(file).size}
  const event={path:file,sha256:pin.sha256,status:'completed'}
  assert(verifyCompletedTerminal(event,pin).cleanup)
  for(const bad of [{status:'failed_closed'},{path:'another'},{sha256:'0'.repeat(64)}]){
    assert.throws(()=>verifyCompletedTerminal({...event,...bad},pin))
  }
  assert.throws(()=>verifyCompletedTerminal(event,{...pin,bytes:pin.bytes+1}))
  fs.writeFileSync(file,JSON.stringify({executionState:'completed',cleanup:false}))
  const sha256=fileDigest(file)
  assert.throws(()=>verifyCompletedTerminal({...event,sha256},{...pin,sha256,bytes:fs.statSync(file).size}))
})

test('1673-K reconcile only confirmed empty Job and zero intents on each resumed arm',async()=>{
  const {reconcileUnstartedWindow,chargedUpdates}=await import('../lib/ai-painter-independence.mjs')
  const updates={D:0,G:0,unknown:[]},b={budget:32,recovery:{window:{depth:17}}}
  const closed={runId:'independence-164-v9',executionState:'failed_closed',updates,charge:chargedUpdates(updates,32,true),
    dispatch:{first:'unknown',last:'not_dispatched','review-first':'not_dispatched','review-last':'not_dispatched'}}
  const proof={ownerPid:1,rootPid:2,exitCode:1,killOnJobClose:true,assignedBeforeResume:true,activeProcessesAfterCleanup:0,bindingBase64:'fixture'}
  const owner={ownerClosed:true,liveOwnerCleanupConfirmed:true,cleanupConfirmed:true,cleanupState:'confirmed_empty_job',
    guardReleaseConfirmed:true,guard:{state:'released_after_confirmed_cleanup'},proof,updateObserved:false,
    initialization:{...proof,jobCreated:true,childCreated:true,assigned:true}}
  const counts={D:27,G:27},start={startDepth:27,confirmed:{D:0,G:0},depth:counts,intents:{D:0,G:0},unknown:[]}
  const calls={entrance:{D:3,G:27,native:34}},failure={phase:'first',message:'native_stage0_formal/inconsistent parent',
    counts,completedInMemory:counts,updates:{F:start,J:start},callsByArm:{F:calls,J:calls}}
  assert.deepEqual(reconcileUnstartedWindow(b,closed,owner,failure),chargedUpdates(updates,32,false))
  for(const changed of [{guardReleaseConfirmed:false},{proof:{...proof,activeProcessesAfterCleanup:1}},{updateObserved:true}]){
    assert.throws(()=>reconcileUnstartedWindow(b,closed,{...owner,...changed},failure))
  }
  assert.throws(()=>reconcileUnstartedWindow(b,closed,owner,{...failure,updates:{F:start,J:{...start,intents:{D:1,G:0}}}}))
  assert.throws(()=>reconcileUnstartedWindow(b,closed,owner,{...failure,message:'numeric'}))
})

test('1673-K only verified uncommitted steps can increase the ordinary envelope',async()=>{
  const {repairAllowance}=await import('../lib/ai-painter-independence.mjs')
  const depth={F:41,J:41},limit={D:324,G:324},spent={D:220,G:219},lost={D:8,G:8}
  const value=repairAllowance(limit,spent,{},depth,lost)
  assert.deepEqual(value,{change:{D:8,G:7},ceiling:{D:332,G:331}})
  assert.deepEqual(repairAllowance(value.ceiling,spent,{},depth,lost).change,{D:0,G:0})
  assert.throws(()=>repairAllowance(limit,spent,{G:1},depth,lost))
  assert.throws(()=>repairAllowance(limit,spent,{},depth,{D:7,G:7}))
})

test('1673-K a sealed handoff is measured again including the controller copy',async t=>{
  const {directoryBytes}=await import('../lib/ai-painter-independence.mjs')
  const os=await import('node:os'),p=await import('node:path')
  const root=fs.mkdtempSync(p.join(os.tmpdir(),'meter-'))
  const src=p.join(root,'_incoming-'+'a'.repeat(36),'last','F')
  const dst=p.join(root,'last','F')
  fs.mkdirSync(src,{recursive:true});fs.mkdirSync(dst,{recursive:true})
  const a=p.join(src,'research.pt.z'),b=p.join(dst,'research.pt.z')
  fs.writeFileSync(a,'snapshot')
  fs.writeFileSync(b,'snapshot')
  const real=fs.lstatSync
  t.after(()=>{fs.lstatSync=real;fs.rmSync(root,{recursive:true,force:true})})
  let called=false
  fs.lstatSync=(file,...args)=>{
    if(p.resolve(file)===a&&!called){called=true;fs.unlinkSync(a)}
    return real(file,...args)
  }
  assert.equal(directoryBytes(root),8)
  assert(called)
  fs.writeFileSync(a,'snapshot')
  fs.lstatSync=(file,...args)=>{
    if(p.resolve(file)===a)throw Object.assign(new Error('permanent access failure'),{code:'EPERM',path:file})
    return real(file,...args)
  }
  assert.throws(()=>directoryBytes(root),/permanent access/)
})
