'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useAiConsoleLiveObservability } from './ai-console-live-observability'
import { type Frame, number, time, statusLabels } from './ai-console-painting-data'
import { Icon } from './admin-icons'
import { Alerts } from './admin-dialog'
import { home, painting, world } from './admin-navigation'
import { useObservation } from './admin-observation'
import { usePanel } from './admin-shell'
import { useLayout, pinEntries } from './admin-preferences'
import concept from './world-concept.webp'
import s from './page.module.css'

function World(){
  const {state,issue}=useObservation()
  const point=state?.events[0]
  const weather=point?.weather
  const service=state?.service
  const label=state?.worldId.replace(/^mvp-natural-world-/,'自然世界 ')
  return <section className={s.world} aria-label="当前世界">
    <Image unoptimized priority className={s.art} alt="" src={concept} fill/>
    <div className={s.scene}>
      <h2><Icon name="world" size={18}/>{label??'自然世界'}<span>·　首区观测{point?'　'+point.date:''}</span></h2>
      {point?<><div className={s.day}>第 <strong>{point.tick}</strong> 日
        <span title={point.date+' · 逻辑日期'}>{service?.successorBlocked?'接续受阻':service?.status==='exhausted'?'本段已结束':service?.status==='stopped'?'已停止':'状态待核实'}</span></div>
        <div className={s.weather}><span title="日均气温"><Icon name="heat"/>{number(weather?.temperature,2)} °C</span>·
          <span title="日均相对湿度"><Icon name="rain"/>{number(weather?.humidity,2)}%</span>·
          <span title="日降雨量"><Icon name="cloud"/>{number(weather?.rain,3)} mm</span></div>
        <div className={s.counts}>地图对象 <b>{state?.maps[point.geometryIndex]?.objects.length}</b><i/>历史事件 <b>{point.cursor}</b></div>
      </>:<p role="status">{issue??'核验已提交的世界状态…'}</p>}
      <Link prefetch={false} href={world}>查看世界状态 <Icon name="external" size={14}/></Link>
    </div>
    <small className={s.legend}><Icon name="painting" size={14}/>世界概念图</small>
  </section>
}

function Training(){
  const {paintingData,disconnected}=useObservation()
  const t=disconnected?undefined:paintingData?.training
  const active=t?.status==='active',pairs=t?.committed
  const status=disconnected?'遥测断开':t?(statusLabels[t.status]??t.status):'核对中'
  return <section className={s.train}>
    <header><h2><Icon name="training" size={22}/>AI Painter</h2><span data-active={active} data-alert={t?.status.includes('fail')||disconnected} className={s.badge}>{active?'正式训练中':status}</span></header>
    <div className={s.line}>{paintingData?.candidate?.toUpperCase() ?? 'V32'}　·　Stage 0　·　256 × 192</div>
    <div className={s.progress} title="正式训练已提交的 D/G 更新对数"><strong>{pairs??'—'}</strong> / 1,152 对 <span>{pairs==null?'—':(pairs/1152*100).toFixed(1)+'%'}</span></div>
    <div className={s.meter} aria-label="每格 24 对，按已提交进度填充">{Array.from({length:48},(_,i)=><i key={i} data-filled={pairs!=null&&(i+1)*24<=pairs}/>)}</div>
    <div className={s.checkpoint}><span>第 {t?.epoch??'—'} / 24 轮</span>
      <span>{pairs!=null&&pairs>=1152?'最终检查点':pairs!=null&&active?'下个检查点 · '+(t?.nextCommit??(Math.floor(pairs/24)+1)*24)+' 对':'已提交 · '+(pairs??'—')+' 对'}</span>
    </div>
    <div className={s.eta}><span>D {t?.D??'—'}　G {t?.G??'—'}</span><span title={t?.at?time(t.at):undefined}>{active?'预计完成 '+(t.eta?time(t.eta).slice(5,16):'暂不可估计'):t?.at?'记录于 '+time(t.at).slice(5,16):'等待状态'}</span></div>
    <footer><Link href={home+'/training'} prefetch={false}>训练详情 <Icon name="next" size={13}/></Link>
      <Link prefetch={false} className={s.primary} href={painting}><Icon name="bars"/>观察绘画过程</Link></footer>
  </section>
}

function Wipe({frame}:{frame:Frame}){
  const [split,setSplit]=useState(58)
  const [failed,setFailed]=useState<number>()
  if(failed===frame.pair)return <div className={s.empty}>图像暂不可读</div>
  return <div className={s.wipe}>
    <Image unoptimized fill priority src={frame.prediction} alt="模型预测" onError={()=>setFailed(frame.pair)}/>
    <Image unoptimized fill priority src={frame.target} alt="原始目标" onError={()=>setFailed(frame.pair)} style={{clipPath:'inset(0 '+(100-split)+'% 0 0)'}}/>
    <small>原始目标</small><small>模型预测</small>
    <span style={{left:split+'%'}}><b>‹ ›</b></span>
    <input aria-label="拖动比较原图与预测" type="range" min="0" max="100" value={split} onChange={e=>setSplit(e.target.valueAsNumber)}/>
  </div>
}

function Progress(){
  const {paintingData,disconnected}=useObservation()
  const frames=paintingData?.frames??[],latest=frames.at(-1),prev=frames.at(-2)
  const change=prev&&latest?latest.mae-prev.mae:undefined
  const sample=frames.filter((_,i)=>i===0||i>=frames.length-2)
  const max=Math.max(...sample.map(f=>f.mae),Number.EPSILON)
  return <section className={s.paint}>
    <header><h2>绘画进展</h2>{latest&&<small>地图 164 · 第 {latest.pair} 对{disconnected?' · 已断开':''}</small>}
      <Link prefetch={false} href={painting+'?mode=slide'}>打开对比 <Icon name="external" size={14}/></Link></header>
    {latest?<div className={s.comparison}>
      <Wipe frame={latest}/>
      <div className={s.analysis}>
        <span title="整图三个颜色通道上，预测值与目标值的平均绝对差，越低越好。仅为训练样本误差。">整图误差 · RGB MAE <Icon name="info" size={14}/></span>
        <div className={s.delta}><strong>{latest.mae.toFixed(5)}</strong>
          {change!=null&&<em data-worse={change>0}>{change===0?'→':change>0?'↗':'↘'} {Math.abs(change).toFixed(5)} <small>较上一帧</small></em>}</div>
        <div className={s.bars}>{sample.map(frame=><Link key={frame.pair} href={painting+'?pair='+frame.pair} prefetch={false} title={'查看第 '+frame.pair+' 对'}>
          <span>{frame.pair} 对</span><i><b style={{width:frame.mae/max*100+'%'}}/></i><span>{frame.mae.toFixed(5)}</span>
        </Link>)}</div>
        <small>{disconnected?'上次读取的画面':paintingData?.diagnostic.detail}　·　{frames.length} 帧可用</small>
      </div>
    </div>:<div className={s.empty} role="status">{disconnected?'绘制状态连接中断':paintingData?.diagnostic.detail??'正在读取真实画面…'}</div>}
  </section>
}

function Pinned(){
  const {pins}=useLayout(),open=usePanel()
  return <section className={s.pins}>
    <header><h2>常用入口</h2><button onClick={()=>open('pins')}><Icon name="edit" size={15}/>编辑</button></header>
    <div>{pinEntries(pins).map(item=><Link prefetch={false} key={item.href} href={item.href}><Icon name={item.icon} size={20}/>{item.title}</Link>)}
      {!pins.length&&<button onClick={()=>open('pins')}>＋ 添加常用入口</button>}</div>
  </section>
}

function Resources(){
  const {snapshot,connection}=useAiConsoleLiveObservability()
  const {gpu,paintingData,disconnected}=useObservation()
  const data=connection==='connected'?snapshot?.resources:null
  const diagnostic=disconnected?undefined:paintingData?.diagnostic
  const fields=[
    ['GPU',number(data?.gpuUtilization,0,'%')],['显存',number(data?.vramUtilization,0,'%')],
    ['CPU',number(data?.cpuUtilization,0,'%')],['内存',number(data?.memoryUtilization,0,'%')],
    ['磁盘',number(data?.diskUtilization,0,'%')],['温度',number(data?.gpuTemperatureCelsius,0,'°C')]
  ]
  return <section className={s.resources}>
    <header><h2>资源与服务</h2><Link href={home+'/system/resources'} prefetch={false}>查看监控 <Icon name="next" size={13}/></Link></header>
    <div className={s.gpu}><Icon name="gpu" size={18}/>{gpu??'设备待核实'}<span>{data?.gpuMemoryTotalBytes?(data.gpuMemoryTotalBytes/2**30).toFixed(1)+' GiB':'—'}</span></div>
    <div className={s.fields}>{fields.map(([k,v])=><span key={k}>{k}<b>{v}</b></span>)}</div>
    <div className={s.services}>
      <span data-online={!disconnected&&paintingData?.training?.status==='active'}>训练服务</span>
      <span data-online={diagnostic&&['drawing','watching','deferred'].includes(diagnostic.status)} title={diagnostic?.detail}>CPU 绘制</span>
      <span data-online={connection==='connected'}>观测服务</span>
    </div>
  </section>
}

export function AdminOverview(){
  const {alerts}=useObservation()
  const [date,setDate]=useState('')
  useEffect(()=>{
    const clock=()=>setDate(new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'full'}).format(new Date()))
    clock()
    const id=setInterval(clock,60000)
    return ()=>clearInterval(id)
  },[])
  return <main className={s.page}>
    <div className={s.title}><h1>项目总览</h1><code>WORLD-BASELINE-001</code><time><Icon name="calendar" size={16}/>{date}</time></div>
    <div className={s.grid}>
      <World/><Training/><Progress/>
      <section className={s.pending}>
        <header><h2>待处理</h2><small>{alerts.length}</small><Link prefetch={false} href={home+'/tasks'}>任务中心 <Icon name="next" size={14}/></Link></header>
        <Alerts/>
      </section>
      <Pinned/><Resources/>
    </div>
  </main>
}
