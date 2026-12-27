import argparse,json,time,traceback
from common import OUT,ALL_NAMES,image,sync,record,save_array,save_image,revision
import numpy as np,torch,cv2
from transformers import Sam2Model,Sam2Processor,SamModel,SamProcessor

p=argparse.ArgumentParser()
p.add_argument("method",choices=["sam2","slimsam"])
args=p.parse_args()
torch.set_num_threads(6)
device="mps"
start=time.perf_counter()
if args.method=="sam2":
    model_id="facebook/sam2.1-hiera-tiny"
    processor=Sam2Processor.from_pretrained(model_id,revision=revision(model_id))
    model=Sam2Model.from_pretrained(model_id,revision=revision(model_id)).to(device).eval()
else:
    model_id="Zigeng/SlimSAM-uniform-77"
    processor=SamProcessor.from_pretrained(model_id,revision=revision(model_id))
    model=SamModel.from_pretrained(model_id,revision=revision(model_id)).to(device).eval()
sync(device)
record(dict(event="load",method=args.method,model=model_id,device=device,seconds=time.perf_counter()-start))
prompts=json.loads((OUT/"prompts.json").read_text())
palette=np.array([[55,230,200],[255,180,35],[210,90,235]],dtype="uint8")
for name in ALL_NAMES:
    try:
        im=image(name)
        boxes=[[v*np.array([im.width,im.height,im.width,im.height])[i] for i,v in enumerate(obj["box"])] for obj in prompts[name]]
        inp=processor(images=im,input_boxes=[boxes],return_tensors="pt")
        for key,value in inp.items():
            if isinstance(value,torch.Tensor) and value.dtype==torch.float64:inp[key]=value.float()
        inp=inp.to(device)
        sync(device);start=time.perf_counter()
        with torch.inference_mode(): out=model(**inp,multimask_output=True)
        if args.method=="sam2":
            masks=processor.post_process_masks(out.pred_masks.cpu(),inp["original_sizes"].cpu())[0].numpy()
        else:
            masks=processor.image_processor.post_process_masks(out.pred_masks.cpu(),inp["original_sizes"].cpu(),inp["reshaped_input_sizes"].cpu())[0].numpy()
        scores=out.iou_scores[0].cpu().numpy()
        selected=masks[np.arange(len(boxes)),scores.argmax(axis=1)]
        sync(device);elapsed=time.perf_counter()-start
        save_array(args.method,name,masks=selected,scores=scores,boxes=np.array(boxes),all_masks=masks)
        rgb=np.asarray(im).copy()
        for i,mask in enumerate(selected):
            rgb[mask]=(rgb[mask]*.5+palette[i%len(palette)]*.5).astype("uint8")
            contours,_=cv2.findContours(mask.astype("uint8"),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
            cv2.drawContours(rgb,contours,-1,tuple(int(v) for v in palette[i%len(palette)]),2)
            x,y,x2,y2=np.array(boxes[i]).astype(int)
            cv2.rectangle(rgb,(x,y),(x2,y2),(255,255,255),1)
        save_image(args.method,name,rgb)
        record(dict(event="inference",method=args.method,image=name,device=device,seconds=elapsed,scores=scores.tolist(),prompt_count=len(boxes),prompt_type="human boxes; no facets"))
    except Exception as e:
        traceback.print_exc()
        record(dict(event="error",method=args.method,image=name,error=repr(e)))
