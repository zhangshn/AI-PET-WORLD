"""Single-map measurements for the learning-capacity controller. No formal candidate writes."""
from pathlib import Path
from typing import NamedTuple
from contextlib import contextmanager
import hashlib
import io
import json
import math
import os
import random
import shutil
import subprocess
import sys
import time
import zlib

ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / "ml/ai-painter" / x) for x in ("scripts", "src", ".venv/Lib/site-packages")]
import native_stage0_formal_worker as worker
from ai_painter.complete_world import native_stage0_formal_contract as c

ID = "b09-native-164-v1"
RUN = ROOT / ".runtime/ai-painter/learning-capacity-experiments" / ID
POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-b09-native-164-v1.json"
TARGET = "mvp64-slot164-objects-v5-20261020"
HELD = "ai-cold-start-v7-v7-capacity-slot-157-grassland-forest-transition-v2"
need = c.need
digest = lambda data: hashlib.sha256(data).hexdigest()


def checked(x):
    path = c.staged_path(ROOT / x["path"])
    need(not path.is_symlink() and path.stat().st_nlink == 1 and digest(path.read_bytes()) == x["sha256"], str(path))
    return path


def read(x):
    return c.read(checked(x), 8*c.MIB)


STORAGE_R1 = dict(revision="WORLD-BASELINE-001/M02/NATURAL-1466-R1", shared=364*c.MIB,
                  confirmation=128*c.MIB, package=128*c.MIB, history=36000332,
                  priorRecords=35533827, records=16*c.MIB)
RETAINED_R1 = tuple("independence-164-v"+str(i) for i in range(1,5))
ID_R2 = "independence-164-v6"
STORAGE_R2 = dict(revision="WORLD-BASELINE-001/M02/NATURAL-1483-R2", shared=976*c.MIB,
                  confirmation=128*c.MIB, package=232*c.MIB, history=50296223,
                  priorRecords=49829718, records=24*c.MIB)
RETAINED_R2 = RETAINED_R1 + ("independence-164-v5",)
ID_CONTINUE = "independence-164-v8"
STORAGE_CONTINUE = dict(revision="WORLD-BASELINE-001/M02/NATURAL-1503-CONTINUE", shared=1170*c.MIB,
                        confirmation=128*c.MIB, package=192*c.MIB, history=70053200,
                        priorRecords=69586695, records=24*c.MIB)
RETAINED_CONTINUE = RETAINED_R2 + (ID_R2,"independence-164-v7")
ID_PAIRED = "independence-164-v9"
RETAINED_PAIRED = RETAINED_CONTINUE + (ID_CONTINUE,)
ID_TIMING = c.TIMING_ID
DUAL_IDS = (ID_PAIRED, ID_TIMING)
SEGMENTED = (ID_CONTINUE, *DUAL_IDS)
INDEPENDENT = ("independence-164-v5", ID_R2, *SEGMENTED)

RECORDS_R1 = ROOT/".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/natural-20261220-191620"


def evidence_bytes(root):
    # scandir uses the size returned by the Windows directory enumeration.
    # Never follow a reparse point, including a directory junction.
    total=0
    with os.scandir(root) as entries:
        for item in entries:
            stat=item.stat(follow_symlinks=False)
            need(not item.is_symlink() and not (getattr(stat,"st_file_attributes",0)&1024),
                 "redirected research evidence")
            if item.is_dir(follow_symlinks=False):
                total+=evidence_bytes(item.path)
            else:
                need(item.is_file(follow_symlinks=False),"irregular research evidence")
                total+=stat.st_size
    return total


def research_room(additional=0, reserve=0):
    """Check the package separately, including the allocated work evidence."""
    need(ID in INDEPENDENT and (RUN.name==ID or (ID in DUAL_IDS and RUN==c._natural_bound)) and
         all(type(n) is int and n>=0 for n in (additional,reserve)),"research allocation")
    if ID in DUAL_IDS:
        limits=c._paired_limits
        need(c._natural_bound==RUN==(c._NATURAL_TIMING if ID==ID_TIMING else c._NATURAL_PAIRED) and c.CONTINUATION is None,"paired allocation")
        current=c.room(RUN,additional,reserve)
        roots=[RUN.parent/key for key in RETAINED_PAIRED]
        for folder in [*roots,RECORDS_R1,c.PAIRED_RECORDS,RUN]:
            need(folder.is_dir() and not folder.is_symlink() and
                 not getattr(folder.stat(follow_symlinks=False),"st_file_attributes",0)&1024,"paired root")
        need(evidence_bytes(RECORDS_R1)==94752227 and evidence_bytes(c.PAIRED_RECORDS)<=limits["records"],
             "paired records")
        # 1,005,408,766 includes the old full record reserve and eight runs.
        # Recount those runs. Never use a smaller retained total to fund writes.
        history=758307705+sum(evidence_bytes(f) for f in roots)
        fixed=sum(limits[k] for k in ("confirmation","isolation","engineeringTemporary"))
        fixed+=limits["learning"] if ID==ID_TIMING else limits.get("calibration",0)
        need(history>=1005408766 and history+fixed+limits["package"]<=limits["shared"],
             "paired cumulative budget")
        need(shutil.disk_usage(RUN).free>=2**31+additional,"paired disk")
        return current
    limits,retained,minimum={
        ID_CONTINUE:(STORAGE_CONTINUE,RETAINED_CONTINUE,247106352),
        ID_R2:(STORAGE_R2,RETAINED_R2,157436598),
        INDEPENDENT[0]:(STORAGE_R1,RETAINED_R1,113203891)
    }[ID]
    current=c.room(RUN,additional,limits["records"]+reserve)
    roots=[RUN.parent/k for k in retained]
    for root in [*roots,RECORDS_R1,RUN]:
        need(root.is_dir() and not root.is_symlink() and
             not (getattr(root.stat(follow_symlinks=False),"st_file_attributes",0)&1024),"research root")
    history=limits["history"]+sum(evidence_bytes(folder) for folder in roots)
    need(history>=minimum and evidence_bytes(RECORDS_R1)<=limits["priorRecords"]+limits["records"],"research history")
    need(current+limits["records"]+history+additional+reserve+limits["confirmation"]<=limits["shared"],
         "natural research cumulative budget")
    need(shutil.disk_usage(RUN).free>=2**31+additional,"research disk")
    return current


def put(path, obj, *, replace=False, reserve=0):
    raw = obj if isinstance(obj, bytes) else c.encoded(obj)
    if ID in DUAL_IDS and RUN.name != ID:
        if path.name.startswith("frame-") and path.suffix == ".bin":
            need(len(raw) <= 6*c.MIB, "encoded frame budget")
        if path.name == "research.pt.z":
            need(len(raw) <= 32*c.MIB, "checkpoint budget")
    if ID in INDEPENDENT:
        if ID in (ID_R2,*SEGMENTED) and path.name not in ("failure.json","gradient-failure.pt","failed-optimizers.pt.z","probe-failure.json"):
            computing=ID in SEGMENTED or getattr(globals().get("guard"),"charge",False)
            reserve=max(reserve,(72 if computing else 1)*c.MIB)
        research_room(len(raw),reserve)
    return c.publish(path, raw, RUN, replace=replace, reserve=reserve, deadline=deadline)


def host(entry):
    import psutil
    free = psutil.virtual_memory().available
    need(free >= (13 if entry else 10) * 2**30 and shutil.disk_usage(RUN).free >= 2**31, "RAM or disk")
    p = psutil.Process()
    return dict(at=c.now(), freeBytes=free, ramBytes=psutil.virtual_memory().total,
                workingSet=p.memory_info().rss, threads=p.num_threads())


def validate_plan(policy):
    need(policy["runId"] == ID and policy["taskId"] == "WORLD-BASELINE-001", "research identity")
    need(policy["target"] == TARGET and policy["held"] == HELD and policy["order"] == [TARGET]*50, "exposure")
    need(policy["observations"] == [0,1,5,10,25,50] and policy["budget"] == 50 and policy["retries"] == 0, "budget")
    need(policy["seed"] == 20260929 and policy["measure"] == [1,25,50], "observation plan")


def authenticate():
    p = c.read(POLICY)
    validate_plan(p)
    v = read(p["programBase"])
    need(v["base"]["sha256"] == "a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d", "wrong math source")
    base = read(v["base"])
    replacements = {x["before"]["path"]:x["after"] for x in v["changes"]}
    refs = [replacements.get(x["path"],x) for x in base["programs"]] + v["dependencies"] + p["programs"]
    for x in refs + list(p["inputs"].values()):
        checked(x)
    need(base["runId"] == v["candidate"] and base["service"]["interpreter"]["sha256"] == digest(Path(sys.executable).read_bytes()), "runtime")
    # RUN_ID selects frozen numerical operators only. All leases, counters and files use the study ID.
    c.RUN_ID = v["candidate"]
    c.POLICY = checked(v["base"])
    return p, base, {x["path"]:x["sha256"] for x in refs}


def imports(pins):
    files = set()
    for mod in tuple(sys.modules.values()):
        file = getattr(mod, "__file__", None)
        if not file:
            continue
        f = Path(file).resolve()
        if any(f.is_relative_to(ROOT/"ml/ai-painter"/src) for src in ("src","scripts")):
            rel = f.relative_to(ROOT).as_posix()
            need(pins.get(rel) == digest(f.read_bytes()), "unbound import "+rel)
            files.add(rel)
    return sorted(files)


class ObservationInput(NamedTuple):
    """A copied geometry is never a release sample or an optimization input."""
    name: str
    planes: bytes
    instances: bytes
    binding: str


def control_digest(name, source, planes, instances):
    return digest(c.encoded([name, gate.sample_facts(source), digest(planes), digest(instances)]))


def observation_inputs(source, control, channels):
    """Prepare only model arguments. Never retag a changed tensor as original data."""
    from ai_painter.complete_world.object_feature_aggregation_v26_v2_cpu import validate_bound_object_views
    from painter_stage4_ecology_terrain_detail_weight_training_profile_v1 import validate_sample_ecology
    need(not torch.is_grad_enabled() and type(control) is ObservationInput, "read-only geometry required")
    need(source["sampleId"] == TARGET and source["split"] == "train", "wrong source for geometry")
    season, ecology = validate_sample_ecology(source)
    need(control.name in ("remove002", "move002", "size002", "remove036", "remove038", "renumber") or
         (ID in ("spatial-164-v1",*INDEPENDENT) and control.name == "type002"), "unknown control")
    need(control.binding == control_digest(control.name, source, control.planes, control.instances), "geometry binding")
    x = torch.from_numpy(np.frombuffer(control.planes, dtype=np.float32).copy().reshape(23,192,256))
    table = json.loads(control.instances)
    need(torch.isfinite(x).all().item() and ((0 <= x) & (x <= 1)).all().item(), "invalid planes")
    need(not torch.equal(x, source["conditions"]) and table != source["objectInstanceTable"], "unchanged geometry")
    validate_bound_object_views(x, table, channels, geometry=source["native_stage_geometry"])
    return x, table, season.clone(), ecology.clone()


def decode_variants(pkg, sample, channels, continuous, *, renumber=False):
    from ai_painter.complete_world.object_feature_aggregation_v26_v2_cpu import validate_bound_object_views
    from PIL import Image
    result = {}
    for row in pkg["variants"]:
        raw = zlib.decompress(checked(row["file"]).read_bytes())
        need(digest(raw)==row["digest"] and len(raw)==23*768*1024, "compiled planes")
        planes = np.frombuffer(raw,dtype=np.uint8).reshape(23,768,1024)
        small = np.stack([np.asarray(Image.fromarray(x).resize((256,192),
            Image.Resampling.BILINEAR if k in continuous else Image.Resampling.NEAREST)) for k,x in zip(channels,planes,strict=True)])
        x = torch.from_numpy(small.astype("float32")/np.float32(255))
        key = row["key"]
        need(key not in result, "duplicate control")
        validate_bound_object_views(x, row["table"], channels, geometry=sample["native_stage_geometry"])
        if key == "original":
            need(torch.equal(x, sample["conditions"]) and row["table"] == sample["objectInstanceTable"], "condition identity")
            result[key] = None
            continue
        planes, instances = x.numpy().tobytes(), c.encoded(row["table"])
        control = ObservationInput(key, planes, instances, control_digest(key, sample, planes, instances))
        with torch.no_grad():
            observation_inputs(sample, control, channels)
        result[key] = control
    need(result.pop("original") is None, "original geometry")
    need(list(result)==["remove002","move002","size002","remove036","remove038"]+(["renumber"] if renumber else [])+
         (["type002"] if ID in ("spatial-164-v1",*INDEPENDENT) else []),"condition variants")
    return result


def prepare(base,policy,pkg):
    import check_stage4_mvp_structured_object_v18_cpu_acceptance as cpu
    reader = cpu.BoundReader(ROOT)
    manifest,rows,expected,order,plan = gate.source(reader,base)
    ch = manifest["identityPayload"]["channelOrder"]
    cont = manifest["identityPayload"]["continuousChannelIds"]
    operands = {x["id"]:x for x in reader.json(base["sourceOperands"])["inputs"]}
    train = reader.json(base["trainMembership"])["sampleIds"]
    need(len(ch)==23 and len(set(train))==48 and set(train)==set(operands)==set(order), "training release")
    need(set(train).isdisjoint(reader.json(plan["validationSplit"])["sampleIds"]), "split")
    samples = {}
    extra=[]
    if ID in ("spatial-164-v1",*INDEPENDENT):
        evidence=read(policy["inputs"]["transfer"])
        extra=[row["sampleId"] for row in evidence["observations"]]
        need(evidence["usage"]=="observation_only" and extra==policy["transfer"] and
             len(set([TARGET,HELD,*extra]))==4 and policy["orderPerArm"]==[TARGET]*(policy["pairsPerArm"] if ID in SEGMENTED else 20 if ID in INDEPENDENT else 10),"observer isolation")
    for sid in [TARGET,HELD,*extra]:
        need(sid in train and rows[sid]["split"]=="train", "train only")
        s,_ = gate.decode(reader,rows[sid],expected[sid],ch,cont)
        need(gate.sample_facts(s)==operands[sid]["input"] and s["split"]=="train" and s["sampleId"]==sid, "source")
        samples[sid]=s
    variants=decode_variants(pkg,samples[TARGET],ch,cont,renumber=policy.get("renumberControl") is True)
    with np.load(checked(policy["inputs"]["masks"]),allow_pickle=False) as data:
        need(np.array_equal(data["target"],samples[TARGET]["image"].numpy()),"target")
        need(np.array_equal(data["conditions"],samples[TARGET]["conditions"].numpy()),"conditions")
        weights={k:data[k+"stone"].copy() for k in ("036","038")}
    reader.unchanged()
    return samples, variants, weights, ch, reader


def seed():
    torch.manual_seed(20260929)
    np.random.seed(20260929)
    random.seed(20260929)


def trial_for(base,pin):
    seed()
    trial,_ = entry.dataset(base)
    trial.lineage.update(scope="isolated_native_single_train_study",runId=ID,executionDevice="cuda:0",
                         policySha256=pin,splitOrder="fixed_164_only",pair="native_D_then_G")
    driver.bind_training_precision(trial)
    need(trial.lineage["trainingNumericProfile"]==driver.PAIRED_CONV_PROFILE,"profile")
    return trial


def history(step):
    h=digest(ID.encode())
    if ID in INDEPENDENT:
        h=digest(b"spatial-164-v1")
    for i in range(step):
        if ID in INDEPENDENT and i==10:
            h=digest(bytes.fromhex(h)+ID.encode())
        h=digest(bytes.fromhex(h)+c.encoded([i+1,TARGET]))
    return h


def reload_trial(base,pin,cp,k,dev):
    # The formal shuffled history is never used for a repeated single train ID.
    from ai_painter.complete_world import native_stage0_training as st
    from ai_painter.complete_world.native_training_step_v6 import state_fingerprints as fp
    trial=trial_for(base,pin)
    data=st.deserialize_checkpoint(checked(cp).read_bytes())
    need(data["schema"]==st.GPU_SCHEMA and data["lineage"]==trial.lineage and data["modes"]==trial.expected_modes, "lineage")
    need(data["historySha256"]==history(k) and data["counts"]=={"generator":k,"discriminator":k},"cursor")
    for model,state in zip((trial.g,trial.d),data["models"],strict=True):
        model.load_state_dict(state,strict=True)
        need(fp(model.state_dict())==fp(state),"network")
    for opt,net,state in zip((trial.go,trial.do),(trial.g,trial.d),data["optimizers"],strict=True):
        opt.load_state_dict(state)
        st.optimizer_check(opt,net,k)
        need(fp(opt.state_dict())==fp(state),"optimizer moments")
    st.restore_rng(data["rng"])
    trial.counts=dict(data["counts"])
    trial.history_hash=history(k)
    trial.install_cuda(dev)
    saved=data["accelerator"]
    need(all(v==saved[key] for key,v in trial.accelerator().items() if key!="rng"),"device resume")
    torch.cuda.set_rng_state(saved["rng"],0)
    return trial


@contextmanager
def sampler(folder):
    card="GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd"
    cmd=[str(Path(os.environ["SystemRoot"])/"System32/nvidia-smi.exe"),"--id="+card,
         "--query-gpu=timestamp,uuid,memory.total,memory.used,memory.free,temperature.gpu","--format=csv,noheader,nounits","--loop-ms=250"]
    file=folder/"card.csv"
    with file.open("xb",buffering=0) as log,subprocess.Popen(cmd,stdin=subprocess.DEVNULL,stdout=log,stderr=sys.stderr,
            creationflags=subprocess.CREATE_NO_WINDOW) as sub:
        try:
            c.owned_card_stream=worker.OwnedCardStream(file,log,sub)
            while file.stat().st_size<65 and sub.poll() is None and time.time()<deadline-1:
                time.sleep(.03)
            yield
            need(sub.poll() is None,"card sampler died")
        finally:
            if sub.poll() is None:
                sub.terminate()
            sub.wait(timeout=4)


def snap(tensors):
    return [None if v is None else v.detach().cpu().contiguous().numpy().copy() for v in tensors]


def vector(rows, params):
    v=np.concatenate([x.reshape(-1) if x is not None else np.zeros(p.numel(),dtype="float32")
                      for x,p in zip(rows,params,strict=True)])
    need(np.isfinite(v).all(),"nonfinite vector")
    return v


def summary(x):
    return dict(sha256=digest(x.tobytes()),n=x.size,norm=math.sqrt(float(np.sum(x*x,dtype=np.float64))),
                peak=float(np.max(np.abs(x),initial=0.)))


def compare(a,b):
    a=a.astype("float64");b=b.astype("float64")
    dot=float((a*b).sum())
    product=math.sqrt(float((a*a).sum())*float((b*b).sum()))
    cos=max(-1.,min(1.,dot/product)) if product else None
    return dict(dot=dot,cosine=cos,angleDegrees=math.degrees(math.acos(cos)) if cos is not None else None)


def reach(tensor,params):
    stack=[tensor.grad_fn]; seen=set(); leaves=set()
    while stack:
        f=stack.pop()
        if f is None or f in seen:
            continue
        seen.add(f)
        if hasattr(f,"variable"):
            leaves.add(id(f.variable))
        stack.extend(k for k,_ in f.next_functions)
    return {i for i,p in enumerate(params) if id(p) in leaves}


def diagnostic(trial,sample,weights,guard):
    # Five extra, independently charged measurement derivatives. They never feed the optimizer.
    from painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1 import observation_scope
    model=trial.g
    params=list(model.parameters())
    original=c.state_digests(trial)
    with observation_scope(model,trial.d),torch.enable_grad(),profile.parent.generator_fp32_scope(next(model.parameters()).device):
        model.train()
        with driver.training_precision(model,guard.check) as mode:
            rgb,ev=profile.parent.sample_forward(model,sample,return_evidence=True)
            terrain=reach(ev["terrainRgb"],params); objects=reach(ev["objectResidualSum"],params)
            heads={k:[i for i,p in enumerate(params) if id(p) in {id(q) for q in h.parameters()}]
                   for k,h in model.object_rgb_heads.items()}
            taken=set().union(*map(set,heads.values()))
            groups={**heads,"terrain":sorted(terrain-objects-taken),"object":sorted(objects-terrain-taken),
                    "shared":sorted((objects&terrain)-taken)}
            need(sorted(sum(groups.values(),[]))==list(range(109)),"incomplete role partition")
            error=(rgb.double()-sample["image"].to(rgb.device).double()).abs()
            grads={};values={}
            for index,(k,mask) in enumerate(weights.items()):
                guard.check()
                w=torch.as_tensor(mask,device=rgb.device,dtype=torch.float64)
                v=(error*w).sum()/(3*w.sum())
                values[k]=float(v.detach())
                rows=torch.autograd.grad(v,params,retain_graph=index<4,create_graph=False,allow_unused=True)
                grads[k]=vector(snap(rows),params)
            numeric=driver.precision_receipt(mode)
            need(len(grads)==5 and all(p.grad is None for p in params),"measurement isolation")
    need(original==c.state_digests(trial),"diagnostic altered optimizer or model")
    return groups,grads,values,numeric


SUPERVISED_WINDOW=dict(mode="supervised_cancel_no_partial_commit",requestBeforeMs=1500,
                       jobStopBeforeMs=1000,escalateBeforeMs=250,confirm="closed_empty_job_guard_released")


def supervised_deadline(ticket,window,deadline_s):
    need(window==SUPERVISED_WINDOW,"supervisor policy")
    hard=round(deadline_s*1000)
    expected=dict(request=hard-window["requestBeforeMs"],jobStop=hard-window["jobStopBeforeMs"],
                  escalate=hard-window["escalateBeforeMs"],confirm=hard)
    need(ticket.get("control")==expected and all(type(n) is int for n in ticket["control"].values()),
         "supervisor deadlines")
    return expected["request"]/1000


class UpdateClock:
    """One non-overlapping monotonic timeline per process, including durable writes."""
    def __init__(self, policy, phase, token):
        self.rows=[]
        self.phase=phase
        self.arm=None
        self.pair=None
        self.active=None
        window=policy["operationWindow"][phase]
        self.supervised=policy.get("storageContract",{}).get("revision")==c.EXTENSION_1644
        if self.supervised:
            need(window==SUPERVISED_WINDOW,"supervisor policy")
        else:
            self.reserve=window["stopReserveMs"]
            self.atomic=window["nextAtomicMs"]
            need(all(type(x) is int and x>0 for x in (self.reserve,self.atomic)) and
                 self.reserve+self.atomic<=840000,"unsafe operation window")
        # A nanosecond API can still use GetTickCount64 on Windows.
        # Use a single high-resolution monotonic counter for every fence.
        info=time.get_clock_info("perf_counter")
        need(info.monotonic and not info.adjustable,"non-monotonic update counter")
        self.proof=dict(counter=dict(source=info.implementation,resolutionSeconds=info.resolution),
                        protocol="paired-monotonic-v1",runId=ID,phase=phase,pid=os.getpid(),
                        ticket=token,identity=policy["clockIdentity"],startNs=str(time.perf_counter_ns()),
                        rows=self.rows)
        need(self.proof["identity"]["program"]==policy["programDigest"],"timing program")

    @staticmethod
    def fence():
        import torch
        index=torch.cuda.current_device()
        stream=torch.cuda.current_stream(index)
        stream.synchronize()
        torch.cuda.synchronize(index)
        return dict(device=index,stream=str(stream.cuda_stream),completeNs=str(time.perf_counter_ns()))

    def mark(self, name=None, *, arm=None, pair=None):
        end=self.fence() if self.active and self.active["gpu"] else None
        if self.active:
            self.active.update(endNs=str(time.perf_counter_ns()),after=end)
            self.rows.append(self.active)
            self.active=None
        if name is None:
            return
        if arm is not None:
            self.arm=arm
        if pair is not None:
            self.pair=pair
        # Never interrupt an optimizer step between mutation and durable confirmation.
        if name in ("enter","fit","serialize","reloadReplay","snapshotD","snapshotG"):
            if self.supervised:
                need(time.time()<deadline and not (RUN/"cancel").exists(),"supervised stop requested")
            else:
                need((deadline-time.time())*1000>self.reserve+self.atomic,"insufficient safe stopping window")
        gpu=name not in ("intentD","confirmedD","intentG","confirmedG","publish")
        before=self.fence() if gpu else None
        self.active=dict(name=name,arm=self.arm,pair=self.pair,gpu=gpu,before=before,
                         startNs=str(time.perf_counter_ns()))

    def finish(self):
        self.mark()
        self.proof["endNs"]=str(time.perf_counter_ns())
        return self.proof


update_clock=None


def measure_part(name=None, **scope):
    if update_clock is not None:
        update_clock.mark(name, **scope)


def update_limit():
    if ID in DUAL_IDS and c._incoming is not None:
        end=guard.ticket["endPair"]
        need(type(end) is int and 10<end<=(13 if ID==ID_TIMING else 107),"paired endpoint")
        return end
    return 50


def measure_update(snapshot,parameters,opt,key):
    params=list(parameters)
    def before(*unused):
        guard.check()
        need(1<=step<=update_limit() and guard.completed[key]==step-1 and guard.completed["D"]==step-(key=="D") and guard.completed["G"]==step-1,"research update order/budget")
        if ID in SEGMENTED:
            need(guard.ticket["startPair"]<step<=guard.ticket["endPair"] and
                 guard.authorized_step==step,"no verified observation before update")
        measure_part("snapshot"+key)
        snapshot["old"]=vector(snap(params),params)
        snapshot["gradient"]=vector(snap(p.grad for p in params),params)
        snapshot["priorMoments"]={k:summary(vector(snap(opt.state.get(p,{}).get(k) for p in params),params))
                                 for k in ("exp_avg","exp_avg_sq")}
        measure_part("intent"+key)
        snapshot["intent"]=put(folder/f"{step}-{key}-intent.json",
            dict(at=c.now(),step=step,key=key,runId=ID,ticket=receipt,pid=os.getpid()))
        measure_part("adamw"+key)
    def after(*unused):
        measure_part("confirmed"+key)
        guard.completed[key]+=1
        proof=put(folder/f"{step}-{key}-confirmed.json",dict(at=c.now(),step=step,key=key,runId=ID,intent=snapshot["intent"],
             completed=guard.completed,pid=os.getpid()))
        if ID in DUAL_IDS and c._incoming is not None:
            print("U:"+json.dumps(dict(arm=folder.name,step=step,key=key,pid=os.getpid(),proof=proof["sha256"]),separators=(",",":")),flush=True)
        measure_part("fitAfter"+key)
        guard.last_heartbeat=0.
        guard.check(key+"_confirmed")
    return [opt.register_step_pre_hook(before),opt.register_step_post_hook(after)]


def finish_update(snapshot,net,opt):
    params=list(net.parameters())
    moment={k:vector(snap(opt.state[p][k] for p in params),params) for k in ("exp_avg","exp_avg_sq")}
    old=snapshot["old"]
    delta=vector(snap(params),params).astype("float64")-old.astype("float64")
    grad=snapshot["gradient"]
    need(np.isfinite(delta).all() and np.any(delta!=0),"unchanged parameters")
    group=opt.param_groups[0]
    decay=-group["lr"]*group["weight_decay"]*old.astype("float64")
    return dict(gradient=summary(grad),delta=summary(delta),previous=snapshot["priorMoments"],
        moments={k:summary(x) for k,x in moment.items()},decay=summary(decay),
        descentVsDelta=compare(-grad,delta)),delta,decay,moment


def fit_step(trial,sample,extra,*,joint=None,object_only=False,cpu_fixture=False):
    global step
    from ai_painter.complete_world.native_stage0_training import optimizer_check,modes
    import painter_stage4_decode1_entry_weight_training_profile_v1 as parent
    if object_only or cpu_fixture:
        need(ID=="independence-164-v5" and joint is not None,"isolated comparison only")
    if cpu_fixture:
        need(not torch.cuda.is_initialized() and not next(trial.g.parameters()).is_cuda and
             os.environ.get("CUDA_VISIBLE_DEVICES")=="" and not guard.charge,"isolated CPU fixture only")
    need(step<=update_limit() and trial.counts==dict(generator=step-1,discriminator=step-1),"step limit")
    need(sample["split"]=="train" and sample["sampleId"]==TARGET,"train only")
    trial.reader_check()
    params=list(trial.g.parameters())
    snapshots={"D":{},"G":{}}
    hooks=[];raw={};leaves={};ledger={"sampleId":TARGET,"generator":0,"discriminator":0}
    original=parent.train_object_support_structure_candidate_objective
    def collect(*args,**kwargs):
        loss,parts=original(*args,**kwargs)
        for k,v in parts.items():
            if torch.is_tensor(v) and v.numel()==1:
                leaves[k]=float(v.detach())
        return loss,parts
    def observed(event,label,values):
        if event=="complete":
            need(label not in raw,"extra derivative")
            raw[label]=snap(values)
    commit=parent.commit_generator_step
    def joint_commit(**kwargs):
        kwargs["candidate_gradients"]=joint.combine(trial.g,raw,kwargs["candidate_gradients"])
        return commit(**kwargs)
    if joint is not None:
        parent.commit_generator_step=joint_commit
    parent.train_object_support_structure_candidate_objective=collect
    try:
        hooks.extend(measure_update(snapshots["D"],trial.d.parameters(),trial.do,"D"))
        hooks.extend(measure_update(snapshots["G"],params,trial.go,"G"))
        from contextlib import nullcontext
        precision=nullcontext() if cpu_fixture else driver.training_precision(trial.g,guard.check)
        with driver.stage0_objective(profile,trial.g),precision as mode:
            if not cpu_fixture:
                hooks.append(trial.go.register_step_pre_hook(lambda *_: (driver.precision_receipt(mode),None)[1]))
            with profile.observe_generator_gradients(observed):
                row=profile.perform_pair(trial.g,trial.d,sample,trial.channels,trial.go,trial.do,
                    trial.counts,ledger,guard.check,None,update_limit=parent.UPDATE_LIMIT,support_structure_weight=.1)
        numeric={"cpuFixture":True} if cpu_fixture else driver.precision_receipt(mode)
    except BaseException as error:
        if ID in SEGMENTED:
            guard.authorized_step=None
        if raw:
            capture_failure(error,"gradient-failure.pt",
                            lambda:store_failure(raw if joint is None else joint.failure(raw)))
        raise
    finally:
        parent.commit_generator_step=commit
        parent.train_object_support_structure_candidate_objective=original
        for h in hooks:
            h.remove()
    facts=row["fiveGradientFacts"]
    need(facts["actualTotalIndependentFullModelGradient"] and facts["additionalNonheadGradientGatePassed"]
        and len(raw)==5 and facts["autogradGradCalls"]==5 and ledger["generator"]==ledger["discriminator"]==1,"original five")
    need(trial.counts==dict(generator=step,discriminator=step) and modes((trial.g,trial.d))==trial.expected_modes,"counts or modes")
    for opt,net in ((trial.go,trial.g),(trial.do,trial.d)):
        if object_only and net is trial.g:
            from painter_independence_164 import verify_adam
            verify_adam(opt,net,step)
        else:
            optimizer_check(opt,net,step)
    measure_part("deltaD")
    d,_,_,_=finish_update(snapshots["D"],trial.d,trial.do)
    measure_part("deltaG")
    g,delta,decay,moments=finish_update(snapshots["G"],trial.g,trial.go)
    measure_part("projection")
    if object_only:
        from painter_independence_164 import FIXED
        offsets=np.cumsum([0]+[p.numel() for p in params])
        for i in FIXED:
            decay[offsets[i]:offsets[i+1]]=0
            need(not np.any(delta[offsets[i]:offsets[i+1]]),"frozen parameter moved")
        g["decay"]=summary(decay)
    trial.go.zero_grad(set_to_none=True);trial.do.zero_grad(set_to_none=True)
    trial.history_hash=history(step)
    trial.reader_check()
    vecs={k:vector(v,params) for k,v in raw.items()}
    raw_total=next(iter(vecs.values()))
    projected=snapshots["G"]["gradient"]
    changes=projected-raw_total
    result=dict(step=step,sample=TARGET,G=g,D=d,loss={"G":row["generatorLoss"],"D":row["discriminatorLoss"]},
        components=leaves,original=facts["scalarValues"],projection=facts["headDiagnostics"],
        trainingNumerics=numeric,projectionDelta=summary(changes),rawVsProjected=compare(raw_total,projected),
        gradients={k:summary(v) for k,v in vecs.items()},ledger=ledger,roles={})
    if joint is not None:
        joint.record(result,projected,delta)
    if extra:
        groups,probes,before,numerics=extra
        offsets=np.cumsum([0]+[p.numel() for p in params])
        result.update(groups=groups,before=before,diagnosticPrecision=numerics,measurementGradients={k:summary(x) for k,x in probes.items()})
        for name,indices in {**groups,"all":list(range(len(params)))}.items():
            if not indices:
                result["roles"][name]=None
                continue
            ix=np.concatenate([np.arange(offsets[i],offsets[i+1]) for i in indices])
            rr=raw_total[ix];pj=projected[ix];actual=delta[ix]
            data=dict(raw=summary(rr),projected=summary(pj),actual=summary(actual),
                      change=summary(changes[ix]),moments={k:summary(x[ix]) for k,x in moments.items()},
                      rawVsProjected=compare(rr,pj),projectedDescentVsActual=compare(-pj,actual),effects={})
            for k,grad in probes.items():
                z=grad[ix]
                data["effects"][k]=dict(rawDescent=compare(z,-rr),projectedDescent=compare(z,-pj),
                    actual=compare(z,actual),decay=compare(z,decay[ix])["dot"],
                    lossDirections={label:compare(z,-v[ix])["dot"] for label,v in vecs.items()})
            result["roles"][name]=data
    return result


def capture_failure(primary,artifact,save):
    """Try one guarded evidence write. The caller always re-raises the primary exception."""
    if ID not in SEGMENTED:
        return save()
    try:
        return save()
    except Exception as secondary:
        # Do not forward arbitrary exception text, paths or private payloads.
        kind=type(secondary).__name__[:80]
        primary.__dict__.setdefault("_painter_write_errors",[]).append(dict(artifact=artifact,kind=kind))
        primary.add_note(f"Evidence unavailable: {artifact} ({kind})")


def store_failure(raw):
    size=sum(x.nbytes for values in raw.values() for x in values if x is not None)
    need(size<63*c.MIB,"failure reserve")
    buf=io.BytesIO()
    torch.save({k:[None if x is None else torch.from_numpy(x) for x in v] for k,v in raw.items()},buf)
    need(buf.tell()<64*c.MIB,"failure size")
    put(folder/"gradient-failure.pt",buf.getvalue())


def weighted(output,y,w):
    return float((np.abs(output.astype("float64")-y)*w).sum()/(3*w.sum()))


def observation(t,samples,variants,weights,index,*,repeat=False):
    from painter_stage4_ecology_terrain_detail_weight_quality_lifecycle_v1 import observation_scope
    before=c.state_digests(t)
    def forward(sample):
        guard.check()
        pred,ev=profile.parent.sample_forward(t.g,sample,return_evidence=True)
        need(torch.isfinite(pred).all().item(),"nonfinite inference")
        return pred[0].cpu().numpy().copy(),ev
    with observation_scope(t.g,t.d):
        t.g.eval()
        rgb,ev=forward(samples[TARGET])
        def image(a):
            return driver.png(np.rint(a.transpose(1,2,0).clip(0,1)*255).astype("uint8"))
        rgb_sha=digest(rgb.tobytes())
        if repeat:
            return rgb_sha
        output={"fit":rgb,"terrain":ev["terrainRgb"][0].cpu().numpy().copy()}
        output["held"],_=forward(samples[HELD])
        if index==0:
            for key,mask in ev["visibleObjectSupportMasks"].items():
                output["permission_"+key]=mask[0,0].cpu().numpy().copy()
        again,_=forward(samples[TARGET])
        need(np.array_equal(rgb,again),"repeat mismatch")
        files=[put(RUN/"images"/f"fit-{index}.png",image(rgb))]
        diffs={}
        for key,s in variants.items():
            guard.check()
            need(not t.g.training and s.name == key, "read-only control mode")
            source = samples[TARGET]
            # The bound release data still go through the unmodified source and device checks.
            profile.parent._bound_device(t.g, source)
            x, table, season, ecology = observation_inputs(source, s, t.channels)
            device = next(t.g.parameters()).device
            with profile.parent.generator_fp32_scope(device):
                changed, _ = t.g(x.to(device)[None], table, appearance_regime=season,
                                 ecology_regime=ecology, return_evidence=True)
            need(torch.isfinite(changed).all().item(), "nonfinite control prediction")
            altered = changed[0].cpu().numpy().copy()
            diff=np.abs(altered.astype("float64")-rgb).mean(axis=0)
            output["diff_"+key]=diff.astype("float32")
            diffs[key]=dict(mean=float(diff.mean()),peak=float(diff.max()),pixels=int((diff>1/255).sum()))
            files.append(put(RUN/"images"/f"{key}-{index}.png",image(altered)))
        buf=io.BytesIO()
        np.savez_compressed(buf,**output)
        files.append(put(RUN/f"frame-{index}.npz",buf.getvalue()))
        y=samples[TARGET]["image"].numpy()
        metrics={k:weighted(rgb,y,w) for k,w in weights.items()}
        metrics.update(mapMAE=float(np.abs(rgb-y).mean()),heldMAE=float(np.abs(output["held"]-samples[HELD]["image"].numpy()).mean()))
    need(c.state_digests(t)==before,"observation changed state")
    doc=dict(index=index,repeat=True,files=files,rgb=rgb_sha,metrics=metrics,changes=diffs,host=host(False))
    put(RUN/f"observation-{index}.json",doc)
    return doc


def install_guard(ticket,monitor,start,*,entrance=False):
    spec=dict(ticket,startPair=start,segment=1 if not start else 2,
              runDeadlineUtc=ticket["deadlineUtc"],segmentDeadlineUtc=ticket["deadlineUtc"])
    if ID in INDEPENDENT:
        if ID in SEGMENTED:
            from painter_independence_164 import stage_bounds
            a,b=stage_bounds(read(ticket["policy"]),ticket["phase"])
            need(start==a,"invalid stage offset")
            spec["endPair"]=b
        else:
            need((ticket["phase"],start) in (("first",10),("last",20)),"invalid stage offset")
        spec["segment"]=1 if ticket["phase"]=="first" else 2
    where=folder/"entrance" if entrance else folder
    obj=driver.Guard(RUN,where,spec,lambda:{"peakJobBytes":monitor()["peakCommittedBytes"]})
    if ID in SEGMENTED:
        check=obj.check
        def check_segment(*args):
            target=c.receipt_path(folder)
            need(not (target/"cancel").exists() and not (target.parent/"cancel").exists(),"segment cancelled")
            return check(*args)
        obj.check=check_segment
    update=obj.heartbeat.update
    def research_heartbeat(raw,reserve,*,final=False):
        payload=c.encoded(dict(json.loads(raw),runId=ID))
        if ID in INDEPENDENT:
            if ID in (ID_R2,*SEGMENTED):
                reserve=max(reserve,(72 if ID in SEGMENTED or obj.charge else 1)*c.MIB)
            research_room(len(payload),reserve)
        return update(payload,reserve,final=final)
    obj.heartbeat.update=research_heartbeat
    return obj


def run_gpu(base,policy,pin,samples,variants,weights,channels,reader,ticket,monitor,result):
    global guard, step
    first=ticket["phase"]=="first"
    start=0 if first else 25
    guard=install_guard(ticket,monitor,start)
    guard.check("entry")
    dev=driver.device_install()
    seed()
    torch.cuda.manual_seed(20260929)
    if first:
        g,d,origin=gate.fresh_networks(channels,reader.json(gate.R113),policy=base)
        need(origin==base["initialState"],"probe start")
        g.to(dev);d.to(dev)
        failure={}
        guard.charge=True
        try:
            with driver.stage0_objective(profile,g),driver.training_precision(g,guard.check) as mode:
                proof=profile.zero_update_probe(g,d,samples[TARGET],channels,guard.check,failure_evidence=failure)
            proof["trainingNumerics"]=driver.precision_receipt(mode)
            need(proof["passed"] and proof["optimizerUpdates"]==0 and not proof["optimizerCreated"],"probe")
            put(folder/"probe.json",proof)
            result["probe"]=proof
        except BaseException as ex:
            rows=getattr(ex,"object_support_gradient_evidence",{}).get("rawGradients",[])
            if rows:
                store_failure({str(i):snap(group) for i,group in enumerate(rows)})
            put(folder/"probe-failure.json",failure)
            raise
        del g,d
        trial=trial_for(base,pin)
        trial.install_cuda(dev)
        trial.history_hash=history(0)
    else:
        prior=read(read(ticket["previous"])["result"])
        need(prior["phase"]=="first" and prior["checkedReload"] and prior["pid"]!=os.getpid(),"unsealed handoff")
        trial=reload_trial(base,pin,prior["checkpoint"],start,dev)
        need(c.state_digests(trial)==prior["endStates"],"across-process restart")
    need(len(list(trial.g.parameters()))==109 and len(list(trial.d.parameters()))==14,"complete architecture")
    result["initialStates"]=c.state_digests(trial)
    result["profile"]=trial.lineage
    handles=[]
    def counter(key):
        def tick(*_):
            calls[key]+=1
            need(calls[key] <= ((92 if first else 60) if key=="G" else 75),"charged forward count")
        return tick
    handles.extend([trial.g.register_forward_pre_hook(counter("G")),trial.d.register_forward_pre_hook(counter("D"))])
    if first:
        (RUN/"images").mkdir()
        initial=observation(trial,samples,variants,weights,0)
    else:
        need(observation(trial,samples,variants,weights,25,repeat=True)==prior["rgb"],"handoff RGB")
        initial=c.read(RUN/"observation-25.json")
    sample=samples[TARGET]
    for step in range(start+1,start+26):
        guard.charge=True
        guard.check("before_pair")
        put(folder/"current.json",dict(step=step,started=c.now(),calls=calls),replace=True)
        extra=diagnostic(trial,sample,weights,guard) if step in policy["measure"] else None
        row=fit_step(trial,sample,extra)
        row.update(at=c.now(),host=host(False),card=guard.latest["card"],calls=dict(calls),peaks=dict(guard.peaks))
        put(RUN/f"step-{step}.json",row)
        if step in policy["observations"]:
            initial=observation(trial,samples,variants,weights,step)
        put(RUN/"progress.json",dict(step=step,loss=row["loss"],metrics=initial["metrics"],resources={
            **guard.peaks,"hostFreeBytes":row["host"]["freeBytes"]},at=c.now()),replace=True)
        del extra
    guard.charge=False
    for h in handles:
        h.remove()
    need(calls=={"D":75,"G":92 if first else 60},"charged call mismatch")
    result["calls"]=dict(calls)
    result["endStates"]=c.state_digests(trial)
    need(result["endStates"]["networks"]!=result["initialStates"]["networks"] and
         result["endStates"]["adamw"]!=result["initialStates"]["adamw"],"unchanged states")
    result["counts"]=dict(trial.counts)
    result["checkpoint"]=put(folder/"research.pt",trial.save_bytes(),reserve=c.MIB)
    result["rgb"]=initial["rgb"]
    del trial
    verify=reload_trial(base,pin,result["checkpoint"],step,dev)
    need(c.state_digests(verify)==result["endStates"],"reload state mismatch")
    need(observation(verify,samples,variants,weights,step,repeat=True)==initial["rgb"],"reload pixels")
    result.update(checkedReload=True,reloadForwards=1)
    guard.check("segment_complete")
    result["peaks"]=guard.peaks


def main():
    global torch, np, profile, driver, gate, entry, deadline, receipt, folder, calls, guard, step
    need(__debug__ and len(sys.argv)==3 and sys.flags.isolated and sys.flags.dont_write_bytecode,"isolated research worker")
    phase,pin=sys.argv[1:]
    need(phase in ("cpu","first","last") and c.binding(POLICY)["sha256"]==pin,"bound policy")
    folder=RUN/phase
    ticket=c.read(folder/"ticket.json")
    receipt=c.binding(folder/"ticket.json")
    active=c.read(c.ACTIVE)
    args=["-I","-B",str(Path(__file__).resolve()),phase,pin]
    need(active["commandSha256"]==digest(json.dumps(args,separators=(",",":")).encode()) and
         active["executableSha256"]==c.binding_external_python() and ticket["ownerRunnerPid"]==active["runnerPid"],"unowned worker")
    deadline=c.timestamp(ticket["deadlineUtc"])
    need(0<deadline-time.time()<=(300 if phase=="cpu" else 840),"deadline")
    need(ticket["phase"]==phase and ticket["policy"]==c.binding(POLICY) and ticket["runId"]==ID,"wrong ticket")
    pkg=read(ticket["package"])
    need(pkg["policy"]==ticket["policy"] and pkg["runId"]==ID,"package")
    if phase!="cpu":
        k="cpu" if phase=="first" else "first"
        prev=read(ticket["previous"])
        need(prev["runId"]==ID and prev["name"]==k and prev["owned"]["cleanup"],"predecessor")
        checked(prev["receipt"])
        prior=read(prev["result"])
        need(read(prior["ticket"])["package"]==ticket["package"],"input drift")
    monitor=worker.constrain_stage0_job()
    need(not (folder/"accepted.json").exists(),"worker reuse")
    put(folder/"accepted.json",dict(ticket=receipt,pid=os.getpid(),entered=c.now()))
    calls={"D":0,"G":0}
    guard=None
    step=0
    try:
        started=host(True)
        policy,base,pins=authenticate()
        import torch
        import numpy as np
        import prepare_native_stage0_gate as gate
        import prepare_native_stage0_training as entry
        import painter_stage4_rock_background_training_profile_v1 as profile
        from ai_painter.complete_world import native_stage0_formal_device as driver
        torch.set_num_threads(2)
        torch.set_num_interop_threads(2)
        samples,variants,weights,ch,reader=prepare(base,policy,pkg)
        with np.load(checked(policy["inputs"]["visible"]),allow_pickle=False) as v:
            for k in ("001","002","009"):
                weights[k]=v[k].copy()
            need(all(np.array_equal(v[k],weights[k]) and weights[k].sum()>0 for k in weights),"research masks")
        result=dict(runId=ID,phase=phase,pid=os.getpid(),ticket=receipt,started=started,loaded=host(True),
            inputs={k:gate.sample_facts(s) for k,s in samples.items()},variants=list(variants),threads=torch.get_num_threads())
        need(not torch.cuda.is_initialized() and result["threads"]==2,"early CUDA")
        if phase=="cpu":
            need(os.environ["CUDA_VISIBLE_DEVICES"]=="","CPU only")
            result.update(prepared=True,cuda=False,forwards=0,executionState="completed",status="research_inputs_verified")
        else:
            run=c.read(RUN/"controller-started.json")
            need(run["processId"]==active["runnerPid"] and run["package"]==ticket["package"],"controller lease")
            with sampler(folder):
                run_gpu(base,policy,pin,samples,variants,weights,ch,reader,ticket,monitor,result)
        reader.unchanged()
        authenticate()
        result.update(job=monitor(),finished=host(False),imports=imports(pins))
        need(time.time()<deadline,"wall time")
        print(put(folder/"result.json",result)["sha256"],flush=True)
    except BaseException as error:
        import traceback
        failure=dict(at=c.now(),step=step,calls=calls,counts=guard.completed if guard else None,peaks=guard.peaks if guard else None,
                     message=str(error)[:1500],trace=traceback.format_exc()[-8000:])
        put(folder/"failure.json",failure)
        raise


if __name__=="__main__":
    main()
