// Read-only copy of the fixed-eight metrics. The signed trainer is immutable.
// The development review test compares both definitions, including their role order.
import assert from 'node:assert/strict'

const roles=['object_footprints','object_tree','object_rock','object_vegetation']

export function rankNativeDevelopment(epoch,ids,rows){
  assert(Number.isSafeInteger(epoch)&&Array.isArray(ids)&&ids.length===8&&new Set(ids).size===8)
  assert.deepEqual(rows.map(r=>r.sampleId),ids)
  const counts=Object.fromEntries(roles.map(k=>[k,0]))
  let mae=0,worst=Infinity
  for(const row of rows){
    assert.equal(row.split,'validation');assert.equal(row.epoch,epoch)
    assert(Number.isFinite(row.fullRgbMae)&&row.fullRgbMae>=0&&row.fullRgbMae<=1);mae+=row.fullRgbMae
    assert.deepEqual(Object.keys(row.objectCorrelations).sort(),[...roles].sort())
    for(const k of roles){
      const value=row.objectCorrelations[k]
      if(value===null)continue
      assert(Number.isFinite(value)&&value>=-1&&value<=1);worst=Math.min(worst,value);counts[k]++
    }
  }
  assert(Object.values(counts).every(n=>n>0),'validation missing an entire object class')
  return {epoch,worstApplicableObjectCorrelation:worst,meanValidationRgbMae:mae/8,applicableImageCounts:counts,rank:[worst,-mae/8,-epoch]}
}

export function compareNativeDevelopment(candidate,baseline){
  const checks={meanRgbDoesNotRegress:candidate.meanValidationRgbMae<=baseline.meanValidationRgbMae,
    worstObjectStrictlyImproves:candidate.worstApplicableObjectCorrelation>baseline.worstApplicableObjectCorrelation}
  return {...checks,passed:checks.meanRgbDoesNotRegress&&checks.worstObjectStrictlyImproves}
}
