// Replay missing logical frames only after the training service has sealed 1152.
// The observer enforces one idle CPU, no CUDA and its own Job limits.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import {setTimeout as delay} from 'node:timers/promises'
import {exclusive,inheritance,bound,ref,now} from './lib/native-stage0-order-v32.mjs'
import {measuredBlocks} from './lib/native-stage0-joint-v31.mjs'
import {observations,observeOne} from './lib/native-stage0-joint-observation-v31.mjs'

const MiB=2**20,GiB=2**30
const entry=ref('scripts/run-native-stage0-v32-replay-painting.mjs')
const reader=inheritance(),root=reader.cfg.root
const stop=()=>assert(!fs.existsSync(root+'/cancel'),'controlled stop')
const check=(o,r)=>{bound(r);return o.read(r.path)}

async function replay(o){
  stop()
  bound(entry)
  const final=ref(root+'/final.json'),summary=check(o,final)
  assert(summary.trainingComplete&&summary.step===1152&&!summary.stageAdvance&&!summary.publish)
  assert.equal(summary.order,o.anchor.sha256)
  const program=summary.program,body=check(o,program)
  assert.deepEqual(body.handover,o.handover)
  assert.deepEqual(body.amendment,o.amendment)
  assert.equal(body.order,o.anchor.sha256)
  assert.equal(body.limits.observationCores,1)
  for(const f of body.files)bound(f)
  const core=process.execPath
  assert(core===body.node.path&&refExecutable(core)===body.node.sha256)
  const admission=ref(root+'/versions/'+program.sha256+'-formal.json')
  const grant=check(o,admission)
  assert.deepEqual(grant.program,program)
  assert(grant.trainingGranted&&grant.maximumPairs===1152&&!grant.publish&&!grant.advance)
  const review=check(o,summary.review)
  assert.deepEqual(review.commit,summary.parent)
  const ledger=fs.readdirSync(root+'/jobs').map(id=>{
    const dir=root+'/jobs/'+id
    const e=o.read(dir+'/terminal.json')
    assert(e.cleanup&&e.id===id&&Number.isFinite(e.cpu)&&e.cpu>=0)
    assert.deepEqual(e.ticket,ref(dir+'/ticket.json'))
    return e
  }).sort((a,b)=>a.issued-b.issued)
  let cursor=0,parent=null
  const nodes=[]
  for(const e of ledger){
    if(!e.ok||!['initial','formal'].includes(e.phase))continue
    assert.equal(e.start,cursor)
    assert.deepEqual(e.program,program)
    const c=check(o,e.commit)
    assert.deepEqual(c.parent,parent)
    assert(c.kind==='formal'&&c.cleanup&&c.step===e.end&&c.step<=1152)
    assert.deepEqual(c.program,program)
    assert.deepEqual(check(o,e.ticket).admission,admission)
    parent=e.commit
    cursor=e.end
    if(!cursor||cursor%24)continue
    const seal=ref(root+'/versions/'+program.sha256+'-checkpoint-'+cursor+'.json')
    const n=check(o,seal)
    assert.equal(n.step,(nodes.length+1)*24)
    assert.deepEqual(n.parent,parent)
    nodes.push({step:cursor,parent,seal,state:c.state})
  }
  assert.equal(nodes.length,48)
  assert.deepEqual(parent,summary.parent)
  const {coreSeconds,capacity,until}=ledger.at(-1)
  assert(capacity<=body.limits.maximumMiB*MiB)
  const registered=root+'/versions/'+program.sha256+'-painting-replay-v1.json'
  const audit={schema:'signed-v32-observation-replay-1',entry,program,final,admission,handover:o.handover,
    nodes,coreSeconds,capacity,until,updates:0,gpu:false}
  if(!fs.existsSync(registered))o.publish(registered,audit)
  assert.deepEqual(inheritance().read(registered),audit)
  const authority=ref(registered)
  let used=measuredBlocks(root)
  const deadline=()=>assert(now()+300000<until,'observation budget expired')
  const cpu=body.baseline.cpu+ledger.reduce((s,e)=>s+e.cpu,0)
  for(const node of nodes){
    for(;;){
      stop()
      const previous=observations(o)
      for(const {t,e} of previous){
        assert(e?.cleanup&&e.ticket.sha256===ref(t.dir+'/ticket.json').sha256&&e.cpu>=0&&e.cpu<=120)
        assert.deepEqual(t.program,program)
        assert.deepEqual(t.handover,o.handover)
        assert.deepEqual(t.parent,nodes[t.start/24-1].parent)
        assert(!t.gpu&&!t.pairs&&t.cores===1)
      }
      const attempts=previous.filter(x=>x.t.start===node.step)
      if(attempts.some(x=>x.e.ok))break
      assert(attempts.every(x=>x.e.process?.code===76),'unresolved observer failure')
      const charged=previous.reduce((s,x)=>s+x.e.cpu,0)
      assert(previous.length<72&&charged+120<=7200)
      assert(cpu+charged+120<=coreSeconds&&used+64*MiB<=capacity)
      deadline()
      const disk=fs.statfsSync(root),free=disk.bavail*disk.bsize
      if(os.freemem()<17*GiB+896*MiB||free<2*GiB+384*MiB){
        await delay(15000)
        continue
      }
      for(const pin of [entry,authority,final,node.state,o.handover])bound(pin)
      const result=await observeOne(o,program,{...node,admission,correction:body.correction},
        {load:4*GiB,until,coreSeconds,capacity,committed:used,free,next:320*MiB,cpu:cpu+charged,authority})
      if(!result){
        assert(previous.length-new Set(previous.map(x=>x.t.start)).size<24,'replacement limit')
        await delay(15000)
        continue
      }
      used+=measuredBlocks(root+'/observation/'+result.id)
      console.log(JSON.stringify({at:new Date(),step:node.step,ok:result.ok,cpu:result.cpu,id:result.id}))
      if(!result.ok)await delay(15000)
    }
  }
  const completed=observations(o).filter(x=>x.e.ok)
  assert.equal(new Set(completed.map(x=>x.t.start)).size,48)
  const receipt={authority,final,frames:completed.sort((a,b)=>a.t.start-b.t.start).map(x=>ref(x.t.dir+'/terminal.json')),updates:0,gpu:false}
  const file=root+'/versions/'+program.sha256+'-painting-complete.json'
  if(!fs.existsSync(file))o.publish(file,receipt)
  assert.deepEqual(inheritance().read(file),receipt)
  console.log(JSON.stringify({complete:true,frames:completed.length}))
}

function refExecutable(file){
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}
assert(process.argv.length===2)
while(!fs.existsSync(root+'/final.json')){
  stop()
  await delay(30000)
}
for(;;){
  try{await exclusive(replay);break}
  catch(error){
    if(error.errcode!==5)throw error
    await delay(15000)
  }
}
