// Day-30 transfer is a read of the existing Store, registry and lifecycle. Keep
// the v5 handoff reader byte-for-byte intact: it authenticates the saved memory.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {setTimeout as wait} from 'node:timers/promises'
import {BASELINE_IDENTITY, baselineSha256} from './natural-world-baseline-proof.mjs'
import {createEvolutionInputReader, EVOLUTION_STORE} from './natural-world-evolution-input.mjs'
import {openScheduledWeatherHandoff} from './world-weather-memory-checkpoint.mjs'
import {bindWeatherHistory, serveWeatherWindow} from './world-weather-successor-service.mjs'
import {WEATHER_EPOCH, WEATHER_NEXT_VERSION} from './world-weather-scheduled-history.mjs'
import {runtime as loadRuntime, safe} from './world-initialized-evolution.mjs'
import {loadTrustedReleaseRegistry, weatherReleaseProfile} from './ai-painter-capability-scope-admission.mjs'
import {loadAndValidateReleasedCapabilityBinding, TRUSTED_RELEASE_REGISTRY_PATH} from './ai-painter-autonomous-package-decision-core-v3.mjs'

const version = 'sakaerat-weather-300-continuation-v6'
const directory = '.runtime/ai-painter/capability-lifecycle/' + version + '/'
const cpuRef = {
  path:'data/ai-painter/system-governance/sakaerat-weather-continuation-cpu-v6.json',
  sha256:'b523206a940445f682ec2eca7631287d7ceb1dcc80e93fd103e25eced9f3e107'
}
const rejection = {
  path:directory + 'evidence/004-rejected.json',
  sha256:'6263f944c4757ccee8a76781b96c7e365836987817435011f08ec2ac011f7e44'
}

// The 84 parent-seeded tail comparisons and the 12 one-step forecasts have
// different baselines. Neither strict comparison can compensate for the other.
export function checkWeatherContinuationScores(score, normalizer) {
  const {std, fittedOnHoldout} = normalizer
  assert.equal(fittedOnHoldout, false)
  assert(std.length === 4 && std.every(value => Number.isFinite(value) && value > 0))
  assert.deepEqual([new Set(score.origins).size, score.origins.length, score.targets, score.mixedTailDays], [12,12,444,84])
  function metric(row, days) {
    assert.equal(row.days, days)
    assert(row.mae.length === 4 && row.mae.every(x => Number.isFinite(x) && x >= 0))
    const normalized = row.mae.reduce((sum, x, i) => sum + x / std[i], 0) / 4
    assert(Number.isFinite(normalized) && Math.abs(row.meanNormalizedMae - normalized) <= 1e-14)
    return normalized
  }
  const full = {}, observations = {}
  for (const [key, days] of Object.entries({one:12,h7:84,h30:360,h37:444,tail31to37:84})) {
    const {candidate300, constantLastDay, parent153} = score.full.totals[key]
    const candidate = metric(candidate300, days)
    const persistence = metric(constantLastDay, days)
    const parent = metric(parent153, days)
    full[key+'NormalizedMaeBelowPersistence'] = candidate < persistence
    if (key === 'one') full.oneNormalizedMaeBelowParent = candidate < parent
    if (key !== 'one' && key !== 'h7') full[key+'RhMaeBelowParent'] = candidate300.mae[1] < parent153.mae[1]
    observations[key] = {days, candidate, parent, persistence}
  }
  const {parentSeededCandidate300, originalParent153, persistParentDay30} = score.tail.total
  const candidate = metric(parentSeededCandidate300, 84)
  const parent = metric(originalParent153, 84)
  const persistence = metric(persistParentDay30, 84)
  const mixed = {
    overallBeatsDay30Persistence:candidate < persistence,
    overallBeatsOriginalParent:candidate < parent,
    rhStrictlyBeatsOriginalParent:parentSeededCandidate300.mae[1] < originalParent153.mae[1]
  }
  const failureCodes = Object.entries({...full, ...mixed}).filter(([,pass]) => !pass).map(([code]) => code)
  return {full, mixed, failureCodes, firstDay:observations.one, mixedTail:{days:84,candidate,parent,persistence}}
}

function readHistoricalDecision(read, handoff) {
  const json = ref => {
    const bytes = read(ref.path, 512 * 1024)
    assert.equal(baselineSha256(bytes), ref.sha256, 'historical weather evidence changed')
    if (ref.bytes !== undefined) assert.equal(bytes.length, ref.bytes)
    return JSON.parse(bytes)
  }
  const cpu = json(cpuRef), model = json(cpu.model)
  assert.deepEqual([cpu.capabilityVersion, cpu.identity, cpu.originalCutoffUtc, cpu.firstDay, cpu.lastDay,
    cpu.historyDays, cpu.stepSeconds, cpu.purpose, cpu.compute.productionWrites],
    [version, handoff.identity, handoff.originalCutoffUtc, 31, 37, 7, 86400, 'cpu_qualification', 0])
  const state = JSON.parse(read(directory+'state.json', 65536))
  assert.deepEqual(state, JSON.parse(read(directory+'phase-terminal.json', 65536)))
  const last = JSON.parse(read(directory+'event-ledger.jsonl', 65536).toString().trim().split('\n').at(-1))
  assert.deepEqual([state.capabilityVersion, state.state, state.sequence, state.releaseIdentity,
    directory+state.latestEvidence.path, state.latestEvidence.sha256], [version,'rejected',4,null,rejection.path,rejection.sha256])
  assert.deepEqual([last.capabilityVersion, last.sequence, last.state, last.evidenceSha256],
    [version,state.sequence,state.state,state.latestEvidence.sha256])
  const terminal = json(rejection)
  assert.deepEqual([terminal.capabilityVersion, terminal.targetState, terminal.status, terminal.recordedAtUtc],
    [version, state.state, 'failed', state.updatedAtUtc])
  const find = name => {
    const refs = terminal.bindings.filter(ref => ref.path.endsWith('/fresh-period/'+name))
    assert.equal(refs.length, 1)
    return refs[0]
  }
  const scoreRef = find('score.json'), planRef = find('independent-plan.json'), reviewRef = find('independent-readback.json')
  const report = json(reviewRef), score = json(scoreRef), plan = json(planRef)
  assert.deepEqual([report.score.sha256,report.preregistration.sha256,report.formalStore.sha256],
    [scoreRef.sha256,planRef.sha256,handoff.predecessor.finalCommit.fileSha256])
  assert.deepEqual(plan.metricDefinition.normalizer, model.normalizer)
  assert.deepEqual([score.formalWrites,score.trainingUpdates,score.publicationGranted,plan.releaseEligibleFromThisStudy], [0,0,false,false])
  const {full,mixed,failureCodes,firstDay,mixedTail} = checkWeatherContinuationScores(score, model.normalizer)
  assert.deepEqual({full,mixed}, terminal.gates)
  assert.deepEqual([score.full.gates, score.tail.gates, report.fullGates, report.mixedGates], [full,mixed,full,mixed])
  assert.deepEqual([score.passed,report.passed,report.failures,terminal.failureCodes], [false,false,failureCodes,failureCodes])
  assert(failureCodes.length > 0)
  return {capabilityVersion:version, status:state.state, recordedAtUtc:state.updatedAtUtc, failureCodes,
    firstDay, mixedTail, evidence:rejection, independentReadback:reviewRef, productionWrites:cpu.compute.productionWrites}
}

// Seven values are not seven contiguous events when maintenance occupies the
// next cursor without advancing the tick. Summary qualification is distinct
// from the mere existence of the saved seven-day artifact.
export function checkWeatherHistoryCapacity(policy, memory, memoryBytes) {
  const p = policy.historyPolicy
  assert.equal(p.selectorId,'seven-completed-daily-rows')
  assert.equal(memory.rows.length,7)
  assert(memory.rows.every((row,i)=>row.tick===memory.current.tick-6+i),'noncontiguous weather history')
  assert.equal(new Set(memory.rows.map(row=>row.eventSha256)).size,7,'duplicate weather event')
  assert.equal(memory.rows.at(-1).eventSha256,memory.finalWeatherEventSha256)
  assert(Number.isSafeInteger(p.maxBytes)&&p.maxBytes>0,'invalid history byte limit')
  const events = memory.rows.length + Number(memory.current.eventSha256 !== memory.rows.at(-1).eventSha256)
  if (p.summaryMode === 'registered_summary') {
    assert(memory.summarizerRef&&memory.sourceValidationRef,'missing registered memory provenance')
    assert.deepEqual(p.summarizerRef,memory.summarizerRef)
    assert.deepEqual(p.sourceValidationRef,memory.sourceValidationRef)
    assert(Number.isSafeInteger(memoryBytes) && memoryBytes > 0 && memoryBytes <= p.maxBytes, 'summary byte budget')
    return {mode:p.summaryMode,events,memoryBytes}
  }
  assert.equal(p.summaryMode,'none')
  assert(Number.isSafeInteger(p.maxEvents) && p.maxEvents >= events,'full event budget cannot cover the weather window')
  return {mode:p.summaryMode,events}
}

// Only consider a post-v5 weather profile recomputed by the existing release
// authority. The road correction shares the scope but has no model starts.
function lookupWeatherSuccessor(root, handoff, savedInput, read, activate=false) {
  const {successor, predecessor, current} = handoff
  const profiles = successor.inspected.map(item => weatherReleaseProfile(item.id)).filter(Boolean)
  if (!profiles.length) return {status:'no_registered_weather_successor', eligible:false}
  if (profiles.length !== 1) return {status:'ambiguous_weather_successor', eligible:false}
  const profile = profiles[0]
  const verified = loadAndValidateReleasedCapabilityBinding({projectRoot:root, capabilityReleasePath:profile.releasePath,
    trustedReleaseRegistryPath:TRUSTED_RELEASE_REGISTRY_PATH, requiredCapabilityScope:'world_evolution'})
  assert.equal(verified.verificationStatus, 'verified_from_machine_adjudication_and_trusted_registry')
  const release = verified.release, roles = verified.verifiedBindings
  assert.equal(release.capabilityReleaseIdentity, profile.version)
  assert.equal(release.modelCapabilityVersion, profile.version)
  assert.equal(verified.capabilityReleaseSha256, successor.inspected.find(x => x.id === profile.version).releaseSha256)
  assert(![version, successor.verifiedPredecessor].includes(profile.version), 'expired or rejected weather identity')
  const bound = ref => {
    const bytes = read(ref.path, 1024 * 1024)
    assert.equal(baselineSha256(bytes),ref.sha256)
    return JSON.parse(bytes)
  }
  const runtime = bound(roles.runtimeInterfaceContract), policy = bound(roles.reviewContract)
  assert.equal(roles.reviewContract.path,profile.policyPath)
  assert.deepEqual([runtime.version, runtime.requiredCapabilityScope, runtime.identity, runtime.originalCutoffUtc,
    runtime.firstDay, runtime.lastDay, runtime.historyDays, runtime.stepSeconds],
    [profile.version,'world_evolution',handoff.identity,handoff.originalCutoffUtc,31,37,7,86400])
  assert.deepEqual([policy.identity, policy.scopeId, policy.resourceContractRef.sha256, policy.inputSchemaRef.sha256,
    policy.modelRef.sha256], [handoff.identity,'world_evolution',roles.runtimeInterfaceContract.sha256,
    roles.conditionContract.sha256,roles.modelArtifact.sha256])
  assert.deepEqual([runtime.lifetime,runtime.prior,runtime.anchor,runtime.anchorEventSha256],
    [predecessor.lifetime,handoff.evidence.ledger,handoff.evidence.store,current.eventSha256])
  assert.equal(savedInput.status, 'verified')
  assert.deepEqual(runtime.initialMemory, savedInput.historyInputRef)
  const data = read(runtime.initialMemory.id,65536)
  assert.equal(baselineSha256(data),runtime.initialMemory.sha256)
  checkWeatherHistoryCapacity(policy,JSON.parse(data).memory,data.length)
  assert.equal(runtime.clock.stepSeconds, runtime.stepSeconds)
  assert.equal(runtime.clock.modelHorizonSeconds, runtime.stepSeconds)
  assert(Number.isFinite(runtime.workerLimits.heartbeatSeconds) && runtime.workerLimits.heartbeatSeconds > 0)
  assert.deepEqual([policy.timePolicy, runtime.clock.simulationEpochUtc,runtime.clock.downtimeMode], [runtime.clock,handoff.originalCutoffUtc,'freeze'])
  assert.deepEqual([runtime.maximumConcurrentWorkers, runtime.automaticModelRetries, runtime.workerLimits.gpu,
    runtime.workerLimits.trainingUpdates, runtime.workerLimits.cpuThreadsMaximum], [1,0,false,0,2])
  assert(Number.isSafeInteger(runtime.maximumNewSteps) && runtime.maximumNewSteps > 0 && runtime.maximumNewSteps <= 7)
  assert.equal(runtime.formalWritesMaximum, runtime.maximumNewSteps)
  // The only possible execution adapter is the locally installed domain
  // implementation already selected by the common release reader. No path
  // supplied by a worker, runtime manifest, web client or release JSON is run.
  const domain = createRequire(import.meta.url)(profile.module)
  if (typeof domain.openWeatherContinuationLease !== 'function') return {status:'unsupported_service_consumer',eligible:false}
  if (activate) return {eligible:true,profile,domain,runtime,policy,release:{path:profile.releasePath,sha256:verified.capabilityReleaseSha256}}
  return {status:'verified_successor_binding',eligible:true, version:profile.version,
    releaseSha256:verified.capabilityReleaseSha256, runtimeSha256:roles.runtimeInterfaceContract.sha256,
    modelSha256:roles.modelArtifact.sha256, maximumSteps:runtime.maximumNewSteps}
}

export async function inspectWorldWeatherSuccessor(...args) {
  assert.equal(args.length, 0, 'only the registered natural world may be inspected')
  const root = process.cwd()
  const {handoff, inspectSavedInput} = await openScheduledWeatherHandoff()
  const reader = createEvolutionInputReader(root)
  const qualification = readHistoricalDecision(reader.read, handoff)
  const savedInput = await inspectSavedInput()
  const bytes = reader.read(EVOLUTION_STORE)
  const parent = {record:JSON.parse(bytes),status:'found',fileSha256:baselineSha256(bytes)}
  const input = bindWeatherHistory(parent,handoff.hypotheticalWindow.firstInput.history)
  assert.deepEqual([input.before.fileSha256,input.head.eventSha256,input.historyValueSha256,input.interval],
    [handoff.current.fileSha256,handoff.current.eventSha256,handoff.current.historyValueSha256,handoff.hypotheticalWindow.firstInput.interval])
  const transfer = {before:input.before, head:input.head, interval:input.interval,
    randomBeforeSha256:input.randomBeforeSha256, historyValueSha256:input.historyValueSha256}
  // Project the exact required history contract even when no successor has
  // been enrolled. This descriptor grants neither execution nor extra events.
  const rawMemory=reader.read(savedInput.historyInputRef.id,65536)
  assert.equal(baselineSha256(rawMemory),savedInput.historyInputRef.sha256)
  const {memory}=JSON.parse(rawMemory)
  assert.equal(memory.historyValueSha256,transfer.historyValueSha256)
  assert.equal(memory.current.eventSha256,transfer.head.eventSha256)
  const historyPolicy={selectorId:'seven-completed-daily-rows',summaryMode:'registered_summary',
    maxBytes:savedInput.maxHistoryBytes,summarizerRef:memory.summarizerRef,sourceValidationRef:memory.sourceValidationRef}
  const historyRequirement={...checkWeatherHistoryCapacity({historyPolicy},memory,rawMemory.length),
    historyPolicy,initialMemory:savedInput.historyInputRef}
  const binding = lookupWeatherSuccessor(root, handoff, savedInput, reader.read)
  const recheck = createEvolutionInputReader(root)
  for (const ref of [...reader.coverage().refs, handoff.evidence.store, handoff.evidence.registry, handoff.evidence.ledger]) {
    assert.equal(baselineSha256(recheck.read(ref.path, ref.bytes)), ref.sha256, 'weather transfer changed during inspection')
  }
  return {...handoff, successor:{...handoff.successor, qualification, binding, historyRequirement,
    eligible:binding.eligible, status:binding.eligible ? binding.status : handoff.successor.status}, savedInput, transfer}
}

// After day 31 the mutable Store can no longer be passed to the (deliberately
// terminal-only) v5 inspector. Resume from the exact archived day-30 transfer,
// never from a future file labelled 'latest', and retain the original lifetime.
const base = '.runtime/ai-painter/world-weather-service/' + BASELINE_IDENTITY.worldId
const memorySha = '857c50055d8d2df32d6f5b52221eccfa177c5d82a503fe1418fb70ba28c8c84b'
const predecessorLedger = {
  path:base + '/accounting/accounting.sqlite',
  sha256:'f4644abd64a3c106763f00c93f6ad3902b7ad34edb0cfe9a22e95e92ac3057a7',
  bytes:40960
}

function enrolledBinding(root) {
  const {read} = createEvolutionInputReader(root)
  const registry = loadTrustedReleaseRegistry(root,TRUSTED_RELEASE_REGISTRY_PATH)
  const rows = registry.value.releaseRecords.filter(r => r.capabilityScope === 'world_evolution')
  const v5 = rows.filter(r => r.capabilityReleaseIdentity === WEATHER_NEXT_VERSION)
  assert.equal(v5.length,1)
  assert.equal(v5[0].status,'released_trusted')
  const inspected = rows.filter(r => r.registryRevision > v5[0].registryRevision)
    .map(r => ({id:r.capabilityReleaseIdentity,releaseSha256:r.releaseSha256}))
  const ref = {id:base+'/weather-memory-'+memorySha+'.json',version:'weather-memory-v1',sha256:memorySha}
  const data = read(ref.id,65536)
  assert.equal(baselineSha256(data),memorySha)
  const {memory} = JSON.parse(data)
  assert.deepEqual(memory.identity,BASELINE_IDENTITY)
  assert.equal(v5[0].releaseSha256,memory.rows.at(-1).capability.sha256)
  assert.equal(baselineSha256(read(predecessorLedger.path,predecessorLedger.bytes)),predecessorLedger.sha256)
  const predecessor = {lifetime:'43b886d10cba2179b07a5e1a54ade3926a0d0ebfec9908301a53ee7614e690f4'}
  const successor = {verifiedPredecessor:WEATHER_NEXT_VERSION, inspected}
  const evidence = {ledger:predecessorLedger,store:memory.current.store}
  const handoff = {identity:memory.identity,originalCutoffUtc:WEATHER_EPOCH,current:memory.current,successor,predecessor,evidence}
  const binding = lookupWeatherSuccessor(root,handoff,{status:'verified',historyInputRef:ref},read,true)
  return {...binding,registrySha256:registry.sha256,memory}
}

// A controller operation only. Unlike inspection, it can request a lease but
// cannot accept a replacement Store, command, release, model or caller flag.
export async function serveWorldWeatherSuccessor(...args) {
  assert.equal(args.length,0,'server chooses the registered world')
  const root = process.cwd()
  const binding = enrolledBinding(root)
  if (!binding.eligible) return {status:binding.status,productionAdmitted:false,modelStarts:0,worldWrites:0}
  const {runtime,policy,domain,release,memory} = binding
  const api = await loadRuntime()
  api.policy.validateWorldEvolutionPolicy(policy, BASELINE_IDENTITY)
  const store = api.store.createProductionWorldRuntimeStore(safe('data/world-runtime'))
  const verify = () => {
    const latest = enrolledBinding(root)
    assert.equal(latest.eligible,true,'weather authority expired')
    assert.deepEqual([latest.registrySha256,latest.runtime,latest.release],[binding.registrySha256,runtime,release])
  }
  // Enrollment and resume use the domain's finite, persistent single-writer
  // lease. No v5 account is reopened, and the private v6 CPU proof is never run.
  const lease = await domain.openWeatherContinuationLease({root,release,runtime,memory})
  try {
    verify()
    return await serveWeatherWindow({
      api,store,policy,release,memory,limits:runtime.workerLimits,contract:runtime,
      now:() => performance.now(), wait:ms => wait(Math.min(ms, runtime.workerLimits.heartbeatSeconds * 1000)),
      async readBoundState() {
        const state = await lease.readBoundState()
        if (state.parent.record.tick === memory.current.tick) {
          assert.equal(state.parent.fileSha256,memory.current.store.sha256)
          if (!state.pending) {
            const enrolled = await inspectWorldWeatherSuccessor()
            assert.equal(enrolled.successor.binding.releaseSha256,release.sha256)
          }
        }
        return state
      },
      async recheck(slot) {
        await lease.recheck(slot)
        if (slot) verify()
      },
      reserveOnce(input) { verify(); return lease.reserveOnce(input) },
      runSupervised(slot,input) { verify(); return lease.runSupervised(slot,input) },
      verifyIntent:slot => lease.verifyIntent(slot),
      settleOnce:(slot,receipt) => lease.settleOnce(slot,receipt)
    })
  } finally { await lease.close() }
}
