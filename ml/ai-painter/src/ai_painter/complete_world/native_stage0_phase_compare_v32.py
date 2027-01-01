"""Isolated CPU counterfactual. Does not export a trainable state."""
import io,json
import torch
from .native_stage0_joint_v32 import Renderer
from .native_stage0_joint_data_v32 import Release,read,sha
from .native_stage0_phase_audit_v32 import trace
def compare(cfg,folder,args):
    src=Release(cfg['source'])
    net=Renderer(src.order,cfg['math'])
    st=torch.load(io.BytesIO(read(args[0])),map_location='cpu',weights_only=True)
    assert st['step']==st['g']==st['d']==1152
    own=net.state_dict()
    old=st['models'][0]
    changed=set(own)-set(old)
    assert changed=={'skip_mix','detail_heads.object_vegetation.weight'}
    assert not old.keys()-own.keys() and all(not own[k].any() for k in changed)
    net.load_state_dict(dict(old,**{k:own[k] for k in changed}),strict=True)
    net.eval()
    # Probe tanh(1) mixing only in the isolated counterfactual.
    results={}
    for n,key in ((146,19),(164,36),(183,32),(188,2)):
        sid=next(s for s in src.ids if 'slot'+str(n)+'-' in s)
        sample,scene,window=src.load(sid,focus=key)
        records={}
        for condition in ('original','balanced'):
            net.skip_mix.fill_(0 if condition=='original' else 1)
            default=net.forward
            net.forward=lambda s:default(s,balanced=condition=='balanced')
            r,pred=trace(net,scene,sample['image'],sample)
            b=sample['groundReview']
            r['backgroundMae']=float((pred[0]-sample['image']).abs()[:,b].mean())
            r['backgroundPixels']=int(b.sum())
            r['digest']=sha(pred.numpy().tobytes())
            records[condition]=r
            net.forward=default
            net.skip_mix.zero_()
        results[sid]=records
    path=folder/'control.json'
    path.write_text(json.dumps(results,allow_nan=False))
    return dict(digest=sha(path.read_bytes()),maps=len(results),params=len(net.parameter_schema),numbers=sum(p.numel() for p in net.parameters()))

def reload_cases(cfg,folder,args):
    """Independent CPU readback. Compare real AdamW moments and model displacement."""
    import math
    from .native_stage0_training import optimizer_check,adamw_pair,modes,restore_rng
    from .native_stage0_inheritance_v32 import load_exact
    from .native_rgb_conditional_texture_cpu import build_conditional_texture_discriminator
    from .native_stage0_joint_data_v32 import need
    terminal,base=args
    job=json.loads(read(terminal))['body']
    ticket=json.loads(read(job['ticket']))['body']
    plan=ticket['args'][1]
    need(job['cleanup'] and job['D']==job['G']==3 and ticket['args'][3]==base,'settlement')
    initial=torch.load(io.BytesIO(read(base)),weights_only=True,map_location='cpu')
    src=Release(cfg['source'],plan=plan,engineering=True)
    need(initial['step']==0 and initial['parent'] is None and initial['windowCursor']==0,'zero')
    batch=src.load(src.at(1)['sampleId'],index=1)
    need(len(batch[2])==2 and len(set(z['meta']['role'] for z in batch[2]))==1,'same-class case')
    rows=[]
    for case in job['result']['summary']['cases']:
        state=torch.load(io.BytesIO(read(case['checkpoint'])),weights_only=True,map_location='cpu')
        report=json.loads(read(case['evidence']))
        need(state['ticket']==job['ticket']['sha256'] and state['program']==ticket['files'] and
             state['labels']==src.catalog.sha and state['cursor']==src.at(1) and state['step']==state['d']==state['g']==1
             and state['tokens']==[x['meta']['token'] for x in report['windows']] and state['plan']==plan
             and state['parent']==base and state['windowCursor']==case['count'] and state['engineering'],'foreign state')
        if case['count']==2:
            need(state['tokens']==[src.token(v) for v in src.entries(0,src.at(0)['sampleId'],1)] and
                 not set(state['tokens']).intersection(batch[0]['windowManifest']),'window cursor')
        restore_rng(state['rng'])
        nets=(Renderer(src.order,cfg['math']),build_conditional_texture_discriminator())
        opts=adamw_pair(*nets)
        need(modes(nets)==state['modes'],'mode drift')
        vectors=[]
        for j,(net,opt) in enumerate(zip(nets,opts,strict=True)):
            load_exact(net,state['models'][j])
            opt.load_state_dict(state['optimizers'][j])
            optimizer_check(opt,net,1)
            moments=[]
            displacement=[]
            for k,v in net.named_parameters():
                delta=(v.double()-initial['models'][j][k].double()).flatten()
                grad=opt.state[v]['exp_avg'].double().flatten()/(1-opt.param_groups[0]['betas'][0])
                displacement.append(delta)
                moments.append(grad)
                if j==0:
                    actual,expected=report['motion'][k][:2]
                    need(math.isclose(float(grad.norm()),expected,abs_tol=1e-6,rel_tol=1e-5) and
                         math.isclose(float(delta.norm()),actual,abs_tol=1e-6,rel_tol=1e-5),'optimizer input or motion drift')
            vectors.append((torch.cat(moments),torch.cat(displacement)))
        if not rows:control=vectors
        need(all(torch.equal(x,y) for x,y in zip(vectors[1],control[1],strict=True)),'D depends on windows')
        difference,move=[float((x-y).norm()) for x,y in zip(vectors[0],control[0],strict=True)]
        need(math.isclose(difference,case['change'],abs_tol=1e-6,rel_tol=1e-5) and
             (case['count']==1 or move>0),'extra update did not reach AdamW')
        model=nets[0].eval()
        rows.append(dict(count=case['count'],inputDelta=difference,displacementDelta=move,skipMix=float(model.skip_mix),
            cursor=state['cursor'],nextWindows=batch[0]['windowManifest'],motion=float(vectors[0][1].norm())))
    out=dict(rows=rows,terminal=terminal,base=base,plan=plan,sameRole=[v['meta'] for v in batch[2]])
    path=folder/'reload.json'
    path.write_text(json.dumps(out,allow_nan=False))
    return dict(digest=sha(path.read_bytes()),rows=[(r['inputDelta'],r['displacementDelta']) for r in rows])
