import { createHash } from "node:crypto";

// The original PoC hashes source keys in UTF-16 order. Visual requests use localeCompare.
function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }

  return JSON.stringify(value);
}

export function hashPocSourceInput(input) {
  const clone = structuredClone(input);
  clone.inputPayloadHash = "";
  return createHash("sha256").update(stableStringify(clone)).digest("hex");
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonicalize(entry)]),
    );
  }
  return value;
}

export function hashVisualInput(input) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize({ ...input, inputPayloadHash: "" })))
    .digest("hex");
}

export function visualEntityFromWorldEntity(entity) {
  return {
    entityId: entity.entityId,
    entityType: entity.entityType,
    stage: entity.lifecycle.stage,
    tileX: entity.tileX,
    tileY: entity.tileY,
    widthTiles: entity.widthTiles,
    heightTiles: entity.heightTiles,
    blocksMovement: entity.collision.blocksMovement,
    sourceRuleId: entity.sourceRuleId,
  };
}
