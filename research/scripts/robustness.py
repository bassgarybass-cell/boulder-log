"""Geometry sanity check: synthetic illumination changes must not become folds."""
import json,sys,time
from common import OUT,NAMES,image,save_image,save_array,record,sync
import cv2,numpy as np,torch
sys.path.insert(0,str(OUT/"vendor/MoGe"))
from moge.model.v2 import MoGeModel
from prototype import angle
torch.set_num_threads(6)
model=MoGeModel.from_pretrained("Ruicheng/moge-2-vits-normal").to("mps").eval()
rows=[]
for name in NAMES:
    im=np.asarray(image(name)).astype("float32")/255
    h,w=im.shape[:2];y,x=np.mgrid[:h,:w]
    signed=(x/w+.45*y/h-.7)
    factor=.55+.45/(1+np.exp(np.clip(-signed/.008,-50,50)))
    linear=np.where(im<=.04045,im/12.92,((im+.055)/1.055)**2.4)
    linear*=factor[:,:,None]
    changed=np.where(linear<=.0031308,linear*12.92,1.055*linear**(1/2.4)-.055)
    with torch.inference_mode():
        out=model.infer(torch.from_numpy(changed.copy()).permute(2,0,1).to("mps"),num_tokens=1800,use_fp16=False)
    n=out["normal"].cpu().numpy()
    original=np.load(OUT/"raw/moge-s"/(name+".npz"))
    valid=out["mask"].cpu().numpy() & original["mask"]
    a=angle(n,original["normal"])
    rows.append({"image":name,"median_normal_change_degrees":float(np.median(a[valid])),"p90_normal_change_degrees":float(np.percentile(a[valid],90)),
                 "fraction_above_10deg":float((a[valid]>10).mean())})
    save_image("shadow-perturbation",name,changed*255)
    save_image("shadow-normals",name,(n+1)*127.5)
    save_image("shadow-delta",name,cv2.cvtColor(cv2.applyColorMap(np.clip(a/30*255,0,255).astype("uint8"),cv2.COLORMAP_TURBO),cv2.COLOR_BGR2RGB))
(OUT/"robustness.json").write_text(json.dumps(rows,indent=2))
print(json.dumps(rows,indent=2))
