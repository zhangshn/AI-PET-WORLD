// Deterministic, read-only rebuild of the independent five-phase credential.
// The fixed v30 policy and v3 receipt remain immutable. No issuer or worker here.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import {safe} from './world-initialized-evolution.mjs'

export const revision='v30-numeric-r4'
export const schema1699='ai-painter-native-stage0-qualification-v5'
export const key1699='.runtime/ai-painter/machine-keys/native-stage0-qualification-1699-r4'
export const scope1699='WORLD-BASELINE-001/PLAN-02-005/native-stage0-qualification-1699/'+revision
const evidence='.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v30-1699/'
const governance='data/ai-painter/system-governance/'
const py='ml/ai-painter/src/ai_painter/complete_world/'
const previous=governance+'ai-painter-native-stage0-qualification-v3.json'
const service='scripts/lib/native-stage0-formal-service.mjs'
const worker='ml/ai-painter/scripts/native_stage0_formal_worker.py'
const mutable=new Set([service,'scripts/lib/native-stage0-formal-review.mjs',py+'native_training_bounded_weight_vjp_v1.py',worker,py+'native_stage0_formal_contract.py',py+'native_stage0_formal_device.py'])
const adapters=[...mutable,'scripts/lib/ai-painter-owned-worker-v1.mjs',
  'scripts/lib/ai-painter-owned-worker-native-v1.mjs']
const additions=['scripts/lib/native-stage0-qualification-1699.mjs',py+'native_stage0_numeric_v30.py',
  'scripts/lib/native-stage0-formal-continuity.mjs','scripts/lib/native-stage0-formal-recovery-v30.mjs',
  'scripts/lib/native-stage0-numeric-v30.mjs']
const updated=new Set(['scripts/lib/native-stage0-qualification.mjs','scripts/lib/native-stage0-qualification-order.mjs',
  py+'native_stage0_qualification.py'])
const installed=new Map([
  ['src/server/local-backup/native-stage0-history.mjs','d91df9856b219edef51b382440e8499019037617e60f478017969f18218d1723'],
  ['scripts/lib/ai-painter-autonomous-package-decision-core-v3.mjs','37bb30f44e11574c5c1a3469d2a56252c98c075022170e9c6cebbd97304204a1']
])
const hash=b=>createHash('sha256').update(b).digest('hex')
function raw(path){
  const file=safe(path),s=fs.statSync(file)
  assert(s.isFile()&&s.nlink===1&&s.size>0&&s.size<=2**21,'invalid qualification source '+path)
  return fs.readFileSync(file)
}
function binding(path,data=raw(path)){
  return {path,sha256:hash(data),bytes:data.length}
}
function read(path,expected){
  const data=raw(path),ref=binding(path,data)
  if(typeof expected==='string')assert.equal(ref.sha256,expected,'changed qualification input '+path)
  else assert.deepEqual(ref,expected,'changed qualification input '+path)
  return [ref,JSON.parse(data)]
}

function readGuard(file,pin){
  const old=raw(evidence+'prior/'+file)
  assert.equal(hash(old),pin.sha256)
  const prior=old.toString()
  const updated=prior.replace('/^--v30-1689=', '/^--v30-16(?:89|99)=')
  assert.notEqual(updated,prior)
  return hash(Buffer.from(updated))
}
function authority(pack,policy){
  const [readback,r]=read(evidence+'owner-readback.json','ba14d53373c0d3e79fb1fdd2f0cbc460123d33bcf9f270c5696c562b2c8f86c2')
  const [owner,o]=read(evidence+'owner.json',r.owner)
  const [preserved,prior]=read(evidence+'preserved.json',r.preserved)
  const [ledger,l]=read(evidence+'resource-ledger-v1.json','6f0473eb7f20543bc948503236b1f26c27823e72e312b13825c95b21d4f0b6c1')
  assert.equal(o.taskId,pack.request.taskId)
  assert.equal(o.executionId,'owner-1699')
  assert.equal(o.runId,policy.runId)
  assert.equal(r.rowid,o.last.rowid+1)
  assert.deepEqual(o.approval,r.approval)
  assert.deepEqual(prior.last,o.last)
  assert.deepEqual(prior.anchor,o.anchor)
  assert.deepEqual(l.owner,owner)
  assert.deepEqual(l.readback,readback)
  assert.deepEqual(l.admission,r.approval.isolation)
  assert.deepEqual(l.original.priorTerminal,o.oldTerminal)
  const base=policy.service.realRunRoot+'/continuations/owner-1689/'
  const [oldTerminal,t]=read(base+'replacements/owner-1689-1-terminal.json',o.oldTerminal)
  assert(t.status==='failed_closed'&&t.sealedPairs===840&&t.unconfirmedSegment===36&&t.runId===policy.runId)
  assert.deepEqual(t.mostRecentSealedCheckpoint,o.anchor)
  const pins=new Map(prior.files.map(x=>[x.pin.path,x.pin]))
  const fault=base+'segments/36/pair-failure.json'
  const [failure,f]=read(fault,pins.get(fault))
  assert.deepEqual(f.completedInMemory,{D:845,G:844})
  assert.equal(f.officialSegmentCommitted,false)
  const revisionRoot=evidence.slice(0,-1)+'-r3/'
  const [nextBudget,b]=read(revisionRoot+'resource-ledger-v1.json','fa0728f5345a7310f5f9722f98889f4927555fedbc3336edbd29e0d914061e6f')
  assert.deepEqual(b.priorSpend.ledger,ledger)
  assert.deepEqual(b.owner,owner)
  const [r3Saved,h]=read(revisionRoot+'preserved.json','cfcf13eb2d09851001d1561d13c3863611387a8ec3438d7a0fa1b34edaf29eef')
  const [r2End,stop]=read(h.oldTerminal.path,b.priorSpend.terminal)
  const [r2Fault,fail]=read(h.failure.path,h.failure)
  assert.equal(stop.status,'failed_closed')
  assert.deepEqual(stop.lastSealed,h.segs.at(-1).committed)
  assert.deepEqual([stop.sealedPairs,stop.unconfirmedSegment,fail.completedInMemory],[1080,46,{D:1093,G:1092}])
  Object.assign(pack.source,{owner,readback,preserved,ledger,oldTerminal,failure,r3Saved,nextBudget,r2End,r2Fault})
  return pins
}

export function qualificationPin1699(pack){
  const frozen=structuredClone(pack)
  assert.equal(frozen.changes[0].before.path,service)
  delete frozen.changes[0].after
  return hash(JSON.stringify(frozen))
}

export function buildQualification1699(){
  const [,pack]=read(previous,'3ecb3b2d13ea02ceb38b4e32be7c0d71e89cf8fd65d3b79b8a9a563e5c916f78')
  const [,policy]=read(governance+'ai-painter-native-stage0-formal-training-v30.json',pack.base)
  const pins=authority(pack,policy)
  pack.schemaVersion=schema1699
  pack.numericRevision=revision
  pack.request.scope=scope1699
  pack.orderPath=key1699+'/work-order.json'
  const changes=new Map()
  for(const before of policy.programs){
    const after=binding(before.path)
    if(before.path==='scripts/lib/ai-painter-owned-worker-v1.mjs')assert.equal(readGuard(before.path,pins.get(before.path)),after.sha256)
    else if(!mutable.has(before.path))assert.deepEqual(after,pins.get(before.path),'unexpected deployment change '+before.path)
    if(after.sha256!==before.sha256)changes.set(before.path,{before,after})
  }
  assert.deepEqual(new Set(changes.keys()),new Set(adapters),'unapproved v30 adapter list')
  pack.changes=adapters.map(p=>changes.get(p))
  pack.dependencies=pack.dependencies.map(original=>{
    const current=binding(original.path)
    if(!updated.has(original.path))assert.equal(current.sha256,installed.get(original.path)??original.sha256,
      'unapproved dependency change '+original.path)
    return current
  })
  for(const path of additions)pack.dependencies.push(binding(path))
  assert.equal(new Set([...policy.programs,...pack.dependencies].map(x=>x.path)).size,
    policy.programs.length+pack.dependencies.length,'duplicate qualification program')
  return {pack,pin:qualificationPin1699(pack)}
}
