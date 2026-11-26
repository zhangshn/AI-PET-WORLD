/**
 * ======================================================
 * AI-PET-WORLD
 * Personality Core - Mapper
 * ======================================================
 *
 * 【文件定位】
 * 这是“人格生成层”。
 *
 * 它只负责：
 * 1. 接收 calculator.ts 输出的 BirthPattern
 * 2. 根据主星、support 星、借星，计算人格
 * 3. 计算：
 *    - CorePersonality（核心 5 维）
 *    - PersonalityTraits（行为层 traits）
 *    - summaries（摘要）
 *    - tags（标签）
 *    - debug（调试信息）
 *
 * ------------------------------------------------------
 * 【这个文件不负责什么】
 * 不负责：
 * - 阳历转农历
 * - 命宫/身宫公式
 * - 五行局
 * - 紫微/天府定位
 * - 14 主星安放
 *
 * 这些都应该在：
 *   - lunar.ts
 *   - ziwei-engine.ts
 *   - calculator.ts
 *
 * ------------------------------------------------------
 * 【当前人格计算原则】
 *
 * 1. 命宫主星 = 核心人格（权重最高）
 * 2. 三方四正 / support 星 = 支撑人格（中权重）
 * 3. 命宫为空时，借星参与，但权重更低
 * 4. 如果命宫为空，最终人格整体会有“虚化”衰减
 * 5. 双星组合会进一步拉开 traits 差异
 *
 * ------------------------------------------------------
 * 【当前权重】
 * - 命宫主星：1.0
 * - support 星：0.4
 * - 借星：0.65
 * - 空宫虚化：0.85
 *
 * ------------------------------------------------------
 * 【当前输出】
 * 输出：
 *   PersonalityProfile
 *
 * 这是 personality-gateway.ts 和测试页最终会使用的结构。
 * ======================================================
 */

import type {
  BirthPattern,
  CorePersonality,
  MatchedPairResult,
  PersonalityProfile,
  PersonalityTraits,
  StarId
} from "./ziwei-core-schema"

import {
  BORROWED_STAR_WEIGHT,
  DEFAULT_TRAIT_VALUE,
  EMPTY_PRIMARY_ATTENUATION,
  MAX_TRAIT_VALUE,
  MIN_TRAIT_VALUE,
  PRIMARY_STAR_WEIGHT,
  SUPPORT_STAR_WEIGHT
} from "./ziwei-core-constants"
import { STAR_LABELS, STAR_PROFILES, PAIR_PROFILES } from "./mapper-profiles"
export { getInnateTemperamentLabelFromProfile, buildPublicSummaries, buildPublicPersonalityView } from "./mapper-public-compat"
export type { PublicPersonalityView } from "./mapper-public-compat"


/**
 * ======================================================
 * 创建默认核心人格
 * ======================================================
 */
function createBaseCorePersonality(): CorePersonality {
  return {
    activity: 0.5,
    curiosity: 0.5,
    dependency: 0.5,
    confidence: 0.5,
    sensitivity: 0.5
  }
}

/**
 * ======================================================
 * 创建默认 traits
 * ======================================================
 */
function createBaseTraits(): PersonalityTraits {
  return {
    activity: DEFAULT_TRAIT_VALUE,
    restPreference: DEFAULT_TRAIT_VALUE,
    appetite: DEFAULT_TRAIT_VALUE,
    discipline: DEFAULT_TRAIT_VALUE,
    curiosity: DEFAULT_TRAIT_VALUE,
    emotionalSensitivity: DEFAULT_TRAIT_VALUE,
    stability: DEFAULT_TRAIT_VALUE,
    caregiving: DEFAULT_TRAIT_VALUE,
    buildingPreference: DEFAULT_TRAIT_VALUE
  }
}

/**
 * ======================================================
 * 生成 pair key
 * ======================================================
 */
function makePairKey(a: StarId, b: StarId): string {
  return [a, b].sort().join("+")
}

/**
 * ======================================================
 * 限制 core 数值到 0~1
 * ======================================================
 */
function clampCore(value: number): number {
  if (value < 0) return 0
  if (value > 1) return 1
  return Number(value.toFixed(4))
}

/**
 * ======================================================
 * 限制 trait 数值到 MIN~MAX
 * ======================================================
 */
function clampTrait(value: number): number {
  if (value < MIN_TRAIT_VALUE) return MIN_TRAIT_VALUE
  if (value > MAX_TRAIT_VALUE) return MAX_TRAIT_VALUE
  return Math.round(value)
}

/**
 * ======================================================
 * 应用 core 增量
 * ======================================================
 */
function applyCoreDelta(
  target: CorePersonality,
  delta: Partial<CorePersonality>,
  weight: number
): void {
  Object.entries(delta).forEach(([key, value]) => {
    if (typeof value !== "number") return
    const traitKey = key as keyof CorePersonality
    target[traitKey] = clampCore(target[traitKey] + value * weight)
  })
}

/**
 * ======================================================
 * 应用 traits 增量
 * ======================================================
 */
function applyTraitDelta(
  target: PersonalityTraits,
  delta: Partial<PersonalityTraits>,
  weight: number
): void {
  Object.entries(delta).forEach(([key, value]) => {
    if (typeof value !== "number") return
    const traitKey = key as keyof PersonalityTraits
    target[traitKey] = clampTrait(target[traitKey] + value * weight)
  })
}

/**
 * ======================================================
 * 为空宫做整体虚化
 * ======================================================
 */
function applyEmptyPrimaryAttenuation(
  core: CorePersonality,
  traits: PersonalityTraits
): void {
  ;(Object.keys(core) as Array<keyof CorePersonality>).forEach((key) => {
    const current = core[key]
    const base = 0.5
    core[key] = clampCore(base + (current - base) * EMPTY_PRIMARY_ATTENUATION)
  })

  ;(Object.keys(traits) as Array<keyof PersonalityTraits>).forEach((key) => {
    const current = traits[key]
    if (typeof current !== "number") return

    const base = DEFAULT_TRAIT_VALUE
    traits[key] = clampTrait(
      base + (current - base) * EMPTY_PRIMARY_ATTENUATION
    )
  })
}

/**
 * ======================================================
 * 检测一组星中的所有 pair
 * ======================================================
 */
function detectPairs(stars: StarId[]): MatchedPairResult[] {
  const deduped = Array.from(new Set(stars)).filter((star) => star !== "star_00")
  const pairs: MatchedPairResult[] = []

  for (let i = 0; i < deduped.length; i++) {
    for (let j = i + 1; j < deduped.length; j++) {
      const a = deduped[i]
      const b = deduped[j]
      const pairKey = makePairKey(a, b)
      const pairProfile = PAIR_PROFILES[pairKey]

      pairs.push({
        pairId: pairKey,
        starIds: [a, b],
        pairLabel:
          pairProfile?.pairLabel ||
          `${STAR_LABELS[a]} + ${STAR_LABELS[b]}`
      })
    }
  }

  return pairs
}

/**
 * ======================================================
 * 对命中的 pair 应用加成
 * ======================================================
 */
function applyPairs(
  pairs: MatchedPairResult[],
  core: CorePersonality,
  traits: PersonalityTraits,
  weight: number,
  tags: Set<string>,
  summaries: string[]
): void {
  pairs.forEach((pair) => {
    const profile = PAIR_PROFILES[pair.pairId]
    if (!profile) return

    if (profile.core) {
      applyCoreDelta(core, profile.core, weight)
    }

    if (profile.traits) {
      applyTraitDelta(traits, profile.traits, weight)
    }

    profile.tags?.forEach((tag) => tags.add(tag))
    profile.summaries?.forEach((summary) => summaries.push(summary))
  })
}

/**
 * ======================================================
 * 应用一组星的单星人格
 * ======================================================
 */
function applyStars(
  stars: StarId[],
  core: CorePersonality,
  traits: PersonalityTraits,
  weight: number,
  tags: Set<string>,
  summaries: string[]
): void {
  const deduped = Array.from(new Set(stars)).filter((star) => star !== "star_00")

  deduped.forEach((starId) => {
    const profile = STAR_PROFILES[starId]
    if (!profile) return

    applyCoreDelta(core, profile.core, weight)
    applyTraitDelta(traits, profile.traits, weight)

    profile.tags.forEach((tag) => tags.add(tag))
    profile.summaries.forEach((summary) => summaries.push(summary))
  })
}

/**
 * ======================================================
 * 根据 traits 追加摘要
 * ======================================================
 */
function appendTraitSummaries(
  traits: PersonalityTraits,
  summaries: string[]
): void {
  if (traits.caregiving >= 65) {
    summaries.push("照料倾向较强，容易站到照顾者位置。")
  }

  if (traits.emotionalSensitivity >= 65) {
    summaries.push("情绪感知较强，更容易受到关系氛围与环境变化影响。")
  }

  if (traits.discipline >= 65) {
    summaries.push("纪律感和执行顺序较强，更习惯按规则或结构推进事情。")
  }

  if (traits.discipline <= 35) {
    summaries.push("纪律性相对较弱，更容易受情绪、状态和新鲜感影响节奏。")
  }

  if (traits.stability <= 40) {
    summaries.push("状态波动相对明显，对变化和刺激的反应更强。")
  }

  if (traits.restPreference >= 60) {
    summaries.push("追求舒适与和气，更倾向在可安放、可休整的环境中恢复自己。")
  }

  if (traits.curiosity >= 60) {
    summaries.push("探索欲偏强，容易被新的信息、变化和可能性吸引。")
  }

  if (traits.activity >= 65) {
    summaries.push("主动性较强，更愿意自己发起、推动和尝试。")
  }

  if (traits.activity <= 35) {
    summaries.push("外放主动性相对较弱，更偏观察、等待或顺势而动。")
  }
}

/**
 * ======================================================
 * 去重摘要
 * ======================================================
 */
function dedupeSummaries(items: string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  items.forEach((item) => {
    const key = item.trim()
    if (!key || seen.has(key)) return
    seen.add(key)
    result.push(key)
  })

  return result
}

/**
 * ======================================================
 * 主函数：BirthPattern -> PersonalityProfile
 * ======================================================
 */
export function mapBirthPatternToPersonalityProfile(
  pattern: BirthPattern
): PersonalityProfile {
  const core = createBaseCorePersonality()
  const traits = createBaseTraits()

  const tags = new Set<string>()
  const summaries: string[] = []

  applyStars(
    pattern.primaryStars,
    core,
    traits,
    PRIMARY_STAR_WEIGHT,
    tags,
    summaries
  )

  const hitPairs = detectPairs(pattern.primaryStars)
  applyPairs(
    hitPairs,
    core,
    traits,
    PRIMARY_STAR_WEIGHT,
    tags,
    summaries
  )

  applyStars(
    pattern.supportStars,
    core,
    traits,
    SUPPORT_STAR_WEIGHT,
    tags,
    summaries
  )

  const supportPairs = detectPairs(pattern.supportStars)
  applyPairs(
    supportPairs,
    core,
    traits,
    SUPPORT_STAR_WEIGHT,
    tags,
    summaries
  )

  if (pattern.isEmptyPrimary && pattern.borrowedStars.length > 0) {
    applyStars(
      pattern.borrowedStars,
      core,
      traits,
      BORROWED_STAR_WEIGHT,
      tags,
      summaries
    )

    const borrowedPairs = detectPairs(pattern.borrowedStars)
    applyPairs(
      borrowedPairs,
      core,
      traits,
      BORROWED_STAR_WEIGHT,
      tags,
      summaries
    )

    summaries.push("命宫原生主星不足，当前人格更多通过对宫借星来表现。")
  }

  if (pattern.isEmptyPrimary) {
    applyEmptyPrimaryAttenuation(core, traits)
  }

  appendTraitSummaries(traits, summaries)

  const finalSummaries = dedupeSummaries(summaries)
  const finalTags = Array.from(tags)

  return {
    pattern,
    corePersonality: core,
    traits,
    summaries: finalSummaries,
    tags: finalTags,
    debug: {
      primarySector: pattern.primarySector,
      primaryStars: pattern.primaryStars,
      supportSectors: pattern.supportSectors,
      supportStars: pattern.supportStars,
      borrowedStars: pattern.borrowedStars,
      isEmptyPrimary: pattern.isEmptyPrimary,
      hitPairs,
      supportPairs
    }
  }
}

export default mapBirthPatternToPersonalityProfile
