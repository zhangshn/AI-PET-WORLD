import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import {DatabaseSync} from 'node:sqlite'
import {applyReleasedRoadMaintenance} from '../apply-natural-world-road-maintenance.mjs'
import {qualifyRoadMaintenanceCandidate, readRoadReleaseRequest, verifyRoadReleaseStages} from '../lib/natural-world-road-release-qualification.mjs'
import {roadReleaseProfile, recomputeWorldEvolutionReleaseDomain, recomputeScopedWeatherReleaseDomain,
  assertNoScopedWeatherBindings, assertUnreservedWeatherVersion} from '../lib/ai-painter-autonomous-package-decision-core-v3.mjs'

const root=path.resolve(import.meta.dirname,'../..')
const profile=roadReleaseProfile
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')

test('road release binds the installed consumer and the exact reviewed native transaction',()=>{
  const domain=recomputeWorldEvolutionReleaseDomain(root,profile.version)
  const {request,parent}=readRoadReleaseRequest(root)
  const raw=fs.readFileSync(path.join(root,request.path)), action=JSON.parse(raw)
  assert.equal(hash(raw),request.sha256)
  assert.equal(action.expectedFileSha256,parent.sha256)
  assert.equal(action.event.eventKind,'maintenance')
  assert.equal(action.event.interval.durationSeconds,0)
  assert.equal(action.event.changes.length,6)
  for(const ref of [request, {path:'scripts/apply-natural-world-road-maintenance.mjs',sha256:domain.programLineage.executor}]) {
    assert.equal(hash(fs.readFileSync(path.join(root,ref.path))),ref.sha256)
    assert(domain.releaseEvidence.some(item=>item.path===ref.path && item.sha256===ref.sha256))
  }
  assert.equal(domain.bindings.reviewContract.path,profile.policyPath)
  assert.equal(domain.bindings.runtimeInterfaceContract.path,profile.budgetPath)
})

test('a road maintenance release cannot enter weather or general-purpose capability routes',()=>{
  assert.throws(()=>recomputeScopedWeatherReleaseDomain(root,profile.version),/unknown weather/)
  assert.throws(()=>recomputeWorldEvolutionReleaseDomain(root,profile.version,true),/unregistered historical/)
  assert.throws(()=>assertUnreservedWeatherVersion(profile.version),/fixed world_evolution/)
  for(const binding of [{identity:profile.version},{path:profile.policyPath},{path:profile.budgetPath}]) {
    assert.throws(()=>assertNoScopedWeatherBindings({reviewContract:binding}),/generic release/)
  }
})

test('stage verification requires the actual sequence and cannot accept an adjudication row alone',()=>{
  const db=new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE lifecycle_transitions(sequence INTEGER,from_state TEXT,to_state TEXT,evidence_sha256 TEXT,capability_version TEXT);')
    db.prepare('INSERT INTO lifecycle_transitions VALUES(?,?,?,?,?)').run(6,'independent_regression_completed',
      'machine_release_adjudicated','0'.repeat(64),profile.version)
    assert.throws(()=>verifyRoadReleaseStages(root,db),/incomplete road maintenance lifecycle/)
  } finally {db.close()}
})

test('qualification and application reject call-site results or replacement transactions before any write',async()=>{
  await assert.rejects(qualifyRoadMaintenanceCandidate({status:'passed'}),/accepts no external evidence/)
  await assert.rejects(applyReleasedRoadMaintenance({request:'another-transaction'}),/accepts no parameters/)
})
