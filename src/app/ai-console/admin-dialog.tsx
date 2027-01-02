'use client'

import Link from 'next/link'
import {useEffect,useState,useRef} from 'react'
import {useAiConsoleCurrentExecution} from './ai-console-current-execution-store'
import type {WorkPage} from '../local-backup/work/work-types'
import {workDetailUrl} from '../local-backup/work/work-url'
import {today} from '../local-backup/local-backup-shared'
import {directory,entry,home,type Entry} from './admin-navigation'
import {useLayout,movePin,togglePin,pinEntries} from './admin-preferences'
import {useObservation} from './admin-observation'
import {Icon} from './admin-icons'
import {useAiConsoleLiveObservability} from './ai-console-live-observability'
import {number,statusLabels,time} from './ai-console-painting-data'
import s from './admin-shell.module.css'

export type Panel='search'|'pins'|'alerts'|'recent'|'outline'|'monitor'

export function Alerts({close,limit}:{close?:()=>void;limit?:number}){
  const {alerts,updating}=useObservation()
  return <div className={s.alerts}>
    {!alerts.length&&<p role="status">{updating?'正在核对当前状态…':'当前已核实的项目没有待处理异常'}</p>}
    {alerts.slice(0,limit).map(a=><Link key={a.title} prefetch={false} onClick={close} href={a.href}>
      <i><Icon name={a.icon} size={20}/></i>
      <span><strong>{a.title}</strong><small>{a.hint}</small><em>查看{a.icon==='cloud'?'世界状态':a.icon==='system'?'资源监测':'详情'} <Icon name="arrow" size={13}/></em></span>
    </Link>)}
  </div>
}

function Monitor({close}:{close:()=>void}){
  const {snapshot,connection}=useAiConsoleLiveObservability()
  const {paintingData,disconnected,gpu}=useObservation()
  const t=disconnected?null:paintingData?.training
  const r=connection==='connected'?snapshot?.resources:undefined
  const bytes=(n:number|null|undefined)=>n==null?'—':number(n/2**30,1,' GiB')
  const rows=[
    ['当前采样',r&&snapshot?time(snapshot.sampleCompletedAtUtc):'无法核实'],
    ['原生训练 '+(paintingData?.candidate?.toUpperCase()??'V32'),t?(statusLabels[t.status]??t.status)+' · 已提交 '+number(t.committed)+' 对':'无法核实'],
    ['CPU',number(r?.cpuUtilization,1,'%')],['主机内存',bytes(r?.memoryUsedBytes)+' / '+bytes(r?.memoryTotalBytes)],
    [gpu??'GPU',number(r?.gpuUtilization,1,'%')],['显存',bytes(r?.gpuMemoryUsedBytes)+' / '+bytes(r?.gpuMemoryTotalBytes)],
    ['温度 · 功耗',number(r?.gpuTemperatureCelsius,1,' °C')+' · '+number(r?.gpuPowerDrawWatts,1,' W')],
    ['磁盘可用',bytes(r?.diskFreeBytes)],['CPU 绘制',disconnected?'断开':paintingData?.diagnostic.detail??'待核实']
  ]
  return <><dl className={s.readings}>{rows.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    <div className={s.results}>{[['资源趋势','system/resources'],['服务列表','system/services'],['训练详情','training']].map(([name,path])=>
      <div key={path}><Link prefetch={false} href={home+'/'+path} data-open onClick={close}>{name}<Icon name="next" size={13}/></Link></div>)}</div>
  </>
}

function Finder({panel,close}:{panel:Panel;close:()=>void}){
  const {pins,recent}=useLayout()
  const [query,setQuery]=useState('')
  const [day,setDay]=useState(today)
  const [remote,setRemote]=useState<{day:string;items:Entry[];failed?:boolean}>()
  const [index,setIndex]=useState(0)
  const [outline]=useState(()=>Array.from(document.querySelectorAll<HTMLElement>('#admin-content :is(h1,h2,h3,summary)')).filter(node=>node.getClientRects().length&&node.innerText.trim()))
  const current=useAiConsoleCurrentExecution()
  const task=current.connection==='ready'&&current.snapshot?.dataStatus==='connected'?current.snapshot.currentProjectTask:null
  const result=useRef<HTMLDivElement>(null)
  const search=panel==='search'
  useEffect(()=>{
    if(!search||!day)return
    const a=new AbortController()
    const timer=window.setTimeout(async()=>{
      try{
        const resp=await fetch('/api/local-backup/work-records?date='+encodeURIComponent(day)+'&limit=50',{signal:AbortSignal.any([a.signal,AbortSignal.timeout(12000)]),cache:'no-store',redirect:'error'})
        if(!resp.ok)throw Error()
        const {records}:WorkPage=await resp.json()
        if(!Array.isArray(records))throw Error()
        if(!a.signal.aborted)setRemote({day,items:records.filter(r=>r.eventId).map(r=>entry(workDetailUrl(r.eventId,{date:day}),r.title??r.taskId??r.eventId,'work',day+' '+(r.taskId??'')+' '+r.eventId))})
      }catch{if(!a.signal.aborted)setRemote({day,items:[],failed:true})}
    },150)
    return ()=>{a.abort();clearTimeout(timer)}
  },[search,day])
  const fixed=pinEntries(pins)
  const records=remote?.day===day?remote:undefined
  const targets=panel==='outline'?outline.map((node,i)=>entry('#'+i,node.innerText.trim(),'work','当前页'))
    :panel==='recent'?pinEntries(recent)
    :panel==='pins'?[...fixed,...directory.filter(i=>!pins.includes(i.href))]
    :[...pinEntries(recent),...(task?.taskId?[entry(home+'/tasks/current',task.taskId,'tasks',task.taskGoal??'登记任务')]:[]),
      ...directory,...(records?.items??[])]
  const matches=targets.filter((a,i)=>targets.findIndex(b=>b.href===a.href&&a.title===b.title)===i&&
    query.trim().toLowerCase().split(/\s+/).every(term=>(a.title+' '+a.hint+' '+a.href).toLowerCase().includes(term)))
  const selected=Math.min(index,matches.length-1)
  const clear=(text:string)=>{setQuery(text);setIndex(0);result.current?.scrollTo(0,0)}
  function jump(item:Entry){
    if(panel==='outline'){
      const section=outline[Number(item.href.slice(1))]
      section?.scrollIntoView({block:'center'})
      section?.animate([{background:'#343454'},{background:'transparent'}],{duration:1100})
    }
    close()
  }
  return <>
    <div className={s.query}><Icon name="search"/><input autoFocus aria-label="查找" value={query} onChange={e=>clear(e.target.value)}
      placeholder={search?'搜索页面、登记任务或当日记录':'输入关键词筛选'}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing)return
        if(e.key==='Enter'){e.preventDefault();result.current?.querySelector<HTMLElement>('[data-focus="true"] [data-open]')?.click()}
        if(matches.length&&['ArrowDown','ArrowUp'].includes(e.key)){
          e.preventDefault()
          const next=(selected+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length
          setIndex(next);result.current?.children[next]?.scrollIntoView({block:'nearest'})
        }
      }}/>
      {search&&<input type="date" aria-label="工作记录日期" value={day} onChange={e=>{setDay(e.target.value);setIndex(0)}}/>}
    </div>
    <div ref={result} className={s.results}>
      {matches.map((item,i)=>{
        const rank=pins.indexOf(item.href)
        const body=<><Icon name={item.icon}/><span>{item.title}<small>{panel==='outline'?'':item.hint||item.href}</small></span></>
        return <div key={item.href+item.title} data-focus={i===selected}>
          {panel==='outline'||panel==='pins'?<button data-open onClick={()=>panel==='pins'?togglePin(item.href):jump(item)}>{body}</button>
            :<Link data-open prefetch={false} href={item.href} onClick={()=>jump(item)}>{body}</Link>}
          {panel==='pins'&&rank>=0&&<>
            <button title="上移" disabled={!rank} onClick={()=>movePin(rank,-1)}><Icon name="up"/></button>
            <button title="下移" disabled={rank===pins.length-1} onClick={()=>movePin(rank,1)}><Icon name="down"/></button></>}
          {panel!=='outline'&&directory.some(d=>d.href===item.href)&&<button title={rank>=0?'取消固定':'固定入口'} aria-pressed={rank>=0} onClick={()=>togglePin(item.href)}><Icon name={rank<0?'pin':'check'}/></button>}
        </div>
      })}
      {!matches.length&&<p>没有符合条件的结果</p>}
    </div>
    {search&&<small>↑ ↓ 选择　Enter 打开　·　{records?.failed?'工作记录暂不可读':records?'所选日记录 '+records.items.length+' 条（最多 50 条）':'正在查询记录…'}</small>}
  </>
}

export function AdminDialog({panel,close}:{panel:Panel;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    dialog.querySelector('input')?.focus()
    return ()=>dialog.close()
  },[])
  return <dialog className={s.modal} aria-labelledby="admin-dialog-title" ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}>
    <div><header><strong id="admin-dialog-title">{{search:'全局搜索',pins:'编辑常用入口',alerts:'异常通知',recent:'最近访问',outline:'本页定位',monitor:'资源与服务'}[panel]}</strong>
      <button onClick={close} title="关闭"><Icon name="close"/></button></header>
      {panel==='monitor'?<Monitor close={close}/>:panel==='alerts'?<Alerts close={close}/>:<Finder panel={panel} close={close}/>}
    </div>
  </dialog>
}
