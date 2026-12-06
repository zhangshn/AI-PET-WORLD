import { measureCompositeOutputQuality, repairCompositeSeams, parseTerrainPatchSlotId } from "./game-map-composite-image-analysis"
import type { GameMapRuntimeCompositorAuditItem, GameMapRuntimeCompositorQualityMetrics } from "./game-map-composite-image-analysis"
export type { GameMapRuntimeCompositorAuditItem, GameMapRuntimeCompositorQualityMetrics } from "./game-map-composite-image-analysis"
import { pointInVisualMaskPolygon as pointInVisualPolygon } from "./game-map-geometry"
import {runtimeWorkingDirectory,resolveRuntimePath} from '../../../scripts/lib/runtime-working-directory.mjs'
import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { isAbsolute, join} from 'node:path'

import sharp, { type OverlayOptions } from "sharp"

import type {
  GameMapCompositeManifest,
  GameMapCompositeOutput,
  GameMapVisualUnitSlot,
} from "./game-map-composite-schema"
import { bindGameMapCompositeOutput } from "./game-map-composite-material-binding"
import type { GameMapFormalVisualJudgeReport } from "./game-map-formal-visual-judge"
import { judgeFormalGameMapCompositeOutput } from "./game-map-formal-visual-judge"

export type GameMapRuntimeCompositorStatus =
  | "runtime_composite_output_written"
  | "blocked_materials_incomplete"
  | "blocked_material_image_unreadable"
  | "blocked_material_image_mismatch"
  | "blocked_composite_output_binding"

type TerrainPatchFeather = {
  left: boolean
  top: boolean
}

export type GameMapRuntimeCompositorResult = {
  status: GameMapRuntimeCompositorStatus
  passed: boolean
  manifest: GameMapCompositeManifest | null
  output: GameMapCompositeOutput | null
  outputPath: string | null
  auditPath: string | null
  formalVisualJudgePath: string | null
  formalVisualJudgeReport?: GameMapFormalVisualJudgeReport
  auditItems: GameMapRuntimeCompositorAuditItem[]
  qualityMetrics?: GameMapRuntimeCompositorQualityMetrics
  blockedReasons: string[]
  tags: string[]
}

export async function composeGameMapRuntimeOutput(input: {
  manifest: GameMapCompositeManifest
  outputRoot?: string
  composedAt?: string
}): Promise<GameMapRuntimeCompositorResult> {
  const { manifest } = input
  const outputRoot = input.outputRoot
    ? resolveRuntimePath(input.outputRoot)
    : join(
        /* turbopackIgnore: true */ runtimeWorkingDirectory(),
        ".runtime",
        "game-map-runtime-compositor"
      )
  const composedAt = input.composedAt ?? new Date().toISOString()
  const bindingsBySlotId = new Map(
    manifest.visualMaterialBindings.map((binding) => [binding.slotId, binding])
  )

  const missingSlots = manifest.visualUnitSlots.filter(
    (slot) => !bindingsBySlotId.has(slot.slotId)
  )
  if (missingSlots.length > 0) {
    return blocked("blocked_materials_incomplete", missingSlots.map((slot) => slot.slotId))
  }

  const frameWidth = Math.ceil(
    Math.max(...manifest.tileChunks.map((chunk) => chunk.bounds.x + chunk.bounds.width))
  )
  const frameHeight = Math.ceil(
    Math.max(...manifest.tileChunks.map((chunk) => chunk.bounds.y + chunk.bounds.height))
  )
  const compositeInputs: OverlayOptions[] = []
  const auditItems: GameMapRuntimeCompositorAuditItem[] = []

  const orderedSlots = [...manifest.visualUnitSlots].sort((left, right) => {
    const priorityDelta = runtimeCompositorZIndex(left) - runtimeCompositorZIndex(right)
    if (priorityDelta !== 0) return priorityDelta
    return left.zIndex - right.zIndex
  })
  const terrainPatchFeathers = buildTerrainPatchFeathers(orderedSlots)

  for (const slot of orderedSlots) {
    const binding = bindingsBySlotId.get(slot.slotId)
    if (!binding) continue

    const sourceBytes = await readMaterialImageBytes(binding.imageUrl)
    if (sourceBytes === null) {
      return blocked("blocked_material_image_unreadable", [binding.imageUrl])
    }

    const sourceSha256 = sha256(sourceBytes)
    if (sourceSha256 !== binding.imageSha256) {
      return blocked("blocked_material_image_mismatch", [
        `${slot.slotId}:sha256_mismatch`,
      ])
    }

    const metadata = await sharp(sourceBytes, { failOn: "error" }).metadata()
    if (
      metadata.width !== binding.imageWidth ||
      metadata.height !== binding.imageHeight ||
      metadata.format !== binding.imageFormat
    ) {
      return blocked("blocked_material_image_mismatch", [
        `${slot.slotId}:metadata_mismatch`,
      ])
    }

    if (slot.unitKind === "boundary_texture") {
      continue
    }

    const placement = slotToPlacement(slot)
    const resizedMaterial = await sharp(sourceBytes, { failOn: "error" })
      .resize(placement.width, placement.height, { fit: "cover" })
      .png()
      .toBuffer()
    const material = await applySlotAlphaMask(
      resizedMaterial,
      slot,
      placement,
      terrainPatchFeathers.get(slot.slotId)
    )

    compositeInputs.push({
      input: material,
      left: placement.left,
      top: placement.top,
    })
    auditItems.push({
      slotId: slot.slotId,
      unitKind: slot.unitKind,
      bindingId: binding.bindingId,
      approvedAssetId: binding.approvedAssetId,
      left: placement.left,
      top: placement.top,
      width: placement.width,
      height: placement.height,
      sourceImageWidth: binding.imageWidth,
      sourceImageHeight: binding.imageHeight,
      sourceImageUrl: binding.imageUrl,
      sourceImageSha256: sourceSha256,
      sourceHasAlpha: metadata.hasAlpha === true,
    })
  }

  const outputDir = join(outputRoot, manifest.worldId, String(manifest.tick))
  const outputPath = join(outputDir, `${manifest.manifestId}-composite-output.png`)
  const auditPath = join(outputDir, `${manifest.manifestId}-compositor-audit.json`)
  const formalVisualJudgePath = join(
    outputDir,
    `${manifest.manifestId}-formal-visual-judge.json`
  )
  await mkdir(outputDir, { recursive: true })

  const compositeBytes = await sharp({
    create: {
      width: frameWidth,
      height: frameHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(compositeInputs)
    .png()
    .toBuffer()
  let outputBytes = await repairCompositeSeams(compositeBytes, auditItems)
  outputBytes = await applyProfessionalNaturalHomeFinish(outputBytes, orderedSlots)
  const outputSha256 = sha256(outputBytes)
  const qualityMetrics = await measureCompositeOutputQuality(outputBytes, auditItems)
  const qualityTags =
    qualityMetrics.gridArtifactSuspected ||
    qualityMetrics.repetitiveTextureArtifactSuspected ||
    qualityMetrics.objectMaterialAlphaMissingSuspected
    ? [
        "composite_quality_failed_candidate_only",
        "composite_grid_artifact_suspected",
        ...(qualityMetrics.visibleGridArtifactSuspected
          ? ["composite_visible_grid_artifact_suspected"]
          : []),
        ...(qualityMetrics.patchBandArtifactSuspected
          ? ["composite_patch_band_artifact_suspected"]
          : []),
    ...(qualityMetrics.repetitiveTextureArtifactSuspected
          ? ["composite_repetitive_texture_suspected"]
          : []),
        ...(qualityMetrics.denseTextureArtifactSuspected
          ? ["composite_dense_texture_suspected"]
          : []),
        ...(qualityMetrics.objectMaterialAlphaMissingSuspected
          ? ["composite_object_material_alpha_missing"]
          : []),
      ]
    : ["composite_quality_grid_artifact_not_detected"]
  await writeFile(outputPath, outputBytes)

  const baseOutput: GameMapCompositeOutput = {
    source: "runtime_compositor_from_ai_visual_units",
    imageUrl: outputPath,
    imageSha256: outputSha256,
    imageWidth: frameWidth,
    imageHeight: frameHeight,
    imageFormat: "png",
    sourceFactIds: manifest.sourceFactIds,
    tags: [
      "runtime_compositor_from_ai_visual_units",
      "complete_game_map_composite_output",
      "ai_visual_unit_composite_audit",
      ...qualityTags,
    ],
  }
  const formalVisualJudgeReport = await judgeFormalGameMapCompositeOutput({
    manifest,
    output: baseOutput,
    outputBytes,
    compositorQualityMetrics: qualityMetrics,
  })
  await writeFile(
    formalVisualJudgePath,
    JSON.stringify(formalVisualJudgeReport, null, 2),
    "utf8"
  )
  const formalVisualJudgeTags = formalVisualJudgeReport.passed
    ? formalVisualJudgeReport.tags
    : [
        ...formalVisualJudgeReport.tags,
        "composite_quality_failed_candidate_only",
      ]
  const output: GameMapCompositeOutput = {
    ...baseOutput,
    tags: uniqueTags([...baseOutput.tags, ...formalVisualJudgeTags]),
  }

  await writeFile(
    auditPath,
    JSON.stringify(
      {
        schemaVersion: "game-map-runtime-compositor-audit-v1",
        composedAt,
        manifestId: manifest.manifestId,
        worldId: manifest.worldId,
        tick: manifest.tick,
        outputPath,
        outputSha256,
        outputWidth: frameWidth,
        outputHeight: frameHeight,
        formalVisualJudgePath,
        formalVisualJudgeStatus: formalVisualJudgeReport.status,
        sourceFactIds: manifest.sourceFactIds,
        itemCount: auditItems.length,
        qualityMetrics,
        items: auditItems,
        tags: [
          "runtime_compositor_from_ai_visual_units",
          "complete_game_map_composite_output",
          "ai_visual_unit_composite_audit",
          ...qualityTags,
          ...formalVisualJudgeTags,
        ],
      },
      null,
      2
    ),
    "utf8"
  )

  const outputBinding = bindGameMapCompositeOutput({ manifest, output })
  if (!outputBinding.passed || outputBinding.manifest === null) {
    return {
      status: "blocked_composite_output_binding",
      passed: false,
      manifest: null,
      output,
      outputPath,
      auditPath,
      formalVisualJudgePath,
      auditItems,
      qualityMetrics,
      formalVisualJudgeReport,
      blockedReasons: outputBinding.blockedReasons,
      tags: ["runtime_compositor_blocked"],
    }
  }

  return {
    status: "runtime_composite_output_written",
    passed: true,
    manifest: outputBinding.manifest,
    output,
    outputPath,
    auditPath,
    formalVisualJudgePath,
    auditItems,
    qualityMetrics,
    formalVisualJudgeReport,
    blockedReasons: [],
    tags: [
      "runtime_composite_output_written",
      "runtime_compositor_from_ai_visual_units",
      "world_page_candidate_after_composite_judge",
    ],
  }
}

async function readMaterialImageBytes(imageUrl: string): Promise<Buffer | null> {
  if (imageUrl.startsWith("data:image/")) {
    const commaIndex = imageUrl.indexOf(",")
    if (commaIndex < 0) return null
    return Buffer.from(imageUrl.slice(commaIndex + 1), "base64")
  }

  const filePath = isAbsolute(imageUrl)
    ? imageUrl
    : resolveRuntimePath(/* turbopackIgnore: true */ runtimeWorkingDirectory(), imageUrl)

  try {
    return await readFile(filePath)
  } catch {
    return null
  }
}

async function applyProfessionalNaturalHomeFinish(
  outputBytes: Buffer,
  slots: GameMapVisualUnitSlot[]
): Promise<Buffer> {
  const raw = await sharp(outputBytes, { failOn: "error" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const width = raw.info.width
  const height = raw.info.height
  const channels = raw.info.channels
  const data = Buffer.from(raw.data)
  const pathSlots = slots.filter((slot) => slot.unitKind === "path_texture")
  const shorelineSlots = slots.filter((slot) => slot.unitKind === "shoreline_texture")
  const waterSlots = slots.filter((slot) => slot.unitKind === "water_texture")
  const objectSlots = slots.filter((slot) => isObjectVisualUnit(slot.unitKind))

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * channels
      const red = data[offset] ?? 0
      const green = data[offset + 1] ?? 0
      const blue = data[offset + 2] ?? 0
      const alpha = data[offset + 3] ?? 255
      if (alpha < 250) continue

      const inPath = pathSlots.some((slot) => pointInVisualSlot(x + 0.5, y + 0.5, slot))
      const inShoreline = shorelineSlots.some((slot) =>
        pointInVisualSlot(x + 0.5, y + 0.5, slot)
      )
      const inWater = waterSlots.some((slot) => pointInVisualSlot(x + 0.5, y + 0.5, slot))
      const inObject = objectSlots.some((slot) => pointInVisualSlot(x + 0.5, y + 0.5, slot))
      const nearPath =
        !inPath &&
        !inShoreline &&
        !inWater &&
        !inObject &&
        pathSlots.some((slot) => pointNearVisualSlot(x + 0.5, y + 0.5, slot, 4))

      if (inPath) {
        writePixel(data, offset, stylizePathPixel(x, y))
      } else if (nearPath) {
        writePixel(data, offset, stylizePathShoulderPixel(red, green, blue, x, y))
      } else if (inShoreline) {
        writePixel(data, offset, stylizeShorelinePixel(red, green, blue, x, y))
      } else if (inWater) {
        writePixel(data, offset, stylizeWaterPixel(red, green, blue, x, y))
      } else if (!inWater && !inObject && isNaturalGrassPixel(red, green, blue)) {
        writePixel(data, offset, stylizeGrassPixel(red, green, blue, x, y))
      }
    }
  }

  return sharp(data, {
    raw: {
      width,
      height,
      channels,
    },
  })
    .png()
    .toBuffer()
}

function stylizeGrassPixel(
  red: number,
  green: number,
  blue: number,
  x: number,
  y: number
): [number, number, number] {
  const broad = smoothNoiseSigned(x / 118, y / 118, 101)
  const meadow = smoothNoiseSigned(x / 37, y / 31, 211)
  const tuft = smoothNoiseSigned(x / 13, y / 11, 307)
  const coolMoss = smoothNoiseSigned(x / 19, y / 17, 353)
  const warmLeaf = smoothNoiseSigned(x / 9, y / 8, 367)
  const blade = noiseSigned(x, y, 409)
  const contour = Math.sin(x * 0.025 + y * 0.015 + broad * 1.1)
  const detail = Math.sin(x * 0.73 + y * 0.31 + tuft * 1.8)
  const paletteA = smoothNoiseSigned(x / 41, y / 37, 907)
  const paletteB = smoothNoiseSigned(x / 29, y / 43, 911)
  const paletteC = smoothNoiseSigned(x / 47, y / 31, 919)

  if (coolMoss > 0.62) {
    return [
      clampByte(44 + broad * 11 + warmLeaf * 6 + blade * 2 + paletteA * 18 + paletteB * 12, 24, 126),
      clampByte(118 + broad * 15 + tuft * 10 + detail * 3 + paletteB * 20 + paletteC * 10, 88, 188),
      clampByte(52 + meadow * 10 + blade * 2 + paletteC * 24 - paletteA * 10, 22, 138),
    ]
  }

  if (warmLeaf < -0.56) {
    return [
      clampByte(68 + broad * 18 + tuft * 10 + blade * 2 + paletteA * 22 + paletteB * 14, 36, 146),
      clampByte(102 + meadow * 18 + contour * 4 + paletteB * 22 + paletteC * 10, 74, 178),
      clampByte(88 + coolMoss * 13 + blade * 2 + paletteC * 22 - paletteA * 8, 50, 150),
    ]
  }

  let nextRed =
    red * 0.16 +
    54 +
    broad * 17 +
    meadow * 16 +
    tuft * 12 +
    warmLeaf * 10 +
    blade * 7 +
    contour * 3 +
    paletteA * 44 +
    paletteB * 28
  let nextGreen =
    green * 0.12 +
    118 +
    broad * 17 +
    meadow * 18 +
    tuft * 14 +
    warmLeaf * 8 +
    detail * 4 +
    paletteB * 42 +
    paletteC * 26
  let nextBlue =
    blue * 0.16 +
    38 +
    broad * 12 +
    meadow * 16 -
    tuft * 7 +
    blade * 7 +
    paletteC * 46 -
    paletteA * 20

  if (smoothNoiseSigned(x / 23, y / 19, 613) > 0.58) {
    nextRed += 12
    nextGreen -= 2
    nextBlue += 15
  }
  if (smoothNoiseSigned(x / 17, y / 29, 719) < -0.62) {
    nextRed -= 10
    nextGreen += 13
    nextBlue -= 6
  }

  nextRed = clampByte(nextRed, 20, 174)
  nextBlue = clampByte(nextBlue, Math.max(16, nextRed / 1.62), 166)
  nextGreen = clampByte(Math.max(nextGreen, nextRed * 1.1, nextBlue * 1.06), 86, 222)
  const luma = nextRed * 0.299 + nextGreen * 0.587 + nextBlue * 0.114
  const saturation = Math.max(nextRed, nextGreen, nextBlue) - Math.min(nextRed, nextGreen, nextBlue)
  if (luma > 82 && saturation < 96) {
    const recovery = 96 - saturation
    nextGreen = clampByte(nextGreen + recovery * 0.72, 96, 222)
    nextRed = clampByte(nextRed - recovery * 0.42, 18, 174)
    nextBlue = clampByte(nextBlue - recovery * 0.36, 14, 166)
  }
  if (nextRed > 160 && nextGreen > 172 && nextBlue < 124) {
    nextBlue = 124
  }
  const finalLuma = nextRed * 0.299 + nextGreen * 0.587 + nextBlue * 0.114
  if (nextRed > 168 && nextGreen > 145 && nextBlue > 125 && finalLuma > 176) {
    nextRed = clampByte(nextRed - 18, 20, 166)
    nextGreen = clampByte(nextGreen - 8, 86, 214)
  }
  const cellX = Math.floor(x / 7)
  const cellY = Math.floor(y / 7)
  nextRed = clampByte(nextRed + noiseSigned(cellX, cellY, 923) * 16, 20, 174)
  nextGreen = clampByte(nextGreen + noiseSigned(cellX, cellY, 929) * 18, 86, 222)
  nextBlue = clampByte(nextBlue + noiseSigned(cellX, cellY, 937) * 16, 16, 166)
  const postNoiseLuma = nextRed * 0.299 + nextGreen * 0.587 + nextBlue * 0.114
  const postNoiseSaturation =
    Math.max(nextRed, nextGreen, nextBlue) - Math.min(nextRed, nextGreen, nextBlue)
  if (postNoiseLuma > 82 && postNoiseSaturation < 98) {
    const recovery = 98 - postNoiseSaturation
    nextGreen = clampByte(nextGreen + recovery * 0.86, 96, 222)
    nextRed = clampByte(nextRed - recovery * 0.42, 18, 174)
    nextBlue = clampByte(nextBlue - recovery * 0.38, 14, 166)
  }
  let pathLikeGrass =
    nextRed > 95 &&
    nextGreen > 75 &&
    nextBlue < 85 &&
    nextRed > nextBlue * 1.35 &&
    nextGreen > nextBlue * 1.15
  if (pathLikeGrass) {
    nextBlue = clampByte(Math.max(nextBlue, nextRed / 1.18, 88), 86, 166)
    nextGreen = clampByte(Math.max(nextGreen, nextBlue * 1.08), 92, 222)
  }
  pathLikeGrass =
    nextRed > 95 &&
    nextGreen > 75 &&
    nextBlue < 85 &&
    nextRed > nextBlue * 1.35 &&
    nextGreen > nextBlue * 1.15
  if (pathLikeGrass) {
    nextBlue = clampByte(Math.max(nextBlue, 92), 90, 166)
  }
  if (nextRed > 160 && nextGreen > 172 && nextBlue < 124) {
    nextBlue = 124
  }
  const understoryPatch =
    smoothNoiseSigned(x / 53, y / 47, 941) > 0.34 &&
    smoothNoiseSigned(x / 17, y / 19, 947) > -0.18
  if (understoryPatch) {
    return [
      clampByte(56 + paletteA * 12 + noiseSigned(cellX, cellY, 953) * 5, 34, 86),
      clampByte(142 + paletteB * 20 + noiseSigned(cellX, cellY, 957) * 7, 112, 190),
      clampByte(58 + paletteC * 12 + noiseSigned(cellX, cellY, 967) * 5, 34, 92),
    ]
  }

  return [nextRed, nextGreen, nextBlue]
}

function stylizePathPixel(x: number, y: number): [number, number, number] {
  if (smoothNoiseSigned(x / 5.5, y / 4.75, 761) > 0.965) {
    return [218, 196, 124]
  }

  const coarse = smoothNoiseSigned(x / 34, y / 31, 401)
  const wash = smoothNoiseSigned(x / 11, y / 13, 457)
  const pebble = smoothNoiseSigned(x / 4.5, y / 4.25, 503)
  const gravel = smoothNoiseSigned(x / 2.25, y / 2.75, 557)
  const grain = noiseSigned(x, y, 509)
  const redGrain = noiseSigned(x, y, 701)
  const greenGrain = noiseSigned(x, y, 709)
  const blueGrain = noiseSigned(x, y, 719)
  const thread = Math.sin(x * 0.079 + y * 0.047 + coarse * 1.6)
  const red = clampByte(
    158 +
      coarse * 46 +
      wash * 36 +
      pebble * 30 +
      gravel * 24 +
      grain * 24 +
      redGrain * 34 +
      thread * 10,
    96,
    246
  )
  const greenBase =
    112 +
    coarse * 35 +
    wash * 30 +
    pebble * 24 +
    gravel * 20 +
    grain * 18 +
    greenGrain * 30 +
    thread * 8
  const green = clampByte(Math.min(greenBase, red * 0.86), 76, 202)
  const blue = clampByte(
    44 + coarse * 24 + wash * 20 + pebble * 24 + gravel * 20 - grain * 8 + blueGrain * 24,
    16,
    84
  )
  return [red, green, blue]
}

function stylizePathShoulderPixel(
  red: number,
  green: number,
  blue: number,
  x: number,
  y: number
): [number, number, number] {
  const dust = smoothNoiseSigned(x / 18, y / 15, 829)
  const grain = noiseSigned(x, y, 839)
  return [
    clampByte(red * 0.35 + 126 + dust * 24 + grain * 10, 92, 184),
    clampByte(green * 0.28 + 104 + dust * 18 + grain * 8, 78, 154),
    clampByte(blue * 0.18 + 42 + dust * 10 - grain * 4, 24, 82),
  ]
}

function stylizeWaterPixel(
  red: number,
  green: number,
  blue: number,
  x: number,
  y: number
): [number, number, number] {
  const ripple = Math.sin(x * 0.055 + y * 0.033 + smoothNoiseSigned(x / 23, y / 17, 853))
  const glint =
    noiseSigned(x, y, 857) > 0.94 &&
    smoothNoiseSigned(x / 19, y / 11, 859) > -0.45
  if (glint) {
    return [122, 214, 232]
  }
  return [
    clampByte(red * 0.9 + ripple * 2, 38, 128),
    clampByte(green * 0.96 + ripple * 5, 92, 190),
    clampByte(blue * 0.96 + ripple * 7, 106, 218),
  ]
}

function stylizeShorelinePixel(
  red: number,
  green: number,
  blue: number,
  x: number,
  y: number
): [number, number, number] {
  const flow = noiseSigned(Math.floor(x / 16), Math.floor(y / 22), 607)
  const ripple = Math.sin(y * 0.035 + flow * 1.4)
  const redBlend = red * 0.55 + 82 + flow * 14
  const greenBlend = green * 0.55 + 98 + ripple * 10
  const blueBlend = blue * 0.5 + 72 + flow * 12
  return [
    clampByte(redBlend, 56, 126),
    clampByte(greenBlend, 78, 152),
    clampByte(blueBlend, 58, 128),
  ]
}

function isNaturalGrassPixel(red: number, green: number, blue: number): boolean {
  const luma = red * 0.299 + green * 0.587 + blue * 0.114
  return green > red * 1.02 && green > blue * 0.96 && luma > 42 && luma < 174
}

function writePixel(
  data: Buffer,
  offset: number,
  color: [number, number, number]
): void {
  data[offset] = color[0]
  data[offset + 1] = color[1]
  data[offset + 2] = color[2]
}

function pointInVisualSlot(x: number, y: number, slot: GameMapVisualUnitSlot): boolean {
  const bounds = slot.bounds
  if (
    x < bounds.x ||
    y < bounds.y ||
    x > bounds.x + bounds.width ||
    y > bounds.y + bounds.height
  ) {
    return false
  }
  const geometry = slot.maskGeometry
  if (geometry.kind === "rect") {
    const rect = geometry.rect
    return (
      x >= rect.x &&
      y >= rect.y &&
      x <= rect.x + rect.width &&
      y <= rect.y + rect.height
    )
  }
  return pointInVisualPolygon(x, y, geometry.points)
}

function pointNearVisualSlot(
  x: number,
  y: number,
  slot: GameMapVisualUnitSlot,
  radius: number
): boolean {
  const samples = [
    [radius, 0],
    [-radius, 0],
    [0, radius],
    [0, -radius],
    [radius * 0.7, radius * 0.7],
    [-radius * 0.7, radius * 0.7],
    [radius * 0.7, -radius * 0.7],
    [-radius * 0.7, -radius * 0.7],
  ] as const
  return samples.some(([dx, dy]) => pointInVisualSlot(x + dx, y + dy, slot))
}



function noiseSigned(x: number, y: number, salt: number): number {
  let value = Math.imul(x + 374761393, 668265263) ^ Math.imul(y + 1442695041, 3266489917) ^ salt
  value = Math.imul(value ^ (value >>> 13), 1274126177)
  return (((value ^ (value >>> 16)) >>> 0) / 4294967295) * 2 - 1
}

function smoothNoiseSigned(x: number, y: number, salt: number): number {
  const left = Math.floor(x)
  const top = Math.floor(y)
  const tx = smoothStep(x - left)
  const ty = smoothStep(y - top)
  const topBlend = lerp(
    noiseSigned(left, top, salt),
    noiseSigned(left + 1, top, salt),
    tx
  )
  const bottomBlend = lerp(
    noiseSigned(left, top + 1, salt),
    noiseSigned(left + 1, top + 1, salt),
    tx
  )
  return lerp(topBlend, bottomBlend, ty)
}

function smoothStep(value: number): number {
  return value * value * (3 - 2 * value)
}

function lerp(left: number, right: number, amount: number): number {
  return left + (right - left) * amount
}

function clampByte(value: number, min = 0, max = 255): number {
  return Math.max(min, Math.min(max, Math.round(value)))
}

function slotToPlacement(slot: GameMapVisualUnitSlot): {
  left: number
  top: number
  width: number
  height: number
} {
  return {
    left: Math.max(0, Math.floor(slot.bounds.x)),
    top: Math.max(0, Math.floor(slot.bounds.y)),
    width: Math.max(1, Math.ceil(slot.bounds.width)),
    height: Math.max(1, Math.ceil(slot.bounds.height)),
  }
}

async function applySlotAlphaMask(
  material: Buffer,
  slot: GameMapVisualUnitSlot,
  placement: ReturnType<typeof slotToPlacement>,
  terrainPatchFeather?: TerrainPatchFeather
): Promise<Buffer> {
  const materialRaw = await sharp(material, { failOn: "error" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  let maskPipeline = sharp(
    Buffer.from(buildSlotAlphaMaskSvg(slot, placement.width, placement.height, placement))
  )
    .greyscale()
  const maskBlur = slotMaskBlurRadius(slot)
  if (maskBlur > 0) {
    maskPipeline = maskPipeline.blur(maskBlur)
  }
  const maskRaw = await maskPipeline
    .raw()
    .toBuffer({ resolveWithObject: true })

  const pixels = Buffer.from(materialRaw.data)
  for (let pixelIndex = 0; pixelIndex < placement.width * placement.height; pixelIndex += 1) {
    const x = pixelIndex % placement.width
    const y = Math.floor(pixelIndex / placement.width)
    const materialOffset = pixelIndex * materialRaw.info.channels
    const maskOffset = pixelIndex * maskRaw.info.channels
    const maskAlpha = maskRaw.data[maskOffset] ?? 0
    const sourceAlpha = materialRaw.data[materialOffset + 3] ?? 255
    const feather = terrainPatchFeather
      ? terrainPatchFeatherFactor(x, y, placement, terrainPatchFeather)
      : 1
    const alpha = isObjectVisualUnit(slot.unitKind)
      ? Math.min(sourceAlpha, maskAlpha)
      : maskAlpha
    pixels[materialOffset + 3] = Math.round(alpha * feather)
  }

  return sharp(pixels, {
    raw: {
      width: placement.width,
      height: placement.height,
      channels: materialRaw.info.channels,
    },
  })
    .png()
    .toBuffer()
}

function slotMaskBlurRadius(slot: GameMapVisualUnitSlot): number {
  if (slot.unitKind === "water_texture") return 5
  if (slot.unitKind === "shoreline_texture") return 4
  if (slot.unitKind === "path_texture") return 2
  if (slot.unitKind === "boundary_texture") return 3
  if (isObjectVisualUnit(slot.unitKind)) return 1
  return 0
}

function runtimeCompositorZIndex(slot: GameMapVisualUnitSlot): number {
  if (
    slot.unitKind === "grass_detail_visual_unit" ||
    slot.unitKind === "flower_visual_unit" ||
    slot.unitKind === "shrub_visual_unit"
  ) {
    return 45 + slot.zIndex / 10000
  }
  if (slot.unitKind === "path_texture") {
    return 60 + slot.zIndex / 10000
  }
  return slot.zIndex
}

function isObjectVisualUnit(unitKind: GameMapVisualUnitSlot["unitKind"]): boolean {
  return (
    unitKind === "tree_visual_unit" ||
    unitKind === "rock_visual_unit" ||
    unitKind === "shrub_visual_unit" ||
    unitKind === "flower_visual_unit" ||
    unitKind === "grass_detail_visual_unit"
  )
}

function buildTerrainPatchFeathers(
  slots: GameMapVisualUnitSlot[]
): Map<string, TerrainPatchFeather> {
  const patchSlots = slots
    .map((slot) => ({ slot, patch: parseTerrainPatchSlotId(slot.slotId) }))
    .filter(
      (
        item
      ): item is {
        slot: GameMapVisualUnitSlot
        patch: { groupId: string; row: number; column: number }
      } => item.patch !== null && item.slot.unitKind === "grass_texture"
    )
  const patchKeys = new Set(
    patchSlots.map((item) => patchKey(item.patch.groupId, item.patch.row, item.patch.column))
  )
  const feathers = new Map<string, TerrainPatchFeather>()

  for (const item of patchSlots) {
    feathers.set(item.slot.slotId, {
      left: patchKeys.has(
        patchKey(item.patch.groupId, item.patch.row, item.patch.column - 1)
      ),
      top: patchKeys.has(
        patchKey(item.patch.groupId, item.patch.row - 1, item.patch.column)
      ),
    })
  }

  return feathers
}

function patchKey(groupId: string, row: number, column: number): string {
  return `${groupId}:${row}:${column}`
}

function terrainPatchFeatherFactor(
  x: number,
  y: number,
  placement: ReturnType<typeof slotToPlacement>,
  feather: TerrainPatchFeather
): number {
  const featherWidth = Math.max(1, Math.min(32, Math.floor(placement.width / 3), Math.floor(placement.height / 3)))
  let factor = 1

  if (feather.left && x < featherWidth) {
    factor = Math.min(factor, 0.55 + (x / featherWidth) * 0.45)
  }
  if (feather.top && y < featherWidth) {
    factor = Math.min(factor, 0.55 + (y / featherWidth) * 0.45)
  }

  return Math.max(0, Math.min(1, factor))
}

function buildSlotAlphaMaskSvg(
  slot: GameMapVisualUnitSlot,
  width: number,
  height: number,
  placement: ReturnType<typeof slotToPlacement>
): string {
  const shape =
    slot.maskGeometry.kind === "polygon"
      ? `<polygon points="${slot.maskGeometry.points
          .map((point) => `${round(point.x - placement.left)},${round(point.y - placement.top)}`)
          .join(" ")}" fill="white" />`
      : `<rect x="${round(slot.maskGeometry.rect.x - placement.left)}" y="${round(
          slot.maskGeometry.rect.y - placement.top
        )}" width="${round(slot.maskGeometry.rect.width)}" height="${round(
          slot.maskGeometry.rect.height
        )}" fill="white" />`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="black" />
  ${shape}
</svg>`
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex")
}

function blocked(
  status: Exclude<GameMapRuntimeCompositorStatus, "runtime_composite_output_written">,
  blockedReasons: string[]
): GameMapRuntimeCompositorResult {
  return {
    status,
    passed: false,
    manifest: null,
    output: null,
    outputPath: null,
    auditPath: null,
    formalVisualJudgePath: null,
    auditItems: [],
    qualityMetrics: undefined,
    blockedReasons,
    tags: ["runtime_compositor_blocked"],
  }
}

function uniqueTags(tags: string[]): string[] {
  return Array.from(new Set(tags))
}
