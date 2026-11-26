import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Read-only metering for one diagnostic invocation. The entrypoint supplies its
// existing directory reader and exact shared-file selection; each call owns its
// registry baseline, transaction set, guard scope and failure reserve state.
export function createDiagnosticAccounting({directoryBytes,phaseSharedNames=null,fs:filesystem=fs}) {
  const fs=filesystem;
  const RESERVE=65536;
  return function createOwnedAccounting(root,absolute,policy) {
  let scope=null;
  const registryTransactions=new Set();
  const registryRoot=path.resolve(root,".runtime/ai-painter/current-execution-registry");
  const registryShared=["registry.sqlite","registry.sqlite-journal","registry.sqlite-wal","events.jsonl","writer.claim.json"];
  const fileBytes=file=>{if(!fs.existsSync(file))return 0;const st=fs.lstatSync(file);assert(st.isFile()&&!st.isSymbolicLink());return st.size;};
  const registryBaseline=new Map(registryShared.map(name=>[name,fileBytes(path.join(registryRoot,name))]));
  const guardRoot=path.resolve(root,".runtime/ai-painter/owned-worker-guards");
  const observe=value=>{
    const id=value.guardRecord?.identity;
    assert(/^[a-f0-9-]{36}$/.test(id),"actual invocation guard identity required");
    assert.equal(path.resolve(value.nativeBuildDirectory),path.join(guardRoot,id+"-native"));
    for(const [key,suffix] of [["startedEvidence","-started.json"],["terminalEvidence","-terminal.json"],["terminalPath","-guard-terminal.json"]])
      assert.equal(path.resolve(value.guard[key]),path.join(guardRoot,id+suffix));
    scope=value;
  };
  const measure=(streamBytes=null)=>{
    let nativeBytes=0;
    if(scope){
      nativeBytes+=directoryBytes(scope.nativeBuildDirectory);
      for(const file of [scope.guard.startedEvidence,scope.guard.terminalEvidence,scope.guard.terminalPath]){
        if(fs.existsSync(file)){const st=fs.lstatSync(file);assert(st.isFile()&&!st.isSymbolicLink());nativeBytes+=st.size;}
      }
    }
    if(streamBytes===null){const live=scope?.getStreamBytes?.()??{stdout:0,stderr:0};streamBytes=live.stdout+live.stderr;}
    assert(Number.isSafeInteger(streamBytes)&&streamBytes>=0&&streamBytes<=policy.resources.maxStreamBytes);
    const diagnosticBytes=directoryBytes(absolute);
    const phaseSharedBytes=phaseSharedNames===null?null:phaseSharedNames(absolute)
      .reduce((n,name)=>n+fileBytes(path.join(root,policy.outputRoot,name)),0);
    let registryBytes=0;for(const logical of registryTransactions)registryBytes+=directoryBytes(path.join(root,logical));
    for(const name of registryShared)registryBytes+=Math.max(0,fileBytes(path.join(registryRoot,name))-registryBaseline.get(name));
    return {diagnosticBytes,nativeBytes,registryBytes,...(phaseSharedBytes===null?{}:{phaseSharedBytes}),streamBytes,totalBytes:diagnosticBytes+nativeBytes+registryBytes+(phaseSharedBytes??0)+streamBytes};
  };
  let closingFailure=false,atomicCopyBytes=0;
  const requireBudget=(streamBytes=null)=>{
    const value=measure(streamBytes);
    value.atomicCopyBytes=atomicCopyBytes;value.totalBytes+=atomicCopyBytes;
    assert(value.totalBytes<=policy.resources.maxOutputBytes-(closingFailure?0:RESERVE),"diagnostic complete output quota exceeded");
    return value;
  };
  const observeRegistryTransaction=logical=>{
    assert(/^\.runtime\/ai-painter\/current-execution-registry\/transactions\/current-execution-registry-advance-[a-zA-Z0-9-]+$/.test(logical),"actual prepared registry transaction required");
    registryTransactions.add(logical);
  };
  return {observe,measure:()=>{const value=measure();return {...value,atomicCopyBytes,totalBytes:value.totalBytes+atomicCopyBytes};},
    requireBudget,observeRegistryTransaction,maximum:policy.resources.maxOutputBytes,
    beginFailureClosure(){closingFailure=true;},
    beforeAtomicWrite(_logical,bytes){assert(Number.isSafeInteger(bytes)&&bytes>=0);const current=requireBudget();
      assert(current.totalBytes+bytes<=policy.resources.maxOutputBytes-(closingFailure?0:RESERVE),"registry atomic copy exceeds total quota");atomicCopyBytes+=bytes;}};
};
}

// Recursive byte accounting rejects links and non-file directory entries.
export function directoryBytes(absolute){
  let bytes=0;
  for(const row of fs.readdirSync(absolute,{withFileTypes:true})){
    const file=path.join(absolute,row.name),st=fs.lstatSync(file);
    assert(!st.isSymbolicLink(),"private diagnostic output link refused");
    if(st.isDirectory())bytes+=directoryBytes(file);
    else{assert(st.isFile(),"unknown diagnostic output kind");bytes+=st.size;}
  }
  return bytes;
}
