// Selection and validation of measured windows.
export function assertDisjointMeasurementWindows(assignments, assert, label = "selected windows") {
  for (let left = 0; left < assignments.length; left += 1) {
    const a = assignments[left].sourcePixelWindow;
    for (let right = left + 1; right < assignments.length; right += 1) {
      const b = assignments[right].sourcePixelWindow;
      const overlaps = a.left < b.left + b.width && a.left + a.width > b.left &&
        a.top < b.top + b.height && a.top + a.height > b.top;
      assert(!overlaps, `${label} overlap: ${assignments[left].slotId} and ${assignments[right].slotId}`);
    }
  }
}

export function scoreCandidate(candidate, slot) {
  const metrics = candidate.metrics;
  const relief = metrics.relativeRelief;
  const elevation = metrics.relativeElevation;
  const slope = metrics.normalizedSlope.mean;
  const drainage = metrics.drainageLikelihoodRatio;
  const forest = metrics.reconstructedLandCoverRatio.treeCover;
  const grass = metrics.reconstructedLandCoverRatio.grassland;
  const flatness = 1 - Math.min(1, slope);
  const type = slot.regionalLandscapeType;
  let score = forest * 0.25 + relief * 0.2 + drainage * 0.1;

  if (/mountain|foothill|rocky|low-hill/.test(type)) {
    score += relief * 1.5 + slope * 1.1 + elevation * 0.5;
  }
  if (/valley|floodplain|drainage|riverbank|stream/.test(type)) {
    score += drainage * 2 + flatness * 0.45 + (1 - elevation) * 0.25;
  }
  if (/swamp|marsh|pond|creek/.test(type)) {
    score += drainage * 2.5 + flatness * 0.6 + (1 - elevation) * 0.35;
  }
  if (/grassland|glade|transition/.test(type)) {
    score += grass * 5 + flatness * 0.45 + (1 - forest) * 0.2;
  }
  if (/forest|woodland|bamboo|teak/.test(type)) {
    score += forest * 0.8 + relief * 0.25;
  }
  if (slot.monsoonSeason === "wet_season") score += drainage * 0.4;
  if (slot.monsoonSeason === "dry_season") {
    score += metrics.reconstructedLandCoverRatio.bareOrSparse * 2;
  }
  score -= metrics.humanRemovalRatio * 0.5;
  return score;
}

export function compareRankings(left, right) {
  return (
    right.minimumDistanceFromAnySelected -
      left.minimumDistanceFromAnySelected ||
    right.distanceFromCurrentSlot123Window -
      left.distanceFromCurrentSlot123Window ||
    right.riverFloodplainFit - left.riverFloodplainFit ||
    left.candidateId.localeCompare(right.candidateId)
  );
}

// Callers retain their feature order, rounding and assertion semantics.
export function createHydrologyProfileComparison({ FEATURE_KEYS, round, assert }) {
function profileFeatures(profile) {
  assert(
    profile.coarseBands?.length === 8,
    "coarse hydrology profile must contain eight bands",
  );
  return profile.coarseBands.flatMap((band) =>
    FEATURE_KEYS.map((key) => {
      const value = band[key];
      assert(Number.isFinite(value), `coarse feature missing: ${key}`);
      return value;
    }),
  );
}

function profileDistance(left, right) {
  const leftFeatures = profileFeatures(left);
  const rightFeatures = profileFeatures(right);
  assert(
    leftFeatures.length === rightFeatures.length,
    "coarse hydrology feature length mismatch",
  );
  return round(
    leftFeatures.reduce(
      (total, value, index) =>
        total + Math.abs(value - rightFeatures[index]),
      0,
    ) / leftFeatures.length,
  );
}
return { profileDistance, profileFeatures };
}
