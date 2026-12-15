import { sameSourceFactIds as sameStringSet } from "../runtime-core/source-fact-identity"
import {runtimeWorkingDirectory,resolveRuntimePath} from '../../../scripts/lib/runtime-working-directory.mjs'
import { mkdir, readFile, open, rename, rm, lstat } from "node:fs/promises"
import { createHash, randomUUID } from "node:crypto"
import { hostname } from "node:os"
import { dirname, join} from 'node:path'

import type { GameMapRuntimeFrame } from "./game-map-runtime-frame-schema"
import { isGameMapRuntimeFrame } from "./game-map-runtime-frame-schema"
import { assertRuntimePathSegment } from "../runtime/runtime-path-security"
import { requiresNaturalWorldPlayerGrant } from "../runtime/natural-world-client-access"

// The v1 compositor record carries no verified natural-world Painter or review identity.
function legacyFrameLacksNaturalAuthority(frame: GameMapRuntimeFrame): boolean {
  return frame.schemaVersion === "game-map-runtime-frame-v1" && requiresNaturalWorldPlayerGrant(frame.worldId)
}

// The schema validates each layer separately. The builder binds both to
// one world snapshot, so a manifest from a different frame is never valid.
function matchesFrameIdentity(frame: GameMapRuntimeFrame): boolean {
  const manifest = frame.composition
  return manifest.ownerId === frame.ownerId && manifest.worldId === frame.worldId &&
    manifest.tick === frame.tick && manifest.structureId === frame.structureId &&
    manifest.gameMapFrameId === frame.gameMapFrameId && sameStringSet(manifest.sourceFactIds, frame.sourceFactIds) &&
    (manifest.compositeOutput === null || sameStringSet(manifest.compositeOutput.sourceFactIds, frame.sourceFactIds))
}

export type GameMapRuntimeFrameRecord = {
  recordId: string
  ownerId: string
  worldId: string
  tick: number
  sourceFactIds: string[]
  createdAt: string
  runtimeFrame: GameMapRuntimeFrame
  canShowInWorld: boolean
  tags: string[]
}

export type GameMapRuntimeFrameReadResult = {
  status: "found" | "empty" | "invalid" | "failed"
  record: GameMapRuntimeFrameRecord | null
  path: string
  warnings: string[]
  tags: string[]
}

export type GameMapRuntimeFrameWriteResult = {
  status: "written" | "blocked_invalid_runtime_frame" | "failed"
  record: GameMapRuntimeFrameRecord | null
  recordPath: string | null
  latestPath: string
  warnings: string[]
  tags: string[]
}

export async function writeGameMapRuntimeFrameRecord(input: {
  runtimeFrame: GameMapRuntimeFrame
  createdAt?: string
  outputRoot?: string
}): Promise<GameMapRuntimeFrameWriteResult> {
  const { outputRoot } = input
  const latestPath = getLatestGameMapRuntimeFramePath(outputRoot)
  const schemaValid = isGameMapRuntimeFrame(input.runtimeFrame) && matchesFrameIdentity(input.runtimeFrame)
  if (!schemaValid || legacyFrameLacksNaturalAuthority(input.runtimeFrame)) {
    return {
      status: "blocked_invalid_runtime_frame",
      record: null,
      recordPath: null,
      latestPath,
      warnings: [schemaValid ? "legacy_runtime_frame_missing_natural_world_authority" : "runtime_frame_schema_invalid"],
      tags: ["game_map_runtime_frame_write", "blocked"],
    }
  }

  // Freeze this call's payload before the first asynchronous filesystem step.
  const runtimeFrame = structuredClone(input.runtimeFrame)
  const createdAt = input.createdAt ?? new Date().toISOString()
  const record: GameMapRuntimeFrameRecord = {
    recordId: `game-map-runtime-frame-record-${runtimeFrame.worldId}-${runtimeFrame.tick}-${safeTimestamp(createdAt)}-${randomUUID()}`,
    ownerId: runtimeFrame.ownerId,
    worldId: runtimeFrame.worldId,
    tick: runtimeFrame.tick,
    sourceFactIds: runtimeFrame.sourceFactIds,
    createdAt,
    runtimeFrame,
    canShowInWorld: runtimeFrame.worldPageContract.canShowInWorld,
    tags: [
      "game_map_runtime_frame_record",
      runtimeFrame.worldPageContract.canShowInWorld
        ? "world_page_ready"
        : "world_page_blocked_until_composite_map",
      "written_from_game_map_runtime_frame",
    ],
  }

  let recordPath: string | null = null
  let lock: Awaited<ReturnType<typeof open>> | null = null
  let lockPath = ""
  let lockBytes = ""
  let prepared = false
  const warnings: string[] = []
  try {
    const worldLatestPath = getWorldLatestGameMapRuntimeFramePath(record.worldId, outputRoot)
    const transactionPath = `${worldLatestPath}.transaction.json`
    lockPath = `${worldLatestPath}.lock`
    await mkdir(dirname(worldLatestPath), { recursive: true })
    // Exclusive creation works across calls, module instances and processes.
    // Existing locks are never inferred stale from a PID or a timestamp.
    try {
      lock = await open(lockPath, "wx")
    } catch (error) {
      if (readErrorCode(error) !== "EEXIST") throw error
      try {
        return await recoverFrameWrite(runtimeFrame, outputRoot)
      } catch (recoveryError) {
        warnings.push(`game_map_runtime_frame_recovery_refused:${readErrorCode(recoveryError) ?? "unverified"}`)
        throw error
      }
    }
    const lease = lock
    const transactionId = randomUUID()
    const recordBytes = jsonBytes(record)
    const previousRaw = await readOptionalFile(worldLatestPath)
    const previousRecordSha256 = previousRaw === null ? null : sha256(previousRaw)
    lockBytes = jsonBytes({
      schemaVersion: "game-map-runtime-frame-write-lock-v1", transactionId,
      ownerId: record.ownerId, worldId: record.worldId, tick: record.tick, index: resolveRuntimePath(worldLatestPath),
      recordId: record.recordId, recordSha256: sha256(recordBytes), previousRecordSha256,
      programSha256: publicationCodeHash(), ...await ownerProof(lease),
    })
    await lock.writeFile(lockBytes, "utf8")
    await lock.sync()

    const publication = await readPublicationState(record.worldId, outputRoot)
    if (publication.warning) throw storeError(publication.warning)
    let predecessor = null
    if (previousRaw !== null) {
      const previous = normalizeGameMapRuntimeFrameRecord(JSON.parse(previousRaw))
      if (!previous || previous.worldId !== record.worldId) {
        throw storeError("game_map_runtime_frame_previous_record_invalid")
      }
      await assertCommittedRecord(publication.journal, previous, previousRaw, outputRoot)
      if (record.ownerId !== previous.ownerId) throw storeError("game_map_runtime_frame_owner_mismatch")
      predecessor = {recordId: previous.recordId, tick: previous.tick}
      const prior = publication.journal
      if (prior?.leaseSha256 && uuid(prior.transactionId) && jsonBytes(previous.runtimeFrame) === jsonBytes(runtimeFrame)) {
        const archived = join(dirname(worldLatestPath), "transactions", prior.transactionId + ".recovered.lock")
        const bytes = await recoveryBytes(archived)
        if (bytes !== null) {
          requireRecovery(sha256(bytes) === prior.leaseSha256 && JSON.parse(bytes).transactionId === prior.transactionId,
            "archive_conflict")
          const refreshed = await readPublicationState(record.worldId, outputRoot)
          requireRecovery(!refreshed.warning && refreshed.fingerprint === publication.fingerprint &&
            await readOptionalFile(worldLatestPath) === previousRaw, "evidence_changed")
          await releaseOwnedLock(lease, lockPath, lockBytes)
          lock = null
          return recoveredWrite(previous, outputRoot)
        }
      }
      if (record.tick < previous.tick) {
        throw storeError("game_map_runtime_frame_stale_tick")
      }
    } else if (publication.journal !== null) {
      throw storeError("game_map_runtime_frame_previous_record_missing")
    }

    recordPath = getGameMapRuntimeFrameRecordPath(record, outputRoot)
    await mkdir(getGameMapRuntimeFrameRecordDir(record, outputRoot), { recursive: true })
    const transactionDir = join(dirname(worldLatestPath), "transactions")
    await mkdir(transactionDir, { recursive: true })
    const intent = {
      schemaVersion: "game-map-runtime-frame-transaction-v1",
      transactionId, state: "prepared", recordPath, latestPath, worldLatestPath,
      recordId: record.recordId, recordSha256: sha256(recordBytes),
      worldId: record.worldId, tick: record.tick,
      previousRecordSha256, previous: predecessor, leaseSha256: sha256(lockBytes),
      createdAtUtc: new Date().toISOString(),
    }
    const intentBytes = jsonBytes(intent)
    const assertLease = () => releaseOwnedLock(lease, lockPath, lockBytes, "verify")
    // The previous check can be separated from the rename by durable writes.
    // Compare the exact predecessor under our lease at the switch itself.
    async function assertPending(expectedIndex: string | null) {
      if (await readOptionalFile(transactionPath) !== intentBytes ||
          await readOptionalFile(worldLatestPath) !== expectedIndex) {
        throw storeError("game_map_runtime_frame_publication_changed")
      }
      await assertLease()
    }
    async function assertStaged(expectedIndex: string | null) {
      if (await readOptionalFile(intent.recordPath) !== recordBytes) {
        throw storeError("game_map_runtime_frame_staged_record_conflict")
      }
      await assertPending(expectedIndex)
    }

    // Preserve the original intent even after the active journal commits.
    // Any failure from here retains this call's lock and all written evidence.
    prepared = true
    await writeExclusive(join(transactionDir, `${transactionId}.prepared.json`), intentBytes)
    await writeAtomic(transactionPath, intentBytes, async () => {
      const head = await readPublicationState(record.worldId, outputRoot)
      if (head.warning || head.fingerprint !== publication.fingerprint ||
          await readOptionalFile(worldLatestPath) !== previousRaw) {
        throw storeError("game_map_runtime_frame_publication_changed")
      }
      await assertLease()
    })
    await writeExclusive(recordPath, recordBytes)
    await writeAtomic(worldLatestPath, recordBytes, () => assertStaged(previousRaw))
    const committed = {
      ...intent, state: "committed",
      committedAtUtc: new Date().toISOString(),
    }
    try {
      const committedBytes = jsonBytes(committed)
      const receipt = join(transactionDir, `${transactionId}.committed.json`)
      await writeExclusive(receipt, committedBytes)
      await writeAtomic(transactionPath, committedBytes, async () => {
        if (await readOptionalFile(receipt) !== committedBytes) throw storeError("game_map_runtime_frame_commit_conflict")
        await assertStaged(recordBytes)
      })
    } catch (error) {
      // Only undo this call's exact, still-prepared switch. A changed lease,
      // newer index or uncertain commit must never be overwritten. Retain
      // the journal and lock so the old bytes cannot pass for a new tick.
      if (previousRaw !== null) {
        try {
          await assertPending(recordBytes)
          await writeAtomic(worldLatestPath, previousRaw, () => assertPending(recordBytes))
        } catch (restoreError) {
          warnings.push(`game_map_runtime_frame_restore_blocked:${readErrorCode(restoreError) ?? "unknown"}`)
        }
      }
      throw error
    }

    // Root latest is a best-effort diagnostic only, outside the world commit.
    // A diagnostic failure must not invalidate another world's publication.
    try {
      await writeAtomic(latestPath, recordBytes)
    } catch (error) {
      warnings.push(`game_map_runtime_frame_diagnostic_write_failed:${readErrorCode(error) ?? "unknown"}`)
    }
    await releaseOwnedLock(lock, lockPath, lockBytes)
    lock = null

    return {
      status: "written",
      record,
      recordPath,
      latestPath,
      warnings,
      tags: ["game_map_runtime_frame_write", "written"],
    }
  } catch (error) {
    // A preflight refusal created no publication intent. Release only the
    // lease acquired by this live call; unknown or replaced locks stay intact.
    if (lock && !prepared) {
      try {
        await releaseOwnedLock(lock, lockPath, lockBytes)
        lock = null
      } catch (releaseError) {
        warnings.push(`game_map_runtime_frame_lock_release_failed:${readErrorCode(releaseError) ?? "unknown"}`)
      }
    }
    if (lock) await lock.close().catch(() => undefined)
    return {
      status: "failed",
      record,
      recordPath,
      latestPath,
      warnings: [...warnings, `game_map_runtime_frame_write_failed:${readErrorCode(error) ?? "unknown"}`],
      tags: ["game_map_runtime_frame_write", "failed"],
    }
  }
}

export async function readLatestGameMapRuntimeFrameRecord(input?: {
  ownerId?: string
  worldId?: string
  currentTick?: number
  currentSourceFactIds?: string[]
  filePath?: string
  outputRoot?: string
}): Promise<GameMapRuntimeFrameReadResult> {
  // Do not let a caller change the lookup identity or storage root during I/O.
  if (input) input = { ...input, currentSourceFactIds: input.currentSourceFactIds?.slice() }
  if (!input?.filePath && !input?.worldId) {
    return invalid(getLatestGameMapRuntimeFramePath(input?.outputRoot), ["world_id_required_for_runtime_frame_read"])
  }
  let filePath: string
  try {
    filePath = input?.filePath ?? getWorldLatestGameMapRuntimeFramePath(input!.worldId!, input?.outputRoot)
  } catch {
    return invalid(getLatestGameMapRuntimeFramePath(), ["world_id_invalid"])
  }

  try {
    let before = input?.worldId
      ? await readPublicationState(input.worldId, input.outputRoot, filePath)
      : null
    if (before?.warning) return invalid(filePath, [before.warning])
    const raw = await readOptionalFile(filePath)
    if (raw === null) {
      // A first publication can start between the journal lookup and a missing
      // index. Apply the same transaction check as for a populated slot.
      if (before && input?.worldId) {
        const after = await readPublicationState(input.worldId, input.outputRoot, filePath)
        if (after.warning) return invalid(filePath, [after.warning])
        if (before.fingerprint !== after.fingerprint) {
          return invalid(filePath, ["game_map_runtime_frame_transaction_changed_during_read"])
        }
      }
      if (before?.journal) {
        return invalid(filePath, ["game_map_runtime_frame_committed_record_missing"])
      }
      return {
        status: "empty", record: null, path: filePath,
        warnings: ["game_map_runtime_frame_record_missing"],
        tags: ["game_map_runtime_frame_read", "empty"],
      }
    }
    const parsed = JSON.parse(raw) as Partial<GameMapRuntimeFrameRecord>
    const record = normalizeGameMapRuntimeFrameRecord(parsed)

    if (!record) {
      return invalid(filePath, ["game_map_runtime_frame_record_schema_invalid"])
    }
    if (legacyFrameLacksNaturalAuthority(record.runtimeFrame)) {
      return invalid(filePath, ["legacy_runtime_frame_missing_natural_world_authority"])
    }

    // Explicit historical reads may omit worldId. Once it is known, bracket
    // a second read with journal snapshots instead of trusting the first one.
    if (!before) {
      before = await readPublicationState(record.worldId, input?.outputRoot, filePath)
      if (before.warning) return invalid(filePath, [before.warning])
      if (await readOptionalFile(filePath) !== raw) {
        return invalid(filePath, ["game_map_runtime_frame_record_changed_during_read"])
      }
    }
    if (resolveRuntimePath(filePath) === resolveRuntimePath(getWorldLatestGameMapRuntimeFramePath(record.worldId, input?.outputRoot))) {
      await assertCommittedRecord(before.journal, record, raw, input?.outputRoot)
      if (await readOptionalFile(filePath) !== raw) {
        return invalid(filePath, ["game_map_runtime_frame_record_changed_during_read"])
      }
    }
    // A peer may commit while the immutable copy is being read.
    const publication = await readPublicationState(input?.worldId ?? record.worldId, input?.outputRoot, filePath)
    if (publication.warning) return invalid(filePath, [publication.warning])
    if (before && before.fingerprint !== publication.fingerprint) {
      return invalid(filePath, ["game_map_runtime_frame_transaction_changed_during_read"])
    }

    const warnings = validateCurrentRuntimeFrameRecord(record, input)
    if (warnings.length > 0) {
      return {
        status: "invalid",
        record,
        path: filePath,
        warnings,
        tags: ["game_map_runtime_frame_read", "invalid"],
      }
    }

    return {
      status: "found",
      record,
      path: filePath,
      warnings: [],
      tags: ["game_map_runtime_frame_read", "found"],
    }
  } catch (error) {
    const code = readErrorCode(error)
    if (code === "ENOENT") {
      return {
        status: "empty",
        record: null,
        path: filePath,
        warnings: ["game_map_runtime_frame_record_missing"],
        tags: ["game_map_runtime_frame_read", "empty"],
      }
    }

    return {
      status: "failed",
      record: null,
      path: filePath,
      warnings: [`game_map_runtime_frame_read_failed:${code ?? "unknown"}`],
      tags: ["game_map_runtime_frame_read", "failed"],
    }
  }
}

// The lease and the immutable prepared receipt must agree. Legacy locks
// containing only a PID and transaction ID never grant recovery authority.
function publicationCodeHash(): string {
  return sha256([writeGameMapRuntimeFrameRecord, recoverFrameWrite, acquireRecoveryClaim,
    assertDeadOwner, ownerProof, readLease, recoveryBytes, readPublicationState, recoveredWrite, assertCommittedRecord, writeAtomic,
    normalizeGameMapRuntimeFrameRecord, matchesFrameIdentity, isGameMapRuntimeFrame,
    legacyFrameLacksNaturalAuthority, sameStringSet, writeExclusive, releaseOwnedLock, getGameMapRuntimeFrameRecordPath,
    getWorldLatestGameMapRuntimeFramePath, jsonBytes, sha256, uuid, requireRecovery].map(fn => Function.prototype.toString.call(fn)).join("\n"))
}

async function ownerProof(handle: Awaited<ReturnType<typeof open>>) {
  const stat = await handle.stat({ bigint: true })
  return {
    host: hostname(), pid: process.pid, processStartMs: performance.timeOrigin,
    dev: String(stat.dev), ino: String(stat.ino), birth: String(stat.birthtimeNs),
    lockToken: randomUUID(), acquiredAtUtc: new Date().toISOString(),
  }
}

type OwnerProof = Awaited<ReturnType<typeof ownerProof>>
function requireRecovery(ok: unknown, reason: string): asserts ok {
  if (!ok) throw storeError("game_map_runtime_frame_recovery_" + reason)
}

function assertDeadOwner(owner: OwnerProof) {
  requireRecovery(owner.host === hostname() && Number.isSafeInteger(owner.pid) &&
    owner.pid > 0 && owner.pid !== process.pid && Number.isFinite(owner.processStartMs) &&
    owner.processStartMs > 0 && owner.processStartMs <= Date.parse(owner.acquiredAtUtc) + 1 &&
    Date.parse(owner.acquiredAtUtc) <= Date.now() && uuid(owner.lockToken), "owner_unknown_or_live")
  // As for a world transition, only a local ESRCH proves absence. A reused
  // PID, a permission error or a clock observation cannot authorize takeover.
  let absent = false
  try { process.kill(owner.pid, 0) } catch (error) { absent = readErrorCode(error) === "ESRCH" }
  requireRecovery(absent, "owner_unknown_or_live")
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(value)
}

async function recoveryBytes(filePath: string): Promise<string | null> {
  let stat
  try { stat = await lstat(filePath) } catch (error) {
    if (readErrorCode(error) === "ENOENT") return null
    throw error
  }
  requireRecovery(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1, "file_identity")
  return readFile(resolveRuntimePath(filePath), "utf8")
}

async function readLease(filePath: string) {
  const raw = await recoveryBytes(filePath)
  requireRecovery(raw, "lease_missing")
  const value = JSON.parse(raw)
  const stat = await lstat(filePath, { bigint: true })
  requireRecovery(jsonBytes(value) === raw && stat.isFile() && stat.nlink === BigInt(1) &&
    value.dev === String(stat.dev) && value.ino === String(stat.ino) &&
    value.birth === String(stat.birthtimeNs) && stat.ino !== BigInt(0), "lease_identity")
  return {raw, value}
}

// Each interrupted reclaimer leaves its own exclusive claim. A successor
// must prove the entire chain dead. Nobody unlinks a competing claim.
async function acquireRecoveryClaim(prefix: string, transactionId: string, leaseHash: string) {
  const earlier: {claim: string; raw: string}[] = []
  let parent = leaseHash
  // Bound inspection work independently of execution or training budgets.
  for (let depth = 0; depth < 32; depth++) {
    const claim = prefix + ".recovery." + parent
    let handle
    try { handle = await open(claim, "wx") }
    catch (error) {
      if (readErrorCode(error) !== "EEXIST") throw error
      const prior = await readLease(claim)
      requireRecovery(prior.value.transactionId === transactionId && prior.value.parent === parent, "claim_conflict")
      assertDeadOwner(prior.value)
      earlier.push({claim, raw:prior.raw})
      parent = sha256(prior.raw)
      continue
    }
    try {
      const raw = jsonBytes({transactionId, parent, ...await ownerProof(handle)})
      await handle.writeFile(raw, "utf8")
      await handle.sync()
      return async () => {
        for (const prior of earlier) {
          const stored = await readLease(prior.claim)
          requireRecovery(stored.raw === prior.raw, "claim_changed")
          assertDeadOwner(stored.value)
        }
        requireRecovery((await readLease(claim)).raw === raw, "claim_changed")
      }
    } finally { await handle.close() }
  }
  throw storeError("game_map_runtime_frame_recovery_chain_limit")
}

function recoveredWrite(record: GameMapRuntimeFrameRecord, outputRoot?: string): GameMapRuntimeFrameWriteResult {
  return {status:"written", record, recordPath:getGameMapRuntimeFrameRecordPath(record, outputRoot),
    // Recovery never replaces a different world's global diagnostic.
    latestPath:getWorldLatestGameMapRuntimeFramePath(record.worldId, outputRoot), warnings:["game_map_runtime_frame_recovered"],
    tags:["game_map_runtime_frame_write", "written", "recovered"]}
}

// Called only by the normal writer for a byte-identical retry. The reader
// must never publish, recover a transaction or clear a lease.
async function recoverFrameWrite(runtimeFrame: GameMapRuntimeFrame, outputRoot?: string): Promise<GameMapRuntimeFrameWriteResult> {
  const {worldId, ownerId, tick} = runtimeFrame
  const index = getWorldLatestGameMapRuntimeFramePath(worldId, outputRoot)
  const journal = index + ".transaction.json", lock = index + ".lock"
  const root = getGameMapRuntimeFrameRoot(outputRoot)
  const realDirectory = async (dir: string) => {
    const stat = await lstat(dir)
    requireRecovery(stat.isDirectory() && !stat.isSymbolicLink(), "directory_identity")
  }
  for (const dir of [join(root, "worlds"), dirname(index), join(dirname(index), "transactions")]) await realDirectory(dir)
  const lease = await readLease(lock)
  const {transactionId, recordId, recordSha256} = lease.value
  requireRecovery(lease.value.schemaVersion === "game-map-runtime-frame-write-lock-v1" &&
    lease.value.programSha256 === publicationCodeHash() && lease.value.worldId === worldId &&
    lease.value.ownerId === ownerId && lease.value.tick === tick && lease.value.index === resolveRuntimePath(index) &&
    uuid(transactionId) && typeof recordId === "string" && uuid(recordId.slice(-36)), "request_identity")
  assertDeadOwner(lease.value)
  const prefix = join(dirname(index), "transactions", transactionId)
  const preparedPath = prefix + ".prepared.json", committedPath = prefix + ".committed.json"
  const archivedLock = prefix + ".recovered.lock"
  const preparedRaw = (await recoveryBytes(preparedPath)) ?? ""
  requireRecovery(preparedRaw, "intent_missing")
  const intent = JSON.parse(preparedRaw)
  const recordPath = getGameMapRuntimeFrameRecordPath({worldId,tick,recordId},outputRoot)
  const leaseHash = sha256(lease.raw)
  requireRecovery(jsonBytes(intent) === preparedRaw && intent.schemaVersion === "game-map-runtime-frame-transaction-v1" &&
    intent.state === "prepared" && intent.transactionId === transactionId && intent.worldId === worldId &&
    intent.recordId === recordId && intent.tick === tick && intent.recordPath === recordPath &&
    intent.recordSha256 === recordSha256 && intent.leaseSha256 === leaseHash && intent.worldLatestPath === index &&
    intent.latestPath === getLatestGameMapRuntimeFramePath(outputRoot), "intent_conflict")
  for (const dir of [join(root,"records"), join(root,"records",worldId), dirname(recordPath)]) await realDirectory(dir)
  const bytes = await recoveryBytes(recordPath)
  requireRecovery(bytes && sha256(bytes) === recordSha256, "record_conflict")
  const record = normalizeGameMapRuntimeFrameRecord(JSON.parse(bytes))
  requireRecovery(record && record.recordId === recordId && jsonBytes(record.runtimeFrame) === jsonBytes(runtimeFrame) &&
    !legacyFrameLacksNaturalAuthority(record.runtimeFrame), "different_frame")
  const previousHash = intent.previousRecordSha256
  requireRecovery(previousHash === lease.value.previousRecordSha256, "predecessor_hash")
  let priorPath: string | null = null
  let previous: string | null = null
  if (previousHash !== null) {
    const prior = intent.previous
    requireRecovery(prior && typeof prior.recordId === "string" && prior.recordId !== recordId &&
      Number.isSafeInteger(prior.tick) && prior.tick >= 0 && prior.tick <= tick, "predecessor_identity")
    priorPath = getGameMapRuntimeFrameRecordPath({worldId,tick:prior.tick,recordId:prior.recordId}, outputRoot)
    await realDirectory(dirname(priorPath))
    previous = await recoveryBytes(priorPath)
    requireRecovery(previous && sha256(previous) === previousHash, "predecessor_missing")
    const before = normalizeGameMapRuntimeFrameRecord(JSON.parse(previous))
    requireRecovery(before && before.recordId === prior.recordId && before.ownerId === ownerId &&
      before.worldId === worldId && before.tick === prior.tick, "predecessor_conflict")
  } else requireRecovery(intent.previous === null, "predecessor_conflict")
  const existing = await recoveryBytes(committedPath)
  const committedAtUtc = existing === null ? new Date().toISOString() : JSON.parse(existing).committedAtUtc
  const committedRaw = jsonBytes({...intent, state:"committed", committedAtUtc})
  requireRecovery(typeof committedAtUtc === "string" && new Date(committedAtUtc).toISOString() === committedAtUtc &&
    (existing === null || existing === committedRaw), "receipt_conflict")
  const active = await recoveryBytes(journal)
  const current = await recoveryBytes(index)
  requireRecovery((active === preparedRaw && (current === previous || current === bytes)) ||
    (active === committedRaw && existing === committedRaw && current === bytes), "head_conflict")

  async function verify(expectedJournal: string, expectedIndex: string | null, receipt: string | null) {
    const view = await readPublicationState(worldId, outputRoot, undefined, preparedRaw)
    requireRecovery(!view.warning, "journal_conflict")
    requireRecovery((!priorPath || await recoveryBytes(priorPath) === previous) &&
      await recoveryBytes(preparedPath) === preparedRaw && await recoveryBytes(recordPath) === bytes &&
      await recoveryBytes(committedPath) === receipt && await recoveryBytes(archivedLock) === null &&
      await recoveryBytes(journal) === expectedJournal && await recoveryBytes(index) === expectedIndex &&
      (await readLease(lock)).raw === lease.raw, "evidence_changed")
    assertDeadOwner(lease.value)
  }
  await verify(active, current, existing)
  const claim = await acquireRecoveryClaim(prefix, transactionId, leaseHash)
  const guard = async (state: string, head: string | null, receipt: string | null) => {
    await claim()
    await verify(state, head, receipt)
  }
  if (active === preparedRaw) {
    if (current !== bytes) await writeAtomic(index, bytes, () => guard(preparedRaw, previous, existing))
    if (existing === null) {
      await guard(preparedRaw, bytes, null)
      await writeExclusive(committedPath, committedRaw)
    }
    await writeAtomic(journal, committedRaw, () => guard(preparedRaw, bytes, committedRaw))
  }
  await guard(committedRaw, bytes, committedRaw)
  // Atomic archival, not PID-based deletion. Keep the original receipt,
  // lease and claim chain for a lost reply or further interruption.
  await rename(lock, archivedLock)
  return recoveredWrite(record, outputRoot)
}

async function writeAtomic(filePath: string, bytes: string, beforeRename?: () => Promise<void>): Promise<void> {
  const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`
  await writeExclusive(temporaryPath, bytes)
  await beforeRename?.()
  await rename(temporaryPath, filePath)
}

async function writeExclusive(filePath: string, bytes: string): Promise<void> {
  const handle = await open(filePath, "wx")
  const errors: unknown[] = []
  try {
    await handle.writeFile(bytes, "utf8")
    await handle.sync()
  } catch (error) {
    errors.push(error)
  } finally {
    try { await handle.close() } catch (error) { errors.push(error) }
  }
  if (errors.length === 1) throw errors[0]
  if (errors.length > 1) {
    throw new AggregateError(errors, `game_map_frame_write_and_close_failed: ${errors.map(error => error instanceof Error ? error.message : String(error)).join("; ")}`, { cause: errors[0] })
  }
}

async function releaseOwnedLock(
  handle: Awaited<ReturnType<typeof open>>, filePath: string, bytes: string, mode: "verify" | "release" = "release"
): Promise<void> {
  const owned = await handle.stat({ bigint: true })
  const current = await lstat(filePath, { bigint: true })
  if (!current.isFile() || current.isSymbolicLink() || owned.dev !== current.dev || owned.ino !== current.ino ||
      await readFile(resolveRuntimePath(filePath), "utf8") !== bytes) {
    throw storeError("game_map_runtime_frame_lock_identity_conflict")
  }
  if (mode !== "release") return
  await rm(filePath)
  await handle.close()
}

type TransactionJournal = {
  schemaVersion: string
  state: "prepared" | "committed"
  worldId: string
  tick: number
  transactionId?: string
  recordId?: string
  recordSha256?: string
  leaseSha256?: string
  recordPath?: string
  worldLatestPath?: string
}

async function readOptionalFile(filePath: string): Promise<string | null> {
  try {
    return await readFile(resolveRuntimePath(filePath), "utf8")
  } catch (error) {
    if (readErrorCode(error) === "ENOENT") return null
    throw error
  }
}

async function readPublicationState(worldId: string, outputRoot?: string, filePath?: string, ownPrepared?: string): Promise<{
  journal: TransactionJournal | null; fingerprint: string; warning: string | null
}> {
  const worldPath = `${getWorldLatestGameMapRuntimeFramePath(worldId, outputRoot)}.transaction.json`
  const worldRaw = await readOptionalFile(worldPath)
  const rootPath = `${getLatestGameMapRuntimeFramePath(outputRoot)}.transaction.json`
  const rootRaw = await readOptionalFile(rootPath)
  const explicitPath = filePath ? `${filePath}.transaction.json` : null
  const explicitRaw = explicitPath && resolveRuntimePath(explicitPath) !== resolveRuntimePath(worldPath) && resolveRuntimePath(explicitPath) !== resolveRuntimePath(rootPath)
    ? await readOptionalFile(explicitPath) : null
  let journal: TransactionJournal | null = null
  let warning: string | null = null
  let matchingRootRaw: string | null = null
  for (const [raw, scope] of [[worldRaw, "world"], [rootRaw, "root"], [explicitRaw, "explicit"]] as const) {
    if (raw === null) continue
    const value = JSON.parse(raw) as TransactionJournal | null
    if (!value || value.schemaVersion !== "game-map-runtime-frame-transaction-v1" ||
        (value.state !== "prepared" && value.state !== "committed") ||
        typeof value.worldId !== "string" || !Number.isInteger(value.tick)) {
      warning = "game_map_runtime_frame_transaction_identity_unknown"
      break
    }
    try {
      assertRuntimePathSegment(value.worldId, "worldId")
    } catch {
      warning = "game_map_runtime_frame_transaction_identity_unknown"
      break
    }
    if (scope !== "root" && value.worldId !== worldId) {
      warning = "game_map_runtime_frame_transaction_world_mismatch"
      break
    }
    // The legacy root journal cannot impose world A's transaction on world B.
    // It remains untouched, including when a new scoped journal exists.
    if (value.worldId !== worldId) continue
    if (scope === "root") matchingRootRaw = raw
    if (scope === "world" && raw === ownPrepared) continue
    if (value.state === "prepared") {
      warning = "game_map_runtime_frame_transaction_incomplete"
      break
    }
    if (scope === "world") journal = value
  }
  return { journal, fingerprint: jsonBytes([worldRaw, matchingRootRaw, explicitRaw]), warning }
}

async function assertCommittedRecord(
  journal: TransactionJournal | null, record: GameMapRuntimeFrameRecord, raw: string, outputRoot?: string
): Promise<void> {
  if (!journal) return // Legacy world indexes had no scoped journal.
  const recordPath = getGameMapRuntimeFrameRecordPath(record, outputRoot)
  if (journal.tick !== record.tick || typeof journal.transactionId !== "string" || journal.transactionId.length === 0 ||
      journal.recordId !== record.recordId || journal.recordSha256 !== sha256(raw) ||
      journal.recordPath !== recordPath || journal.worldLatestPath !== getWorldLatestGameMapRuntimeFramePath(record.worldId, outputRoot)) {
    throw storeError("game_map_runtime_frame_committed_record_conflict")
  }
  // Recompute from the immutable record as well as the index copy; a valid
  // digest string in a journal alone is not publication evidence.
  const immutableRaw = await readOptionalFile(recordPath)
  if (immutableRaw === null || immutableRaw !== raw) {
    throw storeError("game_map_runtime_frame_committed_record_conflict")
  }
}

function storeError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code })
}

function jsonBytes(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

function normalizeGameMapRuntimeFrameRecord(
  value: Partial<GameMapRuntimeFrameRecord> | null
): GameMapRuntimeFrameRecord | null {
  if (
    !value ||
    typeof value.recordId !== "string" ||
    typeof value.ownerId !== "string" ||
    typeof value.worldId !== "string" ||
    !Number.isInteger(value.tick) ||
    !Array.isArray(value.sourceFactIds) ||
    typeof value.createdAt !== "string" ||
    typeof value.canShowInWorld !== "boolean" ||
    !Array.isArray(value.tags) ||
    !isGameMapRuntimeFrame(value.runtimeFrame) ||
    !matchesFrameIdentity(value.runtimeFrame) ||
    value.ownerId !== value.runtimeFrame.ownerId ||
    value.worldId !== value.runtimeFrame.worldId ||
    value.tick !== value.runtimeFrame.tick ||
    !sameStringSet(value.sourceFactIds, value.runtimeFrame.sourceFactIds) ||
    value.canShowInWorld !== value.runtimeFrame.worldPageContract.canShowInWorld
  ) {
    return null
  }

  return value as GameMapRuntimeFrameRecord
}

function validateCurrentRuntimeFrameRecord(
  record: GameMapRuntimeFrameRecord,
  input?: {
    ownerId?: string
    worldId?: string
    currentTick?: number
    currentSourceFactIds?: string[]
  }
): string[] {
  const warnings: string[] = []
  if (input?.ownerId && record.ownerId !== input.ownerId) {
    warnings.push("owner_id_mismatch")
  }
  if (input?.worldId && record.worldId !== input.worldId) {
    warnings.push("world_id_mismatch")
  }
  if (typeof input?.currentTick === "number" && record.tick !== input.currentTick) {
    warnings.push("tick_mismatch")
  }
  if (
    input?.currentSourceFactIds &&
    !sameStringSet(record.sourceFactIds, input.currentSourceFactIds)
  ) {
    warnings.push("source_fact_ids_mismatch")
  }
  if (!record.runtimeFrame.worldPageContract.canShowInWorld) {
    warnings.push("world_page_contract_blocked")
  }
  if (!record.runtimeFrame.tags.includes("composite_game_map_runtime_frame")) {
    warnings.push("composite_game_map_runtime_frame_tag_missing")
  }
  if (!record.runtimeFrame.composition.compositionStatus.canEnterWorld) {
    warnings.push("composition_status_blocks_world")
  }
  if (
    !record.runtimeFrame.composition.tags.includes("composite_game_map_runtime_frame")
  ) {
    warnings.push("composition_manifest_world_tag_missing")
  }
  if (record.runtimeFrame.composition.compositeOutput === null) {
    warnings.push("composition_composite_output_missing")
  }
  if (record.runtimeFrame.worldPageContract.page !== "/world") {
    warnings.push("world_page_contract_mismatch")
  }
  return warnings
}

function invalid(filePath: string, warnings: string[]): GameMapRuntimeFrameReadResult {
  return {
    status: "invalid",
    record: null,
    path: filePath,
    warnings,
    tags: ["game_map_runtime_frame_read", "invalid"],
  }
}

function getGameMapRuntimeFrameRoot(outputRoot?: string): string {
  return outputRoot
    ? outputRoot
    : join(
        /* turbopackIgnore: true */ runtimeWorkingDirectory(),
        ".runtime",
        "game-map-runtime-frame"
      )
}

function getLatestGameMapRuntimeFramePath(outputRoot?: string): string {
  return join(
    getGameMapRuntimeFrameRoot(outputRoot),
    "latest-runtime-frame.json"
  )
}

function getWorldLatestGameMapRuntimeFramePath(worldId: string, outputRoot?: string): string {
  assertRuntimePathSegment(worldId, "worldId")
  return join(getGameMapRuntimeFrameRoot(outputRoot), "worlds", worldId, "latest-runtime-frame.json")
}

function getGameMapRuntimeFrameRecordDir(
  record: Pick<GameMapRuntimeFrameRecord, "worldId" | "tick">,
  outputRoot?: string
): string {
  assertRuntimePathSegment(record.worldId, "worldId")
  return join(getGameMapRuntimeFrameRoot(outputRoot), "records", record.worldId, String(record.tick))
}

function getGameMapRuntimeFrameRecordPath(
  record: Pick<GameMapRuntimeFrameRecord, "worldId" | "tick" | "recordId">,
  outputRoot?: string
): string {
  if (/[\\/\0]/u.test(record.recordId)) {
    throw storeError("game_map_runtime_frame_record_id_path_invalid")
  }
  return join(getGameMapRuntimeFrameRecordDir(record, outputRoot), `${record.recordId}.json`)
}

function readErrorCode(error: unknown): string | null {
  if (typeof error === "object" && error && "code" in error) {
    const code = (error as { code?: unknown }).code
    return typeof code === "string" ? code : null
  }
  return null
}

function safeTimestamp(value: string): string {
  return value.replace(/[^0-9A-Za-z]+/g, "-").replace(/^-|-$/g, "")
}
