"""Strict object-only intervention in the existing spatial experiment worker.

Keep the full autograd graph, all five gradients and their original validation.
Only at the AdamW boundary do we withhold gradients on the frozen subgraph.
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

ID = "independence-164-v2"
PARENT = "spatial-164-v1"
SHA = "02d760392cd4c3cb149cae266a125179d3b7b2e09e3fc17e2a3db8592887062c"
ONLY = frozenset((*range(76,86), *range(92,108)))
FIXED = frozenset(range(109)) - ONLY


def fingerprint(x):
    return digest(c.encoded(fp(x)))


def partition(net, evidence, local):
    params = list(net.parameters())
    ground = w.reach(evidence["terrainRgb"],params) | w.reach(local[1],params)
    objects = w.reach(evidence["objectResidualSum"],params) | w.reach(local[2]+local[3],params)
    need(len(params)==109 and ground==FIXED and objects-ground==ONLY and len(ground & objects)==65,
         "changed parameter ownership")
    return dict(shared=sorted(ground & objects), terrain=sorted(ground-objects), objects=sorted(objects-ground))


def signatures(trial):
    output={}
    for key,net,opt in (("G",trial.g,trial.go),("D",trial.d,trial.do)):
        output[key]=[dict(weight=fingerprint(p.detach().cpu()),moments=fingerprint(_cpu_state(opt.state[p])),
                          step=int(opt.state[p]["step"])) for p in net.parameters()]
        output[key+"Buffers"]=fingerprint(_cpu_state(dict(net.named_buffers())))
    return output


def verify_update(before,after,arm):
    need(before["GBuffers"]==after["GBuffers"] and before["DBuffers"]==after["DBuffers"],"mutable buffers")
    for key in ("G","D"):
        changed=[]
        for i,(x,y) in enumerate(zip(before[key],after[key],strict=True)):
            if arm=="F" and key=="G" and i in FIXED:
                need(x==y,"frozen weights, momentum or clock changed")
            else:
                need(y["step"]==x["step"]+1,"missing parameter advance")
                if x["weight"]!=y["weight"]:
                    changed.append(i)
        need(changed and (key=="D" or ONLY.intersection(changed)),"object/critic update absent")
        if key=="G" and arm=="J":
            need(FIXED.intersection(changed),"joint update absent")


def verify_adam(optimizer,net,step):
    """F preserves 83 complete inherited Adam states at their original local clock."""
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
    need(arm in ("J","F"),"arm")
    before=signatures(trial)
    proof={"arm":arm,"applied":0}
    def select(opt,*args):
        need(opt is trial.go and not proof["applied"],"single G step")
        params=list(trial.g.parameters())
        response=sum(float(params[i].grad.detach().norm()) for i in ONLY if params[i].grad is not None)
        need(np.isfinite(response) and response>0,"zero object gradient")
        proof.update(applied=1,objectGradientNormSum=response)
        projected=w.summary(w.vector(w.snap(p.grad for p in params),params))
        need(projected==joint.expected,"unmasked optimizer gradient differs")
        proof["projected"]=projected
        if arm=="F":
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
        verify_update(before,current,arm)
        proof.update(before=fingerprint(before),after=fingerprint(current))
    finally:
        hook.remove()


def install(trial,data,step,arm,device=None):
    need(data["counts"]==dict(generator=step,discriminator=step) and data["modes"]==trial.expected_modes,
         "wrong model cursor or modes")
    if device is not None:
        trial.install_cuda(device)
    for k,(model,opt) in enumerate(((trial.g,trial.go),(trial.d,trial.do))):
        state,mom=data["models"][k],data["optimizers"][k]
        model.load_state_dict(state,strict=True)
        opt.load_state_dict(mom)
        if k==0 and arm=="F":
            verify_adam(opt,model,step)
        else:
            st.optimizer_check(opt,model,step)
        need(fp(_cpu_state(model.state_dict()))==fp(state) and fp(_cpu_state(opt.state_dict()))==fp(mom),"changed reload")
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


def pack(trial,arm):
    """Lossless parent reference for untouched tensors. Never drop an updated moment."""
    data=dict(arm=arm,parent=SHA,lineage=trial.lineage,counts=dict(trial.counts),rng=st.rng(),
              modes=st.modes((trial.g,trial.d)),historySha256=trial.history_hash,
              models=[dict(_cpu_state(x.state_dict())) for x in (trial.g,trial.d)],
              optimizers=[_cpu_state(o.state_dict()) for o in (trial.go,trial.do)])
    if next(trial.g.parameters()).is_cuda:
        data["accelerator"]=trial.accelerator()
    if arm=="F":
        for i,(name,_) in enumerate(trial.g.named_parameters()):
            if i in FIXED:
                del data["models"][0][name]
                del data["optimizers"][0]["state"][i]
    raw=st.serialize_checkpoint(data)
    return bytes([len(raw)%4])+zlib.compress(b"".join(raw[i::4] for i in range(4)),3)


def unpack(raw,arm,trial,parent):
    planes=zlib.decompress(raw[1:])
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
    if arm=="F":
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
        if name.startswith("ctl_"):
            mode="fit"
        elif name.startswith("soil_"):
            mode="terrain"
        elif name=="fit":
            mode="terrain"
        elif name.isdigit() and "terrain"+name in arrays:
            mode="terrain"+name
        delta=v.copy()
        if parent is not None and mode=="xy" and name in parent:
            mode="@"+name
            delta-=parent[name].view(np.uint32)
        elif mode!="xy":
            delta-=arrays[mode].view(np.uint32)
        delta[:,:,1:]-=delta[:,:,:-1]
        delta[:,1:]-=delta[:,:-1]
        folded=(delta<<1)^(delta.view(np.int32)>>31).astype(np.uint32)
        raw=folded.reshape(-1).view(np.uint8).reshape(-1,4).T.tobytes()
        blob=zlib.compress(raw,3)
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
            delta+=parent[mode[1:]].view(np.uint32)
        elif mode!="xy":
            delta+=arrays[mode].view(np.uint32)
        need(digest(delta.tobytes())==sha,"lossless observation mismatch")
        arrays[name]=delta.view(np.float32)
    need(pos==len(raw),"trailing observation")
    return arrays


def collect(r,trial,samples,variants,inputs,targets,check,expanded):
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
    with sj.candidate(g),observation_scope(g,trial.d):
        g.eval()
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
                season,ecology=next((u,v) for u,v in (r.profile.parent.validate_sample_ecology(q) for q in samples.values())
                                    if not torch.equal(a,u) or not torch.equal(b,v))
            with r.profile.parent.generator_fp32_scope(dev):
                z,info=g(x[None].to(dev),table,appearance_regime=season,ecology_regime=ecology,return_evidence=True)
            pred=store("ctl_"+name,z[0])
            store("soil_"+name,info["terrainRgb"][0])
            if name=="renumber":
                need(np.abs(pred-rgb).mean(axis=0).max()<1/255,"reindex instability")
        for k,window in inputs["B"].items():
            check()
            with r.profile.parent.generator_fp32_scope(dev):
                y,d,typed,base=sj.render(g,window)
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
    need(c.state_digests(trial)==start,"observation changed state")
    return arrays,metrics,masks



def restore_parent(base,policy,arm,dev):
    source=read(policy["inputs"]["parentResult"])
    cp=source["checkpoint"]
    need(cp==policy["inputs"]["parentCheckpoint"] and cp["sha256"]==SHA and source["checkedReload"],"unsealed parent")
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
    trial.lineage.update(scope="isolated_spatial_continuation",origin=SHA,arm=arm,
                         policySha256=digest((w.receipt["sha256"]+arm).encode()),
                         executionDevice="cpu" if dev is None else "cuda:0")
    return trial,data,state


def child(base,lineage,parent,cp,step,device):
    q=w.trial_for(base,lineage["policySha256"])
    q.lineage=dict(lineage)
    x=unpack(checked(cp).read_bytes(),lineage["arm"],q,parent)
    need(x["historySha256"]==w.history(step),"exposure chain")
    return install(q,x,step,lineage["arm"],device)


def replay(r,trial,samples,inputs):
    from painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1 import observation_scope
    with sj.candidate(trial.g),observation_scope(trial.g,trial.d):
        trial.g.eval()
        y,_=r.profile.parent.sample_forward(trial.g,samples[w.TARGET],return_evidence=True)
        with r.profile.parent.generator_fp32_scope(y.device):
            z=sj.render(trial.g,inputs["B"]["002"])[0]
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


def preparation_receipt():
    # The active registry reads the completed CPU evidence before the first GPU ticket.
    return dict(prepared=True, checkedReload=True, status="research_inputs_verified",
                executionState="completed", cuda=False, forwards=15)


def prepare(r,policy,base,samples,variants,inputs,targets,ticket,result):
    import os
    need(os.environ.get("CUDA_VISIBLE_DEVICES")=="","CPU fixture confinement")
    def check(*args):
        need(time.time()<w.deadline and not (w.RUN/"cancel").exists() and not torch.cuda.is_initialized(),"CPU stop")
        w.host(False)
    arm="F" if ticket["phase"]=="cpu" else "J"
    trial,_,state=restore_parent(base,policy,arm,None)
    before=c.state_digests(trial)
    y,e=None,None
    with sj.candidate(trial.g):
        y,e=r.profile.parent.sample_forward(trial.g,samples[w.TARGET],return_evidence=True)
        graph=partition(trial.g,e,sj.render(trial.g,inputs["B"]["002"]))
    del y,e
    check()
    need(read(policy["inputs"]["graph"])["groups"]==dict(ground=graph["terrain"],shared=graph["shared"],object=graph["objects"]),
         "graph drift")
    frames,metrics,masks=collect(r,trial,samples,variants,inputs,targets,check,True)
    blob=encode(frames)
    check_frame(decode(blob),replay(r,trial,samples,inputs))
    errors=check_parent(frames,policy,True)
    check()
    observations=read(policy["inputs"]["fixture"+arm])
    need(observations["proof"]["applied"]==1 and observations["state"]==before and
         (observations["delta"]==0)==(arm=="F"),"CPU proof")
    verify_update(observations["before"],observations["after"],arm)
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
        need(prior["arrays"]==arrays and prior["parent"]==state and prior["graph"]==graph and
             prior["pid"]!=result["pid"],"independent preparation drift")
    check()
    need(c.state_digests(trial)==before,"preparation state")
    result.update(**preparation_receipt(),arm=arm,parent=state,graph=graph,metrics=metrics,arrays=arrays,
                  errors=errors,images=pictures,encodedBytes=len(blob),cpuFixture=policy["inputs"]["fixture"+arm])


def probe(r,trial,sample,guard):
    raw={}
    failure={}
    def observe(stage,kind,grads):
        if stage=="complete" and kind=="generator":
            raw[r.jp.COMPONENTS_IN_ORDER[len(raw)]]=w.snap(grads)
    state=c.state_digests(trial)
    try:
        with sj.candidate(trial.g),r.driver.stage0_objective(r.profile,trial.g),r.driver.training_precision(trial.g,guard.check) as mode:
            proof=r.profile.zero_update_probe(trial.g,trial.d,sample,trial.channels,guard.check,event=observe,
                                              failure_evidence=failure)
        proof["trainingNumerics"]=r.driver.precision_receipt(mode)
        need(proof["passed"] and proof["optimizerUpdates"]==0 and not proof["optimizerCreated"] and
             len(raw)==5 and c.state_digests(trial)==state,"inherited zero update")
        put(w.folder/"probe.json",proof)
        return proof
    except BaseException:
        if raw:
            w.store_failure(raw)
        put(w.folder/"probe-failure.json",failure)
        raise



def record(r,trial,samples,variants,inputs,targets,arm,k,policy,ref):
    arrays,metrics,masks=collect(r,trial,samples,variants,inputs,targets,w.guard.check,k in (10,20,30))
    with np.load(checked(c.read(w.RUN/"cpu/result.json")["masks"]),allow_pickle=False) as archive:
        need(set(archive.files)==set(masks) and all(np.array_equal(archive[key],x) for key,x in masks.items()),"region drift")
    if k==10:
        check_parent(arrays,policy)
    if arm=="F" and ref is not None:
        need(all(np.array_equal(x,ref[key]) for key,x in arrays.items() if key.startswith(("terrain","soil_"))),
             "fixed terrain changed")
    if arm=="J" and k==10:
        need(all(digest(x.tobytes())==digest(ref[key].tobytes()) for key,x in arrays.items()),"arm inputs/precision")
        file=c.read(w.RUN/"first/F/obs-10.json")["arrays"]
    else:
        parent=ref if arm=="F" else None
        raw=encode(arrays,parent)
        file=put(w.folder/f"frame-{k}.bin",raw)
        copy=decode(checked(file).read_bytes(),parent)
        need(all(x.tobytes()==copy[name].tobytes() for name,x in arrays.items()),"codec")
    images=[]
    for key in ("fit",*r.hd.FIT):
        label="164 整图" if key=="fit" else "164/"+key
        images.append(image(r,f"{arm}-{k}-{key}",arrays[key],f"{arm} 组 · 累计 {k} 对 · "+label))
    data=dict(arm=arm,step=k,state=c.state_digests(trial),arrays=file,images=images,metrics=metrics,
              hashes={key:digest(x.tobytes()) for key,x in arrays.items()},resources=dict(w.guard.peaks),
              host=w.host(False),at=c.now(),counts=dict(trial.counts))
    put(w.folder/f"obs-{k}.json",data)
    return data,arrays


def run_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,dev):
    phase=ticket["phase"]
    start=10 if phase=="first" else 20
    end=start+10
    guard=w.guard=w.install_guard(ticket,monitor,start)
    guard.check("entry" if dev is None else "arm_entry")
    if dev is None:
        dev=r.driver.device_install()
    trial,parent,initial=restore_parent(base,policy,arm,dev)
    arm_pin=digest((ticket["policy"]["sha256"]+arm).encode())
    trial.lineage["policySha256"]=arm_pin
    result=dict(arm=arm,parent=initial,armPin=arm_pin,start=start,end=end,started=c.now(),
                inherited=SHA,inputs=policy["target"],device=str(dev))
    ref=None
    if start==20 or arm=="J":
        ref=decode(checked(c.read(w.RUN/"first/F/obs-10.json")["arrays"]).read_bytes())
    guard.charge=True
    c.room(w.RUN,reserve=72*c.MIB+c.usage(w.RUN.parent/policy["preparationOnly"]))
    if start==10:
        result["probe"]=probe(r,trial,samples[w.TARGET],guard)
        frame,ref=record(r,trial,samples,variants,inputs,targets,arm,start,policy,ref)
    else:
        prior=read(read(ticket["previous"])["result"])["arms"][arm]
        trial=child(base,trial.lineage,parent,prior["checkpoint"],20,dev)
        need(prior["checkedReload"] and c.state_digests(trial)==prior["endStates"],"prior segment")
        frame=c.read(w.RUN/"first"/arm/"obs-20.json")
        prev=decode(checked(frame["arrays"]).read_bytes(),ref if arm=="F" else None)
        check_frame(prev,replay(r,trial,samples,inputs))
        result["prior"]=prior["checkpoint"]
        del prev
    result.update(initial=c.state_digests(trial),before=signatures(trial))
    observed=[]
    handles=[]
    calls=dict(G=0,D=0)
    def count(key):
        def tick(*args):
            calls[key]+=1
            need(calls[key]<=(49 if key=="G" else 30),"unexpected network call")
        return tick
    handles.extend([trial.g.register_forward_pre_hook(count("G")),trial.d.register_forward_pre_hook(count("D"))])
    for w.step in range(start+1,end+1):
        at=c.now()
        guard.check("before_pair")
        c.room(w.RUN,reserve=72*c.MIB+c.usage(w.RUN.parent/policy["preparationOnly"]))
        with sj.candidate(trial.g):
            joint=r.Joint(trial.g,inputs,targets,"B",guard.check)
            try:
                with intervention(trial,arm,joint) as proof:
                    row=w.fit_step(trial,samples[w.TARGET],joint.extra,joint=joint,object_only=arm=="F")
            except BaseException:
                data=st.serialize_checkpoint(dict(counts=trial.counts,optimizers=[_cpu_state(o.state_dict()) for o in (trial.go,trial.do)]))
                put(w.folder/"failed-optimizers.pt.z",zlib.compress(data,1))
                raise
        del joint
        row.update(intervention=proof,arm=arm,started=at,at=c.now(),resources=dict(guard.peaks),card=guard.latest["card"],
                   host=w.host(False),counts=dict(trial.counts),state=c.state_digests(trial))
        if arm=="F":
            need(row["roles"]["shared"]["actual"]["norm"]==row["roles"]["terrain"]["actual"]["norm"]==0,"frozen drift")
        put(w.folder/f"step-{w.step}.json.z",zlib.compress(c.encoded(row),5))
        if w.step in policy["observations"]:
            if w.step==end:
                guard.charge=False
            frame,_=record(r,trial,samples,variants,inputs,targets,arm,w.step,policy,ref)
            observed.append(w.step)
        put(w.folder/"progress.json",dict(step=w.step,loss=row["loss"],observed=frame["step"],
            metrics=frame["metrics"],at=c.now(),resources=dict(guard.peaks)),replace=True)
    for h in handles:
        h.remove()
    need(calls=={"G":20+8*(len(observed)-1)+13,"D":30} and guard.completed==dict(D=end,G=end),"exact pair count")
    result.update(endStates=c.state_digests(trial),after=signatures(trial),calls=calls,counts=dict(trial.counts),
                  observed=observed,checkpoint=put(w.folder/"research.pt.z",pack(trial,arm),reserve=c.MIB))
    lineage=trial.lineage
    del trial
    fresh=child(base,lineage,parent,result["checkpoint"],end,dev)
    need(c.state_digests(fresh)==result["endStates"],"checkpoint drift")
    final=decode(checked(frame["arrays"]).read_bytes(),ref if arm=="F" else None)
    check_frame(final,replay(r,fresh,samples,inputs))
    need(c.state_digests(fresh)==result["endStates"],"replay mutated state")
    guard.check("segment_complete")
    result.update(peaks=guard.peaks,checkedReload=True,finished=c.now())
    put(w.folder/"arm.json",result)
    return result,dev


def execute(r,policy,base,samples,variants,inputs,targets,ticket,monitor,result):
    import gc
    phase=ticket["phase"]
    need(policy["inputs"]["previousPolicy"]["sha256"]=="311016dc70c6107ddd4ae8ba5c162c17f2e7e8490575df598e6784d03e43084e"
         and policy["limits"]==read(policy["inputs"]["previousPolicy"])["limits"],"hard limits")
    need(policy["orderPerArm"]==[w.TARGET]*20 and policy["model"]=="spatial_joint_v1","research contract")
    need(result["inputs"]==read(policy["inputs"]["parentResult"])["inputs"],"parent inputs")
    if phase in ("cpu","reload"):
        prepare(r,policy,base,samples,variants,inputs,targets,ticket,result)
        return
    if phase=="last":
        gate=c.read(w.RUN/"continuation.json")
        need(gate["eligible"] and gate["first"]==ticket["previous"] and all(gate["gates"].values()),"continuation")
    parent=w.folder
    result["arms"]={}
    device=None
    for arm in policy["arms"]:
        w.folder=parent/arm
        w.folder.mkdir()
        w.guard=None
        w.step=10 if phase=="first" else 20
        put(w.folder/"started.json",dict(at=c.now(),arm=arm,step=w.step,ticket=w.receipt))
        with w.sampler(w.folder):
            row,device=run_arm(r,policy,base,samples,variants,inputs,targets,ticket,monitor,arm,device)
        result["arms"][arm]=row
        del row
        gc.collect()
        torch.cuda.empty_cache()
        w.folder=parent
    need(result["arms"]["F"]["parent"]==result["arms"]["J"]["parent"],"initial state conflict")

