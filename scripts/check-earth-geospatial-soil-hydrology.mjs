import { deepStrictEqual } from "node:assert"
import { deriveNaturalHydrology } from "./build-earth-geospatial-soil-hydrology.mjs"
import { downsampleFiniteAverage } from "./lib/ai-painter-stage4-source-pairing.mjs"
import { validateD8Routing } from "./lib/measurement-derived-hydrology-routing.mjs"
import { decodeRasterBytes, readVerifiedRasterSource } from "./lib/earth-raster-evidence.mjs"
import fs from "node:fs"
import { endianness } from "node:os"
import { readRegionalSoilWaterReference } from "./check-earth-geospatial-naturalization-contract.mjs"
import sharp from "sharp"
import path from "node:path"
import { projectPath } from "./lib/ai-painter-program-event-store.mjs"

const ROOT = process.cwd()
const LATEST_PATH = path.join(
  ROOT,
  ".runtime",
  "ai-painter",
  "earth-geospatial-soil-hydrology-runs",
  "latest.json",
)
const REGION_CONTRACT_PATH = path.join(
  ROOT,
  "data",
  "world-samples",
  "earth-geospatial",
  "regions",
  "sakaerat-wang-nam-khiao-earth-geospatial-naturalization-v1",
  "region-contract.json",
)

const registry = readJson(path.join(ROOT, "data/world-samples/earth-geospatial/source-registry/earth-geospatial-source-registry-v1.json"))
const latest = readJson(LATEST_PATH)
const manifest = readJson(path.join(ROOT, latest.runPath))
const regionContract = readJson(REGION_CONTRACT_PATH)

assert(
  manifest.schemaVersion === "earth-geospatial-soil-hydrology-manifest-v1",
  "soil-hydrology manifest schema mismatch",
)
assert(
  manifest.status ===
    "soil_measurement_and_provisional_natural_hydrology_compiled",
  "soil-hydrology run is incomplete",
)
assert(
  manifest.soil.measurements.length === 4,
  "four soil properties are required",
)
assert(
  manifest.naturalHydrology.status ===
    "provisional_dem_derived_pending_engineered_linear_removal",
  "hydrology must remain provisional",
)
assert(
  manifest.naturalHydrology.finalWorldFactEligible === false,
  "provisional hydrology cannot become a WorldFact",
)
assert(
  manifest.outputBoundary.imageGenerationStarted === false &&
    manifest.outputBoundary.gpuTrainingStarted === false &&
    manifest.outputBoundary.rgbCreated === false &&
    manifest.outputBoundary.derivedWorldFactsCreated === false,
  "output boundary was violated",
)
assert(
  manifest.remainingBlockers.includes(
    "engineered_linear_feature_removal_evidence_missing",
  ),
  "engineered linear-feature blocker is missing",
)
assert(
  !manifest.remainingBlockers.includes("soil_measurement_not_acquired"),
  "soil blocker was not closed",
)
assert(
  !manifest.remainingBlockers.includes(
    "natural_hydrology_derivation_missing",
  ),
  "hydrology derivation blocker was not closed",
)
assert(
  regionContract.blockers.includes(
    "engineered_linear_feature_removal_evidence_missing",
  ) ||
    regionContract.measurementEvidence
      ?.engineeredRemovalEvidenceCompiled === true,
  "region contract lost the road-removal blocker",
)

const sources = registry.sources.filter(source => source.role === "soil_property_context" && source.sourceId === manifest.soil.sourceId)
assert(sources.length === 1, "soil source must match one registered acquisition")
const registered = new Map(sources[0].acquiredProperties.map(item => [item.propertyId, item]))
const units = { clay: "g/100g_percent", sand: "g/100g_percent", phh2o: "pH", wv0010: "volumetric_water_percent" }
assert(sources[0].acquiredProperties.length === 4 && Object.keys(units).every(id => registered.has(id)), "registered soil properties differ")
assert(manifest.soil.depthInterval === "0-5cm" && manifest.soil.quantile === "Q0.5", "soil depth or quantile differs from acquisition")

for (const measurement of manifest.soil.measurements) {
  const id = measurement.propertyId
  const source = registered.get(id)
  assert(source && registered.delete(id), "soil property is missing, repeated or unregistered")
  assert(source.coverageId === id + "_0-5cm_Q0.5" && measurement.coverageId === source.coverageId &&
    measurement.sourcePath === source.sourcePath && measurement.sourceSha256 === source.sourceSha256,
    "soil property differs from its registered original: " + id)
  assert(measurement.conversionFactor === 10 && measurement.conventionalUnit === units[id],
    "soil unit or conversion factor differs: " + id)
  assert(Number.isSafeInteger(measurement.width) && measurement.width > 0 &&
    Number.isSafeInteger(measurement.height) && measurement.height > 0, "invalid soil dimensions")
  assert(measurement.noDataValue === 0, "soil no-data value is not recorded")
  const raw = readVerifiedRasterSource(ROOT, source.sourcePath, source.sourceSha256)
  assert(raw.length === measurement.sourceByteSize, "original soil raster size differs: " + id)
  const compressed = readVerifiedRasterSource(ROOT, measurement.outputPath, measurement.outputSha256)
  const cells = measurement.width * measurement.height
  const bytes = decodeRasterBytes(compressed, cells * 2, "soil raster dimensions differ: " + id)
  const samples = await numericSoilSamples(raw, measurement.width, measurement.height, id)
  assert(bytes.equals(samples), "normalized soil raster differs from the original samples: " + id)
  let count = 0, sum = 0, minimum = Infinity, maximum = -Infinity
  for (let offset = 0; offset < bytes.length; offset += 2) {
    const value = bytes.readInt16LE(offset)
    if (value === measurement.noDataValue) continue
    count++
    sum += value
    minimum = Math.min(minimum, value)
    maximum = Math.max(maximum, value)
  }
  assert(count > 0 && minimum > 0 && count === measurement.validValueCount &&
    cells - count === measurement.noDataCount, "soil cell counts or range differ: " + id)
  for (const [key, value] of Object.entries({ minimum, maximum, mean: sum / count })) {
    assert(measurement.rawUnitStatistics[key] === value &&
      measurement.conventionalStatistics[key] === value / measurement.conversionFactor,
      "soil statistics differ from the decoded raster: " + id)
  }
}
// Follow this measurement's own parent. A newer regional run cannot replace its DEM.
const hydro = manifest.naturalHydrology
const parentId = manifest.parentMeasurementRunId
assert(manifest.runId === latest.runId && manifest.contractId === regionContract.contractId &&
  parentId === latest.parentMeasurementRunId && /^earth-geospatial-naturalization-[\w-]+$/.test(parentId),
  "hydrology measurement identity differs")
const parentDir = ".runtime/ai-painter/earth-geospatial-naturalization-runs/" + parentId
assert(manifest.parentMeasurementManifestPath === parentDir + "/measurement-window-manifest.json",
  "hydrology parent manifest path differs")
const parent = readJson(path.join(ROOT, manifest.parentMeasurementManifestPath))
assert(parent.schemaVersion === "earth-geospatial-measurement-window-manifest-v1" &&
  parent.status === "measurement_window_compiled" && parent.runId === parentId &&
  parent.contractId === manifest.contractId, "hydrology parent measurement differs")
deepStrictEqual(manifest.observationExtent, parent.observationExtent, "hydrology observation extent differs")
const { width: sourceWidth, height: sourceHeight } = parent.canvasNormalization
const { width, height } = hydro.analysisGrid
assert(sourceWidth === 1024 && sourceHeight === 768 && width === 256 && height === 192 &&
  parent.canvasNormalization.runtimeMetresPerPixelDefined === false &&
  hydro.analysisGrid.runtimeMetresPerPixelDefined === false, "hydrology grid or physical scale differs")
const raster = parent.rasterWindows.elevation
assert(regionContract.inputs.some(input => input.role === "terrain_elevation_measurement" && input.sourceId === raster.sourceId) &&
  raster.outputPath === parentDir + "/normalized/elevation-f32-le.bin.gz", "hydrology parent elevation differs")
const sourceBytes = decodeRasterBytes(readVerifiedRasterSource(ROOT, raster.outputPath, raster.outputSha256),
  sourceWidth * sourceHeight * 4, "parent elevation dimensions differ")
const dem = registry.sources.find(item => item.role === "terrain_elevation_measurement" && item.sourceId === raster.sourceId)
const acquisition = parent.sourceAcquisitions.find(item => item.sourceId === raster.sourceId)
assert(dem && acquisition && acquisition.cachePath === dem.cachePath && acquisition.sha256 === dem.cacheSha256 &&
  acquisition.byteSize === dem.cacheByteSize, "parent DEM acquisition differs from registered source")
const native = readVerifiedRasterSource(ROOT, dem.cachePath, dem.cacheSha256)
assert(native.length === dem.cacheByteSize, "parent DEM byte length differs")
const image = sharp(native)
const metadata = await image.metadata()
deepStrictEqual(raster.sourceMetadata, { width: metadata.width, height: metadata.height, format: metadata.format,
  depth: metadata.depth, channels: metadata.channels }, "registered DEM layout differs")
const { data, info } = await image.extract(raster.sourcePixelWindow).resize(sourceWidth, sourceHeight, {
  kernel: sharp.kernel.cubic, fit: "fill",
}).raw({ depth: "float" }).toBuffer({ resolveWithObject: true })
if (endianness() === "BE") data.swap32()
const source = new Float32Array(sourceWidth * sourceHeight)
for (let i = 0; i < source.length; i++) {
  const offset = i * 4
  assert(data.readUInt32LE(offset * info.channels) === sourceBytes.readUInt32LE(offset),
    "normalized elevation differs from registered DEM")
  source[i] = sourceBytes.readFloatLE(offset)
}
const elevation = downsampleFiniteAverage(source, sourceWidth, sourceHeight, width, height)
const derived = deriveNaturalHydrology(elevation, width, height, { includeRouting: true })

for (const [key, array] of Object.entries({ elevation, filledElevation: derived.filledElevation,
  slope: derived.slope, accumulation: derived.accumulation, drainageLikelihood: derived.drainageLikelihood })) {
  const recorded = decodeRasterBytes(readVerifiedRasterSource(ROOT, hydro[key + "Path"], hydro[key + "Sha256"]),
    array.byteLength, "hydrology raster dimensions differ: " + key)
  if (endianness() === "BE" && array.BYTES_PER_ELEMENT === 4) recorded.swap32()
  assert(recorded.equals(Buffer.from(array.buffer, array.byteOffset, array.byteLength)), "hydrology raster replay differs: " + key)
}
for (const [key, value] of Object.entries(derived.statistics)) {
  assert(hydro.statistics[key] === value, "hydrology statistic differs: " + key)
}
const routing = validateD8Routing({ width, height, ...derived })
assert(
  manifest.naturalHydrology.statistics.maximumFlowAccumulation > 1,
  "flow accumulation did not form a drainage network",
)
assert(
  manifest.naturalHydrology.statistics.drainagePixelCount > 0,
  "drainage likelihood is empty",
)

console.log(
  JSON.stringify(
    {
      status: "earth_geospatial_soil_hydrology_passed",
      runId: manifest.runId,
      manifestPath: projectPath(path.join(ROOT, latest.runPath)),
      soilProperties: manifest.soil.measurements.map((item) => ({
        propertyId: item.propertyId,
        coverageId: item.coverageId,
        depthInterval: manifest.soil.depthInterval,
        unit: item.conventionalUnit,
        dimensions: `${item.width}x${item.height}`,
        conventionalStatistics: item.conventionalStatistics,
      })),
      hydrology: manifest.naturalHydrology.statistics,
      routing,
      regionalSoilWater: readRegionalSoilWaterReference(ROOT),
      windowSoilRetention: await readWindowRetention(),
      remainingBlockers: manifest.remainingBlockers,
      imageGenerationStarted: false,
      gpuTrainingStarted: false,
    },
    null,
    2,
  ),
)

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"))
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function numericSoilSamples(source, width, height, label) {
  const raster = sharp(source, { limitInputPixels: width * height })
  const info = await raster.metadata()
  assert(info.format === "tiff" && (info.pages ?? 1) === 1 && info.channels === 1 &&
    info.depth === "short" && info.space === "grey16" && info.width === width && info.height === height,
    "original soil raster layout differs: " + label)
  const samples = await raster.toColourspace("grey16").raw({ depth: "short" }).toBuffer()
  if (endianness() === "BE") samples.swap16()
  return samples
}

// The supported SoilGrids coverage uses classic GeoTIFF double transform tags and
// a short GeoKey directory. Read these from every source before integrating cells.
function verifySoilGrid(raw, grid) {
  const endian = raw.toString("ascii", 0, 2)
  assert(endian === "II" || endian === "MM", "invalid GeoTIFF byte order")
  const u16 = endian === "II" ? raw.readUInt16LE.bind(raw) : raw.readUInt16BE.bind(raw)
  const u32 = endian === "II" ? raw.readUInt32LE.bind(raw) : raw.readUInt32BE.bind(raw)
  const f64 = endian === "II" ? raw.readDoubleLE.bind(raw) : raw.readDoubleBE.bind(raw)
  assert(u16(2) === 42, "unsupported soil GeoTIFF format")
  const directory = u32(4), tags = new Map()
  for (let i = 0; i < u16(directory); i++) {
    const pos = directory + 2 + i * 12, tag = u16(pos)
    if (![33550, 33922, 34735].includes(tag)) continue
    const shorts = tag === 34735, count = u32(pos + 4), offset = u32(pos + 8), size = shorts ? 2 : 8
    assert(!tags.has(tag) && u16(pos + 2) === (shorts ? 3 : 12) && count > 2 && count <= 256 &&
      offset + count * size <= raw.length, "invalid soil GeoTIFF tag")
    tags.set(tag, Array.from({ length: count }, (_, n) => shorts ? u16(offset + n * size) : f64(offset + n * size)))
  }
  deepStrictEqual(tags.get(33550), grid.scale)
  deepStrictEqual(tags.get(33922), grid.tiepoint)
  const keys = tags.get(34735)
  assert(keys && keys.length === 4 + keys[3] * 4, "invalid soil GeoKey directory")
  const inline = new Map()
  for (let k = 4; k < keys.length; k += 4) if (keys[k + 1] === 0 && keys[k + 2] === 1) inline.set(keys[k], keys[k + 3])
  assert(inline.get(1024) === 2 && inline.get(1025) === 1 && inline.get(2048) === 4326 &&
    inline.get(2054) === 9102, "soil source must have geographic WGS84 area cells in degrees")
}

function soilWindowCells(grid, bounds) {
  const [nx, ny] = grid.dims, [dx, dy] = grid.scale, [i, j, , west, north] = grid.tiepoint
  assert(dx > 0 && dy > 0 && i === 0 && j === 0 && bounds.west >= west && bounds.north <= north &&
    bounds.east <= west + nx * dx && bounds.south >= north - ny * dy, "window outside the soil source grid")
  const rad = Math.PI / 180, f = 1 / 298.257223563, e2 = f * (2 - f), eccentricity = Math.sqrt(e2)
  function latitudeArea(lat) {
    const u = Math.sin(lat * rad)
    return 6378137 ** 2 * (1 - e2) / 2 * (u / (1 - e2 * u * u) + Math.atanh(eccentricity * u) / eccentricity)
  }
  const cells = []
  for (let y = 0; y < ny; y++) {
    const top = Math.min(bounds.north, north - y * dy), bottom = Math.max(bounds.south, north - (y + 1) * dy)
    if (top <= bottom) continue
    for (let x = 0; x < nx; x++) {
      const left = Math.max(bounds.west, west + x * dx), right = Math.min(bounds.east, west + (x + 1) * dx)
      if (right > left) cells.push({ index: y * nx + x, area: (right - left) * rad * (latitudeArea(top) - latitudeArea(bottom)) })
    }
  }
  const area = (bounds.east - bounds.west) * rad * (latitudeArea(bounds.north) - latitudeArea(bounds.south))
  assert(area > 0 && Math.abs(cells.reduce((sum, c) => sum + c.area, 0) / area - 1) <= 1e-9, "incomplete soil window coverage")
  return { area, cells }
}

async function readWindowRetention() {
  const sourcePath = path.join(path.dirname(REGION_CONTRACT_PATH), "sources", "soilgrids-window-retention-v1.json")
  if (!fs.existsSync(sourcePath)) return { status: "reference_not_installed" }
  const source = JSON.parse(readVerifiedRasterSource(ROOT, path.relative(ROOT, sourcePath),
    "bccc8d8b1a3ea5e02733c5d78d657721c803bac3e8df35f46074a4218fc4824b"))
  // The source catalogue ships with the project. The pressure rasters are an optional acquisition.
  const acquired = source.bands.filter(band => band.receipt)
  if (!acquired.some(band => fs.existsSync(path.resolve(ROOT, path.dirname(band.raw.path))))) {
    return { status: "reference_not_installed" }
  }
  const world = JSON.parse(readVerifiedRasterSource(ROOT, source.worldSource.path, source.worldSource.sha256))
  assert(source.sourceId === manifest.soil.sourceId && source.contractId === regionContract.contractId &&
    source.sourceWindowId === world.measurement.candidateId && source.quantile === "Q0.5", "soil retention source identity differs")
  deepStrictEqual(source.window, world.measurement.bounds)
  const { area, cells } = soilWindowCells(source.grid, source.window), layers = []
  for (const depth of ["0-5", "5-15", "15-30", "30-60", "60-100"]) {
    const [top, bottom] = depth.split("-").map(Number), storageMm = {}
    let previous
    for (const field of ["wv0010", "wv0033", "wv1500"]) {
      const group = source.bands.filter(b => b.field === field && b.depthCm === depth)
      assert(group.length === 1 && group[0].coverageId === field + "_" + depth + "cm_Q0.5", "soil retention band missing or repeated")
      const band = group[0], original = readVerifiedRasterSource(ROOT, band.raw.path, band.raw.sha256)
      verifySoilGrid(original, source.grid)
      const samples = await numericSoilSamples(original, ...source.grid.dims, band.coverageId)
      const values = cells.map(c => samples.readInt16LE(c.index * 2))
      assert(values.every((v, k) => v > 0 && v <= 1000 && (!previous || previous[k] >= v)), "missing or unordered soil retention values")
      const rawMean = cells.reduce((sum, c, k) => sum + values[k] * c.area, 0) / area
      storageMm[source.propertiesKPa[field]] = rawMean / 1000 * (bottom - top) * 10
      previous = values
    }
    layers.push({ depthCm: [top, bottom], storageAtSuctionMm: storageMm, retentionDifference33To1500Mm: storageMm[33] - storageMm[1500] })
  }
  return { status: "verified_soil_retention_reference", selectedWindow: source.sourceWindowId, nativeCoverageCells: cells.length,
    sourceWindowAreaM2: area, quantile: source.quantile, layers, sourceWindow0To100cmDifferenceMm: layers.reduce((s, l) => s + l.retentionDifference33To1500Mm, 0),
    source: projectPath(sourcePath), attribution: source.attribution, instantaneousWorldWaterMm: null, effectiveRootDepthM: null }
}
