const clockOptions = {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
}
const shanghaiClock = new Intl.DateTimeFormat("sv-SE", clockOptions)
const chineseClock = new Intl.DateTimeFormat("zh-CN", clockOptions)

export function formatShanghaiTimestamp(value) {
  return shanghaiClock.format(new Date(value)).replace(" ", "T") + "+08:00"
}

export function formatShanghaiDisplayTime(value) {
  return chineseClock.format(new Date(value))
}
