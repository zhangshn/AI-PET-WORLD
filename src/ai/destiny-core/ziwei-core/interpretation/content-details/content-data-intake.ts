// Public intake facade: retain existing exports and query reference/copy behavior.
import type {
  ZiweiDataIntakeStagePlan,
  ZiweiExternalDataSourceRecord,
  ZiweiRawIntakeFragmentRecord,
  ZiweiDataTopicMappingRecord,
  ZiweiDataUsabilityScoreRule,
  ZiweiDataAnalysisUsageProfile,
  ZiweiDataIntakeClosureReport,
  ZiweiDataSourceStorageBoundaryProfile,
  ZiweiDataDedupProfile,
  ZiweiDataEntityExtractionProfile,
  ZiweiDataConflictSignalProfile,
  ZiweiDataReviewQueueProfile,
  ZiweiDataCleanedIntakeResultRecord,
  ZiweiDataCleaningPipelineProfile,
  ZiweiDataCleaningPipelineScenarioRecord,
  ZiweiDataDictionaryTopicMappingProfile,
  ZiweiDataDictionaryAdmissionPolicyProfile,
  ZiweiDataDictionaryAdmissionDecisionRecord,
  ZiweiDataCollectionFieldProfile,
  ZiweiDataSourceSeedRecord,
  ZiweiDataCollectionBatchPlan,
  ZiweiDataCollectionAdapterProfile,
  ZiweiDataCollectionExecutorProfile,
  ZiweiDataCollectionExecutionTaskRecord,
  ZiweiDataCollectionSourceRegistrationDraft,
  ZiweiDataCollectionFragmentCaptureInput,
  ZiweiDataCollectionCleaningInputDraft,
  ZiweiDataCollectionReviewQueueItemDraft,
  ZiweiDataCollectionJobDraft,
  ZiweiDataCollectionRunBatchRecord,
  ZiweiDataCollectionJobRunResultDraft,
  ZiweiDataCollectionJobBlockRecord,
  ZiweiDataCollectionAuditRecord,
  ZiweiDataCollectionSourceResultCandidate,
  ZiweiDataCollectionFragmentResultCandidate,
  ZiweiDataCollectionCleanedResultCandidate,
  ZiweiDataCollectionTopicMappingCandidate,
  ZiweiDataCollectionAdmissionDecisionCandidate,
  ZiweiDataCollectionReviewRouteCandidate,
  ZiweiDataCollectionPromotionGateProfile,
  ZiweiDataCollectionPromotionDecisionRecord
} from "./content-data-intake-types"

import {
  ZIWEI_DATA_INTAKE_STAGE_PLANS,
  ZIWEI_DATA_INTAKE_CLOSURE_REPORTS,
  ZIWEI_EXTERNAL_DATA_SOURCE_REGISTRY,
  ZIWEI_DATA_SOURCE_STORAGE_BOUNDARY_PROFILES,
  ZIWEI_DATA_DEDUP_PROFILES,
  ZIWEI_DATA_ENTITY_EXTRACTION_PROFILES,
  ZIWEI_DATA_CONFLICT_SIGNAL_PROFILES,
  ZIWEI_DATA_REVIEW_QUEUE_PROFILES,
  ZIWEI_DATA_CLEANED_INTAKE_RESULT_RECORDS,
  ZIWEI_DATA_CLEANING_PIPELINE_PROFILES,
  ZIWEI_DATA_CLEANING_PIPELINE_SCENARIOS,
  ZIWEI_RAW_INTAKE_FRAGMENT_SLOTS,
  ZIWEI_DATA_TOPIC_MAPPINGS,
  ZIWEI_DATA_DICTIONARY_TOPIC_MAPPING_PROFILES,
  ZIWEI_DATA_USABILITY_SCORE_RULES,
  ZIWEI_DATA_DICTIONARY_ADMISSION_POLICY_PROFILES,
  ZIWEI_DATA_DICTIONARY_ADMISSION_DECISION_RECORDS,
  ZIWEI_DATA_ANALYSIS_USAGE_PROFILES,
  ZIWEI_DATA_COLLECTION_FIELD_PROFILES,
  ZIWEI_DATA_SOURCE_SEED_RECORDS,
  ZIWEI_DATA_COLLECTION_BATCH_PLANS,
  ZIWEI_DATA_COLLECTION_EXECUTOR_PROFILE,
  ZIWEI_DATA_COLLECTION_ADAPTER_PROFILES,
  ZIWEI_DATA_COLLECTION_PROMOTION_GATE_PROFILES
} from "./content-data-intake-catalog"

import {
  ZIWEI_DATA_COLLECTION_EXECUTION_TASK_RECORDS,
  ZIWEI_DATA_COLLECTION_SOURCE_REGISTRATION_DRAFTS,
  ZIWEI_DATA_COLLECTION_FRAGMENT_CAPTURE_INPUTS,
  ZIWEI_DATA_COLLECTION_CLEANING_INPUT_DRAFTS,
  ZIWEI_DATA_COLLECTION_REVIEW_QUEUE_ITEM_DRAFTS,
  ZIWEI_DATA_COLLECTION_JOB_DRAFTS,
  ZIWEI_DATA_COLLECTION_RUN_BATCHES,
  ZIWEI_DATA_COLLECTION_RUN_RESULT_DRAFTS,
  ZIWEI_DATA_COLLECTION_JOB_BLOCK_RECORDS,
  ZIWEI_DATA_COLLECTION_AUDIT_RECORDS,
  ZIWEI_DATA_COLLECTION_SOURCE_RESULT_CANDIDATES,
  ZIWEI_DATA_COLLECTION_FRAGMENT_RESULT_CANDIDATES,
  ZIWEI_DATA_COLLECTION_CLEANED_RESULT_CANDIDATES,
  ZIWEI_DATA_COLLECTION_TOPIC_MAPPING_CANDIDATES,
  ZIWEI_DATA_COLLECTION_ADMISSION_DECISION_CANDIDATES,
  ZIWEI_DATA_COLLECTION_REVIEW_ROUTE_CANDIDATES,
  ZIWEI_DATA_COLLECTION_PROMOTION_DECISION_RECORDS
} from "./content-data-intake-pipeline"

export type {
  ZiweiDataIntakeStage,
  ZiweiDataSourceKind,
  ZiweiDataStoragePolicy,
  ZiweiDataReviewStatus,
  ZiweiDataCollectionAutomationMode,
  ZiweiDataCollectionBatchStatus,
  ZiweiDataIntakePlanStatus,
  ZiweiDataTopicTag,
  ZiweiDataPageVisibility,
  ZiweiDataIntakeStagePlan,
  ZiweiExternalDataSourceRecord,
  ZiweiRawIntakeFragmentRecord,
  ZiweiDataTopicMappingRecord,
  ZiweiDataUsabilityScoreRule,
  ZiweiDataAnalysisUsageProfile,
  ZiweiDataIntakeClosureReport,
  ZiweiDataSourceStorageBoundaryProfile,
  ZiweiDataDedupProfile,
  ZiweiDataEntityExtractionProfile,
  ZiweiDataConflictSignalProfile,
  ZiweiDataReviewQueueProfile,
  ZiweiDataCleanedIntakeResultRecord,
  ZiweiDataCleaningPipelineProfile,
  ZiweiDataCleaningPipelineScenarioRecord,
  ZiweiDataDictionaryTopicMappingProfile,
  ZiweiDataDictionaryAdmissionPolicyProfile,
  ZiweiDataDictionaryAdmissionDecisionRecord,
  ZiweiDataCollectionFieldProfile,
  ZiweiDataSourceSeedRecord,
  ZiweiDataCollectionBatchPlan,
  ZiweiDataCollectionAdapterProfile,
  ZiweiDataCollectionExecutorProfile,
  ZiweiDataCollectionExecutionTaskRecord,
  ZiweiDataCollectionSourceRegistrationDraft,
  ZiweiDataCollectionFragmentCaptureInput,
  ZiweiDataCollectionCleaningInputDraft,
  ZiweiDataCollectionReviewQueueItemDraft,
  ZiweiDataCollectionJobDraft,
  ZiweiDataCollectionRunBatchRecord,
  ZiweiDataCollectionJobRunResultDraft,
  ZiweiDataCollectionJobBlockRecord,
  ZiweiDataCollectionAuditRecord,
  ZiweiDataCollectionSourceResultCandidate,
  ZiweiDataCollectionFragmentResultCandidate,
  ZiweiDataCollectionCleanedResultCandidate,
  ZiweiDataCollectionTopicMappingCandidate,
  ZiweiDataCollectionAdmissionDecisionCandidate,
  ZiweiDataCollectionReviewRouteCandidate,
  ZiweiDataCollectionPromotionGateProfile,
  ZiweiDataCollectionPromotionDecisionRecord
} from "./content-data-intake-types"
export * from "./content-data-intake-catalog"
export * from "./content-data-intake-pipeline"

export function getAllZiweiDataIntakeStagePlans(): ZiweiDataIntakeStagePlan[] {
  return ZIWEI_DATA_INTAKE_STAGE_PLANS
}

export function getAllZiweiDataIntakeClosureReports(): ZiweiDataIntakeClosureReport[] {
  return ZIWEI_DATA_INTAKE_CLOSURE_REPORTS
}

export function getAllZiweiExternalDataSourceRecords(): ZiweiExternalDataSourceRecord[] {
  return ZIWEI_EXTERNAL_DATA_SOURCE_REGISTRY
}

export function getAllZiweiRawIntakeFragmentSlots(): ZiweiRawIntakeFragmentRecord[] {
  return ZIWEI_RAW_INTAKE_FRAGMENT_SLOTS
}

export function getAllZiweiDataTopicMappings(): ZiweiDataTopicMappingRecord[] {
  return ZIWEI_DATA_TOPIC_MAPPINGS
}

export function getAllZiweiDataDictionaryTopicMappingProfiles(): ZiweiDataDictionaryTopicMappingProfile[] {
  return ZIWEI_DATA_DICTIONARY_TOPIC_MAPPING_PROFILES
}

export function getAllZiweiDataUsabilityScoreRules(): ZiweiDataUsabilityScoreRule[] {
  return ZIWEI_DATA_USABILITY_SCORE_RULES
}

export function getAllZiweiDataDictionaryAdmissionPolicyProfiles(): ZiweiDataDictionaryAdmissionPolicyProfile[] {
  return ZIWEI_DATA_DICTIONARY_ADMISSION_POLICY_PROFILES
}

export function getAllZiweiDataDictionaryAdmissionDecisionRecords(): ZiweiDataDictionaryAdmissionDecisionRecord[] {
  return ZIWEI_DATA_DICTIONARY_ADMISSION_DECISION_RECORDS
}

export function getAllZiweiDataAnalysisUsageProfiles(): ZiweiDataAnalysisUsageProfile[] {
  return ZIWEI_DATA_ANALYSIS_USAGE_PROFILES
}

export function getAllZiweiDataCollectionFieldProfiles(): ZiweiDataCollectionFieldProfile[] {
  return ZIWEI_DATA_COLLECTION_FIELD_PROFILES
}

export function getAllZiweiDataSourceSeedRecords(): ZiweiDataSourceSeedRecord[] {
  return ZIWEI_DATA_SOURCE_SEED_RECORDS
}

export function getAllZiweiDataCollectionBatchPlans(): ZiweiDataCollectionBatchPlan[] {
  return ZIWEI_DATA_COLLECTION_BATCH_PLANS
}

export function getAllZiweiDataCollectionAdapterProfiles(): ZiweiDataCollectionAdapterProfile[] {
  return ZIWEI_DATA_COLLECTION_ADAPTER_PROFILES
}

export function getZiweiDataCollectionExecutorProfile(): ZiweiDataCollectionExecutorProfile {
  return ZIWEI_DATA_COLLECTION_EXECUTOR_PROFILE
}

export function getAllZiweiDataCollectionExecutionTaskRecords(): ZiweiDataCollectionExecutionTaskRecord[] {
  return ZIWEI_DATA_COLLECTION_EXECUTION_TASK_RECORDS
}

export function getAllZiweiDataCollectionSourceRegistrationDrafts(): ZiweiDataCollectionSourceRegistrationDraft[] {
  return ZIWEI_DATA_COLLECTION_SOURCE_REGISTRATION_DRAFTS
}

export function getAllZiweiDataCollectionFragmentCaptureInputs(): ZiweiDataCollectionFragmentCaptureInput[] {
  return ZIWEI_DATA_COLLECTION_FRAGMENT_CAPTURE_INPUTS
}

export function getAllZiweiDataCollectionCleaningInputDrafts(): ZiweiDataCollectionCleaningInputDraft[] {
  return ZIWEI_DATA_COLLECTION_CLEANING_INPUT_DRAFTS
}

export function getAllZiweiDataCollectionReviewQueueItemDrafts(): ZiweiDataCollectionReviewQueueItemDraft[] {
  return ZIWEI_DATA_COLLECTION_REVIEW_QUEUE_ITEM_DRAFTS
}

export function getAllZiweiDataCollectionJobDrafts(): ZiweiDataCollectionJobDraft[] {
  return ZIWEI_DATA_COLLECTION_JOB_DRAFTS
}

export function getAllZiweiDataCollectionRunBatches(): ZiweiDataCollectionRunBatchRecord[] {
  return ZIWEI_DATA_COLLECTION_RUN_BATCHES
}

export function getAllZiweiDataCollectionRunResultDrafts(): ZiweiDataCollectionJobRunResultDraft[] {
  return ZIWEI_DATA_COLLECTION_RUN_RESULT_DRAFTS
}

export function getAllZiweiDataCollectionJobBlockRecords(): ZiweiDataCollectionJobBlockRecord[] {
  return ZIWEI_DATA_COLLECTION_JOB_BLOCK_RECORDS
}

export function getAllZiweiDataCollectionAuditRecords(): ZiweiDataCollectionAuditRecord[] {
  return ZIWEI_DATA_COLLECTION_AUDIT_RECORDS
}

export function getAllZiweiDataCollectionSourceResultCandidates(): ZiweiDataCollectionSourceResultCandidate[] {
  return ZIWEI_DATA_COLLECTION_SOURCE_RESULT_CANDIDATES
}

export function getAllZiweiDataCollectionFragmentResultCandidates(): ZiweiDataCollectionFragmentResultCandidate[] {
  return ZIWEI_DATA_COLLECTION_FRAGMENT_RESULT_CANDIDATES
}

export function getAllZiweiDataCollectionCleanedResultCandidates(): ZiweiDataCollectionCleanedResultCandidate[] {
  return ZIWEI_DATA_COLLECTION_CLEANED_RESULT_CANDIDATES
}

export function getAllZiweiDataCollectionTopicMappingCandidates(): ZiweiDataCollectionTopicMappingCandidate[] {
  return ZIWEI_DATA_COLLECTION_TOPIC_MAPPING_CANDIDATES
}

export function getAllZiweiDataCollectionAdmissionDecisionCandidates(): ZiweiDataCollectionAdmissionDecisionCandidate[] {
  return ZIWEI_DATA_COLLECTION_ADMISSION_DECISION_CANDIDATES
}

export function getAllZiweiDataCollectionReviewRouteCandidates(): ZiweiDataCollectionReviewRouteCandidate[] {
  return ZIWEI_DATA_COLLECTION_REVIEW_ROUTE_CANDIDATES
}

export function getAllZiweiDataCollectionPromotionGateProfiles(): ZiweiDataCollectionPromotionGateProfile[] {
  return ZIWEI_DATA_COLLECTION_PROMOTION_GATE_PROFILES
}

export function getAllZiweiDataCollectionPromotionDecisionRecords(): ZiweiDataCollectionPromotionDecisionRecord[] {
  return ZIWEI_DATA_COLLECTION_PROMOTION_DECISION_RECORDS
}

export function getAllZiweiDataSourceStorageBoundaryProfiles(): ZiweiDataSourceStorageBoundaryProfile[] {
  return ZIWEI_DATA_SOURCE_STORAGE_BOUNDARY_PROFILES
}

export function getAllZiweiDataDedupProfiles(): ZiweiDataDedupProfile[] {
  return ZIWEI_DATA_DEDUP_PROFILES
}

export function getAllZiweiDataEntityExtractionProfiles(): ZiweiDataEntityExtractionProfile[] {
  return ZIWEI_DATA_ENTITY_EXTRACTION_PROFILES
}

export function getAllZiweiDataConflictSignalProfiles(): ZiweiDataConflictSignalProfile[] {
  return ZIWEI_DATA_CONFLICT_SIGNAL_PROFILES
}

export function getAllZiweiDataReviewQueueProfiles(): ZiweiDataReviewQueueProfile[] {
  return ZIWEI_DATA_REVIEW_QUEUE_PROFILES
}

export function getAllZiweiDataCleanedIntakeResultRecords(): ZiweiDataCleanedIntakeResultRecord[] {
  return ZIWEI_DATA_CLEANED_INTAKE_RESULT_RECORDS
}

export function getAllZiweiDataCleaningPipelineProfiles(): ZiweiDataCleaningPipelineProfile[] {
  return ZIWEI_DATA_CLEANING_PIPELINE_PROFILES
}

export function getAllZiweiDataCleaningPipelineScenarios(): ZiweiDataCleaningPipelineScenarioRecord[] {
  return ZIWEI_DATA_CLEANING_PIPELINE_SCENARIOS
}
