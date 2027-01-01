"""V32 split-safe low and native loaders with a frozen per-position schedule."""
from .native_stage0_joint_data_v31 import (Release as Base, read, need, pixels, sha, layout, facts, region, HALO, SLOT)
from .native_stage0_supervision_v32 import Catalog,masksha,FOLDER
from PIL import Image
import numpy as np
import torch,json,io

class Release(Base):
    def __init__(self,source,review=False,plan=None):
        super().__init__(source,review)
        if not review:
            self.catalog=Catalog(source)
            self.plan=json.loads(read(plan)) if plan else None
            if self.plan is not None:
                need(self.plan['annotations']==self.catalog.sha,'label identity')
    def load(self,sid,epoch=1,focus=None,*,index=None):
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
        m=self.catalog.maps[sid]
        bg=np.zeros((768,1024),bool)
        for x,y in self.catalog.record['land'][str(m['slot'])]:
            bg[y-8:y+8,x-8:x+8]=True
        small_bg=torch.from_numpy(bg[2::4,2::4].copy()) & ~torch.stack(list(owned.values())).any(0)
        need(small_bg.any(),'background unavailable')
        sample.update(overlap=count>1,groundReview=small_bg,masks={})
        for item in m['instances']:
            annotations=self.catalog.label(m,item)
            if annotations is None:continue
            def lowmask(x):
                a=np.zeros_like(bg)
                y0,x0=item['y'],item['x']
                y1,x1=max(y0,0),max(x0,0)
                a[y1:y0+128,x1:x0+128]=x[y1-y0:min(128,768-y0),x1-x0:min(128,1024-x0)]
                return torch.from_numpy(a[2::4,2::4].copy())
            sm={k:lowmask(x) for k,x in annotations.items()}
            sm['body'] &= owned[item['role']] & ~(sm['other']|sm['shadow']|sm['uncertain'])
            if sm['body'].any():sample['masks'][item['id']]=sm
        if index is not None:
            assignment=self.plan['rows'][index]
            need(assignment['fullId']==sid and assignment['epoch']==epoch and assignment['step']==index+1 and focus is None,'supervision index')
            native,key=assignment['hd'],assignment['key']
        else:
            native=sid
            key=focus if focus is not None else next(v['id'] for v in m['instances'] if (m['slot'],v['id']) in self.catalog.sel)
            assignment=None
        if native!=sid:
            row=self.rows[native]
            pack=json.loads(read(row['pack']))
            table=pack['objectInstanceTable']
            im=Image.open(io.BytesIO(read(row['image'])))
            images=[Image.open(io.BytesIO(read(x))) for x in pack['channels']]
            need(tuple(x['id'] for x in pack['channels'])==self.order,'native order')
            env=pack['categoricalConditions']['ecologyPlan']
        m=self.catalog.maps[native]
        raw = torch.stack([pixels(x) for x in images])
        hd, large, overlaps = layout(raw,table,self.order,2)
        v=next(v for v in hd if v.instance_value==key)
        info=next(r for r in m['instances'] if r['id']==key)
        need((info['x'],info['y'],info['kind'])==(v.left,v.top,v.kind),'native geometry')
        masks=self.catalog.label(m,info)
        need(masks is not None,'no reviewed target')
        high=facts(raw,self.order,env,hd,large,2,v)
        valid=region(overlaps,v.top,v.left,128)==1
        valid &= high['gates'][v.role]
        valid[:HALO]=valid[-HALO:]=False
        valid[:,:HALO]=valid[:,-HALO:]=False
        labels={k:torch.from_numpy(a.copy()) for k,a in masks.items()}
        geometry=valid.clone()
        valid &= ~(labels['other']|labels['shadow']|labels['uncertain'])
        body=valid&labels['body']
        local=region(pixels(im).permute(2,0,1),v.top,v.left,128).contiguous()
        need(body.any(),'no safe target')
        meta=dict(sampleId=native,instance=key,role=v.role,kind=v.kind,left=v.left,top=v.top,
          raw=sha(local.numpy().tobytes()),ecology=env['landscapeType'],tableSha256=row['input']['instanceTableSha256'],
          label=masksha(np.stack(list(masks.values()))),usable=masksha(body.numpy()),valid=int(valid.sum()),
          body=int(body.sum()),support=int(high['gates'][v.role].sum()),occupied=info['occupied'],
          collision=info['collision'],source=row['image']['sha256'],pack=row['pack']['sha256'],occluded=int((region(overlaps,v.top,v.left,128)>1).sum()))
        if assignment:
            for field,attr in [('usable','usable'),('image','source'),('label','label'),('pack','pack'),('body','body'),('table','tableSha256'),('x','left'),('y','top'),('kind','kind')]:
                need(assignment[field]==meta[attr],('schedule mismatch',field))
            meta.update(step=index+1,epoch=epoch,repeat=assignment['occurrence'],fullId=sid)
        return sample,low,dict(image=local,inputs=high,geometry=geometry,valid=valid,masks={key:labels},meta=meta)
