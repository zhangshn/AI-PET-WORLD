import assert from "node:assert/strict"

export function parseReviewOptions(values) {
  const options = new Map()
  for (let index = 0; index < values.length; index += 2) {
    const option = values[index]
    const value = values[index + 1]
    assert.ok(option?.startsWith("--") && option.length > 2, "invalid argument")
    assert.ok(value && !value.startsWith("--"), `missing value for ${option}`)
    options.set(option.slice(2), value)
  }
  return options
}

export function parseAuthorizationOptions(values) {
  const options = {}
  for (let index = 0; index < values.length; index += 2) {
    const option = values[index]
    if (!option?.startsWith("--") || option.length === 2 || index + 1 >= values.length) {
      throw new Error("invalid arguments")
    }
    const name = option.slice(2).replaceAll("-", "_").replace(/_([a-z])/gu, (_, letter) => letter.toUpperCase())
    options[name] = values[index + 1]
  }
  return options
}
