import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  CAPABILITY_RELEASE_SCHEMA, REQUIRED_BINDING_ROLES, RELEASE_ORCHESTRATOR_IDENTITY,
  RUNTIME_AUTONOMY_POLICY_PATH, TRUSTED_RELEASE_REGISTRY_PATH, TRUSTED_RELEASE_REGISTRY_SCHEMA,
  loadAndValidateReleasedCapabilityBinding, sha256Of,
} from "../lib/ai-painter-autonomous-package-decision-core-v3.mjs";
import {publishMachineAdjudicatedCapability} from "../lib/ai-painter-machine-capability-release-orchestrator-v1.mjs";

const sourceRoot = path.resolve(import.meta.dirname, "../..");
// Static imports of the existing production command. No directory grants or
// fixture helpers. New dependencies must be reviewed before this list grows.
const cliSources = [
  "scripts/publish-ai-painter-machine-capability-release.mjs",
  "scripts/lib/ai-painter-autonomous-package-decision-core-v3.mjs",
  "scripts/lib/runtime-working-directory.mjs",
  "scripts/lib/ai-painter-capability-scope-admission.mjs",
  "scripts/lib/world-weather-release-policy-reader.mjs",
  "scripts/lib/natural-world-baseline-proof.mjs",
  "scripts/lib/natural-world-producer-files.mjs",
  "scripts/lib/natural-world-evolution-input.mjs",
  "scripts/lib/natural-world-temporal-data.mjs",
  "scripts/lib/world-weather-field-domain.mjs",
  "scripts/lib/world-weather-dataset-release.mjs",
  "scripts/lib/ai-painter-machine-capability-release-orchestrator-v1.mjs",
  "scripts/lib/ai-painter-capability-lifecycle-v1.mjs",
  "scripts/lib/world-weather-release-policy.mjs",
  "scripts/lib/world-environment-target-profile.mjs",
  "scripts/lib/world-environment-initialization.mjs",
  "scripts/lib/world-environment-qualification.mjs",
  "scripts/lib/world-environment-evidence.mjs"
];
const releaseInputs = [
  "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v14.json",
  "data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-825f98d31dc8744d3b55fa4a5aa2c37d9b43289176a4ac3d792fdb6c26a8963d/manifest.json",
  "scripts/build-ai-assisted-cold-start-dataset-package.mjs",
  "scripts/lib/ai-painter-source-correction-publication-v1.mjs",
  "scripts/lib/ai-painter-source-correction-review-v1.mjs",
  "scripts/lib/ai-painter-source-correction-intake-v1.mjs",
  "scripts/lib/ai-assisted-style-fingerprint.mjs",
  "scripts/lib/ai-assisted-condition-alignment.mjs",
  "scripts/lib/complete-map-world-frame-integrity.mjs",
  "ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py",
  "ml/ai-painter/src/ai_painter/complete_world/split_release.py",
  "ml/ai-painter/src/ai_painter/complete_world/mvp_dataset_release.py",
  "ml/ai-painter/src/ai_painter/complete_world/mvp_denoiser_release.py",
  "ml/ai-painter/scripts/publish_source_correction_dataset_v1.py",
  "scripts/lib/ai-painter-guide-source-dataset.mjs",
  "scripts/lib/ai-painter-source-correction-intake-v2.mjs",
  "scripts/lib/ai-painter-corrected-parent-replay.mjs",
  "scripts/lib/ai-painter-guide-source-review.mjs",
  "scripts/lib/ai-painter-guide-source-review-parent.mjs"
];
const [policyPath, manifestPath, ...programs] = releaseInputs;

function fixture(t) {
  const parent = fs.realpathSync(os.tmpdir());
  const root = fs.mkdtempSync(path.join(parent, "painter-release-"));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), parent);
    assert(path.basename(root).startsWith("painter-release-"));
    fs.rmSync(root, {recursive:true,force:true});
  });
  function write(relative, value) {
    const file = path.resolve(root,relative);
    assert(file.startsWith(root+path.sep));
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value));
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file,bytes);
    return {path:relative,sha256:sha256Of(bytes)};
  }
  const registry = {
    schemaVersion:TRUSTED_RELEASE_REGISTRY_SCHEMA, contractId:TRUSTED_RELEASE_REGISTRY_SCHEMA,
    status:"active_no_capability_release", registryRevision:0, releaseRecords:[],
    releaseRoot:"data/ai-painter/capability-releases",
    uniqueWriter:{identity:RELEASE_ORCHESTRATOR_IDENTITY,compareAndSwapRevisionRequired:true,
      sqliteTransactionRequired:true,atomicFileReplaceRequired:true},
    trustBoundary:{callerSuppliedVerificationFlagsAccepted:false,ownerDecisionAcceptedAsReleaseAuthority:false,
      registryEntryRequired:true,releaseFileSha256MustBeRecomputed:true,machineReleaseAdjudicationSha256MustBeRecomputed:true,
      allBoundArtifactSha256ValuesMustBeRecomputed:true,unknownReleaseRejected:true,revokedReleaseRejected:true},
  };
  write(TRUSTED_RELEASE_REGISTRY_PATH,registry);
  return {root, write, registry};
}

function snapshot(root) {
  return Object.fromEntries(fs.readdirSync(root,{recursive:true}).sort().map(name => {
    const file = path.join(root,name);
    return [name,fs.statSync(file).isFile() ? sha256Of(fs.readFileSync(file)) : null];
  }));
}

const painterContract = "data/ai-painter/system-governance/ai-painter-complete-map-condition-contract-v1.json";
const painterWriter = "scripts/lib/ai-painter-machine-capability-release-orchestrator-v1.mjs";

function painterFixture(t) {
  const f = fixture(t);
  const copy = file => f.write(file, fs.readFileSync(path.join(sourceRoot, file)));
  copy(RUNTIME_AUTONOMY_POLICY_PATH);
  const writer = copy(painterWriter);
  const condition = copy(painterContract);
  const policy = JSON.parse(fs.readFileSync(path.join(sourceRoot,policyPath)));
  assert.equal(policy.sourceRelease.path,manifestPath);
  const dataset = copy(manifestPath);
  assert.equal(dataset.sha256, policy.sourceRelease.sha256);
  const manifest = JSON.parse(fs.readFileSync(path.join(f.root,dataset.path)));
  assert.deepEqual(manifest.identityPayload.verifierPrograms.map(x=>x.path),programs);
  const retained = [];
  for (const ref of manifest.identityPayload.verifierPrograms) {
    const live = copy(ref.path);
    if (live.sha256 !== ref.sha256) {
      const source = path.posix.dirname(manifest.identityPayload.verificationRequest.path)
        + "/retained-programs/" + ref.sha256 + ".source";
      assert.equal(copy(source).sha256, ref.sha256);
      retained.push(source);
    }
  }
  assert.equal(retained.length, 5);
  const bindings = {
    conditionContract: {identity:JSON.parse(fs.readFileSync(path.join(f.root,condition.path))).conditionContractIdentity,...condition},
    datasetRelease: {identity:manifest.datasetReleaseIdentity,...dataset},
  };
  const draft = {schemaVersion:"ai-painter-capability-release-draft-v1", capabilityScope:"ai_painter",
    bindings, programLineage:{releaseOrchestrator:writer.sha256}};
  const options = {root:f.root,expectedRegistryRevision:0,requiredCapabilityScope:"ai_painter"};
  return { f, draft, options, manifest, retained };
}

test("Painter reads the pinned condition and dataset verifier bytes without granting a model or reading pixels", t => {
  const {f, draft, options, manifest, retained} = painterFixture(t);
  const before = snapshot(f.root);
  const publish = (body, code, opt=options) => assert.throws(() => publishMachineAdjudicatedCapability(body,opt), error => {
    assert.equal(error.code, code);
    assert.equal(error.productionAdmitted,false);
    assert.equal(error.assessment.requiredCapabilityScope,"ai_painter");
    if (code === "painter_bindings_incomplete") {
      assert.equal(error.assessment.verifiedDatasetPrograms, manifest.identityPayload.verifierPrograms.length);
      assert.deepEqual(error.assessment.missing, ["modelArtifact","reviewContract","runtimeInterfaceContract"]);
    }
    return true;
  });
  publish({...draft, productionAdmitted:true, passed:true}, "painter_bindings_incomplete");
  publish(draft, "painter_registry_revision_conflict", {...options,expectedRegistryRevision:1});
  publish({...draft,capabilityScope:"world_evolution"}, "painter_scope_mismatch");
  publish({...draft,programLineage:{releaseOrchestrator:"0".repeat(64)}}, "painter_writer_lineage_unverified");
  publish({...draft,programLineage:{releaseOrchestrator:"0".repeat(64), unrelated:draft.programLineage.releaseOrchestrator}},
    "painter_writer_lineage_unverified");
  const {conditionContract,datasetRelease} = draft.bindings;
  publish({bindings:{conditionContract:{identity:"renamed",path:"alias.json",sha256:conditionContract.sha256}}},
    "painter_explicit_scope_required", {root:f.root,expectedRegistryRevision:0});
  publish({...draft,bindings:{conditionContract:{...conditionContract,sha256:"0".repeat(64)}}}, "painter_condition_invalid");
  publish({...draft,bindings:{conditionContract,datasetRelease:{...datasetRelease,identity:"foreign"}}}, "painter_dataset_or_lineage_invalid");
  const modelArtifact = {path:".runtime/ai-painter/native-stage0-formal-training/unqualified/recovery.pt"};
  publish({...draft,bindings:{...draft.bindings,modelArtifact}}, "painter_stage0_not_final_model");
  publish({...draft,bindings:{...draft.bindings,modelArtifact:{passed:true},reviewContract:{passed:true},
    runtimeInterfaceContract:{passed:true}}}, "painter_binding_invalid");
  publish({bindings:draft.bindings}, "painter_explicit_scope_required", {root:f.root,expectedRegistryRevision:0});
  assert.deepEqual(snapshot(f.root),before);
  for (const source of retained) {
    const original = fs.readFileSync(path.join(f.root, source));
    f.write(source, Buffer.from("changed retired program"));
    publish(draft, "painter_dataset_or_lineage_invalid");
    f.write(source, original);
  }
  f.write(manifest.identityPayload.verifierPrograms[0].path, Buffer.from("replaced"));
  publish(draft, "painter_dataset_or_lineage_invalid");
});

test("Painter CLI returns the same bounded refusal with no write permission", t => {
  const {f,draft,manifest,retained} = painterFixture(t);
  f.write("draft.json",draft);
  const before = snapshot(f.root);
  const inputs = ["draft.json",TRUSTED_RELEASE_REGISTRY_PATH,RUNTIME_AUTONOMY_POLICY_PATH,painterContract,
    manifestPath,painterWriter,...programs,...retained];
  const allowed = [...cliSources.map(file=>path.join(sourceRoot,file)),...inputs.map(file=>path.join(f.root,file))];
  assert(allowed.every(file=>!file.includes("*") && fs.statSync(file).isFile()));
  const result = spawnSync(process.execPath, ["--permission",...allowed.map(file=>"--allow-fs-read="+file),
    path.join(sourceRoot,cliSources[0]),"--draft","draft.json","--expected-registry-revision","0",
    "--required-capability-scope","ai_painter"],
    {cwd:f.root,encoding:"utf8",windowsHide:true,timeout:10000,
      env:{SystemRoot:process.env.SystemRoot,NODE_NO_WARNINGS:"1",UV_THREADPOOL_SIZE:"1"}});
  assert.equal(result.status,1,result.stderr);
  const message = JSON.parse(result.stderr);
  assert.equal(message.status,"painter_bindings_incomplete");
  assert.equal(message.assessment.verifiedDatasetPrograms,manifest.identityPayload.verifierPrograms.length);
  assert.equal(message.assessment.productionAdmitted,false);
  assert.deepEqual(snapshot(f.root),before);
});

// Only invalid, incomplete declarations. No issuer, ledger, lifecycle, model
// or independent test credentials are created by these fixtures.
function invalidRecord(f) {
  const {registry,write} = f;
  const capabilityReleaseIdentity = "untrusted-painter-test", modelCapabilityVersion = "untrusted-test-model";
  const bindings = Object.fromEntries(REQUIRED_BINDING_ROLES.map(role =>
    [role,{identity:role+"-unavailable",path:"missing/"+role,sha256:"0".repeat(64)}]));
  const release = {schemaVersion:CAPABILITY_RELEASE_SCHEMA,capabilityReleaseIdentity,modelCapabilityVersion,
    status:"released",capabilityScope:"wrong_domain",bindings};
  const prefix = registry.releaseRoot+"/"+capabilityReleaseIdentity+"/";
  const releasePath = prefix+"release.json";
  const record = {capabilityReleaseIdentity,capabilityScope:"wrong_domain",status:"released_trusted",registryRevision:1,
    releasePath,releaseSha256:write(releasePath,release).sha256,bindingSetSha256:sha256Of(bindings),
    machineReleaseAdjudicationPath:prefix+"missing.json",machineReleaseAdjudicationSha256:"0".repeat(64),
    ticketIssuerIdentity:"missing",ticketIssuerKeyId:"missing",ticketIssuerPublicKeySha256:"0".repeat(64),
    policyContractSha256:"0".repeat(64)};
  Object.assign(registry,{status:"active_with_capability_release",registryRevision:1,releaseRecords:[record]});
  write(TRUSTED_RELEASE_REGISTRY_PATH,registry);
  return {release,record,releasePath};
}

test("Painter reader refuses absent, foreign and re-labelled records and preserves prior bytes", t => {
  const {f, draft, options} = painterFixture(t);
  const read = {projectRoot:f.root,trustedReleaseRegistryPath:TRUSTED_RELEASE_REGISTRY_PATH,requiredCapabilityScope:"ai_painter"};
  const reject = code => assert.throws(()=>loadAndValidateReleasedCapabilityBinding(read), {code, productionAdmitted:false});
  reject("painter_release_not_registered");
  const {release,record,releasePath} = invalidRecord(f);
  read.capabilityReleasePath = releasePath;
  reject("painter_scope_mismatch");
  record.capabilityScope = "ai_painter";
  f.write(TRUSTED_RELEASE_REGISTRY_PATH,f.registry);
  assert.throws(()=>loadAndValidateReleasedCapabilityBinding({...read,requiredCapabilityScope:undefined}),
    {code:"painter_explicit_scope_required"});
  reject("painter_registered_binding_mismatch");
  release.capabilityScope = "ai_painter";
  record.releaseSha256 = f.write(releasePath,release).sha256;
  f.write(TRUSTED_RELEASE_REGISTRY_PATH,f.registry);
  const before = snapshot(f.root);
  reject("painter_condition_invalid");
  const candidate = {...draft,capabilityReleaseIdentity:release.capabilityReleaseIdentity,
    modelCapabilityVersion:release.modelCapabilityVersion,bindings:{...release.bindings,...draft.bindings}};
  const publishOptions = {...options,expectedRegistryRevision:1};
  assert.throws(()=>publishMachineAdjudicatedCapability(candidate,publishOptions),{code:"painter_model_dataset_conflict"});
  const changed = {...candidate,modelCapabilityVersion:"unregistered-other-model"};
  assert.throws(()=>publishMachineAdjudicatedCapability(changed,publishOptions),{code:"painter_release_identity_conflict"});
  assert.throws(()=>publishMachineAdjudicatedCapability({...changed,capabilityReleaseIdentity:"unregistered-other-release"},
    publishOptions),{code:"painter_domain_qualification_unregistered"});
  assert.deepEqual(snapshot(f.root),before);
});

test("Painter reader reports unavailable originals without replacing the last record", t => {
  const f = fixture(t);
  const {record,releasePath} = invalidRecord(f);
  record.capabilityScope = "ai_painter";
  f.write(TRUSTED_RELEASE_REGISTRY_PATH,f.registry);
  const read = {projectRoot:f.root,trustedReleaseRegistryPath:TRUSTED_RELEASE_REGISTRY_PATH,
    requiredCapabilityScope:"ai_painter",capabilityReleasePath:releasePath};
  function refusal(code) {
    const before = snapshot(f.root);
    assert.throws(()=>loadAndValidateReleasedCapabilityBinding(read), {code,productionAdmitted:false});
    assert.deepEqual(snapshot(f.root),before);
  }
  f.write(releasePath,{changed:true});
  refusal("painter_release_artifact_unavailable");
  fs.unlinkSync(path.join(f.root,releasePath));
  refusal("painter_release_artifact_unavailable");
  record.status = "revoked";
  f.write(TRUSTED_RELEASE_REGISTRY_PATH,f.registry);
  refusal("painter_release_not_trusted");
  f.write(TRUSTED_RELEASE_REGISTRY_PATH,{});
  refusal("painter_registry_unavailable");
  function rejectPublish(code) {
    const before = snapshot(f.root);
    assert.throws(()=>publishMachineAdjudicatedCapability({capabilityScope:"ai_painter"},
      {root:f.root,requiredCapabilityScope:"ai_painter",expectedRegistryRevision:1}), {code,productionAdmitted:false});
    assert.deepEqual(snapshot(f.root),before);
  }
  rejectPublish("painter_registry_unavailable");
  f.write(TRUSTED_RELEASE_REGISTRY_PATH,f.registry);
  rejectPublish("painter_runtime_policy_unavailable");
});
