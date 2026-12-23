import { writeExclusiveEvidence } from './exclusive-evidence-write.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const sourcePath=fileURLToPath(new URL('../windows/ai-painter-owned-worker-owner.cs',import.meta.url));
const digest=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
// Only the current synchronous compiler call can produce this observation.
// Parsed files, copied Error fields and caller flags cannot recreate it.
const buildFailures=new WeakMap();
export function nativeBuildFailureObservation(error){return buildFailures.get(error)??null;}
export function nativeOwnerSourceIdentity(){return {path:sourcePath,sha256:digest(fs.readFileSync(sourcePath))};}
function put(file, bytes) { return writeExclusiveEvidence(file, bytes); }

// The caller records its first stop reason before attempting the write.
export function writeNativeJobStop(child, reason, terminal) {
  if (terminal || child.exitCode != null || child.signalCode != null) return false;
  const input = child.stdin;
  if (!input.writable || input.destroyed || input.writableEnded || input.writableFinished) return false;
  input.write(Buffer.from(reason).toString('base64') + '\n');
  return true;
}

// Legacy Windows Job receipt. Stream-closure v2 has a separate wire contract.
export function validateNativeJobReceipt({proof, ownerPid, bindingBase64, ownerClosed, protocolError, stdoutBytes, stderrBytes}) {
  return ownerClosed===true
    && !protocolError
    && proof!==null
    && typeof proof==="object"
    && !Array.isArray(proof)
    && Number.isSafeInteger(ownerPid)
    && ownerPid>0
    && proof.ownerPid===ownerPid
    && Number.isSafeInteger(proof.rootPid)
    && proof.rootPid>0
    && typeof proof.rootCreationDateUtc==="string"
    && proof.rootCreationDateUtc.length>0
    && typeof bindingBase64==="string" && bindingBase64.length>0
    && proof.bindingBase64===bindingBase64
    && proof.assignedBeforeResume===true
    && proof.killOnJobClose===true
    && proof.activeProcessesAfterCleanup===0
    && !proof.observationError
    && !proof.cleanupError
    && Number.isSafeInteger(stdoutBytes) && stdoutBytes>=0
    && Number.isSafeInteger(stderrBytes) && stderrBytes>=0
    && proof.stdoutBytes===stdoutBytes
    && proof.stderrBytes===stderrBytes;
}

// A fresh build per invocation avoids accepting an executable from a writable cache.
// These hashes record actual build inputs/outputs; they are not cleanup authorization.
export function createNativeOwnerCommand(executable,args,cwd,deadline,cleanupMs,guardRecord,guardBytes){
  const directory=path.join(path.dirname(guardRecord.startedEvidence),guardRecord.identity+'-native');
  fs.mkdirSync(directory);
  const source=fs.readFileSync(sourcePath);
  assert.equal(digest(source),guardRecord.nativeOwnerSource.sha256,'native owner source changed before build');
  const framework=path.join(process.env.SystemRoot??'C:/Windows','Microsoft.NET','Framework64','v4.0.30319');
  const compiler=path.join(framework,'csc.exe'),compilerSha256=digest(fs.readFileSync(compiler));
  const snapshot=path.join(directory,'owner.cs'),binary=path.join(directory,'owner.exe');put(snapshot,source);
  const remaining=deadline-Date.now();assert(remaining>0,'native build deadline exhausted');
  // Preserve the archived source. A separate, recorded compilation unit only
  // changes the suspended creation call. The Job and cleanup code are shared.
  const restricted=guardRecord.pairedReader===true;
  let readerBuild;
  if(restricted){
    const reader=fileURLToPath(new URL('../windows/ai-painter-paired-reader.cs',import.meta.url));
    const original=source.toString('utf8');
    const call='Check(CreateProcess(executable,command,';
    const declaration='public static class EndpointCpuOwnedJob {';
    assert.equal(original.split(call).length,2);assert.equal(original.split(declaration).length,2);
    const unit=original.replace(declaration,'public static partial class EndpointCpuOwnedJob {')
      .replace(call,'Check(StartRestricted(executable,command,')
      .replace('Check(job!=IntPtr.Zero,"create_job");','if(job==IntPtr.Zero){var failure=new Exception("create_job:"+Marshal.GetLastWin32Error());Stage(binding,job,new ProcessInfo(),false,failure);throw failure;}')
      .replace('Check(ResumeThread(pi.thread)', 'Stage(binding,job,pi,assigned,null);Check(ResumeThread(pi.thread)')
      .replace('try{using(var f=new FileStream(receiptPath+".error"','Stage(binding,job,pi,assigned,ex);try{using(var f=new FileStream(receiptPath+".error"');
    assert.equal(unit.split('Stage(binding,').length,4,'paired stage recording');
    const derived=path.join(directory,'paired-owner.cs'),extra=path.join(directory,'paired-reader.cs');
    const extension=fs.readFileSync(reader);put(derived,Buffer.from(unit));put(extra,extension);
    readerBuild={reader,extra,derived,sha256:digest(extension),ownerSha256:digest(Buffer.from(unit))};
  }
  const compileArgs=['/nologo','/noconfig','/utf8output','/target:exe','/optimize+',...['System.dll','System.Core.dll','System.Web.Extensions.dll'].map(name=>`/reference:${path.join(framework,name)}`),`/out:${binary}`,...(restricted?[readerBuild.derived,readerBuild.extra]:[snapshot])];
  let output;
  try{output=execFileSync(compiler,compileArgs,{cwd,windowsHide:true,shell:false,timeout:remaining,maxBuffer:1024*1024,encoding:'utf8'});}
  catch(error){
    const failurePath=path.join(directory,'build-failure.json'),failureBytes=JSON.stringify({code:error.code??null,status:error.status??null,message:error.message,stdout:String(error.stdout??'').slice(0,8192),stderr:String(error.stderr??'').slice(0,8192)});
    put(failurePath,failureBytes);
    if(Number.isInteger(error.status)&&error.status!==0&&!error.signal
      &&digest(fs.readFileSync(sourcePath))===guardRecord.nativeOwnerSource.sha256&&digest(fs.readFileSync(compiler))===compilerSha256){
      buildFailures.set(error,Object.freeze({schema:'live-native-compiler-failure-v1',runnerPid:process.pid,guardIdentity:guardRecord.identity,guardSha256:digest(Buffer.from(guardBytes)),
        compiler,compilerSha256,exitStatus:error.status,source:guardRecord.nativeOwnerSource,failurePath,failureSha256:digest(Buffer.from(failureBytes)),recordedAtUtc:new Date().toISOString()}));
    }
    throw error;
  }
  assert.equal(digest(fs.readFileSync(sourcePath)),guardRecord.nativeOwnerSource.sha256,'native owner source changed during build');
  assert.equal(digest(fs.readFileSync(compiler)),compilerSha256,'native compiler changed during build');
  assert(Date.now()<deadline,'native build deadline exhausted');
  if(restricted){
    assert.equal(digest(fs.readFileSync(readerBuild.extra)),readerBuild.sha256);
    assert.equal(digest(fs.readFileSync(readerBuild.derived)),readerBuild.ownerSha256);
    assert.equal(digest(fs.readFileSync(readerBuild.reader)),readerBuild.sha256);
  }
  const nativeBuild={source:guardRecord.nativeOwnerSource,...(restricted?{readerBuild}:{}),snapshot,compiler,compilerSha256,binary,binarySha256:digest(fs.readFileSync(binary)),compileArgs,output,recordedAtUtc:new Date().toISOString()};
  put(path.join(directory,'build.json'),JSON.stringify(nativeBuild));
  const observationPath=path.join(directory,'cleanup-observation.json');
  const bindingBase64=Buffer.from(JSON.stringify({guard:guardRecord,guardSha256:digest(Buffer.from(guardBytes)),scope:path.resolve(cwd),nativeBuild})).toString('base64');
  return {executable:binary,args:[executable,cwd,String(deadline),String(cleanupMs),observationPath,bindingBase64,...args],nativeBuild,observationPath,bindingBase64};
}
