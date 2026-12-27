"""Run exported MoGe on Core ML and compare every image to PyTorch forward.

Calibration is the upstream NumPy focal/shift solver on a 64² subsample;
no PyTorch is required by calibration. PyTorch here is a conversion oracle.
"""
import json
import sys
import time
import hashlib
import cv2
import numpy as np
from common import ROOT,NAMES,read_image,save_image,normal_rgb,depth_rgb,unit
import coremltools as ct
import torch
sys.path[:0]=[str(ROOT/"sources/MoGe"),str(ROOT/"sources/utils3d-moge")]
from moge.model.v2 import MoGeModel
from moge.utils.geometry_numpy import solve_optimal_focal_shift,normalized_view_plane_uv_numpy
from geometry import angle

torch.set_num_threads(8)
package=ROOT/".cache/models/coreml/MoGeSmallForwardFP16.mlpackage"
t=time.perf_counter()
model=ct.models.MLModel(str(package),compute_units=ct.ComputeUnit.ALL)
load_seconds=time.perf_counter()-t
reference=MoGeModel.from_pretrained(ROOT/".cache/models/moge-2-vits-normal.pt").eval()
out=ROOT/"results/raw/moge-coreml"
vis=ROOT/"results/predictions/moge-coreml"
out.mkdir(parents=True,exist_ok=True)
vis.mkdir(parents=True,exist_ok=True)
rows=[]
for name in NAMES:
    rgb=read_image(ROOT/"results/inputs"/f"{name}.png")
    h,w=rgb.shape[:2]
    scale=448/max(h,w)
    rw,rh=round(w*scale),round(h*scale)
    x0,y0=(448-rw)//2,(448-rh)//2
    padded=np.zeros((448,448,3),np.uint8)+[124,116,104]
    padded=padded.astype(np.uint8)
    padded[y0:y0+rh,x0:x0+rw]=cv2.resize(rgb,(rw,rh),interpolation=cv2.INTER_AREA)
    tensor=np.transpose(padded.astype(np.float32)/255,(2,0,1))[None].copy()
    samples=[]
    for _ in range(4):
        t=time.perf_counter()
        raw=model.predict({"image":tensor})
        samples.append(time.perf_counter()-t)
    with torch.inference_mode():
        original=reference(torch.from_numpy(tensor),num_tokens=1024)
    normal_native=np.asarray(raw["normal"])[0].astype(np.float32)
    errors=angle(unit(normal_native),unit(original["normal"][0].numpy()))
    errors=errors[y0:y0+rh,x0:x0+rw]
    t=time.perf_counter()
    points_native=np.asarray(raw["points"])[0].astype(np.float32)
    valid=np.asarray(raw["mask"])[0]>.5
    content=np.zeros(valid.shape,bool)
    content[y0:y0+rh,x0:x0+rw]=True
    valid&=content
    uv=normalized_view_plane_uv_numpy(448,448)
    # Same sampling grid as the PyTorch inference helper.
    points_lr=points_native[::7,::7]
    uv_lr=uv[::7,::7]
    selected=valid[::7,::7]
    shift,focal=solve_optimal_focal_shift(uv_lr[selected],points_lr[selected])
    metric_scale=float(np.asarray(raw["metric_scale"]).item())
    native_depth=(points_native[...,2]+shift)*metric_scale
    depth=cv2.resize(native_depth[y0:y0+rh,x0:x0+rw],(w,h))
    normal=unit(cv2.resize(normal_native[y0:y0+rh,x0:x0+rw],(w,h)))
    intrinsic=np.array([[focal/np.sqrt(2)*448/rw,0,(224-x0)/rw],
                        [0,focal/np.sqrt(2)*448/rh,(224-y0)/rh],[0,0,1]],np.float32)
    yy,xx=np.mgrid[:h,:w]
    points=np.stack([((xx+.5)/w-intrinsic[0,2])*depth/intrinsic[0,0],
                     ((yy+.5)/h-intrinsic[1,2])*depth/intrinsic[1,1],depth],-1).astype(np.float32)
    mask=cv2.resize(valid[y0:y0+rh,x0:x0+rw].astype(np.uint8),(w,h),interpolation=cv2.INTER_NEAREST).astype(bool)&(depth>0)
    calibration=time.perf_counter()-t
    assert np.isfinite(normal).all() and np.isfinite(points).all()
    np.savez_compressed(out/f"{name}.npz",depth=depth,normal=normal,points=points,
                        mask=mask,intrinsics=intrinsic)
    save_image(vis/f"{name}-normal.png",normal_rgb(normal))
    save_image(vis/f"{name}-depth.png",depth_rgb(depth))
    rows.append(dict(name=name,seconds=float(np.median(samples[1:])),all_seconds=samples,
                     calibration_seconds=calibration,normal_error_mean_deg=float(errors.mean()),
                     normal_error_p95_deg=float(np.percentile(errors,95)),
                     finite_fraction=1.,content_size=[rw,rh]))
    print(rows[-1],flush=True)
checksum=hashlib.sha256()
for file in sorted(package.rglob("*")):
    if file.is_file():
        checksum.update(str(file.relative_to(package)).encode())
        checksum.update(file.read_bytes())
metadata=dict(model="MoGe Small Core ML FP16",package_bytes=sum(p.stat().st_size for p in package.rglob("*") if p.is_file()),
              package_tree_sha256=checksum.hexdigest(),compute_units="ALL; dispatch not profiled",
              device="Apple M5 Pro; not a phone",input_size=[448,448],tokens=1024,
              load_seconds=load_seconds,preprocessing="aspect-preserving letterbox",runs=rows)
(vis/"timings.json").write_text(json.dumps(metadata,indent=2))
