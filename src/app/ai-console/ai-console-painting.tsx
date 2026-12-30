"use client"

import Image from "next/image"
import { useEffect, useRef, useState } from "react"
import { useAiConsoleLiveObservability } from "./ai-console-live-observability"
import { formatTrainingTime } from "./ai-console-training-time"
import styles from "./ai-console-painting.module.css"

type Reading = number | null
type Loss = { pair: number; d: number; g: number }
type Training = {
  status: string; at: string; dispatchSamples: number; epoch: Reading; segment: Reading; sample: string | null; sampleName: string | null
  D: Reading; G: Reading; committed: Reading; losses: Loss[]
  secondsPerPair: Reading; deadline: string; eta: string | null; marginSeconds: Reading
  cpuPercent: Reading; memoryFreeGiB: Reading; memoryTotalGiB: Reading
  gpuPercent: Reading; gpuUsedMiB: Reading; gpuTotalMiB: Reading; temperatureC: Reading
}
type Box = [number, number, number, number]
type Region = {
  targetLuma: Reading; targetContrast: Reading; targetAmplitude: Reading
  bodySites: Reading; edgeSites: Reading; internalSites: Reading
  id: "002" | "036" | "038"; box: Box
  mae: Reading; contour: Reading; luma: Reading; contrast: Reading
  amplitude: Reading; direction: Reading; detail: Reading
}
type Frame = {
  pair: number; epoch: number; checkpoint: string; at: string; drawnAt: string
  target: string; prediction: string; heat: string; mae: number; objects: Region[]
}
type Snapshot = {
  world: string; frames: Frame[]; missing: number[]
  diagnostic: { status: string; detail: string }; training: Training | null
}
const names = { "002": "竹丛 002", "036": "岩石 036", "038": "岩石 038" }
const fixedMap = "mvp64-slot164-objects-v5-20261020"
const fit: Box = [0, 0, 256, 192]
function number(n: Reading, places = 0, unit = "", missing = "未知") {
  return n != null && Number.isFinite(n) ? n.toFixed(places) + unit : missing
}
function time(utc: string | null) {
  return formatTrainingTime(utc, "未知").replace(/\.\d{3}（北京时间）$/, "")
}
function usePainting() {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [disconnected, setDisconnected] = useState(false)
  useEffect(() => {
    let closed = false, timer: number
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch("/api/ai-console/training/painting", {
          cache: "no-store", redirect: "error",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        })
        if (!response.ok) throw new Error()
        const data: Snapshot = await response.json()
        if (data.world !== fixedMap || !Array.isArray(data.frames) || !Array.isArray(data.missing)
          || !data.diagnostic || data.frames.some((frame, index) =>
            !Number.isInteger(frame.pair) || frame.pair % 24 !== 0 || frame.pair > 1152
            || frame.pair <= (data.frames[index - 1]?.pair ?? 0)
            || !Array.isArray(frame.objects))) throw new Error()
        if (!closed) { setSnapshot(data); setDisconnected(false) }
      } catch {
        if (!closed) setDisconnected(true)
      } finally {
        if (!closed) timer = window.setTimeout(refresh, 6000)
      }
    }
    void refresh()
    return () => { closed = true; window.clearTimeout(timer); controller.abort() }
  }, [])
  return { snapshot, disconnected }
}

function LossPlot({ losses, field }: { losses: Loss[]; field: "g" | "d" }) {
  const [cursor, setCursor] = useState<number>()
  const values = losses.filter(row => Number.isFinite(row[field]))
  const label = field === "g" ? "生成器 G" : "判别器 D"
  if (!values.length) return <div>{label} Loss 暂无记录</div>
  const item = values[Math.min(cursor ?? values.length - 1, values.length - 1)]
  const min = Math.min(...values.map(p => p[field])), max = Math.max(...values.map(p => p[field]))
  const first = values[0].pair, last = values[values.length - 1].pair
  const x = (p: Loss) => 5 + 350 * (p.pair - first) / (last - first || 1)
  const y = (p: Loss) => max === min ? 48 : 90 - 84 * (p[field] - min) / (max - min)
  const path = values.map((p, i) =>
    (values[i - 1]?.pair + 1 === p.pair ? "L" : "M") + x(p).toFixed(2) + " " + y(p).toFixed(2)).join(" ")
  return <div className={styles.chart} data-kind={field}>
    <div className={styles.between}><b>{label} Loss</b><span>{item.pair} 对 · {item[field].toFixed(5)}</span></div>
    <svg viewBox="0 0 360 96" preserveAspectRatio="none" role="img" aria-label={label + " Loss 变化"}
      onPointerMove={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        const position = (event.clientX - rect.left) / rect.width * 360
        setCursor(values.reduce((best, p, i) => Math.abs(x(p) - position) < Math.abs(x(values[best]) - position) ? i : best, 0))
      }} onPointerLeave={() => setCursor(undefined)}>
      <path d="M0 6H360 M0 48H360 M0 90H360" stroke="#d8e1eb" />
      <path d={path} stroke="currentColor" fill="none" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <line x1={x(item)} x2={x(item)} y1="2" y2="94" stroke="currentColor" strokeDasharray="2 3" />
      <circle cx={x(item)} cy={y(item)} r="3.5" fill="currentColor" />
    </svg>
    <small>第 {first}–{last} 对 · 范围 {min.toFixed(5)} 至 {max.toFixed(5)}</small>
  </div>
}

function TrainingReadings({ data: t }: { data: Training | null }) {
  const live = useAiConsoleLiveObservability()
  const hostGpu = live.connection === "connected" ? live.snapshot?.resources.gpuUtilization : null
  if (!t || ["reading", "unavailable"].includes(t.status)) {
    return <p>{t?.status === "reading" ? "正在核实训练记录" : "训练遥测暂不可用"}，历史绘制可独立查看。</p>
  }
  const outstanding = (n: Reading) => n !== null && t.committed !== null && n >= t.committed ? n - t.committed : "未知"
  const pairs = t.losses ?? []
  const fields = [
    ["训练轮次", number(t.epoch) + " / 24 · 第 " + number(t.segment) + " 段"],
    ["真实更新", "D " + number(t.D) + " · G " + number(t.G)],
    ["已提交", number(t.committed) + " / 1152 对"],
    ["未提交", "D " + outstanding(t.D) + " · G " + outstanding(t.G)],
    ["CPU 占用", number(t.cpuPercent, 1, "%")],
    ["内存可用 / 总量", number(t.memoryFreeGiB, 2) + " / " + number(t.memoryTotalGiB, 2, " GiB")],
    ["本机 GPU / 训练温度", number(t.gpuPercent ?? hostGpu ?? null, 1, "%") + " / " + number(t.temperatureC, 1, " °C")],
    ["已用显存 / 总量", number(t.gpuUsedMiB) + " / " + number(t.gpuTotalMiB, 0, " MiB")],
    ["实测平均耗时", number(t.secondsPerPair, 2, " 秒 / 对")],
    ["预计结束", time(t.eta)], ["正式截止", time(t.deadline)], ["预计安全余量", number(t.marginSeconds, 0, " 秒")],
  ]
  return <section className={styles.training}>
    <div className={styles.between}><h3>正式训练动态</h3><span>北京时间 {time(t.at)}</span></div>
    <p>当前样本　{t.sampleName ?? t.sample ?? "未上报"} {t.sampleName && t.sample !== t.sampleName && <code>{t.sample}</code>}</p>
    <dl className={styles.facts}>{fields.map(([label, value]) => <div key={label}>
      <dt>{label}</dt><dd>{value}</dd>
    </div>)}</dl>
    <div className={styles.plots}><LossPlot losses={pairs} field="g" /><LossPlot losses={pairs} field="d" /></div>
    <small>时间均按北京时间显示。预计结束按 {t.dispatchSamples} 个完整续段的实测派发耗时估算，未计入后续额外审核及故障耗时。曲线使用各自纵轴，缺失区间不连线。</small>
  </section>
}

function Pixels({ src, label, box = fit }: { src: string; label: string; box?: Box }) {
  const [x, y, w, h] = box
  const [failed, setFailed] = useState(false)
  return <div className={styles.pixels} style={{ aspectRatio: w + "/" + h }}>
    {failed ? <span role="alert">图像读取失败</span> :
      <Image unoptimized src={src} alt={label} width={256} height={192} loading="eager"
        onError={() => setFailed(true)} draggable={false}
        style={{ width: (25600 / w) + "%", height: (19200 / h) + "%", left: (-100 * x / w) + "%", top: (-100 * y / h) + "%" }} />}
  </div>
}

function Lens({ current, previous, region }: { current: Frame; previous?: Frame; region: Region }) {
  const [expanded, setExpanded] = useState(false)
  const name = names[region.id]
  const layers = [
    ["原始目标", current.target], ["当前 · " + current.pair, current.prediction],
    [previous ? "上次 · " + previous.pair : "上次", previous?.prediction], ["误差热力图", current.heat],
  ]
  const values: [string, Reading, Reading?][] = [
    ["主体 RGB 误差", region.mae], ["轮廓亮度相关性", region.contour],
    ["内部平均亮度", region.luma, region.targetLuma], ["局部对比度 σ", region.contrast, region.targetContrast],
    ["内部结构幅度 RMS", region.amplitude, region.targetAmplitude], ["边缘方向余弦", region.direction],
    ["内部细节相关性", region.detail],
  ]
  const metric = (v: Reading) => number(v, 4, "", "证据不足")
  return <article className={styles.lens} data-expanded={expanded} aria-label={name}>
    <div className={styles.between}>
      <h4>{name}</h4>
      <button type="button" aria-label={name + (expanded ? " 收起" : " 放大观察")} aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>{expanded ? "收起" : "放大观察"}</button>
    </div>
    <div className={styles.crops}>{layers.map(([title, src]) =>
      <figure key={title}>
        {src ? <Pixels key={src} src={src} label={name + " " + title} box={region.box} />
          : <div className={styles.empty} style={{ aspectRatio: region.box[2] + "/" + region.box[3] }}>无更早帧</div>}
        <figcaption>{title}</figcaption>
      </figure>)}</div>
    <dl className={styles.metrics}>{values.map(([label, v, ref]) =>
      <div key={label}><dt>{label}</dt><dd>{metric(v)}{ref != null && <span> / {metric(ref)}</span>}</dd></div>)}</dl>
    <small>点数　主体 {number(region.bodySites)} · 轮廓 {number(region.edgeSites)} · 内部 {number(region.internalSites)}</small>
  </article>
}

function Changes({ frame, frames, previous, box }: { frame: Frame; frames: Frame[]; previous?: Frame; box: Box }) {
  const [mode, setMode] = useState<"slide" | "stages" | null>(null)
  const [a, setA] = useState<number>()
  const [b, setB] = useState<number>()
  const [split, setSplit] = useState(50)
  const left = frames.find(x => x.pair === a) ?? previous ?? frame
  const right = frames.find(x => x.pair === b) ?? frame
  const select = (side: string, value: Frame, change: (n: number) => void) =>
    <label>{side} <select value={value.pair} onChange={ev => change(Number(ev.target.value))}>
      {frames.map(f => <option key={f.pair} value={f.pair}>{f.pair} 对 · 第 {f.epoch} 轮</option>)}
    </select></label>
  const lhs = mode === "slide" ? frame.target : left.prediction
  const rhs = mode === "slide" ? frame.prediction : right.prediction
  return <>
    <div className={styles.row}>
      <button type="button" onClick={() => setMode(mode === "slide" ? null : "slide")} aria-pressed={mode === "slide"}>原图滑动对比</button>
      <button type="button" disabled={frames.length < 2} onClick={() => {
        setMode(mode === "stages" ? null : "stages")
        if (mode !== "stages") { setA((previous ?? frames[1]).pair); setB(frame.pair) }
      }} aria-pressed={mode === "stages"}>两阶段对比</button>
    </div>
    {mode && <div className={styles.compare}>
      <div className={styles.between}>
        {mode === "slide" ? <><b>左 · 原始目标</b><b>右 · 预测 {frame.pair} 对</b></> :
          <>{select("左", left, setA)}{select("右", right, setB)}</>}
      </div>
      <div className={styles.stack}>
        <Pixels key={"right" + rhs} src={rhs} label="右图" box={box} />
        <div className={styles.overlay} style={{ clipPath: "inset(0 " + (100 - split) + "% 0 0)" }}>
          <Pixels key={"left" + lhs} src={lhs} label="左图" box={box} />
        </div>
        <i style={{ left: split + "%" }} />
        <input type="range" aria-label="左右滑动分隔线" value={split} onChange={e => setSplit(+e.target.value)} />
      </div>
      <small>{mode === "stages" && left.pair === right.pair ? "两侧为同一帧" : "拖动画面上的分隔线对比同一位置"}</small>
    </div>}
  </>
}

function Maps({ frame, frames, previous }: { frame: Frame; frames: Frame[]; previous?: Frame }) {
  const [zoom, setZoom] = useState(1)
  const [native, setNative] = useState(false)
  const [center, setCenter] = useState([128, 96])
  const clamp = (n: number, end: number) => Math.max(0, Math.min(Math.round(n), end))
  const w = 256 / zoom, h = 192 / zoom
  const box: Box = [clamp(center[0] - w / 2, 256 - w), clamp(center[1] - h / 2, 192 - h), w, h]
  function focus(x: number, y: number) {
    if (zoom === 1) setZoom(2)
    setNative(false)
    setCenter([x, y])
  }
  const images = [["原始目标", frame.target], ["模型预测 · " + frame.pair + " 对", frame.prediction], ["RGB 误差", frame.heat]]
  return <>
    <div className={styles.maps} data-native={native}>
      {images.map(([label, src]) => <figure key={label}>
        <figcaption>{label}</figcaption>
        <button type="button" className={styles.picture} aria-label={label + " 同步放大"}
          onClick={e => {
            const rect = e.currentTarget.getBoundingClientRect()
            if (e.detail === 0) focus(128, 96)
            else focus(box[0] + w * (e.clientX - rect.left) / rect.width, box[1] + h * (e.clientY - rect.top) / rect.height)
          }}>
          <Pixels key={src} src={src} label={label} box={box} />
        </button>
      </figure>)}
    </div>
    <div className={styles.legend}>
      <span>全图 RGB MAE <b>{number(frame.mae, 5)}</b></span>
      <span title="藏蓝 0，青 0.1，黄 0.25，红 0.5，洋红 1">低 0 <i /> 1 高</span>
    </div>
    <div className={styles.row}>
      <span>同步放大</span>
      {[1, 2, 4, 8].map(z => <button type="button" key={z} aria-pressed={!native && zoom === z}
        onClick={() => { setNative(false); setZoom(z); if (z === 1) setCenter([128, 96]) }}>{z === 1 ? "全图" : z + "×"}</button>)}
      <button type="button" aria-pressed={native} onClick={() => { setZoom(1); setNative(true) }}>原始尺寸</button>
      {frame.objects.map(({ id, box: [x, y, bw, bh] }) =>
        <button key={id} type="button" onClick={() => { focus(x + bw / 2, y + bh / 2); setZoom(4) }}>{names[id]}</button>)}
    </div>
    <Changes frame={frame} previous={previous} frames={frames} box={box} />
    <div className={styles.between}><h3>重点对象</h3><small>点击地图同步定位 · 灰色数值为原始目标</small></div>
    <div className={styles.lenses}>
      {frame.objects.map(region => <Lens current={frame} previous={previous} region={region} key={region.id} />)}
    </div>
    <p>上次取前一张可用预测。内部亮度及对比度只描述明暗，结构幅度也会受噪声影响，需结合轮廓和细节相关性判断。点数不足 16 或退化时，标记为证据不足。</p>
  </>
}

function Timeline({ frames, missing }: { frames: Frame[]; missing: number[] }) {
  const [chosen, select] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const last = frames.length - 1
  const selected = frames.findIndex(frame => frame.pair === chosen)
  const index = selected === -1 ? last : selected
  const frame = frames[index]
  // A late, older backfill must not silently change the current selection.
  const sequence = frames.map(f => f.pair).join(",")
  useEffect(() => {
    if (!playing || !sequence) return
    const pairs = sequence.split(",").map(Number)
    const timer = window.setInterval(() => {
      select(pair => pairs[(pairs.indexOf(pair ?? -1) + 1) % pairs.length])
    }, 2000 / speed)
    return () => window.clearInterval(timer)
  }, [playing, sequence, speed])
  function jump(position: number) {
    setPlaying(false)
    select(frames[position].pair)
  }
  return <>
    <div className={styles.between}>
      <strong className={styles.progress}>画面　{frame.pair} 对 <span>／ 第 {frame.epoch} 轮</span></strong>
      <span>{index + 1} / {frames.length} 帧　最新画面 {frames[last].pair} 对</span>
    </div>
    <input className={styles.timeline} type="range" min={0} max={last} disabled={!last}
      value={index} aria-label="学习过程时间轴" aria-valuetext={frame.pair + " 对"} onChange={e => jump(+e.target.value)} />
    <div className={styles.row}>
      <button type="button" disabled={index === 0} onClick={() => jump(index - 1)}>上一帧</button>
      <button className={styles.play} type="button" disabled={!last} onClick={() => {
        if (!playing && index === last) select(frames[0].pair)
        setPlaying(!playing)
      }}>{playing ? "暂停播放" : chosen === null ? "自动播放" : "继续播放"}</button>
      <button type="button" disabled={index === last} onClick={() => jump(index + 1)}>下一帧</button>
      <select value={speed} aria-label="播放速度" onChange={e => setSpeed(Number(e.target.value))}>
        {[0.5, 1, 2, 4].map(s => <option key={s} value={s}>{s}× 速度</option>)}
      </select>
      <button type="button" aria-pressed={chosen === null && !playing} onClick={() => { setPlaying(false); select(null) }}>跟随最新</button>
    </div>
    <details className={styles.metadata}>
      <summary>检查点 {frame.checkpoint.slice(0, 12)} · 已回收缺帧 {missing.length} · 仅回放真实预测</summary>
      <p>检查点 SHA-256　<code>{frame.checkpoint}</code></p>
      <p>提交 {time(frame.at)}　绘制 {time(frame.drawnAt)}　北京时间</p>
      <p>已回收且缺少画面　{missing.length ? missing.join("、") + " 对" : "无"}。时间轴按可用帧排列，跳过缺帧。</p>
    </details>
    <Maps frame={frame} frames={frames} previous={frames[index - 1]} />
  </>
}

export function AiPainting() {
  const { snapshot, disconnected } = usePainting()
  const panel = useRef<HTMLElement>(null)
  const [full, setFull] = useState(false)
  const [unsupported, setUnsupported] = useState(false)
  useEffect(() => {
    function check() { setFull(document.fullscreenElement === panel.current) }
    document.addEventListener("fullscreenchange", check)
    return () => document.removeEventListener("fullscreenchange", check)
  }, [])
  const t = snapshot?.training
  const labels: Record<string, string> = {
    active: "运行中", reading: "核实中", stale: "心跳过期", stopped: "已停止", unavailable: "暂不可用", failed_closed: "失败关闭",
    training_completed_fixed_review_passed: "训练结束，固定审核通过",
    training_completed_fixed_review_failed: "训练结束，固定审核未通过",
  }
  return <section className={styles.panel} id="painting" aria-labelledby="painting-heading" ref={panel}>
    <header className={styles.between}>
      <div><small>V30　/　STAGE 0　/　256 × 192</small><h2 id="painting-heading">AI绘画学习过程</h2></div>
      <button type="button" onClick={async () => {
        try {
          if (document.fullscreenElement === panel.current) await document.exitFullscreen()
          else await panel.current?.requestFullscreen()
          setUnsupported(false)
        } catch { setUnsupported(true) }
      }}>{full ? "退出全屏" : "全屏查看"}</button>
    </header>
    {unsupported && <p role="alert">当前浏览器未允许全屏，请使用浏览器全屏功能。</p>}
    {disconnected && <p role="alert">连接中断，正在重新读取。页面保留的是上一次观测。</p>}
    <div className={styles.status}>
      <span><b>正式训练</b>　{t ? labels[t.status] ?? t.status : "未知"}　已提交 {number(t?.committed ?? null)} 对</span>
      <span><b>CPU 绘制</b>　{snapshot ? snapshot.diagnostic.detail || snapshot.diagnostic.status : "读取中"}</span>
    </div>
    <p><code>{fixedMap}</code>　固定训练样本，仅供诊断，不计入泛化或正式审核。</p>
    {snapshot && (snapshot.frames.length
      ? <Timeline frames={snapshot.frames} missing={snapshot.missing} />
      : <div className={styles.empty}>暂无可核验的绘制结果。已回收缺帧 {snapshot.missing.length} 个。</div>)}
    <TrainingReadings data={t ?? null} />
  </section>
}
