'use client'

import {useEffect,useRef,useState} from 'react'
import Link from 'next/link'
import type {StateView} from '@/server/local-backup/natural-world-state'
import {StateMap} from './state-map'
import {roadChanges} from './state-geometry.mjs'
import css from './state.module.css'

type Entry=StateView['events'][number]
type Point={x:number;y:number}
const metrics=[
  ['temperature','气温','°C',2],['humidity','湿度','%',2],['rain','降水','mm',4],['wind','风速','m/s',2]
] as const
type Metric=typeof metrics[number]
const difference=(v:number,p:number)=>(v>0?'+':'')+(v!==0&&Number(v.toFixed(p))===0?v.toPrecision(2):v.toFixed(p))
const title=(e:Entry)=>e.kind==='evolution'?'天气推进':e.road?'道路维护':e.weatherFields?'天气初始化':'存档维护'
const utc8=(s:string)=>new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'Asia/Shanghai'}).format(new Date(s))

function Weather({entries,selected,onSelect}:{entries:Entry[];selected:Entry;onSelect:(n:number)=>void}){
  const [metric,setMetric]=useState<Metric>(metrics[0])
  const current=entries[0].weather
  if(!current)return <section className={css.panel}>当前存档没有通过字段校验的天气数据。</section>
  const [id,label,unit,n]=metric
  const days=entries.filter(e=>e.weather?.dayUtc&&(e.kind==='evolution'||e.weatherFields>0)).reverse()
  const values=days.map(e=>e.weather![id])
  const low=Math.min(...values),high=Math.max(...values)
  const dots=values.map((v,i)=>({x:8+i*304/Math.max(1,values.length-1),y:72-60*(v-low)/(high-low||1)}))
  const path=dots.map(p=>p.x+','+p.y).join(' ')
  const chosen=days.findIndex(e=>e.weather!.dayUtc===selected.weather?.dayUtc)
  return <section className={css.panel} aria-label="天气记录">
    <div className={css.row}><h3>{current.sourceLabel??'当前天气'}</h3><span>{current.dayUtc??'日期未核实'} UTC</span></div>
    <div className={css.metrics}>{metrics.map(([k,l,u,p],index)=>{
      const delta=selected.weather?current[k]-selected.weather[k]:null
      return <button key={k} aria-pressed={id===k} onClick={()=>setMetric(metrics[index])} title={current.labels[k]}>
        <span>{l}</span><strong>{current[k].toFixed(p)} <small>{k==='rain'?current.labels.rainUnit:u}</small></strong>
        <span>{delta===null?'无可比值':difference(delta,p)+(k==='humidity'?' 个百分点':' '+u)}</span>
      </button>
    })}</div>
    <p className={css.note}>下行是当前值减去所选事件 #{selected.cursor} 的值。温湿度与风速取离地 2 米数据。</p>
    {days.length>0&&<>
      <div className={css.row}><b>{label} · {days.length} 条日值</b><span>{low.toFixed(n)} – {high.toFixed(n)} {unit}</span></div>
      <svg className={css.line} viewBox="0 0 320 84" aria-label={'已保存的'+label+'历史，点选日期比较'}>
        <defs><linearGradient id="trend" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#198868" stopOpacity=".23"/><stop offset="1" stopColor="#198868" stopOpacity=".01"/></linearGradient></defs>
        {[12,42,72].map(y=><path key={y} d={'M8 '+y+'h304'} stroke="#575967" strokeDasharray="3 3"/>)}
        <polygon points={'8,78 '+path+' '+dots.at(-1)!.x+',78'} fill="url(#trend)"/>
        <polyline points={path} stroke="#56d3a5" strokeWidth="2.2" strokeLinejoin="round" fill="none"/>
        {dots.map((pt,i)=><g key={days[i].cursor} onClick={()=>onSelect(days[i].cursor)}>
          {i===chosen&&<path d={'M'+pt.x+' 6V78'} stroke="#bd5a2c" strokeDasharray="3 2"/>}
          <circle cx={pt.x} cy={pt.y} r={i===chosen?5:2} fill={i===chosen?'#f0b570':'#56d3a5'} stroke="#fff" strokeWidth="1"/>
          <rect x={pt.x-5} width={10} height={82} fill="transparent"><title>{days[i].weather?.dayUtc} · {values[i].toFixed(n)} {unit}</title></rect>
        </g>)}
      </svg>
      <div className={css.row}><span>{days[0].weather?.dayUtc}</span><span>{days.at(-1)?.weather?.dayUtc}</span></div>
      <div className={css.selected}>{chosen<0?'所选事件无可比天气':days[chosen].weather!.dayUtc+' · '+label+' '+values[chosen].toFixed(n)+' '+unit}</div>
    </>}
    {current.referenceDaylightHours!==null&&<p className={css.note}>参考日长 {current.referenceDaylightHours.toFixed(2)} 小时，按区域纬度和天气日计算。</p>}
  </section>
}

function Status({data}:{data:StateView}){
  const {service:s,events:[head]}=data
  const q=s.rejected
  return <section className={css.panel} aria-label="天气服务状态">
    <div className={css.row}><h3>服务与恢复</h3><span>截至 {utc8(data.checkedAt)} 北京时间</span></div>
    <dl className={css.status}>
      <dt>运行</dt><dd>{s.status==='exhausted'?'已达核定时域':s.status==='stopped'?'已停服':'缺少可核实的服务状态'}</dd>
      {s.starts!==null&&<><dt>结算</dt><dd>{s.priorDays} 天既有记录 + {s.starts} 天 · {s.batches} 批<br/>余 {s.remaining} 次 · 服务退出码 {s.exitCode}</dd></>}
      <dt>接续</dt><dd>{s.saved?'存档输入已核实。':''}{s.successorBlocked?'第 '+(head.tick+1)+' 天尚无合格后继。':'后继状态未核实。'}</dd>
    </dl>
    {q&&<details className={css.notice}><summary>后继 v6 历史资格未通过</summary>
      <p>{q.date} · 独立首日 {q.days} 个样本，归一化 MAE 为 {q.candidate.toFixed(6)}，高于父模型 {q.parent.toFixed(6)} 与持续性基线 {q.persistence.toFixed(6)}。这次资格验证未推进存档。</p>
    </details>}
  </section>
}

function Observer({data}:{data:StateView}){
  const {events,maps}=data,head=events[0]
  const [cursor,setCursor]=useState(events.find(e=>e.tick<head.tick)?.cursor??head.cursor)
  const selected=events.find(e=>e.cursor===cursor)??head
  const eventStrip=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const row=eventStrip.current,item=row?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
    if(row&&item)row.scrollLeft=item.offsetLeft-(row.clientWidth-item.clientWidth)/2
  },[selected.cursor])
  const index=events.indexOf(selected)
  const now=maps[head.geometryIndex],then=maps[selected.geometryIndex]
  const changed=roadChanges(now,then) as {from:Point;to:Point;index:number}[]|null
  const sameObjects=JSON.stringify(now.objects)===JSON.stringify(then.objects)
  return <>
    <div className={css.head}>
      <div><span>存档时间 · UTC</span><strong>{head.date}</strong></div>
      <div><span>逻辑日</span><strong>{head.tick}</strong></div>
      <div><span>状态版本</span><strong>{head.stateVersion}</strong></div>
      <div><span>最近提交</span><strong>#{head.cursor} {title(head)}</strong></div>
      <div><span>天气服务</span><strong>{data.service.status==='exhausted'?'正常结束':data.service.status==='stopped'?'已停服':'未核实'}</strong></div>
    </div>
    <div className={css.board}>
      <StateMap now={now} then={then}/>
      <div className={css.aside}>
        <Weather entries={events} selected={selected} onSelect={setCursor}/>
        <Status data={data}/>
      </div>
    </div>
    <section id="events" className={css.panel} aria-label="事件与当前差异">
      <div className={css.row}><h3>事件与当前差异</h3><span>按提交顺序 · 最近 {events.length} 条</span></div>
      <div className={css.timeline} ref={eventStrip} aria-label="按事件时间从早到晚排列">
        {events.slice().reverse().map(event=><button key={event.cursor} aria-pressed={event.cursor===selected.cursor}
          title={event.date+' · 版本 '+event.stateVersion} onClick={()=>setCursor(event.cursor)}>
          <span>第 {event.tick} 日 · #{event.cursor}</span>
          <strong>{title(event)}</strong>
          <small>{event.changes} 项变更{event.road>0?' · 含道路':''}</small>
        </button>)}
      </div>
      <div className={css.compare}>
        <select aria-label="选择历史事件" value={selected.cursor} onChange={e=>setCursor(Number(e.target.value))}>
          {events.map(e=><option key={e.cursor} value={e.cursor}>#{e.cursor} · {e.date} · {title(e)}</option>)}
        </select>
        <span>对比当前 #{head.cursor}</span>
        <button onClick={()=>setCursor(events.at(-1)!.cursor)}>最早可见</button>
        <button disabled={!events[index+1]} onClick={()=>setCursor(events[index+1].cursor)}>上次提交</button>
        <button disabled={!events[index-1]} onClick={()=>setCursor(events[index-1].cursor)}>下次提交</button>
        <button onClick={()=>setCursor(head.cursor)}>最近提交</button>
      </div>
      <div className={css.readout} aria-live="polite">
        <div><b>所选提交 #{selected.cursor}</b><p>逻辑日 {selected.tick} · 版本 {selected.stateVersion} · {selected.changes} 项变更</p>
          <p>天气字段 {selected.weatherFields} · 道路坐标 {selected.road} · 通行坐标 {selected.walkable}</p>
        </div>
        <div><b>到当前经过 {head.tick-selected.tick} 天、{head.cursor-selected.cursor} 次提交</b>
          <p>{sameObjects?now.objects.length+' 个对象的位置、占地和阻挡属性不变':'对象记录有变化'} · {changed===null?'道路结构有变化':changed.length+' 个道路顶点变化'}</p>
          {changed?.slice(0,4).map(({from,to,index})=><p key={index}>顶点 {index} · ({from.x}, {from.y}) → ({to.x}, {to.y})</p>)}
        </div>
      </div>
      <p className={css.note}>地图始终显示当前存档。道路顶点变化以虚线圆标示原位置、实心点标示新位置。天气按已结束的逻辑日归档，维护不推进天气日。</p>
    </section>
    <footer>WorldFacts · {data.worldId} · 只读 · 已核对提交收据和当前存档</footer>
  </>
}

export function NaturalWorldObserver(){
  const [data,setData]=useState<StateView|null>(null)
  const [reload,refresh]=useState(0)
  const [phase,setPhase]=useState<'pending'|'failed'|'ready'>('pending')
  useEffect(()=>{
    const controller=new AbortController()
    async function read(){
      try{
        const response=await fetch('/api/local-backup/natural-map-review?view=state',{cache:'no-store',signal:controller.signal})
        const result=await response.json()
        if(!response.ok||!result.ok||result.data?.scope!=='development_map')throw Error()
        if(!controller.signal.aborted){setData(result.data);setPhase('ready')}
      }catch{
        if(!controller.signal.aborted)setPhase('failed')
      }
    }
    void read()
    return ()=>controller.abort()
  },[reload])
  return <article className={css.wrap}>
    <div className={css.intro}>
      <div>
        <span className={css.tag}>开发视图 · 只读</span>
        <h1>首区世界观测</h1>
        <p>按存档几何绘制的状态图，图标仅标识对象。此处不展示 AI 正式画面。</p>
      </div>
      <nav>
        <a href="#events">事件时间线 ↓</a>
        <Link href="/local-backup/work/natural-map">查看画面候选 ↗</Link>
        <button disabled={phase==='pending'} onClick={()=>{setPhase('pending');refresh(n=>n+1)}}>{phase==='pending'?'核对中…':'刷新存档'}</button>
      </nav>
    </div>
    {phase==='pending'&&<p role="status">{data?'正在刷新，下方暂为上次核实的快照。':'正在读取首区存档、提交事件与天气服务记录…'}</p>}
    {phase==='failed'&&<p role="alert">本次未能核实当前存档。请检查本机访问权限及提交记录后刷新。{data?'下方仅为上次核实的快照。':''}</p>}
    {data&&<Observer key={data.events[0].cursor} data={data}/>}
  </article>
}
