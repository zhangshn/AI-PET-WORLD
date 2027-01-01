"""Sealed CPU data preparation. No updates. Model reads and neutral migration permitted."""
import json, sys, hashlib, os, time
from pathlib import Path
ROOT=Path.cwd()
assert sys.flags.isolated and sys.flags.dont_write_bytecode and os.environ['CUDA_VISIBLE_DEVICES']==''
sys.path[:0]=[str(ROOT/'ml/ai-painter'/d) for d in ('scripts','src','.venv/Lib/site-packages')]
from native_stage0_formal_worker import constrain_stage0_job
meter=constrain_stage0_job()
import psutil
psutil.Process().nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
import torch
torch.set_num_threads(1)
torch.set_num_interop_threads(1)
def digest(f):
    return hashlib.sha256(Path(f).read_bytes()).hexdigest()
def main():
    ticket, pin=sys.argv[1:]
    assert digest(ticket)==pin
    t=json.loads(Path(ticket).read_bytes())['body']
    assert t['entry']['sha256']==digest(__file__) and not t['gpu'] and not t['D'] and not t['G']
    direct=Path(t['dir'])
    assert Path(ticket)==direct/'ticket.json'
    for f in t['files']:
        assert digest(f['path'])==f['sha256']
    cfg=json.loads(Path("data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v32.json").read_bytes())
    assert t['run']==cfg['runId'] and direct.parent==Path(cfg['root'])/'preparation'
    assert digest(t['order']['path'])==t['order']['sha256']
    action=t['args'][0]
    if action=='inventory':
        from ai_painter.complete_world.native_stage0_inventory_v32 import collect as run
    elif action=='contact':
        from ai_painter.complete_world.native_stage0_atlas_v32 import contact as run
    elif action=='board':
        from ai_painter.complete_world.native_stage0_annotations_board_v32 import board as run
    elif action=='ground':
        from ai_painter.complete_world.native_stage0_annotations_ground_v32 import board as run
    elif action=='inspection':
        from ai_painter.complete_world.native_stage0_labels_v32 import audit as run
    elif action=='alternates':
        from ai_painter.complete_world.native_stage0_annotations_alternates_v32 import alternatives as run
    elif action=='phase':
        from ai_painter.complete_world.native_stage0_phase_audit_v32 import audit as run
    elif action=='skip-control':
        from ai_painter.complete_world.native_stage0_phase_compare_v32 import compare as run
    elif action=='supplement':
        from ai_painter.complete_world.native_stage0_atlas_v32 import supplement as run
    elif action=='inheritance':
        from ai_painter.complete_world.native_stage0_inheritance_v32 import compare as run
    elif action=='inspect-sites':
        from ai_painter.complete_world.native_stage0_atlas_v32 import inspect_sites as run
    elif action=='snapshot':
        from ai_painter.complete_world.native_stage0_inheritance_v32 import snapshot as run
    elif action=='coverage':
        from ai_painter.complete_world.native_stage0_schedule_v32 import extend as run
    elif action=='unresolved':
        from ai_painter.complete_world.native_stage0_atlas_v32 import unresolved as run
    elif action=='rock-review':
        from ai_painter.complete_world.native_stage0_atlas_v32 import rock_review as run
    elif action=='allocation':
        from ai_painter.complete_world.native_stage0_schedule_v32 import schedule as run
    else:
        raise ValueError(action)
    with torch.no_grad():
        summary=run(cfg,direct,t['args'][1:])
    assert not torch.cuda.is_initialized()
    print(json.dumps(dict(summary=summary,job=meter(),cpu=time.process_time(),ticket=pin,D=0,G=0),allow_nan=False))
if __name__=='__main__':
    main()
