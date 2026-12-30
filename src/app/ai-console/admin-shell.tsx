'use client'

import Link from 'next/link'
import {usePathname,useRouter} from 'next/navigation'
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react'
import theme from './ai-console-theme.module.css'
import {AdminDialog,type Panel} from './admin-dialog'
import {groups,home,locate,painting,parentOf,sections,studio,world,type Entry} from './admin-navigation'
import {remember,updateLayout,useLayout} from './admin-preferences'
import {AdminObservation,useObservation} from './admin-observation'
import {Icon,Logo} from './admin-icons'
import s from './admin-shell.module.css'

const Panels=createContext<(panel:Panel)=>void>(()=>{})
export const usePanel=()=>useContext(Panels)

function Navigation({path,mini,expand}:{path:string;mini:boolean;expand:()=>void}){
  const {folded}=useLayout()
  const {gpu,connected,paintingData,disconnected}=useObservation()
  const current=locate(path),parent=parentOf(path)
  const [open,setOpen]=useState<string[]>(()=>parent.href===home?[]:[parent.href])
  const running=!disconnected&&paintingData?.training?.status==='active'
  function itemLink(item:Entry){
    const secondary=sections.get(item.href)
    const selected=item.href===current.href||item.href===parent.href&&parent.href!==home
    const visible=open.includes(item.href)
    const active=item.icon==='training'&&running
    return <div key={item.href}>
      <div className={s.row} data-active={selected}>
        <Link href={item.href} title={item.title} prefetch={false} aria-label={item.title} aria-current={current.href===item.href||(selected&&(!visible||mini))?'page':undefined}>
          <Icon name={item.icon} size={18}/>{!mini&&<span>{item.title}</span>}
          {active&&<i className={s.dot} title="正式训练中"/>}
        </Link>
        {!mini&&secondary&&<button aria-label={(visible?'收起':'展开')+item.title} aria-expanded={visible}
          onClick={()=>setOpen(visible?open.filter(x=>x!==item.href):[...open,item.href])}><Icon name={visible?'down':'next'} size={14}/></button>}
      </div>
      {visible&&!mini&&secondary&&<div className={s.sub}>{secondary.map(sub=><Link key={sub.href} prefetch={false} href={sub.href} aria-current={sub.href===current.href&&item.href===parent.href?'page':undefined}>{sub.title}</Link>)}</div>}
    </div>
  }
  return <aside className={s.side}>
    <Link prefetch={false} className={s.brand} href={home} aria-label="AI-PET-WORLD 项目总览"><Logo/>{!mini&&<b>AI-PET-WORLD</b>}</Link>
    <nav aria-label="主导航">
      {groups.map(group=>{
        const closed=folded.includes(group.title)
        return <section key={group.title}>
          {!mini&&<button className={s.heading} aria-expanded={!closed} onClick={()=>updateLayout({folded:closed?folded.filter(x=>x!==group.title):[...folded,group.title]})}>
            {group.title}<Icon name={closed?'next':'down'} size={13}/></button>}
          {(mini||!closed)&&group.items.map(itemLink)}
        </section>
      })}
    </nav>
    <footer><button title={mini?'展开侧栏':'最近访问历史'} onClick={expand}>
      <span className={s.computer}><Icon name="screen" size={19}/><i className={s.dot} data-connected={String(connected)}/></span>
      {!mini&&<><span>本地工作区<small>{gpu??'硬件信息待核实'}</small></span><Icon name="archive" size={15}/></>}
    </button></footer>
  </aside>
}

function Top({path,layout,toggle}:{path:string;layout:boolean;toggle:()=>void}){
  const {connected,alerts}=useObservation()
  const show=usePanel()
  const current=locate(path),parent=parentOf(path)
  return <header className={s.top}>
    <button aria-label={layout?'展开导航':'收起导航'} title="切换导航" onClick={toggle}><Icon name="panel" size={19}/></button>
    <nav aria-label="面包屑">
      <Link href={home} prefetch={false}>工作台</Link>
      {parent.href!==home&&parent.href!==current.href&&<><Icon name="next" size={14}/><Link href={parent.href} prefetch={false}>{parent.title}</Link></>}
      <Icon name="next" size={14}/>
      <button aria-current="page" title="本页定位" onClick={()=>show('outline')}>{path.startsWith('/local-backup/work/')&&current.icon==='work'?'记录详情':current.title}</button>
    </nav>
    <div className={s.spacer}/>
    <button className={s.quick} title="最近访问" aria-label="最近访问" onClick={()=>show('recent')}><Icon name="archive"/></button>
    <button className={s.search} onClick={()=>show('search')} aria-label="全局搜索"><Icon name="search" size={16}/><span>搜索页面、任务或记录</span><kbd>Ctrl K</kbd></button>
    <button type="button" onClick={()=>show("monitor")} className={s.status} title="资源与服务">
      <i className={s.dot} data-connected={String(connected)}/><span>{connected===undefined?'连接中':connected?'服务在线':'连接中断'}</span>
    </button>
    <button className={s.bell} onClick={()=>show('alerts')} title="异常通知" aria-label={'异常通知 '+alerts.length}><Icon name="bell" size={19}/>{alerts.length>0&&<i/>}</button>
  </header>
}

export function AdminShell({children}:{children:ReactNode}){
  const path=usePathname()
  const router=useRouter()
  const {rail}=useLayout()
  const [temporary,setTemporary]=useState<string|null>(null)
  const [panel,setPanel]=useState<Panel|null>(null)
  const drawing=path===painting
  const mini=drawing?temporary!==path:rail
  function toggle(){if(drawing)setTemporary(mini?path:null);else updateLayout({rail:!mini})}
  useEffect(()=>{
    const legacy=()=>{
      if(path===home+'/training'&&window.location.hash==='#painting'){
        router.replace(studio.href+window.location.search)
      }
    }
    legacy()
    remember(locate(path).href)
    const shortcut=(event:KeyboardEvent)=>{
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'&&!event.isComposing){
        event.preventDefault()
        if(!document.querySelector('dialog[open]'))setPanel('search')
      }
    }
    window.addEventListener('keydown',shortcut)
    window.addEventListener('hashchange',legacy)
    return ()=>{window.removeEventListener('keydown',shortcut);window.removeEventListener('hashchange',legacy)}
  },[path,router])
  return <div lang="zh-CN" className={theme.theme}>
    <div className={s.shell} data-mini={mini} data-studio={drawing}>
      <a className={s.skip} href="#admin-content">跳到工作区</a>
      <Panels.Provider value={setPanel}>
        <AdminObservation readWorld={path===home||(panel==='alerts'&&path!==world.split('?')[0])}>
          <Navigation key={'nav:'+path} path={path} mini={mini} expand={mini?toggle:()=>setPanel('recent')}/>
          <Top path={path} layout={mini} toggle={toggle}/>
          <div id="admin-content" tabIndex={-1} key={path} className={s.content}>
            {drawing?<main aria-label="AI 绘画学习">{children}</main>:children}
          </div>
          {panel&&<AdminDialog panel={panel} close={()=>setPanel(null)}/>}
        </AdminObservation>
      </Panels.Provider>
    </div>
  </div>
}
