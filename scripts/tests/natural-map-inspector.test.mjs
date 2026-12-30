import {installArchivedNaturalFrameFixture} from './helpers/natural-frame-store.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {nativePixelAt} from '../../src/world/game-map-frame/natural-map-inspector-coordinates.mjs'
import {inspectPixel,roadChanges} from '../../src/app/local-backup/work/natural-map/state-geometry.mjs'
import fs from 'node:fs'
import {syncBuiltinESMExports} from 'node:module'
import {naturalMapReview,parseNaturalMapReview,projectObjectDiagnostic,safeMapPoint,safeMapSummary} from '../../src/server/local-backup/natural-map-review.mjs'

const url='http://localhost:3000/api/local-backup/natural-map-review',token='a'.repeat(64)
const archived=installArchivedNaturalFrameFixture()

test('click keeps native pixel centres under zoom, mobile layout and scrolling',()=>{
  for(const w of [365,730,1024,2048]){
    const rect={left:-18.5,top:-132.75,width:w,height:w*0.75}
    for(const [x,y] of [[0,0],[112,235],[810,320],[1023,767]]){
      assert.deepEqual(nativePixelAt(rect.left+(x+.5)*w/1024,rect.top+(y+.5)*rect.height/768,rect,1024,768),{x,y})
    }
    assert.equal(nativePixelAt(rect.left-1,rect.top,rect,1024,768),null)
    assert.deepEqual(nativePixelAt(rect.left+w,rect.top+rect.height,rect,1024,768),{x:1023,y:767})
    assert.equal(nativePixelAt(0,0,{...rect,width:0},1024,768),null)
  }
})
test('development map request accepts no external world, snapshot, path or image selectors',()=>{
  assert.deepEqual(parseNaturalMapReview(url+'?view=state'),{kind:'state'})
  for(const args of ['view=stale','view=state&worldId=other','view=state&view=state',
    'view=state&path=../source','view=state&image=1','view=state&token='+token]){
    assert.throws(()=>parseNaturalMapReview(url+'?'+args),{status:400})
  }
})

test('development map uses native pixel centres, exclusive footprint ends and collision precedence',()=>{
  const points=[{x:1,y:1},{x:4,y:1},{x:4,y:4},{x:1,y:4}]
  const obj={id:'001',x:1,y:1,width:2,height:2}
  const map={terrain:[{kind:'path_ground',points}],walkable:[points],objects:[obj],collision:[]}
  assert.deepEqual(inspectPixel(map,{x:0,y:1}),{objects:[],terrain:[],movement:'outside'})
  assert.deepEqual(inspectPixel(map,{x:2,y:2}),{objects:[obj],terrain:['path_ground'],movement:'walkable'})
  assert.deepEqual(inspectPixel({...map,collision:[points]},{x:3,y:2}),{objects:[],terrain:['path_ground'],movement:'blocked'})
})

test('development map compares like road polygons without fabricating missing coordinates',()=>{
  const map=points=>({terrain:[{kind:'path_ground',points}]})
  const a={x:10,y:3},b={x:8,y:5},c={x:12,y:9},d={x:14,y:10}
  assert.deepEqual(roadChanges(map([a,b,c]),map([a,b,c])),[])
  assert.deepEqual(roadChanges(map([a,b,d]),map([a,b,c])),[{index:2,from:c,to:d}])
  assert.equal(roadChanges(map([a,b,c,d]),map([a,b,c])),null)
})

test('API accepts exactly the current summary, bound bitmap or integer pixel',()=>{
  assert.deepEqual(parseNaturalMapReview(url),{kind:'summary'})
  assert.deepEqual(parseNaturalMapReview(url+'?token='+token+'&image=1'),{kind:'image',token})
  assert.deepEqual(parseNaturalMapReview(url+'?token='+token+'&x=1023&y=767'),{kind:'point',token,x:1023,y:767})
  for(const args of ['file=secret','image=1','token='+token,'token='+token+'&image=1&path=../secret',
    'token='+token+'&x=0&x=1&y=0','token='+token+'&x=-1&y=0','token='+token+'&x=0&y=768','token='+token+'&x=1024&y=0']){
    assert.throws(()=>parseNaturalMapReview(url+'?'+args),{status:400})
  }
})
test('candidate provenance shown in the review comes from its verified local render receipt',async t=>{
  if(!fs.existsSync('data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json'))return t.skip('local world unavailable')
  const {readCurrentNaturalFrameCandidate}=await import('../lib/natural-current-frame-source.mjs')
  const current=await readCurrentNaturalFrameCandidate()
  const receipt=JSON.parse(fs.readFileSync(current.sources.render.path))
  const summary=await naturalMapReview({kind:'summary'})
  assert.equal(summary.token,current.token)
  assert.deepEqual(summary.renderOrigin,{checkpointSha256:receipt.parent.checkpoint.sha256,
    generatorForwards:receipt.counts.generatorForwards,sourceRgbReads:receipt.counts.sourceRgbReads})
  assert.throws(()=>safeMapSummary({...current,renderOrigin:null}),{status:503})
})
test('projection publishes only explicit business fields and rejects incomplete geometry',()=>{
  const pixel={x:112,y:235},hit={pixel,terrain:[{kind:'grass',sourceId:'grass'}],onPathGround:false,movement:'blocked_by_collision',
    walkableRegionIds:[],collisionRegionIds:['collision'],store:'/private',objects:[{objectId:'tree-1',kind:'tree',footprint:{x:112,y:235,width:35,height:21},blocksMovement:true,stateRef:'/private'}]}
  const projected=safeMapPoint(hit,pixel)
  assert.deepEqual(projected.objects[0],{id:'tree-1',kind:'tree',blocksMovement:true,footprint:hit.objects[0].footprint})
  assert(!JSON.stringify(projected).includes('private'));assert.throws(()=>safeMapPoint(hit,{x:0,y:0}),{status:503})
  hit.objects[0].footprint={};assert.throws(()=>safeMapPoint(hit,pixel),{status:503})
})

test('a projected observation requires a unique matching object and a native window covering its centre',()=>{
  const footprint={x:112,y:235,width:35,height:21},window={left:88,top:204,width:83,height:83}
  const object={id:'one',kind:'rock',footprint},dims={width:1024,height:768}
  const row={objectId:'one',kind:'rock',footprint,window,prediction:'abstain',reason:'private',rgbSha256:'private'}
  const project=rows=>projectObjectDiagnostic(object,rows,dims,[{sourceObjectId:object.id,kind:object.kind,footprint}])
  for(const prediction of ['abstain','vegetation','empty','rock']){
    assert.deepEqual(project([{...row,prediction}]),{status:'diagnostic_only',prediction,window,neighborFootprints:[]})
  }
  for(const rows of [[],[row,row],[{...row,objectId:'two'}],[{...row,kind:'tree'}],
    [{...row,footprint:{...footprint,width:36}}],[{...row,window:{...window,top:0}}],
    [{...row,window:{...window,width:1024}}],[{...row,prediction:'qualified'}]]){
    assert.deepEqual(project(rows),{status:'unavailable'})
  }
})

test('crop reports other occupied rectangles from the world even when the RGB rule abstains',()=>{
  const window={left:24,top:24,width:72,height:72}
  const footprint={x:44,y:51,width:15,height:10}
  const object={id:'target',kind:'rock',footprint}
  const figures=[{objectId:object.id,kind:object.kind,footprint,window,prediction:'abstain'}]
  const at=(sourceObjectId,kind,x,y)=>({sourceObjectId,kind,footprint:{x,y,width:10,height:10}})
  const entries=[{sourceObjectId:object.id,kind:object.kind,footprint},
    at('another-rock','rock',95,95),at('bush','shrub',15,15),at('bush2','shrub',40,90),
    at('touch-right','tree',96,50),at('touch-left','tree',14,50)]
  const result=projectObjectDiagnostic(object,figures,{width:1024,height:768},entries)
  assert.equal(result.prediction,'abstain')
  assert.deepEqual(result.neighborFootprints,[{kind:'rock',count:1},{kind:'shrub',count:2}])
})

test('current point retains geometry when its sealed RGB observation cannot be verified',async t=>{
  if(!fs.existsSync('data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json'))return t.skip('local world unavailable')
  const summary=await naturalMapReview({kind:'summary'})
  assert.equal(summary.token,'23d75c9fd3bed699b71f46b8e643a444f9885e76d832e9ef7c0d056dba8c4ae4')
  const query={kind:'point',x:112,y:235,token:summary.token}
  assert.equal(summary.audit?.gates.find(g=>g.id==='object_recognizability')?.status,'not_qualified')
  const gate=id=>summary.audit.gates.find(g=>g.id===id)
  assert.equal(gate('focal_area_local_response').status,'not_applicable')
  assert.equal(gate('focal_area_local_response').repair,null)
  assert.equal(gate('object_tree_local_response').status,'passed')
  assert.equal(gate('terrain_water').status,'passed')
  assert.equal(gate('water_connectivity').status,'not_applicable')
  const baseline=await naturalMapReview(query)
  assert.equal(baseline.objects.length,1)
  assert.deepEqual(baseline.objects[0].diagnostic,{status:'diagnostic_only',prediction:'vegetation',window:{left:88,top:204,width:83,height:83},neighborFootprints:[]})
  const expected={...baseline,objects:baseline.objects.map(o=>({...o,diagnostic:{status:'unavailable'}}))}
  const original=fs.readFileSync
  let mode='missing'
  const hook=t.mock.method(fs,'readFileSync',function(file,...args){
    const name=String(file).replaceAll('\\','/')
    if(mode==='missing'&&name.endsWith('/object-readback.json'))throw Error('missing readback')
    const value=original.call(this,file,...args)
    if(mode==='swapped'&&name.endsWith('/object-readback.json'))return Buffer.concat([value,Buffer.from(' ')])
    if(mode==='old-audit'&&name.endsWith('/seal.json'))return Buffer.from(JSON.stringify({...JSON.parse(value),token:'0'.repeat(64)}))
    return value
  })
  syncBuiltinESMExports()
  try{
    for(mode of ['missing','swapped','old-audit'])assert.deepEqual(await naturalMapReview(query),expected,mode)
  }finally{hook.mock.restore();syncBuiltinESMExports()}
  assert.deepEqual(await naturalMapReview(query),baseline)
  const empty=await naturalMapReview({...query,x:0,y:0});assert.deepEqual(empty.objects,[]);assert(empty.terrain.length)
  await assert.rejects(naturalMapReview({...query,token:'0'.repeat(64)}),{status:409,code:'stale_natural_map_snapshot'})
})

test('a later same-day road revision invalidates the original review image token',async()=>{
  const old=await naturalMapReview({kind:'summary'})
  const before=fs.readFileSync(archived.store)
  const revision='c332e70428226a65c4c467ad3a5a8f7b80a79d5820a3b59899b480832ce9f719'
  const key='1ed773e90e0bc4d51505b7f72c030fcf2da34c3208bb29b475082f86ac2b2c3d'
  const next=fs.readFileSync(archived.project+'/'+archived.store+'.evolution/'+key+'.'+revision+'.record.json')
  assert.equal(old.tick,JSON.parse(next).tick)
  assert.equal(old.stateVersion+1,JSON.parse(next).stateVersion)
  try {
    fs.writeFileSync(archived.store,next)
    await assert.rejects(naturalMapReview({kind:'image',token:old.token}),{status:409,code:'stale_natural_map_snapshot'})
  } finally {fs.writeFileSync(archived.store,before)}
})

test('a changed condition audit cannot supply passing grades on the operator page',async t=>{
  const original=fs.readSync
  let changed=false
  const mock=t.mock.method(fs,'readSync',function(fd,buffer,offset,length,position){
    const n=original.call(this,fd,buffer,offset,length,position)
    if(position===0 && n && buffer.includes('"ai-assisted-condition-alignment-audit-v1"')){
      changed=true
      buffer[0]^=1
    }
    return n
  })
  try{
    const result=await naturalMapReview({kind:'summary'})
    assert(changed)
    assert.deepEqual(result.audit,{status:'unavailable',gates:[]})
    assert.deepEqual(result.publication,{status:'unavailable'})
  }finally{mock.mock.restore()}
})

test('no registry and a different revision on the same day cannot certify a refusal or create one on read',async()=>{
  const registry='data/ai-painter/system-governance/ai-painter-capability-release-registry-v2.json'
  const summary=()=>naturalMapReview({kind:'summary'})
  const unbound=await summary()
  assert.equal(unbound.stateVersion,31)
  assert.equal(unbound.audit.status,'failed')
  assert.deepEqual(unbound.publication,{status:'unavailable'})
  fs.mkdirSync('data/ai-painter/system-governance',{recursive:true})
  fs.copyFileSync(archived.project+'/'+registry,registry,fs.constants.COPYFILE_EXCL)
  const {readCurrentNaturalFrameCandidate}=await import('../lib/natural-current-frame-source.mjs')
  const {readNaturalFrameAudit}=await import('../lib/natural-current-frame-review.mjs')
  const frame=await readCurrentNaturalFrameCandidate()
  const report=readNaturalFrameAudit(frame)
  const directory=report.reportPath.slice(0,-'/report.json'.length)
  const before=fs.readdirSync(directory)
  const result=await summary()
  assert.deepEqual(result.publication,{status:'no_matching_receipt'})
  assert.deepEqual(result.audit,unbound.audit)
  assert.deepEqual(fs.readdirSync(directory),before)
  const {readNaturalFrameRefusal}=await import('../lib/natural-frame-publication-admission.mjs')
  await assert.rejects(readNaturalFrameRefusal(frame,{...report,stateVersion:32}))
})
