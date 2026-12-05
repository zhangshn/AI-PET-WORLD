"""CPU-only complete state codec. This module never grants checkpoint qualification.

The lifecycle must authenticate immutable package bytes and machine selection
evidence independently. Synthetic round trips are not training initialization.
"""
from __future__ import annotations
from copy import deepcopy
import io
import json
import torch
from ai_painter.complete_world.object_appearance_regime_input_cpu import require
from ai_painter.complete_world.object_appearance_regime_detail_weight_precision import (
    CAPABILITY, ARCHITECTURE, NUMERIC_RULE, validate_model_identity)
from ai_painter.complete_world.native_rgb_conditional_texture_cpu import build_conditional_texture_discriminator

SCHEMA = "detail-weight-complete-cpu-state-v1"
MAX_BYTES = 64 * 1024 * 1024
_KEYS = {"schema", "capability", "architecture", "numericRule", "bindings", "graph", "counts", "generator", "discriminator"}


def frozen_training_config():
    # Use the actual immutable execution plan rather than a second configuration.
    from painter_stage4_v21_full_train_exposure_probe import TRAINING
    return deepcopy(TRAINING)


def _counts(counts):
    require(type(counts) is dict and set(counts) == {"generator", "discriminator"}, "counts keys differ")
    require(all(type(v) is int and 0 <= v <= 2304 for v in counts.values()), "actual counts invalid")
    require(counts["generator"] <= counts["discriminator"], "G count exceeds completed D count")
    return dict(counts)


def _bindings(*, run_id, dataset_identity, synthetic, training_config):
    require(type(run_id) is str and bool(run_id.strip()), "Run binding missing")
    require(type(dataset_identity) is dict and bool(dataset_identity), "dataset binding missing")
    require(type(synthetic) is bool, "synthetic marker must be explicit")
    require(training_config == frozen_training_config(), "frozen training config differs")
    value = {"runId": run_id, "datasetIdentity": dataset_identity, "synthetic": synthetic,
             "trainingConfig": training_config}
    # JSON identity disallows NaN and custom object/pickle metadata.
    return json.loads(json.dumps(value, sort_keys=True, allow_nan=False))


def _graph(network):
    return [{"name": n, "shape": list(p.shape), "dtype": str(p.dtype)} for n, p in network.named_parameters()]


def _state(state, reference, label):
    require(type(state) is dict and list(state) == list(reference), label + " complete keys/order differ")
    result = {}
    for name, expected in reference.items():
        value = state[name]
        require(type(value) is torch.Tensor and value.device.type == "cpu" and not value.requires_grad
                and value.layout == torch.strided and value.shape == expected.shape and value.dtype == expected.dtype,
                label + " shape/dtype/CPU differs: " + name)
        require(bool(torch.isfinite(value).all()), label + " nonfinite: " + name)
        if name.endswith("identity"):
            require(torch.equal(value, expected), label + " numeric/regime identity differs: " + name)
        # Detach caller storage before either destination is mutated.
        result[name] = value.detach().clone()
    return result


def _critic(critic):
    require(all(p.device.type == "cpu" for p in critic.parameters()), "critic must be CPU")
    with torch.device("cpu"), torch.random.fork_rng(devices=[]):
        reference = build_conditional_texture_discriminator()
    require(type(critic) is type(reference) and _graph(critic) == _graph(reference), "critic graph differs")
    return reference.state_dict()


def _storage_identity(value):
    storage = value.untyped_storage()
    return (storage._cdata, storage.data_ptr(), storage.nbytes(), value.storage_offset(), tuple(value.stride()))


def _installation_snapshot(network):
    parameters, buffers = tuple(network.parameters()), tuple(network.buffers())
    modules = []
    persistence = []
    hidden = {}
    for module in network.modules():
        modules.append((module, module._modules.copy(), module._parameters.copy(),
                        module._buffers.copy(), module.training))
        flags = module._non_persistent_buffers_set
        persistence.append((module, flags, flags.copy()))
        # state_dict() omits these buffers. A detached view alone still observes
        # in-place hook writes. Keep one prior value for each original tensor.
        for name in flags:
            value = module._buffers.get(name)
            if value is not None and id(value) not in hidden:
                # Broadcast dimensions alias the same cells. Snapshot and restore
                # each cell once, retaining the original expanded buffer view.
                view = value.detach()
                if view.numel():
                    for dim in reversed(range(view.ndim)):
                        if view.stride(dim) == 0 and view.size(dim) > 1:
                            view = view.select(dim, 0)
                hidden[id(value)] = (view, view.clone())
    return {
        "parameters": parameters,
        "buffers": buffers,
        "modules": modules,
        "persistence": persistence,
        "hidden": tuple(hidden.values()),
        "data": [(value, value.detach(), _storage_identity(value)) for value in (*parameters, *buffers)],
        "gradients": [(value, value.requires_grad, value.grad, None if value.grad is None else value.grad.detach().clone())
                      for value in parameters],
    }


def _require_original_storage(network, snapshot):
    parameters = tuple(network.parameters())
    buffers = tuple(network.buffers())
    require(parameters and len(parameters) == len(snapshot["parameters"])
            and all(left is right for left, right in zip(parameters, snapshot["parameters"]))
            and len(buffers) == len(snapshot["buffers"])
            and all(left is right for left, right in zip(buffers, snapshot["buffers"])),
            "checkpoint replaced original G/D objects")
    require(all(_storage_identity(value) == identity for value, original, identity in snapshot["data"]),
            "checkpoint rebound original G/D storage")


def _restore_installation(network, snapshot):
    for module, children, parameters, buffers, training in snapshot["modules"]:
        module._modules, module._parameters, module._buffers, module.training = children, parameters, buffers, training
    for module, flags, original in snapshot["persistence"]:
        flags.clear()
        flags.update(original)
        module._non_persistent_buffers_set = flags
    with torch.no_grad():
        for value, original, _ in snapshot["data"]:
            value.data = original
        for value, previous in snapshot["hidden"]:
            value.copy_(previous)
        for value, needed, gradient, previous in snapshot["gradients"]:
            value.requires_grad_(needed)
            value.grad = gradient
            if gradient is not None:
                gradient.copy_(previous)
    _require_original_storage(network, snapshot)


def _require_installed_state(network, verified, label):
    """Loader success is not evidence: inspect every installed tensor byte."""
    installed = network.state_dict()
    require(list(installed) == list(verified), label + " installed complete keys/order differ")
    for name, expected in verified.items():
        actual = installed[name]
        require(type(actual) is torch.Tensor and actual.device.type == "cpu"
                and actual.layout == torch.strided and actual.shape == expected.shape and actual.dtype == expected.dtype,
                label + " installed shape/dtype/CPU differs: " + name)
        require(torch.equal(actual.detach().contiguous().reshape(-1).view(torch.uint8),
                            expected.contiguous().reshape(-1).view(torch.uint8)),
                label + " installed tensor differs: " + name)


def contiguous_checkpoint_state(state, reference, label):
    verified = _state(state, reference, label)
    require(all(type(value) is torch.Tensor and value.is_contiguous() for value in state.values()),
            label + " contiguous state required")
    return verified


def encode_network_pair(payload, model, critic, references, graph, maximum):
    generator_reference, critic_reference = references
    generator = {name: value.detach().cpu().clone() for name, value in model.state_dict().items()}
    discriminator = {name: value.detach().cpu().clone() for name, value in critic.state_dict().items()}
    payload.update(graph={"generator": graph(model), "discriminator": graph(critic)},
                   generator=contiguous_checkpoint_state(generator, generator_reference, "generator"),
                   discriminator=contiguous_checkpoint_state(discriminator, critic_reference, "discriminator"))
    buffer = io.BytesIO()
    torch.save(payload, buffer)
    require(buffer.tell() <= maximum, "checkpoint byte budget exhausted")
    return buffer.getvalue()


def install_network_pair(model, critic, generator_state, critic_state, validate_model):
    """Install both states or restore the original objects, storage, flags and bytes."""
    networks = (model, critic)
    targets = [dict(network.state_dict()) for network in networks]
    saved = [{name: value.detach().clone() for name, value in state.items()} for state in targets]
    snapshots = [_installation_snapshot(network) for network in networks]
    try:
        model.load_state_dict(generator_state, strict=True)
        critic.load_state_dict(critic_state, strict=True)
        for network, snapshot in zip(networks, snapshots):
            _require_original_storage(network, snapshot)
        validate_model(model)
        _require_installed_state(model, generator_state, "generator")
        _require_installed_state(critic, critic_state, "discriminator")
    except BaseException as primary:
        errors = []
        for label, network, target, previous, snapshot in zip(
                ("generator", "discriminator"), networks, targets, saved, snapshots):
            try:
                _restore_installation(network, snapshot)
                with torch.no_grad():
                    for name, value in target.items():
                        value.copy_(previous[name])
                _require_installed_state(network, previous, label + " rollback")
            except BaseException as secondary:
                errors.append(label + ": " + str(secondary))
        if errors:
            primary.secondary_checkpoint_restore_errors = errors
            if hasattr(primary, "add_note"):
                for error in errors:
                    primary.add_note("secondary checkpoint rollback failure: " + error)
        raise


_DISCRIMINATOR_SETTINGS = (
    "in_channels", "out_channels", "kernel_size", "stride", "padding", "dilation",
    "groups", "padding_mode", "num_groups", "num_channels", "eps", "inplace", "negative_slope",
)


def _typed_setting(value):
    if isinstance(value, (tuple, list)):
        return type(value), tuple(_typed_setting(item) for item in value)
    require(type(value) in (int, float, bool, str, type(None)), "invalid discriminator setting")
    return type(value), value


def discriminator_module_graph(network):
    layers = []
    for name, module in network.named_modules(remove_duplicate=False):
        settings = tuple(
            (key, _typed_setting(getattr(module, key)))
            for key in _DISCRIMINATOR_SETTINGS if hasattr(module, key)
        )
        layers.append((name, type(module), settings))
    return tuple(layers)


def ecology_reference_states(model, critic, *, validate, graph, generator_factory, critic_factory):
    validate(model)
    with torch.device("cpu"), torch.random.fork_rng(devices=[]):
        fresh = generator_factory(condition_channel_order=model.condition_channel_order)
        fresh_critic = critic_factory()
    require(graph(model) == graph(fresh), "generator full graph differs")
    require(type(critic) is type(fresh_critic) and graph(critic) == graph(fresh_critic),
            "discriminator full graph differs")
    require(discriminator_module_graph(critic) == discriminator_module_graph(fresh_critic),
            "discriminator module types/configuration differ")
    return fresh.state_dict(), fresh_critic.state_dict()


def encode_checkpoint(*, model, critic, counts, run_id, dataset_identity, synthetic, training_config):
    validate_model_identity(model)
    require(all(p.device.type == "cpu" for p in model.parameters()), "generator must be CPU")
    bindings = _bindings(run_id=run_id, dataset_identity=dataset_identity, synthetic=synthetic, training_config=training_config)
    return {"schema": SCHEMA, "capability": CAPABILITY, "architecture": ARCHITECTURE, "numericRule": NUMERIC_RULE,
            "bindings": bindings, "counts": _counts(counts),
            "graph": {"generator": _graph(model), "discriminator": _graph(critic)},
            "generator": _state(dict(model.state_dict()), model.state_dict(), "generator"),
            "discriminator": _state(dict(critic.state_dict()), _critic(critic), "discriminator")}


def decode_checkpoint(payload, *, model, critic, expected_counts, run_id, dataset_identity, synthetic, training_config):
    """Validate all metadata and both states before any writes; rollback late failure.

    Optimizer/RNG/lifecycle restoration is deliberately outside this model-state
    codec. A caller cannot turn a diagnostic payload into a valid envelope by
    supplying a verified flag; the exact schema accepts no such flags.
    """
    validate_model_identity(model)
    require(all(p.device.type == "cpu" for p in model.parameters()), "generator must be CPU")
    require(type(payload) is dict and set(payload) == _KEYS, "checkpoint schema/complete fields differ")
    require((payload["schema"], payload["capability"], payload["architecture"], payload["numericRule"]) ==
            (SCHEMA, CAPABILITY, ARCHITECTURE, NUMERIC_RULE), "checkpoint numeric identity differs")
    expected = _bindings(run_id=run_id, dataset_identity=dataset_identity, synthetic=synthetic, training_config=training_config)
    require(payload["bindings"] == expected, "Run/dataset/config binding differs")
    require(_counts(payload["counts"]) == _counts(expected_counts), "actual counts binding differs")
    require(payload["graph"] == {"generator": _graph(model), "discriminator": _graph(critic)}, "parameter graph differs")
    generator = _state(payload["generator"], model.state_dict(), "generator")
    discriminator = _state(payload["discriminator"], _critic(critic), "discriminator")
    install_network_pair(model, critic, generator, discriminator, validate_model_identity)
    return {"modelStateLoaded": True, "checkpointQualified": False, "synthetic": synthetic, "counts": dict(expected_counts)}


def serialize_checkpoint(payload):
    buffer = io.BytesIO()
    torch.save(payload, buffer)
    data = buffer.getvalue()
    require(len(data) <= MAX_BYTES, "checkpoint byte limit exceeded")
    return data


def deserialize_checkpoint(data):
    require(type(data) is bytes and 0 < len(data) <= MAX_BYTES, "checkpoint byte bound invalid")
    return torch.load(io.BytesIO(data), map_location="cpu", weights_only=True)
