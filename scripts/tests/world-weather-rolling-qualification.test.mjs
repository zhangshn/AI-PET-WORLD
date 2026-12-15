import assert from 'node:assert/strict'
import {after, before, test} from 'node:test'
import {createHistoricalWeatherFixture} from './helpers/weather-historical-fixture.mjs'
import {verifyRollingWeatherReleaseDomain,verifyRollingServerTrial} from '../lib/world-weather-rolling-qualification.mjs'

let history
before(() => { history = createHistoricalWeatherFixture() })
after(() => { history?.dispose() })

test('both historical disconnected server days consume consecutive committed weather history',()=>{
  const result=verifyRollingServerTrial(history.root)
  assert.equal(result.anchor.tick,1)
  assert.deepEqual(result.days.map(day=>day.tick),[2,3])
  assert.notDeepEqual(result.days[0].output,result.days[1].output)
  assert.equal(result.productionAdmitted,false)
})

test('the historical runtime and condition roles bind the rolling implementation',()=>{
  const {bindings,releaseEvidence}=verifyRollingWeatherReleaseDomain(history.root)
  assert.equal(bindings.reviewContract.identity,'sakaerat-weather-153-rolling-v4')
  assert.equal(bindings.runtimeInterfaceContract.identity,'sakaerat-rolling-weather-runtime-v4')
  assert.equal(bindings.conditionContract.path,'scripts/lib/world-rolling-weather-input.mjs')
  assert(releaseEvidence.some(ref=>ref.path.endsWith('/qualification-evidence.json')))
})
