// Domain aliases and intake record shapes; shared source contracts remain authoritative.
import type {
  DestinyCleanedIntakeResultRecord,
  DestinyCleaningPipelineProfile,
  DestinyCleaningPipelineScenarioRecord,
  DestinyCollectionBatchPlan,
  DestinyCollectionFieldProfile,
  DestinyCollectionAdapterKind,
  DestinyCollectionAdapterProfile,
  DestinyCollectionAdmissionDecisionCandidate,
  DestinyCollectionAutomationMode,
  DestinyCollectionBatchStatus,
  DestinyCollectionCleaningInputDraft,
  DestinyCollectionCleanedResultCandidate,
  DestinyCollectionExecutionTaskRecord,
  DestinyCollectionExecutorProfile,
  DestinyCollectionFragmentCaptureInput,
  DestinyCollectionFragmentResultCandidate,
  DestinyCollectionJobDraft,
  DestinyCollectionAuditRecord,
  DestinyCollectionJobBlockRecord,
  DestinyCollectionJobRunResultDraft,
  DestinyCollectionPromotionDecisionRecord,
  DestinyCollectionPromotionGateProfile,
  DestinyCollectionRequestMode,
  DestinyCollectionReviewQueueItemDraft,
  DestinyCollectionReviewRouteCandidate,
  DestinyCollectionRunBatchRecord,
  DestinyCollectionSourceResultCandidate,
  DestinyCollectionSourceRegistrationDraft,
  DestinyCollectionTopicMappingCandidate,
  DestinyConflictSignalProfile,
  DestinyDataDedupProfile,
  DestinyDictionaryAdmissionDecisionRecord,
  DestinyDictionaryAdmissionPolicyProfile,
  DestinyDictionaryAdmissionStatus,
  DestinyEntityExtractionProfile,
  DestinyReviewQueueProfile,
  DestinyReviewStatus,
  DestinySourceKind,
  DestinySourceSeedRecord,
  DestinySourceStorageBoundaryProfile,
  DestinyStoragePolicy,
  DestinyTopicMappingProfile
} from "../../../content-intake/content-intake-contract"

export type ZiweiDataIntakeStage =
  | "P35-A"
  | "P35-B"
  | "P35-C"
  | "P35-D"
  | "P35-E"
  | "P35-F"

export type ZiweiDataSourceKind = Extract<
  DestinySourceKind,
  | "classic-public-domain"
  | "classic-index"
  | "university-library-catalog"
  | "modern-book-metadata"
  | "website-metadata"
  | "video-metadata"
  | "software-reference-metadata"
  | "forum-thread-metadata"
  | "manual-sample"
  | "project-original"
>

export type ZiweiDataStoragePolicy = DestinyStoragePolicy

export type ZiweiDataReviewStatus = DestinyReviewStatus

export type ZiweiDataCollectionAutomationMode = DestinyCollectionAutomationMode

export type ZiweiDataCollectionBatchStatus = DestinyCollectionBatchStatus

export type ZiweiDataIntakePlanStatus =
  | "completed"
  | "active"
  | "queued"

export type ZiweiDataTopicTag =
  | "star"
  | "palace"
  | "branch"
  | "stem"
  | "element-gate"
  | "pattern"
  | "transformation"
  | "brightness"
  | "dynamic-flow"
  | "relationship"
  | "sample"
  | "storage-boundary"

export type ZiweiDataPageVisibility =
  | "dictionary-only"
  | "chart-hit-only"
  | "review-panel"
  | "hidden"

export interface ZiweiDataIntakeStagePlan {
  stage: ZiweiDataIntakeStage
  title: string
  status: ZiweiDataIntakePlanStatus
  goal: string
  deliverables: string[]
  acceptanceChecks: string[]
}

export interface ZiweiExternalDataSourceRecord {
  sourceId: string
  sourceKind: ZiweiDataSourceKind
  title: string
  locator: string
  authorOrPublisher: string
  versionOrDate: string
  storagePolicy: ZiweiDataStoragePolicy
  allowedStorage: string[]
  blockedStorage: string[]
  topicTags: ZiweiDataTopicTag[]
  reliabilityHint: "high" | "medium" | "low" | "unknown"
  reviewStatus: ZiweiDataReviewStatus
}

export interface ZiweiRawIntakeFragmentRecord {
  fragmentId: string
  sourceId: string
  topicTags: ZiweiDataTopicTag[]
  sourceLocator: string
  originalTextStoragePolicy: "none" | "short-quote-only" | "user-owned"
  normalizedSummary: string
  extractedEntities: string[]
  dedupKey: string
  reviewStatus: ZiweiDataReviewStatus
  rejectionReason: string | null
}

export interface ZiweiDataTopicMappingRecord {
  mappingId: string
  topicTag: ZiweiDataTopicTag
  targetDictionaryLayer: string
  acceptedSourceKinds: ZiweiDataSourceKind[]
  requiredFields: string[]
  usageBoundary: string[]
}

export interface ZiweiDataUsabilityScoreRule {
  ruleId: string
  label: string
  scoreDelta: number
  appliesWhen: string[]
}

export interface ZiweiDataAnalysisUsageProfile {
  usageId: string
  label: string
  inputAdmissionStatuses: DestinyDictionaryAdmissionStatus[]
  targetDictionaryLayers: string[]
  analysisFields: string[]
  pageVisibility: ZiweiDataPageVisibility
  chartHitRequirement: string[]
  requiredSourceTrace: string[]
  forbiddenUse: string[]
  outputRefs: string[]
}

export interface ZiweiDataIntakeClosureReport {
  stage: ZiweiDataIntakeStage
  status: "completed"
  closedScope: string[]
  acceptanceEvidence: string[]
  remainingBoundary: string[]
  nextStage: ZiweiDataIntakeStage
  validationCommands: string[]
}

export type ZiweiDataSourceStorageBoundaryProfile = DestinySourceStorageBoundaryProfile

export type ZiweiDataDedupProfile = DestinyDataDedupProfile

export type ZiweiDataEntityExtractionProfile = DestinyEntityExtractionProfile

export type ZiweiDataConflictSignalProfile = DestinyConflictSignalProfile

export type ZiweiDataReviewQueueProfile = DestinyReviewQueueProfile

export type ZiweiDataCleanedIntakeResultRecord = DestinyCleanedIntakeResultRecord

export type ZiweiDataCleaningPipelineProfile = DestinyCleaningPipelineProfile

export type ZiweiDataCleaningPipelineScenarioRecord = DestinyCleaningPipelineScenarioRecord

export type ZiweiDataDictionaryTopicMappingProfile = DestinyTopicMappingProfile & {
  domain: "ziwei"
  topicTag: ZiweiDataTopicTag
  sourceKinds: ZiweiDataSourceKind[]
}

export type ZiweiDataDictionaryAdmissionPolicyProfile = DestinyDictionaryAdmissionPolicyProfile & {
  domain: "ziwei"
}

export type ZiweiDataDictionaryAdmissionDecisionRecord = DestinyDictionaryAdmissionDecisionRecord & {
  domain: "ziwei"
}

export type ZiweiDataCollectionFieldProfile = DestinyCollectionFieldProfile

export type ZiweiDataSourceSeedRecord = DestinySourceSeedRecord & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
  topicTags: ZiweiDataTopicTag[]
}

export type ZiweiDataCollectionBatchPlan = DestinyCollectionBatchPlan & {
  domain: "ziwei"
  sourceKinds: ZiweiDataSourceKind[]
  topicTags: ZiweiDataTopicTag[]
}

export type ZiweiDataCollectionAdapterProfile = DestinyCollectionAdapterProfile & {
  domain: "ziwei"
  sourceKinds: ZiweiDataSourceKind[]
}

export type ZiweiDataCollectionExecutorProfile = DestinyCollectionExecutorProfile & {
  domain: "ziwei"
}

export type ZiweiDataCollectionExecutionTaskRecord = DestinyCollectionExecutionTaskRecord & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
}

export type ZiweiDataCollectionSourceRegistrationDraft = DestinyCollectionSourceRegistrationDraft & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
}

export type ZiweiDataCollectionFragmentCaptureInput = DestinyCollectionFragmentCaptureInput & {
  domain: "ziwei"
  topicTags: ZiweiDataTopicTag[]
}

export type ZiweiDataCollectionCleaningInputDraft = DestinyCollectionCleaningInputDraft & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
  topicTags: ZiweiDataTopicTag[]
}

export type ZiweiDataCollectionReviewQueueItemDraft = DestinyCollectionReviewQueueItemDraft & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
}

export type ZiweiDataCollectionJobDraft = DestinyCollectionJobDraft & {
  domain: "ziwei"
  adapterKind: DestinyCollectionAdapterKind
  sourceKind: ZiweiDataSourceKind
  requestMode: DestinyCollectionRequestMode
}

export type ZiweiDataCollectionRunBatchRecord = DestinyCollectionRunBatchRecord & {
  domain: "ziwei"
}

export type ZiweiDataCollectionJobRunResultDraft = DestinyCollectionJobRunResultDraft & {
  domain: "ziwei"
}

export type ZiweiDataCollectionJobBlockRecord = DestinyCollectionJobBlockRecord & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
}

export type ZiweiDataCollectionAuditRecord = DestinyCollectionAuditRecord & {
  domain: "ziwei"
}

export type ZiweiDataCollectionSourceResultCandidate = DestinyCollectionSourceResultCandidate & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
}

export type ZiweiDataCollectionFragmentResultCandidate = DestinyCollectionFragmentResultCandidate & {
  domain: "ziwei"
  topicTags: ZiweiDataTopicTag[]
}

export type ZiweiDataCollectionCleanedResultCandidate = DestinyCollectionCleanedResultCandidate & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
  topicTags: ZiweiDataTopicTag[]
}

export type ZiweiDataCollectionTopicMappingCandidate = DestinyCollectionTopicMappingCandidate & {
  domain: "ziwei"
  topicTags: ZiweiDataTopicTag[]
}

export type ZiweiDataCollectionAdmissionDecisionCandidate = DestinyCollectionAdmissionDecisionCandidate & {
  domain: "ziwei"
}

export type ZiweiDataCollectionReviewRouteCandidate = DestinyCollectionReviewRouteCandidate & {
  domain: "ziwei"
}

export type ZiweiDataCollectionPromotionGateProfile = DestinyCollectionPromotionGateProfile & {
  domain: "ziwei"
}

export type ZiweiDataCollectionPromotionDecisionRecord = DestinyCollectionPromotionDecisionRecord & {
  domain: "ziwei"
  sourceKind: ZiweiDataSourceKind
}
