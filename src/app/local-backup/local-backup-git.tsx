'use client'

import { useRef, useState } from 'react'
import styles from './local-backup.module.css'

type Candidate={path:string;status:string;allowed:boolean;reasonCode:string|null}
type Repository={branch:string;head:string;remoteAlias:string;target:{host:string|null;repositoryPath:string}}
type Preview={previewId:string;operationId:string;preview:{revision:number;repository:Repository;selected:{path:string;sizeBytes:number;expectedOid:string|null}[];expectedChanges:{path:string;newOid:string|null;newMode:string}[]}}
type Phase={status:string;startedAtUtc?:string;finishedAtUtc?:string;elapsedMs?:number;commitSha?:string|null}
type Operation={operationId:string;status:string;failureCode:string|null;commit:Phase;push:Phase;preparation:{status:string};selectedFiles:string[]}
type Commit={oid:string;at:string;subject:string}
type Diff={path:string;head:string;diff:string;truncated:boolean}
const statusNames:Record<string,string>={not_started:'未开始',executing:'执行中 / 结果待核对',failed:'失败',unknown:'未知',created_unverified:'本地commit已形成，未核验',verified:'本地commit已核验',succeeded:'成功',push_failed:'推送失败（本地commit保留）',push_unknown:'远端结果未知（禁止自动重推）',preflight:'预检中',committing:'正在提交',pushing:'正在推送',commit_verified:'本地提交已核验，准备推送',operation_unknown:'操作结果未知，请核对保留的本地状态'}
const time=(value?:string)=>value?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'medium',timeStyle:'medium',hour12:false}).format(new Date(value)):'未知'
const reasons:Record<string,string>={git_file_scope_blocked:'该路径不在可查看的变更范围内。',git_file_changed:'文件发生变化，请重新读取后再核验。',git_filters_unsupported:'当前仓库存在尚未核验的Git过滤器，暂不能发布；未更改用户配置。',git_staged_changes_unsupported:'已有暂存内容，当前版本不支持此状态；请保留并先处理原有暂存。',git_hooks_unsupported:'存在未核验的用户Git hook，暂不能发布；未覆盖或禁用用户hook。',git_signing_unsupported:'当前交互签名配置尚未支持，暂不能发布。',git_preview_stale:'文件、HEAD或暂存索引已变化，请重新查看变更并核验预览。',git_existing_lock_or_operation:'已有Git锁或其他操作，未终止或清理。',git_commit_tree_conflict:'实际提交内容与预览不一致，已禁止推送，保留真实本地状态。'}
export function LocalBackupGitPanel(){
 const [repository,setRepository]=useState<Repository|null>(null),[candidates,setCandidates]=useState<Candidate[]>([]),[cursor,setCursor]=useState<string|null>(null)
 const [selected,setSelected]=useState<string[]>([]),[preview,setPreview]=useState<Preview|null>(null),[message,setMessage]=useState(''),[confirmed,setConfirmed]=useState(false)
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[operation,setOperation]=useState<Operation|null>(null),[pendingId,setPendingId]=useState<string|null>(null)
 const [workRecording,setWorkRecording]=useState<{recorded:boolean;reasonCode?:string}|null>(null)
 const [commits,setCommits]=useState<Commit[]|null>(null),[diff,setDiff]=useState<Diff|null>(null)
 const [tab,setTab]=useState<'history'|'diff'>('diff'),[filter,setFilter]=useState(''),[commitFilter,setCommitFilter]=useState('')
 const [inspectionOnly,setInspectionOnly]=useState(false)
 const [onlySelected,setOnlySelected]=useState(false),[inspectError,setInspectError]=useState(''),[inspecting,inspect]=useState(false)
 const [copy,setCopy]=useState('')
 const matchingCommits=commits?.filter(c=>(c.oid+' '+c.subject).toLowerCase().includes(commitFilter.trim().toLowerCase()))
 async function copyCommit(oid:string){
   try{await navigator.clipboard.writeText(oid);setCopy('已复制 '+oid.slice(0,12))}
   catch{setCopy('无法写入剪贴板，请手动复制 '+oid)}
 }
 const shown=candidates.filter(c=>(!onlySelected||selected.includes(c.path))&&c.path.toLowerCase().includes(filter.trim().toLowerCase()))
 const csrf=useRef<string|null>(null),idempotency=useRef<string|null>(null)
 async function read(url:string,options:RequestInit={}){
  const r=await fetch(url,{...options,cache:'no-store',signal:AbortSignal.timeout(70000)}),json=await r.json()
  if(!r.ok)throw new Error(json.reasonCode??json.errorCode??'git_request_failed')
  return json
 }
 async function post(url:string,value:object){
  const session=await read('/api/ai-console/control/session');csrf.current=session.csrfToken
  if(typeof csrf.current!=='string')throw new Error('operator_session_unavailable')
  return read(url,{method:'POST',headers:{'Content-Type':'application/json','x-ai-console-csrf':csrf.current},body:JSON.stringify(value)})
 }
 async function showInspection(path?:string){
   if(inspecting||busy)return
   inspect(true);setInspectError('');setTab(path?'diff':'history')
   if(path)setDiff(null)
   else setCommits(null)
   try{
    const value=await post('/api/local-backup/git/inspect',path?{kind:'diff',path}:{kind:'history'})
    if(path){
      if(value.path!==path||value.head!==repository?.head||typeof value.diff!=='string')throw new Error('git_preview_stale')
      setDiff(value)
    }else{
      if(!Array.isArray(value.commits))throw new Error('git_history_missing')
      setCommits(value.commits)
    }
   }catch(e){setInspectError(e instanceof Error?e.message:'git_inspection_failed')}
   finally{inspect(false)}
 }
 async function discover(next:string|null=null){
  setBusy(true);setError('');setPreview(null);setConfirmed(false);setOperation(null);setPendingId(null);setWorkRecording(null);idempotency.current=null
  setDiff(null);setInspectError('');setTab('diff')
  if(!next){setInspectionOnly(false);setSelected([]);setCandidates([]);setRepository(null);setCursor(null);setOnlySelected(false);setFilter('')}
  try{const value=await post(`/api/local-backup/git/preview?limit=20${next?`&cursor=${encodeURIComponent(next)}`:''}`,{files:[]});setRepository(value.repository);setCandidates(current=>next?[...current,...value.records]:value.records);setCursor(value.nextCursor)}catch(e){
    if(!next&&e instanceof Error&&e.message==='git_filters_unsupported'){
      try{
        const view=await post('/api/local-backup/git/inspect',{kind:'changes'})
        if(view.readOnly!==true||!Array.isArray(view.records))throw Error('git_inspection_failed')
        setInspectionOnly(true);setRepository(view.repository);setCandidates(view.records)
      }catch(reason){setError(reason instanceof Error?reason.message:'git_inspection_failed')}
    }else setError(e instanceof Error?e.message:'git_preview_failed')
  }finally{setBusy(false)}
 }
 async function createPreview(){
  setBusy(true);setError('');setPreview(null);setConfirmed(false);setOperation(null);setPendingId(null);setWorkRecording(null);idempotency.current=null
  try{const value=await post('/api/local-backup/git/preview',{files:selected});setPreview(value);setRepository(value.preview.repository);setPendingId(value.operationId)}catch(e){setError(e instanceof Error?e.message:'git_preview_failed')}finally{setBusy(false)}
 }
 async function publish(){
  if(!preview||!confirmed)return
  setBusy(true);setError('');idempotency.current??=crypto.randomUUID()
  try{const value=await post('/api/local-backup/git/publish',{previewId:preview.previewId,expectedRevision:preview.preview.revision,idempotencyKey:idempotency.current,message});setOperation(value.operation);setWorkRecording(value.workRecording??null)}catch(e){setError(e instanceof Error?e.message:'git_publish_result_unknown')}finally{setBusy(false);setConfirmed(false)}
 }
 async function checkOperation(){
  if(!pendingId)return;setBusy(true);setError('')
  try{const value=await read(`/api/local-backup/git/operations/${pendingId}`);setOperation(value.operation)}catch(e){setError(e instanceof Error?e.message:'git_operation_query_failed')}finally{setBusy(false)}
 }
 return <section id="git" aria-labelledby="git-title" className={styles.section}>
  <div className={styles.sectionTitle}><h2 id="git-title">本地变更与提交历史</h2><span className={styles.badge}>先核验，再发布</span></div>
  <div className={styles.filters}>
    <button className={styles.primary} disabled={busy||inspecting} onClick={()=>discover()}>查看代码变更</button>
    <button disabled={busy||inspecting} onClick={()=>showInspection()}>读取提交记录</button>
    <span className={styles.muted}>代码版本上传与网络备份分开记录</span>
  </div>
  <p>默认不选择文件；秘密、运行记录、原图、模型及未登记的数据不在代码发布范围内。失败不自动修复、回滚或重推。</p>

  {inspectionOnly&&<p className={styles.notice}>仅查看本地差异。仓库配置了 Git LFS，发布预览仍受限。过滤文件不提供内容。</p>}
  {repository&&<p>仓库：{repository.target.host}/{repository.target.repositoryPath} · 分支：<strong>{repository.branch}</strong> · 远端：{repository.remoteAlias}<br/>基准HEAD：<code>{repository.head}</code></p>}
  <div className={styles.git}>
  <div>
  <div className={styles.sectionTitle}><h2>工作区变更</h2><span>已选 {selected.length} / 32</span></div>
  {!candidates.length&&<p>{repository?'未读取到可选文件。':'点击「查看代码变更」后显示候选文件。'}</p>}
  {candidates.length>0&&<>
  <div className={styles.filters}><input type="search" aria-label="文件名" placeholder="筛选已加载路径" value={filter} onChange={e=>setFilter(e.target.value)}/><button aria-pressed={onlySelected} onClick={()=>setOnlySelected(!onlySelected)}>只看已选</button></div>
  <div className={styles.fileList}>{shown.map(c=><div key={c.path} className={styles.fileRow}><label><input type="checkbox" checked={selected.includes(c.path)} disabled={inspectionOnly||busy||operation!==null||!c.allowed||(!selected.includes(c.path)&&selected.length>=32)} onChange={e=>{setSelected(current=>e.target.checked?[...current,c.path]:current.filter(x=>x!==c.path));setPreview(null);setConfirmed(false);setPendingId(null);idempotency.current=null}}/><span><code>{c.status} {c.path}</code>{!c.allowed&&<small> · 禁止发布：{c.reasonCode}</small>}</span></label><button aria-pressed={tab==='diff'&&diff?.path===c.path} aria-label={'查看差异 '+c.path} disabled={!c.allowed||busy||inspecting} onClick={()=>showInspection(c.path)}>差异</button></div>)}
  {shown.length===0&&<p>没有符合筛选条件的文件。</p>}
  </div></>}
  {cursor&&<button disabled={busy||inspecting} onClick={()=>discover(cursor)}>加载更多变更</button>}
  {!inspectionOnly&&candidates.length>0&&<p><button disabled={busy||inspecting||selected.length===0||operation!==null} onClick={createPreview}>核验所选文件预览（{selected.length}）</button></p>}
  </div>
  <div>
    <div className={styles.filters}>
      <button disabled={inspecting} aria-pressed={tab==='diff'} onClick={()=>{setInspectError('');setTab('diff')}}>文件差异</button>
      <button aria-pressed={tab==='history'} disabled={inspecting||busy} onClick={()=>{if(commits===null)void showInspection();else{setInspectError('');setTab('history')}}}>提交记录</button>
    </div>
    {inspecting?<p role="status">读取中…</p>:inspectError?<p className={styles.error} role="alert">查询失败　{reasons[inspectError]??inspectError}</p>:tab==='diff'?diff?<div>
      <code>{diff.path} · 基准 {diff.head.slice(0,12)}</code>
      {diff.truncated&&<p className={styles.notice}>差异超过展示限制，仅显示部分内容。</p>}
      {diff.diff?<pre className={styles.diff}>{diff.diff.split('\n').map((line,index)=><span data-change={line[0]} key={index}>{line+'\n'}</span>)}</pre>:<p>未返回可展示的行差异。</p>}
      <p>当前差异用于查看。发布前仍需核验所选文件预览。</p>
    </div>:<div className={styles.emptyState}><h3>选择文件右侧的「差异」查看改动</h3><p>查看不会自动勾选文件或发起发布。</p></div>:commits&&<>
       <div className={styles.filters}><input aria-label="搜索已有提交" type="search" value={commitFilter} onChange={e=>setCommitFilter(e.target.value)} placeholder="筛选已加载的提交标题或摘要"/></div>
       <span aria-live="polite" className={styles.muted}>{copy||'最近 '+commits.length+' 条记录'}</span>
       <div className={styles.fileList}>{matchingCommits?.map(c=><div key={c.oid} className={styles.commit}>
         <strong>{c.subject}</strong><p><code title={c.oid}>{c.oid.slice(0,12)}</code> · {time(c.at)}<button className={styles.copy} onClick={()=>copyCommit(c.oid)}>复制提交 ID</button></p>
       </div>)}{!matchingCommits?.length&&<p>{commits.length?'没有符合筛选条件的提交。':'没有可读取的提交记录。'}</p>}</div>
    </>}
  </div>
  </div>
  {preview&&<div className={styles.preview}><h3>精确提交预览</h3><p>目标：{preview.preview.repository.target.host}/{preview.preview.repository.target.repositoryPath} · {preview.preview.repository.branch}</p><ul>{preview.preview.selected.map(x=><li key={x.path}><code>{x.path}</code> · {x.sizeBytes.toLocaleString()}字节 · {x.expectedOid?'已核验Git属性转换后的内容':'删除'}</li>)}</ul>
    <label style={{display:'block'}}>提交说明<input style={{display:'block',width:'100%',boxSizing:'border-box'}} value={message} maxLength={2000} disabled={busy||operation!==null} onChange={e=>{setMessage(e.target.value);setConfirmed(false)}}/></label>
    <label style={{display:'flex',gap:10,margin:'14px 0'}}><input type="checkbox" checked={confirmed} disabled={busy||operation!==null} onChange={e=>setConfirmed(e.target.checked)}/>我已核对所选文件、仓库与现有分支，确认创建本地commit并推送这个commit。</label>
    <button disabled={busy||inspecting||!confirmed||!message.trim()||operation!==null} onClick={publish}>提交并推送所选代码</button>
  </div>}
  {busy&&<p role="status">正在核验或执行，请等待；重复请求不会创建第二次提交。</p>}
  {error&&<p role="alert" className={styles.error}>Git操作未完成：{reasons[error]??error}。若已发起发布，请先核对已保存结果。</p>}
  {pendingId&&<p><button disabled={busy} onClick={checkOperation}>只读核对这次操作结果</button></p>}
  {workRecording&&<p>{workRecording.recorded?'本次程序结果已写入工作台账。':'Git结果已保存，工作台账入账尚未确认；不会因此重试提交或推送。'}</p>}
  {operation&&<div aria-live="polite"><h3>本次状态：{statusNames[operation.status]??operation.status}</h3><p>提交：{statusNames[operation.commit.status]??operation.commit.status} · 推送：{statusNames[operation.push.status]??operation.push.status}</p><p>本地commit：<code>{operation.commit.commitSha??'尚无已记录commit'}</code></p><p>提交开始 {time(operation.commit.startedAtUtc)} / 结束 {time(operation.commit.finishedAtUtc)} / 耗时 {operation.commit.elapsedMs??'未知'} ms</p><p>推送开始 {time(operation.push.startedAtUtc)} / 结束 {time(operation.push.finishedAtUtc)} / 耗时 {operation.push.elapsedMs??'未知'} ms</p>{operation.failureCode&&<p>原因：{operation.failureCode}。本地已形成的commit及暂存状态保持，不自动恢复或重推。</p>}<details><summary>操作身份与文件</summary><code>{operation.operationId}</code><ul>{operation.selectedFiles.map(file=><li key={file}>{file}</li>)}</ul></details></div>}
 </section>
}
