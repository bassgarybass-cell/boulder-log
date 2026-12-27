"""Uncalibrated homogeneous VP RANSAC; no Manhattan-world constraint is imposed."""
import json
from common import OUT,ALL_NAMES,image,save_image
import cv2,numpy as np
results=[]
for name in ALL_NAMES:
    rgb=np.asarray(image(name)).copy();h,w=rgb.shape[:2];scale=max(h,w)
    source="deeplsd" if (OUT/"raw/deeplsd"/(name+".npz")).exists() else "lsd"
    lines=np.load(OUT/"raw"/source/(name+".npz"))["lines"]
    length=np.linalg.norm(lines[:,1]-lines[:,0],axis=1)
    lines=lines[length>scale*.07]
    if len(lines)<4:continue
    centered=(lines-np.array([w/2,h/2]))/scale
    lh=np.cross(np.c_[centered[:,0],np.ones(len(lines))],np.c_[centered[:,1],np.ones(len(lines))])
    midpoint=centered.mean(axis=1);direction=centered[:,1]-centered[:,0]
    direction/=np.linalg.norm(direction,axis=1,keepdims=True)
    weights=np.linalg.norm(lines[:,1]-lines[:,0],axis=1)
    active=np.ones(len(lines),bool);rng=np.random.default_rng(42);groups=[]
    for _ in range(3):
        ids=np.where(active)[0]
        if len(ids)<4:break
        best=None;best_score=0
        for _ in range(400):
            i,j=rng.choice(ids,2,replace=False);v=np.cross(lh[i],lh[j])
            if np.linalg.norm(v)<1e-8:continue
            v/=np.linalg.norm(v)
            ray=v[:2]-midpoint*v[2];ray/=np.linalg.norm(ray,axis=1,keepdims=True)+1e-9
            deviation=np.degrees(np.arccos(np.clip(np.abs((direction*ray).sum(axis=1)),0,1)))
            good=active & (deviation<2.5)
            score=weights[good].sum()
            if score>best_score:best_score=score;best=(v,good)
        if best is None or best[1].sum()<4:break
        v,good=best;active[good]=False
        groups.append({"vp_homogeneous_centered":v.tolist(),"support_count":int(good.sum()),"weighted_support":float(best_score)})
        color=[(255,90,80),(30,220,240),(240,200,50)][len(groups)-1]
        for a,b in lines[good]:
            cv2.line(rgb,tuple(a.astype(int)),tuple(b.astype(int)),color,2,cv2.LINE_AA)
    results.append({"image":name,"method":source,"groups":groups,"warning":"These are image direction consensuses, not validated wall folds or calibrated 3D axes."})
    save_image("vanishing-points",name,rgb)
(OUT/"vanishing-points.json").write_text(json.dumps(results,indent=2))
