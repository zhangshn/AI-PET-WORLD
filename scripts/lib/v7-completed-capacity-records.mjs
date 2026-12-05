import fs from "node:fs"
import path from "node:path"
import { createHash } from "node:crypto"

export function readCompletedCapacityRecords(root, completedSamples) {
  function verifyFile(filePath, expected, label) {
    assert(typeof filePath === "string" && filePath.length > 0, `missing ${label} file path`)
    const bytes = fs.readFileSync(path.resolve(root, filePath))
    assert(createHash("sha256").update(bytes).digest("hex") === expected, `${label} hash mismatch: ${filePath}`)
    return bytes
  }

  function readBoundJson(filePath, expected, label) {
    return JSON.parse(verifyFile(filePath, expected, label).toString("utf8"))
  }

  return completedSamples.map((sample) => {
    assert(sample.ownerReviewStatus === "owner_approved", `owner review is not approved: ${sample.recordId}`)
    assert(sample.machineReviewStatus === "passed", `machine review is not passed: ${sample.recordId}`)
    assert(sample.formalConditionalTrainingEligible === true, `formal condition eligibility is false: ${sample.recordId}`)
    assert(sample.conditionBound === true, `condition binding is missing: ${sample.recordId}`)
    const contribution = readBoundJson(sample.v7CapacityContributionPath, sample.v7CapacityContributionSha256, "capacity contribution")
    const source = readBoundJson(sample.sourceRecordPath, sample.sourceRecordSha256, "source record")
    const conditions = source.conditionBinding
    assert(typeof sample.recordId === "string" && sample.recordId.trim() && source.recordId === sample.recordId, `source record identity mismatch: ${sample.recordId}`)
    assert(conditions?.capacitySlotId === sample.v7CapacitySlotId, `source record slot mismatch: ${sample.recordId}`)
    assert(typeof sample.conditionWorldId === "string" && sample.conditionWorldId.trim() && conditions.worldId === sample.conditionWorldId, `source world identity mismatch: ${sample.recordId}`)
    assert(conditions.conditionPackPath === sample.conditionPackPath, `source condition pack mismatch: ${sample.recordId}`)
    for (const key of ["themeArchitectureIdentity", "instanceDetailIdentity"]) {
      const identity = sample.structuralIdentities?.[key]
      assert(typeof identity === "string" && /^[0-9a-f]{64}$/u.test(identity) && identity === conditions.structuralIdentities?.[key], `source ${key} mismatch: ${sample.recordId}`)
    }
    assert(contribution.status === "registered", `capacity contribution is not registered: ${sample.recordId}`)
    assert(contribution.recordId === sample.recordId, `capacity contribution record mismatch: ${sample.recordId}`)
    assert(contribution.capacitySlotId === sample.v7CapacitySlotId, `capacity contribution slot mismatch: ${sample.recordId}`)
    assert(contribution.split === sample.split, `capacity contribution split mismatch: ${sample.recordId}`)
    assert(contribution.conditionChannelCount === 23, `condition channel count is not 23: ${sample.recordId}`)
    for (const key of ["conditionWorldId", "conditionPackPath", "imageSha256", "machineReviewPath", "machineReviewSha256", "ownerReviewPath", "ownerReviewSha256"]) {
      assert(typeof sample[key] === "string" && sample[key].length > 0 && contribution[key] === sample[key], `capacity contribution ${key} mismatch: ${sample.recordId}`)
    }
    verifyFile(sample.machineReviewPath, sample.machineReviewSha256, "machine review")
    verifyFile(sample.ownerReviewPath, sample.ownerReviewSha256, "owner review")
    return {
      recordId: sample.recordId,
      capacitySlotId: sample.v7CapacitySlotId,
      split: sample.split,
      imageSha256: sample.imageSha256,
      sourceRecordPath: sample.sourceRecordPath,
      sourceRecordSha256: sample.sourceRecordSha256,
      conditionWorldId: sample.conditionWorldId,
      conditionPackPath: sample.conditionPackPath,
      contributionPath: sample.v7CapacityContributionPath,
      contributionSha256: sample.v7CapacityContributionSha256,
      themeArchitectureIdentity: sample.structuralIdentities.themeArchitectureIdentity,
      instanceDetailIdentity: sample.structuralIdentities.instanceDetailIdentity,
    }
  })
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

export function capacityContributionIndexEntry(sample) {
  return {
    sampleId: sample.sampleId,
    capacitySlotId: sample.v7CapacitySlotId,
    split: sample.split,
    conditionLabel: sample.conditionLabel,
    worldId: sample.conditionWorldId,
    taskPackageId: sample.taskPackageId,
    conditionPackPath: sample.conditionPackPath,
    imageSha256: sample.imageSha256,
    contributionPath: sample.v7CapacityContributionPath,
    contributionSha256: sample.v7CapacityContributionSha256,
  }
}
