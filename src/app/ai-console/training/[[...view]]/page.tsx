import { AiPainting } from "../../ai-console-painting"
import { AiConsoleWorkspacePage, createAiConsoleWorkspaceMetadata } from "../../ai-console-workspace"

type PageProps = { params: Promise<{ view?: string[] }> }

export async function generateMetadata({ params }: PageProps) {
  const { view = [] } = await params
  if (view.join("/") === "painting") return { title: "AI 绘画学习 | AI-PET-WORLD" }
  return createAiConsoleWorkspaceMetadata("training", view.join("/") || undefined)
}

export default async function TrainingWorkspacePage({ params }: PageProps) {
  const { view = [] } = await params
  if (view.join("/") === "painting") return <AiPainting />
  return <AiConsoleWorkspacePage moduleSlug="training" workspaceSlug={view.join("/") || undefined} />
}

