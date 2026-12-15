"""Run one already charged, CPU-only continuation forecast for the isolated service."""
import datetime
import hashlib
import io
import json
import os
import sqlite3
import struct
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
CPU_CONTRACT = "data/ai-painter/system-governance/sakaerat-weather-continuation-cpu-v6.json"
CPU_SHA = "b523206a940445f682ec2eca7631287d7ceb1dcc80e93fd103e25eced9f3e107"


def require(condition, message):
    if not condition:
        raise ValueError("weather_continuation_" + message)


def checked(ref):
    raw = (ROOT / ref["path"]).read_bytes()
    require(hashlib.sha256(raw).hexdigest() == ref["sha256"], "binding " + ref["path"])
    return raw


def load(ref):
    return json.loads(checked(ref))


def main():
    require(len(sys.argv) == 3 and sys.argv[1] in tuple(map(str, range(31, 38))), "window")
    day = int(sys.argv[1])
    cpu = load({"path": CPU_CONTRACT, "sha256": CPU_SHA})
    folder = (ROOT / cpu["committedResult"]["path"]).parent / "service-smoke"
    step = folder / str(day)
    config = load({"path": str(folder / "contract.json"), "sha256": sys.argv[2]})
    require(config["scope"] == "qualification" and config["productionWrites"] == 0, "scope")
    require((ROOT / config["worker"]["path"]).resolve() == Path(__file__).resolve(), "worker identity")
    checked(config["worker"])
    req = json.loads((step / "reservation.json").read_bytes())
    require(req["contract"] == sys.argv[2] and req["day"] == day and time.time()*1000 < req["until"], "reservation")
    inp = load(req["input"])
    require(inp["identity"] == cpu["identity"] and inp["before"]["tick"] == day - 1, "world")
    db = sqlite3.connect((folder / "accounting.sqlite").resolve().as_uri()+"?mode=ro", uri=True)
    try:
        row = db.execute("SELECT contract,input,before_file,settled FROM tail WHERE day=?", (day,)).fetchone()
        require(row == (sys.argv[2], req["input"]["sha256"], inp["before"]["fileSha256"], None), "charged slot")
    finally:
        db.close()
    guard_root = (ROOT / ".runtime/ai-painter/owned-worker-guards").resolve()
    guard = json.loads((guard_root / "active.json").read_bytes())
    started = guard_root / (guard["identity"] + "-started.json")
    require(started == Path(guard["startedEvidence"]).resolve() and guard["runnerPid"] == req["pid"], "supervisor")
    until = time.monotonic()+2
    while not started.exists() and time.monotonic() < until:
        time.sleep(.02)
    owner = json.loads(started.read_bytes())
    require(owner["identity"] == guard["identity"] and owner["ownerIdentity"]["pid"] == os.getppid(), "native owner")
    model = load(cpu["model"])
    require(model["interpreter"]["sha256"] == guard["executableSha256"], "interpreter")
    for ref in model["programs"]:
        checked(ref)
    weights, anomaly, calibration = [checked(ref) for ref in model["weights"]]
    anomaly, calibration = json.loads(anomaly), json.loads(calibration)
    require([calibration["parent"],calibration["anomalyWeights"]] == model["weights"][:2], "parameters")
    require(inp["fieldOrder"] == cpu["fieldOrder"] and inp["units"] == cpu["units"], "features")
    require([r["tick"] for r in inp["history"]] == list(range(day-7,day)), "seven days")
    rows = [r["values"] for r in inp["history"]]
    digest = hashlib.sha256(b"".join(struct.pack("<4d",*row) for row in rows)).hexdigest()
    require(digest == inp["historyValueSha256"], "history hash")
    target = datetime.date.fromisoformat(cpu["originalCutoffUtc"][:10]) + datetime.timedelta(days=day-1)
    require(inp["interval"]["logicalStartUtc"][:10] == target.isoformat(), "logical date")
    cache = step / "torch-cache"
    require(os.environ.get("CUDA_VISIBLE_DEVICES") == "" and Path(os.environ["TORCHINDUCTOR_CACHE_DIR"]).resolve() == cache.resolve() and not any(cache.iterdir()), "CPU cache")
    with (step / "claimed.json").open("x", encoding="ascii") as f:
        json.dump({"day":day,"pid":os.getpid(),"input":req["input"]["sha256"],"contract":sys.argv[2]}, f)
        f.flush()
        os.fsync(f.fileno())

    # After these exact inputs are loaded, inference only needs installed code and stdout.
    protected = [(ROOT / n).resolve() for n in (".runtime", "data")]
    def restrict_io(event, args):
        if event.startswith(("socket.", "subprocess.", "os.exec", "os.spawn", "os.posix_spawn")) or event in ("os.system","os.remove","os.rmdir","os.rename","os.link","os.symlink","os.truncate","os.chmod","os.chdir","os.utime","os.startfile"):
            raise PermissionError("qualification process")
        if event == "os.mkdir" and Path(args[0]).resolve() != cache.resolve():
            raise PermissionError("private cache only")
        if event == "open" and isinstance(args[0],(str,bytes,os.PathLike)):
            dest = Path(os.fsdecode(args[0])).resolve()
            flags = args[2] if isinstance(args[2],int) else 0
            if flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND) or any(dest == p or p in dest.parents for p in protected):
                raise PermissionError("closed model inputs")
    sys.addaudithook(restrict_io)
    sys.path[:0] = [str(ROOT/"ml/ai-painter/scripts"),str(ROOT/"ml/ai-painter/.venv/Lib/site-packages")]
    from world_weather_first_step_worker import constrain_process
    observe = constrain_process({"cpuThreadsMaximum":2,"maxCommittedMemoryMiB":1536})
    from world_weather_shared_model_pair import load_pair
    from world_weather_temperature_gain import apply_temperature_gain
    humidity, _ = load_pair()
    torch = humidity.pilot.configure_torch()
    require(torch.get_num_threads() == torch.get_num_interop_threads() == 2 and not torch.cuda.is_initialized(), "CPU")
    checkpoint = torch.load(io.BytesIO(weights), map_location="cpu", weights_only=True)
    require(time.time()*1000 < req["until"], "expired slot")
    with torch.inference_mode():
        raw = humidity.predict(checkpoint["model"],torch.tensor([rows],dtype=torch.float64,device="cpu"))[0].tolist()
    values = apply_temperature_gain(raw,target.strftime("%Y%m%d"),rows,anomaly,calibration["gain"])
    print(json.dumps({"pid":os.getpid(),"day":day,"inputSha256":req["input"]["sha256"],"historyValueSha256":digest,
                      "raw":raw,"values":values,"job":observe(),"forwards":1,"training":0,"cuda":torch.cuda.is_initialized()},allow_nan=False))


if __name__ == "__main__":
    main()
