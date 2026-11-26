// Public repository facade and complete snapshot assembly; original export surface retained.
import type {
  ZiweiStarDefinition
} from "../../contracts"

import type {
  ZiweiPatternContentDetailInput
} from "./content-detail-types"

import type {
  ZiweiKnowledgeRepositorySnapshot
} from "./content-knowledge-types"

import {
  getAllBranchContentDetails
} from "./branch-meaning-catalog"

import {
  getAllElementGateContentDetails
} from "./element-gate-meaning-catalog"

import {
  getAllMainStarPalaceCombinationContentDetails
} from "./main-star-palace-combination-catalog"

import {
  getAllNonMainStarPalaceCombinationContentDetails
} from "./non-main-star-palace-combination-catalog"

import {
  getAllPalaceContentDetails
} from "./palace-meaning-catalog"

import {
  getAllPalaceThemeChainEvidenceHitRuleContentDetails
} from "./palace-theme-chain-evidence-hit-rule-catalog"

import {
  getAllPalaceThemeChainEvidenceDomainCrossReferenceContentDetails
} from "./palace-theme-chain-evidence-domain-cross-reference-catalog"

import {
  getAllPalaceThemeChainEvidenceFieldStandardContentDetails
} from "./palace-theme-chain-evidence-field-standard-catalog"

import {
  getAllPalaceThemeChainFieldParagraphReviewMatrixContentDetails
} from "./palace-theme-chain-field-paragraph-review-matrix-catalog"

import {
  getAllPalaceThemeChainOutputParagraphTemplateContentDetails
} from "./palace-theme-chain-output-paragraph-template-catalog"

import {
  getAllPalaceThemeChainResultThresholdContentDetails
} from "./palace-theme-chain-result-threshold-catalog"

import {
  getAllPalaceThemeChainContentDetails
} from "./palace-theme-chain-catalog"

import {
  getAllPalaceThemeChainSynthesisTemplateContentDetails
} from "./palace-theme-chain-synthesis-template-catalog"

import {
  getAllPatternCombinationRelationContentDetails
} from "./pattern-combination-relation-catalog"

import {
  getAllPeriodicStarPalaceCombinationContentDetails
} from "./periodic-star-palace-combination-catalog"

import {
  getAllRelationshipStructureContentDetails
} from "./relationship-structure-catalog"

import {
  getAllStarPairCombinationContentDetails
} from "./star-pair-combination-catalog"

import {
  getAllStemContentDetails
} from "./stem-meaning-catalog"

import {
  getAllTheorySourceReferenceContentDetails
} from "./theory-source-reference-catalog"

import {
  getAllTransformationTargetCombinationContentDetails
} from "./transformation-target-combination-catalog"

import {
  getAllTransformationTopicContentDetails
} from "./transformation-topic-catalog"

import {
  ZIWEI_KNOWLEDGE_SOURCES,
  ZIWEI_KNOWLEDGE_TERMS,
  ZIWEI_KNOWLEDGE_INTAKE_PACKS,
  ZIWEI_KNOWLEDGE_ANALYSIS_DIMENSIONS,
  ZIWEI_KNOWLEDGE_CALIBRATION_FIELDS
} from "./content-knowledge-catalog"

import {
  buildZiweiStarKnowledgeRecord,
  buildZiweiPatternKnowledgeRecord,
  buildZiweiBranchKnowledgeRecord,
  buildZiweiStemKnowledgeRecord,
  buildZiweiElementGateKnowledgeRecord,
  buildZiweiPalaceKnowledgeRecord,
  buildZiweiMainStarPalaceCombinationKnowledgeRecord,
  buildZiweiNonMainStarPalaceCombinationKnowledgeRecord,
  buildZiweiPeriodicStarPalaceCombinationKnowledgeRecord,
  buildZiweiStarPairCombinationKnowledgeRecord,
  buildZiweiPatternCombinationRelationKnowledgeRecord,
  buildZiweiRelationshipStructureKnowledgeRecord,
  buildZiweiPalaceThemeChainKnowledgeRecord,
  buildZiweiPalaceThemeChainSynthesisTemplateKnowledgeRecord,
  buildZiweiPalaceThemeChainEvidenceHitRuleKnowledgeRecord,
  buildZiweiPalaceThemeChainResultThresholdKnowledgeRecord,
  buildZiweiPalaceThemeChainOutputParagraphTemplateKnowledgeRecord,
  buildZiweiPalaceThemeChainEvidenceFieldStandardKnowledgeRecord,
  buildZiweiPalaceThemeChainFieldParagraphReviewMatrixKnowledgeRecord,
  buildZiweiPalaceThemeChainEvidenceDomainCrossReferenceKnowledgeRecord,
  buildZiweiTheorySourceReferenceKnowledgeRecord,
  buildZiweiTransformationTopicKnowledgeRecord,
  buildZiweiTransformationTargetCombinationKnowledgeRecord
} from "./content-knowledge-records"

export {
  ZIWEI_KNOWLEDGE_SOURCES,
  ZIWEI_KNOWLEDGE_TERMS,
  ZIWEI_KNOWLEDGE_INTAKE_PACKS,
  ZIWEI_KNOWLEDGE_ANALYSIS_DIMENSIONS,
  ZIWEI_KNOWLEDGE_CALIBRATION_FIELDS
} from "./content-knowledge-catalog"

export {
  buildZiweiStarKnowledgeRecord,
  buildZiweiPatternKnowledgeRecord,
  buildZiweiBranchKnowledgeRecord,
  buildZiweiStemKnowledgeRecord,
  buildZiweiElementGateKnowledgeRecord,
  buildZiweiPalaceKnowledgeRecord,
  buildZiweiMainStarPalaceCombinationKnowledgeRecord,
  buildZiweiNonMainStarPalaceCombinationKnowledgeRecord,
  buildZiweiPeriodicStarPalaceCombinationKnowledgeRecord,
  buildZiweiStarPairCombinationKnowledgeRecord,
  buildZiweiPatternCombinationRelationKnowledgeRecord,
  buildZiweiRelationshipStructureKnowledgeRecord,
  buildZiweiPalaceThemeChainKnowledgeRecord,
  buildZiweiPalaceThemeChainSynthesisTemplateKnowledgeRecord,
  buildZiweiPalaceThemeChainEvidenceHitRuleKnowledgeRecord,
  buildZiweiPalaceThemeChainResultThresholdKnowledgeRecord,
  buildZiweiPalaceThemeChainOutputParagraphTemplateKnowledgeRecord,
  buildZiweiPalaceThemeChainEvidenceFieldStandardKnowledgeRecord,
  buildZiweiPalaceThemeChainFieldParagraphReviewMatrixKnowledgeRecord,
  buildZiweiPalaceThemeChainEvidenceDomainCrossReferenceKnowledgeRecord,
  buildZiweiTheorySourceReferenceKnowledgeRecord,
  buildZiweiTransformationTopicKnowledgeRecord,
  buildZiweiTransformationTargetCombinationKnowledgeRecord
} from "./content-knowledge-records"

export function buildZiweiKnowledgeRepositorySnapshot(input: {
  stars: ZiweiStarDefinition[]
  patterns: ZiweiPatternContentDetailInput[]
}): ZiweiKnowledgeRepositorySnapshot {
  const starRecords = input.stars.map(buildZiweiStarKnowledgeRecord)
  const patternRecords = input.patterns.map(buildZiweiPatternKnowledgeRecord)
  const branchRecords = getAllBranchContentDetails().map(buildZiweiBranchKnowledgeRecord)
  const stemRecords = getAllStemContentDetails().map(buildZiweiStemKnowledgeRecord)
  const elementGateRecords = getAllElementGateContentDetails().map(buildZiweiElementGateKnowledgeRecord)
  const palaceRecords = getAllPalaceContentDetails().map(buildZiweiPalaceKnowledgeRecord)
  const mainStarPalaceCombinationRecords =
    getAllMainStarPalaceCombinationContentDetails().map(
      buildZiweiMainStarPalaceCombinationKnowledgeRecord
    )
  const nonMainStarPalaceCombinationRecords =
    getAllNonMainStarPalaceCombinationContentDetails().map(
      buildZiweiNonMainStarPalaceCombinationKnowledgeRecord
    )
  const periodicStarPalaceCombinationRecords =
    getAllPeriodicStarPalaceCombinationContentDetails().map(
      buildZiweiPeriodicStarPalaceCombinationKnowledgeRecord
    )
  const starPairCombinationRecords =
    getAllStarPairCombinationContentDetails().map(
      buildZiweiStarPairCombinationKnowledgeRecord
    )
  const patternCombinationRelationRecords =
    getAllPatternCombinationRelationContentDetails().map(
      buildZiweiPatternCombinationRelationKnowledgeRecord
    )
  const relationshipStructureRecords =
    getAllRelationshipStructureContentDetails().map(
      buildZiweiRelationshipStructureKnowledgeRecord
    )
  const palaceThemeChainRecords =
    getAllPalaceThemeChainContentDetails().map(
      buildZiweiPalaceThemeChainKnowledgeRecord
    )
  const palaceThemeChainSynthesisTemplateRecords =
    getAllPalaceThemeChainSynthesisTemplateContentDetails().map(
      buildZiweiPalaceThemeChainSynthesisTemplateKnowledgeRecord
    )
  const palaceThemeChainEvidenceHitRuleRecords =
    getAllPalaceThemeChainEvidenceHitRuleContentDetails().map(
      buildZiweiPalaceThemeChainEvidenceHitRuleKnowledgeRecord
    )
  const palaceThemeChainResultThresholdRecords =
    getAllPalaceThemeChainResultThresholdContentDetails().map(
      buildZiweiPalaceThemeChainResultThresholdKnowledgeRecord
    )
  const palaceThemeChainOutputParagraphTemplateRecords =
    getAllPalaceThemeChainOutputParagraphTemplateContentDetails().map(
      buildZiweiPalaceThemeChainOutputParagraphTemplateKnowledgeRecord
    )
  const palaceThemeChainEvidenceFieldStandardRecords =
    getAllPalaceThemeChainEvidenceFieldStandardContentDetails().map(
      buildZiweiPalaceThemeChainEvidenceFieldStandardKnowledgeRecord
    )
  const palaceThemeChainFieldParagraphReviewMatrixRecords =
    getAllPalaceThemeChainFieldParagraphReviewMatrixContentDetails().map(
      buildZiweiPalaceThemeChainFieldParagraphReviewMatrixKnowledgeRecord
    )
  const palaceThemeChainEvidenceDomainCrossReferenceRecords =
    getAllPalaceThemeChainEvidenceDomainCrossReferenceContentDetails().map(
      buildZiweiPalaceThemeChainEvidenceDomainCrossReferenceKnowledgeRecord
    )
  const theorySourceReferenceRecords =
    getAllTheorySourceReferenceContentDetails().map(
      buildZiweiTheorySourceReferenceKnowledgeRecord
    )
  const transformationTopicRecords =
    getAllTransformationTopicContentDetails().map(
      buildZiweiTransformationTopicKnowledgeRecord
    )
  const transformationTargetCombinationRecords =
    getAllTransformationTargetCombinationContentDetails().map(
      buildZiweiTransformationTargetCombinationKnowledgeRecord
    )

  return {
    sources: ZIWEI_KNOWLEDGE_SOURCES,
    terms: ZIWEI_KNOWLEDGE_TERMS,
    intakePacks: ZIWEI_KNOWLEDGE_INTAKE_PACKS,
    analysisDimensions: ZIWEI_KNOWLEDGE_ANALYSIS_DIMENSIONS,
    calibrationFields: ZIWEI_KNOWLEDGE_CALIBRATION_FIELDS,
    starRecords,
    patternRecords,
    branchRecords,
    stemRecords,
    elementGateRecords,
    palaceRecords,
    mainStarPalaceCombinationRecords,
    nonMainStarPalaceCombinationRecords,
    periodicStarPalaceCombinationRecords,
    starPairCombinationRecords,
    patternCombinationRelationRecords,
    relationshipStructureRecords,
    palaceThemeChainRecords,
    palaceThemeChainSynthesisTemplateRecords,
    palaceThemeChainEvidenceHitRuleRecords,
    palaceThemeChainResultThresholdRecords,
    palaceThemeChainOutputParagraphTemplateRecords,
    palaceThemeChainEvidenceFieldStandardRecords,
    palaceThemeChainFieldParagraphReviewMatrixRecords,
    palaceThemeChainEvidenceDomainCrossReferenceRecords,
    theorySourceReferenceRecords,
    transformationTopicRecords,
    transformationTargetCombinationRecords,
    stats: {
      sourceCount: ZIWEI_KNOWLEDGE_SOURCES.length,
      termCount: ZIWEI_KNOWLEDGE_TERMS.length,
      intakePackCount: ZIWEI_KNOWLEDGE_INTAKE_PACKS.length,
      analysisDimensionCount: ZIWEI_KNOWLEDGE_ANALYSIS_DIMENSIONS.length,
      calibrationFieldCount: ZIWEI_KNOWLEDGE_CALIBRATION_FIELDS.length,
      starRecordCount: starRecords.length,
      patternRecordCount: patternRecords.length,
      branchRecordCount: branchRecords.length,
      stemRecordCount: stemRecords.length,
      elementGateRecordCount: elementGateRecords.length,
      palaceRecordCount: palaceRecords.length,
      mainStarPalaceCombinationRecordCount: mainStarPalaceCombinationRecords.length,
      nonMainStarPalaceCombinationRecordCount: nonMainStarPalaceCombinationRecords.length,
      periodicStarPalaceCombinationRecordCount: periodicStarPalaceCombinationRecords.length,
      starPairCombinationRecordCount: starPairCombinationRecords.length,
      patternCombinationRelationRecordCount: patternCombinationRelationRecords.length,
      relationshipStructureRecordCount: relationshipStructureRecords.length,
      palaceThemeChainRecordCount: palaceThemeChainRecords.length,
      palaceThemeChainSynthesisTemplateRecordCount:
        palaceThemeChainSynthesisTemplateRecords.length,
      palaceThemeChainEvidenceHitRuleRecordCount:
        palaceThemeChainEvidenceHitRuleRecords.length,
      palaceThemeChainResultThresholdRecordCount:
        palaceThemeChainResultThresholdRecords.length,
      palaceThemeChainOutputParagraphTemplateRecordCount:
        palaceThemeChainOutputParagraphTemplateRecords.length,
      palaceThemeChainEvidenceFieldStandardRecordCount:
        palaceThemeChainEvidenceFieldStandardRecords.length,
      palaceThemeChainFieldParagraphReviewMatrixRecordCount:
        palaceThemeChainFieldParagraphReviewMatrixRecords.length,
      palaceThemeChainEvidenceDomainCrossReferenceRecordCount:
        palaceThemeChainEvidenceDomainCrossReferenceRecords.length,
      theorySourceReferenceRecordCount: theorySourceReferenceRecords.length,
      transformationTopicRecordCount: transformationTopicRecords.length,
      transformationTargetCombinationRecordCount: transformationTargetCombinationRecords.length,
      recordCount:
        starRecords.length +
        patternRecords.length +
        branchRecords.length +
        stemRecords.length +
        elementGateRecords.length +
        palaceRecords.length +
        mainStarPalaceCombinationRecords.length +
        nonMainStarPalaceCombinationRecords.length +
        periodicStarPalaceCombinationRecords.length +
        starPairCombinationRecords.length +
        patternCombinationRelationRecords.length +
        relationshipStructureRecords.length +
        palaceThemeChainRecords.length +
        palaceThemeChainSynthesisTemplateRecords.length +
        palaceThemeChainEvidenceHitRuleRecords.length +
        palaceThemeChainResultThresholdRecords.length +
        palaceThemeChainOutputParagraphTemplateRecords.length +
        palaceThemeChainEvidenceFieldStandardRecords.length +
        palaceThemeChainFieldParagraphReviewMatrixRecords.length +
        palaceThemeChainEvidenceDomainCrossReferenceRecords.length +
        theorySourceReferenceRecords.length +
        transformationTopicRecords.length +
        transformationTargetCombinationRecords.length
    }
  }
}
