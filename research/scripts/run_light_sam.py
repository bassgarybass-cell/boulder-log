"""Two lightweight official SAM implementations, identical disclosed box prompts."""
import argparse,json,sys,time,traceback
from common import OUT,ALL_NAMES,image,sync,record,save_array,save_image
import numpy as np,torch,cv2
p=argparse.ArgumentParser()
p.add_argument("method",choices=["efficientsam","mobilesam"])
args=p.parse_args()
torch.set_num_threads(6)
device="mps"
start=time.perf_counter()
if args.method=="efficientsam":
    sys.path.insert(0,str(OUT/"vendor/EfficientSAM"))
    from efficient_sam.efficient_sam import build_efficient_sam
    model=build_efficient_sam(192,3,str(OUT/"vendor/EfficientSAM/weights/efficient_sam_vitt.pt")).to(device).eval()
else:
    sys.path.insert(0,str(OUT/"vendor/MobileSAM"))
    from mobile_sam import sam_model_registry,SamPredictor
    model=sam_model_registry["vit_t"](checkpoint=str(OUT/"vendor/MobileSAM/weights/mobile_sam.pt")).to(device).eval()
    predictor=SamPredictor(model)
sync(device)
record(dict(event="load",method=args.method,device=device,seconds=time.perf_counter()-start))
prompts=json.loads((OUT/"prompts.json").read_text())
palette=np.array([[55,230,200],[255,180,35],[210,90,235]],dtype="uint8")
for name in ALL_NAMES:
    try:
        im=np.asarray(image(name));h,w=im.shape[:2]
        boxes=np.array([o["box"] for o in prompts[name]],np.float32)*[w,h,w,h]
        boxes=boxes.astype("float32")
        sync(device);start=time.perf_counter()
        with torch.inference_mode():
            if args.method=="efficientsam":
                x=torch.from_numpy(im.copy()).permute(2,0,1)[None].to(device).float()/255
                corners=torch.from_numpy(boxes.reshape(1,-1,2,2)).to(device)
                labels=torch.tensor([2,3],device=device)[None,None].expand(1,len(boxes),2)
                logits,scores=model(x,corners,labels)
                masks=logits[0]>0;scores=scores[0]
            else:
                predictor.set_image(im)
                transformed=predictor.transform.apply_boxes_torch(torch.from_numpy(boxes).to(device),im.shape[:2])
                masks,scores,_=predictor.predict_torch(None,None,boxes=transformed,multimask_output=True)
            scores=scores.cpu().numpy();masks=masks.cpu().numpy()
            selected=masks[np.arange(len(boxes)),scores.argmax(axis=1)]
        sync(device);elapsed=time.perf_counter()-start
        save_array(args.method,name,masks=selected,scores=scores,boxes=boxes)
        rgb=im.copy()
        for i,mask in enumerate(selected):
            rgb[mask]=(rgb[mask]*.5+palette[i%3]*.5).astype("uint8")
            contours,_=cv2.findContours(mask.astype("uint8"),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
            cv2.drawContours(rgb,contours,-1,tuple(int(v) for v in palette[i%3]),2)
            x,y,x2,y2=boxes[i].astype(int);cv2.rectangle(rgb,(x,y),(x2,y2),(255,255,255),1)
        save_image(args.method,name,rgb)
        record(dict(event="inference",method=args.method,image=name,device=device,seconds=elapsed,prompt_count=len(boxes),prompt_type="human boxes; no facets"))
    except Exception as e:
        traceback.print_exc()
        record(dict(event="error",method=args.method,image=name,error=repr(e)))
