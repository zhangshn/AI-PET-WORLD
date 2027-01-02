import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
import test from 'node:test'
import {nativeReviewBatchInfo,nativeReviewBatches,nativeReviewRuns} from '../../src/server/local-backup/native-stage0-history.mjs'
import {nativeHistoryRunIds} from '../../src/server/ai-console/training-history-evidence-index.mjs'
import {parseDevelopmentQuery as query,readDevelopmentReview as read} from '../../src/server/local-backup/native-stage0-development-review.mjs'
import {readSignedResumption,segmentResumption} from '../../src/server/local-backup/native-stage0-v30-recovery-status.mjs'

test('read-only development metrics match the signed service without importing the training controller',()=>{
  const load=file=>fs.readFileSync(new URL(file,import.meta.url),'utf8').replaceAll('\r\n','\n')
  const service=load('../lib/native-stage0-formal-review.mjs')
  const metrics=load('../../src/server/local-backup/native-stage0-development-metrics.mjs')
  const projection=load('../../src/server/local-backup/native-stage0-development-review.mjs')
  assert.doesNotMatch(projection,/native-stage0-(?:formal-review|order-v32)|corrected-parent-replay/)
  assert.deepEqual(metrics.match(/^import .*$/gm),["import assert from 'node:assert/strict'"])
  assert(!metrics.includes('import('))
  for(const re of [/^const roles=.*$/m,/export function rankNativeDevelopment[^]*?\n}/,/export function compareNativeDevelopment[^]*?\n}/]){
    const original=service.match(re)
    assert(original)
    assert.equal(metrics.match(re)?.[0],original[0])
  }
})

test('review endpoint accepts only a registered epoch or a receipt-bound index in the eight fixed images',()=>{
  const token='a'.repeat(64),url='http://localhost:3000/api/local-backup/native-stage0-review?'
  assert.deepEqual(query(url+'epoch=12'),{epoch:12});assert.deepEqual(query(url+'epoch=24&role=prediction&index=7&token='+token),{epoch:24,role:'prediction',index:7,token})
  for(const value of ['epoch=8','epoch=12&epoch=24','epoch=12&path=file.png','epoch=12&role=challenge&index=1&token='+token,'epoch=12&role=source&index=8&token='+token,'epoch=12&role=source&index=1','epoch=12&role=source&index=&token='+token]){
    assert.throws(()=>query(url+value),e=>e.status===400)
  }
})
test('native review and console accept the same registered IDs and refuse unregistered selectors',()=>{
  const entries=Object.entries(nativeReviewRuns).filter(([key])=>key!=='historical')
  const ids=entries.map(([,run])=>run.runId)
  assert.equal(new Set(ids).size,ids.length)
  assert.deepEqual(nativeHistoryRunIds,ids)
  for(const [key,run] of entries){
    const selected=nativeReviewBatchInfo(key)
    assert.equal(selected.runId,run.runId)
    assert.equal(selected.key,key)
    assert.ok(selected.label.length>0)
    assert.deepEqual(query('http://localhost:3000/?epoch=12&batch='+key),{epoch:12,batch:key})
  }
  for(const key of ['historical','constructor','__proto__','v999999','v14/../v13']){
    assert.equal(nativeReviewBatchInfo(key),null)
    assert.throws(()=>query('http://localhost:3000/?epoch=12&batch='+encodeURIComponent(key)),e=>e.status===400)
    assert.throws(()=>read({epoch:12,batch:key}),e=>e.status===400)
  }
})
for(const batch of nativeReviewBatches.filter(key=>key!=='v9'))test(batch+' observations require their own receipts even when prior observations exist',()=>{
  for(const epoch of [12,24]){
    const url='http://localhost:3000/api/local-backup/native-stage0-review?epoch='+epoch+'&batch='+batch
    const input=query(url)
    assert.deepEqual(input,{epoch,batch})
    assert.throws(()=>query(url+'&batch=v9'),e=>e.status===400)
    const id=nativeReviewRuns[batch].runId
    const run=segmentResumption(readSignedResumption(process.cwd(),nativeReviewRuns[batch]),epoch*2)?.runRoot??
      '.runtime/ai-painter/native-stage0-formal-training/'+id
    if(!fs.existsSync(run+'/review/receipt-'+epoch+'.json'))
      assert.throws(()=>read(input),e=>e.status===404)
    else assert.equal(read(input).runId,id)
  }
})

test('the V9 selector never borrows a historical receipt or accepts a filesystem path',()=>{
  const url='http://localhost:3000/api/local-backup/native-stage0-review?epoch=12'
  const token='a'.repeat(64)
  assert.deepEqual(query(url+'&batch=v9'),{epoch:12,batch:'v9'})
  assert.deepEqual(query(url+'&batch=v9&role=source&index=0&token='+token),
    {epoch:12,batch:'v9',role:'source',index:0,token})
  for(const suffix of ['&batch=v8','&batch=../v9','&batch=','&batch=v9&batch=v9','&batch=v9&path=image.png'])
    assert.throws(()=>query(url+suffix),e=>e.status===400)
  assert.throws(()=>read({epoch:12,batch:'unknown'}),e=>e.status===400)
  const training='.runtime/ai-painter/native-stage0-formal-training/'
  for(const epoch of [12,24]){
    const historical=training+'stage0-native-256-formal-229/review/receipt-'+epoch+'.json'
    if(!fs.existsSync(historical))continue
    const prior=read({epoch})
    assert.equal(prior.runId,'stage0-native-256-formal-229')
    const runId='stage0-native-256-support-structure-v9'
    const sealed=fs.existsSync(training+runId+'/review/receipt-'+epoch+'.json')
    const stale={epoch,batch:'v9',role:'prediction',index:0,token:prior.token}
    if(sealed){
      const current=read({epoch,batch:'v9'})
      assert.equal(current.runId,runId);assert.notEqual(current.token,prior.token)
      assert.throws(()=>read(stale),e=>e.status===409)
    }else{
      for(const request of [{epoch,batch:'v9'},stale])
        assert.throws(()=>read(request),e=>e.status===404&&e.code==='fixed_review_not_sealed')
    }
  }
})

test('all published epoch12 rows match immutable fixed source and prediction hashes',t=>{
  const dir='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-formal-229/review'
  if(!fs.existsSync(dir+'/receipt-12.json'))return t.skip('epoch12 is not sealed on this installation')
  const review=JSON.parse(fs.readFileSync(dir+'/epoch-12.json')),s=read({epoch:12})
  assert.equal(s.rows.length,8);assert.equal(s.status,'observation_only')
  for(const [index,row] of review.rows.entries()){
    for(const role of ['prediction','source']){
      const {bytes}=read({epoch:12,index,role,token:s.token})
      assert.equal(createHash('sha256').update(bytes).digest('hex'),(role==='source'?row.sourceImage:row.prediction).sha256)
    }
  }
  assert.throws(()=>read({epoch:12,index:1,role:'prediction',token:'0'.repeat(64)}),e=>e.status===409)
})

// Exercise the real reader with copies of the sealed inputs. No production file is modified.
test('fixed review refuses a changed score or verdict even if the report receipt was regenerated',t=>{
  const root='.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-formal-229'
  const review=root+'/review/epoch-24.json',receipt=root+'/review/receipt-24.json'
  if(!fs.existsSync(receipt))return t.skip('epoch24 is not sealed on this installation')
  const original=fs.readFileSync(review),source=fs.readFileSync(receipt)
  const doc=JSON.parse(original),sha=b=>createHash('sha256').update(b).digest('hex')
  assert.equal(sha(original),JSON.parse(source).report.sha256)
  const readSync=fs.readSync
  const swap=new Map()
  const mock=t.mock.method(fs,'readSync',function(fd,buffer,offset,length,position){
    const n=readSync.call(this,fd,buffer,offset,length,position)
    if(position===0&&(n===original.length||n===source.length)){
      const replacement=swap.get(sha(buffer.subarray(offset,offset+n)))
      if(replacement)replacement.copy(buffer,offset)
    }
    return n
  })
  try{
    for(const [what,edit] of [
      ['summary',v=>{v.metrics.meanValidationRgbMae=0.5}],
      ['a class score',v=>{v.rows[2].byObject.object_tree.candidate=0.75}],
      ['baseline',v=>{v.rows[1].baselineRgbMae=0.5}],
      ['dry subject',v=>{v.absolute.scopeId=v.rows[6].sampleId}],
      ['verdict',v=>{v.status='stage0_quality_passed'}],
      ['world approval',v=>{v.worldEntryAllowed=true}],
    ]){
      const edited=structuredClone(doc);edit(edited)
      const replace=(bytes,object)=>{
        const b=Buffer.from(JSON.stringify(object))
        assert(b.length<=bytes.length)
        const full=Buffer.alloc(bytes.length,32);b.copy(full)
        swap.set(sha(bytes),full)
        return full
      }
      const next=JSON.parse(source)
      next.report.sha256=sha(replace(original,edited))
      replace(source,next)
      assert.throws(()=>read({epoch:24}),{code:'ERR_ASSERTION'},what)
    }
  }finally{mock.mock.restore()}
  assert.deepEqual(fs.readFileSync(receipt),source)
  assert.deepEqual(fs.readFileSync(review),original)
  const current=read({epoch:24}),early=read({epoch:12})
  assert.deepEqual(current.summary.retention,doc.retention)
  assert.equal(current.subject.sample,doc.absolute.scopeId)
  assert.deepEqual(current.subject.referenceMismatch,['object_footprints','object_tree','object_rock','object_vegetation'])
  assert.equal(current.subject.localResponseMissing.length,0)
  assert.equal(early.subject,null)
  assert.equal(early.status,'observation_only')
})
