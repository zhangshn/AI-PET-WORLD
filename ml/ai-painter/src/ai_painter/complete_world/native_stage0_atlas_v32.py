"""Generate train-only annotation sheets in native coordinates, never model output."""
import json, io
import numpy as np
from PIL import Image, ImageDraw
from .native_stage0_joint_data_v31 import read, sha
K=('tree','rock','shrub','grass_detail')
def contact(cfg,folder,args):
    inv=folder.parent/'inventory'
    maps=json.loads((inv/'maps.json').read_bytes())
    assert len(maps)==48
    sheets={k:Image.new('RGB',(12*96,8*112)) for k in K}
    sheets['ground']=Image.new('RGB',(12*96,4*112))
    rows={k:[] for k in sheets}
    for m in maps:
        im=Image.open(io.BytesIO(read(m['source'])))
        g=(inv/m['file']).read_bytes()
        assert sha(g)==m['geometry']
        with np.load(io.BytesIO(g),allow_pickle=False) as a:
            flags=a['flags']
            union=a['union']
        pack=json.loads(read(m['pack']))
        planes={i['id']:np.asarray(Image.open(io.BytesIO(read(i))))>0 for i in pack['channels']}
        good=~union&planes['terrain_grass']&planes['walkable']&~planes['collision']
        for plane in ('terrain_water','terrain_path_ground','terrain_shoreline','terrain_natural_boundary','terrain_mud_patch','terrain_tall_grass'):
            good&=~planes[plane]
        choices=[(int(good[y-40:y+40,x-40:x+40].sum()),-abs(x-512)-abs(y-384),x,y) for x in range(88,950,24) for y in range(88,696,24)]
        n,_,bx,by=max(choices)
        for k in sheets:
            if k=='ground':
                picks=[dict(id=0,x=bx-64,y=by-64,count=n)]
            else:
                group=[]
                for i,v in enumerate(m['instances']):
                    if v['kind']!=k: continue
                    a=flags[i]
                    area=((a&4)>0)
                    center=int(area[48:77,51:77].sum())
                    score=center+int(area.sum())*.06+v['occupied']*.3
                    group.append(dict(v,score=score))
                picks=sorted(group,key=lambda r:-r['score'])[:2]
                while len(picks)<2:picks.append(None)
            for v in picks:
                i=len(rows[k]);x=i%12*96;y=i//12*112
                if v is not None:
                    u=v['x']+16;w=v['y']+16
                    sheets[k].paste(im.crop((u,w,u+96,w+96)),(x,y))
                    pen=ImageDraw.Draw(sheets[k])
                    pen.text((x+1,y+97),f"{i} {m['slot']}/{v['id']}",fill='white')
                rows[k].append(dict(slot=m['slot'],v=v))
    docs={}
    for k,im in sheets.items():
        name=folder/(k+'.png')
        im.save(name)
        docs[k]=sha(name.read_bytes())
    with np.load(io.BytesIO(read(cfg['source']['labels'])),allow_pickle=False) as t:
        inventory={n:[list(t[n].shape),int(t[n].sum())] for n in t.files}
    with (folder/'reference.json').open('x') as h:json.dump(inventory,h)
    with (folder/'tiles.json').open('x') as h:json.dump(rows,h)
    return dict(hashes=docs,index=sha((folder/'tiles.json').read_bytes()))

def supplement(cfg,folder,args):
    """Review every unrepresented map and role. Dots mark the native 8px grid."""
    from .native_stage0_supervision_v32 import Catalog
    cat=Catalog(cfg['source'])
    meta={}
    roles=['object_tree','object_rock','object_vegetation']
    missing={role:[] for role in roles}
    for m,bg,items in cat.rows():
        for role in roles:
            if not any(r['role']==role and r['full'] for r in items):missing[role].append(m)
    for role,group in missing.items():
        for part in range(0,len(group),12):
            sheet=Image.new('RGB',(16*80,12*96))
            d=ImageDraw.Draw(sheet)
            name=role[7:]+str(part//12)
            for row,m in enumerate(group[part:part+12]):
                im=Image.open(io.BytesIO(read(m['source'])))
                with np.load(folder.parent/'inventory'/m['file'],allow_pickle=False) as a:flags=a['flags']
                picks=[]
                for j,v in enumerate(m['instances']):
                    if v['role']!=role:continue
                    safe=flags[j]&4!=0
                    picks.append((int(safe[40:78,45:83].sum()),v['id'],v,safe))
                for col,(_,k,v,safe) in enumerate(sorted(picks,reverse=True)[:16]):
                    x,y=v['x']+24,v['y']+24
                    tile=np.array(im.crop((x,y,x+80,y+80)))
                    tile[~safe[24:104,24:104]]//=4
                    u,t=80*col,96*row
                    sheet.paste(Image.fromarray(tile),(u,t))
                    for dy in range(8,80,8):
                        for dx in range(8,80,8):d.point((u+dx,t+dy),fill='#ff75ed')
                    d.text((u,t+80),f"{m['slot']}/{k} {v['kind'][:2]}",fill='white')
            path=folder/(name+'.png')
            sheet.save(path)
            meta[name]=sha(path.read_bytes())
    return meta

def inspect_sites(cfg,folder,args):
    from .native_stage0_supervision_v32 import Catalog,inner
    cat=Catalog(cfg['source'])
    maps={m['slot']:m for m in cat.maps.values()}
    picks=json.loads(read(args[0]))
    review=Image.new('RGB',(12*92,9*108))
    alt=Image.new('RGB',(16*92,8*108))
    a=ImageDraw.Draw(alt)
    pen=ImageDraw.Draw(review)
    cache={}
    failed=[]
    for n,(slot,k,x,y,role) in enumerate(picks):
        m=maps[slot]
        if slot not in cache:
            with np.load(folder.parent/'inventory'/m['file'],allow_pickle=False) as z:
                cache[slot]=(Image.open(io.BytesIO(read(m['source']))),z['flags'])
        im,flags=cache[slot]
        j=next(i for i,v in enumerate(m['instances']) if v['id']==k)
        v=m['instances'][j]
        assert v['role']=='object_'+role
        safe=(flags[j]&4)!=0
        Y,X=np.ogrid[:128,:128]
        body=safe&((X-x)**2+(Y-y)**2<=25)
        h=inner(body)
        if h.sum()<16:failed.append(n)
        left,top=v['x']+x-22,v['y']+y-22
        tile=np.array(im.crop((left,top,left+44,top+44)))
        edge=(body&~h)[y-22:y+22,x-22:x+22]
        tile[edge]=[255,64,192]
        u,t=n%12*92,n//12*108
        review.paste(Image.fromarray(tile).resize((88,88),0),(u,t))
        pen.text((u,t+88),f'{n} {slot}/{k}',fill='white')
    for row,slot in enumerate([155,160,162,171,191,194,169,173]):
        m=maps[slot]
        im,flags=cache[slot]
        for col,(j,v) in enumerate((i,v) for i,v in enumerate(m['instances']) if v['kind']=='rock'):
            tile=np.array(im.crop((v['x'],v['y'],v['x']+128,v['y']+128)))
            safe=flags[j]&4!=0
            tile[~safe]//=2
            u,t=col*92,row*108
            alt.paste(Image.fromarray(tile[18:108,19:109]),(u,t))
            a.text((u,t+90),str(slot)+'/'+str(v['id']),fill='white')
    review.save(folder/'sites.png')
    alt.save(folder/'other.png')
    return dict(failed=failed,images=[sha(p.read_bytes()) for p in sorted(folder.glob('*.png'))])

def unresolved(cfg,folder,args):
    from .native_stage0_supervision_v32 import Catalog,inner
    cat=Catalog(cfg['source'])
    tab=json.loads(read(args[0]))['B']
    rows={}
    for role,r in tab.items():
        page=Image.new('RGB',(12*92,len(r['missing'])*106))
        pen=ImageDraw.Draw(page)
        for row,slot in enumerate(r['missing']):
            m=next(m for m in cat.maps.values() if m['slot']==slot)
            im=Image.open(io.BytesIO(read(m['source'])))
            with np.load(folder.parent/'inventory'/m['file'],allow_pickle=False) as z:flags=z['flags']
            pool=[]
            for j,v in enumerate(m['instances']):
                if role!=v['role']:continue
                x,y=v['x'],v['y']
                tile=np.array(im.crop((x,y,x+128,y+128))).astype(float)
                safe=flags[j]&4!=0
                allowed=inner(inner(inner(inner(safe))))
                if not allowed.any():continue
                r1,g,b=tile.transpose(2,0,1)
                lum=(r1+2*g+b)*.25
                Y,X=np.ogrid[:128,:128]
                def box(z):
                    a=np.pad(z,((5,4),(5,4))).cumsum(0).cumsum(1)
                    return (a[9:,9:]-a[:-9,9:]-a[9:,:-9]+a[:-9,:-9])/81.
                dist=((Y-61)**2+(X-64)**2)**.5
                var=(box(lum**2)-box(lum)**2).clip(0)**.5
                if role=='object_rock':
                    likelihood=box((b>g*.65)&(b>r1*.55)&(b>23))*100+var*.3-dist*.55
                else:
                    likelihood=box((g>r1*1.08)&(g>b*1.1))*9+var*.5-dist*.65
                rank=np.where(allowed,likelihood,-1e6)
                y0,x0=np.unravel_index(rank.argmax(),rank.shape)
                pool.append((float(rank.max()),v,int(x0),int(y0),safe))
            for col,(score,v,i,j,safe) in enumerate(sorted(pool,key=lambda t:-t[0])[:12]):
                n=row*12+col
                x,y=v['x']+i,v['y']+j
                a=np.array(im.crop((x-22,y-22,x+22,y+22)))
                valid=np.array(Image.fromarray(safe).crop((i-22,j-22,i+22,j+22)))
                a[~valid]//=2
                u,t=92*col,106*row
                page.paste(Image.fromarray(a).resize((88,88),0),(u,t))
                for o in (-10,10):
                    pen.point((u+44+o,t+44),fill='#ff00ff')
                    pen.point((u+44,t+44+o),fill='#ff00ff')
                pen.text((u,t+88),f'{n} {slot}/{v["id"]}',fill='white')
                rows[role+'/'+str(n)]=[slot,v['id'],i,j]
        page.save(folder/(role+'.png'))
    path=folder/'index.json'
    path.write_text(json.dumps(rows))
    return dict(index=sha(path.read_bytes()),images={p.name:sha(p.read_bytes()) for p in folder.glob('*.png')})


def rock_review(cfg,folder,args):
    from .native_stage0_supervision_v32 import Catalog,inner
    cat=Catalog(cfg['source'])
    slots=json.loads(read(args[0]))['B']['object_rock']['missing']
    frames=[]
    for m in cat.maps.values():
        if m['slot'] not in slots:continue
        im=Image.open(io.BytesIO(read(m['source'])))
        with np.load(folder.parent/'inventory'/m['file'],allow_pickle=False) as z:flags=z['flags']
        for i,v in enumerate(m['instances']):
            if v['kind']!='rock':continue
            x,y=v['x'],v['y']
            raw=np.asarray(im.crop((x,y,x+128,y+128)))
            mask=flags[i]&4!=0
            assert int(mask.sum())==v['visibleLimit']
            tile=np.where(mask[:,:,None],raw,0)
            frames.append((m['slot'],v['id'],raw,tile,int(inner(mask).sum())))
    for start in range(0,len(frames),24):
        board=Image.new('RGB',(4*264,6*150))
        pen=ImageDraw.Draw(board)
        for i,(slot,k,raw,tile,n) in enumerate(frames[start:start+24]):
            u,t=i%4*264,i//4*150
            board.paste(Image.fromarray(raw),(u,t))
            board.paste(Image.fromarray(tile),(u+128,t))
            pen.text((u,t+128),f'{slot}/{k}   core limit {n}',fill='white')
        board.save(folder/f'raw{start}.png')
    return dict(count=len(frames),proof={f.name:sha(f.read_bytes()) for f in folder.glob('*.png')})

