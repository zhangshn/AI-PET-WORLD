"""Frozen V24 candidate contract data and validation; no execution or model imports."""
from collections.abc import Mapping, Sequence


def require(condition, message):
    if not condition:
        raise ValueError(message)


CAPABILITY = "stage4_mvp256_dry_v24_closed_loop_candidate_v1"


CANDIDATE_SCHEMA = "stage4-mvp256-dry-v24-closed-loop-candidate-v1"


CANDIDATE_PATH = (
    "data/ai-painter/system-governance/"
    "stage4-mvp256-dry-v24-closed-loop-candidate-v1.json"
)


SUBJECT_ID = "ai-cold-start-v7-v7-capacity-slot-189-bamboo-grove-v2"


RESOURCE_CEILING = {
    "trainingAttempts": 1,
    "automaticRetries": 0,
    "epochs": 48,
    "generatorOptimizerSteps": 2304,
    "discriminatorOptimizerSteps": 2304,
    "maxWallSeconds": 2700,
    "maxGpuMemoryFraction": 0.7,
    "maximumTemperatureC": 85,
    "minimumFreeVramMiB": 2048,
    "minimumFreeDiskMiB": 2048,
    "maxOutputMiB": 128,
    "cpuThreads": 2,
}


SELECTION_CONTRACT = {
    "eligibleEpochs": [24, 36, 48],
    "validationRowsPerEligibleEpoch": 8,
    "firstCriterion":
        "maximum_worst_applicable_object_class_masked_luminance_correlation",
    "secondCriterion": "minimum_mean_validation_rgb_mae",
    "thirdCriterion": "earliest_epoch",
    "allFourNaturalObjectClassesMustHaveValidationCoverage": True,
    "validationMayUpdateWeights": False,
    "selectedCheckpointMustReloadExactly": True,
    "historicalV24CheckpointMayInitializeTraining": False,
}


def validate_candidate_contract(candidate):
    """Validate the frozen CPU candidate without granting execution."""
    require(isinstance(candidate, Mapping), "candidate contract missing")
    require(candidate.get("schemaVersion") == CANDIDATE_SCHEMA
            and candidate.get("capabilityVersion") == CAPABILITY
            and candidate.get("status") == "cpu_candidate_not_execution_qualified",
            "candidate identity or inactive status differs")
    scope = candidate.get("scope", {})
    require(scope.get("resolution") == [256, 192]
            and scope.get("worldCount") == 1
            and scope.get("subjectSampleId") == SUBJECT_ID
            and scope.get("subjectSplit") == "validation"
            and scope.get("waterFactPresent") is False
            and scope.get("formalStage4Qualification") is False
            and scope.get("runtimePublication") is False,
            "single dry-world scope differs")
    data_use = candidate.get("dataUse", {})
    require(data_use == {
        "train": 48, "validation": 8, "challenge": 4, "regression": 4,
        "weightUpdatesFrom": ["train"],
        "checkpointSelectionFrom": ["validation"],
        "challengeAndRegressionContentRead": False,
        "sourceImageOrSplitMutation": False,
    }, "candidate split boundary differs")
    require(candidate.get("executionCeiling") == RESOURCE_CEILING,
            "candidate resource ceiling differs")
    require(candidate.get("checkpointSelection") == SELECTION_CONTRACT,
            "candidate checkpoint-selection rule differs")
    activation = candidate.get("activation", {})
    require(activation == {
        "cpuPreflightAllowed": True,
        "gpuQualificationAllowed": False,
        "trainingAllowed": False,
        "reviewExecutionAllowed": False,
        "checkpointPromotionAllowed": False,
        "formalStageAdvancementAllowed": False,
        "runtimePublicationAllowed": False,
    }, "inactive candidate activation boundary differs")
    require(candidate.get("historicalV24")
            == "diagnostic_predecessor_only_not_parent_checkpoint_or_qualification",
            "historical V24 boundary differs")
    bindings = candidate.get("frozenBindings")
    require(isinstance(bindings, Mapping)
            and set(bindings) == {"dryScope", "sourcePolicy", "datasetManifest",
                                  "trainSplit", "validationSplit", "numericReview",
                                  "detailReview"},
            "candidate frozen bindings differ")
    for name, binding in bindings.items():
        require(isinstance(binding, Mapping) and set(binding) == {"path", "sha256"}
                and isinstance(binding["path"], str) and binding["path"]
                and isinstance(binding["sha256"], str)
                and len(binding["sha256"]) == 64
                and all(character in "0123456789abcdef"
                        for character in binding["sha256"]),
                "invalid frozen binding: " + name)
    return candidate


TRAIN_ROWS = 48
VALIDATION_ROWS = 8


def validate_training_samples(train_samples, validation_samples):
    require(isinstance(train_samples, Sequence) and len(train_samples) == TRAIN_ROWS
            and isinstance(validation_samples, Sequence)
            and len(validation_samples) == VALIDATION_ROWS,
            "frozen 48 train and 8 validation samples required")
    for split, samples in (("train", train_samples),
                           ("validation", validation_samples)):
        ids = []
        for sample in samples:
            require(isinstance(sample, Mapping) and sample.get("split") == split
                    and isinstance(sample.get("sampleId"), str)
                    and sample["sampleId"], "cross-split or unidentified sample")
            ids.append(sample["sampleId"])
        require(len(set(ids)) == len(ids), "duplicate sample identity: " + split)
