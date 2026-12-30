import fs from 'node:fs'
import {isDeepStrictEqual} from 'node:util'
import path from 'node:path'
import {createHash,verify as verifySignature} from 'node:crypto'
import {withReadHandle} from '../read-handle.mjs'

const taskId='WORLD-BASELINE-001'
export const timingResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-timing-v1'
export const pairedResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v9'
export const readoutResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v8'
export const continueResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v7'
export const fullResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v6'
export const naturalResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v5'
export const repairResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v4'
export const successorResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v3'
export const preparationResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v1'
export const independenceResearchRoot='.runtime/ai-painter/learning-capacity-experiments/independence-164-v2'
export const spatialResearchRoot='.runtime/ai-painter/learning-capacity-experiments/spatial-164-v1'
export const hdResearchRoot='.runtime/ai-painter/learning-capacity-experiments/hd-joint-164-v1'
export const researchRoot='.runtime/ai-painter/learning-capacity-experiments/b09-native-164-v1'
export const structureRoot='.runtime/ai-painter/learning-capacity-experiments/object-structure-164-v1'
const successorPackages=new Map([
  [timingResearchRoot,'independence-164-timing-v1'],
  [pairedResearchRoot,'independence-164-v9'],
  [readoutResearchRoot,'independence-164-v8'],
  [continueResearchRoot,'independence-164-v7'],
  [fullResearchRoot,'independence-164-v6'],
  [naturalResearchRoot,'independence-164-v5'],
  [repairResearchRoot,'independence-164-v4'],
  [successorResearchRoot,'independence-164-v3']
])
// Select the schedule only from an explicitly registered package. An
// observation cannot change the mode, add an arm or shorten a segment.
function schedule(mode,segments,prior,limit){
  const count={observe:1,single:1,paired:2}[mode]
  if(!count||!(mode==='observe'?isDeepStrictEqual(segments,[0]):
    [1,2].includes(segments.length)&&segments.every(n=>Number.isSafeInteger(n)&&n>0&&n<=10)))throw Error('research_schedule_invalid')
  const ends=segments.map((_,index)=>segments.slice(0,index+1).reduce((a,b)=>a+b,0))
  return {mode,count,ends,prior,limit}
}
const legacySchedule=schedule('paired',[10,10])
const studies=[
  {root:timingResearchRoot,imageLimit:48,schedule:schedule('paired',[2,1],120,320),kinds:{
    'independence-164-timing-v1':'research',
    'independence-164-timing-v1-j':'research_arm',
    'independence-164-timing-v1-f':'research_arm',
    'independence-164-timing-v1-eval':'research_evaluation',
    'independence-164-timing-v1-offline':'offline_diagnostic'
  }},
  {root:pairedResearchRoot,imageLimit:48,schedule:schedule('paired',[4,1],120,320),kinds:{
    'independence-164-v9':'research',
    'independence-164-v9-j':'research_arm',
    'independence-164-v9-f':'research_arm',
    'independence-164-v9-eval':'research_evaluation',
    'independence-164-v9-offline':'offline_diagnostic'
  }},
  {root:readoutResearchRoot,imageLimit:48,schedule:schedule('single',[10,10],100,320),kinds:{
    'independence-164-v8':'research',
    'independence-164-v8-j':'research_arm',
    'independence-164-v8-eval':'research_evaluation',
    'independence-164-v8-offline':'offline_diagnostic'
  }},
  {root:continueResearchRoot,imageLimit:48,schedule:schedule('single',[10,10],100,320),kinds:{
    'independence-164-v7':'research',
    'independence-164-v7-j':'research_arm',
    'independence-164-v7-eval':'research_evaluation',
    'independence-164-v7-offline':'offline_diagnostic'
  }},
  {root:fullResearchRoot,imageLimit:48,kinds:{
    'independence-164-v6':'research',
    'independence-164-v6-j':'research_arm',
    'independence-164-v6-f':'research_arm',
    'independence-164-v6-eval':'research_evaluation',
    'independence-164-v6-offline':'offline_diagnostic'
  }},
  {root:naturalResearchRoot,imageLimit:48,kinds:{
    'independence-164-v5':'research',
    'independence-164-v5-j':'research_arm',
    'independence-164-v5-f':'research_arm',
    'independence-164-v5-eval':'research_evaluation',
    'independence-164-v5-offline':'offline_diagnostic'
  }},
  {root:repairResearchRoot,imageLimit:48,kinds:{
    'independence-164-v4':'research',
    'independence-164-v4-j':'research_arm',
    'independence-164-v4-f':'research_arm',
    'independence-164-v4-eval':'research_evaluation',
    'independence-164-v4-offline':'offline_diagnostic'
  }},
  {root:successorResearchRoot,imageLimit:48,kinds:{
    'independence-164-v3':'research',
    'independence-164-v3-j':'research_arm',
    'independence-164-v3-f':'research_arm',
    'independence-164-v3-eval':'research_evaluation',
    'independence-164-v3-offline':'offline_diagnostic'
  }},
  {root:independenceResearchRoot,imageLimit:48,kinds:{
    'independence-164-v2':'research',
    'independence-164-v2-j':'research_arm',
    'independence-164-v2-f':'research_arm',
    'independence-164-v2-eval':'research_evaluation',
    'independence-164-v2-offline':'offline_diagnostic'
  }},
  {root:preparationResearchRoot,imageLimit:4,kinds:{'independence-164-v1-offline':'offline_diagnostic'}},
  {root:spatialResearchRoot,imageLimit:96,kinds:{
    'spatial-164-v1':'research',
    'spatial-164-v1-a':'research_arm',
    'spatial-164-v1-b':'research_arm',
    'spatial-164-v1-eval':'research_evaluation',
    'spatial-164-v1-offline':'offline_diagnostic'
  }},
  {root:structureRoot,imageLimit:9,kinds:{'object-structure-164-v1':'offline_diagnostic'}},
  {root:hdResearchRoot,imageLimit:64,kinds:{
    'hd-joint-164-v1':'research',
    'hd-joint-164-v1-a':'research_arm',
    'hd-joint-164-v1-b':'research_arm',
    'hd-joint-164-v1-eval':'research_evaluation',
    'hd-joint-164-v1-offline':'offline_diagnostic'
  }},
  {root:researchRoot,imageLimit:9,kinds:{
    'b09-native-164-v1':'research',
    'b09-offline-164-v1':'offline_diagnostic',
    'b09-history-164-v1':'historical_failure_review'
  }}
]
// Arm membership is registered, never inferred from a suffix, image name
// or the legacy package label shared by both spatial arms.
const registeredArms=new Map([
  ['independence-164-timing-v1-f',{group:'F',title:'F 组读出投影对照'}],
  ['independence-164-timing-v1-j',{group:'J',title:'J 组实例内二维位置候选'}],
  ['independence-164-v9-f',{group:'F',title:'F 组读出投影对照'}],
  ['independence-164-v9-j',{group:'J',title:'J 组实例内二维位置候选'}],
  ['independence-164-v8-j',{group:'J',title:'J 组类别读出后对比 · Post-Readout'}],
  ['independence-164-v7-j',{group:'J',title:'J 组单路候选'}],
  ['independence-164-v6-j',{group:'J',title:'J 组Full-Detail 候选'}],
  ['independence-164-v6-f',{group:'F',title:'F 组Full-Base 对照'}],
  ['independence-164-v5-j',{group:'J',title:'J 组类别头空间传递候选'}],
  ['independence-164-v5-f',{group:'F',title:'F 组原类别头对照'}],
  ['independence-164-v4-j',{group:'J',title:'J 组联合学习'}],
  ['independence-164-v4-f',{group:'F',title:'F 组冻结地形'}],
  ['independence-164-v3-j',{group:'J',title:'J 组联合学习'}],
  ['independence-164-v3-f',{group:'F',title:'F 组冻结地形'}],
  ['independence-164-v2-j',{group:'J',title:'J 组联合学习'}],
  ['independence-164-v2-f',{group:'F',title:'F 组冻结地形'}],
  ['spatial-164-v1-a',{group:'A',title:'A 组高清联合基线'}],
  ['spatial-164-v1-b',{group:'B',title:'B 组二维空间候选'}],
  ['hd-joint-164-v1-a',{group:'A',title:'A 组低细节对照'}],
  ['hd-joint-164-v1-b',{group:'B',title:'B 组高清原生局部监督'}]
])
export const researchSources=Object.freeze(studies.map(study=>study.root+'/observation.json'))
export const researchSource=researchRoot+'/observation.json'
const studyOf=id=>typeof id==='string'?studies.find(study=>Object.hasOwn(study.kinds,id)):undefined
export const isResearchRun=id=>!!studyOf(id)
export const researchControllerRoot=id=>{
  const study=studyOf(id)
  if(!study||study.kinds[id]!=='research')return null
  if(![timingResearchRoot,pairedResearchRoot].includes(study.root)||!fs.existsSync('.runtime'))return study.root
  return pairedFolder(runtimeRoot(process.cwd()),study)
}

const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const digest=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
const equalPath=(a,b)=>path.relative(a,b)===''
const stamp=s=>[s.dev,s.ino,s.nlink,s.size,s.mtimeNs,s.ctimeNs].join(':')
const check=(ok,code)=>{if(!ok)throw Error('research_'+code)}

function runtimeRoot(projectRoot){
  const root=fs.realpathSync(projectRoot)
  const dir=path.join(root,'.runtime'),physical=fs.realpathSync(dir)
  if(!equalPath(dir,physical)){
    const data=process.env.AI_PET_WORLD_DATA_ROOT??(process.platform==='win32'?'D:/AI-PET-WORLD-DATA':path.join(root,'.ai-pet-world-data'))
    check(equalPath(root,fs.realpathSync(process.cwd()))&&equalPath(physical,fs.realpathSync(path.join(data,'hot/runtime'))),'mount_conflict')
  }
  return physical
}

const physicalStudy=(study,folder)=>folder===study.root||
  [timingResearchRoot,pairedResearchRoot].includes(study.root)&&folder.startsWith(study.root)&&/^-g[a-f0-9]{32}$/.test(folder.slice(study.root.length))

// Use only the controller's append-only issue index. A signed but unstarted
// successor has no observation to replace the previous attempt.
const receiptRoot=root=>path.join(root,'ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/natural-20261220-191620-NATURAL-1617-PAIRED')
function signedRecoveryRecord(root,file,limit){
  const stat=fs.lstatSync(file)
  check(stat.isFile()&&stat.nlink===1&&stat.size<=limit&&equalPath(fs.realpathSync(file),file),'policy_invalid')
  const publicKey=fs.readFileSync(path.join(root,'ai-painter/machine-keys/independence-164-paired-v1/public-key.pem'))
  check(sha(publicKey)==='b2ba572d2275b8745d48fbe70cbf9475b7e573155fc585f6d6afa147330b0d8d','issuer_invalid')
  const {body,signature}=JSON.parse(fs.readFileSync(file))
  check(verifySignature(null,Buffer.from(JSON.stringify(body)),publicKey,Buffer.from(signature,'base64')),'signature_invalid')
  return body
}

function supplementOrdinary(root,study,rows){
  if(study.root!==pairedResearchRoot||study.folder===study.root)return
  const executionId=path.posix.basename(study.folder)
  const file=path.join(receiptRoot(root),'settled-1661-i-'+executionId+'.json')
  if(!fs.existsSync(file))return
  const b=signedRecoveryRecord(root,file,131072)
  const main=rows.find(x=>x.kind==='research')
  check(b.scope==='WORLD-BASELINE-001/M02/1660-H/settlement'&&b.executionId===executionId&&
    b.runId===main?.runId&&b.task===taskId&&b.cleanup&&b.terminal.path===study.folder+'/terminal.json'&&
    digest(b.terminal.sha256)&&b.charge.actual.uncertain.length===0,'settlement_conflict')
  const end=JSON.parse(read(root,b.terminal.path,2**20,b.terminal.sha256).bytes)
  if(b.partial){
    check(end.executionState==='failed_closed'&&isDeepStrictEqual(end.charge,b.uncorrected)&&
      isDeepStrictEqual(end.charge.confirmed,b.charge.actual.confirmed)&&!b.charge.actual.locked,'settlement_conflict')
    main.metrics.工程未继承D=b.lost.D
    main.metrics.工程未继承G=b.lost.G
    main.metrics.已结算D=b.updates.D
    main.metrics.已结算G=b.updates.G
  }else check(isDeepStrictEqual(end.charge,b.charge.actual)&&isDeepStrictEqual(end.updates,b.updates)&&
    end.cleanup&&main.metrics.D===b.updates.D&&main.metrics.G===b.updates.G,'settlement_conflict')
  for(const arm of b.arms){
    check(['F','J'].includes(arm.arm)&&arm.depth===end.byArm[arm.arm].end-10,'settlement_conflict')
    for(const proof of b.partial?[arm.first]:[arm.first,arm.last]){
      check(proof.path.startsWith(study.folder+'/')&&digest(proof.sha256),'settlement_conflict')
      read(root,proof.path,2**20,proof.sha256)
    }
  }
  const {remaining}=b.charge
  Object.assign(main.metrics,{F有效对数:b.depth.F,J有效对数:b.depth.J,F待完成:remaining.F,J待完成:remaining.J,
    受管CPU余额毫秒:remaining.cpuMs,GPU外窗余额毫秒:remaining.outerMs,作业余额:remaining.gpuJobs,
    普通续窗存储缺口字节:b.storage.nextWindowGap,缓存超额:!b.storageConformant?'有':'无',
    完整目标:b.complete?'已完成':'未完成',普通研究保留包:remaining.ordinaryOnly})
}

function supplementTiming(root,study,rows){
  if(study.root!==timingResearchRoot||study.folder===study.root)return
  const executionId=path.posix.basename(study.folder)
  const file=path.join(receiptRoot(root),'settled-1650-g-'+executionId+'.json')
  if(!fs.existsSync(file))return
  const b=signedRecoveryRecord(root,file,131072)
  const main=rows.find(x=>x.kind==='research')
  check(b.scope==='WORLD-BASELINE-001/M02/1650-G/settlement'&&b.executionId===executionId&&
    main?.status==='failed_closed'&&b.runId===main.runId&&b.task===taskId&&b.cleanup===true&&
    b.timingQualified===false&&b.terminal.path===study.folder+'/terminal.json'&&
    b.ownership.path===study.folder+'/first/ownership.json','settlement_conflict')
  for(const ref of [b.terminal,b.ownership]){
    check(digest(ref.sha256),'settlement_conflict')
    read(root,ref.path,2**20,ref.sha256)
  }
  const {confirmed}=b.charge.actual
  check(confirmed.D===main.metrics.D&&confirmed.G===main.metrics.G&&b.charge.actual.uncertain.length===0,'settlement_conflict')
  for(const row of rows.filter(x=>x.kind==='research'||x.kind==='research_arm')){
    // Append a verified correction to the historical projection, never rewrite a terminal.
    row.resources.清场复核='进程已退出、Job 已清空、监管锁已释放'
    row.metrics.计时资格='失败关闭，原更新已计费'
    row.metrics.计时剩余D=b.charge.remaining.timing.D
    row.metrics.计时剩余G=b.charge.remaining.timing.G
    row.metrics.计时缺失D=b.assessment.minimum.D
    row.metrics.普通研究保留包=b.charge.remaining.ordinaryOnly
    row.metrics.受管CPU余额毫秒=b.charge.remaining.cpuMs
    row.metrics.GPU外窗余额毫秒=b.charge.remaining.outerMs
  }
}

function pairedFolder(root,study){
  if(![timingResearchRoot,pairedResearchRoot].includes(study.root))return study.root
  const key=path.posix.basename(study.root)
  const records=receiptRoot(root)
  let folder=study.root
  for(let i=1;;i++){
    const file=path.join(records,'issued-1650-g-'+key+'-'+i+'.json')
    if(!fs.existsSync(file))break
    const body=signedRecoveryRecord(root,file,8192)
    const current=path.posix.dirname(folder)+'/'+body.executionId
    check(body.sequence===i&&body.scope==='WORLD-BASELINE-001/M02/1650-G/issue'&&physicalStudy(study,current)&&
      path.posix.basename(body.policy.path)==='ai-painter-'+body.executionId+'.json'&&digest(body.policy.sha256),'policy_invalid')
    if(fs.existsSync(path.join(root,current.slice(9),'observation.json'))){
      const pkg=JSON.parse(read(root,current+'/package.json',2**20).bytes)
      check(pkg.executionId===body.executionId&&pkg.runId===key&&isDeepStrictEqual(pkg.policy,body.policy),'policy_invalid')
      folder=current
    }
  }
  return folder
}

// Only a fixed observation and its own named artifacts. No URL supplies a path.
// Bind both the opened descriptor and the final name to the same physical file.
function read(root,logical,limit,expected){
  check(typeof logical==='string'&&logical.length<=512&&studies.some(study=>physicalStudy(study,logical.split('/').slice(0,4).join('/')))&&
    logical.split('/').slice(1).every(p=>/^[a-z0-9][a-z0-9_.-]*$/i.test(p)),'path_invalid')
  const locate=()=>{
    let file=root
    for(const part of logical.slice(9).split('/')){
      file=path.join(file,part)
      check(!fs.lstatSync(file).isSymbolicLink()&&equalPath(file,fs.realpathSync.native(file)),'redirected')
    }
    const info=fs.lstatSync(file,{bigint:true})
    check(info.isFile()&&info.nlink===1n&&info.size>0n&&info.size<=limit,'file_limit')
    return {file,info}
  }
  const {file,info}=locate()
  return withReadHandle(file,fd=>{
    const unchanged=()=>stamp(fs.fstatSync(fd,{bigint:true}))===stamp(info)
    check(unchanged(),'file_changed')
    const bytes=Buffer.alloc(Number(info.size))
    let used=0
    while(used<bytes.length){
      const size=fs.readSync(fd,bytes,used,bytes.length-used,used)
      check(size>0,'short_read')
      used+=size
    }
    check(unchanged()&&stamp(locate().info)===stamp(info),'file_changed')
    const sha256=sha(bytes)
    if(expected!==undefined)check(digest(expected)&&expected===sha256,'hash_conflict')
    return {bytes,sha256}
  })
}

// A running arm may be the only observation. Only reconcile immutable
// counts, and never infer a missing arm's results from a combined total.
function reconcileStudy(records,errors,study){
  const main=records.find(row=>row.kind==='research')
  const arms=records.filter(row=>row.kind==='research_arm')
  const {count}=study.schedule??legacySchedule
  const budgets=new Set(arms.map(row=>row.budget))
  if(main)budgets.add(main.budget/count)
  if(budgets.size>1){
    errors.push('research_budget_conflict')
    return records.filter(row=>row!==main&&!arms.includes(row))
  }
  if(!main?.terminal)return records
  const complete=arms.length===count&&arms.every(arm=>arm.terminal)
  if(staged(study)){
    const children=records.filter(row=>row!==main)
    // Only compare arms sealed by the controller. A successful paired
    // comparison cannot mix the two depths, a single run has just one arm.
    if(!complete||children.length!==Object.keys(study.kinds).length-1||!children.every(row=>row.terminal)||
      (main.status==='completed'&&(children.some(row=>row.status!=='completed')||arms.some(row=>row.updates!==arms[0].updates)))){
      errors.push('research_child_conflict')
      return children
    }
  }
  // Live rows are updated separately. Compare only immutable receipts.
  if(successorPackages.has(study.root)){
    const depths=arms.map(row=>row.metrics.已达深度)
    const common=depths.includes(null)?null:Math.min(...depths)
    if(main.metrics.已达深度!==common){
      errors.push('research_depth_conflict')
      return records.filter(row=>row!==main)
    }
  }
  const mismatch=read=>{
    if(!complete)return false
    // An interrupted optimizer step has an unknown counter. Do not let
    // an aggregate claim a confirmed total when one of its parts is unknown.
    if(staged(study)&&arms.some(arm=>read(arm)===null))return read(main)!==null
    if(study.root===hdResearchRoot&&[main,...arms].some(row=>!Number.isSafeInteger(read(row))))return false
    return read(main)!==arms.reduce((total,arm)=>total+read(arm),0)
  }
  if(main.status==='completed'&&(!complete||arms.some(arm=>arm.status!=='completed'))||
    mismatch(row=>row.updates)||mismatch(row=>row.metrics.D)||mismatch(row=>row.metrics.G)){
    errors.push('research_arm_conflict')
    return records.filter(row=>row!==main)
  }
  return records
}

// Use the policy recorded with the accepted package, never a depth
// supplied by an observation. Historical paired records predate 1642-C.
function signedSchedule(root,study){
  if(study.folder===study.root||![timingResearchRoot,pairedResearchRoot].includes(study.root))return study
  const id=path.posix.basename(study.folder),base=receiptRoot(root)
  const pkg=JSON.parse(read(root,study.folder+'/package.json',2**20).bytes)
  const permit=path.join(base,'prepare-'+id+'.json')
  if(!pkg.preparationPermit)return study
  const load=(file,digest)=>{
    const s=fs.lstatSync(file)
    check(s.isFile()&&s.nlink===1&&s.size>0&&s.size<2**20,'policy_invalid')
    const raw=fs.readFileSync(file)
    check(sha(raw)===digest,'policy_invalid')
    return JSON.parse(raw)
  }
  const {body,nonce,at,signature}=load(permit,pkg.preparationPermit.sha256)
  const pub=fs.readFileSync(path.join(root,'ai-painter/machine-keys/independence-164-paired-v1/public-key.pem'))
  check(sha(pub)==='b2ba572d2275b8745d48fbe70cbf9475b7e573155fc585f6d6afa147330b0d8d'&&
    verifySignature(null,Buffer.from(JSON.stringify({body,nonce,at})),pub,Buffer.from(signature,'base64'))&&
    body.policy===pkg.policy.sha256&&body.executionId===id&&body.runId===pkg.runId&&body.stage==='cpu_only','policy_invalid')
  const auth=body.recovery?.authorization
  if(!auth)return study
  const file=path.posix.basename(auth.path)
  check(/^increment-1660-h-[a-f0-9]{64}\.json$/.test(file),'policy_invalid')
  const grant=load(path.join(base,file),auth.sha256)
  check(verifySignature(null,Buffer.from(JSON.stringify(grant.body)),pub,Buffer.from(grant.signature,'base64'))&&
    grant.body.scope==='WORLD-BASELINE-001/M02/1660-H/increment','policy_invalid')
  const budget=load(path.join(base,path.posix.basename(body.budget.path)),body.budget.sha256)
  check(isDeepStrictEqual(budget.charge.authorization,auth)&&budget.runId===body.runId,'policy_invalid')
  const {spent,ceiling}=budget.charge
  let approved=grant.body.ceiling
  if(body.recovery?.ordinaryEnvelope){
    const pin=body.recovery.ordinaryEnvelope
    const bound=load(path.join(base,path.posix.basename(pin.path)),pin.sha256)
    check(verifySignature(null,Buffer.from(JSON.stringify(bound.body)),pub,Buffer.from(bound.signature,'base64'))&&
      bound.body.scope==='WORLD-BASELINE-001/M02/1661-I/full'&&isDeepStrictEqual(bound.body.source,body.recovery.balance)&&
      isDeepStrictEqual(bound.body.timingAuthorization,auth),'policy_invalid')
    approved=bound.body.ceiling
  }
  for(const side of ['D','G'])check(ceiling[side]===approved[side]&&
    Number.isSafeInteger(spent[side])&&spent[side]>=120&&spent[side]<=ceiling[side],'policy_invalid')
  const [a,b]=body.segments
  check(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>=2&&b>=1&&a+b<=97,'schedule_invalid')
  const prefix=body.recovery?.prefix
  if(prefix)check(body.runId==='independence-164-timing-v1'&&prefix.depth===2&&prefix.remaining===2&&a===2&&b===1&&
    grant.body.needed.D===2&&grant.body.needed.G===2&&grant.body.previousExecution===prefix.executionId,'schedule_invalid')
  const depth=body.recovery?.window?.depth??0
  check(Number.isSafeInteger(depth)&&depth>=0&&depth+a+b<=97,'schedule_invalid')
  if(depth){
    check(!prefix&&body.runId==='independence-164-v9'&&body.recovery.commits.F.end===depth+10&&
      body.recovery.commits.J.end===depth+10,'schedule_invalid')
  }
  return {...study,schedule:{...study.schedule,ends:[depth+a,depth+a+b],spent,ceiling,inherited:prefix?.depth??depth}}
}

function pairedDisplay(root,study){
  if(study.schedule.prior!==126)return study
  const pkg=JSON.parse(read(root,(study.folder??pairedResearchRoot)+'/package.json',2**20).bytes)
  if(pkg.policyText===undefined)return study
  check(typeof pkg.policyText==='string'&&pkg.policy?.sha256===sha(Buffer.from(pkg.policyText)),'policy_invalid')
  const policy=JSON.parse(pkg.policyText)
  check(['WORLD-BASELINE-001/M02/1642-C','WORLD-BASELINE-001/M02/1644-D'].includes(policy.storageContract?.revision),'policy_invalid')
  const {segments,runId,arms}=policy
  check(study.schedule.prior===126&&runId==='independence-164-v9'&&pkg.runId===runId&&
    isDeepStrictEqual(arms,['F','J'])&&Array.isArray(segments)&&segments.length===2&&
    segments.every(Number.isSafeInteger)&&segments[0]>=2&&segments[1]>0&&segments[0]+segments[1]<=97,'schedule_invalid')
  return {...study,schedule:{...study.schedule,ends:[segments[0],segments[0]+segments[1]]}}
}

function readStudy(projectRoot,study){
  let root,doc,sourceSha256
  let source=study.root+'/observation.json'
  try{
    root=runtimeRoot(projectRoot)
    const folder=pairedFolder(root,study)
    study={...study,folder}
    source=folder+'/observation.json'
    const result=read(root,source,1024*1024)
    sourceSha256=result.sha256
    doc=JSON.parse(result.bytes)
    if(study.root===pairedResearchRoot){
      try{study=pairedDisplay(root,study)}catch{throw Error('research_policy_invalid')}
    }
    study=signedSchedule(root,study)
    check(doc.schema==='ai-painter-research-observation-v1'&&doc.taskId===taskId&&
      Array.isArray(doc.records)&&doc.records.length<=Object.keys(study.kinds).length,'source_invalid')
  }catch(error){
    if(error.code==='ENOENT')return null
    return {available:false,source,sourceSha256,reasonCode:'research_source_unverified',records:[]}
  }
  const records=[],errors=[]
  for(const item of doc.records){
    try{
      check(doc.records.filter(r=>r?.runId===item?.runId).length===1,'duplicate_run')
      records.push(verifyRecord(root,item,study,doc.records))
    }catch(error){
      errors.push(/^research_[a-z_]+$/.test(error.message)?error.message:'research_artifact_unavailable')
    }
  }
  const verified=structuredStudy(study)?reconcileStudy(records,errors,study):records
  if(!errors.length){
    try{supplementTiming(root,study,verified);supplementOrdinary(root,study,verified)}catch{errors.push('research_settlement_unverified')}
  }
  const order=Object.keys(study.kinds)
  verified.sort((a,b)=>order.indexOf(a.runId)-order.indexOf(b.runId))
  return {available:errors.length===0,reasonCode:errors[0]??null,source,sourceSha256,records:verified}
}

export function readResearchObservations(projectRoot){
  const sources=[],records=[]
  for(const study of studies){
    const timing=records.find(r=>r.runId==='independence-164-timing-v1')
    const counted=timing?.terminal&&timing.status==='completed'&&[2,6].includes(timing.metrics.D)&&timing.metrics.D===timing.metrics.G&&
      timing.metrics.未知更新===0&&timing.metrics.已达深度===13&&sources[0]?.available
    const result=readStudy(projectRoot,counted&&study.root===pairedResearchRoot?
      {...study,schedule:{...study.schedule,prior:126}}:study)
    if(!result)continue
    const {records:rows,...origin}=result
    sources.push({...origin,runIds:rows.map(row=>row.runId)})
    records.push(...rows)
  }
  if(!sources.length)return null
  const {source,sourceSha256}=sources[0]
  const reasonCode=sources.find(item=>!item.available)?.reasonCode??null
  return {available:!reasonCode,reasonCode,source,sourceSha256,taskId,sources,records}
}

const text=(v,max=120)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f\\<>]/.test(v)
const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,7})?(?:Z|\+00:00)$/.test(v)&&Number.isFinite(Date.parse(v))&&
  new Date(v).toISOString().slice(0,19)===v.slice(0,19)
function facts(input){
  if(input==null)return {}
  check(typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).length<=64,'metrics_invalid')
  for(const [label,value] of Object.entries(input)){
    check(text(label,90)&&!['__proto__','constructor','prototype'].includes(label)&&
      (value===null||Number.isFinite(value)||text(value,120)),'metric_invalid')
  }
  return input
}
function bind(runId,item,kind,researchRoot=studyOf(runId).root){
  check(physicalStudy(studyOf(runId),researchRoot),'binding_invalid')
  check(item?.path?.startsWith(researchRoot+'/')&&item.path.length<=512&&
    item.path.slice(researchRoot.length+1).split('/').every(part=>/^[a-z0-9][a-z0-9_.-]*$/i.test(part))&&
    item.path.endsWith(kind)&&digest(item.sha256),'binding_invalid')
  const id=sha(JSON.stringify([runId,item.path,item.sha256]))
  return {path:item.path,sha256:item.sha256,href:'/api/ai-console/training/history/'+runId+'/artifacts/'+id}
}

export function verifyResearchImage(projectRoot,image){
  const root=runtimeRoot(projectRoot)
  const study=studies.find(study=>physicalStudy(study,path.posix.dirname(path.posix.dirname(image.path)))&&path.posix.basename(path.posix.dirname(image.path))==='images')
  check(study,'image_invalid')
  const {bytes}=read(root,image.path,1024*1024,image.sha256)
  check(bytes.length>=45&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))&&
    bytes.readUInt32BE(8)===13&&bytes.toString('ascii',12,16)==='IHDR'&&
    ((bytes.readUInt32BE(16)===256&&bytes.readUInt32BE(20)===192)||
      ((structuredStudy(study)||study.root===structureRoot)&&bytes.readUInt32BE(16)===128&&bytes.readUInt32BE(20)===128))&&
    bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082','hex')),'image_invalid')
  return bytes
}

// Artifact requests use the existing guarded handler. Never trust an old URL
// or a client-supplied file name as the authority for a new source revision.
export function researchArtifact(projectRoot,runId,id){
  const study=studyOf(runId)
  if(!study)return null
  const source=readStudy(projectRoot,study)
  const row=source?.records.find(r=>r.runId===runId)
  if(!row)return null
  if(row.terminal?.href.endsWith('/'+id)){
    return {json:{taskId,source:source.source,sourceSha256:source.sourceSha256,record:row}}
  }
  const binding=row.images.find(item=>item.href.endsWith('/'+id))
  if(!binding)return null
  return {bytes:verifyResearchImage(projectRoot,binding),contentType:'image/png'}
}

function staged(study){
  return study.root===spatialResearchRoot||study.root===independenceResearchRoot||successorPackages.has(study.root)
}

export function researchEventIdentity(runId){
  const study=studyOf(runId)
  check(study,'identity_conflict')
  return {
    armTitle:registeredArms.get(runId)?.title,
    mode:study.schedule?.mode,
    independent:study.root===independenceResearchRoot||successorPackages.has(study.root),
    successor:successorPackages.has(study.root),
    tracksUpdates:staged(study)&&['research','research_arm'].includes(study.kinds[runId])
  }
}

function structuredStudy(study){
  return study.root===hdResearchRoot||study.root===preparationResearchRoot||staged(study)
}

function verifyDepth(item,study){
  const {metrics,kind,status,updates}=item
  const {已达深度:depth,计划深度:plan,续段:stage,停止原因:reason,结论:conclusion}=metrics
  const arm=kind==='research_arm'
  const {count,ends}=study.schedule??legacySchedule
  const first=10+ends[0]
  check(plan===10+ends.at(-1)&&(depth===null||Number.isSafeInteger(depth)&&depth>=10&&depth<=plan)&&
    (arm?depth===metrics.累计对数:depth===null||updates!==null&&count*(depth-10-(study.schedule?.inherited??0))<=updates),'depth_conflict')
  if(count===1&&!arm)check(depth===null?updates===null||updates===0:depth===10+updates,'depth_conflict')
  check(['待判定','未执行','执行中','已完成','中止','未知'].includes(stage)&&
    text(conclusion)&&conclusion.trim()&&(reason===null||text(reason)&&reason.trim()),'stage_invalid')
  if(stage==='已完成')check(ends.length===2&&depth===plan&&(!study.schedule||status==='completed'),'stage_conflict')
  if(study.schedule&&depth!==null){
    if(stage==='未执行'||stage==='待判定')check(depth<=first,'stage_conflict')
    if(stage==='执行中'||stage==='中止')check(ends.length===2&&depth>=first,'stage_conflict')
  }
  if(status==='running')return
  if(status==='completed'){
    check((depth===first&&stage==='未执行'&&(ends.length===1||reason!==null))||(depth===plan&&stage==='已完成'),'stage_conflict')
  }else{
    check(reason!==null&&stage!=='待判定'&&stage!=='执行中'&&
      (status!=='blocked'||depth===null&&stage==='未执行'),'stage_conflict')
  }
}

function verifyContinuationMetrics(item,plan){
  const {kind,metrics}=item
  check(metrics.模式===plan.mode,'identity_conflict')
  // The inherited B10 is an arm depth, never a new optimizer charge.
  // The cumulative allowance is shared across packages, not across rows.
  if(kind!=='research'&&kind!=='research_arm'){
    check(['新增D','新增G','累计D','累计G','剩余D','剩余G','未知更新','已达深度','计划深度','续段']
      .every(key=>!Object.hasOwn(metrics,key)),'updates_invalid')
    return
  }
  let unknown=0
  for(const key of ['D','G']){
    const value=metrics[key]
    check(value===null||Number.isSafeInteger(value),'updates_invalid')
    if(value===null)unknown++
    const total=value===null?null:(plan.spent?.[key]??plan.prior)+value
    check(metrics['新增'+key]===value&&metrics['累计'+key]===total&&
      metrics['剩余'+key]===(total===null?null:(plan.ceiling?.[key]??plan.limit)-total),'updates_invalid')
  }
  check(metrics.未知更新===unknown,'updates_invalid')
}

function verifyIndependence(item,study){
  const {kind,runId,updates,budget,status,modelVersion,dataIdentity,metrics}=item
  const arm=kind==='research_arm'
  const {count,ends}=study.schedule??legacySchedule
  // The paired controller emits its actual arm order. Historical observations
  // use the reverse display order. Never apply this to an individual arm.
  const currentPair=[timingResearchRoot,pairedResearchRoot].includes(study.root)&&metrics?.模式==='paired'
  const group=arm?registeredArms.get(runId)?.group:count===1?'J':
    currentPair&&metrics?.实验组==='F+J'?'F+J':'J+F'
  const run=successorPackages.get(study.root)??'independence-164-v2'
  check(group&&metrics?.实验包===run&&metrics.实验组===group&&
    modelVersion==='spatial_joint_v1'&&dataIdentity==='mvp64-slot164-objects-v5-20261020'&&
    metrics.父断点==='02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c','identity_conflict')
  const perArm=ends.at(-1)-(study.schedule?.inherited??0)
  check(budget===(arm?perArm:kind==='research'?count*perArm:0),'budget_invalid')
  if(study.schedule)verifyContinuationMetrics(item,study.schedule)
  // Only an individual arm has a cumulative cursor. The inherited ten
  // pairs are never added to the controller's total or to a blocked arm.
  if(arm){
    const cursor=status==='blocked'||updates===null?null:10+(study.schedule?.inherited??0)+updates
    check(metrics.累计对数===cursor,'cursor_conflict')
  }else check(metrics.累计对数==null,'cursor_conflict')
  if(!budget)check(metrics.D===0&&metrics.G===0,'updates_invalid')
  if((arm||kind==='research')&&successorPackages.has(study.root))verifyDepth(item,study)
}

function verifyStudyCounts(item,study){
  const {kind,budget,updates,status,metrics}=item
  const arm=kind==='research_arm'
  if(!arm&&kind!=='research'){
    check(budget===0&&updates===0,'updates_invalid')
    return
  }
  if(!study.schedule)check(arm?budget>=1&&budget<=25:budget>=2&&budget<=50&&budget%2===0,'budget_invalid')
  const {D,G}=metrics??{}
  if(staged(study)){
    const {count,ends}=study.schedule??legacySchedule
    const stages=ends.map(end=>(end-(study.schedule?.inherited??0))*(arm?1:count))
    check(stages.includes(budget),'budget_invalid')
    check(D!==undefined&&G===updates&&(status!=='completed'||(stages.includes(updates)&&D===G&&item.errorCode===null)),'updates_invalid')
  }
  const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=budget
  check([D,G].every(n=>n==null||count(n))&&
    (D==null||G==null||D>=G&&D<=G+1)&&
    (G==null||updates==null||G===updates)&&
    (status!=='blocked'||[D,G,updates].every(n=>n==null||n===0)),'updates_invalid')
}

function originalRecord(item){
  const record={...item}
  delete record.terminal
  return record
}

function verifyRecord(root,item,study,observations){
  const {root:logical,kinds,imageLimit,folder:researchRoot=logical}=study
  const {runId,kind,status,updatedAtUtc,phase,modelVersion,dataIdentity,startedAtUtc,
    elapsedSeconds,updates,budget,errorCode,terminal,...other}=item
  check(studyOf(runId)?.kinds===kinds&&studyOf(runId)?.root===logical&&physicalStudy(study,researchRoot)&&kind===kinds[runId],'identity_conflict')
  check(['running','completed','failed_closed','stopped','blocked'].includes(status)&&text(phase),'status_invalid')
  check(utc(updatedAtUtc)&&(startedAtUtc===null||utc(startedAtUtc)&&Date.parse(startedAtUtc)<=Date.parse(updatedAtUtc))&&
    (elapsedSeconds===null||Number.isFinite(elapsedSeconds)&&elapsedSeconds>=0),'timing_invalid')
  check([modelVersion,dataIdentity,errorCode].every(value=>value===null||text(value,400)),'metadata_invalid')
  check([updates,budget].every(n=>n===null||Number.isSafeInteger(n)&&n>=0&&n<=200)&&
    (updates===null||budget===null||updates<=budget),'updates_invalid')
  if(kind==='research_arm')check(registeredArms.has(runId),'identity_conflict')
  if(researchRoot===independenceResearchRoot||successorPackages.has(logical))verifyIndependence(item,study)
  if(researchRoot===preparationResearchRoot){
    check(kind==='offline_diagnostic'&&status==='completed'&&modelVersion==='spatial_joint_v1'&&
      other.metrics?.实验包==='independence-164-v1'&&other.metrics.实验组==='J+F'&&other.metrics.D===0&&other.metrics.G===0,
      'preparation_conflict')
  }
  if(structuredStudy(study))verifyStudyCounts(item,study)
  let bound=null,evidence=[]
  if(status==='running'){
    check(terminal===null,'running_terminal_conflict')
  }else{
    check(terminal?.path===researchRoot+'/'+runId+'.json','terminal_invalid')
    bound=bind(runId,terminal,'.json',researchRoot)
    const original=JSON.parse(read(root,bound.path,1024*1024,bound.sha256).bytes)
    const record=originalRecord(item)
    check(original.schema==='ai-painter-research-record-v1'&&original.taskId===taskId&&
      isDeepStrictEqual(original.record,record),'terminal_conflict')
    check(Array.isArray(original.evidence)&&original.evidence.length<=128,'evidence_invalid')
    evidence=original.evidence.map(ref=>{
      check(ref?.path?.startsWith('.runtime/ai-painter/')&&ref.path.length<=512&&
        ref.path.slice(9).split('/').every(p=>/^[a-z0-9][a-z0-9._-]*$/i.test(p))&&digest(ref.sha256),'evidence_invalid')
      return {path:ref.path,sha256:ref.sha256}
    })
  }
  if(researchRoot===structureRoot){
    check(bound&&status==='completed'&&updates===0&&budget===0&&other.metrics?.D===0&&other.metrics?.G===0&&
      other.resources?.device==='cpu'&&evidence.length===1&&evidence[0].path===researchRoot+'/analysis.json','diagnostic_invalid')
    const analysis=JSON.parse(read(root,evidence[0].path,1024*1024,evidence[0].sha256).bytes)
    check(analysis.schema==='ai-painter-object-structure-v1'&&analysis.runId===runId&&analysis.taskId===taskId&&
      analysis.trainingGranted===false&&isDeepStrictEqual(analysis.record,originalRecord(item))&&
      Array.isArray(analysis.states)&&analysis.states.length===3&&analysis.states.every((state,i)=>
        state.id===['init','A10','B10'][i]&&digest(state.sha256)),'diagnostic_conflict')
  }
  if(bound&&kind==='research'){
    const raw=evidence.filter(b=>b.path===researchRoot+'/terminal.json')
    check(raw.length===1,'controller_terminal_missing')
    const terminal=JSON.parse(read(root,raw[0].path,1024*1024,raw[0].sha256).bytes)
    const record=originalRecord(item)
    check(terminal.runId===runId&&terminal.status===status&&terminal.trainingGranted===false&&
      isDeepStrictEqual(terminal.record,record),'controller_terminal_conflict')
    if(successorPackages.has(logical))check(terminal.executionState===status,'controller_terminal_conflict')
    if(staged(study)){
      const refs=terminal.evidence
      const childIds=Object.keys(kinds).filter(id=>id!==runId)
      check(Array.isArray(refs)&&refs.length===childIds.length&&childIds.every(id=>{
        const child=observations.find(row=>row?.runId===id)?.terminal
        return child&&refs.some(ref=>ref?.path===child.path&&ref.sha256===child.sha256)
      }),'child_binding_conflict')
    }
  }
  check(Array.isArray(other.images)&&other.images.length<=imageLimit,'images_invalid')
  const images=other.images.map(image=>{
    check(text(image?.label)&&image.path?.startsWith(researchRoot+'/images/')&&
      !image.path.slice(researchRoot.length+8).includes('/'),'image_invalid')
    return {...bind(runId,image,'.png',researchRoot),label:image.label}
  })
  return {runId,kind,modelVersion,dataIdentity,startedAtUtc,elapsedSeconds,updatedAtUtc,updates,budget,phase,status,errorCode,
    loss:facts(other.loss),metrics:facts(other.metrics),resources:facts(other.resources),images,terminal:bound,evidence}
}
