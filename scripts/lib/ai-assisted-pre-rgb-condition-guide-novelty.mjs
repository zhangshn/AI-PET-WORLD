import {
  THRESHOLDS, compareGuideVariant, computeGuideFingerprint, dominantHorizontalHalf,
  fingerprintBoundHistoricalRgbWater, guideTransformVariants,
} from "./condition-guide-raster-comparison.mjs"
export { auditBoundHistoricalRgbWater } from "./condition-guide-raster-comparison.mjs"
import { ownerCommentDescribesCompositionDuplicate } from "./ai-assisted-composition-review-comment.mjs"
import { maskIntersectionOverUnion } from "./ai-assisted-mask-overlap.mjs"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import {
  appendAiPainterProgramEvent,
  formatShanghai,
  projectPath,
  writeImmutableProgramRun,
} from "./ai-painter-program-event-store.mjs"

const ROOT = process.cwd()
const INDEX_PATH =
  "data/world-samples/original-image-library/natural-home-v1/index.json"
const AUDIT_ROOT =
  ".runtime/ai-painter/ai-assisted-pre-rgb-condition-guide-novelty-audits"
const LEGACY_STRUCTURAL_IDENTITY_BLUEPRINT_SCHEMAS = new Set([
  "ai-assisted-training-world-fact-blueprint-v1",
  "ai-assisted-training-world-fact-blueprint-v2",
])
const LEGACY_GUIDE_ONLY_RECORD_IDS = new Set([
  "ai-cold-start-map-003-condition-guided-east-river",
])
const CONDITION_GUIDE_FINGERPRINT_CACHE = new Map()
const HISTORICAL_RGB_WATER_FINGERPRINT_CACHE = new Map()

export async function auditPreRgbConditionGuideNovelty({
  sourceRecordId,
  guidePath,
  candidateRecordId = null,
  blueprintPath = null,
  excludedHistoricalRecordIds = [],
}) {
  const excludedRecordIdSet = new Set(excludedHistoricalRecordIds)
  const index = readJson(INDEX_PATH)
  const candidateBlueprint = blueprintPath
    ? readJson(resolveProjectPath(blueprintPath))
    : null
  const candidateRecord = candidateRecordId
    ? (index.records ?? []).find(
        (record) => record.recordId === candidateRecordId,
      )
    : null
  const candidate = await fingerprintGuide(resolveProjectPath(guidePath), candidateRecord?.conditionBinding?.guideSha256)
  const candidateCreatedAtMs = timestampMs(
    candidateRecord?.createdAtUtc,
  )
  const candidateVariants = guideTransformVariants(candidate)
  const comparisons = []
  let skippedRecordCount = 0
  let connectivityComparisonIncompleteCount = 0
  let chronologyExcludedRecordCount = 0
  let legacyStructuralIdentityCompatibilityCount = 0
  let legacyGuideOnlyCompositionReferenceCount = 0
  let crossModalHistoricalRgbComparisonIncompleteCount = 0
  const historicalRgbAuditReadReceipts = []
  const historicalStructuralIdentityCompatibilityEvidence = []

  for (const record of index.records ?? []) {
    const compositionReference = compositionReferenceFor(record)
    if (
      record.categoryId !== "complete-maps" ||
      record.recordId === candidateRecordId ||
      excludedRecordIdSet.has(record.recordId) ||
      !compositionReference ||
      !record.conditionBinding?.guidePath
    ) {
      continue
    }
    const referenceCreatedAtMs = timestampMs(record.createdAtUtc)
    if (
      candidateCreatedAtMs !== null &&
      referenceCreatedAtMs !== null &&
      referenceCreatedAtMs > candidateCreatedAtMs
    ) {
      chronologyExcludedRecordCount += 1
      continue
    }
    const historicalGuidePath = resolveProjectPath(
      record.conditionBinding.guidePath,
    )
    if (!fs.existsSync(historicalGuidePath)) {
      skippedRecordCount += 1
      continue
    }
    try {
      const historical = await fingerprintGuide(historicalGuidePath, record.conditionBinding.guideSha256)
      const historicalRgbImagePath = resolveRecordImagePath(record)
      let historicalRgbWater = null
      if (candidate.water.pixelCount > 0) {
        if (
          !historicalRgbImagePath ||
          !fs.existsSync(historicalRgbImagePath)
        ) {
          crossModalHistoricalRgbComparisonIncompleteCount += 1
        } else {
          historicalRgbWater =
            await fingerprintHistoricalRgbWater(
              historicalRgbImagePath,
              record.originalImage?.sha256,
              (receipt) => historicalRgbAuditReadReceipts.push({ recordId: record.recordId, ...receipt }),
            )
        }
      }
      const historicalBlueprintEvidence =
        blueprintEvidenceForRecord(record, historical)
      const historicalBlueprint =
        historicalBlueprintEvidence.blueprint
      if (
        historicalBlueprintEvidence.evidenceClass ===
        "legacy_blueprint_structural_identity_compatibility"
      ) {
        legacyStructuralIdentityCompatibilityCount += 1
        historicalStructuralIdentityCompatibilityEvidence.push(
          historicalBlueprintEvidence.auditEvidence,
        )
      } else if (
        historicalBlueprintEvidence.evidenceClass ===
        "legacy_guide_only_composition_reference"
      ) {
        legacyGuideOnlyCompositionReferenceCount += 1
        historicalStructuralIdentityCompatibilityEvidence.push(
          historicalBlueprintEvidence.auditEvidence,
        )
      }
      if (
        candidateBlueprint &&
        record.conditionBinding?.taskPackagePath &&
        historicalBlueprintEvidence.structuralIdentityComparable !==
          true
      ) {
        connectivityComparisonIncompleteCount += 1
      }
      const variantComparisons = candidateVariants.map(
        ({ transform, guide }) =>
          compareGuideVariant({
            transform,
            candidate: guide,
            historical,
          }),
      )
      const directComparison = variantComparisons.find(
        (entry) => entry.transform === "direct",
      )
      const strongestComparison = [...variantComparisons].sort(
        (left, right) =>
          Number(right.approvedMacroCompositionDuplicate) -
            Number(left.approvedMacroCompositionDuplicate) ||
          Number(left.transform !== "direct") -
            Number(right.transform !== "direct") ||
          right.waterLayoutIntersection -
            left.waterLayoutIntersection ||
          right.routeLayoutIntersection -
            left.routeLayoutIntersection,
      )[0]
      const waterLayoutIntersection =
        directComparison.waterLayoutIntersection
      const routeLayoutIntersection =
        directComparison.routeLayoutIntersection
      const routeCentroidNormalizedDistance =
        directComparison.routeCentroidNormalizedDistance
      const candidateRouteDominantHalf =
        directComparison.candidateRouteDominantHalf
      const historicalRouteDominantHalf = dominantHorizontalHalf(
        historical.route,
      )
      const sameRouteDominantHalf =
        directComparison.sameRouteDominantHalf
      const approvedMacroCompositionDuplicate =
        variantComparisons.some(
          (entry) =>
            entry.approvedMacroCompositionDuplicate,
        )
      const matchedTransforms = variantComparisons
        .filter(
          (entry) =>
            entry.approvedMacroCompositionDuplicate,
        )
        .map((entry) => entry.transform)
      const detailContentDuplicate =
        variantComparisons.some(
          (entry) => entry.detailContentDuplicate,
        )
      const detailMatchedTransforms = variantComparisons
        .filter((entry) => entry.detailContentDuplicate)
        .map((entry) => entry.transform)
      const concreteRegionConnectivityInstanceReused = Boolean(
        candidateBlueprint?.connectivityBlueprintId &&
          historicalBlueprint?.connectivityBlueprintId &&
          candidateBlueprint.connectivityBlueprintId ===
            historicalBlueprint.connectivityBlueprintId,
      )
      const crossModalWaterComparisons = historicalRgbWater
        ? candidateVariants.map(({ transform, guide }) => ({
            transform,
            layoutIntersection: maskIntersectionOverUnion(
              guide.rgbAuditWater.mask,
              historicalRgbWater.mask,
            ),
            normalizedShapeIntersection: maskIntersectionOverUnion(
              guide.rgbAuditWater.normalizedMask,
              historicalRgbWater.normalizedMask,
            ),
          }))
        : []
      const strongestCrossModalWaterComparison =
        [...crossModalWaterComparisons].sort(
          (left, right) =>
            right.normalizedShapeIntersection -
              left.normalizedShapeIntersection ||
            right.layoutIntersection - left.layoutIntersection,
        )[0] ?? null
      const qualifyingCrossModalWaterComparison =
        crossModalWaterComparisons.find(
          (entry) =>
            entry.normalizedShapeIntersection >=
              THRESHOLDS
                .crossModalHistoricalRgbWaterShapeMaximumIoU &&
            (
              entry.layoutIntersection >=
                THRESHOLDS
                  .crossModalHistoricalRgbWaterLayoutMinimumIoU ||
              entry.normalizedShapeIntersection >=
                THRESHOLDS
                  .crossModalHistoricalRgbWaterShapeStrongIoU
            ),
        ) ?? null
      const crossModalHistoricalRgbWaterShapeDuplicate = Boolean(
        qualifyingCrossModalWaterComparison &&
          candidate.water.pixelCount > 0 &&
          historicalRgbWater.pixelCount > 0 &&
          historicalRgbWater.coverageRatio >=
            THRESHOLDS
              .crossModalHistoricalRgbMinimumWaterCoverageRatio,
      )

      comparisons.push({
        recordId: record.recordId,
        recordStatus: record.status,
        ownerReviewStatus: record.reviews?.ownerReviewStatus ?? null,
        compositionReferenceClass: compositionReference.referenceClass,
        compositionReferenceReasonCodes:
          compositionReference.reasonCodes,
        guidePath: projectPath(historicalGuidePath),
        guideSha256: historical.sha256,
        exactConditionGuideDuplicate:
          candidate.sha256 === historical.sha256,
        waterLayoutIntersection,
        routeLayoutIntersection,
        routeCentroidNormalizedDistance,
        candidateRouteDominantHalf,
        historicalRouteDominantHalf,
        sameRouteDominantHalf,
        candidateMacroTopology:
          strongestComparison.topologyComparison.candidate,
        historicalMacroTopology:
          strongestComparison.topologyComparison.historical,
        topologyMetrics:
          strongestComparison.topologyComparison.metrics,
        macroTopologyDuplicate:
          strongestComparison.topologyComparison
            .macroTopologyDuplicate,
        matchedTransform:
          approvedMacroCompositionDuplicate
            ? strongestComparison.transform
            : null,
        matchedTransforms,
        transformDerivedDuplicate:
          directComparison.approvedMacroCompositionDuplicate !== true &&
          matchedTransforms.some(
            (transform) => transform !== "direct",
          ),
        strongCompositeSkeletonDuplicate:
          strongestComparison
            .strongCompositeSkeletonDuplicate,
        compositeSkeletonMetrics: {
          equalityRatio:
            strongestComparison.compositeSkeletonEqualityRatio,
          nonZeroIntersectionOverUnion:
            strongestComparison
              .compositeSkeletonNonZeroIntersectionOverUnion,
        },
        detailContentDuplicate,
        detailMatchedTransforms,
        concreteRegionConnectivityInstanceReused,
        crossModalHistoricalRgbWaterShapeDuplicate,
        crossModalHistoricalRgbWaterShapeMetrics:
          qualifyingCrossModalWaterComparison ??
          strongestCrossModalWaterComparison
            ? {
                ...strongestCrossModalWaterComparison,
                historicalRgbWaterCoverageRatio:
                  historicalRgbWater?.coverageRatio ?? 0,
              }
            : null,
        crossModalHistoricalRgbWaterShapeComparisons:
          crossModalWaterComparisons,
        candidateConnectivityBlueprintId:
          candidateBlueprint?.connectivityBlueprintId ?? null,
        historicalConnectivityBlueprintId:
          historicalBlueprint?.connectivityBlueprintId ?? null,
        historicalStructuralIdentityEvidenceClass:
          historicalBlueprintEvidence.evidenceClass,
        historicalThemeArchitectureIdentity:
          historicalBlueprint?.structuralIdentities
            ?.themeArchitectureIdentity ?? null,
        historicalInstanceDetailIdentity:
          historicalBlueprint?.structuralIdentities
            ?.instanceDetailIdentity ?? null,
        transformComparisons: variantComparisons.map(
          (entry) => ({
            transform: entry.transform,
            waterLayoutIntersection:
              entry.waterLayoutIntersection,
            routeLayoutIntersection:
              entry.routeLayoutIntersection,
            routeCentroidNormalizedDistance:
              entry.routeCentroidNormalizedDistance,
            macroTopologyDuplicate:
              entry.topologyComparison
                .macroTopologyDuplicate,
            compositeSkeletonEqualityRatio:
              entry.compositeSkeletonEqualityRatio,
            compositeSkeletonNonZeroIntersectionOverUnion:
              entry
                .compositeSkeletonNonZeroIntersectionOverUnion,
            strongCompositeSkeletonDuplicate:
              entry.strongCompositeSkeletonDuplicate,
            detailSkeletonEqualityRatio:
              entry.detailSkeletonEqualityRatio,
            detailSkeletonNonZeroIntersectionOverUnion:
              entry.detailSkeletonNonZeroIntersectionOverUnion,
            detailContentDuplicate:
              entry.detailContentDuplicate,
            approvedMacroCompositionDuplicate:
              entry.approvedMacroCompositionDuplicate,
          }),
        ),
        approvedMacroCompositionDuplicate,
      })
    } catch {
      skippedRecordCount += 1
    }
  }

  comparisons.sort(
    (left, right) =>
      Number(right.approvedMacroCompositionDuplicate) -
        Number(left.approvedMacroCompositionDuplicate) ||
      right.waterLayoutIntersection - left.waterLayoutIntersection ||
      right.routeLayoutIntersection - left.routeLayoutIntersection,
  )
  const approvedMacroCompositionMatches = comparisons.filter(
    (entry) => entry.approvedMacroCompositionDuplicate,
  )
  const detailContentMatches = comparisons.filter(
    (entry) => entry.detailContentDuplicate,
  )
  const concreteRegionConnectivityMatches = comparisons.filter(
    (entry) => entry.concreteRegionConnectivityInstanceReused,
  )
  const crossModalHistoricalRgbWaterShapeMatches =
    comparisons.filter(
      (entry) =>
        entry.crossModalHistoricalRgbWaterShapeDuplicate,
    )
  const passed =
    approvedMacroCompositionMatches.length === 0 &&
    detailContentMatches.length === 0 &&
    concreteRegionConnectivityMatches.length === 0 &&
    crossModalHistoricalRgbWaterShapeMatches.length === 0 &&
    crossModalHistoricalRgbComparisonIncompleteCount === 0 &&
    connectivityComparisonIncompleteCount === 0 &&
    skippedRecordCount === 0
  return {
    schemaVersion:
      "ai-assisted-pre-rgb-condition-guide-novelty-audit-v1",
    status: passed
      ? "pre_rgb_condition_guide_novelty_passed"
      : skippedRecordCount > 0
        ? "blocked_before_rgb_historical_condition_guide_comparison_incomplete"
        : connectivityComparisonIncompleteCount > 0
          ? "blocked_before_rgb_historical_structural_identity_comparison_incomplete"
          : concreteRegionConnectivityMatches.length > 0
            ? "blocked_before_rgb_concrete_region_connectivity_instance_reused"
            : crossModalHistoricalRgbComparisonIncompleteCount > 0
              ? "blocked_before_rgb_historical_rgb_water_shape_comparison_incomplete"
              : crossModalHistoricalRgbWaterShapeMatches.length > 0
                ? "blocked_before_rgb_cross_modal_historical_water_shape_duplicate"
            : approvedMacroCompositionMatches.length > 0
              ? "blocked_before_rgb_complete_map_theme_architecture_duplicate"
              : "blocked_before_rgb_complete_map_detail_content_duplicate",
    passed,
    sourceRecordId,
    candidateGuidePath: projectPath(resolveProjectPath(guidePath)),
    candidateGuideSha256: candidate.sha256,
    method:
      "chronology_bounded_concrete_connectivity_plus_theme_architecture_plus_fine_detail_direct_horizontal_vertical_and_180_v7",
    thresholds: THRESHOLDS,
    historicalApprovedConditionGuidesCompared: comparisons.length,
    historicalCompositionReferencesCompared: comparisons.length,
    historicalCompleteMapConditionGuidesCompared:
      comparisons.length,
    chronologyEligibleConditionGuideCount:
      comparisons.length + skippedRecordCount,
    comparisonScope:
      "all_chronology_eligible_historical_complete_map_condition_guides",
    comparisonScopeIncludes: [
      "owner_approved",
      "owner_rejected",
      "machine_rejected",
      "pending_review",
      "other_historical_complete_map_condition_guides",
    ],
    compositionReferenceClassCounts: Object.fromEntries(
      [...new Set(comparisons.map(
        (entry) => entry.compositionReferenceClass,
      ))].map((referenceClass) => [
        referenceClass,
        comparisons.filter(
          (entry) =>
            entry.compositionReferenceClass === referenceClass,
        ).length,
      ]),
    ),
    chronologyExcludedRecordCount,
    explicitlyExcludedHistoricalRecordIds: [...excludedRecordIdSet],
    explicitlyExcludedHistoricalRecordCount: excludedRecordIdSet.size,
    skippedRecordCount,
    connectivityComparisonIncompleteCount,
    crossModalHistoricalRgbComparisonIncompleteCount,
    legacyStructuralIdentityCompatibilityCount,
    legacyGuideOnlyCompositionReferenceCount,
    historicalStructuralIdentityCompatibilityEvidence,
    nearestComparisons: comparisons.slice(0, 12),
    approvedMacroCompositionMatches,
    themeArchitectureMatches: approvedMacroCompositionMatches,
    detailContentMatches,
    concreteRegionConnectivityMatches,
    crossModalHistoricalRgbWaterShapeMatches,
    candidateStructuralIdentities:
      candidateBlueprint?.structuralIdentities ?? null,
    issues: [
      ...(skippedRecordCount > 0
        ? [{
            code: "historical_condition_guide_comparison_incomplete",
            matchedRecordId: null,
            message:
              `All chronology-eligible historical complete-map condition guides must be compared; ${skippedRecordCount} record(s) were missing or unreadable.`,
            messageZh:
              `所有时间顺序有效的历史完整地图条件引导都必须参与比较；有 ${skippedRecordCount} 条记录缺失或无法读取。`,
          }]
        : []),
      ...(connectivityComparisonIncompleteCount > 0
        ? [{
            code:
              "historical_structural_identity_comparison_incomplete",
            matchedRecordId: null,
            message:
              `All chronology-eligible conditioned complete maps must expose a concrete connectivity identity, a theme architecture identity, and an instance detail identity; ${connectivityComparisonIncompleteCount} record(s) could not be fully compared.`,
            messageZh:
              `所有按时间顺序有效且带条件的历史完整地图，都必须提供具体连接身份、主题架构身份和实例细节身份；当前有 ${connectivityComparisonIncompleteCount} 条记录无法完成结构身份比较。`,
          }]
        : []),
      ...concreteRegionConnectivityMatches.map((entry) => ({
        code: "concrete_region_connectivity_instance_reused",
        matchedRecordId: entry.recordId,
        message:
          `The candidate reuses concrete regional connectivity instance ${entry.candidateConnectivityBlueprintId} from historical complete map ${entry.recordId}.`,
      })),
      ...(crossModalHistoricalRgbComparisonIncompleteCount > 0
        ? [{
            code:
              "historical_rgb_water_shape_comparison_incomplete",
            matchedRecordId: null,
            message:
              `All historical RGB water-shape signatures required for a water-bearing condition must be readable; ${crossModalHistoricalRgbComparisonIncompleteCount} comparison(s) were incomplete.`,
          }]
        : []),
      ...crossModalHistoricalRgbWaterShapeMatches.map((entry) => ({
        code:
          "cross_modal_historical_rgb_water_shape_duplicate",
        matchedRecordId: entry.recordId,
        message:
          `The condition water skeleton is likely to render as the same position/scale-independent river template as historical RGB ${entry.recordId}.`,
        messageZh:
          `当前条件水体骨架在位置与尺度归一化后，仍可能生成与历史RGB ${entry.recordId} 相同的河道模板。`,
      })),
      ...approvedMacroCompositionMatches.map((entry) => ({
      code: "complete_map_theme_architecture_duplicate",
      matchedRecordId: entry.recordId,
      message:
        entry.transformDerivedDuplicate
          ? `The condition guide is a mirrored or 180-degree transformed macro-structure duplicate of historical complete map ${entry.recordId}.`
          : entry.strongCompositeSkeletonDuplicate
            ? `The condition guide reuses the composite terrain, water, and route skeleton of historical complete map ${entry.recordId}.`
            : entry.compositionReferenceClass ===
                "owner_rejected_composition_duplicate"
              ? `The condition guide duplicates the macro water/route organization of owner-rejected complete map ${entry.recordId}.`
              : entry.compositionReferenceClass === "owner_approved"
                ? `The condition guide duplicates the macro water/route organization of approved complete map ${entry.recordId}.`
                : `The condition guide duplicates the macro water/route organization of historical complete map ${entry.recordId} (${entry.compositionReferenceClass}).`,
      messageZh:
        entry.transformDerivedDuplicate
          ? `当前条件引导图与历史完整地图${entry.recordId}构成镜像或180度变换的宏观结构重复。`
          : entry.strongCompositeSkeletonDuplicate
            ? `当前条件引导图复用了历史完整地图${entry.recordId}的地形、水体和道路复合骨架。`
            : entry.compositionReferenceClass ===
                "owner_rejected_composition_duplicate"
              ? `当前条件引导图与项目所有者已拒绝完整地图${entry.recordId}的水体/道路宏观组织重复。`
              : entry.compositionReferenceClass === "owner_approved"
                ? `当前条件引导图与已通过完整地图${entry.recordId}的水体/道路宏观组织重复。`
                : `当前条件引导图与历史完整地图${entry.recordId}（${entry.compositionReferenceClass}）的水体/道路宏观组织重复。`,
      })), 
      ...detailContentMatches.map((entry) => ({
        code: "complete_map_detail_content_duplicate",
        matchedRecordId: entry.recordId,
        message:
          `The candidate repeats fine-grained terrain, shoreline, route, boundary, or object-footprint content from historical complete map ${entry.recordId}.`,
      })),
    ],
    evidenceBoundary: {
      historicalRgbRead: historicalRgbAuditReadReceipts.length > 0,
      historicalRgbReadByAudit: historicalRgbAuditReadReceipts.length > 0,
      historicalRgbAuditReadReceipts,
      historicalRgbReadByGenerator: false,
      historicalRgbWaterShapeSignaturesReadForAuditOnly:
        comparisons.some((entry) => entry.crossModalHistoricalRgbWaterShapeComparisons.length > 0),
      historicalRgbPixelsOrPathsForwardedToGenerator: false,
      historicalConditionGuidesReadForAuditOnly: true,
      historicalBlueprintsReadForCompatibilityAuditOnly: true,
      historicalRecordsModified: false,
      legacyGuideOnlyReferenceCanSupplyConnectivityIdentity: false,
      historicalGeometryCopied: false,
      promptModified: false,
      imageGenerationStarted: false,
      rgbCreated: false,
      gpuTrainingStarted: false,
    },
  }
}

export function persistPreRgbConditionGuideNoveltyAudit(audit) {
  const timestamp = new Date().toISOString()
  const runId =
    `ai-assisted-pre-rgb-condition-guide-novelty-${audit.sourceRecordId}-` +
    timestamp.replace(/[:.]/g, "-")
  const record = {
    ...audit,
    runId,
    createdAtUtc: timestamp,
    createdAtAsiaShanghai: formatShanghai(timestamp),
    automaticStorage: true,
  }
  const stored = writeImmutableProgramRun({
    root: AUDIT_ROOT,
    runId,
    fileName: "audit-report.json",
    record,
    latest: {
      sourceRecordId: audit.sourceRecordId,
      passed: audit.passed,
      status: audit.status,
      matchedRecordIds: audit.approvedMacroCompositionMatches.map(
        (entry) => entry.recordId,
      ).concat(
        audit.detailContentMatches.map((entry) => entry.recordId),
        audit.concreteRegionConnectivityMatches.map(
          (entry) => entry.recordId,
        ),
      ).filter((value, index, values) => values.indexOf(value) === index),
    },
  })
  const storedSha256 = sha256File(resolveProjectPath(stored.runPath))
  appendAiPainterProgramEvent({
    action: audit.passed
      ? "pre_rgb_condition_guide_novelty_passed"
      : "pre_rgb_condition_guide_macro_composition_blocked",
    runId,
    kind: audit.passed
      ? "pre_rgb_composition_gate_passed"
      : "pre_rgb_composition_gate_blocked",
    status: audit.passed ? "success" : "blocked",
    title: audit.passed
      ? "The condition guide passed the all-history pre-RGB composition gate"
      : "The condition guide was blocked before RGB because it duplicates a historical complete-map composition",
    titleZh: audit.passed
      ? "条件引导图已通过全部历史完整地图的生成前构图门禁"
      : "条件引导图因重复历史完整地图构图而在RGB生成前被阻断",
    detail: audit.passed
      ? `sourceRecordId=${audit.sourceRecordId}; compared=${audit.historicalApprovedConditionGuidesCompared}; matches=0`
      : `sourceRecordId=${audit.sourceRecordId}; matched=${audit.approvedMacroCompositionMatches.map((entry) => entry.recordId).join(",")}`,
    detailZh: audit.passed
      ? `来源槽位=${audit.sourceRecordId}；已比较=${audit.historicalApprovedConditionGuidesCompared}；重复=0`
      : `来源槽位=${audit.sourceRecordId}；命中重复=${audit.approvedMacroCompositionMatches.map((entry) => entry.recordId).join("、")}`,
    script:
      "scripts/lib/ai-assisted-pre-rgb-condition-guide-novelty.mjs",
    currentStep: "pre_rgb_condition_guide_novelty_gate",
    errorCode: audit.passed
      ? null
      : audit.issues[0]?.code ?? "complete_map_structural_novelty_failed",
    evidencePath: stored.runPath,
    evidence: [
      stored.runPath,
      audit.candidateGuidePath,
      ...audit.approvedMacroCompositionMatches.map(
        (entry) => entry.guidePath,
      ),
    ],
    finalGameMapSuccess: false,
    canEnterWorld: false,
  })
  return {
    runId,
    runPath: stored.runPath,
    sha256: storedSha256,
  }
}

async function fingerprintGuide(filePath, expectedSha256) {
  const key = path.resolve(filePath)
  const limit = 64 * 1024 * 1024
  if (fs.statSync(key).size > limit) throw new Error("Condition guide exceeds 64 MiB bound")
  const bytes = fs.readFileSync(key)
  if (bytes.length > limit) throw new Error("Condition guide exceeds 64 MiB bound")
  const digest = sha256(bytes)
  if (expectedSha256 !== undefined && expectedSha256 !== digest) {
    throw new Error("Condition guide SHA binding mismatch")
  }
  const cached = CONDITION_GUIDE_FINGERPRINT_CACHE.get(key)
  if (cached?.sha256 === digest) return cached
  const result = await computeGuideFingerprint(bytes, digest)
  CONDITION_GUIDE_FINGERPRINT_CACHE.set(key, result)
  return result
}

export async function fingerprintHistoricalRgbWater(filePath, expectedSha256, onRead = () => {}) {
  if (!/^[a-f0-9]{64}$/.test(expectedSha256 ?? "")) throw new Error("Historical RGB SHA binding missing")
  if (fs.statSync(filePath).size > 64 * 1024 * 1024) throw new Error("Historical RGB exceeds 64 MiB bound")
  const bytes = fs.readFileSync(filePath)
  if (bytes.length > 64 * 1024 * 1024) throw new Error("Historical RGB exceeds 64 MiB bound")
  const cacheKey = sha256(bytes)
  onRead({ path: path.relative(ROOT, filePath).replaceAll("\\", "/"), sha256: cacheKey,
    expectedSha256, byteLength: bytes.length, sha256MatchesRecord: cacheKey === expectedSha256 })
  if (cacheKey !== expectedSha256) throw new Error("Historical RGB SHA binding mismatch")
  // A path may be overwritten between audits. Always re-read and verify its
  // bytes; only the deterministic fingerprint is shared by content identity.
  if (HISTORICAL_RGB_WATER_FINGERPRINT_CACHE.has(cacheKey)) {
    return HISTORICAL_RGB_WATER_FINGERPRINT_CACHE.get(cacheKey)
  }
  const fingerprintPromise = fingerprintBoundHistoricalRgbWater(bytes)
  HISTORICAL_RGB_WATER_FINGERPRINT_CACHE.set(
    cacheKey,
    fingerprintPromise,
  )
  return fingerprintPromise
}

function resolveRecordImagePath(record) {
  if (!record.relativeDirectory || !record.originalImage?.path) {
    return null
  }
  return resolveProjectPath(
    path.join(record.relativeDirectory, record.originalImage.path),
  )
}

function compositionReferenceFor(record) {
  const reviewPath = record.reviews?.ownerReviewPath
  let review = null
  if (reviewPath) {
    const resolved = resolveProjectPath(reviewPath)
    if (fs.existsSync(resolved)) review = readJson(resolved)
  }
  const decision =
    review?.decision ?? record.reviews?.ownerReviewStatus ?? null
  const recordedReasonCodes = Array.isArray(review?.reasonCodes)
    ? review.reasonCodes
    : []
  const reasonCodes = effectiveOwnerRejectionReasonCodes(review)
  if (decision === "owner_approved") {
    return {
      referenceClass: "owner_approved",
      reasonCodes,
      recordedReasonCodes,
    }
  }
  if (
    decision === "owner_rejected" &&
    reasonCodes.includes("composition_duplicate")
  ) {
    return {
      referenceClass: "owner_rejected_composition_duplicate",
      reasonCodes,
      recordedReasonCodes,
    }
  }
  if (decision === "owner_rejected") {
    return {
      referenceClass: "owner_rejected",
      reasonCodes,
      recordedReasonCodes,
    }
  }
  if (
    decision === "not_reached_machine_failed" ||
    record.status === "rejected"
  ) {
    return {
      referenceClass: "machine_rejected",
      reasonCodes,
      recordedReasonCodes,
    }
  }
  if (
    decision === "pending_review" ||
    record.status === "ai_assisted_cold_start_intake"
  ) {
    return {
      referenceClass: "pending_review",
      reasonCodes,
      recordedReasonCodes,
    }
  }
  return {
    referenceClass:
      "other_historical_complete_map_condition_guide",
    reasonCodes,
    recordedReasonCodes,
  }
}

function blueprintEvidenceForRecord(record, historicalGuide) {
  const taskPackagePath =
    record.conditionBinding?.taskPackagePath ??
    record.worldBinding?.taskPackagePath
  if (!taskPackagePath) {
    return {
      blueprint: null,
      structuralIdentityComparable: false,
      evidenceClass: "historical_task_package_missing",
      auditEvidence: null,
    }
  }
  try {
    const resolvedTaskPackagePath =
      resolveProjectPath(taskPackagePath)
    const task = readJson(resolvedTaskPackagePath)
    const blueprintPath =
      task.sourceBindings?.trainingBlueprintPath
    if (!blueprintPath) {
      if (
        LEGACY_GUIDE_ONLY_RECORD_IDS.has(record.recordId) &&
        task.schemaVersion === "runtime-frame-generation-task-v1"
      ) {
        return {
          blueprint: null,
          structuralIdentityComparable: true,
          evidenceClass: "legacy_guide_only_composition_reference",
          auditEvidence: {
            recordId: record.recordId,
            evidenceClass:
              "legacy_guide_only_composition_reference",
            taskPackagePath: projectPath(resolvedTaskPackagePath),
            taskPackageSha256: sha256(
              fs.readFileSync(resolvedTaskPackagePath),
            ),
            guidePath: record.conditionBinding.guidePath,
            guideSha256: historicalGuide.sha256,
            connectivityIdentityAvailable: false,
            themeAndDetailComparisonMethod:
              "condition_guide_direct_horizontal_vertical_and_180_geometry_audit",
            historicalRgbRead: false,
            historicalRecordModified: false,
          },
        }
      }
      return {
        blueprint: null,
        structuralIdentityComparable: false,
        evidenceClass: "historical_training_blueprint_binding_missing",
        auditEvidence: null,
      }
    }
    const resolvedBlueprintPath = resolveProjectPath(blueprintPath)
    const blueprint = readJson(resolvedBlueprintPath)
    const hasCurrentStructuralIdentities = Boolean(
      blueprint.connectivityBlueprintId &&
        blueprint.structuralIdentities
          ?.themeArchitectureIdentity &&
        blueprint.structuralIdentities
          ?.instanceDetailIdentity,
    )
    if (hasCurrentStructuralIdentities) {
      return {
        blueprint,
        structuralIdentityComparable: true,
        evidenceClass: "native_structural_identity",
        auditEvidence: null,
      }
    }
    if (
      LEGACY_STRUCTURAL_IDENTITY_BLUEPRINT_SCHEMAS.has(
        blueprint.schemaVersion,
      ) &&
      blueprint.connectivityBlueprintId &&
      blueprint.geometry
    ) {
      const structuralIdentities =
        buildLegacyStructuralIdentityCompatibility(blueprint)
      return {
        blueprint: {
          ...blueprint,
          structuralIdentities,
        },
        structuralIdentityComparable: true,
        evidenceClass:
          "legacy_blueprint_structural_identity_compatibility",
        auditEvidence: {
          recordId: record.recordId,
          evidenceClass:
            "legacy_blueprint_structural_identity_compatibility",
          blueprintPath: projectPath(resolvedBlueprintPath),
          blueprintSha256: sha256(
            fs.readFileSync(resolvedBlueprintPath),
          ),
          connectivityBlueprintId:
            blueprint.connectivityBlueprintId,
          structuralIdentities,
          themeAndDetailComparisonMethod:
            "immutable_legacy_blueprint_geometry_identity_plus_condition_guide_direct_horizontal_vertical_and_180_geometry_audit",
          historicalRgbRead: false,
          historicalRecordModified: false,
        },
      }
    }
    return {
      blueprint,
      structuralIdentityComparable: false,
      evidenceClass: "historical_structural_identity_missing",
      auditEvidence: null,
    }
  } catch {
    return {
      blueprint: null,
      structuralIdentityComparable: false,
      evidenceClass: "historical_blueprint_unreadable",
      auditEvidence: null,
    }
  }
}

function buildLegacyStructuralIdentityCompatibility(blueprint) {
  const terrainRegions = blueprint.geometry?.terrainRegions ?? []
  const themePayload = {
    compatibilitySchema:
      "legacy-complete-map-structural-identity-compatibility-v1",
    connectivityBlueprintId: blueprint.connectivityBlueprintId,
    landscapeType: blueprint.landscapeType ?? null,
    hasWater: blueprint.geometry?.hasWater === true,
    terrainKinds: [...new Set(
      terrainRegions.map((entry) => entry.kind),
    )].sort(),
    terrainKindCounts: Object.fromEntries(
      [...new Set(
        terrainRegions.map((entry) => entry.kind),
      )].sort().map((kind) => [
        kind,
        terrainRegions.filter((entry) => entry.kind === kind).length,
      ]),
    ),
    terrainRegionBounds: terrainRegions
      .map((entry) => ({
        kind: entry.kind,
        bounds: normalizedPolygonBounds(
          entry.polygon,
          blueprint.canvas,
        ),
      }))
      .sort(compareCanonicalEntries),
  }
  const detailPayload = {
    compatibilitySchema:
      "legacy-complete-map-structural-identity-compatibility-v1",
    geometry: blueprint.geometry,
  }
  const themeArchitectureIdentity =
    canonicalSha256(themePayload)
  const instanceDetailIdentity =
    canonicalSha256(detailPayload)
  return {
    schemaVersion:
      "legacy-complete-map-structural-identity-compatibility-v1",
    themeArchitectureIdentity,
    instanceDetailIdentity,
    themeArchitecturePayloadSha256:
      themeArchitectureIdentity,
    instanceDetailPayloadSha256: instanceDetailIdentity,
    comparisonRequiredAgainstAllHistory: true,
    directMirrorVerticalMirrorAndRotate180Required: true,
    auditOnly: true,
    historicalRecordModified: false,
  }
}

function normalizedPolygonBounds(points, canvas = {}) {
  if (!Array.isArray(points) || points.length === 0) {
    return null
  }
  const width = Math.max(1, Number(canvas.width) || 1024)
  const height = Math.max(1, Number(canvas.height) || 768)
  const xs = points.map((point) => Number(point.x) || 0)
  const ys = points.map((point) => Number(point.y) || 0)
  return {
    minimumX: quantizedRatio(Math.min(...xs), width),
    minimumY: quantizedRatio(Math.min(...ys), height),
    maximumX: quantizedRatio(Math.max(...xs), width),
    maximumY: quantizedRatio(Math.max(...ys), height),
  }
}

function quantizedRatio(value, maximum) {
  return Number((value / maximum).toFixed(4))
}

function compareCanonicalEntries(left, right) {
  return canonicalJson(left).localeCompare(canonicalJson(right))
}

function canonicalSha256(value) {
  return crypto
    .createHash("sha256")
    .update(canonicalJson(value))
    .digest("hex")
}

function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(
      (key) =>
        `${JSON.stringify(key)}:${canonicalJson(value[key])}`,
    ).join(",")}}`
  }
  return JSON.stringify(value)
}

function effectiveOwnerRejectionReasonCodes(review) {
  const reasonCodes = new Set(
    Array.isArray(review?.reasonCodes) ? review.reasonCodes : [],
  )
  if (
    review?.decision === "owner_rejected" &&
    ownerCommentDescribesCompositionDuplicate(review)
  ) {
    reasonCodes.add("composition_duplicate")
  }
  return [...reasonCodes]
}

function readJson(value) {
  return JSON.parse(fs.readFileSync(resolveProjectPath(value), "utf8"))
}

function timestampMs(value) {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

function resolveProjectPath(value) {
  const resolved = path.resolve(ROOT, value)
  if (
    resolved !== ROOT &&
    !resolved.startsWith(`${ROOT}${path.sep}`)
  ) {
    throw new Error(`path escapes project: ${value}`)
  }
  return resolved
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex")
}

function sha256File(value) {
  return sha256(fs.readFileSync(value))
}
