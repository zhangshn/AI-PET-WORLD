import { checkIntakePolicy } from "./p35-intake-policy-checks.mjs"
import { checkCollection } from "./p35-collection-checks.mjs"
import { createZiweiCheckRequire } from "../lib/ziwei-check-module-loader.mjs"

const require = createZiweiCheckRequire(import.meta.url)

const {
  getAllDestinyCommonReviewQueueProfiles,
  getAllDestinyContentIntakeDirectoryRules,
  getAllDestinyContentIntakeDomainProfiles
} = require("../../src/ai/destiny-core/content-intake/content-intake-contract.ts")

const {
  getAllZiweiDataAnalysisUsageProfiles,
  getAllZiweiDataCleanedIntakeResultRecords,
  getAllZiweiDataCleaningPipelineProfiles,
  getAllZiweiDataCleaningPipelineScenarios,
  getAllZiweiDataCollectionAdapterProfiles,
  getAllZiweiDataCollectionAdmissionDecisionCandidates,
  getAllZiweiDataCollectionAuditRecords,
  getAllZiweiDataCollectionBatchPlans,
  getAllZiweiDataCollectionCleaningInputDrafts,
  getAllZiweiDataCollectionCleanedResultCandidates,
  getAllZiweiDataCollectionExecutionTaskRecords,
  getAllZiweiDataCollectionFragmentCaptureInputs,
  getAllZiweiDataCollectionFragmentResultCandidates,
  getAllZiweiDataCollectionFieldProfiles,
  getAllZiweiDataCollectionJobBlockRecords,
  getAllZiweiDataCollectionJobDrafts,
  getAllZiweiDataCollectionPromotionDecisionRecords,
  getAllZiweiDataCollectionPromotionGateProfiles,
  getAllZiweiDataCollectionReviewQueueItemDrafts,
  getAllZiweiDataCollectionReviewRouteCandidates,
  getAllZiweiDataCollectionRunBatches,
  getAllZiweiDataCollectionRunResultDrafts,
  getAllZiweiDataCollectionSourceResultCandidates,
  getAllZiweiDataCollectionSourceRegistrationDrafts,
  getAllZiweiDataCollectionTopicMappingCandidates,
  getAllZiweiDataConflictSignalProfiles,
  getAllZiweiDataDedupProfiles,
  getAllZiweiDataDictionaryAdmissionDecisionRecords,
  getAllZiweiDataDictionaryAdmissionPolicyProfiles,
  getAllZiweiDataDictionaryTopicMappingProfiles,
  getAllZiweiDataEntityExtractionProfiles,
  getAllZiweiDataIntakeClosureReports,
  getAllZiweiDataIntakeStagePlans,
  getAllZiweiDataReviewQueueProfiles,
  getAllZiweiDataSourceStorageBoundaryProfiles,
  getAllZiweiDataTopicMappings,
  getAllZiweiDataUsabilityScoreRules,
  getAllZiweiDataSourceSeedRecords,
  getZiweiDataCollectionExecutorProfile,
  getAllZiweiExternalDataSourceRecords,
  getAllZiweiRawIntakeFragmentSlots
} = require("../../src/ai/destiny-core/ziwei-core/interpretation/index.ts")

function fail(message) {
  console.error(`[check-p35-data-intake] ${message}`)
  process.exit(1)
}

function assert(condition, message) {
  if (!condition) {
    fail(message)
  }
}

const intake = {
  plans: getAllZiweiDataIntakeStagePlans(),
  closureReports: getAllZiweiDataIntakeClosureReports(),
  analysisUsageProfiles: getAllZiweiDataAnalysisUsageProfiles(),
  collectionFieldProfiles: getAllZiweiDataCollectionFieldProfiles(),
  sourceSeedRecords: getAllZiweiDataSourceSeedRecords(),
  collectionBatchPlans: getAllZiweiDataCollectionBatchPlans(),
  collectionAdapterProfiles: getAllZiweiDataCollectionAdapterProfiles(),
  collectionExecutorProfile: getZiweiDataCollectionExecutorProfile(),
  collectionExecutionTaskRecords: getAllZiweiDataCollectionExecutionTaskRecords(),
  collectionSourceRegistrationDrafts: getAllZiweiDataCollectionSourceRegistrationDrafts(),
  collectionFragmentCaptureInputs: getAllZiweiDataCollectionFragmentCaptureInputs(),
  collectionCleaningInputDrafts: getAllZiweiDataCollectionCleaningInputDrafts(),
  collectionReviewQueueItemDrafts: getAllZiweiDataCollectionReviewQueueItemDrafts(),
  collectionJobDrafts: getAllZiweiDataCollectionJobDrafts(),
  collectionRunBatches: getAllZiweiDataCollectionRunBatches(),
  collectionRunResultDrafts: getAllZiweiDataCollectionRunResultDrafts(),
  collectionJobBlockRecords: getAllZiweiDataCollectionJobBlockRecords(),
  collectionAuditRecords: getAllZiweiDataCollectionAuditRecords(),
  collectionSourceResultCandidates: getAllZiweiDataCollectionSourceResultCandidates(),
  collectionFragmentResultCandidates: getAllZiweiDataCollectionFragmentResultCandidates(),
  collectionCleanedResultCandidates: getAllZiweiDataCollectionCleanedResultCandidates(),
  collectionTopicMappingCandidates: getAllZiweiDataCollectionTopicMappingCandidates(),
  collectionAdmissionDecisionCandidates: getAllZiweiDataCollectionAdmissionDecisionCandidates(),
  collectionReviewRouteCandidates: getAllZiweiDataCollectionReviewRouteCandidates(),
  collectionPromotionGateProfiles: getAllZiweiDataCollectionPromotionGateProfiles(),
  collectionPromotionDecisionRecords: getAllZiweiDataCollectionPromotionDecisionRecords(),
  sources: getAllZiweiExternalDataSourceRecords(),
  fragments: getAllZiweiRawIntakeFragmentSlots(),
  mappings: getAllZiweiDataTopicMappings(),
  dictionaryMappingProfiles: getAllZiweiDataDictionaryTopicMappingProfiles(),
  admissionPolicyProfiles: getAllZiweiDataDictionaryAdmissionPolicyProfiles(),
  admissionDecisionRecords: getAllZiweiDataDictionaryAdmissionDecisionRecords(),
  scoreRules: getAllZiweiDataUsabilityScoreRules(),
  boundaryProfiles: getAllZiweiDataSourceStorageBoundaryProfiles(),
  dedupProfiles: getAllZiweiDataDedupProfiles(),
  entityExtractionProfiles: getAllZiweiDataEntityExtractionProfiles(),
  conflictSignalProfiles: getAllZiweiDataConflictSignalProfiles(),
  ziweiReviewQueueProfiles: getAllZiweiDataReviewQueueProfiles(),
  cleanedResultRecords: getAllZiweiDataCleanedIntakeResultRecords(),
  cleaningPipelineProfiles: getAllZiweiDataCleaningPipelineProfiles(),
  cleaningPipelineScenarios: getAllZiweiDataCleaningPipelineScenarios(),
  destinyDomainProfiles: getAllDestinyContentIntakeDomainProfiles(),
  commonReviewQueueProfiles: getAllDestinyCommonReviewQueueProfiles(),
  directoryRules: getAllDestinyContentIntakeDirectoryRules(),
}

const policy = checkIntakePolicy(intake, assert)
checkCollection(intake, policy, assert)

console.log(
  [
    "[check-p35-data-intake] passed",
    `plans=${intake.plans.length}`,
    `closures=${intake.closureReports.length}`,
    `analysisUsage=${intake.analysisUsageProfiles.length}`,
    `collectionFields=${intake.collectionFieldProfiles.length}`,
    `sourceSeeds=${intake.sourceSeedRecords.length}`,
    `collectionBatches=${intake.collectionBatchPlans.length}`,
    `collectionAdapters=${intake.collectionAdapterProfiles.length}`,
    `collectionTasks=${intake.collectionExecutionTaskRecords.length}`,
    `collectionRegistrations=${intake.collectionSourceRegistrationDrafts.length}`,
    `collectionCaptures=${intake.collectionFragmentCaptureInputs.length}`,
    `collectionCleaningInputs=${intake.collectionCleaningInputDrafts.length}`,
    `collectionReviewItems=${intake.collectionReviewQueueItemDrafts.length}`,
    `collectionJobs=${intake.collectionJobDrafts.length}`,
    `collectionRuns=${intake.collectionRunBatches.length}`,
    `collectionRunResults=${intake.collectionRunResultDrafts.length}`,
    `collectionBlocks=${intake.collectionJobBlockRecords.length}`,
    `collectionAudits=${intake.collectionAuditRecords.length}`,
    `collectionSourceCandidates=${intake.collectionSourceResultCandidates.length}`,
    `collectionFragmentCandidates=${intake.collectionFragmentResultCandidates.length}`,
    `collectionCleanedCandidates=${intake.collectionCleanedResultCandidates.length}`,
    `collectionTopicCandidates=${intake.collectionTopicMappingCandidates.length}`,
    `collectionAdmissionCandidates=${intake.collectionAdmissionDecisionCandidates.length}`,
    `collectionReviewRouteCandidates=${intake.collectionReviewRouteCandidates.length}`,
    `collectionPromotionGates=${intake.collectionPromotionGateProfiles.length}`,
    `collectionPromotionDecisions=${intake.collectionPromotionDecisionRecords.length}`,
    `sources=${intake.sources.length}`,
    `fragments=${intake.fragments.length}`,
    `mappings=${intake.mappings.length}`,
    `dictionaryMappings=${intake.dictionaryMappingProfiles.length}`,
    `admissionPolicies=${intake.admissionPolicyProfiles.length}`,
    `admissionDecisions=${intake.admissionDecisionRecords.length}`,
    `boundaryProfiles=${intake.boundaryProfiles.length}`,
    `dedupProfiles=${intake.dedupProfiles.length}`,
    `entityProfiles=${intake.entityExtractionProfiles.length}`,
    `cleanedResults=${intake.cleanedResultRecords.length}`,
    `pipelines=${intake.cleaningPipelineProfiles.length}`,
    `scenarios=${intake.cleaningPipelineScenarios.length}`,
    `conflictSignals=${intake.conflictSignalProfiles.length}`,
    `reviewQueues=${intake.ziweiReviewQueueProfiles.length + intake.commonReviewQueueProfiles.length}`,
    `directoryRules=${intake.directoryRules.length}`,
    `scoreRules=${intake.scoreRules.length}`
  ].join(" ")
)
