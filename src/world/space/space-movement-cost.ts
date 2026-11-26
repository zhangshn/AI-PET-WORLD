import { clamp } from "@/shared/math/clamp"
import type { SpaceCell, SpaceMovementCostFactor, SpaceOccupancy, SpaceTerrainKind } from "./space-schema"

type MovementCostResolution = {
  baseMoveCost: number
  movementCost: number
  movementCostFactors: SpaceMovementCostFactor[]
}

export function resolveMovementCost(input: {
  terrainKind: SpaceTerrainKind
  passability: Pick<SpaceCell, "passability" | "blockedReason">
  occupancy: SpaceOccupancy[]
  traceStrength: number
  spacePressure: number
  humidity: number
  ecologyHealth: number
}): MovementCostResolution {
  const baseMoveCost = terrainBaseCost(input.terrainKind)
  const movementCostFactors: SpaceMovementCostFactor[] = [
    {
      source: "terrain",
      amount: baseMoveCost,
      reason: `terrain:${input.terrainKind}`,
    },
  ]

  if (input.passability.passability === "blocked") {
    movementCostFactors.push({
      source: "passability",
      amount: 999,
      reason: input.passability.blockedReason ?? "blocked",
    })

    return {
      baseMoveCost,
      movementCost: 999,
      movementCostFactors,
    }
  }

  let cost = baseMoveCost

  if (input.passability.passability === "restricted") {
    cost += 88
    movementCostFactors.push({
      source: "passability",
      amount: 88,
      reason: input.passability.blockedReason ?? "restricted",
    })
  }

  if (input.passability.passability === "unknown") {
    cost += 52
    movementCostFactors.push({
      source: "passability",
      amount: 52,
      reason: "unknown_passability",
    })
  }

  const nonBlockingOccupancyCount = input.occupancy.filter(
    (item) => !item.blocksMovement
  ).length
  if (nonBlockingOccupancyCount > 0) {
    const occupancyCost = Math.min(18, nonBlockingOccupancyCount * 3)
    cost += occupancyCost
    movementCostFactors.push({
      source: "occupancy",
      amount: occupancyCost,
      reason: "non_blocking_placement_occupancy",
    })
  }

  const pressureCost = Math.round(input.spacePressure * 0.24)
  cost += pressureCost
  movementCostFactors.push({
    source: "space_pressure",
    amount: pressureCost,
    reason: "home_resource_space_pressure",
  })

  if (input.humidity >= 76) {
    cost += 6
    movementCostFactors.push({
      source: "humidity",
      amount: 6,
      reason: "high_humidity",
    })
  }

  if (input.ecologyHealth < 36) {
    cost += 8
    movementCostFactors.push({
      source: "ecology_health",
      amount: 8,
      reason: "low_ecology_health",
    })
  } else if (input.ecologyHealth > 72) {
    cost -= 4
    movementCostFactors.push({
      source: "ecology_health",
      amount: -4,
      reason: "healthy_ecology",
    })
  }

  if (input.traceStrength > 0) {
    const traceDiscount = Math.round(input.traceStrength * 0.12)
    cost -= traceDiscount
    movementCostFactors.push({
      source: "trace_strength",
      amount: -traceDiscount,
      reason: "read_only_existing_trace_signal",
    })
  }

  return {
    baseMoveCost,
    movementCost: clamp(cost, 12, 180),
    movementCostFactors,
  }
}

function terrainBaseCost(terrainKind: SpaceTerrainKind): number {
  const terrainBaseCostMap: Record<SpaceTerrainKind, number> = {
    grass: 34,
    soil: 46,
    forest_floor: 54,
    sand: 62,
    wetland: 74,
    stone: 48,
    built: 42,
    unknown: 68,
  }

  return terrainBaseCostMap[terrainKind]
}
