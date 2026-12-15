// FAO-56 chapter 3, equations 24, 25 and 34. Geometric day length at the
// source latitude, independent of observed sunshine, cloud or terrain shade.
/** @param {number} latitude @param {string} dateUtc */
export function astronomicalDaylightHours(latitude, dateUtc) {
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90) throw new RangeError("invalid daylight latitude")
  if (typeof dateUtc !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateUtc)) throw new RangeError("invalid daylight date")
  const day = new Date(dateUtc + "T00:00:00Z")
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== dateUtc) throw new RangeError("invalid daylight date")
  const startOfYear = Date.parse(dateUtc.slice(0, 4) + "-01-01T00:00:00Z")
  const ordinal = (day.getTime() - startOfYear) / 86400000 + 1
  const latitudeRadians = latitude * Math.PI / 180
  const declination = 0.409 * Math.sin(2 * Math.PI * ordinal / 365 - 1.39)
  const cosine = -Math.tan(latitudeRadians) * Math.tan(declination)
  return (24 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, cosine)))
}
