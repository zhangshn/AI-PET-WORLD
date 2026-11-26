// Derive existing collection candidates from registered templates; no network or persistence.
import type {
  DestinyCollectionExecutionTaskStatus,
  DestinyCollectionLandingCandidateStatus,
  DestinyCollectionPromotionDecision,
  DestinyCollectionPromotionTargetKind,
  DestinyDictionaryAdmissionStatus
} from "../../../content-intake/content-intake-contract"

import type {
  ZiweiDataCollectionBatchStatus,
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
  ZiweiDataCollectionPromotionDecisionRecord
} from "./content-data-intake-types"

import {
  ZIWEI_DATA_DEDUP_PROFILES,
  ZIWEI_DATA_CONFLICT_SIGNAL_PROFILES,
  ZIWEI_DATA_DICTIONARY_TOPIC_MAPPING_PROFILES,
  ZIWEI_DATA_SOURCE_SEED_RECORDS,
  ZIWEI_DATA_COLLECTION_BATCH_PLANS,
  ZIWEI_DATA_COLLECTION_ADAPTER_PROFILES,
  ZIWEI_DATA_COLLECTION_PROMOTION_GATE_PROFILES
} from "./content-data-intake-catalog"

function resolveZiweiCollectionTaskStatus(
  batchStatus: ZiweiDataCollectionBatchStatus
): DestinyCollectionExecutionTaskStatus {
  if (batchStatus === "ready" || batchStatus === "running") {
    return "ready"
  }

  if (batchStatus === "closed") {
    return "completed"
  }

  if (batchStatus === "paused") {
    return "blocked"
  }

  return "queued"
}

function buildZiweiDataCollectionExecutionTasks(): ZiweiDataCollectionExecutionTaskRecord[] {
  const sourceSeedById = new Map(ZIWEI_DATA_SOURCE_SEED_RECORDS.map((seed) => [seed.seedId, seed]))

  return ZIWEI_DATA_COLLECTION_BATCH_PLANS.flatMap((batch) =>
    batch.sourceSeedIds.map((sourceSeedId) => {
      const seed = sourceSeedById.get(sourceSeedId)

      if (!seed) {
        throw new Error(`Missing ziwei collection source seed: ${sourceSeedId}`)
      }

      return {
        taskId: `${batch.batchId}.${seed.seedId.replace("p35.seed.", "task.")}`,
        domain: "ziwei",
        batchId: batch.batchId,
        sourceSeedId: seed.seedId,
        sourceKind: seed.sourceKind,
        automationMode: batch.automationMode,
        status: resolveZiweiCollectionTaskStatus(batch.status),
        stepKind: "register-source",
        nextStepKind: "capture-fragment",
        requiredFieldIds: batch.requiredFieldIds,
        allowedCaptureFields: seed.allowedCaptureFields,
        forbiddenCaptureFields: seed.forbiddenCaptureFields,
        expectedOutputs: batch.expectedOutputs,
        storageGuardrails: batch.storageGuardrails,
        reviewQueueId: seed.reviewQueueId,
        auditTrail: [
          `batch:${batch.batchId}`,
          `seed:${seed.seedId}`,
          `pipeline:${seed.handoffPipelineId}`,
          "must-pass:p35-a-to-p35-f"
        ]
      }
    })
  )
}

export const ZIWEI_DATA_COLLECTION_EXECUTION_TASK_RECORDS: ZiweiDataCollectionExecutionTaskRecord[] =
  buildZiweiDataCollectionExecutionTasks()

function buildZiweiDataCollectionSourceRegistrationDrafts(): ZiweiDataCollectionSourceRegistrationDraft[] {
  const sourceSeedById = new Map(ZIWEI_DATA_SOURCE_SEED_RECORDS.map((seed) => [seed.seedId, seed]))

  return ZIWEI_DATA_COLLECTION_EXECUTION_TASK_RECORDS.map((task) => {
    const seed = sourceSeedById.get(task.sourceSeedId)

    if (!seed) {
      throw new Error(`Missing ziwei collection source seed: ${task.sourceSeedId}`)
    }

    return {
      registrationId: `${task.taskId}.source-registration`,
      domain: "ziwei",
      taskId: task.taskId,
      sourceSeedId: seed.seedId,
      sourceKind: seed.sourceKind,
      locatorTemplate: seed.locatorTemplate,
      storagePolicy: seed.storagePolicy,
      requiredFieldIds: task.requiredFieldIds,
      allowedCaptureFields: task.allowedCaptureFields,
      forbiddenCaptureFields: task.forbiddenCaptureFields,
      status: "queued",
      auditTrail: [...task.auditTrail, "draft:source-registration"]
    }
  })
}

export const ZIWEI_DATA_COLLECTION_SOURCE_REGISTRATION_DRAFTS: ZiweiDataCollectionSourceRegistrationDraft[] =
  buildZiweiDataCollectionSourceRegistrationDrafts()

function buildZiweiDataCollectionFragmentCaptureInputs(): ZiweiDataCollectionFragmentCaptureInput[] {
  const sourceSeedById = new Map(ZIWEI_DATA_SOURCE_SEED_RECORDS.map((seed) => [seed.seedId, seed]))

  return ZIWEI_DATA_COLLECTION_EXECUTION_TASK_RECORDS.map((task) => {
    const seed = sourceSeedById.get(task.sourceSeedId)

    if (!seed) {
      throw new Error(`Missing ziwei collection source seed: ${task.sourceSeedId}`)
    }

    return {
      captureInputId: `${task.taskId}.fragment-capture`,
      domain: "ziwei",
      taskId: task.taskId,
      sourceRegistrationId: `${task.taskId}.source-registration`,
      captureStage: "fragment-capture",
      storagePolicy: seed.storagePolicy,
      topicTags: seed.topicTags,
      allowedCaptureFields: task.allowedCaptureFields,
      forbiddenCaptureFields: task.forbiddenCaptureFields,
      expectedEntityKinds: seed.expectedEntityKinds,
      guardrails: task.storageGuardrails
    }
  })
}

export const ZIWEI_DATA_COLLECTION_FRAGMENT_CAPTURE_INPUTS: ZiweiDataCollectionFragmentCaptureInput[] =
  buildZiweiDataCollectionFragmentCaptureInputs()

function buildZiweiDataCollectionCleaningInputDrafts(): ZiweiDataCollectionCleaningInputDraft[] {
  const sourceSeedById = new Map(ZIWEI_DATA_SOURCE_SEED_RECORDS.map((seed) => [seed.seedId, seed]))
  const dedupHintFields = ZIWEI_DATA_DEDUP_PROFILES.flatMap((profile) => profile.normalizedFields)
  const conflictCheckIds = ZIWEI_DATA_CONFLICT_SIGNAL_PROFILES.map((profile) => profile.signalId)

  return ZIWEI_DATA_COLLECTION_EXECUTION_TASK_RECORDS.map((task) => {
    const seed = sourceSeedById.get(task.sourceSeedId)

    if (!seed) {
      throw new Error(`Missing ziwei collection source seed: ${task.sourceSeedId}`)
    }

    return {
      cleaningInputId: `${task.taskId}.cleaning-input`,
      domain: "ziwei",
      taskId: task.taskId,
      sourceRegistrationId: `${task.taskId}.source-registration`,
      captureInputId: `${task.taskId}.fragment-capture`,
      pipelineId: seed.handoffPipelineId,
      sourceKind: seed.sourceKind,
      topicTags: seed.topicTags,
      normalizedFieldTargets: task.requiredFieldIds,
      dedupHintFields: Array.from(new Set(dedupHintFields)),
      conflictCheckIds,
      expectedOutputs: task.expectedOutputs
    }
  })
}

export const ZIWEI_DATA_COLLECTION_CLEANING_INPUT_DRAFTS: ZiweiDataCollectionCleaningInputDraft[] =
  buildZiweiDataCollectionCleaningInputDrafts()

function buildZiweiDataCollectionReviewQueueItemDrafts(): ZiweiDataCollectionReviewQueueItemDraft[] {
  const sourceSeedById = new Map(ZIWEI_DATA_SOURCE_SEED_RECORDS.map((seed) => [seed.seedId, seed]))
  const batchById = new Map(ZIWEI_DATA_COLLECTION_BATCH_PLANS.map((batch) => [batch.batchId, batch]))

  return ZIWEI_DATA_COLLECTION_EXECUTION_TASK_RECORDS.flatMap((task) => {
    if (!task.reviewQueueId) {
      return []
    }

    const seed = sourceSeedById.get(task.sourceSeedId)
    const batch = batchById.get(task.batchId)

    if (!seed || !batch) {
      throw new Error(`Missing ziwei collection review source or batch for task: ${task.taskId}`)
    }

    return [
      {
        reviewItemId: `${task.taskId}.review-item`,
        domain: "ziwei",
        taskId: task.taskId,
        reviewQueueId: task.reviewQueueId,
        sourceKind: seed.sourceKind,
        trigger: task.status === "queued" ? "batch-not-ready" : "post-cleaning-gate",
        requiredReviewFields: task.requiredFieldIds,
        promotionCriteria: batch.reviewGates,
        blockingSignals: task.forbiddenCaptureFields,
        auditTrail: [...task.auditTrail, `review:${task.reviewQueueId}`]
      }
    ]
  })
}

export const ZIWEI_DATA_COLLECTION_REVIEW_QUEUE_ITEM_DRAFTS: ZiweiDataCollectionReviewQueueItemDraft[] =
  buildZiweiDataCollectionReviewQueueItemDrafts()

function buildZiweiDataCollectionJobDrafts(): ZiweiDataCollectionJobDraft[] {
  const adapterBySourceKind = new Map(
    ZIWEI_DATA_COLLECTION_ADAPTER_PROFILES.flatMap((adapter) =>
      adapter.sourceKinds.map((sourceKind) => [sourceKind, adapter] as const)
    )
  )
  const registrationByTaskId = new Map(ZIWEI_DATA_COLLECTION_SOURCE_REGISTRATION_DRAFTS.map((item) => [item.taskId, item]))
  const captureInputByTaskId = new Map(ZIWEI_DATA_COLLECTION_FRAGMENT_CAPTURE_INPUTS.map((item) => [item.taskId, item]))
  const cleaningInputByTaskId = new Map(ZIWEI_DATA_COLLECTION_CLEANING_INPUT_DRAFTS.map((item) => [item.taskId, item]))

  return ZIWEI_DATA_COLLECTION_EXECUTION_TASK_RECORDS.map((task) => {
    const adapter = adapterBySourceKind.get(task.sourceKind)
    const registration = registrationByTaskId.get(task.taskId)
    const captureInput = captureInputByTaskId.get(task.taskId)
    const cleaningInput = cleaningInputByTaskId.get(task.taskId)

    if (!adapter || !registration || !captureInput || !cleaningInput) {
      throw new Error(`Missing ziwei collection job dependency for task: ${task.taskId}`)
    }

    const blockReasons = [
      ...(adapter.allowedStoragePolicies.includes(registration.storagePolicy) ? [] : ["storage-policy-not-allowed"]),
      ...(task.status === "blocked" ? ["task-blocked"] : []),
      ...(task.status === "completed" ? ["task-already-completed"] : [])
    ]

    return {
      jobId: `${task.taskId}.collection-job`,
      domain: "ziwei",
      adapterId: adapter.adapterId,
      adapterKind: adapter.adapterKind,
      taskId: task.taskId,
      sourceRegistrationId: registration.registrationId,
      captureInputId: captureInput.captureInputId,
      cleaningInputId: cleaningInput.cleaningInputId,
      sourceKind: task.sourceKind,
      storagePolicy: registration.storagePolicy,
      requestMode: adapter.requestMode,
      locatorTemplate: registration.locatorTemplate,
      allowedCaptureFields: captureInput.allowedCaptureFields,
      forbiddenCaptureFields: captureInput.forbiddenCaptureFields,
      expectedOutputs: task.expectedOutputs,
      guardrails: [...adapter.guardrails, ...task.storageGuardrails],
      reviewQueueId: task.reviewQueueId,
      status: blockReasons.length > 0 ? "blocked" : task.status === "ready" ? "ready" : "draft",
      blockReasons,
      auditTrail: [...task.auditTrail, `adapter:${adapter.adapterId}`, `request-mode:${adapter.requestMode}`]
    }
  })
}

export const ZIWEI_DATA_COLLECTION_JOB_DRAFTS: ZiweiDataCollectionJobDraft[] =
  buildZiweiDataCollectionJobDrafts()

function buildZiweiDataCollectionRunBatches(): ZiweiDataCollectionRunBatchRecord[] {
  const readyJobIds = ZIWEI_DATA_COLLECTION_JOB_DRAFTS.filter((job) => job.status === "ready").map((job) => job.jobId)
  const draftJobIds = ZIWEI_DATA_COLLECTION_JOB_DRAFTS.filter((job) => job.status === "draft").map((job) => job.jobId)
  const blockedJobIds = ZIWEI_DATA_COLLECTION_JOB_DRAFTS.filter((job) => job.status === "blocked").map((job) => job.jobId)

  return [
    {
      runBatchId: "p35.collection-run.ziwei-v1",
      domain: "ziwei",
      label: "紫微资料采集运行批次 v1",
      jobIds: ZIWEI_DATA_COLLECTION_JOB_DRAFTS.map((job) => job.jobId),
      readyJobIds,
      draftJobIds,
      blockedJobIds,
      status: blockedJobIds.length > 0 ? "blocked" : draftJobIds.length > 0 ? "partial-ready" : "ready",
      guardrails: [
        "运行器只执行 job 草案，不直接写入解释正文。",
        "metadata-only job 禁止采集正文、扫描图、截图、受限影像和软件版式。",
        "own-summary-only job 只能输出项目自有摘要。",
        "所有输出必须继续进入清洗、主题映射、入库门禁和复核。"
      ],
      nextAction: "ready job 可交给适配器执行；draft job 等待对应批次转为 ready。",
      auditTrail: ["executor:p35.collection-executor.ziwei-v1", "jobs:7", "runner:no-network-side-effect"]
    }
  ]
}

export const ZIWEI_DATA_COLLECTION_RUN_BATCHES: ZiweiDataCollectionRunBatchRecord[] =
  buildZiweiDataCollectionRunBatches()

function resolveZiweiRunResultStatus(jobStatus: ZiweiDataCollectionJobDraft["status"]): ZiweiDataCollectionJobRunResultDraft["status"] {
  if (jobStatus === "ready") {
    return "ready-to-run"
  }

  if (jobStatus === "blocked") {
    return "blocked"
  }

  return "waiting"
}

function buildZiweiDataCollectionRunResultDrafts(): ZiweiDataCollectionJobRunResultDraft[] {
  const runBatch = ZIWEI_DATA_COLLECTION_RUN_BATCHES[0]

  return ZIWEI_DATA_COLLECTION_JOB_DRAFTS.map((job) => ({
    runResultId: `${job.jobId}.run-result`,
    domain: "ziwei",
    runBatchId: runBatch.runBatchId,
    jobId: job.jobId,
    adapterId: job.adapterId,
    requestMode: job.requestMode,
    status: resolveZiweiRunResultStatus(job.status),
    producedDraftRefs: [
      job.sourceRegistrationId,
      job.captureInputId,
      job.cleaningInputId,
      ...(job.reviewQueueId ? [job.reviewQueueId] : [])
    ],
    expectedOutputs: job.expectedOutputs,
    nextAction: job.status === "ready" ? "execute-adapter" : job.status === "blocked" ? "resolve-block" : "wait-for-batch-ready",
    auditTrail: [...job.auditTrail, `run-batch:${runBatch.runBatchId}`]
  }))
}

export const ZIWEI_DATA_COLLECTION_RUN_RESULT_DRAFTS: ZiweiDataCollectionJobRunResultDraft[] =
  buildZiweiDataCollectionRunResultDrafts()

function buildZiweiDataCollectionJobBlockRecords(): ZiweiDataCollectionJobBlockRecord[] {
  const runBatch = ZIWEI_DATA_COLLECTION_RUN_BATCHES[0]
  const adapterById = new Map(ZIWEI_DATA_COLLECTION_ADAPTER_PROFILES.map((adapter) => [adapter.adapterId, adapter]))

  return ZIWEI_DATA_COLLECTION_JOB_DRAFTS.map((job) => {
    const adapter = adapterById.get(job.adapterId)

    if (!adapter) {
      throw new Error(`Missing ziwei collection adapter for job: ${job.jobId}`)
    }

    return {
      blockRecordId: `${job.jobId}.block-record`,
      domain: "ziwei",
      runBatchId: runBatch.runBatchId,
      jobId: job.jobId,
      status: job.blockReasons.length > 0 ? "blocked" : "clear",
      sourceKind: job.sourceKind,
      requestMode: job.requestMode,
      blockReasons: job.blockReasons,
      blockedOperations: adapter.blockedOperations,
      forbiddenCaptureFields: job.forbiddenCaptureFields,
      resolutionPath: job.blockReasons.length > 0
        ? ["修正来源种子或适配器存储策略", "重新生成 job 草案", "重新进入 P35 检查"]
        : ["无阻断，继续按 job 状态等待或执行"],
      auditTrail: [...job.auditTrail, `block-check:${adapter.adapterId}`]
    }
  })
}

export const ZIWEI_DATA_COLLECTION_JOB_BLOCK_RECORDS: ZiweiDataCollectionJobBlockRecord[] =
  buildZiweiDataCollectionJobBlockRecords()

function buildZiweiDataCollectionAuditRecords(): ZiweiDataCollectionAuditRecord[] {
  const runBatch = ZIWEI_DATA_COLLECTION_RUN_BATCHES[0]
  const batchAudit: ZiweiDataCollectionAuditRecord = {
    auditRecordId: `${runBatch.runBatchId}.audit`,
    domain: "ziwei",
    runBatchId: runBatch.runBatchId,
    subjectKind: "run-batch",
    subjectId: runBatch.runBatchId,
    passedChecks: ["job-count", "ready-draft-split", "no-network-side-effect", "guardrails-present"],
    failedChecks: runBatch.blockedJobIds.length > 0 ? ["blocked-jobs-present"] : [],
    outputRefs: [runBatch.runBatchId],
    auditTrail: runBatch.auditTrail
  }

  const jobAudits = ZIWEI_DATA_COLLECTION_JOB_DRAFTS.map((job): ZiweiDataCollectionAuditRecord => ({
    auditRecordId: `${job.jobId}.audit`,
    domain: "ziwei",
    runBatchId: runBatch.runBatchId,
    subjectKind: "collection-job",
    subjectId: job.jobId,
    passedChecks: ["adapter-bound", "source-registration-bound", "capture-input-bound", "cleaning-input-bound", "forbidden-fields-kept"],
    failedChecks: job.blockReasons,
    outputRefs: [job.sourceRegistrationId, job.captureInputId, job.cleaningInputId],
    auditTrail: job.auditTrail
  }))

  return [batchAudit, ...jobAudits]
}

export const ZIWEI_DATA_COLLECTION_AUDIT_RECORDS: ZiweiDataCollectionAuditRecord[] =
  buildZiweiDataCollectionAuditRecords()

function resolveZiweiLandingCandidateStatus(
  runResultStatus: ZiweiDataCollectionJobRunResultDraft["status"]
): DestinyCollectionLandingCandidateStatus {
  if (runResultStatus === "ready-to-run" || runResultStatus === "completed") {
    return "candidate-ready"
  }

  if (runResultStatus === "blocked") {
    return "blocked"
  }

  return "waiting-for-run"
}

function buildZiweiDataCollectionSourceResultCandidates(): ZiweiDataCollectionSourceResultCandidate[] {
  const jobById = new Map(ZIWEI_DATA_COLLECTION_JOB_DRAFTS.map((job) => [job.jobId, job]))

  return ZIWEI_DATA_COLLECTION_RUN_RESULT_DRAFTS.map((runResult) => {
    const job = jobById.get(runResult.jobId)

    if (!job) {
      throw new Error(`Missing ziwei collection job for run result: ${runResult.runResultId}`)
    }

    return {
      sourceResultId: `${runResult.jobId}.source-result`,
      domain: "ziwei",
      runResultId: runResult.runResultId,
      jobId: job.jobId,
      sourceRegistrationId: job.sourceRegistrationId,
      sourceKind: job.sourceKind,
      locatorTemplate: job.locatorTemplate,
      storagePolicy: job.storagePolicy,
      status: resolveZiweiLandingCandidateStatus(runResult.status),
      auditTrail: [...runResult.auditTrail, "landing:source-result"]
    }
  })
}

export const ZIWEI_DATA_COLLECTION_SOURCE_RESULT_CANDIDATES: ZiweiDataCollectionSourceResultCandidate[] =
  buildZiweiDataCollectionSourceResultCandidates()

function buildZiweiDataCollectionFragmentResultCandidates(): ZiweiDataCollectionFragmentResultCandidate[] {
  const sourceResultByJobId = new Map(ZIWEI_DATA_COLLECTION_SOURCE_RESULT_CANDIDATES.map((item) => [item.jobId, item]))
  const captureInputById = new Map(ZIWEI_DATA_COLLECTION_FRAGMENT_CAPTURE_INPUTS.map((item) => [item.captureInputId, item]))

  return ZIWEI_DATA_COLLECTION_JOB_DRAFTS.map((job) => {
    const sourceResult = sourceResultByJobId.get(job.jobId)
    const captureInput = captureInputById.get(job.captureInputId)

    if (!sourceResult || !captureInput) {
      throw new Error(`Missing ziwei fragment result dependency for job: ${job.jobId}`)
    }

    return {
      fragmentResultId: `${job.jobId}.fragment-result`,
      domain: "ziwei",
      sourceResultId: sourceResult.sourceResultId,
      captureInputId: captureInput.captureInputId,
      storagePolicy: job.storagePolicy,
      topicTags: captureInput.topicTags,
      allowedCaptureFields: captureInput.allowedCaptureFields,
      forbiddenCaptureFields: captureInput.forbiddenCaptureFields,
      status: sourceResult.status,
      auditTrail: [...sourceResult.auditTrail, "landing:fragment-result"]
    }
  })
}

export const ZIWEI_DATA_COLLECTION_FRAGMENT_RESULT_CANDIDATES: ZiweiDataCollectionFragmentResultCandidate[] =
  buildZiweiDataCollectionFragmentResultCandidates()

function buildZiweiDataCollectionCleanedResultCandidates(): ZiweiDataCollectionCleanedResultCandidate[] {
  const fragmentResultByJobId = new Map(
    ZIWEI_DATA_COLLECTION_FRAGMENT_RESULT_CANDIDATES.map((item) => [item.fragmentResultId.replace(".fragment-result", ""), item])
  )
  const cleaningInputById = new Map(ZIWEI_DATA_COLLECTION_CLEANING_INPUT_DRAFTS.map((item) => [item.cleaningInputId, item]))

  return ZIWEI_DATA_COLLECTION_JOB_DRAFTS.map((job) => {
    const fragmentResult = fragmentResultByJobId.get(job.jobId)
    const cleaningInput = cleaningInputById.get(job.cleaningInputId)

    if (!fragmentResult || !cleaningInput) {
      throw new Error(`Missing ziwei cleaned result dependency for job: ${job.jobId}`)
    }

    return {
      cleanedCandidateId: `${job.jobId}.cleaned-candidate`,
      domain: "ziwei",
      fragmentResultId: fragmentResult.fragmentResultId,
      cleaningInputId: cleaningInput.cleaningInputId,
      pipelineId: cleaningInput.pipelineId,
      sourceKind: job.sourceKind,
      topicTags: cleaningInput.topicTags,
      dedupHintFields: cleaningInput.dedupHintFields,
      conflictCheckIds: cleaningInput.conflictCheckIds,
      expectedOutputs: cleaningInput.expectedOutputs,
      status: fragmentResult.status,
      auditTrail: [...fragmentResult.auditTrail, `pipeline:${cleaningInput.pipelineId}`, "landing:cleaned-candidate"]
    }
  })
}

export const ZIWEI_DATA_COLLECTION_CLEANED_RESULT_CANDIDATES: ZiweiDataCollectionCleanedResultCandidate[] =
  buildZiweiDataCollectionCleanedResultCandidates()

function buildZiweiDataCollectionTopicMappingCandidates(): ZiweiDataCollectionTopicMappingCandidate[] {
  return ZIWEI_DATA_COLLECTION_CLEANED_RESULT_CANDIDATES.map((candidate) => {
    const targetDictionaryLayers = Array.from(new Set(
      ZIWEI_DATA_DICTIONARY_TOPIC_MAPPING_PROFILES
        .filter((profile) => candidate.topicTags.includes(profile.topicTag))
        .map((profile) => profile.targetDictionaryLayer)
    ))

    return {
      topicMappingCandidateId: `${candidate.cleanedCandidateId}.topic-mapping`,
      domain: "ziwei",
      cleanedCandidateId: candidate.cleanedCandidateId,
      topicTags: candidate.topicTags,
      targetDictionaryLayers,
      sourceTraceRefs: [candidate.fragmentResultId, candidate.cleaningInputId],
      status: candidate.status,
      auditTrail: [...candidate.auditTrail, "landing:topic-mapping-candidate"]
    }
  })
}

export const ZIWEI_DATA_COLLECTION_TOPIC_MAPPING_CANDIDATES: ZiweiDataCollectionTopicMappingCandidate[] =
  buildZiweiDataCollectionTopicMappingCandidates()

function resolveZiweiAdmissionStatus(job: ZiweiDataCollectionJobDraft): DestinyDictionaryAdmissionStatus {
  if (job.status === "blocked") {
    return "rejected"
  }

  if (job.storagePolicy === "metadata-only") {
    return "metadata-only"
  }

  if (job.reviewQueueId) {
    return "review-required"
  }

  return "admitted"
}

function buildZiweiDataCollectionAdmissionDecisionCandidates(): ZiweiDataCollectionAdmissionDecisionCandidate[] {
  const jobByCleanedCandidateId = new Map(
    ZIWEI_DATA_COLLECTION_JOB_DRAFTS.map((job) => [`${job.jobId}.cleaned-candidate`, job])
  )
  const topicMappingByCleanedCandidateId = new Map(
    ZIWEI_DATA_COLLECTION_TOPIC_MAPPING_CANDIDATES.map((item) => [item.cleanedCandidateId, item])
  )

  return ZIWEI_DATA_COLLECTION_CLEANED_RESULT_CANDIDATES.map((candidate) => {
    const job = jobByCleanedCandidateId.get(candidate.cleanedCandidateId)
    const topicMapping = topicMappingByCleanedCandidateId.get(candidate.cleanedCandidateId)

    if (!job || !topicMapping) {
      throw new Error(`Missing ziwei admission dependency for candidate: ${candidate.cleanedCandidateId}`)
    }

    const admissionStatus = resolveZiweiAdmissionStatus(job)

    return {
      admissionCandidateId: `${candidate.cleanedCandidateId}.admission`,
      domain: "ziwei",
      cleanedCandidateId: candidate.cleanedCandidateId,
      topicMappingCandidateId: topicMapping.topicMappingCandidateId,
      admissionStatus,
      targetDictionaryLayer: admissionStatus === "admitted" || admissionStatus === "review-required"
        ? topicMapping.targetDictionaryLayers[0] ?? null
        : null,
      requiredReviewQueueId: job.reviewQueueId,
      status: candidate.status,
      nextAction: candidate.status === "candidate-ready"
        ? "run-admission-policy"
        : candidate.status === "blocked"
          ? "resolve-block-before-admission"
          : "wait-for-run-before-admission",
      auditTrail: [...topicMapping.auditTrail, `admission:${admissionStatus}`]
    }
  })
}

export const ZIWEI_DATA_COLLECTION_ADMISSION_DECISION_CANDIDATES: ZiweiDataCollectionAdmissionDecisionCandidate[] =
  buildZiweiDataCollectionAdmissionDecisionCandidates()

function buildZiweiDataCollectionReviewRouteCandidates(): ZiweiDataCollectionReviewRouteCandidate[] {
  return ZIWEI_DATA_COLLECTION_ADMISSION_DECISION_CANDIDATES.map((candidate) => ({
    reviewRouteCandidateId: `${candidate.admissionCandidateId}.review-route`,
    domain: "ziwei",
    admissionCandidateId: candidate.admissionCandidateId,
    reviewRequired: Boolean(candidate.requiredReviewQueueId) || candidate.admissionStatus === "review-required",
    reviewQueueId: candidate.requiredReviewQueueId,
    reason: candidate.requiredReviewQueueId
      ? "candidate-has-review-queue"
      : candidate.admissionStatus === "metadata-only"
        ? "metadata-only-no-dictionary-body"
        : "no-review-required-before-final-admission-check",
    status: candidate.status,
    auditTrail: [...candidate.auditTrail, "landing:review-route-candidate"]
  }))
}

export const ZIWEI_DATA_COLLECTION_REVIEW_ROUTE_CANDIDATES: ZiweiDataCollectionReviewRouteCandidate[] =
  buildZiweiDataCollectionReviewRouteCandidates()

function resolveZiweiPromotionDecision(
  candidateStatus: DestinyCollectionLandingCandidateStatus,
  admissionStatus: DestinyDictionaryAdmissionStatus,
  reviewRequired: boolean
): DestinyCollectionPromotionDecision {
  if (candidateStatus === "waiting-for-run") {
    return "wait"
  }

  if (candidateStatus === "blocked" || admissionStatus === "rejected") {
    return "reject"
  }

  if (admissionStatus === "metadata-only") {
    return "metadata-only"
  }

  if (reviewRequired || admissionStatus === "review-required") {
    return "review-required"
  }

  return "promote"
}

function resolveZiweiPromotionNextAction(decision: DestinyCollectionPromotionDecision): string {
  if (decision === "promote") {
    return "promote-to-dictionary-record"
  }

  if (decision === "metadata-only") {
    return "keep-metadata-only-and-hide-from-dictionary-body"
  }

  if (decision === "review-required") {
    return "route-to-review-before-promotion"
  }

  if (decision === "reject") {
    return "reject-and-keep-audit-only"
  }

  return "wait-for-run-or-candidate-ready"
}

function buildZiweiDataCollectionPromotionDecisionRecords(): ZiweiDataCollectionPromotionDecisionRecord[] {
  const sourceResultById = new Map(ZIWEI_DATA_COLLECTION_SOURCE_RESULT_CANDIDATES.map((item) => [item.sourceResultId, item]))
  const fragmentResultById = new Map(ZIWEI_DATA_COLLECTION_FRAGMENT_RESULT_CANDIDATES.map((item) => [item.fragmentResultId, item]))
  const cleanedCandidateById = new Map(ZIWEI_DATA_COLLECTION_CLEANED_RESULT_CANDIDATES.map((item) => [item.cleanedCandidateId, item]))
  const topicMappingByCleanedId = new Map(ZIWEI_DATA_COLLECTION_TOPIC_MAPPING_CANDIDATES.map((item) => [item.cleanedCandidateId, item]))
  const admissionByCleanedId = new Map(ZIWEI_DATA_COLLECTION_ADMISSION_DECISION_CANDIDATES.map((item) => [item.cleanedCandidateId, item]))
  const reviewRouteByAdmissionId = new Map(ZIWEI_DATA_COLLECTION_REVIEW_ROUTE_CANDIDATES.map((item) => [item.admissionCandidateId, item]))
  const gateByTargetKind = new Map(ZIWEI_DATA_COLLECTION_PROMOTION_GATE_PROFILES.map((gate) => [gate.targetKind, gate]))

  return ZIWEI_DATA_COLLECTION_JOB_DRAFTS.flatMap((job) => {
    const sourceResult = sourceResultById.get(`${job.jobId}.source-result`)
    const fragmentResult = fragmentResultById.get(`${job.jobId}.fragment-result`)
    const cleanedCandidate = cleanedCandidateById.get(`${job.jobId}.cleaned-candidate`)

    if (!sourceResult || !fragmentResult || !cleanedCandidate) {
      throw new Error(`Missing ziwei promotion candidate chain for job: ${job.jobId}`)
    }

    const topicMapping = topicMappingByCleanedId.get(cleanedCandidate.cleanedCandidateId)
    const admission = admissionByCleanedId.get(cleanedCandidate.cleanedCandidateId)

    if (!topicMapping || !admission) {
      throw new Error(`Missing ziwei promotion admission chain for job: ${job.jobId}`)
    }

    const reviewRoute = reviewRouteByAdmissionId.get(admission.admissionCandidateId)

    if (!reviewRoute) {
      throw new Error(`Missing ziwei promotion review route for job: ${job.jobId}`)
    }

    const candidateRows: Array<{
      targetKind: DestinyCollectionPromotionTargetKind
      candidateId: string
      candidateStatus: DestinyCollectionLandingCandidateStatus
      auditTrail: string[]
    }> = [
      {
        targetKind: "source-result",
        candidateId: sourceResult.sourceResultId,
        candidateStatus: sourceResult.status,
        auditTrail: sourceResult.auditTrail
      },
      {
        targetKind: "fragment-result",
        candidateId: fragmentResult.fragmentResultId,
        candidateStatus: fragmentResult.status,
        auditTrail: fragmentResult.auditTrail
      },
      {
        targetKind: "cleaned-result",
        candidateId: cleanedCandidate.cleanedCandidateId,
        candidateStatus: cleanedCandidate.status,
        auditTrail: cleanedCandidate.auditTrail
      },
      {
        targetKind: "topic-mapping",
        candidateId: topicMapping.topicMappingCandidateId,
        candidateStatus: topicMapping.status,
        auditTrail: topicMapping.auditTrail
      },
      {
        targetKind: "admission-decision",
        candidateId: admission.admissionCandidateId,
        candidateStatus: admission.status,
        auditTrail: admission.auditTrail
      },
      {
        targetKind: "review-route",
        candidateId: reviewRoute.reviewRouteCandidateId,
        candidateStatus: reviewRoute.status,
        auditTrail: reviewRoute.auditTrail
      }
    ]

    return candidateRows.map((row) => {
      const gate = gateByTargetKind.get(row.targetKind)

      if (!gate) {
        throw new Error(`Missing ziwei promotion gate for target: ${row.targetKind}`)
      }

      const decision = resolveZiweiPromotionDecision(row.candidateStatus, admission.admissionStatus, reviewRoute.reviewRequired)
      const promotedRecordRefs = decision === "promote" || decision === "metadata-only" ? [row.candidateId] : []

      return {
        promotionDecisionId: `${row.candidateId}.promotion-decision`,
        domain: "ziwei",
        gateId: gate.gateId,
        targetKind: row.targetKind,
        candidateId: row.candidateId,
        decision,
        admissionStatus: admission.admissionStatus,
        sourceKind: job.sourceKind,
        targetDictionaryLayer: decision === "promote" ? admission.targetDictionaryLayer : null,
        reviewQueueId: admission.requiredReviewQueueId,
        promotedRecordRefs,
        blockedReason: decision === "reject"
          ? "candidate-blocked-or-rejected"
          : decision === "wait"
            ? "candidate-waiting-for-run"
            : decision === "metadata-only"
              ? "metadata-only-no-dictionary-body"
              : decision === "review-required"
                ? "review-required-before-promotion"
                : null,
        nextAction: resolveZiweiPromotionNextAction(decision),
        auditTrail: [...row.auditTrail, `promotion-gate:${gate.gateId}`, `promotion-decision:${decision}`]
      }
    })
  })
}

export const ZIWEI_DATA_COLLECTION_PROMOTION_DECISION_RECORDS: ZiweiDataCollectionPromotionDecisionRecord[] =
  buildZiweiDataCollectionPromotionDecisionRecords()
