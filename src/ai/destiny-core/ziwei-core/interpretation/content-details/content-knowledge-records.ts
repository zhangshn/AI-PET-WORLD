// Single-record adapters; source provenance and field mapping remain in the original bodies.
import type {
  ZiweiStarDefinition
} from "../../contracts"

import type {
  ZiweiPatternContentDetailInput
} from "./content-detail-types"

import type {
  ZiweiBranchKnowledgeRecord,
  ZiweiElementGateKnowledgeRecord,
  ZiweiMainStarPalaceCombinationKnowledgeRecord,
  ZiweiNonMainStarPalaceCombinationKnowledgeRecord,
  ZiweiPalaceKnowledgeRecord,
  ZiweiPalaceThemeChainEvidenceDomainCrossReferenceKnowledgeRecord,
  ZiweiPalaceThemeChainEvidenceHitRuleKnowledgeRecord,
  ZiweiPalaceThemeChainEvidenceFieldStandardKnowledgeRecord,
  ZiweiPalaceThemeChainKnowledgeRecord,
  ZiweiPalaceThemeChainFieldParagraphReviewMatrixKnowledgeRecord,
  ZiweiPalaceThemeChainOutputParagraphTemplateKnowledgeRecord,
  ZiweiPalaceThemeChainResultThresholdKnowledgeRecord,
  ZiweiPalaceThemeChainSynthesisTemplateKnowledgeRecord,
  ZiweiPatternCombinationRelationKnowledgeRecord,
  ZiweiPeriodicStarPalaceCombinationKnowledgeRecord,
  ZiweiPatternKnowledgeRecord,
  ZiweiRelationshipStructureKnowledgeRecord,
  ZiweiStarPairCombinationKnowledgeRecord,
  ZiweiStarKnowledgeRecord,
  ZiweiStemKnowledgeRecord,
  ZiweiTheorySourceReferenceKnowledgeRecord,
  ZiweiTransformationTargetCombinationKnowledgeRecord,
  ZiweiTransformationTopicKnowledgeRecord
} from "./content-knowledge-types"

import type {
  getAllBranchContentDetails
} from "./branch-meaning-catalog"

import type {
  getAllElementGateContentDetails
} from "./element-gate-meaning-catalog"

import type {
  getAllMainStarPalaceCombinationContentDetails
} from "./main-star-palace-combination-catalog"

import type {
  getAllNonMainStarPalaceCombinationContentDetails
} from "./non-main-star-palace-combination-catalog"

import type {
  getAllPalaceContentDetails
} from "./palace-meaning-catalog"

import type {
  getAllPalaceThemeChainEvidenceHitRuleContentDetails
} from "./palace-theme-chain-evidence-hit-rule-catalog"

import type {
  getAllPalaceThemeChainEvidenceDomainCrossReferenceContentDetails
} from "./palace-theme-chain-evidence-domain-cross-reference-catalog"

import type {
  getAllPalaceThemeChainEvidenceFieldStandardContentDetails
} from "./palace-theme-chain-evidence-field-standard-catalog"

import type {
  getAllPalaceThemeChainFieldParagraphReviewMatrixContentDetails
} from "./palace-theme-chain-field-paragraph-review-matrix-catalog"

import type {
  getAllPalaceThemeChainOutputParagraphTemplateContentDetails
} from "./palace-theme-chain-output-paragraph-template-catalog"

import type {
  getAllPalaceThemeChainResultThresholdContentDetails
} from "./palace-theme-chain-result-threshold-catalog"

import type {
  getAllPalaceThemeChainContentDetails
} from "./palace-theme-chain-catalog"

import type {
  getAllPalaceThemeChainSynthesisTemplateContentDetails
} from "./palace-theme-chain-synthesis-template-catalog"

import type {
  getAllPatternCombinationRelationContentDetails
} from "./pattern-combination-relation-catalog"

import type {
  getAllPeriodicStarPalaceCombinationContentDetails
} from "./periodic-star-palace-combination-catalog"

import type {
  getAllRelationshipStructureContentDetails
} from "./relationship-structure-catalog"

import type {
  getAllStarPairCombinationContentDetails
} from "./star-pair-combination-catalog"

import type {
  getAllStemContentDetails
} from "./stem-meaning-catalog"

import type {
  getAllTheorySourceReferenceContentDetails
} from "./theory-source-reference-catalog"

import type {
  getAllTransformationTargetCombinationContentDetails
} from "./transformation-target-combination-catalog"

import type {
  getAllTransformationTopicContentDetails
} from "./transformation-topic-catalog"

import {
  buildZiweiPatternContentDictionaryDetail,
  buildZiweiStarContentDictionaryDetail
} from "./content-dictionary-builder"

import {
  facet,
  sourceReferenceTags,
  sourceReferenceIds,
  sourceReferenceFacet,
  sourceForStarCategory,
  unique,
  elementLabel
} from "./content-knowledge-record-helpers"

export function buildZiweiStarKnowledgeRecord(
  star: ZiweiStarDefinition
): ZiweiStarKnowledgeRecord {
  const detail = buildZiweiStarContentDictionaryDetail(star)

  return {
    id: `star-knowledge.${star.starId}`,
    entity: {
      kind: "star",
      id: star.starId,
      label: star.label
    },
    starCategory: star.category,
    sourceIds: [
      "ziwei-star-catalog",
      "ziwei-content-dictionary",
      sourceForStarCategory(star.category)
    ],
    copyrightPolicy: "original-content",
    confidence: detail.source === "manual" ? "high" : "medium",
    reviewStatus: detail.source === "manual" ? "ready" : "needs-human-review",
    analysisTags: unique([
      `star:${star.starId}`,
      `category:${star.category}`,
      ...detail.coreThemes.map((theme) => `theme:${theme}`),
      ...detail.reusableScenes.map((scene) => `scene:${scene}`),
      ...detail.sourceReferences.map((source) => `sourceReference:${source.sourceId}`)
    ]),
    facets: [
      facet("identity", "身份定位", detail.identity, [star.label, star.category]),
      facet("symbol", "通用象义", detail.symbolicMeanings, detail.coreThemes),
      facet("palace", "入宫用法", detail.palaceUsage, ["入宫", "宫位"]),
      facet("brightness", "庙旺用法", detail.brightnessUsage, ["庙旺", "落陷"]),
      facet("combination", "组合用法", detail.combinationUsage, ["同宫", "三方四正"]),
      facet("reading", "读盘步骤", detail.interpretationSteps, ["读盘", "步骤"]),
      facet("risk", "注意事项", detail.cautions, ["误区", "风险"]),
      facet("sourceReferences", "理论来源", detail.sourceReferences.map((source) => `${source.sourceId}: ${source.usage}`), ["sourceReferences", "理论来源"])
    ],
    storageBuckets: [
      "star.dictionary",
      `star.category.${star.category}`,
      "analysis.feature-source",
      "search.index"
    ],
    applicableScopes: detail.reusableScenes,
    relatedEntityIds: unique([
      ...(star.aliases ?? []),
      ...detail.aliases,
      ...detail.sourceReferences.map((source) => source.sourceId)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiPatternKnowledgeRecord(
  input: ZiweiPatternContentDetailInput
): ZiweiPatternKnowledgeRecord {
  const detail = buildZiweiPatternContentDictionaryDetail(input)

  return {
    id: `pattern-knowledge.${detail.patternId}`,
    entity: {
      kind: "pattern",
      id: detail.patternId,
      label: detail.label
    },
    patternCategory: detail.category,
    sourceIds: [
      "ziwei-pattern-catalog",
      "ziwei-content-dictionary",
      "derived-analysis-index"
    ],
    copyrightPolicy: "original-content",
    confidence: "medium",
    reviewStatus: "ready",
    analysisTags: unique([
      `pattern:${detail.patternId}`,
      `category:${detail.category}`,
      `tone:${detail.tone}`,
      ...detail.coreThemes.map((theme) => `theme:${theme}`),
      ...detail.reusableScenes.map((scene) => `scene:${scene}`),
      ...detail.sourceReferences.map((source) => `sourceReference:${source.sourceId}`)
    ]),
    facets: [
      facet("identity", "格局身份", detail.identity, [detail.label, detail.category]),
      facet("formation", "成格逻辑", detail.formationLogic, ["成格", "条件"]),
      facet("evidence", "证据清单", detail.evidenceChecklist, ["证据", "复核"]),
      facet("strength", "强化清单", detail.strengthChecklist, ["加吉", "强化"]),
      facet("breakage", "破格清单", detail.breakageChecklist, ["破格", "风险"]),
      facet("reading", "读盘步骤", detail.interpretationSteps, ["读盘", "步骤"]),
      facet("caution", "注意事项", detail.cautions, ["版权", "复核"]),
      facet("sourceReferences", "理论来源", detail.sourceReferences.map((source) => `${source.sourceId}: ${source.usage}`), ["sourceReferences", "理论来源"])
    ],
    storageBuckets: [
      "pattern.dictionary",
      `pattern.category.${detail.category}`,
      "analysis.feature-source",
      "search.index"
    ],
    applicableScopes: detail.reusableScenes,
    relatedEntityIds: unique([
      input.id,
      ...detail.sourceReferences.map((source) => source.sourceId)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiBranchKnowledgeRecord(
  detail: ReturnType<typeof getAllBranchContentDetails>[number]
): ZiweiBranchKnowledgeRecord {
  return {
    id: `branch-knowledge.${detail.branch}`,
    entity: {
      kind: "branch",
      id: detail.branch,
      label: detail.label
    },
    branchGroups: detail.groupIds,
    sourceIds: ["ziwei-branch-dictionary", "structured-term-index"],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `branch:${detail.branch}`,
      `element:${detail.element}`,
      `yinYang:${detail.yinYang}`,
      ...detail.groupIds.map((groupId) => `branchGroup:${groupId}`),
      ...detail.symbolicMeanings.map((meaning) => `branchMeaning:${meaning}`),
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "地支身份", [`${detail.label}，${detail.direction}，${detail.season}`], [detail.label, detail.branch]),
      facet("group", "所属分组", detail.groupIds, detail.groupIds),
      facet("symbol", "空间象义", detail.symbolicMeanings, detail.symbolicMeanings),
      facet("palace", "入宫用法", detail.palaceUsage, ["地支", "宫位"]),
      facet("star", "星曜互动", detail.starInteraction, ["星曜", "地支"]),
      facet("dynamic", "动态用法", detail.dynamicUsage, ["动态盘", "流年"]),
      facet("relation", "关系结构", detail.relationshipUsage, ["三合", "冲照"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["branch.dictionary", "palace.space", "search.index"],
    applicableScopes: ["地支解释", "宫位空间", "动态盘", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      ...detail.groupIds,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiStemKnowledgeRecord(
  detail: ReturnType<typeof getAllStemContentDetails>[number]
): ZiweiStemKnowledgeRecord {
  return {
    id: `stem-knowledge.${detail.stem}`,
    entity: {
      kind: "stem",
      id: detail.stem,
      label: detail.label
    },
    pairGroup: detail.pairGroup,
    sourceIds: ["ziwei-stem-dictionary", "structured-term-index"],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `stem:${detail.stem}`,
      `element:${detail.element}`,
      `yinYang:${detail.yinYang}`,
      `stemPair:${detail.pairGroup}`,
      ...detail.symbolicMeanings.map((meaning) => `stemMeaning:${meaning}`),
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "天干身份", [`${detail.label}，${detail.pairGroup}，${detail.yinYang === "yang" ? "阳" : "阴"}${elementLabel(detail.element)}`], [detail.label, detail.stem, detail.pairGroup]),
      facet("symbol", "天干象义", detail.symbolicMeanings, detail.symbolicMeanings),
      facet("transformation", "四化语境", detail.transformationUsage, ["四化", "流干"]),
      facet("palaceStem", "宫干用法", detail.palaceStemUsage, ["宫干", "十二宫"]),
      facet("dynamic", "动态流干", detail.dynamicUsage, ["大限", "流年", "流月", "流日", "流时"]),
      facet("combination", "组合边界", detail.combinationUsage, ["五行", "组合"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["stem.dictionary", "search.index", "analysis.feature-source"],
    applicableScopes: ["天干解释", "四化语境", "宫干解释", "动态盘", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      detail.pairGroup,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiElementGateKnowledgeRecord(
  detail: ReturnType<typeof getAllElementGateContentDetails>[number]
): ZiweiElementGateKnowledgeRecord {
  return {
    id: `element-gate-knowledge.${detail.gate}`,
    entity: {
      kind: "element-gate",
      id: detail.gate,
      label: detail.label
    },
    baseNumber: detail.baseNumber,
    sourceIds: ["ziwei-element-gate-dictionary", "structured-term-index"],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `elementGate:${detail.gate}`,
      `element:${detail.element}`,
      `baseNumber:${detail.baseNumber}`,
      ...detail.symbolicMeanings.map((meaning) => `gateMeaning:${meaning}`),
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "五行局身份", [`${detail.label}，局数 ${detail.baseNumber}，五行属${elementLabel(detail.element)}`], [detail.label, detail.gate]),
      facet("symbol", "局数象义", detail.symbolicMeanings, detail.symbolicMeanings),
      facet("ziweiPlacement", "紫微起例边界", detail.ziweiPlacementUsage, ["紫微起例", "局数"]),
      facet("daYun", "大限节律", detail.daYunUsage, ["大限", "起龄"]),
      facet("star", "星曜互动", detail.starInteraction, ["星曜", "五行局"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["element-gate.dictionary", "chart.foundation", "search.index"],
    applicableScopes: ["五行局解释", "紫微起例边界", "大限节律", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      `base:${detail.baseNumber}`,
      `element:${detail.element}`,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiPalaceKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceContentDetails>[number]
): ZiweiPalaceKnowledgeRecord {
  return {
    id: `palace-knowledge.${detail.sectorName}`,
    entity: {
      kind: "palace",
      id: detail.sectorName,
      label: detail.label
    },
    corePosition: detail.corePosition,
    sourceIds: ["ziwei-palace-dictionary", "structured-term-index"],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palace:${detail.sectorName}`,
      `palaceLabel:${detail.label}`,
      `palaceCore:${detail.corePosition}`,
      ...detail.reportUsage.map((usage) => `palaceUsage:${usage}`),
      ...detail.sourceReferences.map((source) => `sourceReference:${source.sourceId}`)
    ]),
    facets: [
      facet("identity", "宫位身份", [`${detail.label}，${detail.corePosition}`], [detail.label, detail.sectorName]),
      facet("question", "核心问题", detail.primaryQuestions, ["核心问题", "观察重点"]),
      facet("star", "星曜入宫", detail.starReadingUsage, ["星曜入宫", "宫位语境"]),
      facet("relation", "宫位关系", detail.relationUsage, ["对宫", "三方四正"]),
      facet("dynamic", "动态用法", detail.dynamicUsage, ["大限", "流年", "流月", "流日", "流时"]),
      facet("caution", "误读边界", detail.commonMisreads, ["误读", "边界"]),
      facet("sourceReferences", "理论来源", detail.sourceReferences.map((source) => `${source.sourceId}: ${source.usage}`), ["sourceReferences", "理论来源"])
    ],
    storageBuckets: ["palace.dictionary", "palace.relation", "search.index"],
    applicableScopes: ["宫位解释", "星曜入宫", "动态盘", "详细分析", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      ...detail.aliases,
      ...detail.sourceReferences.map((source) => source.sourceId)
    ]),
    cautionFlags: detail.commonMisreads
  }
}

export function buildZiweiMainStarPalaceCombinationKnowledgeRecord(
  detail: ReturnType<typeof getAllMainStarPalaceCombinationContentDetails>[number]
): ZiweiMainStarPalaceCombinationKnowledgeRecord {
  return {
    id: `main-star-palace-combination-knowledge.${detail.combinationId}`,
    entity: {
      kind: "combination",
      id: detail.combinationId,
      label: `${detail.starLabel}入${detail.palaceLabel}`
    },
    starId: detail.starId,
    sectorName: detail.sectorName,
    sourceIds: [
      "ziwei-main-star-palace-combination-dictionary",
      "ziwei-star-catalog",
      "ziwei-palace-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `combination:${detail.combinationId}`,
      `star:${detail.starId}`,
      `palace:${detail.sectorName}`,
      `starLabel:${detail.starLabel}`,
      `palaceLabel:${detail.palaceLabel}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "组合身份", [detail.coreReading], [detail.starLabel, detail.palaceLabel]),
      facet("focus", "分析重点", detail.analysisFocus, ["分析重点", "入宫"]),
      facet("favorable", "有利信号", detail.favorableSignals, ["有利", "加吉"]),
      facet("risk", "风险信号", detail.riskSignals, ["风险", "煞忌"]),
      facet("relation", "关系复核", detail.relationUsage, ["对宫", "三方四正"]),
      facet("dynamic", "动态用法", detail.dynamicUsage, ["大限", "流年", "流月", "流日", "流时"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["star-palace-combination.dictionary", "star.palace", "search.index"],
    applicableScopes: ["星曜入宫解释", "详细分析", "动态盘", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      detail.starId,
      detail.sectorName,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiNonMainStarPalaceCombinationKnowledgeRecord(
  detail: ReturnType<typeof getAllNonMainStarPalaceCombinationContentDetails>[number]
): ZiweiNonMainStarPalaceCombinationKnowledgeRecord {
  return {
    id: `non-main-star-palace-combination-knowledge.${detail.combinationId}`,
    entity: {
      kind: "non-main-combination",
      id: detail.combinationId,
      label: `${detail.starLabel}入${detail.palaceLabel}`
    },
    starId: detail.starId,
    sectorName: detail.sectorName,
    starCategory: detail.category,
    sourceIds: [
      "ziwei-non-main-star-palace-combination-dictionary",
      "ziwei-star-catalog",
      "ziwei-palace-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `nonMainCombination:${detail.combinationId}`,
      `star:${detail.starId}`,
      `starCategory:${detail.category}`,
      `palace:${detail.sectorName}`,
      `starLabel:${detail.starLabel}`,
      `palaceLabel:${detail.palaceLabel}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "组合身份", [detail.coreReading, detail.categoryRole], [detail.starLabel, detail.palaceLabel, detail.category]),
      facet("focus", "分析重点", detail.analysisFocus, ["分析重点", "入宫"]),
      facet("supportive", "助力信号", detail.supportiveSignals, ["助力", "补强"]),
      facet("pressure", "压力信号", detail.pressureSignals, ["压力", "风险"]),
      facet("relation", "关系复核", detail.relationUsage, ["同宫", "对宫", "三方四正"]),
      facet("dynamic", "动态用法", detail.dynamicUsage, ["大限", "流年", "流月", "流日", "流时"]),
      facet("evidence", "证据字段", detail.evidenceFields, ["sourceRuleId", "证据"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["non-main-star-palace-combination.dictionary", "star.palace", "search.index"],
    applicableScopes: ["辅曜入宫解释", "煞曜入宫解释", "杂曜入宫解释", "详细分析", "动态盘", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      detail.starId,
      detail.sectorName,
      detail.category,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiPeriodicStarPalaceCombinationKnowledgeRecord(
  detail: ReturnType<typeof getAllPeriodicStarPalaceCombinationContentDetails>[number]
): ZiweiPeriodicStarPalaceCombinationKnowledgeRecord {
  return {
    id: `periodic-star-palace-combination-knowledge.${detail.combinationId}`,
    entity: {
      kind: "periodic-combination",
      id: detail.combinationId,
      label: `${detail.starLabel}入${detail.palaceLabel}`
    },
    starId: detail.starId,
    sectorName: detail.sectorName,
    periodicGroup: detail.group,
    sourceIds: [
      "ziwei-periodic-star-palace-combination-dictionary",
      "ziwei-star-catalog",
      "ziwei-palace-dictionary",
      "ziwei-dynamic-flow-rules"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `periodicCombination:${detail.combinationId}`,
      `periodicGroup:${detail.group}`,
      `star:${detail.starId}`,
      `palace:${detail.sectorName}`,
      `starLabel:${detail.starLabel}`,
      `palaceLabel:${detail.palaceLabel}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "组合身份", [detail.coreReading, detail.groupRole], [detail.starLabel, detail.palaceLabel, detail.group]),
      facet("timing", "时间层级", detail.timingUsage, ["盘层", "周期", "动态"]),
      facet("focus", "分析重点", detail.analysisFocus, ["分析重点", "入宫"]),
      facet("supportive", "助力信号", detail.supportiveSignals, ["助力", "缓冲"]),
      facet("pressure", "压力信号", detail.pressureSignals, ["压力", "风险"]),
      facet("relation", "关系复核", detail.relationUsage, ["同宫", "对宫", "三方四正"]),
      facet("dynamic", "动态用法", detail.dynamicUsage, ["大限", "流年", "流月", "流日", "流时"]),
      facet("evidence", "证据字段", detail.evidenceFields, ["sourceRuleId", "flowType", "证据"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["periodic-star-palace-combination.dictionary", "dynamic-flow.dictionary", "search.index"],
    applicableScopes: ["周期流系入宫解释", "动态盘", "详细分析", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      detail.starId,
      detail.sectorName,
      detail.group,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiStarPairCombinationKnowledgeRecord(
  detail: ReturnType<typeof getAllStarPairCombinationContentDetails>[number]
): ZiweiStarPairCombinationKnowledgeRecord {
  return {
    id: `star-pair-combination-knowledge.${detail.combinationId}`,
    entity: {
      kind: "star-pair-combination",
      id: detail.combinationId,
      label: `${detail.starALabel}${detail.starBLabel}组合`
    },
    starAId: detail.starAId,
    starBId: detail.starBId,
    combinationGroup: detail.group,
    sourceIds: [
      "ziwei-star-pair-combination-dictionary",
      "ziwei-star-catalog",
      "ziwei-content-dictionary",
      "ziwei-relationship-structure-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `starPairCombination:${detail.combinationId}`,
      `starPairGroup:${detail.group}`,
      `star:${detail.starAId}`,
      `star:${detail.starBId}`,
      `starCategory:${detail.starACategory}`,
      `starCategory:${detail.starBCategory}`,
      `starLabel:${detail.starALabel}`,
      `starLabel:${detail.starBLabel}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "组合身份", [detail.coreReading, detail.groupRole, detail.interactionMode], [detail.starALabel, detail.starBLabel, detail.group]),
      facet("reading", "读盘顺序", detail.readingOrder, ["读盘", "同宫", "会照", "夹宫"]),
      facet("supportive", "助力信号", detail.supportiveSignals, ["助力", "加吉", "补强"]),
      facet("pressure", "压力信号", detail.pressureSignals, ["压力", "加煞", "破格"]),
      facet("relation", "宫位关系", detail.palaceRelationUsage, ["同宫", "对宫", "三方四正", "夹宫"]),
      facet("dynamic", "动态用法", detail.dynamicUsage, ["本命", "大限", "流年", "流月", "流日", "流时"]),
      facet("evidence", "证据字段", detail.evidenceFields, ["sourceRuleId", "flowType", "证据"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["star-pair-combination.dictionary", "star.combination", "search.index"],
    applicableScopes: ["星曜组合解释", "星曜字典", "格局复核", "详细分析", "动态盘", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      detail.starAId,
      detail.starBId,
      detail.group,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiPatternCombinationRelationKnowledgeRecord(
  detail: ReturnType<typeof getAllPatternCombinationRelationContentDetails>[number]
): ZiweiPatternCombinationRelationKnowledgeRecord {
  return {
    id: `pattern-combination-relation-knowledge.${detail.relationId}`,
    entity: {
      kind: "pattern-combination-relation",
      id: detail.relationId,
      label: `${detail.starPairGroup} 与 ${detail.patternCategoryLabel}`
    },
    starPairGroup: detail.starPairGroup,
    patternCategory: detail.patternCategory,
    relationRole: detail.role,
    sourceIds: [
      "ziwei-pattern-combination-relation-dictionary",
      "ziwei-star-pair-combination-dictionary",
      "ziwei-pattern-catalog"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `patternCombinationRelation:${detail.relationId}`,
      `starPairGroup:${detail.starPairGroup}`,
      `patternCategory:${detail.patternCategory}`,
      `relationRole:${detail.role}`,
      `patternCategoryLabel:${detail.patternCategoryLabel}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "关系身份", [detail.coreReading], [detail.starPairGroup, detail.patternCategory, detail.role]),
      facet("formation", "成格用法", detail.formationUsage, ["成格", "证据"]),
      facet("enhancement", "加吉增强", detail.enhancementUsage, ["加吉", "增强"]),
      facet("breakage", "加煞破格", detail.breakageUsage, ["加煞", "破格"]),
      facet("weak-bearing", "弱承接", detail.weakBearingUsage, ["弱承接", "复核"]),
      facet("evidence", "证据字段", detail.evidenceFields, ["sourceRuleId", "patternId", "证据"]),
      facet("review", "复核问题", detail.reviewQuestions, ["人工复核", "边界"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["pattern-combination-relation.dictionary", "pattern.dictionary", "star.combination", "search.index"],
    applicableScopes: ["格局复核", "星曜组合解释", "详细分析", "动态盘", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      detail.starPairGroup,
      detail.patternCategory,
      detail.role,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiRelationshipStructureKnowledgeRecord(
  detail: ReturnType<typeof getAllRelationshipStructureContentDetails>[number]
): ZiweiRelationshipStructureKnowledgeRecord {
  return {
    id: `relationship-structure-knowledge.${detail.relationId}`,
    entity: {
      kind: "relationship",
      id: detail.relationId,
      label: detail.label
    },
    relationScope: detail.scope,
    sourceIds: ["ziwei-relationship-structure-dictionary", "structured-term-index"],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `relationship:${detail.relationId}`,
      `relationshipLabel:${detail.label}`,
      ...detail.aliases.map((alias) => `alias:${alias}`),
      ...detail.patternUsage.map((usage) => `patternUsage:${usage}`),
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "关系身份", [detail.nature, `适用范围：${detail.scope}`], [detail.label, detail.relationId]),
      facet("boundary", "算法边界", detail.calculationBoundary, ["算法边界", "不重复排盘"]),
      facet("evidence", "证据用法", detail.evidenceUsage, ["证据", "复核"]),
      facet("star", "星曜用法", detail.starUsage, ["星曜", "四化", "煞曜", "辅曜"]),
      facet("palace", "宫位用法", detail.palaceUsage, ["宫位", "宫位关系"]),
      facet("dynamic", "动态盘用法", detail.dynamicUsage, ["大限", "流年", "流月", "流日", "流时"]),
      facet("pattern", "格局用法", detail.patternUsage, ["格局", "破格", "成格"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["relationship.dictionary", "palace.relation", "search.index"],
    applicableScopes: ["关系结构解释", "三方四正", "动态盘", "格局复核", "详细分析", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      ...detail.aliases,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiPalaceThemeChainKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceThemeChainContentDetails>[number]
): ZiweiPalaceThemeChainKnowledgeRecord {
  return {
    id: `palace-theme-chain-knowledge.${detail.chainId}`,
    entity: {
      kind: "palace-theme-chain",
      id: detail.chainId,
      label: detail.label
    },
    chainCategory: detail.category,
    primaryPalace: detail.primaryPalace,
    palaceSequence: detail.palaceSequence,
    sourceIds: [
      "ziwei-palace-theme-chain-dictionary",
      "ziwei-palace-dictionary",
      "ziwei-relationship-structure-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palaceThemeChain:${detail.chainId}`,
      `chainCategory:${detail.category}`,
      `primaryPalace:${detail.primaryPalace}`,
      ...detail.palaceSequence.map((sectorName) => `chainPalace:${sectorName}`),
      ...detail.sourceReferences.map((source) => `sourceReference:${source.sourceId}`)
    ]),
    facets: [
      facet("identity", "主题链身份", [detail.coreQuestion, detail.chainReading], [detail.label, detail.chainId]),
      facet("palace", "宫位角色", detail.palaceRoles, ["主宫", "辅助宫", "宫位链"]),
      facet("star", "星曜读取", detail.starUsage, ["主星", "辅曜", "煞曜", "杂曜"]),
      facet("transformation", "四化读取", detail.transformationUsage, ["化禄", "化权", "化科", "化忌"]),
      facet("dynamic", "动态盘读取", detail.dynamicUsage, ["本命", "大限", "流年", "流月", "流日", "流时"]),
      facet("evidence", "证据字段", detail.evidenceFields, ["sourceRuleId", "证据", "盘层"]),
      facet("review", "复核问题", detail.reviewQuestions, ["人工复核", "主题复核"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      facet("sourceReferences", "理论来源", detail.sourceReferences.map((source) => `${source.sourceId}: ${source.usage}`), ["sourceReferences", "理论来源"])
    ],
    storageBuckets: [
      "palace-theme-chain.dictionary",
      "palace.relation",
      "search.index"
    ],
    applicableScopes: [
      "主题链解释",
      "宫位综合复核",
      "动态盘",
      "详细分析",
      "资料检索",
      "人工校盘"
    ],
    relatedEntityIds: unique([
      detail.primaryPalace,
      ...detail.supportingPalaces,
      detail.category,
      ...detail.sourceReferences.map((source) => source.sourceId)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiPalaceThemeChainSynthesisTemplateKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceThemeChainSynthesisTemplateContentDetails>[number]
): ZiweiPalaceThemeChainSynthesisTemplateKnowledgeRecord {
  return {
    id: `palace-theme-template-knowledge.${detail.templateId}`,
    entity: {
      kind: "palace-theme-template",
      id: detail.templateId,
      label: detail.label
    },
    chainId: detail.chainId,
    templateCategory: detail.category,
    primaryPalace: detail.primaryPalace,
    sourceIds: [
      "ziwei-palace-theme-synthesis-template-dictionary",
      "ziwei-palace-theme-chain-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palaceThemeTemplate:${detail.templateId}`,
      `palaceThemeChain:${detail.chainId}`,
      `templateCategory:${detail.category}`,
      `primaryPalace:${detail.primaryPalace}`,
      ...detail.palaceSequence.map((sectorName) => `templatePalace:${sectorName}`),
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "模板身份", [detail.summaryTemplate], [detail.label, detail.templateId, detail.chainId]),
      facet("output", "输出结构", detail.outputStructure, ["总论", "证据", "动态盘", "边界"]),
      facet("evidence", "证据顺序", detail.evidenceOrder, ["主宫", "辅助宫", "对宫", "三方四正"]),
      facet("strength", "强承接规则", detail.strengthRules, ["强承接", "补强"]),
      facet("breakage", "破格与受压", detail.breakageRules, ["破格", "受压", "煞忌"]),
      facet("repair", "修复与补救", detail.repairRules, ["补救", "化科", "辅曜"]),
      facet("dynamic", "动态盘层级", detail.dynamicLayerRules, ["本命", "大限", "流年", "流月", "流日", "流时"]),
      facet("hidden", "隐藏未命中", detail.hiddenResultRules, ["隐藏未命中", "只显示命中"]),
      facet("source", "来源字段", detail.sourceFields, ["sourceRuleId", "证据字段"]),
      facet("caution", "风险边界", detail.riskBoundaries, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: [
      "palace-theme-template.dictionary",
      "palace-theme-chain.dictionary",
      "search.index"
    ],
    applicableScopes: [
      "主题链综合解释",
      "详细分析",
      "动态盘",
      "资料检索",
      "人工校盘"
    ],
    relatedEntityIds: unique([
      detail.chainId,
      detail.primaryPalace,
      ...detail.palaceSequence,
      detail.category,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.riskBoundaries
  }
}

export function buildZiweiPalaceThemeChainEvidenceHitRuleKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceThemeChainEvidenceHitRuleContentDetails>[number]
): ZiweiPalaceThemeChainEvidenceHitRuleKnowledgeRecord {
  return {
    id: `palace-theme-hit-rule-knowledge.${detail.ruleId}`,
    entity: {
      kind: "palace-theme-hit-rule",
      id: detail.ruleId,
      label: detail.label
    },
    chainId: detail.chainId,
    templateId: detail.templateId,
    ruleCategory: detail.category,
    primaryPalace: detail.primaryPalace,
    sourceIds: [
      "ziwei-palace-theme-hit-rule-dictionary",
      "ziwei-palace-theme-synthesis-template-dictionary",
      "ziwei-palace-theme-chain-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palaceThemeHitRule:${detail.ruleId}`,
      `palaceThemeTemplate:${detail.templateId}`,
      `palaceThemeChain:${detail.chainId}`,
      `ruleCategory:${detail.category}`,
      `primaryPalace:${detail.primaryPalace}`,
      ...detail.palaceSequence.map((sectorName) => `hitRulePalace:${sectorName}`),
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "命中规则身份", [`${detail.label}，主宫 ${detail.primaryPalace}`], [detail.ruleId, detail.chainId, detail.templateId]),
      facet("required", "必要证据", detail.requiredEvidence, ["必要证据", "sourceRuleId"]),
      facet("strong", "强命中", detail.strongHitRules, ["强命中", "强承接"]),
      facet("weak", "弱命中", detail.weakHitRules, ["弱命中", "弱承接"]),
      facet("breakage", "破格命中", detail.breakageHitRules, ["破格", "煞忌", "受压"]),
      facet("repair", "修复命中", detail.repairHitRules, ["修复", "补强"]),
      facet("hidden", "隐藏条件", detail.hiddenWhen, ["隐藏未命中", "只显示命中"]),
      facet("dynamic", "动态盘层级", detail.dynamicLayerHitRules, ["本命", "大限", "流年", "流月", "流日", "流时"]),
      facet("score", "评分备注", detail.scoringNotes, ["强弱", "降权"]),
      facet("source", "来源字段", detail.sourceFields, ["sourceRuleId", "证据字段"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: [
      "palace-theme-hit-rule.dictionary",
      "palace-theme-template.dictionary",
      "search.index"
    ],
    applicableScopes: [
      "主题链命中复核",
      "详细分析",
      "动态盘",
      "资料检索",
      "人工校盘"
    ],
    relatedEntityIds: unique([
      detail.ruleId,
      detail.chainId,
      detail.templateId,
      detail.primaryPalace,
      ...detail.palaceSequence,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.hiddenWhen
  }
}

export function buildZiweiPalaceThemeChainResultThresholdKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceThemeChainResultThresholdContentDetails>[number]
): ZiweiPalaceThemeChainResultThresholdKnowledgeRecord {
  return {
    id: `palace-theme-result-threshold-knowledge.${detail.thresholdId}`,
    entity: {
      kind: "palace-theme-result-threshold",
      id: detail.thresholdId,
      label: detail.label
    },
    chainId: detail.chainId,
    ruleId: detail.ruleId,
    templateId: detail.templateId,
    thresholdCategory: detail.category,
    primaryPalace: detail.primaryPalace,
    sourceIds: [
      "ziwei-palace-theme-result-threshold-dictionary",
      "ziwei-palace-theme-hit-rule-dictionary",
      "ziwei-palace-theme-synthesis-template-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palaceThemeResultThreshold:${detail.thresholdId}`,
      `palaceThemeHitRule:${detail.ruleId}`,
      `palaceThemeTemplate:${detail.templateId}`,
      `palaceThemeChain:${detail.chainId}`,
      `thresholdCategory:${detail.category}`,
      `primaryPalace:${detail.primaryPalace}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "展示门槛身份", [`${detail.label}，主宫 ${detail.primaryPalace}`], [detail.thresholdId, detail.ruleId, detail.chainId, detail.templateId]),
      facet("tier", "结果层级", detail.displayTiers, ["strong", "weak", "breakage", "repair", "hidden"]),
      facet("visibility", "展示阈值", detail.visibilityThresholds, ["展示阈值", "隐藏条件"]),
      facet("ranking", "排序规则", detail.rankingRules, ["排序", "优先级"]),
      facet("section", "段落输出", detail.sectionOutputRules, ["段落", "输出"]),
      facet("merge", "证据合并", detail.evidenceMergeRules, ["证据合并", "sourceRuleId"]),
      facet("layer", "盘层继承", detail.layerInheritanceRules, ["本命", "大限", "流年", "流月", "流日", "流时"]),
      facet("suppression", "隐藏抑制", detail.suppressionRules, ["隐藏", "抑制"]),
      facet("review", "复核升级", detail.reviewEscalationRules, ["人工复核", "高风险"]),
      facet("source", "来源字段", detail.sourceFields, ["sourceRuleId", "displayTier"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: [
      "palace-theme-result-threshold.dictionary",
      "palace-theme-hit-rule.dictionary",
      "search.index"
    ],
    applicableScopes: [
      "主题链结果展示",
      "详细分析",
      "动态盘",
      "资料检索",
      "人工校盘"
    ],
    relatedEntityIds: unique([
      detail.thresholdId,
      detail.ruleId,
      detail.chainId,
      detail.templateId,
      detail.primaryPalace,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.suppressionRules
  }
}

export function buildZiweiPalaceThemeChainOutputParagraphTemplateKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceThemeChainOutputParagraphTemplateContentDetails>[number]
): ZiweiPalaceThemeChainOutputParagraphTemplateKnowledgeRecord {
  return {
    id: `palace-theme-output-paragraph-knowledge.${detail.paragraphTemplateId}`,
    entity: {
      kind: "palace-theme-paragraph-template",
      id: detail.paragraphTemplateId,
      label: detail.label
    },
    chainId: detail.chainId,
    thresholdId: detail.thresholdId,
    ruleId: detail.ruleId,
    templateId: detail.templateId,
    paragraphCategory: detail.category,
    primaryPalace: detail.primaryPalace,
    sourceIds: [
      "ziwei-palace-theme-output-paragraph-template-dictionary",
      "ziwei-palace-theme-result-threshold-dictionary",
      "ziwei-palace-theme-hit-rule-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palaceThemeOutputParagraph:${detail.paragraphTemplateId}`,
      `palaceThemeResultThreshold:${detail.thresholdId}`,
      `palaceThemeHitRule:${detail.ruleId}`,
      `palaceThemeChain:${detail.chainId}`,
      `paragraphCategory:${detail.category}`,
      `primaryPalace:${detail.primaryPalace}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "段落模板身份", [`${detail.label}，主宫 ${detail.primaryPalace}`], [detail.paragraphTemplateId, detail.thresholdId, detail.ruleId, detail.chainId]),
      facet("type", "段落类型", detail.paragraphTypes, ["summary", "evidence", "pressure", "repair", "dynamic", "review"]),
      facet("summary", "总论段", detail.summaryParagraphRules, ["总论", "summary"]),
      facet("evidence", "证据段", detail.evidenceParagraphRules, ["证据", "sourceRuleId"]),
      facet("pressure", "受压段", detail.pressureParagraphRules, ["受压", "破格"]),
      facet("repair", "修复段", detail.repairParagraphRules, ["修复", "补强"]),
      facet("dynamic", "动态盘段", detail.dynamicParagraphRules, ["本命", "大限", "流年", "流月", "流日", "流时"]),
      facet("review", "复核缺口段", detail.reviewParagraphRules, ["复核", "缺口"]),
      facet("tone", "语气边界", detail.toneRules, ["风险语言", "边界"]),
      facet("source", "来源字段", detail.sourceFields, ["sourceRuleId", "paragraphType"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: [
      "palace-theme-paragraph-template.dictionary",
      "palace-theme-result-threshold.dictionary",
      "search.index"
    ],
    applicableScopes: [
      "主题链段落组织",
      "详细分析",
      "动态盘",
      "资料检索",
      "人工校盘"
    ],
    relatedEntityIds: unique([
      detail.paragraphTemplateId,
      detail.thresholdId,
      detail.ruleId,
      detail.chainId,
      detail.templateId,
      detail.primaryPalace,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.toneRules
  }
}

export function buildZiweiPalaceThemeChainEvidenceFieldStandardKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceThemeChainEvidenceFieldStandardContentDetails>[number]
): ZiweiPalaceThemeChainEvidenceFieldStandardKnowledgeRecord {
  return {
    id: `palace-theme-evidence-field-knowledge.${detail.fieldName}`,
    entity: {
      kind: "palace-theme-evidence-field",
      id: detail.fieldId,
      label: detail.label
    },
    fieldName: detail.fieldName,
    fieldCategory: detail.category,
    sourceIds: [
      "ziwei-palace-theme-evidence-field-standard-dictionary",
      "ziwei-palace-theme-output-paragraph-template-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palaceThemeEvidenceField:${detail.fieldName}`,
      `fieldName:${detail.fieldName}`,
      `fieldCategory:${detail.category}`,
      `fieldId:${detail.fieldId}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "字段身份", [`${detail.label}（${detail.fieldName}）`, `值结构：${detail.valueShape}`], [detail.fieldName, detail.category]),
      facet("scope", "适用范围", detail.requiredScopes, ["适用范围", "字段"]),
      facet("normalize", "标准化规则", detail.normalizationRules, ["标准化", "字段"]),
      facet("validate", "校验规则", detail.validationRules, ["校验", "字段"]),
      facet("merge", "合并规则", detail.mergeRules, ["合并", "盘层"]),
      facet("display", "展示用途", detail.displayUsage, ["展示", "段落"]),
      facet("source", "来源链路", detail.sourceLineage, ["sourceRuleId", "来源"]),
      facet("hidden", "隐藏条件", detail.hiddenWhen, ["隐藏", "复核"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: [
      "palace-theme-evidence-field.dictionary",
      "palace-theme-paragraph-template.dictionary",
      "search.index"
    ],
    applicableScopes: [
      "主题链字段标准",
      "详细分析",
      "动态盘",
      "资料检索",
      "人工校盘"
    ],
    relatedEntityIds: unique([
      detail.fieldId,
      detail.fieldName,
      detail.category,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.hiddenWhen
  }
}

export function buildZiweiPalaceThemeChainFieldParagraphReviewMatrixKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceThemeChainFieldParagraphReviewMatrixContentDetails>[number]
): ZiweiPalaceThemeChainFieldParagraphReviewMatrixKnowledgeRecord {
  return {
    id: `palace-theme-field-paragraph-matrix-knowledge.${detail.paragraphType}.${detail.fieldName}`,
    entity: {
      kind: "palace-theme-field-paragraph-matrix",
      id: detail.matrixId,
      label: `${detail.paragraphLabel}-${detail.fieldLabel}`
    },
    fieldName: detail.fieldName,
    paragraphType: detail.paragraphType,
    requirementLevel: detail.requirementLevel,
    sourceIds: [
      "ziwei-palace-theme-field-paragraph-review-matrix-dictionary",
      "ziwei-palace-theme-evidence-field-standard-dictionary",
      "ziwei-palace-theme-output-paragraph-template-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palaceThemeFieldParagraphMatrix:${detail.matrixId}`,
      `fieldName:${detail.fieldName}`,
      `paragraphType:${detail.paragraphType}`,
      `requirementLevel:${detail.requirementLevel}`,
      `fieldCategory:${detail.fieldCategory}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "矩阵身份", [`${detail.fieldLabel} 在 ${detail.paragraphLabel} 中为 ${detail.requirementLevel}`], [detail.matrixId, detail.fieldName, detail.paragraphType]),
      facet("required", "必需条件", detail.requiredWhen, ["必需", "字段", "段落"]),
      facet("optional", "可选条件", detail.optionalWhen, ["可选", "补充"]),
      facet("hidden", "隐藏条件", detail.hiddenWhen, ["隐藏", "未命中"]),
      facet("review", "复核触发", detail.reviewTriggers, ["复核", "冲突"]),
      facet("merge", "合并规则", detail.mergeRules, ["合并", "盘层"]),
      facet("display", "展示规则", detail.displayRules, ["展示", "段落"]),
      facet("source", "来源链路", detail.sourceLineage, ["sourceRuleId", "来源"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: [
      "palace-theme-field-paragraph-matrix.dictionary",
      "palace-theme-evidence-field.dictionary",
      "search.index"
    ],
    applicableScopes: [
      "主题链字段段落矩阵",
      "详细分析",
      "动态盘",
      "资料检索",
      "人工校盘"
    ],
    relatedEntityIds: unique([
      detail.matrixId,
      detail.fieldId,
      detail.fieldName,
      detail.paragraphType,
      detail.requirementLevel,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.hiddenWhen
  }
}

export function buildZiweiPalaceThemeChainEvidenceDomainCrossReferenceKnowledgeRecord(
  detail: ReturnType<typeof getAllPalaceThemeChainEvidenceDomainCrossReferenceContentDetails>[number]
): ZiweiPalaceThemeChainEvidenceDomainCrossReferenceKnowledgeRecord {
  return {
    id: `palace-theme-evidence-domain-cross-reference-knowledge.${detail.evidenceDomain}.${detail.fieldName}`,
    entity: {
      kind: "palace-theme-evidence-domain-cross-reference",
      id: detail.crossRefId,
      label: `${detail.domainLabel}-${detail.fieldLabel}`
    },
    fieldName: detail.fieldName,
    evidenceDomain: detail.evidenceDomain,
    relationRole: detail.relationRole,
    sourceIds: [
      "ziwei-palace-theme-evidence-domain-cross-reference-dictionary",
      "ziwei-palace-theme-evidence-field-standard-dictionary",
      "ziwei-palace-theme-field-paragraph-review-matrix-dictionary"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `palaceThemeEvidenceDomainCrossReference:${detail.crossRefId}`,
      `fieldName:${detail.fieldName}`,
      `evidenceDomain:${detail.evidenceDomain}`,
      `relationRole:${detail.relationRole}`,
      `fieldCategory:${detail.fieldCategory}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "对照身份", [`${detail.fieldLabel} 对照 ${detail.domainLabel}，角色 ${detail.relationRole}`], [detail.crossRefId, detail.fieldName, detail.evidenceDomain]),
      facet("usage", "证据用途", detail.evidenceUsage, ["证据域", "字段"]),
      facet("required", "必要证据", detail.requiredEvidence, ["必要证据", "sourceRuleId"]),
      facet("excluded", "排除条件", detail.excludedWhen, ["隐藏", "未命中"]),
      facet("conflict", "冲突复核", detail.conflictTriggers, ["复核", "冲突"]),
      facet("merge", "合并规则", detail.mergeRules, ["合并", "盘层"]),
      facet("display", "展示规则", detail.displayRules, ["展示", "命中"]),
      facet("source", "来源链路", detail.sourceLineage, ["sourceRuleId", "来源"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: [
      "palace-theme-evidence-domain-cross-reference.dictionary",
      "palace-theme-evidence-field.dictionary",
      "search.index"
    ],
    applicableScopes: [
      "主题链证据域对照",
      "详细分析",
      "动态盘",
      "资料检索",
      "人工校盘"
    ],
    relatedEntityIds: unique([
      detail.crossRefId,
      detail.fieldId,
      detail.fieldName,
      detail.evidenceDomain,
      detail.relationRole,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.excludedWhen
  }
}

export function buildZiweiTheorySourceReferenceKnowledgeRecord(
  detail: ReturnType<typeof getAllTheorySourceReferenceContentDetails>[number]
): ZiweiTheorySourceReferenceKnowledgeRecord {
  return {
    id: `theory-source-reference-knowledge.${detail.sourceId}`,
    entity: {
      kind: "theory-source-reference",
      id: detail.sourceId,
      label: detail.title
    },
    sourceKind: detail.sourceKind,
    sourceReliability: detail.sourceReliability,
    sourceIds: ["ziwei-theory-source-reference-dictionary", "structured-term-index"],
    copyrightPolicy: "original-content",
    confidence: detail.sourceReliability,
    reviewStatus: detail.sourceReliability === "high" ? "ready" : "needs-source-check",
    analysisTags: unique([
      `theorySource:${detail.sourceId}`,
      `sourceKind:${detail.sourceKind}`,
      `sourceReliability:${detail.sourceReliability}`,
      `copyrightPolicy:${detail.copyrightPolicy}`
    ]),
    facets: [
      facet("identity", "来源身份", [
        detail.title,
        detail.authorOrCompiler,
        detail.eraOrVersion,
        detail.editionOrLocation
      ], [detail.sourceId, detail.sourceKind]),
      facet("usage", "用途范围", detail.usedFor, ["用途", "理论来源"]),
      facet("citation", "引用规则", detail.citationUsageRules, ["引用边界", "版权"]),
      facet("storage", "存储边界", detail.storageBoundary, ["存储边界", "不可复制"]),
      facet("modules", "关联模块", detail.relatedDataModules, ["模块", "字典"]),
      facet("verification", "复核备注", detail.verificationNotes, ["复核", "来源校验"])
    ],
    storageBuckets: ["theory-source.reference", "source.metadata", "search.index"],
    applicableScopes: ["资料来源索引", "数据字典", "详细分析", "人工校盘", "版权复核"],
    relatedEntityIds: unique([
      detail.sourceId,
      detail.sourceKind,
      detail.accessUrl ?? "",
      ...detail.relatedDataModules
    ]),
    cautionFlags: detail.storageBoundary
  }
}

export function buildZiweiTransformationTopicKnowledgeRecord(
  detail: ReturnType<typeof getAllTransformationTopicContentDetails>[number]
): ZiweiTransformationTopicKnowledgeRecord {
  return {
    id: `transformation-topic-knowledge.${detail.topicId}`,
    entity: {
      kind: "transformation-topic",
      id: detail.topicId,
      label: detail.label
    },
    topicKind: detail.kind,
    sourceIds: ["ziwei-transformation-topic-dictionary", "ziwei-dynamic-flow-rules"],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `transformationTopic:${detail.topicId}`,
      `transformationTopicKind:${detail.kind}`,
      `transformationTopicLabel:${detail.label}`,
      `transformationScope:${detail.scope}`,
      ...detail.relatedTransformationStarIds.map((starId) => `transformationStar:${starId}`),
      detail.relatedStem ? `stem:${detail.relatedStem}` : "",
      detail.relatedFlowType ? `flow:${detail.relatedFlowType}` : "",
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "四化专题身份", [detail.nature, `适用范围：${detail.scope}`], [detail.label, detail.kind]),
      facet("source", "来源用法", detail.sourceUsage, ["来源天干", "盘层", "sourceStem"]),
      facet("target", "目标星用法", detail.targetUsage, ["目标星", "targetStarId"]),
      facet("palace", "目标宫用法", detail.palaceUsage, ["目标宫", "targetPalace"]),
      facet("flow", "盘层用法", detail.flowUsage, ["本命", "大限", "流年", "流月", "流日", "流时"]),
      facet("combination", "组合与格局", detail.combinationUsage, ["格局", "组合", "破格"]),
      facet("evidence", "证据字段", detail.evidenceFields, ["sourceRuleId", "证据"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["transformation.topic", "dynamic-flow.dictionary", "search.index"],
    applicableScopes: ["四化专题解释", "星曜字典", "动态盘", "格局复核", "详细分析", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      ...detail.relatedTransformationStarIds,
      detail.relatedStem ?? "",
      detail.relatedFlowType ?? "",
      ...detail.aliases,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}

export function buildZiweiTransformationTargetCombinationKnowledgeRecord(
  detail: ReturnType<typeof getAllTransformationTargetCombinationContentDetails>[number]
): ZiweiTransformationTargetCombinationKnowledgeRecord {
  return {
    id: `transformation-target-knowledge.${detail.combinationId}`,
    entity: {
      kind: "transformation-target",
      id: detail.combinationId,
      label: detail.label
    },
    transformationStarId: detail.transformationStarId,
    targetStarId: detail.targetStarId,
    sourceIds: [
      "ziwei-transformation-target-combination-dictionary",
      "ziwei-dynamic-flow-rules"
    ],
    copyrightPolicy: "original-content",
    confidence: "high",
    reviewStatus: "ready",
    analysisTags: unique([
      `transformationTarget:${detail.combinationId}`,
      `transformationStar:${detail.transformationStarId}`,
      `targetStar:${detail.targetStarId}`,
      ...detail.sourceStems.map((stem) => `sourceStem:${stem}`),
      `targetRole:${detail.targetRole}`,
      ...sourceReferenceTags(detail.sourceReferences)
    ]),
    facets: [
      facet("identity", "四化目标星组合身份", [detail.targetRole], [detail.label, detail.combinationId]),
      facet("source", "来源天干", detail.sourceUsage, ["来源天干", "四化目标表"]),
      facet("effect", "化象承接", detail.transformationEffect, ["目标星", "承接", "化象"]),
      facet("palace", "目标宫读法", detail.palaceReading, ["目标宫", "宫位"]),
      facet("flow", "盘层读法", detail.flowReading, ["本命", "大限", "流年", "流月", "流日", "流时"]),
      facet("relation", "关系结构", detail.relationReading, ["同宫", "对宫", "三方四正", "夹宫"]),
      facet("pattern", "格局用法", detail.patternReading, ["格局", "破格", "加成"]),
      facet("evidence", "证据字段", detail.evidenceFields, ["sourceRuleId", "证据"]),
      facet("caution", "误读边界", detail.cautions, ["误读", "边界"]),
      sourceReferenceFacet(detail.sourceReferences)
    ],
    storageBuckets: ["transformation.target", "star.transformation", "search.index"],
    applicableScopes: ["四化目标星解释", "星曜字典", "动态盘", "格局复核", "详细分析", "资料检索", "人工校盘"],
    relatedEntityIds: unique([
      detail.transformationStarId,
      detail.targetStarId,
      ...detail.sourceStems,
      ...sourceReferenceIds(detail.sourceReferences)
    ]),
    cautionFlags: detail.cautions
  }
}
