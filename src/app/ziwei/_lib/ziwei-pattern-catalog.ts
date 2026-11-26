// Stable public entry for the project.pattern-catalog hard-rule source.
// Definitions and matching have separate owners; consumers keep this import.
export type {
  ZiweiPatternStatus,
  ZiweiPatternStrength,
  ZiweiPatternCategory,
  ZiweiPatternDefinition,
  ZiweiPatternMatchView,
  ZiweiPatternSummary
} from "./ziwei-pattern-types"

export {
  ZIWEI_PATTERN_CATEGORY_LABELS,
  ZIWEI_PATTERN_STRENGTH_LABELS,
  ZIWEI_PATTERN_DEFINITIONS
} from "./ziwei-pattern-definitions"

export {
  buildZiweiPatternMatches,
  summarizeZiweiPatterns
} from "./ziwei-pattern-matcher"
