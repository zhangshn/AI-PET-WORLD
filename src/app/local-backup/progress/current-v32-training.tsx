"use client"

import Link from "next/link"
import { number, statusLabels, usePainting } from "../../ai-console/ai-console-painting-data"
import styles from "./current-delivery.module.css"

export function CurrentV32Training() {
  const { snapshot, disconnected } = usePainting()
  const current = snapshot?.candidate === "v32" ? snapshot : null
  const training = current?.training
  const budget = current?.joint
  return <section className={styles.training} aria-label="当前 V32 地图训练">
    <header><h4>原生地图模型 · V32</h4>
      <Link prefetch={false} href="/ai-console/training/painting?candidate=v32">监督、画面与历史回放 ↗</Link>
    </header>
    {disconnected && <p role="status">当前记录读取失败。保留上次已核实的数据。</p>}
    {training && current ? <>
      <p>{statusLabels[training.status] ?? training.status}　{training.detail}</p>
      <div className={styles.trainingFacts}>
        <span>已提交 <b>{number(training.committed)} / 1152 对</b></span>
        <span>正式 D / G <b>{number(training.D)} / {number(training.G)}</b></span>
        <span>含零步画面 <b>{current.frames.length} / 49</b></span>
        {budget && <><span>零更新资格 <b>{budget.zero} / 48</b></span>
          <span>可用 GPU 作业 <b>{budget.remainingJobs}</b></span>
          <span>可用 CPU <b>{number(budget.remainingCPU,0," 核秒")}</b></span></>}
      </div>
      <p>{current.diagnostic.detail}　检查点 <code>{training.checkpoint?.slice(0,12) ?? "待核实"}</code></p>
    </> : !disconnected && <p>正在核实签发记录…</p>}
  </section>
}
