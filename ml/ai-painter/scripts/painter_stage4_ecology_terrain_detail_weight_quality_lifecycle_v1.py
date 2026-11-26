# TD-TRAIN-ENTRY-01-PY: independent terrain-detail identity, inherited frozen algorithms.
"""Independent quality24 lifecycle: midpoint observation, one final selection.

This is not a production entry point. The supervisor must independently bind and
authenticate the final program, execution package and own CPU/GPU evidence.
"""
from copy import deepcopy
from contextlib import contextmanager
import hashlib
import random
import torch
import painter_stage4_ecology_terrain_detail_weight_training_profile_v1 as profile
import painter_stage4_v21_full_train_exposure_probe as core
from ai_painter.complete_world.state_restoration import preserve_torch_rng_and_mode
from ai_painter.complete_world.stage4_v24_candidate_contract import validate_training_samples
from ai_painter.complete_world.native_rgb_structured_object_objective_cpu_v17 import (
    OBJECT_CHANNELS, original_object_class_spatial_loss,
)
import ecology_quality_ranking_v1 as ranking
from ai_painter.complete_world.object_ecology_terrain_detail_weight_precision_v1 import validate_model_identity
from ai_painter.complete_world.ecology_terrain_detail_weight_checkpoint_v1 import CAPABILITY
from ai_painter.complete_world.object_ecology_regime_input_cpu import require
from ai_painter.complete_world.state_restoration import restore_state_callbacks

TERMINAL_SCHEMA = "ecology-terrain-detail-weight-quality-lifecycle-terminal-v1"


def checkpoint_components():
    from ai_painter.complete_world import ecology_terrain_detail_weight_checkpoint_v1 as checkpoint
    return checkpoint


def validation_epoch(model, samples, order, *, epoch):
    """Existing ranking and metrics; only the two-code forward is new."""
    validate_model_identity(model)
    require(len(samples) == 8 and len({s["sampleId"] for s in samples}) == 8,
            "complete eight validation samples required")
    rows = []
    before = core.cpu.state_hash(model)
    with preserve_torch_rng_and_mode(model), torch.no_grad():
        model.eval()
        for sample in samples:
            require(sample["split"] == "validation", "selection requires validation")
            device = next(model.parameters()).device
            bound = {**sample, "conditions": sample["conditions"].to(device), "image": sample["image"].to(device)}
            predicted = profile.sample_forward(model, bound)
            _, values = original_object_class_spatial_loss(predicted, bound, order, split="validation")
            rows.append({"sampleId": sample["sampleId"], "split": "validation", "epoch": epoch,
                "fullRgbMae": float((predicted[0] - bound["image"]).abs().mean()),
                "objectCorrelations": {role: None if values.get(role) is None else float(values[role])
                                       for role in OBJECT_CHANNELS}})
    require(before == core.cpu.state_hash(model), "validation mutated model")
    return ranking.rank_validation_epoch(rows, [s["sampleId"] for s in samples], epoch=epoch, eligible_epochs=(12, 24)), rows


@contextmanager
def observation_scope(model, critic):
    """Observations cannot advance optimization RNG, modes, state or gradients."""
    python_rng, numpy_rng = random.getstate(), profile.np.random.get_state()
    networks = (model, critic)
    state = tuple(core.cpu.state_hash(network) for network in networks)
    gradients = [(parameter, parameter.grad, None if parameter.grad is None else parameter.grad._version,
        parameter.requires_grad) for network in networks for parameter in network.parameters()]
    primary = None
    try:
        with preserve_torch_rng_and_mode(model), preserve_torch_rng_and_mode(critic), torch.no_grad():
            yield
        require(state == tuple(core.cpu.state_hash(network) for network in networks), "observation mutated G/D state")
        require(all(parameter.grad is gradient and parameter.requires_grad == needed and
            (gradient is None or gradient._version == version) for parameter, gradient, version, needed in gradients),
            "observation mutated G/D gradients")
    except BaseException as error:
        primary = error
        raise
    finally:
        restore_state_callbacks([
            ("python_rng", lambda: random.setstate(python_rng)),
            ("numpy_rng", lambda: profile.np.random.set_state(numpy_rng)),
        ], primary=primary)


def training_loop(*, model, critic, train, validation, order, configuration, package_binding,
                  plan, plan_binding, resource, checkpoint_sink, progress_sink,
                  capture_sink=None, context_for_sample=None,
                  pair_runner=None, validation_runner=None, checkpoint_encoder=None,
                  checkpoint_reloader=None, network_factory=None, optimizer_factory=None, observation_sink=None):
    """Frozen 24x48 schedule through explicit, testable dependencies.

    Hooks support isolated simulated tests, not permissions or source eligibility.
    The final factory is explicitly the ecology factory, never the old default.
    """
    checkpoint = checkpoint_components()
    checkpoint.validate_configuration(configuration)
    validate_model_identity(model)
    require(plan.get("capabilityVersion") == CAPABILITY
            and plan.get("configuration") == configuration
            and type(plan.get("runId")) is str and bool(plan["runId"])
            and type(plan.get("packageId")) is str and plan["packageId"] != plan["runId"],
            "lifecycle plan/configuration identity differs")
    checkpoint.exact_binding(package_binding)
    checkpoint.exact_binding(plan_binding)
    checkpoint.exact_binding(plan["modelBinding"])
    checkpoint.exact_binding(plan["datasetManifest"])
    require(tuple(order) == tuple(model.condition_channel_order), "lifecycle condition order differs")
    validate_training_samples(train, validation)
    pair_runner = pair_runner or profile.perform_pair
    validation_runner = validation_runner or validation_epoch
    checkpoint_encoder = checkpoint_encoder or checkpoint.encode
    checkpoint_reloader = checkpoint_reloader or checkpoint.reload
    network_factory = network_factory or profile.fresh_networks
    counts = {"generator": 0, "discriminator": 0}
    records = []; epoch_observations = []; selected = None; completed_epochs = 0
    optimizer = configuration["optimizer"]
    require(optimizer == core.TRAINING["optimizer"], "optimizer formula differs")
    args = dict(lr=.0001, betas=(.9, .999), eps=1e-8, weight_decay=.01, foreach=False, fused=False)
    optimizer_factory = optimizer_factory or torch.optim.AdamW
    current = position = None
    try:
        go = optimizer_factory(model.parameters(), **args)
        do = optimizer_factory(critic.parameters(), **args)
        for epoch in range(1, 25):
            indices = list(range(48))
            random.Random(configuration["seed"] + epoch).shuffle(indices)
            for ordinal, index in enumerate(indices):
                current = train[index]
                position = {"epoch": epoch, "zeroBasedEpochPosition": ordinal,
                    "trainIndex": index, "sampleId": current["sampleId"]}
                resource()
                ledger = {"sampleId": train[index]["sampleId"], "generator": 0, "discriminator": 0}
                pair_runner(model, critic, train[index], order, go, do, counts, ledger, resource, None, update_limit=1152)
                require(ledger == {"sampleId": train[index]["sampleId"], "generator": 1, "discriminator": 1},
                        "actual pair ledger differs")
                progress_sink(epoch, dict(counts), deepcopy(selected), completed_epochs=completed_epochs)
            require(counts == {"generator": epoch * 48, "discriminator": epoch * 48}, "actual epoch counts differ")
            completed_epochs = epoch
            if epoch == 12:
                resource()
                with observation_scope(model, critic):
                    metrics, observations = validation_runner(model, validation, order, epoch=epoch)
                actual_metrics = ranking.rank_validation_epoch(observations, [sample["sampleId"] for sample in validation],
                    epoch=12, eligible_epochs=(12,))
                require(checkpoint._same_json(metrics, actual_metrics), "midpoint validation metrics/rows differ")
                observation = {"epoch": 12, "validation": deepcopy(observations), "metrics": deepcopy(metrics),
                    "checkpointSelectionEligible": False, "weightUpdates": 0,
                    "capabilityVersion": CAPABILITY, "modelCapabilityVersion": profile.MODEL_CAPABILITY,
                    "runId": plan["runId"], "packageId": plan["packageId"],
                    "executionPackage": deepcopy(package_binding), "planBinding": deepcopy(plan_binding),
                    "modelBinding": deepcopy(plan["modelBinding"]), "datasetManifest": deepcopy(plan["datasetManifest"]),
                    "configurationSha256": checkpoint.configuration_digest(configuration), "optimizerSteps": dict(counts)}
                epoch_observations.append(observation)
                if observation_sink is not None:
                    with observation_scope(model, critic):
                        observation_binding = observation_sink(12, deepcopy(observation))
                    checkpoint.exact_binding(observation_binding)
                    observation["artifact"] = observation_binding
                resource()
            if epoch == 24:
                resource()
                with observation_scope(model, critic):
                    selection, observations = validation_runner(model, validation, order, epoch=epoch)
                checkpoint.validate_selection(configuration, plan["runId"], epoch, selection, counts)
                raw = checkpoint_encoder(model, critic, configuration=configuration, run_id=plan["runId"],
                    package_binding=package_binding, dataset_binding=plan["datasetManifest"],
                    epoch=epoch, selection=selection, counts=dict(counts),
                    program_bindings=plan["programBindings"], plan_binding=plan_binding)
                binding = checkpoint_sink(epoch, raw)
                checkpoint.exact_binding(binding)
                require(binding["sha256"] == hashlib.sha256(raw).hexdigest(), "checkpoint sink SHA differs")
                record = {"epoch": epoch, "selection": deepcopy(selection), "validation": observations,
                          "checkpoint": binding, "counts": dict(counts)}
                records.append(record)
                if ranking.prefer_checkpoint(selection, None if selected is None else selected["selection"], eligible_epochs=(24,)):
                    selected = record
            progress_sink(epoch, dict(counts), deepcopy(selected), completed_epochs=completed_epochs)
        require(selected is not None and len(records) == 1, "fixed selected checkpoint missing")
        resource()
        cpu_model, cpu_critic = network_factory(order)
        validate_model_identity(cpu_model)
        raw = checkpoint_sink(None, selected["checkpoint"])
        require(type(raw) is bytes and hashlib.sha256(raw).hexdigest() == selected["checkpoint"]["sha256"],
                "selected checkpoint changed before reload")
        checkpoint_reloader(raw, model=cpu_model, critic=cpu_critic, configuration=configuration,
            run_id=plan["runId"], package_binding=package_binding, dataset_binding=plan["datasetManifest"],
            epoch=selected["epoch"], selection=selected["selection"], counts=selected["counts"],
            program_bindings=plan["programBindings"], plan_binding=plan_binding)
        resource()
        return {"schema": TERMINAL_SCHEMA, "status": "training_completed_review_pending",
            "capabilityVersion": CAPABILITY, "executionPackage": package_binding,
            "runId": plan["runId"], "packageId": plan["packageId"], "completedEpochs": completed_epochs,
            "executionState": "completed", "optimizerSteps": dict(counts),
            "optimizerStepsGenerator": counts["generator"], "optimizerStepsDiscriminator": counts["discriminator"],
            "checkpoints": records, "selectedCheckpointRecord": selected, "epochObservations": epoch_observations,
            "checkpointReloadVerified": True, "captureStatus": "capture_not_triggered", "captureReceipt": None, "challengeContentRead": False, "regressionContentRead": False,
            "checkpointPromotable": False, "formalStage4QualificationAllowed": False,
            "runtimePublicationAllowed": False, "productionExecutionAuthenticated": False}
    except BaseException as error:
        error.actual_optimizer_counts = dict(counts)
        error.partial_checkpoint_records = records
        error.epoch_observations = deepcopy(epoch_observations)
        error.completed_epochs = completed_epochs
        error.failure_position = position
        from ai_painter.complete_world.ecology_regime_gradient_failure_capture import primary_error
        try:
            require(capture_sink is not None and context_for_sample is not None, "capture sink/context unavailable")
            context = context_for_sample(current, position)
            require(type(context) is dict, "capture context must be a dictionary")
            receipt = capture_sink(error, model=model, critic=critic,
                context={**context, "failurePosition": position, "optimizerSteps": dict(counts)})
            error.ecology_failure_capture_receipt = receipt
        except BaseException as secondary:
            error.ecology_failure_capture_receipt = {"status": "capture_incomplete",
                "primaryError": primary_error(error), "secondaryCaptureFailure": primary_error(secondary)}
        raise
