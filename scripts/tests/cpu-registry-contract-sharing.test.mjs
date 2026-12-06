import assert from 'node:assert/strict'
import test from 'node:test'
import {cpuRegistryFixtureBudgetTotal as sharedBudget} from '../lib/ai-painter-mvp256-dry-detail-weight-capture-package-chain-v1.mjs'
import {cpuRegistryFixtureBudgetTotal as entryBudget, validateCpuRegistryFixtureLeaseRequest as entryLease} from '../lib/ai-painter-decode1-entry-weight-quality-owned-native-v1.mjs'
import {cpuRegistryFixtureBudgetTotal as decodeBudget, validateCpuRegistryFixtureLeaseRequest as decodeLease} from '../lib/ai-painter-ecology-decode1-quality-owned-native-v1.mjs'
import {cpuRegistryFixtureBudgetTotal as failureBudget, validateCpuRegistryFixtureLeaseRequest as failureLease} from '../lib/ai-painter-ecology-failure-capture-owned-native-v1.mjs'
import {cpuRegistryFixtureBudgetTotal as ecologyBudget, validateCpuRegistryFixtureLeaseRequest as ecologyLease} from '../lib/ai-painter-ecology-quality-owned-native-v1.mjs'
import {cpuRegistryFixtureBudgetTotal as terrainBudget, validateCpuRegistryFixtureLeaseRequest as terrainLease} from '../lib/ai-painter-ecology-terrain-detail-quality-owned-native-v1.mjs'
import {cpuRegistryFixtureBudgetTotal as objectBudget, validateCpuRegistryFixtureLeaseRequest as objectLease} from '../lib/ai-painter-object-support-structure-quality-owned-native-v1.mjs'

test('CPU charge total includes each distinct byte charge once', () => {
  const charges = Object.freeze({diskBytes: 2, closedSidecarDebitBytes: 3, streamBytes: 5, guardBytes: 7, linkReserveBytes: 11, reserveBytes: 13})
  assert.equal(sharedBudget(charges), 41)
  assert.equal(sharedBudget({diskBytes: 0}), 0)
  assert.equal(sharedBudget({diskBytes: 23}), 23)
})
for (const field of ['diskBytes', 'closedSidecarDebitBytes', 'streamBytes', 'guardBytes', 'linkReserveBytes', 'reserveBytes']) {
  test(`CPU charge ${field} rejects invalid values without rounding`, () => {
    for (const value of [-1, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '2', null, 2n]) {
      assert.throws(() => sharedBudget({diskBytes: 0, [field]: value}), /actual nonnegative byte charges/)
    }
  })
}
test('CPU charge total requires disk bytes and rejects aggregate overflow', () => {
  assert.throws(() => sharedBudget({}), /actual nonnegative byte charges/)
  assert.equal(sharedBudget({diskBytes: Number.MAX_SAFE_INTEGER}), Number.MAX_SAFE_INTEGER)
  assert.throws(() => sharedBudget({diskBytes: Number.MAX_SAFE_INTEGER, streamBytes: 1}))
})

const adapters = [
  ['entry', entryBudget, entryLease, 'r'],
  ['decode', decodeBudget, decodeLease, 'registry-fixtures'],
  ['failure', failureBudget, failureLease, 'registry-fixtures'],
  ['ecology', ecologyBudget, ecologyLease, 'registry-fixtures'],
  ['terrain', terrainBudget, terrainLease, 'r'],
  ['object', objectBudget, objectLease, 'r'],
]
function fixture(directory, name = 'dispatch') {
  const context = {callIdentity: 'current-call', request: {path: 'request.json', sha256: 'a'.repeat(64)}, declaration: {path: 'declaration.json', sha256: 'b'.repeat(64)}, entryRoot: 'private/cpu-entry'}
  const value = {schema: 'cpu-registry-fixture-keeper-request-v1', callIdentity: context.callIdentity, request: {...context.request}, declaration: {...context.declaration}, name, root: context.entryRoot + '/' + directory + '/' + name, rootIdentity: '123:456'}
  return {context, value}
}
const invalid = [
  ['extra-field', v => { v.nativeAuthorityClaimed = true }, /exact CPU registry request fields/],
  ['missing-field', v => { delete v.request }, /exact CPU registry request fields/],
  ['schema', v => { v.schema = 'other' }, /cpu-registry-fixture-keeper-request-v1/],
  ['name', v => { v.name = 'unknown' }, /exact CPU registry fixture name/],
  ['call', v => { v.callIdentity = 'old-call' }, /current CPU registry call required/],
  ['request', v => { v.request.sha256 = 'c'.repeat(64) }, /current CPU registry request required/],
  ['declaration', v => { v.declaration.path = 'old.json' }, /current CPU registry declaration required/],
  ['other-directory', (v, directory) => { v.root = v.root.replace('/' + directory + '/', directory === 'r' ? '/registry-fixtures/' : '/r/') }, /exact CPU registry fixture root/],
  ['traversal', v => { v.root += '/../outside' }, /exact CPU registry fixture root/],
  ['zero-device', v => { v.rootIdentity = '0:456' }, /actual ordinary fixture root identity required/],
  ['zero-inode', v => { v.rootIdentity = '123:0' }, /actual ordinary fixture root identity required/],
  ['leading-zero', v => { v.rootIdentity = '01:456' }, /actual ordinary fixture root identity required/],
]
for (const [name, budget, lease, directory] of adapters) {
  test(`${name}: public budget export is the common implementation`, () => assert.equal(budget, sharedBudget))
  test(`${name}: lease keeps its fixed directory and all three fixture names`, () => {
    for (const fixtureName of ['dispatch', 'finalization', 'failure']) {
      const {context, value} = fixture(directory, fixtureName), before = structuredClone(value)
      assert.equal(lease(context, value), value)
      assert.deepEqual(value, before)
    }
  })
  for (const [kind, change, expected] of invalid) {
    test(`${name}: lease rejects ${kind}`, () => {
      const {context, value} = fixture(directory)
      assert.equal(lease(context, value), value)
      change(value, directory)
      assert.throws(() => lease(context, value), expected)
    })
  }
}

// Exercise the shared lifecycle with real private SQLite WAL files. Versioned
// admission remains in each adapter and is checked separately by its callers.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {createCpuRegistryFixtureClient, createCpuRegistryFixtureKeeper, createQualityKeeperRequestValidator} from '../lib/cpu-registry-fixture-keeper.mjs'
import {assertCpuNegativeInputBudget} from '../lib/ai-painter-ecology-quality-owned-native-v1.mjs'

function keeperFixture(t, {failAcknowledgement = false, directory = 'registry-fixtures'} = {}) {
  const parent = fs.realpathSync.native(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'ck-'))
  const entryRoot = 'e', programs = {privateSource: {path: 'fixture-source', sha256: 'a'.repeat(64)}}
  const inside = (r, p) => { const target = path.resolve(r, p); assert(target.startsWith(r + path.sep)); return target }
  const digest = raw => crypto.createHash('sha256').update(raw).digest('hex')
  const bind = (r, p) => ({path: p, sha256: digest(fs.readFileSync(inside(r, p)))})
  const read = (r, binding) => { const raw = fs.readFileSync(inside(r, binding.path)); assert.equal(digest(raw), binding.sha256); return raw }
  const json = (r, binding) => JSON.parse(read(r, binding))
  const write = (p, value) => { fs.writeFileSync(inside(root, p), JSON.stringify(value), {flag: 'wx'}); return bind(root, p) }
  const nodeIdentity = s => `${s.dev}:${s.ino}`
  fs.mkdirSync(inside(root, entryRoot))
  const request = write('request.json', {programBindings: programs}), declaration = write('declaration.json', {privateFixture: true})
  let ended = false, sourceChanged = false
  const context = {entryRoot, callIdentity: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', request, declaration}
  const Keeper = createCpuRegistryFixtureKeeper({
    validateRequest: options => { assert.deepEqual(options.requestBinding, request); return {request: json(root, request), currentPrograms: () => sourceChanged ? {} : programs} },
    inside, nodeIdentity, read, json, bind,
    registryFixtureNames: ['dispatch', 'finalization', 'failure'],
    validateCpuRegistryFixtureLeaseRequest: directory === 'r' ? entryLease : ecologyLease,
    cpuRegistryFixtureBudgetTotal: sharedBudget, assertCpuNegativeInputBudget, OUTER_TERMINAL_BYTES: 65536,
  })
  const bytes = p => fs.readdirSync(p, {withFileTypes: true}).reduce((sum, d) => {
    const child = path.join(p, d.name); return sum + (d.isDirectory() ? bytes(child) : fs.statSync(child).size)
  }, 0)
  const keeper = new Keeper({root, entryRoot, requestBinding: request, declarationBinding: declaration,
    callIdentity: context.callIdentity, ceased: () => ended, monitorEnded: () => ended,
    persist: (p, v) => { if (failAcknowledgement) throw new Error('private acknowledgement failure'); return write(p, v) },
    measure: () => ({diskBytes: bytes(root)}),
  })
  t.after(() => {
    ended = true; sourceChanged = false
    if (!keeper.receipt().releaseConfirmed) keeper.release()
    assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('ck-'))
    fs.rmSync(root, {recursive: true})
  })
  function requestFixture(name = 'dispatch') {
    const relative = `${entryRoot}/${directory}/${name}`
    fs.mkdirSync(inside(root, relative), {recursive: true})
    const value = {schema: 'cpu-registry-fixture-keeper-request-v1', ...context, name, root: relative,
      rootIdentity: nodeIdentity(fs.lstatSync(inside(root, relative), {bigint: true}))}
    delete value.entryRoot
    const binding = write(`${entryRoot}/sqlite-keeper-request-${name}.json`, value)
    fs.writeFileSync(inside(root, `${entryRoot}/sqlite-keeper-request-${name}.ready`), Buffer.alloc(0), {flag: 'wx'})
    return {value, binding}
  }
  function client(managed) {
    return createCpuRegistryFixtureClient({projectRoot: root, inside, fileBinding: bind, readBound: read, digest,
      fixtureOutputRoot: () => entryRoot, checkFixtureBudget: () => assert(bytes(root) < 8 * 1024 ** 2),
      cpuRegistryContext: () => context, isManaged: () => managed, validateCpuRegistryFixtureLeaseRequest: entryLease})
  }
  return {root, keeper, context, requestFixture, write, client,
    end: () => { ended = true }, changeSource: value => { sourceChanged = value }}
}

test('managed CPU fixture client consumes the acknowledgement from its separate keeper', async t => {
  const f = keeperFixture(t, {directory: 'r'})
  const client = f.client(true)
  const root = client.isolatedRegistryRoot('dispatch')
  const acquired = client.acquireRegistryKeeper(root)
  assert.deepEqual(fs.readdirSync(root), [])
  f.keeper.service()
  await acquired
  client.closeComponentKeepers()
  assert.equal(fs.existsSync(path.join(f.root, 'e', 'component-keeper-lifecycle.json')), false)
  f.end()
  const receipt = f.keeper.release()
  assert.equal(receipt.childConsumptions.length, 1)
  assert.equal(receipt.childConsumptions[0].name, 'dispatch')
  assert.equal(receipt.releaseConfirmed, true)
})

test('standalone CPU fixture closes both WAL connections after a sidecar measurement fails', async t => {
  const f = keeperFixture(t, {directory: 'r'})
  const client = f.client(false)
  const sidecars = []
  for (const name of ['dispatch', 'failure']) {
    const root = client.isolatedRegistryRoot(name)
    await client.acquireRegistryKeeper(root)
    sidecars.push(path.join(root, '.runtime/ai-painter/current-execution-registry/registry.sqlite-wal'))
  }
  assert(sidecars.every(file => fs.existsSync(file)))
  const failure = new Error('fixture sidecar measurement failed')
  const stat = fs.statSync
  const stub = t.mock.method(fs, 'statSync', (file, ...options) => {
    if (file === sidecars[0]) throw failure
    return stat(file, ...options)
  })
  try {
    assert.throws(() => client.closeComponentKeepers(), error => error === failure)
  } finally {
    stub.mock.restore()
  }
  assert(sidecars.every(file => !fs.existsSync(file)))
  assert.equal(fs.existsSync(path.join(f.root, 'e', 'component-keeper-lifecycle.json')), false)
})

test('CPU keeper holds actual empty WAL connections and retains closed sidecar charges', t => {
  const f = keeperFixture(t)
  assert.equal(f.keeper.receipt().opened.length, 0)
  for (const name of ['dispatch', 'finalization', 'failure']) f.requestFixture(name)
  f.keeper.service()
  const receipt = f.keeper.receipt()
  assert.equal(receipt.opened.length, 3)
  for (const slot of receipt.opened) {
    assert.equal(slot.walActivated, true); assert.equal(slot.emptySchema, true)
    assert.equal(slot.nativeAuthorityClaimed, false)
    const wal = slot.identities.find(i => i.path.endsWith('registry.sqlite-wal'))
    assert(fs.statSync(path.join(f.root, wal.path)).isFile())
  }
  assert.throws(() => f.keeper.release(), /ceased child and ended monitoring/)
  f.changeSource(true)
  assert.throws(() => { f.end(); f.keeper.release() }, /source changed at keeper release/)
  f.changeSource(false)
  const released = f.keeper.release()
  assert.equal(released.releaseConfirmed, true)
  assert(released.handleStates.every(s => s.closed))
  assert.equal(released.closedSidecarMeasurements.length, 6)
  assert.equal(released.closedSidecarDebitBytes, released.closedSidecarMeasurements.reduce((sum, r) => sum + r.retainedDebitBytes, 0))
  assert(released.closedSidecarDebitBytes > 0)
  assert.equal(released.actualCloseBudgetBoundary.retainedLedgerRejected, true)
  assert.throws(() => f.keeper.release(), /double release/)
  assert.throws(() => f.keeper.service(), /cannot be reused/)
})

test('acknowledgement failure leaves the real keeper available for confirmed cleanup', t => {
  const f = keeperFixture(t, {failAcknowledgement: true})
  f.requestFixture()
  assert.throws(() => f.keeper.service(), /private acknowledgement failure/)
  const receipt = f.keeper.receipt()
  assert.equal(receipt.opened.length, 0)
  assert.equal(receipt.handleStates.length, 1)
  assert.equal(receipt.handleStates[0].activationComplete, true)
  assert.equal(receipt.handleStates[0].closed, false)
  f.keeper.recordEvidenceError('ack', new Error('private acknowledgement failure'))
  f.end()
  const released = f.keeper.release()
  assert.equal(released.releaseConfirmed, true)
  assert.equal(released.evidenceErrors.length, 1)
  assert.equal(released.handleStates[0].closed, true)
})

test('bad child consumption is recorded while the actual SQLite handle still closes', t => {
  const f = keeperFixture(t)
  f.requestFixture(); f.keeper.service()
  f.write('e/sqlite-keeper-consumed-dispatch.json', {schema: 'wrong'})
  f.end()
  const released = f.keeper.release()
  assert.equal(released.releaseConfirmed, true)
  assert.equal(released.consumptionErrors.length, 1)
  assert.equal(released.childConsumptions.length, 0)
  assert.equal(released.handleStates[0].closed, true)
})

import ts from 'typescript'
for (const kind of ['decode1-entry-weight-quality', 'object-support-structure-quality']) {
  test(`${kind}: source checks retain each admitted capability independently`, t => {
    const file = `scripts/lib/ai-painter-${kind}-owned-native-v1.mjs`
    const tree = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    const declarations = tree.statements.filter(ts.isVariableStatement).flatMap(n => [...n.declarationList.declarations])
    const validator = declarations.find(n => n.name.getText(tree) === 'validateCpuRegistryKeeperRequest')
    assert.equal(validator?.initializer?.expression?.getText(tree), 'createQualityKeeperRequestValidator')
    const classBinding = declarations.find(n => n.name.getText(tree) === 'CpuRegistryFixtureKeeper')
    assert.equal(classBinding.initializer.expression.getText(tree), 'createCpuRegistryFixtureKeeper')
    const options = classBinding.initializer.arguments[0]
    assert(options.properties.some(n => n.name?.getText(tree) === 'validateRequest'
      && n.initializer?.getText(tree) === 'validateCpuRegistryKeeperRequest'))
    const calls = [], admitted = []
    const sandbox = fs.mkdtempDisposableSync(path.join(fs.realpathSync(os.tmpdir()), 'cpu-route-test-'))
    t.after(() => sandbox.remove())
    const root = sandbox.path
    fs.mkdirSync(path.join(root, '.runtime'))
    for (const version of ['version-a', 'version-b']) {
      const route = {CAPABILITY: version, SPECIFICATION: {path: version, sha256: 'a'.repeat(64)}, OUTPUT_ROOT: '.runtime/' + version}
      const entryRoot = route.OUTPUT_ROOT + '/private-run/cpu-entry'
      const requestBinding = {path: route.OUTPUT_ROOT + '/private-run/cpu-request.json', sha256: 'b'.repeat(64)}
      const declarationBinding = {path: route.OUTPUT_ROOT + '/private-run/cpu-negative-inputs/input-declaration.json', sha256: 'c'.repeat(64)}
      const programs = {fixture: {path: version + '.py', sha256: 'd'.repeat(64)}}
      const request = {schema: 'object-support-structure-quality-cpu-request-v1', configuration: {capabilityVersion: version},
        outputRoot: entryRoot, formalSpecification: route.SPECIFICATION, runId: 'private-run', packageId: 'private-package', programBindings: programs}
      const layout = {root: route.OUTPUT_ROOT + '/private-run/cpu-negative-inputs'}
      const inside = (r, p) => path.join(r, p), runtime = path.join(root, '.runtime'), callIdentity = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
      const physicalRuntime = fs.realpathSync.native(runtime)
      const identity = file => { const stat = fs.lstatSync(file, {bigint: true}); return String(stat.dev) + ':' + String(stat.ino) }
      const declaration = {schema: 'cpu-negative-input-declaration-v1', callIdentity, request: requestBinding,
        runId: request.runId, packageId: request.packageId, layout, programBindings: programs,
        formalMapping: {projectPhysical: fs.realpathSync.native(root), projectIdentity: identity(root), runtimeIdentity: identity(runtime), physicalRuntime,
          physicalRuntimeIdentity: identity(physicalRuntime), physicalInputRoot: inside(root, layout.root)}}
      const json = (r, binding) => { assert.equal(r, root); return binding === requestBinding ? request : declaration }
      const currentPrograms = (r, selector) => { calls.push([r, selector.capabilityVersion]); return programs }
      const run = createQualityKeeperRequestValidator({
        json, inside, finalProgramBindings: currentPrograms, read: () => Buffer.from('private source'),
        executionRoute: selected => { assert.equal(selected, version); return route },
        cpuNegativeInputLayout: () => layout, nodeIdentity: stat => String(stat.dev) + ':' + String(stat.ino),
        sourceFileCountMaximum: selected => { assert.equal(selected, version); return 256 },
      })
      const result = run({root, entryRoot, requestBinding, declarationBinding, callIdentity,
        persist() {}, measure() {}, ceased() {}, monitorEnded() {}})
      assert.equal(result.request, request)
      route.CAPABILITY = 'changed-after-admission'
      request.configuration.capabilityVersion = 'changed-request-after-admission'
      admitted.push({version, result})
    }
    calls.length = 0
    for (const {version, result} of admitted) {
      result.currentPrograms(root)
      assert.deepEqual(calls.at(-1), [root, version])
    }
    assert.deepEqual(calls.map(c => c[1]), ['version-a', 'version-b'])
  })
}
