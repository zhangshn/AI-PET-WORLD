import { deepStrictEqual } from "node:assert"
import { astronomicalDaylightHours } from "../src/world/environment/astronomical-daylight.mjs"
export { astronomicalDaylightHours }
import { pathToFileURL } from "node:url"
import { zstdDecompressSync } from "node:zlib"
import { readVerifiedRasterSource } from "./lib/earth-raster-evidence.mjs"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const ROOT = process.cwd()
const DATA_ROOT = path.join(ROOT, "data", "world-samples", "earth-geospatial")
const SOURCE_REGISTRY_PATH = path.join(DATA_ROOT, "source-registry", "earth-geospatial-source-registry-v1.json")
const REGION_CONTRACT_PATH = path.join(
  DATA_ROOT,
  "regions",
  "sakaerat-wang-nam-khiao-earth-geospatial-naturalization-v1",
  "region-contract.json",
)
const NASA_POWER_RAW_PATH = path.join(path.dirname(REGION_CONTRACT_PATH), "sources", "nasa-power-climatology.json")
const LATEST_PATH = path.join(ROOT, ".runtime", "ai-painter", "earth-geospatial-naturalization-preflights", "latest.json")

export function readRegionPreparationInputs() {
  const registryBytes = fs.readFileSync(SOURCE_REGISTRY_PATH), contractBytes = fs.readFileSync(REGION_CONTRACT_PATH)
  const sourceRegistry = JSON.parse(registryBytes), regionContract = JSON.parse(contractBytes)
  const rawClimateBytes = fs.readFileSync(NASA_POWER_RAW_PATH)

  assert(sourceRegistry.sourceRegistryId === "earth-geospatial-source-registry-v1", "source registry identity mismatch")
  const compiled = regionContract.observationArea.status === "compiled"
  const sources = new Map(sourceRegistry.sources.map(source => [source.sourceId, source]))
  assert(sources.size === sourceRegistry.sources.length, "duplicate source registry identity")
  assert(new Set(regionContract.inputs.map(input => input.sourceId)).size === regionContract.inputs.length, "duplicate region input identity")
  const requiredRoles = ["terrain_elevation_measurement", "land_cover_and_human_footprint_screening",
    "regional_climate_and_monsoon_context", "soil_property_context"]
  assert(requiredRoles.every(role => regionContract.inputs.some(input => input.role === role)) &&
    (compiled || sources.size === 4), "four base regional source classes are required")
  for (const input of regionContract.inputs) {
    const source = sources.get(input.sourceId)
    assert(source && source.role === input.role && source.acquisitionStatus === input.acquisitionStatus, "region input registration differs")
  }
  assert(sourceRegistry.sources.every((source) => source.visualTrainingTargetEligible === false), "external measurement cannot be RGB target")
  assert(sourceRegistry.policy.measurementsMayDeriveWorldFacts === true, "measurement derivation policy missing")
  assert(sourceRegistry.policy.externalRgbMayBecomeTrainingTarget === false, "external RGB boundary missing")
  assert(regionContract.contractId === "sakaerat-wang-nam-khiao-earth-geospatial-naturalization-v1", "region contract identity mismatch")
  assert(regionContract.outputBoundary.imageGenerationAuthorized === false, "image generation must remain blocked")
  assert(regionContract.outputBoundary.gpuTrainingAuthorized === false, "GPU training must remain blocked")
  const factsCompiled = regionContract.measurementEvidence?.naturalizedWorldFactsCompiled === true
  assert(regionContract.outputBoundary.derivedNaturalFactRequiresAudit === !factsCompiled &&
    (regionContract.outputBoundary.naturalizedWorldFactsCompiled === true) === factsCompiled, "derived fact audit stage differs")
  assert(regionContract.humanRemovalRules.remove.includes("buildings"), "building removal rule missing")
  assert(regionContract.humanRemovalRules.remove.includes("engineered_roads"), "engineered road removal rule missing")
  assert(regionContract.humanRemovalRules.remove.includes("cropland_geometry"), "cropland removal rule missing")
  if (regionContract.observationArea.status === "compiled") {
    assert(
      !regionContract.blockers.includes("geotiff_window_reader_not_implemented"),
      "completed GeoTIFF reader must not remain blocked",
    )
    assert(
      regionContract.blockers.includes("engineered_linear_feature_removal_evidence_missing") ===
        (regionContract.measurementEvidence?.engineeredRemovalEvidenceCompiled !== true),
      "engineered linear-feature blocker missing",
    )
    assert(
      regionContract.blockers.includes("derived_world_facts_missing") === !factsCompiled,
      "derived WorldFacts blocker missing",
    )
  } else {
    assert(
      regionContract.blockers.includes("geotiff_window_reader_not_implemented"),
      "GeoTIFF reader blocker must remain explicit during preflight",
    )
  }

  const climateSource = sourceRegistry.sources.find((source) => source.sourceId === "nasa-power-climatology-sakaerat-point-v1")
  assert(climateSource, "NASA POWER source missing")
  assert(climateSource.rawResponseSha256 === sha256(rawClimateBytes), "NASA POWER raw response hash mismatch")
  const climate = JSON.parse(rawClimateBytes.toString("utf8"))
  assert(climate.geometry?.coordinates?.length >= 2, "NASA POWER coordinate missing")
  assert(climate.properties?.parameter?.PRECTOTCORR, "NASA POWER precipitation data missing")
  assert(climate.properties?.parameter?.T2M, "NASA POWER temperature data missing")
  const acquiredSourceCount = sourceRegistry.sources.filter((source) =>
    source.acquisitionStatus.includes("acquired") && !source.acquisitionStatus.includes("not_acquired"),
  ).length
  if (regionContract.observationArea.status === "compiled") {
    assert(
      regionContract.inputs.every((input) =>
        input.acquisitionStatus.includes("acquired") && !input.acquisitionStatus.includes("not_acquired"),
      ),
      "region input acquisition statuses are stale",
    )
  }
  return { sourceRegistry, regionContract, acquiredSourceCount, sourceRegistrySha256: sha256(registryBytes),
    regionContractSha256: sha256(contractBytes) }
}

function checkPreflight() {
  const { sourceRegistry, regionContract, acquiredSourceCount, sourceRegistrySha256, regionContractSha256 } = readRegionPreparationInputs()
  const pointer = readJson(LATEST_PATH)
  assert(typeof pointer.runId === "string" && /^earth-geospatial-naturalization-preflight-[\w-]+$/.test(pointer.runId) &&
    pointer.runPath === ".runtime/ai-painter/earth-geospatial-naturalization-preflights/" + pointer.runId + "/preflight-report.json",
    "unexpected preflight report path")
  const bytes = fs.readFileSync(path.join(ROOT, pointer.runPath)), report = JSON.parse(bytes)
  assert(report.runId === pointer.runId && report.status === "source_preflight_passed" && pointer.status === report.status &&
    report.contractId === regionContract.contractId && report.sourceRegistryId === sourceRegistry.sourceRegistryId &&
    pointer.schemaVersion === report.schemaVersion + "-latest-pointer", "preflight identity differs")
  if (["earth-geospatial-naturalization-preflight-report-v2", "earth-geospatial-naturalization-preflight-report-v3"].includes(report.schemaVersion)) {
    if (report.schemaVersion.endsWith("-v3")) {
      assert(["verified_regional_initial_state", "reference_not_installed", "region_window_not_compiled"].includes(report.regionalInitialization?.status),
        "regional initialization status missing")
    }
    assert(pointer.reportSha256 === sha256(bytes), "development preflight report hash differs")
    assert(report.sourceRegistrySha256 === sourceRegistrySha256 && report.regionContractSha256 === regionContractSha256,
      "current region inputs differ from prepared inputs")
    assert(["verified_regional_reference", "reference_not_installed", "region_window_not_compiled"].includes(report.regionalSoilWater?.status),
      "regional soil reference status missing")
  } else {
    assert(report.schemaVersion === "earth-geospatial-naturalization-preflight-report-v1" && !("regionalSoilWater" in report), "unknown historical preflight report")
  }
  console.log(JSON.stringify({ status: "earth_geospatial_naturalization_contract_passed", sourceRegistryId: sourceRegistry.sourceRegistryId,
    contractId: regionContract.contractId, verifiedSourceCount: sourceRegistry.sources.length, acquiredRawSourceCount: acquiredSourceCount,
    imageGenerationStarted: false, gpuTrainingStarted: false, derivedWorldFactsCreated: false, blockers: regionContract.blockers,
    runId: report.runId, regionalInitialization: report.regionalInitialization ?? { status: "not_recorded_in_historical_preflight" },
    regionalSoilWater: report.regionalSoilWater ?? { status: "not_recorded_in_historical_preflight" } }, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) checkPreflight()

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"))
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex")
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

export const REGIONAL_WATER_ACQUISITION_PATH =
  "data/world-samples/earth-geospatial/regions/sakaerat-wang-nam-khiao-earth-geospatial-naturalization-v1/sources/regional-water-acquisition-v1.json"

function readRegionalAcquisition(root) {
  if (!fs.existsSync(path.join(root, REGIONAL_WATER_ACQUISITION_PATH))) return null
  return JSON.parse(readVerifiedRasterSource(root, REGIONAL_WATER_ACQUISITION_PATH,
    "95a5b6d3438e13f629979a38097421471d2a47a34ae8d2a422dadc0ee791ec7a"))
}

function readAcquiredFile(root, ref) {
  const bytes = readVerifiedRasterSource(root, ref.path, ref.sha256)
  assert(bytes.length === ref.bytes, "regional source length differs")
  return bytes
}

export function readRegionalSoilWaterReference(root, regionContract) {
  const binding = readRegionalAcquisition(root)
  if (!binding || !fs.existsSync(path.join(root, binding.smap.directory))) return { status: "reference_not_installed" }
  const { directory, dataset } = binding.smap
  const bytes = (file, hash) => readVerifiedRasterSource(root, directory + "/" + file, hash)
  const datasetSha256 = dataset.sha256
  const series = JSON.parse(readAcquiredFile(root, dataset))
  const grid = JSON.parse(readAcquiredFile(root, binding.smap.grid))
  const selection = JSON.parse(readAcquiredFile(root, binding.worldSource))
  const sources = series.sourceArtifacts
  function original(ref) {
    const data = bytes(ref.file, ref.sha256)
    assert(data.length === ref.bytes, "SMAP acquisition length differs")
    return data
  }
  const temporal = JSON.parse(original(sources.temporalMetadata)).metadata
  const spatial = JSON.parse(original(sources.spatialMetadata)).metadata
  const { latitudeIndex, longitudeIndex, latitude, longitude } = series.grid
  deepStrictEqual([latitudeIndex, longitudeIndex], [grid.indices.latitude, grid.indices.longitude])
  deepStrictEqual([latitude, longitude], grid.nativeCellLatLon)
  deepStrictEqual(selection.measurement.bounds, grid.windowBounds)
  assert(selection.measurement.candidateId === series.grid.selectedWindow &&
    grid.queryWindow === selection.measurement.candidateId, "SMAP window differs from the selected region")
  const [[west, east], [south, north]] = grid.nativeMidpointSelectionBoundsLonLat
  const window = selection.measurement.bounds
  assert(window.west >= west && window.east <= east && window.south >= south && window.north <= north,
    "selected window spans multiple native cells")
  if (regionContract) {
    const indexRef = binding.index
    const index = JSON.parse(readVerifiedRasterSource(root, indexRef.path, indexRef.sha256))
    const candidates = index.candidates.filter(candidate => candidate.candidateId === grid.queryWindow)
    assert(index.contractId === regionContract.contractId && candidates.length === 1, "SMAP candidate region differs")
    deepStrictEqual(candidates[0].measurementBounds, window, "SMAP candidate bounds differ")
    const extent = regionContract.observationArea.bounds
    assert(window.west >= extent.west && window.east <= extent.east && window.south >= extent.south && window.north <= extent.north,
      "soil reference window lies outside the compiled region")
  }
  for (const { temporal: t, spatial: s } of sources.axes) {
    assert(original(t).equals(original(s)), "SMAP acquisition axes differ")
  }
  for (const [metadata, layout] of [[temporal, "temporal"], [spatial, "spatial"]]) {
    const product = metadata[".zattrs"]
    assert(product.id === "power_smap_daily_" + layout + "_utc.zarr" &&
      product.time_standard === "Universal Time Coordinated (UTC)" && product.time_coverage_resolution === "P1D",
      "SMAP UTC daily product differs")
  }
  const epoch = Date.parse("2015-03-31T00:00:00Z")
  assert(temporal["time/.zattrs"].units === "days since 2015-03-31 00:00:00", "SMAP time origin differs")

  function openChunk(field, metadata, layout, item) {
    const raw = original(item.raw), receipt = JSON.parse(original(item.request))
    const url = "https://nasa-power-smap.s3.us-west-2.amazonaws.com/smap/" + layout + "/" +
      metadata[".zattrs"].id + "/" + field + "/" + item.key
    assert(receipt.status === 200 && receipt.url === url && receipt.resolvedUrl === url && receipt.sha256 === item.raw.sha256,
      "SMAP data block does not match the source receipt")
    const descriptor = metadata[field + "/.zarray"], attrs = metadata[field + "/.zattrs"]
    const definition = { SFMC: "Top layer soil moisture (0-5 cm).", RZMC: "Root zone soil moisture (0-100 cm).",
      EVLAND: "The evaporation over land at the surface of the earth." }[field]
    assert(attrs.definition === definition && attrs.cell_methods === "time: mean" &&
      attrs.units === (field === "EVLAND" ? "mm/day" : "m3 m-3"), "SMAP depth, aggregation or unit differs")
    deepStrictEqual(attrs._ARRAY_DIMENSIONS, ["time", "lat", "lon"])
    deepStrictEqual(descriptor.filters, [{ id: "fixedscaleoffset", scale: 100, offset: 1000, dtype: "<f4", astype: "<f4" }])
    const [nt, ny, nx] = descriptor.chunks
    assert(descriptor.dtype === "<f4" && descriptor.order === "C" && descriptor.compressor.cname === "zstd" &&
      raw[0] === 2 && raw[2] === 0x91 && raw[3] === 4 && raw.readUInt32LE(4) === nt * ny * nx * 4 &&
      raw.readUInt32LE(12) === raw.length, "unexpected SMAP Blosc block layout")
    return timeIndex => {
      const key = [Math.floor(timeIndex / nt), Math.floor(latitudeIndex / ny), Math.floor(longitudeIndex / nx)].join(".")
      assert(key === item.key, "SMAP date or native cell lies outside acquired block")
      const index = ((timeIndex % nt) * ny + latitudeIndex % ny) * nx + longitudeIndex % nx
      const value = readShuffledSmapFloat(raw, index)
      assert(Number.isFinite(value) && value >= attrs.valid_min && value <= attrs.valid_max, "missing or out-of-domain SMAP value")
      return value
    }
  }
  const surface = openChunk("SFMC", temporal, "temporal", sources.SFMC)
  const profile = openChunk("RZMC", temporal, "temporal", sources.RZMC)
  const surfaceDepth = series.fields.SFMC.layerMetres, rootDepth = series.fields.RZMC.layerMetres
  deepStrictEqual(surfaceDepth, [0, 0.05])
  deepStrictEqual(rootDepth, [0, 1])
  const thicknessMm = ([top, bottom]) => (bottom - top) * 1000
  let prior = null
  const days = series.rows.map((row, i) => {
    const day = Date.parse(row.dateUtc + "T00:00:00Z")
    assert(day === Date.UTC(2020, 0, 1 + i) && (day - epoch) / 86400000 === row.timeIndex, "SMAP date/index differs")
    const evapBlock = sources.EVLAND[i]
    assert(evapBlock.dateUtc === row.dateUtc, "SMAP evaporation day differs")
    const sf = surface(row.timeIndex), rz = profile(row.timeIndex)
    const evaporation = openChunk("EVLAND", spatial, "spatial", evapBlock)(row.timeIndex)
    deepStrictEqual([sf, rz, evaporation], [row.SFMC, row.RZMC, row.EVLAND], "SMAP extracted values differ from original blocks")
    // Native moisture is quantized to 0.01 m³/m³. Use that integer scale for exact mm depths.
    const surfaceMm = Math.round(sf * 100) * thicknessMm(surfaceDepth) / 100
    const profileMm = Math.round(rz * 100) * thicknessMm(rootDepth) / 100
    const lowerMm = profileMm - surfaceMm
    assert(lowerMm >= 0 && lowerMm <= thicknessMm(rootDepth) - thicknessMm(surfaceDepth), "nonphysical water depth in the 5-100 cm remainder")
    const storageMm = { surface0To5cm: surfaceMm, lower5To100cm: lowerMm, total0To100cm: profileMm }
    const changeOfDailyMeanMm = prior && {
      surface0To5cm: surfaceMm - prior.surface0To5cm, lower5To100cm: lowerMm - prior.lower5To100cm,
      total0To100cm: profileMm - prior.total0To100cm,
    }
    prior = storageMm
    return { dateUtc: row.dateUtc, astronomicalDaylightHours: astronomicalDaylightHours(latitude, row.dateUtc),
      volumeFractionM3PerM3: { SFMC: sf, RZMC: rz }, storageMm,
      changeOfDailyMeanMm, landEvaporationMmPerDay: evaporation }
  })
  return { status: "verified_regional_reference", scope: "retrospective_source_grid_only", worldStateWritten: false, datasetSha256,
    source: series.source, sourceDirectory: directory, selectedWindowBounds: window,
    daylightDefinition: { method: "FAO-56 equations 24, 25, 34", latitudeDegrees: latitude,
      dateField: "dateUtc", unit: "h/day", scope: "geometric_day_length_at_native_cell" },
    coordinateReference: selection.identity.coordinateReference, windowIndex: binding.index,
    sourceBinding: { path: binding.smap.grid.path, sha256: binding.smap.grid.sha256 },
    nativeMidpointSelectionBoundsLonLat: grid.nativeMidpointSelectionBoundsLonLat,
    storageQuantizationMm: { surface0To5cm: 0.5, total0To100cm: 10 }, moistureQuantizationM3PerM3: 0.01,
    timeBoundsUtc: { startInclusive: "2020-01-01T00:00:00Z", endExclusive: "2020-01-10T00:00:00Z", aggregation: "P1D_mean" },
    regionalPrecipitation: readRegionalPrecipitation(root, binding.smap.rain, grid, days),
    precipitationOnNativeCellMm: null, atmosphericMoistureTransportMm: null,
    missingSupport: { instant: "daily_mean_only", parcel: "no_source_cell_to_parcel_mapping",
      boundaryFlux: "no_matching_area_and_interval", verticalFlux: "no_measured_infiltration_or_deep_drainage",
      precipitation: "no_matching_daily_native_cell_precipitation_in_acquisition", atmosphericTransport: "not_in_soil_acquisition" },
    selectedWindow: grid.queryWindow, nativeCell: { latitudeIndex, longitudeIndex, latitude, longitude },
    approximateNativeSelectionAreaKm2: grid.midpointBoxAreaKm2Approx, approximateWindowAreaKm2: grid.sourceWindowAreaKm2Approx,
    timeSupport: "UTC daily mean; storage differences compare consecutive daily means",
    rootDepthSupport: "fixed SMAP 0-1 m profile; effective vegetation root depth unavailable",
    initialInstantStorageMm: null, parcelStorageMm: null, boundaryInflowMm: null, boundaryOutflowMm: null,
    surfaceRunoffMm: null, infiltrationMm: null, deepDrainageMm: null,
    days }
}

// Use one signed exchange for both cells. The common volume is expressed as
// liquid-water equivalent, even when the transported constituent is vapour.
// Signed rates are positive outward. Integrate the two sides of a zero crossing separately.
export function integrateFaceTransport(startKgS, endKgS, seconds) {
  assert([startKgS, endKgS, seconds].every(Number.isFinite) && seconds > 0, "invalid face transport interval")
  if (startKgS === 0 || endKgS === 0 || Math.sign(startKgS) === Math.sign(endKgS)) {
    const mass = (startKgS + endKgS) * seconds / 2
    return { inKg: Math.max(0, -mass), outKg: Math.max(0, mass) }
  }
  const crossing = seconds * (Math.abs(startKgS) / (Math.abs(startKgS) + Math.abs(endKgS)))
  const first = startKgS * crossing / 2
  const second = endKgS * (seconds - crossing) / 2
  return { inKg: -Math.min(first, second), outKg: Math.max(first, second) }
}

function readHorizontalWaterExchange(points, budget) {
  const [west, south, east, north] = budget.initialInstant.cell.bounds
  const rad = Math.PI / 180, radius = budget.sphereRadiusM
  const xSpan = (east - west) * rad, ySpan = (north - south) * rad
  const faceArea = (low, high) => radius ** 2 * xSpan * (Math.sin(high * rad) - Math.sin(low * rad))
  const close = (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(a), Math.abs(b))
  const centerArea = budget.referenceAreaM2
  assert(close(faceArea(south, north), centerArea), "native cell area differs")
  const seconds = (Date.parse(points.timesUtc[1]) - Date.parse(points.timesUtc[0])) / 1000
  const faces = {}
  const phases = ["water_vapour", "cloud_liquid_water", "cloud_frozen_water"]
  const byPhase = Object.fromEntries(phases.map(name => [name, { inMm: 0, outMm: 0 }]))
  for (const side of ["N", "S", "E", "W"]) {
    const latitudeFace = side === "N" || side === "S"
    const direction = latitudeFace ? "northward" : "eastward"
    const sign = side === "N" || side === "E" ? 1 : -1
    const length = latitudeFace ? radius * xSpan * Math.cos((side === "N" ? north : south) * rad) : radius * ySpan
    const latOffset = latitudeFace ? sign * (north - south) : 0
    const neighborAreaM2 = latitudeFace ? faceArea(south + latOffset, north + latOffset) : centerArea
    let netOutKg = 0
    for (const phase of phases) {
      const rates = [0, 1].map(t => {
        const field = points.fields["vertical_integral_of_" + direction + "_" + phase + "_flux-t" + t]
        assert(field?.unit === "kg m**-1 s**-1" && Number.isFinite(field.values.C) &&
          Number.isFinite(field.values[side]), "regional face transport unit or value differs")
        return sign * length * (field.values.C + field.values[side]) / 2
      })
      const mass = seconds * (rates[0] + rates[1]) / 2
      const transfer = integrateFaceTransport(rates[0], rates[1], seconds)
      const original = budget.declaredHorizontalFlux[phase].faces[side]
      assert(close(rates[0], original.startOutKgS) && close(rates[1], original.endOutKgS) &&
        close(transfer.inKg, original.inKg) && close(transfer.outKg, original.outKg) &&
        close(mass, original.outKg - original.inKg), "regional face exchange differs")
      byPhase[phase].inMm += transfer.inKg / centerArea
      byPhase[phase].outMm += transfer.outKg / centerArea
      netOutKg += mass
    }
    faces[side] = { neighborAreaM2, netOutVolumeM3: netOutKg / 1000,
      centerGainMm: -netOutKg / centerArea, neighborGainMm: netOutKg / neighborAreaM2 }
  }
  const netInMm = Object.values(faces).reduce((sum, face) => sum + face.centerGainMm, 0)
  for (const phase of phases) {
    const { inMm, outMm } = byPhase[phase]
    const original = budget.declaredHorizontalFlux[phase]
    assert(close(inMm, original.inMm) && close(outMm, original.outMm) &&
      close(inMm - outMm, original.netInMm), "regional phase transport differs")
  }
  assert(close(netInMm, budget.horizontalIdentifiedNetInMm), "regional transport sum differs")
  return { scope: "native_reanalysis_cell_faces", intervalUtc: points.timesUtc, faces, netInMm, byPhase }
}

// Hourly reanalysis and daily soil means have independent grids and temporal support.
export function readRegionalInitialization(root, regionContract) {
  const binding = readRegionalAcquisition(root)
  if (!binding || !fs.existsSync(path.join(root, binding.era5.directory))) return { status: "reference_not_installed" }
  const source = binding.era5
  for (const { raw, receipt } of Object.values(source.originals)) {
    const request = JSON.parse(readAcquiredFile(root, receipt))
    assert(request.url.startsWith(source.sourceUrl + "/") && request.sha256 === raw.sha256 &&
      readAcquiredFile(root, raw).length === request.bytes, "regional source receipt differs")
  }
  const points = JSON.parse(readAcquiredFile(root, source.normalized))
  const budget = JSON.parse(readAcquiredFile(root, source.budget))
  const selection = JSON.parse(readAcquiredFile(root, binding.worldSource))
  const window = selection.measurement.bounds
  const { cell } = budget.initialInstant
  const [west, south, east, north] = cell.bounds
  deepStrictEqual(points.timesUtc, budget.times)
  deepStrictEqual(points.center, { lat: cell.lat, lon: cell.lon })
  deepStrictEqual(window, budget.selectedGameWindow)
  const extent = regionContract.observationArea.bounds
  assert(binding.contractId === regionContract.contractId && binding.selectedWindow === selection.measurement.candidateId &&
    window.west >= Math.max(west, extent.west) && window.east <= Math.min(east, extent.east) &&
    window.south >= Math.max(south, extent.south) && window.north <= Math.min(north, extent.north),
    "initial reference lies outside the selected source or compiled region")
  const [start, instant] = points.timesUtc
  assert(Date.parse(instant) - Date.parse(start) === 3600000 && instant === budget.initialInstant.at &&
    budget.referenceOnly && budget.qualification === false, "regional reanalysis time or purpose differs")
  function atEnd(name, unit) {
    const field = points.fields[name + "-t1"]
    assert(field?.unit === unit && Number.isFinite(field.values.C), "regional field is missing or has different units: " + name)
    return field.values.C
  }
  const depthMetres = budget.land.depthMetres
  const soilLayers = depthMetres.map(([top, bottom], index) => {
    const waterFraction = atEnd("volumetric_soil_water_layer_" + (index + 1), "m**3 m**-3")
    assert(bottom > top && top === (index ? depthMetres[index - 1][1] : 0) &&
      waterFraction >= 0 && waterFraction <= 1, "regional soil depth or moisture differs")
    return { depthMetres: [top, bottom], waterFraction, storageMm: waterFraction * ((bottom - top) * 1000) }
  })
  deepStrictEqual(soilLayers.map(layer => layer.storageMm), budget.land.soilWaterMmPerLayerAtEndpoints.map(pair => pair[1]))
  const columnWaterMm = atEnd("total_column_water", "kg m**-2")
  const columnVapourMm = atEnd("total_column_water_vapour", "kg m**-2")
  assert(columnWaterMm >= columnVapourMm && columnVapourMm >= 0 && columnWaterMm === budget.initialInstant.totalAtmosphereMm,
    "regional atmospheric storage differs")
  const runoffMm = atEnd("surface_runoff", "m") * 1000
  assert(runoffMm === budget.land.hourlySurfaceRunoffMm, "regional runoff differs")
  const radiationJm2 = atEnd("surface_solar_radiation_downwards", "J m**-2")
  const seconds = (Date.parse(instant) - Date.parse(start)) / 1000
  assert(radiationJm2 >= 0 && radiationJm2 === budget.land.hourlyDownwardSolarJperM2 &&
    radiationJm2 / seconds === budget.land.hourlyMeanDownwardSolarWperM2, "regional hourly solar radiation differs")
  return { status: "verified_regional_initial_state", scope: "development_reanalysis_native_cell", worldId: binding.worldId,
    selectedWindow: binding.selectedWindow, selectedWindowBounds: window, cell, nativeCellAreaM2: budget.referenceAreaM2,
    instantUtc: instant, soilLayers, columnWaterMm, columnVapourMm, intervalUtc: [start, instant],
    precedingHour: { surfaceRunoffMm: runoffMm, surfaceRunoffNonnegative: runoffMm >= 0,
      surfaceDownwardShortwave: { accumulatedJPerM2: radiationJm2, accumulatedMJPerM2: radiationJm2 / 1e6,
        meanWPerM2: radiationJm2 / seconds, intervalSeconds: seconds },
      horizontalWaterExchange: readHorizontalWaterExchange(points, budget),
      columnResidualMm: budget.residualMm, landResidualMm: budget.land.residualMm },
    localInitialState: null, parcelWaterBalanceQualified: false, worldStateWritten: false,
    provenance: { acquisitionPath: REGIONAL_WATER_ACQUISITION_PATH, source: source.normalized, budget: source.budget,
      originalArtifactCount: Object.keys(source.originals).length, attribution: source.attribution } }
}

// POWER returns the requested point from MERRA-2. Its footprint is distinct from the SMAP cell.
function readRegionalPrecipitation(root, { response, request }, grid, days) {
  if (![response, request].some(ref => fs.existsSync(path.join(root, ref.path)))) return { status: "reference_not_installed" }
  const original = JSON.parse(readVerifiedRasterSource(root, response.path, response.sha256))
  const receipt = JSON.parse(readVerifiedRasterSource(root, request.path, request.sha256))
  const url = new URL(receipt.url)
  const query = url.searchParams
  assert(url.origin === "https://power.larc.nasa.gov" && url.pathname === "/api/temporal/daily/point" &&
    query.get("parameters") === "PRECTOTCORR" && query.get("time-standard") === "UTC" &&
    receipt.status === 200 && receipt.resolvedUrl === receipt.url && receipt.sha256 === response.sha256, "regional precipitation receipt differs")
  deepStrictEqual([Number(query.get("latitude")), Number(query.get("longitude"))], grid.selectedCenterLatLon)
  const dates = days.map(day => day.dateUtc.replaceAll("-", ""))
  const values = original.properties.parameter.PRECTOTCORR
  deepStrictEqual(Object.keys(values).sort(), dates)
  deepStrictEqual(original.header.sources, ["MERRA2"])
  assert(original.header.time_standard === "UTC" && original.parameters.PRECTOTCORR.units === "mm/day" &&
    dates.every(date => Number.isFinite(values[date]) && values[date] >= 0 && values[date] !== original.header.fill_value),
    "regional precipitation support or values differ")
  return { status: "verified_coarser_grid_context", parameter: "PRECTOTCORR", source: "NASA POWER / MERRA-2",
    requestedCenterLatLon: grid.selectedCenterLatLon, sourceGridSpacingDegrees: { longitude: 0.625, latitude: 0.5 },
    gridDocumentation: "https://gmao.gsfc.nasa.gov/gmao-products/merra-2/system-characteristics_merra-2/",
    spatialSupportMatchesSoil: false, dailyMeanRateMmPerDay: values, timeStandard: "UTC", response, request }
}

// These archived POWER chunks use a single Zstandard frame per byte-shuffled Blosc block.
// Decode the block containing the cell and reconstruct just its little-endian float.
function readShuffledSmapFloat(raw, index) {
  const blockBytes = raw.readUInt32LE(8), byteIndex = index * 4
  assert(blockBytes === 131072, "unexpected SMAP block size")
  const block = Math.floor(byteIndex / blockBytes)
  const start = raw.readUInt32LE(16 + 4 * block)
  const compressed = raw.readUInt32LE(start)
  const length = Math.min(blockBytes, raw.readUInt32LE(4) - block * blockBytes)
  assert(start + 4 + compressed <= raw.length, "truncated SMAP block")
  const decoded = zstdDecompressSync(raw.subarray(start + 4, start + 4 + compressed), { maxOutputLength: length })
  assert(decoded.length === length, "invalid decoded SMAP block size")
  const count = length / 4, offset = (byteIndex % blockBytes) / 4
  const scalar = Buffer.from([decoded[offset], decoded[count + offset], decoded[2 * count + offset], decoded[3 * count + offset]])
  // Invert FixedScaleOffset without subtracting nearly equal floating point values.
  return (scalar.readFloatLE() + 100000) / 100
}
