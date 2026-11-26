export const schemaVersion = "ai_console_capability_lifecycle_store_v1"
export const registryIdentity = "ai_console_capability_lifecycle_registry"
export const writerIdentity = "ai_console_capability_lifecycle_writer_v1"
export const executorIdentity = "ai_console_capability_lifecycle_executor_v1"

export const aiConsoleCapabilityDomains = [
  "visual_world_generation",
  "text_and_language",
  "speech_and_audio",
  "video_generation",
  "multimodal_orchestration",
] as const

export const aiConsoleQualificationGates = [
  "cpu_contract",
  "readonly_gpu",
  "controlled_smoke",
  "formal_stage",
  "independent_regression",
  "machine_release_adjudication",
] as const

export const commandTypes = [
  "register_capability_candidate",
  "record_capability_qualification",
  "register_qualified_capability_release",
] as const

export const evidenceRequirements: Record<AiConsoleQualificationGateId, string> = {
  cpu_contract: "deterministic_cpu_contract_evidence",
  readonly_gpu: "readonly_gpu_qualification_evidence",
  controlled_smoke: "controlled_smoke_terminal_evidence",
  formal_stage: "formal_stage_terminal_evidence",
  independent_regression: "independent_regression_evidence",
  machine_release_adjudication: "atomic_machine_release_adjudication",
}

export type AiConsoleCapabilityDomain = (typeof aiConsoleCapabilityDomains)[number]
export type AiConsoleQualificationGateId = (typeof aiConsoleQualificationGates)[number]
export type AiConsoleCapabilityCommandType = (typeof commandTypes)[number]
export type AiConsoleCapabilityCandidateStatus = "registered" | "qualifying" | "qualified" | "qualification_failed" | "release_registered"

type CommandBase = {
  commandType: AiConsoleCapabilityCommandType
  expectedRegistryRevision: number
  idempotencyKeySha256: string
  reasonText: string
  actorIdentity: "local_console_operator"
  role: "operator"
  requestedAtUtc: string
}

export type AiConsoleCapabilityCommandInput =
  | (CommandBase & {
      commandType: "register_capability_candidate"
      capabilityDomain: AiConsoleCapabilityDomain
      parentCapabilityVersionId: string | null
      modelIdentity: string
      datasetReleaseIdentity: string
      trainingParadigm: string
    })
  | (CommandBase & {
      commandType: "record_capability_qualification"
      capabilityVersionId: string
      qualificationGateId: AiConsoleQualificationGateId
      qualificationStatus: "passed" | "failed"
      evidenceSha256: string
    })
  | (CommandBase & {
      commandType: "register_qualified_capability_release"
      capabilityVersionId: string
      conditionSchemaId: string
      previousReleaseIdentity: string | null
      rollbackReleaseIdentity: string | null
    })

export type AiConsoleCapabilityCandidateRecord = {
  schemaVersion: "ai_console_capability_candidate_v1"
  registryIdentity: typeof registryIdentity
  capabilityVersionId: string
  candidateSequence: number
  capabilityDomain: AiConsoleCapabilityDomain
  parentCapabilityVersionId: string | null
  modelIdentity: string
  datasetReleaseIdentity: string
  trainingParadigm: string
  qualificationStage: "not_started" | AiConsoleQualificationGateId
  candidateStatus: AiConsoleCapabilityCandidateStatus
  candidateRevision: number
  createdByCommandId: string
  lastCommandId: string
  creationContentSha256: string
  createdAtUtc: string
  updatedAtUtc: string
  integrityStatus: "verified"
  previousCandidateStateSha256: string | null
  candidateRecordSha256: string
}

export type AiConsoleCapabilityQualificationRecord = {
  schemaVersion: "ai_console_capability_qualification_v1"
  registryIdentity: typeof registryIdentity
  qualificationResultId: string
  qualificationSequence: number
  qualificationGateId: AiConsoleQualificationGateId
  capabilityVersionId: string
  gateOrder: number
  qualificationStatus: "passed" | "failed"
  evidenceRequirement: string
  evidenceSha256: string
  failureTerminal: "not_applicable" | "failure_closed"
  commandId: string
  candidateRecordSha256: string
  qualifiedAtUtc: string
  previousQualificationRecordSha256: string | null
  qualificationRecordSha256: string
}

export type AiConsoleCapabilityReleaseRecord = {
  schemaVersion: "ai_console_capability_release_v1"
  registryIdentity: typeof registryIdentity
  capabilityReleaseIdentity: string
  releaseSequence: number
  capabilityDomain: AiConsoleCapabilityDomain
  capabilityVersionId: string
  modelIdentity: string
  datasetReleaseIdentity: string
  conditionSchemaId: string
  qualificationSetSha256: string
  releaseStatus: "registered_inactive"
  previousReleaseIdentity: string | null
  rollbackReleaseIdentity: string | null
  commandId: string
  registeredAtUtc: string
  previousReleaseRecordSha256: string | null
  releaseRecordSha256: string
}

export type AiConsoleCapabilityMigrationAssessmentRecord = {
  schemaVersion: "ai_console_capability_migration_assessment_v1"
  registryIdentity: typeof registryIdentity
  migrationAssessmentId: string
  assessmentSequence: number
  capabilityDomain: AiConsoleCapabilityDomain
  currentMaturityLevel: "L0" | "L1" | "L2" | "L3" | "L4" | "L5"
  targetMaturityLevel: "L0" | "L1" | "L2" | "L3" | "L4" | "L5"
  externalDependency: string
  machineAcceptanceStatus: "passed" | "failed"
  rollbackIdentity: string
  assessedAtUtc: string
  assessmentRecordSha256: string
}

export type AiConsoleCapabilityLifecycleEventRecord = {
  schemaVersion: "ai_console_capability_lifecycle_event_v1"
  registryIdentity: typeof registryIdentity
  lifecycleEventId: string
  eventSequence: number
  commandId: string
  eventType: "candidate_registered" | "qualification_recorded" | "qualified_release_registered"
  subjectType: "candidate" | "qualification" | "release"
  subjectIdentity: string
  capabilityVersionId: string
  sourceCandidateRecordSha256: string | null
  targetCandidateRecordSha256: string
  detailRecordSha256: string
  occurredAtUtc: string
  previousEventRecordSha256: string | null
  eventRecordSha256: string
}

export type AiConsoleCapabilityCommandReceipt = {
  schemaVersion: "ai_console_capability_command_receipt_v1"
  registryIdentity: typeof registryIdentity
  commandId: string
  commandSequence: number
  commandType: AiConsoleCapabilityCommandType
  actorIdentity: "local_console_operator"
  role: "operator"
  targetIdentity: string | null
  expectedRegistryRevision: number
  resultingRegistryRevision: number
  idempotencyKeySha256: string
  inputSha256: string
  reasonText: string
  validationStatus: "accepted" | "rejected"
  executionStatus: "succeeded" | "rejected"
  resultTerminalId:
    | "candidate_registered"
    | "candidate_already_registered"
    | "qualification_recorded"
    | "qualified_release_registered"
    | "registry_revision_conflict"
    | "parent_candidate_not_found"
    | "parent_candidate_domain_conflict"
    | "candidate_not_found"
    | "candidate_state_conflict"
    | "qualification_gate_order_conflict"
    | "qualification_already_recorded"
    | "release_already_registered"
    | "previous_release_not_found"
    | "rollback_release_not_found"
    | "release_lineage_domain_conflict"
  failureCode: string | null
  eventId: string | null
  requestedAtUtc: string
  finishedAtUtc: string
  executorIdentity: typeof executorIdentity
  previousCommandReceiptSha256: string | null
  commandReceiptSha256: string
}

export type AiConsoleCapabilityLifecycleMetadata = {
  schemaVersion: typeof schemaVersion
  registryIdentity: typeof registryIdentity
  sourceBoundary: "new_ai_console_only"
  writerIdentity: typeof writerIdentity
  storeRevision: number
  registryRevision: number
  candidateCount: number
  qualificationCount: number
  releaseCount: number
  migrationAssessmentCount: number
  commandCount: number
  eventCount: number
  createdAtUtc: string
  updatedAtUtc: string
  headEventRecordSha256: string | null
  headCommandReceiptSha256: string | null
  metadataSha256: string
}

export type AiConsoleCapabilityCommandResult = {
  receipt: AiConsoleCapabilityCommandReceipt
  candidate: AiConsoleCapabilityCandidateRecord | null
  qualification: AiConsoleCapabilityQualificationRecord | null
  release: AiConsoleCapabilityReleaseRecord | null
  event: AiConsoleCapabilityLifecycleEventRecord | null
  replayed: boolean
  httpStatus: 200 | 201 | 409
}

export type AiConsoleCapabilityLifecycleRead =
  | {
      status: "connected"
      metadata: AiConsoleCapabilityLifecycleMetadata
      candidates: readonly AiConsoleCapabilityCandidateRecord[]
      qualifications: readonly AiConsoleCapabilityQualificationRecord[]
      releases: readonly AiConsoleCapabilityReleaseRecord[]
      migrationAssessments: readonly AiConsoleCapabilityMigrationAssessmentRecord[]
      events: readonly AiConsoleCapabilityLifecycleEventRecord[]
      receipts: readonly AiConsoleCapabilityCommandReceipt[]
      evidenceReferences: readonly string[]
    }
  | {
      status: "not_connected" | "unknown_or_stale"
      reasonCode: string
      evidenceReferences: readonly string[]
    }

export function normalizedCommandInput(input: AiConsoleCapabilityCommandInput): Record<string, unknown> {
  if (input.commandType === "register_capability_candidate") return { commandType: input.commandType, capabilityDomain: input.capabilityDomain, parentCapabilityVersionId: input.parentCapabilityVersionId, modelIdentity: input.modelIdentity, datasetReleaseIdentity: input.datasetReleaseIdentity, trainingParadigm: input.trainingParadigm, expectedRegistryRevision: input.expectedRegistryRevision, reasonText: input.reasonText }
  if (input.commandType === "record_capability_qualification") return { commandType: input.commandType, capabilityVersionId: input.capabilityVersionId, qualificationGateId: input.qualificationGateId, qualificationStatus: input.qualificationStatus, evidenceSha256: input.evidenceSha256, expectedRegistryRevision: input.expectedRegistryRevision, reasonText: input.reasonText }
  return { commandType: input.commandType, capabilityVersionId: input.capabilityVersionId, conditionSchemaId: input.conditionSchemaId, previousReleaseIdentity: input.previousReleaseIdentity, rollbackReleaseIdentity: input.rollbackReleaseIdentity, expectedRegistryRevision: input.expectedRegistryRevision, reasonText: input.reasonText }
}

export function validateCommandInput(input: AiConsoleCapabilityCommandInput) {
  if (!isPlainRecord(input) || !commandTypes.includes(input.commandType)) throw new Error("ai_console_capability_command_input_invalid")
  const common = ["commandType", "expectedRegistryRevision", "idempotencyKeySha256", "reasonText", "actorIdentity", "role", "requestedAtUtc"]
  const specific = input.commandType === "register_capability_candidate"
    ? ["capabilityDomain", "parentCapabilityVersionId", "modelIdentity", "datasetReleaseIdentity", "trainingParadigm"]
    : input.commandType === "record_capability_qualification"
      ? ["capabilityVersionId", "qualificationGateId", "qualificationStatus", "evidenceSha256"]
      : ["capabilityVersionId", "conditionSchemaId", "previousReleaseIdentity", "rollbackReleaseIdentity"]
  if (JSON.stringify(Object.keys(input).sort()) !== JSON.stringify([...common, ...specific].sort())) throw new Error("ai_console_capability_command_field_set_invalid")
  if (!Number.isInteger(input.expectedRegistryRevision) || input.expectedRegistryRevision < 0) throw new Error("ai_console_capability_command_expected_revision_invalid")
  if (!isSha256(input.idempotencyKeySha256) || !isBoundedText(input.reasonText, 4, 240) || input.actorIdentity !== "local_console_operator" || input.role !== "operator" || !isUtcTimestamp(input.requestedAtUtc)) throw new Error("ai_console_capability_command_common_field_invalid")
  if (input.commandType === "register_capability_candidate") {
    if (!aiConsoleCapabilityDomains.includes(input.capabilityDomain) || (input.parentCapabilityVersionId !== null && !isSha256(input.parentCapabilityVersionId))) throw new Error("ai_console_capability_candidate_domain_or_parent_invalid")
    if (![input.modelIdentity, input.datasetReleaseIdentity, input.trainingParadigm].every(isRegisteredIdentity)) throw new Error("ai_console_capability_candidate_asset_invalid")
  } else if (input.commandType === "record_capability_qualification") {
    if (!isSha256(input.capabilityVersionId) || !aiConsoleQualificationGates.includes(input.qualificationGateId) || !(["passed", "failed"] as const).includes(input.qualificationStatus) || !isSha256(input.evidenceSha256)) throw new Error("ai_console_capability_qualification_input_invalid")
  } else if (!isSha256(input.capabilityVersionId) || !isRegisteredIdentity(input.conditionSchemaId) || [input.previousReleaseIdentity, input.rollbackReleaseIdentity].some((identity) => identity !== null && !isSha256(identity))) {
    throw new Error("ai_console_capability_release_input_invalid")
  }
}

export function qualificationSetIsComplete(records: readonly AiConsoleCapabilityQualificationRecord[]): boolean {
  const ordered = [...records].sort((a, b) => a.gateOrder - b.gateOrder)
  return ordered.length === aiConsoleQualificationGates.length && ordered.every((record, index) => record.qualificationGateId === aiConsoleQualificationGates[index] && record.qualificationStatus === "passed")
}

export function isSha256(value: unknown): value is string { return typeof value === "string" && /^[a-f0-9]{64}$/u.test(value) }
export function isUtcTimestamp(value: unknown): value is string { return typeof value === "string" && value.endsWith("Z") && !Number.isNaN(Date.parse(value)) }
export function isRegisteredIdentity(value: unknown): value is string { return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{2,159}$/u.test(value) }
export function isBoundedText(value: unknown, minimum: number, maximum: number): value is string { return typeof value === "string" && value === value.trim() && value.length >= minimum && value.length <= maximum && !/[\u0000-\u001f\u007f]/u.test(value) }
export function isPlainRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value) }
