"""Execute the published mobile Core ML package locally; no phone timing claim."""
import json
import time
import platform
from PIL import Image
import cv2
import numpy as np
from common import ROOT,NAMES,read_image,save_image,normal_rgb,depth_rgb,point_normals
import coremltools as ct

out=ROOT/"results/raw/da2-coreml"
vis=ROOT/"results/predictions/da2-coreml"
out.mkdir(parents=True,exist_ok=True)
vis.mkdir(parents=True,exist_ok=True)
package=ROOT/".cache/models/coreml/DepthAnythingV2SmallF16.mlpackage"
start=time.perf_counter()
model=ct.models.MLModel(str(package),compute_units=ct.ComputeUnit.ALL)
load=time.perf_counter()-start
spec=model.get_spec()
iw=spec.description.input[0].type.imageType.width
ih=spec.description.input[0].type.imageType.height
rows=[]
for name in NAMES:
    rgb=read_image(ROOT/"results/inputs"/f"{name}.png")
    h,w=rgb.shape[:2]
    scale=min(iw/w,ih/h)
    rw,rh=round(w*scale),round(h*scale)
    x0,y0=(iw-rw)//2,(ih-rh)//2
    padded=Image.new("RGB",(iw,ih),(124,116,104))
    padded.paste(Image.fromarray(rgb).resize((rw,rh),Image.Resampling.BICUBIC),(x0,y0))
    samples=[]
    for _ in range(4):
        t=time.perf_counter()
        result=model.predict({"image":padded})
        samples.append(time.perf_counter()-t)
    raw=np.asarray(result["depth"],dtype=np.float32)
    inverse=cv2.resize(raw[y0:y0+rh,x0:x0+rw],(w,h),interpolation=cv2.INTER_LINEAR)
    lo,hi=np.percentile(inverse,[2,98])
    depth=1/(.15+np.clip((inverse-lo)/max(hi-lo,1e-6),0,None))
    yy,xx=np.mgrid[:h,:w]
    f=max(h,w)*.866
    points=np.stack([(xx-w/2)*depth/f,(yy-h/2)*depth/f,depth],-1).astype(np.float32)
    normal=point_normals(points)
    np.savez_compressed(out/f"{name}.npz",depth=depth,normal=normal,points=points,
                        inverse_depth=inverse,mask=np.ones((h,w),bool),
                        intrinsics=np.array([[f/w,0,.5],[0,f/h,.5],[0,0,1]],np.float32))
    save_image(vis/f"{name}-normal.png",normal_rgb(normal))
    save_image(vis/f"{name}-depth.png",depth_rgb(depth))
    row=dict(name=name,seconds=float(np.median(samples[1:])),first_seconds=samples[0],
             all_seconds=samples,finite_fraction=float(np.isfinite(normal).all(-1).mean()),
             content_size=[rw,rh])
    rows.append(row)
    print(row,flush=True)
metadata=dict(model="Apple DA2 Small FP16",device=platform.machine(),
              compute_units="ALL (actual dispatch not profiled)",phone_measurement=False,
              package_bytes=sum(p.stat().st_size for p in package.rglob("*") if p.is_file()),
              input_size=[iw,ih],load_seconds=load,preprocessing="aspect-preserving letterbox",
              depth_calibration="uncalibrated inverse-depth proxy, same as PyTorch baseline",runs=rows)
(vis/"timings.json").write_text(json.dumps(metadata,indent=2))
