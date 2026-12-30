"""Lossless evidence, optimizer boundaries and inputs, CPU only."""
from copy import deepcopy
from contextlib import nullcontext
import json
import os
from tempfile import TemporaryDirectory
from pathlib import Path
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import patch
import zlib
import numpy as np
import torch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import painter_independence_164 as study
import painter_hd_joint_164 as worker
import painter_spatial_164 as spatial
from ai_painter.complete_world.stage4_semantic_transport_v2 import FORMAL_CONDITION_CHANNEL_ORDER as ORDER


def continuation_fixture(first,arms):
    keys="both failure storage jobs time cumulative cpu finite learning neighbors stable state signal cleanup unconsumed active"
    def branch():
        return dict(tests=[dict(key=k,scale=s,reduction=.08 if k=="002" else 0)
                           for k in ("002","036","038") for s in (1,4)])
    return dict(first=first,eligible=True,gates=dict.fromkeys(keys.split(),True),rockFailures=[],
                measured=[dict(arm=a,vsB10=branch(),vsZero=branch()) for a in arms])


def projection_case():
    net=torch.nn.ParameterList([torch.nn.Parameter(torch.tensor([[[[.16]],[[.22]],[[.34]]]])) for _ in range(109)])
    def branch(indices):
        return sum(net[i] for i in sorted(indices))/len(indices)
    ground=branch(study.FIXED)
    typed=branch(study.SHARED|study.ONLY)
    raw=branch(study.ONLY)
    effective=study.sj._footprint_chroma(raw,torch.logit(ground)+typed)
    evidence=dict(terrainRgb=ground,objectResidualSum=typed+effective)
    local=(None,ground,typed,effective)
    return net,evidence,local,raw


class TestContinuousStudy(unittest.TestCase):
    def test_matching_resume_arm(self):
        ref=dict(parent="B10",before="F")
        row=dict(arm="J",parent="B10",before="J",prior="J27",start=27,initial="J-state")
        policy=dict(runId=study.PAIRED_ID,storageContract=dict(adjustment=study.c.STORAGE_K),segments=[8,8],
                    recovery=dict(window=dict(depth=17),commits={
            "J":dict(arm="J",checkpoint="J27",end=27,state="J-state")}))
        study.verify_pending_entry(policy,"first","J",row,ref)
        for wrong in (dict(parent="B11"),dict(prior="F27"),dict(initial="F-state"),
                      dict(arm="F"),dict(start=26)):
            with self.assertRaises(ValueError):
                study.verify_pending_entry(policy,"first","J",{**row,**wrong},ref)
        with self.assertRaises(ValueError):
            study.verify_pending_entry({},"first","J",row,ref)
        study.verify_pending_entry({},"first","J",dict(row,before="F"),ref)

    def test_storage_and_resume_1673_k(self):
        c=study.c
        u=c.MIB
        base=dict(learning=2176,records=48,shared=8088,maximum=8192,isolation=4096,
                  calibration=640,engineeringTemporary=80,confirmation=128)
        need=dict(history=1013531310,isolation=4096*u,calibration=640*u,confirmation=128*u,
                  engineeringTemporary=80*u,records=48*u,withoutRecords=1860002424)
        ext=dict(authority=c.STORAGE_K_PIN,scope=c.STORAGE_K,current=base,need=need)
        meter=dict(logical=4096*u,physical=4209618608,retained=need["history"],calibrationBytes=640*u,extension=ext)
        def allocate():
            return c.paired_allocation(meter,study.PAIRED_ID,c.EXTENSION_1644)
        limits=allocate()
        self.assertEqual([limits[k]//u for k in ("package","records","shared","maximum")],[2176,48,8088,8192])
        need.update(records=49*u+1,withoutRecords=2400*u+1)
        raised=allocate()
        self.assertEqual(raised["package"],2451*u)
        self.assertEqual(raised["maximum"],raised["shared"])
        self.assertGreater(raised["shared"],8192*u)
        ext["authority"]="wrong"
        with self.assertRaises(Exception):
            allocate()
        p=dict(recovery=dict(window=dict(depth=17)),runId=study.PAIRED_ID,storageContract=limits,segments=[8,8])
        with patch.object(study.w,"ID",study.PAIRED_ID):
            self.assertEqual(study.stage_bounds(p,"first"),(27,35))
            self.assertEqual(study.stage_bounds(p,"last"),(35,43))
            p["recovery"]["window"]["depth"]=82
            with self.assertRaises(Exception):
                study.stage_bounds(p,"first")

    def test_supervised_control_and_reservations(self):
        c=study.c
        for run in (study.PAIRED_ID,c.TIMING_ID):
            meter=dict(logical=4096*c.MIB,physical=1922357912,retained=1005615092,calibrationBytes=640*c.MIB)
            limits=c.paired_allocation(meter,run,c.EXTENSION_1644)
            self.assertEqual(limits["shared"],6456*c.MIB)
            self.assertEqual(limits["isolation"],4096*c.MIB)
            with self.assertRaises(Exception):
                c.paired_allocation(dict(meter,physical=4096*c.MIB+1),run,c.EXTENSION_1644)
        w=study.w
        ticket=dict(control=dict(request=7500,jobStop=8000,escalate=8750,confirm=9000))
        self.assertEqual(w.supervised_deadline(ticket,w.SUPERVISED_WINDOW,9),7.5)
        ticket["control"]["escalate"]=8500
        with self.assertRaises(Exception):
            w.supervised_deadline(ticket,w.SUPERVISED_WINDOW,9)

    def test_depth_schedule_and_storage(self):
        c=study.c
        rev=c.EXTENSION_1642
        policy=dict(runId=study.PAIRED_ID,storageContract=dict(revision=rev),segments=[49,48])
        arms=["F","J"]
        points,calls=study.segment_schedule(c.paired_segments(policy),arms,True)
        self.assertEqual(points,[10,11,59,107])
        self.assertEqual(calls["last"],[109,144,161])
        for bad in [[1,96],[50,48],[97,0],[5,True],[49,48,1]]:
            with self.assertRaises(Exception):
                c.paired_segments(dict(policy,segments=bad))
        for run in (study.PAIRED_ID,c.TIMING_ID):
            meter=dict(logical=2057*c.MIB,physical=0,retained=1005408766,calibrationBytes=640*c.MIB)
            self.assertEqual(c.paired_allocation(meter,run,rev)["shared"],4408*c.MIB)
            for key,n in (("physical",2057*c.MIB+1),("logical",2816*c.MIB),("calibrationBytes",639*c.MIB)):
                with self.assertRaises(Exception):
                    c.paired_allocation(dict(meter,**{key:n}),run,rev)

    def test_observe_rocks_but_verify_both_arms(self):
        arms=["F","J"]
        gate=continuation_fixture("first",arms)
        gate.update(observationOnly=True,changes=[[0,.07,.07,0,0,0,0] for _ in range(4)])
        for row in gate["measured"]:
            row["protected"]=True
            for item in row["vsB10"]["tests"]:
                item["reduction"]=0 if item["key"]=="002" else -.07
            for scale in (1,4):
                gate["rockFailures"].append(dict(arm=row["arm"],anchor="vsB10",scale=scale,increase036=.07,increase038=.07))
        study.verify_continuation(gate,"first",arms,True)
        for bad in [dict(rockFailures=[]),dict(observationOnly=False),dict(changes=[[0,0,0,0,0,.02,0]]*4)]:
            with self.assertRaises(Exception):
                study.verify_continuation(dict(gate,**bad),"first",arms,True)
        gate["measured"][1]["protected"]=False
        with self.assertRaises(Exception):
            study.verify_continuation(gate,"first",arms,True)


class TestSpatialStudy(unittest.TestCase):
    def test_ownership_before_readout_and_both_terrain_paths_after(self):
        net,ev,local,raw=projection_case()
        sources=[(local[2],raw)]*2
        with self.assertRaisesRegex(ValueError,"changed parameter ownership"):
            study.partition(net,ev,local)
        graph,added=study.partition(net,ev,local,sources)
        self.assertEqual(graph,{k:sorted(v) for k,v in study.GROUPS.items()})
        self.assertEqual(added,dict(fit=sorted(study.TERRAIN),native=sorted(study.TERRAIN)))
        with self.assertRaisesRegex(ValueError,"missing readout source"):
            study.partition(net,ev,local,sources[:1])
        with self.assertRaisesRegex(ValueError,"dependency native"):
            study.partition(net,ev,local[:3]+(local[3].detach(),),sources)
        with self.assertRaisesRegex(ValueError,"dependency fit"):
            study.partition(net,dict(ev,objectResidualSum=local[2]+raw),local,sources)
        with self.assertRaisesRegex(ValueError,"dependency fit"):
            study.partition(net,ev,local,[(local[2],raw+net[64]),sources[1]])
        clean=dict(ev,objectResidualSum=local[2]+raw)
        self.assertEqual(study.partition(net,clean,local[:3]+(raw,)),(graph,{}))

    def test_float_roundtrip_and_identity(self):
        rng=np.random.default_rng(10)
        x=rng.normal(size=(3,128,128)).astype("float32")
        x[0,0,0]=-0.0
        base={"terrain":x,"fit":x*.5,"ctl_remove002":x*.2,"held157":x*.4}
        child={k:v+.0000001 for k,v in base.items()}
        raw=study.encode(child,base)
        out=study.decode(raw,base)
        self.assertEqual({k:v.tobytes() for k,v in child.items()},{k:v.tobytes() for k,v in out.items()})
        with self.assertRaises(ValueError):
            study.decode(raw,child)
        with self.assertRaises(ValueError):
            study.decode(raw+b"x",base)
        child["fit"][1,0,0]=np.nan
        with self.assertRaises(ValueError):
            study.encode(child,base)

    def test_freeze_prevents_clock_decay_and_momentum(self):
        g=torch.nn.ParameterList([torch.nn.Parameter(torch.ones(1)) for _ in range(109)])
        d=torch.nn.Linear(1,1)
        go=torch.optim.AdamW(g.parameters(),lr=.1,weight_decay=.03)
        do=torch.optim.AdamW(d.parameters(),lr=.1)
        for v in [*g,*d.parameters()]:
            v.grad=torch.ones_like(v)
        go.step()
        do.step()
        grad=study.w
        for key, value in (("np", np), ("torch", torch)):
            module = patch.object(grad, key, value, create=True)
            module.start()
            self.addCleanup(module.stop)
        joint=SimpleNamespace(expected=grad.summary(np.ones(109,dtype=np.float32)),meta={})
        trial=SimpleNamespace(go=go,do=do,g=g,d=d,lineage={"runId":"independence-164-v4"})
        previous=study.signatures(trial)
        with study.intervention(trial,"F",joint):
            do.step()
            go.step()
        now=study.signatures(trial)
        for i in study.FIXED:
            self.assertEqual(previous["G"][i],now["G"][i])
        self.assertEqual(len(study.FIXED),83)
        self.assertEqual(len(study.ONLY),26)
        for i in study.ONLY:
            self.assertNotEqual(previous["G"][i]["weight"],now["G"][i]["weight"])
        now["G"][0]["step"]+=1
        with self.assertRaises(ValueError):
            study.verify_update(previous,now,"F",object_only=True)

    def test_paired_1617_only_position_changes_and_readout_is_reconstructable(self):
        sj=study.sj
        trial=SimpleNamespace(lineage={"runId":study.PAIRED_ID},g=SimpleNamespace())
        with patch.object(study.w,"ID",study.PAIRED_ID):
            for arm in ("F","J"):
                for common in (True,False):
                    study.select_transform(trial,arm,common)
                    study.check_transform(trial,arm,common)
                    self.assertIs(trial.g._natural_relative,arm=="J" and not common)
                    self.assertIs(trial.g._natural_readout,not common)
            self.assertEqual({k for k,v in study.switches("J").items() if v!=study.switches("F")[k]},
                             {"relative"})
            with self.assertRaises(ValueError):
                study.check_transform(trial,"F")
        table=[dict(footprint=dict(x=8,y=8,width=16,height=16),kind="rock")]
        for step in (1,4):
            n=32//step
            region=(0,0,n,n)
            xy=(np.arange(n,dtype=np.float32)+.5)*step-16
            axis=np.abs(xy)<8
            record=dict(rect=region,xy=np.stack(np.meshgrid(xy/26,xy/26)),core=np.outer(axis,axis))
            raw=torch.tensor([.29,.17,.22])[None,:,None,None].expand(1,3,n,n).clone().requires_grad_()
            position=sj._relative_footprint([record],region,raw)
            independent=study.relative_coordinates(table,region,step)
            np.testing.assert_allclose(position[0].numpy(),independent,atol=1e-7)
            crop=(n//2,n//2,n//2,n//2)
            torch.testing.assert_close(sj._relative_footprint([record],crop,raw),position[:,:,n//2:,n//2:])
            with self.assertRaises(ValueError):
                sj._relative_footprint([record,record],region,raw)
            control=sj._footprint_chroma(raw,torch.zeros_like(raw))
            candidate=sj._footprint_chroma(raw,torch.zeros_like(raw),position=position)
            effect=candidate-control
            self.assertTrue((effect[:,:,:n//4,:]==0).all())
            self.assertGreater(float(effect.detach().std()),0.)
            self.assertTrue(torch.isfinite(effect).all())
            for dim in (2,3):
                self.assertGreater(float(effect.detach().diff(dim=dim).abs().max()),0.)
            args=(raw[0].detach().numpy(),np.full((3,n,n),.5),np.zeros((3,n,n)))
            study.check_instance_chroma(*args,candidate[0].detach().numpy(),independent)
            study.check_instance_chroma(*args,control[0].detach().numpy())
            for bad in [None,independent[::-1],-independent]:
                with self.assertRaisesRegex(ValueError,"instance trace chroma"):
                    study.check_instance_chroma(*args,candidate[0].detach().numpy(),bad)
            effect.square().sum().backward()
            self.assertTrue(torch.isfinite(raw.grad).all() and (raw.grad!=0).any())

    def test_paired_cores_reject_identical_flat_off_target_and_incomplete_readouts(self):
        keys = ("002","036","038")
        zones = dict(windows={},footprints={})
        frames = {}
        for i,key in enumerate(keys):
            x = 160*(i+1)
            zones["windows"][key] = [x-32,32]
            zones["footprints"][key] = [x,64,12,12]
            for name in ("base"+key,key):
                frames[name] = np.full((3,128,128), .125, np.float32)
        for name in ("base","fit"):
            frames[name] = np.full((3,192,256), .125, np.float32)
        f = study.zero_cores(frames,zones)
        with self.assertRaisesRegex(ValueError,"paired zero arms"):
            study.require_zero_contrast({"J":f})
        with self.assertRaisesRegex(ValueError,"indistinguishable"):
            study.require_zero_contrast(dict(F=f,J=f))
        for data in frames.values():
            data.fill(.25)
            data[:,0,0] = .5
        for key in keys:
            for tag in ("base"+key,key):
                frames[tag][1,32,32] = .375
            for tag in ("base","fit"):
                frames[tag][1,16,zones["footprints"][key][0]//4] = .375
        j = study.zero_cores(frames,zones)
        self.assertEqual(len(j),12)
        study.require_zero_contrast(dict(F=f,J=j))
        for tag,values in j.items():
            self.assertEqual(values.shape, (3,144 if tag[1] == 1 else 9))
            flat = np.full_like(values,.25)
            flat[1,0] = np.nextafter(flat[1,0],np.float32(1))
            with self.assertRaisesRegex(ValueError,"indistinguishable paired zero %s/%s/%s" % tag):
                study.require_zero_contrast(dict(F=f,J={**j,tag:flat}))
        frames["038"][1,32,32] = np.nan
        with self.assertRaisesRegex(ValueError,"paired core nonfinite"):
            study.zero_cores(frames,zones)

    def test_paired_last_core_failure_precedes_either_update_loop(self):
        """Use the real dispatch order with in-memory entrance results and no device or optimizer."""
        w = study.w
        policy = dict(arms=["F","J"], segments=[4,1], calls={"instanceTrace":study.OBJECT_REQUEST},
                      inputs=dict(parentResult="parent"))
        ticket = dict(runId=study.PAIRED_ID, phase="first", previous="reload")
        sources = {"parent":{"inputs":{}}, "reload":{"result":"prepared"}, "prepared":{}}
        roots = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.multiple(w, create=True, ID=study.PAIRED_ID, receipt=None, guard=None,
                                         folder=roots, step=10, sampler=lambda _:nullcontext()))
        self.enterContext(patch.multiple(study, verify_policy=lambda _:None, put=lambda *_:None,
                                         read=sources.__getitem__, verify_prepared=lambda *_:None))
        tags = [(k,s,n) for k in study.OBJECT_REQUEST["subjects"] for s in (1,4) for n in ("base","rgb")]
        cores = {a:{t:np.zeros((3,2),np.float32) for t in tags} for a in policy["arms"]}
        for t in tags[:-1]:
            cores["J"][t][1,1] = .125
        entered = []
        def enter(*args):
            arm = args[-2]
            entered.append(arm)
            return dict(dev=None, result=dict(arm=arm,parent={},before={}),
                        frame={"neighbors":{"failures":[]}}, zeroCore=cores[arm])
        self.enterContext(patch.object(study,"enter_arm",side_effect=enter))
        update = self.enterContext(patch.object(study,"run_arm",side_effect=RuntimeError("update boundary")))
        def invoke():
            study.execute(None,policy,None,{w.TARGET:{"objectInstanceTable":[]}},None,None,None,
                          ticket,None,{"inputs":{}})
        with self.assertRaisesRegex(ValueError,"indistinguishable paired zero 038/4/rgb"):
            invoke()
        self.assertEqual(entered,["F","J"])
        update.assert_not_called()
        self.assertFalse(list(roots.rglob("*-intent.json")))
        cores["J"][tags[-1]][1,1] = .125
        w.folder = roots/"valid"
        w.folder.mkdir()
        with self.assertRaisesRegex(RuntimeError,"update boundary"):
            invoke()
        self.assertEqual(entered,["F","J","F","J"])
        update.assert_called_once()
        self.assertEqual(update.call_args.args[-2],"F")
        self.assertNotIn("zeroCore",update.call_args.kwargs["ready"])

    def test_metered_1625_allocation_never_rewrites_the_1617_contract(self):
        c=study.c
        m=c.MIB
        run=study.w.ID_PAIRED
        old=dict(c.PAIRED_STORAGE)
        meter=dict(logical=64*m+1,physical=0,retained=1005408766,calibrationBytes=0)
        self.assertEqual(c.paired_allocation(meter,run)["isolation"],65*m)
        for field,extra in (("logical",1024*m+1),("physical",1024*m+1),("retained",1005408765),
                            ("calibrationBytes",640*m+1),("calibrationBytes",True),("unknown",0)):
            with self.subTest(field=field,extra=extra),self.assertRaises(ValueError):
                c.paired_allocation(dict(meter,**{field:extra}),run)
        with self.assertRaises(ValueError):
            c.paired_allocation(meter,c.CALIBRATION_1625)
        with self.assertRaises(ValueError):
            c.paired_allocation(meter,"independence-164-v8")
        maxed=dict(meter,physical=1024*m,calibrationBytes=640*m)
        full=c.paired_allocation(maxed,run)
        self.assertEqual(full["shared"],3384*m)
        self.assertEqual(full["package"],544*m)
        self.assertEqual(c.paired_allocation(maxed,c.CALIBRATION_1625)["package"],640*m)
        with self.assertRaisesRegex(ValueError,"cumulative"):
            c.paired_allocation(dict(maxed,retained=maxed["retained"]+9612803),run)
        with self.assertRaisesRegex(ValueError,"old storage"):
            c.paired_storage_contract(dict(storageContract=old,inputs={"metering":{}}))
        with self.assertRaisesRegex(ValueError,"purpose"):
            c.paired_storage_contract(dict(storageContract=full,runId=c.CALIBRATION_1625))
        self.assertEqual(c.paired_storage_contract(dict(storageContract=old)),old)
        self.assertEqual(c.PAIRED_STORAGE,old)

    def test_paired_1617_worker_storage_is_bound_and_records_charged_once(self):
        c,w=study.c,study.w
        root=Path(self.enterContext(TemporaryDirectory()))
        run=root/w.ID_PAIRED
        run.mkdir()
        for name in w.RETAINED_PAIRED:
            (root/name).mkdir()
        old,records=root/"old",root/"records"
        old.mkdir()
        records.mkdir()
        self.enterContext(patch.multiple(c,_NATURAL_PAIRED=run,PAIRED_RECORDS=records,
                                         CONTINUATION=None,_natural_bound=False))
        self.enterContext(patch.multiple(w,ID=w.ID_PAIRED,RUN=run,RECORDS_R1=old))
        self.assertEqual(study.stage_bounds({"segments":[4,1]},"last"),(14,15))
        self.assertEqual(study.entrance_counts(14,"F"),dict(G=13,D=0,native=17))
        with self.assertRaises(ValueError):
            study.entrance_counts(20,"J")
        with self.assertRaisesRegex(ValueError,"128MiB"):
            c.room(run,128*c.MIB+1)
        with self.assertRaisesRegex(ValueError,"1617 receipt"):
            c.bind_natural_paired(run,root/"old.json",{},c.PAIRED_STORAGE)
        with self.assertRaisesRegex(ValueError,"paired allocation"):
            w.research_room(0)
        # Test arithmetic without minting a ticket or copying live research.
        sizes={old:94752227,records:24*c.MIB,root/w.ID_CONTINUE:247101061}
        self.enterContext(patch.object(w,"evidence_bytes",side_effect=lambda p:sizes.get(p,0)))
        self.enterContext(patch.object(c,"_natural_bound",run))
        amount=(544-24-72)*c.MIB
        self.assertEqual(w.research_room(amount,72*c.MIB),0)
        for extra in [1,True,-1]:
            with self.assertRaises(ValueError):
                w.research_room(amount+1 if type(extra) is int and extra>0 else extra,72*c.MIB)
        with self.assertRaisesRegex(ValueError,"128MiB"):
            c.room(old,128*c.MIB+1)
        with self.assertRaisesRegex(ValueError,"1617 root"):
            c.bind_natural_paired(run,None,None,None)
        for p,increase in ((records,1),(old,1),(root/w.ID_CONTINUE,-1),(root/w.ID_CONTINUE,18001411)):
            with patch.dict(sizes,{p:sizes[p]+increase}),self.assertRaises(ValueError):
                w.research_room(0)

    def test_1634_timing_is_exclusive_and_metered(self):
        c=study.c
        m=c.MIB
        meter=dict(logical=2048*m,physical=22,retained=1005408766,calibrationBytes=640*m)
        account=c.paired_allocation(meter,c.TIMING_ID,c.EXTENSION_1634)
        self.assertEqual((account["shared"],account["package"]),(4408*m,640*m))
        for key,value in (("physical",2048*m+1),("logical",2048*m+1),("calibrationBytes",640*m+1),
                          ("retained",969*m),("logical",True)):
            with self.assertRaises(ValueError):
                c.paired_allocation(dict(meter,**{key:value}),c.TIMING_ID,c.EXTENSION_1634)
        with self.assertRaises(ValueError):
            c.paired_allocation(meter,c.CALIBRATION_1625,c.EXTENSION_1634)
        points,calls=study.segment_schedule([2,1],["F","J"])
        b=dict(runId=c.TIMING_ID,revision=c.EXTENSION_1634,mode="paired",arms=["F","J"],
               segments=[2,1],observations=points,stops=[12,13],budget=6,pairsPerArm=3,
               calls=dict(schedule=calls,instanceTrace=study.OBJECT_REQUEST))
        self.assertEqual(study.paired_schedule(b),calls)
        for bad in (dict(runId=study.w.ID_PAIRED),dict(stops=[14,15]),dict(budget=10)):
            with self.assertRaises(ValueError):
                study.paired_schedule(dict(b,**bad))

    def test_paired_1617_schedule_and_preparation_evidence(self):
        points,calls=study.segment_schedule([4,1],["F","J"])
        self.assertEqual(points,[10,11,14,15])
        self.assertEqual(calls,dict(cpu=[15,0,19],verify=[41,0,53],entrance=[27,3,34],first=[29,12,39],
                                    next=[13,0,17],last=[15,3,20],reload=[13,0,17],review=[1,0,1]))
        for bad in (True,3,-1,1.0):
            with self.assertRaises(ValueError):
                study.preparation_receipt(dict(G=15+int(bad)*13,D=0,native=19+int(bad)*17),bad)
        b=dict(runId="independence-164-v9",revision="WORLD-BASELINE-001/M02/NATURAL-1617-PAIRED",
               segments=[4,1],arms=["F","J"],mode="paired",observations=points,stops=[14,15],
               budget=10,pairsPerArm=5,calls=dict(schedule=calls,instanceTrace=study.OBJECT_REQUEST))
        with patch.object(study.w,"ID",study.PAIRED_ID):
            valid=dict(b,model="spatial_joint_v1",factor="relative-footprint-luma-v1",
                       trainable=study.treatments_for_study(),switches={k:study.switches(k) for k in b["arms"]},
                       target=study.w.TARGET,orderPerArm=[study.w.TARGET]*5,
                       calls=dict(b["calls"],diagnostic=dict(appearance=12,compose=14)),
                       inputs=dict(zones=dict(sha256=study.ZONES_SHA)),retries=0,formalTraining=False,publish=False)
            study.verify_successor(valid)
            for bad in [dict(factor="post-readout-contrast-v1"),dict(retries=1),dict(publish=True),
                        dict(switches=dict.fromkeys(b["arms"],study.switches("J"))),
                        dict(trainable=study.CONTINUE_ARMS),dict(checkpointEncoding=study.FROZEN_ENCODING)]:
                with self.assertRaises(ValueError):
                    study.verify_successor(dict(valid,**bad))
        self.assertEqual(study.preparation_arms(b,"cpu"),0)
        self.assertEqual(study.preparation_arms(b,"reload"),2)
        for phase in ("first","review-last",None):
            with self.assertRaises(ValueError):
                study.preparation_arms(b,phase)
        for bad in [dict(arms=["J"]),dict(arms=["J","F"]),dict(segments=[1,4]),dict(budget=True),
                    dict(observations=[10,11,15]),dict(stops=[14,16]),dict(revision="other"),
                    dict(calls=dict(schedule=calls,instanceTrace=study.ROCK_REQUEST))]:
            with self.assertRaises(ValueError):
                study.preparation_arms(dict(b,**bad),"reload")
        for key in calls:
            bad=deepcopy(b)
            bad["calls"]["schedule"][key][2]+=1
            with self.assertRaises(ValueError):
                study.preparation_arms(bad,"reload")
        for n,wrong in ((1,dict(G=41,D=0,native=53)),(2,dict(G=28,D=0,native=36))):
            with self.assertRaises(ValueError):
                study.preparation_receipt(wrong,n)
        self.assertEqual(study.preparation_receipt(dict(G=41,D=0,native=53),2)["forwards"],41)

    def test_preparation_is_completed_cpu_evidence(self):
        calls = dict(G=15, D=0, native=19)
        receipt = study.preparation_receipt(calls)
        calls["native"] += 1
        self.assertEqual(receipt, dict(prepared=True, checkedReload=True, status="research_inputs_verified",
                                       executionState="completed", cuda=False, forwards=15,
                                       calls=dict(G=15, D=0, native=19)))

    def test_preparation_rejects_legacy_or_inexact_counts(self):
        calls = dict(G=15, D=0, native=19)
        for invalid in ({"forwards": 15}, {"G": 15, "D": 0}, dict(calls, G=14),
                        dict(calls, G=16), dict(calls, D=1), dict(calls, native=18),
                        dict(calls, native=20), dict(calls, D=False), dict(calls, G=15.0),
                        dict(calls, native="19"), dict(calls, extra=0)):
            with self.subTest(calls=invalid), self.assertRaises(ValueError):
                study.preparation_receipt(invalid)

    def test_network_counters_are_live_and_scoped_to_one_attempt(self):
        trial = SimpleNamespace(g=torch.nn.Identity(), d=torch.nn.Identity())
        calls = dict(G=0, D=0, native=0)
        x = torch.zeros(1)
        with self.assertRaisesRegex(RuntimeError, "stop"):
            with study.count_networks(trial, calls):
                trial.d(trial.g(trial.g(x)))
                raise RuntimeError("stop")
        trial.d(trial.g(x))
        self.assertEqual(calls, dict(G=2, D=1, native=0))
        with study.count_networks(trial, calls):
            trial.g(x)
        self.assertEqual(calls, dict(G=3, D=1, native=0))

    def test_native_and_map_use_distinct_bit_predictors(self):
        local = np.arange(3*128*128, dtype=np.float32).reshape(3, 128, 128)
        world = np.arange(3*192*256, dtype=np.float32).reshape(3, 192, 256)
        arrays = {"terrain": world, "fit": world+1, "ctl_remove036": world+2,
                  "soil_remove036": world+3, "terrain036": local, "036": local+1,
                  "native_remove036": local+2, "ground_remove036": local+3,
                  "terrain002": local+4, "002": local+5, "native_move002": local+6}
        for key, ref in (("native_originEast", "002"), ("native_moveEast", "native_move002"),
                         ("ground_moveEast", "terrain002")):
            arrays[key] = np.roll(arrays[ref], -40, axis=2)
            arrays[key][:, :, 88:] = -0.0
        raw = study.encode(arrays)
        n = 4 + int.from_bytes(raw[:4], "little")
        header = json.loads(raw[4:n])
        modes = {name: mode for name, _, mode, _, _ in header}
        self.assertEqual(modes["native_originEast"], "east:002")
        self.assertEqual(modes["native_moveEast"], "east:native_move002")
        self.assertEqual(modes["ground_moveEast"], "east:terrain002")
        self.assertEqual(modes["ctl_remove036"], "fit")
        self.assertEqual(modes["soil_remove036"], "terrain")
        self.assertEqual(modes["native_remove036"], "036")
        self.assertEqual(modes["ground_remove036"], "terrain036")
        restored = study.decode(raw)
        self.assertEqual(restored.keys(), arrays.keys())
        for key, original in arrays.items():
            self.assertEqual(restored[key].shape, original.shape)
            self.assertEqual(restored[key].tobytes(), original.tobytes())

        def wrong_baseline(name, wrong):
            entries = json.loads(raw[4:n])
            next(row for row in entries if row[0] == name)[2] = wrong
            altered = json.dumps(entries).encode()
            return len(altered).to_bytes(4, "little") + altered + raw[n:]

        for name, wrong in (("native_remove036", "fit"), ("ground_remove036", "terrain"),
                            ("ctl_remove036", "002"), ("native_moveEast", "east:missing")):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, "control baseline shape"):
                study.decode(wrong_baseline(name, wrong))
        with self.assertRaisesRegex(ValueError, "lossless observation mismatch"):
            study.decode(wrong_baseline("native_moveEast", "east:002"))
        with self.assertRaisesRegex(ValueError, "control baseline shape"):
            study.encode(dict(arrays, native_move002=world))
        with self.assertRaisesRegex(ValueError, "unregistered diagnostic"):
            study.encode(dict(arrays, native_remove999=local))
        child = study.encode({"terrain": world}, {"terrain": world})
        for parent in (None, {}, {"terrain": local}):
            with self.assertRaisesRegex(ValueError, "delta parent"):
                study.decode(child, parent)

    def test_observation_optional_zero_uses_smaller_whole_entry_only(self):
        rng = np.random.default_rng(42)
        noise = rng.random((3, 128, 128), dtype=np.float32)
        noise[0, 0, 0] = -0.
        ground = np.zeros_like(noise)
        anchor = {"terrain002": ground, "002": noise, "native_remove002": ground}
        scene = dict(anchor, native_remove002=noise)
        original = study.encode(scene, anchor)
        self.assertEqual(original, study.encode(scene, anchor, compact_zero=False))
        small = study.encode(scene, anchor, compact_zero=True)
        self.assertLess(len(small), len(original))
        header = json.loads(small[4:4+int.from_bytes(small[:4], "little")])
        self.assertEqual([row[2] for row in header], ["@terrain002", "@002", "002"])
        restored = study.decode(small, anchor)
        self.assertEqual(list(restored), list(scene))
        for name in scene:
            self.assertEqual(scene[name].tobytes(), restored[name].tobytes())
        self.assertEqual(study.encode(scene, anchor), original)
        with self.assertRaises(ValueError):
            study.decode(small, dict(anchor, **{"002": ground}))
        for bad in (None, {}, dict(anchor, **{"002": noise[:1]}),
                    dict(anchor, **{"002": noise.astype(np.float64)}),
                    dict(anchor, **{"002": noise * np.float32(np.nan)})):
            with self.assertRaises(ValueError):
                study.encode(scene, bad, compact_zero=True)
        with self.assertRaises(ValueError):
            study.encode(scene, anchor, compact_zero=1)

    def test_observation_block_requires_exactly_one_bounded_stream(self):
        img = np.zeros((3, 128, 128), np.float32)
        blob = study.encode({"002": img})
        n = 4 + int.from_bytes(blob[:4], "little")
        item, = json.loads(blob[4:n])
        block = blob[n:]

        def record(data):
            header = json.dumps([[*item[:3], len(data), item[4]]]).encode()
            return len(header).to_bytes(4, "little") + header + data

        for data in (block + zlib.compress(b""), block + b"x", block[:-1],
                     zlib.compress(bytes(img.nbytes + 1)), zlib.compress(bytes(img.nbytes - 1))):
            with self.subTest(size=len(data)), self.assertRaisesRegex(ValueError, "observation compression"):
                study.decode(record(data))
        with patch.object(zlib, "decompress", side_effect=AssertionError("unbounded expansion")):
            self.assertEqual(study.decode(blob)["002"].tobytes(), img.tobytes())

    def test_observation_rejects_invalid_table_before_expanding(self):
        header = ["terrain", [3, 192, 256], "xy", 1, "0"*64]
        large = [[str(i), *header[1:]] for i in range(114)]
        self.assertGreater(len(large)*3*192*256*4, 64*1024**2)
        for rows in ([], [header, header], [header, ["x", header[1], "xy", False, header[-1]]],
                     [[header[0], [3., 192, 256], *header[2:]]], large):
            text = json.dumps(rows).encode()
            data = len(text).to_bytes(4, "little") + text + b"x"*len(rows)
            with self.subTest(count=len(rows)), patch.object(zlib, "decompressobj", side_effect=AssertionError), \
                    self.assertRaises(ValueError):
                study.decode(data)
        for data in (b"", b"abc", (65537).to_bytes(4, "little")+b" "*65537):
            with self.assertRaises(ValueError):
                study.decode(data)

    def test_observation_checks_finite_values_even_with_matching_hash(self):
        img = np.full((3, 128, 128), np.inf, np.float32)
        # The two integer differences of a constant vanish away from the first cell.
        raw = np.zeros(img.shape, np.uint32)
        raw[:, 0, 0] = img.view(np.uint32)[:, 0, 0] << 1
        block = zlib.compress(raw.reshape(-1).view(np.uint8).reshape(-1, 4).T.tobytes())
        header = json.dumps([["002", list(img.shape), "xy", len(block), study.digest(img.tobytes())]]).encode()
        with self.assertRaisesRegex(ValueError, "nonfinite observation"):
            study.decode(len(header).to_bytes(4, "little") + header + block)

    def test_optimizer_bit_transform_is_exact_and_nonmutating(self):
        bits = np.array([0, 0x80000000, 1, 0x7f7fffff, 0xbf800000, 0xff7fffff], dtype=np.uint32)
        x = torch.from_numpy(bits.view(np.float32)).view(2, 3).t()
        base = torch.flip(x, [0])
        expected, reference = x.numpy().tobytes(), base.numpy().tobytes()
        encoded = study.delta_tensor(x, base, inverse=False)
        self.assertEqual(encoded.dtype, torch.int32)
        restored = study.delta_tensor(encoded, base, inverse=True)
        self.assertEqual(restored.numpy().tobytes(), expected)
        self.assertEqual(x.numpy().tobytes(), expected)
        self.assertEqual(base.numpy().tobytes(), reference)
        for value, ref, inverse in ((x.double(), base, False), (encoded, base.float().t(), True),
                                    (x, base, True), (encoded, base.double(), True)):
            with self.assertRaisesRegex(ValueError, "checkpoint predictor binding"):
                study.delta_tensor(value, ref, inverse=inverse)

    def test_frozen_and_joint_checkpoints_preserve_both_adam_moments(self):
        # Only synthetic CPU tensor state. No sample, model forward or optimizer step.
        def pair(n):
            net = torch.nn.ParameterList([torch.nn.Parameter(torch.tensor([i+.5, -0.])) for i in range(n)])
            opt = torch.optim.AdamW(net.parameters(), **study.OPT)
            for i, param in enumerate(net):
                opt.state[param] = dict(step=torch.tensor(10.), exp_avg=torch.tensor([i+.25, -0.]),
                                        exp_avg_sq=torch.tensor([i+.125, 1e-20]))
            return net, opt

        for arm, r1 in (("F", False), ("J", False), ("J", True)):
            g, go = pair(109)
            d, do = pair(2)
            parent = deepcopy(dict(models=[g.state_dict(), d.state_dict()],
                                   optimizers=[go.state_dict(), do.state_dict()]))
            trial = SimpleNamespace(g=g, d=d, go=go, do=do, lineage={"runId": study.R1 if r1 else "independence-164-v4"},
                                    counts={"generator": 11, "discriminator": 11}, history_hash="synthetic")
            if r1:
                trial.lineage["research"] = study.R1
            with torch.no_grad():
                for net, opt in ((g, go), (d, do)):
                    for i, param in enumerate(net):
                        if net is g and (r1 or arm == "F") and i in study.FIXED:
                            continue
                        param[1] = .125
                        opt.state[param]["exp_avg"][0] = -.25
                        opt.state[param]["exp_avg_sq"][1] = 1e-27
                        opt.state[param]["step"].fill_(11.)
            expected = study.signatures(trial)
            raw = study.pack(trial, arm, parent)
            with self.assertRaisesRegex(ValueError, "crossed arm"):
                study.unpack(raw, "J" if arm == "F" else "F", trial, parent)
            with self.assertRaisesRegex(ValueError, "checkpoint length"):
                study.unpack(bytes([raw[0] ^ 1]) + raw[1:], arm, trial, parent)
            result = study.unpack(raw, arm, trial, parent)
            self.assertEqual(result["counts"], trial.counts)
            self.assertEqual(result["lineage"], trial.lineage)
            fresh_g, fresh_go = pair(109)
            fresh_d, fresh_do = pair(2)
            for idx, (net, opt) in enumerate(((fresh_g, fresh_go), (fresh_d, fresh_do))):
                net.load_state_dict(result["models"][idx], strict=True)
                opt.load_state_dict(result["optimizers"][idx])
            fresh = SimpleNamespace(g=fresh_g, go=fresh_go, d=fresh_d, do=fresh_do)
            self.assertEqual(study.signatures(fresh), expected)
            self.assertEqual(study.signatures(trial), expected)
            self.assertEqual(parent["optimizers"][0]["state"][76]["step"].item(), 10)
            self.assertEqual(parent["optimizers"][0]["state"][76]["exp_avg"][0].item(), 76.25)
            if r1 or arm == "F":
                fixed = result["optimizers"][0]["state"][0]
                self.assertEqual(fixed["step"].item(), 10)
                fixed["exp_avg"].zero_()
                self.assertEqual(parent["optimizers"][0]["state"][0]["exp_avg"][0].item(), .25)
                study.verify_adam(fresh_go, fresh_g, 11)
                fresh_go.state[fresh_g[0]]["step"].fill_(11.)
                with self.assertRaisesRegex(ValueError, "local Adam clock"):
                    study.verify_adam(fresh_go, fresh_g, 11)
            else:
                study.st.optimizer_check(fresh_go, fresh_g, 11)
            study.st.optimizer_check(fresh_do, fresh_d, 11)

    def test_authenticated_networks_precede_device_and_adam_binding(self):
        # No card or optimizer step. Simulate the point where the device helper replaces both optimizers.
        for arm,r1 in (("F",False),("J",False),("J",True)):
            for step in (10, 20, 30):
                make=lambda n:torch.nn.ParameterList([torch.nn.Parameter(torch.zeros(1)) for _ in range(n)])
                g,d=make(109),make(2)
                go,do=study.st.adamw_pair(g,d)
                trial=SimpleNamespace(g=g,d=d,go=go,do=do,counts=dict(generator=0,discriminator=0),
                                      expected_modes=study.st.modes((g,d)),
                                      lineage={"research":study.R1 if r1 else "independence-164-v4"})
                models=[{k:torch.full_like(v,i+1.) for k,v in n.state_dict().items()} for i,n in enumerate((g,d))]
                slots=[x.state_dict() for x in (go,do)]
                for index,n in enumerate((g,d)):
                    for i,p in enumerate(n):
                        clock=10 if index==0 and (r1 or arm=="F") and i in study.FIXED else step
                        slots[index]["state"][i]=dict(step=torch.tensor(float(clock)),exp_avg=torch.ones_like(p),
                                                      exp_avg_sq=torch.full_like(p,2.))
                data=dict(modes=trial.expected_modes,counts=dict(generator=step,discriminator=step),
                          models=models,optimizers=slots)
                visits=[]
                def rebind(device):
                    self.assertEqual(device,"simulated")
                    self.assertFalse(trial.go.state or trial.do.state)
                    for i,net in enumerate((g,d)):
                        self.assertTrue(all(torch.equal(v,models[i][name]) for name,v in net.state_dict().items()))
                    trial.go,trial.do=study.st.adamw_pair(g,d)
                    visits.append(device)
                trial.install_cuda=rebind
                study.bind_checkpoint(trial,data,step,arm,"simulated")
                self.assertEqual(visits,["simulated"])
                self.assertIsNot(trial.go,go)
                self.assertEqual(len(trial.go.state),109)
                self.assertEqual(len(trial.do.state),2)
                if step>10 and (r1 or arm=="F"):
                    with self.assertRaisesRegex(ValueError,"AdamW step changed"):
                        study.st.optimizer_check(trial.go,g,step)
                    study.verify_adam(trial.go,g,step)
                with self.assertRaisesRegex(ValueError,"fresh optimizer"):
                    study.bind_checkpoint(trial,data,step,arm,"simulated")
                self.assertEqual(visits,["simulated"])

    def test_bad_shape(self):
        with self.assertRaises(ValueError):
            study.encode({"fit":np.zeros((2,2),np.float32)})

    def test_r1_no_spatial_signal_from_uniform_features(self):
        t=torch.ones(2,1,16,16)
        z=torch.ones(2,8,16,16,requires_grad=True)
        detail=study.sj._spatial_detail
        self.assertFalse(detail(z,t).any())
        t[0,:,:2]=0
        self.assertFalse((detail(z,t)*t).any())
        a=z*torch.linspace(-1,1,16)
        d=detail(a,t)
        self.assertTrue(torch.allclose((d*t).mean((-2,-1)),torch.zeros(2,8),atol=1e-6))
        self.assertTrue(torch.equal(d[:1],detail(a[:1],t[:1])))
        self.assertGreater(float(d.detach().std()),float(a.detach().std()))
        self.assertTrue(torch.isfinite(torch.autograd.grad(d.square().sum(),z)[0]).all())

    def test_r1_room_at_exact_ceiling_and_cumulative_plus_one(self):
        w=study.w
        mib=w.c.MIB
        with TemporaryDirectory() as temp:
            root=Path(temp)
            for folder in (*w.RETAINED_R1,study.R1,"records"):
                (root/folder).mkdir()
            with patch.multiple(w,ID=study.R1,RUN=root/study.R1,RECORDS_R1=root/"records"):
                legacy=root/w.RETAINED_R1[-1]/"old"
                with legacy.open("xb") as f:
                    f.truncate(108*mib-w.STORAGE_R1["history"])
                self.assertEqual(w.research_room(40*mib,72*mib),0)
                with self.assertRaisesRegex(ValueError,"128MiB"):
                    w.research_room(40*mib+1,72*mib)
                (root/w.RETAINED_R1[0]/"concurrent").write_bytes(b"x")
                with self.assertRaisesRegex(ValueError,"cumulative"):
                    w.research_room(40*mib,72*mib)
                self.assertEqual(w.c.room(root/study.R1,128*mib),0)
                with self.assertRaisesRegex(ValueError,"128MiB"):
                    w.c.room(root/study.R1,128*mib+1)

    def test_unknown_arm(self):
        trial=object()
        with self.assertRaises(ValueError):
            with study.intervention(trial,"A",None):
                self.fail("unregistered arm")


class TestFullSpatialStudy(unittest.TestCase):
    """Tiny synthetic parameters and isolated files only. Never start the managed worker."""

    def setUp(self):
        self.enterContext(patch.multiple(study.w,create=True,ID=study.ID,np=np,torch=torch))
        self.addCleanup(study.st.restore_rng,study.st.rng())

    @staticmethod
    def make(arm,step):
        def model(n):
            net=torch.nn.ParameterList([torch.nn.Parameter(torch.tensor([i+step*.25,-0.])) for i in range(n)])
            net.register_buffer("fixture_buffer",torch.tensor([n],dtype=torch.int64))
            return net
        g,d=model(109),model(14)
        go,do=study.st.adamw_pair(g,d)
        if step:
            for net,opt in ((g,go),(d,do)):
                for i,p in enumerate(net):
                    opt.state[p]=dict(step=torch.tensor(float(step)),exp_avg=torch.tensor([i+.125,-step*.25]),
                                      exp_avg_sq=torch.tensor([i+.25,step*1e-12]))
        g._natural_r1_detail=step>10 and arm=="J"
        return SimpleNamespace(g=g,d=d,go=go,do=do,channels=ORDER,counts=dict(generator=step,discriminator=step),
            history_hash=study.w.history(step),expected_modes=study.st.modes((g,d)),
            lineage=dict(runId=study.ID,research=study.ID,origin=study.SHA,arm=arm,treatment=study.ARMS[arm]))

    @staticmethod
    def snapshot(trial):
        return deepcopy(dict(counts=trial.counts,modes=trial.expected_modes,
            models=[net.state_dict() for net in (trial.g,trial.d)],
            optimizers=[opt.state_dict() for opt in (trial.go,trial.do)]))

    def test_versioned_arms_and_exposure_chain(self):
        for version,expected in (("independence-164-v4",[True,False]),("independence-164-v5",[True,True]),
                                 ("independence-164-v6",[False,False])):
            trial=SimpleNamespace(lineage=dict(runId=version,research=version))
            self.assertEqual([study.frozen(trial,k) for k in ("F","J")],expected)
        for invalid in ({},{"research":"independence-164-v7"},{"runId":study.ID,"research":study.R1}):
            with self.assertRaisesRegex(ValueError,"unknown or crossed research"):
                study.frozen(SimpleNamespace(lineage=invalid),"F")
        for version in (study.PARENT,study.R1):
            with patch.object(study.w,"ID",version):
                b10,old=study.w.history(10),study.w.history(11)
            self.assertEqual(study.w.history(10),b10)
            self.assertNotEqual(study.w.history(11),old)
        self.assertEqual(study.entrance_counts(10,"F"),dict(G=14,D=3,native=17))
        self.assertEqual(study.entrance_counts(10,"J"),dict(G=27,D=3,native=34))
        self.assertEqual(study.entrance_counts(20,"J"),dict(G=1,D=0,native=1))
        with self.assertRaisesRegex(ValueError,"arm entry"):
            study.entrance_counts(30,"F")

    def test_policy_rejects_wrong_source_frozen_arm_stale_depth_and_larger_budget(self):
        root=".runtime/ai-painter/learning-capacity-experiments/spatial-164-v1/B/"
        inputs=dict(parentCheckpoint=dict(path=root+"research.pt",sha256=study.SHA,bytes=30107229),
            parentResult=dict(path=root+"result.json",sha256="96f191d8ddae17330a2d8c971446e9f999eabc21fc913ebe76e60570b6b85f08"),
            parentFrame=dict(path=root+"frame-10.npz",sha256="6cbc00a1c8bae8e43afaafb3283be1727c5d2f14377b51fe46357ed66d616657"),
            previousPolicy=dict(sha256="311016dc70c6107ddd4ae8ba5c162c17f2e7e8490575df598e6784d03e43084e"))
        prior=dict(runId=study.PARENT,limits=dict(jobSeconds=840,artifactMiB=128),optimizer=dict(study.OPT))
        policy=dict(runId=study.ID,revision=study.REVISION,trainable=dict(F="Full-Base",J="Full-Detail"),
            factor=study.FACTOR,model="spatial_joint_v1",arms=["F","J"],target=study.w.TARGET,
            orderPerArm=[study.w.TARGET]*20,pairsPerArm=20,observations=list(study.POINTS),
            trainingWorlds=[study.w.TARGET],initialization=dict(constructor="empty",newPairsPerStage=10,
                beforeFirstUpdate="restore B10 G D buffers AdamW moments and clocks"),
            inputs=inputs,parent=inputs["parentCheckpoint"],optimizer=prior["optimizer"],storageContract=study.w.STORAGE_R2,
            limits=dict(prior["limits"],artifactMiB=study.w.STORAGE_R2["package"]//study.c.MIB))
        with patch.object(study,"read",return_value=prior):
            study.verify_policy(policy)
            for change in (dict(runId=study.R1),dict(parent=dict(policy["parent"],sha256="0"*64)),
                           dict(inputs=dict(inputs,parentFrame=dict(inputs["parentFrame"],path="alias.npz"))),
                           dict(observations=[30,35,40,45,50]),dict(trainable=dict(F="frozen",J="Full-Detail")),
                           dict(optimizer=dict(study.OPT,lr=.01)),dict(trainingWorlds=[study.w.TARGET]*3),
                           dict(limits=dict(policy["limits"],jobSeconds=841))):
                with self.subTest(change=change),self.assertRaises(ValueError):
                    study.verify_policy(dict(policy,**change))

    def test_continuation_rechecks_rock_evidence_before_last_job(self):
        for arms in (["J"],["F","J"]):
            for arm in arms:
                for anchor in ["vsZero","vsB10"]:
                    for scale in [1,4]:
                        gate=continuation_fixture("first",arms)
                        pair=[r for r in gate["measured"][arms.index(arm)][anchor]["tests"]
                              if r["scale"]==scale and r["key"]!="002"]
                        pair[0]["reduction"]=-.014
                        pair[1]["reduction"]=-1/255
                        study.verify_continuation(gate,"first",arms)
                        pair[1]["reduction"]-=1e-10
                        with self.assertRaisesRegex(ValueError,"rock"):
                            study.verify_continuation(gate,"first",arms)
        for bad in [None,False,"0",float("nan"),float("inf"),-1.1]:
            gate=continuation_fixture("first",["J"])
            gate["measured"][0]["vsZero"]["tests"][0]["reduction"]=bad
            with self.assertRaises(ValueError):
                study.verify_continuation(gate,"first",["J"])
        for mutate in [lambda x:x.pop(),lambda x:x.append(x[0]),
                       lambda x:x[2].update(scale=True),lambda x:x[0].update(key="036")]:
            gate=continuation_fixture("first",["J"])
            mutate(gate["measured"][0]["vsB10"]["tests"])
            with self.assertRaises(ValueError):
                study.verify_continuation(gate,"first",["J"])
        for bad in [dict(measured=[]),dict(rockFailures=[1]),dict(measured=[dict(arm="F")])]:
            with self.assertRaises(ValueError):
                study.verify_continuation(dict(continuation_fixture("first",["J"]),**bad),"first",["J"])

    def test_continuation_rejects_partial_old_or_nonboolean_gates(self):
        gate=continuation_fixture("sealed first",["J"])
        gates=gate["gates"]
        study.verify_continuation(gate,gate["first"],["J"])
        for key in gates:
            for changed in [{k:v for k,v in gates.items() if k!=key},dict(gates,**{key:1}),dict(gates,**{key:False})]:
                with self.subTest(key=key),self.assertRaises(ValueError):
                    study.verify_continuation(dict(gate,gates=changed),gate["first"],["J"])
        with self.assertRaises(ValueError):
            study.verify_continuation(gate,"changed",["J"])

    def test_four_full_children_are_lossless_and_reject_r1_layout(self):
        parent=self.snapshot(self.make("F",10))
        original=study.fp(parent)
        for arm in ("F","J"):
            for step in (20,30):
                with self.subTest(arm=arm,step=step):
                    trial=self.make(arm,step)
                    wanted=study.signatures(trial)
                    raw=study.pack(trial,arm,parent)
                    fresh=self.make(arm,0)
                    state=study.unpack(raw,arm,fresh,parent)
                    self.assertEqual([len(o["state"]) for o in state["optimizers"]],[109,14])
                    self.assertEqual([len(s) for s in state["models"]],[110,15])
                    study.install(fresh,state,step,arm)
                    self.assertEqual(study.signatures(fresh),wanted)
                    self.assertEqual(fresh.g._natural_r1_detail,arm=="J")
                    self.assertEqual(fresh.history_hash,study.w.history(step))
                    self.assertEqual(study.fp(parent),original)
                    with self.assertRaisesRegex(ValueError,"checkpoint compression"):
                        study.unpack(raw+b"x",arm,self.make(arm,0),parent)
                    with self.assertRaisesRegex(ValueError,"wrong model cursor"):
                        study.install(self.make(arm,0),state,20 if step==30 else 30,arm)
                    with self.assertRaisesRegex(ValueError,"crossed arm"):
                        study.unpack(raw,arm,SimpleNamespace(lineage={"research":study.R1}),parent)
                    for index in (0,1):
                        state=study.unpack(raw,arm,fresh,parent)
                        block=state["models"][0] if index==0 else state["optimizers"][0]["state"]
                        del block["0" if index==0 else 0]
                        with self.assertRaisesRegex(ValueError,"incomplete full checkpoint"):
                            study.full_layout(state,arm,trial)

    def test_bad_cpu_state_rejected_before_binding_device(self):
        for perturbation in ("parameter order","G order","D buffer","G momentum","D square","frozen clock",
                             "missing clock","wrong mode","non-finite","premature migration","stale depth"):
            fresh=self.make("F",0)
            data=self.snapshot(self.make("F",20))
            generator,critic=data["optimizers"]
            if perturbation=="parameter order":
                generator["param_groups"][0]["params"][:2]=[1,0]
            elif perturbation=="G order":
                data["models"][0].move_to_end("0")
            elif perturbation=="D buffer":
                del data["models"][1]["fixture_buffer"]
            elif perturbation=="G momentum":
                del generator["state"][0]["exp_avg"]
            elif perturbation=="D square":
                del critic["state"][13]["exp_avg_sq"]
            elif perturbation=="frozen clock":
                generator["state"][64]["step"].fill_(10.)
            elif perturbation=="missing clock":
                del critic["state"][1]["step"]
            elif perturbation=="wrong mode":
                fresh.d.eval()
            elif perturbation=="non-finite":
                generator["state"][108]["exp_avg"][0]=float("inf")
            elif perturbation=="premature migration":
                fresh.g[0]=torch.nn.Parameter(torch.ones(2,device="meta"))
            else:
                data["counts"]["generator"]=30
            fresh.install_cuda=lambda _:self.fail("invalid checkpoint reached device binding")
            with self.subTest(case=perturbation),self.assertRaises(ValueError):
                study.bind_checkpoint(fresh,data,20,"F","simulated")

    def test_both_full_updates_reach_three_groups_and_advance_all_clocks(self):
        for arm in ("F","J"):
            trial=self.make(arm,10)
            trial.g._natural_r1_detail=arm=="J"
            for p in (*trial.g,*trial.d):
                p.grad=torch.ones_like(p)
            joint=SimpleNamespace(expected=study.w.summary(np.ones(218,dtype=np.float32)),meta={})
            initial=study.signatures(trial)
            with study.intervention(trial,arm,joint) as proof:
                trial.do.step()
                trial.go.step()
            result=study.signatures(trial)
            self.assertFalse(proof["objectOnly"])
            self.assertEqual(proof["projected"],proof["appliedGradient"])
            self.assertTrue(all(v["step"]==11 for key in ("G","D") for v in result[key]))
            self.assertTrue(all(a["weight"]!=b["weight"] for a,b in zip(initial["G"],result["G"],strict=True)))
            for key,indices in study.GROUPS.items():
                missing=deepcopy(result)
                for i in indices:
                    missing["G"][i]["weight"]=initial["G"][i]["weight"]
                with self.subTest(group=key),self.assertRaises(ValueError):
                    study.verify_update(initial,missing,arm,object_only=False,full=True)
            trial.g._natural_r1_detail=arm!="J"
            with self.assertRaisesRegex(ValueError,"arm transform"),study.intervention(trial,arm,joint):
                self.fail("wrong transform accepted")

    def test_probe_and_actual_zero_frames_precede_first_update(self):
        # The real entry, counters, variant switching, FP32 codec and readback, with
        # identity forwards and an injected stop before the first optimizer call.
        root=Path(self.enterContext(TemporaryDirectory()))
        (root/"cpu").mkdir()
        self.enterContext(patch.object(study.c,"ROOT",root))
        self.enterContext(patch.multiple(study.w,create=True,ROOT=root,RUN=root,call_scopes={},guard=None,
                                         folder=None,calls={},step=0))
        def put(path,obj):
            path.parent.mkdir(parents=True,exist_ok=True)
            with path.open("xb") as dest:
                dest.write(obj if isinstance(obj,bytes) else study.c.encoded(obj))
            return study.c.binding(path)
        mask=root/"cpu/masks.npz"
        np.savez(mask,core=np.ones(1))
        put(root/"cpu/result.json",dict(masks=study.c.binding(mask)))
        targets=("002","036","038")
        common={k:np.zeros((3,128,128),dtype=np.float32) for k in targets}
        common.update(terrain=np.zeros((3,192,256),dtype=np.float32),fit=np.zeros((3,192,256),dtype=np.float32))
        enhanced={k:x if k=="terrain" else x+np.float32(.125) for k,x in common.items()}
        np.savez(root/"parent.npz",**common)
        policy=dict(target="synthetic",observations=list(study.POINTS),
                    inputs=dict(parentFrame=study.c.binding(root/"parent.npz")))
        ticket=dict(phase="first",policy=dict(sha256="a"*64))
        guard=SimpleNamespace(check=lambda *_:None,peaks={})
        def probe(g,d,*args,event,**kwargs):
            v=g(torch.zeros(1))
            for _ in range(3):
                d(v)
            for _ in range(5):
                event("complete","generator",[v])
            return dict(passed=True,optimizerUpdates=0,optimizerCreated=False)
        def collect(r,trial,samples,variants,inputs,targets,check,expanded,calls):
            self.assertTrue(expanded)
            for _ in range(13):
                trial.g(torch.zeros(1))
            calls["native"]+=17
            return (enhanced if trial.g._natural_r1_detail else common),{},dict(core=np.ones(1))
        def joint(g,*args,**kwargs):
            expected=study.hashes(enhanced if g._natural_r1_detail else common)
            return SimpleNamespace(meta=dict(prediction={k:expected[k] for k in targets}),extra=None)
        def before_update(*args,object_only,**kwargs):
            self.assertFalse(object_only)
            raise RuntimeError("isolated stop before update")
        runner=SimpleNamespace(hd=SimpleNamespace(FIT=targets),png=lambda _:b"test",
            driver=SimpleNamespace(stage0_objective=lambda *_:nullcontext(),training_precision=lambda *_:nullcontext(),
                                   precision_receipt=lambda _:{}),jp=SimpleNamespace(COMPONENTS_IN_ORDER=range(5)),
            profile=SimpleNamespace(zero_update_probe=probe),Joint=joint)
        self.enterContext(patch.multiple(study,put=put,collect=collect))
        self.enterContext(patch.object(study.sj,"candidate",lambda *_:nullcontext()))
        self.enterContext(patch.multiple(study.w,fit_step=before_update,host=lambda _: {},
                                         research_room=lambda **_:0,install_guard=lambda *_:guard))
        for arm in ("F","J"):
            trial=self.make(arm,10)
            for name in ("g","d"):
                wrapper=torch.nn.Module()
                wrapper.params=getattr(trial,name)
                wrapper.forward=lambda x:x
                setattr(trial,name,wrapper)
            folder=study.w.folder=root/"first"/arm
            initial=study.c.state_digests(trial)
            with patch.object(study,"restore_parent",return_value=(trial,{},initial)), \
                 self.assertRaisesRegex(RuntimeError,"isolated stop before update"):
                study.run_arm(runner,policy,None,{study.w.TARGET:None},None,dict(B=range(7)),None,
                              ticket,None,arm,"fixture")
            self.assertEqual(study.c.state_digests(trial),initial)
            self.assertEqual(study.w.call_scopes[arm]["entrance"],study.entrance_counts(10,arm))
            self.assertEqual(study.c.read(folder/"probe.json")["detail"],arm=="J")
            row=dict(arm=arm,baseline=study.c.binding(folder/"obs-10.json"),parent=initial,
                     zero=study.c.binding(folder/"obs-zero.json"))
            zero=study.verify_zero(row,common)
            self.assertEqual(zero["hashes"],study.hashes(enhanced if arm=="J" else common))
            self.assertEqual(zero["arrays"]==study.read(row["baseline"])["arrays"],arm=="F")
            self.assertEqual((folder/"frame-zero.bin").exists(),arm=="J")
            with self.assertRaisesRegex(ValueError,"immutable reference"):
                study.verify_zero(dict(row,zero=row["baseline"]),common)
            if arm=="J":
                prediction={k:study.hashes(common)[k] for k in targets}
                with self.assertRaisesRegex(ValueError,"training and observation disagree"):
                    study.verify_training_frame(zero,"J",11,prediction)
                shifted=dict(zero,detail=False)
                (folder/"obs-zero.json").write_bytes(study.c.encoded(shifted))
                with self.assertRaisesRegex(ValueError,"wrong zero-step identity"):
                    study.verify_zero(dict(row,zero=study.c.binding(folder/"obs-zero.json")),common)

    def test_group_evidence_rejects_a_missing_projected_gradient_or_displacement(self):
        parts={"terrain":list(study.TERRAIN),"shared":list(study.SHARED),"object":list(study.ONLY)}
        row=dict(groups=parts,roles={k:{v:dict(norm=1.) for v in ("raw","projected","actual")} for k in parts})
        actual=study.update_groups(row)
        self.assertEqual({k:v["tensors"] for k,v in actual.items()},dict(terrain=18,shared=65,objects=26))
        for key in parts:
            for field in ("actual","projected","raw"):
                changed=deepcopy(row)
                changed["roles"][key][field]["norm"]=0
                with self.assertRaisesRegex(ValueError,"gradient or displacement absent"):
                    study.update_groups(changed)


class TestR2ResearchStorage(unittest.TestCase):
    """Exercise the production room gate against an isolated registration and guard."""

    def setUp(self):
        c=study.c
        root=Path(self.enterContext(TemporaryDirectory()))
        self.run=root/c._NATURAL_R2.relative_to(c.ROOT)
        self.formal=root/c.RUN.relative_to(c.ROOT)
        self.policy=root/"data/ai-painter/system-governance/ai-painter-independence-164-v6.json"
        active=root/"active.json"
        self.enterContext(patch.multiple(c,ROOT=root,_NATURAL_R2=self.run,ACTIVE=active,RUN=self.formal,
                                         _natural_bound=False,CONTINUATION=None))
        self.run.mkdir(parents=True)
        self.formal.mkdir(parents=True)
        self.policy.parent.mkdir(parents=True)
        active.write_bytes(c.encoded(dict(runnerPid=100)))
        self.allocation=study.w.STORAGE_R2
        self.spec=dict(taskId="WORLD-BASELINE-001",runId=study.ID,revision=study.REVISION,
                       storageContract=self.allocation,formalTraining=False,publish=False,
                       limits=dict(artifactMiB=self.allocation["package"]//c.MIB))
        self.policy.write_bytes(c.encoded(self.spec))
        self.ticket=dict(ownerRunnerPid=100,runId=study.ID,policy=c.binding(self.policy))

    def test_default_ceiling_and_formal_path_remain_128_mib(self):
        c=study.c
        def standard(root):
            self.assertEqual(c.room(root,128*c.MIB),0)
            with self.assertRaisesRegex(ValueError,"128MiB"):
                c.room(root,128*c.MIB+1)
        standard(self.run)
        c.bind_natural_r2(self.run,self.policy,self.ticket,self.allocation)
        self.assertEqual(c.room(self.run,self.allocation["package"]-72*c.MIB,72*c.MIB),0)
        with self.assertRaisesRegex(ValueError,"R2 output budget"):
            c.room(self.run,self.allocation["package"]-72*c.MIB+1,72*c.MIB)
        with self.assertRaisesRegex(ValueError,"R2 root"):
            c.bind_natural_r2(self.run,self.policy,self.ticket,self.allocation)
        for candidate in (self.run/".."/"outside",self.formal/"outside"):
            with self.assertRaisesRegex(ValueError,"output location"):
                c._stage(candidate,b"test",self.run,0)
        for path in (self.formal,self.run.parent/study.R1,self.formal/study.ID):
            standard(path)
        with patch.object(c,"CONTINUATION",{}):
            standard(self.run)

    def test_spoofed_research_scope_never_extends_a_formal_or_sibling_folder(self):
        c=study.c
        alias=self.policy.with_name("copy.json")
        alias.write_bytes(self.policy.read_bytes())
        for path,policy,ticket in (
            (self.formal,self.policy,self.ticket),(self.formal/study.ID,self.policy,self.ticket),
            (self.run.parent/study.R1,self.policy,self.ticket),(self.run,alias,self.ticket),
            (self.run,self.policy,dict(self.ticket,policy=c.binding(alias))),
            (self.run,self.policy,dict(self.ticket,runId=study.R1)),
            (self.run,self.policy,dict(self.ticket,ownerRunnerPid=101)),
            (self.run,self.policy,dict(self.ticket,policy=dict(self.ticket["policy"],sha256="0"*64)))):
            with self.subTest(path=path,policy=policy),self.assertRaises(ValueError):
                c.bind_natural_r2(path,policy,ticket,self.allocation)
        with patch.object(c,"CONTINUATION",{}),self.assertRaisesRegex(ValueError,"R2 root"):
            c.bind_natural_r2(self.run,self.policy,self.ticket,self.allocation)
        for change in (dict(runId=study.R1),dict(formalTraining=True),dict(publish=True),
                       dict(revision="WORLD-BASELINE-001/M02/NATURAL-1466-R1"),
                       dict(limits=dict(artifactMiB=256)),dict(storageContract=study.w.STORAGE_R1)):
            self.policy.write_bytes(c.encoded(dict(self.spec,**change)))
            ticket=dict(self.ticket,policy=c.binding(self.policy))
            with self.subTest(change=change),self.assertRaisesRegex(ValueError,"R2 allocation"):
                c.bind_natural_r2(self.run,self.policy,ticket,self.allocation)
        self.assertFalse(c._natural_bound)
        with self.assertRaisesRegex(ValueError,"128MiB"):
            c.room(self.run,128*c.MIB+1)

    def test_failure_and_confirmation_reserves_cannot_be_spent(self):
        w,c=study.w,study.c
        c.bind_natural_r2(self.run,self.policy,self.ticket,self.allocation)
        roots=[self.run.parent/k for k in w.RETAINED_R2]
        records=self.run.parent/"records"
        for folder in [*roots,records]:
            folder.mkdir()
        limits=self.allocation
        actual={folder:0 for folder in (*roots,records)}
        actual[roots[-1]]=limits["shared"]-limits["history"]-limits["confirmation"]-limits["package"]
        additional=limits["package"]-limits["records"]-72*c.MIB
        self.enterContext(patch.multiple(w,ID=study.ID,RUN=self.run,RECORDS_R1=records,evidence_bytes=actual.__getitem__))
        self.enterContext(patch.object(w.shutil,"disk_usage",return_value=SimpleNamespace(free=2**31+additional)))
        self.assertEqual(w.research_room(additional,72*c.MIB),0)
        with self.assertRaisesRegex(ValueError,"R2 output budget"):
            w.research_room(additional+1,72*c.MIB)
        actual[roots[0]]=1
        with self.assertRaisesRegex(ValueError,"cumulative"):
            w.research_room(additional,72*c.MIB)
        actual[roots[-1]]=0
        with self.assertRaisesRegex(ValueError,"history"):
            w.research_room(additional,72*c.MIB)


class TestIndependentFailureEvidence(unittest.TestCase):
    def setUp(self):
        temp=TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.stage=Path(temp.name)/"first"
        self.arm=self.stage/"F"
        self.arm.mkdir(parents=True)
        self.guard=SimpleNamespace(check=lambda *_:None,completed=dict(D=10,G=10),peaks={})
        self.enterContext(patch.object(study.c,"ROOT",Path(temp.name)))
        self.enterContext(patch.multiple(study.w,create=True,guard=self.guard,folder=self.arm,
                                         calls=dict(D=0,G=0),call_scopes={},step=10,ID=study.ID,receipt={"fixture":1}))

    def test_injected_failure_after_one_forward_survives_outer_handler(self):
        # The actual arm entry and worker failure formatter. No device, optimizer or model checkpoint.
        trial=SimpleNamespace(g=torch.nn.Identity(),d=torch.nn.Identity(),lineage={})
        def inject(*args):
            trial.g(torch.ones(1))
            raise RuntimeError("injected after G returned")
        policy=dict(target="synthetic",isolatedBytes=0,retained=[])
        ticket=dict(phase="first",policy=dict(sha256="0"*64))
        with patch.object(study.w,"install_guard",return_value=self.guard), \
             patch.object(study,"restore_parent",return_value=(trial,{},{})), \
             patch.object(study.w,"research_room"), patch.object(study,"probe",side_effect=inject):
            try:
                study.run_arm(None,policy,None,{study.w.TARGET:None},None,None,None,ticket,None,"F","fixture")
            except RuntimeError as error:
                record=worker.failure_record(self.stage,"first",True,error)
            else:
                self.fail("injection not reached")
        trial.g(torch.ones(1))  # scopes remove hooks even on exceptional exit
        self.assertEqual(record["message"],"injected after G returned")
        self.assertEqual(record["calls"],dict(D=0,G=1,native=0))
        self.assertEqual(record["callsByArm"],{"F":{"entrance":record["calls"]}})
        self.assertEqual(record["counts"],dict(D=10,G=10))
        self.assertEqual(record["updates"]["F"],dict(startDepth=10,intents=dict(D=0,G=0),
            confirmed=dict(D=0,G=0),unknown=[],depth=dict(D=10,G=10)))

    def test_completed_calls_span_scopes_but_rejected_forward_does_not_count(self):
        trial=SimpleNamespace(g=torch.nn.Identity(),d=torch.nn.Identity())
        x=torch.ones(1)
        with study.count_networks(trial,study.call_scope("F","entrance")):
            trial.g(x)
        calls=study.call_scope("F","pairs")
        with self.assertRaisesRegex(ValueError,"unexpected network call"):
            with study.count_networks(trial,calls,dict(G=1,D=1)):
                trial.d(trial.g(x))
                trial.g(x)
        with study.count_networks(trial,study.call_scope("J","review")):
            trial.g(x)
        row=worker.failure_record(self.stage,"review-first",True,ValueError("review drift"))
        self.assertEqual(row["calls"],dict(D=1,G=3,native=0))
        self.assertEqual(row["callsByArm"]["F"]["pairs"],dict(D=1,G=1,native=0))
        self.assertEqual(row["updates"],{})
        self.assertIsNone(row["counts"])

    def test_unpublished_confirmation_is_unknown_even_after_memory_advanced(self):
        for key in ("D","G"):
            identity=dict(runId=study.ID,pid=os.getpid(),key=key,step=11)
            intent=self.arm/f"11-{key}-intent.json"
            intent.write_bytes(study.c.encoded(dict(identity,ticket=study.w.receipt)))
            self.guard.completed[key]+=1
            if key=="D":
                confirmed=self.arm/"11-D-confirmed.json"
                confirmed.write_bytes(study.c.encoded(dict(identity,intent=study.c.binding(intent),
                                                            completed=self.guard.completed)))
        error=OSError("publication failed")
        row=worker.failure_record(self.stage,"first",True,error)
        self.assertEqual(row["completedInMemory"],dict(D=11,G=11))
        self.assertEqual(row["counts"],dict(D=11,G=None))
        self.assertEqual(row["updates"]["F"],dict(startDepth=10,intents=dict(D=1,G=1),
            confirmed=dict(D=1,G=0),unknown=[dict(key="G",step=11)],depth=dict(D=11,G=None)))
        confirmed.write_bytes(b"{}")
        row=worker.failure_record(self.stage,"first",True,error)
        self.assertEqual(row["message"],"publication failed")
        self.assertIsNone(row["counts"])
        self.assertIsNone(row["updates"]["F"]["confirmed"])
        self.assertTrue(row["updates"]["F"]["unknown"])
        legacy=worker.failure_record(self.stage,"A",False,error)
        self.assertEqual(legacy["counts"],self.guard.completed)
        self.assertNotIn("updates",legacy)


class TestExecutionScope(unittest.TestCase):
    def test_update_clock_preserves_sub_tick_intervals(self):
        import time
        w=study.w
        policy=dict(operationWindow={"first":w.SUPERVISED_WINDOW},
                    storageContract={"revision":w.c.EXTENSION_1644},clockIdentity={"program":"x"},programDigest="x")
        with patch.object(time,"perf_counter_ns",side_effect=[1000,1100,1450,1600]), \
                patch.object(time,"monotonic_ns",return_value=1000):
            clock=w.UpdateClock(policy,"first",{})
            clock.mark("intentD",arm="F",pair=11)
            raw=clock.finish()
        self.assertEqual(raw["rows"][0]["startNs"],"1100")
        self.assertEqual(raw["rows"][0]["endNs"],"1450")
        self.assertEqual(raw["counter"]["source"],time.get_clock_info("perf_counter").implementation)

    def test_cpu_rock_output_scope(self):
        import paired_output_164 as out
        for obj in ("002","036","038"):
            for step in (1,4):
                key=f"rock-common-{obj}-{step}.f32.z"
                self.assertEqual(out.destination("cpu",key),Path("cpu")/key)
                for stage,bad in (("first",key),("cpu","../"+key),("cpu",key+".tmp"),("cpu",key.replace(obj,"001"))):
                    with self.assertRaises(ValueError):
                        out.destination(stage,bad)

    def test_recovery_private_directory(self):
        import paired_output_164 as out
        nonce="98d7e054-60cc-47e2-8d1c-f7c4664b4a4b"
        run=out.RUNS[0]
        with patch.dict(os.environ,{"AI_PAINTER_EXECUTION":run+"-g"+"e"*32}):
            self.assertEqual(out.layout(run,nonce).parent.name,run+"-g"+"e"*32)
            with self.assertRaises((ValueError,RuntimeError,AssertionError)):
                out.layout(out.RUNS[1],nonce)


class TestContinueStudy(unittest.TestCase):
    """Exercise the policy, CPU captures and update barrier using temporary CPU fixtures."""

    def setUp(self):
        self.root=Path(self.enterContext(TemporaryDirectory()))
        self.addCleanup(study.st.restore_rng,study.st.rng())
        self.enterContext(patch.multiple(study.w,create=True,ROOT=self.root,RUN=self.root,
            ID=study.w.ID_CONTINUE,np=np,torch=torch,guard=None,calls={},call_scopes={},step=10,
            receipt={"fixture":1},folder=self.root/"first"))
        self.enterContext(patch.object(study.c,"ROOT",self.root))
        self.enterContext(patch.object(study,"put",self.put))
        self.zones=dict(windows={"002":[144,60],"036":[184,436],"038":[364,492]},
            footprints={f"{k:03}":[k*8,640,3,2] for k in range(1,53)})
        self.zones["footprints"].update({"012":[164,141,11,21],"002":[195,148,31,22],
                                        "036":[241,494,15,20],"038":[423,554,10,13]})
        self.zones_ref=self.put(self.root/"zones.json",self.zones)
        self.enterContext(patch.object(study,"ZONES_SHA",self.zones_ref["sha256"]))

    @staticmethod
    def put(path,obj,**kwargs):
        path.parent.mkdir(parents=True,exist_ok=True)
        with path.open("wb" if kwargs.get("replace") else "xb") as f:
            f.write(obj if isinstance(obj,bytes) else study.c.encoded(obj))
        return study.c.binding(path)

    @staticmethod
    def frame(level,*,failed=False,expanded=True):
        world=np.full((3,192,256),level,dtype=np.float32)
        local=np.full((3,128,128),level,dtype=np.float32)
        values=dict(terrain=np.zeros_like(world),fit=world,typed=np.zeros_like(world),base=world,
                    terrain002=np.zeros_like(local))
        for name in ("002","036","038"):
            values[name]=local
            values["base"+name]=local
            values["typed"+name]=np.zeros_like(local)
        for k in study.CONTROLS:
            if expanded or k.startswith("remove"):
                values["ctl_"+k]=world
                values["native_"+k]=local
        if expanded:
            values["native_originEast"]=local
            values["native_moveEast"]=local
            values["ground_originEast"]=np.zeros_like(local)
            values["ground_move002"]=np.zeros_like(local)
            values["ground_moveEast"]=np.zeros_like(local)
        if failed:
            values["native_remove002"]=local.copy()
            values["native_remove002"][:,81:102,20:31]+=.0051651234
        return values

    def policy(self,mode,segments):
        w=study.w
        arms=["F","J"] if mode=="paired" else ["J"]
        points,schedule=study.segment_schedule(segments,arms)
        n=sum(segments)
        return dict(runId=w.ID_CONTINUE,revision=w.STORAGE_CONTINUE["revision"],model="spatial_joint_v1",
            factor="post-readout-contrast-v1",trainable={k:study.CONTINUE_ARMS[k] for k in arms},
            switches={k:study.switches(k) for k in arms},arms=arms,segments=segments,mode=mode,
            target=w.TARGET,budget=n*len(arms),pairsPerArm=n,orderPerArm=[w.TARGET]*n,
            stops=[10+sum(segments[:i+1]) for i in range(len(segments))],observations=points,
            calls=dict(schedule=schedule,arrays=list(self.frame(0)),diagnostic=dict(appearance=12,compose=14)),
            inputs=dict(zones=self.zones_ref))

    @staticmethod
    def isolated_planes(meta, obj):
        left, y, n, h = meta["rect"]
        top = y+h-n
        step = meta["step"]
        view = SimpleNamespace(kind=obj["kind"], role=meta["role"], left=left, top=top)
        x, y, w, height = meta["support"]
        mask = np.zeros((n, n), bool)
        mask[y:y+height, x:x+w] = True
        count = np.zeros((768//step, 1024//step), np.int16)
        count[top:top+n, left:left+n] = mask
        return study.sj._planes(view, obj, step, mask, mask, count)

    @staticmethod
    def trace_inputs(meta, table):
        left, top, side, _ = meta["codeRect"]
        step = meta["step"]
        y, x = np.indices((side, side))
        x = (x+left)*step+step//2
        y = (y+top)*step+step//2
        inputs = np.zeros((23, side, side), np.float32)
        for obj in table:
            box = obj["footprint"]
            mask = ((x >= box["x"]) & (x < box["x"]+box["width"]) &
                    (y >= box["y"]) & (y < box["y"]+box["height"]))
            inputs[9, mask] = 1
            inputs[{"tree": 10, "rock": 11, "shrub": 12}[obj["kind"]], mask] = 1
            if obj["objectId"] == meta["objectId"]:
                inputs[14, mask] = 1
        return inputs

    def test_compact_trace_checks_sampled_support_and_activation(self):
        table = [dict(kind="tree", objectId="test:002", value=2,
                      footprint=dict(x=195, y=148, width=31, height=22))]
        meta = study.rock_geometry("002", 4, [144, 60], table, compact=True)
        n, m = 32*32, 32*48
        fields = np.zeros(study.trace_size(meta)[0]//4, "<f4")
        inputs = fields[:23*n].reshape(23, 32, 32)
        inputs[:] = self.trace_inputs(meta, table)
        permit, taper, strength, weight = fields[31*n+8*m:31*n+12*m].reshape(4, 48, 32)
        plane = self.isolated_planes(meta, table[0])
        permit[:] = plane["permit"]
        taper[:] = plane["taper"]
        strength.fill(.5)
        weight[:] = taper*strength
        verify = lambda: study.check_compact_transport(fields.tobytes(), meta, table)
        verify()
        # First core sample is (198,150) on the original grid.
        for index, value in [((9, 14, 13), 0), ((10, 14, 13), 0), ((11, 14, 13), 1),
                             ((12, 0, 0), 1), ((14, 14, 13), 2/255), ((14, 14, 12), 1),
                             ((15, 0, 0), 1/255), ((16, 31, 31), 1)]:
            old = inputs[index]
            self.assertNotEqual(old, value)
            inputs[index] = value
            with self.assertRaisesRegex(ValueError, "instance trace input"):
                verify()
            inputs[index] = old
        # Keep the local weight product consistent in each invalid trace.
        for at, new_permission, new_taper in [((32, 16), 0, 0), ((32, 16), 1, .5),
                                               ((0, 0), 1, 0), ((12, 16), 0, 0)]:
            self.assertNotEqual((permit[at], taper[at]), (new_permission, new_taper))
            before = permit[at], taper[at], weight[at]
            permit[at], taper[at], weight[at] = new_permission, new_taper, new_taper*.5
            with self.assertRaisesRegex(ValueError, "instance trace (permission|taper)"):
                verify()
            permit[at], taper[at], weight[at] = before
        near = dict(kind="shrub", objectId="test:012", value=12,
                    footprint=dict(x=164, y=141, width=11, height=21))
        with self.assertRaisesRegex(ValueError, "instance trace permission"):
            study.check_compact_transport(fields.tobytes(), meta, [near, *table])
        verify()
        for i, value in [(31*n, 1.e-8), (31*n+10*m, .501), (23*n+16*32+16, .5)]:
            old = fields[i]
            fields[i] = value
            with self.assertRaisesRegex(ValueError, "instance trace (transport|strength)"):
                verify()
            fields[i] = old
        verify()

    def test_readout_projection_verifies_neutral_clipping_and_category_logits(self):
        raw=torch.tensor([[.125,.125,.08,.2,0.],[-.125,.125,-.1,.05,0.],[0.,.125,.03,-.1,0.]])
        ground=torch.tensor([[.5,.5,1.,.7,.5],[.5,.4,.25,.4,.5],[.5,.3,0.,.1,.5]])
        total=torch.zeros_like(raw)
        total[:,3]=torch.tensor([-.4,.6,.2])
        z=torch.logit(ground.clamp(1e-5,1-1e-5))+total
        expected=study.sj._footprint_chroma(raw[None,:,None,:],z[None,:,None,:])[0].numpy()
        self.assertEqual(expected[0,0,0],.125)
        self.assertFalse(expected[:,:,1].any())
        def check(base, typed=total):
            study.check_instance_chroma(raw[:,None].numpy(),ground[:,None].double().numpy(),
                                        typed[:,None].numpy(),base)
        check(expected)
        with self.assertRaisesRegex(ValueError,"instance trace chroma"):
            check(expected,torch.zeros_like(total))
        for column,value,reason in [(0,.1250001,"chroma"),(1,1e-9,"neutral footprint"),
                                    (3,.01,"chroma"),(4,1e-9,"neutral footprint")]:
            changed=expected.copy()
            changed[0,0,column]=value
            with self.assertRaisesRegex(ValueError,"instance trace "+reason):
                check(changed)

    def test_joint_frozen_evidence_keeps_crown_code_signs_and_reference_frames(self):
        policy=self.policy("single",[1])
        policy["windows"]=self.zones["windows"]
        policy["calls"]["instanceTrace"]=deepcopy(study.OBJECT_REQUEST)
        self.assertTrue(study.rock_request(policy))
        with self.assertRaisesRegex(ValueError,"requires a new study binding"):
            study.verify_successor(policy)
        table=[]
        traces={(step,"rocks"):{} for step in (1,4)}
        frames={k:np.zeros_like(v) for k,v in self.frame(0).items()}
        for name in ("002","036","038","fit","terrain"):
            frames[name].fill(.5)
        rects={"002":[(146,30),(36,7)],"036":[(184,439),(45,109)],"038":[(363,496),(90,123)]}
        for key,origins in rects.items():
            frames["terrain"+key]=np.full_like(frames[key],.5)
            kind="tree" if key=="002" else "rock"
            table.append(dict(kind=kind,objectId="test:"+key,value=int(key),
                              footprint=dict(zip(("x","y","width","height"),self.zones["footprints"][key]))))
            for step,(left,top) in zip((1,4),origins):
                n=128//step
                h=n+n//2 if kind=="tree" else n
                x,y=policy["windows"][key]
                region=(x-4,y-4,136,136) if step==1 else (0,0,256,192)
                row=traces[step,"rocks"][key]=dict(key=key,object_id="test:"+key,instance_value=int(key),
                    step=step,role="object_"+kind,rect=(left,top,n,h),region=region)
                for name,d in {**study.ROCK_FIELDS,**dict.fromkeys(study.ROCK_FRAME,3)}.items():
                    shape=(n,n) if name in ("inputs","code") else (h,n) if name in study.TRANSPORT_FIELDS else region[3:1:-1]
                    row[name]=torch.zeros(d,*shape,dtype=torch.bool if name=="permit" else torch.float32)
                row["inputs"][0].fill_(37/255)
                row["code"][7,0,1]=-.0
                row["code"][2,n//2,n//2]=.125
                meta=study.rock_geometry(key,step,[x,y],table,compact=True)
                row["inputs"][9:] = torch.from_numpy(self.trace_inputs(meta, table)[9:])
                if key=="002":
                    row["inputs"][20,:,0]=1 if step==1 else 56/255
                    if step==4:
                        row["inputs"][20,:,1]=8/255
                plane=self.isolated_planes(meta,table[-1])
                row["permit"]=torch.from_numpy(plane["permit"])[None]
                row["taper"]=torch.from_numpy(plane["taper"]).float()[None]
                axes=tuple(torch.from_numpy(m).float()[None] for m in plane["kernel"])
                row["transport"]=study.sj._transport(row["code"][None],axes)[0]
                row["strength"]=torch.sigmoid(row["transport"][:1]-row["transport"][1:2])
                row["weight"]=row["strength"]*row["taper"]
                row["ground"].fill_(.5)
                row["rgb"].fill_(.5)
                out, src = study.sj._overlap(region, row["rect"])
                alpha = row["weight"]
                row["alpha"][:,out[0],out[1]] = alpha[:,src[0],src[1]]
                value = row["transport"]*alpha/alpha.clamp_min(.25)
                row["value"][:,out[0],out[1]] = value[:,src[0],src[1]]
        original = np.zeros((23,768,1024), np.uint8)
        original[0] = 37
        original[15:17] = 121
        original[20,:,146] = 255
        for item in table:
            f = item["footprint"]
            for channel in (9, {"tree":10,"rock":11}[item["kind"]], 14):
                original[channel,f["y"]:f["y"]+f["height"],f["x"]:f["x"]+f["width"]] = (
                    item["value"] if channel == 14 else 255)
        previous = dict(sha256="1"*64)
        channels = {name:dict(continuous=i>=15,original=study.digest(original[i])) for i,name in enumerate(ORDER)}
        row = dict(key="original", table=table, digest=study.digest(original),
                   file=self.put(self.root/"original.z",zlib.compress(original)))
        policy["inputs"].update(previousPolicy=previous,
            parentPackage=self.put(self.root/"parent.json",dict(policy=previous,variants=[row])),
            conditions=self.put(self.root/"conditions.json",dict(sample=policy["target"],channels=channels)))
        del original
        source=study.original_trace_conditions(policy,table)
        self.assertEqual(list(source[4][20,23,36:39]), [56,8,0])
        bad=deepcopy(policy)
        bad["inputs"].pop("conditions")
        with self.assertRaisesRegex(ValueError,"instance trace input binding"):
            study.original_trace_conditions(bad,table)
        with self.assertRaisesRegex(ValueError,"instance trace original table"):
            study.original_trace_conditions(policy,table[:-1])
        # Exercise the publication check without a prior digest to compare.
        tree = traces[1,"rocks"]["002"]
        x, y = self.zones["windows"]["002"]
        def check(item, frame=frames):
            return study.rock_patch(item,"002",1,[x,y],table,frame,compact=True,source=source)
        check(tree)
        for ch in (0,1,2,3,4,5,6,7,8,13,17,18,19,20,21,22):
            altered = tree["inputs"].clone()
            altered[ch,0,125] = 1/255
            with self.assertRaisesRegex(ValueError, "instance trace input source"):
                check(dict(tree,inputs=altered))
        for name in ("alpha","value","typed","raw_base"):
            altered = tree[name].clone()
            altered[0,100,70] = .0625
            with self.assertRaisesRegex(ValueError,"instance trace (alpha|feature|category|footprint)"):
                check(dict(tree,**{name:altered}))
        altered = tree["rgb"].clone()
        altered[0,100,70] = .51
        with self.assertRaisesRegex(ValueError,"instance trace composition"):
            check(dict(tree,rgb=altered),dict(frames,**{"002":altered[:,4:132,4:132].numpy()}))
        del source
        study.w.folder=self.root/"cpu"
        def save(prior=None):
            return study.rock_evidence(policy,traces,frames,table,lambda:None,prior)
        prior=save()
        self.assertEqual(len(prior),6)
        self.assertEqual(prior["002-1"]["rect"],[146,30,128,192])
        self.assertEqual(prior["002-4"]["codeRect"],[36,23,32,32])
        study.w.folder=self.root/"reload"
        self.assertEqual(save(prior),prior)
        study.verify_rock_evidence(policy,prior,frames,table)
        # The raw footprint stays bound to common, even when the effective
        # frame changes both the footprint and the resulting probability.
        current=deepcopy(frames)
        current["base002"][0,96,66]=.125
        current["002"][0,96,66]=1/(1+np.exp(-.125))
        t=traces[1,"rocks"]["002"]
        base,rgb=t["base"].clone(),t["rgb"].clone()
        base[0,100,70]=.125
        rgb[0,100,70]=float(current["002"][0,96,66])
        # Both the RGB and the hashes agree with the forged effective
        # footprint. Zero input still cannot generate a red residual in J.
        with patch.dict(t,base=base,rgb=rgb),self.assertRaisesRegex(ValueError,"instance trace neutral footprint"):
            study.rock_evidence(policy,traces,current,table,lambda:None,prior,stage="J")
        forged=deepcopy(prior)
        forged["002-1"]["frame"].update(base=study.digest(current["base002"].tobytes()),
                                         rgb=study.digest(current["002"].tobytes()))
        with self.assertRaisesRegex(ValueError,"instance trace neutral footprint"):
            study.verify_rock_evidence(policy,forged,current,table,prior,stage="J")
        with self.assertRaisesRegex(ValueError,"instance trace common footprint"):
            study.verify_rock_evidence(policy,forged,current,table,prior)
        effective=study.rock_evidence(policy,traces,frames,table,lambda:None,prior,stage="J")
        study.verify_rock_evidence(policy,effective,frames,table,prior,stage="J")
        broken=deepcopy(prior)
        # The outer receipt and payload agree but the category input is wrong.
        before=study.read_rock_blob
        def inconsistent(ref,filename,meta):
            data=before(ref,filename,meta)
            if meta["key"]=="002" and meta["step"]==1:
                a=np.frombuffer(data,dtype="<f4").copy()
                a[31*n0+12*m0+96*128+66]=.0625
                data=a.tobytes()
                broken["002-1"]["sha256"]=study.digest(data)
            return data
        n0,m0=128*128,128*192
        with patch.object(study,"read_rock_blob",side_effect=inconsistent),self.assertRaisesRegex(
                ValueError,"instance trace feature"):
            study.verify_rock_evidence(policy,broken,frames,table)
        def shifted(ref,filename,meta):
            data=before(ref,filename,meta)
            if meta["key"]=="038" and meta["step"]==4:
                fields=np.frombuffer(data,"<f4").copy()
                fields[21*32*32+1]=np.float32(1/255)
                data=fields.tobytes()
                broken["038-4"]["sha256"]=study.digest(data)
            return data
        broken=deepcopy(prior)
        with patch.object(study,"read_rock_blob",side_effect=shifted),self.assertRaisesRegex(
                ValueError,"instance trace input source"):
            study.verify_rock_evidence(policy,broken,frames,table)
        row=traces[1,"rocks"]["002"]
        for field,idx,value in [("code",(7,0,1),0.),("code",(1,0,0),.5),("transport",(0,0,0),.625),
                                ("inputs",(0,0,0),.5),("inputs",(1,0,0),-.0)]:
            changed=row[field].clone()
            changed[idx]=value
            with patch.dict(row,{field:changed}),self.assertRaisesRegex(ValueError,"instance trace"):
                save(prior)
        with patch.dict(row,rect=(146,94,128,128)),self.assertRaisesRegex(ValueError,"instance trace"):
            save(prior)
        with patch.dict(policy["calls"]["instanceTrace"],subjects=["036","038"]),self.assertRaisesRegex(
                ValueError,"instance trace contract"):
            study.rock_request(policy)
        self.assertFalse(study.w.folder.exists())

    def test_frozen_instance_fields_bind_geometry_float_bits_and_independent_reload(self):
        policy=self.policy("single",[10])
        policy["windows"]=self.zones["windows"]
        self.assertFalse(study.rock_request(policy))
        policy["calls"]["instanceTrace"]=deepcopy(study.ROCK_REQUEST)
        self.assertTrue(study.rock_request(policy))
        frames=self.frame(.25)
        for k in study.ROCK_KEYS:
            frames["terrain"+k]=np.zeros_like(frames[k])
        table=[]
        traces={}
        rects={1:{"036":(184,439),"038":(363,496)},4:{"036":(45,109),"038":(90,123)}}
        for k in study.ROCK_KEYS:
            box=self.zones["footprints"][k]
            table.append(dict(kind="rock",objectId="original:"+k,value=int(k),
                              footprint=dict(zip(("x","y","width","height"),box))))
        for step in (1,4):
            rows=traces[step,"rocks"]={}
            p=128//step
            for k in study.ROCK_KEYS:
                x,y=policy["windows"][k]
                region=(x-4,y-4,136,136) if step==1 else (0,0,256,192)
                row=rows[k]=dict(role="object_rock",object_id="original:"+k,step=step,region=region,rect=rects[step][k]+(p,p),
                                 key=k,instance_value=int(k))
                local=True
                for name,n in {**study.ROCK_FIELDS,**dict.fromkeys(study.ROCK_FRAME,3)}.items():
                    if name=="value":
                        local=False
                    h,w=(p,p) if local else (region[3],region[2])
                    row[name]=torch.zeros(n,h,w,dtype=torch.bool if name=="permit" else torch.float32)
                for name,prefix in (("ground","terrain"),("typed_sum","typed"),("base","base"),("rgb","")):
                    if step==1:
                        row[name][:,4:132,4:132]=torch.from_numpy(frames[prefix+k])
                    else:
                        row[name]=torch.from_numpy(frames[prefix or "fit"]).clone()
        def save(prior=None):
            return study.rock_evidence(policy,traces,frames,table,lambda:None,prior)
        study.w.folder=self.root/"cpu"
        prior=save()
        self.assertEqual(set(prior),{"036-1","036-4","038-1","038-4"})
        study.w.folder=self.root/"reload"
        self.assertEqual(save(prior),prior)
        self.assertFalse(study.w.folder.exists())
        study.verify_rock_evidence(policy,prior,frames,table)
        row=traces[1,"rocks"]["036"]
        other=deepcopy(table)
        other[0]["objectId"]="alien:036"
        with self.assertRaisesRegex(ValueError,"instance trace verification"):
            study.verify_rock_evidence(policy,prior,frames,other)
        with patch.dict(row,object_id="alien:036"),self.assertRaisesRegex(ValueError,"instance trace identity"):
            save(prior)
        with patch.dict(row,rgb=torch.full_like(row["rgb"],.5)),patch.dict(
                frames,{"036":np.full_like(frames["036"],.5)}):
            effective=save(prior)
            self.assertNotEqual(effective["036-1"]["frame"],prior["036-1"]["frame"])
            self.assertEqual(effective["036-1"]["blob"],prior["036-1"]["blob"])
            study.verify_rock_evidence(policy,effective,frames,table,prior)
            with self.assertRaisesRegex(ValueError,"instance trace verification"):
                study.verify_rock_evidence(policy,prior,frames,table)

        for field,value,reason in (("key","038","identity"),("step",4,"identity"),
                                   ("instance_value",38,"identity"),("rect",(184,436,128,128),"extent"),
                                   ("role","object_tree","identity"),("region",(185,439,136,136),"crop")):
            with patch.dict(row,{field:value}),self.assertRaisesRegex(ValueError,"instance trace "+reason):
                save(prior)
        for field,value,reason in (("code",float("nan"),"nonfinite"),("weight",.1,"weighting"),
                                   ("typed_sum",.8,"frame"),("rgb",.7,"frame"),("transport",.9,"readback")):
            with patch.dict(row,{field:torch.full_like(row[field],value)}),self.assertRaisesRegex(
                    ValueError,"instance trace "+reason):
                save(prior)
        with patch.dict(prior["036-1"],{"step":4}),self.assertRaisesRegex(ValueError,"instance trace reload"):
            save(prior)
        for invalid in (None,{},dict(study.ROCK_REQUEST,scales=[1]),dict(study.ROCK_REQUEST,subjects=["036"])):
            with patch.dict(policy["calls"],{"instanceTrace":invalid}),self.assertRaisesRegex(
                    ValueError,"instance trace contract"):
                study.verify_successor(policy)

    def test_v7_cannot_dispatch_and_v8_requires_readout_without_input_enhancement(self):
        w=study.w
        old="independence-164-v7"
        self.assertEqual(w.ID_CONTINUE,"independence-164-v8")
        self.assertEqual(w.RETAINED_CONTINUE,w.RETAINED_R2+(w.ID_R2,old))
        p=self.policy("single",[10,10])
        self.assertEqual(p["trainable"],{"J":"Post-Readout"})
        self.assertEqual(p["switches"]["J"],dict(detail=False,intrinsic=False,composition=True,readout=True))
        self.assertEqual(study.switches("F"),dict(p["switches"]["J"],readout=False))
        for arm in ("F","J"):
            self.assertEqual(study.switches(arm,True),dict.fromkeys(study.SWITCHES,False))
        old_config=dict(p,runId=old,factor="intrinsic-composition-v1",trainable={"J":"Full-Composition"},
                        switches={"J":dict(detail=True,intrinsic=True,composition=True)})
        pin=self.put(self.root/("ai-painter-"+old+".json"),old_config)["sha256"]
        next_path=self.root/("ai-painter-"+w.ID_CONTINUE+".json")
        self.put(next_path,old_config)
        with self.assertRaisesRegex(ValueError,"crossed study identity"):
            worker.independent_identity(self.root,pin)
        new_pin=self.put(next_path,p,replace=True)["sha256"]
        with self.assertRaisesRegex(ValueError,"retired"):
            worker.independent_identity(self.root,pin)
        self.assertEqual(worker.independent_identity(self.root,new_pin),w.ID_CONTINUE)
        for key in ("runId","factor","trainable","switches"):
            with self.assertRaises(ValueError):
                study.verify_successor(dict(p,**{key:old_config[key]}))
        for name,flag in p["switches"]["J"].items():
            with self.assertRaises(ValueError):
                study.verify_successor(dict(p,switches={"J":dict(p["switches"]["J"],**{name:not flag})}))

    def test_readout_activation_tracks_changed_components_on_both_scales(self):
        before=study.hashes(self.frame(0))
        after=study.hashes(self.frame(.125))
        effects=study.component_changes(before,after)
        self.assertEqual(effects["fit"],dict(rgbChanged=True,changed=["base"]))
        self.assertEqual(effects["002"],dict(rgbChanged=True,changed=["base002"]))
        self.assertEqual(effects["038"],dict(rgbChanged=True,changed=["base038"]))
        for key in ("fit","002","base","base002"):
            with self.assertRaisesRegex(ValueError,"inactive"):
                study.component_changes(before,dict(after,**{key:before[key]}))
        with self.assertRaisesRegex(ValueError,"terrain drift"):
            study.component_changes(before,dict(after,terrain=after["fit"]))
        for key in ("typed","typed002","typed036","typed038"):
            with self.assertRaisesRegex(ValueError,"typed readout drift"):
                study.component_changes(before,dict(after,**{key:after["base"+key[5:]]}))

    def test_continue_storage_is_exclusive_to_bound_folder(self):
        c,w=study.c,study.w
        run=self.root/".runtime/ai-painter/learning-capacity-experiments"/w.ID_CONTINUE
        run.mkdir(parents=True)
        policy=self.root/"data/ai-painter/system-governance/ai-painter-independence-164-v8.json"
        active=self.root/"owner.json"
        self.put(active,dict(runnerPid=100))
        spec=dict(runId=w.ID_CONTINUE,taskId="WORLD-BASELINE-001",revision=w.STORAGE_CONTINUE["revision"],
                  factor="post-readout-contrast-v1",
                  formalTraining=False,publish=False,storageContract=w.STORAGE_CONTINUE,limits=dict(artifactMiB=192))
        ticket=dict(runId=w.ID_CONTINUE,ownerRunnerPid=100,policy=self.put(policy,spec))
        self.enterContext(patch.multiple(c,_NATURAL_CONTINUE=run,ACTIVE=active,_natural_bound=False,
                                         CONTINUATION=None))
        for other in (run.parent/study.ID,run.parent/"independence-164-v7",c.RUN,self.root):
            with self.assertRaises(ValueError):
                c.bind_natural_continue(other,policy,ticket,w.STORAGE_CONTINUE)
        for bad in (dict(ticket,ownerRunnerPid=99),dict(ticket,runId=study.ID),dict(ticket,policy={})):
            with self.assertRaises(ValueError):
                c.bind_natural_continue(run,policy,bad,w.STORAGE_CONTINUE)
        with self.assertRaisesRegex(ValueError,"128MiB"):
            c.room(run,129*c.MIB)
        c.bind_natural_continue(run,policy,ticket,w.STORAGE_CONTINUE)
        self.assertEqual(c.room(run,120*c.MIB,72*c.MIB),0)
        with self.assertRaisesRegex(ValueError,"1503 output budget"):
            c.room(run,120*c.MIB+1,72*c.MIB)
        sibling=run.parent/study.ID
        sibling.mkdir()
        with self.assertRaisesRegex(ValueError,"128MiB"):
            c.room(sibling,129*c.MIB)
        with patch.object(c,"CONTINUATION",{}),self.assertRaisesRegex(ValueError,"128MiB"):
            c.room(run,129*c.MIB)

    def test_trace_coordinates_keep_native_core_and_area_weights(self):
        channels=("collision","object_tree")
        box=(3,4,5,1)
        for scale in (1,4):
            source=dict(key="012",role="shrub",rect=(0,0,8,8),region=(0,0,8,8),
                        inputs=torch.zeros(2,8,8),mean=None,variance=None,stats=None)
            for field in ("code","transport","value","alpha","typed","raw_base","base","ground","rgb"):
                source[field]=torch.zeros(3,8,8)
            donor=deepcopy(source)
            donor["inputs"][1,4,3]=1
            donor["rgb"][:,4//scale,3//scale]=1
            out=study.trace_difference(source,donor,channels,box,scale)
            self.assertEqual(out["first"],"inputs")
            self.assertEqual(set(out["fields"]["inputs"]["channels"]),{"object_tree"})
            self.assertEqual(out["fields"]["rgb"]["mae"],.2)
            self.assertEqual(out["fields"]["rgb"]["size"],15)
            self.assertEqual(out["notApplicable"],dict.fromkeys(("stats","mean","variance"),"N/A"))

    def test_modes_short_segments_and_precise_call_contract(self):
        for mode,segments,points,pairs in (("observe",[0],[10],[0,0,0]),
                ("single",[1],[10,11],[15,3,20]),("single",[8,2],[10,11,15,18,19,20],[45,24,61]),
                ("paired",[5,1],[10,11,15,16],[31,15,42]),
                ("single",[10,10],[10,11,15,20,21,25,30],[49,30,67])):
            with self.subTest(mode=mode,segments=segments):
                p=self.policy(mode,segments)
                study.verify_successor(p)
                self.assertEqual(p["observations"],points)
                self.assertEqual(p["calls"]["schedule"]["first"],pairs)
                self.assertEqual(study.stage_bounds(p,"first"),(10,10+segments[0]))
                if len(segments)==1:
                    with self.assertRaisesRegex(ValueError,"unregistered"):
                        study.stage_bounds(p,"last")
                else:
                    self.assertEqual(study.stage_bounds(p,"last"),(10+segments[0],10+sum(segments)))
                for change in (dict(mode="anything"),dict(runId=study.ID),dict(arms=["F"]),
                               dict(segments=[True]),dict(segments=[0,1]),dict(segments=[11]),
                               dict(switches={"J":dict(study.switches("J"),composition=1)}),
                               dict(calls=dict(p["calls"],schedule={})),dict(observations=points[:-1]),
                               dict(stops=[30,20]),dict(budget=0.0),dict(orderPerArm=["held"])):
                    with self.assertRaises(ValueError):
                        study.verify_successor(dict(p,**change))

    def test_east_strip_uses_distinct_world_pixels_and_matches_both_views(self):
        zones=deepcopy(self.zones)
        zones["footprints"]["013"]=[286,147,19,14]
        frame=self.frame(0)
        def check(**changes):
            return study.neighbor_drift(dict(frame,**changes),zones,True)
        moved=frame["native_moveEast"].copy()
        moved[0,87:101,102:116]=.015
        result=check(native_moveEast=moved)
        self.assertEqual(result["failures"],[dict(name="moveEast",key="013",scale=1,
                         count=196,drift=float(np.float32(.015))/3)])
        with self.assertRaisesRegex(ValueError,"013"):
            study.require_safe(result,"J zero")
        self.assertFalse(check()["failures"])
        self.assertFalse(study.neighbor_drift(self.frame(0,expanded=False),zones,False)["failures"])
        renumber=frame["ctl_renumber"].copy()
        renumber[:,0,0]=[.0001,.003,.00866470579]
        strict,=check(ctl_renumber=renumber)["failures"]
        self.assertLess(strict["peak"],1/255)
        self.assertGreaterEqual(strict["fp32Peak"],1/255)
        for key in ("native_originEast","native_moveEast","ground_originEast","ground_moveEast"):
            missing=frame.copy()
            del missing[key]
            with self.assertRaises(ValueError):
                study.neighbor_drift(missing,zones,True)
            shifted=frame[key].copy()
            shifted[0,0,87]=.1
            with self.assertRaisesRegex(ValueError,"overlap"):
                check(**{key:shifted})
            shifted[0,0,87]=1e-5
            with self.assertRaisesRegex(ValueError,"overlap"):
                check(**{key:shifted})
            shifted[0,0,87]=9.99e-6
            self.assertFalse(check(**{key:shifted})["failures"])
            shifted[0,0,127]=np.nan
            with self.assertRaises(ValueError):
                check(**{key:shifted})
            with self.assertRaises(ValueError):
                check(**{key:frame["fit"]})
        for left,right in (("terrain002","ground_originEast"),("ground_move002","ground_moveEast")):
            a,b=frame[left].copy(),frame[right].copy()
            a[2,-1,40],a[2,-1,127]=.125,.25
            b[2,-1,0],b[2,-1,87],b[2,-1,88]=.125,.25,.5
            self.assertEqual(check(**{left:a,right:b}),check())
            a[2,-1,127]=0
            with self.assertRaisesRegex(ValueError,"overlap"):
                check(**{left:a,right:b})
            for key in (left,right):
                missing=frame.copy()
                del missing[key]
                with self.assertRaises(ValueError):
                    study.neighbor_drift(missing,zones,True)
                with self.assertRaises(ValueError):
                    check(**{key:frame[key].astype(np.float64)})
        zones["footprints"]["013"]=[258,147,5,1]
        west,east=(frame[k].copy() for k in ("native_move002","native_moveEast"))
        west[0,87,114:119]=.03
        east[0,87,74:79]=.03
        failures=check(native_move002=west,native_moveEast=east)["failures"]
        self.assertEqual([(r["name"],r["key"],r["count"]) for r in failures],
                         [("move002","013",2),("moveEast","013",3)])
        zones["windows"]["002"]=[860,60]
        with self.assertRaises(ValueError):
            check()

    def test_neighbor_limits_masks_input_errors_and_early_stop(self):
        threshold=1/255
        for value,normal,strict in ((np.nextafter(threshold,0),False,False),(threshold,False,True),
                                    (np.nextafter(threshold,1),True,True)):
            self.assertEqual(study.drift_violation(value),normal)
            self.assertEqual(study.drift_violation(value,renumber=True),strict)
        frame=self.frame(0,failed=True)
        result=study.neighbor_drift(frame,self.zones,True)
        self.assertEqual(len(result["failures"]),1)
        self.assertEqual(result["worst"]["count"],231)
        with self.assertRaisesRegex(ValueError,"012"):
            study.require_safe(result,"J zero")
        self.assertFalse(study.neighbor_drift(self.frame(0),self.zones,True)["failures"])
        renumber=self.frame(0)
        renumber["ctl_renumber"]=renumber["fit"].copy()
        renumber["ctl_renumber"][0,0,0]=.1
        self.assertEqual(study.neighbor_drift(renumber,self.zones,True)["failures"][0]["key"],"all")
        for box in ([],[0,0,0,1],[1023,767,2,1],[164,141,11.,21]):
            z=deepcopy(self.zones)
            z["footprints"]["012"]=box
            with self.assertRaises(ValueError):
                study.neighbor_drift(frame,z,True)
        del frame["native_move002"]
        with self.assertRaisesRegex(ValueError,"missing or invalid control"):
            study.neighbor_drift(frame,self.zones,True)
        for invalid in (np.full((3,128,128),np.nan,dtype=np.float32),np.zeros((3,128,127),dtype=np.float32)):
            with self.assertRaises(ValueError):
                study.neighbor_drift(dict(frame,native_move002=invalid),self.zones,True)

    def trial(self,arm,step,policy):
        trial=TestFullSpatialStudy.make(arm,step)
        trial.lineage.update(runId=study.w.ID_CONTINUE,research=study.w.ID_CONTINUE,
                             treatment=study.CONTINUE_ARMS[arm],mode=policy["mode"],
                             switches=study.switches(arm),endpoints=policy["stops"])
        trial.accelerator=lambda:dict(rng=torch.zeros(1))
        for name in ("g","d"):
            model=torch.nn.Identity()
            model.params=getattr(trial,name)
            setattr(trial,name,model)
        trial.expected_modes=study.st.modes((trial.g,trial.d))
        study.select_transform(trial,arm,step==10)
        return trial

    def test_checkpoint_restore_requires_all_switches_and_rejects_unregistered_steps(self):
        p=self.policy("paired",[2,5])
        for arm in p["arms"]:
            parent=TestFullSpatialStudy.snapshot(self.trial(arm,10,p))
            for step in (12,17):
                old=self.trial(arm,step,p)
                new=self.trial(arm,0,p)
                raw=study.pack(old,arm,parent)
                data=study.unpack(raw,arm,new,parent)
                study.install(new,data,step,arm)
                study.check_transform(new,arm)
                self.assertEqual(study.signatures(new),study.signatures(old))
                self.assertFalse(data["detail"])
                self.assertFalse(new.g._natural_r1_detail or new.g._natural_intrinsic)
                self.assertTrue(new.g._natural_composition)
                self.assertEqual(new.g._natural_readout,arm=="J")
                for name in study.SWITCHES:
                    wrong=dict(data["switches"],**{name:not data["switches"][name]})
                    with self.assertRaises(ValueError):
                        study.full_layout(dict(data,switches=wrong),arm,new)
                with self.assertRaises(ValueError):
                    study.full_layout(dict(data,detail=True),arm,new)
                new.g._natural_readout=arm=="F"
                with self.assertRaises(ValueError):
                    study.pack(new,arm,parent)
            with self.assertRaisesRegex(ValueError,"cursor"):
                study.pack(self.trial(arm,20,p),arm,parent)

    def bind_common_fixture(self,policy,blob):
        sources={key:self.put(self.root/("prior-"+key)/"frame-10.bin",blob) for key in ("cpu","gpu")}
        self.enterContext(patch.object(study,"COMMON_SOURCES",sources))
        policy["commonEncoding"]=study.COMMON_ENCODING
        policy["inputs"].update(commonCpuFrame=deepcopy(sources["cpu"]),commonGpuFrame=deepcopy(sources["gpu"]))
        study.verify_successor(policy)

    def test_exact_common_binding_rejects_wrong_device_source_and_noncanonical_storage(self):
        legacy=self.policy("observe",[0])
        policy=deepcopy(legacy)
        source=study.encode(self.frame(0))
        self.bind_common_fixture(policy,source)
        def store(data):
            return study.common_payload(policy,"cpu",data,restore=False)
        def load(data,p=policy,device="cpu"):
            return study.common_payload(p,device,data,restore=True)
        marker=store(source)
        self.assertLess(len(marker),len(source))
        self.assertEqual(load(marker),source)
        self.assertEqual(load(source,legacy),source)
        changed=source[:-1]+bytes([source[-1]^1])
        self.assertEqual(store(changed),changed)
        self.assertEqual(load(changed),changed)
        different=study.encode(self.frame(.5))
        self.assertEqual(load(store(different)),different)
        for check in (lambda:load(marker,legacy),lambda:load(marker,device="gpu"),
                      lambda:load(marker+b"x"),lambda:load(marker[:-1]),lambda:store(marker),
                      lambda:load(source),lambda:study.decode(marker)):
            with self.assertRaises(ValueError):
                check()
        for bad in (dict(policy,commonEncoding=None),dict(policy,commonEncoding=study.ZERO_ENCODING),
                    dict(legacy,inputs=policy["inputs"]),dict(policy,inputs=legacy["inputs"]),
                    dict(policy,inputs=dict(policy["inputs"],commonCpuFrame=policy["inputs"]["commonGpuFrame"]))):
            with self.assertRaisesRegex(ValueError,"common"):
                study.verify_successor(bad)
        path=study.checked(policy["inputs"]["commonCpuFrame"])
        path.write_bytes(changed)
        for check in (lambda:load(marker),lambda:store(source),lambda:load(different)):
            with self.assertRaises(ValueError):
                check()

    def test_common_reference_reloads_with_frozen_checkpoint_and_effective_frame(self):
        row=self.launch("observe",[0],encoding=study.FROZEN_ENCODING,
                        zero_encoding=study.ZERO_ENCODING,common=True)["J"]
        self.assertEqual(row["parent"],row["endStates"])
        self.assertEqual(row["zero"],row["endpoint"])
        self.assertEqual(row["calls"],dict(G=0,D=0,native=0))
        self.assertFalse(list(self.root.rglob("*-intent.json")))
        for device,folder in (("cpu","cpu"),("gpu","first/J")):
            raw=(self.root/folder/"frame-10.bin").read_bytes()
            ref=study.COMMON_SOURCES[device]
            self.assertEqual(raw,f'{study.COMMON_ENCODING}\n{device}\n{ref["bytes"]}\n{ref["sha256"]}\n'.encode())
        for item in (self.root/"reload/frame-J-zero.bin",self.root/"first/J/frame-zero.bin"):
            self.assertFalse(item.read_bytes().startswith(study.COMMON_ENCODING.encode()))

    def test_common_reference_keeps_both_trained_endpoints_decodable(self):
        row=self.launch("single",[1,1],common=True)["J"]
        self.assertEqual(row["end"],12)
        for stage,step in (("first",11),("last",12)):
            name=self.root/stage/"J"/f"frame-{step}.bin"
            values=study.decode(name.read_bytes(),self.frame(0))
            record=study.c.read(name.with_name(f"obs-{step}.json"))
            self.assertEqual(record["hashes"],study.hashes(values))

    def launch(self,mode,segments,*,fail=None,encoding=None,zero_encoding=None,common=False):
        """Real execute/entry/record/intervention and optimizer hooks, with identity forwards."""
        w=study.w
        policy=self.policy(mode,segments)
        if encoding is not None:
            policy["checkpointEncoding"]=encoding
        if zero_encoding is not None:
            policy["zeroEncoding"]=zero_encoding
        targets=("002","036","038")
        entry=self.root/"first"
        cpu=self.root/"cpu"
        cpu.mkdir()
        base=self.frame(0)
        np.savez(cpu/"masks.npz",core=np.ones(1))
        np.savez_compressed(cpu/"parent.npz",**base)
        with np.load(cpu/"parent.npz",allow_pickle=False) as saved:
            self.assertEqual(set(saved.files),set(base))
            for name,array in base.items():
                copy=saved[name]
                self.assertEqual((copy.dtype,copy.shape),(array.dtype,array.shape))
                self.assertEqual(copy.tobytes(),array.tobytes())
        policy["inputs"].update(parentFrame=study.c.binding(cpu/"parent.npz"),
                                parentResult=self.put(cpu/"source.json",dict(inputs={})))
        self.put(cpu/"result.json",dict(masks=study.c.binding(cpu/"masks.npz")))
        blob=study.encode(base)
        if common:
            self.bind_common_fixture(policy,blob)
        prior=dict(readoutTerrain=dict(fit=sorted(study.TERRAIN),native=sorted(study.TERRAIN)),
                   common=self.put(cpu/"frame-10.bin",study.common_payload(policy,"cpu",blob,restore=False)),
                   neighbors=study.assess(policy,base),arrays=study.hashes(base))
        def collect(r,t,s,v,i,u,check,expanded,calls,*,traces=None,rocks=None):
            self.assertIsNone(rocks)
            for _ in range(13 if expanded else 8):
                t.g(torch.ones(1))
            calls["native"]+=17 if expanded else 10
            self.assertFalse(t.g._natural_r1_detail or t.g._natural_intrinsic)
            level=.125 if t.g._natural_readout else .0625 if t.g._natural_composition else 0
            counter=t.counts["generator"]
            if t.g._natural_readout:
                kind="cpu" if traces is not None else "reload" if "reload" in w.call_scopes["J"] else "gpu"
            else:
                kind="base"
            arrays=self.frame(level,failed=fail==(kind,counter),expanded=expanded)
            return arrays,{},dict(core=np.ones(1))
        def make_guard(ticket,monitor,start,**kwargs):
            return SimpleNamespace(check=lambda *_:None,peaks={},latest={"card":{}},last_heartbeat=0,
                completed=dict(D=start,G=start),ticket=dict(startPair=start,endPair=study.stage_bounds(policy,ticket["phase"])[1]))
        def restore(base,policy,arm,dev):
            t=self.trial(arm,10,policy)
            if "checkpointEncoding" in policy:
                t.lineage["checkpointEncoding"]=policy["checkpointEncoding"]
            return t,TestFullSpatialStudy.snapshot(t),study.c.state_digests(t)
        def child(base,lineage,parent,cp,step,dev,source_policy=None):
            if source_policy is not None:
                self.assertEqual(source_policy,policy)
            self.assertEqual(lineage.get("checkpointEncoding"),encoding)
            arm=lineage["arm"]
            t=self.trial(arm,0,policy)
            t.lineage=lineage
            state=study.unpack(study.checked(cp).read_bytes(),arm,t,parent)
            study.install(t,state,step,arm)
            return t,None
        def probe(g,d,*args,event,**kwargs):
            z=g(torch.ones(1))
            for _ in range(3):
                d(z)
            for _ in range(5):
                event("complete","generator",[z])
            return dict(passed=True,optimizerUpdates=0,optimizerCreated=False)
        def joint(g,*args,native_calls):
            native_calls["native"]+=3
            inputs=study.hashes(self.frame(.125 if g._natural_readout else .0625))
            return SimpleNamespace(meta=dict(prediction={k:inputs[k] for k in targets}),extra=None,
                                   expected=w.summary(np.ones(218,dtype=np.float32)))
        def pair(t,sample,extra,*,joint,object_only):
            self.assertFalse(object_only)
            for key,net,opt in (("D",t.d,t.do),("G",t.g,t.go)):
                for p in net.parameters():
                    p.grad=torch.ones_like(p)
                for _ in range(3 if key=="D" else 2):
                    net(torch.ones(1))
                hooks=w.measure_update({},net.parameters(),opt,key)
                opt.step()
                for h in hooks:
                    h.remove()
            t.counts=dict(generator=w.step,discriminator=w.step)
            t.history_hash=w.history(w.step)
            groups={k:list(v) for k,v in study.GROUPS.items()}
            roles={k:{name:dict(norm=1.) for name in ("raw","projected","actual")} for k in groups}
            return dict(step=w.step,groups=groups,roles=roles,loss=1.)
        self.enterContext(patch.multiple(w,put=self.put,fit_step=pair,install_guard=make_guard,
                                         host=lambda _: {},sampler=lambda _:nullcontext(),research_room=lambda **_:0))
        self.enterContext(patch.multiple(study,collect=collect,trace_report=lambda *a,**kw:{},
                                        verify_policy=study.verify_successor,restore_parent=restore,child=child))
        self.enterContext(patch.object(study.sj,"candidate",lambda *_:nullcontext()))
        self.enterContext(patch.multiple(torch.cuda,set_rng_state=lambda *_:None,empty_cache=lambda:None))
        runner=SimpleNamespace(hd=SimpleNamespace(FIT=targets),png=lambda _:b"test",
            driver=SimpleNamespace(device_install=lambda:"fixture",stage0_objective=lambda *_:nullcontext(),
                training_precision=lambda *_:nullcontext(),precision_receipt=lambda _:{}),
            jp=SimpleNamespace(COMPONENTS_IN_ORDER=range(5)),profile=SimpleNamespace(zero_update_probe=probe),Joint=joint)
        w.folder=self.root/"reload"
        calls=w.call_scopes["J"]={"preparation":dict(G=15,D=0,native=19)}
        trial=self.trial("J",10,policy)
        sha=study.hashes(self.frame(.125))
        with study.count_networks(trial,calls["preparation"]):
            prior["effective"]=study.cpu_candidates(runner,policy,trial,None,None,None,None,lambda:None,
                calls["preparation"],base,dict(core=np.ones(1)),dict(fit=sha["fit"],native=sha["002"]))
        study.preparation_receipt(calls["preparation"],len(policy["arms"]))
        previous=self.put(w.folder/"sealed.json",dict(result=self.put(w.folder/"result.json",prior)))
        ticket=dict(phase="first",runId=w.ID,previous=previous,policy=dict(sha256="1"*64))
        w.folder=entry
        entry.mkdir()
        w.call_scopes={}
        result=dict(inputs={})
        study.execute(runner,policy,None,{w.TARGET:None},None,dict(B=range(7)),None,ticket,None,result)
        if len(segments)==2:
            previous=self.put(entry/"sealed.json",dict(result=self.put(entry/"result.json",result)))
            continuation=self.put(self.root/"continuation.json",continuation_fixture(previous,policy["arms"]))
            ticket.update(phase="last",previous=previous,continuation=continuation)
            w.folder=self.root/"last"
            w.folder.mkdir()
            w.call_scopes={}
            study.execute(runner,policy,None,{w.TARGET:None},None,dict(B=range(7)),None,ticket,None,result)
        return result["arms"]

    def test_artifact_probe_preserves_primary_and_independent_metadata(self):
        model=self.trial("J",10,self.policy("single",[1]))
        study.select_transform(model,"J")
        def inject(*args,event,failure_evidence,**kwargs):
            event("complete","generator",[torch.zeros(1)])
            failure_evidence["signal"]="probe declined"
            raise RuntimeError("nonfinite gradient for synthetic probe")
        driver=SimpleNamespace(stage0_objective=lambda *_:nullcontext(),training_precision=lambda *_:nullcontext())
        runner=SimpleNamespace(jp=SimpleNamespace(COMPONENTS_IN_ORDER=["actualTotal"]),
            driver=driver,profile=SimpleNamespace(zero_update_probe=inject))
        study.w.calls=dict(G=0,D=0)
        with patch.object(study.sj,"candidate",lambda *_:nullcontext()), \
             patch.object(study.w,"store_failure",side_effect=OSError("private text")) as save:
            try:
                study.probe(runner,model,{},SimpleNamespace(check=lambda:None))
            except RuntimeError as error:
                record=worker.failure_record(self.root/"first","review-first",True,error)
            else:
                self.fail("probe returned")
        save.assert_called_once()
        self.assertEqual(record["message"],"nonfinite gradient for synthetic probe")
        self.assertEqual(record["evidenceWriteErrors"],[dict(artifact="gradient-failure.pt",kind="OSError")])
        self.assertNotIn("private text",str(record))
        self.assertEqual(study.c.read(self.root/"first/probe-failure.json"),dict(signal="probe declined"))
        self.assertFalse(list(self.root.rglob("*-intent.json")))

    def test_artifact_pair_revokes_update_before_gradient_save(self):
        w=study.w
        model=self.trial("J",10,self.policy("single",[1]))
        study.select_transform(model,"J")
        class Protocol:
            def observe_generator_gradients(self,hook):
                self.hook=hook
                return nullcontext()
            def perform_pair(self,*args,**kwargs):
                self.hook("complete","actualTotal",[torch.ones(1)])
                raise RuntimeError("nonfinite gradient in pair")
        w.step=11
        w.guard=SimpleNamespace(check=lambda:None,authorized_step=11,peaks={},completed=dict(D=10,G=10))
        driver=SimpleNamespace(training_precision=lambda *_:nullcontext(),stage0_objective=lambda *_:nullcontext())
        model.reader_check=lambda:None
        seen=[]
        def save(raw):
            seen.append((w.guard.authorized_step,list(raw)))
            raise OSError("write failure")
        with patch.multiple(w,create=True,driver=driver,profile=Protocol(),measure_update=lambda *_:[],store_failure=save):
            with self.assertRaisesRegex(RuntimeError,"nonfinite gradient in pair") as caught:
                w.fit_step(model,{"sampleId":w.TARGET,"split":"train"},None,joint=SimpleNamespace(failure=lambda x:x))
        self.assertEqual(seen,[(None,["actualTotal"])])
        self.assertEqual(w.guard.completed,dict(D=10,G=10))
        self.assertEqual(caught.exception.__notes__,["Evidence unavailable: gradient-failure.pt (OSError)"])
        self.assertFalse(list(self.root.rglob("*-intent.json")))

    def test_artifact_missing_g_receipt_stays_unknown_after_optimizer_write_error(self):
        original=self.put
        hits=[]
        def fail(path,*args,**kwargs):
            if path.name=="11-G-confirmed.json":
                hits.append(path.name)
                raise RuntimeError("lost G confirmation")
            if path.name=="failed-optimizers.pt.z":
                hits.append(path.name)
                raise OSError("private text")
            return original(path,*args,**kwargs)
        pin=self.root/"fixture-policy.json"
        original(pin,self.policy("single",[1]))
        with patch.object(self,"put",fail),patch.object(study,"put",fail),patch.object(worker,"POLICY",pin):
            try:
                self.launch("single",[1])
            except RuntimeError as error:
                record=worker.failure_record(self.root/"first","first",True,error)
            else:
                self.fail("lost receipt accepted")
        self.assertEqual(hits,["11-G-confirmed.json","failed-optimizers.pt.z"])
        self.assertEqual(record["message"],"lost G confirmation")
        self.assertNotIn("private text",str(record))
        self.assertEqual(record["evidenceWriteErrors"],[dict(artifact=hits[1],kind="OSError")])
        self.assertIsNone(study.w.guard.authorized_step)
        self.assertEqual(record["completedInMemory"],dict(D=11,G=11))
        self.assertEqual(record["updates"]["J"],dict(startDepth=10,intents=dict(D=1,G=1),
            confirmed=dict(D=1,G=0),depth=dict(D=11,G=None),unknown=[dict(key="G",step=11)]))
        self.assertEqual(record["counts"],dict(D=11,G=None))
        self.assertFalse(list(self.root.rglob("research.pt.z")))

    def test_artifact_final_record_error_notes_interrupts_and_legacy_behavior(self):
        w=study.w
        primary=RuntimeError("primary stop")
        def fail():
            raise OSError("private text")
        with self.assertRaises(RuntimeError) as caught:
            try:
                raise primary
            except RuntimeError as error:
                for name in ("probe-failure.json","failure.json"):
                    w.capture_failure(error,name,fail)
                raise
        self.assertIs(caught.exception,primary)
        self.assertEqual(primary.__notes__,["Evidence unavailable: probe-failure.json (OSError)",
                                           "Evidence unavailable: failure.json (OSError)"])
        for stop in (KeyboardInterrupt,SystemExit):
            with self.assertRaises(stop):
                w.capture_failure(primary,"failure.json",lambda:(_ for _ in ()).throw(stop()))
        with patch.object(w,"ID","independence-164-v5"),self.assertRaises(OSError):
            w.capture_failure(primary,"failure.json",fail)
        self.assertEqual(len(primary.__notes__),2)

    def test_cpu_failure_keeps_original_and_no_gpu_or_intent(self):
        with self.assertRaisesRegex(ValueError,"CPU effective J.*012"):
            self.launch("single",[2],fail=("cpu",10))
        self.assertFalse((self.root/"first").exists())
        self.assertEqual(study.c.read(self.root/"reload/obs-J-zero.json")["neighbors"]["worst"]["key"],"012")
        self.assertFalse(list(self.root.rglob("*-intent.json")))

    def test_last_arm_zero_failure_stops_every_arm_before_any_intent(self):
        with self.assertRaisesRegex(ValueError,"J/zero.*012"):
            self.launch("paired",[2],fail=("gpu",10))
        for arm in ("F","J"):
            row=study.c.read(self.root/"first"/arm/"obs-zero.json")
            self.assertEqual(row["switches"],study.switches(arm))
            self.assertIs(row["detail"],False)
            self.assertEqual(bool(row["neighbors"]["failures"]),arm=="J")
        self.assertFalse(list(self.root.rglob("*-intent.json")))

    def test_failed_observation_refuses_next_pair_and_keeps_exact_commits(self):
        with self.assertRaisesRegex(ValueError,"J/11.*012"):
            self.launch("single",[2],fail=("gpu",11))
        folder=self.root/"first/J"
        self.assertEqual(worker.failed_updates(folder,10,2)["confirmed"],dict(D=1,G=1))
        self.assertEqual(study.c.read(folder/"obs-11.json")["neighbors"]["worst"]["key"],"012")
        self.assertFalse((folder/"12-D-intent.json").exists())

    def test_observation_rejects_unchanged_clocks_with_changed_state(self):
        p=self.policy("observe",[0])
        trial=self.trial("J",10,p)
        parent=study.c.state_digests(trial)
        original=study.signatures(trial)
        ref={"path":"obs-zero.json"}
        row=dict(arm="J",start=10,end=10,counts=trial.counts,initial=parent,parent=parent,
                 endStates=parent,before=original,after=original,zero=ref,endpoint=ref,
                 calls=dict(G=0,D=0,native=0),observed=[])
        study.verify_frozen_state(row,parent)
        for part in parent:
            wrong=dict(parent,**{part:"0"*64})
            for field in ("initial","parent","endStates"):
                with self.assertRaisesRegex(ValueError,"frozen state"):
                    study.verify_frozen_state(dict(row,**{field:wrong}),parent)
        for key in ("G","D"):
            altered=deepcopy(original)
            altered[key][0]["moments"]="0"*64
            with self.assertRaisesRegex(ValueError,"frozen state"):
                study.verify_frozen_state(dict(row,after=altered),parent)
        with self.assertRaisesRegex(ValueError,"frozen state"):
            study.verify_frozen_state(dict(row,endpoint={"path":"obs-10.json"}),parent)

    def test_frozen_checkpoint_encoding_is_opt_in_exact_and_observation_only(self):
        p=self.policy("observe",[0])
        order=dict(p,checkpointEncoding=study.FROZEN_ENCODING)
        study.verify_successor(order)
        for bad in (dict(p,checkpointEncoding=None),dict(p,checkpointEncoding="B10-bits-full-v3"),
                    dict(self.policy("single",[1]),checkpointEncoding=study.FROZEN_ENCODING)):
            with self.assertRaisesRegex(ValueError,"frozen encoding"):
                study.verify_successor(bad)
        old=self.trial("J",10,p)
        study.select_transform(old,"J")
        parent=TestFullSpatialStudy.snapshot(old)
        with patch.object(study,"_frozen_wire",side_effect=AssertionError("unbound encoding")):
            plain=study.pack(old,"J",parent)
        trial=self.trial("J",10,order)
        trial.lineage["checkpointEncoding"]=study.FROZEN_ENCODING
        study.select_transform(trial,"J")
        with patch.object(study,"_frozen_wire",wraps=study._frozen_wire) as bound:
            raw=study.pack(trial,"J",parent)
        bound.assert_called_once()
        self.assertEqual(raw,bound.call_args.args[1])
        fresh=self.trial("J",0,order)
        fresh.lineage=deepcopy(trial.lineage)
        state=study.unpack(raw,"J",fresh,parent)
        study.install(fresh,state,10,"J")
        self.assertEqual(study.signatures(fresh),study.signatures(trial))
        self.assertEqual(study.c.state_digests(fresh),study.c.state_digests(trial))
        with self.assertRaises(ValueError):
            study.unpack(plain,"J",fresh,parent)
        with self.assertRaises(ValueError):
            study.unpack(raw,"J",old,parent)
        for i in (0,1):
            for name in ("exp_avg","exp_avg_sq"):
                bad=deepcopy(parent)
                bad["optimizers"][i]["state"][0][name][0]+=1.
                with self.assertRaisesRegex(ValueError,"frozen tensor"):
                    study.pack(trial,"J",bad)
        for key in ("g","d"):
            changed=next(getattr(trial,key).parameters())
            with torch.no_grad():
                changed[1]=0.
            with self.assertRaisesRegex(ValueError,"frozen tensor"):
                study.pack(trial,"J",parent)
            with torch.no_grad():
                changed[1]=-0.
        for delta,base in ((torch.tensor([1],dtype=torch.int32),torch.zeros(1)),
                           (torch.zeros(1,dtype=torch.int32),torch.tensor([float("inf")]))):
            with self.assertRaisesRegex(ValueError,"frozen tensor"):
                study.delta_tensor(delta,base,inverse=True,unchanged=True)

    def test_observe_never_writes_intents_and_roundtrips_without_training(self):
        self.check_observation_roundtrip(None)

    def test_frozen_run_choice_preserves_a_better_primary_and_reopens_both(self):
        for data,shorter in ((bytes(1048576),True),(bytes(range(256))*4096,False)):
            wire=bytes([len(data)%4])+zlib.compress(data,3)
            result=study._frozen_candidates(data,wire)
            self.assertEqual(len(result)<len(wire),shorter)
            if not shorter:
                self.assertIs(result,wire)
            else:
                self.assertIs(study._frozen_candidates(data,result),result)
            self.assertEqual(zlib.decompress(result[1:]),data)

    def test_frozen_run_bound_uses_longest_disjoint_spans_and_literal_tails(self):
        minimum=29936544-369*4*63
        self.assertEqual(study._FROZEN_RUN_MIN,minimum)
        self.assertEqual(study._FROZEN_RUN_WIRE,3813609)
        per,remainder=divmod(minimum,1476)
        # Short decoys before the large runs must not displace any required span.
        payload=bytearray((b"x"+bytes(64))*20)
        for j in range(1476):
            payload.extend(b"ab")
            payload.extend(bytes(per+(j<remainder)))
        payload.extend(b"x"*(32*1024**2-len(payload)))
        fallback=bytes(study._FROZEN_RUN_WIRE+1)
        for residue in range(4):
            value=study._frozen_runs(payload,fallback)
            self.assertIsNot(value,fallback)
            self.assertLessEqual(len(value),study._FROZEN_RUN_WIRE)
            self.assertEqual(value[0],len(payload)%4)
            stream=zlib.decompressobj()
            self.assertEqual(stream.decompress(value[1:],len(payload)+1),payload)
            self.assertTrue(stream.eof)
            self.assertFalse(stream.unused_data or stream.unconsumed_tail)
            payload.pop()
        with patch.object(study.zlib,"compressobj") as codec:
            codec.return_value.compress.return_value=b"x"*80
            codec.return_value.flush.return_value=b""
            self.assertIs(study._frozen_runs(payload,fallback),fallback)
            codec.assert_called_once()
        # One fewer qualifying zero must retain the ordinary fallback.
        payload[20*65+2]=1
        self.assertIs(study._frozen_runs(payload,fallback),fallback)
        self.assertIs(study._frozen_candidates(bytes(32*1024**2+1),fallback),fallback)

    def test_frozen_wire_bound_preserves_literal_blocks_and_all_length_residues(self):
        # Each aligned zero span loses at most two partial chunks per byte plane.
        lost = 369*4*2*1023
        self.assertEqual(study._FROZEN_BLANKS,(29936544-lost+1023)//1024)
        self.assertEqual(study._FROZEN_WIRE,7195710)
        limit=study._FROZEN_WIRE
        # Simulate a primary stream above the threshold. Exercise fragmented
        # zero runs and all four residues without creating files or checkpoints.
        oversized=bytes(limit+1)
        for tail in range(4):
            with self.subTest(tail=tail):
                data=bytearray(32*1024**2-tail)
                for j in range(32768-study._FROZEN_BLANKS):
                    data[5*j*1024]=1+j%255
                if tail:
                    data[0]=0
                    data[-1]=255
                wire=study._frozen_wire(data,oversized)
                self.assertLessEqual(len(wire),limit)
                self.assertEqual(wire[0],len(data)%4)
                decoder=zlib.decompressobj()
                self.assertEqual(decoder.decompress(wire[1:],len(data)+1),data)
                self.assertTrue(decoder.eof)
                self.assertFalse(decoder.unused_data or decoder.unconsumed_tail)
                # One fewer blank chunk is outside the proved domain.
                data[1024]=1
                self.assertIs(study._frozen_wire(data,oversized),oversized)
                del data,wire
        boundary=bytes(limit)
        self.assertIs(study._frozen_wire(bytes(32*1024**2),boundary),boundary)
        self.assertIs(study._frozen_wire(bytes(32*1024**2+1),oversized),oversized)

    def test_frozen_encoding_roundtrips_through_observation_and_reload(self):
        self.check_observation_roundtrip(study.FROZEN_ENCODING)

    def test_compact_zero_uses_device_local_parent_and_checks_the_encoding(self):
        self.check_observation_roundtrip(None,"B10-zero-shorter-v1")

    def test_compact_zero_rejects_unbound_or_decodable_noncanonical_frames(self):
        p=self.policy("observe",[0])
        bound=dict(p,zeroEncoding="B10-zero-shorter-v1")
        study.verify_successor(bound)
        for bad in (None,False,1,"B10-bits-frozen-v1",""):
            with self.assertRaisesRegex(ValueError,"zero encoding"):
                study.verify_successor(dict(p,zeroEncoding=bad))
        with self.assertRaisesRegex(ValueError,"zero encoding"):
            study.compact_zero_enabled(dict(bound,runId=study.ID))
        flat=np.zeros((3,128,128),np.float32)
        noise=np.random.default_rng(30).random(flat.shape,dtype=np.float32)
        anchor={"terrain002":flat,"002":noise}
        legacy=study.encode(anchor,anchor)
        compact=study.encode(anchor,anchor,compact_zero=True)
        self.assertLess(len(compact),len(legacy))
        with self.assertRaisesRegex(ValueError,"reordered zero baseline"):
            study.encode(anchor,dict(reversed(anchor.items())),compact_zero=True)
        row=dict(step=10,baseline="effective",zeroEncoding=bound["zeroEncoding"],
                 arrays=self.put(self.root/"compact.bin",compact))
        self.assertEqual(study.hashes(study.read_effective_zero(bound,row,anchor)),study.hashes(anchor))
        longer=self.put(self.root/"long.bin",legacy)
        self.assertEqual(study.hashes(study.decode(legacy,anchor)),study.hashes(anchor))
        for bad,record in ((p,row),(bound,dict(row,arrays=longer)),(bound,dict(row,step=11)),
                           (bound,dict(row,baseline="common")),(bound,dict(row,zeroEncoding=None)),
                           (bound,{k:v for k,v in row.items() if k!="zeroEncoding"})):
            with self.assertRaisesRegex(ValueError,"zero encoding"):
                study.read_effective_zero(bad,record,anchor)

    def check_observation_roundtrip(self,encoding,zero_encoding=None):
        row=self.launch("observe",[0],encoding=encoding,zero_encoding=zero_encoding)["J"]
        for folder,name,parent in (("reload","J-zero","cpu"),("first/J","zero","first/J")):
            obs=json.loads((self.root/folder/("obs-"+name+".json")).read_bytes())
            self.assertEqual("zeroEncoding" in obs,zero_encoding is not None)
            self.assertEqual(obs.get("zeroEncoding"),zero_encoding)
            anchor=study.decode((self.root/parent/"frame-10.bin").read_bytes())
            raw=study.checked(obs["arrays"]).read_bytes()
            values=study.decode(raw,anchor)
            self.assertEqual(raw,study.encode(values,anchor,compact_zero=zero_encoding is not None))
        self.assertNotIn("zeroEncoding",json.loads((self.root/"first/J/obs-10.json").read_bytes()))
        self.assertEqual(row["before"],row["after"])
        self.assertEqual(row["parent"],row["endStates"])
        self.assertEqual(row["zero"],row["endpoint"])
        self.assertEqual(row["calls"],dict(G=0,D=0,native=0))
        self.assertEqual(row["reloadCalls"],dict(G=13,D=0,native=17))
        self.assertFalse(list(self.root.rglob("*-intent.json")))

    def test_compact_zero_precedes_paired_learning_without_recoding_trained_frames(self):
        encoding="B10-zero-shorter-v1"
        result=self.launch("paired",[1],zero_encoding=encoding)
        for arm,row in result.items():
            for tag in ("baseline","zero","endpoint"):
                obs=study.read(row[tag])
                self.assertEqual("zeroEncoding" in obs,tag=="zero")
                if tag=="zero":
                    self.assertEqual(obs["zeroEncoding"],encoding)
            self.assertEqual(row["end"],11)
            self.assertTrue(row["checkedReload"])
            self.assertEqual(study.read(row["endpoint"])["arm"],arm)

    def test_single_short_stage_reloads_full_effective_endpoint(self):
        row=self.launch("single",[1])["J"]
        self.assertEqual(row["observed"],[11])
        self.assertEqual(row["counts"],dict(generator=11,discriminator=11))
        self.assertEqual(row["reloaded"]["hashes"],study.read(row["endpoint"])["hashes"])
        for ref in (row["baseline"],row["zero"],row["endpoint"]):
            self.assertIs(study.read(ref)["detail"],False)
        self.assertIs(row["probe"]["detail"],False)
        self.assertEqual(row["probe"]["switches"],study.switches("J"))
        step=json.loads(zlib.decompress((self.root/"first/J/step-11.json.z").read_bytes()))
        self.assertIs(step["intervention"]["detail"],False)
        self.assertEqual(step["intervention"]["switches"],study.switches("J"))
        self.assertFalse((self.root/"first/F").exists())
        self.assertFalse((self.root/"last").exists())

    def test_pair_of_different_length_segments_rechecks_every_arm(self):
        result=self.launch("paired",[1,2])
        anchor=study.decode((self.root/"first/F/frame-10.bin").read_bytes())
        for arm,row in result.items():
            self.assertEqual((row["start"],row["end"]),(11,13))
            self.assertEqual(row["observed"],[12,13])
            self.assertEqual(row["entranceCalls"],dict(G=13,D=0,native=17))
            self.assertEqual(row["restored"]["switches"],study.switches(arm))
            policy=self.policy("paired",[1,2])
            self.assertEqual([p["step"] for p in study.review_observations(policy,row,anchor,"last",11,13)],[12,13])

    def test_reload_violation_is_preserved_and_stops_completion(self):
        with self.assertRaisesRegex(ValueError,"J reloaded.*012"):
            self.launch("single",[1],fail=("reload",11))
        self.assertTrue((self.root/"first/J/reloaded.bin").is_file())
        self.assertFalse((self.root/"first/J/arm.json").exists())


class TestSpatialObservationGeometry(unittest.TestCase):
    """Exercise the real CPU window/ownership functions on synthetic condition planes."""

    @classmethod
    def setUpClass(cls):
        previous = torch.get_num_threads()
        if previous > 2:
            torch.set_num_threads(2)
            cls.addClassCleanup(torch.set_num_threads, previous)

    @staticmethod
    def row(key, kind, x, y, width, height):
        return dict(objectId=f"fixture:{key}", value=int(key), kind=kind, blocksMovement=True,
                    footprint=dict(x=x, y=y, width=width, height=height))

    @staticmethod
    def planes(table):
        facts = np.zeros((23, 768, 1024), dtype=np.uint8)
        facts[ORDER.index("terrain_grass")] = 255
        facts[ORDER.index("walkable")] = 255
        for obj in table:
            f = obj["footprint"]
            box = np.s_[f["y"]:f["y"]+f["height"], f["x"]:f["x"]+f["width"]]
            for name in ("collision", "object_footprints", study.sj.ROLE_BY_KIND[obj["kind"]]):
                facts[ORDER.index(name)][box] = 255
            facts[ORDER.index("walkable")][box] = 0
            facts[ORDER.index("object_instance")][box] = obj["value"]
        return facts

    def test_control_bytes_exact_cpu_slices_and_source_immutability(self):
        values = torch.arange(256, dtype=torch.uint8).repeat(23, 768, 4)
        packed = spatial._ObservationFacts(values)
        reference = values[0].float()/255
        self.assertTrue(torch.equal(packed[0], reference))
        for x, y in ((0, 0), (195, 148), (235, 148), (896, 640)):
            crop = packed[None, :, y:y+128, x:x+128]
            self.assertEqual(crop.dtype, torch.float32)
            self.assertEqual(crop.shape, (1, 23, 128, 128))
            self.assertTrue(torch.equal(crop, reference[y:y+128, x:x+128].expand_as(crop)))
            crop.zero_()
            self.assertTrue(torch.equal(packed[22], reference))
        changed = values.clone()
        changed[7, 767, 1023] = 0
        edit = spatial._ObservationFacts(changed, packed)
        for i in range(23):
            self.assertEqual(edit._planes[i] is packed._planes[i], i != 7)
        self.assertEqual(edit._planes[7].untyped_storage().nbytes(), 768*1024)
        changed[7, 767, 1023] = 255
        self.assertEqual(edit[7][-1, -1].item(), 0.)
        self.assertEqual(packed[7][-1, -1].item(), 1.)
        with self.assertRaisesRegex(ValueError, "native control crop"):
            edit[None, :2, :, :]
        for invalid in (values[1:], values[:, 1:], values[:, :, 1:], values.view(torch.int8)):
            with self.assertRaisesRegex(ValueError, "native control bytes"):
                spatial._ObservationFacts(invalid)

    def test_dual_phase_keeps_deletions_and_both_sides_of_move(self):
        tree = self.row("002", "tree", 195, 148, 31, 22)
        rocks = [self.row("036", "rock", 241, 494, 15, 20),
                 self.row("038", "rock", 423, 554, 10, 13)]
        tables = {
            "original": [tree, *rocks],
            "remove002": rocks,
            "move002": [self.row("002", "tree", 235, 148, 31, 22), *rocks],
            "size002": [self.row("002", "tree", 199, 152, 23, 14), *rocks],
            "remove036": [tree, rocks[1]],
            "remove038": [tree, rocks[0]],
            "renumber": [dict(tree, value=17), *rocks],
            "type002": [dict(tree, kind="rock"), *rocks],
        }
        variants = []
        for key, table in tables.items():
            facts = self.planes(table)
            compressed = zlib.compress(facts, 1)
            variants.append(dict(key=key, table=table, digest=study.digest(facts),
                                 file=SimpleNamespace(read_bytes=lambda data=compressed: data)))
        # Only substitute artifact storage. The full dual preparation and window checks run here.
        regimes = (torch.zeros(1), torch.zeros(1))
        policy = {"inputs": {"transfer": "memory"}}
        with patch.object(spatial, "read", return_value={"observations": []}), \
             patch.object(spatial, "checked", side_effect=lambda source: source):
            inputs = spatial.prepare(dict(variants=variants), ORDER, regimes, {}, policy, {}, "dual")
        controls = inputs["controls"]["B"]
        self.assertIsInstance(inputs["B"]["002"]["scene"]["facts"], torch.Tensor)
        for key, control in controls.items():
            packed = control["scene"]["facts"]
            self.assertIsInstance(packed, spatial._ObservationFacts)
            expected = torch.from_numpy(self.planes(tables[key]))
            self.assertEqual(sum(p.numel()*p.element_size() for p in packed._planes), expected.numel())
            for i in range(23):
                self.assertTrue(torch.equal(packed[i], expected[i].float()/255), (key, i))
            x, y, w, h = control["region"]
            for shift in ((0, 40) if key == "move002" else (0,)):
                area = (None, slice(None), slice(y, y+h), slice(x+shift, x+shift+w))
                self.assertTrue(torch.equal(packed[area], expected[area].float()/255), (key, shift))
        self.assertEqual(tuple(controls), study.CONTROLS)
        self.assertFalse(inputs["controls"]["A"])
        parent = SimpleNamespace(validate_sample_ecology=lambda sample: sample)
        runner = SimpleNamespace(profile=SimpleNamespace(parent=parent))
        held = {study.w.HELD: (torch.ones(1), torch.ones(1))}
        windows = study.diagnostic_windows(runner, inputs, held)
        self.assertEqual(tuple(windows), study.CONTROLS + study.EXTRA)
        for key in ("002", "036", "038"):
            base, gone = inputs["B"][key], windows["remove"+key]
            self.assertEqual(gone["region"], base["region"])
            self.assertEqual(gone["kind"], base["kind"])
            self.assertTrue(base["core"].any())
            for field in ("core", "support", "permit", "collision"):
                self.assertFalse(gone[field].any(), (key, field))
        original = inputs["B"]["002"]
        self.assertTrue(torch.equal(original["core"], windows["renumber"]["core"]))
        self.assertEqual(windows["type002"]["kind"], "rock")
        self.assertEqual(int(windows["size002"]["core"].sum()), 23*14)
        self.assertTrue(torch.equal(windows["moveEast"]["core"], original["core"]))
        # All core pixels still fit in the west window. Its east support band is clipped.
        moved = windows["move002"]
        self.assertEqual(int(moved["core"].sum()), 31*22)
        self.assertTrue(torch.equal(moved["core"], torch.roll(original["core"], 40, dims=1)))
        self.assertLess(int(moved["support"].sum()), int(windows["moveEast"]["support"].sum()))
        self.assertEqual(int(windows["moveEast"]["core"].sum()), 31*22)
        for east, west in (("originEast", original), ("moveEast", windows["move002"])):
            for field in ("core", "support", "permit", "collision", "overlap", "neighbor"):
                self.assertTrue(torch.equal(windows[east][field][:, :88], west[field][:, 40:]), field)
        self.assertFalse(torch.equal(windows["environment"]["scene"]["season"], original["scene"]["season"]))
        for label, bad, message in (
            ("reload", {}, "missing native counterfactual"),
            ("stale", dict(controls, remove002=original), "native subject presence"),
            ("crossed", dict(controls, remove036=windows["remove038"]), "window geometry"),
        ):
            with self.subTest(case=label), self.assertRaisesRegex(ValueError, message):
                study.diagnostic_windows(runner, dict(inputs, controls={"B": bad}), held)

    def test_ownership_overlap_far_object_and_bounds(self):
        tree = self.row("002", "tree", 196, 148, 31, 22)
        rock = self.row("036", "rock", 250, 149, 5, 11)
        table = [tree, rock]
        x = torch.from_numpy(self.planes(table)).float()/255
        regimes = (torch.zeros(1), torch.zeros(1))
        region = (144, 60, 128, 128)
        # Compare the accelerated ownership computation to canonical integer support partition.
        slow = study.sj.native_inputs(x, table, ORDER, *regimes,
                                      windows={"002": region[:2], "036": region[:2]})
        baseline = slow["002"]["scene"]

        def scene(rows, facts=x):
            return spatial.observation_scene(facts, rows, ORDER, *regimes, baseline)

        fast = scene(table)
        for key, expected in slow.items():
            actual = study.sj.window_at(fast, key, region)
            for field in ("core", "native", "support", "permit", "collision", "overlap", "neighbor"):
                self.assertTrue(torch.equal(expected[field], actual[field]), (key, field))
        # d_tree / 32 == d_rock / 16 at x=242. Tree wins the tie, rock owns x=243.
        for x_world, owner in ((242, "002"), (243, "036")):
            point = (153-region[1], x_world-region[0])
            self.assertTrue(slow["002"]["overlap"][point])
            self.assertEqual([k for k in slow if slow[k]["native"][point]], [owner])
        far = [*table, self.row("038", "rock", 1014, 755, 10, 13)]
        extended = scene(far, torch.from_numpy(self.planes(far)).float()/255)
        corner = study.sj.window_at(extended, "038", (896, 640, 128, 128))
        self.assertEqual(int(corner["core"].sum()), 130)
        self.assertTrue(corner["core"][-1, -1])
        local = study.sj.window_at(extended, "002", region)
        self.assertTrue(torch.equal(local["permit"], slow["002"]["permit"]))
        empty = study.sj.window_at(extended, "002", (512, 300, 128, 128))
        self.assertFalse(any(empty[key].any() for key in ("core", "permit", "overlap", "neighbor")))
        for left, top in ((-1, 0), (0, -1), (897, 640), (896, 641)):
            with self.assertRaisesRegex(ValueError, "invalid native output"):
                study.sj.window_at(fast, "002", (left, top, 128, 128))
        with self.assertRaisesRegex(ValueError, "insufficient decoder halo"):
            study.sj.window_at(fast, "002", region, halo=3)
        for invalid, error in (([tree, tree], "duplicate instance"),
                               ([tree, self.row("036", "rock", 210, 155, 4, 4)], "overlapping cores"),
                               ([self.row("036", "rock", 1015, 755, 10, 13)], "invalid footprint"),
                               ([self.row("002", "tree", 150, 140, 81, 22)], "support outside patch"),
                               ([tree], "wrong instance plane")):
            with self.subTest(table=invalid), self.assertRaisesRegex(ValueError, error):
                scene(invalid)
        changed = x.clone()
        changed[ORDER.index("terrain_grass"), 0, 0] = 0
        with self.assertRaisesRegex(ValueError, "unrelated input changed"):
            scene(table, changed)
        changed[ORDER.index("terrain_grass"), 0, 0] = 1
        changed[ORDER.index("object_rock"), 150, 250] = 0
        with self.assertRaisesRegex(ValueError, "typed native mask"):
            scene(table, changed)

    def test_detail_statistics_do_not_transmit_a_remote_permission_change(self):
        sj = study.sj
        for step, stage in ((1, 2), (4, 0)):
            for kind in ("shrub", "rock", "tree"):
                with self.subTest(step=step, kind=kind):
                    row = self.row("027", kind, 164, 141, 11, 21)
                    facts = torch.from_numpy(self.planes([row])).float()/255
                    if step == 4:
                        facts = facts[:, 2::4, 2::4]
                    v, = sj.validate_bound_object_views(facts, [row], ORDER,
                                                         geometry=sj.NativeStageGeometry(stage))
                    mask = torch.ones(1, 1, *facts.shape[-2:], dtype=torch.bool)
                    def layout():
                        return sj._layout([v], [row], step, {v.role: mask})[0]
                    normal = layout()
                    mask[..., :155//step] = False
                    cut = layout()
                    region = normal[0]["rect"]
                    n = 128//step
                    code = torch.linspace(-1., 1., n).expand(8, n, n).clone().requires_grad_()
                    def draw(views, fixed, rect=region):
                        return sj._field(views, {v.instance_value: code}, v.role, rect,
                                         code, detail=True, intrinsic_detail=fixed)[0]
                    baseline, changed = draw(normal, False), draw(cut, False)
                    stable, repaired = draw(normal, True), draw(cut, True)
                    core = torch.from_numpy(cut[0]["core"])
                    permit = torch.from_numpy(cut[0]["permit"])
                    self.assertTrue(core.any() and permit[core].all())
                    self.assertGreater((baseline[11:, core]-changed[11:, core]).abs().max().item(), .001)
                    self.assertTrue(torch.equal(stable[11:, core], repaired[11:, core]))
                    self.assertTrue(torch.equal(changed[:11], repaired[:11]))
                    self.assertEqual(torch.count_nonzero(repaired[11:, ~permit]).item(), 0)
                    self.assertGreater(torch.count_nonzero(repaired[11:, core]).item(), 0)
                    x, y, w, h = region
                    self.assertTrue(torch.equal(repaired[:, 2:-3, 1:-4],
                                                draw(cut, True, (x+1, y+2, w-5, h-5))))
                    grad, = torch.autograd.grad(repaired[11:, core].square().sum(), code)
                    self.assertTrue(torch.isfinite(grad).all() and grad.abs().max() > 0)
                    with self.assertRaisesRegex(ValueError, "require the detail"):
                        sj._field([], {}, v.role, region, code, intrinsic_detail=True)

    def test_native_and_map_transport_keep_remote_axes_and_world_units(self):
        row = self.row("002", "tree", 195, 148, 31, 22)
        full = torch.from_numpy(self.planes([row])).float()/255
        for step, stage in ((1, 2), (4, 0)):
            with self.subTest(step=step):
                facts = full if step == 1 else full[:, 2::4, 2::4]
                geometry = study.sj.NativeStageGeometry(stage)
                views = study.sj.validate_bound_object_views(facts, [row], ORDER, geometry=geometry)
                view, = views
                mask = view.subject_mask[0].bool().numpy()
                support = view.support_mask[0].bool().numpy()
                r = study.sj._planes(view, row, step, support, mask, np.zeros(facts.shape[1:], np.int16))
                kernel = tuple(torch.from_numpy(x[None]).float() for x in r["kernel"])
                dim = 128//step
                self.assertEqual(mask.shape, (dim, dim))
                self.assertEqual(int(mask.sum()), int(facts[ORDER.index("object_tree")].sum()))
                distant = torch.from_numpy(r["permit"] & ~r["native"])
                self.assertTrue(distant.any())

                def impulse(y, x):
                    src = torch.zeros(1, 8, dim, dim)
                    src[0, 0, y, x] = 1
                    value = study.sj._transport(src, kernel)[0, 0]
                    yy, xx = torch.where(distant & (value > .01))
                    self.assertGreater(len(yy), 0)
                    return float(yy.float().mean()), float(xx.float().mean())

                a, b = dim//2 - 8//step, dim//2 - 4//step
                y1, x1 = impulse(a, b)
                y2, _ = impulse(b, b)
                _, x2 = impulse(a, dim//2 + 4//step)
                self.assertLess(x1, x2)
                self.assertLess(y1, y2)


class RestrictedOutputTests(unittest.TestCase):
    def test_controller_destinations(self):
        import paired_output_164 as output
        self.assertEqual(output.destination("first","F/entrance/card.csv"),Path("first/F/entrance/card.csv"))
        self.assertEqual(output.destination("last","J/research.pt.z"),Path("last/J/research.pt.z"))
        self.assertEqual(output.destination("cpu","images/ref002.png"),Path("images/ref002.png"))
        self.assertEqual(output.destination("first","images/F-zero-fit.png"),Path("images/F-zero-fit.png"))
        for name in ("../ticket.json","ticket.json","sealed.json","../J/arm.json","F/../../result.json",
                     "images/other.png","F\\research.pt.z","ownership.json","card.csv:data","accepted.json.",
                     "/result.json","F/J/arm.json","controller-started.json","current.json","dispatch-intent.json"):
            with self.subTest(name=name), self.assertRaises(ValueError):
                output.destination("first",name)
        with self.assertRaises(ValueError):
            output.destination("..","F/arm.json")

    def test_incoming_uses_stable_references_and_preserves_previous_stage(self):
        import paired_output_164 as output
        c=worker.c
        with TemporaryDirectory() as tmp, patch.object(c,"ROOT",Path(tmp)):
            job=Path(tmp)/"job"
            area=job/"_incoming-test"/"first"
            area.mkdir(parents=True)
            (area/"F").mkdir()
            (area/"F/obs-10.json").write_bytes(b"{}")
            with patch.object(c,"_incoming",(job,job/"first",area)):
                ref=c.binding(area/"F/obs-10.json")
                self.assertEqual(ref["path"],"job/first/F/obs-10.json")
                self.assertEqual(c.read(job/"first/F/obs-10.json"),{})
                self.assertEqual(c.bound(ref,job/"first/F/obs-10.json"),area/"F/obs-10.json")
                for file in ("first/dispatch-intent.json","first/ticket.json","first/cancel",
                             "reload/result.json","execution-lock.json","cpu/sealed.json"):
                    self.assertEqual(c.staged_path(job/file),job/file)
                self.assertEqual(c.staged_path(job/"images/F-11-fit.png"),area/"images/F-11-fit.png")
                if os.name=="nt":
                    before=output.announced(area,"first")
                    (area/"F/obs-10.json").write_bytes(b"[]")
                    self.assertNotEqual(before,output.announced(area,"first"))
                    os.link(area/"F/obs-10.json",area/"F/obs-11.json")
                    with self.assertRaises(ValueError):
                        output.announced(area,"first")

class LiveCheckpoint(unittest.TestCase):
    def test_pinned_compression_and_truncation(self):
        import paired_output_164 as output
        from io import BytesIO
        wire=b"\x02"+zlib.compress(b"record")
        stream=BytesIO(wire)
        output.validate_record(stream,len(wire))
        self.assertEqual(stream.tell(),0)
        for damaged in (wire[:-1],wire+b"extra",b"\x00"+wire[1:]):
            with self.assertRaises(ValueError):
                output.validate_record(BytesIO(damaged),len(damaged))

    def test_acknowledgement_is_bound_to_the_live_checkpoint(self):
        import paired_output_164 as output
        import time
        import hashlib
        with TemporaryDirectory() as tmp, patch.object(output,"STUDIES",Path(tmp)), patch("builtins.print"):
            run=output.RUNS[0]
            execution=run+"-g"+"a"*32
            self.enterContext(patch.dict(os.environ,{"AI_PAINTER_EXECUTION":execution}))
            area=Path(tmp)/execution/"_incoming-98d7e054-60cc-47e2-8d1c-f7c4664b4a4b"/"first"/"F"
            area.mkdir(parents=True)
            row=dict(arm="F",checkpoint={"path":"first/F/research.pt.z"},end=12)
            entries=[]
            for name in ("research.pt.z","arm.json"):
                (area/name).write_bytes(b"unit")
                entries.append(["F/"+name,4,hashlib.sha256(b"unit").hexdigest()])
            submit=lambda due:output.submit_checkpoint(run,"first",area,row,due)
            with self.assertRaises(TimeoutError):
                submit(time.time()-1)
            reply=Path(tmp)/execution/"first"/"F"/"committed.json"
            reply.parent.mkdir(parents=True)
            ack=dict(**row,runId=run,pid=os.getpid(),phase="first",complete=True,manifest=output.fingerprint(entries))
            for changes in (dict(arm="J"),dict(complete=False),dict(end=13),dict(pid=0),dict(runId="timer")):
                reply.write_text(json.dumps({**ack,**changes}))
                with self.assertRaises(ValueError):
                    submit(time.time()+5)
            reply.write_text(json.dumps(ack))
            submit(time.time()+5)
            submit(time.time()+5)
            (area/"arm.json").write_bytes(b"drift")
            with self.assertRaises(ValueError):
                submit(time.time()+5)

class PrivateTemporaryEnvironment(unittest.TestCase):
    @unittest.skipUnless(os.name=="nt","Windows restricted Job")
    def test_no_fallback_to_host_or_another_phase(self):
        import paired_output_164 as output
        import tempfile
        with TemporaryDirectory() as directory, patch.dict(os.environ), patch.object(tempfile,"tempdir",None):
            root=Path(directory)
            area=root/"cpu"
            scratch=root/"tmp-cpu"
            area.mkdir()
            scratch.mkdir()
            self.assertEqual(output.verify_temporary(area,"cpu",probing=True),scratch)
            self.assertEqual(output.verify_temporary(area,"cpu"),scratch)
            self.assertEqual(list(scratch.iterdir()),[])
            for name in ("TEMP","TMP","TMPDIR","TORCHINDUCTOR_CACHE_DIR","TRITON_CACHE_DIR",
                         "CUDA_CACHE_PATH","TORCH_EXTENSIONS_DIR"):
                with patch.dict(os.environ,{name:str(root)}),self.assertRaises(ValueError):
                    output.verify_temporary(area,"cpu")
            with patch.object(tempfile,"tempdir",str(root)),self.assertRaises(ValueError):
                output.verify_temporary(area,"cpu")
            with self.assertRaises(ValueError):
                output.verify_temporary(area,"reload")


class TimingPrefixTest(unittest.TestCase):
    def test_source_is_pinned_and_only_first_segment_is_inherited(self):
        key="independence-164-timing-v1"
        current=Path("runs")/(key+"-g"+"2"*32)
        old=key+"-g"+"1"*32
        policy={"recovery":{"prefix":{"executionId":old,"depth":2,"remaining":2}}}
        with patch.object(study.w,"ID",key),patch.object(study.w,"RUN",current):
            self.assertEqual(study.source_root(policy,"first"),current.parent/old)
            self.assertEqual(study.source_root(policy,"last"),current)
            for bad in [current.name,"../"+old,"independence-164-v9"]:
                policy["recovery"]["prefix"]["executionId"]=bad
                with self.assertRaises(Exception):
                    study.source_root(policy,"first")
