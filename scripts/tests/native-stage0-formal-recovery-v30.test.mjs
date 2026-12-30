import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {generateKeyPairSync,sign} from 'node:crypto'
import {verifyClosedEntry,recoveryBudget,verifySignature,recoveryContract} from '../lib/native-stage0-formal-recovery-v30.mjs'
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const cfg=read(recoveryContract)
const root=cfg.oldTerminal.path.slice(0,-'terminal.json'.length)
function evidence(){
  const second=root+'segments/02/'
  const owner=read(second+'ownership.json')
  const cleanup=read('.runtime/ai-painter/owned-worker-guards/'+owner.receipt.guard.identity+'-native/cleanup-observation.json')
  const worker=read(second+'worker-failure.json')
  return {terminal:read(root+'terminal.json'),owner,worker,cleanup,ticket:read(second+'ticket.json'),
    ticketRef:worker.ticket,inventory:fs.readdirSync(second)}
}
test('entry is an observed pre-update failure only after full owner cleanup',()=>{
  const original=evidence()
  assert.equal(verifyClosedEntry(original).D,0)
  for(const corrupt of [x=>x.inventory.push('pairs.jsonl'),x=>x.cleanup.activeProcessesAfterCleanup++,
    x=>x.owner.receipt.guardReleaseConfirmed=false,x=>delete x.worker.entryResources,
    x=>x.ticket.startPair=0,x=>x.worker.pid++,x=>x.terminal.sealedPairs=48]){
    const x=structuredClone(original)
    corrupt(x)
    assert.throws(()=>verifyClosedEntry(x))
  }
})
test('retained history, previous wall and continuation cannot be spent a second time',()=>{
  const basis={originalMs:659802,oldBytes:30460557,firstJobMs:592927,checkpointBytes:30107293,settled:verifyClosedEntry(evidence())}
  const initial=recoveryBudget(basis)
  assert.equal(initial.execution.remainingD,1128)
  assert.equal(initial.execution.workerJobs,48)
  assert.equal(initial.execution.usableMs,31740198)
  assert.equal(initial.storage.totalBytes,30460557+128*1024**2)
  const next=recoveryBudget({...basis,done:48,chargedMs:600000})
  assert.equal(next.execution.remainingG,1104)
  assert.equal(next.execution.usableMs,31140198)
  assert.equal(next.execution.workerJobs,47)
  assert.throws(()=>recoveryBudget({...basis,done:45}))
  assert.throws(()=>recoveryBudget({...basis,chargedMs:31740198}))
  assert.throws(()=>recoveryBudget({...basis,settled:{...basis.settled,G:1}}))
})
test('a changed execution identity or budget invalidates a machine signature',()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const body={domain:cfg.domain,policy:cfg.policy,execution:'fixture',remaining:1128}
  const e={body,signature:sign(null,Buffer.from(JSON.stringify(body)),privateKey).toString('base64')}
  assert.deepEqual(verifySignature(e,publicKey),body)
  for(const update of [{remaining:1152},{execution:'another'},{domain:'qualification'}]){
    assert.throws(()=>verifySignature({...e,body:{...body,...update}},publicKey))
  }
})
