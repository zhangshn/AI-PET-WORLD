import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
// Storage captures cwd at module initialization. Bind the registered root
// before either independent fixture changes cwd, regardless of test filters.
import {projectRoot as registeredRoot} from '../../scripts/lib/ai-pet-world-storage.mjs'
import {loadLoopRuntime} from './helpers/world-evolution-loop-loader.mjs'
import {readArchivedDay30Store} from './helpers/natural-frame-store.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {readNaturalPlayerWeatherProgress as read} from '../../src/server/world-player-access/weather-progress.mjs'
const file='data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json'
const bytes=fs.readFileSync(file),record=JSON.parse(bytes),fileSha256=createHash('sha256').update(bytes).digest('hex')
const grant={ok:true,accountId:'component-read',permission:'world.read',ownerId:record.ownerId,worldId:record.worldId,playerId:record.playerId}
const input={record,fileSha256}
test('actual first-region Store grant and durable endpoint yield exact player-safe progress and span',async()=>{
 const x=await read(grant,input);assert.equal(x.status,'exhausted');assert.equal(x.reason,'validated_horizon_exhausted')
 assert.equal(x.day,30);assert.equal(x.validatedThroughDay,30);assert.equal(x.daysRemaining,0)
 assert.equal(x.simulationStartUtc,'2020-01-08T00:00:00.000Z');assert.equal(x.simulationEndUtc,'2020-02-07T00:00:00.000Z')
 assert(Number.isFinite(Date.parse(x.verifiedAtUtc)));assert.deepEqual(Object.keys(x).sort(),['day','daysRemaining','reason','simulationEndUtc','simulationStartUtc','status','validatedThroughDay','verifiedAtUtc'])
 const both=await Promise.all([read(grant,input),read(grant,input)]);assert.deepEqual(both[0],both[1])
 both[0].status='edited';assert.equal(both[1].status,'exhausted')
})
test('missing, wrong-world and non-read grants cannot open local evidence',async t=>{
 let opened=0;const spy=t.mock.method(fs,'lstatSync',()=>{opened++;throw Error('unauthorized opened a file')})
 for(const g of [undefined,{...grant,ok:false},{...grant,permission:'control'},{...grant,worldId:'other'},{...grant,ownerId:'other'},{...grant,playerId:'other'},{...grant,accountId:''}]){
  const state=await read(g,input);assert.equal(state.status,'unavailable');assert.equal(state.day,null);assert.equal(state.verifiedAtUtc,null)
 }
 spy.mock.restore();assert.equal(opened,0)
})
test('partial cross-version inputs remain unavailable even alongside an authorized in-flight read',async()=>{
 const modified=structuredClone(record);modified.worldState.payload.environment.evolution.weather.values[2]++
 const [valid,bad,stale]=await Promise.all([read(grant,input),read(grant,{record:modified,fileSha256}),read(grant,{record,fileSha256:'0'.repeat(64)})])
 assert.equal(valid.status,'exhausted');for(const v of [bad,stale]){assert.equal(v.status,'unavailable');assert.equal(v.simulationEndUtc,null)}
})
test('missing original service-account identity cannot be hidden by a previously valid projection; no files are modified',async t=>{
 assert.equal((await read(grant,input)).status,'exhausted')
 const prior=fs.lstatSync;let observed=0
 const spy=t.mock.method(fs,'lstatSync',function(filename,...args){
   if(String(filename).replaceAll('\\','/').endsWith('/world-weather-service/mvp-natural-world-001/accounting/identity.json')){
      observed++;throw Object.assign(Error('simulated missing source'),{code:'ENOENT'})
   }
   return prior.call(this,filename,...args)
 })
 const bad=await read(grant,input);spy.mock.restore();assert(observed>0);assert.equal(bad.status,'unavailable');assert.equal(bad.daysRemaining,null)
 assert.equal((await read(grant,input)).status,'exhausted')
})

test('read-only replay verifies 14 sealed weather commands after relocation and preserves the live identity check', async () => {
 const {readArchivedProjectCommandReceipt,validateProjectCommandBackgroundReceipt}=await import('../../scripts/lib/ai-painter-autonomous-background-launcher-v1.mjs')
 const {preMigrationWeatherCommand}=await import('../../scripts/lib/natural-world-store-relocation.mjs')
 const root='.runtime/ai-painter/world-weather-service/'+record.worldId+'/launches'
 const {record:weather}=readArchivedDay30Store()
 const commit=weather.worldState.payload.environment.evolution.commit
 const marker=fs.readFileSync(file+'.evolution/'+commit.businessKey+'.'+commit.eventSha256+'.commit.json')
 const digest=createHash('sha256').update(marker).digest('hex')
 for(let i=1;i<=14;i++){
   const launchIdentity='scheduled-weather-v5-production-'+i
   const receipt=JSON.parse(fs.readFileSync(root+'/'+launchIdentity+'/launch-receipt.json'))
   const options={launchIdentity,runnerPath:receipt.runnerPath,runnerArgs:['--serve',String(i)],receiptRoot:root,receipt}
   const archive=preMigrationWeatherCommand(file,weather.tick,digest,i)
   assert.deepEqual(readArchivedProjectCommandReceipt(options,archive),{launchIdentity,status:'verified_historical_exit'})
   assert.throws(()=>validateProjectCommandBackgroundReceipt(options),/namespace identity changed/)
   assert.throws(()=>readArchivedProjectCommandReceipt(options,{...archive,receiptAndTerminalSha256:'0'.repeat(64)}),/archived command bytes differ/)
   assert.throws(()=>readArchivedProjectCommandReceipt(options,{...archive,recordedProjectRoot:process.cwd()}),/namespace identity changed/)
 }
 assert.equal(preMigrationWeatherCommand(file,weather.tick,'0'.repeat(64),1),null)
 assert.equal(preMigrationWeatherCommand(file,weather.tick,digest,15),null)
 assert.equal(preMigrationWeatherCommand('other-world',weather.tick,digest,1),null)
})

test('archived progress fails closed on missing or changed source bytes and grants no live release',async t=>{
 const {scheduledAuthority,scheduledPlayerAuthority}=await import('../../scripts/lib/natural-world-scheduled-head.mjs')
 const {createEvolutionInputReader}=await import('../../scripts/lib/natural-world-evolution-input.mjs')
 const {readArchivedScheduledWeatherRelease}=await import('../../scripts/lib/ai-painter-autonomous-package-decision-core-v3.mjs')
 const root=process.cwd(),reader=createEvolutionInputReader(root)
 const evidence=(logical,max)=>{const bytes=reader.read(logical,max);return {bytes,sha256:createHash('sha256').update(bytes).digest('hex')}}
 assert.throws(()=>scheduledAuthority(root,evidence),/ai-painter-owned-worker-native-v1/)
 assert.throws(()=>scheduledPlayerAuthority(root,evidence,'0'.repeat(64)),/ai-painter-owned-worker-native-v1/)
 const archived=readArchivedScheduledWeatherRelease(root)
 assert.equal(archived.verificationStatus,'verified_historical_weather_display')
 assert(!Object.hasOwn(archived,'ticketIssuer'))
 const fileName='b2925ccdf6e5f3571c868bfaceb3fa5631267d3ab686a8b4e74bb28e0c4cce4c.bin'
 const open=fs.openSync,readBytes=fs.readSync,close=fs.closeSync
 let missing=true,descriptor=null,changed=false
 t.mock.method(fs,'openSync',function(p,...args){
   if(!String(p).endsWith(fileName))return open.call(this,p,...args)
   if(missing)throw Object.assign(Error('missing historical weather source'),{code:'ENOENT'})
   descriptor=open.call(this,p,...args);return descriptor
 })
 t.mock.method(fs,'readSync',function(fd,buffer,offset,...args){
   const count=readBytes.call(this,fd,buffer,offset,...args)
   if(fd===descriptor&&count>0){buffer[offset]^=1;changed=true}
   return count
 })
 t.mock.method(fs,'closeSync',function(fd){if(fd===descriptor)descriptor=null;return close.call(this,fd)})
 assert.equal((await read(grant,input)).status,'unavailable')
 missing=false
 assert.equal((await read(grant,input)).status,'unavailable');assert(changed)
 t.mock.restoreAll()
 assert.equal((await read(grant,input)).day,30)
})

test('only the registered relocated Store can read the sealed pre-migration transaction location', async () => {
  const {isRelocatedCommittedWorldPath} = await import('../../scripts/lib/natural-world-store-relocation.mjs')
  const {record:weather}=readArchivedDay30Store()
  const {businessKey, eventSha256} = weather.worldState.payload.environment.evolution.commit
  const marker = fs.readFileSync(file + '.evolution/' + businessKey + '.' + eventSha256 + '.commit.json')
  const journal = JSON.parse(marker)
  const digest = createHash('sha256').update(marker).digest('hex')
  const destination = 'D:/AI-PET-WORLD/workspace/' + file
  assert.equal(isRelocatedCommittedWorldPath(destination, journal.recordPath, weather.tick, digest), true)
  assert.equal(isRelocatedCommittedWorldPath(destination + '.copy', journal.recordPath, weather.tick, digest), false)
  assert.equal(isRelocatedCommittedWorldPath(destination, destination, weather.tick, digest), false)
  assert.equal(isRelocatedCommittedWorldPath(destination, journal.recordPath, weather.tick - 1, digest), false)
  assert.equal(isRelocatedCommittedWorldPath(destination, journal.recordPath, weather.tick, '0'.repeat(64)), false)
})

function resolvePlayerSource(src,id,context,next){
   if (context.parentURL?.startsWith(src)) {
     if (id === 'next/server') return next('next/server.js', context)
     if (id === '@/world/game-map-frame') return next(src+'world/game-map-frame/game-map-runtime-frame-store.ts',context)
     if (id.startsWith('@/')) return next(src + id.slice(2), context)
     if (id.startsWith('.') && !path.extname(id)) return next(new URL(id + '.ts', context.parentURL).href, context)
   }
   return next(id,context)
}

async function replayCommittedPlayerStore(project,sandbox){
 const root=path.join(sandbox,'data/world-runtime'),source=path.join(project,file),privateHead=path.join(sandbox,file)
 // Transaction markers contain the absolute Store path. Replaying the real requests
 // gives the copy valid local markers while retaining the original record and receipt bytes.
 const runtime = await loadLoopRuntime(project)
 const store = runtime.store.createProductionWorldRuntimeStore(root)
 const digest = 'c332e70428226a65c4c467ad3a5a8f7b80a79d5820a3b59899b480832ce9f719'
 const maintenanceKey = '1ed773e90e0bc4d51505b7f72c030fcf2da34c3208bb29b475082f86ac2b2c3d'
 const saved = fs.readFileSync(source + '.evolution/' + maintenanceKey + '.' + digest + '.record.json')
 assert.equal(createHash('sha256').update(saved).digest('hex'),digest)
 const head = JSON.parse(saved)
 const chain = []
 let snapshot = head
 for (let cursor = 32; cursor > 0; cursor--) {
   assert.equal(snapshot.eventCursor,cursor)
   const commit = snapshot.worldState.payload.environment.evolution.commit
   const prefix = source + '.evolution/' + commit.businessKey + '.'
   const event = JSON.parse(fs.readFileSync(prefix + commit.eventSha256 + '.event.json'))
   const receipt = JSON.parse(fs.readFileSync(prefix + 'receipt.json'))
   assert.equal(event.cursor, snapshot.eventCursor)
   assert.equal(receipt.recordContentSha256, snapshot.recordContentSha256)
   chain.unshift({snapshot, event, receipt})
   snapshot = JSON.parse(fs.readFileSync(prefix + event.before.expectedFileSha256 + '.before.json'))
 }
 assert.equal(snapshot.eventCursor,0)
 const unseal = saved => {
   const fields={...saved}
   for(const key of ['worldFactsPayloadSha256','statePayloadSha256','recordContentSha256'])delete fields[key]
   return fields
 }
 const origin = await store.writeNatural({record:unseal(snapshot), expectedTick:-1, expectedStateVersion:-1, expectedFileSha256:null})
 assert(origin.ok, origin.message)
 for (const item of chain) {
   const {expectedTick,expectedStateVersion,expectedFileSha256} = item.event.before
   const result = await store.writeNaturalTransition({record:unseal(item.snapshot), event:item.event, expectedTick,expectedStateVersion,expectedFileSha256})
   assert(result.ok, result.message)
   assert.deepEqual(result.receipt, item.receipt)
 }
 assert(fs.readFileSync(privateHead).equals(saved))

 return {privateHead,head,digest,saved,chain,maintenanceKey}
}

test('sealed weather qualification leaves the committed player view and adjacent history pages readable', async t => {
 const project = process.cwd()
 const tmp = fs.realpathSync(path.join(project, 'tmp'))
 const sandbox = fs.mkdtempSync(path.join(tmp, 'natural-player-sealed-'))
 t.after(() => {
   process.chdir(project)
   assert.equal(path.dirname(fs.realpathSync(sandbox)), tmp)
   fs.rmSync(sandbox, {recursive:true, force:true})
 })

 const {privateHead,head,digest,saved,chain,maintenanceKey}=await replayCommittedPlayerStore(project,sandbox)

 // Supply only the service records read before the qualification gate. No dataset,
 // account database, image or model is copied into this replica.
 const service = '.runtime/ai-painter/world-weather-service/' + head.worldId
 const step = service + '/steps/' + head.tick
 const release = 'data/ai-painter/capability-releases/sakaerat-weather-153-scheduled-v5/release.json'
 for (const name of ['data/ai-painter/system-governance/ai-painter-capability-release-registry-v2.json',
   release, service + '/accounting/accounting.sqlite', ...['input','output','process'].map(key => step + '/' + key + '.json')]) {
   const target = path.join(sandbox, name)
   fs.mkdirSync(path.dirname(target), {recursive:true})
   fs.copyFileSync(path.join(project, name), target, fs.constants.COPYFILE_EXCL)
 }
 const sealed = path.join(sandbox, JSON.parse(fs.readFileSync(path.join(sandbox, release))).bindings.datasetRelease.path)
 fs.mkdirSync(path.dirname(sealed), {recursive:true})
 const inspect = fs.lstatSync
 let denied = 0
 let duringReview
 t.mock.method(fs, 'lstatSync', function(name, ...args) {
   if (name === sealed) { denied++; duringReview?.(); throw Object.assign(Error('weather qualification data sealed'), {code:'EACCES'}) }
   return inspect.call(this, name, ...args)
 })

 // Resolve the app's TS aliases to their original implementations. The view accepts
 // the existing post-authorization fixture grant; this test never calls a session route.
 const src = pathToFileURL(path.join(project, 'src') + path.sep).href
 const privateCode = pathToFileURL(path.join(sandbox, 'scripts/lib') + path.sep).href
 const code = pathToFileURL(path.join(project, 'scripts/lib') + path.sep).href
 const hook = registerHooks({resolve(id, context, next) {
   if (id.startsWith(privateCode)) return next(code + id.slice(privateCode.length), context)
   return resolvePlayerSource(src,id,context,next)
 }})
 t.after(() => hook.deregister())
 const {readNaturalPlayerView} = await import(src + 'world/runtime/natural-player-view.ts')
 process.chdir(sandbox)
 const view = cursor => readNaturalPlayerView(grant, true, cursor)
 const first = await view()
 assert(first)
 const second = await view(first.history.older)
 assert(second)
 assert.equal(denied, 2, 'both requests reached the sealed release binding')
 for (const page of [first,second]) {
   assert.deepEqual([page.worldId,page.tick,page.stateVersion,page.eventCount,page.lastEvent],
     [head.worldId,30,32,32,'maintenance'])
   assert.deepEqual(page.weatherProgress, {status:'unavailable'})
   assert.equal(page.frameStatus, 'missing')
   assert.equal(page.date, '2020-02-07')
   assert.equal(page.weather.dayUtc, '2020-02-06')
   assert.deepEqual([page.weather.rain,page.weather.humidity,page.weather.temperature,page.weather.wind],
     head.worldState.payload.environment.evolution.weather.values)
   assert.equal(page.history.status,'available')
 }
 assert.deepEqual(first.history.entries.map(entry => [entry.cursor,entry.kind]), [[32,'maintenance'],[31,'evolution'],[30,'evolution']])
 assert.deepEqual(first.history.entries[0].weather,[])
 assert.equal(first.history.entries[1].weatherDayUtc,first.weather.dayUtc)
 assert.deepEqual(second.history.entries.map(entry => entry.cursor),[29,28,27])
 assert.equal(second.history.newer,'')
 const receipts = privateHead + '.evolution'
 async function withForeignReceipt(row, check, deferred = false) {
   const target = path.join(receipts,row.receipt.businessKey + '.receipt.json')
   const original = fs.readFileSync(target)
   const changed = JSON.parse(original)
   changed.identity.playerId = 'foreign-fixture-player'
   const corrupt = () => fs.writeFileSync(target,JSON.stringify(changed))
   if (deferred) duringReview = corrupt
   else corrupt()
   try { await check() } finally {
     duringReview = undefined
     fs.writeFileSync(target,original)
   }
 }
 await withForeignReceipt(chain.find(row => row.event.cursor === 29), async () => {
   const badPage = await view(first.history.older)
   assert.deepEqual(badPage.history, {status:'unavailable',entries:[]})
   assert.deepEqual(badPage.weather,first.weather)
 })
 await withForeignReceipt(chain.at(-1), async () => assert.equal(await view(),null))
 // The Store bytes stay put while a slower dependency is consulted. Conflicting
 // transaction evidence must not appear as a confirmed event on reentry.
 for (const cursor of [undefined,first.history.older]) {
   await withForeignReceipt(chain.at(-1), async () => {
     const count = denied
     const result = await view(cursor)
     assert.equal(denied,count+1)
     assert.equal(JSON.parse(fs.readFileSync(path.join(receipts,maintenanceKey+'.receipt.json'))).identity.playerId,
       'foreign-fixture-player')
     assert.equal(result,null,'a receipt replaced mid-read still yielded a player view')
   }, true)
 }
 await withForeignReceipt(chain.find(row => row.event.cursor === 29), async () => {
   const partial = await view(first.history.older)
   assert.deepEqual(partial.history, {status:'unavailable',entries:[]})
   assert.deepEqual(partial.weather,first.weather)
   assert.equal(partial.lastEvent,'maintenance')
 }, true)
 assert.deepEqual(await view(),first)
 assert.deepEqual(await view(first.history.older),second)
 assert(fs.readFileSync(privateHead).equals(saved))
 t.diagnostic(JSON.stringify({world:first.worldId,head:digest,weatherDay:first.weather.dayUtc,
   stateVersion:first.stateVersion,eventCursor:first.eventCount,pages:[first,second].map(p=>p.history.entries.map(e=>e.cursor)),
   progress:first.weatherProgress,frame:first.frameStatus,sealedReadsDenied:denied}))
})

const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
function archivedServiceEvidence(){
 const handoff='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/day31-production-consumer-7jGM5R/handoff.json'
 if(!fs.existsSync(handoff))return null
 const original=fs.readFileSync(handoff)
 assert.equal(hash(original),'de7f90fb8728b787b1cc94ac4a8559a93d17ea3247b03b019af311d14f209b36')
 const {checkedAtUtc,evidence,predecessor}=JSON.parse(original)
 assert.equal(predecessor.status,'verified_exhausted')
 assert.equal(fileSha256,evidence.store.sha256)
 assert.deepEqual([record.tick,record.stateVersion,record.eventCursor],[30,32,32])
 const service=path.posix.dirname(evidence.completed.path)
 const launch=path.posix.dirname(evidence.terminal.path)
 const previousLaunch=path.posix.dirname(launch)+'/scheduled-weather-v5-production-13'
 const receipt=launch+'/launch-receipt.json'
 const step=service+'/steps/30'
 const observe=JSON.parse(fs.readFileSync(step+'/process.json')).observationPath.replaceAll('\\','/').match(/\.runtime\/ai-painter\/owned-worker-guards\/[a-f0-9-]+-native\/cleanup-observation\.json$/)[0]
 const runner='scripts/run-world-weather-service.mjs'
 const row=JSON.parse(fs.readFileSync(step+'/input.json')).rows.at(-1).provenance
 const prefix=file+'.evolution/'+row.businessKey+'.'
 // The sealed qualification is outside this readback. Use the previously
 // verified binding, never the dataset or a manufactured release verdict.
 const releaseBytes=fs.readFileSync(predecessor.capability.path)
 assert.equal(hash(releaseBytes),predecessor.capability.sha256)
 const {bindings}=JSON.parse(releaseBytes)
 assert.equal(bindings.runtimeInterfaceContract.sha256,predecessor.budget.sha256)
 const registry=fs.readFileSync(evidence.registry.path)
 assert.equal(hash(registry),evidence.registry.sha256)
 const rows=JSON.parse(registry).releaseRecords.filter(row=>row.releasePath===predecessor.capability.path)
 assert.equal(rows.length,1)
 assert.deepEqual([rows[0].capabilityScope,rows[0].releaseSha256],['world_evolution',predecessor.capability.sha256])
 const snapshot={version:rows[0].capabilityReleaseIdentity,release:predecessor.capability,at:Date.parse(checkedAtUtc),value:{capabilityReleaseSha256:predecessor.capability.sha256,
   verifiedBindings:{runtimeInterfaceContract:bindings.runtimeInterfaceContract,modelArtifact:bindings.modelArtifact,reviewContract:bindings.reviewContract}}}
 const files=new Set([previousLaunch+'/background-process-terminal.json',previousLaunch+'/launch-receipt.json',
   runner,observe,prefix+'receipt.json',prefix+row.eventSha256+'.event.json',
   predecessor.budget.path,bindings.reviewContract.path,evidence.completed.path,evidence.ledger.path,evidence.marker.path,evidence.accountingContract.path,
   service+'/session-14.json',service+'/activation-14.json',
   ...['launch-receipt.json','background-process-terminal.json','spawn-attempt.json','background-observation-binding.json','background-observation-preload.mjs'].map(x=>launch+'/'+x),
   ...['input','output','request','reservation','worker-claim','process','intent','receipt'].map(x=>step+'/'+x+'.json'),
   ...Array.from({length:7},(_,i)=>service+'/steps/'+(23+i)+'/output.json')])
 return {evidence,predecessor,service,launch,previousLaunch,receipt,step,observe,runner,prefix,row,files,snapshot}
}

function installArchivedPlayerContext(t,project,root,snapshot,relocated){
 const lib=pathToFileURL(path.join(project,'scripts/lib')+path.sep).href
 const playerSrc=pathToFileURL(path.join(project,'src')+path.sep).href
 const privateLib=pathToFileURL(path.join(root,'scripts/lib')+path.sep).href
 assert.equal(registeredRoot,project)
 const scheduled=lib+'natural-world-scheduled-head.mjs?player-launch-recheck'
 const source=s=>'data:text/javascript,'+encodeURIComponent(s)
 const hook=registerHooks({resolve(id,context,next){
   // Only the archived command lookup in the player projection gets the
   // authenticated source marker. The Store and timeline read the real local journals.
   if(relocated && id===privateLib+'natural-world-store-relocation.mjs' && context.parentURL===playerSrc+'server/world-player-access/weather-progress.mjs'){
     return {shortCircuit:true,url:source(
       'import {preMigrationWeatherCommand as command} from '+JSON.stringify(lib+'natural-world-store-relocation.mjs')+
       ';const ref='+JSON.stringify(relocated)+
       ';export const preMigrationWeatherCommand=(store,tick,sha,n)=>command(store,tick,sha===ref.local?ref.original:sha,n)')}
   }
   if(id===privateLib+'natural-world-scheduled-head.mjs')return next(scheduled,context)
   if(id.startsWith(privateLib)&&id!==privateLib+'ai-painter-autonomous-background-launcher-v1.mjs')return next(lib+id.slice(privateLib.length),context)
   if(snapshot && context.parentURL===scheduled && id==='./natural-world-rolling-head.mjs')return {shortCircuit:true,url:source(
     'export {summarizeWeatherDay} from '+JSON.stringify(lib+'natural-world-rolling-head.mjs')+
     ';const archived='+JSON.stringify(snapshot)+
     ';export function readDisplayRelease(root,name,version,file,historical){'+
     'if(historical!==true||version!==archived.version||name!==archived.release.path||file(name).sha256!==archived.release.sha256)'+
     'throw Error("unexpected historical release");return archived}')}
   // The archived directory identity is physical. Validate the private
   // receipt against the original immutable command in its real namespace.
   if((context.parentURL===scheduled && id==='./ai-painter-autonomous-background-launcher-v1.mjs')||id===privateLib+'ai-painter-autonomous-background-launcher-v1.mjs')return {shortCircuit:true,url:source(
     'import * as api from '+JSON.stringify(lib+'ai-painter-autonomous-background-launcher-v1.mjs')+
     ';export const validateProjectCommandBackgroundReceipt=api.validateProjectCommandBackgroundReceipt'+
     ';export const readArchivedProjectCommandReceipt=(o,a)=>api.readArchivedProjectCommandReceipt({...o,root:'+JSON.stringify(project)+'},a)')}
   return resolvePlayerSource(playerSrc,id,context,next)
 }})
 t.after(()=>hook.deregister())
 return playerSrc
}

test('player progress rechecks the final launch and its evidence after projection on a restored service',async t=>{
 const project=process.cwd()
 const archive=archivedServiceEvidence()
 if(!archive)return t.skip('archived service handoff not installed')
 const {evidence,predecessor,service,launch,previousLaunch,receipt,step,observe,runner,prefix,row,files,snapshot}=archive
 const tmp=fs.realpathSync(path.join(project,'tmp'))
 const root=fs.mkdtempSync(path.join(tmp,'private-player-progress-'))
 t.after(()=>{
   process.chdir(project)
   assert.equal(path.dirname(fs.realpathSync(root)),tmp)
   fs.rmSync(root,{recursive:true,force:true})
 })
 for(const name of files){
   const target=path.join(root,name)
   fs.mkdirSync(path.dirname(target),{recursive:true})
   fs.copyFileSync(name,target,fs.constants.COPYFILE_EXCL)
 }
 assert.equal(hash(fs.readFileSync(path.join(root,evidence.ledger.path))),evidence.ledger.sha256)
 // Initialize the test database's own sidecars, never copy a live lock.
 const {DatabaseSync}=await import('node:sqlite')
 const privateLedger=new DatabaseSync(path.join(root,evidence.ledger.path),{readOnly:true})
 try{
   privateLedger.exec('PRAGMA query_only=ON')
   assert.equal(privateLedger.prepare('SELECT tick FROM service WHERE id=1').get().tick,record.tick)
 }finally{privateLedger.close()}
 const playerSrc=installArchivedPlayerContext(t,project,root,snapshot)
 const {readCommittedWeatherProgress}=await import('../../src/server/world-player-access/weather-progress.mjs?player-launch-recheck')
 process.chdir(root)
 const backing=new Map()
 const inspect=async(change)=>{
   let passes=0
   const output=await readCommittedWeatherProgress(record,fileSha256,project,makeReader=>{
     const published=makeReader(project),restored=makeReader(root)
     if(++passes===2)change?.()
     return (logical,max=256*1024)=>{
       const local=logical.startsWith(service+'/')||files.has(logical)
       const bytes=(local?restored:published).read(logical,max)
       if(!local&&!change)backing.set(logical,bytes)
       return {bytes,sha256:hash(bytes)}
     }
   })
   assert.equal(passes,2,'the projection must reach its independent final read')
   return output
 }
 const baseline=await inspect()
 assert.equal(baseline.status,'exhausted')
 assert.equal(baseline.day,30)
 const cases=[
   ['missing launch',receipt,false],['changed launch',receipt,true],
   ['attempt',launch+'/spawn-attempt.json'],['binding',launch+'/background-observation-binding.json'],
   ['bootstrap',launch+'/background-observation-preload.mjs'],['runner',runner],
   ['ledger identity',evidence.marker.path],['ledger contract',evidence.accountingContract.path],
   ['reservation',step+'/reservation.json'],['claim',step+'/worker-claim.json'],
   ['intent',step+'/intent.json'],['request',step+'/request.json'],
   ['native observation',observe],['previous output',service+'/steps/29/output.json'],
   ['prior weather receipt',prefix+'receipt.json'],['prior weather event',prefix+row.eventSha256+'.event.json'],
   ['policy',snapshot.value.verifiedBindings.reviewContract.path],['budget',predecessor.budget.path],
   ['prior terminal',previousLaunch+'/background-process-terminal.json'],
   ['session',service+'/session-14.json'],['process terminal',evidence.terminal.path],
 ]
 for(const [title,logical,replace=true] of cases)await t.test(title,async()=>{
   const name=path.join(root,logical)
   const bytes=fs.readFileSync(name)
   try{
     const result=await inspect(()=>replace?fs.appendFileSync(name,' '):fs.unlinkSync(name))
     t.diagnostic(title+' at final read: '+result.status)
     assert.equal(result.status,'unavailable')
     assert.equal(result.reason,'evidence_unavailable')
     assert.equal(result.verifiedAtUtc,null)
     assert.equal(result.day,null)
     if(replace)assert.deepEqual(fs.readFileSync(name),Buffer.concat([bytes,Buffer.from(' ')]))
     else assert(!fs.existsSync(name))
   }finally{fs.writeFileSync(name,bytes)}
 })
 const recovered=await inspect()
 assert.deepEqual({...recovered,verifiedAtUtc:null},{...baseline,verifiedAtUtc:null})

 // Exercise the normal post-grant entry without a caller-supplied reader.
 // Materialize only the immutable bytes actually used by the bounded read.
 const {remapJournal}=await import('../lib/world-initialized-evolution.mjs')
 const privateHead=path.join(root,file)
 const c=record.worldState.payload.environment.evolution.commit
 const marker=file+'.evolution/'+c.businessKey+'.'+c.eventSha256+'.commit.json'
 let total=0
 for(const [name,bytes] of backing){
   const destination=path.join(root,name)
   fs.mkdirSync(path.dirname(destination),{recursive:true})
   const value=name===marker?remapJournal(bytes,path.join(project,file),privateHead):bytes
   fs.writeFileSync(destination,value,{flag:'wx'})
   total+=value.length
 }
 const first=await read(grant,input)
 assert.equal(first.status,'exhausted')
 const open=fs.openSync,originalLaunch=fs.readFileSync(receipt)
 let reads=0,interrupted
 const spy=t.mock.method(fs,'openSync',function(name,...args){
   if(name===privateHead&&++reads===2)fs.unlinkSync(receipt)
   return open.call(this,name,...args)
 })
 try{
   interrupted=await read(grant,input)
   assert.equal(reads,2)
   assert.equal(interrupted.status,'unavailable')
   assert.equal(interrupted.verifiedAtUtc,null)
   assert(!fs.existsSync(receipt))
 }finally{
   spy.mock.restore()
   if(!fs.existsSync(receipt))fs.writeFileSync(receipt,originalLaunch,{flag:'wx'})
 }
 // The end record repeats the session parent. Agreement between the two
 // cannot establish the server's start time or prove the launcher's exit.
 const session=service+'/session-14.json',activation=service+'/activation-14.json'
 const previousTerminal=previousLaunch+'/background-process-terminal.json'
 for(const [label,targets,change] of [
   ['same pid, foreign start',[session,evidence.completed.path],x=>{x.parent.serverCreationDateUtc='2026-11-02T21:51:30.0000000Z'}],
   ['unverified launcher exit',[session,evidence.completed.path],x=>{x.parent.launcherExited=false}],
   ['wrong launch size',[session,evidence.completed.path],x=>{x.parent.launchReceipt.bytes++}],
   ['different launcher',[activation],x=>{x.launcherPid++}],
   ['different dispatch kind',[activation],x=>{x.kind='verified_server_restart'}],
   ['recycled parent pid',[activation],x=>{x.launcherCreationUtc='2026-11-02T21:49:50.0000000Z'}],
   ['unbound earlier launch',[previousLaunch+'/launch-receipt.json'],x=>{x.processId++}],
   ['same-tick maintenance substituted for weather',[evidence.completed.path],x=>{x.after.stateVersion=32;x.after.eventCursor=32}],
   ['wrong restored facts',[evidence.completed.path],x=>{x.recovered.before.worldFactsPayloadSha256='0'.repeat(64)}],
   ['wrong restored event',[evidence.completed.path],x=>{x.recovered.head.businessKey='0'.repeat(64)}],
   ['wrong weather in status output',[evidence.completed.path],x=>{x.recovered.currentWeather[0]++}],
   ['status pid reused as server pid',[evidence.completed.path],x=>{x.recovered.pid=x.parent.serverPid}],
   ['offline time credited',[evidence.completed.path],x=>{x.recovered.logicalTimeEarnedDuringDowntime=1}],
   ['uncommitted offline step',[session],x=>{x.recoveredOfflineTicks=1}],
   ['cross-world completion',[evidence.completed.path],x=>{x.steps.at(-1).receipt.identity.worldId='other-world'}],
   ['wrong resume position',[session,evidence.completed.path],x=>{(x.startingWorld??x.start).eventCursor++}],
   ['wrong checkpoint parent',[session],x=>{x.checkpointRecovery.eventSha256='0'.repeat(64)}],
   ['failed checkpoint parent',[previousTerminal],x=>{x.exitCode=1}],
 ])await t.test(label,async()=>{
   const originals=targets.map(name=>fs.readFileSync(name))
   try{
     targets.forEach((name,i)=>{
       const changed=JSON.parse(originals[i])
       change(changed)
       fs.writeFileSync(name,JSON.stringify(changed))
     })
     const result=await read(grant,input)
     t.diagnostic(label+' on reentry: '+result.status)
     assert.equal(result.status,'unavailable')
     assert.equal(result.day,null)
     assert.equal(result.verifiedAtUtc,null)
   }finally{targets.forEach((name,i)=>fs.writeFileSync(name,originals[i]))}
 })
 for(const suffixes of [['-wal','-shm'],['-shm'],['-wal']])await t.test('private accounting missing '+suffixes.join(' and '),async()=>{
   const db=evidence.ledger.path
   const held=suffixes.map(suffix=>db+suffix)
   for(const name of held)fs.renameSync(name,name+'.held')
   try{
     const first=await read(grant,input),second=await read(grant,input)
     const created=held.filter(name=>fs.existsSync(name)).map(name=>path.basename(name))
     t.diagnostic(JSON.stringify({missing:suffixes,closedLedger:[first.status,second.status],created}))
     assert.deepEqual(created,[])
     assert.equal(hash(fs.readFileSync(db)),evidence.ledger.sha256)
     assert.deepEqual(first,second)
     assert.equal(first.status,'unavailable')
   }finally{
     for(const name of held)if(!fs.existsSync(name))fs.renameSync(name+'.held',name)
   }
 })
 const reentered=await read(grant,input)
 assert.deepEqual({...reentered,verifiedAtUtc:null},{...first,verifiedAtUtc:null})
 assert.equal(hash(fs.readFileSync(privateHead)),fileSha256)
 await t.test('the player view withdraws only the progress while the launch is missing',async()=>{
   const {readNaturalPlayerView}=await import(playerSrc+'world/runtime/natural-player-view.ts')
   const enter=()=>readNaturalPlayerView(grant,true)
   const first=await enter()
   assert.equal(first?.weatherProgress.status,'exhausted')
   assert.deepEqual([first.worldId,first.tick,first.stateVersion,first.eventCount,first.lastEvent,first.weather.dayUtc,first.date,first.frameStatus],
     [record.worldId,30,32,32,'maintenance','2020-02-06','2020-02-07','missing'])
   let opens=0
   const tracker=t.mock.method(fs,'openSync',function(name,...args){
     if(name===privateHead&&++opens===2)fs.unlinkSync(receipt)
     return open.call(this,name,...args)
   })
   let lost
   try{
     lost=await enter()
     assert.equal(opens,2)
     assert.deepEqual(lost,{...first,weatherProgress:{status:'unavailable'}})
     assert(!fs.existsSync(receipt))
   }finally{
     tracker.mock.restore()
     if(!fs.existsSync(receipt))fs.writeFileSync(receipt,originalLaunch,{flag:'wx'})
   }
   const last=await enter()
   assert.deepEqual(last,first)
   t.diagnostic(JSON.stringify({viewProgress:[first,lost,last].map(v=>v.weatherProgress.status),world:last.worldId,
     day:last.tick,stateVersion:last.stateVersion,cursor:last.eventCount,latest:last.lastEvent,date:last.date,weatherDate:last.weather.dayUtc,
     frame:last.frameStatus,history:last.history?.status}))
 })
 await t.test('a cleanly checkpointed final ledger needs no SQLite sidecars for player reentry',async t=>{
   const db=evidence.ledger.path,dir=path.dirname(db)
   const sidecars=['-shm','-wal','-journal'].map(suffix=>db+suffix)
   // The only writable connection is the test's private checkpoint. No
   // test lock is moved or copied in order to simulate a clean close.
   assert.equal(process.cwd(),root)
   const checkpoint=new DatabaseSync(path.resolve(db))
   try{
     assert.equal(checkpoint.prepare('SELECT tick FROM service WHERE id=1').get().tick,30)
     assert.equal(checkpoint.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy,0)
   }finally{checkpoint.close()}
   assert(sidecars.every(p=>!fs.existsSync(p)))
   assert.equal(hash(fs.readFileSync(db)),evidence.ledger.sha256)
   const originalService='.runtime/ai-painter/controller-repair-reviews/first-world-service-offline-214-20261103/verify-through-30.json'
   const recipePath='data/ai-painter/system-governance/natural-world-weather-memory-summary-v1.json'
   const recipe=JSON.parse(fs.readFileSync(path.join(project,recipePath)))
   const transfer=recipe.sourceValidationRef.id
   const extra=[recipePath,transfer,...recipe.sourceDependencies.map(x=>x.path),originalService]
   for(const name of extra){
     fs.mkdirSync(path.dirname(name),{recursive:true})
     fs.copyFileSync(path.join(project,name),name,fs.constants.COPYFILE_EXCL)
   }
   const inventory=()=>fs.readdirSync(dir).sort().map(name=>{
     const target=path.join(dir,name),s=fs.statSync(target,{bigint:true})
     return [name,hash(fs.readFileSync(target)),s.ino,s.mtimeNs,s.ctimeNs]
   })
   const directoryVersion=()=>{
     const s=fs.statSync(dir,{bigint:true})
     return [s.ino,s.mtimeNs,s.ctimeNs]
   }
   const initial=inventory(),version=directoryVersion()
   const one=await read(grant,input),two=await read(grant,input)
   assert.deepEqual(inventory(),initial)
   t.diagnostic(JSON.stringify({closed:[one.status,two.status],sha:hash(fs.readFileSync(db)),sidecars:sidecars.filter(p=>fs.existsSync(p))}))
   assert.deepEqual({...one,verifiedAtUtc:null},{...first,verifiedAtUtc:null})
   assert.deepEqual({...two,verifiedAtUtc:null},{...first,verifiedAtUtc:null})
   const {readNaturalPlayerView}=await import(playerSrc+'world/runtime/natural-player-view.ts')
   const reentry=await readNaturalPlayerView(grant,true)
   assert.deepEqual([reentry.tick,reentry.stateVersion,reentry.eventCount,reentry.lastEvent,reentry.weatherProgress.status,
     reentry.weather.dayUtc,reentry.date,reentry.frameStatus],[30,32,32,'maintenance','exhausted','2020-02-06','2020-02-07','missing'])
   assert.deepEqual(inventory(),initial)
   assert.deepEqual(directoryVersion(),version,'read-only reentry must not create temporary SQLite sidecars')
   t.diagnostic(JSON.stringify({reentry:reentry.weatherProgress.status,day:reentry.tick,
     stateVersion:reentry.stateVersion,cursor:reentry.eventCount,weather:reentry.weather.dayUtc,settled:reentry.date,
     history:reentry.history?.status,accountingFiles:initial.map(([name])=>name)}))

   async function unavailable(label){
     const before=inventory(),snapshot=await read(grant,input)
     assert.equal(snapshot.status,'unavailable',label)
     assert.equal(snapshot.verifiedAtUtc,null)
     assert.equal(snapshot.day,null)
     assert.deepEqual(inventory(),before,label+' must not create, delete or change accounting files')
   }
   for(const [label,logical] of [
     ['missing database',db],['missing archive',originalService],['missing immutable handoff',transfer],
     ['missing terminal',evidence.terminal.path],['missing launch',receipt],['missing start',activation],
     ['missing command attempt',launch+'/spawn-attempt.json'],['missing worker cleanup',observe],
     ['missing worker claim',step+'/worker-claim.json'],['missing reservation',step+'/reservation.json'],
     ['missing final output',step+'/output.json'],['missing weather history',service+'/steps/29/output.json'],
     ['missing transition receipt',file+'.evolution/'+c.businessKey+'.receipt.json']
   ])await t.test(label,async()=>{
     fs.renameSync(logical,logical+'.held')
     try{await unavailable(label)}
     finally{fs.renameSync(logical+'.held',logical)}
   })
   for(const [label,name] of [
     ['wrong worker PID',step+'/worker-claim.json'],['stale closed service proof',originalService],
     ['changed observation preload',launch+'/background-observation-preload.mjs'],['replaced start receipt',receipt],
     ['modified worker cleanup',observe],['changed terminal period',evidence.completed.path]
   ])await t.test(label,async()=>{
     const bytes=fs.readFileSync(name)
     try{
       if(name.endsWith('worker-claim.json'))fs.writeFileSync(name,JSON.stringify({...JSON.parse(bytes),pid:1}))
       else fs.appendFileSync(name,' ')
       await unavailable(label)
     }finally{fs.writeFileSync(name,bytes)}
   })
   for(const [label,name] of [
     ['half WAL',db+'-wal'],['half SHM',db+'-shm'],['rollback journal',db+'-journal'],
     ['contradictory stop',service+'/stopped-14.json'],['unresolved transaction',file+'.transaction.json']
   ])await t.test(label,async()=>{
     fs.writeFileSync(name,name.endsWith('-wal')?'':'{}',{flag:'wx'})
     try{await unavailable(label)}
     finally{fs.unlinkSync(name)}
   })
   await t.test('a sidecar appearing at the final Store read withdraws closed progress',async t=>{
     const wal=db+'-wal'
     let hits=0
     const spy=t.mock.method(fs,'openSync',function(name,...args){
       if(name===privateHead&&++hits===2)fs.writeFileSync(wal,'one outstanding write',{flag:'wx'})
       return open.call(this,name,...args)
     })
     try{
       assert.equal((await read(grant,input)).status,'unavailable')
       assert.equal(hits,2)
       assert.equal(fs.readFileSync(wal,'utf8'),'one outstanding write')
       assert(!fs.existsSync(db+'-shm'))
     }finally{spy.mock.restore();if(fs.existsSync(wal))fs.unlinkSync(wal)}
   })
   await t.test('a settled ledger changed at the independent final read is rejected',async t=>{
     let hits=0
     const closed=fs.readFileSync(db)
     const spy=t.mock.method(fs,'openSync',function(name,...args){
       if(name===privateHead&&++hits===2)fs.appendFileSync(db,'changed')
       return open.call(this,name,...args)
     })
     try{
       assert.equal((await read(grant,input)).status,'unavailable')
       assert.equal(hits,2)
       assert(sidecars.every(p=>!fs.existsSync(p)))
     }finally{spy.mock.restore();fs.writeFileSync(db,closed)}
   })
   // Preserve a valid SQLite file and all 27 final statuses. A closed
   // database alone cannot vouch for the charge trail or the signed input.
   for(const [label,sql] of [
     ['first charged day carries a different input',"UPDATE slots SET input_sha=lower(hex(zeroblob(32))) WHERE target_tick=4"],
     ['first batch lease was extended','UPDATE batches SET expires_ms=expires_ms+1 WHERE seq=1'],
     ['last history hash conflicts with the verified window',"UPDATE service SET history_sha=lower(hex(zeroblob(32))) WHERE id=1"],
     ['last charge token differs from its reservation',"UPDATE slots SET token=lower(hex(zeroblob(32))) WHERE target_tick=30"]
   ])await t.test(label,async()=>{
     const closed=fs.readFileSync(db)
     try{
       const altered=new DatabaseSync(path.resolve(db))
       try{
         assert.equal(altered.prepare(sql).run().changes,1)
         assert.equal(altered.prepare("SELECT count(*) AS n FROM slots WHERE status='committed'").get().n,27)
         assert.equal(altered.prepare('PRAGMA quick_check').get().quick_check,'ok')
       }finally{altered.close()}
       assert(sidecars.every(p=>!fs.existsSync(p)))
       assert.notEqual(hash(fs.readFileSync(db)),evidence.ledger.sha256)
       await unavailable(label)
     }finally{fs.writeFileSync(db,closed)}
   })
   await t.test('nonempty WAL and then checkpointed but pending final slot both block reentry',async t=>{
     const closed=fs.readFileSync(db)
     try{
       const changed=new DatabaseSync(path.resolve(db))
       try{
         changed.exec('PRAGMA wal_autocheckpoint=0')
         const pending=changed.prepare("UPDATE slots SET status='reserved',commit_file=NULL,commit_event=NULL WHERE target_tick=30").run()
         assert.equal(pending.changes,1)
         assert.equal(hash(fs.readFileSync(db)),evidence.ledger.sha256)
         const walSize=fs.statSync(db+'-wal').size
         assert(walSize>0&&fs.existsSync(db+'-shm'))
         await unavailable('uncheckpointed')
         t.diagnostic(JSON.stringify({walBytes:walSize,unchangedMainFile:true,progress:'unavailable'}))
       }finally{changed.close()}
       assert(sidecars.every(p=>!fs.existsSync(p)))
       assert.notEqual(hash(fs.readFileSync(db)),evidence.ledger.sha256)
       await unavailable('checkpointed but pending')
     }finally{fs.writeFileSync(db,closed)}
   })
   assert.deepEqual({...await read(grant,input),verifiedAtUtc:null},{...first,verifiedAtUtc:null})
   assert(sidecars.every(p=>!fs.existsSync(p)))
   assert.equal(hash(fs.readFileSync(db)),evidence.ledger.sha256)
   assert.equal(hash(fs.readFileSync(privateHead)),fileSha256)
 })
 t.diagnostic(JSON.stringify({postGrant:[first.status,interrupted.status,reentered.status],storeReads:reads,fixtureFiles:backing.size,fixtureBytes:total}))
 t.diagnostic(JSON.stringify({day:record.tick,version:record.stateVersion,head:fileSha256,launch:hash(fs.readFileSync(receipt)),
   before:baseline.status,recovered:recovered.status,through:recovered.validatedThroughDay,remaining:recovered.daysRemaining}))
})

// Authenticate the original marker and its exact, reversible path-only relocation.
// This is test transport for the command archive, not an exception in either reader.
async function commandMarkers(project,root){
 const {remapJournal}=await import('../lib/world-initialized-evolution.mjs')
 const {preMigrationWeatherCommand,isRelocatedCommittedWorldPath}=await import('../lib/natural-world-store-relocation.mjs')
 const {record:weather}=readArchivedDay30Store()
 const {businessKey,eventSha256}=weather.worldState.payload.environment.evolution.commit
 const marker=file+'.evolution/'+businessKey+'.'+eventSha256+'.commit.json'
 const original=fs.readFileSync(path.join(project,marker)),local=fs.readFileSync(path.join(root,marker))
 const from=JSON.parse(original).recordPath,to=path.join(root,file)
 assert(isRelocatedCommittedWorldPath(path.join(project,file),from,30,hash(original)))
 assert(!isRelocatedCommittedWorldPath(to,from,30,hash(original)))
 assert(remapJournal(original,from,to).equals(local),'private journal differs beyond recordPath and transactionId')
 assert(remapJournal(local,to,from).equals(original),'original transaction cannot be recovered exactly')
 assert.equal(preMigrationWeatherCommand(file,30,hash(local),14),null)
 for(const n of [13,14])assert(preMigrationWeatherCommand(file,30,hash(original),n))
 return {original:hash(original),local:hash(local)}
}

async function installClosedService(root,archive,road){
 const {evidence,files,predecessor}=archive
 const recipePath='data/ai-painter/system-governance/natural-world-weather-memory-summary-v1.json'
 const recipe=JSON.parse(fs.readFileSync(recipePath))
 const validation=fs.readFileSync(road.evidence.validationRef.id)
 assert.equal(hash(validation),road.evidence.validationRef.sha256)
 const evidenceNames=[...files,evidence.registry.path,predecessor.capability.path,
   recipePath,recipe.sourceValidationRef.id,...recipe.sourceDependencies.map(r=>r.path),
   '.runtime/ai-painter/controller-repair-reviews/first-world-service-offline-214-20261103/verify-through-30.json',
   'data/ai-painter/system-governance/mvp-natural-world-road-end-maintenance-v1.json',
   road.evidence.maintenanceContext.targetPolicyRef.id,road.evidence.migrationArtifactRef.id,road.evidence.validationRef.id,
   ...road.externalInputRefs.map(ref=>ref.id),...JSON.parse(validation).inputs.map(ref=>ref.path)]
 for(const name of new Set(evidenceNames)){
   const dest=path.resolve(root,name)
   assert(dest.startsWith(root+path.sep)&&!/(?:challenge|holdout|dataset-package|independent)/i.test(name))
   if(name.startsWith(file+'.evolution/')){
     assert(fs.readFileSync(dest).equals(fs.readFileSync(name)))
     continue
   }
   fs.mkdirSync(path.dirname(dest),{recursive:true})
   fs.copyFileSync(name,dest,fs.constants.COPYFILE_EXCL)
 }
 const db=path.join(root,evidence.ledger.path)
 assert.equal(hash(fs.readFileSync(db)),evidence.ledger.sha256)
 const {DatabaseSync}=await import('node:sqlite')
 const connection=new DatabaseSync(db)
 try{
   assert.equal(connection.prepare('SELECT tick FROM service WHERE id=1').get().tick,30)
   assert.equal(connection.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy,0)
 }finally{connection.close()}
 assert.equal(hash(fs.readFileSync(db)),evidence.ledger.sha256)
 for(const suffix of ['-shm','-wal','-journal'])assert(!fs.existsSync(db+suffix))
}

// Compare data and directory metadata so even transient sidecar creation is visible.
function privateInventory(root){
 const rows=[]
 function walk(p){
   // Session storage is private to the account API, never inventory credential files.
   if(p===path.join(root,'.runtime','world-player-access'))return
   const st=fs.lstatSync(p,{bigint:true})
   assert(!st.isSymbolicLink()&&(st.isDirectory()||st.isFile()))
   rows.push([path.relative(root,p),String(st.ino),String(st.mtimeNs),String(st.ctimeNs),st.isFile()?hash(fs.readFileSync(p)):null])
   if(st.isDirectory())for(const name of fs.readdirSync(p).sort())walk(path.join(p,name))
 }
 walk(root)
 return {files:rows.filter(r=>r.at(-1)).length,digest:hash(JSON.stringify(rows))}
}

const jointTitle='same closed ledger and 32 actual commits survive independent player reentry'
const eventSignature=row=>[row.cursor,row.tick,row.kind,row.date,row.changeCount,
 row.kind==='evolution'?row.weather.map(w=>w.value):null]

async function readJointFixture(t,project,root,archive,phase,bookmark){
 assert(['sealed','unmapped','open','resume'].includes(phase))
 const markers=await commandMarkers(project,root)
 const verified=phase==='open'||phase==='resume'
 const src=installArchivedPlayerContext(t,project,root,phase==='sealed'?null:archive.snapshot,phase==='unmapped'?null:markers)
 const {readNaturalPlayerView,checkRuntimeImageSha}=await import(src+'world/runtime/natural-player-view.ts')
 const db=path.join(root,archive.evidence.ledger.path)
 const state=JSON.parse(fs.readFileSync(path.join(root,file)))
 assert.deepEqual(state,record)
 assert.equal(hash(fs.readFileSync(db)),archive.evidence.ledger.sha256)
 process.chdir(root)
 t.after(()=>process.chdir(project))
 // The private root has no weather dataset directory. Observe the original
 // authority's first missing parent. Do not provide or open any release data.
 const unavailableParent=path.join(root,'data','world-samples'),inspect=fs.lstatSync
 let qualificationStops=0
 t.mock.method(fs,'lstatSync',function(name,...args){
   try{return inspect.call(this,name,...args)}
   catch(error){
     if(name===unavailableParent&&error.code==='ENOENT')qualificationStops++
     throw error
   }
 })
 const enter=async cursor=>{
   const page=await readNaturalPlayerView(grant,true,cursor)
   assert(page)
   assert.deepEqual([page.worldId,page.tick,page.stateVersion,page.eventCount,page.lastEvent,page.frameStatus,page.date,page.weather.dayUtc],
      [grant.worldId,30,32,32,'maintenance','missing','2020-02-07','2020-02-06'])
   assert.deepEqual([page.weather.rain,page.weather.humidity,page.weather.temperature,page.weather.wind],
      state.worldState.payload.environment.evolution.weather.values)
   assert.equal(page.history.status,'available')
   assert.deepEqual(page.weatherProgress,verified?{status:'exhausted',day:30,daysRemaining:0,validatedThroughDay:30}:{status:'unavailable'})
   return page
 }
 const page=await enter()
 assert.equal(qualificationStops,phase==='sealed'?1:0)
 const imageView=await readNaturalPlayerView(grant)
 assert.equal(imageView.frameStatus,'missing')
 assert.equal(imageView.stateVersion,page.stateVersion)
 assert.equal(checkRuntimeImageSha(new URLSearchParams({sha:fileSha256})),'unbound')
 const first=page.history,entries=[...first.entries],pages=[entries.map(e=>e.cursor)]
 assert.deepEqual(pages[0],[32,31,30])
 assert.deepEqual(entries[0].weather,[])
 assert.equal(entries[1].weatherDayUtc,page.weather.dayUtc)
 assert.equal(entries[1].dailyComparison.modelOutputLinked,true)
 const bookmarks=new Set()
 if(phase==='resume'){
   assert.equal(bookmark,first.older)
   let cursor=bookmark
   while(cursor){
     assert(!bookmarks.has(cursor)&&bookmarks.size<11)
     bookmarks.add(cursor)
     const next=(await enter(cursor)).history
     assert.equal(next.newer,bookmarks.size===1?'':Array.from(bookmarks).at(-2))
     pages.push(next.entries.map(e=>e.cursor))
     assert(!next.earlierSavedCount)
     entries.push(...next.entries)
     cursor=next.older
   }
   assert.deepEqual(entries.map(e=>e.cursor),Array.from({length:32},(_,i)=>32-i))
 }
 t.diagnostic('joint-reader '+JSON.stringify({pid:process.pid,phase,root:hash(root),grant:hash(JSON.stringify(grant)),
   head:hash(fs.readFileSync(file)),rng:hash(JSON.stringify(state.randomState)),ledger:hash(fs.readFileSync(db)),
   qualificationStops,markers,pages,bookmark:first.older,first:hash(JSON.stringify(page)),signature:hash(JSON.stringify(entries.map(eventSignature))),
   day:page.tick,version:page.stateVersion,cursor:page.eventCount,history:first.status,progress:page.weatherProgress,
   frame:page.frameStatus,weather:page.weather.dayUtc,date:page.date}))
}

test(jointTitle,async t=>{
 const project=registeredRoot,tmp=fs.realpathSync(path.join(project,'tmp')),archive=archivedServiceEvidence()
 if(!archive)return t.skip('archived service handoff not installed')
 const {PLAYER_LEDGER_ROOT:fixture,PLAYER_LEDGER_PHASE:phase,PLAYER_LEDGER_PAGE:bookmark}=process.env
 if(fixture){
   assert.equal(fs.realpathSync(fixture),fixture)
   assert.equal(path.dirname(fixture),tmp)
   assert(/^player-closed-restart-[a-z0-9]{6}$/i.test(path.basename(fixture)))
   return readJointFixture(t,project,fixture,archive,phase,bookmark)
 }
 const root=fs.mkdtempSync(path.join(tmp,'player-closed-restart-'))
 t.after(()=>{
   assert.equal(path.dirname(fs.realpathSync(root)),tmp)
   fs.rmSync(root,{recursive:true,force:true})
 })
 const {chain,head}=await replayCommittedPlayerStore(project,root)
 assert.deepEqual(head,record)
 const expected=chain.slice().reverse().map(({snapshot,event})=>[
   event.cursor,event.toTick,event.eventKind,event.interval.logicalEndUtc.slice(0,10),event.changes.length,
   event.eventKind==='evolution'?snapshot.worldState.payload.environment.evolution.weather.values:null])
 const [road,weather]=chain.slice(-2).reverse()
 assert.deepEqual([road.receipt.tick,road.receipt.stateVersion,weather.receipt.tick,weather.receipt.stateVersion],[30,32,30,31])
 assert.equal(road.event.previousEventSha256,weather.receipt.eventSha256)
 assert.equal(road.event.before.expectedFileSha256,weather.receipt.fileSha256)
 assert.deepEqual(road.snapshot.randomState,weather.snapshot.randomState)
 const uniqueBusinessKeys=new Set(chain.map(x=>x.receipt.businessKey)).size
 const uniqueEvents=new Set(chain.map(x=>x.receipt.eventSha256)).size
 assert.equal(uniqueBusinessKeys,32)
 assert.equal(uniqueEvents,32)
 await installClosedService(root,archive,road.event)
 const inventory=privateInventory(root)
 const pids=new Set()
 function run(phase,bookmark=''){
   const env={...process.env,PLAYER_LEDGER_ROOT:root,PLAYER_LEDGER_PHASE:phase,PLAYER_LEDGER_PAGE:bookmark}
   delete env.NODE_TEST_CONTEXT
   const child=spawnSync(process.execPath,['--v8-pool-size=1','--test','--test-isolation=none','--test-concurrency=1','--test-reporter=tap',
     '--test-name-pattern=^'+jointTitle+'$',import.meta.filename],{cwd:project,env,windowsHide:true,encoding:'utf8',timeout:90000,maxBuffer:128*1024})
   assert.equal(child.status,0,phase+' '+(child.error?.message??'')+' '+child.stderr+' '+child.stdout.slice(-2400))
   assert(!pids.has(child.pid));pids.add(child.pid)
   const found=child.stdout.match(/^# joint-reader (.*)$/m)
   assert(found,child.stdout.slice(-600))
   const row=JSON.parse(found[1])
   assert.equal(row.pid,child.pid)
   assert.equal(row.phase,phase)
   assert.equal(row.root,hash(root));assert.equal(row.grant,hash(JSON.stringify(grant)))
   assert.equal(row.head,fileSha256);assert.equal(row.ledger,archive.evidence.ledger.sha256)
   assert.equal(row.rng,hash(JSON.stringify(head.randomState)))
   assert.equal(row.signature,hash(JSON.stringify(expected.slice(0,phase==='resume'?32:3))))
   assert.deepEqual(privateInventory(root),inventory)
   const {bookmark:older,...safe}=row
   t.diagnostic('joint '+JSON.stringify({...safe,bookmarkSha:hash(older),inventory}))
   return row
 }
 run('sealed')
 run('unmapped')
 const exited=run('open')
 const after=run('resume',exited.bookmark)
 assert.equal(after.first,exited.first)
 assert.deepEqual(after.markers,exited.markers)
 assert.equal(after.pages.length,11)
 t.diagnostic('commits '+JSON.stringify({world:head.worldId,receiptCount:chain.length,
   uniqueBusinessKeys,uniqueEvents,weather:weather.receipt,maintenance:road.receipt,
   receiptChainSha:hash(JSON.stringify(chain.map(x=>x.receipt))),exitCount:pids.size}))
})

// No server or browser is required for this SSR + route test. Keep Next's
// request headers and client navigation at the host boundary; auth, Store,
// weather, page, image handlers and SQLite use their application modules.
const sessionTitle='one private session crosses a reader restart on the same settled Store'
const localOrigin='http://localhost'
function playerPost(body,cookie){
 return new Request(localOrigin+'/api/world/player-session',{method:'POST',
   headers:{host:'localhost',origin:localOrigin,'sec-fetch-site':'same-origin','content-type':'application/json',...(cookie?{cookie}:{})},
   body:JSON.stringify(body)})
}

function privatePlayerRoot(root){
 assert.equal(path.dirname(root),fs.realpathSync(path.join(registeredRoot,'tmp')))
 assert(/^closed-player-session-[a-z0-9]{6}$/i.test(path.basename(root)))
 assert.equal(fs.realpathSync.native(root),root)
 const mount=path.join(root,'.runtime')
 assert.equal(fs.realpathSync.native(mount),mount)
 const accounts=path.join(mount,'world-player-access')
 if(fs.existsSync(accounts))assert.equal(fs.realpathSync.native(accounts),accounts)
 return accounts
}

async function issuePrivateSession(root){
 const {randomBytes}=await import('node:crypto')
 const {issueLocalWorldInvite,localPlayerPrivateDirectory}=await import('../../src/server/world-player-access/store.mjs')
 const {playerSessionHandlers}=await import('../../src/server/world-player-access/session.mjs')
 const accounts=privatePlayerRoot(root)
 assert(!fs.existsSync(accounts))
 fs.writeFileSync(path.join(root,'package.json'),JSON.stringify({name:JSON.parse(fs.readFileSync('package.json')).name}),{flag:'wx'})
 process.chdir(root)
 try{
   assert.equal(process.cwd(),root)
   const {invite}=issueLocalWorldInvite()
   assert.equal(localPlayerPrivateDirectory(),accounts)
   const user={username:'isolated-reentry',password:randomBytes(24).toString('hex')}
   const enrolled=await playerSessionHandlers.POST(playerPost({action:'enroll',invite,...user}))
   assert.equal(enrolled.status,201)
   const login=await playerSessionHandlers.POST(playerPost({action:'login',...user}))
   assert.equal(login.status,200)
   const {accountId}=await login.json()
   assert(accountId&&accountId===(await enrolled.json()).accountId)
   const set=login.headers.get('set-cookie')
   assert(set?.includes('HttpOnly')&&set.includes('SameSite=Strict'))
   return {cookie:set.split(';')[0],account:hash(accountId)}
 }finally{process.chdir(registeredRoot)}
}

async function renderPrivateRoutes(src,project,cookie){
 const ts=(await import('typescript')).default
 const {NextRequest,NextResponse}=await import('next/server.js')
 const {renderToStaticMarkup}=await import('react-dom/server')
 const jsx=await import('react/jsx-runtime')
 const session=await import(src+'server/world-player-access/session.mjs')
 const view=await import(src+'world/runtime/natural-player-view.ts')
 const modules={
   'next/server':{NextResponse},'react/jsx-runtime':jsx,react:await import('react'),
   'next/navigation':{useRouter:()=>({refresh:()=>assert.fail('unexpected client navigation')})},
   './natural-world-player.module.css':{default:{}},
   '@/server/world-player-access/session.mjs':session,
   '@/world/runtime/natural-world-client-access':await import(src+'world/runtime/natural-world-client-access.ts'),
   '@/world/runtime/natural-player-view':view,
   '@/world/game-map-frame':await import(src+'world/game-map-frame/game-map-runtime-frame-store.ts')
 }
 // Compile the checked-out route bodies as in world-natural-entry-access.test.
 // Fail if the natural branch attempts to consume a legacy-world dependency.
 function compile(name){
   const {outputText}=ts.transpileModule(fs.readFileSync(path.join(project,'src/app',name),'utf8'),{
     fileName:name,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}})
   const out={}
   new Function('require','exports',outputText)(id=>modules[id]??new Proxy({},{
     get:()=>assert.fail('unexpected world dependency '+id)
   }),out)
   return out
 }
 let request
 modules['next/headers']={headers:async()=>request.headers}
 modules['./natural-world-session-form']=compile('world/natural-world-session-form.tsx')
 modules['./natural-world-player-page']=compile('world/natural-world-player-page.tsx')
 modules['./world-live-runtime-page']=compile('world/world-live-runtime-page.tsx')
 const page=compile('world/page.tsx').default
 const routes=['world','ai-painter'].map(owner=>[owner,compile('api/'+owner+'/game-map-runtime-frame/image/route.ts').GET])
 const api=compile('api/world/player-session/route.ts')
 const get=url=>new NextRequest(localOrigin+url,{headers:{host:'localhost',cookie}})
 const who=async()=>{
   const res=await api.GET(get('/api/world/player-session'))
   assert.equal(res.status,200)
   return res.json()
 }
 async function render(cursor){
   const params={worldId:record.worldId,...(cursor?{history:cursor}:{})}
   request=get('/world?'+new URLSearchParams(params))
   const tree=await page({searchParams:Promise.resolve(Object.fromEntries(request.nextUrl.searchParams))})
   const html=renderToStaticMarkup(await tree.type(tree.props))
   assert(!html.includes(cookie.slice(cookie.indexOf('=')+1)))
   return html
 }
 async function images(active){
   const responses=[]
   for(const [owner,GET] of routes){
     for(const version of [31,32]){
       const req=get('/api/'+owner+'/game-map-runtime-frame/image?worldId='+record.worldId+'&tick=30&stateVersion='+version)
       const res=await GET(req)
       const [status,reason]=!active?[401,'player_login_required']:version===31?[409,'natural_frame_state_version_mismatch']:[404,'natural_frame_unpublished']
       assert.equal(res.status,status)
       assert.match(res.headers.get('Cache-Control'),/private, no-store/)
       assert.equal(res.headers.get('Vary'),'Cookie')
       assert.match(res.headers.get('Content-Type'),/^application\/json/)
       assert.deepEqual(await res.json(),{ok:false,status:reason})
       responses.push({owner,version,status,reason})
     }
   }
   return responses
 }
 return {render,images,who,logout:()=>api.POST(playerPost({action:'logout'},cookie))}
}

async function privateSessionRead(t,root,archive,phase,bookmark){
 assert(['before','after'].includes(phase))
 const project=registeredRoot,accounts=privatePlayerRoot(root)
 const src=installArchivedPlayerContext(t,project,root,archive.snapshot,await commandMarkers(project,root))
 const cookie=fs.readFileSync(0,'utf8')
 assert(/^aipw_local_player=[\w-]{43}$/.test(cookie),'missing private session on input pipe')
 process.chdir(root)
 t.after(()=>process.chdir(project))
 const {localPlayerPrivateDirectory}=await import(src+'server/world-player-access/store.mjs')
 assert.equal(localPlayerPrivateDirectory(),accounts)
 const {render,images,who,logout}=await renderPrivateRoutes(src,project,cookie)
 const session=await who()
 assert(session.authenticated&&session.accountId)
 const pages=[],rows=[],visited=new Set()
 let cursor,older,first
 do{
   const html=await render(cursor)
   for(const fact of [session.username,record.worldId,'第 30 个模拟日','存档版本 32','已保存 32 条事件',
     '天气所属日（UTC） 2020-02-06','存档结算日（UTC） 2020-02-07','最近一次记录为世界维护，模拟时间未推进',
     '服务器已完成第 30 天的天气计算，并已停止本轮预测','这一时刻还没有发布游戏画面']){
     assert(html.includes(fact),'missing authorized page field: '+fact)
   }
   assert(!html.includes('<img')&&!html.includes('暂时无法核验'))
   const visible=[...html.matchAll(/<strong>结算于 (\d{4}-\d\d-\d\d)（UTC） · 第 (\d+) 天<\/strong><p>(世界维护|世界演化) · 已记录 (\d+) 项变化/g)]
     .map(([,date,day,kind,n])=>[date,Number(day),kind==='世界维护'?'maintenance':'evolution',Number(n)])
   assert(visible.length>0&&visible.length<=3)
   pages.push(visible.length);rows.push(...visible)
   const href=html.match(/href="([^"]+)">查看更早记录/)?.[1]
   const next=href?new URL(href.replaceAll('&amp;','&'),localOrigin).searchParams.get('history'):null
   if(!cursor){
     first=hash(html);older=next
     assert(older?.startsWith(fileSha256+'.'))
     if(phase==='before')break
     assert.equal(older,bookmark)
     cursor=bookmark
   }else cursor=next
   if(cursor){
     assert(!visited.has(cursor)&&visited.size<10)
     visited.add(cursor)
   }
 }while(cursor)
 const authenticatedImages=await images(true)
 let deniedAfterLogout
 if(phase==='after'){
   const ended=await logout()
   assert.equal(ended.status,200)
   assert.deepEqual(await who(),{authenticated:false})
   // Replay the original, now revoked cookie on both pages and both image
   // versions, never an empty cookie or a newly acquired session.
   for(const history of [undefined,bookmark]){
     const html=await render(history)
     assert(html.includes('登录自然首区'))
     for(const value of [session.username,record.worldId,'存档版本','第 30 个模拟日','天气所属日','2020-02-07','世界维护','查看更早记录','已停止本轮预测','<img']){
       assert(!html.includes(value),'revoked session leaked private page data')
     }
   }
   deniedAfterLogout={loginPages:2,images:await images(false)}
 }
 t.diagnostic('authorized-page '+JSON.stringify({phase,pid:process.pid,account:hash(session.accountId),root:hash(root),
   head:hash(fs.readFileSync(file)),ledger:hash(fs.readFileSync(archive.evidence.ledger.path)),first,older,
   pages,rows:hash(JSON.stringify(rows)),authenticatedImages,deniedAfterLogout}))
}

test(sessionTitle,async t=>{
 const project=registeredRoot,tmp=fs.realpathSync(path.join(project,'tmp')),archive=archivedServiceEvidence()
 if(!archive)return t.skip('archived service handoff not installed')
 const {PRIVATE_SSR_ROOT:fixture,PRIVATE_SSR_PHASE:phase,PRIVATE_SSR_BOOKMARK:bookmark}=process.env
 if(fixture)return privateSessionRead(t,fixture,archive,phase,bookmark)
 const root=fs.mkdtempSync(path.join(tmp,'closed-player-session-'))
 t.after(()=>{
   assert.equal(path.dirname(fs.realpathSync(root)),tmp)
   fs.rmSync(root,{recursive:true,force:true})
 })
 const {chain}=await replayCommittedPlayerStore(project,root)
 await installClosedService(root,archive,chain.at(-1).event)
 const {cookie,account}=await issuePrivateSession(root)
 const expected=chain.slice().reverse().map(({event})=>[event.interval.logicalEndUtc.slice(0,10),event.toTick,event.eventKind,event.changes.length])
 const inventory=privateInventory(root)
 function run(phase,bookmark=''){
   const env={...process.env,PRIVATE_SSR_ROOT:root,PRIVATE_SSR_PHASE:phase,PRIVATE_SSR_BOOKMARK:bookmark}
   delete env.NODE_TEST_CONTEXT
   const child=spawnSync(process.execPath,['--v8-pool-size=1','--test','--test-isolation=none','--test-concurrency=1',
     '--test-reporter=tap','--test-name-pattern=^'+sessionTitle+'$',import.meta.filename],
   {cwd:project,env,input:cookie,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:128*1024})
   // Never include the child's stdout, stderr or request headers in a failure.
   const positions=[...String(child.stdout).matchAll(/weather-progress\.test\.mjs:(\d+):\d+/g)].map(m=>m[1])
   assert.equal(child.status,0,phase+' isolated reader failed at lines '+positions.join(','))
   const raw=child.stdout.match(/^# authorized-page (.*)$/m)?.[1]
   assert(raw&&!raw.includes(cookie.split('=')[1]))
   const result=JSON.parse(raw)
   assert.equal(result.phase,phase);assert.equal(result.pid,child.pid)
   assert.equal(result.account,account);assert.equal(result.root,hash(root))
   assert.equal(result.head,fileSha256);assert.equal(result.ledger,archive.evidence.ledger.sha256)
   assert.equal(result.rows,hash(JSON.stringify(expected.slice(0,phase==='before'?3:32))))
   assert.deepEqual(privateInventory(root),inventory)
   const {older,...summary}=result
   t.diagnostic('authorized '+JSON.stringify({...summary,bookmarkSha:hash(older),inventory}))
   return result
 }
 const before=run('before')
 const after=run('after',before.older)
 assert.notEqual(after.pid,before.pid)
 assert.equal(after.first,before.first)
 assert.deepEqual(after.pages,[3,3,3,3,3,3,3,3,3,3,2])
 assert.equal(after.deniedAfterLogout.images.length,4)
})

test('player reentry cannot confirm maintenance if its receipt changes during the last frame lookup',async t=>{
 const project=process.cwd(),tmp=fs.realpathSync(path.join(project,'tmp'))
 const sandbox=fs.mkdtempSync(path.join(tmp,'player-receipt-frame-'))
 t.after(()=>{
   process.chdir(project)
   assert.equal(path.dirname(fs.realpathSync(sandbox)),tmp)
   fs.rmSync(sandbox,{recursive:true,force:true})
 })
 const {privateHead,head,saved,maintenanceKey,chain}=await replayCommittedPlayerStore(project,sandbox)
 const src=pathToFileURL(path.join(project,'src')+path.sep).href
 const hook=registerHooks({resolve:(id,context,next)=>resolvePlayerSource(src,id,context,next)})
 t.after(()=>hook.deregister())
 const {readNaturalPlayerView}=await import(src+'world/runtime/natural-player-view.ts')
 const {syncBuiltinESMExports}=await import('node:module')
 process.chdir(sandbox)
 const receipt=privateHead+'.evolution/'+maintenanceKey+'.receipt.json'
 const original=fs.readFileSync(receipt)
 const pointer=path.join(sandbox,'.runtime','game-map-runtime-frame','worlds',head.worldId,'latest-runtime-frame.json')
 const read=fs.promises.readFile
 const observations=[]
 const weather=chain.at(-2).receipt
 assert.deepEqual([weather.tick,weather.stateVersion],[30,31])
 const weatherReceipt=privateHead+'.evolution/'+weather.businessKey+'.receipt.json'
 const previous=fs.readFileSync(weatherReceipt)
 for(const history of [false,true]){
   const view=()=>readNaturalPlayerView(grant,history)
   const before=await view()
   assert.deepEqual([before.tick,before.stateVersion,before.eventCount,before.lastEvent,before.frameStatus],
     [30,32,32,'maintenance','missing'])
   if(history)assert.equal(before.history.status,'available')
   for(const fault of ['missing','previous-weather']){
     let frames=0
     const observe=t.mock.method(fs.promises,'readFile',function(filename,...args){
       if(filename===pointer && ++frames===2){
         fs.renameSync(receipt,receipt+'.detached')
         if(fault==='previous-weather')fs.renameSync(weatherReceipt,receipt)
       }
       return read.call(this,filename,...args)
     })
     syncBuiltinESMExports()
     try{
       const during=await view()
       assert.equal(frames,2)
       if(fault==='previous-weather')assert(fs.readFileSync(receipt).equals(previous))
       else assert.equal(fs.existsSync(receipt),false)
       observations.push({history,frames,fault,lastEvent:during?.lastEvent??null,visible:during!==null})
     }finally{
       observe.mock.restore()
       syncBuiltinESMExports()
       if(fs.existsSync(receipt+'.detached')){
         if(fs.existsSync(receipt))fs.renameSync(receipt,weatherReceipt)
         fs.renameSync(receipt+'.detached',receipt)
       }
     }
     assert.deepEqual(await view(),before)
     assert(fs.readFileSync(privateHead).equals(saved))
     assert(fs.readFileSync(receipt).equals(original))
     assert.equal(fs.existsSync(pointer),false)
     assert(fs.readFileSync(weatherReceipt).equals(previous))
   }
 }
 t.diagnostic(JSON.stringify({store:hash(saved),receipt:hash(original),observations}))
 assert(observations.every(row=>!row.visible),'withdraw the head view when the final receipt is invalid')
})
