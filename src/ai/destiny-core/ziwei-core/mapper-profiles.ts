// Fixed configuration used by the personality mapper. Values are preserved from
// mapper.ts; this is not a replacement for the separate knowledge dictionary.
import type { CorePersonality, PersonalityTraits, StarId } from "./ziwei-core-schema"


/**
 * ======================================================
 * 单星人格资料结构
 * ======================================================
 */
type StarProfile = {
  label: string
  core: Partial<CorePersonality>
  traits: Partial<PersonalityTraits>
  tags: string[]
  summaries: string[]
}

/**
 * ======================================================
 * 双星组合资料结构
 * ======================================================
 */
type PairProfile = {
  pairLabel: string
  core?: Partial<CorePersonality>
  traits?: Partial<PersonalityTraits>
  tags?: string[]
  summaries?: string[]
}

/**
 * ======================================================
 * 星曜中文标签
 * ======================================================
 */
export const STAR_LABELS: Record<StarId, string> = {
  star_00: "空",
  star_01: "紫微",
  star_02: "贪狼",
  star_03: "巨门",
  star_04: "廉贞",
  star_05: "武曲",
  star_06: "破军",
  star_07: "天府",
  star_08: "天机",
  star_09: "天相",
  star_10: "天梁",
  star_11: "天同",
  star_12: "七杀",
  star_13: "太阳",
  star_14: "太阴"
}

/**
 * ======================================================
 * 全量单星人格配置
 * ======================================================
 */
export const STAR_PROFILES: Record<StarId, StarProfile> = {
  star_00: {
    label: "空",
    core: {},
    traits: {},
    tags: [],
    summaries: []
  },

  star_01: {
    label: "紫微",
    core: {
      confidence: 0.28,
      dependency: -0.18,
      activity: 0.08
    },
    traits: {
      discipline: 18,
      stability: 14,
      caregiving: 8,
      buildingPreference: 10,
      activity: 6
    },
    tags: ["主导感", "统筹感", "核心意识"],
    summaries: [
      "紫微底色明显",
      "更容易以中心角色理解关系与秩序，重掌控与整体统筹。"
    ]
  },

  star_02: {
    label: "贪狼",
    core: {
      activity: 0.24,
      curiosity: 0.22,
      sensitivity: 0.06
    },
    traits: {
      activity: 20,
      appetite: 18,
      curiosity: 15,
      discipline: -10,
      restPreference: -12
    },
    tags: ["探索欲", "感官性", "扩张性"],
    summaries: [
      "贪狼底色明显",
      "行动欲与尝试欲偏强，更容易被新鲜感、刺激感与欲望驱动。"
    ]
  },

  star_03: {
    label: "巨门",
    core: {
      curiosity: 0.18,
      sensitivity: 0.18,
      confidence: -0.08
    },
    traits: {
      curiosity: 12,
      emotionalSensitivity: 18,
      stability: -10,
      discipline: 4,
      caregiving: -4
    },
    tags: ["思辨", "敏感", "怀疑"],
    summaries: [
      "巨门底色明显",
      "容易从细节和矛盾处进入思考，对外界评价、信息偏差更敏感。"
    ]
  },

  star_04: {
    label: "廉贞",
    core: {
      confidence: 0.14,
      sensitivity: 0.10,
      activity: 0.12
    },
    traits: {
      discipline: 10,
      activity: 10,
      emotionalSensitivity: 8,
      restPreference: -6,
      stability: -4
    },
    tags: ["原则感", "边界感", "欲望张力"],
    summaries: [
      "廉贞底色明显",
      "边界意识和内在原则较强，既会坚持，也容易产生内在拉扯。"
    ]
  },

  star_05: {
    label: "武曲",
    core: {
      confidence: 0.18,
      dependency: -0.22,
      activity: 0.06
    },
    traits: {
      discipline: 22,
      stability: 12,
      appetite: -6,
      caregiving: -8,
      buildingPreference: 12
    },
    tags: ["执行力", "务实", "资源感"],
    summaries: [
      "武曲底色明显",
      "更偏务实、执行、结果导向，对资源与秩序的感知更强。"
    ]
  },

  star_06: {
    label: "破军",
    core: {
      activity: 0.26,
      confidence: 0.10,
      sensitivity: -0.06
    },
    traits: {
      activity: 22,
      curiosity: 12,
      discipline: -14,
      stability: -20,
      buildingPreference: -6
    },
    tags: ["破旧立新", "冲撞", "变动性"],
    summaries: [
      "破军底色明显",
      "更容易通过打破旧状态推进变化，节奏跳跃、稳定性较低。"
    ]
  },

  star_07: {
    label: "天府",
    core: {
      confidence: 0.16,
      sensitivity: 0.04,
      dependency: -0.06
    },
    traits: {
      stability: 18,
      discipline: 14,
      caregiving: 10,
      buildingPreference: 14,
      appetite: 6
    },
    tags: ["稳重", "包容", "承载力"],
    summaries: [
      "天府底色明显",
      "更强调稳妥、承接、容纳与积累，节奏通常比外放型人格更稳。"
    ]
  },

  star_08: {
    label: "天机",
    core: {
      curiosity: 0.28,
      sensitivity: 0.12,
      confidence: -0.06
    },
    traits: {
      curiosity: 22,
      emotionalSensitivity: 8,
      stability: -10,
      discipline: -4,
      activity: 6
    },
    tags: ["思维快", "变化感", "观察力"],
    summaries: [
      "天机底色明显",
      "思维反应快、联想多，更容易从变化、信息与细节中启动自己。"
    ]
  },

  star_09: {
    label: "天相",
    core: {
      sensitivity: 0.10,
      dependency: 0.06,
      confidence: 0.04
    },
    traits: {
      caregiving: 18,
      discipline: 8,
      stability: 6,
      emotionalSensitivity: 8,
      activity: -2
    },
    tags: ["协调", "关系秩序", "照应感"],
    summaries: [
      "天相底色明显",
      "更容易站在关系协调与秩序维护的位置，对公平与分寸更在意。"
    ]
  },

  star_10: {
    label: "天梁",
    core: {
      sensitivity: 0.16,
      dependency: 0.10,
      confidence: 0.06
    },
    traits: {
      caregiving: 22,
      stability: 10,
      discipline: 6,
      emotionalSensitivity: 10,
      restPreference: 8
    },
    tags: ["保护欲", "责任感", "照顾倾向"],
    summaries: [
      "天梁底色明显",
      "保护欲与责任感较强，更容易自然地站到照顾者或撑住局面的位置。"
    ]
  },

  star_11: {
    label: "天同",
    core: {
      dependency: 0.22,
      sensitivity: 0.14,
      confidence: -0.10
    },
    traits: {
      restPreference: 18,
      appetite: 10,
      caregiving: 10,
      discipline: -10,
      activity: -10,
      emotionalSensitivity: 10
    },
    tags: ["温和", "舒适倾向", "依恋感"],
    summaries: [
      "天同底色明显",
      "更追求舒适、和气与被接住的感觉，依恋感和情绪柔软度较强。"
    ]
  },

  star_12: {
    label: "七杀",
    core: {
      confidence: 0.18,
      dependency: -0.20,
      activity: 0.20
    },
    traits: {
      activity: 16,
      discipline: 10,
      stability: -12,
      caregiving: -10,
      restPreference: -10
    },
    tags: ["决断", "硬朗", "冒险性"],
    summaries: [
      "七杀底色明显",
      "更偏决断、硬朗、直接推进，不太依赖温吞的关系缓冲。"
    ]
  },

  star_13: {
    label: "太阳",
    core: {
      confidence: 0.24,
      activity: 0.16,
      dependency: -0.08
    },
    traits: {
      activity: 14,
      caregiving: 8,
      discipline: 6,
      appetite: 4,
      restPreference: -8
    },
    tags: ["外放", "表达欲", "照亮感"],
    summaries: [
      "太阳底色明显",
      "表达欲与外放度更强，更容易通过主动性和存在感影响周围。"
    ]
  },

  star_14: {
    label: "太阴",
    core: {
      sensitivity: 0.24,
      dependency: 0.12,
      curiosity: 0.06
    },
    traits: {
      emotionalSensitivity: 22,
      restPreference: 10,
      stability: 4,
      appetite: 6,
      activity: -8
    },
    tags: ["细腻", "内感", "情绪感知"],
    summaries: [
      "太阴底色明显",
      "细腻、内感、情绪感知更强，容易把外界变化转成内心波动。"
    ]
  }
}

/**
 * ======================================================
 * 双星组合配置
 * ======================================================
 */
export const PAIR_PROFILES: Record<string, PairProfile> = {
  "star_10+star_11": {
    pairLabel: "同梁照顾型",
    traits: {
      caregiving: 18,
      emotionalSensitivity: 8,
      stability: 6,
      discipline: -4
    },
    core: {
      dependency: 0.10,
      sensitivity: 0.08
    },
    tags: ["照顾型", "保护欲", "心软倾向"],
    summaries: [
      "保护欲与和气感并存，重照顾、重关系，也容易变得心软而回避冲突。"
    ]
  },

  "star_08+star_14": {
    pairLabel: "机阴敏思型",
    traits: {
      curiosity: 8,
      emotionalSensitivity: 14,
      stability: -6
    },
    core: {
      curiosity: 0.08,
      sensitivity: 0.12
    },
    tags: ["敏思型", "观察细腻", "情绪波动"],
    summaries: [
      "联动结构：思维细腻而敏感，观察入微，容易把外界变化转化为内在情绪波动。"
    ]
  },

  "star_01+star_05": {
    pairLabel: "紫武掌控型",
    traits: {
      discipline: 14,
      stability: 8,
      caregiving: -4
    },
    core: {
      confidence: 0.10,
      dependency: -0.08
    },
    tags: ["掌控力", "执行型"],
    summaries: [
      "主导感与执行力并存，既想掌控方向，也愿意亲手把事情推进到底。"
    ]
  },

  "star_01+star_07": {
    pairLabel: "紫府中枢型",
    traits: {
      stability: 16,
      discipline: 10,
      caregiving: 8
    },
    core: {
      confidence: 0.10
    },
    tags: ["中枢感", "承载力", "稳中带主导"],
    summaries: [
      "中枢气质明显，偏稳中带主导，既想掌控局面，也愿意承接责任。"
    ]
  },

  "star_02+star_06": {
    pairLabel: "贪破冲锋型",
    traits: {
      activity: 18,
      curiosity: 10,
      stability: -18,
      discipline: -8
    },
    core: {
      activity: 0.10
    },
    tags: ["冲锋", "破格", "高刺激"],
    summaries: [
      "刺激感和突破欲都偏强，容易为了变化和新鲜感主动打破旧状态。"
    ]
  },

  "star_03+star_08": {
    pairLabel: "巨机思辨型",
    traits: {
      curiosity: 12,
      emotionalSensitivity: 10,
      stability: -4
    },
    core: {
      curiosity: 0.08,
      sensitivity: 0.06
    },
    tags: ["思辨型", "多想", "分析欲"],
    summaries: [
      "更容易进入分析、推演和反复思考状态，信息处理深但内耗风险也更高。"
    ]
  },

  "star_13+star_05": {
    pairLabel: "阳武执行外放型",
    traits: {
      activity: 12,
      discipline: 12,
      stability: 4
    },
    core: {
      confidence: 0.08
    },
    tags: ["执行外放", "推进感"],
    summaries: [
      "外放表达和执行推进结合得较紧，容易一边表态一边直接上手。"
    ]
  },

  "star_07+star_10": {
    pairLabel: "府梁承托型",
    traits: {
      caregiving: 14,
      stability: 12,
      discipline: 6
    },
    core: {
      sensitivity: 0.06
    },
    tags: ["承托型", "可靠", "责任感"],
    summaries: [
      "承接力和责任感同时增强，更像能撑住局面、也愿意顾及他人的类型。"
    ]
  }
}
