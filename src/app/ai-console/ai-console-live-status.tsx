"use client"

import Link from "next/link"
import { useState } from "react"
import { millisecondTime } from "./ai-console-training-time"
import { useAiConsoleLiveObservability, type AiConsoleLiveHistoryPoint } from "./ai-console-live-observability"
import styles from "./ai-console-live-status.module.css"

function incidents(history: readonly AiConsoleLiveHistoryPoint[]) {
  const output: { at: string; end: string; message: string; count: number }[] = []
  let last: typeof output[number] | undefined
  for (const point of history) {
    const message = point.temperature != null && point.temperature >= 85
      ? "GPU 温度达到 85 ℃ 或以上"
      : point.gpu === null && point.vram === null ? "GPU 和显存采样均缺失"
      : point.memory === null || point.cpu === null ? "主机采样不完整" : null
    if (!message) { last = undefined; continue }
    if (last && message === last.message && Date.parse(point.observedAtUtc) - Date.parse(last.end) < 2000) {
      last.count++
      last.end = point.observedAtUtc
    } else {
      last = { at: point.observedAtUtc, end: point.observedAtUtc, message, count: 1 }
      output.push(last)
    }
  }
  return output.reverse()
}

const channels = [
  ["cpu", "CPU"], ["memory", "内存"], ["disk", "磁盘"], ["gpu", "GPU / 显存 / 温度"],
  ["trainingProcesses", "进程观察"], ["trainingTelemetry", "训练遥测"],
] as const

export function AiConsoleLiveStatus() {
  const { connection, snapshot, history, errorCode } = useAiConsoleLiveObservability()
  const [expanded,setExpanded] = useState(false)
  const events = incidents(history)
  const disconnected = connection === "failed"
  return <section className={styles.alerts} aria-label="本机精确实时状态">
    <header>
      <strong>监测通道与告警</strong>
      <span>{disconnected ? "探针断线 · 显示上次快照" : snapshot ? "采样 #" + snapshot.sampleSequence : "等待采样"}</span>
      <Link prefetch={false} href="/ai-console/system/services">后台服务 ↗</Link>
      <Link prefetch={false} href="/ai-console/system/resources">资源详情 ↗</Link>
      <Link prefetch={false} href="/ai-console/training/overview">训练仪表 ↗</Link>
    </header>
    {disconnected && <p role="alert">{errorCode}</p>}
    {snapshot?.reasonCodes.map(reason => <code key={reason}>{reason}</code>)}
    <div className={styles.channelGrid}>
      {channels.map(([key,label]) => {
        const timing = snapshot?.channelTimings[key]
        return <div key={key}>
          <strong>{label}</strong>
          <small>{timing ? millisecondTime(timing.sampledAtUtc) : "—"}</small>
          <span>{timing ? timing.sampleDurationMs.toFixed(2) + " ms" : "—"}</span>
        </div>
      })}
    </div>
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>最近 {history.length} 次会话采样 · {events.length} 组异常 {expanded ? "↑" : "↓"}</button>
    {expanded && <div className={styles.incidents}>
      <p>按连续采样合并温度越界和通道缺值，仅供排查。未采集区间无法判断。</p>
      {events.map(event => <div key={event.at}>
        <strong>{event.message}</strong><span>{millisecondTime(event.at)} — {millisecondTime(event.end)}</span><span>{event.count} 次采样</span>
      </div>)}
    </div>}
  </section>
}
