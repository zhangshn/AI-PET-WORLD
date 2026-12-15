import ts from 'typescript'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {checkpointIds} from '../../src/server/local-backup/mvp-acceptance-contracts.mjs'
import {readProjectProgressTruth,TRUTH_REPORT_V5,TRUTH_REPORT_141,TRUTH_REPORT_142,TRUTH_BINDING} from '../../src/server/local-backup/project-progress-truth.mjs'
const hash=b=>createHash('sha256').update(b).digest('hex')
function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'local-truth-')),put=(p,v)=>{fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),typeof v==='string'?v:JSON.stringify(v))}
 fs.mkdirSync(path.join(root,'.runtime'));put('src/a.mjs','a');put('src/b.mjs','b')
 const report={schemaVersion:'mvp-truth-audit-v1',source:{category:'codex',reporterId:'codex-controller',threadId:'01a16ccd-a67b-7ae0-b614-a0415398ae0b'},checklistVersion:'mvp-acceptance-checklist-v1',planSha256:'a'.repeat(64),specificationSha256:'b'.repeat(64),verifiedAtUtc:'2026-10-28T10:43:00Z',rows:checkpointIds.map((checkpointId,i)=>({checkpointId,classification:'partial',implementationStatus:'partial',acceptanceStatus:'not_verified',scope:'bounded source review',checkedScope:['source'],unverifiedScope:['runtime'],reason:'only source reviewed',originalEventAtUtc:null,verifiedAtUtc:'2026-10-28T10:43:00Z',references:[{logicalPath:i===0?'src/a.mjs':'src/b.mjs',sha256:hash(i===0?'a':'b'),kind:'source',originalEvidenceTime:'2026-07-06T00:00:00Z',originalEvidenceTimeField:'createdAtUtc'}]}))}
 const bind=()=>{put(TRUTH_REPORT_V5,report);put(TRUTH_BINDING,{schemaVersion:'mvp-truth-audit-binding-v1',path:TRUTH_REPORT_V5,sha256:hash(fs.readFileSync(path.join(root,TRUTH_REPORT_V5)))})}
 const read=()=>readProjectProgressTruth({projectRoot:root,runtimeRoot:path.join(root,'.runtime'),planSha256:report.planSha256,specificationSha256:report.specificationSha256})
 return {root,put,report,bind,read}
}
test('missing audit has unknown implementation counts, never zero implemented',()=>{const f=fixture();assert.equal(f.read().rows,null);assert.equal(f.read().implementationTotals,null)})
test('48 reviewed rows remain external with incomplete coverage and preserve source time',()=>{const f=fixture();f.bind();const r=f.read();assert.equal(r.status,'external_audit_as_of');assert.equal(r.rows.length,48);assert.equal(r.coverageComplete,false);assert.equal(r.coverage.productionLive,false);assert.equal(r.rows[0].machineAcceptance,'unknown');assert.equal(r.rows[0].references[0].originalEvidenceTimeField,'createdAtUtc');assert.equal(r.rows[0].originalEventAtUtc,null)})
test('changed source downgrades only affected row and GET does not repair audit',()=>{const f=fixture();f.bind();const before=fs.readFileSync(path.join(f.root,TRUTH_BINDING));f.put('src/a.mjs','changed');const r=f.read();assert.equal(r.status,'unknown_or_stale');assert.equal(r.rows[0].classification,'insufficient_evidence');assert.equal(r.rows[1].classification,'partial');assert.equal(r.implementationTotals.partial,47);assert.deepEqual(fs.readFileSync(path.join(f.root,TRUTH_BINDING)),before)})
test('stale authority retains all verified historical identities and suppresses current statuses',()=>{
 const f=fixture()
 f.bind()
 f.put('src/a.mjs','new bytes')
 const r=readProjectProgressTruth({projectRoot:f.root,runtimeRoot:path.join(f.root,'.runtime'),
  planSha256:'e'.repeat(64),specificationSha256:f.report.specificationSha256})
 assert.equal(r.reasonCode,'truth_authority_conflict')
 assert.equal(r.implementationTotals,null)
 assert.equal(r.rows.length,48)
 assert.deepEqual(r.rows.slice(0,2).map(row=>row.currentSourceState),['changed','matched'])
 assert(r.rows.every(row=>row.authorityCurrent===false&&row.implementationStatus==='insufficient_evidence'
  &&row.acceptanceStatus==='insufficient_evidence'&&row.reportedImplementationStatus==='partial'))
})
test('unregistered path, producer, duplicated checkpoint and invalid time fail closed',()=>{for(const mutate of [f=>{f.report.source.reporterId='other'},f=>{f.report.rows[1].checkpointId=f.report.rows[0].checkpointId},f=>{f.report.rows[0].references[0].originalEvidenceTime='yesterday'}]){const f=fixture();mutate(f);f.bind();assert.equal(f.read().status,'unverifiable')}const f=fixture();f.bind();f.put(TRUTH_BINDING,{schemaVersion:'mvp-truth-audit-binding-v1',path:'src/a.mjs',sha256:hash('a')});assert.equal(f.read().status,'unverifiable')})

test('only explicit legacy checklist conflict preserves independently verified original components; other faults propagate',()=>{
 const code=ts.transpileModule(fs.readFileSync('src/server/local-backup/project-progress-context.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 for(const reason of ['mvp_legacy_fact_conflict','mvp_index_integrity_conflict']){let originalsVerified=0,truthReads=0;const exports={},base={projection:{plan:{sha256:'a'.repeat(64)},evidence:[],mvp:{completed:3,checklist:{sha256:'b'.repeat(64)}}}};new Function('require','exports',code)(name=>{if(name==='server-only')return {};if(name==='../../../scripts/lib/runtime-working-directory.mjs')return {runtimeWorkingDirectory:()=>path.resolve('private-progress-fixture'),resolveRuntimePath:path.resolve};if(name==='node:path')return path;if(name.endsWith('/project-progress.mjs'))return {readProjectProgress:()=>structuredClone(base)};if(name.endsWith('/work-producers.mjs'))return {createWorkProducers:()=>({readMvpAcceptance:()=>{throw Error(reason)}})};if(name.endsWith('/project-progress-mvp.mjs'))return {applyMvpAcceptance:()=>{throw Error('unexpected apply')}};if(name.endsWith('/mvp-acceptance-contracts.mjs'))return {verifyFrozenMvpBindings:()=>originalsVerified++};if(name.endsWith('/project-progress-work-plan.mjs'))return {readProjectWorkPlan:()=>({totals:null,modules:[]})};if(name.endsWith('/project-progress-truth.mjs'))return {readProjectProgressTruth:()=>{truthReads++;return {rows:[]}}};throw Error(name)},exports);if(reason==='mvp_legacy_fact_conflict'){const r=exports.projectProgress();assert.equal(r.projection.mvp.completed,3);assert.equal(r.projection.mvp.productionCompleted,0);assert.equal(r.projection.mvp.acceptance.reasonCode,reason);assert.equal(r.projection.mvp.acceptance.watermarks.committedFactSequence,null);assert.equal(truthReads,1)}else assert.throws(()=>exports.projectProgress(),new RegExp(reason));assert.equal(originalsVerified,1)}
})

test('141 explicitly registered report is accepted and arbitrary report path remains refused',()=>{for(const target of [TRUTH_REPORT_141,'.runtime/ai-painter/controller-repair-reviews/world-baseline-plan-141-20261028/unregistered.json']){const f=fixture();f.put(target,f.report);f.put(TRUTH_BINDING,{schemaVersion:'mvp-truth-audit-binding-v1',path:target,sha256:hash(fs.readFileSync(path.join(f.root,target)))});assert.equal(f.read().status,target===TRUTH_REPORT_141?'external_audit_as_of':'unverifiable')}})

test('142 exact report allowlist retains V5/V6 and refuses nearby arbitrary filename',()=>{for(const target of [TRUTH_REPORT_V5,TRUTH_REPORT_141,TRUTH_REPORT_142,TRUTH_REPORT_142.replace('v7.json','v8.json')]){const f=fixture();f.put(target,f.report);f.put(TRUTH_BINDING,{schemaVersion:'mvp-truth-audit-binding-v1',path:target,sha256:hash(fs.readFileSync(path.join(f.root,target)))});assert.equal(f.read().status,target.endsWith('v8.json')?'unverifiable':'external_audit_as_of')}})
