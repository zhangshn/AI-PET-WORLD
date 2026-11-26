import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

export const DIAGNOSTIC_BUDGET_SOURCE = "scripts/lib/diagnostic-shadow-budget.mjs";

const exec = promisify(execFile);

export function createDiagnosticProcessRunner({ timeoutMs, maxOutputBytes }) {
  return async function runProcess(root, executable, args, timeout = timeoutMs) {
    const { stdout, stderr } = await exec(executable, args, {
      cwd: root, timeout, windowsHide: true, maxBuffer: maxOutputBytes,
      env: {
        ...process.env, CUDA_VISIBLE_DEVICES: "", PYTHONIOENCODING: "utf-8",
        PYTHONUNBUFFERED: "1", PYTHONDONTWRITEBYTECODE: "1",
        PYTHONPATH: [path.join(root, "ml/ai-painter/src"), path.join(root, "ml/ai-painter/scripts")].join(path.delimiter),
      },
    });
    return { stdout, stderr };
  };
}

// Preserve the diagnostics' existing direct-file accounting scope and limits.
export function remainingDiagnosticMilliseconds(context, request, projectFile) {
  const start = JSON.parse(fs.readFileSync(projectFile(context.projectRoot, `${context.outputRoot}/started.json`)));
  assert.equal(start.runId, request.identity);
  const elapsed = Date.now() - Date.parse(start.startedAtUtc);
  assert(Number.isFinite(elapsed) && elapsed >= 0, "invalid run clock");
  const remaining = request.limits.wallSeconds * 1000 - elapsed;
  assert(remaining > 0, "diagnostic wall-time budget exceeded");
  const directory = projectFile(context.projectRoot, context.outputRoot);
  const total = fs.readdirSync(directory, { withFileTypes: true }).filter(e => e.isFile())
    .reduce((sum, e) => sum + fs.statSync(path.join(directory, e.name)).size, 0);
  assert(total <= request.limits.maxOutputMiB * 2 ** 20, "diagnostic output budget exceeded");
  return Math.max(1, Math.floor(remaining));
}
