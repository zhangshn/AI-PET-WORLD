// Stream transport only. No receipt authority, process ownership, filesystem,
// resource admission or cleanup. The caller retains all live-call state.
import assert from "node:assert/strict"
import path from "node:path"

// Parsing is still per frame; expensive disk accounting is once per incoming
// block and again at finalization. No disk total is cached between callbacks.
export function consumeNativeOwnerChunk(pending,chunk,{onFrame,onError,onOverflow,account}){
 let input=pending+chunk.toString("ascii"),index,frames=0;
 while((index=input.indexOf("\n"))>=0){
  const line=input.slice(0,index).trimEnd();input=input.slice(index+1);frames++;
  try{onFrame(line)}catch(error){onError(error)}
 }
 if(input.length>65536){onOverflow();input="";}
 if(frames)try{account()}catch(error){onError(error)}
 return input;
}
// The standard owner sends stdout, stderr, and one terminal proof. Completion
// owners additionally validate their own timing frames before finalization.
function nativeFrameBytes(line) {
  const encoded = line.slice(2)
  const bytes = Buffer.from(encoded, 'base64')
  assert.equal(bytes.toString('base64'), encoded)
  return bytes
}

export function parseNativeTerminalProof(line, previous, maximumBytes) {
  assert.equal(previous, null)
  const raw = nativeFrameBytes(line)
  assert.ok(raw.length <= maximumBytes, 'native proof envelope exceeded')
  const proof = JSON.parse(raw.toString('utf8'))
  assert.ok(proof && typeof proof === 'object' && !Array.isArray(proof), 'native proof must be an object')
  return proof
}

export function createNativeFrameConsumer({counts, buffers, streamLimit, proofLimit, observeBytes, onProof, stop, onError, onOverflow, account, onBufferedData}) {
  assert.ok(typeof account === 'function' || typeof onBufferedData === 'function', 'stream output accounting required')
  let proof = null
  function onFrame(line) {
    if (line.startsWith('R:')) {
      proof = parseNativeTerminalProof(line, proof, proofLimit)
      onProof(proof)
      return
    }
    if (!line.startsWith('O:') && !line.startsWith('E:')) throw new Error('unknown native frame')
    const name = line[0] === 'O' ? 'stdout' : 'stderr'
    const raw = nativeFrameBytes(line)
    counts[name] += raw.length
    const total = counts.stdout + counts.stderr
    observeBytes(total)
    if (total > streamLimit) stop('stream_limit')
    else {
      buffers[name].push(raw)
      onBufferedData?.(total)
    }
  }
  // Older transports account each data frame as it is buffered.
  const handlers = {onFrame, onError, onOverflow, account: account ?? (() => {})}
  return (pending, chunk) => consumeNativeOwnerChunk(pending, chunk, handlers)
}

// Install only AFTER retained error/close listeners. An asynchronous spawn
// failure has no child PID and must follow those original failure handlers.
export function deferCompletionParserUntilSpawn(child,create,onReady,onFailure){
 assert(child.listenerCount("error")>0&&child.listenerCount("close")>0,"retained failure listeners required before parser startup");
 child.once("spawn",()=>{try{
   assert(Number.isInteger(child.pid)&&child.pid>0,"real spawned owner PID required");
   onReady(create(child.pid));
 }catch(error){onFailure(error)}});
}
// Terminal-frame observation only closes this call's control-writing window;
// it grants no cleanup authority. Every control error still reaches the same
// strict protocol-error handler, including a write already in flight.
export function createRetainedNativeStopSender(child,{isClosed,isSettled,hasTerminalFrame,onError}){
 let sent=false;
 child.stdin.on("error",onError);
 return reason=>{
  if(sent||isClosed()||isSettled()||hasTerminalFrame()||child.exitCode!==null||child.signalCode!==null
    ||child.stdin.destroyed||!child.stdin.writable||child.stdin.writableEnded||child.stdin.writableFinished)return false;
  sent=true;
  child.stdin.write(Buffer.from(reason).toString("base64")+"\n");
  return true;
 };
}
// Capture an already observed execution/transport failure before the later
// fixture, cleanup and receipt checks. This selects error precedence only;
// every existing acceptance and cleanup condition still fails closed.
export function primaryErrorBeforeNativeFinalization({primaryError=null,stopReason=null,protocolError=null,proof=null}){
 if(primaryError)return primaryError;
 if(stopReason)return new Error(stopReason);
 if(protocolError)return new Error(protocolError);
 if(typeof proof?.stopReason==="string"&&proof.stopReason)return new Error(proof.stopReason);
 if(Number.isInteger(proof?.exitCode)&&proof.exitCode!==0)
  return Object.assign(new Error(`worker_exit_${proof.exitCode}`),{status:proof.exitCode});
 return null;
}

// This checks the stream capture fields. Each caller separately tracks its live receipts.
export function validateNativeReceipt({proof, ownerPid, bindingBase64, ownerClosed, protocolError, stdoutBytes, stderrBytes}) {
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
    && proof.stderrBytes===stderrBytes
    && proof.streamClosureVersion==="bounded-stream-capture-v2"
    && proof.stdoutClosed===true
    && proof.stderrClosed===true
    && proof.transportCompleted===true
    && proof.streamCaptureError===null
    && proof.streamTransportError===null;
}

// The registered runtime may be a junction. Only translate an immediate child
// of the explicitly declared directory. The caller checks the physical scope.
export function resolveStreamFixtureTarget(declaredParent, physicalParent, requestedChild) {
  const child = path.resolve(requestedChild);
  if (path.dirname(child) === path.resolve(declaredParent)) {
    return path.join(physicalParent, path.basename(child));
  }
  return child;
}

const SAFE_FAILURE_REASONS=new Set(["wall_timeout","cleanup_deadline","stream_limit","output_budget","native_protocol_error","native_frame_overflow","incomplete_frame",
 "stdout_close_failed","stderr_close_failed","stream_capture_error","stream_transport_error","native worker failed or cleanup unknown",
 "CPU registry keeper child cleanup unknown; connections retained","current CPU fixture cleanup required",
 "stream close unconfirmed","stream forwarding deadline",
 "same live CPU call required","same retained CPU call must confirm all fixture links removed","current native failure call required",
 "native failure parent changed","native failure source changed","native failure runtime changed","native failure evidence budget",
 "native failure evidence already exhausted","native failure root differs"]);
const SAFE_FAILURE_CODES=new Set(["ENOENT","EACCES","EPERM","EBUSY","EEXIST","ETIMEDOUT","ENOSPC","EIO","EINVAL","EPIPE","ERR_ASSERTION","OWNED_GUARD_BUSY"]);

export function isKnownNativeStopReason(reason) {
  return SAFE_FAILURE_REASONS.has(reason);
}

export function describeNativeFailure(error, isResourceGuardMessage) {
  // An error supplied by a dependency can expose fields through accessors.
  // An unreadable diagnostic must not replace the original failure.
  const unreadableFields = [];
  function readField(key) {
    try {
      return error?.[key];
    } catch {
      unreadableFields.push(key);
      return undefined;
    }
  }

  const name = readField("name");
  const codeValue = readField("code");
  const text = readField("message");
  const errno = readField("errno");
  const status = readField("status");
  const syscall = readField("syscall");
  const type = ["Error", "AssertionError", "TypeError", "SyntaxError", "RangeError"].includes(name) ? name : "Error";
  const code = SAFE_FAILURE_CODES.has(codeValue) ? codeValue : null;
  const message = typeof text === "string" ? text : "";
  const resource = isResourceGuardMessage?.(message) === true;
  const known = resource ? "gpu_resource_guard" : [...SAFE_FAILURE_REASONS].find(
    reason => message === reason || message.startsWith(reason + "\n")
  );
  let reason = known;
  if (!reason) {
    if (/^worker_exit_[0-9]{1,3}$/u.test(message) && Number(message.slice(12)) <= 255) reason = message;
    else if (code === "ERR_ASSERTION") reason = "contract_assertion";
    else reason = code ? "native_io_failure" : "runtime_exception";
  }

  const record = {type, code, reason, messageRecorded: Boolean(known), untrustedMessageSuppressed: !known, rawStackRecorded: false};
  if (resource) record.message = message;
  if (Number.isSafeInteger(errno) && Math.abs(errno) <= 2147483647) record.errno = errno;
  if (Number.isSafeInteger(status) && status >= -1 && status <= 255) record.exitStatus = status;
  if (["open", "read", "write", "mkdir", "rename", "unlink", "stat", "lstat", "fstat", "spawn"].includes(syscall)) {
    record.operation = syscall;
  }
  if (unreadableFields.length) record.unreadableFields = unreadableFields;
  return record;
}

export function boundedNativeFailureMetadata(error) {
  return describeNativeFailure(error);
}

export function describeNativeStreamClosure(proof, streamBytes) {
  return {
    closureVersion: proof?.streamClosureVersion === "bounded-stream-capture-v2" ? proof.streamClosureVersion : null,
    stdoutClosed: typeof proof?.stdoutClosed === "boolean" ? proof.stdoutClosed : null,
    stderrClosed: typeof proof?.stderrClosed === "boolean" ? proof.stderrClosed : null,
    transportCompleted: typeof proof?.transportCompleted === "boolean" ? proof.transportCompleted : null,
    captureErrorPresent: proof?.streamCaptureError == null ? null : true,
    transportErrorPresent: proof?.streamTransportError == null ? null : true,
    streamBytes,
  };
}
