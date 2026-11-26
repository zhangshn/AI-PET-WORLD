import test from "node:test"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import {
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import {
  verifyTrainingKernelInputs,
  verifyQualificationKernelInputs,
  verifyKernelInterruptionHost,
  loadRecoveryProfile,
} from "../../lib/ai-painter-owned-worker-reboot-recovery-v1.mjs"
import {
  CURRENT_EXECUTION_REGISTRY_PATH,
  advanceCurrentExecutionRegistry,
  readCurrentExecutionRegistry,
  recoverExpiredActiveExecutionToFailedClosed,
  recoverPreparedCurrentExecutionRegistryAdvance,
} from "../../../src/server/ai-painter-current-execution-registry.mjs"
import {
  withFixture,
  createActiveExecution,
  expireActiveHeartbeat,
  createExpiredActiveRecoveryEvidence,
  baseExpiredRecoveryOptions,
  recoveryHooks,
  hooks,
  writerClaimPath,
  writeJson,
  writeText,
  appendFileAt,
  readJson,
  sha256File,
  absolute,
} from "./execution-registry-fixture.mjs"

export function registerExpiredExecutionRecoveryTests() {
  test("expired active recovery verifies dead process and publishes only failed-closed state", async () => {
    await withFixture(async ({ root, advance }) => {
      const activeExecution = await createActiveExecution(root, {
        ...advance,
        executionState: "preflight",
      })
      const active = await advanceCurrentExecutionRegistry({
        ...advance,
        executionState: "preflight",
        activity: "preflight",
        queueStatus: "running",
        nextMachineAction: null,
        activeExecution,
        _testHooks: hooks(),
      })
      await expireActiveHeartbeat(root, activeExecution)
      const stale = await readCurrentExecutionRegistry(root)
      assert.equal(stale.ok, false)
      assert.equal(stale.errorCode, "registry_active_execution_heartbeat_expired")
      const recovery = await createExpiredActiveRecoveryEvidence(root, active.registry)
      const recovered = await recoverExpiredActiveExecutionToFailedClosed({
        projectRoot: root,
        capabilityVersion: active.registry.capabilityVersion,
        packageId: active.registry.packageId,
        runId: active.registry.runId,
        taskCapsulePath: recovery.capsulePath,
        terminalEvidencePath: recovery.terminalPath,
        expectedPreviousRegistryRevision: active.registry.registryRevision,
        expectedPreviousRegistrySha256: await sha256File(root, CURRENT_EXECUTION_REGISTRY_PATH),
        _testHooks: recoveryHooks("dead"),
      })
      assert.equal(recovered.ok, true)
      assert.equal(recovered.registry.executionState, "failed_closed")
      assert.equal(recovered.registry.queueStatus, "failed_closed")
      assert.equal(recovered.registry.activeExecution, null)
      assert.equal(recovered.registry.capabilityVersion, active.registry.capabilityVersion)
      assert.equal(recovered.registry.packageId, active.registry.packageId)
      assert.equal(recovered.registry.runId, active.registry.runId)
    })
  })

  test('kernel interruption retains zero heartbeat and atomically publishes only the exact failed training identity', async () => {
    await withFixture(async ({ root, advance }) => {
      const f = await createKernelInterruptionFixture(root, advance)
      const before = await readFile(absolute(root, f.profile.heartbeat.path))
      assert.equal((await readCurrentExecutionRegistry(root)).ok, false)
      verifyTrainingKernelInputs(root, f.profile)
      const recovered = await recoverExpiredActiveExecutionToFailedClosed(f.options)
      assert.equal(recovered.ok, true)
      assert.equal(recovered.registry.activeExecution, null)
      assert.equal(recovered.currentTaskTerminal.status, 'training_system_interrupted')
      assert.equal(recovered.registry.latestTrainingTerminal.runId, f.profile.runId)
      assert.ok((await readFile(absolute(root, f.profile.heartbeat.path))).equals(before))
      assert.equal(recovered.registry.registryRevision, f.profile.registry.revision + 1)
    })
  })

  test('kernel interruption refuses invalid historical inputs and host proof without publishing', async context => {
    for (const [name, change] of [
      ['different machine', f => { f.host.MachineIdentitySha256 = 'd'.repeat(64) }],
      ['same kernel', f => { f.host.OsBootUtc = f.priorHost.OsBootUtc; f.host.BootEventUtc = f.host.OsBootUtc }],
      ['boot before last progress', f => { f.host.OsBootUtc = f.oldStart; f.host.BootEventUtc = f.oldStart }],
      ['live related worker', f => { f.host.Processes.push({ Pid: 909, Name: 'python.exe', ExecutablePath: 'C:/python.exe', CommandLine: 'python ai-painter-training.py', CreationUtc: f.host.OsBootUtc }) }],
      ['wrong package', f => { f.profile.packageId = 'other'; f.options.packageId = 'other' }],
      ['wrong heartbeat hash', f => { f.profile.heartbeat.sha256 = 'd'.repeat(64) }],
      ['unknown damaged heartbeat', async f => { await writeText(rootOf(f), f.profile.heartbeat.path, 'not a heartbeat'); f.profile.heartbeat.sha256 = await sha256File(rootOf(f), f.profile.heartbeat.path) }],
      ['source byte change', async f => { await writeText(rootOf(f), f.sourcePath, 'changed source') }],
      ['existing terminal', async f => { await writeText(rootOf(f), f.output + '/worker-terminal.json', '{}') }],
      ['existing observation', async f => { await writeText(rootOf(f), f.profile.missingObservationPath, '{}') }],
      ['unknown profile case', f => { f.profile.failureCase = 'other' }],
      ['wrong consumed package', async f => { await writeJson(rootOf(f), f.profile.trainingConsumed.path, { attempt: 1, automaticRetries: 0, executionPackage: { path: 'other', sha256: 'd'.repeat(64) } }); f.profile.trainingConsumed.sha256 = await sha256File(rootOf(f), f.profile.trainingConsumed.path) }],
    ]) await context.test(name, async () => withFixture(async ({ root, advance }) => {
      const f = await createKernelInterruptionFixture(root, advance)
      const original = await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH))
      await change(f)
      await writeJson(root, f.profilePath, f.profile)
      f.options.kernelInterruptionProfile.sha256 = await sha256File(root, f.profilePath)
      await assert.rejects(recoverExpiredActiveExecutionToFailedClosed(f.options))
      assert.ok((await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH))).equals(original))
    }))
  })

  const rootOf = fixture => fixture.root

  test('kernel interruption accepts an identity-bound expired heartbeat without rewriting it', async () => withFixture(async ({ root, advance }) => {
    const f = await createKernelInterruptionFixture(root, advance)
    const original = JSON.parse(await readFile(absolute(root, f.profile.executionLock.path)))
    await writeJson(root, f.profile.heartbeat.path, { ...original, schemaVersion: 'ai-painter-current-active-execution-heartbeat-v1', executionState: 'executing', ttlSeconds: 120, heartbeatAtUtc: f.oldStart })
    f.profile.heartbeat.sha256 = await sha256File(root, f.profile.heartbeat.path)
    await writeJson(root, f.profilePath, f.profile)
    const bound = loadRecoveryProfile(root, f.profilePath, await sha256File(root, f.profilePath))
    verifyKernelInterruptionHost(verifyTrainingKernelInputs(root, bound.profile), f.host)
  }))

  test('kernel interruption verifies historical source bytes from an immutable ledger, rejects tampering', async () => withFixture(async ({ root, advance }) => {
    const f = await createKernelInterruptionFixture(root, advance)
    const original = { path: f.sourcePath, sha256: await sha256File(root, f.sourcePath), utf8: (await readFile(absolute(root, f.sourcePath))).toString('utf8') }
    const ledgerPath = f.output + '/source-bytes.json'
    await writeJson(root, ledgerPath, [original])
    f.profile.byteLedgers.push({ original: { path: original.path, sha256: original.sha256 }, ledger: { path: ledgerPath, sha256: await sha256File(root, ledgerPath) } })
    await writeText(root, f.sourcePath, 'new repaired source')
    verifyTrainingKernelInputs(root, f.profile)
    await writeJson(root, ledgerPath, [{ ...original, utf8: 'changed historical bytes' }])
    f.profile.byteLedgers.at(-1).ledger.sha256 = await sha256File(root, ledgerPath)
    assert.throws(() => verifyTrainingKernelInputs(root, f.profile), /interruption_original_bytes_mismatch/)
  }))

  test('registered training interruption accepts its own 1152-step contract and preserves failed history', async () => withFixture(async ({ root, advance }) => {
    const f = await createKernelInterruptionFixture(root, advance, true)
    const originalHeartbeat = await readFile(absolute(root, f.profile.heartbeat.path))
    const historical = verifyTrainingKernelInputs(root, f.profile)
    assert.equal(historical.progress.optimizerStepsGenerator, 593)
    const recovered = await recoverExpiredActiveExecutionToFailedClosed(f.options)
    assert.equal(recovered.ok, true)
    assert.equal(recovered.registry.activeExecution, null)
    assert.equal(recovered.currentTaskTerminal.status, 'training_system_interrupted')
    assert.ok((await readFile(absolute(root, f.profile.heartbeat.path))).equals(originalHeartbeat))
  }))

  test('registered interruption rejects invalid policy, namespace and budget without publishing', async context => {
    for (const [name, change] of [
      ['unbound policy', ({ pkg }) => { pkg.inputEvidence.pop() }],
      ['duplicate policy', ({ pkg }) => { pkg.inputEvidence.push(pkg.inputEvidence.at(-1)) }],
      ['cross package prefix', ({ plan }) => { plan.packageId = 'another-package' }],
      ['cross namespace', ({ plan }) => { plan.outputRoot = '.runtime/other' }],
      ['configuration ceiling changed', ({ plan }) => { plan.configuration.executionCeiling.generatorOptimizerSteps++ }],
      ['policy ceiling changed', ({ policy }) => { policy.executionCeiling.generatorOptimizerSteps++ }],
      ['unknown protocol', ({ policy }) => { policy.interfaceContract.protocols.progress = 'unknown' }],
      ['legacy schema cannot borrow ceiling', ({ plan }) => { plan.schema = 'ecology-decode1-weight-quality-plan-v1' }],
      ['generator exceeds own limit', ({ progress }) => { progress.optimizerStepsGenerator = 1153 }],
      ['discriminator exceeds own limit', ({ progress }) => { progress.optimizerStepsDiscriminator = 1153 }],
      ['failed weight resume enabled', ({ plan }) => { plan.trainingRestartAllowed = true }],
    ]) await context.test(name, async () => withFixture(async ({ root, advance }) => {
      const f = await createKernelInterruptionFixture(root, advance, true)
      const original = await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH))
      const plan = await readJson(root, f.profile.plan.path), pkg = await readJson(root, f.profile.executionPackage.path)
      const policy = await readJson(root, plan.interfacePolicy.path), progress = await readJson(root, f.profile.progress.path)
      await change({ plan, pkg, policy, progress })
      await writeJson(root, plan.interfacePolicy.path, policy)
      const policyBinding = { path: plan.interfacePolicy.path, sha256: await sha256File(root, plan.interfacePolicy.path) }
      for (const key of ['interfacePolicy', 'executionPolicy']) plan[key] = policyBinding
      plan.configuration.executionPolicy = policyBinding
      pkg.inputEvidence = pkg.inputEvidence.map(b => b.path === policyBinding.path ? policyBinding : b)
      await writeJson(root, f.profile.plan.path, plan)
      f.profile.plan.sha256 = await sha256File(root, f.profile.plan.path)
      pkg.inputEvidence = pkg.inputEvidence.map(b => b.path === f.profile.plan.path ? f.profile.plan : b)
      await writeJson(root, f.profile.executionPackage.path, pkg)
      f.profile.executionPackage.sha256 = await sha256File(root, f.profile.executionPackage.path)
      await writeJson(root, f.profile.progress.path, progress)
      f.profile.progress.sha256 = await sha256File(root, f.profile.progress.path)
      assert.throws(() => verifyTrainingKernelInputs(root, f.profile))
      assert.ok((await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH))).equals(original))
    }))
  })

  async function createKernelInterruptionFixture(root, advance, registeredRoute = false, qualification = false) {
    const selector = 'd1-fixture-v1', suffix = '00000000-0000-4000-8000-000000000001'
    if (registeredRoute) advance = { ...advance, runId: selector + '-' + suffix,
      packageId: selector + '-package-' + suffix, capabilityVersion: 'stage4_fixture_registered_v1' }
    const runId = advance.runId, output = (registeredRoute ? '.runtime/ai-painter/registered-training-' + selector + '-executions/'
      : '.runtime/ai-painter/ecology-decode1-weight-quality-executions/') + runId
    const active = await createActiveExecution(root, { ...advance, executionState: 'executing' })
    if (qualification) {
      const p = 'ml/ai-painter/scripts/qualify_stage4_decode1_entry_weight_quality_gpu_v1.py'
      await writeText(root, p, 'private nonexecuted qualifier source')
      active.programLineage.gpuQualifier = { path: p, sha256: await sha256File(root, p) }
      active.programLineage.nativeRunner = active.programLineage.runner
    }
    const heartbeat = JSON.parse(await readFile(absolute(root, active.heartbeat.path)))
    heartbeat.ttlSeconds = 120
    const lock = JSON.parse(await readFile(absolute(root, active.lock.path)))
    await writeJson(root, output + '/execution-lock.json', lock)
    await writeJson(root, output + '/heartbeat.json', heartbeat)
    active.lock = { path: output + '/execution-lock.json', sha256: await sha256File(root, output + '/execution-lock.json') }
    active.heartbeat = { path: output + '/heartbeat.json', ttlSeconds: 120 }
    const registered = await advanceCurrentExecutionRegistry({ ...advance, executionState: 'executing', activity: qualification ? 'diagnostic_gpu_qualification_pending' : 'training', queueStatus: 'running', nextMachineAction: null, activeExecution: active, _testHooks: hooks() })
    await writeFile(absolute(root, output + '/heartbeat.json'), Buffer.alloc(449))
    const bind = async p => ({ path: p, sha256: await sha256File(root, p) })
    const oldStart = new Date(Date.now() - 300000).toISOString()
    const priorHost = { MachineIdentitySha256: 'c'.repeat(64), BootProvider: 'Microsoft-Windows-Kernel-General', BootEventId: 12, BootEventRecordId: 100,
      OsBootUtc: new Date(Date.now() - 360000).toISOString(), ObservedUtc: new Date(Date.now() - 330000).toISOString() }
    priorHost.BootEventUtc = priorHost.OsBootUtc
    const boot = new Date(Date.now() - 120000).toISOString()
    const host = { ...priorHost, BootEventRecordId: 101, OsBootUtc: boot, BootEventUtc: boot, ObservedUtc: new Date().toISOString(), ProcessQueryComplete: true, Processes: [] }
    await writeJson(root, output + '/pre-boot.json', { host: priorHost })
    const native = '.runtime/ai-painter/owned-worker-guards/fixture-native'
    await writeText(root, native + '/owner.cs', 'private owner source')
    await writeText(root, native + '/owner.exe', 'private non-executable binary')
    await writeText(root, native + '/python.exe', 'private non-executable python')
    const build = { source: { path: absolute(root, native + '/owner.cs'), sha256: await sha256File(root, native + '/owner.cs') }, snapshot: absolute(root, native + '/owner.cs'), binary: absolute(root, native + '/owner.exe'), binarySha256: await sha256File(root, native + '/owner.exe') }
    const sourcePath = active.programLineage.runner.path
    const guard = { identity: 'fixture-training-guard', runnerPid: process.pid, recordedAtUtc: oldStart,
      executable: absolute(root, native + '/python.exe'), executableSha256: await sha256File(root, native + '/python.exe'), helperSha256: active.programLineage.runner.sha256,
      nativeOwnerSource: build.source, startedEvidence: absolute(root, native + '/started.json') }
    await writeJson(root, '.runtime/ai-painter/owned-worker-guards/active.json', guard)
    const guardBinding = await bind('.runtime/ai-painter/owned-worker-guards/active.json')
    await writeJson(root, native + '/build.json', build)
    await writeJson(root, native + '/started.json', { ...guard, ownerPid: 909,
      commandBinding: Buffer.from(JSON.stringify({ guard, guardSha256: guardBinding.sha256, scope: root, nativeBuild: build })).toString('base64') })
    const plan = { schema: 'ecology-decode1-weight-quality-plan-v1', ...advance, runId, outputRoot: output, programBindings: active.programLineage }
    if (qualification) plan.runtimeIdentity = { python: { absolutePath: guard.executable, sha256: guard.executableSha256 } }
    let policyBinding = null
    if (registeredRoute) {
      const fakeBinding = path => ({ path, sha256: 'a'.repeat(64) })
      const policy = { schemaVersion: 'ai-painter-registered-training-execution-policy-v1', candidateSelection: selector,
        candidate: advance.capabilityVersion, modelCapability: 'stage4_mvp256_dry_factorized_ecology_decode1_entry_weight_precision_v1',
        executionProfile: 'completion_fixture_registered_v1', outputRoot: '.runtime/ai-painter/registered-training-' + selector + '-executions',
        entrypointPath: 'scripts/run-ai-painter-decode1-entry-weight-quality-v1.mjs',
        formalSpecification: { ...fakeBinding('docs/game-world-generation/AI_PAINTER_FORMAL_IMPLEMENTATION_SPEC.md'), version: 'AI-PAINTER-SPEC-1.108' },
        trainingPreviewPolicy: fakeBinding('data/ai-painter/system-governance/fixture-preview.json'),
        progressPublication: { componentPolicy: fakeBinding('data/ai-painter/system-governance/fixture-progress.json'),
          componentPath: 'ml/ai-painter/src/ai_painter/complete_world/bounded_progress_publication_cpu_v2.py' },
        executionCeiling: { epochs: 24, generatorOptimizerSteps: 1152, discriminatorOptimizerSteps: 1152, trainingWallMode: 'completion', maxWallSeconds: null },
        phaseResources: { gpuAdmissionWallMode: 'completion', gpuAdmissionSeconds: null, programFileCountMaximum: 256 },
        scope: { resolution: [256, 192], worldCount: 1, waterFactPresent: false, formalStage4Qualification: false, runtimePublication: false },
        interfaceContract: { schemaVersion: 'ai-painter-training-interface-contract-v1', adapterId: 'decode1_entry_same_call_completion_v1',
          candidateSelection: selector, runPrefix: selector + '-', packagePrefix: selector + '-package-',
          protocols: { package: 'ai-painter-current-training-package-v1', progress: 'ai-painter-current-training-progress-v1',
            previewRecord: 'training-preview-diagnostic-record-v1', previewManifest: 'training-preview-diagnostic-manifest-v1', timing: 'decode1-entry-worker-execution-timing-v1' } } }
      await writeJson(root, output + '/policy.json', policy)
      policyBinding = await bind(output + '/policy.json')
      Object.assign(plan, { schema: 'object-support-structure-quality-plan-v1', executionProfile: policy.executionProfile,
        interfacePolicy: policyBinding, executionPolicy: policyBinding, historicalCheckpointMayInitialize: false, trainingRestartAllowed: false,
        configuration: { capabilityVersion: policy.candidate, modelCapabilityVersion: policy.modelCapability,
          executionPolicy: policyBinding, executionCeiling: structuredClone(policy.executionCeiling) } })
    }
    await writeJson(root, output + '/quality-plan.json', plan)
    const planBinding = await bind(output + '/quality-plan.json')
    await writeJson(root, output + '/original-package.json', { schemaVersion: 'ai-painter-autonomous-closed-loop-package-v1', packageIdentity: advance.packageId, capabilityVersion: advance.capabilityVersion,
      outputRoot: output, inputEvidence: [planBinding, ...(policyBinding ? [policyBinding] : [])], programLineage: Object.fromEntries(Object.entries(active.programLineage).map(([role, b]) => [role, b.sha256])) })
    const executionPackage = await bind(output + '/original-package.json')
    for (const name of ['training-consumed.json', 'execution-consumed.json']) await writeJson(root, output + '/' + name, { attempt: 1, automaticRetries: 0, executionPackage })
    await writeJson(root, output + '/progress.json', { runId, packageId: advance.packageId, capabilityVersion: advance.capabilityVersion, executionState: 'executing', selectedCheckpoint: null,
      optimizerStepsGenerator: registeredRoute ? 593 : 286, optimizerStepsDiscriminator: registeredRoute ? 593 : 286, updatedAtUtc: new Date(Date.now() - 240000).toISOString() })
    const programBindings = []
    for (const p of ['docs/game-world-generation/REVIEW_AUTOMATION_AND_STORAGE_SPEC.md', 'scripts/lib/ai-painter-owned-worker-reboot-recovery-v1.mjs', 'scripts/lib/ai-painter-owned-worker-recovery-input.mjs', 'scripts/run-ai-painter-owned-worker-reboot-recovery.mjs', 'src/server/ai-painter-current-execution-registry.mjs']) {
      await writeText(root, p, 'private fixture source training_kernel_interruption_v1'); programBindings.push(await bind(p))
    }
    const profile = { schema: 'ai-painter-owned-worker-reboot-recovery-profile-v3', failureCase: 'training_kernel_interruption_v1', caseId: 'fixture-training', runId,
      guard: guardBinding, guardIdentity: guard.identity, registry: { ...await bind(CURRENT_EXECUTION_REGISTRY_PATH), revision: registered.registry.registryRevision },
      executionPackage, plan: planBinding, executionLock: active.lock, heartbeat: await bind(active.heartbeat.path), progress: await bind(output + '/progress.json'),
      trainingConsumed: await bind(output + '/training-consumed.json'), executionConsumed: await bind(output + '/execution-consumed.json'),
      started: await bind(native + '/started.json'), build: await bind(native + '/build.json'), helperSnapshot: active.programLineage.runner,
      preBoot: await bind(output + '/pre-boot.json'), missingObservationPath: native + '/cleanup-observation.json', programBindings, byteLedgers: [] }
    const registryBytes = await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH))
    await writeJson(root, output + '/original-bytes.json', [{ path: CURRENT_EXECUTION_REGISTRY_PATH, sha256: profile.registry.sha256, utf8: registryBytes.toString('utf8') }])
    profile.byteLedgers.push({ original: { path: CURRENT_EXECUTION_REGISTRY_PATH, sha256: profile.registry.sha256 }, ledger: await bind(output + '/original-bytes.json') })
    const profilePath = output + '/recovery-profile.json'
    await writeJson(root, profilePath, profile)
    const evidence = await createExpiredActiveRecoveryEvidence(root, registered.registry)
    const terminal = JSON.parse(await readFile(absolute(root, evidence.terminalPath)))
    Object.assign(terminal, { schemaVersion: 'ai-painter-training-system-interruption-terminal-v1', status: 'training_system_interrupted',
      profileSha256: await sha256File(root, profilePath), originalRegistry: profile.registry, historicalCleanupCertified: false, oldExecutionMayReplay: false, trainingQualificationGranted: false })
    await writeJson(root, evidence.terminalPath, terminal)
    const options = { ...baseExpiredRecoveryOptions(root, registered, evidence, recoveryHooks('dead')),
      kernelInterruptionProfile: await bind(profilePath) }
    options._testHooks.queryKernelInterruptionHost = () => ({ ...host, ObservedUtc: new Date().toISOString() })
    if (qualification) {
      profile.schema = 'ai-painter-owned-worker-reboot-recovery-profile-v4'
      profile.failureCase = 'qualification_kernel_interruption_v1'
      for (const key of ['trainingConsumed', 'progress']) {
        await rm(absolute(root, profile[key].path))
        delete profile[key]
      }
      await writeJson(root, output + '/gpu-consumed.json', { attempt: 1, automaticRetries: 0, capabilityVersion: advance.capabilityVersion, executionPackage })
      profile.gpuConsumed = await bind(output + '/gpu-consumed.json')
      await writeJson(root, output + '/cpu-acceptance.json', { status: 'passed', programBindings: plan.programBindings })
      profile.cpuAcceptance = await bind(output + '/cpu-acceptance.json')
      await mkdir(absolute(root, output + '/owned-qualification-' + guard.identity), { recursive: true })
      profile.missingReceiptPath = output + '/owned-qualification-' + guard.identity + '/release-receipt.json'
      await writeJson(root, active.heartbeat.path, { ...lock, schemaVersion: 'ai-painter-current-active-execution-heartbeat-v1', executionState: 'executing', ttlSeconds: 120, heartbeatAtUtc: new Date(Date.parse(oldStart) + 1000).toISOString() })
      profile.heartbeat = await bind(active.heartbeat.path)
      guard.commandSha256 = createHash('sha256').update(JSON.stringify(['-B', absolute(root, active.programLineage.gpuQualifier.path), '--package', executionPackage.path, '--sha256', executionPackage.sha256])).digest('hex')
      await writeJson(root, profile.guard.path, guard); profile.guard = await bind(profile.guard.path)
      const started = { ...guard, ownerPid: 909, commandBinding: (await readJson(root, profile.started.path)).commandBinding }
      const command = JSON.parse(Buffer.from(started.commandBinding, 'base64'))
      command.guard = guard; command.guardSha256 = profile.guard.sha256
      command.executionTiming = { phase: 'qualification', mode: 'registered_qualification_completion', runId, packageId: advance.packageId, policy: policyBinding }
      started.commandBinding = Buffer.from(JSON.stringify(command)).toString('base64')
      await writeJson(root, profile.started.path, started); profile.started = await bind(profile.started.path)
      for (const b of profile.programBindings) {
        await writeText(root, b.path, 'private fixture source qualification_kernel_interruption_v1')
        b.sha256 = await sha256File(root, b.path)
      }
      await writeJson(root, profilePath, profile)
      options.kernelInterruptionProfile = await bind(profilePath)
      Object.assign(terminal, { schemaVersion: 'ai-painter-qualification-system-interruption-terminal-v1', status: 'qualification_system_interrupted', profileSha256: options.kernelInterruptionProfile.sha256 })
      await writeJson(root, evidence.terminalPath, terminal)
    }
    return { root, profile, profilePath, options, host, priorHost, oldStart, output, sourcePath }
  }

  test('qualification interruption atomically closes exact Run without publishing a training terminal', async () => withFixture(async ({ root, advance }) => {
    const f = await createKernelInterruptionFixture(root, advance, true, true)
    const before = await readFile(absolute(root, f.profile.heartbeat.path))
    const old = await readJson(root, CURRENT_EXECUTION_REGISTRY_PATH)
    const historical = verifyQualificationKernelInputs(root, f.profile)
    assert.equal(historical.progress, null)
    verifyKernelInterruptionHost(historical, f.host)
    const result = await recoverExpiredActiveExecutionToFailedClosed(f.options)
    assert.equal(result.ok, true)
    assert.equal(result.currentTaskTerminal.status, 'qualification_system_interrupted')
    assert.equal(result.registry.activeExecution, null)
    assert.deepEqual(result.registry.latestTrainingTerminal, old.latestTrainingTerminal)
    assert.equal(result.registry.registryRevision, old.registryRevision + 1)
    assert.ok((await readFile(absolute(root, f.profile.heartbeat.path))).equals(before))
    assert.equal((await readCurrentExecutionRegistry(root)).ok, true)
  }))

  test('qualification missing-terminal branch rejects contradictions before registry publication', async context => {
    const cases = [
      ...['gpu-gate.json', 'gpu-acceptance.json', 'training-consumed.json', 'progress.json', 'worker-terminal.json', 'execution-failure.json', 'finalization.json', 'worker-execution-timing.json'].map(n => [n, f => writeText(f.root, f.output + '/' + n, '{}')]),
      ['native observation', f => writeText(f.root, f.profile.missingObservationPath, '{}')],
      ['release receipt', f => writeText(f.root, f.profile.missingReceiptPath, '{}')],
      ['wrong receipt path', f => { f.profile.missingReceiptPath = f.output + '/other.json' }],
      ['source tamper', f => writeText(f.root, f.sourcePath, 'changed')],
      ['readonly verifier binding omitted', f => { f.profile.programBindings = f.profile.programBindings.filter(b => !b.path.endsWith('ai-painter-owned-worker-recovery-input.mjs')) }],
      ['readonly verifier changed', f => writeText(f.root, 'scripts/lib/ai-painter-owned-worker-recovery-input.mjs', 'changed')],
      ['same kernel', f => { f.host.OsBootUtc = f.priorHost.OsBootUtc; f.host.BootEventUtc = f.host.OsBootUtc }],
      ['other machine', f => { f.host.MachineIdentitySha256 = 'd'.repeat(64) }],
      ['incomplete process query', f => { f.host.ProcessQueryComplete = false }],
      ['new boot before heartbeat', f => { f.host.OsBootUtc = f.oldStart; f.host.BootEventUtc = f.oldStart }],
      ['active worker', f => { f.host.Processes = [{ Pid: 909, Name: 'python.exe', ExecutablePath: 'C:/python.exe', CommandLine: 'python ai-painter-training.py', CreationUtc: f.host.OsBootUtc }] }],
      ['CPU not passed', async f => { const c = await readJson(f.root, f.profile.cpuAcceptance.path); c.status = 'failed'; await writeJson(f.root, f.profile.cpuAcceptance.path, c); f.profile.cpuAcceptance.sha256 = await sha256File(f.root, f.profile.cpuAcceptance.path) }],
      ['GPU replay', async f => { const c = await readJson(f.root, f.profile.gpuConsumed.path); c.attempt = 2; await writeJson(f.root, f.profile.gpuConsumed.path, c); f.profile.gpuConsumed.sha256 = await sha256File(f.root, f.profile.gpuConsumed.path) }],
      ['wrong command phase', async f => { const s = await readJson(f.root, f.profile.started.path), c = JSON.parse(Buffer.from(s.commandBinding, 'base64')); c.executionTiming.phase = 'training'; s.commandBinding = Buffer.from(JSON.stringify(c)).toString('base64'); await writeJson(f.root, f.profile.started.path, s); f.profile.started.sha256 = await sha256File(f.root, f.profile.started.path) }],
      ['wrong command Run', async f => { const s = await readJson(f.root, f.profile.started.path), c = JSON.parse(Buffer.from(s.commandBinding, 'base64')); c.executionTiming.runId = 'other'; s.commandBinding = Buffer.from(JSON.stringify(c)).toString('base64'); await writeJson(f.root, f.profile.started.path, s); f.profile.started.sha256 = await sha256File(f.root, f.profile.started.path) }],
      ['wrong consumed package', async f => { const c = await readJson(f.root, f.profile.gpuConsumed.path); c.executionPackage.sha256 = 'd'.repeat(64); await writeJson(f.root, f.profile.gpuConsumed.path, c); f.profile.gpuConsumed.sha256 = await sha256File(f.root, f.profile.gpuConsumed.path) }],
      ['zero heartbeat forbidden', async f => { await writeFile(absolute(f.root, f.profile.heartbeat.path), Buffer.alloc(449)); f.profile.heartbeat.sha256 = await sha256File(f.root, f.profile.heartbeat.path) }],
    ]
    for (const [name, change] of cases) await context.test(name, async () => withFixture(async ({ root, advance }) => {
      const f = await createKernelInterruptionFixture(root, advance, true, true)
      const original = await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH))
      await change(f); await writeJson(root, f.profilePath, f.profile)
      f.options.kernelInterruptionProfile.sha256 = await sha256File(root, f.profilePath)
      await assert.rejects(recoverExpiredActiveExecutionToFailedClosed(f.options))
      assert.ok((await readFile(absolute(root, CURRENT_EXECUTION_REGISTRY_PATH))).equals(original))
    }))
  })

  test("expired active recovery rejects live, unexpired, cross-identity and untrusted evidence", async (context) => {
    const cases = [
      ["live process", async ({ root, active, activeExecution, recovery }) => {
        await expireActiveHeartbeat(root, activeExecution)
        return {
          options: baseExpiredRecoveryOptions(root, active, recovery, recoveryHooks("active")),
          expected: /registry_expired_active_recovery_source_not_verified/,
        }
      }],
      ["unexpired heartbeat", async ({ root, active, recovery }) => ({
        options: baseExpiredRecoveryOptions(root, active, recovery, recoveryHooks("dead")),
        expected: /registry_expired_active_recovery_source_not_verified/,
      })],
      ["cross package", async ({ root, active, activeExecution, recovery }) => {
        await expireActiveHeartbeat(root, activeExecution)
        return {
          options: {
            ...baseExpiredRecoveryOptions(root, active, recovery, recoveryHooks("dead")),
            packageId: "different-package",
          },
          expected: /registry_expired_active_recovery_source_not_verified/,
        }
      }],
      ["cross run", async ({ root, active, activeExecution, recovery }) => {
        await expireActiveHeartbeat(root, activeExecution)
        return {
          options: {
            ...baseExpiredRecoveryOptions(root, active, recovery, recoveryHooks("dead")),
            runId: "different-run",
          },
          expected: /registry_expired_active_recovery_source_not_verified/,
        }
      }],
      ["path escape", async ({ root, active, activeExecution, recovery }) => {
        await expireActiveHeartbeat(root, activeExecution)
        return {
          options: {
            ...baseExpiredRecoveryOptions(root, active, recovery, recoveryHooks("dead")),
            terminalEvidencePath: "../outside-terminal.json",
          },
          expected: /parent_path_forbidden/,
        }
      }],
      ["lineage tamper", async ({ root, active, activeExecution, recovery }) => {
        await expireActiveHeartbeat(root, activeExecution)
        await appendFileAt(root, activeExecution.programLineage.runner.path, "// tampered\n")
        return {
          options: baseExpiredRecoveryOptions(root, active, recovery, recoveryHooks("dead")),
          expected: /registry_expired_active_recovery_source_not_verified/,
        }
      }],
      ["lock tamper", async ({ root, active, activeExecution, recovery }) => {
        await expireActiveHeartbeat(root, activeExecution)
        const lock = await readJson(root, activeExecution.lock.path)
        lock.packageId = "different-package"
        await writeJson(root, activeExecution.lock.path, lock)
        return {
          options: baseExpiredRecoveryOptions(root, active, recovery, recoveryHooks("dead")),
          expected: /registry_expired_active_recovery_source_not_verified/,
        }
      }],
    ]
    for (const [name, arrange] of cases) {
      await context.test(name, async () => {
        await withFixture(async ({ root, advance }) => {
          const activeExecution = await createActiveExecution(root, {
            ...advance,
            executionState: "preflight",
          })
          const active = await advanceCurrentExecutionRegistry({
            ...advance,
            executionState: "preflight",
            activity: "preflight",
            queueStatus: "running",
            nextMachineAction: null,
            activeExecution,
            _testHooks: hooks(),
          })
          const recovery = await createExpiredActiveRecoveryEvidence(root, active.registry)
          const arranged = await arrange({ root, active, activeExecution, recovery })
          await assert.rejects(
            recoverExpiredActiveExecutionToFailedClosed(arranged.options),
            arranged.expected,
          )
        })
      })
    }
  })

  test("expired active recovery survives power loss after durable registry prepare", async () => {
    await withFixture(async ({ root, advance }) => {
      const activeExecution = await createActiveExecution(root, {
        ...advance,
        executionState: "preflight",
      })
      const active = await advanceCurrentExecutionRegistry({
        ...advance,
        executionState: "preflight",
        activity: "preflight",
        queueStatus: "running",
        nextMachineAction: null,
        activeExecution,
        _testHooks: hooks(),
      })
      await expireActiveHeartbeat(root, activeExecution)
      const recovery = await createExpiredActiveRecoveryEvidence(root, active.registry)
      const crashHooks = recoveryHooks("dead", "after_prepare_database_commit")
      await assert.rejects(
        recoverExpiredActiveExecutionToFailedClosed({
          ...baseExpiredRecoveryOptions(root, active, recovery, crashHooks),
        }),
        /injected_after_prepare_database_commit/,
      )
      const claim = await readJson(root, writerClaimPath())
      const recovered = await recoverPreparedCurrentExecutionRegistryAdvance({
        projectRoot: root,
        transactionId: claim.transactionId,
        _testHooks: hooks({ probe: "dead" }),
      })
      assert.equal(recovered.ok, true)
      assert.equal(recovered.registry.executionState, "failed_closed")
      assert.equal(recovered.registry.activeExecution, null)
    })
  })
}
