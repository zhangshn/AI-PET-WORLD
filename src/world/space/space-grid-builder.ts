import { clamp } from "@/shared/math/clamp"
import type { HomeMapState } from "@/world/map-state/home-map-state-schema"
import type { TraceField } from "@/world/trace"

import {
  buildSpaceRegions,
  indexPlacement,
  indexZone,
  isPlacementOccupyingCell,
  resolveOccupancy,
  resolveOccupancyKind,
  resolveRegion,
} from "./space-grid-layout"
import { resolveMovementCost } from "./space-movement-cost"
import type {
  SpaceCell,
  SpaceGrid,
  SpaceOccupancy,
  SpaceOccupancyKind,
  SpacePassability,
  SpacePassabilitySource,
  SpaceRegionKind,
  SpaceTerrainKind,
} from "./space-schema"
import { summarizeSpaceGrid } from "./space-summary"
import {
  applyTraceInfluenceToCells,
  buildTraceInfluenceForSpaceGrid,
  resolveTraceLevel,
  resolveTraceStrength,
} from "./space-trace-influence"

export type BuildSpaceGridFromHomeMapStateInput = {
  homeMapState: HomeMapState
  traceField?: TraceField
}

type PassabilityResolution = {
  passability: SpacePassability
  passable: boolean
  blockedReason?: string
  passabilitySource: SpacePassabilitySource
}

export function buildSpaceGridFromHomeMapState(
  input: BuildSpaceGridFromHomeMapStateInput
): SpaceGrid {
  const { homeMapState } = input
  const columns = Math.max(1, Math.round(homeMapState.mapSize.columns))
  const rows = Math.max(1, Math.round(homeMapState.mapSize.rows))
  const tileSize = Math.max(1, Math.round(homeMapState.mapSize.tileSize))
  const indexedPlacements = homeMapState.placements.map((placement) =>
    indexPlacement(placement, {
      columns,
      rows,
      tileSize,
    })
  )
  const indexedZones = homeMapState.zones.map((zone) =>
    indexZone(zone, { columns, rows })
  )
  const cells: SpaceCell[] = []

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const cellPlacements = indexedPlacements
        .filter((indexedPlacement) =>
          isPlacementOccupyingCell(indexedPlacement, {
            row,
            column,
          })
        )
        .map((indexedPlacement) => indexedPlacement.placement)
      const region = resolveRegion({
        row,
        column,
        rows,
        columns,
        indexedZones,
      })
      const occupancy = resolveOccupancy(cellPlacements)
      const occupancyKind = resolveOccupancyKind(occupancy)
      const terrainKind = resolveTerrainKind({
        homeMapState,
        regionKind: region.regionKind,
        occupancyKind,
      })
      const traceStrength = resolveTraceStrength({
        homeMapState,
        indexedPlacements,
        row,
        column,
      })
      const passability = resolvePassability({
        regionKind: region.regionKind,
        occupancy,
        occupancyKind,
      })
      const moistureHint = resolveMoistureHint(homeMapState)
      const ecologyHealthHint = resolveEcologyHealthHint(homeMapState)
      const movementCost = resolveMovementCost({
        terrainKind,
        passability,
        occupancy,
        traceStrength,
        spacePressure: homeMapState.resources.spacePressure,
        humidity: moistureHint,
        ecologyHealth: ecologyHealthHint,
      })
      const coordinate = {
        x: column * tileSize + tileSize / 2,
        y: row * tileSize + tileSize / 2,
        z: resolveZLayer({ occupancyKind, regionKind: region.regionKind }),
        layer: resolveZLayer({ occupancyKind, regionKind: region.regionKind }),
      }

      cells.push({
        id: `space_cell_${column}_${row}`,
        ...coordinate,
        coordinate,
        row,
        column,
        regionId: region.regionId,
        regionType: region.regionKind,
        regionName: region.regionName,
        regionSource: region.regionSource,
        regionKind: region.regionKind,
        terrainKind,
        passability: passability.passability,
        passable: passability.passable,
        blockedReason: passability.blockedReason,
        passabilitySource: passability.passabilitySource,
        baseMoveCost: movementCost.baseMoveCost,
        movementCost: movementCost.movementCost,
        movementCostFactors: movementCost.movementCostFactors,
        occupancyKind,
        occupancy,
        occupancyIds: occupancy.map((item) => item.placementId),
        traceStrength,
        traceLevel: resolveTraceLevel(traceStrength),
        traceInfluenceStrength: 0,
        traceInfluenceFactors: [],
        familiarity: 0,
        familiarityLevel: "unknown",
        humidity: moistureHint,
        ecologyHealth: ecologyHealthHint,
        moistureHint,
        ecologyHealthHint,
      })
    }
  }

  const partialGridWithoutTrace: SpaceGrid = {
    id: `space_grid_${homeMapState.worldId}`,
    worldId: homeMapState.worldId,
    columns,
    rows,
    tileSize,
    width: columns * tileSize,
    height: rows * tileSize,
    cells,
    regions: buildSpaceRegions(cells),
    summary: emptySummary(),
  }
  const traceInfluence = buildTraceInfluenceForSpaceGrid({
    spaceGrid: partialGridWithoutTrace,
    traceField: input.traceField,
  })
  const influencedCells = applyTraceInfluenceToCells({
    cells,
    traceInfluenceByCellId: traceInfluence.traceInfluenceByCellId,
  })
  const partialGrid: SpaceGrid = {
    ...partialGridWithoutTrace,
    cells: influencedCells,
    regions: buildSpaceRegions(influencedCells),
    traceInfluenceSummary: input.traceField ? traceInfluence.summary : undefined,
  }

  return {
    ...partialGrid,
    summary: summarizeSpaceGrid(partialGrid),
  }
}

function resolveTerrainKind(input: {
  homeMapState: HomeMapState
  regionKind: SpaceRegionKind
  occupancyKind: SpaceOccupancyKind
}): SpaceTerrainKind {
  if (
    input.regionKind === "structure" ||
    input.occupancyKind === "structure_object"
  ) {
    return "built"
  }

  if (input.regionKind === "boundary") return "stone"

  const biomeType = input.homeMapState.ecologyState?.biomeType
  const resources = input.homeMapState.resources

  if (biomeType === "desert") return "sand"
  if (biomeType === "oasis") return "wetland"
  if (biomeType === "forest") return "forest_floor"

  if (resources.spacePressure > 76) return "soil"
  if (resources.groundHealth < 34) return "soil"
  if (resources.naturalGrowth > 78) return "forest_floor"

  return "grass"
}

function resolvePassability(input: {
  regionKind: SpaceRegionKind
  occupancy: SpaceOccupancy[]
  occupancyKind: SpaceOccupancyKind
}): PassabilityResolution {
  if (input.regionKind === "blocked") {
    return {
      passability: "blocked",
      passable: false,
      blockedReason: "blocked_region",
      passabilitySource: "blocked_region",
    }
  }

  if (input.regionKind === "unopened") {
    return {
      passability: "blocked",
      passable: false,
      blockedReason: "unopened_region",
      passabilitySource: "unopened_region",
    }
  }

  if (input.regionKind === "locked") {
    return {
      passability: "blocked",
      passable: false,
      blockedReason: "locked_region",
      passabilitySource: "locked_region",
    }
  }

  if (input.regionKind === "boundary") {
    return {
      passability: "restricted",
      passable: false,
      blockedReason: "boundary",
      passabilitySource: "boundary",
    }
  }

  const blockingOccupancy = input.occupancy.find((item) => item.blocksMovement)
  if (blockingOccupancy) {
    return {
      passability: "blocked",
      passable: false,
      blockedReason: `placement:${blockingOccupancy.placementId}`,
      passabilitySource: "placement",
    }
  }

  if (input.occupancyKind === "life_object") {
    return {
      passability: "restricted",
      passable: false,
      blockedReason: "life_object_occupancy",
      passabilitySource: "placement",
    }
  }

  return {
    passability: "passable",
    passable: true,
    passabilitySource: "terrain",
  }
}

function resolveZLayer(input: {
  occupancyKind: SpaceOccupancyKind
  regionKind: SpaceRegionKind
}): number {
  if (input.occupancyKind === "structure_object") return 2
  if (input.occupancyKind === "natural_object") return 1
  if (input.occupancyKind === "life_object") return 1
  if (input.regionKind === "boundary") return 1

  return 0
}

function resolveMoistureHint(homeMapState: HomeMapState): number {
  return clamp(
    Math.round(
      homeMapState.resources.groundHealth * 0.48 +
        homeMapState.resources.naturalGrowth * 0.32 +
        (100 - homeMapState.resources.spacePressure) * 0.2
    ),
    0,
    100
  )
}

function resolveEcologyHealthHint(homeMapState: HomeMapState): number {
  return clamp(
    Math.round(
      homeMapState.resources.groundHealth * 0.62 +
        homeMapState.resources.naturalGrowth * 0.38
    ),
    0,
    100
  )
}

function emptySummary() {
  return {
    totalCells: 0,
    passableCells: 0,
    blockedCells: 0,
    restrictedCells: 0,
    occupiedCells: 0,
    traceInfluencedCells: 0,
    averageMovementCost: 0,
    averageTraceStrength: 0,
    averageFamiliarity: 0,
    regionCounts: {
      home: 0,
      yard: 0,
      nature: 0,
      structure: 0,
      town_connection: 0,
      blocked: 0,
      boundary: 0,
      unopened: 0,
      locked: 0,
      unknown: 0,
    },
    terrainCounts: {
      grass: 0,
      soil: 0,
      forest_floor: 0,
      sand: 0,
      wetland: 0,
      stone: 0,
      built: 0,
      unknown: 0,
    },
    occupancyCounts: {
      empty: 0,
      natural_object: 0,
      structure_object: 0,
      life_object: 0,
      event_anchor: 0,
      unknown: 0,
    },
  }
}
