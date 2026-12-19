import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {adjudicateBoundedDecision} from './lib/ai-painter-autonomous-package-decision-core-v3.mjs'
import {CURRENT_EXECUTION_REGISTRY_ROOT,CURRENT_EXECUTION_REGISTRY_PATH,readCurrentExecutionRegistry,
  advanceCurrentExecutionRegistry,recoverPreparedCurrentExecutionRegistryAdvance} from '../src/server/ai-painter-current-execution-registry.mjs'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {readLastSuccessfulStage4Qualification} from './lib/ai-painter-stage4-lifecycle-projection.mjs'
import {baselineDigest, baselineSha256} from './lib/natural-world-baseline-proof.mjs'
import {readRoadMaintenanceHead} from './lib/natural-world-current-head-baseline.mjs'
import {publishFileAtomic} from './lib/atomic-file-publication.mjs'
import {resolveWritableProjectPath} from './lib/ai-painter-autonomous-package-validation-v1.mjs'
import {createEvolutionInputReader,EVOLUTION_STORE} from './lib/natural-world-evolution-input.mjs'
import {compareWeatherDevelopmentScreen, verifyContinuationWeatherCpu} from './lib/world-weather-regression.mjs'
import {openScheduledWeatherHandoff} from './lib/world-weather-memory-checkpoint.mjs'

const originalReadback = {
  path:'.runtime/ai-painter/controller-repair-reviews/first-world-service-offline-214-20261103/verify-through-30.json',
  sha256:'2de08ee6146274a2e67ddb0bcc7a3572da5b6b858f1451d4356da94831f2e828',
}

// Only the first activation starts the supervised wall clock. Qualification or
// a later status read cannot establish an opening time for this deployment.
function readArchivedExecution(boundJson, handoff, end) {
  const first = {path:path.posix.join(path.posix.dirname(handoff.evidence.completed.path), 'activation-1.json'),
    sha256:'235d0829f32ba5f2a7c412c25624a319963b882b4cce38806a07ace055131f06'}
  let activation, session, budget, accounting
  try {
    const archive = boundJson(originalReadback, 128 * 1024)
    assert.deepEqual(archive.terminal, handoff.evidence.completed, 'completion differs from original service work record')
    activation = boundJson(first)
    session = boundJson(archive.sessions[0].ref)
    budget = boundJson(handoff.predecessor.budget)
    accounting = boundJson(handoff.evidence.accountingContract)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return {status:'unavailable', reason:'service_period_evidence_missing'}
  }

  assert.equal(activation.kind, 'initial_detach')
  assert.equal(activation.index, 1)
  assert.deepEqual(activation.budget, handoff.predecessor.budget)
  assert.deepEqual(activation.capability, handoff.predecessor.capability)
  assert.deepEqual(activation.before, session.startingWorld)
  assert.equal(activation.launcherPid, session.parent.launcherPid)
  const openedMs = Date.parse(activation.atUtc)
  const deadlineMs = openedMs + budget.maximumSupervisedWindowSeconds * 1000
  const completedMs = Date.parse(end.atUtc)
  assert(Date.parse(activation.launcherCreationUtc) <= openedMs && openedMs <= Date.parse(session.parent.serverCreationDateUtc),
    'service opening time differs from its original launch')
  assert(openedMs <= completedMs && completedMs <= deadlineMs, 'service completion outside original supervised period')

  const limits = budget.workerLimits
  assert.deepEqual(accounting.workerLimits, {cpuThreads:limits.cpuThreadsMaximum,
    maxCommitMiB:limits.maxCommittedMemoryMiB, maxWorkerSeconds:limits.workerSecondsMaximum}, 'accounting worker limits differ from release')
  assert.equal(accounting.batchSize, budget.batchSize)
  assert.equal(accounting.batchLeaseMs, budget.batchLeaseMs)
  assert.equal(accounting.maximumInflight, budget.maximumConcurrentWorkers)
  assert.equal(accounting.automaticModelRetries, budget.automaticModelRetries)
  assert.equal(accounting.maximumCumulativeWorkerSeconds, budget.maximumNewSteps * limits.workerSecondsMaximum)
  assert.equal(accounting.maximumCumulativeWorkerArtifactBytes, budget.maximumNewSteps * limits.artifactBytesMaximum)
  return {status:'verified', openedAtUtc:activation.atUtc, supervisedDeadlineUtc:new Date(deadlineMs).toISOString(),
    completedAtUtc:end.atUtc, workerLimits:accounting.workerLimits,
    maximumCumulativeWorkerSeconds:accounting.maximumCumulativeWorkerSeconds,
    maximumCumulativeWorkerArtifactBytes:accounting.maximumCumulativeWorkerArtifactBytes, firstActivation:first}
}

// Elapsed time covers the native owner's whole invocation. The worker reports
// peak committed memory from its Windows Job; the final sample is per worker.
function readArchivedWorkerUsage(boundJson, handoff) {
  try {
    const archive = boundJson(originalReadback, 128 * 1024)
    assert.deepEqual(archive.terminal, handoff.evidence.completed, 'worker archive belongs to another completion')
    const {workerLimits:limits} = boundJson(handoff.predecessor.budget)
    const [firstTick, lastTick] = handoff.predecessor.committedRange
    assert.equal(archive.sources.length, lastTick - firstTick + 1)
    let totalWorkerElapsedMs = 0, maximumWorkerElapsedMs = 0, maximumPeakCommittedBytes = 0
    for (const [i, row] of archive.sources.entries()) {
      assert.equal(row.tick, firstTick + i)
      const owner = boundJson(row.process), output = boundJson(row.output), cleanup = boundJson(row.cleanup)
      const {proof} = owner
      assert(owner.cleanupConfirmed && owner.guardReleaseConfirmed && owner.ownerClosed, 'incomplete worker ownership receipt')
      assert(proof.assignedBeforeResume && proof.killOnJobClose && proof.exitCode === 0 && proof.activeProcessesAfterCleanup === 0)
      assert.equal(owner.ownerIdentity.pid, proof.ownerPid)
      assert.equal(proof.rootPid, output.pid)
      assert.equal(cleanup.ownerPid, proof.ownerPid)
      assert.equal(cleanup.rootPid, output.pid)
      assert.equal(cleanup.bindingBase64, proof.bindingBase64)
      assert(cleanup.assignedBeforeResume && cleanup.activeProcessesAfterCleanup === 0)
      const {peakCommittedBytes, maxCommittedBytes, cpuAffinityCount, maxProcesses} = output.job
      assert.equal(cpuAffinityCount, limits.cpuThreadsMaximum)
      assert.equal(maxProcesses, 1)
      assert.equal(maxCommittedBytes, limits.maxCommittedMemoryMiB * 1048576)
      assert(Number.isSafeInteger(peakCommittedBytes) && peakCommittedBytes > 0 && peakCommittedBytes <= maxCommittedBytes)
      assert(Number.isSafeInteger(owner.elapsedMs) && owner.elapsedMs > 0 && owner.elapsedMs <= 1000 * limits.workerSecondsMaximum)
      totalWorkerElapsedMs += owner.elapsedMs
      maximumWorkerElapsedMs = Math.max(maximumWorkerElapsedMs, owner.elapsedMs)
      maximumPeakCommittedBytes = Math.max(maximumPeakCommittedBytes, peakCommittedBytes)
    }
    return {status:'verified', workers:archive.sources.length, firstTick, lastTick,
      totalWorkerElapsedMs, maximumWorkerElapsedMs, maximumPeakCommittedBytes}
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return {status:'unavailable', reason:'worker_usage_evidence_missing'}
  }
}

// This inspection is separate from service admission. Never invoke runReserved,
// the historical scorer, or a model here. Only fixed aggregate evidence is read.
const repairDirectory = '.runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/'
export const DECLINED_WEATHER_DELIVERY = Object.freeze({
  path:repairDirectory + 'WORLD-BASELINE-001-weather-stable-anomaly-20261214/delivery.json',
  sha256:'b9168343c18394d004c9606124738ed4c34fbb000af54a723332dd788f447e9e',
})
const developmentVerdict = {
  path:path.posix.join(path.posix.dirname(DECLINED_WEATHER_DELIVERY.path),'check-development/verdict.json'),
  sha256:'f30a8bf5192a0358ffb4a8fb9de3c103c419af0de1fd3427b3637902f9deddfc',
}
const diagnostic = {
  path:repairDirectory + 'weather-fault-boundary-kTlo4C/stationarity.log',
  sha256:'0a52db5187d33654a7efedd9432ba0f2961851b7576e2a9a510f9e678366af8f',
}
const algebra = {
  path:repairDirectory + 'weather-fault-boundary-kTlo4C/synthetic-kkt.log',
  sha256:'6cbada1914850cea40334478ccdb45ba090e24b7e460de73505f47b62e3a88ea',
}

// Recompute the comparative gates from the approved aggregates. Physical
// bounds and restart are measured by the original, separately bound scorer.
export function weatherDevelopmentFailures(summary, verdict, normalizer) {
  assert(Array.isArray(normalizer) && normalizer.length === 4)
  assert(normalizer.every(v => Number.isFinite(v) && v > 0))
  assert(Number.isSafeInteger(verdict.origins) && verdict.origins > 0)
  assert.equal(verdict.days,37 * verdict.origins)
  assert.equal(verdict.scoreExit,0)
  assert([verdict.forecast,verdict.reentry].every(pid => Number.isSafeInteger(pid) && pid > 0))
  assert.notEqual(verdict.forecast,verdict.reentry)
  assert.equal(verdict.checked,6 * verdict.origins)
  assert.equal(verdict.restartedDays,38 * verdict.origins)
  const gates = {}
  const {comparison, gates:recorded} = summary
  for (const [name, length] of Object.entries({H1:1,H7:7,H30:30,H37:37,tail:7,mixed:7})) {
    const {candidate, persistence, parent} = comparison[name]
    for (const row of [candidate, persistence, parent]) {
      assert.equal(row.n, verdict.origins * length)
      assert(row.mae.length === 4 && row.mae.every(x => Number.isFinite(x) && x >= 0))
      assert(Number.isFinite(row.norm) && row.norm >= 0)
      assert.equal(row.norm,row.mae.reduce((s,x,i) => s + x / normalizer[i],0) / 4,'weather score scale differs')
    }
    gates[name+'BelowPersistence'] = candidate.norm < persistence.norm
    if (name === 'H1' || name === 'mixed') gates[name+'BelowParent'] = candidate.norm < parent.norm
    if (['H30','H37','tail','mixed'].includes(name)) {
      gates[name+'HumidityBelowParent'] = candidate.mae[1] < parent.mae[1]
    }
  }
  for (const key of ['withinPhysicalBounds','day33ProcessRestart']) {
    assert.equal(typeof recorded[key], 'boolean')
    gates[key] = recorded[key]
  }
  assert.deepEqual(gates, recorded)
  const failed = Object.keys(recorded).filter(key => !gates[key])
  assert.deepEqual(failed, verdict.failures)
  assert.equal(summary.pass, Object.keys(gates).length - failed.length)
  assert.equal(verdict.passed, failed.length === 0)
  return failed
}

// Read the original runReserved format without calling install, publish, or
// the training callback. Count a reservation even if its terminal is absent.
export function inspectWeatherFitUsage({limits, authoritySha, allocation, entries, nowMs}) {
  const {id,maxFits,maxConcurrent,perJobSeconds,totalSeconds,hardDeadlineUtc} = limits
  assert.match(authoritySha,/^[a-f0-9]{64}$/)
  assert.equal(maxConcurrent,1)
  assert(typeof id === 'string' && id.length > 0)
  assert([maxFits,perJobSeconds,totalSeconds].every(n => Number.isSafeInteger(n) && n > 0))
  assert(Number.isSafeInteger(totalSeconds * 1000) && maxFits * perJobSeconds <= totalSeconds)
  assert(Number.isSafeInteger(nowMs) && nowMs >= 0 && Number.isFinite(Date.parse(hardDeadlineUtc)))
  assert.deepEqual(allocation,{id,maxFits,maxConcurrent,perJobSeconds,totalSeconds,authoritySha})
  assert(entries.length <= maxFits,'weather fit count exceeded')
  let reservedSeconds = 0, workerWallMs = 0, unsettled = false
  const requests = new Set()
  for (const [i, {charge, sha256, terminal}] of entries.entries()) {
    assert(!unsettled,'unsettled weather fit before later charge')
    assert.match(sha256,/^[a-f0-9]{64}$/)
    assert.equal(baselineSha256(Buffer.from(JSON.stringify(charge)+'\n')),sha256,'weather charge digest differs')
    assert.equal(charge.budgetId,id)
    assert.equal(charge.authoritySha,authoritySha)
    assert.equal(charge.slot,i + 1)
    assert.equal(charge.reservedSeconds,perJobSeconds)
    assert.equal(charge.bindings.design,authoritySha)
    // runReserved uses the original JSON key order for this task digest.
    assert.equal(charge.task,baselineSha256(Buffer.from(JSON.stringify(charge.bindings))))
    // Key order must not turn the same bindings into a second allocation.
    const request = baselineDigest(charge.bindings)
    assert(!requests.has(request),'duplicate weather fit request')
    requests.add(request)
    reservedSeconds += charge.reservedSeconds
    if (terminal == null) { unsettled = true; continue }
    assert.equal(terminal.chargeSha,sha256)
    assert.equal(terminal.slot,charge.slot)
    assert(['completed','failed'].includes(terminal.status))
    if (terminal.status === 'completed' || terminal.wallMs !== undefined) {
      assert(Number.isFinite(terminal.wallMs) && terminal.wallMs >= 0 && terminal.wallMs <= perJobSeconds * 1000)
      workerWallMs += terminal.wallMs
    }
  }
  const remaining = maxFits - entries.length
  const expired = nowMs >= Date.parse(hardDeadlineUtc)
  const status = unsettled ? 'previous_charge_unsettled' : remaining === 0 ? 'budget_exhausted'
    : nowMs + perJobSeconds * 1000 >= Date.parse(hardDeadlineUtc) ? 'deadline_insufficient' : 'within_limits'
  return {id,authoritySha,maxFits,charged:entries.length,remaining,reservedSeconds,totalSeconds,
    perJobSeconds,workerWallMs,deadlineUtc:hardDeadlineUtc,expired,status}
}

function inspectDeclinedWeather(read,verify) {
  const summary = read(DECLINED_WEATHER_DELIVERY)
  const qualification = read(summary.verdict)
  const design = read(summary.design)
  const program = read(summary.prog)
  const previousStrategy = read(summary.strategy)
  assert.deepEqual(read(developmentVerdict),summary.r)
  const forecast = read(summary.r.fc), restart = read(summary.r.rx)
  assert.deepEqual([forecast.pid, restart.pid], [summary.r.forecast, summary.r.reentry])
  assert.deepEqual(restart.input, forecast.checkpoint)
  const charge = read(summary.charge)
  const terminal = read(summary.terminal)
  const allocation = read(summary.alloc)
  const training = read(terminal.report), exit = read(terminal.receipt)
  const {limits} = design
  assert.deepEqual([limits.maxGpu,limits.maxVRAM,limits.retries],[0,0,0])
  assert.deepEqual(summary.resource,exit.resource)
  for (const [job,action] of [[exit,'build'],[forecast,'forecast'],[restart,'reentry']]) {
    assert.deepEqual([job.action,job.status,job.heldoutDenied],[action,0,true])
    assert.equal(job.resource.cpuAffinityCount,limits.cpuThreads)
    assert.equal(job.resource.maxProcesses,limits.maxProcesses)
    assert.equal(job.resource.maxCommittedBytes,limits.jobMemoryMiB * 1048576)
    assert(job.resource.peakCommittedBytes > 0 && job.resource.peakCommittedBytes <= job.resource.maxCommittedBytes)
    assert(job.wallMs > 0 && job.wallMs <= limits.perJobSeconds * 1000)
  }
  const timeline = [design.utc,charge.at,exit.start,exit.end,terminal.at,forecast.start,forecast.end,
    restart.start,restart.end,summary.r.start,summary.r.end,qualification.at,limits.hardDeadlineUtc].map(Date.parse)
  assert(timeline.every((ms,i) => Number.isFinite(ms) && (!i || timeline[i-1] <= ms)))
  assert.equal(exit.pid,terminal.workerPid)
  assert.equal(exit.wallMs,terminal.wallMs)
  assert.deepEqual([exit.action,exit.status,exit.heldoutDenied],['build',0,true])
  assert.deepEqual(exit.out,summary.model)
  assert.deepEqual(training.model,summary.model)
  const {selector,metrics} = read(summary.alignment)
  verify(selector)
  for (const file of program.implementation) verify(file)
  assert.deepEqual([training.pid,training.heldoutDenied,training.updates],[terminal.workerPid,true,limits.trainableUpdates])
  assert.deepEqual(training.normalizer,metrics.normalizer.std)
  assert.deepEqual(compareWeatherDevelopmentScreen({report:training,reference:metrics,
    fields:metrics.fields,units:metrics.units}),summary.internal)
  assert.deepEqual(read(terminal.selection),summary.internal)
  assert.equal(summary.internal.advance,true)
  assert.deepEqual(summary.internal.failed,[])
  assert.equal(summary.assessment,'declined_at_development')
  assert.deepEqual(qualification.model, summary.model)
  assert.deepEqual(qualification.build, terminal.receipt)
  assert.deepEqual(qualification.results,[summary.r])
  assert.deepEqual([qualification.allPassed, qualification.blindAccess, qualification.eligibilityGranted,
    qualification.productionWrites], [false,false,false,0])
  assert.deepEqual([summary.r.label, summary.r.scoreExit, summary.r.origins,summary.r.days], ['development',0,16,592])
  assert.deepEqual(qualification.unopened,design.tiers.slice(1).map(t => t.label))
  assert.deepEqual(summary.build,terminal)
  assert.equal(terminal.status,'completed')
  assert.deepEqual(design.strategy,summary.strategy)
  for (const binding of [summary.strategy,summary.design,summary.alignment,qualification.code]) {
    assert.deepEqual(program.implementation.find(p => p.path === binding.path),binding)
  }
  assert.equal(charge.bindings.program, summary.prog.sha256)
  assert.equal(charge.bindings.train, design.training.sha256)
  assert.equal(charge.bindings.design, summary.design.sha256)
  assert.equal(design.taskId,design.limits.id)
  const budget = inspectWeatherFitUsage({limits:design.limits,authoritySha:summary.design.sha256,
    allocation,entries:[{charge,sha256:summary.charge.sha256,terminal}],nowMs:Date.now()})
  assert.equal(budget.remaining,summary.remaining)
  assert.equal(budget.charged,summary.newStarts)
  budget.resources = design.limits
  const failed = weatherDevelopmentFailures(summary,summary.r,training.normalizer)
  const identity = {domain:'world_evolution', consumption:'offline_training', worldId:summary.current.identity.worldId,
    identitySha256:baselineDigest(summary.current.identity),
    store:summary.current.storeFileSha256, tick:summary.current.tick, stateVersion:summary.current.stateVersion,
    eventCursor:summary.current.eventCursor, source:summary.verdict.sha256,
    program:summary.prog.sha256, charge:summary.charge.sha256, terminal:summary.terminal.sha256}
  const failure = {caseId:baselineDigest(identity), ...identity, modelVersion:design.version, previousStrategy:previousStrategy.id,
    phase:summary.r.label, trainingStatus:terminal.status, assessment:summary.assessment, failed, passed:summary.pass,
    observed:{firstDayScore:summary.comparison.H1.candidate.norm, firstDayPersistence:summary.comparison.H1.persistence.norm,
      firstDayParent:summary.comparison.H1.parent.norm, humidity30:summary.comparison.H30.candidate.mae[1],
      humidity30Parent:summary.comparison.H30.parent.mae[1]},
    reviewedAt:qualification.at, modelSha256:summary.model.sha256, scoreSha256:summary.r.out.sha256}
  return {failure,summary,design,budget,program,qualification}
}

function constrainedDecision(read, verify, {failure,summary,design,program,qualification}) {
  assert.deepEqual(failure.failed,['H1BelowPersistence','H1BelowParent','H30HumidityBelowParent'])
  const probe = read(diagnostic), plan = read(probe.spec), check = read(algebra)
  assert.deepEqual(program.implementation.find(f=>f.path === plan.code.path),plan.code)
  assert.deepEqual(plan.fixed, summary.model)
  assert.deepEqual(plan.formula,summary.design)
  assert.deepEqual(plan.source,design.training)
  assert.equal(probe.supported,true)
  assert.deepEqual([probe.updates,probe.rollouts,probe.externalInputs,check.fitStarts,check.weatherReads],[0,0,0,0,0])
  const fields = ['RH2M','T2M']
  assert.deepEqual(probe.full.map(r => r.field),fields)
  assert(probe.full.every(r => r.count === 4376 && r.objectiveDerivative < 0))
  assert.deepEqual(probe.halves.map(h => [h.start,h.end]),[[1981,1986],[1987,1992]])
  for (const half of probe.halves) {
    assert.deepEqual(half.first.map(r => r.field),fields)
    assert(half.first.every(r => r.rawDerivativePerDay < 0))
    assert.deepEqual(half.memory.map(r => [r.field,r.start,r.end]),[['T2M',1,1],['RH2M',8,30],['RH2M',31,37]])
    assert(half.memory.every(r => r.derivative < 0))
  }
  assert.deepEqual([check.knownMinimizers,check.badInputsDenied],[416,9])
  const patch = {path:path.posix.join(path.posix.dirname(algebra.path),'constrained-solver.patch'),sha256:check.patch}
  verify(patch)
  // A strategy for read-only adjudication, not an executable package or a
  // registered model. No CPU stage was certified by the failed comparison.
  return {caseId:failure.caseId, strategyId:'weather_constrained_normal_equations', version:1,
    registration:'unverified', objective:'compare_constrained_solution_against_contracted_surrogate',
    exclude:['rerun_declined_fit','change_stability_bound','use_review_targets_as_inputs'],
    action:'change_candidate', change:patch.sha256, diagnosis:diagnostic.sha256, synthetic:algebra.sha256,
    rationale:'feasible_descent_at_unchanged_stability_bound', evidenceScope:'training_and_synthetic_only',
    retain:{training:design.training.sha256, scale:summary.internal.scaleSha256, sourceReview:summary.verdict.sha256,
      stages:design.tiers.map(t => t.label), origins:design.tiers.map(t => t.size),
      stopOnFirstFailure:true, scorer:qualification.code.sha256,
      gates:Object.keys(summary.gates), requireIndependentReview:true}}
}

// Detect a conflict with the original writer's candidate record, including
// a writer interrupted before candidate.json. Absence is not a grant, and a
// matching proposal says nothing about SQLite state or release authority.
function proposalStatus(root,reader,candidate,file) {
  let bytes
  try {
    bytes = reader.read(file,65536)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    try { fs.lstatSync(path.resolve(root,path.posix.dirname(file))) }
    catch (cause) {
      if (cause.code === 'ENOENT') return 'absent'
      throw cause
    }
    return 'incomplete'
  }
  return bytes.equals(Buffer.from(JSON.stringify(candidate,null,2)+'\n')) ? 'matching_proposal' : 'conflict'
}

// Both paths use the same sequence-zero change_candidate format. Reuse
// the existing file/event/SQLite verifier only at that common initial state.
// Its later Stage4 transitions are not weather qualification rules.
function initialCandidateRegistration(root,reader,candidate,proposal) {
  if (proposal !== 'matching_proposal') return {status:proposal}
  const {capabilityVersion} = candidate
  const prefix = '.runtime/ai-painter/capability-lifecycle/' + capabilityVersion + '/'
  try {
    const state = JSON.parse(reader.read(prefix+'state.json',65536))
    if (state.capabilityVersion !== capabilityVersion || state.changeClass !== candidate.changeClass)
      return {status:'conflict'}
    if (Number.isSafeInteger(state.sequence) && state.sequence > 0)
      return {status:'unknown_or_stale',reason:'weather_stage_review_required'}
    if (state.sequence !== 0 || state.state !== 'change_candidate' || state.releaseIdentity !== null ||
        state.ownerAuthorizationRequired !== false || state.ownerResponseRequired !== false)
      return {status:'conflict'}
    // Include the original three records in the existing final byte recheck.
    const event = JSON.parse(reader.read(prefix+'event-ledger.jsonl',65536))
    if (event.sequence !== 0 || event.recordedAtUtc !== state.updatedAtUtc || !Number.isFinite(Date.parse(event.recordedAtUtc)))
      return {status:'conflict'}
    reader.read(prefix+'lifecycle.sqlite')
    const proof = readLastSuccessfulStage4Qualification({projectRoot:root,capabilityVersion})
    if (proof.status !== 'verified') {
      if (proof.errorCode === 'lifecycle_sqlite_uncheckpointed_wal' || proof.errorCode === 'lifecycle_sqlite_changed_during_read')
        return {status:'unknown_or_stale',reason:'lifecycle_database_unsettled'}
      return {status:'conflict'}
    }
    const candidateSha = baselineSha256(reader.read(prefix+'candidate.json',65536))
    if (proof.lifecycleSequence !== 0 || proof.capabilityDisposition !== state.state ||
        proof.sourceEvidence.path !== prefix+'candidate.json' || proof.sourceEvidence.sha256 !== candidateSha)
      return {status:'conflict'}
    return {status:'verified',capabilityVersion,sequence:0,state:state.state,candidateSha,recordedAtUtc:event.recordedAtUtc}
  } catch (error) {
    if (error.code === 'ENOENT') return {status:'incomplete'}
    if (['EACCES','EPERM','EIO','EBUSY'].includes(error.code)) return {status:'unknown_or_stale',reason:'lifecycle_unreadable'}
    return {status:'conflict'}
  }
}

// Classify the disposition of this inspection. It is not a runnable
// successor and must never become the source worker's training terminal.
function weatherBoundary({failure,strategy,budget,intent,candidateRegistration,blockers}) {
  const evidenceReferences = intent.candidate.sourceEvidence
  const disposition = adjudicateBoundedDecision({
    decisionSetId:intent.businessKey,ruleVersion:'review-8.2',
    optionIds:['budget_exhausted','inconclusive'],
    matchedOptionIds:budget.status === 'budget_exhausted' ? ['budget_exhausted'] : ['inconclusive'],
    evidenceReferences,evidenceComplete:failure.failed.length > 0 && failure.caseId === strategy.caseId,
  })
  assert.equal(disposition.status,'uniquely_adjudicated')
  const taskId = 'weather-boundary-'+intent.businessKey
  const directory = repairDirectory+taskId
  const task = {
    taskId,runId:taskId,packageId:intent.decisionSha256,taskKind:'failure_boundary_adjudication',
    capabilityVersion:candidateRegistration.status === 'verified' ? intent.candidate.capabilityVersion : failure.modelVersion,
    lifecycleStage:'unknown_or_stale',
    taskGoal:'Record the closed weather development review. No model, service or release action.',
    terminalEvidencePath:directory+'/phase-terminal.json',taskCapsulePath:directory+'/task-capsule.json',
    priority:5,executionState:'failed_closed',queueStatus:'failed_closed',activity:'weather_repair_inspection_closed',
    activeExecution:null,nextMachineAction:null,
  }
  const source = sha256 => {
    const ref = evidenceReferences.find(item => item.sha256 === sha256)
    assert(ref)
    return ref
  }
  const terminal = {
    taskId,runId:task.runId,capabilityVersion:task.capabilityVersion,executionState:task.executionState,
    status:'failed_closed',caseOutcome:'inconclusive',failureCode:disposition.matchedOption,decision:disposition,
    producer:{path:'scripts/inspect-world-weather-handoff.mjs',sha256:baselineSha256(fs.readFileSync(new URL(import.meta.url)))},
    caseId:failure.caseId,businessKey:intent.businessKey,decisionSha256:intent.decisionSha256,
    sourceTerminal:{...source(failure.terminal),status:failure.trainingStatus},
    parentReview:source(failure.source),reviewedAt:failure.reviewedAt,assessment:failure.assessment,failed:failure.failed,
    candidateRegistration:candidateRegistration.status,blockers,
    change:source(strategy.change),strategyId:strategy.strategyId,strategyVersion:strategy.version,
    strategyRegistration:strategy.registration,authorizedModelStarts:0,productionAdmitted:false,
    review:strategy.retain,reReviewRequest:null,
    budget:{id:budget.id,authority:source(budget.authoritySha),charge:source(failure.charge),
      charged:budget.charged,remaining:budget.remaining,reservedSeconds:budget.reservedSeconds,
      workerWallMs:budget.workerWallMs,limits:budget.resources},
    store:failure.store,worldId:failure.worldId,tick:failure.tick,stateVersion:failure.stateVersion,
    eventCursor:failure.eventCursor,outputNamespace:directory,
  }
  return {task,terminal}
}

function jsonBinding(relative,value) {
  return {path:relative,sha256:baselineSha256(Buffer.from(JSON.stringify(value)+'\n'))}
}

function weatherTaskRows(file,task) {
  const database = new DatabaseSync(file,{readOnly:true})
  try {
    return database.prepare(
      'SELECT r.registry_revision,r.event_sequence,r.recorded_at_utc,r.current_sha256,r.transaction_id,r.task_id,r.run_id,t.status,t.current_sha256 AS transaction_sha '+
      'FROM registry_revisions r LEFT JOIN registry_transactions t ON r.transaction_id=t.transaction_id '+
      'WHERE r.task_id=? OR r.run_id=? LIMIT 2'
    ).all(task.taskId,task.runId)
  } finally { database.close() }
}

// The registry checks publication of its current head. A different head
// says nothing about an old weather key, in particular after loss of the
// index and local receipts. An event by itself can only veto a new write.
function checkWeatherPublication(root,task,row,previousSha) {
  try {
    const bytes = createEvolutionInputReader(root).read(CURRENT_EXECUTION_REGISTRY_ROOT+'/events.jsonl')
    let found = false
    for (const line of bytes.toString('utf8').split('\n')) {
      if (!line.trim()) continue
      const event = JSON.parse(line.replace(/^\uFEFF/u,''))
      if (event.taskId !== task.taskId && event.runId !== task.runId &&
          !(row && (event.transactionId === row.transaction_id || event.eventSequence === row.event_sequence ||
            event.registryRevision === row.registry_revision))) continue
      assert(row && !found && event.schemaVersion === 'ai-painter-current-execution-registry-event-v1')
      assert.deepEqual([event.transactionId,event.eventSequence,event.registryRevision,event.recordedAtUtc,
        event.taskId,event.runId,event.action,event.currentSha256,event.previousCurrentSha256],
        [row.transaction_id,row.event_sequence,row.registry_revision,row.recorded_at_utc,
          task.taskId,task.runId,'advance_current_capability_lifecycle',row.current_sha256,previousSha])
      found = true
    }
    // The real writer publishes the event after prepare and before commit.
    if (row?.status === 'committed') assert(found)
  } catch (cause) {
    throw new Error('weather_boundary_registry_unverified',{cause})
  }
}

// Once another task owns the head, a matching SQLite key is only a hint.
// Re-bind the archived transaction before calling it a recorded refusal.
// This branch can only stop a replay, never recover or publish a revision.
function earlierWeatherBoundary(root,task,registry,row) {
  try {
    assert(row && row.task_id === task.taskId && row.run_id === task.runId)
    assert(row.status === 'committed' && row.current_sha256 === row.transaction_sha)
    assert(Number.isSafeInteger(row.registry_revision) && row.registry_revision > 1 &&
      row.registry_revision < registry.registryRevision)
    assert.match(row.transaction_id,/^current-execution-registry-advance-[a-z0-9-]+$/)
    const dir = CURRENT_EXECUTION_REGISTRY_ROOT+'/transactions/'+row.transaction_id+'/'
    const {read} = createEvolutionInputReader(root)
    const journal = JSON.parse(read(dir+'transaction.json',65536))
    const staged = read(dir+'current.staged.json',65536)
    assert.deepEqual(journal.currentStaged,{path:dir+'current.staged.json',sha256:row.current_sha256})
    assert.equal(baselineSha256(staged),row.current_sha256)
    const entry = JSON.parse(staged)
    assert.deepEqual([journal.status,journal.currentSha256,journal.previousCurrentSha256,journal.previousRegistryRevision],
      ['committed',row.current_sha256,entry.supersedes.currentSha256,row.registry_revision-1])
    for (const record of [journal,entry]) {
      assert.deepEqual([record.transactionId,record.registryRevision,record.eventSequence,record.recordedAtUtc],
        [row.transaction_id,row.registry_revision,row.event_sequence,row.recorded_at_utc])
    }
    assert.equal(entry.supersedes.registryRevision,row.registry_revision-1)
    assert.equal(entry.registryIdentity,registry.registryIdentity)
    assert.equal(entry.schemaVersion,registry.schemaVersion)
    assert.equal(journal.schemaVersion,'ai-painter-current-execution-registry-transaction-v1')
    assert.equal(entry.writerIdentity,registry.writerIdentity)
    return entry
  } catch (cause) {
    throw new Error('weather_boundary_registry_unverified',{cause})
  }
}

// A failed assessment can be recorded against the original model without
// inventing a change candidate. The training result is historical evidence,
// not proof that the same committed world is still current.
function checkWeatherCaseHead(root, failure) {
  try {
    verifyWeatherCaseHead(root,failure)
    // This fixed experiment never entered the capability lifecycle. A new
    // source directory may precede both state.json and its SQLite commit.
    // Recheck at publication and recovery, not only on entry to advance.
    assert(!fs.lstatSync(path.join(root,'.runtime/ai-painter/capability-lifecycle',failure.modelVersion),
      {throwIfNoEntry:false}),'weather_boundary_source_lifecycle_changed')
  }
  catch (error) {
    if (error.message?.startsWith('weather_boundary_')) throw error
    throw new Error('weather_boundary_snapshot_unverified',{cause:error})
  }
}

function verifyWeatherCaseHead(root, failure) {
  assert.equal(process.cwd(),root,'weather_boundary_project_changed')
  const {read} = createEvolutionInputReader(root)
  const file = (name,limit) => {
    const bytes = read(name,limit)
    return {bytes,sha256:baselineSha256(bytes)}
  }
  const settled = read => {
    try {
      read(EVOLUTION_STORE+'.transaction.json',65536)
      throw new Error('weather_boundary_world_unsettled')
    } catch (error) { if (error.code !== 'ENOENT') throw error }
  }
  settled(read)
  const live = file(EVOLUTION_STORE)
  assert.equal(live.sha256,failure.store,'weather_boundary_snapshot_changed')
  // This case is anchored to the committed same-day maintenance, not the
  // preceding forecast. Verify its transaction, event and native receipt.
  const revision = readRoadMaintenanceHead(file,root,EVOLUTION_STORE,live)
  assert(revision,'weather_boundary_snapshot_changed')
  const {record,receipt} = revision
  assert.deepEqual([baselineDigest(receipt.identity),record.worldId,record.tick,record.stateVersion,record.eventCursor],
    [failure.identitySha256,failure.worldId,failure.tick,failure.stateVersion,failure.eventCursor],'weather_boundary_snapshot_changed')
  const last = createEvolutionInputReader(root)
  assert.equal(baselineSha256(last.read(EVOLUTION_STORE)),failure.store,'weather_boundary_snapshot_changed')
  settled(last.read)
}

// The shared bounded reader rejects multiple names and oversized files with
// the same error. Never treat a publication link as a fit or storage limit.
function readBoundaryFile(root,read,name,claim = false) {
  try { return read(name,65536) }
  catch (error) {
    if (error.message !== 'evolution_input_file_or_byte_budget') throw error
    const stat = fs.lstatSync(path.join(root,name),{throwIfNoEntry:false})
    if (stat?.nlink > 1)
      throw new Error(claim ? 'weather_boundary_registry_busy' : 'weather_boundary_output_linked',{cause:error})
    throw error
  }
}

// One argument remains the orchestrator's read-only preparation. Only a
// deliberate programmatic request may persist a closed decision. The CLI
// never accepts a write operation, paths, registry options or a success flag.
export async function prepareWeatherBoundaryTask(intent,operation) {
  if (arguments.length === 2 && operation === 'record_closed')
    return recordClosedWeatherBoundary(structuredClone(intent))
  assert.equal(arguments.length,1,'weather boundary requires one verified intent')
  return observeWeatherBoundary(intent,false)
}

// This call follows an already verified intent. A source that disappears
// here changed between reads. It is neither an outstanding initial delivery
// nor a failure to register the proposed candidate.
function recheckWeatherBoundary(intent,closed) {
  const repair = inspectWeatherRepairHandoff(intent)
  if (closed && repair.evidencePath) {
    const code = repair.evidenceCode ? 'weather_boundary_evidence_unreadable' : 'weather_boundary_evidence_changed'
    throw new Error(code,{cause:repair})
  }
  // The declined source may record only its own case. A concurrent
  // change_candidate has a different capability identity even when its
  // proposal is byte-for-byte identical to the expected intent.
  if (closed && repair.candidateRegistration && repair.candidateRegistration.status !== 'absent')
    throw new Error('weather_boundary_lifecycle_changed')
  return repair
}

async function observeWeatherBoundary(intent,closed) {
  const repair = recheckWeatherBoundary(intent,closed)
  const registration = repair.candidateRegistration?.status
  assert(repair.replayed && registration === (closed ? 'absent' : 'verified'),
    'weather_boundary_candidate_not_verified')
  const {task,terminal} = repair.boundary
  const projectRoot = process.cwd()
  if (closed) {
    assert(repair.caseOutcome === 'inconclusive' && repair.strategy.registration === 'unverified' &&
      !repair.mayRun && !repair.productionAdmitted && !repair.eligibilityGranted && !repair.registeredSuccessor &&
      terminal.authorizedModelStarts === 0 && terminal.status === 'failed_closed','weather_boundary_not_closed')
  }
  checkWeatherCaseHead(projectRoot,repair.failure)
  // The normal reader rejects an old pointer while an event or SQLite
  // commit is ahead. Keep that rejection. Its exact bytes may identify a
  // predecessor for recovery only, never a head on which to start work.
  async function observeHead() {
    const result = await readCurrentExecutionRegistry(projectRoot)
    if (result.ok) return result
    assert(['registry_current_behind_published_event','registry_current_behind_committed_revision'].includes(result.errorCode),
      'weather_boundary_registry_unverified')
    const bytes = createEvolutionInputReader(projectRoot).read(CURRENT_EXECUTION_REGISTRY_PATH,65536)
    return {...result,registry:JSON.parse(bytes),registrySha256:baselineSha256(bytes)}
  }
  const current = await observeHead()
  const {registry} = current
  const replay = registry.taskId === task.taskId
  // A newer, unrelated head cannot reopen a task already in the original
  // immutable transaction history. A repeated task ID is not a fresh grant.
  const databaseFile = path.join(projectRoot,CURRENT_EXECUTION_REGISTRY_ROOT,'registry.sqlite')
  const rows = weatherTaskRows(databaseFile,task)
  // A writer may have committed its preparation but not the registry head.
  // Resume only the writer's bound transaction, never a new revision.
  const row = rows.length === 1 ? rows[0] : null
  const claimPath = CURRENT_EXECUTION_REGISTRY_ROOT+'/writer.claim.json'
  let writer
  try { writer = JSON.parse(readBoundaryFile(projectRoot,createEvolutionInputReader(projectRoot).read,claimPath,true)) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  const claimId = writer?.transactionId
  assert(writer === undefined || (typeof claimId === 'string' && claimId),'weather_boundary_registry_busy')
  // A durable journal is published before the SQLite prepare. The registry
  // recovery API can finish this case, but a claim by itself is never proof.
  const indexed = row && row.transaction_id === claimId && ['prepared','committed'].includes(row.status)
  const beforeIndex = !rows.length && !replay && current.ok && Boolean(claimId) &&
    [task.terminalEvidencePath,task.taskCapsulePath].every(name=>fs.existsSync(path.join(projectRoot,name)))
  const pending = Boolean(indexed || beforeIndex)
  assert(current.ok || (indexed && !replay),'weather_boundary_registry_unverified')
  let earlier
  if (pending) {
    if (replay) {
      assert.equal(row.status,'committed')
      assert.equal(row.registry_revision,registry.registryRevision)
      assert.equal(row.current_sha256,current.registrySha256)
    } else {
      if (indexed) assert.equal(row.registry_revision,registry.registryRevision+1)
      assert(!registry.activeExecution && ['completed','failed_closed','blocked_policy_boundary'].includes(registry.executionState))
    }
    if (indexed) {
      assert.equal(row.task_id,task.taskId)
      assert.equal(row.run_id,task.runId)
      assert.equal(row.current_sha256,row.transaction_sha)
    }
  } else if (replay) {
    assert.equal(rows.length,1,'weather_boundary_multiple_revisions')
    assert.equal(rows[0].status,'committed')
    assert.deepEqual([row.registry_revision,row.current_sha256,row.transaction_id,row.task_id,row.run_id],
      [registry.registryRevision,current.registrySha256,registry.transactionId,task.taskId,task.runId])
  } else if (rows.length) {
    earlier = earlierWeatherBoundary(projectRoot,task,registry,row)
  } else {
    assert(!claimId,'weather_boundary_registry_busy')
    assert(!registry.activeExecution && ['completed','failed_closed','blocked_policy_boundary'].includes(registry.executionState),
      'weather_boundary_registry_busy')
  }
  const previous = replay ? registry.supersedes : earlier?.supersedes
  const revision = replay || earlier ? previous.registryRevision : registry.registryRevision
  const parentSha = replay || earlier ? previous.currentSha256 : current.registrySha256
  assert(Number.isSafeInteger(revision) && revision > 0 && /^[a-f0-9]{64}$/.test(parentSha))
  const terminalRef = jsonBinding(task.terminalEvidencePath,terminal)
  const capsule = {
    schemaVersion:'ai-painter-local-task-capsule-v1',generatedFrom:'program_saved_evidence',readOnly:true,
    taskIdentity:{modelId:task.capabilityVersion,runId:task.runId,taskId:task.taskId},
    latestTerminal:terminalRef,latestBlocker:terminal.failureCode,nextAllowedAction:null,
    registryRevision:revision+1,previousRegistrySha256:parentSha,
    evidence:[{...terminalRef,kind:'actual_action_terminal',sha256Verified:true},
      ...terminal.decision.evidenceReferences.filter(ref=>ref.path.endsWith('.json')).map(ref=>({
        ...ref,kind:'weather_repair_source',sha256Verified:true,
      }))],
    integrity:{status:'verified',requiredEvidencePresent:true,boundEvidenceVerified:true,identityMatches:true},
    ownerAuthorizationRequired:false,
  }
  const capsuleRef = jsonBinding(task.taskCapsulePath,capsule)
  function verifyTask(registry) {
    for (const [key,value] of Object.entries(task)) {
      if (key !== 'terminalEvidencePath' && key !== 'taskCapsulePath')
        assert.deepEqual(registry[key],value,'weather_boundary_task_conflict_'+key)
    }
    assert.equal(registry.registryRevision,capsule.registryRevision)
    assert.deepEqual(registry.taskCapsule,capsuleRef,'weather_boundary_capsule_binding')
    assert.deepEqual(registry.terminalEvidence,{...terminalRef,status:terminal.status},'weather_boundary_terminal_binding')
  }
  if (replay) {
    verifyTask(registry)
    assert.deepEqual(current.currentTaskTerminal,terminal)
    assert.deepEqual(current.taskCapsule,capsule)
  }
  const rechecked = recheckWeatherBoundary(intent,closed)
  assert.deepEqual(rechecked.candidateRegistration,repair.candidateRegistration,'weather_boundary_lifecycle_changed')
  assert.deepEqual(rechecked.boundary,repair.boundary,'weather_boundary_evidence_changed')
  const final = await observeHead()
  assert(final.ok === current.ok && final.errorCode === current.errorCode && final.registrySha256 === current.registrySha256,'weather_boundary_registry_changed')
  checkWeatherCaseHead(projectRoot,repair.failure)
  checkWeatherPublication(projectRoot,task,row,parentSha)
  const common = {taskId:task.taskId,registryRevision:capsule.registryRevision,businessKey:intent.businessKey,
    terminalRef,capsuleRef,caseOutcome:terminal.caseOutcome,failureCode:terminal.failureCode,registeredSuccessor:null,mayRun:false}
  const artifacts = [terminalRef,capsuleRef]
  function checkOutput(allowMissing) {
    const reader = createEvolutionInputReader(projectRoot)
    const missing = []
    for (const ref of artifacts) {
      try {
        assert.equal(baselineSha256(readBoundaryFile(projectRoot,reader.read,ref.path)),ref.sha256,'weather_boundary_output_conflict')
      } catch (error) {
        if (!allowMissing || error.code !== 'ENOENT') throw error
        missing.push(ref.path)
      }
    }
    return missing
  }
  if (earlier) {
    try {
      verifyTask(earlier)
      assert.equal(earlier.packageSha256,terminalRef.sha256)
      checkOutput(false)
      assert.deepEqual(weatherTaskRows(databaseFile,task),rows)
    } catch (cause) {
      throw new Error('weather_boundary_registry_unverified',{cause})
    }
    throw new Error('weather_boundary_already_recorded')
  }
  const missing = checkOutput(!replay && !pending)
  if (replay && !pending) return {...common,status:'already_recorded',transactionId:registry.transactionId}
  if (missing.length) return {...common,status:'disposition_prepared',terminal,capsule,missing}
  // The shared capsule reader checks JSON. Bind the solver patch and source
  // programs too, through the writer's existing synchronous publication guard.
  const expectedIntent = structuredClone(repair.intent)
  function beforeAtomicWrite() {
    assert.equal(process.cwd(),projectRoot,'weather_boundary_project_changed')
    const fresh = recheckWeatherBoundary(expectedIntent,closed)
    assert.deepEqual(fresh.candidateRegistration,repair.candidateRegistration,'weather_boundary_lifecycle_changed')
    assert.deepEqual(fresh.boundary,repair.boundary,'weather_boundary_evidence_changed')
    checkOutput(false)
    checkWeatherCaseHead(projectRoot,repair.failure)
  }
  if (pending) {
    const id = claimId
    assert.match(id,/^current-execution-registry-[a-z0-9-]+$/,'weather_boundary_registry_busy')
    const pathPrefix = CURRENT_EXECUTION_REGISTRY_ROOT+'/transactions/'+id+'/'
    const verifyPending = () => {
      const {read} = createEvolutionInputReader(projectRoot)
      const json = file => JSON.parse(read(file,65536))
      // Falling out of prepare with an error is a final refusal even when
      // the process died before releasing its writer claim.
      assert(!fs.lstatSync(path.join(projectRoot,pathPrefix,'transaction.aborted.json'),{throwIfNoEntry:false}),
        'weather_boundary_aborted')
      const claim = JSON.parse(readBoundaryFile(projectRoot,read,claimPath,true))
      assert.deepEqual(claim,writer,'weather_boundary_writer_changed')
      const journal = json(pathPrefix+'transaction.pending.json')
      const sequence = replay ? registry.eventSequence : registry.eventSequence+1
      assert.deepEqual([journal.transactionId,journal.status,journal.previousCurrentSha256,journal.previousRegistryRevision,
        journal.registryRevision,journal.eventSequence],[id,'pending',parentSha,revision,revision+1,sequence],
        'weather_boundary_journal_identity')
      if (indexed) assert.equal(journal.currentSha256,row.current_sha256,'weather_boundary_journal_identity')
      // Do not let the unindexed journal redirect the shared recovery API
      // to a different task's staging tree or external dependencies.
      const staged = (ref,name) => {
        const file = pathPrefix+name
        assert.equal(ref.path,file,'weather_boundary_staged_identity')
        const bytes = read(file,65536)
        assert.equal(baselineSha256(bytes),ref.sha256,'weather_boundary_staged_identity')
        return JSON.parse(bytes)
      }
      const entry = staged(journal.currentStaged,'current.staged.json')
      assert.equal(journal.currentStaged.sha256,journal.currentSha256,'weather_boundary_staged_identity')
      assert.deepEqual(staged(journal.dependencyManifest,'dependency-manifest.json'),
        {schemaVersion:'ai-painter-current-execution-registry-dependency-manifest-v1',mode:'none',dependencies:[]},
        'weather_boundary_staged_identity')
      const event = staged(journal.registryEventStaged,'registry-event.staged.jsonl')
      assert.deepEqual([event.taskId,event.runId,event.transactionId,event.registryRevision,event.eventSequence,
        event.currentSha256,event.previousCurrentSha256,event.recordedAtUtc],
        [task.taskId,task.runId,id,revision+1,sequence,journal.currentSha256,parentSha,journal.recordedAtUtc],
        'weather_boundary_staged_identity')
      assert.equal(entry.schemaVersion,registry.schemaVersion,'weather_boundary_staged_identity')
      assert.equal(entry.registryIdentity,registry.registryIdentity,'weather_boundary_staged_identity')
      assert.equal(event.action,'advance_current_capability_lifecycle','weather_boundary_staged_identity')
      assert.deepEqual(entry.latestTrainingTerminal,registry.latestTrainingTerminal)
      assert.deepEqual(entry.archivedEvidenceNamespaces,registry.archivedEvidenceNamespaces)
      assert.deepEqual(entry.supersedes,replay ? registry.supersedes : {
        registryRevision:revision,eventSequence:registry.eventSequence,transactionId:registry.transactionId,
        currentSha256:parentSha,taskId:registry.taskId,runId:registry.runId,
      },'weather_boundary_predecessor_changed')
      assert.deepEqual([entry.transactionId,entry.eventSequence,entry.packageSha256,entry.recordedAtUtc,entry.writerIdentity],
        [id,sequence,terminalRef.sha256,journal.recordedAtUtc,'local_ai_capability_lifecycle_orchestrator'],
        'weather_boundary_staged_identity')
      verifyTask(entry)
    }
    if (beforeIndex) assert(!fs.lstatSync(path.join(projectRoot,pathPrefix,'transaction.json'),{throwIfNoEntry:false}),
      'weather_boundary_registry_unverified')
    verifyPending()
    return {...common,status:'recovery_required',transactionId:id,registryRead:current.status,
      registryError:beforeIndex ? 'weather_boundary_journal_before_index' : current.errorCode??null,
      recovery:{projectRoot,transactionId:id,beforeAtomicWrite(){ verifyPending(); beforeAtomicWrite() }}}
  }
  return {...common,status:'disposition_bound',
    options:{...task,projectRoot,beforeAtomicWrite,expectedPreviousRegistryRevision:revision,expectedPreviousRegistrySha256:parentSha}}
}

// Terminal and capsule are immutable inputs to the one registry writer.
// Re-enter from disk even after a successful publish. Never create a second
// revision when a writer stopped between its SQLite commit and pointer swap.
async function recordClosedWeatherBoundary(intent) {
  const root = process.cwd()
  const first = await observeWeatherBoundary(intent,true)
  assert.equal(process.cwd(),root,'weather_boundary_project_changed')
  const resume = async () => {
    assert.equal(process.cwd(),root,'weather_boundary_project_changed')
    const next = await observeWeatherBoundary(intent,true)
    for (const key of ['taskId','registryRevision','terminalRef','capsuleRef'])
      assert.deepEqual(next[key],first[key],'weather_boundary_disposition_changed')
    return next
  }
  let current = first
  if (first.status === 'disposition_prepared') {
    // The capsule pins the previous registry digest before the first crash window.
    assert(first.missing.includes(first.terminalRef.path),'weather_boundary_parent_unbound')
    for (const [ref,value] of [[first.capsuleRef,first.capsule],[first.terminalRef,first.terminal]]) {
      if (!first.missing.includes(ref.path)) continue
      const bytes = Buffer.from(JSON.stringify(value)+'\n')
      assert.equal(baselineSha256(bytes),ref.sha256)
      const destination = resolveWritableProjectPath(root,ref.path)
      const beforePublish = () => {
        const source = recheckWeatherBoundary(intent,true)
        assert(source.replayed && source.boundary.terminal.capabilityVersion === first.terminal.capabilityVersion,
          'weather_boundary_lifecycle_changed')
        assert.deepEqual(source.boundary.terminal,first.terminal,'weather_boundary_evidence_changed')
        if (ref === first.terminalRef) assert.equal(baselineSha256(readBoundaryFile(root,createEvolutionInputReader(root).read,first.capsuleRef.path)),
          first.capsuleRef.sha256,'weather_boundary_output_conflict')
        checkWeatherCaseHead(root,source.failure)
        const read = createEvolutionInputReader(root).read
        assert.equal(baselineSha256(read(CURRENT_EXECUTION_REGISTRY_PATH,65536)),
          first.capsule.previousRegistrySha256,'weather_boundary_registry_changed')
        assert.equal(resolveWritableProjectPath(root,ref.path),destination)
      }
      try { publishFileAtomic(destination,bytes,{exclusive:true,beforePublish}) }
      catch (error) { if (error.code !== 'EEXIST') throw error }
      assert.equal(baselineSha256(readBoundaryFile(root,createEvolutionInputReader(root).read,ref.path)),ref.sha256,
        'weather_boundary_output_conflict')
    }
    current = await resume()
  }
  if (current.status === 'already_recorded') return current
  assert(['disposition_bound','recovery_required'].includes(current.status),'weather_boundary_outcome_incomplete')
  // Durable inputs may already exist after a crash. Check the allowed
  // runtime mount even on this path, before handing the registry to a writer.
  resolveWritableProjectPath(root,CURRENT_EXECUTION_REGISTRY_PATH)
  assert.equal(process.cwd(),root,'weather_boundary_project_changed')
  const result = current.status === 'recovery_required'
    ? await recoverPreparedCurrentExecutionRegistryAdvance(current.recovery)
    : await advanceCurrentExecutionRegistry(current.options)
  assert(result.ok,'weather_boundary_publication_unverified')
  const committed = await resume()
  assert.equal(committed.status,'already_recorded')
  assert.equal(committed.transactionId,result.registry.transactionId)
  return committed
}

// Replayed inspection never consumes a slot. A proposal is a comparison
// operand only. It cannot supply paths, limits, a task ID or release authority.
export function inspectWeatherRepairHandoff(previous) {
  return inspectRepair(previous)
}

function inspectRepair(previous, handoff) {
  let evidencePath, rechecking = false
  const stop = {mayRun:false, productionAdmitted:false, eligibilityGranted:false}
  try {
    const root = process.cwd(), reader = createEvolutionInputReader(root)
    const verify = ref => {
      evidencePath = ref.path
      const bytes = reader.read(ref.path, 64 * 1024)
      assert.equal(baselineSha256(bytes),ref.sha256,'weather repair evidence changed')
      if (ref.bytes !== undefined) assert.equal(bytes.length,ref.bytes)
      evidencePath = undefined
      return bytes
    }
    const read = ref => JSON.parse(verify(ref))
    const record = inspectDeclinedWeather(read,verify)
    const {failure,budget} = record
    verify(record.summary.model)
    if (handoff) {
      const {fileSha256,tick,stateVersion,eventCursor} = handoff.current
      if (baselineDigest(handoff.identity) !== failure.identitySha256 || fileSha256 !== failure.store ||
          tick !== failure.tick || stateVersion !== failure.stateVersion || eventCursor !== failure.eventCursor)
        return {...stop,status:'rejected',reason:'repair_source_snapshot_changed'}
    }
    const strategy = constrainedDecision(read,verify,record)
    const decisionSha256 = baselineDigest(strategy)
    // One decision slot per original failure. Replacing the strategy or its
    // budget must collide with the old intent rather than mint a second key.
    const businessKey = baselineDigest({caseId:failure.caseId, action:strategy.action})
    // Prepare the existing change_candidate format. The version belongs to
    // the case, so two competing decisions cannot choose different slots.
    // Only the lifecycle writer may register it. This reader never does.
    const sourceEvidence = reader.coverage().refs.map(({path,sha256}) => ({path,sha256}))
    const binding = {businessKey,caseId:failure.caseId,decisionSha256,
      budgetId:budget.id,authoritySha:budget.authoritySha,sourceTerminal:failure.terminal,
      sourceReview:failure.source,change:strategy.change,action:strategy.action}
    const candidate = {schemaVersion:'ai-painter-capability-change-candidate-v1',
      capabilityVersion:'weather-repair-'+businessKey, changeClass:'training_paradigm',
      ownerAuthorizationRequired:false, ownerInLifecycle:false, sourceEvidence, repair:binding}
    const intent = {...binding,candidate}
    const proposalFile = '.runtime/ai-painter/capability-lifecycle/'+candidate.capabilityVersion+'/candidate.json'
    const checkProposal = source => {
      evidencePath = proposalFile
      const status = proposalStatus(root,source,candidate,proposalFile)
      evidencePath = undefined
      return status
    }
    const proposal = checkProposal(reader)
    const candidateRegistration = initialCandidateRegistration(root,reader,candidate,proposal)
    const second = createEvolutionInputReader(root)
    rechecking = true
    for (const item of reader.coverage().refs) {
      evidencePath = item.path
      assert.equal(baselineSha256(second.read(item.path,item.bytes)),item.sha256,'weather repair evidence changed during read')
      evidencePath = undefined
    }
    if (checkProposal(second) !== proposal)
      return {...stop,status:'rejected',reason:'repair_proposal_changed'}
    if (proposal === 'conflict' || proposal === 'incomplete')
      return {...stop,status:'rejected',reason:'repair_proposal_'+proposal,budget,proposal,candidateRegistration}
    if (!['absent','verified'].includes(candidateRegistration.status))
      return {...stop,status:'rejected',reason:'repair_candidate_'+candidateRegistration.status,budget,proposal,candidateRegistration}
    if (candidateRegistration.status === 'verified') {
      // The immutable SQLite digest can stay unchanged while a writer opens
      // a new WAL during the handoff's final source recheck.
      const wal = fs.lstatSync(path.join(root,'.runtime/ai-painter/capability-lifecycle',
        candidate.capabilityVersion,'lifecycle.sqlite-wal'),{throwIfNoEntry:false})
      if (wal && (!wal.isFile() || wal.nlink !== 1 || wal.size !== 0))
        return {...stop,status:'rejected',reason:'repair_candidate_unknown_or_stale',budget,proposal,
          candidateRegistration:{status:'unknown_or_stale',reason:'lifecycle_database_unsettled'}}
    }
    if (previous !== undefined) {
      if (previous?.businessKey !== businessKey) return {...stop,status:'rejected',reason:'foreign_repair_chain'}
      try { assert.deepEqual(previous,intent) }
      catch { return {...stop,status:'rejected',reason:'successor_binding_conflict'} }
    }
    const status = budget.status === 'within_limits' ? 'registration_required' : budget.status
    // A recorded candidate alone is neither a registered strategy nor a
    // SuccessorBinding with an execution identity, scope and revision.
    const blockers = [...(budget.status === 'within_limits' ? [] : [budget.status]),
      'strategy_registration_not_verified','successor_registration_not_verified']
    const boundary = weatherBoundary({failure,strategy,budget,intent,candidateRegistration,blockers})
    return {...stop,status,failure,strategy,budget,intent,proposal,candidateRegistration,boundary,
      replayed:previous !== undefined, sourceSnapshot:handoff ? 'matches_verified_handoff' : 'historical_only',
      caseOutcome:'inconclusive', registeredSuccessor:null, reReviewRequest:null,
      blockers}
  } catch (error) {
    // Only report a path from the pinned evidence chain. An unrelated
    // ENOENT (e.g. opening the runtime root) is not proof of a late receipt.
    if (evidencePath) {
      stop.evidencePath = evidencePath
      // Keep the original coarse reason for programmatic comparisons.
      // Both entrypoints must report the same specific stop to callers.
      if (['EACCES','EPERM','EIO','EBUSY'].includes(error.code)) {
        stop.evidenceCode = error.code
        stop.evidenceIssue = 'repair_evidence_unreadable'
      } else if (rechecking) stop.evidenceIssue = 'repair_evidence_changed'
    }
    return evidencePath && error.code === 'ENOENT' ? {...stop,status:'unavailable',reason:'repair_evidence_missing'}
      : {...stop,status:'rejected',reason:'repair_evidence_invalid'}
  }
}

// With a closed WAL registry, report only the indexed transaction, never
// task validity. The shared reader still owns full registration verification.
function closedBoundaryIndex(root,task) {
  const logical = CURRENT_EXECUTION_REGISTRY_ROOT+'/registry.sqlite'
  const file = path.resolve(root,logical)
  const stable = () => {
    assert(!fs.existsSync(file+'-wal') && !fs.existsSync(file+'-shm'),'weather_boundary_registry_changed')
    return baselineSha256(createEvolutionInputReader(root).read(logical))
  }
  const digest = stable()
  const uri = pathToFileURL(fs.realpathSync(file))
  uri.search = '?mode=ro&immutable=1'
  const rows = weatherTaskRows(uri.href,task)
  assert.equal(stable(),digest,'weather_boundary_registry_changed')
  if (!rows.length) return {matched:false}
  const [row] = rows
  assert(rows.length === 1 && row.task_id === task.taskId && row.run_id === task.runId &&
    row.current_sha256 === row.transaction_sha && ['prepared','committed'].includes(row.status) &&
    Number.isSafeInteger(row.registry_revision) && row.registry_revision > 0,'weather_boundary_registry_unverified')
  return {matched:true,registryRevision:row.registry_revision,transactionState:row.status}
}

// The CLI can describe a closed disposition but must never return writer
// options, invoke recovery, or treat the task as weather execution authority.
async function inspectBoundaryReport(repair) {
  const stopped = {mayRun:false}
  if (!repair.intent || !repair.boundary) {
    return {...stopped,status:repair.status === 'unavailable' ? 'unavailable' : 'blocked',reason:repair.reason}
  }
  const {task} = repair.boundary
  const closed = repair.candidateRegistration?.status === 'absent'
  try {
    const root = process.cwd()
    const missing = closed && ![task.terminalEvidencePath,task.taskCapsulePath].some(name =>
      fs.lstatSync(path.join(root,name),{throwIfNoEntry:false}))
    if (missing && !fs.existsSync(path.join(root,CURRENT_EXECUTION_REGISTRY_PATH)))
      return {...stopped,status:'unavailable',reason:'weather_boundary_candidate_absent'}
    const bytes = createEvolutionInputReader(root).read(CURRENT_EXECUTION_REGISTRY_PATH,65536)
    const head = JSON.parse(bytes)
    if (missing) {
      if (head.taskId === task.taskId || head.runId === task.runId)
        return {...stopped,status:'blocked',reason:'weather_boundary_output_missing'}
      // The same veto applies when inspecting a restored idle registry.
      // No SQLite open or side file creation is needed for this check.
      if (!head.activeExecution && head.queueStatus !== 'running') checkWeatherPublication(root,task,null)
      return {...stopped,status:'unavailable',reason:'weather_boundary_candidate_absent'}
    }
    // Don't open the contents of an unrelated live execution for diagnostics.
    if (head.activeExecution || head.queueStatus === 'running')
      return {...stopped,status:'blocked',reason:'weather_boundary_registry_busy'}
    // The shared registry reader uses SQLite readOnly. On a closed WAL database
    // even that open can create -shm and -wal. Leave the directory untouched.
    const db = path.join(root,CURRENT_EXECUTION_REGISTRY_ROOT,'registry.sqlite')
    if (!fs.existsSync(db+'-wal') && !fs.existsSync(db+'-shm') && fs.existsSync(db)) {
      return {...stopped,status:'unavailable',reason:'weather_boundary_registry_wal_not_open',
        indexOnly:closedBoundaryIndex(root,task)}
    }
    for (const name of [db,db+'-shm',db+'-wal']) {
      const stat = fs.lstatSync(name,{throwIfNoEntry:false})
      if (!stat) return {...stopped,status:'unavailable',
        reason:name === db ? 'weather_boundary_registry_missing' : 'weather_boundary_registry_wal_not_open'}
      assert(stat.isFile() && stat.nlink === 1,'weather_boundary_registry_unverified')
    }
    const result = closed ? await observeWeatherBoundary(repair.intent,true) : await prepareWeatherBoundaryTask(repair.intent)
    const {status,taskId,registryRevision,transactionId,registryRead,registryError} = result
    assert.equal(taskId,task.taskId)
    const report = {...stopped,status,taskId,registryRevision}
    if (transactionId) report.transactionId = transactionId
    if (status === 'recovery_required') Object.assign(report,{registryRead,registryError})
    if (result.missing) report.missing = result.missing.map(file => file === task.taskCapsulePath ? 'capsule' : 'terminal')
    return report
  } catch (error) {
    if (['ENOENT','EPERM','EACCES','EIO','EBUSY'].includes(error.code))
      return {...stopped,status:'unavailable',reason:'weather_boundary_registry_unreadable'}
    const code = error.message?.split('\n',1)[0]
    const reason = /^weather_boundary_[a-z_]+$/.test(code) ? code : 'weather_boundary_registry_unverified'
    return {...stopped,status:'blocked',reason}
  }
}

async function inspectRepairReport(handoff) {
  const repair = inspectRepair(undefined,handoff)
  if (repair.evidenceIssue) {
    repair.status = 'rejected'
    repair.reason = repair.evidenceIssue
  }
  return {...repair,boundaryTask:await inspectBoundaryReport(repair)}
}

// The frozen handoff reader verifies the Store, ledger and native exit. The
// service's stdout separately identifies which business receipt it returned.
export async function inspectScheduledServiceHandoff(...args) {
  assert.equal(args.length, 0, 'fixed scheduled service inspection takes no arguments')
  const {handoff, inspectSavedInput} = await openScheduledWeatherHandoff()
  const {completed, terminal} = handoff.evidence
  const {read} = createEvolutionInputReader(process.cwd())
  function boundJson(ref, maximumBytes = 65536) {
    const bytes = read(ref.path, maximumBytes)
    assert.equal(baselineSha256(bytes), ref.sha256, 'service evidence changed during readback')
    return JSON.parse(bytes)
  }
  const end = boundJson(completed), exit = boundJson(terminal)
  const report = async serviceReturn => {
    const archivedExecution = readArchivedExecution(boundJson,handoff,end)
    const archivedWorkerUsage = readArchivedWorkerUsage(boundJson,handoff)
    const weatherRepair = await inspectRepairReport(handoff)
    // The registry read can yield while the live head or memory changes.
    // Leave the existing bounded input recheck as the final read.
    const nextWeatherInput = await inspectSavedInput()
    return {...handoff, serviceReturn, archivedExecution, archivedWorkerUsage, nextWeatherInput, weatherRepair}
  }
  const stdoutPath = path.posix.join(path.posix.dirname(terminal.path), 'stdout.log')
  let stdout
  try {
    stdout = read(stdoutPath, 4096)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return report({status:'unavailable', reason:'service_stdout_missing'})
  }
  assert.equal(stdout.length, exit.writtenBytes.stdout, 'incomplete service stdout')
  assert.equal(stdout.length, exit.attemptedBytes.stdout, 'truncated service stdout')
  assert.deepEqual(JSON.parse(stdout), completed, 'service stdout identifies a different completion receipt')

  const restored = end.recovered
  assert(Number.isSafeInteger(restored.pid) && restored.pid > 0 && restored.pid !== exit.processId, 'expected independent status process')
  assert.equal(restored.mode, 'production')
  assert.deepEqual(restored.before, end.after, 'status process read a different Store head')
  const finalWeather = handoff.predecessor.finalCommit
  assert.deepEqual(restored.head, {businessKey:finalWeather.businessKey, eventSha256:finalWeather.eventSha256}, 'status process read a different event')
  assert.equal(restored.historyValueSha256, finalWeather.historyValueSha256, 'status process read different weather history')
  assert.deepEqual(restored.usage, end.usage, 'status process read different service accounting')
  assert.equal(restored.logicalTimeEarnedDuringDowntime, 0, 'status process credited offline time')
  // The original work record independently binds the day-30 completion. A
  // rewritten completion and a matching replacement stdout cannot corroborate each other.
  let archived
  try {
    archived = boundJson(originalReadback, 128 * 1024)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return report({status:'unavailable', reason:'original_service_readback_missing'})
  }
  assert.deepEqual(archived.terminal, completed, 'completion differs from original service work record')
  return report({status:'verified', outcome:end.status, serverPid:exit.processId,
    statusReaderPid:restored.pid, committedTick:restored.before.tick, logicalTimeEarnedDuringDowntime:restored.logicalTimeEarnedDuringDowntime,
    stdout:{path:stdoutPath, sha256:baselineSha256(stdout), bytes:stdout.length}})
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2)
    let result
    if (args.length === 0) {
      result = await inspectScheduledServiceHandoff()
    } else if (args.length === 1 && args[0] === '--prepare-weather-memory') {
      const {prepareCurrentWeatherMemory} = await import('./lib/world-weather-memory-checkpoint.mjs')
      result = await prepareCurrentWeatherMemory()
    } else if (args.length === 1 && args[0] === '--verify-weather-memory') {
      const {inspectCurrentWeatherMemory} = await import('./lib/world-weather-memory-checkpoint.mjs')
      result = await inspectCurrentWeatherMemory()
      assert.equal(result.status, 'verified', 'current weather memory has not been prepared')
    } else if (args.length === 1 && args[0] === '--inspect-weather-input') {
      const {inspectCurrentWeatherInput} = await import('./lib/world-weather-memory-checkpoint.mjs')
      result = await inspectCurrentWeatherInput()
    } else if (args.length === 1 && args[0] === '--verify-continuation-cpu') {
      result = await verifyContinuationWeatherCpu()
    } else {
      throw new Error('expected no arguments, --verify-continuation-cpu, --prepare-weather-memory, --verify-weather-memory or --inspect-weather-input')
    }
    console.log(JSON.stringify(result, null, 2))
  } catch (error) {
    const rejection = {status:'handoff_inspection_rejected',error:error.message}
    // An unavailable historical qualification must not turn a service refusal
    // into success. The independently bound offline diagnosis can still be read.
    if (process.argv.length === 2) rejection.weatherRepair = await inspectRepairReport()
    console.error(JSON.stringify(rejection))
    process.exitCode = 1
  }
}
