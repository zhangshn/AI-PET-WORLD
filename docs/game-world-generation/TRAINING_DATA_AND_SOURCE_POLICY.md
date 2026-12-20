# 训练数据与来源正式规则

更新时间：2026-12-19 12:28:47 +08:00

状态：active-long-term-data-and-provenance-contract

文档版本：`AI-PAINTER-DATA-PROVENANCE-1.14`

生效日期：`2026-12-05`

替代版本：`AI-PAINTER-DATA-PROVENANCE-1.13`

文档状态：`active_normative_target`

程序符合状态：`program_adoption_pending`

破坏性变更规则：来源资格、64份容量身份、48/8/4/4用途、样本Schema或发布身份改变时必须提升文档版本并形成新的数据与能力发布身份。

Codex等外部执行智能体不得超出当前用户任务范围；本地程序在生效业务、安全和机器合同内自主运行，不从聊天或本句推导逐步Owner审批。

## 1. 数据原则

训练数据是可追溯、可复现、可审核的程序资产。文件数量、历史记录数量、重复图片、未完成审核的图片和缺少正式身份的图片不能计入数据容量。

完整地图正样本必须同时满足：

- 完整世界画幅与原生 `1024×768` 像素风合同；
- WorldFacts、World Director、23 通道和 RGB 一一绑定；
- 来源、许可、版本、时间、SHA-256 和派生过程完整；
- 机器审核和数据版本机器发布门完成；
- `train / validation / challenge / regression` 隔离成立；
- 连接实例、主题架构、实例细节和 RGB 构图均不重复；
- 训练用途和模型权属声明准确。

失败内容必须保留并与正向容量隔离。任何资格变化都生成新记录或新版本，不覆盖原图、原审核、原哈希和原失败证据。

## 2. MVP 容量与扩容合同

当前批准的基础数据发布版本容量固定为64张独立完整地图，split固定如下。该“64份”是数据发布合同，不是`complete-world-ai-assisted-cold-start-v7`历史模型配置的现行资格，也不把历史训练入口恢复为可执行状态：

| split | 数量 | 用途 |
|---|---:|---|
| train | 48 | 更新模型权重 |
| validation | 8 | 选择 Checkpoint |
| challenge | 4 | 独立未见条件验证，训练期不得读取内容或指标 |
| regression | 4 | 历史失败回归，不能参与权重选择 |

Stage4 V2 的离线 CPU 验收先读取父发布包的 64 条样本并复核原件摘要，再分别从 train 和 validation 解码一条指定样本，核对图像与条件张量。验收回执须分别记录完整性读取和张量选择的范围。此验收不更新权重，也不选择 Checkpoint。训练期间仍按上表隔离各 split。

当前Stage4后继候选的机器发布合同为[`ai-painter-stage4-v2-mvp64-dataset-release-v1.json`](../../data/ai-painter/system-governance/ai-painter-stage4-v2-mvp64-dataset-release-v1.json)。该合同明确区分116条来源总索引与64条训练发布子集，并以来源索引中的`v7CapacityContributions`原数组顺序逐条匹配`samples`，重算每张RGB、条件包和容量贡献证据的SHA-256。字段名中的`v7`仅是既有来源Schema的一部分，不构成V7模型、旧训练入口、旧Owner字段或历史运行的当前资格。当前读取器只能消费发布合同的64条`samples`；禁止按目录时间、`latest`、数字槽位或历史配置推断活动数据。

后续增强容量为 128 张，目标 split 为 `96/16/8/8`。扩容不改变单条资格、去重、来源或审核门槛；达到机器数据发布资格后，由本地系统按训练计划自主决定是否形成新能力版本。

MVP 数据包身份、活动版本、容量贡献和实际 Dataset 选择必须一致。训练预检同时验证机器清单与 Python Dataset 的最终选中行，不能只相信容量摘要字段。

具体活动样本、数据包哈希、容量状态和缺口属于机器事实，保存在 `data/`、`.runtime/`和 SQLite，不写入本规格。

## 3. 五类并行视觉知识

原图库使用以下并行分类：

| 分类 | 主要知识 |
|---|---|
| `complete-maps` | 完整构图、空间阅读、全局光照和游戏地图整体标准 |
| `terrain` | 草地、道路、水体、水岸、土壤及环境状态 |
| `vegetation` | 现实物种、生命周期、季节、健康和资源状态 |
| `natural-objects` | 石头等自然对象的形态、尺度、材质和环境关系 |
| `transitions` | 地形过渡、对象接地、阴影、遮挡和边缘连续性 |

五类可以并行接收和审核，不是五个训练阶段。每条原图只有一个主要 `categoryId`；多语义标签保存在统一 Registry，不能通过复制图片到多个目录重复计数。

裁切只用于可追溯标注、条件构建和审核证据，必须绑定父图哈希和区域坐标；裁切图不能作为无来源的独立完整地图正样本。正式推理不得从五类目录挑图、缩放或拼接。

## 4. 真实地球区域来源包

每个国家或地区在进入世界条件与训练数据前，必须建立独立、版本化的 `RealEarthRegionSourcePackage`：

```text
realEarthRegionId
countryOrTerritory
spatialBounds / coordinateReference
observationTime / datasetVersions
elevationAndTerrainSources
landCoverSources
climateAndSeasonSources
soilAndMoistureSources
hydrologySources
ecologyAndSpeciesSources
regionalConnectivitySources
humanDevelopmentRemovalEvidence
licenses / attribution / acquisitionTimestamps
rawObjectHashes / derivationManifest / packageSha256
```

来源产品必须实际覆盖所声明区域和时间，不能只记录产品名称。人类开发、建筑、城市、工程道路、耕地地块和人工水体必须按当前生效的版本化自然化政策识别、移除或自然化，随后才能派生 WorldFacts。

外部卫星 RGB、地图瓦片、导航地图、照片和历史生成图不得直接成为 RGB 训练目标或生成参考。真实测量只提供结构化事实；游戏坐标、自然拓扑和视觉表达必须保留完整派生谱系。

泰国 Sakaerat / Wang Nam Khiao 数据包只用于 MVP 首区，不是长期唯一来源。未来区域只能使用自身来源包的地形、水文、土壤、气候、生态和连接事实；允许复用 Schema、算法和统一美术语言，不允许复用泰国具体事实、主题架构或实例细节。

### 4.1 单包验收

1. 区域身份、空间范围和坐标参考明确。
2. 来源提供者、产品、版本、许可、署名、对象身份和采集时间完整。
3. 原始文件存在，字节数与 SHA-256 一致。
4. 高程、土地覆盖、气候、土壤、水文、生态和连接没有跨地区补用。
5. 人类开发识别、自然化和无数据处理过程完整。
6. 原始数据到 DerivedNaturalWorldFacts、WorldFacts 和游戏坐标的链路完整。
7. 区域连接实例有效并接入同一 RegionGraph。
8. 历史 RGB 读取和外部地图 RGB 训练目标均为零。
9. WorldFacts、导演、23 通道、主题架构和实例细节身份一致。

任一项失败都必须以具体失败码阻断，不能只写“数据不足”。

### 4.2 东南亚首区现有资料的身份与处置

兼容生态范围、具体地理参照、测量快照、物种名录和训练发布是不同层级，必须分别绑定，不得仅因路径含有同一个地区名而混用。

| 本地记录 | 正式角色 | 保留／替代／停用边界 |
|---|---|---|
| `data/world-samples/original-image-library/natural-home-v1/mainland-southeast-asia-tropical-monsoon-profile-v1.json` | 东南亚大陆热带季风兼容档案；包含柬、老、缅、泰、越的参考包络 | 保留档案身份；不证明包络中每种生态在具体泰国测量窗口都存在 |
| `data/world-samples/original-image-library/natural-home-v1/sakaerat-wang-nam-khiao-mvp-reference-v1.json` | 当前泰国Sakaerat／Wang Nam Khiao具体生态与地形参照 | 保留为首区事实参照；低地、山麓、林地镶嵌、竹林、间歇溪流须由各窗口自身测量支撑；不强制每张地图有水 |
| `data/world-samples/original-image-library/natural-home-v1/earth-parameter-snapshots/mainland-southeast-asia-reference-v1/manifest.json` | 代表点15.5／105.5的区域气候锚点快照 | 保留原字节与来源；不是泰国具体参照点14.5078／101.895的直接测量，不能静默覆盖当前窗口气候。只有新区域来源合同明确接受其空间代表性与误差时可派生使用 |
| `data/world-samples/original-image-library/natural-home-v1/mainland-southeast-asia-tropical-monsoon-species-catalog-v1.json` | 当前12条现实植物名录记录 | 保留植物知识与来源；不是五类动物名录，也不能证明全部植物均属于同一泰国具体生境 |
| V2 64份数据发布及其显式绑定的旧来源包 | 经新发布合同精确选择的自然地图训练输入 | 保留已绑定来源和hash；旧日期或`v7CapacityContributions`字段名不自动使其无效，也不恢复旧模型／入口权威 |
| `thailand-rebuild64-flowing-water-connectivity-and-all-history-novelty-contract-v1.json`与`thailand-rebuild64-cross-modal-rgb-collapse-prevention-contract-v1.json`（均位于`data/ai-painter/system-governance/`） | 两个指定旧槽位的历史实例合同 | 停用其“全MVP通用合同”身份；仅按原作用域复核。固定北入南出、入口方向和旧任务限制不能迁移到其他样本；新通用实现必须另建显式作用域合同 |

上述JSON中的历史Owner状态词不构成当前运行许可。保留事实、停用调度与物理删除是不同操作；本规则不要求重写历史文件，也不凭名称判定垃圾数据。

## 5. 允许的视觉来源

| 来源 | 默认资格 |
|---|---|
| 项目自有原创图片 | 完成严格权属、来源、哈希和质量审核后可作为候选 |
| 委托原创且完整权利已书面转让 | 权利证据通过后可作为候选 |
| 项目独立权重模型输出 | 审核通过后可进入独立谱系候选 |
| 项目独立权重模型失败输出 | 只进入负样本或隔离区 |
| 外部图片或外部模型输出 | 默认禁止；只有当前生效来源政策明确允许且许可审计、来源血缘与机器审核全部通过时可作为候选 |
| AI 辅助冷启动图片 | 只进入独立 AI 辅助谱系，不能声明独立数据或独立权重 |
| 程序结构图、Mask、占位图和调试预览 | 只用于结构验证，不是专业 RGB 目标 |
| 来源不明、许可不明或哈希不一致 | `blocked_source` |

两条训练谱系必须分离：

| 谱系 | 数据资格 | Checkpoint 声明 |
|---|---|---|
| AI 辅助冷启动 | `aiAssistedColdStartEligible=true`、`independentTrainingEligible=false` | `project_owned_architecture_ai_assisted_cold_start_weights` |
| 纯项目独立训练 | `independentTrainingEligible=true` 且通过严格权属门禁 | `project_owned_independent_weights` |

“保存到本地”不等于“独立自研”。使用第三方模型生成的数据训练出的权重必须声明依赖，不能进入独立权重谱系。

## 6. 原图接收与样本类型

原图接收根目录为：

```text
data/world-samples/original-image-library/natural-home-v1/
```

接收程序复制原图和来源证据、计算哈希并写不可变记录。接收不等于训练登记；未完成后续审核和正式 Registry 登记前，任何图片不得进入数据包。

正式样本类型包括：

```text
bootstrap_structure
material_training
transition_training
object_grounding_training
complete_map_training
machine_qualified_positive
machine_negative
judge_gap_negative
blocked_source
```

`owner_approved_positive`与`owner_rejected_negative`只用于兼容历史不可变记录，不得由当前程序创建，也不得作为当前训练资格字段。当前正样本身份统一由`machine_qualified_positive`、`datasetReleaseIdentity`和完整机器审核链表达。

机器失败记录必须明确为机器门禁失败，不得伪造成项目级否决。数据版本发布否决、机器拒绝和审核漏判可以进入失败学习与回归，但不得成为正向 RGB target。

### 6.1 纠错来源的版本兼容接收

现有`intake:original-image`入口接受显式`original-image-intake-request-v2`；常规作者来源仍可按v1接收。已有AI冷启动v1原图及其历史审核可按原版本读取；新增AI纠错原图只通过v2核验来源。旧授权字符串不能再发起生成或入库。v2复用原图库、不可变原图记录及同一索引，不另建来源库或后台。它只接收同一train样本的纠错候选，绑定本规格、父数据包、完整父样本身份、原记录、原WorldFacts、任务、条件、引导图、生成要求、原始输出及归一化证据；实际字节和派生像素必须由程序重算。验证图、challenge与regression内容不得成为该生成请求的输入，历史失败RGB不得冒充权威引导图。

接收结果仍使用`original-image-record-v1`，新增的`sourceCorrection`只记录可追溯派生关系与接收证据。状态保持`ai_assisted_cold_start_intake`，机器及权属审核未完成，`aiAssistedColdStartEligible`与`independentTrainingEligible`均为false；不创建Owner等待状态，不根据调用方的资格布尔值、外部目视意见或局部颜色响应签发`machine_qualified_positive`。失败保留新候选和已写证据，禁止覆盖旧原图、旧审核或活动数据版本。

当前单世界先行MVP中，同一train纠错候选不再以新增的逐对象RGB语义识别、额外对象检查或来源许可文件及其适用裁决作为来源准入前置条件；其缺失不再产生审核阻断。不设置单图“内部允许”或人工审批替代层。保留来源声明及派生记录、实际文件与像素身份、WorldFacts／23通道绑定、既有风格与条件响应／画幅检查、数据内部去重、用途隔离和数据发布门；不得把未执行的对象识别或许可审核记录为通过。该限定不改变已知禁止来源的限制、实际使用权利、安全保护或训练后模型质量审核，也不直接发布新数据或开训。

既有v2接收格式和1.8谱系标记标识原接收身份。重放历史接收时，核验原请求绑定的版本、字节摘要、来源索引及当时的审核输出。可核对[1.7原文](../../data/ai-painter/system-governance/document-baselines/ai-painter-data-policy-1.7-e1555cd1.txt)、[1.8原文](../../data/ai-painter/system-governance/document-baselines/ai-painter-data-policy-1.8-b620c6ef.txt)、[1.9原文](../../data/ai-painter/system-governance/document-baselines/ai-painter-data-policy-1.9-c75029b6.txt)、[1.10原文](../../data/ai-painter/system-governance/document-baselines/ai-painter-data-policy-1.10-66c537ce.txt)与项目外冷归档中的1.11原文。历史接收和审核记录保留原版本及原结论。

以已经发布过单条纠错的64份数据包继续纠正另一条train样本时，接收请求绑定本版正式文件的实际摘要。顶层沿用`original-image-intake-request-v2`，纠错证据使用`source-correction-intake-evidence-request-v2`。本分支的生成只读这一条train样本的权威引导图。接收程序先复现受信父发布的来源、审核、全部成员与用途身份，再核验本次样本的世界事实、条件、引导图、生成请求、原始RGB与归一化结果。机器审核使用现行审核存储规格第5.1节。接收和审核分别保存本次程序、规则和输入身份。

## 7. 单条样本合同

每张图片至少绑定：

```text
sampleId
recordId
capacitySlotId（适用时）
worldId / regionId / tick
dictionaryVersion
directorPlanId / taskPackageId
blueprintHash
conditionPackPath / conditionHashes
imagePath / imageSha256
sourceType / sourcePath / sourceLicense
modelVersion / checkpoint / seed（模型输出时）
machineReviewStatus
datasetReleaseIdentity
capabilityReleaseIdentity（模型生成记录适用时）
legacyOwnerReviewStatus（仅兼容历史记录，可选，不构成当前逐图审核要求）
labels / failureCodes / affectedRegions
trainingUsage / split
createdAtUtc / createdAtAsiaShanghai
```

正式计数还要求：真实文件存在、哈希一致、样本 ID、图片哈希和容量槽位唯一、条件通道顺序正确、来源与审核齐全。

独立训练样本必须验证权利人、原创方式、全球商业使用权、训练权、修改权、转让或再许可权、原创源文件、权属证据路径和哈希；`thirdPartyContentUsed`、`thirdPartyGenerativeModelUsed` 和 `copiedFromExistingWork` 必须全部为 `false`。

## 8. 数据包合同

```text
dataset-package/
├─ manifest.json
├─ source-index.json
├─ splits/
│  ├─ train.json
│  ├─ validation.json
│  ├─ challenge.json
│  └─ regression.json
├─ positive/complete-map/
├─ negative/complete-map/
├─ transition/
├─ object-grounding/
├─ blocked/
└─ reports/data-sufficiency-audit.json
```

数据包发布后不可覆盖。修复标签、替换图片、改变 split、更新字典或增删样本必须建立新版本并保留父版本。

单条train纠错来源通过原`build:ai-assisted-cold-start-dataset-package`入口的显式`--source-correction`分支生成`source-correction-dataset-candidate-v1`。它保存64条来源、四份独立split及父版本绑定，替代项不得复用旧贡献资格；原世界事实、条件和用途保持。候选的`datasetReleaseIdentity`为null，`canStartFormalTraining=false`，不写活动数据指针，不供旧训练Schema直接读取。后续发布采用第8.3节，重新核验现行保留检查并取得独立身份，不恢复第6.1节已删除的审核。

数据包必须绑定字典、来源政策、导演、任务、条件、审核规则和训练配置快照。四个 split 必须同时按图片哈希、来源窗口、结构哈希、条件哈希、主题架构和实例细节隔离，防止同源、变换派生或语义近邻泄漏。

`manifest.json`和`source-index.json`是`datasetReleaseIdentity`的必备构成文件，不是可选附件或本机私有文件。数据发布记录和每个训练能力都必须分别绑定：

```text
datasetPackagePath / datasetPackageSha256
manifestPath / manifestSha256
sourceIndexPath / sourceIndexSha256
trainSplitPath / trainSplitSha256
validationSplitPath / validationSplitSha256
challengeSplitPath / challengeSplitSha256
regressionSplitPath / regressionSplitSha256
datasetSelectionReproductionSha256
```

训练预检必须先从`manifest.json`核对包身份、容量、split计数、字典、条件和发布身份，再从`source-index.json`的正式样本集合读取每条完整记录，最后与四个split文件和Python Dataset实际选中行逐项比较。顶层对象不得当作样本数组，顶层索引总数不得当作批准容量。任一文件缺失、未进入正式代码/数据基线、哈希不符、样本重复、split不符或实际选中行不一致时，必须在GPU消费前失败关闭。

旧发布中的内嵌`samples`或`v7CapacityContributions`可以作为精确溯源输入，但不能替代上述四份独立split绑定。物化缺失文件、修改选中行或改变划分必须形成新发布身份与能力绑定，不得为让校验通过而原地改写旧包。Smoke仍只能用train更新权重；被观察并用于修复的数据必须记录暴露情况，不能继续声称它是未见独立测试。

AI 辅助冷启动数据包固定保存到：

```text
data/world-samples/ai-assisted-cold-start-dataset-packages/<packageId>/
```

通用正式数据包保存到`data/world-samples/dataset-packages/<packageId>/`。两个根目录不是可互换的扫描位置：前者保留AI辅助冷启动血缘，后者承载不属于该血缘的通用正式包。训练活动配置必须绑定精确`packagePath`、`packageId`和SHA-256，读取器不得通过目录优先级、最新修改时间或同名文件猜测活动数据包。

程序只能从正式原图库索引读取机器审核与当前数据版本资格均合格、字段完整且哈希可复核的不可变记录。页面、聊天、临时附件和孤立图片不能直接作为训练输入。

已发布纠错链复核按发布当时的逻辑路径及 SHA 精确匹配。历史程序与文档只允许以有明确登记的原字节留存，仅读取为证据，不得动态执行、替代现行接收器或为新发布放行。当前接收由上层验证父链并组装草案，共用下层只读像素与测量核验。拒绝未知身份及路径替换，不允许从外部注入验证结论。

高清局部监督先核对当前批准的 train 完整身份、纠错版本、许可、原图与条件证据。生成中间件或未发布高清来源只能用于血缘和采样核查。先从已核验的最高合格原件按全局像素坐标取局部及真实上下文，再生成同源低细节对照。派生数据沿用原 split 和样本身份，不新增地图或训练资产，不进入推理。占地、碰撞、可见外观、监督范围和绘制权限分别登记。双读一致部分可作对应部位证据，遮挡、阴影、未知与邻居不得推定为主体。全图条件、局部范围、采样约定、有效区、文件与解码摘要必须可复算。

已登记的 64 张合格完整地图可继续用于现阶段基础绘画研究，受原 48/8/4/4 用途隔离约束。尚未证明足以满足最终生产、微观结构、跨地图及生命演化要求。全库只做来源和质量分布核查，架构选择、调试、学习与保持观察仅可使用登记的训练子集。纠错状态、生成流程、季节和地形分层记录。亮度相邻差经缩放往返的保留比只描述缩放敏感度。不得据此改变样本权重、划分或对原图批处理。最初生成文件仅用于血缘与质量复核，像素差必须同版本且配准可核。额外保持样本不能进入更新顺序，观察窗不替代真实主体。

数字槽位或“样本194”等简称只允许作为页面显示标签，不能成为授权、训练、验证或审核的正式身份。机器合同必须保存完整`sampleId`、split、source-index路径及SHA-256；如果同时存在容量槽位身份，也必须单独保存并验证，禁止从简称反推样本。

### 8.1 不计正式容量的train-only技术实验

主体规格第9.6节定义的有界学习实验可从已绑定train记录建立独立实验选样清单；原始64份包、四份split、图片、条件和历史资格保持原字节。实验清单不是新的正式Dataset Release，不声明64份已通过，也不把实验样本标记为正式`machine_qualified_positive`。其身份及实际读取行必须可重现，依赖清单逐文件绑定SHA，禁止从目录时间或简称取样。

该实验仍核验许可／AI辅助谱系、原图、泰国来源、条件与RGB绑定和现有拒绝证据；已知拒绝的图片不作监督目标。来源依赖和历史暴露不被洗除；由于只消费train且不作未见验证，可记录这些风险并进行受限学习测量，但不能据此放行任何正式划分。仅做训练集诊断与固定最终步Checkpoint，不读取非train内容或指标，不作Checkpoint选优，不改变审核阈值。所有产物属于`ai_assisted_cold_start`实验谱系，不允许转为独立权重或正式阶段父模型。

### 8.2 单世界MVP的公共地理输入与样本泄漏边界

本节只澄清第8节与第9.1节在单世界先行MVP中的来源隔离语义，不降低48／8／4／4用途隔离、challenge未见、来源许可、样本身份、WorldFacts／条件／RGB一致性或GPU训练门槛。

- **必须同组**：同一RGB或其裁切／缩放／修图派生；同一监督母版、标签或样本特定几何；生成一个样本时读取另一样本的RGB、条件、结构实例、人工修复结果或评估反馈；以及已复现的邻区联合几何、边界水流配对等样本特定生成上下文。
- **继续跨组阻断**：不同split的主要样本来源窗口存在正面积重叠；图片、条件内容、world、主题架构或实例身份重复；当前模型谱系把非train内容用于权重更新，或把challenge内容／指标用于训练、调参和Checkpoint选择。
- **不自动构成同组**：样本只因来自同一公开数据提供方、同一泰国区域、边界相接，或在拆分前由固定且不读取任何样本RGB、监督目标、人工修复或评估反馈的公共区域预处理，共享DEM、土地覆盖等外生测量输入。此类输入必须记录数据身份、固定算法和实际用途；它只证明公共协变量共享，不证明目标泄漏，也不证明样本已合格。
- **证据不足**：无法证明预处理在拆分前冻结、无法排除样本目标或评估反馈进入计算、或依赖实际承担样本特定生成上下文时，状态必须为`indeterminate_due_to_missing_evidence`并阻断资格；不得默认安全，也不得把全部未知关系合并成一个大组。
- **验收目标**：当前challenge验证的是未参与当前适用模型训练和选择的结构／条件到RGB映射，不声明跨国家、跨生态区或完全独立公共地理底图的泛化能力。进入多区域扩展时必须建立新的地理外推数据版本和验收合同。

正式机器分类合同为`data/ai-painter/system-governance/ai-painter-mvp-source-isolation-classification-contract-v1.json`。分类器只能裁决已绑定的关系记录；它不能从缺少记录推导合格，也不能直接签发数据、模型或GPU资格。

### 8.3 同一train纠错数据发布与读取兼容

从完整训练图分析单个对象时，应分别核对原始生成源、正式入库图、训练张量、条件与实例表的身份，以及画面中的对象是否对应目标事实。前者记录各层摘要对象、版本、转换算法及坐标映射；后者记录可见依据及歧义。文件字节、解码像素和张量的摘要不得混用。身份一致不保证语义一致。疑似错位或遮挡不明时保留原记录与待核理由，不由诊断直接修改条件、图片或发布身份。

原构建入口的`--source-correction`分支接受`source-correction-dataset-release-request-v1`，显式绑定候选Manifest和同图审核记录。`operation=verify`只做CPU复算，`operation=publish`形成新发布包；不新增后台或API。发布和读取均不得相信请求中的资格布尔值，须核验实际程序、来源记录、图像与条件绑定，并复算审核规格第5.1节保留的风格、条件响应和画幅检查。

发布格式为`ai-painter-stage4-source-correction-release-v1`，包含新Manifest、source-index及四份membership文件。仅允许合格父64份数据中的一条train样本被已接收候选替代，其他63条逐字段不变；四份用途只允许对应train样本ID替换，条件和WorldFacts不变。新记录保存纠错来源与新审核，不继承该样本旧贡献资格，不把已删除审核记为通过。

当父包本身已有单条纠错时，按父发布原有验证程序、规则、来源索引和审核证据核验其不可变身份。对照直接父版本检查本次替换，其他63条中此前已纠正的样本必须连同其来源和审核绑定逐字段保留。无法复现父发布、未知父身份、自引用及循环谱系均拒绝。历史复现成功只证明父版本来源；本次候选仍须完成现行审核和独立发布。新的数据发布不授予执行、GPU或模型发布资格。

现有Python `load_package`和`SplitReleaseDataset`按新格式复算不可变发布身份、父版本、全部成员与实际文件、分项核验及实现绑定；原格式分支保持。未发布草案仍不能直接作为训练发布包。复用父版本已合格的冻结基础资产时，须保持其原资格和Checkpoint身份，不冒称在新包上重新训练；不得继承失败Denoiser、旧CPU／GPU执行资格或旧训练许可。

发布不修改活动数据指针或当前执行登记，不启动GPU／训练，也不授予模型、Stage4或Runtime资格。新训练仍按既有流程取得自身同包准备与执行证据。验收覆盖真实发布及Python数据读取、63条和四份用途不变、错误来源／审核／图片／条件／split拒绝、重复发布不覆盖、历史格式兼容和旧证据保持。

## 9. 完整地图结构唯一性

不同文件哈希、条件 ID、真实测量窗口或结构身份只证明记录不同，不能证明内容不同。出图前和接收后都必须比较当前数据集及全部成功、待审、机器失败和数据版本发布否决历史。

道路比较至少覆盖：入口侧、边界接触顺序、跨度方向、主要转弯序列和道路—水体关系。

水文比较至少覆盖：进出边界、主河数量、支流、分汊、汇流、分流、回流、岛体、回水洼地、岸线包围关系和主要弯曲序列。

整体骨架比较至少覆盖：连接拓扑、道路、水文、生态分区、自然边界、对象组织和阅读层级。

坐标变化、宽度变化、换色、换季节、左右互换、镜像、旋转或轻微形变不能把同一语义模板变成新样本。正式机器规则由 `data/ai-painter/system-governance/complete-map-semantic-topology-diversity-contract-v1.json` 提供。

### 9.1 单世界先行MVP的阶段隔离

本节只对单一原始自然世界的先行MVP生效，不取消第9节及MAP-023／MAP-024的长期要求，不扩展至人物、建筑、多区域或批量世界交付。

- **隔离项**：与全部历史成功、待审、失败及否决地图进行结构／实例细节创作唯一性比较。该项在本阶段标记为`deferred_out_of_current_mvp_scope`，不作为本阶段训练、候选或发布的阻断条件；不得标为`passed`，不得宣称已经完成全历史唯一性验证。
- **保留项**：当前64份数据内部的结构／内容去重与独立容量、48／8／4／4用途、来源许可、派生及上下文依赖、空间来源隔离、适用模型谱系的训练／选择历史、challenge未见与regression用途限制，以及WorldFacts／条件／RGB一致性。历史资料若用于判定泄漏或权属，仍须读取核验，不能因同时参与创作唯一性检查而全部跳过。
- **保留资产**：原唯一性规则、程序、合同及成功／失败证据原样保留，不移入退役目录，不删除，不覆盖旧裁决。只调整新作用域的要求适用性；旧候选仍保留原资格与失败状态。
- **作用域绑定**：新数据、能力及执行身份须共同绑定本节文档版本、隔离要求ID、仍生效要求和恢复条件。身份缺失、范围不符或同时含泄漏风险的发现不得静默过滤；混合发现须分别给出创作唯一性与数据隔离结论，不能通过删除整个历史审核结果放行。
- **恢复条件**：在进入多区域扩展、批量世界生成，或任何声明全历史结构／细节唯一性的后续能力前，恢复第9节完整检查并取得真实证据。恢复时复核历史资产和适用实现；本阶段产物纳入后续比较库但不得自动取得完整资格，未通过则阻断后续扩展，不追改本阶段原始记录。
- **程序边界**：当前为`program_adoption_pending`。必须先完成版本化适用性处理及正反测试，证明本阶段只隔离创作唯一性、泄漏等保留项仍会阻断、超范围自动恢复完整要求，然后才能由本地程序签发新作用域结论。文档更新不产生训练许可，也不把旧仅阻断预检改写为成功入口。

实现责任：[`ai-painter-mvp-requirement-scope.mjs`](../../scripts/lib/ai-painter-mvp-requirement-scope.mjs)承担保守分类；[`inspect-ai-painter-mvp-requirement-scope.mjs`](../../scripts/inspect-ai-painter-mvp-requirement-scope.mjs)只读取显式绑定的历史诊断及其输入字节，生成独立作用域评估，不重新扫描历史或更新生产登记。该评估不替代新数据／能力／执行绑定，也不能直接用于训练放行；生产接入须消费合格的新作用域身份并重新核验保留要求。

## 10. 区域连接资格

区域连接的正式机器合同为`data/world-samples/world-connectivity/world-connectivity-contract-v1.json`，合同身份固定为`natural-home-large-world-connectivity-v1`。本规则只定义长期数据资格，不复制某次覆盖数量、审核结果或运行状态。

完整地图只有绑定自身合法区域连接事实后，才能声明大世界连接资格。每条记录必须包含：

```text
connectivityBlueprintId
regionId
edgePortIds
pathGraphId
hydrologyGraphId
walkableGraphId
```

通用连接 Schema 不等于具体连接实例。`region-0001` 等实例只能用于其对应运行区域，不能作为所有训练样本的默认蓝图。同一具体连接实例及其变换版本不得多次计入容量。

每个区域至少与一个相邻区域形成双向配对且可达的通行连接；存在跨界水体时还必须证明水文连续。内部湿地、封闭池塘、少水和无水事实必须保留，不得被统一改造成跨区域河流。

## 11. 季节、生态和对象覆盖

第一版 MVP 使用 `mainland-southeast-asia-tropical-monsoon-natural-home-v1`，并覆盖湿季、湿转干、干季、干转湿。环境对象至少包含：

```text
season
monsoonPhase
environmentState
weather
lighting
groundMoisture
visibility
sourceSnapshotId
```

来源记录、环境快照、WorldFacts、导演、任务包和生成请求必须使用同一环境身份。不得将雨季文本硬编码到所有条件，也不得为无水条件新增水体。

植物覆盖按区域、物种、生命周期、季节、健康、资源状态和视觉变体审计。覆盖单元不是强制图片数；一张合格原图可以覆盖多个有证据支持的单元，但重复裁切、近重复图片和噪声变体不能增加充足度。

从整图取得的局部窗口、轮廓及多尺度视图沿用父样本的来源、许可、用途和划分，不自动成为独立训练资产。覆盖规划、图库登记、实际进入训练、可辨认的个体和通过能力验收分别核算。跨世界的季节差异不能证明同一个体的生长过程；时序结论需同一世界、同一实体的有序状态及相应可见证据。

### 11.1 人物、动物与动态数据资格

自然地图64份容量只证明其发布范围，不是人物外貌、五类动物或时序数据的充足性结论。生命数据仍进入第8节既有正式包目录，以新`packageId`和数据发布身份隔离，不新增平行数据根，不覆写自然地图包。

| 数据类别 | 必备约定 | 数据合格条件 |
|---|---|---|
| 紫微／八字外貌映射 | 文本或规则来源、版本、权利、原文定位、结构化游戏规则、参数与单位／范围、缺时辰路由、精度和冲突处理 | 不把相术当现实人体科学；输入合法、规则可重现、正反边界测试齐全 |
| 《麻衣神相》等候选资料 | `research_candidate`标记、准确书名／版本／出处及待研究问题 | 尚未规则化时不可进入外貌生成；文档提名不等于资料已获得或已获使用权 |
| 五类动物名录 | 五个唯一`animalTypeId`、明确分类层级、每类至少一个真实`speciesId`／学名、区域分布、生境、状态及来源 | 不将别名、颜色、图片或个体计为新类型；在版本化名录完成前标记不可用于正式生命能力 |
| 形态与状态参数 | 物种／人物身份、初始形态、单位／范围、状态、原因、可见体征、适用条件及不适用项 | 真实生物事实与游戏抽象规则分开；不编造数值，不给所有物种套用同一尺度或症状 |
| 生命视觉样本 | 上述档案与状态hash、实体ID、姿态／位置／遮挡、完整RGB、来源权利、质量和语义审核 | 外部文字／分布事实许可不自动包含图片训练权；图像仍遵守第5节来源政策 |
| 时序样本 | `sequenceId`、实体／世界／region／tick、前后状态、变化事实、稳定身份、时间间隔、帧hash | 非法跳变、无原因换体型或逐帧换人不能作合格正样本 |

train／validation／challenge／regression除地图来源窗口外，必须按人物身份、动物个体、同一生成谱系及完整时序片段分组隔离；相邻帧、同角色换背景或裁切增强不得跨组制造假泛化。每个已发布类型和支持状态均需覆盖审计与固定正反样本；具体张数、状态组合和阈值在新数据／审核合同中预先登记，缺少覆盖不得宣告完整MVP合格。

用户出生资料按最小必要原则处理：训练／图像生成消费派生游戏档案和受控来源引用，普通样本日志、公开预览与运行监控不得展开原始出生资料。不得以人类真实健康信息作为未获许可的症状训练输入。

### 11.2 生命规则、名录及参数域的注册合同

本节是生命**静态数据与规则内部结构**的唯一补充定义。来源和训练用途资格沿用第4—11.1节；总体架构第4.1节的顶层对象不在此重复定义；运行输入输出、动作和建议处理见主体规格第18.8节。新增记录须有对应机器Schema及迁移测试；文档定义、静态注册、能力发布和生产采用分别判断，不改写旧自然数据或旧失败。

#### 11.2.1 公共引用与身份

以下为新生命记录的目标字段，不表示现有API已上线。记录进入既有正式包目录，以独立packageId隔离。

| 字段 | 类型及判定 |
|---|---|
| schemaVersion、recordId、recordVersion、packageId | 非空有界字符串；Schema必须登记，ID/版本同包唯一；不支持的版本拒绝，不凭名称采用最新目录 |
| producerId | 由固定生产者上下文确定，不能由调用方自称；消费者核验该生产者对本类记录的写入职责 |
| payloadRef | 登记制品引用：artifactId、schemaVersion、sha256；sha256计算冻结payload实际字节，固定读取器解析artifactId并复算，不接受任意文件路径或仅格式正确的摘要 |
| sourceRefs、qualificationReportRef | 引用既有来源记录/版本/权利/定位及真实资格报告，复用原来源Schema；候选、metadata-only、不合格或不可读来源不得取得超出自身层级的使用资格 |
| domainRegistryRef、serializationPolicyRef | 分别绑定本节参数域及确定性编码策略的实际版本/内容；编码策略须明确字段、集合顺序和数字编码，业务payload不含自己的hash或读取时间，避免自引用 |
| predecessorRef | 首版为null；后续指向真实前版；换规则/范围/来源须新版本，不覆盖旧角色/名录或删除原失败 |
| limitsRef | 固定资源合同，必有单记录字节、条目数、读取深度、总读取字节量和耗时毫秒上限（均为正安全整数）；任一缺值在读取/执行前拒绝，无默认无限值 |

本节和AI Painter主体规格第18.8节统一使用上述制品引用语义。读取时校验实际字节、Schema、生产者职责、适用版本和用途；不能以caller的qualified/passed布尔值注册。档案的contentHash按其注册编码策略映射到确定的业务payload；原字节文件hash与业务内容hash必须声明各自范围，不互相代替。日期/时间字段保留原事件时间与核验时间，未知原时间为null，不用接收时间冒充。

#### 11.2.2 参数域与规则判定

每个参数域条目必须有：parameterId、valueType、appliesTo、originKind、sourceRefs、unit、allowedValues或closedRange、precision、missingPolicy、conflictPolicy。appliesTo指向角色/物种及适用状态/条件；originKind区分真实资料事实和虚构游戏抽象，不能由后者反证现实医学或生物测量。

- 数字/整数域的unit、有限闭区间和量化精度必填；无量纲亦显式声明。枚举/布尔域用明确合法集合，数值范围不适用标为null并说明。单位转换须绑定有来源的转换规则，不能将tile、像素、米或tick、秒默换。
- 取值按valueStatus区分available、unknown、not_applicable：available必须有合法非null值；unknown值为null并给reasonCode；not_applicable值为null且有适用性规则和来源依据。缺字段是Schema错误，非法值是拒绝；二者不能改成unknown以消除错误，unknown不能填0、健康或静止。
- 需要该参数的消费者遇unknown/N-A，只能按登记的适用规则判为不可用/不适用，不能继续依赖计算再宣称通过。零是有明确量纲和域内依据的真实值。
- conflictPolicy明确reject或有依据的priority及有序规则ID。独占输出同时命中多条而无合法优先级、前置条件不可判定、循环依赖或真实来源冲突未解决时均拒绝；不得临时平均、选最有利值或改阈值。真实资料冲突的处理须有资格证据，单写一个priority不授来源权威。

参数域记录只规定可判定结构；具体物种测量、症状和游戏参数必须填入有来源/明确抽象的实际版本。资料不足时该参数不可消费，不在文档伪造科学数字。

#### 11.2.3 人格与初始外貌规则注册

AppearanceRuleRegistration复用11.2.1，另必有ruleSetId、inputSchemaRef、supportedInputModes、supportedMappingModes、presentationDomainRef、rules、outputDomainRef和testEvidenceRefs。人格和外貌为两个输出；复用来源不表示Painter可以由人格标签猜脸。

每条rules记录必有ruleId、适用谓词、所需输入字段/依赖规则ID、输出parameterId、固定登记的运算或查表实现引用、missingPolicy、conflictPolicy及原文/原创游戏映射来源定位。运算引用只能由受信规则解释器/固定实现执行，不接受任意脚本路径。规则依赖必须有向无环，全部输出属于声明域。

输入完整度及紫微/三柱/不可用路由只引用AI Painter主体规格第18.2节；原始出生资料用受限引用，普通规则payload、Painter样本与预览不带其原值。现实/平行人格模式与性别呈现独立；不支持的模式或平行外貌变换返回不可用，不能以性别反转、大限顺逆行、默认男性或数值取反替代。

**生产者与消费者：**来源/规则构建器提交候选；受信数据验证者重算来源、域、依赖和测试后登记静态资格；人格/外貌构建器只消费适用规则，输出架构第4.1节档案；导演/Painter只消费合格派生档案。静态规则登记不签发模型、RGB或Runtime资格。

**注册必要条件：**每条有使用资格和精确定位；输入/模式/域/缺失冲突均完整；同输入/规则/seed的固定编码输出相同；域边界及拒绝测试通过；真实资格报告绑定实际payload/实现/测试。任一缺失产生具体错误路径及reasonCode，不留下无处理条件的“待定”。

#### 11.2.4 五类型名录、物种及领域规则

AnimalRoster的顶层身份与数量沿用架构第4.1节和主体第18.3节；其payload至少包含以下内部结构：

| 内部结构 | 必填内容与约束 |
|---|---|
| classification | 分类层级、分类依据引用、类型唯一性与别名归一规则；不能只给五个无解释标签 |
| types | 恰五个互异animalTypeId；每项typeDefinitionRef和非空speciesRefs；同物种改名/同别名不可重复贡献类型覆盖 |
| speciesRecords | 真实speciesId、学名、别名、分类来源、首区分布/生境证据、适用环境谓词、morphologyDomainRef、stateRuleSetRef、actionSetRef、visibleSymptomRuleRef和明确N-A项 |
| stateRules | 每条ruleId、实体/物种适用性、from/to状态、原因事件类型、时间/资源/环境条件、受影响动作、可见体征及来源；禁止改变稳定身份 |
| coverage | 逐类型/物种/支持状态/动作的覆盖单元、固定正反样本引用及缺口；样本/序列数量及审核标准绑定已冻结数据/审核合同，不能用自然64图补充分子 |

形态、尺度、营养/疲劳及活动范围使用11.2.2统一参数域，不另造同名单位或把人的症状强套所有物种。动作内容由AI Painter主体规格第18.8节登记，数据记录引用其版本；静态真实生物依据和游戏行为抽象分开。物种分布事实不等于每个窗口中必有该物种，文本/分布权利也不等于训练图像权利。

**生产者与消费者：**生态资料构建器产生名录/物种候选；数据验证者登记资格；世界实体/生命Runtime验证名录、生境、位置和规则后形成个体；导演和审核器消费相同名录/档案/状态引用。不能把候选allowedBiomes、历史dictionary_only词条或调用方“已审核”当准入。

**准入判定：**五类型唯一且各至少一真实物种；别名/交叉分类不重复计数；每物种来源/权利/首区生境合格；参数域/动作/状态引用完整且可解析；缺口不在所宣称发布范围内；来源及资格报告实际hash匹配。缺一项拒绝相应能力，保留候选，不阻断不消费它的先行自然/人物场景。

#### 11.2.5 正反验收与版本保留

正例至少覆盖合法完整/缺时辰规则输出、同输入同seed确定性、独立实例身份、五类型与每类真实物种、单位转换/合法零值、适用N-A和完整来源。反例覆盖非法日期/计算错误伪fallback、规则依赖环、重复/未解冲突输出、单位混用/越界/缺字段、候选文献冒正式公式、别名/图片凑类型、错误生境/无图像权利、篡改引用或缺资格报告。拒绝保存具体字段/规则ID、原原因和实际版本，不能写入正式档案/世界。

四split、身份/谱系/完整序列隔离仍以11.1为唯一原则；本节只要求其覆盖单元和测试证据可解析。新规则、参数或名录版本需重新验其变化及受影响消费者，原数据/判定不改写。

## 12. 自动保存与失败处理

数据接收、数据包构建、训练、验证、推理、审核和失败必须由程序自动保存：

- 输入身份、来源、许可、版本和哈希；
- UTC 与 Asia/Shanghai 时间；
- 数据集和 split；
- 条件、配置、模型和父 Checkpoint；
- Token、硬件、耗时和进程结果；
- 图片、审核、失败码、受影响区域和修复目标；
- 不可变 Run 记录、SQLite artifact/event 索引和查询指针。

生成前失败必须明确 `imageGenerationStarted=false`；训练前失败必须明确 `gpuTrainingStarted=false` 和 `checkpointCreated=false`。秘密不得进入日志或证据。

历史失败只能由新记录复审，不能覆盖。算法修复必须用同一图片完成回归，证明旧通过继续通过、旧拒绝继续拒绝且阈值未被放宽。

## 13. 数据版本与训练变更边界

训练数据合格不构成模型能力通过，阶段闭环通过也不构成能力版本已经发布。新增或修改数据、划分、模型、训练计划和审核阈值必须形成独立能力版本变更；已发布能力版本内的生成、validation、预览复现、机器审核、失败关闭、RuntimeFrame发布与终态记录由本地程序自动完成，不得拆成新的人工签署请求。

程序不得从编号、队列、旧执行包、页面状态或聊天中的“允许”“继续”推导数据或能力资格。同一条件已有待审、通过或失败历史时，重试必须符合当前能力版本的次数和停损合同；真实失败路线重启必须由本地系统建立新的隔离能力版本并重新完成机器门禁。

### 13.1 资产保留与清理判定

JSON、hash文件、重复指针与大文件不能仅凭扩展名或数量判为垃圾。必须先按引用图和资产角色分类：现行发布依赖、冻结基础模型、合法旧数据来源、历史失败证据、可重建派生缓存、未被引用的临时文件。被拒绝Denoiser只保留复核，不得加载；明确登记的项目基础Autoencoder可以按冻结角色保留复用，两者不能混称“沿用旧模型”。

清理候选报告必须记录绝对路径、真实物理目标、大小、重解析点、当前引用、不可变证据依赖、可重建命令及恢复方式。活动任务、现行发布、父资产、失败终态或未完成事务引用的对象不能删除。迁移／去重／清理须在对应任务和安全边界内执行，不能由文档整编顺带触发；删除前必须证明无引用并具备备份或可验证重建方案，不能把运行证据删掉掩盖失败。

## 14. 数据验收标准

数据包只有同时满足以下条件才能进入对应训练门禁：

1. 样本文件、记录、来源、许可和哈希完整。
2. WorldFacts、导演、任务、23 通道和 RGB 身份一致。
3. 实际 Dataset 选中行与 Manifest、容量和 split 完全一致。
4. challenge 与 regression 未参与训练或 Checkpoint 选择。
5. 主题架构、实例细节、道路、水文、岸线和整体骨架无历史重复。
6. 机器审核、数据版本发布资格和用途资格符合当前谱系。
7. 失败记录、旧版本和被撤销容量完整保留且未混入正样本。
8. 训练程序能够从不可变数据包复现同一选择结果。

具体数据包 ID、样本数量、活动版本、运行结论和哈希只从机器记录读取，不写入本规格。
