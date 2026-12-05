// Current professional audit algorithm with an explicit image dependency version.
// Original frozen execution and thresholds are not rewritten or requalified.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import {extractStyleFeatures} from "./ai-assisted-style-fingerprint-image-v2.mjs";
export async function auditProfessionalAestheticFromFrozenContract({
  imagePath,
  thresholdContract,
  styleFingerprintPath,
  expectedStyleFingerprintSha256,
}) {
  assert.equal(sha256File(styleFingerprintPath), expectedStyleFingerprintSha256, "style fingerprint changed before review");
  const fingerprint = JSON.parse(fs.readFileSync(styleFingerprintPath, "utf8"));
  assert.equal(fingerprint.fingerprintId, thresholdContract.styleFingerprint.fingerprintId);
  assert.ok((fingerprint.positiveSamples ?? []).length >= 5, "professional aesthetic calibration sample count is insufficient");
  const extracted = await extractStyleFeatures(imagePath);
  const values = Object.fromEntries(extracted.featureNames.map((name, index) => [name, extracted.vector[index]]));
  const professional = thresholdContract.professionalAestheticThresholds;
  const axes = professional.multiscaleTextureUpperEnvelope.axes;
  const textureViolations = Object.entries(axes)
    .filter(([name, maximum]) => Number(values[name]) > maximum)
    .map(([name, maximum]) => ({ feature: name, candidate: round(values[name]), frozenMaximum: maximum }));
  const quietRegionVariance = round(values.block_variance_q10);
  const hierarchyRatio = round(values.block_variance_q10 / Math.max(values.block_variance_q90, professional.textureHierarchyUpperEnvelope.denominatorFloor.value));
  const issues = [];
  if (textureViolations.length >= professional.multiscaleTextureUpperEnvelope.failureViolationCount.value) {
    issues.push({ code: "professional_multiscale_texture_noise_overload", severity: "error", affectedRegion: "whole_frame" });
  }
  if (quietRegionVariance > professional.quietRegionUpperEnvelope.value) {
    issues.push({ code: "professional_quiet_region_missing", severity: "error", affectedRegion: "whole_frame" });
  }
  if (hierarchyRatio > professional.textureHierarchyUpperEnvelope.value) {
    issues.push({ code: "professional_texture_hierarchy_collapsed", severity: "error", affectedRegion: "whole_frame" });
  }
  return {
    schemaVersion: "ai-painter-stage4-v2-professional-aesthetic-audit-v1",
    status: issues.length === 0 ? "professional_aesthetic_passed" : "professional_aesthetic_failed",
    passed: issues.length === 0,
    method: "explicit_frozen_style_fingerprint_multiscale_texture_envelope_v2",
    styleFingerprint: { fingerprintId: fingerprint.fingerprintId, sha256: expectedStyleFingerprintSha256 },
    candidate: {
      imageSha256: sha256File(imagePath),
      multiscaleTextureValues: Object.fromEntries(
        Object.keys(axes).map((name) => [name, round(values[name])]),
      ),
      quietRegionVariance,
      textureHierarchyRatio: hierarchyRatio,
    },
    textureViolations,
    issues,
  };
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function round(value) {
  return Math.round(Number(value) * 1_000_000) / 1_000_000;
}
