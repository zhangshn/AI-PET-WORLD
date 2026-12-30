'use client'

import type {ReactNode} from 'react'
import {useEffect,useState} from 'react'
import Link from 'next/link'
import styles from './work.module.css'

function isPlanHash(){
  const fragments=window.location.hash.split('#').filter(Boolean)
  return fragments.length>0&&fragments.every(v=>v===fragments[0])&&['project-progress','current-delivery'].includes(fragments[0])
}

export function WorkPanelSwitch({children,plan}:{children:ReactNode;plan:ReactNode}){
  const [plans,setPlans]=useState(false)
  useEffect(()=>{
    const sync=()=>{
      setPlans(isPlanHash())
      if(window.location.hash==='#journal')requestAnimationFrame(()=>{
        const el=document.getElementById('journal')
        if(el instanceof HTMLDetailsElement){el.open=true;el.scrollIntoView({block:'start'})}
      })
    }
    sync()
    window.addEventListener('hashchange',sync)
    return ()=>window.removeEventListener('hashchange',sync)
  },[])
  return <>
    <nav className={styles.switch} aria-label="记录与计划">
      <a href="#work" aria-current={!plans?'page':undefined}>记录时间线</a>
      <a href="#project-progress" aria-current={plans?'page':undefined}>项目进度与总计划</a>
      <Link href="/local-backup/work/natural-map?view=state">首区世界观测 ↗</Link>
      <Link href="/local-backup/work/natural-map">自然地图候选 ↗</Link>
    </nav>
    {plans&&plan}
    <div hidden={plans}>{children}</div>
  </>
}
