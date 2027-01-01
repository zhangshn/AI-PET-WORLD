"""Training split inventory. Footprints and support are never labels."""
import io, json, re, os, hashlib
from pathlib import Path
import numpy as np
from PIL import Image
import torch
from .native_stage0_joint_data_v31 import Release, layout, read, pixels, region, SLOT, sha, HALO
from .object_instance_supervision_cpu import ROLE_BY_KIND

def collect(cfg,folder,args):
    src=Release(cfg['source'])
    maps=[]
    for sid in src.ids:
        rec=src.rows[sid]
        raw=read(rec['image'])
        im=Image.open(io.BytesIO(raw))
        pack=json.loads(read(rec['pack']))
        table=pack['objectInstanceTable']
        assert im.mode=='RGB' and im.size==(1024,768)
        assert tuple(v['id'] for v in pack['channels'])==src.order
        planes=[Image.open(io.BytesIO(read(v))) for v in pack['channels']]
        assert all(i.size==im.size and i.mode=='L' for i in planes)
        c=torch.stack([pixels(z) for z in planes])
        views,gates,count=layout(c,table,src.order,2)
        assert len(views)==len(table)
        collision=c[src.order.index('collision')].bool()
        identity=np.asarray(planes[src.order.index('object_instance')])
        array=np.asarray(im)
        rows=[]
        masks=[]
        slot=int(re.search('slot-?([0-9]+)',sid).group(1))
        name=str(slot)+'.npz'
        for v in views:
            item=next(x for x in table if x['value']==v.instance_value)
            assert item['kind']==v.kind and ROLE_BY_KIND[v.kind]==v.role
            def cut(x):
                return region(x,v.top,v.left,128)
            gate=cut(gates[v.role]) & v.support_mask[0].bool()
            overlap=cut(count)>1
            safe=gate & ~overlap
            safe[:HALO]=safe[-HALO:]=False
            safe[:,:HALO]=safe[:,-HALO:]=False
            own=v.subject_mask[0].bool()
            coll=cut(collision)
            assert int(own.sum())==int((identity==v.instance_value).sum())
            masks.append(sum(z.numpy().astype(np.uint8)<<k for k,z in enumerate((gate,overlap,safe,own,coll))))
            rows.append(dict(id=v.instance_value,kind=v.kind,role=v.role,footprint=item['footprint'],blocks=item['blocksMovement'],
                occupied=int(own.sum()),collision=int((coll&own).sum()),x=v.left,y=v.top,
                support=int(gate.sum()),overlap=int((overlap&gate).sum()),visibleLimit=int(safe.sum()),
                edge=min(v.top,v.left,768-v.top-128,1024-v.left-128)<0))
        # Store only geometry. Reference pixels never become generator inputs.
        territory=torch.stack(list(gates.values())).any(0).numpy()
        with (folder/name).open('xb') as dest:
            np.savez_compressed(dest,flags=np.stack(masks),union=territory)
        maps.append(dict(id=sid,slot=slot,source=rec['image'],pack=rec['pack'],channels=[i['sha256'] for i in pack['channels']],
            ecology=pack['categoricalConditions']['ecologyPlan'],table=rec['input']['instanceTableSha256'],
            geometry=sha((folder/name).read_bytes()),file=name,instances=rows))
    assert len(maps)==48 and len(set(m['slot'] for m in maps))==48
    path=folder/'maps.json'
    with path.open('x',encoding='utf8') as h:
        json.dump(maps,h,separators=(',',':'))
    return dict(maps=len(maps),objects=sum(len(m['instances']) for m in maps),digest=sha(path.read_bytes()))
