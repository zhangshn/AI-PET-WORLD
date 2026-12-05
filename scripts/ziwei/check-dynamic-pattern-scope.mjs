import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

const root = process.cwd()
const clientPath = path.join(
  root,
  "src",
  "app",
  "ziwei",
  "_components",
  "ziwei-client-page.tsx"
)
const overviewPath = path.join(
  root,
  "src",
  "app",
  "ziwei",
  "_components",
  "pattern-overview-panel.tsx"
)
const pageDocPath = path.join(root, "docs", "ziwei", "PAGE_ACCEPTANCE.md")

function fail(message) {
  console.error(`[check-dynamic-pattern-scope] ${message}`)
  process.exit(1)
}

for (const filePath of [clientPath, overviewPath, pageDocPath]) {
  if (!existsSync(filePath)) {
    fail(`missing file: ${path.relative(root, filePath)}`)
  }
}

const clientText = readFileSync(clientPath, "utf8")
const overviewText = readFileSync(overviewPath, "utf8")
const pageDocText = readFileSync(pageDocPath, "utf8")

for (const marker of [
  "patternPalaces",
  "buildCurrentFlowPatternPalaces",
  "selectedFlow: selectedDynamicFlowDetail",
  "isLifePalace = palace.branch === lifeBranch",
  "matches: buildZiweiPatternMatches(patternPalaces)",
  "palaces={patternPalaces}",
  "scopeLabel={selectedDynamicFlowDetail.label}",
  "<PatternPalaceSummaryPanel",
  "<PatternStatisticsPanel",
  "<PatternGapPanel",
  "<PatternSourceIndexPanel",
  "<PatternConsistencyPanel"
]) {
  if (!clientText.includes(marker)) {
    fail(`client page is missing marker: ${marker}`)
  }
}

if (clientText.includes("matches: buildZiweiPatternMatches(viewModel.palaceDetails)")) {
  fail("pattern palace summary should not use natal-only palace details")
}

for (const marker of [
  "scopeLabel: string",
  "{formatPatternScopeLabel(props.scopeLabel)} · {summary.hitCount} 命中",
  "原盘格局",
  "`${scopeLabel}格局`"
]) {
  if (!overviewText.includes(marker)) {
    fail(`pattern overview panel is missing marker: ${marker}`)
  }
}

for (const marker of [
  "格局面板只显示盘中命中的结果",
  "原盘、大限、流年、流月、流日、流时的格局要分层标注"
]) {
  if (!pageDocText.includes(marker)) {
    fail(`PAGE_ACCEPTANCE.md is missing marker: ${marker}`)
  }
}

console.log("[check-dynamic-pattern-scope] ok")
