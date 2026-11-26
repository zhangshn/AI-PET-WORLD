import {
  calculateDaYunPalace,
  calculateXiaoXianPalace
} from "../shared/dynamic-palace-calculations"

import type {
  BranchPalace,
  TimeBranch,
  ZiweiCycleDirection,
  ZiweiGender
} from "../contracts"
import { getYearBranch } from "../birth"
import { moveBranch } from "../shared"

import {
  getTimeBranchOffset,
  normalizeLunarDay,
  normalizeLunarMonth
} from "./dynamic-normalizers"

export function getDynamicStartAge(elementBase: number): number {
  return elementBase
}

export function getDaYunPalace(params: {
  lifePalace: BranchPalace
  direction: ZiweiCycleDirection
  startAge: number
  currentAge: number
}): BranchPalace {
  return calculateDaYunPalace(params, moveBranch)
}

export function getLiuNianPalace(currentYear: number): BranchPalace {
  return getYearBranch(currentYear)
}

export function getLiuYuePalace(params: {
  douJunPalace: BranchPalace
  currentLunarMonth: number
}): BranchPalace {
  const month = normalizeLunarMonth(params.currentLunarMonth)
  return moveBranch(params.douJunPalace, month - 1)
}

export function getDouJunPalace(params: {
  liuNianPalace: BranchPalace
  birthLunarMonth: number
  birthTimeBranch: TimeBranch
}): BranchPalace {
  const birthMonth = normalizeLunarMonth(params.birthLunarMonth)
  const monthBasePalace = moveBranch(params.liuNianPalace, -(birthMonth - 1))
  const birthTimeOffset = getTimeBranchOffset(params.birthTimeBranch)

  return moveBranch(monthBasePalace, birthTimeOffset)
}

export function getLiuRiPalace(params: {
  liuYuePalace: BranchPalace
  currentLunarDay: number
}): BranchPalace {
  const day = normalizeLunarDay(params.currentLunarDay)
  return moveBranch(params.liuYuePalace, day - 1)
}

export function getLiuShiPalace(params: {
  liuRiPalace: BranchPalace
  currentTimeBranch: TimeBranch
}): BranchPalace {
  const offset = getTimeBranchOffset(params.currentTimeBranch)
  return moveBranch(params.liuRiPalace, offset)
}

export { getXiaoXianDirection, getXiaoXianStartPalace } from "../shared/dynamic-palace-calculations"

export function getXiaoXianPalace(params: {
  birthYearBranch: BranchPalace
  gender: ZiweiGender
  currentAge: number
}): BranchPalace {
  return calculateXiaoXianPalace(params, moveBranch)
}
