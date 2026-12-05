# TD-TRAIN-ENTRY-01-PY: independent terrain-detail identity, inherited frozen algorithms.
"""Own 1.69 quality24 same-package full48 GPU gate, zero optimizer updates."""
import argparse
from copy import deepcopy
import hashlib
import json
import math
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).absolute().parents[3]
sys.path.insert(0, str(ROOT / "ml/ai-painter/scripts"))
import painter_stage4_object_support_structure_quality_worker_v1 as worker
# Only the bounded event counter is reused, never the predecessor's run/gate.
class Calls:
    LIMITS = {"forward": 48, "generator": 240, "discriminator": 48}
    def __init__(self):
        self.counts = {key + suffix: 0 for key in self.LIMITS for suffix in ("Attempted", "Completed")}
        self.window = {}
    def begin(self):
        self.window = {key: self.counts[key + "Attempted"] + (5 if key == "generator" else 1) for key in self.LIMITS}
    def event(self, stage, kind, _gradients):
        worker.require(stage in ("attempt", "complete") and kind in self.LIMITS, "GPU event differs")
        key = kind + ("Attempted" if stage == "attempt" else "Completed")
        value = self.counts[key] + 1
        worker.require(value <= min(self.LIMITS[kind], self.window[kind]), "GPU call ceiling exhausted")
        if stage == "complete":
            worker.require(value <= self.counts[kind + "Attempted"], "GPU completed without attempt")
        self.counts[key] = value


def _heartbeat_error_metadata(error):
    """Bound only observational metadata; never replace the original exception."""
    value = getattr(error, "heartbeat_read", None)
    if type(value) is not dict or value.get("schema") != "ecology-heartbeat-read-error-v1":
        return None
    text = lambda v, limit: v[:limit] if type(v) is str else None
    integer = lambda v: v if type(v) is int else None
    elapsed = value.get("elapsedMilliseconds")
    return {"schema": value["schema"], "logicalPath": text(value.get("logicalPath"), 4096),
        "physicalPath": text(value.get("physicalPath"), 4096), "attempts": integer(value.get("attempts")),
        "elapsedMilliseconds": elapsed if type(elapsed) in (int, float) and math.isfinite(elapsed) else None,
        "operation": text(value.get("operation"), 64),
        "reasons": [{"attempt": integer(row.get("attempt")), "operation": text(row.get("operation"), 64),
            "reason": text(row.get("reason"), 64), "errno": integer(row.get("errno")),
            "winerror": integer(row.get("winerror"))} for row in value.get("reasons", [])[:3] if type(row) is dict]
            if type(value.get("reasons")) is list else []}


def run(package_binding, *, root=ROOT):
    started = time.monotonic()
    context = worker.authenticate_live(package_binding, root=root, phase=None)
    reader, plan = context.reader, context.plan
    route=worker.auth.execution_route(plan["capabilityVersion"])
    torch,profile,shared=worker.runtime_for_plan(plan)
    torch.set_num_threads(2)
    worker.write(root, plan["outputRoot"] + "/gpu-consumed.json",
        {"executionPackage": package_binding, "capabilityVersion": route.capability,
         "attempt": 1, "automaticRetries": 0})
    calls, cases, attempted_sample = Calls(), [], None
    try:
        train, order = worker.load_samples(reader, plan)
        def model_setup():
            model,critic=profile.fresh_networks(order)
            state={"generator":shared.v24.core.cpu.state_hash(model),"discriminator":shared.v24.core.cpu.state_hash(critic)}
            metadata=worker.auth.read_json(reader,plan["modelBinding"])
            worker.require(worker.auth.same_json(state,metadata["initialState"]),"own fresh GPU candidate differs from bound CPU identity")
            return model,critic,state
        model,critic,cpu_state=model_setup()
        worker.require(time.monotonic() - started < plan["configuration"]["gpuAdmissionSeconds"], "GPU setup deadline exhausted")
        def cuda_setup():
            worker.require(torch.cuda.is_available() and torch.cuda.is_bf16_supported(),"CUDA BF16 unavailable")
            torch.cuda.set_per_process_memory_fraction(.7)
            torch.cuda.set_device(0)
            model.to("cuda:0");critic.to("cuda:0")
            state={"generator":shared.v24.core.cpu.state_hash(model),"discriminator":shared.v24.core.cpu.state_hash(critic)}
            worker.require(worker.auth.same_json(state,cpu_state),"device transfer changed own state")
            return state
        initial=cuda_setup()
        resource = worker.ResourceGuard(package_binding, plan,
            root=root, started=started, gpu_gate=True)
        for sample in train:
            resource()
            calls.begin()
            attempted_sample = {"sampleId": sample["sampleId"]}
            proof = profile.zero_update_probe(model, critic, sample, order, resource,
                event=calls.event, failure_evidence=attempted_sample)
            worker.require(proof.get("passed") is True
                and all(p.grad is None for network in (model, critic) for p in network.parameters()),
                "own GPU probe changed gradient state")
            cases.append({"sampleId": sample["sampleId"], "passed": True, "proof": proof})
        final = {"generator": shared.v24.core.cpu.state_hash(model),
                 "discriminator": shared.v24.core.cpu.state_hash(critic)}
        expected = {key + suffix: limit for key, limit in Calls.LIMITS.items()
                    for suffix in ("Attempted", "Completed")}
        worker.require(worker.auth.same_json(initial, final) and len(cases) == 48
            and worker.auth.same_json(calls.counts, expected), "complete own GPU counts/state differ")
        reader.unchanged()
        resource()
        return worker.write(root, plan["outputRoot"] + "/gpu-gate.json", {
            "schema": worker.GPU_SCHEMA, "status": "passed", "capabilityVersion": route.capability,
            "executionProfile": route.profile, "executionPackage": package_binding,
            "runId": plan["runId"], "packageId": plan["packageId"],
            "programBindings": plan["programBindings"], "actualCounts": calls.counts, "cases": cases,
            "initialState": initial, "finalState": final, "initialCpuState": cpu_state,
            "deviceIdentity": resource.device_identity,
            "optimizerSteps": 0, "checkpointLoaded": False, "checkpointWritten": False,
            "elapsedSeconds": time.monotonic() - started,
            "formalStage4QualificationAllowed": False, "runtimePublicationAllowed": False})
    except BaseException as error:
        try:
            worker.write(root, plan["outputRoot"] + "/gpu-failure.json", {
                "schema": worker.GPU_SCHEMA, "status": "failed_closed",
                "capabilityVersion": route.capability, "executionPackage": package_binding,
                "runId": plan["runId"], "packageId": plan["packageId"],
                "originalError": {"type": type(error).__name__, "message": str(error)[:4096],
                    "errno": getattr(error, "errno", None), "winerror": getattr(error, "winerror", None),
                    "heartbeatRead": _heartbeat_error_metadata(error)},
                "actualCounts": calls.counts, "completedCases": len(cases),
                "attemptedSample": attempted_sample, "optimizerSteps": 0, "automaticRetries": 0,
                "formalStage4QualificationAllowed": False, "runtimePublicationAllowed": False}, terminal=True)
        except BaseException as other:
            error.secondary_evidence_error = str(other)[:2048]
        raise


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--package", required=True)
    parser.add_argument("--sha256", required=True)
    args = parser.parse_args()
    print(json.dumps(run({"path": args.package, "sha256": args.sha256})))
