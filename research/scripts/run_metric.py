"""Official Metric3D-v2 small, with two CUDA allocation defaults made portable."""
import sys, time, math, traceback
from common import OUT, ALL_NAMES, image, sync, record, save_array, save_image
from run_geometry import depth_vis
import cv2
import numpy as np
import torch
import torch.nn.functional as F
sys.path.insert(0,str(OUT/"vendor/Metric3D"))
from mono.model.decode_heads.RAFTDepthNormalDPTDecoder5 import RAFTDepthNormalDPT5

device="mps"
def get_bins(self,bins_num):
    return torch.linspace(math.log(self.min_val),math.log(self.max_val),bins_num,device=next(self.parameters()).device).exp()
original_mesh=RAFTDepthNormalDPT5.create_mesh_grid
def create_mesh(self,height,width,batch,device=None,set_buffer=True):
    return original_mesh(self,height,width,batch,device=next(self.parameters()).device,set_buffer=set_buffer)
RAFTDepthNormalDPT5.get_bins=get_bins
RAFTDepthNormalDPT5.create_mesh_grid=create_mesh
torch.set_num_threads(6)
start=time.perf_counter()
model=torch.hub.load(str(OUT/"vendor/Metric3D"),"metric3d_vit_small",source="local",pretrain=True).to(device).eval()
sync(device)
record(dict(event="load",method="metric3d",device=device,seconds=time.perf_counter()-start))
for name in ALL_NAMES:
    try:
        im=np.asarray(image(name));h,w=im.shape[:2]
        scale=min(616/h,1064/w);rh,rw=int(h*scale),int(w*scale)
        top,left=(616-rh)//2,(1064-rw)//2
        a=cv2.resize(im,(rw,rh))
        a=cv2.copyMakeBorder(a,top,616-rh-top,left,1064-rw-left,cv2.BORDER_CONSTANT,value=(123.675,116.28,103.53))
        x=torch.from_numpy(a.transpose(2,0,1).copy()).float()
        x=((x-torch.tensor([123.675,116.28,103.53])[:,None,None])/torch.tensor([58.395,57.12,57.375])[:,None,None])[None].to(device)
        sync(device);start=time.perf_counter()
        with torch.inference_mode(): dep,conf,output=model.inference({"input":x})
        dep=F.interpolate(dep.reshape(1,1,616,1064)[:,:,top:top+rh,left:left+rw],(h,w),mode="bilinear",align_corners=False)[0,0].cpu().numpy()
        n=output["prediction_normal"][:,:3,top:top+rh,left:left+rw]
        n=F.interpolate(n,(h,w),mode="bilinear",align_corners=False)[0].permute(1,2,0).cpu().numpy()
        n/=np.linalg.norm(n,axis=2,keepdims=True)+1e-8
        sync(device);elapsed=time.perf_counter()-start
        save_array("metric3d",name,depth=dep,normal=n)
        save_image("metric3d-depth",name,depth_vis(dep))
        save_image("metric3d-normal",name,(n+1)*127.5)
        record(dict(event="inference",method="metric3d",image=name,seconds=elapsed,device=device,depth_units="canonical; camera focal unknown"))
    except Exception as e:
        traceback.print_exc()
        record(dict(event="error",method="metric3d",image=name,error=repr(e)))
