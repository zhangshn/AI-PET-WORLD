import type { ZiweiStarId } from "../../contracts"

import type {
  ZiweiContentDictionarySection,
  ZiweiStarContentDetail,
  ZiweiStarPairCombinationCategory,
  ZiweiStarPairCombinationContentDetail,
  ZiweiStarPairCombinationGroup
} from "./content-detail-types"
import { getAllAssistantStarContentDetails } from "./assistant-star-meaning-catalog"
import { getAllMainStarContentDetails } from "./main-star-meaning-catalog"
import { getAllMaleficStarContentDetails } from "./malefic-star-meaning-catalog"
import { getAllMiscStarContentDetails } from "./misc-star-meaning-catalog"
import { buildStarPairCombinationSourceReferences } from "./content-source-reference-map"
import type { SpecificStarPairCombinationProfile } from "./star-pair-combination-profiles"
import { buildSpecificStarPairKey, SPECIFIC_STAR_PAIR_COMBINATION_PROFILES, SPECIFIC_STAR_PAIR_COMBINATION_STAR_ID_PAIRS } from "./star-pair-combination-profiles"

interface StarPairSourceDetail extends ZiweiStarContentDetail {
  category: ZiweiStarPairCombinationCategory
}

interface StarPairGroupProfile {
  label: string
  role: string
  supportiveTheme: string
  pressureTheme: string
  primaryRule: (starA: string, starB: string) => string
  supportiveSignal: (starA: string, starB: string) => string
  pressureSignal: (starA: string, starB: string) => string
}

export function getAllStarPairCombinationContentDetails(): ZiweiStarPairCombinationContentDetail[] {
  return getAllFixedStarPairSourceDetails().flatMap((starA, starAIndex, stars) => {
    return stars.slice(starAIndex + 1).map((starB) => {
      const detail = getStarPairCombinationContentDetail(starA.starId, starB.starId)

      if (!detail) {
        throw new Error(`Missing star pair combination: ${starA.starId} ${starB.starId}`)
      }

      return detail
    })
  })
}

export function getStarPairCombinationContentDetail(
  starAId: ZiweiStarId,
  starBId: ZiweiStarId
): ZiweiStarPairCombinationContentDetail | null {
  const details = getStarPairCombinationDetailMap()

  return (
    details[buildStarPairCombinationId(starAId, starBId)] ??
    details[buildStarPairCombinationId(starBId, starAId)] ??
    null
  )
}

export function getSpecificStarPairCombinationContentDetailsForStar(
  starId: ZiweiStarId
): ZiweiStarPairCombinationContentDetail[] {
  return SPECIFIC_STAR_PAIR_COMBINATION_STAR_ID_PAIRS.flatMap(
    ([starAId, starBId]) => {
      if (starAId !== starId && starBId !== starId) {
        return []
      }

      const detail = getStarPairCombinationContentDetail(starAId, starBId)

      return detail ? [detail] : []
    }
  )
}

export function getAllFixedStarPairSourceDetails(): StarPairSourceDetail[] {
  return [
    ...getAllMainStarContentDetails().map((detail) => withCategory(detail, "main")),
    ...getAllAssistantStarContentDetails().map((detail) => withCategory(detail, "assistant")),
    ...getAllMaleficStarContentDetails().map((detail) => withCategory(detail, "malefic")),
    ...getAllMiscStarContentDetails().map((detail) => withCategory(detail, "misc"))
  ]
}

function buildStarPairCombinationContentDetail(
  starA: StarPairSourceDetail,
  starB: StarPairSourceDetail
): ZiweiStarPairCombinationContentDetail {
  const group = getStarPairCombinationGroup(starA.category, starB.category)
  const profile = getStarPairGroupProfile(group)
  const combinationId = buildStarPairCombinationId(starA.starId, starB.starId)
  const sourceReferences = buildStarPairCombinationSourceReferences()
  const specificProfile = getSpecificStarPairCombinationProfile(
    starA.starId,
    starB.starId
  )
  const coreReading = specificProfile
    ? `${specificProfile.coreReading} 读该专条时仍要回到落宫主题、同宫对宫、三方四正、夹宫会照、四化来源、庙旺落陷和动态盘层；专条只说明组合倾向，不等于当前盘已经形成完整结论。`
    : `${starA.label}与${starB.label}组合时，先保留两颗星各自的本体：` +
      `${starA.label}重${starA.coreThemes.join("、")}，${starB.label}重${starB.coreThemes.join("、")}。` +
      `再看它们是同宫、对宫、三方四正、夹宫还是动态叠盘关系，不能脱离宫位、四化、庙旺和盘层直接下结论。` +
      `若组合进入当前盘解释，必须说明命中宫位、来源盘层、关系类型、支援或压力来源，以及是否有相同主题在三方四正重复出现。`
  const interactionMode = specificProfile
    ? `${specificProfile.interactionMode} 解释时必须进一步区分同宫、对宫、三方四正、夹宫会照和动态叠盘：同宫看共同主题，对宫看内外牵引，三方四正看结构支援，动态盘看时间触发。`
    : buildInteractionMode(starA, starB, profile)
  const readingOrder = [
    `先定关系范围：同宫权重最高，对宫看对象和外部反馈，三方四正看会照与格局，夹宫看左右夹持。`,
    `再定主次：${profile.primaryRule(starA.label, starB.label)}。`,
    `再看宫位主题：组合落入命、财、官、迁、夫、福等宫时，必须转译到该宫的人事问题。`,
    `再看四化、庙旺和煞忌：四化决定触发方向，庙旺决定承接层次，煞忌决定代价和修复入口。`,
    `再看同宫、对宫、三方四正是否同时出现相同主题；同一主题重复出现时提高权重，相互矛盾时进入复核。`,
    `最后才进入当前盘解释：只引用当前盘实际命中的星曜、宫位、盘层和关系，不把总字典说明当成已经发生的结论。`
  ]
  const supportiveSignals = [
    `${starA.label}的优势是${starA.strengths.join("、")}；${starB.label}的优势是${starB.strengths.join("、")}。两者能互相承接时，组合更容易形成${profile.supportiveTheme}。`,
    ...starA.favorableSignals.slice(0, 2).map((signal) => `${starA.label}侧助力：${signal}。`),
    ...starB.favorableSignals.slice(0, 2).map((signal) => `${starB.label}侧助力：${signal}。`),
    profile.supportiveSignal(starA.label, starB.label),
    ...(specificProfile?.supportiveSignals ?? [])
  ]
  const pressureSignals = [
    `${starA.label}的风险是${starA.risks.join("、")}；${starB.label}的风险是${starB.risks.join("、")}。两者互相牵制时，要先识别${profile.pressureTheme}。`,
    ...starA.unfavorableSignals.slice(0, 2).map((signal) => `${starA.label}侧压力：${signal}。`),
    ...starB.unfavorableSignals.slice(0, 2).map((signal) => `${starB.label}侧压力：${signal}。`),
    profile.pressureSignal(starA.label, starB.label),
    ...(specificProfile?.pressureSignals ?? [])
  ]
  const palaceRelationUsage = [
    `同宫时把${starA.label}和${starB.label}作为同一宫主题里的共同语气，先看谁承担主轴、谁提供助力或压力。`,
    `对宫时把${starA.label}和${starB.label}分成内外、主客、自我与对象之间的牵引，不把对宫照会误写成同宫。`,
    `三方四正时把组合当成结构证据，可参与成格、加吉、加煞和破格复核。`,
    `夹宫时重点看左右两宫是否对目标宫形成保护、拉扯、挤压或补强。`,
    `会照时要标明来源宫位和被会照宫位，只能说明主题被牵动，不能自动等同于同宫并坐。`,
    `邻宫时只作背景和过渡，不应直接替代本宫星曜；若邻宫同时为夹宫结构，才提高解释权重。`,
    `空宫借对宫时，要先确认本宫无主星，再把对宫${starA.label}${starB.label}作为借入资料，并保留借宫权重较低的标记。`,
    `若组合参与格局、破格或主题链，必须同时保留原始关系类型，避免把格局名反向套回所有宫位。`,
    ...(specificProfile?.palaceRelationUsage ?? [])
  ]
  const dynamicUsage = [
    `本命盘见${starA.label}${starB.label}组合，读长期结构和命盘底盘。`,
    `大限见该组合，读十年阶段的主题转向和承接压力。`,
    `流年见该组合，读年度触发；流月、流日、流时只作短周期气候和复核提醒。`,
    `动态叠盘时必须标明来源盘层，不把流年、流月、流日、流时的组合写成本命固定结构。`,
    `大限与流年同见时，大限为阶段背景，流年为年度触发；年度解释不能删除大限背景。`,
    `流月、流日、流时若命中同一组合，只能说明该周期内主题被再次点亮，必须回看本命和大限是否有承接。`,
    `动态组合若只出现在短周期，不宜写成长期性格或终身格局，只能作为时间窗口、事件气候和复核线索。`,
    ...(specificProfile?.dynamicUsage ?? [])
  ]
  const evidenceFields = [
    "starAId",
    "starBId",
    "starACategory",
    "starBCategory",
    "relationType",
    "sectorName",
    "oppositeSectorName",
    "trineSquareSectorNames",
    "brightnessA",
    "brightnessB",
    "transformationStarIds",
    "transformationSourceStem",
    "transformationLayer",
    "samePalaceStarIds",
    "oppositePalaceStarIds",
    "leftRightNeighborSectorNames",
    "palaceThemeId",
    "patternHitIds",
    "maleficPressureIds",
    "assistantSupportIds",
    "flowType",
    "flowLayerInheritance",
    "sourceRuleIds"
  ]
  const cautions = [
    `不要把“${starA.label}${starB.label}组合”写成固定断语；必须看落宫、关系范围、四化、庙旺、煞忌和盘层。`,
    `不要把三方会照、对宫冲照、左右夹宫都当成同宫；关系不同，权重不同。`,
    `不要把${profile.label}直接改写成现实结论；资料层只提供可复核的解释入口。`,
    `不要把短周期流月、流日、流时的组合反推为本命长期结构。`,
    `不要把杂曜组合升格为主星组合；杂曜只能补气氛、触发和细节，必须回到主星与宫位主题。`,
    `不要给没有庙旺落陷资料的星曜硬套庙旺；亮度只在资料表存在时使用。`,
    `不要把四化写成星曜自身庙旺；四化必须说明来源天干、目标星、盘层和触发方向。`,
    ...(specificProfile?.cautions ?? []),
    ...starA.readingNotes.slice(0, 1),
    ...starB.readingNotes.slice(0, 1)
  ]

  return {
    combinationId,
    sourceReferences,
    group,
    starAId: starA.starId,
    starALabel: starA.label,
    starACategory: starA.category,
    starBId: starB.starId,
    starBLabel: starB.label,
    starBCategory: starB.category,
    coreReading,
    groupRole: specificProfile
      ? `${profile.role}本组合已补专条：${specificProfile.label}。`
      : profile.role,
    interactionMode,
    readingOrder,
    supportiveSignals,
    pressureSignals,
    palaceRelationUsage,
    dynamicUsage,
    evidenceFields,
    cautions,
    sections: buildSections({
      starALabel: starA.label,
      starBLabel: starB.label,
      groupLabel: profile.label,
      coreReading,
      groupRole: profile.role,
      interactionMode,
      readingOrder,
      supportiveSignals,
      pressureSignals,
      palaceRelationUsage,
      dynamicUsage,
      evidenceFields,
      cautions
    })
  }
}

function withCategory(
  detail: ZiweiStarContentDetail,
  category: ZiweiStarPairCombinationCategory
): StarPairSourceDetail {
  return {
    ...detail,
    category
  }
}

function getStarPairCombinationGroup(
  categoryA: ZiweiStarPairCombinationCategory,
  categoryB: ZiweiStarPairCombinationCategory
): ZiweiStarPairCombinationGroup {
  const pair = [categoryA, categoryB].sort(categoryOrder) as [
    ZiweiStarPairCombinationCategory,
    ZiweiStarPairCombinationCategory
  ]

  return `${pair[0]}-${pair[1]}` as ZiweiStarPairCombinationGroup
}

function categoryOrder(
  categoryA: ZiweiStarPairCombinationCategory,
  categoryB: ZiweiStarPairCombinationCategory
): number {
  const order: Record<ZiweiStarPairCombinationCategory, number> = {
    main: 0,
    assistant: 1,
    malefic: 2,
    misc: 3
  }

  return order[categoryA] - order[categoryB]
}

function getSpecificStarPairCombinationProfile(
  starAId: ZiweiStarId,
  starBId: ZiweiStarId
): SpecificStarPairCombinationProfile | null {
  return SPECIFIC_STAR_PAIR_COMBINATION_PROFILES[
    buildSpecificStarPairKey(starAId, starBId)
  ] ?? null
}

let starPairCombinationDetailMapCache: Record<
  string,
  ZiweiStarPairCombinationContentDetail
> | null = null

export const ZIWEI_STAR_PAIR_COMBINATION_DETAILS = new Proxy(
  {} as Record<string, ZiweiStarPairCombinationContentDetail>,
  {
    get(_target, property) {
      if (typeof property !== "string") {
        return undefined
      }

      return getStarPairCombinationDetailMap()[property]
    },
    getOwnPropertyDescriptor(_target, property) {
      if (
        typeof property === "string" &&
        property in getStarPairCombinationDetailMap()
      ) {
        return {
          configurable: true,
          enumerable: true,
          value: getStarPairCombinationDetailMap()[property]
        }
      }

      return undefined
    },
    has(_target, property) {
      return (
        typeof property === "string" &&
        property in getStarPairCombinationDetailMap()
      )
    },
    ownKeys() {
      return Object.keys(getStarPairCombinationDetailMap())
    }
  }
)

function getStarPairCombinationDetailMap(): Record<
  string,
  ZiweiStarPairCombinationContentDetail
> {
  if (starPairCombinationDetailMapCache) {
    return starPairCombinationDetailMapCache
  }

  starPairCombinationDetailMapCache = Object.fromEntries(
    getAllFixedStarPairSourceDetails().flatMap((starA, starAIndex, stars) => {
      return stars.slice(starAIndex + 1).map((starB) => {
        const detail = buildStarPairCombinationContentDetail(starA, starB)

        return [detail.combinationId, detail]
      })
    })
  )

  return starPairCombinationDetailMapCache
}

function getStarPairGroupProfile(group: ZiweiStarPairCombinationGroup): StarPairGroupProfile {
  const profiles = {
    "main-main": {
      label: "主星双星组合",
      role: "主星双星组合用于判断宫位主轴的复合主轴、双核心拉扯和结构层次，是同宫与三方四正读盘的优先资料。",
      supportiveTheme: "双主轴互补、格局清晰、责任与能力同时成形",
      pressureTheme: "双主轴互抢、目标分裂、宫位主题摇摆",
      primaryRule: (starA: string, starB: string) => `${starA}与${starB}都可能成为主轴，需看庙旺、四化和宫位主题决定主次`,
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若会辅曜、禄权科或庙旺有力，可形成较稳定的宫位骨架。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若同陷、同会煞忌或主题相冲，容易出现宫位主轴互相牵制。`
    },
    "main-assistant": {
      label: "主星辅曜组合",
      role: "主星辅曜组合用于判断主轴是否得到资源、文书、贵人、行动或缓冲支持。",
      supportiveTheme: "主轴得助、资源可用、贵人文书或行动条件增强",
      pressureTheme: "支援落空、资源错配、助力无法承接",
      primaryRule: (starA: string, starB: string) => `以主星承担主轴，${starA}${starB}中属于辅曜的一方负责补强和润色`,
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若同宫或会照清楚，常作为加吉、补强和可用资源证据。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若主星弱、煞忌重或空劫冲击，辅曜可能只是期待而非现实支援。`
    },
    "main-malefic": {
      label: "主星煞曜组合",
      role: "主星煞曜组合用于判断主轴承压、冲突代价、执行硬度和修复入口。",
      supportiveTheme: "压力转为行动力、边界、切割、止损或突破",
      pressureTheme: "主轴受冲、代价加重、冲突损耗或风险放大",
      primaryRule: () => "以主星判断主题，以煞曜判断压力、代价和修复入口",
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若有制化、强主星或明确目标，压力可转成推进力和边界感。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若再会化忌、空劫或落陷，需优先标记压力来源和复核路径。`
    },
    "main-misc": {
      label: "主星杂曜组合",
      role: "主星杂曜组合用于判断主轴旁边的气氛、关系触发、名声文书、孤寡桃花和特殊细节。",
      supportiveTheme: "主轴有细节补充、情绪气氛或特殊触发点",
      pressureTheme: "细节干扰主轴、关系纠缠、名声压力或情绪负担",
      primaryRule: () => "以主星定宫位主轴，杂曜只补充气氛和细节，不反客为主",
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若主轴清楚，可作为事件气氛、关系触发和特殊主题的补充证据。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若煞忌空劫重，杂曜细节容易转为纠缠、落空或误读。`
    },
    "assistant-assistant": {
      label: "辅曜双星组合",
      role: "辅曜双星组合用于判断资源、贵人、文书、协作和缓冲条件是否成组出现。",
      supportiveTheme: "助力叠加、文书贵人并见、资源窗口清晰",
      pressureTheme: "助力分散、资源无法落地、期待过高",
      primaryRule: (starA: string, starB: string) => `${starA}${starB}都属于补强层，必须依附主星和宫位主题判断`,
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若夹拱或会照主宫，可作为加吉和补强证据。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若缺主星承接，不宜直接断为贵人或好运。`
    },
    "assistant-malefic": {
      label: "辅曜煞曜组合",
      role: "辅曜煞曜组合用于判断助力能否制化压力，或资源是否被冲突、损耗和阻滞牵制。",
      supportiveTheme: "有助力可制压、压力有缓冲、风险有修复路径",
      pressureTheme: "助力被耗、贵人受阻、资源进入冲突场",
      primaryRule: () => "辅曜看可用帮助，煞曜看压力来源，二者必须一起评估制化是否成立",
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若主星强且四化得宜，常提示有方法处理压力。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若煞曜重而辅曜弱，助力可能不足以抵消代价。`
    },
    "assistant-misc": {
      label: "辅曜杂曜组合",
      role: "辅曜杂曜组合用于判断资源、贵人、文书和细节触发如何互相配合。",
      supportiveTheme: "助力带出细节机会、关系触发或文书名声",
      pressureTheme: "助力被细节牵制、关系气氛复杂、文书名声反复",
      primaryRule: () => "辅曜负责补强，杂曜负责气氛和细节，两者都不替代主星主轴",
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若证据清楚，可作为细节机会和辅助资源同现的资料。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若缺主轴承接，容易只剩气氛而难以落地。`
    },
    "malefic-malefic": {
      label: "煞曜双星组合",
      role: "煞曜双星组合用于判断压力叠加、冲突链、损耗链和必须优先复核的风险入口。",
      supportiveTheme: "压力集中后可形成切割、突破、止损和警觉",
      pressureTheme: "冲突叠加、损耗叠加、急慢压力交错",
      primaryRule: (starA: string, starB: string) => `${starA}${starB}都属于压力层，必须看是否有主星承接、吉曜制化和四化缓冲`,
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若有强主星和明确目标，可转成强执行、断舍离和风险意识。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若再会化忌或落陷，需降调输出并给出复核路径。`
    },
    "malefic-misc": {
      label: "煞曜杂曜组合",
      role: "煞曜杂曜组合用于判断压力事件中的气氛、细节、孤寡桃花、哭虚刑耗或特殊触发。",
      supportiveTheme: "压力中出现提醒、警觉、修复线索或特殊证据",
      pressureTheme: "风险被细节放大、情绪纠缠、名声关系或刑耗主题加重",
      primaryRule: () => "煞曜定压力入口，杂曜补细节气氛，二者都需要主星和宫位承接",
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若有制化，可提示压力背后的提醒、修复线索或边界。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若无制化，容易形成压力细节化和情绪化。`
    },
    "misc-misc": {
      label: "杂曜双星组合",
      role: "杂曜双星组合用于判断细节气氛、关系触发、名声文书、孤寡桃花和特殊象义叠加。",
      supportiveTheme: "细节互相呼应、气氛成形、特殊主题可被复核",
      pressureTheme: "气氛过重、细节互相纠缠、主题被夸大",
      primaryRule: (starA: string, starB: string) => `${starA}${starB}都属于细节层，必须降权读取并回到主星、宫位和关系结构`,
      supportiveSignal: (starA: string, starB: string) => `${starA}${starB}若和主星、宫位主题一致，可作为细节证据和气氛补充。`,
      pressureSignal: (starA: string, starB: string) => `${starA}${starB}若脱离主轴，容易造成过度解读和单点放大。`
    }
  } satisfies Record<
    ZiweiStarPairCombinationGroup,
    {
      label: string
      role: string
      supportiveTheme: string
      pressureTheme: string
      primaryRule: (starA: string, starB: string) => string
      supportiveSignal: (starA: string, starB: string) => string
      pressureSignal: (starA: string, starB: string) => string
    }
  >

  return profiles[group]
}

function buildInteractionMode(
  starA: StarPairSourceDetail,
  starB: StarPairSourceDetail,
  profile: StarPairGroupProfile
): string {
  return `${profile.label}的核心不是把${starA.label}和${starB.label}硬合成一句断语，而是观察${starA.coreThemes[0]}、${starB.coreThemes[0]}两类象义在同宫、会照、夹拱、动态叠盘中如何协同、牵制或互相补强。解释时先分清两星本体和类别权重，再看宫位主题、关系范围、四化来源与盘层，最后才进入当前盘命中的证据链。`
}

function buildStarPairCombinationId(starAId: ZiweiStarId, starBId: ZiweiStarId): string {
  return `star-pair.${starAId}.${starBId}`
}

function buildSections(input: {
  starALabel: string
  starBLabel: string
  groupLabel: string
  coreReading: string
  groupRole: string
  interactionMode: string
  readingOrder: string[]
  supportiveSignals: string[]
  pressureSignals: string[]
  palaceRelationUsage: string[]
  dynamicUsage: string[]
  evidenceFields: string[]
  cautions: string[]
}): ZiweiContentDictionarySection[] {
  return [
    {
      title: "组合本体",
      items: [input.coreReading, input.groupRole, input.interactionMode]
    },
    {
      title: "主次与分工",
      items: [
        `${input.starALabel}与${input.starBLabel}先分开读取本体，再合并为${input.groupLabel}。主星负责主题骨架，辅曜负责资源助力，煞曜负责压力代价，杂曜负责气氛细节。`,
        `若两颗星同属主轴层，要看宫位主题、庙旺落陷和四化决定谁先发声；若一主一辅、一主一煞或一主一杂，则以主星定题，另一颗星定修饰和触发。`,
        `若两颗星都不是主星，组合只能作为支援、压力或细节资料，必须依附本宫主星、对宫和三方四正才能进入当前盘结论。`
      ]
    },
    {
      title: "读盘顺序",
      items: input.readingOrder
    },
    {
      title: "同宫解释",
      items: [
        `同宫代表${input.starALabel}与${input.starBLabel}共同落在同一宫位主题里，解释时要把两颗星视为同一问题场内的并行力量。`,
        `同宫权重最高，但也最需要分主次：先看宫位主星和主轴，再看辅曜是否补强、煞曜是否加压、杂曜是否带出细节。`,
        `同宫组合若同时得禄权科、吉曜和庙旺，通常提高成事与承接权重；若同会煞忌、空劫或落陷，则优先写压力来源和修复条件。`
      ]
    },
    {
      title: "对宫解释",
      items: [
        `对宫代表内外、主客、自我与对象、事件本体与外部反馈之间的牵引，不能把对宫照会写成两星同坐。`,
        `若${input.starALabel}在本宫、${input.starBLabel}在对宫，要分别说明本宫立场和对宫回声，再看两边是否互相支援、冲突或牵制。`,
        `空宫借对宫时，对宫组合可以作为借入资料，但必须保留借宫权重和本宫空宫状态，不可直接升格为本宫同宫组合。`
      ]
    },
    {
      title: "三方四正",
      items: [
        `三方四正用于看结构支援与结构压力，重点不是单颗星漂过，而是命中宫、财帛宫、官禄宫、迁移宫等主题是否互相呼应。`,
        `${input.starALabel}${input.starBLabel}若在三方四正范围内重复支持同一主题，可作为成格、加吉或主题链证据；若一边助力一边破坏，则进入冲突复核。`,
        `三方四正的解释必须带上来源宫位，说明是从财、官、迁、福、夫等哪条宫线提供支援或压力。`
      ]
    },
    {
      title: "夹宫与会照",
      items: [
        `夹宫看左右两宫对目标宫的包围、保护、拉扯或挤压；会照看远端宫位对目标宫的主题牵动。`,
        `${input.starALabel}${input.starBLabel}若形成夹宫，先判断夹的是哪一宫、夹宫星曜是吉助、煞压还是杂曜气氛，再看目标宫是否能承接。`,
        `会照只能说明主题被照入，不能直接等同同宫；若会照同时触发格局、四化或三方四正，才提高解释权重。`
      ]
    },
    {
      title: "四化牵动",
      items: [
        `四化必须说明是谁的天干触发，落在哪个盘层，化禄、化权、化科、化忌分别指向资源、推动、名誉秩序和阻滞牵挂。`,
        `若${input.starALabel}或${input.starBLabel}被四化点中，先看目标星本体，再看化象如何改变组合的重心；四化不是庙旺，也不能替代星曜本体。`,
        `本命四化读长期牵引，大限四化读阶段转向，流年四化读年度触发，流月、流日、流时只作短周期提示。`
      ]
    },
    {
      title: "庙旺落陷",
      items: [
        `庙旺落陷只适用于资料表中有亮度定义的星曜；没有亮度定义的辅曜、杂曜或周期星，不硬套庙旺。`,
        `若两颗星都有亮度，先看主轴星的承接力，再看另一颗星是增强、拖累、触发还是修饰。`,
        `庙旺提高承接层次，落陷提高复核需求；但最终仍要回到宫位主题、同宫对宫、三方四正和四化。`
      ]
    },
    {
      title: "动态盘层级",
      items: input.dynamicUsage
    },
    {
      title: "助力信号",
      items: input.supportiveSignals
    },
    {
      title: "压力信号",
      items: input.pressureSignals
    },
    {
      title: "宫位关系",
      items: input.palaceRelationUsage
    },
    {
      title: "当前盘证据",
      items: input.evidenceFields
    },
    {
      title: "误读边界",
      items: input.cautions
    }
  ]
}

