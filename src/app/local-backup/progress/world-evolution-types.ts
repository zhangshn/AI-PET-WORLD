export type WorldEvolutionStep = {
  step: number
  logicalStartUtc: string
  logicalEndUtc: string
  values: {precipitation: number; humidity: number; temperature: number; windSpeed: number}
  historyEvents: number
  committed: boolean
}

export type WorldEvolutionProjection = {
  status: 'verified_record' | 'unavailable' | 'conflict'
  label: string
  reason: string
  readAtUtc: string
  observedAtUtc: string | null
  runId: string | null
  worldId: string | null
  formalWorldId: string | null
  formalTick: number | null
  formal?: null | {status: 'pending'} | {
    status: 'verified'
    worldId: string
    tick: number
    stateVersion: number
    eventCursor: number
    kind: string
    logicalEndUtc: string | null
    fileSha256: string
    receiptSha256: string | null
    scheduled: {status: string; accounted: number; remaining: number} | null
    handoff: {status: 'no_weather_successor_registered'; checkedAtUtc: string; registryRevision: number; source: {path: string; sha256: string}} | null
  }
  steps: WorldEvolutionStep[]
  checks: {threeCommits: boolean; historyAffectsOutput: boolean; metadataUnchanged: boolean; independentReadback: boolean} | null
  elapsedSeconds: number | null
  completedAtUtc: string | null
  scope: 'private_integration'
  sources: {path: string; sha256: string}[]
  next: string[]
  workHref: string | null
}
