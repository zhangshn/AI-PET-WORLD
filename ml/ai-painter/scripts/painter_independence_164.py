"""Full-model spatial intervention in the existing managed experiment worker.

Policy-bound v6 and v8 execution. Closed v7 CPU observations remain readable.
"""
import heapq
import io
import re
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
FROZEN_ENCODING = "B10-bits-frozen-v1"
ZERO_ENCODING = "B10-zero-shorter-v1"
ZONES_SHA = "aa83f6fa1e9a63450ef209909a7b294e2ad37eb1833e6b3662b98cc4e7ce5699"
SWITCHES = {"detail":"_natural_r1_detail","intrinsic":"_natural_intrinsic",
            "composition":"_natural_composition","readout":"_natural_readout"}
PAIRED_SWITCHES = dict(SWITCHES,relative="_natural_relative")


def treatments_for_study():
    if w.ID in w.DUAL_IDS:
        return {"F":"Post-Readout","J":"Relative-Footprint-Luma"}
    return CONTINUE_ARMS


def switches(arm,common=False):
    need(arm in CONTINUE_ARMS,"unknown treatment arm")
    if w.ID in w.DUAL_IDS:
        return dict(detail=False,intrinsic=False,composition=not common,readout=not common,
                    relative=not common and arm=="J")
    return dict(detail=False,intrinsic=False,composition=not common,readout=not common and arm=="J")


def expected_detail(arm,successor):
    return switches(arm)["detail"] if successor else arm=="J"


def select_transform(trial,arm,common=False):
    if trial.lineage.get("runId") in w.SEGMENTED:
        need(trial.lineage["runId"]==w.ID,"crossed treatment")
        for name,value in switches(arm,common).items():
            setattr(trial.g,PAIRED_SWITCHES[name],value)
    else:
        trial.g._natural_r1_detail=not common and arm=="J"


def check_transform(trial,arm,common=False):
    if trial.lineage.get("runId") in w.SEGMENTED:
        need(trial.lineage["runId"]==w.ID,"crossed treatment")
        need(all(getattr(trial.g,PAIRED_SWITCHES[k],None) is v for k,v in switches(arm,common).items()),"arm transform")
    else:
        need(trial.g._natural_r1_detail is (not common and arm=="J"),"arm transform")


def window_start(policy):
    depth=(policy or {}).get("recovery",{}).get("window",{}).get("depth",0)
    need(type(depth) is int and 0<=depth<=97,"ordinary depth")
    if depth:
        need(policy["runId"]==w.ID_PAIRED and policy["storageContract"].get("adjustment")==c.STORAGE_K
             and depth+sum(policy["segments"])<=97,"ordinary window limit")
    return 10+depth


def stage_bounds(policy,phase):
    need(phase in ("first","last"),"unknown study segment")
    segments=policy["segments"] if w.ID in w.SEGMENTED else [10,10]
    i=int(phase=="last")
    need(i<len(segments),"unregistered segment")
    origin=window_start(policy)
    return origin+sum(segments[:i]),origin+sum(segments[:i+1])


def segment_schedule(segments,arms,continuous=False):
    """Only count draws that the bound worker will actually make, per arm for GPU stages."""
    need(type(segments) is list and 1<=len(segments)<=2 and all(type(n) is int for n in segments)
         and ((arms==["F","J"] and len(segments)==2 and segments[0]>=2 and segments[1]>=1 and sum(segments)<=97)
              if continuous else (segments==[0] or all(1<=n<=10 for n in segments))),"segment depth")
    points={10,11} if continuous else {k for k in POINTS if k<=10+sum(segments)}
    calls=dict(entrance=[27,3,34],reload=[13,0,17],cpu=[15,0,19],review=[1,0,1],
               verify=[15+13*len(arms),0,19+17*len(arms)])
    start=10
    for stage,n in zip(("first","last"),segments):
        if stage=="last":
            calls["next"]=[13,0,17]
        end=start+n
        if n:
            points.update((end,) if continuous else (start+1,end))
        ordinary=sum(start<k<end for k in points)
        calls[stage]=[2*n+13+8*ordinary,3*n,3*n+17+10*ordinary] if n else [0,0,0]
        start=end
    return sorted(points),calls


COMMON_ENCODING = "B10-common-exact-v1"
COMMON_SOURCES = {
    "cpu": dict(path=".runtime/ai-painter/learning-capacity-experiments/independence-164-v7/cpu/frame-10.bin",
                bytes=2726538, sha256="fde48b9bc176238e36d22995ffc63653675c32bd38bb7901ccedd370807714c0"),
    "gpu": dict(path=".runtime/ai-painter/learning-capacity-experiments/independence-164-v6/first/F/frame-10.bin",
                bytes=2752529, sha256="05a62ca32d466073ffbb3458a71c1564b355b70593667cd3180a51a2efc8972e"),
}


def common_encoding(policy):
    inputs=policy.get("inputs",{})
    keys={"cpu":"commonCpuFrame","gpu":"commonGpuFrame"}
    if "commonEncoding" not in policy:
        need(not any(k in inputs for k in keys.values()),"unbound common frame source")
        return False
    need(policy["commonEncoding"]==COMMON_ENCODING and policy.get("runId")==w.ID in w.SEGMENTED and
         all(c.encoded(inputs.get(k))==c.encoded(COMMON_SOURCES[name]) for name,k in keys.items()),
         "common frame contract")
    return True


def common_payload(policy,device,blob,*,restore):
    """Only a complete common B10 encoding can match an immutable dictionary."""
    need(device in COMMON_SOURCES and isinstance(blob,bytes),"common frame device or payload")
    prefix=COMMON_ENCODING.encode("ascii")+b"\n"
    if not common_encoding(policy):
        need(not blob.startswith(prefix),"unexpected common reference")
        return blob
    ref=COMMON_SOURCES[device]
    source=checked(ref).read_bytes()
    need(len(source)==ref["bytes"] and digest(source)==ref["sha256"] and
         not source.startswith(prefix),"common frame dictionary")
    marker=prefix+f'{device}\n{len(source)}\n{ref["sha256"]}\n'.encode("ascii")
    if restore:
        if blob.startswith(prefix):
            need(blob==marker,"common frame reference mismatch")
            return source
        need(blob!=source,"noncanonical common frame")
        return blob
    need(not blob.startswith(prefix),"nested common reference")
    return marker if blob==source else blob


def read_common(policy,device,item):
    raw=checked(item).read_bytes()
    need(digest(raw)==item["sha256"] and len(raw)==item["bytes"],"common frame file")
    return decode(common_payload(policy,device,raw,restore=True))


def compact_zero_enabled(policy):
    if policy is None or "zeroEncoding" not in policy:
        return False
    need(policy.get("runId")==w.ID in w.SEGMENTED and policy["zeroEncoding"]==ZERO_ENCODING,
         "zero encoding contract")
    return True


def verify_successor(policy):
    common_encoding(policy)
    compact_zero_enabled(policy)
    if w.ID in w.DUAL_IDS:
        paired_schedule(policy)
        need("checkpointEncoding" not in policy and policy["model"]=="spatial_joint_v1" and
             policy["factor"]=="relative-footprint-luma-v1" and policy["trainable"]==treatments_for_study() and
             c.encoded(policy["switches"])==c.encoded({k:switches(k) for k in policy["arms"]}) and
             policy["target"]==w.TARGET and policy["orderPerArm"]==[w.TARGET]*policy["pairsPerArm"] and
             c.encoded(policy["calls"]["diagnostic"])==c.encoded(dict(appearance=12,compose=14)) and
             policy["inputs"]["zones"]["sha256"]==ZONES_SHA and policy["retries"]==0 and
             policy["formalTraining"] is False and policy["publish"] is False,"paired research contract")
        return
    if rock_request(policy):
        need(trace_keys(policy)==ROCK_KEYS,"new instance trace requires a new study binding")
    arms=policy["arms"]
    mode=policy["mode"]
    segments=policy["segments"]
    need(arms in (["J"],["F","J"]) and mode==("observe" if segments==[0] else
         "paired" if len(arms)==2 else "single") and (mode!="observe" or len(arms)==1),"study mode")
    if "checkpointEncoding" in policy:
        need(mode=="observe" and policy["checkpointEncoding"]==FROZEN_ENCODING,"frozen encoding scope")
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


def partition(net, evidence, local, sources=None):
    params = list(net.parameters())
    terrain = (w.reach(evidence["terrainRgb"],params), w.reach(local[1],params))
    ground = set.union(*terrain)
    actual = (w.reach(evidence["objectResidualSum"],params), w.reach(local[2]+local[3],params))
    added = {}
    if sources is not None:
        need(len(sources)==2, "missing readout source")
        before = [w.reach(typed,params) | w.reach(base,params) for typed,base in sources]
        for key,src,dst,soil in zip(("fit","native"),before,actual,terrain,strict=True):
            # The readout depends on the ground without changing optimizer ownership.
            need(dst==src|soil and dst-src==TERRAIN, "changed readout dependency "+key)
            added[key] = sorted(dst-src)
        objects = set.union(*before)
    else:
        objects = set.union(*actual)
    need(len(params)==109 and ground==FIXED and objects-ground==ONLY and (ground & objects)==SHARED,
         "changed parameter ownership")
    return dict(shared=sorted(ground & objects), terrain=sorted(ground-objects), objects=sorted(objects-ground)),added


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
    need(version in ("independence-164-v3","independence-164-v4",R1,ID,*w.SEGMENTED) and
         lineage.get("runId",version)==version and lineage.get("arm",arm)==arm and
         (version not in w.SEGMENTED or lineage.get("runId")==w.ID==version and
          ("research" not in lineage or lineage.get("treatment")==treatments_for_study()[arm] and
           lineage.get("arm")==arm and lineage.get("origin")==SHA and
           c.encoded(lineage.get("switches"))==c.encoded(switches(arm)))),"unknown or crossed research")
    if version in (ID,*w.SEGMENTED):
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
    full=trial.lineage.get("runId") in (ID,*w.SEGMENTED)
    before=signatures(trial)
    proof={"arm":arm,"applied":0,"detail":getattr(trial.g,"_natural_r1_detail",False),"objectOnly":object_only}
    if full:
        check_transform(trial,arm)
        current=trial.lineage["runId"]
        if current in w.SEGMENTED:
            proof["switches"]=switches(arm)
        need(trial.lineage.get("research")==current and trial.lineage.get("arm")==arm and
             trial.lineage.get("treatment")==(treatments_for_study() if current in w.SEGMENTED else ARMS)[arm] and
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
    if trial.lineage.get("runId") in w.SEGMENTED:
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
    if trial.lineage.get("runId") in w.SEGMENTED:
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


def verify_frozen_state(row,parent):
    """A zero-update receipt and a self-consistent reload do not prove an unchanged B10."""
    before=row["before"]
    need(isinstance(before,dict) and set(before)=={"G","D","GBuffers","DBuffers"} and
         all(len(before[k])==n and all(type(s["step"]) is int and s["step"]==10 for s in before[k])
             for k,n in (("G",109),("D",14))),"frozen state layout")
    need(row["arm"]=="J" and row["start"]==row["end"]==10 and
         row["counts"]==dict(generator=10,discriminator=10) and
         row["calls"]==dict(G=0,D=0,native=0) and row["observed"]==[] and
         row["zero"]==row["endpoint"] and
         set(parent)=={"networks","adamw","rng","cudaRng","modes","counts","history"} and
         parent==row["parent"]==row["initial"]==row["endStates"] and
         c.encoded(before)==c.encoded(row["after"]),"frozen state changed")


def frozen_bits(lineage,arm):
    if "checkpointEncoding" not in lineage:
        return False
    need(lineage["checkpointEncoding"]==FROZEN_ENCODING and
         lineage.get("runId")==lineage.get("research")==w.ID_CONTINUE and
         lineage.get("mode")=="observe" and arm==lineage.get("arm")=="J" and
         c.encoded(lineage.get("endpoints"))==c.encoded([10]),"frozen encoding scope")
    return True


def delta_tensor(value, reference, *, inverse, unchanged=False):
    """Use integer arithmetic on FP32 storage. Never subtract floating-point values."""
    need(value.shape==reference.shape and value.device.type==reference.device.type=="cpu"
         and reference.dtype==torch.float32 and value.dtype==(torch.int32 if inverse else torch.float32),
         "checkpoint predictor binding")
    x=value.detach().contiguous().numpy().view(np.uint32)
    base=reference.detach().contiguous().numpy().view(np.uint32)
    if unchanged:
        need(np.isfinite(base.view(np.float32)).all() and
             (not x.any() if inverse else np.array_equal(x,base)),"frozen tensor changed")
    if inverse:
        u=(x>>1)^(-(x&1).astype(np.int32)).astype(np.uint32)
        return torch.from_numpy((base+u).view(np.float32))
    delta=x-base
    folded=(delta<<1)^(delta.view(np.int32)>>31).astype(np.uint32)
    return torch.from_numpy(folded.view(np.int32))


def checkpoint_transform(data,trial,parent,inverse):
    object_only=frozen(trial,data["arm"])
    compact=frozen_bits(trial.lineage,data["arm"])
    moments=("exp_avg","exp_avg_sq") if compact else ("exp_avg_sq",)
    for idx,net in enumerate((trial.g,trial.d)):
        for i,(name,_) in enumerate(net.named_parameters()):
            if object_only and idx==0 and i in FIXED:
                continue
            weights=data["models"][idx]
            weights[name]=delta_tensor(weights[name],parent["models"][idx][name],inverse=inverse,unchanged=compact)
            state=data["optimizers"][idx]["state"][i]
            original=parent["optimizers"][idx]["state"][i]
            for key in moments:
                state[key]=delta_tensor(state[key],original[key],inverse=inverse,unchanged=compact)


def full_layout(data,arm,trial):
    """All weights, buffers, moments and clocks are carried by a full child."""
    lineage=trial.lineage
    successor=lineage.get("runId") in w.SEGMENTED
    treatments=treatments_for_study() if successor else ARMS
    need(lineage.get("runId")==lineage.get("research") in (ID,*w.SEGMENTED) and lineage.get("arm")==arm and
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


# The on-disk format remains the length residue followed by one zlib stream.
# For a 32 MiB archive with 369 zero runs (29,936,544 bytes), splitting into
# four planes loses at most 2 * 1023 bytes per run per plane at block edges.
_FROZEN_CHUNK = 1024
_FROZEN_BLANKS = 26286
_FROZEN_WIRE = 12 + _FROZEN_BLANKS*20 + (32768-_FROZEN_BLANKS)*1029


def _frozen_wire(planes, original):
    """Use a bounded alternative only for oversized sparse frozen payloads."""
    if len(original)<=_FROZEN_WIRE or len(planes)>32*c.MIB:
        return original
    blank=bytes(_FROZEN_CHUNK)
    pieces=range(0,len(planes),_FROZEN_CHUNK)
    if sum(planes[i:i+_FROZEN_CHUNK]==blank for i in pieces)<_FROZEN_BLANKS:
        return original
    # A full flush leaves an independent byte-aligned, non-final DEFLATE
    # fragment. Every copy is interchangeable with a literal stored block.
    codec=zlib.compressobj(6,wbits=-15)
    zeros=codec.compress(blank)+codec.flush(zlib.Z_FULL_FLUSH)
    need(0<len(zeros)<=20,"frozen deflate block")
    out=bytearray([len(planes)%4,0x78,0x01])
    for i in pieces:
        block=planes[i:i+_FROZEN_CHUNK]
        if block==blank:
            out.extend(zeros)
        else:
            # Stored block: BFINAL=0, BTYPE=00, little-endian LEN and NLEN.
            n=len(block)
            out.append(0)
            out.extend(n.to_bytes(2,"little"))
            out.extend((n^65535).to_bytes(2,"little"))
            out.extend(block)
    out.extend(b"\x01\x00\x00\xff\xff")
    out.extend(zlib.adler32(planes).to_bytes(4,"big"))
    need(len(out)<=_FROZEN_WIRE,"frozen wire bound")
    return bytes(out)


# Four interleaved byte planes split each original zero span at most four
# ways. Discarding spans shorter than 64 loses at most 63 bytes per part.
_FROZEN_RUN_COUNT = 369*4
_FROZEN_RUN_MIN = 29936544-_FROZEN_RUN_COUNT*63
_FROZEN_LITERAL_MAX = 32*c.MIB-_FROZEN_RUN_MIN
_FROZEN_RUN_WIRE = (12+_FROZEN_LITERAL_MAX+5*(_FROZEN_LITERAL_MAX//65535+_FROZEN_RUN_COUNT+1)
                    +20*_FROZEN_RUN_COUNT+32*c.MIB//512)


def _frozen_runs(planes, original):
    """Use actual long zero spans without assuming checkpoint ZIP offsets."""
    if len(original)<=_FROZEN_RUN_WIRE or len(planes)>32*c.MIB:
        return original
    runs=heapq.nlargest(_FROZEN_RUN_COUNT,(
        (m.end()-m.start(),m.start()) for m in re.finditer(rb'\x00{64,}',planes)))
    if sum(n for n,_ in runs)<_FROZEN_RUN_MIN:
        return original
    out=bytearray([len(planes)%4,0x78,0x01])
    view=memoryview(planes)
    tail=0
    for n,i in sorted(runs,key=lambda item:item[1])+[(0,len(planes))]:
        while tail<i:
            end=min(i,tail+65535)
            size=end-tail
            out.append(0)
            out.extend(size.to_bytes(2,"little"))
            out.extend((size^65535).to_bytes(2,"little"))
            out.extend(view[tail:end])
            tail=end
        if n:
            codec=zlib.compressobj(6,wbits=-15)
            part=codec.compress(view[i:i+n])+codec.flush(zlib.Z_FULL_FLUSH)
            if not 0<len(part)<=20+n//512:
                return original
            out.extend(part)
        tail=i+n
    out.extend(b"\x01\x00\x00\xff\xff")
    out.extend(zlib.adler32(planes).to_bytes(4,"big"))
    return bytes(out) if len(out)<=_FROZEN_RUN_WIRE else original


def _frozen_candidates(planes, original):
    """Keep the shorter complete stream. Bound the extra buffer on dense data."""
    if len(planes)>32*c.MIB:
        return original
    codec=zlib.compressobj(level=3,strategy=zlib.Z_RLE)
    out=bytearray([len(planes)%4])
    view=memoryview(planes)
    for i in range(0,len(planes),262144):
        out.extend(codec.compress(view[i:i+262144]))
        if len(out)>=len(original):
            return _frozen_runs(planes,original)
    out.extend(codec.flush())
    return _frozen_runs(planes,bytes(out) if len(out)<len(original) else original)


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
    if trial.lineage.get("runId") in (ID,*w.SEGMENTED):
        data.update(encoding="B10-bits-full-v2",detail=trial.g._natural_r1_detail)
        if trial.lineage["runId"] in w.SEGMENTED:
            check_transform(trial,arm)
            encoding=FROZEN_ENCODING if frozen_bits(trial.lineage,arm) else "B10-bits-full-v3"
            data.update(encoding=encoding,switches=switches(arm))
        full_layout(data,arm,trial)
    checkpoint_transform(data,trial,parent,False)
    raw=st.serialize_checkpoint(data)
    planes=b"".join(raw[i::4] for i in range(4))
    wire=bytes([len(raw)%4])+zlib.compress(planes,3)
    if data["encoding"]==FROZEN_ENCODING:
        return _frozen_wire(planes,_frozen_candidates(planes,wire))
    return wire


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
    full=trial.lineage.get("runId") in (ID,*w.SEGMENTED)
    if full or trial.lineage.get("runId")==R1 or "encoding" in x:
        expected="B10-bits-full-v3" if trial.lineage.get("runId") in w.SEGMENTED else (
            "B10-bits-full-v2" if full else "B10-bits-v1")
        if frozen_bits(trial.lineage,arm):
            expected=FROZEN_ENCODING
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


def _encode_block(delta):
    delta[:,:,1:] -= delta[:,:,:-1]
    delta[:,1:] -= delta[:,:-1]
    folded = (delta << 1) ^ (delta.view(np.int32) >> 31).astype(np.uint32)
    raw = folded.reshape(-1).view(np.uint8).reshape(-1,4).T.tobytes()
    return zlib.compress(raw, 6)


def encode(arrays,parent=None,*,compact_zero=False):
    """Predict integer bit patterns, not approximate pixel values. Verify every decoded byte."""
    import json
    need(type(compact_zero) is bool, "invalid observation codec")
    if compact_zero:
        need(isinstance(parent, dict) and arrays and list(parent)==list(arrays), "missing or reordered zero baseline")
        for name, a in arrays.items():
            ref = parent[name]
            need(isinstance(ref, np.ndarray) and ref.dtype==np.float32 and ref.shape==a.shape and
                 np.isfinite(ref).all(), "invalid zero baseline")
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
        blob = _encode_block(delta)
        entry = [name, list(a.shape), mode, len(blob), digest(a.tobytes())]
        if compact_zero and not mode.startswith("@"):
            # Both predictors are legal on the same effective-zero frame.
            # Count the serialized entry, including the length field itself.
            other = _encode_block(v - parent[name].view(np.uint32))
            alt = [name, list(a.shape), "@"+name, len(other), entry[-1]]
            if len(other)+len(json.dumps(alt, separators=(",",":"))) < (
                    len(blob)+len(json.dumps(entry, separators=(",",":")))):
                entry, blob = alt, other
        blocks.append(blob)
        spec.append(entry)
    header=json.dumps(spec,separators=(",",":")).encode()
    return len(header).to_bytes(4,"little")+header+b"".join(blocks)


def _inflate_exact(blob, size, reason):
    stream = zlib.decompressobj()
    try:
        data = stream.decompress(blob, size+1)
    except zlib.error as exc:
        raise ValueError(reason) from exc
    need(len(data) == size and stream.eof and not stream.unused_data and not stream.unconsumed_tail, reason)
    return data


def decode(raw,parent=None):
    import json
    need(len(raw) >= 4, "observation header")
    pos = 4 + int.from_bytes(raw[:4], "little")
    need(4 < pos <= min(len(raw), 4+65536), "observation header")
    try:
        entries = json.loads(raw[4:pos].decode("utf-8"))
    except (UnicodeError, RecursionError, ValueError) as exc:
        raise ValueError("observation header") from exc
    need(isinstance(entries, list) and entries, "empty observation")
    # Check the entire inventory before expanding even the first block.
    names = set()
    total, end = 0, pos
    for item in entries:
        need(isinstance(item, list) and len(item) == 5, "observation entry")
        name, shape, mode, length, sha = item
        need(isinstance(name, str) and name and name not in names and
             shape in ([3,128,128],[3,192,256]) and all(type(n) is int for n in shape) and
             isinstance(mode, str) and mode and type(length) is int and length > 0 and
             isinstance(sha, str) and len(sha) == 64 and all(c in "0123456789abcdef" for c in sha),
             "observation size or identity")
        names.add(name)
        total += 4*shape[0]*shape[1]*shape[2]
        end += length
        need(total <= 64*1024**2 and end <= len(raw), "observation size")
    need(end == len(raw), "trailing observation")
    arrays={}
    for name,shape,mode,length,sha in entries:
        size = 4*shape[0]*shape[1]*shape[2]
        part = _inflate_exact(raw[pos:pos+length], size, "observation compression")
        pos+=length
        z=np.frombuffer(part,np.uint8).reshape(4,-1).T.copy().view(np.uint32).reshape(shape)
        delta=(z>>1)^(-(z&1).astype(np.int32)).astype(np.uint32)
        np.cumsum(delta,axis=1,dtype=np.uint32,out=delta)
        np.cumsum(delta,axis=2,dtype=np.uint32,out=delta)
        if mode.startswith("@"):
            need(parent is not None and mode[1:] in parent and isinstance(parent[mode[1:]], np.ndarray) and
                 parent[mode[1:]].dtype == np.float32 and parent[mode[1:]].shape == delta.shape and
                 np.isfinite(parent[mode[1:]]).all(), "delta parent")
            delta+=parent[mode[1:]].view(np.uint32)
        elif mode!="xy":
            ref=mode.removeprefix("east:")
            need(ref in arrays and arrays[ref].shape==delta.shape,"control baseline shape")
            anchor=arrays[ref].view(np.uint32)
            delta+=np.roll(anchor,-40,axis=2) if mode.startswith("east:") else anchor
        need(digest(delta.tobytes())==sha,"lossless observation mismatch")
        arrays[name]=delta.view(np.float32)
        need(np.isfinite(arrays[name]).all(), "nonfinite observation")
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


def check_east_overlap(arrays, name):
    # The two renders cover the same 88 columns at different local indices.
    original = name == "originEast"
    pairs = (("002" if original else "native_move002", "native_"+name),
             ("terrain002" if original else "ground_move002", "ground_"+name))
    for west,east in pairs:
        for key in (west,east):
            plane = arrays.get(key)
            need(isinstance(plane,np.ndarray) and plane.shape == (3,128,128) and
                 plane.dtype == np.float32 and np.isfinite(plane).all(), "missing or invalid control "+key)
        need(np.max(np.abs(arrays[west][:,:,40:]-arrays[east][:,:,:88])) < np.float32(1e-5),
             "native east overlap mismatch "+east)


def neighbor_drift(arrays,zones,expanded):
    """Use every original core pixel once. A map cell carries its 4x4 overlap area."""
    windows,boxes=zones["windows"],zones["footprints"]
    need(set(boxes)=={f"{k:03}" for k in range(1,53)} and
         all(key in windows for key in ("002","036","038")),"missing neighbor mask")
    for x,y,width,height in boxes.values():
        need(all(type(v) is int for v in (x,y,width,height)) and x>=0 and y>=0 and
             width>0 and height>0 and x+width<=1024 and y+height<=768,"invalid neighbor bounds")
    result=dict(checks=0,max=0.,worst=None,failures=[])
    # The original interior owns the overlap. Only the newly exposed strip
    # contributes an additional native check. The map has no second window.
    names = CONTROLS + ("moveEast",) if expanded else (k for k in CONTROLS if k.startswith("remove"))
    for name in names:
        east = name == "moveEast"
        target=control_target(name)
        x0,y0=windows[target]
        need(type(x0) is type(y0) is int and 0<=x0<=896 and 0<=y0<=640,"invalid neighbor window")
        if east:
            x0 += 40
            need(x0<=896,"invalid east window")
        delta={}
        views = [(1,"native_originEast" if east else target,"native_"+name,(3,128,128))]
        if not east:
            views.append((4,"fit","ctl_"+name,(3,192,256)))
        for scale,original,control,shape in views:
            for k in (original,control):
                need(k in arrays and isinstance(arrays[k],np.ndarray) and arrays[k].shape==shape and
                     arrays[k].dtype==np.float32 and np.isfinite(arrays[k]).all(),"missing or invalid control "+k)
            if east:
                check_east_overlap(arrays, "originEast")
                check_east_overlap(arrays, "moveEast")
            delta[scale]=np.abs(arrays[original].astype(np.float64)-arrays[control])
            if name=="renumber":
                peak=float(delta[scale].mean(axis=0).max())
                old=float(np.abs(arrays[original]-arrays[control]).mean(axis=0).max())
                if drift_violation(peak,renumber=True) or drift_violation(old,renumber=True):
                    result["failures"].append(dict(name=name,scale=scale,key="all",peak=peak,fp32Peak=old))
        for key,(x,y,width,height) in sorted(boxes.items()):
            if key==target:
                continue
            for scale in delta:
                if scale==1:
                    left,right=max(116-40 if east else 12,x-x0),min(116,x+width-x0)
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


# This declaration selects evidence only, never rendering, labels or optimizer inputs.
ROCK_KEYS=("036","038")
ROCK_FIELDS={"inputs":23,"code":8,"transport":8,"permit":1,"taper":1,"strength":1,"weight":1,
             "value":8,"alpha":1,"typed":3,"raw_base":3}
ROCK_REQUEST=dict(schema="frozen-rock-fields-v2",subjects=list(ROCK_KEYS),scales=[1,4],
                  role="object_rock",fields=list(ROCK_FIELDS.items()))


OBJECT_REQUEST=dict(schema="frozen-object-fields-v3",subjects=["002",*ROCK_KEYS],scales=[1,4],
                    roles=["object_tree","object_rock","object_rock"],
                    sites=[[8170,483],[2444,156],[1890,120]],fields=list(ROCK_FIELDS.items()))
TRANSPORT_FIELDS=("transport","permit","taper","strength","weight")


def trace_keys(policy):
    request=policy["calls"]["instanceTrace"]
    for schema in (ROCK_REQUEST,OBJECT_REQUEST):
        if c.encoded(request)==c.encoded(schema):
            return tuple(schema["subjects"])
    need(False,"instance trace contract")


def rock_request(policy):
    if "instanceTrace" not in policy["calls"]:
        return False
    trace_keys(policy)
    return True


ROCK_FRAME={"typed_sum":"typed","ground":"terrain","base":"base","rgb":""}


def rock_frame(frames,key,step,xy):
    x,y=xy
    side=128//step
    result={}
    for name,prefix in ROCK_FRAME.items():
        if step==1:
            a=frames[prefix+key]
        else:
            a=frames[prefix or "fit"][:,y//step:y//step+side,x//step:x//step+side]
        need(a.shape==(3,side,side) and a.dtype==np.float32 and np.isfinite(a).all(),
             "instance trace frame geometry")
        result[name]=a.tobytes()
    return result


def rock_geometry(key,step,xy,table,*,compact=False):
    hits=[item for item in table if item["objectId"].rsplit(":",1)[-1]==key]
    role=OBJECT_REQUEST["roles"][OBJECT_REQUEST["subjects"].index(key)] if compact else "object_rock"
    need(len(hits)==1 and hits[0]["kind"]==role.removeprefix("object_") and
         sum(item["value"]==hits[0]["value"] for item in table)==1,"instance trace identity")
    side=128//step
    x,y=xy
    box=hits[0]["footprint"]
    radius=sj.SUPPORT_RADIUS[role]*(4//step)
    def axis(start,length,limit):
        first=(start+step-1-step//2)//step
        last=(start+length-1-step//2)//step
        need(0<=first<=last<limit//step,"empty instance trace extent")
        origin=(first+last)//2-side//2
        return origin,max(0,first-radius)-origin,min(limit//step,last+1+radius)-origin
    u,l,r=axis(box["x"],box["width"],1024)
    v,t,b=axis(box["y"],box["height"],768)
    extra=side//2 if role=="object_tree" else 0
    need(x%step==y%step==0,"instance trace extent")
    meta=dict(key=key,role=role,objectId=hits[0]["objectId"],instance=hits[0]["value"],
              step=step,rect=[u,v-extra,side,side+extra],window=[x//step,y//step,side,side])
    if compact:
        sites=OBJECT_REQUEST["sites"][OBJECT_REQUEST["subjects"].index(key)][(1,4).index(step)]
        need(0<=l<r<=side and 0<=t<b<=side and (r-l)*(b-t)==sites,"instance trace support")
        meta.update(codeRect=[u,v,side,side],support=[l,t,r-l,b-t])
    return meta


def trace_size(meta):
    _,_,w,h=meta["rect"]
    n=w*w
    raw=4*(n*sum(ROCK_FIELDS.values())+w*(h-w)*sum(ROCK_FIELDS[k] for k in TRANSPORT_FIELDS))
    if "support" not in meta:
        return raw,raw
    _,_,a,b=meta["support"]
    return raw,raw-4*31*n+24*n+32*a*b


def pack_trace(raw,meta):
    """Keep the original FP32 digest. No lossy conversion or missing signed zeros."""
    if "support" not in meta:
        return raw
    n=meta["rect"][2]
    l,t,w,h=meta["support"]
    flat=np.frombuffer(raw,dtype="<f4")
    inputs=flat[:23*n*n]
    octets=np.rint(inputs*255).astype(np.uint8)
    need((octets.astype("<f4")/255).tobytes()==inputs.tobytes(),"instance trace input bytes")
    code=flat[23*n*n:31*n*n].reshape(8,n,n)
    outside=code.copy()
    outside[:,t:t+h,l:l+w]=0
    need(not outside.any() and (np.abs(code)<=1).all(),"instance trace code support")
    signs=np.packbits(np.signbit(code),bitorder="little")
    return octets.tobytes()+signs.tobytes()+code[:,t:t+h,l:l+w].tobytes()+raw[124*n*n:]


def unpack_trace(data,meta):
    if "support" not in meta:
        return data
    n=meta["rect"][2]
    l,t,w,h=meta["support"]
    inputs=np.frombuffer(data,np.uint8,count=23*n*n).astype("<f4")/255
    mask=np.frombuffer(data,np.uint8,count=n*n,offset=23*n*n)
    signs=np.unpackbits(mask,bitorder="little").reshape(8,n,n)
    code=(signs.astype("<u4")<<31).view("<f4")
    pos=24*n*n
    code[:,t:t+h,l:l+w]=np.frombuffer(data,"<f4",count=8*w*h,offset=pos).reshape(8,h,w)
    need(np.array_equal(np.signbit(code),signs) and (np.abs(code)<=1).all(),"instance trace code signs")
    return inputs.tobytes()+code.tobytes()+data[pos+32*w*h:]


def check_compact_permission(meta, table, u, v, permit, taper):
    """Recompute the whole permission plane, including unobserved crown rows."""
    step = meta["step"]
    left, top, side, height = meta["rect"]
    x = np.arange(left, left+side)[None, :]
    y = np.arange(top, top+height)[:, None]
    valid = (x >= 0) & (x < 1024//step) & (y >= 0) & (y < 768//step)
    own = np.zeros_like(valid)
    owner = np.full(valid.shape, -1, dtype=np.int8)
    distance = np.zeros(valid.shape, dtype=np.int32)
    radius = np.ones_like(distance)
    roles = sj.TYPED_ROLES

    def axis(grid, start, span, limit):
        samples = np.arange(limit//step)*step+step//2
        core = np.flatnonzero((samples >= start) & (samples < start+span))
        need(core.size > 0, "instance trace permission core")
        origin = (core[0]+core[-1])//2-side//2
        return (np.maximum(0, np.maximum(core[0]-grid, grid-core[-1])),
                (grid >= origin) & (grid < origin+side))

    for obj in table:
        role = sj.ROLE_BY_KIND[obj["kind"]]
        rank = roles.index(role)
        r = sj.SUPPORT_RADIUS[role]*(4//step)
        box = obj["footprint"]
        dx, inside_x = axis(x, box["x"], box["width"], 1024)
        dy, inside_y = axis(y, box["y"], box["height"], 768)
        d = np.maximum(dx, dy)
        cover = valid & inside_x & inside_y & (d <= r)
        if obj["objectId"] == meta["objectId"]:
            own = cover
            edge = box["y"]
        # Compare normalized distances exactly. Ties use typed role order,
        # not instance order. Other instances of this role may win the cell.
        lhs, rhs = d*radius, distance*r
        better = cover & ((owner < 0) | (lhs < rhs) | ((lhs == rhs) & (rank < owner)))
        owner[better], distance[better], radius[better] = rank, d[better], r

    expected = own & (owner == roles.index(meta["role"]))
    xy = np.stack(np.broadcast_arrays(u[None, :], v[:, None]))
    if height > side:
        air = (np.abs(xy[0]) < 1) & (xy[1] > -1) & ((y+.5)*step < edge)
        expected |= valid & air & (owner < 0)
    need(np.array_equal(permit, expected), "instance trace permission")
    expected_taper = (sj._radial_taper(xy)*expected).astype(np.float32)
    need(np.array_equal(taper, expected_taper), "instance trace taper")


def original_trace_conditions(policy, table):
    """Read the pinned compilation independently of the tensors being published."""
    from PIL import Image
    from ai_painter.complete_world.stage4_semantic_transport_v2 import FORMAL_CONDITION_CHANNEL_ORDER as order
    inputs = policy["inputs"]
    need("parentPackage" in inputs and "conditions" in inputs and "previousPolicy" in inputs,
         "instance trace input binding")
    package = read(inputs["parentPackage"])
    originals = [v for v in package["variants"] if v["key"] == "original"]
    need(package["policy"] == inputs["previousPolicy"] and len(originals) == 1, "instance trace original")
    original, = originals
    need(original["table"] == table, "instance trace original table")
    source = read(inputs["conditions"])
    need(source["sample"] == policy["target"] and set(source["channels"]) == set(order),
         "instance trace input contract")
    blob = checked(original["file"]).read_bytes()
    need(len(blob) == original["file"]["bytes"], "instance trace input length")
    raw = _inflate_exact(blob, 23*768*1024, "instance trace input compression")
    need(digest(raw) == original["digest"], "instance trace input digest")
    native = np.frombuffer(raw, dtype=np.uint8).reshape(23, 768, 1024)
    grid = np.empty((23, 192, 256), np.uint8)
    for i, name in enumerate(order):
        item = source["channels"][name]
        need(item["continuous"] is (i >= 15) and item["original"] == digest(native[i]),
             "instance trace input plane " + name)
        method = Image.Resampling.BILINEAR if item["continuous"] else Image.Resampling.NEAREST
        grid[i] = np.asarray(Image.fromarray(native[i]).resize((256, 192), method))
    return {1: native, 4: grid}


def check_trace_source(raw, meta, source):
    left, top, side, height = meta["codeRect"]
    need(source is not None and left >= 0 and top >= 0 and side == height, "instance trace input binding")
    crop = source[meta["step"]][:, top:top+side, left:left+side]
    need(crop.shape == (23, side, side), "instance trace input extent")
    expected = crop.astype("<f4")/np.float32(255)
    expected[14] = crop[14] == meta["instance"]
    expected[15:17] = 0
    need(raw[:expected.nbytes] == expected.tobytes(), "instance trace input source")


def check_compact_inputs(inputs, meta, table):
    """Project the complete table into the private, coordinate-free appearance crop."""
    left, top, side, _ = meta["codeRect"]
    step = meta["step"]

    def span(origin, start, length):
        def bound(pixel):
            return max(0, min(side, (pixel-step//2+step-1)//step-origin))
        return slice(bound(start), bound(start+length))

    occupied = np.zeros((side, side), dtype=bool)
    roles = np.zeros((3, side, side), dtype=bool)
    subject = np.zeros_like(occupied)
    for obj in table:
        box = obj["footprint"]
        region = (span(top, box["y"], box["height"]), span(left, box["x"], box["width"]))
        need(not occupied[region].any(), "instance trace input overlap")
        occupied[region] = True
        role = sj.TYPED_ROLES.index(sj.ROLE_BY_KIND[obj["kind"]])
        roles[role][region] = True
        if obj["objectId"] == meta["objectId"]:
            subject[region] = True

    # The formal order keeps the world occupancy planes in slots 9..12.
    need(np.array_equal(inputs[9], occupied) and np.array_equal(inputs[10:13], roles),
         "instance trace input occupancy")
    need(np.array_equal(inputs[14], subject), "instance trace input identity")
    need(not inputs[15:17].any(), "instance trace input coordinates")


def check_compact_transport(raw, meta, table):
    """Verify the local code on the full propagation extent, before window cropping."""
    left, top, side, height = meta["rect"]
    step = meta["step"]
    record, = (r for r in table if r["objectId"] == meta["objectId"])
    box = record["footprint"]
    a, b = box["width"]/2, box["height"]/2
    cx, cy = box["x"]+a, box["y"]+b
    radius = 4*sj.SUPPORT_RADIUS[meta["role"]]+2
    rx, ry = a+radius, b+radius
    extra = height-side
    up = max(ry, min(120., b+5*a)) if extra else ry
    xx = (np.arange(side, dtype=np.float32)+left+.5)*step
    yy = (np.arange(height, dtype=np.float32)+top+.5)*step
    u, v = (xx-cx)/rx, (yy-cy)/np.where(yy < cy, up, ry)
    fields = np.frombuffer(raw, "<f4")
    n, m = side*side, height*side
    code = fields[23*n:31*n].reshape(8, side, side).astype(np.float64)
    planes = fields[31*n:31*n+12*m].reshape(12, height, side)
    transport = planes[:8]
    permit, taper, strength, weight = planes[8:]
    check_compact_permission(meta, table, u, v, permit, taper)
    check_compact_inputs(fields[:23*n].reshape(23, side, side), meta, table)

    def sample(width, height):
        # The original kernels are uploaded as FP32. Use FP64 only for the
        # independent products and normalization, not to move a sample point.
        x = sj._sample(xx, cx+u*width, step).astype(np.float32).astype(np.float64)
        y = sj._sample(yy[extra:], cy+v*height, step).astype(np.float32).astype(np.float64)
        return (y @ code) @ x.T, (y @ np.abs(code)) @ x.T

    near, source_near = sample(rx-3, ry-3)
    far, source_far = sample(a, b)
    joint = near+far
    normalized = joint/np.sqrt(.01+np.mean(joint**2, axis=0))
    need(not transport[(source_near+source_far)==0].any() and
         np.max(np.abs(normalized-transport)) <= 1e-5, "instance trace transport")
    expected = 1/(1+np.exp(transport[1].astype(np.float64)-transport[0]))
    need(np.max(np.abs(expected-strength)) <= 4*np.finfo(np.float32).eps and
         ((0 <= strength) & (strength <= 1)).all(), "instance trace strength")
    need(((permit==0) | (permit==1)).all() and ((0 <= taper) & (taper <= permit)).all() and
         np.array_equal(weight, taper*strength), "instance trace weighting")


def relative_coordinates(table, window, step):
    """Reconstruct both axes from world facts, independent of model records."""
    x,y,w,h=window
    col=(x+np.arange(w))*step
    row=(y+np.arange(h))*step
    result=np.zeros((2,h,w),np.float64)
    occupied=np.zeros((h,w),bool)
    for obj in table:
        f=obj["footprint"]
        a,b=f["width"]/2,f["height"]/2
        dx=col+step*.5-(f["x"]+a)
        dy=row+step*.5-(f["y"]+b)
        ix=col+step//2-f["x"]
        iy=row+step//2-f["y"]
        inside=((0<=ix)&(ix<f["width"]))[None,:] & ((0<=iy)&(iy<f["height"]))[:,None]
        if not inside.any():
            continue
        need(not (occupied & inside).any(),"relative footprint intersection")
        occupied |= inside
        pad={"rock":18,"tree":34,"grass_detail":26,"shrub":26}[obj["kind"]]
        top=max(b+pad,min(120.,b+5*a)) if obj["kind"]=="tree" else b+pad
        u=dx/(a+pad)
        v=dy/np.where(dy<0,top,b+pad)
        result[0]+=inside*u[None,:]
        result[1]+=inside*v[:,None]
    return result


def check_instance_chroma(raw, ground, total, base, position=None):
    """Check the full J window independently of the model and its final RGB."""
    g = np.clip(ground, float(np.float32(1e-5)), float(np.float32(1-1e-5)))
    z = np.log(g) - np.log1p(-g) + total
    exp = np.exp(-np.abs(z))
    normal = np.array([.2126, .7152, .0722])[:, None, None] * exp / (1+exp)**2
    delta = raw.astype(np.float64) - raw[1]
    neutral = (normal*delta).sum(0) / np.maximum(normal.sum(0), 1e-12)
    chroma = delta - neutral
    if position is not None:
        chroma += .25*(position[0]*delta[0]+position[1]*delta[2])
    limit = np.abs(raw).max(0)
    peak = np.maximum(np.abs(chroma).max(0), 1e-12)
    expected = chroma*np.minimum(1., limit/peak)
    need(not base[:, (delta == 0).all(0)].any(), "instance trace neutral footprint")
    need((np.abs(base) <= limit).all() and (np.abs(expected-base) < 1e-5).all(), "instance trace chroma")


def check_compact_readout(raw, meta, table, frame, common_base, stage):
    """Verify world-aligned CPU category fields against the matching frame."""
    step = meta["step"]
    x, y, side, _ = meta["window"]
    n = side*side
    m = side*meta["rect"][3]
    fields = np.frombuffer(raw, "<f4")
    planes = fields[31*n:31*n+12*m].reshape(12, -1, side)
    window = fields[31*n+12*m:].reshape(15, side, side)
    value, alpha, typed, raw_base = window[:8], window[8], window[9:12], window[12:]
    # Only the traced instance's own weight and features extend by zero.
    # A peer can still write there. Include even unassigned peer support
    # and unoccupied crown candidates when proving a site is isolated.
    cols = x+np.arange(side)[None, :]
    rows = y+np.arange(side)[:, None]
    peer = np.zeros_like(alpha, dtype=bool)
    for obj in table:
        if obj["objectId"] == meta["objectId"] or sj.ROLE_BY_KIND[obj["kind"]] != meta["role"]:
            continue
        region = obj["footprint"]
        l, t, width, h = (region[k] for k in ("x", "y", "width", "height"))
        r = sj.SUPPORT_RADIUS[meta["role"]]*4
        xx = cols*step+step//2
        yy = rows*step+step//2
        peer |= (l-r <= xx) & (xx < l+width+r) & (t-r <= yy) & (yy < t+h+r)
        if obj["kind"] == "tree":
            up = max(h/2+r+2, min(120., h/2+5*width/2))
            dy = (rows+.5)*step-t
            peer |= (np.abs((cols+.5)*step-l-width/2) < width/2+r+2) & (dy < 0) & (dy > h/2-up)

    weight = np.zeros_like(alpha)
    feature = np.zeros_like(value)
    dst, src = sj._overlap(meta["window"], meta["rect"])
    weight[dst] = planes[11][src]
    feature[:, dst[0], dst[1]] = planes[:8, src[0], src[1]]
    feature *= weight
    feature /= np.maximum(weight, .25)
    need(((weight <= alpha) & (alpha <= 1)).all() and np.array_equal(weight[~peer], alpha[~peer]),
         "instance trace alpha")
    need(not value[:, alpha == 0].any() and np.array_equal(value[:, ~peer], feature[:, ~peer]),
         "instance trace feature")

    def read_field(name):
        return np.frombuffer(frame[name], "<f4").reshape(3, side, side)

    total = read_field("typed_sum")
    # Native support is partitioned by role and only trees may extend
    # into vacant air. A different role may write where this one is absent.
    need((np.abs(typed) <= alpha).all() and np.array_equal(typed[:, alpha > 0], total[:, alpha > 0]),
         "instance trace category")
    need(digest(raw_base.tobytes()) == common_base, "instance trace footprint")
    base = read_field("base")
    ground = read_field("ground").astype(np.float64)
    need(stage in ("common", "F", "J"), "instance trace stage")
    if stage == "common":
        need(base.tobytes() == raw_base.tobytes(), "instance trace common footprint")
    elif stage == "J" or w.ID in w.DUAL_IDS:
        position=relative_coordinates(table,meta["window"],step) if stage=="J" and w.ID in w.DUAL_IDS else None
        check_instance_chroma(raw_base,ground,total,base,position)
    rgb = read_field("rgb")
    need(((0 <= ground) & (ground <= 1) & (0 <= rgb) & (rgb <= 1)).all(), "instance trace RGB")
    g = np.clip(ground, 1.e-5, 1-1.e-5)
    logits = np.log(g)-np.log1p(-g)+total+base
    result = np.exp(-np.logaddexp(0., -logits))
    untouched = (alpha == 0) & ~(total != 0).any(0) & ~(base != 0).any(0) & (rgb == ground).all(0)
    need((untouched | (np.abs(result-rgb) < 1.e-5)).all(), "instance trace composition")


def rock_patch(row,key,step,xy,table,frames,*,compact=False,common_base=None,source=None,stage="common"):
    """Preserve instance origin. Crop only the combined planes. Reuse the signed RGB frame."""
    meta=rock_geometry(key,step,xy,table,compact=compact)
    need(row["role"]==meta["role"] and row["key"]==key and row["step"]==step
         and row["object_id"]==meta["objectId"] and row["instance_value"]==meta["instance"],
         "instance trace identity")
    need(list(row["rect"])==meta["rect"],"instance trace extent")
    left,top,width,height=row["region"]
    x,y,side,_=meta["window"]
    u,v=x-left,y-top
    need(0<=u<=width-side and 0<=v<=height-side,"instance trace crop")
    archive={}
    expected=rock_frame(frames,key,step,xy)
    local=True
    for name,n in {**ROCK_FIELDS,**dict.fromkeys(ROCK_FRAME,3)}.items():
        if name=="value":
            local=False
        t=row[name]
        rows=meta["rect"][3] if name in TRANSPORT_FIELDS else side
        shape=(n,rows,side) if local else (n,height,width)
        need(t.device.type=="cpu" and tuple(t.shape)==shape and
             t.dtype==(torch.bool if name=="permit" else torch.float32),"instance trace field "+name)
        a=t.numpy() if local else t[:,v:v+side,u:u+side].numpy()
        need(np.isfinite(a).all(),"instance trace nonfinite")
        if name in expected:
            need(a.tobytes()==expected[name],"instance trace frame "+name)
        else:
            archive[name]=a
    need(np.array_equal(archive["weight"],archive["taper"]*archive["strength"]) and
         not archive["weight"][~archive["permit"]].any(),"instance trace weighting")
    raw=np.concatenate([a.ravel() for a in archive.values()]).astype("<f4",copy=False).tobytes()
    if compact:
        check_compact_transport(raw,meta,table)
        check_trace_source(raw,meta,source)
        need(stage == "common" or common_base is not None, "missing common instance trace")
        check_compact_readout(raw, meta, table, expected,
                              digest(expected["base"]) if common_base is None else common_base, stage)
    meta.update(sha256=digest(raw),bytes=len(raw),frame={k:digest(v) for k,v in expected.items()})
    return raw,meta


def read_rock_blob(ref,filename,meta):
    c.bound(ref,w.RUN/"cpu"/filename)
    full,size=trace_size(meta)
    need(0<ref["bytes"]<=size+65536,"instance trace compressed size")
    reader=zlib.decompressobj()
    data=reader.decompress(checked(ref).read_bytes(),size+1)
    need(reader.eof and not reader.unused_data and len(data)==size,"instance trace readback")
    raw=unpack_trace(data,meta)
    need(len(raw)==full and np.isfinite(np.frombuffer(raw,dtype="<f4")).all(),"instance trace readback")
    return raw


def rock_evidence(policy,traces,frames,table,check,prior=None,*,stage="common"):
    """Only common CPU publishes. Compare subsequent captures before reusing identical bytes."""
    keys=trace_keys(policy)
    compact=keys!=ROCK_KEYS
    source=original_trace_conditions(policy,table) if compact else None
    need(set(traces)=={(s,"rocks") for s in (1,4)} and
         all(set(t)==set(keys) for t in traces.values()),"instance trace set")
    result={}
    for step in (1,4):
        for key in keys:
            check()
            name=f"{key}-{step}"
            row=traces[step,"rocks"][key]
            raw,meta=rock_patch(row,key,step,policy["windows"][key],table,frames,compact=compact,source=source,
                                common_base=prior[name]["frame"]["base"] if compact and prior is not None else None,
                                stage=stage)
            filename=f"rock-common-{name}.f32.z"
            if prior is None:
                data=pack_trace(raw,meta)
                need((len(raw),len(data))==trace_size(meta) and unpack_trace(data,meta)==raw,"instance trace packing")
                ref=put(w.folder/filename,zlib.compress(data,level=1))
            else:
                ref=prior[name]["blob"]
            need(read_rock_blob(ref,filename,meta)==raw,"instance trace readback")
            result[name]=dict(**meta,blob=ref)
            if prior is not None:
                baseline=prior[name]
                shared={**baseline["frame"],**{k:meta["frame"][k] for k in ("base","rgb")}}
                need(result[name]==dict(baseline,frame=shared),"instance trace reload")
    need(len(c.encoded(result))<=16384,"instance trace receipt size")
    return result


def verify_rock_evidence(policy,rows,frames,table,common=None,*,stage="common"):
    """Repeat byte, world, geometry and output validation at the device entrance."""
    keys=trace_keys(policy)
    need(type(rows) is dict and set(rows)=={f"{k}-{s}" for k in keys for s in (1,4)},
         "missing instance trace")
    source=original_trace_conditions(policy,table) if keys!=ROCK_KEYS else None
    for key in keys:
        for step in (1,4):
            name=f"{key}-{step}"
            row=rows[name]
            xy=policy["windows"][key]
            meta=rock_geometry(key,step,xy,table,compact=keys!=ROCK_KEYS)
            raw=read_rock_blob(row["blob"],f"rock-common-{name}.f32.z",meta)
            captured=rock_frame(frames,key,step,xy)
            expected={k:digest(v) for k,v in captured.items()}
            if "support" in meta:
                check_compact_transport(raw,meta,table)
                check_trace_source(raw,meta,source)
                need(stage == "common" or common is not None, "missing common instance trace")
                check_compact_readout(raw, meta, table, captured,
                                      expected["base"] if common is None else common[name]["frame"]["base"], stage)
            meta.update(sha256=digest(raw),bytes=len(raw),frame=expected,blob=row["blob"])
            need(c.encoded(row)==c.encoded(meta),"instance trace verification")
            if common is not None:
                fixed={**common[name]["frame"],**{k:expected[k] for k in ("base","rgb")}}
                need(meta==dict(common[name],frame=fixed),"instance trace common mismatch")


def collect(r,trial,samples,variants,inputs,targets,check,expanded,calls,*,traces=None,rocks=None,subjects=ROCK_KEYS):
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
        key="002" if name=="original" else name
        if rocks is not None and ((scale==4 and name=="repeat") or (scale==1 and key in subjects)):
            keys=subjects if scale==4 else (key,)
            # The native bamboo window is also the original neighbor diagnostic.
            neighbor="012" if scale==1 and name=="original" and traces is not None else None
            selected=(*keys,neighbor) if neighbor else keys
            with sj.frozen_trace(g,selected,channels=trial.channels,retain_key=neighbor) as rows:
                yield
            if neighbor:
                traces[scale,name]=rows.pop(neighbor)
            saved=rocks.setdefault((scale,"rocks"),{})
            need(saved.keys().isdisjoint(rows),"duplicate instance trace")
            saved.update(rows)
            return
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
        with trace(4,"repeat"):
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
            if name=="renumber" and w.ID not in w.SEGMENTED:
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
            if name=="renumber" and w.ID not in w.SEGMENTED:
                need(np.abs(x-arrays["002"]).mean(axis=0).max()<1/255,"native reindex")
            if expanded and name in ("originEast","moveEast"):
                check_east_overlap(arrays, name)
    need(c.state_digests(trial)==start,"observation changed state")
    return arrays,metrics,masks



def verify_policy(policy):
    successor=w.ID in w.SEGMENTED
    if successor:
        verify_successor(policy)
    else:
        need("zeroEncoding" not in policy,"zero encoding contract")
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
    storage=c.paired_storage_contract(policy) if w.ID in w.DUAL_IDS else w.STORAGE_CONTINUE if successor else w.STORAGE_R2
    need(prior["runId"]==PARENT and policy["optimizer"]==prior["optimizer"] and type(cap) is int and (cap*c.MIB==storage["package"] if w.ID in w.DUAL_IDS else cap<=256) and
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
    if w.ID in w.SEGMENTED:
        if "checkpointEncoding" in policy:
            trial.lineage["checkpointEncoding"]=policy["checkpointEncoding"]
        trial.lineage.update(switches=switches(arm),mode=policy["mode"],
                             endpoints=[window_start(policy)+sum(policy["segments"][:i+1]) for i in range(len(policy["segments"]))])
    trial.lineage.update(research=w.ID,scope="isolated_spatial_continuation",origin=SHA,arm=arm,
                         treatment=(treatments_for_study() if w.ID in w.SEGMENTED else ARMS)[arm],
                         policySha256=digest((w.receipt["sha256"]+arm).encode()),
                         executionDevice="cpu" if dev is None else "cuda:0")
    return trial,data,state


def source_root(policy,stage):
    prefix=(policy or {}).get("recovery",{}).get("prefix") if stage=="first" else None
    if not prefix:
        return w.RUN
    key=prefix["executionId"]
    need(w.ID=="independence-164-timing-v1" and key.startswith(w.ID+"-g") and
         len(key)==len(w.ID)+34 and all(ch in "0123456789abcdef" for ch in key[-32:])
         and key!=w.RUN.name and prefix["depth"]==prefix["remaining"]==2,"invalid source root")
    return w.RUN.parent/key


def child(base,lineage,parent,cp,step,device,policy=None,*,committed_root=None):
    depths=lineage["endpoints"] if w.ID in w.SEGMENTED else [20,30]
    arms=treatments_for_study() if w.ID in w.SEGMENTED else ARMS
    need(step in depths and lineage["research"]==lineage["runId"]==w.ID in (ID,*w.SEGMENTED) and
         lineage["origin"]==SHA and lineage["treatment"]==arms[lineage["arm"]],"invalid child identity")
    stage="first" if step==depths[0] else "last"
    c.bound(cp,(committed_root or source_root(policy,stage))/stage/lineage["arm"]/"research.pt.z")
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


PAIRED_ID = w.ID_PAIRED
PAIRED_REVISION = "WORLD-BASELINE-001/M02/NATURAL-1617-PAIRED"


def paired_schedule(policy):
    """Validate the complete two-arm schedule independently of receipt values."""
    short=policy.get("runId")==w.ID_TIMING
    segments=c.paired_segments(policy)
    continuous=not short and policy.get("storageContract",{}).get("revision") in c.CONTINUOUS_REVISIONS
    points,calls=segment_schedule(segments,["F","J"],continuous)
    start=window_start(policy)
    if start>10:
        points=[10,*[n+start-10 for n in points if n!=10]]
    expected=dict(runId=w.ID_TIMING if short else PAIRED_ID,revision=c.EXTENSION_1634 if short else PAIRED_REVISION,
                  mode="paired",segments=segments,arms=["F","J"],budget=2*sum(segments),pairsPerArm=sum(segments),
                  observations=points,stops=[start+segments[0],start+sum(segments)])
    need(all(c.encoded(policy.get(k))==c.encoded(v) for k,v in expected.items()),"paired study schedule")
    bound=policy.get("calls")
    need(type(bound) is dict and c.encoded(bound.get("schedule"))==c.encoded(calls) and
         c.encoded(bound.get("instanceTrace"))==c.encoded(OBJECT_REQUEST),"paired calls and trace")
    return calls


def preparation_arms(policy,phase):
    need(phase in ("cpu","reload"),"preparation phase")
    if policy["runId"] in w.DUAL_IDS:
        paired_schedule(policy)
    elif policy["runId"]!=w.ID_CONTINUE:
        return 0
    return len(policy["arms"]) if phase=="reload" else 0


def preparation_receipt(calls,arms=0):
    need(type(arms) is int and 0<=arms<=2 and type(calls) is dict and
         all(type(v) is int for v in calls.values()) and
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
    need(policy["runId"]==w.ID,"preparation study identity")
    n=preparation_arms(policy,ticket["phase"])
    with count_networks(trial,calls,dict(G=15+13*n,D=0)):
        measure_preparation(r,policy,samples,variants,inputs,targets,ticket,result,arm,trial,state,calls,check)


def measure_preparation(r,policy,samples,variants,inputs,targets,ticket,result,arm,trial,state,calls,check):
    before=c.state_digests(trial)
    y,e=None,None
    successor=w.ID in w.SEGMENTED
    select_transform(trial,arm,common=arm=="F")
    check_transform(trial,arm,common=arm=="F")
    with sj.candidate(trial.g), sj.readout_sources(trial.g) as sources:
        y,e=r.profile.parent.sample_forward(trial.g,samples[w.TARGET],return_evidence=True)
        local=sj.render(trial.g,inputs["B"]["002"])
        calls["native"]+=1
        readout=successor and arm=="J"
        need(readout==bool(sources),"readout source mismatch")
        graph,added=partition(trial.g,e,local,sources if readout else None)
        if readout:
            result["readoutTerrain"]=added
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
    rocks={} if successor and rock_request(policy) else None
    frames,metrics,masks=collect(r,trial,samples,variants,inputs,targets,check,True,calls,
                                 traces=traces,rocks=rocks,subjects=trace_keys(policy) if rocks is not None else ROCK_KEYS)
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
        c.staged_path(w.RUN/"images").mkdir()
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
            stored=common_payload(policy,"cpu",blob,restore=False)
            result["common"]=put(w.folder/"frame-10.bin",stored)
            if "commonEncoding" in policy:
                need(hashes(read_common(policy,"cpu",result["common"]))==arrays,"CPU common readback")
        else:
            c.bound(prior["common"],w.RUN/"cpu/frame-10.bin")
            need(hashes(read_common(policy,"cpu",prior["common"]))==arrays and
                 prior["neighbors"]==result["neighbors"],"CPU common evidence")
            result["common"]=prior["common"]
        put(w.folder/"obs-10.json",dict(arrays=result["common"],hashes=arrays,neighbors=result["neighbors"],
                                        switches=switches(arm,True),detail=False,baseline="common",step=10))
        require_safe(result["neighbors"],"CPU common")
        if rocks is not None:
            if arm!="F":
                need(type(prior.get("instanceTrace")) is dict,"missing common instance trace")
            result["instanceTrace"]=rock_evidence(policy,rocks,frames,samples[w.TARGET]["objectInstanceTable"],
                                                   check,None if arm=="F" else prior["instanceTrace"])
            if arm!="F":
                need(prior["instanceTrace"]==result["instanceTrace"],"common instance trace reload")
            rocks.clear()
        if traces is not None:
            result["diagnostic"]=put(w.folder/"diagnostic-012.json",trace_report(trial,policy,traces,check,ablate=False))
        if arm=="J":
            n=len(policy["arms"])
            result["effective"]=cpu_candidates(r,policy,trial,samples,variants,inputs,targets,check,calls,
                                                frames,masks,variation,result.get("instanceTrace"))
            result["diagnostic"]=c.binding(w.folder/"diagnostic-012.json")
    need(c.state_digests(trial)==before,"preparation state")
    need(n==preparation_arms(policy,ticket["phase"]),"preparation arm count")
    result.update(**preparation_receipt(calls,n),arm=arm,parent=state,graph=graph,metrics=metrics,arrays=arrays,
                  errors=errors,images=pictures,encodedBytes=len(blob),cpuFixture=policy["inputs"]["fixture"+arm])


def zero_cores(frames, zones):
    """Keep only the signed footprint sites from already verified device-local frames."""
    cores = {}
    for key in OBJECT_REQUEST["subjects"]:
        x, y, width, height = zones["footprints"][key]
        for step in OBJECT_REQUEST["scales"]:
            local = step == 1
            left, top = zones["windows"][key] if local else (0, 0)
            h, w_ = (128, 128) if local else (192, 256)
            xx = np.arange(x, x+width)
            yy = np.arange(y, y+height)
            xx = (xx[xx % step == step//2]-left)//step
            yy = (yy[yy % step == step//2]-top)//step
            need(x >= left and x+width <= left+w_*step and y >= top and
                 y+height <= top+h*step and xx.size*yy.size >= 2, "paired core extent")
            for name in ("base", "rgb"):
                prefix = ROCK_FRAME[name]
                data = frames[prefix+key if local else (prefix or "fit")]
                need(data.shape == (3,h,w_) and data.dtype == np.float32, "paired core frame")
                values = data[:,yy[:,None],xx].reshape(3,-1)
                need(np.isfinite(values).all(), "paired core nonfinite")
                cores[key,step,name] = values
    return cores


def require_zero_contrast(arms):
    """An equal or uniform change from B10 in both arms cannot identify the position term."""
    need(set(arms) == {"F","J"}, "paired zero arms")
    for key in OBJECT_REQUEST["subjects"]:
        for step in OBJECT_REQUEST["scales"]:
            for name in ("base","rgb"):
                tag = (key,step,name)
                f, j = (arms[k][tag].astype(np.float64) for k in ("F","J"))
                need(f.shape == j.shape and f.shape[0] == 3, "paired core mismatch")
                weights = np.array([2126,7152,722], dtype=np.float64)[:,None]
                delta = ((j-f)*weights).sum(0)
                # Do not count a flat offset perturbed only by FP32 rounding as structure.
                uncertainty = ((np.abs(j)+np.abs(f))*weights).sum(0) * 2**-23
                need(np.max(delta-uncertainty) > np.min(delta+uncertainty),
                     f"indistinguishable paired zero {key}/{step}/{name}")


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
        if w.ID in w.DUAL_IDS or output in ("fit","002"):
            need(components[1] in changed and evidence[output]["rgbChanged"],"inactive zero-step treatment")
    return evidence


def cpu_candidates(r,policy,trial,samples,variants,inputs,targets,check,calls,anchor,masks,variation,common_rocks=None):
    effective={}
    cores={}
    original=hashes(anchor)
    for arm in policy["arms"]:
        select_transform(trial,arm)
        before=c.state_digests(trial)
        check()
        traces={} if arm=="J" else None
        rocks={} if rock_request(policy) else None
        arrays,metrics,observed=collect(r,trial,samples,variants,inputs,targets,check,True,calls,
                                        traces=traces,rocks=rocks,
                                        **({"subjects":trace_keys(policy)} if rocks is not None else {}))
        check_transform(trial,arm)
        need(set(masks)==set(observed) and all(np.array_equal(v,observed[k]) for k,v in masks.items()),
             "CPU effective region drift")
        scores=assess(policy,arrays)
        compact=compact_zero_enabled(policy)
        file=put(w.folder/f"frame-{arm}-zero.bin",encode(arrays,anchor,compact_zero=compact))
        values=decode(checked(file).read_bytes(),anchor)
        need(hashes(values)==hashes(arrays) and c.state_digests(trial)==before,"CPU effective readback")
        evidence=dict(arm=arm,step=10,baseline="effective",detail=trial.g._natural_r1_detail,
                      switches=switches(arm),hashes=hashes(values),
                      arrays=file,neighbors=scores,metrics=metrics,at=c.now(),state=before)
        if compact:
            evidence["zeroEncoding"]=ZERO_ENCODING
        evidence["components"]=component_changes(original,evidence["hashes"])
        if rocks is not None:
            need(common_rocks is not None,"missing common instance trace")
            evidence["instanceTrace"]=rock_evidence(policy,rocks,values,samples[w.TARGET]["objectInstanceTable"],
                                                     check,common_rocks,stage=arm)
            rocks.clear()
        put(w.folder/f"obs-{arm}-zero.json",evidence)
        if arm=="J":
            check_frame(values,{"fit":variation["fit"],"002":variation["native"]})
            put(w.folder/"diagnostic-012.json",trace_report(trial,policy,traces,check,ablate=True))
        require_safe(scores,"CPU effective "+arm)
        if w.ID in w.DUAL_IDS:
            cores[arm]=zero_cores(values,read(policy["inputs"]["zones"]))
        effective[arm]=evidence
    if w.ID in w.DUAL_IDS:
        require_zero_contrast(cores)
    return effective


def read_effective_zero(policy,row,anchor):
    """Recheck the exact device-local representation, even when two streams decode identically."""
    compact=compact_zero_enabled(policy)
    need(("zeroEncoding" in row)==compact and (not compact or
         (row["zeroEncoding"]==ZERO_ENCODING and row.get("baseline")=="effective" and row.get("step")==10)),
         "zero encoding receipt")
    raw=checked(row["arrays"]).read_bytes()
    values=decode(raw,anchor)
    if compact:
        need(raw==encode(values,anchor,compact_zero=True),"zero encoding mismatch")
    return values


def verify_prepared(policy,prior,table=None):
    need(prior.get("readoutTerrain")==dict(fit=sorted(TERRAIN),native=sorted(TERRAIN)),
         "CPU readout dependency")
    need(set(prior["effective"])==set(policy["arms"]),"CPU candidate set")
    c.bound(prior["common"],w.RUN/"cpu/frame-10.bin")
    anchor=read_common(policy,"cpu",prior["common"])
    need(hashes(anchor)==prior["arrays"] and assess(policy,anchor)==prior["neighbors"],"CPU B10")
    require_safe(prior["neighbors"],"CPU B10")
    if rock_request(policy):
        verify_rock_evidence(policy,prior.get("instanceTrace"),anchor,table)
    cores={}
    for arm,row in prior["effective"].items():
        c.bound(row["arrays"],w.RUN/"reload"/f"frame-{arm}-zero.bin")
        arrays=read_effective_zero(policy,row,anchor)
        need(row["arm"]==arm and row["step"]==10 and row["baseline"]=="effective" and
             row["detail"] is switches(arm)["detail"] and
             c.encoded(row["switches"])==c.encoded(switches(arm)) and hashes(arrays)==row["hashes"] and
             component_changes(prior["arrays"],row["hashes"])==row["components"] and
             assess(policy,arrays)==row["neighbors"],"CPU candidate")
        require_safe(row["neighbors"],"CPU "+arm)
        if rock_request(policy):
            verify_rock_evidence(policy,row.get("instanceTrace"),arrays,table,prior["instanceTrace"],stage=arm)
        if w.ID in w.DUAL_IDS:
            cores[arm]=zero_cores(arrays,read(policy["inputs"]["zones"]))
    if w.ID in w.DUAL_IDS:
        require_zero_contrast(cores)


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
        if w.ID in w.SEGMENTED:
            proof["switches"]=switches(arm)
        put(w.folder/"probe.json",proof)
        return proof
    except BaseException as error:
        if raw:
            w.capture_failure(error,"gradient-failure.pt",lambda:w.store_failure(raw))
        w.capture_failure(error,"probe-failure.json",lambda:put(w.folder/"probe-failure.json",failure))
        raise



def hashes(arrays):
    return {key:digest(x.tobytes()) for key,x in arrays.items()}


def record(r,trial,samples,variants,inputs,targets,arm,k,policy,ref,calls,*,effective=False):
    common=k==10 and not effective
    tag="zero" if effective else str(k)
    successor=w.ID in w.SEGMENTED
    detail=expected_detail(arm,successor) and not common
    treatment=(treatments_for_study() if successor else ARMS)[arm]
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
        file=c.read(source_root(policy,"first")/"first"/primary/"obs-10.json")["arrays"]
    else:
        raw=encode(arrays,ref,compact_zero=effective and successor and compact_zero_enabled(policy))
        if common and successor:
            raw=common_payload(policy,"gpu",raw,restore=False)
        file=put(w.folder/f"frame-{tag}.bin",raw)
        copy=read_common(policy,"gpu",file) if common and successor else decode(checked(file).read_bytes(),ref)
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
            if compact_zero_enabled(policy):
                data["zeroEncoding"]=ZERO_ENCODING
            data["components"]=component_changes(hashes(ref),data["hashes"])
        put(w.folder/f"obs-{tag}.json",data)
        require_safe(data["neighbors"],f"{arm}/{tag}")
    elif not effective:
        put(w.folder/f"obs-{k}.json",data)
    return data,arrays


def verify_zero(row,anchor,policy=None,*,cores=None):
    """Bind the actual zero-update treatment and the common B10 to the sealed arm."""
    arm=row["arm"]
    folder=source_root(policy,"first")/"first"/arm
    c.bound(row["baseline"],folder/"obs-10.json")
    c.bound(row["zero"],folder/"obs-zero.json")
    common,zero=read(row["baseline"]),read(row["zero"])
    need("zeroEncoding" not in common,"zero encoding on common frame")
    successor=w.ID in w.SEGMENTED
    primary=policy["arms"][0] if successor else "F"
    for frame,kind,detail in ((common,"common",False),(zero,"effective",expected_detail(arm,successor))):
        need(frame["step"]==10 and frame["counts"]==dict(generator=10,discriminator=10) and
             frame["arm"]==arm and frame["baseline"]==kind and frame["detail"] is detail and
             frame["state"]==row["parent"],"wrong zero-step identity")
    c.bound(common["arrays"],source_root(policy,"first")/"first"/primary/"frame-10.bin")
    need(common["hashes"]==hashes(anchor),"wrong B10 arrays")
    if arm=="F" and not successor:
        need(zero==dict(common,baseline="effective"),"Full-Base differs from B10")
    else:
        c.bound(zero["arrays"],folder/"frame-zero.bin")
        values=read_effective_zero(policy,zero,anchor)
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
            if w.ID in w.DUAL_IDS:
                need(cores is not None and arm not in cores,"paired zero reuse")
                cores[arm]=zero_cores(values,read(policy["inputs"]["zones"]))
    return zero


def endpoint_frame(row,anchor,policy=None,*,committed_root=None):
    arm,end=row["arm"],row["end"]
    successor=w.ID in w.SEGMENTED
    first=stage_bounds(policy,"first")[1]
    ends=(first,window_start(policy)+policy["pairsPerArm"]) if successor else (20,30)
    stage="first" if end==first else "last"
    folder=(committed_root or source_root(policy,stage))/stage/arm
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


def entrance_counts(start,arm,policy=None):
    if w.ID in w.SEGMENTED:
        need((start in (window_start(policy),window_start(policy)+c.paired_segments(policy)[0] if policy is not None else (12 if w.ID==w.ID_TIMING else 14)) if w.ID in w.DUAL_IDS else 10<=start<=20) and arm in CONTINUE_ARMS,"1503 arm entry")
        return dict(G=27,D=3,native=34) if start==window_start(policy) else dict(G=13,D=0,native=17)
    need(start in (10,20) and arm in ARMS,"arm entry")
    if start==20:
        return dict(G=1,D=0,native=1)
    draws=2 if arm=="J" else 1  # F's exact B10 also serves as its effective zero.
    return dict(G=1+draws*(5+len(CONTROLS)+1),D=3,native=draws*(7+len(CONTROLS)+len(EXTRA)))


def verify_training_frame(frame,arm,step,prediction,points=POINTS):
    successor=w.ID in w.SEGMENTED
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


def resume_committed_arm(base,policy,arm,trial,parent,device,anchor):
    # Read one precise version. The B10 parent is required to decode the
    # lossless delta, but its optimizer and RNG are not the continuation.
    recovery=policy["recovery"]
    source=recovery["commits"][arm]
    previous=recovery["window"]
    run=previous["executionId"]
    need(w.ID==w.ID_PAIRED and run.startswith(w.ID+"-g") and len(run)==len(w.ID)+34
         and all(ch in "0123456789abcdef" for ch in run[-32:]) and run!=w.RUN.name,"ordinary predecessor")
    root=w.RUN.parent/run
    phase="first" if recovery.get("fromFirst") else "last"
    folder=root/phase/arm
    prior_policy=previous["policy"]
    c.bound(prior_policy,c.ROOT/"data"/"ai-painter"/"system-governance"/("ai-painter-"+run+".json"))
    old=read(prior_policy)
    need(old["runId"]==w.ID and old["executionId"]==run and all(
        c.encoded(old[k])==c.encoded(policy[k]) for k in ("objective","switches","optimizer","target",
        "trainable","trainingWorlds","model","precision","seed","factor","parent","mode","arms")),
        "incompatible study")
    c.bound(source["commit"],folder/"committed.json")
    ack=read(source["commit"])
    step=window_start(policy)
    need(ack["complete"] is True and ack["runId"]==w.ID and ack["arm"]==source["arm"]==arm
         and ack["end"]==source["end"]==step==old["stops"][0 if phase=="first" else 1] and ack["phase"]==phase
         and ack["policy"]==prior_policy and ack["state"]==source["state"]
         and ack["checkpoint"]==source["checkpoint"],"ordinary handoff")
    c.bound(ack["metadata"],folder/"arm.json")
    prior=read(ack["metadata"])
    need(prior["armPin"]==digest((prior_policy["sha256"]+arm).encode()) and
         prior["checkedReload"] is True and prior["checkpoint"]==ack["checkpoint"] and
         prior["arm"]==arm and prior["endStates"]==ack["state"] and prior["end"]==step,"endpoint metadata")
    lineage=dict(trial.lineage,endpoints=old["stops"],policySha256=prior["armPin"])
    restored,_=child(base,lineage,parent,ack["checkpoint"],step,device,old,committed_root=root)
    need(c.state_digests(restored)==ack["state"] and signatures(restored)==prior["after"],"ordinary resume state")
    frame,_=endpoint_frame(prior,anchor,old,committed_root=root)
    restored.lineage=dict(trial.lineage)
    return restored,frame,ack["checkpoint"]


def enter_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,dev):
    phase=ticket["phase"]
    successor=w.ID in w.SEGMENTED
    need(phase in ("first","last") and arm in (policy["arms"] if successor else ARMS),"arm phase")
    start,end=stage_bounds(policy,phase)
    guard=w.guard=(w.install_guard(ticket,monitor,start,entrance=True) if successor
                   else w.install_guard(ticket,monitor,start))
    guard.check("entry" if dev is None else "arm_entry")
    if dev is None:
        dev=r.driver.device_install()
    w.measure_part("enter",arm=arm,pair=start)
    trial,parent,initial=restore_parent(base,policy,arm,dev)
    arm_pin=digest((ticket["policy"]["sha256"]+arm).encode())
    trial.lineage["policySha256"]=arm_pin
    result=dict(arm=arm,treatment=(treatments_for_study() if successor else ARMS)[arm],parent=initial,
                armPin=arm_pin,start=start,end=end,started=c.now(),
                inherited=SHA,inputs=policy["target"],device=str(dev))
    ref=None
    primary=policy["arms"][0] if successor else "F"
    if phase!="first" or arm!=primary:
        item=c.read(source_root(policy,"first")/"first"/primary/"obs-10.json")["arrays"]
        c.bound(item,source_root(policy,"first")/"first"/primary/"frame-10.bin")
        ref=read_common(policy,"gpu",item) if successor else decode(checked(item).read_bytes())
    guard.charge=True
    w.research_room(reserve=72*c.MIB)
    entrance=call_scope(arm,"entrance")
    cores={}
    expected_entrance=entrance_counts(start,arm,policy)
    if phase=="first":
        with count_networks(trial,entrance,expected_entrance):
            select_transform(trial,arm)
            result["probe"]=probe(r,trial,samples[w.TARGET],guard)
            # Fixed B10 is measured with the original transform on both arms.
            select_transform(trial,arm,common=True)
            frame,ref=record(r,trial,samples,variants,inputs,targets,arm,10,policy,ref,entrance)
            result["baseline"]=c.binding(w.folder/"obs-10.json")
            select_transform(trial,arm)
            if successor or arm=="J":
                frame=record(r,trial,samples,variants,inputs,targets,arm,10,policy,ref,entrance,effective=True)[0]
            else:
                frame=dict(frame,baseline="effective")
            result["zero"]=c.binding(w.folder/"obs-zero.json") if successor else put(w.folder/"obs-zero.json",frame)
            need(verify_zero(result,ref,policy,cores=cores)==frame and result["probe"]["parent"]==initial,"zero-step publication")
        if start>10:
            trial,frame,result["prior"]=resume_committed_arm(base,policy,arm,trial,parent,dev,ref)
    else:
        prior=read(read(ticket["previous"])["result"])["arms"][arm]
        source_policy=policy.get("recovery",{}).get("prefix",{}).get("policy",ticket["policy"])
        need(prior["arm"]==arm and prior["end"]==start and prior["armPin"]==digest((source_policy["sha256"]+arm).encode()) and
             prior["parent"]==initial and prior["checkedReload"] is True,"prior segment")
        verify_zero(prior,ref,policy,cores=cores)
        result.update(baseline=prior["baseline"],zero=prior["zero"])
        lineage=trial.lineage
        del trial
        if w.ID in w.DUAL_IDS and c._incoming is not None:
            ack=c.read(source_root(policy,"first")/"first"/arm/"committed.json")
            need(ack["complete"] is True and ack["runId"]==w.ID and ack["arm"]==arm and ack["phase"]=="first"
                 and ack["end"]==start and ack["checkpoint"]==prior["checkpoint"] and ack["policy"]==source_policy,"uncommitted resume")
        lineage=dict(lineage,policySha256=prior["armPin"])
        trial,_=child(base,lineage,parent,prior["checkpoint"],start,dev,policy)
        trial.lineage["policySha256"]=arm_pin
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
    if w.ID in w.DUAL_IDS:
        pending["zeroCore"]=cores[arm]
    if successor:
        guard.check("segment_complete")
        result.update(entrancePeaks=dict(guard.peaks),switches=switches(arm))
        pending.update(rng=st.rng(),cudaRng=trial.accelerator()["rng"])
    return pending


def run_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,dev,*,ready=None):
    successor=w.ID in w.SEGMENTED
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
            w.measure_part("fit",arm=arm,pair=w.step)
            guard.check("before_pair")
            w.research_room(reserve=72*c.MIB)
            with sj.candidate(trial.g):
                check_transform(trial,arm)
                joint=r.Joint(trial.g,inputs,targets,"B",guard.check,native_calls=calls)
                try:
                    verify_training_frame(frame,arm,w.step,joint.meta["prediction"],[*policy["observations"],start])
                    if successor:
                        guard.authorized_step=w.step
                    with intervention(trial,arm,joint) as proof:
                        row=w.fit_step(trial,samples[w.TARGET],joint.extra,joint=joint,object_only=False)
                except BaseException as error:
                    if successor:
                        guard.authorized_step=None
                    def save_optimizers():
                        states=[_cpu_state(o.state_dict()) for o in (trial.go,trial.do)]
                        data=st.serialize_checkpoint(dict(counts=trial.counts,optimizers=states))
                        put(w.folder/"failed-optimizers.pt.z",zlib.compress(data,1))
                    w.capture_failure(error,"failed-optimizers.pt.z",save_optimizers)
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
                w.measure_part("endObservation" if w.step==end else "ordinaryObservation")
                frame=record(r,trial,samples,variants,inputs,targets,arm,w.step,policy,ref,calls)[0]
                observed.append(w.step)
            w.measure_part("progress")
            put(w.folder/"progress.json",dict(step=w.step,loss=row["loss"],observed=frame["step"],
                metrics=frame["metrics"],at=c.now(),resources=dict(guard.peaks)),replace=True)
    need(observed==frames and calls==expected and guard.completed==dict(D=end,G=end),"exact pair count")
    result.update(endStates=c.state_digests(trial),after=signatures(trial),calls=calls,counts=dict(trial.counts),
                  endpoint=result["zero"] if end==10 else c.binding(w.folder/f"obs-{end}.json"),
                  observed=observed)
    if successor and policy["mode"]=="observe":
        verify_frozen_state(result,result["parent"])
    w.measure_part("serialize")
    encoded_state=pack(trial,arm,parent)
    w.measure_part("publish")
    result["checkpoint"]=put(w.folder/"research.pt.z",encoded_state,reserve=c.MIB)
    del encoded_state
    w.measure_part("reloadReplay")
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
    w.measure_part()
    put(w.folder/"arm.json",result)
    if w.ID in w.DUAL_IDS and c._incoming is not None:
        from paired_output_164 import submit_checkpoint
        submit_checkpoint(w.ID,ticket["phase"],w.folder,result,w.deadline)
    return result,dev


def verify_continuation(gate,first,expected_arms,continuous=False):
    keys={"both","failure","storage","jobs","time","cumulative","cpu","finite","learning","neighbors",
          "stable","state","signal","cleanup","unconsumed","active"}
    need(gate["eligible"] is True and gate["first"]==first and set(gate["gates"])==keys and
         all(v is True for v in gate["gates"].values()),"continuation")
    if expected_arms is None:
        need(w.ID not in w.SEGMENTED,"rock continuation scope")
        return
    regressions=[]
    if continuous:
        changes=gate.get("changes")
        need(list(expected_arms)==["F","J"] and gate.get("observationOnly") is True
             and isinstance(changes,list) and len(changes)==4 and all(
                 isinstance(row,list) and len(row)==7 and all(type(v) in (float,int) and -1<=v<=1 for v in row)
                 and row[0]<=8/255 and all(v<=4/255 for v in row[3:]) for row in changes),"continuous protection")
    need(list(expected_arms) in (["J"],["F","J"]) and (continuous or gate.get("rockFailures")==[]),
         "rock continuation decision")
    rows=gate.get("measured")
    need(isinstance(rows,list) and len(rows)==len(expected_arms),"rock continuation arms")
    for arm,row in zip(expected_arms,rows,strict=True):
        need(isinstance(row,dict) and row.get("arm")==arm,"rock continuation identity")
        for anchor in ("vsB10","vsZero"):
            branch=row.get(anchor)
            need(isinstance(branch,dict),"rock continuation baseline")
            tests=branch.get("tests")
            need(isinstance(tests,list) and len(tests)==6,"rock continuation subjects")
            by_site={}
            for test in tests:
                need(isinstance(test,dict),"rock continuation cell")
                key,scale,value=(test.get(k) for k in ("key","scale","reduction"))
                need(key in ("002","036","038") and type(scale) is int and scale in (1,4)
                     and type(value) in (float,int) and -1<=value<=1 and (key,scale) not in by_site,
                     "rock continuation evidence")
                by_site[key,scale]=value
            for scale in (1,4):
                if all(by_site[k,scale]<-1/255 for k in ("036","038")):
                    need(continuous,"rock continuation regression "+arm+" "+anchor+" "+str(scale))
                    regressions.append(dict(arm=arm,anchor=anchor,scale=scale,
                                            increase036=-by_site["036",scale],increase038=-by_site["038",scale]))
    if continuous:
        need(all(row.get("protected") is True for row in rows) and gate.get("rockFailures")==regressions,
             "continuous observations")


def verify_pending_entry(policy,phase,arm,current,common):
    need(current["parent"]==common["parent"],"inconsistent parent")
    if phase!="first":
        return  # validated against this arm's committed first-stage state in enter_arm
    if window_start(policy)==10:
        need(current["before"]==common["before"],"inconsistent parent")
        return
    # resume_committed_arm already compared the model and optimizer signatures
    # with this exact previous arm. F and J have different trained parameters.
    prior=policy["recovery"]["commits"][arm]
    need(prior["arm"]==arm==current["arm"] and prior["end"]==current["start"]==window_start(policy)
         and current["prior"]==prior["checkpoint"] and current["initial"]==prior["state"],
         "inconsistent committed arm")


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
        verify_continuation(gate,ticket["previous"],policy["arms"] if w.ID in w.SEGMENTED else None,
                            w.ID==PAIRED_ID and policy.get("storageContract",{}).get("revision") in c.CONTINUOUS_REVISIONS)
    if w.ID in w.DUAL_IDS and policy.get("storageContract",{}).get("revision") in (c.EXTENSION_1634,*c.CONTINUOUS_REVISIONS):
        need(w.update_clock is None,"clock reused")
        w.update_clock=w.UpdateClock(policy,phase,w.receipt)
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
    if w.ID in w.SEGMENTED:
        if phase=="first":
            table=samples[w.TARGET]["objectInstanceTable"] if rock_request(policy) else None
            verify_prepared(policy,read(read(ticket["previous"])["result"]),table)
        elif rock_request(policy):
            reload_record=read(c.binding(w.RUN/"reload"/"sealed.json"))["result"]
            c.bound(reload_record,w.RUN/"reload"/"result.json")
            verify_prepared(policy,read(reload_record),samples[w.TARGET]["objectInstanceTable"])
        for arm in policy["arms"]:
            begin(arm)
            (w.folder/"entrance").mkdir()
            with w.sampler(w.folder/"entrance"):
                pending[arm]=enter_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,device)
            w.measure_part()
            device=pending[arm]["dev"]
        first=pending[policy["arms"][0]]["result"]
        for k,item in pending.items():
            verify_pending_entry(policy,phase,k,item["result"],first)
            require_safe(item["frame"]["neighbors"],k+" preflight")
        if w.ID in w.DUAL_IDS:
            require_zero_contrast({k:item.pop("zeroCore") for k,item in pending.items()})
    for arm in policy["arms"]:
        if w.ID in w.SEGMENTED:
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
    if w.update_clock is not None:
        result["clock"]=put(parent/"update-clock.json",w.update_clock.finish())
        w.update_clock=None



def fixed_inputs(r,trial,pkg,expected):
    """Read only the original registered train input. Reuse its verified low-resolution terrain."""
    s,_=trial.decode(w.TARGET)
    need(r.gate.sample_facts(s)==expected and s["split"]=="train","wrong verification input")
    row=pkg["variants"][0]
    raw=_inflate_exact(checked(row["file"]).read_bytes(), 23*768*1024, "original condition compression")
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
    folder=source_root(policy,stage)/stage/arm
    proof=[]
    for step in points:
        frame=c.read(folder/f"obs-{step}.json")
        c.bound(frame["arrays"],folder/f"frame-{step}.bin")
        arrays=decode(checked(frame["arrays"]).read_bytes(),anchor)
        neighbors=assess(policy,arrays,step==end)
        need("zeroEncoding" not in frame and frame["arm"]==arm and frame["step"]==step and frame["baseline"]=="trained" and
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
    source_policy=policy.get("recovery",{}).get("prefix",{}).get("policy",ticket["policy"]) if stage=="first" else ticket["policy"]
    need(ticket["phase"]=="review-"+stage and stage in ("first","last") and
         source["runId"]==ticket["runId"]==w.ID and source["phase"]==stage and
         source["pid"]!=os.getpid() and read(source["ticket"])["policy"]==source_policy,"review origin")
    folder=source_root(policy,"first")/"first"/policy["arms"][0]
    item=c.read(folder/"obs-10.json")["arrays"]
    c.bound(item,folder/"frame-10.bin")
    anchor=read_common(policy,"gpu",item) if w.ID in w.SEGMENTED else decode(checked(item).read_bytes())
    inputs=None
    cores={}
    proofs={}
    for arm in policy["arms"]:
        guard()
        row=source["arms"][arm]
        need(row["end"]==end and row["arm"]==arm and row["treatment"]==policy["trainable"][arm] and
             row["checkedReload"] is True,"unsealed endpoint")
        trial,parent,initial=restore_parent(base,policy,arm,None)
        need(initial==row["parent"] and row["armPin"]==digest((source_policy["sha256"]+arm).encode()),"parent drift")
        verify_zero(row,anchor,policy,cores=cores)
        lineage=dict(trial.lineage,executionDevice="cuda:0",policySha256=row["armPin"])
        del trial
        trial,cuda_rng=child(base,lineage,parent,row["checkpoint"],end,None,policy)
        identity=c.state_digests(trial)
        identity["cudaRng"]=cuda_rng
        need(identity==row["endStates"] and signatures(trial)==row["after"],"review state")
        if w.ID==w.ID_CONTINUE and policy["mode"]=="observe":
            verify_frozen_state(row,initial)
        frame,reference=endpoint_frame(row,anchor,policy)
        if inputs is None:
            inputs=fixed_inputs(r,trial,pkg,source["inputs"][w.TARGET])
        proofs[arm]=dict(checkpoint=row["checkpoint"],end=end,state=identity,frame=frame["arrays"],zero=row["zero"],
                         detail=trial.g._natural_r1_detail,endpoint=row["endpoint"],baseline=row["baseline"],
                         **fixed_replay(r,trial,inputs,reference,arm))
        if w.ID in w.SEGMENTED:
            check_transform(trial,arm)
            proofs[arm].update(switches=switches(arm),neighbors=frame["neighbors"],
                               observed=review_observations(policy,row,anchor,stage,start,end))
    if w.ID in w.DUAL_IDS:
        require_zero_contrast(cores)
    guard()
    return dict(runId=w.ID,phase=ticket["phase"],pid=os.getpid(),ticket=w.receipt,source=ticket["previous"],
                arms=proofs,threads=torch.get_num_threads(),cuda=False,optimizerUpdates=0,checkedReload=True,
                executionState="completed",status="research_endpoint_verified")
