import assert from 'node:assert/strict'
import {rasterizePolygons, rasterizeFootprints} from './current-world-condition-raster.mjs'

const sides = ['north', 'south', 'west', 'east']
export const pathChannelIds = ['terrain_path_ground', 'walkable', 'collision', 'terrain_water']

// A boundary position is a game coordinate. The last row/column supplies its in-map cell.
function locate(point, width, height) {
  assert(point && Number.isFinite(point.x) && Number.isFinite(point.y))
  assert(point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height)
  return {x:Math.min(width - 1, Math.floor(point.x)), y:Math.min(height - 1, Math.floor(point.y))}
}

export function reviewCurrentRegionPath({connectivity, facts, masks, width, height}) {
  assert(Number.isSafeInteger(width) && width > 0 && width <= 1024)
  assert(Number.isSafeInteger(height) && height > 0 && height <= 768)
  const regionId = connectivity.currentRegion.regionId
  const ports = connectivity.edgePorts.filter(p => p.regionId === regionId && p.kind === 'path')
  const edges = connectivity.pathGraph.edges
  // This audit covers the first-region entry-to-port graph. A different graph needs its own traversal.
  if (ports.length !== 1 || edges.length !== 1) return {status:'not_qualified', reason:'unsupported_path_graph'}
  const [port] = ports, [edge] = edges
  const nodes = connectivity.pathGraph.nodes
  if (edge.source !== 'entry_point' || edge.target !== port.edgePortId || !Array.isArray(edge.coordinates) ||
      edge.coordinates.length < 2 || !Array.isArray(nodes) || nodes.length !== 2 || edge.source === edge.target ||
      !nodes.includes(edge.source) || !nodes.includes(edge.target) || !sides.includes(port.boundarySide)) {
    return {status:'not_qualified', reason:'unsupported_path_graph'}
  }
  const source = edge.coordinates[0], endpoint = edge.coordinates.at(-1), side = port.boundarySide
  assert.deepEqual(endpoint, port.boundaryPosition, 'route terminus differs from its declared port')
  const vertical = side === 'west' || side === 'east'
  const outer = {north:0, south:height, west:0, east:width}[side]
  assert.equal(vertical ? endpoint.x : endpoint.y, outer, 'port is off its declared boundary')
  const entry = locate(source, width, height), exit = locate(endpoint, width, height)
  const regions = {
    terrain_path_ground:facts.terrainRegions.filter(r => r.kind === 'path_ground'),
    walkable:facts.walkableRegions, collision:facts.collisionRegions,
    terrain_water:facts.terrainRegions.filter(r => r.kind === 'water'),
  }
  for (const id of pathChannelIds) {
    assert(rasterizePolygons(regions[id], width, height).equals(masks[id]), 'map channel and WorldFacts disagree: ' + id)
  }
  const blocking = rasterizeFootprints(facts.objectFootprints.filter(o => o.blocksMovement), width, height)
  const index = p => p.y * width + p.x
  const cell = i => ({road:!!masks.terrain_path_ground[i], walkable:!!masks.walkable[i],
    collision:!!masks.collision[i], water:!!masks.terrain_water[i], blockingObject:!!blocking[i]})
  const open = new Uint8Array(width * height)
  let traversableCells = 0
  for (let i = 0; i < open.length; i++) {
    if (masks.terrain_path_ground[i] && masks.walkable[i] && !masks.collision[i] && !masks.terrain_water[i] && !blocking[i]) {
      open[i] = 1
      traversableCells++
    }
  }
  const queue = new Int32Array(open.length)
  let reached = 0
  function enqueue(i) {
    if (open[i] === 1) { open[i] = 2; queue[reached++] = i }
  }
  enqueue(index(entry))
  for (let j = 0; j < reached; j++) {
    const i = queue[j], x = i % width
    if (x > 0) enqueue(i - 1)
    if (x < width - 1) enqueue(i + 1)
    if (i >= width) enqueue(i - width)
    if (i + width < open.length) enqueue(i + width)
  }
  let closestReachableBoundaryCell = null, closestOffset = Infinity
  for (let k = 0; k < (vertical ? height : width); k++) {
    const p = vertical ? {x:exit.x, y:k} : {x:k, y:exit.y}, offset = Math.abs(k - (vertical ? exit.y : exit.x))
    if (open[index(p)] === 2 && offset < closestOffset) { closestReachableBoundaryCell = p; closestOffset = offset }
  }
  return {
    status:open[index(exit)] === 2 ? 'passed' : 'failed', scope:'current_region_only', regionId, portId:port.edgePortId,
    side, entry, boundaryPosition:{...endpoint}, port:exit, entrySignals:cell(index(entry)), portSignals:cell(index(exit)),
    traversableCells, reachedFromEntry:reached, closestReachableBoundaryCell,
    neighborRegionId:port.connectsToRegionId, neighborTraversalVerified:false,
  }
}
