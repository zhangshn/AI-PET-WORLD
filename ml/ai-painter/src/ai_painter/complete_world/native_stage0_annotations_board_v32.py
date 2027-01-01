"""Explicit review grids. All coordinates use the displayed native crop, before magnification."""
import numpy as np
from PIL import Image,ImageDraw
import json,io
from .native_stage0_joint_data_v31 import read,sha
def ground(pack,union):
    planes={i['id']:np.asarray(Image.open(io.BytesIO(read(i))))>0 for i in pack['channels']}
    good=~union&planes['terrain_grass']&planes['walkable']&~planes['collision']
    for plane in ('terrain_water','terrain_path_ground','terrain_shoreline','terrain_natural_boundary','terrain_mud_patch','terrain_tall_grass'):
        good&=~planes[plane]
    return good
def board(cfg,folder,args):
    inv=folder.parent/'inventory'
    maps=json.loads((inv/'maps.json').read_bytes())
    picks=json.loads((folder.parent/'contact'/'tiles.json').read_bytes())
    choices=args[0]
    index={}
    paper=Image.new('RGB',(48*4*6,8*64))
    for j,m in enumerate(maps):
        im=Image.open(io.BytesIO(read(m['source'])))
        a=np.array(im).astype('int16')
        pack=json.loads(read(m['pack']))
        raw=(inv/m['file']).read_bytes()
        assert sha(raw)==m['geometry']
        good=ground(pack,np.load(io.BytesIO(raw),allow_pickle=False)['union'])
        def total(arr):
            q=np.pad(arr.astype('float64'),((1,0),(1,0))).cumsum(0).cumsum(1)
            return (q[32:,32:]+q[:-32,:-32]-q[32:,:-32]-q[:-32,32:])[::8,::8]
        luma=(a[:,:,0]*3+a[:,:,1]*6+a[:,:,2])/10
        mean=total(luma)/1024.
        variance=total(luma*luma)/1024.-mean**2
        score=np.sqrt(variance.clip(0))+np.abs(mean-np.median(luma[good]))*.15
        legal=total(good)==1024
        options=[]
        for n in range(4):
            pos=np.where(legal,score,np.inf)
            if not legal.any():break
            y,x=np.unravel_index(pos.argmin(),pos.shape)
            options.append([int(x*8+16),int(y*8+16)])
            legal[max(0,y-8):y+9,max(0,x-8):x+9]=False
        index[str(m['slot'])]=options
        px,py=j%6*192,j//6*64
        for k,(x,y) in enumerate(options):
            paper.paste(im.crop((x-24,y-24,x+24,y+24)),(px+48*k,py))
        pen=ImageDraw.Draw(paper)
        pen.text((px,py+48),str(m['slot']),fill='white')
    paper.save(folder/'bg.png')
    for kind,indices in choices.items():
        grid=Image.new('RGB',(6*196,((len(indices)+5)//6)*212))
        for i,j in enumerate(indices):
            item=picks[kind][j];v=item['v']
            m=next(m for m in maps if m['slot']==item['slot'])
            im=Image.open(io.BytesIO(read(m['source'])))
            x=v['x']+16;y=v['y']+16
            tile=im.crop((x,y,x+96,y+96)).resize((192,192),Image.Resampling.NEAREST)
            u=i%6*196;t=i//6*212
            grid.paste(tile,(u,t))
            pen=ImageDraw.Draw(grid)
            for b in range(0,96,8):
                pen.line((u+2*b,t+188,u+2*b,t+191),fill='#FF66FF')
                pen.line((u,t+2*b,u+3,t+2*b),fill='#FF66FF')
                for c in range(8,96,8):pen.point((u+2*b,t+2*c),fill='#ff66ff')
            pen.text((u,t+193),f"{j} {item['slot']}/{v['id']}",fill='white')
        grid.save(folder/(kind+'.png'))
    record=folder/'review.json'
    record.write_text(json.dumps(dict(options=index,choices=choices)))
    return dict(index=sha(record.read_bytes()),paper=sha((folder/'bg.png').read_bytes()))
