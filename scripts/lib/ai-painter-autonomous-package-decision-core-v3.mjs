import {resolveRuntimePath} from './runtime-working-directory.mjs'
import { TRUSTED_RELEASE_REGISTRY_SCHEMA, TRUSTED_RELEASE_REGISTRY_PATH, RELEASE_ORCHESTRATOR_IDENTITY, FIRST_WEATHER_SCOPED_VERSION, FIRST_WEATHER_SCOPED_PATH, worldEvolutionProfiles, worldEvolutionProfile, roadReleaseProfile, weatherReleaseProfile, validateEvidence, validateProgramLineage, invariant, canonicalize, deepFreeze, canonicalJson, sha256Of, validateSha256, validateSafeId, validateProjectRelativePath, resolveInsideProject, readImmutableFile, readImmutableJson, loadTrustedReleaseRegistry, inspectCapabilityScopeAdmission } from "./ai-painter-capability-scope-admission.mjs";
export { TRUSTED_RELEASE_REGISTRY_SCHEMA, TRUSTED_RELEASE_REGISTRY_PATH, RELEASE_ORCHESTRATOR_IDENTITY, FIRST_WEATHER_SCOPED_VERSION, FIRST_WEATHER_SCOPED_PATH, FIRST_WEATHER_SCOPED_POLICY_PATH, ROLLING_WEATHER_VERSION, ROLLING_WEATHER_RELEASE_PATH, ROLLING_WEATHER_POLICY_PATH, SCHEDULED_WEATHER_VERSION, SCHEDULED_WEATHER_RELEASE_PATH, SCHEDULED_WEATHER_POLICY_PATH, weatherReleaseProfile, worldEvolutionProfile, roadReleaseProfile, canonicalJson, sha256Of, inspectCapabilityScopeAdmission } from "./ai-painter-capability-scope-admission.mjs";
import {
  createPublicKey,
  randomBytes,
  sign as signBytes,
  verify as verifyBytes,
} from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { types } from "node:util";
import { createRequire } from "node:module";
import { WEATHER_RELEASE_PATH, WEATHER_VERSION, FIRST_WEATHER_VERSION, FIRST_WEATHER_RELEASE_PATH, requireWeatherProductionAdmission } from "./world-weather-release-policy-reader.mjs";

export const RUNTIME_AUTONOMY_CONTRACT_ID = "ai-painter-capability-runtime-autonomy-contract-v3";


export const RUNTIME_AUTONOMY_POLICY_PATH = "data/ai-painter/system-governance/ai-painter-capability-runtime-autonomy-contract-v3.json";
export const CAPABILITY_RELEASE_SCHEMA = "ai-painter-capability-release-v2";
export const MACHINE_RELEASE_ADJUDICATION_SCHEMA = "ai-painter-machine-capability-release-adjudication-v1";

export const DEFAULT_TICKET_LEDGER_PATH = ".runtime/ai-painter/capability-runtime-ticket-ledger.sqlite";









const requireDomain = createRequire(import.meta.url);


export const REQUIRED_BINDING_ROLES = Object.freeze([
  "datasetRelease", "modelArtifact", "reviewContract", "runtimeInterfaceContract", "conditionContract",
]);

export const EXECUTION_STATES = Object.freeze([
  "package_materialized", "preflight", "executing", "validating", "reviewing",
  "adjudicating", "finalizing", "completed", "failed_closed", "blocked_policy_boundary",
]);

export const ALLOWED_TRANSITIONS = Object.freeze({
  package_materialized: Object.freeze(["preflight", "failed_closed", "blocked_policy_boundary"]),
  preflight: Object.freeze(["preflight", "executing", "failed_closed", "blocked_policy_boundary"]),
  executing: Object.freeze(["executing", "validating", "failed_closed", "blocked_policy_boundary"]),
  validating: Object.freeze(["validating", "reviewing", "failed_closed", "blocked_policy_boundary"]),
  reviewing: Object.freeze(["reviewing", "adjudicating", "failed_closed", "blocked_policy_boundary"]),
  adjudicating: Object.freeze(["adjudicating", "finalizing", "failed_closed", "blocked_policy_boundary"]),
  finalizing: Object.freeze(["finalizing", "completed", "failed_closed", "blocked_policy_boundary"]),
});

export const INTERNAL_ACTION_TARGETS = Object.freeze({
  "preflight.verify": Object.freeze(["package_materialized:preflight"]),
  "formal_inference.start": Object.freeze(["preflight:executing"]),
  "execution.observe": Object.freeze(["executing:executing"]),
  "validation.fixed_evidence": Object.freeze(["executing:validating", "validating:validating"]),
  "review.machine": Object.freeze(["validating:reviewing", "reviewing:reviewing"]),
  "adjudication.deterministic": Object.freeze(["reviewing:adjudicating", "adjudicating:adjudicating"]),
  "runtime_frame.create": Object.freeze(["adjudicating:finalizing"]),
  "world.enter": Object.freeze(["finalizing:completed"]),
  "terminal.complete": Object.freeze(["finalizing:completed"]),
  "terminal.fail_closed": Object.freeze([
    "package_materialized:failed_closed", "preflight:failed_closed", "executing:failed_closed",
    "validating:failed_closed", "reviewing:failed_closed", "adjudicating:failed_closed",
    "finalizing:failed_closed",
  ]),
  "policy_boundary.report": Object.freeze([
    "package_materialized:blocked_policy_boundary", "preflight:blocked_policy_boundary",
    "executing:blocked_policy_boundary", "validating:blocked_policy_boundary",
    "reviewing:blocked_policy_boundary", "adjudicating:blocked_policy_boundary",
    "finalizing:blocked_policy_boundary",
  ]),
  "governance.sync": Object.freeze([
    "preflight:preflight", "executing:executing", "validating:validating",
    "reviewing:reviewing", "adjudicating:adjudicating", "finalizing:finalizing",
  ]),
  "infrastructure.recover_bounded": Object.freeze(["preflight:preflight"]),
});

export const LOCAL_CAPABILITY_LIFECYCLE_ACTIONS = Object.freeze(new Set([
  "training.start_or_retry", "optimizer.create", "weights.modify", "checkpoint.select_or_promote",
  "model.implement_bounded_change", "loss.implement_bounded_change", "data_release.materialize",
  "review_contract.change_candidate", "program_lineage.change_candidate", "model_family.change_candidate",
  "capability_release.adjudicate", "capability_release.rollback",
]));

export const POLICY_BOUNDARY_CLASSES = Object.freeze(new Set([
  "long_term_business_goal_change", "worldfacts_authority_change", "source_license_or_legal_boundary",
  "safety_limit_change", "audit_truthfulness_conflict", "unregistered_external_cost",
  "irreversible_destructive_action",
]));



const SAFE_RUNTIME_NAMESPACE_PATTERN = /^\.runtime\/ai-painter\/[a-zA-Z0-9._/-]+$/;
const ACTIVE_POLICY_STATUSES = new Set(["policy_active_no_capability_release", "policy_active_with_capability_release"]);


























export function validateRuntimeAutonomyPolicy(policy) {
  invariant(policy?.contractId === RUNTIME_AUTONOMY_CONTRACT_ID, "unexpected policy contractId");
  invariant(ACTIVE_POLICY_STATUSES.has(policy?.status), "runtime policy is not active");
  invariant(policy?.authorityBoundary?.rootAuthority === "released_capability_identity", "released capability authority is required");
  invariant(policy?.authorityBoundary?.normalOperationAuthority === "local_ai_pet_world_program", "local AI must own normal operation");
  invariant(policy?.authorityBoundary?.ownerInNormalStateMachine === false, "Owner must not be in the normal state machine");
  invariant(policy?.authorityBoundary?.perTaskOwnerAuthorizationRequired === false, "per-task Owner authorization must be false");
  invariant(policy?.authorityBoundary?.perStageOwnerAuthorizationRequired === false, "per-stage Owner authorization must be false");
  invariant(policy?.authorityBoundary?.perCapabilityVersionOwnerAuthorizationRequired === false, "per-version Owner authorization must be false");
  invariant(policy?.authorityBoundary?.perCandidateOwnerReviewRequired === false, "per-candidate Owner review must be false");
  invariant(policy?.authorityBoundary?.codexIsRequiredAtRuntime === false, "Codex must not be a runtime dependency");
  invariant(policy?.capabilityReleaseVerification?.trustedRegistrySchemaVersion === TRUSTED_RELEASE_REGISTRY_SCHEMA, "trusted release registry schema mismatch");
  invariant(policy?.capabilityReleaseVerification?.trustedRegistryPath === TRUSTED_RELEASE_REGISTRY_PATH, "trusted release registry path mismatch");
  invariant(policy?.capabilityReleaseVerification?.releaseSchemaVersion === CAPABILITY_RELEASE_SCHEMA, "capability release schema mismatch");
  invariant(policy?.capabilityReleaseVerification?.machineReleaseAdjudicationSchemaVersion === MACHINE_RELEASE_ADJUDICATION_SCHEMA, "machine release adjudication schema mismatch");
  invariant(policy?.capabilityReleaseVerification?.callerSuppliedVerifiedBooleanTrusted === false, "caller verification flags must not be trusted");
  invariant(policy?.capabilityReleaseVerification?.machineSignatureRequiredForInternalTicket === true, "machine ticket signature is required");
  invariant(policy?.capabilityReleaseVerification?.persistentReplayLedgerRequired === true, "persistent replay ledger is required");
  invariant(canonicalJson(policy?.capabilityReleaseVerification?.requiredBindingRoles) === canonicalJson(REQUIRED_BINDING_ROLES), "required release binding roles mismatch");
  invariant(policy?.decisionRules?.ambiguousTargetState === "blocked_policy_boundary", "ambiguous evidence must stop at policy boundary");
  invariant(policy?.decisionRules?.ownerResponseWaitAllowed === false, "Owner response waits must be forbidden");
  for (const forbidden of ["waiting_owner_decision", "waiting_capability_change", "owner.wait"]) {
    invariant(!policy.executionStates?.includes(forbidden), `forbidden Owner wait state present: ${forbidden}`);
    invariant(!policy.releasedCapabilityInternalActions?.includes(forbidden), `forbidden Owner wait action present: ${forbidden}`);
  }
  return true;
}

const PAINTER_CONDITION_PATH = "data/ai-painter/system-governance/ai-painter-complete-map-condition-contract-v1.json";
const PAINTER_CONDITION_ID = "ai-painter-complete-map-23-channel-condition-v1";
const PAINTER_DATA_ROOT = "data/world-samples/ai-assisted-cold-start-dataset-packages/";
const PAINTER_WRITER = "scripts/lib/ai-painter-machine-capability-release-orchestrator-v1.mjs";

function painterRefusal(code, details = {}) {
  const assessment = deepFreeze({requiredCapabilityScope:"ai_painter", productionAdmitted:false, ...details});
  throw Object.assign(new Error(code), {code, status:code, productionAdmitted:false, assessment});
}

// A domain-less ticket cannot launder the native contract, dataset or a Stage0 checkpoint.
export function assertNoGenericPainterEvidence(root, candidate) {
  if (candidate.capabilityScope === "ai_painter" || candidate.requiredCapabilityScope === "ai_painter"
      || Object.values(candidate.bindings ?? {}).some(binding => {
        const file = typeof binding?.path === "string" ? path.posix.normalize(binding.path.replaceAll("\\","/")).toLowerCase() : "";
        return file === PAINTER_CONDITION_PATH || binding?.identity === PAINTER_CONDITION_ID
          || /^stage4-src64-[a-f0-9]{64}$/.test(binding?.identity)
          || file.startsWith(PAINTER_DATA_ROOT+"stage4-src64-")
          || file.startsWith(".runtime/ai-painter/native-stage0-formal-training/");
      })) painterRefusal("painter_explicit_scope_required");
  const condition = candidate.bindings?.conditionContract;
  if (condition && fs.existsSync(path.join(root, PAINTER_CONDITION_PATH))
      && readImmutableFile(root, PAINTER_CONDITION_PATH, "painter condition").sha256 === condition.sha256)
    painterRefusal("painter_explicit_scope_required");
}

function painterCondition(root, ref) {
  invariant(ref.path === PAINTER_CONDITION_PATH && ref.identity === PAINTER_CONDITION_ID, "painter condition identity");
  validateSha256(ref.sha256, "conditionContract");
  const {value:c} = readImmutableJson(root, PAINTER_CONDITION_PATH, "painter condition", ref.sha256);
  invariant(c.schemaVersion === "ai-painter-complete-map-condition-contract-v1"
    && c.conditionContractIdentity === ref.identity && c.authority === "local_ai_pet_world_program"
    && c.status === "active_current_machine_condition_contract" && c.scope.outputScope === "native_complete_world_map"
    && c.scope.nativeWidth === 1024 && c.scope.nativeHeight === 768, "inactive painter condition");
  const order = c.tensorContract.channelOrder, definitions = c.channelDefinitions;
  invariant(c.tensorContract.channelCount === 23 && order.length === 23 && new Set(order).size === 23
    && definitions.length === 23 && definitions.every((x,i) => x.index === i && x.id === order[i]
      && ["continuous","discrete"].includes(x.type)), "painter channel definitions");
  return {order, continuous:definitions.filter(x=>x.type === "continuous").map(x=>x.id)};
}

// The pinned manifest authenticates old paths and digests.
// Verify the retained bytes and live readers separately.
const guideSha = "b20cb95d28f8d147188fbfe8344de87c7b90a953cf95bd02f8333332c77b7347";
const guideFiles = "ai-painter/source-correction-publications/47a93bcdcd24e3dd5c29621edd7af0f38fee285ce5ae08a7364bfc77d9e665ce/retained-programs/";
const guideReaders = new Map([
  ["scripts/build-ai-assisted-cold-start-dataset-package.mjs", "637568ef68e6536958e5d8980f44be23988d09eacb61f86c73ab535e9e9c5442"],
  ["ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py", "3e353b5e2a39eff261fa8a9762efa13ae709137bff2c1d6e9d633ffff15ac15d"],
  ["scripts/lib/ai-painter-guide-source-dataset.mjs", "02cb5dda875c77d791ad2c86679224bed0d26306d3f065fc41e267a57d6c96f2"],
  ["scripts/lib/ai-painter-source-correction-intake-v2.mjs", "4e2d7bb10e667ce3a5208f3ad651b1a2f347ac28e6d83a8dc1a2aaa8e076400d"],
  ["scripts/lib/ai-painter-corrected-parent-replay.mjs", "5b5a0301e37af8ccc7e8357d823f5ead3c1f7aa9131903a57802f1f6cc003d85"],
]);

// Recompute the existing corrected-release envelope. Do not traverse dataset assets,
// run archived programs or count retained verifier bytes as a current execution grant.
function painterDataset(root, ref, channels) {
  invariant(/^stage4-src64-[a-f0-9]{64}$/.test(ref.identity)
    && ref.path === PAINTER_DATA_ROOT+ref.identity+"/manifest.json", "painter release location");
  validateSha256(ref.sha256, "datasetRelease");
  const {value:m} = readImmutableJson(root, ref.path, "painter dataset", ref.sha256);
  const payload = m.identityPayload;
  invariant(m.schemaVersion === "ai-painter-stage4-source-correction-release-v1" && m.immutable === true
    && m.packageId === ref.identity && m.datasetReleaseIdentity === ref.identity
    && payload.schemaVersion === m.schemaVersion && "stage4-src64-"+sha256Of(payload) === ref.identity,
    "painter release identity");
  invariant(m.sampleCount === 64 && canonicalJson(m.splitCounts) === canonicalJson({train:48,validation:8,challenge:4,regression:4})
    && canonicalJson(payload.splitCounts) === canonicalJson(m.splitCounts)
    && canonicalJson(payload.channelOrder) === canonicalJson(channels.order)
    && canonicalJson(payload.continuousChannelIds) === canonicalJson(channels.continuous), "painter dataset channel/split mismatch");
  const prefix = PAINTER_DATA_ROOT+ref.identity+"/";
  for (const [file, binding] of [["source-index.json", m.sourceIndex],
      ...Object.keys(m.splitCounts).map(split => ["splits/"+split+".json", m.splits[split]])]) {
    validateSha256(binding.sha256, file);
    invariant(binding.path === prefix+file && payload.artifactHashes[file] === binding.sha256, "painter membership binding");
  }
  validateEvidence(payload.verifierPrograms);
  const programs = new Set();
  for (const program of payload.verifierPrograms) {
    invariant(!programs.has(program.path) && /^(scripts\/[\w/-]+\.mjs|ml\/ai-painter\/(src|scripts)\/[\w/-]+\.py)$/.test(program.path),
      "painter verifier program path");
    programs.add(program.path);
    const current = ref.sha256 === guideSha && guideReaders.get(program.path);
    if (current) {
      readImmutableFile(path.join(root, ".runtime"), guideFiles+program.sha256+".source",
        "retained painter data verifier", program.sha256);
    }
    readImmutableFile(root, program.path, "painter data verifier", current || program.sha256);
  }
  return programs.size;
}

// AP-ID-001/002. Compare only records from the trusted registry, never
// caller-supplied release history. Other domains can use the same channel file.
function checkPainterHistory(root, registry, candidate) {
  for (const record of registry.releaseRecords) {
    if (record.capabilityScope !== "ai_painter") continue;
    const expected = registry.releaseRoot+"/"+record.capabilityReleaseIdentity+"/release.json";
    if (record.releasePath !== expected) painterRefusal("painter_registered_binding_mismatch");
    const {value:prior} = readImmutableJson(root, expected, "registered Painter release", record.releaseSha256);
    if (prior.capabilityScope !== record.capabilityScope || prior.capabilityReleaseIdentity !== record.capabilityReleaseIdentity
        || prior.schemaVersion !== CAPABILITY_RELEASE_SCHEMA || prior.status !== "released"
        || !prior.bindings?.datasetRelease || sha256Of(prior.bindings) !== record.bindingSetSha256)
      painterRefusal("painter_registered_binding_mismatch");
    if (prior.modelCapabilityVersion === candidate.modelCapabilityVersion
        && canonicalJson(prior.bindings.datasetRelease) !== canonicalJson(candidate.bindings.datasetRelease))
      painterRefusal("painter_model_dataset_conflict");
    if (prior.capabilityReleaseIdentity === candidate.capabilityReleaseIdentity
        && (prior.modelCapabilityVersion !== candidate.modelCapabilityVersion
          || record.bindingSetSha256 !== sha256Of(candidate.bindings)
          || canonicalJson(prior.programLineage) !== canonicalJson(candidate.programLineage)))
      painterRefusal("painter_release_identity_conflict");
  }
}

// §12.2: application artifacts must be independently linked to a registered
// domain. The v3 generic role hashes and self-reported stage results cannot do so.
export function requirePainterReleaseEvidence(root, candidate, expectedRevision) {
  return checkPainterEvidence(root, candidate, expectedRevision, painterRegistry(root, TRUSTED_RELEASE_REGISTRY_PATH));
}

function checkPainterEvidence(root, candidate, expectedRevision, registry) {
  let inventory;
  try {
    const policy = readImmutableJson(root, RUNTIME_AUTONOMY_POLICY_PATH, "runtime autonomy policy");
    validateRuntimeAutonomyPolicy(policy.value);
  } catch {
    painterRefusal("painter_runtime_policy_unavailable");
  }
  try {
    inventory = inspectCapabilityScopeAdmission({projectRoot:root, requiredCapabilityScope:"ai_painter"});
  } catch {
    painterRefusal("painter_registry_unavailable");
  }
  if (inventory.registry.sha256 !== registry.sha256 || inventory.registry.revision !== expectedRevision)
    painterRefusal("painter_registry_revision_conflict");
  const {bindings, programLineage, modelCapabilityVersion, capabilityReleaseIdentity} = candidate;
  if ([candidate.capabilityScope,candidate.requiredCapabilityScope].some(x=>x !== undefined && x !== "ai_painter")
      || [modelCapabilityVersion,capabilityReleaseIdentity].some(x=>worldEvolutionProfile(x)))
    painterRefusal("painter_scope_mismatch");
  assertNoScopedWeatherBindings(bindings);
  assertUnreservedWeatherVersion(modelCapabilityVersion,capabilityReleaseIdentity);
  const missing = REQUIRED_BINDING_ROLES.filter(role => !bindings?.[role]);
  const details = {registryRevision:inventory.registry.revision, missing, verifiedDatasetPrograms:0};
  if (!bindings?.conditionContract) painterRefusal("painter_condition_missing", details);
  let channels;
  try {
    channels = painterCondition(root, bindings.conditionContract);
    details.conditionSha256 = bindings.conditionContract.sha256;
  } catch { painterRefusal("painter_condition_invalid", details); }
  if (!bindings.datasetRelease) painterRefusal("painter_dataset_missing", details);
  try {
    details.verifiedDatasetPrograms = painterDataset(root, bindings.datasetRelease, channels);
    details.datasetIdentity = bindings.datasetRelease.identity;
  } catch { painterRefusal("painter_dataset_or_lineage_invalid", details); }
  try {
    validateProgramLineage(programLineage);
    const writer = readImmutableFile(root, PAINTER_WRITER, "painter release writer");
    invariant(Object.hasOwn(programLineage, "releaseOrchestrator")
      ? programLineage.releaseOrchestrator === writer.sha256
      : Object.values(programLineage).includes(writer.sha256), "unbound release writer");
    details.writerSha256 = writer.sha256;
  } catch { painterRefusal("painter_writer_lineage_unverified", details); }
  if (typeof bindings.modelArtifact?.path === "string" &&
      bindings.modelArtifact.path.startsWith(".runtime/ai-painter/native-stage0-formal-training/"))
    painterRefusal("painter_stage0_not_final_model", details);
  if (missing.length) painterRefusal("painter_bindings_incomplete", details);
  try {
    validateSafeId(modelCapabilityVersion, "model capability version");
    validateSafeId(capabilityReleaseIdentity, "release identity");
    invariant(Object.keys(bindings).length === REQUIRED_BINDING_ROLES.length, "unexpected binding role");
    for (const role of REQUIRED_BINDING_ROLES) {
      validateSafeId(bindings[role].identity, role);
      validateProjectRelativePath(bindings[role].path, role);
      validateSha256(bindings[role].sha256, role);
    }
  } catch { painterRefusal("painter_binding_invalid", details); }
  checkPainterHistory(root, registry.value, candidate);
  // §17.1 registers the condition contract, but no trusted final model/review/
  // runtime or independent qualification producer for this scope. Never fall
  // through to the generic writer or ticket issuer on a caller-provided bundle.
  painterRefusal("painter_domain_qualification_unregistered", {
    ...details, unverified:["modelArtifact","reviewContract","runtimeInterfaceContract","independent_regression_completed"],
  });
}

// Scope alone grants nothing. The fixed weather identity has its own explicit entry below.
export function assertSupportedCapabilityScope(requiredCapabilityScope) {
  if (requiredCapabilityScope === undefined) return;
  const error = new Error("unsupported_scope: no trusted semantic verifier for requested capability scope");
  error.code = "unsupported_scope";
  error.status = "unsupported_scope";
  error.productionAdmitted = false;
  throw error;
}

export function recomputeFirstWeatherReleaseDomain(root) {
  return recomputeScopedWeatherReleaseDomain(root,FIRST_WEATHER_SCOPED_VERSION);
}

export function recomputeScopedWeatherReleaseDomain(root,version) {
  invariant(weatherReleaseProfile(version),"unknown weather release version");
  return recomputeWorldEvolutionReleaseDomain(root,version);
}

export function recomputeWorldEvolutionReleaseDomain(root,version,historicalDisplay=false) {
  const profile=worldEvolutionProfile(version);
  invariant(profile,"unknown weather release version");
  // Loading one version must never require another version's optional verifier.
  invariant(fs.existsSync(resolveRuntimePath(root, profile.policyPath)), `fixed weather policy is missing: ${profile.policyPath}`);
  const domain = requireDomain(profile.module);
  invariant(domain[profile.policyExport] === profile.policyPath, "weather verifier policy path differs");
  let verify = domain[profile.verify];
  if (historicalDisplay) {
    invariant(version === 'sakaerat-weather-153-scheduled-v5' || version === 'sakaerat-weather-153-rolling-v4', 'unregistered historical weather display');
    verify = version === 'sakaerat-weather-153-scheduled-v5' ? domain.verifyArchivedScheduledWeatherDomain : domain.verifyArchivedRollingWeatherDomain;
  }
  const { bindings, programLineage, releaseEvidence } = verify(root);
  const roles = [...REQUIRED_BINDING_ROLES].sort();
  invariant(canonicalJson([...domain[profile.rolesExport]].sort()) === canonicalJson(roles)
    && canonicalJson(Object.keys(bindings).sort()) === canonicalJson(roles), "weather domain binding roles mismatch");
  invariant(bindings.reviewContract.identity===version && bindings.reviewContract.path===profile.policyPath
    && bindings.runtimeInterfaceContract.identity===profile.budget
    && bindings.runtimeInterfaceContract.path===(profile.budgetPath ?? `data/ai-painter/system-governance/${profile.budget}.json`),
    "weather policy or execution budget belongs to another version");
  validateProgramLineage(programLineage);
  validateEvidence(releaseEvidence);
  for (const role of roles) {
    const binding = bindings[role];
    invariant(canonicalJson(Object.keys(binding).sort()) === canonicalJson(["identity","path","sha256"]), "weather binding fields mismatch");
    validateSafeId(binding.identity, role);
    validateProjectRelativePath(binding.path, role);
    validateSha256(binding.sha256, role);
  }
  return { bindings, programLineage, releaseEvidence };
}

export function assertNoScopedWeatherBindings(bindings) {
  for (const binding of Object.values(bindings ?? {})) {
    invariant(!worldEvolutionProfiles.some(p=>binding?.identity===p.version || binding?.path===p.policyPath || binding?.identity===p.budget
      || binding?.path===(p.budgetPath ?? `data/ai-painter/system-governance/${p.budget}.json`)),
      "fixed weather evidence cannot authorize a generic release");
  }
}

export function assertUnreservedWeatherVersion(...identities) {
  invariant(!identities.includes(roadReleaseProfile.version),"road maintenance identity requires its fixed world_evolution scope");
  invariant(!identities.some((id) => typeof id === "string" && id.startsWith("sakaerat-weather-153-")),
    "reserved weather identity cannot be used as a generic capability");
}

function scopedRuntimeFile(root, relative, label = "weather") {
  validateProjectRelativePath(relative, `${label} runtime evidence`);
  invariant(relative.startsWith(".runtime/"), `${label} evidence outside runtime`);
  const mount = fs.realpathSync.native(resolveRuntimePath(root, ".runtime"));
  const absolute = path.join(mount, relative.slice(".runtime/".length));
  const stat = fs.lstatSync(absolute);
  invariant(stat.isFile() && stat.nlink === 1 && fs.realpathSync.native(absolute) === absolute, `${label} runtime evidence path differs`);
  return absolute;
}

export function verifyFirstWeatherReleaseLifecycle(root, acceptedStates, expectedAdjudicatedStage = null, finalizingBindings = null) {
  return verifyScopedWeatherReleaseLifecycle(root,FIRST_WEATHER_SCOPED_VERSION,acceptedStates,expectedAdjudicatedStage,finalizingBindings);
}
export function verifyScopedWeatherReleaseLifecycle(root, version, acceptedStates, expectedAdjudicatedStage = null, finalizingBindings = null) {
  invariant(weatherReleaseProfile(version),"fixed weather lifecycle release path required");
  return verifyWorldEvolutionReleaseLifecycle(root,version,acceptedStates,expectedAdjudicatedStage,finalizingBindings);
}
export function verifyWorldEvolutionReleaseLifecycle(root, version, acceptedStates, expectedAdjudicatedStage = null, finalizingBindings = null) {
  const profile=worldEvolutionProfile(version);
  invariant(profile,"unknown weather lifecycle version");
  const weatherLifecycle=`.runtime/ai-painter/capability-lifecycle/${version}`;
  const json = (name) => JSON.parse(fs.readFileSync(scopedRuntimeFile(root, `${weatherLifecycle}/${name}`), "utf8"));
  const state = json("state.json");
  const spec = json("candidate.json");
  invariant(state.schemaVersion === "ai-painter-capability-lifecycle-state-v1" && state.capabilityVersion === version
    && spec.capabilityVersion === state.capabilityVersion && spec.changeClass === "runtime_interface"
    && state.changeClass === spec.changeClass && acceptedStates.includes(state.state), "weather lifecycle state rejected");
  const policyFile = readImmutableJson(root, profile.policyPath, "fixed weather domain policy");
  invariant(spec.sourceEvidence.some((row) => row.path === profile.policyPath && row.sha256 === policyFile.sha256),
    "weather lifecycle does not bind fixed policy");
  const db = new DatabaseSync(scopedRuntimeFile(root, `${weatherLifecycle}/lifecycle.sqlite`), { readOnly: true });
  const failures = [];
  try {
    const latest = db.prepare("SELECT c.state,c.change_class,t.sequence,t.from_state,t.to_state,t.evidence_sha256 FROM capabilities c JOIN lifecycle_transitions t USING(capability_version) WHERE c.capability_version=? ORDER BY t.sequence DESC LIMIT 1").get(state.capabilityVersion);
    invariant(latest && latest.state === latest.to_state && latest.change_class === state.changeClass, "weather lifecycle transaction differs");
    let row=latest;
    // The original lifecycle writes SQLite before projecting state.json. Only its
    // transition verifier may recover that one split; public reads stay closed.
    if (finalizingBindings && state.state === "machine_release_adjudicated" && latest.to_state === "released"
        && latest.from_state === state.state && latest.sequence === state.sequence+1) {
      const nextFile=`${weatherLifecycle}/evidence/${String(latest.sequence).padStart(3,"0")}-released.json`;
      const bytes=fs.readFileSync(scopedRuntimeFile(root,nextFile));
      const intent=JSON.parse(bytes);
      invariant(sha256Of(bytes) === latest.evidence_sha256 && intent.capabilityVersion === state.capabilityVersion
        && intent.targetState === "released" && intent.status === "passed"
        && canonicalJson(intent.bindings) === canonicalJson(finalizingBindings), "weather lifecycle recovery intent differs");
      row=db.prepare("SELECT sequence,to_state,evidence_sha256 FROM lifecycle_transitions WHERE capability_version=? AND sequence=?").get(state.capabilityVersion,state.sequence);
    }
    invariant(row?.to_state === state.state && row.sequence === state.sequence && state.latestEvidence?.sha256 === row.evidence_sha256,
      "weather lifecycle transaction differs");
    const file = `evidence/${String(state.sequence).padStart(3,"0")}-${state.state}.json`;
    invariant(state.latestEvidence.path === file && sha256Of(fs.readFileSync(scopedRuntimeFile(root,`${weatherLifecycle}/${file}`))) === row.evidence_sha256,
      "weather lifecycle evidence bytes differ");
    if (profile === roadReleaseProfile) requireDomain(profile.module).verifyRoadReleaseStages(root,db);
    if (expectedAdjudicatedStage) {
      const stages = db.prepare("SELECT sequence,evidence_sha256 FROM lifecycle_transitions WHERE capability_version=? AND to_state='machine_release_adjudicated' ORDER BY sequence DESC LIMIT 1").get(version);
      invariant(stages && stages.sequence <= state.sequence, "weather adjudicated lifecycle stage missing");
      const oldFile = `${weatherLifecycle}/evidence/${String(stages.sequence).padStart(3,"0")}-machine_release_adjudicated.json`;
      invariant(canonicalJson(expectedAdjudicatedStage) === canonicalJson({path:oldFile,sha256:stages.evidence_sha256}),
        "weather release bound another lifecycle stage");
      const original = fs.readFileSync(scopedRuntimeFile(root,oldFile));
      const value = JSON.parse(original);
      invariant(sha256Of(original) === stages.evidence_sha256 && value.capabilityVersion === version
        && value.targetState === "machine_release_adjudicated" && value.status === "passed", "immutable weather lifecycle adjudication differs");
    }
    return state;
  } catch (error) { failures.push(error); }
  finally { closeCapabilityDatabase(db, failures, "capability_lifecycle_read_failed"); }
}



// The original writer appends exactly one record per SQLite-backed revision. An
// older lifecycle receipt keeps the registry hash at *its* revision even after
// a second version is published. Rebuild that exact serialized prefix read-only.
export function scopedWeatherRegistryBindingAtRelease(projectRoot,version) {
  invariant(weatherReleaseProfile(version),"unknown weather release version");
  return scopedRegistryBindingAtRelease(projectRoot,version);
}
export function scopedRegistryBindingAtRelease(projectRoot,version) {
  const profile=worldEvolutionProfile(version);
  invariant(profile,"unknown weather release version");
  const evidence=loadTrustedReleaseRegistry(projectRoot,TRUSTED_RELEASE_REGISTRY_PATH);
  const registry=evidence.value;
  const matches=registry.releaseRecords.filter(r=>r.capabilityReleaseIdentity===version && r.releasePath===profile.releasePath);
  invariant(matches.length===1 && matches[0].status==="released_trusted","weather registry release revision absent");
  const revision=matches[0].registryRevision;
  invariant(Number.isSafeInteger(revision) && revision>0 && revision<=registry.registryRevision,"invalid weather registry revision");
  if(revision===registry.registryRevision) return {path:TRUSTED_RELEASE_REGISTRY_PATH,sha256:evidence.sha256};
  invariant(registry.registryRevision===registry.releaseRecords.length &&
    registry.releaseRecords.every((r,i)=>r.registryRevision===i+1),"weather registry history is not a complete append-only prefix");
  const prefix={...registry,status:"active_with_capability_release",registryRevision:revision,releaseRecords:registry.releaseRecords.slice(0,revision)};
  return {path:TRUSTED_RELEASE_REGISTRY_PATH,sha256:sha256Of(Buffer.from(JSON.stringify(prefix,null,2)+"\n"))};
}

// A read-only inventory, never an admission token. A record count is not a count
// of qualified domain capabilities, even when generic release bindings exist.
// Candidate evidence inspection is separate from the inventory below: the
// evidence auditor itself reads that inventory, so routing it back here would
// recurse. This entry neither publishes nor changes the supported-scope guard.
export async function inspectWorldEvolutionCandidateQualification(options = {}) {
  invariant(options !== null && typeof options === "object" && !types.isProxy(options)
    && Object.getPrototypeOf(options) === Object.prototype, "candidate qualification options must be a plain object");
  for (const key of Reflect.ownKeys(options)) {
    invariant(key === "projectRoot", "unknown candidate qualification option rejected");
    const descriptor = Object.getOwnPropertyDescriptor(options, key);
    invariant(descriptor.enumerable && Object.hasOwn(descriptor, "value"), "candidate qualification accessors rejected");
  }
  const projectRoot = Object.hasOwn(options, "projectRoot") ? options.projectRoot : process.cwd();
  invariant(typeof projectRoot === "string" && projectRoot.length > 0, "candidate qualification projectRoot is required");
  // Copy the sole accepted primitive before the asynchronous module boundary.
  const { inspectWorldEnvironmentCandidateQualification } = await import("./world-environment-qualification.mjs");
  return inspectWorldEnvironmentCandidateQualification({ projectRoot });
}



export function loadAndValidateReleasedCapabilityBinding(options) {
  return readReleasedCapability(options, false);
}

// A finished forecast may attest its original tool as data. Return only the
// display fields; the live and lifecycle paths always verify deployed sources.
export function readArchivedScheduledWeatherRelease(projectRoot) {
  return readArchivedWeatherDisplay(projectRoot,'sakaerat-weather-153-scheduled-v5');
}
export function readArchivedRollingWeatherRelease(projectRoot) {
  return readArchivedWeatherDisplay(projectRoot,'sakaerat-weather-153-rolling-v4');
}
function readArchivedWeatherDisplay(projectRoot,version) {
  const profile=worldEvolutionProfile(version);
  const value=readReleasedCapability({projectRoot,capabilityReleasePath:profile.releasePath,
    trustedReleaseRegistryPath:TRUSTED_RELEASE_REGISTRY_PATH,requiredCapabilityScope:'world_evolution'},false,true);
  return deepFreeze({verificationStatus:'verified_historical_weather_display',capabilityReleaseSha256:value.capabilityReleaseSha256,
    trustedReleaseRegistrySha256:value.trustedReleaseRegistrySha256,verifiedBindings:value.verifiedBindings,
    release:{capabilityScope:value.release.capabilityScope,modelCapabilityVersion:value.release.modelCapabilityVersion,
      capabilityReleaseIdentity:value.release.capabilityReleaseIdentity}});
}

// Called only to attest the lifecycle transition. Never return bindings, actions or an issuer.
export function verifyFirstWeatherReleaseForLifecycle({ projectRoot, capabilityReleasePath, trustedReleaseRegistryPath }) {
  invariant(capabilityReleasePath === FIRST_WEATHER_SCOPED_PATH, "fixed weather lifecycle release path required");
  return verifyScopedWeatherReleaseForLifecycle(FIRST_WEATHER_SCOPED_VERSION,{projectRoot,capabilityReleasePath,trustedReleaseRegistryPath});
}
export function verifyScopedWeatherReleaseForLifecycle(version,{ projectRoot, capabilityReleasePath, trustedReleaseRegistryPath }) {
  invariant(weatherReleaseProfile(version),"fixed weather lifecycle release path required");
  return verifyWorldEvolutionReleaseForLifecycle(version,{projectRoot,capabilityReleasePath,trustedReleaseRegistryPath});
}
export function verifyWorldEvolutionReleaseForLifecycle(version,{ projectRoot, capabilityReleasePath, trustedReleaseRegistryPath }) {
  const profile=worldEvolutionProfile(version);
  invariant(profile && capabilityReleasePath === profile.releasePath, "fixed weather lifecycle release path required");
  const { release } = readReleasedCapability({ projectRoot, capabilityReleasePath, trustedReleaseRegistryPath, requiredCapabilityScope: "world_evolution" }, true);
  return { release: { modelCapabilityVersion: release.modelCapabilityVersion, capabilityReleaseIdentity: release.capabilityReleaseIdentity } };
}

function painterRegistry(projectRoot, trustedReleaseRegistryPath) {
  try {
    const evidence = loadTrustedReleaseRegistry(projectRoot, trustedReleaseRegistryPath);
    invariant(evidence.value.releaseRoot === "data/ai-painter/capability-releases", "Painter release root");
    return evidence;
  } catch {
    painterRefusal("painter_registry_unavailable");
  }
}

// Selection is explicit. A damaged or revoked identity must never redirect
// a request to another release, even when the registry still has other entries.
function readPainterRelease(projectRoot, trustedReleaseRegistryPath, capabilityReleasePath) {
  const evidence = painterRegistry(projectRoot, trustedReleaseRegistryPath);
  const {releaseRecords, registryRevision, releaseRoot} = evidence.value;
  const matching = releaseRecords.filter(row => row?.releasePath === capabilityReleasePath);
  if (!matching.length) painterRefusal("painter_release_not_registered", {registryRevision});
  const [record] = matching;
  if (matching.length !== 1 || !record) painterRefusal("painter_registry_unavailable");
  if (record.capabilityScope !== "ai_painter") painterRefusal("painter_scope_mismatch");
  if (record.status !== "released_trusted" || !Number.isSafeInteger(record.registryRevision)
      || record.registryRevision < 1 || record.registryRevision > registryRevision)
    painterRefusal("painter_release_not_trusted", {registryRevision});
  let release;
  try {
    validateSafeId(record.capabilityReleaseIdentity, "Painter release identity");
    validateSha256(record.releaseSha256, "Painter release");
    invariant(capabilityReleasePath === releaseRoot+"/"+record.capabilityReleaseIdentity+"/release.json",
      "Painter release path");
    release = readImmutableJson(projectRoot, capabilityReleasePath, "Painter release", record.releaseSha256).value;
  } catch {
    painterRefusal("painter_release_artifact_unavailable", {registryRevision});
  }
  if (release.capabilityScope !== record.capabilityScope || release.capabilityReleaseIdentity !== record.capabilityReleaseIdentity
      || release.status !== "released" || release.schemaVersion !== CAPABILITY_RELEASE_SCHEMA
      || !release.bindings || sha256Of(release.bindings) !== record.bindingSetSha256)
    painterRefusal("painter_registered_binding_mismatch");
  return checkPainterEvidence(projectRoot, release, registryRevision, evidence);
}

function readReleasedCapability({ projectRoot, capabilityReleasePath, trustedReleaseRegistryPath, requiredCapabilityScope }, lifecycleTransition, historicalDisplay=false) {
  if (requiredCapabilityScope === "ai_painter")
    return readPainterRelease(projectRoot, trustedReleaseRegistryPath, capabilityReleasePath);
  if ([WEATHER_RELEASE_PATH,FIRST_WEATHER_RELEASE_PATH].includes(capabilityReleasePath) && [undefined, "world_evolution"].includes(requiredCapabilityScope)) {
    invariant(trustedReleaseRegistryPath === TRUSTED_RELEASE_REGISTRY_PATH, "untrusted capability release registry path rejected");
    requireWeatherProductionAdmission(projectRoot,capabilityReleasePath===WEATHER_RELEASE_PATH ? WEATHER_VERSION : FIRST_WEATHER_VERSION);
  }
  const scopedProfile = worldEvolutionProfiles.find(p=>p.releasePath===capabilityReleasePath);
  if (scopedProfile) invariant(requiredCapabilityScope === "world_evolution", "scoped weather requires explicit world_evolution");
  else assertSupportedCapabilityScope(requiredCapabilityScope);
  if (scopedProfile) inspectCapabilityScopeAdmission({projectRoot, requiredCapabilityScope, trustedReleaseRegistryPath});
  const registryEvidence = loadTrustedReleaseRegistry(projectRoot, trustedReleaseRegistryPath);
  const registry = registryEvidence.value;
  validateProjectRelativePath(capabilityReleasePath, "capabilityReleasePath");
  invariant(capabilityReleasePath.startsWith(`${registry.releaseRoot}/`), "capability release is outside the trusted release root");

  const matchingRecords = registry.releaseRecords.filter((entry) => entry?.releasePath === capabilityReleasePath);
  invariant(matchingRecords.length === 1, "capability release must have exactly one trusted registry record");
  const registryRecord = matchingRecords[0];
  validateSafeId(registryRecord.capabilityReleaseIdentity, "trusted capabilityReleaseIdentity");
  invariant(registryRecord.status === "released_trusted", "capability release is not trusted and released");
  invariant(registryRecord.registryRevision <= registry.registryRevision, "release record revision exceeds registry revision");

  const releaseEvidence = readImmutableJson(projectRoot, capabilityReleasePath, "capability release", registryRecord.releaseSha256);
  const release = releaseEvidence.value;
  if (!scopedProfile) {
    assertNoGenericPainterEvidence(projectRoot, registryRecord);
    assertNoGenericPainterEvidence(projectRoot, release);
  }
  const reservedWeather=[WEATHER_VERSION,FIRST_WEATHER_VERSION].find(v=>v===release.modelCapabilityVersion || v===release.capabilityReleaseIdentity);
  if (reservedWeather) requireWeatherProductionAdmission(projectRoot,reservedWeather);
  if (scopedProfile) {
    invariant(release.modelCapabilityVersion === scopedProfile.version && release.capabilityReleaseIdentity === scopedProfile.version
      && release.capabilityScope === "world_evolution" && registryRecord.capabilityScope === "world_evolution", "scoped weather identity differs");
  } else {
    assertUnreservedWeatherVersion(release.modelCapabilityVersion, release.capabilityReleaseIdentity);
    invariant(release.capabilityScope !== "world_evolution" && registryRecord.capabilityScope !== "world_evolution", "scoped weather cannot use a generic release");
    assertNoScopedWeatherBindings(release.bindings);
  }
  invariant(release.schemaVersion === CAPABILITY_RELEASE_SCHEMA, "capability release schema mismatch");
  invariant(release.status === "released", "capability release status is not released");
  invariant(release.capabilityReleaseIdentity === registryRecord.capabilityReleaseIdentity, "capability release identity differs from trusted registry");
  validateSafeId(release.modelCapabilityVersion, "modelCapabilityVersion");

  const policyBinding = release.runtimeAutonomyPolicy;
  invariant(policyBinding?.contractId === RUNTIME_AUTONOMY_CONTRACT_ID, "capability release lacks runtime policy binding");
  invariant(policyBinding?.path === RUNTIME_AUTONOMY_POLICY_PATH, "capability release references an untrusted runtime policy path");
  const policyEvidence = readImmutableJson(projectRoot, policyBinding.path, "runtime autonomy policy", policyBinding.sha256);
  validateRuntimeAutonomyPolicy(policyEvidence.value);
  invariant(policyEvidence.sha256 === registryRecord.policyContractSha256, "trusted registry policy SHA mismatch");
  invariant(Array.isArray(policyBinding.allowedInternalActions), "allowedInternalActions is required");
  invariant(policyBinding.allowedInternalActions.every((action) => policyEvidence.value.releasedCapabilityInternalActions.includes(action)), "release contains an action outside runtime policy");
  invariant(Number.isInteger(policyBinding.maxInfrastructureRecoveryAttempts) && policyBinding.maxInfrastructureRecoveryAttempts >= 0, "recovery attempt limit is invalid");

  invariant(release.bindings && typeof release.bindings === "object" && !Array.isArray(release.bindings), "capability release bindings are required");
  invariant(canonicalJson(Object.keys(release.bindings).sort()) === canonicalJson([...REQUIRED_BINDING_ROLES].sort()), "capability release binding roles mismatch");
  const domain = scopedProfile ? recomputeWorldEvolutionReleaseDomain(projectRoot,scopedProfile.version,historicalDisplay) : null;
  if (domain) {
    invariant(canonicalJson(release.bindings) === canonicalJson(domain.bindings)
      && canonicalJson(release.programLineage) === canonicalJson(domain.programLineage), "scoped weather release differs from domain evidence");
  }
  const verifiedBindings = {};
  for (const role of REQUIRED_BINDING_ROLES) {
    const binding = release.bindings[role];
    invariant(binding && typeof binding === "object", `${role} binding is required`);
    validateSafeId(binding.identity, `${role}.identity`);
    let evidence;
    if (domain && binding.path.startsWith(".runtime/")) {
      const sha256 = sha256Of(fs.readFileSync(scopedRuntimeFile(projectRoot, binding.path)));
      invariant(sha256 === binding.sha256, `${role} scoped weather binding SHA mismatch`);
      evidence = {sha256};
    } else {
      evidence = readImmutableFile(projectRoot, binding.path, `${role} binding`, binding.sha256);
    }
    verifiedBindings[role] = { identity: binding.identity, path: binding.path, sha256: evidence.sha256 };
  }
  const bindingSetSha256 = sha256Of(release.bindings);
  invariant(bindingSetSha256 === registryRecord.bindingSetSha256, "trusted registry binding set SHA mismatch");

  validateProgramLineage(release.programLineage);
  const programLineageSha256 = sha256Of(release.programLineage);
  const adjudicationBinding = release.machineReleaseAdjudication;
  invariant(adjudicationBinding && typeof adjudicationBinding === "object", "machine release adjudication binding is required");
  invariant(adjudicationBinding.path === registryRecord.machineReleaseAdjudicationPath, "machine adjudication path differs from trusted registry");
  invariant(adjudicationBinding.sha256 === registryRecord.machineReleaseAdjudicationSha256, "machine adjudication SHA differs from trusted registry");
  const adjudicationEvidence = readImmutableJson(projectRoot, adjudicationBinding.path, "machine release adjudication", adjudicationBinding.sha256);
  const adjudication = adjudicationEvidence.value;
  if (!scopedProfile) assertNoGenericPainterEvidence(projectRoot, adjudication);
  invariant(adjudication.schemaVersion === MACHINE_RELEASE_ADJUDICATION_SCHEMA, "machine release adjudication schema mismatch");
  invariant(adjudication.status === "released", "machine release adjudication is not released");
  invariant(adjudication.writerIdentity === RELEASE_ORCHESTRATOR_IDENTITY, "machine release adjudication writer mismatch");
  invariant(adjudication.capabilityReleaseIdentity === release.capabilityReleaseIdentity, "machine adjudication release identity mismatch");
  invariant(adjudication.bindingSetSha256 === bindingSetSha256, "machine adjudication binding set mismatch");
  invariant(adjudication.policyContractSha256 === policyEvidence.sha256, "machine adjudication policy mismatch");
  invariant(adjudication.programLineageSha256 === programLineageSha256, "machine adjudication program lineage mismatch");
  validateEvidence(adjudication.evidence);

  let verifiedIssuer = null;
  if (scopedProfile) {
    invariant(release.ticketIssuer === null && registryRecord.ticketIssuerIdentity === null && registryRecord.ticketIssuerKeyId === null
      && registryRecord.ticketIssuerPublicKeySha256 === null && release.outputRoot === null && policyBinding.allowedInternalActions.length === 0
      && policyBinding.maxInfrastructureRecoveryAttempts === 0, "weather release cannot grant a ticket, generic output or internal action");
    invariant(release.createdBy === RELEASE_ORCHESTRATOR_IDENTITY && release.ownerDecisionUsed === false
      && adjudication.ownerDecisionUsed === false && adjudication.capabilityScope === "world_evolution"
      && canonicalJson(adjudication.evidence) === canonicalJson(domain.releaseEvidence), "weather adjudication differs from verified domain evidence");
    invariant(adjudication.adjudicatedStage && adjudication.lifecycleState?.path === `.runtime/ai-painter/capability-lifecycle/${scopedProfile.version}/state.json`,
      "weather adjudicated lifecycle evidence required");
    const transitionBindings=lifecycleTransition ? [
      {path:capabilityReleasePath,sha256:releaseEvidence.sha256},
      scopedRegistryBindingAtRelease(projectRoot,scopedProfile.version),
    ] : null;
    const state = verifyWorldEvolutionReleaseLifecycle(projectRoot, scopedProfile.version,lifecycleTransition ? ["machine_release_adjudicated","released"] : ["released"],
      adjudication.adjudicatedStage,transitionBindings);
    if (state.state === "released") invariant(state.releaseIdentity === scopedProfile.version, "weather lifecycle release identity differs");
  } else {
    const issuer = release.ticketIssuer;
    invariant(issuer && typeof issuer === "object", "ticket issuer binding is required");
    validateSafeId(issuer.identity, "ticket issuer identity");
    validateSafeId(issuer.keyId, "ticket issuer keyId");
    invariant(issuer.identity === registryRecord.ticketIssuerIdentity, "ticket issuer identity differs from registry");
    invariant(issuer.keyId === registryRecord.ticketIssuerKeyId, "ticket issuer key differs from registry");
    const publicKeyEvidence = readImmutableFile(projectRoot, issuer.publicKeyPath, "ticket issuer public key", issuer.publicKeySha256);
    invariant(publicKeyEvidence.sha256 === registryRecord.ticketIssuerPublicKeySha256, "ticket issuer public key differs from registry");
    const publicKey = createPublicKey(publicKeyEvidence.bytes);
    invariant(typeof release.outputRoot === "string" && SAFE_RUNTIME_NAMESPACE_PATTERN.test(release.outputRoot), "outputRoot must be a project runtime namespace");
    invariant(!release.outputRoot.includes("..") && !release.outputRoot.includes("\\"), "outputRoot must be normalized");
    verifiedIssuer = { identity: issuer.identity, keyId: issuer.keyId, publicKeyPath: issuer.publicKeyPath, publicKeySha256: publicKeyEvidence.sha256, publicKey };
  }

  verifyCapabilityReleaseLedger(projectRoot, capabilityReleasePath, releaseEvidence.sha256, registryRecord,
    scopedProfile ? "weather" : "capability");

  return deepFreeze({
    verificationStatus: "verified_from_machine_adjudication_and_trusted_registry",
    capabilityReleasePath,
    capabilityReleaseSha256: releaseEvidence.sha256,
    trustedReleaseRegistryPath,
    trustedReleaseRegistrySha256: registryEvidence.sha256,
    policyPath: policyBinding.path,
    policySha256: policyEvidence.sha256,
    release,
    verifiedBindings,
    machineReleaseAdjudicationPath: adjudicationBinding.path,
    machineReleaseAdjudicationSha256: adjudicationEvidence.sha256,
    ticketIssuer: verifiedIssuer,
  });
}

function verifyCapabilityReleaseLedger(projectRoot, capabilityReleasePath, releaseSha256, registryRecord, label) {
  const ledger = new DatabaseSync(scopedRuntimeFile(projectRoot, ".runtime/ai-painter/capability-release-ledger.sqlite", label), {readOnly:true});
  const failures = [];
  try {
    const rows = ledger.prepare("SELECT * FROM releases WHERE capability_release_identity=?").all(registryRecord.capabilityReleaseIdentity);
    const row = rows[0];
    invariant(rows.length === 1 && row.release_path === capabilityReleasePath && row.release_sha256 === releaseSha256
      && row.registry_revision === registryRecord.registryRevision && row.owner_decision_used === 0, `${label} release ledger differs`);
  } catch (error) { failures.push(error); }
  finally { closeCapabilityDatabase(ledger, failures, "capability_release_ledger_read_failed"); }
}

function closeCapabilityDatabase(database, failures, fallbackMessage) {
  try { database.close(); } catch (error) { failures.push(error); }
  if (failures.length > 1) throw new AggregateError(failures,
    failures[0] instanceof Error ? failures[0].message : fallbackMessage, { cause: failures[0] });
  if (failures.length === 1) throw failures[0];
}

export function validateReleasedCapabilityBinding(options) {
  return loadAndValidateReleasedCapabilityBinding(options);
}

export function classifyActionAuthority(action, context = {}) {
  if (POLICY_BOUNDARY_CLASSES.has(action) || context.policyBoundary === true) return "blocked_policy_boundary";
  if (LOCAL_CAPABILITY_LIFECYCLE_ACTIONS.has(action) || context.capabilityImplementationChanged === true) return "local_capability_lifecycle_action";
  if (action in INTERNAL_ACTION_TARGETS) return "released_capability_internal_action";
  return "denied_unknown_action";
}

export function deriveRuntimeCapabilityTicket({
  projectRoot, capabilityReleasePath, trustedReleaseRegistryPath, action, currentState, targetState,
  inputEvidence, programLineage, outputNamespace, attemptNumber = 1, context = {}, issuedAt,
  expiresAt, nonce = randomBytes(16).toString("hex"), signingPrivateKey,
}) {
  const verified = loadAndValidateReleasedCapabilityBinding({ projectRoot, capabilityReleasePath, trustedReleaseRegistryPath });
  const capabilityRelease = verified.release;
  invariant(classifyActionAuthority(action, context) === "released_capability_internal_action", `action ${action} is not a released-capability runtime action`);
  invariant(capabilityRelease.runtimeAutonomyPolicy.allowedInternalActions.includes(action), `action ${action} is outside released capability scope`);
  invariant(EXECUTION_STATES.includes(currentState) && EXECUTION_STATES.includes(targetState), "unknown execution state");
  invariant(INTERNAL_ACTION_TARGETS[action].includes(`${currentState}:${targetState}`), `action ${action} cannot perform requested transition`);
  invariant(ALLOWED_TRANSITIONS[currentState]?.includes(targetState), "state transition is not allowed");
  validateEvidence(inputEvidence);
  validateProgramLineage(programLineage);
  invariant(canonicalJson(programLineage) === canonicalJson(capabilityRelease.programLineage), "program lineage differs from capability release");
  invariant(Number.isInteger(attemptNumber) && attemptNumber >= 1, "attemptNumber must be a positive integer");
  if (action === "infrastructure.recover_bounded") {
    invariant(attemptNumber <= capabilityRelease.runtimeAutonomyPolicy.maxInfrastructureRecoveryAttempts, "infrastructure recovery attempt limit exceeded");
  } else invariant(attemptNumber === 1, "non-recovery internal actions are single-attempt");
  invariant(typeof outputNamespace === "string" && SAFE_RUNTIME_NAMESPACE_PATTERN.test(outputNamespace), "outputNamespace must be a project runtime namespace");
  invariant(!outputNamespace.includes("..") && !outputNamespace.includes("\\"), "outputNamespace must be normalized");
  invariant(outputNamespace.startsWith(`${capabilityRelease.outputRoot}/`), "outputNamespace is outside capability release outputRoot");
  invariant(typeof issuedAt === "string" && !Number.isNaN(Date.parse(issuedAt)), "issuedAt must be an ISO timestamp");
  invariant(typeof expiresAt === "string" && !Number.isNaN(Date.parse(expiresAt)), "expiresAt must be an ISO timestamp");
  invariant(Date.parse(expiresAt) > Date.parse(issuedAt), "ticket expiry must be after issue time");
  validateSafeId(nonce, "ticket nonce");
  invariant(signingPrivateKey, "machine signing private key is required");
  const derivedPublicKey = createPublicKey(signingPrivateKey).export({ type: "spki", format: "pem" });
  invariant(sha256Of(Buffer.from(derivedPublicKey)) === verified.ticketIssuer.publicKeySha256, "machine signing key is not the trusted ticket issuer");

  const ticketBody = {
    schemaVersion: "ai-painter-runtime-capability-ticket-v3",
    ticketId: `rct-${sha256Of({ release: capabilityRelease.capabilityReleaseIdentity, action, currentState, targetState, inputEvidence, attemptNumber, outputNamespace, nonce }).slice(0, 32)}`,
    issuerIdentity: verified.ticketIssuer.identity,
    issuerKeyId: verified.ticketIssuer.keyId,
    capabilityReleaseIdentity: capabilityRelease.capabilityReleaseIdentity,
    capabilityReleasePath: verified.capabilityReleasePath,
    capabilityReleaseSha256: verified.capabilityReleaseSha256,
    trustedReleaseRegistryPath: verified.trustedReleaseRegistryPath,
    trustedReleaseRegistrySha256: verified.trustedReleaseRegistrySha256,
    policyContractId: RUNTIME_AUTONOMY_CONTRACT_ID,
    policyContractPath: verified.policyPath,
    policyContractSha256: verified.policySha256,
    action, currentState, targetState,
    inputEvidence: canonicalize(inputEvidence),
    programLineage: canonicalize(programLineage),
    outputNamespace, attemptNumber, nonce, issuedAt, expiresAt,
    noPrivilegeEscalation: true,
    singleUse: true,
    status: "issued_not_consumed",
  };
  const ticketSha256 = sha256Of(ticketBody);
  const signedEnvelope = canonicalJson({ ...ticketBody, ticketSha256 });
  const machineSignature = signBytes(null, Buffer.from(signedEnvelope, "utf8"), signingPrivateKey).toString("base64url");
  return deepFreeze({ ...ticketBody, ticketSha256, machineSignature });
}

export function validateRuntimeCapabilityTicketIntegrity(ticket, { publicKey, issuerIdentity, issuerKeyId } = {}) {
  invariant(ticket && typeof ticket === "object" && !Array.isArray(ticket), "ticket is required");
  invariant(publicKey, "trusted ticket issuer public key is required");
  validateSha256(ticket.ticketSha256, "ticketSha256");
  invariant(ticket.issuerIdentity === issuerIdentity, "ticket issuer identity mismatch");
  invariant(ticket.issuerKeyId === issuerKeyId, "ticket issuer key mismatch");
  invariant(typeof ticket.machineSignature === "string" && ticket.machineSignature.length > 0, "machine signature is required");
  const { ticketSha256, machineSignature, ...ticketBody } = ticket;
  invariant(sha256Of(ticketBody) === ticketSha256, "ticket SHA-256 mismatch");
  const signedEnvelope = canonicalJson({ ...ticketBody, ticketSha256 });
  invariant(verifyBytes(null, Buffer.from(signedEnvelope, "utf8"), publicKey, Buffer.from(machineSignature, "base64url")), "ticket machine signature mismatch");
  invariant(ticket.status === "issued_not_consumed", "ticket is not consumable");
  invariant(ticket.singleUse === true && ticket.noPrivilegeEscalation === true, "ticket safety flags are invalid");
  return true;
}

export function applyRuntimeStateTransition(ticket, executionState, {
  projectRoot,
  ticketLedgerPath = DEFAULT_TICKET_LEDGER_PATH,
  consumedAt = new Date().toISOString(),
} = {}) {
  const verified = loadAndValidateReleasedCapabilityBinding({
    projectRoot,
    capabilityReleasePath: ticket.capabilityReleasePath,
    trustedReleaseRegistryPath: ticket.trustedReleaseRegistryPath,
  });
  validateRuntimeCapabilityTicketIntegrity(ticket, {
    publicKey: verified.ticketIssuer.publicKey,
    issuerIdentity: verified.ticketIssuer.identity,
    issuerKeyId: verified.ticketIssuer.keyId,
  });
  invariant(!Number.isNaN(Date.parse(consumedAt)), "consumedAt must be an ISO timestamp");
  invariant(Date.parse(consumedAt) >= Date.parse(ticket.issuedAt), "ticket cannot be consumed before issue time");
  invariant(Date.parse(consumedAt) <= Date.parse(ticket.expiresAt), "ticket is expired");
  invariant(verified.capabilityReleaseSha256 === ticket.capabilityReleaseSha256, "ticket release SHA no longer matches trusted release");
  invariant(verified.trustedReleaseRegistrySha256 === ticket.trustedReleaseRegistrySha256, "ticket registry SHA no longer matches trusted registry");
  invariant(verified.policySha256 === ticket.policyContractSha256, "ticket policy SHA no longer matches trusted policy");
  invariant(executionState?.capabilityReleaseIdentity === ticket.capabilityReleaseIdentity, "ticket capability release mismatch");
  invariant(executionState?.currentState === ticket.currentState, "ticket current state mismatch");

  const ledgerAbsolutePath = resolveInsideProject(projectRoot, ticketLedgerPath, "ticketLedgerPath");
  invariant(ticketLedgerPath.startsWith(".runtime/ai-painter/"), "ticket ledger must be in the AI Painter runtime namespace");
  fs.mkdirSync(path.dirname(ledgerAbsolutePath), { recursive: true });
  const db = new DatabaseSync(ledgerAbsolutePath);
  const failures = [];
  try {
    db.exec(`
      PRAGMA busy_timeout=5000;
      PRAGMA journal_mode=WAL;
      PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS runtime_capability_ticket_consumptions (
        ticket_id TEXT PRIMARY KEY,
        ticket_sha256 TEXT NOT NULL UNIQUE,
        capability_release_identity TEXT NOT NULL,
        action TEXT NOT NULL,
        from_state TEXT NOT NULL,
        to_state TEXT NOT NULL,
        output_namespace TEXT NOT NULL,
        consumed_at_utc TEXT NOT NULL,
        consumption_json TEXT NOT NULL,
        UNIQUE(capability_release_identity, action, output_namespace)
      );
    `);
    const consumption = {
      schemaVersion: "ai-painter-runtime-capability-consumption-v3",
      ticketId: ticket.ticketId,
      ticketSha256: ticket.ticketSha256,
      issuerIdentity: ticket.issuerIdentity,
      issuerKeyId: ticket.issuerKeyId,
      capabilityReleaseIdentity: ticket.capabilityReleaseIdentity,
      action: ticket.action,
      fromState: ticket.currentState,
      toState: ticket.targetState,
      outputNamespace: ticket.outputNamespace,
      status: "consumed_once_persisted",
      consumedAt,
    };
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(`
        INSERT INTO runtime_capability_ticket_consumptions(
          ticket_id, ticket_sha256, capability_release_identity, action,
          from_state, to_state, output_namespace, consumed_at_utc, consumption_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        ticket.ticketId, ticket.ticketSha256, ticket.capabilityReleaseIdentity, ticket.action,
        ticket.currentState, ticket.targetState, ticket.outputNamespace, consumedAt, JSON.stringify(consumption),
      );
      db.exec("COMMIT");
    } catch (error) {
      try { db.exec("ROLLBACK"); } catch (rollbackError) { failures.push(rollbackError); }
      // SQLite extended constraint codes: PRIMARYKEY and UNIQUE. Busy, IO and
      // other constraint failures do not establish that a ticket was replayed.
      if (error?.code === "ERR_SQLITE_ERROR" && [1555, 2067].includes(error.errcode)) {
        throw new Error(`ticket replay or output reuse rejected: ${error.message}`, { cause: error });
      }
      throw error;
    }
    executionState.currentState = ticket.targetState;
    return Object.freeze({ ...consumption, resultingState: executionState.currentState, ticketLedgerPath });
  } catch (error) {
    failures.unshift(error);
  } finally { closeCapabilityDatabase(db, failures, "runtime_ticket_persistence_failed"); }
}

export function adjudicateBoundedDecision({ decisionSetId, ruleVersion, optionIds, matchedOptionIds, evidenceReferences, evidenceComplete }) {
  validateSafeId(decisionSetId, "decisionSetId");
  validateSafeId(ruleVersion, "ruleVersion");
  invariant(Array.isArray(optionIds) && optionIds.length >= 2, "at least two bounded options are required");
  invariant(new Set(optionIds).size === optionIds.length, "decision options must be unique");
  invariant(Array.isArray(matchedOptionIds), "matchedOptionIds must be an array");
  validateEvidence(evidenceReferences);
  invariant(matchedOptionIds.every((id) => optionIds.includes(id)), "matched option is outside bounded decision set");
  const uniqueMatches = [...new Set(matchedOptionIds)];
  if (evidenceComplete !== true || uniqueMatches.length !== 1) {
    return Object.freeze({
      decisionSetId,
      ruleVersion,
      status: "blocked_policy_boundary",
      failureCode: evidenceComplete !== true ? "evidence_incomplete" : "evidence_ambiguous",
      matchedOption: null,
      rejectedOptions: [],
      ownerResponseRequired: false,
      evidenceReferences: canonicalize(evidenceReferences),
    });
  }
  const matchedOption = uniqueMatches[0];
  return Object.freeze({
    decisionSetId,
    ruleVersion,
    status: "uniquely_adjudicated",
    matchedOption,
    rejectedOptions: optionIds.filter((id) => id !== matchedOption),
    reason: "exactly_one_frozen_rule_option_matched",
    ownerResponseRequired: false,
    evidenceReferences: canonicalize(evidenceReferences),
  });
}

export function createPolicyBoundaryReport({ reportId, boundaryClass, evidenceReferences, detectedAt, safeAlternative = null }) {
  validateSafeId(reportId, "reportId");
  invariant(POLICY_BOUNDARY_CLASSES.has(boundaryClass), "unknown policy boundary class");
  validateEvidence(evidenceReferences);
  invariant(typeof detectedAt === "string" && !Number.isNaN(Date.parse(detectedAt)), "detectedAt must be an ISO timestamp");
  return deepFreeze({
    schemaVersion: "ai-painter-policy-boundary-report-v1",
    reportId,
    status: "blocked_policy_boundary",
    boundaryClass,
    detectedAt,
    safeAlternative,
    ownerAuthorizationRequested: false,
    ownerResponseRequired: false,
    evidenceReferences: canonicalize(evidenceReferences),
  });
}
