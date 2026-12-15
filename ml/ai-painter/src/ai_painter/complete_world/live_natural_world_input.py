"""Independently read an immutable condition snapshot for the current formal first world."""
from copy import deepcopy
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import sqlite3

from .natural_world_input_v1 import NaturalWorldModelInput, _Reader, _digest

WORLD="mvp-natural-world-001"
STORE="data/world-runtime/mvp-natural-owner-001/"+WORLD+".json"
ARCHIVE=".runtime/ai-painter/natural-world-live-map-inputs/"+WORLD
REGISTRY="data/ai-painter/system-governance/ai-painter-capability-release-registry-v2.json"
PROFILES={"sakaerat-weather-153-runtime-v3","sakaerat-weather-153-rolling-v4","sakaerat-weather-153-scheduled-v5"}
HASH=re.compile(r"[0-9a-f]{64}")


def need(ok,message):
    if not ok:raise ValueError(message)


def descriptor_head(binding):
    name=binding.get("path") if isinstance(binding,dict) else None
    prefix=ARCHIVE+"/"
    need(isinstance(name,str) and name.startswith(prefix) and name.endswith("/input.json"),"unregistered live snapshot location")
    value=name[len(prefix):-len("/input.json")]
    need(HASH.fullmatch(value) is not None,"invalid immutable head identity")
    return value


def read_dynamic(reader,root,relative,limit):
    # The only replaceable authority records are the fixed registry and lifecycle
    # status. Resolve the permitted runtime mount once, without following links beneath it.
    if relative.startswith(".runtime/"):
        physical=(Path(root)/".runtime").resolve()/relative[len(".runtime/"):]
    else:
        physical=Path(root).resolve()/relative
    need(physical.resolve(strict=True)==physical and physical.stat().st_nlink==1 and physical.stat().st_size<=limit,
         "unsafe local authority record")
    b=physical.read_bytes()
    return json.loads(reader.bytes({"path":relative,"sha256":sha256(b).hexdigest()},limit))


def _road_revision(reader, desc, saved, before, event, prior_event):
    revision = desc["spatialRevision"]
    policy_ref = revision["policy"]
    need(revision["kind"] == "road_end_maintenance" and policy_ref["path"] ==
         "data/ai-painter/system-governance/mvp-natural-world-road-end-maintenance-v1.json", "unsupported spatial revision")
    policy = reader.json(policy_ref)
    need(_digest(policy) == "1e81bf2d9881d48a3a30a845d71bfd73f889e51d3eecdca77fb1a699fd1ab90e", "road policy content changed")
    event_policy = {"id": policy_ref["path"], "version": policy["version"], "sha256": policy_ref["sha256"]}
    evidence = event["evidence"]
    need(event["reasonRefs"] == [evidence["validationRef"]["sha256"]], "wrong maintenance reason")
    ctx = evidence["maintenanceContext"]
    coordinate_policy = {
        "id": "data/ai-painter/system-governance/mvp-natural-world-road-coordinate-policy-v1.json",
        "version": "natural-first-region-road-coordinate-v1",
        "sha256": "b5347c128cebd35038eae964eadb900e3afa11136faf2d6122c6da8d58be309e",
    }
    typed = ctx["targetPolicyRef"] == coordinate_policy
    if typed:
        need(event["policyRef"] == prior_event["policyRef"], "wrong current policy for road maintenance")
        config = reader.json({"path": coordinate_policy["id"], "sha256": coordinate_policy["sha256"]})
        need(config["identity"] == policy["identity"] and config["scopeId"] == policy["scope"]
             and config["modelRef"] == prior_event["evidence"]["modelRef"]
             and config["maintenancePolicy"]["migrationEvidenceRef"] == evidence["validationRef"],
             "wrong coordinate authority")
    else:
        need(event["policyRef"] == ctx["targetPolicyRef"] == event_policy, "wrong polygon maintenance policy")
    need(ctx["executorId"] == policy["executorId"] and evidence["kind"] == "maintenance" and
         ctx["targetModelRef"] == prior_event["evidence"]["modelRef"] and
         ctx["targetRuleVersion"] == saved["ruleVersion"] == policy["retainedRuleVersion"], "road maintenance authority differs")
    need(revision["parentDescriptor"] == {"path": ARCHIVE+"/"+policy["expectedParent"]["sha256"]+"/input.json",
                                          "sha256": policy["parentDescriptorSha256"]}, "foreign road parent")
    parent = reader.json(revision["parentDescriptor"])
    need(parent["head"] == policy["expectedParent"] and parent["identity"] == policy["identity"] == desc["identity"] and
         parent["currentSnapshot"]["sha256"] == desc["previousSnapshot"]["sha256"] == parent["head"]["sha256"] and
         reader.json(parent["currentSnapshot"]) == before and
         parent["event"] == desc["priorEvent"] and parent["receipt"] == desc["priorReceipt"], "different road predecessor")
    need(all(parent[k] == desc[k] for k in ("weather","weatherInput","weatherOutput","logicalEndUtc","renderInputs","creation",
         "objectInstanceTable","contract","capabilityRelease")), "road maintenance changed inherited inputs")
    old_clock = before["worldState"]["payload"]["environment"]["evolution"]
    need(saved["tick"] == before["tick"] and saved["stateVersion"] == before["stateVersion"]+1 and
         saved["eventCursor"] == before["eventCursor"]+1 and
         event["interval"] == dict(logicalStartUtc=old_clock["logicalEndUtc"],logicalEndUtc=old_clock["logicalEndUtc"],durationSeconds=0),
         "road maintenance advanced simulation time")
    normalized = deepcopy(saved)
    for k in ("stateVersion","eventCursor","savedAt","worldFactsPayloadSha256","statePayloadSha256","recordContentSha256"):
        normalized[k] = before[k]
    normalized["worldState"]["payload"]["environment"]["evolution"]["commit"] = old_clock["commit"]
    normalized["worldFacts"]["payload"] = before["worldFacts"]["payload"]
    need(normalized == before, "road maintenance changed non-spatial state")
    facts = saved["worldFacts"]["payload"]
    need(_digest(before["worldFacts"]["payload"]) == policy["beforeGeometrySha256"] and
         _digest(facts) == desc["geometrySha256"] == policy["afterGeometrySha256"], "road geometry not registered")
    def ref(v):
        return {"path": v["id"], "sha256": v["sha256"]}
    need(revision["migration"] == ref(evidence["migrationArtifactRef"]) and
         revision["validation"] == ref(evidence["validationRef"]) == ref(ctx["migrationEvidenceRef"]) and
         ref(event["historyInputRef"]) == parent["event"], "maintenance evidence differs")
    patch, validation = reader.json(revision["migration"]), reader.json(revision["validation"])
    need(patch["sourceBindings"] == [ref(v) for v in event["externalInputRefs"]] and
         patch["parent"] == parent["head"] and patch["identity"] == desc["identity"] and patch["afterDigest"] == desc["geometrySha256"],
         "wrong migration source")
    need(len(patch["edits"]) == 2, "incomplete road delta")
    restored = deepcopy(before["worldFacts"]["payload"])
    changes = []
    reasons = [evidence["validationRef"]["sha256"]]
    for i, edit in enumerate(patch["edits"]):
        layer, source_id = edit["collection"], edit["sourceId"]
        field = layer+"."+source_id+".polygon"
        need(field == policy["regionFields"][i], "unexpected road field")
        region, = (row for row in restored[layer] if row["sourceId"] == source_id)
        polygon = region["polygon"]
        original_hash = _digest(polygon)
        vertices = edit["vertices"]
        need(len(vertices) == 2 and len({v["index"] for v in vertices}) == 2, "invalid road vertices")
        for vertex in vertices:
            index, source, target = vertex["index"], vertex["from"], vertex["to"]
            need(type(index) is int and 0 <= index < len(polygon) and source == polygon[index], "wrong prior road vertex")
            for axis, maximum in (("x", 1024), ("y", 768)):
                value = target[axis]
                need(type(value) is int and 0 <= value <= maximum, "invalid road coordinate")
                if typed and value != source[axis]:
                    changes.append(dict(fieldId=f"{field}.{index}.{axis}", operation="replace",
                                        beforeValueSha256=_digest(source[axis]), newValue=value, reasonRefs=reasons))
            polygon[index] = target
        if not typed:
            changes.append(dict(fieldId=field, operation="replace", beforeValueSha256=original_hash,
                                newValue=polygon, reasonRefs=reasons))
    need(facts == restored, "road change not accounted for")
    # Compare canonical bytes so JSON booleans and integers never compare equal.
    need(_digest(event["changes"]) == _digest(changes), "road transaction differs from the verified footprint")
    if typed:
        need([f["fieldId"] for f in config["domainFields"]] == [c["fieldId"] for c in changes],
             "road fields differ from the coordinate policy")
    packs=[]
    need(0 < len(patch["sourceBindings"]) == len(validation["inputs"]) == len(revision["conditionPacks"]) and
         len({v["path"] for v in validation["inputs"]}) == len({v["path"] for v in patch["sourceBindings"]}) == len(validation["inputs"]),
         "incomplete road controls")
    for gen_ref,manifest_ref,pack_ref in zip(patch["sourceBindings"],validation["inputs"],revision["conditionPacks"]):
        gen, manifest, pack = reader.json(gen_ref),reader.json(manifest_ref),reader.json(pack_ref)
        need(gen["identity"] == desc["identity"] and all(gen["geometry"][k] == v for k,v in facts.items()) and
             manifest["conditionPackPath"] == pack_ref["path"] and manifest["conditionPackSha256"] == pack["conditionPackSha256"] and
             pack["worldId"] == saved["worldId"] and pack["objectInstanceTable"] == desc["objectInstanceTable"] and
             [c["id"] for c in pack["channels"]] == [c["id"] for c in desc["channels"]], "different road condition control")
        packs.append(pack)
    need(revision["changedChannels"] == policy["changedChannels"] ==
         [c["id"] for c,p in zip(desc["channels"],parent["channels"]) if c["pixelSha256"] != p["pixelSha256"]], "wrong channel delta")
    need(_digest([[c["id"],c["pixelSha256"]] for c in desc["channels"]]) == policy["revisedChannelPixelSetSha256"],
         "revised channel pixels differ from the verified geometry")
    return packs


def load_live_natural_world_input(*,root,descriptor_binding,stage=2):
    need(stage==2,"only registered native geometry is supported")
    head=descriptor_head(descriptor_binding);root=Path(root);reader=_Reader(root)
    desc=reader.json(descriptor_binding)
    need(desc["schemaVersion"]=="natural-world-live-map-input-v1" and desc["qualification"]=="current_conditions_only"
         and desc["nativeShape"]==[1,23,768,1024] and desc["stage"]==2,"invalid native live snapshot")
    need(desc["head"]=={"path":STORE,"sha256":head},"wrong live Store")
    saved=reader.json(desc["head"])
    need(saved["worldId"]==WORLD and saved["ownerId"]=="mvp-natural-owner-001" and saved["playerId"]=="mvp-natural-player-001","foreign world namespace")
    identity={k:saved[k] for k in ("ownerId","playerId","worldId","worldSeed","worldProfileId","regionId")}
    need(identity==desc["identity"],"wrong visual world identity")
    current=[saved[k] for k in ("tick","stateVersion","eventCursor")]
    need(current==[desc[k] for k in ("tick","stateVersion","eventCursor")],"stale visual snapshot")
    need(desc["factHash"]==saved["worldFactsPayloadSha256"] and desc["statePayloadSha256"]==saved["statePayloadSha256"]
         and desc["recordContentSha256"]==saved["recordContentSha256"],"Store digest fields differ")
    evolution=saved["worldState"]["payload"]["environment"]["evolution"];commit=evolution["commit"]
    prior_key=commit["businessKey"]
    area=STORE+".evolution/"
    need(HASH.fullmatch(prior_key) and HASH.fullmatch(commit["eventSha256"]),"invalid native event identity")
    def pathcheck(binding,expected):
        need(binding["path"]==expected,"native provenance path differs: "+expected)
        return reader.json(binding)
    event=pathcheck(desc["event"],area+prior_key+"."+commit["eventSha256"]+".event.json")
    receipt=pathcheck(desc["receipt"],area+prior_key+".receipt.json")
    need(event["eventKind"] in ("evolution","maintenance") and event["identity"]==receipt["identity"]==identity and event["businessKey"]==receipt["businessKey"]==prior_key
         and receipt["fileSha256"]==head and receipt["eventSha256"]==event["eventSha256"]==commit["eventSha256"],"unverified head receipt")
    need(current==[receipt["tick"],receipt["stateVersion"],receipt["eventCursor"]]==[event["toTick"],event["toStateVersion"],event["cursor"]],"event clock differs")
    need(pathcheck(desc["currentSnapshot"],area+prior_key+"."+head+".record.json")==saved,"immutable native Store copy differs")
    before_sha=event["before"]["expectedFileSha256"]
    before=pathcheck(desc["previousSnapshot"],area+prior_key+"."+before_sha+".before.json")
    need(desc["previousSnapshot"]["sha256"]==before_sha and all(before[k]==identity[k] for k in identity),"wrong prior world snapshot")
    previous=before["worldState"]["payload"]["environment"]["evolution"]["commit"]
    pe=pathcheck(desc["priorEvent"],area+previous["businessKey"]+"."+previous["eventSha256"]+".event.json")
    pr=pathcheck(desc["priorReceipt"],area+previous["businessKey"]+".receipt.json")
    need(pr["fileSha256"]==before_sha and pe["eventSha256"]==pr["eventSha256"]==previous["eventSha256"]==event["previousEventSha256"]
         and pe["identity"]==pr["identity"]==identity and event["fromTick"]==before["tick"] and event["fromStateVersion"]==before["stateVersion"],
         "prior head receipt differs")
    head_event=event
    revision_packs=[]
    if event["eventKind"]=="maintenance":
        need(_digest({k:v for k,v in event.items() if k!="eventSha256"}) == event["eventSha256"], "maintenance event digest differs")
        need(pe["eventKind"]=="evolution","unsupported maintenance predecessor")
        revision_packs=_road_revision(reader,desc,saved,before,event,pe)
        event=pe
        before_sha=pe["before"]["expectedFileSha256"]
    else:
        need("spatialRevision" not in desc,"unexpected spatial revision")
    scope=event["evidence"]["capabilityRef"];version=scope["version"]
    need(version in PROFILES and scope["id"]=="data/ai-painter/capability-releases/"+version+"/release.json","unsupported event authority")
    def from_ref(value):return {"path":value["id"],"sha256":value["sha256"]}
    need(desc["capabilityRelease"]==from_ref(scope),"foreign evolution release")
    release=reader.json(desc["capabilityRelease"]);registry=read_dynamic(reader,root,REGISTRY,1<<21)
    need(release["capabilityReleaseIdentity"]==release["modelCapabilityVersion"]==version,"weather release identity differs")
    need(set(release["bindings"])=={"datasetRelease","modelArtifact","reviewContract","runtimeInterfaceContract","conditionContract"},
         "weather release binding roles differ")
    matches=[r for r in registry["releaseRecords"] if r["capabilityReleaseIdentity"]==version]
    need(len(matches)==1 and matches[0]["status"]=="released_trusted" and matches[0]["releasePath"]==scope["id"] and matches[0]["releaseSha256"]==scope["sha256"]
         and release["capabilityScope"]=="world_evolution" and release["ticketIssuer"] is None,"weather release not trusted")
    adjudication=reader.json(release["machineReleaseAdjudication"])
    need(adjudication["status"]=="released" and adjudication["capabilityReleaseIdentity"]==version and adjudication["capabilityScope"]=="world_evolution"
         and matches[0]["machineReleaseAdjudicationSha256"]==release["machineReleaseAdjudication"]["sha256"]
         and adjudication["bindingSetSha256"]==matches[0]["bindingSetSha256"]==_digest(release["bindings"]),"weather adjudication differs")
    for r in release["bindings"].values():reader.verify({"path":r["path"],"sha256":r["sha256"]})
    ledger=(root/".runtime").resolve()/"ai-painter/capability-release-ledger.sqlite"
    need(ledger.resolve(strict=True)==ledger and ledger.stat().st_nlink==1,"weather ledger path differs")
    dbconn=sqlite3.connect(ledger.as_uri()+"?mode=ro",uri=True)
    try:
        evidence=dbconn.execute("SELECT release_path,release_sha256,registry_revision,owner_decision_used FROM releases WHERE capability_release_identity=?",(version,)).fetchall()
    finally:dbconn.close()
    need(evidence==[(scope["id"],scope["sha256"],matches[0]["registryRevision"],0)],"weather ledger differs")
    lifecycle=".runtime/ai-painter/capability-lifecycle/"+version
    state=read_dynamic(reader,root,lifecycle+"/state.json",65536)
    db=(root/(lifecycle+"/lifecycle.sqlite")).resolve(strict=True)
    need(db.is_relative_to((root/".runtime").resolve()) and db.stat().st_nlink==1,"weather lifecycle database path differs")
    conn=sqlite3.connect(db.as_uri()+"?mode=ro",uri=True)
    try:sql=conn.execute("SELECT state FROM capabilities WHERE capability_version=?",(version,)).fetchall()
    finally:conn.close()
    need(sql==[("released",)] and state["state"]=="released" and state["releaseIdentity"]==version,"weather capability rolled back or inactive")
    for k,role in (("modelRef","modelArtifact"),("policyRef","reviewContract")):
        selected=event["evidence"][k] if k=="modelRef" else event[k]
        registered=release["bindings"][role]
        need(from_ref(selected)=={v:registered[v] for v in ("path","sha256")},"event authority binding differs")
    need(desc["weatherInput"]==from_ref(event["evidence"]["inputRef"]) and desc["weatherOutput"]==from_ref(event["evidence"]["outputRef"]),"model evidence differs")
    wi,wo=reader.json(desc["weatherInput"]),reader.json(desc["weatherOutput"])
    weather=evolution["weather"]
    need(wi["before"]["fileSha256"]==before_sha and wi["identity"]==identity and wi["interval"]==event["interval"]==weather["period"]
         and wo["inputSha256"]==desc["weatherInput"]["sha256"] and wo["checkpointSha256"]==event["evidence"]["modelRef"]["sha256"]
         and wo["values"]==weather["values"] and wo["modelForwards"]==1 and wo["trainingUpdates"]==0,"weather-model evidence differs")
    need(weather==desc["weather"] and weather["origin"]=="model_predicted" and desc["logicalEndUtc"]==evolution["logicalEndUtc"]
         and desc["encodedDailyWeatherFields"]==[],"unregistered weather appearance")
    facts=saved["worldFacts"]["payload"]
    need(_digest(facts)==desc["geometrySha256"],"world geometry digest differs")
    if not revision_packs:
        need(facts==before["worldFacts"]["payload"],"weather changed spatial facts")
    def stored(role):
        found=[r for r in saved["sourceBindings"] if r["role"]==role]
        need(len(found)==1,"ambiguous/missing initial source "+role)
        return {"path":found[0]["uri"],"sha256":found[0]["fileSha256"]}
    origins=desc["creation"]
    roles={"natural_source_fact_release","natural_generated_facts","world_director","visual_generation_task","condition_package"}
    need(set(origins)==roles and all(b==stored(k) for k,b in origins.items()),"creation source binding differs")
    generated=reader.json(origins["natural_generated_facts"]);task=reader.json(origins["visual_generation_task"])
    director=reader.json(origins["world_director"]);pack=reader.json(origins["condition_package"]);initial=reader.json(origins["natural_source_fact_release"])
    creation_facts=before["worldFacts"]["payload"] if revision_packs else facts
    need(all(generated["geometry"][k]==v for k,v in creation_facts.items()) and generated["identity"]==identity and task["spatialLayers"]==creation_facts
         and director==task["directorPlan"] and initial["generatedFactsBinding"]["sha256"]==origins["natural_generated_facts"]["sha256"],"creation geometry differs")
    need(saved["worldState"]["payload"]["objects"]==facts["objectFootprints"] and saved["worldState"]["payload"]["resources"]==[],"unsupported object state")
    need(desc["contract"]=={"path":pack["identityBindings"]["conditionContractPath"],"sha256":pack["identityBindings"]["conditionContractSha256"]},
         "wrong spatial channel contract")
    contract=reader.json(desc["contract"]);order=contract["tensorContract"]["channelOrder"]
    need(len(set(order))==23 and order==[c["id"] for c in desc["channels"]],"wrong channel order")
    regime=desc["renderInputs"]
    need(regime["season"]==generated["environment"]["seasonScenario"]==saved["worldState"]["payload"]["environment"]["seasonScenario"]
         and regime["regionalLandscapeType"]==generated["regionalLandscapeType"]==director["singleMapEcologyPlan"]["regionalLandscapeType"],"regime differs")
    table=[dict(value=i+1,**{k:o[k] for k in ("objectId","kind","footprint","blocksMovement")}) for i,o in enumerate(facts["objectFootprints"])]
    need(table==desc["objectInstanceTable"]==pack["objectInstanceTable"],"object identity table differs")
    from PIL import Image
    import torch
    import numpy as np
    from .native_stage_geometry_v1 import NativeStageGeometry
    from .object_appearance_regime_input_cpu import encode_season
    from .object_ecology_regime_input_cpu import encode_ecology
    from .object_instance_supervision_cpu import ROLE_BY_KIND,iter_object_views
    need(all(o["kind"] in ROLE_BY_KIND for o in table),"unsupported object class")
    channels=[]
    for index,c in enumerate(desc["channels"]):
        name=c["id"];old=stored("condition_channel_"+name)
        need(c["initialSpatialSource"]==old and c["path"]==ARCHIVE+"/"+head+"/channels/"+name+".png","wrong channel source or archive")
        with Image.open(BytesIO(reader.bytes(c))) as image,Image.open(BytesIO(reader.bytes(old))) as initial_im:
            need(image.mode==initial_im.mode=="L" and image.format==initial_im.format=="PNG" and image.size==initial_im.size==(1024,768),"non-native spatial channel")
            pixels=image.tobytes()
            need(sha256(pixels).hexdigest()==c["pixelSha256"],"unverified current spatial pixels")
            if revision_packs:
                controls=[p["channels"][index] for p in revision_packs]
                need(c["currentSpatialSource"]=={k:controls[0][k] for k in ("path","sha256")},"wrong current spatial source")
                for control in controls:
                    with Image.open(BytesIO(reader.bytes(control))) as original:
                        need(original.mode=="L" and original.size==(1024,768) and original.format=="PNG" and original.tobytes()==pixels,"road control pixels differ")
                need((initial_im.tobytes()!=pixels)==(name in desc["spatialRevision"]["changedChannels"]),"road pixel delta differs")
            else:
                need(initial_im.tobytes()==pixels,"unverified weather-invariant spatial pixels")
            channels.append(torch.from_numpy(np.frombuffer(pixels,dtype=np.uint8).copy()).reshape(768,1024).float().div(255))
    tensor=torch.stack(channels).contiguous();geometry=NativeStageGeometry(2)
    need(tensor.dtype==torch.float32 and tensor.device.type=="cpu" and not tensor.requires_grad and bool(torch.isfinite(tensor).all())
         and sum(1 for _ in iter_object_views(tensor,table,order,geometry=geometry))==len(table),"native instance/tensor mismatch")
    reader.verify(desc["head"])
    return NaturalWorldModelInput(conditions=tensor.unsqueeze(0),instance_table=deepcopy(table),appearance_regime=encode_season(regime["season"]["season"]),
        ecology_regime=encode_ecology(regime["regionalLandscapeType"]),geometry=geometry,identity=deepcopy(identity),
        provenance={"scope":"current_committed_world_conditions","tick":current[0],"stateVersion":current[1],"eventCursor":current[2],
          "snapshot":dict(descriptor_binding),"eventSha256":head_event["eventSha256"],"factHash":desc["factHash"],"release":from_ref(scope),
          "committedWeather":weather,"weatherFieldsEncoded":[],"executionQualificationGranted":False},consumed_bindings=reader.receipts)
