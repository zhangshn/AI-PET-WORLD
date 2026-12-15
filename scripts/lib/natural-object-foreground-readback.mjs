import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import sharp from 'sharp'
import {classifyRgb, RULES} from './natural-object-discrimination.mjs'
import {readNaturalFrameAudit, describeMorphology} from './natural-current-frame-review.mjs'
import {createEvolutionInputReader} from './natural-world-evolution-input.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const onBorder = (x, y, width, height) => x < 2 || y < 2 || x >= width - 2 || y >= height - 2

function neutralBorderColor(rgb, width, height) {
  const channels = [[], [], []]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!onBorder(x, y, width, height)) continue
      const offset = 3 * (y * width + x)
      for (let c = 0; c < 3; c++) channels[c].push(rgb[offset + c])
    }
  }
  return channels.map(values => values.sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)])
}

// Only these counterfactual observations receive a region. The original classifier always sees RGB alone.
export function measureForegroundInRegion(rgb, width, height, region) {
  const original = classifyRgb(rgb, width, height)
  const size = width * height
  assert(region instanceof Uint8Array && region.length === size, 'expected a binary region for the original crop')
  const erased = Buffer.from(rgb), retained = Buffer.from(rgb), borderOnly = Buffer.from(rgb)
  const neutral = neutralBorderColor(rgb, width, height)
  let regionPixels = 0, regionBorderPixels = 0
  for (let i = 0; i < size; i++) {
    assert(region[i] === 0 || region[i] === 1, 'region must have binary values')
    regionPixels += region[i]
    if (onBorder(i % width, Math.floor(i / width), width, height)) {
      regionBorderPixels += region[i]
      continue
    }
    borderOnly.set(neutral, 3 * i)
    const changed = region[i] ? erased : retained
    changed.set(neutral, 3 * i)
  }
  assert(regionPixels > 0, 'empty region')
  const conditions = {original, regionErased:classifyRgb(erased, width, height),
    regionRetained:classifyRgb(retained, width, height), borderOnly:classifyRgb(borderOnly, width, height)}
  const readings = {}
  for (const [key, verdict] of Object.entries(conditions)) {
    for (const field of ['borderMedianDistance','borderMAD','contrastCut']) {
      assert.equal(verdict.evidence[field], original.evidence[field], 'the intervention changed the border cutoff')
    }
    readings[key] = {prediction:verdict.prediction, reason:verdict.reason,
      foregroundPixels:Math.round(verdict.evidence.foregroundFraction * size),
      qualifyingComponents:verdict.evidence.componentsAboveMinimum,
      selectedArea:verdict.evidence.shape?.area ?? null}
  }
  const border = readings.borderOnly.foregroundPixels
  const interiorForeground = readings.original.foregroundPixels - readings.regionErased.foregroundPixels
  const otherInteriorForeground = readings.original.foregroundPixels - readings.regionRetained.foregroundPixels
  assert.equal(interiorForeground, readings.regionRetained.foregroundPixels - border)
  assert.equal(interiorForeground + otherInteriorForeground + border, readings.original.foregroundPixels)
  assert(interiorForeground >= 0 && otherInteriorForeground >= 0 && interiorForeground <= regionPixels - regionBorderPixels)
  const minimumArea = Math.max(RULES.minAreaPixels, Math.ceil(size * RULES.minAreaFraction))
  // Border pixels participate in the fixed cutoff. Keep them unchanged and bound their possible contribution.
  const regionForegroundUpperBound = interiorForeground + Math.min(regionBorderPixels, border)
  return {minimumArea, regionPixels, regionBorderPixels, contrastCut:original.evidence.contrastCut,
    interiorForeground, otherInteriorForeground, regionForegroundUpperBound,
    belowAreaEvenIfConnected:regionForegroundUpperBound < minimumArea, readings}
}

export function measureFootprintForeground(rgb, window, footprint) {
  const {left, top, width, height} = window
  const x0 = Math.max(0, footprint.x - left), y0 = Math.max(0, footprint.y - top)
  const x1 = Math.min(width, footprint.x + footprint.width - left)
  const y1 = Math.min(height, footprint.y + footprint.height - top)
  assert(x0 < x1 && y0 < y1, 'the recorded crop does not intersect the footprint')
  const region = new Uint8Array(width * height)
  for (let y = y0; y < y1; y++) region.fill(1, y * width + x0, y * width + x1)
  const measurement = measureForegroundInRegion(rgb, width, height, region)
  return {footprintFullyInsideWindow:measurement.regionPixels === footprint.width * footprint.height, measurement}
}

// Compare the same RGB window after erasing only other registered footprints.
// Overlap with the target and the two-pixel border both keep their original RGB.
export function inspectNeighborFootprints(rgb, window, target, objects) {
  const {left, top, width, height} = window
  const region = new Uint8Array(width * height)
  const neighbors = []
  const t = target.footprint
  for (const object of objects) {
    if (object.sourceObjectId === target.sourceObjectId) continue
    const f = object.footprint
    const x0 = Math.max(left, f.x), x1 = Math.min(left + width, f.x + f.width)
    const y0 = Math.max(top, f.y), y1 = Math.min(top + height, f.y + f.height)
    if (x0 >= x1 || y0 >= y1) continue
    neighbors.push({objectId:object.sourceObjectId, kind:object.kind, pixelsInWindow:(x1 - x0) * (y1 - y0)})
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      if (x < t.x || x >= t.x + t.width || y < t.y || y >= t.y + t.height) {
        region[(y - top) * width + x - left] = 1
      }
    }
  }
  let interiorPixels = 0, borderPixels = 0
  for (let i = 0; i < region.length; i++) {
    if (!region[i]) continue
    if (onBorder(i % width, Math.floor(i / width), width, height)) borderPixels++
    else interiorPixels++
  }
  const measurement = interiorPixels ? measureForegroundInRegion(rgb, width, height, region) : null
  return {neighbors, interiorPixels, borderPixels,
    foregroundPixelsErased:measurement?.interiorForeground ?? 0,
    afterErasingNeighborInteriors:measurement?.readings.regionErased ?? null}
}

// The caller obtains the report through readNaturalFrameAudit. Recheck the bytes we project.
export function readObjectMorphology(report, root = process.cwd()) {
  const gate = report.gates.find(item => item.id === 'object_recognizability')
  const ref = report.morphology
  assert.equal(gate?.status, 'not_qualified')
  assert.deepEqual(gate.measurements.readback, ref)
  const reader = createEvolutionInputReader(root)
  assert(Number.isSafeInteger(ref.bytes) && ref.bytes > 0)
  const doc = JSON.parse(boundRead(reader, ref))
  assert.equal(doc.rule, RULES.version)
  assert(Array.isArray(doc.figures) && doc.figures.length === gate.measurements.objects)
  assert.deepEqual(describeMorphology(doc.figures), gate.measurements.groups)
  assert.deepEqual(doc.groups, gate.measurements.groups)

  // A matching histogram does not identify the object or its registered native crop.
  const descriptor = JSON.parse(boundRead(reader, report.sources.descriptor))
  const [, , height, width] = descriptor.nativeShape
  const instances = descriptor.objectInstanceTable
  assert.equal(doc.figures.length, instances.length, 'object diagnostic count differs from current descriptor')
  for (const [index, row] of doc.figures.entries()) {
    const object = instances[index]
    assert.equal(row.objectId, object.objectId, 'diagnostic object differs from registered instance')
    assert.equal(row.kind, object.kind)
    assert.deepEqual(row.footprint, object.footprint)
    // The frozen producer centers each crop on the footprint and clamps it to the canvas.
    const f = object.footprint
    const side = Math.min(192, Math.max(72, Math.max(f.width, f.height) + 48))
    const left = Math.min(width - side, Math.max(0, f.x + Math.floor(f.width / 2) - Math.floor(side / 2)))
    const top = Math.min(height - side, Math.max(0, f.y + Math.floor(f.height / 2) - Math.floor(side / 2)))
    assert.deepEqual(row.window, {left, top, width:side, height:side}, 'diagnostic window differs from registered footprint')
  }
  return doc
}

// Geometry identifies where to look. RGB labels describe the diagnostic at those locations.
export function describeRockReview(morphology) {
  const rocks = morphology.groups.rock
  const qualification = '树、灌木、草和石块的逐类识别仍缺少独立验证。'
  const repair = '补齐独立的游戏风格对象可见范围和无对象对照，再按同一候选逐项复审。'
  if (!rocks) return {summary: '当前世界登记石块 0 处。' + qualification, repair, locations: []}

  const counts = rocks.predictionCounts
  const summary = '登记石块 ' + rocks.total + ' 处。RGB 裁窗诊断返回石块 ' + (counts.rock ?? 0) +
    '、植被 ' + (counts.vegetation ?? 0) + '、空 ' + (counts.empty ?? 0) + '、弃判 ' + (counts.abstain ?? 0) + '。' + qualification
  const locations = []
  for (const row of morphology.figures) {
    if (row.kind !== 'rock' || row.prediction === 'rock' || locations.some(item => item.prediction === row.prediction)) continue
    const {x, y, width, height} = row.footprint
    locations.push({objectId: row.objectId, prediction: row.prediction, x: x + Math.floor(width / 2), y: y + Math.floor(height / 2)})
    if (locations.length === 2) break
  }
  const examples = locations.map(p => '(' + p.x + ', ' + p.y + ')').join('、')
  return {summary, repair: (examples ? '回看游戏坐标 ' + examples + ' 的石形和周边纹理。' : '') + repair, locations}
}

async function checkNativeObjectCrops(view, report, evaluate) {
  const {figures} = readObjectMorphology(report)
  const allObjects = view.frame.objectLayer.objects
  const objects = new Map(allObjects.map(o => [o.sourceObjectId, o]))
  assert.equal(figures.length, objects.size)
  const image = view.readImage()
  assert.equal(sha(image), report.sources.image.sha256)
  for (const row of figures) {
    const object = objects.get(row.objectId)
    assert(object && object.kind === row.kind, 'missing, duplicate or mismatched world object')
    assert.deepEqual(object.footprint, row.footprint)
    objects.delete(row.objectId)
    const rgb = await sharp(image).extract(row.window).removeAlpha().raw().toBuffer()
    assert.equal(sha(rgb), row.rgbSha256, 'sealed RGB crop differs')
    const verdict = evaluate(rgb, row, object)
    assert.equal(verdict.prediction, row.prediction, 'sealed object prediction differs from native RGB')
    assert.equal(verdict.reason, row.reason, 'sealed object reason differs from native RGB')
  }
}

// Publication checks the original observation only. Counterfactuals belong to the diagnostic CLI.
export async function assertNaturalObjectCrops(view, report) {
  await checkNativeObjectCrops(view, report, (rgb, {window}) => classifyRgb(rgb, window.width, window.height))
}

export async function inspectNaturalObjectForeground(view) {
  const report = readNaturalFrameAudit(view)
  assert(report && report.token === view.token && report.stateVersion === view.snapshot.stateVersion, 'current sealed audit required')
  const readback = report.morphology
  const rows = []
  await checkNativeObjectCrops(view, report, (rgb, row, object) => {
    const {measurement, footprintFullyInsideWindow} = measureFootprintForeground(rgb, row.window, object.footprint)
    rows.push({objectId:row.objectId, kind:row.kind, footprint:object.footprint, window:row.window,
      rgbSha256:row.rgbSha256, footprintFullyInsideWindow, measurement,
      neighborContext:inspectNeighborFootprints(rgb, row.window, object, view.frame.objectLayer.objects)})
    return measurement.readings.original
  })
  // Identical labels can come from different components. Count label retention only.
  const positive = rows.filter(({measurement}) => ['rock', 'vegetation'].includes(measurement.readings.original.prediction))
  const counts = {
    measuredObjects: rows.length,
    belowAreaEvenIfConnected: rows.filter(({measurement}) => measurement.belowAreaEvenIfConnected).length,
    positiveClassPredictions: positive.length,
    samePositiveClassAfterErasingInterior: positive.filter(({measurement}) =>
      measurement.readings.original.prediction === measurement.readings.regionErased.prediction).length,
    windowsWhoseFootprintTouchesBorder: rows.filter(({measurement}) => measurement.regionBorderPixels > 0).length,
    windowsWithOtherFootprints:rows.filter(r => r.neighborContext.neighbors.length > 0).length,
    windowsWithNeighborInteriorsTested:rows.filter(r => r.neighborContext.interiorPixels > 0).length,
    predictionsChangedAfterErasingNeighborInteriors:rows.filter(({measurement,neighborContext}) =>
      neighborContext.afterErasingNeighborInteriors && neighborContext.afterErasingNeighborInteriors.prediction !== measurement.readings.original.prediction).length,
  }
  const ruleBinding = report.programs.find(p => p.path === 'scripts/lib/natural-object-discrimination.mjs')
  assert(ruleBinding, 'the frozen foreground rule is missing from the audit')
  const programPath = 'scripts/lib/natural-object-foreground-readback.mjs'
  assert.deepEqual(readNaturalFrameAudit(view)?.morphology, readback, 'current morphology receipt changed')
  await view.assertCurrent()
  return {scope:'current_native_footprint_diagnostic', token:view.token, snapshot:view.snapshot,
    image:report.sources.image, morphology:readback, rule:ruleBinding,
    program:{path:programPath,sha256:sha(fs.readFileSync(new URL(import.meta.url)))},
    regionMeaning:'registered ground footprint', counts, rows, semanticQualification:false, releaseEligible:false}
}


// The 256-stage instance channel samples the native pixel at (4*x+2,4*y+2).
// An exclusively covered non-core pixel has one unambiguous owner in the formal support partition.
const stageWidth=256,stageHeight=192
const supportRadius={tree:8,rock:4,shrub:6,grass_detail:6}
function growRegion(pixels,radius,width,height){
  const region=new Set()
  for(const index of pixels){
    const x=index%width,y=Math.floor(index/width)
    for(let yy=Math.max(0,y-radius);yy<=Math.min(height-1,y+radius);yy++){
      for(let xx=Math.max(0,x-radius);xx<=Math.min(width-1,x+radius);xx++)region.add(yy*width+xx)
    }
  }
  return region
}
function signedContrast(reference,prediction,region,exterior){
  if(!region.size||!exterior.size)return {reference:null,prediction:null,status:'empty_region'}
  function mean(rgb,indices){
    let total=0
    for(const i of indices)total+=.2126*rgb[i*3]+.7152*rgb[i*3+1]+.0722*rgb[i*3+2]
    return total/indices.size
  }
  const refInner=mean(reference,region),refOuter=mean(reference,exterior)
  const predInner=mean(prediction,region),predOuter=mean(prediction,exterior)
  const a=Number((refInner-refOuter).toFixed(6)),b=Number((predInner-predOuter).toFixed(6))
  let status='same_direction_equal'
  const nearRef=Math.abs(a)<=1,nearPred=Math.abs(b)<=1
  if(nearRef||nearPred){
    const nearZeroIn=nearRef&&nearPred?'both':nearRef?'reference':'prediction'
    return {reference:a,prediction:b,status:'near_zero',nearZeroIn}
  }
  if(Math.sign(a)!==Math.sign(b)){
    // Contrast is inner minus exterior. These are the two signed contributions
    // to the observed gap, never a training gradient or a change in acceptance.
    const inner=refInner-predInner,outer=predOuter-refOuter
    const round=value=>Number(value.toFixed(8))||0
    const direction=Math.sign(a-b)
    const inside=round(inner)*direction>0,outside=round(outer)*direction>0
    return {reference:a,prediction:b,status:'opposite',correction:{
      innerCorrection:round(inner),backgroundContribution:round(outer),
      requiredContrastChange:round(inner+outer),correctingSide:inside?(outside?'both':'inner'):'background',
    }}
  }
  if(Math.abs(b)<Math.abs(a))status='same_direction_weaker'
  else if(Math.abs(b)>Math.abs(a))status='same_direction_stronger'
  return {reference:a,prediction:b,status}
}
export function measurePairedObjectContrast(reference,prediction,labels,table,width=stageWidth,height=stageHeight){
  assert(Number.isInteger(width)&&width>0&&width<=stageWidth&&Number.isInteger(height)&&height>0&&height<=stageHeight)
  assert(reference.length===3*width*height&&prediction.length===reference.length&&labels.length===width*height)
  assert(Array.isArray(table)&&table.length<=255&&new Set(table.map(item=>item.objectId)).size===table.length)
  const cores=new Map(),coverage=new Uint16Array(labels.length)
  for(const {value,kind,objectId} of table){
    assert(Number.isInteger(value)&&value>0&&value<=255&&!cores.has(value)&&Object.hasOwn(supportRadius,kind)&&typeof objectId==='string'&&objectId.length>0)
    cores.set(value,new Set())
  }
  for(let i=0;i<labels.length;i++){
    if(labels[i]!==0){assert(cores.has(labels[i]),'unregistered instance label');cores.get(labels[i]).add(i)}
  }
  const supports=new Map()
  for(const {value,kind} of table){
    const core=cores.get(value);assert(core.size,'registered instance absent from the condition')
    const radius=supportRadius[kind],support=growRegion(core,radius,width,height)
    // The training reader requires the entire clipped support to fit its 32px local view.
    const xs=Array.from(core,i=>i%width),ys=Array.from(core,i=>Math.floor(i/width))
    const left=Math.floor((Math.min(...xs)+Math.max(...xs))/2)-16,top=Math.floor((Math.min(...ys)+Math.max(...ys))/2)-16
    for(const i of support){
      const x=i%width,y=Math.floor(i/width)
      assert(x>=left&&x<left+32&&y>=top&&y<top+32,'support outside the bound local view')
      coverage[i]++
    }
    supports.set(value,support)
  }
  return table.filter(item=>item.kind==='tree'||item.kind==='rock').map(({value,kind,objectId})=>{
    const core=cores.get(value),support=supports.get(value)
    const exclusive=new Set([...support].filter(i=>coverage[i]===1&&labels[i]===0))
    const exterior=new Set([...growRegion(support,2,width,height)].filter(i=>coverage[i]===0))
    return {objectId,kind,corePixels:core.size,exclusivePixels:exclusive.size,exteriorPixels:exterior.size,
      core:signedContrast(reference,prediction,core,exterior),exclusive:signedContrast(reference,prediction,exclusive,exterior)}
  })
}

const referenceRoot='.runtime/ai-painter/controller-repair-reviews/terrain-ecology-all-samples-079-20261027/'
const targetRegistry={path:referenceRoot+'report-binding.json',sha256:'5c8ea243d4d6507385c3110bc14f10b9e32a35d9e6ad9ef22f6b9f00a84dba02'}
function boundRead(reader,binding,limit=4*1024*1024){
  const bytes=reader.read(binding.path,limit)
  assert.equal(sha(bytes),binding.sha256,'diagnostic source digest differs')
  if(binding.bytes!==undefined)assert.equal(bytes.length,binding.bytes)
  return bytes
}
async function decodePng(bytes,{mask=false,native=false}={}){
  const width=native?1024:stageWidth,height=native?768:stageHeight
  const image=sharp(bytes,{limitInputPixels:width*height,failOn:'error'}),m=await image.metadata()
  assert(m.format==='png'&&m.width===width&&m.height===height&&m.depth==='uchar'&&!m.hasAlpha&&m.channels===(mask?1:3),'diagnostic PNG layout differs')
  return (mask?image.greyscale():image).raw().toBuffer()
}
function sampleCenters(native){
  return Uint8Array.from({length:stageWidth*stageHeight},(_,i)=>native[(4*Math.floor(i/stageWidth)+2)*1024+4*(i%stageWidth)+2])
}
// Stage0's fixed subject has two different comparisons. Verify that the only
// prediction used by the legacy auditor was the exact 4x nearest transport.
async function readAuditTransport(absolute,worker,sourceBytes,prediction,get,run){
  assert.equal(absolute.projectionPurpose,'legacy_auditor_transport_only')
  assert.equal(absolute.projection.path,run+'/segments/48/auditor-input-1024.png')
  assert.deepEqual(absolute.projection,worker.validation.auditProjection)
  const projected=await decodePng(get(absolute.projection),{native:true})
  const nearest=await sharp(prediction,{raw:{width:stageWidth,height:stageHeight,channels:3}})
    .resize(1024,768,{kernel:'nearest'}).raw().toBuffer()
  assert(nearest.equals(projected),'audit transport differs from sealed prediction')
  return {original:await decodePng(sourceBytes,{native:true}),sampling:{
    projection: absolute.projection, purpose:absolute.projectionPurpose, roles:{},
    meaning:'Fixed 256 prediction. Change mask coverage first, then replace the 256 reference with original pixels. Diagnostic only, no native model output or change to the sealed verdict.'}}
}

// Do not compare a float stage score directly with the rounded audit score.
// Keep the same 8-bit prediction and report the two intermediate Pearson inputs.
export function compareAuditSampling(reference,prediction,original,mask,response,stagePngCorrelation,width=stageWidth){
  assert(Number.isSafeInteger(width)&&width>0&&width<=stageWidth)
  const cells=reference.length/3
  assert(cells>0&&cells%width===0&&cells/width<=stageHeight&&prediction.length===reference.length)
  assert(mask.length===cells*16&&original.length===3*mask.length)
  const luma=(bytes,i)=>.2126*bytes[3*i]+.7152*bytes[3*i+1]+.0722*bytes[3*i+2]
  let n=0,represented=0,sx=0,xx=0
  const paired={sum:0,square:0,product:0},full={...paired}
  const counts=new Uint8Array(cells),sums=new Float64Array(cells)
  function add(m,x,y){m.sum+=y;m.square+=y*y;m.product+=x*y}
  for(let i=0;i<mask.length;i++){
    if(mask[i]<=127)continue
    const y=Math.floor(i/(4*width)),x=i%(4*width)
    const j=Math.floor(y/4)*width+Math.floor(x/4)
    if(mask[(4*Math.floor(y/4)+2)*4*width+4*Math.floor(x/4)+2]>127)represented++
    const value=luma(prediction,j)
    n++;sx+=value;xx+=value*value
    add(paired,value,luma(reference,j))
    const target=luma(original,i)
    add(full,value,target)
    counts[j]++;sums[j]+=target
  }
  assert.equal(n,response.maskedPixelCount,'absolute mask population differs')
  function correlation(m){
    const den=Math.sqrt(Math.max(0,n*xx-sx*sx)*Math.max(0,n*m.square-m.sum*m.sum))
    return den>1e-9?(n*m.product-sx*m.sum)/den:null
  }
  const coverage=correlation(paired),actual=correlation(full)
  // Constant-color regions are undefined here. The sealed auditor stores 0.
  assert.equal(Math.round((actual??0)*10000)/10000||0,response.maskedLumaCorrelation,'absolute luma readback differs')
  // Every transported 4x4 block has one prediction. By total variance, its
  // covariance sees only cell means, while the denominator sees all detail.
  let between=0
  for(let j=0;j<cells;j++){
    if(counts[j])between+=counts[j]*(sums[j]/counts[j]-full.sum/n)**2
  }
  const variance=n?full.square-full.sum**2/n:0
  const ceiling=variance>1e-9?Math.sqrt(Math.min(1,between/variance)):null
  return {originalPixels:n,coveredByPositiveCenters:represented,outsidePositiveCenters:n-represented,
    maxCorrelationForConstantBlocks:ceiling,
    correlationWithMaskedCellMeans:actual!==null&&ceiling>1e-9?actual/ceiling:null,
    stagePngCorrelation,originalMaskOnStageReference:coverage,originalMaskOnOriginalReference:actual}
}

// Resolve a single class's PNG correlation into the covariance inside instances
// and the covariance of their means. Both use the frozen class denominator.
export function decomposeInstanceCorrelation(reference,prediction,labels,mask,expected) {
  assert.equal(reference.length,3*labels.length)
  assert.equal(prediction.length,reference.length)
  assert.equal(mask.length,labels.length)
  const groups=new Map(),luma=(rgb,i)=>(.2126*rgb[i*3]+.7152*rgb[i*3+1]+.0722*rgb[i*3+2])/255
  let n=0,x=0,y=0
  for(let i=0;i<labels.length;i++){
    if(mask[i]<=127)continue
    const id=labels[i]
    assert(id>0,'anonymous occupied pixel')
    if(!groups.has(id))groups.set(id,{x:0,y:0,n:0})
    const group=groups.get(id),a=luma(reference,i),b=luma(prediction,i)
    group.n++;group.x+=a;group.y+=b
    n++;x+=a;y+=b
  }
  assert.equal(n,expected.pixels,'instance decomposition mask size differs')
  let xx=0,yy=0,within=0,between=0
  for(const group of groups.values()){
    group.x/=group.n;group.y/=group.n
    between+=group.n*(group.x-x/n)*(group.y-y/n)
  }
  for(let i=0;i<labels.length;i++){
    if(mask[i]<=127)continue
    const group=groups.get(labels[i]),a=luma(reference,i),b=luma(prediction,i)
    xx+=(a-x/n)**2;yy+=(b-y/n)**2
    within+=(a-group.x)*(b-group.y)
  }
  const applicable=n>=2&&xx>=1e-8
  assert.equal(applicable,expected.applicable,'instance decomposition applicability differs')
  if(!applicable){
    assert.equal(expected.pngCorrelation,null)
    return {instances:groups.size,within:null,between:null,pngCorrelation:null}
  }
  const scale=Math.sqrt(xx*yy+1e-8)
  const pngCorrelation=(within+between)/scale
  assert(Number.isFinite(expected.pngCorrelation)&&Math.abs(pngCorrelation-expected.pngCorrelation)<1e-8,
    'instance decomposition differs from sealed PNG correlation')
  return {instances:groups.size,within:within/scale,between:between/scale,pngCorrelation}
}

function countObjectContrasts(rows){
  const counts={}
  for(const kind of ['tree','rock']){
    counts[kind]={}
    for(const region of ['core','exclusive']){
      const c={registered:0,validInstances:0,bothBeyondOne:0,empty_region:0,near_zero:0,opposite:0,
        oppositeSideDirection:{inner:0,background:0,both:0},
        same_direction_weaker:0,same_direction_stronger:0,same_direction_equal:0,nearZeroIn:{reference:0,prediction:0,both:0}}
      for(const row of rows)for(const obj of row.objects??[]){
        if(obj.kind!==kind)continue
        c.registered++;c[obj[region].status]++
        if(obj[region].status==='near_zero')c.nearZeroIn[obj[region].nearZeroIn]++
        if(obj[region].status==='opposite')c.oppositeSideDirection[obj[region].correction.correctingSide]++
      }
      c.validInstances=c.registered-c.empty_region
      c.bothBeyondOne=c.validInstances-c.near_zero
      counts[kind][region]=c
    }
  }
  return counts
}
// The fixed report reader joins both score sets to the ordered validation split and verifies
// each score against its worker or baseline. Here we derive changes from those operands.
function scoreChange(candidate, baseline, reportedDelta, lowerIsBetter) {
  for (const value of [candidate, baseline]) {
    assert(Number.isFinite(value) || (!lowerIsBetter && value === null), 'expected a verified score or inapplicable correlation')
  }
  const delta = candidate === null || baseline === null ? null : candidate - baseline
  assert.equal(reportedDelta, delta, 'sealed score difference disagrees with its operands')
  let change = 'not_comparable'
  if (delta !== null) {
    if (delta === 0) change = 'unchanged'
    else change = (lowerIsBetter ? delta < 0 : delta > 0) ? 'improved' : 'regressed'
  }
  return {candidate, baseline, delta, change}
}

export function compareFixedScores(row) {
  const rgbMae = scoreChange(row.floatRgbMae, row.baselineRgbMae, row.rgbMaeDelta, true)
  const correlations = {}
  for (const role of ['object_tree', 'object_rock', 'object_vegetation', 'object_footprints']) {
    const {candidate, baseline, difference} = row.byObject[role]
    const {applicable, pixels} = row.independentMaskReadback[role]
    assert.equal(pixels, row.maskPixels[role], 'sealed mask size differs')
    assert.equal(applicable, candidate !== null, 'sealed correlation applicability differs')
    correlations[role] = {...scoreChange(candidate, baseline, difference, false), maskPixels:pixels}
  }
  return {rgbMae, correlations}
}

// The indices point into this image's objects array. Keep weak, strong, opposite,
// near-zero and empty readings distinct; a sample-level change has no instance-level baseline.
function indexInstanceDirections(objects, kind) {
  const regions = {core:{}, exclusive:{}}
  for (const [index, object] of objects.entries()) {
    if (object.kind !== kind) continue
    for (const [region, groups] of Object.entries(regions)) {
      const status = object[region].status
      const group = groups[status] ??= {count:0, objectIndices:[]}
      group.objectIndices.push(index)
      group.count++
    }
  }
  return regions
}

export async function inspectSealedDevelopmentContrast(epoch,batch='v9'){
  assert([12,24].includes(epoch)&&['v9','v10','v11','v12','v13','v14'].includes(batch),'only fixed V9, V10, V11, V12, V13 or V14 development observations')
  const {nativeReviewRuns}=await import('../../src/server/local-backup/native-stage0-history.mjs')
  const {readDevelopmentReview}=await import('../../src/server/local-backup/native-stage0-development-review.mjs')
  const query={epoch,batch},runId=nativeReviewRuns[batch].runId
  const run='.runtime/ai-painter/native-stage0-formal-training/'+runId
  const result={runId,epoch,split:'validation',expectedImages:8,pairedImages:0,checkpoint:null,rows:[],
    unit:'BT.709 luma in 8-bit RGB units',regionMeaning:'registered instance core and exclusive non-core geometric support against the same two-pixel exterior outside all supports',
    countsScope:'instances in paired development images only',nearZeroAbsoluteLuma:1,semanticQualification:false,releaseEligible:false,
    correctionMeaning:'Opposite directions only. Inner = reference minus prediction. Background contribution = prediction minus reference outside all supports. Their sum is the change in contrast needed to match the reference. Correcting side identifies contributions toward that change, without inferring a cause or a training gradient.'}
  let view
  try{view=readDevelopmentReview(query)}catch(error){
    if(error.code!=='fixed_review_not_sealed')throw error
    return {...result,status:'fixed_review_not_sealed',counts:countObjectContrasts([])}
  }
  assert.equal(view.runId,runId)
  const reader=createEvolutionInputReader(process.cwd()),dir=run+'/review/'
  const receipt=JSON.parse(boundRead(reader,{path:dir+'receipt-'+epoch+'.json',sha256:view.token}))
  assert.equal(receipt.report.path,dir+'epoch-'+epoch+'.json')
  const report=JSON.parse(boundRead(reader,receipt.report))
  const worker=JSON.parse(boundRead(reader,report.workerResult))
  assert.deepEqual(worker.checkpointVerification.checkpoint,receipt.checkpoint)
  const generatorStateSha256=worker.checkpointVerification.generatorStateSha256
  assert(typeof generatorStateSha256==='string'&&/^[0-9a-f]{64}$/.test(generatorStateSha256))
  const registry=JSON.parse(boundRead(reader,targetRegistry))
  const source=registry.inputs.find(b=>b.path===referenceRoot+'result.json')
  const recorded=JSON.parse(boundRead(reader,source)).rows
  assert.equal(view.rows.length,8);assert.equal(report.rows.length,8)
  for(const [index,row] of report.rows.entries()){
    assert.equal(row.sampleId,view.rows[index].sample)
    const baselineComparison = compareFixedScores(row)
    const input=recorded.filter(v=>v.split==='validation'&&v.arm==='candidate'&&v.sampleId===row.sampleId)
    assert.equal(input.length,1)
    const {slot,identity}=input[0]
    assert(Number.isSafeInteger(slot)&&identity.split==='validation'&&identity.sampleId===row.sampleId)
    for(const [a,b] of [[identity.image,row.sourceImage],[identity.conditionPack,row.conditionPack]]){
      assert.equal(a.path,b.path);assert.equal(a.sha256,b.sha256)
    }
    const target=registry.resizedReferences.filter(b=>b.path===referenceRoot+slot+'-target-256.png')
    assert.equal(target.length,1)
    // The public review already verifies these bindings against the split and worker result.
    // A separate per-row budget permits re-reading the original PNG without caching eight native images.
    const rowReader=createEvolutionInputReader(process.cwd())
    let reading=null
    const get=b=>{reading=b;return boundRead(rowReader,b)}
    try{
      const sourceBytes=get(row.sourceImage)
      const pack=JSON.parse(get(row.conditionPack))
      assert.equal(pack.worldId,identity.worldId)
      const channel=pack.channels.find(c=>c.id==='object_instance')
      const boundChannel=identity.channels.find(c=>c.id==='object_instance')
      assert.equal(channel.path,boundChannel.path);assert.equal(channel.sha256,boundChannel.sha256)
      const labels=sampleCenters(await decodePng(get(channel),{mask:true,native:true}))
      const reference=await decodePng(get(target[0])),prediction=await decodePng(get(row.prediction))
      const subject=report.absolute?.scopeId===row.sampleId
      const transport=subject ? await readAuditTransport(report.absolute,worker,sourceBytes,prediction,get,run) : null
      const objects=measurePairedObjectContrast(reference,prediction,labels,pack.objectInstanceTable)
      for(const kind of ['tree','rock'])assert.equal(objects.filter(o=>o.kind===kind).reduce((n,o)=>n+o.corePixels,0),row.maskPixels['object_'+kind])
      const table=new Map(pack.objectInstanceTable.map(entry=>[entry.value,entry.kind]))
      const contributions={}
      for(const role of Object.keys(baselineComparison.correlations)){
        const plane=pack.channels.find(c=>c.id===role)
        const boundPlane=identity.channels.find(c=>c.id===role)
        assert.equal(plane.path,boundPlane.path);assert.equal(plane.sha256,boundPlane.sha256)
        const nativeMask=await decodePng(get(plane),{mask:true,native:true})
        const mask=sampleCenters(nativeMask)
        for(const [i,value] of labels.entries()){
          const kind=table.get(value)
          const applies=value!==0&&(role==='object_footprints'||role==='object_'+kind||
            role==='object_vegetation'&&(kind==='shrub'||kind==='grass_detail'))
          assert.equal(mask[i]>127,applies,'typed mask and instance membership differ')
        }
        contributions[role]=decomposeInstanceCorrelation(reference,prediction,labels,mask,row.independentMaskReadback[role])
        if(transport){
          const matches=report.absolute.alignment.objectSemanticAudits.filter(a=>a.channelId===role)
          assert.equal(matches.length,1,'absolute role binding differs')
          const [audit]=matches
          assert.equal(audit.expectedChannelSha256,plane.sha256)
          assert.equal(audit.expectedChannelPath,plane.path)
          transport.sampling.roles[role]=compareAuditSampling(reference,prediction,transport.original,nativeMask,
            audit.referenceResponse,contributions[role].pngCorrelation)
        }
      }
      for (const kind of ['tree','rock']) {
        baselineComparison.correlations['object_'+kind].instanceDirections = indexInstanceDirections(objects, kind)
      }
      result.rows.push({sampleId:row.sampleId,status:'paired',baselineComparison,pngContributions:contributions,original:row.sourceImage,conditionPack:row.conditionPack,instanceChannel:channel.sha256,
        reference:target[0],prediction:row.prediction,objects,...(transport?{auditSampling:transport.sampling}:{})})
    }catch(error){
      if(error.code!=='ENOENT')throw error
      result.rows.push({sampleId:row.sampleId,status:'missing_asset',missing:reading,baselineComparison})
    }
  }
  assert.equal(sha(createEvolutionInputReader(process.cwd()).read(dir+'receipt-'+epoch+'.json',16384)),view.token,'review changed during diagnostic')
  result.pairedImages=result.rows.filter(v=>v.status==='paired').length
  return {...result,status:result.pairedImages===8?'paired':'incomplete',receiptSha256:view.token,checkpoint:receipt.checkpoint,
    sealedPairs:worker.endPair,generatorStateSha256,counts:countObjectContrasts(result.rows),
    report:receipt.report,fixedBaseline:{epoch:report.baseline.metrics.epoch,source:report.baseline.source,
      checkpoint:report.baseline.checkpoint},
    pngContributionMeaning:'Within-instance deviations and pixel-weighted instance means sum to the PNG class correlation. Neither term replaces the original float score or determines eligibility.',
    comparisonMeaning:'Candidate minus fixed baseline on the same validation sample. Lower float RGB MAE and higher masked correlation improve. Tree/rock direction groups index the paired row objects (zero-based) and compare current PNG to reference; co-occurrence does not attribute the score change.'}
}
