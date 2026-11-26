import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as moduleApi from 'node:module'
import path from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { installWorldSmokeTypeScriptRequireHook } from '../lib/world-smoke-typescript-hook.cjs'

const require = moduleApi.createRequire(import.meta.url)
installWorldSmokeTypeScriptRequireHook({ moduleApi, path, repoRoot: process.cwd(), localRequire: require, fs, ts })
const { resolveMovementCost } = require('../../src/world/space/space-movement-cost.ts')
const { buildSpaceGridFromHomeMapState } = require('../../src/world/space/space-grid-builder.ts')

function input(overrides = {}) {
  return { terrainKind: 'grass', passability: { passability: 'passable' }, occupancy: [],
    traceStrength: 0, spacePressure: 0, humidity: 50, ecologyHealth: 50, ...overrides }
}

test('terrain costs remain distinct and include an explicit unknown terrain', () => {
  const costs = { grass: 34, soil: 46, forest_floor: 54, sand: 62, wetland: 74, stone: 48, built: 42, unknown: 68 }
  for (const [terrainKind, expected] of Object.entries(costs)) {
    const result = resolveMovementCost(input({ terrainKind }))
    assert.equal(result.baseMoveCost, expected)
    assert.equal(result.movementCost, expected)
  }
})

test('blocked cells retain the impassable sentinel despite discounts or pressure', () => {
  const result = resolveMovementCost(input({ passability: { passability: 'blocked', blockedReason: 'structure' },
    traceStrength: 100, spacePressure: 100, humidity: 100, ecologyHealth: 100 }))
  assert.equal(result.movementCost, 999)
  assert.deepEqual(result.movementCostFactors.map(f => f.source), ['terrain', 'passability'])
  assert.equal(result.movementCostFactors[1].reason, 'structure')
})

test('restricted and unknown passability preserve their different penalties and explanations', () => {
  assert.equal(resolveMovementCost(input({ passability: { passability: 'restricted' } })).movementCost, 122)
  const unknown = resolveMovementCost(input({ passability: { passability: 'unknown' } }))
  assert.equal(unknown.movementCost, 86)
  assert.equal(unknown.movementCostFactors[1].reason, 'unknown_passability')
})

test('humidity and ecology thresholds are preserved on both sides', () => {
  for (const [humidity, ecologyHealth, expected] of [[75, 36, 34], [76, 36, 40], [75, 35, 42], [75, 72, 34], [75, 73, 30]]) {
    assert.equal(resolveMovementCost(input({ humidity, ecologyHealth })).movementCost, expected)
  }
})

test('nonblocking occupancy penalty is capped and input objects are not mutated', () => {
  const candidate = input({ occupancy: [...Array.from({ length: 8 }, () => ({ blocksMovement: false })), { blocksMovement: true }] })
  const original = structuredClone(candidate)
  const result = resolveMovementCost(candidate)
  assert.equal(result.movementCost, 52)
  assert.equal(result.movementCostFactors.find(f => f.source === 'occupancy').amount, 18)
  assert.deepEqual(candidate, original)
})

test('rounding, factor order and lower/upper cost clamps are preserved', () => {
  const result = resolveMovementCost(input({ occupancy: [{ blocksMovement: false }], spacePressure: 7,
    humidity: 76, ecologyHealth: 73, traceStrength: 13 }))
  assert.equal(result.movementCost, 39)
  assert.deepEqual(result.movementCostFactors.map(f => f.source),
    ['terrain', 'occupancy', 'space_pressure', 'humidity', 'ecology_health', 'trace_strength'])
  assert.equal(resolveMovementCost(input({ traceStrength: 1000 })).movementCost, 12)
  assert.equal(resolveMovementCost(input({ spacePressure: 1000 })).movementCost, 180)
})

test('the public grid builder consumes the same cost result without changing the map', () => {
  const homeMapState = { worldId: 'space-cost-unit', ownerId: 'unit', seed: 'fixed',
    mapSize: { columns: 5, rows: 5, tileSize: 16 }, zones: [], placements: [],
    resources: { groundHealth: 50, naturalGrowth: 50, materialReadiness: 50, careReadiness: 50, spacePressure: 20, tags: [] },
    constructionPlans: [], mapDiffs: [], createdAt: 0, updatedAt: 0, tags: [] }
  const before = structuredClone(homeMapState)
  const grid = buildSpaceGridFromHomeMapState({ homeMapState })
  assert.equal(grid.cells.length, 25)
  for (const cell of grid.cells) {
    const expected = resolveMovementCost({ terrainKind: cell.terrainKind, passability: cell,
      occupancy: cell.occupancy, traceStrength: cell.traceStrength, spacePressure: 20,
      humidity: cell.humidity, ecologyHealth: cell.ecologyHealth })
    assert.equal(cell.movementCost, expected.movementCost)
    assert.deepEqual(cell.movementCostFactors, expected.movementCostFactors)
  }
  assert.deepEqual(homeMapState, before)
})
