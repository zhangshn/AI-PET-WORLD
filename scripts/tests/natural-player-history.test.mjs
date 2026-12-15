import {readArchivedDay30Store} from './helpers/natural-frame-store.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
import {loadLoopRuntime} from './helpers/world-evolution-loop-loader.mjs'
import {bootstrap, evidence, fixture, lookup, sha, transitionInput} from './helpers/world-evolution-transaction-worker.mjs'

const base=pathToFileURL(path.resolve('src/world/runtime')+path.sep).href
const hooks=registerHooks({resolve(id,context,next){
  if(context.parentURL?.startsWith(base)&&['./world-runtime-record-validation','./runtime-path-security','../environment/scheduled-weather-fields'].includes(id))return next(new URL(id+'.ts',context.parentURL).href,context)
  return next(id,context)
}})
let history
try{({recentNaturalPlayerHistory:history}=await import(base+'natural-player-history.ts'))}finally{hooks.deregister()}

test('an empty world has no history to display and requires no receipt reads',async()=>{
  const value=await history('','',{eventCursor:0},'',()=>assert.fail('unexpected read'))
  assert.deepEqual(value,{status:'available',entries:[]})
})

test('committed days with partial and unchanged weather retain all four observations', async t => {
  const f = fixture('production')
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(f.privateRoot)), fs.realpathSync(evidence))
    fs.rmSync(f.privateRoot,{recursive:true,force:true})
  })
  let head = await bootstrap(f)
  const fieldOrder = ['PRECTOTCORR','RH2M','T2M','WS2M']
  for (const values of [[1,70,24,2], [1,70,25,2], [1,70,25,2]]) {
    const request = transitionInput(f, head)
    const event = {...request.event}
    delete event.eventSha256
    const previous = head.record.worldState.payload.environment.evolution.weather?.values
    const start = event.interval.logicalStartUtc
    const end = new Date(Date.parse(start) + 86400000).toISOString()
    event.interval = {logicalStartUtc:start, logicalEndUtc:end, durationSeconds:86400}
    const output = event.evidence.outputRef.sha256
    event.reasonRefs = [output]
    event.changes = fieldOrder.flatMap((field,i) => previous?.[i] === values[i] ? [] : [{
      fieldId:'environment.'+field, operation:previous ? 'replace' : 'set',
      beforeValueSha256:sha(JSON.stringify(previous?.[i] ?? null)), newValue:values[i], reasonRefs:[output],
    }])
    const evo = {logicalEndUtc:end, weather:{fieldOrder, units:['mm/day','%','C','m/s'], values, period:event.interval}}
    request.record.worldState.payload.environment.evolution = evo
    request.record.savedAt = end
    event.domainAfterSha256 = f.transaction.computeWorldEvolutionDomainSha(request.record)
    event.businessKey = f.transaction.computeWorldEvolutionBusinessKey(event)
    request.event = f.transaction.sealWorldEvolutionEvent(event)
    evo.commit = {businessKey:event.businessKey, eventId:event.eventId, eventSha256:request.event.eventSha256,
      historyHead:{cursor:event.cursor, eventSha256:request.event.eventSha256}}
    assert.equal((await f.store.writeNaturalTransition(request)).ok, true)
    head = await f.store.readNatural(lookup)
  }
  const result = await history(f.runtimeRoot, head.path, head.record, head.fileSha256, q => f.store.readNaturalTransition(q))
  assert.equal(result.status, 'available')
  const [steady,partial,initial] = result.entries
  assert.deepEqual(result.entries.map(entry=>entry.changeCount), [0,1,4])
  assert.deepEqual(result.entries.map(entry=>entry.weatherDayUtc), ['2026-11-01','2026-10-31','2026-10-30'])
  assert.deepEqual(steady.weather,partial.weather)
  assert.deepEqual(partial.weather.map(row=>row.value), [1,70,25,2])
  assert.deepEqual(initial.weather.map(row=>row.value), [1,70,24,2])
  assert.deepEqual(steady.dailyComparison.differences.map(row=>row.delta), [0,0,0,0])
  assert.deepEqual(partial.dailyComparison.differences.map(row=>row.delta), [0,0,1,0])
  assert.equal(steady.dailyComparison.modelOutputLinked, false)
  assert.equal(partial.dailyComparison.modelOutputLinked, true)
  t.diagnostic(JSON.stringify({isolatedWorld:head.record.worldId, savedHead:head.fileSha256,
    days:result.entries.map(e=>({day:e.weatherDayUtc,receiptChanges:e.changeCount,weather:e.weather.map(row=>row.value)}))}))
})
test('missing or mismatched event receipt does not produce a player history',async()=>{
  const key='a'.repeat(64),record={eventCursor:1,worldState:{payload:{environment:{evolution:{commit:{businessKey:key}}}}}}
  for(const read of [()=>({status:'empty'}),()=>({status:'found',receipt:{fileSha256:'wrong'},event:{}})]){
    assert.deepEqual(await history('','',record,'actual-sha',read),{status:'unavailable',entries:[]})
  }
})
const root=path.resolve('data/world-runtime'),ownerId='mvp-natural-owner-001',worldId='mvp-natural-world-001'
test('registered current world returns three adjacent original receipts with player-safe values',async t=>{
  if(!fs.existsSync(path.join(root,ownerId,worldId+'.json')))return t.skip('no registered first-world Store on this installation')
  const runtime=await loadLoopRuntime(process.cwd()),store=runtime.store.createProductionWorldRuntimeStore(root)
  const head=await store.readNatural({ownerId,worldId})
  assert.equal(head.status,'found')
  const read=q=>store.readNaturalTransition(q),v=await history(root,head.path,head.record,head.fileSha256,read)
  assert.equal(v.status,'available')
  assert.equal(v.entries.length,Math.min(3,head.record.eventCursor))
  for(const [i,e] of v.entries.entries()){
    assert.equal(e.cursor,head.record.eventCursor-i)
    assert.match(e.date,/^\d{4}-\d{2}-\d{2}$/)
    assert.deepEqual(Object.keys(e).sort(),['changeCount','cursor','dailyComparison','date','kind','tick','weather','weatherDayUtc','weatherSource'])
    for(const w of e.weather)assert(Number.isFinite(w.value))
  }
  if(v.entries.length>1){
    let calls=0
    const broken=await history(root,head.path,head.record,head.fileSha256,async q=>{
      const r=await read(q)
      return ++calls===2?{...r,receipt:{...r.receipt,fileSha256:'0'.repeat(64)}}:r
    })
    assert.deepEqual(broken,{status:'unavailable',entries:[]})
  }
  t.diagnostic(JSON.stringify(v.entries))
})

test('rejects stale, repeated, oversized and malformed locators before looking up any key', async () => {
  const head = {eventCursor:31}, headSha = 'a'.repeat(64), key = 'b'.repeat(64)
  const cases = [[key+'.'+key,'stale_page'],[['x','y'],'invalid_page'],['','invalid_page'],
    [headSha+'.../foo','invalid_page'],[[headSha,...Array(11).fill(key)].join('.'),'invalid_page']]
  for (const [cursor,status] of cases)
    assert.deepEqual(await history('','',head,headSha,()=>assert.fail('unexpected lookup'),cursor),{status,entries:[]})
})

test('a verified event at another page position yields an invalid link, while an unreadable receipt stays unavailable',async t=>{
  if(!fs.existsSync(path.join(root,ownerId,worldId+'.json')))return t.skip('no registered first-world Store on this installation')
  const runtime=await loadLoopRuntime(process.cwd()),store=runtime.store.createProductionWorldRuntimeStore(root)
  const head=await store.readNatural({ownerId,worldId})
  assert.equal(head.status,'found')
  if(head.record.eventCursor<=3)return t.skip('the world needs a second history page')
  const headKey=head.record.worldState.payload.environment.evolution.commit.businessKey
  const wrongPosition=[head.fileSha256,headKey].join('.')
  const query=read=>history(root,head.path,head.record,head.fileSha256,read,wrongPosition)
  assert.deepEqual(await query(q=>store.readNaturalTransition(q)),{status:'invalid_page',entries:[]})
  assert.deepEqual(await query(()=>({status:'invalid',event:null,receipt:null})),{status:'unavailable',entries:[]})
  const inconsistent=await query(async q=>{
    const hit=await store.readNaturalTransition(q)
    return {...hit,receipt:{...hit.receipt,eventCursor:head.record.eventCursor-1}}
  })
  assert.deepEqual(inconsistent,{status:'unavailable',entries:[]})
})

test('pages the committed first-world history both ways including initialization, with bounded reads',async t=>{
  if(!fs.existsSync(path.join(root,ownerId,worldId+'.json')))return t.skip('no registered first-world Store on this installation')
  const runtime=await loadLoopRuntime(process.cwd()),store=runtime.store.createProductionWorldRuntimeStore(root)
  const head=await store.readNatural({ownerId,worldId})
  assert.equal(head.status,'found')
  let calls=0
  const get=(token,read=q=>{calls++;return store.readNaturalTransition(q)})=>
    history(root,head.path,head.record,head.fileSha256,read,token)
  const ids=[],pageKeys=[],readCounts=[],pageMs=[]
  let token,second
  do {
    calls=0
    const started=performance.now(),page=await get(token)
    pageMs.push(Math.round(performance.now()-started))
    assert.equal(page.status,'available')
    assert(page.entries.length>0 && page.entries.length<=3)
    readCounts.push(calls)
    assert(calls<=3)
    if(pageKeys.length) assert.equal(page.newer,pageKeys.at(-1)??'')
    if(pageKeys.length===1) second=page
    pageKeys.push(token)
    for (const entry of page.entries) {
      const evolution = head.record.worldState.payload.environment.evolution
      if (entry.cursor === head.record.eventCursor && entry.kind === 'maintenance' && entry.cursor > 1) {
        assert.equal(entry.weatherDayUtc,null)
        assert.equal(entry.weatherSource,null)
        assert.deepEqual(entry.weather,[])
        assert.equal(entry.dailyComparison,null)
      }
      if (entry.cursor === head.record.eventCursor && entry.kind === 'evolution' && evolution.weather?.period?.durationSeconds === 86400) {
        assert.equal(entry.weatherDayUtc,evolution.weather.period.logicalStartUtc.slice(0,10))
        const rain = entry.weather.find(v=>v.label === '日降雨量')
        assert.equal(rain.unit,'mm')
        assert.equal(rain.value,evolution.weather.values[0])
      }
      if (entry.cursor === 1) {
        assert.equal(entry.kind,'maintenance')
        assert.equal(entry.dailyComparison,null)
        assert.equal(entry.date,'2020-01-08')
        assert.equal(entry.weatherDayUtc,'2020-01-07')
        assert.equal(entry.weatherSource,'首区天气初值（历史资料）')
        assert.deepEqual(entry.weather[0],{label:'日降雨量',unit:'mm',value:0})
      }
    }
    ids.push(...page.entries.map(e=>e.cursor))
    token=page.older
  } while(token)
  const expectedCount=Math.min(33,head.record.eventCursor)
  assert.deepEqual(ids,Array.from({length:expectedCount},(_,i)=>head.record.eventCursor-i))
  if(second) {
    assert.equal((await get(second.newer || undefined)).entries[0].cursor,head.record.eventCursor)
    const valid=pageKeys[1]
    const tampered=valid.slice(0,-1)+(valid.endsWith('a')?'b':'a')
    assert.deepEqual(await get(tampered),{status:'unavailable',entries:[]})
    const foreign={...head.record,worldId:'another-world'}
    assert.deepEqual(await history(root,head.path,foreign,head.fileSha256,q=>store.readNaturalTransition(q),valid),
      {status:'unavailable',entries:[]})
    assert.deepEqual(await get(valid,async q=>{
      const actual=await store.readNaturalTransition(q)
      return {...actual,receipt:{...actual.receipt,businessKey:'c'.repeat(64)}}
    }),{status:'unavailable',entries:[]})
    if(pageKeys[2]) {
      assert.deepEqual((await get((await get(pageKeys[2])).newer)).entries,second.entries)
      const altered = pageKeys[2].split('.')
      altered[1] = '0'.repeat(64)
      const independentlyVerified=await get(altered.join('.'))
      assert.deepEqual(independentlyVerified.entries,(await get(pageKeys[2])).entries)
      assert.deepEqual(await get(independentlyVerified.newer),{status:'unavailable',entries:[]})
    }
  }
  const end=await store.readNatural({ownerId,worldId})
  assert.equal(end.fileSha256,head.fileSha256)
  t.diagnostic(JSON.stringify({world:worldId,head:head.fileSha256,pages:pageKeys.length,cursors:ids,transitionRequestsPerPage:readCounts,pageMs}))
})

test('historical rain is a rate when the saved period is unknown or the saved weather differs from the event',async()=>{
  const file='a'.repeat(64),key='b'.repeat(64),eventSha='c'.repeat(64)
  const interval={logicalStartUtc:'2020-01-08T00:00:00Z', logicalEndUtc:'2020-01-08T00:00:00Z',durationSeconds:0}
  const event={businessKey:key,eventSha256:eventSha,cursor:1,eventKind:'maintenance',toTick:0,toStateVersion:1,interval,
    changes:[{fieldId:'environment.PRECTOTCORR',newValue:2}]}
  const read=async()=>({status:'found',event,receipt:{businessKey:key,eventSha256:eventSha,fileSha256:file}})
  const period={logicalStartUtc:'2020-01-07T00:00:00Z',logicalEndUtc:interval.logicalEndUtc,durationSeconds:86400}
  for(const [storedPeriod,storedRate,expectedDay] of [[period,2,'2020-01-07'],[undefined,2,null],[period,3,null]]) {
    const record={eventCursor:1,tick:0,stateVersion:1,worldState:{payload:{environment:{evolution:{
      commit:{businessKey:key,eventSha256:eventSha},logicalEndUtc:interval.logicalEndUtc,weather:{period:storedPeriod,
        fieldOrder:['PRECTOTCORR','RH2M','T2M','WS2M'],units:['mm/day','%','C','m/s'],values:[storedRate,70,28,1]},
    }}}}}
    const page=await history('','',record,file,read)
    assert.equal(page.status,'available')
    assert.equal(page.entries[0].weatherDayUtc,expectedDay)
    assert.equal(page.entries[0].dailyComparison,null)
    assert.deepEqual(page.entries[0].weather,[{label:expectedDay?'日降雨量':'降雨率',unit:expectedDay?'mm':'mm/日',value:2}])
    event.changes[0].newValue = -1
    const invalid = await history('','',record,file,read)
    assert.equal(invalid.status,'available')
    assert.deepEqual(invalid.entries[0].weather,[])
    event.changes[0].newValue = 2
  }
})

test('daily differences use verified previous values, comparable UTC days and field-level model attribution', async t => {
  if (!fs.existsSync(path.join(root,ownerId,worldId+'.json'))) return t.skip('registered world unavailable')
  const runtime=await loadLoopRuntime(process.cwd()),store=runtime.store.createProductionWorldRuntimeStore(root)
  const head=readArchivedDay30Store()
  const key=head.record.worldState.payload.environment.evolution.commit.businessKey
  const get=(record,edit) => history(root,head.path,record,head.fileSha256,async q => {
    const hit=await store.readNaturalTransition(q)
    if (q.businessKey===key && edit) edit(hit.event)
    return hit
  })
  const [current,prior]=(await get(head.record)).entries
  assert(current && prior && current.weatherDayUtc && prior.weatherDayUtc)
  assert.equal(current.weatherSource,'首区模拟天气')
  assert.deepEqual(current.weather.map(w=>w.label),['日降雨量','离地 2 米日均相对湿度','离地 2 米日均气温','离地 2 米日均风速'])
  assert.equal(current.dailyComparison.previousDayUtc,prior.weatherDayUtc)
  assert.equal(current.dailyComparison.modelOutputLinked,true)
  const expected=current.weather.map(w => ({label:w.label,unit:w.unit==='%'?'个百分点':w.unit,
    delta:w.value-prior.weather.find(p=>p.label===w.label).value}))
  assert.deepEqual(current.dailyComparison.differences,expected)
  const wrongBefore=(await get(head.record,e=>{e.changes[0].beforeValueSha256='0'.repeat(64)})).entries[0]
  assert.equal(wrongBefore.dailyComparison,null)
  assert.deepEqual(wrongBefore.weather,current.weather)
  const noSource=(await get(head.record,e=>{e.changes[0].reasonRefs=[]})).entries[0]
  assert.equal(noSource.dailyComparison.modelOutputLinked,false)
  assert.deepEqual(noSource.dailyComparison.differences,expected)
  const missingDelta=(await get(head.record,e=>{e.changes.shift()})).entries[0]
  assert.deepEqual(missingDelta.weather,current.weather)
  assert.equal(missingDelta.dailyComparison,null)
  const wrongInterval=(await get(head.record,e=>{e.interval.durationSeconds=3600})).entries[0]
  assert.equal(wrongInterval.weatherDayUtc,null)
  assert.equal(wrongInterval.dailyComparison,null)
  const changed=structuredClone(head.record),evo=changed.worldState.payload.environment.evolution
  const later=day=>new Date(Date.parse(day)+86400000).toISOString()
  evo.weather.period.logicalStartUtc=later(evo.weather.period.logicalStartUtc)
  evo.logicalEndUtc=evo.weather.period.logicalEndUtc=later(evo.weather.period.logicalEndUtc)
  assert.equal((await get(changed)).entries[0].dailyComparison,null)
})
