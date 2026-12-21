"""Full-model spatial intervention in the existing managed experiment worker.

Policy-bound v6 and v8 execution. Closed v7 CPU observations remain readable.
"""
import io
import zlib
import time
from contextlib import contextmanager
from pathlib import Path

import numpy as np
import torch

import painter_b09_native_164 as w
from painter_b09_native_164 import c, digest, need, read, checked, put
from ai_painter.complete_world import spatial_joint_v1 as sj, native_stage0_training as st
from ai_painter.complete_world.native_training_step_v6 import state_fingerprints as fp, _cpu_state, OPT

ID = w.ID_R2
R1 = "independence-164-v5"
REVISION = w.STORAGE_R2["revision"]
ARMS = {"F":"Full-Base","J":"Full-Detail"}
POINTS = (10,11,15,20,25,30)
FACTOR = "typed-ac-rms-v1"
PARENT = "spatial-164-v1"
SHA = "02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c"
ONLY = frozenset((*range(76,86), *range(92,108)))
FIXED = frozenset(range(109)) - ONLY
TERRAIN = frozenset((*range(64,76), *range(86,92)))
SHARED = FIXED - TERRAIN
GROUPS = {"terrain":TERRAIN,"shared":SHARED,"objects":ONLY}


CONTINUE_ARMS = {"F":"Full-Composition","J":"Post-Readout"}
ZONES_SHA = "aa83f6fa1e9a63450ef209909a7b294e2ad37eb1833e6b3662b98cc4e7ce5699"
SWITCHES = {"detail":"_natural_r1_detail","intrinsic":"_natural_intrinsic",
            "composition":"_natural_composition","readout":"_natural_readout"}


def switches(arm,common=False):
    need(arm in CONTINUE_ARMS,"unknown treatment arm")
    return dict(detail=False,intrinsic=False,composition=not common,readout=not common and arm=="J")


def expected_detail(arm,successor):
    return switches(arm)["detail"] if successor else arm=="J"


def select_transform(trial,arm,common=False):
    if trial.lineage.get("runId")==w.ID_CONTINUE:
        for name,value in switches(arm,common).items():
            setattr(trial.g,SWITCHES[name],value)
    else:
        trial.g._natural_r1_detail=not common and arm=="J"


def check_transform(trial,arm,common=False):
    if trial.lineage.get("runId")==w.ID_CONTINUE:
        need(all(getattr(trial.g,SWITCHES[k],None) is v for k,v in switches(arm,common).items()),"arm transform")
    else:
        need(trial.g._natural_r1_detail is (not common and arm=="J"),"arm transform")


def stage_bounds(policy,phase):
    need(phase in ("first","last"),"unknown study segment")
    segments=policy["segments"] if w.ID==w.ID_CONTINUE else [10,10]
    i=int(phase=="last")
    need(i<len(segments),"unregistered segment")
    return 10+sum(segments[:i]),10+sum(segments[:i+1])


def segment_schedule(segments,arms):
    """Only count draws that the bound worker will actually make, per arm for GPU stages."""
    need(type(segments) is list and 1<=len(segments)<=2 and all(type(n) is int for n in segments)
         and (segments==[0] or all(1<=n<=10 for n in segments)),"segment depth")
    points={k for k in POINTS if k<=10+sum(segments)}
    calls=dict(entrance=[27,3,34],reload=[13,0,17],cpu=[15,0,19],review=[1,0,1],
               verify=[15+13*len(arms),0,19+17*len(arms)])
    start=10
    for stage,n in zip(("first","last"),segments):
        if stage=="last":
            calls["next"]=[13,0,17]
        end=start+n
        if n:
            points.update((start+1,end))
        ordinary=sum(start<k<end for k in points)
        calls[stage]=[2*n+13+8*ordinary,3*n,3*n+17+10*ordinary] if n else [0,0,0]
        start=end
    return sorted(points),calls


def verify_successor(policy):
    arms=policy["arms"]
    mode=policy["mode"]
    segments=policy["segments"]
    need(arms in (["J"],["F","J"]) and mode==("observe" if segments==[0] else
         "paired" if len(arms)==2 else "single") and (mode!="observe" or len(arms)==1),"study mode")
    points,calls=segment_schedule(segments,arms)
    pairs=sum(segments)
    need(policy["runId"]==w.ID==w.ID_CONTINUE and policy["revision"]==w.STORAGE_CONTINUE["revision"] and
         policy["model"]=="spatial_joint_v1" and policy["factor"]=="post-readout-contrast-v1" and
         policy["trainable"]=={k:CONTINUE_ARMS[k] for k in arms} and
         c.encoded(policy["switches"])==c.encoded({k:switches(k) for k in arms}) and
         type(policy["budget"]) is type(policy["pairsPerArm"]) is int and
         policy["pairsPerArm"]==pairs and policy["budget"]==pairs*len(arms) and
         policy["target"]==w.TARGET and policy["orderPerArm"]==[w.TARGET]*pairs and
         c.encoded(policy["observations"])==c.encoded(points) and
         c.encoded(policy["calls"]["schedule"])==c.encoded(calls) and
         c.encoded(policy["calls"]["diagnostic"])==c.encoded(dict(appearance=12,compose=14)) and
         policy["inputs"]["zones"]["sha256"]==ZONES_SHA and
         c.encoded(policy["stops"])==c.encoded([10+sum(segments[:i+1]) for i in range(len(segments))]),
         "1503 research contract")


def fingerprint(x):
    return digest(c.encoded(fp(x)))


def partition(net, evidence, local):
    params = list(net.parameters())
    ground = w.reach(evidence["terrainRgb"],params) | w.reach(local[1],params)
    objects = w.reach(evidence["objectResidualSum"],params) | w.reach(local[2]+local[3],params)
    need(len(params)==109 and ground==FIXED and objects-ground==ONLY and (ground & objects)==SHARED,
         "changed parameter ownership")
    return dict(shared=sorted(ground & objects), terrain=sorted(ground-objects), objects=sorted(objects-ground))


def signatures(trial):
    output={}
    for key,net,opt in (("G",trial.g,trial.go),("D",trial.d,trial.do)):
        output[key]=[dict(weight=fingerprint(p.detach().cpu()),moments=fingerprint(_cpu_state(opt.state[p])),
                          step=int(opt.state[p]["step"])) for p in net.parameters()]
        output[key+"Buffers"]=fingerprint(_cpu_state(dict(net.named_buffers())))
    return output


def frozen(trial,arm):
    need(arm in ARMS,"arm")
    lineage=trial.lineage
    version=lineage.get("research",lineage.get("runId"))
    need(version in ("independence-164-v3","independence-164-v4",R1,ID,w.ID_CONTINUE) and
         lineage.get("runId",version)==version and lineage.get("arm",arm)==arm and
         (version!=w.ID_CONTINUE or lineage.get("runId")==w.ID==version and
          ("research" not in lineage or lineage.get("treatment")==CONTINUE_ARMS[arm] and
           lineage.get("arm")==arm and lineage.get("origin")==SHA and
           c.encoded(lineage.get("switches"))==c.encoded(switches(arm)))),"unknown or crossed research")
    if version in (ID,w.ID_CONTINUE):
        return False
    return version==R1 or arm=="F"


def verify_update(before,after,arm,*,object_only,full=False):
    need(arm in ARMS and not (full and object_only),"invalid update scope")
    need(before["GBuffers"]==after["GBuffers"] and before["DBuffers"]==after["DBuffers"],"mutable buffers")
    for key in ("G","D"):
        changed=[]
        for i,(x,y) in enumerate(zip(before[key],after[key],strict=True)):
            if object_only and key=="G" and i in FIXED:
                need(x==y,"frozen weights, momentum or clock changed")
            else:
                need(y["step"]==x["step"]+1,"missing parameter advance")
                if x["weight"]!=y["weight"]:
                    changed.append(i)
        need(changed and (key=="D" or ONLY.intersection(changed)),"object/critic update absent")
        if key=="G" and not object_only:
            need(FIXED.intersection(changed),"joint update absent")
            if full:
                need(all(indices.intersection(changed) for indices in GROUPS.values()),"missing group update")


def verify_adam(optimizer,net,step):
    """Historical frozen arm only. Both v6 arms use the full optimizer check."""
    group,=optimizer.param_groups
    need(all(group[k]==value for k,value in OPT.items()),"AdamW hyperparameters")
    need(len(optimizer.state)==len(group["params"])==109,"optimizer coverage")
    for i,(p,q) in enumerate(zip(group["params"],net.parameters(),strict=True)):
        state=optimizer.state[p]
        need(p is q and set(state)=={"step","exp_avg","exp_avg_sq"},"optimizer binding")
        need(state["step"].numel()==1 and state["step"].item()==(10 if i in FIXED else step),"local Adam clock")
        for k in ("exp_avg","exp_avg_sq"):
            x=state[k]
            need(x.shape==p.shape and x.dtype==p.dtype and p.device==x.device and torch.isfinite(x).all().item(),"Adam state")


@contextmanager
def intervention(trial,arm,joint):
    object_only=frozen(trial,arm)
    full=trial.lineage.get("runId") in (ID,w.ID_CONTINUE)
    before=signatures(trial)
    proof={"arm":arm,"applied":0,"detail":getattr(trial.g,"_natural_r1_detail",False),"objectOnly":object_only}
    if full:
        check_transform(trial,arm)
        current=trial.lineage["runId"]
        if current==w.ID_CONTINUE:
            proof["switches"]=switches(arm)
        need(trial.lineage.get("research")==current and trial.lineage.get("arm")==arm and
             trial.lineage.get("treatment")==(CONTINUE_ARMS if current==w.ID_CONTINUE else ARMS)[arm] and
             trial.lineage.get("origin")==SHA and len(before["G"])==109 and len(before["D"])==14,"arm transform")
    def select(opt,*args):
        need(opt is trial.go and not proof["applied"],"single G step")
        params=list(trial.g.parameters())
        response=sum(float(params[i].grad.detach().norm()) for i in ONLY if params[i].grad is not None)
        need(np.isfinite(response) and response>0,"zero object gradient")
        proof.update(applied=1,objectGradientNormSum=response)
        projected=w.summary(w.vector(w.snap(p.grad for p in params),params))
        need(projected==joint.expected,"unmasked optimizer gradient differs")
        proof["projected"]=projected
        if full:
            need(all(p.grad is not None for p in params),"incomplete G gradient")
            proof["appliedGradient"]=projected
        if object_only:
            for i in FIXED:
                params[i].grad=None
            applied=w.summary(w.vector(w.snap(p.grad for p in params),params))
            proof["appliedGradient"]=applied
            joint.meta["preFreezeProjection"]=projected
            joint.expected=applied
    hook=trial.go.register_step_pre_hook(select)
    try:
        yield proof
        need(proof["applied"]==1,"no AdamW step")
        current=signatures(trial)
        verify_update(before,current,arm,object_only=object_only,full=full)
        proof.update(before=fingerprint(before),after=fingerprint(current))
    finally:
        hook.remove()


def cpu_adam(optimizer,model,saved,step,object_only):
    """Reject a swapped, missing or malformed slot before any device binding."""
    params=list(model.parameters())
    ids=list(range(len(params)))
    group,=optimizer.param_groups
    need(all(p is q for p,q in zip(group["params"],params,strict=True)) and
         set(saved)=={"state","param_groups"} and saved["param_groups"]==optimizer.state_dict()["param_groups"]
         and saved["param_groups"][0]["params"]==ids and set(saved["state"])==set(ids),"AdamW parameter order")
    for i,p in enumerate(params):
        state=saved["state"][i]
        need(set(state)=={"step","exp_avg","exp_avg_sq"},"missing AdamW moment or clock")
        clock=state["step"]
        need(clock.device.type=="cpu" and clock.shape==() and clock.dtype==torch.float32
             and clock.item()==(10 if object_only and i in FIXED else step),"AdamW clock")
        for name in ("exp_avg","exp_avg_sq"):
            x=state[name]
            need(x.device.type=="cpu" and x.dtype==p.dtype and x.shape==p.shape and
                 torch.isfinite(x).all().item(),"invalid CPU AdamW moment")


def bind_checkpoint(trial,data,step,arm,device=None):
    nets=(trial.g,trial.d)
    object_only=frozen(trial,arm)
    need(type(step) is int and all(type(x) is int for x in data["counts"].values()) and
         data["counts"]==dict(generator=step,discriminator=step) and data["modes"]==trial.expected_modes==st.modes(nets),
         "wrong model cursor or modes")
    need(trial.counts==dict(generator=0,discriminator=0) and not trial.go.state and not trial.do.state,
         "restore requires fresh optimizer bindings")
    if trial.lineage.get("runId")==ID:
        need(step in (10,20,30) and [len(list(net.parameters())) for net in nets]==[109,14],"v6 model or depth")
    if trial.lineage.get("runId")==w.ID_CONTINUE:
        need((step==10 or step in trial.lineage["endpoints"]) and
             [len(list(net.parameters())) for net in nets]==[109,14],"1503 model or depth")
    need(len(data["models"])==len(data["optimizers"])==2,"network and AdamW pair")
    for i,(model,opt) in enumerate(zip(nets,(trial.go,trial.do),strict=True)):
        state=data["models"][i]
        need(all(x.device.type=="cpu" for x in (*model.parameters(),*model.buffers())),"network must start on CPU")
        need(list(model.state_dict())==list(state) and all(v.device.type=="cpu" and torch.isfinite(v).all().item()
             for v in state.values()),"CPU model order or values")
        cpu_adam(opt,model,data["optimizers"][i],step,i==0 and object_only)
        model.load_state_dict(state,strict=True)
        need(fp(model.state_dict())==fp(state),"CPU model drift")
    # The generic migration validates a single Adam clock. Transfer fresh
    # bindings, then install the complete authenticated states on the live pair.
    if device is not None:
        need(st.modes(nets)==data["modes"],"CPU mode drift")
        trial.install_cuda(device)
    for k,(model,opt) in enumerate(zip(nets,(trial.go,trial.do),strict=True)):
        state,mom=data["models"][k],data["optimizers"][k]
        opt.load_state_dict(mom)
        if k==0 and object_only:
            verify_adam(opt,model,step)
        else:
            st.optimizer_check(opt,model,step)
        for p,values in opt.state.items():
            need(p.device==values["exp_avg"].device==values["exp_avg_sq"].device and
                 values["step"].device.type=="cpu","optimizer tensor placement")
        need(fp(_cpu_state(model.state_dict()))==fp(state) and fp(_cpu_state(opt.state_dict()))==fp(mom),"changed reload")
    need(st.modes(nets)==data["modes"],"device mode drift")


def install(trial,data,step,arm,device=None):
    bind_checkpoint(trial,data,step,arm,device)
    if trial.lineage.get("runId")==w.ID_CONTINUE:
        select_transform(trial,arm,common="research" not in trial.lineage)
    else:
        trial.g._natural_r1_detail=step>10 and trial.lineage.get("research") in (R1,ID) and arm=="J"
    st.restore_rng(data["rng"])
    need(fp(st.rng())==fp(data["rng"]),"host random states")
    trial.counts=dict(data["counts"])
    trial.history_hash=data["historySha256"]
    if device is not None:
        saved=data["accelerator"]
        actual=trial.accelerator()
        need(set(saved)==set(actual) and all(v==saved[k] for k,v in actual.items() if k!="rng"),"CUDA environment")
        torch.cuda.set_rng_state(saved["rng"],0)
        need(torch.equal(torch.cuda.get_rng_state(0),saved["rng"]),"CUDA random state")
    return trial


def delta_tensor(value, reference, *, inverse):
    """Use integer arithmetic on FP32 storage. Never subtract floating-point values."""
    need(value.shape==reference.shape and value.device.type==reference.device.type=="cpu"
         and reference.dtype==torch.float32 and value.dtype==(torch.int32 if inverse else torch.float32),
         "checkpoint predictor binding")
    x=value.detach().contiguous().numpy().view(np.uint32)
    base=reference.detach().contiguous().numpy().view(np.uint32)
    if inverse:
        u=(x>>1)^(-(x&1).astype(np.int32)).astype(np.uint32)
        return torch.from_numpy((base+u).view(np.float32))
    delta=x-base
    folded=(delta<<1)^(delta.view(np.int32)>>31).astype(np.uint32)
    return torch.from_numpy(folded.view(np.int32))


def checkpoint_transform(data,trial,parent,inverse):
    object_only=frozen(trial,data["arm"])
    for idx,net in enumerate((trial.g,trial.d)):
        for i,(name,_) in enumerate(net.named_parameters()):
            if object_only and idx==0 and i in FIXED:
                continue
            weights=data["models"][idx]
            weights[name]=delta_tensor(weights[name],parent["models"][idx][name],inverse=inverse)
            state=data["optimizers"][idx]["state"][i]
            original=parent["optimizers"][idx]["state"][i]
            state["exp_avg_sq"]=delta_tensor(state["exp_avg_sq"],original["exp_avg_sq"],inverse=inverse)


def full_layout(data,arm,trial):
    """All weights, buffers, moments and clocks are carried by a full child."""
    lineage=trial.lineage
    successor=lineage.get("runId")==w.ID_CONTINUE
    treatments=CONTINUE_ARMS if successor else ARMS
    need(lineage.get("runId")==lineage.get("research") in (ID,w.ID_CONTINUE) and lineage.get("arm")==arm and
         lineage.get("origin")==SHA and lineage.get("treatment")==treatments[arm],"full arm lineage")
    step=data["counts"]["generator"]
    need(step in (lineage["endpoints"] if successor else (20,30)) and
         data["counts"]==dict(generator=step,discriminator=step) and
         data["detail"] is expected_detail(arm,successor),"full transform or cursor")
    if successor:
        need(c.encoded(data["switches"])==c.encoded(lineage["switches"])==c.encoded(switches(arm)),
             "1503 transform binding")
    need(data["historySha256"]==w.history(step) and data["modes"]==trial.expected_modes,"v6 history or modes")
    need(len(data["models"])==len(data["optimizers"])==2,"v6 state pair")
    for i,(net,size) in enumerate(((trial.g,109),(trial.d,14))):
        opt=data["optimizers"][i]
        need(len(list(net.parameters()))==size and list(data["models"][i])==list(net.state_dict()) and
             set(opt["state"])==set(range(size)) and len(opt["param_groups"])==1 and
             opt["param_groups"][0]["params"]==list(range(size)) and
             all(set(state)=={"step","exp_avg","exp_avg_sq"} and state["step"].item()==step
                 for state in opt["state"].values()),
             "incomplete full checkpoint")


def pack(trial,arm,parent):
    """Lossless parent reference for untouched tensors. Never drop an updated moment."""
    data=dict(arm=arm,parent=SHA,lineage=trial.lineage,counts=dict(trial.counts),rng=st.rng(),
              modes=st.modes((trial.g,trial.d)),historySha256=trial.history_hash,
              models=[dict(_cpu_state(x.state_dict())) for x in (trial.g,trial.d)],
              optimizers=[_cpu_state(o.state_dict()) for o in (trial.go,trial.do)])
    if next(trial.g.parameters()).is_cuda:
        data["accelerator"]=trial.accelerator()
    if frozen(trial,arm):
        for i,(name,_) in enumerate(trial.g.named_parameters()):
            if i in FIXED:
                del data["models"][0][name]
                del data["optimizers"][0]["state"][i]
    data["encoding"]="B10-bits-v1"
    if trial.lineage.get("runId") in (ID,w.ID_CONTINUE):
        data.update(encoding="B10-bits-full-v2",detail=trial.g._natural_r1_detail)
        if trial.lineage["runId"]==w.ID_CONTINUE:
            check_transform(trial,arm)
            data.update(encoding="B10-bits-full-v3",switches=switches(arm))
        full_layout(data,arm,trial)
    checkpoint_transform(data,trial,parent,False)
    raw=st.serialize_checkpoint(data)
    return bytes([len(raw)%4])+zlib.compress(b"".join(raw[i::4] for i in range(4)),3)


def unpack(raw,arm,trial,parent):
    stream=zlib.decompressobj()
    planes=stream.decompress(raw[1:],64*c.MIB+1)
    need(0<len(planes)<=64*c.MIB and stream.eof and not stream.unused_data,"checkpoint compression")
    length=len(planes)
    need(raw[0]==length%4,"checkpoint length")
    payload=bytearray(length)
    offset=0
    for i in range(4):
        size=len(range(i,length,4))
        payload[i::4]=planes[offset:offset+size]
        offset+=size
    x=st.deserialize_checkpoint(bytes(payload))
    need(x["parent"]==SHA and x["arm"]==arm and x["lineage"]==trial.lineage,"crossed arm")
    full=trial.lineage.get("runId") in (ID,w.ID_CONTINUE)
    if full or trial.lineage.get("runId")==R1 or "encoding" in x:
        expected="B10-bits-full-v3" if trial.lineage.get("runId")==w.ID_CONTINUE else (
            "B10-bits-full-v2" if full else "B10-bits-v1")
        need(x.pop("encoding",None)==expected,"checkpoint encoding")
        if full:
            full_layout(x,arm,trial)
        checkpoint_transform(x,trial,parent,True)
    if frozen(trial,arm):
        weights=x["models"][0]
        states=x["optimizers"][0]["state"]
        need(set(states)==ONLY,"immutable block set")
        for i,(name,_) in enumerate(trial.g.named_parameters()):
            if i in FIXED:
                need(name not in weights,"injected fixed block")
                weights[name]=parent["models"][0][name].clone()
                states[i]={k:v.clone() for k,v in parent["optimizers"][0]["state"][i].items()}
        x["models"][0]={k:weights[k] for k in parent["models"][0]}
        x["optimizers"][0]["state"]={k:states[k] for k in sorted(states)}
    return x


def encode(arrays,parent=None):
    """Predict integer bit patterns, not approximate pixel values. Verify every decoded byte."""
    import json
    blocks=[]
    spec=[]
    for name,a in arrays.items():
        need(np.isfinite(a).all() and a.dtype==np.float32 and a.ndim==3,"invalid FP32 frame")
        v=np.ascontiguousarray(a).view(np.uint32)
        mode="xy"
        if name.startswith(("native_", "ground_")):
            target = control_target(name.split("_",1)[1])
            mode = ("terrain" if name.startswith("ground_") else "") + target
            if name.endswith("East"):
                source="native_move002" if name=="native_moveEast" else mode
                mode="east:"+source
        elif name.startswith("ctl_"):
            mode="fit"
        elif name.startswith("soil_"):
            mode="terrain"
        elif name=="fit":
            mode="terrain"
        elif name.isdigit() and "terrain"+name in arrays:
            mode="terrain"+name
        delta=v.copy()
        if mode!="xy":
            ref=mode.removeprefix("east:")
            need(ref in arrays and arrays[ref].shape==a.shape,"control baseline shape")
        if parent is not None and mode=="xy" and name in parent:
            mode="@"+name
            delta-=parent[name].view(np.uint32)
        elif mode!="xy":
            anchor=arrays[ref].view(np.uint32)
            delta-=np.roll(anchor,-40,axis=2) if mode.startswith("east:") else anchor
        delta[:,:,1:]-=delta[:,:,:-1]
        delta[:,1:]-=delta[:,:-1]
        folded=(delta<<1)^(delta.view(np.int32)>>31).astype(np.uint32)
        raw=folded.reshape(-1).view(np.uint8).reshape(-1,4).T.tobytes()
        blob=zlib.compress(raw,6)
        blocks.append(blob)
        spec.append([name,list(a.shape),mode,len(blob),digest(a.tobytes())])
    header=json.dumps(spec,separators=(",",":")).encode()
    return len(header).to_bytes(4,"little")+header+b"".join(blocks)


def decode(raw,parent=None):
    import json
    pos=4+int.from_bytes(raw[:4],"little")
    entries=json.loads(raw[4:pos])
    arrays={}
    for name,shape,mode,length,sha in entries:
        need(shape in ([3,128,128],[3,192,256]) and name not in arrays,"observation size")
        part=zlib.decompress(raw[pos:pos+length])
        pos+=length
        z=np.frombuffer(part,np.uint8).reshape(4,-1).T.copy().view(np.uint32).reshape(shape)
        delta=(z>>1)^(-(z&1).astype(np.int32)).astype(np.uint32)
        np.cumsum(delta,axis=1,dtype=np.uint32,out=delta)
        np.cumsum(delta,axis=2,dtype=np.uint32,out=delta)
        if mode.startswith("@"):
            need(parent is not None and mode[1:] in parent and parent[mode[1:]].shape==delta.shape,"delta parent")
            delta+=parent[mode[1:]].view(np.uint32)
        elif mode!="xy":
            ref=mode.removeprefix("east:")
            need(ref in arrays and arrays[ref].shape==delta.shape,"control baseline shape")
            anchor=arrays[ref].view(np.uint32)
            delta+=np.roll(anchor,-40,axis=2) if mode.startswith("east:") else anchor
        need(digest(delta.tobytes())==sha,"lossless observation mismatch")
        arrays[name]=delta.view(np.float32)
    need(pos==len(raw),"trailing observation")
    return arrays


CONTROLS = ("remove002","move002","size002","remove036","remove038","renumber","type002")
EXTRA = ("environment","originEast","moveEast")


def control_target(name):
    need(name in CONTROLS+EXTRA,"unregistered diagnostic")
    return name[-3:] if name in CONTROLS and name!="renumber" else "002"


def drift_violation(value,*,renumber=False):
    need(np.isfinite(value) and value>=0,"invalid drift")
    return value>=1/255 if renumber else value>1/255


def neighbor_drift(arrays,zones,expanded):
    """Use every original core pixel once. A map cell carries its 4x4 overlap area."""
    windows,boxes=zones["windows"],zones["footprints"]
    need(set(boxes)=={f"{k:03}" for k in range(1,53)} and
         all(key in windows for key in ("002","036","038")),"missing neighbor mask")
    for x,y,width,height in boxes.values():
        need(all(type(v) is int for v in (x,y,width,height)) and x>=0 and y>=0 and
             width>0 and height>0 and x+width<=1024 and y+height<=768,"invalid neighbor bounds")
    result=dict(checks=0,max=0.,worst=None,failures=[])
    for name in CONTROLS:
        if not expanded and not name.startswith("remove"):
            continue
        target=control_target(name)
        x0,y0=windows[target]
        need(type(x0) is type(y0) is int and 0<=x0<=896 and 0<=y0<=640,"invalid neighbor window")
        delta={}
        for scale,original,control,shape in ((1,target,"native_"+name,(3,128,128)),
                                             (4,"fit","ctl_"+name,(3,192,256))):
            for k in (original,control):
                need(k in arrays and arrays[k].shape==shape and arrays[k].dtype==np.float32 and
                     np.isfinite(arrays[k]).all(),"missing or invalid control "+k)
            delta[scale]=np.abs(arrays[original].astype(np.float64)-arrays[control])
            if name=="renumber":
                peak=float(delta[scale].mean(axis=0).max())
                old=float(np.abs(arrays[original]-arrays[control]).mean(axis=0).max())
                if drift_violation(peak,renumber=True) or drift_violation(old,renumber=True):
                    result["failures"].append(dict(name=name,scale=scale,key="all",peak=peak,fp32Peak=old))
        for key,(x,y,width,height) in sorted(boxes.items()):
            if key==target:
                continue
            for scale in (1,4):
                if scale==1:
                    left,right=max(12,x-x0),min(116,x+width-x0)
                    top,bottom=max(12,y-y0),min(116,y+height-y0)
                    if left>=right or top>=bottom:
                        continue
                    values=delta[1][:,top:bottom,left:right]
                else:
                    rows=np.arange(y,y+height)//4
                    cols=np.arange(x,x+width)//4
                    values=delta[4][:,rows[:,None],cols]
                count=values.size//3
                need(count>0,"empty neighbor mask")
                drift=float(values.mean())
                row=dict(name=name,key=key,scale=scale,count=count,drift=drift)
                result["checks"]+=1
                if drift>result["max"]:
                    result.update(max=drift,worst=row)
                if drift_violation(drift):
                    result["failures"].append(row)
    return result


def assess(policy,arrays,expanded=True):
    expected={k for k in policy["calls"]["arrays"] if expanded or
              not k.startswith(("ctl_","soil_","native_","ground_")) or "remove" in k}
    need(set(arrays)==expected,"incomplete observation")
    return neighbor_drift(arrays,read(policy["inputs"]["zones"]),expanded)


def require_safe(neighbors,label):
    if neighbors["failures"]:
        first=neighbors["failures"][0]
        raise ValueError(f"{label}: neighbor protection {first}")


def diagnostic_windows(r,inputs,samples):
    windows=dict(inputs["controls"]["B"])
    need(tuple(windows)==CONTROLS,"missing native counterfactual")
    original=inputs["B"]["002"]
    season,ecology=r.profile.parent.validate_sample_ecology(samples[w.HELD])
    scene=dict(original["scene"],season=season,ecology=ecology)
    windows["environment"]=dict(original,scene=scene)
    x,y,width,height=original["region"]
    for key,window in (("originEast",original),("moveEast",windows["move002"])):
        windows[key]=sj.window_at(window["scene"],"002",(x+40,y,width,height))
    for key,win in windows.items():
        need(win["key"]==control_target(key) and tuple(win["region"][2:])==(128,128),"window geometry")
        need(bool(win["core"].any())!=key.startswith("remove"),"native subject presence")
    return windows


TRACE_CHANNELS=("collision","object_footprints","object_tree","signed_distance_object_ground")


def trace_difference(original,variant,channels,box,scale):
    """Compare instance fields on the unchanged world core, including map-cell area weights."""
    need(all(original[k]==variant[k] for k in ("key","role","rect")),"misaligned trace")
    x,y,width,height=box
    def samples(trace,k):
        value=trace[k].detach().numpy()
        if k in ("inputs","code","transport","stats","mean","variance"):
            return value
        left,top,w0,h0=trace["region"]
        cols=np.arange(x,x+width)//scale-left
        rows=np.arange(y,y+height)//scale-top
        need(0<=cols.min()<=cols.max()<w0 and 0<=rows.min()<=rows.max()<h0 and
             value.shape[-2:]==(h0,w0),"trace core outside window")
        return value[:,rows[:,None],cols]

    def summarize(a,b):
        need(a.shape==b.shape and a.size>0 and np.isfinite(a).all() and np.isfinite(b).all(),"trace values")
        delta=np.abs(a.astype(np.float64)-b)
        return dict(sha256=digest(b.tobytes()),mae=float(delta.mean()),peak=float(delta.max()),
                    changed=int(np.count_nonzero(delta)),size=delta.size)

    diff={}
    unavailable={}
    for key in ("inputs","code","transport","stats","mean","variance","value","alpha",
                "typed","raw_base","base","ground","rgb"):
        if original[key] is None:
            need(key in ("stats","mean","variance") and variant[key] is None,"trace statistics drift")
            unavailable[key]="N/A"
            continue
        a,b=samples(original,key),samples(variant,key)
        diff[key]=summarize(a,b)
        if key=="inputs":
            diff[key]["channels"]={name:summarize(before,after) for name,before,after in
                                   zip(channels,a,b,strict=True) if not np.array_equal(before,after)}
    return dict(first=next((k for k,v in diff.items() if v["changed"]),None),fields=diff,
                notApplicable=unavailable)


def trace_report(trial,policy,traces,check,*,ablate):
    from painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1 import observation_scope
    box=read(policy["inputs"]["zones"])["footprints"]["012"]
    calls=dict(appearance=0,compose=0)
    if ablate:
        w.diagnostic_calls=calls
    report=dict(key="012",box=box,calls=calls,scales={},switches=switches("J",common=not ablate))
    with observation_scope(trial.g,trial.d):
        trial.g.eval()
        for scale in (1,4):
            source,donor,moved=(traces[scale,k] for k in ("original","remove002","move002"))
            def diff(a,b):
                return trace_difference(a,b,trial.channels,box,scale)
            row=dict(role=source["role"],rect=source["rect"],region=source["region"],
                     reference=diff(source,source),remove002=diff(source,donor),move002=diff(source,moved))
            report["scales"][str(scale)]=row
            if not ablate:
                continue
            def measure(names):
                check()
                trace=sj.frozen_ablation(trial.g,source,donor,names)
                calls["appearance"]+=int(names is not None)
                calls["compose"]+=1
                return trace
            # A single-view appearance pass can round differently from a batched one.
            # Keep the reconstruction error separate from the channel effects.
            control=measure(())
            row["reconstruction"]=diff(source,control)
            row["channels"]={k:diff(control,measure((k,))) for k in TRACE_CHANNELS}
            combined=measure(TRACE_CHANNELS)
            row["combined"]=diff(control,combined)
            row["combinedVsActual"]=diff(donor,combined)
            fixed=measure(None)
            row["fixedCode"]=diff(source,fixed)
            row["fixedVsActual"]=diff(donor,fixed)
    if ablate:
        need(calls==policy["calls"]["diagnostic"],"diagnostic call drift")
    return report


def collect(r,trial,samples,variants,inputs,targets,check,expanded,calls,*,traces=None):
    from painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1 import observation_scope
    source=samples[w.TARGET]
    g=trial.g
    dev=next(g.parameters()).device
    start=c.state_digests(trial)
    arrays,metrics,masks={}, {}, {}
    def store(name,y):
        x=y.detach().cpu().numpy().copy()
        need(np.isfinite(x).all(),"invalid output")
        arrays[name]=x
        return x
    def forward(sample):
        check()
        return r.profile.parent.sample_forward(g,sample,return_evidence=True)
    @contextmanager
    def trace(scale,name):
        if traces is None or name not in ("original","remove002","move002"):
            yield
            return
        with sj.frozen_trace(g,"012",channels=trial.channels,retain=name!="move002") as row:
            yield
        traces[scale,name]=row
    windows=diagnostic_windows(r,inputs,samples)
    need(tuple(variants)==CONTROLS,"map control set")
    with sj.candidate(g),observation_scope(g,trial.d):
        g.eval()
        with trace(4,"original"):
            y,e=forward(source)
        soil=store("terrain",e["terrainRgb"][0])
        rgb=store("fit",y[0])
        need(torch.equal(forward(source)[0],y),"repeat changed")
        roles=e["maskedObjectRgbResiduals"]
        store("typed",sum(roles[k] for k in sj.TYPED_ROLES)[0])
        store("base",roles[sj.ROLES[0]][0])
        for k,x in e["spatialPermit"].items():
            masks["map_"+k]=x[0,0].cpu().numpy()
        metrics["mapMAE"]=float(np.abs(rgb-source["image"].numpy()).mean())
        for slot,sample in zip((157,166,177),[samples[w.HELD]]+[samples[x["sampleId"]] for x in inputs["observers"]],strict=True):
            y,_=forward(sample)
            pred=store("held"+str(slot),y[0])
            err=np.abs(pred.astype(np.float64)-sample["image"].numpy())
            metrics["held"+str(slot)]=float(err.mean())
            if slot!=157:
                left,top,right,bottom=next(x["roi256"] for x in inputs["observers"] if str(x["slot"])==str(slot))
                metrics["held"+str(slot)+"ROI"]=float(err[:,top:bottom,left:right].mean())
        for name,ctl in [*variants.items(),("environment",None)]:
            if not expanded and not name.startswith("remove"):
                continue
            check()
            if ctl is not None:
                x,table,season,ecology=w.observation_inputs(source,ctl,trial.channels)
            else:
                x,table=source["conditions"].clone(),source["objectInstanceTable"]
                a,b=r.profile.parent.validate_sample_ecology(source)
                season,ecology=r.profile.parent.validate_sample_ecology(samples[w.HELD])
                need(not torch.equal(a,season) or not torch.equal(b,ecology),"environment donor")
            with r.profile.parent.generator_fp32_scope(dev),trace(4,name):
                z,info=g(x[None].to(dev),table,appearance_regime=season,ecology_regime=ecology,return_evidence=True)
            pred=store("ctl_"+name,z[0])
            store("soil_"+name,info["terrainRgb"][0])
            if name=="renumber" and w.ID!=w.ID_CONTINUE:
                need(np.abs(pred-rgb).mean(axis=0).max()<1/255,"reindex instability")
        # One immutable observation. Only reuse the three identical inputs of _context.
        scene=inputs["B"]["002"]["scene"]
        with r.profile.parent.generator_fp32_scope(dev):
            latent=sj._context(g,scene)
        def local(window):
            src=window["scene"]
            with r.profile.parent.generator_fp32_scope(dev):
                shared=all(torch.equal(src[k],scene[k]) for k in ("ground","detail","ecology"))
                value=sj._render(g,window,latent) if shared else sj.render(g,window)
            calls["native"]+=1
            return value
        for k,window in inputs["B"].items():
            check()
            with trace(1,"original" if k=="002" else k):
                y,d,typed,base=local(window)
            if k in r.hd.FIT:
                store("terrain"+k,d)
                store("typed"+k,typed)
                store("base"+k,base)
            pred=store(k,y)
            row=targets[k]
            body=row["masks"]["body"].numpy()
            if body.any():
                metrics["body"+k]=w.weighted(pred,row["B"].numpy(),body)
            masks["permit"+k]=window["permit"].numpy()
            for name,mask in row["masks"].items():
                masks[k+"_"+name]=mask.numpy()
        for name,window in windows.items():
            for field in ("core","permit","support","collision","overlap","neighbor"):
                masks[name+"_"+field]=window[field].numpy()
            if not expanded and not name.startswith("remove"):
                continue
            check()
            with trace(1,name):
                y,d,_,_=local(window)
            x=store("native_"+name,y)
            store("ground_"+name,d)
            if name=="renumber" and w.ID!=w.ID_CONTINUE:
                need(np.abs(x-arrays["002"]).mean(axis=0).max()<1/255,"native reindex")
            if expanded and name in ("originEast","moveEast"):
                other=arrays["002" if name=="originEast" else "native_move002"]
                need(np.max(np.abs(x[:,:,:88]-other[:,:,40:]))<1e-5,"same-coordinate native disagreement")
    need(c.state_digests(trial)==start,"observation changed state")
    return arrays,metrics,masks



def verify_policy(policy):
    successor=w.ID==w.ID_CONTINUE
    if successor:
        verify_successor(policy)
    else:
        need(policy["runId"]==w.ID==ID and policy["revision"]==REVISION and policy["trainable"]==ARMS and
             policy["factor"]==FACTOR and policy["model"]=="spatial_joint_v1" and policy["arms"]==list(ARMS) and
             policy["target"]==w.TARGET and policy["orderPerArm"]==[w.TARGET]*20 and
             policy["pairsPerArm"]==20 and policy["observations"]==list(POINTS),"v6 research contract")
    need(policy["trainingWorlds"]==[w.TARGET] and policy["initialization"]==dict(constructor="empty",
         beforeFirstUpdate="restore B10 G D buffers AdamW moments and clocks",newPairsPerStage=policy["segments"] if successor else 10),
         "restoration contract")
    p=policy["inputs"]
    root=".runtime/ai-painter/learning-capacity-experiments/"+PARENT+"/B/"
    need(p["parentCheckpoint"]==policy["parent"]==dict(path=root+"research.pt",sha256=SHA,bytes=30107229) and
         p["parentResult"]["path"]==root+"result.json" and
         p["parentResult"]["sha256"]=="96f191d8ddae17330a2d8c971446e9f999eabc21fc913ebe76e60570b6b85f08" and
         p["parentFrame"]["path"]==root+"frame-10.npz" and
         p["parentFrame"]["sha256"]=="6cbc00a1c8bae8e43afaafb3283be1727c5d2f14377b51fe46357ed66d616657" and
         p["previousPolicy"]["sha256"]=="311016dc70c6107ddd4ae8ba5c162c17f2e7e8490575df598e6784d03e43084e",
         "B10 source binding")
    prior=read(p["previousPolicy"])
    cap=policy["limits"]["artifactMiB"]
    storage=w.STORAGE_CONTINUE if successor else w.STORAGE_R2
    need(prior["runId"]==PARENT and policy["optimizer"]==prior["optimizer"] and type(cap) is int and cap<=256 and
         policy["storageContract"]==storage and storage["package"]==cap*c.MIB and
         policy["limits"]==dict(prior["limits"],artifactMiB=cap),"hard limits")


def restore_parent(base,policy,arm,dev):
    source=read(policy["inputs"]["parentResult"])
    cp=source["checkpoint"]
    need(source["runId"]==PARENT and source["phase"]=="B" and
         source["counts"]==dict(generator=10,discriminator=10) and cp==policy["inputs"]["parentCheckpoint"]
         and cp["sha256"]==SHA and source["checkedReload"] is True,"unsealed parent")
    prior=policy["inputs"]["previousPolicy"]
    need(digest((prior["sha256"]+"B").encode())==source["armPin"],"parent arm pin")
    trial=w.trial_for(base,source["armPin"])
    expected=dict(trial.lineage,runId=PARENT)
    data=st.deserialize_checkpoint(checked(cp).read_bytes())
    need(data["schema"]==st.GPU_SCHEMA and data["lineage"]==source["profile"]==expected and
         data["historySha256"]==w.history(10),"parent identity/history")
    install(trial,data,10,arm,dev)
    state=c.state_digests(trial)
    if dev is None:
        state["cudaRng"]=fingerprint(data["accelerator"]["rng"])
    need(state==source["endStates"],"restored state differs")
    if w.ID==w.ID_CONTINUE:
        trial.lineage.update(switches=switches(arm),mode=policy["mode"],
                             endpoints=[10+sum(policy["segments"][:i+1]) for i in range(len(policy["segments"]))])
    trial.lineage.update(research=w.ID,scope="isolated_spatial_continuation",origin=SHA,arm=arm,
                         treatment=(CONTINUE_ARMS if w.ID==w.ID_CONTINUE else ARMS)[arm],
                         policySha256=digest((w.receipt["sha256"]+arm).encode()),
                         executionDevice="cpu" if dev is None else "cuda:0")
    return trial,data,state


def child(base,lineage,parent,cp,step,device):
    depths=lineage["endpoints"] if w.ID==w.ID_CONTINUE else [20,30]
    arms=CONTINUE_ARMS if w.ID==w.ID_CONTINUE else ARMS
    need(step in depths and lineage["research"]==lineage["runId"]==w.ID in (ID,w.ID_CONTINUE) and
         lineage["origin"]==SHA and lineage["treatment"]==arms[lineage["arm"]],"invalid child identity")
    c.bound(cp,w.RUN/("first" if step==depths[0] else "last")/lineage["arm"]/"research.pt.z")
    q=w.trial_for(base,lineage["policySha256"])
    q.lineage=dict(lineage)
    x=unpack(checked(cp).read_bytes(),lineage["arm"],q,parent)
    need(x["counts"]==dict(generator=step,discriminator=step) and x["historySha256"]==w.history(step),"exposure chain")
    saved,original=x["accelerator"],parent["accelerator"]
    need(set(saved)==set(original) and all(v==original[k] for k,v in saved.items() if k!="rng") and
         saved["rng"].device.type=="cpu" and saved["rng"].dtype==original["rng"].dtype and
         saved["rng"].shape==original["rng"].shape,"child accelerator")
    install(q,x,step,lineage["arm"],device)
    need(q.g._natural_r1_detail is x["detail"],"restored transform")
    return q,fingerprint(saved["rng"])


def replay(r,trial,samples,inputs,calls=None,*,values=False):
    from painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1 import observation_scope
    with sj.candidate(trial.g),observation_scope(trial.g,trial.d):
        trial.g.eval()
        y,_=r.profile.parent.sample_forward(trial.g,samples[w.TARGET],return_evidence=True)
        with r.profile.parent.generator_fp32_scope(y.device):
            z=sj.render(trial.g,inputs["B"]["002"])[0]
            if calls is not None:
                calls["native"]+=1
        if values:
            return {"fit":y[0].cpu().numpy().copy(),"002":z.cpu().numpy().copy()}
        return {k:digest(x.cpu().numpy().tobytes()) for k,x in (("fit",y[0]),("002",z))}


def check_frame(raw,points):
    for k,h in points.items():
        need(digest(raw[k].tobytes())==h,"reloaded output "+k)


def check_parent(arrays,policy,cpu=False):
    with np.load(checked(policy["inputs"]["parentFrame"]),allow_pickle=False) as old:
        errors={k:float(np.max(np.abs(old[k]-arrays[k]))) for k in old.files if k in arrays}
        need({"fit","terrain","002","036","038"}<=set(errors),"incomplete start")
        need(max(errors.values())<1e-5 if cpu else max(errors.values())==0,"inherited output changed")
        return errors


def image(r,key,arr,label):
    item=put(w.RUN/"images"/(key+".png"),r.png(arr))
    return dict(path=item["path"],sha256=item["sha256"],label=label)


def call_scope(arm, name):
    """Keep the live counters available to the worker even on an exceptional exit."""
    w.calls=dict(G=0,D=0,native=0)
    if hasattr(w,"call_scopes"):
        scopes=w.call_scopes.setdefault(arm,{})
        need(name not in scopes,"repeated call scope")
        scopes[name]=w.calls
    return w.calls


@contextmanager
def count_networks(trial, calls, limits=None):
    # The budget check runs before execution. Count only forwards that returned.
    entered=dict(calls)
    def before(key):
        def check(*args):
            entered[key]+=1
            need(entered[key]<=limits[key],"unexpected network call")
        return check
    def after(key):
        def tick(*args):
            calls[key]+=1
        return tick
    handles=[]
    try:
        for net,key in ((trial.g,"G"),(trial.d,"D")):
            if limits is not None:
                handles.append(net.register_forward_pre_hook(before(key)))
            handles.append(net.register_forward_hook(after(key)))
        yield
    finally:
        for handle in handles:
            handle.remove()


def preparation_receipt(calls,arms=0):
    need(all(type(v) is int for v in calls.values()) and
         calls==dict(G=15+13*arms,D=0,native=19+17*arms),"preparation call counts")
    # The active registry reads the completed CPU evidence before the first GPU ticket.
    return dict(prepared=True, checkedReload=True, status="research_inputs_verified",
                executionState="completed", cuda=False, calls=dict(calls), forwards=calls["G"])


def prepare(r,policy,base,samples,variants,inputs,targets,ticket,result):
    import os
    need(os.environ.get("CUDA_VISIBLE_DEVICES")=="","CPU fixture confinement")
    def check(*args):
        need(time.time()<w.deadline and not (w.RUN/"cancel").exists() and not torch.cuda.is_initialized(),"CPU stop")
        w.host(False)
    arm="F" if ticket["phase"]=="cpu" else "J"
    trial,_,state=restore_parent(base,policy,arm,None)
    calls=call_scope(arm,"preparation")
    n=len(policy["arms"]) if w.ID==w.ID_CONTINUE and arm=="J" else 0
    with count_networks(trial,calls,dict(G=15+13*n,D=0)):
        measure_preparation(r,policy,samples,variants,inputs,targets,ticket,result,arm,trial,state,calls,check)


def measure_preparation(r,policy,samples,variants,inputs,targets,ticket,result,arm,trial,state,calls,check):
    before=c.state_digests(trial)
    y,e=None,None
    successor=w.ID==w.ID_CONTINUE
    select_transform(trial,arm,common=arm=="F")
    check_transform(trial,arm,common=arm=="F")
    with sj.candidate(trial.g):
        y,e=r.profile.parent.sample_forward(trial.g,samples[w.TARGET],return_evidence=True)
        local=sj.render(trial.g,inputs["B"]["002"])
        calls["native"]+=1
        graph=partition(trial.g,e,local)
        variation=dict(fit=digest(y.detach().cpu().numpy().tobytes()),
                       native=digest(local[0].detach().cpu().numpy().tobytes()))
        result["spatialFingerprint"]=variation
        check_transform(trial,arm,common=arm=="F")
        select_transform(trial,arm,common=True)
        del local
    del y,e
    check()
    need(read(policy["inputs"]["graph"])["groups"]==dict(ground=graph["terrain"],shared=graph["shared"],object=graph["objects"]),
         "graph drift")
    traces={} if successor and arm=="F" else None
    frames,metrics,masks=collect(r,trial,samples,variants,inputs,targets,check,True,calls,traces=traces)
    blob=encode(frames)
    check_frame(decode(blob),replay(r,trial,samples,inputs,calls))
    errors=check_parent(frames,policy,True)
    check()
    # v4 F and J fixtures are historical checks only. No new CPU update.
    observations=read(policy["inputs"]["fixture"+arm])
    need(observations["proof"]["applied"]==1 and observations["state"]==before and
         (observations["delta"]==0)==(arm=="F"),"CPU proof")
    verify_update(observations["before"],observations["after"],arm,object_only=arm=="F")
    need(signatures(trial)==observations["before"],"CPU fixture input")
    arrays={k:digest(v.tobytes()) for k,v in frames.items()}
    pictures=[]
    if arm=="F":
        (w.RUN/"images").mkdir()
        for k in r.hd.FIT:
            pictures.append(image(r,"ref"+k,targets[k]["B"].numpy(),"164/"+k+" 高清参考原图"))
        pictures.append(image(r,"reference",samples[w.TARGET]["image"].numpy(),"164 整图参考"))
        buf=io.BytesIO()
        np.savez_compressed(buf,**masks)
        result["masks"]=put(w.folder/"masks.npz",buf.getvalue())
    else:
        prior=read(read(ticket["previous"])["result"])
        need(all(prior["spatialFingerprint"][key]!=value for key,value in variation.items()),"inactive spatial factor")
        need(prior["arrays"]==arrays and prior["parent"]==state and prior["graph"]==graph and
             prior["pid"]!=result["pid"],"independent preparation drift")
    check()
    n=0
    if successor:
        check_transform(trial,arm,common=True)
        result["neighbors"]=assess(policy,frames)
        if arm=="F":
            result["common"]=put(w.folder/"frame-10.bin",blob)
        else:
            c.bound(prior["common"],w.RUN/"cpu/frame-10.bin")
            need(hashes(decode(checked(prior["common"]).read_bytes()))==arrays and
                 prior["neighbors"]==result["neighbors"],"CPU common evidence")
            result["common"]=prior["common"]
        put(w.folder/"obs-10.json",dict(arrays=result["common"],hashes=arrays,neighbors=result["neighbors"],
                                        switches=switches(arm,True),detail=False,baseline="common",step=10))
        require_safe(result["neighbors"],"CPU common")
        if traces is not None:
            result["diagnostic"]=put(w.folder/"diagnostic-012.json",trace_report(trial,policy,traces,check,ablate=False))
        if arm=="J":
            n=len(policy["arms"])
            result["effective"]=cpu_candidates(r,policy,trial,samples,variants,inputs,targets,check,calls,
                                                frames,masks,variation)
            result["diagnostic"]=c.binding(w.folder/"diagnostic-012.json")
    need(c.state_digests(trial)==before,"preparation state")
    result.update(**preparation_receipt(calls,n),arm=arm,parent=state,graph=graph,metrics=metrics,arrays=arrays,
                  errors=errors,images=pictures,encodedBytes=len(blob),cpuFixture=policy["inputs"]["fixture"+arm])


def component_changes(before,after):
    """Compare the stored RGB and logit components. The old input enhancement stays off."""
    need(before.keys()==after.keys() and all(before[k]==after[k] for k in before
         if k.startswith(("terrain","soil_","ground_"))),"zero-step terrain drift")
    evidence={}
    for output in ("fit","002","036","038"):
        suffix="" if output=="fit" else output
        components=("typed"+suffix,"base"+suffix)
        need(all(k in before for k in (output,*components)),"missing readout component")
        changed=[k for k in components if before[k]!=after[k]]
        need(components[0] not in changed,"zero-step typed readout drift")
        evidence[output]=dict(rgbChanged=before[output]!=after[output],changed=changed)
        if output in ("fit","002"):
            need(components[1] in changed and evidence[output]["rgbChanged"],"inactive zero-step treatment")
    return evidence


def cpu_candidates(r,policy,trial,samples,variants,inputs,targets,check,calls,anchor,masks,variation):
    effective={}
    original=hashes(anchor)
    for arm in policy["arms"]:
        select_transform(trial,arm)
        before=c.state_digests(trial)
        check()
        traces={} if arm=="J" else None
        arrays,metrics,observed=collect(r,trial,samples,variants,inputs,targets,check,True,calls,traces=traces)
        check_transform(trial,arm)
        need(set(masks)==set(observed) and all(np.array_equal(v,observed[k]) for k,v in masks.items()),
             "CPU effective region drift")
        scores=assess(policy,arrays)
        file=put(w.folder/f"frame-{arm}-zero.bin",encode(arrays,anchor))
        values=decode(checked(file).read_bytes(),anchor)
        need(hashes(values)==hashes(arrays) and c.state_digests(trial)==before,"CPU effective readback")
        evidence=dict(arm=arm,step=10,baseline="effective",detail=trial.g._natural_r1_detail,
                      switches=switches(arm),hashes=hashes(values),
                      arrays=file,neighbors=scores,metrics=metrics,at=c.now(),state=before)
        evidence["components"]=component_changes(original,evidence["hashes"])
        put(w.folder/f"obs-{arm}-zero.json",evidence)
        if arm=="J":
            check_frame(values,{"fit":variation["fit"],"002":variation["native"]})
            put(w.folder/"diagnostic-012.json",trace_report(trial,policy,traces,check,ablate=True))
        require_safe(scores,"CPU effective "+arm)
        effective[arm]=evidence
    return effective


def verify_prepared(policy,prior):
    need(set(prior["effective"])==set(policy["arms"]),"CPU candidate set")
    c.bound(prior["common"],w.RUN/"cpu/frame-10.bin")
    anchor=decode(checked(prior["common"]).read_bytes())
    need(hashes(anchor)==prior["arrays"] and assess(policy,anchor)==prior["neighbors"],"CPU B10")
    require_safe(prior["neighbors"],"CPU B10")
    for arm,row in prior["effective"].items():
        c.bound(row["arrays"],w.RUN/"reload"/f"frame-{arm}-zero.bin")
        arrays=decode(checked(row["arrays"]).read_bytes(),anchor)
        need(row["arm"]==arm and row["step"]==10 and row["baseline"]=="effective" and
             row["detail"] is switches(arm)["detail"] and
             c.encoded(row["switches"])==c.encoded(switches(arm)) and hashes(arrays)==row["hashes"] and
             component_changes(prior["arrays"],row["hashes"])==row["components"] and
             assess(policy,arrays)==row["neighbors"],"CPU candidate")
        require_safe(row["neighbors"],"CPU "+arm)


def probe(r,trial,sample,guard):
    raw={}
    failure={}
    def observe(stage,kind,grads):
        if stage=="complete" and kind=="generator":
            raw[r.jp.COMPONENTS_IN_ORDER[len(raw)]]=w.snap(grads)
    arm=trial.lineage["arm"]
    state=c.state_digests(trial)
    check_transform(trial,arm)
    need(not frozen(trial,arm),"probe transform")
    try:
        with sj.candidate(trial.g),r.driver.stage0_objective(r.profile,trial.g),r.driver.training_precision(trial.g,guard.check) as mode:
            proof=r.profile.zero_update_probe(trial.g,trial.d,sample,trial.channels,guard.check,event=observe,
                                              failure_evidence=failure)
        proof["trainingNumerics"]=r.driver.precision_receipt(mode)
        check_transform(trial,arm)
        need(proof["passed"] and
             proof["optimizerUpdates"]==0 and not proof["optimizerCreated"] and
             len(raw)==5 and c.state_digests(trial)==state,"inherited zero update")
        proof.update(arm=arm,detail=trial.g._natural_r1_detail,parent=state)
        if w.ID==w.ID_CONTINUE:
            proof["switches"]=switches(arm)
        put(w.folder/"probe.json",proof)
        return proof
    except BaseException:
        if raw:
            w.store_failure(raw)
        put(w.folder/"probe-failure.json",failure)
        raise



def hashes(arrays):
    return {key:digest(x.tobytes()) for key,x in arrays.items()}


def record(r,trial,samples,variants,inputs,targets,arm,k,policy,ref,calls,*,effective=False):
    common=k==10 and not effective
    tag="zero" if effective else str(k)
    successor=w.ID==w.ID_CONTINUE
    detail=expected_detail(arm,successor) and not common
    treatment=(CONTINUE_ARMS if successor else ARMS)[arm]
    primary=policy["arms"][0] if successor else "F"
    expanded=k in (10,*trial.lineage["endpoints"]) if successor else k in (10,20,30)
    need(k in policy["observations"] and (not effective or k==10 and (successor or arm=="J")) and
         trial.counts==dict(generator=k,discriminator=k),"observation cursor")
    check_transform(trial,arm,common)
    arrays,metrics,masks=collect(r,trial,samples,variants,inputs,targets,w.guard.check,expanded,calls)
    check_transform(trial,arm,common)
    with np.load(checked(c.read(w.RUN/"cpu/result.json")["masks"]),allow_pickle=False) as archive:
        need(set(archive.files)==set(masks) and all(np.array_equal(archive[key],x) for key,x in masks.items()),"region drift")
    if common:
        check_parent(arrays,policy)
    if arm!=primary and common:
        need(hashes(arrays)==hashes(ref),"arm inputs/precision")
        file=c.read(w.RUN/"first"/primary/"obs-10.json")["arrays"]
    else:
        raw=encode(arrays,ref)
        file=put(w.folder/f"frame-{tag}.bin",raw)
        copy=decode(checked(file).read_bytes(),ref)
        need(hashes(arrays)==hashes(copy),"codec")
    images=[]
    label_step="生效零步" if effective else "共同 B10" if common else f"累计 {k} 对"
    for key in ("fit",*r.hd.FIT):
        label="164 整图" if key=="fit" else "164/"+key
        images.append(image(r,f"{arm}-{tag}-{key}",arrays[key],f"{treatment} · {label_step} · "+label))
    data=dict(arm=arm,step=k,state=c.state_digests(trial),arrays=file,images=images,metrics=metrics,calls=dict(calls),
              hashes=hashes(arrays),resources=dict(w.guard.peaks),detail=detail,
              baseline="common" if common else "effective" if effective else "trained",
              host=w.host(False),at=c.now(),counts=dict(trial.counts))
    if successor:
        data.update(switches=switches(arm,common),neighbors=assess(policy,arrays,expanded))
        if effective:
            data["components"]=component_changes(hashes(ref),data["hashes"])
        put(w.folder/f"obs-{tag}.json",data)
        require_safe(data["neighbors"],f"{arm}/{tag}")
    elif not effective:
        put(w.folder/f"obs-{k}.json",data)
    return data,arrays


def verify_zero(row,anchor,policy=None):
    """Bind the actual zero-update treatment and the common B10 to the sealed arm."""
    arm=row["arm"]
    folder=w.RUN/"first"/arm
    c.bound(row["baseline"],folder/"obs-10.json")
    c.bound(row["zero"],folder/"obs-zero.json")
    common,zero=read(row["baseline"]),read(row["zero"])
    successor=w.ID==w.ID_CONTINUE
    primary=policy["arms"][0] if successor else "F"
    for frame,kind,detail in ((common,"common",False),(zero,"effective",expected_detail(arm,successor))):
        need(frame["step"]==10 and frame["counts"]==dict(generator=10,discriminator=10) and
             frame["arm"]==arm and frame["baseline"]==kind and frame["detail"] is detail and
             frame["state"]==row["parent"],"wrong zero-step identity")
    c.bound(common["arrays"],w.RUN/"first"/primary/"frame-10.bin")
    need(common["hashes"]==hashes(anchor),"wrong B10 arrays")
    if arm=="F" and not successor:
        need(zero==dict(common,baseline="effective"),"Full-Base differs from B10")
    else:
        c.bound(zero["arrays"],folder/"frame-zero.bin")
        values=decode(checked(zero["arrays"]).read_bytes(),anchor)
        need(hashes(values)==zero["hashes"] and values.keys()==anchor.keys(),"zero-step arrays")
        need(all(zero["hashes"][k]==common["hashes"][k] for k in anchor
                 if k.startswith(("terrain","soil_","ground_"))) and
             all(zero["hashes"][k]!=common["hashes"][k] for k in ("fit","002")),"zero-step treatment")
        if successor:
            need(component_changes(common["hashes"],zero["hashes"])==zero["components"],"wrong zero-step components")
            for frame,arrays,baseline in ((common,anchor,True),(zero,values,False)):
                need(c.encoded(frame["switches"])==c.encoded(switches(arm,baseline)) and
                     assess(policy,arrays)==frame["neighbors"],"zero-step protection")
                require_safe(frame["neighbors"],arm+" zero")
    return zero


def endpoint_frame(row,anchor,policy=None):
    arm,end=row["arm"],row["end"]
    successor=w.ID==w.ID_CONTINUE
    first=stage_bounds(policy,"first")[1]
    ends=(first,10+policy["pairsPerArm"]) if successor else (20,30)
    folder=w.RUN/("first" if end==first else "last")/arm
    tag="zero" if end==10 else str(end)
    c.bound(row["endpoint"],folder/f"obs-{tag}.json")
    frame=read(row["endpoint"])
    need(end in ends and frame["step"]==end and frame["arm"]==arm and
         frame["baseline"]==("effective" if end==10 else "trained") and
         frame["counts"]==row["counts"]==dict(generator=end,discriminator=end) and
         frame["detail"] is expected_detail(arm,successor) and frame["state"]==row["endStates"],"endpoint identity")
    c.bound(frame["arrays"],folder/f"frame-{tag}.bin")
    values=decode(checked(frame["arrays"]).read_bytes(),anchor)
    need(values.keys()==anchor.keys() and frame["hashes"]==hashes(values),"endpoint arrays")
    if successor:
        need(c.encoded(frame["switches"])==c.encoded(switches(arm)) and
             assess(policy,values)==frame["neighbors"],"endpoint safety")
        require_safe(frame["neighbors"],arm+" endpoint")
    return frame,values


def entrance_counts(start,arm):
    if w.ID==w.ID_CONTINUE:
        need(10<=start<=20 and arm in CONTINUE_ARMS,"1503 arm entry")
        return dict(G=27,D=3,native=34) if start==10 else dict(G=13,D=0,native=17)
    need(start in (10,20) and arm in ARMS,"arm entry")
    if start==20:
        return dict(G=1,D=0,native=1)
    draws=2 if arm=="J" else 1  # F's exact B10 also serves as its effective zero.
    return dict(G=1+draws*(5+len(CONTROLS)+1),D=3,native=draws*(7+len(CONTROLS)+len(EXTRA)))


def verify_training_frame(frame,arm,step,prediction,points=POINTS):
    successor=w.ID==w.ID_CONTINUE
    if successor:
        need(c.encoded(frame["switches"])==c.encoded(switches(arm)),"training switches")
        require_safe(frame["neighbors"],arm+" training")
    need(frame["arm"]==arm and frame["detail"] is expected_detail(arm,successor) and
         frame["step"]==max(k for k in points if k<step) and
         frame["baseline"]==("effective" if frame["step"]==10 else "trained"),
         "training treatment drift")
    if step==frame["step"]+1:
        need(prediction=={k:frame["hashes"][k] for k in ("002","036","038")},"training and observation disagree")


def update_groups(row):
    """Disjoint graph groups, including every object head in the object group."""
    members=row["groups"]
    need(frozenset(members["terrain"])==TERRAIN and frozenset(members["shared"])==SHARED and
         sorted(i for indices in members.values() for i in indices)==list(range(109)),"gradient ownership")
    names={"terrain":["terrain"],"shared":["shared"],"objects":[k for k in members if k not in ("terrain","shared")]}
    groups={}
    for label,keys in names.items():
        values={name:sum(row["roles"][key][name]["norm"]**2 for key in keys)**.5
                for name in ("raw","projected","actual")}
        need(all(np.isfinite(v) and v>0 for v in values.values()),"full-model gradient or displacement absent")
        groups[label]=dict(tensors=len(GROUPS[label]),**values)
    return groups


def replay_all(r,trial,samples,variants,inputs,targets,policy,frame,calls,label):
    arm=frame["arm"]
    check_transform(trial,arm)
    arrays,_,masks=collect(r,trial,samples,variants,inputs,targets,w.guard.check,True,calls)
    check_transform(trial,arm)
    with np.load(checked(c.read(w.RUN/"cpu/result.json")["masks"]),allow_pickle=False) as archive:
        need(set(archive.files)==set(masks) and all(np.array_equal(archive[k],x) for k,x in masks.items()),
             "reloaded region drift")
    evidence=dict(arm=arm,step=frame["step"],detail=trial.g._natural_r1_detail,
                  switches=switches(arm),neighbors=assess(policy,arrays),
                  hashes=hashes(arrays),state=c.state_digests(trial),at=c.now())
    if evidence["hashes"]!=frame["hashes"]:
        evidence["arrays"]=put(w.folder/(label+".bin"),encode(arrays))
    put(w.folder/(label+".json"),evidence)
    require_safe(evidence["neighbors"],arm+" "+label)
    need(all(evidence[k]==frame[k] for k in ("detail","switches","neighbors","hashes","state")),"reloaded output drift")
    return evidence


def enter_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,dev):
    phase=ticket["phase"]
    successor=w.ID==w.ID_CONTINUE
    need(phase in ("first","last") and arm in (policy["arms"] if successor else ARMS),"arm phase")
    start,end=stage_bounds(policy,phase)
    guard=w.guard=(w.install_guard(ticket,monitor,start,entrance=True) if successor
                   else w.install_guard(ticket,monitor,start))
    guard.check("entry" if dev is None else "arm_entry")
    if dev is None:
        dev=r.driver.device_install()
    trial,parent,initial=restore_parent(base,policy,arm,dev)
    arm_pin=digest((ticket["policy"]["sha256"]+arm).encode())
    trial.lineage["policySha256"]=arm_pin
    result=dict(arm=arm,treatment=(CONTINUE_ARMS if successor else ARMS)[arm],parent=initial,
                armPin=arm_pin,start=start,end=end,started=c.now(),
                inherited=SHA,inputs=policy["target"],device=str(dev))
    ref=None
    primary=policy["arms"][0] if successor else "F"
    if start>10 or arm!=primary:
        ref=decode(checked(c.read(w.RUN/"first"/primary/"obs-10.json")["arrays"]).read_bytes())
    guard.charge=True
    w.research_room(reserve=72*c.MIB)
    entrance=call_scope(arm,"entrance")
    expected_entrance=entrance_counts(start,arm)
    if start==10:
        with count_networks(trial,entrance,expected_entrance):
            select_transform(trial,arm)
            result["probe"]=probe(r,trial,samples[w.TARGET],guard)
            # Fixed B10 is measured with the original transform on both arms.
            select_transform(trial,arm,common=True)
            frame,ref=record(r,trial,samples,variants,inputs,targets,arm,start,policy,ref,entrance)
            result["baseline"]=c.binding(w.folder/"obs-10.json")
            select_transform(trial,arm)
            if successor or arm=="J":
                frame=record(r,trial,samples,variants,inputs,targets,arm,start,policy,ref,entrance,effective=True)[0]
            else:
                frame=dict(frame,baseline="effective")
            result["zero"]=c.binding(w.folder/"obs-zero.json") if successor else put(w.folder/"obs-zero.json",frame)
            need(verify_zero(result,ref,policy)==frame and result["probe"]["parent"]==initial,"zero-step publication")
    else:
        prior=read(read(ticket["previous"])["result"])["arms"][arm]
        need(prior["arm"]==arm and prior["end"]==start and prior["armPin"]==arm_pin and
             prior["parent"]==initial and prior["checkedReload"] is True,"prior segment")
        verify_zero(prior,ref,policy)
        result.update(baseline=prior["baseline"],zero=prior["zero"])
        lineage=trial.lineage
        del trial
        trial,_=child(base,lineage,parent,prior["checkpoint"],start,dev)
        need(c.state_digests(trial)==prior["endStates"] and signatures(trial)==prior["after"],"restored segment")
        frame,prev=endpoint_frame(prior,ref,policy)
        with count_networks(trial,entrance,expected_entrance):
            if successor:
                result["restored"]=replay_all(r,trial,samples,variants,inputs,targets,policy,frame,entrance,"restored")
            else:
                check_frame(prev,replay(r,trial,samples,inputs,entrance))
        result["prior"]=prior["checkpoint"]
        del prev
    need(entrance==expected_entrance and c.state_digests(trial)==frame["state"],"entry calls or state")
    check_transform(trial,arm)
    need(not frozen(trial,arm),"arm transform")
    result.update(initial=c.state_digests(trial),before=signatures(trial),entranceCalls=entrance)
    pending=dict(trial=trial,parent=parent,frame=frame,ref=ref,result=result,dev=dev)
    if successor:
        guard.check("segment_complete")
        result.update(entrancePeaks=dict(guard.peaks),switches=switches(arm))
        pending.update(rng=st.rng(),cudaRng=trial.accelerator()["rng"])
    return pending


def run_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,dev,*,ready=None):
    successor=w.ID==w.ID_CONTINUE
    start,end=stage_bounds(policy,ticket["phase"])
    if successor:
        need(ready is not None and ready["result"]["arm"]==arm,"unverified arm")
        guard=w.guard=w.install_guard(ticket,monitor,start)
        guard.charge=True
        guard.check("arm_entry")
        st.restore_rng(ready.pop("rng"))
        torch.cuda.set_rng_state(ready.pop("cudaRng"),0)
    else:
        ready=enter_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,dev)
        guard=w.guard
    trial,parent,frame,ref,result,dev=(ready.pop(k) for k in ("trial","parent","frame","ref","result","dev"))
    if successor:
        need(result["initial"]==c.state_digests(trial)==frame["state"] and signatures(trial)==result["before"],
             "state changed after preflight")
        require_safe(frame["neighbors"],arm+" entrance")
    observed=[]
    calls=call_scope(arm,"pairs")
    frames=[k for k in policy["observations"] if start<k<=end]
    expected=dict(G=2*(end-start)+sum(5+(len(CONTROLS)+1 if k==end else 3) for k in frames),
                  D=3*(end-start),native=len(r.hd.FIT)*(end-start)+sum(len(inputs["B"])+
                  (len(CONTROLS)+len(EXTRA) if k==end else 3) for k in frames))
    with count_networks(trial,calls,expected):
        for w.step in range(start+1,end+1):
            at=c.now()
            guard.check("before_pair")
            w.research_room(reserve=72*c.MIB)
            with sj.candidate(trial.g):
                check_transform(trial,arm)
                joint=r.Joint(trial.g,inputs,targets,"B",guard.check,native_calls=calls)
                try:
                    verify_training_frame(frame,arm,w.step,joint.meta["prediction"],policy["observations"])
                    if successor:
                        guard.authorized_step=w.step
                    with intervention(trial,arm,joint) as proof:
                        row=w.fit_step(trial,samples[w.TARGET],joint.extra,joint=joint,object_only=False)
                except BaseException:
                    data=st.serialize_checkpoint(dict(counts=trial.counts,optimizers=[_cpu_state(o.state_dict()) for o in (trial.go,trial.do)]))
                    put(w.folder/"failed-optimizers.pt.z",zlib.compress(data,1))
                    raise
            del joint
            if successor:
                guard.authorized_step=None
            row.update(intervention=proof,arm=arm,started=at,at=c.now(),resources=dict(guard.peaks),card=guard.latest["card"],
                       host=w.host(False),counts=dict(trial.counts),state=c.state_digests(trial))
            row["updateGroups"]=update_groups(row)
            put(w.folder/f"step-{w.step}.json.z",zlib.compress(c.encoded(row),5))
            if w.step in policy["observations"]:
                if w.step==end and not successor:
                    guard.charge=False
                frame=record(r,trial,samples,variants,inputs,targets,arm,w.step,policy,ref,calls)[0]
                observed.append(w.step)
            put(w.folder/"progress.json",dict(step=w.step,loss=row["loss"],observed=frame["step"],
                metrics=frame["metrics"],at=c.now(),resources=dict(guard.peaks)),replace=True)
    need(observed==frames and calls==expected and guard.completed==dict(D=end,G=end),"exact pair count")
    result.update(endStates=c.state_digests(trial),after=signatures(trial),calls=calls,counts=dict(trial.counts),
                  endpoint=result["zero"] if end==10 else c.binding(w.folder/f"obs-{end}.json"),
                  observed=observed,checkpoint=put(w.folder/"research.pt.z",pack(trial,arm,parent),reserve=c.MIB))
    lineage=trial.lineage
    del trial
    fresh,_=child(base,lineage,parent,result["checkpoint"],end,dev)
    need(c.state_digests(fresh)==result["endStates"] and signatures(fresh)==result["after"],"checkpoint drift")
    endframe,final=endpoint_frame(result,ref,policy)
    reload_calls=call_scope(arm,"reload")
    replay_count=dict(G=13,D=0,native=17) if successor else dict(G=1,D=0,native=1)
    with count_networks(fresh,reload_calls,replay_count):
        if successor:
            result["reloaded"]=replay_all(r,fresh,samples,variants,inputs,targets,policy,endframe,reload_calls,"reloaded")
        else:
            check_frame(final,replay(r,fresh,samples,inputs,reload_calls))
    result["reloadCalls"]=reload_calls
    need(reload_calls==replay_count and c.state_digests(fresh)==result["endStates"],"replay calls or state")
    guard.check("segment_complete")
    result.update(peaks=guard.peaks,checkedReload=True,finished=c.now())
    put(w.folder/"arm.json",result)
    return result,dev


def verify_continuation(gate,first):
    keys={"both","failure","storage","jobs","time","cumulative","cpu","finite","learning","neighbors",
          "stable","state","signal","cleanup","unconsumed","active"}
    need(gate["eligible"] is True and gate["first"]==first and set(gate["gates"])==keys and
         all(v is True for v in gate["gates"].values()),"continuation")


def execute(r,policy,base,samples,variants,inputs,targets,ticket,monitor,result):
    import gc
    phase=ticket["phase"]
    verify_policy(policy)
    need(ticket["runId"]==w.ID and phase in ("cpu","reload","first","last"),"research ticket")
    need(result["inputs"]==read(policy["inputs"]["parentResult"])["inputs"],"parent inputs")
    if phase in ("cpu","reload"):
        prepare(r,policy,base,samples,variants,inputs,targets,ticket,result)
        return
    if phase=="last":
        decision=w.RUN/"continuation.json"
        c.bound(ticket["continuation"],decision)
        gate=read(ticket["continuation"])
        verify_continuation(gate,ticket["previous"])
    parent=w.folder
    result["arms"]={}
    device=None
    pending={}
    def begin(arm):
        w.folder=parent/arm
        w.folder.mkdir()
        w.guard=None
        w.step=stage_bounds(policy,phase)[0]
        put(w.folder/"started.json",dict(at=c.now(),arm=arm,step=w.step,ticket=w.receipt))
    if w.ID==w.ID_CONTINUE:
        if phase=="first":
            verify_prepared(policy,read(read(ticket["previous"])["result"]))
        for arm in policy["arms"]:
            begin(arm)
            (w.folder/"entrance").mkdir()
            with w.sampler(w.folder/"entrance"):
                pending[arm]=enter_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,device)
            device=pending[arm]["dev"]
        first=pending[policy["arms"][0]]["result"]
        for k,item in pending.items():
            need(item["result"]["parent"]==first["parent"] and
                 (phase=="last" or item["result"]["before"]==first["before"]),"inconsistent parent")
            require_safe(item["frame"]["neighbors"],k+" preflight")
    for arm in policy["arms"]:
        if w.ID==w.ID_CONTINUE:
            w.folder=parent/arm
            w.step=stage_bounds(policy,phase)[0]
            w.guard=None
        else:
            begin(arm)
        with w.sampler(w.folder):
            row,device=run_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,device,
                               ready=pending.pop(arm,None))
        result["arms"][arm]=row
        del row
        gc.collect()
        torch.cuda.empty_cache()
        w.folder=parent
    if len(policy["arms"])==2:
        need(result["arms"]["F"]["parent"]==result["arms"]["J"]["parent"],"initial state conflict")



def fixed_inputs(r,trial,pkg,expected):
    """Read only the original registered train input. Reuse its verified low-resolution terrain."""
    s,_=trial.decode(w.TARGET)
    need(r.gate.sample_facts(s)==expected and s["split"]=="train","wrong verification input")
    row=pkg["variants"][0]
    raw=zlib.decompress(checked(row["file"]).read_bytes())
    need(row["key"]=="original" and digest(raw)==row["digest"] and
         row["table"]==s["objectInstanceTable"],"unbound original")
    x=torch.from_numpy(np.frombuffer(raw,dtype=np.uint8).reshape(23,768,1024).copy()).float()/255
    ch=trial.channels
    ground=s["conditions"].clone()
    ground[[ch.index(k) for k in sj.OBJECT_DEPENDENT_GROUND_CHANNELS]]=0
    detail=sj.terrain_contrast_basis(ground[None],ch,sj.NativeStageGeometry(0))[0]
    origin=dict(channels=tuple(ch),ground=ground,detail=detail,facts=x)
    scene=r.spatial.observation_scene(x,row["table"],ch,*r.profile.parent.validate_sample_ecology(s),origin)
    window=sj.window_at(scene,"002",(*r.hd.WINDOWS["002"],128,128))
    return {w.TARGET:s},{"B":{"002":window}}


def fixed_replay(r,trial,inputs,reference,arm):
    state=c.state_digests(trial)
    calls=call_scope(arm,"review")
    with count_networks(trial,calls,dict(G=1,D=0)):
        actual=replay(r,trial,*inputs,calls,values=True)
    errors={}
    for key,x in actual.items():
        y=reference[key]
        need(y.shape==x.shape and y.dtype==x.dtype==np.float32,"verification shape")
        errors[key]=float(np.max(np.abs(x-y)))
        need(errors[key]<1e-5,"CPU verification drift")
    trial.reader_check()
    need(c.state_digests(trial)==state and calls==dict(G=1,D=0,native=1),"verification mutation")
    return dict(errors=errors,calls=calls,outputs={k:digest(v.tobytes()) for k,v in actual.items()})


def review_observations(policy,row,anchor,stage,start,end):
    """Reconstruct every reached observation and its original intervention masks."""
    points=[k for k in policy["observations"] if start<k<=end]
    need(row["observed"]==points and row["start"]==start and row["end"]==end,"observation order")
    arm=row["arm"]
    folder=w.RUN/stage/arm
    proof=[]
    for step in points:
        frame=c.read(folder/f"obs-{step}.json")
        c.bound(frame["arrays"],folder/f"frame-{step}.bin")
        arrays=decode(checked(frame["arrays"]).read_bytes(),anchor)
        neighbors=assess(policy,arrays,step==end)
        need(frame["arm"]==arm and frame["step"]==step and frame["baseline"]=="trained" and
             frame["detail"] is switches(arm)["detail"] and
             frame["counts"]==dict(generator=step,discriminator=step) and
             c.encoded(frame["switches"])==c.encoded(switches(arm)) and
             hashes(arrays)==frame["hashes"] and neighbors==frame["neighbors"],"observed frame drift")
        require_safe(neighbors,f"{arm}/{step}")
        proof.append(dict(step=step,file=frame["arrays"],neighbors=neighbors))
    return proof


def verify_endpoint(r,policy,base,pkg,ticket,source,monitor):
    """No CUDA and no optimizer steps. The sealed GPU job already replayed bit-exactly on its device."""
    import os
    def guard():
        need(os.environ.get("CUDA_VISIBLE_DEVICES")=="" and not torch.cuda.is_initialized(),"CPU review only")
        need(time.time()<w.deadline and not (w.RUN/"cancel").exists(),"review stop")
        monitor()
        w.host(False)
    guard()
    verify_policy(policy)
    stage=ticket["phase"].removeprefix("review-")
    start,end=stage_bounds(policy,stage)
    need(ticket["phase"]=="review-"+stage and stage in ("first","last") and
         source["runId"]==ticket["runId"]==w.ID and source["phase"]==stage and
         source["pid"]!=os.getpid() and read(source["ticket"])["policy"]==ticket["policy"],"review origin")
    anchor=decode(checked(c.read(w.RUN/"first"/policy["arms"][0]/"obs-10.json")["arrays"]).read_bytes())
    inputs=None
    proofs={}
    for arm in policy["arms"]:
        guard()
        row=source["arms"][arm]
        need(row["end"]==end and row["arm"]==arm and row["treatment"]==policy["trainable"][arm] and
             row["checkedReload"] is True,"unsealed endpoint")
        trial,parent,initial=restore_parent(base,policy,arm,None)
        need(initial==row["parent"] and row["armPin"]==digest((ticket["policy"]["sha256"]+arm).encode()),"parent drift")
        verify_zero(row,anchor,policy)
        lineage=dict(trial.lineage,executionDevice="cuda:0",policySha256=row["armPin"])
        del trial
        trial,cuda_rng=child(base,lineage,parent,row["checkpoint"],end,None)
        identity=c.state_digests(trial)
        identity["cudaRng"]=cuda_rng
        need(identity==row["endStates"] and signatures(trial)==row["after"],"review state")
        frame,reference=endpoint_frame(row,anchor,policy)
        if inputs is None:
            inputs=fixed_inputs(r,trial,pkg,source["inputs"][w.TARGET])
        proofs[arm]=dict(checkpoint=row["checkpoint"],end=end,state=identity,frame=frame["arrays"],zero=row["zero"],
                         detail=trial.g._natural_r1_detail,endpoint=row["endpoint"],baseline=row["baseline"],
                         **fixed_replay(r,trial,inputs,reference,arm))
        if w.ID==w.ID_CONTINUE:
            check_transform(trial,arm)
            proofs[arm].update(switches=switches(arm),neighbors=frame["neighbors"],
                               observed=review_observations(policy,row,anchor,stage,start,end))
    guard()
    return dict(runId=w.ID,phase=ticket["phase"],pid=os.getpid(),ticket=w.receipt,source=ticket["previous"],
                arms=proofs,threads=torch.get_num_threads(),cuda=False,optimizerUpdates=0,checkedReload=True,
                executionState="completed",status="research_endpoint_verified")
