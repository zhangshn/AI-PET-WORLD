import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { uiHarness, response } from './helpers/local-backup-ui.mjs'

const root='src/app/local-backup/'
const inventory={roots:[],categories:[],gaps:['partial-fixture'],observedAtUtc:'2026-10-21T18:00:00Z',sourceReport:{logicalPath:'private-source',sha256:'a'.repeat(64),observedAtUtc:'2026-10-21T18:00:00Z'},networkObservation:{unc:'private-fixture',freeBytes:100,observedAtUtc:'2026-10-21T18:00:00Z'}}
const workEvent=title=>({eventId:title,moduleId:'local-backup',taskId:'fixture-task',runId:null,eventKind:'progress_report',sourceCategory:'codex',reporter:{id:'window-a',name:'窗口A',threadId:null},title,executionResult:'unknown',validationStatus:'unknown',acceptanceStatus:'unknown',originalEventAtUtc:null,originalStartedAtUtc:null,originalFinishedAtUtc:null,monotonicElapsedMs:null,evidenceReferences:[],planReference:null})
const summary={dataStatus:'partial',records:[],coverage:{complete:false,registeredReporters:[{id:'window-a',name:'窗口A',threadId:null,coverageStatus:'reported_partial',knownReportCount:1},{id:'window-b',name:'窗口B',threadId:null,coverageStatus:'no_report_recorded',knownReportCount:null}]}}
const normalFetch=async url=>{
 if(url==='/api/local-backup/project-progress')return response({projection:{mvp:{}}})
 if(url==='/api/local-backup/documents/docs-architecture')return response({document:{content:fs.readFileSync('docs/ARCHITECTURE.md','utf8')}})
 if(url==='/api/local-backup/summary')return response({inventory})
 if(url.startsWith('/api/local-backup/runs?'))return response({records:[],nextCursor:null})
 if(url.includes('/work-summary'))return response(summary)
 if(url.includes('/work-records'))return response({records:[],nextCursor:null})
 if(url.includes('/journal?'))return response({record:null})
 throw Error('Unexpected API '+url)
}
test('eight-page platform panels query only their responsibility and neither shell nor Git mount starts business work',async()=>{
 for(const [file,name,expected] of [
  ['local-backup-overview.tsx','LocalBackupOverview',['/api/local-backup/project-progress','/api/local-backup/summary','/api/local-backup/documents/docs-architecture']],
  ['local-backup-inventory.tsx','LocalBackupInventoryPanel',['/api/local-backup/summary']],
  ['local-backup-backups.tsx','LocalBackupTasksPanel',['/api/local-backup/runs?limit=20']],
  ['local-backup-work.tsx','LocalBackupWorkPanel',['/api/local-backup/work-records?date=2026-10-22&limit=20','/api/local-backup/work-summary?date=2026-10-22','/api/local-backup/journal?date=2026-10-22']],
  ['local-backup-git.tsx','LocalBackupGitPanel',[]],
  ['local-backup-shell.tsx','LocalBackupShell',[]],
 ]){
  const ui=uiHarness(root+file,name,{fetch:normalFetch,props:{date:'2026-10-22',children:'private-child'}});await ui.tick()
  assert.deepEqual(ui.requests.map(request=>request.url).sort(),[...expected].sort(),file)
  assert(ui.requests.every(request=>!request.options.method||request.options.method==='GET'))
  ui.unmount()
 }
 assert(!fs.existsSync(root+'local-backup-panel.tsx'),'the giant component must be removed')
})
test('each workbench route uses the shared navigation exactly once and shows the matching page title',async()=>{
 const ts=(await import('typescript')).default
 const {default:React}=await import('react'),{renderToStaticMarkup}=await import('react-dom/server')
 let pathname='/local-backup'
 // Execute both real shells, the route catalogue and the local layout. Stub only
 // Next's browser context, unrelated chrome and the live transport during SSR.
 const modules={
  react:React,'react/jsx-runtime':await import('react/jsx-runtime'),
  'next/navigation':{usePathname:()=>pathname,useRouter:()=>({})},
  'next/link':({prefetch,...props})=>React.createElement('a',{...props,'data-prefetch':String(prefetch)}),
  './admin-icons':{Icon:()=>null,Logo:()=>null},
  './admin-preferences':{useLayout:()=>({rail:false,folded:[]})},
  './admin-observation':{AdminObservation:({children})=>children,useObservation:()=>({alerts:[]})},
  './admin-dialog':{AdminDialog:()=>null},
 }
 modules['./ai-console-catalog']=load('src/shared/ai-console/ai-console-catalog.ts')
 modules['./local-backup-navigation']=load(root+'local-backup-navigation.ts')
 modules['../local-backup/local-backup-navigation']=modules['./local-backup-navigation']
 function load(file){
  const result={}
  const src=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
  new Function('require','exports',src)(name=>{
   if(name.endsWith('.css'))return {}
   assert(Object.hasOwn(modules,name),'unexpected shell dependency '+name)
   return modules[name]
  },result)
  return result
 }
 modules['./admin-navigation']=load('src/app/ai-console/admin-navigation.ts')
 modules['../ai-console/admin-shell']=load('src/app/ai-console/admin-shell.tsx')
 modules['./local-backup-shell']=load(root+'local-backup-shell.tsx')
 const Layout=load(root+'layout.tsx').default
 for(const [suffix,title] of [['','工作台总览'],['/inventory','数据资产'],['/backups','备份任务'],['/work','工作记录'],['/git','Git版本提交'],['/documents','相关文档'],['/diagrams','设计图总览'],['/business-map','业务全景']]){
  pathname='/local-backup'+suffix
  const html=renderToStaticMarkup(React.createElement(Layout,{},'child'))
  const nav=html.match(/<nav[^>]*aria-label="主导航"[^>]*>([\s\S]*?)<\/nav>/g)??[]
  assert.equal(nav.length,1,pathname)
  assert(!html.includes('数据管理主导航'))
  const selected=nav[0].match(/<a\b[^>]*aria-current="page"[^>]*>/g)??[]
  assert.equal(selected.length,1)
  assert(selected[0].includes('href="'+pathname+'"'))
  assert.equal((html.match(/<h1\b/g)??[]).length,1)
  assert(html.includes('<h1>'+title+'</h1>'))
 }
})
test('legacy hash links map only to fixed functional routes, including optional journal, and never accept arbitrary destinations',async()=>{
 for(const [hash,destination] of [['inventory','/local-backup/inventory'],['backups','/local-backup/backups'],['work','/local-backup/work'],['journal','/local-backup/work#journal'],['git','/local-backup/git']]){
  const ui=uiHarness(root+'local-backup-overview.tsx','LocalBackupOverview',{fetch:normalFetch,url:'http://localhost:3000/local-backup#'+hash});await ui.tick();assert.deepEqual(ui.navigation,[{destination,kind:'replace'}]);ui.unmount()
 }
 const ui=uiHarness(root+'local-backup-overview.tsx','LocalBackupOverview',{fetch:normalFetch,url:'http://localhost:3000/local-backup#https://evil.example'});await ui.tick();assert.equal(ui.navigation.length,0)
 ui.hash('journal');assert.equal(ui.navigation.at(-1).destination,'/local-backup/work#journal');ui.unmount()
})
test('work filters bind both queries, preserve URL, and late old-window responses cannot overwrite the chosen window',async()=>{
 let finishOld
 const ui=uiHarness(root+'local-backup-work.tsx','LocalBackupWorkPanel',{props:{date:'2026-10-22',moduleId:'local-backup',reporterId:'window-a'},fetch:async url=>{
  if(url.includes('/work-records')){if(new URL('http://localhost'+url).searchParams.get('reporterId')==='window-a')return new Promise(resolve=>{finishOld=resolve});return response({records:[workEvent('new-window-result')],nextCursor:null})}
  return normalFetch(url)
 }});await ui.tick()
 const requests=ui.requests.filter(request=>request.url.includes('/work-'));assert(requests.every(request=>request.url.includes('date=2026-10-22&moduleId=local-backup&reporterId=window-a')))
 const selects=ui.nodes().filter(node=>node.type==='select');selects[1].props.onChange({target:{value:'window-b'}});ui.render();await ui.tick()
 assert.equal(ui.navigation.at(-1).destination,'/local-backup/work?date=2026-10-22&moduleId=local-backup&reporterId=window-b&limit=20')
 assert(ui.text().includes('new-window-result'));finishOld(response({records:[workEvent('old-window-result')],nextCursor:null}));await ui.tick();assert(!ui.text().includes('old-window-result'))
})
test('browser back date/filter changes reject an outstanding old-filter page and retain the restored URL scope',async()=>{
 let finishPage
 const ui=uiHarness(root+'local-backup-work.tsx','LocalBackupWorkPanel',{props:{date:'2026-10-22',moduleId:'local-backup',reporterId:'window-a'},fetch:async url=>{
  if(url.includes('/work-records')){const query=new URL('http://localhost'+url).searchParams;if(query.has('cursor'))return new Promise(resolve=>{finishPage=resolve});return response({records:[workEvent(query.get('date')==='2026-10-22'?'day-22':'restored-day-21')],nextCursor:query.get('date')==='2026-10-22'?'private-cursor':null})}
  return normalFetch(url)
 }});await ui.tick();const oldPaging=ui.button('下一页').props.onClick,pending=oldPaging();ui.render();await ui.tick();await oldPaging();ui.render();await ui.tick();assert.equal(ui.requests.filter(request=>request.url.includes('cursor=')).length,1);ui.render()
 ui.backTo('/local-backup/work?date=2026-10-21&moduleId=ai-console&reporterId=window-b');await ui.tick();assert(ui.text().includes('restored-day-21'))
 finishPage(response({records:[workEvent('stale-paged-result')],nextCursor:null}));await pending;ui.render();assert(!ui.text().includes('stale-paged-result'));assert(!ui.text().includes('day-22'))
 const current=ui.requests.filter(request=>request.url.includes('/work-records')).at(-1).url;assert(current.includes('date=2026-10-21&moduleId=ai-console&reporterId=window-b'))
 const requestCount=ui.requests.length;await oldPaging();assert.equal(ui.requests.length,requestCount)
})
