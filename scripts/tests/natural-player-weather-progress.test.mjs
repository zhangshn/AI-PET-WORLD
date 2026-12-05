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
 const commit=record.worldState.payload.environment.evolution.commit
 const marker=fs.readFileSync(file+'.evolution/'+commit.businessKey+'.'+commit.eventSha256+'.commit.json')
 const digest=createHash('sha256').update(marker).digest('hex')
 for(let i=1;i<=14;i++){
   const launchIdentity='scheduled-weather-v5-production-'+i
   const receipt=JSON.parse(fs.readFileSync(root+'/'+launchIdentity+'/launch-receipt.json'))
   const options={launchIdentity,runnerPath:receipt.runnerPath,runnerArgs:['--serve',String(i)],receiptRoot:root,receipt}
   const archive=preMigrationWeatherCommand(file,record.tick,digest,i)
   assert.deepEqual(readArchivedProjectCommandReceipt(options,archive),{launchIdentity,status:'verified_historical_exit'})
   assert.throws(()=>validateProjectCommandBackgroundReceipt(options),/namespace identity changed/)
   assert.throws(()=>readArchivedProjectCommandReceipt(options,{...archive,receiptAndTerminalSha256:'0'.repeat(64)}),/archived command bytes differ/)
   assert.throws(()=>readArchivedProjectCommandReceipt(options,{...archive,recordedProjectRoot:process.cwd()}),/namespace identity changed/)
 }
 assert.equal(preMigrationWeatherCommand(file,record.tick,'0'.repeat(64),1),null)
 assert.equal(preMigrationWeatherCommand(file,record.tick,digest,15),null)
 assert.equal(preMigrationWeatherCommand('other-world',record.tick,digest,1),null)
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
  const {businessKey, eventSha256} = record.worldState.payload.environment.evolution.commit
  const marker = fs.readFileSync(file + '.evolution/' + businessKey + '.' + eventSha256 + '.commit.json')
  const journal = JSON.parse(marker)
  const digest = createHash('sha256').update(marker).digest('hex')
  const destination = 'D:/AI-PET-WORLD/workspace/' + file
  assert.equal(isRelocatedCommittedWorldPath(destination, journal.recordPath, record.tick, digest), true)
  assert.equal(isRelocatedCommittedWorldPath(destination + '.copy', journal.recordPath, record.tick, digest), false)
  assert.equal(isRelocatedCommittedWorldPath(destination, destination, record.tick, digest), false)
  assert.equal(isRelocatedCommittedWorldPath(destination, journal.recordPath, record.tick - 1, digest), false)
  assert.equal(isRelocatedCommittedWorldPath(destination, journal.recordPath, record.tick, '0'.repeat(64)), false)
})
