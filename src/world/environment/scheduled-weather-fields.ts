import schedule from "../../../data/ai-painter/system-governance/sakaerat-scheduled-weather-runtime-v5.json" with { type: "json" }
import policy from "../../../data/ai-painter/system-governance/mvp-natural-world-weather-policy-v5.json" with { type: "json" }

// Publish only field definitions from the policy paired with this world's schedule.
export const scheduledWeatherPolicyPath = schedule.policyPath

export function getScheduledWeatherFields() {
  if (policy.scopeId !== schedule.requiredCapabilityScope ||
      policy.identity.worldId !== schedule.identity.worldId ||
      policy.identity.regionId !== schedule.identity.regionId ||
      policy.executionPolicyRef.version !== schedule.version ||
      scheduledWeatherPolicyPath !== "data/ai-painter/system-governance/mvp-natural-world-weather-policy-v5.json") {
    throw new Error("scheduled_weather_dictionary_policy_mismatch")
  }
  return policy.domainFields.map(({ fieldId, dataType, unit, constraints, missingPolicy }) => ({
    fieldId, dataType, unit, constraints, missingPolicy,
  }))
}
