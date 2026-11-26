import ts from 'typescript';
import {directoryBytes as sharedDirectoryBytes} from '../lib/owned-diagnostic-accounting.mjs';
import crypto from 'node:crypto';
import {createDiagnosticEvidenceOutput,createPolicyDiagnosticOutput} from '../lib/owned-diagnostic-output.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {createOwnedAccounting as parameter48v1} from '../diagnose-ai-painter-parameter48-causal-gpu-v1.mjs';
import {createOwnedAccounting as parameter48v2} from '../diagnose-ai-painter-parameter48-causal-gpu-v2.mjs';
import {createOwnedAccounting as parameter60} from '../diagnose-ai-painter-parameter60-causal-gpu.mjs';
import {createOwnedAccounting as parameter88} from '../diagnose-ai-painter-parameter88-causal-gpu-v1.mjs';
import {createOwnedAccounting as parameter90} from '../diagnose-ai-painter-parameter90-causal-gpu-v1.mjs';
import {createOwnedAccounting as parameter0} from '../diagnose-ai-painter-parameter0-training-causal-gpu-v1.mjs';

const versions=[
  ['parameter48-v1',parameter48v1,'parameter48-cpu-current-'],
  ['parameter48-v2',parameter48v2,'parameter48-cpu-current-'],
  ['parameter60',parameter60,null],['parameter88',parameter88,null],
  ['parameter90',parameter90,'parameter90-cpu-current-'],
  ['parameter0-training',parameter0,'parameter0-training-cpu-current-'],
];
const registry='.runtime/ai-painter/current-execution-registry';
function fixture(t,run='gpu-fixture') {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'owned-accounting-'));
  t.after(()=>{
    assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));
    assert(path.basename(root).startsWith('owned-accounting-'));
    fs.rmSync(root,{recursive:true});
  });
  const outputRoot='.runtime/ai-painter/private-diagnostic',absolute=path.join(root,outputRoot,run);
  const write=(logical,bytes)=>{const file=path.join(root,logical);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,Buffer.alloc(bytes));return file;};
  write(`${outputRoot}/${run}/a`,3);write(`${outputRoot}/${run}/nested/b`,5);
  write(`${registry}/registry.sqlite`,8);
  write(`${outputRoot}/attempt-v1.json`,13);
  write(`${outputRoot}/cpu-preparation-attempt-v1.json`,17);
  write(`${outputRoot}/current-cpu-acceptance.json`,19);
  const policy={outputRoot,resources:{maxOutputBytes:131072,maxStreamBytes:100}};
  return {root,absolute,outputRoot,run,write,policy};
}
function observeFixture(f,account,streams={stdout:7,stderr:11}) {
  const id='12345678-1234-1234-1234-123456789abc',base='.runtime/ai-painter/owned-worker-guards/'+id;
  f.write(base+'-native/owner.exe',5);
  const guard={startedEvidence:f.write(base+'-started.json',2),terminalEvidence:f.write(base+'-terminal.json',3),terminalPath:f.write(base+'-guard-terminal.json',4)};
  const scope={guardRecord:{identity:id},nativeBuildDirectory:path.join(f.root,base+'-native'),guard,getStreamBytes:()=>streams};
  account.observe(scope);return {scope,streams};
}
for(const [name,create,prefix] of versions) {
  test(`${name}: phase-shared file selection preserves CPU, GPU and legacy output shape`,t=>{
    for(const [run,shared] of [['gpu-fixture',prefix===null?null:13],[`${prefix??'legacy-'}fixture`,prefix===null?null:36],['unrelated-cpu-current-fixture',prefix===null?null:13]]){
      const f=fixture(t,run),account=create(f.root,f.absolute,f.policy),m=account.measure();
      assert.equal(m.diagnosticBytes,8);assert.equal(m.registryBytes,0);assert.equal(m.nativeBytes,0);assert.equal(m.streamBytes,0);assert.equal(m.atomicCopyBytes,0);
      assert.equal(Object.hasOwn(m,'phaseSharedBytes'),shared!==null);
      if(shared!==null)assert.equal(m.phaseSharedBytes,shared);
      assert.equal(m.totalBytes,8+(shared??0));
    }
  });
  test(`${name}: live scope, registry growth, unique transactions and atomic copies are counted`,t=>{
    const f=fixture(t),account=create(f.root,f.absolute,f.policy),{streams}=observeFixture(f,account);
    f.write(`${registry}/registry.sqlite`,12);f.write(`${registry}/events.jsonl`,11);
    const txn=`${registry}/transactions/current-execution-registry-advance-fixture`;
    f.write(txn+'/nested/candidate.json',7);account.observeRegistryTransaction(txn);account.observeRegistryTransaction(txn);
    const m=account.measure();assert.equal(m.nativeBytes,14);assert.equal(m.registryBytes,22);assert.equal(m.streamBytes,18);assert.equal(m.totalBytes,62+(prefix===null?0:13));
    account.beforeAtomicWrite('ignored-original-ABI',23);assert.equal(account.measure().atomicCopyBytes,23);assert.equal(account.measure().totalBytes,m.totalBytes+23);
    streams.stdout=9;assert.equal(account.measure().streamBytes,20);assert.equal(account.requireBudget(0).streamBytes,0);
    f.write(`${registry}/registry.sqlite`,1);assert.equal(account.measure().registryBytes,18);
    assert.throws(()=>account.observeRegistryTransaction('../escape'),/actual prepared registry transaction required/);
  });
  test(`${name}: failure reserve and rejected writes retain exact boundaries and per-instance state`,t=>{
    const f=fixture(t),shared=prefix===null?0:13;
    f.policy.resources.maxOutputBytes=65536+8+shared;
    const account=create(f.root,f.absolute,f.policy),other=create(f.root,f.absolute,f.policy);
    assert.equal(account.requireBudget().totalBytes,8+shared);
    assert.throws(()=>account.beforeAtomicWrite('x',1),/registry atomic copy exceeds total quota/);
    assert.equal(account.measure().atomicCopyBytes,0);
    account.beginFailureClosure();account.beforeAtomicWrite('x',1);assert.equal(account.measure().atomicCopyBytes,1);
    assert.throws(()=>other.beforeAtomicWrite('x',1),/registry atomic copy exceeds total quota/);
    for(const invalid of [-1,0.1,NaN,Infinity])assert.throws(()=>account.beforeAtomicWrite('x',invalid));
    f.write(`${f.outputRoot}/${f.run}/a`,65538);assert.equal(account.requireBudget().totalBytes,f.policy.resources.maxOutputBytes);
    f.write(`${f.outputRoot}/${f.run}/a`,65539);assert.throws(()=>account.requireBudget(),/diagnostic complete output quota exceeded/);
  });
  test(`${name}: invalid scope and stream values fail before replacing retained observations`,t=>{
    const f=fixture(t),account=create(f.root,f.absolute,f.policy),{scope,streams}=observeFixture(f,account);
    assert.throws(()=>account.observe({...scope,guardRecord:{identity:'wrong'}}),/actual invocation guard identity required/);
    assert.throws(()=>account.observe({...scope,nativeBuildDirectory:f.absolute}));
    assert.throws(()=>account.observe({...scope,guard:{...scope.guard,terminalPath:path.join(f.root,'wrong')}}));
    assert.equal(account.measure().nativeBytes,14);
    for(const n of [-1,0.5,101,NaN,Infinity])assert.throws(()=>account.requireBudget(n));
    streams.stdout=101;assert.throws(()=>account.measure());streams.stdout=7;
    fs.rmSync(scope.guard.terminalEvidence);fs.mkdirSync(scope.guard.terminalEvidence);assert.throws(()=>account.measure());
  });
  test(`${name}: non-file registry baseline and redirected private output are rejected`,t=>{
    const f=fixture(t),file=path.join(f.root,registry,'events.jsonl');fs.mkdirSync(file);
    assert.throws(()=>create(f.root,f.absolute,f.policy));fs.rmdirSync(file);
    const account=create(f.root,f.absolute,f.policy),target=path.join(f.root,'isolated-target');fs.mkdirSync(target);
    fs.symlinkSync(target,path.join(f.absolute,'redirect'),'junction');
    assert.throws(()=>account.measure(),/private diagnostic output link refused/);
  });
}

function evidenceFixture({failure=null,maximum=131072,disk=0}={}) {
  const files=new Map(),calls=[],error=new Error('fixture '+failure),absolute=path.resolve('private-output'),logical='private-output';
  let sequence=0;
  const io={
    writeFileSync(file,bytes,options){calls.push(['write',file,options.flag]);if(failure==='write')throw error;if(files.has(file))throw Object.assign(new Error('exists'),{code:'EEXIST'});files.set(file,Buffer.from(bytes));},
    renameSync(from,to){calls.push(['rename',from,to]);if(failure==='rename')throw error;files.set(to,files.get(from));files.delete(from);}
  };
  const output=createDiagnosticEvidenceOutput({absolute,logical,policy:{resources:{maxOutputBytes:maximum}},RESERVE:65536,
    directoryBytes:folder=>{assert.equal(folder,absolute);calls.push(['measure']);if(failure==='measure')throw error;return disk;},
    digest:bytes=>crypto.createHash('sha256').update(bytes).digest('hex'),fs:io,crypto:{randomUUID:()=>String(++sequence)}});
  return {output,files,calls,error,absolute,logical};
}
test('diagnostic evidence writer preserves exact bytes, digest, exclusive creation and returned identity',()=>{
  const f=evidenceFixture(),value={z:'中文',a:1},raw=Buffer.from(JSON.stringify(value,null,2)+'\n'),result=f.output.put('result.json',value);
  assert.deepEqual(result,{path:'private-output/result.json',sha256:crypto.createHash('sha256').update(raw).digest('hex'),bytes:raw.length});
  assert.deepEqual(f.files.get(path.join(f.absolute,'result.json')),raw);
  assert.throws(()=>f.output.put('result.json',value),e=>e.code==='EEXIST');assert.deepEqual(f.files.get(path.join(f.absolute,'result.json')),raw);
});
test('diagnostic evidence rejects names and unserializable values before measurement or writes',()=>{
  for(const name of ['../escape.json','X.json','a/b.json','result.txt','']){const f=evidenceFixture();assert.throws(()=>f.output.put(name,{}),/private evidence name/);assert.deepEqual(f.calls,[]);}
  for(const value of [1n,(()=>{const v={};v.self=v;return v;})()]){const f=evidenceFixture();assert.throws(()=>f.output.put('bad.json',value),TypeError);assert.deepEqual(f.calls,[]);}
});
test('diagnostic evidence exact reserve and failure closure budget retain separate boundaries',()=>{
  const bytes=Buffer.byteLength('{}\n');const allowed=evidenceFixture({disk:7,maximum:65536+7+bytes});assert(allowed.output.put('ok.json',{}));
  const denied=evidenceFixture({disk:8,maximum:65536+7+bytes});assert.throws(()=>denied.output.put('no.json',{}),/diagnostic complete evidence limit/);assert.equal(denied.files.size,0);
  const failure=evidenceFixture({disk:7,maximum:7+bytes});assert(failure.output.put('failure.json',{}, {failure:true}));
  const tooLarge=evidenceFixture({disk:8,maximum:7+bytes});assert.throws(()=>tooLarge.output.put('failure.json',{}, {failure:true}),/diagnostic complete evidence limit/);assert.equal(tooLarge.files.size,0);
});
for(const failure of ['measure','write','rename'])test(`diagnostic evidence ${failure} error retains original identity and partial evidence`,()=>{
  const f=evidenceFixture({failure});assert.throws(()=>f.output.put('result.json',{}, {replace:true}),e=>e===f.error);
  assert.equal(f.files.size,failure==='rename'?1:0);
  if(failure==='rename'){assert.deepEqual([...f.files.keys()],[path.join(f.absolute,'result.json.1.tmp')]);assert.deepEqual([...f.files.values()][0],Buffer.from('{}\n'));}
});
test('diagnostic replacement writes a fresh temp before rename and retains serialized binding',()=>{
  const f=evidenceFixture();f.output.put('result.json',{old:true});const result=f.output.put('result.json',{next:true},{replace:true});
  assert.equal(f.files.size,1);assert.equal(f.files.get(path.join(f.absolute,'result.json')).toString(),'{\n  "next": true\n}\n');
  assert.equal(result.path,'private-output/result.json');assert.deepEqual(f.calls.slice(-2),[['write',path.join(f.absolute,'result.json.1.tmp'),'wx'],['rename',path.join(f.absolute,'result.json.1.tmp'),path.join(f.absolute,'result.json')]]);
});
test('diagnostic accounting remains live and reentrant replacement is visible after measurement',()=>{
  const f=evidenceFixture();let count=0;const account={maximum:65540,measure(){count++;return {totalBytes:0};}};
  f.output.setAccounting(account);f.output.put('first.json',{});assert.equal(count,1);assert(!f.calls.some(c=>c[0]==='measure'));
  account.maximum=65538;assert.throws(()=>f.output.put('second.json',{}),/diagnostic complete evidence limit/);assert.equal(count,2);
  f.output.setAccounting({maximum:999999,measure(){f.output.setAccounting({maximum:65538});return {totalBytes:0};}});
  assert.throws(()=>f.output.put('third.json',{}),/diagnostic complete evidence limit/);
  f.output.setAccounting({maximum:0,measure(){f.output.setAccounting(null);return {totalBytes:0};}});assert(f.output.put('fallback.json',{}));
});
test('diagnostic output accounting and replacement sequence remain independent between instances',()=>{
  const a=evidenceFixture(),b=evidenceFixture();a.output.setAccounting({maximum:0,measure:()=>({totalBytes:0})});
  assert.throws(()=>a.output.put('a.json',{}),/diagnostic complete evidence limit/);assert(b.output.put('b.json',{}));assert.equal(a.files.size,0);assert.equal(b.files.size,1);
});

function constructionFixture({failure=null,redirect=false}={}) {
  const calls=[],fault=new Error('construction '+failure),root=path.resolve('isolated-construction'),policy={outputRoot:'.runtime/ai-painter/private-diagnostic',resources:{maxOutputBytes:131072}};
  let sequence=0;
  const io={mkdirSync(file,options){calls.push(['mkdir',file,options??null]);if(failure===(options?'parent':'child'))throw fault;},realpathSync(file){calls.push(['realpath',file]);if(failure==='realpath')throw fault;return redirect&&file.includes('case-')?path.join(root,'elsewhere'):file;},writeFileSync(file,bytes,options){calls.push(['write',file,bytes.toString(),options]);},renameSync(){assert.fail('unexpected rename');}};
  const create=()=>createPolicyDiagnosticOutput({root,prefix:'case',policy,directoryBytes:()=>0,digest:bytes=>crypto.createHash('sha256').update(bytes).digest('hex'),RESERVE:65536,fs:io,crypto:{randomUUID(){calls.push(['uuid']);return String(++sequence);}}});
  return {calls,fault,root,policy,create};
}
test('policy diagnostic construction preserves exclusive child creation, path identity and writer binding',()=>{
  const f=constructionFixture(),output=f.create(),absolute=path.join(f.root,f.policy.outputRoot,'case-1');
  assert.deepEqual(Object.keys(output),['runId','logical','absolute','put','setAccounting']);
  assert.equal(output.runId,'case-1');assert.equal(output.absolute,absolute);
  assert.deepEqual(f.calls,[['uuid'],['mkdir',path.dirname(absolute),{recursive:true}],['mkdir',absolute,null],['realpath',absolute],['realpath',path.join(f.root,'.runtime')]]);
  assert.equal(output.put('result.json',{}).path,f.policy.outputRoot+'/case-1/result.json');
});
for(const failure of ['parent','child','realpath'])test('policy diagnostic construction retains '+failure+' exception and completed calls',()=>{
  const f=constructionFixture({failure});assert.throws(f.create,e=>e===f.fault);assert.equal(f.calls.length,{parent:2,child:3,realpath:4}[failure]);assert(!f.calls.some(c=>c[0]==='write'));
});
test('policy diagnostic construction rejects redirected directory before exposing a writer',()=>{
  const f=constructionFixture({redirect:true});assert.throws(f.create,{code:'ERR_ASSERTION'});assert.equal(f.calls.length,5);assert(!f.calls.some(c=>c[0]==='write'));
});
test('policy diagnostic constructor keeps unique run identity and accounting isolated',()=>{
  const f=constructionFixture(),a=f.create(),b=f.create();assert.notEqual(a.runId,b.runId);
  a.setAccounting({maximum:0,measure:()=>({totalBytes:0})});assert.throws(()=>a.put('denied.json',{}));assert.equal(b.put('allowed.json',{}).path,f.policy.outputRoot+'/case-2/allowed.json');
});

function diagnosticHostFixture(overrides={}) {
  const raw=fs.readFileSync(new URL('../lib/owned-diagnostic-host.mjs',import.meta.url),'utf8'),tree=ts.createSourceFile('host.mjs',raw,99,true,1);
  const functions=tree.statements.filter(ts.isFunctionDeclaration).map(n=>n.getText(tree).replace(/^export /,''));
  const dependencies={assert,fs:{existsSync:()=>false},path,execFileSync:()=>'',process:{pid:73,env:{EXISTING:'original'}},Date:class extends Date {constructor(){super('2026-01-02T03:04:05.000Z');}},readCurrentExecutionRegistry:async()=>({ok:true,registry:{activeExecution:null}}),...overrides};
  return new Function(...Object.keys(dependencies),functions.join('\n')+';return {environment,gpuObservation,processIdentity,emptyRegistry};')(...Object.values(dependencies));
}
test('diagnostic environment reads live values without mutating them and preserves CPU/GPU options',()=>{
  const state={pid:73,env:{EXISTING:'one',CUDA_VISIBLE_DEVICES:'external'}},host=diagnosticHostFixture({process:state});
  const a=host.environment('root',true);assert.equal(a.CUDA_VISIBLE_DEVICES,'');assert.equal(a.EXISTING,'one');assert.equal(a.PYTHONPATH,[path.join('root','ml/ai-painter/src'),path.join('root','ml/ai-painter/scripts')].join(path.delimiter));
  state.env.EXISTING='two';const b=host.environment('root',false);assert.equal(b.EXISTING,'two');assert.equal(b.CUDA_VISIBLE_DEVICES,'0');assert.equal(state.env.CUDA_VISIBLE_DEVICES,'external');assert.equal(a.EXISTING,'one');
  for(const key of ['OMP_NUM_THREADS','MKL_NUM_THREADS','OPENBLAS_NUM_THREADS'])assert.equal(b[key],'2');
  assert.equal(b.PYTHONDONTWRITEBYTECODE,'1');assert.equal(b.PYTHONNOUSERSITE,'1');
});
test('diagnostic process identity binds current PID and exact subprocess limits, preserving failure identity',()=>{
  const calls=[],host=diagnosticHostFixture({execFileSync:(...args)=>{calls.push(args);return ' time-id\r\n';}});
  assert.equal(host.processIdentity(),'73:time-id');assert.equal(calls[0][0],'powershell.exe');assert(calls[0][1][2].includes('ProcessId = 73'));assert.deepEqual(calls[0][2],{encoding:'utf8',windowsHide:true,timeout:3000,maxBuffer:4096});
  assert.throws(()=>diagnosticHostFixture().processIdentity(),/supervisor process creation identity missing/);
  const fault=new Error('probe-failed');assert.throws(()=>diagnosticHostFixture({execFileSync:()=>{throw fault;}}).processIdentity(),e=>e===fault);
});
test('diagnostic GPU parsing selects GPU0, retains observation timestamp and rejects unavailable or nonfinite values',()=>{
  const calls=[],host=diagnosticHostFixture({execFileSync:(...args)=>{calls.push(args);return '1, other, 32, 12, 60\r\n 0, GPU-id, 24, 18, 50\r\n';}});
  assert.deepEqual(host.gpuObservation(),{index:0,uuid:'GPU-id',totalMiB:24,freeMiB:18,temperatureC:50,observedAtUtc:'2026-01-02T03:04:05.000Z'});
  assert.equal(calls[0][0],'nvidia-smi');assert.deepEqual(calls[0][2],{encoding:'utf8',windowsHide:true,timeout:2500,maxBuffer:16384});
  for(const data of ['', '1, other, 24, 18, 50','0, GPU-id, bad, 18, 50','0, GPU-id, 24, Infinity, 50'])assert.throws(()=>diagnosticHostFixture({execFileSync:()=>data}).gpuObservation());
  const fault=new Error('GPU query failed');assert.throws(()=>diagnosticHostFixture({execFileSync:()=>{throw fault;}}).gpuObservation(),e=>e===fault);
});
test('diagnostic registry precondition checks verified idle state before guard and preserves errors',async()=>{
  const calls=[],value={ok:true,registry:{activeExecution:null}},host=diagnosticHostFixture({readCurrentExecutionRegistry:async(...args)=>{calls.push(['read',...args]);return value;},fs:{existsSync:p=>{calls.push(['guard',p]);return false;}}});
  assert.equal(await host.emptyRegistry('root',123),value);assert.deepEqual(calls,[['read','root',{deadlineUnixMs:123}],['guard',path.join('root','.runtime/ai-painter/owned-worker-guards/active.json')]]);
  for(const bad of [{ok:false,errorCode:'identity-failed'},{ok:true,registry:{activeExecution:{id:'other'}}}])await assert.rejects(diagnosticHostFixture({readCurrentExecutionRegistry:async()=>bad,fs:{existsSync(){assert.fail('guard read before verified idle registry');}}}).emptyRegistry('root',1));
  await assert.rejects(diagnosticHostFixture({fs:{existsSync:()=>true}}).emptyRegistry('root',1),/existing guard refused/);
  const fault=new Error('reader failed');await assert.rejects(diagnosticHostFixture({readCurrentExecutionRegistry:async()=>{throw fault;}}).emptyRegistry('root',1),e=>e===fault);
});
test('shared diagnostic directory metering recurses and preserves missing, link and non-file rejection',t=>{
  const f=fixture(t);assert.equal(sharedDirectoryBytes(f.absolute),8);assert.throws(()=>sharedDirectoryBytes(path.join(f.root,'absent')),e=>e.code==='ENOENT');
  fs.symlinkSync(f.absolute,path.join(f.root,'nested-link'),'junction');assert.throws(()=>sharedDirectoryBytes(f.root),/private diagnostic output link refused/);
});

const registryEntries=['parameter48-causal-gpu-v1','parameter48-causal-gpu-v2','parameter60-causal-gpu','parameter88-causal-gpu-v1','parameter90-causal-gpu-v1','parameter0-training-causal-gpu-v1'];
function registryPublicationFixture(entry,scenario='success') {
  const raw=fs.readFileSync(new URL('../diagnose-ai-painter-'+entry+'.mjs',import.meta.url),'utf8'),tree=ts.createSourceFile('entry.mjs',raw,99,true,1);
  let fn=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='publishRegistry'),name='publishRegistry';assert(fn);
  if(fn.getText(tree).includes('publishDiagnosticRegistry')){const source=fs.readFileSync(new URL('../lib/owned-diagnostic-host.mjs',import.meta.url),'utf8'),provider=ts.createSourceFile('host.mjs',source,99,true,1);assert.equal(fn.body.statements.length,1);const call=fn.body.statements[0].expression;assert.equal(call.expression.getText(tree),'publishDiagnosticRegistry');assert.deepEqual(call.arguments.map(n=>n.getText(tree)),['options','accounting','requireDeadline']);fn=provider.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='publishDiagnosticRegistry');name='publishDiagnosticRegistry';}
  const calls=[],fault=new Error('publication '+scenario),prepared={ok:true,transactionId:'tx-123',transactionRoot:'.runtime/private/tx-123'},result={ok:true,registrySha256:'verified'},options={projectRoot:'private-root',deadlineUnixMs:123};let checks=0;
  const requireDeadline=value=>{calls.push(['deadline',value]);checks++;if(scenario==='deadline-'+checks)throw fault;};
  const prepare=async value=>{calls.push(['prepare',value]);if(scenario==='prepare-throw')throw fault;return scenario==='prepare-false'?{ok:false,errorCode:'prepare-invalid'}:prepared;};
  const finalize=async value=>{calls.push(['finalize',value]);if(scenario==='finalize-throw')throw fault;return scenario==='readback-false'?{ok:false,errorCode:'final-readback-invalid'}:result;};
  const accounting={observeRegistryTransaction:value=>{calls.push(['observe',value]);if(scenario==='observe-throw')throw fault;},requireBudget:()=>{calls.push(['budget']);if(scenario==='budget-throw')throw fault;},beforeAtomicWrite:()=>{}};
  const publish=new Function('assert','prepareCurrentExecutionRegistryAdvance','finalizePreparedCurrentExecutionRegistryAdvance','requireDeadline',fn.getText(fn.getSourceFile()).replace(/^export /,'')+';return '+name)(assert,prepare,finalize,requireDeadline);
  return {run:()=>publish(options,accounting,requireDeadline),calls,fault,prepared,result,options,accounting};
}
for(const entry of registryEntries)test(entry+': registry publication verifies readback before returning and retains transaction failures',async()=>{
  const good=registryPublicationFixture(entry);assert.equal(await good.run(),good.result);
  assert.deepEqual(good.calls.map(x=>x[0]),['deadline','prepare','observe','budget','deadline','finalize','deadline']);assert.equal(good.calls[5][1].beforeAtomicWrite,good.accounting.beforeAtomicWrite);
  for(const scenario of ['prepare-false','readback-false']){const f=registryPublicationFixture(entry,scenario);await assert.rejects(f.run(),e=>{assert.match(e.message,scenario==='prepare-false'?/prepare-invalid/:/final-readback-invalid/);if(scenario==='readback-false'){assert.equal(e.registryTransactionId,f.prepared.transactionId);assert.equal(e.registryTransactionRoot,f.prepared.transactionRoot);}return true;});if(scenario==='prepare-false')assert(!f.calls.some(c=>c[0]==='observe'||c[0]==='finalize'));}
  for(const scenario of ['prepare-throw','observe-throw','budget-throw','finalize-throw','deadline-1','deadline-2','deadline-3']){const f=registryPublicationFixture(entry,scenario);await assert.rejects(f.run(),e=>{assert.equal(e,f.fault);if(!['prepare-throw','deadline-1'].includes(scenario)){assert.equal(e.registryTransactionId,f.prepared.transactionId);assert.equal(e.registryTransactionRoot,f.prepared.transactionRoot);}return true;});}
});

for(const version of [1,2,3,4])test('qualification v'+version+': registry readback gates continuation after the original accounting checks',async()=>{
  const raw=fs.readFileSync(new URL('../qualify-ai-painter-decode1-entry-gpu-v'+version+'.mjs',import.meta.url),'utf8'),tree=ts.createSourceFile('qualification.mjs',raw,99,true,1);let fn=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='publish');assert(fn);
  if(fn.getText(tree).includes('publishQualificationRegistry')){const source=fs.readFileSync(new URL('../lib/owned-diagnostic-host.mjs',import.meta.url),'utf8'),provider=ts.createSourceFile('provider.mjs',source,99,true,1);assert.equal(fn.body.statements.length,1);assert.deepEqual(fn.body.statements[0].expression.arguments.map(n=>n.getText(tree)),['options','accounting','requireDeadline']);fn=provider.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='publishQualificationRegistry');}
  for(const failure of [null,'readback','prepare','finalize']){const calls=[],fault=new Error('registry '+failure),deadline=()=>calls.push('deadline'),prepare=async()=>{calls.push('prepare');if(failure==='prepare')throw fault;return {transactionId:'tx',transactionRoot:'root'};},finalize=async options=>{calls.push('finalize');assert.equal(options.beforeAtomicWrite,accounting.beforeAtomicWrite);if(failure==='finalize')throw fault;return {ok:failure!=='readback',errorCode:'unverified-registry-readback'};},accounting={observeRegistryTransaction:()=>calls.push('observe'),requireBudget:()=>calls.push('budget'),beforeAtomicWrite:()=>{}};
    const publish=new Function('assert','requireDeadline','prepareCurrentExecutionRegistryAdvance','finalizePreparedCurrentExecutionRegistryAdvance',fn.getText(fn.getSourceFile()).replace(/^export /,'')+';return '+fn.name.text)(assert,deadline,prepare,finalize),run=()=>publish({projectRoot:'private',deadlineUnixMs:123},accounting,deadline);
    if(failure===null)assert.equal((await run()).ok,true);else await assert.rejects(run(),error=>failure==='readback'?/unverified-registry-readback/.test(error.message):error===fault);
    if(failure===null||failure==='readback')assert.deepEqual(calls,['deadline','prepare','observe','deadline','finalize','budget','deadline']);
  }
});

function qualificationEvidenceFixture({version=2,failure=null,mutate=()=>{},factorySource=null,rebind=false}={}) {
  const calls=[],fault=new Error('qualification evidence '+failure),binding=name=>({path:name,sha256:'a'.repeat(64)}),ROOT=path.resolve('private-evidence-only'),POLICY=binding('policy');
  const p={formalSpecification:binding('spec'),priorCpuEvidence:Object.fromEntries(['terminal','request','acceptance','policy','originalNormativeBytes'].map(k=>[k,binding('prior-'+k)])),frozenCpuModelBindings:[binding('model')],sourceAlgorithmBindings:[{binding:binding('algorithm')}],dataBindings:{train:binding('train'),validation:binding('validation')},nodeInterpreter:{path:'fake-node.exe',sha256:'bytes:fake-node.exe'}};
  const request={runId:'cpu-run',policy:p.priorCpuEvidence.policy,programBindings:[p.frozenCpuModelBindings[0]]},terminal={runId:'cpu-run',request:p.priorCpuEvidence.request,worker:{status:'cpu_candidate_verified_inactive',strictReloadPassed:true,trainingAllowed:false}};
  mutate({p,request,terminal});const step=(name,...args)=>{calls.push([name,...args]);if(name===failure)throw fault;};
  let currentPolicy=rebind?Object.freeze({...POLICY,sha256:null}):POLICY;
  const reader={bound(b){step('bound:'+b.path);if(b.path==='policy')assert.deepEqual(b,POLICY,'current bound policy required');return b.path==='policy'?p:b.path==='prior-request'?request:b.path==='prior-terminal'?terminal:{};},bytes(file,sha){step('bytes:'+file,sha);return Buffer.from(file);},paths:{file:file=>{step('file:'+file);return 'physical:'+file;}},verifyStable(){step('stable');}};
  const context={ROOT,POLICY:currentPolicy,getPolicy:()=>currentPolicy,bindPolicy:value=>{step('bindPolicy',value);assert.deepEqual(value,POLICY);currentPolicy=Object.freeze({...value});return currentPolicy;},createReader:root=>{step('createReader',root);return reader;},validatePolicy:value=>{step('validatePolicy');assert.equal(value,p);},byteBinding:b=>{step('byteBinding',b);return {path:b.path,sha256:b.sha256};},collectSourceClosure:(root,r,value,deadline)=>{step('closure',root,deadline);assert.equal(r,reader);assert.equal(value,p);return {verified:'sources'};},hash:bytes=>'bytes:'+bytes.toString(),requireDeadline:deadline=>step('deadline',deadline)};
  if(version>1)context.verifyVersionBindings=(r,value)=>{step('version:'+version);assert.equal(r,reader);assert.equal(value,p);};
  const dependencies={assert,fs:{readFileSync:file=>{step('read:'+file);return Buffer.from(file);}},path,process:{execPath:'fake-node.exe'},Date:{now:()=>1000}};
  let source=factorySource;if(!source){const raw=fs.readFileSync(new URL('../lib/owned-diagnostic-host.mjs',import.meta.url),'utf8'),tree=ts.createSourceFile('host.mjs',raw,99,true,1);source=tree.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='createQualificationResolver').getText(tree).replace(/^export /,'');}
  const factory=new Function(...Object.keys(dependencies),source+';return createQualificationResolver;')(...Object.values(dependencies)),resolve=factory(context);
  return {calls,fault,p,reader,resolve,run:()=>rebind?resolve(ROOT,POLICY):resolve(),ROOT};
}
for(const version of [1,2,3,4])test('qualification v'+version+': dry evidence resolution preserves identity, provenance order and interpreter binding',()=>{
  const f=qualificationEvidenceFixture({version}),result=f.run();assert.equal(result.reader,f.reader);assert.equal(result.policy,f.p);assert.deepEqual(result.programBindings,{verified:'sources'});assert.equal(result.nodeInterpreter.sha256,'bytes:fake-node.exe');assert.equal(f.resolve.length,0);assert.equal(f.resolve.name,'dryResolve');
  assert.equal(f.calls.at(-1)[0],'deadline');assert.equal(f.calls.at(-1)[1],241000);assert.equal(f.calls.at(-2)[0],'stable');assert.equal(f.calls.filter(c=>c[0].startsWith('version:')).length,version===1?0:1);
  const labels=f.calls.map(c=>c[0]);assert(labels.indexOf('bound:prior-terminal')>labels.indexOf('bytes:spec'));assert(labels.indexOf('closure')>labels.indexOf('bound:validation'));
  for(const failure of ['bindPolicy','bytes:spec','bound:prior-request','bytes:model','bytes:algorithm','bound:validation','closure','read:fake-node.exe','stable','deadline',...(version===1?[]:['version:'+version])]){const bad=qualificationEvidenceFixture({version,failure});assert.throws(bad.run,error=>error===bad.fault);assert.equal(bad.calls.at(-1)[0],failure);}
});
const invalidCpuEvidence={run:({terminal})=>{terminal.runId='other';},request:({terminal})=>{terminal.request={path:'other',sha256:'a'.repeat(64)};},policy:({request})=>{request.policy={path:'other',sha256:'a'.repeat(64)};},status:({terminal})=>{terminal.worker.status='training';},reload:({terminal})=>{terminal.worker.strictReloadPassed=false;},training:({terminal})=>{terminal.worker.trainingAllowed=true;},model:({request})=>{request.programBindings=[];},node:({p})=>{p.nodeInterpreter.sha256='wrong';}};
for(const [name,mutate] of Object.entries(invalidCpuEvidence))test('qualification resolver rejects mismatched '+name+' evidence before returning admission',()=>{const f=qualificationEvidenceFixture({mutate});assert.throws(f.run,{code:'ERR_ASSERTION'});assert(!f.calls.some(c=>c[0]==='deadline'));if(name!=='node')assert(!f.calls.some(c=>c[0]==='closure'));});

for(const version of [1,2,3,4])test('qualification v'+version+': resolver reads policy replacement after SHA binding',()=>{
  const f=qualificationEvidenceFixture({version,rebind:true}),result=f.run();
  assert.equal(result.policy,f.p);assert.equal(result.reader,f.reader);
  assert.equal(f.calls.filter(c=>c[0]==='bindPolicy').length,1);
  assert.equal(f.calls.at(-1)[0],'deadline');
  const again=f.resolve();assert.equal(again.policy,f.p);
});

function admissionHelpers(){
  const raw=fs.readFileSync(new URL('../lib/owned-diagnostic-host.mjs',import.meta.url),'utf8')
  const ast=ts.createSourceFile('host.mjs',raw,99,true)
  const declarations=['validateQualificationRequest','observeQualificationGpu'].map(name=>{
    const n=ast.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);assert(n)
    return n.getText(ast).replace(/^export /,'')
  }).join('\n')
  class Clock extends Date{constructor(...args){super(...(args.length?args:['2026-01-01T00:00:00.000Z']))}static now(){return 1000}}
  return new Function('assert','Buffer','Date',declarations+';return {validateQualificationRequest,observeQualificationGpu}')(assert,Buffer,Clock)
}
test('qualification request helper uses each call policy and rejects changed identity before deadline admission',()=>{
  const {validateQualificationRequest:validate}=admissionHelpers(),policy={path:'policy.json',sha256:'a'.repeat(64)}
  const p={allowedModes:['cpu_prepare','gpu_qualify'],wireProtocols:{request:'request-v1'},outputRoot:'out'},pkg={runId:'run'},calls=[]
  const dependencies={policy,byteBinding:b=>{calls.push('binding');assert.equal(b.sha256.length,64)},requireDeadline:d=>{calls.push('deadline');assert(d>1000)}}
  const value={schemaVersion:'request-v1',runId:'run',mode:'cpu_prepare',outputRoot:'out/run',policy:{...policy},package:{path:'package.json',sha256:'b'.repeat(64)},deadlineUnixMs:2000}
  assert.equal(validate(value,p,pkg,dependencies),true);assert.deepEqual(calls,['binding','deadline'])
  const replacement={...policy,sha256:'c'.repeat(64)}
  assert.equal(validate({...value,policy:replacement},p,pkg,{...dependencies,policy:replacement}),true)
  assert.throws(()=>validate(value,p,pkg,{...dependencies,policy:replacement}))
  for(const key of ['schemaVersion','runId','mode','outputRoot'])assert.throws(()=>validate({...value,[key]:'wrong'},p,pkg,dependencies),undefined,key)
  assert.throws(()=>validate({...value,extra:true},p,pkg,dependencies))
  assert.throws(()=>validate({...value,mode:'gpu_qualify'},p,pkg,dependencies))
  assert.equal(validate({...value,mode:'gpu_qualify',cpuAcceptance:{path:'cpu.json',sha256:'d'.repeat(64)}},p,pkg,dependencies),true)
})
test('qualification GPU observation preserves bounded query, byte accounting and time without touching hardware',()=>{
  const {observeQualificationGpu:observe}=admissionHelpers(),raw='0, GPU-private, 8192, 4096, 45\n',calls=[]
  const value=observe({external:n=>calls.push(['bytes',n])},2000,{
    requireDeadline:d=>calls.push(['deadline',d]),execFileSync:(command,args,options)=>{calls.push(['command',command,args,options]);return raw}})
  assert.deepEqual(value,{index:0,uuid:'GPU-private',totalMiB:8192,freeMiB:4096,temperatureC:45,observedAtUtc:'2026-01-01T00:00:00.000Z'})
  assert.deepEqual(calls[0],['deadline',2000]);assert.equal(calls[1][1],'nvidia-smi')
  assert.deepEqual(calls[1][2],['--query-gpu=index,uuid,memory.total,memory.free,temperature.gpu','--format=csv,noheader,nounits'])
  assert.deepEqual(calls[1][3],{encoding:'utf8',windowsHide:true,timeout:1000,maxBuffer:16384})
  assert.deepEqual(calls[2],['bytes',Buffer.byteLength(raw)])
})
test('qualification GPU observation preserves preflight and accounting failures and rejects malformed output',()=>{
  const {observeQualificationGpu:observe}=admissionHelpers(),failure=new Error('private GPU query failure')
  for(const mode of ['deadline','query','account']){
    const calls=[],run=()=>observe({external:()=>{calls.push('account');if(mode==='account')throw failure}},2000,{
      requireDeadline:()=>{calls.push('deadline');if(mode==='deadline')throw failure},
      execFileSync:()=>{calls.push('query');if(mode==='query')throw failure;return '0, private, 8192, 4096, 45'}})
    assert.throws(run,e=>e===failure);assert.equal(calls.at(-1),mode)
  }
  for(const raw of ['', '1, private, 8192, 4096, 45', '0, private, invalid, 4096, 45']){
    let charged=false
    assert.throws(()=>observe({external:()=>{charged=true}},2000,{requireDeadline:()=>{},execFileSync:()=>raw}))
    assert.equal(charged,true)
  }
})
