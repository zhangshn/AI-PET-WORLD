import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"

export function currentProcessStartIdentity() {
  if (process.platform === "win32") {
    const script = [
      "$ErrorActionPreference='Stop'",
      `$p=Get-CimInstance -ClassName Win32_Process -Filter \"ProcessId = ${process.pid}\" -ErrorAction Stop`,
      "if ($null -eq $p) { exit 3 }",
      "$p.CreationDate.ToUniversalTime().ToString('o')",
    ].join("; ")
    const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 10_000,
    })
    assert.equal(result.status, 0, String(result.stderr))
    return `${process.pid}:${String(result.stdout).replace(/^\uFEFF/u, "").trim()}`
  }
  const result = spawnSync("ps", ["-o", "lstart=", "-p", String(process.pid)], {
    encoding: "utf8",
    timeout: 10_000,
  })
  assert.equal(result.status, 0, String(result.stderr))
  return `${process.pid}:${String(result.stdout).trim()}`
}
