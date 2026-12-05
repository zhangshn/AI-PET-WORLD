import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import * as implementation from "../lib/ai-painter-failure-analysis-resource-accounting-v2.mjs"
import { registerResourceAccountingTests } from "./helpers/resource-accounting-suite.mjs"

const { accountFailureAnalysisResources: account, serializeResourceLedger, DIAGNOSTIC_LIMITS: L } = implementation
const { fixture, shared, put, rejects, sha } = registerResourceAccountingTests({
  implementation,
  evidence: path.resolve(process.env.AI_PAINTER_ACCOUNTING_V2_TEST_ROOT),
  root: path.resolve(import.meta.dirname, "../.."),
})

test("random ID pending: real exact 2MiB boundary; simulated oversize stat rejects before content reads",()=>{
  const f=fixture(),name="report.json."+"a".repeat(32)+".pending"
  const exact=Buffer.from(JSON.stringify("x".repeat(L.jsonBytes-3))+"\n")
  assert.equal(exact.length,L.jsonBytes)
  const binding=put(path.join(f.diagnosticRoot,name),exact)
  const input={...f,diagnosticBindings:[...f.diagnosticBindings,{path:name,sha256:binding.sha256}]}
  const accepted=account(input)
  assert.equal(accepted.ledger.diagnostic.status,"verified")
  assert.equal(accepted.ledger.resourceInventoryVerified,true)
  assert.equal(accepted.ledger.diagnostic.files.find(row=>row.relativePath===name).bytes,L.jsonBytes)

  // The negative case simulates only stat metadata. Its real stored JSON is
  // three bytes; no oversized evidence file or oversized content is created.
  const over=fixture(),file=path.join(over.diagnosticRoot,name),small=put(file,"{}\n")
  const originalStat=fs.statSync,originalRead=fs.readSync
  let contentReads=0,oversizeBigintStats=0
  assert.equal(originalStat(file).size,3)
  fs.statSync=function(candidate,options) {
    const result=originalStat.call(this,candidate,options)
    if(path.resolve(candidate)===file) {
      result.size=options?.bigint?BigInt(L.jsonBytes+1):L.jsonBytes+1
      if(options?.bigint)oversizeBigintStats++
    }
    return result
  }
  fs.readSync=function(...args) {contentReads++;return originalRead.apply(this,args)}
  try {
    // Bind the simulated oversized pending first, so the whole component must
    // reject before reading any content, including the other small witnesses.
    const result=account({...over,diagnosticBindings:[{path:name,sha256:small.sha256},...over.diagnosticBindings]})
    rejects(result,"single_json_limit")
    assert.equal(result.ledger.resourceInventoryVerified,false)
    assert.equal(result.ledger.semanticEvidenceVerified,false)
    assert.ok(oversizeBigintStats>0)
    assert.equal(contentReads,0)
    assert.equal(result.ledger.diagnostic.files.length,0)
  } finally {fs.statSync=originalStat;fs.readSync=originalRead}
  assert.equal(fs.statSync(file).size,3)
  assert.equal(sha(fs.readFileSync(file)),small.sha256)
})

function damage(f,name,raw) {
  fs.writeFileSync(path.join(f.diagnosticRoot,name),raw)
  f.diagnosticBindings=f.diagnosticBindings.map(b=>b.path===name?{...b,sha256:sha(Buffer.from(raw))}:b)
  return f
}
test("malformed JSON and pending retain full byte proof and reject semantics",()=>{
  const f=damage(damage(fixture(),"claim.json","{partial"),"report.json.pending-witness","[invalid")
  const r=account(f),l=r.ledger
  assert.equal(l.diagnostic.actualBytes,31)
  assert.equal(l.diagnostic.files.length,7)
  assert.equal(l.resourceInventoryVerified,true)
  assert.equal(l.semanticEvidenceVerified,false)
  assert.equal(l.semantic.status,"rejected")
  assert.equal(l.status,"rejected")
  assert.equal(l.semantic.errors.length,2)
  for(const e of l.semantic.errors) {
    assert.equal(e.sha256,sha(fs.readFileSync(e.path)))
    assert.ok(e.reason)
  }
  assert.ok(l.diagnostic.files.some(b=>b.relativePath==="summary.json"))
  assert.equal(l.diagnostic.ledgerReportAndPendingBytes,serializeResourceLedger(r).length*2)
  assert.deepEqual(account(f),r)
})
test("diagnostic semantic rejection still checks shared evidence independently",()=>{
  const f=shared(damage(fixture(),"request.json","{partial")),r=account(f),l=r.ledger
  assert.equal(l.resourceInventoryVerified,true)
  assert.equal(l.semanticEvidenceVerified,false)
  assert.equal(l.shared.files.length,7)
  assert.equal(l.shared.programs.length,3)
  assert.equal(l.errors.length,0)
  assert.equal(l.status,"rejected")
  assert.equal(l.completeSharedResourceClosureVerified,false)
  assert.equal(l.productionEligible,false)
  assert.equal(l.liveCleanupVerified,false)
})
test("malformed bytes cannot hide a changed SHA or incomplete inventory",()=>{
  const f=damage(fixture(),"claim.json","{partial")
  const wrong=account({...f,diagnosticBindings:f.diagnosticBindings.map(b=>b.path==="claim.json"?{...b,sha256:"a".repeat(64)}:b)})
  rejects(wrong,"sha_mismatch")
  assert.equal(wrong.ledger.resourceInventoryVerified,false)
  assert.equal(wrong.ledger.semanticEvidenceVerified,false)
  const omitted=account({...f,diagnosticBindings:f.diagnosticBindings.slice(1)})
  rejects(omitted,"inventory_omitted_or_extra")
  assert.equal(omitted.ledger.resourceInventoryVerified,false)
})
test("invalid UTF8 rejects semantics while preserving raw inventory proof",()=>{
  const f=damage(fixture(),"failure.json",Buffer.from([0x22,0xff,0x22]))
  const r=account(f)
  assert.equal(r.ledger.diagnostic.actualBytes,21)
  assert.equal(r.ledger.resourceInventoryVerified,true)
  assert.equal(r.ledger.semanticEvidenceVerified,false)
  assert.equal(r.ledger.status,"rejected")
  assert.equal(r.ledger.semantic.errors.length,1)
})

test("preflight SHA, omitted inventory and out-of-root rejection cannot verify unread semantics",()=>{
  const f=fixture()
  const cases=[
    {input:{...f,diagnosticBindings:f.diagnosticBindings.map((b,i)=>i?b:{...b,sha256:"a".repeat(64)})},reason:"sha_mismatch"},
    {input:{...f,diagnosticBindings:f.diagnosticBindings.slice(1)},reason:"inventory_omitted_or_extra"},
    {input:{...f,diagnosticBindings:[{path:"../outside.json",sha256:"a".repeat(64)}]},reason:"unsafe_relative_path"},
    {input:{...f,planned:[{path:"oversize.json",pendingPath:"oversize.json.pending",value:"x".repeat(L.jsonBytes)}]},reason:"single_json_limit"},
    {input:{...f,planned:[{path:"a.json",pendingPath:"a.json.pending",value:"x".repeat(L.jsonBytes-3)},{path:"b.json",pendingPath:"b.json.pending",value:"x".repeat(L.jsonBytes-3)}]},reason:"failure_reserve_exhausted"},
  ]
  for(const c of cases) {
    const r=account(c.input)
    rejects(r,c.reason)
    assert.equal(r.ledger.resourceInventoryVerified,false)
    assert.equal(r.ledger.semanticEvidenceVerified,false)
    assert.equal(r.ledger.semantic.status,"incomplete")
    assert.equal(r.ledger.semantic.errors.length,0)
  }
})

test("report and pending names can coexist as regular files", () => {
  const input = fixture()
  fs.mkdirSync(path.join(input.diagnosticRoot, "folder"))
  const planned = (name, pendingPath) => ({path: name, pendingPath, value: {}})
  const cases = [
    [planned("future", "future/pending")],
    [planned("future/pending", "future")],
    [planned("folder", "pending")],
    [planned("request.json/child", "pending")],
    [planned("one", "two"), planned("two/child", "three")],
  ]
  if (process.platform === "win32") {
    cases.push([planned("result.json", "RESULT.JSON")], [planned("REQUEST.JSON", "pending")])
  }
  for (const plans of cases) {
    rejects(account({...input, planned: plans}), "duplicate_planned_or_existing_path")
  }
  const accepted = account({...input, planned: [planned("folder/a", "folder/b"), planned("new/a", "new/b")]})
  assert.equal(accepted.ledger.diagnostic.status, "verified")
  assert.equal(accepted.ledger.diagnostic.planned.length, 4)
})

test("concurrent append is rejected without reading past the initial file length", () => {
  const input = fixture()
  const file = path.join(input.diagnosticRoot, input.diagnosticBindings[0].path)
  const read = fs.readSync
  let total = 0
  let appended = false
  try {
    fs.readSync = function (...args) {
      const bytes = read.apply(this, args)
      total += bytes
      if (!appended) {
        appended = true
        fs.appendFileSync(file, Buffer.alloc(8192, 32))
      }
      return bytes
    }
    const result = account(input)
    assert.equal(appended, true)
    assert.equal(total, 3)
    rejects(result, "changed_during_read")
    assert.equal(result.ledger.resourceInventoryVerified, false)
  } finally { fs.readSync = read }
})

test("a late file invalidates an inventory before verification is returned", () => {
  const input = fixture()
  const open = fs.openSync
  const firstFile = path.join(input.diagnosticRoot, input.diagnosticBindings[0].path)
  let reads = 0
  try {
    fs.openSync = function (file, ...args) {
      const fd = open.call(this, file, ...args)
      if (file === firstFile && ++reads === 2) {
        put(path.join(input.diagnosticRoot, "late.json"), "{}\n")
      }
      return fd
    }
    const result = account(input)
    rejects(result, "changed_during_inventory")
    assert.equal(result.ledger.resourceInventoryVerified, false)
    assert.equal(result.ledger.diagnostic.status, "rejected")
  } finally { fs.openSync = open }
})

test("mixed-case JSON files and pending witnesses receive the same semantic check", () => {
  const input = fixture()
  for (const name of ["mixed.JSON", "mixed.Json.PENDING-witness", "REPORT.JSON.ab12.Pending"]) {
    const bytes = put(path.join(input.diagnosticRoot, name), "{partial")
    input.diagnosticBindings.push({path: name, sha256: bytes.sha256})
  }
  const result = account(input)
  assert.equal(result.ledger.resourceInventoryVerified, true)
  assert.equal(result.ledger.semanticEvidenceVerified, false)
  assert.equal(result.ledger.semantic.errors.length, 3)
  assert.equal(result.ledger.status, "rejected")
})

test("planned report and pending reject values that lose information in JSON", () => {
  const input = fixture()
  const options = value => ({path: "report-new.json", pendingPath: "report-new.pending", value})
  const sparse = [1, , 3]
  const cycle = {}
  cycle.self = cycle
  for (const value of [sparse, new Map([["data", 1]]), new Set([1]), new Date(0), cycle]) {
    for (const plan of [options(value), {...options({}), pendingValue: value}]) {
      const result = account({...input, planned: [plan]})
      rejects(result, "invalid_planned_json")
      assert.equal(result.ledger.diagnostic.planned.length, 0)
      assert.equal(result.ledger.resourceInventoryVerified, false)
    }
  }

  const child = Object.assign(Object.create(null), {z: "中文", a: 0})
  const valid = {right: child, left: [child, null, true]}
  const result = account({...input, planned: [options(valid)]})
  assert.equal(result.ledger.diagnostic.status, "verified")
  const sorted = {a: 0, z: "中文"}
  const expected = Buffer.from(JSON.stringify({left: [sorted, null, true], right: sorted}, null, 2) + "\n")
  assert.ok(result.ledger.diagnostic.planned.every(row => row.sha256 === sha(expected)))
})
