"""Deterministic capacitated matching of train-only native crops to the original full stream."""
from collections import Counter
import json
from .native_stage0_joint_data_v31 import Release
from .native_stage0_supervision_v32 import Catalog,sha,need,FORMULA,K,FOLDER

def schedule(cfg,folder,args):
    store=Release(cfg['source'])
    cat=Catalog(cfg['source'])
    totals=Counter();eligible=[];maps=[];bad=[]
    for m,bg,items in cat.rows():
        counts=Counter(x['kind'] for x in m['instances'])
        totals.update(counts)
        pool=[x for x in items if x['full']]
        eligible.extend(pool)
        reasons=Counter()
        for v in m['instances']:
            match=next((a for a in items if a['key']==v['id']),None)
            if match and match['full']:continue
            cause='noReviewedPixels' if not match else 'insufficientInterior'
            if not v['visibleLimit']:cause='noSafeIntersection'
            reasons[cause]+=1
            bad.append(dict(slot=m['slot'],key=v['id'],kind=v['kind'],reason=cause,limit=v['visibleLimit']))
        maps.append(dict(id=m['id'],slot=m['slot'],counts={k:counts[k] for k in K},total=len(m['instances']),labels=len(items),
                         valid=len(pool),usableByKind=dict(Counter(a['kind'] for a in pool)),excluded=sum(reasons.values()),reasons=reasons,
                         ground=int(bg.sum()),source=m['source']['sha256'],table=m['table']))
    assert set(cat.maps)==set(store.ids)
    priority=cfg['math']['supervision']['priority']
    caps=dict(zip(K,[16,16,8,8],strict=True))
    for k in K:need(sum(v['kind']==k for v in eligible)>=caps[k],'insufficient diverse pool')
    def tag(v):return (v['slot'],v['key'])
    def jitter(s):return sha(('v32/20260929/'+str(s)).encode())
    count=Counter();eco=Counter();sizes=Counter();exposed=Counter();last={};rows=[]
    def binning(v):return v['kind'],v['core'].bit_length(),v['occupied'].bit_length()
    for epoch in range(1,25):
        origin=[store.at((epoch-1)*48+j)['sampleId'] for j in range(48)]
        need(set(origin)==set(store.ids),'split')
        chosen=[];seen=Counter()
        def rank(v):
            k=v['kind'];a=tag(v)
            return (count[a],seen[v['hd']],last.get(a,0),exposed[(k,v['slot'])],eco[(k,v['ecology'])],sizes[binning(v)],jitter((epoch,a)))
        for k in sorted(K,key=lambda k:sum(v['kind']==k for v in eligible)-caps[k]):
            pool=[v for v in eligible if v['kind']==k]
            for _ in range(caps[k]):
                v=min(pool,key=rank);pool.remove(v);chosen.append(v);seen[v['hd']]+=1
                eco[(k,v['ecology'])]+=1;sizes[binning(v)]+=1;exposed[(k,v['slot'])]+=1
        match={}
        for sid in origin:
            candidates=[r for r in chosen if r['hd']==sid]
            if candidates:
                v=min(candidates,key=lambda r:jitter((epoch,tag(r))))
                match[sid]=v;chosen.remove(v)
        for sid in origin:
            index=len(rows)+1
            if sid in match:v=match[sid]
            else:
                v=min(chosen,key=lambda r:(r['ecology']!=cat.maps[sid]['ecology']['landscapeType'],jitter((index,tag(r)))))
                chosen.remove(v)
            a=tag(v);count[a]+=1;last[a]=epoch
            rows.append(dict(v,step=index,epoch=epoch,fullId=sid,formula=FORMULA,occurrence=count[a],
                repeated=count[a]>1,same=v['hd']==sid,annotationRelease=cat.sha))
        assert not chosen
    tab={}
    for k in K:
        picks=[r for r in rows if r['kind']==k]
        hist=Counter(tag(r) for r in picks)
        tab[k]=dict(instances=totals[k],unique=len(hist),maps=len(set(r['hd'] for r in picks)),
            planned=len(picks),qualified=sum(r['full'] for r in picks),contourOnly=0,rgbOnly=0,withContour=sum(r['contour']>0 for r in picks),
            min=min(hist.values()),max=max(hist.values()),average=len(picks)/len(hist),ratio=len(hist)/totals[k],
            perEpoch=[sum(r['epoch']==e for r in picks) for e in range(1,25)])
    C=[dict(slot=a[0],key=a[1],kind=next(v['kind'] for v in eligible if tag(v)==a),count=n,steps=[v['step'] for v in rows if tag(v)==a]) for a,n in sorted(count.items())]
    D={str(key):[[r['step'] for r in rows if r['hd']==priority['sample'] and key==r['key'] and r['epoch']==e] for e in range(1,25)] for key in priority['ids']}
    need(all(sum(bool(x) for x in seq)>=8 for seq in D.values()),'priority sparse')
    E=dict(excluded=bad,replaced=[dict(step=r['step'],source=r['fullId'],chosen=tag(r),reason='stratified-allocation-no-remaining-same-map') for r in rows if not r['same']])
    output=dict(schema='v32-frozen-sequence-v1',annotations=cat.sha,formula=FORMULA,rows=rows,A=maps,B=tab,C=C,D=D,E=E)
    path=folder/'schedule.json'
    path.write_bytes(json.dumps(output,separators=(',',':'),allow_nan=False).encode())
    return dict(digest=sha(path.read_bytes()),B=tab,items=len(rows),same=sum(v['same'] for v in rows))

def extend(cfg,folder,args):
    """Preserve previously verified positions. Pending rows are never admissible."""
    from .native_stage0_joint_data_v31 import read
    from .native_stage0_joint_update_v32 import internal
    from .native_stage0_labels_v32 import crop
    import io,torch,numpy as np
    from PIL import Image
    old=json.loads(read(args[0]))
    proof=json.loads(read(args[1]))['body']
    need(proof['cleanup'] and proof['result']['summary']['digest']==args[0]['sha256'],'prior schedule')
    cat=Catalog(cfg['source'])
    src=Release(cfg['source'])
    roles=cfg['math']['heads']
    pools={};raw={k:set() for k in roles};catalog={};maps=[];unseen=[]
    for m,bg,items in cat.rows():
        slot=m['slot']
        image=np.asarray(Image.open(io.BytesIO(read(m['source']))))
        with np.load(FOLDER/'inventory'/m['file'],allow_pickle=False) as z:flags=z['flags']
        for j,v in enumerate(m['instances']):
            role=v['role']
            raw[role].add(slot)
            item=next((r for r in items if r['key']==v['id']),None)
            if not item or not item['full']:
                unseen.append(dict(slot=slot,key=v['id'],role=role,reason='noReviewedPixels' if not item else 'insufficientInterior'))
                continue
            masks={k:torch.from_numpy(a.copy()) for k,a in cat.label(m,v).items()}
            target=torch.from_numpy(crop(image,v).copy()).permute(2,0,1).float()/255
            valid=torch.from_numpy(flags[j]&4!=0)
            terms,audit=internal(target,target,masks,valid)
            d=audit['scales']['1']
            need((audit['interior'],audit['body'],d['horizontal'],d['vertical'],d['boundary'])==
                 (item['core'],item['body'],item['scales']['1']['h'],item['scales']['1']['v'],item['boundary']),'loss mask mismatch')
            need(d['targetVariance']>0 and d['targetRms']>0,'constant')
            item.update(losses=sorted(terms)+['hdImage'],gradientTargets=['core.appearance','object_rgb_heads.'+role,'detail_heads.'+role])
            catalog[slot,item['key']]=item
            pools.setdefault((role,slot),[]).append(item)
        maps.append(dict(slot=slot,sid=m['id'],ground=int(bg.sum()),byRole={r:dict(instances=sum(v['role']==r for v in m['instances']),
                    measured=len(pools.get((r,slot),[]))) for r in roles}))
    rows=[];counts=Counter()
    def add(row,item):
        k=item['slot'],item['key']
        counts[k]+=1
        return dict(item,step=row['step'],fullId=row['fullId'],epoch=row['epoch'],formula=FORMULA,annotationRelease=cat.sha,
                    occurrence=counts[k],repeated=counts[k]>1,same=item['hd']==row['fullId'])
    for i,r in enumerate(old['rows']):
        item=catalog[r['slot'],r['key']]
        need(r['step']==i+1 and r['epoch']==i//48+1 and r['fullId']==src.at(i)['sampleId'],'position')
        for k in ('hd','label','body','core','scales','usable','x','y','pack','image','table'):need(item[k]==r[k],k)
        rows.append(dict(add(r,item),extra=[]))
    need(len(rows)==1152,'length')
    for role in roles:
        for n,slot in enumerate(sorted(s for r,s in pools if r==role)):
            items=pools[role,slot]
            for e in range(1+n%3,25,3):
                chunk=rows[(e-1)*48:e*48]
                if any(r['slot']==slot and r['role']==role for r in chunk):continue
                item=min(items,key=lambda v:(counts[slot,v['key']],v['key']))
                row=min(chunk,key=lambda r:(len(r['extra']),r['fullId']!=item['hd'],r['role']==role,r['step']))
                row['extra'].append(add(row,item))
    # Compute occurrences chronologically, including extra windows.
    counts.clear()
    allrows=[]
    for r in rows:
        ids=set()
        for v in [r,*r['extra']]:
            k=v['slot'],v['key']
            need(k not in ids,'duplicate instance')
            ids.add(k);counts[k]+=1
            v.update(occurrence=counts[k],repeated=counts[k]>1)
            allrows.append(v)
    def exposure(seq):
        hits=sorted(set(v['epoch'] for v in seq))
        gap=max(b-a-1 for a,b in zip([0]+hits,hits+[25]))
        return dict(epochs=hits,count=len(seq),maxAbsent=gap,passes=len(hits)>=8 and gap<=2)
    tab={}
    for role in roles:
        selected=[r for r in allrows if r['role']==role]
        perMap={s:exposure([v for v in selected if v['slot']==s]) for s in sorted(raw[role])}
        nc=len(raw[role])
        perEpoch=[len({v['slot'] for v in selected if v['epoch']==e}) for e in range(1,25)]
        missing=[s for s,r in perMap.items() if not r['count']]
        tab[role]=dict(raw=nc,measured=nc-len(missing),annotated=sum((role,s) in pools for s in raw[role]),missing=missing,
                       reservedNc=nc,plannedMaps=nc-len(missing),perMap=perMap,perEpoch=perEpoch,
                       planned=len(selected),minimum=max(8*nc,24*min(16,nc)),
                       passes=all(v['passes'] for v in perMap.values()) and min(perEpoch)>=min(16,nc))
    priority={k:exposure([v for v in allrows if v['slot']==164 and v['key']==k]) for k in (2,36,38)}
    ready=all(v['passes'] for v in [*priority.values(),*tab.values()])
    def stats(seq):
        return dict(internal=len(seq),color=len(seq),background=sum(v['background']>0 for v in seq),
            contour=sum(v['contour']>0 for v in seq),**{k:sum(v['boundary'][k]>0 for v in seq) for k in ('inside','outside','direct','bridge')})
    out=dict(schema='native-coverage-2',prior=args[0],annotations=cat.sha,formula=FORMULA,coverageReady=ready,
        rows=rows,A=maps,B=tab,C=[dict(slot=s,key=k,count=n) for (s,k),n in sorted(counts.items())],D=priority,E=unseen,
        windows=stats(allrows),original=stats(rows),blocks=[stats([v for v in allrows if j<v['step']<=j+24]) for j in range(0,1152,24)])
    path=folder/'schedule.json'
    path.write_text(json.dumps(out,allow_nan=False,separators=(',',':')))
    return dict(digest=sha(path.read_bytes()),ready=ready,windows=out['windows'],missing={k:v['missing'] for k,v in tab.items()})

