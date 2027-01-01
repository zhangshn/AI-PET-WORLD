"""Frozen train-only forward ranking. Never loads optimizer state into training."""
import io,json
import torch
import torch.nn.functional as F
from .native_stage0_joint_data_v32 import Release,read,sha,need
from .native_stage0_joint_v31 import Renderer as Parent
from .native_rgb_conditional_texture_cpu import build_conditional_texture_discriminator
from .native_stage0_supervision_v32 import inner

def load_exact(model,values):
    dest=model.state_dict()
    need(dest.keys()==values.keys(),'parameter keys')
    for name,p in dest.items():
        x=values[name]
        need(x.dtype==p.dtype and x.shape==p.shape and torch.isfinite(x).all(),name)
    model.load_state_dict(values,strict=True)
    need(all(torch.equal(values[k],v) for k,v in model.state_dict().items()),'reload')

def measure(pred,s,order,crop,hi):
    x=pred[0]
    err=x-s['image']
    y=lambda z:(z*z.new_tensor([.2126,.7152,.0722])[:,None,None]).sum(0)
    e=y(err)
    road=s['conditions'][order.index('terrain_path_ground')]>0
    obj=s['conditions'][order.index('object_footprints')]>0
    near=F.max_pool2d(obj[None].float(),7,1,3)[0].bool()&~obj
    def value(x):return float(x.abs().mean()) if x.numel() else None
    def axes(x,m):
        return [torch.diff(x,dim=i)[m.narrow(i,1,m.size(i)-1)&m.narrow(i,0,m.size(i)-1)] for i in (1,0)]
    def phase(a):
        return sum(float(a.reshape(-1,d,a.shape[-1]).mean((0,2)).std()) for d in (2,4,8))/3
    scores=dict(rgb=value(err),road=value(err[:,road]),continuity=value(torch.cat(axes(e,road))),
        terrain=value(err[:,s['groundReview']]),objects=value(err[:,obj]),near=value(err[:,near]),
        stripe=float(e.mean(1).std()),block=phase(e)+phase(e.T),
        repeat=sum(value(e[d:,d:]-e[:-d,:-d]) for d in (4,8,16))/3)
    labels=next(iter(crop['masks'].values()))
    body=labels['body']&crop['valid']
    core=torch.from_numpy(inner(body.numpy()))
    a,b=axes(y(hi[0]),core),axes(y(crop['image']),core)
    rms=lambda w:float(w.square().mean().sqrt())
    corr=[float(F.cosine_similarity(u-u.mean(),v-v.mean(),dim=0)) for u,v in zip(a,b)]
    scores.update(body=value((hi[0]-crop['image'])[:,body]),
        innerEdge=value((hi[0]-crop['image'])[:,body&~core]) if labels['background'].any() else None,
        dx=value(a[0]-b[0]),dy=value(a[1]-b[1]),amplitude=abs(rms(torch.cat(a))-rms(torch.cat(b))),
        direction=1-sum(corr)/2)
    return dict(scores=scores,correlations=corr,rms=rms(torch.cat(a)),targetRms=rms(torch.cat(b)))

def compare(cfg,folder,args):
    amend=json.loads(read(args[0]))['body']['request']
    spec=json.loads(read(amend['extra']))['selection']
    history=json.loads(read(amend['takeover']))['chain']
    src=Release(cfg['source'])
    critic=build_conditional_texture_discriminator()
    seal=json.loads(read(args[1]))
    old=torch.load(io.BytesIO(read(seal['checkpoint'])),map_location='cpu',weights_only=True)
    need(old['counts']==dict(generator=1152,discriminator=1152) and not any(k.startswith('detail_heads.') for k in old['models'][0]),'V30 control')
    del old
    data=[]
    for slot,key in spec['samples']:
        sid=next(k for k in src.ids if 'slot'+str(slot)+'-' in k)
        data.append(src.load(sid,focus=key))
    records=[]
    for step in spec['v31Steps']:
        c=next(q for q in history if q['step']==step)
        commit=json.loads(read(c['link']))['body']
        prog=json.loads(read(c['program']))['body']
        need(commit['state']==c['state'] and commit['kind']=='formal' and commit['cleanup'],'commit')
        need(all(prog['math'][k]==cfg['math'][k] for k in ('stage','inputs','backbone','size','halo','window')),'semantic contract')
        st=torch.load(io.BytesIO(read(c['state'])),map_location='cpu',weights_only=True)
        need(st['step']==st['d']==st['g']==step==len(st['history']) and st['version']==prog['identity'] and st['origin']==commit['job'],'lineage')
        net=Parent(src.order,prog['math']).eval()
        load_exact(net,st['models'][0])
        load_exact(critic,st['models'][1])
        frames=[];cache={}
        for s,scene,crop in data:
            sid=s['sampleId']
            if sid not in cache:cache[sid]=net(scene)[0]
            frame=measure(cache[sid],s,src.order,crop,net(crop['inputs'])[0])
            frames.append(dict(frame,sid=sid,key=crop['meta']['instance']))
        means={}
        for key in spec['weights']:
            v=[r['scores'][key] for r in frames if r['scores'][key] is not None]
            need(v,key)
            means[key]=sum(v)/len(v)
        score=sum(w*means[k] for k,w in spec['weights'].items())
        entry=dict(candidate=c,means=means,frames=frames,score=score)
        (folder/f'{step}.json').write_text(json.dumps(entry,allow_nan=False))
        records.append(entry)
    records.sort(key=lambda q:(q['score'],-q['candidate']['step']))
    out=dict(order=list(src.order),records=records,chosen=records[0]['candidate'],fallback=records[1]['candidate'],control=seal['checkpoint'])
    f=folder/'selection.json'
    f.write_text(json.dumps(out,allow_nan=False))
    return dict(digest=sha(f.read_bytes()),rank=[[r['candidate']['step'],r['score']] for r in records])

def transfer(nets,states):
    manifest=[]
    for net,values,role in zip(nets,states,('G','D'),strict=True):
        dest=net.state_dict()
        new={'skip_mix','detail_heads.object_vegetation.weight'} if role=='G' else set()
        need(dest.keys()-values.keys()==new and not values.keys()-dest.keys(),'unexpected migration')
        merged=dict(values)
        for k,x in dest.items():
            if k in new:
                need(not x.any(),'nonneutral new branch')
                merged[k]=x
            t=merged[k]
            manifest.append(dict(net=role,key=k,shape=list(t.shape),count=t.numel(),dtype=str(t.dtype),
                inherited=k not in new,sha256=sha(t.contiguous().numpy().tobytes())))
        load_exact(net,merged)
    return manifest

def snapshot(cfg,folder,args):
    from .native_stage0_joint_v32 import Renderer
    from PIL import Image
    import numpy as np
    proof=json.loads(read(args[0]))['body']
    need(proof['cleanup'] and proof['result']['summary']['digest']==args[1]['sha256'],'comparison reference')
    decision=json.loads(read(args[1]))
    c=decision['chosen']
    src=Release(cfg['source'])
    need(list(src.order)==decision['order'],'channel mismatch')
    prog=json.loads(read(c['program']))['body']
    parent=torch.load(io.BytesIO(read(c['state'])),map_location='cpu',weights_only=True)
    need(parent['step']==parent['g']==parent['d']==c['step'] and parent['version']==prog['identity'],'source identity')
    old=Parent(src.order,prog['math']).eval()
    load_exact(old,parent['models'][0])
    torch.manual_seed(cfg['math']['initialSeed'])
    g,d=Renderer(src.order,cfg['math']),build_conditional_texture_discriminator()
    manifest=transfer((g,d),parent['models'])
    models=[n.state_dict() for n in (g,d)]
    start=dict(initFrom=c,parent=None,models=models,step=0,d=0,g=0,order=list(src.order),cursor=src.at(0),windowCursor=0,
               run=cfg['runId'],migration=manifest,rank=args[1])
    if len(args)==2:
        path=folder/'weights.pt'
        with path.open('xb') as f:torch.save(start,f)
        raw=path.read_bytes()
    else:
        raw=read(args[2])
    actual=torch.load(io.BytesIO(raw),map_location='cpu',weights_only=True)
    for k,v in start.items():
        if k!='models':need(v==actual[k],k)
    test=Renderer(src.order,cfg['math']).eval()
    for net,st,basis in zip((test,build_conditional_texture_discriminator()),actual['models'],models,strict=True):
        load_exact(net,st)
        need(all(torch.equal(x,st[k]) for k,x in basis.items()),'migration lost')
    audit=[]
    for slot,key in [(164,2),(164,36),(164,38),(146,19),(183,32),(188,2)]:
        sid=next(k for k in src.ids if 'slot'+str(slot)+'-' in k)
        s,scene,h=src.load(sid,focus=key)
        for size,inp,target in [('full',scene,s['image']),('local',h['inputs'],h['image'])]:
            if size=='full' and slot==164 and key!=2:continue
            left=old(inp)[0][0]
            right=test(inp)[0][0]
            need(torch.equal(left,right),('nonneutral',slot,key,size,float((left-right).abs().max())))
            files={}
            for name,img in [('parent',left),('zero',right),('target',target)]:
                path=folder/f'{slot}-{key}-{size}-{name}.png'
                Image.fromarray(np.rint(255*img.permute(1,2,0).numpy()).astype('uint8')).save(path)
                files[path.name]=sha(path.read_bytes())
            audit.append(dict(sid=sid,key=key,size=size,maxDiff=0,mae=float((left-target).abs().mean()),files=files))
    report=folder/'migration.json'
    report.write_text(json.dumps(dict(manifest=manifest,audit=audit,source=c,channels=list(src.order))))
    return dict(weights=sha(raw),report=sha(report.read_bytes()),frames=len(audit),
        counts={k:[sum(m['count'] for m in manifest if m['net']==k and m['inherited']),sum(m['count'] for m in manifest if m['net']==k)] for k in ('G','D')})

