import sharp from "sharp"
import { maskIntersectionOverUnion } from "./ai-assisted-mask-overlap.mjs"
import { transformAuditGrid } from "./transform-audit-grid.mjs"

const COLORS = {
  grass: [102, 155, 72],
  mud: [120, 88, 62],
  tallGrass: [69, 128, 52],
  shoreline: [130, 116, 76],
  water: [43, 112, 156],
  route: [181, 137, 76],
  naturalBoundary: [35, 78, 42],
}
export const THRESHOLDS = {
  approvedWaterLayoutDuplicateMinimumIoU: 0.75,
  approvedRouteLayoutDuplicateMinimumIoU: 0.65,
  approvedRouteCentroidMaximumNormalizedDistance: 0.12,
  dominantHalfMinimumRatio: 0.7,
  topologyVerticalBandCount: 8,
  topologySideDeadband: 0.08,
  topologyMinimumSharedWaterBandRatio: 0.75,
  topologyMinimumSharedRouteBandRatio: 0.5,
  topologyMaximumWaterBandCentroidDistance: 0.05,
  topologyMaximumRouteBandCentroidDistance: 0.25,
  topologyMinimumRelativeRelationAgreement: 0.75,
  dominantWaterMinimumLayoutIoU: 0.7,
  dominantWaterMinimumSharedBandRatio: 0.875,
  dominantWaterMaximumBandCentroidDistance: 0.05,
  compositeSkeletonRasterWidth: 64,
  compositeSkeletonRasterHeight: 48,
  strongCompositeSkeletonMinimumEqualityRatio: 0.985,
  strongCompositeSkeletonMinimumNonZeroIoU: 0.95,
  detailSkeletonRasterWidth: 256,
  detailSkeletonRasterHeight: 192,
  detailSkeletonMinimumEqualityRatio: 0.995,
  detailSkeletonMinimumNonZeroIoU: 0.98,
  crossModalHistoricalRgbWaterShapeMaximumIoU: 0.38,
  crossModalHistoricalRgbWaterLayoutMinimumIoU: 0.2,
  crossModalHistoricalRgbWaterShapeStrongIoU: 0.45,
  crossModalHistoricalRgbMinimumWaterCoverageRatio: 0.02,
  crossModalWaterRasterWidth: 64,
  crossModalWaterRasterHeight: 48,
  crossModalNormalizedWaterWidth: 32,
  crossModalNormalizedWaterHeight: 32,
}
const COMPOSITE_SKELETON_COLOR_CODES = new Map([
  [COLORS.mud.join(","), 1],
  [COLORS.tallGrass.join(","), 2],
  [COLORS.shoreline.join(","), 3],
  [COLORS.water.join(","), 4],
  [COLORS.route.join(","), 5],
  [COLORS.naturalBoundary.join(","), 6],
])
export async function computeGuideFingerprint(bytes, digest) {
  const { data, info } = await sharp(bytes, { failOn: "error" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const water = semanticMask(data, info, COLORS.water)
  const route = semanticMask(data, info, COLORS.route)
  const rgbAuditWaterMask = resampleBinaryMaskNearest(
    water.mask,
    info.width,
    info.height,
    THRESHOLDS.crossModalWaterRasterWidth,
    THRESHOLDS.crossModalWaterRasterHeight,
  )
  return {
    sha256: digest,
    width: info.width,
    height: info.height,
    water,
    route,
    rgbAuditWater: {
      mask: rgbAuditWaterMask,
      normalizedMask: normalizeBinaryMaskShape(
        rgbAuditWaterMask,
        THRESHOLDS.crossModalWaterRasterWidth,
        THRESHOLDS.crossModalWaterRasterHeight,
        THRESHOLDS.crossModalNormalizedWaterWidth,
        THRESHOLDS.crossModalNormalizedWaterHeight,
      ),
    },
    compositeSkeleton: compositeSkeletonFromGuide(data, info),
    detailSkeleton: categoricalSkeletonFromGuide(
      data,
      info,
      THRESHOLDS.detailSkeletonRasterWidth,
      THRESHOLDS.detailSkeletonRasterHeight,
    ),
  }
}

function semanticMask(data, info, color) {
  const mask = new Uint8Array(info.width * info.height)
  const bandPixelCounts = Array(
    THRESHOLDS.topologyVerticalBandCount,
  ).fill(0)
  const bandXTotals = Array(
    THRESHOLDS.topologyVerticalBandCount,
  ).fill(0)
  let pixelCount = 0
  let xTotal = 0
  let yTotal = 0
  let leftHalfCount = 0
  let rightHalfCount = 0
  let minimumX = info.width
  let maximumX = -1
  let minimumY = info.height
  let maximumY = -1
  for (let index = 0; index < mask.length; index += 1) {
    const offset = index * info.channels
    if (
      data[offset] !== color[0] ||
      data[offset + 1] !== color[1] ||
      data[offset + 2] !== color[2]
    ) {
      continue
    }
    const x = index % info.width
    const y = Math.floor(index / info.width)
    mask[index] = 1
    pixelCount += 1
    xTotal += x
    yTotal += y
    minimumX = Math.min(minimumX, x)
    maximumX = Math.max(maximumX, x)
    minimumY = Math.min(minimumY, y)
    maximumY = Math.max(maximumY, y)
    const bandIndex = Math.min(
      THRESHOLDS.topologyVerticalBandCount - 1,
      Math.floor(
        (y / info.height) *
          THRESHOLDS.topologyVerticalBandCount,
      ),
    )
    bandPixelCounts[bandIndex] += 1
    bandXTotals[bandIndex] += x
    if (x < info.width / 2) leftHalfCount += 1
    else rightHalfCount += 1
  }
  const verticalBandCentroidX = bandPixelCounts.map(
    (count, index) =>
      count > 0 ? bandXTotals[index] / count / info.width : null,
  )
  const horizontalSpanRatio =
    pixelCount > 0
      ? (maximumX - minimumX + 1) / info.width
      : 0
  const verticalSpanRatio =
    pixelCount > 0
      ? (maximumY - minimumY + 1) / info.height
      : 0
  const occupiedVerticalBandRatio =
    bandPixelCounts.filter((count) => count > 0).length /
    THRESHOLDS.topologyVerticalBandCount
  return {
    mask,
    pixelCount,
    coverageRatio: Number(
      (pixelCount / Math.max(1, mask.length)).toFixed(6),
    ),
    centroidX: pixelCount > 0 ? xTotal / pixelCount : null,
    centroidY: pixelCount > 0 ? yTotal / pixelCount : null,
    leftHalfRatio:
      pixelCount > 0 ? leftHalfCount / pixelCount : 0,
    rightHalfRatio:
      pixelCount > 0 ? rightHalfCount / pixelCount : 0,
    normalizedCentroidX:
      pixelCount > 0 ? xTotal / pixelCount / info.width : null,
    normalizedCentroidY:
      pixelCount > 0 ? yTotal / pixelCount / info.height : null,
    horizontalSpanRatio: Number(horizontalSpanRatio.toFixed(6)),
    verticalSpanRatio: Number(verticalSpanRatio.toFixed(6)),
    occupiedVerticalBandRatio: Number(
      occupiedVerticalBandRatio.toFixed(6),
    ),
    verticalBandCentroidX: verticalBandCentroidX.map((value) =>
      value === null ? null : Number(value.toFixed(6)),
    ),
  }
}

export function guideTransformVariants(guide) {
  return [
    {
      transform: "direct",
      guide,
    },
    {
      transform: "horizontal_mirror",
      guide: transformGuide(guide, "horizontal_mirror"),
    },
    {
      transform: "vertical_mirror",
      guide: transformGuide(guide, "vertical_mirror"),
    },
    {
      transform: "rotate_180",
      guide: transformGuide(guide, "rotate_180"),
    },
  ]
}

function transformGuide(guide, transform) {
  const transformedRgbAuditWaterMask = transformBinaryMask(
    guide.rgbAuditWater.mask,
    THRESHOLDS.crossModalWaterRasterWidth,
    THRESHOLDS.crossModalWaterRasterHeight,
    transform,
  )
  return {
    sha256: `${guide.sha256}:${transform}`,
    width: guide.width,
    height: guide.height,
    water: summarizeBinaryMask(
      transformBinaryMask(
        guide.water.mask,
        guide.width,
        guide.height,
        transform,
      ),
      guide.width,
      guide.height,
    ),
    route: summarizeBinaryMask(
      transformBinaryMask(
        guide.route.mask,
        guide.width,
        guide.height,
        transform,
      ),
      guide.width,
      guide.height,
    ),
    rgbAuditWater: {
      mask: transformedRgbAuditWaterMask,
      normalizedMask: normalizeBinaryMaskShape(
        transformedRgbAuditWaterMask,
        THRESHOLDS.crossModalWaterRasterWidth,
        THRESHOLDS.crossModalWaterRasterHeight,
        THRESHOLDS.crossModalNormalizedWaterWidth,
        THRESHOLDS.crossModalNormalizedWaterHeight,
      ),
    },
    compositeSkeleton: transformAuditGrid(
      guide.compositeSkeleton,
      THRESHOLDS.compositeSkeletonRasterWidth,
      THRESHOLDS.compositeSkeletonRasterHeight,
      transform,
    ),
    detailSkeleton: transformAuditGrid(
      guide.detailSkeleton,
      THRESHOLDS.detailSkeletonRasterWidth,
      THRESHOLDS.detailSkeletonRasterHeight,
      transform,
    ),
  }
}

export async function fingerprintBoundHistoricalRgbWater(bytes) {
  const { data, info } = await sharp(
    bytes,
    { failOn: "error", limitInputPixels: 16_777_216 },
  )
    .removeAlpha()
    .resize(
      THRESHOLDS.crossModalWaterRasterWidth,
      THRESHOLDS.crossModalWaterRasterHeight,
      { fit: "fill" },
    )
    .blur(4)
    .raw()
    .toBuffer({ resolveWithObject: true })
  const mask = new Uint8Array(info.width * info.height)
  let pixelCount = 0
  for (let index = 0; index < mask.length; index += 1) {
    const offset = index * info.channels
    const red = data[offset]
    const green = data[offset + 1]
    const blue = data[offset + 2]
    if (
      blue > red * 1.12 &&
      green > red * 1.08 &&
      blue > green * 0.72 &&
      blue >= 55
    ) {
      mask[index] = 1
      pixelCount += 1
    }
  }
  return {
    mask,
    pixelCount,
    coverageRatio: Number(
      (pixelCount / Math.max(1, mask.length)).toFixed(6),
    ),
    normalizedMask: normalizeBinaryMaskShape(
      mask,
      info.width,
      info.height,
      THRESHOLDS.crossModalNormalizedWaterWidth,
      THRESHOLDS.crossModalNormalizedWaterHeight,
    ),
  }
}

// A byte-bound, read-only reuse of the existing water heuristic. This API does
// not consult the legacy path cache, filter review labels, reconstruct missing
// historical WorldFacts, or grant the caller a pre-RGB/semantic qualification.
export async function auditBoundHistoricalRgbWater({ mask, width, height, historicalRgbBytes }) {
  if (!(mask instanceof Uint8Array) || !Number.isInteger(width) || !Number.isInteger(height) ||
      width <= 0 || height <= 0 || width > 1024 || height > 768 || mask.length !== width * height ||
      !Buffer.isBuffer(historicalRgbBytes) || historicalRgbBytes.length > 64 * 1024 * 1024 ||
      !mask.every(v => v === 0 || v === 1 || v === 255)) throw new Error("invalid bound water comparison input")
  const rw = THRESHOLDS.crossModalWaterRasterWidth, rh = THRESHOLDS.crossModalWaterRasterHeight
  const candidate = resampleBinaryMaskNearest(mask, width, height, rw, rh)
  const historical = await fingerprintBoundHistoricalRgbWater(historicalRgbBytes)
  const comparisons = ["direct", "horizontal_mirror", "vertical_mirror", "rotate_180"].map(transform => {
    const transformed = transformBinaryMask(candidate, rw, rh, transform)
    const normalized = normalizeBinaryMaskShape(transformed, rw, rh,
      THRESHOLDS.crossModalNormalizedWaterWidth, THRESHOLDS.crossModalNormalizedWaterHeight)
    const layoutIntersection = maskIntersectionOverUnion(transformed, historical.mask)
    const normalizedShapeIntersection = maskIntersectionOverUnion(normalized, historical.normalizedMask)
    return { transform, layoutIntersection, normalizedShapeIntersection,
      matched: candidate.some(Boolean) && historical.pixelCount > 0 && historical.coverageRatio >= THRESHOLDS.crossModalHistoricalRgbMinimumWaterCoverageRatio &&
        normalizedShapeIntersection >= THRESHOLDS.crossModalHistoricalRgbWaterShapeMaximumIoU &&
        (layoutIntersection >= THRESHOLDS.crossModalHistoricalRgbWaterLayoutMinimumIoU ||
          normalizedShapeIntersection >= THRESHOLDS.crossModalHistoricalRgbWaterShapeStrongIoU) }
  })
  return { method: "existing_cross_modal_water_heuristic_byte_bound_no_history_exclusions_v1",
    matched: comparisons.some(c => c.matched), comparisons,
    historicalWaterProxy: { pixelCount: historical.pixelCount, coverageRatio: historical.coverageRatio },
    thresholds: Object.fromEntries(Object.entries(THRESHOLDS).filter(([key]) => key.startsWith("crossModal"))),
    limitations: ["color_proxy_not_authoritative_water_annotation", "no_arbitrary_rotation_or_branch_semantic_qualification",
      "does_not_reconstruct_missing_historical_conditions"], preRgbPassed: false, allHistoryNoveltyQualified: false, trainingAllowed: false }
}

function resampleBinaryMaskNearest(
  source,
  sourceWidth,
  sourceHeight,
  targetWidth,
  targetHeight,
) {
  const output = new Uint8Array(targetWidth * targetHeight)
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = Math.min(
      sourceHeight - 1,
      Math.floor(((y + 0.5) / targetHeight) * sourceHeight),
    )
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = Math.min(
        sourceWidth - 1,
        Math.floor(((x + 0.5) / targetWidth) * sourceWidth),
      )
      output[y * targetWidth + x] =
        source[sourceY * sourceWidth + sourceX] ? 1 : 0
    }
  }
  return output
}

function normalizeBinaryMaskShape(
  mask,
  width,
  height,
  targetWidth,
  targetHeight,
) {
  let minimumX = width
  let maximumX = -1
  let minimumY = height
  let maximumY = -1
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!mask[y * width + x]) continue
      minimumX = Math.min(minimumX, x)
      maximumX = Math.max(maximumX, x)
      minimumY = Math.min(minimumY, y)
      maximumY = Math.max(maximumY, y)
    }
  }
  if (maximumX < minimumX || maximumY < minimumY) {
    return new Uint8Array(targetWidth * targetHeight)
  }
  const output = new Uint8Array(targetWidth * targetHeight)
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = Math.round(
      minimumY +
        (y * (maximumY - minimumY)) /
          Math.max(1, targetHeight - 1),
    )
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = Math.round(
        minimumX +
          (x * (maximumX - minimumX)) /
            Math.max(1, targetWidth - 1),
      )
      output[y * targetWidth + x] =
        mask[sourceY * width + sourceX] ? 1 : 0
    }
  }
  return output
}

function transformBinaryMask(mask, width, height, transform) {
  const transformed = new Uint8Array(mask.length)
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceIndex = y * width + x
      if (!mask[sourceIndex]) continue
      const targetX =
        transform === "horizontal_mirror" ||
        transform === "rotate_180"
          ? width - 1 - x
          : x
      const targetY =
        transform === "vertical_mirror" ||
        transform === "rotate_180"
          ? height - 1 - y
          : y
      transformed[targetY * width + targetX] = 1
    }
  }
  return transformed
}

function compositeSkeletonFromGuide(data, info) {
  return categoricalSkeletonFromGuide(
    data,
    info,
    THRESHOLDS.compositeSkeletonRasterWidth,
    THRESHOLDS.compositeSkeletonRasterHeight,
  )
}

function categoricalSkeletonFromGuide(data, info, width, height) {
  const skeleton = new Uint8Array(width * height)
  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.min(
      info.height - 1,
      Math.floor(((y + 0.5) / height) * info.height),
    )
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(
        info.width - 1,
        Math.floor(((x + 0.5) / width) * info.width),
      )
      const offset =
        (sourceY * info.width + sourceX) * info.channels
      const key =
        `${data[offset]},${data[offset + 1]},${data[offset + 2]}`
      skeleton[y * width + x] =
        COMPOSITE_SKELETON_COLOR_CODES.get(key) ?? 0
    }
  }
  return skeleton
}

function summarizeBinaryMask(mask, width, height) {
  const bandPixelCounts = Array(
    THRESHOLDS.topologyVerticalBandCount,
  ).fill(0)
  const bandXTotals = Array(
    THRESHOLDS.topologyVerticalBandCount,
  ).fill(0)
  let pixelCount = 0
  let xTotal = 0
  let yTotal = 0
  let leftHalfCount = 0
  let rightHalfCount = 0
  let minimumX = width
  let maximumX = -1
  let minimumY = height
  let maximumY = -1
  for (let index = 0; index < mask.length; index += 1) {
    if (!mask[index]) continue
    const x = index % width
    const y = Math.floor(index / width)
    pixelCount += 1
    xTotal += x
    yTotal += y
    minimumX = Math.min(minimumX, x)
    maximumX = Math.max(maximumX, x)
    minimumY = Math.min(minimumY, y)
    maximumY = Math.max(maximumY, y)
    const bandIndex = Math.min(
      THRESHOLDS.topologyVerticalBandCount - 1,
      Math.floor(
        (y / height) *
          THRESHOLDS.topologyVerticalBandCount,
      ),
    )
    bandPixelCounts[bandIndex] += 1
    bandXTotals[bandIndex] += x
    if (x < width / 2) leftHalfCount += 1
    else rightHalfCount += 1
  }
  const horizontalSpanRatio =
    pixelCount > 0 ? (maximumX - minimumX + 1) / width : 0
  const verticalSpanRatio =
    pixelCount > 0 ? (maximumY - minimumY + 1) / height : 0
  const occupiedVerticalBandRatio =
    bandPixelCounts.filter((count) => count > 0).length /
    THRESHOLDS.topologyVerticalBandCount
  return {
    mask,
    pixelCount,
    centroidX: pixelCount > 0 ? xTotal / pixelCount : null,
    centroidY: pixelCount > 0 ? yTotal / pixelCount : null,
    leftHalfRatio:
      pixelCount > 0 ? leftHalfCount / pixelCount : 0,
    rightHalfRatio:
      pixelCount > 0 ? rightHalfCount / pixelCount : 0,
    normalizedCentroidX:
      pixelCount > 0 ? xTotal / pixelCount / width : null,
    normalizedCentroidY:
      pixelCount > 0 ? yTotal / pixelCount / height : null,
    horizontalSpanRatio: Number(horizontalSpanRatio.toFixed(6)),
    verticalSpanRatio: Number(verticalSpanRatio.toFixed(6)),
    occupiedVerticalBandRatio: Number(
      occupiedVerticalBandRatio.toFixed(6),
    ),
    verticalBandCentroidX: bandPixelCounts.map(
      (count, index) =>
        count > 0
          ? Number(
              (bandXTotals[index] / count / width).toFixed(6),
            )
          : null,
    ),
  }
}

export function compareGuideVariant({
  transform,
  candidate,
  historical,
}) {
  const dimensionsMatch =
    candidate.width === historical.width &&
    candidate.height === historical.height
  const waterLayoutIntersection = dimensionsMatch
    ? maskIntersectionOverUnion(
        candidate.water.mask,
        historical.water.mask,
      )
    : 0
  const routeLayoutIntersection = dimensionsMatch
    ? maskIntersectionOverUnion(
        candidate.route.mask,
        historical.route.mask,
      )
    : 0
  const routeCentroidNormalizedDistance = dimensionsMatch
    ? normalizedCentroidDistance(
        candidate.route,
        historical.route,
        candidate.width,
        candidate.height,
      )
    : 1
  const candidateRouteDominantHalf = dominantHorizontalHalf(
    candidate.route,
  )
  const historicalRouteDominantHalf = dominantHorizontalHalf(
    historical.route,
  )
  const sameRouteDominantHalf =
    candidateRouteDominantHalf === historicalRouteDominantHalf
  const bothContainWater =
    candidate.water.pixelCount > 0 &&
    historical.water.pixelCount > 0
  const bothOmitWater =
    candidate.water.pixelCount === 0 &&
    historical.water.pixelCount === 0
  const topologyComparison = compareMacroTopology(
    candidate,
    historical,
    waterLayoutIntersection,
  )
  const compositeSkeletonEqualityRatio =
    categoricalGridEqualityRatio(
      candidate.compositeSkeleton,
      historical.compositeSkeleton,
    )
  const compositeSkeletonNonZeroIntersectionOverUnion =
    categoricalGridNonZeroIntersectionOverUnion(
      candidate.compositeSkeleton,
      historical.compositeSkeleton,
    )
  const strongCompositeSkeletonDuplicate =
    dimensionsMatch &&
    compositeSkeletonEqualityRatio >=
      THRESHOLDS.strongCompositeSkeletonMinimumEqualityRatio &&
    compositeSkeletonNonZeroIntersectionOverUnion >=
      THRESHOLDS.strongCompositeSkeletonMinimumNonZeroIoU
  const detailSkeletonEqualityRatio =
    categoricalGridEqualityRatio(
      candidate.detailSkeleton,
      historical.detailSkeleton,
    )
  const detailSkeletonNonZeroIntersectionOverUnion =
    categoricalGridNonZeroIntersectionOverUnion(
      candidate.detailSkeleton,
      historical.detailSkeleton,
    )
  const detailContentDuplicate =
    dimensionsMatch &&
    detailSkeletonEqualityRatio >=
      THRESHOLDS.detailSkeletonMinimumEqualityRatio &&
    detailSkeletonNonZeroIntersectionOverUnion >=
      THRESHOLDS.detailSkeletonMinimumNonZeroIoU
  const legacyLayoutDuplicate =
    dimensionsMatch &&
    (bothOmitWater ||
      (bothContainWater &&
        waterLayoutIntersection >=
          THRESHOLDS.approvedWaterLayoutDuplicateMinimumIoU)) &&
    routeLayoutIntersection >=
      THRESHOLDS.approvedRouteLayoutDuplicateMinimumIoU &&
    sameRouteDominantHalf &&
    routeCentroidNormalizedDistance <=
      THRESHOLDS.approvedRouteCentroidMaximumNormalizedDistance
  const exactConditionGuideDuplicate =
    transform === "direct" &&
    dimensionsMatch &&
    candidate.sha256 === historical.sha256
  return {
    transform,
    dimensionsMatch,
    waterLayoutIntersection,
    routeLayoutIntersection,
    routeCentroidNormalizedDistance,
    candidateRouteDominantHalf,
    historicalRouteDominantHalf,
    sameRouteDominantHalf,
    topologyComparison,
    compositeSkeletonEqualityRatio,
    compositeSkeletonNonZeroIntersectionOverUnion,
    strongCompositeSkeletonDuplicate,
    detailSkeletonEqualityRatio,
    detailSkeletonNonZeroIntersectionOverUnion,
    detailContentDuplicate,
    legacyLayoutDuplicate,
    exactConditionGuideDuplicate,
    approvedMacroCompositionDuplicate:
      exactConditionGuideDuplicate ||
      strongCompositeSkeletonDuplicate ||
      topologyComparison.macroTopologyDuplicate ||
      legacyLayoutDuplicate,
  }
}

function compareMacroTopology(
  candidate,
  historical,
  waterLayoutIntersection,
) {
  const candidateTopology = macroTopology(candidate)
  const historicalTopology = macroTopology(historical)
  const waterCorridor = corridorDistance(
    candidate.water,
    historical.water,
  )
  const routeCorridor = corridorDistance(
    candidate.route,
    historical.route,
  )
  const relationAgreement = categoricalAgreement(
    candidateTopology.routeWaterBandRelations,
    historicalTopology.routeWaterBandRelations,
  )
  const bothContainWater =
    candidate.water.pixelCount > 0 &&
    historical.water.pixelCount > 0
  const bothContainRoute =
    candidate.route.pixelCount > 0 &&
    historical.route.pixelCount > 0
  const sameWaterAxis =
    candidateTopology.water.axis === historicalTopology.water.axis
  const sameWaterSide =
    candidateTopology.water.side === historicalTopology.water.side
  const sameRouteAxis =
    candidateTopology.route.axis === historicalTopology.route.axis
  const sameRouteSide =
    candidateTopology.route.side === historicalTopology.route.side
  const sameDominantRelation =
    candidateTopology.dominantRouteWaterRelation !== "mixed" &&
    candidateTopology.dominantRouteWaterRelation ===
      historicalTopology.dominantRouteWaterRelation
  const routeAndWaterTopologyDuplicate =
    bothContainWater &&
    bothContainRoute &&
    sameWaterAxis &&
    sameWaterSide &&
    sameRouteSide &&
    sameDominantRelation &&
    waterCorridor.sharedBandRatio >=
      THRESHOLDS.topologyMinimumSharedWaterBandRatio &&
    routeCorridor.sharedBandRatio >=
      THRESHOLDS.topologyMinimumSharedRouteBandRatio &&
    waterCorridor.meanCentroidDistance <=
      THRESHOLDS.topologyMaximumWaterBandCentroidDistance &&
    routeCorridor.meanCentroidDistance <=
      THRESHOLDS.topologyMaximumRouteBandCentroidDistance &&
    relationAgreement >=
      THRESHOLDS.topologyMinimumRelativeRelationAgreement
  const dominantWaterTopologyDuplicate =
    bothContainWater &&
    sameWaterAxis &&
    sameWaterSide &&
    waterLayoutIntersection >=
      THRESHOLDS.dominantWaterMinimumLayoutIoU &&
    waterCorridor.sharedBandRatio >=
      THRESHOLDS.dominantWaterMinimumSharedBandRatio &&
    waterCorridor.meanCentroidDistance <=
      THRESHOLDS.dominantWaterMaximumBandCentroidDistance
  const macroTopologyDuplicate =
    routeAndWaterTopologyDuplicate ||
    dominantWaterTopologyDuplicate
  return {
    candidate: candidateTopology,
    historical: historicalTopology,
    metrics: {
      sameWaterAxis,
      sameWaterSide,
      sameRouteAxis,
      sameRouteSide,
      sameDominantRelation,
      waterSharedBandRatio: waterCorridor.sharedBandRatio,
      routeSharedBandRatio: routeCorridor.sharedBandRatio,
      waterBandCentroidDistance:
        waterCorridor.meanCentroidDistance,
      routeBandCentroidDistance:
        routeCorridor.meanCentroidDistance,
      routeWaterRelationAgreement: relationAgreement,
      waterLayoutIntersection,
      routeAndWaterTopologyDuplicate,
      dominantWaterTopologyDuplicate,
    },
    macroTopologyDuplicate,
  }
}

function macroTopology(guide) {
  const routeWaterBandRelations =
    guide.route.verticalBandCentroidX.map((routeX, index) => {
      const waterX = guide.water.verticalBandCentroidX[index]
      if (routeX === null || waterX === null) return null
      const difference = routeX - waterX
      if (difference <= -THRESHOLDS.topologySideDeadband) {
        return "route_left_of_water"
      }
      if (difference >= THRESHOLDS.topologySideDeadband) {
        return "route_right_of_water"
      }
      return "route_overlaps_water_axis"
    })
  return {
    water: semanticTopology(guide.water),
    route: semanticTopology(guide.route),
    routeWaterBandRelations,
    dominantRouteWaterRelation: dominantCategory(
      routeWaterBandRelations,
    ),
  }
}

function semanticTopology(value) {
  return {
    present: value.pixelCount > 0,
    axis: semanticAxis(value),
    side: semanticSide(value),
    horizontalSpanRatio: value.horizontalSpanRatio,
    verticalSpanRatio: value.verticalSpanRatio,
    occupiedVerticalBandRatio: value.occupiedVerticalBandRatio,
    verticalBandCentroidX: value.verticalBandCentroidX,
  }
}

function semanticAxis(value) {
  if (value.pixelCount === 0) return "absent"
  if (value.verticalSpanRatio >= value.horizontalSpanRatio * 1.15) {
    return "vertical"
  }
  if (value.horizontalSpanRatio >= value.verticalSpanRatio * 1.15) {
    return "horizontal"
  }
  return "mixed"
}

function semanticSide(value) {
  if (value.normalizedCentroidX === null) return "absent"
  if (
    value.normalizedCentroidX <
    0.5 - THRESHOLDS.topologySideDeadband
  ) {
    return "left"
  }
  if (
    value.normalizedCentroidX >
    0.5 + THRESHOLDS.topologySideDeadband
  ) {
    return "right"
  }
  return "center"
}

function corridorDistance(left, right) {
  let sharedBandCount = 0
  let distanceTotal = 0
  const leftOccupied = left.verticalBandCentroidX.filter(
    (value) => value !== null,
  ).length
  const rightOccupied = right.verticalBandCentroidX.filter(
    (value) => value !== null,
  ).length
  for (
    let index = 0;
    index < THRESHOLDS.topologyVerticalBandCount;
    index += 1
  ) {
    const leftX = left.verticalBandCentroidX[index]
    const rightX = right.verticalBandCentroidX[index]
    if (leftX === null || rightX === null) continue
    sharedBandCount += 1
    distanceTotal += Math.abs(leftX - rightX)
  }
  return {
    sharedBandRatio: Number(
      (
        sharedBandCount /
        Math.max(1, leftOccupied, rightOccupied)
      ).toFixed(6),
    ),
    meanCentroidDistance: Number(
      (
        distanceTotal / Math.max(1, sharedBandCount)
      ).toFixed(6),
    ),
  }
}

function categoricalAgreement(left, right) {
  let compared = 0
  let matches = 0
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] === null || right[index] === null) continue
    compared += 1
    if (left[index] === right[index]) matches += 1
  }
  return Number((matches / Math.max(1, compared)).toFixed(6))
}

function dominantCategory(values) {
  const counts = new Map()
  for (const value of values) {
    if (value === null) continue
    counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  const sorted = [...counts.entries()].sort(
    (left, right) =>
      right[1] - left[1] || left[0].localeCompare(right[0]),
  )
  if (sorted.length === 0) return "none"
  if (sorted.length > 1 && sorted[0][1] === sorted[1][1]) {
    return "mixed"
  }
  return sorted[0][0]
}

export function dominantHorizontalHalf(value) {
  if (value.leftHalfRatio >= THRESHOLDS.dominantHalfMinimumRatio) {
    return "left"
  }
  if (value.rightHalfRatio >= THRESHOLDS.dominantHalfMinimumRatio) {
    return "right"
  }
  return "mixed"
}

function normalizedCentroidDistance(left, right, width, height) {
  if (
    left.centroidX === null ||
    left.centroidY === null ||
    right.centroidX === null ||
    right.centroidY === null
  ) {
    return 1
  }
  return Number(
    Math.hypot(
      (left.centroidX - right.centroidX) / width,
      (left.centroidY - right.centroidY) / height,
    ).toFixed(6),
  )
}

function categoricalGridEqualityRatio(left, right) {
  if (left.length !== right.length) return 0
  let equal = 0
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] === right[index]) equal += 1
  }
  return Number((equal / Math.max(1, left.length)).toFixed(6))
}

function categoricalGridNonZeroIntersectionOverUnion(left, right) {
  if (left.length !== right.length) return 0
  let intersection = 0
  let union = 0
  for (let index = 0; index < left.length; index += 1) {
    const leftActive = left[index] !== 0
    const rightActive = right[index] !== 0
    if (leftActive || rightActive) union += 1
    if (leftActive && rightActive) intersection += 1
  }
  return Number(
    (union === 0 ? 1 : intersection / union).toFixed(6),
  )
}
