export const schemaVersion = "ai_console_world_control_registry_store_v1"
export const registryIdentity = "ai_console_world_control_registry"
export const writerIdentity = "ai_console_world_control_registry_writer_v1"
export const executorIdentity = "ai_console_world_control_executor_v1"
const commandTypes = [
  "consume_registered_runtime_frame",
  "pause_frame_publish",
  "resume_frame_publish",
  "rollback_runtime_frame",
  "freeze_visual_updates",
] as const

export type AiConsoleWorldControlCommandType = (typeof commandTypes)[number]

type CommandBase = {
  commandType: AiConsoleWorldControlCommandType
  expectedRegistryRevision: number
  expectedWorldRevision: number
  idempotencyKeySha256: string
  reasonText: string
  actorIdentity: "local_console_operator"
  role: "operator"
  requestedAtUtc: string
}

export type AiConsoleWorldControlCommandInput =
  | (CommandBase & { commandType: "consume_registered_runtime_frame"; runtimeFrameIdentity: string })
  | (CommandBase & { commandType: "pause_frame_publish"; worldId: string })
  | (CommandBase & { commandType: "resume_frame_publish"; worldId: string })
  | (CommandBase & { commandType: "rollback_runtime_frame"; worldId: string; targetRuntimeFrameIdentity: string })
  | (CommandBase & { commandType: "freeze_visual_updates"; worldId: string })

export type AiConsoleWorldControlStateRecord = {
  schemaVersion: "ai_console_world_control_state_v1"
  registryIdentity: typeof registryIdentity
  worldStateRevisionId: string
  stateSequence: number
  worldId: string
  worldRevision: number
  activeRuntimeFrameIdentity: string
  activePublishIdentity: string
  activePublicationRecordSha256: string
  activeFrameTick: number
  consumptionStatus: "consumed"
  publishControlStatus: "publishing" | "paused"
  visualUpdateStatus: "enabled" | "frozen"
  transitionType: AiConsoleWorldControlCommandType
  sourceWorldStateRevisionId: string | null
  rollbackFromRuntimeFrameIdentity: string | null
  rollbackTargetRuntimeFrameIdentity: string | null
  commandId: string
  recordedAtUtc: string
  creationContentSha256: string
  worldStateRecordSha256: string
}

export type AiConsoleWorldControlEventRecord = {
  schemaVersion: "ai_console_world_control_event_v1"
  registryIdentity: typeof registryIdentity
  worldControlEventId: string
  eventSequence: number
  commandId: string
  eventType: AiConsoleWorldControlCommandType
  worldId: string
  sourceWorldStateRevisionId: string | null
  targetWorldStateRevisionId: string
  targetWorldRevision: number
  targetWorldStateRecordSha256: string
  occurredAtUtc: string
  previousEventRecordSha256: string | null
  eventRecordSha256: string
}

export type AiConsoleWorldControlCommandReceipt = {
  schemaVersion: "ai_console_world_control_command_receipt_v1"
  registryIdentity: typeof registryIdentity
  commandId: string
  commandSequence: number
  commandType: AiConsoleWorldControlCommandType
  actorIdentity: "local_console_operator"
  role: "operator"
  targetIdentity: string | null
  expectedRegistryRevision: number
  resultingRegistryRevision: number
  expectedWorldRevision: number
  resultingWorldRevision: number | null
  idempotencyKeySha256: string
  inputSha256: string
  reasonText: string
  validationStatus: "accepted" | "rejected"
  executionStatus: "succeeded" | "rejected"
  resultTerminalId: string
  failureCode: string | null
  eventId: string | null
  requestedAtUtc: string
  finishedAtUtc: string
  executorIdentity: typeof executorIdentity
  previousCommandReceiptSha256: string | null
  commandReceiptSha256: string
}

export type AiConsoleWorldControlMetadata = {
  schemaVersion: typeof schemaVersion
  registryIdentity: typeof registryIdentity
  sourceBoundary: "new_ai_console_only"
  writerIdentity: typeof writerIdentity
  storeRevision: number
  registryRevision: number
  worldCount: number
  worldStateCount: number
  commandCount: number
  eventCount: number
  createdAtUtc: string
  updatedAtUtc: string
  headEventRecordSha256: string | null
  headCommandReceiptSha256: string | null
  metadataSha256: string
}

export type AiConsoleWorldControlCommandResult = {
  receipt: AiConsoleWorldControlCommandReceipt
  worldState: AiConsoleWorldControlStateRecord | null
  event: AiConsoleWorldControlEventRecord | null
  replayed: boolean
  httpStatus: 200 | 201 | 409
}

export type AiConsoleWorldControlRead =
  | {
      status: "connected"
      metadata: AiConsoleWorldControlMetadata
      currentWorldStates: readonly AiConsoleWorldControlStateRecord[]
      stateHistory: readonly AiConsoleWorldControlStateRecord[]
      events: readonly AiConsoleWorldControlEventRecord[]
      receipts: readonly AiConsoleWorldControlCommandReceipt[]
      evidenceReferences: readonly string[]
    }
  | { status: "not_connected" | "unknown_or_stale"; reasonCode: string; evidenceReferences: readonly string[] }

export function validateCommandInput(input: AiConsoleWorldControlCommandInput) {
  if (!isPlainRecord(input) || !commandTypes.includes(input.commandType)) {
    throw new Error("ai_console_world_control_command_input_invalid")
  }
  const common = [
    "commandType", "expectedRegistryRevision", "expectedWorldRevision", "idempotencyKeySha256",
    "reasonText", "actorIdentity", "role", "requestedAtUtc",
  ]
  const specific = input.commandType === "consume_registered_runtime_frame"
    ? ["runtimeFrameIdentity"]
    : input.commandType === "rollback_runtime_frame"
      ? ["worldId", "targetRuntimeFrameIdentity"]
      : ["worldId"]
  if (JSON.stringify(Object.keys(input).sort()) !== JSON.stringify([...common, ...specific].sort())) {
    throw new Error("ai_console_world_control_command_field_set_invalid")
  }
  if (!Number.isInteger(input.expectedRegistryRevision) || input.expectedRegistryRevision < 0
    || !Number.isInteger(input.expectedWorldRevision) || input.expectedWorldRevision < 0
    || !isSha256(input.idempotencyKeySha256) || !isText(input.reasonText, 4, 240)
    || input.actorIdentity !== "local_console_operator" || input.role !== "operator" || !isUtc(input.requestedAtUtc)) {
    throw new Error("ai_console_world_control_command_common_field_invalid")
  }
  if (input.commandType === "consume_registered_runtime_frame" && !isSha256(input.runtimeFrameIdentity)) {
    throw new Error("ai_console_world_control_runtime_frame_identity_invalid")
  }
  if (input.commandType !== "consume_registered_runtime_frame" && !isIdentity(input.worldId)) {
    throw new Error("ai_console_world_control_world_identity_invalid")
  }
  if (input.commandType === "rollback_runtime_frame" && !isSha256(input.targetRuntimeFrameIdentity)) {
    throw new Error("ai_console_world_control_rollback_target_invalid")
  }
}

export function normalizedCommandInput(input: AiConsoleWorldControlCommandInput) {
  const {
    actorIdentity: _actorIdentity,
    role: _role,
    requestedAtUtc: _requestedAtUtc,
    idempotencyKeySha256: _idempotencyKeySha256,
    ...rest
  } = input
  void _actorIdentity
  void _role
  void _requestedAtUtc
  void _idempotencyKeySha256
  return rest
}

function isSha256(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/u.test(value)
}

function isIdentity(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._:/-]{2,159}$/u.test(value)
}

function isText(value: unknown, minimum: number, maximum: number): value is string {
  return typeof value === "string" && value === value.trim() && value.length >= minimum
    && value.length <= maximum && !/[\u0000-\u001f\u007f]/u.test(value)
}

function isUtc(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
