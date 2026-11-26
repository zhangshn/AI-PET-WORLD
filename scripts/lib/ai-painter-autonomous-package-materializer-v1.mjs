import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { validateClosedLoopPackage, resolveExistingProjectFile, resolveWritableProjectPath } from "./ai-painter-autonomous-package-validation-v1.mjs";
import { writeExclusiveEvidence } from "./exclusive-evidence-write.mjs";

export const AUTONOMOUS_PACKAGE_ROOT = ".runtime/ai-painter/autonomous-closed-loop-packages";

export function materializeAutonomousClosedLoopPackage(candidate, {
  root = process.cwd(), recordedAtUtc = new Date().toISOString(),
  recoverExistingExact = false,
  _testHooks = null,
} = {}) {
  validateCandidate(candidate);
  const programLineage = Object.fromEntries(Object.entries(candidate.programFiles).map(([role, relativePath]) => [
    role, sha256File(resolveExistingFile(root, relativePath)),
  ]));
  const inputEvidence = candidate.inputEvidencePaths.map((relativePath) => ({
    path: normalize(relativePath), sha256: sha256File(resolveExistingFile(root, relativePath)),
  }));
  const phaseAdapters = Object.fromEntries(Object.entries(candidate.phaseAdapters).map(([phase, binding]) => [phase, {
    kind: "project_module_export", path: normalize(binding.path),
    sha256: sha256File(resolveExistingFile(root, binding.path)), exportName: binding.exportName,
  }]));
  const spec = {
    schemaVersion: "ai-painter-autonomous-closed-loop-package-v1",
    packageIdentity: candidate.packageIdentity,
    capabilityVersion: candidate.capabilityVersion,
    ownerAuthorizationRequired: false,
    ownerInStateMachine: false,
    maxInfrastructureRecoveryAttempts: candidate.maxInfrastructureRecoveryAttempts,
    outputRoot: normalize(candidate.outputRoot),
    programLineage,
    inputEvidence,
    phaseAdapters,
    recordedAtUtc,
    materializedBy: "local_ai_painter_autonomous_package_materializer",
  };
  const bytes = Buffer.from(`${JSON.stringify(spec, null, 2)}\n`, "utf8");
  const packageSha256 = sha256(bytes);
  validateClosedLoopPackage(spec, { root, packageSha256 });

  const relativeRoot = `${AUTONOMOUS_PACKAGE_ROOT}/${spec.packageIdentity}`;
  const absoluteRoot = resolveInsideRoot(root, relativeRoot);
  checkPublicationPath(root, absoluteRoot);
  fs.mkdirSync(path.dirname(absoluteRoot), { recursive: true });
  if (fs.existsSync(absoluteRoot)) {
    assert(recoverExistingExact,
      "autonomous package identity already exists");
    assert(fs.statSync(absoluteRoot).isDirectory(),
      "autonomous package identity is not a directory");
  } else {
    fs.mkdirSync(absoluteRoot, { recursive: false });
  }
  checkPublicationPath(root, absoluteRoot);
  if (typeof _testHooks?.afterPackageRootCreated === "function") {
    _testHooks.afterPackageRootCreated({ absoluteRoot, packageIdentity: spec.packageIdentity });
  }
  const packagePath = path.join(absoluteRoot, "package.json");
  const manifestPath = path.join(absoluteRoot, "manifest.json");
  const manifestBytes = Buffer.from(`${JSON.stringify({
    schemaVersion: "ai-painter-autonomous-closed-loop-package-manifest-v1",
    status: "materialized_not_started", packageIdentity: spec.packageIdentity,
    packagePath: `${relativeRoot}/package.json`, packageSha256,
    ownerAuthorizationRequired: false, ownerResponseRequired: false,
    recordedAtUtc,
  }, null, 2)}\n`, "utf8");
  persistExactFile(packagePath, bytes, { root, recoverExistingExact });
  if (typeof _testHooks?.afterPackagePersisted === "function") {
    _testHooks.afterPackagePersisted({ packagePath, packageSha256 });
  }
  persistExactFile(manifestPath, manifestBytes, { root, recoverExistingExact });
  return {
    packageIdentity: spec.packageIdentity,
    packagePath: `${relativeRoot}/package.json`, packageSha256,
    manifestPath: `${relativeRoot}/manifest.json`,
    ownerAuthorizationRequired: false,
  };
}

function persistExactFile(targetPath, bytes, { root, recoverExistingExact }) {
  checkPublicationPath(root, targetPath);
  const stagedPath = targetPath + ".staged";
  if (lstatExisting(targetPath)) {
    assert(recoverExistingExact,
      "autonomous package file already exists: " + path.basename(targetPath));
    verifyExactFile(targetPath, bytes, stagedPath,
      "autonomous package recovery bytes differ: " + path.basename(targetPath));
    return;
  }
  if (!lstatExisting(stagedPath)) writeExclusiveEvidence(stagedPath, bytes, 0o600);
  checkPublicationPath(root, stagedPath);
  const stagedIdentity = verifyExactFile(stagedPath, bytes, targetPath,
    "autonomous package staged bytes differ: " + path.basename(targetPath));
  let created = false;
  try {
    fs.linkSync(stagedPath, targetPath);
    created = true;
  } catch (error) {
    if (error?.code !== "EEXIST") throw error;
  }
  checkPublicationPath(root, targetPath);
  checkPublicationPath(root, stagedPath);
  assert(sameFile(stagedIdentity, lstatExisting(stagedPath)), "autonomous package staged file identity changed");
  if (created) assert(sameFile(stagedIdentity, lstatExisting(targetPath)), "autonomous package target file identity changed");
  verifyExactFile(targetPath, bytes, stagedPath,
    "autonomous package concurrent recovery bytes differ: " + path.basename(targetPath));
  verifyExactFile(stagedPath, bytes, targetPath,
    "autonomous package staged bytes differ: " + path.basename(targetPath));
  assert(sameFile(stagedIdentity, lstatExisting(stagedPath)), "autonomous package staged file identity changed");
  fs.unlinkSync(stagedPath);
}

function lstatExisting(filePath) {
  try { return fs.lstatSync(filePath, { bigint: true }); }
  catch (error) { if (error?.code === "ENOENT") return null; throw error; }
}

function sameFile(left, right) {
  return !!left && !!right && left.dev === right.dev && left.ino === right.ino;
}

function verifyExactFile(filePath, bytes, partnerPath, mismatchMessage) {
  const before = lstatExisting(filePath);
  assert(before?.isFile() && !before.isSymbolicLink(), "autonomous package requires a regular file: " + filePath);
  if (before.nlink !== 1n) {
    const partner = lstatExisting(partnerPath);
    // A successful link followed by interrupted unlink legitimately leaves two names.
    assert(before.nlink === 2n && partner?.isFile() && !partner.isSymbolicLink()
      && partner.nlink === 2n && sameFile(before, partner), "autonomous package has an unowned linked file: " + filePath);
  }
  assert(fs.readFileSync(filePath).equals(bytes), mismatchMessage);
  const after = lstatExisting(filePath);
  assert(after?.isFile() && !after.isSymbolicLink() && sameFile(before, after)
    && before.nlink === after.nlink, "autonomous package file identity changed: " + filePath);
  return after;
}

function checkPublicationPath(root, absolutePath) {
  const relative = path.relative(path.resolve(root), absolutePath);
  resolveWritableProjectPath(root, relative);
  const parts = relative.split(path.sep);
  assert(parts.shift() === ".runtime", "autonomous package publication is outside runtime");
  let current = path.join(path.resolve(root), ".runtime");
  // The configured .runtime mount is allowed; aliases below it are not package identity.
  for (const part of parts) {
    current = path.join(current, part);
    const stat = lstatExisting(current);
    if (!stat) break;
    assert(!stat.isSymbolicLink(), "autonomous package publication path changed: " + current);
  }
}

function validateCandidate(candidate) {
  assert(candidate?.schemaVersion === "ai-painter-autonomous-closed-loop-candidate-v1", "candidate schema mismatch");
  assert(/^[a-z0-9][a-z0-9-]{7,127}$/.test(candidate.packageIdentity ?? ""), "candidate package identity is invalid");
  assert(typeof candidate.capabilityVersion === "string" && candidate.capabilityVersion.length >= 3, "candidate capabilityVersion is invalid");
  assert(candidate.ownerAuthorizationRequired === false, "candidate cannot require Owner authorization");
  assert(Number.isInteger(candidate.maxInfrastructureRecoveryAttempts) && candidate.maxInfrastructureRecoveryAttempts >= 0 && candidate.maxInfrastructureRecoveryAttempts <= 3, "candidate recovery limit is invalid");
  assert(typeof candidate.outputRoot === "string" && candidate.outputRoot.startsWith(".runtime/ai-painter/") && !candidate.outputRoot.includes("..") && !candidate.outputRoot.includes("\\"), "candidate outputRoot is invalid");
  assert(candidate.programFiles && Object.keys(candidate.programFiles).length > 0, "candidate programFiles are required");
  assert(Array.isArray(candidate.inputEvidencePaths) && candidate.inputEvidencePaths.length > 0, "candidate evidence paths are required");
  assert(candidate.phaseAdapters && typeof candidate.phaseAdapters === "object", "candidate phase adapters are required");
}

function resolveExistingFile(root, relativePath) {
  assert(typeof relativePath === "string" && relativePath.length > 0 && !path.isAbsolute(relativePath) && !/^[A-Za-z]:[\\/]/.test(relativePath), "candidate path must be project-relative");
  const absolute = resolveInsideRoot(root, relativePath);
  assert(fs.existsSync(absolute) && fs.statSync(absolute).isFile(), `candidate file is missing: ${relativePath}`);
  return resolveExistingProjectFile(root, relativePath);
}
function resolveInsideRoot(root, relativePath) {
  const projectRoot = path.resolve(root);
  const absolute = path.resolve(projectRoot, relativePath);
  assert(absolute.startsWith(`${projectRoot}${path.sep}`), `candidate path escapes project root: ${relativePath}`);
  return absolute;
}
function normalize(value) { return value.replaceAll("\\", "/"); }
function sha256File(filePath) { return sha256(fs.readFileSync(filePath)); }
function sha256(bytes) { return crypto.createHash("sha256").update(bytes).digest("hex"); }
function assert(condition, message) { if (!condition) throw new Error(message); }
