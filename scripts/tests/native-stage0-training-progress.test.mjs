import assert from 'node:assert/strict'
import {test} from 'node:test'
import {verifyStage1FinalVerdict,readCurrentNativeTraining,readNativeStage0TrainingProgress,projectCorrectedStage0Status as corrected,projectNativeStage0Status as project,projectStage0Continuation,projectNativeStage0Polling as polling} from '../../src/server/local-backup/native-stage0-training-progress.mjs'
import fs from 'node:fs'
import os from 'node:os'
import {createHash} from 'node:crypto'
import path from 'node:path'
import {createRequire} from 'node:module'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {readRecoveryState,segmentResumption,segmentParent,verifyMigrationResults} from '../../src/server/local-backup/native-stage0-v30-recovery-status.mjs'
import {paintingImage,readPainting} from '../../src/server/ai-console/native-painting.mjs'
import {currentNativeBatch,nativeReviewRuns,nativeReviewBatches,nativeHistoryRoot,readNativeScanBatches,verifyNativeStage0HistoricalStop,readNativeStage0HistoricalStop} from '../../src/server/local-backup/native-stage0-history.mjs'

test('installed history manifest is checked without a private runtime or a cached fallback',t=>{
  const cwd=process.cwd(),parent=fs.realpathSync(os.tmpdir())
  const root=fs.mkdtempSync(path.join(parent,'native-history-manifest-'))
  t.after(()=>{
    process.chdir(cwd)
    assert.equal(path.dirname(fs.realpathSync(root)),parent)
    fs.rmSync(root,{recursive:true,force:true})
  })
  const manifest='src/server/local-backup/native-stage0-batches.json'
  const original=fs.readFileSync(manifest)
  process.chdir(root)
  fs.mkdirSync(path.dirname(manifest),{recursive:true})
  fs.writeFileSync(manifest,original,{flag:'wx'})
  assert.deepEqual(readNativeScanBatches()[currentNativeBatch],nativeReviewRuns[currentNativeBatch])
  assert.equal(readNativeStage0HistoricalStop(root).status,'unavailable')
  const changed=JSON.parse(original)
  changed.batches.find(b=>b.batch===currentNativeBatch).policyHash='0'.repeat(64)
  fs.writeFileSync(manifest,JSON.stringify(changed))
  assert.throws(()=>readNativeScanBatches(),/installed batch binding changed/)
  fs.writeFileSync(manifest,Buffer.concat([original,Buffer.alloc(65536-original.length,32)]))
  assert.deepEqual(readNativeScanBatches()[currentNativeBatch],nativeReviewRuns[currentNativeBatch])
  const read=fs.readSync
  const duringRead=t.mock.method(fs,'readSync',function(fd,buffer,...args){
    const count=read.call(this,fd,buffer,...args)
    if(count>0&&buffer.length===65537)fs.truncateSync(manifest,original.length)
    return count
  })
  try{
    assert.throws(()=>readNativeScanBatches(),/manifest changed during read/)
  }finally{duringRead.mock.restore()}
  fs.writeFileSync(manifest,Buffer.concat([original,Buffer.alloc(65537-original.length,32)]))
  assert.throws(()=>readNativeScanBatches(),/manifest file/)
  fs.writeFileSync(manifest,original)
  fs.linkSync(manifest,'other.json')
  assert.throws(()=>readNativeScanBatches(),/manifest file/)
  fs.unlinkSync(manifest)
  assert.throws(()=>readNativeScanBatches(),{code:'ENOENT'})
  assert.equal(fs.existsSync('.runtime'),false)
})

test('native history paths only come from pinned batches',()=>{
  for(const id of [undefined,'../fake','stage0-native-256-support-structure-v14/../v9','stage0-native-256-support-structure-v99']){
    assert.throws(()=>nativeHistoryRoot(id),/unregistered native training run/)
  }
})

test('future Stage0 observations are unavailable and the original cached evidence is retained',()=>{
  const now=Date.parse('2026-11-12T00:00:00Z')
  const cache={pending:false,lastAttempt:now-15000,last:{kind:'verified',sourceTime:new Date(now+1).toISOString(),committed:312},problem:null}
  const original=structuredClone(cache),result=polling(cache,now)
  assert.equal(result.view.kind,'unavailable');assert.equal(result.shouldPoll,true)
  assert.deepEqual(cache,original)
})
test('a clock rollback permits a fresh read without waiting for the previous wall time',()=>{
  const now=Date.parse('2026-11-12T00:00:00Z'),cache={pending:false,lastAttempt:now+3600000,last:null,problem:null}
  assert.equal(polling(cache,now).shouldPoll,true)
  assert.equal(polling({...cache,pending:true},now).shouldPoll,false)
})
test('Stage0 freshness retains zero age and the original exclusive 45 second limit',()=>{
  const now=Date.parse('2026-11-12T00:00:00Z')
  for(const age of [0,44999,45000,45001]){
    const last={kind:'verified',sourceTime:new Date(now-age).toISOString(),committed:312,reviews:[{reviewAvailable:true}]}
    const result=polling({pending:false,lastAttempt:now,last,problem:null},now)
    assert.equal(result.view.kind,age<45000?'verified':'reading')
    if(age<45000)assert.equal(result.view,last)
    else assert.equal(result.view.reviews,undefined)
    assert.equal(result.shouldPoll,false)
  }
})
test('Stage0 polling retains its interval and avoids parallel reads while pending',()=>{
  const now=Date.parse('2026-11-12T00:00:00Z')
  for(const elapsed of [0,14499,14500,14501])for(const pending of [false,true]){
    assert.equal(polling({pending,lastAttempt:now-elapsed,last:null,problem:null},now).shouldPoll,!pending&&elapsed>=14500)
  }
})
test('invalid observation clocks cannot be returned as verified progress',()=>{
  const now=Date.parse('2026-11-12T00:00:00Z')
  for(const sourceTime of [null,undefined,'invalid']){
    assert.equal(polling({pending:false,lastAttempt:now,last:{kind:'verified',sourceTime},problem:null},now).view.kind,'unavailable')
  }
})
test('Stage0 polling retains a prior read error and recovers on a valid new snapshot',()=>{
  const now=Date.parse('2026-11-12T00:00:00Z'),cache={pending:false,lastAttempt:now-15000,last:null,problem:'读取失败'}
  assert.deepEqual(polling(cache,now),{shouldPoll:true,view:{kind:'unavailable',message:'读取失败'}})
  const last={kind:'verified',sourceTime:new Date(now).toISOString(),committed:312}
  assert.equal(polling({...cache,last,problem:null,lastAttempt:now},now).view,last)
})
const runId='stage0-native-256-formal-229',at='2026-11-03T01:22:00Z'
test('resumed progress retains the original stop and never calls a stale worker active',()=>{
  const originalStop={path:'.runtime/ai-painter/native-stage0-formal-training/'+runId+'/terminal.json',sha256:'3cb0712c1da6921fe6c5d370445679f8895328d51f096ecaa49de19ce3888fa1'}
  const base=project({...state,status:'failed_closed',endedAtUtc:at,sealedSegments:13,sealedPairs:312,counts:{generator:312,discriminator:312},currentSegment:13,currentEpoch:7,terminal:{status:'failed_closed',reason:'host or disk below floor'}})
  const s={runId,dispatchId:'resource-continuation-236',oldTerminal:originalStop,deadlineUtc:'2026-11-03T08:09:02.105Z',sourceTime:at,status:'waiting_resources',completedPairs:312,segment:14,hostAlive:true,activePid:345,activeProof:{identityVerified:true,pid:345}}
  const v=projectStage0Continuation(base,s)
  assert.equal(v.percentage,27.1);assert.equal(v.previousStop.committed,312);assert.equal(v.previousStop.endedAt,at)
  assert.equal(v.pendingG,null);assert.equal(v.workerOwned,false);assert.equal(v.endedAt,null)
  assert.throws(()=>projectStage0Continuation(base,{...s,hostAlive:false}))
  assert.throws(()=>projectStage0Continuation(base,{...s,oldTerminal:{...originalStop,sha256:'0'.repeat(64)}}))
  assert.equal(projectStage0Continuation(base,{...s,status:'not_started'}),base)
})
const state={runId,phase:'train',source:'local_native_stage0_service',snapshotAtUtc:at,status:'active',startedAtUtc:at,endedAtUtc:null,
  policy:{path:'data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v1.json',sha256:'3f00ea5bb99997ddbdd4f051b424bd9177b1305591504874394370be461887e1'},
  elapsedSeconds:123.5,sealedSegments:1,sealedPairs:24,counts:{generator:24,discriminator:24},currentSegment:2,currentEpoch:1,
  host:{pid:10,alive:true},worker:{currentlyOwned:true,heartbeat:{utc:at,runId,segment:2,workerPid:11,phase:'training_guard',completedInMemory:{D:29,G:28}}},
  lastSegmentTicket:{runId,segment:2,startPair:24,endPair:48},terminal:null,validation:[]}
test('read totals and separate D/G in-flight without awarding additional committed pairs',()=>{
  const row=project(state);assert.deepEqual([row.committed,row.percentage,row.segments,row.pendingD,row.pendingG],[24,2.1,1,5,4])
  assert.deepEqual([row.hostPid,row.workerPid,row.workerOwned],[10,11,true]);assert.equal(row.links.length,2)
})
test('not-started, interrupted and fully trained but quality-failed are distinct and have honest percentages',()=>{
  const idle=project({...state,status:'not_started',startedAtUtc:null,sealedPairs:0})
  assert.equal(idle.epoch,null);assert.equal(idle.percentage,0);assert.equal(idle.startedAt,null)
  const stopped=project({...state,status:'failed_closed',terminal:{status:'failed_closed',reason:'disk reserve'}})
  assert.equal(stopped.reason,'disk reserve');assert.equal(stopped.committed,24)
  const final=project({...state,status:'training_completed_fixed_review_failed',terminal:{status:'training_completed_fixed_review_failed',reason:{qualityPassed:false}},
   currentSegment:48,currentEpoch:24,sealedSegments:48,sealedPairs:1152,counts:{generator:1152,discriminator:1152},endedAtUtc:at})
  assert.equal(final.percentage,100);assert.equal(final.reason,'固定审核未通过');assert.equal(final.pendingD,null)
})
test('qualification fixtures, altered contract and inconsistent sealed counts cannot become a percentage',()=>{
  for(const patch of [{phase:'cpu_rehearsal'},{counts:{generator:25,discriminator:24}},{sealedPairs:35},{policy:{...state.policy,sha256:'0'.repeat(64)}},{currentEpoch:12}]){
    assert.throws(()=>project({...state,...patch}))
  }
  const bad=project({...state,worker:{heartbeat:{...state.worker.heartbeat,runId:'other'}}});assert.equal(bad.pendingG,null)
})

const historyRoot='.runtime/ai-painter/native-stage0-formal-training/'+runId
test('an unreceipted report file cannot authorize a fixed review or hide the training terminal',t=>{
  const root=historyFixture(t),previous=process.cwd(),reportPath=historyRoot+'/review/epoch-12.json'
  const bytes=Buffer.from('{}'),review={path:reportPath,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
  fs.mkdirSync(path.dirname(path.join(root,reportPath)),{recursive:true})
  fs.writeFileSync(path.join(root,reportPath),bytes)
  const snapshot={...state,sourceRunRoot:historyRoot,status:'failed_closed',terminal:{status:'failed_closed',reason:'stored stop'},
    sealedSegments:24,sealedPairs:576,counts:{generator:576,discriminator:576},
    validation:[{epoch:12,eligibility:'observation_only',rows:Array(8).fill({}),review}]}
  try{
    process.chdir(root)
    const view=project(snapshot)
    assert.equal(view.status,'failed_closed');assert.equal(view.committed,576)
    assert.deepEqual(view.reviews,[{epoch:12,rows:8,reviewAvailable:false,eligibility:'observation'}])
  }finally{process.chdir(previous)}
})

test('progress and the fixed review reader require the same sealed observation',t=>{
  const receiptPath=historyRoot+'/review/receipt-12.json',sealPath=historyRoot+'/segments/24/seal.json'
  if(!fs.existsSync(receiptPath))return t.skip('historical epoch 12 is not sealed on this installation')
  const json=p=>JSON.parse(fs.readFileSync(p)),{report}=json(receiptPath),{result}=json(sealPath)
  const {rows,eligibility}=json(result.path).validation
  const observation={epoch:12,review:report,source:result,rows,eligibility}
  const snapshot={...state,sourceRunRoot:historyRoot,sealedSegments:24,sealedPairs:576,counts:{generator:576,discriminator:576}}
  const available=(patch={},status={})=>project({...snapshot,...status,validation:[{...observation,...patch}]}).reviews[0].reviewAvailable
  assert.equal(available(),true)
  for(const patch of [{source:{...result,sha256:'0'.repeat(64)}},{review:{...report,bytes:report.bytes+1}},
    {review:{...report,sha256:'0'.repeat(64)}},
    {review:{...report,path:historyRoot+'/review/epoch-24.json'}},{rows:[...rows].reverse()},{eligibility:'sole_selection_candidate'}])
    assert.equal(available(patch),false)
  assert.equal(available({},{sourceRunRoot:'another-run'}),false)
  assert.equal(available({},{sealedSegments:23,sealedPairs:552,counts:{generator:552,discriminator:552}}),false)
  // Simulate loss of each dependency without touching the sealed originals.
  const open=fs.openSync
  let missing
  t.mock.method(fs,'openSync',function(p,...args){
    if(p===missing)throw Object.assign(Error('fixture file missing'),{code:'ENOENT'})
    return open.call(this,p,...args)
  })
  for(const p of [receiptPath,report.path,sealPath,result.path]){
    missing=fs.realpathSync(p)
    assert.equal(available(),false,p)
  }
  missing=null
  assert.equal(available(),true)
})

test('the 512 handoff reports the stopped native run without consuming its checkpoint',t=>{
  const id='stage0-native-256-support-structure-v9',run='.runtime/ai-painter/native-stage0-formal-training/'+id
  if(!fs.existsSync(run+'/events/terminal.json'))return t.skip('native terminal is not installed')
  const json=p=>JSON.parse(fs.readFileSync(p)),terminal=json(run+'/terminal.json')
  if(terminal.status!=='failed_closed'||terminal.sealedPairs!==624)return t.skip('fixture is the stopped 624-pair run')
  const snapshot=JSON.parse(execFileSync(process.execPath,['scripts/run-native-stage0-formal-training.mjs','--candidate',id,'--status'],
    {encoding:'utf8',timeout:12000,windowsHide:true,maxBuffer:2*1024*1024}))
  const root=historyFixture(t)
  const n=terminal.sealedSegments,dir=run+'/segments/'+n,policy=json(snapshot.policy.path)
  const copy=p=>{
    const target=path.join(root,p)
    fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(p,target)
    return target
  }
  const update=(p,value)=>fs.writeFileSync(path.join(root,p),JSON.stringify(value))
  const projectParent=(change={})=>corrected({...snapshot,...change},root).stage1Parent
  for(const p of [snapshot.policy.path,policy.sourceRelease.path,run+'/opening.json',run+'/events/terminal.json',run+'/terminal.json',
    run+'/events/committed-'+n+'.json',dir+'/seal.json',dir+'/result.json'])copy(p)
  const stopped=projectParent()
  assert.deepEqual(stopped,{status:'blocked',sourceRelease:{sha256:policy.sourceRelease.sha256},terminalStatus:'failed_closed',stopReason:terminal.reason,committed:624,
    requiredPairs:1152,finalReload:'missing',fixedReview:'missing'})
  assert.equal(fs.existsSync(path.join(root,terminal.mostRecentSealedCheckpoint.path)),false)
  assert.equal(projectParent({terminal:null}).status,'evidence_unavailable')
  assert.equal(projectParent({latestCheckpoint:{...snapshot.latestCheckpoint,sha256:'0'.repeat(64)}}).status,'evidence_unavailable')
  assert.equal(projectParent({terminal:{...terminal,status:'training_completed_fixed_review_passed'},status:'training_completed_fixed_review_passed'}).status,'evidence_unavailable')
  const opening=run+'/opening.json'
  update(opening,{...json(opening),runId:'stage0-native-256-formal-229'})
  assert.equal(projectParent().status,'evidence_unavailable');copy(opening)
  fs.mkdirSync(path.join(root,run,'review'),{recursive:true})
  const receipt=run+'/review/receipt-24.json'
  update(receipt,{status:'stage0_quality_passed'})
  assert.equal(projectParent().status,'evidence_unavailable');fs.unlinkSync(path.join(root,receipt))
  const final=run+'/segments/48/final-readback-seal.json'
  fs.mkdirSync(path.dirname(path.join(root,final)),{recursive:true});update(final,{optimizerUpdates:0})
  assert.equal(projectParent().status,'evidence_unavailable');fs.unlinkSync(path.join(root,final))
  fs.unlinkSync(path.join(root,dir,'result.json'));assert.equal(projectParent().status,'evidence_unavailable')
  copy(dir+'/result.json');assert.deepEqual(projectParent(),stopped)
})

function historyRecords(){
  return new Map([['opening.json','opening.json'],['terminal.json','terminal.json'],['segments/13/seal.json','seal13.json']]
    .map(([logical,name])=>[historyRoot+'/'+logical,fs.readFileSync(new URL('./fixtures/native-stage0-history/'+name,import.meta.url))]))
}
function historyFixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'native-stage0-history-'))
  t.after(()=>{
    const resolved=fs.realpathSync(root),parent=fs.realpathSync(os.tmpdir()),relative=path.relative(parent,resolved)
    assert(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative));assert(path.basename(resolved).startsWith('native-stage0-history-'))
    fs.rmSync(resolved,{recursive:true})
  })
  for(const [p,b]of historyRecords()){const target=path.join(root,p);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,b)}
  return root
}
test('historical stop reads only three bound metadata records and preserves original times',()=>{
  const records=historyRecords(),calls=[]
  const result=verifyNativeStage0HistoricalStop((p,max)=>{calls.push(p);assert(records.has(p));assert.equal(max,16384);return Buffer.from(records.get(p))})
  assert.deepEqual(calls,[...records.keys()]);assert.equal(result.status,'verified')
  assert.equal(result.recordedPairs,312);assert.equal(result.recordedSegments,13)
  assert.equal(result.startedAt,'2026-11-02T23:09:02.105Z');assert.equal(result.endedAt,'2026-11-03T00:47:51.135Z')
  assert.equal(result.checkpointRevalidated,false);assert(!('hostAlive' in result));assert(!('percentage' in result));assert(!('qualificationGranted' in result))
})
test('each historical record rejects byte changes and missing data without accepting partial counts',()=>{
  for(const key of historyRecords().keys()){
    const records=historyRecords()
    assert.throws(()=>verifyNativeStage0HistoricalStop(p=>p===key?Buffer.concat([records.get(p),Buffer.from(' ')]):records.get(p)),/digest differs/)
    assert.throws(()=>verifyNativeStage0HistoricalStop(p=>{if(p===key)throw Object.assign(Error('missing'),{code:'ENOENT'});return records.get(p)}),/missing/)
  }
})
test('historical filesystem reader ignores installed model code and refuses damaged historical evidence',t=>{
  const root=historyFixture(t),source=path.join(root,'ml/ai-painter/src/ai_painter/training/dataset.py')
  fs.mkdirSync(path.dirname(source),{recursive:true});fs.writeFileSync(source,'raise RuntimeError("must never execute")')
  const before=readNativeStage0HistoricalStop(root);assert.equal(before.status,'verified')
  fs.writeFileSync(source,'different current implementation')
  const after=readNativeStage0HistoricalStop(root);assert.equal(after.status,'verified');assert.equal(after.recordedPairs,before.recordedPairs)
  fs.appendFileSync(path.join(root,historyRoot,'terminal.json'),' ')
  const rejected=readNativeStage0HistoricalStop(root);assert.equal(rejected.status,'unavailable');assert(!('recordedPairs' in rejected))
})
test('actual progress reader retains verified history when current reporter installation is absent or invalid',t=>{
  const root=historyFixture(t),moduleUrl=new URL('../../src/server/local-backup/native-stage0-training-progress.mjs',import.meta.url).href
  const code=`process.chdir(process.argv[1]);const m=await import(process.argv[2]);console.log(JSON.stringify(m.readNativeStage0TrainingProgress(process.cwd())))`
  const run=()=>JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',code,root,moduleUrl],{encoding:'utf8',windowsHide:true,timeout:15000}))
  for(const invalid of [false,true]){
    if(invalid){const p=path.join(root,'data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v1.json');fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,'{}')}
    const view=run();assert.equal(view.kind,'unavailable');assert.equal(view.historicalStop.status,'verified');assert.equal(view.historicalStop.recordedPairs,312);assert(!('committed' in view))
  }
})

const require=createRequire(import.meta.url),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),ts=require('typescript')
const componentFile=fileURLToPath(new URL('../../src/app/local-backup/progress/current-native-training.tsx',import.meta.url))
const compiled=ts.transpileModule(fs.readFileSync(componentFile,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText
const component={}
const componentDependencies={'react/jsx-runtime':require('react/jsx-runtime'),'./current-delivery.module.css':{default:{}},
  'next/link':{default:props=>React.createElement('a',props)}}
new Function('require','exports',compiled)(name=>{assert(Object.hasOwn(componentDependencies,name),'unregistered test component dependency: '+name);return componentDependencies[name]},component)
const render=data=>renderToStaticMarkup(React.createElement(component.CurrentNativeTraining,{data}))
test('V30 readback assigns both fixed reviews and each segment to its accepted continuation',()=>{
  const previous={startPair:24,runRoot:'owner-1683',previous:null}
  const signed={startPair:360,runRoot:'owner-1689',previous}
  assert.equal(segmentResumption(signed,1),null)
  for(const n of [2,9,15])assert.equal(segmentResumption(signed,n),previous)
  for(const n of [16,24,48])assert.equal(segmentResumption(signed,n),signed)
  const current={startPair:840,runRoot:'owner-1699',previous:signed}
  for(const n of [16,24,35])assert.equal(segmentResumption(current,n),signed)
  for(const n of [36,37,48])assert.equal(segmentResumption(current,n),current)
  const parent={receipt:{sha256:'seal35'},checkpoint:{sha256:'original'}}
  const migration={previous:parent.receipt,original:parent.checkpoint,checkpoint:{sha256:'migrated'}}
  assert.deepEqual(segmentParent(parent,36,migration),{receipt:parent.receipt,checkpoint:migration.checkpoint})
  assert.throws(()=>segmentParent({...parent,checkpoint:migration.checkpoint},36,migration))
  assert.throws(()=>segmentParent({...parent,receipt:{}},36,migration))
  assert.equal(segmentParent(parent,35,migration),parent)
  const next={receipt:{sha256:'seal36'},checkpoint:{sha256:'committed864'}}
  assert.equal(segmentParent(next,37,migration),next)
  for(const n of [0,49,15.5,'16'])assert.throws(()=>segmentResumption(signed,n))
})
for(const [revision,parent] of [['v30-numeric-r2',840],['v30-numeric-r4',1080]])
test(revision+' requires a lossless migration with independently reloaded history and zero updates',()=>{
  const stateDigest={rng:'rng',networks:'G/D',adamw:'D+G',history:'history',modes:'modes'}
  const counts={generator:parent,discriminator:parent},original={sha256:'original'},checkpoint={sha256:'migrated'}
  const migration={revision,original,checkpoint,stateDigest,result:{sha256:'result'}}
  const saved={checkpoint:original,stateDigest,counts,historySha256:'history'}
  const migrated={...saved,original,checkpoint,phase:'migrate',pid:41,runId:nativeReviewRuns.v30.runId,
    revision,added:{D:0,G:0},optimizerUpdates:0,beforeStates:stateDigest}
  const reloaded={...migrated,phase:'reload',pid:42,migration:migration.result}
  verifyMigrationResults(migration,saved,migrated,reloaded)
  for(const patch of [{pid:migrated.pid},{original:checkpoint},{checkpoint:original},{revision:'other'},{migration:original},
    {historySha256:'changed'},{counts:{generator:844,discriminator:845}},{stateDigest:{...stateDigest,adamw:'new'}},
    {beforeStates:{...stateDigest,rng:'new'}},{added:{D:1,G:0}},{optimizerUpdates:1}]){
    assert.throws(()=>verifyMigrationResults(migration,saved,migrated,{...reloaded,...patch}))
  }
})
test('V30 readback preserves verified historic images and reports a failed forward without presenting it as a frame',async t=>{
  const dir=nativeHistoryRoot(nativeReviewRuns.v30.runId)+'/continuations/owner-1683'
  if(!fs.existsSync(dir+'/terminal.json')||!fs.existsSync('.runtime/ai-painter/native-stage0-diagnostics/owner-1683-map164/input.json'))
    return t.skip('private V30 observation records unavailable')
  const snapshot=await readPainting()
  assert(snapshot.training.committed>=360&&snapshot.training.committed<=1152)
  assert.equal(snapshot.training.committed%24,0)
  assert(snapshot.training.losses.length>=snapshot.training.committed)
  assert.deepEqual(snapshot.frames.filter(f=>f.pair<360).map(x=>x.pair),[24,216,240,264])
  assert.match(snapshot.reasons[192],/前向阶段失败/)
  assert.equal(snapshot.reasons[48],'检查点已回收')
  if(snapshot.training.committed>=840){
    assert.equal(snapshot.frames.filter(f=>f.pair<=840).length,25)
    for(const row of [...snapshot.frames,...snapshot.training.losses])
      assert.equal(row.numericRevision,row.pair<=840?'v30-original':row.pair<=1080?'v30-numeric-r2':'v30-numeric-r4')
  }
  const latest=snapshot.frames.at(-1)
  assert(snapshot.frames.every(f=>f.inputSha256===latest.inputSha256))
  const query=Object.fromEntries(new URL(latest.prediction,'http://localhost').searchParams)
  assert.equal(createHash('sha256').update(paintingImage(query)).digest('hex'),query.sha)
  assert.throws(()=>paintingImage({...query,sha:'0'.repeat(64)}))
})
test('V30 readback accepts only the numeric eight-hour execution deadline',t=>{
  const root=historyFixture(t),now=Date.parse('2026-12-31T13:00:00Z')
  const stamp=seconds=>new Date(now+1000*seconds).toISOString()
  const signed={startPair:840,runRoot:historyRoot+'/continuations/owner-1699',
    opening:{executionId:'owner-1699',startedAtUtc:stamp(0),runDeadlineUtc:stamp(28800)}}
  fs.mkdirSync(path.join(root,signed.runRoot),{recursive:true})
  const inspect=(deadline,committedPairs=840)=>{
    fs.writeFileSync(path.join(root,signed.runRoot,'runtime-state.json'),JSON.stringify({
      executionId:'owner-1699',startedAtUtc:stamp(0),hardDeadlineUtc:stamp(28800),atUtc:stamp(1),committedPairs,
      runDeadlineUtc:stamp(deadline),status:'waiting_resources',nextCheckUtc:stamp(16)}))
    return readRecoveryState(root,signed,840,now+5000)
  }
  assert.equal(inspect(28800).nextCheckUtc,stamp(16))
  for(const bad of [28799,28801,43200])assert.equal(inspect(bad),null)
  assert.equal(inspect(28800,864),null)
})
test('V30 readback projects the resource shortfall without granting any new D/G or extending a stale wait',t=>{
  const root=historyFixture(t),now=Date.parse('2026-12-30T13:00:00Z')
  const stamp=seconds=>new Date(now+1000*seconds).toISOString()
  const signed={startPair:360,runRoot:historyRoot+'/continuations/owner-1689',
    opening:{executionId:'owner-1689',startedAtUtc:stamp(0),runDeadlineUtc:stamp(64800)}}
  fs.mkdirSync(path.join(root,signed.runRoot),{recursive:true})
  const runtime={executionId:'owner-1689',startedAtUtc:stamp(0),hardDeadlineUtc:stamp(64800),
    atUtc:stamp(1),committedPairs:360,status:'waiting_resources',nextCheckUtc:stamp(16),
    detail:'等待装载空间',shortfallBytes:222810112,estimateSeconds:20000,estimateBasis:'实测最慢段',runDeadlineUtc:stamp(43200)}
  const inspect=(patch={},delay=5)=>{
    fs.writeFileSync(path.join(root,signed.runRoot,'runtime-state.json'),JSON.stringify({...runtime,...patch}))
    return readRecoveryState(root,signed,360,now+delay*1000)
  }
  const readout=inspect()
  assert.equal(readout.status,'waiting_resources')
  assert.equal(readout.nextCheckUtc,stamp(16))
  assert.equal(readout.shortfallBytes,222810112)
  assert.equal(readout.estimateBasis,'实测最慢段')
  assert.equal(readout.estimateSeconds,20000)
  assert.equal(inspect({detail:'连续确认入口资源 2/3'}).detail,'连续确认入口资源 2/3')
  assert.equal(inspect({executionId:'owner-1683'}),null)
  assert.equal(inspect({},47).status,'stale')
  assert.equal(inspect({},47).nextCheckUtc,null)
  for(const patch of [{atUtc:stamp(6)},{runDeadlineUtc:stamp(32400)},{runDeadlineUtc:stamp(65000)},{committedPairs:384},{status:'active'}])
    assert.equal(inspect(patch),null)
  assert.equal(inspect({status:'recovering',runDeadlineUtc:stamp(54000)}).status,'recovering')
  assert.equal(inspect({status:'running',runDeadlineUtc:stamp(64800)}).status,'running')
  const view=project({...state,status:'waiting_resources',sealedPairs:360,sealedSegments:15,counts:{generator:360,discriminator:360},
    currentSegment:16,currentEpoch:8,worker:null})
  assert.equal(view.committed,360)
  assert.equal(view.pendingG,null)
  assert.equal(view.workerOwned,false)
  assert.match(render({...view,nextCheckUtc:readout.nextCheckUtc,shortfallBytes:readout.shortfallBytes}),/下次资源检测.*213 MiB/)
})
test('historical V10 rejection stays readable without V11 eligibility',async t=>{
  const id='stage0-native-256-support-structure-v10'
  if(!fs.existsSync('.runtime/ai-painter/native-stage0-formal-training/'+id+'/terminal.json'))return t.skip('V10 not sealed')
  const status=JSON.parse(execFileSync(process.execPath,['scripts/run-native-stage0-formal-training.mjs','--candidate',id,'--status'],{encoding:'utf8'}))
  const view=corrected(status,process.cwd())
  assert.equal(view.runId,id)
  assert.equal(view.stage1Parent.fixedReview,'stage0_quality_rejected')
  assert.equal(view.stage1Parent.status,'blocked')
  assert.equal(view.stage1Parent.finalReload,'recorded')
  const html=render(view)
  assert(html.includes('V10 受管采样批次')&&!html.includes('batch=v11'))
  assert.throws(()=>corrected({...status,runId:id.replace('v10','v11')},process.cwd()))
})

test('status rejects a same-length change to the installed history reader before polling',t=>{
  const file=path.resolve('src/server/local-backup/native-stage0-history.mjs')
  const read=fs.readFileSync
  let hits=0
  t.mock.method(fs,'readFileSync',function(name,...args){
    const bytes=read.call(this,name,...args)
    if(name!==file)return bytes
    hits++
    const altered=Buffer.from(bytes)
    altered[0]^=1
    return altered
  })
  const view=readNativeStage0TrainingProgress(process.cwd())
  assert.equal(hits,1)
  assert.equal(view.kind,'unavailable')
  assert.match(view.message,/无法校验/)
})

test('current delivery verifies the registered reporter and never aliases older data',async()=>{
  const root=process.cwd()
  const current=nativeReviewRuns[currentNativeBatch]
  assert(fs.existsSync(current.policy))
  const start=performance.now()
  let view=readNativeStage0TrainingProgress(root)
  while(view?.kind==='reading'&&performance.now()-start<12000){
    await new Promise(resolve=>setTimeout(resolve,100));view=readNativeStage0TrainingProgress(root)
  }
  assert.equal(view?.kind,'verified',view?.message)
  assert.equal(view.runId,current.runId)
  const consoleView=readCurrentNativeTraining(root)
  for(const field of ['runId','status','sourceTime','committed','currentSegment','hostPid','workerPid','pendingG','pendingD']){
    assert.equal(consoleView[field],view[field],field)
  }
  for(const field of ['historicalStop','links','stage1Parent','reviews','admission'])assert.equal(Object.hasOwn(consoleView,field),false)
  assert.equal(readCurrentNativeTraining(path.join(root,'tmp')),null)
  assert.equal(view.admission.length,5)
  if(view.status==='training_completed_fixed_review_failed'){
    assert.equal(view.stage1Parent.status,'blocked')
    assert.equal(view.stage1Parent.fixedReview,'stage0_quality_rejected')
    assert.equal(view.stage1Parent.finalReload,'recorded')
    assert.equal(view.stage1Parent.checkpointSha256,undefined)
  }
  const html=render(view)
  assert(html.includes(current.label))
  for(const key of nativeReviewBatches)if(key!==currentNativeBatch)assert(!html.includes('batch='+key))
})

test('historical delivery renders the installed V9 handoff through its own service status',t=>{
  const root=process.cwd(),terminal='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-support-structure-v9/terminal.json'
  if(!fs.existsSync(terminal)||JSON.parse(fs.readFileSync(terminal)).sealedPairs!==624)return t.skip('624-pair V9 stop not installed')
  const service=JSON.parse(execFileSync(process.execPath,['scripts/run-native-stage0-formal-training.mjs','--candidate',
    'stage0-native-256-support-structure-v9','--status'],{cwd:root,encoding:'utf8',timeout:12000}))
  const view=corrected(service,root)
  assert.equal(view.kind,'verified');assert.equal(view.stage1Parent.status,'blocked')
  const html=render(view)
  for(const text of ['624 / 1152','当前没有可供 512 阶段继承的父权重','缺少独立进程重新载入末轮权重的记录',
    '缺少第 24 轮固定审核结果','第 12 轮固定观察已保存 8 张图','epoch=12&amp;batch=v9','db31cac1ac7a','工单 237 已验证旧数据可读'])
    assert(html.includes(text),text)
  assert.equal(html.match(/624 \/ 1152/g)?.length,1)
  assert(!html.includes('data/world-samples'));assert(!html.includes('recovery.pt'))
  assert.deepEqual(Object.keys(view.stage1Parent.sourceRelease),['sha256'])
})

test('delivery distinguishes older and incomplete handoffs, active runs and a recorded review rejection',()=>{
  const view=project(state)
  assert(render(view).includes('这份进度记录未提供交接信息'))
  assert(render({...view,stage1Parent:{status:'evidence_unavailable'}}).includes('交接记录缺失或不一致'))
  assert(render({...view,stage1Parent:{status:'awaiting_terminal'}}).includes('等待 256 阶段产生最终训练记录'))
  const parent={status:'blocked',sourceRelease:{sha256:'1'.repeat(64)},finalReload:'recorded',fixedReview:'stage0_quality_rejected'}
  const rejected=render({...view,stage1Parent:parent})
  assert(rejected.includes('第 24 轮固定审核未通过'));assert(rejected.includes('独立进程已重新载入'))
  const complete=render({...view,stage1Parent:{...parent,status:'parent_evidence_complete',fixedReview:'stage0_quality_passed'}})
  assert(complete.includes('256 阶段的父权重证据已齐备'));assert(complete.includes('本阶段运行资格'))
})

test('final report quality, event and terminal must all agree on the same document for either verdict',()=>{
  const segmentSeal={path:'segments/48/seal.json',sha256:'c'.repeat(64)}
  const receipt={report:{sha256:'a'.repeat(64)},seal:{...segmentSeal,bytes:2185}}
  for(const passed of [false,true]){
    const terminal={lastSealed:receipt.seal,status:passed?'training_completed_fixed_review_passed':'training_completed_fixed_review_failed',
      reason:{review:receipt.report,qualityPassed:passed,checkpointEligibleForSelection:true}}
    const report={segmentSeal,qualityPassed:passed,status:passed?'stage0_quality_passed':'stage0_quality_rejected',checkpointEligibleForSelection:true}
    const event={qualityPassed:passed,review:receipt.report}
    verifyStage1FinalVerdict(terminal,receipt,report,event)
    const other={sha256:'b'.repeat(64)}
    for(const forged of [{...segmentSeal,...other},{...segmentSeal,path:'wrong'},{...segmentSeal,bytes:1},undefined])
      assert.throws(()=>verifyStage1FinalVerdict(terminal,receipt,{...report,segmentSeal:forged},event))
    assert.throws(()=>verifyStage1FinalVerdict({...terminal,lastSealed:{...receipt.seal,bytes:1}},receipt,report,event))
    for(const [r,e,z] of [[{...report,qualityPassed:!passed},event,terminal],[report,{...event,qualityPassed:!passed},terminal],
      [{...report,qualityPassed:!passed},{...event,qualityPassed:!passed},terminal],
      [report,event,{...terminal,reason:{...terminal.reason,qualityPassed:!passed}}],
      [report,{...event,review:other},terminal],[report,event,{...terminal,reason:{...terminal.reason,review:other}}]])
      assert.throws(()=>verifyStage1FinalVerdict(z,receipt,r,e))
  }
})

function historyView(){return {...verifyNativeStage0HistoricalStop(p=>historyRecords().get(p)),verifiedAtUtc:'2026-11-12T02:00:00Z'}}
test('unavailable current UI shows historical counts with explicit scope, never a live progress bar',()=>{
  const html=render({kind:'unavailable',message:'当前查询失败',historicalStop:historyView()})
  assert(html.includes('当前查询失败'));assert(html.includes('首次停机记录（历史）'));assert(html.includes('312'));assert(html.includes('不代表最新接续进度或可恢复资格'));assert(!html.includes('<progress'));assert(!html.includes('27.1%'))
})
test('missing historical evidence does not hide valid current progress or fabricate old counts',()=>{
  const html=render({...project(state),historicalStop:{status:'unavailable',message:'历史记录校验失败'}})
  assert(html.includes('历史记录校验失败'));assert(html.includes('2.1%'));assert(html.includes('<progress'));assert(!html.includes('312'))
})

function addContinuationRecords(root){
  const records=new Map([['continuations/resource-continuation-236/terminal.json','continuation-terminal.json'],
    ['segments/48/seal.json','seal48.json'],['segments/48/final-readback-seal.json','final-readback-seal.json']]
    .map(([logical,name])=>[historyRoot+'/'+logical,fs.readFileSync(new URL('./fixtures/native-stage0-history/'+name,import.meta.url))]))
  for(const [p,b]of records){const file=path.join(root,p);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,b)}
  return records
}
test('complete history retains first stop and distinguishes completed updates from failed fixed review',t=>{
  const root=historyFixture(t);addContinuationRecords(root)
  const history=readNativeStage0HistoricalStop(root)
  assert.equal(history.status,'verified');assert.equal(history.recordedPairs,312)
  assert.equal(history.continuation.status,'verified');assert.equal(history.continuation.recordedPairs,1152)
  assert.equal(history.continuation.runStatus,'training_completed_fixed_review_failed')
  assert.equal(history.continuation.endedAt,'2026-11-03T07:01:29.622Z')
  assert.equal(history.continuation.checkpointRevalidated,false);assert.equal(history.continuation.reviewRecomputed,false)
  const html=render({kind:'unavailable',message:'当前查询不可用',historicalStop:history})
  assert(html.includes('312'));assert(html.includes('1152'));assert(html.includes('训练完成，固定审核未通过'))
  assert(!html.includes('<progress'));assert(!html.includes('100%'));assert(html.includes('不代表模型能力通过或当前正在训练'))
})
test('each damaged or missing continuation record is rejected without discarding first-stop evidence',t=>{
  const root=historyFixture(t),records=addContinuationRecords(root)
  for(const [p,raw]of records){
    const file=path.join(root,p)
    fs.writeFileSync(file,Buffer.concat([raw,Buffer.from(' ')]))
    let view=readNativeStage0HistoricalStop(root)
    assert.equal(view.status,'verified');assert.equal(view.recordedPairs,312);assert.equal(view.continuation.status,'unavailable')
    assert(!('recordedPairs' in view.continuation))
    fs.unlinkSync(file)
    view=readNativeStage0HistoricalStop(root);assert.equal(view.status,'verified');assert.equal(view.continuation.status,'unavailable')
    fs.writeFileSync(file,raw)
    assert.equal(readNativeStage0HistoricalStop(root).continuation.status,'verified')
  }
})
test('corrected input admission never borrows the previous training count, status or review',()=>{
  const report={runId:'stage0-native-256-support-structure-v9',phase:'train',status:'not_started',
    startedAtUtc:null,sealedPairs:0,snapshotAtUtc:at,source:'local_native_stage0_service',
    qualifications:{cpu:'completed','gpu-first24':'reserved','gpu-last24':null,pair:null,restore:null}}
  const view=corrected(report),html=render(view)
  assert.equal(view.committed,0);assert.equal(view.percentage,0)
  assert(html.includes('V9 修正数据批次')&&html.includes('已登记，尚无结果')&&html.includes('48 张训练图读取'))
  assert(!html.includes('native-stage0-review?epoch='))
  const sealed=render({...view,reviews:[{epoch:12,rows:8,reviewAvailable:true,eligibility:'observation'}]})
  assert(sealed.includes('native-stage0-review?epoch=12&amp;batch=v9'))
  const next=corrected({...report,runId:'stage0-native-256-support-structure-v10'})
  const nextReview=render({...next,reviews:[{epoch:12,rows:8,reviewAvailable:true,eligibility:'observation'}]})
  assert(nextReview.includes('native-stage0-review?epoch=12&amp;batch=v10')&&!nextReview.includes('batch=v9'))
  for(const reviewBatch of [undefined,view.reviewBatch]){
    const invalid=render({...next,reviewBatch,reviews:[{epoch:12,rows:8,reviewAvailable:true,eligibility:'observation'}]})
    assert(!invalid.includes('native-stage0-review?epoch='))
  }
  const old=render({...project(state),reviews:[{epoch:12,rows:8,reviewAvailable:true,eligibility:'observation'}]})
  assert(old.includes('native-stage0-review?epoch=12')&&!old.includes('batch=v9'))
  assert.throws(()=>corrected({...report,runId}))
  assert.throws(()=>corrected({...report,sealedPairs:96}))
  assert.throws(()=>corrected({...report,qualifications:{...report.qualifications,restore:'completed'}}))
  assert.throws(()=>corrected({...report,qualifications:{...report.qualifications,cpu:'passed'}}))
  assert.throws(()=>corrected({...state,runId:report.runId,qualifications:report.qualifications}))
})

test('valid current progress remains visible when the continuation history cannot be verified',()=>{
  const history={...historyView(),continuation:{status:'unavailable',message:'接续终态校验失败'}}
  const html=render({...project(state),historicalStop:history})
  assert(html.includes('2.1%'));assert(html.includes('312'));assert(html.includes('接续终态校验失败'));assert(!html.includes('1152 对更新、48'))
})

test('V9 requires matching terminal, ticket, worker and host evidence for each telemetry timeout',t=>{
  const root=historyFixture(t),id='stage0-native-256-support-structure-v9'
  const policy={path:'data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v9.json',
    sha256:'aae63fc1f8196bf0b804633a733e7213236239b486be9601fa1f86c0b1e29a50'}
  const run='.runtime/ai-painter/native-stage0-formal-training/'+id,reason='owned worker failed or cleanup unconfirmed'
  const detail="Command '['nvidia-smi', '--query-gpu=uuid,memory.total,memory.used,memory.free,temperature.gpu', '--format=csv,noheader,nounits']' timed out after 4 seconds"
  const stamp=i=>new Date(Date.UTC(2026,0,1,1,0,i)).toISOString()
  for(const n of [2,30]){
    const dir=run+'/segments/'+String(n).padStart(2,'0'),committed=(n-1)*24,pid=100+n
    const counts={D:committed+4,G:committed+4}
    const worker={atUtc:stamp(5),pid,segment:n,errorType:'TimeoutExpired',detail}
    const terminal={runId:id,phase:'train',status:'failed_closed',reason,atUtc:stamp(6),reservedSegments:n,
      sealedSegments:n-1,sealedPairs:committed,unconfirmedSegment:n}
    const ticket={runId:id,phase:'train',segment:n,policySha256:policy.sha256,ownerRunnerPid:10,
      startPair:committed,endPair:n*24,issuedAtUtc:stamp(1),segmentDeadlineUtc:stamp(20)}
    const stderr='subprocess.TimeoutExpired: '+detail+'\n'
    const owner={ok:false,code:1,reason,stderr,receipt:{proof:{rootPid:pid,exitCode:1,rootCreationDateUtc:stamp(2),stderrBytes:Buffer.byteLength(stderr)}}}
    const pair={atUtc:stamp(4),errorType:'TimeoutExpired',firstError:detail,officialSegmentCommitted:false,completedInMemory:counts}
    const heartbeat={runId:id,segment:n,workerPid:pid,utc:stamp(3),completedInMemory:counts}
    const files=new Map([[dir+'/heartbeat.json',heartbeat],[run+'/terminal.json',terminal],[dir+'/ticket.json',ticket],[dir+'/worker-failure.json',worker],
      [dir+'/pair-failure.json',pair],[dir+'/ownership.json',owner]])
    const write=(p,v)=>fs.writeFileSync(path.join(root,p),JSON.stringify(v))
    fs.mkdirSync(path.join(root,dir),{recursive:true})
    for(const [p,v] of files)write(p,v)
    const workerPath=dir+'/worker-failure.json'
    const mark=v=>({path:workerPath,bytes:Buffer.byteLength(JSON.stringify(v)),sha256:createHash('sha256').update(JSON.stringify(v)).digest('hex')})
    const report={...state,runId:id,status:terminal.status,sourceRunRoot:run,policy,currentSegment:n,currentEpoch:Math.ceil(n/2),
      sealedSegments:n-1,sealedPairs:committed,counts:{generator:committed,discriminator:committed},
      startedAtUtc:stamp(0),endedAtUtc:stamp(6),snapshotAtUtc:stamp(7),lastSegmentTicket:ticket,terminal,firstFailure:mark(worker),
      qualifications:Object.fromEntries(['cpu','gpu-first24','gpu-last24','pair','restore'].map(name=>[name,'completed'])),
      host:{pid:10,alive:false},worker:{currentlyOwned:false,heartbeat}}
    const project=patch=>corrected({...report,...patch},root)
    const fallback=patch=>{
      const v=project(patch);assert.equal(v.reason,reason)
      assert.deepEqual([v.committed,v.segments,v.pendingD,v.pendingG],[committed,n-1,4,4])
    }
    assert.match(render(project({})),new RegExp('第 '+n+' 段.*nvidia-smi.*4 秒'))
    assert.deepEqual([project({}).committed,project({}).pendingG],[committed,4])
    for(const [p,v] of files){
      fs.unlinkSync(path.join(root,p));fallback({});write(p,v)
    }
    fs.appendFileSync(path.join(root,workerPath),' ');fallback({});write(workerPath,worker)
    for(const detail of ['unrelated error',worker.detail.replace('4 seconds','8 seconds'),worker.detail.replace('memory.free','memory.other')]){
      const forged={...worker,detail};write(workerPath,forged);fallback({firstFailure:mark(forged)})
    }
    write(workerPath,worker)
    write(dir+'/ownership.json',{...owner,stderr:'different failure'});fallback({});write(dir+'/ownership.json',owner)
    write(dir+'/pair-failure.json',{...pair,firstError:'different failure'});fallback({});write(dir+'/pair-failure.json',pair)
    for(const patch of [{sourceRunRoot:historyRoot},{sourceRunRoot:run+'/../'+id},{snapshotAtUtc:stamp(1)},
      {firstFailure:{...report.firstFailure,path:dir+'/../worker-failure.json'}},
      {firstFailure:{...report.firstFailure,sha256:'0'.repeat(64)}},{firstFailure:{...report.firstFailure,bytes:1}},
      {lastSegmentTicket:{...ticket,ownerRunnerPid:1}},{terminal:{...terminal,unconfirmedSegment:n+1}},
      {worker:{...report.worker,heartbeat:{...report.worker.heartbeat,workerPid:1}}}])fallback(patch)
    assert.throws(()=>project({runId}));assert.throws(()=>project({policy:state.policy}))
    // All bytes remain valid behind the redirected directory; traversal must still fail closed.
    const canonical=path.join(root,dir),redirected=canonical+'-fixture'
    fs.renameSync(canonical,redirected)
    fs.symlinkSync(redirected,canonical,process.platform==='win32'?'junction':'dir')
    try{fallback({})}finally{fs.unlinkSync(canonical);fs.renameSync(redirected,canonical)}
  }
})

test('terminal failure detail requires the signed attempt, matching seal and confirmed cleanup',async t=>{
  const {readSignedResumption}=await import('../../src/server/local-backup/native-stage0-v30-recovery-status.mjs')
  const {gradientStop}=await import('../../src/server/local-backup/native-stage0-failure-detail.mjs')
  const batch=nativeReviewRuns.v30,here=process.cwd()
  const file='.runtime/ai-painter/native-stage0-formal-training/'+batch.runId+'/continuations/owner-1689/replacements/owner-1689-1-terminal.json'
  if(!fs.existsSync(file))return t.skip('no local replacement terminal')
  const latest=readSignedResumption(here,batch),signed=segmentResumption(latest,35),terminal=JSON.parse(fs.readFileSync(file))
  const actual=gradientStop(here,terminal,signed)
  if(terminal.status==='failed_closed'&&terminal.unconfirmedSegment===36){
    assert.match(actual,/参数 108.*D 5、G 4 未提交.*840 对/)
    const {training}=await readPainting()
    if(latest===signed){
      assert.equal(training.detail,actual)
      assert.deepEqual([training.D,training.G,training.committed,training.segment,training.nextCommit],[845,844,840,36,null])
    }else{
      assert(training.committed>=840)
      assert.equal(training.numericRevision,latest.startPair===1080?'v30-numeric-r4':'v30-numeric-r2')
      if(latest.startPair===1080){
        const prior=segmentResumption(latest,45)
        assert.equal(prior.startPair,840)
        assert.match(gradientStop(here,prior.archived,prior),/参数 4.*D 13、G 12 未提交.*1080 对/)
        assert.equal(segmentResumption(latest,46),latest)
        assert(training.committed>=1080)
      }
    }
  }
  assert.equal(gradientStop(here,{...terminal,sealedPairs:0},signed),null)
  assert.equal(gradientStop(here,terminal,{...signed,clockAccepted:false}),null)
})
