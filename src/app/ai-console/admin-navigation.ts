import { aiConsoleModules, aiConsoleFrameworks } from './ai-console-catalog'
import { backupPages } from '../local-backup/local-backup-navigation'
import type { IconKey } from './admin-icons'

export const home = '/ai-console'
export const painting = home + '/training/painting'
export const world = '/local-backup/work/natural-map?view=state'
export type Entry = { href: string; title: string; icon: IconKey; hint?: string }
export const entry = (href:string, title:string, icon:IconKey, hint=''):Entry=>({href,title,icon,hint})
const ai = (slug:IconKey, title:string) => {
  const mod = aiConsoleModules.find(m=>m.slug===slug)!
  return entry(mod.route,title,slug,mod.id+' '+mod.title+' '+mod.englishTitle)
}
const local = (key:IconKey, title:string, path:string=key) => entry('/local-backup'+(path?'/'+path:''),title,key)
export const studio = entry(painting,'AI 绘画学习','painting','学习过程 训练 检查点 预测 画质 地图 164 MAE V30')
export const groups = [
  {title:'工作空间',items:[entry(home,'项目总览','overview'),entry(world,'世界运行','world','世界观测 天气 自然地图'),ai('tasks','任务与执行')]},
  {title:'AI 控制台',items:[ai('capabilities','能力建设'),ai('training','训练与模型'),ai('reviews','验证与审核'),ai('data','训练数据'),ai('runtime','生成与运行')]},
  {title:'项目管理',items:[local('local','项目工作台',''),ai('evidence','证据与治理'),ai('archive','历史归档')]},
  {title:'系统',items:[ai('system','资源与服务'),ai('control','操作与安全控制')]},
]
const pages = groups.flatMap(group=>group.items)
export const workPages = backupPages.slice(1).map(p=>entry(p.href,p.index==='05'?'Git 版本管理':p.index==='06'?'项目文档':p.label,
  (p.index==='08'?'runtime':p.href.split('/').at(-1)) as IconKey,p.description))
export const sections = new Map<string,Entry[]>([
  ['/local-backup',[...workPages,entry('/local-backup/work/native-stage0-review?batch=v30&epoch=24','V30 终态审核','reviews')]],
  [world,[entry(world.split('?')[0],'自然地图证据','runtime'),entry(home+'/runtime/facts','世界事实','data')]],
  ...aiConsoleModules.map(m=>[m.route,[
    ...(m.slug==='training'?[studio]:[]),
    ...m.secondaryModules.map(w=>entry(w.route??m.route+'/'+w.slug,w.title,m.slug as IconKey,m.title+' '+m.id+' '+w.slug))
  ]] as [string,Entry[]])
])
export const directory = [...pages,...[...sections.values()].flat()]
export const defaultPins = ['/local-backup/work','/local-backup/documents','/local-backup/git','/local-backup/diagrams','/local-backup/backups']
export function locate(path:string){
  if(path.startsWith('/local-backup/work/natural-map')) return pages[1]
  return directory.find(i=>i.href===path)??(path.startsWith('/local-backup/work/')?workPages.find(i=>i.icon==='work'):undefined)??pages[0]
}
export function parentOf(path:string){
  if(path.startsWith('/local-backup/work/')&&!path.endsWith('natural-map')) return locate('/local-backup/work')
  return pages.find(item=>sections.get(item.href)?.some(s=>s.href===path))??pages[0]
}
export function family(key:string){
  return aiConsoleFrameworks.find(frame=>frame.moduleSlugs.includes(key))
}
