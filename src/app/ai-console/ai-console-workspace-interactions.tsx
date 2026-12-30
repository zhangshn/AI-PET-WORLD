"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { AiConsoleTrainingHistory } from './ai-console-training-history'
import { aiCapabilityDomains } from "./ai-console-catalog"
import { AiConsoleCapabilityLifecycleControl, AiConsoleRegistryVerificationControl, AiConsoleReviewAdjudicationControl, AiConsoleRuntimeReleaseControl, AiConsoleTaskRegistryControl, AiConsoleTrainingDesignControl, AiConsoleWorldControl } from "./ai-console-control-surface"
import { usesTrainingHistoryWorkbench } from "./ai-console-workspace-catalog"
import type {
  AiConsoleWorkspaceDefinition,
  AiConsoleWorkspaceField,
} from "./ai-console-workspace-catalog"
import styles from "./ai-console-workspace.module.css"

const fieldTypeLabels = {
  identity: "身份字符串",
  enum: "受控枚举",
  timestamp_utc: "UTC时间",
  sha256: "SHA-256",
  integer: "整数",
  boolean: "布尔值",
  scalar: "标量",
  string: "字符串",
  structured: "结构数据",
} as const

const fieldRoleLabels = {
  primary_identity: "身份",
  relation: "关系",
  state: "状态",
  time: "时间",
  integrity: "完整性",
  measure: "度量",
  attribute: "属性",
} as const

const presentationLabels = {
  registry: "注册表视图",
  timeline: "时间线视图",
  topology: "拓扑视图",
  matrix: "矩阵视图",
  monitor: "监测视图",
  search: "检索视图",
  control_contract: "命令合同视图",
} as const

export function WorkspaceNotesLinks({ dictionary }: { dictionary: boolean }) {
  function reveal(id: string) {
    const target = document.getElementById(id)
    const details = target?.closest("details")
    if (details) details.open = true
  }
  useEffect(() => {
    function openHash() {
      const id = window.location.hash.slice(1)
      if (["integration-status","record-contract","field-dictionary"].includes(id)) reveal(id)
    }
    openHash()
    window.addEventListener("hashchange", openHash)
    return () => window.removeEventListener("hashchange", openHash)
  },[])
  return <>
    <a href="#record-contract" onClick={() => reveal("record-contract")}>数据说明 ↓</a>
    {dictionary && <a href="#field-dictionary" onClick={() => reveal("field-dictionary")}>字段字典 ↓</a>}
  </>
}

export function WorkspaceDirectory({ workspaces, summary, title }: {
  workspaces: readonly AiConsoleWorkspaceDefinition[]
  summary: string
  title: string
}) {
  const [query, setQuery] = useState("")
  const match = query.trim().toLowerCase()
  const entries = workspaces.filter(item =>
    [item.title,item.summary,item.primaryEntity,...item.workAreas,...item.fields.flatMap(field => [field.displayName,field.canonicalName])]
      .some(value => value.toLowerCase().includes(match)))
  return <section className={styles.directory} aria-label="业务入口">
    <header><h2>{title}</h2><span>{summary}</span>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索页面、视图或字段" aria-label="搜索模块工作区" />
    </header>
    {entries.map(entry => (
      <Link href={entry.route} key={entry.route} prefetch={false}>
        <span>{String(workspaces.indexOf(entry) + 1).padStart(2,"0")}</span>
        <strong>{entry.title}</strong><div><p>{entry.summary}</p>
          {match && <small>{entry.fields.filter(field => [field.canonicalName,field.displayName].some(value=>value.toLowerCase().includes(match))).map(field=>field.displayName).join(" · ")}</small>}
        </div>
        <small>{presentationLabels[entry.presentation]}</small><i>→</i>
      </Link>
    ))}
    {!entries.length && <p className={styles.emptyDirectory}>模块内未找到匹配入口。</p>}
  </section>
}

export type WorkspaceQueryPayload = {
  contractStatus?: string
  dataStatus?: "connected" | "partial" | "not_connected" | "unknown_or_stale"
  sourceIdentity?: string
  selectedView?: string
  result?: {
    records: readonly Record<string, unknown>[] | null
    total: number | null
    reasonCode: string | null
    unavailableFields?: readonly string[]
    provenance?: {
      observedAtUtc?: string
      trustStatus?: string
    }
  }
}

type EvidenceArtifactDetailPayload = {
  ok?: boolean
  integrityStatus?: string
  lookupMode?: string
  errorCode?: string
  record?: {
    evidenceId?: string
    evidenceType?: string
    mediaType?: string
    contentByteLength?: number
    contentSha256?: string
  }
  contentInspection?: {
    inspectionMode?: "verified_utf8_preview" | "binary_metadata_only"
    previewText?: string | null
    previewByteLength?: number
    previewTruncated?: boolean
    contentByteLength?: number
    contentSha256?: string
  }
}

function dataStatusLabel(dataStatus: WorkspaceQueryPayload["dataStatus"]): string {
  if (dataStatus === "connected") return "已连接"
  if (dataStatus === "partial") return "部分可用"
  if (dataStatus === "unknown_or_stale") return "未知或过期"
  return "尚未接入"
}

function formatProjectionValue(fieldName: string, value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (typeof value === "number") {
    if (fieldName.toLowerCase().includes("utilization")) return `${value.toFixed(2)}%`
    if (fieldName.toLowerCase().includes("bytes")) return value >= 1024 ** 3 ? `${(value / 1024 ** 3).toFixed(2)} GiB` : `${value} B`
    return new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(value)
  }
  if (fieldName.toLowerCase().includes("atutc") && typeof value === "string") {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.valueOf())) return parsed.toLocaleString("zh-CN", { hour12: false })
  }
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

function ProjectionFooter({ activeArea, projection, workspace }: { activeArea: string; projection: WorkspaceQueryPayload | null; workspace: AiConsoleWorkspaceDefinition }) {
  return (
    <div className={styles.projectionFooter}>
      <span>{activeArea}</span>
      <span>实体 <code>{workspace.primaryEntity}</code></span>
      <span>呈现类型 <strong>{presentationLabels[workspace.presentation]}</strong></span>
      <span>记录状态 <strong>{dataStatusLabel(projection?.dataStatus)}{typeof projection?.result?.total === "number" ? ` · ${projection.result.total} 条` : ""}</strong></span>
    </div>
  )
}

function ProjectionRecordDetails({
  fields, record, compare,
}: {
  fields: readonly AiConsoleWorkspaceField[]
  record: Record<string, unknown> | undefined
  compare?: Record<string, unknown>
}) {
  const [copied, setCopied] = useState<{field:string; text:string}>()
  const [copyError, setCopyError] = useState(false)
  if (!record) return null
  async function copy(field: string, value: unknown) {
    try {
      const text = typeof value === "string" ? value : JSON.stringify(value) ?? ""
      await navigator.clipboard.writeText(text)
      setCopyError(false)
      setCopied({field,text})
    } catch {
      setCopyError(true)
    }
  }
  return (
    <aside className={styles.recordDetails} aria-label="选中记录详情">
      <header><strong>{compare ? "字段差异" : "选中记录"}</strong><small>{compare ? "左侧当前 · 右侧对比" : "点击字段值复制原值"}</small></header>
      {copyError && <p role="alert">剪贴板不可用，可选中文字复制。</p>}
      <dl>
        {fields.map(({canonicalName: name, displayName}) => (
          <div key={name} data-compare={!!compare} data-changed={!!compare && JSON.stringify(compare[name]) !== JSON.stringify(record[name])}>
            <dt>{displayName}<small>{copied?.field === name && copied.text === (typeof record[name] === "string" ? record[name] : JSON.stringify(record[name])) ? "已复制" : name}</small></dt>
            <dd>{record[name] == null ? "—" : <button type="button" title={"复制 " + name} onClick={() => { void copy(name,record[name]) }}>{formatProjectionValue(name,record[name])}</button>}</dd>
            {compare && <dd>{formatProjectionValue(name,compare[name])}</dd>}
          </div>
        ))}
      </dl>
    </aside>
  )
}

function EvidenceArtifactContentInspector({ evidenceId }: { evidenceId: string }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading")
  const [detail, setDetail] = useState<EvidenceArtifactDetailPayload | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    fetch(`/api/ai-console/evidence/artifacts/${encodeURIComponent(evidenceId)}`, {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    }).then(async (response) => {
      const payload = await response.json() as EvidenceArtifactDetailPayload
      const valid = response.ok
        && payload.ok === true
        && payload.integrityStatus === "verified"
        && payload.lookupMode === "exact_evidence_identity"
        && payload.record?.evidenceId === evidenceId
        && payload.record?.contentSha256 === payload.contentInspection?.contentSha256
      setDetail(payload)
      setState(valid ? "ready" : "failed")
    }).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setDetail(null)
        setState("failed")
      }
    })
    return () => controller.abort()
  }, [evidenceId])

  const inspection = detail?.contentInspection
  return (
    <section className={styles.evidenceContentInspector} aria-label="证据原始内容只读检查">
      <header>
        <div><span>EXACT CONTENT INSPECTION</span><strong>原始内容只读检查</strong></div>
        <small className={state === "ready" ? styles.evidenceInspectionReady : state === "failed" ? styles.evidenceInspectionFailed : undefined}>{state === "loading" ? "VERIFYING" : state === "ready" ? "VERIFIED" : "FAILED CLOSED"}</small>
      </header>
      {state === "ready" && detail?.record ? (
        <>
          <div className={styles.evidenceInspectionFacts}>
            <div><span>证据类型</span><code>{detail.record.evidenceType}</code></div>
            <div><span>媒体类型</span><code>{detail.record.mediaType}</code></div>
            <div><span>原始字节</span><strong>{new Intl.NumberFormat("zh-CN").format(detail.record.contentByteLength ?? 0)}</strong></div>
            <div><span>检查模式</span><code>{inspection?.inspectionMode}</code></div>
          </div>
          {inspection?.inspectionMode === "verified_utf8_preview" ? (
            <div className={styles.evidenceTextPreview}>
              <div><span>VERIFIED UTF-8 PREVIEW</span><small>{inspection.previewTruncated ? `显示前 ${inspection.previewByteLength ?? 0} 字节 · 已截断` : "完整文本内容"}</small></div>
              <pre>{inspection.previewText ?? ""}</pre>
            </div>
          ) : (
            <div className={styles.evidenceBinaryNotice}><strong>二进制证据不在页面展开</strong><p>SQLite原始字节保存在正式索引中；当前只显示经过复核的长度、媒体类型和SHA-256，不下载、不解析、不执行。</p></div>
          )}
        </>
      ) : state === "failed" ? (
        <div className={styles.evidenceBinaryNotice}><strong>证据详情失败关闭</strong><p>{detail?.errorCode ?? "无法证明证据身份、原始字节与内容摘要一致。"}</p></div>
      ) : <div className={styles.evidenceInspectionLoading}>正在按完整证据身份复核索引记录与原始字节…</div>}
    </section>
  )
}

function EvidenceReconciliationInspector({ record }: { record: Record<string, unknown> }) {
  const identities = [
    ["命令回执证据", "receiptEvidenceId"],
    ["事件账本证据", "eventLedgerEvidenceId"],
    ["事件Head证据", "eventHeadEvidenceId"],
    ["事务SQLite证据", "transactionRegistryEvidenceId"],
  ] as const
  const statuses = [
    ["文件", "fileConsistencyStatus"],
    ["事件", "eventConsistencyStatus"],
    ["SQLite", "sqliteConsistencyStatus"],
    ["索引", "indexConsistencyStatus"],
    ["跨载体", "crossSurfaceStatus"],
  ] as const

  return (
    <section className={styles.reconciliationInspector} aria-label="跨载体正式证据核对">
      <header>
        <div><span>CROSS-SURFACE RECONCILIATION</span><strong>跨载体正式证据核对</strong></div>
        <small>READ-ONLY · FAIL-CLOSED</small>
      </header>
      <div className={styles.reconciliationContext}>
        <div><span>事务身份</span><code>{formatProjectionValue("transactionId", record.transactionId)}</code></div>
        <div><span>登记批次</span><code>{formatProjectionValue("registrationId", record.registrationId)}</code></div>
      </div>
      <div className={styles.reconciliationStatuses}>
        {statuses.map(([label, field]) => <div key={field}><span>{label}</span><strong>{formatProjectionValue(field, record[field])}</strong><code>{field}</code></div>)}
      </div>
      <div className={styles.reconciliationEvidenceIds}>
        {identities.map(([label, field]) => <div key={field}><span>{label}</span><code>{formatProjectionValue(field, record[field])}</code></div>)}
      </div>
    </section>
  )
}

function ParameterBranches({ records, depth = 0 }: { records: readonly Record<string, unknown>[]; depth?: number }) {
  const branches = new Map<string, Record<string, unknown>[]>()
  const leaves: Record<string, unknown>[] = []
  for (const record of records) {
    const label = Array.isArray(record.categoryPath) ? record.categoryPath[depth] : null
    if (typeof label === "string") {
      const children = branches.get(label) ?? []
      children.push(record)
      branches.set(label, children)
    } else {
      leaves.push(record)
    }
  }
  return <div className={styles.parameterBranches}>
    {Array.from(branches, ([label, children]) => <details key={label}>
      <summary>{label}<small>{children.length} 项</small></summary>
      <ParameterBranches records={children} depth={depth + 1} />
    </details>)}
    {leaves.map(row => <details key={String(row.dictionaryEntryId)}>
      <summary>{String(row.displayNameZh)}<small>{String(row.bindingStatus)}</small></summary>
      <dl>
        <dt>字典标识</dt><dd><code>{String(row.dictionaryEntryId)}</code></dd>
        <dt>正式字段</dt><dd>{row.canonicalName ? <code>{String(row.canonicalName)}</code> : "尚无绑定"}</dd>
        <dt>单位</dt><dd>{String(row.unit ?? "无单位")}</dd>
        <dt>数据类型</dt><dd>{String(row.dataType)}</dd>
        <dt>允许空值</dt><dd>{row.nullable === false ? "否" : row.nullable === true ? "是" : "本目录未登记约束"}</dd>
        {row.valueRange != null && <><dt>允许范围</dt><dd>{String(row.valueRange)}</dd></>}
        <dt>权威来源</dt><dd>{String(row.sourceOfTruth)}</dd>
        {row.regionalReference && typeof row.regionalReference === "object" && "detail" in row.regionalReference && "path" in row.regionalReference
          ? <><dt>已有区域资料</dt><dd>{String(row.regionalReference.detail)}<br/><code>{String(row.regionalReference.path)}</code></dd></>
          : null}
        <dt>写入方</dt><dd>{String(row.writerIdentity ?? "尚无正式写入方")}</dd>
        <dt>使用环节</dt><dd>{String(row.consumer)}</dd>
        <dt>{row.canonicalName ? "缺值处理" : "正式取值还缺什么"}</dt><dd>{String(row.missingValueRule)}</dd>
      </dl>
    </details>)}
  </div>
}

function WorkspaceProjection({ activeArea, projection, workspace }: { activeArea: string; projection: WorkspaceQueryPayload | null; workspace: AiConsoleWorkspaceDefinition }) {
  let visibleFields = workspace.fields.slice(0, workspace.presentation === "monitor" ? 6 : 4)
  if (workspace.moduleSlug === "evidence" && workspace.slug === "capsules") {
    const fieldNamesByView: Record<string, readonly string[]> = {
      "任务目标": ["capsuleId", "taskId", "taskGoal", "terminalStatus"],
      "输入与能力": ["capsuleId", "capabilityDomain", "capabilityVersionId", "inputEvidenceSetId"],
      "执行摘要": ["capsuleId", "executionId", "executionSummary", "terminalEventId"],
      "终态与边界": ["capsuleId", "terminalStatus", "policyBoundaryReportId", "terminalAtUtc"],
    }
    visibleFields = (fieldNamesByView[activeArea] ?? fieldNamesByView["任务目标"]).map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
  }
  if (workspace.moduleSlug === "capabilities") {
    const capabilityFieldNames: Record<string, readonly string[]> = {
      candidates: ["capabilityVersionId", "capabilityDomain", "modelIdentity", "candidateStatus"],
      qualification: ["qualificationResultId", "qualificationGateId", "capabilityVersionId", "qualificationStatus"],
      releases: ["capabilityReleaseIdentity", "capabilityDomain", "capabilityVersionId", "releaseStatus"],
      migration: ["migrationAssessmentId", "capabilityDomain", "currentMaturityLevel", "machineAcceptanceStatus"],
    }
    const fieldNames = capabilityFieldNames[workspace.slug]
    if (fieldNames) visibleFields = fieldNames.map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
  }
  if (workspace.moduleSlug === "training") {
    const trainingFieldNames: Record<string, readonly string[]> = {
      models: ["modelStructureId", "modelFamily", "capabilityDomain", "modelStructureStatus"],
      plans: ["trainingPlanId", "modelStructureId", "capabilityDomain", "planStatus"],
    }
    const fieldNames = trainingFieldNames[workspace.slug]
    if (fieldNames) visibleFields = fieldNames.map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
  }
  if (workspace.moduleSlug === "runtime") {
    const runtimeFieldNames: Record<string, readonly string[]> = {
      candidates: ["runtimeFrameCandidateIdentity", "capabilityDomain", "worldId", "candidateStatus"],
      frames: ["runtimeFrameIdentity", "worldId", "tick", "runtimeFrameStatus"],
      world: ["worldStateRevisionId", "worldId", "activeRuntimeFrameIdentity", "publishControlStatus", "visualUpdateStatus", "worldRevision"],
    }
    const fieldNames = runtimeFieldNames[workspace.slug]
    if (fieldNames) visibleFields = fieldNames.map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
  }
  const projectionRecords = useMemo(() => projection?.result?.records ?? [], [projection?.result?.records])
  const [recordQuery, setRecordQuery] = useState("")
  const [sortBy, setSortBy] = useState("")
  const [reverse, setReverse] = useState(false)
  const [selectedKey, setSelectedKey] = useState<string>()
  const [compareKey, setCompareKey] = useState<string>()
  const filteredProjectionRecords = useMemo(() => {
    const query = recordQuery.trim().toLocaleLowerCase("zh-CN")
    const visible = projectionRecords.filter(record => !query ||
      Object.values(record).some(value => formatProjectionValue("search",value).toLocaleLowerCase("zh-CN").includes(query)))
    if (sortBy) visible.sort((a,b) => {
      const left = a[sortBy], right = b[sortBy]
      if (typeof left === "number" && typeof right === "number") return left - right
      return String(left ?? "").localeCompare(String(right ?? ""),"zh-CN",{numeric:true})
    })
    return reverse ? visible.reverse() : visible
  }, [recordQuery, projectionRecords, sortBy, reverse])

  const identity = workspace.fields.find(field => field.role === "primary_identity")?.canonicalName ?? visibleFields[0]?.canonicalName
  const recordKeys = (() => {
    const hits = new Map<string,number>()
    return new Map(projectionRecords.map((record,index) => {
      const id = String(record[identity] ?? index)
      const count = hits.get(id) ?? 0
      hits.set(id, count + 1)
      return [record, JSON.stringify([id,count])] as const
    }))
  })()
  function keyFor(record: Record<string, unknown>) {
    return recordKeys.get(record) ?? ""
  }
  const selectedRecordIndex = Math.max(0,filteredProjectionRecords.findIndex(record => keyFor(record) === selectedKey))
  const pageSize = 60
  const pageOffset = Math.floor(selectedRecordIndex / pageSize) * pageSize
  const visibleRecords = filteredProjectionRecords.slice(pageOffset, pageOffset + pageSize)
  const selectedRecord = filteredProjectionRecords[selectedRecordIndex]
  const firstRecord = selectedRecord
  const compare = projectionRecords.find(record => keyFor(record) === compareKey)
  const details = selectedRecord && <ProjectionRecordDetails key={keyFor(selectedRecord)} fields={workspace.fields} record={selectedRecord} compare={compare} />
  const isConnectedEmpty = projection?.dataStatus === "connected" && projection.result?.total === 0
  const dictionary = workspace.moduleSlug === "data" && workspace.slug === "dictionary" && activeArea === "世界基础参数"
  const filters = projectionRecords.length > 0 && <div className={styles.recordSearch}>
    <input aria-label="在当前受信结果中检索" type="search" value={recordQuery} placeholder="搜索身份、状态或字段值" onChange={e => setRecordQuery(e.target.value)} />
    <select aria-label="按字段排序" value={sortBy} onChange={e => setSortBy(e.target.value)}>
      <option value="">原始顺序</option>
      {workspace.fields.map(f => <option key={f.canonicalName} value={f.canonicalName}>{f.displayName}</option>)}
    </select>
    <button type="button" aria-pressed={reverse} onClick={() => setReverse(!reverse)}>{reverse ? "↓ 逆序" : "↑ 正序"}</button>
    {!dictionary && projectionRecords.length > pageSize && <button type="button"
      disabled={!compare && !selectedRecord} aria-pressed={!!compare}
      onClick={() => setCompareKey(compare || !selectedRecord ? undefined : keyFor(selectedRecord))}>
      {compare ? "取消对比" : "固定当前记录对比"}
    </button>}
    {!dictionary && projectionRecords.length > 1 && projectionRecords.length <= pageSize && <select aria-label="对比另一条记录" value={compare ? compareKey : ""} onChange={e => setCompareKey(e.target.value || undefined)}>
      <option value="">对比另一条记录</option>
      {projectionRecords.map((record,i) => <option key={keyFor(record)} value={keyFor(record)}>{i+1} · {String(record[identity] ?? "无标识").slice(0,96)}</option>)}
    </select>}
    <small>{filteredProjectionRecords.length} / {projectionRecords.length} 条 · 当前返回</small>
  </div>
  const noResults = !filteredProjectionRecords.length && projectionRecords.length > 0
    ? <p className={styles.searchNoMatch}>未找到匹配项。<button type="button" onClick={() => setRecordQuery("")}>清除筛选</button></p> : null

  if (dictionary) {
    if (!projection) return <p role="status">正在读取世界基础参数…</p>
    return projectionRecords.length > 0 ? <>{filters}{noResults}<ParameterBranches records={filteredProjectionRecords} /></> : <p>当前没有可读取的世界基础参数。</p>
  }
  if (workspace.moduleSlug === "capabilities" && workspace.slug === "domains") {
    return (
      <div className={styles.capabilityDirectoryProjection}>
        <div className={styles.projectionCaption}><span>CAPABILITY DOMAIN REGISTRY</span><strong>能力域正式目录</strong><small>{activeArea} · 产品结构事实</small></div>
        <div className={styles.capabilityDomainTable}>
          {aiCapabilityDomains.map((domain) => (
            <div key={domain.id}>
              <code>{domain.id}</code>
              <strong>{domain.name}</strong>
              <span className={domain.status === "current" ? styles.domainCurrent : styles.domainReserved}>{domain.status === "current" ? "当前能力域" : "未来预留"}</span>
              <p>{domain.description}</p>
              <small>{domain.modalities.join(" · ")}</small>
            </div>
          ))}
        </div>
        <ProjectionFooter activeArea={activeArea} projection={projection} workspace={workspace} />
      </div>
    )
  }

  function ledger(columns: readonly AiConsoleWorkspaceField[], empty: string) {
    const timeline = workspace.presentation === "timeline"
    const graph = workspace.presentation === "topology"
    const board = workspace.presentation === "matrix"
    const evidence = workspace.moduleSlug === "evidence"
    return <div className={styles.ledger} data-kind={workspace.presentation}>
      {filters}
      {noResults}
      {projectionRecords.length === 0 && <div className={styles.registryEmpty} role="status">
        <strong>{projection ? isConnectedEmpty ? empty : "当前视图没有可用记录" : "未取得记录"}</strong>
        <small>{columns.map(f => f.displayName).join("　·　")}</small>
      </div>}
      {filteredProjectionRecords.length > pageSize && <div className={styles.pagination}>
        <button type="button" disabled={pageOffset === 0} onClick={() => setSelectedKey(keyFor(filteredProjectionRecords[pageOffset-pageSize]))}>上一页</button>
        <span>{pageOffset+1} – {pageOffset+visibleRecords.length} / {filteredProjectionRecords.length}</span>
        <button type="button" disabled={pageOffset+pageSize >= filteredProjectionRecords.length} onClick={() => setSelectedKey(keyFor(filteredProjectionRecords[pageOffset+pageSize]))}>下一页</button>
      </div>}
      {selectedRecord && <div className={styles.workbench} data-expanded={!!compare}>
        <div className={styles.list} aria-label={activeArea + "记录"}>
          {timeline || graph ? (
            <div className={timeline ? styles.timeline : styles.graph}>
              {visibleRecords.map((record,index) => (
                <button key={keyFor(record)} aria-pressed={selectedRecordIndex === pageOffset + index}
                  onClick={() => setSelectedKey(keyFor(record))} type="button">
                  <b>{String(pageOffset + index + 1).padStart(2,"0")}</b>
                  <strong>{formatProjectionValue(columns[0]?.canonicalName,record[columns[0]?.canonicalName])}</strong>
                  {columns.slice(1, timeline ? 3 : undefined).map(f => <span key={f.canonicalName}>
                    <small>{f.displayName}</small>{formatProjectionValue(f.canonicalName, record[f.canonicalName])}
                  </span>)}
                </button>
              ))}
            </div>
          ) : (
            <table className={board ? styles.matrixTable : styles.registryTable}>
              <thead><tr>{columns.map(f => <th key={f.canonicalName}>
                <button type="button" title={f.canonicalName} onClick={() => {setReverse(sortBy === f.canonicalName && !reverse);setSortBy(f.canonicalName)}}>
                  {f.displayName} {sortBy === f.canonicalName ? reverse ? "↓" : "↑" : ""}
                </button>
              </th>)}</tr></thead>
              <tbody>{visibleRecords.map((record,index) => (
                <tr key={keyFor(record)} data-selected={selectedRecordIndex === pageOffset + index} onClick={() => setSelectedKey(keyFor(record))}>
                  {columns.map((f, col) => {
                    const text = formatProjectionValue(f.canonicalName, record[f.canonicalName])
                    return <td key={f.canonicalName} title={text}>
                      {col === 0 ? <button type="button" aria-pressed={selectedRecordIndex === pageOffset + index} onClick={() => setSelectedKey(keyFor(record))}>{text}</button> : <span>{text}</span>}
                    </td>
                  })}
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>
        {details}
      </div>}
      {evidence && workspace.slug === "artifacts" && activeArea === "正式证据记录" && typeof selectedRecord?.evidenceId === "string" &&
        <EvidenceArtifactContentInspector evidenceId={selectedRecord.evidenceId} key={selectedRecord.evidenceId} />}
      {evidence && workspace.slug === "transactions" && (activeArea === "文件与事件" || activeArea === "SQLite一致性") && selectedRecord &&
        <EvidenceReconciliationInspector record={selectedRecord} />}
      <ProjectionFooter activeArea={activeArea} projection={projection} workspace={workspace} />
    </div>
  }

  if (workspace.presentation === "topology") {
    let topologyFields = workspace.fields.slice(0, 6)
    if (workspace.moduleSlug === "capabilities" && workspace.slug === "qualification") {
      topologyFields = ["qualificationGateId", "capabilityVersionId", "gateOrder", "qualificationStatus", "evidenceRequirement", "failureTerminal"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "capabilities" && workspace.slug === "migration") {
      topologyFields = ["capabilityId", "capabilityDomain", "currentMaturityLevel", "targetMaturityLevel", "machineAcceptanceStatus", "rollbackIdentity"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "evidence" && workspace.slug === "transactions" && activeArea === "文件与事件") {
      topologyFields = ["transactionId", "registrationId", "fileConsistencyStatus", "eventConsistencyStatus", "indexConsistencyStatus", "crossSurfaceStatus"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "evidence" && workspace.slug === "transactions" && activeArea === "SQLite一致性") {
      topologyFields = ["transactionId", "registrationId", "sqliteConsistencyStatus", "indexConsistencyStatus", "evidenceRecordCount", "crossSurfaceStatus"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    return ledger(topologyFields,"当前无登记关系")
  }

  if (workspace.presentation === "matrix") {
    let matrixFields = workspace.fields.slice(0, 4)
    const isPolicyReportView = workspace.moduleSlug === "evidence" && workspace.slug === "policies" && activeArea === "正式边界报告"
    if (isPolicyReportView) {
      matrixFields = ["policyBoundaryReportId", "boundaryCategory", "failureCode", "terminalStatus"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "evidence" && workspace.slug === "policies" && activeArea === "边界规则目录") {
      matrixFields = ["policyRuleId", "boundaryCategory", "prohibitedAction", "failureTerminal"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "evidence" && workspace.slug === "policies" && activeArea === "阻断分类") {
      matrixFields = ["policyRuleId", "boundaryCategory", "failureTerminal", "prohibitedAction"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "data" && workspace.slug === "conditions" && activeArea === "范围和缺失") {
      matrixFields = ["conditionSchemaId", "valueRange", "missingValueRule", "resamplingRule"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "data" && workspace.slug === "conditions" && activeArea === "对齐与重采样") {
      matrixFields = ["conditionSchemaId", "fieldOrChannelOrder", "resamplingRule", "missingValueRule"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "evidence" && workspace.slug === "policies" && activeArea === "影响与保持项") {
      matrixFields = ["policyRuleId", "boundaryCategory", "preservationRequirement", "prohibitedAction"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    if (workspace.moduleSlug === "evidence" && workspace.slug === "policies" && activeArea === "安全替代路线") {
      matrixFields = ["policyRuleId", "boundaryCategory", "safeAlternativeRequirement", "failureTerminal"].map((canonicalName) => workspace.fields.find((field) => field.canonicalName === canonicalName)).filter((field): field is AiConsoleWorkspaceField => Boolean(field))
    }
    return ledger(matrixFields,isPolicyReportView ? "当前没有政策边界阻断报告" : "当前没有登记记录")
  }

  if (workspace.presentation === "monitor") {
    if (projectionRecords.length > 1) return ledger(visibleFields,"当前未取得监测记录")
    return (
      <div className={styles.monitorProjection}>
        <div className={styles.projectionCaption}><span>TRUSTED MONITOR</span><strong>{activeArea}</strong><small>{isConnectedEmpty ? "正式登记已连接 · 当前0条" : projection?.result?.provenance?.observedAtUtc ? `采样 ${formatProjectionValue("sampledAtUtc", projection.result.provenance.observedAtUtc)}` : "无机器采样时不显示数值"}</small></div>
        <div className={styles.monitorGrid}>
          {visibleFields.map((field) => (
            <div key={field.canonicalName}>
              <span>{field.displayName}</span>
              <strong>{formatProjectionValue(field.canonicalName, firstRecord?.[field.canonicalName])}</strong>
              <code>{field.canonicalName}</code>
              <small>{projection?.result?.unavailableFields?.includes(field.canonicalName) ? "适配器未接入" : isConnectedEmpty ? "受信正式登记 · 当前无记录" : projection?.dataStatus === "connected" || projection?.dataStatus === "partial" ? projection.result?.provenance?.trustStatus === "verified_registry" ? "受信正式登记" : "受信本机采样" : `${activeArea} · 数据未接入`}</small>
            </div>
          ))}
        </div>
        <ProjectionFooter activeArea={activeArea} projection={projection} workspace={workspace} />
      </div>
    )
  }

  if (workspace.presentation === "control_contract") {
    const commandSteps = ["目标与命令", "修订与幂等", "状态转换复核", "结果证据"]
    const activeStepIndex = Math.max(0, workspace.workAreas.indexOf(activeArea)) % commandSteps.length
    return (
      <div className={styles.controlProjection}>
        <div className={styles.projectionCaption}><span>SAFE COMMAND PIPELINE</span><strong>{activeArea}</strong><small>仅登记了执行器身份的命令提供本地入口</small></div>
        <details className={styles.commandInfo}><summary>命令目录及安全约束 · {projectionRecords.length} 条</summary>
        <div className={styles.commandPipeline}>
          {commandSteps.map((step, index) => (
            <div className={index === activeStepIndex ? styles.projectionNodeActive : undefined} key={step}><span>{String(index + 1).padStart(2, "0")}</span><strong>{step}</strong><code>{workspace.fields[index]?.canonicalName ?? workspace.stateContract.canonicalField}</code><small>{index === 3 ? "保存不可变结果" : "服务端复核"}</small></div>
          ))}
        </div>
        <div className={styles.commandCatalog} aria-label="允许命令目录">
          {projectionRecords.map((record) => (
            <article key={String(record.commandDefinitionId)}>
              <header><code>{formatProjectionValue("commandType", record.commandType)}</code><span>{formatProjectionValue("requiredRole", record.requiredRole)}</span></header>
              <strong>{formatProjectionValue("targetType", record.targetType)}</strong>
              <dl>
                <div><dt>验证规则</dt><dd>{formatProjectionValue("validationRuleSetId", record.validationRuleSetId)}</dd></div>
                <div><dt>参数Schema</dt><dd>{formatProjectionValue("parameterSchemaId", record.parameterSchemaId)}</dd></div>
                <div><dt>安全边界</dt><dd>{formatProjectionValue("safetyBoundary", record.safetyBoundary)}</dd></div>
              </dl>
            </article>
          ))}
        </div>
        </details>
        <div className={styles.commandDisabled}><p>{workspace.slug === "tasks" ? "仅任务登记、未启动任务优先级和取消已接入；启动任务与队列调度保持禁用。" : workspace.slug === "capabilities" ? "候选、顺序资格结果、非活动发布登记和完整资格发布激活已接入；停用、回退与迁移裁决保持禁用。" : workspace.slug === "training" ? "仅不可变模型结构与非活动训练计划登记已接入；训练启动、暂停、恢复、停止和资源窗口保持禁用。" : workspace.slug === "reviews" ? "主登记核验、冻结审核合同和机器观测终态登记已接入；主动验证、审核重跑、投影重建与证据改写保持禁用。" : workspace.slug === "world" ? "Frame候选、正式未消费Frame、消费、发布暂停/恢复、合法回退和视觉冻结已接入；全部只写新平台登记库，不写旧世界或WorldFacts。" : "允许命令、角色、参数与安全规则已接入；执行器身份未登记，因此不提交命令、不调用进程，也不修改训练或Runtime状态。"}</p></div>
        {workspace.slug === "tasks" ? <AiConsoleTaskRegistryControl /> : null}
        {workspace.slug === "capabilities" ? <AiConsoleCapabilityLifecycleControl /> : null}
        {workspace.slug === "capabilities" ? <AiConsoleRuntimeReleaseControl mode="activation" /> : null}
        {workspace.slug === "training" ? <AiConsoleTrainingDesignControl /> : null}
        {workspace.slug === "reviews" ? <AiConsoleRegistryVerificationControl /> : null}
        {workspace.slug === "reviews" ? <AiConsoleReviewAdjudicationControl /> : null}
        {workspace.slug === "world" ? <AiConsoleRuntimeReleaseControl mode="runtime" /> : null}
        {workspace.slug === "world" ? <AiConsoleWorldControl /> : null}
        <ProjectionFooter activeArea={activeArea} projection={projection} workspace={workspace} />
      </div>
    )
  }

  return ledger(visibleFields,workspace.presentation === "timeline" ? "暂无登记事件" : "当前没有登记记录")
}

export function AiConsoleWorkspaceWorkbench(props: { initialProjection?: WorkspaceQueryPayload; workspace: AiConsoleWorkspaceDefinition }) {
  const { workspace } = props
  if (usesTrainingHistoryWorkbench(workspace)) return <AiConsoleTrainingHistory />
  return <AiConsoleStandardWorkspaceWorkbench {...props} />
}

function AiConsoleStandardWorkspaceWorkbench({ initialProjection, workspace }: { initialProjection?: WorkspaceQueryPayload; workspace: AiConsoleWorkspaceDefinition }) {
  const [activeArea, setActiveArea] = useState(workspace.workAreas[0] ?? "默认视图")
  const [contractState, setContractState] = useState<"connecting" | "ready" | "rejected">(initialProjection ? "ready" : "connecting")
  const [reload,setReload] = useState(0)
  const [projection, setProjection] = useState<WorkspaceQueryPayload | null>(initialProjection ?? null)

  useEffect(() => {
    const controller = new AbortController()
    const endpoint = `/api/ai-console/workspaces/${workspace.moduleSlug}/${workspace.slug}?view=${encodeURIComponent(activeArea)}`
    const isDynamicCurrentView = (workspace.moduleSlug === "tasks" && (workspace.slug === "current" || workspace.slug === "active"))
      || (workspace.moduleSlug === "training" && workspace.slug === "overview")
      || (workspace.moduleSlug === "reviews" && (workspace.slug === "current" || workspace.slug === "results" || workspace.slug === "evidence"))
    let requestInFlight = false
    const refreshProjection = async () => {
      if (requestInFlight) return
      requestInFlight = true
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal })
        const payload = await response.json() as WorkspaceQueryPayload
        const isValid = response.ok
          && payload.contractStatus === "ready"
          && ["connected", "partial", "not_connected", "unknown_or_stale"].includes(payload.dataStatus ?? "")
          && payload.selectedView === activeArea
        if (controller.signal.aborted) return
        setProjection(isValid ? payload : null)
        setContractState(isValid ? "ready" : "rejected")
      } catch (error: unknown) {
        if (!controller.signal.aborted && !(error instanceof DOMException && error.name === "AbortError")) {
          setProjection(null)
          setContractState("rejected")
        }
      } finally {
        requestInFlight = false
      }
    }
    const observedAt = Date.parse(initialProjection?.result?.provenance?.observedAtUtc ?? "")
    const stale = !Number.isFinite(observedAt) || Date.now() - observedAt > 10_000
    if (reload || !initialProjection || initialProjection.selectedView !== activeArea || stale) void refreshProjection()
    const intervalId = isDynamicCurrentView
      ? window.setInterval(() => { void refreshProjection() }, 1_000)
      : null
    return () => {
      controller.abort()
      if (intervalId !== null) window.clearInterval(intervalId)
    }
  }, [activeArea, workspace.moduleSlug, workspace.slug, initialProjection, reload])

  return (
    <div className={styles.projectionSurface}>
      {workspace.moduleSlug === "training" && workspace.slug === "overview" && <p className={styles.sourceNote}>公共登记投影 · 与上方 V30 正式训练分开记录</p>}
      <div className={styles.viewDirectory} aria-label="工作区视图目录">

        {workspace.workAreas.map((area, index) => (
          <button
            aria-pressed={area === activeArea}
            className={area === activeArea ? styles.viewItemActive : styles.viewItem}
            key={area}
            onClick={() => {
              if (area === activeArea) return
              setContractState("connecting")
              setProjection(null)
              setReload(value => value+1)
              setActiveArea(area)
            }}
            type="button"
          >
            <small>{String(index + 1).padStart(2, "0")}</small><strong>{area}</strong>
          </button>
        ))}
      </div>
      <div className={styles.projectionStage} aria-live="polite">
        <div className={styles.viewSessionBar}>
          <strong>{activeArea}</strong>
          <small className={contractState === "ready" ? styles.contractReady : contractState === "rejected" ? styles.contractRejected : undefined}>
            {contractState === "ready" ? dataStatusLabel(projection?.dataStatus) : contractState === "rejected" ? "读取失败" : "正在读取"}
          </small>
          <button type="button" disabled={contractState === "connecting"} onClick={() => setReload(value => value + 1)}>刷新</button>
        </div>
        {projection?.result?.reasonCode ? (
          <div className={projection.dataStatus === "unknown_or_stale" ? styles.projectionWarning : styles.projectionNotice}>
            <span>{projection.dataStatus === "unknown_or_stale" ? "TRUTH CONFLICT" : projection.dataStatus === "not_connected" ? "DATA SOURCE NOT CONNECTED" : "BOUNDED PROJECTION"}</span>
            <strong>{projection.dataStatus === "unknown_or_stale" ? "权威记录未通过当前合同校验" : projection.dataStatus === "not_connected" ? "当前视图没有权威记录来源" : "当前仅显示已验证字段"}</strong>
            <code>{projection.result.reasonCode}</code>
          </div>
        ) : null}
        {contractState === "rejected" && activeArea === "世界基础参数"
          ? <p role="alert">世界基础参数读取失败。请切换视图后重试。</p>
          : contractState !== "ready" ? <p role="status">{contractState === "connecting" ? "正在获取记录…" : "无法验证响应，请刷新重试。"}</p> : <WorkspaceProjection activeArea={activeArea} key={activeArea} projection={projection} workspace={workspace} />}
      </div>
    </div>
  )
}

export function AiConsoleFieldDictionary({ fields }: { fields: readonly AiConsoleWorkspaceField[] }) {
  const [query, setQuery] = useState("")
  const [role, setRole] = useState<"all" | AiConsoleWorkspaceField["role"]>("all")
  const normalizedQuery = query.trim().toLocaleLowerCase("zh-CN")
  const visibleFields = useMemo(() => fields.filter((field) => {
    const matchesQuery = !normalizedQuery || `${field.canonicalName} ${field.displayName}`.toLocaleLowerCase("zh-CN").includes(normalizedQuery)
    return matchesQuery && (role === "all" || field.role === role)
  }), [fields, normalizedQuery, role])

  return (
    <>
      <div className={styles.fieldTools}>
        <label><span>字段检索</span><input aria-label="按机器字段或中文名称检索" onChange={(event) => setQuery(event.target.value)} placeholder="输入字段名" type="search" value={query} /></label>
        <label><span>字段角色</span><select aria-label="按字段角色筛选" onChange={(event) => setRole(event.target.value as typeof role)} value={role}><option value="all">全部角色</option>{Object.entries(fieldRoleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <div><strong>{visibleFields.length}</strong><span>/ {fields.length} 个字段</span><small>仅过滤当前页面字典</small></div>
      </div>
      <div className={styles.fieldTable}>
        <div className={styles.fieldHeader}><span>机器字段</span><span>显示名称</span><span>数据类型</span><span>字段角色</span><span>空值</span></div>
        {visibleFields.map((field) => (
          <div className={styles.fieldRow} key={field.canonicalName}>
            <code>{field.canonicalName}</code><strong>{field.displayName}</strong><span>{fieldTypeLabels[field.dataType]}</span><span>{fieldRoleLabels[field.role]}</span><small>{field.nullable ? "允许" : "禁止"}</small>
          </div>
        ))}
        {visibleFields.length === 0 ? <div className={styles.fieldEmpty}><strong>没有匹配字段</strong><span>调整字段名称或角色筛选条件。</span></div> : null}
      </div>
    </>
  )
}
