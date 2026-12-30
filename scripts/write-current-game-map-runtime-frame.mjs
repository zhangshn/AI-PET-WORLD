import { buildSourceFactIds } from "./lib/legacy-runtime-source-facts.mjs"
import fs from "node:fs"
import path from "node:path"
import { withCompiledGameMapModules } from "./lib/game-map-module-compilation.mjs"
import { createRequire } from "node:module"
import { BASELINE_IDENTITY } from "./lib/natural-world-baseline-proof.mjs"

const naturalWorld = BASELINE_IDENTITY.worldId
const naturalStore = path.resolve("data/world-runtime", BASELINE_IDENTITY.ownerId, naturalWorld + ".json")

const runtimeIndexPath = path.resolve(process.argv[2] ?? "data/world-runtime/latest-world.json")
const approvedRoot = path.resolve(process.argv[3] ?? "data/world-approved-frames")
const outputRoot = path.resolve(process.argv[4] ?? ".runtime/game-map-runtime-frame")

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"))
}

function writeReport(report) {
  console.log(JSON.stringify(report, null, 2))
}


function readCurrentRuntime() {
  if (!fs.existsSync(runtimeIndexPath)) {
    return {
      status: "blocked_runtime_index_missing",
      runtimeIndex: null,
      runtimeSave: null,
      warnings: [`runtime_index_missing:${runtimeIndexPath}`],
    }
  }

  const runtimeIndex = readJson(runtimeIndexPath)
  const runtimePath = path.resolve(runtimeIndex.path ?? "")
  if (!runtimeIndex.path || !fs.existsSync(runtimePath)) {
    return {
      status: "blocked_runtime_save_missing",
      runtimeIndex,
      runtimeSave: null,
      warnings: [`runtime_save_missing:${runtimePath}`],
    }
  }

  return {
    status: "runtime_found",
    runtimeIndex,
    runtimeSave: readJson(runtimePath),
    warnings: [],
  }
}

function readApprovedFrameRecord(runtimeSave) {
  const approvedIndexPath = path.join(
    approvedRoot,
    runtimeSave.ownerId,
    runtimeSave.worldId,
    "latest-approved-frame.json",
  )

  if (!fs.existsSync(approvedIndexPath)) {
    return {
      status: "blocked_approved_frame_missing",
      approvedIndexPath,
      approvedFrameRecord: null,
      warnings: [`approved_frame_index_missing:${approvedIndexPath}`],
    }
  }

  const approvedIndex = readJson(approvedIndexPath)
  const approvedRecordPath = path.resolve(approvedIndex.path ?? "")
  if (!approvedIndex.path || !fs.existsSync(approvedRecordPath)) {
    return {
      status: "blocked_approved_frame_record_missing",
      approvedIndexPath,
      approvedFrameRecord: null,
      warnings: [`approved_frame_record_missing:${approvedRecordPath}`],
    }
  }

  return {
    status: "approved_frame_found",
    approvedIndexPath,
    approvedFrameRecord: readJson(approvedRecordPath),
    warnings: [],
  }
}

function rejectNaturalRequest() {
  writeReport({ok:false, status:"invalid_natural_frame_request", recordPath:null})
  process.exitCode = 1
}

async function writeCurrentNaturalFrame() {
  try {
    const {publishReviewedNaturalFrame} = await import("./lib/natural-frame-publication.mjs")
    const published = await publishReviewedNaturalFrame()
    if (published) return writeReport(published)
    const {assessCurrentNaturalFrameForPublication} = await import("./lib/natural-frame-publication-admission.mjs")
    const decision = await assessCurrentNaturalFrameForPublication()
    writeReport(decision)
    if (!decision.ok) process.exitCode = 1
  } catch (error) {
    // Registry integrity errors stop before a receipt can be sealed. Keep the
    // domain refusal instead of flattening it into an unrelated image error.
    if (error.assessment?.requiredCapabilityScope === "ai_painter" && error.productionAdmitted === false) {
      writeReport({ok:false, worldId:naturalWorld, status:error.code, recordPath:null})
      process.exitCode = 1
      return
    }
    writeReport({ok:false, worldId:naturalWorld, status:error.code === "current_natural_map_candidate_missing" ||
      error.code === "stale_natural_map_snapshot" ? error.code : "natural_frame_evidence_unavailable",
      message:error instanceof Error ? error.message : String(error), recordPath:null})
    process.exitCode = 1
  }
}

async function main() {
  const args = process.argv.slice(2)
  if (args[0] === "--world-id") {
    if (args.length !== 2 || args[1] !== naturalWorld) return rejectNaturalRequest()
    return writeCurrentNaturalFrame()
  }
  if (runtimeIndexPath === naturalStore) {
    if (args.length !== 1) return rejectNaturalRequest()
    return writeCurrentNaturalFrame()
  }
  const runtimeRead = readCurrentRuntime()
  if (!runtimeRead.runtimeSave) {
    writeReport({
      ok: false,
      status: runtimeRead.status,
      runtimeIndexPath,
      outputRoot,
      warnings: runtimeRead.warnings,
      tags: ["game_map_runtime_frame_write", "blocked"],
    })
    return
  }

  const runtimeSave = runtimeRead.runtimeSave
  // A natural save is never interpreted as a legacy home map, including through an index.
  if (runtimeSave.version === "natural-world-runtime-save-v1" || runtimeSave.worldId === naturalWorld) {
    if (args.length > 1 || runtimeSave.worldId !== naturalWorld || path.resolve(runtimeRead.runtimeIndex.path) !== naturalStore) {
      return rejectNaturalRequest()
    }
    return writeCurrentNaturalFrame()
  }
  const sourceFactIds = buildSourceFactIds(runtimeSave)
  const approvedRead = readApprovedFrameRecord(runtimeSave)

  return withCompiledGameMapModules(async (compileOutputDir) => {
    const require = createRequire(import.meta.url)
    const approvedSourceModule = require(
      path.join(compileOutputDir, "game-map-approved-frame-source.js"),
    )

    const result = await approvedSourceModule.runCurrentWorldRuntimeFramePipeline({
      saveRecord: runtimeSave,
      sourceFactIds,
      approvedFrameRecord: approvedRead.approvedFrameRecord,
      allowStructuredFallback: true,
      outputRoot,
      createdAt: new Date().toISOString(),
  })

  writeReport({
    ok: result.passed,
    status: result.status,
    ownerId: runtimeSave.ownerId,
    worldId: runtimeSave.worldId,
    tick: runtimeSave.tick,
    sourceFactCount: sourceFactIds.length,
    runtimeFrameId: result.runtimeFrame?.runtimeFrameId ?? null,
    recordPath: result.writeResult?.recordPath ?? null,
    latestPath: result.writeResult?.latestPath ?? null,
    approvedFrameStatus: approvedRead.status,
    blockedReasons: result.blockedReasons,
    warnings: [...approvedRead.warnings, ...(result.writeResult?.warnings ?? [])],
    tags: [
      ...result.tags,
      result.runtimeFrame?.visual?.source === "ai_painter_approved_frame"
        ? "approved_frame_visual_layer_used"
        : "structured_fallback_visual_layer_used",
    ],
  })
  })
}

main().catch((error) => {
  writeReport({
    ok: false,
    status: "failed",
    message: error instanceof Error ? error.message : String(error),
    runtimeIndexPath,
    approvedRoot,
    outputRoot,
    tags: ["game_map_runtime_frame_write", "failed"],
  })
  process.exit(1)
})
