import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {compareAuditSampling, decomposeInstanceCorrelation, compareFixedScores, measurePairedObjectContrast, inspectSealedDevelopmentContrast, describeRockReview, inspectNeighborFootprints, measureFootprintForeground, measureForegroundInRegion} from '../lib/natural-object-foreground-readback.mjs'
import {describeMorphology} from '../lib/natural-current-frame-review.mjs'
import {classifyRgb} from '../lib/natural-object-discrimination.mjs'

test('neighbor erasure matches the exact RGB intervention, preserving the target, border and overlapping footprints', () => {
  const size = 16, window = {left:100, top:50, width:size, height:size}
  const rgb = Buffer.alloc(size * size * 3, 20), expected = Buffer.from(rgb)
  const make = (sourceObjectId, x, y, width, height) => ({sourceObjectId, kind:'rock', footprint:{x, y, width, height}})
  const target = make('target', 104, 55, 4, 5)
  const left = make('left', 98, 54, 9, 6), duplicate = make('duplicate', 98, 54, 9, 6)
  const touching = make('outside', 116, 54, 5, 8)
  for (let y = 4; y < 10; y++) for (let x = 0; x < 8; x++) {
    const i = 3 * (y * size + x)
    rgb.fill(190, i, i + 3)
    if (x < 2 || x >= 7 || (x >= 4 && y >= 5)) expected.fill(190, i, i + 3)
  }
  const copy = Buffer.from(rgb)
  const m = inspectNeighborFootprints(rgb, window, target, [left, target, duplicate, touching])
  assert.deepEqual(rgb, copy)
  assert.deepEqual(m.neighbors.map(n => [n.objectId, n.pixelsInWindow]), [['left',42], ['duplicate',42]])
  assert.equal(m.borderPixels, 12)
  assert.equal(m.interiorPixels, 15)
  assert.equal(m.foregroundPixelsErased, 15)
  const wanted = classifyRgb(expected, size, size)
  assert.equal(m.afterErasingNeighborInteriors.prediction, wanted.prediction)
  assert.equal(m.afterErasingNeighborInteriors.reason, wanted.reason)
  assert.equal(m.afterErasingNeighborInteriors.foregroundPixels, 33)
})

test('windows without erasable neighbors keep an explicit null comparison', () => {
  const window = {left:0, top:0, width:12, height:12}, rgb = Buffer.alloc(12 * 12 * 3)
  const target = {sourceObjectId:'main', kind:'shrub', footprint:{x:3,y:3,width:3,height:3}}
  const border = {sourceObjectId:'border', kind:'tree', footprint:{x:0,y:7,width:2,height:3}}
  const hidden = {...target,sourceObjectId:'overlapping'}
  for (const [items, neighbors, borderPixels] of [[[target],0,0], [[hidden, border, target],2,6]]) {
    const r = inspectNeighborFootprints(rgb, window, target, items)
    assert.equal(r.neighbors.length, neighbors)
    assert.equal(r.interiorPixels, 0)
    assert.equal(r.borderPixels, borderPixels)
    assert.equal(r.afterErasingNeighborInteriors, null)
  }
})

test('separates a two-pixel target, a larger neighboring object and the original border', () => {
  const w = 32, rgb = Buffer.alloc(3 * w * w, 25), region = new Uint8Array(w * w)
  const mark = (x, y) => rgb.fill(200, 3 * (w * y + x), 3 * (w * y + x) + 3)
  mark(0, 12)
  mark(4, 4); mark(5, 4)
  region[4 * w + 4] = region[4 * w + 5] = 1
  for (let y = 12; y < 20; y++) for (let x = 15; x < 23; x++) mark(x, y)
  const original = Buffer.from(rgb)
  const m = measureForegroundInRegion(rgb, w, w, region)
  assert.deepEqual(rgb, original)
  assert.equal(m.interiorForeground, 2)
  assert.equal(m.otherInteriorForeground, 64)
  assert.equal(m.readings.borderOnly.foregroundPixels, 1)
  assert.equal(m.regionForegroundUpperBound, 2)
  assert.equal(m.belowAreaEvenIfConnected, true)
  assert.equal(m.readings.original.selectedArea, 64)
  assert.equal(m.readings.regionErased.selectedArea, 64)
  assert.equal(m.readings.regionRetained.qualifyingComponents, 0)
})

test('keeps all four crop borders intact and never counts unaltered edge pixels as removed', () => {
  const w=16, h=12, rgb=Buffer.alloc(w*h*3,80), region=new Uint8Array(w*h)
  const indices = [0,w-1,(h-1)*w,w*h-1, w*2+2]
  for (const i of indices) {region[i]=1; rgb.fill(170,3*i,3*i+3)}
  const result=measureForegroundInRegion(rgb,w,h,region)
  assert.equal(result.regionBorderPixels,4)
  assert.equal(result.interiorForeground,1)
  assert.equal(result.regionForegroundUpperBound,5)
  assert.equal(result.readings.borderOnly.foregroundPixels,4)
})

test('counts only the intersecting portion when a footprint extends beyond the audited RGB crop', () => {
  const rgb = Buffer.alloc(16 * 12 * 3, 45)
  const window = {left:10, top:20, width:16, height:12}
  const partial = measureFootprintForeground(rgb, window, {x:3, y:18, width:12, height:5})
  assert.equal(partial.footprintFullyInsideWindow, false)
  assert.equal(partial.measurement.regionPixels, 15)
  assert.equal(measureFootprintForeground(rgb, window, {x:12, y:23, width:3, height:4}).footprintFullyInsideWindow, true)
  assert.throws(() => measureFootprintForeground(rgb, window, {x:26, y:20, width:5, height:2}), /intersect/)
})

test('a neutral crop gives zero evidence inside and outside; accepts only a nonempty binary region', () => {
  const rgb=Buffer.alloc(8*8*3,110), region=new Uint8Array(64)
  assert.throws(()=>measureForegroundInRegion(rgb,8,8,region), /empty region/)
  region.fill(1)
  const result=measureForegroundInRegion(rgb,8,8,region)
  assert.equal(result.regionForegroundUpperBound,0)
  assert.equal(result.readings.original.prediction,'empty')
  region[10]=128
  assert.throws(()=>measureForegroundInRegion(rgb,8,8,region), /binary/)
})

test('rock review reports crop labels and native game coordinates for distinct outcomes',()=>{
  const rock=(objectId,prediction,x)=>({objectId,kind:'rock',prediction,footprint:{x,y:20,width:5,height:8}})
  const figures=[rock('a','vegetation',12),rock('b','vegetation',24),rock('c','abstain',36),rock('d','empty',55),rock('e','rock',90)]
  const describe=rows=>describeRockReview({groups:describeMorphology(rows),figures:rows})
  const mixed=describe(figures)
  assert.match(mixed.summary,/登记石块 5 处.*石块 1、植被 2、空 1、弃判 1/)
  assert.deepEqual(mixed.locations,[{objectId:'a',prediction:'vegetation',x:14,y:24},{objectId:'c',prediction:'abstain',x:38,y:24}])
  assert.match(mixed.repair,/\(14, 24\).*\(38, 24\)/)
  for(const sample of [[],[figures[4]]]){
    const feedback=describe(sample)
    assert.deepEqual(feedback.locations,[])
    assert.doesNotMatch(feedback.repair,/回看游戏坐标/)
    assert.match(feedback.summary,/缺少独立验证/)
  }
})


test('PNG correlation separates reversed texture from incorrect instance means, retaining pixel weights',()=>{
  const rgb=values=>Uint8Array.from(values.flatMap(n=>[n,n,n]))
  const target=rgb([0,120,240,17]),labels=[1,1,2,0],mask=[255,255,255,0]
  const s=120/255,den=Math.sqrt((2*s*s)**2+1e-8)
  const expected={pixels:3,applicable:true,pngCorrelation:s*s/den}
  const texture=decomposeInstanceCorrelation(target,rgb([120,0,240,99]),labels,mask,expected)
  assert.equal(texture.instances,2)
  assert(Math.abs(texture.within+.5*s*s/den)<1e-12)
  assert(Math.abs(texture.between-1.5*s*s/den)<1e-12)
  const means=decomposeInstanceCorrelation(target,rgb([120,240,0,17]),labels,mask,{...expected,pngCorrelation:-s*s/den})
  assert(means.within>0&&means.between<0)
  assert.throws(()=>decomposeInstanceCorrelation(target,target,labels,mask,expected),/sealed PNG/)
  assert.throws(()=>decomposeInstanceCorrelation(target,target,labels,[255,255,255,255],expected),/anonymous/)
  assert.deepEqual(decomposeInstanceCorrelation(rgb([20,20,20,30]),target,labels,mask,
    {pixels:3,applicable:false,pngCorrelation:null}),{instances:2,within:null,between:null,pngCorrelation:null})
})

test('paired contrast uses the same two-pixel exterior for the core and exclusive geometric support',()=>{
  const size=36,center=18*size+18,labels=new Uint8Array(size*size)
  labels[center]=1
  const table=[{value:1,kind:'rock',objectId:'rock-1'}]
  const image=(core,shell)=>{
    const rgb=Buffer.alloc(size*size*3,100)
    for(let y=14;y<=22;y++)for(let x=14;x<=22;x++){
      const offset=(y*size+x)*3
      rgb.fill(y*size+x===center?core:shell,offset,offset+3)
    }
    return rgb
  }
  const ref=image(110,90)
  for(const [c,s,expectedCore,expectedShell] of [
    [120,95,'same_direction_stronger','same_direction_weaker'],[90,110,'opposite','opposite'],
    [101,99,'near_zero','near_zero'],[110,90,'same_direction_equal','same_direction_equal']]){
    const [row]=measurePairedObjectContrast(ref,image(c,s),labels,table,size,size)
    assert.deepEqual([row.corePixels,row.exclusivePixels,row.exteriorPixels],[1,80,88])
    const {correction:inner,...core}=row.core,{correction:outer,...exclusive}=row.exclusive
    assert.deepEqual(core,{reference:10,prediction:c-100,status:expectedCore,...(expectedCore==='near_zero'?{nearZeroIn:'prediction'}:{})})
    assert.deepEqual(exclusive,{reference:-10,prediction:s-100,status:expectedShell,...(expectedShell==='near_zero'?{nearZeroIn:'prediction'}:{})})
    const onlyInner=n=>({innerCorrection:n,backgroundContribution:0,requiredContrastChange:n,correctingSide:'inner'})
    assert.deepEqual(inner,expectedCore==='opposite'?onlyInner(20):undefined)
    assert.deepEqual(outer,expectedShell==='opposite'?onlyInner(-20):undefined)
  }
  labels[center+1]=2
  table.push({value:2,kind:'shrub',objectId:'neighbor'})
  const [covered]=measurePairedObjectContrast(ref,ref,labels,table,size,size)
  assert.equal(covered.exclusivePixels,0);assert.equal(covered.exclusive.status,'empty_region')
  assert.equal(covered.exclusive.reference,null);assert.equal(covered.exteriorPixels,13)
  assert.equal(covered.core.status,'same_direction_equal')
  const tiny=measurePairedObjectContrast(Buffer.alloc(3),Buffer.alloc(3),Uint8Array.of(1),table.slice(0,1),1,1)[0]
  assert.equal(tiny.exteriorPixels,0);assert.equal(tiny.core.status,'empty_region')
  assert.throws(()=>measurePairedObjectContrast(ref,ref,labels,table.slice(0,1),size,size),/unregistered/)
})

test('opposite contrast separates exterior errors, reinforcing errors and offsetting errors',()=>{
  const labels=new Uint8Array(13*13),center=6*13+6
  labels[center]=1
  const image=(inner,outer)=>{
    const data=Buffer.alloc(labels.length*3,outer)
    data.fill(inner,center*3,center*3+3)
    return data
  }
  const target=image(110,100),table=[{value:1,kind:'rock',objectId:'r1'}]
  for(const [inner,outer,a,b,side] of [
    [110,120,0,20,'background'],[105,120,5,20,'both'],
    [115,120,-5,20,'background'],[80,90,30,-10,'inner'],
  ]){
    const [row]=measurePairedObjectContrast(target,image(inner,outer),labels,table,13,13)
    assert.equal(row.core.status,'opposite')
    assert.deepEqual(row.core.correction,{innerCorrection:a,backgroundContribution:b,requiredContrastChange:a+b,correctingSide:side})
    assert.equal(row.core.reference-row.core.prediction,a+b)
    assert.equal(row.exclusive.status,'near_zero')
    assert.equal(row.exclusive.correction,undefined)
  }
})

test('relative changes respect the metric direction, missing evidence and the bound score difference', () => {
  const scores = (candidate,baseline) => ({candidate,baseline,
    difference:candidate === null || baseline === null ? null : candidate-baseline})
  const byObject = {object_tree:scores(-0.1,-0.2),object_rock:scores(0.2,0.2),
    object_vegetation:scores(null,0),object_footprints:scores(-0.1,0)}
  const row = {floatRgbMae:0.4,baselineRgbMae:0.3,rgbMaeDelta:0.4-0.3,byObject,
    maskPixels:{object_tree:4,object_rock:2,object_vegetation:0,object_footprints:6}}
  row.independentMaskReadback = Object.fromEntries(Object.entries(row.maskPixels)
    .map(([id,pixels]) => [id,{pixels,applicable:byObject[id].candidate !== null}]))
  const result = compareFixedScores(row)
  assert.equal(result.rgbMae.change,'regressed')
  assert.deepEqual(Object.values(result.correlations).map(score=>score.change),
    ['improved','unchanged','not_comparable','regressed'])
  row.byObject.object_rock = scores(0.2,null)
  assert.equal(compareFixedScores(row).correlations.object_rock.change,'not_comparable')
  assert.throws(()=>compareFixedScores({...row,rgbMaeDelta:0}),/score difference/)
  row.byObject.object_tree.difference = 0
  assert.throws(()=>compareFixedScores(row),/score difference/)
  row.byObject.object_tree = scores(-0.1,-0.2)
  row.independentMaskReadback.object_rock.applicable = false
  assert.throws(()=>compareFixedScores(row),/applicability/)
})

test('audit sampling distinguishes partial mask coverage, within-cell detail, and incorrect bindings',()=>{
  const rgb=values=>Buffer.from(values.flatMap(x=>[x,x,x]))
  const mask=Buffer.alloc(32),original=new Array(32).fill(77)
  for(const [i,value] of [[0,0],[18,20],[5,10],[12,30]]){mask[i]=255;original[i]=value}
  const ref=rgb([3,1]),prediction=rgb([20,200]),response={maskedPixelCount:4,maskedLumaCorrelation:0.4472}
  const run=expected=>compareAuditSampling(ref,prediction,rgb(original),mask,expected,-1,2)
  const d=run(response)
  assert.equal(d.coveredByPositiveCenters,2)
  assert.equal(d.outsidePositiveCenters,2)
  assert(Math.abs(d.originalMaskOnStageReference+1)<1e-9)
  assert(Math.abs(d.originalMaskOnOriginalReference-Math.sqrt(.2))<1e-9)
  assert(Math.abs(d.maxCorrelationForConstantBlocks-Math.sqrt(.2))<1e-9)
  assert(Math.abs(d.correlationWithMaskedCellMeans-1)<1e-9)
  assert.throws(()=>run({...response,maskedPixelCount:3}),/mask population/)
  assert.throws(()=>run({...response,maskedLumaCorrelation:1}),/luma readback/)
  original.fill(0)
  const flat=run({...response,maskedLumaCorrelation:0})
  assert.equal(flat.originalMaskOnOriginalReference,null)
  assert.equal(flat.maxCorrelationForConstantBlocks,null)
  assert.equal(flat.correlationWithMaskedCellMeans,null)
})

test('sealed development diagnostics refuse other epochs and implicit fallback',async()=>{
  await assert.rejects(inspectSealedDevelopmentContrast(13),/only fixed V9/)
  for (const batch of ['v8','v15','../v9',null,['v10']])
    await assert.rejects(inspectSealedDevelopmentContrast(12,batch),/only fixed V9/)
  for (const batch of ['v10','v11','v12','v13']) for (const epoch of [12,24]) {
    const runId='stage0-native-256-support-structure-'+batch
    const receipt='.runtime/ai-painter/native-stage0-formal-training/'+runId+'/review/receipt-'+epoch+'.json'
    const result=await inspectSealedDevelopmentContrast(epoch,batch)
    assert.equal(result.runId,runId)
    assert.equal(result.releaseEligible,false)
    if(epoch===12)assert(result.rows.every(row=>!row.auditSampling))
    if(epoch===24&&result.status==='paired'){
      const {absolute}=JSON.parse(fs.readFileSync(result.report.path))
      const subjects=result.rows.filter(row=>row.auditSampling)
      assert.equal(subjects.length,1)
      assert.equal(subjects[0].sampleId,absolute.scopeId)
      const {projection,roles}=subjects[0].auditSampling
      assert.deepEqual(projection,absolute.projection)
      assert.equal(Object.keys(roles).length,4)
      for(const [role,entry] of Object.entries(roles)){
        const {referenceResponse}=absolute.alignment.objectSemanticAudits.find(a=>a.channelId===role)
        assert.equal(entry.originalPixels,referenceResponse.maskedPixelCount)
        assert.equal(entry.coveredByPositiveCenters+entry.outsidePositiveCenters,entry.originalPixels)
        assert.equal(entry.stagePngCorrelation,subjects[0].pngContributions[role].pngCorrelation)
        assert(Math.abs(entry.originalMaskOnOriginalReference-referenceResponse.maskedLumaCorrelation)<=.00005)
        assert(Math.abs(entry.originalMaskOnOriginalReference)<=entry.maxCorrelationForConstantBlocks+1e-8)
      }
    }
    if (!fs.existsSync(receipt)) {
      assert.equal(result.status,'fixed_review_not_sealed')
      assert.equal(result.pairedImages,0)
      assert.equal(result.checkpoint,null)
    }
  }
})

test('a missing or altered fixed projection cannot borrow another run or imply a native result',async t=>{
  const run='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-support-structure-v13'
  if(!fs.existsSync(run+'/review/receipt-24.json'))return t.skip('V13 final review not installed')
  const projection=run+'/segments/48/auditor-input-1024.png'
  const expected=fs.realpathSync.native(projection).toLowerCase()
  const open=fs.openSync,read=fs.readSync
  let missing=true,fdToChange=null
  t.mock.method(fs,'openSync',function(name,...args){
    if(typeof name==='string'&&name.toLowerCase()===expected){
      if(missing)throw Object.assign(new Error('missing projection'),{code:'ENOENT'})
      fdToChange=open.call(fs,name,...args);return fdToChange
    }
    return open.call(fs,name,...args)
  })
  t.mock.method(fs,'readSync',function(fd,buffer,...args){
    const n=read.call(fs,fd,buffer,...args)
    if(n&&fd===fdToChange){fdToChange=null;buffer[0]^=1}
    return n
  })
  const result=await inspectSealedDevelopmentContrast(24,'v13')
  assert.equal(result.status,'incomplete')
  assert.equal(result.rows.filter(r=>r.missing?.path===projection).length,1)
  assert.equal(result.releaseEligible,false)
  assert(result.rows.every(row=>!row.auditSampling))
  missing=false
  await assert.rejects(inspectSealedDevelopmentContrast(24,'v13'),/diagnostic source digest differs/)
})

test('sealed V9 diagnostic distinguishes missing bytes from substituted predictions',async t=>{
  const run='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-support-structure-v9'
  if(!fs.existsSync(run+'/review/receipt-12.json'))return t.skip('sealed V9 review is not installed')
  const expected=fs.realpathSync.native(run+'/segments/24/validation-00.png').toLowerCase()
  const open=fs.openSync,read=fs.readSync
  let fault='missing',targetFd=null
  t.mock.method(fs,'openSync',function(name,...args){
    if(typeof name==='string'&&name.toLowerCase()===expected){
      if(fault==='missing')throw Object.assign(new Error('fixture missing image'),{code:'ENOENT'})
      targetFd=open.call(fs,name,...args);return targetFd
    }
    return open.call(fs,name,...args)
  })
  t.mock.method(fs,'readSync',function(fd,buffer,...args){
    const n=read.call(fs,fd,buffer,...args)
    if(fd===targetFd&&n){targetFd=null;buffer[0]^=1}
    return n
  })
  const partial=await inspectSealedDevelopmentContrast(12)
  assert.equal(partial.status,'incomplete');assert.equal(partial.pairedImages,7)
  assert.equal(partial.rows[0].status,'missing_asset')
  assert.equal(partial.rows[0].missing.path,run+'/segments/24/validation-00.png')
  assert(!partial.rows[0].objects);assert.equal(partial.releaseEligible,false)
  assert(partial.rows[0].baselineComparison.rgbMae.change)
  assert.equal(partial.rows[0].baselineComparison.correlations.object_tree.instanceDirections,undefined)
  for(const [kind,regions] of Object.entries(partial.counts))for(const [region,counts] of Object.entries(regions)){
    const objects=partial.rows.flatMap(r=>r.objects??[]).filter(o=>o.kind===kind)
    assert.equal(counts.registered,objects.length)
    assert.equal(Object.values(counts.oppositeSideDirection).reduce((a,b)=>a+b,0),counts.opposite)
    for(const [side,n] of Object.entries(counts.oppositeSideDirection))
      assert.equal(n,objects.filter(o=>o[region].correction?.correctingSide===side).length)
  }
  fault='substituted'
  await assert.rejects(inspectSealedDevelopmentContrast(12),/diagnostic source digest differs/)
})


test('the diagnostic refuses a substituted original baseline even when the candidate report is unchanged', async t => {
  const run='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-support-structure-v9'
  if (!fs.existsSync(run+'/review/receipt-12.json')) return t.skip('sealed V9 review is not installed')
  const readJson=path=>JSON.parse(fs.readFileSync(path,'utf8'))
  const report=readJson(readJson(run+'/review/receipt-12.json').report.path)
  const expected=fs.realpathSync.native(report.baseline.source.path)
  const open=fs.openSync,read=fs.readSync
  let targetFd=null,substituted=false
  t.mock.method(fs,'openSync',function(name,...args){
    const fd=open.call(fs,name,...args)
    if(name===expected)targetFd=fd
    return fd
  })
  t.mock.method(fs,'readSync',function(fd,buffer,...args){
    const bytes=read.call(fs,fd,buffer,...args)
    if(fd===targetFd&&bytes){
      targetFd=null
      buffer[0]^=1
      substituted=true
    }
    return bytes
  })
  await assert.rejects(inspectSealedDevelopmentContrast(12),{code:'ERR_ASSERTION'})
  assert(substituted)
})

test('paired V9 rows join each class and both instance regions to the original fixed baseline', async t => {
  const run='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-support-structure-v9'
  if (!fs.existsSync(run+'/review/receipt-12.json')) return t.skip('sealed V9 review is not installed')
  const bound = binding => {
    const bytes=fs.readFileSync(binding.path)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),binding.sha256)
    return JSON.parse(bytes)
  }
  const diagnostic=await inspectSealedDevelopmentContrast(12)
  const report=bound(diagnostic.report), worker=bound(report.workerResult)
  const baseline=bound(diagnostic.fixedBaseline.source).baseline
  assert.deepEqual(diagnostic.fixedBaseline.checkpoint,baseline.checkpoint)
  assert.equal(diagnostic.sealedPairs,576)
  assert.equal(diagnostic.pairedImages,8)
  for(const [i,row] of diagnostic.rows.entries()){
    const before=baseline.rows[i],after=worker.validation.rows[i]
    assert.equal(before.sampleId,row.sampleId);assert.equal(after.sampleId,row.sampleId)
    assert.equal(before.epoch,diagnostic.fixedBaseline.epoch);assert.equal(after.epoch,diagnostic.epoch)
    const {rgbMae,correlations}=row.baselineComparison
    assert.equal(rgbMae.delta,after.fullRgbMae-before.fullRgbMae)
    assert.equal(rgbMae.change,rgbMae.delta>0?'regressed':rgbMae.delta<0?'improved':'unchanged')
    for(const [role,score] of Object.entries(correlations)){
      assert.equal(score.baseline,before.objectCorrelations[role]);assert.equal(score.candidate,after.objectCorrelations[role])
      assert.equal(score.delta,after.objectCorrelations[role]-before.objectCorrelations[role])
      assert.equal(score.change,score.delta<0?'regressed':score.delta>0?'improved':'unchanged')
      const parts=row.pngContributions[role]
      assert(Math.abs(parts.within+parts.between-report.rows[i].independentMaskReadback[role].pngCorrelation)<1e-8)
      const kind=role.slice('object_'.length)
      if(!['tree','rock'].includes(kind)){assert.equal(score.instanceDirections,undefined);continue}
      for(const region of ['core','exclusive']){
        const expected=row.objects.flatMap((object,index)=>object.kind===kind?[index]:[])
        const seen=[]
        for(const [status,group] of Object.entries(score.instanceDirections[region])){
          assert.equal(group.count,group.objectIndices.length)
          for(const index of group.objectIndices){
            assert.equal(row.objects[index][region].status,status)
            seen.push(index)
          }
        }
        assert.deepEqual(seen.sort((a,b)=>a-b),expected)
      }
    }
  }
  if(!fs.existsSync(run+'/review/receipt-24.json')){
    const missing=await inspectSealedDevelopmentContrast(24)
    assert.equal(missing.status,'fixed_review_not_sealed')
    assert.deepEqual(missing.rows,[]);assert.equal(missing.fixedBaseline,undefined)
  }
})

test('current map CLI reports VJ-1 for the sealed image independently of formal gates', async t => {
  const {readCurrentNaturalFrameCandidate} = await import('../lib/natural-current-frame-source.mjs')
  const {readNaturalFrameAudit} = await import('../lib/natural-current-frame-review.mjs')
  const {readNaturalFrameRefusal} = await import('../lib/natural-frame-publication-admission.mjs')
  const {judgeWorldVisualDeterministicQuality} = await import('../../src/world/world-visual-painter/visual-quality/visual-quality-judge.ts')
  const {execFileSync} = await import('node:child_process')

  if (!fs.existsSync('data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json')) return t.skip('no installed world')
  let frame
  try {
    frame = await readCurrentNaturalFrameCandidate()
  } catch (error) {
    if (error.code === 'current_natural_map_candidate_missing') return t.skip('no installed current candidate')
    throw error
  }
  const report = readNaturalFrameAudit(frame)
  if (!report) return t.skip('no existing sealed review')
  const refusal = await readNaturalFrameRefusal(frame, report)
  if (refusal.status !== 'refused') return t.skip('no existing refusal to replay')
  const expected = await judgeWorldVisualDeterministicQuality(frame.readImage())
  const result = JSON.parse(execFileSync(process.execPath, ['scripts/audit-natural-current-map-frame.mjs'], {encoding:'utf8'}))

  assert.equal(result.token, frame.token)
  assert.deepEqual(result.technicalQuality, {scope:'diagnostic_only', image:frame.sources.image, ...expected})
  assert.deepEqual(result.gates, report.gates.map(({id,status}) => ({id,status})))
  assert.equal(result.releaseEligible, report.releaseEligible)
  assert.equal(result.publication.refusal.sha256, refusal.receiptSha256)
})
