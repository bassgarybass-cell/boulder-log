import argparse, json, sys, time, traceback
from common import OUT, ALL_NAMES, image, sync, record, save_array, save_image, revision
import numpy as np
import torch
import torch.nn.functional as F
import cv2

def depth_vis(d):
    valid = np.isfinite(d)
    lo, hi = np.percentile(d[valid], [2, 98])
    v = np.clip((np.nan_to_num(d, posinf=hi)-lo)/(hi-lo+1e-6), 0, 1)
    return cv2.cvtColor(cv2.applyColorMap((v*255).astype("uint8"), cv2.COLORMAP_TURBO), cv2.COLOR_BGR2RGB)

def main():
    p = argparse.ArgumentParser()
    p.add_argument("method", choices=["dav2", "moge-s", "moge-l", "marigold"])
    p.add_argument("--device", default="mps")
    p.add_argument("--names", nargs="+", default=ALL_NAMES)
    p.add_argument("--side", type=int, default=768)
    args = p.parse_args()
    torch.set_num_threads(6)
    torch.manual_seed(42)
    device = args.device
    t0 = time.perf_counter()
    if args.method == "dav2":
        from transformers import AutoImageProcessor, AutoModelForDepthEstimation
        model_id = "depth-anything/Depth-Anything-V2-Small-hf"
        processor = AutoImageProcessor.from_pretrained(model_id,revision=revision(model_id))
        model = AutoModelForDepthEstimation.from_pretrained(model_id,revision=revision(model_id)).to(device).eval()
    elif args.method.startswith("moge"):
        sys.path.insert(0, str(OUT / "vendor/MoGe"))
        from moge.model.v2 import MoGeModel
        model_id = "Ruicheng/moge-2-vit" + ("s" if args.method == "moge-s" else "l") + "-normal"
        model = MoGeModel.from_pretrained(model_id,revision=revision(model_id)).to(device).eval()
    else:
        from diffusers import MarigoldNormalsPipeline
        model_id = "prs-eth/marigold-normals-v1-1"
        model = MarigoldNormalsPipeline.from_pretrained(model_id,revision=revision(model_id), variant="fp16", torch_dtype=torch.float16).to(device)
        model.set_progress_bar_config(disable=True)
    sync(device)
    record(dict(event="load", method=args.method, model=model_id, device=device, seconds=time.perf_counter()-t0))
    for name in args.names:
        im = image(name, args.side)
        save_image("input", name, np.asarray(im))
        try:
            sync(device)
            start = time.perf_counter()
            with torch.inference_mode():
                if args.method == "dav2":
                    inputs = processor(images=im, return_tensors="pt").to(device)
                    output = model(**inputs).predicted_depth
                    dep = F.interpolate(output[:,None], size=(im.height,im.width),mode="bicubic",align_corners=False)[0,0].cpu().numpy()
                    arrays = {"depth":dep}
                elif args.method.startswith("moge"):
                    x = torch.tensor(np.asarray(im).copy()/255, dtype=torch.float32, device=device).permute(2,0,1)
                    output = model.infer(x, num_tokens=1800, use_fp16=False)
                    arrays = {k:v.cpu().numpy() for k,v in output.items()}
                else:
                    output = model(im, num_inference_steps=4, ensemble_size=1, processing_resolution=768, generator=torch.Generator(device="cpu").manual_seed(42))
                    arrays = {"normal":output.prediction[0]}
            sync(device)
            elapsed = time.perf_counter()-start
            save_array(args.method, name, **arrays)
            if "depth" in arrays:
                save_image(args.method+"-depth", name, depth_vis(arrays["depth"]))
            if "normal" in arrays:
                save_image(args.method+"-normal", name, (np.clip(arrays["normal"],-1,1)+1)*127.5)
            record(dict(event="inference", method=args.method, image=name, device=device, seconds=elapsed, size=im.size, finite={k:float(np.isfinite(v).mean()) for k,v in arrays.items()}))
        except Exception as e:
            traceback.print_exc()
            record(dict(event="error", method=args.method, image=name, error=repr(e)))

if __name__ == "__main__":
    main()
