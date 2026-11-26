import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import {createBoundReviewRunner} from '../lib/ai-painter-review-runner.mjs'

function fixture(overrides = {}) {
  const packageBinding = {path:'run/package.json',sha256:'package-sha'}
  const terminalBinding = {path:'run/worker-terminal.json',sha256:'terminal-sha'}
  const report = {path:'run/dry-review/cpu-review.json',sha256:'report-sha'}
  const spec = {packageIdentity:'package',capabilityVersion:'specific-version',outputRoot:'run',inputEvidence:[]}
  const ready = {packageBinding,plan:{outputRoot:'run',programBindings:{reviewWorker:{path:'worker.py'}}}}
  const calls = []
  const dependencies = {
    json(root,binding){calls.push(['json',root,binding]);return spec},
    loadContext(options){calls.push(['context',options]);return ready},
    inside: (root,logical) => path.join(root,logical),
    read(root,binding){calls.push(['read',root,binding])},
    spawnSync(...args){calls.push(['spawn',...args]);return {status:0,stdout:JSON.stringify(report)}},
    auditReviewCore(...args){calls.push(['audit',...args]);return 'audited'},
    ...overrides,
  }
  return {run:createBoundReviewRunner(dependencies),packageBinding,terminalBinding,report,ready,calls}
}

test('uses the adapter identity, CPU environment, bounded child and original audit callback',async t=>{
  t.mock.method(Date,'now',()=>100)
  const f=fixture(),root=path.resolve('private-review-fixture')
  assert.equal(await f.run(f.packageBinding,f.terminalBinding,{root}),'audited')
  const spawn=f.calls.find(c=>c[0]==='spawn'),options=spawn[3]
  assert.equal(spawn[1],path.join(root,'ml/ai-painter/.venv/Scripts/python.exe'))
  assert.deepEqual(spawn[2],['-B',path.join(root,'worker.py'),'--package',f.packageBinding.path,
    '--sha256',f.packageBinding.sha256,'--terminal',f.terminalBinding.path,'--terminal-sha256',f.terminalBinding.sha256])
  assert.equal(options.cwd,root);assert.equal(options.env.CUDA_VISIBLE_DEVICES,'-1')
  assert.equal(options.timeout,119000);assert.equal(options.maxBuffer,8*1024**2)
  assert.equal(options.windowsHide,true);assert.equal(options.encoding,'utf8')
  assert.deepEqual(f.calls.at(-1),['audit',f.ready,f.report])
})

test('another package identity or terminal path is rejected before a child is started',async()=>{
  for(const mismatch of ['package','terminal']){
    const f=fixture()
    if(mismatch==='package')f.ready.packageBinding={...f.packageBinding,sha256:'other'}
    else f.terminalBinding.path='other/worker-terminal.json'
    await assert.rejects(f.run(f.packageBinding,f.terminalBinding))
    assert(!f.calls.some(c=>c[0]==='spawn'||c[0]==='audit'))
  }
})

test('exhausted setup reserve prevents launching the child',async t=>{
  const ticks=[0,119000];t.mock.method(Date,'now',()=>ticks.shift())
  const f=fixture()
  await assert.rejects(f.run(f.packageBinding,f.terminalBinding),/review setup deadline exhausted/)
  assert(!f.calls.some(c=>c[0]==='spawn'))
})

test('inference reaching the shared deadline cannot enter the audit callback',async t=>{
  const ticks=[0,100,120000];t.mock.method(Date,'now',()=>ticks.shift())
  const f=fixture()
  await assert.rejects(f.run(f.packageBinding,f.terminalBinding),/review inference deadline exhausted/)
  assert(!f.calls.some(c=>c[0]==='audit'))
})

test('spawn errors preserve the original error object',async()=>{
  const error=Object.assign(new Error('private simulated child timeout'),{code:'ETIMEDOUT'})
  const f=fixture({spawnSync:()=>({error,status:null})})
  await assert.rejects(f.run(f.packageBinding,f.terminalBinding),e=>e===error)
  assert(!f.calls.some(c=>c[0]==='audit'))
})

test('nonzero exit retains only the bounded stderr tail',async()=>{
  const stderr='discard-this-prefix'+'x'.repeat(4096)
  const f=fixture({spawnSync:()=>({status:2,stderr})})
  await assert.rejects(f.run(f.packageBinding,f.terminalBinding),e=>
    e.actual===2 && e.expected===0 && e.message.startsWith('x'.repeat(4096)) && !e.message.includes('discard-this-prefix'))
  assert(!f.calls.some(c=>c[0]==='audit'))
})

test('malformed JSON and a report from another run are rejected',async()=>{
  for(const stdout of ['not-json',JSON.stringify({path:'other/dry-review/cpu-review.json'})]){
    const f=fixture({spawnSync:()=>({status:0,stdout})})
    await assert.rejects(f.run(f.packageBinding,f.terminalBinding))
    assert(!f.calls.some(c=>c[0]==='audit'))
  }
})

test('an audit rejection is propagated without retrying',async()=>{
  const failure=new Error('specific audit failed'),f=fixture({auditReviewCore:()=>{throw failure}})
  await assert.rejects(f.run(f.packageBinding,f.terminalBinding),e=>e===failure)
  assert.equal(f.calls.filter(c=>c[0]==='spawn').length,1)
})

test('separate adapters retain their own callback and default project root',async()=>{
  const first=fixture({auditReviewCore:()=>1}),second=fixture({auditReviewCore:()=>2})
  assert.deepEqual(await Promise.all([first.run(first.packageBinding,first.terminalBinding),
    second.run(second.packageBinding,second.terminalBinding)]),[1,2])
  assert.equal(first.calls[0][1],process.cwd())
  assert.equal(second.calls[0][1],process.cwd())
})
