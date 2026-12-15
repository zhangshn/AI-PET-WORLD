import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {compareWeatherDevelopmentScreen, summarizeDailyWeatherMovement, verifyContinuationWeatherCpu, verifyWeatherRegression} from '../lib/world-weather-regression.mjs'
import {ENVIRONMENT_EVIDENCE_MANIFEST} from '../lib/world-environment-evidence.mjs'

test('reads the registered weather dataset and reproduces the checkpoint results on 358 daily targets', () => {
  const result = verifyWeatherRegression()
  assert.equal(result.evaluationWindows, 358)
  assert.equal(result.sourceFields.length, 4)
  assert.equal(result.metrics.trajectoryOrigins.length, 12)
  assert.equal(result.dailyMovement.transitions, 12 * 29)
  assert.ok(result.dailyMovement.fields.RH2M.observedMeanAbsoluteChange > 0)
  assert.equal(result.metrics.productionAdmitted, false)
  assert.equal(Object.keys(result.metrics.conditions).length, 6)
  assert(result.bindings.every(ref => ref.path !== 'data/world-runtime/mvp-natural-owner-001/mvp-natural-world-001.json'))
})

// The same four aggregate errors can reverse the H1 ordering under a different scale.
// The denominator here belongs to the score plan, not to the model's feature transform.
function screenFixture() {
  const report = {
    normalizer: [6.74703161100512, 10.831838707264655, 2.77588506360409, 0.6916953887009359],
    advance: true,
    internal: {
      H1: {
        candidate: {mae: [2.893658603628367, 3.578977460142931, 0.7814101154480472, 0.35786421110500116], norm: 0.3895408770461182},
        persistence: {mae: [3.69009345794393, 3.096014293567902, 0.732803738317756, 0.3380153930731175], norm: 0.3963530697436576},
        below: true,
      },
      H30: {
        candidate: {mae: [3.1312773437500048, 5.364287760416658, 1.3798906250000036, 0.5809726562499999], norm: 0.5740888265636898},
        persistence: {mae: [4.046416666666691, 5.962734375000008, 1.5734062499999986, 0.6898880208333347], norm: 0.6786036455586983},
        below: true,
      },
    },
  }
  const reference = {
    fields: ['PRECTOTCORR', 'RH2M', 'T2M', 'WS2M'], units: ['mm/day', '%', 'C', 'm/s'],
    normalizer: {
      mean: [4.688030095759234, 80.44935704514364, 24.88073871409029, 1.8358139534883722],
      std: [10.728931453210292, 11.777234130841402, 2.7004443574899453, 0.7155513029581323],
      fittedOnHoldout: false,
    },
  }
  return {report, reference, fields: [...reference.fields], units: [...reference.units]}
}

test('weather development screen rejects a training-scale reversal before the next tier', () => {
  const input = screenFixture(), before = structuredClone(input)
  assert.equal(input.report.advance, true)
  const result = compareWeatherDevelopmentScreen(input)
  assert.equal(result.advance, false)
  assert.deepEqual(result.failed, ['H1'])
  assert.equal(result.comparison.H1.candidate, 0.34077072486882665)
  assert.equal(result.comparison.H1.persistence, 0.33764213821704003)
  assert(result.comparison.H30.below)
  assert.deepEqual(input, before)
})

test('weather development screen preserves refusal and strict ties even if one scale improves', () => {
  const input = screenFixture(), {H1, H30} = input.report.internal
  input.report.internal.H1 = structuredClone(H30)
  assert.equal(compareWeatherDevelopmentScreen(input).advance, true)
  input.report.internal.H1 = H1
  ;[H1.candidate, H1.persistence] = [H1.persistence, H1.candidate]
  H1.below = input.report.advance = false
  const result = compareWeatherDevelopmentScreen(input)
  assert(result.comparison.H1.below)
  assert.equal(result.advance, false)
  H1.candidate = structuredClone(H1.persistence)
  assert.equal(compareWeatherDevelopmentScreen(input).advance, false)
})

test('weather development screen rejects shifted reference, mismatched dimensions and inconsistent summaries', () => {
  for (const change of [
    x => x.fields.reverse(), x => x.units[0] = 'mm/h',
    x => x.reference.normalizer.std = x.report.normalizer,
    x => x.reference.normalizer.fittedOnHoldout = true,
    x => x.report.normalizer[0] = 0, x => x.report.normalizer.pop(),
    x => delete x.report.internal.H1.candidate.mae[0],
    x => x.report.internal.H1.candidate.mae[0] = -1,
    x => x.report.internal.H30.persistence.mae[2] = NaN,
    x => x.report.internal.H1.candidate.norm = Infinity,
    x => x.report.internal.H1.persistence.norm += 0.001,
    x => x.report.internal.H30.below = false, x => delete x.report.internal.H30,
    x => x.report.advance = false,
  ]) {
    const input = screenFixture()
    change(input)
    assert.throws(() => compareWeatherDevelopmentScreen(input), undefined, String(change))
  }
})

test('daily variation uses only consecutive forecasts from the same origin', () => {
  const weather = rh => [0, rh, 20, 1]
  const series = (p, o) => ({predicted: p.map(weather), observed: o.map(weather)})
  const fields = ['PRECTOTCORR', 'RH2M', 'T2M', 'WS2M']
  const summary = summarizeDailyWeatherMovement([
    series([10, 10, 10], [10, 14, 12]), series([80, 83], [80, 80]),
  ], fields)
  assert.equal(summary.transitions, 3)
  assert.deepEqual(summary.fields.RH2M, {predictedMeanAbsoluteChange: 1, observedMeanAbsoluteChange: 2})
  assert.deepEqual(summary.fields.PRECTOTCORR, {predictedMeanAbsoluteChange: 0, observedMeanAbsoluteChange: 0})
  assert.throws(() => summarizeDailyWeatherMovement([series([10, 11], [10])], fields))
  assert.throws(() => summarizeDailyWeatherMovement([series([10, NaN], [10, 11])], fields))
})

test('rejects a replaced contract even if it is the same length and the evidence inventory is authentic', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'world-weather-quality-'))
  const files = []
  t.after(() => {
    const directories = new Set([root])
    for (const file of files) {
      fs.unlinkSync(file)
      for (let dir = path.dirname(file); dir.startsWith(root + path.sep); dir = path.dirname(dir)) directories.add(dir)
    }
    for (const dir of [...directories].sort((a,b) => b.length - a.length)) fs.rmdirSync(dir)
  })
  const manifest = fs.readFileSync(ENVIRONMENT_EVIDENCE_MANIFEST)
  const contractPath = JSON.parse(manifest).roots.evaluationContract
  const original = fs.readFileSync(contractPath)
  const changed = Buffer.from(original)
  changed[0] ^= 1
  for (const [name, bytes] of [[ENVIRONMENT_EVIDENCE_MANIFEST, manifest],[contractPath, changed]]) {
    const dest = path.join(root, name)
    fs.mkdirSync(path.dirname(dest), {recursive:true})
    fs.writeFileSync(dest, bytes, {flag:'wx'})
    files.push(dest)
  }
  assert.throws(() => verifyWeatherRegression(root), error => error.actual !== error.expected && error.message.includes(contractPath))
})

test('continuation CPU inspection binds all seven native forecasts and cannot authorize a production step', async () => {
  const result = await verifyContinuationWeatherCpu()
  assert.deepEqual(result.days, [31,32,33,34,35,36,37])
  assert.equal(result.reproduction.forwards, 7)
  assert.equal(result.reproduction.valuesCompared, 28)
  assert.equal(result.nativeJobs, 7)
  assert.equal(result.verifiedForwards, 7)
  assert.equal(result.rejectedInputs, 6)
  assert(result.peakCommittedBytes > 0 && result.peakCommittedBytes <= 1536 * 2 ** 20)
  assert.equal(result.productionAdmitted, false)
})

test('a modified native cleanup record invalidates the qualification even with the original summary', async t => {
  const contract = JSON.parse(fs.readFileSync('data/ai-painter/system-governance/sakaerat-weather-continuation-cpu-v6.json'))
  const cleanup = contract.launches[6].cleanup
  const name = path.basename(path.dirname(cleanup.path)) + path.sep + 'cleanup-observation.json'
  const open = fs.openSync, read = fs.readSync
  let target, changed = false
  t.mock.method(fs, 'openSync', function (filename, ...args) {
    const fd = open.call(this, filename, ...args)
    if (String(filename).endsWith(name)) target = fd
    return fd
  })
  t.mock.method(fs, 'readSync', function (fd, buffer, ...args) {
    const count = read.call(this, fd, buffer, ...args)
    if (fd === target && !changed && count > 0) {
      buffer[0] ^= 1
      changed = true
    }
    return count
  })
  await assert.rejects(verifyContinuationWeatherCpu(), err => err.message.includes(cleanup.path))
  assert.equal(changed, true)
})
