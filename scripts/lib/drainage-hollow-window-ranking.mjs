export function normalizeAssignment(raw) {
  return {
    ...structuredClone(raw),
    candidateId: raw.candidateId ?? raw.measurementWindowId,
    metrics: raw.metrics ?? raw.measurementMetrics,
    fingerprints: raw.fingerprints ?? raw.measurementFingerprints,
  };
}

export function candidateAssignment(candidate) {
  return {
    slotId: "candidate-thailand-rebuild64-wet-season-drainage-hollow",
    candidateId: candidate.candidateId,
    regionalLandscapeType: "wet-season-drainage-hollow",
    monsoonSeason: "wet_season",
    sourcePixelWindow: structuredClone(candidate.sourcePixelWindow),
    metrics: structuredClone(candidate.metrics),
    fingerprints: structuredClone(candidate.fingerprints),
  };
}

export function supportsWetSeasonDrainageHollow(candidate) {
  const metrics = candidate.metrics;
  return (
    metrics.relativeElevation <= 0.38 &&
    metrics.relativeRelief <= 0.32 &&
    metrics.normalizedSlope.mean <= 0.22 &&
    metrics.drainageLikelihoodRatio >= 0.95 &&
    metrics.reconstructedLandCoverRatio.treeCover >= 0.75
  );
}

export function slotChangeScore(candidate, current) {
  return pairChangeScore(candidate, current) +
    (candidate.backwaterBasinCount !== current.backwaterBasinCount ? 0.05 : 0);
}

export function pairChangeScore(left, right) {
  return (
    meanAbsoluteDistance(left.supportVector, right.supportVector) +
    (left.routeTopology !== right.routeTopology ? 0.2 : 0) +
    (left.internalNetworkConnectionMode !==
    right.internalNetworkConnectionMode
      ? 0.1
      : 0) +
    (left.branchSide !== right.branchSide ? 0.05 : 0)
  );
}

export function summarizeFeatures(features) {
  return {
    supportVector: features.supportVector,
    routeTopology: features.routeTopology,
    internalNetworkConnectionMode:
      features.internalNetworkConnectionMode,
    branchSide: features.branchSide,
    backwaterBasinCount: features.backwaterBasinCount,
    coarseHydrologyProfileSha256:
      features.coarseHydrologyProfileSha256,
    layoutProfileSha256: features.layoutProfileSha256,
  };
}

function meanAbsoluteDistance(left, right) {
  if (left.length !== right.length) throw new Error("topology vector length mismatch");
  return (
    left.reduce((total, value, index) => {
      return total + Math.abs(value - right[index]);
    }, 0) / left.length
  );
}
