import test, {before, after} from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import childProcess from "node:child_process"
import {Session} from "node:inspector"
import {syncBuiltinESMExports} from "node:module"
import {createHash} from "node:crypto"
import {fileURLToPath} from "node:url"
import {verifyPublishedCorrectionParent, verifyRegisteredCorrectionRelease} from "../lib/ai-painter-corrected-parent-replay.mjs"
import {verifyAiPainterProgramEventCommitted} from "../lib/ai-painter-program-event-store.mjs"
import {verifyGuideOnlySourceCorrection} from "../lib/ai-painter-source-correction-intake-v2.mjs"

const root = process.cwd()
const binding = {
  path: "data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-4c32aee371b5fcaaa36b316199c7e7560892af7c0a5b908cfd6a6d44b4f0e6f7/manifest.json",
  sha256: "499daf40061da91ce1e367ee5c4e3493491b5e5c1701806d8c4246502e73cd23", bytes: 26756,
}
const sha = bytes => createHash("sha256").update(bytes).digest("hex")
const read = file => JSON.parse(fs.readFileSync(file))
const manifest = read(binding.path), identity = manifest.identityPayload
const source = read(manifest.sourceIndex.path), candidate = read(identity.candidateManifest.path)
const entry = "scripts/build-ai-assisted-cold-start-dataset-package.mjs"
const archivedEntry = ".runtime/ai-painter/controller-repair-reviews/historical-source-replay-295-20261104/historical-inputs/" + entry
const archive = path.posix.dirname(identity.verificationRequest.path)
const session = new Session(), archiveScripts = [], childCalls = []
const runtimeRoots = [path.resolve(".runtime"), fs.realpathSync(".runtime")]
const originals = new Map()
const guideReleaseId = "stage4-src64-1f7df9216aa9bc83262bccbad4b7253691a149e11ab812454a1964a734c5f34b"

// Observe loaded JS, including modules loaded before Debugger.enable. Exercise the entire
// real intake and every rejection in this process, with process creation disabled.
before(async () => {
  // The ledger identifies this Windows process once via CIM. Establish its real
  // lock identity before prohibiting child processes during the dataset replay.
  if (process.platform === "win32") verifyAiPainterProgramEventCommitted(guideReleaseId)
  session.connect()
  session.on("Debugger.scriptParsed", ({params: {url}}) => {
    if (!url.startsWith("file:")) return
    const file = fileURLToPath(url)
    if (runtimeRoots.some(dir => {
      const rel = path.relative(dir, file)
      return rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel)
    })) archiveScripts.push(file)
  })
  await new Promise((resolve, reject) => session.post("Debugger.enable", err => err ? reject(err) : resolve()))
  for (const key of ["exec", "execSync", "execFile", "execFileSync", "spawn", "spawnSync", "fork"]) {
    originals.set(key, childProcess[key])
    childProcess[key] = () => { childCalls.push(key); throw new Error("unexpected child process: " + key) }
  }
  syncBuiltinESMExports()
})
after(() => {
  for (const [key, original] of originals) childProcess[key] = original
  syncBuiltinESMExports()
  session.disconnect()
  assert.deepEqual(childCalls, [])
  assert.deepEqual(archiveScripts, [])
})

test("fixed release, 63 inherited rows and one same-train replacement match actual assets", async () => {
  const result = await verifyPublishedCorrectionParent({root, binding})
  assert.deepEqual(result, {manifest, source})
  const origin = read(read(identity.parentDatasetRelease.path).sourceIndex.path)
  const replaced = source.samples.filter((row, i) => {
    if (row.sampleId !== origin.samples[i].sampleId) return true
    assert.deepEqual(row, origin.samples[i])
    return false
  })
  assert.deepEqual(replaced.map(row => [row.sampleId, row.split]), [["mvp64-slot164-objects-v5-20261020", "train"]])
  assert.deepEqual(manifest.splitCounts, {train:48, validation:8, challenge:4, regression:4})
  assert.equal(identity.verification.omittedAuditsClaimedPassed, false)
  assert.equal(manifest.qualification.trainingAllowed, false)
})

test("current guide-only intake verifies the real parent and rejects a validation member", async () => {
  const request = read(".runtime/ai-painter/controller-repair-reviews/train168-intake-staging-296-20261104/intake-request-v2.json")
  const input = request.sourceCorrection, policy = fs.readFileSync(input.sourcePolicy.path)
  input.sourcePolicy.sha256 = sha(policy)
  request.aiAssistedColdStart.policyVersion = policy.toString().match(/AI-PAINTER-DATA-PROVENANCE-\d+\.\d+/)[0]
  const result = await verifyGuideOnlySourceCorrection({root, request})
  result.verifyStable()
  assert.equal(result.receipt.trainingQualified, false)
  input.parentSampleId = read(manifest.splits.validation.path).sampleIds[0]
  await assert.rejects(verifyGuideOnlySourceCorrection({root, request}), /same train sample required/)
})

test("alternate caller release, SHA, size and root reject", async () => {
  for (const [other, pattern] of [
    [{...binding, path: binding.path.replace("manifest.json", "../manifest.json")}, /parent path/],
    [{...binding, sha256: "0".repeat(64)}, /parent SHA/],
    [{...binding, bytes: 1}, /size differs/],
  ]) await assert.rejects(verifyPublishedCorrectionParent({root, binding:other}), pattern)
  await assert.rejects(verifyPublishedCorrectionParent({root:path.join(root,"scripts"), binding}), /original repository/)
})

const guideRelease = {
  path: path.posix.dirname(path.posix.dirname(binding.path)) + "/" + guideReleaseId + "/manifest.json",
  sha256: "1643f56c1881cfa24d11b9990865855d0e432b4f67917ae264161eb121c18539",
}

test("published guide correction can parent another distinct train correction and retains earlier reviews", async () => {
  const current = await verifyPublishedCorrectionParent({root, binding:guideRelease})
  const oldRows = source.samples, rows = current.source.samples
  const different = rows.filter((row,i) => row.sampleId !== oldRows[i].sampleId)
  assert.deepEqual(different.map(row=>row.sampleId), ["mvp64-slot163-guide-20261208"])
  for (const [i,row] of rows.entries()) if (row !== different[0]) assert.deepEqual(row, oldRows[i])
  assert.deepEqual(different[0].sourceReview, current.manifest.identityPayload.sourceReview)
  assert.equal(rows.find(row=>row.capacitySlotId === "v7-capacity-slot-167").split,"train")
  assert.deepEqual(current.manifest.identityPayload.parentDatasetRelease, {path:binding.path, sha256:binding.sha256})
})

test("the guide-parent reader refuses an unknown release, a mismatched binding or changed archived verifier", async t => {
  const unknown = guideRelease.path.replace(guideReleaseId, "stage4-src64-" + "0".repeat(64))
  await assert.rejects(verifyPublishedCorrectionParent({root,binding:{...guideRelease,path:unknown}}), /not registered/)
  await assert.rejects(verifyPublishedCorrectionParent({root,binding:{...guideRelease,sha256:"0".repeat(64)}}), /digest differs/)
  await assert.rejects(verifyPublishedCorrectionParent({root,binding:{...guideRelease,bytes:1}}), /size differs/)
  const release = read(guideRelease.path)
  const python = release.identityPayload.verifierPrograms.find(ref=>ref.path.endsWith("/source_correction_release.py"))
  const archiveFile = path.posix.dirname(release.identityPayload.verificationRequest.path) + "/retained-programs/" + python.sha256 + ".source"
  const target = fs.realpathSync(archiveFile), original = fs.readFileSync.bind(fs)
  t.mock.method(fs,"readFileSync",(p,...args) => p === target ? Buffer.from("changed archived verifier") : original(p,...args))
  await assert.rejects(verifyPublishedCorrectionParent({root,binding:guideRelease}), /SHA mismatch/)
})

test("committed multi-correction ancestry requires the exact three retired readers as inert data", async t => {
  const latest = {"path":"data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-7b38b55285a53f03b3e57616d554e4aa7e77d879fcc4e628dfa8e6226433c267/manifest.json","sha256":"fdfa21f2f2050557930f9bd7f6ccd9df9e8fefe27627e20c1cca26dca9db2271"}
  const payload = read(latest.path).identityPayload
  const current = await verifyPublishedCorrectionParent({root, binding: latest})
  assert.equal(current.manifest.identityPayload.verification.imageSha256, payload.verification.imageSha256)
  const archiveRoot = path.posix.dirname(payload.verificationRequest.path) + "/retained-programs/"
  const readers = payload.verifierPrograms.filter(row =>
    /\/(source_correction_release\.py|ai-painter-(corrected-parent-replay|guide-source-review-parent)\.mjs)$/.test(row.path))
  assert.equal(readers.length, 3)
  const original = fs.readFileSync.bind(fs)
  let target
  t.mock.method(fs,"readFileSync",(p,...args) => p === target ? Buffer.from("changed reader") : original(p,...args))
  for (const ref of readers) {
    target = fs.realpathSync(archiveRoot + ref.sha256 + ".source")
    await assert.rejects(verifyPublishedCorrectionParent({root, binding: latest}), /SHA mismatch/)
  }
})

const migrated = {
  path: "data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-825f98d31dc8744d3b55fa4a5aa2c37d9b43289176a4ac3d792fdb6c26a8963d/manifest.json",
  sha256: "b20cb95d28f8d147188fbfe8344de87c7b90a953cf95bd02f8333332c77b7347",
}

test("only committed ancestry can use retained programs and policies", async t => {
  const original = read(migrated.path), payload = original.identityPayload
  const result = await verifyPublishedCorrectionParent({root, binding:migrated})
  assert.deepEqual(result, {manifest:original, source:read(original.sourceIndex.path)})
  assert.equal(result.manifest.qualification.trainingAllowed, false)

  const verification = read(payload.verificationRequest.path)
  const record = read(payload.verification.replacementRecord.path)
  const request = read(record.sourceCorrection.intakeRequest.path)
  const forged = {root, reader: {}, parent:result, historical:true, approved:true,
    verifyPublishedCorrectionParent: () => result, openReader: () => {throw Error("injected reader")}}
  // A live request must use today's policy, even with a real historical receipt.
  await assert.rejects(verifyGuideOnlySourceCorrection({...forged, request}), /SHA mismatch: docs/)
  await assert.rejects(verifyRegisteredCorrectionRelease({...forged, request:verification}), /SHA mismatch: docs/)

  const archiveRoot = path.posix.dirname(payload.verificationRequest.path) + "/retained-programs/"
  const retired = [...payload.verifierPrograms, ...payload.verification.inputBindings.filter(ref => ref.path.startsWith("docs/"))]
    .filter(ref => sha(fs.readFileSync(ref.path)) !== ref.sha256)
  assert.equal(retired.length, 7)
  const readBytes = fs.readFileSync.bind(fs)
  let target
  t.mock.method(fs, "readFileSync", (file,...args) => file === target ? Buffer.from("changed retained evidence") : readBytes(file,...args))
  for (const ref of retired) {
    target = fs.realpathSync(archiveRoot + ref.sha256 + ".source")
    await assert.rejects(verifyPublishedCorrectionParent({root, binding:migrated}), /SHA mismatch/)
  }
})

const first = source.samples[0], pack = read(first.conditionPack.path)
const files = [
  archivedEntry,
  ...identity.verifierPrograms.filter(ref => ref.path.endsWith("/source_correction_release.py")
    || ref.path.endsWith("/ai-painter-source-correction-publication-v1.mjs"))
    .map(ref => archive + "/retained-programs/" + ref.sha256 + ".source"),
  "data/ai-painter/system-governance/document-baselines/ai-painter-data-policy-1.10-66c537ce.txt",
  "data/ai-painter/system-governance/document-baselines/review-storage-1.25-48d9b177.txt",
  archive + "/original-library-index-a9092022.json", archive + "/review-entry-ea46241f.mjs", archive + "/pipeline-entry-3206698a.mjs",
  identity.verificationRequest.path, identity.sourceReview.path, candidate.sourceIndex.path, manifest.sourceIndex.path,
  read(identity.parentDatasetRelease.path).foundationCheckpoint.path, first.image.path, first.conditionPack.path, pack.channels[0].path,
  ...Object.values(manifest.splits).map(ref => ref.path),
]
for (const file of files) {
  test("rejects changed retained bytes: " + file, async t => {
    const target = fs.realpathSync(file), original = fs.readFileSync.bind(fs)
    t.mock.method(fs, "readFileSync", (name, ...args) => {
      const data = original(name, ...args)
      if (name !== target) return data
      if (Object.values(manifest.splits).some(ref => ref.path === file)) {
        const split = JSON.parse(data)
        split.sampleIds.reverse()
        return Buffer.from(JSON.stringify(split))
      }
      return Buffer.concat([data, Buffer.from("x")])
    })
    await assert.rejects(verifyPublishedCorrectionParent({root, binding}), /SHA mismatch/)
  })
}

test("missing archive and an RGB change during the final stability check both fail closed", async t => {
  const resolvePath = fs.realpathSync.bind(fs), missing = path.resolve(archivedEntry)
  const missingRead = t.mock.method(fs, "realpathSync", (input, ...args) => {
    if (input === missing) throw Object.assign(new Error("missing frozen verifier"), {code:"ENOENT"})
    return resolvePath(input, ...args)
  })
  await assert.rejects(verifyPublishedCorrectionParent({root, binding}), {code:"ENOENT"})
  missingRead.mock.restore()

  const target = fs.realpathSync(first.image.path), original = fs.readFileSync.bind(fs)
  let reads = 0
  t.mock.method(fs, "readFileSync", (name, ...args) => {
    const data = original(name, ...args)
    if (name === target && ++reads === 2) return Buffer.concat([data, Buffer.from("x")])
    return data
  })
  await assert.rejects(verifyPublishedCorrectionParent({root, binding}), /SHA mismatch/)
  assert.equal(reads, 2)
})
