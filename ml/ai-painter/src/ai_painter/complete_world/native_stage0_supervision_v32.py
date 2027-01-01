"""V32 pixel authority. Labels/targets are never included in a scene."""
from pathlib import Path
import io,json
import numpy as np
import torch
from PIL import Image
from .native_stage0_joint_data_v31 import need,sha,read,HALO
from .native_stage0_labels_v32 import paint,crop,inner,diff
from .native_stage0_annotations_ground_v32 import ground
from .native_stage0_atlas_v32 import K

RELEASE='data/ai-painter/system-governance/native-stage0-v32-reviewed-pixels.json'
FOLDER=Path('.runtime/ai-painter/native-stage0-formal-training/stage0-native-256-supervision-v32/preparation')
FORMULA='native-structure-v32.2'
def masksha(a):
    return sha(np.ascontiguousarray(a,dtype=np.uint8).tobytes())
def raster(record,legacy,v):
    full=record['origin']=='pixel-review-164'
    if full:
        name=str(record['key']).zfill(3)
        need(record['slot']==164 and name in legacy,'invalid reference')
        return {k or 'body':crop(legacy[name+('_'+k if k else '')].astype(bool),v) for k in ('','background','shadow','other','uncertain')}
    if record['origin']=='reviewed-core':
        x,y=record['center']
        need(record['radius']==4 and 16<=x<112 and 16<=y<112,'core radius')
        yy,xx=np.ogrid[:128,:128]
        return {'body':(xx-x)**2+(yy-y)**2<=16,**{k:np.zeros((128,128),bool) for k in ('background','shadow','other','uncertain')}}
    need(record['origin']=='native-interior','unsupported mask')
    return {'body':paint(record['polygon']),**{k:np.zeros((128,128),bool) for k in ('background','shadow','other','uncertain')}}
def lowground(record,m,pack,union):
    valid=ground(pack,union)
    pixels=np.zeros_like(valid)
    for x,y in record['land'][str(m['slot'])]:
        need(valid[y-12:y+12,x-12:x+12].all(),'unclear ground')
        pixels[y-8:y+8,x-8:x+8]=True
    need(pixels.any(),'missing background')
    return pixels
def analyze(m,v,r,flags,rgb,legacy):
    need(m['slot']==r['slot'] and v['id']==r['key'] and v['kind']==r['kind'] and r['table']==m['table']
         and r['xy']==[v['x'],v['y']] and m['source']['sha256']==r['image'],'annotation anchor')
    masks=raster(r,legacy,v)
    physical=flags&8!=0
    overlap=flags&2!=0
    valid=(flags&4!=0)&~(masks['shadow']|masks['other']|masks['uncertain'])
    body=masks['body']&valid
    bg=masks['background']&valid
    need(not (body&bg).any(),'ambiguous')
    core=inner(body)
    y=crop(rgb,v).astype('float64')@np.array([.2126,.7152,.0722])/255
    scales=diff(core,y)
    count=lambda a:int(a.sum())
    edges={k:len(v) for k,v in boundary_pairs(masks,flags&4!=0).items()}
    contour=sum(edges.values())
    exterior=edges['direct']
    d=scales['1'];pairs=d['h']+d['v']
    complete=count(core)>=16 and pairs>=16 and d['variance'] is not None and d['variance']>0 and d['rms']>0
    return dict(hd=m['id'],slot=m['slot'],key=v['id'],kind=v['kind'],role=v['role'],ecology=m['ecology']['landscapeType'],
                subtype='bamboo' if m['slot']==164 and v['kind']=='tree' else None,
                x=v['x'],y=v['y'],image=r['image'],table=r['table'],pack=m['pack']['sha256'],
                origin=r['origin'],label=masksha(np.stack(list(masks.values()))),trusted=count(masks['body']),usable=masksha(body),
                body=count(body),core=count(core),scales=scales,pairs=pairs,amplitude=d['rms'],targetStd=float(y[core].std()) if core.any() else None,
                support=v['support'],collision=v['collision'],occupied=count(physical),overlap=count(overlap),other=count(masks['other']),
                shadow=count(masks['shadow']),unknown=count(~(masks['body']|masks['background']|masks['other']|masks['shadow'])),
                border=v['edge'],boundary=edges,uncertain=count(masks['uncertain']),exterior=exterior,contour=contour,background=count(bg),full=bool(complete),terms=dict(contour=bool(contour),
                horizontal=bool(d['h']),vertical=bool(d['v']),amplitude=bool(complete),correlation=bool(complete),
                hdImage=bool(body.any()),multiscale=any(scales[str(k)]['h']+scales[str(k)]['v']>0 for k in (2,4))))
class Catalog:
    def __init__(self,src):
        self.ref=Path(RELEASE).read_bytes()
        self.record=json.loads(self.ref)
        extra=Path(RELEASE.replace('reviewed-pixels','supplement')).read_bytes()
        doc=json.loads(extra)
        need(read(doc['old'])==self.ref,'prior labels')
        for k in ('src','evidence','proof'):read(doc[k])
        review=doc['second']
        for f in [review['index'],review['proof'],*review['images']]:read(f)
        index=json.loads(read(review['index']))
        sites=json.loads(read(doc['src']))
        for r in doc['selected']:
            i=r['row']
            reviewed=index[i] if isinstance(i,str) else sites[i][:4]
            need([r['slot'],r['key'],*r['center']]==reviewed,'review location mismatch')
        self.record['selected'].extend(doc['selected'])
        self.sha=sha(self.ref+extra)
        self.legacy=np.load(io.BytesIO(read(src['labels'])),allow_pickle=False)
        self.sel={(r['slot'],r['key']):r for r in self.record['selected']}
        need(len(self.sel)==len(self.record['selected']),'duplicate labels')
        self.maps={m['id']:m for m in json.loads(read(self.record['basis'][-1]))}
    def label(self,m,v):
        r=self.sel.get((m['slot'],v['id']))
        return None if r is None else raster(r,self.legacy,v)
    def rows(self):
        for m in self.maps.values():
            geom=(FOLDER/'inventory'/m['file']).read_bytes()
            need(sha(geom)==m['geometry'],'geometry identity')
            with np.load(io.BytesIO(geom),allow_pickle=False) as a:
                bg=lowground(self.record,m,json.loads(read(m['pack'])),a['union'])
                rgb=np.asarray(Image.open(io.BytesIO(read(m['source']))))
                flags=a['flags']
                items=[]
                for i,v in enumerate(m['instances']):
                    record=self.sel.get((m['slot'],v['id']))
                    if record is not None:
                        items.append(analyze(m,v,record,flags[i],rgb,self.legacy))
                yield m,bg,items

def boundary_pairs(masks,valid):
    """Return ordered (inner, outer) endpoints within one reviewed instance.
    Require two trusted sites per side, contiguous normal, no clipping or
    intervening unlabeled, occluded, other or shadow sites. No wraparound.
    """
    shape=valid.shape
    pairs={k:set() for k in ('inside','outside','direct','bridge')}
    if not masks['background'].any():return {k:np.empty((0,2),dtype=np.int64) for k in pairs}
    trusted=valid&~(masks['other']|masks['shadow']|masks['uncertain'])
    b=masks['body']&trusted
    g=masks['background']&trusted
    uncertain=masks['uncertain']&valid&~(masks['shadow']|masks['other']|masks['body']|masks['background'])
    body_core=inner(b)
    back_core=inner(g)
    rim=b&~inner(masks['body'])
    outer=g&~inner(masks['background'])
    idx=np.arange(b.size).reshape(shape)
    for axis in range(2):
        for sign in (-1,1):
            def shifted(a,d):
                d*=sign
                r=np.roll(a,-d,axis=axis)
                if d:r.swapaxes(0,axis)[slice(-d,None) if d>0 else slice(None,-d)]=0
                return r
            def append(name,sel,u,v):
                pairs[name].update(zip(shifted(idx,u)[sel].tolist(),shifted(idx,v)[sel].tolist()))
            append('inside',rim&shifted(body_core,-1),-1,0)
            append('outside',outer&shifted(back_core,1),0,1)
            append('direct',b&shifted(g,1),0,1)
            corridor=rim&shifted(body_core,-1)
            for d in (2,3,4):
                corridor &= shifted(uncertain,d-1)
                append('bridge',corridor&shifted(outer,d)&shifted(back_core,d+1),0,d)
    return {k:np.asarray(sorted(v),dtype=np.int64).reshape(-1,2) for k,v in pairs.items()}

