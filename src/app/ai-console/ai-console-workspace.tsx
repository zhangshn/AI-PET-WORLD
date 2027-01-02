import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { aiConsoleFrameworks, aiConsoleModules } from "./ai-console-catalog"
import {
  getAiConsoleWorkspace,
  getAiConsoleWorkspaces,
  getAiConsoleModuleRelationContract,
  getAiConsoleWorkspaceNeighbors,
  usesTrainingHistoryWorkbench,
  validateAiConsoleWorkspaceCatalog,
} from "./ai-console-workspace-catalog"
import { WorkspaceNotesLinks, WorkspaceDirectory, AiConsoleFieldDictionary, AiConsoleWorkspaceWorkbench, type WorkspaceQueryPayload } from "./ai-console-workspace-interactions"
import { getAiConsoleCapabilityProjectionAvailability } from "@/server/ai-console/capability-projection"
import { getAiConsoleControlProjectionAvailability } from "@/server/ai-console/control-projection"
import { getAiConsoleDataProjectionAvailability } from "@/server/ai-console/data-projection"
import { getAiConsoleEvidenceProjectionAvailability } from "@/server/ai-console/evidence-projection"
import { getAiConsoleRuntimeProjectionAvailability } from "@/server/ai-console/runtime-projection"
import { getAiConsolePrimaryRegistryProjectionAvailability } from "@/server/ai-console/registry-projection"
import { getAiConsoleSystemProjectionAvailability } from "@/server/ai-console/system-projection"
import { getAiConsoleTaskProjectionAvailability } from "@/server/ai-console/task-projection"
import { queryAiConsoleWorkspaceProjection } from "@/server/ai-console/workspace-projection"
import styles from "./ai-console-workspace.module.css"
import { AiConsoleCurrentExecutionStatus } from "./ai-console-current-execution-status"
import { TrainingProgress } from "./ai-console-training-progress"
import { AiConsoleLiveStatus } from "./ai-console-live-status"
import { AiConsoleObservabilityPanel } from "./ai-console-observability-panel"

type AiConsoleWorkspacePageProps = {
  moduleSlug: string
  workspaceSlug?: string
}

export function createAiConsoleWorkspaceMetadata(moduleSlug: string, workspaceSlug?: string): Metadata {
  const consoleModule = aiConsoleModules.find((candidate) => candidate.slug === moduleSlug)
  const selectedWorkspace = workspaceSlug ? getAiConsoleWorkspace(moduleSlug, workspaceSlug) : undefined
  const title = selectedWorkspace?.title ?? consoleModule?.title ?? "AI控制台"
  const description = selectedWorkspace?.summary ?? consoleModule?.summary ?? "AI-PET-WORLD本地自研AI平台工作页。"

  return {
    title: `${title} | AI控制台`,
    description,
  }
}

export async function AiConsoleWorkspacePage({ moduleSlug, workspaceSlug }: AiConsoleWorkspacePageProps) {
  const consoleModule = aiConsoleModules.find((candidate) => candidate.slug === moduleSlug)
  if (!consoleModule) notFound()

  const framework = aiConsoleFrameworks.find((candidate) => candidate.moduleSlugs.includes(moduleSlug))
  if (!framework) notFound()

  const workspaces = getAiConsoleWorkspaces(moduleSlug)
  const relationContract = getAiConsoleModuleRelationContract(moduleSlug)
  if (!relationContract) notFound()
  const selectedWorkspace = workspaceSlug ? getAiConsoleWorkspace(moduleSlug, workspaceSlug) : undefined
  if (workspaceSlug && !selectedWorkspace) notFound()
  const workspaceNeighbors = selectedWorkspace ? getAiConsoleWorkspaceNeighbors(moduleSlug, selectedWorkspace.slug) : undefined
  const catalogIntegrity = validateAiConsoleWorkspaceCatalog()

  const pageTitle = selectedWorkspace?.title ?? consoleModule.title
  const pageSummary = selectedWorkspace?.summary ?? consoleModule.summary
  const configuredProjectionAvailability = selectedWorkspace?.moduleSlug === "system"
    ? getAiConsoleSystemProjectionAvailability(selectedWorkspace.slug)
    : selectedWorkspace?.moduleSlug === "capabilities"
      ? getAiConsoleCapabilityProjectionAvailability(selectedWorkspace.slug)
    : selectedWorkspace?.moduleSlug === "data"
      ? getAiConsoleDataProjectionAvailability(selectedWorkspace.slug)
    : selectedWorkspace?.moduleSlug === "tasks"
      ? getAiConsoleTaskProjectionAvailability(selectedWorkspace.slug)
    : selectedWorkspace?.moduleSlug === "runtime"
      ? getAiConsoleRuntimeProjectionAvailability(selectedWorkspace.slug)
    : selectedWorkspace?.moduleSlug === "evidence"
      ? getAiConsoleEvidenceProjectionAvailability(selectedWorkspace.slug)
    : selectedWorkspace && ["training", "reviews", "archive"].includes(selectedWorkspace.moduleSlug)
      ? getAiConsolePrimaryRegistryProjectionAvailability(selectedWorkspace.moduleSlug)
    : selectedWorkspace?.moduleSlug === "control"
      ? getAiConsoleControlProjectionAvailability(selectedWorkspace.slug)
    : "not_connected"
  // The history workbench polls its own paged list and selected Run. Running the
  // aggregate projection during SSR duplicates those reads and delays navigation.
  const historyPanel = Boolean(selectedWorkspace && usesTrainingHistoryWorkbench(selectedWorkspace))
  const initialProjectionResult = selectedWorkspace && !historyPanel
    ? await queryAiConsoleWorkspaceProjection(selectedWorkspace, selectedWorkspace.workAreas[0] ?? "default")
    : null
  const projectionAvailability = initialProjectionResult?.dataStatus ?? configuredProjectionAvailability
  const projectionLabel = historyPanel ? "见训练历史面板" : projectionAvailability === "connected"
    ? "已连接"
    : projectionAvailability === "partial"
      ? "部分连接"
      : projectionAvailability === "unknown_or_stale"
        ? "未知或失效"
        : "未接入"
  const boundedControlWorkspaces = ["tasks", "capabilities", "training", "reviews", "world"]
  const writeCapabilityLabel = selectedWorkspace?.moduleSlug === "control"
    ? boundedControlWorkspaces.includes(selectedWorkspace.slug) ? "BOUNDED" : "DISABLED"
    : "NOT APPLICABLE"
  const initialProjection: WorkspaceQueryPayload | undefined = selectedWorkspace && initialProjectionResult
    ? {
        contractStatus: "ready",
        dataStatus: initialProjectionResult.dataStatus,
        sourceIdentity: initialProjectionResult.sourceIdentity,
        selectedView: selectedWorkspace.workAreas[0] ?? undefined,
        result: initialProjectionResult,
      }
    : undefined


  const isTraining = moduleSlug === "training"
  const isSystem = moduleSlug === "system"
  const isOverview = !selectedWorkspace
  const childLinks = workspaces.map((child) => (
    <Link key={child.route} prefetch={false} href={child.route} aria-current={workspaceSlug === child.slug ? "page" : undefined}
      title={child.summary}>{child.title}</Link>
  ))

  return (
    <main className={styles.page} data-framework={framework.id} data-module={consoleModule.slug}
      aria-labelledby="business-title" id="ai-console-workspace-main">
      <header className={styles.heading}>
        <h1 id="business-title">{pageTitle}</h1><code title={framework.title}>{consoleModule.id}</code>
        <div className={styles.shortcuts}>
          {isTraining && <Link className={styles.accent} prefetch={false} href="/ai-console/training/painting?candidate=v32">V32 继承与监督 ↗</Link>}
          {isTraining && <Link className={styles.accent} prefetch={false} href="/ai-console/training/painting?candidate=v31">观察 V31 绘画过程 ↗</Link>}
          {moduleSlug === "runtime" && <Link prefetch={false} href="/local-backup/work/natural-map?view=state">查看世界事实 ↗</Link>}
          {moduleSlug === "reviews" && <Link prefetch={false} href="/local-backup/work/native-stage0-review?batch=v30&epoch=24">查看 V30 第 24 轮原生审核 ↗</Link>}
          {moduleSlug === "evidence" && <Link prefetch={false} href="/local-backup/work">查阅工作记录 ↗</Link>}
          {moduleSlug === "data" && <Link prefetch={false} href="/local-backup/inventory">查看数据资产 ↗</Link>}
          {moduleSlug === "control" && <strong>受控操作 · 服务端复核</strong>}
          <WorkspaceNotesLinks dictionary={!!selectedWorkspace} />
        </div>
      </header>
      {!isOverview && <nav className={styles.secondary} aria-label={consoleModule.title + "二级目录"}>
        <Link href={consoleModule.route} prefetch={false}>模块总览</Link>
        {childLinks}
      </nav>}

      {((isTraining && (isOverview || ["overview", "checkpoints", "runs"].includes(workspaceSlug ?? "")))
        || (moduleSlug === "tasks" && (isOverview || ["current", "active"].includes(workspaceSlug ?? "")))) &&
        <TrainingProgress showAll={workspaceSlug === "checkpoints"} />}
      {moduleSlug === "tasks" && (workspaceSlug === "current" || workspaceSlug === "active") && <p>下方为独立的公共登记。已完成的登记任务不代表当前 V32 执行进度。</p>}
      {isTraining && workspaceSlug === "overview" && <AiConsoleObservabilityPanel mode="training" />}
      {(moduleSlug === "tasks" || moduleSlug === "reviews") && isOverview && <AiConsoleCurrentExecutionStatus />}
      {isSystem && (isOverview || workspaceSlug === "resources") && <AiConsoleObservabilityPanel mode="resources" />}
      {isSystem && workspaceSlug === "telemetry" && <AiConsoleObservabilityPanel mode="telemetry" />}
      {isSystem && <AiConsoleLiveStatus />}

      {selectedWorkspace ? (
        <>
          <section id="workspace-projection" aria-label={selectedWorkspace.title}>
            <AiConsoleWorkspaceWorkbench key={selectedWorkspace.route} initialProjection={initialProjection} workspace={selectedWorkspace} />
          </section>
          {workspaceNeighbors && <nav className={styles.flow} aria-label="关联工作页">
            {workspaceNeighbors.previous && <Link prefetch={false} href={workspaceNeighbors.previous.route}>← {workspaceNeighbors.previous.title}</Link>}
            {workspaceNeighbors.next && <Link prefetch={false} href={workspaceNeighbors.next.route}>{workspaceNeighbors.next.title} →</Link>}
          </nav>}
        </>
      ) : (
        <WorkspaceDirectory workspaces={workspaces} summary={pageSummary} title={consoleModule.plane === "control" ? "操作范围" : "工作区"} />
      )}
      <details className={styles.notes} id="record-contract">
        <summary>数据说明与来源 · {framework.title}</summary>
        <p>{pageSummary}</p>
        <dl className={styles.about}>
          <div><dt>上游</dt><dd>{relationContract.upstream}</dd></div>
          <div><dt>下游</dt><dd>{relationContract.downstream}</dd></div>
          <div><dt>证据绑定</dt><dd>{relationContract.evidenceBinding}</dd></div>
          <div><dt>规则</dt><dd>{relationContract.operatingRule}</dd></div>
          <div><dt>目录校验</dt><dd>{catalogIntegrity.ok ? "通过" : "目录不完整"}</dd></div>
          {selectedWorkspace && <>
            <div><dt>主要实体</dt><dd>{selectedWorkspace.primaryEntity}</dd></div>
            <div><dt>权威来源</dt><dd>{selectedWorkspace.sourceOfTruth}</dd></div>
            <div><dt>更新语义</dt><dd>{selectedWorkspace.updateSemantics}</dd></div>
            <div><dt>状态机</dt><dd>{selectedWorkspace.stateContract.stateMachine}</dd></div>
            <div><dt>状态字段</dt><dd>{selectedWorkspace.stateContract.canonicalField}</dd></div>
            <div><dt>裁决</dt><dd>{selectedWorkspace.stateContract.truthRule}</dd></div>
            <div id="integration-status"><dt>初次读取</dt><dd>{projectionLabel} · {writeCapabilityLabel}</dd></div>
            <div><dt>适用边界</dt><dd>{selectedWorkspace.boundary}</dd></div>
          </>}
        </dl>
        {isOverview && <dl className={styles.about}>{workspaces.map(item =>
          <div key={item.route}><dt>{item.title}</dt><dd>{item.primaryEntity} · {item.updateSemantics}</dd></div>)}</dl>}
        <code>{selectedWorkspace?.route ?? consoleModule.route}</code>
      </details>
      {selectedWorkspace && <details className={styles.notes} id="field-dictionary">
        <summary>字段字典 · {selectedWorkspace.fields.length}</summary>
        <AiConsoleFieldDictionary fields={selectedWorkspace.fields} />
      </details>}
    </main>
  )
}
