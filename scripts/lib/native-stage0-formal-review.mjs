import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import {auditAiAssistedConditionAlignment} from './ai-assisted-condition-alignment.mjs'
import {auditMvp256DetailSufficiency} from './ai-painter-mvp-detail-sufficiency-v1.mjs'
import {auditProfessionalAestheticFromFrozenContract} from './ai-painter-stage4-v2-machine-review-execution-v1.mjs'
import {decodeV17ResponsibilityArtifact} from './ai-painter-stage4-mvp-v17-responsibility-artifact.mjs'
import {decideMvp256DryReview} from './ai-painter-mvp256-dry-review-decision-v1.mjs'

const historicalRunId='stage0-native-256-formal-229'
const governance='data/ai-painter/system-governance/'
const source='data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-4c32aee371b5fcaaa36b316199c7e7560892af7c0a5b908cfd6a6d44b4f0e6f7/'
const prior='.runtime/ai-painter/controller-repair-reviews/terrain-ecology-all-samples-079-20261027/'
const old='.runtime/ai-painter/ecology-terrain-detail-weight-quality-executions/terrain-detail-quality-v2-619740d4-4192-49b9-ae23-7d7083f1e95d/dry-review/cpu-review.json'
const fixed=(path,sha256)=>({path,sha256})
const manifest=fixed(source+'manifest.json','499daf40061da91ce1e367ee5c4e3493491b5e5c1701806d8c4246502e73cd23')
const split=fixed(source+'splits/validation.json','257ea164c153236e2855417455fce795bd177c9b5ac38775c438e0db18d48707')
const dryCandidate=fixed(governance+'stage4-mvp256-dry-v24-closed-loop-candidate-v1.json','ec33965acc69ca6f2e2463a6552d6a560489a8e8d2d21c7de77a7153c7d04566')
const originalComparison=fixed(old,'aa523ab5ec01bd772b37957354d47b36bb4e7c72b3e7b1a79553af6be952bce3')
const resizedRegistry=fixed(prior+'report-binding.json','5c8ea243d4d6507385c3110bc14f10b9e32a35d9e6ad9ef22f6b9f00a84dba02')
const interfaceRef=fixed(governance+'stage4-mvp-structured-object-v17-review-pack-schema-v1.json','5bbb8527c272e8f6f44425290569abace6bb86fa81883b54ae5f95f44a84d674')
const roles=['object_footprints','object_tree','object_rock','object_vegetation']
const hash=b=>createHash('sha256').update(b).digest('hex'),isHash=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h)
const json=b=>JSON.parse(b.toString('utf8').replace(/^\uFEFF/,'')),MiB=1024**2
export function verifyTerrainInputStudy(refs,failure,{json,verified}){
  const study=json(verified(refs.comparison).path)
  const baseline=json(verified(refs.baseline).path)
  assert.deepEqual(study.baseline,refs.baseline)
  assert.deepEqual(refs.probes.map(p=>p.role),['control','norm','conv','combined'])
  for(const [i,p] of refs.probes.entries()){
    const row=i<2?baseline.trials[i]:study.diagnostics[i-2]
    assert.equal(row.role,p.role)
    const sources=row.files??row.refs
    assert.deepEqual([p.scope,p.code,p.report,p.owner,p.tensors],[sources[0],sources[1],sources[3],sources[4],sources[5]])
    for(const v of [p.scope,p.code,p.tensors])verified(v)
    const job=json(verified(p.owner).path),obs=json(verified(p.report).path)
    assert(job.ok&&job.receipt.cleanupConfirmed&&job.receipt.guardReleaseConfirmed)
    assert.equal(job.receipt.proof.activeProcessesAfterCleanup,0)
    assert.deepEqual(obs.position,failure.position)
    assert.deepEqual(obs.sourceGradient,refs.gradient)
    assert.deepEqual(obs.prePairState,refs.archive)
    assert(obs.formalUpdates===0&&obs.privateD===1&&obs.privateG===0&&obs.unchangedGenerator)
    assert.equal(obs.profile,p.role)
    assert.equal(obs.allParameterStats.length,109)
    assert.equal(new Set(obs.allParameterStats.map(x=>x.indexOfParameter)).size,109)
    assert.equal(obs.tracked.length,80)
    if(i<2){
      assert.equal(obs.firstError,failure.firstError)
      assert.equal(obs.reachedG,0)
      assert(obs.allParameterStats.some(v=>v.mismatches>0))
    }else{
      assert.equal(obs.convs.length,75)
      assert.equal(obs.firstError,null)
      assert.equal(obs.reachedG,1)
      assert(obs.allParameterStats.every(v=>v.mismatches===0&&v.largestRatio<=1))
    }
  }
}
export function verifyTerrainReductionStudy(refs,failure,weightStudy,{json,verified,terrainWeights}){
  // This control did not reproduce the archived gradients exactly. Compare
  // both reductions on each invocation's own inputs, never across invocations.
  for(const stop of weightStudy?[refs.early,refs.bounded]:[refs.nonIdentical]){
    const first=json(verified(stop).path)
    assert(!first.ok&&first.receipt.cleanupConfirmed&&first.receipt.guardReleaseConfirmed)
  }
  if(!weightStudy)assert.equal(json(verified(refs.passive).path).reachedG,1)
  assert.deepEqual(refs.probes.map(p=>p.role),weightStudy?
    ['plain-weight','terrain-weight-reduction']:['matched-reductions','bias-operator-change'])
  for(const p of refs.probes){
    const scope=json(verified(p.scope).path),job=json(verified(p.owner).path),obs=json(verified(p.report).path)
    assert.deepEqual(scope.inputs[0],verified(p.code))
    verified(p.tensors)
    assert.deepEqual(scope.source,refs.failure)
    assert.equal(scope.role,p.role)
    assert(job.ok&&job.receipt.cleanupConfirmed&&job.receipt.guardReleaseConfirmed)
    assert.equal(job.receipt.proof.activeProcessesAfterCleanup,0)
    assert.deepEqual(obs.position,failure.position)
    assert.deepEqual(obs.sourceGradient,refs.gradient)
    assert.deepEqual(obs.prePairState,refs.archive)
    assert(obs.formalUpdates===0&&obs.privateD===1&&obs.privateG===0&&obs.unchangedGenerator)
    assert.equal(obs.profile,p.role)
    assert.equal(obs.bitExactOriginal,false)
    assert.equal(obs.reachedG,1)
    assert.equal(obs.firstError,null)
    assert.equal(obs.allParameterStats.length,109)
    assert.equal(new Set(obs.allParameterStats.map(v=>v.indexOfParameter)).size,109)
    assert(obs.allParameterStats.every(v=>v.mismatches===0&&v.largestRatio<=1))
    assert.equal(obs.matched.length,5)
    assert(obs.matched.every(v=>v.correctedMatchesCpu===true))
    if(weightStudy){
      assert.equal(obs.tracked.length,40)
      assert.deepEqual(obs.weightStats.map(v=>v.index),terrainWeights)
      assert.equal(obs.weightStats[0].name,'core.core.terrain.down_1.layers.0.weight')
      assert(obs.weightStats.every(v=>v.corrected.mismatches===0&&v.corrected.largestRatio<v.native.largestRatio))
    }else{
      assert.equal(obs.tracked.length,75)
      assert.equal(obs.biasStats.length,15)
      const bias=obs.biasStats.find(v=>v.index===5)
      assert.equal(bias.name,'core.core.terrain.base_stem.layers.3.bias')
      assert(bias.corrected.mismatches===0&&bias.corrected.largestRatio<bias.native.largestRatio)
    }
  }
}

// Forecast only. The original host and worker checks still use live memory.
export function workerEntryForecast(change,{json,verified},availableBytes){
  const read=r=>json(verified(r).path)
  const refs=change.failure,terminal=read(refs.terminal),failure=read(refs.workerFailure)
  const {runId,sealedSegments}=terminal
  assert.equal(change.priorEntries.length,sealedSegments)
  assert.equal(terminal.unconfirmedSegment,sealedSegments+1)
  assert.equal(failure.runId,runId)
  assert.deepEqual(failure.entryResources,failure.entryAdmission.last)
  const floor=failure.entryResources.hostMinimumBytes
  assert.equal(floor,13*2**30)
  const observations=[...change.priorEntries,{startEvent:refs.startEvent}].map(({startEvent,commit},i)=>{
    const start=read(startEvent),segment=i+1
    assert.deepEqual([start.runId,start.segment],[runId,segment])
    let row=failure
    if(segment<=sealedSegments){
      const event=read(commit),seal=read(event.receipt)
      assert.deepEqual([event.runId,event.segment,seal.runId,seal.segment],[runId,segment,runId,segment])
      assert.deepEqual(seal.ticket,start.ticket)
      row=read(seal.result)
      assert.deepEqual([row.runId,row.segment],[runId,segment])
    }else assert.equal(commit,undefined)
    assert.deepEqual(row.ticket,start.ticket)
    const host=start.initial.hostFreeBytes,worker=row.entryAdmission.first.hostFreeBytes
    assert(Number.isSafeInteger(host)&&host>=floor&&Number.isSafeInteger(worker)&&worker>=0)
    return {segment,host,worker,dropBytes:host-worker}
  })
  assert(Number.isSafeInteger(availableBytes)&&availableBytes>=0)
  const observedDropBytes=Math.max(0,...observations.map(r=>r.dropBytes))
  const estimatedWorkerFreeBytes=availableBytes-observedDropBytes
  return {observations,availableBytes,observedDropBytes,estimatedWorkerFreeBytes,minimumBytes:floor,
    projectedShortfallBytes:Math.max(0,floor-estimatedWorkerFreeBytes)}
}

export function verifyPairedNormStudy(refs,failure,{json,verified},convolution=false){
  const read=r=>json(verified(r).path)
  const study=read(refs.comparison)
  assert.equal(study.profile,convolution?'terrain-chain':'activation-normalization')
  assert.equal(study.formalUpdates,0)
  assert.equal(study.stageAdvance,false)
  if(convolution){
    const prior=read(refs.policy).pairedNormalization.failure
    assert.deepEqual(study.prior,prior.comparison)
    verifyPairedNormStudy(prior,read(prior.failure),{json,verified})
  }
  assert.deepEqual(study.inputs.failure,refs.failure)
  assert.deepEqual(study.arms.map(a=>a.role),convolution?['baseline','terrain-chain']:
    ['baseline','activation-normalization','terrain-chain'])
  const arms=study.arms.map(({role,files,largestRatio},i)=>{
    const job=read(files['owned.json']),result=read(files['result.json'])
    const scope=read(files['alignment.json']),phases=read(files['phases.json'])
    assert.deepEqual(scope.inputs.slice(0,3),[verified(files['replay.py']),verified(files['supervise.mjs']),verified(study.study)])
    assert.equal(scope.role,role)
    assert(job.ok&&job.receipt.cleanupConfirmed&&job.receipt.guardReleaseConfirmed)
    assert.equal(job.receipt.proof.activeProcessesAfterCleanup,0)
    assert.deepEqual(result.prePairState,refs.archive)
    assert.deepEqual(result.sourceGradient,refs.gradient)
    assert.deepEqual(result.position,failure.position)
    assert.deepEqual([result.formalUpdates,result.privateD,result.privateG,result.reachedG],[0,1,0,i?1:0])
    assert.equal(result.unchangedGenerator,true)
    assert.equal(result.profile,role)
    assert.equal(result.firstError,i?null:failure.firstError)
    assert.equal(result.bitExactOriginal,i===0)
    const stats=result.allParameterStats
    assert.deepEqual(stats.map(t=>t.indexOfParameter).sort((a,b)=>a-b),Array.from({length:109},(_,i)=>i))
    assert.deepEqual(stats.filter(t=>t.mismatches!==0).map(t=>t.indexOfParameter),i?[]:[0,1,108])
    assert.equal(Math.max(...stats.map(t=>t.largestRatio)),largestRatio)
    assert.equal(phases.phases.length,10)
    if(i){
      const chain=role==='terrain-chain'
      assert.equal(phases.tracked.length,chain?155:80)
      const labels=phases.phases.filter(([step])=>step==='complete').map(([,label])=>label)
      assert.equal(new Set(labels).size,5)
      for(const label of labels){
        const rows=phases.tracked.filter(([k])=>k===label)
        assert.equal(rows.length,chain?31:16)
        if(convolution){
          assert.equal(rows.filter(r=>r[2]==='conv').length,15)
          assert.equal(rows.filter(r=>r[2]==='norm').length,16)
        }
      }
    }
    for(const name of ['critical.pt','coupled.pt','card.csv'])verified(files[name])
    return result
  })
  assert.deepEqual(arms[0].critic,arms[1].critic)
  if(convolution){
    assert(study.arms[0].largestRatio>1&&study.arms[1].largestRatio<1)
    return
  }
  assert.deepEqual(arms[0].critic,arms[2].critic)
  assert(study.arms[1].largestRatio<study.arms[2].largestRatio&&study.arms[2].largestRatio<1)
}

export function verifyClockStop(refs,terminal,{json,verified,safe}){
  const read=r=>json(verified(r).path)
  const timing=read(refs.timing),wall=read(timing.wallEvent)
  const owner=read(refs.ownership),pulse=read(refs.heartbeat),restore=read(refs.restore)
  assert.equal(terminal.reason,'AssertionError [ERR_ASSERTION]: unconfirmed GPU measurement clock')
  assert.equal(owner.reason,terminal.reason)
  assert.equal(owner.receipt.proof.stopReason,terminal.reason)
  assert.equal(owner.code,'ABORT_ERR')
  assert.equal(owner.receipt.proof.rootPid,pulse.workerPid)
  assert.equal(restore.workerPid,pulse.workerPid)
  assert.deepEqual(restore.receipt,refs.lastSeal)
  assert.deepEqual(restore.checkpoint,refs.checkpoint)
  assert.deepEqual(timing.source,refs.card)
  assert.equal(timing.monotonicGapMeasured,false)
  assert.equal(timing.stageAdvanceAllowed,false)
  assert.equal(wall.provider,'Microsoft-Windows-Kernel-General')
  const change=wall.events[0]
  assert.equal(change.eventId,1)
  assert.equal(change.provider,wall.provider)
  assert(Number.isSafeInteger(change.recordId)&&Number(change.TimeDeltaInMs)>=4000)
  const samples=fs.readFileSync(safe(verified(refs.card).path),'ascii').trim().split(/\r?\n/)
  assert.equal(samples.length,timing.samples)
  assert.deepEqual(samples.slice(-2).map(s=>s.split(', ')),[timing.previous,timing.last])
  const time=row=>Date.parse(row[0].replaceAll('/','-').replace(' ','T')+'+08:00')
  assert(time(timing.previous)<=Date.parse(change.OldTime)&&Date.parse(change.NewTime)<time(timing.last))
  assert.equal(time(timing.last)-time(timing.previous),timing.gapMs)
  assert(timing.gapMs>=4000)
  verified(refs.active)
  verified(refs.unsealed)
}

export function verifyDecoderFilterStudy(refs,failure,{json,verified}){
  const read=r=>json(verified(r).path)
  const study=read(refs.comparison)
  const scope=read(study.scope)
  assert.deepEqual(scope.source,refs.failure)
  assert.deepEqual(scope.archive,refs.archive)
  assert.deepEqual(scope.gradient,refs.gradient)
  assert.deepEqual(study.arms.map(a=>a.role),['original','decoder-weight'])
  const traces=study.arms.map(({files,role},index)=>{
    const alignment=read(files['alignment.json']),job=read(files['owned.json'])
    const result=read(files['result.json'])
    assert.equal(alignment.role,role)
    assert.deepEqual(alignment.inputs.slice(0,3),[verified(files['replay.py']),verified(files['supervise.mjs']),study.scope])
    for(const key of ['source','archive','gradient','resources'])assert.deepEqual(alignment[key],scope[key])
    assert(job.ok&&job.receipt.cleanupConfirmed&&job.receipt.guardReleaseConfirmed)
    assert.equal(job.receipt.proof.activeProcessesAfterCleanup,0)
    assert.equal(result.profile,role)
    assert.deepEqual(result.position,failure.position)
    assert.deepEqual(result.prePairState,refs.archive)
    assert.deepEqual(result.sourceGradient,refs.gradient)
    assert.equal(result.firstError,index===0?failure.firstError:null)
    assert.equal(result.bitExactOriginal,index===0)
    assert.equal(result.reachedG,index)
    assert(result.unchangedGenerator&&result.actualMatches&&result.originalMatchesNative)
    assert.deepEqual([result.privateD,result.privateG,result.formalUpdates],[1,0,0])
    assert.equal(result.tracked.length,5)
    assert(result.tracked.every(t=>t.corrected===t.reference&&t.maxRoundedCPU===0))
    assert.deepEqual(result.corrected,result.reference)
    assert.equal(result.native.mismatches,1)
    assert.equal(result.corrected.mismatches,0)
    const stats=result.allParameterStats
    assert.deepEqual(stats.map(t=>t.indexOfParameter).sort((a,b)=>a-b),Array.from({length:109},(_,i)=>i))
    assert.deepEqual(stats.filter(t=>t.mismatches!==0).map(t=>t.indexOfParameter),index===0?[86]:[])
    for(const file of ['critical.pt','coupled.pt','card.csv','phases.json'])verified(files[file])
    return result
  })
  const [before,after]=traces
  for(const key of ['critic','tracked','native','corrected','reference'])assert.deepEqual(before[key],after[key])
  const unaffected=res=>res.allParameterStats.filter(t=>t.indexOfParameter!==86)
  assert.deepEqual(unaffected(before),unaffected(after))
  assert.deepEqual(study.native,before.native)
  assert.deepEqual(study.corrected,after.corrected)
}

export function verifyOrderedStudy(refs,failure,{json,verified}){
  const read=r=>json(verified(r).path)
  const study=read(refs.comparison)
  assert(study.diagnosticOnly===true&&study.admitted===false)
  assert.deepEqual(study.source.failure,refs.failure)
  assert.deepEqual(study.source.failedState,refs.archive)
  assert.deepEqual(study.source.gradient,refs.gradient)
  const roles=['original-order','fixed-order-a','fixed-order-b','decoder','activation','joint']
  assert.deepEqual(study.arms.map(a=>a.role),roles)
  const traces=study.arms.map((arm,i)=>{
    const [job,result,trace,scope]=arm.sourceEvidence.map(read)
    assert.equal(scope.role,roles[i])
    assert.deepEqual(scope.inputs.slice(0,2),[verified(arm.script),verified(arm.supervisor)])
    assert.deepEqual(scope.source,refs.failure)
    assert(job.ok&&job.receipt.cleanupConfirmed&&job.receipt.guardReleaseConfirmed)
    assert.equal(job.receipt.proof.activeProcessesAfterCleanup,0)
    assert.equal(result.profile,roles[i])
    assert.deepEqual(result.position,failure.position)
    assert.deepEqual(result.prePairState,refs.archive)
    assert.deepEqual(result.sourceGradient,refs.gradient)
    assert(result.formalUpdates===0&&result.privateG===0&&result.privateD===1&&result.unchangedGenerator)
    assert.equal(result.bitExactOriginal,false)
    assert.equal(result.allParameterStats.length,109)
    assert.deepEqual(trace.parameterGradients.map(v=>v.length),[109,109,109,109,109])
    assert.deepEqual([result.tracked.length,result.dxOps?.length??0,result.actOps?.length??0],
      [15,i===3||i===5?15:0,i>=4?135:0])
    assert(result.tracked.every(t=>t[3]===0))
    assert.equal(arm.limitRatio,Math.max(...result.allParameterStats.map(t=>t.largestRatio)))
    assert.deepEqual(arm.bad,result.allParameterStats.filter(t=>t.mismatches))
    assert.equal(arm.firstError,result.firstError)
    if(i===1||i===2){
      assert.equal(result.firstError,failure.firstError)
      assert(arm.limitRatio>1&&arm.bad.some(t=>t.indexOfParameter===108))
    }else if(i>=3){
      assert(result.firstError===null&&result.reachedG===1&&arm.limitRatio<1&&arm.bad.length===0)
    }
    return trace
  })
  assert.deepEqual(traces[1].parameterGradients,traces[2].parameterGradients)
  for(const t of traces.slice(2))assert.deepEqual(t.critic,traces[1].critic)
  assert(study.arms[5].limitRatio<Math.min(...study.arms.slice(1,5).map(v=>v.limitRatio)))
}

function sources(root){
  const runtime=fs.realpathSync(path.resolve(root,'.runtime')),started=Date.now()
  let bytes=0,reads=0
  function physical(p){
    assert(typeof p==='string'&&p.length<=1000&&!/[\\:\0]/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..'),'review path')
    let at=p.startsWith('.runtime/')?runtime:fs.realpathSync(root)
    for(const part of (p.startsWith('.runtime/')?p.slice(9):p).split('/')){
      at=path.join(at,part);assert(!fs.lstatSync(at).isSymbolicLink()&&fs.realpathSync(at)===at,'review file boundary')
    }
    return at
  }
  const raw=(p,limit=4*MiB)=>{
    assert(Date.now()-started<120000&&++reads<=512,'review read deadline or count exceeded')
    const fp=physical(p),s=fs.statSync(fp)
    assert(s.isFile()&&s.nlink===1&&s.size<=limit&&(bytes+=s.size)<=240*MiB,'review read byte bound')
    const data=fs.readFileSync(fp),end=fs.statSync(fp)
    assert.equal(s.ino,end.ino);assert.equal(s.mtimeMs,end.mtimeMs);assert.equal(data.length,s.size)
    return data
  }
  const bound=(b,expected=b?.path,limit)=>{
    assert.equal(b?.path,expected);assert(isHash(b.sha256))
    const bytes=raw(expected,limit);assert.equal(hash(bytes),b.sha256,'review binding '+expected)
    if(b.bytes!==undefined)assert.equal(b.bytes,bytes.length)
    return bytes
  }
  return {physical,raw,bound,get:b=>json(bound(b)),started}
}
export function rankNativeDevelopment(epoch,ids,rows){
  assert(Number.isSafeInteger(epoch)&&Array.isArray(ids)&&ids.length===8&&new Set(ids).size===8)
  assert.deepEqual(rows.map(r=>r.sampleId),ids)
  const counts=Object.fromEntries(roles.map(k=>[k,0]))
  let mae=0,worst=Infinity
  for(const row of rows){
    assert.equal(row.split,'validation');assert.equal(row.epoch,epoch)
    assert(Number.isFinite(row.fullRgbMae)&&row.fullRgbMae>=0&&row.fullRgbMae<=1);mae+=row.fullRgbMae
    assert.deepEqual(Object.keys(row.objectCorrelations).sort(),[...roles].sort())
    for(const k of roles){
      const value=row.objectCorrelations[k]
      if(value===null)continue
      assert(Number.isFinite(value)&&value>=-1&&value<=1);worst=Math.min(worst,value);counts[k]++
    }
  }
  assert(Object.values(counts).every(n=>n>0),'validation missing an entire object class')
  return {epoch,worstApplicableObjectCorrelation:worst,meanValidationRgbMae:mae/8,applicableImageCounts:counts,rank:[worst,-mae/8,-epoch]}
}
function assertRanking(actual,expected){
  for(const [k,v] of Object.entries(expected))assert.deepEqual(actual[k],v,'native fixed-eight metric '+k)
}
export function compareNativeDevelopment(candidate,baseline){
  const checks={meanRgbDoesNotRegress:candidate.meanValidationRgbMae<=baseline.meanValidationRgbMae,
    worstObjectStrictlyImproves:candidate.worstApplicableObjectCorrelation>baseline.worstApplicableObjectCorrelation}
  return {...checks,passed:checks.meanRgbDoesNotRegress&&checks.worstObjectStrictlyImproves}
}
function comparable(s){
  const current=s.get(manifest),ids=s.get(split).sampleIds,index=s.get(current.sourceIndex)
  assert(roles.every(k=>!current.identityPayload.continuousChannelIds.includes(k)),'original object masks require nearest-neighbor sampling')
  const historic=s.get(originalComparison).baseline,oldTerminal=s.get(historic.trainingTerminal),oldPackage=s.get(oldTerminal.executionPackage)
  assert.deepEqual(oldPackage.datasetManifest,current.identityPayload.parentDatasetRelease)
  assert.deepEqual(oldPackage.candidateContract,dryCandidate)
  const oldManifest=s.get(oldPackage.datasetManifest),oldIndex=s.get(oldManifest.sourceIndex)
  assert.deepEqual(s.get(oldPackage.validationSplit).sampleIds,ids)
  const audit=s.get(historic.audit);assert.deepEqual(audit.selectedCheckpoint,historic.checkpoint)
  s.bound(historic.checkpoint,historic.checkpoint.path,32*MiB)
  const review=s.get(resizedRegistry),identityIndex=s.get(review.inputs.find(b=>b.path===prior+'result.json'))
  const samples=ids.map(id=>{
    const currentRows=index.samples.filter(r=>r.sampleId===id),oldRows=oldIndex.samples.filter(r=>r.sampleId===id)
    assert.equal(currentRows.length,1);assert.equal(oldRows.length,1)
    const row=currentRows[0],parent=oldRows[0]
    assert.equal(row.split,'validation');assert.equal(parent.split,'validation')
    for(const k of ['image','conditionPack'])assert.deepEqual({path:row[k].path,sha256:row[k].sha256},{path:parent[k].path,sha256:parent[k].sha256})
    const observed=identityIndex.rows.find(r=>r.sampleId===id&&r.arm==='candidate')
    assert(observed&&observed.split==='validation');assert.equal(observed.identity.image.sha256,row.image.sha256);assert.equal(observed.identity.conditionPack.sha256,row.conditionPack.sha256)
    const rendered=review.resizedReferences.find(b=>b.path===prior+observed.slot+'-target-256.png')
    assert(rendered);return {row,rendered}
  })
  const reference=rankNativeDevelopment(36,ids,historic.rows);assertRanking(historic.selectionCpu,reference)
  assert.equal(reference.meanValidationRgbMae,0.06140733743086457);assert.equal(reference.worstApplicableObjectCorrelation,-0.08459185063838959)
  return {ids,samples,historic,reference}
}
export function readNativeStage0ReviewReferences({root=process.cwd()}={}){
  const {ids,reference,historic}=comparable(sources(root))
  return {source:manifest,split,ids,reference,baselineCpuReport:originalComparison,baselineCheckpoint:historic.checkpoint,subject: 'ai-cold-start-v7-v7-capacity-slot-189-bamboo-grove-v2'}
}
async function rgb(bytes,width,height){
  const im=sharp(bytes,{limitInputPixels:width*height,failOn:'error'}),m=await im.metadata()
  assert.equal(m.format,'png');assert.equal(m.width,width);assert.equal(m.height,height);assert.equal(m.channels,3);assert(!m.hasAlpha)
  return im.raw().toBuffer()
}
async function checkPrediction(s,folder,row,sample,seen){
  assert.equal(row.sourceImage.path,sample.row.image.path);assert.equal(row.sourceImage.sha256,sample.row.image.sha256)
  assert.equal(row.conditionPack.path,sample.row.conditionPack.path);assert.equal(row.conditionPack.sha256,sample.row.conditionPack.sha256)
  s.bound(row.sourceImage);const pack=s.get(row.conditionPack)
  assert(row.image.path.startsWith(folder+'/')&&row.image.path.endsWith('.png')&&!seen.has(row.image.path),'prediction location or duplicate')
  seen.add(row.image.path)
  const candidate=await rgb(s.bound(row.image,row.image.path,MiB),256,192)
  const reference=await rgb(s.bound(sample.rendered,sample.rendered.path,MiB),256,192)
  let sum=0;for(let i=0;i<candidate.length;i++)sum+=Math.abs(candidate[i]-reference[i])
  const byteMae=sum/(255*candidate.length)
  // The actual float predictions are ranked. An 8-bit PNG can differ by at most one quantization level.
  assert(Math.abs(byteMae-row.fullRgbMae)<=1/255+1e-6,'stored prediction and float RGB observation disagree')
  const measured={}
  for(const role of roles){
    const ref=pack.channels.find(c=>c.id===role)
    const source=await sharp(s.bound(ref),{limitInputPixels:1024*768}).greyscale().raw().toBuffer({resolveWithObject:true})
    assert.equal(source.info.width,1024);assert.equal(source.info.height,768);assert.equal(source.info.channels,1)
    let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0
    for(let y=0;y<192;y++)for(let x=0;x<256;x++){
      if(source.data[(4*y+2)*1024+4*x+2]<=127)continue
      const p=(y*256+x)*3
      const lum=b=>(b[p]*0.2126+b[p+1]*0.7152+b[p+2]*0.0722)/255
      const u=lum(candidate),v=lum(reference)
      n++;sx+=u;sy+=v;sxx+=u*u;syy+=v*v;sxy+=u*v
    }
    assert.equal(row.maskPixels[role],n,'independent object mask size '+role)
    const ex=n?Math.max(0,sxx-sx*sx/n):0,ey=n?Math.max(0,syy-sy*sy/n):0
    const valid=n>=2&&ey>=1e-8,reported=row.objectCorrelations[role]
    assert.equal(reported!==null,valid,'applicability of source target '+role)
    const corr=valid?(sxy-sx*sy/n)/Math.sqrt(ex*ey+1e-8):null
    // The metric operates on float RGB. Bound the displacement of the centered
    // luminance vector after PNG quantization; near-constant candidates have no informative bound.
    const delta=Math.sqrt(n)/255,slack=Math.sqrt(ex)>delta?Math.min(2,2*delta/(Math.sqrt(ex)-delta)):2
    if(valid)assert(Math.abs(corr-reported)<=slack+1e-5,'original class correlation incompatible with PNG '+role)
    measured[role]={pixels:n,applicable:valid,pngCorrelation:corr}
  }
  return {byteMae,measured}
}
async function subjectAudit(s,root,folder,v,src,epoch,runId){
  const c=s.get(dryCandidate),scope=s.get(c.frozenBindings.dryScope).preselectedSubject
  const idx=src.ids.indexOf(scope.sampleId);assert(idx>=0)
  const row=v.rows[idx],reference=src.samples[idx].row,{archive,interface:schema,evidence,subject}=v.responsibility
  assert.deepEqual(fixed(schema.path,schema.sha256),interfaceRef)
  for(const key of ['worldId','regionId','tick','factHash','visualFactManifestSha256'])assert.equal(subject[key],scope[key])
  assert.equal(subject.conditionPackSha256,scope.conditionPack.sha256);assert.equal(subject.conditionPackSha256,row.conditionPack.sha256)
  assert.equal(subject.sampleId,scope.sampleId);assert.equal(subject.split,'validation')
  assert(isHash(subject.modelStateSha256),'invalid responsibility generator identity')
  const schemaBytes=s.bound(schema),tensorBytes=s.bound(archive,folder+'/responsibilities.f32.zlib',16*MiB)
  assert.equal(evidence.tensorArchive.path,archive.path);assert.equal(evidence.tensorArchive.sha256,archive.sha256)
  const decoded=decodeV17ResponsibilityArtifact({archiveBytes:tensorBytes,evidence,expectedIdentity:subject,schemaBytes,schemaSha256:schema.sha256,candidatePackSchemaVersion:json(schemaBytes).candidatePackSchemaVersion})
  const native=s.bound(row.image),transport=s.bound(v.auditProjection,folder+'/auditor-input-1024.png',2*MiB)
  const projected=await sharp(native).resize(1024,768,{kernel:'nearest'}).raw().toBuffer()
  assert(projected.equals(await rgb(transport,1024,768)),'condition auditor projection must be exact nearest-neighbor transport')
  const thresholds=s.get(c.frozenBindings.numericReview);s.bound(thresholds.styleFingerprint,thresholds.styleFingerprint.path,4*MiB)
  const detail=await auditMvp256DetailSufficiency({candidatePath:s.physical(row.image.path),referencePath:s.physical(reference.image.path),contract:s.get(c.frozenBindings.detailReview)})
  const aesthetic=await auditProfessionalAestheticFromFrozenContract({imagePath:s.physical(row.image.path),thresholdContract:thresholds,styleFingerprintPath:s.physical(thresholds.styleFingerprint.path),expectedStyleFingerprintSha256:thresholds.styleFingerprint.sha256})
  // The legacy condition auditor resolves project-logical paths against its actual installation.
  assert.equal(fs.realpathSync(root),fs.realpathSync(process.cwd()),'existing condition auditor is bound to the installed project')
  const pack=s.get(row.conditionPack);assert.equal(pack.channels.length,23);for(const channel of pack.channels)s.bound(channel,channel.path,2*MiB)
  const alignment=await auditAiAssistedConditionAlignment({record:{recordId:runId+'-epoch-'+epoch,conditionBinding:{conditionPackPath:row.conditionPack.path,worldId:scope.worldId,tick:scope.tick},
    classification:{monsoonSeason:reference.monsoonSeason,regionalLandscapeType:null}},imagePath:v.auditProjection.path,referenceImagePath:reference.image.path})
  const decision=decideMvp256DryReview({scope,candidate:{sampleId:scope.sampleId,split:'validation',resolution:[256,192]},detail,aesthetic,alignment,responsibilityRoleCount:decoded.roleOrder.length})
  return {scopeId:scope.sampleId,decision,detail,aesthetic,alignment,archive,interface:schema,projection:v.auditProjection,
    numericContract:c.frozenBindings.numericReview,detailContract:c.frozenBindings.detailReview,projectionPurpose:'legacy_auditor_transport_only'}
}

async function readReviewPolicy(s,runId){
  assert(typeof runId==='string'&&/^[a-z0-9][a-z0-9-]{0,95}$/.test(runId),'invalid training run identity')
  const {nativeReviewRuns}=await import('../../src/server/local-backup/native-stage0-history.mjs')
  const match=/^stage0-native-256-support-structure-(v[1-9]\d*)$/.exec(runId)
  const version=runId===historicalRunId?'v1':(match?.[1]??'v2')
  const registered=nativeReviewRuns[version]
  if(match&&!/^v[2-8]$/.test(version))assert(registered?.runId===runId,'requested run differs from registered training policy')
  const policyPath=governance+'ai-painter-native-stage0-formal-training-'+version+'.json'
  const bytes=s.raw(policyPath),policy=json(bytes)
  if(registered){
    assert.equal(policyPath,registered.policy)
    assert.equal(hash(bytes),registered.policyHash,'formal review policy differs from registered batch')
  }
  assert.equal(policy.runId,runId,'requested run differs from registered training policy')
  const runRoot='.runtime/ai-painter/native-stage0-formal-training/'+runId
  assert.equal(policy.service.realRunRoot,runRoot,'different formal training root')
  assert.equal(policy.stage,0)
  assert.equal(policy.seed,20260929)
  assert.deepEqual(policy.geometry,[256,192])
  if(registered){
    const corrected=policy.sourceRelease,validation=policy.validationMembership
    const expected=Number(version.slice(1))>=14
      ?fixed('data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-825f98d31dc8744d3b55fa4a5aa2c37d9b43289176a4ac3d792fdb6c26a8963d/manifest.json','b20cb95d28f8d147188fbfe8344de87c7b90a953cf95bd02f8333332c77b7347')
      :version==='v12'||version==='v13'
      ?fixed('data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-4ddf4e39b24abdb61bffa2e9580c96ee9dd1a66e81661ad6ec733f7b73b45c0d/manifest.json','50caa71db3ed9d5a914b54a45f4c5110376c36b606c6b82e2c37beefe9c12642')
      :fixed('data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-94c693fad350b3c89e3e7ab159631b7f72f2cc1deafcfc61dfd9608b5b3acd8d/manifest.json','db31cac1ac7a88b916ce32fa68ffb0036ea61fd17d8524d4f67bba34ac0ae0a0')
    assert.deepEqual(fixed(corrected.path,corrected.sha256),expected)
    const release=s.get(corrected)
    assert.deepEqual(release.splits.validation,validation)
    assert.equal(validation.sha256,split.sha256)
    assert.deepEqual(s.get(validation),s.get(split))
    const rows=b=>s.get(b.sourceIndex).samples.filter(row=>row.split==='validation')
    const baseline=s.get(manifest)
    assert.deepEqual(rows(release),rows(baseline),'corrected validation operands changed')
    for(const key of ['channelOrder','continuousChannelIds'])assert.deepEqual(release.identityPayload[key],baseline.identityPayload[key])
    return {runRoot,policyPath,policySha256:hash(bytes),source:corrected,split:validation}
  }
  for(const [actual,expected] of [[policy.sourceRelease,manifest],[policy.validationMembership,split]]){
    assert.deepEqual(fixed(actual.path,actual.sha256),expected,'fixed review inputs differ')
  }
  return {runRoot,policyPath,policySha256:hash(bytes)}
}

export async function readNativeStage0FormalReview(epoch,{root=process.cwd(),runId=historicalRunId,heartbeatContinuation=false}={}){
  assert([12,24].includes(epoch),'only immutable development epochs 12 and 24')
  const s=sources(root),policy=await readReviewPolicy(s,runId)
  let runRoot=policy.runRoot
  if(heartbeatContinuation==='owner-1699-r4'){
    const numeric=await import('./native-stage0-numeric-v30.mjs')
    assert.equal(runId,'stage0-native-256-support-structure-v30')
    assert.equal(epoch,24,'V30 numeric recovery cannot repeat the midterm')
    const previous=runRoot+'/continuations/owner-1699'
    runRoot+='/continuations/owner-1699-r4'
    const opening=json(s.raw(runRoot+'/opening.json'))
    const p=numeric.numericEvidence
    const grant=numeric.authenticate(json(s.bound(opening.continuation,p+'/formal-dispatch.json')))
    const move=numeric.authenticate(json(s.bound(grant.migration,p+'/migration.json')))
    assert.equal(grant.domain,'WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30-1699')
    assert.equal(move.domain,grant.domain+'/migration')
    assert.equal(grant.policy.sha256,policy.policySha256)
    assert.deepEqual([grant.runId,grant.root,grant.executionId,grant.numericRevision],[runId,runRoot,heartbeatContinuation,numeric.revision])
    assert.deepEqual([move.revision,move.previous,move.original],[numeric.revision,grant.oldSeal,grant.checkpoint])
    assert.deepEqual([grant.startPair,grant.endPair,grant.sealedSegments],[1080,1152,45])
    assert.deepEqual(opening.policy,grant.policy)
    assert.deepEqual(json(s.bound(opening.resourceLedger,p+'/resource-ledger-v1.json')),grant.budget)
    assert.equal(Date.parse(opening.runDeadlineUtc)-Date.parse(opening.startedAtUtc),grant.budget.execution.usableMs)
    const old=json(s.bound(grant.oldTerminal,previous+'/terminal.json'))
    assert.equal(old.status,'failed_closed')
    assert.deepEqual(old.lastSealed,grant.oldSeal)
    const before=json(s.bound(grant.oldSeal,previous+'/segments/45/seal.json'))
    assert.deepEqual(before.stateDigest,move.stateDigest)
    assert.deepEqual(before.checkpoint,move.original)
    const first=json(s.raw(runRoot+'/segments/46/ticket.json'))
    assert.deepEqual(first.previous,{receipt:grant.oldSeal,checkpoint:move.checkpoint})
    assert.deepEqual(first.recovery.permit,opening.continuation)
    const readback=json(s.raw(runRoot+'/segments/48/final-readback-seal.json'))
    assert.deepEqual(readback.checkpoint,json(s.raw(runRoot+'/segments/48/seal.json')).checkpoint)
    assert.equal(readback.segment,48)
  }else if(heartbeatContinuation==='owner-1683'||heartbeatContinuation==='owner-1689'){
    const mod=await import('./native-stage0-formal-recovery-v30.mjs')
    const chain=heartbeatContinuation==='owner-1689'
    const {verifySignature}=mod,packagePath=chain?mod.chainPackage:mod.packagePath,recoveryRoot=chain?mod.chainRoot:mod.recoveryRoot
    assert.equal(runId,'stage0-native-256-support-structure-v30')
    assert.equal(recoveryRoot,runRoot+'/continuations/'+heartbeatContinuation)
    const opening=json(s.raw(recoveryRoot+'/opening.json'))
    const envelope=json(s.bound(opening.continuation,packagePath))
    const grant=verifySignature(envelope,s.raw('.runtime/ai-painter/machine-keys/native-stage0-formal-recovery-v30/public-key.pem'),chain)
    assert.equal(grant.policy.sha256,policy.policySha256)
    assert.equal(grant.root,recoveryRoot)
    assert.equal(grant.startPair,chain?360:24)
    assert.equal(grant.endPair,1152)
    assert.equal(Date.parse(opening.runDeadlineUtc)-Date.parse(opening.startedAtUtc),grant.budget.execution.usableMs)
    const prior=chain?mod.recoveryRoot:runRoot
    s.bound(grant.oldTerminal,prior+'/terminal.json')
    s.bound(grant.oldSeal,prior+(chain?'/segments/15/seal.json':'/segments/01/seal.json'))
    runRoot=recoveryRoot
  }else if(heartbeatContinuation){
    assert.equal(runId,'stage0-native-256-support-structure-v8')
    const original=json(s.raw(runRoot+'/opening.json'))
    const session=heartbeatContinuation===true?'heartbeat-1':heartbeatContinuation
    assert(['heartbeat-1','clock-2'].includes(session))
    const continuation=runRoot+'/continuations/'+session
    const resumed=json(s.raw(continuation+'/opening.json'))
    const policyFile=session==='clock-2'?'native-stage0-v8-clock-continuation-v1.json':'native-stage0-v8-heartbeat-continuation-v1.json'
    const grant=json(s.bound(resumed.continuation,governance+policyFile))
    if(session==='clock-2')s.bound(grant.previousContinuation,runRoot+'/continuations/heartbeat-1/terminal.json')
    assert.equal(grant.policy.sha256,policy.policySha256)
    assert.equal(grant.runDeadlineUtc,original.runDeadlineUtc)
    assert.equal(resumed.runDeadlineUtc,original.runDeadlineUtc)
    assert.equal(grant.startPair,96);assert.equal(grant.endPair,1152)
    s.bound(grant.oldTerminal,runRoot+'/terminal.json')
    s.bound(grant.seal,runRoot+'/segments/04/seal.json')
    runRoot=continuation
  }
  const folder=runRoot+'/segments/'+(epoch*2),sealBytes=s.raw(folder+'/seal.json'),seal=json(sealBytes)
  assert.equal(seal.schema,'native-stage0-durable-segment-v1');assert.equal(seal.runId,runId)
  assert.equal(seal.segment,epoch*2);assert.equal(seal.endPair,epoch*48)
  const result=json(s.bound(seal.result,folder+'/result.json')),ticket=json(s.bound(seal.ticket,folder+'/ticket.json'))
  const guard=json(s.bound(seal.ownership,folder+'/ownership.json'))
  assert.equal(result.schema,'native-stage0-formal-segment-result-v1');assert.equal(result.runId,runId);assert.equal(ticket.runId,runId)
  assert.equal(result.phase,'train');assert.equal(result.phase,seal.mode);assert.equal(result.phase,ticket.phase)
  assert.equal(result.policySha256,policy.policySha256)
  assert.equal(ticket.policySha256,result.policySha256);assert.equal(result.segment,seal.segment);assert.equal(result.endPair,seal.endPair)
  assert.deepEqual(result.counts,{generator:epoch*48,discriminator:epoch*48});assert.deepEqual(result.checkpoint,seal.checkpoint)
  assert.deepEqual(result.ticket,seal.ticket);assert.deepEqual(result.checkpointVerification.checkpoint,seal.checkpoint)
  assert.equal(result.checkpointVerification.deviceRngBytesVerified,true)
  assert(guard.ok&&guard.receipt.cleanupConfirmed&&guard.receipt.proof.rootPid===result.workerPid&&guard.receipt.proof.rootPid===seal.workerPid&&
    guard.receipt.proof.activeProcessesAfterCleanup===0&&guard.receipt.proof.exitCode===0,'unreleased or different worker')
  s.bound(seal.checkpoint,folder+'/recovery.pt',40*MiB)
  const v=result.validation;assert.equal(v.epoch,epoch);assert.deepEqual(v.checkpoint,seal.checkpoint)
  assert.equal(v.eligibility,epoch===12?'observation_only':'sole_selection_candidate')
  assert.deepEqual(Object.keys(v.stateBefore).sort(),['adamw','counts','cudaRng','history','modes','networks','rng'])
  assert(Object.values(v.stateBefore).every(isHash));assert.deepEqual(v.stateBefore,v.stateAfter);assert.deepEqual(v.stateAfter,result.stateDigest)
  if(epoch===24){
    assert.equal(result.checkpointVerification.independentCpuReconstruction,true)
    assert(isHash(result.checkpointVerification.generatorStateSha256))
    assert.equal(result.checkpointVerification.generatorStateSha256,v.responsibility.subject.modelStateSha256,'independent restored generator differs')
  }
  const measured=await measureDevelopmentImages(s,root,epoch,folder,v,runId)
  const qualityPassed=epoch===24&&measured.retention.passed&&measured.absolute.decision.status==='dry_single_world_numeric_passed_visual_approval_pending'
  assert(s.raw(folder+'/seal.json').equals(sealBytes)&&hash(s.raw(folder+'/result.json'))===seal.result.sha256&&Date.now()-s.started<120000,'review source changed or deadline exceeded')
  assert.equal(hash(s.raw(policy.policyPath)),policy.policySha256,'training policy changed during review')
  return {...measured,source:policy.source??measured.source,validationSplit:policy.split??measured.validationSplit,
    schema:'native-stage0-fixed-development-review-v1',runId,epoch,status:epoch===12?'observation_only':qualityPassed?'stage0_quality_passed':'stage0_quality_rejected',
    trainingMayContinue:epoch===12,checkpointEligibleForSelection:epoch===24,qualityPassed,stageAdvanceAllowed:false,worldEntryAllowed:false,
    trainingOutcome:'separately_decided_from_native_training_receipts',checkpoint:seal.checkpoint,segmentSeal:fixed(folder+'/seal.json',hash(sealBytes)),workerResult:seal.result}
}

// CPU-only observations are diagnostic, never an official training verdict. This
// entry accepts only real locally archived component outputs of the fixed run.
export async function inspectNativeStage0ReviewComponent({root=process.cwd(),folder}){
  assert(/^\.runtime\/ai-painter\/controller-repair-reviews\/native-stage0-formal-training-229-20261103\/worker\/cpu-review-component[-a-z0-9]*\/segments\/(24|48)$/.test(folder),'outside component evidence')
  const s=sources(root),v=json(s.raw(folder+'/observation.json')),epoch=Number(folder.split('/').at(-1))/2
  assert.equal(epoch,v.epoch)
  return {scope:'cpu_component_diagnostic',formalRunReviewed:false,...await measureDevelopmentImages(s,root,epoch,folder,v,historicalRunId)}
}
async function measureDevelopmentImages(s,root,epoch,folder,v,runId){
  const src=comparable(s),metrics=rankNativeDevelopment(epoch,src.ids,v.rows);assertRanking(v.metrics,metrics)
  const entries=[],seen=new Set()
  for(const [i,row] of v.rows.entries()){
    assert.equal(row.image.path,folder+'/validation-'+String(i).padStart(2,'0')+'.png','fixed image and sample ordering')
    const {byteMae,measured}=await checkPrediction(s,folder,row,src.samples[i],seen),before=src.historic.rows[i]
    const byObject=Object.fromEntries(roles.map(k=>[k,{candidate:row.objectCorrelations[k],baseline:before.objectCorrelations[k],
      difference:row.objectCorrelations[k]===null||before.objectCorrelations[k]===null?null:row.objectCorrelations[k]-before.objectCorrelations[k]}]))
    const worse=roles.filter(k=>byObject[k].difference!==null&&byObject[k].difference<0)
    entries.push({sampleId:row.sampleId,sourceImage:row.sourceImage,conditionPack:row.conditionPack,prediction:row.image,epoch,maskPixels:row.maskPixels,
      floatRgbMae:row.fullRgbMae,pngRgbMae:byteMae,independentMaskReadback:measured,baselineRgbMae:before.fullRgbMae,rgbMaeDelta:row.fullRgbMae-before.fullRgbMae,byObject,
      issues:[...(row.fullRgbMae>before.fullRgbMae?['higher_rgb_mae_than_fixed_baseline']:[]),...worse.map(k=>k+'_correlation_lower')]})
  }
  const retention=compareNativeDevelopment(metrics,src.reference),absolute=epoch===24?await subjectAudit(s,root,folder,v,src,epoch,runId):null
  for(const row of entries){
    if(absolute&&row.sampleId===absolute.scopeId){
      row.absoluteScope='frozen_preselected_dry_subject';row.issues.push(...absolute.decision.issueCodes)
    }else row.absoluteScope=epoch===12?'observation_only':'fixed_eight_metrics_only'
  }
  const issues=[...(!retention.passed?['validation_not_improved_without_mean_rgb_regression']:[]),...(absolute?.decision.issueCodes??[])]
  return {source:manifest,validationSplit:split,metrics,baseline:{source:originalComparison,checkpoint:src.historic.checkpoint,metrics:src.reference},retention,absolute,issues,rows:entries,
    closedSplitsRead:0,independentFinalModelAndRuntimeRelease:'separate_later_qualification',reviewedAtUtc:new Date().toISOString()}
}

// The new candidate has its own sealed parent, eligibility and release identity.
// The old eight-image and 189 calculations are deliberately shared unchanged.
export async function evaluateV31Review(id){
  return evaluateJointReview(id,false)
}

export async function evaluateV32Review(id){
  return evaluateJointReview(id,true)
}

async function evaluateJointReview(id,inherited){
  assert(/^[a-f0-9-]{36}$/.test(id))
  const api=inherited?await import('./native-stage0-order-v32.mjs'):await import('./native-stage0-order-v31.mjs')
  const {bound,ref}=api
  const o=inherited?api.inheritance():api.order(),runId=o.cfg.runId,folder=o.cfg.root+'/jobs/'+id
  if(inherited){
    const revision=api.correction({...o,handover:ref(o.cfg.root+'/handover.json')})
    assert(revision.receipt)
    Object.assign(o.cfg.source,revision.source)
  }
  const t=o.read(folder+'/ticket.json'),terminal=o.read(folder+'/terminal.json')
  assert.equal(t.phase,'review')
  assert.equal(t.order.sha256,o.anchor.sha256)
  assert.equal(t.runId,runId)
  assert.equal(terminal.ticket.sha256,ref(folder+'/ticket.json').sha256)
  assert(terminal.ok&&terminal.cleanup&&terminal.gpu&&!terminal.D&&!terminal.G)
  assert.equal(terminal.result.path,folder+'/result.json')
  const r=JSON.parse(bound(terminal.result)),epoch=t.start/48
  assert([12,24].includes(epoch))
  assert.equal(r.end,r.start)
  assert.equal(r.end,t.start)
  assert.deepEqual(t.parent,r.parent)
  bound(t.parent)
  const cp=o.read(t.parent.path)
  assert(cp.kind==='formal'&&cp.cleanup&&cp.step===r.end)
  assert.deepEqual(cp.program,t.program)
  assert.deepEqual(t.program,r.program)
  assert.equal(ref(cp.state.path).sha256,cp.state.sha256)
  const ids=JSON.parse(bound(o.cfg.source.validationMembership)).sampleIds
  const rows=r.evidence
  assert.deepEqual(rows.map(x=>x.sampleId),ids)
  const v={epoch,rows,metrics:rankNativeDevelopment(epoch,ids,rows),responsibility:r.responsibility,auditProjection:r.auditProjection}
  if(epoch===24)assert.equal(v.responsibility.subject.modelStateSha256,r.generator)
  const root=process.cwd(),s=sources(root)
  const measured=await measureDevelopmentImages(s,root,epoch,folder,v,runId)
  assert.equal(ref(terminal.result.path).sha256,terminal.result.sha256)
  const qualityPassed=epoch===24&&measured.retention.passed&&measured.absolute.decision.status==='dry_single_world_numeric_passed_visual_approval_pending'
  return {...measured,source:o.cfg.source.sourceRelease,validationSplit:o.cfg.source.validationMembership,
    schema:'native-stage0-fixed-development-review-v1',runId,epoch,status:epoch===12?'observation_only':qualityPassed?'stage0_quality_passed':'stage0_quality_rejected',
    trainingMayContinue:epoch===12,checkpointEligibleForSelection:epoch===24,qualityPassed,stageAdvanceAllowed:false,worldEntryAllowed:false,
    trainingOutcome:'separately_decided_from_native_training_receipts',checkpoint:cp.state,segmentSeal:t.parent,workerResult:terminal.result}
}
