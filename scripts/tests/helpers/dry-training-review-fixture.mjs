import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { bind, writeExclusive } from "../../run-ai-painter-mvp256-dry-v24-training.mjs"

export function verifyInactiveV26Base({root, parent, programs, buildBasePackage, version}) {
  const {policy, policyBinding} = v26PreflightFixture(root, parent, programs)
  const programBindings = Object.fromEntries(Object.entries(programs).map(([role, logical]) => [role, bind(root, logical)]))
  const base = buildBasePackage({policy, parent, policyBinding, programBindings,
    runId: version + "-fixture-run", packageId: version + "-fixture-package",
    outputRoot: ".runtime/ai-painter/stage4-mvp256-dry-" + version + "-executions/fixture"})
  assert.equal(base.trainingAllowed, false)
  assert.equal("trainingTicket" in base, false)
  assert.deepEqual(base.programBindings, programBindings)
  assert.deepEqual(base.programBindings.reconciliation, bind(root, programs.reconciliation))
}

export function v26PreflightFixture(root, parent, programs) {
  const binding = name => ({ path: `fixture/${name}`, sha256: "a".repeat(64) })
  return {
    root, registryRevision: 1, registrySha256: "b".repeat(64), parent,
    policyBinding: binding("policy"),
    policy: {
      predecessorCandidate: binding("parent"), cpuAcceptance: binding("cpu"),
      predecessorReviewTerminal: binding("prior-review"),
    },
    programBindings: Object.fromEntries(Object.keys(programs).map(role => [role, binding(role)])),
  }
}

export async function verifyReviewCommandSequence(root, runReviewPipeline, programs, runId, packageId) {
  fs.mkdirSync(path.join(root, "run"))
  const evidence = name => writeExclusive(root, `run/${name}.json`, { fixture: true })
  const terminalBinding = evidence("training")
  const compared = evidence("comparison")
  const audit = evidence("audit")
  const end = evidence("end")
  const status = "dry_single_world_review_failed_closed"
  const replies = [compared, { report: audit }, { status, terminal: end }]
  const calls = []
  const result = await runReviewPipeline({
    root, terminalBinding, outputRoot: "run", runId, packageId, programBindings: {},
    command: async ({ file, root: cwd, args }) => {
      const stdout = JSON.stringify(replies[calls.length])
      calls.push({ file, cwd, args })
      return { stdout }
    },
  })
  assert.equal(result.status, status)
  assert.deepEqual(calls, [
    {
      file: path.resolve(root, "ml/ai-painter/.venv/Scripts/python.exe"), cwd: root,
      args: ["-B", path.resolve(root, programs.cpuReview), "--terminal", terminalBinding.path,
        "--sha256", terminalBinding.sha256, "--execute"],
    },
    {
      file: process.execPath, cwd: root,
      args: [path.resolve(root, programs.independentAudit), "--execute", compared.path, compared.sha256],
    },
    {
      file: process.execPath, cwd: root,
      args: [path.resolve(root, programs.reconciliation), "--execute", audit.path, audit.sha256],
    },
  ])
}
