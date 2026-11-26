"""Shared checkpoint metadata encoding; no model or execution authority."""
import hashlib
import json


def exact_binding(value):
    if not (type(value) is dict and set(value) == {"path", "sha256"}
            and type(value["path"]) is str and bool(value["path"])
            and "\\" not in value["path"] and ":" not in value["path"]
            and all(part not in ("", ".", "..") for part in value["path"].split("/"))
            and type(value["sha256"]) is str and len(value["sha256"]) == 64
            and all(c in "0123456789abcdef" for c in value["sha256"])):
        raise ValueError("exact immutable checkpoint binding required")
    return value


def _json_bytes(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()


def _same_json(actual, expected):
    # Plain equality accepts True == 1 and 1152.0 == 1152; identities must not.
    try:
        return _json_bytes(actual) == _json_bytes(expected)
    except (TypeError, ValueError):
        return False


def configuration_digest(configuration):
    return hashlib.sha256(_json_bytes(configuration)).hexdigest()


def checkpoint_parameter_graph(network):
    named = tuple(network.named_parameters(remove_duplicate=False))
    if (len({id(parameter) for _, parameter in named}) != len(named)
            or len({parameter.untyped_storage().data_ptr() for _, parameter in named}) != len(named)):
        raise ValueError("checkpoint parameter aliases differ")
    return [
        {"name": name, "shape": list(parameter.shape), "dtype": str(parameter.dtype)}
        for name, parameter in named
    ]
