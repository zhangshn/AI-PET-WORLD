import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// Evidence IO for one diagnostic output. Directory creation and policy choice
// remain in each entrypoint; accounting is read live for each write.
export function createDiagnosticEvidenceOutput({absolute,logical,policy,directoryBytes,digest,RESERVE,fs:filesystem=fs,crypto:cryptoProvider=crypto}) {
  const fs=filesystem,crypto=cryptoProvider;
  let completeAccounting=null;
const put=(name,value,{failure=false,replace=false}={})=>{
    assert(/^[a-z-]+\.json$/.test(name),"private evidence name");
    const bytes=Buffer.from(JSON.stringify(value,null,2)+"\n");
    const previousBytes=completeAccounting?completeAccounting.measure().totalBytes:directoryBytes(absolute);
    const maximum=completeAccounting?.maximum??policy.resources.maxOutputBytes;
    assert(previousBytes+bytes.length<=maximum-(failure?0:RESERVE),"diagnostic complete evidence limit");
    const file=path.join(absolute,name);
    if(replace){const tmp=file+"."+crypto.randomUUID()+".tmp";fs.writeFileSync(tmp,bytes,{flag:"wx"});fs.renameSync(tmp,file);}
    else fs.writeFileSync(file,bytes,{flag:"wx"});
    return {path:logical+"/"+name,sha256:digest(bytes),bytes:bytes.length};
  };
  return {put,setAccounting(value){completeAccounting=value;}};
}

// Policy-relative diagnostic roots share the same exclusive directory setup.
export function createPolicyDiagnosticOutput({root,prefix,policy,directoryBytes,digest,RESERVE,fs:filesystem=fs,crypto:cryptoProvider=crypto}) {
  const fs=filesystem,crypto=cryptoProvider;

  const runId=prefix+"-"+crypto.randomUUID(),logical=policy.outputRoot+"/"+runId,absolute=path.join(root,logical);
  fs.mkdirSync(path.dirname(absolute),{recursive:true});fs.mkdirSync(absolute);
  assert.equal(fs.realpathSync(absolute),path.join(fs.realpathSync(path.join(root,".runtime")),...policy.outputRoot.split("/").slice(1),runId));
  const {put,setAccounting}=createDiagnosticEvidenceOutput({absolute,logical,policy,directoryBytes,digest,RESERVE,fs,crypto});
  return {runId,logical,absolute,put,setAccounting};
}
