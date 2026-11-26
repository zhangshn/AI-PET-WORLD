// Compatibility exports for mapper.ts callers using the original two-field
// summary view. The current public-view.ts owns a different presentation schema.


/**
 * ======================================================
 * 对外公开人格结果
 * ======================================================
 *
 * 这是给正式页面、展示层、外部结果层使用的结构。
 *
 * 注意：
 * 这里只保留“可公开展示”的字段，
 * 不直接暴露紫微术语。
 * ======================================================
 */
export type PublicPersonalityView = {
  /**
   * 先天气质标签
   */
  innateTemperamentLabel: string

  /**
   * 对外公开摘要
   */
  publicSummaries: string[]
}

/**
 * ======================================================
 * 禁止直接对外展示的关键词
 * ======================================================
 */
const PRIVATE_TERMS_REGEX =
  /命宫|身宫|主星|辅星|三方四正|借星|紫微|天机|天梁|天同|太阴|太阳|巨门|贪狼|破军|武曲|廉贞|天府|天相|七杀/

/**
 * ======================================================
 * 从人格摘要中提取“先天气质”
 * ======================================================
 */
export function getInnateTemperamentLabelFromProfile(
  profile: { summaries?: string[] }
): string {
  const text = (profile.summaries ?? []).join(" ")

  if (
    text.includes("保护欲") ||
    text.includes("责任感") ||
    text.includes("照顾")
  ) {
    return "守护型"
  }

  if (
    text.includes("探索欲") ||
    text.includes("变化") ||
    text.includes("联想")
  ) {
    return "探索型"
  }

  if (
    text.includes("细腻") ||
    text.includes("敏感") ||
    text.includes("情绪感知")
  ) {
    return "感知型"
  }

  if (
    text.includes("掌控") ||
    text.includes("主导") ||
    text.includes("执行")
  ) {
    return "主导型"
  }

  if (
    text.includes("舒适") ||
    text.includes("和气") ||
    text.includes("柔软")
  ) {
    return "温和型"
  }

  return "平衡型"
}

/**
 * ======================================================
 * 构建公开摘要
 * ======================================================
 */
export function buildPublicSummaries(
  profile: { summaries?: string[] },
  maxItems: number = 4
): string[] {
  const raw = profile.summaries ?? []

  const filtered = raw.filter((item) => {
    if (!item) return false
    if (PRIVATE_TERMS_REGEX.test(item)) return false
    return true
  })

  const deduped = Array.from(
    new Set(filtered.map((item) => item.trim()))
  ).filter(Boolean)

  return deduped.slice(0, maxItems)
}

/**
 * ======================================================
 * 构建公开人格展示结果
 * ======================================================
 */
export function buildPublicPersonalityView(
  profile: { summaries?: string[] }
): PublicPersonalityView {
  return {
    innateTemperamentLabel: getInnateTemperamentLabelFromProfile(profile),
    publicSummaries: buildPublicSummaries(profile)
  }
}
