import { clamp } from "@/shared/math/clamp"
import type { HomeZone, MapPlacement } from "@/world/map-state/home-map-state-schema"

import type {
  SpaceCell,
  SpaceOccupancy,
  SpaceOccupancyKind,
  SpaceRegion,
  SpaceRegionKind,
  SpaceRegionSource,
} from "./space-schema"

export type IndexedPlacement = {
  placement: MapPlacement
  column: number
  row: number
}

type IndexedZone = {
  zone: HomeZone
  minColumn: number
  maxColumn: number
  minRow: number
  maxRow: number
  kind: SpaceRegionKind
  priority: number
  area: number
}

type RegionResolution = {
  regionId: string
  regionKind: SpaceRegionKind
  regionName: string
  regionSource: SpaceRegionSource
  zoneId?: string
}

export function indexPlacement(
  placement: MapPlacement,
  input: {
    columns: number
    rows: number
    tileSize: number
  }
): IndexedPlacement {
  const column =
    placement.x <= input.columns
      ? Math.round(placement.x) - 1
      : Math.floor(placement.x / input.tileSize)
  const row =
    placement.y <= input.rows
      ? Math.round(placement.y) - 1
      : Math.floor(placement.y / input.tileSize)

  return {
    placement,
    column: clamp(column, 0, input.columns - 1),
    row: clamp(row, 0, input.rows - 1),
  }
}

export function indexZone(
  zone: HomeZone,
  input: {
    columns: number
    rows: number
  }
): IndexedZone {
  const minColumn = clamp(Math.round(zone.bounds.x) - 1, 0, input.columns - 1)
  const minRow = clamp(Math.round(zone.bounds.y) - 1, 0, input.rows - 1)
  const maxColumn = clamp(
    Math.round(zone.bounds.x + zone.bounds.width - 1) - 1,
    minColumn,
    input.columns - 1
  )
  const maxRow = clamp(
    Math.round(zone.bounds.y + zone.bounds.height - 1) - 1,
    minRow,
    input.rows - 1
  )

  return {
    zone,
    minColumn,
    maxColumn,
    minRow,
    maxRow,
    kind: resolveZoneRegionKind(zone),
    priority: resolveZonePriority(zone),
    area: Math.max(1, (maxColumn - minColumn + 1) * (maxRow - minRow + 1)),
  }
}

export function isPlacementOccupyingCell(
  indexedPlacement: IndexedPlacement,
  cell: {
    row: number
    column: number
  }
): boolean {
  const radius = resolveOccupancyRadius(indexedPlacement.placement)
  return (
    Math.abs(indexedPlacement.column - cell.column) <= radius &&
    Math.abs(indexedPlacement.row - cell.row) <= radius
  )
}

function resolveOccupancyRadius(placement: MapPlacement): number {
  if (placement.layer === "structure") return 1
  if (placement.layer === "facility") return 1
  if (placement.layer === "nature" && placement.scale > 1.1) return 1

  return 0
}

export function resolveRegion(input: {
  row: number
  column: number
  rows: number
  columns: number
  indexedZones: IndexedZone[]
}): RegionResolution {
  if (
    input.row === 0 ||
    input.column === 0 ||
    input.row === input.rows - 1 ||
    input.column === input.columns - 1
  ) {
    return {
      regionId: "boundary:map-edge",
      regionKind: "boundary",
      regionName: labelForRegionKind("boundary"),
      regionSource: "boundary",
    }
  }

  const zone = findZoneForCell({
    row: input.row,
    column: input.column,
    indexedZones: input.indexedZones,
  })

  if (zone) {
    return {
      regionId: `zone:${zone.zone.id}`,
      regionKind: zone.kind,
      regionName: zone.zone.name || labelForRegionKind(zone.kind),
      regionSource: "home_map_zone",
      zoneId: zone.zone.id,
    }
  }

  return resolveFallbackRegion({
    row: input.row,
    column: input.column,
    rows: input.rows,
    columns: input.columns,
  })
}

function findZoneForCell(input: {
  row: number
  column: number
  indexedZones: IndexedZone[]
}): IndexedZone | null {
  const matches = input.indexedZones.filter(
    (indexedZone) =>
      input.column >= indexedZone.minColumn &&
      input.column <= indexedZone.maxColumn &&
      input.row >= indexedZone.minRow &&
      input.row <= indexedZone.maxRow
  )

  if (matches.length === 0) return null

  return matches.sort((left, right) => {
    if (right.priority !== left.priority) {
      return right.priority - left.priority
    }

    return left.area - right.area
  })[0]
}

function resolveFallbackRegion(input: {
  row: number
  column: number
  rows: number
  columns: number
}): RegionResolution {
  const xRatio = (input.column + 0.5) / input.columns
  const yRatio = (input.row + 0.5) / input.rows
  const centerDistance = Math.hypot(xRatio - 0.5, yRatio - 0.5)
  const kind: SpaceRegionKind =
    centerDistance < 0.18 ? "home" : centerDistance < 0.34 ? "yard" : "nature"

  return {
    regionId: `fallback:${kind}`,
    regionKind: kind,
    regionName: `Fallback ${labelForRegionKind(kind)}`,
    regionSource: "fallback",
  }
}

function resolveZoneRegionKind(zone: HomeZone): SpaceRegionKind {
  if (hasAnyToken(zone, ["town_connection", "town-connection"])) {
    return "town_connection"
  }

  if (hasAnyToken(zone, ["blocked", "sealed"])) {
    return "blocked"
  }

  if (hasAnyToken(zone, ["unopened"])) {
    return "unopened"
  }

  if (hasAnyToken(zone, ["locked"])) {
    return "locked"
  }

  if (zone.type === "temporary_shelter") return "home"
  if (zone.type === "quiet_living") return "home"
  if (zone.type === "storage_tools") return "structure"
  if (zone.type === "natural_boundary") return "nature"

  return "yard"
}

function resolveZonePriority(zone: HomeZone): number {
  if (zone.type === "temporary_shelter") return 100
  if (zone.type === "quiet_living") return 95
  if (zone.type === "storage_tools") return 88
  if (zone.type === "initial_care") return 84
  if (zone.type === "entry_area") return 80
  if (zone.type === "visual_center") return 60
  if (zone.type === "natural_boundary") return 10

  return 1
}

export function resolveOccupancy(placements: MapPlacement[]): SpaceOccupancy[] {
  return placements
    .filter((placement) => placement.layer !== "ground" && placement.layer !== "edge")
    .map((placement) => {
      const objectType = resolvePlacementOccupancyKind(placement)

      return {
        objectId: placement.assetId,
        objectType,
        placementId: placement.id,
        blocksMovement: resolvesBlocksMovement(placement),
        blocksVision: resolvesBlocksVision(placement),
        layer: placement.layer,
        source: "placement",
        tags: placement.tags,
      }
    })
}

export function resolveOccupancyKind(occupancy: SpaceOccupancy[]): SpaceOccupancyKind {
  if (occupancy.length === 0) return "empty"
  if (occupancy.some((item) => item.objectType === "structure_object")) {
    return "structure_object"
  }

  if (occupancy.some((item) => item.objectType === "life_object")) {
    return "life_object"
  }

  if (occupancy.some((item) => item.objectType === "natural_object")) {
    return "natural_object"
  }

  if (occupancy.some((item) => item.objectType === "event_anchor")) {
    return "event_anchor"
  }

  return "unknown"
}

function resolvePlacementOccupancyKind(
  placement: MapPlacement
): SpaceOccupancyKind {
  if (placement.layer === "structure" || placement.layer === "facility") {
    return "structure_object"
  }

  if (placement.layer === "actor") return "life_object"
  if (placement.layer === "nature") return "natural_object"
  if (
    placement.layer === "path" ||
    placement.layer === "zone" ||
    placement.layer === "surface-decoration" ||
    placement.layer === "atmosphere"
  ) {
    return "event_anchor"
  }

  return "unknown"
}

function resolvesBlocksMovement(placement: MapPlacement): boolean {
  if (placement.layer === "structure" || placement.layer === "facility") {
    return true
  }

  if (placement.layer === "nature") {
    return hasAnyToken(placement, [
      "tree",
      "large",
      "canopy",
      "rock",
      "stone",
      "blocked",
      "barrier",
    ])
  }

  return false
}

function resolvesBlocksVision(placement: MapPlacement): boolean {
  if (placement.layer === "structure" || placement.layer === "facility") {
    return true
  }

  return placement.layer === "nature" && hasAnyToken(placement, ["tree", "canopy"])
}

export function buildSpaceRegions(cells: SpaceCell[]): SpaceRegion[] {
  const cellsByRegion = new Map<string, SpaceCell[]>()
  for (const cell of cells) {
    const group = cellsByRegion.get(cell.regionId)
    if (group) group.push(cell)
    else cellsByRegion.set(cell.regionId, [cell])
  }

  return Array.from(cellsByRegion, ([regionId, regionCells]) => {
    const firstCell = regionCells[0]
    const movementCostCells = regionCells.filter(
      (cell) => cell.passability !== "blocked" && cell.passability !== "unknown"
    )

    return {
      id: regionId,
      kind: firstCell?.regionKind ?? "unknown",
      label:
        firstCell?.regionName ??
        labelForRegionKind(firstCell?.regionKind ?? "unknown"),
      source: firstCell?.regionSource ?? "fallback",
      zoneIds: Array.from(
        new Set(
          regionCells
            .map((cell) =>
              cell.regionId.startsWith("zone:")
                ? cell.regionId.replace("zone:", "")
                : ""
            )
            .filter(Boolean)
        )
      ),
      fallback: regionCells.some((cell) => cell.regionSource === "fallback"),
      bounds: regionBounds(regionCells),
      cellIds: regionCells.map((cell) => cell.id),
      passableCells: regionCells.filter((cell) => cell.passable).length,
      blockedCells: regionCells.filter((cell) => !cell.passable).length,
      averageMovementCost: average(
        movementCostCells.map((cell) => cell.movementCost)
      ),
      averageTraceStrength: average(
        regionCells.map((cell) => cell.traceStrength)
      ),
    }
  })
}

function regionBounds(cells: SpaceCell[]): SpaceRegion["bounds"] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { x, y } of cells) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return { minX, minY, maxX, maxY }
}

function labelForRegionKind(kind: SpaceRegionKind): string {
  if (kind === "home") return "Home core"
  if (kind === "yard") return "Yard"
  if (kind === "nature") return "Nature area"
  if (kind === "structure") return "Structure area"
  if (kind === "town_connection") return "Town connection"
  if (kind === "blocked") return "Blocked area"
  if (kind === "boundary") return "Boundary"
  if (kind === "unopened") return "Unopened area"
  if (kind === "locked") return "Locked area"

  return "Unknown area"
}

function hasAnyToken(
  item: MapPlacement | HomeZone,
  tokens: string[]
): boolean {
  const itemTokens = [
    item.id,
    "assetId", "kind",
    "label" in item ? item.label : item.name,
    "layer" in item ? item.layer : item.type,
    ...item.tags,
  ].map((token) => token.toLowerCase())

  return tokens.some((token) =>
    itemTokens.some((itemToken) => itemToken.includes(token))
  )
}

function average(values: number[]): number {
  if (values.length === 0) {
    return 0
  }

  return Number(
    (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)
  )
}
