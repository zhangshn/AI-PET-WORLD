import assert from "node:assert/strict"
import test from "node:test"
import {
  countSelectedSplits,
  isColdStartDenoiserCapacityMap,
  isReviewedCapacityMap,
} from "../lib/ai-assisted-v7-dataset-selection.mjs"

const reviewed = {
  categoryId: "complete-maps",
  v7CapacityContributionRegistered: true,
  ownerReviewStatus: "owner_approved",
  machineReviewStatus: "passed",
  formalConditionalTrainingEligible: true,
  conditionBound: true,
}

test("reviewed V7 maps and cold-start denoiser rows preserve their distinct admission rules", () => {
  assert.equal(isReviewedCapacityMap(reviewed), true)
  assert.equal(isColdStartDenoiserCapacityMap(reviewed), undefined)
  const eligible = {
    ...reviewed, trainingRoles: ["conditional_denoiser"],
    aiAssistedColdStartEligible: true, independentTrainingEligible: false,
  }
  assert.equal(isColdStartDenoiserCapacityMap(eligible), true)
  for (const key of Object.keys(reviewed)) {
    assert.equal(isReviewedCapacityMap({ ...reviewed, [key]: null }), false)
    assert.equal(isColdStartDenoiserCapacityMap({ ...eligible, [key]: null }), false)
  }
  for (const change of [
    { trainingRoles: ["other"] }, { aiAssistedColdStartEligible: false }, { independentTrainingEligible: true },
  ]) {
    assert.equal(isReviewedCapacityMap({ ...eligible, ...change }), true)
    assert.equal(isColdStartDenoiserCapacityMap({ ...eligible, ...change }), false)
  }
  assert.equal(isColdStartDenoiserCapacityMap(null), false)
  assert.throws(() => isReviewedCapacityMap(null), TypeError)
})

test("split counts include each configured split in order and count only its rows", () => {
  const rows = [{ split: "train" }, { split: "test" }, { split: "train" }, {}]
  assert.deepEqual(Object.entries(countSelectedSplits(rows, { validation: 8, train: 48 })), [
    ["validation", 0], ["train", 2],
  ])
  assert.deepEqual(countSelectedSplits(rows, {}), {})
})
