import {resolveRuntimePath} from '../../../scripts/lib/runtime-working-directory.mjs'

import { createHash } from "node:crypto"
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

type PlayerFrame =
  | {status:"missing"|"conflict"|"unavailable"|"unverified"; revision?:string}
  | {status:"published"; revision:string; imageSha256:string; bytes:Uint8Array}

const validDigest = (value:unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value)

async function readPlayerFrame(grant: ReadGrant, record: NaturalWorldRuntimeSaveRecord, fileSha256: string): Promise<PlayerFrame> {
  try {
    const {readPublishedNaturalFrame} = await import("../game-map-frame/natural-frame-publication.mjs")
    const publication = await readPublishedNaturalFrame({record, fileSha256})
    if (publication.status === "published") {
      if (record.ownerId !== grant.ownerId || record.playerId !== grant.playerId || record.worldId !== grant.worldId ||
        publication.width !== 1024 || publication.height !== 768 || !Buffer.isBuffer(publication.bytes) ||
        !publication.bytes.length || !validDigest(publication.publishIdentity) || !validDigest(publication.pixelSha256)) return {status:"conflict"}
      // Never reopen a path after the publication gate has verified the snapshot and its native pixels.
      const bytes = new Uint8Array(publication.bytes)
      const digest = createHash("sha256").update(bytes).digest("hex")
      if (digest !== publication.imageSha256) return {status:"conflict"}
      return {status:"published", revision:publication.publishIdentity, imageSha256:digest, bytes}
    }
    if (publication.status === "unavailable") return {status:"unavailable"}
    if (publication.status === "unverified") return {status:"unverified"}
    if (publication.status !== "missing") return {status:"conflict"}

    // Retain legacy journal diagnostics for an empty native slot. A compositor
    // record can never qualify as a natural frame or supply its image bytes.
    const legacy = await readLatestGameMapRuntimeFrameRecord({ownerId:grant.ownerId, worldId:grant.worldId, currentTick:record.tick})
    if (legacy.status === "empty") return {status:"missing"}
    if (legacy.status === "failed") return {status:"unavailable"}
    if (legacy.status === "invalid" && !legacy.warnings.includes("legacy_runtime_frame_missing_natural_world_authority")) {
      return {status:"conflict"}
    }
    return {status:"unverified", revision:legacy.status + ":" + (legacy.record?.recordId ?? "")}
  } catch {
    return {status:"unavailable"}
  }
}

export async function readNaturalPlayerView(grant: ReadGrant, includeHistory = false, historyCursor?: string | string[]) {
  const snapshot = await readPlayerSnapshot(grant,includeHistory,historyCursor)
  return snapshot?.view ?? null
}

async function readPlayerSnapshot(grant: ReadGrant, includeHistory = false, historyCursor?: string | string[]) {
  if (grant.permission !== "world.read" || grant.worldId !== "mvp-natural-world-001") return null
  const root = resolveRuntimePath("data/world-runtime")
  const store = createProductionWorldRuntimeStore(root)
  const {readNatural, readNaturalTransition} = store
  if (!readNatural || !readNaturalTransition) return null
  const query = {ownerId:grant.ownerId, worldId:grant.worldId, expectedPlayerId:grant.playerId}
  let result = await readNatural(query)
  for (let attempt = 0; attempt < 2; attempt++) {
    if (result.status !== "found" || !result.record || !result.fileSha256) return null
    const snapshot = await projectNaturalPlayerView(grant, root, result.path, result.fileSha256, result.record,
      readNaturalTransition, includeHistory, historyCursor)
    // Frame, service and history reads can span a commit. Rebuild once from the new head.
    const latest = await readNatural(query)
    if (latest.status === "found" && latest.fileSha256 === result.fileSha256) {
      // The final frame lookup can outlive the receipt checked during projection.
      // An unchanged Store hash alone cannot confirm a separate transaction file.
      if (snapshot?.view.lastEvent && await confirmedHeadEvent(result.record,result.fileSha256,readNaturalTransition) !== snapshot.view.lastEvent) return null
      return snapshot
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
  let frame = await readPlayerFrame(grant,record,fileSha256)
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
  // Publication has its own transaction. A Store match cannot pin a publication across a history read.
  if (includeHistory || typeof key === "string" || frame.status === "published") {
    const latest = await readPlayerFrame(grant,record,fileSha256)
    if (latest.status === "unavailable" || frame.status === "unavailable") frame = {status:"unavailable"}
    else if (latest.status !== frame.status || latest.revision !== frame.revision ||
      (latest.status === "published" && frame.status === "published" && latest.imageSha256 !== frame.imageSha256)) {
      frame = {status:"conflict"}
    }
  }
  const view = {
    worldId:record.worldId,tick:record.tick,stateVersion:record.stateVersion,eventCount:record.eventCursor,lastEvent,history,weatherProgress,
    date:typeof logicalEnd === "string" ? logicalEnd.slice(0,10) : null,
    weather,
    ...(frame.status === "published" ? {frameStatus:frame.status, imageSha256:frame.imageSha256, publishIdentity:frame.revision} as const
      : {frameStatus:frame.status} as const),
  }
  return {view, frame}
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
  if (values.length && !validDigest(values[0])) return "invalid"
  if (!validDigest(publishedSha)) return "unbound"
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

  const publication = params.getAll("publication")
  if (publication.length > 1 || (publication.length && !validDigest(publication[0]))) return blocked(400,"runtime_publication_invalid")
  const snapshot = await readPlayerSnapshot(grant)
  if (!snapshot) return blocked(503,"world_state_unavailable")
  const {view,frame} = snapshot
  if (tick !== undefined && tick !== view.tick) return blocked(409, "natural_frame_tick_mismatch")
  if (stateVersion !== undefined && stateVersion !== view.stateVersion) return blocked(409, "natural_frame_state_version_mismatch")
  if (frame.status === "published") {
    if (checkRuntimeImageSha(params, frame.imageSha256) !== "compatible") return blocked(409, "natural_frame_image_mismatch")
    if (publication.length && publication[0] !== frame.revision) return blocked(409, "natural_frame_publication_mismatch")
    // A logout while the server verifies the frame must also revoke this in-flight read.
    const latest = await authorizeWorldPlayerRead(request,worldId)
    if (!latest.ok) return blocked(latest.status,latest.errorCode)
    if (latest.accountId !== grant.accountId || latest.ownerId !== grant.ownerId || latest.playerId !== grant.playerId ||
        latest.worldId !== grant.worldId || latest.permission !== grant.permission) return blocked(403,"world_access_denied")
    return new Response(new Uint8Array(frame.bytes), {headers:{
      ...headers, "Content-Type":"image/png", "Content-Length":String(frame.bytes.byteLength),
      "Cross-Origin-Resource-Policy":"same-origin", "X-Content-Type-Options":"nosniff",
    }})
  }
  const responses = {
    missing: [404, "natural_frame_unpublished"],
    unverified: [409, "natural_frame_unqualified"],
    conflict: [409, "natural_frame_record_conflict"],
    unavailable: [503, "natural_frame_read_unavailable"],
  } as const
  const [status, reason] = responses[frame.status]
  return blocked(status, reason)
}
