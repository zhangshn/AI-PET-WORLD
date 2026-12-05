import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {runInNewContext} from 'node:vm'
import ts from 'typescript'
import {startOwnedStopPolling} from '../lib/ai-painter-owned-stop-native-control-v1.mjs'

function ownerCallbacks(name) {
  const url = new URL('../lib/ai-painter-' + name + '-quality-owned-native-v1.mjs', import.meta.url)
  const tree = ts.createSourceFile(url.pathname, fs.readFileSync(url, 'utf8'), ts.ScriptTarget.Latest, true)
  const found = {}
  function visit(node) {
    if (ts.isCallExpression(node)) {
      if (node.expression.getText(tree) === 'startOwnedStopPolling') {
        assert.equal(found.start, undefined)
        found.start = node.getText(tree)
      }
      if (node.expression.getText(tree) === 'child.once' && node.arguments[0]?.text === 'close') {
        assert.equal(found.close, undefined)
        found.close = node.arguments[1].getText(tree)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  assert(found.start && found.close)
  return found
}

function fixture(real, {dispose, preparePending} = {}) {
  const active = new Map(), cancelled = [], calls = []
  const clock = {
    setInterval(fn, ms) { active.set(ms, fn); return ms },
    clearInterval(id) { cancelled.push(id); active.delete(id) },
    setTimeout(fn, ms) { active.set(ms, fn); return ms },
    clearTimeout(id) { cancelled.push(id); active.delete(id) },
  }
  const primary = new Error('existing failure')
  const context = {
    stopControl: {
      abortReason: () => null, preparePending: preparePending ?? (() => {}),
      dispose() { calls.push('dispose'); dispose?.() },
    },
    startOwnedStopPolling: options => startOwnedStopPolling(options, clock),
    stop(reason) { calls.push(reason) },
    operatorStopControl: {available: true, status: 'same_retained_call_control_active', callId: 'fixture-call'},
    primaryError: primary, closed: false, pending: '', settled: false, cpuInputs: null,
    finish() { calls.push('finish') },
  }
  context.stopPolling = runInNewContext(real.start, context)
  assert(active.has(100) && active.has(500))
  return {context, primary, calls, active, cancelled}
}

for (const name of ['decode1-entry-weight', 'ecology-decode1', 'ecology', 'ecology-terrain-detail', 'object-support-structure']) {
  const callbacks = ownerCallbacks(name)
  test(name + ' stop preparation preserves rejection and releases its deadline', async () => {
    for (const rejected of [Error('x'.repeat(600)), 'string failure', null, undefined]) {
      let attempts = 0
      const f = fixture(callbacks, {preparePending() { attempts++; throw rejected }})
      f.active.get(500)()
      f.active.get(500)()
      await new Promise(resolve => setImmediate(resolve))
      assert.equal(attempts, 1)
      assert.equal(f.context.operatorStopControl.lastPrepareError, String(rejected?.message ?? rejected).slice(0, 256))
      assert.equal(f.context.operatorStopControl.callId, 'fixture-call')
      assert.equal(f.context.operatorStopControl.available, true)
      assert.equal(f.context.primaryError, f.primary)
      assert(!f.active.has(2000))
      f.active.get(500)()
      await new Promise(resolve => setImmediate(resolve))
      assert.equal(attempts, 2)
    }
    const f = fixture(callbacks)
    f.active.get(500)()
    await new Promise(resolve => setImmediate(resolve))
    assert(!f.active.has(2000))
    assert(!Object.hasOwn(f.context.operatorStopControl, 'lastPrepareError'))
  })
  for (const event of ['deadline', 'close']) {
    function trigger(f) {
      f.active.get(500)()
      if (event === 'deadline') f.active.get(2000)()
      else runInNewContext('(' + callbacks.close + ')()', f.context)
      assert.equal(f.context.primaryError, f.primary)
      assert.equal(f.context.operatorStopControl.callId, 'fixture-call')
      assert.equal(f.calls.filter(call => call === 'dispose').length, 1)
      assert(!f.active.has(100) && !f.active.has(500))
      if (event === 'deadline') {
        assert.equal(f.context.operatorStopControl.available, false)
        assert.equal(f.context.operatorStopControl.status, 'unavailable_prepare_deadline')
        assert(!f.calls.includes('finish'))
      } else {
        assert.equal(f.context.closed, true)
        assert(f.calls.includes('finish') && !f.active.has(2000))
      }
    }
    test(name + ' ' + event + ' disposes normally', () => {
      const f = fixture(callbacks)
      trigger(f)
      assert(!Object.hasOwn(f.context.operatorStopControl, 'disposeError'))
    })
    test(name + ' ' + event + ' retains bounded secondary failure and stops both timers', () => {
      for (const thrown of [Error('x'.repeat(600)), 'string failure', null, undefined]) {
        const f = fixture(callbacks, {dispose() { throw thrown }})
        trigger(f)
        assert.equal(f.context.operatorStopControl.disposeError, String(thrown?.message ?? thrown).slice(0, 256))
      }
    })
  }
}
