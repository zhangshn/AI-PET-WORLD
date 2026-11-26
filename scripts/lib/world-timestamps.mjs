const shanghaiClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
})

export function formatShanghaiTimestamp(value) {
  return shanghaiClock.format(new Date(value)).replace(" ", "T") + "+08:00"
}
