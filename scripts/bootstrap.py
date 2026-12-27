"""Fetch pinned public sources/checkpoints inside this worktree.

Run using the installed .venv after installing requirements-experiment.txt.
Weights are SHA-256 checked; source revisions are recorded, never silently moved.
"""
import argparse
import hashlib
import json
import subprocess
from pathlib import Path
from common import ROOT
from huggingface_hub import hf_hub_download

p=argparse.ArgumentParser()
p.add_argument("--mode",choices=["small","native","reference","all"],default="small")
a=p.parse_args()
sources=json.loads((ROOT/"research/source-versions.json").read_text())
needed={"small":["MoGe","utils3d-moge"],"native":[],
        "reference":["MoGe","utils3d-moge","sam2"],"all":list(sources)}[a.mode]
for name in needed:
    rec=sources[name]
    dest=ROOT/"sources"/name
    if not (dest/".git").exists():
        dest.mkdir(parents=True,exist_ok=True)
        subprocess.run(["git","init",str(dest)],check=True)
        subprocess.run(["git","-C",str(dest),"remote","add","origin",rec["origin"]],check=True)
        subprocess.run(["git","-C",str(dest),"fetch","--filter=blob:none","--depth=1","origin",rec["commit"]],check=True)
        if name=="Depth-Anything-3":
            subprocess.run(["git","-C",str(dest),"config","core.sparseCheckout","true"],check=True)
            info=dest/".git/info"
            info.mkdir(exist_ok=True)
            (info/"sparse-checkout").write_text("/src/\n/LICENSE\n/README.md\n")
        subprocess.run(["git","-C",str(dest),"checkout","--detach","FETCH_HEAD"],check=True)
    actual=subprocess.check_output(["git","-C",str(dest),"rev-parse","HEAD"],text=True).strip()
    if actual!=rec["commit"]:
        raise RuntimeError(f"Existing source revision differs: {name}. Preserve it; use a fresh checkout.")
models={
 "small":[("Ruicheng/moge-2-vits-normal","model.pt","moge-2-vits-normal.pt")],
 "reference":[("Ruicheng/moge-2-vitl-normal","model.pt","moge-2-vitl-normal.pt"),
              ("facebook/sam2.1-hiera-tiny","sam2.1_hiera_tiny.pt","sam2.1_hiera_tiny.pt")],
 "extra":[("depth-anything/Depth-Anything-V2-Small","depth_anything_v2_vits.pth","depth_anything_v2_vits.pth"),
          ("depth-anything/DA3-SMALL","model.safetensors","da3-small/model.safetensors")]}
selection=[]
if a.mode in ("small","all"):
    selection+=models["small"]
if a.mode in ("reference","all"):
    selection+=models["reference"]
if a.mode=="all":
    selection+=models["extra"]
metadata=json.loads((ROOT/"research/model-metadata.json").read_text())
for repo,filename,destname in selection:
    record=next(x for x in metadata if x["id"].lower()==repo.lower())
    f=next(x for x in record["files"] if x["rfilename"]==filename)
    dest=ROOT/".cache/models"/destname
    expected=f["lfs"]["sha256"]
    if not dest.exists() or hashlib.sha256(dest.read_bytes()).hexdigest()!=expected:
        path=Path(hf_hub_download(repo,filename,revision=record["sha"]))
        assert hashlib.sha256(path.read_bytes()).hexdigest()==expected
        dest.parent.mkdir(parents=True,exist_ok=True)
        import shutil
        shutil.copyfile(path,dest)
    print("Verified",destname,flush=True)
if a.mode in ("native","all"):
    subprocess.run([str(ROOT/".venv/bin/python"),str(ROOT/"scripts/download_coreml.py")],check=True)
