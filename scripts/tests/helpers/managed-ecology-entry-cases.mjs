import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

export function checkRejectedPlanChanges(fixture, validate, specification, bound) {
  const changes = [
    input => { input.plan.schema = 'ecology-regime-managed-plan-v1' },
    input => { input.plan.formalSpecification = { ...specification, sha256: '0'.repeat(64) } },
    input => { input.modelIdentity.graph.pop() },
    input => { input.plan.configuration.executionCeiling.maxWallSeconds = 4200 },
    input => { input.plan.configuration.checkpointSelection.eligibleEpochs = [24, 36, 48] },
    input => {
      const bindings = input.plan.programBindings
      for (let n = Object.keys(bindings).length; n <= 256; n++) bindings['extra-' + n] = bound('x.py')
    },
  ]
  for (const change of changes) {
    const input = structuredClone(fixture().input)
    change(input)
    assert.throws(() => validate(input))
  }
}

export async function checkUnknownCleanupAndConcurrentDispatch(simulate) {
  const unknown = simulate({ unknownCleanup: true })
  await assert.rejects(unknown.adapters.execute({ heartbeat() {} }))
  assert.notEqual(unknown.getRegistry().activeExecution, null)
  assert.equal(unknown.nativeCalls.length, 1)

  const concurrent = simulate({ concurrent: true })
  await assert.rejects(concurrent.adapters.execute({ heartbeat() {} }), /concurrent/u)
  assert.equal(concurrent.nativeCalls.length, 0)
  assert.equal(concurrent.registryWrites.length, 0)
}

// This synchronous fixture presents metadata for one directory entry for the duration of the assertion.
export function observeSyntheticLink(inside, {root}, logical, target, action, { vanishes = false, identity = 999n } = {}) {
  const parent = inside(root, path.posix.dirname(logical))
  const physical = path.join(parent, path.posix.basename(logical))
  const originals = { lstatSync: fs.lstatSync, readdirSync: fs.readdirSync, readlinkSync: fs.readlinkSync }
  const types = { isSymbolicLink: () => true, isDirectory: () => false, isFile: () => false }
  const stat = { dev: 1n, ino: identity, size: 0n, ...types }
  const entry = { name: path.basename(physical), ...types }
  try {
    fs.readdirSync = (file, ...args) => {
      const entries = originals.readdirSync(file, ...args)
      return String(file) === parent ? [...entries, entry] : entries
    }
    fs.lstatSync = (file, ...args) => {
      if (String(file) !== physical) return originals.lstatSync(file, ...args)
      if (vanishes) throw Object.assign(new Error('synthetic known-link removal'), { code: 'ENOENT' })
      return stat
    }
    fs.readlinkSync = (file, ...args) => String(file) === physical ? target : originals.readlinkSync(file, ...args)
    return action()
  } finally {
    Object.assign(fs, originals)
  }
}

export function checkRegisteredLinkAccounting(meterFixture, inside, directoryBytes) {
  const fixture = meterFixture('known')
  const slot = fixture.layout.links[0]
  const target = inside(fixture.root, slot.target)
  fs.writeFileSync(path.join(target, 'actual.bin'), Buffer.alloc(11))
  const observe = action => observeSyntheticLink(inside, fixture, slot.path, target, action)
  observe(() => {
    const value = fixture.inspector.scan()
    assert.equal(value.actualFileBytes, 11)
    assert.equal(value.totalBytes, 49163)
    assert.equal(value.links[0].present, true)
    assert.throws(() => fixture.inspector.scan({ requireRemoved: true }), /cleanup incomplete/u)
    assert.throws(() => directoryBytes(fixture.physical), /junction prohibited/u)
  })
  const removed = fixture.inspector.scan({ requireRemoved: true })
  assert.equal(removed.totalBytes, 49163)
  assert.equal(removed.links[0].present, false)
  assert.equal(removed.links[0].observedIdentity, '1:999')
  observe(() => assert.throws(() => fixture.inspector.scan(), /reappeared/u))
}

export function createSimulatedNativeTransport({outputRoot, bound, store, body, failure, unknownCleanup}) {
  const nativeCalls = []
  const live = new WeakSet()
  const terminal = bound(outputRoot + '/worker-terminal.json')
  return {
    nativeCalls,
    hasLiveOwnedProof: receipt => live.has(receipt),
    cleanupForCurrentCall: (error, last) => live.has(Object.hasOwn(error, 'ownedReceipt') ? error.ownedReceipt : last),
    async runNative(options) {
      nativeCalls.push(options)
      const receipt = {fixtureKind: 'simulated-native-not-live-Job', cleanupConfirmed: !unknownCleanup, outputAccountingRoots: [outputRoot]}
      if (!unknownCleanup) live.add(receipt)
      if (options.phase === 'qualification') {
        return {stdout: JSON.stringify(bound(outputRoot + '/gpu-gate.json')), ownedReceipt: receipt, receiptBinding: bound(outputRoot + '/synthetic-owned-gpu.json')}
      }
      store.set(terminal.path, body)
      if (failure) {
        failure.ownedReceipt = receipt
        throw failure
      }
      return {stdout: JSON.stringify(terminal), ownedReceipt: receipt, receiptBinding: bound(outputRoot + '/synthetic-owned-training.json')}
    },
  }
}
