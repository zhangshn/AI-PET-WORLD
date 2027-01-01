"""V32. Five differentiated objectives. Probes are not optimizer inputs."""
import math
import torch
from .native_stage0_joint_update_v31 import (need, luma, scalar, paired, mean, amplitude, fidelity, apply,
    discriminator_train_objective, NativeStageGeometry, PROJECTION_ROUNDOFF_MULTIPLIER,
    train_object_support_structure_candidate_objective)
from .native_stage0_supervision_v32 import boundary_pairs
from torch.nn import functional as F

def paths(core,d,axis):
    m=core.transpose(axis,0)
    return m.unfold(0,d+1,1).all(-1)

def internal(x,target,masks,valid):
    geometry=valid
    valid=valid&~(masks['other']|masks['shadow']|masks['uncertain']).to(x.device)
    body=masks['body'].to(x.device)&valid
    bg=masks['background'].to(x.device)&valid
    need(not (body&bg).any(),'ambiguous boundary')
    core=~F.max_pool2d((~body).float()[None],3,1,1)[0].bool()
    core[[0,-1],:]=False
    core[:,[0,-1]]=False
    u,v=luma(x),luma(target)
    terms={}
    report=dict(body=int(body.sum()),background=int(bg.sum()),interior=int(core.sum()),scales={})
    for d in (1,2,4):
        def differences(z):
            return [(a[d:]-a[:-d])[paths(core,d,axis)] for axis in (1,0) for a in (z.transpose(0,axis),)]
        gx,gt=differences(u),differences(v)
        a,b=map(torch.cat,(gx,gt))
        out=report['scales'][str(d)]=dict(horizontal=gx[0].numel(),vertical=gx[1].numel(),contour=0)
        if d==1:
            edges=boundary_pairs({k:z.cpu().numpy() for k,z in masks.items()},geometry.cpu().numpy())
            out['boundary']={k:len(p) for k,p in edges.items()}
            out['contour']=sum(out['boundary'].values())
            losses=[]
            for name,p in edges.items():
                if not len(p):continue
                i,j=torch.as_tensor(p.T,device=x.device)
                def slope(z):return z.flatten()[j]-z.flatten()[i]
                loss=(slope(u)-slope(v)).abs().mean()
                losses.append(loss)
                out[name+'Mae']=scalar(loss)
            if losses:
                terms['contour']=mean(losses)
                out['edgeMae']=scalar(terms['contour'])
        if len(a):
            rms,target_rms=amplitude(a),amplitude(b)
            directional={name:(h-k).abs().mean() for name,h,k in zip(('horizontal','vertical'),gx,gt,strict=True) if len(h)}
            out.update(rms=scalar(rms),targetRms=scalar(target_rms),signedMae=scalar(mean(list(directional.values()))),
                signed={k:scalar(val) for k,val in directional.items()})
            if d==1:
                out['targetVariance']=scalar(b.var(unbiased=False))
                terms.update(directional)
                terms['amplitude']=(rms-target_rms).abs()
                ac,bc=a-a.mean(),b-b.mean()
                if len(a)>=3 and min(scalar(amplitude(ac)),scalar(amplitude(bc)))>1e-7:
                    corr=(ac*bc).mean()/(amplitude(ac)*amplitude(bc))
                    terms['correlation']=target_rms.detach()*(1-corr)
                    out['correlation']=scalar(corr)
                else:
                    out['correlationUnavailable']='near constant or too few adjacent pairs'
            else:
                terms.setdefault('coarse',[]).append(mean([*directional.values(),(rms-target_rms).abs()]))
    if 'coarse' in terms:terms['multiscale']=mean(terms.pop('coarse'))
    return terms,report

def additions(pred,ev,sample,order,*,hd):
    x=pred[0]
    im=sample['image'].to(x.device)
    valid=sample['valid'].to(x.device) if hd else ~sample['overlap'].to(x.device)
    instances={};losses={}
    for key,labels in sample['masks'].items():
        terms,stats=internal(x,im,labels,sample['geometry'].to(x.device) if hd else valid)
        instances[str(key)]=stats
        for name,t in terms.items():losses.setdefault(name,[]).append(t)
    components={k:mean(v) for k,v in losses.items()}
    union=torch.stack([m[0,0] for m in ev['visibleObjectSupportMasks'].values()]).any(0)
    if hd:
        item=next(iter(sample['masks'].values()))
        region=valid&item['body'].to(x.device)
        out=next(iter(instances.values()))
        n=out['scales']['1']
        need(out['interior']>=16 and n['horizontal']+n['vertical']>=16 and n['targetRms']>0 and n['targetVariance']>0,'hd supervision empty')
        fidelity_loss=(x-im).abs()[:,region].mean()
        spatial=dict(pixels=int(region.sum()),rgb=scalar(fidelity_loss))
    else:
        region=sample['groundReview'].to(x.device)&~union&valid
        need(region.any(),'trusted background unavailable')
        fidelity_loss,spatial=fidelity(ev['terrainRgb'][0],im,region)
    mae=scalar((x-im).abs().mean())
    report=dict(instances=instances,regions={'body' if hd else 'reviewedGround':dict(pixels=int(region.sum()),mae=scalar((x-im).abs()[:,region].mean()))},
                terrain={} if hd else spatial,spatial=spatial,rgbMae=mae,
                structure=scalar(mean(list(components.values()))) if components else None)
    return components,fidelity_loss,report

def gradients(net, objectives):
    params=list(net.parameters())
    need(net.parameter_schema=={k:tuple(v.shape) for k,v in net.named_parameters()},'changed parameter contract')
    rows=[];unused=[]
    for j,y in enumerate(objectives):
        need(y.ndim==0 and torch.isfinite(y) and y.requires_grad,'objective')
        g=torch.autograd.grad(y,params,retain_graph=j+1<len(objectives),allow_unused=True)
        unused.append([i for i,t in enumerate(g) if t is None])
        row=[t.detach().cpu() if t is not None else torch.zeros_like(p,device='cpu') for t,p in zip(g,params,strict=True)]
        need(all(t.dtype==torch.float32 and t.shape==p.shape and torch.isfinite(t).all() for t,p in zip(row,params,strict=True)),'invalid derivative')
        rows.append(row)
    return rows,unused

def differentiation(net,critic,sample,scene,weights,hd=False):
    out,ev=net(scene)
    terms,image,report=additions(out,ev,sample,net.order,hd=hd)
    report['calls']=ev['calls']
    if hd:
        need('amplitude' in terms and ('horizontal' in terms or 'vertical' in terms),'missing structure')
        probes={k:weights[k]*v for k,v in terms.items()}
        structure=sum(probes.values())
        probes['hdImage']=weights['hdImage']*image
        # The two VJPs are independent copies for the global total and support component.
        objectives=[structure+probes['hdImage'],sum(probes.values())]
    else:
        _,parts=train_object_support_structure_candidate_objective(
          critic,out,sample,sample['objectInstanceTable'],net.order,geometry=NativeStageGeometry(0))
        probes={'background':weights['background']*image}
        structured=parts['v21UnchangedTotal']+probes['background']
        whole,core,support=(parts[k] for k in ('wholeFrameFidelity','objectCoreRgbWeighted','objectSupportStructureWeighted'))
        if terms:support=support+weights['instance']*mean(list(terms.values()))
        objectives=[((structured+whole)+core)+support,structured,whole,core,support]
        report.update(originalSupport=scalar(parts['objectSupportStructureWeighted']))
    rows,unused=gradients(net,objectives+list(probes.values()))
    need(all(v>1 for k,v in ev['calls'].items() if k in ('stem','down_1','down_2','bottleneck','decode_3','decode_2','decode_1','appearance','detail','decoder')),'inactive recomputation')
    report.update(losses=[scalar(y) for y in objectives],unused=unused,components={k:scalar(t) for k,t in probes.items()},weights=weights)
    return rows[:len(objectives)],report,dict(zip(probes,rows[len(objectives):],strict=True))

def probe_stats(net,parts,raw,proposal,full,role,delta=None):
    by_name=list(dict(net.named_parameters()))
    def group(n):
        if n.startswith('object_rgb_heads.'+role+'.'):return 'typed'
        if n.startswith('detail_heads.'+role+'.'):return 'detail'
        if '.appearance.' in n:return 'encoder'
        if 'terrain' in n or 'final_rgb_decoder' in n:return 'terrain'
        return 'other'
    groups={k:[i for i,n in enumerate(by_name) if group(n)==k] for k in ('typed','detail','encoder','terrain','other')}
    groups['shared']=[i for i,n in enumerate(by_name) if any(k in n for k in ('.base_stem.','.full_resolution_detail.','.decode_1.'))]
    need(all(groups[k] for k in ('typed','detail','encoder','terrain','shared')),'unmapped branch')
    def dots(g,h):
        return [scalar(torch.dot(a.double().flatten(),b.double().flatten())) for a,b in zip(g,h,strict=True)]
    def combine(g):
        return [sum(x) for x in zip(*g,strict=True)]
    struct=combine([v for k,v in parts.items() if k not in ('background','hdImage')])
    def measure(g):
        mass=dots(g,g)
        t=dict(norm=math.sqrt(sum(mass)),arrivals={k:math.sqrt(sum(mass[i] for i in indices)) for k,indices in groups.items()})
        for name,b in [('before',raw),('after',proposal),('vsFull',full),('vsGround',parts['background']),('vsHdRgb',parts['hdImage']),('motion',delta)]:
            if b is None:continue
            scores=dots(g,b)
            t[name]=dict(total=sum(scores),**{k:sum(scores[i] for i in ids) for k,ids in groups.items()})
        return t
    return {k:measure(v) for k,v in dict(parts,structure=struct).items()}

def merge(net,rows,local,fault):
    names = list(dict(net.named_parameters()))
    for j,idx in enumerate((0,4)):
        rows[idx] = [a+b for a,b in zip(rows[idx],local[j],strict=True)]
    raw,s,w,c,t = rows
    proposed = list(raw)
    failed = {}
    norms = {}
    for i,name in enumerate(names):
        expected = ((s[i]+w[i])+c[i])+t[i]
        if not torch.isfinite(expected).all() or not torch.isfinite(raw[i]).all() or not torch.isclose(
                raw[i],expected,atol=1e-6,rtol=1e-5).all():
            failed[name] = float((raw[i]-expected).abs().max())
        norms[name]=[scalar(torch.linalg.vector_norm(g[i].double())) for g in (*rows,local[1])]
    if failed:
        fault(dict(differences=failed,gradients=rows,local=local))
        raise ArithmeticError(str(failed))
    projection = {}
    for key in net.object_rgb_heads:
        ids=[i for i,n in enumerate(names) if n.startswith(('object_rgb_heads.'+key+'.','detail_heads.'+key+'.'))]
        need(len(ids)==len(list(net.object_rgb_heads[key].parameters()))+(len(list(net.detail_heads[key].parameters())) if key in net.detail_heads else 0),'role ownership')
        def flat(gs):
            return torch.cat([gs[i].flatten() for i in ids])
        anchor,other = (flat(c)+flat(t)).double(),(flat(w)+flat(s)).double()
        q,d = float(anchor@anchor),float(anchor@other)
        need(math.isfinite(q) and math.isfinite(d), 'priority dot')
        info = dict(q=q,d=d,ids=ids)
        if q>0 and d<0:
            projected = other-(d/q)*anchor
            residual = abs(float(anchor@projected.float().double()))
            bound = scalar(PROJECTION_ROUNDOFF_MULTIPLIER*torch.finfo(torch.float32).eps*anchor.norm()*projected.norm())
            need(residual<=bound, 'roundoff bound')
            values = (flat(raw).double()-(d/q)*anchor).float()
            for i,x in zip(ids,values.split([raw[j].numel() for j in ids]),strict=True):
                proposed[i]=x.reshape_as(raw[i])
            info.update(coefficient=d/q,residual=residual,bound=bound)
        info['after']=scalar(anchor@flat(proposed).double())
        projection[key]=info
    return proposed, dict(norms=norms,projection=projection)


def pair(nets,opts,batch,step,weights,log,fault,point,*,dry=False):
    g,d = nets
    sample,scene,local = batch
    with torch.no_grad():
        pred,_ = g(scene)
    loss,_ = discriminator_train_objective(d,pred,sample,geometry=NativeStageGeometry(0))
    disc = scalar(loss)
    grads = torch.autograd.grad(loss,list(d.parameters()))
    need(all(torch.isfinite(x).all() for x in grads),'critic derivative')
    if not dry:
        apply(d,opts[1],grads,step,'D',log)
    del loss,pred,grads,_
    point('discriminator')
    d.requires_grad_(False)
    try:
        full,a,cold = differentiation(g,d,sample,scene,weights)
        point('full')
        high,b,native = differentiation(g,d,local,local['inputs'],weights,hd=True)
        point('native')
    finally:
        d.requires_grad_(True)
    whole=list(full[0])
    result,stats = merge(g,full,high,fault)
    if not dry:
        before = [p.detach().cpu().clone() for p in g.parameters()]
        apply(g,opts[0],result,step,'G',log)
        stats['motion']={}
        for i,(key,p) in enumerate(g.named_parameters()):
            delta=(p.detach().cpu()-before[i]).double().flatten()
            stats['motion'][key]=[scalar(delta.norm()), scalar(result[i].double().norm()),
                                 scalar(delta@full[4][i].flatten().double()),scalar(delta@high[1][i].flatten().double())]
        point('optimizer')
    delta=None
    if not dry:
        delta=[p.detach().cpu().double()-v.double() for p,v in zip(g.parameters(),before,strict=True)]
        with torch.no_grad():
            pred,ev=g(local['inputs'])
            _,_,after=additions(pred,ev,local,g.order,hd=True)
            stats['afterHd']=after
    stats['independent']=probe_stats(g,dict(cold,**native),full[0],result,whole,local['meta']['role'],delta)
    independent=stats['independent']['structure']
    stats['gradient']=independent['norm']>0 and any(independent['arrivals'][k]>0 for k in ('typed','detail','encoder'))
    stats['retained']=independent['after']['total']>0
    return dict(d=disc,g=a['losses'][0]+b['losses'][0],full=a,hd=b,window=local['meta'],**stats)
