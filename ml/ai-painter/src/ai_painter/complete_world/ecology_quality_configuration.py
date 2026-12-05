"""Configuration, selection and metadata for the two 12-epoch ecology quality checkpoints."""
from copy import deepcopy

from .checkpoint_metadata import _same_json, configuration_digest, exact_binding


def build_quality_configuration(candidate_binding, *, schema, capability, candidate_path,
                                specification_path, specification_sha):
    exact_binding(candidate_binding)
    if candidate_binding != {"path": candidate_path,
                             "sha256": "ec33965acc69ca6f2e2463a6552d6a560489a8e8d2d21c7de77a7153c7d04566"}:
        raise ValueError("quality source candidate differs")

    from . import stage4_v24_candidate_contract as original
    import painter_stage4_v21_full_train_exposure_probe as training_source

    return {
        "schema": schema, "capabilityVersion": capability,
        "sourceCandidate": dict(candidate_binding), "formalSpecification": {"path": specification_path, "sha256": specification_sha},
        "executionCeiling": {**original.RESOURCE_CEILING, "epochs": 12,
            "generatorOptimizerSteps": 576, "discriminatorOptimizerSteps": 576},
        "checkpointSelection": {**original.SELECTION_CONTRACT, "eligibleEpochs": [12]},
        "scope": {"resolution": [256, 192], "worldCount": 1,
            "subjectSampleId": original.SUBJECT_ID, "subjectSplit": "validation",
            "waterFactPresent": False, "buildingsRequired": False,
            "artificialRoadNetworkRequired": False, "personalityRequired": False,
            "formalStage4Qualification": False, "runtimePublication": False,
            "purpose": "single_bounded_quality_validation"},
        "dataUse": {"train": 48, "validation": 8, "challenge": 4, "regression": 4,
            "weightUpdatesFrom": ["train"], "checkpointSelectionFrom": ["validation"],
            "challengeAndRegressionContentRead": False, "sourceImageOrSplitMutation": False},
        "seed": 20260929, "gpuAdmissionSeconds": 600, "freshInitializationOnly": True,
        "historicalCheckpointMayInitialize": False, "automaticResumeAllowed": False,
        "optimizer": deepcopy(training_source.TRAINING["optimizer"]),
        "captureMiB": 64, "captureMetadataReserveBytes": 1048576, "terminalReserveBytes": 65536,
    }


def validate_quality_configuration(configuration, expected_configuration):
    if type(configuration) is not dict or "sourceCandidate" not in configuration:
        raise ValueError("quality configuration required")
    if not _same_json(configuration, expected_configuration(configuration["sourceCandidate"])):
        raise ValueError("normative quality configuration differs")


def validate_quality_selection(run_id, epoch, selection, counts, validate_rank):
    fields = {"epoch", "worstApplicableObjectCorrelation", "meanValidationRgbMae",
              "applicableImageCounts", "rank", "qualificationGranted", "checkpointPromotionEligible"}
    if type(selection) is not dict or set(selection) != fields:
        raise ValueError("complete checkpoint selection fields differ")
    validate_rank(selection, eligible_epochs=(12,))
    valid = (
        type(epoch) is int and epoch == 12
        and type(selection["epoch"]) is int and selection["epoch"] == epoch
        and _same_json(selection["rank"], [selection["worstApplicableObjectCorrelation"],
                                           -selection["meanValidationRgbMae"], -epoch])
        and type(counts) is dict and set(counts) == {"generator", "discriminator"}
        and all(type(value) is int for value in counts.values())
        and counts == {"generator": epoch * 48, "discriminator": epoch * 48}
        and type(run_id) is str and bool(run_id.strip())
    )
    if not valid:
        raise ValueError("normative epoch/rank/actual counts/Run differs")


def build_quality_metadata(configuration, run_id, package_binding, dataset_binding, epoch,
                           selection, counts, program_bindings, plan_binding, *,
                           schema, capability, architecture, numeric_rule):
    exact_binding(package_binding)
    exact_binding(dataset_binding)
    exact_binding(plan_binding)
    if not plan_binding["path"].endswith("/quality-plan.json"):
        raise ValueError("quality plan identity required")
    if type(program_bindings) is not dict or not 1 <= len(program_bindings) <= 256:
        raise ValueError("quality source roles required")
    for binding in program_bindings.values():
        exact_binding(binding)
    return {
        "schema": schema, "capabilityVersion": capability, "architecture": architecture, "numericRule": numeric_rule,
        "configuration": deepcopy(configuration), "configurationSha256": configuration_digest(configuration),
        "runId": run_id, "executionPackage": dict(package_binding), "datasetManifest": dict(dataset_binding),
        "epoch": epoch, "selection": deepcopy(selection), "counts": dict(counts),
        "programBindings": deepcopy(program_bindings), "planBinding": dict(plan_binding),
        "automaticResumeAllowed": False, "checkpointQualified": False,
    }
