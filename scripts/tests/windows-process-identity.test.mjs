import assert from "node:assert/strict"
import childProcess from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import crypto from "node:crypto"
import { syncBuiltinESMExports } from "node:module"
import test from "node:test"
import ts from "typescript"
import { processIdentity, createQualificationProcessIdentity } from "../lib/windows-process-identity.mjs"
import { processIdentity as legacyIdentity, REQUIRED_PROGRAMS } from "../run-ai-painter-mvp256-dry-v24-training.mjs"

function replaceQuery(t, implementation) {
  const original = childProcess.execFileSync
  childProcess.execFileSync = implementation
  syncBuiltinESMExports()
  t.after(() => {
    childProcess.execFileSync = original
    syncBuiltinESMExports()
  })
}

test("legacy export remains the exact shared function and binds its source", () => {
  assert.equal(legacyIdentity, processIdentity)
  assert.equal(REQUIRED_PROGRAMS.processIdentity, "scripts/lib/windows-process-identity.mjs")
})

test("query preserves command, hidden window, timeout and output format", t => {
  const calls = []
  replaceQuery(t, (...args) => { calls.push(args); return " 42:2026-11-10T00:00:00.0000000Z\r\n" })
  assert.equal(processIdentity(42), "42:2026-11-10T00:00:00.0000000Z")
  assert.equal(calls.length, 1)
  const [command, args, options] = calls[0]
  assert.equal(command, "powershell.exe")
  assert.deepEqual(args.slice(0, 3), ["-NoProfile", "-NonInteractive", "-Command"])
  assert.equal(args[3], "$p=Get-CimInstance Win32_Process -Filter 'ProcessId = 42'; if($null -eq $p){exit 3}; [string]$p.ProcessId+':'+$p.CreationDate.ToUniversalTime().ToString('o')")
  assert.deepEqual(options, { encoding: "utf8", windowsHide: true, timeout: 10_000 })
})

test("invalid process IDs cannot reach the operating system", t => {
  let calls = 0
  replaceQuery(t, () => { calls += 1; throw new Error("unexpected query") })
  for (const pid of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, "42", "42; exit", null, undefined]) {
    assert.throws(() => processIdentity(pid), assert.AssertionError)
  }
  assert.equal(calls, 0)
})

test("query failure propagates without retry or invented identity", t => {
  const failure = Object.assign(new Error("query failed"), { status: 3 })
  let calls = 0
  replaceQuery(t, () => { calls += 1; throw failure })
  assert.throws(() => processIdentity(42), error => error === failure)
  assert.equal(calls, 1)
})

test("shared helper has only built-in imports; library consumers no longer import the training entry", () => {
  const read = name => fs.readFileSync(new URL(`../lib/${name}.mjs`, import.meta.url), "utf8")
  const imports = source => ts.createSourceFile("input.mjs", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
    .statements.filter(ts.isImportDeclaration).map(node => node.moduleSpecifier.text)
  assert.deepEqual(imports(read("windows-process-identity")), ["node:fs", "node:path", "node:assert/strict", "node:child_process"])
  for (const name of [
    "ai-painter-decode1-entry-weight-quality-owned-native-v1",
    "ai-painter-decode1-entry-weight-quality-review-v1",
    "ai-painter-ecology-decode1-quality-owned-native-v1",
    "ai-painter-ecology-terrain-detail-quality-owned-native-v1",
    "ai-painter-ecology-quality-owned-native-v1",
    "ai-painter-ecology-terrain-detail-review-recovery-v1",
    "ai-painter-object-support-structure-quality-owned-native-v1",
  ]) {
    const dependencies = imports(read(name))
    assert.ok(dependencies.includes("./windows-process-identity.mjs"), name)
    assert.ok(!dependencies.includes("../run-ai-painter-mvp256-dry-v24-training.mjs"), name)
  }
})

const digest = bytes => crypto.createHash("sha256").update(bytes).digest("hex")
function qualificationFixture(t) {
  const entryFile = path.resolve(process.argv[1])
  let policy = { sha256: "a".repeat(64) }
  const queries = [], debits = [], deadlines = []
  let raw = JSON.stringify({ pid: process.pid, created: "2026-11-24T00:00:00.0000000Z",
    executable: process.execPath, command: entryFile + " --policy-sha " + policy.sha256 })
  const query = createQualificationProcessIdentity({ entryFile, policy: () => policy, hash: digest,
    requireDeadline: deadline => { deadlines.push(deadline); assert(Number.isSafeInteger(deadline) && Date.now() < deadline) } })
  replaceQuery(t, (...args) => { queries.push(args); return raw })
  const accounting = { external: bytes => debits.push(bytes) }
  return { query, accounting, queries, debits, deadlines, entryFile,
    raw: () => raw, change: fields => { raw = JSON.stringify({ ...JSON.parse(raw), ...fields }) },
    rawValue: value => { raw = value }, policy: value => { policy = value } }
}

test("qualification query binds current process, exact executable, live policy and output-byte debit", t => {
  const f = qualificationFixture(t), deadline = Date.now() + 5000
  const result = f.query(f.accounting, deadline)
  assert.deepEqual(result, { processId: process.pid, processStartIdentity: process.pid + ":2026-11-24T00:00:00.0000000Z",
    creationTimeUtc: "2026-11-24T00:00:00.0000000Z", executable: { path: process.execPath, sha256: digest(fs.readFileSync(process.execPath)) },
    commandSha256: digest(Buffer.from(JSON.parse(f.raw()).command)) })
  assert.deepEqual(f.debits, [Buffer.byteLength(f.raw())])
  assert.deepEqual(f.deadlines, [deadline])
  assert.equal(f.queries.length, 1)
  const [program, args, options] = f.queries[0]
  assert.equal(program, "powershell.exe")
  assert.deepEqual(args.slice(0, 2), ["-NoProfile", "-Command"])
  assert(args[2].includes("ProcessId = " + process.pid))
  assert.equal(options.windowsHide, true)
  assert.equal(options.timeout, 3000)
  assert.equal(options.maxBuffer, 8192)
  f.policy({ sha256: "b".repeat(64) })
  assert.throws(() => f.query(f.accounting, deadline), /OS command does not bind/)
  f.change({ command: f.entryFile + " --policy-sha " + "b".repeat(64) })
  assert.equal(f.query(f.accounting, deadline).processId, process.pid)
})

test("qualification rejects forged OS identity and malformed output without retry", async t => {
  for (const [name, fields] of [
    ["pid", { pid: process.pid + 1 }], ["executable", { executable: path.resolve("different.exe") }],
    ["creation time", { created: "" }], ["entry", { command: "unrelated-entry --policy-sha " + "a".repeat(64) }],
    ["policy", { command: path.resolve(process.argv[1]) + " --policy-sha wrong" }],
  ]) await t.test(name, sub => {
    const f = qualificationFixture(sub); f.change(fields)
    assert.throws(() => f.query(f.accounting, Date.now() + 5000))
    assert.equal(f.queries.length, 1)
    assert.deepEqual(f.debits, [Buffer.byteLength(f.raw())])
  })
  await t.test("invalid JSON is still charged", sub => {
    const f = qualificationFixture(sub); f.rawValue("{invalid")
    assert.throws(() => f.query(f.accounting, Date.now() + 5000), SyntaxError)
    assert.deepEqual(f.debits, [8]); assert.equal(f.queries.length, 1)
  })
})

test("qualification deadline and accounting failures preserve the original error", t => {
  const f = qualificationFixture(t)
  assert.throws(() => f.query(f.accounting, 0), assert.AssertionError)
  assert.equal(f.queries.length, 0)
  const error = new Error("accounting byte allowance exhausted")
  assert.throws(() => f.query({ external() { throw error } }, Date.now() + 5000), e => e === error)
  assert.equal(f.queries.length, 1)
  assert.deepEqual(f.debits, [])
})

test("qualification bounds a short remaining timeout and propagates an OS query failure", t => {
  const f = qualificationFixture(t), now = 100000
  t.mock.method(Date, "now", () => now)
  f.query(f.accounting, now + 47)
  assert.equal(f.queries[0][2].timeout, 47)
  const failure = new Error("OS process disappeared")
  const original = childProcess.execFileSync
  childProcess.execFileSync = () => { throw failure }; syncBuiltinESMExports()
  try { assert.throws(() => f.query(f.accounting, now + 47), e => e === failure) }
  finally { childProcess.execFileSync = original; syncBuiltinESMExports() }
  assert.equal(f.debits.length, 1)
})

test("all four qualification entries use the shared identity function with their own live bindings", () => {
  for (const version of [1, 2, 3, 4]) {
    const source = fs.readFileSync(new URL(`../qualify-ai-painter-decode1-entry-gpu-v${version}.mjs`, import.meta.url), "utf8")
    const tree = ts.createSourceFile("entry.mjs", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
    assert(!tree.statements.some(n => ts.isFunctionDeclaration(n) && n.name.text === "processIdentity"))
    const declaration = tree.statements.filter(ts.isVariableStatement).flatMap(n => [...n.declarationList.declarations])
      .find(n => n.name.getText(tree) === "processIdentity")
    assert.equal(declaration.initializer.expression.getText(tree), "createQualificationProcessIdentity")
    assert.equal(declaration.initializer.arguments[0].getText(tree), "{ requireDeadline, entryFile: SELF, policy: () => POLICY, hash }")
    assert(tree.statements.some(n => ts.isImportDeclaration(n) && n.moduleSpecifier.text === "./lib/windows-process-identity.mjs"))
  }
})
