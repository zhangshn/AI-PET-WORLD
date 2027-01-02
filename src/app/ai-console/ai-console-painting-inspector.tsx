"use client"

import { TrainingClock } from "./ai-console-training-clock"
import Link from "next/link"
import { useState } from "react"
import { useAiConsoleLiveObservability } from "./ai-console-live-observability"
import { Icon, Photo } from "./ai-console-painting-media"
import {
  type Frame, type Loss, type Mode, type Reading, type Region, type Snapshot, type Training,
  fixedMap, names, number, statusLabels, time,
} from "./ai-console-painting-data"
import s from "./ai-console-painting.module.css"

const explainMAE = "原生画面每个像素的 RGB 三通道绝对差取平均，再对全部像素求平均。范围 0 至 1，越低越接近目标色。无法据此确认结构或审核结果。"
const deltaText = (n: number) => (n > 0 ? "+" : "") + n.toFixed(5)
function Progress({ data, index, disconnected }: Props) {
  const t = data.training, latest = data.frames.at(-1)?.pair
  const stopped = t?.status === "failed_closed"
  const actual = data.joint && t?.committed != null
    ? t.committed + data.joint.live
    : stopped ? t?.committed : t?.G ?? t?.committed
  const gap = actual != null && latest != null && actual >= latest ? actual - latest : null
  const status = disconnected ? "连接中断" : t ? statusLabels[t.status] ?? t.status : "暂不可用"
  const ratio = t?.committed == null ? null : t.committed / 1152 * 100
  return <section className={s.progress}>
    <div className={s.between}><h2>AI Painter <small>{data.candidate?.toUpperCase() ?? "V30"}</small></h2>
      <span className={s.status} data-state={disconnected ? "offline" : t?.status}>{status}</span></div>
    <div className={s.between}><span>Stage 0 · {disconnected ? "上次提交" : "已提交"}</span>
      <span><strong>{number(t?.committed)}</strong> / 1,152 对</span></div>
    <progress aria-label="正式训练已提交进度" value={ratio ?? undefined} max={100} />
    <TrainingClock data={data} offline={disconnected}/>
    <div className={s.between}><span>第 {number(t?.epoch)} / 24 轮</span><span className={s.accent}>{number(ratio, 1, "%")}</span></div>
    <Facts fields={[
      [stopped ? "停机时计数" : "实际更新", "D " + number(t?.D) + " · G " + number(t?.G)],
      ["当前画面 / 最新绘制", number(data.frames[index]?.pair) + " / " + number(latest, 0, " 对")],
      [stopped ? "最新画面落后提交" : "最新画面落后训练", number(gap, 0, " 对"), stopped ? "按最后有效提交计算，未提交更新不形成画面。" : "有效提交加当前段已完成的对数，已结算损耗不计入画面进度。"],
    ]} />
    {t?.detail && <p>{t.detail}</p>}
    {t?.nextCheckUtc && <p>下次资源检测 {time(t.nextCheckUtc)}（北京时间）{t.shortfallBytes != null && " · 内存缺口 " + Math.ceil(t.shortfallBytes / 2 ** 20) + " MiB"}</p>}
  </section>
}
function Curve({ rows, field }: { rows: Loss[]; field: "g" | "d" }) {
  const [cursor, setCursor] = useState<number>()
  const values = rows.filter(row => Number.isFinite(row[field]))
  const label = field === "g" ? "生成器 G" : "判别器 D"
  if (!values.length) return <p>{label} Loss 暂无记录</p>
  const item = values[Math.min(cursor ?? values.length - 1, values.length - 1)]
  const min = Math.min(...values.map(p => p[field])), max = Math.max(...values.map(p => p[field]))
  const first = values[0].pair, last = values[values.length - 1].pair
  const x = (p: Loss) => 5 + 350 * (p.pair - first) / (last - first || 1)
  const y = (p: Loss) => max === min ? 48 : 90 - 84 * (p[field] - min) / (max - min)
  const path = values.map((p, i) =>
    (values[i - 1]?.pair + 1 === p.pair ? "L" : "M") + x(p).toFixed(2) + " " + y(p).toFixed(2)).join(" ")
  return <div className={s.chart} data-kind={field}>
    <div className={s.between}><b>{label} Loss</b><span>{item.pair} 对 · {item[field].toFixed(5)}</span></div>
    <svg viewBox="0 0 360 96" preserveAspectRatio="none" role="img" aria-label={label + " Loss 变化"}
      onPointerMove={event => {
        const rect = event.currentTarget.getBoundingClientRect()
        const position = (event.clientX - rect.left) / rect.width * 360
        setCursor(values.reduce((best, p, i) => Math.abs(x(p) - position) < Math.abs(x(values[best]) - position) ? i : best, 0))
      }} onPointerLeave={() => setCursor(undefined)}>
      <path d="M0 6H360 M0 48H360 M0 90H360" stroke="#34343e" />
      <path d={path} stroke="currentColor" fill="none" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <line x1={x(item)} x2={x(item)} y1="2" y2="94" stroke="currentColor" strokeDasharray="2 3" />
      <circle cx={x(item)} cy={y(item)} r="3.5" fill="currentColor" />
    </svg>
    <small>第 {first}–{last} 对 · 范围 {min.toFixed(5)} 至 {max.toFixed(5)}</small>
  </div>
}
function Facts({ fields }: { fields: [string, string, string?][] }) {
  return <dl className={s.facts}>{fields.map(([k, v, hint]) =>
    <div className={s.between} key={k} title={hint}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}
function Execution({ t, joint }: { t: Training | null; joint: Snapshot["joint"] }) {
  if (!t || t.status === "unavailable") return <p>训练遥测暂不可用</p>
  const outstanding = (n: Reading) => n !== null && t.committed !== null && n >= t.committed ? n - t.committed : "未知"
  return <>
    <Facts fields={[
      ["训练轮次", number(t.epoch) + " / 24 · 第 " + number(t.segment) + " 段"],
      ["当前样本", t.sampleName ?? t.sample ?? "未上报", t.sample ?? undefined],
      [t.status === "failed_closed" ? "停机时计数" : "实际更新", "D " + number(t.D) + " · G " + number(t.G)],
      ["已提交", number(t.committed) + " / 1152 对"],
      ["未提交", joint ? "D " + number(joint.liveD) + " · G " + number(joint.live) : "D " + outstanding(t.D) + " · G " + outstanding(t.G)],
      ["下次提交", number(t.nextCommit, 0, " 对", "无计划")],
      ["实测平均耗时", number(t.secondsPerPair, 2, " 秒 / 对")],
      ["预计剩余", t.estimateSeconds == null ? "暂无估计" : number(Math.ceil(t.estimateSeconds / 60), 0, " 分钟")],
      ["预计结束", time(t.eta)], ["正式截止", time(t.deadline)], ["预计安全余量", number(t.marginSeconds, 0, " 秒")],
      ["采集时间", time(t.at)],
    ]} />
    <p>以上均为北京时间。{t.estimateBasis}</p>
    {t.checkpoint && <><p>最新提交检查点 SHA-256</p><code>{t.checkpoint}</code></>}
  </>
}
function Resources({ t }: { t: Training | null }) {
  const live = useAiConsoleLiveObservability()
  const sample = live.connection === "connected" ? live.snapshot : null
  const r = sample?.resources
  const meters = [
    ["GPU", r?.gpuUtilization ?? t?.gpuPercent],
    ["显存", r?.vramUtilization ?? (t?.gpuTotalMiB && t.gpuUsedMiB != null ? t.gpuUsedMiB / t.gpuTotalMiB * 100 : null)],
    ["CPU", r?.cpuUtilization ?? t?.cpuPercent],
    ["内存", r?.memoryUtilization ?? (t?.memoryTotalGiB && t.memoryFreeGiB != null ? 100 - t.memoryFreeGiB / t.memoryTotalGiB * 100 : null)],
    ["磁盘", r?.diskUtilization],
  ] as const
  return <section className={s.section}>
    <h3>{sample?.gpu.adapters[0]?.name ?? "设备资源"}</h3>
    {meters.map(([key, n]) => <div key={key} className={s.meter}>
      <div className={s.between}><span>{key} 占用</span><span>{number(n, 1, "%")}</span></div>
      {n != null && <progress max={100} value={n} aria-label={key + " 占用"} />}
    </div>)}
    <Facts fields={[
      ["设备温度", number(r?.gpuTemperatureCelsius ?? t?.temperatureC, 1, " °C")],
      ["已用显存 / 总量", number(t?.gpuUsedMiB) + " / " + number(t?.gpuTotalMiB, 0, " MiB")],
      ["内存可用 / 总量", number(t?.memoryFreeGiB, 2) + " / " + number(t?.memoryTotalGiB, 2, " GiB")],
      ["训练采样", time(t?.at ?? null)],
      ["主机监测", sample ? time(sample.observedAtUtc) : "未连接，仅显示训练采样"],
    ]} />
    <Link href="/ai-console/system" prefetch={false}>查看资源与服务 ↗</Link>
  </section>
}
function Lens({ current, previous, region }: { current: Frame; previous?: Frame; region: Region }) {
  const name = (names[region.id] ?? "对象") + " " + region.id
  const layers = [
    ["原始目标", current.target], ["当前 · " + current.pair, current.prediction],
    [previous ? "上次 · " + previous.pair : "上次", previous?.prediction], ["误差热力图", current.heat],
  ]
  const values: [string, string, Reading, Reading?][] = [
    ["主体 RGB 误差", "仅统计该实例掩码内的 RGB 平均绝对误差。越低越接近目标。", region.mae],
    ["轮廓相关性", "目标与预测在外轮廓像素上的亮度相关系数，范围 −1 到 1。", region.contour],
    ["内部亮度", "去除一圈边界后的平均亮度。", region.luma, region.targetLuma],
    ["内部对比度", "内部亮度标准差，反映整体明暗分布。", region.contrast, region.targetContrast],
    ["内部结构幅度", "内部相邻像素亮度差的均方根。纹理、边缘和噪声都可能使数值上升。", region.amplitude, region.targetAmplitude],
    ["边缘方向", "轮廓处两图的亮度梯度平均余弦，接近 1 表示方向一致。", region.direction],
    ["细节相关性", "比较内部相邻像素的亮度差与目标亮度差，接近 1 表示纹理变化相似。", region.detail],
    ["相邻对象保护", "当前固定训练图未提供相邻对象保护裁决。", null],
  ]
  const metric = (v: Reading) => number(v, 4, "", "证据不足")
  return <div className={s.lens}>
    <div className={s.crops}>{layers.map(([title, src]) =>
      <figure key={title}>
        {src ? <Photo src={src} label={name + " " + title} box={region.box} />
          : <div className={s.empty} style={{ aspectRatio: "1" }}>无更早帧</div>}
        <figcaption>{title}</figcaption>
      </figure>)}</div>
    <p>当前 / 目标值　·　悬停查看指标说明</p>
    <Facts fields={values.map(([k, hint, v, ref]) => [k, metric(v) + (ref == null ? "" : " / " + metric(ref)), hint])} />
    <p>采样点　主体 {number(region.bodySites)} · 轮廓 {number(region.edgeSites)} · 内部 {number(region.internalSites)}。对应点数不足 16 或相关性退化时显示证据不足。结构幅度可能受噪声影响，请结合细节相关性判断。</p>
  </div>
}

type Props = {
  data: Snapshot; index: number; mode: Mode; change: (mode: Mode) => void; locate: (region: Region) => void
  jump: (index: number) => void; disconnected: boolean
}
function Analysis({ data, index, mode, change, locate, jump }: Props) {
  const [zoomed, zoom] = useState<string>()
  const frames = data.frames, current = frames[index], first = frames[0], previous = frames[index - 1]
  if (!current) return <p>暂无已核验的画面指标</p>
  const delta = previous ? current.mae - previous.mae : null
  const best = frames.reduce((a, b) => a.mae <= b.mae ? a : b)
  const pictures = [["target", "原始目标"], ["prediction", "模型预测"], ["heat", "RGB 误差"]] as const
  return <>
    <section className={s.section}>
      <div className={s.between}><h3>画面分析</h3><small className={s.pair}>第 {current.pair} 对</small></div>
      <div className={s.grid}>
        {pictures.filter(([key]) => !!current[key]).map(([key, label]) => <button key={key} type="button" onClick={() => change(key)}
          aria-pressed={key === mode || (key !== "heat" && ["slide", "side"].includes(mode)) || (key === "prediction" && mode === "stages")}>
          <Photo src={current[key]} label={label} />{label}
        </button>)}
      </div>
      {mode === "heat" && <div title="藏蓝 0，青 0.1，黄 0.25，红 0.5，洋红 1" className={s.legend}>低 0 <i /> 1 高</div>}
      <div className={s.between} title={explainMAE}><span>整图误差 · RGB MAE</span><small>越低越好</small></div>
      <div className={s.between}>
        <b className={s.mae}>{current.mae.toFixed(5)}</b>
        {delta != null && <span className={s.delta} data-change={Math.sign(delta)} title="当前误差减去上一张有效预测的误差">
          {delta > 0 ? "↗ " : delta < 0 ? "↘ " : ""}{deltaText(delta)}
        </span>}
      </div>
      <details className={s.compare}>
        <summary title="展开更多误差对比"><span>上一帧{previous ? " · " + previous.pair + " 对" : ""} <Icon name="down" size={12} /></span><span>{previous ? previous.mae.toFixed(5) : "无更早帧"}</span></summary>
        <Facts fields={[
          ["初始 · " + first.pair + " 对", first.mae.toFixed(5), "最早的有效预测图"],
          ["较上帧相对变化", previous?.mae && delta != null ? number(delta / previous.mae * 100, 2, "%") : "证据不足"],
          ["较初始绝对变化", deltaText(current.mae - first.mae)],
          ["较初始相对变化", first.mae ? number((current.mae - first.mae) / first.mae * 100, 2, "%") : "证据不足"],
        ]} />
        <button type="button" onClick={() => jump(frames.indexOf(best))}>最低误差 · {best.pair} 对　{best.mae.toFixed(5)} ↗</button>
        <p>{explainMAE}</p>
      </details>
    </section>
    <section className={s.section}>
      <div className={s.between}><h3>重点对象</h3><small>点击放大 4×</small></div>
      <div className={s.objects}>
        {current.objects.map(region => <div key={region.id}>
          <button type="button" aria-expanded={zoomed === region.id} title="定位并查看同坐标细节"
            onClick={() => {
              const open = zoomed !== region.id
              zoom(open ? region.id : undefined)
              if (open) locate(region)
            }}>
            <span className={s.objectIcon} data-tree={region.id === "002"}><Icon name={region.id === "002" ? "tree" : "rock"} size={19} /></span>
            <span>{names[region.id] ?? "对象"} <small>{region.id}</small></span>
            <Icon name={zoomed === region.id ? "down" : "focus"} />
          </button>
          {zoomed === region.id && <Lens region={region} current={current} previous={previous} />}
        </div>)}
      </div>
    </section>
    <details className={s.checkpoint}>
      <summary><Icon name="checkpoint" />检查点详情<Icon name="next" size={14} /></summary>
      <Facts fields={[
        ["学习阶段", current.pair + " 对 · 第 " + current.epoch + " 轮"],
        ["提交", time(current.at)], ["绘制", time(current.drawnAt)],
        ["最新画面", frames.at(-1)!.pair + " 对"],
        [data.candidate ? "未验收画面" : "已回收缺帧", data.missing.length ? data.missing.join("、") + " 对" : "无"],
      ]} />
      <p>检查点 SHA-256</p><code>{current.checkpoint}</code>
      <p>固定输入 SHA-256</p><code>{current.inputSha256}</code>
      <p>{fixedMap} · 固定训练样本，时间均为北京时间。仅供过程诊断，不能证明泛化能力或替代正式审核。</p>
    </details>
  </>
}
export function Inspector(props: Props) {
  const [tab, select] = useState("画面详情")
  const { diagnostic, training: t } = props.data
  const latestDraw = props.data.frames.reduce<string | null>((last, frame) =>
    !last || Date.parse(frame.drawnAt) > Date.parse(last) ? frame.drawnAt : last, null)
  return <aside className={s.inspector} aria-label="观察参数">
    <div className={s.tabs} role="group" aria-label="属性面板">
      {["画面详情", "训练曲线", "系统资源"].map(label =>
        <button key={label} type="button" aria-pressed={tab === label} onClick={() => select(label)}>{label}</button>)}
    </div>
    <div className={s.scroll} key={tab}>
      <Progress {...props} />
      <section className={s.section}>
        {props.data.candidate && <Link prefetch={false} href="/ai-console/training/painting?candidate=v30">查看 V30 历史画面 ↗</Link>}
        {props.data.candidate !== "v31" && <p><Link prefetch={false} href="/ai-console/training/painting?candidate=v31">查看 V31 联合训练 ↗</Link></p>}
        {!props.data.inheritance && <p><Link prefetch={false} href="/ai-console/training/painting?candidate=v32">V32 继承初态与监督覆盖 ↗</Link></p>}
        <Inherited data={props.data} />
        <Joint data={props.data} index={props.index} />
      </section>
      {tab === "画面详情" ? <Analysis {...props} /> : tab === "训练曲线"
        ? <section className={s.section}>
          <Curve rows={t?.losses ?? []} field="g" />
          <Curve rows={t?.losses ?? []} field="d" />
          <p>横轴为真实更新对数，两图纵轴独立。缺失区间不连线。悬停查看单点数值。</p>
        </section> : <Resources t={t} />}
      <details className={s.diagnostic} data-status={props.disconnected ? "stale" : diagnostic.status}>
        <summary title={diagnostic.detail}><span>CPU 独立绘制</span><span>{props.disconnected ? "连接中断" : diagnostic.detail}</span></summary>
        <Facts fields={[
          ["绘制心跳", time(diagnostic.at ?? null)],
          ["最近绘制", time(latestDraw)],
          ["下次资源检测", diagnostic.nextCheckUtc ? time(diagnostic.nextCheckUtc) : "未安排"],
        ]} />
        <p>以上均为北京时间。固定训练地图仅供画质诊断。</p>
        {Object.entries(props.data.reasons ?? {}).map(([pair, reason]) => <p key={pair}>{pair} 对 · {reason}</p>)}
      </details>
      <details className={s.checkpoint} open={tab === "训练曲线"}>
        <summary><Icon name="clock" />训练执行记录<Icon name="next" size={14} /></summary>
        <TrainingClock data={props.data} offline={props.disconnected}/>
        <Execution t={t} joint={props.data.joint} />
        <Link href="/ai-console/training/runs" prefetch={false}>查看训练记录 ↗</Link>
      </details>
    </div>
  </aside>
}

function Joint({data,index}:{data:Snapshot;index:number}) {
  const j=data.joint
  if (!j) return null
  const f=data.frames[index]
  const node=f?.pair || data.training?.committed || 0
  const gradients=data.training?.losses.filter(x=>x.pair<=node && x.pair>Math.max(0,node-24) && x.gradients?.length)
  return <>
    <Facts fields={[
      ["零更新样本", j.zero+" / 48"],
      ["工程 D / G", j.engineeringD+" / "+j.engineeringG],
      ["资格 D / G", j.qualD+" / "+j.qualG],
      ["正式未提交损耗 D / G", j.lossD+" / "+j.lossG],
      ["未知冻结 D / G", j.frozenD+" / "+j.frozenG],
      ["段内已更新对数", number(j.live)],
      ["GPU 剩余作业", number(j.remainingJobs)],
      ["保守可用 CPU", number(j.remainingCPU,0," 核秒")],
      ["已绑定共享容量", number(j.capacity / 2**20,0," MiB")],
    ]} />
    {data.candidate === "v32" && <>
      <Facts fields={[
        ["已绑定外窗", number(j.windowHours,0," 小时")],
        ["已绑定 CPU", number(j.coreSeconds,0," 核秒")],
      ]}/>
      {!!gradients?.length && <details>
        <summary>结构梯度 · 第 {gradients[0].pair} 至 {node} 对</summary>
        <p>每行依次为梯度范数、投影后内积、实际参数位移与梯度的内积。末项为负表示下降方向。</p>
        {gradients.map(x=><div key={x.pair}><b>第 {x.pair} 对</b>
          {x.gradients?.map((g,i)=><p key={i}>{g.slot} / {String(g.instance).padStart(3,"0")}　{[g.norm,g.projection,g.motion].map(v=>v.toExponential(3)).join(" · ")}</p>)}
        </div>)}
      </details>}
    </>}
    {f?.local && <details open>
      <summary>原生窗口 · 128 × 128</summary>
      <div className={s.grid}>{f.local.map(x=><a href={x.src} key={x.id} target="_blank" rel="noreferrer">
        <Photo src={x.src} label={names[x.id]+"原生窗口"} native={[128,128]} box={[0,0,128,128]} />
        {names[x.id]} {x.id}
      </a>)}</div>
      {f.local.map(x=><details key={x.id}><summary>{names[x.id]} {x.id} · 内部结构</summary>
        <Facts fields={[
          ["预测 / 目标幅度",number(x.structure?.rms,5)+" / "+number(x.structure?.targetRms,5)],
          ["差分相关性",number(x.structure?.correlation,5)],
          ["有符号差分误差",number(x.structure?.signedMae,5)],
          data.candidate === "v32" ? ["轮廓像素对",number(x.structure?.contour)] : ["边界误差",number(x.structure?.edgeMae,5)],
        ]} />
      </details>)}
      <Facts fields={[
        ["可信背景 MAE", number(f.terrain?.rgb,5)],
        data.candidate === "v32" ? ["核验地面 MAE", number(f.regions?.reviewedGround?.mae,5)] : ["未归属区 MAE", number(f.regions?.unassigned?.mae,5)],
        ["行相位残差 · 2 / 4 / 8", [2,4,8].map(k=>number(f.spatial?.["phase0/"+k],5)).join(" / ")],
      ]} />
    </details>}
  </>
}

function Inherited({data}:{data:Snapshot}) {
  const item=data.inheritance
  if (!item) return null
  const summary=item.summary
  return <>
    <h3>V32 · 第 0 对</h3>
    <a href={item.parent} target="_blank" rel="noreferrer">V31 第 {item.step} 对父态 ↗</a>
    <p>迁移前后 10 组输出完全相同。已验收画面 {data.frames.length} / 49。</p>
    {data.frames[0]?.local?.map(x=><p key={x.id}><a href={x.src} target="_blank" rel="noreferrer">{names[x.id]} {x.id} · 原生窗口 ↗</a>　MAE {number(x.error,5)}</p>)}
    {summary && <>
      <p>G 继承 {summary.migration.G.join(" / ")}，D 继承 {summary.migration.D.join(" / ")} 个参数。</p>
      <h3>正式监督</h3>
      <p>{summary.counts.extra.length === 6 ? "依次为计划、合格、已提交损失、产生结构梯度、保留梯度、下降方向的窗口数。" : "依次为计划、合格、已提交损失、产生结构梯度、保留梯度的窗口数。"}</p>
      <Facts fields={Object.entries(summary.counts).map(([k,v])=>[k,v.join(" / ")])} />
      {!!summary.missing.length && <p>缺少可信岩石内域的地图为 {summary.missing.join("、")}。</p>}
      <details><summary>48 图逐类覆盖</summary>
        <p>各类显示有效标注数和计划窗口数。</p>
        {Object.entries(summary.maps).map(([k,v])=><p key={k}>{k}　{v}</p>)}
      </details>
      <h3>工程校准</h3>
      {summary.calibration.map(line=><p key={line}>{line}</p>)}
      <p>工程核验时的资源记录　{summary.resources}</p>
    </>}
  </>
}
