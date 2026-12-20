"""Train-only 164 context windows. The renderer accepts geometry and regimes only."""
import hashlib
import numpy as np
import torch
from torch.nn import functional as F
from .native_stage_geometry_v1 import NativeStageGeometry
from .native_rgb_structured_object_cpu_v17 import OBJECT_DEPENDENT_GROUND_CHANNELS, OBJECT_KINDS, TERRAIN_ROLES
from .object_feature_aggregation_v26_v2_cpu import validate_bound_object_views
from .native_rgb_complete_support_partition_v23_cpu import complete_typed_support_partition, TYPED_ROLES
from .terrain_ecology_native_recomputed_stage_v1 import terrain_contrast_basis

WINDOWS = {"001": (92,280), "002": (144,60), "009": (68,228), "011": (168,328),
           "036": (184,436), "037": (272,488), "038": (364,492)}
FIT = ("002","036","038")
SIDE = 128
HALO = 12


def require(value, message):
    if not value:
        raise ValueError(message)


def sha(x):
    return hashlib.sha256(x.contiguous().numpy().tobytes()).hexdigest()


def native_inputs(x, table, channels, season, ecology):
    """Work in integer source coordinates. No reference/visibility dependency."""
    geom = NativeStageGeometry(2)
    views = validate_bound_object_views(x, table, channels, geometry=geom)
    occupied = torch.zeros(x.shape[1:],dtype=torch.int16)
    coverage = {k:torch.zeros_like(occupied,dtype=torch.bool) for k in TYPED_ROLES}
    selected = {}
    def place(v, local):
        y,x0 = v.top,v.left
        out = torch.zeros_like(occupied,dtype=torch.bool)
        out[max(y,0):y+SIDE,max(x0,0):x0+SIDE] = local[0,max(-y,0):min(SIDE,768-y),max(-x0,0):min(SIDE,1024-x0)].bool()
        return out
    for v,a in zip(views,table,strict=True):
        key = a["objectId"].split(":")[-1]
        support = place(v,v.support_mask)
        coverage[v.role] |= support
        occupied += support
        if key in WINDOWS:
            selected[key] = (v,a,support,place(v,v.subject_mask))
    cores = {k:x[None,None,channels.index(k)] for k in coverage}
    owned,_ = complete_typed_support_partition(cores,{k:t[None,None] for k,t in coverage.items()},geometry=geom)
    ground = x.clone()
    ground[[channels.index(k) for k in OBJECT_DEPENDENT_GROUND_CHANNELS]] = 0
    detail = terrain_contrast_basis(ground[None],channels,geom)[0]
    result = {}
    for key,(left,top) in WINDOWS.items():
        v,a,support,core = selected[key]
        def crop(image):
            return image[...,top:top+SIDE,left:left+SIDE].contiguous().clone()
        core = crop(core)
        native = crop(support & owned[v.role][0,0])
        yy,xx = torch.meshgrid(torch.arange(top,top+SIDE),torch.arange(left,left+SIDE),indexing="ij")
        offset = torch.stack((xx-v.left,yy-v.top)).float()*2/(SIDE-1)-1
        extension = torch.zeros_like(core)
        if v.kind == "tree" and a["footprint"]["width"] >= 30:
            f = a["footprint"]
            # Only the air above tree bases, bounded laterally and excluding ALL existing supports.
            extension = ((yy>=f["y"]-76)&(yy<f["y"])&((xx-f["x"]-f["width"]//2).abs()<=33)
                         &(crop(occupied)==0))
        facts = crop(x)
        facts[channels.index("object_instance")] = core.float()
        facts[[channels.index("coordinate_"+k) for k in ("x","y")]] = 0
        result[key] = dict(role=v.role,kind=v.kind,ground=crop(ground),detail=crop(detail),facts=facts,
            xy=offset,core=core,permit=native|extension,native=native,support=crop(support),
            collision=crop(x[channels.index("collision")])>0,overlap=crop(occupied)>1,
            neighbor=(crop(occupied)>crop(support).short()),season=season,ecology=ecology)
    return result


def targets(rgb,labels,inputs):
    """Crop on the source grid before any A-only 4x4 box filter."""
    require(rgb.shape==(3,768,1024) and rgb.dtype==torch.uint8, "release pixels")
    valid = torch.zeros((SIDE,SIDE),dtype=torch.bool)
    valid[HALO:-HALO,HALO:-HALO] = True
    used = torch.zeros((768,1024),dtype=torch.int16)
    rows = {}
    for key,(x,y) in WINDOWS.items():
        sl = np.s_[y:y+SIDE,x:x+SIDE]
        original = rgb[:,sl[0],sl[1]].contiguous()
        high = original.float()/255
        low = F.interpolate(F.avg_pool2d(high[None],4,4),size=(SIDE,SIDE),mode="bilinear",align_corners=False)[0]
        masks = {name[len(key)+1:] if name!=key else "body":torch.from_numpy(labels[name][sl].copy())
                 for name in labels.files if name.startswith(key)}
        body = masks["body"]
        require(int(body.sum())==int(labels[key].sum()) and not (body&~valid).any(),"visible crop")
        masks["edge"] = body & (F.max_pool2d((~body).float()[None],3,1,1)[0]>0)
        masks["unknown"] = ~(body|masks["other"]|masks["background"]|masks["shadow"])
        masks["valid"] = valid
        if key in FIT:
            require(body.any() and masks["background"].any() and not torch.equal(high,low),"no local signal")
            used[sl] += valid
        rows[key] = dict(A=low,B=high,masks=masks,raw=sha(original))
    require(int(used.max())==1,"duplicated local training area")
    tree = inputs["002"]
    require((rows["002"]["masks"]["body"] & tree["permit"] & ~tree["native"]).any(),"no canopy gain")
    return rows


def render(model, window):
    """Use the same 109 tensors, at native resolution. Reuse conv weights without full-frame guards."""
    dev = next(model.parameters()).device
    core = model.core.core
    terrain = core.terrain
    def get(name):
        return window[name].to(device=dev,dtype=torch.float32)[None]
    def conv(layer,x):
        return F.conv2d(x,layer.weight,layer.bias,padding=layer.weight.shape[-1]//2)
    def layers(seq,x,add=None):
        for i,op in enumerate(seq):
            x = op(x) if isinstance(op,(torch.nn.GroupNorm,torch.nn.SiLU)) else conv(op,x)
            if i==0 and add is not None:
                x = x+add
        return x
    def cat(*xs):
        return torch.cat(xs,dim=1)
    def pool(block,x):
        return layers(block.layers,F.avg_pool2d(x,2))
    def decode(block,x,skip):
        return layers(block.layers,cat(F.interpolate(x,size=skip.shape[-2:],mode="bilinear",align_corners=False),skip))
    x,detail = get("ground"),get("detail")
    season,eco = get("season"),get("ecology")
    bias = F.linear(eco,model.terrain_ecology_projection.weight)[:,:,None,None]
    a = layers(terrain.base_stem.layers,cat(x[:,terrain.base_indices],detail),bias)
    b = pool(terrain.down_1,a)
    c = pool(terrain.down_2,b)
    z = decode(terrain.decode_3,pool(terrain.bottleneck,c),c)
    z = decode(terrain.decode_1,decode(terrain.decode_2,z,b),a)
    feat = layers(terrain.full_resolution_detail.layers,cat(z,detail))
    masks = [x[:,[terrain.order.index(role)]] for role in TERRAIN_ROLES]
    roles = [layers(terrain.responsibility_heads[k],cat(feat,m))*m for k,m in zip(TERRAIN_ROLES,masks)]
    decoder = cat(feat,*roles,torch.zeros_like(feat[:,:32]),*masks,torch.zeros_like(feat[:,:4]))
    ground = torch.sigmoid(layers(core.final_rgb_decoder.base.layers,decoder))
    active,foot = get("permit")[:,None],get("core")[:,None]
    def broadcast(code):
        return code[:,:,None,None].expand(-1,-1,SIDE,SIDE)
    kind = feat.new_tensor([[float(window["kind"]==k) for k in OBJECT_KINDS]])
    inputs = cat(get("facts"),active,get("xy"),feat,broadcast(kind))
    app = core.appearance.base.layers
    cond = conv(app[0].season_branch,broadcast(season))+conv(app[0].ecology_branch,broadcast(eco))
    appearance = torch.tanh(layers(app,inputs,cond))*active
    shape = conv(core.footprint_head,cat(appearance,foot))*foot
    typed = torch.tanh(layers(model.object_rgb_heads[window["role"]],appearance))*active
    base = torch.tanh(layers(model.object_rgb_heads["object_footprints"],shape))*foot
    rgb = torch.sigmoid(torch.logit(ground.clamp(1e-5,1-1e-5))+base+typed)
    require(rgb.shape==(1,3,SIDE,SIDE) and rgb.dtype==torch.float32 and torch.isfinite(rgb).all(),"local RGB")
    return rgb[0],ground[0],typed[0],base[0]


def objective(pred,row,arm):
    require(arm in ("A","B") and pred.requires_grad,"train branch")
    y = row[arm].to(pred.device)
    masks = row["masks"]
    def mean(err,m):
        w = m.to(device=pred.device,dtype=err.dtype)
        return (err*w).sum()/(3*w.sum())
    residual = pred-y
    body = masks["body"]
    # Differences include both sides of a confirmed boundary. No assignment of exterior RGB to the instance.
    edge = body
    differences = sum(mean((residual-residual.roll(1,d)).abs(),edge|edge.roll(1,d)) for d in (-2,-1))/2
    shape = mean(residual.abs(),body)
    context = mean(residual.abs(),(masks["background"]|masks["shadow"])&masks["valid"]&~masks["other"])
    terms = {"body":shape,"difference":differences,"context":context}
    loss = (shape+differences+0.25*context)/len(FIT)
    require(torch.isfinite(loss) and loss.requires_grad,"local loss")
    return loss,terms

