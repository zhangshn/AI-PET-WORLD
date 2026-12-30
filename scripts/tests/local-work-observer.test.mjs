import { installWorkFixtures, withWorkFileIdentity } from './helpers/work-evidence-file-identity.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as delay } from 'node:timers/promises'
import { hash } from '../../src/server/local-backup/contracts.mjs'
import { initializeStore,createStore } from '../../src/server/local-backup/store.mjs'
import { createWorkProducersForIsolatedTests } from '../../src/server/local-backup/work-producers.mjs'
import { createWorkObserver } from '../../src/server/local-backup/work-observer.mjs'

const REG='.runtime/ai-painter/current-execution-registry',SOURCE='ai-painter-registry-v1'
const fixtures=installWorkFixtures(test,'observerFixture')

function fixture(t) {
  const root=fixtures.create(t)
  fs.mkdirSync(path.join(root,REG),{recursive:true})
  fs.mkdirSync(path.join(root,'docs/game-world-generation'),{recursive:true})
  fs.writeFileSync(path.join(root,'docs/game-world-generation/CURRENT_EXECUTION_GUIDE_20260710.md'),'| 2 | 训练 |\n')
  const moduleRoot=path.join(root,'.runtime/local-backup')
  initializeStore(moduleRoot,{schemaVersion:'local_backup_inventory_v1',observedAtUtc:'2026-10-21T19:00:00Z',coverageComplete:false,totalBytes:null,totalFiles:null,categoriesOverlap:true})
  const store=createStore(moduleRoot),file=logical=>path.join(root,logical)
  const write=(logical,value)=>{
    fs.mkdirSync(path.dirname(file(logical)),{recursive:true})
    const bytes=Buffer.from(JSON.stringify(value));fs.writeFileSync(file(logical),bytes)
    return {path:logical,sha256:hash(bytes)}
  }
  const db=new DatabaseSync(file(REG+'/registry.sqlite'))
  db.exec('CREATE TABLE registry_revisions(registry_revision INTEGER PRIMARY KEY,event_sequence INTEGER,transaction_id TEXT,current_sha256 TEXT,run_id TEXT,task_id TEXT); CREATE TABLE registry_transactions(transaction_id TEXT PRIMARY KEY,status TEXT,current_sha256 TEXT)');db.close()
  function commit(revision,{research=null,failed=false,at='2026-10-25T16:00:00.123456+00:00',publish=true}={}) {
    const runId=research?.runId??'RUN-'+revision,transactionId='tx-'+revision
    const executionPackage=write('.runtime/ai-painter/fixture/'+runId+'/package.json',{schemaVersion:'ai-painter-autonomous-closed-loop-package-v1',packageIdentity:'PKG-'+revision})
    const terminal=write('.runtime/ai-painter/fixture/'+runId+'/terminal.json',{
      schema:'object-support-structure-quality-worker-terminal-v1',runId,packageId:'PKG-'+revision,executionPackage,
      status:failed?'failed_closed':'training_completed_review_pending',executionState:failed?'failed_closed':'completed',recordedAtUtc:at})
    const head={schemaVersion:'ai-painter-current-execution-registry-v1',writerIdentity:'local_ai_capability_lifecycle_orchestrator',
      registryRevision:revision,eventSequence:revision,transactionId,runId,taskId:runId,latestTrainingTerminal:{...terminal,runId},terminalEvidence:null}
    if(research)Object.assign(head,{taskKind:'bounded_train_only_learning_capacity_experiment',
      latestTrainingTerminal:null,terminalEvidence:research.evidence})
    const staged=write(REG+'/transactions/'+transactionId+'/current.staged.json',head)
    const tx=write(REG+'/transactions/'+transactionId+'/transaction.json',{schemaVersion:'ai-painter-current-execution-registry-transaction-v1',status:'committed',transactionId,registryRevision:revision,eventSequence:revision,currentSha256:staged.sha256})
    const database=new DatabaseSync(file(REG+'/registry.sqlite'))
    try{database.prepare('INSERT INTO registry_revisions VALUES(?,?,?,?,?,?)').run(revision,revision,transactionId,staged.sha256,runId,runId);database.prepare('INSERT INTO registry_transactions VALUES(?,?,?)').run(transactionId,'committed',staged.sha256)}finally{database.close()}
    const event={schemaVersion:'ai-painter-current-execution-registry-event-v1',registryRevision:revision,eventSequence:revision,transactionId,currentSha256:staged.sha256,runId,taskId:runId}
    fs.appendFileSync(file(REG+'/events.jsonl'),JSON.stringify(event)+'\n')
    if(publish) {
      write(REG+'/current.json',head)
    }
    return {head,staged,terminal,tx,event}
  }
  // Exercise the existing durable verifier as well as exact transaction reads;
  // the private source has no live training process and never launches one.
  const reader=async()=>({ok:false,errorCode:'registry_active_execution_process_not_active'})
  const make=options=>createWorkProducersForIsolatedTests({projectRoot:root,store,readRegistry:reader,...options})
  const notify=()=>fs.appendFileSync(file(REG+'/events.jsonl'),'\n')
  const rows=ctx=>ctx.ledger.events(new URLSearchParams({limit:'50'})).records
  return {root,file,write,commit,make,notify,rows,store}
}
test('observer fixtures only release verified test-owned directories after successful disposal',t=>{
  const f=fixture(t)
  const owned=fixtures.identity(t)
  assert.equal(fixtures.verify(owned).owned,fs.realpathSync.native(f.root))
  assert.throws(()=>fixtures.verify({...owned,ino:owned.ino+1n}),assert.AssertionError)
  const marker=f.file('.local-work-private-fixture')
  fs.writeFileSync(marker,'unexpected')
  try{assert.throws(()=>fixtures.verify(owned),assert.AssertionError)}
  finally{fs.writeFileSync(marker,'local-work-test-only')}
  t.after(()=>assert(fs.existsSync(marker)))
})

async function until(predicate) {
  const deadline=Date.now()+7000
  while(!predicate()){assert(Date.now()<deadline,'observer delivery deadline exceeded');await delay(15)}
}
function start(t,ctx) {const observer=createWorkObserver(ctx);t.after(()=>observer.dispose());return observer}

test('native watcher delivers a new terminal past missing ancient snapshots; exact 544/546 replay never claims full history',async t=>{
  const f=fixture(t),ancient=f.commit(1);fs.unlinkSync(f.file(ancient.staged.path))
  f.commit(544,{publish:false,at:'2026-10-20T15:59:59.123456+00:00'})
  f.commit(546,{failed:true})
  const ctx=f.make(),observer=start(t,ctx)
  await observer.ready
  assert.equal(ctx.getState(SOURCE).cursor,0);assert.equal(ctx.getState(SOURCE).liveCursor,546)
  assert.equal(ctx.getState(SOURCE).coverage.historyFailure.revision,1)
  assert.equal(f.rows(ctx).length,1);assert.equal(f.rows(ctx)[0].executionResult,'failed')
  const replay=await ctx.observeCommittedRegistry({replayRevisions:[544,546]})
  assert.equal(replay.recorded,true);assert.deepEqual(replay.coverage.exactReplayRevisions,[544,546])
  assert.equal(replay.coverage.historyThroughRevision,0);assert.equal(replay.coverage.complete,false)
  assert.equal(f.rows(ctx).length,2)
  const late=f.rows(ctx).find(e=>e.runId==='RUN-544')
  assert.equal(late.workDateAsiaShanghai,'2026-10-20');assert.equal(late.originalEventAtUtc,'2026-10-20T15:59:59.123456+00:00')
  const noScan=fs.readdirSync;fs.readdirSync=()=>{throw Error('source_directory_scan_forbidden')}
  try {
    f.commit(547)
    await until(()=>ctx.getState(SOURCE).liveCursor===547)
  }finally{fs.readdirSync=noScan}
  assert.equal(f.rows(ctx).length,3);assert.equal(ctx.getState(SOURCE).cursor,0)
  assert.equal(ctx.getState(SOURCE).status,'partial');assert.equal(ctx.getState(SOURCE).coverage.historyFailure.revision,1)
  f.notify();f.notify();await delay(100);assert.equal(f.rows(ctx).length,3)
  assert.equal(ctx.ledger.summary(new URLSearchParams()).records.reduce((n,r)=>n+r.executionEnded,0),3)
  observer.dispose();const restarted=f.make(),next=start(t,restarted);await next.ready
  assert.equal(f.rows(restarted).length,3);assert.equal(restarted.getState(SOURCE).liveCursor,547)
})

test('a live conflict holds its contiguous cursor while newer confirmed facts survive restart and late repair',async t=>{
  const f=fixture(t),ancient=f.commit(1);fs.unlinkSync(f.file(ancient.staged.path));f.commit(2)
  const ctx=f.make(),observer=start(t,ctx);await observer.ready
  const broken=f.commit(3),bytes=fs.readFileSync(f.file(broken.terminal.path))
  fs.appendFileSync(f.file(broken.terminal.path),' ');f.commit(4,{failed:true})
  await until(()=>ctx.getState(SOURCE).latestConfirmedRevision===4)
  assert.equal(ctx.getState(SOURCE).liveCursor,2);assert.equal(ctx.getState(SOURCE).coverage.liveFailure.revision,3)
  assert.equal(f.rows(ctx).length,2);assert.equal(f.rows(ctx).find(e=>e.runId==='RUN-4').executionResult,'failed')
  observer.dispose();const reopened=f.make(),next=start(t,reopened);await next.ready
  assert.equal(reopened.getState(SOURCE).liveCursor,2);assert.equal(f.rows(reopened).length,2)
  fs.writeFileSync(f.file(broken.terminal.path),bytes);f.notify()
  await until(()=>reopened.getState(SOURCE).liveCursor===4)
  assert.equal(f.rows(reopened).length,3);assert.equal(reopened.getState(SOURCE).cursor,0)
  assert.equal(reopened.getState(SOURCE).coverage.liveFailure,null)
})

test('failed first SQLite append retains bootstrap boundary so restart catches the old terminal after head changes',async t=>{
  const f=fixture(t),ancient=f.commit(1);fs.unlinkSync(f.file(ancient.staged.path));f.commit(2)
  let fail=true
  const store={...f.store,write(fn){if(fail)throw Error('fixture_ledger_write_failed');return f.store.write(fn)}}
  const ctx=f.make({store}),observer=start(t,ctx);await observer.ready
  assert.equal(f.rows(ctx).length,0);assert.equal(ctx.getState(SOURCE).liveCursor,1)
  assert.equal(ctx.getState(SOURCE).liveStartRevision,2);assert.equal(ctx.getState(SOURCE).latestConfirmedRevision,null)
  observer.dispose();f.commit(3);fail=false
  const restarted=f.make({store}),next=start(t,restarted);await next.ready
  assert.equal(restarted.getState(SOURCE).liveCursor,3)
  assert.deepEqual(f.rows(restarted).map(e=>e.runId).sort(),['RUN-2','RUN-3'])
  assert.equal(restarted.getState(SOURCE).coverage.historyFailure.revision,1)
})

test('notifications received during an asynchronous read cannot swallow a newer committed head',async t=>{
  const f=fixture(t);f.commit(1)
  let release,entered,block=false
  const entry=new Promise(resolve=>{entered=resolve})
  const gate=new Promise(resolve=>{release=resolve})
  const ctx=f.make({readRegistry:async()=>{
    const head=JSON.parse(fs.readFileSync(f.file(REG+'/current.json'),'utf8'))
    if(block){block=false;entered();await gate}
    return {ok:true,status:'verified',registry:head}
  }})
  const observer=start(t,ctx);await observer.ready
  block=true;f.commit(2);await entry
  f.commit(3,{failed:true});await delay(30);release()
  await until(()=>ctx.getState(SOURCE).liveCursor===3)
  assert.deepEqual(f.rows(ctx).map(e=>e.runId).sort(),['RUN-1','RUN-2','RUN-3'])
  assert.equal(ctx.getState(SOURCE).coverage.liveBacklog,0)
})

test('startup drains multiple live batches without a CLI, new notification, timer or historical scan',async t=>{
  const f=fixture(t),old=f.commit(1);fs.unlinkSync(f.file(old.staged.path));f.commit(2)
  const ctx=f.make();assert.equal((await ctx.observeCommittedRegistry()).recorded,true)
  for(let i=3;i<=37;i++)f.commit(i,{failed:i%2===0})
  const observer=start(t,ctx);await observer.ready
  // ready covers one bounded turn; queued setImmediate turns drain the remaining backlog.
  await until(()=>ctx.getState(SOURCE).liveCursor===37)
  assert.equal(ctx.getState(SOURCE).liveCursor,37);assert.equal(ctx.getState(SOURCE).cursor,0)
  assert.equal(f.rows(ctx).length,36)
  assert.equal(ctx.ledger.summary(new URLSearchParams()).records.reduce((n,r)=>n+r.executionEnded,0),36)
  assert.equal(ctx.ledger.summary(new URLSearchParams()).records.reduce((n,r)=>n+r.failed,0),17)
})

test('missing SQLite revisions and transaction conflicts are explicit gaps, never skipped by replay or live catch-up',async t=>{
  const f=fixture(t);f.commit(1);const ctx=f.make();await ctx.observeCommittedRegistry()
  f.commit(3)
  const result=await ctx.observeCommittedRegistry()
  assert.equal(result.recorded,false);assert.equal(result.coverage.liveFailure.reasonCode,'work_registry_revision_gap')
  assert.equal(result.coverage.liveFailure.revision,2);assert.equal(ctx.getState(SOURCE).liveCursor,1)
  assert.equal(ctx.getState(SOURCE).latestConfirmedRevision,3);assert.equal(f.rows(ctx).length,2)
  const bad=await ctx.observeCommittedRegistry({replayRevisions:[2]})
  assert.equal(bad.recorded,false);assert.equal(bad.coverage.replayFailure.revision,2)
  assert.equal(f.rows(ctx).length,2)
  const binding=f.commit(2,{publish:false})
  f.write(binding.tx.path,{schemaVersion:'ai-painter-current-execution-registry-transaction-v1',status:'committed',transactionId:'wrong-tx'})
  const conflict=await ctx.observeCommittedRegistry({replayRevisions:[2]})
  assert.equal(conflict.recorded,false);assert.equal(conflict.coverage.replayFailure.reasonCode,'work_registry_transaction_conflict')
  assert.equal(ctx.getState(SOURCE).liveCursor,1);assert.equal(f.rows(ctx).length,2)
})

test('missing historical registry event blocks history but not an independently verified live head',async t=>{
  const f=fixture(t),old=f.commit(1),latest=f.commit(2)
  fs.writeFileSync(f.file(REG+'/events.jsonl'),JSON.stringify(latest.event)+'\n')
  const ctx=f.make(),observer=start(t,ctx);await observer.ready
  assert.equal(ctx.getState(SOURCE).cursor,0);assert.equal(ctx.getState(SOURCE).liveCursor,2)
  assert.equal(ctx.getState(SOURCE).coverage.historyFailure.reasonCode,'work_registry_event_conflict')
  assert.equal(f.rows(ctx).length,1);assert.equal(f.rows(ctx)[0].runId,'RUN-2')
  fs.writeFileSync(f.file(REG+'/events.jsonl'),JSON.stringify(old.event)+'\n'+JSON.stringify(latest.event)+'\n')
  await until(()=>ctx.getState(SOURCE).cursor===2)
  assert.equal(f.rows(ctx).length,2)
})

test('legacy liveCursor zero without a live origin starts an explicit new lane rather than inheriting the old historical gap',async t=>{
  const f=fixture(t),old=f.commit(1);fs.unlinkSync(f.file(old.staged.path));f.commit(2)
  const ctx=f.make();ctx.saveState(SOURCE,{cursor:0,liveCursor:0})
  const observer=start(t,ctx);await observer.ready
  assert.equal(ctx.getState(SOURCE).cursor,0);assert.equal(ctx.getState(SOURCE).liveStartRevision,2)
  assert.equal(ctx.getState(SOURCE).liveCursor,2)
  assert.equal(ctx.getState(SOURCE).legacyLiveBoundary.previousLiveCursor,0)
  f.commit(3);await until(()=>ctx.getState(SOURCE).liveCursor===3)
  assert.equal(f.rows(ctx).length,2);assert.equal(ctx.getState(SOURCE).coverage.complete,false)
})

for(const lane of ['durable-head','consumer'])for(const scenario of ['stable','file-replaced','device-replaced'])test(`work observer exact source identity ${lane}/${scenario}`,async t=>{
 const f=fixture(t),{head}=f.commit(1),ctx=f.make(lane==='consumer'?{readRegistry:async()=>({ok:true,status:'verified',registry:head})}:{}),before=ctx.getState(SOURCE),file=f.file(REG+'/events.jsonl'),original=fs.readFileSync(file)
 const result = await withWorkFileIdentity(t, file, scenario, () => ctx.observeCommittedRegistry({limit:1}))
 assert.equal(result.recorded,scenario==='stable',JSON.stringify(result))
 if(scenario==='stable'){assert.equal(f.rows(ctx).length,1);assert.equal(ctx.getState(SOURCE).liveCursor,1)}
 else{assert.equal(result.reasonCode,'work_registry_events_changed');assert.equal(f.rows(ctx).length,0);const after=ctx.getState(SOURCE);assert.equal(after.cursor??0,before.cursor??0);assert.equal(after.liveCursor??null,before.liveCursor??null)}
 assert.deepEqual(fs.readFileSync(file),original)
})


test('observer ready yields after four bounded batches and schedules remaining backlog',async t=>{
  const f=fixture(t);let calls=0
  const context={runtime:path.join(f.root,'.runtime'),async observeCommittedRegistry(){calls++;assert(calls<=9);return{processed:1,coverage:{liveBacklog:9-calls,liveFailure:null}}},failure(_source,error){assert.fail(error)}}
  const observer=start(t,context);await observer.ready
  assert.equal(calls,4,'ready must not remove the bounded turn limit')
  await until(()=>calls===9)
  assert.equal(calls,9,'remaining backlog drains without new source events')
})


for(const lane of ['durable-head','consumer'])for(const mode of ['error-and-close','undefined-and-close','null-and-close','false-and-close','read-only','close-only'])test(`work registry close errors ${lane}/${mode}`,async t=>{
  const f=fixture(t),{head}=f.commit(1),ctx=f.make(lane==='consumer'?{readRegistry:async()=>({ok:true,status:'verified',registry:head})}:{})
  const source=f.file(REG+'/registry.sqlite'),sourceBytes=fs.readFileSync(source),before=ctx.getState(SOURCE)
  const primary=mode.startsWith('undefined')?undefined:mode.startsWith('null')?null:mode.startsWith('false')?false:Object.freeze(new Error('work_fixture_read_failure'))
  const secondary=Object.freeze(new Error('work_fixture_close_failure')),hasRead=mode!=='close-only',hasClose=mode!=='read-only'
  const nativePrepare=DatabaseSync.prototype.prepare,nativeClose=DatabaseSync.prototype.close,matched=new WeakSet();let closes=0,reads=0,result
  const mocks=[t.mock.method(DatabaseSync.prototype,'prepare',function(sql,...args){
    const match=lane==='durable-head'?sql==='SELECT * FROM registry_revisions WHERE registry_revision=?':sql.startsWith('SELECT r.*,t.status AS transaction_status')
    if(match){matched.add(this);reads++;if(hasRead)throw primary}
    return nativePrepare.call(this,sql,...args)
  }),t.mock.method(DatabaseSync.prototype,'close',function(...args){
    const value=nativeClose.apply(this,args);if(matched.has(this)){closes++;if(hasClose)throw secondary}return value
  })]
  try{result=await ctx.observeCommittedRegistry({limit:1})}finally{for(const mock of mocks.reverse())mock.mock.restore()}
  const expected=hasRead?(primary instanceof Error?primary.message:'work_recording_unavailable'):secondary.message
  assert.equal(result.recorded,false);assert.equal(result.reasonCode,expected);assert.equal(ctx.getState(SOURCE).reasonCode,expected)
  assert.equal(reads,1);assert.equal(closes,1);assert.deepEqual(fs.readFileSync(source),sourceBytes)
  const failureRoot=f.file('.runtime/local-backup/work-recording/failures')
  const receipts=fs.readdirSync(failureRoot).map(name=>JSON.parse(fs.readFileSync(path.join(failureRoot,name),'utf8')))
  assert.equal(receipts.length,Number(hasRead)+Number(hasClose))
  assert.deepEqual(receipts.map(r=>r.reasonCode).sort(),[...(hasRead?[expected]:[]),...(hasClose?[secondary.message]:[])].sort())
  for(const receipt of receipts){assert.equal(receipt.businessRetried,false);assert.equal(receipt.sourceId,SOURCE)}
  const committed=lane==='consumer'&&!hasRead
  assert.equal(result.eventIds.length,committed?1:0);assert.equal(f.rows(ctx).length,committed?1:0)
  if(committed){assert.equal(ctx.ledger.find(result.eventIds[0]).runId,'RUN-1');assert.equal(ctx.getState(SOURCE).cursor,1)}
  else{assert.equal(ctx.getState(SOURCE).cursor??0,before.cursor??0);assert.equal(ctx.getState(SOURCE).liveCursor??null,before.liveCursor??null)}
  const recovered=await ctx.observeCommittedRegistry({limit:1});assert.equal(recovered.recorded,true,JSON.stringify(recovered));assert.equal(f.rows(ctx).length,1)
  if(committed)assert.deepEqual(recovered.eventIds,result.eventIds)
  assert.deepEqual(fs.readFileSync(source),sourceBytes)
})

test('work registry close errors preserve committed IDs after checkpoint failure and retry without duplicate events',async t=>{
  const f=fixture(t),{head}=f.commit(1),ctx=f.make({readRegistry:async()=>({ok:true,status:'verified',registry:head})})
  const nativePrepare=DatabaseSync.prototype.prepare,nativeClose=DatabaseSync.prototype.close,nativeRename=fs.renameSync,matched=new WeakSet()
  const source=f.file(REG+'/registry.sqlite'),sourceBytes=fs.readFileSync(source),statePath=f.file('.runtime/local-backup/work-recording/sources/'+SOURCE+'.json')
  let saves=0,closes=0,result
  const mocks=[t.mock.method(DatabaseSync.prototype,'prepare',function(sql,...args){if(sql.startsWith('SELECT r.*,t.status AS transaction_status'))matched.add(this);return nativePrepare.call(this,sql,...args)}),
    t.mock.method(DatabaseSync.prototype,'close',function(...args){const value=nativeClose.apply(this,args);if(matched.has(this)){closes++;throw new Error('work_fixture_close_failure')}return value}),
    t.mock.method(fs,'renameSync',function(from,to){if(to===statePath&&++saves===4)throw new Error('work_fixture_checkpoint_failure');return nativeRename.call(this,from,to)})]
  try{result=await ctx.observeCommittedRegistry({limit:1})}finally{for(const mock of mocks.reverse())mock.mock.restore()}
  assert.equal(result.recorded,false);assert.equal(result.reasonCode,'work_fixture_checkpoint_failure');assert.equal(closes,1)
  assert.equal(result.eventIds.length,1);assert.equal(ctx.ledger.find(result.eventIds[0]).runId,'RUN-1');assert.equal(f.rows(ctx).length,1)
  assert.equal(ctx.getState(SOURCE).reasonCode,'work_fixture_checkpoint_failure');assert.equal(ctx.getState(SOURCE).cursor,0);assert.equal(ctx.getState(SOURCE).liveCursor,1)
  const failureRoot=f.file('.runtime/local-backup/work-recording/failures'),receipts=fs.readdirSync(failureRoot).map(n=>JSON.parse(fs.readFileSync(path.join(failureRoot,n),'utf8')))
  assert.deepEqual(receipts.map(r=>r.reasonCode).sort(),['work_fixture_checkpoint_failure','work_fixture_close_failure'])
  const recovered=await ctx.observeCommittedRegistry({limit:1});assert.equal(recovered.recorded,true);assert.deepEqual(recovered.eventIds,result.eventIds);assert.equal(f.rows(ctx).length,1);assert.equal(ctx.getState(SOURCE).cursor,1)
  assert.deepEqual(fs.readFileSync(source),sourceBytes)
})

test('work registry close errors preserve real durable identity conflict and close failure receipts',async t=>{
  const f=fixture(t);f.commit(1)
  const source=f.file(REG+'/registry.sqlite'),db=new DatabaseSync(source);db.exec("UPDATE registry_revisions SET current_sha256='wrong'");db.close()
  const sourceBytes=fs.readFileSync(source),ctx=f.make(),nativePrepare=DatabaseSync.prototype.prepare,nativeClose=DatabaseSync.prototype.close,matched=new WeakSet();let closes=0,result
  const mocks=[t.mock.method(DatabaseSync.prototype,'prepare',function(sql,...args){if(sql==='SELECT * FROM registry_revisions WHERE registry_revision=?')matched.add(this);return nativePrepare.call(this,sql,...args)}),t.mock.method(DatabaseSync.prototype,'close',function(...args){const value=nativeClose.apply(this,args);if(matched.has(this)){closes++;throw new Error('work_fixture_close_failure')}return value})]
  try{result=await ctx.observeCommittedRegistry({limit:1})}finally{for(const mock of mocks.reverse())mock.mock.restore()}
  assert.equal(result.recorded,false);assert.equal(result.reasonCode,'work_registry_database_conflict');assert.equal(ctx.getState(SOURCE).reasonCode,'work_registry_database_conflict');assert.equal(closes,1);assert.equal(f.rows(ctx).length,0)
  const failureRoot=f.file('.runtime/local-backup/work-recording/failures'),receipts=fs.readdirSync(failureRoot).map(n=>JSON.parse(fs.readFileSync(path.join(failureRoot,n),'utf8')))
  assert.deepEqual(receipts.map(r=>r.reasonCode).sort(),['work_fixture_close_failure','work_registry_database_conflict']);assert.deepEqual(fs.readFileSync(source),sourceBytes)
})


test('work registry close errors keep a previously reported lane blocker as the source reason',async t=>{
  const f=fixture(t),{head,tx}=f.commit(1)
  f.write(tx.path,{schemaVersion:'ai-painter-current-execution-registry-transaction-v1',status:'committed',transactionId:'wrong-tx'})
  const source=f.file(REG+'/registry.sqlite'),sourceBytes=fs.readFileSync(source),ctx=f.make({readRegistry:async()=>({ok:true,status:'verified',registry:head})})
  const nativePrepare=DatabaseSync.prototype.prepare,nativeClose=DatabaseSync.prototype.close,matched=new WeakSet();let closes=0,result
  const mocks=[t.mock.method(DatabaseSync.prototype,'prepare',function(sql,...args){if(sql.startsWith('SELECT r.*,t.status AS transaction_status'))matched.add(this);return nativePrepare.call(this,sql,...args)}),t.mock.method(DatabaseSync.prototype,'close',function(...args){const value=nativeClose.apply(this,args);if(matched.has(this)){closes++;throw new Error('work_fixture_close_failure')}return value})]
  try{result=await ctx.observeCommittedRegistry({limit:1})}finally{for(const mock of mocks.reverse())mock.mock.restore()}
  assert.equal(result.recorded,false);assert.equal(result.reasonCode,'work_registry_transaction_conflict');assert.equal(ctx.getState(SOURCE).reasonCode,'work_registry_transaction_conflict');assert.equal(closes,1);assert.equal(f.rows(ctx).length,0)
  const failureRoot=f.file('.runtime/local-backup/work-recording/failures'),receipts=fs.readdirSync(failureRoot).map(n=>JSON.parse(fs.readFileSync(path.join(failureRoot,n),'utf8')))
  assert.equal(receipts.filter(r=>r.reasonCode==='work_fixture_close_failure').length,1)
  assert(receipts.some(r=>r.reasonCode==='work_registry_transaction_conflict'));assert.deepEqual(fs.readFileSync(source),sourceBytes)
})

// Exercise the actual issue/stop writer in a separate disposable root. No
// machine order, production manifest, consumed ticket, GPU or training run.
function qualificationFixture(f){
  const entry=fileURLToPath(new URL('../run-native-stage0-formal-training.mjs',import.meta.url))
  function run(args){
    const result=spawnSync(process.execPath,['--no-warnings',...args],{cwd:f.root,encoding:'utf8',windowsHide:true,timeout:8000,
      env:{...process.env,CUDA_VISIBLE_DEVICES:''}})
    assert.equal(result.status,0,result.stderr)
    return JSON.parse(result.stdout)
  }
  const command=(...args)=>run([entry,'--candidate','stage0-native-256-support-structure-v30',...args])
  const issue=()=>run(['--input-type=module','-e',`
    import assert from 'node:assert/strict'
    import fs from 'node:fs'
    import path from 'node:path'
    import os from 'node:os'
    import {createHash,generateKeyPairSync,sign} from 'node:crypto'
    const root=fs.realpathSync('.')
    assert.equal(path.dirname(root),fs.realpathSync(os.tmpdir()))
    assert.match(path.basename(root),/^local-backup-work-[A-Za-z0-9]+$/)
    assert.equal(fs.readFileSync('.local-work-private-fixture','utf8'),'local-work-test-only')
    assert.equal(fs.realpathSync('.runtime'),path.join(root,'.runtime'))
    const q=await import(process.argv[1])
    const sha=value=>createHash('sha256').update(value).digest('hex')
    const installed={base:{sha256:sha('isolated CPU')},package:{sha256:sha('isolated package')}}
    const {publicKey,privateKey}=generateKeyPairSync('ed25519')
    const folder=path.dirname(q.orderPath)
    fs.mkdirSync(folder,{recursive:true})
    fs.writeFileSync(folder+'/public-key.pem',publicKey.export({type:'spki',format:'pem'}),{flag:'wx'})
    const start=Date.now()-1000,deadline=start+3600000
    const body={request:q.request,version:1,...installed,maxAttempts:1,retries:0,start,issued:start,lastStart:start+300000,
      deadline,credentialExpiry:deadline,taskDeadline:deadline,overheadMs:1000}
    const signature=sign(null,Buffer.from(JSON.stringify(body)),privateKey).toString('base64')
    fs.writeFileSync(q.orderPath,JSON.stringify({body,signature}),{flag:'wx'})
    const id=q.issue(q.bindOrder(installed),()=>({privateKey}))
    console.log(JSON.stringify({id,root:q.root}))
  `,new URL('../lib/native-stage0-qualification.mjs',import.meta.url).href])
  const ledger=()=>run(['--input-type=module','-e',`
    const {createWorkProducersForIsolatedTests}=await import(process.argv[1])
    const ctx=createWorkProducersForIsolatedTests({projectRoot:process.cwd()})
    console.log(JSON.stringify(ctx.ledger.events(new URLSearchParams({limit:'50'})).records))
  `,new URL('../../src/server/local-backup/work-producers.mjs',import.meta.url).href])
  return {issue,ledger,readQualification:()=>command('--qualification-status'),stop:id=>command('--qualification-stop',id)}
}

for(const offline of [true,false])test('qualification terminal delivery via '+(offline?'offline catch-up':'live watch')+' and restart is idempotent',async t=>{
  const f=fixture(t),q=qualificationFixture(f)
  let reads=0
  const context=()=>f.make({readQualification:()=>{reads++;return q.readQualification()}})
  const ctx=context()
  const observer=offline?null:start(t,ctx)
  await observer?.ready
  assert.equal(q.readQualification().state,'not_issued')
  const issue=q.issue()
  assert.equal(q.readQualification().state,'issued')
  assert.equal(await ctx.observeNativeQualification(),null)
  assert.equal(reads,0)
  assert.deepEqual(q.ledger(),[])
  const stopped=q.stop(issue.id)
  assert.equal(stopped.state,'stopped')
  assert.equal(stopped.consumed,false)
  const before=hash(fs.readFileSync(f.file(issue.root+'/attempt.sqlite')))
  const live=observer??start(t,ctx)
  await live.ready
  await until(()=>f.rows(ctx).length===1)
  live.dispose()
  const [saved]=q.ledger()
  assert.equal(saved.taskId,stopped.taskId)
  assert.equal(saved.runId,issue.id)
  assert.equal(saved.originalEventAtUtc,stopped.terminalAt)
  assert.equal(saved.executionResult,'interrupted')
  assert.equal(saved.validationStatus,'unknown')
  assert.equal(saved.acceptanceStatus,'unknown')
  assert.equal(saved.originalStartedAtUtc,null)
  assert.equal(saved.monotonicElapsedMs,null)
  const snapshot=JSON.parse(fs.readFileSync(f.file(saved.evidenceReferences[0].logicalPath)))
  assert.equal(snapshot.terminal.sha256,stopped.terminalSha256)
  assert.equal(snapshot.qualification.trainingGranted,false)
  assert.match(saved.completedText,/中止.*清场未确认/u)
  const next=context(),restart=start(t,next)
  await restart.ready
  assert.equal((await next.observeNativeQualification()).replayed,true)
  restart.dispose()
  assert.deepEqual(q.ledger(),[saved])
  assert.equal(hash(fs.readFileSync(f.file(issue.root+'/attempt.sqlite'))),before)
  assert(reads>=3)
  t.diagnostic(JSON.stringify({isolated:true,offline,terminal:stopped,eventId:saved.eventId,reads,total:q.ledger().length}))
})

test('qualification source mismatch cannot append, override an earlier event, or block registry delivery',async t=>{
  const f=fixture(t),q=qualificationFixture(f)
  const issue=q.issue()
  const terminal=q.stop(issue.id)
  const ctx=f.make({readQualification:()=>({...terminal,terminalSha256:'0'.repeat(64)})})
  f.commit(1)
  const observer=start(t,ctx)
  await observer.ready
  observer.dispose()
  assert.equal(ctx.getState(SOURCE).qualificationDelivery.reasonCode,'qualification_source_conflict')
  assert.deepEqual(f.rows(ctx).map(row=>row.runId),['RUN-1'])
  const trusted=f.make({readQualification:q.readQualification})
  const source=f.file(issue.root+'/attempt.sqlite')
  fs.renameSync(source,source+'.offline')
  try{await assert.rejects(trusted.observeNativeQualification(),/qualification_terminal_missing/)}
  finally{fs.renameSync(source+'.offline',source)}
  assert.equal((await trusted.observeNativeQualification()).recorded,true)
  const earlier=f.rows(ctx)
  await assert.rejects(ctx.observeNativeQualification(),/qualification_source_conflict/)
  fs.renameSync(f.file(issue.root),f.file(issue.root+'-missing'))
  await assert.rejects(trusted.observeNativeQualification(),/qualification_terminal_missing/)
  assert.deepEqual(f.rows(ctx),earlier)
})

// All fixtures stay in the local-work test root. No registry or model writes.
async function researchFixture(f){
  const {researchRoot, researchSource, readResearchObservations}=await import('../../src/server/ai-console/controlled-research.mjs')
  const {default:sharp}=await import('sharp')
  const imagePath=researchRoot+'/images/step-1.png'
  const image=await sharp({create:{width:256,height:192,channels:3,background:'#134567'}}).png().toBuffer()
  fs.mkdirSync(path.dirname(f.file(imagePath)),{recursive:true})
  fs.writeFileSync(f.file(imagePath),image)
  const taskId='WORLD-BASELINE-001'
  const common={modelVersion:'fixture-native',dataIdentity:'train-164',startedAtUtc:'2026-12-19T15:59:59Z',
    updatedAtUtc:'2026-12-19T16:00:04Z',elapsedSeconds:3.75,errorCode:null,phase:'pair',status:'completed',updates:1,budget:200,
    loss:{G:0.78,D:0.2},metrics:{D:1,G:1,error:0.13},resources:{peakVRAMMiB:4321},
    images:[{label:'隔离样例',path:imagePath,sha256:hash(image)}]}
  const store=record=>{
    const evidence=record.kind==='research'?[f.write(researchRoot+'/terminal.json',{runId:record.runId,status:record.status,record,trainingGranted:false})]:
      [{path:researchRoot+'/summary.json',sha256:hash('reference')}]
    const terminal=f.write(researchRoot+'/'+record.runId+'.json',{schema:'ai-painter-research-record-v1',taskId,
      record,evidence})
    return {...record,terminal}
  }
  const research=store({...common,kind:'research',runId:'b09-native-164-v1'})
  const diagnostic={...common,images:[],phase:'diagnostic',updates:null,budget:null,elapsedSeconds:null,loss:{},metrics:{},resources:{}}
  const offline=store({...diagnostic,kind:'offline_diagnostic',runId:'b09-offline-164-v1'})
  const history=store({...diagnostic,kind:'historical_failure_review',runId:'b09-history-164-v1',status:'failed_closed',errorCode:'fixture_failure'})
  const publish=records=>f.write(researchSource,{schema:'ai-painter-research-observation-v1',taskId,records})
  const read=()=>readResearchObservations(f.root)
  return {research,offline,history,publish,read,store,image,imagePath,researchSource}
}

test('frozen CPU diagnostic requires a bound report, immutable identity and no updates', async t=>{
  const f=fixture(t),ctx=f.make()
  const {structureRoot:root,readResearchObservations,researchArtifact}=await import('../../src/server/ai-console/controlled-research.mjs')
  const taskId='WORLD-BASELINE-001',runId='object-structure-164-v1'
  const {offline}=await researchFixture(f)
  const {terminal,...fields}=offline
  assert(terminal)
  const record={...fields,runId,updates:0,budget:0,resources:{device:'cpu'},metrics:{D:0,G:0}}
  const publish=(row=record,override={})=>{
    const states=['init','A10','B10'].map(id=>({id,sha256:hash(id)}))
    const analysis=f.write(root+'/analysis.json',{schema:'ai-painter-object-structure-v1',
      taskId,runId,trainingGranted:false,states,record:row,...override})
    const terminal=f.write(root+'/'+runId+'.json',{schema:'ai-painter-research-record-v1',
      taskId,record:row,evidence:[analysis]})
    f.write(root+'/observation.json',{schema:'ai-painter-research-observation-v1',taskId,records:[{...row,terminal}]})
  }
  const read=()=>readResearchObservations(f.root)
  for(const changed of [{budget:1},{updates:1},{metrics:{G:1,D:1}},{resources:{device:'gpu'}},{runId:'unregistered'}]){
    publish({...record,...changed})
    assert.deepEqual(read().records,[])
  }
  for(const changed of [{trainingGranted:true},{record:{...record,phase:'other'}},{states:[]}]){
    publish(record,changed)
    assert.deepEqual(read().records,[])
  }
  publish()
  const row=read().records[0]
  assert.equal(row.runId,runId)
  assert.equal(ctx.observeResearch().recorded,true)
  assert.equal(ctx.observeResearch().replayed,true)
  assert.equal(f.rows(ctx).length,1)
  const id=row.terminal.href.split('/').at(-1)
  assert.equal(researchArtifact(f.root,runId,id).json.record.updates,0)
  f.write(root+'/analysis.json',{unbound:true})
  assert.equal(read().reasonCode,'research_hash_conflict')
  assert.equal(researchArtifact(f.root,runId,id),null)
})

for(const offlineStart of [false,true])test('research terminal delivery '+(offlineStart?'offline':'live')+' remains independent and idempotent after restart',async t=>{
  const f=fixture(t),ctx=f.make()
  const initial=offlineStart?null:start(t,ctx)
  await initial?.ready
  const q=await researchFixture(f)
  const {research,offline,history}=q
  q.publish([{...research,terminal:null,status:'running',phase:'training'}])
  assert.deepEqual(ctx.observeResearch().eventIds,[])
  assert.equal(q.read().records[0].status,'running')
  assert.deepEqual(f.rows(ctx),[])
  q.publish([research,offline,history])
  const observer=initial??start(t,ctx)
  await observer.ready
  await until(()=>f.rows(ctx).length===3)
  observer.dispose()
  const rows=f.rows(ctx)
  for(const original of [research,offline,history]){
    const event=rows.find(row=>row.runId===original.runId)
    assert.equal(event.taskId,'WORLD-BASELINE-001')
    assert.equal(event.sourceCategory,'local_program')
    assert.equal(event.sourceReference.kind,original.kind)
    assert.equal(event.executionResult,original.status==='completed'?'succeeded':'failed')
    assert.equal(event.acceptanceStatus,'unknown')
    assert.equal(event.validationStatus,'unknown')
    assert.equal(event.originalEventAtUtc,original.updatedAtUtc)
    assert.equal(event.originalFinishedAtUtc,null)
    assert.equal(event.monotonicElapsedMs,original.elapsedSeconds===null?null:3750)
    assert.equal(event.evidenceReferences[0].sha256,original.terminal.sha256)
    assert.deepEqual(fs.readFileSync(f.file(event.evidenceReferences[0].logicalPath)),fs.readFileSync(f.file(original.terminal.path)))
  }
  const next=f.make(),restart=start(t,next)
  await restart.ready
  assert.equal(next.observeResearch().replayed,true)
  assert.deepEqual(f.rows(next),rows)
  assert.equal(next.getState(SOURCE).qualificationDelivery,undefined)
  assert.equal(next.getState(SOURCE).liveCursor,null)
  restart.dispose()
  t.diagnostic(JSON.stringify({isolated:true,offlineStart,events:rows.map(row=>[row.runId,row.executionResult,row.evidenceReferences[0].sha256])}))
})

test('research terminal conflict and missing image preserve other program results without changing earlier work',async t=>{
  const f=fixture(t),ctx=f.make(),q=await researchFixture(f)
  const {research,offline,history}=q
  q.publish([{...research,updates:10},offline,history])
  assert.equal(q.read().reasonCode,'research_terminal_conflict')
  assert.equal(ctx.observeResearch().eventIds.length,2)
  q.publish([research,offline,history])
  fs.renameSync(f.file(q.imagePath),f.file(q.imagePath+'.missing'))
  assert.equal(ctx.observeResearch().eventIds.length,2)
  fs.renameSync(f.file(q.imagePath+'.missing'),f.file(q.imagePath))
  assert.equal(ctx.observeResearch().eventIds.length,3)
  const saved=f.rows(ctx)
  const changed={...research,updates:10}
  delete changed.terminal
  q.publish([q.store(changed),offline,history])
  assert.equal(ctx.observeResearch().reasonCode,'research_terminal_conflict')
  assert.deepEqual(f.rows(ctx),saved)
  q.publish([offline,history])
  assert.equal(ctx.observeResearch().reasonCode,'research_terminal_missing')
  assert.deepEqual(f.rows(ctx),saved)
  q.publish([offline,offline,history])
  assert.equal(q.read().records.length,1)
  assert.equal(q.read().reasonCode,'research_duplicate_run')
})

test('research snapshots and controlled artifact lookup validate Run, content and boundaries on every read',async t=>{
  const f=fixture(t),q=await researchFixture(f)
  const {readTrainingArtifact}=await import('../../src/server/ai-console/training-history-store.mjs')
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  q.publish([q.research,q.offline,q.history])
  const projected=q.read()
  assert.equal(projected.available,true)
  const [row]=projected.records
  const read=(link,id=row.runId)=>readTrainingArtifact(id,link.href.split('/').at(-1),{root:f.root})
  assert.deepEqual((await read(row.images[0])).bytes,q.image)
  assert.deepEqual((await read(row.terminal)).json.record,row)
  await assert.rejects(read(row.images[0],q.offline.runId),/research_artifact_not_found/)
  const ui=uiHarness('src/shared/ai-console/controlled-research.tsx','ControlledResearch',{props:{data:projected}})
  try{
    const text=ui.text()
    for(const field of ['受控研究实验','离线诊断','历史故障复核','fixture-native','train-164','3.75 秒','1 / 200','0.78','0.13','4321','fixture_failure',q.researchSource])assert(text.includes(field),field)
    assert(!text.includes('V31'))
    assert(ui.nodes().some(n=>n.type==='img'&&n.props.src===row.images[0].href))
  }finally{ui.unmount()}
  fs.appendFileSync(f.file(q.imagePath),'changed')
  await assert.rejects(read(row.images[0]),/research_artifact_conflict/)
  const base={...q.research}
  delete base.terminal
  for(const invalid of [{path:'../outside.png'},{path:q.imagePath.replace('/images/','/images/../')},{path:q.imagePath.replace('.png','.json')}]){
    q.publish([q.store({...base,images:[{...q.research.images[0],...invalid}]})])
    assert.equal(q.read().available,false)
  }
  q.publish([q.store({...base,updates:201})])
  assert.equal(q.read().reasonCode,'research_updates_invalid')
  assert.deepEqual(f.rows(f.make()),[])
})

for(const study of ['b09','hd','spatial','independence','successor','repair','natural','full','single','readout'])test('same research records reach both current projections without changing formal training or qualification, '+study,async t=>{
  const f=fixture(t),q=await researchFixture(f)
  q.publish([q.research,q.offline,q.history])
  const studies=[]
  const readout=study==='readout',single=study==='single'||readout,full=study==='full'||single
  const natural=study==='natural'||full,repair=study==='repair'||natural,successor=study==='successor'||repair
  const independent=study==='independence'||successor
  if(readout)studies.push(await independenceResearchFixture(f,{readout:true}))
  if(single)studies.push(await independenceResearchFixture(f,{single:true,preparationFailed:readout}))
  if(full)studies.push(await independenceResearchFixture(f,{full:true}))
  if(natural)studies.push(await independenceResearchFixture(f,{natural:true}))
  if(repair)studies.push(await independenceResearchFixture(f,{repair:true}))
  if(successor)studies.push(await independenceResearchFixture(f,{successor:true,failed:repair}))
  if(independent)studies.push(await independenceResearchFixture(f))
  if(independent||study==='spatial')studies.push(await hdResearchFixture(f,{spatial:true}))
  if(study!=='b09')studies.push(await hdResearchFixture(f))
  for(const hd of studies)hd.publish(hd.all)
  const [latest]=studies
  const {loadCurrentExecutionProjectionForCpu}=await import('./helpers/current-execution-projection-cpu.mjs')
  const {WORK_PLAN_GUIDE,readProjectWorkPlan}=await import('../../src/server/local-backup/project-progress-work-plan.mjs')
  const guide=fs.readFileSync(WORK_PLAN_GUIDE)
  fs.writeFileSync(f.file(WORK_PLAN_GUIDE),guide)
  const registry={registryRevision:1,taskId:'fixture',runId:'formal-original',lifecycleStage:'isolated_implementation',
    executionState:'completed',terminalEvidence:{path:'terminal.json',sha256:'1'.repeat(64),status:'experiment_completed'},
    activeExecution:null,selectedHistoricalRun:null,latestTrainingTerminal:null}
  if(latest)Object.assign(registry,{taskKind:'bounded_train_only_learning_capacity_experiment',runId:latest.main.runId,
    terminalEvidence:{...latest.controller,status:'completed'}})
  const binding=f.write(REG+'/current.json',registry)
  const api=loadCurrentExecutionProjectionForCpu(process.cwd(),{CURRENT_EXECUTION_REGISTRY_PATH:binding.path,
    readCurrentExecutionRegistry:async()=>({ok:true,registry,registrySha256:binding.sha256})})
  const ai=await api.readAiPainterCurrentExecutionSnapshot(f.root)
  assert.equal(ai.ok,true,ai.reasonCode)
  assert.equal(ai.activeExecution,null)
  assert.equal(ai.latestTrainingTerminal,null)
  assert.equal(ai.nativeTraining,null)
  const plan=readProjectWorkPlan({projectRoot:f.root,runtimeRoot:f.file('.runtime'),planSha256:hash(guide),
    specificationSha256:'a'.repeat(64),modules:Array.from({length:9},(_,i)=>({id:String(i+1),title:'模块'+(i+1)}))})
  const work=plan.currentDelivery
  assert.deepEqual(work.controlledResearch,ai.controlledResearch)
  assert.deepEqual(work.controlledResearch,q.read())
  const recordCount=studies.reduce((total,entry)=>total+entry.all.length,3)
  assert.equal(work.controlledResearch.available,true,work.controlledResearch.reasonCode)
  assert.equal(work.controlledResearch.records.length,recordCount)
  if(latest)assert.equal(ai.currentProjectTask.controlledResearchSource,latest.source)
  assert.deepEqual(work.controlledResearch.sources.map(s=>s.source),[...studies.map(s=>s.source),q.researchSource])
  for(const {source,sourceSha256} of work.controlledResearch.sources)
    assert.equal(sourceSha256,hash(fs.readFileSync(f.file(source))))
  assert.equal(work.nativeTraining,null)
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const ui=uiHarness('src/app/local-backup/progress/current-delivery.tsx','CurrentDelivery',{props:{plan,compact:true}})
  try{
    for(const row of ai.controlledResearch.records)assert(ui.text().includes(row.runId))
    if(latest){
      for(const value of ['低细节对照','高清原生局部监督','实际评价','B09 历史','128×128','256×192','清场','002 颜色误差','0.0345','确认更新 D / G'])
        assert(ui.text().includes(value),value)
      assert.equal(ui.nodes().filter(n=>n.type==='article'&&n.props['data-run-id']).length,recordCount)
      if(successor)for(const value of ['首段完成 · 续段未执行','两组共同已达深度 / 计划深度20 / 30','停止原因质量门未通过'])
        assert(ui.text().includes(value),value)
      if(independent)for(const value of ['J 组 · 联合学习','F 组 · 冻结地形与共享参数','本轮新增 D/G 更新对 / 预算',
        '含继承的累计对数20','父断点 · B 第 10 对','spatial_joint_v1','两组同深度测量','J 组 · 164/002 高清原图'])
        assert(ui.text().includes(value),value)
      if(full)for(const value of ['J 组 · Full-Detail 候选','F 组 · Full-Base 对照','均为全模型更新','自然对象全模型对照 · 同深度评价'])
        assert(ui.text().includes(value),value)
      if(single){
        for(const value of ['模式单路','实验组J','新增 D / G10 / 10','专项累计 D / G110 / 110','专项剩余 D / G210 / 210','未知更新0'])
          assert(ui.text().includes(value),value)
        assert(!ui.text().includes('independence-164-v7-f'))
      }
      if(readout){
        assert(ui.text().includes('类别读出后对比'))
        assert(ui.text().includes('Post-Readout'))
        assert(!ui.text().includes('independence-164-v8-f'))
        const rows=ai.controlledResearch.records.filter(row=>row.metrics.实验包==='independence-164-v7')
        assert.deepEqual(rows.map(row=>[row.runId,row.status,row.updates]),[['independence-164-v7-offline','failed_closed',0]])
      }
      if(natural)for(const value of ['J 组 · 类别头空间传递候选','F 组 · 原类别头对照','两组均冻结地形与共享参数',
        '自然对象修复验证 · 本轮两组新增总计','自然对象修复验证 · 同深度评价','自然对象修复验证 · CPU 预演与恢复'])
        assert(ui.text().includes(value),value)
      if(study==='spatial'||independent)for(const value of ['高清联合基线','二维空间候选','每组首段 10 对','GPU','检查点','恢复','train-164',
        '两组共享高清原图 · 164/002','B 组 · CPU 初态 · 164/002 局部预测','A 组 · 第 10 对 · 164/002 局部预测',
        '原生窗口条件 · 删除002','原生窗口条件 · 移动002','166 保持观察','177 保持观察','cpuA-0-high002.png'])
        assert(ui.text().includes(value),value)
    }
  }finally{ui.unmount()}
  assert.deepEqual(f.rows(f.make()),[])
  t.diagnostic(JSON.stringify({isolated:true,sameSource:ai.controlledResearch.sourceSha256,records:work.controlledResearch.records.length,readOnly:true}))
})

async function pairedStudyFiles(f,root,runId,bindChildren){
  const {readResearchObservations}=await import('../../src/server/ai-console/controlled-research.mjs')
  const {default:sharp}=await import('sharp')
  const taskId='WORLD-BASELINE-001',source=root+'/observation.json',children=new Map()
  const publish=records=>f.write(source,{schema:'ai-painter-research-observation-v1',taskId,records})
  const read=()=>readResearchObservations(f.root)
  const raw=record=>{const copy={...record};delete copy.terminal;return copy}
  const image=async(label,width,height)=>{
    const file=root+'/images/'+label+'.png',bytes=await sharp({create:{width,height,channels:3,background:'#3f3a21'}}).png().toBuffer()
    fs.mkdirSync(path.dirname(f.file(file)),{recursive:true})
    fs.writeFileSync(f.file(file),bytes)
    return {path:file,label,sha256:hash(bytes)}
  }
  const proof=f.write(root+'/summary.json',{scope:'isolated_cpu_fixture'})
  let controller
  const store=row=>{
    const record=raw(row),evidence=[proof]
    if(record.kind==='research'){
      controller=f.write(root+'/terminal.json',{runId,status:record.status,trainingGranted:false,record,
        ...['independence-164-v3','independence-164-v4','independence-164-v5','independence-164-v6','independence-164-v7','independence-164-v8','independence-164-v9','independence-164-timing-v1'].includes(runId)?{executionState:record.status}:{},
        ...bindChildren?{evidence:[...children.values()]}:{}})
      evidence.push(controller)
    }
    const terminal=f.write(root+'/'+record.runId+'.json',{schema:'ai-painter-research-record-v1',taskId,record,evidence})
    if(record.kind!=='research')children.set(record.runId,terminal)
    return {...record,terminal}
  }
  return {read,store,publish,source,root,image,get controller(){return controller}}
}

async function independenceResearchFixture(f,{failed=false,depth=10,successor=false,repair=false,natural=false,full=false,timing=false,paired=timing,continuous=false,readout=false,single=readout,preparationFailed=false}={}){
  const sources=await import('../../src/server/ai-console/controlled-research.mjs')
  const [root,runId]=timing?[sources.timingResearchRoot,'independence-164-timing-v1']:paired?[sources.pairedResearchRoot,'independence-164-v9']:
    readout?[sources.readoutResearchRoot,'independence-164-v8']:
    single?[sources.continueResearchRoot,'independence-164-v7']:
    full?[sources.fullResearchRoot,'independence-164-v6']:
    natural?[sources.naturalResearchRoot,'independence-164-v5']:
    repair?[sources.repairResearchRoot,'independence-164-v4']:
    successor?[sources.successorResearchRoot,'independence-164-v3']:
    [sources.independenceResearchRoot,'independence-164-v2']
  if(single)assert.equal(root,'.runtime/ai-painter/learning-capacity-experiments/'+runId)
  const files=await pairedStudyFiles(f,root,runId,true)
  const store=row=>{
    if(successor||repair||natural||full||single||paired){
      const reached=row.kind==='research_arm'?row.metrics.累计对数:single?10+row.updates:failed?null:10+depth
      Object.assign(row.metrics,{已达深度:reached,计划深度:timing?13:continuous?107:paired?15:30,续段:failed||depth===(timing?2:continuous?49:paired?4:10)?'未执行':'已完成',
        停止原因:failed?'首段失败':depth===(timing?2:continuous?49:paired?4:10)?'质量门未通过':null,结论:failed?'研究停止':'按已达到的深度评价'})
      if(single||paired){
        const prior=continuous?126:paired?120:100
        const {D,G}=row.metrics
        Object.assign(row.metrics,{新增D:D,新增G:G,累计D:prior+D,累计G:prior+G,未知更新:0,剩余D:320-prior-D,剩余G:320-prior-G})
      }
    }
    return files.store(row)
  }
  const base={runId,modelVersion:'spatial_joint_v1',dataIdentity:'mvp64-slot164-objects-v5-20261020',
    startedAtUtc:'2026-12-19T15:59:59Z',updatedAtUtc:'2026-12-19T16:00:04Z',elapsedSeconds:4.2,
    phase:'研究',status:'completed',errorCode:null,budget:0,updates:0,loss:{},images:[],resources:{清场:'confirmed_empty_job'}}
  const identity={实验包:runId,...single?{实验组:'J',模式:'single'}:{实验组:'J+F',...paired?{模式:'paired'}:{}},父断点:'02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c'}
  if(preparationFailed){
    const offline=files.store({...base,kind:'offline_diagnostic',runId:runId+'-offline',phase:'准备失败',
      status:'failed_closed',errorCode:'INDEPENDENCE_FAILED_CLOSED',metrics:{...identity,D:0,G:0}})
    return {...files,offline,all:[offline]}
  }
  const inputs={整图目标:'256×192',整图预测:'256×192',局部目标:'128×128',局部预测:'128×128',局部窗口:'128×128'}
  const pair={...base,...failed?{status:'failed_closed',errorCode:'fixture_failure'}:{}}
  const update=failed?1:depth
  const counters={D:failed?2:depth,G:update}
  const preview=await files.image('preview',128,128)
  const a=store({...pair,kind:'research_arm',budget:timing?3:continuous?97:paired?5:20,runId:runId+'-j',updates:update,
    metrics:{...identity,...inputs,...counters,实验组:'J',累计对数:10+update},
    images:[{...preview,label:'J 组 · 164/002 高清原图'}],loss:{G:.4,D:.8}})
  const b=single?null:store({...base,kind:'research_arm',budget:timing?3:continuous?97:paired?5:20,runId:runId+'-f',
    ...failed?{status:'blocked',startedAtUtc:null,elapsedSeconds:null,errorCode:'not_dispatched',
      metrics:{...identity,实验组:'F',D:0,G:0,累计对数:null}}:
      {updates:depth,metrics:{...identity,...inputs,...counters,实验组:'F',累计对数:10+depth},
       images:[await files.image('prediction',256,192)]}})
  const offline=files.store({...base,kind:'offline_diagnostic',runId:runId+'-offline',metrics:{...identity,D:0,G:0}})
  const evaluation=files.store({...base,kind:'research_evaluation',runId:runId+'-eval',status:failed?'blocked':'completed',
    metrics:{...identity,D:0,G:0,结论:failed?'未评价':single?'单路前后测量':'两组同深度测量'}})
  const main=store({...pair,kind:'research',budget:timing?6:continuous?194:paired?10:single?20:40,updates:a.updates+(b?.updates??0),
    metrics:{...identity,D:a.metrics.D+(b?.metrics.D??0),G:a.metrics.G+(b?.metrics.G??0)}})
  return {...files,main,a,b,offline,evaluation,all:[main,a,b,evaluation,offline].filter(Boolean)}
}

async function hdResearchFixture(f,{failed=false,spatial=false,depth=10,budget=depth}={}){
  const {hdResearchRoot,spatialResearchRoot}=await import('../../src/server/ai-console/controlled-research.mjs')
  const root=spatial?spatialResearchRoot:hdResearchRoot
  const runId=spatial?'spatial-164-v1':'hd-joint-164-v1'
  const step=spatial?depth:3,cap=spatial?budget:3
  const files=await pairedStudyFiles(f,root,runId,spatial)
  const {image,store}=files
  const last=failed?1:step
  const allImages=spatial?
    [await image('A-'+last+'-002',128,128),await image('A-0-native-move002',128,128),await image('A-'+last+'-map',256,192)]:
    [await image('A-target',128,128),await image('A-fit',128,128),await image('A-map',256,192)]
  const common={runId,modelVersion:'hd-fixture',dataIdentity:'train-164',startedAtUtc:'2026-12-19T15:59:59Z',
    updatedAtUtc:'2026-12-19T16:00:04Z',elapsedSeconds:4.2,phase:'清场',status:failed?'failed_closed':'completed',
    errorCode:failed?'fixture_failure':null,budget:2*cap,updates:failed?1:2*step,loss:{D:0.5,G:0.8},
    metrics:failed?{D:2,G:1}:{D:2*step,G:2*step},
    resources:{清场:'confirmed_empty_job',...spatial?{GPU:'fixture',检查点:failed?'未核验':'step-'+step,恢复:'fixture'}:{}},images:[]}
  const arm={...common,kind:'research_arm',updates:failed?1:step,budget:cap,metrics:{D:failed?2:step,G:failed?1:step,
    整图目标:'256×192',整图预测:'256×192',局部目标:'128×128',局部预测:'128×128',局部窗口:'128×128','002 颜色误差':0.0345}}
  const a=store({...arm,runId:runId+'-a',images:allImages})
  const b=store({...arm,runId:runId+'-b',...failed?{status:'blocked',startedAtUtc:null,elapsedSeconds:null,
    errorCode:'prior_arm_failed',updates:0,metrics:{D:0,G:0},loss:{},resources:{}}:{images:spatial?
      [await image('B-0-native-remove002',128,128),await image('B-0-held166',256,192),await image('B-0-held177',256,192)]:
      [await image('B-fit',128,128)]}})
  const noUpdates={...common,metrics:{},updates:0,budget:0,loss:{},errorCode:null,status:'completed'}
  const offline=store({...noUpdates,kind:'offline_diagnostic',runId:runId+'-offline',phase:'离线诊断',
    images:spatial?[await image('cpuA-0-high002',128,128),await image('cpuB-0-002',128,128)]:[]})
  const evaluation=store({...noUpdates,kind:'research_evaluation',runId:runId+'-eval',phase:'实际评价',status:failed?'blocked':'completed'})
  const main=store({...common,kind:'research'})
  return {...files,main,a,b,offline,evaluation,all:[main,a,b,evaluation,offline]}
}

for(const study of ['HD','spatial','independence','successor','repair','natural','full','single','readout'])for(const failed of [false,true])test(study+' research watcher covers partial runs, automatic delivery and independent restart, failed='+failed,async t=>{
  const f=fixture(t),q=await researchFixture(f),ctx=f.make()
  q.publish([q.research,q.offline,q.history])
  const observer=start(t,ctx)
  await observer.ready
  assert.equal(observer.researchSourceCount,14)
  const {researchSources}=await import('../../src/server/ai-console/controlled-research.mjs')
  assert.equal(new Set(researchSources).size,14)
  assert(researchSources.some(key=>key.endsWith('/independence-164-v1/observation.json')))
  assert(researchSources.some(key=>key.endsWith('/independence-164-v2/observation.json')))
  assert(researchSources.some(key=>key.endsWith('/independence-164-v3/observation.json')))
  assert(researchSources.some(key=>key.endsWith('/independence-164-v4/observation.json')))
  assert(researchSources.some(key=>key.endsWith('/independence-164-v5/observation.json')))
  assert.equal(f.rows(ctx).length,3)
  assert(researchSources.some(key=>key.endsWith('/independence-164-v6/observation.json')))
  assert(researchSources.some(key=>key.endsWith('/independence-164-v7/observation.json')))
  assert(researchSources.some(key=>key.endsWith('/independence-164-v8/observation.json')))
  assert(researchSources.some(key=>key.endsWith('/independence-164-v9/observation.json')))
  const full=study==='full',spatial=study==='spatial',repair=study==='repair',natural=study==='natural'
  const readout=study==='readout',single=study==='single'||readout
  const successor=study==='successor'||repair||natural||full||single,independent=study==='independence'||successor
  const hd=independent?await independenceResearchFixture(f,{failed,successor,repair,natural,full,single,readout}):await hdResearchFixture(f,{failed,spatial})
  const active={...hd.a,status:'running',terminal:null,phase:'局部梯度'}
  hd.publish([active])
  assert.equal(hd.read().available,true)
  assert.equal(ctx.observeResearch().eventIds.length,3)
  const cpu=f.write(hd.root+'/cpu/result.json',{runId:hd.main.runId,phase:'cpu',status:'research_inputs_verified',prepared:true,cuda:false,
    ...successor?{executionState:'completed',checkedReload:true,forwards:15}:{forwards:spatial?26:17}})
  f.commit(1,{research:{runId:hd.main.runId,evidence:cpu}})
  await until(()=>ctx.getState(SOURCE).liveCursor===1)
  assert.equal(f.rows(ctx).length,3)
  hd.publish([hd.a])
  await until(()=>f.rows(ctx).length===4)
  hd.publish(hd.all)
  f.commit(2,{research:{runId:hd.main.runId,evidence:hd.controller}})
  const expected=single?7:8
  await until(()=>f.rows(ctx).length===expected&&ctx.getState(SOURCE).liveCursor===2)
  observer.dispose()
  const state=ctx.getState(SOURCE),rows=f.rows(ctx)
  assert.equal(state.researchDelivery.reasonCode,null)
  assert.equal(state.observerRuntime.researchSourceCount,researchSources.length)
  assert.equal(Object.keys(state.researchDelivery.receipts).length,expected)
  assert.equal(state.qualificationDelivery,undefined)
  for(const record of hd.all){
    const row=rows.find(row=>row.runId===record.runId)
    assert.equal(row.executionResult,{blocked:'blocked',completed:'succeeded',failed_closed:'failed'}[record.status])
    assert.equal(row.sourceReference.kind,record.kind)
    assert.equal(row.evidenceReferences[0].sha256,record.terminal.sha256)
    assert.equal(row.originalEventAtUtc,record.updatedAtUtc)
    assert.equal(row.acceptanceStatus,'unknown')
    assert(!row.title.includes('undefined'))
    if(independent){
      assert(row.completedText.includes('实验组 '+record.metrics.实验组))
      assert(row.completedText.includes('父断点 '+record.metrics.父断点))
      assert(row.completedText.includes('本轮新增完整更新对 '+record.updates))
    }
    if(successor&&record.budget){
      const depth=record.metrics.已达深度??(record.status==='blocked'?'未派发':'未知')
      assert(row.completedText.includes('已达深度 / 计划深度 '+depth+' / 30'))
      if(!failed)assert(row.title.includes('首段完成 · 续段未执行'))
      assert(row.completedText.includes('续段未执行'))
      assert(row.completedText.includes('停止原因 '+record.metrics.停止原因))
    }
    if(independent&&record===hd.a){
      assert.match(row.title,readout?/J 组类别读出后对比.*Post-Readout/:single?/J 组单路候选/:full?/J 组Full-Detail 候选/:natural?/J 组类别头空间传递候选/:/J 组联合学习/)
      assert(row.completedText.includes('含继承的累计对数 '+record.metrics.累计对数))
      assert(row.completedText.includes('确认 D / G '+(failed?'2 / 1':'10 / 10')))
    }
    if(independent&&record===hd.b)assert.match(row.title,full?/F 组Full-Base 对照/:natural?/F 组原类别头对照/:/F 组冻结地形/)
    if(spatial&&record===hd.a){
      assert.match(row.title,/A 组高清联合基线/)
      assert(row.completedText.includes('确认 D / G '+(failed?'2 / 1':'10 / 10')))
    }
    if(spatial&&record===hd.b)assert.match(row.title,/B 组二维空间候选/)
  }
  assert.deepEqual(restartResearchObserver(f),{replayed:true,events:rows})
  t.diagnostic(JSON.stringify({isolated:true,failed,readback:'child',runs:rows.map(r=>[r.runId,r.executionResult])}))
})

function restartResearchObserver(f){
  const readback=spawnSync(process.execPath,['--input-type=module','-e',`
    const {createWorkProducersForIsolatedTests}=await import(process.argv[1])
    const {createWorkObserver}=await import(process.argv[2])
    const ctx=createWorkProducersForIsolatedTests({projectRoot:process.cwd(),
      readRegistry:async()=>({ok:false,errorCode:'registry_active_execution_process_not_active'})})
    const watcher=createWorkObserver(ctx)
    await watcher.ready
    console.log(JSON.stringify({replayed:ctx.observeResearch().replayed,events:ctx.ledger.events(new URLSearchParams({limit:'50'})).records}))
    watcher.dispose()
  `,...['work-producers.mjs','work-observer.mjs'].map(file=>new URL('../../src/server/local-backup/'+file,import.meta.url).href)],
    {cwd:f.root,encoding:'utf8',windowsHide:true,timeout:10000})
  assert.equal(readback.status,0,readback.stderr)
  return JSON.parse(readback.stdout)
}

test('HD research binds source, arm, PNG dimensions and D/G counts without masking B09',async t=>{
  const f=fixture(t),q=await researchFixture(f),hd=await hdResearchFixture(f)
  const {readTrainingArtifact}=await import('../../src/server/ai-console/training-history-store.mjs')
  q.publish([q.research,q.offline,q.history])
  hd.publish(hd.all)
  const {records,sources}=hd.read()
  const read=(id,link)=>readTrainingArtifact(id,link.href.split('/').at(-1),{root:f.root})
  for(const row of records){
    const source=sources.find(origin=>origin.runIds.includes(row.runId))
    const {json}=await read(row.runId,row.terminal)
    assert.equal(json.source,source.source)
    assert.equal(json.sourceSha256,source.sourceSha256)
    for(const image of row.images)assert.deepEqual((await read(row.runId,image)).bytes,fs.readFileSync(f.file(image.path)))
  }
  const a=records.find(r=>r.runId===hd.a.runId)
  await assert.rejects(read(hd.b.runId,a.images[0]),/research_artifact_not_found/)
  await assert.rejects(read(q.research.runId,a.terminal),/research_artifact_not_found/)
  hd.publish([hd.store({...hd.a,images:[await hd.image('wrong',256,128)]})])
  const invalid=hd.read().records[0]
  await assert.rejects(read(hd.a.runId,invalid.images[0]),/research_artifact_conflict/)
  for(const [input,reason] of [
    [[q.research],'identity_conflict'],[[hd.a,hd.a],'duplicate_run'],
    [[hd.main,hd.b],'arm_conflict'],
    [[{...hd.a,startedAtUtc:'2026-02-31T12:03:00Z'}],'timing_invalid'],
    [[{...hd.a,images:q.research.images}],'image_invalid'],
    [[{...hd.a,budget:26}],'budget_invalid'],
    [[{...hd.a,budget:4},hd.b],'budget_conflict'],
    [[{...hd.a,metrics:{D:2,G:3}}],'updates_invalid'],
    [[{...hd.a,status:'blocked'}],'updates_invalid'],
    [[{...hd.a,updates:2,metrics:{D:2,G:2}},hd.b,hd.main],'arm_conflict']
  ]){
    // The mutated fixtures need matching immutable bindings for each check.
    hd.publish(input.map(r=>r.runId===hd.a.runId?hd.store(r):r))
    const view=hd.read()
    assert.equal(view.available,false)
    assert.equal(view.reasonCode,'research_'+reason)
    assert.equal(view.records.filter(r=>r.runId.startsWith('b09-')).length,3)
  }
  assert.deepEqual(f.rows(f.make()),[])
})

test('spatial observes a live step, then catches up exactly once after a shutdown, including a failed G update',async t=>{
  const f=fixture(t),x=await hdResearchFixture(f,{spatial:true,failed:true})
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const {readTrainingArtifact}=await import('../../src/server/ai-console/training-history-store.mjs')
  const active={...x.a,status:'running',phase:'生成器更新',terminal:null,errorCode:null}
  x.publish([active])
  const ctx=f.make(),live=start(t,ctx)
  await live.ready
  const ui=uiHarness('src/shared/ai-console/controlled-research.tsx','ControlledResearch',{props:{data:x.read()}})
  t.after(()=>ui.unmount())
  assert.match(ui.text(),/运行中（最近观测） · 生成器更新/)
  assert(ui.text().includes('确认更新 D / G2 / 1'))
  assert.match(ui.text(),/尚无可核验终态/)
  assert.deepEqual(f.rows(ctx),[])
  live.dispose()
  // G's intent exists but its confirmation did not survive. Do not infer a
  // completed pair from D or invent a known zero after a restart.
  const uncertain=row=>x.store({...row,updates:null,metrics:{...row.metrics,G:null}})
  const a=uncertain(x.a),main=uncertain(x.main)
  x.publish([main,a,x.b,x.evaluation,x.offline])
  assert.deepEqual(f.rows(ctx),[])
  const reopened=f.make(),restart=start(t,reopened)
  await restart.ready
  const delivered=f.rows(reopened),view=x.read()
  assert.equal(view.available,true,view.reasonCode)
  assert.equal(delivered.length,5)
  assert.equal(reopened.getState(SOURCE).researchDelivery.reasonCode,null)
  assert.equal(delivered.find(r=>r.runId===main.runId).executionResult,'failed')
  assert.equal(delivered.find(r=>r.runId===a.runId).executionResult,'failed')
  assert(delivered.find(r=>r.runId===a.runId).completedText.includes('确认 D / G 2 / 未知'))
  assert.equal(delivered.find(r=>r.runId===x.b.runId).executionResult,'blocked')
  assert.equal(reopened.observeResearch().replayed,true)
  assert.deepEqual(f.rows(reopened),delivered)
  ui.setProps({data:view})
  assert(ui.text().includes('确认更新 D / G2 / 未知'))
  assert.match(ui.text(),/失败关闭/)
  assert.match(ui.text(),/异常记录 · fixture_failure/)
  assert.match(ui.text(),/已阻断/)
  assert.deepEqual(ui.nodes().filter(n=>n.type==='article').map(n=>n.props['data-status']),
    ['failed_closed','failed_closed','blocked','blocked','completed'])
  const read=(id,link)=>readTrainingArtifact(id,link.href.split('/').at(-1),{root:f.root})
  for(const row of view.records){
    const {json}=await read(row.runId,row.terminal)
    assert.equal(json.sourceSha256,view.sourceSha256)
    assert.equal(json.record.status,row.status)
    for(const image of row.images)assert.deepEqual((await read(row.runId,image)).bytes,fs.readFileSync(f.file(image.path)))
  }
  const pic=view.records.find(row=>row.runId===a.runId).images[0]
  await assert.rejects(read(x.b.runId,pic),/research_artifact_not_found/)
  restart.dispose()
  x.publish([x.store(x.main),a,x.b,x.evaluation,x.offline])
  assert.equal(x.read().reasonCode,'research_arm_conflict')
  assert.deepEqual(f.rows(reopened),delivered)
  t.diagnostic(JSON.stringify({isolated:true,offline:true,replay:true,confirmed:a.metrics.D,uncertain:a.metrics.G,
    runs:delivered.map(r=>[r.runId,r.executionResult])}))
})

test('spatial verifies both phase ceilings, terminal identities, source-local image limits and historical access',async t=>{
  const f=fixture(t),hd=await hdResearchFixture(f)
  hd.publish(hd.all)
  const first=await hdResearchFixture(f,{spatial:true,budget:20})
  first.publish(first.all)
  assert.equal(first.read().available,true)
  const x=await hdResearchFixture(f,{spatial:true,depth:20})
  x.publish(x.all)
  assert.equal(x.read().available,true)
  assert.deepEqual(x.read().records.slice(0,5).map(r=>[r.updates,r.budget]),[[40,40],[20,20],[20,20],[0,0],[0,0]])
  const reject=(records,reason)=>{
    x.publish(records)
    const view=x.read()
    assert.equal(view.available,false)
    assert.equal(view.reasonCode,'research_'+reason)
    assert.equal(view.records.filter(row=>row.runId.startsWith('hd-joint-')).length,5)
  }
  reject(x.all.slice(0,4),'child_binding_conflict')
  reject([x.main,{...x.a,terminal:first.a.terminal},x.b,x.evaluation,x.offline],'child_binding_conflict')
  reject([x.store(first.main),x.a,x.b,x.evaluation,x.offline],'arm_conflict')
  const partial=x.store(first.a)
  reject([x.store(x.main),partial,x.b,x.evaluation,x.offline],'child_conflict')
  const blocked=x.store({...x.evaluation,status:'blocked'})
  const b=x.store(first.b)
  reject([x.store(first.main),partial,b,blocked,x.offline],'child_conflict')
  const active={...x.a,status:'running',terminal:null}
  const images=Array.from({length:96},(_,i)=>({...x.a.images[0],label:'image-'+i}))
  x.publish([{...active,images}])
  assert.equal(x.read().available,true)
  for(const [changes,reason] of [
    [{images:[...images,x.a.images[1]]},'images_invalid'],
    [{images:hd.a.images},'image_invalid'],
    [{images:[{...images[0],path:x.root+'/images/../forged.png'}]},'image_invalid'],
    [{updates:10,budget:11,metrics:{D:10,G:10}},'budget_invalid'],
    [{budget:21},'budget_invalid'],
    [{updates:21},'updates_invalid'],
    [{updates:10,metrics:{D:12,G:10}},'updates_invalid'],
    [{updates:10,metrics:{D:10,G:null}},'updates_invalid'],
    [{status:'completed',updates:17,metrics:{D:17,G:17}},'updates_invalid'],
    [{status:'completed',errorCode:'fixture_failure'},'updates_invalid'],
    [{status:'completed',updates:null,metrics:{D:20,G:null}},'updates_invalid'],
    [{status:'blocked'},'updates_invalid'],
    [{terminal:x.a.terminal},'running_terminal_conflict']
  ])reject([{...active,...changes}],reason)
  assert.deepEqual(f.rows(f.make()),[])
})

test('legacy spatial model display uses registered runs, retaining the historical package name separately',async t=>{
  const f=fixture(t),x=await hdResearchFixture(f,{spatial:true})
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const modelVersion='terrain_ecology_native_terrain_contrast_v1 + spatial_joint_v1 B'
  const a=x.store({...x.a,modelVersion}),b=x.store({...x.b,modelVersion})
  x.publish([a,b])
  const view=x.read()
  assert.equal(view.available,true)
  assert.deepEqual(view.records.map(row=>row.modelVersion),[modelVersion,modelVersion])
  const ui=uiHarness('src/shared/ai-console/controlled-research.tsx','ControlledResearch',{props:{data:view}})
  try{
    assert(ui.text().includes('实验组A模型高清联合基线 · hd_joint_local'))
    assert(ui.text().includes('实验组B模型二维空间候选 · spatial_joint_v1'))
    assert(!ui.text().includes('模型版本'+modelVersion))
    assert(ui.text().includes('历史整包标识 · '+modelVersion))
    const [left,right]=ui.nodes().filter(n=>n.type==='article')
    assert(!JSON.stringify(left).includes('spatial_joint_v1'))
    assert(!JSON.stringify(right).includes('hd_joint_local'))
  }finally{ui.unmount()}
})

test('independence binds the checkpoint, new pair counters, group, budget and two complete stages',async t=>{
  const f=fixture(t),x=await independenceResearchFixture(f,{depth:20})
  x.publish(x.all)
  const view=x.read()
  assert.equal(view.available,true,view.reasonCode)
  assert.deepEqual(view.records.map(r=>[r.updates,r.budget,r.metrics.累计对数??null]),
    [[40,40,null],[20,20,30],[20,20,30],[0,0,null],[0,0,null]])
  const {readTrainingArtifact}=await import('../../src/server/ai-console/training-history-store.mjs')
  for(const r of view.records){
    const read=link=>readTrainingArtifact(r.runId,link.href.split('/').at(-1),{root:f.root})
    assert.deepEqual((await read(r.terminal)).json.record,r)
    for(const image of r.images)assert.deepEqual((await read(image)).bytes,fs.readFileSync(f.file(image.path)))
  }
  const live={...x.a,status:'running',terminal:null}
  const reject=(row,code)=>{
    x.publish([row])
    const result=x.read()
    assert.equal(result.reasonCode,'research_'+code)
    assert.deepEqual(result.records,[])
  }
  for(const change of [{实验包:'spatial-164-v1'},{实验组:'F'},{实验组:'J+F'},{父断点:'a'.repeat(64)},{父断点:null}])
    reject({...live,metrics:{...live.metrics,...change}},'identity_conflict')
  for(const change of [{dataIdentity:'train-164'},{modelVersion:'spatial_joint_v1 B'},{runId:'independence-164-v2-f'}])
    reject({...live,...change},'identity_conflict')
  for(const cursor of [undefined,20,29,31,null])
    reject({...live,metrics:{...live.metrics,累计对数:cursor}},'cursor_conflict')
  reject({...x.main,metrics:{...x.main.metrics,累计对数:50}},'cursor_conflict')
  reject({...live,budget:25},'budget_invalid')
  reject({...live,budget:10,updates:10},'budget_invalid')
  reject({...live,metrics:{...live.metrics,G:19}},'updates_invalid')
  reject({...live,metrics:{...live.metrics,D:21}},'updates_invalid')
  reject({...x.offline,metrics:{...x.offline.metrics,D:1}},'updates_invalid')
  reject({...live,images:Array(49).fill(live.images[0])},'images_invalid')
  x.publish(x.all.slice(0,4))
  assert.equal(x.read().reasonCode,'research_child_binding_conflict')
  const early=x.store({...x.b,updates:10,metrics:{...x.b.metrics,累计对数:20,D:10,G:10}})
  x.publish([x.store(x.main),x.a,early,x.offline,x.evaluation])
  assert.equal(x.read().reasonCode,'research_child_conflict')
  assert.deepEqual(f.rows(f.make()),[])
})

test('independence preserves an unconfirmed update through shutdown and catch-up without inventing a cursor',async t=>{
  const f=fixture(t),x=await independenceResearchFixture(f,{failed:true})
  const live={...x.a,status:'running',phase:'生成器更新',terminal:null,errorCode:null}
  x.publish([live])
  const active=f.make(),watch=start(t,active)
  await watch.ready
  assert.equal(x.read().records[0].metrics.累计对数,11)
  assert.deepEqual(f.rows(active),[])
  watch.dispose()
  const a=x.store({...x.a,updates:null,metrics:{...x.a.metrics,G:null,累计对数:null}})
  const main=x.store({...x.main,updates:null,metrics:{...x.main.metrics,G:null}})
  x.publish([main,a,x.b,x.evaluation,x.offline])
  const ctx=f.make(),reopened=start(t,ctx)
  await reopened.ready
  const delivered=f.rows(ctx),result=x.read()
  assert.equal(result.available,true,result.reasonCode)
  assert.equal(delivered.length,5)
  assert(delivered.find(r=>r.runId===a.runId).completedText.includes('确认 D / G 2 / 未知'))
  assert.equal(delivered.find(r=>r.runId===x.b.runId).executionResult,'blocked')
  assert.equal(ctx.observeResearch().replayed,true)
  assert.deepEqual(f.rows(ctx),delivered)
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const ui=uiHarness('src/shared/ai-console/controlled-research.tsx','ControlledResearch',{props:{data:result}})
  try{
    assert(ui.text().includes('含继承的累计对数未知'))
    assert(ui.text().includes('含继承的累计对数未派发'))
    assert(ui.text().includes('确认更新 D / G2 / 未知'))
    assert(ui.text().includes('失败关闭'))
    assert(ui.text().includes('异常记录 · fixture_failure'))
  }finally{ui.unmount()}
})

for(const study of ['successor','natural','full'])test(study+' keeps verified full depth separate from a first-stage stop and rejects unregistered identities',async t=>{
  const f=fixture(t),x=await independenceResearchFixture(f,{[study]:true,depth:20})
  const {isResearchRun}=await import('../../src/server/ai-console/controlled-research.mjs')
  const {readTrainingArtifact}=await import('../../src/server/ai-console/training-history-store.mjs')
  for(const runId of ['independence-164-v10','independence-164-v9-a','independence-164-v9-j-copy','independence-164-v9-f-copy','independence-164-v8-f','independence-164-v8-j-copy','independence-164-v7-f','independence-164-v7-j-copy','independence-164-v6-a','independence-164-v6-j-copy','independence-164-v5-a','independence-164-v5-j-copy','independence-164-v4-b','independence-164-v3-b','independence-164-v3-f-copy'])
    assert.equal(isResearchRun(runId),false)
  for(const r of x.all)assert.equal(isResearchRun(r.runId),true)
  x.publish(x.all)
  const view=x.read()
  assert.equal(view.available,true,view.reasonCode)
  assert.deepEqual(view.records.map(r=>[r.updates,r.budget,r.metrics.已达深度??null]),
    [[40,40,30],[20,20,30],[20,20,30],[0,0,null],[0,0,null]])
  for(const r of view.records){
    const read=link=>readTrainingArtifact(r.runId,link.href.split('/').at(-1),{root:f.root})
    assert.deepEqual((await read(r.terminal)).json.record,r)
    for(const image of r.images)assert.equal(hash((await read(image)).bytes),image.sha256)
  }
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const ui=uiHarness('src/shared/ai-console/controlled-research.tsx','ControlledResearch',{props:{data:view}})
  try{
    assert(ui.text().includes('两段完成'))
    assert(ui.text().includes('两组共同已达深度 / 计划深度30 / 30'))
    if(study==='full'){
      assert(ui.text().includes('两组分别保留生效零步'))
      assert(!ui.text().includes('两组均冻结'))
    }
    if(study==='natural'){
      assert(ui.text().includes('两组均冻结地形与共享参数'))
      assert(!ui.text().includes('J 组 · 联合学习'))
    }
    assert(!ui.text().includes('续段未执行'))
  }finally{ui.unmount()}
  const reject=(row,code)=>{
    x.publish([row])
    const result=x.read()
    assert.equal(result.reasonCode,'research_'+code)
    assert.deepEqual(result.records,[])
  }
  const live={...x.a,status:'running',terminal:null}
  for(const change of [{实验包:'independence-164-v2'},{实验包:'independence-164-v4'},{实验组:'F'},{父断点:null}])
    reject({...live,metrics:{...live.metrics,...change}},'identity_conflict')
  for(const change of [{计划深度:20},{已达深度:20},{已达深度:null},{计划深度:undefined}])
    reject({...live,metrics:{...live.metrics,...change}},'depth_conflict')
  for(const change of [{续段:'成功'},{结论:null},{停止原因:undefined},{停止原因:' '}])
    reject({...live,metrics:{...live.metrics,...change}},'stage_invalid')
  reject({...x.a,metrics:{...x.a.metrics,续段:'未执行'}},'stage_conflict')
  const first={...x.a,updates:10,metrics:{...x.a.metrics,D:10,G:10,已达深度:20,累计对数:20}}
  reject(first,'stage_conflict')
  reject({...first,metrics:{...first.metrics,续段:'未执行'}},'stage_conflict')
  reject({...first,status:'stopped',metrics:{...first.metrics,续段:'中止'}},'stage_conflict')
  const injected=x.store({...x.main,status:'failed_closed',metrics:{...x.main.metrics,续段:'中止',已达深度:20,停止原因:'终态核验失败'}})
  x.publish([injected,x.a,x.b,x.evaluation,x.offline])
  assert.equal(x.read().reasonCode,'research_depth_conflict')
  assert.deepEqual(f.rows(f.make()),[])
})

for(const study of ['successor','natural','full'])for(const scenario of ['first','unknown','stopped'])test(study+' catches up once after a fully offline terminal, '+scenario,async t=>{
  const f=fixture(t),x=await independenceResearchFixture(f,{[study]:true,failed:scenario==='unknown'})
  const active=f.make(),watch=start(t,active)
  await watch.ready
  const live={...x.a,status:'running',phase:'首段',terminal:null,errorCode:null,
    metrics:{...x.a.metrics,续段:'待判定',结论:'进行中',停止原因:null}}
  x.publish([live])
  assert.equal(x.read().available,true)
  assert.deepEqual(active.observeResearch().eventIds,[])
  watch.dispose()
  let {main,a,b,evaluation}=x
  if(scenario==='unknown'){
    const unknown={G:null,已达深度:null,续段:'未知',停止原因:'生成器更新未确认'}
    a=x.store({...a,updates:null,metrics:{...a.metrics,...unknown,累计对数:null}})
    main=x.store({...main,updates:null,metrics:{...main.metrics,...unknown}})
  }
  if(scenario==='stopped'){
    const stop={status:'stopped',errorCode:'cancelled'},reason={停止原因:'受控取消',结论:'保留已确认更新'}
    a=x.store({...a,...stop,metrics:{...a.metrics,...reason,续段:'未执行'}})
    b=x.store({...b,...stop,updates:13,metrics:{...b.metrics,...reason,续段:'中止',D:14,G:13,累计对数:23,已达深度:23}})
    evaluation=x.store({...evaluation,status:'blocked',metrics:{...evaluation.metrics,结论:'未评价'}})
    main=x.store({...main,...stop,updates:23,metrics:{...main.metrics,...reason,续段:'中止',D:24,G:23}})
  }
  x.publish([main,a,b,evaluation,x.offline])
  const data=x.read()
  assert.equal(data.available,true,data.reasonCode)
  assert.deepEqual(f.rows(active),[])
  const first=restartResearchObserver(f)
  assert.equal(first.replayed,true)
  assert.equal(first.events.length,5)
  const next=restartResearchObserver(f)
  assert.deepEqual(next,first)
  for(const row of data.records){
    const event=first.events.find(r=>r.runId===row.runId)
    assert.equal(event.evidenceReferences[0].sha256,row.terminal.sha256)
    assert.equal(event.acceptanceStatus,'unknown')
    if(row.budget){
      assert(event.completedText.includes('续段'+row.metrics.续段))
      assert(event.completedText.includes('停止原因 '+row.metrics.停止原因))
      assert(event.completedText.includes('本轮新增完整更新对 '+(row.updates??'未知')))
      assert(event.completedText.includes('不计入正式训练或独立 GPU 资格'))
    }
  }
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const ui=uiHarness('src/shared/ai-console/controlled-research.tsx','ControlledResearch',{props:{data}})
  try{
    const required={first:['首段完成 · 续段未执行','停止原因质量门未通过','两组共同已达深度 / 计划深度20 / 30'],
      unknown:['失败关闭','续段未知','生成器更新未确认','确认更新 D / G2 / 未知','含继承的累计对数未派发'],
      stopped:['已中止','续段中止','停止原因受控取消','确认更新 D / G24 / 23','已达深度 / 计划深度23 / 30']}
    for(const text of required[scenario])assert(ui.text().includes(text),text)
    assert(!ui.text().includes('两段完成'))
  }finally{ui.unmount()}
  t.diagnostic(JSON.stringify({isolated:true,scenario,readback:'two independent processes',runs:data.records.map(row=>({
    id:row.runId,status:row.status,D:row.metrics.D,G:row.metrics.G,depth:row.metrics.已达深度,stage:row.metrics.续段,stop:row.metrics.停止原因
  }))}))
})

for(const id of ['independence-164-v7','independence-164-v8'])test(id+' single J verifies the exact run set, schedule, counters and three immutable child bindings',async t=>{
  const readout=id==='independence-164-v8',other=readout?'independence-164-v7':'independence-164-v8'
  const f=fixture(t),x=await independenceResearchFixture(f,{single:true,readout,depth:20})
  const {isResearchRun,researchControllerRoot}=await import('../../src/server/ai-console/controlled-research.mjs')
  const {readTrainingArtifact}=await import('../../src/server/ai-console/training-history-store.mjs')
  x.publish(x.all)
  const data=x.read()
  assert.equal(data.available,true,data.reasonCode)
  assert.deepEqual(data.records.map(row=>[row.runId,row.updates,row.budget,row.metrics.已达深度]),[
    [id,20,20,30],[id+'-j',20,20,30],[id+'-eval',0,0,undefined],[id+'-offline',0,0,undefined]])
  for(const row of data.records){
    assert(isResearchRun(row.runId))
    assert.equal(researchControllerRoot(row.runId),row.kind==='research'?x.root:null)
    assert.equal(row.metrics.实验组,'J')
    const load=binding=>readTrainingArtifact(row.runId,binding.href.split('/').at(-1),{root:f.root})
    assert.deepEqual((await load(row.terminal)).json.record,row)
    for(const image of row.images)assert.equal(hash((await load(image)).bytes),image.sha256)
  }
  const reject=(row,change,metrics={})=>{
    x.publish([{...row,status:'running',terminal:null,...change,metrics:{...row.metrics,...metrics}}])
    const view=x.read()
    assert.equal(view.available,false,JSON.stringify({change,metrics}))
    assert.deepEqual(view.records,[])
  }
  for(const row of x.all){
    for(const change of [{实验包:other},{实验包:'independence-164-v6'},{实验组:'J+F'},{实验组:'F'},{模式:'observe'},{模式:'paired'},{模式:undefined}])
      reject(row,{},change)
    reject(row,{runId:row.runId.replace(id,other)},{实验包:other})
  }
  const [image]=x.a.images
  reject(x.a,{images:[{...image,path:image.path.replace(id,other)}]})
  for(const row of [x.main,x.a]){
    for(const change of [{已达深度:29},{计划深度:20},{未知更新:1},{未知更新:null},{新增D:0},{新增G:undefined},
      {累计D:20},{累计G:119},{剩余D:201},{剩余G:null}])reject(row,{},change)
    for(const budget of [0,10,40])reject(row,{budget})
  }
  for(const row of [x.offline,x.evaluation]){
    reject(row,{budget:20})
    reject(row,{updates:1},{D:1,G:1})
    reject(row,{},{累计D:100})
    reject(row,{},{已达深度:30})
  }
  const pending={...x.a,status:'running',terminal:null,updates:null,metrics:{...x.a.metrics,
    D:null,G:null,新增D:null,新增G:null,累计D:null,累计G:null,未知更新:2,剩余D:null,剩余G:null,
    累计对数:null,已达深度:null,续段:'执行中',结论:'进行中'}}
  x.publish([pending])
  assert.equal(x.read().available,true)
  for(const change of [{新增D:0},{累计G:100},{未知更新:0},{剩余D:220},{已达深度:10,累计对数:10}])reject(pending,{},change)
  reject(x.a,{runId:id+'-f'})
  reject(x.a,{runId:id+'-j-copy'})
  x.publish([x.main,x.a,x.offline])
  assert.equal(x.read().reasonCode,'research_child_binding_conflict')
  const impostor=x.store({...x.a,updates:10,metrics:{...x.a.metrics,D:10,G:10,已达深度:20,累计对数:20,续段:'未执行',
    停止原因:'未满足质量门',新增D:10,新增G:10,累计D:110,累计G:110,剩余D:210,剩余G:210}})
  x.publish([x.main,impostor,x.offline,x.evaluation])
  assert.equal(x.read().reasonCode,'research_child_binding_conflict')
  x.publish([x.store(x.main),impostor,x.offline,x.evaluation])
  assert.equal(x.read().reasonCode,'research_depth_conflict')
  assert.deepEqual(f.rows(f.make()),[])
})

test('1648-F preparation failure keeps the controller F+J label without inventing updates',async t=>{
  const f=fixture(t),x=await independenceResearchFixture(f,{timing:true,preparationFailed:true})
  const row=group=>x.store({...x.offline,metrics:{...x.offline.metrics,实验组:group}})
  x.publish([row('F+J')])
  const data=x.read()
  assert.equal(data.available,true,data.reasonCode)
  assert.deepEqual(data.records.map(x=>[x.kind,x.status,x.metrics.实验组,x.updates]),
    [['offline_diagnostic','failed_closed','F+J',0]])
  x.publish([row('F+F')])
  assert.equal(x.read().reasonCode,'research_identity_conflict')
})

for(const depth of [2,3])test('1634-B real-update timing projection with inherited B10 at '+(10+depth),async t=>{
  const f=fixture(t),ctx=f.make()
  const x=await independenceResearchFixture(f,{timing:true,depth})
  x.publish(x.all)
  const data=x.read()
  assert.equal(data.available,true,data.reasonCode)
  assert.equal(data.records[0].metrics.累计D,120+2*depth)
  assert.equal(data.records[0].metrics.已达深度,10+depth)
  const saved=ctx.observeResearch().eventIds
  assert.equal(saved.length,5)
  assert.deepEqual(ctx.observeResearch().eventIds,saved)
  assert.equal(f.rows(ctx).length,5)
})

for(const depth of [49,97])test('1642-C paired projections bind the signed depth and the timing predecessor at '+depth,async t=>{
  const f=fixture(t),runId='independence-164-v9'
  const timing=await independenceResearchFixture(f,{timing:true,depth:3})
  const x=await independenceResearchFixture(f,{paired:true,continuous:true,depth})
  const name='data/ai-painter/system-governance/ai-painter-'+runId+'.json'
  const plan={runId,arms:['F','J'],segments:[49,48],storageContract:{revision:'WORLD-BASELINE-001/M02/1642-C'}}
  const policy=f.write(name,plan)
  f.write(x.root+'/package.json',{runId,policy,policyText:JSON.stringify(plan)})
  x.publish(x.all)
  assert.equal(x.read().available,false)
  timing.publish(timing.all)
  const data=x.read()
  assert.equal(data.available,true,data.reasonCode)
  const current=data.records.find(r=>r.runId===runId)
  assert.equal(current.metrics.累计D,126+depth*2)
  assert.equal(current.metrics.已达深度,10+depth)
  f.write(x.root+'/package.json',{runId,policy,policyText:JSON.stringify({...plan,segments:[50,48]})})
  assert.equal(x.read().available,false)
})

test('v9 paired final window shows inherited progress and only the joint balance',async t=>{
  const f=fixture(t)
  f.make()
  const x=await independenceResearchFixture(f,{paired:true,depth:5})
  x.publish(x.all)
  const data=x.read()
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const mode='src/shared/ai-console/controlled-research.tsx'
  for(const row of data.records){
    if(!['research','research_arm'].includes(row.kind))continue
    const total=row.kind==='research'
    Object.assign(row.metrics,{已达深度:107,计划深度:107,累计D:total?332:324,累计G:total?332:324,
      剩余D:total?0:8,剩余G:total?0:8,...(total?{F有效对数:97,J有效对数:97}: {累计对数:107})})
  }
  const ui=uiHarness(mode,'ControlledResearch',{props:{data}})
  try{
    const text=ui.text()
    assert(text.includes('两组共同已达深度 / 计划深度107 / 107'))
    assert(text.includes('两段完成')&&!text.includes('完成深度未核验'))
    assert(text.includes('专项累计 D / G332 / 332')&&!text.includes('专项累计 D / G324 / 324'))
    assert(text.includes('专项剩余 D / G0 / 0')&&!text.includes('专项剩余 D / G8 / 8'))
    assert(text.includes('F有效对数97')&&text.includes('J有效对数97'))
  }finally{ui.unmount()}
  data.records.find(row=>row.kind==='research').metrics.已达深度=103
  const inconsistent=uiHarness(mode,'ControlledResearch',{props:{data}})
  try{assert(inconsistent.text().includes('完成深度未核验'))}finally{inconsistent.unmount()}
})

for(const depth of [4,5])test('v9 paired checkpoint, counters, offline catch-up and restart at '+(10+depth),async t=>{
  const f=fixture(t)
  const ctx=f.make()
  const x=await independenceResearchFixture(f,{paired:true,depth})
  const {isResearchRun}=await import('../../src/server/ai-console/controlled-research.mjs')
  for(const row of x.all)assert.equal(isResearchRun(row.runId),true,row.runId)
  x.publish(x.all)
  const data=x.read()
  assert.equal(data.available,true,data.reasonCode)
  assert.equal(data.records.length,5)
  assert.deepEqual(f.rows(ctx),[])
  const snapshot=restartResearchObserver(f)
  assert.equal(snapshot.events.length,5)
  assert.deepEqual(restartResearchObserver(f),snapshot)
  for(const row of x.all){
    const event=snapshot.events.find(e=>e.runId===row.runId)
    assert.equal(event.acceptanceStatus,'unknown')
    assert.equal(event.evidenceReferences[0].sha256,row.terminal.sha256)
    assert(event.completedText.includes('模式 双路'))
    if(row.budget){
      const n=row.kind==='research'?depth*2:depth
      assert.equal(row.metrics.G,n)
      assert.equal(row.metrics.D,n)
      assert.equal(row.metrics.已达深度,10+depth)
      assert.equal(row.metrics.累计D,120+n)
      assert.equal(row.metrics.剩余G,200-n)
    }
  }
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const ui=uiHarness('src/shared/ai-console/controlled-research.tsx','ControlledResearch',{props:{data}})
  try{
    for(const term of ['模式双路','两组共同已达深度 / 计划深度'+(10+depth)+' / 15',
      '专项累计 D / G'+(120+2*depth)+' / '+(120+2*depth),
      depth===4?'首段完成 · 续段未执行':'两段完成','二维位置候选','读出投影对照'])
      assert(ui.text().includes(term),term)
  }finally{ui.unmount()}
  for(const wrong of [{模式:'single'},{累计D:120+depth},{计划深度:30},{已达深度:20},{实验组:'J'}]){
    const main=x.store({...x.main,metrics:{...x.main.metrics,...wrong}})
    x.publish([main,x.a,x.b,x.evaluation,x.offline])
    assert(!x.read().records.some(r=>r.runId===main.runId))
  }
})

for(const readout of [false,true])for(const scenario of ['first','unknown','blocked'])test((readout?'v8':'v7')+' single J resumes offline once without replaying earlier failures or formal training, '+scenario,async t=>{
  const f=fixture(t),ctx=f.make()
  f.commit(1)
  await ctx.observeCommittedRegistry()
  const prior=await independenceResearchFixture(f,readout?{single:true,preparationFailed:true}:{full:true,failed:true})
  prior.publish(prior.all)
  const historic=readout?1:5
  assert.equal(ctx.observeResearch().eventIds.length,historic)
  const before=f.rows(ctx)
  assert.equal(before.length,historic+1)
  if(readout)assert.equal(before.find(r=>r.runId==='independence-164-v7-offline').executionResult,'failed')
  const x=await independenceResearchFixture(f,{single:true,readout,failed:scenario!=='first'})
  const watch=start(t,ctx)
  await watch.ready
  let {a,main}=x
  const live={...a,status:'running',phase:'首段',terminal:null,errorCode:null,
    metrics:{...a.metrics,续段:'待判定',结论:'进行中',停止原因:null}}
  x.publish([live])
  assert.equal(x.read().available,true)
  assert.equal(x.read().records[0].terminal,null)
  assert.equal(ctx.observeResearch().eventIds.length,historic)
  watch.dispose()
  if(scenario!=='first'){
    const unknown=scenario==='unknown'
    const facts=unknown?{D:2,G:null,新增D:2,新增G:null,累计D:102,累计G:null,未知更新:1,剩余D:218,剩余G:null,续段:'未知',停止原因:'生成器更新未确认'}:
      {D:0,G:0,新增D:0,新增G:0,累计D:100,累计G:100,未知更新:0,剩余D:220,剩余G:220,续段:'未执行',停止原因:'派发前停止'}
    a=x.store({...a,...unknown?{}:{status:'blocked',startedAtUtc:null,elapsedSeconds:null,images:[]},updates:facts.G,
      metrics:{...a.metrics,...facts,已达深度:null,累计对数:null}})
    main=x.store({...main,updates:facts.G,metrics:{...main.metrics,...facts,已达深度:null}})
  }
  x.publish([main,a,x.evaluation,x.offline])
  const data=x.read()
  assert.equal(data.available,true,data.reasonCode)
  assert.deepEqual(f.rows(ctx),before)
  const first=restartResearchObserver(f)
  assert.equal(first.replayed,true)
  assert.deepEqual(restartResearchObserver(f),first)
  assert.equal(first.events.length,before.length+4)
  assert.deepEqual(first.events.filter(event=>before.some(r=>r.runId===event.runId)),before)
  for(const row of [main,a,x.evaluation,x.offline]){
    const event=first.events.find(e=>e.runId===row.runId)
    assert.equal(event.originalEventAtUtc,row.updatedAtUtc)
    assert.equal(event.evidenceReferences[0].sha256,row.terminal.sha256)
    assert.equal(event.acceptanceStatus,'unknown')
    assert(event.completedText.includes('模式 单路'))
    assert(!event.completedText.includes('两组共同'))
    if(row.budget){
      assert(event.completedText.includes('专项累计 D / G '+row.metrics.累计D+' / '+(row.metrics.累计G??'未知')))
      assert(event.completedText.includes('专项剩余 D / G '+row.metrics.剩余D+' / '+(row.metrics.剩余G??'未知')))
      assert(event.completedText.includes('未知更新 '+row.metrics.未知更新))
      assert(event.completedText.includes('停止原因 '+row.metrics.停止原因))
    }
  }
  const {uiHarness}=await import('./helpers/local-backup-ui.mjs')
  const ui=uiHarness('src/shared/ai-console/controlled-research.tsx','ControlledResearch',{props:{data:{...data,records:data.records.slice(0,4)}}})
  try{
    const required={first:['首段完成 · 续段未执行','已达深度 / 计划深度20 / 30','停止原因质量门未通过'],
      unknown:['失败关闭','新增 D / G2 / 未知','专项累计 D / G102 / 未知','专项剩余 D / G218 / 未知','未知更新1','生成器更新未确认'],
      blocked:['已阻断','含继承的累计对数未派发','已达深度 / 计划深度未派发 / 30','停止原因派发前停止']}
    for(const label of ['模式单路','实验组J',...required[scenario]])assert(ui.text().includes(label),label)
    for(const label of ['两组共同','F 组','两段完成',main.runId+'-f'])assert(!ui.text().includes(label),label)
    assert.equal(ui.text().includes('Post-Readout'),readout)
  }finally{ui.unmount()}
})

for(const runId of ['independence-164-v3','independence-164-v5','independence-164-v6','independence-164-v7','independence-164-v8'])test(runId+' registry markers verify CPU completion without emitting separate training events',async t=>{
  const {researchControllerRoot}=await import('../../src/server/ai-console/controlled-research.mjs')
  const receipt={runId,phase:'cpu',prepared:true,checkedReload:true,
    status:'research_inputs_verified',executionState:'completed',forwards:15,cuda:false}
  for(const change of [null,{status:'completed'},{executionState:undefined},{checkedReload:false},{forwards:0},{cuda:true}]){
    const f=fixture(t),ctx=f.make()
    const evidence=f.write(researchControllerRoot(runId)+'/cpu/result.json',{...receipt,...change})
    f.commit(1,{research:{runId,evidence}})
    const result=await ctx.observeCommittedRegistry()
    assert.equal(result.coverage.unsupportedSchemasObserved,change?1:0)
    assert.deepEqual(result.eventIds,[])
    assert.deepEqual(f.rows(ctx),[])
  }
})

for(const study of ['repair','natural','full'])test(study+' preserves predecessor receipts and rejects cross-package or false depth claims',async t=>{
  const f=fixture(t),ctx=f.make()
  const prior=await independenceResearchFixture(f,study==='full'?{natural:true,depth:20}:study==='natural'?{repair:true,depth:20}:{successor:true,failed:true})
  prior.publish(prior.all)
  assert.equal(ctx.observeResearch().eventIds.length,5)
  const before=f.rows(ctx)
  const next=await independenceResearchFixture(f,{[study]:true,depth:20})
  for(const metrics of [{实验包:prior.main.runId},{实验组:'F'},{已达深度:20},{计划深度:20},{续段:'未执行'}]){
    next.publish([{...next.a,metrics:{...next.a.metrics,...metrics}}])
    const result=next.read()
    assert.equal(result.available,false)
    assert.deepEqual(result.records.map(row=>row.runId),prior.all.map(row=>row.runId))
    assert.equal(ctx.observeResearch().eventIds.length,5)
  }
  next.publish(next.all)
  const view=next.read()
  assert.equal(view.available,true,view.reasonCode)
  assert.deepEqual(view.sources.map(x=>x.source),[next.source,prior.source])
  assert.equal(ctx.observeResearch().eventIds.length,10)
  const rows=f.rows(ctx)
  assert.equal(rows.length,10)
  assert.deepEqual(rows.filter(row=>before.some(old=>old.runId===row.runId)),before)
  assert.deepEqual(restartResearchObserver(f),{replayed:true,events:rows})
})
