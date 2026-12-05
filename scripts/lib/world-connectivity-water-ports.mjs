// Read the three approved connections for the V7 measurement window.
export function readBoundaryWaterPorts(blueprint) {
  const regionId = blueprint.currentRegion?.regionId
  if (typeof regionId !== "string" || !regionId.trim()) {
    throw new Error("current region identity is missing")
  }
  const ports = (blueprint.edgePorts ?? []).filter(port =>
    port.regionId === regionId && port.kind === "watercourse" && port.boundaryPosition)
  const upstream = ports.find(port => port.role === "upstream_inlet")
  const downstream = ports.find(port => port.role === "downstream_outlet")
  const lateral = ports.find(port => port.role === "shared_channel_side")
  if (upstream?.boundarySide !== "north" || downstream?.boundarySide !== "south" || lateral?.boundarySide !== "east") {
    throw new Error("approved water connectivity boundary ports are missing")
  }
  return {
    upstream: structuredClone(upstream.boundaryPosition),
    downstream: structuredClone(downstream.boundaryPosition),
    lateral: structuredClone(lateral.boundaryPosition),
  }
}
