import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {test,before,after} from 'node:test'
import {verifyArchivedScheduledWeatherDomain,verifyScheduledWeatherReleaseDomain} from '../lib/world-weather-scheduled-qualification.mjs'
import {recomputeScopedWeatherReleaseDomain,loadAndValidateReleasedCapabilityBinding,TRUSTED_RELEASE_REGISTRY_PATH,
  FIRST_WEATHER_SCOPED_PATH,ROLLING_WEATHER_RELEASE_PATH,SCHEDULED_WEATHER_RELEASE_PATH,SCHEDULED_WEATHER_VERSION} from '../lib/ai-painter-autonomous-package-decision-core-v3.mjs'
import {publishMachineAdjudicatedCapability} from '../lib/ai-painter-machine-capability-release-orchestrator-v1.mjs'
import {createHistoricalWeatherFixture} from './helpers/weather-historical-fixture.mjs'

let history,root
before(()=>{history=createHistoricalWeatherFixture();root=history.root})
after(()=>{history?.dispose()})
const trial='.runtime/ai-painter/controller-repair-reviews/world-service-scheduled-runtime-210-20261103'
test('historical released v3 and v4 remain readable; v5 recomputes the standard five roles and only immutable publisher fields',()=>{
  for(const capabilityReleasePath of [FIRST_WEATHER_SCOPED_PATH,ROLLING_WEATHER_RELEASE_PATH]){
    const r=loadAndValidateReleasedCapabilityBinding({projectRoot:root,capabilityReleasePath,trustedReleaseRegistryPath:TRUSTED_RELEASE_REGISTRY_PATH,requiredCapabilityScope:'world_evolution'})
    assert.equal(r.verificationStatus,'verified_from_machine_adjudication_and_trusted_registry')
  }
  const d=recomputeScopedWeatherReleaseDomain(root,SCHEDULED_WEATHER_VERSION)
  assert.equal(d.bindings.modelArtifact.sha256,'36a5e5973228295f38392b50680868331caab7b1588e3fc10f54d2f084ce05c8')
  assert.equal(d.bindings.conditionContract.path,'scripts/lib/world-weather-scheduled-history.mjs')
  assert.equal(Object.keys(d.bindings).length,5)
  for(const ref of d.releaseEvidence)assert.deepEqual(Object.keys(ref).sort(),['path','sha256'])
})
test('v5 completed display reads only the sealed supervisor and cannot qualify a changed live worker',()=>{
  const fixture=createHistoricalWeatherFixture()
  try{
    const base=fixture.root
    const {supervisor}=JSON.parse(fs.readFileSync(path.join(base,'data/ai-painter/system-governance/sakaerat-first-weather-execution-budget-v1.json')))
    const deployed=path.join(base,supervisor.path)
    const archive=path.join(base,'.runtime/ai-painter/controller-repair-reviews/world-server-rolling-schedule-190-20261103/source-by-sha',supervisor.sha256+'.txt')
    const original=fs.readFileSync(deployed)
    fs.mkdirSync(path.dirname(archive),{recursive:true})
    fs.writeFileSync(archive,original,{flag:'wx'})
    const expected=verifyScheduledWeatherReleaseDomain(base)
    const other=Buffer.from(original)
    other[0]^=1
    fs.writeFileSync(deployed,other)
    assert.throws(()=>verifyScheduledWeatherReleaseDomain(base),/ai-painter-owned-worker-v1/)
    assert.deepEqual(verifyArchivedScheduledWeatherDomain(base),expected)
    fs.writeFileSync(deployed,original)
    fs.writeFileSync(archive,other)
    assert.throws(()=>verifyArchivedScheduledWeatherDomain(base),/source-by-sha/)
    fs.unlinkSync(archive)
    assert.throws(()=>verifyArchivedScheduledWeatherDomain(base),{code:'ENOENT'})
  }finally{fixture.dispose()}
})

test('v5 denies fabricated approvals, caller evidence, a generic scope or an unknown release identity',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'weather-v5-empty-'))
  try{
    const opts={root:tmp,requiredCapabilityScope:'world_evolution',expectedRegistryRevision:2},fixed={capabilityReleaseIdentity:SCHEDULED_WEATHER_VERSION}
    for(const extra of [{passed:true},{sourceSha256:'a'.repeat(64)},{bindings:{}},{releaseEvidence:[]}]){
      assert.throws(()=>publishMachineAdjudicatedCapability({...fixed,...extra},opts),/caller evidence rejected/)
    }
    assert.throws(()=>publishMachineAdjudicatedCapability(fixed,opts),/fixed weather policy is missing/)
    assert.throws(()=>publishMachineAdjudicatedCapability(fixed,{root:tmp}),/explicit world_evolution/)
    assert.throws(()=>loadAndValidateReleasedCapabilityBinding({projectRoot:tmp,capabilityReleasePath:SCHEDULED_WEATHER_RELEASE_PATH}),/requires explicit/)
    assert.throws(()=>publishMachineAdjudicatedCapability({capabilityReleaseIdentity:SCHEDULED_WEATHER_VERSION+'-copy'},{root:tmp}),/reserved weather identity/)
    assert.deepEqual(fs.readdirSync(tmp),[])
  }finally{fs.rmdirSync(tmp)}
})
test('a disposable independent copy rejects a substituted output, native cleanup, lease ledger or self-declared report',t=>{
  const mount=fs.realpathSync(path.join(root,'.runtime')),opened=new Set(),originalOpen=fs.openSync
  const watch=t.mock.method(fs,'openSync',function(file,...args){
    if(typeof file==='string'&&path.isAbsolute(file))opened.add(file)
    return originalOpen(file,...args)
  })
  try{verifyScheduledWeatherReleaseDomain(root)}finally{watch.mock.restore()}
  const copy=fs.mkdtempSync(path.join(os.tmpdir(),'weather-v5-check-'))
  try{
    for(const file of opened){
      const rel=file.startsWith(mount+path.sep)?path.join('.runtime',path.relative(mount,file)):path.relative(root,file)
      assert(!rel.startsWith('..')&&!path.isAbsolute(rel))
      const dst=path.join(copy,rel);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(file,dst)
    }
    assert.doesNotThrow(()=>verifyScheduledWeatherReleaseDomain(copy))
    const evidence=JSON.parse(fs.readFileSync(path.join(copy,trial,'qualification-evidence.json')))
    for(const ref of [evidence.steps[0].outputRef,evidence.steps[1].cleanupRef,{path:trial+'/qualification-evidence.json'}]){
      const p=path.join(copy,ref.path),raw=fs.readFileSync(p)
      fs.writeFileSync(p,JSON.stringify({status:'passed',sha256:'a'.repeat(64)}))
      try{assert.throws(()=>verifyScheduledWeatherReleaseDomain(copy),e=>e.message.includes(ref.path))}
      finally{fs.writeFileSync(p,raw)}
    }
    const db=new DatabaseSync(path.join(copy,trial,'qualification/accounting/accounting.sqlite'))
    try{db.exec("UPDATE slots SET status='reserved' WHERE target_tick=5")}finally{db.close()}
    assert.throws(()=>verifyScheduledWeatherReleaseDomain(copy),/reserved/)
  }finally{
    assert.equal(path.dirname(copy),fs.realpathSync(os.tmpdir()));assert.equal(fs.realpathSync(copy),copy)
    fs.rmSync(copy,{recursive:true})
  }
})

test('scheduled weather evidence stays readable after a short lock on a copied qualification ledger', async t => {
  const fixture = createHistoricalWeatherFixture()
  t.after(() => fixture.dispose())
  const ledger = path.join(fixture.root, trial, 'qualification/accounting/accounting.sqlite')
  const setup = new DatabaseSync(ledger)
  try {
    setup.exec('PRAGMA journal_mode=DELETE')
  } finally {
    setup.close()
  }

  const signal = new Int32Array(new SharedArrayBuffer(4))
  const worker = new Worker(`
    const { workerData } = require('node:worker_threads')
    const { DatabaseSync } = require('node:sqlite')
    const state = new Int32Array(workerData.signal)
    Atomics.wait(state, 0, 0, 10000)
    if (Atomics.load(state, 0) !== 1) throw Error('reader did not reach ledger')
    const db = new DatabaseSync(workerData.file)
    try {
      db.exec('BEGIN EXCLUSIVE')
      Atomics.store(state, 0, 2)
      Atomics.notify(state, 0)
      Atomics.wait(state, 0, 2, 200)
      db.exec('ROLLBACK')
    } finally {
      db.close()
    }
  `, { eval: true, workerData: { file: ledger, signal: signal.buffer } })
  const finished = once(worker, 'exit')
  const prepare = DatabaseSync.prototype.prepare
  let checked = false
  let status
  t.mock.method(DatabaseSync.prototype, 'prepare', function (sql, ...args) {
    if (!checked && sql === 'PRAGMA quick_check') {
      checked = true
      Atomics.store(signal, 0, 1)
      Atomics.notify(signal, 0)
      Atomics.wait(signal, 0, 1, 5000)
      assert.equal(Atomics.load(signal, 0), 2)
    }
    return prepare.call(this, sql, ...args)
  })
  try {
    status = verifyScheduledWeatherReleaseDomain(fixture.root)
  } finally {
    const [code] = await finished
    assert.equal(code, 0)
  }
  assert(checked)
  assert.equal(status.bindings.modelArtifact.sha256, '36a5e5973228295f38392b50680868331caab7b1588e3fc10f54d2f084ce05c8')
})
