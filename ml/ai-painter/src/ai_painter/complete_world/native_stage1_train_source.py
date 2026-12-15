"""Fixed released train membership. Decoding has no model, subprocess or GPU dependency."""
from copy import deepcopy
import hashlib
from io import BytesIO
import json
from pathlib import Path

from .native_stage_geometry_v1 import NativeStageGeometry
from .object_appearance_regime_input_cpu import SEASONS
from .object_ecology_regime_input_cpu import ECOLOGIES
from .split_release import bound_json, canonical_bytes, read_bound

MANIFEST = {"path": "data/world-samples/ai-assisted-cold-start-dataset-packages/stage4-src64-4c32aee371b5fcaaa36b316199c7e7560892af7c0a5b908cfd6a6d44b4f0e6f7/manifest.json",
            "sha256": "499daf40061da91ce1e367ee5c4e3493491b5e5c1701806d8c4246502e73cd23"}
BASELINE = {"path": ".runtime/ai-painter/controller-repair-reviews/native-stage0-source-gate-219-20261103/cpu-ready.json",
            "sha256": "9e7b4f567faaba6a82c603a8c3b2c6fa205b48962afe017c86bf5fef2a8036f8"}
V9_RUN = "stage0-native-256-support-structure-v9"
V9_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v9.json",
    "sha256": "aae63fc1f8196bf0b804633a733e7213236239b486be9601fa1f86c0b1e29a50",
}
V10_RUN = "stage0-native-256-support-structure-v10"
V10_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v10.json",
    "sha256": "d77340c0c0e04fef600d1f638c5be1f4e0ebfbf18edd43f54b2ae9097a12e359",
}
V11_RUN = "stage0-native-256-support-structure-v11"
V11_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v11.json",
    "sha256": "1004f65114ee0fae868872a14b8f368fce7a572430d358dcfa8846ca5d79e552",
}
V12_RUN = "stage0-native-256-support-structure-v12"
V12_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v12.json",
    "sha256": "980b82105b38776ca1a1c0a5aaa4ded990f8233ae2dd3f213c446e83a7812e51",
}
V13_RUN = "stage0-native-256-support-structure-v13"
V13_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v13.json",
    "sha256": "100392f83d62abaaf5d803f5e9b2b8cb9cb072e11bdf149f7139b4233a32a589",
}
V14_RUN = "stage0-native-256-support-structure-v14"
V14_POLICY = {
    "path": "data/ai-painter/system-governance/ai-painter-native-stage0-formal-training-v14.json",
    "sha256": "abd94fbfe1baf763a695b32eb2609c129f5c21b152ac32c6f0fba98b07c8f314",
}
SOURCE_POLICIES = {V14_RUN: V14_POLICY, V13_RUN: V13_POLICY, V12_RUN: V12_POLICY, V9_RUN: V9_POLICY, V10_RUN: V10_POLICY, V11_RUN: V11_POLICY}
GEOMETRY = NativeStageGeometry(1)
ROLES = {"tree":"object_tree", "rock":"object_rock", "shrub":"object_vegetation", "grass_detail":"object_vegetation"}


def need(value, message):
    if not value:
        raise ValueError("native_stage1_source: "+message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def plane(raw, mode, resampling, *, geometry=GEOMETRY):
    import numpy as np
    from PIL import Image
    with Image.open(BytesIO(raw)) as image:
        need(image.format == "PNG" and image.mode == mode and image.size == (1024,768), "native PNG dimensions/mode")
        if image.size == (geometry.width, geometry.height):
            return np.array(image, dtype=np.uint8)
        result = np.array(image.resize((geometry.width, geometry.height), resample=resampling), dtype=np.uint8)
        if mode == "L" and resampling == Image.Resampling.NEAREST and not result.any():
            # An actually empty source is valid. A missed structure cannot be relabelled as absent.
            need(image.getbbox() is None, "nonempty discrete channel vanished during resize")
        return result


def object_geometry(channels, table, order, *, geometry=GEOMETRY):
    """Check authoritative role masks and the original stage-scaled local patch from sampled instance labels."""
    import numpy as np
    need(len(channels) == len(order) and all(c.shape == geometry.spatial_shape for c in channels),
         "condition canvas mismatch")
    label = channels[order.index("object_instance")]
    need(list(sorted(set(np.unique(label))-{0})) == list(range(1,len(table)+1)), "instance labels missing or foreign")
    need(np.array_equal(label>0,channels[order.index("object_footprints")]==255), "footprint membership")
    need(np.isin(channels[order.index("object_footprints")], [0,255]).all(), "non-binary footprints")
    for role in set(ROLES.values()):
        ids = [r["value"] for r in table if ROLES[r["kind"]] == role]
        need(np.array_equal(channels[order.index(role)],np.isin(label,ids).astype(np.uint8)*255),"object role "+role)
    rows = []
    for i,r in enumerate(table,1):
        need(r["value"] == i and r["kind"] in ROLES, "instance order")
        f = r["footprint"]; x,y,w,h = [f[k] for k in ("x","y","width","height")]
        need(all(type(v) is int for v in (x,y,w,h)) and min(x,y)>=0 and min(w,h)>0 and x+w<=1024 and y+h<=768,"source footprint")
        yy,xx = np.where(label==i)
        l,t,right,bottom = (int(xx.min()),int(yy.min()),int(xx.max()),int(yy.max()))
        centres = [float(geometry.native_pixel_centers(n)) for n in (l,t,right,bottom)]
        tol = geometry.native_half_pixel_tolerance
        need(centres[0]>=x-tol and centres[1]>=y-tol and centres[2]<=x+w+tol and centres[3]<=y+h+tol,"native core outside source footprint")
        radius=geometry.support_radius(ROLES[r["kind"]]);size=geometry.patch_size
        px=(l+right)//2-size//2;py=(t+bottom)//2-size//2
        support=[max(0,l-radius),max(0,t-radius),min(geometry.width,right+radius+1),min(geometry.height,bottom+radius+1)]
        need(px<=support[0] and py<=support[1] and px+size>=support[2] and py+size>=support[3],"object support outside valid local patch")
        rows.append({"objectId":r["objectId"],"value":i,"kind":r["kind"],"sourceFootprint":f,"corePixels":int(xx.size),
                     "coreBoundsInclusive":[l,t,right,bottom],"nativeCoreCentreBounds":centres,
                     "patch":[px,py,size,size],"supportRadius":radius,"supportBoundsExclusive":support})
    return rows


class NativeStageTrainSource:
    """Decode the released train split at one registered size. No model or training authority."""
    def __init__(self, root, *, stage, stage0_run):
        need(type(stage) is int and stage in (1, 2), "expected native data stage 1 or 2")
        need(stage == 1 or stage0_run is not None, "native full size requires a registered stage0 source")
        self.geometry = NativeStageGeometry(stage)
        self.root=Path(root).resolve()
        # Work item 237 is pinned separately. Identical training inputs do not
        # make one run's policy or its checkpoint interchangeable with another.
        need(stage0_run is None or (type(stage0_run) is str and stage0_run in SOURCE_POLICIES),
             "unregistered stage0 source")
        policy = None if stage0_run is None else bound_json(self.root, SOURCE_POLICIES[stage0_run])
        if policy is not None:
            need(policy["runId"] == stage0_run and policy["stage"] == 0
                 and policy["geometry"] == [256, 192], "stage0 policy identity")
        self.source_release = deepcopy(MANIFEST if policy is None else policy["sourceRelease"])
        operands = BASELINE if policy is None else policy["sourceOperands"]
        self.manifest=bound_json(self.root,self.source_release)
        m=self.manifest
        if policy is not None:
            need(policy["trainMembership"] == m["splits"]["train"], "stage0 membership binding")
        train = bound_json(self.root,m["splits"]["train"])
        need(train["split"] == "train", "membership split")
        self.ids=tuple(train["sampleIds"])
        rows=bound_json(self.root,m["sourceIndex"])["samples"]
        self._rows=tuple(r for r in rows if r["split"]=="train")
        need(len(self.ids)==len(set(self.ids))==48 and self.ids==tuple(r["sampleId"] for r in self._rows),"released training membership/order")
        baseline=bound_json(self.root,operands)
        need(baseline["manifest"]==self.source_release and baseline["trainMembership"]==m["splits"]["train"]
             and tuple(baseline["historicalTrainOrder"])==self.ids,"authenticated shared lineage")
        self._originals={r["id"]:r for r in baseline["inputs"]}
        self.order=tuple(m["identityPayload"]["channelOrder"]); self.continuous=frozenset(m["identityPayload"]["continuousChannelIds"])
        need(len(set(self.order))==23 and len(self.continuous)==8 and self.continuous < set(self.order),"channel policy")
        need(len(baseline["inputs"]) == len(self.ids) and set(self._originals)==set(self.ids),"frozen source identities")

    def __len__(self):
        return len(self.ids)

    def _correction_task(self, row, record):
        # Each replacement was reviewed against its own parent release. Only RGB
        # changes here. Check the original task and geometry before reading pixels.
        intake = bound_json(self.root, row["sourceCorrection"])
        review = bound_json(self.root, row["sourceReview"])
        sid, parent_id = row["sampleId"], row["parentSampleId"]
        need(sid in self._originals and self._originals[sid]["image"] == row["image"]
             and record["recordId"] == review["recordId"] == sid
             and record["sourceCorrection"]["intakeEvidence"] == row["sourceCorrection"]
             and record["sourceCorrection"]["parentSampleId"] == intake["parentSampleId"] == parent_id
             and review["inputImageSha256"] == row["image"]["sha256"] == intake["image"]["sha256"]
             and row["image"]["path"] == record["relativeDirectory"] + "/" + record["originalImage"]["path"]
             and review["status"] == "review_passed" and review["passed"] is True
             and review["aiAssistedColdStartEligible"] is True, "source correction")
        parent = bound_json(self.root, intake["parentDataset"])
        index = bound_json(self.root, parent["sourceIndex"])
        matches = [p for p in index["samples"] if p["sampleId"] == parent_id]
        need(len(matches) == 1 and intake["split"] == row["split"] == matches[0]["split"] == "train",
             "correction parent membership")
        prior = matches[0]
        need(prior["image"] == intake["parentRgb"] and prior["sourceRecord"] == intake["parentSourceRecord"]
             and prior["contribution"] == row["parentContributionForLineageOnly"]
             and intake["conditionPack"] == row["conditionPack"] and intake["capacitySlotId"] == row["capacitySlotId"]
             and all(prior[key] == row[key] for key in ("capacitySlotId", "conditionPack", "grouping", "ordinal",
                                                        "monsoonSeason", "regionSource", "sourceSplit")),
             "correction parent geometry")
        contribution = bound_json(self.root, prior["contribution"])
        need(contribution["taskPackagePath"] == intake["task"]["path"]
             and contribution["taskPackageSha256"] == intake["task"]["sha256"], "correction parent task")
        return intake["task"]

    def _identity(self,row,pack):
        sid=row["sampleId"]
        record=bound_json(self.root,row["sourceRecord"])
        need(row["image"]["sha256"]==record["originalImage"]["sha256"],"original source RGB")
        if "sourceCorrection" in row:
            taskref=self._correction_task(row,record)
        else:
            c=bound_json(self.root,row["contribution"])
            need(c["imageSha256"]==row["image"]["sha256"] and c["conditionPackFileSha256"]==row["conditionPack"]["sha256"]
                 and c["conditionPackPath"]==row["conditionPack"]["path"] and c["conditionWorldId"]==pack["worldId"],"source contribution")
            taskref={"path":c["taskPackagePath"],"sha256":c["taskPackageSha256"]}
        task=bound_json(self.root,taskref); sources=task["sourceBindings"]
        need(taskref["path"]==pack["sourceBindings"]["taskPackagePath"] and task["taskId"]==pack["taskId"] and
             task["taskSha256"]==pack["taskSha256"] and task["worldId"]==row["grouping"]["worldId"]==pack["worldId"] and task["tick"]==pack["tick"],"world/task mismatch")
        facts=bound_json(self.root,{"path":sources["naturalizedWorldFactsPath"],"sha256":sources["naturalizedWorldFactsSha256"]})
        need(facts["v7SlotBinding"]["slotId"]==row["capacitySlotId"],"original facts slot")
        table=pack["objectInstanceTable"]; objects=task["spatialLayers"]["objectFootprints"]
        need(bool(table) and len(table)==len(objects) and all(all(r[k]==o[k] for k in ("objectId","kind","footprint","blocksMovement"))
             for r,o in zip(table,objects)),"original object table")
        ecological=pack["categoricalConditions"]["ecologyPlan"]; material=pack["categoricalConditions"]["materialPlan"]
        snapshot=bound_json(self.root,{"path":sources["seasonSnapshotPath"],"sha256":sources["seasonSnapshotSha256"]})
        region=bound_json(self.root,row["regionSource"])
        need(row["regionSource"]["path"]==sources["realEarthRegionSourcePackagePath"] and region["packageSha256"]==sources["realEarthRegionSourcePackageSha256"]
             and ecological==task["directorPlan"]["singleMapEcologyPlan"] and material==task["directorPlan"]["singleMapMaterialPlan"]
             and snapshot["environment"]["season"]==ecological["season"]==material["season"],"source season/ecology")
        return taskref,ecological

    def read_arrays(self,index):
        import numpy as np
        from PIL import Image
        need(type(index) is int and 0<=index<len(self.ids),"training index")
        row=self._rows[index];sid=self.ids[index]
        orig=self._originals[sid]
        need(row["sampleId"]==sid and row["split"]=="train" and row["image"]==orig["image"] and row["conditionPack"]==orig["pack"],"training source pair")
        pack=bound_json(self.root,row["conditionPack"]);task,eco=self._identity(row,pack)
        need(tuple(ch["id"] for ch in pack["channels"])==self.order,"channel order")
        rgb=plane(read_bound(self.root,row["image"]),"RGB",Image.Resampling.LANCZOS,geometry=self.geometry)
        channels=[]
        for ch in pack["channels"]:
            need(ch["shape"]==[1,768,1024] and ch["dtype"]=="uint8","channel declaration")
            resampling = Image.Resampling.BILINEAR if ch["id"] in self.continuous else Image.Resampling.NEAREST
            channels.append(plane(read_bound(self.root,ch),"L",resampling,geometry=self.geometry))
        table=deepcopy(pack["objectInstanceTable"]);views=object_geometry(channels,table,self.order,geometry=self.geometry)
        season=np.eye(len(SEASONS),dtype=np.float32)[SEASONS.index(eco["season"])]
        ecology=np.eye(len(ECOLOGIES),dtype=np.float32)[ECOLOGIES.index(eco["landscapeType"])]
        stage0table=sha(json.dumps(table,sort_keys=True).encode())
        need(orig["input"]["instanceTableSha256"]==stage0table and orig["input"]["appearance_regime"]==sha(season.tobytes())
             and orig["input"]["ecology_regime"]==sha(ecology.tobytes()),"cross-resolution metadata differs")
        target=np.ascontiguousarray(rgb.transpose(2,0,1),dtype=np.float32);target/=255
        cond=np.array(channels,dtype=np.float32);cond/=255
        return {"sampleId":sid,"split":"train","image":target,"conditions":cond,"appearance_regime":season,"ecology_regime":ecology,
                "worldId":pack["worldId"],"objectInstanceTable":table,"native_stage_geometry":self.geometry,"sourceImage":dict(row["image"]),
                "conditionPack":dict(row["conditionPack"]),"taskPackage":task,"geometryChecks":views,"corrected":"sourceCorrection" in row,
                "channelBindings":[{"id":ch["id"],"path":ch["path"],"sha256":ch["sha256"]} for ch in pack["channels"]]}

    def __getitem__(self,index):
        import torch
        from .native_rgb_structured_object_cpu_v17 import validate_bound_object_views
        sample=self.read_arrays(index)
        for k in ("image","conditions","appearance_regime","ecology_regime"):
            sample[k]=torch.from_numpy(sample[k])
        views=validate_bound_object_views(sample["conditions"],sample["objectInstanceTable"],self.order,geometry=self.geometry)
        need(len(views)==len(sample["geometryChecks"]),"native consumer object views")
        return sample

    def authenticated_training_sample(self,index):
        """Use on the training side when a native loss requires original private binding tokens.

        Original provenance validation may launch its registered Node canonicalizer. The
        isolated data-proof job only calls read_arrays and never enters this method.
        """
        import sys
        scripts=str(self.root/"ml/ai-painter/scripts")
        if scripts not in sys.path:
            sys.path.insert(0,scripts)
        from check_stage4_mvp_structured_object_v18_cpu_acceptance import BoundReader
        from ai_painter.complete_world.object_appearance_regime_input_cpu import derive_regime_record
        from painter_stage4_decode1_entry_weight_training_profile_v1 import bind_sample_ecology, validate_sample_ecology
        sample=self[index]
        reader=BoundReader(self.root)
        identity={"sampleId":sample["sampleId"],"split":"train","worldId":sample["worldId"],
                  "conditionPack":sample["conditionPack"],"taskPackage":sample["taskPackage"]}
        regime,_,_=derive_regime_record(reader,identity)
        bound=bind_sample_ecology(reader,sample,identity,regime)
        season,ecology=validate_sample_ecology(bound)
        need(season.equal(sample["appearance_regime"]) and ecology.equal(sample["ecology_regime"]),"native training regime changed")
        return bound

    def describe(self,sample):
        need(sample["native_stage_geometry"] == self.geometry
             and sample["image"].shape == (3, *self.geometry.spatial_shape)
             and sample["conditions"].shape == (len(self.order), *self.geometry.spatial_shape),
             "sample canvas mismatch")
        table=sample["objectInstanceTable"]
        def h(x):return sha(x.tobytes())
        return {"kind":"sample","sampleId":sample["sampleId"],"worldId":sample["worldId"],"split":"train","geometry":list(self.geometry.identity()),
                "imageShape":list(sample["image"].shape),"conditionsShape":list(sample["conditions"].shape),"dtype":"float32",
                "imageSha256":h(sample["image"]),"conditionsSha256":h(sample["conditions"]),"channels":[{"id":k,"sha256":h(v),"source":b}
                    for k,v,b in zip(self.order,sample["conditions"],sample["channelBindings"])],"instanceTableSha256":sha(canonical_bytes(table)),
                "stage0InstanceTableSha256":sha(json.dumps(table,sort_keys=True).encode()),"objectCount":len(table),"geometryChecks":sample["geometryChecks"],
                "geometryChecksSha256":sha(canonical_bytes(sample["geometryChecks"])),"appearanceSha256":h(sample["appearance_regime"]),
                "ecologySha256":h(sample["ecology_regime"]),"corrected":sample["corrected"],"sourceImage":sample["sourceImage"],
                "conditionPack":sample["conditionPack"],"taskPackage":sample["taskPackage"]}


class NativeStage1TrainSource(NativeStageTrainSource):
    """Keep the original 512 reader fixed to its original canvas."""
    def __init__(self, root, *, stage0_run=None):
        super().__init__(root, stage=1, stage0_run=stage0_run)
