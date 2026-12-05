import { fileHashMatches, physicalArtifactHashMatches, runDirectoryContainsRgb } from "./complete-world-model-evidence.mjs"

const stageRequirements = [
  { width: 256, height: 192 },
  { width: 512, height: 384 },
  { width: 1024, height: 768 },
]

export function validTrainingCheckpoint(version, stage, checkpoint, config, parent) {
  if (version !== "v5" && version !== "v6") return false
  const { width, height } = stageRequirements[stage]
  return checkpoint?.schemaVersion === config?.requiredCheckpointProvenance
    && checkpoint?.status === "conditional_denoiser_training_completed_pending_validation"
    && checkpoint?.ownership === "project_owned_architecture_ai_assisted_cold_start_weights"
    && checkpoint?.trainingLane === "ai_assisted_cold_start"
    && checkpoint?.modelId === config?.modelId
    && checkpoint?.architectureVersion === config?.architectureVersion
    && checkpoint?.conditionChannels === 23
    && checkpoint?.conditionBoundSampleCount === 21
    && checkpoint?.resolutionStage?.width === width
    && checkpoint?.resolutionStage?.height === height
    && checkpoint?.programValidated === true
    && checkpoint?.denoiserTrained === true
    && checkpoint?.formalInferenceEligible === false
    && checkpoint?.thirdPartyWeightsLoaded === false
    && checkpoint?.connectivityCoverage?.thresholdMet === true
    && (stage === 0
      ? checkpoint?.parentDenoiserCheckpointPath === null && checkpoint?.parentDenoiserCheckpointSha256 === null
      : checkpoint?.parentDenoiserCheckpointSha256 === parent?.checkpointSha256
        && fileHashMatches(checkpoint?.parentDenoiserCheckpointPath, checkpoint?.parentDenoiserCheckpointSha256))
    && checkpoint?.bestCheckpointMetric === config?.training?.bestCheckpointMetric
    && checkpoint?.denoiserLossVersion === config?.training?.denoiserLossVersion
    && Number.isInteger(checkpoint?.bestEpoch)
    && checkpoint.bestEpoch >= 1
    && checkpoint.bestEpoch <= config?.training?.denoiserEpochs
    && Number.isFinite(checkpoint?.bestValidationMetric)
    && Array.isArray(checkpoint?.metrics)
    && checkpoint.metrics.length === config?.training?.denoiserEpochs
    && (version === "v5" || checkpoint?.splitMetrics?.challenge?.metricsReadDuringTraining === false)
    && checkpoint?.automaticStorage === true
    && !runDirectoryContainsRgb(checkpoint?.checkpointPath)
    && fileHashMatches(checkpoint?.checkpointPath, checkpoint?.checkpointSha256)
    && fileHashMatches(checkpoint?.conditionEvidencePath, checkpoint?.conditionEvidenceSha256)
    && fileHashMatches(checkpoint?.algorithmEvidencePath, checkpoint?.algorithmEvidenceSha256)
}

export function validTrainingCatalog(version, stage, { artifacts, events }) {
  if (version !== "v5" && version !== "v6") return false
  // V5's final run binds all six artifacts, including any latest pointer.
  const hashAll = version === "v5" && stage === 2
  const expectedRows = stage === 2 ? 6 : 5
  const allowLatestPointers = version === "v6" && stage === 0
  const checked = hashAll ? artifacts : artifacts.filter(
    (artifact) => !String(artifact?.logical_path ?? "").endsWith("/latest.json"),
  )
  return (allowLatestPointers || artifacts.length === expectedRows)
    && checked.length === (hashAll ? 6 : 5)
    && checked.every(physicalArtifactHashMatches)
    && events.length === 2
    && events.some((event) => event.kind === "training_run_started" && event.status === "running")
    && events.some((event) => event.kind === "training_run_completed" && event.status === "success")
    && events.every((event) => event.title && event.title_zh)
}
