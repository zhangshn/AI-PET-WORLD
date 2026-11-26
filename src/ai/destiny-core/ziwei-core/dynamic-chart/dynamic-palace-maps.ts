import {
  mapDynamicPalaces
} from "../shared/dynamic-palace-calculations"

import type { BranchPalace, SectorName } from "../contracts"
import { moveBranch, SECTOR_ORDER } from "../shared"

export function buildDynamicPalaceMaps(
  dynamicLifePalace: BranchPalace
): {
  dynamicBranchToSectorMap: Record<BranchPalace, SectorName>
  dynamicSectorToBranchMap: Record<SectorName, BranchPalace>
} {
  return mapDynamicPalaces(dynamicLifePalace, SECTOR_ORDER, moveBranch)
}
