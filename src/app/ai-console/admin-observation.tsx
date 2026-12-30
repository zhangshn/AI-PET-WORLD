'use client'

import {createContext, useContext, useEffect, useMemo, useState, type ReactNode} from 'react'
import type {StateView} from '@/server/local-backup/natural-world-state'
import { usePainting, type Snapshot } from './ai-console-painting-data'
import { useAiConsoleLiveObservability } from './ai-console-live-observability'
import { entry, home, painting, world, type Entry } from './admin-navigation'

type Observation = {
  state?: StateView; issue?:string; paintingData?:Snapshot; disconnected:boolean
  alerts: Entry[]; updating:boolean; gpu?:string; connected?:boolean
}
const Context=createContext<Observation>({disconnected:false,alerts:[],updating:true})
export const useObservation=()=>useContext(Context)

function useWorld(enabled:boolean){
  const [result,setResult]=useState<{state?:StateView;issue?:string}>({})
  useEffect(()=>{
    if(!enabled)return
    const controller=new AbortController()
    let timer:number
    async function read(){
      if(!document.hidden){
        try{
          const response=await fetch('/api/local-backup/natural-map-review?view=state',{cache:'no-store',redirect:'error',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])})
          if(!response.ok)throw Error()
          const body=await response.json()
          if(!body.ok||body.data?.scope!=='development_map'||!body.data.events?.[0]||!body.data.maps?.[body.data.events[0].geometryIndex])throw Error()
          if(!controller.signal.aborted)setResult({state:body.data})
        }catch{
          if(!controller.signal.aborted)setResult({issue:'世界状态核验失败'})
        }
      }
      if(!controller.signal.aborted)timer=window.setTimeout(read,90000)
    }
    timer=window.setTimeout(read,10)
    return ()=>{controller.abort();window.clearTimeout(timer)}
  },[enabled])
  return result
}

export function AdminObservation({children,readWorld}:{children:ReactNode;readWorld:boolean}){
  const {snapshot,disconnected}=usePainting()
  const {state,issue}=useWorld(readWorld)
  const live=useAiConsoleLiveObservability()
  const physical=live.connection==='connected'?live.snapshot:undefined
  const gpu=physical?.gpu.adapters[0]?.name
  const hot=(physical?.resources.gpuTemperatureCelsius??0)>=85
  const low=snapshot?.training?.status==='active'&&(physical?.resources.memoryTotalBytes??0)-(physical?.resources.memoryUsedBytes??0)<10*2**30&&!!physical
  const connection=live.connection
  const value=useMemo<Observation>(()=>{
    const alerts:Entry[]=[]
    const training=snapshot?.training
    const diagnostic=snapshot?.diagnostic
    if(connection==='failed'||hot||low)alerts.push(entry(home+'/system/resources',connection==='failed'?'实时资源连接中断':hot?'GPU 温度达到保护线':'运行内存低于保护线','system','查看资源观测与采样时间'))
    if(disconnected)alerts.push(entry(painting,'绘画遥测连接中断','training','无法核实当前训练或绘制进度'))
    else {
      if(training?.status==='active'&&training.marginSeconds!=null&&training.marginSeconds<0)alerts.push(entry(home+'/training','预计训练时间超过截止时间','training','查看训练速度与截止时间'))
      if(training?.status==='failed_closed'||training?.status==='training_completed_fixed_review_failed')
        alerts.push(entry(home+'/training/runs',training.status==='failed_closed'?'正式训练失败关闭':'固定审核未通过','reviews','查看关联运行及证据'))
      if(diagnostic&&['failed','stale','unavailable','deferred'].includes(diagnostic.status))
        alerts.push(entry(painting,diagnostic.status==='deferred'?'CPU 绘制延后':'绘制状态异常','painting',diagnostic.detail))
    }
    if(issue)alerts.push(entry(world,issue,'world','查看世界观测和服务状态'))
    const service=state?.service
    if(state&&service?.successorBlocked){
      const reason=service.rejected
      alerts.push(entry(world,reason?'天气后继资格未通过':'天气接续受阻','cloud',
        reason?'首日误差 '+reason.candidate.toFixed(4)+'，持续性基线 '+reason.persistence.toFixed(4)+'。第 '+(state.events[0].tick+1)+' 日尚未推进。':'尚未登记合格后继，推进已暂停。'))
    }else if(service?.status==='unavailable'||service?.status==='stopped'){
      alerts.push(entry(world,service.status==='unavailable'?'推进状态无法核实':'世界推进已停止','world','查看最近的有效提交'))
    }
    return {alerts,state,issue,gpu,paintingData:snapshot,disconnected,updating:(!snapshot&&!disconnected)||(readWorld&&!state&&!issue),
      connected:connection==='connecting'?undefined:connection==='connected'}
  },[connection,snapshot,disconnected,hot,low,gpu,issue,state,readWorld])
  return <Context.Provider value={value}>{children}</Context.Provider>
}
