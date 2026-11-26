import { fail, assertList, assertString } from "./knowledge-repository-assertions.mjs"

export function checkRelationshipRecords({
  nonMainStarPalaceCombinationDetails,
  periodicStarPalaceCombinationDetails,
  starPairCombinationDetails,
  patternCombinationRelationDetails,
  relationshipStructureDetails
}) {
  const expectedRelationshipIds = new Set([
    "same-palace",
    "opposite-palace",
    "trine-square",
    "adjacent-palace",
    "sandwich-palace",
    "meeting",
    "borrowed-palace",
    "dynamic-overlay",
    "palace-chain",
    "source-trace"
  ])

  const nonMainCategories = new Set(
    nonMainStarPalaceCombinationDetails.map((detail) => detail.category)
  )
  ;["assistant", "malefic", "misc"].forEach((category) => {
    if (!nonMainCategories.has(category)) {
      fail(`missing non-main star palace combination category: ${category}`)
    }
  })

  nonMainStarPalaceCombinationDetails.forEach((detail) => {
    assertString(detail.combinationId, detail.categoryRole, "categoryRole", 6)
    assertList(detail.combinationId, detail.analysisFocus, "analysisFocus", 4)
    assertList(detail.combinationId, detail.supportiveSignals, "supportiveSignals", 2)
    assertList(detail.combinationId, detail.pressureSignals, "pressureSignals", 2)
    assertList(detail.combinationId, detail.relationUsage, "relationUsage", 3)
    assertList(detail.combinationId, detail.dynamicUsage, "dynamicUsage", 3)
    assertList(detail.combinationId, detail.evidenceFields, "evidenceFields", 8)
    assertList(detail.combinationId, detail.sections, "sections", 8)
  })

  const periodicGroups = new Set(
    periodicStarPalaceCombinationDetails.map((detail) => detail.group)
  )
  ;["lifecycle", "boshi", "suiqian", "jiangqian", "monthly", "dailyHourly"].forEach((group) => {
    if (!periodicGroups.has(group)) {
      fail(`missing periodic star palace combination group: ${group}`)
    }
  })

  periodicStarPalaceCombinationDetails.forEach((detail) => {
    assertString(detail.combinationId, detail.groupRole, "groupRole", 6)
    assertList(detail.combinationId, detail.timingUsage, "timingUsage", 3)
    assertList(detail.combinationId, detail.analysisFocus, "analysisFocus", 4)
    assertList(detail.combinationId, detail.supportiveSignals, "supportiveSignals", 2)
    assertList(detail.combinationId, detail.pressureSignals, "pressureSignals", 2)
    assertList(detail.combinationId, detail.relationUsage, "relationUsage", 3)
    assertList(detail.combinationId, detail.dynamicUsage, "dynamicUsage", 3)
    assertList(detail.combinationId, detail.evidenceFields, "evidenceFields", 9)
    assertList(detail.combinationId, detail.sections, "sections", 9)
  })

  const starPairGroups = new Set(
    starPairCombinationDetails.map((detail) => detail.group)
  )
  ;[
    "main-main",
    "main-assistant",
    "main-malefic",
    "main-misc",
    "assistant-assistant",
    "assistant-malefic",
    "assistant-misc",
    "malefic-malefic",
    "malefic-misc",
    "misc-misc"
  ].forEach((group) => {
    if (!starPairGroups.has(group)) {
      fail(`missing star pair combination group: ${group}`)
    }
  })

  starPairCombinationDetails.forEach((detail) => {
    assertString(detail.combinationId, detail.groupRole, "groupRole", 6)
    assertString(detail.combinationId, detail.interactionMode, "interactionMode", 12)
    assertList(detail.combinationId, detail.readingOrder, "readingOrder", 4)
    assertList(detail.combinationId, detail.supportiveSignals, "supportiveSignals", 4)
    assertList(detail.combinationId, detail.pressureSignals, "pressureSignals", 4)
    assertList(detail.combinationId, detail.palaceRelationUsage, "palaceRelationUsage", 4)
    assertList(detail.combinationId, detail.dynamicUsage, "dynamicUsage", 4)
    assertList(detail.combinationId, detail.evidenceFields, "evidenceFields", 10)
    assertList(detail.combinationId, detail.sections, "sections", 8)
  })

  const patternCombinationRelationRoles = new Set(
    patternCombinationRelationDetails.map((detail) => detail.role)
  )
  ;["formation", "enhancement", "breakage", "weak-bearing"].forEach((role) => {
    if (!patternCombinationRelationRoles.has(role)) {
      fail(`missing pattern combination relation role: ${role}`)
    }
  })

  patternCombinationRelationDetails.forEach((detail) => {
    assertString(detail.relationId, detail.coreReading, "coreReading", 12)
    assertList(detail.relationId, detail.formationUsage, "formationUsage", 3)
    assertList(detail.relationId, detail.enhancementUsage, "enhancementUsage", 3)
    assertList(detail.relationId, detail.breakageUsage, "breakageUsage", 3)
    assertList(detail.relationId, detail.weakBearingUsage, "weakBearingUsage", 3)
    assertList(detail.relationId, detail.evidenceFields, "evidenceFields", 10)
    assertList(detail.relationId, detail.reviewQuestions, "reviewQuestions", 4)
    assertList(detail.relationId, detail.sections, "sections", 8)
  })

  relationshipStructureDetails.forEach((detail) => {
    if (!expectedRelationshipIds.has(detail.relationId)) {
      fail(`unexpected relationship structure id: ${detail.relationId}`)
    }

    assertList(detail.relationId, detail.calculationBoundary, "calculationBoundary", 3)
    assertList(detail.relationId, detail.evidenceUsage, "evidenceUsage", 3)
    assertList(detail.relationId, detail.dynamicUsage, "dynamicUsage", 3)
    assertList(detail.relationId, detail.patternUsage, "patternUsage", 3)
    assertList(detail.relationId, detail.sections, "sections", 8)
  })
}

export function checkPalaceThemeRecords({
  palaceThemeChainDetails,
  palaceThemeChainEvidenceHitRuleDetails,
  palaceThemeChainResultThresholdDetails,
  palaceThemeChainOutputParagraphTemplateDetails,
  palaceThemeChainEvidenceFieldStandardDetails,
  palaceThemeChainFieldParagraphReviewMatrixDetails,
  palaceThemeChainEvidenceDomainCrossReferenceDetails
}) {
  const palaceThemeChainCategories = new Set(
    palaceThemeChainDetails.map((detail) => detail.category)
  )
  ;[
    "self",
    "career",
    "relationship",
    "family",
    "health",
    "wealth",
    "social",
    "review"
  ].forEach((category) => {
    if (!palaceThemeChainCategories.has(category)) {
      fail(`missing palace theme chain category: ${category}`)
    }
  })

  palaceThemeChainDetails.forEach((detail) => {
    assertString(detail.chainId, detail.coreQuestion, "coreQuestion", 8)
    assertString(detail.chainId, detail.chainReading, "chainReading", 16)
    assertList(detail.chainId, detail.palaceSequence, "palaceSequence", 3)
    assertList(detail.chainId, detail.supportingPalaces, "supportingPalaces", 2)
    assertList(detail.chainId, detail.palaceRoles, "palaceRoles", 3)
    assertList(detail.chainId, detail.starUsage, "starUsage", 4)
    assertList(detail.chainId, detail.transformationUsage, "transformationUsage", 4)
    assertList(detail.chainId, detail.dynamicUsage, "dynamicUsage", 3)
    assertList(detail.chainId, detail.evidenceFields, "evidenceFields", 10)
    assertList(detail.chainId, detail.reviewQuestions, "reviewQuestions", 3)
    assertList(detail.chainId, detail.cautions, "cautions", 3)
    assertList(detail.chainId, detail.sections, "sections", 9)
  })

  palaceThemeChainEvidenceHitRuleDetails.forEach((detail) => {
    assertString(detail.ruleId, detail.chainId, "chainId", 6)
    assertString(detail.ruleId, detail.templateId, "templateId", 6)
    assertList(detail.ruleId, detail.requiredEvidence, "requiredEvidence", 10)
    assertList(detail.ruleId, detail.strongHitRules, "strongHitRules", 3)
    assertList(detail.ruleId, detail.weakHitRules, "weakHitRules", 3)
    assertList(detail.ruleId, detail.breakageHitRules, "breakageHitRules", 3)
    assertList(detail.ruleId, detail.repairHitRules, "repairHitRules", 3)
    assertList(detail.ruleId, detail.hiddenWhen, "hiddenWhen", 5)
    assertList(detail.ruleId, detail.dynamicLayerHitRules, "dynamicLayerHitRules", 5)
    assertList(detail.ruleId, detail.scoringNotes, "scoringNotes", 3)
    assertList(detail.ruleId, detail.sourceFields, "sourceFields", 12)
    assertList(detail.ruleId, detail.sections, "sections", 10)
  })

  palaceThemeChainResultThresholdDetails.forEach((detail) => {
    assertString(detail.thresholdId, detail.ruleId, "ruleId", 6)
    assertString(detail.thresholdId, detail.chainId, "chainId", 6)
    assertString(detail.thresholdId, detail.templateId, "templateId", 6)
    assertList(detail.thresholdId, detail.displayTiers, "displayTiers", 5)
    assertList(detail.thresholdId, detail.visibilityThresholds, "visibilityThresholds", 8)
    assertList(detail.thresholdId, detail.rankingRules, "rankingRules", 3)
    assertList(detail.thresholdId, detail.sectionOutputRules, "sectionOutputRules", 3)
    assertList(detail.thresholdId, detail.evidenceMergeRules, "evidenceMergeRules", 5)
    assertList(detail.thresholdId, detail.layerInheritanceRules, "layerInheritanceRules", 5)
    assertList(detail.thresholdId, detail.suppressionRules, "suppressionRules", 5)
    assertList(detail.thresholdId, detail.reviewEscalationRules, "reviewEscalationRules", 3)
    assertList(detail.thresholdId, detail.sourceFields, "sourceFields", 14)
    assertList(detail.thresholdId, detail.sections, "sections", 10)
  })

  palaceThemeChainOutputParagraphTemplateDetails.forEach((detail) => {
    assertString(detail.paragraphTemplateId, detail.thresholdId, "thresholdId", 6)
    assertString(detail.paragraphTemplateId, detail.ruleId, "ruleId", 6)
    assertString(detail.paragraphTemplateId, detail.chainId, "chainId", 6)
    assertString(detail.paragraphTemplateId, detail.templateId, "templateId", 6)
    assertList(detail.paragraphTemplateId, detail.paragraphTypes, "paragraphTypes", 6)
    assertList(detail.paragraphTemplateId, detail.summaryParagraphRules, "summaryParagraphRules", 3)
    assertList(detail.paragraphTemplateId, detail.evidenceParagraphRules, "evidenceParagraphRules", 3)
    assertList(detail.paragraphTemplateId, detail.pressureParagraphRules, "pressureParagraphRules", 3)
    assertList(detail.paragraphTemplateId, detail.repairParagraphRules, "repairParagraphRules", 3)
    assertList(detail.paragraphTemplateId, detail.dynamicParagraphRules, "dynamicParagraphRules", 3)
    assertList(detail.paragraphTemplateId, detail.reviewParagraphRules, "reviewParagraphRules", 3)
    assertList(detail.paragraphTemplateId, detail.toneRules, "toneRules", 5)
    assertList(detail.paragraphTemplateId, detail.sourceFields, "sourceFields", 14)
    assertList(detail.paragraphTemplateId, detail.sections, "sections", 10)
  })

  palaceThemeChainEvidenceFieldStandardDetails.forEach((detail) => {
    assertString(detail.fieldId, detail.fieldName, "fieldName", 2)
    assertString(detail.fieldId, detail.label, "label", 2)
    assertString(detail.fieldId, detail.category, "category", 2)
    assertString(detail.fieldId, detail.valueShape, "valueShape", 8)
    assertList(detail.fieldId, detail.requiredScopes, "requiredScopes", 2)
    assertList(detail.fieldId, detail.normalizationRules, "normalizationRules", 3)
    assertList(detail.fieldId, detail.validationRules, "validationRules", 3)
    assertList(detail.fieldId, detail.mergeRules, "mergeRules", 3)
    assertList(detail.fieldId, detail.displayUsage, "displayUsage", 3)
    assertList(detail.fieldId, detail.sourceLineage, "sourceLineage", 2)
    assertList(detail.fieldId, detail.hiddenWhen, "hiddenWhen", 3)
    assertList(detail.fieldId, detail.sections, "sections", 8)
  })

  const matrixParagraphTypes = new Set(
    palaceThemeChainFieldParagraphReviewMatrixDetails.map((detail) => detail.paragraphType)
  )
  ;["summary", "evidence", "pressure", "repair", "dynamic", "review"].forEach((paragraphType) => {
    if (!matrixParagraphTypes.has(paragraphType)) {
      fail(`missing palace theme field paragraph matrix paragraph type: ${paragraphType}`)
    }
  })

  const matrixRequirementLevels = new Set(
    palaceThemeChainFieldParagraphReviewMatrixDetails.map((detail) => detail.requirementLevel)
  )
  ;["required", "conditional", "optional", "hidden", "review"].forEach((level) => {
    if (!matrixRequirementLevels.has(level)) {
      fail(`missing palace theme field paragraph matrix requirement level: ${level}`)
    }
  })

  palaceThemeChainFieldParagraphReviewMatrixDetails.forEach((detail) => {
    assertString(detail.matrixId, detail.fieldName, "fieldName", 2)
    assertString(detail.matrixId, detail.fieldLabel, "fieldLabel", 2)
    assertString(detail.matrixId, detail.fieldCategory, "fieldCategory", 2)
    assertString(detail.matrixId, detail.paragraphType, "paragraphType", 4)
    assertString(detail.matrixId, detail.paragraphLabel, "paragraphLabel", 2)
    assertString(detail.matrixId, detail.requirementLevel, "requirementLevel", 5)
    assertList(detail.matrixId, detail.requiredWhen, "requiredWhen", 2)
    assertList(detail.matrixId, detail.optionalWhen, "optionalWhen", 3)
    assertList(detail.matrixId, detail.hiddenWhen, "hiddenWhen", 3)
    assertList(detail.matrixId, detail.reviewTriggers, "reviewTriggers", 3)
    assertList(detail.matrixId, detail.mergeRules, "mergeRules", 3)
    assertList(detail.matrixId, detail.displayRules, "displayRules", 3)
    assertList(detail.matrixId, detail.sourceLineage, "sourceLineage", 4)
    assertList(detail.matrixId, detail.sections, "sections", 8)
  })

  const evidenceDomains = new Set(
    palaceThemeChainEvidenceDomainCrossReferenceDetails.map((detail) => detail.evidenceDomain)
  )
  ;["pattern", "transformation", "palaceRelation"].forEach((domain) => {
    if (!evidenceDomains.has(domain)) {
      fail(`missing palace theme evidence domain cross reference domain: ${domain}`)
    }
  })

  const evidenceRelationRoles = new Set(
    palaceThemeChainEvidenceDomainCrossReferenceDetails.map((detail) => detail.relationRole)
  )
  ;["direct", "context", "support", "suppression", "review"].forEach((role) => {
    if (!evidenceRelationRoles.has(role)) {
      fail(`missing palace theme evidence domain cross reference role: ${role}`)
    }
  })

  palaceThemeChainEvidenceDomainCrossReferenceDetails.forEach((detail) => {
    assertString(detail.crossRefId, detail.fieldName, "fieldName", 2)
    assertString(detail.crossRefId, detail.fieldLabel, "fieldLabel", 2)
    assertString(detail.crossRefId, detail.fieldCategory, "fieldCategory", 2)
    assertString(detail.crossRefId, detail.evidenceDomain, "evidenceDomain", 6)
    assertString(detail.crossRefId, detail.domainLabel, "domainLabel", 2)
    assertString(detail.crossRefId, detail.relationRole, "relationRole", 5)
    assertList(detail.crossRefId, detail.evidenceUsage, "evidenceUsage", 3)
    assertList(detail.crossRefId, detail.requiredEvidence, "requiredEvidence", 2)
    assertList(detail.crossRefId, detail.excludedWhen, "excludedWhen", 3)
    assertList(detail.crossRefId, detail.conflictTriggers, "conflictTriggers", 3)
    assertList(detail.crossRefId, detail.mergeRules, "mergeRules", 3)
    assertList(detail.crossRefId, detail.displayRules, "displayRules", 3)
    assertList(detail.crossRefId, detail.sourceLineage, "sourceLineage", 4)
    assertList(detail.crossRefId, detail.sections, "sections", 8)
  })
}

export function checkTheoryAndTransformationRecords({
  palaceThemeChainSynthesisTemplateDetails,
  theorySourceReferenceDetails,
  transformationTopicDetails,
  transformationTargetCombinationDetails
}) {
  const theorySourceKinds = new Set(
    theorySourceReferenceDetails.map((detail) => detail.sourceKind)
  )
  ;[
    "classic",
    "public-domain-index",
    "project-algorithm",
    "project-dictionary",
    "internal-synthesis",
    "manual-calibration",
    "modern-reference-metadata"
  ].forEach((kind) => {
    if (!theorySourceKinds.has(kind)) {
      fail(`missing theory source kind: ${kind}`)
    }
  })

  theorySourceReferenceDetails.forEach((detail) => {
    assertString(detail.sourceId, detail.title, "title", 2)
    assertString(detail.sourceId, detail.sourceKind, "sourceKind", 5)
    assertString(detail.sourceId, detail.authorOrCompiler, "authorOrCompiler", 2)
    assertString(detail.sourceId, detail.eraOrVersion, "eraOrVersion", 2)
    assertString(detail.sourceId, detail.editionOrLocation, "editionOrLocation", 2)
    assertString(detail.sourceId, detail.sourceReliability, "sourceReliability", 3)
    assertString(detail.sourceId, detail.copyrightPolicy, "copyrightPolicy", 8)
    assertList(detail.sourceId, detail.usedFor, "usedFor", 3)
    assertList(detail.sourceId, detail.citationUsageRules, "citationUsageRules", 3)
    assertList(detail.sourceId, detail.storageBoundary, "storageBoundary", 3)
    assertList(detail.sourceId, detail.relatedDataModules, "relatedDataModules", 2)
    assertList(detail.sourceId, detail.verificationNotes, "verificationNotes", 1)
    assertList(detail.sourceId, detail.sections, "sections", 6)
  })

  palaceThemeChainSynthesisTemplateDetails.forEach((detail) => {
    assertString(detail.templateId, detail.summaryTemplate, "summaryTemplate", 24)
    assertString(detail.templateId, detail.chainId, "chainId", 6)
    assertList(detail.templateId, detail.outputStructure, "outputStructure", 5)
    assertList(detail.templateId, detail.evidenceOrder, "evidenceOrder", 5)
    assertList(detail.templateId, detail.strengthRules, "strengthRules", 3)
    assertList(detail.templateId, detail.breakageRules, "breakageRules", 3)
    assertList(detail.templateId, detail.repairRules, "repairRules", 3)
    assertList(detail.templateId, detail.dynamicLayerRules, "dynamicLayerRules", 5)
    assertList(detail.templateId, detail.hiddenResultRules, "hiddenResultRules", 5)
    assertList(detail.templateId, detail.riskBoundaries, "riskBoundaries", 3)
    assertList(detail.templateId, detail.sourceFields, "sourceFields", 10)
    assertList(detail.templateId, detail.sections, "sections", 10)
  })

  const transformationTopicKinds = new Set(transformationTopicDetails.map((detail) => detail.kind))
  ;["transformation-kind", "stem-trigger", "flow-layer"].forEach((kind) => {
    if (!transformationTopicKinds.has(kind)) {
      fail(`missing transformation topic kind: ${kind}`)
    }
  })

  transformationTopicDetails.forEach((detail) => {
    assertList(detail.topicId, detail.sourceUsage, "sourceUsage", 3)
    assertList(detail.topicId, detail.targetUsage, "targetUsage", 3)
    assertList(detail.topicId, detail.flowUsage, "flowUsage", 3)
    assertList(detail.topicId, detail.combinationUsage, "combinationUsage", 3)
    assertList(detail.topicId, detail.evidenceFields, "evidenceFields", 5)
    assertList(detail.topicId, detail.sections, "sections", 8)
  })

  transformationTargetCombinationDetails.forEach((detail) => {
    assertList(detail.combinationId, detail.sourceStems, "sourceStems", 1)
    assertList(detail.combinationId, detail.sourceUsage, "sourceUsage", 3)
    assertList(detail.combinationId, detail.transformationEffect, "transformationEffect", 3)
    assertList(detail.combinationId, detail.palaceReading, "palaceReading", 3)
    assertList(detail.combinationId, detail.flowReading, "flowReading", 3)
    assertList(detail.combinationId, detail.relationReading, "relationReading", 3)
    assertList(detail.combinationId, detail.patternReading, "patternReading", 3)
    assertList(detail.combinationId, detail.evidenceFields, "evidenceFields", 8)
    assertList(detail.combinationId, detail.sections, "sections", 8)
  })
}
