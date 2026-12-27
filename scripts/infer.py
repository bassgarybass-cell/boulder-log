"""Real pretrained inference. No annotations, traced faces or per-image prompts."""
import argparse
import gc
import hashlib
import json
import sys
import time
from pathlib import Path
from common import ROOT, NAMES, read_image, save_image, normal_rgb, depth_rgb, point_normals
import cv2
import numpy as np
import torch

sys.path[:0] = [str(ROOT/"sources/MoGe"), str(ROOT/"sources/utils3d-moge"),
                str(ROOT/"sources/Depth-Anything-V2"), str(ROOT/"sources/sam2"),
                str(ROOT/"sources/Depth-Anything-3/src")]


def synchronize(device):
    if device == "mps":
        torch.mps.synchronize()
    elif device.startswith("cuda"):
        torch.cuda.synchronize()


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", choices=["moge-small", "moge-large", "da2-small", "da3-small", "sam2"], required=True)
    p.add_argument("--device", default="mps" if torch.backends.mps.is_available() else "cpu")
    p.add_argument("--names", nargs="+", default=NAMES)
    p.add_argument("--tokens", type=int, default=2500)
    p.add_argument("--tag", default="")
    p.add_argument("--input-dir", type=Path, default=ROOT/"results/inputs")
    p.add_argument("--force", action="store_true")
    p.add_argument("--sam-grid",type=int,default=32)
    p.add_argument("--sam-iou",type=float,default=.65)
    p.add_argument("--sam-stability",type=float,default=.85)
    a = p.parse_args()
    torch.set_num_threads(8)
    torch.manual_seed(23)
    model_tag = a.model + a.tag
    out_dir = ROOT/"results/raw"/model_tag
    out_dir.mkdir(parents=True, exist_ok=True)
    vis_dir = ROOT/"results/predictions"/model_tag
    vis_dir.mkdir(parents=True, exist_ok=True)
    t0 = time.perf_counter()
    if a.model.startswith("moge"):
        from moge.model.v2 import MoGeModel
        kind = "vits" if a.model == "moge-small" else "vitl"
        checkpoint = ROOT/".cache/models"/f"moge-2-{kind}-normal.pt"
        model = MoGeModel.from_pretrained(checkpoint).to(a.device).eval()
    elif a.model == "da2-small":
        from depth_anything_v2.dpt import DepthAnythingV2
        checkpoint = ROOT/".cache/models/depth_anything_v2_vits.pth"
        model = DepthAnythingV2(encoder="vits", features=64, out_channels=[48,96,192,384])
        model.load_state_dict(torch.load(checkpoint, map_location="cpu", weights_only=True))
        model = model.to(a.device).eval()
    elif a.model == "da3-small":
        from depth_anything_3.cfg import create_object, load_config
        from depth_anything_3.utils.io.input_processor import InputProcessor
        from safetensors.torch import load_file
        checkpoint = ROOT/".cache/models/da3-small/model.safetensors"
        cfg = load_config(str(ROOT/"sources/Depth-Anything-3/src/depth_anything_3/configs/da3-small.yaml"))
        model = create_object(cfg)
        state = load_file(checkpoint)
        state = {key.removeprefix("model."):v for key,v in state.items()}
        # Safetensors saves this shared LayerNorm once. Expand aliases only
        # after checking actual parameter identity; retain strict loading.
        layers=model.head.scratch.output_conv2_aux
        for i in range(1,len(layers)):
            assert layers[i][2] is layers[0][2]
            for suffix in ("weight","bias"):
                state[f"head.scratch.output_conv2_aux.{i}.2.{suffix}"]=state[f"head.scratch.output_conv2_aux.0.2.{suffix}"]
        model.load_state_dict(state,strict=True)
        model = model.to(a.device).eval()
        processor = InputProcessor()
    else:
        from sam2.build_sam import build_sam2
        from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
        checkpoint = ROOT/".cache/models/sam2.1_hiera_tiny.pt"
        model = build_sam2("configs/sam2.1/sam2.1_hiera_t.yaml", str(checkpoint), device=a.device)
        generator = SAM2AutomaticMaskGenerator(model, points_per_side=a.sam_grid, points_per_batch=32,
                    pred_iou_thresh=a.sam_iou, stability_score_thresh=a.sam_stability,
                    min_mask_region_area=0, crop_n_layers=0)
    synchronize(a.device)
    load_seconds = time.perf_counter()-t0
    metadata = dict(model=a.model, tag=model_tag, device=a.device, torch=torch.__version__,
                    parameters=sum(x.numel() for x in model.parameters()), checkpoint_bytes=checkpoint.stat().st_size,
                    checkpoint_sha256=hashlib.sha256(checkpoint.read_bytes()).hexdigest(),
                    load_seconds=load_seconds, tokens=a.tokens if a.model.startswith("moge") else None,
                    runs=[])
    if a.model=="sam2":
        metadata["sam_parameters"]={"grid":a.sam_grid,"iou":a.sam_iou,"stability":a.sam_stability}
    if (out_dir/"timings.json").exists() and not a.force:
        metadata["runs"] = json.loads((out_dir/"timings.json").read_text())["runs"]
    print("Loaded", a.model, metadata["parameters"], f"{load_seconds:.2f}s", flush=True)
    for name in a.names:
        dest = out_dir/f"{name}.npz"
        if dest.exists() and not a.force:
            print("Cached", name, flush=True)
            continue
        rgb = read_image(a.input_dir/f"{name}.png")
        h,w = rgb.shape[:2]
        synchronize(a.device)
        start = time.perf_counter()
        with torch.inference_mode():
            if a.model.startswith("moge"):
                x = torch.tensor(rgb/255, dtype=torch.float32, device=a.device).permute(2,0,1)
                out = model.infer(x, num_tokens=a.tokens, use_fp16=False, apply_mask=False)
                result = {k:v.detach().cpu().numpy() for k,v in out.items()}
            elif a.model == "da2-small":
                inverse = model.infer_image(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), input_size=518)
                # Relative disparity has unknown affine calibration. This proxy is
                # explicitly NOT metric depth; used only as a comparative baseline.
                lo,hi = np.percentile(inverse, [2,98])
                depth = 1/(.15 + np.clip((inverse-lo)/max(hi-lo,1e-6),0,None))
                fx = fy = max(h,w)*.866
                yy,xx = np.mgrid[:h,:w]
                points = np.stack([(xx-w/2)*depth/fx,(yy-h/2)*depth/fy,depth],-1).astype(np.float32)
                result = dict(inverse_depth=inverse, depth=depth.astype(np.float32), points=points,
                              normal=point_normals(points), mask=np.ones((h,w),bool),
                              intrinsics=np.array([[fx/w,0,.5],[0,fy/h,.5],[0,0,1]],np.float32))
            elif a.model == "da3-small":
                tensor,_,_ = processor([rgb],process_res=756,sequential=True)
                x=tensor[None].to(a.device)
                raw=model(x)
                native=raw["depth"][0,0].float().cpu().numpy()
                kh,kw=native.shape
                kin=raw["intrinsics"][0,0].float().cpu().numpy()
                kin[0]/=kw
                kin[1]/=kh
                depth=cv2.resize(native,(w,h),interpolation=cv2.INTER_LINEAR)
                yy,xx=np.mgrid[:h,:w]
                points=np.stack([((xx+.5)/w-kin[0,2])*depth/kin[0,0],
                                 ((yy+.5)/h-kin[1,2])*depth/kin[1,1],depth],-1).astype(np.float32)
                result=dict(depth=depth,points=points,normal=point_normals(points),
                            mask=np.isfinite(depth)&(depth>0),intrinsics=kin)
            else:
                anns = generator.generate(rgb)
                result = dict(masks=np.stack([x["segmentation"] for x in anns]) if anns else np.zeros((0,h,w),bool),
                              iou=np.array([x["predicted_iou"] for x in anns]),
                              stability=np.array([x["stability_score"] for x in anns]),
                              boxes=np.array([x["bbox"] for x in anns]))
        synchronize(a.device)
        seconds = time.perf_counter()-start
        np.savez_compressed(dest, **result)
        if "normal" in result:
            save_image(vis_dir/f"{name}-normal.png", normal_rgb(result["normal"]))
            save_image(vis_dir/f"{name}-depth.png", depth_rgb(result["depth"]))
            if a.model.startswith("moge"):
                save_image(vis_dir/f"{name}-depth-normal.png", normal_rgb(point_normals(result["points"])))
        else:
            overlay = rgb.copy().astype(float)*.5
            rng = np.random.default_rng(23)
            for mask in sorted(result["masks"],key=lambda m:-m.sum()):
                color = rng.integers(50,256,3)
                overlay[mask] = rgb[mask]*.4+color*.6
            save_image(vis_dir/f"{name}-masks.png", overlay)
        row = dict(name=name, seconds=seconds, width=w, height=h,
                   finite_fraction=float(np.isfinite(result["normal"]).all(-1).mean()) if "normal" in result else None,
                   masks=len(result["masks"]) if "masks" in result else None)
        metadata["runs"] = [r for r in metadata["runs"] if r["name"] != name]+[row]
        (out_dir/"timings.json").write_text(json.dumps(metadata,indent=2))
        print(json.dumps(row),flush=True)
        del result
        gc.collect()
        if a.device == "mps":
            torch.mps.empty_cache()
    (vis_dir/"timings.json").write_text(json.dumps(metadata,indent=2))


if __name__ == "__main__":
    main()
