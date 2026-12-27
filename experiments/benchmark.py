"""Run detector × illumination ablations and automatic segmentation.

Outputs are cached per method/image with measured synchronized wall time.
Failures are recorded and re-raised; there is no silent model substitution.
"""
import argparse
import json
import platform
import traceback
from common import *
from models import Detector, ShadowFormer, AutomaticSAM, retinex
import torch


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--stage", choices=["shadow", "lines", "sam"], required=True)
    parser.add_argument("--methods", default="lsd,elsed,deeplsd,hawpv3,sold2")
    parser.add_argument("--variants", default="raw,retinex,shadowformer")
    parser.add_argument("--images", default="")
    parser.add_argument("--device", default="mps", choices=["cpu", "mps"])
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    torch.set_num_threads(6)
    torch.manual_seed(2026)
    paths = sorted((ROOT / "results/inputs").glob("*.png"))
    if args.images:
        names = args.images.split(",")
        paths = [p for p in paths if p.stem in names]
    base = ROOT / "results"
    if args.stage == "shadow":
        model = ShadowFormer(args.device)
        for path in paths:
            out = base / path.stem
            out.mkdir(exist_ok=True)
            if (out / "illumination.json").exists() and not args.force:
                continue
            raw = read_rgb(path)
            with Timer() as baseline:
                normalized = retinex(raw)
            restored, mask, seconds = model(raw)
            save_rgb(out / "retinex.png", normalized)
            save_rgb(out / "shadowformer.png", restored)
            save_rgb(out / "shadow-hint.png", mask * 255)
            write_json(out / "illumination.json", {
                "shadowformer_seconds": seconds, "retinex_seconds": baseline.seconds,
                "device": args.device, "shadowformer_parameters": model.parameters,
                "shadowformer_window": model.window, "mask": "automatic local luminance envelope; not ground truth",
                "mask_fraction": float(mask.mean()),
            })
            print(path.stem, "shadow", round(seconds, 3), flush=True)
    elif args.stage == "sam":
        model = AutomaticSAM(args.device)
        for path in paths:
            out = base / path.stem
            out.mkdir(exist_ok=True)
            if (out / "sam.npz").exists() and not args.force:
                continue
            image = read_rgb(path)
            masks, seconds = model(image)
            array = np.array([m[2] for m in masks], np.uint8)
            np.savez_compressed(out / "sam.npz", masks=array,
                                scores=np.array([m[0] for m in masks]),
                                stability=np.array([m[1] for m in masks]))
            write_json(out / "sam.json", {"seconds": seconds, "mask_count": len(masks),
                                          "parameters": model.parameters, "device": args.device,
                                          "grid": model.grid, "queries": model.grid ** 2,
                                          "predicted_iou_threshold": model.iou_threshold,
                                          "stability_threshold": model.stability_threshold})
            rng = np.random.default_rng(42)
            overlay = image.copy()
            for _, _, mask in sorted(masks, key=lambda m: m[2].sum(), reverse=True):
                color = rng.integers(40, 255, 3)
                overlay[mask] = (image[mask] * .45 + color * .55).astype(np.uint8)
            save_rgb(out / "sam-overlay.png", overlay)
            print(path.stem, "sam", len(masks), round(seconds, 3), flush=True)
    else:
        for method in args.methods.split(","):
            with Timer(args.device) as load_timer:
                detector = Detector(method, args.device)
            for path in paths:
                out = base / path.stem
                out.mkdir(exist_ok=True)
                for variant in args.variants.split(","):
                    file = out / f"{method}-{variant}.json"
                    if file.exists() and not args.force:
                        continue
                    image = read_rgb(path if variant == "raw" else out / f"{variant}.png")
                    try:
                        lines, scores, seconds = detector(image)
                    except Exception:
                        (out / f"{method}-{variant}-error.txt").write_text(traceback.format_exc())
                        raise
                    write_json(file, {"method": method, "variant": variant, "lines": lines.tolist(),
                                      "scores": scores.tolist(), "seconds": seconds, "device": detector.device,
                                      "parameters": detector.parameters, "load_seconds": load_timer.seconds,
                                      "input_wh": [image.shape[1], image.shape[0]]})
                    save_rgb(out / f"{method}-{variant}.png", line_overlay(image, lines))
                    print(path.stem, method, variant, len(lines), round(seconds, 3), flush=True)


if __name__ == "__main__":
    main()
