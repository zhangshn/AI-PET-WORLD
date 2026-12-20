"""Additional train-only observations for the managed joint study. No launcher."""
import zlib
import numpy as np
import torch
from ai_painter.complete_world import spatial_joint_v1 as model, hd_joint_local as hd
from painter_b09_native_164 import TARGET, checked, read, need, digest


def prepare(pkg, channels, regimes, baseline, policy, samples, phase="cpu"):
    observers=read(policy["inputs"]["transfer"])["observations"]
    for row in observers:
        table=samples[row["sampleId"]]["objectInstanceTable"]
        matches=[item for item in table if item["objectId"]==row["objectId"]]
        need(len(matches)==1 and matches[0]["kind"]==row["kind"],"observer object")
    controls={"A":{}, "B":{}}
    inputs={"A":baseline,"controls":controls,"observers":observers}
    for row in pkg["variants"]:
        raw=zlib.decompress(checked(row["file"]).read_bytes())
        need(digest(raw)==row["digest"],"native condition identity")
        key=row["key"]
        if phase=="reload" and key!="original":
            continue
        args=(torch.from_numpy(np.frombuffer(raw,dtype=np.uint8).reshape(23,768,1024).copy()).float()/255,
              row["table"],channels,*regimes)
        if key=="original":
            inputs["B"]=model.native_inputs(*args)
            continue
        target="002" if key=="renumber" else key[-3:]
        if phase!="A":
            controls["B"][key]=model.native_inputs(*args,windows={target:hd.WINDOWS[target]})[target]
        if phase=="B":
            continue
        if key.startswith("remove"):
            # Reproduce the baseline's limitation. Never substitute a target-present image.
            try:
                hd.native_inputs(*args)
            except KeyError as error:
                need(error.args==(target,),"unexpected missing window")
                controls["A"][key]=None
            else:
                raise ValueError("baseline renderer changed")
        else:
            controls["A"][key]=hd.native_inputs(*args)[target]
    return inputs


def category(table, source, changed, fields, removed):
    original=source["objectInstanceTable"]
    need(original[1]["kind"]=="tree" and original[1]["blocksMovement"] and
         table==[original[0],dict(original[1],kind="rock"),*original[2:]],"category copy")
    need(not removed and not fields[0] and not fields[2] and not fields[3] and
         set(changed)=={"object_tree","object_rock"},"category geometry")


def transfer(inputs, samples, forward, metrics, save):
    for row in inputs["observers"]:
        sample=samples[row["sampleId"]]
        rgb,_=forward(sample)
        left,top,right,bottom=row["roi256"]
        err=np.abs(rgb.astype(np.float64)-sample["image"].numpy())
        name="held"+str(row["slot"])
        metrics[name]=float(err.mean())
        metrics[name+"ROI"]=float(err[:,top:bottom,left:right].mean())
        if save:
            save(name,rgb)


def compare_windows(g,inputs,arm,render,local,check,save,precision):
    out={}
    for key,window in inputs["controls"][arm].items():
        if window is None:
            out[key]={"status":"baseline_missing_instance"}
            continue
        check()
        with precision(next(g.parameters()).device):
            x=render(g,window)[0].cpu().numpy()
        target="002" if key=="renumber" else key[-3:]
        delta=np.abs(x.astype(np.float64)-local[target]).mean(axis=0)
        need(np.isfinite(delta).all() and (key!="renumber" or delta.max()<1/255),"native control")
        out[key]=dict(status="observed",mean=float(delta.mean()),peak=float(delta.max()),
                      over=int((delta>1/255).sum()),sha=digest(x.tobytes()))
        if save:
            save("native-"+key,x)
    return out
