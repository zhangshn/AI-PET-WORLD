// Legacy progress response, log, heartbeat, GPU, quality and cache regressions.
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { emptySummary, load, stateFixture } from './helpers/training-process-fixture.mjs'

test('future runtime heartbeat is unavailable instead of a fresh zero-age observation',async()=>{
  const now=Date.parse('2026-11-11T00:00:00Z')
  class Clock extends Date { static now(){return now} }
  const heartbeat={schemaVersion:'ai-painter-runtime-heartbeat-v1',heartbeatId:'private',timestampUtc:new Date(now+1).toISOString(),timestampLocal:'private-original',timezone:'Asia/Shanghai',status:'training',activeTaskId:null,activeAction:null,activeModelRole:null,activeStep:null,activeScript:null,pid:1,controllerPid:1,childPid:null,lastOutputRef:null,source:'training_controller'}
  const {state}=stateFixture({clock:Clock,fsOperations:{readFile:async()=>JSON.stringify(heartbeat)}})
  const future=await state.readTrainingRuntimeStatus()
  assert.equal(future.statusSource,'future_runtime_heartbeat');assert.equal(future.status,'blocked')
  assert.equal(future.stale,true);assert.equal(future.ageMs,null);assert.deepEqual(future.heartbeat,heartbeat)
  for(const age of [0,1,120000,120001]){
    heartbeat.timestampUtc=new Date(now-age).toISOString()
    const result=await state.readTrainingRuntimeStatus()
    assert.equal(result.ageMs,age);assert.equal(result.stale,age>120000)
    assert.equal(result.statusSource,age>120000?'stale_runtime_heartbeat':'runtime_heartbeat')
  }
  const {route}=progressFixture({control:{status:'running',action:'private'},runtimeStatus:future})
  const result=await route.GET(progressRequest('summary'))
  assert.equal(result.control.status,'blocked');assert.equal(result.control.statusSource,'future_runtime_heartbeat')
})

test('training log zero and invalid line limits do not read or expose the full file',async()=>{
  let reads=0
  const {state}=stateFixture({fsOperations:{readFile:async()=>{reads++;return 'first\nsecond\n'}}})
  assert.deepEqual(await state.readTrainingLogTail(0),[])
  assert.equal(reads,0)
  for(const limit of [-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,'2',null]){
    await assert.rejects(state.readTrainingLogTail(limit),RangeError)
  }
  assert.equal(reads,0)
})

test('training log empty files have no rows and positive/default limits preserve tail order',async()=>{
  for(const text of ['', '\n', '\r\n', '  \n']){
    const {state}=stateFixture({fsOperations:{readFile:async()=>text}})
    assert.deepEqual(await state.readTrainingLogTail(),[])
  }
  const lines=Array.from({length:100},(_,i)=>'line-'+i)
  const {state}=stateFixture({fsOperations:{readFile:async()=>lines.join('\r\n')+'\r\n'}})
  assert.deepEqual(await state.readTrainingLogTail(),lines.slice(20))
  assert.deepEqual(await state.readTrainingLogTail(2),lines.slice(98))
  assert.deepEqual(await state.readTrainingLogTail(Number.MAX_SAFE_INTEGER),lines)
})

test('training log observations distinguish readable empty, missing, failed and unrequested logs',async()=>{
  const missing=stateFixture()
  assert.deepEqual(await missing.state.readTrainingLogObservation(),{lines:[],status:'not_recorded',errorCode:null})
  for(const text of ['', 'one\ntwo\n']){
    const {state}=stateFixture({fsOperations:{readFile:async()=>text}})
    const result=await state.readTrainingLogObservation(1)
    assert.deepEqual(result,{lines:text?['two']:[],status:'available',errorCode:null})
  }
  for(const code of ['EACCES','EIO','EISDIR',undefined]){
    const {state}=stateFixture({fsOperations:{readFile:async()=>{throw Object.assign(Error('private path and secret'),{code})}}})
    const result=await state.readTrainingLogObservation()
    assert.deepEqual(result,{lines:[],status:'unreadable',errorCode:'training_log_read_failed'})
    assert.equal(JSON.stringify(result).includes('secret'),false)
    assert.deepEqual(await state.readTrainingLogTail(),[])
  }
  const zero=stateFixture({fsOperations:{readFile:async()=>{throw Error('must not read')}}})
  assert.deepEqual(await zero.state.readTrainingLogObservation(0),{lines:[],status:'not_requested',errorCode:null})
  for(const limit of [-1,NaN,1.1,'2'])await assert.rejects(zero.state.readTrainingLogObservation(limit),RangeError)
})

function progressFixture({
  observation={lines:[],status:'unreadable',errorCode:'training_log_read_failed'},
  control={status:'idle',action:null},
  runtimeStatus={heartbeat:null,status:'idle',statusSource:'missing_heartbeat'},
  gpuResponses=[],
  controlReader=null,
  clock=Date,
}={}) {
  let logReads=0,controlReads=0
  const modules=new Map()
  const missing=async()=>{throw Object.assign(Error('private absent'),{code:'ENOENT'})}
  const resolve=id=>{
    if(/^@\/server\/ai-painter-training-progress-legacy(?:-readers|-projection)?$/.test(id)){
      if(!modules.has(id))modules.set(id,load(id.replace('@/','src/')+'.ts',resolve,clock))
      return modules.get(id)
    }
    if(id==='node:path')return path
    if(id==='node:os')return os
    if(id==='@/server/ai-painter-training-progress-projection')return {}
    if(id==='@/server/ai-painter-training-hardware')return load('src/server/ai-painter-training-hardware.ts',resolve)
    if(id==='node:fs/promises')return {readFile:missing,readdir:missing,stat:missing}
    if(id==='node:util')return {promisify:()=>async()=>gpuResponses.length?{stdout:gpuResponses.shift()}:missing()}
    if(id==='node:child_process')return {execFile:()=>{throw Error('native process forbidden')}}
    if(id.endsWith('runtime-working-directory.mjs'))return {runtimeWorkingDirectory:()=>path.resolve('private-progress-fixture')}
    if(id==='next/server')return {NextResponse:{json:value=>value}}
    if(id==='@/server/ai-painter-resource-usage')return {readResourceUsageLedger:async()=>({privateMarker:'resource-preserved'})}
    if(id==='@/server/ai-painter-training-quality-gate')return {buildTrainingQualityGateReport:()=>{throw Error('no quality source')}}
    if(id==='@/world/world-visual-painter')return {buildVisualUnitV0Status:()=>({privateMarker:'visual-preserved'})}
    if(id==='@/server/ai-painter-training-state')return {
      readTrainingControlState:async()=>{controlReads++;return controlReader?controlReader():control},
      readTrainingLogObservation:async()=>{logReads++;return observation},
      readTrainingLogTail:async()=>[],
      readTrainingProcessLedger:async()=>({summary:emptySummary,events:[],updatedAt:null}),
      readTrainingRuntimeStatus:async()=>runtimeStatus,
    }
    throw Error('unexpected dependency '+id)
  }
  const route=load('src/app/api/ai-painter/training-progress/route.ts',resolve,clock)
  return {route,get logReads(){return logReads},get controlReads(){return controlReads}}
}

test('full training progress preserves other observations when logs are unreadable',async()=>{
  const fixture=progressFixture(),{route}=fixture
  const result=await route.GET({nextUrl:new URL('http://private/api/ai-painter/training-progress')})
  assert.equal(fixture.logReads,1)
  assert.deepEqual(result.logs,[])
  assert.deepEqual(result.logObservation,{status:'unreadable',errorCode:'training_log_read_failed'})
  assert.equal(result.resourceUsage.privateMarker,'resource-preserved')
  assert.equal(result.visualUnitV0.privateMarker,'visual-preserved')
  const summary=await route.GET({nextUrl:new URL('http://private/api/ai-painter/training-progress?view=summary')})
  assert.equal(fixture.logReads,1)
  assert.equal('logs' in summary,false)
  assert.equal('logObservation' in summary,false)
})

const progressRequest=view=>({nextUrl:new URL('http://private/api/ai-painter/training-progress'+(view==='summary'?'?view=summary':''))})

const busyGpu=()=>['Private GPU, 24000, 22000, 98, 80, 1.2','888, other-python.exe, 22000']

function legacyQualityProjection(){
  return load('src/server/ai-painter-training-progress-legacy-projection.ts',id=>{throw Error('pure projection dependency '+id)})
}

test('legacy quality derives missing and invalid summary fields from actual rows',()=>{
  const {selectBestTrainingQualityCandidate:select}=legacyQualityProjection()
  const rows=[{status:'passed_for_next_training',score:1},{status:'review_candidate',score:.5},{status:'rejected_training_candidate',score:0}]
  for(const value of [undefined,null,'9',true,{},NaN,Infinity,-Infinity]){
    const summary=Object.fromEntries(['rowCount','passedForNextTraining','reviewCandidate','rejectedTrainingCandidate','averageScore'].map(key=>[key,value]))
    const result=select([{stage:'private',title:'private',latest:{summary,rows}}]).summary
    assert.deepEqual(result,{rowCount:3,passedForNextTraining:1,reviewCandidate:1,rejectedTrainingCandidate:1,averageScore:.5,bestScore:0,worstScore:0})
  }
})

test('legacy quality preserves explicit finite zero instead of replacing it with row values',()=>{
  const {selectBestTrainingQualityCandidate:select}=legacyQualityProjection()
  const summary={rowCount:0,passedForNextTraining:0,reviewCandidate:0,rejectedTrainingCandidate:0,averageScore:0,bestScore:0,worstScore:0}
  const result=select([{stage:'private',title:'private',latest:{summary,rows:[{status:'passed_for_next_training',score:1}]}}])
  assert.deepEqual(result.summary,summary)
})

test('legacy quality falls back per field and keeps supplied finite aggregates',()=>{
  const {selectBestTrainingQualityCandidate:select}=legacyQualityProjection()
  const result=select([{stage:'private',title:'private',latest:{summary:{rowCount:99,passedForNextTraining:0,averageScore:.75},rows:[{status:'review_candidate',score:1},{status:'rejected_training_candidate',score:0}]}}])
  assert.deepEqual(result.summary,{rowCount:99,passedForNextTraining:0,reviewCandidate:1,rejectedTrainingCandidate:1,averageScore:.75,bestScore:0,worstScore:0})
})

test('legacy quality ranking uses row scores and preserves the existing tie-break order',()=>{
  const {selectBestTrainingQualityCandidate:select}=legacyQualityProjection()
  const candidate=(stage,latest)=>({stage,title:stage,latest})
  assert.equal(select([candidate('lower',{rows:[{score:.1}]}),candidate('higher',{rows:[{score:.8}]})]).stage,'higher')
  for(const [first,second] of [
    [{averageScore:.5,rowCount:2,passedForNextTraining:1},{averageScore:.5,rowCount:2,passedForNextTraining:2}],
    [{averageScore:.5,rowCount:2,passedForNextTraining:1,rejectedTrainingCandidate:1},{averageScore:.5,rowCount:2,passedForNextTraining:1,rejectedTrainingCandidate:0}],
    [{averageScore:.5,rowCount:2,passedForNextTraining:1,rejectedTrainingCandidate:0},{averageScore:.5,rowCount:4,passedForNextTraining:2,rejectedTrainingCandidate:0}],
  ])assert.equal(select([candidate('first',{summary:first}),candidate('second',{summary:second})]).stage,'second')
  assert.equal(select([candidate('first',{rows:[{score:.5}]}),candidate('second',{rows:[{score:.5}]})]).stage,'first')
})

test('legacy quality keeps empty-input compatibility and filters non-record rows',()=>{
  const {selectBestTrainingQualityCandidate:select}=legacyQualityProjection()
  assert.equal(select([]),null);assert.equal(select([{stage:'empty',title:'empty',latest:null}]),null)
  const empty=select([{stage:'empty',title:'empty',latest:{rows:[null,1,'private',[]]}}]).summary
  assert.equal(empty.rowCount,0);assert.equal(empty.averageScore,0)
  const partial=select([{stage:'partial',title:'partial',latest:{rows:[null,{score:1},[],{score:'bad'},{}]}}]).summary
  assert.equal(partial.rowCount,3);assert.equal(partial.averageScore,1/3)
})

test('legacy quality projection leaves source records and candidate order unchanged',()=>{
  const {selectBestTrainingQualityCandidate:select}=legacyQualityProjection()
  const candidates=[{stage:'lower',title:'lower',latest:{rows:[{score:.1}]}},{stage:'higher',title:'higher',latest:{rows:[{score:.8}]}}]
  const before=structuredClone(candidates),result=select(candidates)
  assert.deepEqual(candidates,before);assert.equal(result.latest,candidates[1].latest)
})

test('legacy progress coalesces concurrent reads and keeps full/summary caches separate',async()=>{
  let now=Date.parse('2026-11-24T00:00:00Z')
  class Clock extends Date {constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}
  const fixture=progressFixture({clock:Clock}),request=()=>fixture.route.GET(progressRequest('summary'))
  const [first,second]=await Promise.all([request(),request()])
  assert.equal(first,second);assert.equal(fixture.controlReads,1);assert.equal(fixture.logReads,0)
  now+=2999;assert.equal(await request(),first);assert.equal(fixture.controlReads,1)
  now++;const next=await request();assert.notEqual(next,first);assert.equal(fixture.controlReads,2)
  const [full,again]=await Promise.all([fixture.route.GET(progressRequest('full')),fixture.route.GET(progressRequest('full'))])
  assert.equal(full,again);assert.notEqual(full,next);assert.equal(fixture.controlReads,3);assert.equal(fixture.logReads,1)
  assert.equal(await request(),next);assert.equal(fixture.controlReads,3)
})

for(const view of ['summary','full'])test(`legacy ${view} cache shares failure and retries after rejection`,async()=>{
  const failure=Object.freeze(new Error('private control failure'))
  let rejectRead
  const pending=new Promise((_,reject)=>{rejectRead=reject})
  let fail=true
  const fixture=progressFixture({controlReader:()=>fail?pending:{status:'idle',action:null}})
  const requests=[fixture.route.GET(progressRequest(view)),fixture.route.GET(progressRequest(view))]
  const settled=Promise.allSettled(requests)
  rejectRead(failure)
  for(const result of await settled){assert.equal(result.status,'rejected');assert.equal(result.reason,failure)}
  assert.equal(fixture.controlReads,1)
  fail=false;const retried=await fixture.route.GET(progressRequest(view))
  assert.equal(retried.control.status,'idle');assert.equal(fixture.controlReads,2)
  assert.equal(await fixture.route.GET(progressRequest(view)),retried);assert.equal(fixture.controlReads,2)
})

test('legacy GPU observation distinguishes unreadable from zero and reuses detailed observer',async()=>{
  const missing=await progressFixture().route.GET(progressRequest('summary'))
  for(const field of ['memoryTotalMiB','memoryUsedMiB','utilizationPercent','temperatureCelsius','activeComputeProcessCount','computeProcesses','gpuBusy'])assert.equal(missing.system[field],null,field)
  assert.deepEqual(missing.system.observationIssues,['gpu_query_failed'])
  const zero=await progressFixture({gpuResponses:['Private GPU, 24000, 0, 0, 0, 1.2','']}).route.GET(progressRequest('summary'))
  for(const field of ['memoryUsedMiB','utilizationPercent','temperatureCelsius','activeComputeProcessCount'])assert.equal(zero.system[field],0,field)
  assert.deepEqual(zero.system.computeProcesses,[]);assert.equal(zero.system.gpuBusy,false)
  const busy=await progressFixture({gpuResponses:busyGpu()}).route.GET(progressRequest('summary'))
  assert.equal(busy.system.activeComputeProcessCount,1)
  assert.deepEqual(busy.system.computeProcesses,[{pid:888,processName:'other-python.exe',usedMemoryMiB:22000}])
  const partial=await progressFixture({gpuResponses:['Private GPU, 24000, 0, N/A, 0, 1.2','']}).route.GET(progressRequest('summary'))
  assert.equal(partial.system.gpuBusy,null)
})

test('legacy training progress does not turn unrelated GPU activity into training',async()=>{
  for(const view of ['summary','full']){
    const {route}=progressFixture({gpuResponses:busyGpu()})
    const result=await route.GET(progressRequest(view))
    assert.equal(result.system.gpuBusy,true)
    assert.equal(result.control.status,'idle')
    assert.equal(result.control.liveDetected,false)
  }
})

test('legacy running records without matched fresh heartbeat remain explicitly unverified',async()=>{
  for(const view of ['summary','full'])for(const gpuResponses of [[],busyGpu()]){
    const {route}=progressFixture({control:{status:'running',action:'private',currentStep:'prior stage'},gpuResponses})
    const result=await route.GET(progressRequest(view))
    assert.equal(result.control.status,'unknown')
    assert.equal(result.control.controlFileStatus,'running')
    assert.equal(result.control.liveDetected,false)
    assert.equal(result.control.statusSource,'unverified_training_control')
    if(view==='full')assert.equal(result.training.status,'unknown')
  }
})

test('legacy training projection preserves corruption, recovery and terminal observations',async()=>{
  const runtimeStatus={heartbeat:{activeStep:'old training'},status:'training',statusSource:'runtime_heartbeat',stale:false}
  for(const status of ['corrupted_state','recovery_required','completed','failed']){
    const {route}=progressFixture({control:{status,action:'private'},runtimeStatus,gpuResponses:busyGpu()})
    const result=await route.GET(progressRequest('full'))
    assert.equal(result.control.status,['completed','failed'].includes(status)?status:'blocked')
    assert.equal(result.control.controlFileStatus,status)
    assert.equal(result.control.liveDetected,false)
    assert.equal(result.training.status,result.control.status)
  }
})

test('legacy active heartbeat must match control identity and start time',async()=>{
  const control={status:'running',action:'private',controllerPid:1234,childPid:5678,startedAt:'2026-11-11T00:00:00Z'}
  const heartbeat={activeAction:'private',controllerPid:1234,childPid:5678,timestampUtc:'2026-11-11T00:00:01Z',activeStep:'current stage'}
  const runtimeStatus={heartbeat,status:'training',statusSource:'runtime_heartbeat',stale:false}
  const good=progressFixture({control,runtimeStatus})
  const result=await good.route.GET(progressRequest('summary'))
  assert.equal(result.control.status,'running');assert.equal(result.control.liveDetected,true)
  for(const changed of [{activeAction:'other'},{controllerPid:9876},{childPid:9999},{timestampUtc:'2026-11-10T23:59:59Z'}]){
    const {route}=progressFixture({control,runtimeStatus:{...runtimeStatus,heartbeat:{...heartbeat,...changed}}})
    assert.equal((await route.GET(progressRequest('summary'))).control.status,'unknown')
  }
  for(const altered of [{...runtimeStatus,stale:true},{...runtimeStatus,status:'completed_round'}]){
    const {route}=progressFixture({control,runtimeStatus:altered})
    assert.equal((await route.GET(progressRequest('summary'))).control.status,'unknown')
  }
})

test('training control state validates supplied process identities while keeping absent/null compatibility',async()=>{
  const valid={status:'running',action:'private',currentStep:'private',startedAt:null,finishedAt:null,error:null}
  for(const field of ['controllerPid','childPid']){
    for(const pid of [undefined,null,1,2147483647]){
      const value={...valid,[field]:pid},{state}=stateFixture({fsOperations:{readFile:async()=>JSON.stringify(value)}})
      assert.equal((await state.readTrainingControlState()).status,'running')
    }
    for(const pid of [0,-1,1.5,'1234',2147483648]){
      const {state}=stateFixture({fsOperations:{readFile:async()=>JSON.stringify({...valid,[field]:pid})}})
      assert.equal((await state.readTrainingControlState()).status,'corrupted_state')
    }
  }
})

test('training heartbeat rejects invalid process identities instead of presenting them as valid observations',async()=>{
  const valid={schemaVersion:'ai-painter-runtime-heartbeat-v1',heartbeatId:'private-heartbeat',timestampUtc:'2026-11-11T00:00:00Z',timestampLocal:'2026-11-11T08:00:00+08:00',timezone:'Asia/Shanghai',status:'training',activeTaskId:null,activeAction:null,activeModelRole:null,activeStep:null,activeScript:null,pid:1234,controllerPid:1234,childPid:null,lastOutputRef:null,source:'training_controller'}
  const good=stateFixture({fsOperations:{readFile:async()=>JSON.stringify(valid)}})
  assert.deepEqual(await good.state.readTrainingRuntimeHeartbeat(),valid)
  for(const field of ['pid','controllerPid','childPid'])for(const pid of [0,-1,1.5,'1234',2147483648]){
    const {state}=stateFixture({fsOperations:{readFile:async()=>JSON.stringify({...valid,[field]:pid})}})
    const result=await state.readTrainingRuntimeStatus()
    assert.equal(result.statusSource,'corrupted_runtime_heartbeat');assert.equal(result.heartbeat,null)
  }
})
