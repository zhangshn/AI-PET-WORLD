"""Opt-in train research. Canonical, target-free 2-D transport at both native scales.

The existing renderer and its state schema remain untouched. The candidate context
keeps the original terrain path and per-instance encodings. Only the resulting
object field and its logit composition are replaced, explicitly, for the B arm.
"""
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import replace

import numpy as np
import torch
from torch.nn import functional as F

from . import hd_joint_local as hd
from .native_rgb_complete_support_partition_v23_cpu import (
    ROLES, TYPED_ROLES, complete_typed_support_partition,
)
from .native_rgb_structured_object_cpu_v17 import (
    OBJECT_DEPENDENT_GROUND_CHANNELS, OBJECT_KINDS, TERRAIN_ROLES,
)
from .native_rgb_structured_object_v18_cpu import coordinate_free_views
from .native_stage_geometry_v1 import NativeStageGeometry
from .object_feature_aggregation_v26_v2_cpu import (
    deterministic_index_add_backend, validate_bound_object_views,
)
from .object_instance_supervision_cpu import ROLE_BY_KIND, SUPPORT_RADIUS
from .terrain_ecology_native_recomputed_stage_v1 import terrain_contrast_basis


def _overlap(a, b):
    """Two half-open world rectangles to matching raster indices."""
    x, y, w, h = a
    u, v, m, n = b
    left, top = max(x, u), max(y, v)
    right, bottom = min(x+w, u+m), min(y+h, v+n)
    if left >= right or top >= bottom:
        return None
    def span(i, j):
        return np.s_[top-j:bottom-j, left-i:right-i]
    return span(x, y), span(u, v)


def _sample(axis, query, step):
    # Two-point interpolation along one axis, in original physical units.
    return np.maximum(1 - np.abs(query[:, None]-axis[None, :])/step, 0)


def _radial_taper(xy):
    def ramp(t):
        t = np.clip(t, 0., 1.)
        return t*t*(3-2*t)
    return ramp((1-xy[0]**2)/.68)*ramp((1-xy[1]**2)/.68)


def _intrinsic_taper(record):
    """Instance-only statistics. Never used for opacity or permission."""
    view = record["view"]
    step, top = record["step"], record["top_edge"]
    left, y, width, height = record["rect"]
    _, local = _overlap((0, 0, 1024//step, 768//step), record["rect"])
    src = view.support_mask.detach().bool().cpu().numpy()[0]
    own = np.pad(src, ((height-width, 0), (0, 0)))
    xy = record["xy"]
    if view.kind == "tree":
        yy = (np.arange(height, dtype=np.float32)+y+.5)*step
        own |= (np.abs(xy[0]) < 1) & (xy[1] > -1) & (yy[:, None] < top)
    result = np.zeros_like(xy[0])
    result[local] = (_radial_taper(xy)*own)[local]
    return result


def _planes(view, row, step, native, core, occupied):
    """Stretch context toward the crown. Keep an independent ordered core path.

    Object positions are pixel-edge coordinates from the table, in native units.
    Query pixel centers are (index+.5)*step. The extra half-patch above a tree
    is allocated before clipping to the map. Thus an edge crop never moves a
    center or changes relative distances. No threshold on footprint width.
    """
    p = 128 // step
    extra = p//2 if view.kind == "tree" else 0
    left, top = view.left, view.top-extra
    rect = (left, top, p, p+extra)
    on_map, local = _overlap((0, 0, occupied.shape[1], occupied.shape[0]), rect)
    f = row["footprint"]
    a, b = f["width"]/2, f["height"]/2
    cx, cy = f["x"]+a, f["y"]+b
    # Allow for the half-pixel quantization of a 4:1 footprint on the low grid.
    radius = 4*SUPPORT_RADIUS[view.role]
    rx, ry = a+radius+2, b+radius+2
    up = max(ry, min(120., b+5*a)) if extra else ry
    xx = (np.arange(p, dtype=np.float32)+left+.5)*step
    yy = (np.arange(p+extra, dtype=np.float32)+top+.5)*step
    dx, dy = xx-cx, yy-cy
    u, v = dx/rx, dy/np.where(dy < 0, up, ry)
    xy = np.stack(np.broadcast_arrays(u[None, :], v[:, None]))
    allowed = np.pad(native, ((extra, 0), (0, 0)))
    if extra:
        air = (np.abs(xy[0]) < 1) & (xy[1] > -1) & (yy[:, None] < f["y"])
        allowed[local] |= air[local] & (occupied[on_map] == 0)
    footprint = np.pad(core, ((extra, 0), (0, 0)))
    # A compact prior over legal area; never interpreted as a visible contour.
    # Flight to zero is differentiable at the visual extent, including corners.
    def ramp(t):
        t = np.clip(t, 0., 1.)
        return t*t*(3-2*t)
    taper = _radial_taper(xy)*allowed
    inner = ramp((a-np.abs(dx))/max(2., .5*a))[None, :]
    inner = inner*ramp((b-np.abs(dy))/max(2., .5*b))[:, None]*footprint
    # Context retains local facts. A second pair of maps transmits ordered
    # information from the footprint to far points, including the crown.
    kernel = (_sample(yy[extra:], cy + v*(ry-3), step),
              _sample(xx, cx + u*(rx-3), step),
              _sample(yy[extra:], cy + v*b, step),
              _sample(xx, cx + u*a, step))
    return dict(rect=rect, step=step, top_edge=f["y"], key=row["objectId"].rsplit(":", 1)[-1],
                object_id=row["objectId"],
                role=view.role, kind=view.kind, view=view, permit=allowed,
                native=np.pad(native, ((extra, 0), (0, 0))), core=footprint,
                xy=xy, taper=taper, inner=inner, kernel=kernel)


def _layout(views, table, step, owners):
    if not views:
        return [], np.zeros((768//step, 1024//step), dtype=np.int16)
    batch = torch.stack([torch.cat((v.support_mask, v.subject_mask)) for v in views])
    batch = batch.detach().bool().cpu().numpy()
    occupied = np.zeros((768//step, 1024//step), dtype=np.int16)
    owned = {k: z.detach().cpu().numpy()[0, 0] for k, z in owners.items()}
    p = 128//step
    records = []
    for v, row, (support, core) in zip(views, table, batch, strict=True):
        hd.require(v.kind == row["kind"] and v.instance_value == row["value"], "subject identity")
        s, t = _overlap((0, 0, 1024//step, 768//step), (v.left, v.top, p, p))
        occupied[s] += support[t]
        support[t] &= owned[v.role][s]
        records.append((v, row, support, core))
    records.sort(key=lambda r: r[1]["objectId"])
    return [_planes(v, row, step, support, core, occupied)
            for v, row, support, core in records], occupied


def instance_distance_control(records):
    """Offline counterfactual for a complete _layout, before any window crop.

    Preserve the original statistics and legal support. At each positive
    same-role overlap, keep all nearest instances and attenuate farther
    contributions by their relative Chebyshev distance to the raster cores.
    """
    if not records:
        return []
    step = records[0]["step"]
    if step not in (1, 4):
        raise ValueError("unsupported layout scale")
    world = (0, 0, 1024//step, 768//step)
    shape = world[3], world[2]
    nearest, patches = {}, []
    taken = np.zeros(shape, dtype=bool)
    ids, values = set(), set()
    for r in records:
        role, view = r["role"], r["view"]
        if (r["step"] != step or role not in TYPED_ROLES or role != view.role
                or r["object_id"] in ids or view.instance_value in values
                or "source_taper" in r):
            raise ValueError("ambiguous or repeated layout")
        ids.add(r["object_id"])
        values.add(view.instance_value)
        rect = r["rect"]
        w, h = rect[2:]
        core, permit, taper = r["core"], r["permit"], r["taper"]
        match = _overlap(world, rect)
        if (not match or any(a.shape != (h, w) for a in (core, permit, taper))
                or core.dtype != bool or permit.dtype != bool or taper.dtype.kind != "f"
                or not np.isfinite(taper).all() or (taper < 0).any() or (taper > 1).any()
                or (taper[~permit] > 0).any() or not core.any() or (taper[core] <= 0).any()):
            raise ValueError("invalid distance plane")
        on, local = match
        y, x = np.nonzero(core)
        if (len(y) != (y.max()-y.min()+1)*(x.max()-x.min()+1)
                or core[local].sum() != len(y) or (taken[on] & core[local]).any()
                or permit[local].sum() != permit.sum()):
            raise ValueError("invalid or overlapping physical core or off-map support")
        taken[on] |= core[local]
        yy, xx = np.arange(h), np.arange(w)
        dy = np.maximum(y.min()-yy, yy-y.max())
        dx = np.maximum(x.min()-xx, xx-x.max())
        distance = np.maximum(0, np.maximum(dy[:, None], dx[None, :])[local]).astype(np.int16)
        if role not in nearest:
            nearest[role] = np.full(shape, np.iinfo(np.int16).max, dtype=np.int16)
        best = nearest[role][on]
        np.minimum(best, distance, where=taper[local] > 0, out=best)
        patches.append((local, distance, best))

    result = []
    for r, (local, distance, best) in zip(records, patches, strict=True):
        taper = r["taper"].copy()
        patch = taper[local]
        farther = (patch > 0) & (best < distance)
        patch[farther] *= best[farther] / distance[farther]
        result.append(dict(r, taper=taper, source_taper=r["taper"]))
    return result


def _transport(z, kernel):
    """Batched separable, signed-axis transport. Never pool across directions."""
    def plane(y, x):
        return (y[:, None] @ z) @ x[:, None].transpose(-2, -1)
    near = plane(*kernel[:2])
    far = plane(*kernel[2:])
    # Balance weak and strong channels without window-dependent statistics.
    joint = near + far
    return joint * torch.rsqrt(.01 + joint.square().mean(dim=1, keepdim=True))


_TRACE = ContextVar("frozen_spatial_trace", default=None)


def _frozen(model):
    hd.require(not torch.is_grad_enabled() and not model.training
               and next(model.parameters()).device.type == "cpu",
               "spatial diagnostics require frozen CPU eval")


def _trace_identity(model):
    flags = tuple(_enabled(model, name) for name in
                  ("_natural_r1_detail", "_natural_intrinsic", "_natural_composition", "_natural_readout",
                   "_natural_relative"))
    versions = tuple((id(t), t._version) for t in (*model.parameters(), *model.buffers()))
    return flags, versions


def _retained_identity(row):
    # The replay takes ground from this row. Comparing its output to the
    # same mutable tensor cannot establish that the original scene survived.
    fields = {}
    for name, value in row.items():
        if isinstance(value, torch.Tensor):
            hd.require(value.device.type == "cpu", "retained trace changed")
            fields[name] = (tuple(value.shape), value.dtype, hd.sha(value.detach()))
    return tuple(row[k] for k in ("key", "role", "object_id", "instance_value", "step", "rect", "region")), fields


@contextmanager
def frozen_trace(model, key, *, channels, retain=False, retain_key=None):
    """Observe one existing CPU forward by instance key or an ordered tuple of keys.

    Code and transport precede accumulation. Value, alpha and typed describe
    the combined role, typed_sum the combined roles. For ablation, retain a
    single private input only, selected explicitly for a multi-instance call.
    """
    _frozen(model)
    hd.require(_TRACE.get() is None, "nested spatial trace")
    channels = tuple(channels)
    hd.require(channels == tuple(getattr(model, "condition_channel_order", channels)),
               "spatial trace channel order")
    batch = isinstance(key, tuple)
    keys = key if batch else (key,)
    hd.require(keys and all(isinstance(k, str) and k for k in keys) and len(set(keys)) == len(keys),
               "invalid spatial trace keys")
    hd.require(not (batch and retain) and (retain_key is None or (batch and retain_key in keys)),
               "ablation requires a single instance")
    identity = _trace_identity(model)
    rows = {k: dict(key=k) for k in keys}
    if retain or retain_key is not None:
        rows[key if retain else retain_key]["_fixed"] = dict(model=model, channels=channels, identity=identity)
    token = _TRACE.set((model, channels, rows))
    try:
        yield rows if batch else rows[key]
        _frozen(model)
        hd.require(identity == _trace_identity(model), "spatial trace state changed")
        hd.require(tuple(rows) == keys and all(row.get("key") == k and "rgb" in row
                                               for k, row in rows.items()), "missing spatial trace")
    finally:
        _TRACE.reset(token)


def _trace_record(model, records, region):
    active = _TRACE.get()
    if active is None:
        return ()
    _frozen(model)
    expected, channels, rows = active
    hd.require(expected is model and all("rgb" not in row for row in rows.values()),
               "unexpected spatial trace call")
    for key, row in rows.items():
        hits = [r for r in records if r["key"] == key]
        hd.require(len(hits) == 1 and _overlap(region, hits[0]["rect"]) is not None,
                   "missing or ambiguous spatial trace instance")
        record, = hits
        view, = coordinate_free_views([record["view"]], channels)
        hd.require(sum(r["view"].instance_value == view.instance_value for r in records) == 1
                   and record["role"] == view.role and record["kind"] == view.kind,
                   "ambiguous spatial trace identity")
        row.update(role=view.role, instance_value=view.instance_value, object_id=record["object_id"],
                   step=record["step"],
                   rect=record["rect"], region=region, inputs=view.subject_conditions.clone(),
                   stats=None, mean=None, variance=None)
    return tuple(rows.values())


def _trace_patch(records, views, patches, season, ecology):
    """Save only the selected instance's terrain patch, in actual batch order."""
    _, _, rows = _TRACE.get()
    row = next((r for r in rows.values() if "_fixed" in r), None)
    if row is not None:
        hits = [r for r in records if r["key"] == row["key"]]
        hd.require(len(hits) == 1, "missing or ambiguous spatial trace instance")
        record, = hits
        value = record["view"].instance_value
        i, = (i for i, v in enumerate(views) if v.instance_value == value)
        row["_fixed"].update(patch=patches[i:i+1].clone(), season=season.clone(),
                             ecology=ecology.clone(), record=record)


def frozen_ablation(model, source, donor, names, *, mix_odds=False, odd_readout=False, center_contrast=False):
    """Explanatory CPU replay only. Neither the source nor donor is modified.

    Replace selected facts in one local view, fixing the scene and every other
    code. An empty tuple is a reconstruction control. None instead fixes that
    instance's code in the donor scene, retaining the donor's allocation.
    Readout controls require the same retained scene on both sides.
    The center contrast control preserves opacity and the nonuniform
    part of the category head response at every position.
    """
    _frozen(model)
    factors = (mix_odds, odd_readout, center_contrast)
    hd.require(all(type(v) is bool for v in factors) and sum(factors) <= 1,
               "choose at most one category control")
    control = any(factors)
    hd.require(not control or (source is donor and names is None and _enabled(model, "_natural_readout")),
               "category controls require the unchanged readout scene")
    hd.require("_fixed" in source and "_fixed" in donor, "spatial ablation requires retained traces")
    a, b = source["_fixed"], donor["_fixed"]
    if control:
        hd.require(a.get("retained") == _retained_identity(source), "retained trace changed")
    hd.require(a["model"] is b["model"] is model and a["channels"] == b["channels"]
               and a["identity"] == b["identity"] == _trace_identity(model)
               and all(source[k] == donor[k] for k in ("key", "rect", "role"))
               and source["code"].shape == donor["code"].shape, "incompatible spatial traces")
    template, fixed = (donor, b) if names is None else (source, a)
    records, codes = fixed["records"], fixed["codes"].copy()
    record = fixed["record"]
    view = record["view"]
    if names is None:
        code = source["code"]
        if control:
            hd.require(torch.equal(code, codes[view.instance_value]), "retained appearance changed")
    else:
        channels = fixed["channels"]
        hd.require(isinstance(names, (tuple, list)) and len(set(names)) == len(names)
                   and set(names) <= set(channels), "invalid spatial ablation channels")
        facts = source["inputs"].clone()
        for name in names:
            j = channels.index(name)
            facts[j] = donor["inputs"][j]
        view = replace(view, subject_conditions=facts)
        records = [dict(r, view=view) if r is record else r for r in records]
        code, = _appearance_codes(model, [view], fixed["patch"], fixed["season"],
                                  fixed["ecology"], native=record["step"] == 1)
    codes[view.instance_value] = code
    with frozen_trace(model, source["key"], channels=fixed["channels"]) as row:
        _compose(model, template["region"], records, codes, template["ground"][None],
                 fixed["core"], pixels=fixed["pixels"], mix_odds=mix_odds, odd_readout=odd_readout,
                 center_contrast=center_contrast)
    if control:
        for field in ("inputs", "code", "transport", "permit", "weight", "value", "alpha", "ground", "raw_base"):
            hd.require(torch.equal(row[field], source[field]), "category control changed " + field)
        if odd_readout or center_contrast:
            active = row["alpha"] > 0
            ordinary = _delta(model.object_rgb_heads[row["role"]], row["value"][None], row["alpha"][None])
            hd.require(torch.equal(ordinary[0], source["typed"]), "original category response changed")
            for item in (source, row):
                hd.require(torch.isfinite(item["rgb"]).all() and torch.isfinite(item["typed"]).all()
                           and not item["typed"].masked_select(~active).any()
                           and torch.equal(item["typed_sum"].masked_select(active),
                                           item["typed"].masked_select(active)), "invalid category allocation")
            for field in ("typed_sum", "base", "rgb"):
                hd.require(torch.equal(row[field].masked_select(~active), source[field].masked_select(~active)),
                           "category control changed unrelated output")
        name = ("mix_odds", "odd_readout", "center_contrast")[factors.index(True)]
        row[name] = True
    return row


def _spatial_detail(z, taper, *, capture=()):
    """Whole-instance statistic, before cropping or overlap accumulation.

    Remove the channel mean on the permitted support. The same RMS floor
    as transport bounds the extra gain by 10, including constant patches.
    """
    area = taper.sum((-2, -1), keepdim=True).clamp_min(1e-6)
    center = (z * taper).sum((-2, -1), keepdim=True) / area
    ac = z - center
    variance = (ac.square().mean(1, keepdim=True) * taper).sum((-2, -1), keepdim=True) / area
    for i, row in capture:
        row.update(stats=taper[i].clone(), mean=center[i].clone(), variance=variance[i].clone())
    return ac * torch.rsqrt(.01 + variance)


def _field(records, codes, role, region, ground, *, detail=False, intrinsic_detail=False, traces=()):
    if intrinsic_detail and not detail:
        raise ValueError("intrinsic statistics require the detail path")
    left, top, width, height = region
    planes = [r for r in records if r["role"] == role and _overlap(region, r["rect"])]
    channels = 19 if detail else 11
    if not planes:
        return ground.new_zeros((1, channels, height, width))
    def upload(arrays):
        return torch.from_numpy(np.stack(arrays)).to(ground)
    kernel = tuple(upload([r["kernel"][i] for r in planes]) for i in range(4))
    z = torch.stack([codes[r["view"].instance_value] for r in planes])
    z = _transport(z, kernel)
    capture = []
    for trace in traces:
        i, = (i for i, r in enumerate(planes) if r["key"] == trace["key"])
        trace.update(code=codes[trace["instance_value"]].clone(), transport=z[i].clone())
        capture.append((i, trace))
    # Opacity depends on the learned appearance itself. This is predicted at
    # every point; the external silhouette and supervision never enter here.
    taper = upload([r["taper"] for r in planes])[:, None]
    strength = torch.sigmoid(z[:, :1]-z[:, 1:2])
    weight = taper*strength
    area = upload([r["permit"] for r in planes])[:, None]
    inner = upload([r["inner"] for r in planes])[:, None]
    for i, row in capture:
        row.update(permit=area[i].bool(), taper=taper[i].clone(),
                   weight=weight[i].clone(), strength=strength[i].clone())
    data = torch.cat((z*weight, weight, area, inner), dim=1)
    if detail:
        stats = upload([_intrinsic_taper(r) for r in planes])[:, None] if intrinsic_detail else taper
        if not intrinsic_detail and any("source_taper" in r for r in planes):
            stats = upload([r["source_taper"] for r in planes])[:, None]
        data = torch.cat((data, _spatial_detail(z, stats, capture=capture) * weight), dim=1)
    pieces, indices = [], []
    world = np.arange(height*width, dtype=np.int64).reshape(height, width)
    for idx, r in enumerate(planes):
        s, t = _overlap(region, r["rect"])
        pieces.append(data[idx, :, t[0], t[1]].reshape(channels, -1))
        indices.append(world[s].reshape(-1))
    scatter = torch.from_numpy(np.concatenate(indices)).to(ground.device)
    values = torch.cat(pieces, dim=1)
    result = ground.new_zeros((channels, width*height))
    with deterministic_index_add_backend():
        result.index_add_(1, scatter, values)
    return result.reshape(1, channels, height, width)


def _category_odds(centered, alpha):
    """Log odds of (1-alpha)/2 + alpha*sigmoid(centered) for a CPU control.

    Evaluate one half by symmetry. This avoids subtracting two nearly equal
    probabilities for small inputs and cancellation near full opacity.
    """
    hd.require(centered.dtype == alpha.dtype == torch.float32
               and centered.device.type == alpha.device.type == "cpu"
               and centered.ndim == 4 and centered.shape[1] == 3
               and alpha.shape == centered[:, :1].shape and centered.numel() > 0,
               "expected CPU RGB logits and one matching opacity plane")
    hd.require(torch.isfinite(centered).all() and ((alpha >= 0) & (alpha <= 1)).all(),
               "invalid category response or opacity")
    # Unlike abs(), the selected branch preserves the derivative at zero.
    positive = centered >= 0
    x = torch.where(positive, centered, -centered)
    denominator = (1 - alpha) + (1 + alpha) * torch.exp(-x)
    # Reserve range for the squared denominator in the opacity derivative.
    hd.require((denominator >= torch.finfo(x.dtype).tiny ** .5).all(),
               "unsafe category odds denominator")
    magnitude = torch.log1p(2 * alpha * (-torch.expm1(-x)) / denominator)
    return torch.where(positive, magnitude, -magnitude)


def _check_frozen_head(head, feature):
    _frozen(head)
    first, activation, last = head
    hd.require(feature.dtype == torch.float32 and feature.device.type == "cpu"
               and feature.ndim == 4 and feature.shape[:2] == (1, 8) and min(feature.shape[-2:]) >= 3
               and torch.isfinite(feature).all() and isinstance(activation, torch.nn.SiLU)
               and all(not m.training for m in head.modules()), "invalid frozen category features")
    for layer, size in ((first, 3), (last, 1)):
        hd.require(isinstance(layer, torch.nn.Conv2d) and layer.kernel_size == (size, size)
                   and layer.stride == layer.dilation == (1, 1) and layer.padding == (size//2,)*2
                   and layer.groups == 1 and layer.padding_mode == "zeros" and layer.bias is not None
                   and all(p.dtype == feature.dtype and p.device == feature.device
                           and torch.isfinite(p).all() for p in layer.parameters()), "invalid category head")
    hd.require(first.in_channels == 8 and first.out_channels == last.in_channels and last.out_channels == 3,
               "unexpected category dimensions")


def _center_contrast_shift(head, feature, dc):
    """Change only the first channel pair's common component in the
    constant-patch response. The original nonuniform contribution stays.
    """
    _check_frozen_head(head, feature)
    first, activation, last = head
    kernel = first.weight.sum((-2, -1), keepdim=True)
    hd.require(torch.isfinite(kernel).all() and torch.isfinite(dc).all(), "non-finite center kernel")

    def point(x):
        logits = F.conv2d(x, kernel, first.bias)
        mean = x.mean(1, keepdim=True)
        hd.require(torch.isfinite(logits).all() and torch.isfinite(mean).all(), "non-finite center features")
        response = last(activation(logits))
        return response - dc[None, :, None, None]*(1-torch.tanh(mean))

    half = feature[:, :1]*.5 - feature[:, 1:2]*.5
    contrast = torch.cat((half, -half, feature[:, 2:]), dim=1)
    shift = point(contrast)-point(feature)
    hd.require(torch.isfinite(shift).all(), "non-finite center shift")
    return shift


def _odd_response(head, feature):
    """Replay the original convolution with one additional odd component.

    The half-turn acts on space only. Work in strips so the temporary
    patches stay small even at full map resolution. Keep the original
    response on the one-pixel border where a complete patch is absent.
    """
    _check_frozen_head(head, feature)
    first, activation, last = head
    response = first(feature)
    patches = feature.unfold(2, 3, 1).unfold(3, 3, 1)
    for start in range(0, patches.size(2), 16):
        tile = patches[:, :, start:start+16]
        odd = (tile - tile.flip((-2, -1))) * .5
        power = odd.square().mean((1, 4, 5), keepdim=True)
        hd.require(torch.isfinite(power).all(), "non-finite spatial contrast")
        extra = odd * torch.rsqrt(.01 + power)
        flat = extra.permute(0, 2, 3, 1, 4, 5).flatten(3)
        offset = F.linear(flat, first.weight.flatten(1))
        response[:, :, start+1:start+1+tile.size(2), 1:-1] += offset.permute(0, 3, 1, 2)
    hd.require(torch.isfinite(response).all(), "non-finite category convolution")
    result = last(activation(response))
    hd.require(torch.isfinite(result).all(), "non-finite category response")
    return result


def _delta(head, feature, alpha, *, mix_odds=False, odd_readout=False, center_contrast=False):
    # Remove the exact zero-feature logit of a 3x3 / SiLU / 1x1 head.
    # Retain a learned feature-dependent color component, including final bias.
    first, _, last = head
    bias = first.bias
    dc = F.linear(bias*torch.sigmoid(bias), last.weight[:, :, 0, 0], last.bias)
    if center_contrast is not False:
        hd.require(center_contrast is True and mix_odds is False and odd_readout is False,
                   "choose at most one category control")
        shift = _center_contrast_shift(head, feature, dc)
    if odd_readout:
        hd.require(not mix_odds, "choose at most one category control")
        response = _odd_response(head, feature)
    else:
        response = head(feature)
    modulation = torch.tanh(feature.mean(dim=1, keepdim=True))
    centered = response - dc[None, :, None, None]*(1-modulation)
    if center_contrast:
        centered = centered + shift
    if odd_readout or center_contrast:
        hd.require(torch.isfinite(dc).all() and torch.isfinite(centered).all()
                   and isinstance(alpha, torch.Tensor)
                   and alpha.shape == feature[:, :1].shape and alpha.dtype == feature.dtype
                   and alpha.device == feature.device and ((alpha >= 0) & (alpha <= 1)).all(),
                   "invalid centered response or opacity")
    if mix_odds:
        return _category_odds(centered, alpha)
    return torch.tanh(centered)*alpha


def _checked_instance_geometry(view, row, order, step):
    from .stage4_semantic_transport_v2 import FORMAL_CONDITION_CHANNEL_ORDER

    if (torch.is_grad_enabled() or type(step) is not int or step not in (1, 4)
            or tuple(order) != FORMAL_CONDITION_CHANNEL_ORDER
            or row.get("kind") != view.kind or ROLE_BY_KIND.get(view.kind) != view.role
            or type(row.get("value")) is not int or not 1 <= row["value"] <= 254
            or row["value"] != view.instance_value):
        raise ValueError("invalid frozen view identity")
    f = row.get("footprint")
    if not isinstance(f, dict) or not all(type(f.get(k)) is int for k in ("x", "y", "width", "height")):
        raise ValueError("invalid instance rectangle")
    x, y, w, h = f["x"], f["y"], f["width"], f["height"]
    if min(x, y) < 0 or min(w, h) <= 0 or x+w > 1024 or y+h > 768:
        raise ValueError("out of world instance")
    n = 128//step
    source = view.subject_conditions
    if (source.device.type != "cpu" or source.dtype != torch.float32
            or source.shape != (23, n, n) or not torch.isfinite(source).all()
            or not ((source >= 0) & (source <= 1)).all()):
        raise ValueError("invalid private conditions")

    def axis(start, length, dim, origin):
        # Stage0 labels are nearest-neighbor samples at indices 2,6,...
        indices = np.arange(dim//step)
        centers = indices*step+step//2
        extent = np.flatnonzero((centers >= start) & (centers < start+length))
        if (not len(extent) or origin != (extent[0]+extent[-1])//2-n//2
                or extent[0] < origin or extent[-1] >= origin+n):
            raise ValueError("view is not centered on a complete instance")
        axis_ids = np.arange(n)+origin
        return ((axis_ids >= extent[0]) & (axis_ids <= extent[-1]),
                (axis_ids >= 0) & (axis_ids < dim//step))

    cx, vx = axis(x, w, 1024, view.left)
    cy, vy = axis(y, h, 768, view.top)
    core = torch.from_numpy(cy[:, None] & cx[None, :])
    valid = torch.from_numpy(vy[:, None] & vx[None, :])
    if (not torch.equal(view.subject_mask, core[None])
            or not torch.equal(view.valid_mask, valid[None])
            or not torch.equal(source[order.index("object_instance")], core)
            or not (source[order.index(view.role)][core] == 1).all()
            or not (source[order.index("object_footprints")][core] == 1).all()):
        raise ValueError("instance mask and world extent disagree")

    return x, y, w, h


def instance_view_control(view, row, order, step):
    """Offline single-factor control on a previously validated world view.

    Use only this rectangle for the private object-distance channel. All
    authoritative conditions, support, collision and other local context
    are retained. No renderer or training switch selects this control.
    """
    from PIL import Image
    x, y, w, h = _checked_instance_geometry(view, row, order, step)
    n = 128//step
    source = view.subject_conditions

    # One extra output pixel carries the complete bilinear filter at each
    # cut. Cropping only along grid lines preserves the native world phase.
    pad = int(step == 4)
    left, top = max(0, view.left-pad), max(0, view.top-pad)
    right = min(1024//step, view.left+n+pad)
    bottom = min(768//step, view.top+n+pad)
    u = np.arange(left*step, right*step)-x
    v = np.arange(top*step, bottom*step)[:, None]-y
    dx = np.maximum(0, np.maximum(-u, u-w+1))
    dy = np.maximum(0, np.maximum(-v, v-h+1))
    outer = np.maximum(dx, dy)+(np.sqrt(2.)-1)*np.minimum(dx, dy)
    inner = np.minimum(np.minimum(u+1, w-u), np.minimum(v+1, h-v))
    signed = np.where(outer > 0, -outer, inner)
    data = np.floor(128.5+np.clip(signed, -96, 96)/96*127).astype(np.uint8)
    if step == 4:
        data = np.array(Image.fromarray(data).resize((right-left, bottom-top), Image.Resampling.BILINEAR))
    local = source.clone()
    plane = local[order.index("signed_distance_object_ground")]
    plane.zero_()
    dst, src = _overlap((view.left, view.top, n, n), (left, top, right-left, bottom-top))
    plane[dst] = torch.from_numpy(data[src]).float()/255.
    return replace(view, subject_conditions=local)


def _checked_readout_grid(record, row, order, step):
    view = record["view"]
    box = _checked_instance_geometry(view, row, order, step)
    n = 128 // step
    extra = n//2 if view.kind == "tree" else 0
    subject = view.subject_mask[0].bool()
    if (not row.get("objectId") or record["object_id"] != row["objectId"]
            or record["step"] != step or record["role"] != view.role
            or record["kind"] != view.kind or "source_taper" in record
            or record["rect"] != (view.left, view.top-extra, n, n+extra)
            or not np.array_equal(record["core"], np.pad(subject.numpy(), ((extra, 0), (0, 0))))):
        raise ValueError("unpaired instance grids")
    # Cores were checked as complete rectangles. Rebuild the exact
    # unpartitioned support used by the appearance encoder at each scale.
    y, x = torch.where(subject)
    radius = SUPPORT_RADIUS[view.role]*(4//step)
    axis = torch.arange(n)
    cols = (axis >= x.min()-radius) & (axis <= x.max()+radius)
    rows = (axis >= y.min()-radius) & (axis <= y.max()+radius)
    expected = (rows[:, None] & cols[None, :])[None] & view.valid_mask.bool()
    if not torch.equal(view.support_mask, expected):
        raise ValueError("inconsistent appearance support")
    return box


def _checked_readout_kernel(record, row, order, step):
    if not isinstance(row, dict):
        raise ValueError("missing instance row")
    x, y, width, height = _checked_readout_grid(record, row, order, step)
    left, top, n, h = record["rect"]
    radius = 4*SUPPORT_RADIUS[record["role"]]
    a, b = width/2, height/2
    rx, ry = a+radius+2, b+radius+2
    up = max(ry, min(120., b+5*a)) if h > n else ry
    cx, cy = x+a, y+b
    xx = (np.arange(n, dtype=np.float32)+left+.5)*step
    yy = (np.arange(h, dtype=np.float32)+top+.5)*step
    u, v = (xx-cx)/rx, (yy-cy)/np.where(yy < cy, up, ry)
    # A different physical rectangle can have the same Stage0 mask.
    expected = (_sample(yy[h-n:], cy+v*(ry-3), step), _sample(xx, cx+u*(rx-3), step),
                _sample(yy[h-n:], cy+v*b, step), _sample(xx, cx+u*a, step))
    original = record.get("kernel")
    if (not isinstance(original, tuple) or len(original) != 4
            or any(not isinstance(k, np.ndarray) or k.dtype != ref.dtype or not np.array_equal(k, ref)
                   for k, ref in zip(original, expected, strict=True))):
        raise ValueError("inconsistent original instance kernel")
    return (x, y, width, height), xx, yy, original


def instance_far_control(record, row, order, *, area=False):
    """Frozen readout only. Keep near context and sample from both grids' common core."""
    step = record["step"]
    if type(area) is not bool or (area and step != 4):
        raise ValueError("area sampling requires the map grid")
    (x, y, width, height), xx, yy, original = _checked_readout_kernel(record, row, order, step)
    n = len(xx)

    def axis(coords, start, length):
        # Occupancy uses half-open rectangles. Native centers are half-integers,
        # map centers are 4k+2. Neither interpolation tap may leave the core.
        low = max(start+.5, 4*((start+1)//4)+2)
        high = min(start+length-.5, 4*((start+length-3)//4)+2)
        center = start+length/2
        if not low < center < high:
            raise ValueError("no two-sided common extent")
        # Subtract the physical center before rounding, including in tree crowns.
        d = coords.astype(np.float64)-center
        source = d[-n:]
        if area:
            # Average four linear stencils per axis, not their coordinates.
            # Their outer product integrates all sixteen native centers.
            offsets = np.arange(step)+.5-step/2
            d = (d[:, None]+offsets).ravel()
        r = np.where(d < 0, center-low, high-center)
        weights = _sample(source, d/np.hypot(1., d/r), step)
        if area:
            weights = weights.reshape(len(coords), step, n).mean(1)
        k = weights.astype(np.float32)
        sites = coords[-n:]
        if (not np.allclose(k.sum(1, dtype=np.float64), 1., rtol=0, atol=1e-7)
                or k[:, (sites < start) | (sites >= start+length)].any()):
            raise ValueError("invalid far interpolation")
        return k

    return original[0], original[1], axis(yy, y, height), axis(xx, x, width)


def _native_readout_pair(source, target, row, code, order):
    if (not isinstance(code, torch.Tensor) or code.device.type != "cpu"
            or code.requires_grad or code.dtype != torch.float32 or code.shape != (8, 128, 128)
            or not torch.isfinite(code).all() or (code.abs() > 1).any()):
        raise ValueError("invalid frozen native code")
    _checked_readout_kernel(source, row, order, 1)
    if code[:, ~source["view"].support_mask[0].bool()].any():
        raise ValueError("native code outside instance support")
    return _checked_readout_kernel(target, row, order, 4)


def instance_near_control(source, target, row, code, order, *, area):
    """Frozen map near field from native code, before mixing in the map far field."""
    if type(area) is not bool:
        raise ValueError("choose center or area sampling")
    (x, y, width, height), xx, yy, _ = _native_readout_pair(source, target, row, code, order)
    view = source["view"]
    radius = 4*SUPPORT_RADIUS[view.role]
    a, b = width/2, height/2
    rx, ry = a+radius+2, b+radius+2
    up = max(ry, min(120., b+5*a)) if view.kind == "tree" else ry

    def axis(origin, centers, middle, extent, upper=None):
        # Query the four native centers separately, including across the
        # tree's change of vertical scale. Average weights, never positions.
        offsets = np.array([-1.5, -.5, .5, 1.5] if area else [0.], dtype=np.float32)
        at = centers[:, None]+offsets
        scale = extent if upper is None else np.where(at < middle, upper, extent)
        query = middle + (at-middle)/scale*(extent-3)
        sites = np.arange(128, dtype=np.float32)+origin+.5
        weights = _sample(sites, query.ravel(), 1).reshape(len(centers), len(offsets), 128)
        complete = ((query >= sites[0]) & (query <= sites[-1])).all(axis=1)
        complete &= np.isclose(weights.sum(axis=2, dtype=np.float64), 1., rtol=0, atol=1e-7).all(axis=1)
        kernel = weights.mean(axis=1, dtype=np.float64).astype(np.float32)
        return torch.from_numpy(kernel), complete

    ky, rows = axis(view.top, yy, y+b, ry, up)
    kx, cols = axis(view.left, xx, x+a, rx)
    active = target["taper"] > 0
    if np.any(active & ~(rows[:, None] & cols[None, :])):
        raise ValueError("incomplete native near interpolation")
    return ky @ code @ kx.T


def instance_scale_control(source, target, row, code, order):
    """Sample a frozen, support-masked native code on its own Stage0 grid."""
    _native_readout_pair(source, target, row, code, order)
    hi, lo = source["view"], target["view"]

    # Whole-world low pixel centers are integers. Native samples are
    # half-integers, so each contributing 2x2 block has equal weights.
    yy, xx = torch.where(lo.support_mask[0].bool())
    i, j = 4*(yy+lo.top)+1-hi.top, 4*(xx+lo.left)+1-hi.left
    if ((i < 0) | (j < 0) | (i+1 >= 128) | (j+1 >= 128)).any():
        raise ValueError("incomplete native sample at map center")
    result = code.new_zeros((8, 32, 32))
    result[:, yy, xx] = (code[:, i, j]+code[:, i, j+1]+code[:, i+1, j]+code[:, i+1, j+1])*.25
    return result


def instance_readout_control(records, codes, role, region, head, *, native_sources=None,
                             far_rows=None, far_area=False, native_near=None):
    """Frozen category-only counterfactual on a complete layout and fixed codes.

    Read the original instance through the shared spatial head before applying
    the distance weights at each output center. Footprint and terrain remain
    separate questions. This control is never selected by the renderer.
    """
    nn = torch.nn
    if (torch.is_grad_enabled() or role not in TYPED_ROLES
            or not isinstance(head, nn.Sequential) or len(head) != 3
            or not isinstance(head[1], nn.SiLU) or any(m.training for m in head.modules())
            or any(p.device.type != "cpu" or p.dtype != torch.float32
                   or not torch.isfinite(p).all() for p in head.parameters())):
        raise ValueError("requires a frozen CPU category head")
    for layer, k in ((head[0], 3), (head[2], 1)):
        if (not isinstance(layer, nn.Conv2d) or layer.kernel_size != (k, k)
                or layer.padding != (k//2, k//2) or layer.padding_mode != "zeros"
                or layer.stride != (1, 1) or layer.dilation != (1, 1)
                or layer.groups != 1 or layer.bias is None):
            raise ValueError("unsupported category convolution")
    if (head[0].in_channels != 8 or head[2].out_channels != 3
            or head[0].out_channels != head[2].in_channels):
        raise ValueError("unexpected category dimensions")

    adjusted = instance_distance_control(records)
    if type(far_area) is not bool or (far_area and far_rows is None):
        raise ValueError("area sampling requires the frozen far control")
    if native_near is not None and (native_sources is None or type(native_near) is not str
                                    or native_near not in ("center", "area")):
        raise ValueError("near sampling requires a paired native source and a single mode")
    if native_sources is not None and far_rows is not None:
        raise ValueError("choose only one frozen replacement")
    if native_sources is not None or far_rows is not None:
        from .stage4_semantic_transport_v2 import FORMAL_CONDITION_CHANNEL_ORDER
        ids = {r["object_id"] for r in records if r["role"] == role}
        sources = native_sources if far_rows is None else far_rows
        if not ids or not isinstance(sources, dict) or sources.keys() != ids:
            raise ValueError("sources must cover exactly the selected role")
    step = records[0]["step"] if records else 1
    world = (0, 0, 1024//step, 768//step)
    x, y, w, h = region
    if (not all(type(i) is int for i in region) or min(x, y) < 0 or min(w, h) <= 0
            or x+w > world[2] or y+h > world[3]):
        raise ValueError("invalid readout region")
    total = head[0].weight.new_zeros((1, 3, h, w))
    mass = total[:, :1].clone()
    permit = torch.zeros_like(mass, dtype=torch.bool)
    # Use the first occupied world pixel for reproducible summation. No
    # arbitration or blending weight depends on an instance identifier.
    def first_pixel(pair):
        r = pair[0]
        v, u = np.unravel_index(r["core"].argmax(), r["core"].shape)
        return r["rect"][1]+v, r["rect"][0]+u

    pairs = zip(records, adjusted, strict=True)
    for r, shared in sorted(pairs, key=first_pixel):
        if r["role"] != role:
            continue
        value = r["view"].instance_value
        code = codes.get(value)
        if (not isinstance(code, torch.Tensor) or code.device.type != "cpu"
                or code.dtype != torch.float32 or code.shape != (8, 128//step, 128//step)
                or not torch.isfinite(code).all()):
            raise ValueError("invalid appearance code")
        if native_near is not None:
            source, row, original = native_sources[r["object_id"]]
            near = instance_near_control(source, r, row, original, FORMAL_CONDITION_CHANNEL_ORDER,
                                         area=native_near == "area")
            if code.requires_grad or (code.abs() > 1).any() or code[:, ~r["view"].support_mask[0].bool()].any():
                raise ValueError("invalid frozen map code")
            fy, fx = (torch.from_numpy(k).to(code) for k in r["kernel"][2:])
            joint = near + fy @ code @ fx.T
            transported = (joint * torch.rsqrt(.01 + joint.square().mean(dim=0, keepdim=True)))[None]
        elif far_rows is not None:
            replacement = instance_far_control(r, far_rows[r["object_id"]], FORMAL_CONDITION_CHANNEL_ORDER,
                                               area=far_area)
            if code.requires_grad or (code.abs() > 1).any() or code[:, ~r["view"].support_mask[0].bool()].any():
                raise ValueError("invalid frozen instance code")
            mapped = code
        elif native_sources is not None:
            replacement = r["kernel"]
            source, row, original = native_sources[r["object_id"]]
            mapped = instance_scale_control(source, r, row, original, FORMAL_CONDITION_CHANNEL_ORDER)
        hit = _overlap(region, r["rect"])
        if not hit:
            continue
        dst, src = hit
        # Rows outside this instance's rectangle are identically zero. A
        # one-pixel halo inside its visible rectangle suffices for any crop.
        left = max(0, r["rect"][0], x-1)
        top = max(0, r["rect"][1], y-1)
        right = min(world[2], r["rect"][0]+r["rect"][2], x+w+1)
        bottom = min(world[3], r["rect"][1]+r["rect"][3], y+h+1)
        patch = (left, top, right-left, bottom-top)
        trace = {"key": r["key"], "instance_value": value}
        data = _field([r], codes, role, patch, total, traces=[trace])
        if native_sources is not None or far_rows is not None:
            # Keep the original gate channels and opacity, including in the halo.
            if native_near is None:
                kernels = tuple(torch.from_numpy(k)[None].to(mapped) for k in replacement)
                transported = _transport(mapped[None], kernels)
            local = _overlap(patch, r["rect"])[1]
            data[:, 2:8] = transported[:, 2:, local[0], local[1]]*data[:, 8:9]
        feature = data[:, :8]/data[:, 8:9].clamp_min(.25)
        cropped = _overlap(patch, region)[0]
        weight = trace["strength"][0][src] * torch.from_numpy(shared["taper"][src]).to(total)
        total[..., dst[0], dst[1]] += _delta(head, feature, 1.)[..., cropped[0], cropped[1]] * weight
        mass[0, 0][dst] += weight
        permit[0, 0][dst] |= torch.from_numpy(r["permit"][src])
    if not torch.isfinite(total).all() or not torch.isfinite(mass).all():
        raise ValueError("non-finite instance response")
    return total/mass.clamp_min(1), mass.clamp(max=1), permit


def _enabled(model, name):
    value = getattr(model, name, False)
    if type(value) is not bool:
        raise ValueError(f"{name} requires an explicit boolean")
    return value


def _footprints(records, region):
    """Entire physical cores touching the output, in world pixel coordinates."""
    pixels = []
    for record in records:
        hit = _overlap(region, record["rect"])
        if hit and record["inner"][hit[1]].any():
            y, x = np.nonzero(record["inner"])
            pixels.append((x+record["rect"][0], y+record["rect"][1]))
    return pixels


def _footprint_colour(base, inner, region, pixels):
    """Keep the per-instance integrated RGB logits and their geometric ramp.

    The learned opacity is already in base. Its contribution and gradients
    survive in the average, while the category controls interior shading.
    Cores are disjoint by construction. Pack only occupied samples so no
    dense instance-by-world mask or per-instance neural pass is necessary.
    """
    if not pixels:
        return base
    left, top, w, h = region
    stride = max(len(x) for x, _ in pixels)
    world, slots = [], []
    for i, (x, y) in enumerate(pixels):
        if x.min() < left or y.min() < top or x.max() >= left+w or y.max() >= top+h:
            raise ValueError("footprint colour requires the complete core")
        world.append((y-top)*w+x-left)
        slots.append(np.arange(len(x), dtype=np.int64)+i*stride)
    def index(rows):
        return torch.from_numpy(np.concatenate(rows)).to(base.device)
    src, dst = index(world), index(slots)
    values = torch.cat((base, inner), dim=1).flatten(2).index_select(2, src)
    packed = values.new_zeros((1, 4, len(pixels)*stride))
    packed.index_copy_(2, dst, values)
    packed = packed.view(1, 4, len(pixels), stride)
    mass = packed.sum(-1, keepdim=True)
    colour = mass[:, :3] / mass[:, 3:].clamp_min(torch.finfo(mass.dtype).tiny)
    result = (colour*packed[:, 3:]).flatten(2).index_select(2, dst)
    return base.flatten(2).index_copy(2, src, result).view_as(base)


_READOUT_AUDIT = ContextVar("spatial_readout_audit", default=None)


@contextmanager
def readout_sources(model):
    """Retain existing tensors only during the two preparation forwards."""
    hd.require(_READOUT_AUDIT.get() is None, "nested readout audit")
    sources = []
    token = _READOUT_AUDIT.set((model, sources))
    try:
        yield sources
    finally:
        _READOUT_AUDIT.reset(token)
        sources.clear()


def _relative_footprint(records, region, base):
    """Reuse original per-instance geometry, including the native crop offset."""
    _, _, width, height = region
    xy = np.zeros((2, height, width), dtype=np.float32)
    used = np.zeros((height, width), dtype=bool)
    for record in records:
        hit = _overlap(region, record["rect"])
        if hit:
            dst, src = hit
            core = record["core"][src].astype(bool)
            hd.require(not (used[dst] & core).any(), "overlapping relative footprints")
            used[dst] |= core
            for channel in range(2):
                xy[channel][dst][core] = record["xy"][channel][src][core]
    hd.require(np.isfinite(xy).all() and (np.abs(xy) <= 1).all(), "invalid footprint coordinates")
    return torch.from_numpy(xy)[None].to(base)


def _footprint_chroma(base, typed_logits, *, position=None):
    """Remove the neutral component along the Rec.709 luma gradient.

    The derivative of sigmoid is even. Evaluate it on the negative half
    to avoid cancellation near white. Subtracting green first is algebraically
    neutral and makes grey inputs exactly zero, including constant patches.
    """
    hd.require(base.dtype == typed_logits.dtype == torch.float32, "readout requires FP32")
    weights = base.new_tensor((.2126, .7152, .0722))[None, :, None, None]
    p = torch.sigmoid(-typed_logits.abs())
    normal = weights*p*(1-p)
    delta = base - base[:, 1:2]
    neutral = (normal*delta).sum(1, keepdim=True) / normal.sum(1, keepdim=True).clamp_min(1e-12)
    chroma = delta - neutral
    if position is not None:
        hd.require(position.shape == (1, 2, *base.shape[-2:]) and position.dtype == base.dtype,
                   "relative footprint shape")
        chroma = chroma + (position[:, :1]*delta[:, :1] + position[:, 1:]*delta[:, 2:])*.25
    # One shared scale per pixel. Divide before multiplying so that even
    # FP32 rounding cannot exceed the original opacity-weighted peak.
    peak = chroma.abs().amax(1, keepdim=True).clamp_min(1e-12)
    bound = base.abs().amax(1, keepdim=True)
    return torch.where(peak > bound, (chroma / peak)*bound, chroma)


def _compose(model, region, records, codes, ground, core, *, intrinsic_detail=None, pixels=None,
             mix_odds=False, odd_readout=False, center_contrast=False):
    masks, fields, alpha, residual = {}, {}, {}, {}
    inner = torch.zeros_like(core)
    typed = torch.zeros_like(ground)
    detail = getattr(model, "_natural_r1_detail", False)
    if intrinsic_detail is None:
        intrinsic_detail = _enabled(model, "_natural_intrinsic")
    composition = _enabled(model, "_natural_composition")
    readout = _enabled(model, "_natural_readout")
    relative = _enabled(model, "_natural_relative")
    hd.require(not relative or (readout and not (mix_odds or odd_readout or center_contrast)),
               "relative position requires the unmodified category readout")
    if readout:
        hd.require(composition and detail is False and intrinsic_detail is False
                   and not _enabled(model, "_natural_intrinsic"),
                   "readout requires composition without detail or intrinsic statistics")
    traces = _trace_record(model, records, region)
    if mix_odds is not False or odd_readout is not False or center_contrast is not False:
        factors = (mix_odds, odd_readout, center_contrast)
        hd.require(all(type(v) is bool for v in factors) and sum(factors) == 1
                   and readout and len(traces) == 1 and "_fixed" not in traces[0]
                   and _READOUT_AUDIT.get() is None, "category controls are for frozen replay only")
    for role in TYPED_ROLES:
        selected = tuple(t for t in traces if t["role"] == role) if traces else ()
        data = _field(records, codes, role, region, ground, detail=detail,
                      intrinsic_detail=intrinsic_detail, traces=selected)
        weight = data[:, 8:9]
        masks[role] = data[:, 9:10] > 0
        fields[role] = data[:, :8] / weight.clamp_min(.25)
        alpha[role] = weight.clamp(max=1)
        inner = inner + data[:, 10:11]
        value = fields[role]
        if detail:
            # Do not feed the added signal to footprint, opacity or terrain.
            value = value + data[:, 11:] / weight.clamp_min(.25)
        residual[role] = _delta(model.object_rgb_heads[role], value, alpha[role], mix_odds=mix_odds,
                                odd_readout=odd_readout and bool(selected),
                                center_contrast=center_contrast and bool(selected))
        for trace in selected:
            trace.update(value=value[0].clone(), alpha=alpha[role][0].clone(),
                         typed=residual[role][0].clone())
        typed = typed + residual[role]
    footprint = ROLES[0]
    masks[footprint] = core > .5
    feature = sum(fields.values())
    layer = model.core.core.footprint_head
    # Keep the authoritative footprint as a distinct condition. Spatial
    # weighting also applies before the footprint head's spatial convolution.
    fields[footprint] = layer(torch.cat((feature, core), dim=1))*inner
    alpha[footprint] = inner*torch.sigmoid(fields[footprint][:, :1])
    base = _delta(model.object_rgb_heads[footprint], fields[footprint], alpha[footprint])
    for trace in traces:
        trace.update(raw_base=base[0].clone(), typed_sum=typed[0].clone())
    ground_logits = torch.logit(ground.clamp(1e-5, 1-1e-5))
    if readout:
        audit = _READOUT_AUDIT.get()
        if audit is not None:
            owner, sources = audit
            hd.require(owner is model and len(sources) < 2, "unexpected readout source")
            sources.append((typed, base))
        position = _relative_footprint(records, region, base) if relative else None
        base = _footprint_chroma(base, ground_logits+typed, position=position)
    elif composition:
        if pixels is None:
            pixels = _footprints(records, region)
        base = _footprint_colour(base, inner, region, pixels)
    residual[footprint] = base
    total = base+typed
    rgb = torch.sigmoid(ground_logits+total)
    rgb = torch.where(sum(masks.values()).bool(), rgb, ground)
    for trace in traces:
        trace.update(base=base[0].clone(), ground=ground[0].clone(), rgb=rgb[0].clone())
        if "_fixed" in trace:
            trace["_fixed"].update(records=records, codes=codes, core=core, pixels=pixels)
            if readout:
                trace["_fixed"]["retained"] = _retained_identity(trace)
    return rgb, dict(spatialPermit=masks, spatialAlpha=alpha, responsibilityFeatures=fields,
                     maskedObjectRgbResiduals=residual, objectResidualSum=total)


@contextmanager
def candidate(model):
    """Explicit, serial research scope. No extra logical generator invocation.

    Native evidence masks remain the unchanged supervision partition (e.g. for
    the fixed rock/background ring). spatialPermit records the actual B field.
    """
    active = []
    wants_evidence = []

    def enter(_, args, kwargs):
        hd.require(not wants_evidence, "recursive spatial generator call")
        active.clear()
        wants_evidence.append(kwargs.get("return_evidence", False))
        return args, dict(kwargs, return_evidence=True)

    def collect(_, args, codes):
        if wants_evidence:
            active.append((args[0], codes, args[1] if _TRACE.get() else None))

    def finish(_, args, kwargs, result):
        return_evidence = wants_evidence.pop()
        table = args[1] if len(args) > 1 else kwargs["instance_table"]
        _, ev = result
        hd.require(len(active) == int(bool(table)), "spatial appearance invocation")
        views, features, patches = active.pop() if active else ([], [], None)
        ground = ev["terrainRgb"]
        h, w = ground.shape[2:]
        hd.require((w, h) == (256, 192), "B requires the registered Stage0 world")
        records, _ = _layout(views, table, 4, ev["typedSupportOwnerMasks"])
        codes = {v.instance_value: z for v, z in zip(views, features, strict=True)}
        rgb, spatial = _compose(model, (0, 0, w, h), records, codes, ground,
                                ev["responsibilityConditions"][ROLES[0]])
        if _TRACE.get():
            _trace_patch(records, views, patches, kwargs["appearance_regime"], kwargs["ecology_regime"])
        hd.require(torch.isfinite(rgb).all(), "nonfinite spatial full-frame result")
        return (rgb, {**ev, **spatial}) if return_evidence else rgb

    handles = []
    try:
        handles.append(model.register_forward_pre_hook(enter, with_kwargs=True))
        handles.append(model.core.core.appearance.register_forward_hook(collect))
        handles.append(model.register_forward_hook(finish, with_kwargs=True))
        yield model
    finally:
        for handle in reversed(handles):
            handle.remove()
        active.clear()
        wants_evidence.clear()


def _scene(x, table, channels, season, ecology):
    hd.require(x.device.type == "cpu" and x.dtype == torch.float32, "native CPU facts")
    geom = NativeStageGeometry(2)
    views = validate_bound_object_views(x, table, channels, geometry=geom)
    coverage = {r: torch.zeros((1, 1, *x.shape[1:]), dtype=torch.bool) for r in TYPED_ROLES}
    for v in views:
        s, t = _overlap((0, 0, 1024, 768), (v.left, v.top, 128, 128))
        coverage[v.role][0, 0][s] |= v.support_mask[0][t].bool()
    cores = {k: x[None, None, channels.index(k)] for k in TYPED_ROLES}
    owned, _ = complete_typed_support_partition(cores, coverage, geometry=geom)
    records, occupied = _layout(views, table, 1, owned)
    # Full, world-aligned GroupNorm domains. Only a latent is sampled at 4:1.
    # Native facts, per-object CNNs, masks, heads and final RGB stay native.
    from PIL import Image
    continuous = ("coordinate_x", "coordinate_y", "signed_distance_path",
                  "signed_distance_water", "signed_distance_shoreline",
                  "signed_distance_object_ground", "signed_distance_boundary",
                  "moisture_proximity")
    hd.require(tuple(channels[-8:]) == continuous, "registered continuous channels")
    ground = x[:, 2::4, 2::4].clone()
    for name in continuous:
        idx = channels.index(name)
        plane = (x[idx]*255).round().byte().numpy()
        low = Image.fromarray(plane).resize((256, 192), Image.Resampling.BILINEAR)
        ground[idx] = torch.from_numpy(np.array(low)).float()/255
    ground[[channels.index(k) for k in OBJECT_DEPENDENT_GROUND_CHANNELS]] = 0
    detail = terrain_contrast_basis(ground[None], channels, NativeStageGeometry(0))[0]
    return dict(facts=x, records=records, channels=tuple(channels), occupied=occupied,
                ground=ground, detail=detail, season=season, ecology=ecology)


def window_at(scene, key, region, *, halo=4, absent_kind=None):
    """Prepare a subject's measurement masks separately from scene prediction."""
    left, top, width, height = region
    hd.require(0 <= left < left+width <= 1024 and 0 <= top < top+height <= 768
               and halo >= 4, "invalid native output or insufficient decoder halo")
    match = [r for r in scene["records"] if r["key"] == key]
    hd.require(len(match) <= 1, "ambiguous subject key")
    record = match[0] if match else None
    kind = record["kind"] if record else absent_kind
    def gather(name):
        a = np.zeros((height, width), dtype=np.bool_)
        hit = record and _overlap(region, record["rect"])
        if hit:
            s, t = hit
            a[s] = record[name][t]
        return torch.from_numpy(a)
    sl = np.s_[top:top+height, left:left+width]
    occupancy = torch.from_numpy(scene["occupied"][sl])
    support = torch.zeros((height, width), dtype=torch.bool)
    if record:
        v = record["view"]
        hit = _overlap(region, (v.left, v.top, 128, 128))
        if hit:
            s, t = hit
            support[s] = v.support_mask[0][t].bool()
    return dict(scene=scene, region=region, halo=halo, key=key, kind=kind,
                role=ROLE_BY_KIND.get(kind), core=gather("core"), permit=gather("permit"),
                native=gather("native"), support=support, overlap=occupancy > 1,
                neighbor=occupancy > support.short(),
                collision=scene["facts"][scene["channels"].index("collision")][sl] > 0)


def native_inputs(x, table, channels, season, ecology, *, windows=None, absent_kinds=None):
    """Create training crops, including deleted subjects, with no target inputs."""
    scene = _scene(x, table, channels, season, ecology)
    windows = hd.WINDOWS if windows is None else windows
    # Labels for reporting deleted study subjects only. Never used to render.
    labels = {"002": "tree", "036": "rock", "038": "rock"}
    labels.update(absent_kinds or {})
    return {k: window_at(scene, k, (x0, y0, hd.SIDE, hd.SIDE), absent_kind=labels.get(k))
            for k, (x0, y0) in windows.items()}


def _conv(layer, x):
    return F.conv2d(x, layer.weight, layer.bias, padding=layer.weight.shape[-1]//2)


def _layers(seq, x, add=None):
    for i, op in enumerate(seq):
        x = op(x) if isinstance(op, (torch.nn.GroupNorm, torch.nn.SiLU)) else _conv(op, x)
        if i == 0 and add is not None:
            x = x + add
    return x


def _context(model, scene):
    dev = next(model.parameters()).device
    terrain = model.core.core.terrain
    x, detail, eco = (scene[k].to(device=dev, dtype=torch.float32)[None]
                      for k in ("ground", "detail", "ecology"))
    def down(block, z):
        return _layers(block.layers, F.avg_pool2d(z, 2))
    def up(block, z, skip):
        high = F.interpolate(z, size=skip.shape[2:], mode="bilinear", align_corners=False)
        return _layers(block.layers, torch.cat((high, skip), dim=1))
    bias = F.linear(eco, model.terrain_ecology_projection.weight)[:, :, None, None]
    a = _layers(terrain.base_stem.layers, torch.cat((x[:, terrain.base_indices], detail), dim=1), bias)
    b = down(terrain.down_1, a)
    c = down(terrain.down_2, b)
    z = up(terrain.decode_3, down(terrain.bottleneck, c), c)
    z = up(terrain.decode_1, up(terrain.decode_2, z, b), a)
    return _layers(terrain.full_resolution_detail.layers, torch.cat((z, detail), dim=1))


def _latent(latent, region):
    """4x half-pixel feature sampling with the same global origin for any crop."""
    x, y, w, h = region
    l, t = max(0, x//4-1), max(0, y//4-1)
    r, b = min(256, (x+w+3)//4+1), min(192, (y+h+3)//4+1)
    patch = F.interpolate(latent[:, :, t:b, l:r], scale_factor=4,
                          mode="bilinear", align_corners=False)
    u, v = x-4*l, y-4*t
    value = patch[:, :, max(0, v):v+h, max(0, u):u+w]
    if value.shape[2:] != (h, w):
        value = F.pad(value, (max(0, -u), max(0, x+w-1024), max(0, -v), max(0, y+h-768)))
    return value


def _appearance(model, scene, records, latent):
    """Same 78-channel patch arrangement as the registered appearance module."""
    if not records:
        return {}
    views = coordinate_free_views([r["view"] for r in records], scene["channels"])
    patches = torch.cat([_latent(latent, (v.left, v.top, 128, 128)) for v in views])
    if _TRACE.get():
        _trace_patch(records, views, patches, scene["season"], scene["ecology"])
    values = _appearance_codes(model, views, patches, scene["season"], scene["ecology"], native=True)
    return {v.instance_value: z for v, z in zip(views, values, strict=True)}


def _appearance_codes(model, views, patches, season, ecology, *, native):
    n, p = len(views), patches.shape[-1]
    def broadcast(x):
        return x[:, :, None, None].expand(n, -1, p, p)
    axis = torch.linspace(-1, 1, p, device=patches.device)
    yy, xx = torch.meshgrid(axis, axis, indexing="ij")
    uv = torch.stack((xx, yy))[None].expand(n, -1, -1, -1)
    kinds = patches.new_tensor([[float(v.kind == k) for k in OBJECT_KINDS] for v in views])
    support = torch.stack([v.support_mask for v in views]).to(patches)
    facts = torch.stack([v.subject_conditions for v in views]).to(patches)
    inputs = torch.cat((facts, support, uv, patches, broadcast(kinds)), dim=1)
    app = model.core.core.appearance.base.layers
    climate = _conv(app[0].season_branch, broadcast(season[None].to(patches)))
    habitat = _conv(app[0].ecology_branch, broadcast(ecology[None].to(patches)))
    if native:
        return torch.tanh(_layers(app, inputs, climate + habitat))*support
    # Frozen Stage0 single-view replay follows EcologyFirstConv's addition order.
    first = _conv(app[0], inputs) + climate + habitat
    return torch.tanh(_layers(app[1:], first))*support


def _decode(model, scene, region, latent):
    x, y, w, h = region
    core = model.core.core
    terrain = core.terrain
    facts = scene["facts"][None, :, y:y+h, x:x+w]
    masks = [facts[:, [terrain.order.index(r)]].to(latent) for r in TERRAIN_ROLES]
    feature = _latent(latent, region)
    roles = [_layers(terrain.responsibility_heads[k], torch.cat((feature, m), dim=1))*m
             for k, m in zip(TERRAIN_ROLES, masks, strict=True)]
    decoder = torch.cat((feature, *roles, torch.zeros_like(feature[:, :32]),
                         *masks, torch.zeros_like(feature[:, :4])), dim=1)
    ground = torch.sigmoid(_layers(core.final_rgb_decoder.base.layers, decoder))
    return ground, facts[:, [terrain.order.index(ROLES[0])]].to(latent)


def _render(model, window, latent, overrides=None):
    scene, region, halo = window["scene"], window["region"], window["halo"]
    left, top, width, height = region
    x, y = max(0, left-halo), max(0, top-halo)
    right, bottom = min(1024, left+width+halo), min(768, top+height+halo)
    pixels = None
    if _enabled(model, "_natural_composition") and not _enabled(model, "_natural_readout"):
        pixels = _footprints(scene["records"], region)
        # Include every participating core and its 3x3 head context, even
        # if only one of its pixels is visible in this measurement window.
        for xx, yy in pixels:
            x, y = max(0, min(x, int(xx.min())-1)), max(0, min(y, int(yy.min())-1))
            right = min(1024, max(right, int(xx.max())+2))
            bottom = min(768, max(bottom, int(yy.max())+2))
    rect = (x, y, right-x, bottom-y)
    records = [r for r in scene["records"] if _overlap(rect, r["rect"])]
    codes = _appearance(model, scene, records, latent) if overrides is None else overrides
    ground, core = _decode(model, scene, rect, latent)
    rgb, evidence = _compose(model, rect, records, codes, ground, core, pixels=pixels)
    base = evidence["maskedObjectRgbResiduals"][ROLES[0]]
    typed = sum(evidence["maskedObjectRgbResiduals"][r] for r in TYPED_ROLES)
    hd.require(rgb.dtype == torch.float32 and torch.isfinite(rgb).all(), "invalid spatial RGB")
    return tuple(v[0, :, top-y:top-y+height, left-x:left-x+width].contiguous()
                 for v in (rgb, ground, typed, base))


def render(model, window):
    """Native subject CNN, role heads and decoder. Run outside the Stage0 VJP scope."""
    return _render(model, window, _context(model, window["scene"]))

