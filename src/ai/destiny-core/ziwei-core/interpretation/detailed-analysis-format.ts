import type { ZiweiStarCategory } from "../contracts"

export const DETAILED_ANALYSIS_CATEGORIES = [
  "main",
  "assistant",
  "malefic",
  "transformation",
  "misc"
] as const satisfies readonly ZiweiStarCategory[]

export function formatLabels(labels: string[]): string {
  return labels.length > 0 ? labels.join("、") : "无"
}
