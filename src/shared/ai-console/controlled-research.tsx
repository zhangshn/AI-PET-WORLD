import styles from "./controlled-research.module.css"

type Facts = Record<string, number | string | null>
type Binding = { path: string; sha256: string; href: string }
type Entry = {
  kind: string; runId: string; modelVersion: string | null; dataIdentity: string | null
  startedAtUtc: string | null; elapsedSeconds: number | null; updatedAtUtc: string
  updates: number | null; budget: number | null; phase: string; status: string
  loss: Facts; metrics: Facts; resources: Facts; images: (Binding & { label: string })[]
  terminal: Binding | null; errorCode: string | null; evidence: { path: string; sha256: string }[]
}
export type ResearchRead = {
  available: boolean; reasonCode: string | null; source: string; sourceSha256?: string; taskId?: string; records: Entry[]
}
const kinds: Record<string, string> = { research: "受控研究实验", offline_diagnostic: "离线诊断", historical_failure_review: "历史故障复核" }
const states: Record<string, string> = { running: "运行中（最近观测）", completed: "已完成", failed_closed: "失败关闭", stopped: "已中止", blocked: "已阻断" }

function FactsList({ title, facts }: { title: string; facts: Facts }) {
  return <div><h5>{title}</h5>
    {Object.keys(facts).length ? <dl className={styles.facts}>{Object.entries(facts).map(([key, value]) =>
      <div key={key}><dt>{key}</dt><dd>{value ?? "未记录"}</dd></div>)}</dl> : <p>未记录</p>}
  </div>
}

export function ControlledResearch({ data }: { data?: ResearchRead | null }) {
  if (!data) return null
  return <section className={styles.panel} aria-label="研究实验与诊断">
    <header><h3>研究实验与诊断</h3><span>{data.taskId}</span></header>
    <p>研究更新单独计数，不计入正式训练或独立 GPU 资格。运行状态以原程序最近一次观测为准。</p>
    {!data.available && <p role="status" className={styles.warning}>部分研究原件无法核验 · {data.reasonCode}</p>}
    {data.records.map(item => <article key={item.runId}>
      <header><h4>{kinds[item.kind]} · {item.runId}</h4><strong>{states[item.status]} · {item.phase}</strong></header>
      <dl className={styles.facts}>
        <div><dt>模型版本</dt><dd>{item.modelVersion ?? "未记录"}</dd></div>
        <div><dt>数据身份</dt><dd>{item.dataIdentity ?? "未记录"}</dd></div>
        <div><dt>完整 D/G 更新对 / 总预算</dt><dd>{item.updates ?? "未知"} / {item.budget ?? "未知"}</dd></div>
        <div><dt>开始时间</dt><dd>{item.startedAtUtc ?? "未记录"}</dd></div>
        <div><dt>实际用时</dt><dd>{item.elapsedSeconds == null ? "未记录" : item.elapsedSeconds + " 秒"}</dd></div>
        <div><dt>最近观测</dt><dd>{item.updatedAtUtc}</dd></div>
      </dl>
      {item.errorCode && <p className={styles.warning}>异常记录 · {item.errorCode}</p>}
      <FactsList title="Loss" facts={item.loss} />
      <FactsList title="关键画质指标" facts={item.metrics} />
      <FactsList title="资源使用" facts={item.resources} />
      {item.kind === "offline_diagnostic" && item.runId === "b09-offline-164-v1" && <p>
        叶簇权限外像素按 256、512 和 1024 三档共同缺失统计。原探针损失和资源取自停机前的零更新记录。
        本条耗时只覆盖离线汇总复核。
      </p>}
      {!!item.images.length && <div className={styles.gallery}>{item.images.map((image, index) =>
        <a key={image.path + index} href={image.href} target="_blank" rel="noreferrer">
          {/* Native pixels are served by the verified, same-origin artifact handler. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.href} alt={image.label} loading={index < 2 ? "eager" : "lazy"} />
          <span>{image.label}</span>
        </a>)}</div>}
      <p>{item.terminal ? <a href={item.terminal.href} target="_blank" rel="noreferrer">查看终态证据 · {item.terminal.path}</a> : "尚无可核验终态"}</p>
    </article>)}
    <details><summary>来源与 SHA-256</summary><p>{data.source} · {data.sourceSha256 ?? "未核验"}</p>
      {data.records.map(item => <div key={item.runId}>
        {item.terminal && <p>{item.terminal.path} · {item.terminal.sha256}</p>}
        {item.evidence.map((ref, index) => <p key={ref.path + index}>原件引用 · {ref.path} · {ref.sha256}</p>)}
        {item.images.map((image, index) => <p key={image.path + index}>{image.path} · {image.sha256}</p>)}
      </div>)}
    </details>
  </section>
}
