import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {id,nativeFit} from '../lib/ai-painter-b09-native-fit.mjs'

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
      const readout=JSON.parse(fs.readFileSync('data/ai-painter/system-governance/ai-painter-independence-164-v8.json'))
      assert.equal(readout.predecessors[path],single.programs.find(row=>row.path===path).sha256)
      assert.equal(digest(bytes),readout.programs.find(row=>row.path===path).sha256)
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

test('dual-scale measured counts require native controls in both processes and stages',async()=>{
  const {checkPreparationReceipt:check,expectedCalls}=await import('../lib/ai-painter-independence.mjs')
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

test('continuation requires the entire set of literal gates, including learning and protection',async()=>{
  const {verifyContinuation}=await import('../lib/ai-painter-independence.mjs')
  const keys='both failure storage jobs time cumulative cpu finite learning neighbors stable state signal cleanup unconsumed active'.split(' ')
  const gates=Object.fromEntries(keys.map(k=>[k,true]))
  const verify=g=>verifyContinuation({gates:g,eligible:true})
  verify(gates)
  for(const key of keys){
    const missing={...gates}
    delete missing[key]
    assert.throws(()=>verify(missing))
    for(const value of [false,1,'true'])assert.throws(()=>verify({...gates,[key]:value}))
  }
  assert.throws(()=>verify({...gates,other:true}))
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

test('successor planning keeps CPU, window, reserve and job boundaries',async()=>{
  const {researchShape,successorOptions,processSuccessors}=await import('../lib/ai-painter-independence.mjs')
  const plan={mode:'paired',segments:[10,10],jobsMs:[765054,650000],peak:192*2**20,
    safety:{F:true,J:true},production:240000,review:20000,closing:20000,evidence:'measured'}
  const remaining={cpuMs:300000,windowMs:1740000,bytes:plan.peak,slots:1,unknown:0}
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
