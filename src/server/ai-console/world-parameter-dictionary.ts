import { getScheduledWeatherFields, scheduledWeatherPolicyPath } from "@/world/environment/scheduled-weather-fields"

const architecture = "docs/ARCHITECTURE.md §4.4.3.1"
const regionCatalog = "data/world-samples/earth-geospatial/regions/sakaerat-wang-nam-khiao-earth-geospatial-naturalization-v1"
const elevationReference = {
  path: regionCatalog + "/region-contract.json",
  detail: "首区登记了 Copernicus DEM 高程测量。使用前需确定地块范围、垂向基准及自然化转换。",
}
const regionalWaterSource = regionCatalog + "/sources/regional-water-acquisition-v1.json"

type Parameter = {
  key: string
  label: string
  unit: string | null
  dataType?: string
  reference?: { path: string; detail: string }
} & ({ binding: string; requirement?: never } | { binding?: never; requirement: string })

type Category = {
  key: string
  label: string
  consumer: string
  fields: Parameter[]
}

// The key identifies the definition even when the runtime has no corresponding field.
const categories: Category[] = [
  {key: "time", label: "时间与区域", consumer: "世界调度、区域演化", fields: [
    {key: "region", label: "区域标识", binding: "regionId", dataType: "identity", unit: null},
    {key: "intervalStart", label: "本步开始时间", binding: "worldState.payload.environment.evolution.weather.period.logicalStartUtc", dataType: "timestamp_utc", unit: "UTC"},
    {key: "intervalEnd", label: "本步结束时间", binding: "worldState.payload.environment.evolution.weather.period.logicalEndUtc", dataType: "timestamp_utc", unit: "UTC"},
    {key: "duration", label: "本步时长", binding: "worldState.payload.environment.evolution.weather.period.durationSeconds", unit: "s"},
    {key: "season", label: "初始季节情景", binding: "worldState.payload.environment.seasonScenario.season", dataType: "enum", unit: null},
    {key: "area", label: "地块实际面积", unit: "m²",
      requirement: "首区本期只用游戏坐标，多边形面积以平方游戏单位表示。今后启用地块平方米数时，需要绑定公制尺度及空间转换版本。",
      reference: { path: regionCatalog + "/observation-extent.json", detail: "首区有带经纬度的测量窗。观测范围登记明确未定义游戏像素的米制比例。" },
    },
  ]},
  {key: "terrain", label: "地形与连接", consumer: "世界生成、水文、地图条件编译", fields: [
    {key: "regions", label: "地形区域几何", binding: "worldFacts.payload.terrainRegions", dataType: "structured", unit: "游戏坐标单位"},
    {key: "elevation", label: "高程", unit: "m", reference: elevationReference,
      requirement: "需要地块的空间匹配、垂向基准和高程转换版本。",
    },
    {key: "slope", label: "坡度", unit: "° 或注明定义的坡比",
      requirement: "需要游戏地块的高程采样间距、坡度定义及单位。",
      reference: { path: regionalWaterSource, detail: "首区测量摘要保存归一化坡度的范围与均值，来源未给该指标角度单位。" },
    },
    {key: "flowDirection", label: "汇流方向", dataType: "direction", unit: null,
      requirement: "需要将地形接收格与游戏地块、下游地块或边界对应。",
      reference: { path: regionCatalog + "/region-contract.json", detail: "区域水文证据保存 D8 栅格接收方向，适用范围为来源地形。" },
    },
    {key: "outlet", label: "边界水口", dataType: "geometry", unit: null,
      requirement: "需要水文端口身份、边界位置以及接收方。道路端口仅支持道路连接。",
      reference: { path: regionCatalog + "/region-contract.json", detail: "区域水文资料可核对流出测量窗的格边和窗内终止格。" },
    },
    {key: "neighbours", label: "相邻地块", dataType: "relation", unit: null,
      requirement: "需要两侧游戏地块身份、共享边界和连接方式。",
    },
  ]},
  {key: "weather", label: "天气", consumer: "世界天气演化、状态校验", fields: [
    {key: "windDirection", label: "风向", unit: "°",
      requirement: "需要同一位置和时段的风向、测量高度及来向约定。正式日天气保存标量风速。",
    },
    {key: "columnWater", label: "大气柱内总水储量", unit: "mm 等效水深",
      requirement: "需要同一游戏区域、时刻的总柱水初值及对应面积。",
      reference: { path: regionalWaterSource, detail: "首区 ERA5 存有指定原生网格与时刻的 total_column_water，可用于核对区域初值。" },
    },
    {key: "boundaryIn", label: "边界水汽输入", unit: "mm/步",
      requirement: "需要游戏区域的边界截面和同一结算步的水汽入向分量。",
      reference: { path: regionalWaterSource, detail: "ERA5 原格有一小时的四面水汽输送记录，按组分分别登记入量和出量。" },
    },
    {key: "boundaryOut", label: "边界水汽输出", unit: "mm/步",
      requirement: "需要游戏区域的边界截面和同一结算步的水汽出向分量。",
      reference: { path: regionalWaterSource, detail: "ERA5 原格四面的水汽出量可以复核，大气总水还包括云液水和云冰。" },
    },
  ]},
  {key: "energy", label: "能量与光照", consumer: "区域能量、蒸发和植被用水计算", fields: [
    {key: "latitude", label: "地区气候参考点纬度", binding: "worldState.payload.environment.climate.point[1]", unit: "°"},
    {key: "daylight", label: "日长", unit: "h",
      requirement: "单一地块的取值需要绑定游戏地块纬度、日期和历法。玩家天气页可按存档天气所属日和地区气候参考点纬度派生该点的天文日长。",
      reference: { path: regionalWaterSource, detail: "首区 SMAP 原格的纬度和逐日 UTC 日期可按 FAO-56 推导天文日长，实际日照时数还受云量等影响。" },
    },
    {key: "radiation", label: "区间地表辐射能量", unit: "MJ/m²/步",
      requirement: "需要同一游戏地块和完整结算步的能量，且应明确辐射分量。",
      reference: { path: regionalWaterSource, detail: "首区 ERA5 原格保存一小时内到达地面的向下太阳短波辐射，可换算为 MJ/m² 及该小时的平均 W/m²。" },
    },
  ]},
  {key: "soil", label: "地表水与根区", consumer: "地表水文、土壤水量收支", fields: [
    {key: "surfaceWater", label: "地表蓄水", unit: "mm",
      requirement: "需要指定游戏地块和时刻的地面积水深度或经验证的初始储量。",
    },
    {key: "rootWater", label: "根区液态水储量", unit: "mm",
      requirement: "需要同一地块和时刻的含水率剖面及实际根区厚度，按相交土层积分。",
      reference: { path: regionalWaterSource, detail: "SMAP 的 0–100 cm 日均储水和 ERA5 的分层时点储水分别属于各自原生格。" },
    },
    {key: "thickness", label: "根区厚度", unit: "m",
      requirement: "需要当地土壤和植被适用的根区上下界。",
      reference: { path: regionalWaterSource, detail: "SMAP 登记 0–100 cm 固定采样层，ERA5 登记四个土层的上下界。" },
    },
    {key: "soilMoisture", label: "分层体积含水率", unit: "m³/m³",
      requirement: "需要把同一时刻、对应深度的含水率绑定到游戏地块。",
      reference: { path: regionalWaterSource, detail: "首区 ERA5 登记了四层体积含水率。每层依原始厚度和采样时刻使用。" },
    },
    {key: "infiltration", label: "入渗量", unit: "mm/步",
      requirement: "需要同一结算步从地表进入根区的通量或已验证的入渗规则。",
    },
    {key: "drainage", label: "深层渗漏量", unit: "mm/步",
      requirement: "需要穿过该地块根区下边界的结算步通量。原格的地下径流无法单独确定这项量。",
    },
    {key: "runoff", label: "地表径流量", unit: "mm/步",
      requirement: "需要该地块、实际汇流边和同一结算步的地表出流量。",
      reference: { path: regionalWaterSource, detail: "首区 ERA5 登记了指定时段的 surface_runoff。游戏地块上的径流需另有面积和时间换算。" },
    },
  ]},
  {key: "vegetation", label: "植被与水交换", consumer: "生态对象、植被用水与地表收支", fields: [
    {key: "roles", label: "对象生态角色", binding: "worldState.payload.objects[].ecologyRole", dataType: "enum", unit: null},
    {key: "cover", label: "植被覆盖比例", unit: "0–1",
      requirement: "需要指定游戏地块边界、植被类别和相应的覆盖面积。",
      reference: { path: regionalWaterSource, detail: "首区来源包按测量窗登记树、灌木及草地的重建覆盖比例。" },
    },
    {key: "rootDepth", label: "有效根深", unit: "m",
      requirement: "需要对应植物、地块土层和生长阶段的有效取水深度。",
    },
    {key: "canopyStorage", label: "冠层截留储量", unit: "mm",
      requirement: "需要指定时刻存留在冠层的水量及对应的覆盖面积。",
    },
    {key: "soilEvaporation", label: "土壤蒸发", unit: "mm/步",
      requirement: "需要结算步内单独归属于土壤的实际蒸发量。",
      reference: { path: regionalWaterSource, detail: "SMAP 提供原格逐日陆面蒸发总量，原记录未拆分土壤和植被贡献。" },
    },
    {key: "transpiration", label: "植被蒸腾", unit: "mm/步",
      requirement: "需要结算步内植被实际取水及相应的蒸腾分量。",
      reference: { path: regionalWaterSource, detail: "首区陆面蒸发资料可核对总量，无法单独归算植物蒸腾。" },
    },
  ]},
]

const dailyWeatherLabels: Readonly<Record<string, string>> = {
  "environment.PRECTOTCORR": "日降雨量",
  "environment.RH2M": "近地相对湿度",
  "environment.T2M": "近地气温",
  "environment.WS2M": "近地风速",
}

const semanticRoles: Readonly<Record<string, string>> = {
  region: "identity", intervalStart: "time", intervalEnd: "time", duration: "time",
  season: "state", regions: "attribute", outlet: "relation", neighbours: "relation",
  flowDirection: "attribute", roles: "attribute",
}

export function worldParameterRecords(dictionaryRevision: number) {
  return categories.flatMap(category => {
    const branch = {
      categoryPath: ["世界", "自然环境", category.label], dictionaryRevision,
      introducedIn: "ai_console_workspace_dictionary@2",
      consumer: category.consumer,
      moduleSlug: "data", workspaceSlug: "dictionary", supersededBy: null,
    }
    const fields = category.fields.map(field => ({
      ...branch,
      dictionaryEntryId: `world:nature:${category.key}:${field.key}`,
      canonicalName: field.binding ?? null,
      role: semanticRoles[field.key] ?? "measure",
      nullable: null as boolean | null,
      updateSemantics: field.binding ? "read_only_projection_of_save_revision" : null,
      displayNameZh: field.label, dataType: field.dataType ?? "number", unit: field.unit,
      bindingStatus: field.binding ? "已绑定正式存档" : "规范定义，未绑定正式存档字段",
      sourceOfTruth: field.binding ? `自然世界存档 · ${field.binding}` : architecture,
      regionalReference: field.reference ?? null,
      writerIdentity: field.binding ? "自然世界 Store" : null,
      missingValueRule: field.binding !== undefined ? "按对应存档合同读取" : field.requirement,
      valueRange: null as string | null,
    }))
    if (category.key !== "weather") return fields
    const weather = getScheduledWeatherFields().map(field => ({
      ...branch,
      dictionaryEntryId: `world:nature:weather:${field.fieldId}`,
      canonicalName: field.fieldId,
      role: "measure", nullable: false, updateSemantics: "validated_replace",
      displayNameZh: dailyWeatherLabels[field.fieldId] ?? field.fieldId,
      dataType: field.dataType, unit: field.unit, bindingStatus: "已绑定正式天气合同",
      sourceOfTruth: scheduledWeatherPolicyPath, writerIdentity: "世界天气执行器，经校验后提交 Store",
      regionalReference: null,
      missingValueRule: field.missingPolicy === "reject" ? "缺值时拒绝本步提交" : field.missingPolicy,
      valueRange: `${field.constraints.min} 至 ${field.constraints.max}`,
    }))
    return [...weather, ...fields]
  })
}

