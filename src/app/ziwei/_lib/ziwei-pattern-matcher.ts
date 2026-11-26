import type { BranchPalace, ZiweiPalaceDetailView, ZiweiStarBrightnessLevel, ZiweiStarView } from "@/ai/destiny-core/ziwei-core/contracts"
import type { ZiweiPatternDefinition, ZiweiPatternMatchView, ZiweiPatternStrength, ZiweiPatternSummary } from "./ziwei-pattern-types"
import { ENHANCING_STAR_IDS, ZIWEI_PATTERN_CATEGORY_LABELS, ZIWEI_PATTERN_STRENGTH_LABELS, ZIWEI_PATTERN_DEFINITIONS } from "./ziwei-pattern-definitions"

export function buildZiweiPatternMatches(
  palaces: ZiweiPalaceDetailView[]
): ZiweiPatternMatchView[] {
  const context = buildPatternContext(palaces)

  return ZIWEI_PATTERN_DEFINITIONS.map((definition) => {
    return buildPatternMatch(definition, context)
  })
}

export function summarizeZiweiPatterns(
  matches: ZiweiPatternMatchView[]
): ZiweiPatternSummary {
  return {
    totalCount: matches.length,
    hitCount: matches.filter((match) => match.status === "hit").length,
    enhancedCount: matches.filter((match) => match.strength === "enhanced")
      .length,
    brokenCount: matches.filter((match) => match.strength === "broken").length,
    pendingCount: matches.filter((match) => match.status === "pending").length,
    categoryCount: new Set(matches.map((match) => match.category)).size
  }
}

interface PatternContext {
  lifeBranch?: BranchPalace
  lifeScopeBranches: Set<BranchPalace>
  adjacentBranches: BranchPalace[]
  starsById: Map<string, StarPosition[]>
}

interface StarPosition {
  palace: ZiweiPalaceDetailView
  star: ZiweiStarView
}

function buildPatternContext(
  palaces: ZiweiPalaceDetailView[]
): PatternContext {
  const lifePalace = palaces.find((palace) => palace.isLifePalace)
  const lifeScopeBranches = new Set<BranchPalace>(
    (lifePalace?.relations ?? [])
      .filter((relation) => relation.kind !== "adjacent")
      .map((relation) => relation.branch)
  )
  const adjacentBranches = (lifePalace?.relations ?? [])
    .filter((relation) => relation.kind === "adjacent")
    .map((relation) => relation.branch)
  const starsById = new Map<string, StarPosition[]>()

  palaces.forEach((palace) => {
    palace.starGroups.forEach((group) => {
      group.stars.forEach((star) => {
        starsById.set(star.starId, [
          ...(starsById.get(star.starId) ?? []),
          { palace, star }
        ])
      })
    })
  })

  return {
    lifeBranch: lifePalace?.branch,
    lifeScopeBranches,
    adjacentBranches,
    starsById
  }
}

function buildPatternMatch(
  definition: ZiweiPatternDefinition,
  context: PatternContext
): ZiweiPatternMatchView {
  if (definition.match.type === "pending") {
    return {
      id: definition.id,
      label: definition.label,
      category: definition.category,
      categoryLabel: ZIWEI_PATTERN_CATEGORY_LABELS[definition.category],
      status: "pending",
      strength: "review",
      strengthLabel: ZIWEI_PATTERN_STRENGTH_LABELS.review,
      conditionText: definition.conditionText,
      starLabels: [],
      evidenceLines: ["待补充正式判定条件"],
      strengthReasonLines: ["待人工复核格局条件"],
      matchedPalaces: [],
      matchedPalaceLabels: [],
      missingStarLabels: [],
      sourceRuleIds: []
    }
  }

  const positions = definition.starIds.flatMap((starId) => {
    return context.starsById.get(starId) ?? []
  })
  const sourceRuleIds = unique(
    positions.map((position) => position.star.placementRuleId)
  )
  const starLabels = definition.starIds.map((starId) => {
    return context.starsById.get(starId)?.[0]?.star.label ?? starId
  })
  const missingStarLabels = definition.starIds
    .filter((starId) => !context.starsById.has(starId))
    .map((starId) => starId)
  const result = evaluateDefinition(definition, context)

  return {
    id: definition.id,
    label: definition.label,
    category: definition.category,
    categoryLabel: ZIWEI_PATTERN_CATEGORY_LABELS[definition.category],
    status: result.hit ? "hit" : "miss",
    strength: result.strength,
    strengthLabel: ZIWEI_PATTERN_STRENGTH_LABELS[result.strength],
    conditionText: definition.conditionText,
    starLabels,
    evidenceLines: result.evidenceLines,
    strengthReasonLines: result.strengthReasonLines,
    matchedPalaces: result.matchedPalaces,
    matchedPalaceLabels: result.matchedPalaceLabels,
    missingStarLabels,
    sourceRuleIds
  }
}

function evaluateDefinition(
  definition: ZiweiPatternDefinition,
  context: PatternContext
): {
  hit: boolean
  strength: ZiweiPatternStrength
  evidenceLines: string[]
  strengthReasonLines: string[]
  matchedPalaces: {
    branch: BranchPalace
    label: string
  }[]
  matchedPalaceLabels: string[]
} {
  if (definition.match.type === "life-scope-all") {
    const matched = definition.starIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, context.lifeScopeBranches)
    })
    const matchedStarIds = new Set(matched.map((item) => item.star.starId))
    const hit = definition.starIds.every((starId) => matchedStarIds.has(starId))

    return buildEvaluatedResult({
      hit,
      matched,
      fallbackText: "未全部进入命宫三方四正"
    })
  }

  if (definition.match.type === "life-scope-all-with-brightness") {
    const brightnessLevels = definition.match.brightnessLevels
    const matched = definition.starIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, context.lifeScopeBranches)
    })
    const brightMatched = matched.filter((position) => {
      return isBrightnessInLevels(position, brightnessLevels)
    })
    const brightMatchedStarIds = new Set(
      brightMatched.map((item) => item.star.starId)
    )
    const hit = definition.starIds.every((starId) => {
      return brightMatchedStarIds.has(starId)
    })

    return buildEvaluatedResult({
      hit,
      matched: brightMatched,
      fallbackText: "未全部进入命宫三方四正，或亮度未达庙旺得利",
      strengthReasonLines: hit
        ? [`亮度达标：${formatBrightnessEvidence(brightMatched)}`]
        : undefined
    })
  }

  if (definition.match.type === "life-scope-at-least") {
    const matched = definition.starIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, context.lifeScopeBranches)
    })
    const matchedStarIds = new Set(matched.map((item) => item.star.starId))

    return buildEvaluatedResult({
      hit: matchedStarIds.size >= definition.match.count,
      matched,
      fallbackText: `命宫三方四正命中不足 ${definition.match.count} 项`
    })
  }

  if (definition.match.type === "same-palace-all") {
    const commonPalace = findCommonPalace(definition.starIds, context)
    const matched = commonPalace
      ? definition.starIds.flatMap((starId) => {
          return getPositionsInBranches(
            starId,
            context,
            new Set([commonPalace.branch])
          )
        })
      : []

    return buildEvaluatedResult({
      hit: Boolean(commonPalace),
      matched,
      fallbackText: "未同落一宫"
    })
  }

  if (definition.match.type === "same-palace-all-in-branches") {
    const commonPalace = findCommonPalace(definition.starIds, context)
    const allowedBranches = new Set(definition.match.branches)
    const matched =
      commonPalace && allowedBranches.has(commonPalace.branch)
        ? definition.starIds.flatMap((starId) => {
            return getPositionsInBranches(
              starId,
              context,
              new Set([commonPalace.branch])
            )
          })
        : []

    return buildEvaluatedResult({
      hit: Boolean(commonPalace && allowedBranches.has(commonPalace.branch)),
      matched,
      fallbackText: "未同落指定地支宫位"
    })
  }

  if (definition.match.type === "life-branch-with-stars") {
    const targetBranch = new Set([definition.match.branch])
    const matched = definition.match.starIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, targetBranch)
    })
    const matchedStarIds = new Set(matched.map((item) => item.star.starId))
    const hit =
      context.lifeBranch === definition.match.branch &&
      definition.match.starIds.every((starId) => matchedStarIds.has(starId))

    return buildEvaluatedResult({
      hit,
      matched,
      fallbackText: "命宫未在指定地支或指定星曜未守命"
    })
  }

  if (definition.match.type === "life-branch-with-scope-stars") {
    const lifeBranch = context.lifeBranch
    const lifeBranches = new Set(lifeBranch ? [lifeBranch] : [])
    const lifeMatched = definition.match.lifeStarIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, lifeBranches)
    })
    const scopeMatched = definition.match.scopeStarIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, context.lifeScopeBranches)
    })
    const matched = [...lifeMatched, ...scopeMatched]
    const lifeMatchedStarIds = new Set(
      lifeMatched.map((item) => item.star.starId)
    )
    const scopeMatchedStarIds = new Set(
      scopeMatched.map((item) => item.star.starId)
    )
    const blockedMatched = (definition.match.blockedScopeStarIds ?? []).flatMap(
      (starId) => {
        return getPositionsInBranches(starId, context, context.lifeScopeBranches)
      }
    )
    const coreHit =
      Boolean(lifeBranch && definition.match.branches.includes(lifeBranch)) &&
      definition.match.lifeStarIds.every((starId) => {
        return lifeMatchedStarIds.has(starId)
      }) &&
      definition.match.scopeStarIds.every((starId) => {
        return scopeMatchedStarIds.has(starId)
      })

    return buildEvaluatedResult({
      hit: coreHit && blockedMatched.length === 0,
      coreHit,
      matched: [...matched, ...blockedMatched],
      blockedMatched,
      fallbackText: "命宫地支、守命星、会照星或避煞忌条件未满足"
    })
  }

  if (definition.match.type === "life-stars-with-scope-at-least") {
    const lifeBranch = context.lifeBranch
    const lifeBranches = new Set(lifeBranch ? [lifeBranch] : [])
    const lifeMatched = definition.match.lifeStarIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, lifeBranches)
    })
    const scopeMatched = definition.match.scopeStarIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, context.lifeScopeBranches)
    })
    const lifeMatchedStarIds = new Set(
      lifeMatched.map((item) => item.star.starId)
    )
    const scopeMatchedStarIds = new Set(
      scopeMatched.map((item) => item.star.starId)
    )
    const lifeBrightnessLevels = definition.match.lifeBrightnessLevels
    const brightnessMatched = lifeBrightnessLevels
      ? lifeMatched.filter((position) => {
          return isBrightnessInLevels(position, lifeBrightnessLevels)
        })
      : lifeMatched
    const brightnessMatchedStarIds = new Set(
      brightnessMatched.map((item) => item.star.starId)
    )
    const blockedMatched = (definition.match.blockedScopeStarIds ?? []).flatMap(
      (starId) => {
        return getPositionsInBranches(starId, context, context.lifeScopeBranches)
      }
    )
    const branchMatched =
      !definition.match.branches ||
      Boolean(lifeBranch && definition.match.branches.includes(lifeBranch))
    const coreHit =
      branchMatched &&
      definition.match.lifeStarIds.every((starId) => {
        return lifeMatchedStarIds.has(starId)
      }) &&
      scopeMatchedStarIds.size >= definition.match.count
    const brightnessHit = definition.match.lifeStarIds.every((starId) => {
      return brightnessMatchedStarIds.has(starId)
    })

    return buildEvaluatedResult({
      hit: coreHit && brightnessHit && blockedMatched.length === 0,
      coreHit: coreHit && brightnessHit,
      matched: [...lifeMatched, ...scopeMatched, ...blockedMatched],
      blockedMatched,
      fallbackText: `命宫地支、守命星、会照数量、亮度或避煞忌条件未满足`,
      strengthReasonLines:
        coreHit && brightnessHit && lifeBrightnessLevels
          ? [`守命亮度达标：${formatBrightnessEvidence(brightnessMatched)}`]
          : undefined
    })
  }

  if (definition.match.type === "life-stars-with-adjacent-star-sets") {
    const lifeBranch = context.lifeBranch
    const lifeBranches = new Set(lifeBranch ? [lifeBranch] : [])
    const lifeMatched = definition.match.lifeStarIds.flatMap((starId) => {
      return getPositionsInBranches(starId, context, lifeBranches)
    })
    const lifeMatchedStarIds = new Set(
      lifeMatched.map((item) => item.star.starId)
    )
    const adjacentSetMatches = definition.match.adjacentStarSets.map((set) => {
      return getAdjacentStarSetPositions(set, context)
    })
    const adjacentMatched = adjacentSetMatches.flat()
    const adjacentMatchedBranches = new Set(
      adjacentMatched.map((item) => item.palace.branch)
    )
    const requiredAdjacentBranchCount = Math.min(
      definition.match.adjacentStarSets.length,
      context.adjacentBranches.length
    )
    const hit =
      definition.match.lifeStarIds.every((starId) => {
        return lifeMatchedStarIds.has(starId)
      }) &&
      adjacentSetMatches.every((matches) => matches.length > 0) &&
      adjacentMatchedBranches.size >= requiredAdjacentBranchCount

    return buildEvaluatedResult({
      hit,
      matched: [...lifeMatched, ...adjacentMatched],
      fallbackText: "命宫守星或左右夹星条件未满足"
    })
  }

  if (definition.match.type === "star-branches") {
    const matched = definition.match.placements.flatMap((placement) => {
      return getPositionsInBranches(
        placement.starId,
        context,
        new Set(placement.branches)
      )
    })
    const matchedStarIds = new Set(matched.map((item) => item.star.starId))
    const hit = definition.match.placements.every((placement) => {
      return matchedStarIds.has(placement.starId)
    })

    return buildEvaluatedResult({
      hit,
      matched,
      fallbackText: "星曜未落入指定地支"
    })
  }

  const matched = definition.starIds.flatMap((starId) => {
    return getPositionsInBranches(
      starId,
      context,
      new Set(context.adjacentBranches)
    )
  })
  const adjacentSet = new Set(matched.map((item) => item.palace.branch))
  const matchedStarIds = new Set(matched.map((item) => item.star.starId))
  const hit =
    definition.starIds.every((starId) => matchedStarIds.has(starId)) &&
    context.adjacentBranches.every((branch) => adjacentSet.has(branch))

  return buildEvaluatedResult({
    hit,
    matched,
    fallbackText: "未分居命宫左右邻宫"
  })
}

function getPositionsInBranches(
  starId: string,
  context: PatternContext,
  branches: Set<BranchPalace>
): StarPosition[] {
  return (context.starsById.get(starId) ?? []).filter((position) => {
    return branches.has(position.palace.branch)
  })
}

function isBrightnessInLevels(
  position: StarPosition,
  levels: readonly ZiweiStarBrightnessLevel[]
): boolean {
  return Boolean(
    position.star.brightness && levels.includes(position.star.brightness.level)
  )
}

function formatBrightnessEvidence(positions: StarPosition[]): string {
  if (positions.length === 0) {
    return "无达标亮度"
  }

  return positions
    .map((position) => {
      return `${position.star.label}${position.star.brightness?.label ?? "未定"}`
    })
    .join(" / ")
}

function getAdjacentStarSetPositions(
  set: {
    allOf?: readonly string[]
    anyOf?: readonly string[]
  },
  context: PatternContext
): StarPosition[] {
  const adjacentBranches = new Set(context.adjacentBranches)

  return context.adjacentBranches.flatMap((branch) => {
    const branchSet = new Set([branch])
    const requiredPositions = (set.allOf ?? []).flatMap((starId) => {
      return getPositionsInBranches(starId, context, branchSet)
    })
    const optionalPositions = (set.anyOf ?? []).flatMap((starId) => {
      return getPositionsInBranches(starId, context, branchSet)
    })
    const hasAllRequired = (set.allOf ?? []).every((starId) => {
      return getPositionsInBranches(starId, context, branchSet).length > 0
    })
    const hasAnyOptional =
      !set.anyOf || optionalPositions.some((position) => {
        return adjacentBranches.has(position.palace.branch)
      })

    if (!hasAllRequired || !hasAnyOptional) {
      return []
    }

    return [...requiredPositions, ...optionalPositions]
  })
}

function findCommonPalace(
  starIds: readonly string[],
  context: PatternContext
): ZiweiPalaceDetailView | undefined {
  const firstPositions = context.starsById.get(starIds[0] ?? "") ?? []

  return firstPositions.find((position) => {
    return starIds.every((starId) => {
      return (context.starsById.get(starId) ?? []).some((candidate) => {
        return candidate.palace.branch === position.palace.branch
      })
    })
  })?.palace
}

function buildEvaluatedResult(params: {
  hit: boolean
  matched: StarPosition[]
  fallbackText: string
  blockedMatched?: StarPosition[]
  coreHit?: boolean
  strengthReasonLines?: string[]
}): {
  hit: boolean
  strength: ZiweiPatternStrength
  evidenceLines: string[]
  strengthReasonLines: string[]
  matchedPalaces: {
    branch: BranchPalace
    label: string
  }[]
  matchedPalaceLabels: string[]
} {
  if (params.coreHit && params.blockedMatched && params.blockedMatched.length > 0) {
    const matchedPalaces = buildMatchedPalaces(params.matched)

    return {
      hit: false,
      strength: "broken",
      evidenceLines: formatEvidenceLines(params.matched),
      strengthReasonLines: [
        `三方四正见主要煞忌：${formatUniqueStarLabels(params.blockedMatched)}`
      ],
      matchedPalaces,
      matchedPalaceLabels: matchedPalaces.map((palace) => palace.label)
    }
  }

  if (!params.hit) {
    const matchedPalaces = buildMatchedPalaces(params.matched)

    return {
      hit: false,
      strength: "none",
      evidenceLines: [params.fallbackText],
      strengthReasonLines: params.strengthReasonLines ?? ["核心条件未满足"],
      matchedPalaces,
      matchedPalaceLabels: matchedPalaces.map((palace) => palace.label)
    }
  }

  const enhancementLines = buildEnhancementLines(params.matched)
  const matchedPalaces = buildMatchedPalaces(params.matched)

  return {
    hit: true,
    strength: enhancementLines.length > 0 ? "enhanced" : "core",
    evidenceLines: formatEvidenceLines(params.matched),
    strengthReasonLines:
      params.strengthReasonLines ??
      (enhancementLines.length > 0 ? enhancementLines : ["核心条件满足"]),
    matchedPalaces,
    matchedPalaceLabels: matchedPalaces.map((palace) => palace.label)
  }
}

function buildMatchedPalaces(
  positions: StarPosition[]
): {
  branch: BranchPalace
  label: string
}[] {
  const seen = new Set<BranchPalace>()

  return positions
    .filter((position) => {
      if (seen.has(position.palace.branch)) {
        return false
      }

      seen.add(position.palace.branch)
      return true
    })
    .map((position) => {
      return {
        branch: position.palace.branch,
        label: formatPalaceLabel(position)
      }
    })
}

function formatEvidenceLines(positions: StarPosition[]): string[] {
  if (positions.length === 0) {
    return ["核心条件满足"]
  }

  return positions.map((position) => {
    return `${position.star.label} 在 ${formatPalaceLabel(position)}`
  })
}

function buildEnhancementLines(positions: StarPosition[]): string[] {
  const enhancingStars = positions.filter((position) => {
    return ENHANCING_STAR_IDS.has(position.star.starId)
  })

  if (enhancingStars.length === 0) {
    return []
  }

  return [`加吉星曜：${formatUniqueStarLabels(enhancingStars)}`]
}

function formatUniqueStarLabels(positions: StarPosition[]): string {
  return unique(positions.map((position) => position.star.label)).join(" / ")
}

function formatPalaceLabel(position: StarPosition): string {
  return `${position.palace.branchLabel} · ${position.palace.sectorLabel}`
}

function unique<Value>(values: Value[]): Value[] {
  return Array.from(new Set(values))
}
