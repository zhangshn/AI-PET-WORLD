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
const continuationTitles = {
  "independence-164-timing-v1": "实测有更新 · 本轮新增总计",
  "independence-164-timing-v1-f": "F 组 · 读出投影对照",
  "independence-164-timing-v1-j": "J 组 · 实例内二维位置候选",
  "independence-164-timing-v1-offline": "实测有更新 · CPU 预演与恢复",
  "independence-164-timing-v1-eval": "实测有更新 · 前后评价",
  "independence-164-v9": "普通学习 · 本轮新增总计",
  "independence-164-v9-f": "F 组 · 读出投影对照",
  "independence-164-v9-j": "J 组 · 实例内二维位置候选",
  "independence-164-v9-offline": "自然对象双路判别 · CPU 预演与恢复",
  "independence-164-v9-eval": "自然对象双路判别 · 前后评价",
  "independence-164-v8": "类别读出后对比 · 本轮新增总计",
  "independence-164-v8-j": "J 组 · 类别读出后对比 · Post-Readout",
  "independence-164-v8-offline": "类别读出后对比 · CPU 预演与恢复",
  "independence-164-v8-eval": "类别读出后对比 · 前后评价",
  "independence-164-v7": "自然对象单路研究 · 本轮新增总计",
  "independence-164-v7-j": "J 组 · 单路候选",
  "independence-164-v7-offline": "自然对象单路研究 · CPU 预演与恢复",
  "independence-164-v7-eval": "自然对象单路研究 · 前后评价",
}
const successorTitles = {
  ...continuationTitles,
  "independence-164-v6": "自然对象全模型对照 · 本轮两组新增总计",
  "independence-164-v6-j": "J 组 · Full-Detail 候选",
  "independence-164-v6-f": "F 组 · Full-Base 对照",
  "independence-164-v6-offline": "自然对象全模型对照 · CPU 预演与恢复",
  "independence-164-v6-eval": "自然对象全模型对照 · 同深度评价",
  "independence-164-v5": "自然对象修复验证 · 本轮两组新增总计",
  "independence-164-v5-j": "J 组 · 类别头空间传递候选",
  "independence-164-v5-f": "F 组 · 原类别头对照",
  "independence-164-v5-offline": "自然对象修复验证 · CPU 预演与恢复",
  "independence-164-v5-eval": "自然对象修复验证 · 同深度评价",
  "independence-164-v4": "对象独立绘制 · 本轮两组新增总计",
  "independence-164-v4-j": "J 组 · 联合学习",
  "independence-164-v4-f": "F 组 · 冻结地形与共享参数",
  "independence-164-v4-offline": "对象独立绘制 · CPU 预演与恢复",
  "independence-164-v4-eval": "对象独立绘制 · 同深度评价",
  "independence-164-v3": "对象独立绘制 · 本轮两组新增总计",
  "independence-164-v3-j": "J 组 · 联合学习",
  "independence-164-v3-f": "F 组 · 冻结地形与共享参数",
  "independence-164-v3-offline": "对象独立绘制 · CPU 预演与恢复",
  "independence-164-v3-eval": "对象独立绘制 · 同深度评价",
}
const independenceTitles = {
  ...successorTitles,
  "independence-164-v1-offline": "历史 CPU 准备 · 仅预演，未进入 GPU",
  "independence-164-v2": "对象独立绘制 · 本轮两组新增总计",
  "independence-164-v2-j": "J 组 · 联合学习",
  "independence-164-v2-f": "F 组 · 冻结地形与共享参数",
  "independence-164-v2-offline": "对象独立绘制 · CPU 预演与恢复",
  "independence-164-v2-eval": "对象独立绘制 · 同深度评价",
}

const studyTitles: Record<string, string> = {
  ...independenceTitles,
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

// Legacy modelVersion names the entire experiment package, including on
// arm A. Only the registered Run identifies the actual model in this study.
const bothModels = "A 高清联合基线 / B 二维空间候选"
const spatialModels: Record<string, [string, string]> = {
  "spatial-164-v1": ["A+B", bothModels],
  "spatial-164-v1-a": ["A", "高清联合基线 · hd_joint_local"],
  "spatial-164-v1-b": ["B", "二维空间候选 · spatial_joint_v1"],
  "spatial-164-v1-offline": ["A+B", bothModels],
  "spatial-164-v1-eval": ["A+B", bothModels],
}
const identityFields = ["实验包", "实验组", "父断点", "累计对数", "结论"]
const stageFields = ["已达深度", "计划深度", "续段", "停止原因"]
const continuationFields = ["模式", "新增D", "新增G", "累计D", "累计G", "未知更新", "剩余D", "剩余G"]
const modeNames: Record<string, string> = { single: "单路", paired: "双路", observe: "冻结观察" }
function studyMode(item: Entry) {
  return Object.hasOwn(continuationTitles, item.runId) ? item.metrics.模式 : null
}
function hasStages(item: Entry) {
  return Object.hasOwn(successorTitles, item.runId) && (item.kind === "research" || item.kind === "research_arm")
}

function studyStatus(item: Entry) {
  if (hasStages(item) && item.status === "completed") {
    if (studyMode(item) === "observe") return "冻结观察完成"
    const timing = ["independence-164-timing-v1", "independence-164-timing-v1-j", "independence-164-timing-v1-f"].includes(item.runId)
    const paired = ["independence-164-v9", "independence-164-v9-j", "independence-164-v9-f"].includes(item.runId)
    if (paired) {
      const { 已达深度: depth, 计划深度: target, 续段: stage } = item.metrics
      if (typeof target === "number" && typeof depth === "number" && target > 10 && target <= 107) {
        if (stage === "未执行" && depth > 10 && depth < target) return "首段完成 · 续段未执行"
        if (stage === "已完成" && depth === target) return "两段完成"
      }
      return "完成深度未核验"
    }
    if (item.metrics.续段 === "未执行" && item.metrics.已达深度 === (timing ? 12 : 20)) return "首段完成 · 续段未执行"
    if (item.metrics.续段 === "已完成" && item.metrics.已达深度 === (timing ? 13 : 30)) return "两段完成"
    return "完成深度未核验"
  }
  return states[item.status]
}

function StudyIdentity({ item }: { item: Entry }) {
  const legacy = spatialModels[item.runId]
  if (legacy) return <>
    <div><dt>实验包</dt><dd>spatial-164-v1</dd></div>
    <div><dt>实验组</dt><dd>{legacy[0]}</dd></div>
    <div><dt>模型</dt><dd>{legacy[1]}</dd></div>
  </>
  const { 实验包, 实验组, 父断点, 累计对数, 结论 } = item.metrics
  const mode = studyMode(item)
  if (!Object.hasOwn(independenceTitles, item.runId)) return <div><dt>模型版本</dt><dd>{item.modelVersion ?? "未记录"}</dd></div>
  return <>
    <div><dt>实验包</dt><dd>{实验包}</dd></div>
    {mode != null && <div><dt>模式</dt><dd>{modeNames[mode]}</dd></div>}
    <div><dt>实验组</dt><dd>{实验组}</dd></div>
    <div><dt>模型</dt><dd>{item.modelVersion}</dd></div>
    <div><dt>父断点 · B 第 10 对 · SHA-256</dt><dd>{父断点}</dd></div>
    {item.kind === "research_arm" && <div><dt>含继承的累计对数</dt><dd>{累计对数 ?? (item.status === "blocked" ? "未派发" : "未知")}</dd></div>}
    {hasStages(item) && <>
      <div><dt>{item.kind === "research" && (!mode || mode === "paired") ? "两组共同已达深度" : "已达深度"} / 计划深度</dt>
        <dd>{item.metrics.已达深度 ?? (item.status === "blocked" ? "未派发" : "未知")} / {item.metrics.计划深度}</dd></div>
      <div><dt>续段</dt><dd>{item.metrics.续段}</dd></div>
      {item.metrics.停止原因 && <div><dt>停止原因</dt><dd>{item.metrics.停止原因}</dd></div>}
    </>}
    {结论 != null && <div><dt>研究结论</dt><dd>{结论}</dd></div>}
  </>
}

const interventions: Record<string, string> = { remove: "删除", move: "移动", size: "调整尺寸", type: "更换类别", renumber: "重新编号" }

function researchImageCaption(runId: string, label: string) {
  if (!spatialModels[runId]) return label
  const frame = /^(cpu)?([AB])-(0|1|5|10|15|20)-(.+)$/.exec(label)
  if (!frame) return label
  const [, cpu, panel, step, key] = frame
  const group = spatialModels[runId][0]
  const arm = group === "A+B" ? panel : group
  if (arm !== panel) return "图像标签与已登记实验组不符"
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
  const groupedArm = arm && item.metrics.实验包 === "independence-164-v9"
  const mode = studyMode(item)
  const labels = arm ? dimensions : []
  const metrics = Object.fromEntries(Object.entries(item.metrics).filter(([key]) =>
    !(Object.hasOwn(independenceTitles, item.runId) && identityFields.includes(key)) &&
    !(mode && continuationFields.includes(key)) &&
    !(hasStages(item) && stageFields.includes(key)) &&
    !labels.includes(key) && !(counters && (key === "D" || key === "G"))))
  return <>
    {counters && <dl className={styles.facts}>
      {mode ? <>
        <div><dt>已确认新增 D / G</dt><dd>{item.metrics.新增D ?? "未知"} / {item.metrics.新增G ?? "未知"}</dd></div>
        {!groupedArm && <div><dt>专项累计 D / G</dt><dd>{item.metrics.累计D ?? "未知"} / {item.metrics.累计G ?? "未知"}</dd></div>}
        <div><dt>未知更新</dt><dd>{item.metrics.未知更新 ?? "未知"}</dd></div>
        {groupedArm ? <div><dt>专项累计与余额</dt><dd>见双臂合计</dd></div> : <div><dt>专项剩余 D / G</dt><dd>{item.metrics.剩余D ?? "未知"} / {item.metrics.剩余G ?? "未知"}</dd></div>}
      </> : <div><dt>确认更新 D / G</dt><dd>{item.metrics.D ?? "未知"} / {item.metrics.G ?? "未知"}</dd></div>}
      {labels.map(label => <div key={label}><dt>{label}</dt><dd>{item.metrics[label] ?? "未知"}</dd></div>)}
    </dl>}
    <FactsList title="Loss" facts={item.loss} />
    <FactsList title={arm ? "对象与画质指标" : "测量指标"} facts={metrics} />
    <FactsList title={spatialModels[item.runId] ? "资源使用 · 最近观测" : "资源使用"} facts={arm ? { 清场: null, ...item.resources } : item.resources} />
  </>
}

export function ControlledResearch({ data }: { data?: ResearchRead | null }) {
  if (!data) return null
  return <section className={styles.panel} aria-label="研究实验与诊断">
    <header><h3>研究实验与诊断</h3><span>{data.taskId}</span></header>
    <p>研究更新单独计数，不计入正式训练或独立 GPU 资格。运行状态以原程序最近一次观测为准。</p>
    {!data.available && <p role="status" className={styles.warning}>部分研究原件无法核验 · {data.reasonCode}</p>}
    {data.records.map(item => <article key={item.runId} data-run-id={item.runId} data-status={item.status}>
      <header><h4>{studyTitles[item.runId] ?? kinds[item.kind]} · {item.runId}</h4><strong>{studyStatus(item)} · {item.runId === "spatial-164-v1" ? "最近阶段 · " : ""}{item.phase}</strong></header>
      {["hd-joint-164-v1", "spatial-164-v1"].includes(item.runId) && <p>总更新对数按 A、B 两组合计。各组的更新次数和预算单独列出。</p>}
      {item.runId === "spatial-164-v1" && <p>两组使用相同的原生高清目标。每组首段 10 对，符合继续条件后最多累计 20 对。</p>}
      {["independence-164-v2", "independence-164-v3", "independence-164-v4", "independence-164-v5", "independence-164-v6"].includes(item.runId) && <p>两组的共同起点为 B 第 10 对，每组最多新增 20 对。此处只合计新增更新。训练仅使用地图 164，地图 157、166、177 仅作观察。</p>}
      {item.runId === "independence-164-timing-v1" && <p>实测有更新。F、J 各从 B10 到 B12，复核通过后至 B13。D、G 各最多 6 次。计时断点只用于本包复验，普通学习从原始 B10 恢复。</p>}
      {item.runId === "independence-164-v9" && <p>F、J 分别从 B10 起步，后续各自沿已提交的检查点接续。深度含起始的 10 对，有效对数只计普通研究继承的更新。专项累计与余额按双臂合计，包含失败消耗。研究结论与绘制验收分别记录。</p>}
      {["independence-164-v7", "independence-164-v8"].includes(item.runId) && <p>本包比较 J 组学习前后的变化。深度含从 B 继承的 10 对，首段和续段各计划新增 10 对。主项与 J 组记录同一批更新，专项累计只计一次。专项剩余量包含保留额度。</p>}
      {item.runId === "independence-164-v6" && <p>Full-Base 和 Full-Detail 均为全模型更新。两组分别保留生效零步，后者开启类别头空间增强。实验状态与绘制验收分别记录。</p>}
      {item.runId === "independence-164-v5" && <p>两组均冻结地形与共享参数。F 组保留原类别头，J 组仅改变类别头的空间传递。</p>}
      {item.kind === "research_evaluation" && <p>评价状态只说明测量是否完成。画质改进、跨图保持与训练资格需分别核验。</p>}
      <dl className={styles.facts}>
        <StudyIdentity item={item} />
        <div><dt>数据身份</dt><dd>{item.dataIdentity ?? "未记录"}</dd></div>
        <div><dt>{Object.hasOwn(independenceTitles, item.runId) ? "本轮新增 D/G 更新对 / 预算" : "完整 D/G 更新对 / 总预算"}</dt><dd>{item.updates ?? "未知"} / {item.budget ?? "未知"}</dd></div>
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
        {spatialModels[item.runId] && <p>{item.runId} · 历史整包标识 · {item.modelVersion ?? "未记录"}</p>}
        {item.terminal && <p>{item.terminal.path} · {item.terminal.sha256}</p>}
        {item.evidence.map((ref, index) => <p key={ref.path + index}>原件引用 · {ref.path} · {ref.sha256}</p>)}
        {item.images.map((image, index) => <p key={image.path + index}>{image.path} · {image.sha256}</p>)}
      </div>)}
    </details>
  </section>
}
