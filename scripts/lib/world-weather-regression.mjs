import assert from 'node:assert/strict'
import fs from 'node:fs'
import {resolve, win32} from 'node:path'
import {coldRunsRoot} from './ai-pet-world-storage.mjs'
import {sameFileRevision, streamedFileSha256} from './streamed-file-sha256.mjs'
import {validateNativeJobReceipt} from './ai-painter-owned-worker-native-v1.mjs'
import {featureSha} from './world-initialized-evolution.mjs'
import {loadLoopRuntime} from './world-evolution-runtime-loader.mjs'
import {isPreMigrationWorldCommit} from './natural-world-store-relocation.mjs'
import {readPowerDailySource} from './natural-world-temporal-data.mjs'
import {buildEvolutionDiagnosticFeatures, createEvolutionInputReader} from './natural-world-evolution-input.mjs'
import {baselineDigest, baselineJson, baselineSha256} from './natural-world-baseline-proof.mjs'
import {
  ENVIRONMENT_EVIDENCE_MANIFEST, ENVIRONMENT_EVIDENCE_MANIFEST_SHA, recomputeEnvironmentHoldout,
} from './world-environment-evidence.mjs'
import {weatherHistoryQuery} from './world-weather-history-selection.mjs'
import {verifyWeatherDatasetRelease} from './world-weather-dataset-release.mjs'

// Fixed comparator used by the four-variable H1/H30 development screen. Bind the
// score plan independently of a worker's own training transform and advance flag.
// This decision only controls entry into offline evaluation. It grants no release.
const DEVELOPMENT_SCORE_SCALE_SHA256 = 'b99efda004b12e2c8dbea5334693f793c444c1103d700a0e274e10005c8a6629'

export function compareWeatherDevelopmentScreen({report, fields, units, reference}) {
  const {normalizer} = reference
  const scaleSha256 = baselineDigest({fields: reference.fields, units: reference.units, normalizer})
  assert.equal(scaleSha256, DEVELOPMENT_SCORE_SCALE_SHA256, 'weather development comparator changed')
  assert.deepEqual(fields, reference.fields, 'weather field order differs')
  assert.deepEqual(units, reference.units, 'weather units differ')
  function vector(values, positive) {
    assert(Array.isArray(values) && values.length === fields.length, 'weather vector dimensions')
    for (const v of values) assert(Number.isFinite(v) && (positive ? v > 0 : v >= 0), 'invalid weather value')
  }
  vector(report.normalizer, true)
  function score(mae, scale) {
    const value = mae.reduce((sum, v, i) => sum + v / scale[i], 0) / fields.length
    assert(Number.isFinite(value), 'nonfinite weather score')
    return value
  }
  const comparison = {}, failed = []
  for (const key of ['H1', 'H30']) {
    const row = report.internal[key]
    const metrics = {}
    for (const name of ['candidate', 'persistence']) {
      const {mae, norm} = row[name]
      vector(mae, false)
      const expected = score(mae, report.normalizer)
      // Allow rounding across Python and JS sums only when checking the receipt.
      assert(Number.isFinite(norm) && norm >= 0 &&
        Math.abs(expected - norm) <= 8 * Number.EPSILON * Math.max(expected, norm), 'inconsistent weather score')
      metrics[name] = score(mae, normalizer.std)
    }
    assert.equal(row.below, row.candidate.norm < row.persistence.norm, 'inconsistent weather comparison')
    const below = metrics.candidate < metrics.persistence
    comparison[key] = {...metrics, below}
    if (!below) failed.push(key)
  }
  assert.equal(report.advance, report.internal.H1.below && report.internal.H30.below, 'inconsistent weather advance')
  return {scaleSha256, comparison, failed, advance: report.advance && failed.length === 0}
}

// Average adjacent-day changes inside each rollout. Never join different origins.
export function summarizeDailyWeatherMovement(trajectories, fields) {
  assert(fields.length === 4 && new Set(fields).size === fields.length)
  const predicted = fields.map(() => 0), observed = fields.map(() => 0)
  let transitions = 0
  for (const series of trajectories) {
    assert(series.predicted.length === series.observed.length && series.predicted.length >= 2)
    for (const [name, totals] of [['predicted', predicted], ['observed', observed]]) {
      let previous
      for (const values of series[name]) {
        assert(Array.isArray(values) && values.length === fields.length)
        for (const [index, value] of values.entries()) {
          assert(Number.isFinite(value))
          if (previous) totals[index] += Math.abs(value - previous[index])
        }
        previous = values
      }
    }
    transitions += series.predicted.length - 1
  }
  assert(transitions > 0)
  return {transitions, fields: Object.fromEntries(fields.map((field, index) => [field, {
    predictedMeanAbsoluteChange: predicted[index] / transitions,
    observedMeanAbsoluteChange: observed[index] / transitions,
  }]))}
}

// Predictive quality depends on the fixed checkpoint and held-out observations.
// The live world, current registry revision and installation of a runtime have separate checks.
export function verifyWeatherRegression(root = process.cwd()) {
  const {read} = createEvolutionInputReader(root)
  const manifestBytes = read(ENVIRONMENT_EVIDENCE_MANIFEST, 65536)
  assert.equal(baselineSha256(manifestBytes), ENVIRONMENT_EVIDENCE_MANIFEST_SHA, 'unrecognized numerical evidence inventory')
  const manifest = baselineJson(manifestBytes)
  const refs = new Map(manifest.refs.map(ref => [ref.path, ref]))
  const verified = new Map()
  function readBound(logicalPath) {
    const ref = refs.get(logicalPath)
    assert(ref && ref.bytes > 0 && ref.bytes <= 4 * 1024 * 1024, 'missing or oversized numerical evidence')
    const raw = read(logicalPath, ref.bytes)
    assert.equal(raw.length, ref.bytes, logicalPath)
    assert.equal(baselineSha256(raw), ref.sha256, logicalPath)
    verified.set(logicalPath, ref)
    return raw
  }
  function evidence(key) { return baselineJson(readBound(manifest.roots[key])) }
  function verifyReference(ref) {
    // A historical Python run recorded two artifacts with the original checkout prefix.
    const prefix = 'F:\\ai-pet-world\\'
    const logical = ref.path.startsWith(prefix) ? ref.path.slice(prefix.length).replaceAll('\\','/') : ref.path
    const raw = readBound(logical)
    assert.equal(ref.sha256, refs.get(logical).sha256)
    if (ref.bytes !== undefined) assert.equal(ref.bytes, raw.length)
  }
  const contract = evidence('evaluationContract'), result = evidence('evaluationResult')
  const training = evidence('modelResult'), trainingContract = evidence('modelContract')
  const dataset = evidence('dataset'), source = evidence('source'), receipt = evidence('sourceReceipt')
  const rights = evidence('sourceQualification')
  for (const ref of [contract.candidateCheckpoint, contract.parentCheckpoint, training.checkpoint,
    training.trainingDataset, trainingContract.trainingDataset, result.predictions, result.rollouts,
    ...contract.codeBindings, ...result.codeBindings, ...Object.values(dataset.sourceBinding),
    rights.sourceRef, rights.rightsRef]) verifyReference(ref)
  const digestOf = key => refs.get(manifest.roots[key]).sha256
  assert.equal(receipt.responseSha256, digestOf('source'))
  assert.equal(result.contractSha256, digestOf('evaluationContract'))
  assert.equal(result.datasetSha256, digestOf('dataset'))
  assert.equal(dataset.contractSha256, result.contractSha256)
  assert.equal(contract.candidateCheckpoint.trainingContractSha256, digestOf('modelContract'))
  assert.equal(training.contractSha256, digestOf('modelContract'))
  assert.equal(contract.candidateCheckpoint.trainingDatasetSha256, digestOf('trainingDataset'))
  const release = verifyWeatherDatasetRelease(root)
  assert.equal(release.checkpointSha256, contract.candidateCheckpoint.sha256)
  assert.equal(release.trainingDatasetSha256, contract.candidateCheckpoint.trainingDatasetSha256)
  const rollouts = evidence('rollouts')
  const metrics = recomputeEnvironmentHoldout({contract, source, receipt, dataset,
    trainingDataset: evidence('trainingDataset'), result, predictions: evidence('predictions'), rollouts})
  assert(Object.values(metrics.conditions).every(v => v === true), 'weather checkpoint failed frozen numerical regression')
  const targets = new Map(dataset.windows.map(row => [row.targetDate, row.target]))
  const dailyMovement = summarizeDailyWeatherMovement(rollouts.trajectories.map(({candidate153}) => ({
    predicted: candidate153.steps.map(step => step.prediction),
    observed: candidate153.steps.map(step => targets.get(step.date)),
  })), contract.source.fields)
  return {scope:'sakaerat_fixed_checkpoint_predictive_regression', modelSha256:release.checkpointSha256,
    datasetReleaseIdentity:release.datasetReleaseIdentity, manifestSha256:ENVIRONMENT_EVIDENCE_MANIFEST_SHA,
    sourcePeriod:[contract.source.start,contract.source.end], evaluationWindows:dataset.windows.length,
    sourceFields:contract.source.fields, metrics, dailyMovement, bindings:[...verified.values()]}
}

const continuationCpuContract = {
  path: 'data/ai-painter/system-governance/sakaerat-weather-continuation-cpu-v6.json',
  sha256: 'b523206a940445f682ec2eca7631287d7ceb1dcc80e93fd103e25eced9f3e107',
  bytes: 9399,
}

function checkCpuProcess({cpu, native, cleanup, reservation, pid, budget, worker, args, interpreter}) {
  const proof = native.proof
  assert(validateNativeJobReceipt({ proof, ownerPid:native.ownerIdentity.pid, bindingBase64:cleanup.bindingBase64,
    ownerClosed:native.ownerClosed, protocolError:native.protocolError, stdoutBytes:native.streamBytes.stdout,
    stderrBytes:native.streamBytes.stderr }), 'invalid native CPU receipt')
  assert(native.liveOwnerCleanupConfirmed && native.cleanupConfirmed && native.guardReleaseConfirmed)
  assert.equal(proof.exitCode, 0)
  assert.deepEqual([cleanup.activeProcessesAfterCleanup, cleanup.rootCreationDateUtc, cleanup.rootPid, cleanup.ownerPid],
    [0, proof.rootCreationDateUtc, pid, proof.ownerPid])
  assert.equal(proof.rootPid, pid)
  const {guard, scope} = JSON.parse(Buffer.from(cleanup.bindingBase64, 'base64').toString('utf8'))
  const argv = ['-I','-X','utf8','-B',win32.resolve(scope, worker.path),...args]
  assert.equal(guard.commandSha256, baselineSha256(JSON.stringify(argv)))
  assert.equal(guard.executableSha256, interpreter.sha256)
  assert.equal(guard.runnerPid, reservation.runnerPid)
  assert.equal(guard.identity, native.guard.identity)
  assert.equal(native.guard.state, 'released_after_confirmed_cleanup')
  assert.deepEqual([budget.cpuAffinityCount, budget.maxProcesses, budget.maxCommittedBytes],
    [cpu.cpuThreads, cpu.maxWorkerProcesses, cpu.maxCommittedBytes])
  assert(budget.peakCommittedBytes > 0 && budget.peakCommittedBytes <= cpu.maxCommittedBytes)
  assert(native.elapsedMs > 0 && native.elapsedMs <= cpu.maxWallMsPerJob)
  assert(Date.parse(cleanup.observedAtUtc) <= reservation.until)
  return guard.identity
}

function verifyCpuReproduction(json, bytes, cpuContract, forecasts, interpreter) {
  const replay = json({
    path: '.runtime/ai-painter/controller-repair-reviews/weather-clone-transactions-307-20261104/native-readback-20261206T083500Z/governed-tail/cpu-qualification/verified.json',
    sha256: '677157082c17164c2eaaa9e748d1dd8ef941be65145ba34b1aa4e4172cef9d88', bytes: 2811,
  })
  const job = json(replay.contract), reserved = json(replay.reservation), sealed = json(replay.output)
  const native = json(replay.native), cleanup = json(replay.observer)
  assert.deepEqual(job.cpuContract, continuationCpuContract)
  assert.equal(job.capabilityVersion, cpuContract.capabilityVersion)
  assert.deepEqual(job.interpreter, interpreter)
  assert.equal(reserved.contract, replay.contract.sha256)
  bytes(job.worker)
  const actualInput = json(job.input)
  assert.deepEqual(actualInput, json(cpuContract.condition).actualInput)
  assert.deepEqual(job.weights, json(cpuContract.model).weights)
  assert.deepEqual([job.maxNativeJobs,job.retries,job.modelForwards,job.formalWorldWrites],
    [1,0,forecasts.length,0])
  assert.deepEqual([sealed.modelForwards,sealed.trainingUpdates,sealed.cuda],[forecasts.length,0,false])
  assert.deepEqual(sealed.days, forecasts.map(day => ({day:day.day, date:day.date.slice(0,4)+'-'+day.date.slice(4,6)+'-'+day.date.slice(6),
    input:day.historySha256, raw:day.raw153, values:day.prediction})))
  const guard = checkCpuProcess({cpu:cpuContract.compute, native, cleanup, pid:sealed.pid, budget:sealed.budget,
    reservation:{runnerPid:reserved.runner, until:reserved.until}, worker:job.worker, args:[replay.contract.sha256], interpreter})
  return {guard, pid:sealed.pid, forwards:sealed.modelForwards, valuesCompared:forecasts.length * 4, peakCommittedBytes:sealed.budget.peakCommittedBytes}
}

// The immutable day-30 receipt anchors the historical audit even after a live Store changes.
async function auditScheduledHistory(root, condition, formalHead) {
  // The runtime code comes from this installation; root selects evidence only.
  const {history} = await loadLoopRuntime(resolve(import.meta.dirname, '../..'))
  const reader = createEvolutionInputReader(root)
  function file(path, limit = 1024 * 1024) {
    const bytes = reader.read(path, limit)
    return {path, bytes, sha256:baselineSha256(bytes)}
  }
  function bound(ref) {
    const source = file(ref.id)
    assert.equal(source.sha256, ref.sha256, ref.id)
    return baselineJson(source.bytes)
  }

  const sidecars = formalHead.path + '.evolution/'
  function readSidecar(ref) {
    const side = file(sidecars + ref.name)
    assert.equal(side.sha256, ref.fileSha256, ref.name)
    assert.equal(side.bytes.length, ref.bytes, ref.name)
    return side
  }
  const terminal = condition.before.tick
  assert.equal(terminal, 30)
  let saved = file(sidecars + condition.head.businessKey + '.' + formalHead.sha256 + '.record.json')
  assert.equal(saved.sha256, formalHead.sha256)
  const commits = []
  for (let day = terminal; day >= 0; day--) {
    const record = baselineJson(saved.bytes)
    assert.equal(record.tick, day)
    const {businessKey, eventSha256} = record.worldState.payload.environment.evolution.commit
    // These 31 pre-relocation commits have individually registered marker hashes.
    // The authenticated marker binds the names, lengths and hashes of its three sidecars.
    const markerFile = file(sidecars + businessKey + '.' + eventSha256 + '.commit.json', 65536)
    assert(isPreMigrationWorldCommit(formalHead.path, day, markerFile.sha256), 'unregistered scheduled history marker')
    const marker = baselineJson(markerFile.bytes)
    assert.deepEqual([marker.state, marker.identity, marker.businessKey, marker.eventSha256],
      ['committed', condition.identity, businessKey, eventSha256])
    assert(readSidecar(marker.next).bytes.equals(saved.bytes), 'scheduled history record differs from next state')
    const event = baselineJson(readSidecar(marker.event).bytes)
    const receipt = baselineJson(file(sidecars + businessKey + '.receipt.json', 65536).bytes)
    assert.deepEqual(receipt, {schemaVersion:'world-evolution-receipt-v1', identity:condition.identity, businessKey,
      eventId:event.eventId, eventSha256, fileSha256:saved.sha256, recordContentSha256:record.recordContentSha256,
      tick:day, stateVersion:record.stateVersion, eventCursor:record.eventCursor, transportOnly:true, productionReady:false})
    assert.deepEqual(event.identity, condition.identity)
    commits[day] = {record, event, receipt}
    saved = readSidecar(marker.before)
    assert.equal(saved.sha256, event.before.expectedFileSha256)
  }
  const policyRef = commits[terminal].event.policyRef, policy = bound(policyRef)
  const cfg = bound(policy.executionPolicyRef)
  assert.deepEqual(policy.identity, condition.identity)
  assert.deepEqual(cfg.identity, condition.identity)
  assert.equal(cfg.policyPath, policyRef.id)
  assert.equal(cfg.validatedForecastDays, terminal)
  const {maxEvents, maxBytes, minimumContextEvents, selectorId, summaryMode} = policy.historyPolicy
  assert.equal(selectorId, 'seven-completed-daily-rows')
  assert.equal(summaryMode, 'none')
  const limits = {maxEvents, maxBytes, minimumContextEvents}
  const maintenance = commits[0].event
  const [archiveRef, receiptRef] = maintenance.externalInputRefs
  const archive = file(archiveRef.id)
  assert.equal(archive.sha256, archiveRef.sha256)
  const archiveDays = buildEvolutionDiagnosticFeatures(readPowerDailySource(archive.bytes, bound(receiptRef), {
    start:'20200101', end:'20200131', latitude:14.5078, longitude:101.895, returnedCoordinates:[101.895,14.508],
  }))
  const windows = []
  for (let day = cfg.origin.tick + 1; day <= terminal; day++) {
    const {event} = commits[day]
    assert.deepEqual(event.policyRef, policyRef)
    assert.deepEqual(event.historyInputRef, event.evidence.inputRef)
    const input = bound(event.historyInputRef), output = bound(event.evidence.outputRef)
    const prior = commits[day - 1]
    const {tick, stateVersion, eventCursor, worldFactsPayloadSha256, statePayloadSha256, recordContentSha256} = prior.record
    assert.deepEqual(input.before, {tick, stateVersion, eventCursor, fileSha256:prior.receipt.fileSha256,
      worldFactsPayloadSha256, statePayloadSha256, recordContentSha256})
    assert.deepEqual(input.head, {businessKey:prior.event.businessKey, eventSha256:prior.event.eventSha256})
    assert.deepEqual([input.originalCutoffUtc, input.maximumValidatedForecastDays], [cfg.originalCutoffUtc, terminal])
    assert.deepEqual([input.modelSha256, output.checkpointSha256], [policy.modelRef.sha256, policy.modelRef.sha256])
    assert.deepEqual(input.identity, condition.identity)
    assert.deepEqual(input.interval, event.interval)
    assert.deepEqual(input.fieldOrder, archiveDays.fieldOrder)
    assert.deepEqual(input.units, archiveDays.units)
    assert.deepEqual(output.values, commits[day].record.worldState.payload.environment.evolution.weather.values)
    assert.deepEqual([output.modelForwards, output.trainingUpdates], [1, 0])
    assert.equal(input.rows.length, 7)
    assert.deepEqual(input.history, input.rows.map(row => row.values))
    assert.equal(featureSha(input.history), input.historyValueSha256)
    assert.equal(output.inputSha256, event.historyInputRef.sha256)
    assert.equal(output.historyValueSha256, input.historyValueSha256)
    const events = []
    input.rows.forEach((row, index) => {
      const tick = day - input.rows.length + index, origin = row.provenance
      if (tick <= 0) {
        assert.equal(origin.kind, tick === 0 ? 'committed_archival_seed' : 'archival_context')
        assert.equal(origin.archive.sha256, archiveRef.sha256)
        assert.equal(origin.receipt.sha256, receiptRef.sha256)
        assert.equal(origin.archive.path, archiveRef.id)
        assert.equal(origin.receipt.path, receiptRef.id)
        assert.equal(row.period.durationSeconds, cfg.clock.stepSeconds)
        assert.deepEqual(row.values, archiveDays.values[6 + tick])
        assert.equal(row.period.logicalStartUtc, new Date(archiveDays.periods[6 + tick].startUtc).toISOString())
        assert.equal(row.period.logicalEndUtc, new Date(archiveDays.periods[6 + tick].endUtc).toISOString())
        if (tick < 0) return
      } else {
        assert.equal(origin.kind, 'committed_model_weather')
        assert.equal(origin.tick, tick)
        assert.equal(origin.fileSha256, commits[tick].receipt.fileSha256)
        assert.deepEqual(row.values, commits[tick].record.worldState.payload.environment.evolution.weather.values)
        assert.deepEqual(row.period, commits[tick].event.interval)
        const previous = commits[tick].event
        assert.equal(origin.previousEventSha256, previous.previousEventSha256)
        for (const name of ['input','output','model','capability']) {
          const ref = previous.evidence[name + 'Ref']
          assert.deepEqual(origin[name], {path:ref.id, sha256:ref.sha256})
        }
        assert.deepEqual(origin.reasonRefs, previous.reasonRefs)
      }
      const originalEvent = commits[tick].event
      assert.equal(origin.worldId, condition.identity.worldId)
      assert.equal(origin.eventSha256, originalEvent.eventSha256)
      assert.equal(origin.businessKey, originalEvent.businessKey)
      events.push(originalEvent)
    })
    const selection = weatherHistoryQuery(condition.identity, limits, events, commits[day - 1].event)
    let status = 'within_event_budget'
    try {
      assert.equal(history.validateWorldEvolutionHistory(selection).status, 'chain_matches_supplied_anchors')
    } catch (error) {
      if (error.message !== 'world_history_invalid:event_budget' || events.length <= maxEvents) throw error
      status = 'exceeds_event_budget'
    }
    windows.push({day, selectedEvents:events.length, externalRows:input.rows.length-events.length,
      status, inputSha256:event.historyInputRef.sha256})
  }
  return {status:'audited', policy:policyRef, maxEvents, maxBytes, summaryMode, windows,
    withinEventBudget:windows.filter(window => window.status === 'within_event_budget').length,
    overEventBudget:windows.filter(window => window.status === 'exceeds_event_budget').length}
}

// The current lifecycle is read separately from the immutable CPU experiment.
// An older evidence set may contain the experiment without a lifecycle decision.
function readContinuationLifecycle(read, json, version) {
  const dir = '.runtime/ai-painter/capability-lifecycle/' + version + '/'
  let state, last
  try {
    state = baselineJson(read(dir + 'state.json', 65536))
    const rows = read(dir + 'event-ledger.jsonl', 65536).toString('utf8').trim().split('\n')
    last = JSON.parse(rows.at(-1))
  } catch (error) {
    if (error.code === 'ENOENT') return {state:null, evidence:null, reason:'lifecycle_evidence_missing'}
    throw error
  }
  assert.equal(state.schemaVersion, 'ai-painter-capability-lifecycle-state-v1')
  assert.equal(state.capabilityVersion, version)
  assert.equal(last.schemaVersion, 'ai-painter-capability-lifecycle-event-v1')
  assert.deepEqual([last.capabilityVersion, last.sequence, last.state], [version, state.sequence, state.state])
  try {
    assert.deepEqual(baselineJson(read(dir + 'phase-terminal.json', 65536)), state, 'terminal lifecycle differs from current state')
  } catch (error) {
    if (error.code !== 'ENOENT' || state.state === 'rejected') throw error
  }
  if (state.sequence === 0) {
    assert.deepEqual([state.state, state.latestEvidence, last.evidenceSha256], ['change_candidate', null, null])
    return {state:state.state, evidence:null}
  }
  assert(Number.isSafeInteger(state.sequence) && state.sequence > 0)
  assert.match(state.state, /^[a-z0-9_]+$/u)
  const name = 'evidence/' + String(state.sequence).padStart(3, '0') + '-' + state.state + '.json'
  assert.equal(state.latestEvidence.path, name)
  assert.equal(state.latestEvidence.sha256, last.evidenceSha256)
  const evidence = {path:dir + name, sha256:last.evidenceSha256}
  const decision = json(evidence)
  assert.equal(decision.schemaVersion, 'ai-painter-capability-stage-evidence-v1')
  assert.deepEqual([decision.capabilityVersion, decision.targetState], [version, state.state])
  if (state.state === 'rejected') {
    assert.equal(state.releaseIdentity, null)
    assert.equal(decision.status, 'failed')
    return {state:state.state, evidence, failureCodes:decision.failureCodes}
  }
  return {state:state.state, evidence}
}

// The private V6 execution pinned the handoff reader that preceded road maintenance.
function verifyContinuationProgram(ref, bytes) {
  if (ref.path !== 'scripts/lib/world-weather-handoff.mjs') return bytes(ref)
  assert.match(ref.sha256, /^[a-f0-9]{64}$/u)
  const file = resolve(coldRunsRoot, 'sakaerat-weather-300-continuation-v6', 'historical-sources', ref.sha256 + '.bin')
  const stat = fs.lstatSync(file, {bigint:true, throwIfNoEntry:false})
  if (!stat) return bytes(ref)
  assert.equal(fs.realpathSync(file), file)
  assert(stat.isFile() && stat.nlink === 1n && stat.size === BigInt(ref.bytes), 'invalid archived handoff source')
  assert.equal(streamedFileSha256(file), ref.sha256, 'archived handoff source digest differs')
  assert(sameFileRevision(stat, fs.lstatSync(file, {bigint:true})) && fs.realpathSync(file) === file)
}

// Re-read the isolated CPU runs. This verifier never starts a worker or opens the live Store for writing.
export async function verifyContinuationWeatherCpu(root = process.cwd()) {
  const {read} = createEvolutionInputReader(root)
  function bytes(ref) {
    const raw = read(ref.path, ref.bytes ?? 4 * 1024 * 1024)
    assert.equal(baselineSha256(raw), ref.sha256, ref.path)
    if (ref.bytes !== undefined) assert.equal(raw.length, ref.bytes, ref.path)
    return raw
  }
  const json = ref => baselineJson(bytes(ref))
  const c = json(continuationCpuContract), execution = json(c.privateExecution), result = json(c.committedResult)
  const condition = json(c.condition).actualInput, model = json(c.model), inference = json(execution.inference)
  const [parent, anomaly, gain] = model.weights
  bytes(parent)
  const calibration = json(gain)
  assert.deepEqual(calibration.parent, parent)
  assert.deepEqual(calibration.anomalyWeights, anomaly)
  assert.deepEqual(json(anomaly).fieldOrder, c.fieldOrder)
  assert.deepEqual([inference.weights, inference.calibration, inference.gain], model.weights)
  assert.equal(calibration.developmentWindowsForFit, 0)
  assert(calibration.gain > 0 && calibration.gain < 1)
  for (const ref of [...model.programs, ...inference.programs, inference.guardCode, inference.worker, execution.worker,
    execution.driver]) bytes(ref)
  for (const ref of execution.bindings) verifyContinuationProgram(ref, bytes)
  assert.deepEqual(inference.interpreter, model.interpreter)
  const dataset = json(c.datasetRelease)
  assert.equal(dataset.checkpointSha256, parent.sha256)
  assert.equal(verifyWeatherDatasetRelease(root).datasetReleaseIdentity, dataset.datasetReleaseIdentity)
  const oracle = json(c.comparison).caseB
  assert.deepEqual(oracle.formalStore, result.formalHead)
  assert.deepEqual(execution.identity, c.identity)
  assert.deepEqual(condition.identity, c.identity)
  assert.deepEqual([execution.version, model.version, result.version], Array(3).fill(c.capabilityVersion))
  assert.deepEqual(result.contract, c.privateExecution)
  const days = Array.from({length:c.lastDay - c.firstDay + 1}, (_, i) => c.firstDay + i)
  for (const series of [c.launches, result.measured, oracle.privateForecast]) assert.deepEqual(series.map(s => s.day), days)

  const privatePolicy = json(result.policy)
  assert.deepEqual(privatePolicy.identity, c.identity)
  assert.deepEqual([privatePolicy.executionPolicyRef.id, privatePolicy.executionPolicyRef.sha256],
    [c.privateExecution.path, c.privateExecution.sha256])
  // Old CPU receipts can be verified independently of the additional scheduled-event archive.
  let scheduled
  try {
    scheduled = await auditScheduledHistory(root, condition, result.formalHead)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    scheduled = {status:'unverifiable', reason:'scheduled_history_evidence_missing'}
  }
  assert.equal(privatePolicy.historyPolicy.selectorId, 'seven-completed-daily-rows')
  assert.equal(privatePolicy.historyPolicy.summaryMode, 'none')
  assert(Number.isSafeInteger(privatePolicy.historyPolicy.maxEvents) && privatePolicy.historyPolicy.maxEvents > 0)
  const privateWindows = []
  const guards = new Set()
  const window = condition.history.map(row => ({ tick:row.tick, values:row.values, fileSha256:row.fileSha256,
    eventSha256:row.eventSha256, businessKey:row.businessKey }))
  assert.equal(window.length, c.historyDays)
  assert.equal(window.at(-1).fileSha256, oracle.formalStore.sha256)
  let peakCommittedBytes = 0
  for (const [i, measured] of result.measured.entries()) {
    const day = days[i], launch = c.launches[i], expected = oracle.privateForecast[i]
    const input = json(measured.input), output = json(measured.output), reservation = json(launch.reservation)
    const start = new Date(Date.parse(c.originalCutoffUtc) + (day - 1) * c.stepSeconds * 1000)
    const end = new Date(start.valueOf() + c.stepSeconds * 1000)
    assert.deepEqual(input.interval, { logicalStartUtc:start.toISOString(), logicalEndUtc:end.toISOString(), durationSeconds:c.stepSeconds })
    assert.deepEqual(input.identity, c.identity)
    assert.deepEqual(input.before, {tick:day-1, fileSha256:window.at(-1).fileSha256})
    assert.deepEqual(input.fieldOrder, c.fieldOrder)
    assert.deepEqual(input.units, c.units)
    assert.deepEqual(input.history.map(row => ({ tick:row.tick, values:row.values, fileSha256:row.receipt.fileSha256,
      eventSha256:row.receipt.eventSha256, businessKey:row.receipt.businessKey })), window)
    for (const row of input.history) assert.deepEqual(row.receipt.identity, c.identity)
    const eventCount = new Set(input.history.map(row => row.receipt.eventSha256)).size
    assert.equal(eventCount, c.historyDays, 'duplicate continuation history event')
    privateWindows.push({day, selectedEvents:eventCount, inputSha256:measured.input.sha256,
      status:eventCount > privatePolicy.historyPolicy.maxEvents ? 'exceeds_event_budget' : 'within_event_budget'})
    const historyDigest = featureSha(window.map(row => row.values))
    assert.equal(historyDigest, input.historyValueSha256)
    assert.equal(historyDigest, output.historyValueSha256)
    assert.equal(historyDigest, expected.historySha256)
    assert.equal(expected.date, start.toISOString().slice(0,10).replaceAll('-', ''))
    assert.equal(expected.series, c.identity.worldId)
    assert.equal(output.day, day)
    assert.deepEqual(output.raw, expected.raw153)
    assert.deepEqual(output.values, expected.prediction)
    assert.equal(output.inputSha256, measured.input.sha256)
    assert.deepEqual(reservation.input, measured.input)
    assert.equal(reservation.version, c.capabilityVersion)
    assert.equal(reservation.day, day)
    assert.equal(reservation.contract, c.privateExecution.sha256)
    assert.deepEqual(json(launch.claim), {day, pid:output.pid, input:measured.input.sha256, contract:c.privateExecution.sha256})
    assert.deepEqual([output.forwards, output.training, output.cuda], [c.compute.modelForwardsPerDay, c.compute.trainingUpdates, false])
    guards.add(checkCpuProcess({cpu:c.compute, native:json(measured.native), cleanup:json(launch.cleanup),
      reservation:{runnerPid:reservation.pid, until:reservation.until}, pid:output.pid, budget:output.job,
      worker:execution.worker, args:[String(day), c.privateExecution.sha256], interpreter:inference.interpreter}))
    peakCommittedBytes = Math.max(peakCommittedBytes, output.job.peakCommittedBytes)
    const receipt = measured.receipt
    assert.equal(measured.event, receipt.eventSha256)
    assert.deepEqual(receipt.identity, c.identity)
    assert.deepEqual([receipt.tick,receipt.stateVersion,receipt.eventCursor], [day,day+1,day+1])
    window.shift()
    window.push({tick:day, values:output.values, fileSha256:receipt.fileSha256, eventSha256:receipt.eventSha256, businessKey:receipt.businessKey})
  }
  assert.equal(window.at(-1).fileSha256, result.privateHead)
  assert.equal(guards.size, days.length)
  const {guard, ...reproduction} = verifyCpuReproduction(json, bytes, c, oracle.privateForecast, inference.interpreter)
  assert(!guards.has(guard), 'CPU reproduction reused an original native run')
  const denials = json(c.negativeCases)
  assert.deepEqual(denials.worker, execution.worker)
  assert.deepEqual(denials.contract, c.privateExecution)
  assert.deepEqual(denials.outputs.map(r => r.name), ['below','above','argument count','incorrect identity','settled first debit','settled end debit'])
  assert(denials.outputs.every(row => row.exit === 1))
  assert.equal(denials.additionalModelForwards, 0)
  const lifecycle = readContinuationLifecycle(read, json, c.capabilityVersion)
  return { lifecycle,
    historyPolicyAudit:{scope:'retrospective_committed_event_selection', scheduled,
      continuation:{policy:result.policy, maxEvents:privatePolicy.historyPolicy.maxEvents, windows:privateWindows}},
    capabilityVersion:c.capabilityVersion, scope:'isolated_cpu_contract', contract:continuationCpuContract,
    days, reproduction, verifiedForwards:days.length, nativeJobs:guards.size, peakCommittedBytes, rejectedInputs:denials.outputs.length,
    worldId:c.identity.worldId, productionAdmitted:false }
}
