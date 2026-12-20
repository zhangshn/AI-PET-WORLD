import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { createHash } from "node:crypto"
import { spawnSync } from "node:child_process"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import sharp from "sharp"
import { fixture, runIntake } from "./helpers/original-image-source-fixture.mjs"

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const programs = ["scripts/intake-original-image.mjs", "scripts/lib/original-image-library-contract.mjs",
  "scripts/lib/ai-painter-source-correction-intake-v2.mjs", "scripts/lib/ai-painter-corrected-parent-replay.mjs",
  "scripts/lib/ai-painter-stage4-dataset-audit.mjs", "scripts/lib/ai-painter-guide-source-dataset.mjs"]

// The parent replay has its own real-byte integration test. This private process
// isolates the downstream CLI and never modifies the project library.
async function scenario(t) {
  const f = await fixture(t), r = f.request, input = r.sourceCorrection
  const get = p => JSON.parse(fs.readFileSync(path.join(f.root,p)))
  const policyPath = input.sourcePolicy.path, doc = fs.readFileSync(path.join(project,policyPath))
  input.sourcePolicy=f.put(policyPath,doc)
  const version=/^文档版本：`([^`]+)`$/m.exec(doc.toString())[1]
  r.aiAssistedColdStart.policyVersion=version
  input.schemaVersion="source-correction-intake-evidence-request-v2"
  const parentRecord = get(input.parentSourceRecord.path), guide=input.guide
  const task=get(input.task.path),semantic=createHash("sha256").update(JSON.stringify(task)).digest("hex")
  input.task=f.put(input.task.path,{...task,taskSha256:semantic})
  input.conditionPack=f.put(input.conditionPack.path,{...get(input.conditionPack.path),taskSha256:semantic})
  f.rows[0].conditionPack=input.conditionPack
  parentRecord.conditionBinding={taskPackagePath:input.task.path,taskSha256:semantic,guidePath:guide.path,guideSha256:guide.sha256}
  input.parentSourceRecord=f.put(input.parentSourceRecord.path,parentRecord);f.rows[0].sourceRecord=input.parentSourceRecord
  const parent=get(input.parentDataset.path)
  parent.sourceIndex=f.put(parent.sourceIndex.path,{sampleCount:64,samples:f.rows})
  input.parentDataset=f.put(input.parentDataset.path,parent)
  const guideManifest={...get(input.guideManifest.path),worldId:'world-0',taskId:'task-0',tick:0}
  input.guideManifest=f.put("data/condition-guide-manifest.json",guideManifest)
  const dir=".runtime/ai-painter/ai-assisted-cold-start/candidates/"+r.recordId+"/"
  input.rawSource=f.put(dir+"raw.png",fs.readFileSync(path.join(f.root,input.rawSource.path)))
  input.image=f.put(dir+"target.png",fs.readFileSync(path.join(f.root,input.image.path)))
  r.imagePath=input.image.path
  const normalization={...get(input.normalization.path),candidateId:r.recordId,raw:input.rawSource,normalized:input.image,
    rawSize:{width:1024,height:768},normalizedSize:{width:1024,height:768}}
  input.normalization=f.put(dir+"normalization.json",normalization)
  const prompt={...f.prompt,sourceSampleId:input.parentSampleId,parentDataset:input.parentDataset,parentSourceRecord:input.parentSourceRecord,
    conditionPack:input.conditionPack,generationMethod:"built_in_image_generation_authoritative_guide_only",challengeRegressionInputs:false}
  input.promptEvidence=f.put(dir+"request.json",prompt)
  for(const p of programs) f.put(p,fs.readFileSync(path.join(project,p)))
  // Only the test subprocess intercepts the static ESM dependency. The normal CLI
  // exposes no replacement parent verifier and accepts no caller-supplied approval.
  const fakeSource="import fs from 'node:fs';export async function verifyPublishedCorrectionParent({binding}){"
    +"if(binding.sha256!=="+JSON.stringify(input.parentDataset.sha256)+")throw new Error('rejected fixture parent');"
    +"const manifest=JSON.parse(fs.readFileSync(binding.path)),source=JSON.parse(fs.readFileSync(manifest.sourceIndex.path));return {manifest,source}}"
  const hook = f.put("data/test-hook.mjs",Buffer.from("import {registerHooks} from 'node:module';\n"
    +"registerHooks({resolve(s,c,next){if(s==='./ai-painter-corrected-parent-replay.mjs')return {shortCircuit:true,url:"
    +JSON.stringify("data:text/javascript,"+encodeURIComponent(fakeSource))+"};return next(s,c)}});"))
  const cli = request => {
    f.put("data/input.json",request)
    return spawnSync(process.execPath,["--import",pathToFileURL(path.join(f.root,hook.path)).href,path.join(project,programs[0]),"--request","data/input.json"],{cwd:f.root,encoding:"utf8",timeout:15000})
  }
  return {f,r,input,prompt,normalization,cli}
}

test("guide-only CLI accepts one isolated source and repeats idempotently without qualifying it",async t=>{
 const {f,r,cli}=await scenario(t)
 const a=cli(r);assert.equal(a.status,0,a.stderr)
 const index=JSON.parse(fs.readFileSync(path.join(f.root,f.library,"index.json")))
 assert.equal(index.records.length,1)
 const record=JSON.parse(fs.readFileSync(path.join(f.root,index.records[0].recordPath)))
 const proof=JSON.parse(fs.readFileSync(path.join(f.root,record.sourceCorrection.intakeEvidence.path)))
 assert.equal(proof.schemaVersion,"source-correction-intake-evidence-v2");assert.equal(proof.programBindings.length,6)
 assert.deepEqual(proof.programBindings.map(ref=>ref.path).sort(),[...programs].sort())
 assert.equal(record.status,"ai_assisted_cold_start_intake");assert.equal(proof.trainingQualified,false);assert.equal(record.independentTrainingEligible,false)
 const b=cli(r);assert.equal(b.status,0,b.stderr);assert.equal(JSON.parse(b.stdout).status,"already_intaked")
})

test("guide-only candidate rejects a forged parent, wrong use, facts, guide, condition, source and pixels",async t=>{
 const {f,r,input,prompt,normalization,cli}=await scenario(t)
 function reject(edit,pattern){
  const v=structuredClone(r);edit(v);const result=cli(v)
  assert.equal(result.status,1)
  const latest=JSON.parse(fs.readFileSync(path.join(f.root,".runtime/ai-painter/original-image-intake-rejections/latest.json")))
  assert.match(latest.reason,pattern)
 }
 reject(v=>{v.sourceCorrection.parentDataset.sha256="0".repeat(64)},/fixture parent/)
 reject(v=>{v.sourceCorrection.parentSampleId="validation-0"},/same train/)
 reject(v=>{v.sourceCorrection.worldFacts=input.task},/WorldFacts/)
 reject(v=>{v.sourceCorrection.conditionPack=input.task},/parent condition/)
 const task=JSON.parse(fs.readFileSync(path.join(f.root,input.task.path)))
 reject(v=>{v.sourceCorrection.task=f.put(input.task.path,{...task,tick:9})},/canonical task payload/)
 f.put(input.task.path,task)
 const channel=JSON.parse(fs.readFileSync(path.join(f.root,input.conditionPack.path))).channels[0]
 const plane=fs.readFileSync(path.join(f.root,channel.path))
 f.put(channel.path,Buffer.concat([plane,Buffer.from([1])]))
 reject(()=>{},/SHA mismatch/)
 f.put(channel.path,plane)
 reject(v=>{v.sourceCorrection.guide=input.image},/guide differs/)
 reject(v=>{v.sourceCorrection.promptEvidence=f.put(input.promptEvidence.path,{...prompt,toolReferenceImages:[input.guide.path,input.image.path]})},/same-sample guide/)
 f.put(input.promptEvidence.path,prompt)
 reject(v=>{v.aiAssistedColdStart.policyVersion="AI-PAINTER-DATA-PROVENANCE-1.8"},/current source policy/)
 reject(v=>{v.source.thirdPartyContentUsed=true},/provenance/)
 reject(v=>{v.sourceCorrection.editTarget=input.image},/edit target/)
 const wrong=await sharp({create:{width:1024,height:768,channels:3,background:"red"}}).png().toBuffer()
 reject(v=>{
  v.sourceCorrection.image=f.put(input.image.path,wrong)
  v.sourceCorrection.normalization=f.put(input.normalization.path,{...normalization,normalized:v.sourceCorrection.image})
 },/actual target pixels/)
 const unchanged=JSON.parse(fs.readFileSync(path.join(f.root,f.library,"index.json")))
 assert.equal(unchanged.records.length,0)
})

test("a split-bound original retry requires the intact archived image and evidence", async t => {
  const f = await fixture(t)
  f.put("data/world-visual-data-dictionary/latest.json", { dictionaryVersionId: "fixture-v1" })
  const pack = JSON.parse(fs.readFileSync(path.join(f.root, f.pack.path)))
  const conditionPack = f.put(f.pack.path, { ...pack, worldProfileId: f.request.worldBinding.worldProfileId })
  const request = {
    schemaVersion: "original-image-intake-request-v1",
    categoryId: "complete-maps",
    recordId: "private-challenge-case",
    title: "Isolated challenge intake fixture",
    imagePath: f.image.path,
    classification: f.request.classification,
    worldBinding: f.request.worldBinding,
    source: {
      sourceType: "owner_created", creationMethod: "isolated_fixture", rightsHolder: "fixture-only",
      thirdPartyContentUsed: false, thirdPartyGenerativeModelUsed: false, copiedFromExistingWork: false,
    },
    conditionBinding: { split: "challenge", taskId: pack.taskId, conditionPack },
    conditionFiles: [conditionPack.path],
  }
  const intake = () => runIntake({ ...f, request })
  const first = intake()
  assert.equal(first.status, 0, first.stderr)
  const recordPath = path.join(f.root, JSON.parse(first.stdout).recordPath)
  const record = JSON.parse(fs.readFileSync(recordPath))
  assert.equal(record.independentTrainingEligible, false)
  const indexPath = path.join(f.root, f.library, "index.json")
  const originalIndex = fs.readFileSync(indexPath)
  for (const [file, expected] of [
    [path.join(path.dirname(recordPath), record.originalImage.path), /archived image differs/],
    [path.join(f.root, record.copiedArtifacts.conditions[0].path), /archived evidence differs/],
  ]) {
    const original = fs.readFileSync(file)
    fs.appendFileSync(file, Buffer.from([0]))
    const failed = intake()
    assert.equal(failed.status, 1)
    assert.match(failed.stderr, expected)
    assert.deepEqual(fs.readFileSync(indexPath), originalIndex)
    fs.writeFileSync(file, original)
  }
  const changedIndex = JSON.parse(originalIndex)
  changedIndex.records[0].conditionBinding.split = "train"
  fs.writeFileSync(indexPath, JSON.stringify(changedIndex))
  assert.match(intake().stderr, /index differs from its record/)
  fs.writeFileSync(indexPath, originalIndex)
  const replay = intake()
  assert.equal(replay.status, 0, replay.stderr)
  assert.equal(JSON.parse(replay.stdout).status, "already_intaked")
  assert.deepEqual(fs.readFileSync(indexPath), originalIndex)
})

async function artistFixture(t) {
  const f = await fixture(t)
  const get = file => JSON.parse(fs.readFileSync(path.join(f.root, file)))
  const run = (name, args) => spawnSync(process.execPath, [path.join(project, "scripts", name), ...args],
    { cwd: f.root, encoding: "utf8", timeout: 20000 })
  const taskPath = "data/artist/task.json"
  const profile = f.request.worldBinding
  const datasetReleaseIdentity = "unreleased-evaluation-input-fixture"
  const assignment = { candidateId: "fixture-window", slotId: "fixture-slot", split: "challenge" }
  const measurementPlan = f.put("data/artist/measurement-input.json", { assignment })
  const sourceGeometry = f.put("data/artist/geometry.json", {
    worldId: "engineering-fixture", regionId: "fixture-region", worldFacts: { v7SlotBinding: {
      ...assignment, measurementWindowPlanPath: measurementPlan.path, measurementWindowPlanSha256: measurementPlan.sha256 } } })
  const canonical = { taskId: "artist-fixture-task", dictionaryVersionId: "fixture-v1", worldId: "engineering-fixture",
    regionId: "fixture-region", worldProfileId: profile.worldProfileId, sourceBindings: { sourceGeometry },
    tick: 0, datasetReleaseIdentity, directorPlan: { measuredWindowIdentity: "fixture-window" } }
  const task = f.put(taskPath, { ...canonical, taskSha256: createHash("sha256").update(JSON.stringify(canonical)).digest("hex") })
  const pack = f.put("data/artist/compiled-conditions/condition-pack.json", {
    ...get(f.pack.path), ...get(task.path), sourceBindings: { taskPackagePath: task.path } })
  const freeze = f.put("data/artist/purpose-freeze.json", { windows: [
    { window: "fixture-window", localNumericSlot: "fixture-slot", role: "challenge" }] })
  f.put(f.library + "/library.json", { ...get(f.library + "/library.json"), provisionalVisualSnapshotPath: profile.snapshotPath })
  f.put("data/world-visual-data-dictionary/latest.json", { dictionaryVersionId: "fixture-v1" })
  const layer = f.put("data/artist/layer.txt", Buffer.from("synthetic editable-source stand-in"))
  const rights = f.put("data/artist/rights.txt", Buffer.from("engineering fixture only, no rights conveyed"))
  const request = {
    schemaVersion: "original-image-intake-request-v1", categoryId: "complete-maps", recordId: "engineering-original",
    title: "Synthetic engineering fixture", imagePath: f.image.path, classification: f.request.classification,
    worldBinding: profile, source: { sourceType: "owner_created", creationMethod: "synthetic_fixture",
      rightsHolder: "engineering-fixture-only", thirdPartyContentUsed: false, thirdPartyGenerativeModelUsed: false, copiedFromExistingWork: false },
    conditionBinding: { taskId: get(task.path).taskId, split: "challenge", task, conditionPack: pack, purposeFreeze: freeze },
    conditionFiles: [task.path, pack.path, freeze.path], layerFiles: [layer.path], rightsFiles: [rights.path],
  }
  return { ...f, get, run, task, pack, freeze, layer, rights, request, intake: (r = request) => runIntake({ ...f, request: r }) }
}

test("measured original template and first intake agree with the frozen window purpose", async t => {
  const f = await artistFixture(t)
  const build = split => f.run("build-project-owned-sample-intake-template.mjs", [
    "--task", f.task.path, "--split", split, "--purpose-freeze", f.freeze.path, "--purpose-freeze-sha256", f.freeze.sha256])
  const result = build("challenge")
  assert.equal(result.status, 0, result.stderr)
  const template = f.get(JSON.parse(result.stdout).templatePath)
  assert.deepEqual(template.conditionBinding.purposeFreeze, f.freeze)
  assert.equal(template.conditionBinding.split, "challenge")
  assert.deepEqual(template.conditionBinding.task, f.task)
  assert.deepEqual(template.conditionBinding.conditionPack, f.pack)
  assert.match(build("train").stderr, /frozen window purpose/)
  assert.match(f.intake({ ...f.request, imagePath: "data/missing.png" }).stderr, /source image does not exist/)
  const wrong = structuredClone(f.request)
  wrong.conditionBinding.split = "train"
  assert.match(f.intake(wrong).stderr, /frozen window purpose/)
  delete wrong.conditionBinding.purposeFreeze
  assert.match(f.intake(wrong).stderr, /frozen window purpose/)
  wrong.conditionBinding.purposeFreeze = f.put("data/artist/altered-purpose.json", { windows: [
    { window: "fixture-window", localNumericSlot: "fixture-slot", role: "train" }] })
  wrong.conditionFiles.push(wrong.conditionBinding.purposeFreeze.path)
  assert.match(f.intake(wrong).stderr, /frozen window purpose/)
  const legal = structuredClone(f.request)
  delete legal.conditionBinding.purposeFreeze
  assert.match(f.intake({ ...legal, imagePath: "data/absent.png" }).stderr, /source image does not exist/)
  const missing = structuredClone(f.request)
  missing.rightsFiles = ["data/absent-rights"]
  assert.match(f.intake(missing).stderr, /evidence file does not exist/)
  const geometry = f.get(f.get(f.task.path).sourceBindings.sourceGeometry.path)
  const measuredInput = geometry.worldFacts.v7SlotBinding.measurementWindowPlanPath
  f.put(measuredInput, { assignment: { candidateId: "fixture-window", slotId: "fixture-slot", split: "train" } })
  assert.match(f.intake().stderr, /SHA mismatch/)
  assert.equal(f.get(f.library + "/index.json").records.length, 0)
})

test("split-bound original retry detects changed submitted rights and layers at the same path", async t => {
  const f = await artistFixture(t)
  const initial = f.intake()
  assert.equal(initial.status, 0, initial.stderr)
  const output = JSON.parse(initial.stdout), record = f.get(output.recordPath)
  assert.equal(record.trainingEligibility, "not_yet_registered")
  assert.equal(record.conditionBinding.split, "challenge")
  assert.equal(record.originalImage.sha256, f.image.sha256)
  assert.equal(record.copiedArtifacts.rights[0].sha256, f.rights.sha256)
  assert.equal(record.copiedArtifacts.layers[0].sha256, f.layer.sha256)
  assert.equal(JSON.parse(f.intake().stdout).status, "already_intaked")
  const index = fs.readFileSync(path.join(f.root, f.library, "index.json"))
  for (const binding of [f.rights, f.layer]) {
    const file = path.join(f.root, binding.path)
    const original = fs.readFileSync(file)
    fs.appendFileSync(file, "revised engineering fixture")
    const retry = f.intake()
    assert.equal(retry.status, 1, retry.stdout)
    assert.match(retry.stderr, /submitted evidence differs/)
    assert.deepEqual(fs.readFileSync(path.join(f.root, f.library, "index.json")), index)
    fs.writeFileSync(file, original)
  }
})

test("formal registrar cannot convert a pending reserved original by changing review labels", async t => {
  const f = await artistFixture(t)
  const output = f.intake()
  assert.equal(output.status, 0, output.stderr)
  const r = f.get(JSON.parse(output.stdout).recordPath)
  const registryRequest = {
    schemaVersion: "complete-map-sample-registration-request-v1", sampleType: "machine_negative", sampleScope: "complete_map",
    sourceType: "owner_created", sourceLicense: { status: "project_owned" },
    dictionaryVersionId: "fixture-v1", imagePath: r.relativeDirectory + "/" + r.originalImage.path, sourcePath: f.layer.path,
    blueprintHash: f.get(f.task.path).taskSha256, conditionHashes: f.get(f.pack.path).channels.map(c => c.sha256),
    directorPlanId: r.conditionBinding.taskId, taskPackageId: r.conditionBinding.taskId, split: "challenge",
    trainingUsage: "negative", machineReviewStatus: "machine_rejected", ownerReviewStatus: "not_reached_machine_failed",
    rejectedBy: "complete_map_machine_review", mustNotTrainAsPositive: true, failureCodes: ["fixture"],
    failureRegions: ["fixture"], rootCauses: ["fixture"], nextTrainingTask: "engineering fixture only",
  }
  const register = request => {
    f.put("data/sample-request.json", request)
    return f.run("register-complete-map-training-sample.mjs", ["--request", "data/sample-request.json"])
  }
  assert.match(register({ ...registryRequest, split: "validation" }).stderr, /conflicts with bound original purpose/)
  const same = register(registryRequest)
  assert.equal(same.status, 1, same.stdout)
  assert.match(same.stderr, /pending original/)
  const alias = f.put("data/alias.png", fs.readFileSync(path.join(f.root, f.image.path)))
  assert.match(register({ ...registryRequest, imagePath: alias.path, taskPackageId: "different-task" }).stderr, /pending original/)
  assert.match(register({ ...registryRequest, sampleType: "complete_map_positive", visualTags: ["fixture"], qualityTags: ["fixture"],
    ownerApproval: { status: "approved" }, ownerReviewStatus: "approved", trainingUsage: "positive" }).stderr, /historical positive approval/)
  const recordsDirectory = "data/world-samples/registry/fixture-v1/records"
  assert.equal(fs.existsSync(path.join(f.root, recordsDirectory)), false)

  // The training-capacity reader must not open a held-out target, even for a recorded machine negative.
  f.put(recordsDirectory + "/reserved-fixture.json", { ...registryRequest, sampleId: "reserved-fixture",
    schemaVersion: "complete-map-training-sample-v1", imagePath: "data/absent-reserved-target.png" })
  // Original intake can archive arbitrary JSON attachments. They are never registered training records.
  f.put(f.library + "/archived-artist-layer.json", { ...registryRequest, split: "train", sampleId: "layer-only" })
  const audit = f.run("audit-complete-map-data-sufficiency.mjs", [])
  assert.equal(audit.status, 0, audit.stderr)
  const report = f.get("data/world-samples/dataset-blueprints/natural-home-complete-map-v0.2/data-sufficiency-audit.json")
  assert(report.historicalOrNonIndependentRecords.some(row => row.sampleId === "reserved-fixture"
    && row.reasons.includes("reserved_split_excluded_from_training_capacity")))
  assert.equal(report.observed.completeMapNegative, 0)
  assert(!report.invalidSampleRecords.some(row => row.sampleId === "layer-only"))
})
