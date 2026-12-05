# NS-003 independent identity adapter; inherited pure algorithms, no old qualification.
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
import re
import zipfile

CAPABILITY = "stage4_mvp256_dry_factorized_ecology_decode1_weight_precision_quality_v1"
SCHEMA = "ecology-decode1-weight-quality-checkpoint-v1"
CONFIGURATION_SCHEMA = "ecology-decode1-weight-quality-configuration-v1"
CANDIDATE_PATH = "data/ai-painter/system-governance/stage4-mvp256-dry-v24-closed-loop-candidate-v1.json"
SPEC_PATH = "docs/game-world-generation/AI_PAINTER_FORMAL_IMPLEMENTATION_SPEC.md"
SPEC_SHA = "a88d93514264f8b6c24bcc5f60e87189ba8df1f9f13848030fb0ee9e2ace35cc"
MAX_BYTES = 64 * 1024 * 1024


def require(value, message):
    if not value:
        raise ValueError(message)


def components():
    import torch
    from ai_painter.complete_world import detail_weight_checkpoint_codec as strict
    from ai_painter.complete_world.object_ecology_decode1_weight_precision_v1 import (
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
        and b"AI-PAINTER-SPEC-1.59" in raw and b"9.6.42" in raw, "quality formal bytes differ")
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
    from ai_painter.complete_world.object_ecology_decode1_weight_precision_v1 import (
        build_fresh_object_ecology_decode1_weight_precision,
    )
    from ai_painter.complete_world.native_rgb_conditional_texture_cpu import (
        build_conditional_texture_discriminator,
    )
    return strict.ecology_reference_states(
        model, critic, validate=validate, graph=_graph,
        generator_factory=build_fresh_object_ecology_decode1_weight_precision,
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
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        entries = archive.infolist()
        require(len(entries) <= 2048 and len({entry.filename for entry in entries}) == len(entries), "checkpoint ZIP duplicate/member budget")
        require(sum(entry.file_size for entry in entries) <= MAX_BYTES and all(entry.compress_type == zipfile.ZIP_STORED
            and not entry.flag_bits & 1 and re.fullmatch(r"archive/(?:data/[0-9]+|data\.pkl|byteorder|version|\.data/serialization_id|\.format_version|\.storage_alignment)", entry.filename)
            and (not entry.filename.endswith("data.pkl") or entry.file_size <= 2097152) for entry in entries),
            "checkpoint unsafe/compressed/oversized ZIP")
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


def _storage_identity(value):
    from ai_painter.complete_world import detail_weight_checkpoint_codec as strict
    return strict._storage_identity(value)


def _installation_snapshot(network):
    from ai_painter.complete_world import detail_weight_checkpoint_codec as strict
    return strict._installation_snapshot(network)


def _require_original_storage(network, snapshot):
    from ai_painter.complete_world import detail_weight_checkpoint_codec as strict
    return strict._require_original_storage(network, snapshot)


def _restore_installation(network, snapshot):
    from ai_painter.complete_world import detail_weight_checkpoint_codec as strict
    return strict._restore_installation(network, snapshot)
