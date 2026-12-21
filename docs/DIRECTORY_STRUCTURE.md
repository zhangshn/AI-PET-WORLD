# AI-PET-WORLD 文档与项目目录结构

更新时间：2026-12-21 13:14:03 +08:00

状态：active-directory-reference

文档版本：`AI-PET-WORLD-DIRECTORY-1.36`

生效日期：`2026-12-20`

替代版本：`AI-PET-WORLD-DIRECTORY-1.35`

文档状态：`active_normative_target`

程序符合状态：`program_adoption_pending`

Codex等外部执行智能体不得超出当前用户任务范围；本地程序在生效业务、安全和机器合同内自主运行，不从聊天或本句推导逐步Owner审批。

## 1. 项目根目录

| 路径 | 唯一职责 |
|---|---|
| `README.md` | 项目总入口、两大核心业务和当前工作导航。 |
| `AGENTS.md` | 所有智能体必须执行的读取顺序和边界。 |
| `docs/` | 当前有效的业务、架构、数据定义和程序契约；不保存旧文档。 |
| `src/` | 页面、API、AI 管家、世界 Runtime 和游戏地图代码。 |
| `src/shared/ai-console/` | 页面、API与后端共用的控制台目录、观察类型和纯映射；不得依赖页面层。 |
| `ml/ai-painter/` | 本地视觉模型、训练、推理和数据处理。 |
| `scripts/` | 自动检查、训练、推理、审核、归档和合成入口。`scripts/patches/` 随源码交付，存放按依赖版本锁定的安装补丁。Sharp 0.35.6 的补丁使 ESM 入口仅导入实际使用的版本比较函数；由 `npm ci` 的 postinstall 应用，普通检出须复测图像读写和 14 条正式路线的完整文件摘要。 |
| `data/` | 可版本化的结构化事实、字典导出、训练样本和正式记录。 |
| `.runtime/` | 程序自动生成的运行状态、图片、模型、日志、审核和失败证据。 |

`npm run check:dependencies`只读检查`src/`和`scripts/`中的JS/TS依赖，覆盖`.js`、`.mjs`、`.cjs`、`.jsx`、`.ts`、`.mts`、`.cts`和`.tsx`，不装载或执行被检查模块。直接导入、转导出及字面量`require`形成的循环、语法错误或未扫描的符号链接必须使检查失败；纯类型引用不计为运行依赖。延迟`import()`形成的循环同样必须使检查失败；计算生成的模块路径和无法静态解析的本地引用必须分别报告，不能静默视为不存在，也不能仅据此删除文件。该检查纳入既有CI；通过只说明本次静态检查范围满足要求，不代替运行路径、Python/原生代码依赖和业务闭环验收。

已存在的样式、图像、字体和JSON资源引用单列为资源依赖，不混入“代码模块无法解析”数量。`src/`和`scripts/`不得导入`.runtime/`中的历史脚本作为可执行实现或测试辅助模块；即使该目标文件缺失，此类静态引用也必须使检查失败。仍使用的测试辅助逻辑放入`scripts/tests/helpers/`，私有测试制品继续放在隔离的运行目录；迁移时保留历史脚本原字节及其证据，测试辅助程序不得提供正式世界或历史实际运行的替代入口。

活动项目只保留当前版本运行、构建、开发维护、验收和恢复确实需要的代码与数据。判定依据为现行服务、页面、API、CLI、包脚本、注册表或维护流程对具体文件及版本的真实调用。旧版本内部引用、历史实验能够运行或专属测试仍存在，不能单独证明当前需求。

确认退役或已被替代的实现、策略、版本专属夹具、报告和实验数据统一存放在项目外既有冷归档。迁移先登记原路径、目的路径、大小、SHA-256及恢复方式，实际读回后解除工作区副本。同步移除旧命令、生命周期钩子、路由、控制台选项和可执行占位文件。隔离验收须核对活动目录、普通新检出、发布或打包文件、真实入口和现行存档恢复。

现行程序只加载当前有效实现。历史读取按已登记版本及冻结摘要从外部存储取证。原件缺失时，记录缺件和读回失败。历史读取不得执行归档字节或授予当前资格。保留已验证的生产数据、恢复绑定及访问保护。

同次原生执行的 CPU 验收收尾由持有私有执行证明的 `owned-native` 执行器承担；包解析与报告校验仍由既有 `package-chain` 提供。包解析器不得为完成验收反向导入执行器，调用方不得自行构造或重新登记执行证明。职责移动必须保留同次调用、清理确认、报告身份与输出预算校验，历史源码与冻结资格摘要保留原值。

审核恢复的输入读取、历史身份和累计预算校验放在同一模块目录内的 `review-context` 内部组件；审核编排与原生执行器共同依赖它，校验组件不得反向依赖执行器、CLI 或状态发布。原审核模块可转导出原有只读接口以兼容调用者，不另建校验实现；历史固定条件与预算保留不变。源码依赖检查还须拒绝重复的运行时导入本地绑定，不能将仅通过语法树解析等同于模块能够装载；入口迁移须验证实际模块装载及默认依赖接线。

## 2. 正式文档目录

```text
docs/
├─ DOCUMENT_AUTHORITY_INDEX.md
├─ DOCUMENTATION_POLICY.md
├─ BUSINESS_SPEC.md
├─ ARCHITECTURE.md
├─ LOCAL_SELF_DEVELOPED_AI_CAPABILITY_AND_CODEX_MIGRATION_ARCHITECTURE.md
├─ DIRECTORY_STRUCTURE.md
├─ LOCAL_BACKUP_AND_WORK_LEDGER_SPEC.md
├─ game-world-generation/
│  ├─ README.md
│  ├─ DOCUMENT_INDEX.md
│  ├─ CURRENT_EXECUTION_GUIDE_20260710.md
│  ├─ AI_PAINTER_FORMAL_IMPLEMENTATION_SPEC.md
│  ├─ TRAINING_DATA_AND_SOURCE_POLICY.md
│  ├─ REVIEW_AUTOMATION_AND_STORAGE_SPEC.md
│  ├─ FLOWING_WATER_CONNECTIVITY_AND_NOVELTY_SPEC.md
│  ├─ CROSS_MODAL_RGB_COLLAPSE_PREVENTION_SPEC.md
│  └─ CROSS_MODAL_RGB_GATE_THRESHOLD_ALIGNMENT_20260802.md
├─ ai-console/
│  ├─ README.md
│  ├─ AI_CONSOLE_FORMAL_PRODUCT_AND_INFORMATION_ARCHITECTURE_SPEC.md
│  ├─ AI_CONSOLE_FUNCTIONAL_SPEC.md
│  ├─ AI_CONSOLE_ARCHITECTURE_SPEC.md
│  ├─ AI_CONSOLE_INFORMATION_ARCHITECTURE_AND_UI_STANDARD.md
│  └─ AI_CONSOLE_DATA_DICTIONARY_AND_API_CONTRACT.md
├─ world-visual-data-dictionary/
└─ ziwei/
```

| 路径 | 稳定职责 |
|---|---|
| `docs/DOCUMENT_AUTHORITY_INDEX.md` | 文档优先级和正式入口。 |
| `docs/BUSINESS_SPEC.md` | 两大核心业务和长期业务边界。 |
| `docs/ARCHITECTURE.md` | AI 管家与类地球世界的长期架构。 |
| `docs/LOCAL_SELF_DEVELOPED_AI_CAPABILITY_AND_CODEX_MIGRATION_ARCHITECTURE.md` | 本地自研AI能力建设、任务执行和Codex职能迁移主体架构。 |
| `docs/LOCAL_BACKUP_AND_WORK_LEDGER_SPEC.md` | 本地数据总汇、手动备份、工作台账与计划对照的单模块规格；包含接口、数据目录和分段验收，不建立第二计划表。 |
| `docs/game-world-generation/` | AI Painter正式主体、数据来源、审核发布、补充合同和唯一模块计划表。 |
| `docs/ai-console/` | 新AI控制台的平台总纲、功能规格、系统架构、信息架构与UI标准、数据字典与API合同。 |
| `docs/world-visual-data-dictionary/` | 分层视觉事实、对象、地形、过渡、失败码和训练标签。 |
| `docs/ziwei/` | AI 管家人格数据子系统的稳定合同。 |

项目唯一模块计划表：

```text
docs/game-world-generation/CURRENT_EXECUTION_GUIDE_20260710.md
```

## 3. 文档清理边界

| 内容 | 处理规则 |
|---|---|
| 旧计划、旧进度表、阶段闭合报告 | 删除，不保留 Markdown 历史副本。 |
| 重复业务说明和重复架构说明 | 合并进 `BUSINESS_SPEC.md` 或 `ARCHITECTURE.md` 后删除。 |
| 当前地图架构规格 | 严格保留目录索引登记的3份核心规格和3份水文/跨模态补充规格，由当前执行指南按任务导航。 |
| 世界视觉数据字典条目 | 84 个条目保存在单一结构化 JSON 权威源；Markdown 只保留 README 和完整打印稿。 |
| 智能体读取视觉字典 | 只读 README、当前导出 JSON 和任务涉及条目，禁止默认全量读取。 |
| 页面与自动化锁定规格 | 保留；程序检查直接依赖这些契约。 |
| 图片、JSON、模型、训练日志、审核记录 | 不属于文档清理范围，继续由程序自动保存。 |

禁止创建 `history/`、`old-docs/`、`archive-docs/` 或新的平行计划目录。

## 4. 两大业务代码边界

| 核心业务 | 主要代码边界 | 主要文档边界 |
|---|---|---|
| AI 管家人格与角色自主 | `src/ai/personality-core/`、`src/ai/destiny-core/`、相关管家运行模块 | `docs/BUSINESS_SPEC.md`、`docs/ARCHITECTURE.md`、`docs/ziwei/` |
| 类地球世界自主运行与生长 | `src/world/`、`src/app/world/`、世界相关 API | `docs/game-world-generation/`、`docs/world-visual-data-dictionary/` |

AI Painter 是类地球世界的视觉表达系统，不能决定世界事实：

| 路径 | 职责 |
|---|---|
| `ml/ai-painter/` | 本地模型训练和推理。 |
| `src/app/ai-console/` | 整个本地自研AI平台的固定应用壳、四个外层业务Frame、十个内层模块Frame和52个二级工作页。 |
| `src/app/ai-console/ai-console-theme.module.css` | V19明亮企业控制台主题；统一暖灰白Canvas、白色主体、冷灰白导航/字段层、十模块身份、四Frame身份、状态和资源数据通道，供一级页、七类二级呈现、控制合同与实时观察面共同继承。 |
| `src/app/api/ai-console/` | 新平台自有的目录、工作页只读查询、精确证据详情和独立控制API；`observability/current-execution`是唯一AI Painter当前执行查询入口，只读取受验证当前登记，不调用旧页面API；控制面开放主登记核验与V11至V16固定新平台登记。 |
| `src/server/ai-console/` | 新平台受信投影与模块适配器；当前身份只经`ai-painter-current-execution-projection.ts`读取固定当前登记，禁止扫描回退。独立历史观察按控制台数据API合同第3.2.4节读取派生索引并适配原始证据，不改当前身份或资格；其他模块仍读取固定新平台登记。 |
| `.runtime/ai-console/training/history-index-v1.sqlite` | V23可恢复派生历史观察索引，仅后台有界写入、GET只读；源证据缺失与冲突不靠改写历史消除。 |
| `scripts/index-ai-console-training-history.mjs`、`src/instrumentation.ts` | 独立历史后台批次及Node服务生命周期接入，不使用训练启动器、不由GET启动、不影响当前执行或实时资源观察。 |
| `scripts/lib/ai-console-training-history-index-writer.mjs`、`ai-console-training-history-discovery.mjs` | 派生历史索引写入与受限发现实现，禁止放入只读投影目录或被GET间接导入。 |
| `D:/AI-PET-WORLD-DATA/catalog/ai-pet-world-catalog.sqlite` | 既有存储目录与迁移索引，历史观察仅参数化只读访问；路径推导run_id和迁移时摘要不等于当前Run及内容核验。 |
| `D:/AI-PET-WORLD-DATA/cold/runs/` | 已登记冷层归档根；历史读取须核验迁移映射与归档清单，不以整个D盘为允许根，不复制第二套可写业务身份。 |
| 项目外同卷离线备份归档根 | 仅保存已完成迁移留下的旧物理备份，具体绝对位置及恢复映射登记于既有catalog和迁移证据。不得自动作为训练、世界、控制台文件读取的允许根；不在代码检出目录继续堆放旧备份。 |
| `src/server/ai-console-observability/` | V20新平台本机精确实时观察服务与V17训练遥测登记；固定只读探针采样CPU、内存、磁盘、GPU、显存、温度、功耗和训练特征进程，并输出序号、毫秒起止时间、采样耗时和逐通道时间。训练语义只读新平台独立遥测库。该目录不属于Stage4训练、验证或审核实现。 |
| `src/server/ai-console-control/` | 新平台受控写入与持久化服务；负责回环操作员会话、同源与CSRF复核、任务登记、能力候选/资格/非活动发布登记、模型结构/非活动训练计划登记、主登记核验、幂等回执、控制事务、正式证据索引、终态任务胶囊库和政策边界报告库；当前不包含训练运行或Runtime执行器。 |
| `data/ai-console/` | 新平台独立主登记与Schema；当前固定登记15个基础记录集，并定义控制、任务、能力生命周期、训练设计、审核裁决、证据、任务胶囊和政策边界报告Schema，使用`new_ai_console_only`来源边界、可信写入器、单调修订和SHA-256，不保存或迁移旧训练页面内容。 |
| `.runtime/ai-console/control/command-receipts/` | 新控制台安全命令不可变回执；当前只保存`verify_primary_registry`结果，使用确定性命令身份、仅创建写入和回执SHA-256。 |
| `.runtime/ai-console/control/control-event-ledger-v1.jsonl` | 新控制台V5后安全命令的追加式事件主表；事件使用单调序号、前序摘要、事务身份和回执证据绑定。 |
| `.runtime/ai-console/control/control-event-ledger-head-v1.json` | 控制事件账本固定Head索引；保存单调修订、事件数和链头身份/摘要，只能由控制事件写入器原子替换。 |
| `.runtime/ai-console/control/control-transactions-v1.sqlite` | 新控制台V6后安全命令的SQLite控制提交事务登记；原子绑定回执、事件、事件Head与事务哈希链，不连接旧平台数据库。 |
| `.runtime/ai-console/evidence/formal-evidence-index-v1.sqlite` | 新控制台V7后正式证据索引；原子保存四个固定控制表面的内容寻址原始字节BLOB、来源绑定、证据链和登记批次链，不扫描或迁移旧平台目录。 |
| `.runtime/ai-console/evidence/task-capsule-index-v1.sqlite` | 新控制台V9终态任务胶囊索引；只接受新平台任务登记来源，以内容寻址BLOB、任务唯一约束、单调序号和记录哈希链保存胶囊；当前为空库，不补录外部执行或旧训练任务。 |
| `.runtime/ai-console/evidence/policy-boundary-report-index-v1.sqlite` | 新控制台V10政策边界报告索引；只接受固定新平台政策引擎的实际阻断，以内容寻址BLOB、事件唯一约束、单调序号、两类证据集和报告哈希链保存记录；当前为空库，不创建示例报告或迁移旧平台报告。 |
| `.runtime/ai-console/tasks/task-registry-v1.sqlite` | 新控制台V11任务登记；以独立SQLite原子保存任务当前状态、追加式任务事件和不可变命令回执，当前为空库，不导入Codex任务、聊天任务、旧训练任务或目录扫描结果。 |
| `.runtime/ai-console/capabilities/capability-lifecycle-v1.sqlite` | 新控制台V12能力生命周期登记；以独立SQLite原子保存候选当前状态、六级资格结果、非活动发布、预留迁移评估、生命周期事件和命令回执，当前为空库，不导入旧训练、审核、发布或Runtime记录。 |
| `.runtime/ai-console/training/training-design-registry-v1.sqlite` | 新控制台V13训练设计登记；以独立SQLite原子保存不可变模型结构、非活动训练计划、设计事件和命令回执，当前为空库，不导入旧训练配置、Run、Stage、Checkpoint、审核或Runtime记录。 |
| `.runtime/ai-console/reviews/review-adjudication-registry-v1.sqlite` | 新控制台V14审核裁决登记；以独立SQLite原子保存冻结审核合同、服务端阈值计算的机器审核终态、裁决事件和命令回执，当前为空库，不导入旧验证、审核、训练、Checkpoint、Runtime或证据目录。 |
| `.runtime/ai-console/runtime/runtime-release-registry-v1.sqlite` | 新控制台V15运行发布登记；以独立SQLite原子保存V12合格能力激活、既有视觉制品Frame候选、绑定V14通过结果的正式未消费Frame、运行发布事件和命令回执，当前为空库，不导入旧发布、候选、Frame、世界运行或训练证据。 |
| `.runtime/ai-console/runtime/world-control-registry-v1.sqlite` | 新控制台V16世界控制登记；以独立SQLite原子保存V15正式Frame消费、发布暂停/恢复、合法祖先回退、视觉冻结、事件和命令回执，当前为空库，不导入且不写入旧World Runtime、游戏世界、WorldFacts或训练状态。 |
| `.runtime/ai-console/observability/training-telemetry-v1.sqlite` | 新控制台V17训练遥测登记；由新平台固定内部写入器追加Run、Execution、Stage、Epoch、Batch、Loss、学习率、吞吐、ETA、Checkpoint与心跳。旧AI Painter训练记录不迁移，浏览器GET不得创建该库。 |
| `src/app/api/ai-painter/` | AI Painter独立共享后台API；旧实验页面删除不授权删除共享API、资产或训练数据，也不得作为新AI控制台查询源。 |
| `src/server/ai-painter-current-training-types.ts` | 后台训练证据聚合使用的中立共享类型；不得从退役页面目录导入服务端类型。 |
| `.runtime/ai-painter/` | 程序自动保存的训练与推理证据。 |

`/ai-painter-lab`单体资产实验页面及页面私有依赖不再提供，原网址返回404，不保留替代实验页面。原单体资产、质量样本、训练脚本与共享API保持各自职责；该页面的旧进度表、单体数量和正负样本门槛不是现行整图训练条件。现行训练状态从`/ai-console`及其正式受信接口查询。

AI Painter现行自主执行使用以下逻辑目录。具体能力或执行未物化时不提前创建其身份目录：

```text
.runtime/ai-painter/
├─ current-execution-registry/
│  ├─ current.json
│  ├─ events.jsonl
│  └─ transactions/<transactionId>.json
├─ autonomous-closed-loop-packages/<packageId>/
│  ├─ package.json
│  └─ manifest.json
├─ autonomous-closed-loop-executions/<packageId>/
│  ├─ execution-state.json
│  ├─ progress.json
│  ├─ heartbeat.json
│  ├─ review-state.json
│  ├─ event-ledger.jsonl
│  ├─ local-task-capsule.json
│  ├─ execution.sqlite
│  ├─ phase-evidence/
│  └─ phase-terminal.json
├─ autonomous-background-launches/<packageId>/
│  ├─ launch-receipt.json
│  ├─ stdout.log
│  └─ stderr.log
├─ capability-lifecycle/<capabilityVersion>/
│  ├─ candidate.json
│  ├─ state.json
│  ├─ lifecycle.sqlite
│  ├─ event-ledger.jsonl
│  └─ evidence/
├─ capability-runtime-tickets/<capabilityReleaseIdentity>/<ticketId>/
│  ├─ internal-capability-ticket.json
│  └─ consumption.json
└─ policy-boundary-reports/<reportId>/
   └─ report.json
```

`current-execution-registry`保存项目当前任务、活动执行和最近训练终态的唯一查询登记、追加事件和可恢复事务。它只指向不可变证据，不替代运行终态、任务胶囊或SQLite记录。`autonomous-closed-loop-packages`保存本地程序物化的不可变执行包，`autonomous-closed-loop-executions`保存训练或生成到验证、审核、裁决和终态的完整状态，`autonomous-background-launches`保证关闭Codex或浏览器不终止执行，`capability-lifecycle`保存新能力版本的机器资格链，`capability-runtime-tickets`保存已发布能力内一次一动作、不可重放的内部任务票据，`policy-boundary-reports`保存禁止越界后的正式报告。所有路径都只能使用项目逻辑相对路径并映射到正式注册的`.runtime`物理目录，不得接受调用方提供的外部绝对路径。内部票据只承担幂等、防重、状态转换和证据追溯，不是从Owner派生的权限。

运行证据按能力版本、执行包、任务和Run物理隔离；当前身份通过`current-execution-registry`逻辑隔离。程序不得扫描Smoke、Stage、审核、裁决或候选目录并按目录名、修改时间、代码顺序或来源类型选择“最新”。新任务只通过更高的登记修订替代前任，旧目录保持不可变历史。历史记录查询不得修改当前登记，也不得使失败关闭或已完成的旧Run重新成为活动执行。

第一版原始视觉来源目录固定为：

```text
data/world-samples/original-image-library/natural-home-v1/
├─ library.json
├─ index.json
├─ coverage-blueprint.json
├─ parallel-visual-knowledge-catalog-v1.json
├─ mainland-southeast-asia-tropical-monsoon-profile-v1.json
├─ mainland-southeast-asia-tropical-monsoon-species-catalog-v1.json
├─ provisional-visual-snapshot-v2.json
├─ earth-parameter-snapshots/<snapshotId>/manifest.json
├─ earth-parameter-snapshots/<snapshotId>/<raw-source-response>.json
├─ east-asia-temperate-humid-species-catalog.json       [旧档案历史证据]
├─ provisional-visual-snapshot-v1.json                  [旧档案历史证据]
├─ complete-maps/<recordId>/
├─ terrain/<terrainType>/<stateId>/<recordId>/
├─ vegetation/<plantKind>/<speciesId>/<lifeStage>/<season>/<recordId>/
├─ natural-objects/<objectKind>/<stateId>/<recordId>/
└─ transitions/<transitionKind>/<recordId>/
```

这五个目录是并行来源分类，不是脚本执行顺序。目录负责来源身份、权属证据、分类字段和原图追溯；正式训练顺序由数据包与训练配置决定，Runtime 图层由世界结构决定，两者都不得从文件夹名称推断。

大世界连接结构与视觉原图库分开保存，固定目录为：

```text
data/world-samples/world-connectivity/
├─ world-connectivity-contract-v1.json
├─ earth-reference-sources/<sourceId>.json
├─ blueprints/latest.json
└─ blueprints/<worldProfileId>/<connectivityBlueprintId>/
   └─ blueprint.json
```

首个地理区 `sakaerat-wang-nam-khiao-earth-geospatial-naturalization-v1` 的参数字典随源码精确提供 `observation-extent.json`、`region-contract.json`、`sources/regional-water-acquisition-v1.json`。干净检出必须核实观测范围、地区合同和水文来源索引的绑定。观测窗不定义游戏像素比例，原始水文栅格、大图和运行证据继续留在本机。三份元数据通过不能证明原始来源已经安装。

隔离测试优先使用系统临时目录的独占子目录，正常和异常退出均在 finally 释放自有进程、句柄和可再生文件。中断后先核实创建者、链接与证据引用再处理。历史 tmp/m7p- 六字符工作副本仅框架 .next 生成物排除 ESLint，源码和正式证据不适用该规则。未确认归属的副本保留。

真实地理测量与自然化派生和视觉原图库分开保存，固定目录为：

```text
data/world-samples/earth-geospatial/
├─ source-registry/
│  └─ earth-geospatial-source-registry-v1.json
└─ regions/
   └─ <naturalizationContractId>/
      ├─ region-contract.json
      ├─ sources/                         # 可版本化的小型原始响应与hash
      └─ derived-world-facts/             # 审核后的自然化事实，不含RGB

.runtime/ai-painter/
├─ earth-geospatial-naturalization-preflights/
│  ├─ latest.json
│  └─ <runId>/preflight-report.json
└─ earth-geospatial-naturalization-runs/
   └─ <runId>/
      ├─ raw/                             # D盘热层的大型源栅格
      ├─ normalized/
      ├─ human-removal/
      ├─ derived/
      └─ reports/
```

`earth-geospatial`只保存真实测量来源、许可、版本、采集时间、hash、自然化步骤与派生世界事实。外部栅格不得进入`original-image-library`，不得成为RGB训练原图；页面和GET API只能读取程序已经保存和索引的摘要，不得通过页面访问触发下载或派生。

`natural-home-large-world-connectivity-v1` 只定义区域身份、邻接、边界连接口、道路、水文、可走图和对象身份的机器契约。`blueprints/` 只保存在生效世界事实合同下由程序登记的具体连接蓝图。迁移前后状态、hash 和报告自动保存在 `.runtime/world-connectivity-migrations/`。`.runtime/world-connectivity-owner-reviews/` 是为复核旧运行保留的历史路径名，不是当前Owner审批入口；当前系统的连接审核结果由机器证据和状态机登记。页面读取不得创建或修改这些业务记录，实际世界实例和运行状态不得写回原图库。

程序从当前任务包提取的待审核连接候选固定保存在：

```text
.runtime/ai-painter/world-connectivity-proposals/
├─ latest.json
└─ <proposalId>/proposal.json
```

该目录只保存自动提取的边界证据和待世界事实编译器裁决的候选，不是正式 `blueprints/`。查看或生成候选不得修改世界事实，也不得把未通过RegionGraph与连接合同的邻居、道路出口或水文方向登记为正式事实。

正式数据流固定为：

```text
original-image-library/<五类并行来源>
 + registered authoritative world-connectivity blueprint
-> data/world-samples/registry/<dictionaryVersion>/
-> data/world-samples/dataset-packages/<packageId>/
   或 data/world-samples/ai-assisted-cold-start-dataset-packages/<packageId>/
-> ml/ai-painter/ 项目自有训练器
-> .runtime/ai-painter/ 自动训练与推理证据
```

两个数据包根目录按血缘分工，不按新旧或优先级互相覆盖：`dataset-packages/`保存通用正式包，`ai-assisted-cold-start-dataset-packages/`保存AI辅助冷启动正式包。活动配置必须绑定精确路径、packageId和SHA-256，程序不得扫描两个目录后自行选择“最新”数据包。

完整地图视觉运行目录按职责分层；下列目录是稳定公共命名空间，不是对`.runtime/ai-painter/`全部运行证据目录的穷举：

```text
.runtime/ai-painter/
├─ local-foundation-models/                    # 已隔离历史第三方权重清单与文件 hash，不进入正式路线
├─ current-execution-registry/                 # 当前任务、活动执行、最近训练终态的唯一查询登记
├─ world-visual-generation-task-packages/      # 任务包与 23 通道条件
├─ complete-world-visual-bootstrap-inference/  # 每次完整候选、控制图和模型报告
├─ complete-world-visual-machine-reviews/      # CLIP、VJ-0、VJ-1、VJ-2正式机器审核
├─ complete-world-visual-foundation-batches/   # 自动多 seed 批次总账
├─ autonomous-execution-packages/              # 历史父授权包证据，仅用于旧运行复核
├─ capability-runtime-executions/              # 已发布能力版本的当前运行状态
├─ capability-runtime-tickets/                 # 已发布能力内部一次性任务票据与消费证据
├─ capability-runtime-decisions/               # 冻结规则裁决与异常升级证据
└─ training-process-ledger/                    # 中英文程序事件
```

## 5. 数据与展示边界

| 数据 | 正式位置 | 规则 |
|---|---|---|
| 世界事实 | `data/` 或世界 Runtime 存储 | 先于视觉存在。 |
| 视觉字典导出 | `data/world-visual-data-dictionary/` | 由字典文档导出，供程序读取。 |
| AI Painter当前治理合同 | `data/ai-painter/system-governance/` | 保存长期业务、职责、自主能力生命周期、机器发布注册表、合法程序入口白名单及历史合同替代索引；入口白名单不保存项目当前任务，历史Owner合同保留原始字节但不得启动新任务。 |
| AI Painter能力发布文件 | `data/ai-painter/capability-releases/<capabilityReleaseIdentity>/` | 保存由本地系统根据数据、模型、审核、Runtime、条件、测试与程序血缘生成的不可变机器发布文件；全部SHA和生命周期终态复核通过后才可进入正式运行。 |
| 自然世界纯几何回归 | `scripts/tests/fixtures/southern-dry-path.json` 与 `scripts/tests/helpers/southern-dry-path-sources.mjs` | 无本机资源时仅在独立测试模块内使用有来源摘要的实测聚合值，仍执行真实连通及几何算法。安装环境的 measured 测试另核完整来源、同一输入投影和同一结果。生产程序保留运行目录、物理路径与全部来源检查。 |
| 冻结地形首版准备 | `.runtime/ai-painter/learning-capacity-experiments/independence-164-v1/` | 历史 CPU 准备及重载，只读，不再派发。 |
| 冻结地形历史受理 | `.runtime/ai-painter/learning-capacity-experiments/independence-164-v2/` | 已消费的准备、受理记录和终态，只读，不重放。 |
| 冻结地形双尺度历史受理 | `.runtime/ai-painter/learning-capacity-experiments/independence-164-v3/` | 已消费的准备、派发、接单、失败及清场证据，只读，不重放。 |
| 冻结地形双尺度修复验证 | `.runtime/ai-painter/learning-capacity-experiments/independence-164-v4/` | 同一学习控制器的独立修复验证包、认领及派发记录、受管回执、双尺度观察与可恢复断点。历史制品累计计量，独立复算与盲测留在原工单证据目录。 |
| 自然对象类别头空间对照 | `.runtime/ai-painter/learning-capacity-experiments/independence-164-v5/` | 独立受理、双臂封存、浮点观察与复算。历史包只读，工单证据及专项累计存储按审核存储规格核验。 |
| 自然对象全模型对照 | `.runtime/ai-painter/learning-capacity-experiments/independence-164-v6/` | 两臂零新增步、断点、受控观察、阶段复核与终态。按后继研究专项预算单独核对。 |
| 自然对象后继研究 | `.runtime/ai-painter/learning-capacity-experiments/independence-164-v7/` | 精确绑定的冻结观察、实际生效零步、受管学习、封条和双端只读证据，沿用专项累计与恢复规则。 |
| 自然对象类别读出后研究 | `.runtime/ai-painter/learning-capacity-experiments/independence-164-v8/` | 原受管入口新增的精确后继身份，记录其真实受理和清场。不得补发已消费的前驱。 |
| 对象空间联合研究 | `.runtime/ai-painter/learning-capacity-experiments/spatial-164-v1/` | 原学习控制器的独立研究身份、条件副本、受管票据、冻结断点、观察和终态。工单证据保留研究脚本与审查，均不构成发布模型。 |
| 对象结构离线诊断 | `.runtime/ai-painter/learning-capacity-experiments/object-structure-164-v1/` | 仅保存受控观察、终态、绑定分析及只读预览。CPU 复算、隔离原型和完整报告归原工单 controller-repair-reviews，不作模型来源。 |
| 高清局部联合研究 | `.runtime/ai-painter/learning-capacity-experiments/hd-joint-164-v1/` | 原控制器的独立一次性研究包、真实观察、运行收据和只读断点，派生来源与分析保存在原工单证据目录。 |
| 原生单图受控研究 | `.runtime/ai-painter/learning-capacity-experiments/b09-native-164-v1/` | 现有学习实验控制器的包、受管阶段、研究用 Checkpoint、条件副本、观察图与终态，不加入训练资产或上传。分析及交接在原工单 controller-repair-reviews 目录。 |
| AI Painter当前执行登记 | `.runtime/ai-painter/current-execution-registry/` | 保存单调修订的当前任务指针、追加事件和事务记录；只由本地能力生命周期编排器写入，控制台只读，不得通过扫描历史目录替代。 |
| 正式训练样本 | `data/world-samples/registry/<dictionaryVersion>/` | 只能由登记程序写入，保存原图、来源、许可、hash、审核和标签。 |
| 不可变训练数据包 | `data/world-samples/dataset-packages/<packageId>/` | 保存四类 split、来源索引、字典/导演/任务/条件/审核快照和审计。 |
| AI辅助冷启动数据包 | `data/world-samples/ai-assisted-cold-start-dataset-packages/<packageId>/` | 保存冷启动正式血缘；与通用包目录分工，不可由程序猜测替换。 |
| 训练与推理产物 | `.runtime/ai-painter/` | 成功、失败和中间结果全部自动保存。 |
| RuntimeFrame工作区 | `.runtime/game-map-runtime-frame-working/` | 生成与合成中的临时工作身份，不得进入`/world`。 |
| RuntimeFrame候选 | `.runtime/game-map-runtime-frame-candidates/` | 等待机器审核或能力版本发布门的候选，不得进入`/world`。 |
| RuntimeFrame正式记录 | `.runtime/game-map-runtime-frame/` 及正式晋级存储 | 只有通过全部闸门的记录可供`/world`读取。 |
| RuntimeFrame拒绝记录 | `.runtime/game-map-rejected-runtime-frames/` | 保存不可变拒绝证据，不得覆盖或晋级。 |
| 被拒绝结果 | `.runtime` 对应失败归档 | 不删除，不作为正式画面。 |

RuntimeFrame生命周期固定为`working -> candidates -> accepted frame / rejected frames`。`.runtime`在项目中的逻辑权威入口是`D:\AI-PET-WORLD\workspace\.runtime`；Windows部署允许它解析到项目已注册的物理热层，但文档、配置和内部任务票据只能使用项目逻辑相对路径，不能把物理映射路径当作新的项目根或外部数据源。

`/world` 只能展示由机器发布能力版本生成并通过机器审核与Runtime发布门的完整 RuntimeFrame；第一版与后续能力使用同一机器发布规则。训练图、局部图、候选图、失败图和程序占位图不得进入正式世界。

`data/ai-painter/system-governance/document-baselines/`只保存正式规格的不可变历史机器输入及章节定位索引：原始文本字节、逻辑路径、版本、SHA-256与字节数须一致。`.txt`快照不是现行Markdown，不参与当前状态、模块安排或权限选择；读取器只提供历史复核，不能调度训练或绕过现行入口。该目录不建立平行文档树、后台或第二张计划表。

已核定退役的代码、实验、数据集、检查点、图片、日志及运行产物统一登记到既有冷层`D:/AI-PET-WORLD-DATA/cold/runs/<migrationId>/originals/`，保留原项目逻辑路径；现行发布、活动任务、恢复、父资产、冻结基础模型及合法旧数据来源依实际依赖保留，不按日期、扩展名或目录版本判退役。先保存分类依据、绝对物理映射及恢复方式，再独占复制、逐文件大小／SHA-256读回和入口回归；原件迁移不得覆盖目标或改写冻结内容。迁移状态、逐文件核验与catalog必须共同完成后才能解除现行位置；失败保留原件、已核验副本及移动日志以供显式恢复。

历史查询只在原逻辑文件确实缺失时，通过已完成迁移、不可变归档清单和catalog一致映射读取冷层，并校验真实文件大小／SHA；不能隐藏原位置的损坏、扩大任意D盘读取权限或使旧运行重新进入训练、发布及世界调度。恢复仅向原映射位置作无覆盖的显式复制并校验，不恢复能力资格。历史退役源码继续按既有源码归档协议读取，不借通用数据迁移改变旧索引。

## 6. 本地数据管理辅助模块

本模块按[本地备份与工作台账规格](LOCAL_BACKUP_AND_WORK_LEDGER_SPEC.md)与控制台、训练和世界运行隔离；复用现有应用，不建立第二网站服务或修改52个控制台工作页。

| 路径 | 唯一职责 |
|---|---|
| `src/app/local-backup/` | 本地管理平台统一布局及八类顶层页面，`inventory/`数据资产、`backups/`备份任务、`work/`分页摘要、`work/[eventId]/`完整详情、`git/`代码版本、`documents/`相关文档、`diagrams/`分层设计图及`business-map/`单张全业务线图；CSS与展示职责拆分，复用同一应用与后端。 |
| `src/app/api/local-backup/` | 固定查询及认证后的模块操作，不接受任意文件或命令。 |
| `src/server/local-backup/` | 模块合同、事务存储、只读投影、受限服务与工作台账；文档固定清单／受限读取、图源提取及工作详情查询分别由小型服务端模块负责，不向客户端导出后端实现。 |
| `scripts/lib/local-backup/` | 固定来源根的有界清点与备份适配器。 |
| `scripts/tests/local-backup*.mjs` | 本模块隔离夹具及正反回归。 |
| `.runtime/local-backup/` | 原生日记录与事件、派生备份索引、清点报告、Run清单及失败证据；不是训练当前登记或第二权威计划。 |
