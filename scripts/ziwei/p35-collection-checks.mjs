export function checkCollection(intake, policy, assert) {
  const {
    collectionFieldProfiles,
    sourceSeedRecords,
    collectionBatchPlans,
    collectionAdapterProfiles,
    collectionExecutorProfile,
    collectionExecutionTaskRecords,
    collectionSourceRegistrationDrafts,
    collectionFragmentCaptureInputs,
    collectionCleaningInputDrafts,
    collectionReviewQueueItemDrafts,
    collectionJobDrafts,
    collectionRunBatches,
    collectionRunResultDrafts,
    collectionJobBlockRecords,
    collectionAuditRecords,
    collectionSourceResultCandidates,
    collectionFragmentResultCandidates,
    collectionCleanedResultCandidates,
    collectionTopicMappingCandidates,
    collectionAdmissionDecisionCandidates,
    collectionReviewRouteCandidates,
    collectionPromotionGateProfiles,
    collectionPromotionDecisionRecords,
    conflictSignalProfiles,
    cleaningPipelineProfiles,
  } = intake
  const {
    expectedSourceKinds,
    reviewQueueIds,
    expectedTopicTags,
    allowedAdmissionStatuses,
  } = policy

  const expectedCollectionFieldIds = [
    "p35.collection-field.source-identity",
    "p35.collection-field.locator",
    "p35.collection-field.storage-boundary",
    "p35.collection-field.topic-entity",
    "p35.collection-field.audit-review"
  ]
  assert(
    collectionFieldProfiles.length === expectedCollectionFieldIds.length,
    `expected ${expectedCollectionFieldIds.length} collection field profiles, got ${collectionFieldProfiles.length}`
  )
  const collectionFieldById = new Map(collectionFieldProfiles.map((field) => [field.fieldId, field]))
  for (const fieldId of expectedCollectionFieldIds) {
    assert(collectionFieldById.has(fieldId), `missing collection field profile: ${fieldId}`)
  }
  for (const field of collectionFieldProfiles) {
    assert(field.domainScope.includes("ziwei"), `${field.fieldId} must be scoped to ziwei`)
    assert(field.required, `${field.fieldId} must be required for first collection batch`)
    assert(field.mapsTo.length >= 2, `${field.fieldId} mapsTo too short`)
    assert(field.validationRules.length >= 3, `${field.fieldId} validationRules too short`)
    assert(field.forbiddenValues.length >= 3, `${field.fieldId} forbiddenValues too short`)
  }

  const expectedSeedIds = [
    "p35.seed.public-domain-classic",
    "p35.seed.university-library-catalog",
    "p35.seed.modern-book-metadata",
    "p35.seed.website-topic-summary",
    "p35.seed.video-topic-summary",
    "p35.seed.software-dynamic-flow",
    "p35.seed.manual-sample"
  ]
  assert(sourceSeedRecords.length === expectedSeedIds.length, `expected ${expectedSeedIds.length} source seeds, got ${sourceSeedRecords.length}`)
  const sourceSeedById = new Map(sourceSeedRecords.map((seed) => [seed.seedId, seed]))
  const pipelineIds = new Set(cleaningPipelineProfiles.map((pipeline) => pipeline.pipelineId))
  for (const seedId of expectedSeedIds) {
    assert(sourceSeedById.has(seedId), `missing source seed: ${seedId}`)
  }
  for (const seed of sourceSeedRecords) {
    assert(seed.domain === "ziwei", `${seed.seedId} must be ziwei domain`)
    assert(expectedSourceKinds.includes(seed.sourceKind), `${seed.seedId} references unknown source kind`)
    assert(seed.locatorTemplate.length > 0, `${seed.seedId} missing locatorTemplate`)
    assert(seed.allowedCaptureFields.length >= 4, `${seed.seedId} allowedCaptureFields too short`)
    assert(seed.forbiddenCaptureFields.length >= 3, `${seed.seedId} forbiddenCaptureFields too short`)
    assert(seed.expectedEntityKinds.length >= 3, `${seed.seedId} expectedEntityKinds too short`)
    assert(pipelineIds.has(seed.handoffPipelineId), `${seed.seedId} references unknown handoffPipelineId`)
    assert(seed.topicTags.every((topicTag) => expectedTopicTags.includes(topicTag)), `${seed.seedId} references unknown topic tag`)
    if (seed.storagePolicy === "metadata-only") {
      assert(
        seed.forbiddenCaptureFields.some((field) => field.includes("正文") || field.includes("截图") || field.includes("扫描图")),
        `${seed.seedId} metadata-only seed must forbid body or image capture`
      )
    }
  }

  const expectedCollectionBatchIds = [
    "p35.collection-batch.classic-dictionary-seed",
    "p35.collection-batch.catalog-metadata-seed",
    "p35.collection-batch.web-video-topic-review",
    "p35.collection-batch.dynamic-flow-sample-review"
  ]
  assert(
    collectionBatchPlans.length === expectedCollectionBatchIds.length,
    `expected ${expectedCollectionBatchIds.length} collection batch plans, got ${collectionBatchPlans.length}`
  )
  const collectionBatchStatuses = new Set(collectionBatchPlans.map((batch) => batch.status))
  const collectionBatchById = new Map(collectionBatchPlans.map((batch) => [batch.batchId, batch]))
  assert(collectionBatchStatuses.has("ready"), "collection batches must include ready plans")
  assert(collectionBatchStatuses.has("planned"), "collection batches must include planned plans")
  for (const batchId of expectedCollectionBatchIds) {
    assert(collectionBatchPlans.some((batch) => batch.batchId === batchId), `missing collection batch: ${batchId}`)
  }
  for (const batch of collectionBatchPlans) {
    assert(batch.domain === "ziwei", `${batch.batchId} must be ziwei domain`)
    assert(batch.sourceSeedIds.length >= 1, `${batch.batchId} missing sourceSeedIds`)
    assert(batch.sourceKinds.length >= 1, `${batch.batchId} missing sourceKinds`)
    assert(batch.topicTags.length >= 3, `${batch.batchId} topicTags too short`)
    assert(batch.requiredFieldIds.length >= 4, `${batch.batchId} requiredFieldIds too short`)
    assert(batch.expectedOutputs.length >= 3, `${batch.batchId} expectedOutputs too short`)
    assert(batch.storageGuardrails.length >= 3, `${batch.batchId} storageGuardrails too short`)
    assert(batch.reviewGates.length >= 3, `${batch.batchId} reviewGates too short`)
    for (const seedId of batch.sourceSeedIds) {
      assert(sourceSeedById.has(seedId), `${batch.batchId} references unknown source seed: ${seedId}`)
    }
    for (const fieldId of batch.requiredFieldIds) {
      assert(collectionFieldById.has(fieldId), `${batch.batchId} references unknown collection field: ${fieldId}`)
    }
    for (const sourceKind of batch.sourceKinds) {
      assert(expectedSourceKinds.includes(sourceKind), `${batch.batchId} references unknown source kind: ${sourceKind}`)
    }
    for (const topicTag of batch.topicTags) {
      assert(expectedTopicTags.includes(topicTag), `${batch.batchId} references unknown topic tag: ${topicTag}`)
    }
    if (batch.automationMode === "automated") {
      assert(
        batch.storageGuardrails.some((guardrail) => guardrail.includes("只存元信息")),
        `${batch.batchId} automated batch must declare metadata-only guardrail`
      )
    }
  }

  const seedSourceKinds = Array.from(new Set(sourceSeedRecords.map((seed) => seed.sourceKind)))
  const adapterSourceKinds = new Set(collectionAdapterProfiles.flatMap((adapter) => adapter.sourceKinds))
  const expectedAdapterKinds = [
    "public-domain-text",
    "catalog-metadata",
    "book-metadata",
    "webpage-metadata",
    "video-metadata",
    "software-reference",
    "manual-sample"
  ]
  assert(
    collectionAdapterProfiles.length === expectedAdapterKinds.length,
    `expected ${expectedAdapterKinds.length} collection adapters, got ${collectionAdapterProfiles.length}`
  )
  for (const adapterKind of expectedAdapterKinds) {
    assert(collectionAdapterProfiles.some((adapter) => adapter.adapterKind === adapterKind), `missing adapter kind: ${adapterKind}`)
  }
  for (const sourceKind of seedSourceKinds) {
    assert(adapterSourceKinds.has(sourceKind), `collection adapters missing seed source kind: ${sourceKind}`)
  }
  for (const adapter of collectionAdapterProfiles) {
    assert(adapter.domain === "ziwei", `${adapter.adapterId} must be ziwei domain`)
    assert(adapter.sourceKinds.length >= 1, `${adapter.adapterId} missing sourceKinds`)
    assert(adapter.automationModes.length >= 1, `${adapter.adapterId} missing automationModes`)
    assert(adapter.allowedStoragePolicies.length >= 1, `${adapter.adapterId} missing allowedStoragePolicies`)
    assert(adapter.produces.length >= 3, `${adapter.adapterId} produces too short`)
    assert(adapter.guardrails.length >= 3, `${adapter.adapterId} guardrails too short`)
    assert(adapter.blockedOperations.length >= 3, `${adapter.adapterId} blockedOperations too short`)
    if (adapter.requestMode === "metadata-only") {
      assert(
        adapter.blockedOperations.some((operation) =>
          operation.includes("fulltext") ||
          operation.includes("body") ||
          operation.includes("scan") ||
          operation.includes("screenshot") ||
          operation.includes("layout")
        ),
        `${adapter.adapterId} metadata-only adapter must block text, scan, screenshot or layout capture`
      )
    }
    if (adapter.requestMode === "own-summary-only") {
      assert(
        adapter.guardrails.some((guardrail) => guardrail.includes("自有摘要") || guardrail.includes("鎽樿")),
        `${adapter.adapterId} own-summary adapter must declare own summary guardrail`
      )
    }
  }

  const expectedExecutionStepKinds = [
    "load-batch",
    "register-source",
    "capture-fragment",
    "clean-fragment",
    "map-topic",
    "decide-admission",
    "route-review"
  ]
  assert(collectionExecutorProfile.executorId === "p35.collection-executor.ziwei-v1", "missing ziwei collection executor")
  assert(collectionExecutorProfile.domain === "ziwei", "collection executor must be ziwei domain")
  for (const stepKind of expectedExecutionStepKinds) {
    assert(collectionExecutorProfile.stepKinds.includes(stepKind), `collection executor missing step: ${stepKind}`)
  }
  assert(collectionExecutorProfile.consumes.length >= 5, "collection executor consumes list too short")
  assert(collectionExecutorProfile.produces.length >= 5, "collection executor produces list too short")
  assert(collectionExecutorProfile.guardrails.length >= 4, "collection executor guardrails too short")
  assert(collectionExecutorProfile.failureModes.length >= 4, "collection executor failureModes too short")

  const expectedTaskCount = collectionBatchPlans.reduce((total, batch) => total + batch.sourceSeedIds.length, 0)
  assert(
    collectionExecutionTaskRecords.length === expectedTaskCount,
    `expected ${expectedTaskCount} collection execution tasks, got ${collectionExecutionTaskRecords.length}`
  )
  const taskIds = new Set()
  const sourceRegistrationByTaskId = new Map(collectionSourceRegistrationDrafts.map((item) => [item.taskId, item]))
  const captureInputByTaskId = new Map(collectionFragmentCaptureInputs.map((item) => [item.taskId, item]))
  const cleaningInputByTaskId = new Map(collectionCleaningInputDrafts.map((item) => [item.taskId, item]))
  const reviewItemByTaskId = new Map(collectionReviewQueueItemDrafts.map((item) => [item.taskId, item]))
  const adapterBySourceKind = new Map(
    collectionAdapterProfiles.flatMap((adapter) => adapter.sourceKinds.map((sourceKind) => [sourceKind, adapter]))
  )
  const collectionJobByTaskId = new Map(collectionJobDrafts.map((job) => [job.taskId, job]))
  assert(
    collectionSourceRegistrationDrafts.length === collectionExecutionTaskRecords.length,
    "each collection task must produce one source registration draft"
  )
  assert(
    collectionFragmentCaptureInputs.length === collectionExecutionTaskRecords.length,
    "each collection task must produce one fragment capture input"
  )
  assert(
    collectionCleaningInputDrafts.length === collectionExecutionTaskRecords.length,
    "each collection task must produce one cleaning input draft"
  )
  assert(
    collectionJobDrafts.length === collectionExecutionTaskRecords.length,
    "each collection task must produce one collection job draft"
  )
  for (const task of collectionExecutionTaskRecords) {
    assert(!taskIds.has(task.taskId), `duplicate collection task: ${task.taskId}`)
    taskIds.add(task.taskId)
    assert(task.taskId.startsWith("p35.collection-batch."), `${task.taskId} must use collection-batch prefix`)
    assert(task.domain === "ziwei", `${task.taskId} must be ziwei domain`)
    const batch = collectionBatchById.get(task.batchId)
    assert(batch, `${task.taskId} references unknown batch: ${task.batchId}`)
    const seed = sourceSeedById.get(task.sourceSeedId)
    assert(seed, `${task.taskId} references unknown seed: ${task.sourceSeedId}`)
    assert(batch.sourceSeedIds.includes(task.sourceSeedId), `${task.taskId} seed must belong to batch`)
    assert(task.sourceKind === seed.sourceKind, `${task.taskId} sourceKind must follow seed`)
    assert(task.automationMode === batch.automationMode, `${task.taskId} automationMode must follow batch`)
    assert(task.stepKind === "register-source", `${task.taskId} initial step must be register-source`)
    assert(task.nextStepKind === "capture-fragment", `${task.taskId} next step must be capture-fragment`)
    assert(task.requiredFieldIds.length === batch.requiredFieldIds.length, `${task.taskId} required fields mismatch`)
    assert(task.expectedOutputs.length === batch.expectedOutputs.length, `${task.taskId} expected outputs mismatch`)
    assert(task.allowedCaptureFields.length === seed.allowedCaptureFields.length, `${task.taskId} allowed fields mismatch`)
    assert(task.forbiddenCaptureFields.length === seed.forbiddenCaptureFields.length, `${task.taskId} forbidden fields mismatch`)
    assert(task.storageGuardrails.length === batch.storageGuardrails.length, `${task.taskId} guardrails mismatch`)
    assert(task.auditTrail.some((item) => item === `batch:${batch.batchId}`), `${task.taskId} missing batch audit`)
    assert(task.auditTrail.some((item) => item === `seed:${seed.seedId}`), `${task.taskId} missing seed audit`)
    assert(task.auditTrail.some((item) => item === `pipeline:${seed.handoffPipelineId}`), `${task.taskId} missing pipeline audit`)
    if (batch.status === "ready" || batch.status === "running") {
      assert(task.status === "ready", `${task.taskId} ready batch must produce ready task`)
    }
    if (batch.status === "planned") {
      assert(task.status === "queued", `${task.taskId} planned batch must produce queued task`)
    }
    if (seed.reviewQueueId) {
      assert(reviewQueueIds.has(seed.reviewQueueId), `${task.taskId} references unknown review queue`)
      assert(task.reviewQueueId === seed.reviewQueueId, `${task.taskId} reviewQueueId must follow seed`)
    }
    if (seed.storagePolicy === "metadata-only") {
      assert(task.storageGuardrails.length >= 3, `${task.taskId} metadata-only task must keep guardrails`)
      assert(task.forbiddenCaptureFields.length >= 3, `${task.taskId} metadata-only task must keep forbidden fields`)
    }
    const registrationDraft = sourceRegistrationByTaskId.get(task.taskId)
    assert(registrationDraft, `${task.taskId} missing source registration draft`)
    assert(registrationDraft.registrationId === `${task.taskId}.source-registration`, `${task.taskId} invalid registration id`)
    assert(registrationDraft.sourceSeedId === task.sourceSeedId, `${task.taskId} registration seed mismatch`)
    assert(registrationDraft.sourceKind === task.sourceKind, `${task.taskId} registration sourceKind mismatch`)
    assert(registrationDraft.storagePolicy === seed.storagePolicy, `${task.taskId} registration storagePolicy mismatch`)
    assert(registrationDraft.status === "queued", `${task.taskId} registration draft must start queued`)
    assert(registrationDraft.forbiddenCaptureFields.length === task.forbiddenCaptureFields.length, `${task.taskId} registration forbidden fields mismatch`)

    const captureInput = captureInputByTaskId.get(task.taskId)
    assert(captureInput, `${task.taskId} missing fragment capture input`)
    assert(captureInput.captureInputId === `${task.taskId}.fragment-capture`, `${task.taskId} invalid capture input id`)
    assert(captureInput.sourceRegistrationId === registrationDraft.registrationId, `${task.taskId} capture registration mismatch`)
    assert(captureInput.captureStage === "fragment-capture", `${task.taskId} capture stage mismatch`)
    assert(captureInput.storagePolicy === seed.storagePolicy, `${task.taskId} capture storagePolicy mismatch`)
    assert(captureInput.topicTags.length === seed.topicTags.length, `${task.taskId} capture topicTags mismatch`)
    assert(captureInput.expectedEntityKinds.length === seed.expectedEntityKinds.length, `${task.taskId} capture expected entities mismatch`)
    assert(captureInput.forbiddenCaptureFields.length === task.forbiddenCaptureFields.length, `${task.taskId} capture forbidden fields mismatch`)

    const cleaningInput = cleaningInputByTaskId.get(task.taskId)
    assert(cleaningInput, `${task.taskId} missing cleaning input draft`)
    assert(cleaningInput.cleaningInputId === `${task.taskId}.cleaning-input`, `${task.taskId} invalid cleaning input id`)
    assert(cleaningInput.sourceRegistrationId === registrationDraft.registrationId, `${task.taskId} cleaning registration mismatch`)
    assert(cleaningInput.captureInputId === captureInput.captureInputId, `${task.taskId} cleaning capture mismatch`)
    assert(cleaningInput.pipelineId === seed.handoffPipelineId, `${task.taskId} cleaning pipeline mismatch`)
    assert(cleaningInput.sourceKind === task.sourceKind, `${task.taskId} cleaning sourceKind mismatch`)
    assert(cleaningInput.dedupHintFields.length >= 4, `${task.taskId} cleaning dedup hints too short`)
    assert(cleaningInput.conflictCheckIds.length === conflictSignalProfiles.length, `${task.taskId} cleaning conflict checks mismatch`)
    assert(cleaningInput.expectedOutputs.length === task.expectedOutputs.length, `${task.taskId} cleaning expected outputs mismatch`)

    const adapter = adapterBySourceKind.get(task.sourceKind)
    assert(adapter, `${task.taskId} missing adapter for sourceKind`)
    const collectionJob = collectionJobByTaskId.get(task.taskId)
    assert(collectionJob, `${task.taskId} missing collection job draft`)
    assert(collectionJob.jobId === `${task.taskId}.collection-job`, `${task.taskId} invalid collection job id`)
    assert(collectionJob.adapterId === adapter.adapterId, `${task.taskId} collection job adapter mismatch`)
    assert(collectionJob.adapterKind === adapter.adapterKind, `${task.taskId} collection job adapter kind mismatch`)
    assert(collectionJob.sourceRegistrationId === registrationDraft.registrationId, `${task.taskId} collection job registration mismatch`)
    assert(collectionJob.captureInputId === captureInput.captureInputId, `${task.taskId} collection job capture mismatch`)
    assert(collectionJob.cleaningInputId === cleaningInput.cleaningInputId, `${task.taskId} collection job cleaning mismatch`)
    assert(collectionJob.sourceKind === task.sourceKind, `${task.taskId} collection job sourceKind mismatch`)
    assert(collectionJob.storagePolicy === seed.storagePolicy, `${task.taskId} collection job storagePolicy mismatch`)
    assert(collectionJob.requestMode === adapter.requestMode, `${task.taskId} collection job requestMode mismatch`)
    assert(collectionJob.locatorTemplate === seed.locatorTemplate, `${task.taskId} collection job locator mismatch`)
    assert(collectionJob.allowedCaptureFields.length === captureInput.allowedCaptureFields.length, `${task.taskId} collection job allowed fields mismatch`)
    assert(collectionJob.forbiddenCaptureFields.length === captureInput.forbiddenCaptureFields.length, `${task.taskId} collection job forbidden fields mismatch`)
    assert(collectionJob.expectedOutputs.length === task.expectedOutputs.length, `${task.taskId} collection job expected outputs mismatch`)
    assert(collectionJob.guardrails.length >= adapter.guardrails.length, `${task.taskId} collection job guardrails too short`)
    if (task.status === "ready") {
      assert(collectionJob.status === "ready", `${task.taskId} ready task must produce ready collection job`)
    }
    if (task.status === "queued") {
      assert(collectionJob.status === "draft", `${task.taskId} queued task must produce draft collection job`)
    }
    if (collectionJob.requestMode === "metadata-only") {
      assert(
        collectionJob.forbiddenCaptureFields.some((field) =>
          field.includes("姝ｆ枃") ||
          field.includes("正文") ||
          field.includes("截图") ||
          field.includes("鎴浘") ||
          field.includes("扫描") ||
          field.includes("影像") ||
          field.includes("版式")
        ),
        `${task.taskId} metadata-only job must keep forbidden text, image or layout fields`
      )
    }
    if (collectionJob.requestMode === "own-summary-only") {
      assert(
        collectionJob.allowedCaptureFields.some((field) => field.includes("摘要") || field.includes("鎽樿")),
        `${task.taskId} own-summary job must expose summary field only`
      )
    }

    if (task.reviewQueueId) {
      const reviewItem = reviewItemByTaskId.get(task.taskId)
      assert(reviewItem, `${task.taskId} missing review queue item draft`)
      assert(reviewItem.reviewItemId === `${task.taskId}.review-item`, `${task.taskId} invalid review item id`)
      assert(reviewItem.reviewQueueId === task.reviewQueueId, `${task.taskId} review queue mismatch`)
      assert(reviewItem.sourceKind === task.sourceKind, `${task.taskId} review sourceKind mismatch`)
      assert(reviewItem.requiredReviewFields.length === task.requiredFieldIds.length, `${task.taskId} review fields mismatch`)
      assert(reviewItem.promotionCriteria.length === batch.reviewGates.length, `${task.taskId} review gates mismatch`)
      assert(reviewItem.blockingSignals.length === task.forbiddenCaptureFields.length, `${task.taskId} review blocking signals mismatch`)
      assert(collectionJob.reviewQueueId === task.reviewQueueId, `${task.taskId} collection job review queue mismatch`)
    }
  }
  assert(
    collectionReviewQueueItemDrafts.length === collectionExecutionTaskRecords.filter((task) => Boolean(task.reviewQueueId)).length,
    "review queue item drafts must match tasks with reviewQueueId"
  )

  assert(collectionRunBatches.length === 1, `expected 1 collection run batch, got ${collectionRunBatches.length}`)
  const collectionRunBatch = collectionRunBatches[0]
  const collectionJobIds = new Set(collectionJobDrafts.map((job) => job.jobId))
  const collectionRunResultByJobId = new Map(collectionRunResultDrafts.map((result) => [result.jobId, result]))
  const collectionBlockRecordByJobId = new Map(collectionJobBlockRecords.map((record) => [record.jobId, record]))
  const collectionAuditBySubjectId = new Map(collectionAuditRecords.map((record) => [record.subjectId, record]))
  const readyJobIds = collectionJobDrafts.filter((job) => job.status === "ready").map((job) => job.jobId)
  const draftJobIds = collectionJobDrafts.filter((job) => job.status === "draft").map((job) => job.jobId)
  const blockedJobIds = collectionJobDrafts.filter((job) => job.status === "blocked").map((job) => job.jobId)
  assert(collectionRunBatch.runBatchId === "p35.collection-run.ziwei-v1", "missing ziwei collection run batch")
  assert(collectionRunBatch.domain === "ziwei", "collection run batch must be ziwei domain")
  assert(collectionRunBatch.jobIds.length === collectionJobDrafts.length, "run batch jobIds mismatch")
  assert(collectionRunBatch.readyJobIds.length === readyJobIds.length, "run batch ready job count mismatch")
  assert(collectionRunBatch.draftJobIds.length === draftJobIds.length, "run batch draft job count mismatch")
  assert(collectionRunBatch.blockedJobIds.length === blockedJobIds.length, "run batch blocked job count mismatch")
  assert(collectionRunBatch.status === "partial-ready", "run batch must be partial-ready while planned batches remain draft")
  assert(collectionRunBatch.guardrails.length >= 4, "run batch guardrails too short")
  assert(collectionRunBatch.auditTrail.some((item) => item === "runner:no-network-side-effect"), "run batch must declare no network side effect")
  for (const jobId of collectionRunBatch.jobIds) {
    assert(collectionJobIds.has(jobId), `run batch references unknown job: ${jobId}`)
  }
  assert(collectionRunResultDrafts.length === collectionJobDrafts.length, "each collection job must produce one run result draft")
  assert(collectionJobBlockRecords.length === collectionJobDrafts.length, "each collection job must produce one block record")
  assert(collectionAuditRecords.length === collectionJobDrafts.length + 1, "audit records must cover run batch plus each job")
  assert(collectionAuditBySubjectId.has(collectionRunBatch.runBatchId), "missing run batch audit record")
  for (const job of collectionJobDrafts) {
    const runResult = collectionRunResultByJobId.get(job.jobId)
    assert(runResult, `${job.jobId} missing run result draft`)
    assert(runResult.runResultId === `${job.jobId}.run-result`, `${job.jobId} invalid run result id`)
    assert(runResult.runBatchId === collectionRunBatch.runBatchId, `${job.jobId} run result batch mismatch`)
    assert(runResult.adapterId === job.adapterId, `${job.jobId} run result adapter mismatch`)
    assert(runResult.requestMode === job.requestMode, `${job.jobId} run result requestMode mismatch`)
    assert(runResult.expectedOutputs.length === job.expectedOutputs.length, `${job.jobId} run result expected outputs mismatch`)
    assert(runResult.producedDraftRefs.includes(job.sourceRegistrationId), `${job.jobId} run result missing source registration ref`)
    assert(runResult.producedDraftRefs.includes(job.captureInputId), `${job.jobId} run result missing capture input ref`)
    assert(runResult.producedDraftRefs.includes(job.cleaningInputId), `${job.jobId} run result missing cleaning input ref`)
    if (job.status === "ready") {
      assert(runResult.status === "ready-to-run", `${job.jobId} ready job must be ready-to-run`)
      assert(runResult.nextAction === "execute-adapter", `${job.jobId} ready job nextAction mismatch`)
    }
    if (job.status === "draft") {
      assert(runResult.status === "waiting", `${job.jobId} draft job must wait`)
      assert(runResult.nextAction === "wait-for-batch-ready", `${job.jobId} draft job nextAction mismatch`)
    }
    if (job.status === "blocked") {
      assert(runResult.status === "blocked", `${job.jobId} blocked job result mismatch`)
    }

    const blockRecord = collectionBlockRecordByJobId.get(job.jobId)
    assert(blockRecord, `${job.jobId} missing block record`)
    assert(blockRecord.blockRecordId === `${job.jobId}.block-record`, `${job.jobId} invalid block record id`)
    assert(blockRecord.runBatchId === collectionRunBatch.runBatchId, `${job.jobId} block record batch mismatch`)
    assert(blockRecord.sourceKind === job.sourceKind, `${job.jobId} block record sourceKind mismatch`)
    assert(blockRecord.requestMode === job.requestMode, `${job.jobId} block record requestMode mismatch`)
    assert(blockRecord.forbiddenCaptureFields.length === job.forbiddenCaptureFields.length, `${job.jobId} block forbidden fields mismatch`)
    assert(blockRecord.blockedOperations.length >= 3, `${job.jobId} block operations too short`)
    assert(blockRecord.status === (job.blockReasons.length > 0 ? "blocked" : "clear"), `${job.jobId} block status mismatch`)
    assert(blockRecord.resolutionPath.length >= 1, `${job.jobId} block resolution path missing`)

    const jobAudit = collectionAuditBySubjectId.get(job.jobId)
    assert(jobAudit, `${job.jobId} missing audit record`)
    assert(jobAudit.runBatchId === collectionRunBatch.runBatchId, `${job.jobId} audit batch mismatch`)
    assert(jobAudit.subjectKind === "collection-job", `${job.jobId} audit subject kind mismatch`)
    assert(jobAudit.passedChecks.length >= 5, `${job.jobId} audit passed checks too short`)
    assert(jobAudit.outputRefs.includes(job.sourceRegistrationId), `${job.jobId} audit missing source registration ref`)
    assert(jobAudit.outputRefs.includes(job.captureInputId), `${job.jobId} audit missing capture input ref`)
    assert(jobAudit.outputRefs.includes(job.cleaningInputId), `${job.jobId} audit missing cleaning input ref`)
  }
  assert(collectionSourceResultCandidates.length === collectionJobDrafts.length, "each collection job must produce one source result candidate")
  assert(collectionFragmentResultCandidates.length === collectionJobDrafts.length, "each collection job must produce one fragment result candidate")
  assert(collectionCleanedResultCandidates.length === collectionJobDrafts.length, "each collection job must produce one cleaned result candidate")
  assert(collectionTopicMappingCandidates.length === collectionJobDrafts.length, "each collection job must produce one topic mapping candidate")
  assert(collectionAdmissionDecisionCandidates.length === collectionJobDrafts.length, "each collection job must produce one admission decision candidate")
  assert(collectionReviewRouteCandidates.length === collectionJobDrafts.length, "each collection job must produce one review route candidate")

  const sourceResultByJobId = new Map(collectionSourceResultCandidates.map((candidate) => [candidate.jobId, candidate]))
  const fragmentResultById = new Map(collectionFragmentResultCandidates.map((candidate) => [candidate.fragmentResultId, candidate]))
  const cleanedCandidateById = new Map(collectionCleanedResultCandidates.map((candidate) => [candidate.cleanedCandidateId, candidate]))
  const topicMappingByCleanedId = new Map(collectionTopicMappingCandidates.map((candidate) => [candidate.cleanedCandidateId, candidate]))
  const admissionByCleanedId = new Map(collectionAdmissionDecisionCandidates.map((candidate) => [candidate.cleanedCandidateId, candidate]))
  const reviewRouteByAdmissionId = new Map(collectionReviewRouteCandidates.map((candidate) => [candidate.admissionCandidateId, candidate]))
  for (const job of collectionJobDrafts) {
    const runResult = collectionRunResultByJobId.get(job.jobId)
    const sourceResult = sourceResultByJobId.get(job.jobId)
    assert(runResult, `${job.jobId} missing run result before landing`)
    assert(sourceResult, `${job.jobId} missing source result candidate`)
    assert(sourceResult.sourceResultId === `${job.jobId}.source-result`, `${job.jobId} invalid source result id`)
    assert(sourceResult.runResultId === runResult.runResultId, `${job.jobId} source result runResult mismatch`)
    assert(sourceResult.sourceRegistrationId === job.sourceRegistrationId, `${job.jobId} source result registration mismatch`)
    assert(sourceResult.sourceKind === job.sourceKind, `${job.jobId} source result sourceKind mismatch`)
    assert(sourceResult.storagePolicy === job.storagePolicy, `${job.jobId} source result storagePolicy mismatch`)

    const expectedLandingStatus = runResult.status === "ready-to-run" || runResult.status === "completed"
      ? "candidate-ready"
      : runResult.status === "blocked"
        ? "blocked"
        : "waiting-for-run"
    assert(sourceResult.status === expectedLandingStatus, `${job.jobId} source result status mismatch`)

    const fragmentResult = fragmentResultById.get(`${job.jobId}.fragment-result`)
    assert(fragmentResult, `${job.jobId} missing fragment result candidate`)
    assert(fragmentResult.sourceResultId === sourceResult.sourceResultId, `${job.jobId} fragment source result mismatch`)
    assert(fragmentResult.captureInputId === job.captureInputId, `${job.jobId} fragment capture input mismatch`)
    assert(fragmentResult.storagePolicy === job.storagePolicy, `${job.jobId} fragment storagePolicy mismatch`)
    assert(fragmentResult.status === sourceResult.status, `${job.jobId} fragment status mismatch`)
    assert(fragmentResult.forbiddenCaptureFields.length === job.forbiddenCaptureFields.length, `${job.jobId} fragment forbidden fields mismatch`)

    const cleanedCandidate = cleanedCandidateById.get(`${job.jobId}.cleaned-candidate`)
    assert(cleanedCandidate, `${job.jobId} missing cleaned result candidate`)
    assert(cleanedCandidate.fragmentResultId === fragmentResult.fragmentResultId, `${job.jobId} cleaned fragment mismatch`)
    assert(cleanedCandidate.cleaningInputId === job.cleaningInputId, `${job.jobId} cleaned cleaning input mismatch`)
    assert(cleanedCandidate.sourceKind === job.sourceKind, `${job.jobId} cleaned sourceKind mismatch`)
    assert(cleanedCandidate.topicTags.length >= 1, `${job.jobId} cleaned topicTags missing`)
    assert(cleanedCandidate.dedupHintFields.length >= 4, `${job.jobId} cleaned dedup hints too short`)
    assert(cleanedCandidate.conflictCheckIds.length === conflictSignalProfiles.length, `${job.jobId} cleaned conflict checks mismatch`)
    assert(cleanedCandidate.status === fragmentResult.status, `${job.jobId} cleaned status mismatch`)

    const topicMappingCandidate = topicMappingByCleanedId.get(cleanedCandidate.cleanedCandidateId)
    assert(topicMappingCandidate, `${job.jobId} missing topic mapping candidate`)
    assert(
      topicMappingCandidate.topicMappingCandidateId === `${cleanedCandidate.cleanedCandidateId}.topic-mapping`,
      `${job.jobId} invalid topic mapping candidate id`
    )
    assert(topicMappingCandidate.targetDictionaryLayers.length >= 1, `${job.jobId} topic mapping target layers missing`)
    assert(topicMappingCandidate.sourceTraceRefs.includes(cleanedCandidate.fragmentResultId), `${job.jobId} topic mapping missing fragment trace`)
    assert(topicMappingCandidate.sourceTraceRefs.includes(cleanedCandidate.cleaningInputId), `${job.jobId} topic mapping missing cleaning trace`)
    assert(topicMappingCandidate.status === cleanedCandidate.status, `${job.jobId} topic mapping status mismatch`)

    const admissionCandidate = admissionByCleanedId.get(cleanedCandidate.cleanedCandidateId)
    assert(admissionCandidate, `${job.jobId} missing admission decision candidate`)
    assert(
      admissionCandidate.admissionCandidateId === `${cleanedCandidate.cleanedCandidateId}.admission`,
      `${job.jobId} invalid admission candidate id`
    )
    assert(admissionCandidate.topicMappingCandidateId === topicMappingCandidate.topicMappingCandidateId, `${job.jobId} admission topic mapping mismatch`)
    assert(admissionCandidate.status === cleanedCandidate.status, `${job.jobId} admission status mismatch`)
    if (job.storagePolicy === "metadata-only") {
      assert(admissionCandidate.admissionStatus === "metadata-only", `${job.jobId} metadata-only job must stay metadata-only`)
      assert(admissionCandidate.targetDictionaryLayer === null, `${job.jobId} metadata-only candidate must not target dictionary body`)
    } else if (job.reviewQueueId) {
      assert(admissionCandidate.admissionStatus === "review-required", `${job.jobId} review job must require review`)
    } else {
      assert(admissionCandidate.admissionStatus === "admitted", `${job.jobId} no-review non-metadata job should be admitted candidate`)
      assert(admissionCandidate.targetDictionaryLayer !== null, `${job.jobId} admitted candidate missing target layer`)
    }
    if (admissionCandidate.requiredReviewQueueId) {
      assert(reviewQueueIds.has(admissionCandidate.requiredReviewQueueId), `${job.jobId} admission references unknown review queue`)
    }

    const reviewRouteCandidate = reviewRouteByAdmissionId.get(admissionCandidate.admissionCandidateId)
    assert(reviewRouteCandidate, `${job.jobId} missing review route candidate`)
    assert(
      reviewRouteCandidate.reviewRouteCandidateId === `${admissionCandidate.admissionCandidateId}.review-route`,
      `${job.jobId} invalid review route candidate id`
    )
    assert(reviewRouteCandidate.status === admissionCandidate.status, `${job.jobId} review route status mismatch`)
    assert(reviewRouteCandidate.reviewQueueId === admissionCandidate.requiredReviewQueueId, `${job.jobId} review route queue mismatch`)
    assert(
      reviewRouteCandidate.reviewRequired === Boolean(admissionCandidate.requiredReviewQueueId || admissionCandidate.admissionStatus === "review-required"),
      `${job.jobId} review required flag mismatch`
    )
  }
  const expectedPromotionTargetKinds = [
    "source-result",
    "fragment-result",
    "cleaned-result",
    "topic-mapping",
    "admission-decision",
    "review-route"
  ]
  assert(
    collectionPromotionGateProfiles.length === expectedPromotionTargetKinds.length,
    `expected ${expectedPromotionTargetKinds.length} promotion gates, got ${collectionPromotionGateProfiles.length}`
  )
  const promotionGateByTargetKind = new Map(collectionPromotionGateProfiles.map((gate) => [gate.targetKind, gate]))
  for (const targetKind of expectedPromotionTargetKinds) {
    const gate = promotionGateByTargetKind.get(targetKind)
    assert(gate, `missing promotion gate for ${targetKind}`)
    assert(gate.domain === "ziwei", `${targetKind} promotion gate must be ziwei domain`)
    assert(gate.acceptedCandidateStatuses.length >= 1, `${targetKind} promotion gate missing candidate statuses`)
    assert(gate.acceptedAdmissionStatuses.length >= 1, `${targetKind} promotion gate missing admission statuses`)
    assert(gate.requiredEvidenceRefs.length >= 3, `${targetKind} promotion gate evidence refs too short`)
    assert(gate.promotionRules.length >= 3, `${targetKind} promotion gate rules too short`)
    assert(gate.blockingRules.length >= 3, `${targetKind} promotion gate blocking rules too short`)
    assert(gate.outputs.length >= 3, `${targetKind} promotion gate outputs too short`)
  }

  const promotionCandidateRows = [
    ...collectionSourceResultCandidates.map((candidate) => ({
      candidateId: candidate.sourceResultId,
      targetKind: "source-result",
      status: candidate.status
    })),
    ...collectionFragmentResultCandidates.map((candidate) => ({
      candidateId: candidate.fragmentResultId,
      targetKind: "fragment-result",
      status: candidate.status
    })),
    ...collectionCleanedResultCandidates.map((candidate) => ({
      candidateId: candidate.cleanedCandidateId,
      targetKind: "cleaned-result",
      status: candidate.status
    })),
    ...collectionTopicMappingCandidates.map((candidate) => ({
      candidateId: candidate.topicMappingCandidateId,
      targetKind: "topic-mapping",
      status: candidate.status
    })),
    ...collectionAdmissionDecisionCandidates.map((candidate) => ({
      candidateId: candidate.admissionCandidateId,
      targetKind: "admission-decision",
      status: candidate.status
    })),
    ...collectionReviewRouteCandidates.map((candidate) => ({
      candidateId: candidate.reviewRouteCandidateId,
      targetKind: "review-route",
      status: candidate.status
    }))
  ]
  assert(
    collectionPromotionDecisionRecords.length === promotionCandidateRows.length,
    `expected ${promotionCandidateRows.length} promotion decisions, got ${collectionPromotionDecisionRecords.length}`
  )
  const promotionDecisionByCandidateId = new Map(collectionPromotionDecisionRecords.map((decision) => [decision.candidateId, decision]))
  for (const row of promotionCandidateRows) {
    const decision = promotionDecisionByCandidateId.get(row.candidateId)
    assert(decision, `missing promotion decision for ${row.candidateId}`)
    const gate = promotionGateByTargetKind.get(row.targetKind)
    assert(gate, `${row.candidateId} missing gate for target kind`)
    assert(decision.gateId === gate.gateId, `${row.candidateId} promotion gate mismatch`)
    assert(decision.targetKind === row.targetKind, `${row.candidateId} promotion target mismatch`)
    assert(decision.domain === "ziwei", `${row.candidateId} promotion decision must be ziwei domain`)
    assert(expectedSourceKinds.includes(decision.sourceKind), `${row.candidateId} promotion sourceKind unknown`)
    assert(allowedAdmissionStatuses.has(decision.admissionStatus), `${row.candidateId} promotion admission status unknown`)
    assert(decision.nextAction.length > 0, `${row.candidateId} promotion nextAction missing`)
    assert(decision.auditTrail.some((item) => item.startsWith("promotion-gate:")), `${row.candidateId} missing gate audit`)

    if (row.status === "waiting-for-run") {
      assert(decision.decision === "wait", `${row.candidateId} waiting candidate must wait`)
      assert(decision.promotedRecordRefs.length === 0, `${row.candidateId} waiting candidate must not promote`)
    }
    if (row.status === "blocked") {
      assert(decision.decision === "reject", `${row.candidateId} blocked candidate must reject`)
      assert(decision.blockedReason === "candidate-blocked-or-rejected", `${row.candidateId} blocked reason mismatch`)
    }
    if (decision.admissionStatus === "metadata-only") {
      assert(decision.decision === "metadata-only" || decision.decision === "wait", `${row.candidateId} metadata-only decision mismatch`)
      assert(decision.targetDictionaryLayer === null, `${row.candidateId} metadata-only must not target dictionary body`)
    }
    if (decision.decision === "review-required") {
      assert(decision.reviewQueueId, `${row.candidateId} review decision must keep reviewQueueId`)
      assert(reviewQueueIds.has(decision.reviewQueueId), `${row.candidateId} review decision references unknown queue`)
      assert(decision.promotedRecordRefs.length === 0, `${row.candidateId} review decision must not promote yet`)
    }
    if (decision.decision === "promote") {
      assert(decision.targetDictionaryLayer !== null, `${row.candidateId} promote decision missing target dictionary layer`)
      assert(decision.promotedRecordRefs.includes(row.candidateId), `${row.candidateId} promote decision missing promoted ref`)
    }
  }
}
