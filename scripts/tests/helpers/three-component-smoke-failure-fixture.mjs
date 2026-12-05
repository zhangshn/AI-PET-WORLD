function manifest(roleId, outputHash, predecessor = null) {
  return {
    status: "component_smoke_training_completed",
    roleId,
    epochCount: 30,
    metrics: Array.from({ length: 30 }, (_, index) => ({ trainingCompositeLoss: 10 - index / 10 })),
    modelStateHashes: { weightsChanged: true },
    outputIdentity: { sha256: outputHash },
    predecessorConsumption: predecessor,
  }
}

export function makeThreeComponentSmokeFailureFixture() {
  const terrain = manifest("terrain_route_hydrology_spatial_realization", "terrain")
  const object = manifest("per_class_object_semantic_realization", "object", {
    roleId: terrain.roleId,
    outputIdentitySha256: "terrain",
  })
  const final = manifest("global_visual_harmonization_and_native_complete_rgb_decode", "final", {
    roleId: object.roleId,
    outputIdentitySha256: "object",
  })
  const reviews = [1, 5, 10, 20, 30].map(epoch => ({
    epoch,
    professionalAesthetic: { passed: true },
    conditionAlignment: { passed: false },
    issueCodes: [
      "condition_terrain_water_spatial_distribution_mismatch",
      "condition_terrain_path_ground_coverage_mismatch",
      ...["footprints", "tree", "rock", "vegetation"].map(name => `condition_object_${name}_reference_semantic_mismatch`),
    ],
  }))
  return { manifests: [terrain, object, final], review: { reviews } }
}
