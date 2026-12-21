"""Opt-in train research. Canonical, target-free 2-D transport at both native scales.

The existing renderer and its state schema remain untouched. The candidate context
keeps the original terrain path and per-instance encodings. Only the resulting
object field and its logit composition are replaced, explicitly, for the B arm.
"""
from contextlib import contextmanager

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


def _transport(z, kernel):
    """Batched separable, signed-axis transport. Never pool across directions."""
    def plane(y, x):
        return (y[:, None] @ z) @ x[:, None].transpose(-2, -1)
    near = plane(*kernel[:2])
    far = plane(*kernel[2:])
    # Balance weak and strong channels without window-dependent statistics.
    joint = near + far
    return joint * torch.rsqrt(.01 + joint.square().mean(dim=1, keepdim=True))


def _spatial_detail(z, taper):
    """Whole-instance statistic, before cropping or overlap accumulation.

    Remove the channel mean on the permitted support. The same RMS floor
    as transport bounds the extra gain by 10, including constant patches.
    """
    area = taper.sum((-2, -1), keepdim=True).clamp_min(1e-6)
    center = (z * taper).sum((-2, -1), keepdim=True) / area
    ac = z - center
    variance = (ac.square().mean(1, keepdim=True) * taper).sum((-2, -1), keepdim=True) / area
    return ac * torch.rsqrt(.01 + variance)


def _field(records, codes, role, region, ground, *, detail=False, intrinsic_detail=False):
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
    # Opacity depends on the learned appearance itself. This is predicted at
    # every point; the external silhouette and supervision never enter here.
    taper = upload([r["taper"] for r in planes])[:, None]
    strength = torch.sigmoid(z[:, :1]-z[:, 1:2])
    weight = taper*strength
    area = upload([r["permit"] for r in planes])[:, None]
    inner = upload([r["inner"] for r in planes])[:, None]
    data = torch.cat((z*weight, weight, area, inner), dim=1)
    if detail:
        stats = upload([_intrinsic_taper(r) for r in planes])[:, None] if intrinsic_detail else taper
        data = torch.cat((data, _spatial_detail(z, stats) * weight), dim=1)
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


def _delta(head, feature, alpha):
    # Remove the exact zero-feature logit of a 3x3 / SiLU / 1x1 head.
    # Retain a learned feature-dependent color component, including final bias.
    first, _, last = head
    bias = first.bias
    dc = F.linear(bias*torch.sigmoid(bias), last.weight[:, :, 0, 0], last.bias)
    response = head(feature)
    modulation = torch.tanh(feature.mean(dim=1, keepdim=True))
    centered = response - dc[None, :, None, None]*(1-modulation)
    return torch.tanh(centered)*alpha


def _compose(model, region, records, codes, ground, core, *, intrinsic_detail=False):
    masks, fields, alpha, residual = {}, {}, {}, {}
    inner = torch.zeros_like(core)
    typed = torch.zeros_like(ground)
    detail = getattr(model, "_natural_r1_detail", False)
    for role in TYPED_ROLES:
        data = _field(records, codes, role, region, ground, detail=detail,
                      intrinsic_detail=intrinsic_detail)
        weight = data[:, 8:9]
        masks[role] = data[:, 9:10] > 0
        fields[role] = data[:, :8] / weight.clamp_min(.25)
        alpha[role] = weight.clamp(max=1)
        inner = inner + data[:, 10:11]
        value = fields[role]
        if detail:
            # Do not feed the added signal to footprint, opacity or terrain.
            value = value + data[:, 11:] / weight.clamp_min(.25)
        residual[role] = _delta(model.object_rgb_heads[role], value, alpha[role])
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
    residual[footprint] = base
    total = base+typed
    rgb = torch.sigmoid(torch.logit(ground.clamp(1e-5, 1-1e-5))+total)
    rgb = torch.where(sum(masks.values()).bool(), rgb, ground)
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
            active.append((args[0], codes))

    def finish(_, args, kwargs, result):
        return_evidence = wants_evidence.pop()
        table = args[1] if len(args) > 1 else kwargs["instance_table"]
        _, ev = result
        hd.require(len(active) == int(bool(table)), "spatial appearance invocation")
        views, features = active.pop() if active else ([], [])
        ground = ev["terrainRgb"]
        h, w = ground.shape[2:]
        hd.require((w, h) == (256, 192), "B requires the registered Stage0 world")
        records, _ = _layout(views, table, 4, ev["typedSupportOwnerMasks"])
        codes = {v.instance_value: z for v, z in zip(views, features, strict=True)}
        rgb, spatial = _compose(model, (0, 0, w, h), records, codes, ground,
                                ev["responsibilityConditions"][ROLES[0]])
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
    n, p = len(views), 128
    def broadcast(x):
        return x[:, :, None, None].expand(n, -1, p, p)
    axis = torch.linspace(-1, 1, p, device=latent.device)
    yy, xx = torch.meshgrid(axis, axis, indexing="ij")
    uv = torch.stack((xx, yy))[None].expand(n, -1, -1, -1)
    kinds = latent.new_tensor([[float(v.kind == k) for k in OBJECT_KINDS] for v in views])
    patches = torch.cat([_latent(latent, (v.left, v.top, p, p)) for v in views])
    support = torch.stack([v.support_mask for v in views]).to(latent)
    facts = torch.stack([v.subject_conditions for v in views]).to(latent)
    inputs = torch.cat((facts, support, uv, patches, broadcast(kinds)), dim=1)
    app = model.core.core.appearance.base.layers
    season, ecology = (broadcast(scene[k][None].to(latent)) for k in ("season", "ecology"))
    cond = _conv(app[0].season_branch, season) + _conv(app[0].ecology_branch, ecology)
    values = torch.tanh(_layers(app, inputs, cond))*support
    return {v.instance_value: z for v, z in zip(views, values, strict=True)}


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
    rect = (x, y, min(1024, left+width+halo)-x, min(768, top+height+halo)-y)
    records = [r for r in scene["records"] if _overlap(rect, r["rect"])]
    codes = _appearance(model, scene, records, latent) if overrides is None else overrides
    ground, core = _decode(model, scene, rect, latent)
    rgb, evidence = _compose(model, rect, records, codes, ground, core)
    base = evidence["maskedObjectRgbResiduals"][ROLES[0]]
    typed = sum(evidence["maskedObjectRgbResiduals"][r] for r in TYPED_ROLES)
    hd.require(rgb.dtype == torch.float32 and torch.isfinite(rgb).all(), "invalid spatial RGB")
    return tuple(v[0, :, top-y:top-y+height, left-x:left-x+width].contiguous()
                 for v in (rgb, ground, typed, base))


def render(model, window):
    """Native subject CNN, role heads and decoder. Run outside the Stage0 VJP scope."""
    return _render(model, window, _context(model, window["scene"]))

