import type { HomeMapState, MapPlacement } from "@/world/map-state/home-map-state-schema"
import type { TraceFact, TraceField } from "@/world/trace"
import { clamp } from "@/shared/math/clamp"

import type { IndexedPlacement } from "./space-grid-layout"
import type {
  SpaceCell,
  SpaceFamiliarityLevel,
  SpaceTraceStrength,
  SpaceGrid,
  SpaceRegionKind,
  SpaceTraceInfluence,
  SpaceTraceInfluenceFactor,
  SpaceTraceInfluenceSummary,
} from "./space-schema"

export type BuildTraceInfluenceForSpaceGridResult = {
  traceInfluenceByCellId: Record<string, SpaceTraceInfluence>
  summary: SpaceTraceInfluenceSummary
  warnings: string[]
  tags: string[]
}

export function buildTraceInfluenceForSpaceGrid(input: {
  spaceGrid: SpaceGrid
  traceField?: TraceField
}): BuildTraceInfluenceForSpaceGridResult {
  if (!input.traceField || input.traceField.traces.length === 0) {
    const summary = emptySummary()
    return {
      traceInfluenceByCellId: {},
      summary,
      warnings: ["No persisted TraceField was provided."],
      tags: ["space_trace_influence", "no_trace_field"],
    }
  }

  const influences = new Map<string, SpaceTraceInfluence>()
  for (const cell of input.spaceGrid.cells) {
    const factors = buildTraceInfluenceFactorsForCell({
      cell,
      traces: input.traceField.traces,
    })
    if (factors.length === 0) continue

    influences.set(cell.id, {
      cellId: cell.id,
      strength: clamp(
        Math.round(average(factors.map((factor) => factor.strength))),
        0,
        100
      ),
      movementCostDelta: clamp(
        Math.round(sum(factors.map((factor) => factor.movementCostDelta))),
        -24,
        36
      ),
      familiarityDelta: clamp(
        Math.round(sum(factors.map((factor) => factor.familiarityDelta))),
        -10,
        40
      ),
      visualIntensityDelta: clamp(
        Math.round(sum(factors.map((factor) => factor.visualIntensityDelta))),
        -20,
        50
      ),
      factors,
    })
  }
  const traceInfluenceByCellId = Object.fromEntries(influences)
  const summary = summarizeTraceInfluence({
    spaceGrid: input.spaceGrid,
    traceInfluenceByCellId,
    traceField: input.traceField,
  })

  return {
    traceInfluenceByCellId,
    summary,
    warnings: summary.warnings,
    tags: summary.tags,
  }
}

function buildTraceInfluenceFactorsForCell(input: {
  cell: SpaceCell
  traces: TraceFact[]
}): SpaceTraceInfluenceFactor[] {
  return input.traces
    .filter((trace) => isTraceRelatedToCell(trace, input.cell))
    .map((trace) => {
      const weight = trace.strength / 100
      const lifecycleMultiplier = resolveLifecycleMultiplier(trace)

      return {
        traceId: trace.id,
        traceType: trace.type,
        lifecyclePhase: trace.lifecyclePhase,
        movementCostDelta: clamp(
          Math.round(trace.effects.movementCostDelta * weight * lifecycleMultiplier),
          -10,
          12
        ),
        familiarityDelta: clamp(
          Math.round(trace.effects.familiarityDelta * weight * lifecycleMultiplier),
          -4,
          12
        ),
        visualIntensityDelta: clamp(
          Math.round(
            trace.effects.visualIntensityDelta * weight * lifecycleMultiplier
          ),
          -8,
          16
        ),
        strength: trace.strength,
        reason: `trace_effect:${trace.id}`,
      }
    })
}

function isTraceRelatedToCell(trace: TraceFact, cell: SpaceCell): boolean {
  if (trace.relatedCellIds.includes(cell.id)) return true
  if (trace.scope.cellIds.includes(cell.id)) return true
  if (trace.regionKinds.includes(cell.regionKind)) {
    return distanceToTraceArea(trace, cell) <= trace.area.radius
  }

  return false
}

function distanceToTraceArea(trace: TraceFact, cell: SpaceCell): number {
  return Math.hypot(cell.x - trace.area.x, cell.y - trace.area.y)
}

function resolveLifecycleMultiplier(trace: TraceFact): number {
  if (trace.lifecyclePhase === "strengthened") return 1.2
  if (trace.lifecyclePhase === "accumulating") return 1
  if (trace.lifecyclePhase === "repaired") return 0.82
  if (trace.lifecyclePhase === "transformed") return 0.78
  if (trace.lifecyclePhase === "deposited") return 0.45
  if (trace.lifecyclePhase === "decaying") return 0.36
  if (trace.lifecyclePhase === "covered") return 0.28

  return 0.7
}

function summarizeTraceInfluence(input: {
  spaceGrid: SpaceGrid
  traceInfluenceByCellId: Record<string, SpaceTraceInfluence>
  traceField: TraceField
}): SpaceTraceInfluenceSummary {
  const influencedCells = input.spaceGrid.cells.filter(
    (cell) => input.traceInfluenceByCellId[cell.id]
  )
  const familiarRegions = new Set<SpaceRegionKind>()
  const highTraceMovementCostRegions = new Set<SpaceRegionKind>()

  influencedCells.forEach((cell) => {
    const influence = input.traceInfluenceByCellId[cell.id]
    if (influence.familiarityDelta >= 8) familiarRegions.add(cell.regionKind)
    if (influence.movementCostDelta >= 8) {
      highTraceMovementCostRegions.add(cell.regionKind)
    }
  })

  const highMaintenanceTraceCount = input.traceField.traces.filter(
    (trace) => trace.effects.maintenancePriorityDelta >= 4
  ).length

  return {
    totalInfluencedCells: influencedCells.length,
    averageTraceInfluenceStrength: roundMetric(
      average(
        influencedCells.map(
          (cell) => input.traceInfluenceByCellId[cell.id]?.strength ?? 0
        )
      )
    ),
    averageFamiliarity: roundMetric(
      average(
        influencedCells.map(
          (cell) => input.traceInfluenceByCellId[cell.id]?.familiarityDelta ?? 0
        )
      )
    ),
    highMaintenanceTraceCount,
    familiarRegionCount: familiarRegions.size,
    preferredObservationRegions: Array.from(familiarRegions),
    highTraceMovementCostRegions: Array.from(highTraceMovementCostRegions),
    maintenancePriorityHints: input.traceField.traces
      .filter((trace) => trace.effects.maintenancePriorityDelta >= 4)
      .slice(0, 8)
      .map((trace) => trace.id),
    warnings: [],
    tags: [
      "space_trace_influence",
      "read_only_trace_effect_projection",
      "hard_passability_rules_preserved",
    ],
  }
}

function emptySummary(): SpaceTraceInfluenceSummary {
  return {
    totalInfluencedCells: 0,
    averageTraceInfluenceStrength: 0,
    averageFamiliarity: 0,
    highMaintenanceTraceCount: 0,
    familiarRegionCount: 0,
    preferredObservationRegions: [],
    highTraceMovementCostRegions: [],
    maintenancePriorityHints: [],
    warnings: ["No trace influence was projected."],
    tags: ["space_trace_influence", "empty"],
  }
}

function average(values: number[]): number {
  if (values.length === 0) return 0
  return sum(values) / values.length
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function roundMetric(value: number): number {
  return Number(value.toFixed(2))
}

export function applyTraceInfluenceToCells(input: {
  cells: SpaceCell[]
  traceInfluenceByCellId: ReturnType<
    typeof buildTraceInfluenceForSpaceGrid
  >["traceInfluenceByCellId"]
}): SpaceCell[] {
  return input.cells.map((cell) => {
    const influence = input.traceInfluenceByCellId[cell.id]

    if (!influence) return cell

    const movementCostBeforeTrace = cell.movementCost
    const canApplyMovementDelta =
      cell.passability !== "blocked" && cell.passability !== "unknown"
    const movementCostAfterTrace = canApplyMovementDelta
      ? clamp(movementCostBeforeTrace + influence.movementCostDelta, 12, 180)
      : movementCostBeforeTrace
    const familiarity = clamp(
      Math.round((cell.familiarity ?? 0) + influence.familiarityDelta),
      0,
      100
    )
    const traceStrength = clamp(
      Math.max(cell.traceStrength, influence.strength),
      0,
      100
    )
    const movementCostFactors =
      canApplyMovementDelta && influence.factors.length > 0
        ? [
            ...cell.movementCostFactors,
            {
              source: "trace_effect" as const,
              amount: movementCostAfterTrace - movementCostBeforeTrace,
              reason: `trace_effect:${influence.factors
                .map((factor) => factor.traceId)
                .join("+")}`,
            },
          ]
        : cell.movementCostFactors

    return {
      ...cell,
      movementCost: movementCostAfterTrace,
      movementCostFactors,
      traceStrength,
      traceLevel: resolveTraceLevel(traceStrength),
      traceInfluenceStrength: influence.strength,
      traceInfluenceFactors: influence.factors,
      movementCostBeforeTrace,
      movementCostAfterTrace,
      familiarity,
      familiarityLevel: resolveFamiliarityLevel(familiarity),
    }
  })
}

function resolveFamiliarityLevel(value: number): SpaceFamiliarityLevel {
  if (value >= 72) return "habitual"
  if (value >= 52) return "trusted"
  if (value >= 28) return "familiar"
  if (value > 0) return "noticed"

  return "unknown"
}

export function resolveTraceStrength(input: {
  homeMapState: HomeMapState
  indexedPlacements: IndexedPlacement[]
  row: number
  column: number
}): number {
  const tracePlacements = input.indexedPlacements.filter((indexedPlacement) =>
    isMovementTraceCompatibilityPlacement(indexedPlacement.placement)
  )

  if (tracePlacements.length === 0) {
    return 0
  }

  const strongestSignal = tracePlacements.reduce((strength, indexedPlacement) => {
    const distance = Math.hypot(
      indexedPlacement.column - input.column,
      indexedPlacement.row - input.row
    )
    const localSignal = clamp(Math.round(100 - distance * 42), 0, 100)
    return Math.max(strength, localSignal)
  }, 0)
  const resourceBias = Math.round(
    input.homeMapState.resources.groundHealth * 0.08 +
      input.homeMapState.resources.naturalGrowth * 0.12
  )

  return clamp(strongestSignal + resourceBias, 0, 100)
}

export function resolveTraceLevel(traceStrength: number): SpaceTraceStrength {
  if (traceStrength >= 72) return "strong"
  if (traceStrength >= 38) return "medium"
  if (traceStrength > 0) return "weak"

  return "none"
}

function isMovementTraceCompatibilityPlacement(placement: MapPlacement): boolean {
  return placement.layer === "path" || placement.tags.includes("path")
}
