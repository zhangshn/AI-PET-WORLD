export function checkIntakePolicy(intake, assert) {
  const {
    plans,
    closureReports,
    analysisUsageProfiles,
    sources,
    fragments,
    mappings,
    dictionaryMappingProfiles,
    admissionPolicyProfiles,
    admissionDecisionRecords,
    scoreRules,
    boundaryProfiles,
    dedupProfiles,
    entityExtractionProfiles,
    conflictSignalProfiles,
    ziweiReviewQueueProfiles,
    cleanedResultRecords,
    cleaningPipelineProfiles,
    cleaningPipelineScenarios,
    destinyDomainProfiles,
    commonReviewQueueProfiles,
    directoryRules,
  } = intake

  const expectedStages = ["P35-A", "P35-B", "P35-C", "P35-D", "P35-E", "P35-F"]
  assert(plans.length === expectedStages.length, `expected ${expectedStages.length} stage plans`)
  for (const stage of expectedStages) {
    const plan = plans.find((item) => item.stage === stage)
    assert(plan, `missing stage plan: ${stage}`)
    assert(plan.deliverables.length >= 3, `${stage} deliverables too short`)
    assert(plan.acceptanceChecks.length >= 3, `${stage} acceptance checks too short`)
  }
  assert(plans.find((plan) => plan.stage === "P35-A")?.status === "completed", "P35-A must be completed")
  assert(plans.find((plan) => plan.stage === "P35-B")?.status === "completed", "P35-B must be completed")
  assert(plans.find((plan) => plan.stage === "P35-C")?.status === "completed", "P35-C must be completed")
  assert(plans.find((plan) => plan.stage === "P35-D")?.status === "completed", "P35-D must be completed")
  assert(plans.find((plan) => plan.stage === "P35-E")?.status === "completed", "P35-E must be completed")
  assert(plans.find((plan) => plan.stage === "P35-F")?.status === "completed", "P35-F must be completed")

  assert(closureReports.length >= 4, `expected at least 4 closure reports, got ${closureReports.length}`)
  const p35cClosure = closureReports.find((report) => report.stage === "P35-C")
  assert(p35cClosure, "missing P35-C closure report")
  assert(p35cClosure.status === "completed", "P35-C closure report must be completed")
  assert(p35cClosure.nextStage === "P35-D", "P35-C closure report must point to P35-D")
  assert(p35cClosure.closedScope.length >= 3, "P35-C closure report closedScope too short")
  assert(p35cClosure.acceptanceEvidence.length >= 3, "P35-C closure report acceptanceEvidence too short")
  assert(p35cClosure.remainingBoundary.length >= 3, "P35-C closure report remainingBoundary too short")
  assert(
    p35cClosure.validationCommands.includes("node scripts/ziwei/check-p35-data-intake.mjs"),
    "P35-C closure report must include p35 check command"
  )
  const p35dClosure = closureReports.find((report) => report.stage === "P35-D")
  assert(p35dClosure, "missing P35-D closure report")
  assert(p35dClosure.status === "completed", "P35-D closure report must be completed")
  assert(p35dClosure.nextStage === "P35-E", "P35-D closure report must point to P35-E")
  assert(p35dClosure.closedScope.length >= 3, "P35-D closure report closedScope too short")
  assert(p35dClosure.acceptanceEvidence.length >= 3, "P35-D closure report acceptanceEvidence too short")
  assert(p35dClosure.remainingBoundary.length >= 3, "P35-D closure report remainingBoundary too short")
  assert(
    p35dClosure.validationCommands.includes("node scripts/ziwei/check-p35-data-intake.mjs"),
    "P35-D closure report must include p35 check command"
  )
  const p35eClosure = closureReports.find((report) => report.stage === "P35-E")
  assert(p35eClosure, "missing P35-E closure report")
  assert(p35eClosure.status === "completed", "P35-E closure report must be completed")
  assert(p35eClosure.nextStage === "P35-F", "P35-E closure report must point to P35-F")
  assert(p35eClosure.closedScope.length >= 3, "P35-E closure report closedScope too short")
  assert(p35eClosure.acceptanceEvidence.length >= 3, "P35-E closure report acceptanceEvidence too short")
  assert(p35eClosure.remainingBoundary.length >= 3, "P35-E closure report remainingBoundary too short")
  assert(
    p35eClosure.validationCommands.includes("node scripts/ziwei/check-p35-data-intake.mjs"),
    "P35-E closure report must include p35 check command"
  )
  const p35fClosure = closureReports.find((report) => report.stage === "P35-F")
  assert(p35fClosure, "missing P35-F closure report")
  assert(p35fClosure.status === "completed", "P35-F closure report must be completed")
  assert(p35fClosure.nextStage === "P35-F", "P35-F closure report must self-close final stage")
  assert(p35fClosure.closedScope.length >= 3, "P35-F closure report closedScope too short")
  assert(p35fClosure.acceptanceEvidence.length >= 3, "P35-F closure report acceptanceEvidence too short")
  assert(p35fClosure.remainingBoundary.length >= 3, "P35-F closure report remainingBoundary too short")
  assert(
    p35fClosure.validationCommands.includes("node scripts/ziwei/check-p35-data-intake.mjs"),
    "P35-F closure report must include p35 check command"
  )

  const expectedSourceKinds = [
    "classic-public-domain",
    "classic-index",
    "university-library-catalog",
    "modern-book-metadata",
    "website-metadata",
    "video-metadata",
    "software-reference-metadata",
    "forum-thread-metadata",
    "manual-sample",
    "project-original"
  ]

  assert(sources.length >= expectedSourceKinds.length, `expected at least ${expectedSourceKinds.length} external source records, got ${sources.length}`)
  for (const sourceKind of expectedSourceKinds) {
    assert(sources.some((source) => source.sourceKind === sourceKind), `missing external source kind: ${sourceKind}`)
  }
  assert(
    sources.some((source) => source.sourceId === "p36.source.ziwei-my-website-index"),
    "missing P36 ziwei.my website source index"
  )
  for (const source of sources) {
    assert(
      source.sourceId.startsWith("p35.source.") ||
        source.sourceId.startsWith("p36.source."),
      `invalid source id: ${source.sourceId}`
    )
    assert(source.allowedStorage.length > 0, `${source.sourceId} missing allowedStorage`)
    assert(source.blockedStorage.length > 0, `${source.sourceId} missing blockedStorage`)
    if (
      source.sourceKind !== "classic-public-domain" &&
      source.sourceKind !== "manual-sample" &&
      source.sourceKind !== "project-original"
    ) {
      assert(
        source.storagePolicy === "metadata-only",
        `${source.sourceId} must remain metadata-only`
      )
    }
  }

  assert(
    boundaryProfiles.length === expectedSourceKinds.length,
    `expected ${expectedSourceKinds.length} storage boundary profiles, got ${boundaryProfiles.length}`
  )
  for (const sourceKind of expectedSourceKinds) {
    const profile = boundaryProfiles.find((item) => item.sourceKind === sourceKind)
    assert(profile, `missing boundary profile: ${sourceKind}`)
    assert(profile.profileId.startsWith("p35.boundary."), `${sourceKind} profile id must use p35.boundary prefix`)
    assert(profile.requiredMetadataFields.length >= 4, `${sourceKind} profile metadata fields too short`)
    assert(profile.allowedFields.length >= 4, `${sourceKind} profile allowedFields too short`)
    assert(profile.blockedFields.length >= 3, `${sourceKind} profile blockedFields too short`)
    assert(profile.promotionPath.length >= 3, `${sourceKind} profile promotionPath too short`)
    assert(profile.rejectionSignals.length >= 3, `${sourceKind} profile rejectionSignals too short`)
    if (sourceKind !== "classic-public-domain" && sourceKind !== "manual-sample" && sourceKind !== "project-original") {
      assert(!profile.canStoreOriginalText, `${sourceKind} must not store original text`)
    }
  }
  assert(
    boundaryProfiles.find((item) => item.sourceKind === "classic-public-domain")?.canStoreOriginalText,
    "classic-public-domain must allow original public-domain text"
  )
  assert(
    boundaryProfiles.find((item) => item.sourceKind === "modern-book-metadata")?.storagePolicy === "metadata-only",
    "modern-book-metadata must remain metadata-only"
  )
  for (const profile of boundaryProfiles) {
    assert(
      profile.domainScope.includes("ziwei") || profile.domainScope.includes("all"),
      `${profile.profileId} must be scoped to ziwei or all`
    )
  }

  assert(dedupProfiles.length >= 4, `expected at least 4 dedup profiles, got ${dedupProfiles.length}`)
  for (const profile of dedupProfiles) {
    assert(profile.domainScope.includes("ziwei"), `${profile.profileId} must be scoped to ziwei`)
    assert(profile.dedupKeyTemplate.includes("ziwei:"), `${profile.profileId} dedup key must include domain`)
    assert(profile.normalizedFields.length >= 4, `${profile.profileId} normalizedFields too short`)
    assert(profile.conflictSignals.length >= 2, `${profile.profileId} conflictSignals too short`)
  }

  assert(
    entityExtractionProfiles.length >= 4,
    `expected at least 4 entity extraction profiles, got ${entityExtractionProfiles.length}`
  )
  for (const profile of entityExtractionProfiles) {
    assert(profile.domain === "ziwei", `${profile.profileId} must be ziwei domain`)
    assert(profile.requiredEntities.length >= 2, `${profile.profileId} requiredEntities too short`)
    assert(profile.normalizationRules.length >= 3, `${profile.profileId} normalizationRules too short`)
  }

  assert(
    conflictSignalProfiles.length >= 4,
    `expected at least 4 conflict signal profiles, got ${conflictSignalProfiles.length}`
  )
  for (const profile of conflictSignalProfiles) {
    assert(profile.domainScope.includes("ziwei"), `${profile.signalId} must be scoped to ziwei`)
    assert(profile.routingQueueId.length > 0, `${profile.signalId} missing routingQueueId`)
  }

  assert(
    ziweiReviewQueueProfiles.length >= 2,
    `expected at least 2 ziwei review queue profiles, got ${ziweiReviewQueueProfiles.length}`
  )
  for (const profile of ziweiReviewQueueProfiles) {
    assert(profile.domainScope.includes("ziwei"), `${profile.queueId} must be scoped to ziwei`)
    assert(profile.requiredReviewFields.length >= 5, `${profile.queueId} requiredReviewFields too short`)
    assert(profile.promotionCriteria.length >= 3, `${profile.queueId} promotionCriteria too short`)
  }

  assert(
    cleanedResultRecords.length >= 4,
    `expected at least 4 cleaned result records, got ${cleanedResultRecords.length}`
  )
  const dedupProfileIds = new Set(dedupProfiles.map((profile) => profile.profileId))
  const conflictSignalIds = new Set(conflictSignalProfiles.map((profile) => profile.signalId))
  const reviewQueueIds = new Set([
    ...ziweiReviewQueueProfiles.map((profile) => profile.queueId),
    ...commonReviewQueueProfiles.map((profile) => profile.queueId)
  ])
  const promotionStatuses = new Set(cleanedResultRecords.map((record) => record.promotionStatus))
  assert(promotionStatuses.has("ready-for-dictionary"), "cleaned records must include ready-for-dictionary")
  assert(promotionStatuses.has("needs-review"), "cleaned records must include needs-review")
  assert(promotionStatuses.has("blocked"), "cleaned records must include blocked")
  for (const record of cleanedResultRecords) {
    assert(record.domain === "ziwei", `${record.resultId} must be ziwei domain`)
    assert(record.resultId.startsWith("p35.cleaned."), `${record.resultId} must use p35.cleaned prefix`)
    assert(record.dedupKey.includes("ziwei:"), `${record.resultId} dedupKey must include domain`)
    assert(dedupProfileIds.has(record.dedupProfileId), `${record.resultId} references unknown dedup profile`)
    assert(record.entityRefs.length >= 1, `${record.resultId} missing entityRefs`)
    assert(record.topicTags.length >= 1, `${record.resultId} missing topicTags`)
    assert(Object.keys(record.normalizedFields).length >= 4, `${record.resultId} normalizedFields too short`)
    assert(record.auditTrail.length >= 3, `${record.resultId} auditTrail too short`)
    if (record.reviewQueueId !== null) {
      assert(reviewQueueIds.has(record.reviewQueueId), `${record.resultId} references unknown reviewQueueId`)
    }
    for (const conflictSignalId of record.conflictSignalIds) {
      assert(conflictSignalIds.has(conflictSignalId), `${record.resultId} references unknown conflict signal`)
    }
    if (record.promotionStatus === "blocked") {
      assert(record.rejectionReason, `${record.resultId} blocked record must include rejectionReason`)
      assert(record.targetDictionaryLayer === null, `${record.resultId} blocked record must not target dictionary`)
    }
    if (record.promotionStatus === "ready-for-dictionary") {
      assert(record.targetDictionaryLayer, `${record.resultId} ready record must target dictionary`)
    }
  }

  assert(
    cleaningPipelineProfiles.length >= 1,
    `expected at least 1 cleaning pipeline profile, got ${cleaningPipelineProfiles.length}`
  )
  const requiredPipelineKinds = [
    "source-registration",
    "storage-boundary",
    "entity-extraction",
    "deduplication",
    "conflict-detection",
    "review-routing",
    "cleaned-result"
  ]
  const ziweiPipeline = cleaningPipelineProfiles.find((pipeline) => pipeline.pipelineId === "p35.pipeline.ziwei-cleaning-v1")
  assert(ziweiPipeline, "missing ziwei cleaning pipeline v1")
  assert(ziweiPipeline.domain === "ziwei", "ziwei cleaning pipeline must use ziwei domain")
  assert(
    expectedSourceKinds.every((sourceKind) => ziweiPipeline.sourceKinds.includes(sourceKind)),
    "ziwei cleaning pipeline must cover all source kinds"
  )
  assert(
    ziweiPipeline.steps.length === requiredPipelineKinds.length,
    `ziwei cleaning pipeline must contain ${requiredPipelineKinds.length} steps`
  )
  const sortedSteps = [...ziweiPipeline.steps].sort((left, right) => left.order - right.order)
  for (let index = 0; index < requiredPipelineKinds.length; index += 1) {
    const step = sortedSteps[index]
    assert(step.order === index + 1, `${step.stepId} has invalid order`)
    assert(step.kind === requiredPipelineKinds[index], `${step.stepId} expected kind ${requiredPipelineKinds[index]}`)
    assert(step.inputRefs.length >= 3, `${step.stepId} inputRefs too short`)
    assert(step.outputRefs.length >= 2, `${step.stepId} outputRefs too short`)
    assert(step.requiredChecks.length >= 3, `${step.stepId} requiredChecks too short`)
  }
  for (const output of ["dedupKey", "entityRefs", "conflictSignalIds", "reviewQueueId", "promotionStatus", "auditTrail"]) {
    assert(ziweiPipeline.finalOutputs.includes(output), `ziwei cleaning pipeline missing final output: ${output}`)
  }
  assert(
    ziweiPipeline.forbiddenShortcuts.some((item) => item.includes("来源登记")),
    "ziwei cleaning pipeline must forbid skipping source registration"
  )
  assert(
    ziweiPipeline.forbiddenShortcuts.some((item) => item.includes("现代资料正文")),
    "ziwei cleaning pipeline must forbid modern source body ingestion"
  )

  assert(
    cleaningPipelineScenarios.length === expectedSourceKinds.length,
    `expected ${expectedSourceKinds.length} cleaning pipeline scenarios, got ${cleaningPipelineScenarios.length}`
  )
  const scenarioSourceKinds = new Set(cleaningPipelineScenarios.map((scenario) => scenario.sourceKind))
  for (const sourceKind of expectedSourceKinds) {
    assert(scenarioSourceKinds.has(sourceKind), `missing cleaning scenario for source kind: ${sourceKind}`)
  }
  const allowedPromotionStatuses = new Set(["blocked", "metadata-only", "needs-review", "ready-for-dictionary"])
  const allowedReviewStatuses = new Set([
    "queued",
    "collected-metadata",
    "needs-dedup",
    "needs-source-review",
    "needs-conflict-review",
    "approved-for-dictionary",
    "rejected"
  ])
  for (const scenario of cleaningPipelineScenarios) {
    assert(scenario.scenarioId.startsWith("p35.scenario."), `${scenario.scenarioId} must use p35.scenario prefix`)
    assert(scenario.pipelineId === ziweiPipeline.pipelineId, `${scenario.scenarioId} must reference ziwei pipeline`)
    assert(scenario.domain === "ziwei", `${scenario.scenarioId} must be ziwei domain`)
    assert(scenario.expectedStepKinds.join("|") === requiredPipelineKinds.join("|"), `${scenario.scenarioId} step kinds mismatch`)
    assert(allowedPromotionStatuses.has(scenario.expectedPromotionStatus), `${scenario.scenarioId} invalid promotion status`)
    assert(allowedReviewStatuses.has(scenario.expectedReviewStatus), `${scenario.scenarioId} invalid review status`)
    if (scenario.expectedReviewQueueId !== null) {
      assert(reviewQueueIds.has(scenario.expectedReviewQueueId), `${scenario.scenarioId} references unknown review queue`)
    }
    for (const conflictSignalId of scenario.expectedConflictSignalIds) {
      assert(conflictSignalIds.has(conflictSignalId), `${scenario.scenarioId} references unknown conflict signal`)
    }
    for (const outputField of ["dedupKey", "entityRefs", "conflictSignalIds", "promotionStatus", "auditTrail"]) {
      assert(scenario.expectedOutputFields.includes(outputField), `${scenario.scenarioId} missing output field: ${outputField}`)
    }
    assert(scenario.notes.length >= 2, `${scenario.scenarioId} notes too short`)
  }

  assert(
    destinyDomainProfiles.some((profile) => profile.domain === "ziwei"),
    "common destiny intake contract must include ziwei domain"
  )
  assert(
    destinyDomainProfiles.some((profile) => profile.domain === "bazi"),
    "common destiny intake contract must include bazi domain"
  )
  assert(
    commonReviewQueueProfiles.length >= 3,
    `expected at least 3 common review queues, got ${commonReviewQueueProfiles.length}`
  )

  const expectedDirectoryRuleIds = [
    "destiny.directory.common-contract",
    "destiny.directory.ziwei-profile",
    "destiny.directory.bazi-existing-core",
    "destiny.directory.ziwei-check",
    "destiny.directory.ziwei-docs"
  ]
  assert(
    directoryRules.length === expectedDirectoryRuleIds.length,
    `expected ${expectedDirectoryRuleIds.length} directory rules, got ${directoryRules.length}`
  )
  for (const ruleId of expectedDirectoryRuleIds) {
    const rule = directoryRules.find((item) => item.ruleId === ruleId)
    assert(rule, `missing directory rule: ${ruleId}`)
    assert(rule.path.length > 0, `${ruleId} missing path`)
    assert(rule.purpose.length > 0, `${ruleId} missing purpose`)
    assert(rule.allowedFiles.length > 0, `${ruleId} missing allowedFiles`)
    assert(rule.forbiddenPatterns.length > 0, `${ruleId} missing forbiddenPatterns`)
    assert(rule.extensionRule.length > 0, `${ruleId} missing extensionRule`)
  }
  const commonContractRule = directoryRules.find((item) => item.ruleId === "destiny.directory.common-contract")
  assert(
    commonContractRule?.allowedFiles.join("|") === "content-intake-contract.ts",
    "common contract directory must only allow content-intake-contract.ts"
  )
  assert(
    commonContractRule?.forbiddenPatterns.includes("index.ts"),
    "common contract directory must forbid index.ts"
  )
  assert(
    directoryRules.find((item) => item.ruleId === "destiny.directory.bazi-existing-core")?.path ===
      "src/ai/destiny-core/bazi-core/",
    "bazi extension must point at existing bazi-core"
  )

  assert(fragments.length >= 3, `expected at least 3 fragment slots, got ${fragments.length}`)
  for (const fragment of fragments) {
    assert(fragment.originalTextStoragePolicy !== "short-quote-only", `${fragment.fragmentId} stores quotes too early`)
    assert(fragment.normalizedSummary.length > 0, `${fragment.fragmentId} missing normalizedSummary`)
    assert(fragment.dedupKey.includes("{sourceId}"), `${fragment.fragmentId} dedupKey must include sourceId`)
  }

  assert(mappings.length >= 4, `expected at least 4 topic mappings, got ${mappings.length}`)
  for (const mapping of mappings) {
    assert(mapping.requiredFields.includes("sourceId"), `${mapping.mappingId} must require sourceId`)
    assert(mapping.usageBoundary.length >= 2, `${mapping.mappingId} usage boundary too short`)
  }

  const expectedTopicTags = [
    "star",
    "palace",
    "branch",
    "stem",
    "element-gate",
    "pattern",
    "transformation",
    "brightness",
    "dynamic-flow",
    "relationship",
    "sample",
    "storage-boundary"
  ]
  assert(
    dictionaryMappingProfiles.length === expectedTopicTags.length,
    `expected ${expectedTopicTags.length} dictionary topic mapping profiles, got ${dictionaryMappingProfiles.length}`
  )
  const dictionaryMappingTopicTags = new Set(dictionaryMappingProfiles.map((profile) => profile.topicTag))
  for (const topicTag of expectedTopicTags) {
    assert(dictionaryMappingTopicTags.has(topicTag), `missing dictionary topic mapping profile for topic: ${topicTag}`)
  }
  const expectedCleanedTraceFields = ["sourceId", "fragmentId", "dedupKey", "entityRefs", "promotionStatus"]
  const knownSourceKinds = new Set(expectedSourceKinds)
  for (const profile of dictionaryMappingProfiles) {
    assert(profile.mappingProfileId.startsWith("p35.dictionary-mapping."), `${profile.mappingProfileId} must use p35.dictionary-mapping prefix`)
    assert(profile.domain === "ziwei", `${profile.mappingProfileId} must be ziwei domain`)
    assert(profile.label.length > 0, `${profile.mappingProfileId} missing label`)
    assert(profile.entityKinds.length >= 2, `${profile.mappingProfileId} entityKinds too short`)
    assert(profile.sourceKinds.length >= 1, `${profile.mappingProfileId} sourceKinds missing`)
    assert(profile.targetDictionaryLayer.length > 0, `${profile.mappingProfileId} missing targetDictionaryLayer`)
    assert(profile.requiredCleanedFields.length >= 6, `${profile.mappingProfileId} requiredCleanedFields too short`)
    assert(profile.sourceTraceFields.length >= 5, `${profile.mappingProfileId} sourceTraceFields too short`)
    assert(profile.acceptanceRules.length >= 3, `${profile.mappingProfileId} acceptanceRules too short`)
    assert(profile.rejectionRules.length >= 2, `${profile.mappingProfileId} rejectionRules too short`)
    assert(profile.downstreamUse.length >= 2, `${profile.mappingProfileId} downstreamUse too short`)
    for (const field of expectedCleanedTraceFields) {
      assert(
        profile.requiredCleanedFields.includes(field) || profile.sourceTraceFields.includes(field),
        `${profile.mappingProfileId} must trace ${field}`
      )
    }
    for (const sourceKind of profile.sourceKinds) {
      assert(knownSourceKinds.has(sourceKind), `${profile.mappingProfileId} references unknown source kind: ${sourceKind}`)
    }
  }
  assert(
    dictionaryMappingProfiles.find((profile) => profile.topicTag === "brightness")?.rejectionRules.some((rule) => rule.includes("four transformations")),
    "brightness mapping must reject treating transformations as brightness"
  )
  assert(
    dictionaryMappingProfiles.find((profile) => profile.topicTag === "dynamic-flow")?.acceptanceRules.some((rule) => rule.includes("liuNian")),
    "dynamic-flow mapping must cover flow layers"
  )

  const totalPositiveScore = scoreRules
    .filter((rule) => rule.scoreDelta > 0)
    .reduce((sum, rule) => sum + rule.scoreDelta, 0)
  const hasBlockingRule = scoreRules.some((rule) => rule.scoreDelta <= -100)
  assert(totalPositiveScore >= 70, "positive score rules must allow useful material selection")
  assert(hasBlockingRule, "score rules must include a storage blocking rule")

  const expectedAdmissionPolicyIds = [
    "p35.admission.public-domain-ready",
    "p35.admission.metadata-index-only",
    "p35.admission.topic-review-required",
    "p35.admission.dynamic-flow-review-required",
    "p35.admission.blocked"
  ]
  assert(
    admissionPolicyProfiles.length === expectedAdmissionPolicyIds.length,
    `expected ${expectedAdmissionPolicyIds.length} admission policies, got ${admissionPolicyProfiles.length}`
  )
  const admissionPolicyById = new Map(admissionPolicyProfiles.map((policy) => [policy.policyId, policy]))
  for (const policyId of expectedAdmissionPolicyIds) {
    assert(admissionPolicyById.has(policyId), `missing admission policy: ${policyId}`)
  }
  const allowedAdmissionStatuses = new Set(["admitted", "metadata-only", "review-required", "rejected"])
  for (const policy of admissionPolicyProfiles) {
    assert(policy.domain === "ziwei", `${policy.policyId} must be ziwei domain`)
    assert(allowedAdmissionStatuses.has(policy.admissionStatus), `${policy.policyId} invalid admissionStatus`)
    assert(policy.minScoreInclusive <= policy.maxScoreInclusive, `${policy.policyId} score range invalid`)
    assert(policy.appliesToPromotionStatuses.length >= 1, `${policy.policyId} missing promotion statuses`)
    assert(policy.appliesToStoragePolicies.length >= 1, `${policy.policyId} missing storage policies`)
    assert(policy.requiredEvidenceFields.length >= 5, `${policy.policyId} requiredEvidenceFields too short`)
    assert(policy.blockingSignals.length >= 3, `${policy.policyId} blockingSignals too short`)
    assert(policy.outputFields.length >= 3, `${policy.policyId} outputFields too short`)
    if (policy.admissionStatus === "admitted") {
      assert(policy.allowedTargetDictionaryLayers.length >= 3, `${policy.policyId} admitted policy must allow dictionary layers`)
      assert(policy.requiredReviewQueueIds.length === 0, `${policy.policyId} admitted policy must not require review queue`)
    }
    if (policy.admissionStatus === "review-required") {
      assert(policy.requiredReviewQueueIds.length >= 1, `${policy.policyId} review policy must require review queue`)
      assert(policy.allowedTargetDictionaryLayers.length >= 1, `${policy.policyId} review policy must allow target layers`)
    }
    if (policy.admissionStatus === "rejected") {
      assert(policy.allowedTargetDictionaryLayers.length === 0, `${policy.policyId} rejected policy must not allow target layers`)
    }
  }

  assert(
    admissionDecisionRecords.length >= cleanedResultRecords.length,
    `expected at least ${cleanedResultRecords.length} admission decisions, got ${admissionDecisionRecords.length}`
  )
  const cleanedResultById = new Map(cleanedResultRecords.map((record) => [record.resultId, record]))
  const admissionStatuses = new Set(admissionDecisionRecords.map((decision) => decision.admissionStatus))
  assert(admissionStatuses.has("admitted"), "admission decisions must include admitted")
  assert(admissionStatuses.has("review-required"), "admission decisions must include review-required")
  assert(admissionStatuses.has("rejected"), "admission decisions must include rejected")
  for (const decision of admissionDecisionRecords) {
    const policy = admissionPolicyById.get(decision.policyId)
    const cleanedResult = cleanedResultById.get(decision.cleanedResultId)
    assert(decision.decisionId.startsWith("p35.admission-decision."), `${decision.decisionId} must use p35.admission-decision prefix`)
    assert(decision.domain === "ziwei", `${decision.decisionId} must be ziwei domain`)
    assert(policy, `${decision.decisionId} references unknown policy`)
    assert(cleanedResult, `${decision.decisionId} references unknown cleaned result`)
    assert(policy.appliesToPromotionStatuses.includes(cleanedResult.promotionStatus), `${decision.decisionId} policy does not match cleaned promotion status`)
    assert(policy.appliesToStoragePolicies.includes(cleanedResult.storagePolicy), `${decision.decisionId} policy does not match storage policy`)
    assert(decision.score >= policy.minScoreInclusive && decision.score <= policy.maxScoreInclusive, `${decision.decisionId} score outside policy range`)
    assert(decision.admissionStatus === policy.admissionStatus, `${decision.decisionId} admissionStatus must match policy`)
    assert(decision.acceptedEvidenceFields.length >= 5, `${decision.decisionId} acceptedEvidenceFields too short`)
    assert(decision.nextAction.length > 0, `${decision.decisionId} missing nextAction`)
    assert(decision.auditTrail.length >= 3, `${decision.decisionId} auditTrail too short`)
    if (decision.targetDictionaryLayer !== null) {
      assert(
        policy.allowedTargetDictionaryLayers.includes(decision.targetDictionaryLayer),
        `${decision.decisionId} target layer is not allowed by policy`
      )
    }
    if (decision.admissionStatus === "review-required") {
      assert(decision.requiredReviewQueueId, `${decision.decisionId} review-required decision needs queue`)
      assert(policy.requiredReviewQueueIds.includes(decision.requiredReviewQueueId), `${decision.decisionId} review queue not allowed by policy`)
    }
    if (decision.admissionStatus === "rejected") {
      assert(decision.rejectionReason, `${decision.decisionId} rejected decision must include rejectionReason`)
      assert(decision.targetDictionaryLayer === null, `${decision.decisionId} rejected decision must not target dictionary`)
    }
  }

  const expectedAnalysisUsageIds = [
    "p35.analysis.star-dictionary-detail",
    "p35.analysis.chart-hit-star-reading",
    "p35.analysis.pattern-hit-reading",
    "p35.analysis.dynamic-flow-reading",
    "p35.analysis.rejected-source-audit"
  ]
  assert(
    analysisUsageProfiles.length === expectedAnalysisUsageIds.length,
    `expected ${expectedAnalysisUsageIds.length} analysis usage profiles, got ${analysisUsageProfiles.length}`
  )
  const analysisUsageById = new Map(analysisUsageProfiles.map((profile) => [profile.usageId, profile]))
  for (const usageId of expectedAnalysisUsageIds) {
    assert(analysisUsageById.has(usageId), `missing analysis usage profile: ${usageId}`)
  }
  const knownAdmissionStatuses = new Set(["admitted", "metadata-only", "review-required", "rejected"])
  const knownTargetLayers = new Set([
    ...dictionaryMappingProfiles.map((profile) => profile.targetDictionaryLayer),
    ...admissionPolicyProfiles.flatMap((policy) => policy.allowedTargetDictionaryLayers)
  ])
  const allowedPageVisibility = new Set(["dictionary-only", "chart-hit-only", "review-panel", "hidden"])
  for (const profile of analysisUsageProfiles) {
    assert(profile.usageId.startsWith("p35.analysis."), `${profile.usageId} must use p35.analysis prefix`)
    assert(profile.label.length > 0, `${profile.usageId} missing label`)
    assert(profile.inputAdmissionStatuses.length >= 1, `${profile.usageId} missing inputAdmissionStatuses`)
    assert(profile.targetDictionaryLayers.length >= 1, `${profile.usageId} missing targetDictionaryLayers`)
    assert(profile.analysisFields.length >= 4, `${profile.usageId} analysisFields too short`)
    assert(allowedPageVisibility.has(profile.pageVisibility), `${profile.usageId} invalid pageVisibility`)
    assert(profile.chartHitRequirement.length >= 2, `${profile.usageId} chartHitRequirement too short`)
    assert(profile.requiredSourceTrace.length >= 3, `${profile.usageId} requiredSourceTrace too short`)
    assert(profile.forbiddenUse.length >= 2, `${profile.usageId} forbiddenUse too short`)
    assert(profile.outputRefs.length >= 2, `${profile.usageId} outputRefs too short`)
    for (const status of profile.inputAdmissionStatuses) {
      assert(knownAdmissionStatuses.has(status), `${profile.usageId} references unknown admission status: ${status}`)
    }
    for (const targetLayer of profile.targetDictionaryLayers) {
      assert(knownTargetLayers.has(targetLayer), `${profile.usageId} references unknown target layer: ${targetLayer}`)
    }
    if (profile.pageVisibility === "chart-hit-only") {
      assert(
        profile.inputAdmissionStatuses.join("|") === "admitted",
        `${profile.usageId} chart-hit-only output must only use admitted material`
      )
    }
    if (profile.pageVisibility === "hidden") {
      assert(
        profile.inputAdmissionStatuses.includes("rejected"),
        `${profile.usageId} hidden audit profile must cover rejected material`
      )
    }
  }

  return { expectedSourceKinds, reviewQueueIds, expectedTopicTags, allowedAdmissionStatuses }
}
