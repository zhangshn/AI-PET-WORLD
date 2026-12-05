import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import {writeExclusiveEvidence} from './exclusive-evidence-write.mjs'

// Shared bounded publication only; no training entrypoint or task scheduling.
export const heartbeatPublicationRule = Object.freeze({
  maxReplaceAttempts: 21, retryDelayMilliseconds: 100, maxWaitMilliseconds: 2000,
  sameStagedBytesOnly: true, preservePreviousHeartbeat: true, automaticTrainingRetries: 0,
});

export function replaceHeartbeatFile(temporary, target, {
  rename = fs.renameSync,
  pause = milliseconds => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds),
  now = () => performance.now(),
} = {}) {
  // Retry only publication of these exact staged bytes. A bounded sharing
  // violation is not a model retry; permanent errors still fail closed. Keep
  // the old heartbeat readable, and never delete it to force replacement.
  const started = now();
  let lastError;
  let attempts = 0;
  const elapsed = () => Math.max(0, now() - started);
  const fail = error => {
    error.heartbeatPublication = { ...heartbeatPublicationRule, attempts, elapsedMilliseconds: elapsed(),
      temporary, target, errorCode: error.code ?? null };
    throw error;
  };
  while (attempts < heartbeatPublicationRule.maxReplaceAttempts) {
    if (lastError && elapsed() >= heartbeatPublicationRule.maxWaitMilliseconds) fail(lastError);
    attempts += 1;
    try {
      rename(temporary, target);
      return { attempts, elapsedMilliseconds: elapsed(), recovered: attempts > 1 };
    } catch (error) {
      lastError = error;
      const remaining = heartbeatPublicationRule.maxWaitMilliseconds - elapsed();
      if (!["EPERM", "EACCES", "EBUSY"].includes(error.code)
        || attempts >= heartbeatPublicationRule.maxReplaceAttempts || remaining <= 0) fail(error);
      pause(Math.min(heartbeatPublicationRule.retryDelayMilliseconds, remaining));
    }
  }
}

export function guardedHeartbeat(heartbeat, onFailure) {
  try { heartbeat(); return true; }
  catch (error) { onFailure(error); return false; }
}

export function ownedWorkerIsRunning(child) {
  return Boolean(child && child.exitCode === null && child.signalCode === null && Number.isInteger(child.pid) && child.pid > 0);
}

// Phase workers use compact JSON and the identity fields supplied by their own protocol.
export function writePhaseHeartbeat(target, identity) {
  const heartbeat = JSON.parse(fs.readFileSync(target, "utf8"))
  for (const [field, expected] of Object.entries(identity)) {
    assert.equal(heartbeat[field], expected)
  }
  heartbeat.heartbeatAtUtc = new Date().toISOString()
  const staged = target + ".staged-" + crypto.randomUUID()
  fs.writeFileSync(staged, JSON.stringify(heartbeat), {flag: "wx"})
  return replaceHeartbeatFile(staged, target)
}

export function writeOwnedHeartbeat(target, identity, publicationOptions) {
  const heartbeat = JSON.parse(fs.readFileSync(target, "utf8"))
  assert.equal(heartbeat.runId, identity.runId)
  assert.equal(heartbeat.processId, identity.processId)
  heartbeat.heartbeatAtUtc = new Date().toISOString()
  const temporary = `${target}.staged-${process.pid}-${crypto.randomBytes(6).toString("hex")}`
  writeExclusiveEvidence(temporary, `${JSON.stringify(heartbeat, null, 2)}\n`)
  return replaceHeartbeatFile(temporary, target, publicationOptions)
}

function heartbeatErrorDetails(reason) {
  return {
    name: reason.name ?? null,
    message: String(reason.message ?? reason),
    stack: String(reason.stack ?? reason),
    code: reason.code ?? null,
    errno: reason.errno ?? null,
    syscall: reason.syscall ?? null,
    path: reason.path ?? null,
    dest: reason.dest ?? null,
    heartbeatPublication: reason.heartbeatPublication ?? null,
  }
}

export function heartbeatFailureEvidence(reason) {
  if (!reason) return null
  if (reason instanceof AggregateError && Array.isArray(reason.errors) && reason.errors.length === 2
    && reason.cause instanceof Error && reason.errors[0] === reason.cause && reason.errors[1] instanceof Error) {
    return {
      ...heartbeatErrorDetails(reason.cause),
      secondaryErrors: reason.errors.slice(1).map(heartbeatErrorDetails),
    }
  }
  return heartbeatErrorDetails(reason)
}
