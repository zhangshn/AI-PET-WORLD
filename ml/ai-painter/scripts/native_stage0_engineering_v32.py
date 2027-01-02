"""Managed V32 preparation and separately charged, isolated engineering updates."""
import json, sys, hashlib, os, time
from pathlib import Path
ROOT=Path.cwd()
GPU='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
assert sys.flags.isolated and sys.flags.dont_write_bytecode and sys.flags.optimize==0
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
def gradient_check(cfg,direct,t,pin):
    """Engineering only. Independent updates always start from the immutable inherited zero."""
    import io,random,shutil,subprocess
    import numpy as np
    from native_stage0_formal_worker import OwnedCardStream
    from ai_painter.complete_world.native_stage0_joint_data_v32 import Release,need,sha,read,window_digest
    from ai_painter.complete_world.native_stage0_joint_v32 import Renderer
    from ai_painter.complete_world.native_stage0_joint_update_v32 import pair,verify_windows
    from ai_painter.complete_world.native_stage0_inheritance_v32 import load_exact
    from ai_painter.complete_world.native_rgb_conditional_texture_cpu import build_conditional_texture_discriminator
    from ai_painter.complete_world.native_stage0_training import adamw_pair,optimizer_check,modes,rng,restore_rng
    resume=t['args'][0]=='resume-check'
    plan,audit,base,weights=t['args'][1:5]
    from collections import Counter
    verification=json.loads(read(audit))
    need(verification['plan']==plan and verification['positions']==1152 and verification['maxWindows']==max(Counter(v['step'] for v in verification['windows']).values()) and verification['ready'],'test origin')
    need((t['D'],t['G'])==((2,1) if resume else (3,3)) and t['gpu'] and t['budget']['remainingFormal']==1152,'engineering allocation')
    deadline=t['deadline']/1000
    torch.backends.cuda.matmul.allow_tf32=False
    torch.backends.cudnn.allow_tf32=False
    torch.backends.cudnn.benchmark=False
    torch.backends.cudnn.deterministic=True
    def put(name,b):
        path=direct/name
        tmp=path.with_suffix(path.suffix+'.pending')
        with tmp.open('xb') as f:
            f.write(b)
            f.flush()
            os.fsync(f.fileno())
        need(tmp.read_bytes()==b,'readback')
        tmp.rename(path)
        return dict(path=path.as_posix(),bytes=len(b),sha256=sha(b))
    def record(name,obj):
        return put(name,json.dumps(obj,allow_nan=False,separators=(',',':')).encode())
    sampler=direct/'card.csv'
    cmd=[str(Path(os.environ['SystemRoot'])/'System32'/'nvidia-smi.exe'),'--id='+GPU,
         '--query-gpu=timestamp,uuid,memory.total,memory.used,memory.free,temperature.gpu',
         '--format=csv,noheader,nounits','--loop-ms=500']
    with sampler.open('xb',buffering=0) as f, subprocess.Popen(cmd,stdout=f,stdin=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW) as proc:
        try:
            stream=OwnedCardStream(sampler,f,proc)
            end=time.monotonic()+4
            while not sampler.stat().st_size and time.monotonic()<end:time.sleep(.05)
            stream.check(direct,False,True,deadline)
            need(torch.cuda.device_count()==1 and '5050' in torch.cuda.get_device_name(0),'device')
            torch.cuda.set_per_process_memory_fraction(min(.7,3072/stream.total),0)
            def point(stage):
                torch.cuda.synchronize()
                free,_=torch.cuda.mem_get_info()
                host=psutil.virtual_memory().available
                need(free>=2**31 and host>=10*2**30 and shutil.disk_usage(direct).free>=2**31+t['room'],'resource')
                data=dict(stage=stage,at=time.time(),cpu=time.process_time(),card=stream.check(direct,False,False,deadline),
                          peak=torch.cuda.max_memory_allocated(),reserved=torch.cuda.max_memory_reserved(),free=free,host=host,job=meter())
                with (direct/'points.jsonl').open('a') as out:out.write(json.dumps(data)+'\n')
            source=Release(cfg['source'],plan=plan,engineering=True)
            first=[v['token'] for v in verification['windows'] if v['step']==1]
            need(1<=len(first)<=3,'calibration case for first position')
            def create(state):
                models=(Renderer(source.order,cfg['math']),build_conditional_texture_discriminator())
                for model,values in zip(models,state['models'],strict=True):
                    load_exact(model,values)
                    model.train().cuda()
                opts=adamw_pair(*models)
                for j,(model,opt) in enumerate(zip(models,opts,strict=True)):
                    if state['step']:opt.load_state_dict(state['optimizers'][j])
                    optimizer_check(opt,model,state['step'])
                return models,opts
            def fresh():
                seed=cfg['math']['initialSeed']
                random.seed(seed)
                np.random.seed(seed)
                torch.manual_seed(seed)
                state=torch.load(io.BytesIO(read(base)),weights_only=True,map_location='cpu')
                need(state['step']==state['d']==state['g']==state['windowCursor']==0 and state['parent'] is None and
                     state['order']==list(source.order) and state['cursor']==source.at(0) and
                     state['initFrom']==json.loads(read(state['rank']))['chosen'],'inherited state')
                return create(state)
            def fault(data):
                buf=io.BytesIO()
                torch.save(data,buf)
                put('fault.pt',buf.getvalue())
            class Interrupted(Exception):pass
            if resume:
                # Recover the actual first position of the signed schedule. The first attempt is charged
                # for D alone. It cannot own a checkpoint or advance the committed cursor.
                prev=t['args'][5]
                prior=signed_v32(prev['path'])
                read(prev)
                case=next(c for c in prior['result']['summary']['cases'] if c['count']==len(first))
                need(prior['cleanup'] and case['checkpoint']==base,'checkpoint receipt')
                old_ticket=json.loads(read(prior['ticket']))['body']
                need(old_ticket['args'][4]==weights and old_ticket['args'][1]==plan,'incompatible replay')
                src=json.loads(read(case['evidence']))
                last=[x['meta']['token'] for x in src['windows']]
                expected=[v['token'] for v in verification['windows'] if v['step']==2]
                need(last==first and expected and not set(last).intersection(expected),'recovery identities')
                sample=source.load(source.at(1)['sampleId'],index=1)
                need(sample[0]['windowManifest']==expected,'recovery cursor')
                events=[]
                seen=[]
                for attempt in (1,2):
                    saved=torch.load(io.BytesIO(read(base)),map_location='cpu',weights_only=True)
                    need(saved['engineering'] and saved['plan']==plan and saved['cursor']==source.at(1)
                         and saved['tokens']==last and saved['step']==saved['d']==saved['g']==1
                         and saved['windowCursor']==len(first) and saved['labels']==source.catalog.sha,'checkpoint compatibility')
                    nets,opts=create(saved)
                    restore_rng(saved['rng'])
                    torch.cuda.set_rng_state(saved['cuda'])
                    need(saved['modes']==modes(nets) and torch.equal(torch.cuda.get_rng_state(),saved['cuda']),'mode')
                    def event(net,status):
                        point(f'{attempt}/{net}/{status}')
                        events.append([attempt,net,status])
                        record(f'{attempt}-{net}-{status}.json',dict(attempt=attempt,ticket=pin,step=2,net=net,status=status))
                    def boundary(label):
                        point(f'{attempt}/{label}')
                        if label.startswith('native/'):
                            seen.append([attempt,expected[int(label.split('/')[1])]])
                            if attempt==1:raise Interrupted()
                    try:
                        result=pair(nets,opts,sample,2,weights,event,fault,boundary,compare=True)
                    except Interrupted:
                        need(attempt==1 and events==[[1,'D','intent'],[1,'D','applied']],'partial pair accounting')
                        optimizer_check(opts[0],nets[0],1)
                        optimizer_check(opts[1],nets[1],2)
                        need(all(torch.equal(v.cpu(),saved['models'][0][k]) for k,v in nets[0].state_dict().items()),'G moved')
                        record('interrupted.json',dict(parent=base,step=1,attempt=1,consumedD=1,consumedG=0,seen=seen))
                        del nets,opts,saved
                        continue
                    need(attempt==2 and [x['meta']['token'] for x in result['windows']]==expected and
                         seen==[[1,expected[0]]]+[[2,x] for x in expected],'skipped or duplicated window')
                    evidence=record('recovered.json',result)
                    state=dict(saved,parent=base,step=2,d=2,g=2,ticket=pin,program=t['files'],budget=t['budget'],
                        cursor=source.at(2),windowCursor=len(last+expected),tokens=last+expected,evidence=evidence,prior=case['evidence'],
                        models=[n.state_dict() for n in nets],optimizers=[opt.state_dict() for opt in opts],
                        rng=rng(),cuda=torch.cuda.get_rng_state(),modes=modes(nets))
                    buf=io.BytesIO()
                    torch.save(state,buf)
                    checkpoint=put('recovered.pt',buf.getvalue())
                    del state,nets,opts,saved,buf
                    verified=torch.load(io.BytesIO(read(checkpoint)),map_location='cpu',weights_only=True)
                    nets,opts=create(verified)
                    need(verified['tokens']==last+expected and len(set(verified['tokens']))==len(last+expected) and
                         verified['windowCursor']==len(last+expected) and verified['cursor']==source.at(2),'resume cursor drift')
                    point('recovered')
                    return dict(checkpoint=checkpoint,evidence=evidence,events=events,attempted=seen,
                        committedTokens=verified['tokens'],discardedD=1,engineeringPairs=1,formalPairs=0,
                        resources=digest(direct/'points.jsonl'),peak=torch.cuda.max_memory_allocated())
            sid=source.at(0)['sampleId']
            point('load')
            sample,scene,windows=source.load(sid,index=0)
            need([a['meta']['token'] for a in windows]==[v['token'] for v in verification['windows'] if v['step']==1],'actual sequence')
            choices=list(windows)
            used={(z['meta']['slot'],z['meta']['instance']) for z in choices}
            for slot,key in [(146,19),(148,22),(164,36)]:
                if len(choices)>=3:break
                if (slot,key) in used:continue
                extra=next(x for row in source.plan['rows'] for x in [row,*row['extra']]
                           if x['slot']==slot and x['key']==key)
                choices.append(source.native(extra['hd'],extra['key'],extra))
            need(any(h['meta']['boundary']['bridge']>0 for h in choices),'bridge path')
            def batch(n):
                if n==len(first):return sample,scene,windows
                # Synthetic engineering combinations have a separate signed identity.
                seq=[]
                for j,z in enumerate(choices[:n]):
                    meta=dict(z['meta'],step=1,fullId=sid,epoch=1,windowCount=n,ordinal=j,
                              token=sha(f'{pin}/{n}/{j}/{z["meta"]["token"]}'.encode()))
                    seq.append(dict(z,meta=meta))
                return dict(sample,windowManifest=[z['meta']['token'] for z in seq],
                            windowBytes=list(map(window_digest,seq))),scene,tuple(seq)
            s,_,seq=batch(3)
            rejected=[]
            for name,bad in [('missing',seq[:-1]),('duplicate',(seq[0],seq[0],seq[2])),('order',seq[::-1]),
                             ('identity',(dict(seq[0],meta=dict(seq[0]['meta'],instance=0)),*seq[1:])),
                             ('wrong target',(dict(seq[0],image=seq[1]['image']),*seq[1:]))]:
                try:verify_windows(s,bad)
                except ValueError:rejected.append(name)
                else:raise ValueError('not detected '+name)
            def interrupt(label):
                point('probe/'+label)
                if label=='native/0':raise Interrupted()
            nets,opts=fresh()
            try:pair(nets,opts,batch(3),1,weights,None,fault,interrupt,dry=True)
            except Interrupted:point('discarded before G and D updates')
            else:raise ValueError('interrupt not reached')
            del nets,opts
            cases=[]
            seconds=[]
            for count in (1,2,3):
                t0=time.monotonic()
                nets,opts=fresh()
                def event(net,status):
                    point(f'{count}/{net}/{status}')
                    record(f'{count}-{net}-{status}.json',dict(case=count,net=net,status=status,at=time.time(),ticket=pin))
                actual=batch(count)
                metrics=pair(nets,opts,actual,1,weights,event,fault,point,compare=True)
                evidence=record(f'{count}-audit.json',metrics)
                manifest=actual[0]['windowManifest']
                need([x['meta']['token'] for x in metrics['windows']]==manifest,'consumption order')
                need(count==1 or metrics['comparison']['primaryChange']>0,'extra inactive')
                state=dict(engineering=True,ticket=pin,step=1,d=1,g=1,parent=base,program=t['files'],plan=plan,
                    labels=source.catalog.sha,models=[n.state_dict() for n in nets],optimizers=[opt.state_dict() for opt in opts],
                    rng=rng(),cuda=torch.cuda.get_rng_state(),modes=modes(nets),cursor=source.at(1),windowCursor=count,
                    tokens=manifest,evidence=evidence,weights=weights,budget=t['budget'])
                buf=io.BytesIO()
                torch.save(state,buf)
                saved=put(f'{count}-isolated.pt',buf.getvalue())
                del buf,state,nets,opts
                restored=torch.load(io.BytesIO(read(saved)),map_location='cpu',weights_only=True)
                nets,opts=create(restored)
                restore_rng(restored['rng'])
                torch.cuda.set_rng_state(restored['cuda'])
                need(modes(nets)==restored['modes'] and restored['cursor']==source.at(1) and restored['tokens']==manifest and
                     restored['windowCursor']==count and torch.equal(torch.cuda.get_rng_state(),restored['cuda']),'restore')
                for net,values in zip(nets,restored['models'],strict=True):
                    need(all(torch.equal(x.cpu(),values[k]) for k,x in net.state_dict().items()),'model reload')
                del restored,nets,opts
                point(f'{count}/reload')
                seconds.append(time.monotonic()-t0)
                cases.append(dict(count=count,evidence=evidence,checkpoint=saved,change=metrics['comparison']['primaryChange'],
                    gradients=[x['gradient'] for x in metrics['windows']],loss=metrics['g']))
            return dict(cases=cases,secondsPerPair=seconds,rejected=rejected,interruption='dry-before-update/reloaded-zero',
                resources=digest(direct/'points.jsonl'),peak=torch.cuda.max_memory_allocated(),reserved=torch.cuda.max_memory_reserved())
        finally:
            if proc.poll() is None:proc.terminate()
            proc.wait(timeout=4)

def signed_v32(path):
    import base64
    from cryptography.hazmat.primitives.serialization import load_pem_public_key
    key=Path('.runtime/ai-painter/machine-keys/native-stage0-supervision-v32/public-key.pem')
    assert digest(key)=='771c99656b1ef7505b6c44b0e7333d11cc9575350cb461bec185f42e9a15746e'
    raw=Path(path).read_bytes()
    body,signature=raw.rsplit(b',"signature":',1)
    assert body.startswith(b'{"body":') and raw.endswith(b'}')
    load_pem_public_key(key.read_bytes()).verify(base64.b64decode(json.loads(signature[:-1]),validate=True),body[8:])
    return json.loads(body[8:])

def main():
    ticket, pin=sys.argv[1:]
    assert digest(ticket)==pin
    t=signed_v32(ticket)
    assert t['entry']['sha256']==digest(__file__) and t['controller']['sha256']==digest(t['controller']['path'])
    calls={'gradient-check':(3,3),'resume-check':(2,1)}
    assert t['gpu']==(t['args'][0] in calls) and (t['D'],t['G'])==calls.get(t['args'][0],(0,0))
    assert os.environ['CUDA_VISIBLE_DEVICES']==(GPU if t['gpu'] else '')
    assert t['issued']<=time.time()*1000<t['deadline']<=t['issued']+840000
    assert t['deadline']<=t['budget']['until'] and t['spent']+t['cpus']<=t['budget']['coreSeconds']
    assert t['cap']==t['budget']['capacityMiB']*2**20<=t['limits']['maximumMiB']*2**20
    guard=json.loads(Path('.runtime/ai-painter/owned-worker-guards/active.json').read_bytes())
    command=json.dumps(sys.orig_argv[1:],ensure_ascii=False,separators=(',',':')).encode()
    assert guard['runnerPid']==t['runner'] and guard['commandSha256']==hashlib.sha256(command).hexdigest()
    direct=Path(t['dir'])
    assert Path(ticket)==direct/'ticket.json'
    for f in t['files']:
        assert digest(f['path'])==f['sha256']
    cfg=json.loads(Path("data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v32.json").read_bytes())
    assert t['run']==cfg['runId'] and direct.parent==Path(cfg['root'])/'preparation'
    assert digest(t['order']['path'])==t['order']['sha256']
    for k in ('amendment','handover'):
        assert digest(t[k]['path'])==t[k]['sha256']
    amendment=json.loads(Path(t['amendment']['path']).read_bytes())['body']['request']
    assert amendment['order']==t['order'] and digest(amendment['extra']['path'])==amendment['extra']['sha256']
    amended=json.loads(Path(amendment['extra']['path']).read_bytes())
    assert t['limits']==dict(amended['limits'],safety=cfg['limits']['safety'])
    cfg['limits']=t['limits']
    cfg['math'].pop('supervision')
    cfg['math']['coverage']=amended['coverage']
    assert guard['executableSha256']==cfg['source']['interpreter']['sha256']
    assert signed_v32(t['handover']['path'])['amendment']==t['amendment']
    revision=t['correction']
    assert revision['path']==cfg['root']+'/correction.json' and digest(revision['path'])==revision['sha256']
    corrected=signed_v32(revision['path'])
    assert corrected['handover']==t['handover'] and corrected['amendment']==t['amendment']
    request=corrected['request']
    assert digest(request['path'])==request['sha256']
    data=json.loads(Path(request['path']).read_bytes())
    assert data['previous']==cfg['source']['sourceRelease'] and data['run']==t['run']
    for name in ('sourceRelease','trainMembership','validationMembership','sourceOperands','correctionLabels'):
        f=data[name]
        assert digest(f['path'])==f['sha256']
        cfg['source'][name]=f
    with (direct/'claimed').open('x') as out:out.write(pin)
    action=t['args'][0]
    if action in calls:
        torch.set_num_threads(2)
        summary=gradient_check(cfg,direct,t,pin)
        print(json.dumps(dict(summary=summary,job=meter(),cpu=time.process_time(),ticket=pin,D=t['D'],G=t['G']),allow_nan=False))
        return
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
    elif action=='reload-cases':
        from ai_painter.complete_world.native_stage0_phase_compare_v32 import reload_cases as run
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
    elif action=='verify-plan':
        from ai_painter.complete_world.native_stage0_schedule_v32 import verify_plan as run
    elif action=='coverage':
        from ai_painter.complete_world.native_stage0_schedule_v32 import extend as run
    elif action=='unresolved':
        from ai_painter.complete_world.native_stage0_atlas_v32 import unresolved as run
    elif action=='intersections':
        from ai_painter.complete_world.native_stage0_atlas_v32 import intersections as run
    elif action=='pixel-check':
        from ai_painter.complete_world.native_stage0_atlas_v32 import pixel_check as run
    elif action=='rock-review':
        from ai_painter.complete_world.native_stage0_atlas_v32 import rock_review as run
    else:
        raise ValueError(action)
    with torch.no_grad():
        summary=run(cfg,direct,t['args'][1:])
    assert not torch.cuda.is_initialized()
    print(json.dumps(dict(summary=summary,job=meter(),cpu=time.process_time(),ticket=pin,D=0,G=0),allow_nan=False))
if __name__=='__main__':
    main()
