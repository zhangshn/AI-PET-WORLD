"""Independent four-term differentiation. One protected direction per typed head."""
import math
import torch
import torch.nn.functional as F

from .native_stage0_joint_data_v31 import need, NativeStageGeometry
from .native_rgb_object_support_structure_device_v1 import train_object_support_structure_candidate_objective
from .isolated_rock_background_proxy_v1 import targets, auxiliary_loss
from .native_rgb_conditional_texture_cpu import discriminator_train_objective
from .object_head_core_priority_update_v24_cpu import PROJECTION_ROUNDOFF_MULTIPLIER
from .native_stage0_training import optimizer_check


def scalar(x):
    v = float(x.detach())
    need(math.isfinite(v), 'nonfinite measurement')
    return v


def luma(im):
    return (im*im.new_tensor([.2126,.7152,.0722])[:,None,None]).sum(0)


def paired(x,mask,d,axis,other=None):
    i,j = (slice(None,-d),slice(d,None))
    a,b = x.transpose(0,axis),mask.transpose(0,axis)
    keep = b[i] & b[j]
    if other is not None:
        o = other.transpose(0,axis)
        keep = (b[i]&o[j]) | (b[j]&o[i])
    return (a[j]-a[i])[keep]


def amplitude(x):
    return torch.linalg.vector_norm(x)/math.sqrt(x.numel())


def mean(values):
    return torch.stack(values).mean()


def structure(x,t,annotations,valid):
    """Masks below are reviewed visible pixels, never a rectangular instance proxy."""
    u,v = luma(x),luma(t)
    terms, report = [],{}
    for key, labels in annotations.items():
        body,bg = (labels[k].to(x.device)&valid for k in ('body','background'))
        need(not (body&bg).any(), 'ambiguous foreground')
        core = ~F.max_pool2d((~body).float()[None],3,1,1)[0].bool()
        core[[0,-1],:] = False
        core[:,[0,-1]] = False
        out = dict(body=int(body.sum()), interior=int(core.sum()), background=int(bg.sum()), scales={})
        report[str(key)] = out
        item = []
        for d in (1,2,4):
            ins = core
            if d>1:
                ins = core.clone()
                # Only adjacent paths entirely inside the body contribute.
                ins = ~F.max_pool2d((~ins).float()[None],d+1,1,d//2)[0].bool()
            def sets(im):
                return [paired(im,ins,d,i) for i in (1,0)]
            gx,gt = sets(u), sets(v)
            a,b = map(torch.cat,(gx,gt))
            # Signed inward boundary normal and independently reviewed exterior edges.
            boundary = body & ~core
            c,e = [torch.cat([paired(z,body,d,i,bg) for i in (1,0)]+
                             [paired(z,boundary,d,i,core) for i in (1,0)]) for z in (u,v)]
            row = dict(horizontal=gx[0].numel(), vertical=gx[1].numel(), contour=c.numel())
            out['scales'][str(d)] = row
            values = []
            if len(c):
                error = (c-e).abs().mean()
                row['edgeMae'] = scalar(error)
                values.append(error)
            else:
                row['edgeUnavailable']='no reviewed boundary pairs'
            if len(a):
                rms, target = amplitude(a),amplitude(b)
                direction = mean([(h-k).abs().mean() for h,k in zip(gx,gt) if len(h)])
                row.update(rms=scalar(rms),targetRms=scalar(target),signedMae=scalar(direction))
                values.extend([(rms-target).abs(),direction])
                ac,bc = a-a.mean(),b-b.mean()
                if len(a)>=3 and min(scalar(amplitude(ac)),scalar(amplitude(bc)))>1e-7:
                    corr = (ac*bc).mean()/(amplitude(ac)*amplitude(bc))
                    row['correlation']=scalar(corr)
                    values.append(target.detach()*(1-corr))
                else:
                    row['correlationUnavailable']='variance or sample count insufficient'
            else:
                row['interiorUnavailable']='no interior pairs'
            if values:
                item.append(mean(values))
        if item:
            terms.append(mean(item))
    return (mean(terms) if terms else None),report


def fidelity(x,t,area):
    if not area.any():
        return None,{'reason':'empty region'}
    err = luma(x)-luma(t)
    color = (x-t).abs()[:,area].mean()
    values = [color]
    report = dict(pixels=int(area.sum()),rgb=scalar(color))
    for axis in (0,1):
        g = paired(err,area,1,axis)
        if g.numel():
            values.append(g.abs().mean())
            report['vertical' if axis==0 else 'horizontal']=scalar(values[-1])
        # Compare the mean residual in each sampling phase to the area mean.
        for d in (2,4,8):
            a = err.transpose(0,axis).reshape(-1,d,err.transpose(0,axis).size(1))
            m = area.transpose(0,axis).reshape_as(a)
            counts = m.sum((0,2))
            if int(counts.min())>=2:
                phase = (a*m).sum((0,2))/counts
                period = amplitude(phase-err[area].mean())
                values.append(period)
                report[f'phase{axis}/{d}']=scalar(period)
    return mean(values),report


def additions(pred,ev,sample,order,*,hd):
    image = sample['image'].to(pred.device)
    x = pred[0]
    valid = sample['valid'].to(x.device) if hd else ~sample['overlap'].to(x.device)
    masks = sample['masks']
    structure_term,stats = structure(x,image,masks,valid)
    own = ev['visibleObjectSupportMasks']
    foot = own['object_footprints'][0,0]
    union = torch.stack([m[0,0] for m in own.values()]).any(0)
    cond = (sample['inputs']['ground'] if hd else sample['conditions']).to(x.device)
    road = cond[order.index('terrain_path_ground')].bool()
    water = cond[order.index('terrain_water')].bool()
    reliable = torch.zeros_like(valid)
    for label in masks.values():
        reliable |= label['background'].to(x.device)
    others = valid & ~union & ~road & ~water
    regions = dict(legalExterior=valid & union & ~foot,road=valid & road,water=valid & water,
                   unassigned=others & ~reliable,reviewedGround=others & reliable)
    reports = {}
    for name,mask in regions.items():
        reports[name] = dict(pixels=int(mask.sum()), mae=scalar((x-image).abs()[:,mask].mean()) if mask.any() else None)
    # Outside support, only the final composite receives unlabelled image loss.
    # Direct terrain targets require positive review, never just absence of a footprint.
    bg,bgstats = fidelity(ev['terrainRgb'][0],image,regions['reviewedGround'])
    residual,rstats = fidelity(x,image,valid if hd else others)
    terms = [term for term in (bg,residual) if term is not None]
    if hd:
        need(valid.any(),'no native valid area')
        terms.append((x-image).abs()[:,valid].mean())
    return structure_term, mean(terms) if terms else None, dict(instances=stats, regions=reports,
            terrain=bgstats, spatial=rstats, structure=None if structure_term is None else scalar(structure_term))


def gradients(net, objectives, *, hd):
    params = list(net.parameters())
    rows, unused = [],[]
    for j,y in enumerate(objectives):
        need(y.ndim==0 and torch.isfinite(y) and y.requires_grad, 'invalid objective')
        g = torch.autograd.grad(y,params,retain_graph=j+1<len(objectives),allow_unused=True)
        unused.append([i for i,t in enumerate(g) if t is None])
        vectors=[t.detach().cpu() if t is not None else torch.zeros_like(p,device='cpu') for p,t in zip(params,g,strict=True)]
        need(all(t.dtype==torch.float32 and t.shape==p.shape and torch.isfinite(t).all() for t,p in zip(vectors,params,strict=True)),
             'bad gradient vector')
        rows.append(vectors)
    need(len(rows)==(2 if hd else 5) and len(params)==111,'independent gradient groups')
    return rows,unused


def differentiation(net,critic,sample,scene,weights,hd=False):
    out,ev = net(scene)
    detail, fidelity_loss, report = additions(out,ev,sample,net.order,hd=hd)
    report['calls'] = ev['calls']
    report['rgbMae'] = scalar((out[0]-sample['image'].to(out.device)).abs().mean())
    if hd:
        # Local objective belongs entirely to support. Two independent backward passes.
        need(fidelity_loss is not None, 'missing HD supervision')
        local = weights['hdImage'] * fidelity_loss
        if detail is not None:
            local = local + weights['hdInstance'] * detail
        objectives = [local,local]
    else:
        geom = NativeStageGeometry(0)
        _,parts = train_object_support_structure_candidate_objective(
            critic,out,sample,sample['objectInstanceTable'],net.order,geometry=geom)
        device_sample = {**sample, 'image':sample['image'].to(out.device), 'conditions':sample['conditions'].to(out.device)}
        target,mask,records = targets(device_sample,net.order,ev,geometry=geom)
        proxy = auxiliary_loss(ev['terrainRgb'],target,mask,geometry=geom)
        structured = parts['v21UnchangedTotal'] + proxy
        whole,core,support = (parts[k] for k in ('wholeFrameFidelity','objectCoreRgbWeighted','objectSupportStructureWeighted'))
        if fidelity_loss is not None:
            structured = structured + weights['background']*fidelity_loss
        if detail is not None:
            support = support + weights['instance']*detail
        objectives = [((structured+whole)+core)+support,structured,whole,core,support]
        report.update(proxy=records, originalSupport=scalar(parts['objectSupportStructureWeighted']))
    gs,unused = gradients(net,objectives,hd=hd)
    report.update(losses=[scalar(y) for y in objectives],unused=unused)
    need(all(v>1 for k,v in ev['calls'].items() if k in ('stem','down_1','down_2','bottleneck','decode_3','decode_2','decode_1','appearance','detail','decoder')), 'inactive recomputation')
    return gs, report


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
        need(len(ids)==(5 if key in net.detail_heads else 4), 'role ownership')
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


def apply(net, opt, gs, step, name, log):
    opt.zero_grad(set_to_none=True)
    for p,g in zip(net.parameters(), gs, strict=True):
        need(p.dtype==g.dtype==torch.float32 and p.shape==g.shape and torch.isfinite(g).all(),'optimizer carrier')
        p.grad=g.to(p.device)
    log(name,'intent')
    opt.step()
    if next(net.parameters()).is_cuda:
        torch.cuda.synchronize()
    log(name,'applied')
    optimizer_check(opt,net,step)
    need(all(torch.isfinite(p).all() for p in net.parameters()),'parameter integrity')
    opt.zero_grad(set_to_none=True)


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
        full,a = differentiation(g,d,sample,scene,weights)
        point('full')
        high,b = differentiation(g,d,local,local['inputs'],weights,hd=True)
        point('native')
    finally:
        d.requires_grad_(True)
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
    return dict(d=disc,g=a['losses'][0]+b['losses'][0],full=a,hd=b,window=local['meta'],**stats)
