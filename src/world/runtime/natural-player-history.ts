import { createHash } from "node:crypto"
import { astronomicalDaylightHours } from "../environment/astronomical-daylight.mjs"
import { getScheduledWeatherFields } from "../environment/scheduled-weather-fields"
import { open } from "node:fs/promises"
import path from "node:path"
import { assertRuntimePath } from "./runtime-path-security"
import { decodeNaturalWorldRuntimeRecord, NATURAL_WORLD_MAX_BYTES } from "./world-runtime-record-validation"
import type { NaturalWorldEvolutionEvent, NaturalWorldJson, NaturalWorldRuntimeSaveRecord, NaturalWorldTransitionQuery, NaturalWorldTransitionReadResult } from "./world-runtime-schema"

const fields = {
  "environment.PRECTOTCORR": ["rain", "mm/日"], "environment.RH2M": ["humidity", "%"],
  "environment.T2M": ["temperature", "°C"], "environment.WS2M": ["wind", "m/s"],
} as const
const weatherOrder = ["PRECTOTCORR", "RH2M", "T2M", "WS2M"] as const
const bounds = new Map(getScheduledWeatherFields().map(field => [field.fieldId, field.constraints]))

// The registered POWER fields identify the height. Only a verified UTC day supports totals and daily means.
function weatherLabels(dayUtc: string | null, sourceLabel: string | null) {
  const dailyMean = dayUtc !== null && sourceLabel !== null
  return {
    rain: dayUtc ? "日降雨量" : "降雨率", rainUnit: dayUtc ? "mm" : "mm/日",
    humidity: dailyMean ? "离地 2 米日均相对湿度" : "离地 2 米相对湿度",
    temperature: dailyMean ? "离地 2 米日均气温" : "离地 2 米气温",
    wind: dailyMean ? "离地 2 米日均风速" : "离地 2 米风速",
  }
}

function validObservation(fieldId: string, value: unknown): value is number {
  const range = bounds.get(fieldId)
  return typeof value === "number" && Number.isFinite(value) && !!range && value >= range.min && value <= range.max
}

function member(value: NaturalWorldJson | undefined, key: string) {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) return value[key]
}
function assertLink(ok: unknown): asserts ok {
  if (!ok) throw new Error("natural_player_history_link_invalid")
}
function weatherDayUtc(value: NaturalWorldJson | undefined, logicalEnd: NaturalWorldJson | undefined) {
  const start = member(value, "logicalStartUtc")
  const end = member(value, "logicalEndUtc")
  if (member(value, "durationSeconds") !== 86400 || typeof start !== "string" || typeof end !== "string" ||
      typeof logicalEnd !== "string" || !/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/.test(start)) return null
  const startMs = Date.parse(start)
  if (!Number.isFinite(startMs)) return null
  const date = start.slice(0, 10)
  const endUtc = new Date(startMs + 86400000).toISOString().replace(".000Z", "Z")
  return new Date(startMs).toISOString().slice(0, 10) === date &&
    end.replace(".000Z", "Z") === endUtc && logicalEnd.replace(".000Z", "Z") === endUtc ? date : null
}

export function readNaturalPlayerWeather(evolution: NaturalWorldJson | undefined, climate?: NaturalWorldJson) {
  const weather = member(evolution, "weather")
  const values = member(weather, "values")
  if (JSON.stringify(member(weather, "fieldOrder")) !== JSON.stringify(weatherOrder) ||
      JSON.stringify(member(weather, "units")) !== JSON.stringify(["mm/day","%","C","m/s"]) ||
      !Array.isArray(values) || values.length !== 4 || !values.every((n, i) => validObservation("environment." + weatherOrder[i], n))) return null
  const dayUtc = weatherDayUtc(member(weather, "period"), member(evolution, "logicalEndUtc"))
  const point = member(climate, "point")
  const sourceId = member(climate, "sourceId")
  const receipt = member(member(climate, "acquisition"), "sha256")
  let referenceDaylightHours: number | null = null
  if (dayUtc && typeof sourceId === "string" && sourceId.length > 0 &&
      typeof receipt === "string" && /^[a-f0-9]{64}$/.test(receipt) &&
      Array.isArray(point) && typeof point[0] === "number" && Math.abs(point[0]) <= 180 &&
      typeof point[1] === "number" && Math.abs(point[1]) <= 90) {
    referenceDaylightHours = astronomicalDaylightHours(point[1], dayUtc)
  }
  const origin = member(weather, "origin")
  const sourceLabel = origin === "model_predicted" || origin === "model_predicted_private_simulation" ? "首区模拟天气" :
    origin === "simulated_archival_seed" ? "首区天气初值（历史资料）" : null
  return {dayUtc, referenceDaylightHours, labels:weatherLabels(dayUtc, sourceLabel), sourceLabel,
    rain:Number(values[0]), humidity:Number(values[1]), temperature:Number(values[2]), wind:Number(values[3])}
}

function summary(event: NaturalWorldEvolutionEvent, record: NaturalWorldRuntimeSaveRecord, prior: NaturalWorldRuntimeSaveRecord | null) {
  const saved = readNaturalPlayerWeather(member(record.worldState.payload.environment, "evolution"))
  const weatherChanges = event.changes.filter(change => Object.hasOwn(fields, change.fieldId))
  const changes = weatherChanges.flatMap(change => {
    if (!validObservation(change.fieldId, change.newValue)) return []
    const [key, unit] = fields[change.fieldId as keyof typeof fields]
    return [{key, unit, value:change.newValue, change}]
  })
  const matchesSave = saved && changes.length === weatherChanges.length && changes.every(c => c.value === saved[c.key])
  const dailyEvent = event.eventKind === "evolution" && matchesSave && saved.dayUtc !== null &&
    saved.dayUtc === weatherDayUtc(event.interval, event.interval.logicalEndUtc)
  const day = dailyEvent || (event.eventKind === "maintenance" && matchesSave && changes.length > 0) ? saved.dayUtc : null
  // An evolution receipt lists changes only. The dated snapshot holds every observation, including steady values.
  const observations = dailyEvent ? Object.values(fields).map(([key,unit]) => ({key,unit,value:saved[key]})) : changes
  const weatherSource = matchesSave && observations.length > 0 ? saved.sourceLabel : null
  const labels = weatherLabels(day, weatherSource)
  const weather = observations.map(({key,unit,value}) => ({
    label:labels[key], unit:key === "rain" ? labels.rainUnit : unit, value,
  }))
  const previous = prior && readNaturalPlayerWeather(member(prior.worldState.payload.environment, "evolution"))
  let dailyComparison = null
  const changedKeys = new Set(changes.map(c => c.key))
  if (dailyEvent && day && previous?.dayUtc &&
      Date.parse(day) - Date.parse(previous.dayUtc) === 86400000 &&
      observations.every(({key,value}) => value === previous[key] || changedKeys.has(key)) &&
      changes.every(({key, change}) => change.operation === "replace" &&
        createHash("sha256").update(JSON.stringify(previous[key])).digest("hex") === change.beforeValueSha256)) {
    const output = event.evidence.kind === "evolution" ? event.evidence.outputRef.sha256 : null
    const differences = observations.map(({key, value}, i) => ({
      label:weather[i].label, unit:key === "humidity" ? "个百分点" : weather[i].unit, delta:value - previous[key],
    }))
    if (differences.every(d => Number.isFinite(d.delta))) {
      dailyComparison = {previousDayUtc:previous.dayUtc, differences,
        modelOutputLinked:changes.length > 0 && output !== null && event.reasonRefs.includes(output) && changes.every(({change}) => change.reasonRefs.includes(output))}
    }
  }
  return {cursor:event.cursor, tick:event.toTick, date:event.interval.logicalEndUtc.slice(0,10),
    kind:event.eventKind, changeCount:event.changes.length, weatherDayUtc:day, weatherSource, weather, dailyComparison}
}
type Entry = ReturnType<typeof summary>
export type PlayerHistory = {
  status: "available" | "unavailable" | "stale_page" | "invalid_page"
  entries: Entry[]
  earlierSavedCount?: number
  older?: string
  newer?: string
}

const pageSize = 3
// The original Store's ancestral verification is bounded to 32 predecessors.
const maxDistance = 32
const sha = /^[a-f0-9]{64}$/

export async function recentNaturalPlayerHistory(
  root: string, recordPath: string, head: NaturalWorldRuntimeSaveRecord, headSha: string,
  readTransition: (query: NaturalWorldTransitionQuery) => Promise<NaturalWorldTransitionReadResult>,
  cursor?: string | string[],
): Promise<PlayerHistory> {
  const {ownerId, playerId, worldId, worldSeed, worldProfileId, regionId} = head
  const identity = {ownerId, playerId, worldId, worldSeed, worldProfileId, regionId}
  let keys: string[] = []
  if (cursor !== undefined) {
    if (typeof cursor !== "string" || cursor.length > 65 * (1 + Math.floor(maxDistance / pageSize)))
      return {status:"invalid_page", entries:[]}
    const [anchor, ...pages] = cursor.split(".")
    if (!pages.length || ![anchor, ...pages].every(key => sha.test(key)) || new Set(pages).size !== pages.length)
      return {status:"invalid_page", entries:[]}
    if (anchor !== headSha) return {status:"stale_page", entries:[]}
    if (head.eventCursor <= pages.length * pageSize) return {status:"invalid_page", entries:[]}
    keys = pages
  }
  if (!head.eventCursor) return {status:"available", entries:[]}
  function commitOf(record: NaturalWorldRuntimeSaveRecord) {
    const commit = member(member(record.worldState.payload.environment, "evolution"), "commit")
    const key = member(commit, "businessKey")
    assertLink(typeof key === "string" && sha.test(key))
    return {key, eventSha:member(commit, "eventSha256")}
  }
  async function snapshot(key: string, sha256: string, kind: "before" | "record") {
    assertLink(sha.test(key) && sha.test(sha256))
    const file = await assertRuntimePath(path.join(recordPath + ".evolution", key + "." + sha256 + "." + kind + ".json"), root)
    const handle = await open(file, "r")
    try {
      const stat = await handle.stat()
      assertLink(stat.isFile() && stat.nlink === 1 && stat.size > 0 && stat.size <= NATURAL_WORLD_MAX_BYTES)
      const raw = Buffer.alloc(stat.size + 1)
      const {bytesRead} = await handle.read(raw, 0, raw.length, 0)
      assertLink(bytesRead === stat.size)
      const prior = decodeNaturalWorldRuntimeRecord(raw.subarray(0, bytesRead))
      assertLink(prior.fileSha256 === sha256 && Object.entries(identity).every(([k,v]) => prior.record[k as keyof typeof identity] === v))
      return prior.record
    } finally { await handle.close() }
  }
  async function before(event: NaturalWorldEvolutionEvent) {
    const prior = await snapshot(event.businessKey, event.before.expectedFileSha256, "before")
    assertLink(prior.eventCursor === event.cursor - 1 && prior.tick === event.fromTick && prior.stateVersion === event.fromStateVersion &&
      commitOf(prior).eventSha === event.previousEventSha256)
    return prior
  }
  async function verifiedEvent(key: string) {
    const {status, event, receipt} = await readTransition({identity, businessKey:key})
    assertLink(status === "found" && event && receipt && event.businessKey === key && receipt.businessKey === key &&
      receipt.eventSha256 === event.eventSha256)
    return {event, receipt}
  }
  try {
    // Earlier keys are navigation hints only. A key yields entries only when
    // the original Store verifies it at the expected cursor of this world.
    const key = keys.at(-1) ?? commitOf(head).key
    let hit = await verifiedEvent(key)
    if (hit.event.cursor !== head.eventCursor - keys.length * pageSize) {
      // A verified event at another offset cannot be reached by retrying this bookmark.
      assertLink(keys.length > 0 && hit.receipt.eventCursor === hit.event.cursor)
      return {status:"invalid_page", entries:[]}
    }
    let record = keys.length ? await snapshot(key, hit.receipt.fileSha256, "record") : head
    if (!keys.length) assertLink(hit.receipt.fileSha256 === headSha)
    const page: PlayerHistory = {status:"available", entries:[]}
    if (keys.length) page.newer = keys.length === 1 ? "" : [headSha,...keys.slice(0,-1)].join(".")
    while (page.entries.length < pageSize) {
      const {event} = hit
      const commit = commitOf(record)
      assertLink(commit.key === event.businessKey && commit.eventSha === event.eventSha256 &&
        event.toTick === record.tick && event.toStateVersion === record.stateVersion && event.cursor === record.eventCursor)
      const atLimit = page.entries.length + 1 === pageSize && (keys.length + 1) * pageSize > maxDistance
      const prior = event.cursor === 1 || atLimit ? null : await before(event)
      page.entries.push(summary(event,record,prior))
      if (!prior) {
        if (event.cursor > 1) page.earlierSavedCount = event.cursor - 1
        break
      }
      record = prior
      const priorKey = commitOf(record).key
      if (page.entries.length === pageSize) {
        page.older = [headSha,...keys,priorKey].join(".")
        break
      }
      hit = await verifiedEvent(priorKey)
      assertLink(hit.event.cursor === record.eventCursor && hit.receipt.fileSha256 === event.before.expectedFileSha256)
    }
    return page
  } catch { return {status:"unavailable", entries:[]} }
}
