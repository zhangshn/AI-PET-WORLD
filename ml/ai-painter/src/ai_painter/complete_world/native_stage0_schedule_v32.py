"""Deterministic capacitated matching of train-only native crops to the original full stream."""
from collections import Counter
import json
from .native_stage0_joint_data_v31 import Release
from .native_stage0_supervision_v32 import Catalog,sha,need,FORMULA,K,FOLDER

def _primary(cfg):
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
    from .native_stage0_joint_data_v31 import SLOT
    priority=dict(sample=SLOT,ids=cfg['math']['coverage']['priority'])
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
    # Final exposure includes the extra windows below.
    E=dict(excluded=bad,replaced=[dict(step=r['step'],source=r['fullId'],chosen=tag(r),reason='stratified-allocation-no-remaining-same-map') for r in rows if not r['same']])
    output=dict(schema='v32-frozen-sequence-v1',annotations=cat.sha,formula=FORMULA,rows=rows,A=maps,B=tab,C=C,D=D,E=E)
    return output

def extend(cfg,folder,args):
    """Preserve previously verified positions. Pending rows are never admissible."""
    from .native_stage0_joint_data_v31 import read
    from .native_stage0_joint_update_v32 import internal
    from .native_stage0_labels_v32 import crop
    import io,torch,numpy as np
    from PIL import Image
    need(not args and 'correctionLabels' in cfg['source'],'current corrected release required')
    old=_primary(cfg)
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
        for k in ('hd','x','y','pack','image','table','role','kind'):need(item[k]==r[k],k)
        if not cat.sel[r['slot'],r['key']].get('augment'):
            for k in ('label','body','core','scales','usable'):need(item[k]==r[k],k)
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
    # Protect each priority instance independently, even when two share a role.
    for key in cfg['math']['coverage']['priority']:
        item=catalog[164,key]
        last=0
        for epoch in range(1,25):
            chunk=rows[(epoch-1)*48:epoch*48]
            if any(v['slot']==164 and v['key']==key for r in chunk for v in [r,*r['extra']]):
                last=epoch
            elif epoch-last>=3:
                row=min(chunk,key=lambda r:(len(r['extra']),r['fullId']!=item['hd'],r['step']))
                row['extra'].append(add(row,item))
                last=epoch
    # Compute occurrences chronologically, including extra windows.
    counts.clear()
    allrows=[]
    for r in rows:
        ids=set()
        for ordinal,v in enumerate([r,*r['extra']]):
            v.update(ordinal=ordinal,windowWeight=1,windowCount=1+len(r['extra']))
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
                       passes=nc==48 and all(v['passes'] for v in perMap.values()) and min(perEpoch)>=16)
    priority={k:exposure([v for v in allrows if v['slot']==164 and v['key']==k]) for k in (2,36,38)}
    ready=all(v['passes'] for v in [*priority.values(),*tab.values()])
    def stats(seq):
        return dict(internal=len(seq),color=len(seq),background=sum(v['background']>0 for v in seq),
            contour=sum(v['contour']>0 for v in seq),**{k:sum(v['boundary'][k]>0 for v in seq) for k in ('inside','outside','direct','bridge')})
    for role,rec in tab.items():
        for s,ex in rec['perMap'].items():
            records=[v for v in allrows if v['role']==role and v['slot']==s]
            ex['byEpoch']=[dict(primary=sum(v['epoch']==e and not v['ordinal'] for v in records),
                                extra=sum(v['epoch']==e and bool(v['ordinal']) for v in records)) for e in range(1,25)]
    for a in maps:
        a['labels']=[v for (s,k),v in catalog.items() if a['slot']==s]
        a['excluded']=[v for v in unseen if a['slot']==v['slot']]
        a['review']=cat.exclusions.get(str(a['slot']))
    detail=[]
    for m in cat.maps.values():
        for v in m['instances']:
            s,k=m['slot'],v['id']
            steps=[r['step'] for r in allrows if (r['slot'],r['key'])==(s,k)]
            detail.append(dict(slot=s,key=k,role=v['role'],kind=v['kind'],count=len(steps),repeats=max(0,len(steps)-1),steps=steps))
    for k,t in priority.items():
        t['byEpoch']=[[v['step'] for v in allrows if v['slot']==164 and v['key']==k and v['epoch']==e] for e in range(1,25)]
    exclusions=dict(excluded=unseen,replacements=old['E']['replaced'],uncovered=[x for x in detail if not x['count']],
        missing={role:t['missing'] for role,t in tab.items()},review=cat.exclusions)
    out=dict(schema='native-coverage-3',prior=cfg['source']['sourceRelease'],annotations=cat.sha,formula=FORMULA,coverageReady=ready,
        rows=rows,A=maps,B=tab,C=detail,D=priority,E=exclusions,
        byKind={k:stats([v for v in allrows if v['kind']==k]) for k in K},
        windows=stats(allrows),original=stats(rows),blocks=[stats([v for v in allrows if j<v['step']<=j+24]) for j in range(0,1152,24)])
    path=folder/'schedule.json'
    path.write_text(json.dumps(out,allow_nan=False,separators=(',',':')))
    return dict(digest=sha(path.read_bytes()),ready=ready,windows=out['windows'],missing={k:v['missing'] for k,v in tab.items()})


def verify_plan(cfg,folder,args):
    """Read every source plane and rebuild coverage independently of the allocator."""
    import torch
    from .native_stage0_joint_data_v32 import Release as Scheduled,read
    from .native_stage0_joint_update_v32 import internal
    pin,terminal=args
    proof=json.loads(read(terminal))['body']
    need(proof['cleanup'] and proof['result']['summary']['digest']==pin['sha256'],'plan origin')
    loader=Scheduled(cfg['source'],plan=pin,engineering=True)
    plan=loader.plan
    rows=[]
    for i in range(1152):
        rows.extend(loader.entries(i,loader.at(i)['sampleId'],i//48+1))
    seen=Counter()
    for v in rows:
        pos=v['slot'],v['key']
        seen[pos]+=1
        need(v['occurrence']==seen[pos] and v['repeated']==(seen[pos]>1),'chronology')
    results=[];instances=[];per_role={};candidates=[]
    for sid in loader.ids:
        m=loader.catalog.maps[sid]
        slot=m['slot']
        source=loader.native_source(sid)
        _,_,_,_,views,_,counts=source
        need(len(views)==len(m['instances']),'source instance count')
        for v in views:
            key=v.instance_value
            records=[r for r in rows if (r['hd'],r['key'])==(sid,key)]
            instances.append(dict(slot=slot,key=key,role=v.role,kind=v.kind,count=len(records),
                repeats=max(len(records)-1,0),steps=[a['step'] for a in records]))
            per_role.setdefault(v.role,{}).setdefault(slot,Counter())
            if not records:
                need((slot,key) not in loader.catalog.sel or
                     any(e['slot']==slot and e['key']==key for e in plan['E']['excluded']),'unused label')
                continue
            # Only identical, byte-bound native inputs may reuse the same loss measurement.
            h=loader.native(sid,key,records[0],source=source)
            masks=h['masks'][key]
            target=h['image']
            terms,stats=internal(target,target,masks,h['geometry'])
            d=stats['scales']['1']
            need(stats['interior']>=16 and d['horizontal']+d['vertical']>=16 and d['targetVariance']>0 and
                 d['targetRms']>0 and all(torch.isfinite(t) for t in terms.values()),'invalid interior')
            variable={'extra','ordinal','windowCount','step','epoch','occurrence','repeated','fullId','same'}
            def invariant(r):return {k:x for k,x in r.items() if k not in variable}
            for r in records:
                need(invariant(r)==invariant(records[0]) and r['core']==stats['interior'] and r['body']==stats['body']
                     and r['boundary']==d['boundary'] and set(r['losses'])==set(terms)|{'hdImage'},'loaded supervision')
                results.append(dict(step=r['step'],ordinal=r['ordinal'],token=loader.token(r),slot=slot,key=key,
                    role=v.role,kind=v.kind,raw=h['meta']['raw'],mask=h['meta']['usable'],core=stats['interior'],
                    horizontal=d['horizontal'],vertical=d['vertical'],boundary=d['boundary'],variance=d['targetVariance']))
                per_role[v.role][slot][r['epoch'],int(r['ordinal']>0)]+=1
            candidates.append(dict(slot=slot,key=key,meta=h['meta'],stats=stats,terms=list(terms)))
        del source,views,counts
        (folder/'progress.txt').write_text(str(slot))
    need(len(results)==len(rows),'lost window')
    need(sorted(instances,key=lambda v:(v['slot'],v['key']))==sorted(plan['C'],key=lambda v:(v['slot'],v['key'])),'C')
    def longest(seq):
        return max(map(len,''.join('1' if x else '0' for x in seq).split('1')))
    totals={}
    for role,slots in per_role.items():
        B=plan['B'][role]
        need(len(slots)==B['reservedNc']==B['raw'],'denominator')
        hist={};missing=[]
        for slot,hits in slots.items():
            epochs=[dict(primary=hits[e,0],extra=hits[e,1]) for e in range(1,25)]
            n=[sum(x.values()) for x in epochs]
            gap=longest(n)
            if not sum(n):missing.append(slot)
            stored=B['perMap'][str(slot)]
            need(stored['byEpoch']==epochs and stored['count']==sum(n) and stored['maxAbsent']==gap,'B')
            hist[slot]=dict(epochs=epochs,total=sum(n),gap=gap,covered=sum(bool(x) for x in n))
        sizes=[sum(bool(x[e,0]+x[e,1]) for x in slots.values()) for e in range(1,25)]
        ok=len(slots)==48 and min(sizes)>=16 and all(v['gap']<=2 and v['covered']>=8 for v in hist.values())
        need(B['passes']==ok and sizes==B['perEpoch'] and sorted(missing)==B['missing'],'B audit')
        group=[v for v in results if v['role']==role]
        totals[role]=dict(raw=len(slots),qualifiedMaps=len(slots)-len(missing),missing=sorted(missing),slots=hist,
            primary=sum(not x['ordinal'] for x in group),extra=sum(bool(x['ordinal']) for x in group),windows=len(group),
            perEpoch=sizes,min=min(t['total'] for t in hist.values()),max=max(t['total'] for t in hist.values()),
            maxAbsent=max(t['gap'] for t in hist.values()),passes=ok,
            boundary={k:sum(x['boundary'][k]>0 for x in group) for k in ('inside','outside','direct','bridge')})
    for key in (2,36,38):
        epochs=[[v['step'] for v in results if v['slot']==164 and v['key']==key and (v['step']-1)//48==i] for i in range(24)]
        need(epochs==plan['D'][str(key)]['byEpoch'] and longest(epochs)<=2 and sum(map(bool,epochs))>=8,'D')
    ready=all(t['passes'] for t in totals.values())
    need(ready==plan['coverageReady'],'qualification status')
    results.sort(key=lambda r:(r['step'],r['ordinal']))
    evidence=dict(plan=pin,ready=ready,roles=totals,measurements=candidates,windows=results,positions=1152,instances=instances,
        priority=plan['D'],kinds=dict(Counter(x['kind'] for x in results)),maxWindows=max(Counter(x['step'] for x in results).values()))
    f=folder/'audit.json'
    f.write_text(json.dumps(evidence,allow_nan=False,separators=(',',':')))
    return dict(digest=sha(f.read_bytes()),plan=pin,ready=ready,windows=len(results),measured=len(candidates))
