"""Fetch Apple's published package at the recorded revision."""
import json
import hashlib
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen
from common import ROOT
from huggingface_hub import hf_hub_download

record=json.loads((ROOT/"research/coreml-model-metadata.json").read_text())
base=ROOT/".cache/models/coreml"
def fetch(f):
    name=f["rfilename"]
    if "F16.mlpackage/" not in name:
        return
    path=hf_hub_download(record["id"],name,revision=record["sha"],local_dir=base)
    content=open(path,"rb").read()
    assert len(content)==f["size"]
    if f["lfs"]:
        assert hashlib.sha256(content).hexdigest()==f["lfs"]["sha256"]
    print(name,len(content),flush=True)
with ThreadPoolExecutor(max_workers=3) as pool:
    list(pool.map(fetch,record["files"]))
