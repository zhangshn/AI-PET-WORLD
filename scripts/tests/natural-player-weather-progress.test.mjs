import path from 'node:path'
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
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

test('sealed weather qualification leaves the committed player view and adjacent history pages readable', async t => {
 const project = process.cwd()
 const tmp = fs.realpathSync(path.join(project, 'tmp'))
 const sandbox = fs.mkdtempSync(path.join(tmp, 'natural-player-sealed-'))
 const root = path.join(sandbox, 'data/world-runtime')
 const privateHead = path.join(sandbox, file)
 const source = path.join(project, file)
 t.after(() => {
   process.chdir(project)
   assert.equal(path.dirname(fs.realpathSync(sandbox)), tmp)
   fs.rmSync(sandbox, {recursive:true, force:true})
 })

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
 const unseal = ({worldFactsPayloadSha256, statePayloadSha256, recordContentSha256, ...fields}) => fields
 const origin = await store.writeNatural({record:unseal(snapshot), expectedTick:-1, expectedStateVersion:-1, expectedFileSha256:null})
 assert(origin.ok, origin.message)
 for (const item of chain) {
   const {expectedTick,expectedStateVersion,expectedFileSha256} = item.event.before
   const result = await store.writeNaturalTransition({record:unseal(item.snapshot), event:item.event, expectedTick,expectedStateVersion,expectedFileSha256})
   assert(result.ok, result.message)
   assert.deepEqual(result.receipt, item.receipt)
 }
 assert(fs.readFileSync(privateHead).equals(saved))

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
   if (context.parentURL?.startsWith(src)) {
     if (id === 'next/server') return next('next/server.js', context)
     if (id === '@/world/game-map-frame') return next(src+'world/game-map-frame/game-map-runtime-frame-store.ts',context)
     if (id.startsWith('@/')) return next(src + id.slice(2), context)
     if (id.startsWith('.') && !path.extname(id)) return next(new URL(id + '.ts', context.parentURL).href, context)
   }
   return next(id, context)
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
