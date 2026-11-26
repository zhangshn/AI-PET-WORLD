import type { BranchPalace, ZiweiPlacementRuleId, ZiweiStarBrightnessLevel } from "@/ai/destiny-core/ziwei-core/contracts"

export type ZiweiPatternStatus = "hit" | "miss" | "pending"

export type ZiweiPatternStrength =
  | "core"
  | "enhanced"
  | "broken"
  | "review"
  | "none"

export type ZiweiPatternCategory =
  | "literary"
  | "assistant"
  | "mainCombo"
  | "wealthPower"
  | "malefic"
  | "misc"
  | "adverse"
  | "pending"

export interface ZiweiPatternDefinition {
  id: string
  label: string
  category: ZiweiPatternCategory
  conditionText: string
  starIds: readonly string[]
  match:
    | { type: "life-scope-all" }
    | {
        type: "life-scope-all-with-brightness"
        brightnessLevels: readonly ZiweiStarBrightnessLevel[]
      }
    | { type: "life-scope-at-least"; count: number }
    | { type: "same-palace-all" }
    | { type: "same-palace-all-in-branches"; branches: readonly BranchPalace[] }
    | {
        type: "life-branch-with-stars"
        branch: BranchPalace
        starIds: readonly string[]
      }
    | {
        type: "life-branch-with-scope-stars"
        branches: readonly BranchPalace[]
        lifeStarIds: readonly string[]
        scopeStarIds: readonly string[]
        blockedScopeStarIds?: readonly string[]
      }
    | {
        type: "life-stars-with-scope-at-least"
        branches?: readonly BranchPalace[]
        lifeStarIds: readonly string[]
        scopeStarIds: readonly string[]
        count: number
        lifeBrightnessLevels?: readonly ZiweiStarBrightnessLevel[]
        blockedScopeStarIds?: readonly string[]
      }
    | {
        type: "life-stars-with-adjacent-star-sets"
        lifeStarIds: readonly string[]
        adjacentStarSets: readonly {
          allOf?: readonly string[]
          anyOf?: readonly string[]
        }[]
      }
    | {
        type: "star-branches"
        placements: readonly {
          starId: string
          branches: readonly BranchPalace[]
        }[]
      }
    | { type: "life-adjacent-pair" }
    | { type: "pending" }
}

export interface ZiweiPatternMatchView {
  id: string
  label: string
  category: ZiweiPatternCategory
  categoryLabel: string
  status: ZiweiPatternStatus
  strength: ZiweiPatternStrength
  strengthLabel: string
  conditionText: string
  starLabels: string[]
  evidenceLines: string[]
  strengthReasonLines: string[]
  matchedPalaces: {
    branch: BranchPalace
    label: string
  }[]
  matchedPalaceLabels: string[]
  missingStarLabels: string[]
  sourceRuleIds: ZiweiPlacementRuleId[]
}

export interface ZiweiPatternSummary {
  totalCount: number
  hitCount: number
  enhancedCount: number
  brokenCount: number
  pendingCount: number
  categoryCount: number
}

