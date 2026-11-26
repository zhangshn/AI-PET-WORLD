import type { BranchPalace, SectorName, ZiweiCycleDirection, ZiweiGender } from "../contracts"

// The legacy engine preserves unknown branches. The chart engine rejects them.
type MoveBranch = (branch: BranchPalace, offset: number) => BranchPalace

export function mapDynamicPalaces(
  lifePalace: BranchPalace,
  sectorOrder: readonly SectorName[],
  move: MoveBranch
) {
  const dynamicBranchToSectorMap = {} as Record<BranchPalace, SectorName>
  const dynamicSectorToBranchMap = {} as Record<SectorName, BranchPalace>
  sectorOrder.forEach((sector, index) => {
    const branch = move(lifePalace, -index)
    dynamicBranchToSectorMap[branch] = sector
    dynamicSectorToBranchMap[sector] = branch
  })
  return { dynamicBranchToSectorMap, dynamicSectorToBranchMap }
}

export function calculateDaYunPalace(
  params: { lifePalace: BranchPalace; direction: ZiweiCycleDirection; startAge: number; currentAge: number },
  move: MoveBranch
): BranchPalace {
  if (params.currentAge < params.startAge) return params.lifePalace
  const decades = Math.floor((params.currentAge - params.startAge) / 10)
  return move(params.lifePalace, params.direction === "forward" ? decades : -decades)
}

const xiaoXianStartByBirthYearBranch: Record<BranchPalace, BranchPalace> = {
  zi: "xu", chou: "wei", yin: "chen", mao: "chou",
  chen: "xu", si: "wei", wu: "chen", wei: "chou",
  shen: "xu", you: "wei", xu: "chen", hai: "chou"
}

export function getXiaoXianStartPalace(birthYearBranch: BranchPalace): BranchPalace {
  return xiaoXianStartByBirthYearBranch[birthYearBranch]
}

export function getXiaoXianDirection(gender: ZiweiGender): ZiweiCycleDirection {
  return gender === "male" ? "forward" : "backward"
}

export function calculateXiaoXianPalace(
  params: { birthYearBranch: BranchPalace; gender: ZiweiGender; currentAge: number },
  move: MoveBranch
): BranchPalace {
  const start = getXiaoXianStartPalace(params.birthYearBranch)
  const direction = getXiaoXianDirection(params.gender)
  const ageSteps = Math.max(1, params.currentAge) - 1
  return move(start, direction === "forward" ? ageSteps : -ageSteps)
}
