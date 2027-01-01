"""Isolated CPU counterfactual. Does not export a trainable state."""
import io,json
import torch
from .native_stage0_joint_v32 import Renderer
from .native_stage0_joint_data_v32 import Release,read,sha
from .native_stage0_phase_audit_v32 import trace
def compare(cfg,folder,args):
    src=Release(cfg['source'])
    net=Renderer(src.order,cfg['math'])
    st=torch.load(io.BytesIO(read(args[0])),map_location='cpu',weights_only=True)
    assert st['step']==st['g']==st['d']==1152
    own=net.state_dict()
    old=st['models'][0]
    changed=set(own)-set(old)
    assert changed=={'detail_heads.object_vegetation.weight'} and not own[next(iter(changed))].any()
    net.load_state_dict(dict(old,**{k:own[k] for k in changed}),strict=True)
    net.eval()
    results={}
    for n,key in ((146,19),(164,36),(183,32),(188,2)):
        sid=next(s for s in src.ids if 'slot'+str(n)+'-' in s)
        sample,scene,window=src.load(sid,focus=key)
        records={}
        for condition in ('original','balanced'):
            default=net.forward
            net.forward=lambda s:default(s,balanced=condition=='balanced')
            r,pred=trace(net,scene,sample['image'],sample)
            b=sample['groundReview']
            r['backgroundMae']=float((pred[0]-sample['image']).abs()[:,b].mean())
            r['backgroundPixels']=int(b.sum())
            r['digest']=sha(pred.numpy().tobytes())
            records[condition]=r
            net.forward=default
        results[sid]=records
    path=folder/'control.json'
    path.write_text(json.dumps(results,allow_nan=False))
    return dict(digest=sha(path.read_bytes()),maps=len(results),params=len(net.parameter_schema),numbers=sum(p.numel() for p in net.parameters()))
