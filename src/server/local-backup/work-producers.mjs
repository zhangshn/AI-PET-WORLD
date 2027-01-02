import {runtimeWorkingDirectory,resolveRuntimePath} from '../../../scripts/lib/runtime-working-directory.mjs'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { createStore } from './store.mjs'
import { createWorkLedger, workTimestamp, validateWorkReport } from './work-ledger.mjs'
import { hash, need, fields, identity, ModuleError } from './contracts.mjs'
import { readCurrentExecutionRegistry } from '../ai-painter-current-execution-registry.mjs'
import { trainingTerminalKind, describeTrainingTerminal } from './training-work-report.mjs'
import { readSingleMapWorkEvidence } from './single-map-work-evidence.mjs'
import { createRegistryWorkConsumer } from './work-registry-consumer.mjs'
import {
  hdResearchRoot,spatialResearchRoot,independenceResearchRoot,researchEventIdentity,
  researchControllerRoot,researchSources,readResearchObservations,verifyResearchImage
} from '../ai-console/controlled-research.mjs'
import { readTrainingWorkObservation } from './training-work-observation.mjs'
import { readTwoMapPostReviewWorkEvidence } from './two-map-post-review-work-evidence.mjs'
import { validateReplayRetentionFitPackage, readReplayRetentionWorkEvidence } from './replay-retention-work-evidence.mjs'
import {createMvpAcceptanceVerifier} from './mvp-acceptance-verifier.mjs'
import {createMvpAcceptanceConsumer,MVP_CONSUMER_VERSION} from './mvp-acceptance-consumer.mjs'
import {MVP_PRODUCER,MVP_SOURCE,MVP_INDEX} from './mvp-acceptance-contracts.mjs'

const PLAN='docs/game-world-generation/CURRENT_EXECUTION_GUIDE_20260710.md'
const SPEC='docs/LOCAL_BACKUP_AND_WORK_LEDGER_SPEC.md'
const REG='.runtime/ai-painter/current-execution-registry'
const SOURCES=['ai-painter-registry-v1','git-operations-v1','backup-runs-v1','codex-records-v1','training-history-index-v1',MVP_SOURCE]
export const CODEX_REPORTERS=Object.freeze([
  Object.freeze({id:'codex-v32-transfer-2',name:'模块2｜V32继承训练接续 2',threadId:'01a2d14d-39c2-73f2-9183-29ea2bcd2e89'}),
  Object.freeze({id:'codex-v32-resume',name:'模块2｜V32继承训练接续',threadId:'01a2cfec-9c88-7c03-9b66-3f96e1cb41dd'}),
  Object.freeze({id:'codex-controller',name:'总控|工程修复、文档与集成验收',threadId:'01a23cf4-a21d-78d1-a69a-c2c7b94c6fa8'}),
  Object.freeze({id:'codex-controller-2',name:'总控|文档、调度与验收2',threadId:'01a16ccd-a67b-7ae0-b614-a0415398ae0b'}),
  Object.freeze({id:'codex-controller-149',name:'总控|原生资格工程验收',threadId:'01a27c8f-4f28-7dd1-9cb6-88065b1c773a'}),
  Object.freeze({id:'codex-migration',name:'能力迁移｜本地连续执行',threadId:'01a094ed-39ee-7e60-a949-d726cdda7e09'}),
  Object.freeze({id:'codex-training',name:'训练｜256×192质量改进',threadId:'01a094ed-39ee-7e60-a949-d7183f57a7ce'}),
  Object.freeze({id:'codex-console',name:'控制台｜状态、图像与证据',threadId:'01a07f58-6ad4-77f2-be64-5e470aee4dea'}),
  Object.freeze({id:'codex-training-interfaces',name:'训练接口｜记录与控制台闭环',threadId:'01a06c76-0c98-7e62-a132-d8035ccbdab0'}),
  Object.freeze({id:'codex-backup',name:'存储备份｜同步、手动备份与查询',threadId:'01a15f92-889e-7772-a395-e8b9e7fe4b5a'})
])
const MAX_JSON=1024*1024
const MAX_MIXED_PACKAGE_JSON=4*1024*1024
const knownReason=e=>/^[a-z][a-z0-9_]{0,159}$/.test(e?.message??'')?e.message:/^[A-Z][A-Z0-9_]{0,63}$/.test(e?.code??'')?'work_recording_'+e.code.toLowerCase():'work_recording_unavailable'
const absent=file=>{try{fs.lstatSync(file);return false}catch(e){if(e.code==='ENOENT')return true;throw e}}
const same=(a,b)=>resolveRuntimePath(a).toLowerCase()===resolveRuntimePath(b).toLowerCase()
const contextKey=Symbol.for('ai-pet-world.local-work-recording.context.v1')
const implementationVersion='mvp-acceptance-ledger-136-v1'
function fixtureScope(root) {
  const real=fs.realpathSync(root)
  need(same(path.dirname(real),fs.realpathSync(os.tmpdir()))&&/^local-backup-work-[A-Za-z0-9]+$/.test(path.basename(real)),'work_fixture_scope_required',409)
  need(fs.readFileSync(path.join(real,'.local-work-private-fixture'),'utf8')==='local-work-test-only','work_fixture_marker_required',409)
  return real
}
function buildContext(projectRoot, providedStore, testReader, privateFixture, testQualification) {
  projectRoot=fs.realpathSync(projectRoot)
  const runtime=fs.realpathSync(path.join(projectRoot,'.runtime'))
  if(!privateFixture) {
    const expected=resolveRuntimePath(process.env.AI_PET_WORLD_DATA_ROOT??(process.platform==='win32'?'D:/AI-PET-WORLD-DATA':path.join(projectRoot,'.ai-pet-world-data')),'hot/runtime')
    need(same(runtime,fs.realpathSync(expected)),'runtime_mapping_conflict',409)
  }
  const moduleRoot=path.join(runtime,'local-backup'),stateRoot=path.join(moduleRoot,'work-recording')
  const store=providedStore??createStore(moduleRoot)
  function physical(logical) {
    need(typeof logical==='string'&&logical.length<=512&&!logical.includes('\\')&&!logical.startsWith('/')&&!/[:\0]/.test(logical)&&logical.split('/').every(x=>x&&x!=='.'&&x!=='..'),'work_evidence_path_invalid',409)
    const inRuntime=logical.startsWith('.runtime/')
    const base=inRuntime?runtime:projectRoot,parts=(inRuntime?logical.slice(9):logical).split('/')
    let cursor=base
    for(const part of parts) {
      cursor=path.join(cursor,part)
      const s=fs.lstatSync(cursor)
      need(!s.isSymbolicLink()&&same(fs.realpathSync(cursor),cursor)&&(s.isDirectory()||(s.isFile()&&s.nlink===1)),'work_evidence_boundary',409)
    }
    return cursor
  }
  function read(logical,expected=null,max=MAX_JSON) {
    const file=physical(logical),before=fs.lstatSync(file,{bigint:true})
    const mixedSource=/^\.runtime\/ai-painter\/learning-capacity-experiments\/[A-Za-z0-9-]+\/package\.json$/.test(logical)
    const programSnapshot=/^\.runtime\/local-backup\/work-recording\/evidence\/program\/[a-f0-9]{64}\.json$/.test(logical)
    const extended=max===MAX_JSON&&/^[a-f0-9]{64}$/.test(expected??'')&&(mixedSource||programSnapshot)
    const ceiling=extended?MAX_MIXED_PACKAGE_JSON:max
    need(before.isFile()&&before.size<=ceiling,'work_evidence_limit',409)
    const bytes=fs.readFileSync(file),after=fs.lstatSync(file,{bigint:true}),sha256=hash(bytes)
    need(before.ino===after.ino&&before.dev===after.dev&&before.size===after.size&&before.mtimeNs===after.mtimeNs,'work_evidence_changed',409)
    if(expected!==null)need(sha256===expected,'work_evidence_sha_conflict',409)
    let value
    try{value=JSON.parse(bytes.toString('utf8'))}catch{throw new ModuleError('work_evidence_json_invalid',409)}
    if(bytes.length>max){
      const legacyMixed=value.schemaVersion==='mixed-train-rehearsal-package-v1'
        &&Array.isArray(value.selectedSampleIds)&&value.selectedSampleIds.length===48
        &&new Set(value.selectedSampleIds).size===48
        &&value.training?.pairs===448&&value.qualificationGranted===false
        &&typeof value.experimentIdentity==='string'
        &&value.outputRoot==='.runtime/ai-painter/learning-capacity-experiments/'+value.experimentIdentity
        &&(programSnapshot||logical===value.outputRoot+'/package.json')
      let replayMixed=false
      if(value.schemaVersion==='replay-retention-fit-package-v1'&&['mixed','balanced','balanced-boundary'].includes(value.arm)&&(programSnapshot||logical===value.outputRoot+'/package.json')){
        try{validateReplayRetentionFitPackage(value,read);replayMixed=true}catch{/* Exact versioned exception must fail closed. */}
      }
      need(extended&&(legacyMixed||replayMixed),'work_large_package_identity_invalid',409)
      if(programSnapshot)need(path.basename(logical)===expected+'.json','work_snapshot_digest_name_conflict',409)
    }
    return {logicalPath:logical,sha256,bytes,value}
  }
  function ensureDirectory(directory) {
    need(same(path.dirname(stateRoot),moduleRoot),'work_state_scope_invalid',409)
    const relative=path.relative(moduleRoot,directory)
    need(relative&&!relative.startsWith('..')&&!path.isAbsolute(relative),'work_state_scope_invalid',409)
    let cursor=moduleRoot
    for(const part of relative.split(path.sep)) {
      cursor=path.join(cursor,part)
      if(absent(cursor))fs.mkdirSync(cursor)
      const s=fs.lstatSync(cursor);need(s.isDirectory()&&!s.isSymbolicLink(),'work_state_boundary',409)
    }
  }
  function put(file,value) {
    ensureDirectory(path.dirname(file))
    const bytes=Buffer.from(JSON.stringify(value)+'\n')
    need(bytes.length<=64*1024,'work_state_limit',409)
    const temporary=file+'.'+randomUUID()+'.next'
    fs.writeFileSync(temporary,bytes,{flag:'wx'})
    if(!absent(file)){const s=fs.lstatSync(file);need(s.isFile()&&!s.isSymbolicLink()&&s.nlink===1,'work_state_boundary',409)}
    fs.renameSync(temporary,file)
  }
  function getState(id) {
    need(SOURCES.includes(id),'work_source_unknown')
    const file=path.join(stateRoot,'sources',id+'.json')
    if(absent(file))return {sourceId:id,status:'not_connected',reasonCode:'producer_not_started',cursor:0,liveCursor:null,coverage:{complete:false}}
    const logical='.runtime/local-backup/work-recording/sources/'+id+'.json'
    const envelope=read(logical).value
    need(envelope.sha256===hash(envelope.value),'work_state_integrity_conflict',409)
    return envelope.value
  }
  function saveState(id,value) {
    const previous=getState(id)
    // A slower duplicate runtime cannot intentionally rewind persisted cursors.
    const next={...previous,...value,sourceId:id,cursor:Math.max(previous.cursor??0,value.cursor??0),
      liveCursor:value.liveCursor===undefined?(previous.liveCursor??null):value.liveCursor===null?(previous.liveCursor??null):Math.max(previous.liveCursor??0,value.liveCursor),
      updatedAtUtc:new Date().toISOString()}
    put(path.join(stateRoot,'sources',id+'.json'),{value:next,sha256:hash(next)})
    return next
  }
  function failure(sourceId,error) {
    const reasonCode=knownReason(error)
    const relative=typeof error?.path==='string'?path.relative(runtime,error.path):null
    const diagnostic={errorName:typeof error?.name==='string'?error.name.slice(0,80):null,errorCode:typeof error?.code==='string'?error.code.slice(0,80):null,logicalPath:relative&&!relative.startsWith('..')&&!path.isAbsolute(relative)?'.runtime/'+relative.replaceAll('\\','/'):null}
    try{put(path.join(stateRoot,'failures',sourceId+'-'+randomUUID()+'.json'),{schemaVersion:'local_work_recording_failure_v1',sourceId,reasonCode,diagnostic,recordedAtUtc:new Date().toISOString(),businessRetried:false})}catch{/* Original business outcome never depends on this secondary receipt. */}
    try{saveState(sourceId,{status:'stale',reasonCode,coverage:{...getState(sourceId).coverage,complete:false}})}catch{/* An unavailable store remains unavailable, never fake an empty day. */}
    return {recorded:false,replayed:false,eventIds:[],reasonCode}
  }
  function planReference(moduleId) {
    const bytes=fs.readFileSync(path.join(projectRoot,PLAN))
    return {authorityPath:PLAN,documentVersion:null,documentSha256:hash(bytes),moduleOrRequirementId:moduleId==='local-backup'?'module-9':moduleId==='capability-migration'?'module-3':moduleId==='ai-console'?'module-8':'module-2'}
  }
  function verifyPlan(p) {
    try {
      need([PLAN,SPEC].includes(p.authorityPath)&&/^[a-f0-9]{64}$/.test(p.documentSha256),'work_plan_path_invalid')
      const bytes=fs.readFileSync(physical(p.authorityPath))
      if(hash(bytes)!==p.documentSha256)return false
      if(p.documentVersion!==null&&!bytes.toString('utf8').includes(p.documentVersion))return false
      if(p.authorityPath===PLAN)return /^module-[1-9][0-9]*$/.test(p.moduleOrRequirementId)&&new RegExp('\\| '+p.moduleOrRequirementId.slice(7)+' \\|').test(bytes.toString('utf8'))
      return typeof p.moduleOrRequirementId==='string'&&bytes.toString('utf8').includes(p.moduleOrRequirementId)
    }catch{return false}
  }
  function verifyEvidence(e) {
    try {
      need(e.logicalPath.startsWith('.runtime/ai-painter/')||e.logicalPath.startsWith('.runtime/local-backup/'),'work_evidence_scope_invalid')
      need(!/(?:^|\/)(?:\.env[^/]*|[^/]*(?:credential|cookie|csrf|secret)[^/]*)$/i.test(e.logicalPath),'work_evidence_secret_refused')
      read(e.logicalPath,e.sha256);return true
    }catch{return false}
  }
  const producer=(id,sourceCategory,reporter)=>Object.freeze({id,sourceCategory,reporter,canAccept:false,allowUnresolvedPlan:true,verifyEvidence,verifyPlan})
  const producers={registry:producer('ai-painter-work-v1','local_program',{id:'local-ai-painter',name:'本地训练与审核程序',threadId:null}),git:producer('local-git-work-v1','local_program',{id:'local-git-service',name:'本地 Git 操作程序',threadId:null}),backup:producer('local-backup-work-v1','local_program',{id:'local-backup-service',name:'本地备份程序',threadId:null})}
  const codexProducers=Object.fromEntries(CODEX_REPORTERS.map(r=>[r.id,producer('codex-work-'+r.id,'codex',r)]))
  const mvpVerifier=createMvpAcceptanceVerifier({read,projectRoot})
  const mvpProducer=Object.freeze({...producer(MVP_PRODUCER,'local_program',{id:'local-mvp-verifier',name:'本地验收证据验证程序',threadId:null}),canAccept:true,verifyAcceptanceFact:mvpVerifier.verifyStored})
  const allProducers=[...Object.values(producers),...Object.values(codexProducers),mvpProducer]
  function readCoverage({date=null}={}) {
    const sources=SOURCES.map(id=>{try{return getState(id)}catch(e){return {sourceId:id,status:'stale',reasonCode:knownReason(e),coverage:{complete:false}}}})
    const reportDate=date??new Date(Date.now()+28800000).toISOString().slice(0,10)
    const registeredReporters=CODEX_REPORTERS.map(reporter=>{try{const logical='.runtime/local-backup/work-recording/reporters/'+reporter.id+'/'+reportDate+'.json';const file=path.join(runtime,logical.slice(9));if(absent(file))return {...reporter,coverageStatus:'no_report_recorded',knownReportCount:null,reasonCode:'not_reported_is_not_zero_work'};const v=read(logical).value;return {...reporter,coverageStatus:'reported_partial',knownReportCount:v.eventIds.length,lastReceivedAtUtc:v.lastReceivedAtUtc}}catch{return {...reporter,coverageStatus:'unknown',knownReportCount:null,reasonCode:'reporter_state_unreadable'}}})
    return {complete:false,producerCount:allProducers.length,sources,registeredReporters,reportDate,
      missingCapabilities:['complete_all_day_history','independent_machine_acceptance','machine_validation_reports','production_backup_execution','training_history_index_source'],
      note:'Counts describe recorded known events only; source gaps are not zero work.'}
  }
  const ledger=createWorkLedger(store,allProducers,{readCoverage})
  function snapshot(readResult,kind) {
    const logical='.runtime/local-backup/work-recording/evidence/'+kind+'/'+readResult.sha256+'.json'
    const file=path.join(runtime,logical.slice(9))
    ensureDirectory(path.dirname(file))
    if(absent(file))fs.writeFileSync(file,readResult.bytes,{flag:'wx'})
    else {const stat=fs.lstatSync(file);need(stat.isFile()&&!stat.isSymbolicLink()&&stat.nlink===1,'work_snapshot_boundary',409);need(hash(fs.readFileSync(file))===readResult.sha256,'work_snapshot_conflict',409)}
    return {logicalPath:logical,sha256:readResult.sha256}
  }
  const baseEvent=(eventId,moduleId,taskId,runId,eventKind,executionResult)=>({
    eventId,moduleId,taskId,runId,eventKind,executionResult,validationStatus:'unknown',acceptanceStatus:'unknown',
    evidenceReferences:[],originalStartedAtUtc:null,originalFinishedAtUtc:null,monotonicElapsedMs:null,originalEventAtUtc:null,planReference:null,
    title:'',completedText:'',nextStepsText:'',reasonCode:null
  })
  function describeSource(input) {
    return {title:input.title,objective:'记录原程序真实保存的'+input.title,reason:'自动归集工作事实；不要求用户填写日报，也不改变原业务结果。',actions:['读取固定来源绑定并核对实际字节摘要。','保留原始起止时间和实际耗时；缺失项保持未知。'],changes:input.evidenceReferences.map(e=>({path:e.logicalPath,description:'保存或引用本次来源证据；不改写原训练、Git或备份产物。'})),checks:[{command:null,status:'passed',description:'本地来源与摘要核验通过；不是重新运行原业务或签发机器验收。'},{command:null,status:'not_run',description:'本台账未执行训练、Git提交推送或真实备份。'}],results:[input.completedText||input.title,'原执行结果：'+input.executionResult+'；机器验证与验收未从执行结束推导。'],issues:[input.reasonCode??'全日历史、独立机器验收及未接入来源仍有明确覆盖缺口。'],nextSteps:['根据原始证据处理后续工作；本建议不是执行授权。'],planComparison:'关联唯一模块计划表的真实字节摘要；不补造历史计划版本或改变正式范围。'}
  }
  function appendSource(producer,input) {
    const previous=ledger.find(input.eventId)
    if(previous)return {recorded:true,replayed:true,eventIds:[input.eventId]}
    input.planReference??=planReference(input.moduleId)
    input.reporter=producer.reporter
    input.workReport??=describeSource(input)
    const result=ledger.appendProduced(producer,input)
    return {recorded:true,replayed:result.replayed,eventIds:[input.eventId]}
  }
  // One immutable slot. Only the original program can verify its signature,
  // phase receipts and owner. The read-only join binds its status to this event.
  const qualificationRoot='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-support-structure-v30-qualification-independent'
  const attemptFile=qualificationRoot+'/attempt.sqlite'
  function fixedWatchTarget(logical) {
    let directory=path.posix.dirname(logical),next=path.posix.basename(logical)
    while(absent(path.join(runtime,directory.slice(9)))) {
      if(directory==='.runtime/ai-painter')return null
      next=path.posix.basename(directory)
      directory=path.posix.dirname(directory)
    }
    const target=physical(directory)
    need(fs.lstatSync(target).isDirectory(),'work_watch_boundary',409)
    return {directory:target,next}
  }
  const qualificationWatchTarget=()=>fixedWatchTarget(attemptFile)
  const researchWatchTargets=researchSources.map(source=>()=>fixedWatchTarget(source))
  function qualificationTerminal() {
    if(absent(path.join(runtime,attemptFile.slice(9)))){
      // A missing database after issuance, even before the first delivery,
      // must never be mistaken for a clean preflight with no attempt.
      for(const marker of [qualificationRoot+'/issue.json',qualificationRoot+'/claim.json',
        '.runtime/ai-painter/machine-keys/native-stage0-qualification-v1/independent-issue.json']){
        need(absent(path.join(runtime,marker.slice(9))),'qualification_terminal_missing',409)
      }
      return null
    }
    for(const suffix of ['-journal','-wal','-shm']){
      if(!absent(path.join(runtime,attemptFile.slice(9)+suffix)))physical(attemptFile+suffix)
    }
    const db=new DatabaseSync(physical(attemptFile),{readOnly:true})
    try{
      db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF')
      if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='attempt'").get())return null
      const rows=db.prepare("SELECT a.id,a.state,e.utc,substr(e.body,1,1048577) body FROM attempt a LEFT JOIN events e ON e.kind='terminal' WHERE a.slot=1 LIMIT 2").all()
      if(!rows.length)return null
      const [r]=rows
      need(rows.length===1,'qualification_ambiguous_source',409)
      if(!r.body&&['issued','running','stopping'].includes(r.state))return null
      need(r.body&&Buffer.byteLength(r.body)<=MAX_JSON&&JSON.parse(r.body).state===r.state,'qualification_terminal_unavailable',409)
      return {id:r.id,state:r.state,at:workTimestamp(r.utc),sha256:hash(r.body)}
    }finally{db.close()}
  }
  function qualificationFailure(error){
    const reasonCode=knownReason(error)
    try{
      const prior=getState('ai-painter-registry-v1').qualificationDelivery
      if(prior?.reasonCode!==reasonCode)saveState('ai-painter-registry-v1',{qualificationDelivery:{eventId:prior?.eventId??null,reasonCode}})
    }catch{/* This optional receipt must not mark the registry or its other sources stale. */}
    return {recorded:false,eventIds:[],reasonCode}
  }
  async function observeNativeQualification(){
    const source=qualificationTerminal()
    const prior=getState('ai-painter-registry-v1').qualificationDelivery
    if(!source){
      need(!prior?.eventId,'qualification_terminal_missing',409)
      return null
    }
    const {qualificationView,qualificationTask,qualificationRequest,readNativeQualificationForWork}=await import('./native-stage0-training-progress.mjs')
    const raw=await (privateFixture?testQualification:readNativeQualificationForWork)(projectRoot)
    need(raw?.taskId===qualificationTask&&raw.requestId===qualificationRequest&&raw.id===source.id&&
      raw.state===source.state&&raw.terminalAt===source.at&&raw.terminalSha256===source.sha256&&
      hash(qualificationTerminal())===hash(source),'qualification_source_conflict',409)
    // Preflight, current worker, historical heartbeat and window are volatile.
    const q=qualificationView({...raw,preflight:null,worker:null,historicalMismatch:undefined,windowState:undefined})
    const outcome={completed:'succeeded',failed_closed:'failed',stopped:'interrupted',interrupted:'interrupted'}
    need(q&&Object.hasOwn(outcome,q.state),'qualification_terminal_refused',409)
    const eventId='program-native-qualification-'+hash([q.taskId,q.requestId,q.id])
    need(!prior?.eventId||prior.eventId===eventId,'qualification_attempt_conflict',409)
    const {taskId,requestId,id,state,phase,added,consumed,checkpointAccepted,accepted,restored,stopRequestedAt,cleanup,exited,trainingGranted}=q
    const bytes=Buffer.from(JSON.stringify({source:attemptFile,terminal:source,qualification:{taskId,requestId,id,state,phase,added,
      consumed,checkpointAccepted,accepted,restored,stopRequestedAt,cleanup,exited,trainingGranted}}))
    const sha256=hash(bytes),previous=ledger.find(eventId)
    if(previous){
      need(previous.evidenceReferences.length===1&&previous.evidenceReferences[0].sha256===sha256&&
        verifyEvidence(previous.evidenceReferences[0]),'qualification_evidence_conflict',409)
    }
    const input=baseEvent(eventId,'ai-painter',q.taskId,q.id,'execution_finished',outcome[q.state])
    Object.assign(input,{title:'原生 Stage0 独立资格终态',completedText:q.summary,originalEventAtUtc:source.at,
      reasonCode:q.state==='completed'?null:'qualification_'+q.state,sourceReference:{kind:'qualification_terminal',originId:q.id,revision:null},
      evidenceReferences:[snapshot({bytes,sha256},'program')]})
    const saved=appendSource(producers.registry,input)
    if(prior?.eventId!==eventId||prior.reasonCode)saveState('ai-painter-registry-v1',{qualificationDelivery:{eventId,reasonCode:null}})
    return saved
  }
  // Independent program results share the existing producer and ledger. They
  // never advance the training registry cursor or any validation decision.
  const researchState=()=>getState('ai-painter-registry-v1').researchDelivery
  function saveResearch(receipts,reasonCode){
    const current=researchState()
    const next={receipts,reasonCode}
    if(!current&&!reasonCode&&!Object.keys(receipts).length)return
    if(hash(current??null)!==hash(next))saveState('ai-painter-registry-v1',{researchDelivery:next})
  }
  function researchFailure(error){
    try{saveResearch(researchState()?.receipts??{},knownReason(error))}catch{/* The main observer stays independent. */}
  }
  function observeResearch(){
    const source=readResearchObservations(projectRoot)
    const receipts={...researchState()?.receipts}
    const eventIds=[]
    let reasonCode=source?.reasonCode??null,replayed=true
    for(const [runId] of Object.entries(receipts)){
      if(!source?.records.some(row=>row.runId===runId&&row.terminal))reasonCode??='research_terminal_missing'
    }
    for(const row of source?.records??[]){
      if(!row.terminal)continue
      try{
        const {runId,kind,status,terminal}=row
        const eventId='program-research-'+hash([source.taskId,kind,runId])
        const original=read(terminal.path,terminal.sha256)
        need(!receipts[runId]||receipts[runId]===terminal.sha256,'research_terminal_conflict',409)
        const previous=ledger.find(eventId)
        if(previous){
          need(previous.evidenceReferences.length===1&&previous.evidenceReferences[0].sha256===terminal.sha256&&
            verifyEvidence(previous.evidenceReferences[0]),'research_event_conflict',409)
        }else{
          for(const image of row.images)verifyResearchImage(projectRoot,image)
          const result={completed:'succeeded',failed_closed:'failed',stopped:'interrupted',blocked:'blocked'}[status]
          const {armTitle,independent,successor,tracksUpdates,mode}=researchEventIdentity(runId)
          const completion=successor&&tracksUpdates&&status==='completed'?
            mode==='observe'?' · 冻结观察完成':row.metrics.续段==='未执行'?' · 首段完成 · 续段未执行':' · 两段完成':''
          const title={research:'受控研究实验',offline_diagnostic:'离线诊断',historical_failure_review:'历史故障复核',
            research_arm:armTitle,research_evaluation:'研究实际评价'}[kind]+completion+' · '+runId
          const input=baseEvent(eventId,'ai-painter',source.taskId,runId,'execution_finished',result)
          const counters=tracksUpdates?
            ' · 确认 D / G '+(row.metrics.D??'未知')+' / '+(row.metrics.G??'未知'):''
          const modeText=mode?' · 模式 '+{single:'单路',paired:'双路',observe:'冻结观察'}[mode]:''
          const charges=mode&&tracksUpdates?
            ' · 专项累计 D / G '+(row.metrics.累计D??'未知')+' / '+(row.metrics.累计G??'未知')+
            ' · 未知更新 '+row.metrics.未知更新+
            ' · 专项剩余 D / G '+(row.metrics.剩余D??'未知')+' / '+(row.metrics.剩余G??'未知'):''
          const countLabel=independent?' · 本轮新增完整更新对 ':' · 完整更新对 '
          const origin=independent?' · 模型 '+row.modelVersion+' · 实验包 '+row.metrics.实验包+
            ' · 实验组 '+row.metrics.实验组+' · B 第 10 对父断点 '+row.metrics.父断点:''
          const cursor=independent&&armTitle?' · 含继承的累计对数 '+(row.metrics.累计对数??(status==='blocked'?'未派发':'未知')):''
          const stage=successor&&tracksUpdates?
            ' · '+(armTitle||mode&&mode!=='paired'?'':'两组共同')+'已达深度 / 计划深度 '+(row.metrics.已达深度??(status==='blocked'?'未派发':'未知'))+
            ' / '+row.metrics.计划深度+' · 续段'+row.metrics.续段:''
          const stop=successor&&row.metrics.停止原因?' · 停止原因 '+row.metrics.停止原因:''
          const finding=successor&&row.metrics.结论?' · 结论 '+row.metrics.结论:''
          const text=title+' · '+row.phase+' · '+status+countLabel+(row.updates??'未知')+' / '+(row.budget??'未知')+
            counters+modeText+charges+origin+cursor+stage+stop+finding
          Object.assign(input,{title,completedText:text+'。不计入正式训练或独立 GPU 资格。',originalEventAtUtc:row.updatedAtUtc,
            originalStartedAtUtc:row.startedAtUtc,monotonicElapsedMs:row.elapsedSeconds===null?null:row.elapsedSeconds*1000,
            reasonCode:status==='completed'?null:'research_'+status,sourceReference:{kind,originId:runId,revision:null},
            evidenceReferences:[snapshot(original,'program')]})
          const saved=appendSource(producers.registry,input)
          replayed&&=saved.replayed
        }
        receipts[runId]=terminal.sha256
        eventIds.push(eventId)
      }catch(error){reasonCode??=knownReason(error)}
    }
    saveResearch(receipts,reasonCode)
    return {recorded:eventIds.length>0,replayed:replayed&&eventIds.length>0,eventIds,reasonCode}
  }
  function nativeTiming(terminal,readResult) {
    if(terminal.workerExecutionTiming?.path) {
      const v=read(terminal.workerExecutionTiming.path,terminal.workerExecutionTiming.sha256).value
      need(v.runId===terminal.runId&&v.packageId===terminal.packageId&&v.executionPackage?.sha256===terminal.executionPackage?.sha256,'work_timing_identity_conflict',409)
      return {originalStartedAtUtc:v.startedAtUtc??null,originalFinishedAtUtc:v.endedAtUtc??null,
        monotonicElapsedMs:Number.isFinite(v.elapsedSeconds)?v.elapsedSeconds*1000:null,originalEventAtUtc:terminal.recordedAtUtc??v.endedAtUtc??null}
    }
    if(terminal.nativeOwnedReceipt?.path) {
      const receipt=read(terminal.nativeOwnedReceipt.path,terminal.nativeOwnedReceipt.sha256).value
      const proof=receipt.proof??{}
      return {originalStartedAtUtc:proof.startedAtUtc??null,originalFinishedAtUtc:proof.endedAtUtc??null,
        monotonicElapsedMs:Number.isFinite(proof.elapsedMs)?proof.elapsedMs:null,originalEventAtUtc:proof.endedAtUtc??null}
    }
    void readResult
    return {originalEventAtUtc:terminal.recordedAtUtc??null}
  }
  function terminalEvent(binding,snapshotValue) {
    if(!binding?.path||!binding.sha256)return null
    need(binding.path.startsWith('.runtime/ai-painter/'),'work_terminal_scope_invalid',409)
    const original=read(binding.path,binding.sha256),v=original.value,schema=v.schema??v.schemaVersion
    // These two controller artifacts are registry markers. The fixed
    // observation delivers the immutable program event (including its Run).
    const researchRoot=researchControllerRoot(snapshotValue.runId)
    if(researchRoot&&v.runId===snapshotValue.runId&&
      snapshotValue.taskKind==='bounded_train_only_learning_capacity_experiment'){
      const {successor}=researchEventIdentity(snapshotValue.runId)
      if(binding.path===researchRoot+'/cpu/result.json'&&v.phase==='cpu'&&v.status==='research_inputs_verified'&&
        v.prepared===true&&v.cuda===false&&Number.isSafeInteger(v.forwards)&&
        (successor?v.executionState==='completed'&&v.checkedReload===true&&v.forwards>0:
          [hdResearchRoot,spatialResearchRoot,independenceResearchRoot].includes(researchRoot)?v.forwards>=0:v.forwards===0))return null
      if(binding.path===researchRoot+'/terminal.json'&&v.record?.kind==='research'&&v.record.runId===v.runId&&
        v.record.status===v.status&&v.trainingGranted===false&&
        (successor?v.executionState===v.status&&['completed','failed_closed','blocked','stopped'].includes(v.status):
          ['completed','failed_closed'].includes(v.status)))return null
    }
    const replay=readReplayRetentionWorkEvidence({terminal:v,read})
    if(replay) {
      const eventId='program-replay-retention-review-v1-'+hash([binding.path,binding.sha256])
      if(ledger.find(eventId))return {recorded:true,replayed:true,eventIds:[eventId]}
      const input=baseEvent(eventId,'ai-painter','review-'+v.runId,v.runId,'execution_finished',replay.executionResult)
      Object.assign(input,{title:'本地56样本对照审核（执行、绝对审核与相对保持分列）',originalEventAtUtc:v.recordedAtUtc??null,
        originalStartedAtUtc:replay.clock.startedAtUtc,originalFinishedAtUtc:replay.clock.finishedAtUtc,
        monotonicElapsedMs:replay.clock.elapsedSeconds===null?null:replay.clock.elapsedSeconds*1000,
        reasonCode:replay.executionResult==='failed'?'replay_retention_review_execution_failed':replay.absoluteOutcome==='failed'?'replay_retention_absolute_failed':null,
        sourceReference:{kind:'review_terminal',originId:v.runId,revision:null},
        evidenceReferences:[original,replay.pkg,replay.source,...(replay.report?[replay.report]:[]),...(replay.inference?[replay.inference]:[])].map(r=>snapshot(r,'program'))})
      input.workReport={title:input.title,objective:'记录48份train及8份已暴露开发验证的同父权重对照审核，不授予正式资格。',reason:'执行成功、原有绝对审核失败及相对保持是三个结论，必须独立留档。',
        actions:['只读核验当前终态、执行包、来源、冻结政策、分片观察及112份逐图审计的显式SHA链。','事件仅引用有界summary与manifest；不把56图数据复制进工作正文，不重新推理。'],changes:[],
        checks:[{command:'既有本地56样本审核终态读取',status:replay.executionResult==='succeeded'?'passed':'failed',description:'仅表示原审核执行结果与记录链；不等于绝对画质、保留能力或正式资格通过。'},{command:null,status:'not_run',description:'台账未执行GPU、模型前向、训练、像素重审或旧报告数值复算。'}],
        results:['来源训练Run：'+v.sourceRunId+'；arm：'+replay.arm,'执行结果：'+replay.executionResult,'绝对审核：'+replay.absoluteOutcome,'相对保持／建议：'+replay.relativeOutcome,
          '候选绝对失败样本数：'+(replay.failedSamples??'未知'),'计时范围：'+(replay.clock.scope??'原失败未保存单调范围，保持未知')],
        issues:['旧079／086浮点数值未由ledger重新审核；仅沿冻结policy引用及本次worker、观察与审计记录核对来源。','相对改善不覆盖原绝对失败；模型资格、Stage4及Runtime均未授予。',...(replay.executionResult==='failed'?['原审核执行失败，绝对与相对结论保持unknown；不补造缺失观察或计时。']:[])],
        nextSteps:['按已保存结论由本地流程或总控另记下一步；此记录不启动新训练、恢复或发布。'],planComparison:'唯一模块计划2的091诊断审核事实；不改变阈值、原失败、数据用途或授权范围。'}
      return appendSource(producers.registry,input)
    }
    const postReview=readTwoMapPostReviewWorkEvidence({terminal:v,read})
    if(postReview) {
      const eventId='program-post-review-v1-'+hash([binding.path,binding.sha256])
      if(ledger.find(eventId))return {recorded:true,replayed:true,eventIds:[eventId]}
      const input=baseEvent(eventId,'ai-painter','review-'+v.runId,v.runId,'execution_finished',postReview.executionResult)
      Object.assign(input,{title:'本地训练后视觉审核（执行与画质分别记录）',originalEventAtUtc:v.recordedAtUtc,
        originalStartedAtUtc:v.startedAtUtc??null,originalFinishedAtUtc:v.recordedAtUtc,
        monotonicElapsedMs:Number.isFinite(v.elapsedSeconds)?v.elapsedSeconds*1000:null,
        reasonCode:v.visualOutcome==='failed'?'visual_review_failed':postReview.executionResult==='failed'?'review_execution_failed':null,
        sourceReference:{kind:'review_terminal',originId:v.runId,revision:null},
        evidenceReferences:[original,postReview.pkg,postReview.source,...(postReview.report?[postReview.report]:[])].map(r=>snapshot(r,'program'))})
      input.workReport={title:input.title,objective:'读取已完成训练的权重，独立检查两张固定训练图和八张验证图。',reason:'训练完成不代表画质通过；后继只读审核独立留档。',
        actions:['核验来源绑定并执行有界只读推理和视觉组件审核。'],changes:[],
        checks:[{command:'本地训练后视觉审核',status:postReview.executionResult==='succeeded'?'passed':'failed',description:'表示审核执行状态；画质结论另列。'}],
        results:['来源训练Run：'+v.sourceRunId,'画质分项结论：'+v.visualOutcome,'失败样本数：'+(postReview.failedSamples??'未知'),'未授予正式资格，未启动下一轮训练。'],
        issues:postReview.issueCodes,nextSteps:['按真实失败项核对对象范围及跨图表现；没有自动重训。'],planComparison:'模块2的训练后只读审核；原训练终态保持。'}
      return appendSource(producers.registry,input)
    }
    const observed=readTrainingWorkObservation({terminal:v,registry:snapshotValue,read})
    if(observed) {
      const runId=v.runId;identity(runId)
      const eventId='program-observation-v1-'+hash([binding.path,binding.sha256])
      if(ledger.find(eventId))return {recorded:true,replayed:true,eventIds:[eventId]}
      const kind={type:'training',result:observed.completed?'succeeded':'failed'}
      const input=baseEvent(eventId,'ai-painter','training-'+runId,runId,'execution_finished',kind.result)
      const timing=observed.value?.workerTiming??observed.interruptedTiming
      Object.assign(input,{title:'本地训练执行结果（资格另列）',originalEventAtUtc:v.recordedAtUtc??null,
        originalStartedAtUtc:timing?.startedAtUtc??null,originalFinishedAtUtc:timing?.endedAtUtc??null,
        monotonicElapsedMs:Number.isFinite(timing?.elapsedSeconds)?timing.elapsedSeconds*1000:null,
        completedText:'按统一观测合同接收本地终态；模型资格与观测完整度分别记录。',
        reasonCode:observed.gap??(observed.completed?null:v.status),sourceReference:{kind:'training_terminal',originId:runId,revision:null},
        evidenceReferences:[original,observed.pkg,...(observed.observation?[observed.observation]:[])].map(r=>snapshot(r,'program'))})
      input.workReport=describeTrainingTerminal({input,terminal:{...v,optimizerSteps:observed.value?.optimizerSteps},kind,
        supplementGaps:observed.gap?[observed.gap]:[]})
      input.workReport.results.push('计时范围：'+(timing?.scope??'未记录；不推算'),
        '观测制品登记数：'+(observed.value?.artifacts.length??'未知')+'；工作事件不代替逐图片字节核验或模型审核。')
      return appendSource(producers.registry,input)
    }
    const single=readSingleMapWorkEvidence({terminal:v,binding,registry:snapshotValue,read,need})
    if(single) {
      const runId=v.runId;identity(runId)
      const eventId='program-single-map-v1-'+hash([binding.path,binding.sha256])
      if(ledger.find(eventId))return {recorded:true,replayed:true,eventIds:[eventId]}
      const kind={type:'training',result:single.completed?'succeeded':'failed'}
      const input=baseEvent(eventId,'ai-painter','training-'+runId,runId,'execution_finished',kind.result)
      Object.assign(input,{title:single.completed?'单图训练执行完成（未授予画质资格）':'单图训练失败关闭',
        originalEventAtUtc:v.recordedAtUtc,originalFinishedAtUtc:v.recordedAtUtc,
        // The worker monotonic interval is not the controller start/end interval.
        monotonicElapsedMs:null,completedText:'固定训练样本的实验结果已保存；训练输出和逐步指标可在控制台训练历史按Run查看。',
        reasonCode:single.completed?null:v.status,sourceReference:{kind:'training_terminal',originId:runId,revision:null},
        evidenceReferences:[original,single.capsule,single.pkg,single.result].map(r=>snapshot(r,'program'))})
      input.workReport=describeTrainingTerminal({input,terminal:{...v,optimizerSteps:single.steps,checkpointReloadVerified:single.checkpointReloadExact},kind})
      input.workReport.results.push('实验worker原始单调耗时：'+single.elapsedSeconds+'秒；不冒充控制器全程耗时。',
        '优化器初始化原记录：'+single.optimizerInitialization+'；只表示固定训练样本拟合，不证明验证集迁移。')
      return appendSource(producers.registry,input)
    }
    const kind=trainingTerminalKind(v)
    if(!kind)return {unsupported:true,schema:schema??'unknown'}
    const {type,result,title}=kind
    const runId=v.runId??binding.runId;identity(runId)
    need(v.runId===runId&&v.packageId&&(!binding.runId||binding.runId===runId),'work_terminal_identity_conflict',409)
    need(v.executionPackage?.path?.startsWith('.runtime/ai-painter/')&&/^[a-f0-9]{64}$/.test(v.executionPackage.sha256),'work_terminal_package_missing',409)
    const executionPackage=read(v.executionPackage.path,v.executionPackage.sha256).value
    need(executionPackage.schemaVersion==='ai-painter-autonomous-closed-loop-package-v1'&&executionPackage.packageIdentity===v.packageId,'work_terminal_package_conflict',409)
    if(type==='review') {
      const workerBinding=kind.core?snapshotValue?.latestTrainingTerminal:v.workerTerminal
      need(workerBinding?.path?.startsWith('.runtime/ai-painter/')&&/^[a-f0-9]{64}$/.test(workerBinding.sha256),'work_review_worker_missing',409)
      const worker=read(workerBinding.path,workerBinding.sha256).value
      need(worker.runId===runId&&worker.packageId===v.packageId&&worker.executionPackage?.sha256===v.executionPackage.sha256,'work_review_worker_identity_conflict',409)
      if(kind.audit)need(worker.schema==='object-support-structure-quality-worker-terminal-v1'&&worker.status==='training_completed_review_pending'&&worker.executionState==='completed','work_review_worker_not_completed',409)
    }
    // Existing events are immutable. Append a detailed version under the same
    // task/Run identity; aggregate sets deduplicate execution counts on upgrade.
    const eventId='program-detail-v2-'+hash([type,binding.path,binding.sha256])
    if(ledger.find(eventId))return {recorded:true,replayed:true,eventIds:[eventId]}
    const input=baseEvent(eventId,'ai-painter',type+'-'+runId,runId,'execution_finished',result)
    const supplementGaps=[]
    let timing={originalEventAtUtc:v.recordedAtUtc??null}
    try{timing=nativeTiming(v,original)}catch{supplementGaps.push('原始计时证据不可核对；起止与耗时保持未知，不用其他时间推算。')}
    Object.assign(input,timing,{title,completedText:type==='training'?'训练执行结果已由本地程序保存；不代表画质、Stage4或发布资格。':kind.audit?'本地审核原报告已保存；原结论与执行成功分别记录，不授予能力资格。':'保留原始审核程序失败；不将其混为训练失败或视觉拒绝。',
      reasonCode:result==='failed'?v.status:null,evidenceReferences:[snapshot(original,'program')],
      sourceReference:{kind:type+'_terminal',originId:runId,revision:null}})
    const supplement=(ref,validate,label)=>{
      if(!ref){supplementGaps.push(label+'：未绑定，详细覆盖未知。');return null}
      try {
        need(ref.path?.startsWith('.runtime/ai-painter/')&&/^[a-f0-9]{64}$/.test(ref.sha256),'work_terminal_supplement_scope',409)
        const r=read(ref.path,ref.sha256);need(validate(r.value),'work_terminal_supplement_identity',409)
        input.evidenceReferences.push(snapshot(r,'program'));return r.value
      }catch{supplementGaps.push(label+'：证据缺失、超限、摘要或身份不一致；保留首错，不冒称已核对。');return null}
    }
    const preview=type==='training'?supplement(v.trainingPreviewManifest,p=>p.schemaVersion==='training-preview-diagnostic-manifest-v1'&&p.runId===runId&&p.packageId===v.packageId,'预览次错证据'):null
    const core=kind.core?v:kind.audit?supplement(v.core,c=>c.schema==='object-support-structure-machine-audit-core-v1'&&c.runId===runId&&c.packageId===v.packageId&&c.executionPackage?.sha256===v.executionPackage.sha256&&c.status===v.status,'机器审核结论'):null
    input.workReport=describeTrainingTerminal({input,terminal:v,kind,preview,core,supplementGaps})
    return appendSource(producers.registry,input)
  }
  // Historical terminal facts do not prove that an execution is still alive.
  // Only the activity-liveness failure may use this narrower durable verifier;
  // every published byte/transaction/SQLite/event binding must still agree.
  function readDurableHead(activityReason) {
    need(activityReason==='registry_active_execution_process_not_active','work_registry_unverified',409)
    const original=read(REG+'/current.json'),head=original.value
    need(head.schemaVersion==='ai-painter-current-execution-registry-v1'&&head.writerIdentity==='local_ai_capability_lifecycle_orchestrator'&&Number.isSafeInteger(head.registryRevision)&&head.registryRevision>0&&Number.isSafeInteger(head.eventSequence)&&head.eventSequence>0,'work_registry_head_invalid',409)
    identity(head.transactionId)
    const tx=read(REG+'/transactions/'+head.transactionId+'/transaction.json').value
    need(tx.schemaVersion==='ai-painter-current-execution-registry-transaction-v1'&&tx.status==='committed'&&tx.transactionId===head.transactionId&&tx.registryRevision===head.registryRevision&&tx.eventSequence===head.eventSequence&&tx.currentSha256===original.sha256,'work_registry_transaction_conflict',409)
    read(REG+'/transactions/'+head.transactionId+'/current.staged.json',original.sha256)
    const db=new DatabaseSync(physical(REG+'/registry.sqlite'),{readOnly:true}),errors=[]
    try {
      const row=db.prepare('SELECT * FROM registry_revisions WHERE registry_revision=?').get(head.registryRevision)
      const transaction=db.prepare('SELECT * FROM registry_transactions WHERE transaction_id=?').get(head.transactionId)
      need(row?.transaction_id===head.transactionId&&row.event_sequence===head.eventSequence&&row.current_sha256===original.sha256&&row.run_id===head.runId&&transaction?.status==='committed'&&transaction.current_sha256===original.sha256,'work_registry_database_conflict',409)
    }catch(error){errors.push(error)}finally{
      try{db.close()}catch(error){errors.push(error)}
    }
    if(errors.length===1)throw errors[0]
    if(errors.length>1)throw new AggregateError(errors,'Registry read and close failed',{cause:errors[0]})
    const file=physical(REG+'/events.jsonl'),before=fs.lstatSync(file,{bigint:true})
    need(before.isFile()&&before.size<=MAX_JSON,'work_registry_events_limit',409)
    const bytes=fs.readFileSync(file),after=fs.lstatSync(file,{bigint:true})
    need(bytes.length<=MAX_JSON&&before.ino===after.ino&&before.dev===after.dev&&before.size===after.size&&before.mtimeNs===after.mtimeNs,'work_registry_events_changed',409)
    const matches=bytes.toString('utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line)).filter(e=>e.eventSequence===head.eventSequence)
    need(matches.length===1&&matches[0].schemaVersion==='ai-painter-current-execution-registry-event-v1'&&matches[0].registryRevision===head.registryRevision&&matches[0].transactionId===head.transactionId&&matches[0].currentSha256===original.sha256&&matches[0].runId===head.runId,'work_registry_event_conflict',409)
    read(REG+'/current.json',original.sha256)
    return {ok:true,status:'verified',registry:head,activityStatus:'unknown_or_stale',activityReasonCode:activityReason}
  }
  const observeCommittedRegistry=createRegistryWorkConsumer({
    readHead:async()=>{
      const current=await (testReader??(()=>readCurrentExecutionRegistry(projectRoot)))()
      return current?.ok===true?current:readDurableHead(current?.errorCode)
    },
    physical,read,terminalEvent,getState,saveState,failure
  })
  async function recordGitOperation(input) {
    const id='git-operations-v1'
    try {
      fields(input,['operationId','revision','sha256']);need(/^[a-f0-9]{64}$/.test(input.operationId)&&Number.isSafeInteger(input.revision)&&input.revision>0&&/^[a-f0-9]{64}$/.test(input.sha256),'work_git_binding_invalid')
      const original=read('.runtime/local-backup/git/operations/'+input.operationId+'.json',null,128*1024),envelope=original.value,v=envelope.value
      need(v&&envelope.sha256===hash(v)&&envelope.sha256===input.sha256&&v.operationId===input.operationId&&v.revision===input.revision&&v.schemaVersion==='local_backup_git_operation_v1','work_git_binding_conflict',409)
      need(['succeeded','failed','push_failed','push_unknown'].includes(v.status),'work_git_not_terminal',409)
      const eventIds=[];let allReplayed=true
      for(const phase of ['commit','push']) {
        const stage=v[phase]
        if(!stage||stage.status==='not_started')continue
        const outcome=phase==='commit'?(stage.status==='verified'?'succeeded':stage.status==='failed'?'failed':'unknown'):(stage.status==='succeeded'?'succeeded':stage.status==='failed'?'failed':'unknown')
        const e=baseEvent('git-'+hash([input.operationId,input.revision,phase,input.sha256]),'local-backup','git-'+input.operationId,input.operationId,'execution_finished',outcome)
        Object.assign(e,{title:phase==='commit'?'Git 本地提交结果':'Git 推送结果',completedText:'按原生阶段结果记录；提交成功与推送成功分别计量。',reasonCode:v.failureCode??null,
          originalStartedAtUtc:stage.startedAtUtc??null,originalFinishedAtUtc:stage.finishedAtUtc??null,monotonicElapsedMs:Number.isFinite(stage.elapsedMs)?stage.elapsedMs:null,originalEventAtUtc:stage.finishedAtUtc??null,
          sourceReference:{kind:'git_'+phase,originId:input.operationId,revision:input.revision},evidenceReferences:[snapshot(original,'git')]})
        const r=appendSource(producers.git,e);eventIds.push(...r.eventIds);allReplayed&&=r.replayed
      }
      if(!eventIds.length) {
        const e=baseEvent('git-'+hash([input.operationId,input.revision,'operation',input.sha256]),'local-backup','git-'+input.operationId,input.operationId,'execution_finished',v.status==='failed'?'failed':'unknown')
        Object.assign(e,{title:'Git 操作结束',completedText:'保留原始预检或未知结果，不推断提交或推送完成。',reasonCode:v.failureCode??null,sourceReference:{kind:'git_operation',originId:input.operationId,revision:input.revision},evidenceReferences:[snapshot(original,'git')]})
        const r=appendSource(producers.git,e);eventIds.push(...r.eventIds);allReplayed=r.replayed
      }
      saveState(id,{status:'partial',reasonCode:'work_git_history_not_backfilled',coverage:{complete:false,scope:'new_final_operation_callbacks_only'},lastSuccessAtUtc:new Date().toISOString()})
      return {recorded:true,replayed:allReplayed,eventIds}
    }catch(error){return failure(id,error)}
  }
  async function recordBackupRun(input) {
    const id='backup-runs-v1'
    try {
      fields(input,['backupId','sha256']);identity(input.backupId);need(/^[a-f0-9]{64}$/.test(input.sha256),'work_backup_binding_invalid')
      const original=read('.runtime/local-backup/runs/'+input.backupId+'/terminal.json',input.sha256),v=original.value
      need(v.schemaVersion==='local_backup_run_terminal_v1'&&v.backupId===input.backupId&&['completed','failed','interrupted'].includes(v.state),'work_backup_terminal_invalid',409)
      const e=baseEvent('backup-'+hash([input.backupId,input.sha256]),'local-backup','backup-'+input.backupId,input.backupId,v.state==='interrupted'?'interrupted':'execution_finished',v.state==='completed'?'succeeded':v.state)
      Object.assign(e,{title:'本地备份执行结果',completedText:'执行结束不自动表示全量覆盖或独立恢复验证通过。',reasonCode:v.failureCode??null,originalStartedAtUtc:v.startedAtUtc??null,originalFinishedAtUtc:v.finishedAtUtc??null,originalEventAtUtc:v.finishedAtUtc??null,monotonicElapsedMs:Number.isFinite(v.elapsedMs)?v.elapsedMs:null,evidenceReferences:[snapshot(original,'backup')],sourceReference:{kind:'backup_terminal',originId:input.backupId,revision:null}})
      const r=appendSource(producers.backup,e)
      saveState(id,{status:'partial',reasonCode:'work_backup_scope_partial',coverage:{complete:false,scope:'bound_run_terminal_only'},lastSuccessAtUtc:new Date().toISOString()});return r
    }catch(error){return failure(id,error)}
  }
  async function recordCodex(input,reporterId) {
    const id='codex-records-v1'
    try {
      need(Object.hasOwn(codexProducers,reporterId),'work_codex_reporter_unknown')
      const producer=codexProducers[reporterId]
      need(reporterId!=='codex-v32-resume','work_codex_reporter_retired')
      if(reporterId==='codex-v32-transfer-2'){
        need(process.env.CODEX_THREAD_ID===producer.reporter.threadId&&input.taskId==='WORLD-BASELINE-001'&&
          input.runId==='stage0-native-256-supervision-v32','work_codex_reporter_context')
        // Pin the independently verified signed envelope. Ledger reads must remain
        // available while a worker holds the training controller transaction.
        const head=read('.runtime/ai-painter/native-stage0-formal-training/'+input.runId+'/handover.json',
          '72289469b67790b4edb316f6547e7acab7110c79ea204cafcde53b8b90ded49a').value.body
        const handover=read(head.report.path,head.report.sha256).value
        need(head.thread===producer.reporter.threadId&&handover.thread===head.thread&&
          handover.task===input.taskId&&handover.run===input.runId,'work_codex_reporter_context')
      }
      const required=['eventId','moduleId','taskId','runId','eventKind','executionResult','workReport','attributedClaims','evidenceReferences','originalStartedAtUtc','originalFinishedAtUtc','monotonicElapsedMs','originalEventAtUtc','planReference']
      fields(input,required);need(['ai-painter','capability-migration','local-backup','ai-console'].includes(input.moduleId),'work_module_unknown')
      validateWorkReport(input.workReport)
      need(input.planReference!==null,'work_codex_plan_required')
      let taskBound=false
      for(const ref of input.evidenceReferences) {
        need(ref.logicalPath.startsWith('.runtime/ai-painter/controller-repair-reviews/')||ref.logicalPath.startsWith('.runtime/local-backup/work-recording/'),'work_codex_evidence_scope')
        const v=read(ref.logicalPath,ref.sha256).value
        const binds=value=>value&&[value.task,value.taskId,value.workOrderId,value.workOrder].includes(input.taskId)
        if(binds(v)||(Array.isArray(v.reports)&&v.reports.length<=64&&v.reports.some(binds)))taskBound=true
      }
      if(input.executionResult==='succeeded'||input.attributedClaims.validationStatus!=='unknown'||input.attributedClaims.acceptanceStatus!=='unknown')need(taskBound,'work_task_evidence_mismatch',409)
      const eventId='codex-'+hash([reporterId,input.eventId])
      const r=ledger.appendProduced(producer,{...input,eventId,reporter:producer.reporter,title:input.workReport.title,validationStatus:'unknown',acceptanceStatus:'unknown'})
      const date=input.originalEventAtUtc===null?'unknown':new Date(Date.parse(workTimestamp(input.originalEventAtUtc))+28800000).toISOString().slice(0,10)
      const reporterFile=path.join(stateRoot,'reporters',reporterId,date+'.json')
      const old=absent(reporterFile)?{eventIds:[]}:read('.runtime/local-backup/work-recording/reporters/'+reporterId+'/'+date+'.json').value
      const eventIds=[...new Set([...old.eventIds,r.event.eventId])];need(eventIds.length<=512,'work_reporter_day_limit')
      put(reporterFile,{reporter:producer.reporter,date,eventIds,lastReceivedAtUtc:r.event.receivedAtUtc,complete:false})
      saveState(id,{status:'partial',reasonCode:'external_codex_records_only',coverage:{complete:false,scope:'explicit_attributed_codex_submissions_only'},lastSuccessAtUtc:new Date().toISOString()})
      return {recorded:true,replayed:r.replayed,eventIds:[r.event.eventId]}
    }catch(error){return failure(id,error)}
  }
  const mvpConsumer=createMvpAcceptanceConsumer({verifier:mvpVerifier,ledger,snapshot,read,getState,saveState,
    put:(logical,value)=>{need(logical===MVP_INDEX,'mvp_index_path_invalid',409);put(path.join(runtime,logical.slice(9)),value)},
    appendFact:fact=>{
      const input=baseEvent('mvp-'+fact.factId,'local-backup','mvp-'+fact.checkpointId.replace(':','-'),null,'progress_report','unknown')
      Object.assign(input,{acceptanceFact:fact,reporter:mvpProducer.reporter,originalEventAtUtc:fact.origin.originalEventAtUtc,evidenceReferences:[fact.evidence],planReference:planReference('local-backup'),title:'受限外部组件证据核验 · '+fact.checkpointId})
      input.workReport={title:input.title,objective:'按LB-PROGRESS-003核验明确的历史外部独立报告，形成对应组件检查点的兼容事实。',reason:'外部来源、工作执行与机器完整验收分开；该验证不运行模型或重做原业务。',actions:['核对固定路径、实际不可变摘要、适配语义及适用检查点。','原事务追加事实后再物化48项派生索引和独立水位。'],changes:[],checks:[{command:null,status:'passed',description:'冻结报告实际字节及组件适用范围核对；不是原任务机器验收或完整MVP通过。'}],results:['原来源Codex外部独立报告，原核验者 '+fact.origin.verifierId,'组件兼容结果 '+fact.outcome+'；机器验证和验收仍unknown。'],issues:['未注册生产验收协议的检查点保持未验证。'],nextSteps:['后继生产协议须提供自身适用真实证据；本记录不启动研发或训练。'],planComparison:'唯一计划模块9/LB-PROGRESS-003；48项分母不变。'}
      return ledger.appendProduced(mvpProducer,input)
    }})
  return {implementationVersion,projectRoot,runtime,moduleRoot,stateRoot,ledger,ledgerForStore:queryStore=>createWorkLedger(queryStore,allProducers,{readCoverage}),readCoverage,getState,saveState,failure,observeCommittedRegistry,qualificationWatchTarget,qualificationFailure,observeNativeQualification,researchWatchTargets,researchFailure,observeResearch,recordGitOperation,recordBackupRun,recordCodex,planReference,readMvpAcceptance:mvpConsumer.query,consumeMvpAcceptance:mvpConsumer.consume,mvpImplementationIdentity:{version:MVP_CONSUMER_VERSION,sha256:mvpVerifier.implementationSha256,files:mvpVerifier.implementationManifest}}
}
export function createWorkProducers({projectRoot=runtimeWorkingDirectory(),store}={}) {return buildContext(projectRoot,store,null,false)}
export function createWorkProducersForIsolatedTests({projectRoot,store,readRegistry,readQualification}={}) {return buildContext(fixtureScope(projectRoot),store,readRegistry,true,readQualification)}
export function getWorkRecordingContext() {
  const scope=globalThis
  if(scope[contextKey]?.implementationVersion!==implementationVersion||!scope[contextKey].observeNativeQualification||!scope[contextKey].observeResearch||
    scope[contextKey].researchWatchTargets?.length!==researchSources.length)scope[contextKey]=createWorkProducers()
  return scope[contextKey]
}
export async function recordGitOperation(operationBinding) {
  try{return await getWorkRecordingContext().recordGitOperation(operationBinding)}catch(e){return {recorded:false,replayed:false,eventIds:[],reasonCode:knownReason(e)}}
}
export async function recordBackupRun(runBinding) {
  try{return await getWorkRecordingContext().recordBackupRun(runBinding)}catch(e){return {recorded:false,replayed:false,eventIds:[],reasonCode:knownReason(e)}}
}
