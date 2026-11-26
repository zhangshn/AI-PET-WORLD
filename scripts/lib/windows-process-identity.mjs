import fs from "node:fs"
import path from "node:path"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"

// Shared read-only query. Importing this module never queries or launches a process.
export function processIdentity(pid) {
  assert.ok(Number.isSafeInteger(pid) && pid > 0)
  const command = `$p=Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}'; if($null -eq $p){exit 3}; [string]$p.ProcessId+':'+$p.CreationDate.ToUniversalTime().ToString('o')`
  return execFileSync("powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", command],
    { encoding: "utf8", windowsHide: true, timeout: 10_000 }).trim()
}

// Qualification hosts also bind their actual invocation, policy and accounting budget.
export function createQualificationProcessIdentity({ requireDeadline, entryFile, policy, hash }) {
  const SELF = entryFile;
  return function processIdentity(accounting,deadline){
  requireDeadline(deadline);const command="$p=Get-CimInstance Win32_Process -Filter 'ProcessId = "+process.pid+"'; @{pid=$p.ProcessId;created=$p.CreationDate.ToUniversalTime().ToString('o');executable=$p.ExecutablePath;command=$p.CommandLine}|ConvertTo-Json -Compress";
  const raw=execFileSync('powershell.exe',['-NoProfile','-Command',command],{encoding:'utf8',windowsHide:true,timeout:Math.max(1,Math.min(3000,deadline-Date.now())),maxBuffer:8192});
  accounting.external(Buffer.byteLength(raw));const value=JSON.parse(raw);assert.equal(value.pid,process.pid);
  assert.equal(path.resolve(value.executable),path.resolve(process.execPath));assert.equal(path.resolve(process.argv[1]),SELF);
  assert(value.created&&value.command.toLowerCase().includes(path.basename(SELF).toLowerCase()));
  assert(value.command.includes(policy().sha256),'OS command does not bind this policy invocation');
  return {processId:process.pid,processStartIdentity:process.pid+':'+value.created,creationTimeUtc:value.created,
    executable:{path:process.execPath,sha256:hash(fs.readFileSync(process.execPath))},commandSha256:hash(Buffer.from(value.command))};
};
}
