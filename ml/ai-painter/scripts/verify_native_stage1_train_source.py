"""Read the fixed released train split only. The outer diagnostic job owns resource limits."""
import json
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[3]


def main():
    args = sys.argv[1:]
    if args != ["--verify-train48"] and not (args[:2] == ["--verify-train48", "--stage0-run"]
                                            and (len(args) == 3 or args[3:] == ["--stage", "2"])):
        raise ValueError("expected --verify-train48 [--stage0-run RUN_ID [--stage 2]]")
    sys.path.insert(0,str(ROOT/"ml/ai-painter/src"))
    from ai_painter.complete_world.native_stage1_train_source import NativeStageTrainSource
    stage0_run = args[2] if len(args) >= 3 else None
    source = NativeStageTrainSource(ROOT, stage=2 if len(args) == 5 else 1, stage0_run=stage0_run)
    def write(row):print(json.dumps(row,separators=(",",":"),allow_nan=False),flush=True)
    write({"kind":"source",**({"stage0RunId":stage0_run,"parentEvidence":source.parent_evidence()} if stage0_run else {}),
           "sourceRelease":source.source_release,"trainMembership":source.manifest["splits"]["train"],"trainCount":len(source),
           "geometry":list(source.geometry.identity()),"stageTrainingAuthorized":False})
    objects=0
    for index in range(len(source)):
        row=source.describe(source.read_arrays(index));objects+=row["objectCount"];write(row)
    write({"kind":"complete","trainCount":len(source),"objectCount":objects,"torchImported":"torch" in sys.modules,
           "modelForwards":0,"optimizerUpdates":0,"stageTrainingAuthorized":False})


if __name__=="__main__":
    main()
