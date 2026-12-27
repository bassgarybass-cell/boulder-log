"""Reference-only: combine geometry-supported SAM proposals with missed regions."""
import json
import numpy as np
from common import ROOT,NAMES,read_image,save_image
from reconstruct import object_candidates

out=ROOT/"results/raw/hybrid"
vis=ROOT/"results/predictions/hybrid"
out.mkdir(parents=True,exist_ok=True)
vis.mkdir(parents=True,exist_ok=True)
for name in NAMES:
    data=np.load(ROOT/"results/raw/moge-large"/f"{name}.npz")
    sam=np.load(ROOT/"results/raw/sam2"/f"{name}.npz")["masks"]
    recall=ROOT/"results/raw/sam2-recall"/f"{name}.npz"
    if recall.exists():
        sam=np.concatenate([sam,np.load(recall)["masks"]])
    first,_=object_candidates(sam,data["points"],data["normal"])
    geo=np.load(ROOT/"results/raw/geometry-moge-large"/f"{name}.npz")["masks"]
    second,_=object_candidates(geo,data["points"],data["normal"])
    masks=[m for m,_ in first]
    sources=["geometry_supported_sam"]*len(masks)
    for m,_ in second:
        if not any((m&q).sum()/min(m.sum(),q.sum())>.5 and q.sum()>.25*m.sum() for q in masks):
            masks.append(m)
            sources.append("geometry_and_chroma")
    np.savez_compressed(out/f"{name}.npz",masks=np.array(masks,dtype=bool))
    rgb=read_image(ROOT/"results/inputs"/f"{name}.png")
    display=rgb.astype(float)*.5
    rng=np.random.default_rng(23)
    for m in masks:
        display[m]=rgb[m]*.4+rng.integers(60,255,3)*.6
    save_image(vis/f"{name}-masks.png",display)
    (vis/f"{name}-sources.json").write_text(json.dumps(sources,indent=2))
    print(name,len(masks))
