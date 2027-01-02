"use client"

import { useSyncExternalStore } from "react"
import { formatTrainingTime } from "./ai-console-training-time"

export type Reading = number | null
export type Loss = {
  pair: number; d: number; g: number
  gradients?: {slot:number; instance:number; norm:number; projection:number; motion:number}[]
}
export type Training = {
  status: string; at: string; dispatchSamples: number; epoch: Reading; segment: Reading; sample: string | null; sampleName: string | null
  phase: string | null; heartbeatAt: string | null
  D: Reading; G: Reading; committed: Reading; losses: Loss[]
  secondsPerPair: Reading; deadline: string | null; eta: string | null; marginSeconds: Reading
  checkpoint?: string; nextCommit?: Reading; nextCheckUtc?: string | null; shortfallBytes?: Reading
  estimateSeconds?: Reading; estimateBasis?: string | null; detail?: string | null
  cpuPercent: Reading; memoryFreeGiB: Reading; memoryTotalGiB: Reading
  gpuPercent: Reading; gpuUsedMiB: Reading; gpuTotalMiB: Reading; temperatureC: Reading
}
export type Box = [number, number, number, number]
export type Region = {
  targetLuma: Reading; targetContrast: Reading; targetAmplitude: Reading
  bodySites: Reading; edgeSites: Reading; internalSites: Reading; internalPairs: Reading
  id: string; box: Box
  mae: Reading; contour: Reading; luma: Reading; contrast: Reading
  amplitude: Reading; direction: Reading; detail: Reading
}
export type Frame = {
  local?: {id:string; src:string; error:number; structure?:{rms?:number; targetRms?:number; signedMae?:number; correlation?:number; edgeMae?:number; contour?:number}}[]
  spatial?: Record<string, number>
  terrain?: {rgb?:number}
  regions?: Record<string, {mae:Reading}>
  pair: number; epoch: number; checkpoint: string; at: string; drawnAt: string
  target: string; prediction: string; heat: string; mae: number; objects: Region[]; inputSha256: string
}
export type Snapshot = {
  timer?: null | {
    runId:string; start:number; until:number; elapsed:number; terminal:boolean; done:boolean; ticking:boolean; waiting:boolean
    running:Reading; wait:Reading; recovery:Reading; average:Reading; estimate:Reading; segment:Reading
    waitSince:Reading; reason:string|null; nextCheck:Reading
  }
  candidate?: "v31" | "v32"
  inheritance?: { parent:string; step:number; summary:null | {
    detail:string; ready:boolean; counts:Record<string,number[]>; resources:string; calibration:string[]
    maps:Record<string,string>; missing:number[]; migration:Record<string,number[]>
  } }
  joint?: Record<string, number>
  world: string; frames: Frame[]; missing: number[]
  reasons?: Record<number, string>
  diagnostic: { status: string; detail: string; at?: string; nextCheckUtc?: string | null }; training: Training | null
}
export type Mode = "prediction" | "target" | "slide" | "stages" | "heat" | "side"
export const fixedMap = "mvp64-slot164-objects-v5-20261020"
export const statusLabels: Record<string, string> = {
  active: "训练中", reading: "核实中", stale: "心跳过期", stopped: "已停止", unavailable: "暂不可用", failed_closed: "失败关闭",
  waiting_resources: "等待资源", recovering: "工程恢复中",
  training_completed_fixed_review_passed: "训练结束，固定审核通过",
  training_completed_fixed_review_failed: "训练结束，固定审核未通过",
}
export const names: Record<string, string> = { "002": "竹丛", "036": "岩石", "038": "岩石" }
export const number = (n: Reading | undefined, places = 0, unit = "", missing = "未知") =>
  n != null && Number.isFinite(n) ? n.toFixed(places) + unit : missing
export const time = (utc: string | null) => formatTrainingTime(utc, "未知").replace(/\.\d{3}（北京时间）$/, "")
export const endpoint = "/api/ai-console/training/painting"

// Share a single, non-overlapping read across both routes and Strict Mode remounts.
type Projection = { snapshot: Snapshot | undefined; disconnected: boolean }
const initial: Projection = { snapshot: undefined, disconnected: false }
let view = initial
const listeners = new Set<() => void>()
let busy = false
let timer: number | undefined
function schedule() {
  if (listeners.size && !document.hidden && !busy && timer === undefined) {
    timer = window.setTimeout(refresh, 6000)
  }
}
async function refresh() {
  window.clearTimeout(timer)
  timer = undefined
  if (busy || !listeners.size || document.hidden) return
  busy = true
  try {
    const id = location.pathname === "/ai-console/training/painting" && new URLSearchParams(location.search).get("candidate")
    const joint = id === "v30" ? undefined : id === "v31" ? "v31" : "v32"
    const response = await fetch(joint ? endpoint + "?candidate=" + joint : endpoint, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw new Error()
    const data: Snapshot = await response.json()
    if (data.candidate !== joint || data.world !== fixedMap || !Array.isArray(data.frames) || !Array.isArray(data.missing)
      || (view.snapshot?.frames.length && !data.frames.length)
      || !data.diagnostic || data.frames.some((frame, index) =>
        !Number.isInteger(frame.pair) || frame.pair % 24 !== 0 || frame.pair > 1152
        || frame.pair <= (data.frames[index - 1]?.pair ?? (joint === "v32" ? -1 : 0))
        || !Number.isFinite(frame.mae) || frame.inputSha256 !== data.frames[0].inputSha256
        || !Array.isArray(frame.objects))) throw new Error()
    view = { snapshot: data, disconnected: false }
  } catch {
    view = { snapshot: view.snapshot, disconnected: true }
  } finally {
    busy = false
    if (!listeners.size) view = initial
    listeners.forEach(listener => listener())
    schedule()
  }
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", refresh)
    queueMicrotask(refresh)
  }
  return () => {
    listeners.delete(listener)
    if (!listeners.size) {
      document.removeEventListener("visibilitychange", refresh)
      window.clearTimeout(timer)
      timer = undefined
      view = initial
    }
  }
}
export function usePainting() {
  return useSyncExternalStore(subscribe, () => view, () => initial)
}
