import fs from 'node:fs'
import path from 'node:path'
import { getWorkRecordingContext } from './work-producers.mjs'

const observerKey=Symbol.for('ai-pet-world.local-work-recording.observer.v1')
const implementationVersion='mvp-acceptance-observer-136-v1'
// Qualification and research are independent of the training registry.
// Subscribe only to the fixed path, moving down when missing directories appear.
// Recheck after subscribing so a commit between startup and watch is not lost.
function watchFixedSource(targetForRead,observe,reportFailure){
  if(!targetForRead)return null
  let watcher=null,watched=null,busy=false,pending=false,closed=false,scheduled=null
  const failed=error=>{try{reportFailure(error)}catch{/* Isolate storage failures. */}}
  function schedule(){
    if(closed)return
    pending=true
    if(busy||scheduled!==null)return
    scheduled=setImmediate(()=>{scheduled=null;void consume()})
  }
  function subscribe(){
    const target=targetForRead()
    if(!target||watched===target.directory)return
    watcher?.close()
    const active=fs.watch(target.directory,{persistent:false},(_event,filename)=>{
      const name=filename?.toString()
      if(name===undefined||name===target.next||(target.next==='attempt.sqlite'&&
        ['attempt.sqlite-journal','attempt.sqlite-wal'].includes(name)))schedule()
    })
    watcher=active
    watched=target.directory
    active.on('error',error=>{
      active.close()
      if(active===watcher&&!closed){watched=null;watcher=null;failed(error)}
    })
    if(target.directory!==targetForRead()?.directory)schedule()
  }
  async function consume(){
    if(closed)return
    busy=true
    pending=false
    try{
      try{subscribe()}catch(error){failed(error)}
      await observe()
    }catch(error){failed(error)}
    finally{busy=false;if(pending)schedule()}
  }
  return {ready:consume(),dispose(){closed=true;watcher?.close();if(scheduled!==null)clearImmediate(scheduled)}}
}

export function createWorkObserver(context) {
  let busy=false,pending=false,closed=false,watcher=null,scheduled=null,ready
  const startedAtUtc=new Date().toISOString()
  const qualification=watchFixedSource(context.qualificationWatchTarget,context.observeNativeQualification,context.qualificationFailure)
  const research=(context.researchWatchTargets??[]).map(target=>
    watchFixedSource(target,context.observeResearch,context.researchFailure))
  function schedule() {
    pending=true
    if(closed||busy||scheduled!==null)return
    scheduled=setImmediate(()=>{scheduled=null;void consume()})
  }
  async function consume() {
    if(closed)return
    if(busy){pending=true;return}
    busy=true
    try {
      // Bounded startup/event catch-up; no retry timer or spin on a failed gap.
      // New notifications received during a read are retained for the next pass.
      let moreLive=false,business=null
      for(let batch=0;batch<4&&!closed;batch++) {
        pending=false
        const result=await context.observeCommittedRegistry({limit:32})
        business=result?.coverage??null
        moreLive=result?.processed>0&&result.coverage?.liveBacklog>0&&!result.coverage.liveFailure
        if(!pending&&!moreLive)break
      }
      if(moreLive&&!closed)pending=true
      // Same existing watcher and bounded turn. No GET, timer or second runner.
      // Acceptance failure cannot repeat or change the original business.
      if(!closed&&context.consumeMvpAcceptance)try{await context.consumeMvpAcceptance({business})}catch(error){try{context.failure('mvp-acceptance-v1',error)}catch{/* A secondary acceptance receipt failure never changes the business lane. */}}
      context.saveState?.('ai-painter-registry-v1',{observerRuntime:{implementationVersion,
        researchSourceCount:research.length,processId:process.pid,startedAtUtc,observedAtUtc:new Date().toISOString(),mode:'existing_node_filesystem_watch',contextImplementationVersion:context.implementationVersion??null,acceptanceImplementation:context.mvpImplementationIdentity??null}})
    }
    catch(error){context.failure('ai-painter-registry-v1',error)}
    finally{busy=false;if(pending&&!closed)schedule()}
  }
  const directory=path.join(context.runtime,'ai-painter/current-execution-registry')
  try {
    const stat=fs.lstatSync(directory)
    if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('work_registry_watch_boundary')
    watcher=fs.watch(directory,{persistent:false},(_event,filename)=>{
      const name=filename?.toString()
      if(name===undefined||name==='current.json'||name==='events.jsonl')schedule()
    })
    watcher.on('error',error=>{context.failure('ai-painter-registry-v1',error);watcher?.close();watcher=null})
    ready=consume()
  }catch(error){context.failure('ai-painter-registry-v1',error);ready=Promise.resolve()}
  return {implementationVersion,nativeQualification:!!qualification,controlledResearch:research.length>0,researchSourceCount:research.length,
    ready:Promise.all([ready,qualification?.ready,...research.map(watch=>watch.ready)]),
    dispose(){qualification?.dispose();for(const watch of research)watch.dispose();closed=true;pending=false;if(scheduled!==null)clearImmediate(scheduled);scheduled=null;watcher?.close();watcher=null},get active(){return watcher!==null&&!closed}}
}
export function startWorkObserver() {
  const context=getWorkRecordingContext()
  const previous=globalThis[observerKey]
  if(previous?.implementationVersion!==implementationVersion||!previous.nativeQualification||
    previous.researchSourceCount!==context.researchWatchTargets.length){
    previous?.dispose()
    globalThis[observerKey]=createWorkObserver(context)
  }
  return globalThis[observerKey]
}
