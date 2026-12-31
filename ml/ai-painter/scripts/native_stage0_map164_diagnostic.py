"""One authenticated V30 generator observation. No training, selection or release."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[3]
SAMPLE = "mvp64-slot164-objects-v5-20261020"
RUN = "stage0-native-256-support-structure-v30"
POLICY = "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v30.json"
POLICY_SHA = "a90387a6e57d5c6efa97c0f396cdaa0fabdad053794707f703016a476ab6050d"
TASK_SHA = "cdf10c30b0a7687a8c2a6d4c1164f5bf5e43c83d1f5adca9ac077b9be6e6a6ad"
REGION_SHA = "5304a9413ebbf33a5acaace32a54a1a70944fd88bbefdd05badf4a36a5de3124"


def need(ok, message):
    if not ok:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def bound(ref):
    # Roots of this closed reference tree are compiled into the signed worker.
    data = (ROOT / ref["path"]).read_bytes()
    need(sha(data) == ref["sha256"], "map164 source digest")
    return data


def metadata(path, digest):
    return json.loads(bound({"path": path, "sha256": digest}))


def generator_digest(model):
    # Same state_hash as the formal CPU reconstruction receipt.
    digest = hashlib.sha256()
    for key, tensor in model.state_dict().items():
        digest.update(canonical([key, str(tensor.dtype), list(tensor.shape)]))
        digest.update(tensor.detach().contiguous().numpy().tobytes())
    return digest.hexdigest()


def fixed_inputs(policy, np, torch, Image):
    from ai_painter.complete_world.object_appearance_regime_input_cpu import encode_season
    from ai_painter.complete_world.object_ecology_regime_input_cpu import encode_ecology
    from ai_painter.complete_world.native_rgb_structured_object_cpu_v17 import validate_bound_object_views

    manifest = json.loads(bound(policy["sourceRelease"]))
    train = json.loads(bound(policy["trainMembership"]))
    operands = json.loads(bound(policy["sourceOperands"]))
    need(train["split"] == "train" and train["sampleIds"] == operands["historicalTrainOrder"]
         and len(train["sampleIds"]) == 48 and train["sampleIds"].count(SAMPLE) == 1, "train membership")
    row, = [x for x in operands["inputs"] if x["id"] == SAMPLE]
    pack = json.loads(bound(row["pack"]))
    task = metadata(pack["sourceBindings"]["taskPackagePath"], TASK_SHA)
    sources = task["sourceBindings"]
    region = metadata(sources["realEarthRegionSourcePackagePath"], REGION_SHA)
    provenance = region["sourceProvenance"]
    snapshot = metadata(sources["seasonSnapshotPath"], sources["seasonSnapshotSha256"])
    metadata(sources["regionalProfilePath"], sources["regionalProfileSha256"])
    metadata(provenance["sourceRegistryPath"], provenance["sourceRegistrySha256"])
    ecology = pack["categoricalConditions"]["ecologyPlan"]
    need(pack["worldId"] == task["worldId"] and pack["tick"] == task["tick"]
         and ecology == task["directorPlan"]["singleMapEcologyPlan"]
         and ecology["season"] == snapshot["environment"]["season"]
         and region["packageSha256"] == sources["realEarthRegionSourcePackageSha256"], "environment")
    order = manifest["identityPayload"]["channelOrder"]
    continuous = manifest["identityPayload"]["continuousChannelIds"]
    need(len(order) == 23 and order == [x["id"] for x in pack["channels"]], "channel order")
    layers = []
    for ch in pack["channels"]:
        method = Image.Resampling.BILINEAR if ch["id"] in continuous else Image.Resampling.NEAREST
        with Image.open(io.BytesIO(bound(ch))) as im:
            need(im.format == "PNG" and im.mode == "L" and im.size == (1024, 768), "channel format")
            layers.append(np.array(im.resize((256, 192), method), dtype=np.uint8))
    channels = torch.from_numpy(np.stack(layers)).float().div(255)
    table = pack["objectInstanceTable"]
    validate_bound_object_views(channels, table, order)
    season, biome = encode_season(ecology["season"]), encode_ecology(ecology["landscapeType"])
    hashes = {key: sha(tensor.contiguous().numpy().tobytes()) for key, tensor in (
        ("conditions", channels), ("appearance_regime", season), ("ecology_regime", biome))}
    hashes["instanceTableSha256"] = sha(json.dumps(table, sort_keys=True).encode())
    need({**hashes, "image": row["input"]["image"]} == row["input"], "formal operands")
    return order, channels, table, season, biome, layers, hashes, row


def observe(np, labels, target, pred, value):
    # All measurements use the actual native instance mask, never a fitted box.
    mask = labels == value
    ys, xs = np.nonzero(mask)
    need(len(xs) > 0, "missing map164 instance")
    x, y = int(np.clip(round((xs.min()+xs.max())/2)-16, 0, 224)), int(np.clip(round((ys.min()+ys.max())/2)-16, 0, 160))
    neighbours = np.pad(mask, 1)
    core = mask & neighbours[:-2, 1:-1] & neighbours[2:, 1:-1] & neighbours[1:-1, 2:] & neighbours[1:-1, :-2]
    edge = mask & ~core
    luma = np.array([0.2126, 0.7152, 0.0722])
    t, p = target @ luma, pred @ luma

    def corr(a, b):
        if a.size < 16 or min(a.std(), b.std()) <= 1e-8:
            return None
        return float(np.corrcoef(a, b)[0, 1])

    def interior(arr):
        return np.concatenate([np.diff(arr, axis=1)[core[:, 1:] & core[:, :-1]],
                               np.diff(arr, axis=0)[core[1:, :] & core[:-1, :]]])

    def amplitude(a):
        return float(np.sqrt(np.mean(a*a))) if a.size >= 16 else None

    def direction(a, b):
        # Centered gradient at the boundary. A large response alone is not alignment.
        u, v = (np.stack(np.gradient(z), axis=-1)[edge] for z in (a, b))
        norm = np.linalg.norm(u, axis=1)*np.linalg.norm(v, axis=1)
        strong = norm > 1e-8
        if strong.sum() < 16:
            return None
        return float(np.mean(np.sum(u[strong]*v[strong], axis=1)/norm[strong]))

    dt, dp = interior(t), interior(p)
    valid = core.sum() >= 16
    return {"id": f"{value:03d}", "box": [x, y, 32, 32],
            "bodySites": int(mask.sum()), "edgeSites": int(edge.sum()), "internalSites": int(core.sum()),
            "internalPairs": int(dt.size), "mae": float(np.abs(target[mask]-pred[mask]).mean()) if mask.sum() >= 16 else None,
            "contour": corr(t[edge], p[edge]), "direction": direction(t, p),
            "luma": float(p[core].mean()) if valid else None, "targetLuma": float(t[core].mean()) if valid else None,
            "contrast": float(p[core].std()) if valid else None, "targetContrast": float(t[core].std()) if valid else None,
            "amplitude": amplitude(dp) if valid else None, "targetAmplitude": amplitude(dt) if valid else None,
            "detail": corr(dt, dp) if valid else None}


def context_metrics(np, order, layers, labels, table, error, objects):
    # Same native masks and RGB MAE as the object observations. Neighbours are
    # instances intersecting each displayed 32x32 window. No new review gate.
    def region(mask):
        count = int(mask.sum())
        return {"sites": count, "mae": float(error[mask].mean()) if count >= 16 else None}

    terrain = {name: region(layer > 0) for name, layer in zip(order, layers)
               if name.startswith("terrain_")}
    adjacent = {}
    for obj in objects:
        x, y, w, h = obj["box"]
        adjacent[obj["id"]] = [f"{int(k):03d}" for k in np.unique(labels[y:y+h, x:x+w])
                               if k and k != int(obj["id"])]
    retained = {f'{item["value"]:03d}': region(labels == item["value"]) for item in table
                if item["value"] not in (2, 36, 38)}
    return {"terrain": terrain, "adjacent": adjacent, "retained": retained, "minimumSites": 16}


def main():
    started = time.monotonic_ns()
    need(os.environ.get("CUDA_VISIBLE_DEVICES") in ("", "-1"), "expected CPU isolation")
    sys.path[:0] = [str(ROOT/"ml/ai-painter"/p) for p in ("scripts", "src", ".venv/Lib/site-packages")]
    import numpy as np
    from PIL import Image
    import torch
    torch.set_num_threads(1)
    torch.set_num_interop_threads(1)
    import torch._dynamo  # initialize import-time directory checks before the forward boundary
    from ai_painter.complete_world.native_stage_geometry_v1 import NativeStageGeometry
    from ai_painter.complete_world.terrain_ecology_native_recomputed_stage_v1 import build_fresh_terrain_ecology_native_recomputed_stage

    policy = metadata(POLICY, POLICY_SHA)
    size = int(os.environ["V30_CHECKPOINT_BYTES"])
    need(0 < size <= 36*1024**2, "checkpoint size")
    raw = sys.stdin.buffer.read(size)
    digest = sha(raw)
    need(len(raw) == size and digest == os.environ["V30_CHECKPOINT_SHA256"], "checkpoint identity")
    checkpoint = torch.load(io.BytesIO(raw), map_location="cpu", weights_only=True)
    del raw
    pair = checkpoint["counts"]["generator"]
    line = checkpoint["lineage"]
    need(checkpoint["schema"] == "native-stage0-device-resume-v1" and type(pair) is int
         and line["numericRevision"] == os.environ["V30_NUMERIC_REVISION"] == "v30-numeric-r4"
         and 1104 <= pair <= 1152 and pair == int(os.environ["V30_PAIR"]) and pair % 24 == 0 and checkpoint["counts"]["discriminator"] == pair
         and line["stage"] == 0 and line["seed"] == 20260929 and line["runId"] == RUN
         and line["model"] == policy["model"] and line["policySha256"] == POLICY_SHA
         and line["dataset"] == policy["sourceRelease"] and line["trainMembership"] == policy["trainMembership"]
         and len(checkpoint["models"]) == 2, "checkpoint origin")
    state = checkpoint["models"][0]
    del checkpoint
    order, channels, table, season, biome, layers, hashes, row = fixed_inputs(policy, np, torch, Image)
    labels = layers[order.index("object_instance")]
    with torch.device("cpu"):
        torch.random.default_generator.manual_seed(20260929)
        model = build_fresh_terrain_ecology_native_recomputed_stage(
            geometry=NativeStageGeometry(0), condition_channel_order=order, capability=policy["model"])
    model.load_state_dict(state, strict=True)
    del state
    model.eval()
    model_sha = generator_digest(model)
    need(not torch.cuda.is_initialized() and not any(m.training for m in model.modules()), "CPU eval required")
    need(model_sha == os.environ["V30_GENERATOR_SHA256"], "generator identity")
    with torch.no_grad():
        # No diagnostic forward without a durable one-use intent at the host.
        print("V30_READY_FORWARD", file=sys.stderr, flush=True)
        need(sys.stdin.buffer.read(1) == b"1", "forward not admitted")
        print("V30_BEGIN_FORWARD", file=sys.stderr, flush=True)
        begin = time.monotonic_ns()
        result, ev = model(channels[None], table, appearance_regime=season, ecology_regime=biome, return_evidence=True)
        forward_ms = (time.monotonic_ns()-begin)/1e6
    calls = ev["nativeExecutionCalls"]
    need(calls["logicalGeneratorAttempts"] == calls["logicalGeneratorCompleted"] == 1
         and not torch.cuda.is_initialized() and generator_digest(model) == model_sha
         and result.device.type == "cpu" and tuple(result.shape) == (1, 3, 192, 256)
         and result.dtype == torch.float32 and not result.requires_grad
         and torch.isfinite(result).all() and result.min() >= 0 and result.max() <= 1, "inference evidence")
    pred = result[0].permute(1, 2, 0).contiguous().numpy()
    # Only now read the target. Neither the generator nor its sample ever receives RGB.
    with Image.open(io.BytesIO(bound(row["image"]))) as im:
        need(im.format == "PNG" and im.mode == "RGB" and im.size == (1024, 768), "target format")
        original = np.array(im.resize((256, 192), Image.Resampling.LANCZOS))
    target = original.astype(np.float32)/255
    need(sha(target.transpose(2, 0, 1).tobytes()) == row["input"]["image"], "target tensor")
    error = np.abs(target-pred).mean(axis=-1)
    colors = np.array([[16, 24, 49], [27, 186, 188], [248, 212, 84], [239, 85, 60], [150, 10, 82]])
    heat = np.stack([np.interp(error, [0, .1, .25, .5, 1], c) for c in colors.T], axis=2)

    def png(rgb):
        stream = io.BytesIO()
        Image.fromarray(np.rint(rgb).astype(np.uint8)).save(stream, format="PNG")
        return base64.b64encode(stream.getvalue()).decode("ascii")

    output = {"pair": pair, "numericRevision": line["numericRevision"], "sampleId": SAMPLE, "inputSha256": sha(canonical(hashes)), "operands": hashes,
              "conditionSha256": hashes["conditions"], "modelSha256": model_sha, "checkpointSha256": digest,
              "target": png(original), "prediction": png(pred*255), "heat": png(heat), "mae": float(error.mean()),
              "generatorForwards": calls["logicalGeneratorCompleted"], "forwardMs": forward_ms,
              "objects": [observe(np, labels, target, pred, k) for k in (2, 36, 38)]}
    output["context"] = context_metrics(np, order, layers, labels, table, error, output["objects"])
    output["elapsedMs"] = (time.monotonic_ns()-started)/1e6
    print(json.dumps(output, allow_nan=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
