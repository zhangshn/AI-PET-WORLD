"""Independent 12-epoch quality checkpoint identity with strict CPU rollback.

The 2700-second source configuration remains frozen. A future execution adapter
must authenticate any resource successor separately. No optimizer/RNG resume,
source qualification, production registration or automatic retry is provided.
"""
from copy import deepcopy
import hashlib
import io
import json
from ai_painter.complete_world.ecology_quality_configuration import (
    build_quality_configuration, build_quality_metadata,
    validate_quality_configuration, validate_quality_selection,
)
from ai_painter.complete_world.checkpoint_metadata import (
    exact_binding, _json_bytes, _same_json, configuration_digest,
    checkpoint_parameter_graph as _graph,
)

CAPABILITY = "stage4_mvp256_dry_factorized_ecology_quality_v1"
SCHEMA = "ecology-regime-quality-checkpoint-v1"
CONFIGURATION_SCHEMA = "ecology-regime-quality-configuration-v1"
CANDIDATE_PATH = "data/ai-painter/system-governance/stage4-mvp256-dry-v24-closed-loop-candidate-v1.json"
SPEC_PATH = "docs/game-world-generation/AI_PAINTER_FORMAL_IMPLEMENTATION_SPEC.md"
SPEC_SHA = "41c000f8b0dff28184bd1ccd0d584d10916824ad61f85054aae110dc71d42a51"
MAX_BYTES = 64 * 1024 * 1024


def require(value, message):
    if not value:
        raise ValueError(message)


def components():
    import torch
    from ai_painter.complete_world import detail_weight_checkpoint_codec as strict
    from ai_painter.complete_world.object_ecology_regime_conditioned import (
        validate_model_identity, ARCHITECTURE, NUMERIC_RULE,
    )
    # Only the predecessor's pure state helpers are reused, never its bindings.
    return torch, strict, validate_model_identity, ARCHITECTURE, NUMERIC_RULE


def expected_configuration(candidate_binding):
    return build_quality_configuration(
        candidate_binding, schema=CONFIGURATION_SCHEMA, capability=CAPABILITY,
        candidate_path=CANDIDATE_PATH, specification_path=SPEC_PATH, specification_sha=SPEC_SHA,
    )


def derive_configuration(reader, candidate_binding, specification_binding):
    from ai_painter.complete_world import stage4_v24_candidate_contract as original
    expected = expected_configuration(candidate_binding)
    require(_same_json(specification_binding, expected["formalSpecification"]), "quality formal binding differs")
    raw = reader.read(specification_binding)
    require(type(raw) is bytes and hashlib.sha256(raw).hexdigest() == SPEC_SHA
        and b"AI-PAINTER-SPEC-1.58" in raw and b"9.6.40" in raw, "quality formal bytes differ")
    candidate_raw = reader.read(candidate_binding)
    require(type(candidate_raw) is bytes and hashlib.sha256(candidate_raw).hexdigest() == candidate_binding["sha256"],
        "quality candidate bytes differ")
    original.validate_candidate_contract(json.loads(candidate_raw))
    validate_configuration(expected)
    reader.unchanged()
    return expected


def validate_configuration(configuration):
    validate_quality_configuration(configuration, expected_configuration)


def validate_selection(configuration, run_id, epoch, selection, counts):
    import ecology_quality_ranking_v1 as original
    validate_configuration(configuration)
    validate_quality_selection(run_id, epoch, selection, counts, original._validated_rank)


def _references(model, critic):
    _, strict, validate, _, _ = components()
    from ai_painter.complete_world.object_ecology_regime_conditioned import (
        build_fresh_object_ecology_regime_conditioned,
    )
    from ai_painter.complete_world.native_rgb_conditional_texture_cpu import (
        build_conditional_texture_discriminator,
    )
    return strict.ecology_reference_states(
        model, critic, validate=validate, graph=_graph,
        generator_factory=build_fresh_object_ecology_regime_conditioned,
        critic_factory=build_conditional_texture_discriminator,
    )


def _state(state, reference, label):
    _, strict, _, _, _ = components()
    return strict.contiguous_checkpoint_state(state, reference, label)


def _metadata(configuration, run_id, package_binding, dataset_binding, epoch, selection, counts, program_bindings, plan_binding):
    _, _, _, architecture, numeric = components()
    validate_selection(configuration, run_id, epoch, selection, counts)
    return build_quality_metadata(
        configuration, run_id, package_binding, dataset_binding, epoch, selection, counts,
        program_bindings, plan_binding, schema=SCHEMA, capability=CAPABILITY,
        architecture=architecture, numeric_rule=numeric,
    )


def encode(model, critic, *, configuration, run_id, package_binding, dataset_binding, epoch, selection, counts, program_bindings, plan_binding):
    _, strict, _, _, _ = components()
    payload = _metadata(configuration, run_id, package_binding, dataset_binding, epoch, selection, counts, program_bindings, plan_binding)
    return strict.encode_network_pair(payload, model, critic, _references(model, critic), _graph, MAX_BYTES)


def reload(raw, *, model, critic, configuration, run_id, package_binding, dataset_binding, epoch, selection, counts, program_bindings, plan_binding):
    """Preflight both complete states, install strictly, verify bytes or rollback."""
    torch, strict, validate, _, _ = components()
    expected = _metadata(configuration, run_id, package_binding, dataset_binding, epoch, selection, counts, program_bindings, plan_binding)
    require(type(raw) is bytes and 0 < len(raw) <= MAX_BYTES, "checkpoint source byte bound invalid")
    require(all(value.device.type == "cpu" for network in (model, critic)
                for value in (*network.parameters(), *network.buffers())),
            "strict reload destinations must be CPU")
    validate(model)
    payload = torch.load(io.BytesIO(raw), map_location="cpu", weights_only=True)
    require(type(payload) is dict and set(payload) == set(expected) | {"generator", "discriminator", "graph"}
            and _same_json({key: payload[key] for key in expected}, expected),
            "checkpoint source/Run/config/counts binding differs")
    g_reference, d_reference = _references(model, critic)
    require(_same_json(payload["graph"], {"generator": _graph(model), "discriminator": _graph(critic)}),
            "checkpoint graph differs")
    gs = _state(payload["generator"], g_reference, "generator")
    ds = _state(payload["discriminator"], d_reference, "discriminator")
    strict.install_network_pair(model, critic, gs, ds, validate)
    return {"modelStateLoaded": True, "automaticResumeAllowed": False, "checkpointQualified": False}
