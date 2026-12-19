import {resolveRuntimePath} from '../../../scripts/lib/runtime-working-directory.mjs'

import { NextResponse } from "next/server"
import { authorizeWorldPlayerRead } from "@/server/world-player-access/session.mjs"
import { readLatestGameMapRuntimeFrameRecord } from "@/world/game-map-frame"
import { createProductionWorldRuntimeStore } from "./world-runtime-production-store"
import { readNaturalPlayerWeather, recentNaturalPlayerHistory, type PlayerHistory } from "./natural-player-history"
import type { NaturalWorldJson, NaturalWorldJsonObject, NaturalWorldRuntimeSaveRecord, WorldRuntimeStoreAdapter } from "./world-runtime-schema"

type ReadGrant = {
  permission: string
  ownerId: string
  playerId: string
  worldId: string
}

type PlayerWeatherProgress =
  | { status: "unavailable" }
  | { status: "stopped"; day: number }
  | { status: "exhausted" | "ongoing"; day: number; validatedThroughDay: number; daysRemaining: number }

function object(value: NaturalWorldJson | undefined): NaturalWorldJsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : undefined
}

type ReadTransition = NonNullable<WorldRuntimeStoreAdapter["readNaturalTransition"]>

async function confirmedHeadEvent(record: NaturalWorldRuntimeSaveRecord, fileSha256: string, read: ReadTransition) {
  const evolution = object(object(record.worldState.payload.environment)?.evolution)
  const businessKey = object(evolution?.commit)?.businessKey
  if (typeof businessKey !== "string") return null
  const {ownerId, playerId, worldId, worldSeed, worldProfileId, regionId} = record
  const event = await read({identity:{ownerId,playerId,worldId,worldSeed,worldProfileId,regionId},businessKey})
  if (event.status !== "found" || !event.receipt || !event.event || event.receipt.fileSha256 !== fileSha256 ||
    event.event.cursor !== record.eventCursor) return null
  return event.event.eventKind
}

export async function readNaturalPlayerView(grant: ReadGrant, includeHistory = false, historyCursor?: string | string[]) {
  if (grant.permission !== "world.read" || grant.worldId !== "mvp-natural-world-001") return null
  const root = resolveRuntimePath("data/world-runtime")
  const store = createProductionWorldRuntimeStore(root)
  const {readNatural, readNaturalTransition} = store
  if (!readNatural || !readNaturalTransition) return null
  const query = {ownerId:grant.ownerId, worldId:grant.worldId, expectedPlayerId:grant.playerId}
  let result = await readNatural(query)
  for (let attempt = 0; attempt < 2; attempt++) {
    if (result.status !== "found" || !result.record || !result.fileSha256) return null
    const view = await projectNaturalPlayerView(grant, root, result.path, result.fileSha256, result.record,
      readNaturalTransition, includeHistory, historyCursor)
    // Frame, service and history reads can span a commit. Rebuild once from the new head.
    const latest = await readNatural(query)
    if (latest.status === "found" && latest.fileSha256 === result.fileSha256) {
      // The final frame lookup can outlive the receipt checked during projection.
      // An unchanged Store hash alone cannot confirm a separate transaction file.
      if (view?.lastEvent && await confirmedHeadEvent(result.record,result.fileSha256,readNaturalTransition) !== view.lastEvent) return null
      return view
    }
    result = latest
  }
  return null
}

async function projectNaturalPlayerView(
  grant: ReadGrant, root: string, recordPath: string, fileSha256: string, record: NaturalWorldRuntimeSaveRecord,
  readTransition: ReadTransition, includeHistory: boolean, historyCursor?: string | string[],
) {
  const evolution = object(object(record.worldState.payload.environment)?.evolution)
  const weather = readNaturalPlayerWeather(evolution, object(record.worldState.payload.environment)?.climate)
  const logicalEnd = evolution?.logicalEndUtc
  const key = object(evolution?.commit)?.businessKey
  let lastEvent: "maintenance" | "evolution" | null = null
  let history: PlayerHistory | null = null
  const frameQuery = {ownerId:grant.ownerId,worldId:grant.worldId,currentTick:record.tick}
  const frame = await readLatestGameMapRuntimeFrameRecord(frameQuery)
  let weatherProgress: PlayerWeatherProgress | null = null
  if (includeHistory) {
    weatherProgress = {status:"unavailable"}
    try {
      const {readNaturalPlayerWeatherProgress} = await import("@/server/world-player-access/weather-progress.mjs")
      const progress = await readNaturalPlayerWeatherProgress(grant,{record,fileSha256})
      if (progress.day === record.tick) {
        if (progress.status === "stopped" && progress.reason === "service_stopped") {
          weatherProgress = {status:"stopped",day:record.tick}
        } else if (((progress.status === "exhausted" && progress.reason === "validated_horizon_exhausted" && progress.daysRemaining === 0) ||
                    (progress.status === "ongoing" && progress.reason === "within_bound" && progress.daysRemaining > 0)) &&
                   Number.isSafeInteger(progress.validatedThroughDay) && Number.isSafeInteger(progress.daysRemaining)) {
          weatherProgress = {status:progress.status,day:record.tick,validatedThroughDay:progress.validatedThroughDay,daysRemaining:progress.daysRemaining}
        }
      }
    } catch {
      // The authorized Store result remains readable if its weather-service evidence cannot be verified.
    }
  }
  // The receipt lives outside the Store file. Verify it after the frame, service
  // and page reads, even for a page that starts at an older cursor.
  if (typeof key === "string") {
    if (includeHistory) {
      history = await recentNaturalPlayerHistory(root, recordPath, record, fileSha256,
        readTransition, historyCursor)
    }
    lastEvent = await confirmedHeadEvent(record,fileSha256,readTransition)
    if (!lastEvent) return null
  }
  // The legacy visual frame record does not certify a native, semantically approved
  // frame for the current natural snapshot. Keep candidates behind that release gate.
  function disposition(read: typeof frame) {
    if (read.status === "empty") return "missing" as const
    if (read.status === "failed") return "unavailable" as const
    if (read.status === "invalid" && !read.warnings.includes("legacy_runtime_frame_missing_natural_world_authority")) {
      return "conflict" as const
    }
    return "unverified" as const
  }
  let frameStatus = disposition(frame)
  if (includeHistory || typeof key === "string") {
    // Publication has a separate transaction from the save. A receipt/history
    // read can span its commit even when the Store SHA and tick stay fixed.
    const latest = await readLatestGameMapRuntimeFrameRecord(frameQuery)
    const next = disposition(latest)
    if (next === "unavailable" || frameStatus === "unavailable") frameStatus = "unavailable"
    else if (next !== frameStatus || latest.status !== frame.status || latest.record?.recordId !== frame.record?.recordId) {
      frameStatus = "conflict"
    }
  }
  return {worldId:record.worldId,tick:record.tick,stateVersion:record.stateVersion,eventCount:record.eventCursor,lastEvent,history,weatherProgress,
    date:typeof logicalEnd === "string" ? logicalEnd.slice(0,10) : null,
    weather,
    frameStatus} as const
}

// A maintenance event can advance the save version without advancing the simulation day.
function optionalSnapshotNumber(params: URLSearchParams, key: string): number | null | undefined {
  const values = params.getAll(key)
  if (values.length === 0) return undefined
  if (values.length !== 1 || !/^\d+$/u.test(values[0])) return null
  const value = Number(values[0])
  return Number.isSafeInteger(value) ? value : null
}

// A request digest only narrows a representation already allowed by the
// caller's publication gate. Never use a candidate or a query as that source.
export function checkRuntimeImageSha(params: URLSearchParams, publishedSha?: string) {
  const values = params.getAll("sha")
  if (values.length > 1) return "duplicate"
  if (values.length && !/^[a-f0-9]{64}$/u.test(values[0])) return "invalid"
  if (!publishedSha || !/^[a-f0-9]{64}$/u.test(publishedSha)) return "unbound"
  if (values.length && values[0] !== publishedSha) return "mismatch"
  return "compatible"
}

export async function readNaturalPlayerFrameResponse(request:Request,worldId:string) {
  const grant=await authorizeWorldPlayerRead(request,worldId)
  const headers={"Cache-Control":"private, no-store",Vary:"Cookie"}
  const blocked = (status:number, reason:string) => NextResponse.json({ok:false,status:reason},{status,headers})
  if (!grant.ok) return blocked(grant.status, grant.errorCode)

  const params = new URL(request.url).searchParams
  const tick = optionalSnapshotNumber(params, "tick")
  if (tick === null) return blocked(400, "runtime_tick_invalid")
  const stateVersion = optionalSnapshotNumber(params, "stateVersion")
  if (stateVersion === null) return blocked(400, "runtime_state_version_invalid")
  const digest = checkRuntimeImageSha(params)
  if (digest === "duplicate" || digest === "invalid") {
    return blocked(400, "runtime_sha_invalid")
  }

  const view = await readNaturalPlayerView(grant)
  if (!view) return blocked(503, "world_state_unavailable")
  if (tick !== undefined && tick !== view.tick) return blocked(409, "natural_frame_tick_mismatch")
  if (stateVersion !== undefined && stateVersion !== view.stateVersion) return blocked(409, "natural_frame_state_version_mismatch")
  // Only a published native image can supply an authoritative digest for comparison.
  const responses = {
    missing: [404, "natural_frame_unpublished"],
    unverified: [409, "natural_frame_unqualified"],
    conflict: [409, "natural_frame_record_conflict"],
    unavailable: [503, "natural_frame_read_unavailable"],
  } as const
  const [status, reason] = responses[view.frameStatus]
  return blocked(status, reason)
}
