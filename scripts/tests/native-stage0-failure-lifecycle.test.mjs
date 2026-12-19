import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import * as registry from "../../src/server/ai-painter-current-execution-registry.mjs";
import { createCpuRegistryFixtureActions } from "../lib/cpu-registry-fixture-keeper.mjs";
import { advanceCurrentExecutionRegistry, readCurrentExecutionRegistry, readNativeTrainingFailure,
  verifyNativeCaseSource } from "../../src/server/ai-painter-current-execution-registry.mjs";
import { nativeReviewRuns } from "../../src/server/local-backup/native-stage0-history.mjs";
import { inspectNativeReservation } from "../lib/ai-painter-owned-worker-recovery-input.mjs";

const runs = ["v10", "v11", "v13"].map(k => nativeReviewRuns[k]);
const directory = run => ".runtime/ai-painter/native-stage0-formal-training/" + run.runId;
const command = "scripts/run-ai-painter-capability-lifecycle.mjs";
const digest = data => createHash("sha256").update(data).digest("hex");
const python = "ml/ai-painter/src/ai_painter/complete_world/";
const sources = [
  "scripts/lib/ai-painter-stage4-lifecycle-projection.mjs",
  "scripts/run-ai-painter-capability-lifecycle.mjs",
  "src/server/ai-painter-current-execution-registry.mjs",
  "scripts/lib/ai-painter-autonomous-package-decision-core-v3.mjs",
  "scripts/lib/runtime-working-directory.mjs",
  "scripts/lib/ai-painter-capability-scope-admission.mjs",
  "scripts/lib/world-weather-release-policy-reader.mjs",
  "scripts/lib/natural-world-baseline-proof.mjs",
  "scripts/lib/natural-world-producer-files.mjs",
  "scripts/lib/natural-world-evolution-input.mjs",
  "scripts/lib/natural-world-temporal-data.mjs",
  "scripts/lib/world-weather-field-domain.mjs",
  "scripts/lib/world-weather-dataset-release.mjs",
  "scripts/lib/world-environment-qualification.mjs",
  "scripts/lib/world-environment-evidence.mjs",
  "scripts/lib/ai-painter-autonomous-package-validation-v1.mjs",
  "scripts/lib/ai-pet-world-storage.mjs",
  "scripts/lib/ai-painter-capability-lifecycle-v1.mjs",
  "src/server/local-backup/native-stage0-history.mjs",
  "src/server/local-backup/native-stage0-batches.json",
  "scripts/lib/ai-painter-program-event-store.mjs",
  "scripts/lib/world-timestamps.mjs",
  "scripts/lib/atomic-file-publication.mjs",
  "scripts/lib/ai-painter-training-ledger-event-analysis.mjs",
  "scripts/lib/ai-pet-world-storage-catalog.mjs",
  "scripts/lib/streamed-file-sha256.mjs",
  "src/server/read-handle.mjs"
];

test("V16 rejection binds the preserved producer bytes and never grants another start", () => {
  const registration = nativeReviewRuns.v17;
  const policy = fs.readFileSync(registration.policy);
  assert.equal(digest(policy), registration.policyHash);
  const { failureCase } = JSON.parse(policy).changeCandidate;
  const original = fs.readFileSync(failureCase.path);
  assert.equal(digest(original), failureCase.sha256);
  const producer = JSON.parse(original).producer.find(row => row.path === command);
  const args = [command, "--action", "status", "--capability-version", nativeReviewRuns.v16.runId];
  const options = { encoding: "utf8", timeout: 60000, windowsHide: true };
  const result = spawnSync(process.execPath, args, options);
  assert.equal(result.status, 0, result.stderr);
  const record = JSON.parse(result.stdout);
  assert.equal(record.status, "native_review_declined");
  assert.equal(record.evidenceSha256, failureCase.sha256);
  assert.equal(record.authorizedModelStarts, 0);
  assert.equal(record.mayRun, false);
  // Change the in-memory read only in the child. Never write to the evidence store.
  const hook = `import fs from 'node:fs';
    const read = fs.readFileSync;
    fs.readFileSync = function (file, ...args) {
      const bytes = read.call(this, file, ...args);
      if (String(file).endsWith('${producer.sha256}.bin')) bytes[0] ^= 1;
      return bytes;
    };`;
  const bad = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(hook), ...args], options);
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stderr, /native_failure_record_unverified/);
  assert.equal(digest(fs.readFileSync(failureCase.path)), failureCase.sha256);
});

function prepare(root, run) {
  function fixture(name, hash) {
    const bytes = fs.readFileSync(name);
    if (hash) assert.equal(digest(bytes), hash);
    const file = path.join(root, name);
    if (!fs.existsSync(file)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes, { flag: "wx" });
    }
    return bytes;
  }
  const copy = ref => fixture(ref.path, ref.sha256);
  const policy = JSON.parse(fixture(run.policy, run.policyHash));
  const source = JSON.parse(copy(policy.sourceRelease));
  copy(source.sourceIndex);
  for (const binding of [policy.trainMembership, policy.validationMembership, policy.sourceOperands]) copy(binding);
  fixture("package.json");
  fixture("data/ai-painter/system-governance/ai-painter-current-entrypoint-registry-v1.json");
  fixture("data/ai-painter/system-governance/ai-painter-capability-lifecycle-contract-v1.json");
  fixture("data/ai-painter/system-governance/stage4-mvp-structured-object-v17-review-pack-schema-v1.json");
  const fromRun = tail => fixture(directory(run) + "/" + tail);
  for (const file of ["terminal.json", "events/accepted.json", "events/terminal.json"]) fromRun(file);
  const stop = run === nativeReviewRuns.v9 ? 27 : run === nativeReviewRuns.v12 ? 5 : null;
  for (let i = 1; i <= (stop ? stop - 1 : 48); i++) {
    const number = String(i).padStart(2, "0");
    fromRun("events/committed-" + number + ".json");
    fromRun("segments/" + number + "/seal.json");
  }
  const { grant } = JSON.parse(fromRun("opening.json"));
  assert.equal(grant.path, directory(run) + "-qualification/formal-dispatch.json");
  const dispatch = copy(grant);
  assert.equal(JSON.parse(dispatch).runId, run.runId);
  if (stop) {
    const number = String(stop).padStart(2, "0");
    const successor = stop === 27 ? nativeReviewRuns.v10 : nativeReviewRuns.v13;
    const next = JSON.parse(fixture(successor.policy, successor.policyHash));
    if (stop === 5) {
      const scope = JSON.parse(copy(next.frozenCorrection));
      const previous = JSON.parse(copy(scope.previous));
      copy(previous.event);
    }
    fromRun("events/start-" + number + ".json");
    const details = stop === 27 ? ["pair-failure.json", "worker-failure.json"] :
      ["heartbeat.json", "active-pair.json", "card.csv", "pairs.jsonl"];
    for (const name of ["ticket.json", "ownership.json", "restore-proof.json", ...details])
      fromRun("segments/" + number + "/" + name);
    return policy.service.interpreter.path;
  }
  for (const name of ["review/receipt-24.json", "events/review-24.json", "review/epoch-24.json"]) fromRun(name);
  for (const name of ["result", "final-readback-seal", "final-readback-ownership", "final-readback-result", "final-readback-ticket"])
    fromRun("segments/48/" + name + ".json");
  for (let i = 0; i < 8; i++) fromRun("segments/48/validation-0" + i + ".png");
  return policy.service.interpreter.path;
}


// Node's permission model disables fsync even for an allowed directory.
// Keep the real atomic publisher and constrain this test's synchronous I/O
// to an isolated, freshly created root and enumerated read-only code files.
function testGuard(files) {
  const fs = process.getBuiltinModule("fs");
  const path = process.getBuiltinModule("path");
  const base = process.cwd();
  if (process.env.AI_PET_WORLD_DATA_ROOT !== path.join(base, "storage") ||
      !path.basename(base).startsWith("native-case-")) throw Error("unexpected test root");
  function check(location, write) {
    if (typeof location === "number") return;
    const file = path.resolve(location instanceof URL ? process.getBuiltinModule("url").fileURLToPath(location) : location);
    if (file === base || file.startsWith(base + path.sep) || (!write && files.includes(file))) return;
    throw Error("test I/O outside fixture: " + file);
  }
  for (const name of ["readFileSync", "writeFileSync", "openSync", "mkdirSync", "renameSync", "linkSync", "unlinkSync", "rmSync"]) {
    const original = fs[name];
    fs[name] = function(location, ...args) {
      const write = name !== "readFileSync" && !(name === "openSync" && args[0] === "r");
      check(location, write);
      if (name === "renameSync" || name === "linkSync") check(args[0], true);
      return original.call(this, location, ...args);
    };
  }
  process.getBuiltinModule("module").syncBuiltinESMExports();
}

// Simulate replacement in the private fixture only. Python must actually
// verify the original records. Never mock its return value.
function replaceReloadFiles(folder, fault) {
  const fs = process.getBuiltinModule("fs");
  const cp = process.getBuiltinModule("child_process");
  const file = role => folder + "/final-readback-" + role + ".json";
  const ticket = fs.readFileSync(file("ticket"));
  const result = fs.readFileSync(file("result"));
  function swap() {
    const changed = Buffer.concat([ticket, Buffer.from(" ")]);
    const alternate = JSON.parse(result);
    alternate.ticket.sha256 = process.getBuiltinModule("crypto").createHash("sha256").update(changed).digest("hex");
    alternate.ticket.bytes = changed.length;
    fs.writeFileSync(file("ticket"), changed);
    fs.writeFileSync(file("result"), JSON.stringify(alternate));
  }
  if (fault === "ticketSwap") swap();
  const spawn = cp.spawnSync;
  cp.spawnSync = function(exe, args, ...rest) {
    if (!args.includes("-I")) return spawn.call(this, exe, args, ...rest);
    if (fault === "ticketSwap") {
      fs.writeFileSync(file("ticket"), ticket);
      fs.writeFileSync(file("result"), result);
    }
    const proof = spawn.call(this, exe, args, ...rest);
    if (proof.status !== 0 || JSON.parse(proof.stdout).reason !== "stage0_quality_rejected")
      throw Error("expected original Python refusal");
    if (fault === "ticketSwap") swap();
    if (fault === "resultSwap") fs.writeFileSync(file("result"), Buffer.concat([result, Buffer.from(" ")]));
    return proof;
  };
  if (fault === "resultBeforeCommit") {
    const read = fs.readFileSync;
    fs.readFileSync = function(location, ...args) {
      const bytes = read.call(this, location, ...args);
      if (location instanceof URL && location.pathname.endsWith("/native_stage1_train_source.py"))
        fs.writeFileSync(file("result"), Buffer.concat([result, Buffer.from(" ")]));
      return bytes;
    };
  }
  process.getBuiltinModule("module").syncBuiltinESMExports();
}

function invoke(root, executable, run, action = "advance", source = run, interrupt = false) {
  const input = ["--action", action, "--capability-version", run.runId];
  if (action === "advance") input.push("--target-state", "rejected", "--evidence", directory(source) + "/terminal.json");
  const files = [...sources, python + "native_stage1_train_source.py", python + "split_formal_training.py",
    executable, root];
  let guard = "(" + testGuard.toString() + ")(" + JSON.stringify(files.map(f => path.resolve(f))) + ");";
  if (["ticketSwap", "resultSwap", "resultBeforeCommit"].includes(interrupt)) {
    const folder = path.join(root, directory(run), "segments/48");
    guard += "(" + replaceReloadFiles.toString() + ")(" + JSON.stringify(folder) + "," + JSON.stringify(interrupt) + ");";
  } else if (interrupt === "dispatchBeforeCommit") {
    // A launch file disappears after the parent read, when the disposition
    // producer collects its program hashes. Only touch the isolated copy.
    guard += `
      const fs = process.getBuiltinModule("fs");
      const read = fs.readFileSync;
      fs.readFileSync = function(file, ...args) {
        const bytes = read.call(this, file, ...args);
        if (file instanceof URL && file.pathname.endsWith("/native_stage1_train_source.py")) {
          fs.unlinkSync(${JSON.stringify(path.join(root, directory(run) + "-qualification/formal-dispatch.json"))});
        }
        return bytes;
      };`;
  } else if (interrupt === "staleProjection") {
    // Distort only this reader's result, never the persisted catalog.
    guard += `
      const db = (await import("node:sqlite")).DatabaseSync.prototype;
      const prepare = db.prepare;
      db.prepare = function(sql, ...args) {
        const statement = prepare.call(this, sql, ...args);
        if (sql.startsWith("SELECT event_json, timestamp_utc")) {
          const get = statement.get;
          statement.get = (...params) => ({...get.call(statement, ...params), status:"mismatch"});
        }
        return statement;
      };`;
  } else if (interrupt) {
    const store = new URL("../lib/ai-painter-program-event-store.mjs", import.meta.url);
    guard += `const events = await import(${JSON.stringify(store.href)});
      events.setAiPainterProgramEventStoreTestHooks({
        afterLedgerCommit() { throw Error("test: interrupted before SQLite"); }
      });`;
  }
  const result = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(guard),
    path.resolve(command), ...input], {
    cwd: root, windowsHide: true, encoding: "utf8", timeout: 48000,
    env: { ...process.env, AI_PET_WORLD_DATA_ROOT: path.join(root, "storage"), NODE_OPTIONS: "", NODE_NO_WARNINGS: "1" }
  });
  if (result.error) throw result.error;
  const line = (result.stdout || result.stderr).trim();
  assert(line.startsWith("{"), line);
  const report = JSON.parse(line);
  assert.equal(result.status, action === "status" && report.status === "native_review_declined" ? 0 : 1);
  assert.equal(report.lifecycleAdvanced, false);
  assert.equal(report.mayRun, false);
  return report;
}

function privateRoot(t) {
  const base = fs.realpathSync.native(tmpdir());
  const root = fs.mkdtempSync(path.join(base, "native-case-"));
  t.after(() => {
    assert.equal(path.dirname(root), base);
    assert(path.basename(root).startsWith("native-case-"));
    fs.rmSync(root, { recursive: true, force: true });
  });
  return root;
}

test("expired native reservation identifies only its original job and grants nothing", t => {
  const root = privateRoot(t);
  const {runId, policyHash} = nativeReviewRuns.v14;
  const folder = directory({runId}) + "/segments/02";
  const guards = ".runtime/ai-painter/owned-worker-guards";
  const identity = "99999999-1111-2222-3333-444444444444";
  const base = guards + "/" + identity;
  const helper = "scripts/lib/ai-painter-owned-worker-v1.mjs";
  const write = (file, object) => {
    const absolute = path.join(root, file);
    fs.mkdirSync(path.dirname(absolute), {recursive:true});
    const bytes = JSON.stringify(object);
    fs.writeFileSync(absolute, bytes);
    return digest(bytes);
  };
  const binary = base + "-native/owner.exe";
  const source = {path:"test/source", sha256:write(base + "-native/owner.cs", "source")};
  const build = {source, binary:path.join(root, binary), binarySha256:write(binary, "binary"),
    snapshot:path.join(root, base + "-native/owner.cs")};
  write(base + "-native/build.json", build);
  const worker = path.join(root, "ml/ai-painter/scripts/native_stage0_formal_worker.py");
  const args = ["-I", "-B", worker, "--candidate", runId, "--segment", "2"];
  const stamp = ms => new Date(1800000000000 + ms).toISOString();
  const guard = {identity, runnerPid:42, recordedAtUtc:stamp(100), executable:"fixture",
    executableSha256:digest("fixture"), nativeOwnerSource:source, helperSha256:write(helper, "fixture-helper"),
    startedEvidence:path.join(root, base + "-started.json"), commandSha256:digest(JSON.stringify(args))};
  const guardSha256 = write(guards + "/active.json", guard);
  const binding = Buffer.from(JSON.stringify({guard, guardSha256, scope:root, nativeBuild:build})).toString("base64");
  const deadline = stamp(840000);
  const commandArgs = [guard.executable, root, String(Date.parse(deadline) - 1000), "1000",
    path.join(root, base + "-native/cleanup-observation.json"), binding, ...args];
  const started = {...guard, ownerIdentity:{pid:43, executable:build.binary, identitySource:"retained_child_handle",
    spawnedAtUtc:stamp(200), commandSha256:digest(JSON.stringify(commandArgs))}};
  write(base + "-started.json", started);
  const previous = {receipt:{sha256:digest("seal")},checkpoint:{sha256:digest("checkpoint")}};
  const ticket = {runId, segment:2, phase:"train", policySha256:policyHash, ownerRunnerPid:42, issuedAtUtc:stamp(0),
    segmentDeadlineUtc:deadline, startPair:24, endPair:48, previous};
  const ticketSha256 = write(folder + "/ticket.json", ticket);
  const beat = {runId, segment:2, workerPid:44, utc:stamp(3000), completedInMemory:{D:31,G:30}};
  write(folder + "/heartbeat.json", beat);
  const restore = {runId, segment:2, workerPid:44, ...previous};
  write(folder + "/restore-proof.json", restore);
  const policy = {runId, service:{interpreter:{path:guard.executable, sha256:guard.executableSha256}},
    programs:[{path:helper, sha256:guard.helperSha256}], budget:{segments:48,pairsPerSegment:24}};
  const proof = {runId, policySha256:policyHash, ticketSha256, terminalStatus:"failed_closed", missingOrInvalid:"ownership",
    sealedPairs:24, sealedSegments:1, unconfirmedSegment:2, lastSealSha256:previous.receipt.sha256,
    restoredFromSealSha256:previous.receipt.sha256};
  const inspect = () => inspectNativeReservation(root, policy, proof);
  const observed = inspect();
  assert.equal(observed.sealedPairs, 24);
  assert.deepEqual(observed.inMemoryOnly, {D:31,G:30});
  for (const key of ["historicalCleanupCertified", "oldExecutionMayReplay", "trainingQualificationGranted"])
    assert.equal(observed[key], false);
  for (const [file, original, change] of [
    [guards + "/active.json", guard, {runnerPid:100}],
    [base + "-started.json", started, {ownerIdentity:{...started.ownerIdentity,commandSha256:digest("other")}}],
    [folder + "/ticket.json", ticket, {runId:"other"}],
    [folder + "/heartbeat.json", beat, {completedInMemory:{D:32,G:30}}],
    [folder + "/heartbeat.json", beat, {utc:stamp(840001)}],
    [folder + "/restore-proof.json", restore, {workerPid:45}],
    [base + "-native/build.json", build, {snapshot:"unexpected"}],
  ]) {
    write(file, {...original,...change});
    assert.throws(inspect, undefined, file);
    write(file, original);
  }
  assert.deepEqual(inspect(), observed);
  write(folder + "/ownership.json", {});
  assert.throws(inspect, /original_terminal_or_observation_present/);
  assert.equal(digest(fs.readFileSync(path.join(root, guards, "active.json"))), guardSha256);
});

for (const [run, segment, sealed] of [[nativeReviewRuns.v9, "27", 624], [nativeReviewRuns.v12, "05", 96]]) {
  test("interrupted native training " + run.runId, t => {
    if (!fs.existsSync(directory(run) + "/events/terminal.json")) return t.skip("interruption evidence unavailable");
    const root = privateRoot(t);
    const executable = prepare(root, run);
    const call = action => invoke(root, executable, run, action);
    const report = call("advance");
    assert.equal(report.status, "native_execution_interrupted", JSON.stringify(report));
    assert.equal(report.terminalStatus, "failed_closed");
    assert.equal(report.registry.reason, "current_execution_registry_not_verified");
    assert.equal(report.unconfirmedSegment, Number(segment));
    assert.equal(report.sealedPairs, sealed);
    assert.equal(report.automaticRetries, 0);
    assert.deepEqual(call("status"), report);
    t.diagnostic(JSON.stringify(report));
    for (const name of ["ticket.json", "ownership.json", segment === "27" ? "pair-failure.json" : "active-pair.json"]) {
      const file = path.join(root, directory(run), "segments", segment, name);
      const bytes = fs.readFileSync(file);
      fs.writeFileSync(file, "{}");
      const unavailable = call("advance");
      assert.equal(unavailable.status, "native_failure_evidence_unavailable");
      assert.equal(unavailable.reason, "reserved_segment_evidence_unavailable");
      fs.writeFileSync(file, bytes);
    }
    assert(!fs.existsSync(path.join(root, ".runtime/ai-painter/training-process-ledger")));
    assert(!fs.existsSync(path.join(root, "storage/catalog/ai-pet-world-catalog.sqlite")));
  });
}

test("native terminal -> verified rejection -> single closed case on redelivery and restart", async t => {
  if (!runs.every(run => fs.existsSync(directory(run) + "/events/terminal.json"))) return t.skip("no local development terminals");
  const root = privateRoot(t);
  const executable = prepare(root, runs[0]);
  const ledger = path.join(root, ".runtime/ai-painter/training-process-ledger/events.jsonl");
  const catalog = path.join(root, "storage/catalog/ai-pet-world-catalog.sqlite");
  const call = (...params) => invoke(root, executable, ...params);
  const first = runs[0];
  assert.equal(call(first, "advance", runs[1]).status, "native_failure_evidence_unavailable");
  assert.equal(call(first, "status").status, "native_failure_record_unverified");
  assert(!fs.existsSync(ledger) && !fs.existsSync(catalog));
  const receipt = path.join(root, directory(first), "review/receipt-24.json");
  const receiptBytes = fs.readFileSync(receipt);
  fs.writeFileSync(receipt, "{}");
  assert.equal(call(first).status, "native_failure_evidence_unavailable");
  assert(!fs.existsSync(ledger) && !fs.existsSync(catalog));
  fs.writeFileSync(receipt, receiptBytes);
  // Only the event commit is interrupted. The input, verification, file
  // and idempotency key come from the unmodified production call.
  const pending = call(first, "advance", first, true);
  assert.equal(pending.status, "native_failure_record_unverified");
  const pendingLedger = fs.readFileSync(ledger);
  const pendingEvent = JSON.parse(pendingLedger);
  assert.equal(pendingEvent.caseId, pending.caseId);
  assert.equal(call(first, "status").status, "native_failure_record_unverified");
  const stageDb = new DatabaseSync(catalog, { readOnly: true });
  try { assert.equal(stageDb.prepare("SELECT count(*) n FROM program_events").get().n, 0); }
  finally { stageDb.close(); }
  const cases = new Set(), reports = [];
  for (const run of runs) {
    if (run !== first) assert.equal(prepare(root, run), executable);
    const report = call(run);
    assert.equal(report.status, "native_review_declined", JSON.stringify(report));
    assert.equal(report.caseOutcome, "inconclusive");
    assert.equal(report.registry.status, "unknown_or_stale");
    assert.equal(report.registry.reason, "current_execution_registry_not_verified");
    if (run === first) {
      assert.equal(report.caseId, pendingEvent.caseId);
      assert.equal(report.recordedAtUtc, pendingEvent.timestamp);
      assert.deepEqual(fs.readFileSync(ledger), pendingLedger);
      t.diagnostic(JSON.stringify({ recovery: "afterLedgerCommit", sqliteBefore: 0,
        eventUnchanged: true, caseId: report.caseId, ledgerSha256: digest(pendingLedger) }));
    }
    assert.equal(report.registeredSuccessor, null);
    assert.equal(report.authorizedModelStarts, 0);
    assert.equal(report.failureCase.sourceTerminal.status, "training_completed_fixed_review_failed");
    const original = JSON.parse(fs.readFileSync(directory(run) + "/review/epoch-24.json"));
    assert.deepEqual(report.failureCase.observations.issues, original.issues);
    assert.equal(report.failureCase.observations.fixedEight.worstApplicableObjectCorrelation, original.metrics.worstApplicableObjectCorrelation);
    assert.equal(report.failureCase.observations.drySubject.sampleId, original.absolute.scopeId);
    const before = digest(fs.readFileSync(ledger));
    assert.deepEqual(call(run), report);
    assert.deepEqual(call(run, "status"), report);
    assert.equal(digest(fs.readFileSync(ledger)), before);
    cases.add(report.caseId);
    reports.push(report);
    const archived = fs.readFileSync(path.join(root, report.evidencePath));
    assert.equal(digest(archived), report.evidenceSha256);
    assert.equal(JSON.parse(archived).decision.matchedOption, "inconclusive");
    t.diagnostic(JSON.stringify({ run: run.runId, caseId: report.caseId, recordedAtUtc: report.recordedAtUtc,
      source: report.failureCase.sourceTerminal.sha256, issues: report.remainingIssues,
      timestampRetained: true, restartReadback: true, authorizedModelStarts: report.authorizedModelStarts,
      evidenceSha256: report.evidenceSha256, caseOutcome: report.caseOutcome, review:report.failureCase.parentReview.sha256 }));
  }
  assert.equal(cases.size, 3);

  // Exercise the same registry check with actual terminal references. No
  // synthetic planning success or alternate registry bootstrap is supplied.
  const task = { ...reports[0], terminalEvidence: { path: reports[0].evidencePath } };
  const training = task.latestTrainingTerminal;
  const read = (binding, archives = []) => readNativeTrainingFailure(root, binding, archives);
  const parent = await read(training);
  assert.equal(parent.terminal.executionState, undefined);
  assert.equal(parent.terminal.status, "training_completed_fixed_review_failed");
  assert.equal(task.executionState, "failed_closed");
  assert.equal(task.runId, task.taskId);
  assert.notEqual(task.runId, training.runId);
  verifyNativeCaseSource(task, reports[0], parent);
  assert.throws(() => verifyNativeCaseSource(reports[0], reports[0], parent), /native_case_path_invalid/);
  for (const [field, value] of [["runId", runs[1].runId], ["status", "failed_closed"], ["path", task.evidencePath],
    ["sha256", reports[1].latestTrainingTerminal.sha256], ["evidence", null]]) {
    await assert.rejects(read({ ...training, [field]: value }), /native_/);
  }
  for (const field of ["machineReview", "ticket", "terminalEvent"]) {
    const copy = structuredClone(training);
    copy.evidence[field].sha256 = reports[1].latestTrainingTerminal.evidence[field].sha256;
    await assert.rejects(read(copy), /native_/);
  }
  await assert.rejects(read(training, [directory(first)]), /archived_evidence_forbidden/);
  await assert.rejects(read(null), /native_training_reference_required/);
  assert.throws(() => verifyNativeCaseSource(task, task, undefined), /native_case_parent_required/);
  assert.throws(() => verifyNativeCaseSource(task, task, structuredClone(parent)), /native_case_parent_required/);
  assert.throws(() => verifyNativeCaseSource(task, reports[1], parent), /native_case_parent_mismatch/);
  assert.throws(() => verifyNativeCaseSource(task, { ...task, latestTrainingTerminal: null }, parent), /native_case_parent_mismatch/);
  assert.throws(() => verifyNativeCaseSource(task, { ...task, mayRun: true }, parent), /native_case_parent_mismatch/);
  assert.throws(() => verifyNativeCaseSource(task, { ...task, failureCase: reports[2].failureCase }, parent), /native_case_parent_mismatch/);
  parent.proof.reviewFeedback.issues = [];
  assert.throws(() => verifyNativeCaseSource(task, task, parent), /native_case_parent_required/);

  const registry = await readCurrentExecutionRegistry(root);
  assert.equal(registry.ok, false);
  await assert.rejects(advanceCurrentExecutionRegistry({
    projectRoot: root, latestTrainingTerminal: training, terminalEvidencePath: task.evidencePath,
    runId: task.runId, taskId: task.taskId, taskKind: task.taskKind,
    executionState: task.executionState, lifecycleStage: task.lifecycleStage
  }), /current_execution_registry_not_verified/);
  assert(!fs.existsSync(path.join(root, ".runtime/ai-painter/current-execution-registry")));
  t.diagnostic(JSON.stringify({ source: training, taskId: task.taskId, caseStatus: task.status,
    originalStatus: parent.terminal.status, originalExecutionStateAbsent: true,
    previousRevision: registry.errorCode, registryWrite: "current_execution_registry_not_verified",
    noClaimOrRegistry: true, sourceMutations: ["runId", "status", "path", "sha256", "evidence", "machineReview",
      "ticket", "terminalEvent", "archived", "null"], taskMutations: ["noPath", "absent", "clone", "foreign", "null",
      "mayRun", "foreignFailure", "changedProof"] }));

  const original = fs.readFileSync(ledger);
  const prediction = path.join(root, directory(first), "segments/48/validation-05.png");
  const pixels = fs.readFileSync(prediction);
  fs.unlinkSync(prediction);
  const missing = call(first);
  assert.equal(missing.status, "native_failure_evidence_unavailable");
  assert.equal(missing.predictionEvidence, "missing");
  fs.writeFileSync(prediction, pixels);
  const status = call(first, "status");
  assert.equal(status.status, "native_review_declined");
  fs.appendFileSync(ledger, "\n");
  assert.equal(call(first, "status").status, "native_failure_record_unverified");
  assert.deepEqual(fs.readFileSync(ledger), Buffer.concat([original, Buffer.from("\n")]));
  fs.writeFileSync(ledger, original);
  assert.equal(call(first, "status", first, "staleProjection").status, "native_failure_record_unverified");
  const terminal = path.join(root, status.evidencePath);
  const saved = fs.readFileSync(terminal);
  fs.unlinkSync(terminal);
  assert.equal(call(first).status, "native_failure_record_unverified");
  assert(!fs.existsSync(terminal));
  fs.writeFileSync(terminal, saved);
  assert.equal(call(first, "status").status, "native_review_declined");
  fs.writeFileSync(terminal, "{}");
  assert.equal(call(first).status, "native_failure_record_unverified");
  assert.equal(call(first, "status").status, "native_failure_record_unverified");
  assert.deepEqual(fs.readFileSync(ledger), original);
  assert.equal(original.toString().trim().split("\n").length, 3);
  const db = new DatabaseSync(catalog, {readOnly:true});
  try {
    const count = db.prepare("SELECT count(*) n FROM program_events").get().n;
    assert.equal(count, 3);
    t.diagnostic(JSON.stringify({ ledgerEvents: 3, catalogEvents: count, negativeChecks: [
      "cross-run", "unregistered", "invalid-review-receipt", "missing-prediction", "ledger-changed",
      "sql-status-changed", "immutable-missing", "immutable-changed"
    ] }));
  } finally { db.close(); }
  assert(!fs.existsSync(path.join(root, ".runtime/ai-painter/capability-lifecycle")));
});

test("native final reload binds the Python snapshot through failure persistence", async t => {
  const run = runs[2];
  if (!fs.existsSync(directory(run) + "/events/terminal.json")) return t.skip("no local development terminal");
  const root = privateRoot(t);
  const exe = prepare(root, run);
  const folder = path.join(root, directory(run), "segments/48");
  const ticket = path.join(folder, "final-readback-ticket.json");
  const result = path.join(folder, "final-readback-result.json");
  const original = [ticket, result].map(f => fs.readFileSync(f));
  const ledger = path.join(root, ".runtime/ai-painter/training-process-ledger/events.jsonl");
  const caseId = "native-stage0-" + digest(JSON.stringify([run.runId, run.policyHash]));
  const record = path.join(root, ".runtime/ai-painter/controller-repair-reviews",
    "failure-boundary-" + caseId, "phase-terminal.json");
  const snapshot = () => [record, ledger].map(f => fs.existsSync(f) ? digest(fs.readFileSync(f)) : null);
  function reject(fault, action) {
    const before = snapshot();
    const report = invoke(root, exe, run, action, run, fault);
    const after = snapshot();
    t.diagnostic(JSON.stringify({fault, action, status: report.status, reason: report.reason, before, after,
      originalTicket: digest(original[0]), currentTicket: digest(fs.readFileSync(ticket)),
      recordedTicket: report.latestTrainingTerminal?.evidence?.ticket?.sha256}));
    assert.notEqual(digest(fs.readFileSync(result)), digest(original[1]));
    assert.equal(report.status, fault === "resultBeforeCommit" ?
      "native_failure_record_unverified" : "native_failure_evidence_unavailable");
    assert.equal(report.reason, "native_reload_evidence_changed");
    assert.deepEqual(after, before);
    fs.writeFileSync(ticket, original[0]);
    fs.writeFileSync(result, original[1]);
  }
  for (const fault of ["ticketSwap", "resultSwap", "resultBeforeCommit"]) reject(fault, "advance");
  const stored = invoke(root, exe, run);
  assert.equal(stored.status, "native_review_declined");
  assert.equal(stored.latestTrainingTerminal.evidence.ticket.sha256, digest(original[0]));
  const parent = await readNativeTrainingFailure(root, stored.latestTrainingTerminal, []);
  for (const role of ["ownership", "seal"]) {
    const file = path.join(folder, "final-readback-" + role + ".json");
    const bytes = fs.readFileSync(file);
    fs.appendFileSync(file, " ");
    await assert.rejects(registry.recheckNativeDispatch(parent), /native_reload_evidence_changed/);
    fs.writeFileSync(file, bytes);
    await registry.recheckNativeDispatch(parent);
  }
  reject("resultSwap", "status");
  assert.equal(invoke(root, exe, run, "status").caseId, stored.caseId);
});

test("native quality case binds its own service dispatch before persistence and on reread", t => {
  if (!runs.every(run => fs.existsSync(directory(run) + "/events/terminal.json")))
    return t.skip("no local development terminals");
  const root = privateRoot(t);
  const exe = prepare(root, runs[0]);
  for (const run of runs.slice(1)) assert.equal(prepare(root, run), exe);
  const ledger = path.join(root, ".runtime/ai-painter/training-process-ledger/events.jsonl");
  const catalog = path.join(root, "storage/catalog/ai-pet-world-catalog.sqlite");
  const grantPath = run => path.join(root, directory(run) + "-qualification/formal-dispatch.json");
  const call = (run, action = "advance", fault = false) => invoke(root, exe, run, action, run, fault);
  const snapshot = file => fs.existsSync(file) ? digest(fs.readFileSync(file)) : null;
  for (const [index, run] of runs.entries()) {
    const dir = path.join(root, directory(run));
    const opening = path.join(dir, "opening.json");
    const accepted = path.join(dir, "events/accepted.json");
    const grant = grantPath(run);
    const bytes = fs.readFileSync(grant);
    const other = fs.readFileSync(grantPath(runs[(index + 1) % runs.length]));
    const changed = Buffer.from(bytes);
    const pos = changed.indexOf(Buffer.from('"startBeforeUtc": "'));
    assert(pos > 0);
    const digit = pos + '"startBeforeUtc": "'.length + 22;
    assert(changed[digit] >= 48 && changed[digit] <= 57);
    changed[digit] = changed[digit] === 48 ? 49 : 48;
    const launch = fs.readFileSync(opening);
    const caseId = "native-stage0-" + digest(JSON.stringify([run.runId, run.policyHash]));
    const caseFile = path.join(root, ".runtime/ai-painter/controller-repair-reviews",
      "failure-boundary-" + caseId, "phase-terminal.json");
    function reject(action) {
      const before = [ledger, catalog, caseFile].map(snapshot);
      const denied = call(run, action);
      assert.equal(denied.status, "native_failure_evidence_unavailable");
      assert.equal(denied.terminalStatus, "training_completed_fixed_review_failed");
      assert.equal(denied.reason, "native_dispatch_unverified");
      assert.equal(denied.caseId, undefined);
      assert.deepEqual([ledger, catalog, caseFile].map(snapshot), before);
    }
    const checkSource = action => {
      fs.unlinkSync(grant);
      reject(action);
      fs.writeFileSync(grant, other);
      reject(action);
      fs.writeFileSync(grant, changed);
      reject(action);
      fs.writeFileSync(grant, bytes);
    };
    checkSource("advance");
    if (index === 0) {
      const late = call(run, "advance", "dispatchBeforeCommit");
      assert.equal(late.status, "native_failure_record_unverified");
      assert.equal(late.reason, "native_dispatch_unverified");
      assert(!fs.existsSync(grant));
      fs.writeFileSync(grant, bytes);
      assert(!fs.existsSync(ledger) && !fs.existsSync(catalog));
    }
    assert(!fs.existsSync(caseFile));
    const stored = call(run);
    assert.equal(stored.status, "native_review_declined", JSON.stringify(stored));
    assert.equal(stored.caseId, caseId);
    assert.equal(stored.registry.status, "unknown_or_stale");
    const source = stored.failureCase.dispatchSource;
    assert.deepEqual(source.grant, JSON.parse(launch).grant);
    assert.equal(source.opening.sha256, digest(launch));
    assert.equal(source.accepted.sha256, snapshot(accepted));
    const original = [ledger, catalog, caseFile].map(snapshot);
    checkSource("status");
    fs.writeFileSync(grant, changed);
    reject("advance");
    // Even replacing the caller's hash alongside the dispatch cannot
    // change the launch identity bound into an existing disposition.
    const swapped = JSON.parse(launch);
    swapped.grant.sha256 = digest(changed);
    fs.writeFileSync(opening, JSON.stringify(swapped, null, 2) + "\n");
    assert.equal(call(run, "status").status, "native_failure_record_unverified");
    fs.writeFileSync(opening, launch);
    fs.writeFileSync(grant, bytes);
    assert.deepEqual([ledger, catalog, caseFile].map(snapshot), original);
    assert.deepEqual(call(run, "status"), stored);
    assert.deepEqual(call(run), stored);
    assert.equal(snapshot(ledger), original[0]);
    assert.equal(snapshot(caseFile), original[2]);
    t.diagnostic(JSON.stringify({runId:run.runId, caseId, source, ledgerSha256:original[0],
      terminalSha256:original[2], status:stored.status, registry:stored.registry.status,
      beforeAndAfter:["missing","foreign","one_byte_changed"], beforeCommitFault:index===0,
      pairedReplacementRejected:true, restoredAndRedelivered:true}));
  }
  assert.equal(fs.readFileSync(ledger, "utf8").trim().split("\n").length, runs.length);
  const db = new DatabaseSync(path.toNamespacedPath(catalog), {readOnly:true});
  try { assert.equal(db.prepare("SELECT count(*) n FROM program_events").get().n, runs.length); }
  finally { db.close(); }
});

test("native run identity cannot enter current as an unrelated CPU task without its source", async t => {
  const root = privateRoot(t);
  const storage = createCpuRegistryFixtureActions({
    registry, capabilityVersion: "isolated-cpu-storage-only", digest,
    acquireRegistryKeeper: async folder => assert.equal(folder, root),
    fixtureOutputRoot: () => path.dirname(root), inside: path.resolve,
    checkFixtureBudget: bytes => assert(!bytes || bytes < 65536)
  });
  const initial = await storage.initializeIsolatedRegistry(root);
  const transactions = path.join(root, registry.CURRENT_EXECUTION_REGISTRY_ROOT, "transactions");
  const baseline = fs.readdirSync(transactions).sort();
  for (const run of [nativeReviewRuns.v13, nativeReviewRuns.v12]) {
    // The fixture deliberately has neither a service task nor a training terminal.
    // It may not claim that exact registered run just by omitting the latest pointer.
    const request = storage.registryOptions(root, {
      plan:{runId:run.runId, packageId:"isolated-cpu-storage"},
      packageBinding:{path:"fixture/" + run.runId + ".json"}
    }, initial, {status:"fixture_only", executionState:"failed_closed"}, {state:"failed_closed"});
    await assert.rejects(registry.prepareCurrentExecutionRegistryAdvance(request).then(prepared => {
      t.diagnostic(JSON.stringify({run:run.runId, unexpected:prepared.status, published:false}));
    }), /native_training_source_not_registered/);
    assert.deepEqual(fs.readdirSync(transactions).sort(), baseline);
    assert.equal((await readCurrentExecutionRegistry(root)).registrySha256, initial.registrySha256);
  }
});

test("native dispatch cannot supersede an unrelated registry task or bootstrap an original training owner", async t => {
  const old = nativeReviewRuns.v9, interrupted = nativeReviewRuns.v12;
  const [first, next, last] = runs;
  if (![old,interrupted,first,next,last].every(run => fs.existsSync(directory(run) + "/events/terminal.json")))
    return t.skip("native terminal evidence unavailable");
  const root = privateRoot(t);
  const exe = prepare(root, first);
  for (const run of [old, interrupted, next, last]) assert.equal(prepare(root, run), exe);
  const call = (...args) => invoke(root, exe, ...args);
  const location = path.join(root, registry.CURRENT_EXECUTION_REGISTRY_ROOT);
  const head = () => digest(fs.readFileSync(path.join(root, registry.CURRENT_EXECUTION_REGISTRY_PATH)));
  let allocated = 0;
  const storage = createCpuRegistryFixtureActions({
    registry, capabilityVersion: "isolated-cpu-storage-only", digest,
    acquireRegistryKeeper: async folder => assert.equal(folder, root),
    fixtureOutputRoot: () => path.dirname(root), inside: path.resolve,
    checkFixtureBudget: (bytes = 0) => { allocated += bytes; assert(allocated < 65536); }
  });
  const initialized = await storage.initializeIsolatedRegistry(root);
  const entryPath = path.join(root, "data/ai-painter/system-governance/ai-painter-current-entrypoint-registry-v1.json");
  const entryBytes = fs.readFileSync(entryPath);
  const entries = JSON.parse(entryBytes);
  entries.currentEntrypoints = entries.currentEntrypoints.filter(e => e.entryFile !== command);
  fs.writeFileSync(entryPath, JSON.stringify(entries));
  assert.equal(call(first).reason, "native_case_writer_not_registered");
  assert(!fs.existsSync(path.join(root, ".runtime/ai-painter/training-process-ledger/events.jsonl")));
  assert.equal(head(), initialized.registrySha256);
  fs.writeFileSync(entryPath, entryBytes);
  const blocked = call(first);
  assert.equal(blocked.registry.reason, "current_task_not_idle", JSON.stringify(blocked.registry));
  assert.equal(head(), initialized.registrySha256);
  // The initializer and fixture writer only supply inert storage. Leave
  // their historical source and task controls exactly as produced.
  for (const source of [old, interrupted]) {
    const busy = call(source);
    assert.equal(busy.status, "native_execution_interrupted");
    assert.equal(busy.registry.reason, "current_task_not_idle");
    assert.deepEqual(call(source, "status"), busy);
    assert.equal(head(), initialized.registrySha256);
  }
  const options = storage.registryOptions(root, {
    plan: {runId:"isolated-cpu-storage-end", packageId:"isolated-cpu-storage"},
    packageBinding: {path:"fixture/storage.json"}
  }, initialized, {status:"fixture_only", executionState:"failed_closed"}, {state:"failed_closed"});
  const idle = await storage.publishPrepared(options);
  assert.deepEqual(idle.registry.latestTrainingTerminal, initialized.registry.latestTrainingTerminal);
  const events = path.join(location, "events.jsonl");
  const eventBytes = fs.readFileSync(events);
  const transactions = path.join(location, "transactions");
  const priorTransactions = fs.readdirSync(transactions).sort();
  const original = await readCurrentExecutionRegistry(root);
  assert.equal(original.registry.registryRevision, 2);
  const ledger = path.join(root, ".runtime/ai-painter/training-process-ledger/events.jsonl");
  const before = fs.readFileSync(ledger);
  for (const source of [old, interrupted]) {
    const denied = call(source);
    assert.equal(denied.status, "native_execution_interrupted");
    assert.equal(denied.registry.status, "unknown_or_stale");
    assert.equal(denied.registry.reason, "native_source_task_not_registered");
    assert.equal(denied.registry.mayRun, false);
    assert.equal(denied.automaticRetries, 0);
    assert.deepEqual(call(source, "status"), denied);
    assert.deepEqual(call(source), denied);
    assert.deepEqual(fs.readFileSync(ledger), before);
    const file = path.join(root, denied.registry.dispatch.path);
    const actual = fs.readFileSync(file);
    assert.equal(digest(actual), denied.registry.dispatch.sha256);
    const other = source === old ? interrupted : old;
    fs.writeFileSync(file, fs.readFileSync(path.join(root, directory(other) + "-qualification/formal-dispatch.json")));
    const mismatch = call(source);
    assert.equal(mismatch.status, "native_failure_evidence_unavailable");
    assert.equal(mismatch.terminalStatus, "failed_closed");
    assert.equal(mismatch.reason, "native_dispatch_unverified");
    fs.writeFileSync(file, actual);
    // Regression of the former bypass. This is a refusal at prepare,
    // never a preloaded training reference or a published fixture revision.
    const request = storage.registryOptions(root, {
      plan:{runId:"unrelated-" + source.runId, packageId:"isolated-cpu-storage"},
      packageBinding:{path:"fixture/unrelated-" + source.runId + ".json"}
    }, idle, {status:"fixture_only", executionState:"failed_closed"}, {state:"failed_closed"});
    await assert.rejects(registry.prepareCurrentExecutionRegistryAdvance({
      ...request, latestTrainingTerminal:denied.latestTrainingTerminal
    }), /native_training_source_not_registered/);
    assert.equal(head(), idle.registrySha256);
    t.diagnostic(JSON.stringify({source:source.runId, blocked:denied.registry,
      wrongGrant:mismatch.reason, rejectedDirectPrepare:true, eventsUnchanged:true}));
  }
  for (const source of [first, next, last]) {
    const result = call(source);
    assert.equal(result.status, "native_review_declined");
    assert.equal(result.registry.reason, "native_source_task_not_registered");
    assert.equal(result.qualification.status, "unknown_or_stale");
    assert.equal(result.registry.status, "unknown_or_stale");
    assert.deepEqual(call(source, "status"), result);
    assert.deepEqual(call(source), result);
    assert(!fs.existsSync(path.join(root, path.dirname(result.evidencePath), "task-capsule.json")));
    assert.equal(head(), idle.registrySha256);
    t.diagnostic(JSON.stringify({source:source.runId, caseId:result.caseId, blocked:result.registry,
      caseOutcome:result.caseOutcome, original:result.latestTrainingTerminal.sha256, capsuleIssued:false}));
  }
  assert.equal(fs.readFileSync(ledger, "utf8").trim().split("\n").length, 3);
  assert.deepEqual(await readCurrentExecutionRegistry(root), original);
  assert.deepEqual(fs.readFileSync(events), eventBytes);
  assert.deepEqual(fs.readdirSync(transactions).sort(), priorTransactions);
  assert(!fs.existsSync(path.join(location, "writer.claim.json")));
  t.diagnostic(JSON.stringify({storageOnly:true, queued:initialized.registrySha256, queuedReason:blocked.registry.reason,
    inert:idle.registrySha256, revision:idle.registry.registryRevision, previousSource:idle.registry.latestTrainingTerminal.runId,
    after:head(), registryEventsSha256:digest(eventBytes), unchangedTransactions:priorTransactions, adjudicationCount:3}));
});
