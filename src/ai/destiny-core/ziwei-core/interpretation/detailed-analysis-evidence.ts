import type {
  FullZiweiChart,
  FullZiweiPalace,
  ZiweiCurrentChartEvidenceChain,
  ZiweiDetailedDynamicFlowAnalysis,
  ZiweiDetailedPalaceAnalysis,
  ZiweiPlacedStar
} from "../contracts"
import {
  BRANCH_LABELS,
  SECTOR_LABELS,
  STAR_CATEGORY_LABELS
} from "../shared/chart-labels"
import { getZiweiStarDefinition } from "../star-catalog"
import { getStarPairCombinationContentDetail } from "./content-details"
import { DETAILED_ANALYSIS_CATEGORIES, formatLabels } from "./detailed-analysis-format"

export function buildCurrentChartEvidenceChains(params: {
  chart: FullZiweiChart
  palaceAnalyses: ZiweiDetailedPalaceAnalysis[]
  dynamicFlowAnalyses: ZiweiDetailedDynamicFlowAnalysis[]
}): ZiweiCurrentChartEvidenceChain[] {
  return [
    ...params.chart.palaces.map(buildPalaceEvidenceChain),
    ...params.chart.palaces.flatMap(buildStarEvidenceChains),
    ...params.chart.palaces.flatMap(buildSamePalaceCombinationEvidenceChains),
    ...params.palaceAnalyses.flatMap(buildPalaceRelationEvidenceChains),
    ...params.dynamicFlowAnalyses.map(buildDynamicFlowEvidenceChain),
    buildPatternBoundaryEvidenceChain()
  ]
}

export function buildEvidenceSummaryLines(
  chains: ZiweiCurrentChartEvidenceChain[]
): string[] {
  const natalCount = chains.filter((chain) => chain.flowType === "natal").length
  const dynamicCount = chains.filter((chain) => chain.flowType !== "natal").length
  const palaceCount = chains.filter((chain) => {
    return chain.kind === "natal-palace"
  }).length
  const starCount = chains.filter((chain) => {
    return chain.kind === "star" || chain.kind === "transformation"
  }).length
  const transformationCount = chains.filter((chain) => {
    return chain.kind === "transformation"
  }).length
  const relationCount = chains.filter((chain) => {
    return chain.kind === "palace-relation"
  }).length
  const combinationCount = chains.filter((chain) => {
    return chain.kind === "same-palace-combination"
  }).length
  const dynamicFlowCount = chains.filter((chain) => {
    return chain.kind === "dynamic-flow"
  }).length
  const patternBoundaryCount = chains.filter((chain) => {
    return chain.kind === "pattern-boundary"
  }).length
  const dictionaryRefCount = uniqueStrings(chains.flatMap((chain) => {
    return chain.dictionaryRefs
  })).length
  const sourceRuleCount = uniqueStrings(chains.flatMap((chain) => {
    return chain.sourceRuleIds
  })).length

  return [
    `当前盘证据链共${chains.length}条，其中本命证据${natalCount}条，动态盘证据${dynamicCount}条。`,
    `宫位证据${palaceCount}条，星曜证据${starCount}条，四化证据${transformationCount}条；每一条都必须回到实际落宫，不用单星断事。`,
    `同宫组合证据${combinationCount}条，只解释当前盘真实同宫的星曜组合，不把总字典组合全部铺到当前盘。`,
    `宫位关系证据${relationCount}条，用于区分本宫、对宫、三方四正、邻宫和夹宫，不把不同关系混成同宫。`,
    `动态盘证据${dynamicFlowCount}条；大限是阶段背景，流年是年度触发，流月、流日、流时只作为短周期提醒。`,
    `格局边界证据${patternBoundaryCount}条；格局总字典只解释格局本体，当前盘只显示已命中的格局。`,
    `字典引用${dictionaryRefCount}类，规则来源${sourceRuleCount}类；解释必须保留来源线索和复核入口。`,
    "解释顺序固定为：宫位主题、星曜本体、同宫组合、对宫与三方四正、四化庙旺、动态盘层级、格局命中边界。",
    "四化解释必须标明来源天干、盘层、目标星和目标宫；四化不套庙旺落陷，只看触发方向。",
    "杂曜解释只能补充细节、气氛、触发和主题边界，不能压过主星、宫位和三方四正结构。",
    "格局结果必须由格局命中模块提供，当前证据链只承接已命中的 patternId、conditionText、matchedPalaces 和 sourceRuleIds。",
    "没有证据链的内容不得进入当前盘结论；未命中格局、未出现星曜和未触发动态层只保留在总字典。"
  ]
}

function buildPalaceEvidenceChain(
  palace: FullZiweiPalace
): ZiweiCurrentChartEvidenceChain {
  const stars = getEvidenceStars(palace)

  return {
    chainId: `current-evidence.natal-palace.${palace.branch}`,
    kind: "natal-palace",
    title: `${SECTOR_LABELS[palace.sectorName]}${BRANCH_LABELS[palace.branch]}宫位证据`,
    summary: `${SECTOR_LABELS[palace.sectorName]}宫以本宫星曜、对宫、三方四正和四化落点共同解释。`,
    flowType: "natal",
    palaceBranch: palace.branch,
    sectorName: palace.sectorName,
    starIds: stars.map((star) => star.starId),
    starLabels: stars.map((star) => star.label),
    sourceRuleIds: uniqueStrings(stars.map((star) => star.placementRuleId)),
    dictionaryRefs: [
      `palace.${palace.sectorName}`,
      ...stars.map((star) => `star.${star.starId}`)
    ],
    evidenceLines: [
      `宫位：${SECTOR_LABELS[palace.sectorName]}，地支：${BRANCH_LABELS[palace.branch]}。`,
      palace.isLifePalace ? "本宫为原盘命宫，需要作为整盘主轴证据。" : "本宫不是原盘命宫，按宫位主题进入分析。",
      palace.isBodyPalace ? "本宫同时为身宫，需要补充后天承接和行动落点。" : "本宫不是身宫，不额外承担身宫解释。",
      `本宫星曜：${formatLabels(stars.map((star) => star.label))}。`,
      `对宫地支：${BRANCH_LABELS[palace.oppositeBranch]}；三方地支：${palace.trineBranches.map((branch) => BRANCH_LABELS[branch]).join("、")}。`
    ],
    interpretationBoundary: [
      "宫位证据只说明当前宫位实际星曜和关系，不替代其它宫位结论。",
      "空宫、借宫、三方会照必须保留关系类型，不写成同宫。",
      "当前盘解释必须同时保留 sourceRuleIds 以便回查。"
    ]
  }
}

function buildStarEvidenceChains(
  palace: FullZiweiPalace
): ZiweiCurrentChartEvidenceChain[] {
  return getEvidenceStars(palace).map((star) => {
    return {
      chainId: `current-evidence.star.${palace.branch}.${star.starId}`,
      kind: star.category === "transformation" ? "transformation" : "star",
      title: `${star.label}在${SECTOR_LABELS[palace.sectorName]}${BRANCH_LABELS[palace.branch]}`,
      summary: `${star.label}属于${STAR_CATEGORY_LABELS[star.category]}，只按当前落宫和同宫关系解释。`,
      flowType: "natal",
      palaceBranch: palace.branch,
      sectorName: palace.sectorName,
      starIds: [star.starId],
      starLabels: [star.label],
      sourceRuleIds: [star.placementRuleId],
      dictionaryRefs: buildStarDictionaryRefs(star),
      evidenceLines: [
        `星曜：${star.label}，类别：${STAR_CATEGORY_LABELS[star.category]}。`,
        `落宫：${SECTOR_LABELS[palace.sectorName]}${BRANCH_LABELS[palace.branch]}。`,
        star.brightness
          ? `庙旺落陷：${star.brightness.label}；只作为该星承接强弱证据。`
          : "本星没有可用庙旺落陷资料，不硬套亮度。",
        star.targetStarId
          ? `四化目标星：${getZiweiStarDefinition(star.targetStarId)?.label ?? star.targetStarId}。`
          : "本星不是四化目标记录。",
        `同宫其它星曜：${formatLabels(getEvidenceStars(palace).filter((item) => item.starId !== star.starId).map((item) => item.label))}。`
      ],
      interpretationBoundary: [
        "单颗星不能独立推出整盘结论，必须回到宫位主题、同宫组合和三方四正。",
        "四化必须标明来源盘层和目标星，不当成星曜庙旺。",
        "杂曜与周期星只作细节或时间提示，不替代主星。"
      ]
    }
  })
}

function buildSamePalaceCombinationEvidenceChains(
  palace: FullZiweiPalace
): ZiweiCurrentChartEvidenceChain[] {
  const stars = [
    ...palace.stars.main,
    ...palace.stars.assistant,
    ...palace.stars.malefic,
    ...palace.stars.misc
  ]

  return stars.flatMap((starA, starAIndex) => {
    return stars.slice(starAIndex + 1).map((starB) => {
      const pairDetail = getStarPairCombinationContentDetail(starA.starId, starB.starId)
      const pairRef =
        pairDetail?.combinationId ?? `star-pair.${starA.starId}.${starB.starId}`

      return {
        chainId: `current-evidence.same-palace.${palace.branch}.${starA.starId}.${starB.starId}`,
        kind: "same-palace-combination",
        title: `${starA.label}${starB.label}同宫组合`,
        summary: `${starA.label}与${starB.label}同落${SECTOR_LABELS[palace.sectorName]}${BRANCH_LABELS[palace.branch]}，按同宫组合进入当前盘证据。`,
        flowType: "natal",
        palaceBranch: palace.branch,
        sectorName: palace.sectorName,
        starIds: [starA.starId, starB.starId],
        starLabels: [starA.label, starB.label],
        sourceRuleIds: uniqueStrings([starA.placementRuleId, starB.placementRuleId]),
        dictionaryRefs: [pairRef, `palace.${palace.sectorName}`],
        evidenceLines: [
          `组合：${starA.label}、${starB.label}。`,
          `关系：同宫，位置：${SECTOR_LABELS[palace.sectorName]}${BRANCH_LABELS[palace.branch]}。`,
          pairDetail
            ? `组合类别：${pairDetail.groupRole}`
            : "组合字典未补专条，按两星本体和同宫关系复核。",
          "同宫权重高于会照，但仍需看对宫、三方四正、四化和庙旺是否支援或破坏。"
        ],
        interpretationBoundary: [
          "同宫组合只能解释该宫主题，不自动扩展到整盘所有宫位。",
          "辅曜、煞曜、杂曜组合必须降权依附主星和宫位主题。",
          "若该组合参与格局，仍需格局命中模块提供 patternId 和 conditionText。"
        ]
      } satisfies ZiweiCurrentChartEvidenceChain
    })
  })
}

function buildPalaceRelationEvidenceChains(
  palace: ZiweiDetailedPalaceAnalysis
): ZiweiCurrentChartEvidenceChain[] {
  return palace.relationAnalyses
    .filter((relation) => relation.kind !== "self")
    .map((relation) => {
      return {
        chainId: `current-evidence.relation.${palace.branch}.${relation.kind}.${relation.branch}`,
        kind: "palace-relation",
        title: `${palace.sectorLabel}${palace.branchLabel}与${relation.kindLabel}${relation.sectorLabel}${relation.branchLabel}`,
        summary: `${relation.kindLabel}用于说明本宫与${relation.sectorLabel}之间的牵引、支援或压力。`,
        flowType: "natal",
        palaceBranch: palace.branch,
        sectorName: palace.sectorName,
        relationKind: relation.kind,
        starIds: [],
        starLabels: [
          ...relation.mainStarLabels,
          ...relation.assistantStarLabels,
          ...relation.pressureStarLabels,
          ...relation.transformationLabels
        ],
        sourceRuleIds: relation.sourceRuleIds,
        dictionaryRefs: [
          `palace.${palace.sectorName}`,
          `palace.${relation.sectorName}`,
          `relation.${relation.kind}`
        ],
        evidenceLines: [
          `本宫：${palace.sectorLabel}${palace.branchLabel}。`,
          `关系宫：${relation.kindLabel}${relation.sectorLabel}${relation.branchLabel}。`,
          `主星：${formatLabels(relation.mainStarLabels)}；助力：${formatLabels(relation.assistantStarLabels)}；压力：${formatLabels(relation.pressureStarLabels)}。`,
          `四化：${formatLabels(relation.transformationLabels)}。`
        ],
        interpretationBoundary: [
          "对宫、三方四正和夹宫不能写成同宫。",
          "关系宫只提供结构支援或压力，最终仍要回到本宫主题。",
          "三方四正若同时有加吉和加煞，必须进入冲突复核。"
        ]
      }
    })
}

function buildDynamicFlowEvidenceChain(
  flow: ZiweiDetailedDynamicFlowAnalysis
): ZiweiCurrentChartEvidenceChain {
  const starIds = [
    ...flow.flowingStars.map((star) => star.starId),
    ...flow.annualCycleStars.map((star) => star.starId),
    ...flow.transformations.map((transformation) => transformation.transformationStarId)
  ]
  const starLabels = [
    ...flow.flowingStars.map((star) => star.label),
    ...flow.annualCycleStars.map((star) => star.label),
    ...flow.transformations.map((transformation) => {
      return `${transformation.transformationLabel}${transformation.targetStarLabel}`
    })
  ]

  return {
    chainId: `current-evidence.dynamic-flow.${flow.type}`,
    kind: "dynamic-flow",
    title: `${flow.typeLabel}动态盘证据`,
    summary: `${flow.typeLabel}落${flow.sectorLabel}${flow.branchLabel}，只解释该动态层级的时间触发。`,
    flowType: flow.type,
    palaceBranch: flow.palace,
    sectorName: flow.sectorName,
    starIds,
    starLabels,
    sourceRuleIds: flow.sourceRuleIds,
    dictionaryRefs: [
      `dynamic-flow.${flow.type}`,
      `palace.${flow.sectorName}`,
      ...flow.transformations.map((transformation) => {
        return `transformation-target.${transformation.transformationStarId}.${transformation.targetStarId}`
      })
    ],
    evidenceLines: [
      `盘层：${flow.typeLabel}；状态：${flow.isActive ? "启用" : "未启用"}。`,
      `动态命宫：${flow.sectorLabel}${flow.branchLabel}。`,
      `流曜：${formatLabels(flow.flowingStars.map((star) => star.label))}。`,
      `年系星：${formatLabels(flow.annualCycleStars.map((star) => star.label))}。`,
      `四化：${formatLabels(flow.transformations.map((item) => `${item.transformationLabel}${item.targetStarLabel}`))}。`
    ],
    interpretationBoundary: [
      "动态盘必须继承本命和上级盘层，不反推为本命固定结构。",
      "大限为十年阶段，流年为年度触发，流月、流日、流时只作短周期提示。",
      "动态四化必须保留来源天干、目标星和盘层。"
    ]
  }
}

function buildPatternBoundaryEvidenceChain(): ZiweiCurrentChartEvidenceChain {
  return {
    chainId: "current-evidence.pattern-boundary",
    kind: "pattern-boundary",
    title: "格局命中边界",
    summary: "格局总字典只解释格局本身；当前盘只显示命中的格局，并用命中证据链解释。",
    flowType: "natal",
    starIds: [],
    starLabels: [],
    sourceRuleIds: ["project.pattern-catalog"],
    dictionaryRefs: ["pattern.dictionary", "pattern.condition", "pattern.hit-only-display"],
    evidenceLines: [
      "格局命中必须来自 patternId、conditionText、matchedPalaces 和 sourceRuleIds。",
      "未命中的格局隐藏在当前盘结果之外，只保留总字典和复核资料。",
      "格局解释要结合本命盘、宫位、星曜组合、四化、三方四正和动态层级。"
    ],
    interpretationBoundary: [
      "不把总字典中的格局说明当成当前盘命中结果。",
      "不显示未命中格局。",
      "不做人格化或行为映射。"
    ]
  }
}

function getEvidenceStars(palace: FullZiweiPalace): ZiweiPlacedStar[] {
  return DETAILED_ANALYSIS_CATEGORIES.flatMap((category) => palace.stars[category])
}

function buildStarDictionaryRefs(star: ZiweiPlacedStar): string[] {
  const refs = [`star.${star.starId}`]

  if (star.category === "transformation" && star.targetStarId) {
    refs.push(`transformation-target.${star.starId}.${star.targetStarId}`)
  }

  return refs
}

function uniqueStrings(items: string[]): string[] {
  return Array.from(new Set(items.filter(Boolean)))
}
