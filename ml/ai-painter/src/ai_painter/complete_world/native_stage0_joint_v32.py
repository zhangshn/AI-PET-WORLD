"""V32. Float32 forward operands, FP64 adjoints. Never accepts RGB targets."""
from collections import Counter

import torch
from torch import nn
import torch.nn.functional as F
from torch.utils.checkpoint import checkpoint

from .native_stage0_joint_data_v31 import need, region, NativeStageGeometry
from .native_rgb_complete_support_partition_v23_cpu import ROLES
from .native_rgb_structured_object_cpu_v17 import OBJECT_KINDS, TERRAIN_ROLES
from .object_feature_aggregation_v26_v2_cpu import deterministic_index_add_backend
from .terrain_ecology_native_recomputed_stage_v1 import build_fresh_terrain_ecology_native_recomputed_stage


class FP32(torch.autograd.Function):
    """Only the carrier is double. Keep adjoints unrounded between shared operations."""
    @staticmethod
    def forward(ctx, op, *args):
        ctx.op = op
        ctx.save_for_backward(*args)
        return op(*(a.float() for a in args)).double()

    @staticmethod
    def backward(ctx, grad):
        with torch.enable_grad():
            args = [a.detach().double().requires_grad_() for a in ctx.saved_tensors]
            y = ctx.op(*args)
            dx = torch.autograd.grad(y, args, grad)
        return None, *dx


class Conv(torch.autograd.Function):
    @staticmethod
    def forward(ctx, x, w, b):
        ctx.save_for_backward(x, w)
        ctx.has_bias = b is not None
        return F.conv2d(x.float(), w.float(), b, padding=w.shape[-1]//2).double()

    @staticmethod
    def backward(ctx, dy):
        x,w = ctx.saved_tensors
        weight = w.double()
        r = w.shape[-1]//2
        # Bound the contraction by one kernel tap and at most 2048 positions.
        # The image-to-columns tensor is never formed, even during recomputation.
        xp = F.pad(x.double(), (r,r,r,r))
        dp = torch.zeros_like(xp) if ctx.needs_input_grad[0] else None
        dw = torch.zeros_like(weight)
        n, _, h, width = dy.shape
        step = max(1,2048//(n*width))
        for y in range(0,h,step):
            end = min(y+step,h)
            out = dy[:,:,y:end].movedim(1,-1).reshape(-1,w.shape[0])
            for j in range(2*r+1):
                for i in range(2*r+1):
                    selection = (...,slice(j+y,j+end),slice(i,i+width))
                    tile = xp[selection].movedim(1,-1).reshape(-1,w.shape[1])
                    dw[:,:,j,i].addmm_(out.T, tile)
                    if dp is not None:
                        dp[selection].add_((out @ weight[:,:,j,i]).view(n,end-y,width,-1).movedim(-1,1))
        return (None if dp is None else dp[:,:,r:r+h,r:r+width], dw, dy.sum((0,2,3)) if ctx.has_bias else None)


def conv(layer, x):
    return Conv.apply(x, layer.weight, layer.bias)


def group(norm,x,w,b):
    return F.group_norm(x, norm.num_groups, w, b, norm.eps)


def layers(seq, x, add=None):
    for i,layer in enumerate(seq):
        if isinstance(layer, nn.GroupNorm):
            x = FP32.apply(lambda t,w,b,op=layer: group(op,t,w,b), x,layer.weight,layer.bias)
        elif isinstance(layer, nn.SiLU):
            x = FP32.apply(F.silu,x)
        else:
            x = conv(layer,x)
        if not i and add is not None:
            x = FP32.apply(torch.add,x,add)
    return x


def down(x):
    # Center at 2k+0.5 exactly like the original 2x pool. The filter is symmetric.
    for dim in (-1,-2):
        a = torch.cat((x.narrow(dim,1,1),x,x.narrow(dim,x.size(dim)-2,1)),dim)
        parts = [a.index_select(dim,torch.arange(i,x.size(dim)+i,2,device=x.device))
                 for i in range(4)]
        x = ((parts[0]+parts[3])+(parts[1]+parts[2])*3)*0.125
    return x


def detail_inputs(z, mask):
    valid = mask.sum((-1,-2),keepdim=True).clamp_min(1)
    mean = (z*mask).sum((-1,-2),keepdim=True)/valid
    def window(x):
        a = F.pad(x,(1,1,1,1))
        h,w = x.shape[-2:]
        return sum(a[...,y:y+h,x0:x0+w] for y in range(3) for x0 in range(3))
    near = window(z*mask)/window(mask).clamp_min(1)
    return torch.cat((z-mean,z-near),dim=1)*mask


def cat(*xs):
    return torch.cat(xs,dim=1)


def aggregate(patches, weights, locations, shape):
    h,w = shape
    c = patches.shape[1]
    with deterministic_index_add_backend():
        values = patches.movedim(1,0).reshape(c,-1).index_select(1,locations[0])
        mass = weights.reshape(1,-1).index_select(1,locations[0])
        flat = patches.new_zeros((c,h*w)).index_add(1,locations[1],values)
        count = patches.new_zeros((1,h*w)).index_add(1,locations[1],mass)
    return (flat / count.clamp_min(1)).view(1,c,h,w)


def placement(instances, ids, n, h,w, dev):
    y,x = torch.meshgrid(torch.arange(n),torch.arange(n),indexing='ij')
    yy = torch.stack([y+instances[i]['y'] for i in ids])
    xx = torch.stack([x+instances[i]['x'] for i in ids])
    keep = ((xx>=0)&(xx<w)&(yy>=0)&(yy<h)).flatten().nonzero().flatten()
    return keep.to(dev), (yy*w+xx).flatten()[keep].to(dev)



def aligned_skip(up,skip):
    """Limit phase-locked decoder gain relative to unpooled spatial evidence.
    Clipped ratio is computed per feature map, without spatial templates.
    A spatial DC path remains intact. Input and output centers stay aligned.
    """
    mean=up.mean((2,3),keepdim=True)
    residual=up-mean
    fine=skip-skip.mean((2,3),keepdim=True)
    a=residual.square().mean((1,2,3),keepdim=True)
    b=fine.square().mean((1,2,3),keepdim=True)
    gain=((b+1e-6)/(a+b+1e-6)).sqrt()
    return cat(mean+residual*gain,skip)

class Renderer(nn.Module):
    def __init__(self, order, spec):
        super().__init__()
        fresh = build_fresh_terrain_ecology_native_recomputed_stage(geometry=NativeStageGeometry(0),
                    condition_channel_order=order, capability=spec['backbone'])
        self.order = order
        self.core = fresh.core
        self.object_rgb_heads = fresh.object_rgb_heads
        self.terrain_ecology_projection = fresh.terrain_ecology_projection
        with torch.random.fork_rng(devices=[]):
            self.detail_heads = nn.ModuleDict({k:nn.Conv2d(16,3,1,bias=False) for k in spec['heads']})
            for head in self.detail_heads.values():
                nn.init.zeros_(head.weight)
        self.skip_mix = nn.Parameter(torch.zeros(()))
        params = tuple(self.parameters())
        need(set(spec['heads'])=={'object_rock','object_tree','object_vegetation'},'detail roles')
        need(all(tuple(h.weight.shape)==(3,16,1,1) and h.bias is None for h in self.detail_heads.values()),'detail identity')
        self.parameter_schema={n:tuple(p.shape) for n,p in self.named_parameters()}
        need(len(self.parameter_schema)==len(params) and len(set(id(p) for p in params))==len(params),'parameter ownership')

    def forward(self, scene, *, branch=True, antialias=True, balanced=True):
        need(set(scene)=={'ground','detail','season','ecology','instances','gates'}, 'generator input boundary')
        dev = next(self.parameters()).device
        def get(k):
            return scene[k][None].to(device=dev,dtype=torch.float64)
        core = self.core.core
        t = core.terrain
        stats = Counter()

        def block(name, fn, *args):
            def trace(*xs):
                stats[name] += 1
                return fn(*xs)
            if torch.is_grad_enabled():
                return checkpoint(trace,*args,use_reentrant=False)
            return trace(*args)

        raw,basis,eco,season = get('ground'),get('detail'),get('ecology'),get('season')
        h,w = raw.shape[-2:]
        need((h,w) in ((192,256),(128,128)), 'canvas size')
        bias = FP32.apply(F.linear,eco,self.terrain_ecology_projection.weight)[:,:,None,None]
        a = block('stem', lambda u,v: layers(t.base_stem.layers,u,v),cat(raw[:,t.base_indices],basis),bias)
        def pool(name,x):
            reducer = down if antialias else lambda a: F.avg_pool2d(a,2)
            return block(name, lambda u: layers(getattr(t,name).layers,FP32.apply(reducer,u)), x)
        def decode(name,x,skip):
            def up(u):
                return F.interpolate(u,scale_factor=2,mode='bilinear',align_corners=False)
            def fuse(u,v):
                lifted=FP32.apply(up,u)
                code=cat(lifted,v)
                if balanced:
                    correction=FP32.apply(aligned_skip,lifted,v)-code
                    code=code+torch.tanh(self.skip_mix.double())*correction
                return layers(getattr(t,name).layers,code)
            return block(name,fuse,x,skip)
        b = pool('down_1',a)
        c = pool('down_2',b)
        d = pool('bottleneck',c)
        z = decode('decode_1',decode('decode_2',decode('decode_3',d,c),b),a)
        feat = block('detail', lambda u: layers(t.full_resolution_detail.layers,u),cat(z,basis))
        masks = [raw[:,[self.order.index(k)]] for k in TERRAIN_ROLES]
        roles = [block('terrain/'+k,lambda u,v,k=k:layers(t.responsibility_heads[k],cat(u,v))*v,feat,m)
                 for k,m in zip(TERRAIN_ROLES,masks,strict=True)]
        def ground_rgb(u):
            decoder = cat(u,*roles,torch.zeros_like(u[:,:32]),*masks,torch.zeros_like(u[:,:4]))
            return FP32.apply(torch.sigmoid,layers(core.final_rgb_decoder.base.layers,decoder))
        ground = block('decoder',ground_rgb,feat)

        rows = scene['instances']
        gates = {k:m[None,None].to(dev) for k,m in scene['gates'].items()}
        features, high, diagnostics = {},{},{}
        if rows:
            n = rows[0]['facts'].shape[-1]
            yy,xx = torch.meshgrid(*([torch.linspace(-1,1,n,device=dev)]*2),indexing='ij')
            def tile(v):
                return v[:,:,None,None].expand(len(rows),-1,n,n)
            def stack(k):
                return torch.stack([r[k] for r in rows]).to(dev,dtype=torch.float64)
            kinds = feat.new_tensor([[float(k==r['kind']) for k in OBJECT_KINDS] for r in rows])
            patches = torch.cat([region(feat,r['y'],r['x'],n) for r in rows])
            support, legal = stack('support'),stack('legal')
            inputs = cat(stack('facts'),support,torch.stack((xx,yy))[None].expand(len(rows),-1,-1,-1),patches,tile(kinds))
            app = core.appearance.base.layers
            def appearance(u):
                s = conv(app[0].season_branch,tile(season))
                e = conv(app[0].ecology_branch,tile(eco))
                pre = layers(app,u,FP32.apply(torch.add,s,e))
                return FP32.apply(torch.tanh,pre)*support
            output = block('appearance',appearance,inputs)

            def collect(ids, values, weights):
                loc = placement(rows,ids,n,h,w,dev)
                return FP32.apply(lambda u,m:aggregate(u,m,loc,(h,w)), values,weights)

            all_features = collect(list(range(len(rows))),output,support)
            for k in self.object_rgb_heads:
                ids = [i for i,r in enumerate(rows) if r['role']==k]
                if not ids:
                    continue
                idx = torch.tensor(ids,device=dev)
                vals = output.index_select(0,idx)
                features[k] = collect(ids,vals,support.index_select(0,idx))
                if k in self.detail_heads and branch:
                    active = legal.index_select(0,idx)
                    code = block('code/'+k,lambda u,m:FP32.apply(detail_inputs,u,m),vals,active)
                    readout = conv(self.detail_heads[k],code)*active
                    high[k] = collect(ids,readout,active)
                    diagnostics[k] = (ids,code.detach().float(),readout.detach().float(),active.bool())
        else:
            all_features = feat.new_zeros((1,8,h,w))
        foot = gates['object_footprints'].double()
        features['object_footprints'] = conv(core.footprint_head,cat(all_features,foot))*foot
        residual = torch.zeros_like(ground)
        typed = {}
        for k in ROLES:
            f = features.get(k,feat.new_zeros((1,8,h,w)))
            pre = block('rgb/'+k,lambda u,k=k:layers(self.object_rgb_heads[k],u),f)
            if k in high:
                pre = FP32.apply(torch.add,pre,high[k])
            typed[k] = FP32.apply(torch.tanh,pre)*gates[k]
            residual = FP32.apply(torch.add,residual,typed[k])
        rgb = FP32.apply(lambda a,b:torch.sigmoid(torch.logit(a.clamp(1e-5,1-1e-5))+b),ground,residual).float()
        need(torch.isfinite(rgb).all(),'nonfinite generator output')
        return rgb,dict(visibleObjectSupportMasks=gates, terrainRgb=ground.float(), diagnostics=diagnostics,
                        headRgb={k:z.detach().float() for k,z in typed.items()}, calls=stats,
                        terrainResponsibilityFeatures=dict(zip(TERRAIN_ROLES,roles,strict=True)),
                        responsibilityFeatures={k:features.get(k,feat.new_zeros((1,8,h,w))) for k in ROLES})
