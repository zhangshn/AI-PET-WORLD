"use client"

import { TrainingClock } from "./ai-console-training-clock"
import Image from "next/image"
import Link from "next/link"
import { useState } from "react"
import { number, statusLabels, time, usePainting, type Frame, type Loss } from "./ai-console-painting-data"
import styles from "./ai-console-training-progress.module.css"

function TrainingTrend({ losses, field }: { losses: Loss[]; field: "d" | "g" }) {
  const [hover,setHover] = useState<number>()
  const samples = losses.filter(row => Number.isFinite(row[field]) && Number.isFinite(row.pair))
  const min = Math.min(...samples.map(x => x[field]))
  const max = Math.max(...samples.map(x => x[field]))
  const first = samples[0]?.pair
  const last = samples.at(-1)
  const point = samples.find(row => row.pair === hover)
  return <section data-series={field}>
    <header><span>{field === "d" ? "判别器" : "生成器"} Loss</span><b>{point && <>第 {point.pair} 对 · </>}{number((point ?? last)?.[field], 5)}</b></header>
    {last && samples.length > 1 ?
      <svg onPointerLeave={() => setHover(undefined)} onPointerMove={event => {
        const bounds = event.currentTarget.getBoundingClientRect()
        const position = (event.clientX - bounds.left) / Math.max(bounds.width,1)
        setHover(Math.round(first + position * (last.pair - first)))
      }} viewBox="0 0 340 76" preserveAspectRatio="none" role="img" aria-label={`第 ${first} 到 ${last.pair} 对，最新 ${last[field]}`}>
        <path d="M0 19H340M0 38H340M0 57H340" stroke="#303139" />
        <path fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke"
          d={samples.map((row, i) => {
            const cmd = i && samples[i-1].pair + 1 === row.pair ? "L" : "M"
            const x = 340 * (row.pair - first) / Math.max(1, last.pair - first)
            const y = max > min ? 73 - 70 * (row[field] - min) / (max - min) : 38
            return cmd + x + " " + y
          }).join(" ")} />
        {point && <circle r="3" fill="currentColor" cx={340*(point.pair-first)/Math.max(1,last.pair-first)}
          cy={max>min ? 73-70*(point[field]-min)/(max-min) : 38} />}
      </svg> : <p>等待连续采样</p>}
    {last && <footer><span>{first} – {last.pair} 对</span><span>{number(min,4)} 到 {number(max,4)}</span></footer>}
  </section>
}

function FrameRecords({ frames, missing }: { frames: Frame[]; missing: number[] }) {
  const [query, setQuery] = useState("")
  const [earlier, setEarlier] = useState<number>()
  const [later, setLater] = useState<number>()
  const a = frames.find(frame => frame.pair === earlier) ?? frames.at(-2)
  const b = frames.find(frame => frame.pair === later) ?? frames.at(-1)
  const visible = frames.filter(f => [String(f.pair), f.checkpoint, time(f.at)].some(v => v.includes(query.trim())))
  const choose = (current: Frame, set: (pair: number) => void, label: string) =>
    <label>{label}<select value={current.pair} onChange={e => set(Number(e.target.value))}>
      {frames.map(f => <option key={f.pair} value={f.pair}>{f.pair} 对 · {number(f.mae,5)}</option>)}
    </select></label>
  return <div className={styles.records}>
    <header><h3>检查点与预测记录</h3><input aria-label="筛选检查点" placeholder="对数、提交时间或 SHA" type="search" value={query} onChange={e => setQuery(e.target.value)} /></header>
    {a && b && <div className={styles.compare}>
      {choose(a,setEarlier,"基准")}{choose(b,setLater,"对比")}
      <span title="地图 164 全图 RGB MAE，越低越好">误差变化　{b.mae>a.mae?"+":""}{number(b.mae-a.mae,5)}</span>
    </div>}
    {missing.length > 0 && <p>缺少可用画面 · {missing.join("、")} 对</p>}
    <div className={styles.scroller}>
      <table>
        <thead><tr><th>学习进度</th><th>提交时间（北京）</th><th>全图 MAE</th><th>检查点 SHA-256</th><th>画面</th></tr></thead>
        <tbody>{visible.slice().reverse().map(frame => <tr key={frame.checkpoint}>
          <td>{frame.pair} 对 · 第 {frame.epoch} 轮</td><td>{time(frame.at)}</td>
          <td>{number(frame.mae,5)}</td><td><code title={frame.checkpoint}>{frame.checkpoint.slice(0,12)}…</code></td>
          <td><Link prefetch={false} href={`/ai-console/training/painting?pair=${frame.pair}`}>打开 ↗</Link></td>
        </tr>)}</tbody>
      </table>
      {!visible.length && <p>{frames.length ? "没有匹配的检查点" : "尚无已核验的绘制记录"}</p>}
    </div>
  </div>
}

export function TrainingProgress({ showAll }: { showAll: boolean }) {
  const { snapshot, disconnected } = usePainting()
  const train = snapshot?.training
  const [failedImage,setFailedImage] = useState<string>()
  const frame = snapshot?.frames.at(-1)
  return <section className={styles.root} aria-label="当前原生训练">
    <div className={styles.board}>
      <div>
        <header><h2>AI Painter <small>{snapshot?.candidate === "v32" && "WORLD-BASELINE-001 · "}{snapshot?.candidate?.toUpperCase() ?? "V32"} · Stage 0 · 256 × 192</small></h2>
          <span data-active={!disconnected && train?.status === "active"}>{disconnected ? "连接中断 · 上次快照" : train ? (statusLabels[train.status] ?? train.status) : snapshot ? "状态不可用" : "读取中"}</span>
        </header>
        <p><b>{number(train?.committed)}</b> / 1,152 对已提交</p>
        <progress value={train?.committed ?? undefined} max={1152} aria-label="已提交训练进度" />
        <TrainingClock data={snapshot} offline={disconnected}/>
        <dl>
          <div><dt>轮次</dt><dd>{number(train?.epoch)} / 24</dd></div>
          <div><dt>D / G 更新</dt><dd>{number(train?.D)} / {number(train?.G)}</dd></div>
          <div><dt>每对用时</dt><dd>{number(train?.secondsPerPair,1," 秒")}</dd></div>
          <div><dt>{!disconnected && train?.status === "active" ? "当前样本" : "最近样本"}</dt><dd title={train?.sample ?? undefined}>{train?.sampleName ?? train?.sample ?? "未上报"}</dd></div>
          <div><dt>最近记录（北京）</dt><dd>{time(train?.at ?? null)}</dd></div>
          <div><dt>预计完成（北京）</dt><dd title={train?.estimateBasis ?? undefined}>{!disconnected && train?.eta ? time(train.eta) : "—"}</dd></div>
        </dl>
        {train?.detail && <p>{train.detail}</p>}
        {train?.nextCheckUtc && <p>下次资源检测（北京）　{time(train.nextCheckUtc)}</p>}
      </div>
      {frame && failedImage === frame.prediction ? <div><p role="alert">预测图读取失败</p><button type="button" onClick={() => setFailedImage(undefined)}>重试</button></div> : frame ? <Link href={`/ai-console/training/painting?pair=${frame.pair}`} className={styles.thumbnail} prefetch={false}>
        <Image unoptimized onError={() => setFailedImage(frame.prediction)} src={frame.prediction} width={256} height={192} alt={`第 ${frame.pair} 对的地图 164 预测`} />
        <span>地图 164 · 第 {frame.pair} 对 ↗</span>
      </Link> : <p>尚无可用预测</p>}
    </div>
    {!showAll && <div className={styles.charts}>
      <TrainingTrend losses={train?.losses ?? []} field="d" />
      <TrainingTrend losses={train?.losses ?? []} field="g" />
    </div>}
    {showAll && snapshot && <FrameRecords missing={snapshot.missing} frames={snapshot.frames} />}
  </section>
}
