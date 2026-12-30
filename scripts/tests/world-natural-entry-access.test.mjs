import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import test from 'node:test'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'
import * as React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {NextRequest,NextResponse} from 'next/server.js'
import * as runtimePaths from '../../scripts/lib/runtime-working-directory.mjs'
import * as scheduledWeather from '../../src/world/environment/scheduled-weather-fields.ts'
import * as daylight from '../../src/world/environment/astronomical-daylight.mjs'
import {requiresNaturalWorldPlayerGrant} from '../../src/world/runtime/natural-world-client-access.ts'

const absentPublication = {
  'node:crypto':{createHash},
  '../game-map-frame/natural-frame-publication.mjs': {readPublishedNaturalFrame:async()=>({status:'missing'})},
}
function load(file, modules) {
  if(file==='src/world/runtime/natural-player-view.ts')modules={...absentPublication,...modules}
  const source = fs.readFileSync(file, 'utf8')
  const {outputText} = ts.transpileModule(source, {compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  }})
  const exports = {}
  new Function('require', 'exports', outputText)(key => modules[key], exports)
  return exports
}

const playerHistory = load('src/world/runtime/natural-player-history.ts', {'../environment/astronomical-daylight.mjs':daylight,'../environment/scheduled-weather-fields':scheduledWeather})
const file = 'src/app/world/world-live-runtime-page.tsx'
// Isolated transport seam. No publication, model or audit qualification is created by this fixture.
test('the player page and both natural image routes pin the same current publication and return its exact bytes', async () => {
  const sharp = (await import('sharp')).default
  const bytes = await sharp({create:{width:1024,height:768,channels:3,background:'#458760'}}).png().toBuffer()
  const sha = data => createHash('sha256').update(data).digest('hex')
  const imageSha256 = sha(bytes), publishIdentity = 'c'.repeat(64)
  const published = {status:'published',bytes,imageSha256,publishIdentity,width:1024,height:768,
    pixelSha256:sha(await sharp(bytes).raw().toBuffer())}
  const grant = {ok:true,accountId:'account',username:'fixture',ownerId:'private-owner',playerId:'private-player',
    worldId:'mvp-natural-world-001',permission:'world.read'}
  const record = {worldId:grant.worldId,ownerId:grant.ownerId,playerId:grant.playerId,tick:30,stateVersion:32,
    eventCursor:0,worldState:{payload:{}}}
  const fileSha256 = '1'.repeat(64)
  let read = () => published, auth = () => grant
  const session = {authorizeWorldPlayerRead:async()=>auth()}
  const api = load('src/world/runtime/natural-player-view.ts',{
    'next/server':{NextResponse},'./natural-player-history':playerHistory,
    '../../../scripts/lib/runtime-working-directory.mjs':runtimePaths,
    '@/server/world-player-access/session.mjs':session,
    './world-runtime-production-store':{createProductionWorldRuntimeStore:() => ({
      readNatural:async()=>({status:'found',record,fileSha256}),readNaturalTransition:()=>assert.fail('unexpected transition'),
    })},
    '../game-map-frame/natural-frame-publication.mjs':{readPublishedNaturalFrame: async input => {
      assert.deepEqual(input,{record,fileSha256})
      return read()
    }},
  })
  const page = load('src/app/world/natural-world-player-page.tsx',{
    'next/headers':{headers:async()=>new Headers()},
    '@/server/world-player-access/session.mjs':session,
    '@/world/runtime/natural-player-view':api,
    './natural-world-session-form':{NaturalWorldSessionForm:()=>null},
    'react/jsx-runtime':jsx,'./natural-world-player.module.css':{default:{}},
  })
  const render = async()=>renderToStaticMarkup(await page.NaturalWorldPlayerPage({worldId:grant.worldId}))
  const html = await render()
  assert.doesNotMatch(html,/private-owner|private-player|data:image|srcset=|_next\/image/)
  const url = new URL(html.match(/<img[^>]+src="([^"]+)"/)[1].replaceAll('&amp;', '&'), 'http://localhost')
  assert.equal(url.pathname,'/api/world/game-map-runtime-frame/image')
  assert.deepEqual(Object.fromEntries(url.searchParams),{
    worldId:grant.worldId,tick:'30',stateVersion:'32',sha:imageSha256,publication:publishIdentity,
  })
  assert(!JSON.stringify(await api.readNaturalPlayerView(grant)).includes('"bytes"'))
  for (const route of ['world','ai-painter']) {
    const {GET} = load('src/app/api/'+route+'/game-map-runtime-frame/image/route.ts',{
      'next/server':{NextResponse}, '@/world/runtime/natural-world-client-access':{requiresNaturalWorldPlayerGrant},
      '@/world/runtime/natural-player-view':api,
    })
    const request = (query=url.search)=>GET(new NextRequest(url.origin+'/api/'+route+'/game-map-runtime-frame/image'+query))
    const ok = await request()
    assert.equal(ok.status,200)
    assert.equal(ok.headers.get('Cache-Control'),'private, no-store')
    assert.equal(ok.headers.get('Vary'),'Cookie')
    assert.equal(ok.headers.get('Content-Type'),'image/png')
    assert.equal(ok.headers.get('Content-Length'),String(bytes.length))
    assert.deepEqual(Buffer.from(await ok.arrayBuffer()),bytes)
    for (const [key,value] of [['sha','0'.repeat(64)],['publication','1'.repeat(64)],['tick','31'],['stateVersion','33']]) {
      const params = new URLSearchParams(url.search)
      params.set(key,value)
      assert.equal((await request('?'+params)).status,409)
    }
    assert.equal((await request(url.search+'&publication='+publishIdentity)).status,400)
    assert.equal((await request('?worldId='+grant.worldId+'&publication=bad')).status,400)
    for(const change of [{status:'unverified'},{status:'conflict'},{bytes:Buffer.from('tampered')},{width:256},
      {pixelSha256:null},{publishIdentity:'bad'},{publishIdentity:[publishIdentity]}]) {
      read=()=>({...published,...change})
      assert.equal((await request()).status,409)
      assert.doesNotMatch(await render(),/<img/)
    }
    read=()=>{throw new Error('private-storage-location')}
    const unavailable=await request()
    assert.equal(unavailable.status,503)
    assert.doesNotMatch(await unavailable.text(),/private-storage-location/)
    for (const change of [{status:'unverified'},{publishIdentity:'2'.repeat(64)},
       {bytes:Buffer.from('changed'),imageSha256:sha('changed')}]) {
      let calls=0
      read=()=>++calls===1?published:{...published,...change}
      assert.equal((await request()).status,409)
      assert.equal(calls,2)
    }
    read=()=>published
    let grants=0
    auth=()=>++grants===1?grant:{ok:false,status:401,errorCode:'player_login_required'}
    assert.equal((await request()).status,401)
    auth=()=>grant
    record.playerId='somebody-else'
    assert.equal((await request()).status,409)
    record.playerId=grant.playerId
  }
})

test('authorized natural image reads distinguish a missing publication from a broken record or an unreadable store',async()=>{
  const worldId='mvp-natural-world-001',ownerId='test-owner',playerId='test-player'
  const source=fs.readFileSync('src/world/runtime/natural-player-view.ts','utf8')
  const built=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}})
  const request=new Request('http://localhost/api/world/game-map-runtime-frame/image?worldId='+worldId)
  for(const [status,warnings,http,reason] of [
    ['empty',[],404,'natural_frame_unpublished'],
    ['failed',['game_map_runtime_frame_read_failed:EIO'],503,'natural_frame_read_unavailable'],
    ['invalid',['game_map_runtime_frame_transaction_incomplete'],409,'natural_frame_record_conflict'],
    ['invalid',['legacy_runtime_frame_missing_natural_world_authority'],409,'natural_frame_unqualified'],
    ['found',[],409,'natural_frame_unqualified'],
  ]){
    const api={},modules={
      ...absentPublication,
      '../../../scripts/lib/runtime-working-directory.mjs':runtimePaths,
      'node:path':await import('node:path'),
      'next/server':{NextResponse},
      '@/server/world-player-access/session.mjs':{authorizeWorldPlayerRead:async()=>({ok:true,ownerId,playerId,worldId,permission:'world.read'})},
      './world-runtime-production-store':{createProductionWorldRuntimeStore:()=>({
        readNatural:async()=>({status:'found',fileSha256:'1'.repeat(64),record:{worldId,tick:30,worldState:{payload:{}}}}),
        readNaturalTransition:()=>assert.fail('unexpected history read'),
      })},
      '@/world/game-map-frame':{readLatestGameMapRuntimeFrameRecord:async query=>{
        assert.deepEqual(query,{worldId,ownerId,currentTick:30})
        return {status,warnings,path:'sensitive-private-path'}
      }},
      './natural-player-history':playerHistory,
    }
    new Function('require','exports',built.outputText)(k=>{assert(Object.hasOwn(modules,k),k);return modules[k]},api)
    const reply=await api.readNaturalPlayerFrameResponse(request,worldId)
    assert.equal(reply.status,http)
    assert.equal(reply.headers.get('Cache-Control'),'private, no-store')
    assert.deepEqual(await reply.json(),{ok:false,status:reason})
  }
})
test('a player read follows a single new commit during frame lookup and fails closed if the head keeps moving', async () => {
  const grant = {permission:'world.read', worldId:'mvp-natural-world-001', ownerId:'test-owner', playerId:'test-player'}
  for (const keepMoving of [false, true]) {
    let revision = 0
    const frameTicks = []
    const api = load('src/world/runtime/natural-player-view.ts', {
      './natural-player-history':playerHistory,
      '../../../scripts/lib/runtime-working-directory.mjs':runtimePaths,
      './world-runtime-production-store': {createProductionWorldRuntimeStore:() => ({
        readNatural:async () => ({status:'found', fileSha256:String(revision).padStart(64,'0'),
          record:{worldId:grant.worldId, tick:revision, eventCursor:0, worldState:{payload:{}}}}),
        readNaturalTransition:() => assert.fail('unexpected history read'),
      })},
      '@/world/game-map-frame': {readLatestGameMapRuntimeFrameRecord:async ({currentTick}) => {
        frameTicks.push(currentTick)
        if (keepMoving || revision === 0) revision++
        return {status:'empty'}
      }},
    })
    const view = await api.readNaturalPlayerView(grant)
    assert.deepEqual(frameTicks, [0, 1])
    if (keepMoving) assert.equal(view, null)
    else assert.equal(view.tick, 1)
  }
})

test('both natural image GETs check the session, optional tick and image digest against the same current world', async t => {
  const {randomBytes} = await import('node:crypto')
  const {tmpdir} = await import('node:os')
  const path = await import('node:path')
  const {createPlayerAccessStore,WORLD_ID:worldId} = await import('../../src/server/world-player-access/store.mjs')
  const {authorizeWithStore} = await import('../../src/server/world-player-access/session.mjs')
  const parent = fs.realpathSync.native(tmpdir())
  const dir = fs.mkdtempSync(path.join(parent,'natural-image-grant-'))
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync.native(dir)),parent)
    fs.rmSync(dir,{recursive:true})
  })
  const accounts = createPlayerAccessStore(dir)
  const origin = 'http://localhost', password = randomBytes(20).toString('hex')
  await accounts.enroll(accounts.issueInvite().invite,'frame-reader',password)
  const login = await accounts.login('frame-reader',password,origin)
  const cookie = 'aipw_local_player='+login.token
  const digest = 'a'.repeat(64)
  let storeReads = 0, frameStatus = 'empty'
  const api = load('src/world/runtime/natural-player-view.ts', {
    'next/server':{NextResponse},
    '@/server/world-player-access/session.mjs':{authorizeWorldPlayerRead:(request,id)=>authorizeWithStore(request,id,()=>accounts)},
    '../../../scripts/lib/runtime-working-directory.mjs':runtimePaths,
    './world-runtime-production-store':{createProductionWorldRuntimeStore:()=>({
      readNatural:async()=>{storeReads++;return {status:'found',fileSha256:'1'.repeat(64),record:{worldId,tick:30,stateVersion:32,worldState:{payload:{}}}}},
      readNaturalTransition:()=>assert.fail('unexpected history read'),
    })},
    './natural-player-history':playerHistory,
    '@/world/game-map-frame':{readLatestGameMapRuntimeFrameRecord:async()=>({status:frameStatus,warnings:[],
      record:frameStatus==='empty'?null:{runtimeFrame:{composition:{compositeOutput:{imageSha256:digest}}}}})},
  })
  for (const route of ['world','ai-painter']) {
    const {GET} = load('src/app/api/'+route+'/game-map-runtime-frame/image/route.ts', {
      'next/server':{NextResponse}, '@/world/runtime/natural-world-client-access':{requiresNaturalWorldPlayerGrant},
      '@/world/runtime/natural-player-view':api,
    })
    const check = async (world,query,auth,http,reason) => {
      const request = new NextRequest(origin+'/api/'+route+'/game-map-runtime-frame/image?worldId='+world+query,
        {headers:auth?{cookie}:{}})
      const response = await GET(request)
      assert.equal(response.status,http,route+query)
      assert.match(response.headers.get('Cache-Control'),/private, no-store/)
      assert.equal(response.headers.get('Vary'),'Cookie')
      assert.deepEqual(await response.json(),{ok:false,status:reason},route+query)
    }
    const before = storeReads
    await check(worldId,'&tick=bad',false,401,'player_login_required')
    await check(worldId.toUpperCase(),'&tick=29&sha=bad',true,403,'world_access_denied')
    for (const query of ['&tick=','&tick=-1','&tick=3.5','&tick=9007199254740992','&tick=30&tick=30']) {
      await check(worldId,query,true,400,'runtime_tick_invalid')
    }
    await check(worldId,'&stateVersion=bad',false,401,'player_login_required')
    for (const query of ['&stateVersion=', '&stateVersion=-2', '&stateVersion=31.5', '&stateVersion=9007199254740992', '&stateVersion=32&stateVersion=32']) {
      await check(worldId,query,true,400,'runtime_state_version_invalid')
    }
    for (const query of ['&sha=','&sha=abc','&sha='+digest+'&sha='+digest]) {
      await check(worldId,query,true,400,'runtime_sha_invalid')
    }
    assert.equal(storeReads,before)
    await check(worldId,'&tick=29&sha='+digest,true,409,'natural_frame_tick_mismatch')
    await check(worldId,'&tick=31',true,409,'natural_frame_tick_mismatch')
    for (const version of [31,33]) {
      await check(worldId,'&tick=30&stateVersion='+version,true,409,'natural_frame_state_version_mismatch')
    }
    for (const query of ['','&tick=30','&tick=30&stateVersion=32','&stateVersion=32','&sha='+digest,'&tick=030&sha='+digest]) {
      await check(worldId,query,true,404,'natural_frame_unpublished')
    }
    frameStatus = 'found'
    for (const sha of [digest,'b'.repeat(64)]) {
      await check(worldId,'&tick=30&sha='+sha,true,409,'natural_frame_unqualified')
    }
    frameStatus = 'empty'
  }
})

test('before hydration all session forms use POST and cannot submit credentials in the page URL',()=>{
  const source=fs.readFileSync('src/app/world/natural-world-session-form.tsx','utf8')
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,
    jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText
  const exports={}
  const deps={'react':React,'next/navigation':{useRouter:()=>({})},'react/jsx-runtime':jsx,'./natural-world-player.module.css':{default:{}}}
  new Function('require','exports',code)(k=>deps[k],exports)
  for(const signedIn of [false,true]){
    const html=renderToStaticMarkup(jsx.jsx(exports.NaturalWorldSessionForm,{signedIn}))
    assert.match(html,/<form[^>]+method="post"/)
    assert.match(html,/<form[^>]+action="\/api\/world\/player-session"/)
    assert.match(html,/<button[^>]*type="submit"[^>]*disabled/)
  }
})
const built = ts.transpileModule(fs.readFileSync(file,'utf8'), {
  compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX},
  reportDiagnostics:true,
})
assert.deepEqual(built.diagnostics,[])

function entry({readWorld, readFrame, facts, surface}={}) {
  const unexpected = () => assert.fail('unexpected dependency invocation')
  const modules = {
    './natural-world-player-page':{NaturalWorldPlayerPage:({worldId})=>{
      assert(requiresNaturalWorldPlayerGrant(worldId))
      return jsx.jsx('h1',{children:'登录自然首区'})
    }},
    '@/world/runtime/natural-world-client-access':{requiresNaturalWorldPlayerGrant},
    'react/jsx-runtime':jsx,
    '@/world/runtime/world-runtime-gateway':{readWorldRuntimeForView:readWorld ?? unexpected},
    '@/world/game-map-frame':{readLatestGameMapRuntimeFrameRecord:readFrame ?? unexpected},
    '@/world/world-visual-painter':{buildWorldVisualFactManifest:facts ?? unexpected},
    './world-runtime-surface':{WorldRuntimeSurface:surface ?? unexpected},
  }
  const exports={}
  new Function('require','exports',built.outputText)(id=>{
    assert(Object.hasOwn(modules,id),id)
    return modules[id]
  },exports)
  return async input=>renderToStaticMarkup(await exports.WorldLiveRuntimePage(input))
}

for (const route of ['world','ai-painter']) {
  test(route+' image route denies reserved or ambiguous world identity before frame lookup',async()=>{
    const filename='src/app/api/'+route+'/game-map-runtime-frame/image/route.ts'
    const compiled=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{
      target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,
    }})
    let calls=0
    const exports={}
    const modules={
      'next/server':{NextResponse},
      '@/world/runtime/natural-world-client-access':{requiresNaturalWorldPlayerGrant},
      '@/world/runtime/natural-player-view':{readNaturalPlayerFrameResponse:async(request,worldId)=>{
        assert.equal(new URL(request.url).searchParams.get('worldId'),worldId)
        return NextResponse.json({ok:false,status:'player_login_required'},{status:401,headers:{'Cache-Control':'private, no-store'}})
      }},
      '@/world/runtime/world-runtime-store-adapter':{readWorldRuntimeSaveRecord:async ({worldId})=>({status:'found',record:{worldId,ownerId:'owner',tick:0}})},
      '@/world/world-visual-painter':{buildWorldVisualFactManifest:()=>({sourceFactIds:[]})},
      '@/world/game-map-frame':{readLatestGameMapRuntimeFrameRecord:async()=>{calls++;return {status:'empty'}}},
    }
    new Function('require','exports',compiled.outputText)(key=>modules[key]??{},exports)
    const request=query=>new NextRequest('http://localhost/api/'+route+'/game-map-runtime-frame/image?'+query)
    for(const id of ['mvp-natural-world-001','MVP-NATURAL-WORLD-001']){
      const reply=await exports.GET(request('worldId='+id+'&ownerId=owner&playerId=player'))
      assert.equal(reply.status,401)
      assert.match(reply.headers.get('Cache-Control'),/no-store/)
    }
    assert.equal((await exports.GET(request('worldId=legacy&worldId=mvp-natural-world-001'))).status,400)
    assert.equal(calls,0)
    assert.equal((await exports.GET(request('worldId=legacy'))).status,404)
    assert.equal(calls,1)
  })
}

test('the saved-world page links to the exact composite image for that world and tick', async () => {
  const worldId = 'fixture-world'
  const saveRecord = {ownerId:'owner', worldId, tick:4}
  const imageSha256 = 'c'.repeat(64)
  const runtimeFrame = {
    worldId, tick:4, tags:['composite_game_map_runtime_frame'],
    visual:{imageWidth:1, imageHeight:1}, runtimeState:{stateRefs:[]},
    layers:{terrain:[], objects:[], walkable:[], collision:[], interactions:[]},
    worldPageContract:{canShowInWorld:true},
    composition:{
      tags:['composite_game_map_runtime_frame'], compositionStatus:{canEnterWorld:true},
      compositeOutput:{imageUrl:'private/composite.png', imageSha256,
        tags:['formal_game_map_visual_judge_passed','runtime_compositor_from_ai_visual_units']},
    },
  }
  const html = await entry({
    readWorld:async () => ({isPersisted:true, saveRecord}),
    facts:() => ({sourceFactIds:['fact']}),
    readFrame:async () => ({status:'found', record:{canShowInWorld:true, runtimeFrame}}),
    surface:({imageSrc}) => jsx.jsx('a',{href:imageSrc,children:'map'}),
  })({worldId})
  const url = new URL(html.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'), 'http://localhost')
  assert.equal(url.pathname, '/api/world/game-map-runtime-frame/image')
  assert.equal(url.searchParams.get('worldId'), worldId)
  assert.equal(url.searchParams.get('tick'), '4')
  assert.equal(url.searchParams.get('sha'), imageSha256)
})

test('the world image follows the current save and serves only a matching, found frame', async t => {
  const path = await import('node:path')
  const {createHash} = await import('node:crypto')
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ1sAAAAASUVORK5CYII=', 'base64')
  const imageSha256 = createHash('sha256').update(bytes).digest('hex')
  const root = fs.mkdtempSync(path.join(process.cwd(), '.world-frame-test-'))
  const imageUrl = path.join(root, 'composite.png')
  fs.writeFileSync(imageUrl, bytes)
  t.after(() => { fs.unlinkSync(imageUrl); fs.rmdirSync(root) })
  const worldId = 'fixture-world', ownerId = 'fixture-owner'
  const saveRecord = {worldId, ownerId, tick:7}
  const facts = ['fixture-fact']
  const frame = {
    worldPageContract:{canShowInWorld:true},
    composition:{compositionStatus:{canEnterWorld:true}, compositeOutput:{imageUrl, imageSha256, imageFormat:'png',
      tags:['runtime_compositor_from_ai_visual_units','formal_game_map_visual_judge_passed']}},
  }
  let frameStatus = 'found', saveStatus = 'found', lastFrameQuery
  const deps = {
    '@/world/runtime/natural-player-view':load('src/world/runtime/natural-player-view.ts',{}),
    'node:crypto':await import('node:crypto'), 'node:path':path, 'node:fs/promises':await import('node:fs/promises'),
    'next/server':{NextResponse}, '@/world/runtime/natural-world-client-access':{requiresNaturalWorldPlayerGrant},
    '@/world/runtime/runtime-path-security':await import('../../src/world/runtime/runtime-path-security.ts'),
    '@/server/ai-pet-world-storage':{aiPetWorldPhysicalRuntimeRoot:path.join(root,'isolated-hot-runtime')},
    '@/world/runtime/world-runtime-store-adapter':{readWorldRuntimeSaveRecord:async query => {
      assert.deepEqual(query,{worldId}); return {status:saveStatus,record:saveStatus === 'found' ? saveRecord : null}
    }},
    '@/world/world-visual-painter':{buildWorldVisualFactManifest:({saveRecord: saved}) => {
      assert.equal(saved, saveRecord); return {sourceFactIds:facts}
    }},
    '@/world/game-map-frame':{readLatestGameMapRuntimeFrameRecord:async query => {
      lastFrameQuery = query
      return {status:frameStatus, record:{canShowInWorld:true, runtimeFrame:frame}}
    }},
  }
  const {GET}=load('src/app/api/world/game-map-runtime-frame/image/route.ts',deps)
  const request = query => GET(new NextRequest('http://localhost/api/world/game-map-runtime-frame/image?worldId='+worldId+query))
  const response = await request('&tick=7&sha='+imageSha256)
  assert.equal(response.status, 200)
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
  assert.equal(response.headers.get('content-type'), 'image/png')
  assert.equal(response.headers.get('x-world-runtime-image-sha256'), imageSha256)
  assert.deepEqual(lastFrameQuery, {worldId, ownerId, currentTick:7, currentSourceFactIds:facts})
  const painter = load('src/app/api/ai-painter/game-map-runtime-frame/image/route.ts',deps)
  const requestPainter = query=>painter.GET(new NextRequest('http://localhost/api/ai-painter/game-map-runtime-frame/image?worldId='+worldId+query))
  const other = '0'.repeat(64)
  await t.test('the other image path enforces a supplied digest even when stored bytes match',async()=>{
    const read = await requestPainter('&sha='+imageSha256)
    assert.equal(read.status,200)
    assert.deepEqual(Buffer.from(await read.arrayBuffer()),bytes)
    assert.equal((await requestPainter('&sha='+other)).status,404)
  })
  for (const read of [request,requestPainter]) {
    await t.test(read.name+' refuses two competing image identities',async()=>{
      const conflict = await read('&sha='+imageSha256+'&sha='+other)
      assert.equal(conflict.status,400)
    })
  }
  frameStatus = 'invalid'
  assert.equal((await request('')).status, 404)
  frameStatus = 'found'
  assert.equal((await request('&tick=6')).status, 404)
  assert.equal((await request('&sha='+ '0'.repeat(64))).status, 404)
  for (const query of ['&tick=', '&tick=7&tick=8', '&tick=1.5', '&tick=9007199254740992']) {
    assert.equal((await request(query)).status, 400)
  }
  fs.writeFileSync(imageUrl, 'changed test bytes')
  assert.equal((await request('')).status, 409)
  assert.equal((await requestPainter('&sha='+imageSha256)).status,409)
  for (const [status, expected] of [['empty',404], ['failed',503], ['invalid',409]]) {
    saveStatus = status
    assert.equal((await request('')).status, expected)
  }
})

test('a saved composite resolves through the registered runtime mount for the same world and tick', async t => {
  const path = await import('node:path')
  const {assertRuntimeCompositeImagePath} = await import('../../src/world/runtime/runtime-path-security.ts')
  const root = fs.mkdtempSync(path.join(process.cwd(), '.world-image-mount-test-'))
  const workspace = path.join(root,'project'), physical = path.join(root,'storage')
  const logical = path.join(workspace,'.runtime')
  const relative = path.join('game-map-runtime-compositor','fixture-world','7','composite.png')
  fs.mkdirSync(workspace)
  fs.mkdirSync(path.dirname(path.join(physical,relative)), {recursive:true})
  fs.symlinkSync(physical, logical, 'junction')
  t.after(() => { fs.unlinkSync(logical); fs.rmSync(root,{recursive:true}) })
  fs.writeFileSync(path.join(physical,relative),'fixture composite')
  const read = (candidate, currentTick=7, registered=physical) =>
    assertRuntimeCompositeImagePath(candidate,workspace,registered,'fixture-world',currentTick)
  assert.equal(await read(path.join(logical,relative)),path.join(physical,relative))
  assert.equal(await read(path.join(physical,relative)),path.join(physical,relative))
  await assert.rejects(read(path.join(logical,relative),8))
  await assert.rejects(read(path.join(logical,relative),7,path.join(root,'other-storage')))
})

test('formal natural namespace requires trusted player access before any store or frame lookup',async()=>{
  for(const worldId of ['mvp-natural-world-001','MVP-NATURAL-WORLD-001']){
    const html=await entry()({worldId,ownerId:'mvp-natural-owner-001',playerId:'mvp-natural-player-001'})
    assert.match(html,/登录自然首区/)
    assert.doesNotMatch(html,/<img|href="\/create-world"|mvp-natural-owner|Tick|mvp-natural-world-001/i)
  }
})

test('missing or repeated worldId never reaches the store',async()=>{
  for(const worldId of [undefined,'',['mvp-natural-world-001','other']]){
    assert.match(await entry()({worldId}),/需要指定世界/)
  }
})

test('legacy invalid or failed reads never offer replacement creation, while a truly empty result can',async()=>{
  for(const status of ['empty','invalid','failed']){
    const html=await entry({readWorld:async input=>{
      assert.deepEqual(input,{worldId:'existing-legacy-world'})
      return {isPersisted:false,readResult:{status}}
    }})({worldId:'existing-legacy-world'})
    if(status==='empty')assert.match(html,/href="\/create-world"/)
    else {assert.match(html,/世界存档暂时无法读取/);assert.doesNotMatch(html,/href="\/create-world"/)}
  }
})

test('an existing legacy world without a published frame still has no game picture',async()=>{
  const stored={ownerId:'fixture-owner',worldId:'fixture-world',tick:3}
  const html=await entry({
    readWorld:()=>({isPersisted:true,saveRecord:stored}),
    facts:()=>({sourceFactIds:['fixture-fact']}),
    readFrame:input=>{
      assert.deepEqual(input,{ownerId:stored.ownerId,worldId:stored.worldId,currentTick:3,currentSourceFactIds:['fixture-fact']})
      return {status:'empty',record:null,path:'fixture',warnings:[]}
    },
  })({worldId:stored.worldId})
  assert.match(html,/游戏 RuntimeFrame 尚未就绪/);assert.doesNotMatch(html,/<img/)
})

test('player weather accepts inclusive policy bounds and withholds out-of-domain observations', () => {
  const weather = {fieldOrder:['PRECTOTCORR','RH2M','T2M','WS2M'],units:['mm/day','%','C','m/s']}
  const read = values => playerHistory.readNaturalPlayerWeather({weather:{...weather,values}})
  assert(read([0,0,-125,0]))
  assert(read([12000,100,80,50]))
  for (const values of [[-1,50,25,2],[12001,50,25,2],[1,101,25,2],[1,-1,25,2],[1,50,-126,2],[1,50,81,2],[1,50,25,-1],[1,50,25,51]]) {
    assert.equal(read(values),null)
  }
})

test('the player can distinguish the UTC weather day from the saved date and read older rates with an unknown period', async () => {
  const grant = {ok:true, permission:'world.read', worldId:'mvp-natural-world-001', ownerId:'test-owner', playerId:'test-player'}
  const period = {logicalStartUtc:'2020-02-29T00:00:00.000Z', logicalEndUtc:'2020-03-01T00:00:00.000Z', durationSeconds:86400}
  const weather = {fieldOrder:['PRECTOTCORR','RH2M','T2M','WS2M'], units:['mm/day','%','C','m/s'], values:[2,60,25,3], period, origin:'model_predicted'}
  const evolution = {logicalEndUtc:period.logicalEndUtc, weather}
  const climate = {point:[101.895,14.508],sourceId:'test-reference',acquisition:{sha256:'c'.repeat(64)}}
  const record = {worldId:grant.worldId, tick:30, stateVersion:32, eventCursor:0, worldState:{payload:{environment:{evolution,climate}}}}
  const api = load('src/world/runtime/natural-player-view.ts', {
    './natural-player-history':playerHistory,
    '../../../scripts/lib/runtime-working-directory.mjs': runtimePaths,
    './world-runtime-production-store': {createProductionWorldRuntimeStore:() => ({
      readNatural:async () => ({status:'found',fileSha256:'1'.repeat(64),record}), readNaturalTransition:() => assert.fail('unexpected transition'),
    })},
    '@/world/game-map-frame': {readLatestGameMapRuntimeFrameRecord:async () => ({status:'empty'})},
  })
  const page = load('src/app/world/natural-world-player-page.tsx', {
    'next/headers': {headers:async () => new Headers()},
    '@/server/world-player-access/session.mjs': {authorizeWorldPlayerRead:async () => grant},
    '@/world/runtime/natural-player-view': {readNaturalPlayerView:() => api.readNaturalPlayerView(grant)},
    './natural-world-session-form': {NaturalWorldSessionForm:() => null},
    'react/jsx-runtime': jsx, './natural-world-player.module.css': {default:{}},
  })
  for (const [input, expectedDay] of [
    [period, '2020-02-29'], [{...period, durationSeconds:3600}, null],
    [{...period, logicalStartUtc:'2020-02-29T12:00:00.000Z'}, null],
    [{...period, logicalEndUtc:'2020-03-02T00:00:00.000Z'}, null], [undefined, null],
  ]) {
    weather.period = input
    const view = await api.readNaturalPlayerView(grant)
    assert.equal(view.date, '2020-03-01')
    assert.equal(view.stateVersion,32)
    assert.equal(view.weather.rain, 2)
    assert.equal(view.weather.dayUtc, expectedDay)
    const html = renderToStaticMarkup(await page.NaturalWorldPlayerPage({worldId:grant.worldId}))
    assert.match(html, /存档结算日（UTC） 2020-03-01/)
    assert.match(html,/存档版本 32/)
    assert.match(html,/首区模拟天气/)
    if (expectedDay) {
      for (const label of ['离地 2 米日均气温','离地 2 米日均相对湿度','离地 2 米日均风速']) assert(html.includes(label))
      assert.equal(view.weather.referenceDaylightHours, daylight.astronomicalDaylightHours(14.508, '2020-02-29'))
      assert.match(html, /地区气候参考点的天文日长/)
      assert.match(html, /天气所属日（UTC） 2020-02-29/)
      assert.match(html, /日降雨量<\/dt><dd>2 mm<\/dd>/)
    } else {
      assert.equal(view.weather.referenceDaylightHours, null)
      assert.match(html,/离地 2 米风速/)
      assert.doesNotMatch(html, /日均|天文日长/)
      assert.match(html, /降雨率<\/dt><dd>2 mm\/日<\/dd>/)
      assert.doesNotMatch(html, /日降雨量/)
    }
  }
  weather.origin = 'simulated_archival_seed'
  const render = async () => renderToStaticMarkup(await page.NaturalWorldPlayerPage({worldId:grant.worldId}))
  assert.match(await render(), /首区天气初值（历史资料）/)
  delete weather.origin
  weather.period = period
  assert.doesNotMatch(await render(), /首区模拟天气|首区天气初值|日均/)
  assert.match(await render(), /离地 2 米风速/)
  weather.fieldOrder[3]='WS10M'
  assert.doesNotMatch(await render(), /离地 2 米|日降雨量/)
  weather.fieldOrder[3]='WS2M'
  weather.period = period
  weather.values[1] = 101
  const invalidHtml = renderToStaticMarkup(await page.NaturalWorldPlayerPage({worldId:grant.worldId}))
  assert.match(invalidHtml,/当前存档没有可核验的天气读数/)
  assert.match(invalidHtml,/存档版本 32/)
  assert.doesNotMatch(invalidHtml,/相对湿度<\/dt>/)
  weather.values[1] = 60
  for (const missing of [undefined, {...climate, point:[0,null]}, {...climate, point:[181,20]}, {...climate, acquisition:{}}]) {
    record.worldState.payload.environment.climate = missing
    const view = await api.readNaturalPlayerView(grant)
    assert.equal(view.weather.rain, 2)
    assert.equal(view.weather.referenceDaylightHours, null)
  }
})

test('player history identifies older saved events outside the current verified window', async () => {
  const worldId='mvp-natural-world-001', grant={ok:true, worldId};
  const entries=[8,7,6].map(cursor=>({cursor,tick:cursor-1,date:'2020-01-15',kind:'evolution',changeCount:4,weather:[]}));
  const history={status:'available',entries,newer:'recent',earlierSavedCount:5};
  const view={worldId,tick:37,eventCount:38,lastEvent:'evolution',history,frameStatus:'missing'};
  const page=load('src/app/world/natural-world-player-page.tsx',{
    'next/headers':{headers:async()=>new Headers()},
    '@/server/world-player-access/session.mjs':{authorizeWorldPlayerRead:async()=>grant},
    '@/world/runtime/natural-player-view':{readNaturalPlayerView:async()=>view},
    './natural-world-session-form':{NaturalWorldSessionForm:()=>null},
    'react/jsx-runtime':jsx,'./natural-world-player.module.css':{default:{}},
  });
  const render=async()=>renderToStaticMarkup(await page.NaturalWorldPlayerPage({worldId,historyCursor:'older'}));
  assert.match(await render(),/另有 5 条更早的已保存事件/);
  delete history.earlierSavedCount;
  assert.doesNotMatch(await render(),/更早的已保存事件/);
});

test('a journal appearing during a player receipt read is a frame conflict on both GETs', async t => {
  const path = await import('node:path')
  const {tmpdir} = await import('node:os')
  const {registerHooks} = await import('node:module')
  const {pathToFileURL} = await import('node:url')
  const src = pathToFileURL(path.resolve('src/world')+path.sep).href
  const hook = registerHooks({resolve(id,ctx,next) {
    if (ctx.parentURL?.startsWith(src) && id.startsWith('.') && !path.extname(id)) return next(id+'.ts',ctx)
    return next(id,ctx)
  }})
  let store
  try { store = await import(src+'game-map-frame/game-map-runtime-frame-store.ts') }
  finally { hook.deregister() }
  const worldId = 'mvp-natural-world-001'
  const grant = {ok:true,permission:'world.read',worldId,ownerId:'test-owner',playerId:'test-player'}
  const record = {worldId,tick:30,stateVersion:32,eventCursor:32,worldState:{payload:{environment:{
    evolution:{commit:{businessKey:'private-maintenance'}}
  }}}}
  const fileSha256='1'.repeat(64)
  for (const endpoint of ['world','ai-painter']) {
    const outputRoot = fs.mkdtempSync(path.join(tmpdir(),'frame-read-overlap-'))
    const journal = path.join(outputRoot,'worlds',worldId,'latest-runtime-frame.json.transaction.json')
    fs.mkdirSync(path.dirname(journal),{recursive:true})
    t.after(()=>fs.rmSync(outputRoot,{recursive:true}))
    const raw = JSON.stringify({schemaVersion:'game-map-runtime-frame-transaction-v1',worldId,tick:30,state:'prepared'})
    let inserted = false
    let withdrawOnConfirmation = false, receiptReads = 0
    const api = load('src/world/runtime/natural-player-view.ts',{
      'next/server':{NextResponse},'./natural-player-history':playerHistory,
      '../../../scripts/lib/runtime-working-directory.mjs':runtimePaths,
      '@/server/world-player-access/session.mjs':{authorizeWorldPlayerRead:async()=>grant},
      './world-runtime-production-store':{createProductionWorldRuntimeStore:()=>({
        readNatural:async()=>({status:'found',record,fileSha256}),
        readNaturalTransition:async()=>{
          if (withdrawOnConfirmation && ++receiptReads === 2) return {status:'invalid',receipt:null,event:null}
          if (!inserted) { fs.writeFileSync(journal,raw,{flag:'wx'}); inserted=true }
          return {status:'found',receipt:{fileSha256},event:{cursor:32,eventKind:'maintenance'}}
        }
      })},
      '@/world/game-map-frame':{readLatestGameMapRuntimeFrameRecord:q=>store.readLatestGameMapRuntimeFrameRecord({...q,outputRoot})},
    })
    const {GET} = load('src/app/api/'+endpoint+'/game-map-runtime-frame/image/route.ts',{
      'next/server':{NextResponse},'@/world/runtime/natural-world-client-access':{requiresNaturalWorldPlayerGrant},
      '@/world/runtime/natural-player-view':api,
    })
    const response=await GET(new NextRequest('http://localhost/api/'+endpoint+'/game-map-runtime-frame/image?worldId='+worldId+
      '&tick=30&stateVersion=32&sha='+'a'.repeat(64)))
    assert(inserted)
    assert.equal(response.status,409)
    assert.deepEqual(await response.json(),{ok:false,status:'natural_frame_record_conflict'})
    const view=await api.readNaturalPlayerView(grant)
    assert.equal(view.frameStatus,'conflict')
    assert.equal(view.lastEvent,'maintenance')
    // The unavailable save takes precedence over the visual refusal. Neither
    // endpoint may give a status about a head it can no longer confirm.
    withdrawOnConfirmation = true
    const uncertain = await GET(new NextRequest('http://localhost/api/'+endpoint+
      '/game-map-runtime-frame/image?worldId='+worldId+'&tick=30&stateVersion=32'))
    assert.equal(receiptReads,2)
    assert.equal(uncertain.status,503)
    assert.equal(uncertain.headers.get('cache-control'),'private, no-store')
    assert.deepEqual(await uncertain.json(),{ok:false,status:'world_state_unavailable'})
    assert.equal(fs.readFileSync(journal,'utf8'),raw)
    assert.deepEqual(fs.readdirSync(path.dirname(journal)),[path.basename(journal)])
  }
})
