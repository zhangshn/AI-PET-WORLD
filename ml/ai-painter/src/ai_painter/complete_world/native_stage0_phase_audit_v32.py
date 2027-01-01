"""Checkpoint read-only, train split only. Fold adjacent spatial energy by phase."""
import io,json,sys,torch,numpy as np
from .native_stage0_joint_data_v31 import Release,read,sha
from .native_stage0_joint_v31 import Renderer
from .native_stage0_joint_update_v31 import luma
from .isolated_rock_background_proxy_v1 import targets

def spectrum(z):
    a=z.detach().float().cpu().numpy().astype(float)
    if a.ndim==3:a=a[None]
    out=[]
    for axis in (2,3):
        diff=np.diff(a,axis=axis)
        signal=np.abs(diff).mean(axis=(0,1,5-axis))
        power=np.square(np.abs(np.fft.rfft(signal-signal.mean())))
        phase={}
        for k in (2,4,8,16):
            if len(signal)<k:continue
            b=np.array([signal[i::k].mean() for i in range(k)])
            phase[str(k)]=dict(response=b.tolist(),std=float(b.std()),
                     fraction=float(power[min(len(power)-1,round(len(signal)/k))]/(power.sum() or 1)))
        out.append(dict(mean=float(a.mean()),std=float(a.std()),rms=float(np.sqrt(np.mean(diff**2))),phase=phase))
    return out

def trace(net,scene,image,raw=None,legacy=False):
    layers={}
    names={id(v):k.removeprefix('core.core.terrain.') for k,v in net.named_modules()}
    target=net.core.core.terrain
    labels={id(getattr(target,n).layers):n for n in ('base_stem','down_1','down_2','bottleneck','decode_1','decode_2','decode_3','full_resolution_detail')}
    def watch(frame,event,z):
        if event!='return' or not torch.is_tensor(z) or z.ndim!=4:return
        loc=frame.f_locals
        if legacy and frame.f_code.co_name=='forward':
            k=names.get(id(loc.get('self')),'')
            if k and '.' not in k:layers[k]=z.detach()
            if isinstance(loc.get('self'),torch.nn.GroupNorm) and k:
                layers[k+'.pre']=loc['input'].detach()
                layers[k+'.post']=z.detach()
        if frame.f_code.co_name=='layers' and id(loc.get('seq')) in labels:
            layers[labels[id(loc['seq'])]]=z.detach()
        if frame.f_code.co_name=='group':
            name=names.get(id(loc.get('norm')))
            if name and 'appearance' not in name:
                layers[name+'.pre']=loc['x'].detach()
                layers[name+'.post']=z.detach()
    sys.setprofile(watch)
    try:
        if legacy:
            pred,ev=net(raw['conditions'][None],raw['objectInstanceTable'],appearance_regime=raw['appearance_regime'],ecology_regime=raw['ecology_regime'],return_evidence=True)
        else:pred,ev=net(scene)
    finally:sys.setprofile(None)
    basis=scene['detail']
    layers.update(input=scene['ground'],basis=basis,terrain=ev['terrainRgb'],final=pred,target=image,residual=pred-image[None])
    assert torch.isfinite(pred).all()
    rec=dict(season=scene['season'].tolist(),ecology=scene['ecology'].tolist(),
             layers={k:spectrum(z) for k,z in layers.items()},mae=float((pred-image).abs().mean()))
    if raw is not None and not legacy:
        target,mask,records=targets(raw,net.order,ev)
        if mask.any():
            rec['proxyPixels']=int(mask.sum())
            rec['proxyVsActual']=float((target-image).abs()[mask.expand_as(target)].mean())
    return rec,pred
def audit(cfg,folder,args):
    src=Release(cfg['source'])
    spec=json.loads(read(args[2]))['math']
    report={}
    for i in (0,1):
        st=torch.load(io.BytesIO(read(args[i])),map_location='cpu',weights_only=True)
        if i:
            assert st['step']==st['d']==st['g']==1152
        else:
            assert st['counts']==dict(generator=1152,discriminator=1152)
        net=Renderer(src.order,spec)
        state=st['models'][0]
        if not i:
            from .terrain_ecology_native_recomputed_stage_v1 import build_fresh_terrain_ecology_native_recomputed_stage
            from .native_stage_geometry_v1 import NativeStageGeometry
            net=build_fresh_terrain_ecology_native_recomputed_stage(geometry=NativeStageGeometry(0),condition_channel_order=src.order,capability=spec['backbone'])
        net.load_state_dict(state,strict=True);net.eval()
        for sid in (src.ids[0],next(k for k in src.ids if 'slot164-' in k)):
            sample,scene,hi=src.load(sid,1)
            full,pred=trace(net,scene,sample['image'],sample,not i)
            if not i and 'slot164-' in sid:
                from PIL import Image
                assert np.array_equal(np.rint(255*pred[0].permute(1,2,0).numpy()),np.asarray(Image.open(io.BytesIO(read(args[3]))).convert('RGB')))
            entry=dict(full=full,sha256=sha(pred.numpy().tobytes()),state=args[i]['sha256'])
            if i:
                patch,_=trace(net,hi['inputs'],hi['image'])
                entry.update(hd=patch,meta=hi['meta'])
            report[str(30+i)+'/'+sid]=entry
    path=folder/'phases.json'
    path.write_text(json.dumps(report,allow_nan=False))
    return dict(digest=sha(path.read_bytes()),rows=list(report))
