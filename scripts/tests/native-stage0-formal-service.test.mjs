import assert from 'node:assert/strict'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {nativeStage0ServiceCommand as command,nativeStage0ServiceLimits as budget,nativeStage0CardStream,
  verifyStage0Commit,verifySegmentTimings,confirmCardReceipt,nativeStage0EntryFailure,waitForStage0EntryMemory} from '../lib/native-stage0-formal-service.mjs'
import {bind,json,read,safe,sha} from '../lib/world-initialized-evolution.mjs'

const prep='.runtime/ai-painter/controller-repair-reviews/native-stage0-formal-training-229-20261103/service'
const fixture=prep+'/cpu-fixture'

test('Stage0 commit must name the exact current seal before handoff or retirement',()=>{
  const receipt={path:'segments/02/seal.json',sha256:'7'.repeat(64),bytes:100}
  const event={runId:'r',phase:'train',eventId:'committed-02',segment:2,endPair:48,receipt}
  const check=patch=>verifyStage0Commit({...event,...patch},'r','train',2,receipt)
  check({})
  check({atUtc:'2026-12-18T01:02:03Z'})
  for(const patch of [{receipt:null},{receipt:{...receipt,sha256:'1'.repeat(64)}},
    {receipt:{...receipt,path:'segments/01/seal.json'}},{receipt:{...receipt,bytes:99}},
    {phase:'cpu'},{runId:'other'},{segment:1},{eventId:'committed-01'},{endPair:47}])
    assert.throws(()=>check(patch))
})
test('Stage0 timings count the bounded worker path once and reject missing phases',()=>{
  const intervals={prepare:1,load:2,updates:8,save:3,verify:2,observe:0,finish:4}
  const clock={clock:'monotonic_ns',totalNs:20,intervals}
  verifySegmentTimings(clock,1)
  for(const patch of [{totalNs:19},{clock:'utc'},{intervals:{...intervals,load:-1}},
    {intervals:{...intervals,save:undefined}},{intervals:{...intervals,updates:0,prepare:9}}])
    assert.throws(()=>verifySegmentTimings({...clock,...patch},1))
  assert.throws(()=>verifySegmentTimings(clock,1e-9))
})
test('registered segment and total budgets are separate, and normal commands reject path/authority injection',async()=>{
  assert.equal(budget.segmentSeconds*1000,840000);assert.equal(budget.totalSeconds,32400)
  assert.equal(budget.segmentPairs*budget.segments,1152);assert.equal(budget.failureReserveBytes,64*1024**2)
  await assert.rejects(command('--unknown'));await assert.rejects(command('--status','another-world'))
  const state=await command('--status');assert.equal(state.runId,'stage0-native-256-formal-229');assert.equal(state.source,'local_native_stage0_service')
})
test('one local detached rehearsal independently authenticates both original Jobs and releases previous scratch only after newer checkpoint',async t=>{
  if(!fs.existsSync(safe(fixture+'/terminal.json')))return t.skip('requires original completed bounded rehearsal')
  const state=await command('--cpu-status')
  assert.equal(state.status,'cpu_rehearsal_completed');assert.equal(state.sealedPairs,0);assert.equal(state.sealedSegments,2)
  assert.deepEqual(state.counts,{generator:0,discriminator:0});assert.equal(state.rehearsalPositions,48)
  const a=json(fixture+'/segments/01/seal.json'),b=json(fixture+'/segments/02/seal.json')
  assert.equal(a.previousSealSha256,null);assert.equal(b.previousSealSha256,bind(fixture+'/segments/01/seal.json').sha256)
  assert.notEqual(a.guardIdentity,b.guardIdentity);assert.notEqual(a.workerPid,b.workerPid)
  const first=json(a.ticket.path),second=json(b.ticket.path)
  assert.equal(first.ownerRunnerPid,second.ownerRunnerPid);assert.equal(first.runDeadlineUtc,second.runDeadlineUtc)
  assert.deepEqual(second.previous.checkpoint,a.checkpoint);assert.deepEqual(second.previous.receipt,bind(fixture+'/segments/01/seal.json'))
  assert(!fs.existsSync(safe(a.checkpoint.path)));assert.deepEqual(json(fixture+'/segments/01/reaped.json').replacement,b.checkpoint)
  assert.equal(bind(b.checkpoint.path).sha256,b.checkpoint.sha256)
  assert.equal(json(a.result.path).optimizerUpdates,0);assert.equal(json(b.result.path).modelForwards,0)
  const other=JSON.parse(execFileSync(process.execPath,['scripts/run-native-stage0-formal-training.mjs','--cpu-status'],{encoding:'utf8',windowsHide:true}))
  assert.deepEqual(other.lastSegmentTicket,second);assert.equal(other.terminal.status,'cpu_rehearsal_completed')
})

test('source successor adopts only the two registered RGB changes and preserves all V11 gates',async()=>{
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v12.json')
  const freeze=json(policy.frozenCorrection.path),prior=json(freeze.priorPolicy.path)
  assert.equal(policy.runId,'stage0-native-256-support-structure-v12')
  assert.equal(prior.runId,'stage0-native-256-support-structure-v11')
  assert.equal(policy.automaticRetries,0)
  assert.equal(policy.privateCheckpointsInherited,false)
  for(const key of ['seed','initialState','budget','objective','dataRoles','review','trainingNumerics','finalReadback'])
    assert.deepEqual(policy[key],prior[key])
  const old=json(prior.sourceOperands.path),next=json(policy.sourceOperands.path)
  assert.equal(next.inputs.length,48)
  const changed=[]
  for(const [i,row] of next.inputs.entries()){
    const base=old.inputs[i]
    if(base.id===row.id)assert.deepEqual(row,base)
    else{
      assert.deepEqual(row.pack,base.pack)
      assert.notEqual(row.input.image,base.input.image)
      assert.deepEqual(row.input,{...base.input,image:row.input.image})
      changed.push(row.id)
    }
  }
  assert.deepEqual(changed,['mvp64-slot148-red-earth-20261214','mvp64-slot188-dry-transition-20261214'])
  assert.equal(policy.validationMembership.sha256,prior.validationMembership.sha256)
  const state=await command('--candidate',policy.runId,'--status')
  assert.equal(state.runId,policy.runId)
  await assert.rejects(command('--candidate',policy.runId,'--status',prior.runId))
  await assert.rejects(command('--candidate',policy.runId,'--heartbeat-continuation','--preflight'))
})

test('core balance reuses the original support term with fresh corrected inputs and no V10 credit',async()=>{
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v11.json')
  const frozen=json(policy.frozenCorrection.path),prior=json(frozen.priorPolicy.path)
  assert.equal(policy.runId,'stage0-native-256-support-structure-v11')
  assert.equal(prior.runId,'stage0-native-256-support-structure-v10')
  assert.equal(prior.objective.objectSupportStructureWeight,1)
  assert.deepEqual(policy.objective,{...prior.objective,objectSupportStructureWeight:0.1})
  for(const key of ['workerTelemetry','initialState','seed','origin','budget','review','trainingNumerics','sourceRelease',
    'sourceOperands','trainMembership','validationMembership','dataRoles','finalReadback'])
    assert.deepEqual(policy[key],prior[key])
  assert.equal(policy.automaticRetries,0)
  assert.equal(policy.privateCheckpointsInherited,false)
  assert.equal((await command('--candidate',policy.runId,'--status')).runId,policy.runId)
  await assert.rejects(command('--candidate',policy.runId,'--heartbeat-continuation','--preflight'))
})

test('owned telemetry is a fresh Stage0 identity tied to the stopped run, not a resume',async()=>{
  const id='stage0-native-256-support-structure-v10'
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v10.json')
  const prior=json(policy.workerTelemetry.policy.path)
  assert.equal(policy.runId,id)
  assert.equal(policy.workerTelemetry.mode,'owned_phase_driver_stream')
  for(const key of ['seed','budget','objective','telemetry','trainingNumerics','sourceRelease','trainMembership',
    'validationMembership','sourceOperands','initialState','origin','dataRoles','review'])
    assert.deepEqual(policy[key],prior[key])
  assert.equal(policy.automaticRetries,0)
  assert.equal(policy.privateCheckpointsInherited,false)
  assert.equal((await command('--candidate',id,'--status')).runId,id)
  await assert.rejects(command('--candidate',id,'--heartbeat-continuation','--preflight'))
})

test('corrected Stage0 covers all train positions and preserves every holdout without continuation credit',async()=>{
  const id='stage0-native-256-support-structure-v9'
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v9.json')
  const prior=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v8.json')
  const checked=b=>{assert.equal(bind(b.path).sha256,b.sha256);return json(b.path)}
  for(const k of ['seed','objective','initialState','trainingNumerics','budget','dataRoles','automaticRetries'])
    assert.deepEqual(policy[k],prior[k])
  assert.equal(policy.privateCheckpointsInherited,prior.privateCheckpointsInherited)
  assert.equal(policy.sourceRelease.sha256,'db31cac1ac7a88b916ce32fa68ffb0036ea61fd17d8524d4f67bba34ac0ae0a0')
  const release=checked(policy.sourceRelease),old=checked(prior.sourceRelease)
  const rows=checked(release.sourceIndex).samples,before=checked(old.sourceIndex).samples
  assert.equal(rows.length,64)
  const changes=rows.filter((row,i)=>row.sampleId!==before[i].sampleId)
  assert.deepEqual(changes.map(r=>r.capacitySlotId),[146,147,149,163].map(n=>'v7-capacity-slot-'+n))
  for(const [i,row] of rows.entries()){
    if(!changes.includes(row)){assert.deepEqual(row,before[i]);continue}
    assert.equal(row.split,'train');assert.equal(row.parentSampleId,before[i].sampleId)
    assert.deepEqual(row.conditionPack,before[i].conditionPack)
  }
  for(const role of ['validation','challenge','regression'])
    assert.deepEqual(checked(release.splits[role]),checked(old.splits[role]))
  const source=checked(policy.sourceOperands)
  assert.deepEqual(source.historicalTrainOrder,checked(policy.trainMembership).sampleIds)
  assert.deepEqual(source.inputs.map(x=>x.id),source.gateOrder)
  assert.equal(new Set(source.gateOrder).size,48)
  assert.deepEqual([...source.gateOrder].sort(),[...source.historicalTrainOrder].sort())
  assert.equal(source.parentCheckpoint,null)
  assert.equal((await command('--candidate',id,'--status')).runId,id)
  await assert.rejects(command('--candidate',id,'--heartbeat-continuation','--preflight'))
})

test('successor dispatch accepts only its exact candidate and bounded actions',async()=>{
  await assert.rejects(command('--candidate','stage0-native-256-formal-229','--preflight'),/unregistered/)
  await assert.rejects(command('--candidate','stage0-native-256-support-structure-v2','--status','ignored'))
})

test('a retained numerical failure closes repeated qualification, device admission and formal launch',async t=>{
  const id='stage0-native-256-support-structure-v2'
  const root='.runtime/ai-painter/native-stage0-formal-training/'+id
  if(!fs.existsSync(safe(root+'-qualification')))return t.skip('requires retained successor qualification')
  const view=await command('--candidate',id,'--status')
  if(!view.cpu?.numericalFailure)return t.skip('requires an actual retained numerical failure')
  const ticket=view.cpu.ticket,capture=view.cpu.capture
  assert.equal(view.cpu.status,'failed_closed');assert.equal(view.formalTrainingStarted,false)
  for(const action of ['--cpu-qualify','--gpu-qualify','--preflight','--start','--resume'])
    await assert.rejects(command('--candidate',id,action),/CPU qualification failed closed/)
  const again=await command('--candidate',id,'--status')
  assert.deepEqual(again.cpu.ticket,ticket);assert.deepEqual(again.cpu.capture,capture)
  assert(!fs.existsSync(safe(root+'/opening.json')))
})

test('the independently registered single-device diagnostic cannot start or resume training',async()=>{
  const id='stage0-native-256-support-structure-device-diag-v1'
  for(const forbidden of ['--start','--resume','--serve','--cpu-qualify','--stop'])
    await assert.rejects(command('--candidate',id,forbidden),/zero-update diagnostic actions only/)
})

test('the single-device result never supplies same-package training qualifications',async t=>{
  const id='stage0-native-256-support-structure-v3'
  const previous='stage0-native-256-support-structure-device-diag-v1'
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v3.json')
  if(!fs.existsSync(safe(policy.deviceDiagnostic.path)))return t.skip('requires the original captured device result')
  const prior=await command('--candidate',previous,'--status')
  assert.equal(prior.gpu.status,'completed')
  assert.deepEqual(prior.gpu.terminal,policy.deviceDiagnostic)
  const current=await command('--candidate',id,'--status')
  assert.equal(current.runId,id)
  assert.deepEqual(Object.keys(current.qualifications),['cpu','gpu-first24','gpu-last24','pair','restore'])
  await assert.rejects(command('--candidate',id,'--status','ignored'))
  if(Object.values(current.qualifications).some(value=>value!=='completed')){
    await assert.rejects(command('--candidate',id,'--preflight'))
  }else{
    assert.equal((await command('--candidate',id,'--preflight')).sourceCases,48)
  }
})

test('V15 requires fresh admission after quarantine and cannot resume the old segment',async()=>{
  const fresh=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v15.json')
  const closure=fresh.predecessorClosure
  for(const file of Object.values(closure))assert.equal(bind(file.path).sha256,file.sha256)
  const prior=json(closure.policy.path)
  assert.notEqual(fresh.service.realRunRoot,prior.service.realRunRoot)
  const receipt=json(closure.result.path)
  assert.equal(receipt.guardSha256,closure.archive.sha256)
  assert.equal(receipt.trainingQualificationGranted,false)
  assert.equal(receipt.oldExecutionMayReplay,false)
  assert.equal(json(closure.failure.path).sealedPairs,384)
  for(const key of ['objective','budget','seed','initialState','sourceRelease','sourceOperands','validationMembership',
    'trainMembership','trainingNumerics','review','finalReadback','dataRoles'])assert.deepEqual(fresh[key],prior[key])
  assert.equal(fresh.privateCheckpointsInherited,false)
  assert.equal(json(fresh.sourceOperands.path).parentCheckpoint,null)
  const status=await command('--candidate',fresh.runId,'--status')
  assert.equal(status.runId,fresh.runId)
  assert.deepEqual(Object.keys(status.qualifications),['cpu','gpu-first24','gpu-last24','pair','restore'])
  if(Object.values(status.qualifications).some(value=>value!=='completed')){
    await assert.rejects(command('--candidate',fresh.runId,'--preflight'))
    assert.equal(status.sealedPairs,0)
  }
  await assert.rejects(command('--candidate',fresh.runId,'--heartbeat-continuation','--preflight'))
})

test('V18 retains V17 data and limits but never inherits its failed run or admission',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v18.json')
  const change=next.biasCorrection,refs=change.failure,prior=json(refs.policy.path)
  assert.equal(change.taskId,next.runId)
  assert.equal(change.idempotencyKey,refs.terminal.sha256+'/'+next.runId)
  for(const ref of [refs.policy,refs.terminal,refs.event,refs.lastSeal,refs.restore,refs.failure,refs.kernel]){
    assert.equal(sha(read(ref.path,budget.maxArtifactBytes)),ref.sha256)
  }
  const stop=json(refs.terminal.path)
  assert.equal(stop.status,'failed_closed')
  assert.equal(stop.sealedPairs,360)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v17')
  assert.notEqual(next.service.realRunRoot,prior.service.realRunRoot)
  assert.deepEqual(next.programs.filter((row,i)=>row.sha256!==prior.programs[i].sha256),change.changedPrograms)
  assert.deepEqual(next.trainingNumerics.parameters,[1,40,90])
  assert.equal(next.trainingNumerics.callsPerParameter,5)
  for(const key of ['model','initialState','budget','seed','origin','dataRoles','objective','review','trainMembership',
    'sourceOperands','sourceRelease','validationMembership','qualification','finalReadback','automaticRetries','privateCheckpointsInherited'])
    assert.deepEqual(next[key],prior[key])
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  assert.deepEqual(Object.keys(status.qualifications),['cpu','gpu-first24','gpu-last24','pair','restore'])
  if(Object.values(status.qualifications).some(val=>val!=='completed')){
    assert.equal(status.sealedPairs,0)
    await assert.rejects(command('--candidate',next.runId,'--preflight'))
  }
  await assert.rejects(command('--candidate',next.runId,'--heartbeat-continuation','--preflight'))
})

test('V30 verifies worker startup memory estimates without modifying the live resource floor',async()=>{
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v30.json')
  const change=policy.workerEntry,refs=change.failure,prior=json(refs.policy.path)
  const {workerEntryForecast}=await import('../lib/native-stage0-formal-review.mjs')
  for(const k of ['trainingNumerics','pairedConvolution','budget','service','objective','review','automaticRetries']){
    if(k==='service')assert.deepEqual(policy.service.resourceLimits,prior.service.resourceLimits)
    else assert.deepEqual(policy[k],prior[k])
  }
  const forecast=(free,read=json)=>workerEntryForecast(change,{json:read,verified:r=>r},free)
  const floor=13*2**30,expectedDrop=422957056
  assert.equal(forecast(floor).observations.length,3)
  assert.equal(forecast(floor).projectedShortfallBytes,expectedDrop)
  assert.equal(forecast(floor+expectedDrop-1).projectedShortfallBytes,1)
  assert.equal(forecast(floor+expectedDrop).projectedShortfallBytes,0)
  assert.equal(forecast(floor+expectedDrop+1).minimumBytes,floor)
  assert.throws(()=>forecast(NaN))
  assert.throws(()=>forecast(floor,p=>p===refs.startEvent.path?{...json(p),segment:1}:json(p)))
  assert.throws(()=>forecast(floor,p=>p===refs.workerFailure.path?{...json(p),runId:'wrong'}:json(p)))
  assert.throws(()=>forecast(floor,p=>p===change.priorEntries[0].commit.path?json(change.priorEntries[1].commit.path):json(p)))
})

test('V29 verifies paired convolutions against two independent failure positions',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v29.json')
  const refs=next.pairedConvolution.failure,prior=json(refs.policy.path),terminal=json(refs.terminal.path)
  assert.deepEqual([terminal.status,terminal.sealedPairs,terminal.unconfirmedSegment],['failed_closed',552,24])
  for(const k of ['pairedNormalization','clockObservation','telemetry','workerTelemetry','budget',
    'objective','model','initialState','dataRoles','trainMembership','validationMembership','sourceRelease',
    'review','qualification','automaticRetries'])assert.deepEqual(next[k],prior[k])
  assert.deepEqual(next.trainingNumerics,{...prior.trainingNumerics,profile:'stage0_paired_terrain_conv_fp64_v1',pairedTerrainConvs:15})
  const {verifyPairedNormStudy}=await import('../lib/native-stage0-formal-review.mjs')
  const study=json(refs.comparison.path),failure=json(refs.failure.path)
  const verify=read=>verifyPairedNormStudy(refs,failure,{json:read,verified:r=>r},true)
  verify(json)
  for(const source of [study,json(study.prior.path)]){
    const arm=source.arms.at(-1),path=arm.files['result.json'].path
    assert.throws(()=>verify(p=>p===path?{...json(p),formalUpdates:1}:json(p)))
    assert.throws(()=>verify(p=>p===path?{...json(p),position:null}:json(p)))
  }
  const phases=study.arms[1].files['phases.json'].path,wrong=json(phases)
  wrong.tracked.find(row=>row[2]==='conv')[2]='norm'
  assert.throws(()=>verify(p=>p===phases?wrong:json(p)))
  assert.throws(()=>verify(p=>p===refs.comparison.path?{...study,prior:refs.comparison}:json(p)))
})

test('V28 verifies paired normalization with the same failure and unchanged resource and review limits',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v28.json')
  const refs=next.pairedNormalization.failure,prior=json(refs.policy.path),terminal=json(refs.terminal.path)
  assert.deepEqual([terminal.status,terminal.sealedPairs,terminal.unconfirmedSegment],['failed_closed',576,25])
  for(const k of ['clockObservation','telemetry','workerTelemetry','budget','objective','model','initialState',
    'dataRoles','trainMembership','validationMembership','sourceRelease','review','qualification','automaticRetries'])
    assert.deepEqual(next[k],prior[k])
  assert.deepEqual(next.trainingNumerics,{...prior.trainingNumerics,profile:'stage0_paired_silu_norm_fp64_v1',pairedTerrainNorms:16})
  const {verifyPairedNormStudy}=await import('../lib/native-stage0-formal-review.mjs')
  const study=json(refs.comparison.path),failure=json(refs.failure.path)
  const verify=read=>verifyPairedNormStudy(refs,failure,{json:read,verified:r=>r})
  verify(json)
  for(const arm of study.arms){
    const path=arm.files['result.json'].path
    assert.throws(()=>verify(p=>p===path?{...json(p),formalUpdates:1}:json(p)))
    assert.throws(()=>verify(p=>p===path?{...json(p),position:null}:json(p)))
  }
  const phases=study.arms[1].files['phases.json'].path
  assert.throws(()=>verify(p=>p===phases?{...json(p),tracked:json(p).tracked.slice(1)}:json(p)))
  assert.throws(()=>verify(p=>p===refs.comparison.path?{...study,profile:'terrain-chain'}:json(p)))
})

test('V27 verifies the original time change and still rejects stale readings and clock disagreement',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v27.json')
  const refs=next.clockObservation.failure,prior=json(refs.policy.path),terminal=json(refs.terminal.path)
  assert.deepEqual([terminal.status,terminal.sealedPairs,terminal.unconfirmedSegment],['failed_closed',240,11])
  for(const k of ['trainingNumerics','telemetry','workerTelemetry','budget','objective','model','initialState',
    'dataRoles','trainMembership','validationMembership','sourceRelease','review','qualification','automaticRetries'])
    assert.deepEqual(next[k],prior[k])
  const {checkNativeClock}=await import('../lib/native-stage0-formal-service.mjs')
  const {verifyClockStop}=await import('../lib/native-stage0-formal-review.mjs')
  const study=json(refs.timing.path)
  const verify=read=>verifyClockStop(refs,terminal,{json:read,verified:r=>r,safe})
  verify(json)
  assert.throws(()=>verify(p=>p===refs.timing.path?{...study,gapMs:251}:json(p)))
  const at=row=>Date.parse(row[0].replaceAll('/','-').replace(' ','T'))
  const start=at(study.previous),end=at(study.last)
  assert.equal(end-start,4535)
  for(const gap of [-4286,-4000,4000,4286])assert.throws(()=>checkNativeClock(start+gap,start),/deltaMs/)
  for(const gap of [-3999,0,3999])assert.equal(checkNativeClock(start+gap,start).deltaMs,gap)
  let wall=start,elapsed=0
  const stream=nativeStage0CardStream({totalMiB:8151},()=>wall,confirmCardReceipt,()=>elapsed)
  stream.accept(Buffer.from(study.previous.join(', ')+'\n'))
  wall=end;elapsed=241
  assert.throws(()=>stream.accept(Buffer.from(study.last.join(', ')+'\n')),/invalid GPU acquisition time/)
  assert.throws(()=>stream.finish())
  assert.equal((await command('--candidate',next.runId,'--status')).runId,next.runId)
})

test('V26 verifies decoder filter arithmetic against a CPU reference and rejects unsealed promotion',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v26.json')
  const {failure:refs,changedPrograms}=next.decoderFilterCorrection
  const prior=json(refs.policy.path),terminal=json(refs.terminal.path)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v25')
  assert.deepEqual([terminal.status,terminal.sealedPairs,terminal.unconfirmedSegment],['failed_closed',720,31])
  assert.deepEqual(next.service.resourceLimits,prior.service.resourceLimits)
  assert.deepEqual(next.programs.filter((v,i)=>v.sha256!==prior.programs[i].sha256),changedPrograms)
  assert(next.programs.find(p=>p.path==='scripts/lib/native-stage0-formal-service.mjs').bytes<=128*1024)
  for(const key of ['orderedAdjoints','hostAdmission','model','initialState','budget','seed','origin','dataRoles',
    'objective','review','trainMembership','sourceOperands','sourceRelease','validationMembership','qualification',
    'finalReadback','automaticRetries','privateCheckpointsInherited'])assert.deepEqual(next[key],prior[key])
  const {verifyDecoderFilterStudy}=await import('../lib/native-stage0-formal-review.mjs')
  const failure=json(refs.failure.path),study=json(refs.comparison.path)
  const check=load=>verifyDecoderFilterStudy(refs,failure,{json:load,verified:r=>r})
  check(json)
  const target=study.arms[1].files['result.json'].path
  const changed=json(target).tracked.map(t=>({...t,maxRoundedCPU:1}))
  for(const mutation of [{privateG:1},{formalUpdates:1},{actualMatches:false},{originalMatchesNative:false},
    {tracked:changed},{allParameterStats:[]},{critic:[]},{sourceGradient:refs.archive}]){
    assert.throws(()=>check(p=>p===target?{...json(p),...mutation}:json(p)))
  }
  assert.equal((await command('--candidate',next.runId,'--status')).runId,next.runId)
})

test('V25 verifies isolated ordered adjoints and preserves resource, membership and quality gates',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v25.json')
  const {failure:refs,changedPrograms}=next.orderedAdjoints
  const prior=json(refs.policy.path),terminal=json(refs.terminal.path)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v24')
  assert.equal(terminal.status,'failed_closed')
  assert.equal(terminal.sealedPairs,768)
  assert.equal(terminal.unconfirmedSegment,33)
  assert.deepEqual(next.service.resourceLimits,prior.service.resourceLimits)
  assert.deepEqual(next.programs.filter((v,i)=>v.sha256!==prior.programs[i].sha256),changedPrograms)
  assert(next.programs.find(p=>p.path==='scripts/lib/native-stage0-formal-service.mjs').bytes<=128*1024)
  for(const key of ['hostAdmission','model','initialState','budget','seed','origin','dataRoles','objective','review',
    'trainMembership','sourceOperands','sourceRelease','validationMembership','qualification','finalReadback',
    'automaticRetries','privateCheckpointsInherited'])assert.deepEqual(next[key],prior[key])
  const {verifyOrderedStudy}=await import('../lib/native-stage0-formal-review.mjs')
  const failure=json(refs.failure.path),study=json(refs.comparison.path)
  const check=load=>verifyOrderedStudy(refs,failure,{json:load,verified:r=>r})
  check(json)
  for(const field of ['privateG','formalUpdates','tracked','allParameterStats']){
    const target=study.arms.at(-1).sourceEvidence[1].path
    const altered=['tracked','allParameterStats'].includes(field)?[]:1
    assert.throws(()=>check(p=>p===target?{...json(p),[field]:altered}:json(p)))
  }
  assert.equal((await command('--candidate',next.runId,'--status')).runId,next.runId)
})

test('V24 verifies the controlled memory admission and exactly the V23 failure',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v24.json')
  const {failure:refs,changedPrograms}=next.hostAdmission
  for(const path of ['scripts/lib/native-stage0-formal-service.mjs','scripts/run-native-stage0-formal-training.mjs']){
    const reporter=next.programs.find(program=>program.path===path)
    assert(reporter.bytes<=128*1024,'registered reporter exceeds console byte limit')
  }
  const prior=json(refs.policy.path),terminal=json(refs.terminal.path)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v23')
  assert.equal(terminal.status,'failed_closed')
  assert.equal(terminal.sealedPairs,168)
  assert.equal(terminal.unconfirmedSegment,8)
  const failure=json(refs.workerFailure.path),owner=json(refs.ownership.path)
  assert.equal(failure.entryResources.hostFreeBytes,13791027200)
  assert.equal(nativeStage0EntryFailure(failure,json(refs.ticket.path),refs.ticket,owner.receipt,owner.stderr),terminal.reason)
  assert.deepEqual(next.programs.filter((v,i)=>v.sha256!==prior.programs[i].sha256),changedPrograms)
  for(const key of ['trainingNumerics','model','initialState','budget','seed','origin','dataRoles','objective','review',
    'trainMembership','sourceOperands','sourceRelease','validationMembership','qualification','finalReadback','automaticRetries',
    'privateCheckpointsInherited'])assert.deepEqual(next[key],prior[key])
  assert.deepEqual(next.service.resourceLimits,prior.service.resourceLimits)
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  if(Object.values(status.qualifications).some(val=>val!=='completed'))assert.equal(status.sealedPairs,0)
})

test('segment host observation cannot delay a stop, disk rejection or original deadline',async()=>{
  const floor=13*2**30,low=13791027200
  let elapsed=0
  const sample=(options={})=>{
    elapsed=0
    return waitForStage0EntryMemory({issued:0,deadline:840000,stopped:()=>false,wall:()=>elapsed,
      steady:()=>elapsed,free:()=>low,diskFree:()=>2*2**30,sleep:async ms=>{elapsed+=ms},...options})
  }
  assert.deepEqual(await sample({free:()=>elapsed<2000?low:floor}),
    {firstHostFreeBytes:low,lastHostFreeBytes:floor,polls:2,elapsedMs:2000})
  assert.equal((await sample({free:()=>floor})).polls,0)
  assert.equal((await sample({free:()=>10*2**30-1})).polls,0)
  assert.equal((await sample({diskFree:()=>2*2**30-1})).polls,0)
  assert.equal((await sample()).elapsedMs,60000)
  assert.equal((await sample({wall:()=>0})).elapsedMs,60000)
  await assert.rejects(sample({stopped:()=>elapsed>=1000}),/registered stop/)
  await assert.rejects(sample({deadline:1550}),/segment deadline/)
  assert.equal(elapsed,1550)
})

test('V23 verifies the controlled entry observation without inheriting V22 qualification or weights',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v23.json')
  const {failure:refs,changedPrograms}=next.entryObservation
  const prior=json(refs.policy.path),stop=json(refs.terminal.path)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v22')
  assert.equal(stop.status,'failed_closed')
  assert.equal(stop.sealedPairs,288)
  assert.equal(stop.unconfirmedSegment,13)
  assert.deepEqual(next.programs.filter((v,i)=>v.sha256!==prior.programs[i].sha256),changedPrograms)
  for(const key of ['trainingNumerics','model','initialState','budget','seed','origin','dataRoles','objective','review',
    'trainMembership','sourceOperands','sourceRelease','validationMembership','qualification','finalReadback','automaticRetries',
    'privateCheckpointsInherited'])assert.deepEqual(next[key],prior[key])
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  if(Object.values(status.qualifications).some(val=>val!=='completed'))assert.equal(status.sealedPairs,0)
})

test('entry rejection only identifies resource failures with a matching worker, ticket and stderr',()=>{
  const unit=2**30, ticket={runId:'isolated',segment:13,policySha256:'a'.repeat(64)}
  const binding={path:'segments/13/ticket.json',sha256:'b'.repeat(64),bytes:321}
  const receipt={cleanupConfirmed:true,guardReleaseConfirmed:true,proof:{rootPid:182,activeProcessesAfterCleanup:0}}
  for(const reason of ['host','disk','host+disk']){
    const host=13*unit-Number(reason.includes('host')),disk=2*unit-Number(reason.includes('disk'))
    const entryResources={diskFreeBytes:disk,diskMinimumBytes:2*unit,hostFreeBytes:host,hostMinimumBytes:13*unit}
    const detail='native_stage0_formal/entry headroom '+reason+' '+JSON.stringify(entryResources)
    const row={...ticket,ticket:binding,entryResources,pid:182,detail,errorType:'ValueError'}
    const stderr='Traceback\r\nValueError: '+detail+'\r\n'
    const check=(change={},owner=receipt,trace=stderr)=>nativeStage0EntryFailure({...row,...change},ticket,binding,owner,trace)
    const summary=check()
    assert.equal(summary.includes('可用内存低于'),reason.includes('host'))
    assert.equal(summary.includes('可用磁盘低于'),reason.includes('disk'))
    assert(summary.includes(String(host))&&summary.includes(String(disk)))
    for(const change of [{runId:'other'},{segment:14},{pid:181},{policySha256:'c'.repeat(64)},{ticket:null},
      {ticket:{...binding,bytes:322}},{entryResources:{...entryResources,hostMinimumBytes:10*unit}},
      {entryResources:null},{detail:'entry headroom'}])assert.equal(check(change),null)
    assert.equal(check({},null),null)
    assert.equal(check({},{...receipt,cleanupConfirmed:false}),null)
    assert.equal(check({},receipt,'ValueError: native_stage0_formal/entry headroom'),null)
  }
})

test('V22 verifies the controlled weight comparison without inheriting the V21 qualification',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v22.json')
  const {failure:refs,changedPrograms}=next.terrainWeightCorrection
  const prior=json(refs.policy.path),stop=json(refs.terminal.path)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v21')
  assert.equal(stop.status,'failed_closed')
  assert.equal(stop.sealedPairs,480)
  assert.deepEqual(next.trainingNumerics.terrainWeights,[8,12,16,20,24,28,32,36])
  assert.deepEqual(next.programs.filter((v,i)=>v.sha256!==prior.programs[i].sha256),changedPrograms)
  assert.deepEqual(refs.probes.map(p=>p.role),['plain-weight','terrain-weight-reduction'])
  for(const {report} of refs.probes){
    assert.equal(sha(read(report.path,budget.maxArtifactBytes)),report.sha256)
    const r=json(report.path)
    assert(!r.bitExactOriginal&&r.formalUpdates===0&&r.privateG===0)
    assert.deepEqual(r.weightStats.map(row=>row.index),next.trainingNumerics.terrainWeights)
    assert(r.weightStats.every(row=>row.corrected.largestRatio<row.native.largestRatio))
    assert.equal(r.allParameterStats.length,109)
  }
  for(const key of ['model','initialState','budget','seed','origin','dataRoles','objective','review','trainMembership',
    'sourceOperands','sourceRelease','validationMembership','qualification','finalReadback','automaticRetries','privateCheckpointsInherited'])
    assert.deepEqual(next[key],prior[key])
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  if(Object.values(status.qualifications).some(val=>val!=='completed'))assert.equal(status.sealedPairs,0)
})

test('V21 verifies the controlled bias reductions without promoting the failed V20 run',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v21.json')
  const {failure:refs,changedPrograms}=next.terrainBiasCorrection
  const prior=json(refs.policy.path),stop=json(refs.terminal.path)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v20')
  assert.equal(stop.status,'failed_closed')
  assert.equal(stop.sealedPairs,504)
  assert.equal(next.trainingNumerics.terrainConvBiases,15)
  assert.deepEqual(next.programs.filter((v,i)=>v.sha256!==prior.programs[i].sha256),changedPrograms)
  assert.deepEqual(refs.probes.map(p=>p.role),['matched-reductions','bias-operator-change'])
  for(const {report} of refs.probes){
    assert.equal(sha(read(report.path,budget.maxArtifactBytes)),report.sha256)
    const r=json(report.path),bias=r.biasStats.find(row=>row.index===5)
    assert(!r.bitExactOriginal&&r.formalUpdates===0&&r.privateG===0)
    assert(bias.corrected.largestRatio<bias.native.largestRatio)
    assert.equal(r.allParameterStats.length,109)
  }
  for(const key of ['model','initialState','budget','seed','origin','dataRoles','objective','review','trainMembership',
    'sourceOperands','sourceRelease','validationMembership','qualification','finalReadback','automaticRetries','privateCheckpointsInherited'])
    assert.deepEqual(next[key],prior[key])
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  if(Object.values(status.qualifications).some(val=>val!=='completed'))assert.equal(status.sealedPairs,0)
})

test('V20 verifies the controlled input-gradient comparison without inheriting the failed V19 grant',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v20.json')
  const {failure:refs,changedPrograms}=next.terrainInputCorrection
  const prior=json(refs.policy.path),stop=json(refs.terminal.path)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v19')
  assert.equal(stop.status,'failed_closed')
  assert.equal(stop.sealedPairs,408)
  assert.equal(next.trainingNumerics.terrainConvInputs,15)
  assert.equal(next.trainingNumerics.terrainNormInputs,16)
  assert.deepEqual(next.programs.filter((v,i)=>v.sha256!==prior.programs[i].sha256),changedPrograms)
  assert.deepEqual(refs.probes.map(row=>row.role),['control','norm','conv','combined'])
  for(const {role,report} of refs.probes){
    assert.equal(sha(read(report.path,budget.maxArtifactBytes)),report.sha256)
    const r=json(report.path)
    assert.deepEqual(r.sourceGradient,refs.gradient)
    assert.equal(r.formalUpdates,0)
    assert.equal(r.privateG,0)
    assert.equal(r.allParameterStats.length,109)
    assert.equal(r.allParameterStats.every(item=>item.mismatches===0),['conv','combined'].includes(role))
  }
  for(const key of ['model','initialState','budget','seed','origin','dataRoles','objective','review','trainMembership',
    'sourceOperands','sourceRelease','validationMembership','qualification','finalReadback','automaticRetries','privateCheckpointsInherited'])
    assert.deepEqual(next[key],prior[key])
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  if(Object.values(status.qualifications).some(val=>val!=='completed')){
    assert.equal(status.sealedPairs,0)
    await assert.rejects(command('--candidate',next.runId,'--preflight'))
  }
  await assert.rejects(command('--candidate',next.runId,'--heartbeat-continuation','--preflight'))
})

test('V19 requires fresh admission and binds the isolated normalization result to V18',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v19.json')
  const change=next.normCorrection,refs=change.failure,prior=json(refs.policy.path)
  assert.equal(change.taskId,next.runId)
  assert.equal(change.idempotencyKey,refs.terminal.sha256+'/'+next.runId)
  for(const ref of [refs.policy,refs.terminal,refs.failure,refs.observer,refs.probe,refs.owner]){
    assert.equal(sha(read(ref.path,budget.maxArtifactBytes)),ref.sha256)
  }
  const stop=json(refs.terminal.path),study=json(refs.probe.path)
  assert.equal(stop.status,'failed_closed')
  assert.equal(stop.sealedPairs,336)
  assert.equal(prior.runId,'stage0-native-256-support-structure-v18')
  assert.notEqual(next.service.realRunRoot,prior.service.realRunRoot)
  assert.equal(next.trainingNumerics.normInput,study.firstNorm)
  assert.equal(study.native.weight.mismatches,6)
  assert.equal(study.stable.weight.mismatches,0)
  assert.equal(study.stable.bias.mismatches,0)
  assert.deepEqual(next.programs.filter((row,i)=>row.sha256!==prior.programs[i].sha256),change.changedPrograms)
  for(const key of ['model','initialState','budget','seed','origin','dataRoles','objective','review','trainMembership',
    'sourceOperands','sourceRelease','validationMembership','qualification','finalReadback','automaticRetries','privateCheckpointsInherited'])
    assert.deepEqual(next[key],prior[key])
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  if(Object.values(status.qualifications).some(val=>val!=='completed')){
    assert.equal(status.sealedPairs,0)
    await assert.rejects(command('--candidate',next.runId,'--preflight'))
  }
  await assert.rejects(command('--candidate',next.runId,'--heartbeat-continuation','--preflight'))
})

test('V17 is an independent terrain change, with its own initialization, evidence and qualification',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v17.json')
  const change=next.changeCandidate,prior=json(change.priorPolicy.path)
  const closure=json(change.failureCase.path)
  assert.equal(closure.caseOutcome,'inconclusive')
  assert.equal(closure.authorizedModelStarts,0)
  assert.equal(change.idempotencyKey,closure.caseId+'/'+next.runId)
  assert.equal(change.lifecycleStage,'change_candidate')
  for(const ref of [change.priorPolicy,change.failureCase,change.initialization,change.inputAudit,
    change.componentChecks,change.previousPrecisionSource,next.sourceOperands])
    assert.equal(sha(read(ref.path,budget.maxArtifactBytes)),ref.sha256)
  assert.equal(next.model,'terrain_ecology_native_terrain_contrast_v1')
  assert.notEqual(next.model,prior.model)
  assert.notEqual(next.initialState.model.sha256,prior.initialState.model.sha256)
  assert.deepEqual(next.initialState.critic,prior.initialState.critic)
  assert.deepEqual(json(next.sourceOperands.path).inputs,json(prior.sourceOperands.path).inputs)
  assert.deepEqual(json(change.inputAudit.path).program,change.changedPrograms)
  assert.deepEqual(next.programs.filter((row,i)=>row.sha256!==prior.programs[i].sha256),change.changedPrograms)
  for(const key of ['budget','seed','origin','dataRoles','objective','review','trainingNumerics','trainMembership',
    'sourceRelease','validationMembership','qualification','finalReadback','automaticRetries','privateCheckpointsInherited'])
    assert.deepEqual(next[key],prior[key])
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  assert.deepEqual(Object.keys(status.qualifications),['cpu','gpu-first24','gpu-last24','pair','restore'])
  if(Object.values(status.qualifications).some(val=>val!=='completed')){
    assert.equal(status.sealedPairs,0)
    await assert.rejects(command('--candidate',next.runId,'--preflight'))
  }
  await assert.rejects(command('--candidate',next.runId,'--heartbeat-continuation','--preflight'))
})

test('V16 admits only fresh execution after confirmed V15 heartbeat failure and release',async()=>{
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v16.json')
  const correction=next.publicationCorrection, prior=json(correction.policy.path)
  for(const row of Object.values(correction))assert.equal(sha(read(row.path,budget.maxArtifactBytes)),row.sha256)
  assert.notEqual(next.service.realRunRoot,prior.service.realRunRoot)
  assert.equal(json(correction.terminal.path).status,'failed_closed')
  assert.equal(json(correction.ownership.path).receipt.proof.activeProcessesAfterCleanup,0)
  assert.equal(json(correction.pair.path).officialSegmentCommitted,false)
  assert.deepEqual(json(correction.pending.path).completedInMemory,{D:408,G:407})
  assert.equal(json(correction.terminal.path).sealedPairs,384)
  assert.equal(next.privateCheckpointsInherited,false)
  assert.equal(next.automaticRetries,0)
  for(const key of ['budget','seed','origin','initialState','dataRoles','objective','review','trainingNumerics',
    'trainMembership','sourceRelease','validationMembership','sourceOperands','qualification','finalReadback'])
    assert.deepEqual(next[key],prior[key])
  const status=await command('--candidate',next.runId,'--status')
  assert.equal(status.runId,next.runId)
  assert.deepEqual(Object.keys(status.qualifications),['cpu','gpu-first24','gpu-last24','pair','restore'])
  if(Object.values(status.qualifications).some(val=>val!=='completed')){
    assert.equal(status.sealedPairs,0)
    await assert.rejects(command('--candidate',next.runId,'--preflight'))
  }
  await assert.rejects(command('--candidate',next.runId,'--heartbeat-continuation','--preflight'))
})

test('guide successor binds two new RGB inputs and cannot inherit its rejected parent',async()=>{
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v14.json')
  const scope=json(policy.frozenCorrection.path),prior=json(scope.priorPolicy.path)
  const before=json(prior.sourceOperands.path),after=json(policy.sourceOperands.path)
  for(const key of ['budget','model','geometry','seed','initialState','objective','dataRoles',
    'review','trainingNumerics','automaticRetries','privateCheckpointsInherited'])
    assert.deepEqual(policy[key],prior[key])
  assert.equal(json(scope.previousTerminal.path).status,'training_completed_fixed_review_failed')
  assert.equal(json(scope.previousReview.path).qualityPassed,false)
  assert.equal(after.parentCheckpoint,null)
  assert.equal(policy.validationMembership.sha256,prior.validationMembership.sha256)
  const changes=[]
  for(const [i,row] of before.inputs.entries()){
    const next=after.inputs[i]
    if(row.id===next.id)assert.deepEqual(row,next)
    else{
      changes.push([row.id,next.id])
      assert.notEqual(row.input.image,next.input.image)
      assert.deepEqual({...next.input,image:row.input.image},row.input)
    }
  }
  assert.equal(changes.length,2)
  assert.deepEqual(new Map(changes),new Map(scope.replacements))
  const current=await command('--candidate',policy.runId,'--status')
  assert.equal(current.runId,policy.runId)
  await assert.rejects(command('--candidate',policy.runId,'--heartbeat-continuation','--preflight'))
  if(Object.values(current.qualifications).some(value=>value!=='completed'))
    await assert.rejects(command('--candidate',policy.runId,'--preflight'))
})

test('clock successor retains the exact V12 rejection, permits only genuinely fresh samples and binds the same sources',async()=>{
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v13.json')
  const scope=json(policy.frozenCorrection.path),prior=json(scope.priorPolicy.path),failure=json(scope.previous.path)
  for(const key of ['budget','model','geometry','seed','initialState','objective','dataRoles','sourceRelease',
    'sourceOperands','trainMembership','validationMembership','review','trainingNumerics','automaticRetries'])
    assert.deepEqual(policy[key],prior[key])
  assert.equal(scope.intervalMs,250)
  assert.equal(scope.hardExpiryMs,4000)
  assert.equal((await command('--candidate',policy.runId,'--status')).runId,policy.runId)
  await assert.rejects(command('--candidate',policy.runId,'--heartbeat-continuation','--preflight'))
  const lines=fs.readFileSync(safe(failure.card.path),'ascii').trim().split(/\r?\n/)
  const latest=lines.at(-1),previous=lines.at(-2)
  const at=line=>Date.parse(line.split(',')[0].replaceAll('/','-').replace(' ','T'))
  assert.equal(at(latest)-at(previous),4053)
  let elapsed=0,clock=0
  const init=()=>{
    elapsed=0;clock=at(previous)
    const stream=nativeStage0CardStream({totalMiB:8151},()=>clock,confirmCardReceipt,()=>elapsed)
    stream.accept(Buffer.from(previous+'\n'));return stream
  }
  let stream=init()
  elapsed=532;clock=at(latest)
  assert.throws(()=>stream.accept(Buffer.from(latest+'\n')),/invalid GPU acquisition time/)
  assert.throws(()=>stream.check())
  stream=init()
  const shorter=latest.replace('15.977','15.695')
  elapsed=270;clock=at(shorter)+20
  stream.accept(Buffer.from(shorter+'\n'))
  stream.finish()
  elapsed+=4000
  assert.throws(()=>stream.check(),/elapsed/)
  stream=init();elapsed=4000
  assert.throws(()=>stream.accept(Buffer.from(shorter+'\n')))
  stream=init();clock-=1;assert.throws(()=>stream.check(),/regressed/)
  stream=init();elapsed=-1;assert.throws(()=>stream.check(),/elapsed/)
})

test('physical-card readings must stay fresh, ordered, complete and inside the original limits',()=>{
  const id='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
  const initial={totalMiB:8151}
  const base=Date.parse('2026-12-08T03:00:00.000')
  let time=base
  const make=()=>nativeStage0CardStream(initial,()=>time)
  const line=(stamp,used=2100,free=6000,temp='31.50')=>
    Buffer.from('2026/12/08 03:00:'+stamp+', '+id+', 8151, '+used+', '+free+', '+temp+'\r\n')
  const m=make(),good=line('00.000')
  m.accept(good.subarray(0,19));m.accept(good.subarray(19));assert.equal(m.check().usedMiB,2100)
  time+=500;m.accept(line('00.500'));m.finish()
  time+=4000;assert.throws(()=>m.check(),/stale/)
  for(const bad of [line('00.000'),line('04.500',5800,2300),line('04.500',2100,1800),line('04.500',2100,6000,'85'),
      Buffer.from('telemetry unavailable\n')]){
    const reader=make();assert.throws(()=>reader.accept(bad));assert.throws(()=>reader.check())
  }
  const replay=make();replay.accept(line('04.500'));assert.throws(()=>replay.accept(line('04.500')),/invalid GPU acquisition time/)
  const incomplete=make();incomplete.accept(good.subarray(0,9));assert.throws(()=>incomplete.finish(),/incomplete/)
})

test('a driver timestamp rounded one millisecond ahead retains the original four-second deadline',()=>{
  const source='2026/12/08 03:31:25.128, GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd, 8151, 2430, 5482, 53.12\r\n'
  let now=Date.parse('2026-12-08T03:31:25.127')
  const stream=nativeStage0CardStream({totalMiB:8151},()=>now)
  stream.accept(Buffer.from(source))
  assert.equal(stream.check().usedMiB,2430)
  now+=3999;assert.equal(stream.check().freeMiB,5482)
  now+=1;assert.throws(()=>stream.check(),/stale/)
  now=Date.parse('2026-12-08T03:31:25.126')
  const future=nativeStage0CardStream({totalMiB:8151},()=>now)
  assert.throws(()=>future.accept(Buffer.from(source)),/invalid GPU acquisition time/)
})

test('a six-millisecond acquisition lead must become current without extending freshness',()=>{
  const id='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
  const line=t=>Buffer.from('2026/12/08 15:42:'+t+', '+id+', 8151, 2832, 5080, 40.87\n')
  const epoch=t=>Date.parse('2026-12-08T15:42:'+t)
  let wall=epoch('08.526'),pending=[]
  const clock=()=>wall=pending.shift()??wall
  const m=nativeStage0CardStream({totalMiB:8151},clock,confirmCardReceipt)
  m.accept(line('08.526'))
  pending=[epoch('09.036'),epoch('09.042')]
  m.accept(line('09.042'))
  assert.equal(m.check().freeMiB,5080)
  wall=epoch('13.040');assert.equal(m.check().usedMiB,2832)
  wall=epoch('13.041');assert.throws(()=>m.check(),/stale/)
})

test('a frozen or backward clock cannot certify a future sample; physical limits fail immediately',()=>{
  const receipt=1796715729036
  for(const current of [receipt,receipt-1]){
    assert.equal(confirmCardReceipt(receipt+5,receipt,receipt-510,()=>current),receipt)
  }
  const never=()=>assert.fail('must not wait on this input')
  assert.equal(confirmCardReceipt(receipt+100,receipt,receipt-510,never),receipt)
  assert.equal(confirmCardReceipt(receipt+5,receipt,receipt-3999,never),receipt)
  const m=nativeStage0CardStream({totalMiB:8151},()=>receipt,never)
  assert.throws(()=>m.accept(Buffer.from('2026/12/08 15:42:09.042, GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd, 8151, 2832, 5080, 85\n')),/GPU guard/)
})

test('the combined reduction replays both failures and requires its own 48-image qualification',async()=>{
  const id='stage0-native-256-support-structure-v8'
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v8.json')
  const evidence=policy.outputPrecisionEvidence
  const source=policy.programs.find(item=>item.path.endsWith('/native_stage0_output_precision.py'))
  assert.equal(bind(source.path).sha256,bind(evidence.observedImplementation.path).sha256)
  assert.deepEqual(json(evidence.failure.path).completedInMemory,{D:251,G:250})
  assert.equal(json(evidence.restoredSample.path).formalUpdates,0)
  assert.equal(json(evidence.initialSample.path).proof.optimizerUpdates,0)
  const state=await command('--candidate',id,'--status')
  assert.equal(state.runId,id)
  if(Object.values(state.qualifications).some(value=>value!=='completed')){
    await assert.rejects(command('--candidate',id,'--preflight'))
  }
})

test('the Stage0 P40 training profile binds the isolated real sample and requires fresh qualifications',async()=>{
  const id='stage0-native-256-support-structure-v7'
  const policy=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v7.json')
  const entry=policy.programs.find(row=>row.path.endsWith('/native_stage0_p40_precision.py'))
  const next=json('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v17.json')
  const saved=next.changeCandidate.previousPrecisionSource
  const original=fs.readFileSync(safe(saved.path))
  assert.equal(sha(original),entry.sha256)
  assert.equal(saved.sha256,entry.sha256)
  const expected=original.toString('utf8').replace('validate_model_identity(model)',
    "validate_model_identity(model, capability=getattr(model, 'capability_version', None))")
  assert.notEqual(expected,original.toString('utf8'))
  assert.deepEqual(Buffer.from(expected),fs.readFileSync(safe(entry.path)))
  assert.equal(next.programs.find(row=>row.path===entry.path).sha256,bind(entry.path).sha256)
  assert.equal(entry.sha256,policy.precisionEvidence.implementationSha256)
  const proof=json(policy.precisionEvidence.sameSample.path)
  assert.equal(proof.profile,policy.trainingNumerics.profile)
  assert.equal(proof.calls,5)
  assert.equal(proof.proof.optimizerUpdates,0)
  assert.equal(json(policy.precisionEvidence.failureTerminal.path).status,'failed_closed')
  const current=await command('--candidate',id,'--status')
  assert.equal(current.runId,id)
  if(Object.values(current.qualifications).some(status=>status!=='completed')){
    await assert.rejects(command('--candidate',id,'--preflight'))
  }
})
