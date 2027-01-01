"""Reviewed train-only interior scribbles. Neither legal support nor open terrain proves ownership."""
import json,io
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
from .native_stage0_joint_data_v31 import read,sha
from .native_stage0_annotations_ground_v32 import ground
from .native_stage0_atlas_v32 import K

def crop(a,v):
    i,j=v['x'],v['y']
    a=np.pad(a,((128,128),(128,128))+((0,0),)*(a.ndim-2))
    return a[j+128:j+256,i+128:i+256]

def paint(pts):
    a=Image.new('1',(128,128))
    ImageDraw.Draw(a).polygon([z+16 for z in pts],fill=1)
    return np.asarray(a)

def norm(mask):
    return int(mask.sum())

def inner(a):
    return np.lib.stride_tricks.sliding_window_view(np.pad(a,1), (3,3)).all((2,3))

def diff(core,u):
    out={}
    for d in (1,2,4):
        samples=[]
        for axis,k in ((1,'h'),(0,'v')):
            mask=core.T if axis else core
            values=u.T if axis else u
            ok=np.lib.stride_tricks.sliding_window_view(mask,d+1,axis=0).all(-1)
            b=(values[d:]-values[:-d])[ok]
            samples.append(b)
        z=np.concatenate(samples)
        out[str(d)]=dict(h=len(samples[0]),v=len(samples[1]),rms=float(np.mean(z*z)**.5) if z.size else None,
                         variance=float(z.var()) if z.size else None)
    return out

def audit(cfg,folder,args):
    prep=folder.parent
    inv=prep/'inventory'
    doc=json.loads(Path(args[0]).read_bytes())
    for ref in doc['evidence']: read(ref)
    maps=json.loads((inv/'maps.json').read_bytes())
    legacy=np.load(io.BytesIO(read(doc['legacy'])),allow_pickle=False)
    rows=[];neg=[];targets=[]
    cards=Image.new('RGB',(12*112,8*130))
    land=Image.new('RGB',(12*112,12*76))
    for m in maps:
        slot=m['slot']
        im=Image.open(io.BytesIO(read(m['source'])))
        a=np.asarray(im)
        raw=(inv/m['file']).read_bytes()
        assert sha(raw)==m['geometry']
        g=np.load(io.BytesIO(raw),allow_pickle=False)
        flags=g['flags']
        good=ground(json.loads(read(m['pack'])),g['union'])
        for x,y in doc['background'][str(slot)]:
            assert good[y-16:y+16,x-16:x+16].all()
            i=len(targets);u=i%12*112;t=i//12*76
            tile=im.crop((x-16,y-16,x+16,y+16)).resize((64,64),Image.Resampling.NEAREST)
            land.paste(tile,(u,t))
            pen=ImageDraw.Draw(land);pen.rectangle((u+14,t+14,u+49,t+49),outline='#fc8fff')
            pen.text((u+66,t+16),f'{i}\n{slot}',fill='white')
            targets.append(dict(slot=slot,x=x,y=y))
        for j,v in enumerate(m['instances']):
            item=next((x for x in doc['objects'] if x['slot']==slot and x['key']==v['id']),None)
            name=str(v['id']).zfill(3)
            old=slot==164 and name in legacy and legacy[name].any()
            if not (item or old):continue
            f=flags[j]
            safe=(f&4)>0
            valid=safe.copy()
            q=crop(a,v)
            visible=np.zeros_like(valid)
            if old:
                masks={k:crop(legacy[name+('_'+k if k else '')].astype(bool),v) for k in ('','background','shadow','other','uncertain')}
                visible=masks['']
                valid &= ~(masks['shadow']|masks['other']|masks['uncertain'])
                if item:
                    raw_mask=paint(item['outline'])
                    known=visible&valid
                    for dx,dy in ((0,0),(32,0),(-32,0),(0,32),(0,-32)):
                        z=np.roll(raw_mask,(dx,dy),(1,0)) & valid
                        neg.append(dict(key=v['id'],dx=dx,dy=dy,positive=norm(z&known),false=norm(z&~visible),
                            missed=norm(known&~z),boundary=norm(z&~inner(visible)),neighbor=norm(z&masks['other']),
                            bg=norm(z&masks['background']),unfilteredOther=norm(np.roll(raw_mask,(dx,dy),(1,0))&masks['other'])))
            else:
                assert item['kind']==v['kind']
                visible=paint(item['outline'])
            b=visible&valid
            core=inner(b)
            y=q.astype('float64')@np.array([.2126,.7152,.0722])/255
            scales=diff(core,y)
            h=scales['1']
            n=len(rows)
            i=n%12*112;t=n//12*130
            tile=Image.fromarray(q[30:86,36:92]).resize((112,112),Image.Resampling.NEAREST)
            arr=np.array(tile)
            edge=b&~inner(b)
            arr[edge[30:86,36:92].repeat(2,0).repeat(2,1)]=[255,96,255]
            cards.paste(Image.fromarray(arr),(i,t))
            ImageDraw.Draw(cards).text((i,t+113),f"{n} {slot}/{v['id']} {v['kind'][:2]}",fill='white')
            rows.append(dict(slot=slot,key=v['id'],kind=v['kind'],legacy=bool(old),visible=norm(visible),body=norm(b),
                             occupied=norm(b&((f&8)>0)),interior=norm(core),overlap=norm(visible&((f&2)>0)),scales=scales,
                             eligible=bool(norm(core)>=16 and h['h']+h['v']>=16 and h['variance'] and h['variance']>0)))
    cards.save(folder/'cores.png')
    land.save(folder/'land.png')
    report=folder/'audit.json'
    report.write_text(json.dumps(dict(rows=rows,negative=neg,background=targets)))
    return dict(rows=len(rows),usable={k:sum(1 for z in rows if z['kind']==k and z['eligible']) for k in K},
                land=len(targets),sha=sha(report.read_bytes()),bodies=sha((folder/'cores.png').read_bytes()),ground=sha((folder/'land.png').read_bytes()))
