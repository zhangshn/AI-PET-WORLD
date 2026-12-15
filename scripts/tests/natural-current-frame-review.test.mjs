import {installArchivedNaturalFrameFixture} from './helpers/natural-frame-store.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewCurrentRegionPath} from '../lib/natural-current-path-review.mjs'
import {rasterizePolygons} from '../lib/current-world-condition-raster.mjs'
import fs from 'node:fs'
import {compareStyleEdgeDensities,describeMorphology,readNaturalFrameAudit} from '../lib/natural-current-frame-review.mjs'
import {decomposeApprovedStyleDistance} from '../lib/ai-assisted-style-distance-attribution.mjs'

installArchivedNaturalFrameFixture()

test('attribute the mean of three RMS distances including an identical neighbor',()=>{
  const featureNames=['left','right'],featureVersion='test'
  const features={featureNames,featureVersion,vector:[0,0]}
  const model={featureNames,featureVersion,normalization:{scale:[2,0.5]}}
  const positiveSamples=[[0,0],[6,0],[0,0.5]].map((vector,i)=>({recordId:String(i),features:{...features,vector}}))
  const fingerprint={model,positiveSamples},ids=['0','1','2']
  const distance=4/(3*Math.sqrt(2))
  const grade={metrics:{nearestApprovedDistance:Number(distance.toFixed(6)),nearestApprovedRecordIds:ids}}
  const measured=decomposeApprovedStyleDistance(features,fingerprint,grade)
  assert(Math.abs(measured.distance-distance)<1e-12)
  assert(Math.abs(measured.terms[0]/distance-0.75)<1e-12)
  assert(Math.abs(measured.terms[1]/distance-0.25)<1e-12)
  assert.throws(()=>decomposeApprovedStyleDistance(features,fingerprint,{metrics:{...grade.metrics,nearestApprovedRecordIds:['0','0','2']}}))
  assert.throws(()=>decomposeApprovedStyleDistance(features,fingerprint,{metrics:{...grade.metrics,nearestApprovedDistance:1}}))
  assert.throws(()=>decomposeApprovedStyleDistance({...features,featureNames:['right','left']},fingerprint,grade))
})

test('registered exit requires a continuous walkable route after obstacles are subtracted',()=>{
  const width=5,height=3,polygon=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
  const area=(kind,p)=>({kind,polygon:p}),road=area('path_ground',polygon(0,1,5,1))
  const entry={x:0,y:1},exit={x:5,y:1}
  const connectivity={currentRegion:{regionId:'local'},edgePorts:[{edgePortId:'exit',regionId:'local',kind:'path',
    boundarySide:'east',boundaryPosition:exit,connectsToRegionId:'neighbor'}],pathGraph:{nodes:['entry_point','exit'],edges:[{source:'entry_point',target:'exit',coordinates:[entry,exit]}]}}
  function run(facts,graph=connectivity){
    const pixels=rows=>rasterizePolygons(rows,width,height)
    return reviewCurrentRegionPath({facts,connectivity:graph,width,height,masks:{
      terrain_path_ground:pixels(facts.terrainRegions.filter(r=>r.kind==='path_ground')),walkable:pixels(facts.walkableRegions),
      collision:pixels(facts.collisionRegions),terrain_water:pixels(facts.terrainRegions.filter(r=>r.kind==='water'))}})
  }
  const base={terrainRegions:[road],walkableRegions:[road],objectFootprints:[],collisionRegions:[]}
  const good=run(base)
  assert.deepEqual([good.status,good.reachedFromEntry,good.traversableCells,good.neighborTraversalVerified],['passed',5,5,false])
  assert.deepEqual(good.port,{x:4,y:1})
  const obstacle=polygon(2,1,1,1)
  for(const facts of [{...base,collisionRegions:[{polygon:obstacle}]},
    {...base,terrainRegions:[road,area('water',obstacle)]},
    {...base,objectFootprints:[{blocksMovement:true,footprint:{x:2,y:1,width:1,height:1}}]}]){
    const cut=run(facts)
    assert.deepEqual([cut.status,cut.reachedFromEntry,cut.traversableCells,cut.portSignals.walkable],['failed',2,4,true])
  }
  const diagonal=[area('path_ground',polygon(0,1,2,1)),area('path_ground',polygon(2,0,2,1)),area('path_ground',polygon(4,1,1,1))]
  assert.equal(run({...base,terrainRegions:diagonal,walkableRegions:diagonal}).reachedFromEntry,2)
  assert.equal(run({...base,terrainRegions:[],walkableRegions:[]}).reachedFromEntry,0)
  assert.equal(run(base,{...connectivity,pathGraph:{edges:[]}}).status,'not_qualified')
  const mismatch=structuredClone(connectivity);mismatch.edgePorts[0].boundaryPosition={x:5,y:0}
  assert.throws(()=>run(base,mismatch),/declared port/)
})

test('style feedback uses the selected comparable peers and retains legitimate zero values',()=>{
  const candidate = {
    featureVersion:'project-style-feature-vector-v1', width:1024, height:768,
    featureNames:['quarter_edge_density_004','native_edge_density_004','half_edge_density_004'], vector:[0.5,0,0.25]
  }
  const sample = (recordId,vector) => ({recordId,features:{...candidate,vector}})
  const samples = [sample('unused',[1,1,1]),sample('b',[0.5,0.6,0.7]),sample('a',[0.6,0.4,0.2])]
  const ids = ['a','b']
  const rows = compareStyleEdgeDensities(candidate,samples,ids)
  assert.deepEqual(rows.map(row=>[row.feature,row.actual,row.approvedMin,row.approvedMax]),[
    ['native_edge_density_004',0,0.4,0.6],['half_edge_density_004',0.25,0.2,0.7],['quarter_edge_density_004',0.5,0.5,0.6]
  ])
  assert.deepEqual(compareStyleEdgeDensities(candidate,samples,['missing','a']),[])
  assert.deepEqual(compareStyleEdgeDensities(candidate,samples,['a','a']),[])
  assert.deepEqual(compareStyleEdgeDensities(candidate,[samples[1],samples[1]],ids),[])
  assert.deepEqual(compareStyleEdgeDensities({...candidate,width:256},samples,ids),[])
  assert.deepEqual(compareStyleEdgeDensities({...candidate,vector:[0,NaN,1]},samples,ids),[])
})

test('retain abstention and scope a rock window under its recorded kind',()=>{
  const counts=describeMorphology([{kind:'rock',prediction:'vegetation'},{kind:'rock',prediction:'abstain'},{kind:'tree',prediction:'vegetation'}])
  assert.deepEqual(counts,{rock:{total:2,predictionCounts:{vegetation:1,abstain:1}},tree:{total:1,predictionCounts:{vegetation:1}}})
  assert.equal(counts.rock.predictionCounts.rock,undefined)
})

test('read only the sealed audit for the requested current sources',async t=>{
  if(!fs.existsSync('.runtime/ai-painter/style-fingerprints/latest.json')){t.skip('no local calibration installed');return}
  assert.throws(()=>readNaturalFrameAudit({token:'../relative'}))
  assert.equal(readNaturalFrameAudit({token:'0'.repeat(64)}),null)
  if(!fs.existsSync('data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json')){t.skip('no registered world');return}
  const {readCurrentNaturalFrameCandidate}=await import('../lib/natural-current-frame-source.mjs')
  const view=await readCurrentNaturalFrameCandidate(),report=readNaturalFrameAudit(view)
  assert(report,'enrolled historical candidate must have its sealed review')
  assert.equal(report.releaseEligible,false)
  assert.equal(report.sources.image.sha256,view.image.sha256)
  assert.deepEqual(report.programs.map(p=>p.sha256.length),report.programs.map(()=>64))
  assert.throws(()=>readNaturalFrameAudit({...view,sources:{...view.sources,descriptor:{...view.sources.descriptor,sha256:'f'.repeat(64)}}}))
  if(report.sources.image.sha256==='31ab6985d20684879f01b9f38998f25403cc0654484219775ac6bb35c0b8eeda'){
    const gates=Object.fromEntries(report.gates.map(g=>[g.id,g]))
    const attribution=gates.style_fingerprint.measurements.distanceAttribution
    assert.deepEqual(attribution.nearestApprovedRecordIds,gates.style_fingerprint.measurements.metrics.nearestApprovedRecordIds)
    assert.equal(attribution.features.length,98)
    assert.equal(attribution.groups[0].id,'edge_density')
    assert(Math.abs(attribution.groups[0].share-0.5434768178787897)<1e-12)
    assert(Math.abs(attribution.features.reduce((sum,row)=>sum+row.contribution,0)-attribution.distance)<1e-12)
    assert.equal(gates.terrain_path_ground.status,'passed');assert.equal(gates.water_connectivity.status,'not_applicable')
    const road=gates.current_region_path
    assert.equal(road.status,'failed')
    assert.deepEqual(road.measurements.port,{x:524,y:767})
    assert.deepEqual(road.measurements.closestReachableBoundaryCell,{x:537,y:767})
    assert.equal(road.measurements.reachedFromEntry,22324)
    assert.equal(gates.water_connectivity.measurements.waterPixels,0);assert.equal(gates.object_recognizability.status,'not_qualified')
    assert.equal(gates.object_recognizability.measurements.objects,52);assert.equal(gates.formal_visual_judge.status,'not_qualified')
    assert.equal(gates.paired_reference_fidelity.status,'not_applicable')
  }
  await view.assertCurrent()
})
