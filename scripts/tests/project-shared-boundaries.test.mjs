import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import ts from 'typescript'
import { ESLint } from 'eslint'
import { auditAiConsoleSourceBoundary } from '../lib/ai-console-source-boundary-audit.mjs'
import { createRequire } from 'node:module'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { readAiConsoleControlSource } from '../lib/ai-console-control-source-reader.mjs'
import {
  REGIONAL_WATER_ACQUISITION_PATH,
  readRegionalInitialization,
  readRegionalSoilWaterReference,
} from '../check-earth-geospatial-naturalization-contract.mjs'

const root = process.cwd()

test('post-review reads the bound manifest before validation and preserves read failures', () => {
  const filename = 'scripts/lib/ai-painter-two-map-post-review-v1.mjs'
  const source = fs.readFileSync(path.join(root, filename), 'utf8')
  const ast = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  const run = ast.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === 'runTwoMapPostReview')
  const declares = (node, name) => ts.isVariableStatement(node)
    && node.declarationList.declarations.some(declaration => declaration.name.getText(ast) === name)
  const start = run.body.statements.findIndex(node => declares(node, 'plan'))
  const end = run.body.statements.findIndex(node => declares(node, 'validation'))
  assert.ok(start >= 0 && end >= start)
  // Execute only the actual data-read boundary, without entering the worker or registry.
  const boundary = run.body.statements.slice(start, end + 1).map(node => node.getText(ast)).join('\n')
  const readInputs = new Function('source', 'read', `${boundary}\nreturn {plan, validation};`)
  const plan = { datasetManifest: 'manifest', validationSplit: 'validation' }
  const values = { plan, manifest: { version: 1 }, validation: { sampleIds: ['validation-only'] } }
  for (const failAt of [null, 'plan', 'manifest', 'validation']) {
    const calls = [], failure = new Error(`unreadable ${failAt}`)
    const read = binding => {
      calls.push(binding)
      if (binding === failAt) throw failure
      return values[binding]
    }
    if (failAt) assert.throws(() => readInputs({ sourcePlan: 'plan' }, read), error => error === failure)
    else assert.deepEqual(readInputs({ sourcePlan: 'plan' }, read), { plan, validation: ['validation-only'] })
    const expected = ['plan', 'manifest', 'validation']
    assert.deepEqual(calls, failAt ? expected.slice(0, expected.indexOf(failAt) + 1) : expected)
  }
})

const modules = new Map()
function load(relative) {
  const file = path.resolve(root, relative)
  if (modules.has(file)) return modules.get(file)
  const source = fs.readFileSync(file, 'utf8')
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  modules.set(file, exports)
  new Function('require', 'exports', output)(specifier => {
    assert.ok(specifier.startsWith('@/') || specifier.startsWith('.'), 'pure definitions cannot load external runtime modules')
    const target = specifier.startsWith('@/') ? path.join(root, 'src', specifier.slice(2)) : path.resolve(path.dirname(file), specifier)
    assert.ok(target.startsWith(root + path.sep))
    if (target.endsWith('.json')) return { default: JSON.parse(fs.readFileSync(target, 'utf8')) }
    return load(target + '.ts')
  }, exports)
  return exports
}

test('historical validation reader retains batch order, review fields and token scope through readonly inputs', async () => {
  const {createValidationHistoryReader} = load('src/server/ai-painter-training-validation-history.ts')
  const base = '.runtime/ai-painter/v7-repair-r1-strict-revalidations'
  const values = new Map([
    [base + '/old/validation-report.json', {batchId:'old',createdAtUtc:'2026-01-01T00:00:00Z',trajectories:[]}],
    [base + '/new/validation-report.json', {batchId:'new',createdAtUtc:'2026-01-02T00:00:00Z',status:'rejected',machineRejectedCount:1,
      validationTokenAccounting:{latentSpatialTokens:12,externalApi:{totalTokens:0}},
      trajectories:[{recordId:'record-a',runId:'run-a',machineReviewPath:'reviews/a.json',machineReviewSha256:'a'.repeat(64),
        validationTokenAccounting:{externalApiTokens:2,runTotals:{denoiserSampleForwardPasses:3,decodedRgbFrames:1}}}]}],
    ['reviews/a.json', {createdAtUtc:'2026-01-02T01:00:00Z',gates:[{gate:'object',passed:false,issueCodes:['shape']}],
      issues:[{code:'shape',nextFixTarget:'boundary'}]}],
  ])
  const reads = [], hashes = []
  const read = createValidationHistoryReader({
    listDirectories: async directory => {
      assert.equal(directory, base)
      return ['old','missing','new','plain-file'].map(name => ({name,isDirectory:()=>name!=='plain-file'}))
    },
    readJson: async file => {reads.push(file); return values.get(file) ?? null},
    sha256: async file => {hashes.push(file); return 'b'.repeat(64)},
  })
  const result = await read()
  assert.deepEqual(result.map(row=>row.batchId), ['new','old'])
  assert.equal(reads.some(file=>file.includes('plain-file')), false)
  assert.equal(hashes.length, 2)
  assert.equal(result[0].reportSha256, 'b'.repeat(64))
  assert.equal(result[0].validationTokenAccounting.latentSpatialTokens, 12)
  assert.equal(result[0].validationTokenAccounting.externalApiTokens, 0)
  const trajectory = result[0].trajectories[0]
  assert.equal(trajectory.runId, 'run-a')
  assert.equal(trajectory.machineReviewSha256, 'a'.repeat(64))
  assert.deepEqual(trajectory.gates, [{gate:'object',passed:false,issueCodes:['shape']}])
  assert.equal(trajectory.issues[0].nextTrainingTarget, 'boundary')
  assert.equal(trajectory.validationTokenAccounting.denoiserSampleForwardPasses, 3)
  assert.equal(trajectory.validationTokenAccounting.externalApiTokens, 2)
  assert.equal(result[0].formalInferenceEligible, false)
  assert.equal(result[0].canEnterWorld, false)
})

test('historical validation reader preserves unavailable-history fallback and remains outside current identity selection', async () => {
  const {createValidationHistoryReader} = load('src/server/ai-painter-training-validation-history.ts')
  const unavailable = createValidationHistoryReader({
    listDirectories: async () => {throw Error('directory unavailable')},
    readJson: async () => {throw Error('unexpected read')},
    sha256: async () => {throw Error('unexpected hash')},
  })
  assert.deepEqual(await unavailable(), [])
  const main = fs.readFileSync('src/server/ai-painter-current-training.ts', 'utf8')
  assert.match(main, /const readStrictValidationBatches = createValidationHistoryReader\(/u)
  assert.doesNotMatch(main, /function readStrictValidationBatches\(/u)
  const historySource = fs.readFileSync('src/server/ai-painter-training-validation-history.ts', 'utf8')
  assert.doesNotMatch(historySource, /current-execution-registry|advanceCurrentExecution|writeFile|node:child_process/u)
})

test('legacy personality entry and the current gateway share one function', () => {
  const legacy = load('src/ai/consciousness-core/consciousness/consciousness-builder.ts')
  const current = load('src/ai/consciousness-core/consciousness/ziwei-consciousness-builder.ts')
  assert.strictEqual(legacy.buildZiweiConsciousnessKernel, current.buildZiweiConsciousnessKernel)
  assert.deepEqual(Object.keys(legacy), ['buildZiweiConsciousnessKernel'])
})

test('page compatibility exports preserve shared catalog values and function identities', () => {
  for (const name of ['ai-console-catalog', 'ai-console-workspace-catalog', 'ai-console-training-time', 'ai-console-training-summary-model']) {
    const old = load(`src/app/ai-console/${name}.ts`)
    const current = load(`src/shared/ai-console/${name}.ts`)
    assert.deepEqual(Object.keys(old).sort(), Object.keys(current).sort())
    for (const key of Object.keys(current)) assert.strictEqual(old[key], current[key], key)
  }
  assert.equal(load('src/shared/ai-console/ai-console-catalog.ts').aiConsoleModules.length, 10)
  assert.equal(load('src/shared/ai-console/ai-console-workspace-catalog.ts').aiConsoleWorkspaceDefinitions.length, 52)
})

test('natural-world dictionary retains policy bindings and keeps unbound definitions out of the field list', async () => {
  const { queryAiConsoleDataProjection } = load('src/server/ai-console/data-projection.ts')
  const catalog = await queryAiConsoleDataProjection('dictionary', '世界基础参数')
  const fields = await queryAiConsoleDataProjection('dictionary', '字段定义')
  const ids = new Set(catalog.records.map(row => row.dictionaryEntryId))
  assert.equal(ids.size, catalog.records.length)
  const published = new Set(fields.records.map(row => row.dictionaryEntryId))
  for (const row of catalog.records) {
    assert.deepEqual(row.categoryPath.slice(0, 2), ['世界', '自然环境'])
    assert.equal(row.categoryPath.length, 3)
    assert.equal(row.dictionaryRevision, catalog.provenance.sourceRevision)
    assert.equal(published.has(row.dictionaryEntryId), row.canonicalName !== null)
    if (row.canonicalName === null) assert.equal(row.writerIdentity, null)
  }
  const { scheduledWeatherPolicyPath } = load('src/world/environment/scheduled-weather-fields.ts')
  const policy = JSON.parse(fs.readFileSync(path.join(root, scheduledWeatherPolicyPath), 'utf8'))
  for (const field of policy.domainFields) {
    const row = catalog.records.find(record => record.canonicalName === field.fieldId)
    assert.deepEqual(row.categoryPath, ['世界', '自然环境', '天气'])
    assert.equal(row.unit, field.unit)
    assert.equal(row.valueRange, field.constraints.min + ' 至 ' + field.constraints.max)
    assert.equal(row.nullable, false)
  }
  const soil = catalog.records.find(row => row.dictionaryEntryId === 'world:nature:soil:soilMoisture')
  const unbound = catalog.records.filter(row => row.canonicalName === null)
  assert.equal(unbound.length, 24)
  for (const row of unbound) {
    assert.match(row.missingValueRule, /需要/u)
    assert.equal(row.updateSemantics, null)
    if (row.regionalReference) assert.ok(fs.statSync(path.join(root, row.regionalReference.path)).isFile())
  }
  const daylight = unbound.find(row => row.dictionaryEntryId === 'world:nature:energy:daylight')
  assert.match(daylight.regionalReference.detail, /天文日长/u)
  assert.match(daylight.missingValueRule, /地块纬度、日期和历法/u)
  const area = unbound.find(row => row.dictionaryEntryId === 'world:nature:time:area')
  const geometry = catalog.records.find(row => row.dictionaryEntryId === 'world:nature:terrain:regions')
  assert.equal(geometry.canonicalName, 'worldFacts.payload.terrainRegions')
  assert.equal(geometry.unit, '游戏坐标单位')
  assert.equal(area.unit, 'm²')
  assert.match(area.missingValueRule, /首区本期只用游戏坐标/u)
  const extent = JSON.parse(fs.readFileSync(path.join(root, area.regionalReference.path), 'utf8'))
  assert.equal(extent.derivation.runtimeMetresPerPixelDefined, false)
  assert.equal(soil.canonicalName, null)
  const region = JSON.parse(fs.readFileSync(path.join(root, soil.regionalReference.path), 'utf8'))
  assert(Object.keys(region.era5.originals).some(key => key.startsWith('volumetric_soil_water_layer_4-')))
  assert.equal(soil.regionalReference.path, REGIONAL_WATER_ACQUISITION_PATH)
  assert.equal(region.scope, 'development_regional_reference')
  const references = new Set(catalog.records.flatMap(row => row.regionalReference ? [row.regionalReference.path] : []))
  assert.deepEqual(references, new Set([area.regionalReference.path, region.regionContract.path, REGIONAL_WATER_ACQUISITION_PATH]))
  const bytes = fs.readFileSync(path.join(root, region.regionContract.path))
  assert.equal(bytes.length, region.regionContract.bytes)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), region.regionContract.sha256)
  const contract = JSON.parse(bytes)
  assert.equal(contract.contractId, region.contractId)
  assert.equal(contract.observationArea.extentPath, area.regionalReference.path)
  assert.equal(contract.observationArea.extentId, extent.extentId)
  assert.deepEqual(contract.observationArea.bounds, extent.bounds)
  assert.equal(contract.observationArea.runtimeMetresPerPixelDefined, false)
  assert.equal(contract.outputBoundary.rawMeasurementIsWorldFact, false)
  assert.equal(contract.outputBoundary.gpuTrainingAuthorized, false)
})

test('dictionary metadata alone does not install regional measurements or bypass acquisition integrity', t => {
  const base = fs.realpathSync(tmpdir())
  const copy = fs.mkdtempSync(path.join(base, 'regional-dictionary-'))
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(copy)), base)
    fs.rmSync(copy, { recursive: true, force: true })
  })
  const target = path.join(copy, REGIONAL_WATER_ACQUISITION_PATH)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.copyFileSync(REGIONAL_WATER_ACQUISITION_PATH, target, fs.constants.COPYFILE_EXCL)
  const readers = [readRegionalInitialization, readRegionalSoilWaterReference]
  for (const read of readers) assert.deepEqual(read(copy), { status: 'reference_not_installed' })
  fs.appendFileSync(target, ' ')
  for (const read of readers) assert.throws(() => read(copy), /evidence hash mismatch/u)
})

test('legacy player copies exclude only generated Next output from ESLint', async () => {
  const eslint = new ESLint()
  assert.equal(await eslint.isPathIgnored('tmp/m7p-aB12xy/.next/dev/server/page.js'), true)
  for (const file of [
    'tmp/m7p-aB12xy/src/app/page.tsx', 'tmp/m7p-aB12xy/scripts/check.mjs',
    'tmp/other/.next/dev/server/page.js', 'src/app/page.tsx',
  ]) assert.equal(await eslint.isPathIgnored(file), false, file)
})

test('ESLint rejects server/API catalog imports from pages and shared imports from pages', async () => {
  const eslint = new ESLint()
  for (const [filePath, specifier] of [
    ['src/server/ai-console/boundary-fixture.ts', '@/app/ai-console/ai-console-catalog'],
    ['src/app/api/ai-console/boundary-fixture.ts', '@/app/ai-console/ai-console-workspace-catalog'],
    ['src/server/ai-console/boundary-fixture.ts', '../../app/ai-console/ai-console-catalog'],
    ['src/server/ai-console/boundary-fixture.ts', '../../app/ai-console/ai-console-training-summary-model'],
    ['src/shared/ai-console/boundary-fixture.ts', '@/app/ai-console/ai-console-live-observability'],
  ]) {
    const [result] = await eslint.lintText(`import { value } from '${specifier}'; export { value };`, { filePath })
    assert.ok(result.messages.some(m => m.ruleId === 'no-restricted-imports'), `${filePath}: ${specifier}`)
  }
  const [allowed] = await eslint.lintText("import { aiConsoleModules } from '@/shared/ai-console/ai-console-catalog'; export { aiConsoleModules };", {
    filePath: 'src/server/ai-console/boundary-fixture.ts',
  })
  assert.equal(allowed.errorCount, 0)
})

test('unused application declarations are errors while used exports remain valid', async () => {
  const eslint = new ESLint()
  for (const filePath of ['src/server/quality-fixture.ts', 'src/world/quality-fixture.ts', 'src/ai/quality-fixture.ts', 'src/app/quality-fixture.ts']) {
    for (const source of [
      'const abandoned = 1; export const retained = 2;',
      "import { readFileSync } from 'node:fs'; export const retained = 2;",
      'function abandoned() { return 1; } export const retained = 2;',
    ]) {
      const [result] = await eslint.lintText(source, { filePath })
      assert(result.messages.some(message => message.ruleId === '@typescript-eslint/no-unused-vars' && message.severity === 2), filePath)
      assert(result.errorCount > 0)
    }
    const [used] = await eslint.lintText('const retained = 2; export function read() { return retained; }', { filePath })
    assert.equal(used.errorCount, 0, filePath)
  }
})

const observationReaders = [
  'src/app/ai-console/ai-console-experiment-time.tsx',
  'src/app/ai-console/ai-console-current-execution-status.tsx',
  'src/app/ai-console/ai-console-current-execution-store.ts',
  'src/shared/ai-console/ai-console-training-summary-model.ts',
  ...['controlled-research', 'bound-training-presentation', 'single-map-training-history', 'training-history-store',
    'training-history-independent-review', 'training-history-completion-observation',
    'training-history-system-interruption', 'training-history-managed-detail', 'training-history-dry-lifecycle', 'training-preview-history-v1', 'training-observation-contract',
    'training-history-evidence-index'].map(name => `src/server/ai-console/${name}.mjs`),
]

test('documented observation checks remain inspectable without whole-file exemptions', () => {
  for (const file of observationReaders) {
    const source = fs.readFileSync(file, 'utf8')
    const result = auditAiConsoleSourceBoundary(file, source)
    assert.deepEqual(result.failures, [], file)
    assert.ok(result.permissions.length > 0, file)
    for (const [code, expected] of [
      ["fetch('/api/ai-painter/tasks')", 'legacy_page_api'],
      ["import('/ai-painter-progress/page')", 'legacy_page_route'],
      ["import legacy from '@/app/ai-painter-progress/page'", 'legacy_page_import'],
      ["readFile('.runtime/ai-painter/')", 'legacy_runtime_source'],
      ["readdir('.runtime/ai-painter/new-unregistered-root')", 'legacy_runtime_source'],
      ["fetch('/current-training')", 'legacy_page_entry'],
      ["fetch('/api/' + 'ai-painter/tasks')", 'legacy_page_api'],
      [String.raw`fetch('/api/\x61i-painter/tasks')`, 'legacy_page_api'],
    ]) {
      const injected = auditAiConsoleSourceBoundary(file, source + '\n' + code)
      assert.ok(injected.failures.includes(expected), `${file}: ${code}`)
    }
  }
})

test('observation namespaces are allowed only in their registered validation roles', () => {
  const file = 'src/server/ai-console/training-observation-contract.mjs'
  const valid = "pkg.outputRoot.startsWith('.runtime/ai-painter/')"
  assert.deepEqual(auditAiConsoleSourceBoundary(file, valid).failures, [])
  for (const code of [
    "pkg.outputRoot.startsWith('.runtime/ai-painter/arbitrary/')",
    "unregistered.startsWith('.runtime/ai-painter/')",
    "fetch('.runtime/ai-painter/')",
    "const root = '.runtime/ai-painter/'",
  ]) assert.ok(auditAiConsoleSourceBoundary(file, code).failures.includes('legacy_runtime_source'), code)
  assert.ok(auditAiConsoleSourceBoundary('src/server/ai-console/unregistered.ts', valid)
    .failures.includes('legacy_runtime_source'))
})

test('historical compatibility descriptors reject new paths and active calls', () => {
  const file = 'src/server/ai-console/training-preview-history-v1.mjs'
  const source = fs.readFileSync(file, 'utf8')
  const original = "root: '.runtime/ai-painter/decode1-entry-weight-quality-same-call-v1-executions/'"
  assert.ok(source.includes(original))
  for (const replacement of [
    "root: '.runtime/ai-painter/unregistered-executions/'",
    "root: readFile('.runtime/ai-painter/decode1-entry-weight-quality-same-call-v1-executions/')",
  ]) assert.ok(auditAiConsoleSourceBoundary(file, source.replace(original, replacement))
    .failures.includes('legacy_runtime_source'))
  const indexFile = 'src/server/ai-console/training-history-evidence-index.mjs'
  const indexSource = fs.readFileSync(indexFile, 'utf8')
  assert.ok(auditAiConsoleSourceBoundary(indexFile, indexSource.replace("'cold/runs'", "'cold/other'"))
    .failures.includes('legacy_runtime_source'))
})

test('controlled research pins the exact declared roots and the evidence check only', () => {
  const file = 'src/server/ai-console/controlled-research.mjs'
  const source = fs.readFileSync(file,'utf8')
  const result = auditAiConsoleSourceBoundary(file,source)
  assert.deepEqual(result.failures, [])
  assert.deepEqual(result.permissions.map(p=>p.reason), [
    ...Array(14).fill('controlled_research_root'),'research_evidence_namespace_check',
  ])
  const root = "'.runtime/ai-painter/learning-capacity-experiments/hd-joint-164-v1'"
  const spatial = "'.runtime/ai-painter/learning-capacity-experiments/spatial-164-v1'"
  const independence = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-v1'"
  const successor = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-v3'"
  const repair = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-v4'"
  const full = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-v6'"
  const continued = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-v7'"
  const timing = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-timing-v1'"
  const paired = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-v9'"
  const readout = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-v8'"
  const natural = "'.runtime/ai-painter/learning-capacity-experiments/independence-164-v5'"
  for (const altered of [
    source.replace(timing, timing.replace('timing-v1','timing-v2')),
    source.replace(timing, paired),
    source.replace(paired, paired.replace('v9','v10')),
    source.replace(paired, paired.replace('v9','*')),
    source.replace(paired, readout),
    source.replace('export const pairedResearchRoot', 'export let pairedResearchRoot'),
    source+'\nfetch('+paired+')',
    source.replace(readout, readout.replace('v8','v9')),
    source.replace(readout, readout.replace('v8','*')),
    source.replace(readout, continued),
    source.replace('export const readoutResearchRoot', 'export let readoutResearchRoot'),
    source+'\nfetch('+readout+')',
    source.replace(continued, continued.replace('v7','v8')),
    source.replace(continued, continued.replace('v7','*')),
    source.replace(continued, full),
    source.replace('export const continueResearchRoot', 'export let continueResearchRoot'),
    source+'\nfetch('+continued+')',
    source.replace(full, full.replace('v6','v7')),
    source.replace(full, full.replace('v6','*')),
    source.replace(full, natural),
    source.replace('export const fullResearchRoot', 'export let fullResearchRoot'),
    source+'\nfetch('+full+')',
    source.replace(natural, natural.replace('v5','v6')),
    source.replace(natural, natural.replace('v5','*')),
    source.replace(natural, repair),
    source.replace('export const naturalResearchRoot', 'export let naturalResearchRoot'),
    source+'\nfetch('+natural+')',
    source.replace(repair, repair.replace('v4','v5')),
    source.replace(repair, repair.replace('v4','*')),
    source.replace(repair, successor),
    source.replace('export const repairResearchRoot', 'export let repairResearchRoot'),
    source+'\nfetch('+repair+')',
    source.replace(successor, successor.replace('v3','v4')),
    source.replace(successor, successor.replace('v3','*')),
    source.replace(successor, independence),
    source.replace('export const successorResearchRoot', 'export let successorResearchRoot'),
    source+'\nfetch('+successor+')',
    source.replace(independence, independence.replace('v1','v2')),
    source.replace(independence, spatial),
    source.replace(independence, 'readFileSync('+independence+')'),
    source.replace('export const independenceResearchRoot', 'export let independenceResearchRoot'),
    source+'\nfetch('+independence+')',
    source.replace(spatial, spatial.replace('v1','v2')),
    source.replace(spatial, root),
    source.replace(spatial, 'readFileSync('+spatial+')'),
    source.replace('export const spatialResearchRoot', 'export let spatialResearchRoot'),
    source+'\nfetch('+spatial+')',
    source.replace(root, root.replace('v1','v2')),
    source.replace(root, 'readFileSync('+root+')'),
    source.replace(root, root+" + '/other'"),
    source.replace('export const hdResearchRoot', 'export let hdResearchRoot'),
    source.replace('ref?.path?.startsWith','query.path.startsWith'),
    source+"\nref?.path?.startsWith('.runtime/ai-painter/')",
    source+'\nfetch('+root+')',
  ]) assert.ok(auditAiConsoleSourceBoundary(file,altered).failures.includes('legacy_runtime_source'))
  assert.ok(auditAiConsoleSourceBoundary('src/server/ai-console/other.mjs',source).failures.includes('legacy_runtime_source'))
})

test('syntax failures cannot silently pass the source boundary check', () => {
  assert.ok(auditAiConsoleSourceBoundary('src/server/ai-console/broken.mjs', 'const = ;')
    .failures.includes('source_parse_error'))
})

test('control facade preserves seven component identities and server rendering', () => {
  const require = createRequire(import.meta.url), cache = new Map()
  function loadControl(file) {
    file = path.resolve(file)
    if (cache.has(file)) return cache.get(file)
    const exports = {}
    cache.set(file, exports)
    const source = fs.readFileSync(file, 'utf8')
    const output = ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText
    new Function('require', 'exports', output)(id => {
      if (id === 'react' || id === 'react/jsx-runtime') return require(id)
      if (id === './ai-console-workspace.module.css') return { default: new Proxy({}, { get: (_, key) => String(key) }) }
      assert.match(id, /^\.\/ai-console-control-[a-z-]+$/u)
      return loadControl(path.join(path.dirname(file), id + '.tsx'))
    }, exports)
    return exports
  }
  const folder = 'src/app/ai-console/', facadePath = folder + 'ai-console-control-surface.tsx'
  const facade = loadControl(facadePath)
  const controls = {
    AiConsoleRegistryVerificationControl: 'registry', AiConsoleTaskRegistryControl: 'tasks',
    AiConsoleCapabilityLifecycleControl: 'capabilities', AiConsoleTrainingDesignControl: 'training',
    AiConsoleReviewAdjudicationControl: 'reviews', AiConsoleRuntimeReleaseControl: 'runtime', AiConsoleWorldControl: 'world',
  }
  assert.deepEqual(Object.keys(facade).sort(), Object.keys(controls).sort())
  for (const [name, module] of Object.entries(controls)) {
    const implementation = loadControl(folder + `ai-console-control-${module}.tsx`)
    assert.strictEqual(facade[name], implementation[name])
    for (const mode of module === 'runtime' ? ['activation', 'runtime'] : [undefined]) {
      const markup = renderToStaticMarkup(createElement(facade[name], mode ? { mode } : {}))
      assert.ok(markup.includes('<section'), `${name}: missing control surface`)
      assert.ok(markup.includes('disabled'), `${name}: uninitialized controls must remain disabled`)
    }
  }
  const source = readAiConsoleControlSource(facadePath)
  for (const marker of ['x-ai-console-csrf', 'verify_primary_registry', 'freeze_visual_updates', 'transactionRecordSha256']) {
    assert.ok(source.includes(marker), `source checks must inspect implementations: ${marker}`)
  }
})

test('history adapter facade keeps public identities and split modules form an acyclic graph', async () => {
  const folder = 'src/server/ai-console/'
  const facade = await import('../../src/server/ai-console/training-history-detail-adapters.mjs')
  const owners = {
    readCompletionTrainingObservation: 'completion-observation', readBoundIndependentTrainingReview: 'independent-review',
    legacyRunKind: 'legacy-detail', adaptManagedTrainingDetail: 'managed-detail',
    DRY_RECOVERY_CANDIDATE_SCHEMA: 'dry-lifecycle', readDryRecoveryCandidate: 'dry-lifecycle',
  }
  assert.deepEqual(Object.keys(facade).sort(), [...Object.keys(owners), 'adaptLegacyTrainingDetail'].sort())
  for (const [name, owner] of Object.entries(owners)) {
    const implementation = await import(`../../src/server/ai-console/training-history-${owner}.mjs`)
    assert.strictEqual(facade[name], implementation[name], name)
  }
  const modules = ['detail-adapters', 'completion-observation', 'independent-review', 'managed-detail',
    'legacy-detail', 'system-interruption', 'dry-lifecycle', 'stage0-lifecycle', 'spatial-affine']
    .map(name => `training-history-${name}.mjs`)
  const graph = new Map(modules.map(name => {
    const parsed = ts.createSourceFile(name, fs.readFileSync(folder + name, 'utf8'), ts.ScriptTarget.Latest, true)
    const edges = parsed.statements.filter(n => ts.isImportDeclaration(n) || ts.isExportDeclaration(n))
      .map(n => n.moduleSpecifier?.text?.replace(/^\.\//u, '')).filter(value => modules.includes(value))
    return [name, edges]
  }))
  const active = new Set(), complete = new Set()
  function visit(name) {
    assert.ok(!active.has(name), `history adapter import cycle at ${name}`)
    if (complete.has(name)) return
    active.add(name); graph.get(name).forEach(visit); active.delete(name); complete.add(name)
  }
  graph.forEach((_, name) => visit(name))
  assert.equal(complete.size, modules.length)
})


test('placement audit fingerprints retain the legacy string format and duplicate entries', () => {
  const { fingerprintMapPlacements } = load('src/world/map-state/map-placement-fingerprint.ts')
  assert.equal(fingerprintMapPlacements([]), '')
  const a = { id: 'a', layer: 'nature', x: -0, y: 2, alpha: 0.5, tags: ['z', 'a', 'a'] }
  const b = { id: 'b', layer: 'ground', x: -2, y: 0, alpha: 1, tags: ['树'] }
  assert.equal(fingerprintMapPlacements([b, a, a]), 'a:nature:0:2:0.5:a+a+z|a:nature:0:2:0.5:a+a+z|b:ground:-2:0:1:树')
})

test('placement fingerprint sorting does not mutate the state or tag arrays', () => {
  const { fingerprintMapPlacements } = load('src/world/map-state/map-placement-fingerprint.ts')
  const a = Object.freeze({ id: 'z', layer: 'nature', x: 0, y: 3, alpha: 1, tags: Object.freeze(['z', 'a']) })
  const b = Object.freeze({ id: 'a', layer: 'actor', x: 1, y: 4, alpha: 1, tags: Object.freeze([]) })
  const placements = Object.freeze([a, b])
  assert.equal(fingerprintMapPlacements(placements), fingerprintMapPlacements([b, a]))
  assert.strictEqual(placements[0], a)
  assert.deepEqual(a.tags, ['z', 'a'])
})


test('legacy source facts preserve category order, duplicate IDs and whitespace bytes', async () => {
  const {buildSourceFactIds}=await import('../lib/legacy-runtime-source-facts.mjs')
  const save={worldId:'world',homeMapState:{zones:[{id:'same'},{id:''},{id:'  '}],placements:[{id:'same'},{id:0}],constructionPlans:[{id:' plan '}],mapDiffs:[{id:'diff'}],worldConnectivity:{contractId:'contract',blueprintId:'blueprint',currentRegion:{regionId:'region',neighborRegionIds:['neighbor','neighbor'],edgePorts:['edge',null]},pathGraph:{pathGraphId:'path'},hydrologyGraph:{hydrologyGraphId:'water'},walkableGraph:{walkableGraphId:'walk'}}},recentEvents:[{id:'event'}]}
  const before=structuredClone(save)
  assert.deepEqual(buildSourceFactIds(save),['world','same','same',' plan ','diff','event','contract','blueprint','region','neighbor','neighbor','edge','path','water','walk'])
  assert.deepEqual(save,before)
})

test('legacy source facts keep absent-field defaults and invalid-entry failures', async () => {
  const {buildSourceFactIds}=await import('../lib/legacy-runtime-source-facts.mjs')
  assert.deepEqual(buildSourceFactIds({}),[])
  assert.deepEqual(buildSourceFactIds({worldId:'world',homeMapState:{zones:{id:'ignored'},placements:null,constructionPlans:7,mapDiffs:[]},recentEvents:'ignored'}),['world'])
  assert.throws(()=>buildSourceFactIds({homeMapState:{zones:[null]}}),TypeError)
  assert.throws(()=>buildSourceFactIds({homeMapState:{worldConnectivity:{currentRegion:{neighborRegionIds:7}}}}),TypeError)
})
