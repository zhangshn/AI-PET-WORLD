import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {order,ref} from '../lib/native-stage0-order-v31.mjs'
import {allowance,actualCost,retryChoice,measuredBlocks} from '../lib/native-stage0-joint-v31.mjs'
import {checkChain,physicalSize,windowSpan,executableWindows} from '../lib/native-stage0-joint-continuation-v31.mjs'
import {evaluateV31Review} from '../lib/native-stage0-formal-review.mjs'
import {jointImage,jointSnapshot} from '../../src/server/ai-console/native-joint-painting.mjs'

const cfg=JSON.parse(readFileSync('data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v31.json'))
const GiB=2**30
const t=1800000000000
const first={cpu:200,gpu:false,issued:t,bucket:'qualification',D:0,G:0,capacity:8*GiB,until:t+86400000}
const estimate=(rows,n=24,used=0,at=t)=>allowance(cfg,rows,'formal',n,used,at,4*GiB)

test('no prior admission, checkpoint, elapsed history or future sample required',()=>{
  const a=estimate([])
  assert.equal(a.remainingPairs,1152)
  assert.equal(a.reserve.updates,24)
  assert.equal(a.first,t)
  assert.equal(a.until,t+86400000)
  assert.equal(a.capacity,8*GiB)
  assert.throws(()=>estimate([],24,32*GiB))
  assert.throws(()=>estimate([{...first,cpu:691200}]))
})

test('physical usage, shared growth and outer clock are monotonic',()=>{
  const a=estimate([first],24,8*GiB,t+85000000)
  assert(a.capacity>8*GiB&&a.until>first.until)
  const b=estimate([{...first,until:a.until,capacity:a.capacity}],24,20,t+85000000)
  assert.equal(a.capacity,b.capacity)
  assert.equal(a.until,b.until)
  assert.throws(()=>estimate([first],24,0,t+345600000))
})

test('unknown D only counts against fault reserve and does not grant depth',()=>{
  const loss={...first,bucket:'loss',D:1,Dfrozen:1,G:0,gpu:true}
  const a=estimate([loss])
  assert.equal(a.totals.loss.D,1)
  assert.equal(a.totals.loss.G,0)
  assert.equal(a.remainingPairs,1152)
  assert.throws(()=>estimate([{...loss,D:288}]))
  assert.throws(()=>estimate([{...first,bucket:'formal',D:1152,G:1152}],1))
})

test('controller transaction and restart never share the same admission lock',()=>{
  const a=new DatabaseSync(':memory:')
  try{
    a.exec('BEGIN IMMEDIATE')
    assert.throws(()=>a.exec('BEGIN IMMEDIATE'))
    a.exec('ROLLBACK')
    a.exec('BEGIN IMMEDIATE')
  }finally{a.close()}
})

test('empty checkpoint chain and no 1153rd sample',()=>{
  assert.deepEqual(checkChain({},[],{},[]),{step:0,parent:null,logical:[]})
  assert.throws(()=>physicalSize(cfg,[],1152))
  assert.throws(()=>checkChain({},[{phase:'formal',ok:true,cleanup:false}],{},[]))
})

test('origin, image and review restrictions',async()=>{
  const o=order()
  assert.equal(o.cfg.runId,cfg.runId)
  assert.equal(o.cfg.math.parent,null)
  assert.deepEqual(o.cfg.math.closed,['challenge','regression'])
  assert.equal(ref(o.anchor.path).sha256,o.anchor.sha256)
  assert.throws(()=>jointImage({pair:0,kind:'../../secrets',sha:'x'}))
  await assert.rejects(evaluateV31Review('../..'))
  const view=jointSnapshot()
  assert.equal(view.candidate,'v31')
  assert(view.training.committed>=0&&view.training.committed<=1152)
  for(const f of view.frames)assert(f.pair%24===0&&f.pair<=view.training.committed)
})

test('distinct owners cannot take the SQLite write lock; rollback permits restart',async()=>{
  const {mkdtempSync,rmSync}=await import('node:fs')
  const {tmpdir}=await import('node:os')
  const {join}=await import('node:path')
  const dir=mkdtempSync(join(tmpdir(),'stage0-v31-guard-'))
  const f=join(dir,'guard.sqlite'),a=new DatabaseSync(f),b=new DatabaseSync(f)
  try{
    a.exec('BEGIN IMMEDIATE')
    assert.throws(()=>b.exec('BEGIN IMMEDIATE'),/locked/)
    a.exec('ROLLBACK')
    b.exec('BEGIN IMMEDIATE')
  }finally{a.close();b.close();rmSync(f);(await import('node:fs')).rmdirSync(dir)}
})
test('D only, missing confirmation, wrong sample and orphan update are distinct',()=>{
  const t={start:24,pairs:1,id:'a',sequence:['s']}
  const read=file=>({id:'a',step:25,network:file[5],status:file.split('-')[2].split('.')[0],sample:'s'})
  const rows=['0025-D-intent.json','0025-D-applied.json','0025-G-intent.json']
  assert.deepEqual(actualCost(t,rows,read),{D:1,Dconfirmed:1,Dfrozen:0,G:1,Gconfirmed:0,Gfrozen:1})
  assert.throws(()=>actualCost({...t,sequence:['other']},rows,read))
  assert.throws(()=>actualCost(t,rows.slice(1),read))
  assert.equal(actualCost(t,rows.concat('0025-G-applied.json'),read).Gfrozen,0)
})
test('no automatic blind retry or right to change scope on a numerical failure',()=>{
  const ticket={id:'p',pairs:12,schedule:{size:12}}
  const entry={id:'p',phase:'formal',start:24,end:24,cleanup:true,error:'controlled stop',elapsedMs:834000}
  assert.equal(retryChoice(ticket,entry).maximum,6)
  for(const change of [{elapsedMs:5000},{cleanup:false},{commit:{}},{error:'gradient mismatch'},{ok:true},{phase:'pair'}])
    assert.equal(retryChoice(ticket,{...entry,...change}),null)
})
test('parent chain refuses qualification receipts and invalid inherited counters',()=>{
  const receipt=ref('scripts/tests/native-stage0-joint-v31.test.mjs')
  const row={ok:true,cleanup:true,commit:receipt,ticket:receipt,id:'a',phase:'initial',start:0,end:0}
  const o={read:()=>({kind:'qualification',job:'a',program:receipt,phase:'initial'})}
  assert.throws(()=>checkChain(o,[row],receipt,[]),/qualification/)
  assert.throws(()=>checkChain(o,[{...row,start:1}],receipt,[]))
})

test('pending to final rename forces complete rescan, never counts missing files as zero',()=>{
  const f='005-progress.json',tmp=f+'.pending'
  const missing=()=>{throw Object.assign(Error('missing'),{code:'ENOENT'})}
  const stat=x=>x===tmp?missing():{isFile:()=>true,size:x===f?4097:33}
  let polls=0
  const read=()=>++polls===1?['other',tmp]:['other',f,'new']
  assert.equal(measuredBlocks('fixture',read,stat),16384)
  assert.equal(polls,2)
  assert.throws(()=>measuredBlocks('fixture',()=>[tmp],stat),/published file missing/)
  assert.throws(()=>measuredBlocks('fixture',()=>[f],missing),/missing/)
  assert.throws(()=>measuredBlocks('fixture',()=>[tmp],()=>{throw Object.assign(Error('denied'),{code:'EPERM'})}),/denied/)
  assert.throws(()=>measuredBlocks('fixture',()=>[f],()=>({isFile:()=>false,size:1})))
})

test('unavailable source gate cannot silently skip a training map or use an occupied substitute',()=>{
  const ids=Array.from({length:48},(_,i)=>'train-'+i),sequence=Array.from({length:24},()=>ids).flat()
  const records=ids.flatMap(sid=>Array.from({length:26},(_,j)=>({sid,epoch:j+1,key:j+1,role:'rock',valid:5,support:4,intersection:1})))
  const invalid=records.find(x=>x.sid===sequence[169]&&x.epoch===4)
  invalid.valid=0
  invalid.intersection=0
  const plan=executableWindows(records,sequence)
  assert.equal(plan.length,1152)
  assert.deepEqual(plan.map(x=>x.sample),sequence)
  assert.deepEqual(plan.filter(x=>x.focus!==null).map(x=>x.pair),[170])
  assert.deepEqual(windowSpan(cfg,plan,168,24),{size:1,focus:null})
  assert.deepEqual(windowSpan(cfg,plan,169,24),{size:1,focus:25})
  assert.equal(windowSpan(cfg,plan,170,24).size,12)
  assert.throws(()=>executableWindows(records.filter(r=>r.epoch<=24),sequence))
  assert.throws(()=>windowSpan(cfg,plan,1152,24))
  records[1].support=0
  assert.throws(()=>executableWindows(records,sequence))
})
test('one dedicated window does not force all future pairs into single-job storage forecasts',()=>{
  const a=allowance(cfg,[],'formal',1,0,t,4*GiB,112)
  assert(a.capacity<10*GiB)
  assert.equal(a.reserve.updates,1)
  assert.throws(()=>allowance(cfg,[],'formal',1,0,t,4*GiB,47))
})

test('V31 receives OS time after a forward system correction with the same four-second acquisition guard',async()=>{
  const {checkNativeClock,nativeStage0CardStream}=await import('../lib/native-stage0-formal-service.mjs')
  const {acquisitionWall}=await import('../lib/native-stage0-joint-v31.mjs')
  const osTime=acquisitionWall()
  assert(Number.isSafeInteger(osTime)&&Math.abs(osTime-Date.now())<4000)
  const key='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
  const record='2027/01/01 03:39:33.756, '+key+', 8151, 2139, 5773, 34.46\n'
  const captured=Date.parse('2027-01-01T03:39:29.870')
  const make=(delta)=>{
    let tick=captured
    const s=nativeStage0CardStream({totalMiB:8151},()=>tick,null,()=>0)
    tick=checkNativeClock(captured+delta,captured+delta-3381).osMs
    s.accept(Buffer.from(record))
    s.finish()
    return s.check()
  }
  assert.equal(make(3910).usedMiB,2139)
  assert.throws(()=>make(4049))
  assert.throws(()=>make(668))
  assert.throws(()=>checkNativeClock(4000,0))
})
