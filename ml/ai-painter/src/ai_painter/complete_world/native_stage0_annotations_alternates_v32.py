import numpy as np
from PIL import Image, ImageDraw
import io,json
from .native_stage0_annotations_ground_v32 import ground,read,sha
def alternatives(cfg,folder,args):
    inv=folder.parent/'inventory'
    maps=json.loads((inv/'maps.json').read_bytes())
    records={}
    b=Image.new('RGB',(64*16,80*len(args)))
    d=ImageDraw.Draw(b)
    for j,slot in enumerate(args):
        m=next(m for m in maps if m['slot']==slot)
        im=Image.open(io.BytesIO(read(m['source'])))
        g=(inv/m['file']).read_bytes()
        assert sha(g)==m['geometry']
        good=ground(json.loads(read(m['pack'])),np.load(io.BytesIO(g),allow_pickle=False)['union'])
        land=np.lib.stride_tricks.sliding_window_view(good,(24,24))[::8,::8].all((2,3))
        pix=np.array(im)
        patches=np.lib.stride_tricks.sliding_window_view(pix,(24,24),axis=(0,1))[::8,::8][land]
        green=patches[:,:,4:20,4:20].astype(float)
        r,c,z=green.mean((2,3)).T
        score=c-abs(c-r-15)*.6-green.std((2,3)).mean(1)*2
        xy=np.argwhere(land)*8+12
        seq=[]
        for n in np.argsort(-score):
            y,x=xy[n].tolist()
            if any(abs(x-a)+abs(y-h)<60 for a,h in seq): continue
            i=len(seq)
            tile=im.crop((x-16,y-16,x+16,y+16)).resize((64,64),Image.Resampling.NEAREST)
            b.paste(tile,(i*64,j*80))
            d.text((i*64,j*80+64),f'{slot}/{i}',fill='white')
            seq.append([x,y])
            if len(seq)==16:break
        records[str(slot)]=seq
    b.save(folder/'choices.png')
    path=folder/'alt.json'
    path.write_text(json.dumps(records))
    return dict(index=sha(path.read_bytes()),samples=sha((folder/'choices.png').read_bytes()))
