"""One retained Stage0 segment. The local service owns leasing and sealing."""
import hashlib
from functools import cache
import io
import json
import os
from pathlib import Path
import sys
import time

ROOT=Path(__file__).resolve().parents[3]
sys.path[:0]=[str(ROOT/"ml/ai-painter/scripts"),str(ROOT/"ml/ai-painter/src"),str(ROOT/"ml/ai-painter/.venv/Lib/site-packages")]
from ai_painter.complete_world import native_stage0_formal_contract as c


def cpu_segment(ticket, root, folder, inspect):
    import torch
    import prepare_native_stage0_training as entry
    from ai_painter.complete_world.native_stage0_training import position
    c.need(os.environ.get("CUDA_VISIBLE_DEVICES")=="" and not torch.cuda.is_initialized(),"CPU rehearsal initialized device")
    trial,dev=entry.dataset()
    n=ticket["segment"];start=ticket["startPair"];end=ticket["endPair"]
    previous=ticket["previous"]
    if previous is not None:
        fixture=c.read(c.bound(previous["checkpoint"],root/"segments"/f"{n-1:02d}"/"recovery.pt"))
        c.need(fixture=={"cpuFixture":True,"runId":c.RUN_ID,"virtualCursor":start,"actualOptimizerUpdates":0},"CPU previous fixture")
    rows=[]
    for i in range(start,end):
        pos=position(trial.ids,i)
        rows.append({"position":pos,"counts":{"generator":i+1,"discriminator":i+1},"ledger":{"sampleId":pos["sampleId"],"generator":1,"discriminator":1},
                     "fixtureOnly":True,"actualOptimizerUpdates":0})
    payload={"cpuFixture":True,"runId":c.RUN_ID,"virtualCursor":end,"actualOptimizerUpdates":0}
    ck=c.publish(folder/"recovery.pt",c.encoded(payload),root)
    c.need(c.read(c.bound(ck,folder/"recovery.pt"))==payload,"CPU fixture did not persist")
    states=c.state_digests(trial)
    verification={"independentCpuReconstruction":False,"cpuFixtureReopened":True,"deviceRngBytesVerified":False,"checkpoint":ck,"stateDigest":states}
    return {"schema":"native-stage0-formal-cpu-fixture-v1","scope":"cpu_rehearsal","optimizerUpdates":0,"modelForwards":0,"actualCounts":trial.counts,
            "counts":{"generator":end,"discriminator":end},"checkpoint":ck,"checkpointVerification":verification,
            "historySha256":trial.history_hash,"trainingRows":rows,"validation":None,"stateDigest":states,
            "developmentIds":dev,"peaks":inspect()}


SUCCESSOR = "stage0-native-256-support-structure-v2"
SUCCESSOR_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v2.json"
DEVICE_TRAINING = "stage0-native-256-support-structure-v3"
STREAM_TRAINING = "stage0-native-256-support-structure-v4"
FILE_TRAINING = "stage0-native-256-support-structure-v5"
CLOCK_TRAINING = "stage0-native-256-support-structure-v6"
PRECISION_TRAINING = "stage0-native-256-support-structure-v7"
OUTPUT_TRAINING = "stage0-native-256-support-structure-v8"
CORRECTED_TRAINING = "stage0-native-256-support-structure-v9"
OWNED_SAMPLING = "stage0-native-256-support-structure-v10"
CORE_BALANCE = "stage0-native-256-support-structure-v11"
SOURCE_TRAINING = "stage0-native-256-support-structure-v12"
GUIDE_SOURCE = "stage0-native-256-support-structure-v14"
GUIDE_SOURCE_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v14.json"
FRESH_SOURCE = "stage0-native-256-support-structure-v15"
FRESH_SOURCE_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v15.json"
HEARTBEAT_SOURCE = "stage0-native-256-support-structure-v16"
HEARTBEAT_SOURCE_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v16.json"
GUIDE_SOURCES = (GUIDE_SOURCE, FRESH_SOURCE, HEARTBEAT_SOURCE, *c.CONTRAST_RUNS)
CLOCK_SOURCE = "stage0-native-256-support-structure-v13"
CLOCK_SOURCE_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v13.json"
SOURCE_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v12.json"
CORE_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v11.json"
OWNED_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v10.json"
CORRECTED_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v9.json"
OUTPUT_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v8.json"
HEARTBEAT_POLICY = ROOT / "data/ai-painter/system-governance/native-stage0-v8-heartbeat-continuation-v1.json"
PRECISION_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v7.json"
CLOCK_TRAINING_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v6.json"
FILE_TRAINING_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v5.json"
STREAM_TRAINING_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v4.json"
DEVICE_TRAINING_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v3.json"
DEVICE_DIAGNOSTIC = "stage0-native-256-support-structure-device-diag-v1"
DIAGNOSTIC_POLICY = ROOT / "data/ai-painter/system-governance/ai-painter-native-stage0-support-structure-device-diag-v1.json"


DEVICE_TRAINING_POLICIES = {DEVICE_TRAINING:DEVICE_TRAINING_POLICY, STREAM_TRAINING:STREAM_TRAINING_POLICY,
                            FILE_TRAINING:FILE_TRAINING_POLICY, CLOCK_TRAINING:CLOCK_TRAINING_POLICY, PRECISION_TRAINING:PRECISION_POLICY,
                            OUTPUT_TRAINING:OUTPUT_POLICY, CORRECTED_TRAINING:CORRECTED_POLICY,
                            OWNED_SAMPLING:OWNED_POLICY, CORE_BALANCE:CORE_POLICY, SOURCE_TRAINING:SOURCE_POLICY, CLOCK_SOURCE:CLOCK_SOURCE_POLICY,
                            GUIDE_SOURCE:GUIDE_SOURCE_POLICY, FRESH_SOURCE:FRESH_SOURCE_POLICY,
                            HEARTBEAT_SOURCE:HEARTBEAT_SOURCE_POLICY,
                            c.CONTRAST_RUN:HEARTBEAT_SOURCE_POLICY.with_name("ai-painter-native-stage0-formal-training-v17.json"),
                            **{run: HEARTBEAT_SOURCE_POLICY.with_name(
                                "ai-painter-native-stage0-formal-training-" + run.rsplit("-", 1)[1] + ".json")
                               for run in c.STEM_REDUCTION_RUNS}}
CANDIDATE_POLICIES = {SUCCESSOR:SUCCESSOR_POLICY, DEVICE_DIAGNOSTIC:DIAGNOSTIC_POLICY, **DEVICE_TRAINING_POLICIES}


@cache
def constrain_stage0_job():
    import ctypes
    from ctypes import wintypes
    # A nested Job adds limits to the original supervisor's kill-on-close Job.
    class Basic(ctypes.Structure):
        _fields_ = [("user", ctypes.c_int64), ("job", ctypes.c_int64), ("flags", wintypes.DWORD),
                    ("working_min", ctypes.c_size_t), ("working_max", ctypes.c_size_t),
                    ("active", wintypes.DWORD), ("affinity", ctypes.c_size_t),
                    ("priority", wintypes.DWORD), ("scheduling", wintypes.DWORD)]

    class Extended(ctypes.Structure):
        _fields_ = [("basic", Basic), ("io", ctypes.c_uint64 * 6),
                    ("process_memory", ctypes.c_size_t), ("job_memory", ctypes.c_size_t),
                    ("peak_process", ctypes.c_size_t), ("peak_job", ctypes.c_size_t)]

    dll = ctypes.WinDLL("kernel32", use_last_error=True)
    handle, pointer, size = wintypes.HANDLE, ctypes.c_void_p, wintypes.DWORD
    signatures = [
        ("GetCurrentProcess", [], handle), ("CreateJobObjectW", [pointer, wintypes.LPCWSTR], handle),
        ("GetProcessAffinityMask", [handle, pointer, pointer], wintypes.BOOL),
        ("AssignProcessToJobObject", [handle, handle], wintypes.BOOL),
        ("SetInformationJobObject", [handle, ctypes.c_int, pointer, size], wintypes.BOOL),
        ("QueryInformationJobObject", [handle, ctypes.c_int, pointer, size, pointer], wintypes.BOOL),
    ]
    for name, args, result in signatures:
        method = getattr(dll, name)
        method.argtypes, method.restype = args, result

    def check(result):
        if not result:
            raise ctypes.WinError(ctypes.get_last_error())
        return result

    process = dll.GetCurrentProcess()
    permitted, system = ctypes.c_size_t(), ctypes.c_size_t()
    check(dll.GetProcessAffinityMask(process, ctypes.byref(permitted), ctypes.byref(system)))
    cores = [1 << n for n in range(permitted.value.bit_length()) if permitted.value & (1 << n)]
    c.need(len(cores) >= 2, "insufficient_cpu_affinity")
    job = check(dll.CreateJobObjectW(None, None))
    config = Extended()
    config.basic.flags = 0x200 | 0x8 | 0x10
    config.basic.active = 6
    config.basic.affinity = sum(cores[:2])
    config.job_memory = 8192 * 1024**2
    check(dll.SetInformationJobObject(job, 9, ctypes.byref(config), ctypes.sizeof(config)))
    check(dll.AssignProcessToJobObject(job, process))

    def observe():
        current = Extended()
        check(dll.QueryInformationJobObject(job, 9, ctypes.byref(current), ctypes.sizeof(current), None))
        c.need(current.basic.flags & config.basic.flags == config.basic.flags and
                current.job_memory == config.job_memory and current.basic.affinity == config.basic.affinity
                and current.basic.active == 6, "job_limits_changed")
        return {"maxCommittedBytes": current.job_memory, "peakCommittedBytes": current.peak_job,
                "cpuAffinityCount": current.basic.affinity.bit_count(), "maxProcesses": current.basic.active}
    return observe


def checked_card(stdout, entry):
    import csv
    import re
    from decimal import Decimal
    uuid="GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd"
    c.need(type(entry) is bool and len(stdout)<=65536,"invalid device telemetry")
    matches=[list(map(str.strip,r)) for r in csv.reader(stdout.splitlines(),strict=True) if r and r[0].strip()==uuid]
    c.need(len(matches)==1 and len(matches[0])==5,"GPU identity or fields")
    _,total,used,free,temperature=matches[0]
    c.need(all(re.fullmatch(r"[0-9]{1,8}",x) for x in (total,used,free)) and
           re.fullmatch(r"[0-9]{1,3}(?:\.[0-9]{1,12})?",temperature),"GPU telemetry format")
    total,used,free=map(int,(total,used,free))
    reserve=3072 if entry else 0
    c.need(total>0 and max(used,free)<=total and used+free<=total+1 and (used+reserve)*10<=total*7
           and free-reserve>=2048 and Decimal(temperature)<85,"card budget exceeded")
    return {"uuid":uuid,"totalMiB":total,"usedMiB":used,"freeMiB":free,"temperatureC":float(temperature)}


class OwnedCardStream:
    """Read the Job's exclusive driver stream without running per-step device commands."""

    def __init__(self, output, log, sampler):
        self.output = output
        self.sampler = sampler
        self.identity = os.fstat(log.fileno())
        self.offset = 0
        self.pending = b""
        self.acquired = self.received = self.total = None
        self.snapshot = None

    def check(self, folder, final, entry, deadline):
        import stat
        import re
        from datetime import datetime

        expected = folder / ("final-card.csv" if final else "card.csv")
        c.need(self.output == expected and self.sampler.poll() is None, "missing owned card sampler")
        started = time.monotonic()
        with self.output.open("rb") as src:
            info = os.fstat(src.fileno())
            c.need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and
                   os.path.samestat(self.identity, info) and os.path.samestat(self.output.lstat(), info)
                   and self.offset <= info.st_size <= 512*1024, "invalid card stream identity or extent")
            src.seek(self.offset)
            chunk = src.read(info.st_size - self.offset)
            c.need(len(chunk) == info.st_size - self.offset, "short card stream read")
            self.offset += len(chunk)
        *lines, self.pending = (self.pending + chunk).split(b"\n")
        c.need(len(self.pending) < 512, "oversized pending card sample")
        for raw in lines:
            c.need(0 < len(raw) < 512, "invalid card sample length")
            stamp, _, row = raw.decode("ascii").partition(",")
            c.need(re.fullmatch(r"[0-9]{4}/[0-9]{2}/[0-9]{2} [0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}", stamp)
                   and row.count(",") == 4, "invalid acquisition row")
            acquired = round(datetime.strptime(stamp, "%Y/%m/%d %H:%M:%S.%f").timestamp()*1000) - 1
            c.need(self.acquired is None or 0 < acquired-self.acquired < 4000, "card acquisition discontinuity")
            # Validate every intervening sample, even across a long model call.
            card = checked_card(row, False)
            c.need(self.total in (None, card["totalMiB"]), "card capacity changed")
            self.total, self.snapshot, self.acquired = card["totalMiB"], row, acquired
            self.received = time.monotonic()
        c.need(self.acquired is not None, "no complete card sample")
        wall = time.time_ns() // 1000000
        # Reobserve the local clock at the same millisecond boundary as the host.
        if self.acquired > wall:
            limit = time.monotonic() + .025
            while wall < self.acquired and time.monotonic() < limit:
                time.sleep(.001)
                wall = time.time_ns() // 1000000
        c.need(0 <= wall-self.acquired < 4000 and time.monotonic()-self.received < 4 and
               time.monotonic()-started < 4 and time.time() < deadline and self.sampler.poll() is None,
               "stale or unavailable owned card sample")
        return checked_card(self.snapshot, entry)


def qualify_successor_cpu(folder, ticket, *, inputs_only=False):
    import shutil
    import psutil
    inspect = constrain_stage0_job()
    import torch
    import prepare_native_stage0_gate as gate
    import painter_stage4_rock_background_training_profile_v1 as profile
    import check_stage4_mvp_structured_object_v18_cpu_acceptance as cpu

    def guard():
        from ai_painter.complete_world.native_stage0_qualification import check_live
        check_live(folder.parent, ticket)
        c.need(os.environ.get("CUDA_VISIBLE_DEVICES") == "" and not torch.cuda.is_initialized(), "CPU only")
        c.need(time.time() < c.timestamp(ticket["deadlineUtc"]), "CPU qualification deadline")
        c.need(psutil.virtual_memory().available >= 10 * 2**30 and shutil.disk_usage(folder).free >= 2 * 2**30, "host/disk")
        c.need(inspect()["peakCommittedBytes"] <= 8 * 2**30, "CPU Job memory")
        c.need(c.read(c.ACTIVE)["runnerPid"] == ticket["ownerRunnerPid"], "CPU resource owner changed")

    torch.set_num_threads(2)
    torch.set_num_interop_threads(2)
    guard()
    policy = c.read(c.POLICY if inputs_only else SUCCESSOR_POLICY)
    reader = cpu.BoundReader(ROOT)
    prepared = reader.json(policy["sourceOperands"])
    manifest, rows, expected, order, plan = gate.source(reader, policy)
    for source, role in (("datasetManifest", "sourceRelease"), ("trainSplit", "trainMembership"),
                         ("validationSplit", "validationMembership")):
        c.need(all(plan[source][k] == policy[role][k] for k in ("path", "sha256")), "candidate split identity")
    channels = manifest["identityPayload"]["channelOrder"]
    continuous = manifest["identityPayload"]["continuousChannelIds"]
    c.need(order == prepared["gateOrder"] and len(set(order)) == 48, "48 distinct train sources")
    model, critic, origin = gate.fresh_networks(channels, reader.json(gate.R113), policy=policy)
    c.need(origin == policy["initialState"], "candidate fresh model")
    input_rows = []
    for sid, expected_input in zip(order, prepared["inputs"], strict=True):
        guard()
        sample, identity = gate.decode(reader, rows[sid], expected[sid], channels, continuous)
        facts = gate.sample_facts(sample)
        c.need(expected_input["id"] == sid and expected_input["input"] == facts and sample["split"] == "train",
               "current train operands differ: " + sid)
        input_rows.append({"id": sid, "facts": facts, "image": identity["image"]})
    reader.unchanged()
    if inputs_only:
        return {"origin":origin,"inputs":input_rows,"resources":inspect(),"optimizerCreated":False,
                "modelForwards":0,"optimizerUpdates":0,"cudaInitialized":torch.cuda.is_initialized()}
    sid = policy["cpuQualificationSample"]
    sample, identity = gate.decode(reader, rows[sid], expected[sid], channels, continuous)
    failure = {}
    try:
        with profile.native_support_successor(model):
            probe = profile.zero_update_probe(model, critic, sample, channels, guard, failure_evidence=failure)
    except Exception as exc:
        raw = getattr(exc, "object_support_gradient_evidence", {}).get("rawGradients", [])
        attachment = None
        if raw:
            memory = sum(t.numel()*t.element_size() for group in raw for t in group if t is not None)
            c.need(memory <= 63*2**20, "gradient capture exceeds reserve")
            buffer = io.BytesIO()
            torch.save([[None if t is None else t.detach().cpu() for t in group] for group in raw], buffer)
            c.need(buffer.tell() <= 64*2**20, "serialized gradients exceed reserve")
            attachment = c.publish(folder/"failure-gradients.pt", buffer.getvalue(), folder)
        c.publish(folder/"numerical-failure.json", c.encoded({"sample": sid, "inputs": input_rows, "failure": failure,
                  "original": str(exc), "capture": attachment, "resources": inspect()}), folder)
        raise
    c.need(probe["passed"] and probe["optimizerUpdates"] == 0 and
           probe["fiveGradientFacts"]["trainingObjective"] == SUCCESSOR and
           probe["fiveGradientFacts"]["objectSupportStructureWeight"] == 1.0, "wrong successor objective")
    reader.unchanged()
    guard()
    return {"sample": sid, "origin": origin, "inputs": input_rows, "probe": probe, "resources": inspect(),
            "optimizerUpdates": 0, "gpuQualification": False}


def successor_cpu_command():
    folder = ROOT/".runtime/ai-painter/native-stage0-formal-training"/(SUCCESSOR + "-qualification")/("cpu-" + c.binding(SUCCESSOR_POLICY)["sha256"])
    policy = c.read(SUCCESSOR_POLICY)
    ticket = c.read(folder/"ticket.json")
    c.need(policy["runId"] == ticket["runId"] == SUCCESSOR and ticket["policy"] == c.binding(SUCCESSOR_POLICY)
           and ticket["phase"] == "cpu" and 0 < c.timestamp(ticket["deadlineUtc"])-time.time() <= 300,
           "successor CPU ticket")
    guard = c.read(c.ACTIVE)
    args = ["-I", "-B", str(Path(__file__).resolve()), "--successor-cpu-qualify"]
    digest = hashlib.sha256(json.dumps(args, separators=(",", ":")).encode()).hexdigest()
    c.need(guard["runnerPid"] == ticket["ownerRunnerPid"] and guard["commandSha256"] == digest
           and guard["executableSha256"] == c.binding_external_python(), "successor CPU owned command")
    for item in policy["programs"]:
        c.need(c.binding(ROOT/item["path"])["sha256"] == item["sha256"], "successor program: " + item["path"])
    result = qualify_successor_cpu(folder, ticket)
    result.update(runId=SUCCESSOR, ticket=c.binding(folder/"ticket.json"), pid=os.getpid())
    c.publish(folder/"result.json", c.encoded(result), folder)


qualification_token = ()


def qualification_root(run):
    suffix = "-qualification-independent" if qualification_token else "-qualification"
    if qualification_token and os.environ.get("AI_PAINTER_V30_QUALIFICATION_1699"):
        suffix += "-1699-r4"
    return run.parent / (run.name + suffix)


def _qualification_sample(root, *, torch=None):
    import psutil
    proc = psutil.Process()
    sample = _entry_headroom(root, torch is not None)
    sample.update(atUtc=c.now(), workingSetBytes=proc.memory_info().rss, processThreads=proc.num_threads())
    if torch is not None:
        sample.update(torchThreads=torch.get_num_threads(), torchInteropThreads=torch.get_num_interop_threads())
    return sample


def _qualification_observe(folder, point, sample):
    # Preserve the sample that rejected admission, including failures before CUDA initialization.
    c.publish(folder / f"worker-{point}.json", c.encoded(sample), folder.parent,
              reserve=65*c.MIB+65536)
    _verify_headroom(sample)
    if point == "finished":
        c.need(sample["torchThreads"] == sample["torchInteropThreads"] == 2, "qualification thread limit")


def _qualification_before_pair(driver, trial, pos, folder, result):
    states = c.state_digests(trial)
    c.publish(folder / "pair-before-states.json", c.encoded(states), folder.parent, reserve=65*c.MIB+65536)
    result["beforeStates"] = states
    # The failure path may no longer be allowed to touch the device.
    before = driver.pre_pair_capture(trial, pos)
    c.need(0 < len(before) <= 63*c.MIB, "qualification pre-pair capture exceeds reserve")
    return before


def _qualification_changed(before, after):
    for key in ("networks", "adamw"):
        c.need(before[key] != after[key], "qualification unchanged " + key)


def successor_gpu_command(phase):
    started = _qualification_sample(qualification_root(c.RUN)) if qualification_token else None
    if qualification_token and os.environ.get("AI_PAINTER_V30_QUALIFICATION_1699"):
        from ai_painter.complete_world.native_stage0_numeric_v30 import numeric_session
        c.numeric_qualification = True
        folder = qualification_root(c.RUN)/(phase+"-"+c.binding(c.POLICY)["sha256"])
        with numeric_session(phase, folder):
            return _qualification_phase(phase, started)
    return _qualification_phase(phase, started)


def _qualification_phase(phase, started):
    from ai_painter.complete_world import native_stage0_qualification as qualification
    import random
    import torch
    import numpy as np
    import prepare_native_stage0_gate as gate
    import prepare_native_stage0_training as entry
    import painter_stage4_rock_background_training_profile_v1 as profile
    import check_stage4_mvp_structured_object_v18_cpu_acceptance as cpu
    from ai_painter.complete_world import native_stage0_formal_device as driver
    from ai_painter.complete_world.native_stage0_training import position

    diagnostic=c.RUN_ID==DEVICE_DIAGNOSTIC
    allowed=("cpu","gpu163") if diagnostic else ("gpu-first24","gpu-last24","pair","restore")
    if c.RUN_ID in DEVICE_TRAINING_POLICIES:
        allowed=("cpu",*allowed)
    c.need(phase in allowed,"unknown qualification phase")
    policy_ref = c.binding(c.POLICY)
    policy = c.read(c.POLICY)
    root = qualification_root(c.RUN)
    folder = root/(phase+"-"+policy_ref["sha256"])
    ticket = c.read(folder/"ticket.json")
    c.need(ticket["runId"] == c.RUN_ID and ticket["phase"] == phase and ticket["policy"] == policy_ref,
           "wrong qualification ticket")
    live = c.read(c.ACTIVE)
    args = ["-I", "-B", str(Path(__file__).resolve()), "--candidate", c.RUN_ID, "--qualify", phase, *qualification_token]
    c.need(live["commandSha256"] == hashlib.sha256(json.dumps(args,separators=(",", ":")).encode()).hexdigest()
           and live["runnerPid"] == ticket["ownerRunnerPid"] and live["executableSha256"] == c.binding_external_python(),
           "current qualification owner mismatch")
    if qualification_token:
        qualification.verify_package(policy, policy_ref, root, folder, ticket, qualification_token, driver.check_ref)
        entry_samples = {"started": started, "loaded": _qualification_sample(root)}
        for point, sample in entry_samples.items():
            _qualification_observe(folder, point, sample)
    else:
        for item in policy["programs"]:
            driver.check_ref(item)
    if phase=="cpu":
        c.need(0<c.timestamp(ticket["deadlineUtc"])-time.time()<=300,"CPU deadline")
        result=qualify_successor_cpu(folder,ticket,inputs_only=True)
        qualification.check_live(root, ticket)
        result.update(runId=c.RUN_ID,phase=phase,pid=os.getpid(),ticket=c.binding(folder/"ticket.json"),
                      attempt=ticket.get("attempt"), added={"D": 0, "G": 0})
        if qualification_token:
            entry_samples["finished"] = _qualification_sample(root, torch=torch)
            _qualification_observe(folder, "finished", entry_samples["finished"])
            result["workerEntry"] = entry_samples
        receipt = c.publish(folder/"result.json", c.encoded(result), root)
        if qualification_token:
            print("stage0-result " + receipt["sha256"], flush=True)
        return
    parent = c.read(c.bound(ticket["previousPhase"], root/(ticket["previousPhaseName"]+"-"+policy_ref["sha256"])/"terminal.json"))
    c.need(parent["runId"] == c.RUN_ID and parent["policy"] == policy_ref and
           parent["status"] == ("cpu_qualified_single_train_case" if c.RUN_ID==SUCCESSOR and phase == "gpu-first24" else "completed"),
           "predecessor qualification failed")
    c.need(0 < c.timestamp(ticket["deadlineUtc"])-time.time() <= 840, "GPU phase deadline")
    monitor = constrain_stage0_job()
    inspect = lambda: {"peakJobBytes":monitor()["peakCommittedBytes"]}
    t = dict(ticket, startPair=0, segment=0, segmentDeadlineUtc=ticket["deadlineUtc"], runDeadlineUtc=ticket["deadlineUtc"])
    guard = driver.Guard(root,folder,t,inspect)
    torch.set_num_threads(2);torch.set_num_interop_threads(2)
    torch.manual_seed(20260929);np.random.seed(20260929);random.seed(20260929)
    guard.check("entry")
    dev = driver.device_install()
    torch.cuda.manual_seed(20260929)
    result = {"phase":phase,"runId":c.RUN_ID,"pid":os.getpid(),"ticket":c.binding(folder/"ticket.json")}
    if phase in ("gpu-first24","gpu-last24","gpu163"):
        reader=cpu.BoundReader(ROOT)
        manifest,rows,expected,order,plan=gate.source(reader, policy)
        channels=manifest["identityPayload"]["channelOrder"];continuous=manifest["identityPayload"]["continuousChannelIds"]
        model,critic,origin=gate.fresh_networks(channels,reader.json(gate.R113),policy=policy)
        c.need(origin==policy["initialState"],"wrong qualification start")
        model.to(dev);critic.to(dev)
        source=reader.json(policy["sourceOperands"])
        c.need(order==source["gateOrder"],"qualification sample order")
        result["samples"]=[]
        offset=0 if phase=="gpu-first24" else 24
        indices=[order.index(policy["cpuQualificationSample"])] if diagnostic else range(offset,offset+24)
        for index in indices:
            sid=order[index]; sample,_=gate.decode(reader,rows[sid],expected[sid],channels,continuous)
            c.need(gate.sample_facts(sample)==source["inputs"][index]["input"],"qualification sample drift")
            failure={};guard.charge=True
            try:
                with driver.stage0_objective(profile, model), driver.training_precision(model, guard.check) as numeric:
                    proof=profile.zero_update_probe(model,critic,sample,channels,guard.check,failure_evidence=failure)
                if numeric is not None:proof["trainingNumerics"]=driver.precision_receipt(numeric)
            except Exception as error:
                capture=getattr(error,"object_support_gradient_evidence",{}).get("rawGradients",[])
                tensor=None
                if capture:
                    size=sum(x.numel()*x.element_size() for group in capture for x in group if x is not None)
                    c.need(size<=63*c.MIB,"gradient capture exceeds reserve")
                    buf=io.BytesIO()
                    torch.save([[None if x is None else x.detach().cpu() for x in group] for group in capture],buf)
                    c.need(buf.tell()<=64*c.MIB,"capture exceeds limit")
                    tensor=c.publish(folder/"failure-gradients.pt",buf.getvalue(),root)
                c.publish(folder/"numerical-failure.json",c.encoded({"id":sid,"reason":str(error),"failure":failure,"capture":tensor}),root)
                raise
            guard.charge=False
            receipt=c.publish(folder/f"sample-{index}.json",c.encoded({"id":sid,"probe":proof}),root,reserve=64*c.MIB)
            result["samples"].append({"index":index,"id":sid,"proof":receipt})
        reader.unchanged()
    else:
        trial,_=entry.dataset(policy if c.RUN_ID in (CORRECTED_TRAINING, OWNED_SAMPLING, CORE_BALANCE, SOURCE_TRAINING, CLOCK_SOURCE, *GUIDE_SOURCES) else None)
        trial.lineage.update(scope="native_stage0_support_qualification",pair=c.RUN_ID,runId=c.RUN_ID,
                             policySha256=policy_ref["sha256"],executionDevice="cuda:0")
        driver.bind_training_precision(trial)
    events = []
    before = None
    try:
        if phase == "pair":
            trial.install_cuda(dev)
            if qualification_token:
                guard.check("before_pair_snapshot")
                before = _qualification_before_pair(driver, trial, position(trial.ids, 0), folder, result)
            row = qualification.paired_steps(trial, guard, folder, ticket, driver.support_pair, events)
            c.need(events == ["D", "G"] and row["position"] == position(trial.ids, 0),
                   "same-package pair required")
            c.need(guard.completed == {"D": 1, "G": 1} and
                   trial.counts == {"discriminator": 1, "generator": 1}, "qualification count mismatch")
            checkpoint = c.publish(folder/"recovery.pt", trial.save_bytes(), root, reserve=65536)
            result.update(counts=trial.counts, updates=events, trainRow=row)
        elif phase == "restore":
            previous_folder=root/("pair-"+policy_ref["sha256"])
            previous=c.read(c.bound(parent["result"],previous_folder/"result.json"))
            checkpoint=previous["checkpoint"]
            c.need(previous["pid"]!=os.getpid() and previous["updates"]==["D","G"],"independent restore required")
            raw=c.bound(checkpoint,previous_folder/"recovery.pt").read_bytes()
            trial.restore(raw,checkpoint["sha256"],1,device=dev)
            result["optimizerUpdates"]=0
            c.need(trial.counts == {"generator": 1, "discriminator": 1}, "restore count mismatch")
            result["restored"] = {"D": 1, "G": 1}
        if phase in ("pair", "restore"):
            sample,_=trial.decode(position(trial.ids,0)["sampleId"])
            states=c.state_digests(trial)
            if qualification_token and phase == "pair":
                _qualification_changed(result["beforeStates"], states)
            rgb,_=entry.paired_observation(trial,sample)
            c.need(c.state_digests(trial)==states,"observation changed training state")
            result.update(checkpoint=checkpoint,states=states,rgb=hashlib.sha256(rgb.tobytes()).hexdigest())
            if phase=="restore":
                c.need(states==previous["states"] and result["rgb"]==previous["rgb"],"checkpoint/Adam/RNG/pixels differ")
        qualification.check_live(root, ticket)
        result.update(added=dict(guard.completed), attempt=ticket.get("attempt"))
        guard.check("segment_complete");result["peaks"]=guard.peaks
        if qualification_token:
            entry_samples["finished"] = _qualification_sample(root, torch=torch)
            _qualification_observe(folder, "finished", entry_samples["finished"])
            result["workerEntry"] = entry_samples
        receipt = c.publish(folder/"result.json", c.encoded(result), root)
        if qualification_token:
            print("stage0-result " + receipt["sha256"], flush=True)
    except BaseException as exc:
        if phase == "pair":
            try:
                driver.record_failure(folder, root, exc, guard, before, position(trial.ids, 0))
            except BaseException as secondary:
                exc.add_note(f"qualification failure capture: {type(secondary).__name__}")
            exc.add_note(f"qualification pair ticket={result['ticket']['sha256']} pid={os.getpid()} "
                         f"observed post-hooks={events!r}; unobserved steps unknown")
        raise


def _entry_headroom(root, cpu):
    import psutil
    import shutil
    return {"hostFreeBytes": psutil.virtual_memory().available, "diskFreeBytes": shutil.disk_usage(root).free,
            "hostMinimumBytes": (10 if cpu else 13) * 2**30, "diskMinimumBytes": 2 * 2**30}


def _verify_headroom(sample):
    failed = [key for key in ("host", "disk") if sample[key+"FreeBytes"] < sample[key+"MinimumBytes"]]
    if failed:
        c.need(False, "entry headroom " + "+".join(failed) + " " + c.encoded(sample).decode("ascii"))


def _wait_for_entry_memory(root, ticket, sample, observation):
    """Sample within this ticket's first minute. Never re-enter an update or restart a worker."""
    issued = c.timestamp(ticket["issuedAtUtc"])
    deadline = min(c.timestamp(ticket["segmentDeadlineUtc"]), c.timestamp(ticket["runDeadlineUtc"]))
    until = min(issued + 60, deadline)
    start = time.monotonic()
    observation.update(first=sample, polls=0)
    while (10 * 2**30 <= sample["hostFreeBytes"] < sample["hostMinimumBytes"]
           and sample["diskFreeBytes"] >= sample["diskMinimumBytes"]):
        remaining = min(until - time.time(), 60 - (time.monotonic() - start))
        if remaining <= 0 or observation["polls"] >= 60:
            break
        c.need(not (root / "stop.json").exists(), "registered stop")
        time.sleep(min(1, remaining))
        sample = _entry_headroom(root, False)
        observation["polls"] += 1
    observation.update(last=sample, elapsedSeconds=time.monotonic() - start)
    return sample


def main():
    if len(sys.argv)>=3 and sys.argv[1]=="--candidate" and sys.argv[2] in CANDIDATE_POLICIES:
        c.RUN_ID=sys.argv[2]
        if c.CONTINUATION is None:
            c.RUN=ROOT/".runtime/ai-painter/native-stage0-formal-training"/c.RUN_ID
        c.POLICY=CANDIDATE_POLICIES[c.RUN_ID]
        if len(sys.argv)==5 and sys.argv[3]=="--qualify":
            return successor_gpu_command(sys.argv[4])
        c.need(c.RUN_ID in (SUCCESSOR,*DEVICE_TRAINING_POLICIES) and len(sys.argv)==5 and sys.argv[3] in ("--segment","--verify-final"),"bounded successor worker required")
        del sys.argv[1:3]
    if sys.argv[1:] == ["--successor-cpu-qualify"]:
        return successor_cpu_command()
    import torch
    if c.RUN_ID in (SUCCESSOR,*DEVICE_TRAINING_POLICIES):
        monitor=constrain_stage0_job()
        def limit_tree():
            return lambda: {"peakJobBytes":monitor()["peakCommittedBytes"]}
    else:
        sys.path.insert(0,str(ROOT/".runtime/ai-painter/controller-repair-reviews/native-p86-telemetry-196-20261103"))
        from safety import limit_tree
    c.need(len(sys.argv)==3 and sys.argv[1] in ("--segment","--cpu-segment","--verify-final"),"expected bounded segment command")
    cpu=sys.argv[1]=="--cpu-segment";n=int(sys.argv[2])
    c.need(str(n)==sys.argv[2] and len(sys.argv[2])<=2,"canonical segment number")
    root=c.CPU_RUN if cpu else c.RUN;folder=root/"segments"/f"{n:02d}"
    policy=c.WORK/"task-alignment.json" if cpu else c.POLICY
    final=sys.argv[1]=="--verify-final"
    policy_sha=c.binding(policy)["sha256"]
    t=c.final_ticket(n,policy_sha,time.time()) if final else c.verify_ticket(root,n,cpu=cpu,policy_sha=policy_sha,current_time=time.time())
    entry = None
    admission = {}
    checking_entry = True
    try:
        entry = _entry_headroom(root, cpu)
        if c.RUN_ID in c.HOST_ADMISSION_RUNS and not (cpu or final):
            if c.v30_recovery():
                # All waiting is owned by the controller before a ticket and GPU Job exist.
                # A post-load dip is a hard entry refusal with zero optimizer consumption.
                admission.update(first=entry, last=entry, polls=0, elapsedSeconds=0.0)
            else:
                entry = _wait_for_entry_memory(root, t, entry, admission)
            if admission["polls"]:
                _verify_headroom(entry)
                checked = c.verify_ticket(root, n, cpu=False, policy_sha=policy_sha, current_time=time.time())
                c.need(checked == t, "ticket changed while waiting for memory")
                entry = _entry_headroom(root, False)
                admission["last"] = entry
            c.need(not (root / "stop.json").exists(), "registered stop")
            c.need(time.time() < min(c.timestamp(t["segmentDeadlineUtc"]), c.timestamp(t["runDeadlineUtc"])),
                   "entry deadline")
        _verify_headroom(entry)
        checking_entry = False
        inspect=limit_tree();torch.set_num_threads(2);torch.set_num_interop_threads(2)
        start=time.monotonic();started=c.now()
        if cpu:
            value=cpu_segment(t,root,folder,inspect)
        else:
            from ai_painter.complete_world.native_stage0_formal_device import device_segment,final_readback
            operation = final_readback if final else device_segment
            if c.numeric_recovery():
                from ai_painter.complete_world.native_stage0_numeric_v30 import numeric_session
                with numeric_session(t["phase"], folder):
                    value = operation(t,root,folder,inspect)
                value.update(numericRevision=c.NUMERIC_REVISION)
            else:
                value = operation(t,root,folder,inspect)
        if admission:
            value["entryAdmission"] = admission
        value.update(runId=c.RUN_ID,phase=t["phase"],segment=n,startPair=t["startPair"],endPair=t["endPair"],
                     workerPid=os.getpid(),policySha256=policy_sha,ticket=c.binding(folder/("final-readback-ticket.json" if final else "ticket.json")),
                     startedAtUtc=started,finishedAtUtc=c.now(),elapsedSeconds=time.monotonic()-start)
        c.publish(folder/("final-readback-result.json" if final else "result.json"),c.encoded(value),root)
    except BaseException as exc:
        path=folder/("final-readback-failure.json" if final else "worker-failure.json")
        if not path.exists():
            try:
                failure = {"pid":os.getpid(),"segment":n,"atUtc":c.now(),"errorType":type(exc).__name__,"detail":str(exc)[:4096]}
                if admission:
                    failure["entryAdmission"] = admission
                if checking_entry and entry is not None:
                    failure.update(entryResources=entry, runId=t["runId"], policySha256=policy_sha,
                                   ticket=c.binding(folder/("final-readback-ticket.json" if final else "ticket.json")))
                c.publish(path,c.encoded(failure),root)
            except Exception as secondary:
                exc.add_note("Could not write worker-failure metadata: "+str(secondary)[:400])
        raise


def numeric_command(ticket, folder):
    """Under the same guarded GPU Job, isolate replay and migration from formal accounting."""
    import torch
    from ai_painter.complete_world.native_stage0_formal_device import numeric_job
    from ai_painter.complete_world.native_stage0_numeric_v30 import numeric_session
    torch.set_num_threads(2)
    torch.set_num_interop_threads(2)
    monitor = constrain_stage0_job()
    loaded = _entry_headroom(folder, False)
    _verify_headroom(loaded)
    phase = ticket["phase"]
    try:
        def inspect():
            return {"peakJobBytes": monitor()["peakCommittedBytes"]}
        stage = {"replay-r4-direct": "replay-fixed"}.get(phase, phase)
        shared = {}
        with numeric_session(stage, folder):
            result = numeric_job(dict(ticket, phase=stage), folder, inspect, shared)
        if phase == "replay-r4-direct":
            import gc
            first = result
            c.need(first["added"] == {"D":1, "G":1}, "incomplete failure-state validation")
            gc.collect()
            torch.cuda.empty_cache()
            with numeric_session("replay-parent", folder):
                result = numeric_job(dict(ticket, phase="replay-parent", updateOffset=2), folder,
                                     inspect, shared)
            result["preFailure"] = first
            result["optimizerUpdates"] += first["optimizerUpdates"]
            for side in ("D","G"):
                result["added"][side] += first["added"][side]
        c.need(time.time() < c.timestamp(ticket["deadlineUtc"]) and not (folder.parent/"stop.json").exists(),
               "numeric job cancelled or expired")
        result.update(runId=c.RUN_ID, phase=phase, revision=ticket["revision"], pid=os.getpid(),
                      ticket=c.binding(folder/"ticket.json"), entry=loaded, finishedAtUtc=c.now())
        receipt = c.publish(folder/"result.json", c.encoded(result), folder)
        print("stage0-result " + receipt["sha256"], flush=True)
    except BaseException as error:
        c.publish(folder/"worker-failure.json", c.encoded({"phase": phase, "pid": os.getpid(),
                  "atUtc": c.now(), "errorType": type(error).__name__, "detail": str(error)[:4096]}), folder)
        raise


def run_registered_worker():
    import subprocess
    global qualification_token
    received = list(sys.argv[1:])
    isolated = len(sys.argv) == 5 and sys.argv[3].startswith("--numeric-v30=")
    if isolated:
        c.need(sys.argv[1:3] == ["--candidate", c.WORKER_ENTRY_RUN] and sys.argv[4] in c.NUMERIC_PHASES,
               "V30 isolated command")
        c.RUN_ID = c.WORKER_ENTRY_RUN
        c.POLICY = DEVICE_TRAINING_POLICIES[c.RUN_ID]
        c.RUN = c.NUMERIC_ROOT / sys.argv[4]
    if received == ["--candidate", c.WORKER_ENTRY_RUN, "--check-v30-1689"]:
        os.environ.update(CUDA_VISIBLE_DEVICES="", OMP_NUM_THREADS="1", MKL_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1")
        import psutil
        process = psutil.Process()
        process.cpu_affinity(process.cpu_affinity()[:1])
        c.RUN_ID = c.WORKER_ENTRY_RUN
        c.POLICY = DEVICE_TRAINING_POLICIES[c.RUN_ID]
        c.RUN = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / c.RUN_ID
        from ai_painter.complete_world.native_stage0_formal_device import check_v30_anchor
        print(c.encoded(check_v30_anchor()).decode("utf-8"), flush=True)
        return
    if len(sys.argv) == 6 and sys.argv[3].startswith("--v30-1699="):
        c.need(sys.argv[1:3] == ["--candidate", c.WORKER_ENTRY_RUN] and
               ((sys.argv[4] == "--segment" and sys.argv[5] in {str(n) for n in range(46,49)})
                or sys.argv[4:] == ["--verify-final","48"]), "invalid V30 1080 continuation")
        c.bind_numeric_recovery(sys.argv[3].split("=",1)[1], DEVICE_TRAINING_POLICIES[c.WORKER_ENTRY_RUN])
        del sys.argv[3]
    if len(sys.argv) == 6 and sys.argv[3].startswith("--v30-1689="):
        c.need(sys.argv[1:3] == ["--candidate", c.WORKER_ENTRY_RUN] and
               ((sys.argv[4] == "--segment" and sys.argv[5] in {str(n) for n in range(16, 49)})
                or sys.argv[4:] == ["--verify-final", "48"]), "invalid V30 360 continuation")
        c.bind_v30_recovery(sys.argv[3].split("=", 1)[1], DEVICE_TRAINING_POLICIES[c.WORKER_ENTRY_RUN])
        del sys.argv[3]
    if len(received) == 6 and received[:3] == ["--candidate", "stage0-native-256-support-structure-v30", "--qualify"]:
        qualification_token = tuple(received[-2:])
        del sys.argv[-2:]
        constrain_stage0_job()
    if len(sys.argv) == 6 and sys.argv[3].startswith("--v30-recovery="):
        c.need(sys.argv[1:3] == ["--candidate", c.WORKER_ENTRY_RUN]
               and sys.argv[4] in ("--segment", "--verify-final")
               and sys.argv[5].isdigit() and 2 <= int(sys.argv[5]) <= 48, "invalid V30 recovery")
        # The host verifies the signature and passes the exact digest inside the
        # independently checked native Job command below, before main().
        base = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / c.WORKER_ENTRY_RUN
        run = base / "continuations/owner-1683"
        opening = c.read(run / "opening.json")
        package = ROOT / ".runtime/ai-painter/controller-repair-reviews/world-baseline-001-module2-20261206/formal-resume-1683-v30/formal-dispatch.json"
        c.need(c.binding(package)["sha256"] == sys.argv[3].split("=", 1)[1], "V30 package command binding")
        permit = c.read(c.bound(opening["continuation"], package))["body"]
        c.need(permit["domain"] == "WORLD-BASELINE-001/PLAN-02-005/native-formal-recovery-v30"
               and permit["runId"] == c.WORKER_ENTRY_RUN and permit["root"] == run.relative_to(ROOT).as_posix()
               and permit["policy"] == c.binding(DEVICE_TRAINING_POLICIES[c.WORKER_ENTRY_RUN])
               and (permit["startPair"], permit["endPair"], permit["sealedSegments"]) == (24, 1152, 1),
               "V30 signed continuation identity")
        c.bound(permit["oldTerminal"], base / "terminal.json")
        c.bound(permit["oldSeal"], base / "segments/01/seal.json")
        c.bound(permit["checkpoint"], base / "segments/01/recovery.pt")
        budget = c.read(c.bound(opening["resourceLedger"], package.parent / "resource-ledger-v1.json"))
        c.need(budget == permit["budget"] and budget["execution"]["remainingD"] == budget["execution"]["remainingG"] == 1128
               and budget["execution"]["usableMs"] + budget["original"]["elapsedMs"] == 32400000
               and round(1000*(c.timestamp(opening["runDeadlineUtc"])-c.timestamp(opening["startedAtUtc"]))) == budget["execution"]["usableMs"],
               "V30 resource binding or cumulative deadline")
        c.CONTINUATION_BASE, c.RUN, c.CONTINUATION = base, run, permit
        del sys.argv[3]
    if len(sys.argv) == 6 and sys.argv[3] in ("--heartbeat-continuation", "--heartbeat-continuation=2"):
        c.need(sys.argv[2] == OUTPUT_TRAINING and sys.argv[4] in ("--segment", "--verify-final")
               and sys.argv[5].isdigit() and 5 <= int(sys.argv[5]) <= 48, "invalid continuation command")
        base = ROOT / ".runtime/ai-painter/native-stage0-formal-training" / OUTPUT_TRAINING
        clock_receipt = sys.argv[3].endswith("=2")
        run = base / "continuations" / ("clock-2" if clock_receipt else "heartbeat-1")
        opening = c.read(run / "opening.json")
        policy_path = HEARTBEAT_POLICY.with_name("native-stage0-v8-clock-continuation-v1.json") if clock_receipt else HEARTBEAT_POLICY
        permit = c.read(c.bound(opening["continuation"], policy_path))
        if clock_receipt:
            prior = c.read(c.bound(permit["previousContinuation"], base / "continuations/heartbeat-1/terminal.json"))
            c.need(prior["status"] == "failed_closed" and prior["sealedPairs"] == 96
                   and permit["repeatedAtMost"] == {"D": 11, "G": 10}, "clock continuation accounting")
        c.need(permit["runId"] == OUTPUT_TRAINING and permit["sealedSegments"] == 4
               and permit["startPair"] == 96 and permit["endPair"] == 1152 and permit["automaticRetries"] == 0
               and permit["policy"] == c.binding(OUTPUT_POLICY) and
               permit["runDeadlineUtc"] == opening["runDeadlineUtc"] == c.read(base / "opening.json")["runDeadlineUtc"],
               "continuation provenance or budget")
        c.bound(permit["oldTerminal"], base / "terminal.json")
        c.CONTINUATION_BASE, c.RUN, c.CONTINUATION = base, run, permit
        del sys.argv[3]
    if (len(sys.argv)<3 or sys.argv[1]!="--candidate" or sys.argv[2] not in (CLOCK_TRAINING, PRECISION_TRAINING, OUTPUT_TRAINING, CORRECTED_TRAINING, OWNED_SAMPLING, CORE_BALANCE, SOURCE_TRAINING, CLOCK_SOURCE, *GUIDE_SOURCES)
            or sys.argv[3:] == ["--qualify", "cpu"]):
        return main()
    allowed = len(sys.argv)==5 and (isolated or sys.argv[3] in ("--segment", "--verify-final") or
        sys.argv[3]=="--qualify" and sys.argv[4] in ("gpu-first24","gpu-last24","pair","restore"))
    c.need(allowed, "unexpected accelerator action")
    guard=c.read(c.ACTIVE)
    args=["-I","-B",str(Path(__file__).resolve()),*received]
    digest=hashlib.sha256(json.dumps(args,separators=(",",":")).encode()).hexdigest()
    c.need(guard["commandSha256"]==digest and guard["executableSha256"]==c.binding_external_python(),
           "card sampler requires its own retained Job")
    executable=Path(os.environ["SystemRoot"])/"System32"/"nvidia-smi.exe"
    card="GPU-48ef1a4c-5905-0ab2-bc2d-1f8ea9b1bbcd"
    arguments=[str(executable),"--id="+card,"--query-gpu=timestamp,uuid,memory.total,memory.used,memory.free,temperature.gpu",
               "--format=csv,noheader,nounits","--loop-ms=250" if sys.argv[2] in (CLOCK_SOURCE, *GUIDE_SOURCES) else "--loop-ms=500"]
    constrain_stage0_job()
    candidate=sys.argv[2]
    run=c.RUN if c.CONTINUATION is not None else ROOT/".runtime/ai-painter/native-stage0-formal-training"/candidate
    policy=c.binding(DEVICE_TRAINING_POLICIES[candidate])
    if isolated:
        folder = c.RUN
    elif sys.argv[3]=="--qualify":
        folder=qualification_root(run)/(sys.argv[4]+"-"+policy["sha256"])
    else:
        index=int(sys.argv[4])
        c.need(str(index)==sys.argv[4] and 1<=index<=48, "invalid card sampler segment")
        folder=run/"segments"/f"{index:02d}"
    final=sys.argv[3]=="--verify-final"
    ticket = c.numeric_ticket(sys.argv[4], sys.argv[3].split("=",1)[1], c.POLICY) if isolated else c.read(
        folder/("final-readback-ticket.json" if final else "ticket.json"))
    c.need(ticket["runId"]==candidate and ticket["ownerRunnerPid"]==guard["runnerPid"] and
           (ticket.get("policy")==policy if isolated or sys.argv[3]=="--qualify" else ticket.get("policySha256")==policy["sha256"]),
           "card sampler ticket mismatch")
    output=folder/("final-card.csv" if final else "card.csv")
    # The driver writes each measurement directly to the phase's exclusive file.
    # Both processes are under the original kill-on-close Job and the same CPU and RAM limits.
    with output.open("xb",buffering=0) as log, subprocess.Popen(
            arguments, stdin=subprocess.DEVNULL, stdout=log, stderr=sys.stderr,
            creationflags=subprocess.CREATE_NO_WINDOW) as sampler:
        try:
            if candidate in (OWNED_SAMPLING, CORE_BALANCE, SOURCE_TRAINING, CLOCK_SOURCE, *GUIDE_SOURCES):
                c.owned_card_stream = OwnedCardStream(output, log, sampler)
            result = numeric_command(ticket, folder) if isolated else main()
            c.need(sampler.poll() is None, "card sampler stopped during GPU execution")
            return result
        finally:
            if sampler.poll() is None:
                sampler.terminate()
            sampler.wait(timeout=4)


if __name__=="__main__":run_registered_worker()
