import fs from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { advanceCapabilityLifecycle, createCapabilityCandidate, CAPABILITY_LIFECYCLE_ROOT, validateCapabilityLifecycleContract } from "./lib/ai-painter-capability-lifecycle-v1.mjs";

const args = process.argv.slice(2);
const action = valueOf("--action");
if (action === "create") {
  const candidatePath = required("--candidate");
  const spec = readProjectJson(candidatePath);
  const created = createCapabilityCandidate(spec, { root: process.cwd() });
  process.stdout.write(`${JSON.stringify({ status: created.state.state, capabilityVersion: spec.capabilityVersion, ownerAuthorizationRequired: false }, null, 2)}\n`);
} else if (action === "advance") {
  const evidencePath = required("--evidence");
  const bytes = readProjectBytes(evidencePath);
  const evidence = JSON.parse(bytes);
  const capabilityVersion = required("--capability-version");
  const targetState = required("--target-state");
  try {
    const next = advanceCapabilityLifecycle({ root: process.cwd(), capabilityVersion, targetState, evidence });
    process.stdout.write(`${JSON.stringify(next, null, 2)}\n`);
  } catch (error) {
    // A declined weather experiment has no capability state to advance.
    // Its original review is never converted to generic stage evidence.
    if (error.message !== "capability state is missing" || targetState !== "rejected" ||
        !await recordDeclinedWeatherReview({ capabilityVersion, evidencePath, bytes, error })) throw error;
    process.exitCode = 1;
  }
} else if (action === "status") {
  const record = readStatus(required("--capability-version"));
  process.stdout.write(JSON.stringify(record, null, 2) + "\n");
} else {
  throw new Error("--action must be create, advance or status");
}

// Dispatch only the byte-exact, previously reviewed development refusal.
// The digest selects a handler, not a strategy, registration or permission.
// The weather reader independently verifies its fixed path, full evidence
// chain, model and charge. Unknown requests keep the original CLI error.
async function recordDeclinedWeatherReview({ capabilityVersion, evidencePath, bytes, error }) {
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== "9eaa17afdbc6787f2fb708cdd30a1f7ec679fe561593a3ae0155f1f1855f8e04") return false;
  const flags = ["--action", "--capability-version", "--target-state", "--evidence"];
  if (args.length !== 2 * flags.length || !flags.every(flag => args.indexOf(flag) >= 0 && args.indexOf(flag) % 2 === 0))
    return false;
  // The development review can arrive before its delivery or diagnostics.
  // Pin the complete routing identity independently of those later records.
  if (capabilityVersion !== "m7-stable-seasonal-anomaly-v1" ||
      evidencePath !== ".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module7-20261206/WORLD-BASELINE-001-weather-stable-anomaly-20261214/qualification.json")
    return false;
  const { inspectWeatherRepairHandoff, prepareWeatherBoundaryTask } = await import("./inspect-world-weather-handoff.mjs");
  const { createEvolutionInputReader } = await import("./lib/natural-world-evolution-input.mjs");
  const repair = inspectWeatherRepairHandoff();
  try {
    if (fs.lstatSync(path.join(CAPABILITY_LIFECYCLE_ROOT, capabilityVersion), { throwIfNoEntry: false }) ||
        !createEvolutionInputReader().read(evidencePath, 65536).equals(bytes)) return false;
  } catch { return false; }

  const report = { status: "weather_review_declined", error: error.message, capabilityVersion,
    lifecycleAdvanced: false, mayRun: false };
  if (!repair.failure) {
    if (!["unavailable", "rejected"].includes(repair.status) || repair.mayRun || repair.eligibilityGranted ||
        !/^repair_(?:evidence|proposal|candidate)_[a-z_]+$/.test(repair.reason)) return false;
    report.reason = repair.evidenceIssue ?? repair.reason;
    if (repair.evidencePath) report.evidencePath = repair.evidencePath;
    if (repair.evidenceCode) report.evidenceCode = repair.evidenceCode;
  } else {
    if (repair.failure.modelVersion !== capabilityVersion || repair.failure.assessment !== "declined_at_development" ||
        repair.failure.source !== digest || repair.boundary?.terminal.parentReview.path !== evidencePath ||
        repair.candidateRegistration?.status !== "absent" || repair.caseOutcome !== "inconclusive" ||
        repair.mayRun || repair.eligibilityGranted || repair.registeredSuccessor) return false;
    try {
      report.boundary = await prepareWeatherBoundaryTask(repair.intent, "record_closed");
    } catch (cause) {
      const code = cause.message?.split("\n", 1)[0];
      report.reason = /^(?:weather_boundary|registry)_[a-z_]+$/.test(code) ? code : "weather_boundary_unverified";
      if (["weather_boundary_evidence_changed", "weather_boundary_evidence_unreadable"].includes(code) &&
          repair.intent.candidate.sourceEvidence.some(ref => ref.path === cause.cause?.evidencePath)) {
        report.evidencePath = cause.cause.evidencePath;
        if (cause.cause.evidenceCode) report.evidenceCode = cause.cause.evidenceCode;
      }
    }
  }
  process.stderr.write(JSON.stringify(report) + "\n");
  return true;
}

function readProjectJson(relative) { return JSON.parse(readProjectBytes(relative)); }
function readProjectBytes(relative) { if (path.isAbsolute(relative) || /^[A-Za-z]:[\\/]/.test(relative) || relative.includes("..")) throw new Error("input path must be project-relative"); const absolute = path.resolve(process.cwd(), relative); if (!absolute.startsWith(`${path.resolve(process.cwd())}${path.sep}`) || !fs.existsSync(absolute)) throw new Error("input path is invalid or missing"); return fs.readFileSync(absolute); }
function valueOf(name) { const index = args.indexOf(name); return index >= 0 ? args[index + 1] : null; }
function required(name) { const value = valueOf(name); if (!value) throw new Error(`${name} is required`); return value; }


function readStatus(version) {
  if (!/^[a-z0-9][a-z0-9_-]{7,127}$/.test(version)) throw new Error("invalid capability version");
  const contract = validateCapabilityLifecycleContract();
  const dir = path.join(CAPABILITY_LIFECYCLE_ROOT, version);
  const db = new DatabaseSync(path.join(dir, "lifecycle.sqlite"), { readOnly: true });
  try {
    db.exec("BEGIN");
    const row = db.prepare(`
      SELECT c.state, c.change_class, t.sequence, t.to_state, t.evidence_sha256
      FROM capabilities c JOIN lifecycle_transitions t ON c.capability_version = t.capability_version
      WHERE c.capability_version = ? ORDER BY t.sequence DESC LIMIT 1
    `).get(version);
    const state = readProjectJson(path.join(dir, "state.json"));
    if (!row || !contract.states.includes(row.state) || state.schemaVersion !== "ai-painter-capability-lifecycle-state-v1"
        || state.capabilityVersion !== version || row.change_class !== state.changeClass
        || row.state !== state.state || row.to_state !== state.state || row.sequence !== state.sequence
        || row.evidence_sha256 !== (state.latestEvidence?.sha256 ?? null)) {
      throw new Error("lifecycle state and SQLite transition disagree");
    }
    let evidenceScope = null;
    if (row.sequence > 0) {
      const relative = `evidence/${String(row.sequence).padStart(3, "0")}-${row.state}.json`;
      if (state.latestEvidence?.path !== relative) throw new Error("invalid lifecycle evidence path");
      const bytes = fs.readFileSync(path.join(dir, relative));
      if (createHash("sha256").update(bytes).digest("hex") !== row.evidence_sha256) {
        throw new Error("lifecycle evidence digest mismatch");
      }
      const evidence = JSON.parse(bytes);
      if (evidence.capabilityVersion !== version || evidence.targetState !== state.state) {
        throw new Error("lifecycle evidence identity mismatch");
      }
      evidenceScope = evidence.evidenceScope ?? null;
    }
    return { capabilityVersion: version, state: state.state, sequence: row.sequence,
      latestEvidence: state.latestEvidence, evidenceScope, recordedReleaseIdentity: state.releaseIdentity };
  } finally {
    db.close();
  }
}
