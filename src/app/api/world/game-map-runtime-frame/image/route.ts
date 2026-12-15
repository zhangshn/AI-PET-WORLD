import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"

import { NextResponse, type NextRequest } from "next/server"

import { readLatestGameMapRuntimeFrameRecord } from "@/world/game-map-frame"
import { readWorldRuntimeSaveRecord } from "@/world/runtime/world-runtime-store-adapter"
import { buildWorldVisualFactManifest } from "@/world/world-visual-painter"
import { aiPetWorldPhysicalRuntimeRoot } from "@/server/ai-pet-world-storage"
import { assertRuntimeCompositeImagePath } from "@/world/runtime/runtime-path-security"
import { requiresNaturalWorldPlayerGrant } from "@/world/runtime/natural-world-client-access"
import { checkRuntimeImageSha, readNaturalPlayerFrameResponse } from "@/world/runtime/natural-player-view"

export const dynamic = "force-dynamic"

const WORLD_FORMAL_JUDGE_REQUIRED_TAG = "formal_game_map_visual_judge_passed"

export async function GET(request: NextRequest) {
  const worldIds = request.nextUrl.searchParams.getAll("worldId")
  const [worldId] = worldIds
  if (worldIds.length !== 1 || !worldId) {
    return NextResponse.json(
      { ok: false, status: "world_id_required_for_runtime_image" },
      { status: 400 },
    )
  }
  if (requiresNaturalWorldPlayerGrant(worldId)) {
    return readNaturalPlayerFrameResponse(request,worldId)
  }
  const ticks = request.nextUrl.searchParams.getAll("tick")
  const [requestedTick] = ticks
  if (ticks.length > 1 || (requestedTick !== undefined &&
    (!/^\d+$/u.test(requestedTick) || !Number.isSafeInteger(Number(requestedTick))))) {
    return NextResponse.json({ ok: false, status: "runtime_tick_invalid" }, { status: 400 })
  }
  const stored = await readWorldRuntimeSaveRecord({ worldId })
  if (stored.status === "failed" || stored.status === "invalid") {
    return NextResponse.json(
      { ok: false, status: "world_runtime_image_save_unavailable" },
      { status: stored.status === "failed" ? 503 : 409 },
    )
  }
  const saveRecord = stored.record
  if (stored.status !== "found" || !saveRecord || saveRecord.worldId !== worldId ||
    (requestedTick !== undefined && Number(requestedTick) !== saveRecord.tick)) {
    return NextResponse.json({ ok: false, status: "blocked_world_runtime_image_not_ready" }, { status: 404 })
  }
  const factManifest = buildWorldVisualFactManifest({ saveRecord })
  const recordRead = await readLatestGameMapRuntimeFrameRecord({
    ownerId: saveRecord.ownerId,
    worldId: saveRecord.worldId,
    currentTick: saveRecord.tick,
    currentSourceFactIds: factManifest.sourceFactIds,
  })
  const runtimeFrame = recordRead.record?.runtimeFrame ?? null
  const compositeOutput = runtimeFrame?.composition.compositeOutput ?? null

  if (
    recordRead.status !== "found" ||
    runtimeFrame === null ||
    compositeOutput === null ||
    runtimeFrame.worldPageContract.canShowInWorld !== true ||
    runtimeFrame.composition.compositionStatus.canEnterWorld !== true ||
    !compositeOutput.tags.includes("runtime_compositor_from_ai_visual_units") ||
    !compositeOutput.tags.includes(WORLD_FORMAL_JUDGE_REQUIRED_TAG)
  ) {
    return NextResponse.json(
      {
        ok: false,
        status: "blocked_world_runtime_image_not_ready",
      },
      { status: 404 },
    )
  }

  const digest = checkRuntimeImageSha(request.nextUrl.searchParams, compositeOutput.imageSha256)
  if (digest === "duplicate") {
    return NextResponse.json({ ok: false, status: "runtime_sha_invalid" }, { status: 400 })
  }
  if (digest === "invalid" || digest === "mismatch") {
    return NextResponse.json(
      {
        ok: false,
        status: "blocked_world_runtime_image_sha_mismatch",
      },
      { status: 404 },
    )
  }

  if (!/^[a-f0-9]{64}$/u.test(compositeOutput.imageSha256)) {
    return NextResponse.json(
      {
        ok: false,
        status: "blocked_world_runtime_image_hash_missing",
      },
      { status: 404 },
    )
  }

  const workspaceRoot = resolve(process.cwd())
  let imagePath: string
  try {
    imagePath = await assertRuntimeCompositeImagePath(
      resolve(compositeOutput.imageUrl), workspaceRoot, aiPetWorldPhysicalRuntimeRoot, worldId, saveRecord.tick,
    )
  } catch {
    return NextResponse.json(
      { ok: false, status: "blocked_world_runtime_image_outside_workspace" },
      { status: 403 },
    )
  }

  let bytes: Buffer
  try {
    bytes = await readFile(imagePath)
  } catch {
    return NextResponse.json(
      { ok: false, status: "blocked_world_runtime_image_unreadable" },
      { status: 404 },
    )
  }
  const observedSha256 = createHash("sha256").update(bytes).digest("hex")
  if (observedSha256 !== compositeOutput.imageSha256) {
    return NextResponse.json(
      { ok: false, status: "blocked_world_runtime_image_content_sha_mismatch" },
      { status: 409 },
    )
  }

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": imageContentType(compositeOutput.imageFormat),
      "Cache-Control": "no-store",
      "X-World-Runtime-Image-Sha256": observedSha256,
    },
  })
}

function imageContentType(format: string): string {
  if (format === "webp") return "image/webp"
  if (format === "jpg") return "image/jpeg"
  return "image/png"
}
