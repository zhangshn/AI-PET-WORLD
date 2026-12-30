import 'server-only'
import {isDeepStrictEqual} from 'node:util'
import {resolveRuntimePath} from '../../../scripts/lib/runtime-working-directory.mjs'
import {readCommittedWeatherProgress} from '@/server/world-player-access/weather-progress.mjs'
import {createProductionWorldRuntimeStore} from '@/world/runtime/world-runtime-production-store'
import {readNaturalPlayerWeather} from '@/world/runtime/natural-player-history'
import type {NaturalWorldJson, NaturalWorldRuntimeSaveRecord, NaturalWorldEvolutionEvent} from '@/world/runtime/world-runtime-schema'
import {committedMapSources, weatherServiceEvidence} from './natural-map-review.mjs'

const ownerId='mvp-natural-owner-001', expectedPlayerId='mvp-natural-player-001', worldId='mvp-natural-world-001'
const query={ownerId,worldId,expectedPlayerId}
function check(ok:unknown):asserts ok{
  if(!ok)throw Error('world_state_unavailable')
}
function object(value:NaturalWorldJson){
  check(value && typeof value==='object'&&!Array.isArray(value))
  return value
}
function point(value:NaturalWorldJson){
  const {x,y}=object(value)
  check(typeof x==='number'&&typeof y==='number'&&x>=0&&x<=1024&&y>=0&&y<=768)
  return {x,y}
}
function polygon(region:NaturalWorldJson){
  const value=object(region).polygon
  check(Array.isArray(value)&&value.length>=3&&value.length<=4096)
  return value.map(point)
}
function geometry(record:NaturalWorldRuntimeSaveRecord){
  const {terrainRegions,walkableRegions,collisionRegions,objectFootprints}=record.worldFacts.payload
  const state=record.worldState.payload
  check(isDeepStrictEqual(state.objects,objectFootprints))
  const objects=objectFootprints.map(item=>{
    const {kind,objectId,footprint,blocksMovement}=item
    const {x,y}=point(footprint),{width,height}=object(footprint)
    check(typeof objectId==='string'&&/^natural-[a-f0-9]+:object:\d{3}$/.test(objectId)&&
      typeof kind==='string'&&/^[a-z_]{1,40}$/.test(kind)&&typeof blocksMovement==='boolean'&&
      typeof width==='number'&&width>0&&x+width<=1024&&typeof height==='number'&&height>0&&y+height<=768)
    return {id:objectId.slice(-3),kind,x,y,width,height,blocksMovement}
  })
  check(new Set(objects.map(o=>o.id)).size===objects.length)
  const terrain=terrainRegions.map(r=>{
    check(typeof r.kind==='string'&&/^[a-z_]{1,40}$/.test(r.kind))
    return {kind:r.kind,points:polygon(r)}
  })
  return {terrain,objects,walkable:walkableRegions.map(polygon),collision:collisionRegions.map(polygon)}
}
function eventRow(record:NaturalWorldRuntimeSaveRecord,event:NaturalWorldEvolutionEvent,geometryIndex:number){
  const {tick,stateVersion,eventCursor}=record
  const {evolution,climate}=record.worldState.payload.environment
  const stamp=object(evolution).logicalEndUtc
  check(typeof stamp==='string'&&Number.isFinite(Date.parse(stamp))&&
    event.toTick===tick&&event.toStateVersion===stateVersion&&event.cursor===eventCursor)
  const fields=event.changes.map(c=>c.fieldId)
  return {tick,stateVersion,cursor:eventCursor,date:new Date(stamp).toISOString().slice(0,10),geometryIndex,
    kind:event.eventKind==='maintenance'?'maintenance':'evolution',
    road:fields.filter(f=>f.startsWith('terrainRegions.')&&f.includes('-path.polygon.')).length,
    walkable:fields.filter(f=>f.startsWith('walkableRegions.')).length,
    weatherFields:fields.filter(f=>/^environment\.(T2M|RH2M|PRECTOTCORR|WS2M)$/.test(f)).length,
    changes:fields.length,weather:readNaturalPlayerWeather(evolution,climate)}
}

// Bounded, newest first. Reuse the original receipt reader to avoid a fresh ancestry walk for every day.
async function history(current:NaturalWorldRuntimeSaveRecord,sha:string){
  const source=await committedMapSources()
  let live=source.current(),record=current
  check(live.sha256===sha)
  const maps:ReturnType<typeof geometry>[]=[],events:ReturnType<typeof eventRow>[]=[]
  while(record.eventCursor>0&&events.length<32){
    const commit=object(object(record.worldState.payload.environment.evolution).commit)
    const {before,event}=source.bundle(live,commit.businessKey,commit.eventSha256)
    const prior:NaturalWorldRuntimeSaveRecord=JSON.parse(before.bytes)
    check(event.before.expectedFileSha256===before.sha256&&prior.ownerId===ownerId&&prior.playerId===expectedPlayerId&&prior.worldId===worldId&&
      prior.eventCursor===record.eventCursor-1&&prior.tick===event.fromTick&&prior.stateVersion===event.fromStateVersion&&
      event.previousEventSha256===(prior.eventCursor===0?null:object(object(prior.worldState.payload.environment.evolution).commit).eventSha256))
    const projected=geometry(record)
    const index=maps.findIndex(map=>isDeepStrictEqual(projected,map))
    events.push(eventRow(record,event,index<0?maps.push(projected)-1:index))
    live=before
    record=prior
  }
  check(events.length>0)
  return {events,maps}
}

async function serviceState(record:NaturalWorldRuntimeSaveRecord,fileSha256:string){
  try{
    const report=await weatherServiceEvidence()
    check(report.current.fileSha256===fileSha256&&report.current.tick===record.tick&&report.predecessor.status==='verified_exhausted')
    const {predecessor,successor}=report
    const q=successor.qualification
    return {status:'exhausted', starts:Number(predecessor.committedModelStarts),
      remaining:Number(predecessor.remainingModelStarts),exitCode:Number(predecessor.nativeExitCode),
      batches:Number(predecessor.batchesIssued),priorDays:Number(predecessor.priorDays),
      saved:report.savedInput?.status==='verified'&&report.savedInput.store?.sha256===fileSha256,
      successorBlocked:successor.status==='no_qualified_continuation'||successor.binding?.status==='no_registered_weather_successor',
      rejected:q?.status==='rejected'&&q.capabilityVersion==='sakaerat-weather-300-continuation-v6'?
        {date:new Date(q.recordedAtUtc).toISOString().slice(0,10),days:Number(q.firstDay.days),
         candidate:Number(q.firstDay.candidate),parent:Number(q.firstDay.parent),persistence:Number(q.firstDay.persistence)}:null}
  }catch{
    const p=await readCommittedWeatherProgress(record,fileSha256)
    const status=p.day===record.tick&&['exhausted','stopped'].includes(p.status)?p.status:'unavailable'
    return {status,starts:null,remaining:null,exitCode:null,batches:null,priorDays:null,saved:null,successorBlocked:null,rejected:null}
  }
}

export async function readNaturalWorldState(){
  const {readNatural,readNaturalTransition}=createProductionWorldRuntimeStore(resolveRuntimePath('data/world-runtime'))
  check(readNatural&&readNaturalTransition)
  const head=await readNatural(query)
  check(head.status==='found'&&head.record&&head.fileSha256)
  const {record,fileSha256}=head
  const {worldSeed,worldProfileId,regionId,playerId}=record
  const businessKey=object(object(record.worldState.payload.environment.evolution).commit).businessKey
  check(typeof businessKey==='string')
  const {events,maps}=await history(record,fileSha256)
  const service=await serviceState(record,fileSha256)
  const transition=await readNaturalTransition({identity:{ownerId,playerId,worldId,worldSeed,worldProfileId,regionId},businessKey})
  check(transition.status==='found'&&transition.receipt?.fileSha256===fileSha256&&transition.event?.cursor===record.eventCursor)
  const latest=await readNatural(query)
  check(latest.status==='found'&&latest.fileSha256===fileSha256)
  return {scope:'development_map',worldId,checkedAt:new Date().toISOString(),events,maps,service}
}
export type StateView=Awaited<ReturnType<typeof readNaturalWorldState>>
