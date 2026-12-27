import argparse, sys, time, urllib.request, traceback
from common import OUT, ALL_NAMES, image, record, sync, save_array, save_image, revision
from run_classical import draw_lines
import cv2
import numpy as np
import torch

p=argparse.ArgumentParser()
p.add_argument("method",choices=["deeplsd","sold2"])
p.add_argument("--device",default="mps")
args=p.parse_args()
torch.set_num_threads(6)
device=args.device
start=time.perf_counter()
if args.method=="deeplsd":
    sys.path.insert(0,str(OUT/"vendor/DeepLSD"))
    from deeplsd.models.deeplsd_inference import DeepLSD
    path=OUT/"models/deeplsd_md.tar"
    path.parent.mkdir(parents=True,exist_ok=True)
    if not path.exists():
        urllib.request.urlretrieve("https://cvg-data.inf.ethz.ch/DeepLSD/deeplsd_md.tar",path)
    model=DeepLSD({"detect_lines":True,"line_detection_params":{"merge":True}}).to(device).eval()
    model.load_state_dict(torch.load(path,map_location="cpu",weights_only=False)["model"])
else:
    from kornia.feature import SOLD2
    from huggingface_hub import hf_hub_download
    path=hf_hub_download("kornia/sold2","sold2_wireframe.pth",revision=revision("kornia/sold2"))
    model=SOLD2(pretrained=False).to(device).eval()
    checkpoint=torch.load(path,map_location="cpu",weights_only=False)
    model.model.load_state_dict(model.adapt_state_dict(checkpoint["model_state_dict"]))
sync(device)
record(dict(event="load",method=args.method,seconds=time.perf_counter()-start,device=device))
for name in ALL_NAMES:
    try:
        rgb=np.asarray(image(name))
        gray=cv2.cvtColor(rgb,cv2.COLOR_RGB2GRAY)
        x=torch.from_numpy(gray.copy()).float()[None,None].to(device)/255.
        sync(device);start=time.perf_counter()
        with torch.inference_mode(): result=model({"image":x}) if args.method=="deeplsd" else model(x)
        sync(device);elapsed=time.perf_counter()-start
        lines=result["lines"][0] if args.method=="deeplsd" else result["line_segments"][0].cpu().numpy()[:,:,::-1]
        arrays={"lines":lines}
        if args.method=="deeplsd": arrays["distance"]=result["df"][0].cpu().numpy()
        save_array(args.method,name,**arrays)
        save_image(args.method,name,draw_lines(rgb,lines))
        record(dict(event="inference",method=args.method,image=name,seconds=elapsed,device=device,count=len(lines)))
    except Exception as e:
        traceback.print_exc()
        record(dict(event="error",method=args.method,image=name,error=repr(e)))
