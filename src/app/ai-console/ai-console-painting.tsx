"use client"

import { useEffect, useRef, useState } from "react"
import { usePainting, time, type Snapshot, type Frame, type Mode } from "./ai-console-painting-data"
import { Canvas, Tools, useCamera } from "./ai-console-painting-canvas"
import { Inspector } from "./ai-console-painting-inspector"
import { Icon, Photo, usePaintingImages } from "./ai-console-painting-media"
import s from "./ai-console-painting.module.css"

export { usePainting, type Snapshot, type Frame, type Training } from "./ai-console-painting-data"

type Entry = { frame: Frame; index: number } | { from: number; to: number; reason: string }
function entries({ frames, missing, training, diagnostic }: Snapshot) {
  const result: Entry[] = []
  const latest = Math.max(frames.at(-1)?.pair ?? 0, training?.committed ?? 0, ...missing)
  for (let pair = 24; pair <= latest; pair += 24) {
    const i = frames.findIndex(f => f.pair === pair)
    if (i >= 0) result.push({ frame: frames[i], index: i })
    else {
      const reason = missing.includes(pair) ? "检查点已回收" :
        diagnostic.status === "drawing" && diagnostic.detail.includes("第 " + pair + " 对") ? "CPU 正在绘制" :
        diagnostic.status === "deferred" && diagnostic.detail.includes("第 " + pair + " 对") ? "资源不足，已延后" : "暂无有效画面"
      const prior = result.at(-1)
      if (prior && "reason" in prior && prior.reason === reason) prior.to = pair
      else result.push({ from: pair, to: pair, reason })
    }
  }
  return result
}
function Timeline({ data, index, jump, toggle, playing, speed, setSpeed, following, follow, newFrame }: {
  data: Snapshot; index: number; jump: (i: number) => void; toggle: () => void; playing: boolean; speed: number
  setSpeed: (speed: number) => void; following: boolean; follow: () => void; newFrame: boolean
}) {
  const { frames, training: t } = data
  const last = frames.length - 1, selected = frames[index], current = useRef<HTMLButtonElement>(null)
  const committed = t?.committed
  const next = committed == null || committed >= 1152 || (t && !["active", "reading"].includes(t.status)) ? null : committed + 24
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const track = strip.current, card = current.current
    if (!card || !track) return
    const a = card.getBoundingClientRect(), b = track.getBoundingClientRect()
    if (a.left < b.left || a.right > b.right || following) track.scrollLeft += a.left - b.left - (b.width - a.width) / 2
  }, [selected.pair, following, frames.length])
  return <footer className={s.timeline} aria-label="检查点回放">
    <div className={s.controls}>
      <button type="button" onClick={() => jump(0)} aria-label="第一帧" title="第一帧" disabled={!index}><Icon name="first" /></button>
      <button type="button" className={s.play} disabled={!last} onClick={toggle} title="空格播放或暂停">
        <span><Icon name={playing ? "pause" : "play"} size={16} /></span>
        {playing ? "暂停播放" : following ? "回放历史" : "继续播放"}
      </button>
      <button type="button" onClick={() => jump(last)} aria-label="最后一帧" title="最后一帧" disabled={last === index}><Icon name="last" /></button>
      <label className={s.speed}>{speed}×<Icon name="down" size={13} />
        <select value={speed} aria-label="播放速度" onChange={e => setSpeed(Number(e.target.value))}>
          {[.5, 1, 2, 4].map(n => <option key={n} value={n}>{n}×</option>)}
        </select>
      </label>
      <span>第 <b>{index + 1}</b> / {frames.length} 帧</span>
      <span className={s.next}>
        {newFrame ? <button type="button" onClick={follow}>有新画面 · {frames[last].pair} 对</button> :
          <><Icon name="clock" size={14} />{next ? "下次提交 · " + next + " 对" : "最新画面 · " + frames[last].pair + " 对"}</>}
      </span>
      <button type="button" className={s.follow} aria-label="跟随最新" role="switch" aria-checked={following} onClick={follow}>
        <Icon name="live" />{following ? "正在跟随" : playing ? "历史回放" : "手动观察"}<i />
      </button>
    </div>
    <div ref={strip} className={s.strip}>
      {entries(data).map(entry => {
        if ("reason" in entry) {
          const count = 1 + (entry.to - entry.from) / 24
          return <div key={entry.from} className={s.gap} title={data.diagnostic.detail}>
            <Icon name="gap" /><div>{entry.from}{entry.from === entry.to ? "" : " – " + entry.to} 对 · 缺 {count} 帧
              <small>{entry.reason}</small></div>
          </div>
        }
        const { frame: f, index: i } = entry
        const stamp = time(f.drawnAt)
        return <button key={f.pair} type="button" aria-current={i === index} onClick={() => jump(i)} ref={i === index ? current : null}
          title={"第 " + f.epoch + " 轮 · 绘制 " + stamp + " 北京时间 · 已生成"}>
          <Photo src={f.prediction} label={f.pair + " 对预测"} lazy />
          <span><strong>{f.pair} 对</strong><small>第 {f.epoch} 轮</small>
            <span>MAE {f.mae.toFixed(5)}</span>
            <small>{stamp.slice(11)} · {i === index ? "当前画面" : "已生成"}</small>
          </span>
        </button>
      })}
      {next && <div className={s.pending}><Icon name="clock" /><div>{next} 对<small>等待提交</small></div></div>}
    </div>
    <input className={s.scrub} type="range" min={0} max={last} disabled={!last} value={index}
      aria-label="学习过程时间轴" aria-valuetext={selected.pair + " 对"} onChange={e => jump(+e.target.value)} />
  </footer>
}

function requestedMode(data: Snapshot): Mode {
  const value = new URLSearchParams(location.search).get("mode")
  if (value === "slide" || value === "side" || value === "heat" || value === "target" || (value === "stages" && data.frames.length > 1)) return value
  return "prediction"
}

function Studio({ data, disconnected, full, fullscreen }: {
  data: Snapshot; disconnected: boolean; full: boolean; fullscreen: () => void
}) {
  const { frames } = data
  const last = frames.length - 1
  const newest = frames[last].pair
  const [chosen, select] = useState<number | null>(() => {
    const requested = Number(new URLSearchParams(location.search).get("pair"))
    return frames.find(f => f.pair === requested)?.pair ?? null
  })
  const [manualSince, mark] = useState(newest)
  const [playing, play] = useState(false)
  const [speed, rate] = useState(1)
  const [selectedMode, change] = useState<Mode>(() => requestedMode(data))
  const camera = useCamera()
  const mode = selectedMode === "stages" && !last ? "prediction" : selectedMode
  const selected = frames.findIndex(f => f.pair === chosen)
  const following = !playing && chosen === null
  const index = selected < 0 ? last : selected
  const sequence = frames.map(f => f.pair).join(",")
  useEffect(() => {
    if (!playing || !sequence) return
    const pairs = sequence.split(",").map(Number)
    const timer = window.setInterval(() => {
      if (!document.hidden) select(pair => pairs[(pairs.indexOf(pair ?? -1) + 1) % pairs.length])
    }, 2000 / speed)
    return () => window.clearInterval(timer)
  }, [playing, sequence, speed])
  function jump(position: number) {
    if (!frames[position]) return
    play(false)
    mark(newest)
    select(frames[position].pair)
  }
  function toggle() {
    if (!last) return
    if (!playing && index === last) select(frames[0].pair)
    if (playing) mark(newest)
    play(!playing)
  }
  function follow() {
    play(false)
    mark(newest)
    select(following ? frames[index].pair : null)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey || e.isComposing || document.querySelector('dialog[open], [aria-modal="true"]')) return
      const el = e.target as HTMLElement
      if (el.closest("input, select, textarea, [contenteditable], [role=slider]")) return
      if (e.code === "Space") {
        if (el.closest("summary") || (el.closest("button") && !el.closest("#painting"))) return
        e.preventDefault()
        if (!e.repeat) toggle()
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault()
        jump(index + (e.key === "ArrowRight" ? 1 : -1))
      } else if (e.key === "Escape" && full && document.fullscreenElement) void document.exitFullscreen()
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  })
  return <>
    <div className={s.workspace}>
      <Tools {...camera} mode={mode} change={change} stages={last > 0} full={full} fullscreen={fullscreen} />
      <Canvas {...camera} frames={frames} mode={mode} index={index} jump={jump} following={following} />
      <Timeline data={data} index={index} jump={jump} toggle={toggle} playing={playing} speed={speed} setSpeed={rate}
        following={following} follow={follow} newFrame={!playing && !following && newest > manualSince} />
      {(disconnected || (chosen != null && selected < 0)) && <div className={s.warning} role="alert">
        {disconnected ? "连接中断，保留上次观测并自动重连" : "所选画面无法核验，暂时显示最新可用画面"}
      </div>}
    </div>
    <Inspector data={data} index={index} mode={mode} change={change} locate={camera.locate} jump={jump} disconnected={disconnected} />
  </>
}
export function AiPainting() {
  const { snapshot, disconnected } = usePainting()
  const panel = useRef<HTMLElement>(null)
  const [full, setFull] = useState(false)
  const [unsupported, setUnsupported] = useState(false)
  usePaintingImages()
  useEffect(() => {
    function check() { setFull(document.fullscreenElement === panel.current) }
    document.addEventListener("fullscreenchange", check)
    return () => document.removeEventListener("fullscreenchange", check)
  }, [])
  async function fullscreen() {
    try {
      if (document.fullscreenElement === panel.current) await document.exitFullscreen()
      else await panel.current?.requestFullscreen()
      setUnsupported(false)
    } catch { setUnsupported(true) }
  }
  return <section className={s.panel} id="painting" ref={panel} aria-label="AI绘画学习过程">
    {unsupported && <div className={s.warning} role="alert">浏览器未允许全屏，请使用浏览器全屏功能。</div>}
    {!snapshot ? <div className={s.empty} role="status">{disconnected ? "连接中断，正在重新读取" : "正在读取训练记录及已提交画面…"}</div>
      : snapshot.frames.length ? <Studio data={snapshot} disconnected={disconnected} full={full} fullscreen={fullscreen} />
      : <>
        <div className={s.empty} role="status">暂无可核验的画面。已回收缺帧 {snapshot.missing.length} 个。{snapshot.diagnostic.detail}</div>
        <Inspector data={snapshot} index={-1} mode="prediction" change={() => {}} jump={() => {}} locate={() => {}} disconnected={disconnected} />
      </>}
  </section>
}
