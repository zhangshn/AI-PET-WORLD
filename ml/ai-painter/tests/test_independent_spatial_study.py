"""Lossless evidence, optimizer boundaries and inputs, CPU only."""
from copy import deepcopy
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


class TestSpatialStudy(unittest.TestCase):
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
        trial=SimpleNamespace(go=go,do=do,g=g,d=d)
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
            study.verify_update(previous,now,"F")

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
            trial = SimpleNamespace(g=g, d=d, go=go, do=do, lineage={"runId": study.ID},
                                    counts={"generator": 11, "discriminator": 11}, history_hash="synthetic")
            if r1:
                trial.lineage["research"] = study.ID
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
                                      expected_modes=study.st.modes((g,d)),lineage={"research":study.ID} if r1 else {})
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
            for folder in (*w.RETAINED_R1,study.ID,"records"):
                (root/folder).mkdir()
            with patch.multiple(w,ID=study.ID,RUN=root/study.ID,RECORDS_R1=root/"records"):
                legacy=root/w.RETAINED_R1[-1]/"old"
                with legacy.open("xb") as f:
                    f.truncate(108*mib-w.STORAGE_R1["history"])
                self.assertEqual(w.research_room(40*mib,72*mib),0)
                with self.assertRaisesRegex(ValueError,"128MiB"):
                    w.research_room(40*mib+1,72*mib)
                (root/w.RETAINED_R1[0]/"concurrent").write_bytes(b"x")
                with self.assertRaisesRegex(ValueError,"cumulative"):
                    w.research_room(40*mib,72*mib)
                self.assertEqual(w.c.room(root/study.ID,128*mib),0)
                with self.assertRaisesRegex(ValueError,"128MiB"):
                    w.c.room(root/study.ID,128*mib+1)

    def test_unknown_arm(self):
        trial=object()
        with self.assertRaises(ValueError):
            with study.intervention(trial,"A",None):
                self.fail("unregistered arm")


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
