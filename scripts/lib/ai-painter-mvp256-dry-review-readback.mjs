import assert from 'node:assert/strict'

export function createDryReviewReadback({loadContext, bind, json, read, validateCompleted}) {
  async function validate(context) {
    const {root, plan, packageBinding} = loadContext(context)
    const terminal = bind(root, plan.outputRoot + '/worker-terminal.json')
    const body = json(root, terminal)
    validateCompleted(body, packageBinding, plan)
    for (const record of body.checkpoints) read(root, record.checkpoint)
    return {status: 'passed', workerTerminal: terminal}
  }

  async function adjudicate(context) {
    const {root, plan, packageBinding} = loadContext(context)
    const audit = bind(root, plan.outputRoot + '/dry-review/machine-audit.json')
    const body = json(root, audit)
    assert.deepEqual(body.executionPackage, packageBinding)
    assert.equal(body.formalStage4QualificationGranted, false)
    assert.equal(body.runtimePublicationGranted, false)
    return {status: 'passed', audit, decision: body.status}
  }

  return {validate, adjudicate}
}
