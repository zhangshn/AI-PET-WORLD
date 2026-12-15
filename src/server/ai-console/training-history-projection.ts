import { listTrainingHistory, listTrainingCheckpoints } from './training-history-store.mjs'
import { createUnknownOrStaleProjection, type AiConsoleProjectionResult } from './projection-contract'

export async function queryTrainingHistoryProjection(checkpoints = false): Promise<AiConsoleProjectionResult> {
  try {
    const result = checkpoints ? await listTrainingCheckpoints() : await listTrainingHistory()
    return { ...result, dataStatus: result.dataStatus as AiConsoleProjectionResult['dataStatus'], provenance: { ...result.provenance, trustStatus: 'verified_registry' } }
  } catch (error) {
    return createUnknownOrStaleProjection({ sourceIdentity: 'ai-painter-training-history', writerIdentity: 'ai_console_training_history_reader_v1', reasonCode: error instanceof Error ? error.message : 'history_source_unreadable' })
  }
}
