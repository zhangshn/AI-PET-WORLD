import { createNaturalWorldComposition } from "./natural-world-composition.mjs";
import { createNaturalWorldHydrology } from "./natural-world-hydrology.mjs";
import {
  ribbonPolygonVariable,
  rectanglePolygon,
  boundsPolygon,
  pointsEqual,
  polygonsOverlap,
  randomInt,
  mulberry32,
  clamp,
  buildVariableWidthCorridorPolygons,
} from "./natural-world-geometry.mjs";
export { buildVariableWidthCorridorPolygons } from "./natural-world-geometry.mjs";
import crypto from "node:crypto";
import fs from "node:fs";
import { formatShanghai } from "./ai-painter-program-event-store.mjs";
import {
  buildNaturalAnonymousCenterline,
  buildNaturalRouteHalfWidths,
} from "./anonymous-route-naturalness.mjs";
import {
  NATURAL_WATER_CENTERLINE_POINT_COUNT,
  auditAnonymousWaterCorridorShape,
  buildNaturalAnonymousWaterCenterline,
  buildNaturalWaterHalfWidths,
} from "./anonymous-water-naturalness.mjs";
import {
  MEASUREMENT_DRIVEN_GEOMETRY_METHOD_ID,
  MEASUREMENT_DRIVEN_INTERNAL_HYDROLOGY_FAMILY,
  MEASUREMENT_DRIVEN_ROUTE_TOPOLOGY_FAMILY,
  buildMeasurementDrivenAnonymousLayoutProfile,
} from "./measurement-driven-anonymous-topology.mjs";
import {
  COARSE_HYDROLOGY_CENTERLINE_POINT_COUNT,
  COARSE_HYDROLOGY_MAIN_CHANNEL_FAMILY,
  buildMeasurementDerivedAnonymousMainChannel,
  buildMeasurementDerivedCoarseHydrologyProfile,
  buildMeasurementDerivedNetworkHalfWidths,
} from "./measurement-derived-coarse-hydrology.mjs";
import {
  buildCompleteMapStructuralIdentities,
  buildIndependentTrainingRegionConnectivity,
  qualifyNaturalWorldSources,
  naturalWorldDigest,
  readNaturalWorldBinding,
} from "./real-earth-region-governance.mjs";

import { NATURAL_WORLD_PRODUCER_FILES } from "./natural-world-producer-files.mjs";
export { NATURAL_WORLD_PRODUCER_FILES } from "./natural-world-producer-files.mjs";
export function naturalWorldFactsEnvelope(proposal) {
  assertNatural(proposal?.schemaVersion === "natural-world-generated-facts-v1" && proposal.scope === "natural_world_runtime_v1", "natural facts scope unsupported");
  return { schemaVersion: "natural-world-facts-snapshot-v1", worldId: proposal.identity.worldId,
    regionId: proposal.identity.regionId, tick: proposal.tick,
    payload: Object.fromEntries(["terrainRegions", "objectFootprints", "walkableRegions", "collisionRegions"].map(k => [k, structuredClone(proposal.geometry[k])])) };
}
/** Verify the bound producer bytes before replaying the current generation. */
export async function verifyNaturalWorldFactRelease({ root = process.cwd(), binding }) {
  assertNatural(fs.realpathSync(root) === fs.realpathSync(process.cwd()), "natural producer requires declared project cwd");
  const inputReads = [];
  const read = b => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(readNaturalWorldBinding(root, b, inputReads)));
  const release = read(binding);
  assertNatural(release.schemaVersion === "natural-world-source-fact-release-v1" && release.scope === "natural_world_runtime_v1", "unknown natural fact release scope");
  assertNatural(Array.isArray(release.producerBindings) && release.producerBindings.length === NATURAL_WORLD_PRODUCER_FILES.length, "natural producer bindings incomplete");
  for (let i = 0; i < NATURAL_WORLD_PRODUCER_FILES.length; i++) {
    assertNatural(release.producerBindings[i].path === NATURAL_WORLD_PRODUCER_FILES[i], "natural producer binding identity mismatch");
    readNaturalWorldBinding(root, release.producerBindings[i], inputReads);
  }
  const stored = read(release.generatedFactsBinding);
  const sourcePackage = read(release.sourcePackageBinding);
  const proposal = await buildEarthGeospatialCompleteMapConditions({ naturalWorldInput: release.creationInput });
  assertNatural(naturalWorldDigest(stored) === naturalWorldDigest(proposal) && naturalWorldDigest(sourcePackage) === naturalWorldDigest(proposal.sourcePackage), "natural fact release replay mismatch");
  const factsEnvelope = naturalWorldFactsEnvelope(proposal);
  assertNatural(release.factHash === naturalWorldDigest(factsEnvelope) && release.worldId === proposal.identity.worldId &&
    release.regionId === proposal.identity.regionId && release.ownerId === proposal.identity.ownerId && release.tick === 0 &&
    release.sourcePackageIdentity === proposal.sourcePackageIdentity, "natural fact release identity mismatch");
  const { sourceFactReleaseIdentity, ...payload } = release;
  assertNatural(sourceFactReleaseIdentity === `natural-source-facts-${naturalWorldDigest(payload)}`, "natural source fact release digest mismatch");
  return { release, proposal, factsEnvelope, inputReads: [...inputReads, ...proposal.sourceInputReads] };
}

export function createNaturalWorldRandom(initialU32, saved = null) {
  assertNatural(Number.isInteger(initialU32) && initialU32 >= 0 && initialU32 <= 0xffffffff, "RNG initial state invalid");
  let currentU32 = initialU32, drawCount = 0;
  if (saved !== null) {
    assertNatural(saved.status === "captured" && saved.algorithmId === "mulberry32" && saved.algorithmVersion === "u32-v1", "RNG algorithm unsupported");
    const state = saved.state;
    assertNatural(state && state.initialU32 === initialU32 && Number.isSafeInteger(state.drawCount) && state.drawCount >= 0 &&
      Number.isInteger(state.currentU32) && state.currentU32 >= 0 && state.currentU32 <= 0xffffffff &&
      Number((BigInt(initialU32) + BigInt(state.drawCount) * 0x6d2b79f5n) & 0xffffffffn) === state.currentU32, "RNG continuation state invalid");
    ({ currentU32, drawCount } = state);
  }
  return {
    next() {
      assertNatural(drawCount < Number.MAX_SAFE_INTEGER, "RNG counter exhausted");
      currentU32 = (currentU32 + 0x6d2b79f5) >>> 0; drawCount++;
      let value = currentU32;
      value = Math.imul(value ^ (value >>> 15), value | 1);
      value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    },
    snapshot() { return { status: "captured", algorithmId: "mulberry32", algorithmVersion: "u32-v1", state: { initialU32, currentU32, drawCount } }; },
  };
}
function assertNatural(value, message) { if (!value) throw new Error(message); }

// Importing the geometry implementation must not execute the historical CLI.
export function replacementPathOriginWithinContract(point, side, canvas, contract) {
  if (!point || !canvas || !contract || !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      !(canvas.width > 0) || !(canvas.height > 0) ||
      contract.version !== "complete-map-boundary-port-to-interior-depth-v1" ||
      contract.reviewThresholdChanged !== false || contract.completeMapRouteSpanThreshold !== 0.35 ||
      !["minimumNormalizedDepth", "maximumNormalizedDepth", "minimumTangentialFraction", "maximumTangentialFraction"]
        .every(key => Number.isFinite(contract[key]) && contract[key] > 0 && contract[key] < 1)) return false;
  const x = point.x / canvas.width, y = point.y / canvas.height;
  const depth = { west: x, east: 1 - x, north: y, south: 1 - y }[side];
  const tangent = ["west", "east"].includes(side) ? y : x;
  return depth >= contract.minimumNormalizedDepth && depth <= contract.maximumNormalizedDepth &&
    depth > contract.completeMapRouteSpanThreshold && tangent >= contract.minimumTangentialFraction &&
    tangent <= contract.maximumTangentialFraction;
}

// Both explicit inputs produce unpublished proposals. Publication belongs to the calling program.
export async function buildEarthGeospatialCompleteMapConditions({ replacementGeometryInput = null, naturalWorldInput = null } = {}) {
const ROOT = process.cwd();
assertNatural(!(replacementGeometryInput && naturalWorldInput), "ambiguous generation mode");
assertNatural(naturalWorldInput || replacementGeometryInput, "explicit natural world or replacement geometry input required");
const naturalSources = naturalWorldInput ? qualifyNaturalWorldSources({ root: ROOT, input: naturalWorldInput }) : null;
const V7_SLOT_CONTEXT = naturalSources ?? replacementGeometryInput.slotContext;
assertNatural(V7_SLOT_CONTEXT?.assignment, "measurement-backed geometry context required");
const V7_SLOT_ID = replacementGeometryInput?.slotContext?.assignment?.slotId ?? null;
const V7_SLOT_COARSE_HYDROLOGY_PROFILE = replacementGeometryInput?.coarseHydrologyProfile ?? (
  landscapeRequiresVisibleWater(
    V7_SLOT_CONTEXT.assignment.regionalLandscapeType,
  )
    ? buildMeasurementDerivedCoarseHydrologyProfile({
        assignment: V7_SLOT_CONTEXT.assignment,
        root: ROOT,
      })
    : null);
const V7_SLOT_SEED_REVISION = naturalSources ? null : replacementGeometryInput.waterProjection
  ? "measurement-replacement-geometry-proposal-v2" : "measurement-replacement-geometry-proposal-v1";
const V7_SLOT_COMPOSITION_REVISION = replacementGeometryInput?.waterProjection
  ? "measurement-derived-complete-world-proposal-v2" : "measurement-derived-complete-world-proposal-v1";
// This revision is serialized in existing geometry, including natural worlds.
const THAILAND_REBUILD64_FULL_WORLD_DYNAMIC_READINESS_REVISION =
  "owner-authorized-thailand-rebuild64-full-world-dynamic-readiness-v3-20260731";
const WIDTH = 1024;
const HEIGHT = 768;
const {
  buildMeasurementDrivenGrasslandForestCompositionArchitecture,
  buildMeasurementDrivenIndependentCompositionArchitecture,
  applyFullWorldDynamicReadinessToComposition,
  buildFullWorldDynamicReadinessContract,
  buildSlotEcologicalZones,
  placeObjects,
  placeObjectsByCompositionArchitecture,
  objectCountFromFacts,
} = createNaturalWorldComposition({
  width: WIDTH, height: HEIGHT, naturalSources,
  V7_SLOT_COMPOSITION_REVISION,
  THAILAND_REBUILD64_FULL_WORLD_DYNAMIC_READINESS_REVISION,
  canonicalSha256, currentPathBoundaryConnection,
  irregularEllipsePolygon, landscapeTypeToEcosystem, assert,
});
const { buildMeasurementDerivedInternalHydrology } = createNaturalWorldHydrology({
  width: WIDTH, height: HEIGHT, irregularEllipsePolygon,
});
const WORLD_PROFILE_PATH =
  "data/world-samples/original-image-library/natural-home-v1/mainland-southeast-asia-tropical-monsoon-profile-v1.json";
const FACTUAL_REFERENCE_PATH =
  "data/world-samples/original-image-library/natural-home-v1/sakaerat-wang-nam-khiao-mvp-reference-v1.json";
const createdAtUtc = naturalWorldInput?.createdAtUtc ?? new Date().toISOString();
const createdAtAsiaShanghai = formatShanghai(createdAtUtc);
if (naturalSources) {
  const input = structuredClone(naturalWorldInput);
  const identity = Object.fromEntries(["ownerId", "playerId", "worldId", "worldSeed", "worldProfileId", "regionId"].map(k => [k, input[k]]));
  const seedHex = naturalWorldDigest({ identity, sourcePackageIdentity: naturalSources.sourcePackageIdentity, ruleVersion: "natural-world-bootstrap-v1" });
  const random = createNaturalWorldRandom(Number.parseInt(seedHex.slice(0, 8), 16));
  const initialRandomState = random.snapshot();
  const worldFacts = { measuredNaturalFacts: {
    relief: naturalSources.assignment.metrics.elevationMetres,
    landCoverAfterHumanRemoval: { classHistogram: naturalSources.newSourcePackage.measurement.classHistogram },
    climate: naturalSources.climateFacts,
  } };
  const connectivity = buildIndependentTrainingRegionConnectivity({ naturalWorldScope: true, slotId: null,
    assignment: naturalSources.assignment, worldProfileId: input.worldProfileId, sourcePackage: naturalSources.newSourcePackage,
    width: WIDTH, height: HEIGHT, hasWater: landscapeRequiresVisibleWater(naturalSources.assignment.regionalLandscapeType),
    anonymousCompositionArchitectureRevision: V7_SLOT_COMPOSITION_REVISION, regionIdentity: input.regionId });
  const geometry = buildV7SlotGameGeometry({ conditionId: `natural-${seedHex.slice(0, 24)}`, random: () => random.next(), seedHex,
    worldFacts, connectivityBlueprint: connectivity, slotContext: naturalSources,
    routeNaturalnessProfile: naturalSources.routeNaturalnessProfile, waterNaturalnessProfile: null });
  assert(geometry.routeNaturalnessAudit?.passed === true && geometry.terrainRegions.length > 0 && geometry.walkableRegions.length > 0 &&
    geometry.objectFootprints.length > 0 && geometry.collisionRegions.length > 0, "natural geometry production failed");
  return { schemaVersion: "natural-world-generated-facts-v1", scope: "natural_world_runtime_v1", status: "unpublished_natural_world_candidate",
    creationInput: input, identity, tick: 0, stateVersion: 0, ruleVersion: "natural-world-bootstrap-v1", seedHex,
    measuredNaturalFacts: worldFacts.measuredNaturalFacts, geometry, connectivity,
    regionalLandscapeType: naturalSources.assignment.regionalLandscapeType,
    environment: { climate: naturalSources.climateFacts, seasonScenario: naturalSources.contract.state.seasonScenario,
      weather: { status: "unknown", reason: "climatology_is_not_current_weather" },
      lighting: { status: "unknown", reason: "no_current_light_observation_or_simulation_clock" },
      localTime: { status: "unknown", reason: "no_simulation_clock_initialized" }, wind: { status: "unknown", reason: "climatology_is_not_current_wind" } },
    initialRandomState, randomState: random.snapshot(), sourcePackage: naturalSources.newSourcePackage,
    knowledgeDatasetBinding: naturalSources.knowledgeDatasetBinding,
    sourcePackageIdentity: naturalSources.sourcePackageIdentity, sourceInputReads: naturalSources.inputReads,
    outputBoundary: { rgbCreated: false, frameCreated: false, modelExecuted: false, worldEntryEligible: false } };
}
{
  const input = replacementGeometryInput;
  assert(input.schemaVersion === "ai-painter-replacement-geometry-input-v1", "unsupported replacement geometry input");
  assert(input.coarseHydrologyProfile?.measurementFingerprint === V7_SLOT_CONTEXT.assignment.fingerprints.direct,
    "replacement hydrology is not bound to its measurement window");
  assert(/^[a-f0-9]{64}$/.test(input.seedHex ?? ""), "replacement geometry seed missing");
  assert(input.connectivity?.currentRegion?.regionId === input.regionId,
    "replacement connectivity region identity mismatch");
  const worldFacts = buildV7SlotWorldFacts({ conditionId: input.conditionId, seedHex: input.seedHex,
    parentWorldFacts: input.parentWorldFacts, parentWorldFactRun: input.parentWorldFactRun,
    parentWorldFactsSha256: input.parentWorldFactRun.worldFactsSha256, slotContext: V7_SLOT_CONTEXT });
  delete worldFacts.ownerAuthorizationRef;
  worldFacts.status = "unpublished_measurement_derived_world_facts_proposal";
  worldFacts.regionId = input.regionId;
  worldFacts.worldId = input.worldId;
  if (input.waterProjection?.schemaVersion === "measured-joint-through-channel-projection-proposal-v1") {
    assert(input.neighborContext?.role === "neighbor_geometry_context_not_capacity_sample" &&
      input.neighborContext.candidateId === V7_SLOT_CONTEXT.assignment.candidateId &&
      V7_SLOT_CONTEXT.assignment.split === null, "through-channel generation requires an unsplit neighbor context");
    delete worldFacts.v7SlotBinding;
    worldFacts.neighborContextBinding = structuredClone(input.neighborContext);
  }
  const geometry = buildV7SlotGameGeometry({ conditionId: input.conditionId,
    random: mulberry32(Number.parseInt(input.seedHex.slice(0, 8), 16)), seedHex: input.seedHex,
    worldFacts, connectivityBlueprint: input.connectivity, slotContext: V7_SLOT_CONTEXT,
    routeNaturalnessProfile: input.routeNaturalnessProfile, waterNaturalnessProfile: input.waterNaturalnessProfile });
  geometry.connectivityCoordinateProjection = structuredClone(input.connectivity.anonymousTrainingCoordinateProjection);
  return { schemaVersion: "ai-painter-replacement-geometry-proposal-v1", createdAtUtc, createdAtAsiaShanghai,
    status: "complete_geometry_proposed_not_pre_rgb_qualified", worldId: input.worldId, regionId: input.regionId,
    worldFacts, geometry, structuralIdentities: buildCompleteMapStructuralIdentities({ connectivity: input.connectivity, geometry }),
    outputBoundary: { conditionPackCreated: false, imageGenerationStarted: false, rgbCreated: false,
      gpuTrainingStarted: false, trainingAllowed: false, runtimeFrameEligible: false, canEnterWorld: false } };
}
function buildV7SlotWorldFacts({
  conditionId,
  seedHex,
  parentWorldFacts,
  parentWorldFactRun,
  parentWorldFactsSha256,
  slotContext,
}) {
  const assignment = slotContext.assignment;
  const metrics = assignment.metrics;
  const totalPixels = WIDTH * HEIGHT;
  const treeRatio = Number(
    metrics.reconstructedLandCoverRatio?.treeCover ?? 0,
  );
  const shrubRatio = Number(
    metrics.reconstructedLandCoverRatio?.shrubland ?? 0,
  );
  const grassRatio = Number(
    metrics.reconstructedLandCoverRatio?.grassland ?? 0,
  );
  const bareRatio = Number(
    metrics.reconstructedLandCoverRatio?.bareOrSparse ?? 0,
  );
  const meanElevation = Number(metrics.elevationMetres?.mean ?? 0);
  const reliefClass =
    meanElevation < 350
      ? "lowland"
      : meanElevation < 520
        ? "river_valley_to_foothill"
        : meanElevation < 700
          ? "foothill"
          : "low_mountain";
  const targetSystem = landscapeTypeToEcosystem(
    assignment.regionalLandscapeType,
  );

  return {
    ...structuredClone(parentWorldFacts),
    schemaVersion: "earth-reference-v7-slot-world-facts-v1",
    worldFactSetId: `world-facts-${conditionId}`,
    status: "v7_slot_world_facts_compiled_conditions_pending",
    createdAtUtc,
    createdAtAsiaShanghai,
    ownerAuthorizationRef: slotContext.authorizationId,
    parentWorldFacts: {
      runId: parentWorldFactRun.runId,
      path: parentWorldFactRun.worldFactsPath,
      sha256: parentWorldFactsSha256,
    },
    v7SlotBinding: {
      slotId: V7_SLOT_ID,
      split: assignment.split,
      regionalLandscapeType: assignment.regionalLandscapeType,
      monsoonSeason: assignment.monsoonSeason,
      requiredEntranceDirection:
        assignment.requiredEntranceDirection,
      coverageRole: assignment.coverageRole,
      measurementWindowPlanRunId: slotContext.planRunId,
      measurementWindowPlanPath: slotContext.planPath,
      measurementWindowPlanSha256: slotContext.planSha256,
      candidateId: assignment.candidateId,
      measurementBounds: assignment.measurementBounds,
      sourcePixelWindow: assignment.sourcePixelWindow,
      measurementFingerprint: assignment.fingerprints.direct,
      anonymousGameCoordinateSeedRevision:
        V7_SLOT_SEED_REVISION ?? null,
      anonymousCompositionArchitectureRevision:
        V7_SLOT_COMPOSITION_REVISION ?? null,
      anonymousGameCoordinateSeedPreflightAuthorizationId: null,
      transformCanonicalFingerprint:
        assignment.fingerprints.transformCanonical,
      exactMeasurementGeometryCarriedForward: false,
      sourcePixelWindowCarriedIntoGameGeometry: false,
      targetEcologyIsDirectlyClaimedByWindowSelection: false,
      additionalEvidenceRequirements:
        assignment.additionalEvidenceRequirements,
    },
    measuredNaturalFacts: {
      ...structuredClone(parentWorldFacts.measuredNaturalFacts),
      relief: {
        minimumMetres: metrics.elevationMetres.minimum,
        maximumMetres: metrics.elevationMetres.maximum,
        meanMetres: metrics.elevationMetres.mean,
        relativeElevation: metrics.relativeElevation,
        relativeRelief: metrics.relativeRelief,
        normalizedSlope: metrics.normalizedSlope,
        derivedClass: reliefClass,
        derivation:
          "aggregate_measurement_window_statistics_without_real_geometry_copy",
      },
      drainage: {
        likelihoodRatio: metrics.drainageLikelihoodRatio,
        role:
          "aggregate_support_only_not_a_mandatory_visible_water_geometry",
      },
      landCoverAfterHumanRemoval: {
        classHistogram: {
          "10": Math.round(totalPixels * treeRatio),
          "20": Math.round(totalPixels * shrubRatio),
          "30": Math.round(totalPixels * grassRatio),
          "60": Math.round(totalPixels * bareRatio),
        },
        classRatio: {
          treeCover: treeRatio,
          shrubland: shrubRatio,
          grassland: grassRatio,
          bareOrSparse: bareRatio,
        },
        humanRemovalRatio: metrics.humanRemovalRatio,
        exactRasterCarriedForward: false,
      },
    },
    ecologyFacts: {
      ...structuredClone(parentWorldFacts.ecologyFacts),
      targetRegionalLandscapeType: assignment.regionalLandscapeType,
      supportedNaturalSystems: [
        targetSystem,
        ...new Set(
          slotContext.factualReference.earthFacts?.ecosystems ?? [],
        ),
      ].filter(Boolean),
      evidence: {
        regionalProfileId: slotContext.worldProfile.worldProfileId,
        regionalProfilePath: WORLD_PROFILE_PATH,
        factualReferenceId: slotContext.factualReference.referenceId,
        factualReferencePath: FACTUAL_REFERENCE_PATH,
        seasonSnapshotId: slotContext.snapshot.snapshotId,
        seasonSnapshotPath: slotContext.snapshotPath,
        externalImagesUsed: false,
      },
    },
    environmentContext: structuredClone(slotContext.snapshot.environment),
    identityBoundary: {
      ...structuredClone(parentWorldFacts.identityBoundary),
      exactRealWorldGeometryCarriedForward: false,
      exactOsmGeometryCarriedForward: false,
      exactMeasurementWindowGeometryCarriedForward: false,
      finalGameCoordinateGeometryCreated: true,
      deterministicAnonymousGeometrySeedSha256: seedHex,
    },
    autonomyFacts: {
      ...structuredClone(parentWorldFacts.autonomyFacts),
      presetHomeSite: false,
      presetActivityCenter: false,
      presetConstructionClearing: false,
      focalAreaActive: false,
    },
    outputBoundary: {
      imageGenerationAuthorized: false,
      gpuTrainingAuthorized: false,
      rgbCreated: false,
      formalCandidateEligible: false,
      runtimeFrameEligible: false,
      canEnterWorld: false,
    },
  };
}

function buildV7SlotGameGeometry({
  conditionId,
  random,
  seedHex,
  worldFacts,
  connectivityBlueprint,
  slotContext,
  routeNaturalnessProfile,
  waterNaturalnessProfile,
}) {
  const assignment = slotContext.assignment;
  const hasWater = landscapeRequiresVisibleWater(
    assignment.regionalLandscapeType,
  );
  const layoutProfile =
    buildMeasurementDrivenAnonymousLayoutProfile({
      assignment,
      hasWater,
      coarseHydrologyProfile:
        V7_SLOT_COARSE_HYDROLOGY_PROFILE,
      routeSearchExpansionRevision: V7_SLOT_COMPOSITION_REVISION,
    });
  const topology = layoutProfile.routeTopology;
  let waterGeometry = null;
  let route = null;
  let pathPolygon = null;
  if (
    hasWater &&
    layoutProfile.coarseHydrologyMainChannelProfile
  ) {
    waterGeometry = buildAnonymousWaterGeometry({
      random,
      routePolygon: null,
      waterNaturalnessProfile,
      connectivityBlueprint,
      broadRiverControlFractions:
        layoutProfile.waterControlFractions,
      internalHydrologyProfile:
        layoutProfile.internalHydrologyProfile,
      coarseHydrologyProfile:
        layoutProfile.coarseHydrologyMainChannelProfile,
    });
    route = buildAnonymousRouteAvoidingWater({
      topology,
      random,
      routeNaturalnessProfile,
      layoutProfile,
      waterPolygons: waterGeometry.waterPolygons,
      connectivityBlueprint,
    });
    pathPolygon = route.pathPolygon;
  } else {
    route = buildAnonymousRoute(
      topology,
      random,
      routeNaturalnessProfile,
      layoutProfile,
      connectivityBlueprint,
    );
    const halfWidths = buildNaturalRouteHalfWidths(route.points.length, random);
    pathPolygon = ribbonPolygonVariable(route.points, halfWidths, WIDTH, HEIGHT);
    if (!hasWater) {
      // Keep the declared end width across the edge. Clamping the two normal
      // offsets independently leaves a slanted cap short of an oblique port.
      const connection = currentPathBoundaryConnection(connectivityBlueprint);
      const endpoint = route.points.at(-1);
      assert(endpoint.x === connection.point.x && endpoint.y === connection.point.y,
        "route endpoint differs from its declared path port");
      const side = connection.boundarySide;
      const verticalEdge = side === "east" || side === "west";
      const edge = { east: WIDTH, west: 0, north: 0, south: HEIGHT }[side];
      const normal = verticalEdge ? "x" : "y", tangent = verticalEdge ? "y" : "x";
      const radius = halfWidths.at(-1);
      const limit = verticalEdge ? HEIGHT : WIDTH;
      assert(endpoint[normal] === edge && radius > 0 && endpoint[tangent] - radius > 0 &&
        endpoint[tangent] + radius < limit, "path end cap exceeds its declared boundary");
      const leftOffset = side === "east" || side === "north" ? radius : -radius;
      const last = route.points.length - 1;
      pathPolygon[last] = { ...endpoint, [tangent]: Math.round(endpoint[tangent] + leftOffset) };
      pathPolygon[last + 1] = { ...endpoint, [tangent]: Math.round(endpoint[tangent] - leftOffset) };
    }
  }
  const pathCenterline = route.points;
  const entranceBounds = route.entranceBounds;
  const baseCompositionArchitecture = V7_SLOT_COMPOSITION_REVISION
    ? V7_SLOT_ID === "v7-capacity-slot-198"
      ? buildMeasurementDrivenGrasslandForestCompositionArchitecture({
          assignment,
          random,
        })
      : buildMeasurementDrivenIndependentCompositionArchitecture({
          assignment,
          random,
        })
    : null;
  const compositionArchitecture = baseCompositionArchitecture
    ? applyFullWorldDynamicReadinessToComposition({
        architecture: baseCompositionArchitecture,
        assignment,
        connectivityBlueprint,
      })
    : null;
  const waterBoundaryEdges = waterGeometry?.usedEdges ?? [];
  const usedBoundaryEdges = [
    ...new Set([...route.usedEdges, ...waterBoundaryEdges]),
  ];
  const naturalBoundaryCandidates = compositionArchitecture
    ? buildMosaicNaturalBoundaries(usedBoundaryEdges, random)
    : buildAnonymousNaturalBoundaries(usedBoundaryEdges, random);
  const naturalBoundaryPolygons = compositionArchitecture
    ? naturalBoundaryCandidates.filter(
        (polygon) => !polygonsOverlap(pathPolygon, polygon),
      )
    : naturalBoundaryCandidates;
  assert(
    naturalBoundaryPolygons.length > 0,
    "measurement-driven composition has no route-safe natural boundary polygon",
  );
  const tallGrassRegions = compositionArchitecture?.tallGrassRegions ?? [
    irregularEllipsePolygon(
      randomInt(210, 390, random),
      randomInt(150, 310, random),
      randomInt(92, 142, random),
      randomInt(46, 78, random),
      18,
      random,
    ),
    irregularEllipsePolygon(
      randomInt(570, 790, random),
      randomInt(420, 610, random),
      randomInt(104, 158, random),
      randomInt(52, 86, random),
      18,
      random,
    ),
    irregularEllipsePolygon(
      randomInt(360, 650, random),
      randomInt(300, 500, random),
      randomInt(72, 118, random),
      randomInt(38, 68, random),
      16,
      random,
    ),
  ];
  const mudRegions = compositionArchitecture?.mudRegions ?? [
    irregularEllipsePolygon(
      randomInt(180, 820, random),
      randomInt(150, 620, random),
      randomInt(46, 74, random),
      randomInt(22, 38, random),
      16,
      random,
    ),
  ];
  if (hasWater && !waterGeometry) {
    waterGeometry = buildAnonymousWaterGeometry({
          random,
          routePolygon: pathPolygon,
          waterNaturalnessProfile,
          connectivityBlueprint,
          broadRiverControlFractions:
            layoutProfile.waterControlFractions,
          internalHydrologyProfile:
            layoutProfile.internalHydrologyProfile,
          coarseHydrologyProfile:
            layoutProfile.coarseHydrologyMainChannelProfile,
        });
  }
  const baseGrass = rectanglePolygon(0, 0, WIDTH, HEIGHT);
  const terrainRegions = [
    terrain(`${conditionId}-grass`, "grass", baseGrass),
    ...(waterGeometry
      ? [
          ...waterGeometry.waterPolygons.map((polygon, index) =>
            terrain(
              `${conditionId}-water-${index + 1}`,
              "water",
              polygon,
            ),
          ),
          ...waterGeometry.shorelinePolygons.map((polygon, index) =>
            terrain(
              `${conditionId}-shoreline-${index + 1}`,
              "shoreline",
              polygon,
            ),
          ),
        ]
      : []),
    terrain(`${conditionId}-path`, "path_ground", pathPolygon),
    ...naturalBoundaryPolygons.map((polygon, index) =>
      terrain(
        `${conditionId}-natural-boundary-${index + 1}`,
        "natural_boundary",
        polygon,
      ),
    ),
    ...tallGrassRegions.map((polygon, index) =>
      terrain(
        `${conditionId}-tall-grass-${index + 1}`,
        "tall_grass",
        polygon,
      ),
    ),
    ...mudRegions.map((polygon, index) =>
      terrain(`${conditionId}-mud-${index + 1}`, "mud_patch", polygon),
    ),
  ];
  const walkableRegions = [
    { sourceId: `${conditionId}-path-walkable`, polygon: pathPolygon },
  ];
  const collisionRegions = [
    ...(waterGeometry
      ? waterGeometry.waterPolygons.map((polygon, index) => ({
          sourceId: `${conditionId}-water-collision-${index + 1}`,
          polygon,
        }))
      : []),
    ...naturalBoundaryPolygons.map((polygon, index) => ({
      sourceId: `${conditionId}-boundary-collision-${index + 1}`,
      polygon,
    })),
  ];
  const forbiddenMasks = [
    pathPolygon,
    ...naturalBoundaryPolygons,
    ...(waterGeometry ? waterGeometry.waterPolygons : []),
  ];
  const objectFootprints = compositionArchitecture
    ? placeObjectsByCompositionArchitecture({
        conditionId,
        random,
        forbiddenMasks,
        targetCount: objectCountFromFacts(worldFacts),
        architecture: compositionArchitecture,
      })
    : placeObjects({
        conditionId,
        random,
        forbiddenMasks,
        targetCount: objectCountFromFacts(worldFacts),
      });
  for (const object of objectFootprints) {
    if (object.blocksMovement) {
      collisionRegions.push({
        sourceId: `${object.objectId}-collision`,
        polygon: boundsPolygon(object.footprint),
      });
    }
  }

  const currentPorts = (connectivityBlueprint.edgePorts ?? []).filter(
    (entry) => entry.regionId === connectivityBlueprint.currentRegion.regionId,
  );
  const pathPortIds = currentPorts
    .filter((entry) => entry.kind === "path")
    .map((entry) => entry.edgePortId);
  return {
    hasWater,
    entranceBounds,
    focalBounds: null,
    terrainRegions,
    walkableRegions,
    collisionRegions,
    objectFootprints,
    pathCenterline,
    waterCenterline: waterGeometry?.centerline ?? [],
    waterHalfWidths: waterGeometry?.waterHalfWidths ?? [],
    waterBranchCenterlines:
      waterGeometry?.branchCenterlines ?? [],
    waterBranchHalfWidths:
      waterGeometry?.branchHalfWidths ?? [],
    waterConnectivityPorts:
      waterGeometry?.connectivityPorts ?? null,
    routeTopology: topology,
    routeNaturalnessAudit: route.naturalnessAudit,
    routeWaterAvoidanceAudit:
      route.waterAvoidanceAudit ?? null,
    waterNaturalnessAudit:
      waterGeometry?.naturalnessAudit ?? null,
    waterCorridorShapeAudit:
      waterGeometry?.corridorShapeAudit ?? null,
    internalHydrologyProfile:
      waterGeometry?.internalHydrologyProfile ?? null,
    internalHydrologyAudit:
      waterGeometry?.internalHydrologyAudit ?? null,
    lateralContinuationAudit:
      waterGeometry?.lateralContinuationAudit ?? null,
    coarseHydrologyMainChannelProfile:
      waterGeometry?.coarseHydrologyProfile ?? null,
    mainChannelSelection:
      waterGeometry?.mainChannelSelection ?? null,
    ecologicalZones: buildSlotEcologicalZones({
      conditionId,
      assignment,
      hasWater,
      compositionArchitecture,
    }),
    compositionArchitecture,
    worldFrameContract: buildFullWorldDynamicReadinessContract({
      assignment,
      connectivityBlueprint,
    }),
    connectivityEvidence: {
      routeTopology: topology,
      pathPortIds,
      largeWorldConnectionSemantics:
        "current_region_path_graph_binding_without_real_geometry_copy",
      waterRequiredByCurrentWorldFacts: hasWater,
    },
    geometryDerivation: describeMeasuredWaterDerivation({ base: {
      methodId: MEASUREMENT_DRIVEN_GEOMETRY_METHOD_ID,
      seedFingerprint: seedHex,
      seedRevision: V7_SLOT_SEED_REVISION ?? null,
      compositionArchitectureRevision:
        V7_SLOT_COMPOSITION_REVISION ?? null,
      seedPreflightAuthorizationId: null,
      measurementSupportFingerprint: assignment.fingerprints.direct,
      measurementTopologyFingerprint:
        layoutProfile.topologySelection
          .measurementTopologyFingerprint,
      aggregateLayoutProfileSha256: layoutProfile.profileSha256,
      exactRealWorldGeometryCarriedForward: false,
      exactMeasurementWindowGeometryCarriedForward: false,
      sourcePixelWindowCarriedForward: false,
      historicalRgbRead: false,
      historicalLayoutRead: false,
      mirrorOrRotationTemplateUsed: false,
      layoutVariant: layoutProfile.layoutVariant,
      routeTopologyFamily:
        MEASUREMENT_DRIVEN_ROUTE_TOPOLOGY_FAMILY,
      routeWaterAvoidanceMethod:
        route.waterAvoidanceAudit
          ? "measurement_fact_driven_independent_full_free_space_candidate_passage_v8"
          : null,
      routeWaterAvoidancePassed:
        route.waterAvoidanceAudit?.passed ?? null,
      macroTopologySource:
        layoutProfile.coarseHydrologyMainChannelProfile
          ? "measurement_window_aggregate_facts_plus_all_eight_quantized_thai_dem_d8_to_independent_internal_hydrology_without_fixed_boundary_water_ports"
          : "measurement_window_fingerprint_plus_aggregate_natural_facts",
      retrySeedAffectsMacroTopology: false,
      retrySeedScope:
        layoutProfile.topologySelection.retrySeedScope,
      layoutSelectionByte:
        layoutProfile.topologySelection.layoutSelectionByte,
      routeTopologySelectionByte:
        layoutProfile.topologySelection.routeTopologySelectionByte,
      routeMacroProfileSha256:
        layoutProfile.waterAvoidingRoutePlan?.routeMacroProfile
          ?.profileSha256 ?? null,
      waterControlProfileSelectionByte:
        layoutProfile.topologySelection
          .waterControlProfileSelectionByte,
      waterControlProfileIndex:
        layoutProfile.waterControlProfileIndex,
      internalHydrologyFamily:
        layoutProfile.internalHydrologyProfile?.family ?? null,
      internalHydrologyProfileSha256:
        layoutProfile.internalHydrologyProfile?.profileSha256 ?? null,
      coarseHydrologyMainChannelFamily:
        layoutProfile.coarseHydrologyMainChannelProfile?.family ??
        null,
      coarseHydrologyMainChannelProfileSha256:
        layoutProfile.coarseHydrologyMainChannelProfile
          ?.profileSha256 ?? null,
      coarseHydrologyMainChannelSource:
        layoutProfile.coarseHydrologyMainChannelProfile
          ? structuredClone(
              layoutProfile.coarseHydrologyMainChannelProfile
                .source,
            )
          : null,
      exactD8GeometryCarriedForward: false,
      internalHydrologySelectionByte:
        layoutProfile.topologySelection
          .internalHydrologySelectionByte,
      floodplainBasinSelectionByte:
        layoutProfile.topologySelection
          .floodplainBasinSelectionByte,
    }, projection: replacementGeometryInput?.waterProjection ?? null }),
  };
}

function currentPathBoundaryConnection(connectivityBlueprint) {
  const currentRegionId =
    connectivityBlueprint.currentRegion.regionId;
  const pathPort = (
    connectivityBlueprint.edgePorts ?? []
  ).find(
    (entry) =>
      entry.regionId === currentRegionId &&
      entry.kind === "path" &&
      entry.boundaryPosition,
  );
  assert(pathPort, "current regional path connectivity port is missing");
  return {
    edgePortId: pathPort.edgePortId,
    boundarySide: pathPort.boundarySide,
    ...(!naturalSources && !landscapeRequiresVisibleWater(V7_SLOT_CONTEXT.assignment.regionalLandscapeType)
      ? { boundaryPosition: structuredClone(pathPort.boundaryPosition) } : {}),
    point: {
      x: pathPort.boundaryPosition.x,
      y: pathPort.boundaryPosition.y,
    },
  };
}

function currentPathInteriorEntryPoint(connectivityBlueprint) {
  const pathPlan =
    connectivityBlueprint.anonymousTrainingCoordinateProjection
      ?.pathPlan;
  const point = pathPlan?.interiorEntryPoint;
  const contract = pathPlan?.interiorEntryDepthContract;
  assert(
    point &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      contract?.version ===
        "complete-map-boundary-port-to-interior-depth-v1" &&
      contract.completeMapRouteSpanThreshold === 0.35 &&
      contract.reviewThresholdChanged === false,
    "current regional path interior-entry depth contract is missing",
  );
  const side = pathPlan.boundarySide;
  const normalizedDepth =
    side === "west"
      ? point.x / WIDTH
      : side === "east"
        ? (WIDTH - point.x) / WIDTH
        : side === "north"
          ? point.y / HEIGHT
          : (HEIGHT - point.y) / HEIGHT;
  assert(
    normalizedDepth >= contract.minimumNormalizedDepth &&
      normalizedDepth >
        contract.completeMapRouteSpanThreshold,
    "current regional path interior entry is too shallow for a complete map",
  );
  return {
    x: point.x,
    y: point.y,
  };
}

function boundarySideToCanvasEdge(boundarySide) {
  const edge = {
    north: "top",
    east: "right",
    south: "bottom",
    west: "left",
  }[boundarySide];
  assert(
    edge,
    `unsupported connectivity boundary side: ${boundarySide}`,
  );
  return edge;
}

function entranceBoundsForBoundaryConnection(connection) {
  const point = connection.point;
  if (connection.boundarySide === "west") {
    return {
      x: 0,
      y: clamp(point.y - 42, 0, HEIGHT - 84),
      width: 52,
      height: 84,
    };
  }
  if (connection.boundarySide === "east") {
    return {
      x: WIDTH - 52,
      y: clamp(point.y - 42, 0, HEIGHT - 84),
      width: 52,
      height: 84,
    };
  }
  if (connection.boundarySide === "north") {
    return {
      x: clamp(point.x - 42, 0, WIDTH - 84),
      y: 0,
      width: 84,
      height: 52,
    };
  }
  return {
    x: clamp(point.x - 42, 0, WIDTH - 84),
    y: HEIGHT - 52,
    width: 84,
    height: 52,
  };
}

function pointStaysWithinRouteBoundaryEnvelope({
  point,
  connection,
  margin,
  approachHalfWidth,
}) {
  const inside =
    point.x >= margin &&
    point.x <= WIDTH - margin &&
    point.y >= margin &&
    point.y <= HEIGHT - margin;
  if (inside) return true;
  if (
    connection.boundarySide === "west" ||
    connection.boundarySide === "east"
  ) {
    const touchesConnectedSide =
      connection.boundarySide === "west"
        ? point.x < margin
        : point.x > WIDTH - margin;
    return (
      touchesConnectedSide &&
      point.y >= margin &&
      point.y <= HEIGHT - margin &&
      Math.abs(point.y - connection.point.y) <= approachHalfWidth
    );
  }
  const touchesConnectedSide =
    connection.boundarySide === "north"
      ? point.y < margin
      : point.y > HEIGHT - margin;
  return (
    touchesConnectedSide &&
    point.x >= margin &&
    point.x <= WIDTH - margin &&
    Math.abs(point.x - connection.point.x) <= approachHalfWidth
  );
}

function buildAnonymousRoute(
  topology,
  random,
  routeNaturalnessProfile,
  layoutProfile,
  connectivityBlueprint,
) {
  const pathConnection =
    currentPathBoundaryConnection(connectivityBlueprint);
  const pathBoundaryPosition = pathConnection.point;
  const pathBoundaryEdge = boundarySideToCanvasEdge(
    pathConnection.boundarySide,
  );
  const pathInteriorEntryPoint =
    currentPathInteriorEntryPoint(connectivityBlueprint);
  const controls = {
    left_to_right_meandering_passage: {
      start: { x: 0, y: randomInt(470, 610, random) },
      end: { x: WIDTH, y: randomInt(150, 290, random) },
      usedEdges: ["left", "right"],
    },
    top_to_bottom_broken_curve_passage: {
      start: { x: randomInt(180, 360, random), y: 0 },
      end: { x: randomInt(650, 850, random), y: HEIGHT },
      usedEdges: ["top", "bottom"],
    },
    left_to_bottom_diagonal_passage: {
      start: { x: 0, y: randomInt(170, 340, random) },
      end: { x: randomInt(620, 850, random), y: HEIGHT },
      usedEdges: ["left", "bottom"],
    },
    right_to_bottom_diagonal_passage: {
      start: { x: WIDTH, y: randomInt(150, 330, random) },
      end: { x: randomInt(170, 420, random), y: HEIGHT },
      usedEdges: ["right", "bottom"],
    },
    upper_bank_transverse_passage: {
      start: { x: 0, y: randomInt(120, 230, random) },
      end: { x: WIDTH, y: randomInt(140, 270, random) },
      usedEdges: ["left", "right"],
    },
    seeded_interior_to_current_region_port_passage: {
      start: structuredClone(pathInteriorEntryPoint),
      end: pathBoundaryPosition,
      usedEdges: [pathBoundaryEdge],
    },
    upper_interior_to_current_region_port_passage: {
      start: structuredClone(pathInteriorEntryPoint),
      end: pathBoundaryPosition,
      usedEdges: [pathBoundaryEdge],
    },
    lower_interior_to_current_region_port_passage: {
      start: structuredClone(pathInteriorEntryPoint),
      end: pathBoundaryPosition,
      usedEdges: [pathBoundaryEdge],
    },
    transverse_interior_to_current_region_port_passage: {
      start: structuredClone(pathInteriorEntryPoint),
      end: pathBoundaryPosition,
      usedEdges: [pathBoundaryEdge],
    },
  };
  const selected = controls[topology];
  assert(
    routeNaturalnessProfile?.status ===
      "aggregate_public_route_naturalness_profile_ready",
    "anonymous route naturalness reference profile is missing",
  );
  const naturalRoute = buildNaturalAnonymousCenterline({
    start: selected.start,
    end: selected.end,
    random,
    width: WIDTH,
    height: HEIGHT,
    profile: routeNaturalnessProfile,
    safeBounds: null,
  });
  const start = selected.start;
  const connectedPoint =
    start.x === 0 ||
    start.x === WIDTH ||
    start.y === 0 ||
    start.y === HEIGHT
      ? start
      : selected.end;
  const entranceBounds =
    connectedPoint.x === 0
      ? {
          x: 0,
          y: clamp(connectedPoint.y - 42, 0, HEIGHT - 84),
          width: 52,
          height: 84,
        }
      : connectedPoint.x === WIDTH
        ? {
            x: WIDTH - 52,
            y: clamp(connectedPoint.y - 42, 0, HEIGHT - 84),
            width: 52,
            height: 84,
          }
        : connectedPoint.y === HEIGHT
          ? {
              x: clamp(connectedPoint.x - 42, 0, WIDTH - 84),
              y: HEIGHT - 52,
              width: 84,
              height: 52,
            }
          : {
              x: clamp(connectedPoint.x - 42, 0, WIDTH - 84),
              y: 0,
              width: 84,
              height: 52,
            };
  return {
    points: naturalRoute.points,
    naturalnessAudit: naturalRoute.audit,
    entranceBounds,
    usedEdges: selected.usedEdges,
  };
}

function buildAnonymousRouteAvoidingWater({
  topology,
  random,
  routeNaturalnessProfile,
  layoutProfile,
  waterPolygons,
  connectivityBlueprint,
}) {
  assert(
    [
      "seeded_interior_to_current_region_port_passage",
      "upper_interior_to_current_region_port_passage",
      "lower_interior_to_current_region_port_passage",
      "transverse_interior_to_current_region_port_passage",
    ].includes(topology) &&
      Array.isArray(waterPolygons) &&
      waterPolygons.length > 0,
    "water-avoiding route construction inputs are invalid",
  );
  const routePlan = layoutProfile.waterAvoidingRoutePlan;
  assert(
    [
      "measurement-driven-full-free-space-route-plan-v8",
      "measurement-driven-full-free-space-route-plan-v9",
      "measurement-driven-full-free-space-route-plan-v10",
    ].includes(routePlan.schemaVersion) &&
      routePlan.routeTopology === topology &&
      [
        "measurement_selected_anonymous_origin_candidates_then_full_canvas_water_collision_rejection",
        "measurement_selected_anonymous_origin_candidates_plus_connectivity_boundary_projected_candidates_then_full_canvas_water_collision_rejection",
      ].includes(routePlan.method) &&
      routePlan.exactD8GeometryCarriedForward === false &&
      routePlan.sourcePixelCoordinatesRead === false &&
      routePlan.historicalGeometryRead === false &&
      routePlan.fixedSharedSkeletonUsed === false &&
      routePlan.connectivityPortsAreBoundaryConstraintsOnly === true &&
      Array.isArray(routePlan.candidateOriginFractions) &&
      routePlan.candidateOriginFractions.length >= 8 &&
      Number.isInteger(routePlan.preferredOriginIndex) &&
      routePlan.preferredOriginIndex >= 0 &&
      routePlan.preferredOriginIndex <
        routePlan.candidateOriginFractions.length &&
      routePlan.candidateOriginFractions.every(
        (entry) =>
          Number.isFinite(entry.x) &&
          Number.isFinite(entry.y) &&
          entry.x > 0 &&
          entry.x < 1 &&
          entry.y > 0 &&
          entry.y < 1,
      ) &&
      routePlan.candidateAttemptsPerOrigin >= 4 &&
      routePlan.routeMacroProfile?.sourceBandCount === 8 &&
      routePlan.routeMacroProfile
        ?.connectivityPortsAreBoundaryConstraintsOnly === true &&
      routePlan.routeMacroProfile?.slotIdentityRead === false &&
      routePlan.routeMacroProfile?.retrySeedRead === false &&
      routePlan.routeMacroProfile?.historicalGeometryRead === false &&
      routePlan.routeMacroProfile?.fixedSharedSkeletonUsed === false,
    "measurement-driven full-free-space route plan is invalid",
  );
  const pathConnection =
    currentPathBoundaryConnection(connectivityBlueprint);
  const end = pathConnection.point;
  const boundaryProjectedOrigins =
    routePlan.boundaryProjectedCandidateExpansionRequired === true
      ? routePlan.candidateOriginFractions.map((origin) => {
          if (pathConnection.boundarySide === "west") {
            return { x: 0.12 + origin.x * 0.38, y: origin.y };
          }
          if (pathConnection.boundarySide === "east") {
            return { x: 0.88 - origin.x * 0.38, y: origin.y };
          }
          if (pathConnection.boundarySide === "north") {
            return { x: origin.x, y: 0.12 + origin.y * 0.38 };
          }
          return { x: origin.x, y: 0.88 - origin.y * 0.38 };
        })
      : [];
  const effectiveOrigins = [
    ...routePlan.candidateOriginFractions.map((origin) => ({
      ...origin,
      source: "measurement_selected_full_canvas",
    })),
    ...boundaryProjectedOrigins.map((origin) => ({
      ...origin,
      source: "connectivity_boundary_projected",
    })),
  ];
  const candidates = [];
  const failures = [];
  const excludedOrigins = [];
  let evaluatedAttemptCount = 0;
  for (
    let originIndex = 0;
    originIndex < effectiveOrigins.length;
    originIndex += 1
  ) {
    const origin = effectiveOrigins[originIndex];
    const start = {
      x: Math.round(WIDTH * origin.x),
      y: Math.round(HEIGHT * origin.y),
    };
    if (replacementGeometryInput?.waterProjection && !replacementPathOriginWithinContract(start,
      pathConnection.boundarySide, { width: WIDTH, height: HEIGHT },
      connectivityBlueprint.anonymousTrainingCoordinateProjection.pathPlan.interiorEntryDepthContract)) {
      excludedOrigins.push({ originIndex, code: "route_origin_outside_existing_depth_contract" });
      continue;
    }
    for (
      let originAttempt = 1;
      originAttempt <= routePlan.candidateAttemptsPerOrigin;
      originAttempt += 1
    ) {
      evaluatedAttemptCount += 1;
      let naturalRoute = null;
      try {
        naturalRoute = buildNaturalAnonymousCenterline({
          start,
          end,
          random,
          width: WIDTH,
          height: HEIGHT,
          profile: routeNaturalnessProfile,
        });
      } catch (error) {
        failures.push({
          originIndex,
          originAttempt,
          code: "route_naturalness_envelope_failed",
          message: String(error?.message ?? error).slice(
            0,
            500,
          ),
        });
        continue;
      }
      const halfWidths = buildNaturalRouteHalfWidths(
        naturalRoute.points.length,
        random,
      );
      const interiorBoundaryMargin =
        Math.max(...halfWidths) + 66;
      const connectedBoundaryApproachHalfWidth = Math.max(
        42,
        interiorBoundaryMargin,
      );
      const staysInsideUnconnectedBoundaries =
        naturalRoute.points
          .slice(0, -1)
          .every(
            (point) =>
              pointStaysWithinRouteBoundaryEnvelope({
                point,
                connection: pathConnection,
                margin: interiorBoundaryMargin,
                approachHalfWidth:
                  connectedBoundaryApproachHalfWidth,
              }),
          );
      if (!staysInsideUnconnectedBoundaries) {
        failures.push({
          originIndex,
          originAttempt,
          code: "route_touches_uncontracted_map_boundary",
        });
        continue;
      }
      const pathPolygon = ribbonPolygonVariable(
        naturalRoute.points,
        halfWidths,
        WIDTH,
        HEIGHT,
      );
      const overlapsWater = waterPolygons.some(
        (waterPolygon) =>
          polygonsOverlap(pathPolygon, waterPolygon),
      );
      if (overlapsWater) {
        failures.push({
          originIndex,
          originAttempt,
          code: "route_water_geometry_conflict",
        });
        continue;
      }
      const chordRatio =
        Math.hypot(start.x - end.x, start.y - end.y) /
        Math.hypot(WIDTH, HEIGHT);
      if (chordRatio < routePlan.completeMapMinimumChordRatio) {
        failures.push({
          originIndex,
          originAttempt,
          code: "route_complete_map_span_insufficient",
          chordRatio: Number(chordRatio.toFixed(6)),
        });
        continue;
      }
      candidates.push({
        originIndex,
        originSource: origin.source,
        originAttempt,
        start,
        points: naturalRoute.points,
        naturalnessAudit: naturalRoute.audit,
        halfWidths,
        pathPolygon,
        chordRatio,
        measurementOriginDistance: Math.min(
          Math.abs(
            originIndex - routePlan.preferredOriginIndex,
          ),
          routePlan.candidateOriginFractions.length -
            Math.abs(
              originIndex - routePlan.preferredOriginIndex,
            ),
        ),
      });
    }
  }
  assert(
    candidates.length > 0,
    `water-avoiding anonymous route could not satisfy the existing gates: ${JSON.stringify(
      {
        routeOriginSelectionByte:
          routePlan.routeOriginSelectionByte,
        candidateOriginFractions:
          routePlan.candidateOriginFractions,
        failures,
      },
    )}`,
  );
  const targetSinuosity =
    routeNaturalnessProfile.anonymousGenerationEnvelope
      .targetSinuosity;
  candidates.sort(
    (left, right) =>
      right.chordRatio - left.chordRatio ||
      left.measurementOriginDistance -
        right.measurementOriginDistance ||
      Math.abs(
        left.naturalnessAudit.sinuosity - targetSinuosity,
      ) -
        Math.abs(
          right.naturalnessAudit.sinuosity -
            targetSinuosity,
        ) ||
      left.originIndex - right.originIndex ||
      left.originAttempt - right.originAttempt,
  );
  const selected = candidates[0];
  return {
    points: selected.points,
    naturalnessAudit: selected.naturalnessAudit,
    pathPolygon: selected.pathPolygon,
    entranceBounds: entranceBoundsForBoundaryConnection(
      pathConnection,
    ),
    usedEdges: [
      boundarySideToCanvasEdge(pathConnection.boundarySide),
    ],
    waterAvoidanceAudit: {
      schemaVersion:
        replacementGeometryInput?.waterProjection ? "anonymous-route-water-avoidance-audit-v7" : "anonymous-route-water-avoidance-audit-v6",
      status: "passed",
      passed: true,
      topology,
      selectedOriginIndex: selected.originIndex,
      selectedOrigin: selected.start,
      selectedOriginSource: selected.originSource,
      selectedOriginAttempt: selected.originAttempt,
      selectedOriginMeasurementDistance:
        selected.measurementOriginDistance,
      evaluatedAttemptCount,
      baseCandidateOriginCount:
        routePlan.candidateOriginFractions.length,
      boundaryProjectedCandidateOriginCount:
        boundaryProjectedOrigins.length,
      effectiveCandidateOriginCount: effectiveOrigins.length,
      passingCandidateCount: candidates.length,
      rejectedCandidateCount: failures.length,
      ...(replacementGeometryInput?.waterProjection ? { excludedOrigins, originDepthContractChecked: true } : {}),
      fullCanvasCandidateSearch: true,
      sideEnvelopeFollowed: false,
      measurementDrivenRoutePlan:
        structuredClone(routePlan),
      completeMapChordRatio: Number(
        selected.chordRatio.toFixed(6),
      ),
      pathWaterOverlap: false,
      currentRegionPathPortPreserved: true,
      pathBoundarySide: pathConnection.boundarySide,
      waterGeometrySource:
        "current_anonymous_dem_d8_driven_water_polygons",
      exactRealWorldGeometryUsed: false,
      exactD8GeometryUsed: false,
      retrySeedAffectsMacroTopology: false,
    },
  };
}

function buildAnonymousNaturalBoundaries(usedEdges, random) {
  const availableEdges = ["top", "right", "bottom", "left"].filter(
    (edge) => !usedEdges.includes(edge),
  );
  return availableEdges.map((edge) => {
    const thickness = randomInt(38, 62, random);
    if (edge === "top") {
      return [
        { x: 0, y: 0 },
        { x: WIDTH, y: 0 },
        { x: WIDTH, y: thickness + randomInt(-8, 8, random) },
        { x: Math.round(WIDTH * 0.66), y: thickness + randomInt(-10, 10, random) },
        { x: Math.round(WIDTH * 0.34), y: thickness + randomInt(-10, 10, random) },
        { x: 0, y: thickness + randomInt(-8, 8, random) },
      ];
    }
    if (edge === "bottom") {
      return [
        { x: 0, y: HEIGHT },
        { x: WIDTH, y: HEIGHT },
        { x: WIDTH, y: HEIGHT - thickness + randomInt(-8, 8, random) },
        { x: Math.round(WIDTH * 0.62), y: HEIGHT - thickness + randomInt(-10, 10, random) },
        { x: Math.round(WIDTH * 0.28), y: HEIGHT - thickness + randomInt(-10, 10, random) },
        { x: 0, y: HEIGHT - thickness + randomInt(-8, 8, random) },
      ];
    }
    if (edge === "left") {
      return rectanglePolygon(0, 0, thickness, HEIGHT);
    }
    return rectanglePolygon(WIDTH - thickness, 0, thickness, HEIGHT);
  });
}

function buildMosaicNaturalBoundaries(usedEdges, random) {
  const availableEdges = ["top", "right", "bottom", "left"].filter(
    (edge) => !usedEdges.includes(edge),
  );
  return availableEdges.map((edge) => {
    const jitter = () => randomInt(-10, 10, random);
    if (edge === "left") {
      return [
        { x: 0, y: 0 },
        { x: 0, y: HEIGHT },
        { x: 92 + jitter(), y: HEIGHT },
        { x: 66 + jitter(), y: 620 },
        { x: 118 + jitter(), y: 470 },
        { x: 72 + jitter(), y: 300 },
        { x: 132 + jitter(), y: 145 },
        { x: 104 + jitter(), y: 0 },
      ];
    }
    if (edge === "right") {
      return [
        { x: WIDTH, y: 0 },
        { x: WIDTH, y: HEIGHT },
        { x: 884 + jitter(), y: HEIGHT },
        { x: 906 + jitter(), y: 610 },
        { x: 858 + jitter(), y: 455 },
        { x: 914 + jitter(), y: 285 },
        { x: 870 + jitter(), y: 120 },
        { x: 898 + jitter(), y: 0 },
      ];
    }
    if (edge === "bottom") {
      return [
        { x: 0, y: HEIGHT },
        { x: WIDTH, y: HEIGHT },
        { x: WIDTH, y: 682 + jitter() },
        { x: 835, y: 646 + jitter() },
        { x: 650, y: 696 + jitter() },
        { x: 470, y: 660 + jitter() },
        { x: 285, y: 704 + jitter() },
        { x: 120, y: 664 + jitter() },
        { x: 0, y: 688 + jitter() },
      ];
    }
    return [
      { x: 0, y: 0 },
      { x: WIDTH, y: 0 },
      { x: WIDTH, y: 86 + jitter() },
      { x: 800, y: 116 + jitter() },
      { x: 620, y: 72 + jitter() },
      { x: 430, y: 126 + jitter() },
      { x: 220, y: 78 + jitter() },
      { x: 0, y: 102 + jitter() },
    ];
  });
}

function buildAnonymousWaterGeometry({
  random,
  routePolygon,
  waterNaturalnessProfile,
  connectivityBlueprint,
  broadRiverControlFractions = null,
  internalHydrologyProfile = null,
  coarseHydrologyProfile = null,
}) {
  if (replacementGeometryInput?.waterProjection) {
    const projection = replacementGeometryInput.waterProjection;
    const { projectionSha256, ...payload } = projection;
    assert(crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex") === projectionSha256,
      "measured water projection bytes do not match identity");
    const throughChannel = projection.schemaVersion === "measured-joint-through-channel-projection-proposal-v1";
    assert((projection.schemaVersion === "measured-single-channel-game-projection-proposal-v2" || throughChannel) &&
      projection.outputBoundary.worldFactsQualified === false && projection.outputBoundary.trainingAllowed === false &&
      projection.candidateId === V7_SLOT_CONTEXT.assignment.candidateId &&
      projection.canvas.width === WIDTH && projection.canvas.height === HEIGHT &&
      connectivityBlueprint.hydrologyGraph.projectionSha256 === projectionSha256,
      "measured water projection does not bind this unpublished connectivity");
    const channel = projection.edges[0];
    const ports = connectivityBlueprint.anonymousTrainingCoordinateProjection.waterPlan.externalWaterPorts;
    assert(throughChannel ? (ports.length === 2 && ports[0].boundarySide === "west" && ports[0].flowRole === "upstream_inlet" &&
      ports[1].boundarySide === "north" && ports[1].flowRole === "downstream_outlet" &&
      projection.regionId === connectivityBlueprint.currentRegion.regionId &&
      projection.outputBoundary.countsAsAdditionalSample === false) : ports.length === 1,
    "measured water projection ports do not match its source topology");
    return { centerline: structuredClone(channel.centerline), waterHalfWidths: structuredClone(channel.halfWidths),
      branchCenterlines: [], branchHalfWidths: [], waterPolygons: structuredClone(projection.waterPolygons),
      shorelinePolygons: structuredClone(projection.shorelinePolygons), naturalnessAudit: projection.audit.naturalness,
      corridorShapeAudit: projection.audit.corridor,
      internalHydrologyProfile: { family: throughChannel ? "measured_through_channel_projection_v1" : "measured_single_channel_projection_v1",
        internalNetworkConnectionMode: throughChannel ? "measured_external_inlet_to_external_outlet" : "internal_supported_channel_to_measured_outlet",
        sourceGraphIdentity: projection.sourceGraphIdentity },
      internalHydrologyAudit: { passed: true, scope: "verified_source_chain_contraction_only", sourceGraphIdentity: projection.sourceGraphIdentity },
      lateralContinuationAudit: null, coarseHydrologyProfile: null, mainChannelSelection: { projectionSha256 },
      usedEdges: ports.map(p => boundarySideToCanvasEdge(p.boundarySide)), connectivityPorts: { externalWaterPortIds: ports.map(p => p.edgePortId),
        upstreamPortId: throughChannel ? ports[0].edgePortId : null, downstreamPortId: ports.at(-1).edgePortId, boundarySides: ports.map(p => p.boundarySide),
        boundaryWaterDirectionInvented: false } };
  }
  const waterPlan =
    connectivityBlueprint.anonymousTrainingCoordinateProjection
      ?.waterPlan;
  const usedEdges = waterPlan?.externalWaterPorts?.map(
    (port) => port.boundarySide,
  ) ?? [];
  assert(
    waterPlan &&
      Array.isArray(waterPlan.externalWaterPorts) &&
      waterPlan.externalWaterPorts.length === 2 &&
      waterPlan.externalWaterPorts.some(
        (port) => port.boundarySide === "north" &&
          port.flowRole === "upstream_inlet",
      ) &&
      waterPlan.externalWaterPorts.some(
        (port) => port.boundarySide === "south" &&
          port.flowRole === "downstream_outlet",
      ) &&
      waterPlan.lateralBoundaryContinuationRequired === false &&
      waterPlan.boundaryWaterDirectionInvented === false,
    "current regional water plan is missing its contracted upstream inlet or downstream outlet",
  );
  assert(
    internalHydrologyProfile?.family ===
      MEASUREMENT_DRIVEN_INTERNAL_HYDROLOGY_FAMILY &&
      internalHydrologyProfile
        .connectivityPortsAreBoundaryConstraintsOnly === true &&
      internalHydrologyProfile
        .singleBroadCenterlineIsOnlyInternalHydrology === false,
    "measurement-derived anonymous internal hydrology profile is missing",
  );
  if (coarseHydrologyProfile) {
    assert(
      coarseHydrologyProfile.family ===
        COARSE_HYDROLOGY_MAIN_CHANNEL_FAMILY &&
        coarseHydrologyProfile.identityBoundary
          ?.connectivityPortsAreBoundaryConstraintsOnly === true &&
        coarseHydrologyProfile.identityBoundary
          ?.exactD8GeometryCarriedForward === false,
      "coarse hydrology main-channel profile crossed the anonymous geometry boundary",
    );
  }
  const rawWaterHalfWidths = coarseHydrologyProfile
    ? buildMeasurementDerivedNetworkHalfWidths({
        pointCount:
          COARSE_HYDROLOGY_CENTERLINE_POINT_COUNT,
        startHalfWidth: waterPlan.startHalfWidth,
        endHalfWidth: waterPlan.endHalfWidth,
        coarseHydrologyProfile,
      })
    : buildNaturalWaterHalfWidths(
        NATURAL_WATER_CENTERLINE_POINT_COUNT,
        random,
        {
          startHalfWidth: waterPlan.startHalfWidth,
          endHalfWidth: waterPlan.endHalfWidth,
        },
      );
  const waterHalfWidths =
    internalHydrologyProfile.internalNetworkConnectionMode ===
    "two_separated_interior_headwater_tributaries_to_main_channel"
      ? rawWaterHalfWidths.map((value) =>
          Math.max(12, Math.round(value * 0.58)),
        )
      : rawWaterHalfWidths;
  const naturalWater = coarseHydrologyProfile
    ? buildMeasurementDerivedAnonymousMainChannel({
        start: structuredClone(waterPlan.start),
        end: structuredClone(waterPlan.end),
        width: WIDTH,
        height: HEIGHT,
        coarseHydrologyProfile,
        waterNaturalnessProfile,
        corridorHalfWidths: waterHalfWidths,
      })
    : buildNaturalAnonymousWaterCenterline({
        start: structuredClone(waterPlan.start),
        end: structuredClone(waterPlan.end),
        random,
        width: WIDTH,
        height: HEIGHT,
        profile: waterNaturalnessProfile,
        interiorBias: {
          x:
            internalHydrologyProfile.branchSide === "west"
              ? -72
              : 72,
          y: 0,
        },
        broadRiverMode: true,
        broadRiverControlFractions,
        preferredSinuosity:
          waterNaturalnessProfile.anonymousGenerationEnvelope
            .minimumSinuosity + 0.08,
        corridorHalfWidths: waterHalfWidths,
      });
  const centerline = naturalWater.points;
  const primaryWaterPolygons = buildVariableWidthCorridorPolygons(
    centerline,
    waterHalfWidths,
    WIDTH,
    HEIGHT,
  );
  const internalHydrology =
    buildMeasurementDerivedInternalHydrology({
      centerline,
      waterHalfWidths,
      waterNaturalnessProfile,
      internalHydrologyProfile,
      coarseHydrologyProfile,
    });
  const waterPolygons = [
    ...primaryWaterPolygons,
    ...internalHydrology.waterPolygons,
  ];
  const corridorShapeAudit = auditAnonymousWaterCorridorShape(
    centerline,
    waterHalfWidths,
  );
  assert(
    corridorShapeAudit.passed,
    `anonymous water corridor shape is invalid: ${JSON.stringify(
      corridorShapeAudit,
    )}`,
  );
  if (routePolygon) {
    assert(
      !waterPolygons.some((polygon) =>
        polygonsOverlap(routePolygon, polygon),
      ),
      "anonymous water geometry conflicts with the route; a new slot seed is required",
    );
  }
  assert(
    pointsEqual(centerline[0], waterPlan.start) &&
      pointsEqual(centerline.at(-1), waterPlan.end),
    "anonymous water centerline does not bind the current internal water plan",
  );
  const shorelinePolygons = [
    ...buildVariableWidthCorridorPolygons(
      centerline,
      waterHalfWidths.map((value) => value + 14),
      WIDTH,
      HEIGHT,
    ),
    ...internalHydrology.shorelinePolygons,
  ];
  return {
    centerline,
    waterHalfWidths,
    branchCenterlines: internalHydrology.branchCenterlines,
    branchHalfWidths: internalHydrology.branchHalfWidths,
    waterPolygons,
    shorelinePolygons,
    naturalnessAudit: naturalWater.audit,
    corridorShapeAudit,
    internalHydrologyProfile,
    internalHydrologyAudit: internalHydrology.audit,
    lateralContinuationAudit: null,
    coarseHydrologyProfile,
    mainChannelSelection: naturalWater.selection ?? null,
    usedEdges,
    connectivityPorts: {
      externalWaterPortIds: waterPlan.externalWaterPorts.map(
        (port) => port.edgePortId,
      ),
      upstreamPortId: waterPlan.externalWaterPorts.find(
        (port) => port.flowRole === "upstream_inlet",
      )?.edgePortId ?? null,
      downstreamPortId: waterPlan.externalWaterPorts.find(
        (port) => port.flowRole === "downstream_outlet",
      )?.edgePortId ?? null,
      boundarySides: usedEdges,
      boundaryWaterDirectionInvented: false,
    },
  };
}

function landscapeRequiresVisibleWater(type) {
  return /riparian|river|floodplain|swamp|marsh|pond|creek|stream|drainage|riverbank/.test(
    type,
  );
}

function landscapeTypeToEcosystem(type) {
  const mapping = {
    "seasonal-evergreen-semi-evergreen-forest":
      "seasonal_evergreen_or_semi_evergreen_forest",
    "lowland-evergreen-tropical-forest":
      "lowland_tropical_evergreen_forest",
    "moist-deciduous-teak-forest": "moist_deciduous_forest",
    "dry-dipterocarp-woodland":
      "dry_dipterocarp_forest_or_woodland",
    "bamboo-grove": "bamboo_grove",
    "riparian-tropical-forest": "riparian_forest",
    "monsoon-grassland": "monsoon_grassland",
    "river-floodplain": "river_floodplain",
    "freshwater-swamp": "freshwater_swamp",
    "reed-marsh": "reed_marsh",
    "limestone-foothill": "limestone_foothill",
    "forested-low-mountain": "forested_low_mountain",
  };
  return mapping[type] ?? type.replaceAll("-", "_");
}

function terrain(sourceId, kind, polygon) {
  return { sourceId, kind, polygon };
}

function irregularEllipsePolygon(
  centerX,
  centerY,
  radiusX,
  radiusY,
  steps,
  random,
) {
  const points = [];
  for (let index = 0; index < steps; index += 1) {
    const angle = (Math.PI * 2 * index) / steps;
    const irregularity = 0.86 + random() * 0.25;
    points.push({
      x: clamp(
        Math.round(centerX + Math.cos(angle) * radiusX * irregularity),
        0,
        WIDTH,
      ),
      y: clamp(
        Math.round(centerY + Math.sin(angle) * radiusY * irregularity),
        0,
        HEIGHT,
      ),
    });
  }
  return points;
}



function canonicalSha256(value) {
  return sha256(Buffer.from(JSON.stringify(value)));
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
}

const corridorAssert = (ok, message) => { if (!ok) throw new Error(message); };

// Legacy layout controls can still explain terrain/object/path placement, but
// must not describe a substituted measured water surface as an eight-band one.
export function describeMeasuredWaterDerivation({ base, projection }) {
  if (!projection) return base;
  const { projectionSha256, ...payload } = projection;
  corridorAssert(crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex") === projectionSha256,
    "measured water derivation projection identity mismatch");
  corridorAssert(["measured-single-channel-game-projection-proposal-v2", "measured-joint-upstream-water-projection-proposal-v1",
    "measured-joint-through-channel-projection-proposal-v1"].includes(projection.schemaVersion),
    "unsupported measured water derivation schema");
  const oldKeys = ["methodId", "macroTopologySource", "waterControlProfileSelectionByte", "waterControlProfileIndex",
    "internalHydrologyFamily", "internalHydrologyProfileSha256", "coarseHydrologyMainChannelFamily",
    "coarseHydrologyMainChannelProfileSha256", "coarseHydrologyMainChannelSource", "internalHydrologySelectionByte", "floodplainBasinSelectionByte"];
  const result = { ...base };
  for (const key of oldKeys) delete result[key];
  return { ...result, methodId: "bound_measured_water_with_existing_non_water_layout_v1",
    macroTopologySource: "measured_supported_channel_and_bound_anonymous_projection",
    baseLayoutProvenance: { role: "retained_layout_selection_context_not_active_water_surface",
      ...Object.fromEntries(oldKeys.filter(k => Object.hasOwn(base, k)).map(k => [k, structuredClone(base[k])])) },
    activeWaterGeometry: { schemaVersion: projection.schemaVersion, projectionSha256,
      sourceGraphIdentity: projection.sourceGraphIdentity, sourcePairingIdentity: projection.sourcePairingIdentity,
      jointProjectionSha256: projection.jointProjectionSha256 ?? null,
      waterPolygonsSha256: crypto.createHash("sha256").update(JSON.stringify(projection.waterPolygons)).digest("hex"),
      shorelinePolygonsSha256: crypto.createHash("sha256").update(JSON.stringify(projection.shorelinePolygons)).digest("hex"),
      exactSourceGeometryCopied: false, worldFactsQualified: false, trainingAllowed: false } };
}

