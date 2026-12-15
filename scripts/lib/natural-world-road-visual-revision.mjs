import assert from 'node:assert/strict'
import sharp from 'sharp'
import {baselineDigest,baselineSha256} from './natural-world-baseline-proof.mjs'
import {currentSpatialChannels} from './natural-world-current-model-input.mjs'
import {reviewCurrentRegionPath} from './natural-current-path-review.mjs'

import {readRoadInputs,verifyCommittedRoadMaintenance} from './natural-world-road-maintenance.mjs'

const asRef=v=>({path:v.id,sha256:v.sha256})

export async function projectCommittedRoadInputs({saved,before,event,prior,previousSnapshot,parentRef,archive,read}) {
  const {policy,policyRef,facts,sources}=verifyCommittedRoadMaintenance({saved,before,event,prior,previousSnapshot,read})
  const {json,bytes}=readRoadInputs(read),evidence=event.evidence
  assert.equal(parentRef.sha256,policy.parentDescriptorSha256)
  const parent=json(parentRef)
  assert.deepEqual(parent.head,policy.expectedParent)
  assert.deepEqual(parent.identity,event.identity)
  assert.deepEqual(asRef(event.historyInputRef),parent.event)
  assert.deepEqual(json(parent.event),prior.event)
  assert.deepEqual(json(parent.receipt),prior.receipt)
  assert.deepEqual(json(parent.currentSnapshot),before)
  assert.deepEqual(parent.weather,saved.worldState.payload.environment.evolution.weather)
  const controls=sources.map(({manifest,generated})=>{
    const raw=read(manifest.conditionPackPath,4*1024*1024), pack=JSON.parse(raw)
    const canonical=structuredClone(pack)
    delete canonical.conditionPackSha256
    delete canonical.identityBindings.conditionPackageSha256
    assert.equal(baselineSha256(Buffer.from(JSON.stringify(canonical))),manifest.conditionPackSha256)
    assert.equal(pack.conditionPackSha256,manifest.conditionPackSha256)
    assert.equal(pack.identityBindings.conditionPackageSha256,manifest.conditionPackSha256)
    assert.deepEqual(pack.identityBindings,manifest.identityBindings)
    assert.equal(pack.identityBindings.conditionContractSha256,parent.contract.sha256)
    assert.equal(pack.regionId,saved.regionId)
    assert.equal(pack.tick,0)
    assert.equal(manifest.conditionPackId,pack.conditionPackId)
    assert.equal(pack.worldId,saved.worldId)
    assert.equal(pack.factHash,baselineDigest({...saved.worldFacts,tick:0}))
    assert.deepEqual(pack.objectInstanceTable,parent.objectInstanceTable)
    return {pack,generated,binding:{path:manifest.conditionPackPath,sha256:baselineSha256(raw)}}
  })
  const pixels=currentSpatialChannels(facts),files=new Map(),channels=[],changedChannels=[]
  assert.deepEqual([...pixels.keys()],parent.channels.map(c=>c.id))
  for(const {pack} of controls)assert.deepEqual(pack.channels.map(c=>c.id),[...pixels.keys()])
  for(const [i,p] of parent.channels.entries()){
    const native=pixels.get(p.id),digest=baselineSha256(native)
    if(digest!==p.pixelSha256)changedChannels.push(p.id)
    for(const {pack} of controls){
      const input=pack.channels[i]
      const image=sharp(bytes(input),{limitInputPixels:1024*768,failOn:'error'})
      const meta=await image.metadata()
      assert.deepEqual([meta.format,meta.width,meta.height,meta.depth,meta.channels],['png',1024,768,'uchar',1])
      const decoded=await image.greyscale().raw().toBuffer({resolveWithObject:true})
      assert.deepEqual([decoded.info.width,decoded.info.height,decoded.info.channels],[1024,768,1])
      assert(native.equals(decoded.data),'revised condition differs from independent compiler: '+p.id)
    }
    const name='channels/'+p.id+'.png', png=await sharp(native,{raw:{width:1024,height:768,channels:1}}).toColourspace('b-w').png().toBuffer()
    files.set(name,png)
    const ref=controls[0].pack.channels[i]
    channels.push({id:p.id,path:archive+'/'+name,sha256:baselineSha256(png),pixelSha256:digest,initialSpatialSource:p.initialSpatialSource,
      currentSpatialSource:{path:ref.path,sha256:ref.sha256}})
  }
  assert.equal(baselineDigest(channels.map(c=>[c.id,c.pixelSha256])),policy.revisedChannelPixelSetSha256)
  assert.deepEqual(changedChannels,policy.changedChannels)
  const connectivity=json(parent.creation.natural_generated_facts).connectivity
  for(const c of controls)assert.deepEqual(c.generated.connectivity,connectivity)
  const route=reviewCurrentRegionPath({connectivity,facts,masks:Object.fromEntries(pixels),width:1024,height:768})
  assert.equal(route.status,'passed','revised world still cannot reach the registered exit')
  return {files,fields:{...parent,channels,geometrySha256:policy.afterGeometrySha256,spatialRevision:{
    kind:'road_end_maintenance',policy:policyRef,parentDescriptor:parentRef,migration:asRef(evidence.migrationArtifactRef),
    validation:asRef(evidence.validationRef),conditionPacks:controls.map(c=>c.binding),changedChannels,route}}}
}
