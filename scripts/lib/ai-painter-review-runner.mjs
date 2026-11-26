import assert from 'node:assert/strict'

// Reuse the bounded CPU review protocol; each adapter supplies its own bindings and audit.
export function createBoundReviewRunner({ json, loadContext, inside, read, auditReviewCore, spawnSync }) {
 return async function runReview(packageBinding,terminalBinding,{root=process.cwd()}={}){
 const started=Date.now(),spec=json(root,packageBinding)
 const ready=loadContext({projectRoot:root,packageIdentity:spec.packageIdentity,capabilityVersion:spec.capabilityVersion,
  outputRoot:spec.outputRoot,inputEvidence:spec.inputEvidence})
 assert.deepEqual(ready.packageBinding,packageBinding)
 assert.equal(terminalBinding.path,ready.plan.outputRoot+'/worker-terminal.json');read(root,terminalBinding)
 const remaining=120000-(Date.now()-started)-1000
 assert.ok(remaining>0,'review setup deadline exhausted')
 const result=spawnSync(inside(root,'ml/ai-painter/.venv/Scripts/python.exe'),['-B',inside(root,ready.plan.programBindings.reviewWorker.path),
  '--package',packageBinding.path,'--sha256',packageBinding.sha256,'--terminal',terminalBinding.path,'--terminal-sha256',terminalBinding.sha256],
  {cwd:root,env:{...process.env,CUDA_VISIBLE_DEVICES:'-1'},windowsHide:true,timeout:remaining,maxBuffer:8*1024**2,encoding:'utf8'})
 if(result.error)throw result.error
 assert.equal(result.status,0,result.stderr?.slice(-4096))
 const report=JSON.parse(result.stdout)
 assert.equal(report.path,ready.plan.outputRoot+'/dry-review/cpu-review.json')
 assert.ok(Date.now()-started<120000,'review inference deadline exhausted')
 return auditReviewCore(ready,report)
}
}
