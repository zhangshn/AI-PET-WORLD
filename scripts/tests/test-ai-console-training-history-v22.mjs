import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import ts from 'typescript'
import vm from 'node:vm'
import { listTrainingCheckpoints, listTrainingHistory, readTrainingRun, readTrainingRunSection, readTrainingArtifact } from '../../src/server/ai-console/training-history-store.mjs'
import { scanHistoryEvidence, readHistoryEvidenceIndex } from '../../src/server/ai-console/training-history-evidence-index.mjs'
const REG = '.runtime/ai-painter/current-execution-registry'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ1kAAAAASUVORK5CYII=', 'base64')
async function put(root, logical, value) {
  const file = path.join(root, logical); await mkdir(path.dirname(file), { recursive: true })
  const bytes = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value))
  await writeFile(file, bytes); return { path: logical, sha256: hash(bytes) }
}
async function fixture(t, count = 2, options = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'history-v22-test-'))
  await mkdir(path.join(root, REG), { recursive: true })
  await mkdir(path.join(root, 'data'), { recursive: true })
  const db = new DatabaseSync(path.join(root, REG, 'registry.sqlite'))
  t.after(async () => { db.close(); await rm(root, { recursive: true, force: true }) })
  db.exec('CREATE TABLE registry_revisions(registry_revision INTEGER,event_sequence INTEGER,transaction_id TEXT,current_sha256 TEXT,task_id TEXT,run_id TEXT); CREATE TABLE registry_transactions(transaction_id TEXT,status TEXT,current_sha256 TEXT)')
  let previous = null, previousTerminal = null; const events = []
  const append = async revision => {
    const runId = `fixture-run-${revision}`, transactionId = `fixture-tx-${revision}`
    const image = await put(root, `.runtime/ai-painter/${runId}/image.png`, options.fakeImage ? Buffer.from('not a png') : png)
    const checkpoint = await put(root, `.runtime/ai-painter/${runId}/checkpoint.pt`, Buffer.from('synthetic-weights-not-executed'))
    const variants = {
      decoder: ['ai-painter-decoder-binding-ab-package-v1', 'ai-painter-decoder-binding-ab-result-v1', 'decoder_binding_ab_0'],
      timestep: ['ai-painter-timestep-ab-package-v1', 'ai-painter-timestep-ab-result-v1', 'timestep_ab_0'],
      rgb: ['ai-painter-rgb-head-adaptation-package-v1', undefined, 'head_experiment_0'],
      learning: ['ai-painter-learning-capacity-experiment-package-v1', undefined, 'experiment_0'],
      ae: ['ai-painter-decoder-reconstruction-experiment-package-v1', undefined, 'experiment_0'],
    }
    const variant = variants[options.variant]
    const pendingStatus = revision === count ? options.pendingStatus : null
    const terminalStatus = pendingStatus ?? (['learning', 'ae'].includes(options.variant) ? 'experiment_completed_not_formal_qualified' : 'completed_not_qualified')
    const request = await put(root, `.runtime/ai-painter/${runId}/request.json`, { schemaVersion: options.badPackageSchema ? 'unknown-package' : variant?.[0] ?? `ai-painter-endpoint-ab-request-${options.requestVersion ?? options.endpointVersion ?? 'v1'}`, identity: runId, experimentIdentity: options.crossRunPackage ? 'another-run' : runId, selectedRows: [{ sampleId: 'train-146', split: 'train', image }] })
    const resultData = { schemaVersion: variant ? variant[1] : `ai-painter-endpoint-ab-result-${options.resultVersion ?? options.endpointVersion ?? 'v1'}`, runId, experimentIdentity: runId, experimentKind: options.variant === 'rgb' ? 'five_rgb_heads_adaptation_frozen_ae_and_velocity_path' : undefined, status: 'completed_not_qualified', executionState: 'completed', request, artifacts: [image, checkpoint], optimizerSteps: 1, rows: [{ sampleId: 'train-146', split: 'train', arm: 'test', seed: 1, image, measurements: { loss: .5 } }], arms: [{ arm: 'test', checkpoint, optimizerSteps: 1 }] }
    const result = await put(root, `.runtime/ai-painter/${runId}/result.json`, resultData)
    const executionPackage = pendingStatus ? await put(root, `.runtime/ai-painter/${runId}/package.json`, {
      schemaVersion: 'ai-painter-autonomous-closed-loop-package-v1', packageIdentity: `package-${runId}`,
      capabilityVersion: 'fixture-capability', outputRoot: `.runtime/ai-painter/${runId}`, inputEvidence: [] }) : null
    const terminalValue = pendingStatus ? { runId, status: terminalStatus, executionState: 'completed',
      completedAction: 'execution_dispatch_record_only_not_training', trainingStarted: false,
      packageId: options.invalidDispatch ? null : `package-${runId}`, capabilityVersion: 'fixture-capability', executionPackage }
      : variant && ['decoder', 'timestep', 'rgb'].includes(options.variant) ? resultData : { schemaVersion: options.unsupported ? 'unsupported-fixture' : variant ? 'ai-painter-learning-capacity-experiment-terminal-v1' : `ai-painter-endpoint-ab-terminal-${options.endpointVersion ?? 'v1'}`, runId, experimentIdentity: runId, status: terminalStatus, executionState: 'completed', workerResult: result, result, formalTrainingQualified: false, formalStageAdvanced: false, checkpointPromotable: false, worldEntryAllowed: false }
    const terminal = await put(root, `.runtime/ai-painter/${runId}/terminal.json`, terminalValue)
    const capsule = await put(root, `.runtime/ai-painter/${runId}/capsule.json`, { schemaVersion: 'ai-painter-local-task-capsule-v1', taskId: runId, integrity: { status: 'verified' }, evidence: [{ ...terminal, sha256Verified: true }, ...(variant ? [{ ...request, kind: variant[2], sha256Verified: true }] : [])] })
    const latest = { ...terminal, runId, status: terminalStatus }
    const current = { schemaVersion: 'ai-painter-current-execution-registry-v1', registryRevision: revision, eventSequence: revision, writerIdentity: 'local_ai_capability_lifecycle_orchestrator', transactionId, taskId: runId, runId, taskCapsule: capsule, terminalEvidence: { ...terminal, status: terminalStatus }, activeExecution: null, latestTrainingTerminal: (options.carryPrevious || pendingStatus) && previousTerminal ? previousTerminal : latest, supersedes: previous, archivedEvidenceNamespaces: [] }
    previousTerminal = latest
    const binding = await put(root, `${REG}/transactions/${transactionId}/current.staged.json`, current)
    await put(root, `${REG}/current.json`, current)
    await put(root, `${REG}/transactions/${transactionId}/transaction.json`, { schemaVersion: 'ai-painter-current-execution-registry-transaction-v1', transactionId, registryRevision: revision, eventSequence: revision, status: 'committed', currentSha256: binding.sha256, previousCurrentSha256: previous?.currentSha256 ?? null })
    db.prepare('INSERT INTO registry_revisions VALUES (?,?,?,?,?,?)').run(revision, revision, transactionId, binding.sha256, runId, runId)
    db.prepare('INSERT INTO registry_transactions VALUES (?,?,?)').run(transactionId, 'committed', binding.sha256)
    events.push({ registryRevision: revision, eventSequence: revision, transactionId, currentSha256: binding.sha256, taskId: runId, runId, previousCurrentSha256: previous?.currentSha256 ?? null })
    await put(root, `${REG}/events.jsonl`, Buffer.from(events.map(e => JSON.stringify(e)).join('\n') + '\n'))
    previous = { registryRevision: revision, eventSequence: revision, transactionId, currentSha256: binding.sha256, taskId: runId, runId }
  }
  for (let i = 1; i <= count; i++) await append(i)
  return { root, append, db }
}
test('a running scanner and history reader pick up a new registered batch, including failure before the first seal',async t=>{
  const {root}=await fixture(t,1)
  const manifest='src/server/local-backup/native-stage0-batches.json'
  const registration=JSON.parse(await readFile(manifest,'utf8'))
  const cwd=process.cwd(),batch='v90909',runId='stage0-native-256-support-structure-'+batch
  const dir='.runtime/ai-painter/native-stage0-formal-training/'+runId
  const policy=await put(root,'data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-'+batch+'.json',
    {runId,stage:0,geometry:[256,192],budget:{epochs:24,maxRunSeconds:32400,segments:48},service:{realRunRoot:dir}})
  const opening=await put(root,dir+'/opening.json',{runId,policy,phase:'train',
    startedAtUtc:'2026-01-01T01:00:00Z',runDeadlineUtc:'2026-01-01T10:00:00Z'})
  await put(root,dir+'/events/accepted.json',{runId,phase:'train',eventId:'accepted',opening,policy,atUtc:'2026-01-01T01:00:01Z'})
  const failed={runId,phase:'train',status:'failed_closed',atUtc:'2026-01-01T01:00:02Z',reason:'fixture',
    reservedSegments:1,unconfirmedSegment:1,sealedSegments:0,sealedPairs:0,lastSealed:null,
    mostRecentSealedCheckpoint:null,stageAdvanceAllowed:false,worldEntryAllowed:false}
  const source=await put(root,dir+'/terminal.json',failed)
  await put(root,dir+'/events/terminal.json',{runId,source,phase:'train',eventId:'terminal',
    status:failed.status,atUtc:'2026-01-01T01:00:03Z'})
  await put(root,manifest,registration)
  try {
    process.chdir(root)
    await scanHistoryEvidence({root})
    assert.equal(readHistoryEvidenceIndex(root,runId).sources.length,0)
    registration.batches.unshift({batch,label:'fixture',runId,policy:policy.path,policyHash:policy.sha256})
    await put(root,manifest,registration)
    assert.equal(readHistoryEvidenceIndex(root,runId).sources.length,0)
    await scanHistoryEvidence({root})
    const observed=readHistoryEvidenceIndex(root,runId)
    assert.equal(observed.sources.length,1)
    assert.equal(observed.sources[0].status,'verified')
    const page=await listTrainingHistory({root})
    assert.equal(page.records.filter(r=>r.runId===runId).length,1)
    const {record}=await readTrainingRun(runId,{root})
    assert.equal(record.terminalStatus,'failed_closed')
    assert.equal(record.sealedPairs,0)
    assert.equal(record.optimizerSteps,null)
    assert.equal(record.failureSummary.message,'fixture')
    await scanHistoryEvidence({root})
    assert.equal(readHistoryEvidenceIndex(root,runId).indexRevision,observed.indexRevision)
    await put(root,dir+'/terminal.json',{...failed,sealedPairs:1})
    await assert.rejects(readTrainingRun(runId,{root}),/history_native_source_conflict/)
    registration.batches.push(registration.batches[0])
    await put(root,manifest,registration)
    await assert.rejects(scanHistoryEvidence({root}),/native training batch identity/)
  } finally { process.chdir(cwd) }
})

test('registered native batches share history across sealed progress, failed stops and both review epochs',async t=>{
  const {nativeReviewRuns}=await import('../../src/server/local-backup/native-stage0-history.mjs')
  const {v12:failed,v13:completed}=nativeReviewRuns
  const location=run=>'.runtime/ai-painter/native-stage0-formal-training/'+run.runId
  if (![failed,completed].every(run=>fs.existsSync(location(run)+'/events/terminal.json'))) return t.skip('sealed native V12/V13 not installed')
  const {root}=await fixture(t)
  const json=p=>JSON.parse(fs.readFileSync(p))
  const copy=p=>put(root,p,fs.readFileSync(p))
  const run=location(completed),runId=completed.runId
  const detail=async()=> (await readTrainingRun(runId,{root})).record
  const segment=async receipt=>{
    const seal=json(receipt.path)
    for(const file of [receipt.path,seal.result.path,seal.ticket.path])await copy(file)
  }
  const base=async policy=>{
    const spec=json(policy.policy)
    for(const file of [policy.policy,location(policy)+'/opening.json',spec.sourceOperands.path,spec.trainMembership.path])await copy(file)
    return spec
  }
  const finish=async policy=>{
    const p=location(policy)
    await copy(p+'/events/terminal.json')
    await copy(p+'/terminal.json')
    await segment(json(p+'/terminal.json').lastSealed)
  }
  const spec=await base(completed)
  const event=async n=>{
    const id='committed-'+n,p=run+'/events/'+id+'.json',doc=json(p)
    await segment(doc.receipt)
    const ref=await copy(p)
    return {kind:'native_stage0_formal_training',runId,id:runId+'-'+id,action:'native_stage0_formal_'+id,
      timestamp:doc.atUtc,evidencePath:p,evidenceSha256:ref.sha256}
  }
  const ledger=events=>put(root,'.runtime/ai-painter/training-process-ledger/latest.json',
    {schemaVersion:'ai-painter-training-process-ledger-v1',events})
  const first=await event('01'),second=await event('02')
  await ledger([first])
  await assert.rejects(detail,/history_run_not_found/)
  await scanHistoryEvidence({root})
  const listing=await listTrainingHistory({root,limit:1})
  assert.equal(listing.records[0].sealedPairs,24)
  await ledger([first,second])
  const progress=await detail()
  assert.equal(progress.terminalStatus,'sealed_progress_only')
  assert.equal(progress.sealedPairs,48)
  assert.equal(progress.finishedAtUtc,null)
  assert.equal(progress.terminalBinding,null)
  assert.equal(progress.artifacts.length,0)
  await assert.rejects(()=>listTrainingHistory({root,limit:1,cursor:listing.nextCursor}),/cursor_revision_conflict/)
  await ledger([{...second,evidencePath:first.evidencePath}])
  await assert.rejects(detail,/history_native_source_conflict/)
  await ledger([second])
  await base(failed)
  await finish(failed)
  await finish(completed)
  const release=json(spec.sourceRelease.path),baseline=json(spec.review.baselineCpuReport.path).baseline
  const pkg=json(baseline.trainingTerminal.path).executionPackage
  const contract=json(pkg.path).candidateContract
  for(const p of [spec.sourceRelease.path,spec.validationMembership.path,release.sourceIndex.path,
    spec.review.baselineCpuReport.path,baseline.trainingTerminal.path,pkg.path,contract.path,json(contract.path).frozenBindings.dryScope.path])await copy(p)
  for(const epoch of [12,24]){
    const p=run+'/review/receipt-'+epoch+'.json',receipt=json(p)
    await segment(receipt.seal)
    for(const file of [run+'/events/review-'+epoch+'.json',p,receipt.report.path])await copy(file)
  }
  await scanHistoryEvidence({root})
  const all=await listTrainingHistory({root})
  assert.deepEqual(all.records.slice(0,2).map(r=>[r.runId,r.terminalStatus,r.sealedPairs]),
    [[runId,'training_completed_fixed_review_failed',1152],[failed.runId,'failed_closed',96]])
  assert.equal(all.records.filter(r=>r.runId===runId).length,1)
  const record=await detail()
  assert.deepEqual(record.detailCoverage.fixedObservations.map(r=>r.status),['stage0_quality_rejected','observation_only'])
  assert.equal(record.metrics.length,16)
  assert.equal(new Set(record.artifacts.map(item=>item.artifactId)).size,32)
  const section=cursor=>readTrainingRunSection(runId,{root,section:'artifacts',limit:20,cursor})
  const a=await section(null),b=await section(a.nextCursor)
  assert.deepEqual([a.items.length,b.items.length],[20,12])
  for(const page of [a,b])for(let i=0;i<page.items.length;i+=2){
    const [original,output]=page.items.slice(i,i+2)
    assert.deepEqual([original.role,output.role],['original','output'])
    assert.equal(original.epoch,output.epoch)
    assert.equal(original.sampleId,output.sampleId)
  }
  const review=run+'/events/review-24.json'
  await put(root,review,{...json(review),runId:failed.runId})
  const partial=await detail()
  assert.equal(partial.artifacts.length,16)
  assert(partial.artifacts.every(item=>item.epoch===12))
  await assert.rejects(()=>section(a.nextCursor),/cursor_revision_conflict/)
  await put(root,run+'/events/terminal.json',{...json(run+'/events/terminal.json'),runId:failed.runId})
  await assert.rejects(detail,/history_native_source_conflict/)
  assert.equal((await listTrainingHistory({root})).records[0].runId,failed.runId)
})

test('sealed native V9 is independent history only after its event, terminal, policy and committed worker agree',async t=>{
  const runId='stage0-native-256-support-structure-v9',run='.runtime/ai-painter/native-stage0-formal-training/'+runId
  const eventPath=run+'/events/terminal.json',terminalPath=run+'/terminal.json'
  if(!fs.existsSync(eventPath))return t.skip('sealed native V9 is not installed')
  const f=await fixture(t),root=f.root,registryBefore=await readFile(path.join(root,REG,'current.json'))
  const json=p=>JSON.parse(fs.readFileSync(p)),terminal=json(terminalPath),seal=json(terminal.lastSealed.path)
  const policy='data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v9.json'
  const copy=p=>put(root,p,fs.readFileSync(p)),list=()=>listTrainingHistory({root,limit:1}),detail=()=>readTrainingRun(runId,{root})
  const spec=json(policy),openingPath=run+'/opening.json'
  for(const p of [policy,terminalPath,terminal.lastSealed.path,seal.result.path,seal.ticket.path,openingPath,
    spec.sourceOperands.path,spec.trainMembership.path])await copy(p)
  await put(root,run+'/copied-event.json',fs.readFileSync(eventPath))
  await scanHistoryEvidence({root});await assert.rejects(detail,/history_run_not_found/)
  await copy(eventPath);await scanHistoryEvidence({root})
  const first=await list(),item=first.records[0],historical=await detail()
  assert.equal(item.runId,runId);assert.equal(item.runKind,'native_stage0_formal_training')
  assert.deepEqual(item.optimizerSteps,{generator:624,discriminator:624});assert.equal(item.terminalStatus,'failed_closed')
  assert.equal(item.unconfirmedSegment,27);assert.equal(item.failureSummary.message,terminal.reason)
  assert.equal(item.sourceRevision,null);assert.equal(item.startedAtUtc,json(openingPath).startedAtUtc)
  assert.equal(item.completedEpochs,13);assert.equal(item.targetEpochs,24)
  assert.equal(historical.record.startedAtUtc,item.startedAtUtc);assert.equal(historical.record.completedEpochs,item.completedEpochs)
  assert.equal(historical.record.sealedSegments,26);assert.equal(historical.record.finishedAtUtc,terminal.atUtc)
  assert.deepEqual(historical.record.events,[]);assert.deepEqual(historical.record.artifacts,[])
  assert.equal(historical.record.detailCoverage.fixedObservation.status,'unavailable')
  const generic={message:terminal.reason},diagnosis={code:'gpu_status_query_timeout',segment:27,timeoutSeconds:4}
  assert.deepEqual(historical.record.failureSummary,generic)
  const {nativeReviewRuns}=await import('../../src/server/local-backup/native-stage0-history.mjs')
  const stopReport=nativeReviewRuns.v9.stopReadback.path
  const failedDir=run+'/segments/'+terminal.unconfirmedSegment
  const evidence=[stopReport,run+'/events/start-'+terminal.unconfirmedSegment+'.json',
    ...['ticket','heartbeat','worker-failure','pair-failure','ownership','active-pair'].map(id=>failedDir+'/'+id+'.json')]
  for(const file of evidence)await copy(file)
  assert.deepEqual((await detail()).record.failureSummary,{...generic,diagnosis})
  assert.deepEqual((await list()).records[0].failureSummary,generic)
  async function onlyTerminal(){
    const r=(await detail()).record
    assert.deepEqual(r.failureSummary,generic);assert.equal(r.terminalStatus,'failed_closed');assert.equal(r.sealedPairs,624)
  }
  for(const file of evidence){
    await rm(path.join(root,file));await onlyTerminal();await copy(file)
  }
  for(const file of [stopReport,...evidence.slice(2)]){
    // Semantically identical JSON with different bytes cannot inherit a sealed identity.
    await put(root,file,Buffer.concat([fs.readFileSync(file),Buffer.from(' ')]))
    await onlyTerminal();await copy(file)
  }
  await put(root,evidence[1],{...json(evidence[1]),runId:'stage0-native-256-formal-229'})
  await onlyTerminal();await copy(evidence[1])
  assert.deepEqual((await detail()).record.failureSummary,{...generic,diagnosis})
  // The private checkout contains only JSON. Fixed observation metadata and
  // image access must never fall back to the installed run or production PNGs.
  const receiptPath=run+'/review/receipt-12.json',receipt=json(receiptPath),report=json(receipt.report.path)
  const observationSeal=json(receipt.seal.path),release=json(spec.sourceRelease.path)
  for(const p of [receiptPath,receipt.report.path,receipt.seal.path,observationSeal.result.path,spec.sourceRelease.path,
    spec.validationMembership.path,release.sourceIndex.path,spec.review.baselineCpuReport.path])await copy(p)
  const withObservation=await detail()
  assert.equal(withObservation.record.detailCoverage.fixedObservation.status,'observation_only')
  assert.equal(withObservation.record.detailCoverage.fixedObservation.checkpointEligibleForSelection,false)
  const observed=withObservation.record
  assert.equal(observed.artifacts.length,16);assert.equal(observed.metrics.length,8)
  assert(!withObservation.unavailableFields.includes('metrics'))
  for(const [i,row] of report.rows.entries()){
    const [original,output]=observed.artifacts.slice(i*2,i*2+2)
    assert.deepEqual([original.role,original.sha256,output.role,output.sha256],['original',row.sourceImage.sha256,'output',row.prediction.sha256])
    assert.equal(observed.metrics[i].sampleId,row.sampleId);assert.equal(observed.metrics[i].rgbMae,row.floatRgbMae)
  }
  const imageId=observed.samples[0].output.artifactId
  await assert.rejects(()=>readTrainingArtifact(runId,imageId,{root}),/history_native_observation_image_missing/)
  await put(root,report.rows[0].prediction.path,Buffer.from('wrong fixture bytes'))
  await assert.rejects(()=>readTrainingArtifact(runId,imageId,{root}),/history_native_observation_image_conflict/)
  const section=await readTrainingRunSection(runId,{root,section:'artifacts',limit:3})
  assert.equal(section.items.length,3);assert.ok(section.nextCursor)
  const secondPage=await readTrainingRunSection(runId,{root,section:'artifacts',limit:3,cursor:section.nextCursor})
  assert(!secondPage.items.some(row=>section.items.some(first=>first.artifactId===row.artifactId)))
  const otherRun='fixture-run-2'
  await assert.rejects(()=>readTrainingArtifact(otherRun,imageId,{root}),/history_artifact_not_found/)
  await put(root,receiptPath,Buffer.from(JSON.stringify(receipt))) // same refs, stale receipt identity
  const stale=await detail();assert.equal(stale.record.artifacts.length,0)
  assert.equal(stale.record.detailCoverage.fixedObservation.reasonCode,'history_native_observation_identity_changed')
  await assert.rejects(()=>readTrainingArtifact(runId,imageId,{root}),/history_artifact_not_found/)
  await copy(receiptPath)
  await put(root,receipt.report.path,{...report,runId:'stage0-native-256-formal-229'})
  const swapped=await detail();assert.equal(swapped.record.metrics.length,0);assert.equal(swapped.record.sealedPairs,624)
  assert.equal(swapped.record.terminalStatus,'failed_closed');await copy(receipt.report.path)
  assert.equal(historical.dataStatus,'partial');assert.equal(first.total,null)
  const second=await listTrainingHistory({root,limit:1,cursor:first.nextCursor})
  assert.equal(second.records[0].runId,'fixture-run-2')
  await put(root,openingPath,{...json(openingPath),startedAtUtc:terminal.atUtc})
  assert.equal((await detail()).record.startedAtUtc,null);await copy(openingPath)
  await put(root,spec.trainMembership.path,{...json(spec.trainMembership.path),sampleIds:json(spec.trainMembership.path).sampleIds.reverse()})
  const missingOrder=(await detail()).record
  assert.equal(missingOrder.completedEpochs,null);assert.equal(missingOrder.targetEpochs,24);assert.equal(missingOrder.sealedPairs,624)
  await copy(spec.trainMembership.path)
  const committed=readHistoryEvidenceIndex(root).indexRevision
  for(const [p,value] of [[eventPath,{...json(eventPath),source:{...json(eventPath).source,sha256:'0'.repeat(64)}}],
    [eventPath,{...json(eventPath),runId:'stage0-native-256-formal-229'}],
    [terminalPath,{...terminal,status:'training_completed_fixed_review_passed'}],
    [seal.result.path,{...json(seal.result.path),counts:{generator:625,discriminator:625}}]]){
    await put(root,p,value)
    await assert.rejects(detail,/history_native_source_conflict/)
    assert(!(await list()).records.some(r=>r.runId===runId))
    await assert.rejects(()=>listTrainingHistory({root,limit:1,cursor:first.nextCursor}),/cursor_revision_conflict/)
    await copy(p)
  }
  assert.equal(readHistoryEvidenceIndex(root).indexRevision,committed)
  await put(root,eventPath,{...json(eventPath),status:'stopped'})
  await scanHistoryEvidence({root})
  assert.equal(readHistoryEvidenceIndex(root,runId).sources[0].status,'partial')
  await assert.rejects(detail,/history_native_source_conflict/)
  await copy(eventPath);await scanHistoryEvidence({root});assert.equal((await detail()).record.completedEpochs,13)
  const foreign=await put(root,run+'/foreign-terminal.json',{runId,status:'other'})
  await put(root,run+'/foreign-source.json',{schemaVersion:'fixture',runId,trainingTerminal:foreign,workerTerminal:foreign,
    checkpoint:foreign,candidate:{referenceRgb:foreign,candidateRgb:foreign,sampleId:'fixture',split:'validation'},artifacts:{}})
  await scanHistoryEvidence({root})
  await assert.rejects(detail,/history_independent_run_conflict/)
  assert((await list()).coverage.independentConflicts.includes(runId))
  assert.deepEqual(await readFile(path.join(root,REG,'current.json')),registryBefore)
})

test('real reader: pagination, source-bound cursor, new registered Run appears', async t => {
  const f = await fixture(t)
  const first = await listTrainingHistory({ root: f.root, limit: 1 })
  assert.equal(first.total, 2); assert.equal(first.records[0].runId, 'fixture-run-2')
  const second = await listTrainingHistory({ root: f.root, limit: 1, cursor: first.nextCursor })
  assert.equal(second.records[0].runId, 'fixture-run-1')
  await f.append(3)
  await assert.rejects(listTrainingHistory({ root: f.root, cursor: first.nextCursor }), /cursor_revision_conflict/)
  assert.equal((await listTrainingHistory({ root: f.root })).records[0].runId, 'fixture-run-3')
})

for (const pendingStatus of ['training_pending', 'qualification_pending']) test(`current ${pendingStatus} dispatch remains queryable beside the previous training terminal`, async t => {
  const f = await fixture(t, 2, { pendingStatus })
  const before = await readFile(path.join(f.root, REG, 'current.json'))
  const listing = await listTrainingHistory({ root: f.root })
  assert.deepEqual(listing.records.map(row => row.runId), ['fixture-run-2', 'fixture-run-1'])
  assert.equal(listing.records[0].terminalStatus, pendingStatus)
  const detail = await readTrainingRun('fixture-run-2', { root: f.root })
  assert.equal(detail.record.terminalStatus, pendingStatus)
  assert.equal(detail.record.optimizerSteps, null)
  assert.notEqual(detail.record.qualification.formalQualificationAllowed, true)
  assert.equal(detail.record.detailCoverage.trainingPreview.status, 'not_recorded')
  assert.equal(detail.record.artifacts.filter(item => item.evidenceKind === 'training_diagnostic_preview').length, 0)
  const page = await readTrainingRunSection('fixture-run-2', { root: f.root, section: 'artifacts' })
  assert.ok(page.items.some(item => item.role === 'terminal'))
  assert.deepEqual(await readFile(path.join(f.root, REG, 'current.json')), before)
  const prior = await readTrainingRun('fixture-run-1', { root: f.root })
  assert.equal(prior.record.metrics.length, 1)
})

test('current dispatch identity conflicts are rejected, not replaced with a previous Run', async t => {
  const f = await fixture(t, 2, { pendingStatus: 'training_pending', invalidDispatch: true })
  await assert.rejects(readTrainingRun('fixture-run-2', { root: f.root }), /history_dispatch_identity_conflict/)
})
test('precise detail, original/output, Checkpoint metadata and no GET writes', async t => {
  const f = await fixture(t, 1)
  const before = await readFile(path.join(f.root, REG, 'current.json'))
  const entries = await readdir(path.join(f.root, REG))
  const detail = await readTrainingRun('fixture-run-1', { root: f.root })
  assert.equal(detail.record.samples.length, 1); assert.equal(detail.record.metrics.length, 1)
  const cp = detail.record.checkpoints[0]
  assert.equal(cp.verificationStatus, 'binding_verified_bytes_not_read')
  assert.equal((await readTrainingArtifact('fixture-run-1', cp.artifactId, { root: f.root })).bytes, undefined)
  const item = detail.record.artifacts.find(a => a.role === 'output')
  assert.deepEqual((await readTrainingArtifact('fixture-run-1', item.artifactId, { root: f.root })).bytes, png)
  assert.deepEqual(await readFile(path.join(f.root, REG, 'current.json')), before)
  assert.deepEqual(await readdir(path.join(f.root, REG)), entries)
  await writeFile(path.join(f.root, item.logicalPath), Buffer.from('tampered'))
  await assert.rejects(readTrainingArtifact('fixture-run-1', item.artifactId, { root: f.root }), /sha_mismatch/)
})
test('checkpoint page preserves run ordering and binding validation across repeated reads', async t => {
  const { root } = await fixture(t)
  const page = await listTrainingCheckpoints({ root })
  const history = await listTrainingHistory({ root })
  const expected = []
  for (const run of history.records) {
    const detail = await readTrainingRun(run.runId, { root })
    for (const cp of detail.record.checkpoints) {
      expected.push([run.runId, cp.sha256, cp.artifactId, cp.logicalPath, cp.byteLength, cp.verificationStatus])
    }
  }
  assert.equal(expected.length, 2)
  assert.deepEqual(page.records.map(cp => [cp.sourceRunId, cp.checkpointIdentity, cp.artifactId, cp.logicalPath,
    cp.byteLength, cp.verificationStatus]), expected)
  assert.equal(page.sourceRevision, history.sourceRevision)
  assert.equal(page.total, null)
  assert.equal(page.dataStatus, 'partial')
  const result = `.runtime/ai-painter/${history.records[0].runId}/result.json`
  await writeFile(path.join(root, result), '{}')
  await assert.rejects(listTrainingCheckpoints({ root }), /sha|hash/i)
})
test('missing older snapshot retains verified prefix, never total zero or skips gap', async t => {
  const f = await fixture(t)
  await rm(path.join(f.root, REG, 'transactions/fixture-tx-1/current.staged.json'))
  const result = await listTrainingHistory({ root: f.root })
  assert.equal(result.dataStatus, 'partial'); assert.equal(result.reasonCode, 'history_snapshot_missing'); assert.equal(result.total, null)
  assert.equal(result.records.length, 1); assert.equal(result.coverage.gap.fromRevision, 1)
  assert.equal((await readTrainingRun('fixture-run-2', { root: f.root })).dataStatus, 'connected')
})
test('bounded detail sections are queryable and cursors bind Run, section and source', async t => {
  const f = await fixture(t, 1)
  const metrics = await readTrainingRunSection('fixture-run-1', { root: f.root, section: 'metrics', limit: 20 })
  assert.equal(metrics.dataStatus, 'connected')
  assert.equal(metrics.items.length, 1)
  assert.equal(metrics.total, 1)
  const first = await readTrainingRunSection('fixture-run-1', { root: f.root, section: 'artifacts', limit: 1 })
  assert.equal(first.items.length, 1)
  assert.ok(first.nextCursor)
  const second = await readTrainingRunSection('fixture-run-1', { root: f.root, section: 'artifacts', limit: 1, cursor: first.nextCursor })
  assert.equal(second.items.length, 1)
  await assert.rejects(readTrainingRunSection('fixture-run-1', { root: f.root, section: 'events', cursor: first.nextCursor }), /cursor_invalid/)
  const logs = await readTrainingRunSection('fixture-run-1', { root: f.root, section: 'logs' })
  assert.equal(logs.dataStatus, 'partial')
  assert.equal(logs.reasonCode, 'history_logs_not_indexed')
  assert.equal(logs.total, null)
})
test('independent verified Run remains listable and readable outside the registry prefix', async t => {
  const f = await fixture(t, 2)
  const runId = 'independent-run-2', dir = `.runtime/ai-painter/new-capability/${runId}`
  const workerTerminal = await put(f.root, `${dir}/worker.json`, { runId, stage: { width: 256, height: 192 }, optimizerStepsGenerator: 7 })
  const checkpoint = await put(f.root, `${dir}/checkpoint.pt`, Buffer.from('synthetic-checkpoint'))
  const trainingTerminal = await put(f.root, `${dir}/terminal.json`, { schemaVersion: 'new-training-lifecycle-v1', runId,
    status: 'training_completed_review_pending', workerTerminal, checkpoint, recordedAtUtc: '2026-09-26T00:00:00.000Z' })
  const referenceRgb = await put(f.root, `${dir}/reference.png`, png)
  const candidateRgb = await put(f.root, `${dir}/candidate.png`, png)
  const comparisonRgb = await put(f.root, `${dir}/comparison.png`, png)
  const conditionPack = await put(f.root, `${dir}/condition.json`, { sampleId: 'sample-1' })
  const materialization = await put(f.root, `${dir}/materialization.json`, { schemaVersion: 'new-materialization-v1',
    runId, trainingTerminal, workerTerminal, checkpoint, candidate: { sampleId: 'sample-1', split: 'validation',
      referenceRgb, candidateRgb, conditionPack }, artifacts: { 'preview.png': candidateRgb, 'comparison.png': comparisonRgb }, metrics: { loss: 0.5 },
    diagnosticPadding: 'x'.repeat(66000) })
  const review = await put(f.root, `${dir}/review.json`, { schemaVersion: 'new-independent-review-v1', runId, materialization,
    candidateRgb, issueCodes: ['visual_failed'], status: 'failed_closed', formalStage0QualificationGranted: false })
  for (let attempt = 0; attempt < 8; attempt++) {
    await scanHistoryEvidence({ root: f.root })
    if (readHistoryEvidenceIndex(f.root, runId).sources.length === 2) break
  }
  await rm(path.join(f.root, REG, 'transactions/fixture-tx-1/current.staged.json'))
  const list = await listTrainingHistory({ root: f.root })
  assert.equal(list.dataStatus, 'partial')
  assert.equal(list.reasonCode, 'history_snapshot_missing')
  assert.equal(list.records[0].runId, runId)
  assert.equal(list.records[0].identityStatus, 'verified_independent_source')
  assert.equal(list.records[0].independentReviewStatus, 'failed_closed')
  assert.deepEqual(list.records[0].independentReviewIssueCodes, ['visual_failed'])
  assert.equal(list.records[0].reviewStatusSource, 'verified_independent_parent_binding')
  assert.equal(list.records[1].runId, 'fixture-run-2')
  const detail = await readTrainingRun(runId, { root: f.root })
  assert.equal(detail.record.detailCoverage.registryAssociation, 'not_in_verified_prefix')
  assert.equal(detail.record.qualification.independentReviewStatus, 'failed_closed')
  assert.equal(detail.record.optimizerSteps, 7)
  const output = detail.record.artifacts.find(item => item.role === 'output')
  assert.deepEqual((await readTrainingArtifact(runId, output.artifactId, { root: f.root })).bytes, png)
  const comparison = detail.record.artifacts.find(item => item.role === 'image' && item.sourceLabel === 'comparison.png')
  assert.ok(comparison)
  assert.deepEqual((await readTrainingArtifact(runId, comparison.artifactId, { root: f.root })).bytes, png)
  await writeFile(path.join(f.root, review.path), Buffer.from(JSON.stringify({ runId, status: 'passed' })))
  assert.equal((await listTrainingHistory({ root: f.root })).records[0].independentReviewStatus, undefined)
})
test('fake image signature rejected', async t => {
  const f = await fixture(t, 1, { fakeImage: true })
  const detail = await readTrainingRun('fixture-run-1', { root: f.root })
  await assert.rejects(readTrainingArtifact('fixture-run-1', detail.record.artifacts.find(a => a.role === 'output').artifactId, { root: f.root }), /image_signature_invalid/)
})
test('symlink escape rejected before serving', async t => {
  const f = await fixture(t, 1)
  const detail = await readTrainingRun('fixture-run-1', { root: f.root })
  const item = detail.record.artifacts.find(a => a.role === 'output')
  const outside = await mkdtemp(path.join(tmpdir(), 'history-v22-outside-'))
  t.after(() => rm(outside, { recursive: true, force: true }))
  await writeFile(path.join(outside, 'image.png'), png)
  const imagePath = path.dirname(path.join(f.root, item.logicalPath))
  // Directory junction works without Windows symlink privilege; copy the small
  // fixture parents so the attack exercises resolved-root checking, not ENOENT.
  for (const name of await readdir(imagePath)) await writeFile(path.join(outside, name), await readFile(path.join(imagePath, name)))
  await rm(imagePath, { recursive: true })
  await symlink(outside, imagePath, 'junction')
  await assert.rejects(readTrainingArtifact('fixture-run-1', item.artifactId, { root: f.root }), /symlink_escape/)
})
test('invalid identifiers, limits and cursor rejected', async t => {
  const f = await fixture(t, 1)
  await assert.rejects(readTrainingRun('../escape', { root: f.root }), /run_id_invalid/)
  await assert.rejects(listTrainingHistory({ root: f.root, limit: 51 }), /limit_invalid/)
  await assert.rejects(listTrainingHistory({ root: f.root, cursor: 'bad' }), /cursor_invalid/)
})
function loadTs(source, dependencies = {}) {
  const exports = {}; const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(compiled, { exports, require: name => dependencies[name], Buffer, URL, Response, Error, AbortController, setTimeout, clearTimeout })
  return exports
}
test('SQLite Run identity conflict is rejected', async t => {
  const f = await fixture(t, 1)
  f.db.prepare('UPDATE registry_revisions SET run_id = ?').run('forged-run')
  await assert.rejects(listTrainingHistory({ root: f.root }), /sqlite_run_conflict/)
})
test('event Run and previous SHA conflicts are rejected', async t => {
  for (const field of ['runId', 'previousCurrentSha256']) {
    const f = await fixture(t, 1)
    const filename = path.join(f.root, REG, 'events.jsonl')
    const event = JSON.parse((await readFile(filename, 'utf8')).trim())
    event[field] = 'forged'
    await writeFile(filename, JSON.stringify(event) + '\n')
    await assert.rejects(listTrainingHistory({ root: f.root }), /history_(event_run|previous_sha)_conflict/)
  }
})
test('unknown Schema stays partial and timestamps are not invented', async t => {
  const f = await fixture(t, 1, { unsupported: true })
  const detail = await readTrainingRun('fixture-run-1', { root: f.root })
  assert.equal(detail.dataStatus, 'partial'); assert.match(detail.reasonCode, /schema_unsupported/)
  assert.equal(detail.record.finishedAtUtc, null); assert.ok(detail.record.unavailableFields.includes('finishedAtUtc'))
})
test('decoder/timestep/RGB/learning/AE exact legacy package adapters and image bytes', async t => {
  for (const variant of ['decoder', 'timestep', 'rgb', 'learning', 'ae']) {
    const f = await fixture(t, 1, { variant })
    const detail = await readTrainingRun('fixture-run-1', { root: f.root })
    assert.equal(detail.reasonCode, 'history_output_association_not_recorded')
    assert.equal(detail.record.samples.length, 1); assert.equal(detail.record.metrics.length, 1)
    assert.equal(detail.record.checkpoints.length, 1); assert.equal(detail.record.events.length, 1)
    const item = detail.record.artifacts.find(a => a.role === 'image')
    assert.equal(item.sampleId, undefined) // Never invent association from filename.
    assert.deepEqual((await readTrainingArtifact('fixture-run-1', item.artifactId, { root: f.root })).bytes, png)
  }
})
test('carried historical terminal never owns the new task event or capsule', async t => {
  const f = await fixture(t, 2, { carryPrevious: true, variant: 'decoder' })
  const detail = await readTrainingRun('fixture-run-1', { root: f.root })
  assert.deepEqual(detail.record.events.map(event => event.runId), ['fixture-run-1'])
  assert.deepEqual(detail.record.events.map(event => event.registryRevision), [1])
  assert.equal(detail.record.samples.length, 1)
  assert.equal(detail.record.registeredAtUtc, null)
})
test('legacy package cross-Run and unknown Schema are rejected despite valid arrays', async t => {
  for (const options of [{ crossRunPackage: true }, { badPackageSchema: true }]) {
    const f = await fixture(t, 1, { variant: 'decoder', ...options })
    await assert.rejects(readTrainingRun('fixture-run-1', { root: f.root }), /history_package_(run|schema)_conflict/)
  }
})
test('unknown terminal retains readable transaction evidence and incomplete event coverage', async t => {
  const f = await fixture(t, 2, { unsupported: true })
  await rm(path.join(f.root, REG, 'transactions/fixture-tx-1/current.staged.json'))
  const detail = await readTrainingRun('fixture-run-2', { root: f.root })
  assert.equal(detail.record.eventCoverage.complete, false)
  assert.equal(detail.record.eventCoverage.gap.fromRevision, 1)
  const item = detail.record.artifacts.find(a => a.role === 'registry_transaction')
  const evidence = await readTrainingArtifact('fixture-run-2', item.artifactId, { root: f.root })
  assert.equal(JSON.parse(evidence.json.text).transactionId, 'fixture-tx-2')
})
test('loopback guard blocks fake Host/forwarded Host, arbitrary query and accepts local', async () => {
  const session = loadTs(await readFile('src/server/ai-console-control/operator-session.ts', 'utf8'), { 'node:crypto': await import('node:crypto') })
  const guard = loadTs(await readFile('src/server/ai-console/training-history-http.ts', 'utf8'), { '../ai-console-control/operator-session': session, './training-history-store.mjs': {} }).guardHistoryRequest
  assert.equal(guard(new Request('http://localhost:3001/api', { headers: { host: 'attacker.test' } })).status, 403)
  assert.equal(guard(new Request('http://localhost:3001/api', { headers: { host: 'localhost:3001', 'x-forwarded-host': 'attacker.test' } })).status, 403)
  assert.equal(guard(new Request('http://localhost:3001/api?path=secret', { headers: { host: 'localhost:3001' } })).status, 400)
  assert.equal(guard(new Request('http://localhost:3001/api', { headers: { host: 'localhost:3001' } })), null)
})
test('poll timeout, no overlap, automatic recovery and stop', async () => {
  const { startHistoryPolling } = loadTs(await readFile('src/app/ai-console/ai-console-history-poll.ts', 'utf8'))
  let calls = 0, failures = 0, running = 0, maximum = 0
  const stop = startHistoryPolling(async signal => {
    calls++; running++; maximum = Math.max(maximum, running)
    try { if (calls === 1) await new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true })) }
    finally { running-- }
  }, () => failures++, 10, 20)
  await new Promise(resolve => setTimeout(resolve, 80)); stop()
  const count = calls; await new Promise(resolve => setTimeout(resolve, 35))
  assert.equal(maximum, 1); assert.equal(failures, 1); assert.ok(calls >= 2); assert.equal(calls, count)
})

test('endpoint v2 exact triplet works; mixed terminal/result/request versions fail closed', async t => {
  const f = await fixture(t, 1, { endpointVersion: 'v2' })
  const detail = await readTrainingRun('fixture-run-1', { root: f.root })
  assert.equal(detail.dataStatus, 'connected'); assert.equal(detail.record.metrics.length, 1)
  assert.equal(detail.record.checkpoints.length, 1)
  for (const options of [{ endpointVersion: 'v2', resultVersion: 'v1' }, { endpointVersion: 'v2', requestVersion: 'v1' }, { endpointVersion: 'v1', resultVersion: 'v2' }]) {
    const mixed = await fixture(t, 1, options)
    await assert.rejects(readTrainingRun('fixture-run-1', { root: mixed.root }), /history_(result|request)_schema_conflict/)
  }
})

test('endpoint v3 is additive; v1/v2/v3 details remain supported and mixed schemas fail', async t => {
  for (const endpointVersion of ['v1', 'v2', 'v3']) {
    const f = await fixture(t, 1, { endpointVersion })
    const detail = await readTrainingRun('fixture-run-1', { root: f.root })
    assert.equal(detail.dataStatus, 'connected')
    assert.equal(detail.record.metrics.length, 1)
    assert.equal(detail.record.checkpoints.length, 1)
  }
  for (const options of [{ endpointVersion: 'v3', resultVersion: 'v2' }, { endpointVersion: 'v3', requestVersion: 'v2' }, { endpointVersion: 'v2', resultVersion: 'v3' }]) {
    const mixed = await fixture(t, 1, options)
    await assert.rejects(readTrainingRun('fixture-run-1', { root: mixed.root }), /history_(result|request)_schema_conflict/)
  }
})
