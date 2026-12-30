"""Fixed released train membership. Decoding has no model, subprocess or GPU dependency."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import hashlib
from io import BytesIO
import json
from pathlib import Path
import random

from .native_stage_geometry_v1 import NativeStageGeometry
from .object_appearance_regime_input_cpu import SEASONS
from .object_ecology_regime_input_cpu import ECOLOGIES
from .split_release import bound_json, canonical_bytes, project_file, read_bound

MANIFEST = {"path": "data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-4c32aee371b5fcaaa36b316199c7e7560892af7c0a5b908cfd6a6d44b4f0e6f7/manifest.json",
            "sha256": "499daf40061da91ce1e367ee5c4e3493491b5e5c1701806d8c4246502e73cd23"}
BASELINE = {"path": ".runtime/ai-painter/controller-repair-reviews/native-stage0-source-gate-219-20261103/cpu-ready.json",
            "sha256": "9e7b4f567faaba6a82c603a8c3b2c6fa205b48962afe017c86bf5fef2a8036f8"}
V9_RUN = "stage0-native-256-support-structure-v9"
V9_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v9.json",
    "sha256": "aae63fc1f8196bf0b804633a733e7213236239b486be9601fa1f86c0b1e29a50",
}
V10_RUN = "stage0-native-256-support-structure-v10"
V10_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v10.json",
    "sha256": "d77340c0c0e04fef600d1f638c5be1f4e0ebfbf18edd43f54b2ae9097a12e359",
}
V11_RUN = "stage0-native-256-support-structure-v11"
V11_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v11.json",
    "sha256": "1004f65114ee0fae868872a14b8f368fce7a572430d358dcfa8846ca5d79e552",
}
V12_RUN = "stage0-native-256-support-structure-v12"
V12_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v12.json",
    "sha256": "980b82105b38776ca1a1c0a5aaa4ded990f8233ae2dd3f213c446e83a7812e51",
}
V13_RUN = "stage0-native-256-support-structure-v13"
V13_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v13.json",
    "sha256": "100392f83d62abaaf5d803f5e9b2b8cb9cb072e11bdf149f7139b4233a32a589",
}
V14_RUN = "stage0-native-256-support-structure-v14"
V14_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v14.json",
    "sha256": "abd94fbfe1baf763a695b32eb2609c129f5c21b152ac32c6f0fba98b07c8f314",
}
V15_RUN = "stage0-native-256-support-structure-v15"
V15_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v15.json",
    "sha256": "05da058ca0837e87e21956171aaec0f58d024e8027ab9f4097bf6b08c6244439",
}
V16_RUN = "stage0-native-256-support-structure-v16"
V16_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v16.json",
    "sha256": "0d0ec07db9712961643ca9e763180d16c8fc1fb3ee27c28172da3c8722064d91",
}
V17_RUN = "stage0-native-256-support-structure-v17"
V17_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v17.json",
    "sha256": "f311bf6dfd7fec19786cd72905c5d2812396a305a27f4f55d92b7c163a15a3d6",
}
V18_RUN = "stage0-native-256-support-structure-v18"
V18_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v18.json",
    "sha256": "56afba19312a589969d24d9cc221108886ffb845ae329fb2a69c625eb20358f9",
}
V19_RUN = "stage0-native-256-support-structure-v19"
V19_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v19.json",
    "sha256": "51fd32f585a24033e941b94d7d572535f27316fe8538c9278f60499199838790",
}
V20_RUN = "stage0-native-256-support-structure-v20"
V20_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v20.json",
    "sha256": "3b944eb933d3bc6e01263dc65e0bb8ee48d0f990d7afb428e9d726262232da79",
}
V21_RUN = "stage0-native-256-support-structure-v21"
V21_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v21.json",
    "sha256": "47967f4f206e2934d6d0e51b5af51a7965edd3962d5c9758aeb3b0d9dabffdb7",
}
V22_RUN = "stage0-native-256-support-structure-v22"
V22_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v22.json",
    "sha256": "da01cb4f8741e8a7c3e4871bcb71336d5290d382f517495aba529aeba1febec8",
}
V23_RUN = "stage0-native-256-support-structure-v23"
V23_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v23.json",
    "sha256": "2a369461e42139229a24820ee7c7ee69cbacb7c71de2b53d29b1368b50601978",
}
V24_RUN = "stage0-native-256-support-structure-v24"
V24_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v24.json",
    "sha256": "1903945af7be14152ad27d2155dd096ec83b21e12b2dc9e4d8d3fceb8e65887c",
}
V25_RUN = "stage0-native-256-support-structure-v25"
V25_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v25.json",
    "sha256": "b1ec52a4bdc8694271a88b135d32c5186aa5090f63f29b208dddc1e4976b7d83",
}
V26_RUN = "stage0-native-256-support-structure-v26"
V26_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v26.json",
    "sha256": "a22c0833f9d5b553251c43fb561115879430347ae710396db921af11d0573e7e",
}
V27_RUN = "stage0-native-256-support-structure-v27"
V27_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v27.json",
    "sha256": "e1b29cffe03ac38d27e0519580a666112b5f9cf0f4bb2797fc2231cf44e05844",
}
V28_RUN = "stage0-native-256-support-structure-v28"
V28_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v28.json",
    "sha256": "9eee4f4719382afd48c1473ad3ebdd5c5fb109b763a320a5cce823bf2cc612d0",
}
V29_RUN = "stage0-native-256-support-structure-v29"
V29_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v29.json",
    "sha256": "c2267cd58e4bf4e292220fe2ae2892c0966d2b8eb0294a0af93418882ebb92d5",
}
V30_RUN = "stage0-native-256-support-structure-v30"
V30_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v30.json",
    "sha256": "a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d",
}
PAIRED_RUNS = (V28_RUN, V29_RUN, V30_RUN)
DECODER_WEIGHT_RUNS = (V26_RUN, V27_RUN, *PAIRED_RUNS)
TERRAIN_WEIGHT_RUNS = (V22_RUN, V23_RUN, V24_RUN, V25_RUN, *DECODER_WEIGHT_RUNS)
STEM_FAILURES = {
    V17_RUN: (V18_POLICY, "biasCorrection", 1),
    V18_RUN: (V19_POLICY, "normCorrection", 0),
    V19_RUN: (V20_POLICY, "terrainInputCorrection", 108),
    V20_RUN: (V21_POLICY, "terrainBiasCorrection", 5),
    V21_RUN: (V22_POLICY, "terrainWeightCorrection", 8),
    V24_RUN: (V25_POLICY, "orderedAdjoints", 108),
    V25_RUN: (V26_POLICY, "decoderFilterCorrection", 86),
    V27_RUN: (V28_POLICY, "pairedNormalization", 108),
    V28_RUN: (V29_POLICY, "pairedConvolution", 108),
}
SOURCE_POLICIES = {V30_RUN: V30_POLICY, V29_RUN: V29_POLICY, V28_RUN: V28_POLICY, V27_RUN: V27_POLICY, V26_RUN: V26_POLICY,
                   V25_RUN: V25_POLICY, V24_RUN: V24_POLICY,
                   V23_RUN: V23_POLICY, V22_RUN: V22_POLICY,
                   V21_RUN: V21_POLICY, V20_RUN: V20_POLICY,
                   V19_RUN: V19_POLICY, V18_RUN: V18_POLICY,
                   V17_RUN: V17_POLICY, V16_RUN: V16_POLICY, V15_RUN: V15_POLICY,
                   V14_RUN: V14_POLICY, V13_RUN: V13_POLICY, V12_RUN: V12_POLICY,
                   V9_RUN: V9_POLICY, V10_RUN: V10_POLICY, V11_RUN: V11_POLICY}
GEOMETRY = NativeStageGeometry(1)
ROLES = {"tree":"object_tree", "rock":"object_rock", "shrub":"object_vegetation", "grass_detail":"object_vegetation"}


def need(value, message):
    if not value:
        raise ValueError("native_stage1_source: "+message)


def _stage0_model(run):
    if run in (*STEM_FAILURES, *TERRAIN_WEIGHT_RUNS):
        return "terrain_ecology_native_terrain_contrast_v1"
    return "terrain_ecology_native_recomputed_stage_v1"


def sha(data):
    return hashlib.sha256(data).hexdigest()


def plane(raw, mode, resampling, *, geometry=GEOMETRY):
    import numpy as np
    from PIL import Image
    with Image.open(BytesIO(raw)) as image:
        need(image.format == "PNG" and image.mode == mode and image.size == (1024,768), "native PNG dimensions/mode")
        if image.size == (geometry.width, geometry.height):
            return np.array(image, dtype=np.uint8)
        result = np.array(image.resize((geometry.width, geometry.height), resample=resampling), dtype=np.uint8)
        if mode == "L" and resampling == Image.Resampling.NEAREST and not result.any():
            # An actually empty source is valid. A missed structure cannot be relabelled as absent.
            need(image.getbbox() is None, "nonempty discrete channel vanished during resize")
        return result


def object_geometry(channels, table, order, *, geometry=GEOMETRY):
    """Check authoritative role masks and the original stage-scaled local patch from sampled instance labels."""
    import numpy as np
    need(len(channels) == len(order) and all(c.shape == geometry.spatial_shape for c in channels),
         "condition canvas mismatch")
    label = channels[order.index("object_instance")]
    need(list(sorted(set(np.unique(label))-{0})) == list(range(1,len(table)+1)), "instance labels missing or foreign")
    need(np.array_equal(label>0,channels[order.index("object_footprints")]==255), "footprint membership")
    need(np.isin(channels[order.index("object_footprints")], [0,255]).all(), "non-binary footprints")
    for role in set(ROLES.values()):
        ids = [r["value"] for r in table if ROLES[r["kind"]] == role]
        need(np.array_equal(channels[order.index(role)],np.isin(label,ids).astype(np.uint8)*255),"object role "+role)
    rows = []
    for i,r in enumerate(table,1):
        need(r["value"] == i and r["kind"] in ROLES, "instance order")
        f = r["footprint"]; x,y,w,h = [f[k] for k in ("x","y","width","height")]
        need(all(type(v) is int for v in (x,y,w,h)) and min(x,y)>=0 and min(w,h)>0 and x+w<=1024 and y+h<=768,"source footprint")
        yy,xx = np.where(label==i)
        l,t,right,bottom = (int(xx.min()),int(yy.min()),int(xx.max()),int(yy.max()))
        centres = [float(geometry.native_pixel_centers(n)) for n in (l,t,right,bottom)]
        tol = geometry.native_half_pixel_tolerance
        need(centres[0]>=x-tol and centres[1]>=y-tol and centres[2]<=x+w+tol and centres[3]<=y+h+tol,"native core outside source footprint")
        radius=geometry.support_radius(ROLES[r["kind"]]);size=geometry.patch_size
        px=(l+right)//2-size//2;py=(t+bottom)//2-size//2
        support=[max(0,l-radius),max(0,t-radius),min(geometry.width,right+radius+1),min(geometry.height,bottom+radius+1)]
        need(px<=support[0] and py<=support[1] and px+size>=support[2] and py+size>=support[3],"object support outside valid local patch")
        rows.append({"objectId":r["objectId"],"value":i,"kind":r["kind"],"sourceFootprint":f,"corePixels":int(xx.size),
                     "coreBoundsInclusive":[l,t,right,bottom],"nativeCoreCentreBounds":centres,
                     "patch":[px,py,size,size],"supportRadius":radius,"supportBoundsExclusive":support})
    return rows


def _checked_review(result, spec, report):
    """Keep archived rejection separate from a failed reconstruction of its components."""
    try:
        feedback = _review_feedback(spec, report)
    except _EVIDENCE_ERRORS + (AttributeError,):
        return dict(result, reason="fixed_review_evidence_unavailable", missingOrInvalid="review_components")
    return dict(result, reviewFeedback=feedback)


def _windows_host_observation(pid, stamp):
    """Use one read-only process handle for both liveness and creation time."""
    import _winapi
    import ctypes
    from ctypes import wintypes
    query = ctypes.WinDLL("kernel32", use_last_error=True).GetProcessTimes
    query.argtypes = [wintypes.HANDLE] + [ctypes.POINTER(wintypes.FILETIME)] * 4
    query.restype = wintypes.BOOL
    try:
        # PROCESS_QUERY_LIMITED_INFORMATION and SYNCHRONIZE, no termination right.
        handle = _winapi.OpenProcess(0x1000 | _winapi.SYNCHRONIZE, False, pid)
    except OSError as error:
        return "absent" if error.winerror == 87 else "unknown"
    try:
        times = [wintypes.FILETIME() for _ in range(4)]
        if not query(handle, *(ctypes.byref(value) for value in times)):
            return "unknown"
        state = _winapi.WaitForSingleObject(handle, 0)
        if state == _winapi.WAIT_OBJECT_0:
            return "absent"
        if state != _winapi.WAIT_TIMEOUT:
            return "unknown"
        ticks = (times[0].dwHighDateTime << 32) | times[0].dwLowDateTime
        # CIM reports the start time truncated to a microsecond.
        actual = datetime(1601, 1, 1, tzinfo=timezone.utc) + timedelta(microseconds=ticks // 10)
        return "running" if actual == stamp else "pid_reused"
    finally:
        _winapi.CloseHandle(handle)


def _host_observation(pid, created):
    """Compare the launch identity, not just PID existence. Never terminate or start a process."""
    import sys
    stamp = datetime.fromisoformat(created.replace("Z", "+00:00"))
    need(stamp.tzinfo is not None and type(pid) is int and 0 < pid <= 2**32-1, "host identity")
    if sys.platform == "win32":
        try:
            return _windows_host_observation(pid, stamp)
        except (ImportError, OSError, OverflowError):
            return "unknown"
    try:
        import psutil
    except ImportError:
        return "unknown"
    try:
        return "running" if abs(psutil.Process(pid).create_time() - stamp.timestamp()) < .001 else "pid_reused"
    except psutil.NoSuchProcess:
        return "absent"
    except (psutil.Error, OSError):
        return "unknown"


_EVIDENCE_ERRORS = (ValueError, KeyError, TypeError, IndexError, OSError, OverflowError, RuntimeError)


_REVIEW_ROLES = ("object_footprints", "object_tree", "object_rock", "object_vegetation")


def _review_feedback(spec, report):
    """Reconcile archived floats and decisions only. Never substitute PNG metrics or score images."""
    epoch = spec["budget"]["epochs"]
    policy = spec["review"]
    reference = policy["reference"]
    baseline = report["baseline"]
    rows = report["rows"]
    need(report["schema"] == f"native-stage{spec.get('stage', 0)}-fixed-development-review-v1"
         and report["runId"] == spec["runId"] and report["epoch"] == epoch
         and report["source"] == spec["sourceRelease"] and report["validationSplit"] == spec["validationMembership"]
         and len(rows) == len({r["sampleId"] for r in rows}) == spec["dataRoles"]["developmentCount"] == 8
         and report["worldEntryAllowed"] is report["trainingMayContinue"] is False, "review identity")
    for name, field in (("source", "baselineCpuReport"), ("checkpoint", "baselineCheckpoint")):
        need(baseline[name] == {key: policy[field][key] for key in ("path", "sha256")}, "fixed baseline")
    need(baseline["metrics"] == reference, "baseline metrics")

    # Same eight-row order and binary64 additions as rankNativeDevelopment.
    def reconcile(field, mae_key, metrics, at_epoch):
        total = 0.0
        counts = dict.fromkeys(_REVIEW_ROLES, 0)
        worst = None
        for row in rows:
            mae = row[mae_key]
            need(type(mae) in (float, int) and 0 <= mae <= 1 and row["epoch"] == epoch
                 and set(row["byObject"]) == set(counts), "review observation")
            total += mae
            for role in counts:
                score = row["byObject"][role][field]
                if score is None:
                    continue
                need(type(score) in (float, int) and -1 <= score <= 1, "object correlation")
                counts[role] += 1
                if worst is None or score < worst[0]:
                    worst = (score, row["sampleId"], role)
        need(all(counts.values()) and metrics == {
            "epoch": at_epoch, "worstApplicableObjectCorrelation": worst[0],
            "meanValidationRgbMae": total / len(rows), "applicableImageCounts": counts,
            "rank": [worst[0], -total / len(rows), -at_epoch]}, "fixed eight metrics")
        return {"sampleId": worst[1], "channelId": worst[2]}

    metrics = report["metrics"]
    location = reconcile("candidate", "floatRgbMae", metrics, epoch)
    reconcile("baseline", "baselineRgbMae", reference, reference["epoch"])
    mae_delta = metrics["meanValidationRgbMae"] - reference["meanValidationRgbMae"]
    worst_delta = metrics["worstApplicableObjectCorrelation"] - reference["worstApplicableObjectCorrelation"]
    retention = report["retention"]
    retained = mae_delta <= 0 and worst_delta > 0
    need(retention["meanRgbDoesNotRegress"] is (mae_delta <= 0)
         and retention["worstObjectStrictlyImproves"] is (worst_delta > 0)
         and retention["passed"] is retained, "retention components")

    absolute = report["absolute"]
    subject = policy["subject"]
    alignment = absolute["alignment"]
    decision = absolute["decision"]
    selected = [row for row in rows if row["sampleId"] == subject]
    need(absolute["scopeId"] == subject and len(selected) == 1
         and alignment["conditionPackFileSha256"] == selected[0]["conditionPack"]["sha256"], "dry subject")
    channels = alignment["channelAudits"]
    objects = [row for row in alignment["objectSemanticAudits"] if row["channelId"] in _REVIEW_ROLES]
    water = [ch for ch in channels if ch["channelId"] == "terrain_water"]
    need(sorted(ch["channelId"] for ch in channels) == ["terrain_path_ground", "terrain_water"]
         and len(water) == 1 and water[0]["absenceExpected"] is True and water[0]["expectedNonZeroRatio"] == 0
         and sorted(obj["channelId"] for obj in objects) == sorted(_REVIEW_ROLES), "dry audit coverage")
    detail, aesthetic = absolute["detail"], absolute["aesthetic"]
    alignment_issues = [issue for row in channels + alignment["objectSemanticAudits"] for issue in row["issues"]]
    alignment_issues.extend(alignment["hydrologyConnectivityAudit"]["issues"])
    need(alignment["issues"] == alignment_issues and alignment["passed"] is (not alignment_issues)
         and detail["passed"] is (not detail["issueCodes"]) and aesthetic["passed"] is (not aesthetic["issues"]),
         "auditor issues")
    codes = detail["issueCodes"] + [issue["code"] for issue in aesthetic["issues"] + alignment["issues"]]
    need(all(isinstance(code, str) and code for code in codes), "invalid issue code")
    codes = list(dict.fromkeys(codes))
    responses = {}
    for audit in channels + alignment["objectSemanticAudits"]:
        local = [issue["code"] for issue in audit["issues"]]
        need(audit["passed"] is (not local) and all(code in codes for code in local), "channel issues")
        role = audit["channelId"]
        if role not in _REVIEW_ROLES:
            continue
        if audit["status"] == "not_applicable_empty_object_semantic_mask":
            need(audit["expectedNonZeroRatio"] == 0 and not local, "empty object mask")
            responses[role] = None
            continue
        # The auditor stores rounded measurements. Reconcile its original local
        # and reference verdicts instead of thresholding rounded values again.
        local_ok = f"condition_{role}_visual_response_missing" not in local
        ref_ok = f"condition_{role}_reference_semantic_mismatch" not in local
        need(audit["localResponsePassed"] is local_ok and audit["passed"] is (local_ok and ref_ok)
             and audit["referenceComparisonMode"] == "post_generation_held_out_masked_rgb_edge_correlation_v1"
             and audit["referenceResponse"]["maskedPixelCount"] > 0, "object evidence")
        responses[role] = {"localResponsePassed": local_ok, "referenceMatched": ref_ok}
    gates = {"detailPassed": detail["passed"], "aestheticPassed": aesthetic["passed"],
             "alignmentPassed": alignment["passed"], "waterAbsencePassed": water[0]["passed"],
             "objectSemanticsPassed": all(obj["passed"] for obj in objects)}
    numeric = all(gates.values())
    need(all(type(value) is bool and decision[key] is value for key, value in gates.items())
         and numeric == (not codes) and decision["issueCodes"] == codes
         and decision["status"] == ("dry_single_world_numeric_passed_visual_approval_pending" if numeric
                                    else "dry_single_world_review_failed_closed")
         and decision["positiveWaterAndShorelineCapability"] == "unverified_not_passed"
         and decision["visualApprovalGranted"] is decision["formalStage4QualificationGranted"] is
         decision["runtimePublicationGranted"] is False, "dry decision")
    issues = ([] if retained else ["validation_not_improved_without_mean_rgb_regression"]) + codes
    passed = retained and numeric
    need(report["issues"] == issues and report["qualityPassed"] is passed
         and report["status"] == f"stage{spec.get('stage', 0)}_quality_{'passed' if passed else 'rejected'}", "review issues")
    regressions = []
    for row in rows:
        delta = row["floatRgbMae"] - row["baselineRgbMae"]
        need(row["rgbMaeDelta"] == delta, "RGB delta")
        lower = []
        for role in _REVIEW_ROLES:
            item = row["byObject"][role]
            a, b = item["candidate"], item["baseline"]
            diff = None if a is None or b is None else a - b
            need(item["difference"] == diff, "object delta")
            if diff is not None and diff < 0:
                lower.append(role)
        row_codes = (["higher_rgb_mae_than_fixed_baseline"] if delta > 0 else []) + [k + "_correlation_lower" for k in lower]
        chosen = row["sampleId"] == subject
        need(row["absoluteScope"] == ("frozen_preselected_dry_subject" if chosen else "fixed_eight_metrics_only")
             and row["issues"] == row_codes + (codes if chosen else []), "per-image review issues")
        if row_codes:
            regressions.append({"sampleId": row["sampleId"], "rgbMaeDelta": delta, "lowerCorrelations": lower})
    return {"epoch": epoch, "issues": issues,
            "fixedEight": {**retention, "meanRgbMaeDelta": mae_delta, "worstCorrelationDelta": worst_delta,
                           "meanValidationRgbMae": metrics["meanValidationRgbMae"],
                           "worstApplicableObjectCorrelation": metrics["worstApplicableObjectCorrelation"],
                           "worst": location, "regressions": regressions},
            "drySubject": {"sampleId": subject, **gates, "issueCodes": codes,
                           "channels": {r["channelId"]: r["passed"] for r in channels},
                           "objects": responses,
                           "positiveWaterAndShorelineCapability": decision["positiveWaterAndShorelineCapability"]}}


def _service_utc(stamp):
    """The native service serializes UTC using Date.toISOString()."""
    need(isinstance(stamp, str) and stamp.endswith("Z"), "native UTC timestamp")
    parsed = datetime.fromisoformat(stamp[:-1] + "+00:00")
    need(parsed.isoformat(timespec="milliseconds").replace("+00:00", "Z") == stamp,
         "native UTC precision")
    return parsed


def _opening_window(spec, opening):
    # An expired original deadline remains valid historical evidence.
    try:
        start = _service_utc(opening["startedAtUtc"])
        end = _service_utc(opening["runDeadlineUtc"])
        seconds = spec["budget"]["maxRunSeconds"]
        if seconds == spec["service"]["resourceLimits"]["totalSeconds"] and end == start + timedelta(seconds=seconds):
            return start, end
    except _EVIDENCE_ERRORS:
        pass
    return None


def _check_opening_host(host, original, started):
    """Only the service's redacted boot record is part of the new run."""
    def utc(value):
        need(isinstance(value, str) and value.endswith("Z"), "host UTC")
        return datetime.fromisoformat(value[:-1] + "+00:00")

    need(host["MachineIdentitySha256"] == original["MachineIdentitySha256"]
         and host["BootProvider"] == "Microsoft-Windows-Kernel-General" and host["BootEventId"] == 12
         and type(host["BootEventRecordId"]) is int and host["BootEventRecordId"] >= original["BootEventRecordId"],
         "opening machine or boot differs")
    boot = utc(host["BootEventUtc"])
    need(abs(boot - utc(host["OsBootUtc"])) <= timedelta(seconds=1)
         and max(utc(original["ObservedUtc"]), boot) <= utc(host["ObservedUtc"]) <= started,
         "opening host observation out of order")
    if host["BootEventRecordId"] == original["BootEventRecordId"]:
        need(boot == utc(original["BootEventUtc"]), "boot event time changed")
    else:
        need(boot > utc(original["ObservedUtc"]), "later kernel must follow recovery")


def _ticket_in_window(spec, window, ticket, *, final=False):
    """Mirror runOne/finalReadback. Never derive permission from wall time."""
    try:
        start, end = window
        issued = _service_utc(ticket["issuedAtUtc"])
        deadline = _service_utc(ticket["segmentDeadlineUtc"])
        if final:
            seconds = spec["finalReadback"]["maxWorkerSeconds"]
        else:
            seconds = spec["budget"]["maxSegmentSeconds"]
            need(seconds == spec["service"]["resourceLimits"]["segmentSeconds"], "segment budget")
        return (_service_utc(ticket["runDeadlineUtc"]) == end and start <= issued
                and deadline == min(issued + timedelta(seconds=seconds), end)
                and deadline - issued >= timedelta(seconds=1))
    except _EVIDENCE_ERRORS:
        return False


class _NativeParent:
    """Observe original Stage0 files. Neither a resume controller nor a transfer grant."""
    def __init__(self, source, review_terminal=None):
        self.source = source
        self.review_terminal = review_terminal
        self.run = source.stage0_run
        self.prefix = ".runtime/ai-painter/native-stage0-formal-training/" + self.run
        self.policy = SOURCE_POLICIES[self.run]
        self.refs = {}
        self.prediction_indices = {}
        self.absent = set()
        self.activations = None

    def path(self, name):
        p = project_file(self.source.root, self.prefix + "/" + name)
        mounted = (self.source.root / ".runtime").resolve()
        need(p.resolve() == mounted.joinpath(*p.relative_to(self.source.root / ".runtime").parts),
             "redirected stage evidence")
        return p

    def present(self, name):
        try:
            self.path(name).stat()
        except FileNotFoundError:
            self.absent.add(name)
            return False
        return True

    def host_sequence(self):
        return sorted(int(p.stem) for p in self.path("activations").glob("*.json") if p.stem.isdecimal())

    def verify_stable(self, observation):
        if self.activations is not None:
            need(self.host_sequence() == self.activations, "host changed during read")
        for name, binding in list(self.refs.items()):
            try:
                self.record_bytes(name, binding)
            except _EVIDENCE_ERRORS:
                if name not in self.prediction_indices:
                    raise
                observation.pop("verifiedPredictions", None)
                observation.update(reason="fixed_review_evidence_unavailable", predictionEvidence="changed",
                                   missingOrInvalid="prediction", predictionIndex=self.prediction_indices[name])
        for name in sorted(self.absent):
            need(not self.present(name), "stage evidence appeared during read")

    def record_bytes(self, name, binding):
        with self.path(name).open("rb") as stream:
            data = stream.read(1024 * 1024 + 1)
        need(len(data) <= 1024 * 1024, "stage evidence size")
        ref = {"path": self.prefix + "/" + name, "sha256": sha(data), "bytes": len(data)}
        if binding is not ...:
            need(binding == ref, "stage evidence binding: " + name)
        self.refs[name] = ref
        return data

    def read(self, name, binding=...):
        obj = json.loads(self.record_bytes(name, binding))
        need(isinstance(obj, dict), "stage evidence type")
        return obj

    def event(self, name):
        item = self.read("events/" + name + ".json")
        need((item["eventId"], item["runId"], item["phase"]) == (name, self.run, "train"), "stage event")
        return item

    def verify_fresh_opening(self, spec, opening, accepted):
        """Read the exact dispatch chain. It cannot issue permission or substitute V14 receipts."""
        need(accepted["opening"] == self.refs["opening.json"], "unbound opening")
        started = _service_utc(opening["startedAtUtc"])
        audit = bound_json(self.source.root, spec["predecessorClosure"]["audit"])
        _check_opening_host(opening["hostIdentity"], audit["host"], started)
        prefix = self.prefix + "-qualification/"

        def record(binding, name):
            need(binding["path"] == prefix + name and type(binding["bytes"]) is int
                 and 0 < binding["bytes"] <= 1024 * 1024, "foreign qualification")
            file = project_file(self.source.root, binding["path"])
            need(file.resolve() == (self.source.root / ".runtime").resolve().joinpath(
                *file.relative_to(self.source.root / ".runtime").parts), "redirected qualification")
            with file.open("rb") as stream:
                data = stream.read(binding["bytes"] + 1)
            need(len(data) == binding["bytes"] and sha(data) == binding["sha256"], "qualification bytes")
            return json.loads(data)

        dispatch = record(opening["grant"], "formal-dispatch.json")
        need(dispatch["mode"] == "formal_stage0_single_attempt" and dispatch["runId"] == self.run
             and dispatch["policySha256"] == self.policy["sha256"]
             and started < _service_utc(dispatch["startBeforeUtc"]) <= started + timedelta(minutes=10),
             "fresh dispatch identity or deadline")
        evidence = dispatch["qualification"]
        previous = None
        for phase, binding in zip(("cpu", "gpu-first24", "gpu-last24", "pair", "restore"),
                                  (evidence["cpu"], *evidence["phases"]), strict=True):
            folder = phase + "-" + self.policy["sha256"] + "/"
            terminal = record(binding, folder + "terminal.json")
            ticket = record(terminal["ticket"], folder + "ticket.json")
            need(terminal["status"] == "completed" and ticket["phase"] == phase
                 and ticket["runId"] == terminal["runId"] == self.run
                 and ticket["policy"] == terminal["policy"] == opening["policy"]
                 and ticket["previousPhase"] == previous
                 and _service_utc(ticket["issuedAtUtc"]) <= started, "incomplete qualification chain")
            previous = binding

    def verify_sealed_pairs(self, spec, d, n, seal, prior, history):
        """Reconstruct the registered order independently, without a torch import or a checkpoint load."""
        budget = spec["budget"]
        size, length = budget["trainPerEpoch"], budget["pairsPerSegment"]
        start = (n - 1) * length
        epoch, offset = divmod(start, size)
        need(size == len(self.source.ids) == 48 and length == 24, "native epoch size")
        ticket = self.reservation({"sealedPairs": start}, spec, d, n, prior)
        need(ticket is not None and self.refs[d + "ticket.json"] == seal["ticket"], "sealed ticket")
        if prior:
            restored = self.restore({}, d, n, prior, ticket)
            need(restored["workerPid"] == seal["workerPid"], "different restoring process")
        worker = self.read(d + "result.json", seal["result"])
        need(worker["workerPid"] == seal["workerPid"] and worker["runId"] == self.run
             and worker["policySha256"] == self.policy["sha256"] and worker["phase"] == "train"
             and worker["segment"] == n and worker["ticket"] == seal["ticket"]
             and worker["startPair"] == start and worker["endPair"] == start + length
             and worker["stateDigest"] == seal["stateDigest"] and worker["checkpoint"] == seal["checkpoint"],
             "sealed worker identity")
        raw = self.record_bytes(d + "pairs.jsonl", worker["pairLedger"])
        rows = [json.loads(line) for line in raw.splitlines()]
        need(len(rows) == length and canonical_bytes(rows) == canonical_bytes(worker["trainingRows"]),
             "training rows and pair ledger disagree")
        # Replaying the seed catches permutations inside either half of a complete epoch.
        order = list(range(size))
        random.Random(spec["seed"] + epoch + 1).shuffle(order)
        for i, row in enumerate(rows):
            index = order[offset + i]
            sid = self.source.ids[index]
            expected = {"epoch": epoch + 1, "zeroBasedEpochPosition": offset + i, "trainIndex": index, "sampleId": sid}
            count = start + i + 1
            history = sha(bytes.fromhex(history) + canonical_bytes(expected))
            need(canonical_bytes(row["position"]) == canonical_bytes(expected)
                 and row["image"] == self.source._originals[sid]["image"]
                 and canonical_bytes(row["counts"]) == canonical_bytes({"generator": count, "discriminator": count})
                 and canonical_bytes(row["ledger"]) == canonical_bytes({"generator": 1, "discriminator": 1, "sampleId": sid})
                 and row["historySha256"] == history, "unexpected train sample, order or update")
        need(worker["counts"] == rows[-1]["counts"] and worker["historySha256"] == history
             and seal["stateDigest"]["history"] == sha(canonical_bytes(history)), "sealed history digest")
        return history

    def observation(self):
        spec = bound_json(self.source.root, self.policy)
        need(spec["runId"] == self.run and spec["service"]["realRunRoot"] == self.prefix
             and spec["model"] == _stage0_model(self.run)
             and spec["sourceRelease"] == self.source.source_release
             and spec["trainMembership"] == self.source.manifest["splits"]["train"]
             and spec["validationMembership"] == self.source.manifest["splits"]["validation"]
             and spec["stageAdvanceRequiresIndependentReview"] is True, "native stage lineage")
        opening = self.read("opening.json")
        budget = spec["budget"]
        accepted = self.event("accepted")
        need(opening["runId"] == self.run and opening["phase"] == "train"
             and accepted["policy"] == opening["policy"]
             and opening["policy"] == {**self.policy, "bytes": project_file(self.source.root, self.policy["path"]).stat().st_size}
             and opening["automaticRetries"] == spec["automaticRetries"] == 0
             and opening["maximumSegments"] == budget["segments"], "native opening")
        self.window = _opening_window(spec, opening)
        if "predecessorClosure" in spec:
            self.verify_fresh_opening(spec, opening, accepted)
        result = {"runId": self.run, "policySha256": self.policy["sha256"], "targetStage": self.source.geometry.stage,
                  "sourceReleaseSha256": spec["sourceRelease"]["sha256"], "automaticRetries": spec["automaticRetries"]}
        return self.observe_chain(spec, result)

    def observe_chain(self, spec, result, *, prior=None, inherited=0, history=None):
        """Replay sealed rows from the authenticated boundary, never from the failed reservation."""
        budget = spec["budget"]
        stage = spec.get("stage", 0)
        count = inherited
        if history is None:
            history = sha(f"native-stage{stage}-original-order-v1".encode())
        for n in range(inherited + 1, budget["segments"] + 1):
            d = f"segments/{n:02d}/"
            if not self.present(d + "seal.json"):
                break
            commit = self.event(f"committed-{n:02d}")
            seal = self.read(d + "seal.json", commit["receipt"])
            end = n * budget["pairsPerSegment"]
            need(seal["schema"] == f"native-stage{stage}-durable-segment-v1" and seal["mode"] == "train"
                 and seal["runId"] == self.run and seal["segment"] == commit["segment"] == n
                 and seal["endPair"] == commit["endPair"] == end
                 and seal["previousSealSha256"] == (prior["receipt"]["sha256"] if prior else None)
                 and seal["checkpoint"]["path"] == self.prefix + "/" + d + "recovery.pt", "committed segment")
            if stage or "predecessorClosure" in spec:
                history = self.verify_sealed_pairs(spec, d, n, seal, prior, history)
            prior = {"receipt": commit["receipt"], "checkpoint": seal["checkpoint"]}
            count = n
        pairs = count * budget["pairsPerSegment"]
        result.update(sealedSegments=count, sealedPairs=pairs, requiredPairs=budget["maxG"])
        if count and (stage or "predecessorClosure" in spec):
            result.update(verifiedTrainPairs=pairs, verifiedFullEpochs=pairs // len(self.source.ids),
                          verifiedOrderSha256=history)
        if prior:
            result["lastSealSha256"] = prior["receipt"]["sha256"]
            result["lastSealedCheckpointSha256"] = prior["checkpoint"]["sha256"]
        if count < budget["segments"]:
            need(not self.present(f"events/committed-{count+1:02d}.json"), "missing committed seal")
            need(not any(self.present(f"segments/{i:02d}") for i in range(count+2, budget["segments"]+1)),
                 "segment after uncommitted predecessor")
        if not self.present("terminal.json"):
            need(not self.present("events/terminal.json"), "missing terminal")
            if self.window is None:
                return dict(result, reason="parent_evidence_unavailable", missingOrInvalid="opening_deadline")
            if count == budget["segments"] or not self.present(d + "ticket.json"):
                return dict(result, reason="terminal_missing")
            return self.pending(result, spec, d, n, prior)
        closed = self.event("terminal")
        terminal = self.read("terminal.json", closed["source"])
        need(terminal["runId"] == self.run and terminal["phase"] == "train"
             and terminal["status"] == closed["status"] and terminal["sealedSegments"] == count
             and terminal["sealedPairs"] == pairs and terminal["lastSealed"] == (prior and prior["receipt"])
             and terminal["mostRecentSealedCheckpoint"] == (prior and prior["checkpoint"])
             and terminal["stageAdvanceAllowed"] is False and terminal["worldEntryAllowed"] is False
             and type(terminal["reservedSegments"]) is int and terminal["reservedSegments"] <= budget["segments"]
             and terminal["reservedSegments"] in (count, count+1)
             and (terminal["unconfirmedSegment"] is None or type(terminal["unconfirmedSegment"]) is int)
             and terminal["unconfirmedSegment"] == (None if terminal["reservedSegments"] == count else count+1),
             "stage terminal")
        result.update(terminal=closed["source"], terminalStatus=terminal["status"])
        if self.window is None:
            return dict(result, reason="parent_evidence_unavailable", missingOrInvalid="opening_deadline",
                        reportedUnconfirmedSegment=terminal["unconfirmedSegment"])
        if terminal["status"] in ("failed_closed", "stopped"):
            return self.closed_reservation(result, spec, terminal, prior)
        need(count == budget["segments"] and pairs == budget["maxG"] == budget["maxD"]
             and terminal["reservedSegments"] == count and terminal["unconfirmedSegment"] is None,
             "incomplete final stage")
        return self.completed(result, spec, terminal, prior, d, seal)

    def reservation(self, result, spec, d, n, prior):
        start = self.event(f"start-{n:02d}")
        ticket = self.read(d + "ticket.json", start["ticket"])
        need(ticket["runId"] == self.run and ticket["phase"] == "train" and ticket["segment"] == start["segment"] == n
             and ticket["policySha256"] == self.policy["sha256"] and ticket["previous"] == prior
             and ticket["startPair"] == start["startPair"] == result["sealedPairs"]
             and ticket["endPair"] == n * spec["budget"]["pairsPerSegment"], "reserved segment")
        if not _ticket_in_window(spec, self.window, ticket):
            return None
        result.update(unconfirmedSegment=n, ticketSha256=start["ticket"]["sha256"])
        return ticket

    def restore(self, result, d, n, prior, ticket):
        restore = self.read(d + "restore-proof.json")
        previous = self.read(f"segments/{n-1:02d}/seal.json", prior["receipt"])
        need(restore["runId"] == self.run and restore["segment"] == n
             and restore["receipt"] == prior["receipt"] and restore["checkpoint"] == prior["checkpoint"]
             and restore["stateDigest"] == previous["stateDigest"]
             and restore["counts"] == {"generator": ticket["startPair"], "discriminator": ticket["startPair"]},
             "unsealed segment restore")
        result["restoredFromSealSha256"] = prior["receipt"]["sha256"]
        return restore

    def closed_reservation(self, result, spec, terminal, prior):
        """A terminal certifies its own decision, not the interrupted transaction."""
        n = terminal["unconfirmedSegment"]
        result = dict(result, reason=terminal["status"])
        if n is None:
            need(not self.present(f"segments/{result['sealedSegments']+1:02d}"), "undeclared reservation")
            return dict(result, unconfirmedSegment=None)
        d = f"segments/{n:02d}/"
        if (terminal["status"] == "failed_closed" and terminal.get("reason") == "absolute run deadline reached"
                and not self.present(d + "ownership.json")):
            # The server may close an expired run after a reboot. Retain the
            # original segment evidence without certifying job cleanup.
            need(_service_utc(terminal["atUtc"]) >= self.window[1], "premature deadline closure")
            observed = self.pending(result, spec, d, n, prior)
            if observed["reason"] == "reserved_segment_evidence_unavailable":
                return dict(observed, reportedUnconfirmedSegment=n)
            return dict(observed, reason="reserved_segment_evidence_unavailable",
                        interruptionObservation=observed["reason"], reportedUnconfirmedSegment=n,
                        missingOrInvalid="ownership")
        evidence = dict(result)
        checking = "ticket"
        try:
            ticket = self.reservation(evidence, spec, d, n, prior)
            if ticket is None:
                return dict(result, reason="reserved_segment_evidence_unavailable",
                            reportedUnconfirmedSegment=n, missingOrInvalid="ticket_deadline")
            checking = "ownership"
            owner = self.read(d + "ownership.json")
            receipt = owner["receipt"]
            proof = receipt["proof"]
            need(receipt["ownerClosed"] is True and receipt["cleanupConfirmed"] is True
                 and receipt["guardReleaseConfirmed"] is True and receipt["liveOwnerCleanupConfirmed"] is True
                 and proof["activeProcessesAfterCleanup"] == 0 and proof["assignedBeforeResume"] is True
                 and proof["killOnJobClose"] is True and proof["ownerPid"] == receipt["ownerIdentity"]["pid"],
                 "unconfirmed job cleanup")
            evidence["ownershipSha256"] = self.refs[d + "ownership.json"]["sha256"]
            checking = "restore"
            evidence["restoreEvidence"] = "not_applicable" if not prior else "missing"
            if prior and self.present(d + "restore-proof.json"):
                restore = self.restore(evidence, d, n, prior, ticket)
                need(restore["workerPid"] == proof["rootPid"], "different restoring worker")
                evidence["restoreEvidence"] = "prior_state_verified"
            # Only these failures have additional frozen successor evidence.
            # Stops may precede worker creation or occur after a successful Job.
            if terminal["status"] == "failed_closed" and self.run in (V9_RUN, V12_RUN, *STEM_FAILURES):
                checking = "failure"
                evidence["failureEvidence"] = self.frozen_failure(terminal, d, n, owner)
            return evidence
        except _EVIDENCE_ERRORS:
            return dict(result, reason="reserved_segment_evidence_unavailable",
                        reportedUnconfirmedSegment=n, missingOrInvalid=checking)

    def frozen_failure(self, terminal, d, n, owner):
        # Reuse the original successor's digest bindings. Never
        # interpret a terminal message or filenames alone as a failure cause.
        root = self.source.root
        if self.run == V9_RUN:
            refs = bound_json(root, V10_POLICY)["workerTelemetry"]
            need(refs["event"] == self.refs["events/terminal.json"], "foreign failure event")
        elif self.run in STEM_FAILURES:
            successor, field, index = STEM_FAILURES[self.run]
            refs = bound_json(root, successor)[field]["failure"]
            need(refs["terminal"] == self.refs["terminal.json"]
                 and refs["event"] == self.refs["events/terminal.json"]
                 and refs["restore"] == self.refs[d + "restore-proof.json"], "foreign numerical failure")
        else:
            scope = bound_json(root, bound_json(root, V13_POLICY)["frozenCorrection"])
            refs = bound_json(root, scope["previous"])
            need(refs["runId"] == self.run and refs["terminal"] == self.refs["terminal.json"],
                 "foreign failure terminal")
        need(refs["policy"] == self.read("opening.json", self.refs["opening.json"])["policy"]
             and refs["ticket"] == self.refs[d + "ticket.json"]
             and refs["ownership"] == self.refs[d + "ownership.json"]
             and owner["ok"] is False and owner["reason"] == terminal["reason"], "failure binding")
        pid = owner["receipt"]["proof"]["rootPid"]
        if self.run in (V9_RUN, *STEM_FAILURES):
            worker = self.read(d + "worker-failure.json", refs["worker"])
            pair = self.read(d + "pair-failure.json", refs["failure"])
            if self.run in STEM_FAILURES:
                active = self.read(d + "active-pair.json", refs["active"])
                rows = self.record_bytes(d + "pairs.jsonl", refs["unsealed"]).splitlines()
                count = terminal["sealedPairs"] + len(rows)
                need(rows and len(rows) < 24 and json.loads(rows[-1])["counts"] == active["startCounts"]
                     and active["startCounts"] == {"generator": count, "discriminator": count}
                     and active["position"] == pair["position"]
                     and pair["completedInMemory"] == {"G": count, "D": count + 1}
                     and pair["failedParameterGradients"] == refs["gradient"]
                     and pair["prePairState"] == refs["archive"]
                     and pair["firstError"] == f"actual four-term total gradient identity differs at parameter {index}",
                     "unsealed bias failure")
            need(worker["pid"] == pid and worker["segment"] == n
                 and worker["errorType"] == pair["errorType"] and worker["detail"] == pair["firstError"]
                 and pair["officialSegmentCommitted"] is False, "worker failure")
            return "worker_and_pair_failure"
        heart = self.read(d + "heartbeat.json", refs["heartbeat"])
        active = self.read(d + "active-pair.json", refs["active"])
        # V12 was stopped by its supervisor. Use its frozen observations only;
        # never resample the device or treat the partial ledger as committed.
        rows = self.record_bytes(d + "pairs.jsonl", refs["unsealed"]).splitlines()
        samples = self.record_bytes(d + "card.csv", refs["card"]).splitlines()
        event = bound_json(root, refs["event"])
        stamp = refs["timing"]["reason"]["stamp"]
        need(event["Provider"] == "Microsoft-Windows-Kernel-General" and event["Event"] == 1
             and len(samples) >= 2 and samples[-1].split(b",", 1)[0].decode("ascii") == stamp
             and owner["receipt"]["firstStop"]["reason"] == terminal["reason"]
             and heart["workerPid"] == pid and heart["segment"] == n and heart["runId"] == self.run
             and heart["completedInMemory"] == refs["lastCompleteInMemory"]
             and heart["completedInMemory"]["G"] == terminal["sealedPairs"] + len(rows)
             and rows and json.loads(rows[-1])["counts"] == active["startCounts"]
             and active["position"] == refs["unconfirmedOperation"]["position"], "owner stop")
        return "owner_stop_and_active_pair"

    def pending(self, result, spec, d, n, prior):
        ticket = self.reservation(result, spec, d, n, prior)
        if ticket is None:
            return dict(result, reason="reserved_segment_evidence_unavailable", missingOrInvalid="ticket_deadline")
        if d + "ownership.json" not in self.absent and self.present(d + "ownership.json"):
            return dict(result, reason="unsealed_job_requires_service_verification")
        result.update(reason="unsealed_job_receipt_missing", host="unknown")
        # Restore proves which sealed state was read, never how many new steps survived.
        if prior and self.present(d + "restore-proof.json"):
            self.restore(result, d, n, prior, ticket)
        activations = self.activations = self.host_sequence()
        if activations:
            need(activations == list(range(1, len(activations) + 1)), "host sequence")
            i = activations[-1]
            activation = self.read(f"activations/{i:02d}.json")
            opening = self.read("opening.json", self.refs["opening.json"])
            need(activation["activation"] == i and activation["policy"] == opening["policy"], "host policy")
            parent = self.event(f"host-{i}")["parent"]
            name = f"formal-native-stage0-gpu-{i}"
            launch = self.read(f"launches/{name}/launch-receipt.json", parent["receipt"])
            pid = ticket["ownerRunnerPid"]
            runner = "scripts/run-native-stage0-formal-training.mjs"
            need(parent["activation"] == i and parent["pid"] == pid == launch["processId"]
                 and launch["status"] == "background_process_started" and launch["launchIdentity"] == name
                 and launch["runnerArgs"] == ["--candidate", self.run, "--serve", str(i)]
                 and launch["runnerPath"] == runner
                 and any(x["path"] == runner and x["sha256"] == launch["runnerSha256"] for x in spec["programs"])
                 and launch["processStartIdentity"] == f"{pid}:{launch['processCreationDateUtc']}", "host launch")
            result["host"] = _host_observation(pid, launch["processCreationDateUtc"])
            if result["host"] in ("absent", "pid_reused"):
                result["reason"] = "host_lost_unsealed_job_no_rerun"
        return result

    def completed(self, result, spec, terminal, prior, d, seal):
        n, pairs, epoch = result["sealedSegments"], result["sealedPairs"], spec["budget"]["epochs"]
        worker = self.read(d + "result.json", seal["result"])
        final = self.read(d + "final-readback-seal.json")
        check = self.read(d + "final-readback-result.json", final["result"])
        owner = self.read(d + "final-readback-ownership.json", final["ownership"])
        ticket = self.read(d + "final-readback-ticket.json", check["ticket"])
        if not _ticket_in_window(spec, self.window, ticket, final=True):
            return dict(result, reason="parent_evidence_unavailable", missingOrInvalid="final_readback_deadline")
        proof = owner["receipt"]["proof"]
        need(owner["ok"] is True and owner["receipt"]["cleanupConfirmed"] is True
             and owner["receipt"]["guardReleaseConfirmed"] is True and proof["exitCode"] == 0
             and owner["receipt"]["ownerClosed"] is True and owner["receipt"]["liveOwnerCleanupConfirmed"] is True
             and proof["activeProcessesAfterCleanup"] == 0 and proof["assignedBeforeResume"] is True
             and proof["killOnJobClose"] is True and proof["rootPid"] != worker["workerPid"] == seal["workerPid"],
             "independent reload ownership")
        for item in (worker, final, check, ticket):
            need(item["runId"] == self.run and item["segment"] == n
                 and item["phase"] == ("train" if item is worker else "verify_final"), "reload phase")
            if item is not final:
                need(item["policySha256"] == self.policy["sha256"] and item["endPair"] == pairs, "reload policy")
            if item is not ticket:
                need(item["counts"] == {"generator": pairs, "discriminator": pairs}
                     and item["checkpoint"] == prior["checkpoint"], "reload checkpoint")
            if item is final or item is check:
                need(item["workerPid"] == proof["rootPid"] and item["optimizerUpdates"] == 0
                     and item["modelForwards"] == {"G": 8, "D": 0}, "reload operations")
        reconstructed = worker["checkpointVerification"]
        generator_digest = reconstructed["generatorStateSha256"]
        need(reconstructed["independentCpuReconstruction"] is True and reconstructed["deviceRngBytesVerified"] is True
             and reconstructed["checkpoint"] == prior["checkpoint"]
             and reconstructed["stateDigest"] == worker["stateDigest"]
             and isinstance(generator_digest, str) and len(generator_digest) == 64
             and all(c in "0123456789abcdef" for c in generator_digest), "checkpoint reconstruction")
        val = worker["validation"]
        need(ticket["previous"] == prior and ticket["startPair"] == check["startPair"] == pairs
             and check["schema"] == f"native-stage{spec.get('stage', 0)}-formal-final-readback-v1"
             and check["stateDigest"] == worker["stateDigest"] == seal["stateDigest"] == val["stateAfter"] == val["stateBefore"]
             and val["checkpoint"] == prior["checkpoint"] and val["eligibility"] == "sole_selection_candidate"
             and val["epoch"] == epoch and len(check["rows"]) == len(val["rows"]) == 8, "final reload")
        for current, saved in zip(check["rows"], val["rows"]):
            need(current["sampleId"] == saved["sampleId"] and current["originalValidationImage"] == saved["image"]
                 and current["actualPngSha256"] == saved["image"]["sha256"]
                 and current["actualRawRgbSha256"] == current["expectedRawRgbSha256"] == saved["rawRgbSha256"],
                 "reload observation")
        receipt = self.read(f"review/receipt-{epoch}.json")
        reviewed = self.event(f"review-{epoch}")
        report = self.read(f"review/epoch-{epoch}.json", receipt["report"])
        need(report["schema"] == f"native-stage{spec.get('stage', 0)}-fixed-development-review-v1"
             and report["runId"] == self.run and report["epoch"] == epoch and report["source"] == spec["sourceRelease"]
             and report["validationSplit"] == spec["validationMembership"] and report["workerResult"] == seal["result"]
             and receipt["seal"] == prior["receipt"] and receipt["checkpoint"] == report["checkpoint"] == prior["checkpoint"]
             and report["segmentSeal"] == {k: prior["receipt"][k] for k in ("path", "sha256")}
             and receipt["report"] == reviewed["review"] == terminal["reason"]["review"]
             and report["checkpointEligibleForSelection"] is terminal["reason"]["checkpointEligibleForSelection"] is True
             and report["closedSplitsRead"] == 0, "fixed review lineage")
        passed = (report["retention"]["passed"] is True and
                  report["absolute"]["decision"]["status"] == "dry_single_world_numeric_passed_visual_approval_pending")
        need(report["qualityPassed"] is reviewed["qualityPassed"] is terminal["reason"]["qualityPassed"] is passed
             and terminal["status"] == ("training_completed_fixed_review_passed" if passed else "training_completed_fixed_review_failed")
             and report["status"] == f"stage{spec.get('stage', 0)}_quality_{'passed' if passed else 'rejected'}"
             and report["stageAdvanceAllowed"] is terminal["stageAdvanceAllowed"] is False, "fixed review verdict")
        # A consistent quality pass is still not a separately registered Stage1 transfer.
        result.update(reason="transfer_contract_required" if passed else f"stage{spec.get('stage', 0)}_quality_rejected",
                      reviewStatus=report["status"], reviewSha256=receipt["report"]["sha256"],
                      finalReload="verified_records", predictionEvidence="not_read",
                      recordedGeneratorStateSha256=generator_digest,
                      # Hand off the byte identities rechecked by verify_stable.
                      # The consumer must not derive the ticket from a later result.
                      ticketSha256=self.refs[d + "final-readback-ticket.json"]["sha256"],
                      finalReloadResultSha256=final["result"]["sha256"],
                      finalReloadOwnershipSha256=final["ownership"]["sha256"],
                      finalReloadSealSha256=self.refs[d + "final-readback-seal.json"]["sha256"])
        # The train-only CLI reports the archived decision. Only a bound parent
        # handoff inspects the fixed development release and prediction bytes.
        return self.fixed_predictions(result, spec, d, report, val)

    def verify_review_subject(self, report, val, folder):
        """Bind the archived responsibility metadata. Do not load the tensor archive or audit projection."""
        from .stage4_v17_responsibility_artifact import INTERFACE_ID, _identity, _valid_sha, load_interface

        absolute, responsibility = report["absolute"], val["responsibility"]
        subject, evidence = responsibility["subject"], responsibility["evidence"]
        interface = responsibility["interface"]
        # Same registered interface as native-stage0-formal-review.mjs.
        need(interface == absolute["interface"] == {
            "path": f"data/ai-painter/system-governance/{INTERFACE_ID}.json",
            "sha256": "5bbb8527c272e8f6f44425290569abace6bb86fa81883b54ae5f95f44a84d674"
        }, "responsibility interface binding")
        raw = read_bound(self.source.root, interface)
        schema = load_interface(raw, interface["sha256"], json.loads(raw)["candidatePackSchemaVersion"])
        roles = schema["requiredResponsibilityIds"]
        contract = schema["responsibilityEvidence"]
        need(subject["sampleId"] == absolute["scopeId"] and subject["split"] == "validation"
             and evidence["roleOrder"] == roles and set(evidence["roleSha256"]) == set(roles)
             and all(_valid_sha(evidence["roleSha256"][role]) for role in roles)
             and _identity(evidence) == _identity(subject)
             and all(evidence[k] == contract[k] for k in (
                 "tensorFormat", "tensorShapePerRole", "responsibilityImplementationMode")),
             "responsibility subject and roles")
        archive = responsibility["archive"]
        need(archive == absolute["archive"] and archive["path"] == self.prefix + "/" + folder + "responsibilities.f32.zlib"
             and evidence["tensorArchive"] == {key: archive[key] for key in ("path", "sha256")}
             and _valid_sha(archive["sha256"]) and val["auditProjection"] == absolute["projection"]
             and _valid_sha(absolute["projection"]["sha256"])
             and absolute["projection"]["path"] == self.prefix + "/" + folder + "auditor-input-1024.png"
             and absolute["projectionPurpose"] == "legacy_auditor_transport_only", "review artifact references")

    def fixed_predictions(self, result, spec, d, report, val):
        """Rebind the existing final observations, without opening targets or evaluating a model."""
        part = "binding"
        index = None
        try:
            epoch = report["epoch"]
            need(len(report["rows"]) == len({row["sampleId"] for row in val["rows"]}) == 8,
                 "fixed review cardinality")
            for index, (row, saved) in enumerate(zip(report["rows"], val["rows"])):
                need(row["sampleId"] == saved["sampleId"] and saved["split"] == "validation"
                     and row["epoch"] == saved["epoch"] == epoch and row["prediction"] == saved["image"]
                     and row["floatRgbMae"] == saved["fullRgbMae"]
                     and {k: v["candidate"] for k, v in row["byObject"].items()} == saved["objectCorrelations"]
                     and saved["image"]["path"] == f"{self.prefix}/{d}validation-{index:02d}.png",
                     "fixed review observations")
            part, index = "subject", None
            need(report["absolute"]["scopeId"] == spec["review"]["subject"], "worker review subject")
            self.verify_review_subject(report, val, d)
            part = "review_components"
            need(all(val["metrics"][k] == value for k, value in report["metrics"].items()), "worker metrics")
            if self.review_terminal is None:
                return _checked_review(result, spec, report)
            terminal_ref = result["terminal"]
            if self.review_terminal not in (terminal_ref, {k: terminal_ref[k] for k in ("path", "sha256")}):
                return dict(result, reason="native_terminal_mismatch")
            part, index = "membership", None
            roles = spec["dataRoles"]
            split = bound_json(self.source.root, spec["validationMembership"])
            members = split["sampleIds"]
            release = bound_json(self.source.root, spec["sourceRelease"])
            rows = bound_json(self.source.root, release["sourceIndex"])["samples"]
            fixed = [row for row in rows if row["split"] == "validation"]
            need(split["split"] == "validation" and epoch in roles["selectionEligibleEpochs"]
                 and len(members) == len(set(members)) == roles["developmentCount"] == 8
                 and [row["sampleId"] for row in fixed] == members
                 and not set(members).intersection(self.source.ids), "fixed development members")
            part = "subject"
            subject = val["responsibility"]["subject"]
            scope = spec["review"]["subject"]
            need(scope in members and report["absolute"]["scopeId"] == subject["sampleId"] == scope
                 and subject["split"] == "validation", "absolute subject")
            # Do not follow a filename from a report. Validate the entire mapping
            # against the registered order and the independently reloaded rows first.
            part = "binding"
            for index, source in enumerate(fixed):
                record, saved = report["rows"][index], val["rows"][index]
                sid = members[index]
                need(saved["sampleId"] == sid
                     and record["sourceImage"] == saved["sourceImage"] == source["image"]
                     and record["conditionPack"] == saved["conditionPack"] == source["conditionPack"]
                     and record["maskPixels"] == saved["maskPixels"],
                     "fixed development row")
                if sid == scope:
                    need(record["absoluteScope"] == "frozen_preselected_dry_subject"
                         and subject["referenceRgb"] == source["image"] and subject["conditionPack"] == source["conditionPack"]
                         and report["absolute"]["alignment"]["conditionPackFileSha256"] ==
                         subject["conditionPackSha256"] == source["conditionPack"]["sha256"], "absolute operands")
                else:
                    need(record["absoluteScope"] == "fixed_eight_metrics_only", "unexpected absolute observation")
            result = _checked_review(result, spec, report)
            if "reviewFeedback" not in result:
                return result
            part, index = "prediction", None
            from PIL import Image
            for index, record in enumerate(report["rows"]):
                name = f"{d}validation-{index:02d}.png"
                self.prediction_indices[name] = index
                raw = self.record_bytes(name, record["prediction"])
                need([int.from_bytes(raw[k:k+4], "big") for k in (16, 20)] == spec["geometry"], "PNG dimensions")
                with Image.open(BytesIO(raw), formats=["PNG"]) as image:
                    need(image.mode == "RGB" and image.size == tuple(spec["geometry"])
                         and image.n_frames == 1, "development PNG")
                    image.load()
            return dict(result, predictionEvidence="verified", verifiedPredictions=len(members))
        except _EVIDENCE_ERRORS + (ImportError, AttributeError) as exc:
            if part == "review_components":
                return dict(result, reason="fixed_review_evidence_unavailable", missingOrInvalid=part)
            failure = "missing" if isinstance(exc, FileNotFoundError) else "invalid"
            if isinstance(exc, (PermissionError, ImportError)):
                failure = "unavailable"
            return dict(result, reason="fixed_review_evidence_unavailable", predictionEvidence=failure,
                        missingOrInvalid=part, predictionIndex=index)


class NativeStageTrainSource:
    """Decode the released train split at one registered size. No model or training authority."""
    def __init__(self, root, *, stage, stage0_run):
        need(type(stage) is int and stage in (1, 2), "expected native data stage 1 or 2")
        need(stage == 1 or stage0_run is not None, "native full size requires a registered stage0 source")
        self.geometry = NativeStageGeometry(stage)
        self.root=Path(root).resolve()
        # Work item 237 is pinned separately. Identical training inputs do not
        # make one run's policy or its checkpoint interchangeable with another.
        need(stage0_run is None or (type(stage0_run) is str and stage0_run in SOURCE_POLICIES),
             "unregistered stage0 source")
        self.stage0_run = stage0_run
        policy = None if stage0_run is None else bound_json(self.root, SOURCE_POLICIES[stage0_run])
        if policy is not None:
            need(policy["runId"] == stage0_run and policy["stage"] == 0
                 and policy["model"] == _stage0_model(stage0_run)
                 and policy["geometry"] == [256, 192], "stage0 policy identity")
        self.source_release = deepcopy(MANIFEST if policy is None else policy["sourceRelease"])
        operands = BASELINE if policy is None else policy["sourceOperands"]
        self.manifest=bound_json(self.root,self.source_release)
        m=self.manifest
        if policy is not None:
            need(policy["trainMembership"] == m["splits"]["train"], "stage0 membership binding")
        train = bound_json(self.root,m["splits"]["train"])
        need(train["split"] == "train", "membership split")
        self.ids=tuple(train["sampleIds"])
        rows=bound_json(self.root,m["sourceIndex"])["samples"]
        self._rows=tuple(r for r in rows if r["split"]=="train")
        need(len(self.ids)==len(set(self.ids))==48 and self.ids==tuple(r["sampleId"] for r in self._rows),"released training membership/order")
        baseline=bound_json(self.root,operands)
        inherited = policy["trainingNumerics"] if stage0_run in (V23_RUN, V24_RUN) else None
        ordered_policy = policy
        decoder_policy = policy
        if stage0_run == V30_RUN:
            observed = policy["workerEntry"]
            need(observed["taskId"] == V30_RUN and observed["failure"]["policy"]["sha256"] == V29_POLICY["sha256"]
                 and all(policy[key] == value for key, value in bound_json(self.root, V29_POLICY).items()
                         if key not in ("schemaVersion", "runId", "service", "programs", "comparisonScope")),
                 "startup memory observation lineage")
        if stage0_run in (V29_RUN, V30_RUN):
            decoder_policy = bound_json(self.root, V28_POLICY)
            change = policy["pairedConvolution"]
            need(change["taskId"] == V29_RUN and change["failure"]["policy"]["sha256"] == V28_POLICY["sha256"]
                 and policy["trainingNumerics"] == dict(decoder_policy["trainingNumerics"],
                     profile="stage0_paired_terrain_conv_fp64_v1", pairedTerrainConvs=15)
                 and all(policy[key] == decoder_policy[key] for key in ("pairedNormalization", "clockObservation",
                         "decoderFilterCorrection", "telemetry", "workerTelemetry", "review", "budget")),
                 "paired convolution lineage")
        if stage0_run in PAIRED_RUNS:
            norm_policy = decoder_policy
            decoder_policy = bound_json(self.root, V27_POLICY)
            change = norm_policy["pairedNormalization"]
            need(change["taskId"] == V28_RUN and change["failure"]["policy"]["sha256"] == V27_POLICY["sha256"]
                 and norm_policy["trainingNumerics"] == dict(decoder_policy["trainingNumerics"],
                     profile="stage0_paired_silu_norm_fp64_v1", pairedTerrainNorms=16)
                 and all(norm_policy[key] == decoder_policy[key] for key in ("clockObservation", "decoderFilterCorrection",
                         "telemetry", "workerTelemetry", "review", "budget")), "paired normalization lineage")
        if stage0_run in (V27_RUN, *PAIRED_RUNS):
            previous = bound_json(self.root, V26_POLICY)
            clock = decoder_policy["clockObservation"]
            need(clock["taskId"] == V27_RUN and clock["failure"]["policy"]["sha256"] == V26_POLICY["sha256"]
                 and all(decoder_policy[key] == previous[key] for key in ("trainingNumerics", "decoderFilterCorrection",
                         "telemetry", "workerTelemetry", "review", "budget")), "clock observation lineage")
        if stage0_run in DECODER_WEIGHT_RUNS:
            ordered_policy = bound_json(self.root, V25_POLICY)
            change = decoder_policy["decoderFilterCorrection"]
            need(change["taskId"] == V26_RUN and change["failure"]["policy"]["sha256"] == V25_POLICY["sha256"]
                 and decoder_policy["trainingNumerics"] == dict(ordered_policy["trainingNumerics"],
                     profile="stage0_decoder_first_filter_fp64_v1", decoderFilter=86)
                 and policy["orderedAdjoints"] == ordered_policy["orderedAdjoints"], "decoder filter lineage")
        if stage0_run in (V25_RUN, *DECODER_WEIGHT_RUNS):
            prior = bound_json(self.root, V24_POLICY)
            inherited = prior["trainingNumerics"]
            change = policy["orderedAdjoints"]
            need(change["taskId"] == V25_RUN and change["failure"]["policy"]["sha256"] == V24_POLICY["sha256"]
                 and ordered_policy["trainingNumerics"] == dict(prior["trainingNumerics"],
                     profile="stage0_ordered_bilinear_decoder_silu_fp64_v1", decoderWeights=[86, 88, 90],
                     orderedBilinear=3, silu=27, cudnnDeterministic=True)
                 and policy["hostAdmission"] == prior["hostAdmission"]
                 and policy["entryObservation"] == prior["entryObservation"], "ordered adjoint lineage")
        if stage0_run in (V24_RUN, V25_RUN, *DECODER_WEIGHT_RUNS):
            admission = policy["hostAdmission"]
            need(admission["taskId"] == V24_RUN
                 and admission["failure"]["policy"]["sha256"] == V23_POLICY["sha256"]
                 and inherited == bound_json(self.root, V23_POLICY)["trainingNumerics"],
                 "native host admission lineage")
        if stage0_run in (V23_RUN, V24_RUN, V25_RUN, *DECODER_WEIGHT_RUNS):
            observation = policy["entryObservation"]
            need(observation["taskId"] == V23_RUN
                 and observation["failure"]["policy"]["sha256"] == V22_POLICY["sha256"]
                 and inherited == bound_json(self.root, V22_POLICY)["trainingNumerics"],
                 "native entry observation lineage")
        if stage0_run in TERRAIN_WEIGHT_RUNS:
            correction = policy["terrainWeightCorrection"]
            need(correction["taskId"] == V22_RUN
                 and correction["failure"]["policy"]["sha256"] == V21_POLICY["sha256"]
                 and policy["trainingNumerics"]["terrainWeights"] == list(range(8, 40, 4)),
                 "native terrain weight lineage")
        if stage0_run in (V21_RUN, *TERRAIN_WEIGHT_RUNS):
            correction = policy["terrainBiasCorrection"]
            need(correction["taskId"] == V21_RUN
                 and correction["failure"]["policy"]["sha256"] == V20_POLICY["sha256"]
                 and policy["trainingNumerics"]["terrainConvBiases"] == 15,
                 "native terrain bias lineage")
        if stage0_run in (V20_RUN, V21_RUN, *TERRAIN_WEIGHT_RUNS):
            correction = policy["terrainInputCorrection"]
            need(correction["taskId"] == V20_RUN
                 and correction["failure"]["policy"]["sha256"] == V19_POLICY["sha256"]
                 and policy["trainingNumerics"]["terrainConvInputs"] == 15
                 and policy["trainingNumerics"]["terrainNormInputs"] == 16,
                 "native terrain input lineage")
        if stage0_run in (V19_RUN, V20_RUN, V21_RUN, *TERRAIN_WEIGHT_RUNS):
            correction = policy["normCorrection"]
            need(correction["taskId"] == V19_RUN
                 and correction["failure"]["policy"]["sha256"] == V18_POLICY["sha256"]
                 and policy["trainingNumerics"]["normInput"] == "core.core.terrain.base_stem.layers.1",
                 "native stem norm lineage")
        if stage0_run in (V18_RUN, V19_RUN, V20_RUN, V21_RUN, *TERRAIN_WEIGHT_RUNS):
            correction = policy["biasCorrection"]
            need(correction["taskId"] == V18_RUN
                 and correction["failure"]["policy"]["sha256"] == V17_POLICY["sha256"]
                 and policy["trainingNumerics"]["parameters"] == [1, 40, 90],
                 "native stem bias lineage")
        if stage0_run in (*STEM_FAILURES, *TERRAIN_WEIGHT_RUNS):
            need(policy["changeCandidate"]["priorPolicy"]["sha256"] == V16_POLICY["sha256"]
                 and policy["changeCandidate"]["taskId"] == V17_RUN
                 and baseline["state"] == policy["initialState"]
                 and baseline["parentCheckpoint"] is None
                 and policy["privateCheckpointsInherited"] is False,
                 "terrain contrast requires independent native origin")
        need(baseline["manifest"]==self.source_release and baseline["trainMembership"]==m["splits"]["train"]
             and tuple(baseline["historicalTrainOrder"])==self.ids,"authenticated shared lineage")
        self._originals={r["id"]:r for r in baseline["inputs"]}
        self.order=tuple(m["identityPayload"]["channelOrder"]); self.continuous=frozenset(m["identityPayload"]["continuousChannelIds"])
        need(len(set(self.order))==23 and len(self.continuous)==8 and self.continuous < set(self.order),"channel policy")
        need(len(baseline["inputs"]) == len(self.ids) and set(self._originals)==set(self.ids),"frozen source identities")

    def parent_evidence(self, *, review_terminal=None):
        """Fresh, non-authorizing read. A failure cannot invalidate a data-only inspection."""
        if self.stage0_run is None:
            return {"reason": "no_formal_source"}
        try:
            proof = _NativeParent(self, review_terminal)
            observation = proof.observation()
            proof.verify_stable(observation)
            if self.geometry.stage == 2:
                observation["stage0Reason"] = observation["reason"]
                observation["reason"] = "stage1_parent_required"
            return observation
        except _EVIDENCE_ERRORS:
            return {"reason": "parent_evidence_unavailable"}

    def __len__(self):
        return len(self.ids)

    def _correction_task(self, row, record):
        # Each replacement was reviewed against its own parent release. Only RGB
        # changes here. Check the original task and geometry before reading pixels.
        intake = bound_json(self.root, row["sourceCorrection"])
        review = bound_json(self.root, row["sourceReview"])
        sid, parent_id = row["sampleId"], row["parentSampleId"]
        need(sid in self._originals and self._originals[sid]["image"] == row["image"]
             and record["recordId"] == review["recordId"] == sid
             and record["sourceCorrection"]["intakeEvidence"] == row["sourceCorrection"]
             and record["sourceCorrection"]["parentSampleId"] == intake["parentSampleId"] == parent_id
             and review["inputImageSha256"] == row["image"]["sha256"] == intake["image"]["sha256"]
             and row["image"]["path"] == record["relativeDirectory"] + "/" + record["originalImage"]["path"]
             and review["status"] == "review_passed" and review["passed"] is True
             and review["aiAssistedColdStartEligible"] is True, "source correction")
        parent = bound_json(self.root, intake["parentDataset"])
        index = bound_json(self.root, parent["sourceIndex"])
        matches = [p for p in index["samples"] if p["sampleId"] == parent_id]
        need(len(matches) == 1 and intake["split"] == row["split"] == matches[0]["split"] == "train",
             "correction parent membership")
        prior = matches[0]
        need(prior["image"] == intake["parentRgb"] and prior["sourceRecord"] == intake["parentSourceRecord"]
             and prior["contribution"] == row["parentContributionForLineageOnly"]
             and intake["conditionPack"] == row["conditionPack"] and intake["capacitySlotId"] == row["capacitySlotId"]
             and all(prior[key] == row[key] for key in ("capacitySlotId", "conditionPack", "grouping", "ordinal",
                                                        "monsoonSeason", "regionSource", "sourceSplit")),
             "correction parent geometry")
        contribution = bound_json(self.root, prior["contribution"])
        need(contribution["taskPackagePath"] == intake["task"]["path"]
             and contribution["taskPackageSha256"] == intake["task"]["sha256"], "correction parent task")
        return intake["task"]

    def _identity(self,row,pack):
        sid=row["sampleId"]
        record=bound_json(self.root,row["sourceRecord"])
        need(row["image"]["sha256"]==record["originalImage"]["sha256"],"original source RGB")
        if "sourceCorrection" in row:
            taskref=self._correction_task(row,record)
        else:
            c=bound_json(self.root,row["contribution"])
            need(c["imageSha256"]==row["image"]["sha256"] and c["conditionPackFileSha256"]==row["conditionPack"]["sha256"]
                 and c["conditionPackPath"]==row["conditionPack"]["path"] and c["conditionWorldId"]==pack["worldId"],"source contribution")
            taskref={"path":c["taskPackagePath"],"sha256":c["taskPackageSha256"]}
        task=bound_json(self.root,taskref); sources=task["sourceBindings"]
        need(taskref["path"]==pack["sourceBindings"]["taskPackagePath"] and task["taskId"]==pack["taskId"] and
             task["taskSha256"]==pack["taskSha256"] and task["worldId"]==row["grouping"]["worldId"]==pack["worldId"] and task["tick"]==pack["tick"],"world/task mismatch")
        facts=bound_json(self.root,{"path":sources["naturalizedWorldFactsPath"],"sha256":sources["naturalizedWorldFactsSha256"]})
        need(facts["v7SlotBinding"]["slotId"]==row["capacitySlotId"],"original facts slot")
        table=pack["objectInstanceTable"]; objects=task["spatialLayers"]["objectFootprints"]
        need(bool(table) and len(table)==len(objects) and all(all(r[k]==o[k] for k in ("objectId","kind","footprint","blocksMovement"))
             for r,o in zip(table,objects)),"original object table")
        ecological=pack["categoricalConditions"]["ecologyPlan"]; material=pack["categoricalConditions"]["materialPlan"]
        snapshot=bound_json(self.root,{"path":sources["seasonSnapshotPath"],"sha256":sources["seasonSnapshotSha256"]})
        region=bound_json(self.root,row["regionSource"])
        need(row["regionSource"]["path"]==sources["realEarthRegionSourcePackagePath"] and region["packageSha256"]==sources["realEarthRegionSourcePackageSha256"]
             and ecological==task["directorPlan"]["singleMapEcologyPlan"] and material==task["directorPlan"]["singleMapMaterialPlan"]
             and snapshot["environment"]["season"]==ecological["season"]==material["season"],"source season/ecology")
        return taskref,ecological

    def read_arrays(self,index):
        import numpy as np
        from PIL import Image
        need(type(index) is int and 0<=index<len(self.ids),"training index")
        row=self._rows[index];sid=self.ids[index]
        orig=self._originals[sid]
        need(row["sampleId"]==sid and row["split"]=="train" and row["image"]==orig["image"] and row["conditionPack"]==orig["pack"],"training source pair")
        pack=bound_json(self.root,row["conditionPack"]);task,eco=self._identity(row,pack)
        need(tuple(ch["id"] for ch in pack["channels"])==self.order,"channel order")
        rgb=plane(read_bound(self.root,row["image"]),"RGB",Image.Resampling.LANCZOS,geometry=self.geometry)
        channels=[]
        for ch in pack["channels"]:
            need(ch["shape"]==[1,768,1024] and ch["dtype"]=="uint8","channel declaration")
            resampling = Image.Resampling.BILINEAR if ch["id"] in self.continuous else Image.Resampling.NEAREST
            channels.append(plane(read_bound(self.root,ch),"L",resampling,geometry=self.geometry))
        table=deepcopy(pack["objectInstanceTable"]);views=object_geometry(channels,table,self.order,geometry=self.geometry)
        season=np.eye(len(SEASONS),dtype=np.float32)[SEASONS.index(eco["season"])]
        ecology=np.eye(len(ECOLOGIES),dtype=np.float32)[ECOLOGIES.index(eco["landscapeType"])]
        stage0table=sha(json.dumps(table,sort_keys=True).encode())
        need(orig["input"]["instanceTableSha256"]==stage0table and orig["input"]["appearance_regime"]==sha(season.tobytes())
             and orig["input"]["ecology_regime"]==sha(ecology.tobytes()),"cross-resolution metadata differs")
        target=np.ascontiguousarray(rgb.transpose(2,0,1),dtype=np.float32);target/=255
        cond=np.array(channels,dtype=np.float32);cond/=255
        return {"sampleId":sid,"split":"train","image":target,"conditions":cond,"appearance_regime":season,"ecology_regime":ecology,
                "worldId":pack["worldId"],"objectInstanceTable":table,"native_stage_geometry":self.geometry,"sourceImage":dict(row["image"]),
                "conditionPack":dict(row["conditionPack"]),"taskPackage":task,"geometryChecks":views,"corrected":"sourceCorrection" in row,
                "channelBindings":[{"id":ch["id"],"path":ch["path"],"sha256":ch["sha256"]} for ch in pack["channels"]]}

    def __getitem__(self,index):
        import torch
        from .native_rgb_structured_object_cpu_v17 import validate_bound_object_views
        sample=self.read_arrays(index)
        for k in ("image","conditions","appearance_regime","ecology_regime"):
            sample[k]=torch.from_numpy(sample[k])
        views=validate_bound_object_views(sample["conditions"],sample["objectInstanceTable"],self.order,geometry=self.geometry)
        need(len(views)==len(sample["geometryChecks"]),"native consumer object views")
        return sample

    def authenticated_training_sample(self,index):
        """Use on the training side when a native loss requires original private binding tokens.

        Original provenance validation may launch its registered Node canonicalizer. The
        isolated data-proof job only calls read_arrays and never enters this method.
        """
        import sys
        scripts=str(self.root/"ml/ai-painter/scripts")
        if scripts not in sys.path:
            sys.path.insert(0,scripts)
        from check_stage4_mvp_structured_object_v18_cpu_acceptance import BoundReader
        from ai_painter.complete_world.object_appearance_regime_input_cpu import derive_regime_record
        from painter_stage4_decode1_entry_weight_training_profile_v1 import bind_sample_ecology, validate_sample_ecology
        sample=self[index]
        reader=BoundReader(self.root)
        identity={"sampleId":sample["sampleId"],"split":"train","worldId":sample["worldId"],
                  "conditionPack":sample["conditionPack"],"taskPackage":sample["taskPackage"]}
        regime,_,_=derive_regime_record(reader,identity)
        bound=bind_sample_ecology(reader,sample,identity,regime)
        season,ecology=validate_sample_ecology(bound)
        need(season.equal(sample["appearance_regime"]) and ecology.equal(sample["ecology_regime"]),"native training regime changed")
        return bound

    def describe(self,sample):
        need(sample["native_stage_geometry"] == self.geometry
             and sample["image"].shape == (3, *self.geometry.spatial_shape)
             and sample["conditions"].shape == (len(self.order), *self.geometry.spatial_shape),
             "sample canvas mismatch")
        table=sample["objectInstanceTable"]
        def h(x):return sha(x.tobytes())
        return {"kind":"sample","sampleId":sample["sampleId"],"worldId":sample["worldId"],"split":"train","geometry":list(self.geometry.identity()),
                "imageShape":list(sample["image"].shape),"conditionsShape":list(sample["conditions"].shape),"dtype":"float32",
                "imageSha256":h(sample["image"]),"conditionsSha256":h(sample["conditions"]),"channels":[{"id":k,"sha256":h(v),"source":b}
                    for k,v,b in zip(self.order,sample["conditions"],sample["channelBindings"])],"instanceTableSha256":sha(canonical_bytes(table)),
                "stage0InstanceTableSha256":sha(json.dumps(table,sort_keys=True).encode()),"objectCount":len(table),"geometryChecks":sample["geometryChecks"],
                "geometryChecksSha256":sha(canonical_bytes(sample["geometryChecks"])),"appearanceSha256":h(sample["appearance_regime"]),
                "ecologySha256":h(sample["ecology_regime"]),"corrected":sample["corrected"],"sourceImage":sample["sourceImage"],
                "conditionPack":sample["conditionPack"],"taskPackage":sample["taskPackage"]}


class NativeStage1TrainSource(NativeStageTrainSource):
    """Keep the original 512 reader fixed to its original canvas."""
    def __init__(self, root, *, stage0_run=None):
        super().__init__(root, stage=1, stage0_run=stage0_run)
