import assert from 'node:assert/strict'
import path from 'node:path'

const neutralSources = [
  'scripts/lib/ai-pet-world-storage.mjs',
  'scripts/lib/ai-painter-autonomous-package-materializer-v1.mjs',
  'scripts/lib/ai-painter-autonomous-closed-loop-v1.mjs',
  'src/server/ai-painter-current-execution-registry.mjs',
]

export function collectEcologyProgramBindings(root, frozen, {
  roles, deploymentRoles, originalNativeTests, read, bind,
  currentProjectManifestBinding, historicalSourceBinding, verifyNativeTestRename,
}) {
  assert.equal(Object.keys(frozen).length, 179)
  const manifest = currentProjectManifestBinding(root, frozen)
  const programs = {}
  for (const [role, binding] of Object.entries(frozen)) {
    if (role === 'source-137') {
      programs['frozen-' + role] = manifest
    } else {
      const historical = historicalSourceBinding(role, binding)
      read(root, historical)
      programs['frozen-' + role] = historical
    }
  }
  verifyNativeTestRename(read(root, originalNativeTests), read(root, bind(root, roles.currentLegacyNativeTests)))
  for (const [role, source] of Object.entries(roles)) programs[role] = bind(root, source)
  for (const source of neutralSources) programs['neutral-' + path.basename(source).replaceAll('.', '-')] = bind(root, source)
  for (const [role, source] of Object.entries(deploymentRoles)) programs[role] = bind(root, source)
  assert.deepEqual(programs.frozenProjectManifest, {
    path: roles.frozenProjectManifest, sha256: frozen['source-137'].sha256,
  }, 'original manifest changed during collection')
  assert.ok(Object.keys(programs).length <= 256)

  let bytes = 0
  const seen = new Map()
  for (const binding of Object.values(programs)) {
    const source = read(root, binding)
    assert.ok(source.length <= 1048576, 'source file ceiling')
    if (seen.has(binding.path)) {
      assert.equal(seen.get(binding.path), binding.sha256)
    } else {
      seen.set(binding.path, binding.sha256)
      bytes += source.length
    }
    assert.ok(bytes <= 16777216, 'unique source closure ceiling')
  }
  return programs
}

export function prepareEcologyQualityPlan({root, requestBinding, finalCpuAcceptance}, {
  schema, executionProfile, capabilityVersion, json, validatePlan, verifyFinalAcceptance, write,
}) {
  const request = json(root, requestBinding)
  const outputRoot = request.outputRoot.replace(/\/cpu-entry$/u, '')
  const acceptance = json(root, finalCpuAcceptance)
  const report = json(root, acceptance.report)
  const fields = ['runId', 'packageId', 'configuration', 'programBindings', 'datasetManifest', 'trainSplit',
    'validationSplit', 'formalSpecification', 'sourceCandidate', 'runtimeIdentity']
  const plan = {
    ...Object.fromEntries(fields.map(key => [key, request[key]])),
    modelBinding: report.modelBinding, dataClosure: report.dataClosure,
    schema, executionProfile, executionMode: 'bounded-quality-training', capabilityVersion,
    outputRoot, finalCpuAcceptance, historicalCheckpointMayInitialize: false, trainingRestartAllowed: false,
  }
  validatePlan(root, plan)
  verifyFinalAcceptance(root, plan)
  return write(root, outputRoot + '/quality-plan.json', plan)
}

export function buildEcologyCandidate(root, planBinding, {
  capabilityVersion, sources, phases, adapter, json, validatePlan, verifyFinalAcceptance,
}) {
  const plan = validatePlan(root, json(root, planBinding))
  verifyFinalAcceptance(root, plan)
  const inputs = [planBinding, ...sources, plan.modelBinding, plan.datasetManifest,
    plan.trainSplit, plan.validationSplit, plan.finalCpuAcceptance, plan.dataClosure]
  return {
    schemaVersion: 'ai-painter-autonomous-closed-loop-candidate-v1', packageIdentity: plan.packageId, capabilityVersion,
    ownerAuthorizationRequired: false, maxInfrastructureRecoveryAttempts: 0, outputRoot: plan.outputRoot,
    programFiles: Object.fromEntries(Object.entries(plan.programBindings).map(([role, binding]) => [role, binding.path])),
    inputEvidencePaths: [...new Set(inputs.map(binding => binding.path))],
    phaseAdapters: Object.fromEntries(phases.map(exportName => [exportName, {path: adapter, exportName}])),
  }
}
