import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

const root = process.cwd()
const chartGridPath = path.join(
  root,
  "src",
  "app",
  "ziwei",
  "_components",
  "ziwei-chart-grid.tsx"
)
const clientPath = path.join(
  root,
  "src",
  "app",
  "ziwei",
  "_components",
  "ziwei-client-page.tsx"
)
const stylePath = path.join(
  root,
  "src",
  "app",
  "ziwei",
  "_styles",
  "ziwei-page.module.css"
)
const pageDocPath = path.join(root, "docs", "ziwei", "PAGE_ACCEPTANCE.md")

function fail(message) {
  console.error(`[check-dynamic-palace-markers] ${message}`)
  process.exit(1)
}

for (const filePath of [
  chartGridPath,
  clientPath,
  stylePath,
  pageDocPath
]) {
  if (!existsSync(filePath)) {
    fail(`missing file: ${path.relative(root, filePath)}`)
  }
}

const chartGridText = readFileSync(chartGridPath, "utf8")
const clientText = readFileSync(clientPath, "utf8")
const styleText = readFileSync(stylePath, "utf8")
const pageDocText = readFileSync(pageDocPath, "utf8")

for (const marker of [
  "dynamicFlows: ZiweiDynamicFlowDetailView[]",
  "selectedFlowType: ZiweiDynamicFlowDetailView[\"type\"]",
  "buildDynamicMarkersByBranch",
  "buildSelectedDynamicSectorMarkersByBranch",
  "ZIWEI_DYNAMIC_SECTOR_ORDER",
  "ZIWEI_DYNAMIC_SECTOR_LABELS",
  "formatDynamicFlowScopeLabel",
  "formatDynamicLifeMarkerLabel",
  "getDynamicPalaceMarkerClassName",
  "getDynamicPalaceMarkerToneClassName",
  "原命",
  "本命",
  "`${flow.label}命`",
  "dynamicPalaceMarkerLiuNian",
  "dynamicPalaceMarkerLiuYue",
  "dynamicPalaceMarkerLiuRi",
  "palaceTimeLayer",
  "palaceStaticMarkers",
  "DYNAMIC_SECTOR_MARKER_DISPLAY_LIMIT",
  "DYNAMIC_STAR_DISPLAY_LIMIT",
  "dynamicOverflowMarker",
  "compareSelectedDynamicStars",
  "getDynamicStarKindClassName",
  "dynamicStarTransformation",
  "dynamicSectorMarkers",
  "dynamicSectorMarker",
  "dynamicPalaceMarkerActive"
]) {
  if (!chartGridText.includes(marker)) {
    fail(`chart grid is missing marker: ${marker}`)
  }
}

for (const marker of [
  "dynamicFlows={viewModel.dynamicFlowDetails}",
  "selectedFlowType={selectedFlowType}"
]) {
  if (!clientText.includes(marker)) {
    fail(`client page is missing marker: ${marker}`)
  }
}

for (const marker of [
  ".natalPalaceMarker",
  ".palaceTimeLayer",
  ".palaceStaticMarkers",
  ".dynamicOverflowMarker",
  ".dynamicStarTransformation",
  ".dynamicStarFlowing",
  ".dynamicStarAnnualCycle",
  ".dynamicSectorMarkers",
  ".dynamicPalaceMarker",
  ".dynamicSectorMarker",
  ".dynamicPalaceMarkerNatal",
  ".dynamicPalaceMarkerDaYun",
  ".dynamicPalaceMarkerLiuNian",
  ".dynamicPalaceMarkerLiuYue",
  ".dynamicPalaceMarkerLiuRi",
  ".dynamicPalaceMarkerLiuShi",
  ".dynamicPalaceMarkerActive"
]) {
  if (!styleText.includes(marker)) {
    fail(`style is missing marker: ${marker}`)
  }
}

for (const marker of [
  "动态命宫标记",
  "命宫、身宫、原命、大限命、流年命、流月命、流日命、流时命等标记按当前选择显示"
]) {
  if (!pageDocText.includes(marker)) {
    fail(`PAGE_ACCEPTANCE.md is missing marker: ${marker}`)
  }
}

console.log("[check-dynamic-palace-markers] ok")
