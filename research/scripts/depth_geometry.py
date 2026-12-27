"""Ablation: uncalibrated normals from DA2 relative inverse depth.

The positive inverse-depth offset and 60-degree field of view are assumptions,
not camera calibration. These normals are only a crease/region proposal signal.
"""
from common import OUT,ALL_NAMES,save_array,save_image,record
import numpy as np,cv2,time
for name in ALL_NAMES:
    start=time.perf_counter()
    d=np.load(OUT/"raw/dav2"/(name+".npz"))["depth"].astype("float32")
    h,w=d.shape
    low,high=np.percentile(d,[2,98])
    # Do not clip at percentile endpoints: a clipped depth ramp manufactures
    # a false change of slope near the floor/image border.
    disparity=np.maximum(.1,.5+(d-low)/(high-low+1e-8))
    disparity=cv2.GaussianBlur(disparity,(0,0),2)
    z=1/disparity
    yy,xx=np.mgrid[:h,:w].astype("float32")
    f=max(h,w)/(2*np.tan(np.pi/6))
    points=np.stack([(xx-w/2)*z/f,(yy-h/2)*z/f,z],axis=2)
    dy,dx=np.gradient(points,axis=(0,1))
    n=np.cross(dy,dx);n/=np.linalg.norm(n,axis=2,keepdims=True)+1e-8
    save_array("dav2-derived",name,normal=n,points=points,depth=z,mask=np.ones((h,w),bool))
    save_image("dav2-derived-normal",name,(n+1)*127.5)
    record(dict(event="postprocess",method="dav2-derived",image=name,seconds=time.perf_counter()-start,
                assumptions="2nd/98th inverse-depth percentiles mapped to 0.5/1.5 without clipping; 60 degree FOV; no metric calibration"))
