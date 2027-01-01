"""V32 split-safe low and native loaders with a frozen per-position schedule."""
from .native_stage0_joint_data_v31 import (Release as Base, read, need, pixels, sha, layout, facts, region, HALO, SLOT)
from .native_stage0_supervision_v32 import Catalog,masksha,FORMULA
from PIL import Image
import numpy as np
import torch,json,io

def window_digest(window):
    """Bind identity, model inputs and loss operands without feeding labels to the model."""
    import hashlib
    h=hashlib.sha256()
    def visit(value):
        if isinstance(value,torch.Tensor):
            h.update(str((value.dtype,tuple(value.shape))).encode())
            h.update(value.contiguous().numpy().tobytes())
        elif isinstance(value,dict):
            for k in sorted(value):
                visit(k)
                visit(value[k])
        elif isinstance(value,(list,tuple)):
            for item in value:visit(item)
        else:
            h.update(json.dumps(value,allow_nan=False).encode()+b'\n')
    visit(window)
    return h.hexdigest()

class Release(Base):
    @staticmethod
    def row_digest(row):
        return sha(json.dumps(row,sort_keys=True,allow_nan=False).encode())

    def __init__(self,source,review=False,plan=None,*,engineering=False):
        super().__init__(source,review)
        if not review:
            self.catalog=Catalog(source)
            self.plan=json.loads(read(plan)) if plan else None
            if self.plan is not None:
                need(self.plan['schema']=='native-coverage-3' and len(self.plan['rows'])==1152,'plan schema')
                need(engineering or self.plan['coverageReady'] is True,'incomplete coverage')
                self.pin=plan['sha256']
                self.row_pins=tuple(map(self.row_digest,self.plan['rows']))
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
            need(focus is None,'override prohibited')
            entries=self.entries(index,sid,epoch)
            sample['windowManifest']=[self.token(v) for v in entries]
            windows=tuple(self.native(v['hd'],v['key'],v) for v in entries)
            sample.update(windowBytes=list(map(window_digest,windows)),schedule=self.pin,position=index+1)
            return sample,low,windows
        need(self.plan is None,'missing schedule index')
        key=focus if focus is not None else next(v['id'] for v in m['instances'] if (m['slot'],v['id']) in self.catalog.sel)
        return sample,low,self.native(sid,key)

    def token(self,v):
        return sha(json.dumps([self.pin,{k:z for k,z in v.items() if k!='extra'}],sort_keys=True,allow_nan=False).encode())

    def entries(self,index,sid,epoch):
        need(self.plan and 0<=index<1152 and self.at(index)['sampleId']==sid and epoch==index//48+1,'index')
        row=self.plan['rows'][index]
        need(self.row_digest(row)==self.row_pins[index],'schedule modified')
        seq=[row,*row['extra']]
        seen=set()
        for n,v in enumerate(seq):
            pos=v['hd'],v['key']
            need(pos not in seen and v['hd'] in self.ids and (not n or 'extra' not in v),'duplicate or foreign')
            seen.add(pos)
            need((v['fullId'],v['epoch'],v['step'],v['ordinal'],v['windowCount'],v['windowWeight'])==
                 (sid,epoch,index+1,n,len(seq),1),'supervision index')
            need(v['annotationRelease']==self.catalog.sha and v['formula']==FORMULA and v['full'],'release')
        return seq

    def native_source(self,native):
        row=self.rows[native]
        pack=json.loads(read(row['pack']))
        table=pack['objectInstanceTable']
        im=Image.open(io.BytesIO(read(row['image'])))
        images=[Image.open(io.BytesIO(read(x))) for x in pack['channels']]
        need(im.mode=='RGB' and im.size==(1024,768) and all(x.size==im.size and x.mode=='L' for x in images),'native resolution')
        need(tuple(x['id'] for x in pack['channels'])==self.order,'native order')
        m=self.catalog.maps[native]
        need(m['source']==row['image'] and m['pack']==row['pack'] and m['channels']==[x['sha256'] for x in pack['channels']],'release identity')
        raw=torch.stack([pixels(x) for x in images])
        return native,im,pack['categoricalConditions']['ecologyPlan'],raw,*layout(raw,table,self.order,2)

    def native(self,native,key,assignment=None,*,source=None):
        row=self.rows[native]
        m=self.catalog.maps[native]
        identity,im,env,raw,hd,large,overlaps=source or self.native_source(native)
        need(identity==native,'source map')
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
            need((assignment['hd'],assignment['key'],assignment['slot'],assignment['role'])==(native,key,m['slot'],v.role),'instance')
            from .native_stage0_supervision_v32 import inner,diff,boundary_pairs
            core=inner(body.numpy())
            y=local.numpy().astype('float64').transpose(1,2,0)@np.array([.2126,.7152,.0722])
            metrics=diff(core,y)
            edges={k:len(p) for k,p in boundary_pairs(masks,geometry.numpy()).items()}
            d=metrics['1']
            need(assignment['core']==int(core.sum())>=16 and assignment['pairs']==d['h']+d['v']>=16 and
                 d['variance']>0 and d['rms']>0 and y[core].std()>0 and edges==assignment['boundary'],'effective mask')
            for scale,values in metrics.items():
                need(all(assignment['scales'][scale][k]==values[k] for k in ('h','v')),'pair counts')
            meta.update({k:assignment[k] for k in ('slot','step','epoch','ordinal','windowCount','windowWeight','fullId',
                'occurrence','annotationRelease','formula','core','pairs','boundary')},schedule=self.pin,token=self.token(assignment))
        return dict(image=local,inputs=high,geometry=geometry,valid=valid,masks={key:labels},meta=meta)
