// R1 creates a detached configuration. Later smoke runs overlay overrides and
// retain references to untouched entries and to nested replacement arrays.
export function mergeClonedConfig(base, patch) {
  if (Array.isArray(patch)) return structuredClone(patch)
  if (!patch || typeof patch !== "object") {
    return patch === undefined ? structuredClone(base) : patch
  }
  const result = base && typeof base === "object" && !Array.isArray(base) ? structuredClone(base) : {}
  for (const [key, value] of Object.entries(patch)) {
    const original = Object.hasOwn(result, key) ? result[key] : undefined
    setConfigValue(result, key, mergeClonedConfig(original, value))
  }
  return result
}

export function mergeConfigOverrides(base, patch) {
  if (Array.isArray(patch)) return [...patch]
  if (!patch || typeof patch !== "object") return patch
  const result = { ...(base ?? {}) }
  for (const [key, value] of Object.entries(patch)) {
    const original = Object.hasOwn(result, key) ? result[key] : undefined
    const replacement = value && typeof value === "object" && !Array.isArray(value)
      ? mergeConfigOverrides(original, value)
      : value
    setConfigValue(result, key, replacement)
  }
  return result
}

// JSON keys are data, including names inherited from Object.prototype.
function setConfigValue(result, key, value) {
  Object.defineProperty(result, key, { value, enumerable: true, writable: true, configurable: true })
}
