// Shared record formatting and source-reference helpers; no catalog state or IO.
import type {
  ZiweiStarCategory
} from "../../contracts"

import type {
  ZiweiContentSourceReference
} from "./content-detail-types"

import type {
  ZiweiKnowledgeFacet
} from "./content-knowledge-types"

export function facet(
  facetId: string,
  label: string,
  items: string[],
  keywords: string[]
): ZiweiKnowledgeFacet {
  return {
    facetId,
    label,
    summary: items.join("；"),
    keywords: unique(keywords)
  }
}

export function sourceReferenceTags(
  sourceReferences: ZiweiContentSourceReference[]
): string[] {
  return sourceReferences.map((source) => `sourceReference:${source.sourceId}`)
}

export function sourceReferenceIds(
  sourceReferences: ZiweiContentSourceReference[]
): string[] {
  return sourceReferences.map((source) => source.sourceId)
}

export function sourceReferenceFacet(
  sourceReferences: ZiweiContentSourceReference[]
): ZiweiKnowledgeFacet {
  return facet(
    "sourceReferences",
    "理论来源",
    sourceReferences.map((source) => `${source.sourceId}: ${source.usage}`),
    ["sourceReferences", "理论来源"]
  )
}

export function sourceForStarCategory(category: ZiweiStarCategory): string {
  if (category === "transformation") {
    return "ziwei-dynamic-flow-rules"
  }

  if (category === "yearly" || category === "monthly" || category === "dailyHourly") {
    return "ziwei-dynamic-flow-rules"
  }

  if (category === "lifecycle") {
    return "derived-analysis-index"
  }

  return "derived-analysis-index"
}

export function unique(items: string[]): string[] {
  return Array.from(new Set(items.filter(Boolean)))
}

export function elementLabel(element: "wood" | "fire" | "earth" | "metal" | "water"): string {
  const labels: Record<typeof element, string> = {
    wood: "木",
    fire: "火",
    earth: "土",
    metal: "金",
    water: "水"
  }

  return labels[element]
}
