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
    parser = ArgumentParser(description="Build a strict safe natural-home candidate pack from V50 audit rows.")
    parser.add_argument("--v50-report", type=Path, required=True)
    parser.add_argument("--output-root", type=Path, required=True)
    parser.add_argument("--schema-version", default="natural-home-v51-safe-candidate-pack-v1")
    parser.add_argument("--stage-id", default="natural-home-v51-safe-candidate-pack")
    parser.add_argument("--min-safe-rows", type=int, default=30)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    with candidate_pack_output(args.output_root, force=args.force, marker="safe-candidate-pack.json",
                               reason="build-natural-home-safe-candidate-pack") as output_root:
        report = read_json(args.v50_report)
        rows = [row for row in report.get("rows", []) if isinstance(row, dict)]
        safe_rows = [row for row in rows if row.get("strictPass") is True and not row.get("failures")]
        safe_rows.sort(key=lambda row: (-float(row.get("score", 0)), str(row.get("sampleId", ""))))

        packed_rows = [copy_safe_row(row, output_root) for row in safe_rows]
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
            "reviewScope": "strict_safe_training_candidate_pack_only",
            "stageId": args.stage_id,
            "sourceV50Report": str(args.v50_report.resolve()),
            "sourceStageId": report.get("stageId"),
            "summary": {
                "safeRowCount": len(packed_rows),
                "requiredSafeRows": args.min_safe_rows,
                "averageScore": round_float(average([float(row.get("score", 0)) for row in packed_rows])),
                "bestScore": round_float(max([float(row.get("score", 0)) for row in packed_rows], default=0)),
                "worstScore": round_float(min([float(row.get("score", 0)) for row in packed_rows], default=0)),
                "uniqueSourceCount": len({row.get("sourceId") for row in packed_rows}),
                "uniqueVariantCount": len({row.get("variant") for row in packed_rows}),
            },
            "contactSheet": str(contact_sheet.resolve()),
            "rows": packed_rows,
            "note": "Strict safe candidate pack only. Rows with water artifacts, warnings or any failure are excluded. This is still not VisualJudge approval and cannot enter /world.",
        }
        write_json(output_root / "latest.json", manifest)
        write_json(output_root / "safe-candidate-pack.json", manifest)
    print(json.dumps(manifest, ensure_ascii=False, indent=2))
    return 0


def copy_safe_row(row: dict[str, Any], output_root: Path) -> dict[str, Any]:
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
        "sourceId": row.get("sourceId"),
        "variant": row.get("variant"),
        "status": "strict_safe_candidate",
        "score": row.get("score"),
        "displayAllowed": False,
        "canPromoteToWorld": False,
        "generated": str(generated.resolve()),
        "target": str(target.resolve()),
        "contactSheet": str(contact_sheet.resolve()),
        "sha256": hashlib.sha256(generated.read_bytes()).hexdigest(),
        "activeChannels": row.get("activeChannels", []),
        "activeAreas": row.get("activeAreas", {}),
    }
    write_json(output_dir / "latest.json", packed)
    return packed


def build_contact_sheet(rows: list[dict[str, Any]], output_path: Path) -> Path:
    return render_candidate_sheet(rows, output_path, label="safe")


if __name__ == "__main__":
    raise SystemExit(main())
