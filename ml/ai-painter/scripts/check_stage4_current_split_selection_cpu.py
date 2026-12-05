"""Verify an inactive Stage4 CPU subject against actual selected dataset tensors."""
import argparse
import json
from pathlib import Path

import torch

from ai_painter.complete_world.split_release import (
    SplitReleaseDataset, bound_json, canonical_bytes, digest, read_bound,
)
from ai_painter.complete_world.split_training import state_hash
from ai_painter_stage4_semantic_transport_v2_trainer_support import (
    build_stage4_semantic_transport_v2_cpu_inactive_config,
)
from stage4_split_isolated_smoke import selected_indices


def verify(root, binding):
    component = bound_json(root, binding)
    if component["schemaVersion"] != "ai-painter-stage4-split-isolated-smoke-contract-v2":
        raise ValueError("Unsupported split component definition")
    if component["qualification"]["trainingAllowed"] or component["qualification"]["capabilityReleased"]:
        raise ValueError("Expected an inactive component")
    read_bound(root, component["baseConfig"])
    config = build_stage4_semantic_transport_v2_cpu_inactive_config(root)
    if digest(canonical_bytes(config)) != component["derivedCpuConfigSha256"]:
        raise ValueError("Derived CPU configuration differs from the registered selection")
    samples = []
    for split in ("train", "validation"):
        dataset = SplitReleaseDataset(root, component["datasetManifest"], split, (256, 192))
        selection = component["selections"][split]
        if (dataset.manifest["datasetReleaseIdentity"] != component["datasetReleaseIdentity"]
                or selection["splitFile"] != dataset.manifest["splits"][split]):
            raise ValueError(f"Dataset or {split} membership binding differs")
        indices = selected_indices(dataset, selection["sampleIds"], split)
        rows = [dataset.rows[i] for i in indices]
        if len(indices) != 1 or digest(canonical_bytes(rows)) != selection["rowsSha256"]:
            raise ValueError(f"Expected the registered single {split} row")
        sample = dataset[indices[0]]
        if sample["sampleId"] != rows[0]["sampleId"] or sample["split"] != split:
            raise ValueError(f"Loaded {split} sample identity differs")
        for field, channels in (("image", 3), ("conditions", 23)):
            tensor = sample[field]
            if (tensor.device.type != "cpu" or tuple(tensor.shape) != (channels, 192, 256)
                    or not torch.isfinite(tensor).all() or tensor.min() < 0 or tensor.max() > 1):
                raise ValueError(f"Invalid {split} {field} tensor")
        samples.append({
            "split": split,
            "sampleId": sample["sampleId"],
            "datasetSelectionSha256": dataset.selection_sha256,
            "imageTensorSha256": state_hash(sample["image"]),
            "conditionsTensorSha256": state_hash(sample["conditions"]),
        })
    if samples[0]["sampleId"] == samples[1]["sampleId"]:
        raise ValueError("Train and validation selections overlap")
    return {"sourceContract": binding, "samples": samples, "derivedCpuConfigSha256": component["derivedCpuConfigSha256"]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--contract", required=True)
    parser.add_argument("--sha256", required=True)
    args = parser.parse_args()
    torch.set_num_threads(1)
    print(json.dumps(verify(Path.cwd(), {"path": args.contract, "sha256": args.sha256}), allow_nan=False))
