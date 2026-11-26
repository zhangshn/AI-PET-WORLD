from __future__ import annotations

from argparse import ArgumentParser
import hashlib
import json
from pathlib import Path
import shutil
from typing import Any

from natural_home_candidate_pack import (
    average, build_pair_sheet, candidate_pack_output, finalize_candidate_paths,
    read_json, render_candidate_sheet, round_float, safe_name, write_json,
)


def main() -> int:
    parser = ArgumentParser(description="Build a V76 consensus natural-home candidate pack from passed hidden candidates.")
    parser.add_argument("--quality-report", type=Path, action="append", required=True)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--schema-version", default="natural-home-v76-consensus-candidate-pack-v1")
    parser.add_argument("--stage-id", default="natural-home-v76-consensus-candidate-pack")
    parser.add_argument("--accepted-status", default="passed_for_next_training")
    parser.add_argument("--min-score", type=float, default=86.0)
    parser.add_argument("--min-report-count", type=int, default=2)
    parser.add_argument("--min-safe-rows", type=int, default=16)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    with candidate_pack_output(args.output_root, force=args.force, marker="consensus-candidate-pack.json",
                               reason="build-natural-home-consensus-candidate-pack") as output_root:
        grouped: dict[str, list[dict[str, Any]]] = {}
        rejected_sample_ids: set[str] = set()
        seen_reports = set()
        for report_path in args.quality_report:
            report = read_json(report_path)
            source = report.get("sourceManifest")
            # The selector publishes both latest.json and selection-report.json
            # for one source. Historical reports can lack the manifest field.
            if source:
                identity = ("manifest", Path(source).resolve())
            else:
                content = json.dumps(report, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
                identity = ("content", hashlib.sha256(content.encode("ascii")).digest())
            if identity in seen_reports:
                raise ValueError(f"duplicate quality report source: {report_path}")
            seen_reports.add(identity)
            report_samples = set()
            for row in [row for row in report.get("rows", []) if isinstance(row, dict)]:
                sample_id = str(row.get("sampleId", ""))
                if not sample_id:
                    continue
                if sample_id in report_samples:
                    raise ValueError(f"duplicate sample {sample_id!r} in quality report: {report_path}")
                report_samples.add(sample_id)
                row = {**row, "sourceQualityReport": str(report_path.resolve()), "sourceStageId": report.get("sourceStageId")}
                if row.get("status") == args.accepted_status and float(row.get("score", 0.0)) >= args.min_score:
                    grouped.setdefault(sample_id, []).append(row)
                else:
                    rejected_sample_ids.add(sample_id)

        consensus_rows = [
            choose_best_row(sample_id, rows)
            for sample_id, rows in grouped.items()
            if len(rows) >= args.min_report_count and sample_id not in rejected_sample_ids
        ]
        consensus_rows.sort(key=lambda row: (-float(row.get("score", 0.0)), str(row.get("sampleId", ""))))

        packed_rows = [copy_consensus_row(row, output_root) for row in consensus_rows]
        contact_sheet = build_contact_sheet(packed_rows, output_root / "contact-sheet.png")
        if args.force:
            finalize_candidate_paths(packed_rows, output_root, args.output_root, write_json)
            contact_sheet = args.output_root / contact_sheet.name
        status = "passed_for_next_stage" if len(packed_rows) >= args.min_safe_rows else "blocked_keep_for_history"
        manifest = {
            "schemaVersion": args.schema_version,
            "status": status,
            "displayAllowed": False,
            "canPromoteToWorld": False,
            "reviewScope": "consensus_hidden_training_candidate_pack_only",
            "stageId": args.stage_id,
            "sourceQualityReports": [str(path.resolve()) for path in args.quality_report],
            "summary": {
                "safeRowCount": len(packed_rows),
                "requiredSafeRows": args.min_safe_rows,
                "minReportCount": args.min_report_count,
                "minScore": args.min_score,
                "averageScore": round_float(average([float(row.get("score", 0)) for row in packed_rows])),
                "bestScore": round_float(max([float(row.get("score", 0)) for row in packed_rows], default=0)),
                "worstScore": round_float(min([float(row.get("score", 0)) for row in packed_rows], default=0)),
            },
            "contactSheet": str(contact_sheet.resolve()),
            "rows": packed_rows,
            "note": "V76 consensus candidate pack only. A sample must pass the configured hidden quality reports and score gates before it can become a distillation target. This is not VisualJudge approval and cannot enter /world.",
        }
        write_json(output_root / "latest.json", manifest)
        write_json(output_root / "consensus-candidate-pack.json", manifest)
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return 0


def choose_best_row(sample_id: str, rows: list[dict[str, Any]]) -> dict[str, Any]:
    best = max(rows, key=lambda row: (float(row.get("score", 0.0)), str(row.get("sourceStageId", ""))))
    return {
        **best,
        "sampleId": sample_id,
        "consensusReportCount": len(rows),
        "consensusScores": [float(row.get("score", 0.0)) for row in rows],
    }


def copy_consensus_row(row: dict[str, Any], output_root: Path) -> dict[str, Any]:
    sample_id = str(row["sampleId"])
    output_dir = output_root / "safe" / safe_name(sample_id)
    output_dir.mkdir(parents=True, exist_ok=True)

    generated_source = Path(str(row["generated"]))
    target_source = Path(str(row["target"]))
    generated = output_dir / "generated.png"
    target = output_dir / "target.png"
    shutil.copy2(generated_source, generated)
    shutil.copy2(target_source, target)
    contact_sheet = output_dir / "contact-sheet.png"
    build_pair_sheet(target, generated, sample_id, contact_sheet)

    packed = {
        "sampleId": sample_id,
        "status": "strict_safe_candidate",
        "score": row.get("score"),
        "consensusReportCount": row.get("consensusReportCount"),
        "consensusScores": row.get("consensusScores"),
        "displayAllowed": False,
        "canPromoteToWorld": False,
        "generated": str(generated.resolve()),
        "target": str(target.resolve()),
        "blueprint": row.get("blueprint"),
        "contactSheet": str(contact_sheet.resolve()),
        "sha256": hashlib.sha256(generated.read_bytes()).hexdigest(),
        "activeChannels": row.get("metrics", {}).get("condition", {}).get("activeChannels", []),
        "activeAreas": row.get("metrics", {}).get("condition", {}).get("activeAreas", {}),
        "sourceQualityReport": row.get("sourceQualityReport"),
        "sourceStageId": row.get("sourceStageId"),
    }
    write_json(output_dir / "latest.json", packed)
    return packed


def build_contact_sheet(rows: list[dict[str, Any]], output_path: Path) -> Path:
    return render_candidate_sheet(rows, output_path, label="consensus")


if __name__ == "__main__":
    raise SystemExit(main())
