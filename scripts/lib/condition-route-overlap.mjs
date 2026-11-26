import sharp from "sharp"

export async function measureRouteConditionOverlap(conditionPack, resolvePath) {
  async function readChannel(id) {
    const channel = conditionPack.channels?.find(entry => entry.id === id)
    if (!channel) throw new Error(`condition channel missing: ${id}`)
    return sharp(resolvePath(channel.path), { failOn: "error" }).greyscale().raw().toBuffer({ resolveWithObject: true })
  }

  const water = await readChannel("terrain_water")
  const route = await readChannel("terrain_path_ground")
  const collision = await readChannel("collision")
  return {
    counts: countRouteOverlap(water.data, route.data, collision.data),
    waterSizeMatches: water.info.width === route.info.width && water.info.height === route.info.height,
    collisionSizeMatches: collision.info.width === route.info.width && collision.info.height === route.info.height,
  }
}

export function countRouteOverlap(water, route, collision) {
  let pathPixels = 0
  let pathWaterOverlapPixels = 0
  let pathCollisionOverlapPixels = 0
  for (let index = 0; index < route.length; index += 1) {
    if (route[index] === 0) continue
    pathPixels += 1
    if (water[index] > 0) pathWaterOverlapPixels += 1
    if (collision[index] > 0) pathCollisionOverlapPixels += 1
  }
  return { pathPixels, pathWaterOverlapPixels, pathCollisionOverlapPixels }
}
