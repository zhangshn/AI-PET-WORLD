"""One immutable release, separate model facts and train-only targets."""
import hashlib
import io
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image
import torch
from torch.nn import functional as F

from .native_stage_geometry_v1 import NativeStageGeometry
from .native_rgb_structured_object_cpu_v17 import OBJECT_DEPENDENT_GROUND_CHANNELS
from .object_feature_aggregation_v26_v2_cpu import validate_bound_object_views
from .native_rgb_complete_support_partition_v23_cpu import complete_typed_support_partition, TYPED_ROLES
from .object_appearance_regime_input_cpu import encode_season
from .object_ecology_regime_input_cpu import encode_ecology
from .terrain_ecology_native_recomputed_stage_v1 import terrain_contrast_basis
from .native_stage0_training import position

SLOT = "mvp64-slot164-objects-v5-20261020"
HALO = 12


def need(test, reason):
    if not test:
        raise ValueError(str(reason))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read(ref):
    data = Path(ref['path']).read_bytes()
    need(sha(data) == ref['sha256'], ref['path'])
    return data


def pixels(im):
    return torch.from_numpy(np.array(im)).float().div(255)


def region(x, top, left, size):
    h, w = x.shape[-2:]
    y, a = max(0, top), max(0, left)
    b, c = min(h, top+size), min(w, left+size)
    need(b > y and c > a, "window outside canvas")
    return F.pad(x[..., y:b, a:c], (a-left, left+size-c, y-top, top+size-b))


def order_views(views, sid):
    # Round robin by kind, cycle through the release identities without replacement.
    by_role = {}
    for v in views:
        key = sha(f'{sid}/{v.instance_value}/20260929'.encode())
        by_role.setdefault(v.role, []).append((key, v.instance_value))
    seq = [sorted(by_role[k]) for k in sorted(by_role)]
    return [group[i][1] for i in range(max(map(len, seq))) for group in seq if i < len(group)]


def layout(c, table, order, stage):
    geom = NativeStageGeometry(stage)
    views = validate_bound_object_views(c, table, order, geometry=geom)
    n = (32, 64, 128)[stage]
    masks = {k: torch.zeros_like(c[0], dtype=torch.bool) for k in TYPED_ROLES}
    count = torch.zeros_like(c[0], dtype=torch.int16)
    for v in views:
        y, x = max(0, v.top), max(0, v.left)
        b, a = min(c.shape[-2], v.top+n), min(c.shape[-1], v.left+n)
        support = v.support_mask[0, y-v.top:b-v.top, x-v.left:a-v.left].bool()
        masks[v.role][y:b, x:a] |= support
        count[y:b, x:a] += support
    cores = {k: c[None,None,order.index(k)] for k in masks}
    owned, _ = complete_typed_support_partition(cores, {k: m[None,None] for k,m in masks.items()}, geometry=geom)
    owned = {k: v[0,0].bool() for k,v in owned.items()}
    owned['object_footprints'] = c[order.index('object_footprints')].bool()
    return views, owned, count


def facts(c, order, env, views, owned, stage, selected=None):
    ground = c.clone()
    ground[[order.index(k) for k in OBJECT_DEPENDENT_GROUND_CHANNELS]] = 0
    detail = terrain_contrast_basis(ground[None], order, NativeStageGeometry(stage))[0]
    def crop(x):
        return x if selected is None else region(x, selected.top, selected.left, 128)
    rows = []
    for v in views if selected is None else [selected]:
        data = v.subject_conditions.clone()
        data[[order.index('coordinate_x'), order.index('coordinate_y')]] = 0
        support = v.support_mask.bool()
        n = support.shape[-1]
        legal = support & region(owned[v.role], v.top, v.left, n)
        rows.append(dict(kind=v.kind, role=v.role, key=v.instance_value, facts=data,
                         support=support, legal=legal, x=v.left if not stage else 0, y=v.top if not stage else 0))
    gates = {k:crop(m) for k,m in owned.items()}
    if selected is not None:
        for k in gates:
            if k == 'object_footprints':
                gates[k] = gates[k] & selected.subject_mask[0].bool()
            elif k == selected.role:
                gates[k] = gates[k] & selected.support_mask[0].bool()
            else:
                gates[k] = torch.zeros_like(gates[k])
    return dict(ground=crop(ground), detail=crop(detail), season=encode_season(env['season']),
                ecology=encode_ecology(env['landscapeType']), instances=rows, gates=gates)


class Release:
    def __init__(self, source, review=False):
        self.src = source
        manifest = json.loads(read(source['sourceRelease']))['identityPayload']
        self.order = tuple(manifest['channelOrder'])
        self.cont = manifest['continuousChannelIds']
        need(len(self.order)==23 and len(self.cont)==8, "channels")
        self.review = review
        if review:
            self.ids = json.loads(read(source['validationMembership']))['sampleIds']
            self.rows = {r['sampleId']:dict(id=r['sampleId'],pack=r['conditionPack'],image=r['sourceImage'])
                         for r in json.loads(read(source['review']))['rows']}
            need(len(self.ids)==8 and set(self.ids)==set(self.rows), "validation membership")
        else:
            data = json.loads(read(source['sourceOperands']))
            self.ids = json.loads(read(source['trainMembership']))['sampleIds']
            self.rows = {r['id']:r for r in data['inputs']}
            need(len(self.ids)==48 and self.ids==data['historicalTrainOrder'] and set(self.ids)==set(self.rows), "train membership")

    def at(self, i):
        need(not self.review, "no validation in updates")
        return position(self.ids, i)

    def load(self, sid, epoch=1, focus=None):
        row = self.rows[sid]
        pack = json.loads(read(row['pack']))
        im = Image.open(io.BytesIO(read(row['image'])))
        need(im.size==(1024,768) and im.mode=='RGB', 'raw target')
        table = pack['objectInstanceTable']
        planes = pack['channels']
        need(tuple(x['id'] for x in planes)==self.order, "conditional release order")
        images = [Image.open(io.BytesIO(read(x))) for x in planes]
        need(all(x.size==im.size and x.mode=='L' for x in images), "source plane")
        small = torch.stack([pixels(x.resize((256,192), Image.Resampling.BILINEAR if k in self.cont
                                              else Image.Resampling.NEAREST)) for k,x in zip(self.order, images, strict=True)])
        rgb = pixels(im.resize((256,192), Image.Resampling.LANCZOS)).permute(2,0,1).contiguous()
        env = pack['categoricalConditions']['ecologyPlan']
        views, owned, count = layout(small,table,self.order,0)
        low = facts(small,self.order,env,views,owned,0)
        sample = dict(sampleId=sid, split='validation' if self.review else 'train', image=rgb, conditions=small,
                      objectInstanceTable=table, appearance_regime=low['season'], ecology_regime=low['ecology'])
        if self.review:
            return sample, low, None
        for k in ('image','conditions','appearance_regime','ecology_regime'):
            need(sha(sample[k].contiguous().numpy().tobytes())==row['input'][k], ('bound operand',k,sid))
        raw = torch.stack([pixels(x) for x in images])
        hd, large, overlaps = layout(raw,table,self.order,2)
        schedule = order_views(hd, sid)
        labels = {}
        if sid == SLOT:
            with np.load(io.BytesIO(read(self.src['labels'])),allow_pickle=False) as data:
                for name in data.files:
                    if re.fullmatch('[0-9]{3}',name) and name+'_background' in data:
                        k = int(name)
                        labels[k] = {suffix or 'body':torch.from_numpy(data[name+('_'+suffix if suffix else '')].copy()).bool()
                                     for suffix in ('','background','shadow','other','uncertain') if name+('_'+suffix if suffix else '') in data}
            rich = sorted(k for k,m in labels.items() if m['background'].any() and m['body'].any())
            schedule = rich + [k for k in schedule if k not in rich]
        need(len(set(schedule))==len(hd), "instance identity")
        key = focus if focus is not None else schedule[(epoch-1)%len(schedule)]
        v = next(v for v in hd if v.instance_value==key)
        high = facts(raw,self.order,env,hd,large,2,v)
        def crop(x):
            return region(x,v.top,v.left,128)
        local_rgb = crop(pixels(im).permute(2,0,1)).contiguous()
        valid = crop(torch.ones_like(overlaps,dtype=torch.bool))
        valid[:HALO] = valid[-HALO:] = False
        valid[:,:HALO] = valid[:,-HALO:] = False
        others = (crop(overlaps)>v.support_mask[0].short())
        local_labels = {k:crop(m) for k,m in labels.get(key,{}).items()}
        for k in ('shadow','other','uncertain'):
            if k in local_labels:
                others |= local_labels[k]
        valid &= ~others
        small_masks = {k:{s:m[2::4,2::4].contiguous() for s,m in obj.items()} for k,obj in labels.items()}
        source = dict(sampleId=sid, instance=key, role=v.role, left=v.left, top=v.top,
                      schedule=schedule, raw=sha(local_rgb.numpy().tobytes()), ecology=env['landscapeType'],
                      tableSha256=row['input']['instanceTableSha256'], valid=int(valid.sum()),
                      visible=list(labels), collision=int(crop(raw[self.order.index('collision')]).sum()),
                      support=int(high['gates'][v.role].sum()), occupied=int(v.subject_mask.sum()),
                      occluded=int(others.sum()), body=int(local_labels['body'].sum()) if 'body' in local_labels else None)
        need(source['valid'] and source['support'], 'empty source')
        sample.update(masks=small_masks, overlap=count>1)
        return sample, low, dict(inputs=high, image=local_rgb, valid=valid,
                                 masks={key:local_labels} if local_labels else {}, meta=source)
