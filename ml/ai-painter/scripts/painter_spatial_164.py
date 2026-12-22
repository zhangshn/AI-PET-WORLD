"""Additional train-only observations for the managed joint study. No launcher."""
import zlib
import numpy as np
import torch
from ai_painter.complete_world import spatial_joint_v1 as model, hd_joint_local as hd
from painter_b09_native_164 import TARGET, checked, read, need, digest


class _ObservationFacts:
    """Keep immutable CPU bytes, sharing only entire channels verified identical."""
    __slots__ = ("_planes",)

    def __init__(self, values, reference=None):
        need(values.device.type=="cpu" and values.dtype==torch.uint8 and
             tuple(values.shape)==(23,768,1024),"native control bytes")
        if reference is None:
            self._planes=values.clone().unbind()
        else:
            self._planes=tuple(old if torch.equal(old,new) else new.clone()
                               for old,new in zip(reference._planes,values,strict=True))

    def __getitem__(self, index):
        if isinstance(index,int):
            return self._planes[index].float()/255
        # Match the decoder's [None, :, rows, columns] without rebuilding the map.
        need(isinstance(index,tuple) and len(index)==4,"native control crop")
        batch,channels,rows,columns=index
        need(batch is None and channels==slice(None) and isinstance(rows,slice)
             and isinstance(columns,slice),"native control crop")
        return torch.stack([p[rows,columns] for p in self._planes])[None].float()/255


def prepare(pkg, channels, regimes, baseline, policy, samples, phase="cpu"):
    observers=read(policy["inputs"]["transfer"])["observations"]
    for row in observers:
        table=samples[row["sampleId"]]["objectInstanceTable"]
        matches=[item for item in table if item["objectId"]==row["objectId"]]
        need(len(matches)==1 and matches[0]["kind"]==row["kind"],"observer object")
    controls={"A":{}, "B":{}}
    inputs={"A":baseline,"controls":controls,"observers":observers}
    exemplar=None
    for row in pkg["variants"]:
        raw=zlib.decompress(checked(row["file"]).read_bytes())
        need(digest(raw)==row["digest"],"native condition identity")
        key=row["key"]
        if phase=="reload" and key!="original":
            continue
        values=torch.from_numpy(np.frombuffer(raw,dtype=np.uint8).reshape(23,768,1024).copy())
        del raw
        args=(values.float()/255,row["table"],channels,*regimes)
        if phase!="dual" or key=="original":
            del values
        if key=="original":
            inputs["B"]=model.native_inputs(*args)
            continue
        target="002" if key=="renumber" else key[-3:]
        if phase=="dual":
            scene=observation_scene(*args,inputs["B"][target]["scene"])
            # Geometry and ownership were verified using the original FP32 facts.
            # Only the two read sites (collision and decoder crop) need them later.
            scene["facts"]=_ObservationFacts(values,exemplar)
            if exemplar is None:
                exemplar=scene["facts"]
            del args,values
            region=(*hd.WINDOWS[target],hd.SIDE,hd.SIDE)
            controls["B"][key]=model.window_at(scene,target,region,absent_kind=inputs["B"][target]["kind"])
            continue
        if phase!="A":
            controls["B"][key]=model.native_inputs(*args,windows={target:hd.WINDOWS[target]})[target]
        if phase=="B":
            continue
        if key.startswith("remove"):
            # Reproduce the baseline's limitation. Never substitute a target-present image.
            try:
                hd.native_inputs(*args)
            except KeyError as error:
                need(error.args==(target,),"unexpected missing window")
                controls["A"][key]=None
            else:
                raise ValueError("baseline renderer changed")
        else:
            controls["A"][key]=hd.native_inputs(*args)[target]
    return inputs


def category(table, source, changed, fields, removed):
    original=source["objectInstanceTable"]
    need(original[1]["kind"]=="tree" and original[1]["blocksMovement"] and
         table==[original[0],dict(original[1],kind="rock"),*original[2:]],"category copy")
    need(not removed and not fields[0] and not fields[2] and not fields[3] and
         set(changed)=={"object_tree","object_rock"},"category geometry")


def transfer(inputs, samples, forward, metrics, save):
    for row in inputs["observers"]:
        sample=samples[row["sampleId"]]
        rgb,_=forward(sample)
        left,top,right,bottom=row["roi256"]
        err=np.abs(rgb.astype(np.float64)-sample["image"].numpy())
        name="held"+str(row["slot"])
        metrics[name]=float(err.mean())
        metrics[name+"ROI"]=float(err[:,top:bottom,left:right].mean())
        if save:
            save(name,rgb)


def compare_windows(g,inputs,arm,render,local,check,save,precision):
    out={}
    for key,window in inputs["controls"][arm].items():
        if window is None:
            out[key]={"status":"baseline_missing_instance"}
            continue
        check()
        with precision(next(g.parameters()).device):
            x=render(g,window)[0].cpu().numpy()
        target="002" if key=="renumber" else key[-3:]
        delta=np.abs(x.astype(np.float64)-local[target]).mean(axis=0)
        need(np.isfinite(delta).all() and (key!="renumber" or delta.max()<1/255),"native control")
        out[key]=dict(status="observed",mean=float(delta.mean()),peak=float(delta.max()),
                      over=int((delta>1/255).sum()),sha=digest(x.tobytes()))
        if save:
            save("native-"+key,x)
    return out


def observation_scene(x,table,channels,season,ecology,baseline):
    """Exact reference geometry for validated rectangular instance planes, observations only.

    For a filled footprint the integer Chebyshev shells are the max of the
    distances to its two intervals. This is not a drawing rule. It computes
    the same input ownership as the complete iterative max-pool partition.
    """
    from ai_painter.complete_world.object_instance_supervision_cpu import ObjectView,_crop
    need(x.shape==(23,768,1024) and tuple(channels)==baseline["channels"],"native observation channels")
    for i,k in enumerate(channels):
        if k not in model.OBJECT_DEPENDENT_GROUND_CHANNELS:
            need(torch.equal(x[i],baseline["facts"][i]),"unrelated input changed")
    idx=channels.index("object_instance")
    labels=(x[idx]*255).round().byte().numpy()
    expected=np.zeros_like(labels)
    cores={k:np.zeros_like(labels,dtype=bool) for k in model.TYPED_ROLES}
    distances={k:np.full_like(labels,32767,dtype=np.int16) for k in model.TYPED_ROLES}
    geom=model.NativeStageGeometry(2)
    radii={k:geom.support_radius(k) for k in model.TYPED_ROLES}
    views=[]
    need(len({v["value"] for v in table})==len(table)==len({v["objectId"] for v in table}),"duplicate instance")
    for row in table:
        role=model.ROLE_BY_KIND[row["kind"]]
        l,t,w,h=(row["footprint"][f] for f in ("x","y","width","height"))
        r=radii[role]
        need(0<=l<l+w<=1024 and 0<=t<t+h<=768 and 0<row["value"]<255,"invalid footprint")
        rect=np.s_[t:t+h,l:l+w]
        need(not expected[rect].any(),"overlapping cores")
        expected[rect]=row["value"]
        cores[role][rect]=True
        top,left=t+(h-1)//2-64,l+(w-1)//2-64
        need(top<=max(0,t-r) and left<=max(0,l-r) and top+128>=min(768,t+h+r)
             and left+128>=min(1024,l+w+r),"support outside patch")
        facts,valid=_crop(x,top,left,128)
        yy,xx=np.ogrid[top:top+128,left:left+128]
        dist=np.maximum(np.maximum(l-xx,xx-l-w+1),np.maximum(t-yy,yy-t-h+1)).clip(0)
        core=torch.from_numpy((dist==0).astype(np.float32))[None]
        facts[idx]=core[0]
        support=torch.from_numpy((dist<=r).astype(np.float32))[None]*valid
        a,b=model._overlap((0,0,1024,768),(left,top,128,128))
        np.minimum(distances[role][a],dist[b],out=distances[role][a],casting="unsafe")
        views.append(ObjectView(instance_value=row["value"],kind=row["kind"],role=role,top=top,left=left,
                                subject_conditions=facts,subject_mask=core,support_mask=support,valid_mask=valid))
    need(np.array_equal(expected,labels),"nonrectangular or wrong instance plane")
    for key,mask in {**cores,"object_footprints":labels>0}.items():
        need(np.array_equal(mask,x[channels.index(key)].numpy()),"typed native mask")
    owner=np.full(labels.shape,-1,np.int8)
    best=np.full(labels.shape,32767,np.int32)
    scale=int(np.lcm.reduce(list(radii.values())))
    for i,k in enumerate(model.TYPED_ROLES):
        cost=distances[k].astype(np.int32)*(scale//radii[k])
        active=(cost<=scale)&(cost<best)
        best[active]=cost[active]
        owner[active]=i
    owned={k:torch.from_numpy(owner==i)[None,None] for i,k in enumerate(model.TYPED_ROLES)}
    records,occupied=model._layout(views,table,1,owned)
    return dict(baseline,facts=x,records=records,occupied=occupied,season=season,ecology=ecology)
