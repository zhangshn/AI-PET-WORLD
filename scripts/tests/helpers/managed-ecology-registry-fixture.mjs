import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {CURRENT_EXECUTION_REGISTRY_PATH, readCurrentExecutionRegistry, finalizePreparedCurrentExecutionRegistryAdvance, initializeCurrentExecutionRegistry, prepareCurrentExecutionRegistryAdvance} from '../../../src/server/ai-painter-current-execution-registry.mjs'
import {verifyCpuRegistryFixtureAcknowledgement} from '../../lib/cpu-negative-input-inspector.mjs'
import {writeExclusiveEvidence} from '../../lib/exclusive-evidence-write.mjs'

function binding(logical, bytes) {
  return {path: logical, sha256: createHash('sha256').update(bytes).digest('hex')}
}

export function fixtureWrite(root, logical, value) {
  const target = path.resolve(root, logical)
  const relative = path.relative(root, target)
  assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative))
  fs.mkdirSync(path.dirname(target), {recursive: true})
  const bytes = Buffer.from(JSON.stringify(value) + '\n')
  fs.writeFileSync(target, bytes)
  return binding(logical, bytes)
}

// The owner holds the SQLite connection throughout the child's registry transaction.
export async function acquireManagedRegistryKeeper(root, context, {
  inside, fileBinding, readBound, validateCpuRegistryFixtureLeaseRequest,
}, projectRoot = process.cwd()) {
  const physical = file => inside(projectRoot, file)
  const name = path.basename(root)
  const logical = path.relative(projectRoot, root).split(path.sep).join('/')
  const stat = fs.lstatSync(root, {bigint: true})
  assert.ok(stat.isDirectory() && !stat.isSymbolicLink())
  const request = {
    schema: 'cpu-registry-fixture-keeper-request-v1', ...context, name, root: logical,
    rootIdentity: `${stat.dev}:${stat.ino}`,
  }
  delete request.entryRoot
  validateCpuRegistryFixtureLeaseRequest(context, request)

  function writeMessage(file, value) {
    const bytes = Buffer.from(JSON.stringify(value) + '\n')
    assert.ok(bytes.length <= 8192)
    writeExclusiveEvidence(physical(file), bytes)
    return binding(file, bytes)
  }

  const prefix = context.entryRoot + '/sqlite-keeper-'
  const childRequest = writeMessage(prefix + 'request-' + name + '.json', request)
  const requestReady = physical(prefix + 'request-' + name + '.ready')
  writeExclusiveEvidence(requestReady, Buffer.alloc(0))
  const ackPath = prefix + 'ack-' + name
  const ackReady = physical(ackPath + '.ready')
  const deadline = Date.now() + 5000
  while (!fs.existsSync(ackReady)) {
    assert.ok(Date.now() < deadline, 'same-call SQLite keeper acknowledgement deadline')
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  const notify = fs.lstatSync(ackReady, {bigint: true})
  assert.ok(notify.isFile() && !notify.isSymbolicLink() && notify.size === 0n)
  const acknowledgement = fileBinding(projectRoot, ackPath + '.json')
  const ack = JSON.parse(readBound(projectRoot, acknowledgement))
  verifyCpuRegistryFixtureAcknowledgement({ack, context, request, childRequest, requestReady, root, resolvePath: physical})
  writeMessage(prefix + 'consumed-' + name + '.json', {
    schema: 'cpu-registry-fixture-keeper-consumed-v1', ...context, name, root: logical,
    rootIdentity: request.rootIdentity, childRequest, acknowledgement, identities: ack.identities, nativeAuthorityClaimed: false,
  })
}

export async function initializeManagedRegistry(root, context, readers) {
  await acquireManagedRegistryKeeper(root, context, readers)
  const candidate = fixtureWrite(root, 'fixture/candidate.json', {
    schemaVersion: 'stage4-post-decode-bounded-candidate-v1', status: 'cpu_inactive_candidate_planned_not_implemented',
  })
  const terminal = fixtureWrite(root, 'fixture/planning-terminal.json', {
    schemaVersion: 'stage4-post-decode-failure-bounded-planning-terminal-v1', executionState: 'completed',
    status: 'bounded_candidate_planning_completed', planningRunId: 'isolated-cpu-plan', nextAction: 'cpu-fixture-only', candidate,
  })
  const capsule = fixtureWrite(root, 'fixture/planning-capsule.json', {
    schemaVersion: 'ai-painter-local-task-capsule-v2', latestTerminal: terminal,
  })
  const latest = fixtureWrite(root, 'fixture/formal/phase-terminal.json', {
    schemaVersion: 'stage4-post-decode-object-rgb-stage0-terminal-v1', executionState: 'completed',
    status: 'post_decode_object_rgb_stage0_real_visual_failure', runId: 'isolated-historical-fixture',
  })
  fixtureWrite(root, 'fixture/formal/execution-state.json', {status: 'completed'})
  fixtureWrite(root, 'fixture/formal/machine-review.json', {status: 'fixture_only'})
  fixtureWrite(root, 'fixture/formal/training-output/progress.json', {status: 'fixture_only'})
  const initial = await initializeCurrentExecutionRegistry({
    projectRoot: root, currentTaskCapsulePath: capsule.path, currentTaskTerminalPath: terminal.path,
    currentCandidatePath: candidate.path, latestTrainingTerminalPath: latest.path, archivedEvidenceNamespaces: [],
  })
  assert.equal(initial.ok, true)
  return initial
}

export function buildRegistryFixtureOptions(capabilityVersion, root, fixture, initial, evidence, {state = 'completed', activeExecution = null} = {}) {
  const {runId, packageId} = fixture.plan
  const packageBinding = fixtureWrite(root, fixture.packageBinding.path, {fixtureKind: 'isolated-package-not-production', runId})
  const terminal = fixtureWrite(root, 'fixture/action-terminal.json', {...evidence, executionPackage: packageBinding})
  const capsule = fixtureWrite(root, 'fixture/action-capsule.json', {
    schemaVersion: 'ai-painter-local-task-capsule-v1', integrity: {status: 'verified'},
    evidence: [
      {...terminal, kind: 'actual_action_terminal', sha256Verified: true},
      {...packageBinding, kind: 'isolated_execution_package', sha256Verified: true},
    ],
  })
  return {
    projectRoot: root, capabilityVersion, packageId, runId, taskId: runId,
    taskKind: 'ecology_gradient_failure_diagnostic', taskGoal: 'CPU-only isolated registry contract verification; no production execution.',
    lifecycleStage: 'dry_single_world_256x192', executionState: state,
    activity: state === 'executing' ? 'diagnostic_gpu_qualification_pending' : 'diagnostic_fixture_terminal',
    queueStatus: state === 'executing' ? 'running' : state === 'package_materialized' ? 'ready' : state,
    nextMachineAction: state === 'package_materialized' ? runId : null,
    taskCapsulePath: capsule.path, terminalEvidencePath: terminal.path, activeExecution,
    expectedPreviousRegistryRevision: initial.registry.registryRevision, expectedPreviousRegistrySha256: initial.registrySha256,
    _testHooks: {currentProcessIdentity: 'explicit-isolated-cpu-writer'},
  }
}

export function actualCpuProcessIdentity() {
  const command = "$ErrorActionPreference='Stop'\n$p=Get-CimInstance -ClassName Win32_Process -Filter 'ProcessId = " + process.pid + "' -ErrorAction Stop\n$p.CreationDate.ToUniversalTime().ToString('o')"
  const result = process.platform === 'win32'
    ? spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {encoding: 'utf8', windowsHide: true, timeout: 10000})
    : spawnSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], {encoding: 'utf8', timeout: 10000})
  if (result.error) throw result.error
  assert.equal(result.status, 0, String(result.stderr))
  const start = result.stdout.trim()
  assert.ok(start, 'CPU fixture process start time is missing')
  return process.pid + ':' + start
}

export async function publishPrepared(options) {
  const prepared = await prepareCurrentExecutionRegistryAdvance(options)
  assert.equal(prepared.status, 'prepared_not_published')
  const result = await finalizePreparedCurrentExecutionRegistryAdvance({
    projectRoot: options.projectRoot, transactionId: prepared.transactionId, _testHooks: options._testHooks,
  })
  assert.equal(result.ok, true)
  return result
}

export function recordRegistryProof(root, proof) {
  fixtureWrite(root, 'fixture-proof.json', {
    ...proof, fixtureKind: 'actual-isolated-registry-IO-and-SHA-not-production', projectRoot: root,
    publicRegistryCodeMocked: false, readerMocked: false, nativeCalls: 0, gpuCalls: 0, productionRegistryWrites: 0,
  })
}

export async function checkRegistryDispatch({simulate, createRoot, initialize, activeCpuFixture, registryOptions}) {
  const simulation = simulate()
  await simulation.adapters.execute({heartbeat() {}})
  const fixture = simulation.f
  const dispatch = simulation.store.get(fixture.plan.outputRoot + '/dispatched.json')
  const root = createRoot('dispatch')
  const initial = await initialize(root)
  const registryPath = path.resolve(root, CURRENT_EXECUTION_REGISTRY_PATH)
  const before = fs.readFileSync(registryPath)
  const rejections = []
  for (const state of [undefined, 'qualification_pending', 'executing']) {
    const body = {...dispatch}
    if (state === undefined) delete body.executionState
    else body.executionState = state
    const options = registryOptions(root, fixture, initial, body, {state: 'package_materialized'})
    await assert.rejects(prepareCurrentExecutionRegistryAdvance(options), /advanced_terminal_not_completed/u)
    rejections.push({state: state ?? 'missing', error: 'advanced_terminal_not_completed'})
    assert.deepEqual(fs.readFileSync(registryPath), before)
  }
  const active = activeCpuFixture(root, fixture)
  const accepted = await publishPrepared(registryOptions(root, fixture, initial, dispatch, {state: 'executing', activeExecution: active}))
  const read = await readCurrentExecutionRegistry(root)
  assert.equal(read.ok, true)
  assert.equal(read.registry.executionState, 'executing')
  assert.equal(read.registry.activeExecution.executionState, 'executing')
  assert.equal(read.currentTaskTerminal.executionState, 'completed')
  assert.equal(read.currentTaskTerminal.completedAction, 'execution_dispatch_record_only_not_training')
  assert.equal(read.currentTaskTerminal.trainingStarted, false)
  assert.equal(read.currentTaskTerminal.status, 'qualification_pending')
  recordRegistryProof(root, {
    rejections, acceptedRevision: accepted.registry.registryRevision, readerVerified: read.ok,
    activeExecutionState: read.registry.executionState, terminal: read.currentTaskTerminal,
    programSha256: active.programLineage.runner.sha256, processProbe: 'actual-current-CPU-process',
  })
}
