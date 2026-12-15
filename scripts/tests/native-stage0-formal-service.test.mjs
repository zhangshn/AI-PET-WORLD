import assert from 'node:assert/strict'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {test} from 'node:test'
import {nativeStage0ServiceCommand as command,nativeStage0ServiceLimits as budget,nativeStage0CardStream,confirmCardReceipt} from '../lib/native-stage0-formal-service.mjs'
import {bind,json,safe} from '../lib/world-initialized-evolution.mjs'

const prep='.runtime/ai-painter/controller-repair-reviews/native-stage0-formal-training-229-20261103/service'
const fixture=prep+'/cpu-fixture'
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
  assert.equal(entry.sha256,bind(entry.path).sha256)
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
