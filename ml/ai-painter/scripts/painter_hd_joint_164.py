"""One isolated two-arm experiment within the existing learning controller."""
from pathlib import Path
import sys
import os
import io
import json
import time
import zlib
from contextlib import nullcontext

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "ml/ai-painter" / x) for x in ("scripts","src",".venv/Lib/site-packages")]
import painter_b09_native_164 as w
from painter_b09_native_164 import c, digest, need, read, checked, put, vector, snap, summary, compare, TARGET, HELD

ID = "hd-joint-164-v1"
RUN = ROOT/".runtime/ai-painter/learning-capacity-experiments"/ID
POLICY = ROOT/"data/ai-painter/system-governance"/("ai-painter-"+ID+".json")
STEPS = 10
POINTS = [0,1,5,10]


spatial = None


def select_spatial():
    global ID,RUN,POLICY
    ID="spatial-164-v1"
    RUN=RUN.parent/ID
    POLICY=POLICY.parent/("ai-painter-"+ID+".json")


def scope(model,arm):
    if spatial and arm=="B":
        return spatial.model.candidate(model)
    return nullcontext()


def renderer(inputs,arm):
    if spatial:
        return (spatial.model.render if arm=="B" else hd.render),inputs[arm]
    return hd.render,inputs


def modules():
    global np,torch,gate,entry,profile,driver,hd,jp,spatial
    if ID in ("spatial-164-v1",w.ID_R2,*w.SEGMENTED):
        import painter_spatial_164 as spatial
    import numpy as np
    import torch
    import prepare_native_stage0_gate as gate
    import prepare_native_stage0_training as entry
    import painter_stage4_rock_background_training_profile_v1 as profile
    from ai_painter.complete_world import native_stage0_formal_device as driver, hd_joint_local as hd
    from ai_painter.complete_world import terrain_ecology_native_joint_priority_device_v1 as jp
    for name in ("np","torch","gate","entry","profile","driver","ID","RUN"):
        setattr(w,name,globals()[name])


def prepare_windows(pkg,ch,s,policy):
    from PIL import Image
    row=pkg["variants"][0]
    raw=zlib.decompress(checked(row["file"]).read_bytes())
    need(row["key"]=="original" and digest(raw)==row["digest"],"HD conditions")
    x=torch.from_numpy(np.frombuffer(raw,dtype=np.uint8).reshape(23,768,1024).copy()).float()/255
    inputs=hd.native_inputs(x,row["table"],ch,*profile.parent.validate_sample_ecology(s))
    with Image.open(checked(policy["inputs"]["source"])) as im:
        need(im.size==(1024,768) and im.mode=="RGB","registered source")
        rgb=torch.from_numpy(np.array(im)).permute(2,0,1)
        with np.load(checked(policy["inputs"]["labels"]),allow_pickle=False) as labels:
            targets=hd.targets(rgb,labels,inputs)
        need(torch.equal(torch.from_numpy(np.array(im.resize((256,192),Image.Resampling.LANCZOS))).permute(2,0,1).float()/255,
                         s["image"]),"HD to release linkage")
    return inputs,targets


def roles(g):
    groups={k:[] for k in [*g.object_rgb_heads,"object","terrain","shared"]}
    for i,(name,p) in enumerate(g.named_parameters()):
        if name.startswith("object_rgb_heads."):
            k=name.split(".")[1]
        elif ".appearance." in name or ".footprint_head." in name:
            k="object"
        elif ".final_rgb_decoder." in name or ".responsibility_heads." in name:
            k="terrain"
        else:
            need(".terrain." in name or name.startswith("terrain_ecology_projection."),name)
            k="shared"
        groups[k].append(i)
    need(all(groups.values()) and sum(map(len,groups.values()))==109,"roles")
    return groups


def project(g,raw):
    """Apply the original arithmetic and tolerances again to the combined VJPs."""
    need(tuple(raw)==jp.COMPONENTS_IN_ORDER,"five gradient ordering")
    carrier=jp._cpu_carrier(g)
    rows=[tuple(None if x is None else torch.from_numpy(x) for x in values) for values in raw.values()]
    jp._additional_nonhead_gate(tuple(torch.zeros(48,7) if a[108] is None else a[108] for a in rows))
    out,facts=jp.frozen.apply_object_joint_rgb_structure_priority_update_cpu(model=carrier,
        parameters=tuple(carrier.parameters()),total_gradients=rows[0][:108],structured_gradients=rows[1][:108],
        whole_frame_gradients=rows[2][:108],core_gradients=rows[3][:108],support_gradients=rows[4][:108])
    jp._verify_carrier(g,carrier)
    return (*out,rows[0][108]),facts["headDiagnostics"]


class Joint:
    def __init__(self,g,inputs,targets,arm,check,*,native_calls=None):
        params=list(g.parameters())
        self.params=params
        self.groups=roles(g)
        self.grad=[None]*len(params)
        self.names=[name for name,_ in g.named_parameters()]
        self.meta={"loss":0.,"arm":arm,"terms":{},"bodies":{},"prediction":{}}
        render,windows=renderer(inputs,arm)
        probes={}
        for k in hd.FIT:
            check()
            with profile.parent.generator_fp32_scope(params[0].device):
                pred=render(g,windows[k])[0]
                if native_calls is not None:
                    native_calls["native"]+=1
                loss,terms=hd.objective(pred,targets[k],"B" if spatial else arm)
                y=targets[k]["B"].to(pred.device)
                body=targets[k]["masks"]["body"].to(pred.device)
                err=(pred-y).abs()[:,body].mean()
                self.meta["bodies"][k]=float(err.detach())
                self.meta["prediction"][k]=hd.sha(pred.detach().cpu())
                probes[k]=vector(snap(torch.autograd.grad(err,params,allow_unused=True,retain_graph=True)),params)
                rows=snap(torch.autograd.grad(loss,params,allow_unused=True))
            need(np.any(probes[k]),"body unreachable")
            self.meta["loss"]+=float(loss.detach())
            self.meta["terms"][k]={n:float(t.detach()) for n,t in terms.items()}
            for i,x in enumerate(rows):
                if x is not None:
                    self.grad[i]=x if self.grad[i] is None else self.grad[i]+x
        self.extra=self.groups,probes,self.meta["bodies"],{"grid":1024,"dtype":"float32","reference":"B"}
        need(all(p.grad is None for p in params),"local gradients leaked")

    def failure(self,raw):
        return {**getattr(self,"original",raw),"local":self.grad}

    def combine(self,g,raw,candidate):
        self.original=raw.copy()
        params=self.params
        orig=vector(next(iter(raw.values())),params)
        off=vector(snap(candidate),params)
        local=vector(self.grad,params)
        # Direct sum. Keep the original four-term VJPs intact and add the same independent
        # local derivative to total and structured. Never substitute the sum of components for total.
        for key in jp.COMPONENTS_IN_ORDER[:2]:
            raw[key]=[x if a is None else a if x is None else a+x
                      for a,x in zip(raw[key],self.grad,strict=True)]
        out,heads=project(g,raw)
        on=vector(snap(out),params)
        self.expected=summary(on)
        indexes=np.cumsum([0]+[p.numel() for p in params])
        by={}
        for k,indices in {**self.groups,"all":range(len(params))}.items():
            ix=np.concatenate([np.arange(indexes[i],indexes[i+1]) for i in indices])
            diff=on[ix]-off[ix]
            by[k]=dict(local=summary(local[ix]),globalRaw=summary(orig[ix]),globalProjected=summary(off[ix]),
                       localVsGlobal=compare(local[ix],orig[ix]),effective=summary(diff),preserved=compare(local[ix],diff))
            if k in ("shared","terrain","object","object_tree","object_rock","object_footprints"):
                need(np.any(local[ix]) and np.any(diff),"joint gradient missing "+k)
        self.meta.update(projected=self.expected,roles=by,projection=heads,parameters=[self.names[i] for i,x in enumerate(self.grad)
            if x is not None and np.any(x)],globalGradients={k:summary(vector(a,params)) for k,a in self.original.items()})
        return tuple(t.to(device=p.device) for t,p in zip(out,params,strict=True))

    def record(self,result,projected,delta):
        need(self.expected==summary(projected),"actual optimizer gradient differs")
        local=vector(self.grad,self.params)
        self.meta.update(actual=compare(local,delta),projected=self.expected)
        result["local"]=self.meta
        result["loss"].update(globalG=result["loss"]["G"],local=self.meta["loss"])
        result["loss"]["G"]+=self.meta["loss"]


def geometry_audit(s,variants,ch):
    from ai_painter.complete_world.object_feature_aggregation_v26_v2_cpu import validate_bound_object_views
    groups={}
    reference=s["conditions"]
    def views(x,table):
        rows=validate_bound_object_views(x,table,ch,geometry=s["native_stage_geometry"])
        return {a["objectId"]:(a["value"],hd.sha(v.subject_conditions),hd.sha(v.subject_mask),a["footprint"])
                for a,v in zip(table,rows,strict=True)}
    ref=views(reference,s["objectInstanceTable"])
    with torch.no_grad():
        for key,ctl in variants.items():
            x,t,_,_=w.observation_inputs(s,ctl,ch)
            other=views(x,t)
            changed={k:int((x[i]!=reference[i]).sum()) for i,k in enumerate(ch) if not torch.equal(x[i],reference[i])}
            fields=[[k for k,v in other.items() if ref[k][j]!=v[j]] for j in range(4)]
            removed=sorted(set(ref)-set(other))
            groups[key]=dict(channels=changed,removed=removed,renumbered=fields[0],features=fields[1],cores=fields[2],footprints=fields[3])
            if key=="type002" and spatial:
                spatial.category(t,s,changed,fields,removed)
            elif key=="renumber":
                need(set(changed)=={"object_instance"} and fields[0] and not any(fields[1:]) and not removed,"reindex confound")
            else:
                need({"collision","signed_distance_object_ground","object_footprints"}<=set(changed)
                     and len(removed+fields[3])==1 and (removed+fields[3])[0].endswith(":"+key[-3:]),"wrong intervention")
    return groups


def png(x):
    return w.driver.png(np.rint(x.transpose(1,2,0).clip(0,1)*255).astype("uint8"))


def observe(trial,samples,variants,inputs,targets,arm,k,check,*,repeat=False):
    from painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1 import observation_scope
    before=c.state_digests(trial)
    source=samples[TARGET]
    dev=next(trial.g.parameters()).device
    store=arm in ("A","B") and not repeat
    images=[]
    def save(name,x):
        images.append(put(RUN/"images"/f"{arm}-{k}-{name}.png",png(x)))
    def forward(s):
        check()
        p,e=profile.parent.sample_forward(trial.g,s,return_evidence=True)
        need(tuple(p.shape)==(1,3,192,256) and torch.isfinite(p).all(),"invalid map")
        return p[0].cpu().numpy().copy(),e
    metrics={}
    effects={}
    arrays={}
    which=arm[-1] if spatial else arm
    render,windows=renderer(inputs,which)
    native={}
    values={}
    with scope(trial.g,which),observation_scope(trial.g,trial.d):
        trial.g.eval()
        fit,ev=forward(source)
        if not repeat:
            held,_=forward(samples[HELD])
            need(np.array_equal(fit,forward(source)[0]),"repeat changed")
            terrain=ev["terrainRgb"][0].cpu().numpy()
            metrics.update(mapMAE=float(np.abs(fit-source["image"].numpy()).mean()),
                           heldMAE=float(np.abs(held-samples[HELD]["image"].numpy()).mean()))
            if spatial:
                spatial.transfer(inputs,samples,forward,metrics,save if store else None)
            if store:
                save("map",fit)
                if k in (0,STEPS):
                    save("held",held)
                arrays.update(fit=fit)
                if k in (0,STEPS):
                    arrays.update(held=held,terrain=terrain)
            elif arm.startswith("cpu"):
                save("map",fit)
                save("held",held)
            yy,xx=np.indices(fit.shape[1:])
            for key,control in variants.items():
                check()
                profile.parent._bound_device(trial.g,source)
                x,table,season,eco=w.observation_inputs(source,control,trial.channels)
                with profile.parent.generator_fp32_scope(dev):
                    value,_=trial.g(x[None].to(dev),table,appearance_regime=season,ecology_regime=eco,return_evidence=True)
                changed=value[0].cpu().numpy()
                diff=np.abs(changed.astype("float64")-fit).mean(axis=0)
                need(np.isfinite(diff).all(),"control RGB")
                idx=1 if key=="renumber" else int(key[-3:])-1
                f=source["objectInstanceTable"][idx]["footprint"]
                def region(x,y,w,h,r=0):
                    return (xx*4+2>=x-r)&(xx*4+2<x+w+r)&(yy*4+2>=y-r)&(yy*4+2<y+h+r)
                x0,y0,dx,dy=[f[n] for n in ("x","y","width","height")]
                old=region(x0,y0,dx,dy)
                new=region(x0+40,y0,dx,dy)
                far=~region(x0,y0,dx+40,dy,64)
                others=(source["conditions"][trial.channels.index("object_footprints")].numpy()>.5)&~old
                effects[key]=dict(old=float(diff[old].mean()),east40=float(diff[new].mean()),
                    unrelated=float(diff[far].mean()),otherCores=float(diff[others].mean()),
                    mean=float(diff.mean()),peak=float(diff.max()),over=int((diff>1/255).sum()),sha=digest(changed.tobytes()))
                if key=="renumber":
                    need(diff.max()<1/255,"material reindex effect")
                if store and k in (0,STEPS):
                    save(key,changed)
                    effects[key]["rms"]=float(np.sqrt(np.mean(diff**2)))
        local={}
        for i in hd.WINDOWS if not repeat else ("002",):
            check()
            with profile.parent.generator_fp32_scope(dev):
                pred,ground,typed,base=render(trial.g,windows[i])
            x=pred.cpu().numpy()
            values[i]=x
            local[i]=digest(x.tobytes())
            row=targets[i]
            if not repeat:
                body=row["masks"]["body"].numpy()
                if body.any():
                    metrics["body"+i]=w.weighted(x,row["B"].numpy(),body)
                    metrics["terrain"+i]=w.weighted(ground.cpu().numpy(),row["B"].numpy(),body)
                if store:
                    save(i,x)
                    if i in hd.FIT or k in (0,STEPS):
                        arrays[i]=x
                    if i in hd.FIT:
                        arrays["ground"+i]=ground.cpu().numpy()[:,body]
                        if spatial and k in (0,STEPS):
                            for label,tensor in [("terrain",ground),("typed",typed),("base",base)]:
                                arrays[label+i]=tensor.cpu().numpy()
                if arm.startswith("cpu"):
                    save(i,x)
                    if not spatial:
                        save("low"+i,row["A"].numpy())
                    if arm!="cpuB":
                        save("high"+i,row["B"].numpy())
        if spatial and not repeat and k in (0,STEPS):
            native=spatial.compare_windows(trial.g,inputs,which,render,values,check,save if store else None,
                                           profile.parent.generator_fp32_scope)
    need(c.state_digests(trial)==before,"observation mutated state")
    result=dict(step=k,rgb=digest(fit.tobytes()),local=local,metrics=metrics,images=images,controls=effects)
    if spatial:
        result["nativeControls"]=native
    if store:
        buf=io.BytesIO()
        np.savez_compressed(buf,**arrays)
        result["arrays"]=put(w.folder/f"frame-{k}.npz",buf.getvalue())
        put(w.folder/f"obs-{k}.json",result)
    return result


def cpu_checkpoint(trial):
    from ai_painter.complete_world import native_stage0_training as st
    need(not trial.go.state and not trial.do.state and not any(trial.counts.values()),"initial CPU state")
    data=dict(schema=st.SCHEMA,counts=trial.counts,lineage=trial.lineage,modes=trial.expected_modes,
              historySha256=trial.history_hash,models=[n.state_dict() for n in (trial.g,trial.d)],
              optimizers=[o.state_dict() for o in (trial.go,trial.do)],rng=st.rng())
    return st.serialize_checkpoint(data)


def rehearsal(base,pin,samples,variants,inputs,targets,ticket,result):
    from ai_painter.complete_world import native_stage0_training as st
    need(os.environ["CUDA_VISIBLE_DEVICES"]=="","CPU isolation")
    trial=w.trial_for(base,pin)
    trial.lineage.update(executionDevice="cpu",scope="untrained_hd_rehearsal")
    initial=c.state_digests(trial)
    phase=ticket["phase"]
    def check(*_):
        need(time.time()<w.deadline and not (RUN/"cancel").exists(),"cpu deadline")
        w.host(False)
    if phase=="cpu":
        (RUN/"images").mkdir()
        result["controls"]=geometry_audit(samples[TARGET],variants,trial.channels)
        if spatial:
            frames={}
            for arm in ("A","B"):
                frame=observe(trial,samples,variants,inputs,targets,"cpu"+arm,0,check)
                frames[arm]=frame
                raw={}
                def event(stage,kind,grads):
                    if stage=="complete" and kind=="generator":
                        raw[jp.COMPONENTS_IN_ORDER[len(raw)]]=snap(grads)
                with scope(trial.g,arm),driver.stage0_objective(profile,trial.g):
                    proof=profile.zero_update_probe(trial.g,trial.d,samples[TARGET],trial.channels,check,event=event)
                    need(proof["passed"] and proof["optimizerUpdates"]==0,"spatial zero probe")
                    candidate,_=project(trial.g,raw)
                    joint=Joint(trial.g,inputs,targets,arm,check)
                    joint.combine(trial.g,raw,candidate)
                need(all(joint.meta["prediction"][key]==frame["local"][key] for key in hd.FIT),"local replay")
                result[arm]=dict(joint.meta,probe=proof)
                del joint,raw,candidate
            need(result["A"]["prediction"]!=result["B"]["prediction"] and
                 result["A"]["projected"]!=result["B"]["projected"],"inactive architecture")
            result.update(frames=frames["B"],baseline=frames["A"],
                          checkpoint=put(w.folder/"untrained.pt",cpu_checkpoint(trial)),forwards=26,localForwards=31)
        else:
            result["frames"]=observe(trial,samples,variants,inputs,targets,phase,0,check)
            raw={}
            def event(stage,kind,grads):
                if stage=="complete" and kind=="generator":
                    raw[jp.COMPONENTS_IN_ORDER[len(raw)]]=snap(grads)
            with driver.stage0_objective(profile,trial.g):
                proof=profile.zero_update_probe(trial.g,trial.d,samples[TARGET],trial.channels,check,event=event)
            need(proof["passed"] and proof["optimizerUpdates"]==0,"CPU zero probe")
            result["probe"]=proof
            candidate,_=project(trial.g,raw)
            for arm in ("A","B"):
                joint=Joint(trial.g,inputs,targets,arm,check)
                joint.combine(trial.g,raw.copy(),candidate)
                result[arm]=joint.meta
            need(result["A"]["prediction"]==result["B"]["prediction"] and
                 result["A"]["projected"]!=result["B"]["projected"],"no isolated detail signal")
            result.update(checkpoint=put(w.folder/"untrained.pt",cpu_checkpoint(trial)),forwards=10,localForwards=13)
    else:
        prev=read(read(ticket["previous"])["result"])
        need(prev["pid"]!=os.getpid() and initial==prev["initial"],"CPU process/initial")
        data=st.deserialize_checkpoint(checked(prev["checkpoint"]).read_bytes())
        need(data["lineage"]==trial.lineage and data["counts"]==trial.counts and
             data["modes"]==trial.expected_modes and data["schema"]==st.SCHEMA,"CPU checkpoint identity")
        for i,(n,opt) in enumerate([(trial.g,trial.go),(trial.d,trial.do)]):
            n.load_state_dict(data["models"][i],strict=True)
            opt.load_state_dict(data["optimizers"][i])
            st.optimizer_check(opt,n,0)
        st.restore_rng(data["rng"])
        cases=[("cpuA","baseline"),("cpuB","frames")] if spatial else [(phase,"frames")]
        for arm,slot in cases:
            repeat=observe(trial,samples,variants,inputs,targets,arm,0,check,repeat=True)
            need(repeat["rgb"]==prev[slot]["rgb"] and repeat["local"]["002"]==prev[slot]["local"]["002"],"CPU reload output")
        result.update(forwards=len(cases),localForwards=len(cases),checkedReload=True)
    need(initial==c.state_digests(trial) and not torch.cuda.is_initialized(),"CPU state")
    result.update(initial=initial,prepared=True,cuda=False,status="research_inputs_verified",executionState="completed")


def authenticate():
    p=c.read(POLICY)
    independent=ID==w.ID_R2
    if ID in w.DUAL_IDS:
        import painter_independence_164 as study
        study.verify_policy(p)
        need(tuple(p["retained"])==w.RETAINED_PAIRED and p["isolatedBytes"]==p["storageContract"]["records"]
             and read(p["inputs"]["budgetAudit"])["storageContract"]==c.paired_storage_contract(p),"1617 storage")
    elif ID==w.ID_CONTINUE:
        import painter_independence_164 as study
        study.verify_policy(p)
        need(tuple(p["retained"])==w.RETAINED_CONTINUE and p["isolatedBytes"]==w.STORAGE_CONTINUE["records"]
             and read(p["inputs"]["budgetAudit"])["storageContract"]==w.STORAGE_CONTINUE,"1503 storage")
    else:
        need(p["budget"]==(40 if independent else STEPS*2) and
             p["observations"]==([10,11,15,20,25,30] if independent else POINTS)
             and p["arms"]==(["F","J"] if independent else ["A","B"]),"study plan")
    need(p["runId"]==ID and p["taskId"]=="WORLD-BASELINE-001" and p["retries"]==0 and
         p["seed"]==20260929 and p["target"]==TARGET and p["held"]==HELD
         and p["windows"]=={k:list(v) for k,v in hd.WINDOWS.items()} and p["fit"]==list(hd.FIT)
         and p["formalTraining"] is False and p["publish"] is False,"study identity")
    if independent:
        need(p["storageContract"]==w.STORAGE_R2 and tuple(p["retained"])==w.RETAINED_R2 and
             p["isolatedBytes"]==w.STORAGE_R2["records"] and p["factor"]=="typed-ac-rms-v1" and
             read(p["inputs"]["budgetAudit"])["storageContract"]==w.STORAGE_R2,"independent storage and factor")
    v=read(p["programBase"])
    need(v["base"]["sha256"]=="a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d","math lineage")
    base=read(v["base"])
    fixes={x["before"]["path"]:x["after"] for x in v["changes"]}
    refs=[fixes.get(x["path"],x) for x in base["programs"]]+v["dependencies"]
    pins={x["path"]:x for x in refs}
    for item in p["currentReaders"]:
        prior,after=item["before"],item["after"]
        need(pins[prior["path"]]["sha256"]==prior["sha256"] and after["path"]==prior["path"],"reader lineage")
        pins[after["path"]]=after
    for x in p["programs"]:
        need(x["path"] not in pins or pins[x["path"]]["sha256"]==x["sha256"],"multiple program identities")
        pins[x["path"]]=x
    for x in [*pins.values(),*p["inputs"].values()]:
        checked(x)
    need(base["runId"]==v["candidate"] and base["service"]["interpreter"]["sha256"]==digest(Path(sys.executable).read_bytes()),"runtime")
    c.RUN_ID=v["candidate"]
    c.POLICY=checked(v["base"])
    return p,base,{k:v["sha256"] for k,v in pins.items()}


def run_arm(base,pin,samples,variants,inputs,targets,ticket,monitor,result,reader):
    arm=ticket["phase"]
    w.guard=guard=w.install_guard(ticket,monitor,0)
    guard.check("entry")
    dev=driver.device_install()
    w.seed()
    torch.cuda.manual_seed(20260929)
    guard.charge=True
    g,d,origin=gate.fresh_networks(result["channels"],reader.json(gate.R113),policy=base)
    need(origin==base["initialState"],"probe start")
    g.to(dev)
    d.to(dev)
    failure={}
    raw={}
    def event(stage,kind,grads):
        if stage=="complete" and kind=="generator":
            raw[jp.COMPONENTS_IN_ORDER[len(raw)]]=snap(grads)
    try:
        with scope(g,arm),driver.stage0_objective(profile,g),driver.training_precision(g,guard.check) as mode:
            proof=profile.zero_update_probe(g,d,samples[TARGET],result["channels"],guard.check,
                                            event=event,failure_evidence=failure)
        proof["trainingNumerics"]=driver.precision_receipt(mode)
        need(proof["passed"] and proof["optimizerUpdates"]==0 and not proof["optimizerCreated"],"probe")
        put(w.folder/"probe.json",proof)
        result["probe"]=proof
    except BaseException:
        if raw:
            w.store_failure(raw)
        put(w.folder/"probe-failure.json",failure)
        raise
    del g,d,raw
    arm_pin=digest((pin+arm).encode())
    trial=w.trial_for(base,arm_pin)
    trial.install_cuda(dev)
    trial.history_hash=w.history(0)
    need(len(list(trial.g.parameters()))==109 and len(list(trial.d.parameters()))==14,"complete architecture")
    result.update(initialStates=c.state_digests(trial),profile=trial.lineage,armPin=arm_pin)
    if arm=="B":
        prev=read(read(ticket["previous"])["result"])
        need(prev["phase"]=="A" and prev["pid"]!=os.getpid() and prev["checkedReload"]
             and prev["initialStates"]==result["initialStates"],"unequal initialization")
    def counter(key,limit):
        def tick(*_):
            w.calls[key]+=1
            need(w.calls[key]<=limit,"excess "+key)
        return tick
    limits={"G":STEPS*2+(12 if spatial else 9)*len(POINTS),"D":3*STEPS}
    handles=[trial.g.register_forward_pre_hook(counter("G",limits["G"])),
             trial.d.register_forward_pre_hook(counter("D",limits["D"]))]
    frame=observe(trial,samples,variants,inputs,targets,arm,0,guard.check)
    if arm=="B":
        first=c.read(RUN/"A/obs-0.json")
        if spatial:
            need(first["rgb"]!=frame["rgb"] and first["local"]!=frame["local"],"inactive candidate")
        else:
            need(first["rgb"]==frame["rgb"] and first["local"]==frame["local"],"initial prediction mismatch")
    last=None
    for w.step in range(1,STEPS+1):
        guard.check("before_pair")
        if spatial:
            # Six full G derivatives plus two AdamW moments for both networks,
            # their serialization and the pair receipts. Keep the original guard too.
            c.room(RUN,reserve=72*c.MIB)
        put(w.folder/"current.json",dict(step=w.step,started=c.now(),calls=w.calls),replace=True)
        with scope(trial.g,arm):
            joint=Joint(trial.g,inputs,targets,arm,guard.check)
        if last is not None:
            last["after"]=joint.meta["bodies"]
            put(w.folder/f"step-{w.step-1}.json",last)
        try:
            with scope(trial.g,arm):
                row=w.fit_step(trial,samples[TARGET],joint.extra,joint=joint)
        except BaseException:
            from ai_painter.complete_world.native_stage0_training import _cpu_state,serialize_checkpoint
            state=serialize_checkpoint(dict(counts=trial.counts,optimizers=[_cpu_state(o.state_dict()) for o in (trial.go,trial.do)]))
            put(w.folder/"failed-optimizers.pt.z",zlib.compress(state,1))
            raise
        row.update(at=c.now(),host=w.host(False),card=guard.latest["card"],calls=dict(w.calls),peaks=dict(guard.peaks))
        put(w.folder/"latest-step.json",row,replace=True)
        last=row
        if w.step in POINTS:
            if w.step==STEPS:
                guard.charge=False
            frame=observe(trial,samples,variants,inputs,targets,arm,w.step,guard.check)
            row["after"]={k:frame["metrics"]["body"+k] for k in hd.FIT}
            put(w.folder/f"step-{w.step}.json",row)
            last=None
        put(w.folder/"progress.json",dict(step=w.step,loss=row["loss"],metrics=frame["metrics"],
            observed=frame["step"],resources={**guard.peaks,"hostFreeBytes":row["host"]["freeBytes"]},at=c.now()),replace=True)
        del joint
    for handle in handles:
        handle.remove()
    need(w.calls==limits and trial.counts==dict(generator=STEPS,discriminator=STEPS),"call or budget mismatch")
    result.update(calls=dict(w.calls),endStates=c.state_digests(trial),counts=dict(trial.counts),rgb=frame["rgb"])
    need(all(result["endStates"][k]!=result["initialStates"][k] for k in ("networks","adamw")),"unchanged states")
    result["checkpoint"]=put(w.folder/"research.pt",trial.save_bytes(),reserve=c.MIB)
    del trial
    verify=w.reload_trial(base,arm_pin,result["checkpoint"],STEPS,dev)
    need(c.state_digests(verify)==result["endStates"],"reload state")
    reread=observe(verify,samples,variants,inputs,targets,arm,STEPS,guard.check,repeat=True)
    need(reread["rgb"]==frame["rgb"] and reread["local"]["002"]==frame["local"]["002"],"reload prediction")
    guard.check("segment_complete")
    result.update(checkedReload=True,peaks=guard.peaks)


def restrict_research_cores():
    """Restrict this worker before the unchanged two-CPU job guard. Reject sibling threads."""
    import ctypes as win
    kernel=win.WinDLL("kernel32",use_last_error=True)
    size=win.c_ulong()
    kernel.GetLogicalProcessorInformation(None,win.byref(size))
    need(win.sizeof(win.c_void_p)==8 and size.value>0 and size.value%32==0,"processor topology")
    buf=win.create_string_buffer(size.value)
    need(kernel.GetLogicalProcessorInformation(buf,win.byref(size)),"processor information")
    raw=buf.raw
    cores=[int.from_bytes(raw[i:i+8],"little") for i in range(0,size.value,32)
           if int.from_bytes(raw[i+8:i+12],"little")==0]
    kernel.GetCurrentProcess.restype=win.c_void_p
    current=win.c_void_p(kernel.GetCurrentProcess())
    allowed,system=win.c_size_t(),win.c_size_t()
    need(kernel.GetProcessAffinityMask(current,win.byref(allowed),win.byref(system)),"affinity")
    mask=c.read(POLICY)["workerAffinity"]
    need(mask==20 and allowed.value&mask==mask and sum(bool(m&mask) for m in cores)==2,"two physical cores")
    need(kernel.SetProcessAffinityMask(current,win.c_size_t(mask)),"restrict CPU set")
    return mask


def failed_updates(folder,start,length=10):
    """Recover this arm's new commits only. The post-step hook can fail before publication."""
    intents=dict(D=0,G=0)
    confirmed=dict(D=0,G=0)
    unknown=[]
    depth=dict(D=start,G=start)
    def read_update(path,step,key):
        need(not path.is_symlink() and path.stat().st_nlink==1,"redirected update")
        row=c.read(path)
        need(row["key"]==key and row["step"]==step and row["runId"]==w.ID and
             row["pid"]==os.getpid(),"unbound update")
        return row
    for step in range(start+1,start+length+1):
        for key in ("D","G"):
            intent=folder/f"{step}-{key}-intent.json"
            receipt=folder/f"{step}-{key}-confirmed.json"
            if not intent.exists() and not receipt.exists():
                continue
            need(depth==dict(D=step-(key=="D"),G=step-1),"out of order update")
            need(read_update(intent,step,key)["ticket"]==w.receipt,"update ticket changed")
            intents[key]+=1
            if not receipt.exists():
                unknown.append(dict(key=key,step=step))
                depth[key]=None
                continue
            row=read_update(receipt,step,key)
            depth[key]+=1
            need(row["intent"]==c.binding(intent) and row["completed"]==depth,"unbound confirmation")
            confirmed[key]+=1
    return dict(startDepth=start,intents=intents,confirmed=confirmed,unknown=unknown,depth=depth)


def failure_record(folder,phase,independent,error):
    import traceback
    counts=w.guard.completed if w.guard else None
    record=dict(at=c.now(),step=w.step,calls=w.calls,counts=counts,peaks=w.guard.peaks if w.guard else None,
                message=str(error)[:1500],trace=traceback.format_exc()[-8000:])
    if not independent:
        return record
    # Retain all completed forwards, including earlier scopes and the previous arm.
    scopes=w.call_scopes
    totals={key:sum(row[key] for arm in scopes.values() for row in arm.values()) for key in ("D","G","native")}
    record.update(phase=phase,calls=totals,callsByArm=scopes,updates={},counts=None)
    if w.ID in w.SEGMENTED:
        record["diagnosticCalls"]=getattr(w,"diagnostic_calls",{})
        if getattr(error,"_painter_write_errors",None):
            record["evidenceWriteErrors"]=list(error._painter_write_errors)
    if phase in ("first","last"):
        for arm in ("F","J"):
            root=folder/arm
            active=w.folder==root
            if active:
                record.update(arm=arm,completedInMemory=counts)
            try:
                if not root.exists() and not active:
                    continue
                need(root.is_dir() and not root.is_symlink(),"invalid arm directory")
                if w.ID in w.SEGMENTED:
                    from painter_independence_164 import stage_bounds
                    start,end=stage_bounds(c.read(POLICY),phase)
                    proof=failed_updates(root,start,end-start)
                else:
                    proof=failed_updates(root,10 if phase=="first" else 20)
                if active and counts is not None:
                    need(all(n is None or counts[k]==n for k,n in proof["depth"].items()),"counter mismatch")
                    record["counts"]=proof["depth"]
                record["updates"][arm]=proof
            except Exception as invalid:
                # Never replace the original failure with a secondary evidence read failure.
                record["updates"][arm]=dict(confirmed=None,unknown=True,reason=str(invalid)[:300])
    return record


def independent_identity(directory,pin):
    """Resolve only supported policies. The closed v7 CPU preparation is evidence only."""
    import re
    physical=os.environ.get("AI_PAINTER_EXECUTION")
    for name in (*w.SEGMENTED,w.ID_R2):
        if physical and not (name in w.DUAL_IDS and re.fullmatch(re.escape(name)+r"(?:-g[0-9a-f]{32})?",physical)):
            continue
        path=directory/("ai-painter-"+(physical or name)+".json")
        if path.is_file() and c.binding(path)["sha256"]==pin:
            need(c.read(path)["runId"]==name and c.read(path).get("executionId",name)==(physical or name),"crossed study identity")
            if name in w.DUAL_IDS:
                short=name==w.ID_TIMING
                p=c.read(path)
                need(p.get("revision")== (c.EXTENSION_1634 if short else c.PAIRED_STORAGE["revision"]) and p.get("arms")==["F","J"] and
                     c.encoded(p.get("segments"))==c.encoded(c.paired_segments(p)) and p.get("storageContract")==c.paired_storage_contract(p) and
                     p.get("factor")=="relative-footprint-luma-v1" and p.get("formalTraining") is False and
                     p.get("publish") is False,"unsupported paired policy")
            return name
    raise ValueError("unregistered or retired study policy")


def main():
    global ID,RUN,POLICY
    need(__debug__ and len(sys.argv)==3 and sys.flags.isolated and sys.flags.dont_write_bytecode,"isolated worker")
    phase,pin=sys.argv[1:]
    if phase.startswith("spatial-"):
        select_spatial()
        phase=phase.removeprefix("spatial-")
    independent=phase.startswith("independence-")
    if independent:
        need(phase==sys.argv[1],"ambiguous research phase")
        ID=independent_identity(POLICY.parent,pin)
        RUN=RUN.parent/os.environ.get("AI_PAINTER_EXECUTION",ID)
        POLICY=POLICY.parent/("ai-painter-"+RUN.name+".json")
        phase=phase.removeprefix("independence-")
    if independent and ID in w.DUAL_IDS:
        short=ID==w.ID_TIMING
        paired_policy=c.read(POLICY)
        if short or paired_policy["storageContract"].get("revision") in (c.EXTENSION_1634,*c.CONTINUOUS_REVISIONS):
            receipt_file=c.PAIRED_RECORDS/("accepted-"+("measurement" if short else "ordinary")+"-1634-b.json")
            recovery=paired_policy.get("executionId")
            preparing=recovery and phase in ("cpu","reload")
            if recovery:
                receipt_file=c.PAIRED_RECORDS/(("prepare-" if preparing else "accepted-")+recovery+".json")
            acceptance=c.binding(receipt_file)
            accepted=c.read(receipt_file)["body"]
            if recovery:
                need(accepted["executionId"]==RUN.name==recovery and
                     accepted["requestId"]==paired_policy["requestId"] and
                     accepted["request"]==paired_policy["inputs"]["executionRequest"] and
                     accepted["stage"]==("cpu_only" if preparing else "admitted"),"wrong execution permit")
                if preparing:
                    need(os.environ.get("CUDA_VISIBLE_DEVICES") == "" and accepted["gpu"] is False
                         and accepted["updates"]==0,"CPU preparation only")
            need(accepted["scope"]==("WORLD-BASELINE-001/M02/1650-G/cpu" if preparing else c.EXTENSION_1634) and accepted["fixture"] is False and
                 accepted["runId"]==ID and accepted["policy"]==pin and accepted["program"]==paired_policy["programDigest"] and
                 accepted["previous"]==paired_policy["predecessorRegistry"] and
                 accepted["parent"]==paired_policy["inputs"]["parentCheckpoint"]["sha256"] and
                 c.encoded(accepted["segments"])==c.encoded(paired_policy["segments"]),"unbound paired acceptance")
    stages=["cpu","reload","first","last"] if independent else ["cpu","reload","A","B"]
    review=independent and phase in ("review-first","review-last")
    if review:
        stages.append(phase)
    cpu=phase in stages[:2] or review
    need(phase in stages and c.binding(POLICY)["sha256"]==pin,"policy")
    if ID in w.SEGMENTED:
        plan=c.read(POLICY)
        need(plan["runId"]==ID and (phase not in ("last","review-last") or
             len(plan["segments"])==2),"1503 segment ticket")
    paired_output = None
    w.RUN=RUN
    w.ID=ID
    w.folder=folder=RUN/phase
    ticket=c.read(folder/"ticket.json")
    w.receipt=receipt=c.binding(folder/"ticket.json")
    active=c.read(c.ACTIVE)
    args=["-I","-B",str(Path(__file__).resolve()),sys.argv[1],pin]
    need(active["commandSha256"]==digest(json.dumps(args,separators=(",",":")).encode()) and
         active["executableSha256"]==c.binding_external_python() and ticket["ownerRunnerPid"]==active["runnerPid"],"unowned")
    w.deadline=c.timestamp(ticket["deadlineUtc"])
    need(0<w.deadline-time.time()<=(300 if cpu else 840),"deadline")
    need(ticket["phase"]==phase and ticket["policy"]==c.binding(POLICY) and ticket["runId"]==ID,"ticket")
    pkg=read(ticket["package"])
    if independent and ID in w.DUAL_IDS and (short or paired_policy["storageContract"].get("revision") in (c.EXTENSION_1634,*c.CONTINUOUS_REVISIONS)):
        if recovery:
            permit=c.binding(c.PAIRED_RECORDS/("prepare-"+recovery+".json"))
            need(ticket["executionId"]==pkg["executionId"]==recovery and
                 permit==pkg["preparationPermit"]==ticket["preparationPermit"] and "admission" not in pkg,"wrong preparation permit")
            if preparing:
                need(permit==acceptance and "admission" not in ticket and ticket["claim"] is None,"premature admission")
            else:
                need(acceptance==ticket["admission"] and accepted["preparationPermit"]==permit and
                     accepted["ready"]==[c.binding(RUN/k/"sealed.json") for k in ("cpu","reload")],"missing CPU readiness")
        else:
            need(acceptance==ticket["admission"]==pkg["admission"],"paired admission changed")
        if paired_policy["storageContract"]["revision"]==c.EXTENSION_1644:
            import paired_output_164 as paired_output
            output=accepted["output"]
            c.bound(output["reservation"],RUN/"reservation.json")
            c.bound(output["proof"],RUN/"reader-proof.json")
            need(output["nonce"]==ticket["outputNonce"],"wrong output reservation")
            token,area=paired_output.identity(ID,phase,output["nonce"])
            paired_output.verify_temporary(area,phase)
            need(token==c.read(RUN/"reader-proof.json")["reader"]["token"],"reader identity changed")
        if paired_policy["storageContract"]["revision"]==c.EXTENSION_1644 and phase in ("first","last"):
            w.deadline=w.supervised_deadline(ticket,paired_policy["operationWindow"][phase],w.deadline)
            need(time.time()<w.deadline,"supervised stop requested")
    need(pkg["policy"]==ticket["policy"] and pkg["runId"]==ID,"package")
    if phase!="cpu":
        prev=read(ticket["previous"])
        need(prev["runId"]==ID and prev["name"]==(phase[7:] if review else stages[stages.index(phase)-1]) and prev["owned"]["cleanup"],"predecessor")
        checked(prev["receipt"])
        prior=read(prev["result"])
        prefix=paired_policy.get("recovery",{}).get("prefix") if ID in w.DUAL_IDS and prev["name"]=="first" else None
        source_root=RUN
        if prefix:
            need(ID=="independence-164-timing-v1" and phase in ("last","review-first") and
                 accepted["updates"]==prefix["remaining"]==2 and ticket["previous"]==prefix["first"] and
                 accepted["recovery"]["prefix"]==prefix,"unauthorized timing prefix")
            source_root=RUN.parent/prefix["executionId"]
            need(source_root.parent==RUN.parent and source_root!=RUN,"prefix root")
            c.bound(ticket["previous"],source_root/"first/sealed.json")
            c.bound(prefix["package"],source_root/"package.json")
            need(read(prefix["package"])["policy"]==prefix["policy"]==read(prior["ticket"])["policy"],"source policy")
            for arm in ("F","J"):
                commit=prefix["commits"][arm]
                c.bound(commit,source_root/"first"/arm/"committed.json")
                row=read(commit)
                need(row["complete"] is True and row["arm"]==arm and row["end"]==12 and
                     row["policy"]==prefix["policy"] and row["checkpoint"]==prior["arms"][arm]["checkpoint"],"source state")
        need(read(prior["ticket"])["package"]==(prefix["package"] if prefix else ticket["package"]),"input drift")
        if independent:
            name=prev["name"]
            need(prior["runId"]==ID and prior["phase"]==name and
                 prior["pid"]==prev["owned"]["workerPid"] and
                 prior["ticket"]==c.binding(source_root/name/"ticket.json"),"prior identity")
            if name in ("cpu","reload"):
                need(prior["executionState"]=="completed" and prior["status"]=="research_inputs_verified"
                     and prior["checkedReload"] is True and prior["cuda"] is False,"prior CPU terminal")
            else:
                expected=plan["arms"] if ID in w.SEGMENTED else ["F","J"]
                need(name in ("first","last") and set(prior["arms"])==set(expected) and
                     all(a["checkedReload"] is True for a in prior["arms"].values()),"prior GPU terminal")
    dispatch={}
    if independent:
        intent=folder/"dispatch-intent.json"
        dispatch["dispatch"]=c.binding(intent)
        proof=c.read(intent)
        registry=ROOT/".runtime/ai-painter/current-execution-registry/current.json"
        need(proof["phase"]==phase and proof["runId"]==ID and proof["owner"]==active["runnerPid"]
             and proof["ticket"]==receipt and proof["authorization"]==ticket["authorization"]==digest(registry.read_bytes())
             and proof["claim"]==ticket["claim"],"dispatch not bound")
        if not cpu or review:
            lease=read(ticket["claim"])
            record=c.read(registry)["activeExecution"]
            lock=RUN/"execution-lock.json"
            beat=c.read(RUN/"heartbeat.json")
            need(ticket["claim"]==c.binding(RUN/"controller-started.json") and
                 record["lock"]["sha256"]==digest(lock.read_bytes()) and
                 all(record[k]==lease[k]==beat[k]==c.read(lock)[k] for k in ("processId","processStartIdentity","runId"))
                 and record["processId"]==active["runnerPid"] and record["runId"]==ID and
                 0<=time.time()-c.timestamp(beat["heartbeatAtUtc"])<120,"stale lease")
        need(not (RUN/"cancel").exists() and not (folder/"cancel").exists(),"cancel before acceptance")
    affinity=restrict_research_cores() if independent else None
    monitor=w.worker.constrain_stage0_job()
    if ID in w.DUAL_IDS:
        c.bind_natural_paired(RUN,POLICY,ticket,c.paired_storage_contract(c.read(POLICY)))
        if paired_output:
            c.bind_incoming(RUN,phase,area)
            w.folder=folder=area
            if phase in ("first","last"):
                (area/"images").mkdir()
    elif ID==w.ID_CONTINUE:
        c.bind_natural_continue(RUN,POLICY,ticket,w.STORAGE_CONTINUE)
    elif independent:
        c.bind_natural_r2(RUN,POLICY,ticket,w.STORAGE_R2)
    put(folder/"accepted.json",dict(ticket=receipt,pid=os.getpid(),entered=c.now(),**dispatch))
    def publish_result():
        result_sha=put(folder/"result.json",result)["sha256"]
        print(paired_output.announced(folder,phase) if paired_output else result_sha,flush=True)

    w.calls={"D":0,"G":0}
    if independent:
        w.call_scopes={}
    w.guard=None
    w.step=0
    try:
        started=w.host(True)
        modules()
        torch.set_num_threads(2)
        torch.set_num_interop_threads(2)
        policy,base,pins=authenticate()
        if review:
            import painter_independence_164 as study
            loaded=w.host(True)
            result=study.verify_endpoint(sys.modules[__name__],policy,base,pkg,ticket,prior,monitor)
            authenticate()
            result.update(started=started,loaded=loaded,finished=w.host(False),job=monitor(),
                          affinity=affinity,imports=w.imports(pins))
            need(time.time()<w.deadline,"review deadline")
            publish_result()
            return
        samples,variants,weights,ch,reader=w.prepare(base,policy,pkg)
        inputs,targets=prepare_windows(pkg,ch,samples[TARGET],policy)
        facts={k:dict(pixels=row["raw"],A=hd.sha(row["A"]),B=hd.sha(row["B"]),
            masks={j:hd.sha(m) for j,m in row["masks"].items()},permit=hd.sha(inputs[k]["permit"])) for k,row in targets.items()}
        if spatial:
            inputs=spatial.prepare(pkg,ch,profile.parent.validate_sample_ecology(samples[TARGET]),inputs,policy,samples,"dual" if independent else phase)
        result=dict(runId=ID,phase=phase,pid=os.getpid(),ticket=receipt,started=started,loaded=w.host(True),
            inputs={k:gate.sample_facts(s) for k,s in samples.items()},variants=list(variants),channels=ch,
            threads=torch.get_num_threads(),windows=facts)
        need(not torch.cuda.is_initialized() and result["threads"]==2,"early CUDA")
        if phase!="cpu":
            need(prior["windows"]==facts and prior["inputs"]==result["inputs"],"target drift")
        if independent:
            import painter_independence_164 as study
            result["affinity"]=affinity
            if not cpu:
                lease=c.read(RUN/"controller-started.json")
                need(lease["processId"]==active["runnerPid"] and lease["package"]==ticket["package"],"controller lease")
            study.execute(sys.modules[__name__],policy,base,samples,variants,inputs,targets,ticket,monitor,result)
        elif cpu:
            rehearsal(base,pin,samples,variants,inputs,targets,ticket,result)
        else:
            run=c.read(RUN/"controller-started.json")
            need(run["processId"]==active["runnerPid"] and run["package"]==ticket["package"],"controller lease")
            with w.sampler(folder):
                run_arm(base,pin,samples,variants,inputs,targets,ticket,monitor,result,reader)
        reader.unchanged()
        authenticate()
        result.update(job=monitor(),finished=w.host(False),imports=w.imports(pins))
        need(time.time()<w.deadline,"deadline")
        publish_result()
    except BaseException as error:
        w.capture_failure(error,"failure.json",
                          lambda:put(folder/"failure.json",failure_record(folder,phase,independent,error)))
        raise


if __name__=="__main__":
    main()
