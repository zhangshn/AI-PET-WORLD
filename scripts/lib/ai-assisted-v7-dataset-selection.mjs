export function isReviewedCapacityMap(row) {
  return row.categoryId === "complete-maps"
    && row.v7CapacityContributionRegistered === true
    && row.ownerReviewStatus === "owner_approved"
    && row.machineReviewStatus === "passed"
    && row.formalConditionalTrainingEligible === true
    && row.conditionBound === true
}

export function isColdStartDenoiserCapacityMap(row) {
  return row?.categoryId === "complete-maps"
    && row?.trainingRoles?.includes("conditional_denoiser")
    && row.formalConditionalTrainingEligible === true
    && row.conditionBound === true
    && row.v7CapacityContributionRegistered === true
    && row.ownerReviewStatus === "owner_approved"
    && row.machineReviewStatus === "passed"
    && row.aiAssistedColdStartEligible === true
    && row.independentTrainingEligible === false
}

export function countSelectedSplits(rows, expectedSplits) {
  return Object.fromEntries(Object.keys(expectedSplits).map(split => [
    split,
    rows.filter(row => row.split === split).length,
  ]))
}
