// Native Stage0, §9.27.3. Read-only evidence adapter for the existing
// REC-BOOT transaction. Never runs or adopts a training task.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { catalogPath, projectRoot } from './ai-pet-world-storage.mjs'
import { nativeReviewRuns } from '../../src/server/local-backup/native-stage0-history.mjs'
import { readCurrentExecutionRegistry } from '../../src/server/ai-painter-current-execution-registry.mjs'
import { evaluateRecovery, inspectNativeReservation, queryNativeHost, readInterruptionBinding,
  sha256, GUARD, REGISTRY, time } from './ai-painter-owned-worker-recovery-input.mjs'
import { nativeStage0ServiceCommand } from './native-stage0-formal-service.mjs'

const base = path.posix.dirname(GUARD)
const name = i => String(i).padStart(2,'0')
const nativeRoot = '.runtime/ai-painter/native-stage0-formal-training/'
const spec = 'docs/game-world-generation/AI_PAINTER_FORMAL_IMPLEMENTATION_SPEC.md'
const requiredPrograms = [spec,'docs/DOCUMENT_AUTHORITY_INDEX.md','docs/game-world-generation/REVIEW_AUTOMATION_AND_STORAGE_SPEC.md',
  'scripts/run-ai-painter-owned-worker-reboot-recovery.mjs','scripts/lib/native-stage0-interruption.mjs',
  'scripts/lib/ai-painter-owned-worker-recovery-input.mjs','scripts/lib/ai-painter-owned-worker-reboot-recovery-v1.mjs',
  'src/server/ai-painter-current-execution-registry.mjs','src/server/local-backup/native-stage0-history.mjs',
  'src/server/local-backup/native-stage0-batches.json']

// Only the configured runtime mount may redirect a path. A missing parent,
// denied read, dangling link or alternate hard link is never negative evidence.
function file(root, logical, missing = false) {
  assert(!logical.includes('\\') && !logical.includes(':') && logical.split('/').every(p=>p && p!=='.' && p!=='..'), 'invalid_path')
  const target = path.join(root,logical)
  const runtime = logical.startsWith('.runtime/')
  const boundary = fs.realpathSync(runtime ? path.join(root,'.runtime') : root)
  const physical = path.resolve(boundary, runtime ? logical.slice(9) : logical)
  assert.equal(fs.realpathSync(path.dirname(target)), path.dirname(physical), 'parent_redirect')
  const info = fs.lstatSync(target,{throwIfNoEntry:false})
  if (missing) { assert.equal(info,undefined,'unexpected_evidence: '+logical); return }
  assert(info?.isFile() && !info.isSymbolicLink() && info.nlink === 1 && info.size > 0 && info.size <= 32*1024**2,'invalid_record: '+logical)
  assert.equal(fs.realpathSync(target),physical,'redirected_record')
  const bytes = fs.readFileSync(target)
  assert.equal(bytes.length,info.size)
  return bytes
}

function reader(root) {
  const seen = new Map()
  function get(p, expected, raw = false) {
    const bytes = file(root,p)
    const binding = {path:p,sha256:sha256(bytes),bytes:bytes.length}
    if (expected) assert.deepEqual(binding,expected,'binding: '+p)
    if (seen.has(p)) assert.deepEqual(binding,seen.get(p),'record_changed')
    seen.set(p,binding)
    return raw ? bytes : JSON.parse(bytes)
  }
  return {get, verify:()=>{ for (const [p,b] of seen) get(p,b,true) }, count:()=>seen.size}
}

function readEvents(run, count, get) {
  const database = new DatabaseSync(path.toNamespacedPath(catalogPath),{readOnly:true})
  try {
    const rows=database.prepare('SELECT event_id,run_id,kind,status,action,timestamp_utc,evidence_path,event_json FROM program_events WHERE run_id=? LIMIT 101').all(run)
    const keys = ['accepted','host-1','terminal']
    for(let i=1;i<=count;i++) keys.push('start-'+name(i),'committed-'+name(i))
    keys.push('start-'+name(count+1))
    assert.equal(rows.length,keys.length,'catalog_count')
    const events = new Map()
    for (const key of keys) {
      const row=rows.find(r=>r.event_id===run+'-'+key)
      const p=nativeRoot+run+'/events/'+key+'.json'
      assert(row && row.kind==='native_stage0_formal_training' && row.action==='native_stage0_formal_'+key &&
        row.evidence_path===p && row.run_id===run,'catalog_event: '+key)
      const e=JSON.parse(row.event_json), bytes=get(p,null,true), record=JSON.parse(bytes)
      assert(e.id===row.event_id && e.runId===run && e.action===row.action && e.status===row.status &&
        e.timestamp===row.timestamp_utc && e.timestamp===record.atUtc && e.evidencePath===p && e.evidenceSha256===sha256(bytes) &&
        record.runId===run && record.phase==='train' && record.eventId===key && row.status===(record.status??'recorded'),'event_binding: '+key)
      events.set(key,record)
    }
    return events
  } finally { database.close() }
}

function verifySegments(root, get, policy, events, terminal, pid) {
  const run=policy.runId, prefix=nativeRoot+run
  const n=terminal.unconfirmedSegment, pairs=policy.budget.pairsPerSegment
  assert(Number.isSafeInteger(n) && n>=2 && n<=policy.budget.segments && n===terminal.reservedSegments &&
    n===terminal.sealedSegments+1 && terminal.sealedPairs===(n-1)*pairs,'segment_census')
  const expected=Array.from({length:n},(_,i)=>name(i+1))
  assert.deepEqual(fs.readdirSync(path.join(root,prefix,'segments')).sort(),expected)
  let prior=null, last=null
  for(let i=1;i<=n;i++){
    const dir=prefix+'/segments/'+name(i)+'/', start=events.get('start-'+name(i))
    const ticket=get(dir+'ticket.json',start.ticket)
    assert(ticket.runId===run && ticket.phase==='train' && ticket.ownerRunnerPid===pid && ticket.segment===i &&
      ticket.startPair===(i-1)*pairs && ticket.endPair===i*pairs && start.segment===i && start.startPair===ticket.startPair &&
      ticket.policySha256===events.get('accepted').policy.sha256,'ticket_identity')
    assert.deepEqual(ticket.previous,prior,'ticket_predecessor')
    if(i===n) break
    const committed=events.get('committed-'+name(i))
    const seal=get(dir+'seal.json',committed.receipt)
    const out=get(dir+'result.json',seal.result), job=get(dir+'ownership.json',seal.ownership)
    const r=job.receipt, p=r.proof
    assert(seal.runId===run && seal.mode==='train' && seal.segment===i && committed.segment===i &&
      seal.endPair===i*pairs && committed.endPair===seal.endPair && seal.previousSealSha256===(prior?.receipt.sha256??null),'seal_sequence')
    assert.deepEqual(seal.ticket,start.ticket)
    assert.deepEqual(out.ticket,seal.ticket)
    assert.deepEqual(out.counts,{generator:i*pairs,discriminator:i*pairs})
    assert(out.runId===run && out.segment===i && out.workerPid===seal.workerPid && out.policySha256===ticket.policySha256,'result_identity')
    assert.deepEqual(out.stateDigest,seal.stateDigest)
    assert.deepEqual(out.checkpoint,seal.checkpoint)
    assert.equal(seal.checkpoint.path,dir+'recovery.pt')
    get(dir+'pairs.jsonl',out.pairLedger,true)
    assert(job.ok && r.ownerClosed && r.cleanupConfirmed && r.liveOwnerCleanupConfirmed && r.guardReleaseConfirmed &&
      p.killOnJobClose && p.assignedBeforeResume && p.exitCode===0 && p.activeProcessesAfterCleanup===0 &&
      p.ownerPid===r.ownerIdentity.pid && p.rootPid===out.workerPid && r.guard.identity===seal.guardIdentity,'job_receipt')
    const cleanup=get(base+'/'+seal.guardIdentity+'-native/cleanup-observation.json',seal.nativeCleanup)
    assert(cleanup.bindingBase64===p.bindingBase64 && cleanup.rootPid===p.rootPid && cleanup.activeProcessesAfterCleanup===0,'cleanup_binding')
    if(prior){
      const reap={old:prior.checkpoint,replacement:seal.checkpoint,committed:committed.receipt}
      const former=prefix+'/segments/'+name(i-1)+'/'
      for(const suffix of ['reap-intent.json','reaped.json']) assert.deepEqual(get(former+suffix),reap)
      file(root,prior.checkpoint.path,true)
    }
    last=seal
    prior={receipt:committed.receipt,checkpoint:seal.checkpoint}
  }
  assert.deepEqual(terminal.lastSealed,prior.receipt)
  assert.deepEqual(terminal.mostRecentSealedCheckpoint,prior.checkpoint)
  get(prior.checkpoint.path,prior.checkpoint,true)
  const dir=prefix+'/segments/'+name(n)+'/'
  assert.deepEqual(get(dir+'restore-proof.json').stateDigest,last.stateDigest)
  for(const p of ['worker-failure.json','pair-failure.json','recovery.pt','finalization.json'])file(root,dir+p,true)
  return prior
}

// Read both successive events from this machine, independently of the saved
// host fingerprint. Never convert a current observation into a preboot report.
function bootEvents() {
  const query = `$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$events=@(Get-WinEvent -FilterHashtable @{LogName='System';ProviderName='Microsoft-Windows-Kernel-General';Id=12} -MaxEvents 2 -ErrorAction Stop)
if($events.Count -ne 2){throw 'boot_event_count'}
$events | ForEach-Object {
 if ($_.MachineName -ne [Environment]::MachineName){throw 'boot_host_conflict'}
 [pscustomobject]@{id=$_.Id;provider=$_.ProviderName;record=[long]$_.RecordId;utc=$_.TimeCreated.ToUniversalTime().ToString('o')}
} | ConvertTo-Json -Compress`
  return JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',
    Buffer.from(query,'utf16le').toString('base64')],{maxBuffer:16384,windowsHide:true,timeout:12000,encoding:'utf8'}))
}

export function verifyBootInterval(host, boots, opened, last) {
  assert.equal(boots.length,2)
  const [after,before]=boots
  for(const event of boots) assert(event.id===12 && event.provider==='Microsoft-Windows-Kernel-General' &&
    Number.isSafeInteger(event.record) && event.record>0,'native_boot_identity')
  assert(after.record===host.BootEventRecordId && before.record<after.record &&
    time(after.utc)===time(host.BootEventUtc) && Math.abs(time(after.utc)-time(host.OsBootUtc))<=1000 &&
    time(before.utc)<time(opened) && time(opened)<time(last) && time(last)<time(host.OsBootUtc) &&
    time(last)<time(after.utc),'native_boot_interval')
}

function verifyUnusedRegistry(root, current, profile) {
  assert(current.ok && current.registrySha256===profile.registry.sha256 &&
    current.registry.registryRevision===profile.registry.revision && current.registry.activeExecution===null &&
    current.registry.nextMachineAction===null,'registry_not_idle')
  const rows=file(root,path.posix.dirname(REGISTRY)+'/events.jsonl').toString().trim().split(/\r?\n/).map(s=>JSON.parse(s))
  assert.equal(rows.length,profile.registry.revision)
  assert.equal(rows.at(-1).currentSha256,current.registrySha256)
  assert(rows.every((r,i)=>r.registryRevision===i+1 && r.runId!==profile.runId &&
    r.latestTrainingRunId!==profile.runId),'use_registered_recovery')
}

function verifyPackage(root, get, profile, registration) {
  const run=registration.runId, prefix=nativeRoot+run
  const opening=get(prefix+'/opening.json',profile.opening)
  const policy=get(registration.policy,opening.policy)
  assert(opening.policy.sha256===registration.policyHash && policy.runId===run && policy.service.realRunRoot===prefix &&
    opening.runId===run && opening.phase==='train' && opening.automaticRetries===0 && policy.automaticRetries===0 &&
    opening.maximumSegments===policy.budget.segments && time(opening.runDeadlineUtc)===time(opening.startedAtUtc)+policy.budget.maxRunSeconds*1000,
  'opening_identity')
  const dispatch=get(prefix+'-qualification/formal-dispatch.json',opening.grant)
  assert(dispatch.runId===run && dispatch.policySha256===registration.policyHash && dispatch.mode==='formal_stage0_single_attempt' &&
    time(dispatch.startBeforeUtc)>time(opening.startedAtUtc) && time(dispatch.startBeforeUtc)-time(opening.startedAtUtc)<=600000,'expired_grant')
  const phases=['cpu','gpu-first24','gpu-last24','pair','restore']
  const refs=[dispatch.qualification.cpu,...dispatch.qualification.phases]
  assert.equal(refs.length,phases.length)
  phases.forEach((p,i)=>{
    const terminal=get(prefix+'-qualification/'+p+'-'+registration.policyHash+'/terminal.json',refs[i])
    assert(terminal.runId===run && terminal.status==='completed','qualification_failed')
    assert.deepEqual(terminal.policy,opening.policy)
  })
  for(const ref of policy.programs) {
    const bytes=readInterruptionBinding(root,profile,ref)
    assert.equal(bytes.length,ref.bytes)
  }
  for(const ref of [policy.sourceOperands,policy.sourceRelease,policy.trainMembership,policy.validationMembership]){
    assert.equal(sha256(file(root,ref.path)),ref.sha256,'source_data_changed')
  }
  assert.equal(sha256(fs.readFileSync(policy.service.interpreter.path)),policy.service.interpreter.sha256)
  return {opening,policy}
}

export async function auditNativeStage0Interruption(root,bound) {
  const {profile:p,profileSha256}=bound
  assert.equal(root,projectRoot)
  assert(p.schema==='ai-painter-owned-worker-reboot-recovery-profile-v5' &&
    p.failureCase==='native_stage0_expired_interruption_v1' && p.guard.path===GUARD && p.registry.path===REGISTRY &&
    p.caseId==='native-deadline-'+p.guard.sha256.slice(0,24),'native_profile_identity')
  const bytes=file(root,bound.profilePath)
  assert.equal(sha256(bytes),profileSha256)
  assert.deepEqual(JSON.parse(bytes),p,'profile_changed')
  const registration=Object.values(nativeReviewRuns).find(v=>v.runId===p.runId)
  assert(registration && /^stage0-native-256-support-structure-v[1-9]\d*$/.test(p.runId),'unknown_native_registration')
  const {get,verify,count}=reader(root)
  assert.equal(p.programBindings.length,requiredPrograms.length)
  for(const logical of requiredPrograms){
    const wanted=p.programBindings.find(v=>v.path===logical)
    assert(wanted,'missing_program: '+logical)
    const bytes=get(logical,wanted,true)
    if(logical===spec) assert(bytes.toString().includes(p.schema),'native_rule_not_registered')
  }
  const {opening,policy}=verifyPackage(root,get,p,registration)
  const prefix=nativeRoot+p.runId
  const terminal=get(prefix+'/terminal.json',p.failure)
  assert(terminal.runId===p.runId && terminal.phase==='train' && terminal.status==='failed_closed' &&
    terminal.reason==='absolute run deadline reached' && time(terminal.atUtc)>=time(opening.runDeadlineUtc) &&
    terminal.stageAdvanceAllowed===false && terminal.worldEntryAllowed===false,'unconfirmed_deadline')
  assert(Number.isInteger(terminal.sealedSegments) && terminal.sealedSegments>0 &&
    terminal.sealedSegments<policy.budget.segments,'native_sealed_count')
  const events=readEvents(p.runId,terminal.sealedSegments,get)
  assert.deepEqual(events.get('terminal').source,p.failure)
  assert.equal(events.get('terminal').status,terminal.status)
  assert.deepEqual(events.get('accepted').policy,opening.policy)
  const {parent}=events.get('host-1')
  const launch=get(prefix+'/launches/formal-native-stage0-gpu-1/launch-receipt.json',parent.receipt)
  assert.deepEqual(fs.readdirSync(path.join(root,prefix,'activations')).sort(),['01.json','claim-1'])
  assert.deepEqual(get(prefix+'/activations/01.json').policy,opening.policy)
  assert.deepEqual(launch.runnerArgs,['--candidate',p.runId,'--serve','1'])
  assert(launch.processId===parent.pid && parent.activation===1 && launch.status==='background_process_started' &&
    launch.runnerPath==='scripts/run-native-stage0-formal-training.mjs' &&
    launch.runnerSha256===policy.programs.find(x=>x.path===launch.runnerPath)?.sha256 &&
    launch.processStartIdentity===parent.pid+':'+launch.processCreationDateUtc,'native_host_identity')
  const prior=verifySegments(root,get,policy,events,terminal,parent.pid)
  const n=terminal.unconfirmedSegment, start=events.get('start-'+name(n))
  const ticket=get(prefix+'/segments/'+name(n)+'/ticket.json',start.ticket)
  assert.equal(ticket.runDeadlineUtc,opening.runDeadlineUtc)
  const active=fs.lstatSync(path.join(root,GUARD),{throwIfNoEntry:false})
  const location=active ? GUARD : base+'/reboot-recovery-'+p.caseId+'/guard.json'
  const guard=get(location,{...p.guard,path:location})
  const job=inspectNativeReservation(root,policy,{...terminal,missingOrInvalid:'ownership',terminalStatus:terminal.status,
    policySha256:registration.policyHash,ticketSha256:start.ticket.sha256,lastSealSha256:prior.receipt.sha256,
    restoredFromSealSha256:prior.receipt.sha256},location)
  assert.equal(job.guardSha256,p.guard.sha256)
  const heartbeat=get(prefix+'/segments/'+name(n)+'/heartbeat.json',p.heartbeat)
  assert.equal(heartbeat.utc,job.lastHeartbeatUtc)
  assert.equal(heartbeat.workerPid,job.workerPid)
  assert(time(opening.startedAtUtc)<time(ticket.issuedAtUtc) && time(ticket.issuedAtUtc)<time(ticket.segmentDeadlineUtc) &&
    time(ticket.segmentDeadlineUtc)<=time(opening.runDeadlineUtc) && time(start.atUtc)<=time(guard.recordedAtUtc) &&
    time(heartbeat.utc)<time(terminal.atUtc),'job_outside_run')
  const local=await nativeStage0ServiceCommand('--candidate',p.runId,'--status')
  assert(local.status==='failed_closed' && local.host?.alive===false && local.host.pid===parent.pid &&
    Object.values(local.qualifications).length===5 && Object.values(local.qualifications).every(v=>v==='completed'),'service_not_closed')
  const oldRoot=base+'/reboot-recovery-'+p.machineAuditCase
  assert(/^[a-z0-9-]{1,64}$/.test(p.machineAuditCase))
  const old=get(oldRoot+'/audit.json',p.machineAudit), intent=get(oldRoot+'/intent.json'),result=get(oldRoot+'/result.json')
  assert(old.status==='eligible_for_quarantine' && old.profileSha256===intent.profileSha256 &&
    intent.profileSha256===result.profileSha256 && intent.auditSha256===p.machineAudit.sha256 &&
    sha256(get(oldRoot+'/intent.json',null,true))===result.intentSha256 && result.status==='quarantined_not_cleanup_certified' &&
    old.caseId===p.machineAuditCase && time(old.host.ObservedUtc)<time(opening.startedAtUtc),'historical_machine_identity')
  const current=await readCurrentExecutionRegistry(root)
  verifyUnusedRegistry(root,current,p)
  const boots=bootEvents(),host=queryNativeHost()
  verifyBootInterval(host,boots,opening.startedAtUtc,job.lastHeartbeatUtc)
  assert.equal(old.host.MachineIdentitySha256,host.MachineIdentitySha256,'historical_host_changed')
  assert(time(host.OsBootUtc)<time(terminal.atUtc),'terminal_predates_boot')
  assert(!host.Processes.some(x=>/native[_-]stage0|world_weather_scheduled_runtime/i.test(x.CommandLine??'') &&
    /^(pythonw?|node|owner)\.exe$/i.test(x.Name) && x.Pid!==process.pid),'other_native_worker')
  verify()
  const decision=evaluateRecovery({historical:{guard,started:{ownerPid:job.ownerPid},observation:{rootPid:job.workerPid},
    preBoot:old,inputs:p},
    registry:current,host,currentGuardSha256:active?job.guardSha256:null,priorNativeBoot:boots[1]})
  return {...decision,schema:'ai-painter-owned-worker-reboot-recovery-audit-v1',caseId:p.caseId,
    recordedAtUtc:new Date().toISOString(),profileSha256,host,boots,originalMachineAudit:p.machineAudit,
    registry:{ok:current.ok,sha256:current.registrySha256,revision:current.registry.registryRevision,activeExecution:null},
    failure:p.failure,job,guardSha256:active?job.guardSha256:null,nativeObservationMissing:true,
    verifiedRecords:count(),programCount:policy.programs.length,committedEvents:events.size}
}
