import type {
  FullZiweiDynamicChart,
  FullZiweiDynamicFlow,
  FullZiweiDynamicTransformation,
  ZiweiDetailedDynamicAnnualCycleStarAnalysis,
  ZiweiDetailedDynamicFlowAnalysis,
  ZiweiDetailedDynamicFlowingStarAnalysis,
  ZiweiDetailedDynamicTransformationAnalysis,
  ZiweiPlacedStar
} from "../contracts"
import {
  getDynamicStemSourceLabel,
  BRANCH_LABELS,
  DYNAMIC_FLOW_LABELS,
  SECTOR_LABELS,
  STEM_LABELS
} from "../shared/chart-labels"

export function buildDetailedDynamicFlowAnalyses(
  dynamicChart: FullZiweiDynamicChart | undefined
): ZiweiDetailedDynamicFlowAnalysis[] {
  return (dynamicChart?.flows ?? []).map(buildDetailedDynamicFlowAnalysis)
}

function buildDetailedDynamicFlowAnalysis(
  flow: FullZiweiDynamicFlow
): ZiweiDetailedDynamicFlowAnalysis {
  const transformations = flow.transformations.map(
    buildDetailedDynamicTransformationAnalysis
  )
  const flowingStars = flow.flowingStars.map(buildDetailedDynamicFlowingStarAnalysis)
  const annualCycleStars = flow.annualCycleStars.map(
    buildDetailedDynamicAnnualCycleStarAnalysis
  )
  const sourceRuleIds = Array.from(
    new Set([
      ...flow.stars.map((star) => star.placementRuleId),
      ...flow.flowingStars.map((star) => star.placementRuleId),
      ...flow.annualCycleStars.map((star) => star.placementRuleId),
      ...flow.transformations.map((item) => item.placementRuleId)
    ])
  )

  return {
    type: flow.type,
    typeLabel: DYNAMIC_FLOW_LABELS[flow.type],
    palace: flow.palace,
    branchLabel: BRANCH_LABELS[flow.palace],
    sectorName: flow.sectorName,
    sectorLabel: SECTOR_LABELS[flow.sectorName],
    stem: flow.stem,
    stemLabel: STEM_LABELS[flow.stem],
    stemSource: flow.stemSource,
    stemSourceLabel: getDynamicStemSourceLabel(flow.stemSource),
    influence: flow.influence,
    isActive: flow.isActive,
    inactiveReason: flow.inactiveReason,
    starCount:
      flow.stars.length + flow.flowingStars.length + flow.annualCycleStars.length,
    flowingStarCount: flowingStars.length,
    annualCycleStarCount: annualCycleStars.length,
    transformationCount: transformations.length,
    sourceRuleIds,
    overviewLines: buildDynamicOverviewLines(flow),
    palaceLines: buildDynamicPalaceLines(flow),
    flowingStarLines: buildDynamicFlowingStarLines(flow),
    annualCycleLines: buildDynamicAnnualCycleLines(flow),
    transformationLines: buildDynamicTransformationLines(transformations),
    reviewLines: buildDynamicReviewLines(flow, transformations),
    flowingStars,
    annualCycleStars,
    transformations
  }
}

function buildDetailedDynamicAnnualCycleStarAnalysis(
  star: ZiweiPlacedStar
): ZiweiDetailedDynamicAnnualCycleStarAnalysis {
  return {
    ...buildDetailedDynamicFlowingStarAnalysis(star),
    cycleLabel: getAnnualCycleLabel(star.placementRuleId)
  }
}

function buildDetailedDynamicFlowingStarAnalysis(
  star: ZiweiPlacedStar
): ZiweiDetailedDynamicFlowingStarAnalysis {
  return {
    starId: star.starId,
    label: star.label,
    branch: star.branch,
    branchLabel: BRANCH_LABELS[star.branch],
    sectorName: star.sectorName,
    sectorLabel: SECTOR_LABELS[star.sectorName],
    category: star.category,
    sourceRuleId: star.placementRuleId
  }
}

function buildDetailedDynamicTransformationAnalysis(
  transformation: FullZiweiDynamicTransformation
): ZiweiDetailedDynamicTransformationAnalysis {
  return {
    transformationStarId: transformation.transformationStarId,
    transformationLabel: transformation.transformationLabel,
    targetStarId: transformation.targetStarId,
    targetStarLabel: transformation.targetStarLabel,
    branch: transformation.branch,
    branchLabel: BRANCH_LABELS[transformation.branch],
    sectorName: transformation.sectorName,
    sectorLabel: SECTOR_LABELS[transformation.sectorName],
    summaryLines: [
      `${transformation.transformationLabel}作用于${transformation.targetStarLabel}，落在${BRANCH_LABELS[transformation.branch]}${SECTOR_LABELS[transformation.sectorName]}。`,
      "四化解释需回到目标星、落宫主题、原盘承接和当前动态层共同判断。"
    ],
    sourceRuleIds: [transformation.placementRuleId]
  }
}

function buildDynamicOverviewLines(flow: FullZiweiDynamicFlow): string[] {
  const activeText = flow.isActive
    ? "当前启用，可纳入本期盘面复核。"
    : `当前未启用，原因：${flow.inactiveReason ?? "未满足启用条件"}。`

  return [
    `${DYNAMIC_FLOW_LABELS[flow.type]}落${BRANCH_LABELS[flow.palace]}${SECTOR_LABELS[flow.sectorName]}，影响权重为${flow.influence.toFixed(2)}。`,
    `${DYNAMIC_FLOW_LABELS[flow.type]}流干为${STEM_LABELS[flow.stem]}，来源为${getDynamicStemSourceLabel(flow.stemSource)}。`,
    activeText
  ]
}

function buildDynamicPalaceLines(flow: FullZiweiDynamicFlow): string[] {
  const starLabels = flow.stars.map((star) => star.label)

  return [
    starLabels.length > 0
      ? `${DYNAMIC_FLOW_LABELS[flow.type]}落宫可见星曜：${starLabels.join("、")}。`
      : `${DYNAMIC_FLOW_LABELS[flow.type]}落宫当前无额外星曜。`,
    `本流落宫主题为${SECTOR_LABELS[flow.sectorName]}，需回看本命同宫、对宫和三方四正承接。`,
    `${DYNAMIC_FLOW_LABELS[flow.type]}只说明当前时间层触发，不覆盖原盘；大限看阶段，流年看年度，流月流日流时看短期应事。`
  ]
}

function buildDynamicFlowingStarLines(flow: FullZiweiDynamicFlow): string[] {
  if (flow.flowingStars.length === 0) {
    return [`${DYNAMIC_FLOW_LABELS[flow.type]}暂无额外流星落点。`]
  }

  return flow.flowingStars.map((star) => {
    return `${DYNAMIC_FLOW_LABELS[flow.type]}${star.label}落${BRANCH_LABELS[star.branch]}${SECTOR_LABELS[star.sectorName]}，用于补充该时间层的宫位触发。`
  })
}

function buildDynamicAnnualCycleLines(flow: FullZiweiDynamicFlow): string[] {
  if (flow.annualCycleStars.length === 0) {
    return [`${DYNAMIC_FLOW_LABELS[flow.type]}暂无年系十二神落点。`]
  }

  return flow.annualCycleStars.map((star) => {
    return `${DYNAMIC_FLOW_LABELS[flow.type]}${getAnnualCycleLabel(star.placementRuleId)}${star.label}落${BRANCH_LABELS[star.branch]}${SECTOR_LABELS[star.sectorName]}，用于判断岁运、事务气候和短期触发。`
  })
}

function getAnnualCycleLabel(ruleId: string): string {
  if (ruleId.includes(".boshi.")) return "博士十二神"
  if (ruleId.includes(".suiqian.")) return "岁前十二神"
  if (ruleId.includes(".jiangqian.")) return "将前十二神"
  return "年系十二神"
}

function buildDynamicTransformationLines(
  transformations: ZiweiDetailedDynamicTransformationAnalysis[]
): string[] {
  if (transformations.length === 0) {
    return ["本流未形成四化明细，动态变化以落宫和流干来源为主。"]
  }

  return transformations.flatMap((transformation) => {
    return transformation.summaryLines
  })
}

function buildDynamicReviewLines(
  flow: FullZiweiDynamicFlow,
  transformations: ZiweiDetailedDynamicTransformationAnalysis[]
): string[] {
  const huaJi = transformations.find((transformation) => {
    return transformation.transformationStarId === "ziwei.transformation.huaji"
  })
  const activeLine = flow.isActive
    ? "启用复核：本流已进入当前动态层，可与本命盘详细分析同看。"
    : "启用复核：本流暂未启用，只保留落宫、流干和四化资料，不作为当前重点。"

  return [
    activeLine,
    transformations.length > 0
      ? `四化复核：本流共有${transformations.length}条四化，需要分别看目标星和目标宫位。`
      : "四化复核：本流暂无四化目标星，后续需确认流干是否可触发。",
    huaJi
      ? `化忌复核：${huaJi.targetStarLabel}在${huaJi.branchLabel}${huaJi.sectorLabel}受化忌牵动，优先看阻滞、牵挂和修复成本。`
      : "化忌复核：本流未见化忌明细，压力重点转向煞曜、落陷和原局结构。"
  ]
}
