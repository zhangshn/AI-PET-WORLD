import {verifyStoredCpuFixtureCleanup} from './cpu-negative-input-inspector.mjs'
import {createHash, randomUUID} from 'node:crypto'
import path from 'node:path'
import assert from 'node:assert/strict'

// Reuse the bounded CPU review protocol; each adapter supplies its own bindings and audit.
export function createBoundReviewRunner({ json, loadContext, inside, read, auditReviewCore, spawnSync }) {
 return async function runReview(packageBinding,terminalBinding,{root=process.cwd()}={}){
 const started=Date.now(),spec=json(root,packageBinding)
 const ready=loadContext({projectRoot:root,packageIdentity:spec.packageIdentity,capabilityVersion:spec.capabilityVersion,
  outputRoot:spec.outputRoot,inputEvidence:spec.inputEvidence})
 assert.deepEqual(ready.packageBinding,packageBinding)
 assert.equal(terminalBinding.path,ready.plan.outputRoot+'/worker-terminal.json');read(root,terminalBinding)
 const remaining=120000-(Date.now()-started)-1000
 assert.ok(remaining>0,'review setup deadline exhausted')
 const result=spawnSync(inside(root,'ml/ai-painter/.venv/Scripts/python.exe'),['-B',inside(root,ready.plan.programBindings.reviewWorker.path),
  '--package',packageBinding.path,'--sha256',packageBinding.sha256,'--terminal',terminalBinding.path,'--terminal-sha256',terminalBinding.sha256],
  {cwd:root,env:{...process.env,CUDA_VISIBLE_DEVICES:'-1'},windowsHide:true,timeout:remaining,maxBuffer:8*1024**2,encoding:'utf8'})
 if(result.error)throw result.error
 assert.equal(result.status,0,result.stderr?.slice(-4096))
 const report=JSON.parse(result.stdout)
 assert.equal(report.path,ready.plan.outputRoot+'/dry-review/cpu-review.json')
 assert.ok(Date.now()-started<120000,'review inference deadline exhausted')
 return auditReviewCore(ready,report)
}
}

export function createObjectSupportPreflight(deps) {
  return async function preflight(context) {
    const ready = deps.loadContext(context)
    const {root, plan, packageBinding} = ready
    const preflightPath = plan.outputRoot + '/preflight.json'
    if (deps.hasOwnPreflight(ready)) {
      const existing = deps.bind(root, preflightPath)
      deps.verifyStoredPreflight(ready, existing)
      return {status: 'passed', preflight: existing, reusedExactOwnPreflight: true}
    }
    deps.write(root, plan.outputRoot + '/preflight-consumed.json', {
      executionPackage: packageBinding, attempt: 1, automaticRetries: 0,
    })
    deps.write(root, plan.outputRoot + '/package.json', deps.createPresentation(ready.input))
    const result = await deps.runNative({
      root, outputRoot: plan.outputRoot, phase: 'cpu', executionPlan: plan,
      executable: deps.inside(root, 'ml/ai-painter/.venv/Scripts/python.exe'),
      args: ['-B', deps.inside(root, plan.programBindings.worker.path), '--preflight',
        '--package', packageBinding.path, '--sha256', packageBinding.sha256],
      onHeartbeat: context.heartbeat,
    })
    assert.ok(deps.hasLiveOwnedProof(result.ownedReceipt))
    const report = JSON.parse(result.stdout)
    assert.equal(report.status, 'own_quality_entry_preflight_passed_not_gpu_qualified')
    assert.equal(report.gpuInitialized, false)
    return deps.withNativeOrdinaryBudget(root, result.ownedReceipt, () => ({
      status: 'passed',
      preflight: deps.write(root, preflightPath, {
        schema: 'object-support-structure-quality-owned-preflight-v1', status: 'passed',
        executionPackage: packageBinding, ownedReceipt: result.receiptBinding,
        programBindings: plan.programBindings, modelBinding: plan.modelBinding,
        gpuQualified: false, gpuInitialized: false,
      }),
    }))
  }
}

export function saveQualificationOnlyTerminal({root, plan, packageBinding}, receipt, admission, deps) {
  return deps.withNativeReceiptBudget(root, receipt, () => deps.write(root, plan.outputRoot + '/qualification-only-terminal.json', {
    schema: 'object-support-structure-quality-pretraining-terminal-v1',
    status: 'qualification_completed_training_not_started', executionState: 'completed',
    capabilityVersion: plan.capabilityVersion, runId: plan.runId, packageId: plan.packageId,
    executionPackage: packageBinding, gpuAcceptance: admission, optimizerStepsGenerator: 0,
    optimizerStepsDiscriminator: 0, trainingStarted: false, checkpointWritten: false, automaticRetries: 0,
    formalStage4QualificationAllowed: false, runtimePublicationAllowed: false,
  }))
}

export function prepareAcceptedCpuPackage({root, requestBinding, acceptance, receipt, started}, deps) {
  const checkDeadline = () => assert.ok(Date.now() - started < 240000, 'CPU preparation deadline')
  return deps.withNativeOrdinaryBudget(root, receipt, async () => {
    checkDeadline()
    const plan = deps.preparePlan({root, requestBinding, finalCpuAcceptance: acceptance})
    const current = await deps.readRegistry(root)
    assert.equal(current.ok, true)
    assert.equal(current.registry.activeExecution, null)
    const candidate = deps.makeInternalCandidate(root, plan)
    checkDeadline()
    const materialized = deps.materialize(candidate, {root, recoverExistingExact: false})
    checkDeadline()
    return {
      schema: 'object-support-structure-quality-preparation-v1', status: 'prepared_training_not_started',
      plan, executionPackage: {path: materialized.packagePath, sha256: materialized.packageSha256},
      cpuAcceptance: acceptance, trainingStarted: false, gpuStarted: false,
      checkpointWritten: false, automaticRetries: 0,
    }
  })
}

export function createObjectSupportReviewPhases(deps, advance) {
  async function review(context) {
    const ready = deps.loadContext(context)
    const {root, plan, packageBinding} = ready
    const terminal = deps.bind(root, plan.outputRoot + '/worker-terminal.json')
    let result = null
    try {
      // The Node driver and its Python child share the retained review job and its budget.
      result = await deps.runNative({
        root, outputRoot: plan.outputRoot + '/dry-review-owned', phase: 'review',
        executionPlan: plan, executable: process.execPath,
        args: [deps.inside(root, plan.programBindings.reviewDriver.path), '--package', packageBinding.path,
          '--sha256', packageBinding.sha256, '--terminal', terminal.path, '--terminal-sha256', terminal.sha256],
        onHeartbeat: context.heartbeat,
      })
      const coreBinding = JSON.parse(result.stdout)
      const core = deps.json(root, coreBinding)
      assert.equal(coreBinding.path, plan.outputRoot + '/dry-review/machine-audit-core.json')
      assert.equal(core.schema, 'object-support-structure-machine-audit-core-v1')
      assert.equal(core.capabilityVersion, plan.capabilityVersion)
      assert.deepEqual(core.executionPackage, packageBinding)
      assert.equal(core.runId, plan.runId)
      assert.equal(core.formalStage4QualificationGranted, false)
      assert.equal(core.runtimePublicationGranted, false)
      return await deps.withNativeReceiptBudget(root, result.ownedReceipt, async () => {
        const audit = deps.write(root, plan.outputRoot + '/dry-review/machine-audit.json', {
          schema: 'object-support-structure-machine-audit-v1', status: core.status,
          runId: plan.runId, packageId: plan.packageId, capabilityVersion: plan.capabilityVersion, executionPackage: packageBinding,
          core: coreBinding, input: core.input, selectedCheckpoint: core.selectedCheckpoint, nativeOwnedReceipt: result.receiptBinding,
          formalStage4QualificationGranted: false, runtimePublicationGranted: false,
        })
        const reviewOutcome = core.status === 'dry_single_world_review_failed_closed' ? 'machine_reviews_failed' : 'machine_reviews_completed'
        return {status: 'passed', reviewOutcome, audit}
      })
    } catch (error) {
      if (deps.cleanupForCurrentCall(error, result?.ownedReceipt)) {
        const owned = error.ownedReceipt ?? result.ownedReceipt
        const capsuleLogical = plan.outputRoot + '/capsule-' + randomUUID() + '.json'
        try {
          await deps.withNativeReceiptBudget(root, owned, async () => {
            const failure = deps.write(root, plan.outputRoot + '/dry-review-owned/review-failure.json', {
              schema: 'object-support-structure-review-failure-v1',
              runId: plan.runId, packageId: plan.packageId, capabilityVersion: plan.capabilityVersion,
              executionPackage: packageBinding, workerTerminal: terminal, status: 'review_execution_failed_closed', executionState: 'failed_closed',
              error: String(error), nativeOwnedReceipt: error.receiptBinding ?? result?.receiptBinding ?? null, automaticRetries: 0,
              formalStage4QualificationGranted: false, runtimePublicationGranted: false,
            })
            await advance(ready, {activeExecution: null, evidence: failure, state: 'failed_closed', activity: 'review_execution_failed_closed', capsuleLogical})
          }, [capsuleLogical])
        } catch (secondary) {
          error.secondaryEvidenceError = String(secondary)
        }
      }
      throw error
    }
  }

  async function adjudicate(context) {
    const ready = deps.loadContext(context)
    const audit = deps.bind(ready.root, ready.plan.outputRoot + '/dry-review/machine-audit.json')
    const body = deps.json(ready.root, audit)
    assert.equal(body.schema, 'object-support-structure-machine-audit-v1')
    assert.deepEqual(body.executionPackage, ready.packageBinding)
    assert.equal(body.formalStage4QualificationGranted, false)
    assert.equal(body.runtimePublicationGranted, false)
    const core = deps.json(ready.root, body.core)
    assert.equal(core.schema, 'object-support-structure-machine-audit-core-v1')
    assert.equal(core.status, body.status)
    for (const key of ['runId', 'packageId', 'capabilityVersion', 'executionPackage', 'input', 'selectedCheckpoint',
      'formalStage4QualificationGranted', 'runtimePublicationGranted']) {
      assert.deepEqual(body[key], core[key])
    }
    deps.read(ready.root, body.nativeOwnedReceipt)
    return {status: 'passed', audit, decision: body.status}
  }

  async function finalize(context) {
    await adjudicate(context)
    const ready = deps.loadContext(context)
    const {root, plan, packageBinding} = ready
    const auditBinding = deps.bind(root, plan.outputRoot + '/dry-review/machine-audit.json')
    const audit = deps.json(root, auditBinding)
    const receipt = deps.requireLiveOwnedReceipt(root, audit.nativeOwnedReceipt)
    assert.equal(receipt.phase, 'review')
    assert.equal(receipt.cleanupConfirmed, true)
    assert.equal(receipt.proof.activeProcessesAfterCleanup, 0)
    assert.ok(receipt.outputAccountingRoots.includes(plan.outputRoot + '/dry-review-owned'))
    assert.ok(receipt.outputAccountingRoots.includes(plan.outputRoot + '/dry-review'))
    const completed = audit.status === 'dry_single_world_numeric_passed_visual_approval_pending'
    assert.ok(completed || audit.status === 'dry_single_world_review_failed_closed', 'unknown machine review state')
    const finalLogical = plan.outputRoot + '/finalization.json'
    const capsuleLogical = plan.outputRoot + '/capsule-' + randomUUID() + '.json'
    return deps.withNativeReceiptBudget(root, receipt, async () => {
      const finalization = deps.write(root, finalLogical, {
        schema: 'object-support-structure-quality-review-terminal-v1', status: audit.status, executionState: completed ? 'completed' : 'failed_closed',
        runId: plan.runId, packageId: plan.packageId, capabilityVersion: plan.capabilityVersion, executionPackage: packageBinding,
        workerTerminal: deps.bind(root, plan.outputRoot + '/worker-terminal.json'), audit: auditBinding, reviewReport: audit.input,
        automaticRetries: 0, formalStage4QualificationGranted: false, runtimePublicationGranted: false,
      })
      await advance(ready, {activeExecution: null, evidence: finalization, state: completed ? 'completed' : 'failed_closed', activity: audit.status, capsuleLogical})
      if (completed) return {status: 'passed', finalization}
      return {status: 'failed', failureKind: 'visual', failureCode: 'dry_review_failed',
        summaryZh: '原审核器拒绝当前场景；本路线结束，不续训、不授予资格。', finalization}
    }, [finalLogical, capsuleLogical])
  }

  return {review, adjudicate, finalize}
}

export function readObjectSupportGpuOutcome(ready, binding, {json, executionRoute}) {
  const {root, plan, packageBinding} = ready
  const gate = json(root, binding)
  assert.equal(binding.path, plan.outputRoot + '/gpu-gate.json')
  assert.equal(gate.schema, 'object-support-structure-quality-all-train-gpu-gate-v1')
  assert.equal(gate.status, 'passed')
  assert.equal(gate.capabilityVersion, plan.capabilityVersion)
  assert.equal(gate.executionProfile, executionRoute(plan.capabilityVersion).EXECUTION_PROFILE)
  assert.equal(gate.runId, plan.runId)
  assert.equal(gate.packageId, plan.packageId)
  assert.deepEqual(gate.executionPackage, packageBinding)
  assert.deepEqual(gate.programBindings, plan.programBindings)
  assert.deepEqual(gate.actualCounts, {
    forwardAttempted: 48, forwardCompleted: 48, generatorAttempted: 240,
    generatorCompleted: 240, discriminatorAttempted: 48, discriminatorCompleted: 48,
  })
  assert.equal(gate.optimizerSteps, 0)
  assert.equal(gate.checkpointLoaded, false)
  assert.equal(gate.checkpointWritten, false)
  assert.equal(gate.deviceIdentity?.ordinal, 0)
  assert.match(gate.deviceIdentity.uuid, /^GPU-/u)
  for (const row of gate.cases) {
    assert.deepEqual(row.proof.callCounts, {
      generatorForwards: 1, generatorForwardCompleted: 1, generatorAutograd: 5, discriminatorAutograd: 1,
    })
    assert.equal(row.proof.optimizerCreated, false)
    assert.equal(row.proof.optimizerUpdates, 0)
  }
  assert.deepEqual(gate.cases.map(row => row.sampleId), json(root, plan.trainSplit).sampleIds)
  assert.equal(gate.cases.length, 48)
  assert.ok(gate.cases.every(row => row.passed === true))
  assert.deepEqual(gate.initialState, gate.finalState)
  assert.deepEqual(gate.initialCpuState, json(root, plan.modelBinding).initialState)
  return gate
}

export function readObjectSupportPreflight(ready, binding, io, workerPath, validateNativeReceipt) {
  const {root, plan, packageBinding} = ready
  const digest = bytes => createHash('sha256').update(bytes).digest('hex')
  assert.equal(binding.path, plan.outputRoot + '/preflight.json')
  const body = io.json(root, binding)
  assert.equal(body.schema, 'object-support-structure-quality-owned-preflight-v1')
  assert.equal(body.status, 'passed')
  assert.equal(body.gpuInitialized, false)
  assert.deepEqual(body.executionPackage, packageBinding)
  assert.deepEqual(body.programBindings, plan.programBindings)
  assert.deepEqual(body.modelBinding, plan.modelBinding)

  const receipt = io.json(root, body.ownedReceipt)
  assert.equal(receipt.phase, 'cpu')
  assert.equal(receipt.cleanupConfirmed, true)
  assert.equal(receipt.processCleanupConfirmed, true)
  assert.equal(receipt.budget.timeoutMs, 240000)
  assert.equal(receipt.budget.outputBytes, 8388608)
  assert.equal(receipt.proof.exitCode, 0)
  assert.equal(receipt.guard.state, 'released_after_live_empty_job')
  assert.equal(receipt.stopReason, null)

  const encoded = receipt.proof.bindingBase64
  const bytes = Buffer.from(encoded, 'base64')
  assert.equal(bytes.toString('base64'), encoded)
  assert.ok(bytes.length <= 65536)
  const descriptor = JSON.parse(bytes)
  const guard = descriptor.guard
  assert.equal(descriptor.scope, path.resolve(root))
  assert.equal(guard.identity, receipt.guard.identity)
  assert.deepEqual(guard.nativeOwnerSource, io.nativeOwnerSourceIdentity())
  assert.equal(guard.helperSha256, plan.programBindings.nativeRunner.sha256)
  assert.equal(guard.executableSha256, plan.runtimeIdentity.python.sha256)
  assert.equal(path.resolve(guard.executable), path.resolve(plan.runtimeIdentity.python.absolutePath))
  const command = ['-B', io.inside(root, workerPath), '--preflight', '--package', packageBinding.path, '--sha256', packageBinding.sha256]
  assert.equal(guard.commandSha256, digest(JSON.stringify(command)))
  assert.equal(descriptor.guardSha256, digest(JSON.stringify(guard)))

  const key = digest(plan.outputRoot).slice(0, 32)
  const namespace = [key.slice(0, 8), key.slice(8, 12), key.slice(12, 16), key.slice(16, 20), key.slice(20)].join('-')
  assert.equal(receipt.guard.nativeEvidenceRoot, '.runtime/ai-painter/owned-worker-guards/' + namespace)
  const started = receipt.guard.nativeEvidenceRoot + '/' + guard.identity + '-started.json'
  assert.equal(guard.startedEvidence, io.inside(root, started))
  assert.deepEqual(io.json(root, io.bind(root, started)), {...guard, ownerPid: receipt.ownerIdentity.pid, commandBinding: encoded})
  assert.deepEqual(descriptor.nativeBuild, receipt.nativeBuild)
  const buildRoot = receipt.guard.nativeEvidenceRoot + '/' + guard.identity + '-native'
  for (const [role, file, expected] of [['snapshot', 'owner.cs', guard.nativeOwnerSource.sha256], ['binary', 'owner.exe', descriptor.nativeBuild.binarySha256]]) {
    assert.equal(descriptor.nativeBuild[role], io.inside(root, buildRoot + '/' + file))
    assert.equal(digest(io.read(root, io.bind(root, buildRoot + '/' + file))), expected)
  }
  assert.equal(validateNativeReceipt({
    proof: receipt.proof, ownerPid: receipt.ownerIdentity.pid, bindingBase64: encoded,
    ownerClosed: receipt.ownerClosed, protocolError: receipt.protocolError,
    stdoutBytes: receipt.streamBytes.stdout, stderrBytes: receipt.streamBytes.stderr,
  }), true)
  return body
}

export function verifyObjectSupportCpuReport(report, request, plan, modelCapability, {binding, validateModelIdentity}) {
  assert.equal(report.schema, 'object-support-structure-quality-entry-cpu-report-v1')
  assert.equal(report.status, 'passed')
  assert.ok(Number.isSafeInteger(report.passed) && report.passed >= 20)
  for (const key of ['failed', 'errors', 'skipped']) assert.equal(report[key], 0)
  assert.equal(report.synthetic, true)
  assert.equal(report.gpuInitialized, false)
  assert.deepEqual(report.actualCalls, {
    moduleForwardCalls: 0, autogradCalls: 0, optimizerConstructionAttempts: 0, optimizerUpdates: 0, cudaInitializationAttempts: 0
  })
  for (const key of ['programBindings', 'configuration', 'runtimeIdentity']) {
    assert.deepEqual(report[key], plan[key])
    assert.deepEqual(request[key], plan[key])
  }

  assert.equal(Object.hasOwn(request, 'modelBinding'), false, 'CPU bootstrap must not import a reference identity')
  assert.equal(request.modelIdentityOutput, plan.outputRoot + '/model-identity.json')
  assert.equal(request.modelCapabilityVersion, modelCapability)
  assert.equal(report.modelBinding.path, request.modelIdentityOutput)
  binding(report.modelBinding)
  if (plan.modelBinding) assert.deepEqual(report.modelBinding, plan.modelBinding)
  validateModelIdentity(report.initialModel)

  assert.equal(request.schema, 'object-support-structure-quality-cpu-request-v1')
  assert.equal(request.runId, plan.runId)
  assert.equal(request.packageId, plan.packageId)
  assert.equal(request.outputRoot, plan.outputRoot + '/cpu-entry')
  assert.equal(report.items.length, report.passed)
  assert.ok(report.items.every(item => item.status === 'passed'))
  return report
}

export function readObjectSupportCpuAcceptance(root, plan, {json, bind, inside, verifyCpuReport}) {
  const acceptance = json(root, plan.finalCpuAcceptance)
  assert.equal(acceptance.schema, 'object-support-structure-quality-final-cpu-acceptance-v1')
  assert.equal(acceptance.status, 'passed')
  assert.deepEqual(acceptance.programBindings, plan.programBindings)
  const report = json(root, acceptance.report)
  verifyCpuReport(report, json(root, report.request), plan)
  assert.deepEqual(report.initialModel, json(root, plan.modelBinding))

  const receipt = json(root, acceptance.ownedReceipt)
  assert.equal(receipt.phase, 'cpu')
  assert.equal(receipt.cleanupConfirmed, true)
  assert.equal(receipt.processCleanupConfirmed, true)
  assert.equal(receipt.ownerClosed, true)
  assert.equal(receipt.proof.exitCode, 0)
  assert.equal(receipt.proof.assignedBeforeResume, true)
  assert.equal(receipt.proof.killOnJobClose, true)
  assert.equal(receipt.proof.activeProcessesAfterCleanup, 0)
  verifyStoredCpuFixtureCleanup({root, plan, receipt, requestBinding: report.request, json, bind, inside})
  return acceptance
}


export function createCheckpointValidator(deps, {requireMidpoint = false} = {}) {
  return async function validate(context) {
    const ready = deps.loadContext(context)
    const terminal = deps.bind(ready.root, ready.plan.outputRoot + '/worker-terminal.json')
    const body = deps.json(ready.root, terminal)
    deps.validateTerminal(body, ready.packageBinding, ready.plan)
    assert.equal(body.status, 'training_completed_review_pending')
    for (const record of body.checkpoints) deps.read(ready.root, record.checkpoint)
    if (requireMidpoint) {
      for (const observation of body.epochObservations) {
        const saved = deps.json(ready.root, observation.artifact)
        const expected = structuredClone(observation)
        delete expected.artifact
        assert.deepEqual(saved, expected, 'midpoint observation bytes/content differ from terminal')
        assert.deepEqual(saved.planBinding, ready.planBinding ?? ready.input.planBinding, 'midpoint observation plan binding differs')
      }
    }
    return {status: 'passed', workerTerminal: terminal}
  }
}

export function createQualificationOnlyPhase(deps, preflight, executeBounded) {
  return async function qualifyOnly(context) {
    const ready = deps.loadContext(context)
    const current = await deps.readRegistry(ready.root)
    assert.equal(current.ok, true)
    assert.equal(current.registry.activeExecution, null, 'concurrent active execution refused')
    assert.equal(deps.hasGpuAcceptance(ready), false, 'GPU qualification cannot be consumed twice')
    assert.equal(deps.hasConsumedQualification(ready), false, 'consumed qualification cannot retry')
    await preflight(context)
    return executeBounded(context, {qualificationOnly: true})
  }
}

export async function recordQualityExecutionFailure(ready, failureContext, deps, advance) {
  const {root, plan, packageBinding} = ready
  const {capabilityVersion, phase, terminal, body, error, lastReceipt, qualificationOnly} = failureContext
  const file = qualificationOnly ? '/qualification-failure.json' : '/execution-failure.json'
  const failure = deps.write(root, plan.outputRoot + file, {
    status: 'failed_closed', executionState: 'failed_closed', phase, runId: plan.runId,
    packageId: plan.packageId, capabilityVersion, executionPackage: packageBinding, workerTerminal: terminal,
    optimizerStepsGenerator: body?.optimizerStepsGenerator ?? null,
    optimizerStepsDiscriminator: body?.optimizerStepsDiscriminator ?? null,
    captureStatus: body?.captureStatus ?? 'capture_incomplete', originalError: body?.originalError ?? null,
    error: String(error), automaticRetries: 0, cleanupConfirmed: deps.cleanupForCurrentCall(error, lastReceipt),
    formalStage4QualificationAllowed: false, runtimePublicationAllowed: false,
  })
  if (deps.cleanupForCurrentCall(error, lastReceipt)) {
    await advance(ready, {
      activeExecution: null, evidence: failure, state: 'failed_closed', activity: 'diagnostic_failed_closed',
      ...(qualificationOnly === undefined ? {} : {qualificationOnly}),
      ...(terminal && !qualificationOnly ? {latestTrainingTerminal: {runId: plan.runId, ...terminal, status: body.status}} : {}),
    })
  }
}

export function recordEcologyReviewFailure(ready, {capabilityVersion, terminal, error, result, owned, capsuleLogical}, deps, advance) {
  const {root, plan, packageBinding} = ready
  return deps.withNativeReceiptBudget(root, owned, async () => {
    const failure = deps.write(root, plan.outputRoot + '/dry-review-owned/review-failure.json', {
      schema: 'ecology-decode1-weight-review-failure-v1', runId: plan.runId, packageId: plan.packageId,
      capabilityVersion, executionPackage: packageBinding, workerTerminal: terminal,
      status: 'review_execution_failed_closed', executionState: 'failed_closed', error: String(error),
      nativeOwnedReceipt: error.receiptBinding ?? result?.receiptBinding ?? null, automaticRetries: 0,
      formalStage4QualificationGranted: false, runtimePublicationGranted: false,
    })
    await advance(ready, {activeExecution: null, evidence: failure, state: 'failed_closed', activity: 'review_execution_failed_closed', capsuleLogical})
  }, [capsuleLogical])
}


export function createCpuAcceptanceFinalizer({
  hasLiveOwnedProof, hasLiveCpuFixtureCleanup, json, verifyCpuReport, validateModelIdentity, withNativeOrdinaryBudget, write,
}) {
  return async function finalizeCpuAcceptance({root, requestBinding, result}) {
    const receipt = result.ownedReceipt
    assert.ok(hasLiveOwnedProof(receipt), 'same live CPU call required')
    assert.equal(receipt.proof?.exitCode, 0)
    assert.equal(receipt.phase, 'cpu')
    assert.ok(hasLiveCpuFixtureCleanup(receipt), 'same retained CPU call must confirm all fixture links removed')
    const request = json(root, requestBinding)
    const reportBinding = JSON.parse(result.stdout)
    const report = json(root, reportBinding)
    assert.equal(reportBinding.path, request.outputRoot + '/cpu-report.json')
    assert.deepEqual(report.request, requestBinding)
    const plan = {...request, outputRoot: request.outputRoot.replace(/\/cpu-entry$/u, '')}
    verifyCpuReport(report, request, plan)
    assert.deepEqual(report.initialModel, validateModelIdentity(json(root, report.modelBinding)))
    return withNativeOrdinaryBudget(root, receipt, () => write(root, plan.outputRoot + '/cpu-acceptance.json', {
      schema: 'object-support-structure-quality-final-cpu-acceptance-v1', status: 'passed',
      programBindings: request.programBindings, report: reportBinding, ownedReceipt: result.receiptBinding,
    }))
  }
}
