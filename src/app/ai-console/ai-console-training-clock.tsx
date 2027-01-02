"use client"

import { useEffect, useState } from "react"
import type { Snapshot } from "./ai-console-painting-data"
import s from "./ai-console-training-clock.module.css"

const stamp = new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"})
function duration(ms:number|null) {
  if(ms==null || !Number.isFinite(ms)) return "未知"
  const n=Math.max(0,Math.floor(ms/1000))
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,"0")).join(":")
}
export function TrainingClock({data,offline=false}:{data?:Snapshot;offline?:boolean}) {
  const clock=data?.timer
  const [time,setTime]=useState(0)
  const running=!!clock?.ticking&&!offline
  useEffect(()=>{
    if(!running)return
    const id=window.setInterval(()=>setTime(Date.now()),1000)
    return ()=>window.clearInterval(id)
  },[running])
  if(!clock)return <p>正式训练计时 · 未知</p>
  const delta=running?Math.max(0,Math.min(time-clock.until,20000)):0
  const now=clock.until+delta
  const remaining=clock.estimate==null?null:Math.max(0,clock.estimate-now)
  const fields=[
    ["累计已用",duration(clock.elapsed+delta)],
    ["预计剩余",duration(remaining)],
    [clock.done?"实际完成（北京）":"预计完成（北京）",clock.estimate==null?"未知":stamp.format(clock.estimate)],
    ["正式开始（北京）",stamp.format(clock.start)],
    ["作业运行",duration(clock.running==null?null:clock.running+(clock.segment==null?0:delta))],
    ["资源等待",duration(clock.wait==null?null:clock.wait+(clock.waiting?delta:0))],
    ["故障与恢复",duration(clock.recovery)],
    ["当前训练段",clock.segment==null?clock.terminal||clock.waiting?"—":"未知":duration(clock.segment+delta)],
    [clock.done?"实际总耗时":"预计总耗时",duration(clock.estimate==null?null:clock.estimate-clock.start)],
    ["平均每对",duration(clock.average)],
  ]
  return <section className={s.clock} aria-label="正式训练计时" data-run={clock.runId} data-start={clock.start}>
    {fields.map(([k,v])=><div key={k}><span>{k}</span><strong>{v}</strong></div>)}
    {clock.waiting&&<p>{clock.reason} · 本次已等 {duration(clock.waitSince==null?null:now-clock.waitSince)}
      {" · "}下次复测 {clock.nextCheck==null||clock.nextCheck<now?"等待读回":stamp.format(clock.nextCheck)}
      {clock.estimate==null&&" · 暂无法预计恢复时间"}</p>}
    {(offline||delta>=20000)&&<p>采样已过期，计时停在最近记录。</p>}
  </section>
}
