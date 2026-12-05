import {spawnSync} from 'node:child_process'

export function runSmokeCommand(root, environment, command, args, timeout, allowFailure = false) {
  const result = spawnSync(command, args, {
    cwd: root, env: environment, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    windowsHide: true, timeout,
  })
  if (!allowFailure && (result.error || result.status !== 0)) {
    throw result.error ?? new Error(`${command} exited ${result.status}: ${result.stderr || result.stdout}`)
  }
  return result
}

export function selectSmokePython(root, resolveProjectPath) {
  const configured = process.env.AI_PAINTER_PYTHON?.trim()
  const candidates = configured ? [configured] : process.platform === 'win32'
    ? ['ml/ai-painter/.venv/Scripts/python.exe', 'python']
    : ['ml/ai-painter/.venv/bin/python', 'python3', 'python']
  for (const candidate of candidates) {
    if (candidate === 'python' || candidate === 'python3') return candidate
    try {
      return resolveProjectPath(root, candidate, {mustExist: true, kind: 'file'})
    } catch {
      // Paths use the caller's project-boundary checks. Try the next configured candidate.
    }
  }
  throw new Error('ai_painter_python_runtime_unavailable_for_host')
}
