import assert from "node:assert/strict"
import fs from "node:fs"
import { createHash } from "node:crypto"
import { gzipSync, gunzipSync } from "node:zlib"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { astronomicalDaylightHours } from "../../src/world/environment/astronomical-daylight.mjs"
import { integrateFaceTransport, REGIONAL_WATER_ACQUISITION_PATH } from "../check-earth-geospatial-naturalization-contract.mjs"
import { writeImmutableBytes } from "../lib/geospatial-source-bytes.mjs"

test("regional daylight uses the UTC calendar and FAO-56 geometric day length", () => {
  assert.equal(astronomicalDaylightHours(-20, "2021-09-03").toFixed(1), "11.7")
  assert.equal(astronomicalDaylightHours(-22.9, "2021-05-15").toFixed(1), "10.9")
  assert.equal(astronomicalDaylightHours(0, "2020-02-29"), 12)
  assert.equal(astronomicalDaylightHours(90, "2020-06-21"), 24)
  assert.equal(astronomicalDaylightHours(-90, "2020-06-21"), 0)
  assert.equal(astronomicalDaylightHours(45, "2020-02-29"), astronomicalDaylightHours(45, "2021-03-01"))
  assert.throws(() => astronomicalDaylightHours(14.5, "2021-02-29"), /invalid daylight date/)
  assert.throws(() => astronomicalDaylightHours(91, "2021-01-03"), /invalid daylight latitude/)
})

test("separate inward and outward mass survives a reversal within the step", () => {
  assert.deepEqual(integrateFaceTransport(-2, 4, 3), { inKg: 1, outKg: 4 })
  assert.deepEqual(integrateFaceTransport(2, -4, 3), { inKg: 4, outKg: 1 })
  assert.deepEqual(integrateFaceTransport(0, -4, 3), { inKg: 6, outKg: 0 })
  assert.deepEqual(integrateFaceTransport(0, 0, 3), { inKg: 0, outKg: 0 })
  assert.throws(() => integrateFaceTransport(1, NaN, 3), /invalid face transport interval/)
  assert.throws(() => integrateFaceTransport(1, 2, 0), /invalid face transport interval/)
})

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geo-source-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return path.join(dir, "raw.tif")
}

test("publishing source bytes is idempotent and refuses conflicting data", (t) => {
  const file = fixture(t), raw = Buffer.from([0, 255, 7])
  writeImmutableBytes(file, raw)
  const before = fs.statSync(file, { bigint: true })
  writeImmutableBytes(file, raw)
  assert.equal(fs.statSync(file, { bigint: true }).mtimeNs, before.mtimeNs)
  assert.throws(() => writeImmutableBytes(file, Buffer.from("other")), /immutable source differs/)
  assert.deepEqual(fs.readFileSync(file), raw)
})

for (const identical of [true, false]) {
  test("a concurrent publisher keeps its complete file, equal bytes " + identical, (t) => {
    const file = fixture(t), requested = Buffer.from("request")
    const winner = identical ? requested : Buffer.from("winner")
    const link = fs.linkSync
    t.mock.method(fs, "linkSync", (staged, target) => {
      assert.deepEqual(fs.readFileSync(staged), requested)
      fs.writeFileSync(target, winner, { flag: "wx" })
      return link(staged, target)
    })
    if (identical) writeImmutableBytes(file, requested)
    else assert.throws(() => writeImmutableBytes(file, requested), /immutable source differs/)
    assert.deepEqual(fs.readFileSync(file), winner)
    assert.deepEqual(fs.readdirSync(path.dirname(file)), [path.basename(file)])
  })
}

test("failure to publish and failure to remove staging are both reported", (t) => {
  const file = fixture(t), primary = Error("link failed"), cleanup = Error("unlink failed")
  t.mock.method(fs, "linkSync", () => { throw primary })
  t.mock.method(fs, "unlinkSync", () => { throw cleanup })
  assert.throws(() => writeImmutableBytes(file, Buffer.from("data")), error => {
    assert.deepEqual(error.errors, [primary, cleanup])
    return error.cause === primary
  })
  assert.equal(fs.existsSync(file), false)
})

test("soil source checker binds each measured quantity, layer, unit and raster to its registered original", async t => {
  const pointer = ".runtime/ai-painter/earth-geospatial-soil-hydrology-runs/latest.json"
  if (!fs.existsSync(pointer)) return t.skip("the registered local soil acquisition is not installed")
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "soil-source-check-"))
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync(root)), fs.realpathSync(os.tmpdir()))
    assert(path.basename(root).startsWith("soil-source-check-"))
    fs.rmSync(root, { recursive: true })
  })
  const read = name => JSON.parse(fs.readFileSync(name))
  const latest = read(pointer), manifest = read(latest.runPath)
  const parent = read(manifest.parentMeasurementManifestPath)
  const inputs = new Set([pointer, latest.runPath, manifest.parentMeasurementManifestPath, parent.rasterWindows.elevation.outputPath,
    parent.sourceAcquisitions.find(source => source.sourceId === parent.rasterWindows.elevation.sourceId).cachePath,
    "data/world-samples/earth-geospatial/source-registry/earth-geospatial-source-registry-v1.json",
    "data/world-samples/earth-geospatial/regions/sakaerat-wang-nam-khiao-earth-geospatial-naturalization-v1/region-contract.json"])
  for (const measurement of manifest.soil.measurements) {
    inputs.add(measurement.sourcePath)
    inputs.add(measurement.outputPath)
  }
  for (const key of ["elevation", "filledElevation", "slope", "accumulation", "drainageLikelihood"]) {
    inputs.add(manifest.naturalHydrology[key + "Path"])
  }
  for (const name of inputs) {
    const dest = path.resolve(root, name)
    assert(dest.startsWith(root + path.sep))
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(name, dest, fs.constants.COPYFILE_EXCL)
  }
  const entry = fileURLToPath(new URL("../check-earth-geospatial-soil-hydrology.mjs", import.meta.url))
  function check(edit) {
    const copy = structuredClone(manifest)
    const water = copy.soil.measurements.find(m => m.propertyId === "wv0010")
    edit(copy.soil, water, copy)
    fs.writeFileSync(path.join(root, latest.runPath), JSON.stringify(copy))
    const result = spawnSync(process.execPath, [entry], { cwd: root, encoding: "utf8", timeout: 15000 })
    assert.ifError(result.error)
    return result
  }
  const original = check(() => {})
  assert.equal(original.status, 0, original.stderr)
  assert.deepEqual(JSON.parse(original.stdout).regionalSoilWater, { status: "reference_not_installed" })
  assert.equal(JSON.parse(original.stdout).routing.outletCellTotal, 256 * 192)
  assert.equal(JSON.parse(original.stdout).soilProperties.find(m => m.propertyId === "wv0010").unit, "volumetric_water_percent")
  for (const [edit, reason] of [
    [(soil, water) => Object.assign(water, soil.measurements.find(m => m.propertyId === "clay")), /repeated or unregistered/],
    [(soil, water) => { water.conventionalUnit = "mm" }, /unit or conversion/],
    [(soil, water) => { water.conversionFactor = 100 }, /unit or conversion/],
    [soil => { soil.depthInterval = "0-100cm" }, /depth or quantile/],
    [soil => { soil.quantile = "Q0.95" }, /depth or quantile/],
    [(soil, water) => { const sand = soil.measurements.find(m => m.propertyId === "sand")
      water.sourcePath = sand.sourcePath; water.sourceSha256 = sand.sourceSha256 }, /registered original/],
    [(soil, water) => { water.conventionalStatistics.mean += 1 }, /statistics differ/],
    [(soil, water) => { const clay = soil.measurements.find(m => m.propertyId === "clay")
      water.outputPath = clay.outputPath; water.outputSha256 = clay.outputSha256 }, /normalized soil raster differs/],
  ]) {
    const result = check(edit)
    assert.equal(result.status, 1, result.stdout)
    assert.match(result.stderr, reason)
  }
  // Swap two originals in the same averaging cell. Downsampling alone cannot see the change.
  const raster = parent.rasterWindows.elevation
  const originalParent = fs.readFileSync(manifest.parentMeasurementManifestPath)
  const normalized = fs.readFileSync(raster.outputPath)
  const samples = gunzipSync(normalized)
  let i = 0
  while (i < samples.length / 4 - 1 && (i % 4 === 3 || samples.readUInt32LE(i * 4) === samples.readUInt32LE((i + 1) * 4))) i++
  assert(i < samples.length / 4 - 1)
  const first = samples.readUInt32LE(i * 4)
  samples.writeUInt32LE(samples.readUInt32LE((i + 1) * 4), i * 4)
  samples.writeUInt32LE(first, (i + 1) * 4)
  const swapped = gzipSync(samples)
  raster.outputSha256 = createHash("sha256").update(swapped).digest("hex")
  fs.writeFileSync(path.join(root, raster.outputPath), swapped)
  fs.writeFileSync(path.join(root, manifest.parentMeasurementManifestPath), JSON.stringify(parent))
  const badDem = check(() => {})
  assert.equal(badDem.status, 1)
  assert.match(badDem.stderr, /normalized elevation differs from registered DEM/)
  fs.writeFileSync(path.join(root, raster.outputPath), normalized)
  fs.writeFileSync(path.join(root, manifest.parentMeasurementManifestPath), originalParent)

  for (const [edit, reason] of [
    [m => { m.parentMeasurementRunId = "wrong-parent" }, /measurement identity/],
    [m => { m.parentMeasurementManifestPath = latest.runPath }, /parent manifest path/],
    [m => { m.naturalHydrology.analysisGrid.width *= 2 }, /grid or physical scale/],
    [m => { m.naturalHydrology.analysisGrid.runtimeMetresPerPixelDefined = true }, /grid or physical scale/],
    [m => { m.naturalHydrology.statistics.maximumFlowAccumulation++ }, /statistic differs/],
    [m => { const h = m.naturalHydrology; h.slopePath = h.filledElevationPath; h.slopeSha256 = h.filledElevationSha256 },
      /raster replay differs: slope/],
  ]) {
    const result = check((_soil, _water, copy) => edit(copy))
    assert.equal(result.status, 1, result.stdout)
    assert.match(result.stderr, reason)
  }

  await t.test("window retention uses the actual GeoTIFF footprint and pressure by depth", child => {
    const filename = path.posix.join(path.posix.dirname(REGIONAL_WATER_ACQUISITION_PATH), "soilgrids-window-retention-v1.json")
    if (!fs.existsSync(filename)) return child.skip("regional soil retention sources are not installed")
    const source = read(filename)
    if (!source.bands.some(b => b.receipt && fs.existsSync(b.raw.path))) return child.skip("retention raster acquisition is not installed")
    const localCatalog = path.join(root, filename)
    fs.mkdirSync(path.dirname(localCatalog), { recursive: true })
    fs.copyFileSync(filename, localCatalog, fs.constants.COPYFILE_EXCL)
    const baseOnly = check(() => {})
    assert.equal(baseOnly.status, 0, baseOnly.stderr)
    assert.deepEqual(JSON.parse(baseOnly.stdout).windowSoilRetention, { status: "reference_not_installed" })
    const installed = new Set([filename, source.worldSource.path, ...source.bands.map(band => band.raw.path)])
    for (const file of installed) {
      const dest = path.resolve(root, file)
      assert(dest.startsWith(root + path.sep))
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      if (fs.existsSync(dest)) assert.deepEqual(fs.readFileSync(dest), fs.readFileSync(file))
      else fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL)
    }
    try {
      const original = check(() => {})
      assert.equal(original.status, 0, original.stderr)
      const result = JSON.parse(original.stdout).windowSoilRetention
      assert.equal(result.status, "verified_soil_retention_reference")
      assert.equal(result.nativeCoverageCells, 30)
      assert(Math.abs(result.sourceWindowAreaM2 - 1584049.83889) < 0.01)
      assert.deepEqual(result.layers.map(layer => layer.depthCm), [[0, 5], [5, 15], [15, 30], [30, 60], [60, 100]])
      assert(Math.abs(result.sourceWindow0To100cmDifferenceMm - 125.6201734751) < 1e-8)
      assert.equal(result.instantaneousWorldWaterMm, null)
      assert.equal(result.effectiveRootDepthM, null)
      const band = source.bands.find(b => b.field === "wv1500" && b.depthCm === "30-60")
      const dest = path.join(root, band.raw.path)
      fs.appendFileSync(dest, " ")
      const damaged = check(() => {})
      assert.equal(damaged.status, 1)
      assert.match(damaged.stderr, /evidence hash mismatch/)
      fs.unlinkSync(dest)
      const missing = check(() => {})
      assert.equal(missing.status, 1)
      assert.match(missing.stderr, /evidence missing/)
      fs.copyFileSync(band.raw.path, dest, fs.constants.COPYFILE_EXCL)
      const restored = check(() => {})
      assert.equal(restored.status, 0, restored.stderr)
      assert.deepEqual(JSON.parse(restored.stdout).windowSoilRetention, result)
    } finally {
      fs.unlinkSync(path.join(root, filename))
      fs.unlinkSync(path.join(root, source.worldSource.path))
    }
  })

  await t.test("regional water depths reconcile the nested SMAP layers and preserve source support", async child => {
    if (!fs.existsSync(REGIONAL_WATER_ACQUISITION_PATH)) return child.skip("regional acquisition is not installed")
    const binding = read(REGIONAL_WATER_ACQUISITION_PATH), directory = binding.smap.directory
    if (!fs.existsSync(directory)) return child.skip("regional SMAP acquisition is not installed")
    const dataset = binding.smap.dataset.path, series = read(dataset)
    const a = series.sourceArtifacts
    const refs = [a.temporalMetadata, a.spatialMetadata, ...a.axes.flatMap(pair => [pair.temporal, pair.spatial]),
      ...[a.SFMC, a.RZMC, ...a.EVLAND].flatMap(chunk => [chunk.raw, chunk.request])]
    const paths = new Set([dataset, REGIONAL_WATER_ACQUISITION_PATH, binding.smap.grid.path, binding.worldSource.path,
      ...refs.map(ref => directory + "/" + ref.file)])
    const rainFiles = Object.values(binding.smap.rain).map(ref => ref.path)
    for (const file of rainFiles) if (fs.existsSync(file)) paths.add(file)
    for (const file of paths) {
      const destination = path.resolve(root, file)
      assert(destination.startsWith(root + path.sep))
      fs.mkdirSync(path.dirname(destination), { recursive: true })
      fs.copyFileSync(file, destination, fs.constants.COPYFILE_EXCL)
    }
    const verified = check(() => {})
    assert.equal(verified.status, 0, verified.stderr)
    const report = JSON.parse(verified.stdout).regionalSoilWater
    assert.equal(report.status, "verified_regional_reference")
    assert.deepEqual(report.nativeCell, { latitudeIndex: 1015, longitudeIndex: 3018,
      latitude: 14.520198824377376, longitude: 101.81017110532544 })
    assert.deepEqual(report.days.map(day => day.storageMm.surface0To5cm), [7.5, 8, 7.5, 7.5, 8, 7.5, 6.5, 6.5, 7])
    assert.deepEqual(report.days.map(day => day.storageMm.lower5To100cm), [202.5, 202, 202.5, 202.5, 202, 202.5, 203.5, 193.5, 203])
    if (fs.existsSync(rainFiles[0])) {
      assert.equal(report.regionalPrecipitation.spatialSupportMatchesSoil, false)
      assert.deepEqual(Object.values(report.regionalPrecipitation.dailyMeanRateMmPerDay), Array(9).fill(0))
      assert.equal(report.precipitationOnNativeCellMm, null)
    }
    assert.equal(report.days[0].changeOfDailyMeanMm, null)
    assert.equal(report.daylightDefinition.latitudeDegrees, report.nativeCell.latitude)
    for (const day of report.days) {
      assert.equal(day.astronomicalDaylightHours, astronomicalDaylightHours(report.nativeCell.latitude, day.dateUtc))
    }
    assert.deepEqual(report.days.slice(-2).map(day => day.changeOfDailyMeanMm.total0To100cm), [-10, 10])
    assert.deepEqual(report.days.map(day => day.landEvaporationMmPerDay), [1.73, 1.31, 2.3, 2.27, 2.6, 2.75, 2.98, 2.27, 2.28])
    for (const day of report.days) assert.equal(day.storageMm.surface0To5cm + day.storageMm.lower5To100cm, day.storageMm.total0To100cm)
    for (const key of ["initialInstantStorageMm", "parcelStorageMm", "boundaryInflowMm", "boundaryOutflowMm", "surfaceRunoffMm", "infiltrationMm", "deepDrainageMm"]) {
      assert.equal(report[key], null)
    }
    await child.test("the development preflight preserves compiled inputs and restores archived daily support", () => {
      const preflight = fileURLToPath(new URL("../build-earth-geospatial-naturalization-contract.mjs", import.meta.url))
      const reader = fileURLToPath(new URL("../check-earth-geospatial-naturalization-contract.mjs", import.meta.url))
      const pointer = ".runtime/ai-painter/earth-geospatial-naturalization-preflights/latest.json"
      const climate = read(binding.registry.path).sources.find(source => source.role === "regional_climate_and_monsoon_context")
      for (const file of [pointer, read(pointer).runPath, binding.index.path, climate.rawResponsePath]) {
        const destination = path.join(root, file)
        fs.mkdirSync(path.dirname(destination), { recursive: true })
        fs.copyFileSync(file, destination)
      }
      const env = { ...process.env, AI_PET_WORLD_DATA_ROOT: path.join(root, "private-store") }
      const execute = entry => spawnSync(process.execPath, [entry], { cwd: root, env, encoding: "utf8", timeout: 15000 })
      const era5 = binding.era5
      const hasEra5 = fs.existsSync(era5.directory)
      if (hasEra5) {
        const artifacts = [era5.normalized, era5.budget, ...Object.values(era5.originals).flatMap(pair => [pair.raw, pair.receipt])]
        for (const ref of artifacts) {
          const target = path.join(root, ref.path)
          fs.mkdirSync(path.dirname(target), { recursive: true })
          fs.copyFileSync(ref.path, target, fs.constants.COPYFILE_EXCL)
        }
      }
      const expected = [binding.registry, binding.regionContract]
      const saved = expected.map(ref => fs.readFileSync(path.join(root, ref.path)))
      const earlier = execute(reader)
      assert.equal(earlier.status, 0, earlier.stderr)
      const prepared = execute(preflight)
      assert.equal(prepared.status, 0, prepared.stderr)
      const preparedReport = JSON.parse(prepared.stdout)
      assert.deepEqual(preparedReport.regionalSoilWater, report)
      assert.equal(preparedReport.verifiedSourceCount, read(binding.registry.path).sources.length)
      expected.forEach((ref, i) => assert.deepEqual(fs.readFileSync(path.join(root, ref.path)), saved[i]))

      const latest = read(path.join(root, pointer))
      const archive = path.join(root, latest.runPath)
      const original = fs.readFileSync(archive)
      assert.equal(createHash("sha256").update(original).digest("hex"), latest.reportSha256)
      assert.deepEqual(JSON.parse(original), preparedReport)
      if (hasEra5) {
        const initialization = preparedReport.regionalInitialization
        assert.equal(initialization.status, "verified_regional_initial_state")
        assert.equal(initialization.instantUtc, "2020-01-08T00:00:00Z")
        assert.equal(initialization.columnWaterMm, 34.89349365234375)
        assert.deepEqual(initialization.soilLayers.map(layer => layer.depthMetres), [[0, 0.07], [0.07, 0.28], [0.28, 1], [1, 2.89]])
        assert.equal(initialization.precedingHour.surfaceRunoffNonnegative, false)
        assert.deepEqual(initialization.precedingHour.surfaceDownwardShortwave, {
          accumulatedJPerM2: 10591.5, accumulatedMJPerM2: 0.0105915,
          meanWPerM2: 10591.5 / 3600, intervalSeconds: 3600,
        })
        assert.equal(initialization.parcelWaterBalanceQualified, false)
        assert.equal(initialization.localInitialState, null)
        const exchange = initialization.precedingHour.horizontalWaterExchange
        assert.deepEqual(exchange.intervalUtc, initialization.intervalUtc)
        assert.equal(exchange.scope, "native_reanalysis_cell_faces")
        assert.deepEqual(Object.keys(exchange.faces).sort(), ["E", "N", "S", "W"])
        const north = exchange.faces.N, west = exchange.faces.W
        assert(north.neighborAreaM2 < initialization.nativeCellAreaM2)
        assert.equal(west.neighborAreaM2, initialization.nativeCellAreaM2)
        assert(Math.abs(north.netOutVolumeM3 - 4213679.788728301) < 0.0001)
        assert(north.neighborGainMm > -north.centerGainMm)
        for (const face of Object.values(exchange.faces)) {
          assert(Math.abs(face.centerGainMm * initialization.nativeCellAreaM2 +
            face.neighborGainMm * face.neighborAreaM2) < 0.00001)
        }
        assert(Math.abs(exchange.netInMm - 1.0399127200539313) < 1e-12)
        assert(Math.abs(exchange.byPhase.water_vapour.inMm - 22.608268554024033) < 1e-12)
        assert(Math.abs(exchange.byPhase.water_vapour.outMm - 21.56717094267609) < 1e-12)
        const phaseNet = Object.values(exchange.byPhase).reduce((sum, phase) => sum + (phase.inMm - phase.outMm), 0)
        assert(Math.abs(phaseNet - exchange.netInMm) < 1e-12)
        const component = path.join(root, era5.originals["surface_runoff-t1-block3"].raw.path)
        const exact = fs.readFileSync(component)
        fs.appendFileSync(component, " ")
        const damaged = execute(preflight)
        assert.equal(damaged.status, 1)
        assert.match(damaged.stderr, /evidence hash mismatch/)
        assert.deepEqual(read(path.join(root, pointer)), latest)
        assert.deepEqual(JSON.parse(execute(reader).stdout).regionalInitialization, initialization)
        fs.writeFileSync(component, exact)
      } else {
        assert.equal(preparedReport.regionalInitialization.status, "reference_not_installed")
      }
      const raw = path.join(root, directory, a.EVLAND[0].raw.file)
      fs.renameSync(raw, raw + ".held")
      const incomplete = execute(preflight)
      assert.equal(incomplete.status, 1)
      assert.match(incomplete.stderr, /evidence missing/)
      assert.deepEqual(read(path.join(root, pointer)), latest)
      const restored = execute(reader)
      assert.equal(restored.status, 0, restored.stderr)
      assert.deepEqual(JSON.parse(restored.stdout).regionalSoilWater, report)
      fs.renameSync(raw + ".held", raw)

      fs.appendFileSync(archive, " ")
      const changed = execute(reader)
      assert.equal(changed.status, 1)
      assert.match(changed.stderr, /preflight report hash differs/)
      fs.writeFileSync(archive, original)
      const regionPath = path.join(root, binding.regionContract.path)
      fs.appendFileSync(regionPath, " ")
      const stale = execute(reader)
      assert.equal(stale.status, 1)
      assert.match(stale.stderr, /current region inputs differ/)
      const outside = JSON.parse(saved[1])
      outside.observationArea.bounds.west = report.selectedWindowBounds.east
      fs.writeFileSync(regionPath, JSON.stringify(outside))
      const wrongRegion = execute(preflight)
      assert.equal(wrongRegion.status, 1)
      assert.match(wrongRegion.stderr, /outside the compiled region/)
      assert.deepEqual(read(path.join(root, pointer)), latest)
      fs.writeFileSync(regionPath, saved[1])

      const acquisition = path.join(root, directory)
      fs.renameSync(acquisition, acquisition + ".held")
      try {
        const unavailable = execute(preflight)
        assert.equal(unavailable.status, 0, unavailable.stderr)
        assert.deepEqual(JSON.parse(unavailable.stdout).regionalSoilWater, { status: "reference_not_installed" })
        assert.deepEqual(JSON.parse(execute(reader).stdout).regionalSoilWater, { status: "reference_not_installed" })
        assert.deepEqual(fs.readFileSync(archive), original)
      } finally {
        fs.renameSync(acquisition + ".held", acquisition)
      }
    })

    for (const [file, replacement] of [
      [a.RZMC.raw, a.SFMC.raw], [a.EVLAND[7].raw, a.EVLAND[8].raw],
      [a.axes[0].temporal, a.axes[1].temporal], [a.spatialMetadata, a.temporalMetadata],
    ]) {
      const destination = path.join(root, directory, file.file)
      fs.copyFileSync(path.join(directory, replacement.file), destination)
      const denied = check(() => {})
      assert.equal(denied.status, 1, denied.stdout)
      assert.match(denied.stderr, /evidence hash mismatch/)
      fs.copyFileSync(path.join(directory, file.file), destination)
    }
    fs.unlinkSync(path.join(root, directory, a.EVLAND[0].raw.file))
    const missing = check(() => {})
    assert.equal(missing.status, 1)
    assert.match(missing.stderr, /evidence missing/)
  })
})
