import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { bind, boundJson, persist, projectFile } from './diagnostic-shadow-evidence.mjs'

// A failed query or close cannot produce a usable ledger record.
export function readDiagnosticPhaseRecord(executionRoot, packageIdentity, phase) {
  const db = new DatabaseSync(path.join(executionRoot, 'execution.sqlite'), { readOnly: true })
  const errors = []
  let record
  try {
    const rows = db.prepare('SELECT logical_path, sha256 FROM artifacts WHERE package_identity=? AND phase=?').all(packageIdentity, phase)
    assert.equal(rows.length, 1, `one ${phase} ledger artifact required`)
    record = rows[0]
  } catch (error) {
    errors.push(error)
  } finally {
    try { db.close() } catch (error) { errors.push(error) }
  }
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1) {
    throw new AggregateError(errors, `Diagnostic phase query and close failed: ${errors.map(error => error instanceof Error ? error.message : String(error)).join('; ')}`, { cause: errors[0] })
  }
  return record
}

export const DIAGNOSTIC_PHASES = Object.freeze(['preflight', 'execute', 'validate', 'review', 'adjudicate', 'finalize'])

export function diagnosticPhasePath(context, phase) {
  return `${context.outputRoot}/${phase}.json`
}

function readPhaseArtifact(context, phase, requirePassed) {
  assert(DIAGNOSTIC_PHASES.includes(phase), 'unknown phase')
  const record = readDiagnosticPhaseRecord(context.executionRoot, context.packageIdentity, phase)
  assert.equal(record.logical_path, `phase-evidence/${phase}-attempt-0.json`)
  const bytes = fs.readFileSync(path.join(context.executionRoot, record.logical_path))
  assert.equal(createHash('sha256').update(bytes).digest('hex'), record.sha256, 'phase evidence differs from SQLite ledger')
  const envelope = JSON.parse(bytes)
  if (requirePassed) assert.equal(envelope.result?.status, 'passed', 'upstream phase did not pass')
  const binding = envelope.result?.artifact
  assert.equal(binding?.path, diagnosticPhasePath(context, phase))
  return boundJson(context.projectRoot, binding)
}

export function loadDiagnosticPhase(context, phase) {
  return readPhaseArtifact(context, phase, false)
}

export function loadPassedDiagnosticPhase(context, phase) {
  return readPhaseArtifact(context, phase, true)
}

// These phase builders use each adapter's lifecycle wrapper, including its deadline and failure recording.
export function createDiagnosticReplayPhase({ phase, worker, runProcess, inputFlag, timeoutMs, remainingMilliseconds }) {
  assert(['--source', '--request'].includes(inputFlag), 'unknown diagnostic worker input')
  return context => phase(context, async request => {
    const root = context.projectRoot
    const executable = projectFile(root, 'ml/ai-painter/.venv/Scripts/python.exe')
    const input = inputFlag === '--source'
      ? request.sourceResult
      : bind(root, `${context.outputRoot}/diagnostic-request.json`)
    const args = [worker, inputFlag, input.path, `${inputFlag}-sha256`, input.sha256]
    const timeout = Math.min(timeoutMs, remainingMilliseconds(context, request))
    const { stdout } = await runProcess(root, executable, args, timeout)
    const artifact = persist(root, diagnosticPhasePath(context, 'execute'), { replay: JSON.parse(stdout) })
    return { status: 'passed', artifact }
  })
}

export function createDiagnosticEvidenceReview(phase, loadPhase) {
  return context => phase(context, async () => {
    const summary = loadPhase(context, 'validate')
    const artifact = persist(context.projectRoot, diagnosticPhasePath(context, 'review'), {
      scope: 'diagnostic_evidence_review_not_visual_judge',
      summary,
      visualQualification: 'not_assessed',
      automaticRepairAllowed: false,
      originalImagesRetained: true,
    })
    return { status: 'passed', artifact }
  })
}
