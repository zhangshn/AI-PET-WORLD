import {installArchivedNaturalFrameFixture} from './helpers/natural-frame-store.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {isGameMapFrame} from '../../src/world/game-map-frame/game-map-frame-schema.ts'
import {assembleNaturalCurrentFrame,staleNaturalMap} from '../../src/world/game-map-frame/natural-current-frame.mjs'
import {readCurrentNaturalFrameCandidate} from '../lib/natural-current-frame-source.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex')

const archivedFixture = installArchivedNaturalFrameFixture()

test('normal current-frame entry binds genuine layers and opaque pixels to matching committed state without public approval',async()=>{
 const v=await readCurrentNaturalFrameCandidate(),r=JSON.parse(fs.readFileSync(v.sources.store.path)),f=r.worldFacts.payload,frame=v.frame
 assert(isGameMapFrame(frame));assert.equal(v.token,frame.frameId.slice('natural-game-frame-'.length))
 assert.equal(frame.worldId,r.worldId);assert.equal(frame.tick,r.tick);assert.equal(v.state.stateVersion,r.stateVersion);assert.equal(v.state.eventCursor,r.eventCursor)
 assert.equal(v.condition.channels.length,23);assert.equal(v.state.statePayloadSha256,r.statePayloadSha256);assert.equal(v.state.event.eventSha256,r.worldState.payload.environment.evolution.commit.eventSha256)
 for(const [actual,src] of [[frame.terrainLayer.regions,f.terrainRegions],[frame.walkableLayer.regions,f.walkableRegions],[frame.collisionLayer.regions,f.collisionRegions]])
  assert.deepEqual(actual.map(x=>[x.sourceId,x.polygon]),src.map(x=>[x.sourceId,x.polygon]))
 assert.deepEqual(frame.objectLayer.objects.map(x=>x.sourceObjectId),f.objectFootprints.map(o=>o.objectId))
 assert.deepEqual(frame.collisionLayer.blockedObjectIds,f.objectFootprints.filter(o=>o.blocksMovement).map(o=>o.objectId))
 assert.equal(frame.interactionLayer.items.length,f.objectFootprints.length)
 for(const [i,o] of f.objectFootprints.entries()){
   const item=frame.interactionLayer.items[i];assert.equal(item.kind,'inspect');assert.equal(item.sourceObjectId,o.objectId);assert.deepEqual(item.bounds,o.footprint)
 }
 const buf=v.readImage();assert.equal(v.image.sha256,hash(buf));buf[0]=0;assert.equal(hash(v.readImage()),v.image.sha256)
 assert.equal(frame.visualLayer.status,'candidate');assert.equal(frame.visualLayer.approvedFrameId,null);assert(!Object.hasOwn(frame.visualLayer,'imageUrl'))
 assert.equal(frame.visualLayer.imageSha256,v.image.sha256);assert.deepEqual(v.dimensions,{width:1024,height:768})
 const rock=f.objectFootprints.find(o=>o.kind==='rock'),p={space:'native',x:rock.footprint.x+1,y:rock.footprint.y+1}
 assert.equal(v.query(p,rock.objectId).interactions[0].sourceObjectId,rock.objectId);assert.throws(()=>v.query(p,'invented'))
 assert.deepEqual(v.query({x:(p.x+.5)/1024,y:(p.y+.5)/768,space:'normalized'}).pixel,{x:p.x,y:p.y})
})
test('current token is content-bound, and the normal reader has no old-head or private path selector',async()=>{
 const v=await readCurrentNaturalFrameCandidate()
 assert.equal((await readCurrentNaturalFrameCandidate({expectedToken:v.token})).token,v.token)
 for(const t of ['a'.repeat(64),'../private',''])await assert.rejects(()=>readCurrentNaturalFrameCandidate({expectedToken:t}),{code:'stale_natural_map_snapshot'})
})
test('independent stale/tampered store, descriptor, candidate and raster inputs fail before a frame is assembled',async()=>{
 const actual=await readCurrentNaturalFrameCandidate(),original={
    storeBytes:fs.readFileSync(actual.sources.store.path),descriptorBytes:fs.readFileSync(actual.sources.descriptor.path),
    snapshot:actual.snapshot,candidate:JSON.parse(fs.readFileSync(actual.sources.candidate.path)),imageBytes:actual.readImage(),assertCurrent:()=>{}}
 for(const kind of ['wrong-world','old-visual-tick','wrong-state','different-condition','old-record','different-raster','self-approved']){
   const src={...original,snapshot:structuredClone(original.snapshot),candidate:structuredClone(original.candidate)}
   if(kind==='wrong-world')src.candidate.world.worldId='foreign'
   if(kind==='old-visual-tick')src.candidate.tick--
   if(kind==='wrong-state')src.snapshot.stateVersion--
   if(kind==='different-condition')src.descriptorBytes=Buffer.from(src.descriptorBytes.toString()+' ')
   if(kind==='old-record')src.storeBytes=Buffer.concat([src.storeBytes,Buffer.from(' ')])
   if(kind==='different-raster'){src.imageBytes=Buffer.from(src.imageBytes);src.imageBytes[0]^=1}
   if(kind==='self-approved')src.candidate.published=true
   assert.throws(()=>assembleNaturalCurrentFrame(src),undefined,kind)
 }
 let current=true
 const local=assembleNaturalCurrentFrame({...original,assertCurrent(){if(!current)throw staleNaturalMap()}})
 local.frame.interactionLayer.items.length=0;assert(local.query({x:637,y:267,space:'native'}).interactions.length>0)
 current=false;assert.throws(()=>local.readImage(),{code:'stale_natural_map_snapshot'});assert.throws(()=>local.query({x:1,y:1,space:'native'}),{code:'stale_natural_map_snapshot'})
})

test('a previously opened frame stops serving pixels and map queries when the native tensor is unavailable', async t => {
  const view = await readCurrentNaturalFrameCandidate()
  const candidate = JSON.parse(fs.readFileSync(view.sources.candidate.path,'utf8'))
  const nativePath = fs.realpathSync(candidate.artifacts['native-rgb.npy'].path)
  const lstat = fs.lstatSync
  t.mock.method(fs, 'lstatSync', function (file, ...args) {
    if (file === nativePath) throw Object.assign(new Error('isolated missing tensor'), {code:'ENOENT'})
    return lstat.call(fs, file, ...args)
  })
  assert.throws(() => view.readImage(), {code:'stale_natural_map_snapshot'})
  assert.throws(() => view.query({space:'native', x:0, y:0}), {code:'stale_natural_map_snapshot'})
})

test('a channel contract change expires both an open frame and a fresh read', async () => {
  const frame = await readCurrentNaturalFrameCandidate()
  const descriptor = JSON.parse(fs.readFileSync(frame.sources.descriptor.path))
  const contract = path.resolve(descriptor.contract.path)
  assert.equal(contract, path.join(fs.realpathSync(process.cwd()), 'data/ai-painter/system-governance/ai-painter-complete-map-condition-contract-v1.json'))
  assert.equal(fs.realpathSync(contract), contract)
  assert.equal(fs.statSync(contract).nlink, 1)
  assert.equal(path.dirname(process.cwd()), fs.realpathSync(path.join(archivedFixture.project,'tmp')))
  const original = fs.readFileSync(contract)
  const changed = JSON.parse(original)
  changed.tensorContract.channelOrder.reverse()
  try {
    fs.writeFileSync(contract, JSON.stringify(changed))
    assert.throws(() => frame.readImage(), {code:'stale_natural_map_snapshot'})
    assert.throws(() => frame.query({space:'native', x:0, y:0}), {code:'stale_natural_map_snapshot'})
    await assert.rejects(readCurrentNaturalFrameCandidate(), /immutable source has changed/)
  } finally {
    fs.writeFileSync(contract, original)
  }
  assert.equal(hash(frame.readImage()), frame.image.sha256)
})

test('an open day-30 frame expires when the maintenance commit advances only the save version', async () => {
  const {project, store} = archivedFixture
  const maintainedSha = 'c332e70428226a65c4c467ad3a5a8f7b80a79d5820a3b59899b480832ce9f719'
  const businessKey = '1ed773e90e0bc4d51505b7f72c030fcf2da34c3208bb29b475082f86ac2b2c3d'
  const archive = store + '.evolution/' + businessKey + '.' + maintainedSha + '.record.json'
  const nextBytes = fs.readFileSync(path.join(project, archive))
  assert.equal(hash(nextBytes), maintainedSha)
  const privateRoot = fs.realpathSync(process.cwd())
  assert.equal(path.dirname(privateRoot), fs.realpathSync(path.join(project, 'tmp')))
  const head = path.join(privateRoot, store)
  assert.equal(fs.realpathSync(head), head)
  assert.equal(fs.statSync(head).nlink, 1)
  const priorBytes = fs.readFileSync(head)
  const before = await readCurrentNaturalFrameCandidate()
  const next = JSON.parse(nextBytes)
  assert.equal(hash(priorBytes), before.sources.store.sha256)
  assert.deepEqual([before.state.tick, before.state.stateVersion, next.tick, next.stateVersion], [30, 31, 30, 32])
  assert.equal(next.worldState.payload.environment.evolution.logicalEndUtc, before.state.logicalEndUtc)
  assert.notEqual(next.worldFactsPayloadSha256, before.state.worldFactsPayloadSha256)
  try {
    fs.writeFileSync(head, nextBytes)
    assert.throws(() => before.readImage(), {code:'stale_natural_map_snapshot'})
    assert.throws(() => before.query({space:'native', x:0, y:0}), {code:'stale_natural_map_snapshot'})
  } finally {
    fs.writeFileSync(head, priorBytes)
  }
  assert.equal(hash(before.readImage()), before.image.sha256)
})

test('opened frame must not join a changed game layer with its original query, image or evidence',async()=>{
 const v=await readCurrentNaturalFrameCandidate()
 const original=structuredClone(v.frame)
 const p={x:637,y:267,space:'native'}
 const hit=v.query(p)
 assert(hit.interactions.length>0)
 const interacted=hit.interactions[0].sourceObjectId
 const obj=v.frame.objectLayer.objects.find(o=>o.sourceObjectId===interacted)
 assert(obj)
 obj.footprint.x+=1
 const stale={code:'stale_natural_map_snapshot'}
 assert.throws(()=>v.assertCurrent(),stale)
 assert.throws(()=>v.query(p),stale)
 assert.throws(()=>v.readImage(),stale)
 v.frame=original
 assert.deepEqual(v.query(p),hit)
 assert.equal(hash(v.readImage()),v.image.sha256)
})
