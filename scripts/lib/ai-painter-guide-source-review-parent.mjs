// Reproduces committed ancestry. No review dispatch, failure capture or proposal execution.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"
import { THRESHOLD } from "./ai-painter-source-correction-review-v1.mjs"
import { verifyAiPainterProgramEventCommitted } from "./ai-painter-program-event-store.mjs"
import { openStorageCatalog } from "./ai-pet-world-storage-catalog.mjs"

export const GUIDE_REVIEW_PROGRAM = "scripts/lib/ai-painter-guide-source-review.mjs"
export const GUIDE_PARENT_VERIFIER = "scripts/lib/ai-painter-guide-source-review-parent.mjs"
const decemberVerifier = "3f4e310233195827536478cea2b26068c24255416b09a5a279be2df7d8bc7b99"
const decemberRules = Object.freeze({ path: "docs/game-world-generation/REVIEW_AUTOMATION_AND_STORAGE_SPEC.md",
  sha256: "6b3d3eb0c1385d8e0bede9053aa4a8bed0819613bab477f3995562175f3fa408" })
export const GUIDE_REVIEW_RULES = Object.freeze({ path: decemberRules.path,
  sha256: "875311ab00468eac21d5de9a5178cba8a1696b1231065e084b6cf78d47461652" })
const program = GUIDE_REVIEW_PROGRAM
const digest = bytes => createHash("sha256").update(bytes).digest("hex")
const firstReviewer = "a7e51c58ad35ca260d79bb23624e8baab37002decb07e4b282312b72beeaced2"
// Exact source accepted before this extraction; it used the same ancestry,
// committed-artifact and verdict reproduction checks, without a separate helper.
const previousReviewer = "df552168cdb1769f5b86a687781e1cc3a403186927e6a8b609a20e9502088b88"
const decemberReviewer = "15c4db04db610f253adec3fb397c370fd4b5815d62ab664f89f931939584c1a1"
const parentReplay = "scripts/lib/ai-painter-corrected-parent-replay.mjs"
const retainedPrograms = new Map([
  [parentReplay, "e55136191741935c5226ce21e68c48ba45a32cb5d78189f51f4359d01759c968"],
  [GUIDE_REVIEW_PROGRAM, decemberReviewer],
  [GUIDE_PARENT_VERIFIER, "824e54209010006dc310b7cc86ff5c63348bc1cceb64375dff62d9fc1f4b746a"],
])
const archive = ".runtime/ai-painter/source-correction-publications/9840bc46c6e63484e458b6e76e757b107438ffca1e3c521d5965a24c2d883812/retained-programs/"

// Frozen releases before single-pass replay. Only these exact program
// bindings may resolve to archived data; no retained code is imported.
const priorDirectory = ".runtime/ai-painter/source-correction-publications/86ae3746340731765bacd7247711a87f07f1702c68eb0e34a30337db38574cba/retained-programs/"
const priorPrograms = new Map([
  [parentReplay, "848a5789730067478e0a1a928a610e795b6cb305b52f056911f0e0fcd154ccb1"],
  [GUIDE_PARENT_VERIFIER, "7bcec42891f27eea87c5690a5e3a4d094d463d256e7826dc86a8cc17f0b94129"],
  ["ml/ai-painter/src/ai_painter/complete_world/source_correction_release.py", "f6bab0a1d987f78c0133d84ae9d5db770fad8361dae2158d5f0520bd3eff2478"],
])

export function retainedGuidePath(ref) {
  if (ref.path === GUIDE_PARENT_VERIFIER && ref.sha256 === decemberVerifier)
    return ".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/v32-1717/resume-1720/" + decemberVerifier + ".source"
  return priorPrograms.get(ref.path) === ref.sha256 ? priorDirectory + ref.sha256 + ".source" : ref.path
}

export function readGuideEvidence(reader, ref) {
  assert.match(ref.sha256, /^[a-f0-9]{64}$/, "invalid guide evidence digest")
  const physical = retainedPrograms.get(ref.path) === ref.sha256 ? archive + ref.sha256 + ".source" : retainedGuidePath(ref)
  const bytes = reader.bytes(physical, ref.sha256)
  if (ref.bytes !== undefined) assert.equal(bytes.length, ref.bytes)
  return bytes
}

// All acquisition data and pixel measurements must reproduce. One historical
// parent reader predates the retained Python source. Bind both versions when
// comparing the original acquisition receipt with today's recomputation.
export function compareGuideIntakeEvidence(reader, stored, current) {
  const { checkedAtUtc: savedAt, ...original } = stored
  const { checkedAtUtc: replayedAt, ...replayed } = current
  assert(Number.isFinite(Date.parse(savedAt)) && Number.isFinite(Date.parse(replayedAt)))
  const historical = original.programBindings.find(ref => ref.path === parentReplay)
  if (historical && (historical.sha256 === retainedPrograms.get(parentReplay) ||
      historical.sha256 === priorPrograms.get(parentReplay))) {
    const actual = replayed.programBindings.find(ref => ref.path === parentReplay)
    assert(actual, "parent verifier missing from current acquisition replay")
    readGuideEvidence(reader, historical)
    assert.equal(reader.bytes(parentReplay, actual.sha256).length, actual.bytes)
    for (const field of ["programBindings", "immutableInputs"]) {
      original[field] = original[field].map(ref => {
        if (ref.path !== parentReplay) return ref
        assert.deepEqual(ref, historical)
        return actual
      })
    }
  }
  assert.deepEqual(original, replayed, "archived intake evidence differs from source replay")
}
export const guideSourceReviewId = payload => "source-guide-review-" + digest(JSON.stringify(payload))
const sourceReviewId = guideSourceReviewId

export function verifyGuideReviewParent({ reader, directory, recordId, imagePath, imageSha256, parentReview, checks }) {
  let next = parentReview, direct = null
  const seen = new Set(), currentProgram = digest(fs.readFileSync(fileURLToPath(new URL("./ai-painter-guide-source-review.mjs", import.meta.url))))
  while (next !== null) {
    assert(next && /^[a-f0-9]{64}$/.test(next.sha256), "explicit parent review SHA required")
    const match = /^source-guide-review-([a-f0-9]{64})\.json$/.exec(path.posix.basename(next.path))
    assert(match && next.path === directory + "/reviews/machine/" + match[0], "noncanonical parent review path")
    const id = match[0].slice(0, -5)
    assert(next.reviewId === undefined || next.reviewId === id, "parent review ID differs from its path")
    assert(!seen.has(id) && seen.size < 64, "cyclic or excessive parent review ancestry")
    seen.add(id)
    assert.equal(fs.realpathSync(next.path), path.join(fs.realpathSync(directory), "reviews", "machine", match[0]), "parent review alias")
    const prior = reader.bound(next), payload = prior.identityPayload
    assert.equal(prior.schemaVersion, "ai-assisted-cold-start-machine-review-v1")
    assert.equal(prior.reviewerType, "local_deterministic_program")
    assert.equal(prior.reviewerProgramPath, program)
    assert.equal(prior.recordId, recordId); assert.equal(payload.recordId, recordId)
    assert.equal(prior.reviewId, id); assert.equal(sourceReviewId(payload), id, "parent review content identity differs")
    // The review rule edition must match the actual verifier recorded in the signed-off evidence.
    const historicalVerifier = payload.evidencePaths.find(r => r.path === GUIDE_PARENT_VERIFIER)
    const rules = historicalVerifier?.sha256 === digest(fs.readFileSync(fileURLToPath(import.meta.url)))
      ? GUIDE_REVIEW_RULES : decemberRules
    assert.equal(prior.inputImageSha256, imageSha256); assert.deepEqual(prior.reviewRules, rules)
    assert.deepEqual(prior.evidencePaths, payload.evidencePaths)
    const refs = new Map(payload.evidencePaths.map(ref => [ref.path, ref]))
    assert.equal(refs.size, payload.evidencePaths.length)
    assert.equal(refs.get(imagePath)?.sha256, imageSha256)
    assert.equal(refs.get(rules.path)?.sha256, rules.sha256)
    const recordPath = directory + "/record.json", sourceRecord = reader.bound(refs.get(recordPath))
    assert.equal(sourceRecord.recordId, recordId)
    for (const binding of [sourceRecord.sourceCorrection.intakeRequest,sourceRecord.sourceCorrection.intakeEvidence,THRESHOLD]) {
      assert.equal(refs.get(binding.path)?.sha256, binding.sha256, "parent evidence belongs to another input")
      reader.bytes(binding.path,binding.sha256)
    }
    const producerSha = refs.get(program)?.sha256
    assert([firstReviewer, previousReviewer, decemberReviewer, currentProgram].includes(producerSha), "unrecognized parent reviewer")
    if (producerSha === decemberReviewer) {
      assert.equal(refs.get(GUIDE_PARENT_VERIFIER)?.sha256, retainedPrograms.get(GUIDE_PARENT_VERIFIER), "historical parent verifier source binding differs")
      readGuideEvidence(reader, refs.get(program))
      readGuideEvidence(reader, refs.get(GUIDE_PARENT_VERIFIER))
    }
    if (producerSha === currentProgram) {
      const verifierSha = digest(fs.readFileSync(fileURLToPath(import.meta.url)))
      const verifier = refs.get(GUIDE_PARENT_VERIFIER)
      assert(verifier && [verifierSha, decemberVerifier, priorPrograms.get(GUIDE_PARENT_VERIFIER)].includes(verifier.sha256),
        "parent verifier source binding missing or changed")
      readGuideEvidence(reader, verifier)
      // Slot 184 was reviewed before the single-pass reader migration and
      // published afterwards. Reproduce the intermediate verifier receipt too.
      if (recordId === "mvp64-slot184-seasonal-forest-20261215" &&
          verifier.sha256 === priorPrograms.get(GUIDE_PARENT_VERIFIER)) {
        readGuideEvidence(reader, {path: GUIDE_PARENT_VERIFIER, sha256: decemberVerifier})
      }
      reader.bytes(GUIDE_PARENT_VERIFIER, verifierSha)
    }
    for (const [field, reportField] of [["style","styleFingerprintAudit"],["condition","semanticConditionAudit"],["frame","worldFrameIntegrityAudit"]]) {
      assert.deepEqual(prior[reportField], payload[field])
      assert.deepEqual(payload[field], checks[field], "parent " + field + " is not reproduced")
    }
    const issues = [...checks.style.issues, ...checks.condition.issues, ...checks.frame.issues]
    const passed = checks.style.passed && checks.condition.passed && checks.frame.passed && !issues.length
    assert.deepEqual(prior.issues, issues); assert.equal(prior.passed, passed)
    assert.equal(prior.status, passed ? "review_passed" : "review_failed", "parent verdict differs")
    assert.equal(prior.aiAssistedColdStartEligible, passed)
    for (const key of ["trainingEligible","runtimeEligibility","datasetReleased","independentTrainingEligible"]) assert.equal(prior[key], false)
    const link = payload.parentReview
    if (producerSha === firstReviewer) {
      assert.equal(link, null, "unverified ancestry from the legacy reviewer")
    } else {
      assert.equal(prior.reviewerProgramSha256, producerSha)
      assert.equal(payload.reviewerProgramSha256, producerSha)
      assert.deepEqual(payload.indexedSource, {recordId,recordPath,imageSha256})
      assert.equal(prior.parentReviewId, link?.reviewId ?? null)
      assert.equal(payload.parentReviewId, prior.parentReviewId)
      if (link !== null) {
        assert(link && typeof link.reviewId === "string" && link.reviewId !== id, "invalid parent reference")
        assert.equal(refs.get(link.path)?.sha256,link.sha256,"parent link missing from immutable inputs")
      }
    }
    const file = openStorageCatalog().prepare("SELECT run_id,artifact_type,sha256,byte_size,physical_uri FROM artifacts WHERE logical_path=?").get(next.path)
    assert(file && file.run_id === id && file.artifact_type === "source_machine_review" && file.sha256 === next.sha256
      && file.byte_size === fs.statSync(next.path).size && file.physical_uri === fs.realpathSync(next.path), "parent lacks its committed artifact")
    verifyAiPainterProgramEventCommitted({id,runId:id,action:"review_ai_assisted_cold_start_image",script:program,archiveId:recordId,
      evidencePath:next.path,kind:passed?"review_completed":"step_failed",status:passed?"info":"failed"})
    direct ??= {path:next.path,sha256:next.sha256,reviewId:id}
    next = link
  }
  return direct
}
