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
  sources?: { source: string; sourceSha256?: string; available: boolean; reasonCode: string | null; runIds: string[] }[]
  available: boolean; reasonCode: string | null; source: string; sourceSha256?: string; taskId?: string; records: Entry[]
}
const kinds: Record<string, string> = { research: "受控研究实验", offline_diagnostic: "离线诊断", historical_failure_review: "历史故障复核" }
const studyTitles: Record<string, string> = {
  "spatial-164-v1": "二维空间与高清联合学习 · 两组总计",
  "spatial-164-v1-a": "A 组 · 高清联合基线",
  "spatial-164-v1-b": "B 组 · 二维空间候选",
  "spatial-164-v1-eval": "空间表达评价 · 同一高清参考",
  "spatial-164-v1-offline": "二维空间与高清联合学习 · 离线诊断",
  "object-structure-164-v1": "对象结构与高清表达 · 冻结参数 CPU 诊断",
  "hd-joint-164-v1": "高清联合研究 · 两组总计",
  "hd-joint-164-v1-a": "A 组 · 低细节对照",
  "hd-joint-164-v1-b": "B 组 · 高清原生局部监督",
  "hd-joint-164-v1-eval": "实际评价 · 同一高清参考",
  "hd-joint-164-v1-offline": "高清联合研究 · 离线诊断",
  "b09-native-164-v1": "B09 历史受控研究实验",
}
const states: Record<string, string> = { running: "运行中（最近观测）", completed: "已完成", failed_closed: "失败关闭", stopped: "已中止", blocked: "已阻断" }

function FactsList({ title, facts }: { title: string; facts: Facts }) {
  return <div><h5>{title}</h5>
    {Object.keys(facts).length ? <dl className={styles.facts}>{Object.entries(facts).map(([key, value]) =>
      <div key={key}><dt>{key}</dt><dd>{value ?? "未记录"}</dd></div>)}</dl> : <p>未记录</p>}
  </div>
}

const interventions: Record<string, string> = { remove: "删除", move: "移动", size: "调整尺寸", type: "更换类别", renumber: "重新编号" }

function researchImageCaption(runId: string, label: string) {
  if (!runId.startsWith("spatial-164-v1")) return label
  const frame = /^(cpu)?([AB])-(0|1|5|10|15|20)-(.+)$/.exec(label)
  if (!frame) return label
  const [, cpu, arm, step, key] = frame
  if (cpu && arm === "A" && step === "0" && /^high[0-9]{3}$/.test(key))
    return "两组共享高清原图 · 164/" + key.slice(4)
  const prefix = arm + " 组 · " + (cpu ? "CPU 初态" : "第 " + step + " 对") + " · "
  if (/^[0-9]{3}$/.test(key)) return prefix + "164/" + key + " 局部预测"
  if (key === "map") return prefix + "164 整图预测"
  if (/^held(166|177)?$/.test(key)) return prefix + (key.slice(4) || "157") + " 保持观察"
  const control = /^(native-)?(remove|move|size|type|renumber)([0-9]{3})?$/.exec(key)
  if (!control) return label
  return prefix + (control[1] ? "原生窗口" : "整图") + "条件 · " + interventions[control[2]] + (control[3] ?? "")
}

const dimensions = ["整图目标", "整图预测", "局部目标", "局部预测", "局部窗口"]

function StudyFacts({ item }: { item: Entry }) {
  const arm = item.kind === "research_arm"
  const counters = item.kind === "research" || arm
  const labels = arm ? dimensions : []
  const metrics = Object.fromEntries(Object.entries(item.metrics).filter(([key]) =>
    !labels.includes(key) && !(counters && (key === "D" || key === "G"))))
  return <>
    {counters && <dl className={styles.facts}>
      <div><dt>确认更新 D / G</dt><dd>{item.metrics.D ?? "未知"} / {item.metrics.G ?? "未知"}</dd></div>
      {labels.map(label => <div key={label}><dt>{label}</dt><dd>{item.metrics[label] ?? "未知"}</dd></div>)}
    </dl>}
    <FactsList title="Loss" facts={item.loss} />
    <FactsList title={arm ? "对象与画质指标" : "测量指标"} facts={metrics} />
    <FactsList title="资源使用" facts={arm ? { 清场: null, ...item.resources } : item.resources} />
  </>
}

export function ControlledResearch({ data }: { data?: ResearchRead | null }) {
  if (!data) return null
  return <section className={styles.panel} aria-label="研究实验与诊断">
    <header><h3>研究实验与诊断</h3><span>{data.taskId}</span></header>
    <p>研究更新单独计数，不计入正式训练或独立 GPU 资格。运行状态以原程序最近一次观测为准。</p>
    {!data.available && <p role="status" className={styles.warning}>部分研究原件无法核验 · {data.reasonCode}</p>}
    {data.records.map(item => <article key={item.runId} data-run-id={item.runId} data-status={item.status}>
      <header><h4>{studyTitles[item.runId] ?? kinds[item.kind]} · {item.runId}</h4><strong>{states[item.status]} · {item.phase}</strong></header>
      {["hd-joint-164-v1", "spatial-164-v1"].includes(item.runId) && <p>总更新对数按 A、B 两组合计。各组的更新次数和预算单独列出。</p>}
      {item.runId === "spatial-164-v1" && <p>两组使用相同的原生高清目标。每组首段 10 对，符合继续条件后最多累计 20 对。</p>}
      {item.kind === "research_evaluation" && <p>评价状态只说明测量是否完成。画质改进、跨图保持与训练资格需分别核验。</p>}
      <dl className={styles.facts}>
        <div><dt>模型版本</dt><dd>{item.modelVersion ?? "未记录"}</dd></div>
        <div><dt>数据身份</dt><dd>{item.dataIdentity ?? "未记录"}</dd></div>
        <div><dt>完整 D/G 更新对 / 总预算</dt><dd>{item.updates ?? "未知"} / {item.budget ?? "未知"}</dd></div>
        <div><dt>开始时间</dt><dd>{item.startedAtUtc ?? "未记录"}</dd></div>
        <div><dt>实际用时</dt><dd>{item.elapsedSeconds == null ? "未记录" : item.elapsedSeconds + " 秒"}</dd></div>
        <div><dt>最近观测</dt><dd>{item.updatedAtUtc}</dd></div>
      </dl>
      {item.errorCode && <p className={styles.warning}>异常记录 · {item.errorCode}</p>}
      <StudyFacts item={item} />
      {item.kind === "offline_diagnostic" && item.runId === "b09-offline-164-v1" && <p>
        叶簇权限外像素按 256、512 和 1024 三档共同缺失统计。原探针损失和资源取自停机前的零更新记录。
        本条耗时只覆盖离线汇总复核。
      </p>}
      {item.kind === "research_arm" && !item.images.length && <p>本组暂无已登记图像。</p>}
      {!!item.images.length && <div className={styles.gallery}>{item.images.map((image, index) => {
        const caption = researchImageCaption(item.runId, image.label)
        return <a key={image.path + index} href={image.href} target="_blank" rel="noreferrer" title={image.label}>
          {/* Native pixels are served by the verified, same-origin artifact handler. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.href} alt={caption} loading={index < 2 ? "eager" : "lazy"} />
          <span>{caption}</span>
        </a>
      })}</div>}
      <p>{item.terminal ? <a href={item.terminal.href} target="_blank" rel="noreferrer">查看终态证据 · {item.terminal.path}</a> : "尚无可核验终态"}</p>
    </article>)}
    <details><summary>来源与 SHA-256</summary>
      {data.sources?.map(origin => <p key={origin.source}>
        {origin.source} · {origin.sourceSha256 ?? "未核验"} · {origin.available ? "已核验" : origin.reasonCode}
      </p>) ?? <p>{data.source} · {data.sourceSha256 ?? "未核验"}</p>}
      {data.records.map(item => <div key={item.runId}>
        {item.terminal && <p>{item.terminal.path} · {item.terminal.sha256}</p>}
        {item.evidence.map((ref, index) => <p key={ref.path + index}>原件引用 · {ref.path} · {ref.sha256}</p>)}
        {item.images.map((image, index) => <p key={image.path + index}>{image.path} · {image.sha256}</p>)}
      </div>)}
    </details>
  </section>
}
