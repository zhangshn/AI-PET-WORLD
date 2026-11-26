import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { ESLint } from 'eslint'
import { createZiweiCheckRequire } from '../lib/ziwei-check-module-loader.mjs'

const require = createZiweiCheckRequire(import.meta.url)
const base = '../../src/ai/destiny-core/ziwei-core/'
const lunar = require(base + 'lunar.ts')
const engine = require(base + 'ziwei-engine.ts')
const birth = require(base + 'birth/time-branch-resolver.ts')
const foundation = require(base + 'natal-foundation/life-body-palace.ts')
const patternEntry = require('../../src/app/ziwei/_lib/ziwei-pattern-catalog.ts')
const patternDefinitions = require('../../src/app/ziwei/_lib/ziwei-pattern-definitions.ts')
const patternMatcher = require('../../src/app/ziwei/_lib/ziwei-pattern-matcher.ts')

test('pattern checks use current contracts and never certify a missing historical stage report', () => {
  for (const name of ['check-pattern-overview-panel', 'check-pattern-expansion-consistency', 'check-second-stage-closure']) {
    const result = spawnSync(process.execPath, [`scripts/ziwei/${name}.mjs`], {
      cwd: process.cwd(), windowsHide: true, timeout: 90000, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024,
    })
    assert.equal(result.status, 0, result.stderr || result.error?.message)
    if (name === 'check-second-stage-closure') {
      assert(result.stdout.includes('historical completion is not certified'))
      assert(result.stdout.includes('[run-current-ziwei-closure-checks] ok'))
      assert(!result.stdout.includes('[check-second-stage-closure] ok'))
    } else {
      assert(result.stdout.includes(`[${name}] ok`))
    }
  }
})

test('pattern public entry preserves only its original exports and delegates to single owners', () => {
  assert.deepEqual(Object.keys(patternEntry).sort(), [
    'ZIWEI_PATTERN_CATEGORY_LABELS', 'ZIWEI_PATTERN_DEFINITIONS',
    'ZIWEI_PATTERN_STRENGTH_LABELS', 'buildZiweiPatternMatches', 'summarizeZiweiPatterns',
  ].sort())
  for (const key of ['ZIWEI_PATTERN_CATEGORY_LABELS', 'ZIWEI_PATTERN_DEFINITIONS', 'ZIWEI_PATTERN_STRENGTH_LABELS']) {
    assert.strictEqual(patternEntry[key], patternDefinitions[key])
  }
  for (const key of ['buildZiweiPatternMatches', 'summarizeZiweiPatterns']) {
    assert.strictEqual(patternEntry[key], patternMatcher[key])
  }
  assert.equal(patternEntry.ZIWEI_PATTERN_DEFINITIONS.length, 195)
  assert.equal(new Set(patternEntry.ZIWEI_PATTERN_DEFINITIONS.map(row => row.id)).size, 195)
})

test('pattern matching keeps missing evidence as misses and returns fresh unshared results', () => {
  const first = patternEntry.buildZiweiPatternMatches([])
  assert.equal(first.length, 195)
  assert(first.every(row => row.status === 'miss' || row.status === 'pending'))
  assert.equal(patternEntry.summarizeZiweiPatterns(first).hitCount, 0)
  first[0].evidenceLines.push('consumer-owned annotation')
  assert(!patternEntry.buildZiweiPatternMatches([])[0].evidenceLines.includes('consumer-owned annotation'))
})

test('pattern evidence distinguishes scope, same-palace and adjacent relationships without mutating input', () => {
  const star = (id) => ({ starId: 'ziwei.assistant.' + id, label: id, placementRuleId: 'assistant.chang-qu.time-branch' })
  const palace = (branch, stars, isLifePalace = false) => ({
    branch, branchLabel: branch, sectorLabel: branch, isLifePalace,
    relations: isLifePalace ? [{ kind: 'self', branch: 'zi' }, { kind: 'trine', branch: 'chen' }, { kind: 'adjacent', branch: 'hai' }, { kind: 'adjacent', branch: 'chou' }] : [],
    starGroups: [{ stars }],
  })
  const input = [palace('zi', [], true), palace('chen', [star('wenchang'), star('wenqu')])]
  const before = structuredClone(input)
  const lookup = values => Object.fromEntries(patternEntry.buildZiweiPatternMatches(values).map(row => [row.id, row]))
  const scoped = lookup(input)
  assert.equal(scoped['pattern.literary.wenchang-wenqu-arch-life'].status, 'hit')
  assert.equal(scoped['pattern.literary.chang-qu-same-palace'].status, 'hit')
  assert.equal(scoped['pattern.literary.chang-qu-adjacent-life'].status, 'miss')
  assert.equal(scoped['pattern.literary.chang-qu-bright-life'].status, 'miss')
  assert.deepEqual(scoped['pattern.literary.wenchang-wenqu-arch-life'].sourceRuleIds, ['assistant.chang-qu.time-branch'])
  assert.deepEqual(input, before)
  const adjacent = lookup([palace('zi', [], true), palace('hai', [star('wenchang')]), palace('chou', [star('wenqu')])])
  assert.equal(adjacent['pattern.literary.chang-qu-adjacent-life'].status, 'hit')
  assert.equal(adjacent['pattern.literary.chang-qu-same-palace'].status, 'miss')
  assert.equal(adjacent['pattern.literary.wenchang-wenqu-arch-life'].status, 'miss')
})

test('page label compatibility shares canonical objects and dynamic stem source text',()=>{
  const shared=require(base+'shared/chart-labels.ts'),page=require(base+'page-view/labels.ts')
  assert.deepEqual(Object.keys(page).sort(),Object.keys(shared).sort())
  for(const key of Object.keys(shared))assert.strictEqual(page[key],shared[key])
  for(const [source,label] of [['birthYearStem','本命年干'],['currentYearStem','流年年干'],['currentMonthStem','流月月干'],['currentDayStem','流日日干'],['currentTimeStem','流时时干'],['dynamicPalaceStem','动态宫干'],['unknown','动态宫干']]){
    assert.equal(shared.getDynamicStemSourceLabel(source),label)
  }
})

test('Ziwei interpretation and shared layers reject imports from page implementations',async()=>{
  const eslint=new ESLint()
  for(const [filePath,source] of [
    ['src/ai/destiny-core/ziwei-core/interpretation/boundary-fixture.ts','../page-view/labels'],
    ['src/ai/destiny-core/ziwei-core/interpretation/content-details/boundary-fixture.ts','../../page-view/labels'],
    ['src/ai/destiny-core/ziwei-core/shared/boundary-fixture.ts','@/ai/destiny-core/ziwei-core/page-view/labels'],
  ]){
    const [result]=await eslint.lintText(`import '${source}'`,{filePath})
    assert(result.messages.some(message=>message.ruleId==='no-restricted-imports'))
  }
})

test('legacy time conversion exports the canonical birth rule with unchanged hourly boundaries', () => {
  assert.equal(lunar.getTimeBranchFromHour, birth.getTimeBranchFromHour)
  const expected = ['zi', 'chou', 'chou', 'yin', 'yin', 'mao', 'mao', 'chen', 'chen', 'si', 'si', 'wu', 'wu', 'wei', 'wei', 'shen', 'shen', 'you', 'you', 'xu', 'xu', 'hai', 'hai', 'zi']
  assert.deepEqual(expected.map((_, hour) => lunar.getTimeBranchFromHour(hour)), expected)
})

test('legacy life/body calculation exports the canonical foundation rule', () => {
  assert.equal(engine.calculateLifeAndBodyPalace, foundation.calculateLifeAndBodyPalace)
  for (const [month, hour, life, body] of [[1, 1, 'yin', 'yin'], [1, 12, 'mao', 'chou'], [12, 1, 'chou', 'chou'], [12, 12, 'yin', 'zi'], [6, 7, 'chou', 'chou']]) {
    const result = engine.calculateLifeAndBodyPalace(month, hour)
    assert.equal(result.lifePalace, life)
    assert.equal(result.bodyPalace, body)
  }
})

test('dynamic branch compatibility is distinct from strict shared branch validation', () => {
  const legacy = require(base + 'dynamic/branch-utils.ts')
  const strict = require(base + 'shared/branch-utils.ts')
  assert.equal(legacy.moveBranch('unknown', 1), 'unknown')
  assert.throws(() => strict.moveBranch('unknown', 1), /Unknown branch palace/u)
  for (const branch of ['zi', 'chou', 'yin', 'mao', 'chen', 'si', 'wu', 'wei', 'shen', 'you', 'xu', 'hai']) {
    for (const step of [-13, -1, 0, 1, 12, 13]) assert.equal(legacy.moveBranch(branch, step), strict.moveBranch(branch, step))
  }
})


test('legacy dynamic calendar normalization delegates while retaining boundary behavior',()=>{
  const legacy=require('../../src/ai/destiny-core/ziwei-core/dynamic/dynamic-flow-engine.ts')
  const normal=require('../../src/ai/destiny-core/ziwei-core/dynamic-chart/dynamic-normalizers.ts')
  assert.strictEqual(legacy.getTimeBranchOffset,normal.getTimeBranchOffset)
  for(const [value,month,day] of [[NaN,1,1],[Infinity,1,1],[-Infinity,1,1],[-1,1,1],[0,1,1],[1,1,1],[1.9,1,1],[12,12,12],[12.9,12,12],[13,12,13],[30,12,30],[31,12,30]]){
    assert.equal(normal.normalizeLunarMonth(value),month)
    assert.equal(normal.normalizeLunarDay(value),day)
    const branches=['zi','chou','yin','mao','chen','si','wu','wei','shen','you','xu','hai']
    assert.equal(legacy.getLiuYuePalace({douJunPalace:'zi',currentLunarMonth:value}),branches[(month-1)%12])
    assert.equal(legacy.getLiuRiPalace({liuYuePalace:'zi',currentLunarDay:value}),branches[(day-1)%12])
  }
  for(const [offset,branch] of ['zi','chou','yin','mao','chen','si','wu','wei','shen','you','xu','hai'].entries())assert.equal(legacy.getTimeBranchOffset(branch),offset)
  for(const branch of ['unknown','',null,undefined])assert.equal(legacy.getTimeBranchOffset(branch),0)
})

test('calendar delegation retains legacy invalid-palace compatibility',()=>{
  const legacy=require('../../src/ai/destiny-core/ziwei-core/dynamic/dynamic-flow-engine.ts')
  for(const month of [NaN,0,1,12,99])assert.equal(legacy.getLiuYuePalace({douJunPalace:'unknown',currentLunarMonth:month}),'unknown')
  for(const day of [NaN,0,1,30,99])assert.equal(legacy.getLiuRiPalace({liuYuePalace:'unknown',currentLunarDay:day}),'unknown')
  assert.equal(legacy.getLiuShiPalace({liuRiPalace:'unknown',currentTimeBranch:'zi'}),'unknown')
})

const personalityMapper = require(base + 'mapper.ts')
const compatibilitySummary = require(base + 'mapper-public-compat.ts')
const currentPublicView = require(base + 'public-view.ts')
function personalityPattern(overrides = {}) {
  return {primarySector:'life', supportSectors:['career'], primaryStars:['star_01'], supportStars:[], borrowedStars:[], isEmptyPrimary:false, ...overrides}
}
test('personality mapping retains fixed primary, support, borrowed and empty numeric baselines', () => {
  const rows = [
    [{}, [0.58,0.5,0.32,0.78,0.5], [56,50,50,68,50,50,64,58,60]],
    [{primaryStars:[],supportStars:['star_01']}, [0.532,0.5,0.428,0.612,0.5], [52,50,50,57,50,50,56,53,54]],
    [{primaryStars:[],borrowedStars:['star_01'],isEmptyPrimary:true}, [0.5442,0.5,0.4006,0.6547,0.5], [53,50,50,60,50,50,58,54,56]],
    [{primaryStars:[],isEmptyPrimary:true}, [0.5,0.5,0.5,0.5,0.5], [50,50,50,50,50,50,50,50,50]]
  ]
  for (const [input,core,traits] of rows) {
    const actual = personalityMapper.mapBirthPatternToPersonalityProfile(personalityPattern(input))
    assert.deepEqual(Object.values(actual.corePersonality), core)
    assert.deepEqual(Object.values(actual.traits), traits)
  }
})
test('borrowed stars affect only empty primary; mapping keeps caller references without mutation', () => {
  const input = personalityPattern({supportStars:['star_02'],borrowedStars:['star_03']}), before = structuredClone(input)
  const actual = personalityMapper.mapBirthPatternToPersonalityProfile(input)
  const withoutBorrowing = personalityMapper.mapBirthPatternToPersonalityProfile({...input,borrowedStars:[]})
  for (const key of ['corePersonality','traits','tags','summaries']) assert.deepEqual(actual[key],withoutBorrowing[key])
  assert.deepEqual(input,before); assert.strictEqual(actual.pattern,input)
  assert.strictEqual(actual.debug.primaryStars,input.primaryStars);assert.strictEqual(actual.debug.supportStars,input.supportStars)
  assert.strictEqual(actual.debug.borrowedStars,input.borrowedStars);assert.strictEqual(actual.debug.supportSectors,input.supportSectors)
  actual.corePersonality.activity = -1;actual.traits.activity = -1;actual.tags.push('caller-only');actual.summaries.push('caller-only')
  const next = personalityMapper.mapBirthPatternToPersonalityProfile(input)
  assert.notEqual(next.corePersonality.activity,-1);assert.notEqual(next.traits.activity,-1)
  assert(!next.tags.includes('caller-only'));assert(!next.summaries.includes('caller-only'))
})
test('mapper preserves public/default identities while legacy and current views retain distinct contracts', () => {
  assert.strictEqual(personalityMapper.default,personalityMapper.mapBirthPatternToPersonalityProfile)
  assert.deepEqual(Object.keys(personalityMapper).sort(),['default','mapBirthPatternToPersonalityProfile','getInnateTemperamentLabelFromProfile','buildPublicSummaries','buildPublicPersonalityView'].sort())
  for (const name of ['getInnateTemperamentLabelFromProfile','buildPublicSummaries','buildPublicPersonalityView'])assert.strictEqual(personalityMapper[name],compatibilitySummary[name])
  const profile=personalityMapper.mapBirthPatternToPersonalityProfile(personalityPattern())
  assert.deepEqual(Object.keys(personalityMapper.buildPublicPersonalityView(profile)),['innateTemperamentLabel','publicSummaries'])
  assert.deepEqual(Object.keys(currentPublicView.buildPublicPersonalityView(profile)),['innateTemperament','currentPhase','visibleTraits','behaviorTendencies','summary'])
})
test('legacy public summaries hide private terminology, trim, deduplicate and bound output without altering input', () => {
  const input={summaries:['','  观察环境  ','观察环境','命宫主星','照顾同伴','探索欲','敏感','执行','和气']},before=structuredClone(input)
  assert.deepEqual(personalityMapper.buildPublicSummaries(input),['观察环境','照顾同伴','探索欲','敏感'])
  assert.deepEqual(personalityMapper.buildPublicSummaries(input,2),['观察环境','照顾同伴'])
  assert.deepEqual(personalityMapper.buildPublicSummaries(input,0),[])
  assert.deepEqual(input,before);assert.equal(personalityMapper.getInnateTemperamentLabelFromProfile(input),'守护型')
  assert.deepEqual(personalityMapper.buildPublicPersonalityView({}),{innateTemperamentLabel:'平衡型',publicSummaries:[]})
})
