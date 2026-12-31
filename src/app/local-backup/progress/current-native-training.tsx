import Link from 'next/link'
import type {NativeStage0Progress,NativeStage0HistoricalStop,NativeStage1Parent} from './progress-types'
import styles from './current-delivery.module.css'

const labels:Record<string,string>={not_started:'尚未启动',initialization_incomplete:'初始化未完成',active:'运行中',stopping:'正在停止',recovering:'工程恢复中',
 stopped:'已停止',host_not_running:'服务进程已退出',failed_closed:'已因错误停止',dispatch_reserved:'接续已登记',waiting_resources:'接续等待资源',host_exit_unconfirmed:'接续进程退出状态待确认',
 training_completed_fixed_review_passed:'训练已完成，固定审核通过',training_completed_fixed_review_failed:'训练已完成，固定审核未通过'}
const phases:Record<string,string>={training_guard:'训练计算与资源检查',before_pair:'开始一对模型更新',after_pair:'完成一对模型更新',
 validation:'固定开发图观察',checkpoint:'保存恢复文件'}
const admissionNames:Record<string,string>={cpu:'48 张训练图读取','gpu-first24':'前 24 张梯度','gpu-last24':'后 24 张梯度',pair:'单次更新验证',restore:'独立进程恢复'}
const admissionState={completed:'通过',reserved:'已登记，尚无结果',failed_closed:'未通过'}
const dateText=(v:string)=>new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
const duration=(s:number)=>[Math.floor(s/3600),Math.floor(s/60)%60,Math.floor(s)%60].map(n=>String(n).padStart(2,'0')).join(':')

function HistoricalStop({data}:{data:NativeStage0HistoricalStop|undefined}){
 if(!data)return null
 return <aside aria-label="训练历史记录"><h5>首次停机记录（历史）</h5>
  {data.status==='verified'?<>
   <p>北京时间 {dateText(data.endedAt)}，原始停机记录记载已封存 {data.recordedPairs} 对更新、{data.recordedSegments} 段。</p>
   <p>仅为首次停机记录，不代表最新接续进度或可恢复资格。</p>
   <p>停止原因：{data.reason==='host or disk below floor'?'内存或磁盘低于原资源门槛':data.reason}。</p>
   <details><summary>历史记录来源</summary><p>运行编号 {data.runId}</p>
    <p>开始 {dateText(data.startedAt)}　停止 {dateText(data.endedAt)}</p>
    <p>原始记录 SHA-256：{data.terminalSha256}</p>
    <p>记录核验于北京时间 {dateText(data.verifiedAtUtc)}；未重新校验恢复文件。</p>
   </details>
   {data.continuation&&<><h5>接续终态（历史）</h5>{data.continuation.status==='verified'?<>
    <p>北京时间 {dateText(data.continuation.endedAt)}，接续记录记载已完成 {data.continuation.recordedPairs} 对更新、{data.continuation.recordedSegments} 段；训练完成，固定审核未通过。</p>
    <p>这是已结束运行的历史终态，不代表模型能力通过或当前正在训练。</p>
   </>:<p>{data.continuation.message}</p>}</>}
  </>:<p>{data.message}</p>}
 </aside>
}

function Stage1Handoff({parent}:{parent?:NativeStage1Parent}){
 let message='无法核验当前的交接记录。'
 if(!parent)message='这份进度记录未提供交接信息，无法确认可继承的模型权重。'
 else if(parent.status==='awaiting_terminal')message='等待 256 阶段产生最终训练记录，再核对可继承的模型权重。'
 else if(parent.status==='evidence_unavailable')message='交接记录缺失或不一致，暂时无法确认可继承的模型权重。'
 else if((parent.status==='blocked'||parent.status==='parent_evidence_complete')&&/^[0-9a-f]{64}$/.test(parent.sourceRelease?.sha256)){
  const reload=parent.finalReload==='recorded'?'独立进程已重新载入并核对末轮权重':'缺少独立进程重新载入末轮权重的记录'
  const review={missing:'缺少第 24 轮固定审核结果',stage0_quality_passed:'第 24 轮固定审核通过',stage0_quality_rejected:'第 24 轮固定审核未通过'}[parent.fixedReview]
  const outcome=parent.status==='blocked'?'当前没有可供 512 阶段继承的父权重。':'256 阶段的父权重证据已齐备。'
  return <><p><strong>512 阶段交接</strong>　{outcome}{reload}，{review}。</p>
   <p>本批训练数据摘要 <code>{parent.sourceRelease.sha256.slice(0,12)}</code>。工单 237 已验证旧数据可读。启动 512 训练还须核对同一来源的父权重和本阶段运行资格。</p></>
 }
 return <p><strong>512 阶段交接</strong>　{message}</p>
}

export function CurrentNativeTraining({data}:{data:NativeStage0Progress|null|undefined}){
 if(!data)return null
 if(data.kind!=='verified')return <section className={styles.training} aria-label="本地地图模型训练"><h4>原生 256 地图模型训练</h4><p role="status">{data.message}</p><HistoricalStop data={data.historicalStop}/></section>
 const batch=data.reviewBatch?.runId===data.runId?data.reviewBatch:null
 const historical=data.runId==='stage0-native-256-formal-229'
 return <section className={styles.training} aria-label="本地地图模型训练">
  <header><div><small>Painter · Stage0 · 256 × 192</small><h4>原生地图模型训练</h4></div><strong>{labels[data.status]??data.status}</strong></header>
  {data.qualification&&<p>{data.qualification.summary}</p>}
  {data.admission&&<section aria-label="当前批次准入检查">
   <h5>{batch?.label??'地图模型'} · 准入检查</h5>
   <div className={styles.trainingFacts}>{data.admission.map(step=><span key={step.name}>
    {admissionNames[step.name]} <b>{step.status===null?'未登记':admissionState[step.status]}</b>
   </span>)}</div>
   <p>下方进度只统计本批次正式封存的更新。准入验证和历史批次单独记录。</p>
  </section>}
  <div className={styles.trainingCount}><b>{data.percentage.toFixed(1)}%</b><span>本轮已封存 {data.committed} / 1152 对更新</span></div>
  <progress aria-label="本轮已封存训练更新" value={data.committed} max={1152}/>
  <p>每对含 1 次判别器更新和 1 次生成器更新。每完成一段并验证恢复文件后计入进度。</p>
  <div className={styles.trainingFacts}><span>已封存段 <b>{data.segments} / 48</b></span>
   <span>当前训练轮 <b>{data.epoch===null?'—':data.epoch+' / 24'}</b></span>
   <span>当前段 <b>{data.currentSegment??'—'}</b></span><span>运行耗时 <b>{data.elapsedSeconds===null?'—':duration(data.elapsedSeconds)}</b></span>
  </div>
  {data.heartbeatAt&&<p><strong>最近一次未封存读数</strong>　判别器 D {data.pendingD} 次，生成器 G {data.pendingG} 次。采样于北京时间 {dateText(data.heartbeatAt)}。</p>}
  {data.reason&&<p><strong>运行结果</strong>　{data.reason}</p>}
  {data.nextCheckUtc&&<p>下次资源检测为北京时间 {dateText(data.nextCheckUtc)}。{data.shortfallBytes!=null&&'内存缺口 '+Math.ceil(data.shortfallBytes/2**20)+' MiB。'}</p>}
  {data.previousStop&&<p>首次执行在北京时间 {dateText(data.previousStop.endedAt)} 保护停机，封存 {data.previousStop.committed} 对更新。本次接续沿用原断点和截止时间。</p>}
  {data.waitingResource&&<p>{data.admission&&<strong>当前资源低于启动要求。 </strong>}北京时间 {dateText(data.waitingResource.at)}，可用内存 {(data.waitingResource.ram/2**30).toFixed(2)} GiB，下限 {data.waitingResource.minRam/2**30} GiB。可用磁盘 {(data.waitingResource.disk/2**30).toFixed(2)} GiB，下限 {data.waitingResource.minDisk/2**30} GiB。</p>}
  {data.reviews.map(v=><p key={v.epoch}>第 {v.epoch} 轮{v.epoch===12?'固定观察':'固定审核'}已保存 {v.rows} 张图，{v.reviewAvailable&&(batch||historical)?<Link href={'/local-backup/work/native-stage0-review?epoch='+v.epoch+(batch?'&batch='+encodeURIComponent(batch.key):'')}>查看验证原图、预测和逐图指标</Link>:'目前无法读取审核记录'}。</p>)}
  <Stage1Handoff parent={data.stage1Parent}/>
  <p><small>本地服务读数 · 北京时间 {dateText(data.sourceTime)}</small></p>
  <details><summary>运行时点与本地进程</summary>
   <p>运行编号 {data.runId}</p>
   <p>开始 {data.startedAt?dateText(data.startedAt):'尚无开始记录'}　结束 {data.endedAt?dateText(data.endedAt):'尚无结束记录'}</p>
   <p>后台服务 PID {data.hostPid??'—'}{data.hostAlive===null?'':data.hostAlive?'（在运行）':'（已退出）'}　
    工作进程 PID {data.workerPid??'—'}{data.workerPid?(data.workerOwned?'（受管）':'（最近记录）'):''}</p>
   {data.workerPhase&&<p>工作阶段 {phases[data.workerPhase]??data.workerPhase}</p>}
  </details>
  <HistoricalStop data={data.historicalStop}/>
  <nav aria-label="地图模型相关工作记录">{data.links.map(link=><Link key={link.href} href={link.href}>{link.label} ↗</Link>)}</nav>
 </section>
}
