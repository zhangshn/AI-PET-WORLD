import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

function evidenceBytes(value) {
  const serialized = JSON.stringify(value, null, 2);
  assert(typeof serialized === "string", "JSON evidence value required");
  return Buffer.from(serialized + "\n");
}

function publishBytes(file, bytes, replace, filesystem, cryptoProvider) {
  if (replace) {
    const temporary = file + "." + cryptoProvider.randomUUID() + ".tmp";
    filesystem.writeFileSync(temporary, bytes, {flag: "wx"});
    filesystem.renameSync(temporary, file);
  } else {
    filesystem.writeFileSync(file, bytes, {flag: "wx"});
  }
}

// Each diagnostic obtains the current accounting at the time of the write.
export function createDiagnosticEvidenceOutput({absolute, logical, policy, directoryBytes, digest, RESERVE, fs: filesystem = fs, crypto: cryptoProvider = crypto}) {
  let completeAccounting = null;
  function put(name, value, {failure = false, replace = false} = {}) {
    assert(typeof name === "string" && /^[a-z-]+\.json$/.test(name), "private evidence name");
    const bytes = evidenceBytes(value);
    const previousBytes = completeAccounting ? completeAccounting.measure().totalBytes : directoryBytes(absolute);
    const maximum = completeAccounting?.maximum ?? policy.resources.maxOutputBytes;
    assert(previousBytes + bytes.length <= maximum - (failure ? 0 : RESERVE), "diagnostic complete evidence limit");
    publishBytes(path.join(absolute, name), bytes, replace, filesystem, cryptoProvider);
    return {path: logical + "/" + name, sha256: digest(bytes), bytes: bytes.length};
  }
  return {put, setAccounting(value) { completeAccounting = value; }};
}

export function createQualificationEvidenceWriter({logical, check, accounting, out, paths, hash, fs: filesystem = fs, crypto: cryptoProvider = crypto}) {
  return function put(name, data, {replace = false, failure = false} = {}) {
    logical(name);
    assert(name.endsWith(".json"));
    check();
    const bytes = evidenceBytes(data);
    if (failure) assert(bytes.length <= 65536, "bounded first-error evidence");
    accounting.requireBudget(bytes.length);
    const relative = out + "/" + name;
    const file = paths.file(relative);
    const retired = replace ? filesystem.statSync(file).size : 0;
    publishBytes(file, bytes, replace, filesystem, cryptoProvider);
    if (replace) accounting.retired(retired);
    return {path: relative, sha256: hash(bytes), bytes: bytes.length};
  };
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
