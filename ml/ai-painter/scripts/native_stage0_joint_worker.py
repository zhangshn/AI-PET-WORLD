"""Signed V31 and V32 branches of the retained Stage0 service. No command-line research overrides."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import random
import shutil
import subprocess
import sys
import time

ROOT=Path(__file__).resolve().parents[3]
ORDER='efcd73d8f52fdd5f43c521bf27039ad1e1d24c50c1281ff96fd6f47a1cf3f4dc'
PUB='130602f1c249cdc3c3fce08ad14e574b05dcf6e8d1818037b8c3124df4dfc0cb'
GPU='GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd'
GiB=1<<30
V32=len(sys.argv)==3 and Path(sys.argv[1]).as_posix().startswith('.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-supervision-v32/')
if V32:
    ORDER='6d17ca2e8b3492618c4fbddc0600ab8077db5f479345ffacf99d05c3782e033e'
    PUB='771c99656b1ef7505b6c44b0e7333d11cc9575350cb461bec185f42e9a15746e'


def check(test, msg):
    if not test:
        raise RuntimeError(msg)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def read(r):
    data=Path(r['path']).read_bytes()
    check(len(data)==r['bytes'] and sha(data)==r['sha256'],r['path'])
    return data


def signed(path):
    from cryptography.hazmat.primitives.serialization import load_pem_public_key
    key='native-stage0-supervision-v32' if V32 else 'native-stage0-joint-v31'
    pem=Path('.runtime/ai-painter/machine-keys',key,'public-key.pem').read_bytes()
    check(sha(pem)==PUB,'untrusted issuer')
    raw=Path(path).read_bytes()
    body,signature=raw.rsplit(b',"signature":',1)
    check(body.startswith(b'{"body":') and raw.endswith(b'}'),'signed envelope')
    load_pem_public_key(pem).verify(base64.b64decode(json.loads(signature[:-1]),validate=True),body[8:])
    return json.loads(body[8:])


def bind_inheritance(ticket,program,cfg):
    for name in ('amendment','handover','correction'):
        read(ticket[name])
        check(program[name]==ticket[name],'authority drift')
    check(ticket['handover']['path']==cfg['root']+'/handover.json','stale controller')
    head=signed(ticket['handover']['path'])
    check(head['amendment']==ticket['amendment'] and head['thread']==os.environ['CODEX_THREAD_ID'],'owner')
    request=signed(ticket['amendment']['path'])['request']
    check(request['order']==ticket['order'] and request['extra']['sha256']=='03bfec33a741cb31c4464a8aa2f2017114db87b28cc9c00fc1110dca9d3c160e','inheritance')
    spec=json.loads(read(request['extra']))
    cfg['math'].pop('supervision')
    cfg['math']['coverage']=spec['coverage']
    cfg['limits']=dict(spec['limits'],safety=cfg['limits']['safety'])
    revision=signed(ticket['correction']['path'])
    check(revision['handover']==ticket['handover'] and revision['amendment']==ticket['amendment'],'release owner')
    data=json.loads(read(revision['request']))
    check(data['previous']==cfg['source']['sourceRelease'],'lineage')
    for k in ('trainMembership','validationMembership','sourceRelease','sourceOperands','correctionLabels'):
        cfg['source'][k]=data[k]
        read(data[k])
    check(program['math']==cfg['math'] and program['limits']==cfg['limits'],'program scope')


def authenticate():
    check(Path.cwd()==ROOT and len(sys.argv)==3 and sys.flags.isolated and sys.dont_write_bytecode,'isolated invocation')
    file=Path(sys.argv[1])
    check(sha(file.read_bytes())==sys.argv[2],'ticket mismatch')
    ticket=signed(file)
    check(ticket['order']['sha256']==ORDER,'owner order')
    read(ticket['order'])
    anchor=signed(ticket['order']['path'])['request']
    cfg=json.loads(read(anchor['source']))
    check(anchor['publicKey']==PUB and cfg['runId']==ticket['runId'] and anchor['limits']==cfg['limits'],'candidate')
    check(time.time()*1000<ticket['deadline']<=ticket['issued']+840000 and ticket['issued']<=time.time()*1000,'expiry')
    folder=Path(cfg['root'])/'jobs'/ticket['id']
    check(file==folder/'ticket.json' and folder.resolve().is_relative_to(Path(cfg['root']).resolve()),'directory')
    guard=json.loads(Path('.runtime/ai-painter/owned-worker-guards/active.json').read_bytes())
    args=json.dumps(sys.orig_argv[1:],ensure_ascii=False,separators=(',',':')).encode()
    check(ticket['runner']==guard['runnerPid'] and guard['commandSha256']==sha(args)
          and guard['executableSha256']==cfg['source']['interpreter']['sha256'],'live execution authority')
    check(os.environ.get('CUDA_VISIBLE_DEVICES')==(GPU if ticket['gpu'] else ''),'device assignment')
    read(ticket['controller'])
    read(ticket['program'])
    program=signed(ticket['program']['path'])
    for f in program['files']:
        read(f)
    check(program['order']==ORDER and any(Path(r['path']).resolve()==Path(__file__).resolve() for r in program['files']),'program')
    if V32:
        bind_inheritance(ticket,program,cfg)
        check(ticket['phase'] in ('initial','cpu','zero','check','pair','restore','formal','review','reload'),'phase')
        check(ticket['gpu'] or ticket['phase'] in ('cpu','observe'),'device')
    read(ticket['budget'])
    budget=signed(ticket['budget']['path'])
    check(budget['id']==ticket['id'] and budget['order']==ORDER and budget['reserve']==ticket['reserve']
          and ticket['deadline']<=budget['until'] and budget['capacity']<=(cfg['limits']['maximumMiB']*2**20 if V32 else 32*GiB),'budget')
    phase=ticket['phase']
    allowed={'cpu':0,'zero':0,'check':0,'calibrate':1,'pair':1,'restore':0,'initial':0,'observe':0,'review':0,'reload':0}
    n=ticket['pairs']
    if phase=='formal':
        check(n in cfg['math']['physical'] and ticket['start']+n<=1152 and ticket['start']%24+n<=24,'segment')
    else:
        check(allowed[phase]==n,'authorized count')
        if V32 and phase=='zero':
            check(1<=len(ticket['sequence'])<=24 and ticket['start']+len(ticket['sequence'])<=48,'dry scope')
    check(ticket['gpu']==(phase not in ('cpu','observe')),'phase device')
    check(not n or ticket['reserve']['updates']==n,'reserved updates')
    if phase in ('formal','initial'):
        read(ticket['admission'])
        adm=signed(ticket['admission']['path'])
        check(adm['program']==ticket['program'] and adm['order']==ORDER and adm['trainingGranted'] is True,'formal grant')
    with (folder/'claimed').open('xb') as out:
        out.write(sys.argv[2].encode())
    return ticket,folder,cfg,program


def packed(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode()


def run(ticket,folder,cfg,program,observe,card):
    import psutil
    import numpy as np
    from PIL import Image
    import torch
    from ai_painter.complete_world.native_stage0_joint_data_v31 import Release, SLOT
    from ai_painter.complete_world.native_stage0_joint_v31 import Renderer
    from ai_painter.complete_world.native_stage0_joint_update_v31 import pair, additions, scalar
    if V32:
        from ai_painter.complete_world.native_stage0_joint_data_v32 import Release
        from ai_painter.complete_world.native_stage0_joint_v32 import Renderer
        from ai_painter.complete_world.native_stage0_joint_update_v32 import pair, additions, scalar
    from ai_painter.complete_world.native_rgb_conditional_texture_cpu import build_conditional_texture_discriminator
    from ai_painter.complete_world.native_stage0_training import rng,restore_rng,modes,optimizer_check,adamw_pair

    t0=time.monotonic()
    phase=ticket['phase']
    gpu=ticket['gpu']
    dev='cuda:0' if gpu else 'cpu'
    deadline=ticket['deadline']/1000
    resources=[]
    def point(label,entry=False):
        check(time.time()<deadline and time.monotonic()-t0<840,'deadline')
        mem=psutil.virtual_memory().available
        check(mem>=(13 if entry else 10)*GiB,'memory guard')
        check(shutil.disk_usage(folder).free>=2*GiB+ticket['reserve']['bytes'],'disk guard')
        row=dict(stage=label,hostFree=mem,wall=time.monotonic()-t0,cpu=time.process_time(),job=observe())
        if gpu:
            row['card']=card.check(folder,False,False,deadline)
            if torch.cuda.is_initialized():
                torch.cuda.synchronize()
                free,total=torch.cuda.mem_get_info()
                row.update(free=free,allocated=torch.cuda.max_memory_allocated(),reserved=torch.cuda.max_memory_reserved())
                check(free>=2*GiB,'CUDA free memory')
                torch.cuda.reset_peak_memory_stats()
        resources.append(row)

    def room(size):
        taken=sum(f.stat().st_size for f in folder.rglob('*') if f.is_file())
        check(taken+size<=ticket['reserve']['bytes'] and shutil.disk_usage(folder).free>=2*GiB+size,'publication peak')

    def put(name,data):
        room(len(data))
        p=folder/name
        tmp=p.with_suffix(p.suffix+'.pending')
        with tmp.open('xb') as file:
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        check(tmp.read_bytes()==data,'readback')
        tmp.rename(p)
        return dict(path=p.as_posix(),bytes=len(data),sha256=sha(data))

    def event(name,kind):
        point(name+'/'+kind)
        put(f'{idx:04}-{name}-{kind}.json',packed(dict(id=ticket['id'],step=idx,network=name,status=kind,at=time.time(),sample=sid,
                                                    usage=resources[-1])))

    torch.set_num_threads(1 if phase=='observe' else 2)
    torch.set_num_interop_threads(1)
    torch.backends.cuda.matmul.allow_tf32=False
    torch.backends.cudnn.allow_tf32=False
    torch.backends.cudnn.benchmark=False
    torch.backends.cudnn.deterministic=True
    seed=cfg['math']['initialSeed']
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    point('host',True)
    if gpu:
        check(torch.cuda.device_count()==1 and '5050' in torch.cuda.get_device_name(0),'physical card')
        torch.cuda.set_per_process_memory_fraction(min(.7,3072/card.total),0)
    if V32:
        plan=program['schedule']
        source=Release(cfg['source'],review=phase=='review',plan=plan if phase in ('formal','pair','restore','zero','reload') else None)
        expected=json.loads(read(program['audit']))
        check(expected['ready'] and expected['plan']==plan,'coverage')
        def tokens(i):
            return [v['token'] for v in expected['windows'] if v['step']==i+1]
    else:
        source=Release(cfg['source'],review=phase=='review')
    def create():
        model=Renderer(source.order,cfg['math'])
        critic=build_conditional_texture_discriminator()
        nets=(model.to(dev),critic.to(dev))
        return nets,adamw_pair(*nets)
    nets,opts=create()
    g,d=nets
    step=0 if V32 and phase=='zero' else ticket['start']
    history=[]
    parent=ticket['parent']
    initial=(phase in ('initial','cpu','pair','calibrate','zero','check'))
    check((parent is None)==initial and (not initial or step==0),'legal starting state')
    point('model',True)

    def state():
        cursor=dict(windowCursor=sum(len(x['windows']) for x in history),plan=plan,initFrom=program['zero']) if V32 else {}
        return dict(**cursor,version=program['identity'],order=ORDER,formula=program['weights'],run=ticket['runId'],
                    parent=parent,origin=ticket['id'],step=step,d=step,g=step,history=history,
                    historySHA=sha(packed(history)),cursor=source.at(step) if step<1152 else None,
                    models=[net.state_dict() for net in nets],opts=[opt.state_dict() for opt in opts],
                    modes=modes(nets),rng=rng(),cuda=torch.cuda.get_rng_state() if gpu else None)

    def stable(a,b):
        if torch.is_tensor(a):
            check(torch.is_tensor(b) and a.dtype==b.dtype and a.shape==b.shape and torch.equal(a.cpu(),b.cpu()) and
                  torch.isfinite(a).all(),'saved tensor')
        elif isinstance(a,dict):
            check(a.keys()==b.keys(),'state keys')
            for k in a:
                stable(a[k],b[k])
        elif isinstance(a,(list,tuple)):
            for x,y in zip(a,b,strict=True):
                stable(x,y)
        else:
            check(type(a)==type(b) and a==b,'state mismatch')

    def install(st,local_nets,local_opts,training=True):
        check(st['order']==ORDER and st['version']==program['identity'] and st['formula']==program['weights']
              and st['run']==ticket['runId'] and st['step']==st['d']==st['g']==step==len(st['history'])
              and sha(packed(st['history']))==st['historySHA'],'state binding')
        for model,opt,values,optim in zip(local_nets,local_opts,st['models'],st['opts'],strict=True):
            model.load_state_dict(values,strict=True)
            opt.load_state_dict(optim)
            stable(values,model.state_dict())
            stable(optim,opt.state_dict())
            optimizer_check(opt,model,step)
        stable(modes(local_nets),st['modes'])
        if V32:
            check(st['plan']==plan and st['initFrom']==program['zero'],'checkpoint plan')
            check(st['windowCursor']==sum(len(tokens(j)) for j in range(step)),'checkpoint window cursor')
            for j,h in enumerate(st['history']):
                check(h['windows']==tokens(j),'checkpoint token chain')
        if training:
            for j,h in enumerate(st['history']):
                if phase!='restore':
                    stable(source.at(j),h['position'])
            stable(st['cursor'],source.at(step) if step<1152 else None)
            restore_rng(st['rng'])
            torch.cuda.set_rng_state(st['cuda'])
            stable(rng(),st['rng'])
            stable(torch.cuda.get_rng_state(),st['cuda'])

    def dump(value):
        buf=io.BytesIO()
        torch.save(value,buf)
        return buf.getvalue()

    def seal():
        point('before-checkpoint')
        room(128<<20)
        current=state()
        file=put('state.pt',dump(current))
        saved=torch.load(io.BytesIO(read(file)),weights_only=True,map_location='cpu')
        stable(current,saved)
        new,opts2=create()
        install(saved,new,opts2)
        del new,opts2
        point('readback')
        return file

    def png(name,tensor):
        a=tensor.detach().cpu().clamp(0,1).permute(1,2,0).mul(255).round().byte().numpy()
        buf=io.BytesIO()
        Image.fromarray(a).save(buf,format='PNG')
        return put(name+'.png',buf.getvalue())

    if V32 and initial:
        base=torch.load(io.BytesIO(read(program['zero'])),weights_only=True,map_location='cpu')
        check(base['step']==base['d']==base['g']==base['windowCursor']==0 and base['parent'] is None,'initial state')
        check(base['order']==list(source.order) and base['cursor']==source.at(0),'zero input')
        check(base['initFrom']==json.loads(read(base['rank']))['chosen'],'inheritance selection')
        for model,opt,values in zip(nets,opts,base['models'],strict=True):
            model.load_state_dict(values,strict=True)
            stable(values,model.state_dict())
            optimizer_check(opt,model,0)
        del base
    if ticket.get('prior'):
        read(ticket['prior'])
    if parent:
        read(parent)
        commit=signed(parent['path'])
        check(commit['kind']==('qualification' if phase=='restore' else 'formal') and commit['step']==step
              and commit['program']==ticket['program'] and commit['cleanup'] is True,'checkpoint scope')
        s=torch.load(io.BytesIO(read(commit['state'])),weights_only=True,map_location='cpu')
        check(s['origin']==commit['job'] and s['parent']==commit['parent'],'checkpoint chain')
        install(s,nets,opts,phase not in ('observe','review'))
        history=s['history']
        del s
        point('reloaded',True)
    if phase=='initial':
        report_order=[source.at(i)['sampleId'] for i in range(1152)]
    evidence=[]
    report=dict(id=ticket['id'],ticket=sys.argv[2],program=ticket['program'],budget=ticket['budget'],phase=phase,
                start=step,parent=parent,resources=resources,evidence=evidence,
                params={k:list(p.shape) for k,p in g.named_parameters()})

    if phase=='initial':
        report['sequence']=report_order
    def fault(info):
        put('fault.pt',dump(info))

    @torch.no_grad()
    def inspect(batch,tag,include_full=True):
        sample,scene,window=batch
        out={}
        for label,x,y in [('full',scene,sample),('local',window['inputs'],window)]:
            if label=='full' and not include_full:
                continue
            pred,ev=g(x)
            _,_,metrics=additions(pred,ev,y,source.order,hd=label=='local')
            delta=(pred[0]-y['image'].to(pred.device)).abs()
            heat=delta.mean(0)
            if phase=='observe' and label=='full':
                from native_stage0_map164_diagnostic import observe as observe_region
                labels=(sample['conditions'][source.order.index('object_instance')]*255).round().int().numpy()
                obj=[observe_region(np,labels,sample['image'].permute(1,2,0).numpy(),pred[0].permute(1,2,0).cpu().numpy(),k) for k in (2,36,38)]
                metrics['objects']=obj
                metrics['input']=sha(sample['conditions'].contiguous().numpy().tobytes())
            m=metrics
            m.update(mae=scalar(delta.mean()),codes={},headLeak={})
            for k,values in ev['diagnostics'].items():
                ids,code,residual,mask=values
                m['codes'][k]=[dict(id=x['instances'][idx]['key'],relative=scalar(code[i,:8].norm()),
                                 high=scalar(code[i,8:].norm()),output=scalar(residual[i].norm()))
                                 for i,idx in enumerate(ids)]
                check(not (residual*(~mask)).any(),'detail outside legal support')
            for k,val in ev['headRgb'].items():
                m['headLeak'][k]=scalar((val*(~ev['visibleObjectSupportMasks'][k])).abs().sum())
                check(not m['headLeak'][k],'typed leak')
            if phase in ('cpu','check') and not V32:
                base,_=g(x,branch=False)
                check(torch.equal(base,pred),'nonzero initial branch')
                m['zeroEqual']=True
            if phase in ('observe','calibrate','cpu'):
                prefix=tag+'-'+label
                colors=np.array([[16,24,49],[27,186,188],[248,212,84],[239,85,60],[150,10,82]])
                rgb_heat=np.stack([np.interp(heat.cpu().numpy(),[0,.1,.25,.5,1],c) for c in colors.T])
                m.update(prediction=png(prefix,pred[0]),target=png(prefix+'-target',y['image']),
                         error=png(prefix+'-error',torch.from_numpy(rgb_heat/255)))
            out[label]=m
        return out

    def fingerprint(value):
        h=hashlib.sha256()
        def add(x):
            if torch.is_tensor(x):
                h.update(packed([str(x.dtype),list(x.shape)]))
                h.update(x.detach().cpu().contiguous().numpy().tobytes())
            elif isinstance(x,dict):
                for k in sorted(x):
                    h.update(packed(k))
                    add(x[k])
            elif isinstance(x,(list,tuple)):
                for elem in x:
                    add(elem)
            else:
                h.update(packed(x))
        add(value)
        return h.hexdigest()

    def identities():
        return [fingerprint(x.state_dict()) for x in (*nets,*opts)]

    if phase in ('cpu','pair','initial') or (V32 and phase=='zero'):
        report['initial']=identities()
    if phase=='cpu':
        report['firstSample']=source.at(0)['sampleId']
        report['forwardCount']=0
        report['trainOrder']=source.ids
        report['shape']=dict(tensors=len(list(g.parameters())),parameters=sum(x.numel() for x in g.parameters()))
        inputs=source.load(source.at(0)['sampleId'])
        report['input']=inputs[2]['meta']
        point('prepared',True)

    def fixed():
        prior=identities()
        with torch.no_grad():
            if V32:
                sample,scene,windows=source.load(source.at(0)['sampleId'],index=0)
                hd=windows[0]
            else:
                sample,scene,hd=source.load(source.at(0)['sampleId'])
            g.eval()
            try:
                full=fingerprint(g(scene)[0])
                local=fingerprint(g(hd['inputs'])[0])
            finally:
                g.train()
        check(prior==identities(),'mutation during qualification observation')
        return dict(state=prior,full=full,local=local)
    if phase in ('check','observe'):
        g.eval()
        for focus in ((2,36,38) if phase!='check' else (36,)):
            batch=source.load(SLOT,focus=focus)
            evidence.append(dict(window=batch[2]['meta'],detail=inspect(batch,str(focus),not evidence)))
            point('compare')
    elif phase=='review':
        check(step in (576,1152),'fixed review')
        from ai_painter.complete_world.native_rgb_structured_object_objective_cpu_v17 import OBJECT_CHANNELS, original_object_class_spatial_loss
        from ai_painter.complete_world.native_stage_geometry_v1 import NativeStageGeometry
        import decode1_entry_weight_quality_review_v1 as judge
        import painter_stage4_decode1_entry_weight_lifecycle_v1 as lifecycle
        import check_stage4_mvp_structured_object_v18_cpu_acceptance as cpu
        class Reader(cpu.BoundReader):
            def path(self,rel):
                return cpu.project_file(self.root,rel)
        reader=Reader(ROOT)
        review_plan=dict(datasetManifest={k:cfg['source']['sourceRelease'][k] for k in ('path','sha256')},
                         sourceCandidate=dict(path='data/ai-painter/system-governance/stage4-mvp256-dry-v24-closed-loop-candidate-v1.json',
                             sha256='ec33965acc69ca6f2e2463a6552d6a560489a8e8d2d21c7de77a7153c7d04566'))
        def publish(rel,b):
            check(Path(rel).parent==folder and Path(rel).name in ('responsibilities.f32.zlib','original-256.png'),'audit file')
            return put(Path(rel).name,b)
        g.eval()
        digest=lifecycle.core.cpu.state_hash(g)
        with torch.no_grad():
            for index,sid in enumerate(source.ids):
                sample,scene,_=source.load(sid)
                pred,ev=g(scene)
                _,corr=original_object_class_spatial_loss(pred,sample,source.order,split='validation',geometry=NativeStageGeometry(0))
                image=png(f'validation-{index:02}',pred[0])
                row=source.rows[sid]
                b=pred[0].permute(1,2,0).contiguous().cpu().numpy()
                evidence.append(dict(sampleId=sid,split='validation',epoch=step//48,
                                raw=put(str(index)+'.bin',b.tobytes()),image=image,sourceImage=row['image'],
                                conditionPack=row['pack'],target=png(str(index)+'-target',sample['image']),
                                fullRgbMae=scalar((pred[0]-sample['image'].to(dev)).abs().mean()),
                                objectCorrelations={k:float(corr[k]) if k in corr else None for k in OBJECT_CHANNELS},
                                maskPixels={k:int((sample['conditions'][source.order.index(k)]>.5).sum()) for k in OBJECT_CHANNELS}))
                if step==1152 and sid==judge.SUBJECT_ID:
                    subject,original,res=judge.subject_artifacts_from_core(reader,review_plan,sample,ev,g,list(source.order),folder.as_posix(),publish,core=lifecycle.core)
                    report['responsibility']=dict(**res,subject=subject,original=original)
                    with Image.open(io.BytesIO(read(image))) as pic:
                        buf=io.BytesIO()
                        pic.resize((1024,768),Image.Resampling.NEAREST).save(buf,format='PNG')
                    report['auditProjection']=put('auditor-input-1024.png',buf.getvalue())
                point('review')
        check(digest==lifecycle.core.cpu.state_hash(g),'review state changed')
        report['generator']=digest
    elif phase in ('pair','calibrate','zero','formal'):
        sequence=ticket['sequence']
        check(len(sequence)==(ticket['pairs'] if phase!='zero' else len(sequence)) and sequence, 'count')
        for requested in sequence:
            idx=step+1
            pos=source.at(step)
            if phase=='formal':
                check(requested==pos['sampleId'],'sample order')
            if phase=='pair':
                check(requested==pos['sampleId'],'qualification sample order')
            sid=requested
            point('before-decode')
            if V32:
                index=ticket['start']+len(evidence) if phase=='zero' else step
                pos=source.at(index)
                idx=index+1
                check(sid==pos['sampleId'],'sample identity')
                batch=source.load(sid,pos['epoch'],index=index)
                check(batch[0]['windowManifest']==tokens(index),'scheduled sequence')
            else:
                batch=source.load(sid,pos['epoch'],ticket.get('focus'))
            point('loaded',not evidence)
            if phase=='calibrate':
                report['before']=inspect(batch,'before')
            if phase!='zero':
                snapshot=dump(state())
            try:
                row=pair(nets,opts,batch,idx,program['weights'],event,fault,point,dry=phase=='zero')
            except BaseException:
                if phase!='zero':
                    put('uncommitted-before.pt',snapshot)
                raise
            if phase=='calibrate':
                report['after']=inspect(batch,'after')
            if phase!='zero':
                if V32:
                    actual=[w['meta']['token'] for w in row['windows']]
                    check(actual==tokens(step),'executed windows')
                    history.append(dict(position=pos,windows=actual))
                else:
                    history.append(dict(position=pos,window=row['window']))
                step=idx
            row['sample']=sid
            evidence.append(put(f'{len(evidence):03}.json',packed(row)))
            point('complete')
            put(f'{len(evidence):03}-progress.json',packed(dict(id=ticket['id'],completed=len(evidence),at=time.time(),cpu=time.process_time(),resource=resources[-1])))
            del batch
            if phase!='zero':
                del snapshot
    if V32 and phase=='zero':
        check(report['initial']==identities(),'dry state mutation')
    if phase in ('pair','restore'):
        report['fixed']=fixed()
    if phase in ('initial','pair','formal'):
        report['state']=seal()
    check(step==(0 if V32 and phase=='zero' else ticket['start']+ticket['pairs']),'physical end')
    point('exit')
    report.update(end=step,cpu=time.process_time(),wall=time.monotonic()-t0,job=observe())
    put('result.json',packed(report))


def main():
    ticket,folder,cfg,program=authenticate()
    sys.path[:0]=[str(ROOT/'ml/ai-painter'/p) for p in ('scripts','src','.venv/Lib/site-packages')]
    from native_stage0_formal_worker import constrain_stage0_job,OwnedCardStream
    observe=constrain_stage0_job()
    if not ticket['gpu']:
        if ticket['phase']=='observe':
            import psutil
            me=psutil.Process()
            me.nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
            me.cpu_affinity(me.cpu_affinity()[:1])
        return run(ticket,folder,cfg,program,observe,None)
    path=folder/'card.csv'
    command=[str(Path(os.environ['SystemRoot'])/'System32'/'nvidia-smi.exe'),'--id='+GPU,
             '--query-gpu=timestamp,uuid,memory.total,memory.used,memory.free,temperature.gpu',
             '--format=csv,noheader,nounits','--loop-ms=500']
    with path.open('xb',buffering=0) as f, subprocess.Popen(command,stdout=f,stdin=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW) as proc:
        try:
            reader=OwnedCardStream(path,f,proc)
            until=time.monotonic()+4
            while not path.stat().st_size and time.monotonic()<until:
                time.sleep(.05)
            reader.check(folder,False,True,ticket['deadline']/1000)
            run(ticket,folder,cfg,program,observe,reader)
        finally:
            if proc.poll() is None:
                proc.terminate()
            proc.wait(timeout=4)


if __name__=='__main__':
    main()
