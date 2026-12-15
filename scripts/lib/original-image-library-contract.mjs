export const ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION = "original-image-intake-request-v1"
export const CURRENT_ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION = "original-image-intake-request-v2"
export const ORIGINAL_IMAGE_RECORD_SCHEMA_VERSION = "original-image-record-v1"
export const ORIGINAL_IMAGE_INDEX_SCHEMA_VERSION = "original-image-library-index-v1"
export const ORIGINAL_IMAGE_COLLECTION_ID = "natural-home-v1"

export const ORIGINAL_IMAGE_CATEGORIES = new Set([
  "complete-maps",
  "terrain",
  "vegetation",
  "natural-objects",
  "transitions",
])

export const ORIGINAL_IMAGE_SOURCE_TYPES = new Set([
  "owner_created",
  "commissioned_full_assignment",
  "local_model_generated",
  "external_unreviewed",
  "external_model_generated",
  "online_model_generated",
  "openai_generated",
  "unknown",
])

export function validateOriginalImageIntakeRequest(request) {
  const failures = []
  check([ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION, CURRENT_ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION].includes(request?.schemaVersion), failures, "invalid_intake_request_schema")
  check(ORIGINAL_IMAGE_CATEGORIES.has(request?.categoryId), failures, "invalid_original_image_category")
  check(typeof request?.title === "string" && request.title.trim().length > 0, failures, "title_missing")
  check(typeof request?.imagePath === "string" && /\.(png|jpe?g|webp)$/i.test(request.imagePath), failures, "image_path_missing_or_unsupported")
  check(ORIGINAL_IMAGE_SOURCE_TYPES.has(request?.source?.sourceType), failures, "source_type_missing_or_invalid")
  check(typeof request?.source?.creationMethod === "string" && request.source.creationMethod.length > 0, failures, "creation_method_missing")
  check(typeof request?.source?.rightsHolder === "string" && request.source.rightsHolder.length > 0, failures, "rights_holder_missing")
  for (const field of ["thirdPartyContentUsed", "thirdPartyGenerativeModelUsed", "copiedFromExistingWork"]) {
    check(typeof request?.source?.[field] === "boolean", failures, `${field}_missing`)
  }
  for (const field of ["worldProfileId", "biomeType", "snapshotId"]) {
    check(isSafeOriginalImageId(request?.worldBinding?.[field]), failures, `world_binding_${field}_missing_or_invalid`)
  }
  check(typeof request?.worldBinding?.snapshotPath === "string" && request.worldBinding.snapshotPath.length > 0, failures, "world_binding_snapshot_path_missing")
  check(typeof request?.worldBinding?.snapshotIsFinal === "boolean", failures, "world_binding_snapshot_finality_missing")
  validateCategoryClassification(request, failures)
  for (const field of ["layerFiles", "conditionFiles", "rightsFiles", "reviewFiles"]) {
    check(request?.[field] === undefined || validStringArray(request[field]), failures, `${field}_invalid`)
  }
  if (request?.source?.sourceType === "openai_generated") {
    check(request.schemaVersion === CURRENT_ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION,
      failures, "historical_ai_cold_start_intake_retired")
    check(isCurrentPolicyAiAssistedColdStartSource(request), failures, "openai_cold_start_authorization_or_provenance_missing")
  }
  if (request?.schemaVersion === CURRENT_ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION) {
    check(request.categoryId === "complete-maps" && isSafeOriginalImageId(request.recordId), failures, "current_intake_requires_complete_map_identity")
    check(isCurrentPolicyAiAssistedColdStartSource(request), failures, "current_source_correction_provenance_missing")
    check(!hasLegacyApprovalFields(request), failures, "current_intake_legacy_approval_field_forbidden")
  }
  return failures
}

// The independent geometry producer records the reservation and binds the original measurement assignment.
export function verifyMeasuredWindowPurpose(task, pack, split, readBound, freeze) {
  const evaluationTask = [task?.datasetReleaseIdentity, pack?.datasetReleaseIdentity]
    .some(identity => typeof identity === "string" && identity.startsWith("unreleased-evaluation-input-"))
  if (!evaluationTask && !freeze) return null
  if (!task?.sourceBindings?.sourceGeometry) throw new Error("measured evaluation requires the bound task and source geometry")
  const sourceGeometry = task.sourceBindings.sourceGeometry
  const geometry = readBound(sourceGeometry)
  const slot = geometry.worldFacts?.v7SlotBinding
  const window = task.directorPlan?.measuredWindowIdentity
  if (!slot || !window || slot.candidateId !== window || slot.split !== split
    || geometry.worldId !== task.worldId || geometry.regionId !== task.regionId)
    throw new Error("requested split or task differs from frozen window purpose in source geometry")
  const measurementPlan = { path: slot.measurementWindowPlanPath, sha256: slot.measurementWindowPlanSha256 }
  const { assignment } = readBound(measurementPlan)
  if (assignment?.candidateId !== window || assignment.slotId !== slot.slotId || assignment.split !== split)
    throw new Error("geometry purpose differs from original measurement assignment")
  if (freeze) {
    const matches = freeze.windows?.filter(row => row.window === window)
    if (matches?.length !== 1 || matches[0].role !== split || matches[0].localNumericSlot !== slot.slotId)
      throw new Error("batch purpose freeze differs from measured window assignment")
  }
  return { window, slotId: slot.slotId, split, sourceGeometry, measurementPlan }
}

export function directorySegmentsForRequest(request) {
  const category = request.categoryId
  const classification = request.classification ?? {}
  if (category === "complete-maps") return [category]
  if (category === "terrain") return [category, classification.terrainType, classification.stateId]
  if (category === "vegetation") {
    return [category, classification.plantKind, classification.speciesId, classification.lifeStage, classification.season]
  }
  if (category === "natural-objects") return [category, classification.objectKind, classification.stateId]
  if (category === "transitions") return [category, classification.transitionKind]
  return [category]
}

export function isBlockedOriginalImageSource(request) {
  if (isCurrentPolicyAiAssistedColdStartSource(request)) return false
  if (isOwnerAuthorizedAiAssistedColdStartSource(request)) return false
  return request?.source?.thirdPartyContentUsed === true
    || request?.source?.thirdPartyGenerativeModelUsed === true
    || request?.source?.copiedFromExistingWork === true
    || ["external_unreviewed", "external_model_generated", "online_model_generated", "openai_generated", "unknown"].includes(request?.source?.sourceType)
}

// Shape recognition only. The receiving program must verify real bound bytes
// before writing a record; this predicate never grants training eligibility.
export function isCurrentPolicyAiAssistedColdStartSource(request) {
  return request?.schemaVersion === CURRENT_ORIGINAL_IMAGE_INTAKE_SCHEMA_VERSION
    && request?.source?.sourceType === "openai_generated"
    && request.source.thirdPartyContentUsed === false
    && request.source.thirdPartyGenerativeModelUsed === true
    && request.source.copiedFromExistingWork === false
    && request?.aiAssistedColdStart?.trainingLane === "ai_assisted_cold_start"
    && ((request?.sourceCorrection?.schemaVersion === "source-correction-intake-evidence-request-v1"
         && request.aiAssistedColdStart.policyVersion === "AI-PAINTER-DATA-PROVENANCE-1.8")
      || (request?.sourceCorrection?.schemaVersion === "source-correction-intake-evidence-request-v2"
         && /^AI-PAINTER-DATA-PROVENANCE-\d+\.\d+$/.test(request.aiAssistedColdStart.policyVersion)))
}

function hasLegacyApprovalFields(value) {
  if (!value || typeof value !== "object") return false
  return Object.entries(value).some(([key, child]) =>
    /^(owner(?:Authorization|Command|Review|Decision|Signature|Approval)|waiting_owner)/i.test(key)
    || hasLegacyApprovalFields(child))
}

export function isOwnerAuthorizedAiAssistedColdStartSource(request) {
  const source = request?.source
  const coldStart = request?.aiAssistedColdStart
  return source?.sourceType === "openai_generated"
    && source?.thirdPartyContentUsed === false
    && source?.thirdPartyGenerativeModelUsed === true
    && source?.copiedFromExistingWork === false
    && coldStart?.policyVersion === "owner-authorized-ai-assisted-cold-start-v1"
    && isOwnerAuthorizedAiAssistedColdStartRef(coldStart?.ownerAuthorizationRef)
    && coldStart?.trainingLane === "ai_assisted_cold_start"
    && typeof coldStart?.generatorProvider === "string"
    && coldStart.generatorProvider.length > 0
    && typeof coldStart?.generatorSystem === "string"
    && coldStart.generatorSystem.length > 0
    && typeof coldStart?.promptEvidencePath === "string"
    && coldStart.promptEvidencePath.length > 0
}

export function isOwnerAuthorizedAiAssistedColdStartRef(value) {
  return value === "conversation-owner-authorization-2026-07-13"
    || value === "owner-authorized-v7-remaining-104-continuous-batch-20260723"
    || value === "owner-authorized-thailand-rebuild64-complete-batch-generation-20260731"
    || value === "owner-authorized-thailand-rebuild64-remaining63-full-world-rgb-generation-20260801"
    || value === "owner-authorized-thailand-rebuild64-failed8-rgb-replacements-20260801"
    || value === "owner-authorized-thailand-rebuild64-cross-modal-rgb-collapse-prevention-20260801"
    || value === "owner-authorized-earth-reference-naturalized-complete-map-single-rgb-20260725"
    || /^owner-authorized-autonomous-world-rebuild-\d{3}-single-rgb-\d{8}$/.test(value ?? "")
    || /^project-owner-authorization-\d{4}-\d{2}-\d{2}-v7-capacity-slot-\d{3}-single-rgb-generation(?:-attempt-\d+)?$/.test(value ?? "")
}

export function isSafeOriginalImageId(value) {
  return typeof value === "string" && /^[a-z0-9][a-z0-9_-]{1,95}$/.test(value)
}

function validateCategoryClassification(request, failures) {
  const classification = request?.classification ?? {}
  const required = {
    "complete-maps": ["mapScope"],
    terrain: ["terrainType", "stateId"],
    vegetation: ["plantKind", "speciesId", "lifeStage", "season"],
    "natural-objects": ["objectKind", "stateId"],
    transitions: ["transitionKind"],
  }[request?.categoryId] ?? []
  for (const field of required) {
    check(isSafeOriginalImageId(classification[field]), failures, `classification_${field}_missing_or_invalid`)
  }
}

function validStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item.length > 0)
}

function check(condition, failures, code) {
  if (!condition && !failures.includes(code)) failures.push(code)
}
