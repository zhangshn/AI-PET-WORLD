import { createParameter60OwnedWorker } from './ai-painter-parameter60-owned-worker-v1.mjs';
import { validateParameter60NativeProof } from './parameter60-native-proof.mjs';
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createNativeOwnerCommand, nativeOwnerSourceIdentity } from "./ai-painter-ecology-decode1-native-owner-v2.mjs";

const SELF = fileURLToPath(import.meta.url);
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");

// Pure shape/consistency check, never authority to release a guard. The caller
// below supplies observations from this invocation's retained child and pipes.
export { validateParameter60NativeProof };

// CP60 invocation adapter only: private Job, existing unique active.json, no
// registry writes, service, retries, historical observations or guard recovery.
export function runParameter60OwnedWorker(executable, args, {
  ...options
} = {}) {
  return runOwnedWorker(executable, args, options, 180000);
}

// Same native Job transport; only the separately registered qualification
// package may use its CPU240/GPU720 phase budgets. Legacy callers retain180s.
export function runDecode1EntryQualificationOwnedWorkerV4(executable, args, {
  qualificationPolicy, phase, ...options
} = {}) {
  const logical="data/ai-painter/system-governance/ai-painter-decode1-entry-gpu-qualification-policy-v4.json";
  assert.equal(qualificationPolicy?.path,logical,"exact qualification policy required");
  assert.match(qualificationPolicy.sha256??"",/^[a-f0-9]{64}$/u);
  assert.ok(typeof options.cwd==="string"&&path.isAbsolute(options.cwd),"explicit qualification root required");
  const root=path.resolve(options.cwd),raw=fs.readFileSync(path.join(root,logical));
  assert.equal(hash(raw),qualificationPolicy.sha256,"qualification policy bytes differ");
  const policy=JSON.parse(raw);
  assert.equal(policy.schemaVersion,"ai-painter-decode1-entry-gpu-qualification-policy-v4");
  assert.equal(policy.capabilityVersion,"stage4_mvp256_dry_decode1_entry_gpu_qualification_v4");
  assert.equal(policy.outputRoot,".runtime/ai-painter/decode1-entry-gpu-qualifications-v4");
  assert.deepEqual(policy.allowedModes,["cpu_prepare","gpu_qualify"]);
  assert.equal(policy.executionBoundary.training,false);
  assert.equal(policy.resources.cpuPreparationSeconds,240);
  assert.equal(policy.resources.gpuQualificationSeconds,720);
  assert.ok(phase==="cpu"||phase==="qualification","registered qualification phase required");
  assert.ok(Array.isArray(args)&&args.length===6&&args[0]==="-B"&&args[2]==="--request"&&args[4]==="--request-sha256",
    "fixed qualification worker arguments required");
  assert.equal(path.resolve(args[1]),path.join(root,"ml/ai-painter/scripts/qualify_decode1_entry_gpu_v4.py"));
  assert.ok(typeof args[3]==="string"&&!/[\\:\x00-\x1f]/u.test(args[3])&&!args[3].startsWith("/")
    &&args[3].split("/").every(part=>part&&part!=="."&&part!==".."),"logical qualification request required");
  assert.match(args[5],/^[a-f0-9]{64}$/u);
  const requestRaw=fs.readFileSync(path.join(root,args[3]));
  assert.equal(hash(requestRaw),args[5],"qualification request bytes differ");
  const request=JSON.parse(requestRaw);
  assert.equal(request.schemaVersion,"decode1-entry-gpu-qualification-request-v4");
  assert.match(request.runId??"",/^decode1-entry-qualification-v4-[a-f0-9-]{36}$/u);
  assert.deepEqual(request.policy,qualificationPolicy);
  assert.equal(request.mode,phase==="cpu"?"cpu_prepare":"gpu_qualify","request/phase mismatch");
  assert.equal(request.outputRoot,policy.outputRoot+"/"+request.runId);
  return runOwnedWorker(executable,args,options,phase==="cpu"?240000:720000);
}

const runOwnedWorker = createParameter60OwnedWorker({ SELF, createNativeOwnerCommand, nativeOwnerSourceIdentity, validateParameter60NativeProof });
