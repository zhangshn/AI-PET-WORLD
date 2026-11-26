import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'
import ts from 'typescript'

// Load the actual private transaction functions without running host recovery.
const file = 'scripts/lib/ai-painter-owned-worker-reboot-recovery-v1.mjs'
const tree = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const source = ['writeAndCloseRecoveryDescriptor', 'writeExclusive', 'admissibleAudit', 'acquireRecoveryClaim'].map(name => {
  const node = tree.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === name)
  assert(node, name)
  return node.getText(tree)
}).join('\n')
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const requireValue = (condition, message) => { if (!condition) throw Error(message) }
function compile(io, readFile, exchange, max = 4096) {
  return new Function('fs', 'path', 'jsonBytes', 'sha256', 'requireValue', 'MAX_FILE', 'readFile', 'compareExchangeClaim', 'time', 'randomUUID',
    source + '; return {writeExclusive, acquireRecoveryClaim}')(
    io, path, jsonBytes, sha256, requireValue, max, readFile, exchange, Date.parse, () => 'private-fixture')
}
const bound = {profileSha256: 'profile', profile: {caseId: 'case', guard: {sha256: 'guard'}}}
const record = {schemaVersion: 'lease-v1', recoveryCaseId: 'case', profileSha256: 'profile', guardSha256: 'guard', token: 'new'}

for (const kind of ['evidence', 'claim']) {
  for (const faults of [[], ['open'], ['write'], ['sync'], ['close'], ['write', 'close'], ['sync', 'close']]) {
    for (const code of ['EIO', 'EEXIST']) {
      // Existing claim handling has a separate suite below.
      if (kind === 'claim' && faults[0] === 'open' && code === 'EEXIST') continue
      test(`${kind}: ${faults.join('+') || 'success'} ${code} preserves failure and ownership`, async () => {
        const calls = [], failures = faults.map(stage => Object.assign(Error(stage), {code}))
        let stored, hashed = false
        const stage = name => { calls.push(name); const i = faults.indexOf(name); if (i !== -1) throw failures[i] }
        const io = {
          openSync: (p, flags) => { assert.equal(p, 'private-file'); assert.equal(flags, 'wx'); stage('open'); return 0 },
          writeFileSync: (fd, bytes) => { assert.equal(fd, 0); stored = bytes; stage('write') },
          fsyncSync: fd => { assert.equal(fd, 0); stage('sync') },
          closeSync: fd => { assert.equal(fd, 0); stage('close') }
        }
        const unexpected = () => { throw Error('unexpected old claim operation') }
        const functions = compile(io, unexpected, unexpected)
        let result, failure
        try {
          result = kind === 'evidence' ? functions.writeExclusive('private-file', record)
            : await functions.acquireRecoveryClaim('private-file', record, bound, unexpected, 'retirement', false)
          hashed = kind === 'evidence'
        } catch (error) { failure = error }
        if (!faults.length) {
          assert.deepEqual(result, kind === 'evidence' ? sha256(jsonBytes(record)) : jsonBytes(record))
        } else {
          assert.equal(result, undefined)
          assert.equal(hashed, false)
          if (failures.length === 1) assert.equal(failure, failures[0])
          else { assert(failure instanceof AggregateError); assert.deepEqual(failure.errors, failures); assert.equal(failure.cause, failures[0]) }
        }
        const expected = ['open']
        if (!faults.includes('open')) {
          expected.push('write')
          if (!faults.includes('write')) expected.push('sync')
          expected.push('close')
          // A failed creation is retained. No unlink or old-claim read is available.
          assert.deepEqual(stored, jsonBytes(record))
        }
        assert.deepEqual(calls, expected)
      })
    }
  }
}

test('evidence budget is checked before exclusive open', () => {
  const f = compile({openSync() { assert.fail('must not open') }}, null, null, 1)
  assert.throws(() => f.writeExclusive('private-file', record), /output_budget_exceeded/)
})

for (const mode of ['ok', 'json', 'case', 'profile', 'guard', 'schema', 'token', 'audit', 'audit-profile', 'audit-guard', 'verify-throws', 'machine', 'claimed-time', 'boot-time', 'retirement-write', 'retirement-close', 'retirement-write-close', 'exchange', 'missing-guard-allowed', 'missing-guard-denied']) {
  test(`existing claim: ${mode} validates identity and retirement before exchange`, async () => {
    const calls = [], failure = Error(mode), closing = Error('retirement close'), outputs = new Map()
    const old = {...record, token: 'old', machineIdentitySha256: 'machine', claimedAtUtc: '2026-01-01T00:00:00Z', kernelBootUtc: '2025-12-31T00:00:00Z'}
    for (const [m, key] of [['case', 'recoveryCaseId'], ['profile', 'profileSha256'], ['guard', 'guardSha256'], ['schema', 'schemaVersion']]) if (mode === m) old[key] = 'wrong'
    if (mode === 'token') old.token = null
    if (mode === 'claimed-time') old.claimedAtUtc = '2026-02-01T00:00:00Z'
    if (mode === 'boot-time') old.kernelBootUtc = '2026-02-01T00:00:00Z'
    const oldBytes = mode === 'json' ? Buffer.from('{') : jsonBytes(old)
    const audit = {status: 'eligible_for_quarantine', profileSha256: 'profile', guardSha256: 'guard', host: {MachineIdentitySha256: 'machine', OsBootUtc: '2026-02-01T00:00:00Z'}}
    if (mode === 'audit') audit.status = 'blocked'
    if (mode === 'audit-profile') audit.profileSha256 = 'wrong'
    if (mode === 'audit-guard') audit.guardSha256 = 'wrong'
    if (mode === 'machine') audit.host.MachineIdentitySha256 = 'wrong'
    if (mode.startsWith('missing-guard')) Object.assign(audit, {status: 'blocked', guardSha256: null, errors: ['REC-BOOT-002:current_guard_mismatch']})
    const io = {
      openSync(p, flags) { assert.equal(flags, 'wx'); calls.push(p === 'claim' ? 'open-claim' : 'open-retirement'); if (p === 'claim') throw Object.assign(Error('exists'), {code: 'EEXIST'}); return 7 },
      writeFileSync(fd, bytes) { assert.equal(fd, 7); calls.push('write-retirement'); outputs.set('retirement', bytes); if (mode.startsWith('retirement-write')) throw failure },
      fsyncSync() { calls.push('sync-retirement') },
      closeSync() { calls.push('close-retirement'); if (mode === 'retirement-close' || mode === 'retirement-write-close') throw closing }
    }
    const read = p => { assert.equal(p, 'claim'); calls.push('read'); return oldBytes }
    const exchange = (p, expected, bytes) => {
      calls.push('exchange'); assert.equal(p, 'claim'); assert.equal(expected, sha256(oldBytes)); assert.deepEqual(bytes, jsonBytes(record))
      const retired = JSON.parse(outputs.get('retirement'))
      assert.equal(retired.previousBytesBase64, oldBytes.toString('base64')); assert.equal(retired.previousSha256, sha256(oldBytes))
      assert.equal(retired.historicalCleanupCertified, false); assert.deepEqual(retired.nativeAudit, audit)
      if (mode === 'exchange') throw failure
    }
    const verify = async () => { calls.push('verify'); if (mode === 'verify-throws') throw failure; return audit }
    const f = compile(io, read, exchange)
    const run = () => f.acquireRecoveryClaim('claim', record, bound, verify, 'retirement', mode === 'missing-guard-allowed')
    if (mode === 'ok' || mode === 'missing-guard-allowed') assert.deepEqual(await run(), jsonBytes(record))
    else await assert.rejects(run, error => {
      if (mode === 'retirement-write-close') { assert(error instanceof AggregateError); assert.deepEqual(error.errors, [failure, closing]); assert.equal(error.cause, failure) }
      else if (['retirement-write', 'exchange', 'verify-throws'].includes(mode)) assert.equal(error, failure)
      else if (mode === 'retirement-close') assert.equal(error, closing)
      else assert.match(error.message, /unknown_recovery_claim_retained|recovery_claim_audit_blocked|recovery_claim_requires_new_kernel_boot/)
      return true
    })
    const reachesRetirement = ['ok', 'missing-guard-allowed', 'exchange'].includes(mode) || mode.startsWith('retirement-')
    assert.equal(calls.includes('open-retirement'), reachesRetirement)
    assert.equal(calls.includes('exchange'), ['ok', 'missing-guard-allowed', 'exchange'].includes(mode))
    if (reachesRetirement) assert(calls.includes('close-retirement'))
    if (['json', 'case', 'profile', 'guard', 'schema', 'token'].includes(mode)) assert(!calls.includes('verify'))
  })
}

test('real private files: exclusive evidence and claims retain bytes and reject overwrite', async t => {
  const parent = fs.realpathSync(os.tmpdir()), root = fs.mkdtempSync(path.join(parent, 'recovery-write-test-'))
  t.after(() => { assert.equal(path.dirname(root), parent); assert(path.basename(root).startsWith('recovery-write-test-')); fs.rmSync(root, {recursive: true}) })
  const f = compile(fs, p => fs.readFileSync(p), () => assert.fail('must not exchange'))
  const evidence = path.join(root, 'evidence.json'), claim = path.join(root, 'claim.json')
  assert.equal(f.writeExclusive(evidence, record), sha256(jsonBytes(record)))
  assert.throws(() => f.writeExclusive(evidence, {changed: true}), {code: 'EEXIST'})
  const verify = async () => { throw Error('blocked private audit') }
  assert.deepEqual(await f.acquireRecoveryClaim(claim, record, bound, verify, root, false), jsonBytes(record))
  await assert.rejects(() => f.acquireRecoveryClaim(claim, record, bound, verify, root, false), /blocked private audit/)
  assert.deepEqual(fs.readFileSync(evidence), jsonBytes(record)); assert.deepEqual(fs.readFileSync(claim), jsonBytes(record))
})
