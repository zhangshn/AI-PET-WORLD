import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import * as implementation from "../lib/ai-painter-failure-analysis-resource-accounting-v1.mjs"
import { registerResourceAccountingTests } from "./helpers/resource-accounting-suite.mjs"

const { accountFailureAnalysisResources: account, DIAGNOSTIC_LIMITS: L } = implementation
const { fixture, put, rejects } = registerResourceAccountingTests({
  implementation,
  evidence: path.resolve(process.env.AI_PAINTER_ACCOUNTING_TEST_ROOT),
  root: path.resolve(import.meta.dirname, "../.."),
})

test("random ID JSON pending witnesses retain the exact 2MiB JSON limit",()=>{
  const f=fixture(),name="report.json."+"a".repeat(32)+".pending"
  const exact=Buffer.from(JSON.stringify("x".repeat(L.jsonBytes-3))+"\n")
  const binding=put(path.join(f.diagnosticRoot,name),exact)
  const input={...f,diagnosticBindings:[...f.diagnosticBindings,{path:name,sha256:binding.sha256}]}
  assert.equal(account(input).ledger.diagnostic.status,"verified")
  const over=fixture(),oversized=put(path.join(over.diagnosticRoot,name),Buffer.concat([exact,Buffer.from(" ")]))
  rejects(account({...over,diagnosticBindings:[...over.diagnosticBindings,{path:name,sha256:oversized.sha256}]}),"single_json_limit")
})
