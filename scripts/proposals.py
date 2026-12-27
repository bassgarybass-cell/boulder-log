"""Small-model alternative to SAM: geometry residuals and chromatic regions.

No fixture coordinates, annotations, prescribed face count or object colours.
Appearance proposes boundaries; reconstructed geometry still accepts/rejects them.
"""
import argparse
import json
import time
import cv2
import numpy as np
from scipy import ndimage
from common import ROOT, NAMES, read_image, save_image, unit
from geometry import split_normals, angle, components


def generate(rgb, normals):
    h,w=rgb.shape[:2]
    normals=unit(cv2.GaussianBlur(normals,(5,5),1))
    # Dominant connected surfaces supply local background directions.
    large=split_normals(normals,np.ones((h,w),bool),max_modes=12,
                        target_degrees=10,min_area=int(h*w*.04))
    labels=np.zeros((h,w),np.int16)
    centers=[np.array([0.,0.,-1.])]
    for i,r in enumerate(large,1):
        labels[r]=i
        centers.append(unit(np.median(normals[r],axis=0)))
    if large:
        nearest=ndimage.distance_transform_edt(labels==0,return_distances=False,return_indices=True)
        background=np.array(centers)[labels[tuple(nearest)]]
        residual=angle(normals,background)
    else:
        residual=angle(normals,unit(np.median(normals.reshape(-1,3),axis=0)))
    hsv=cv2.cvtColor(rgb,cv2.COLOR_RGB2HSV)
    masks=[]
    minimum=max(60,int(h*w*.001))
    def add(binary):
        binary=cv2.morphologyEx(binary.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
        for r in components(binary,minimum):
            filled=ndimage.binary_fill_holes(r)
            if filled.sum()<h*w*.25:
                distance=ndimage.distance_transform_edt(filled)
                seeds,count=ndimage.label(distance>max(3,distance.max()*.24))
                sizes=np.bincount(seeds.ravel())
                kept=[i for i in range(1,count+1) if sizes[i]>.12*filled.sum()]
                if len(kept)>1:
                    seed_labels=np.zeros_like(seeds)
                    for i in kept:
                        seed_labels[seeds==i]=i
                    nearest=ndimage.distance_transform_edt(seed_labels==0,
                        return_distances=False,return_indices=True)
                    partition=seed_labels[tuple(nearest)]
                    masks.extend((partition==i)&filled for i in kept)
                else:
                    masks.append(filled)
    # Overlapping thresholds keep both shallow and pronounced volumes available.
    for threshold in (12,20,30):
        foreground=residual>threshold
        add(foreground)
        add(foreground&(hsv[...,1]<70))
    # Hue windows overlap so an arbitrary bin boundary does not cut an object.
    for hue in range(0,180,15):
        delta=np.abs(hsv[...,0].astype(float)-hue)
        delta=np.minimum(delta,180-delta)
        add((delta<14)&(hsv[...,1]>65)&(hsv[...,2]>45))
    # Avoid duplicate proposals; geometric object selection handles nesting.
    unique=[]
    for r in sorted(masks,key=lambda m:-m.sum()):
        if not any((r&q).sum()/(r|q).sum()>.9 for q in unique):
            unique.append(r)
    return np.array(unique,dtype=bool),residual


def main():
    p=argparse.ArgumentParser()
    p.add_argument("--model",default="moge-small")
    p.add_argument("--names",nargs="+",default=NAMES)
    p.add_argument("--work-size",type=int,default=1024)
    a=p.parse_args()
    tag="geometry-"+a.model
    out=ROOT/"results/raw"/tag
    vis=ROOT/"results/predictions"/tag
    out.mkdir(parents=True,exist_ok=True)
    vis.mkdir(parents=True,exist_ok=True)
    times=[]
    for name in a.names:
        rgb=read_image(ROOT/"results/inputs"/f"{name}.png")
        data=np.load(ROOT/"results/raw"/a.model/f"{name}.npz")
        t=time.perf_counter()
        h,w=rgb.shape[:2]
        scale=min(1,a.work_size/max(h,w))
        sw,sh=round(w*scale),round(h*scale)
        work=cv2.resize(rgb,(sw,sh),interpolation=cv2.INTER_AREA)
        n=unit(cv2.resize(data["normal"],(sw,sh)))
        masks,residual=generate(work,n)
        if scale<1:
            masks=np.array([cv2.resize(m.astype(np.uint8),(w,h),interpolation=cv2.INTER_NEAREST).astype(bool) for m in masks])
            residual=cv2.resize(residual,(w,h))
        elapsed=time.perf_counter()-t
        np.savez_compressed(out/f"{name}.npz",masks=masks)
        display=rgb.astype(float)*.45
        rng=np.random.default_rng(23)
        for m in masks:
            display[m]=rgb[m]*.4+rng.integers(60,255,3)*.6
        save_image(vis/f"{name}-masks.png",display)
        save_image(vis/f"{name}-residual.png",cv2.applyColorMap(
            np.uint8(np.clip(residual/60,0,1)*255),cv2.COLORMAP_TURBO)[...,::-1])
        times.append(dict(name=name,seconds=elapsed,masks=len(masks),work_size=a.work_size))
        print(name,len(masks),round(elapsed,3),flush=True)
    (vis/"timings.json").write_text(json.dumps(times,indent=2))


if __name__=="__main__":
    main()
