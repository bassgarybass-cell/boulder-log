"""Explicit segmentation ablations; never reads evaluation annotations."""
import argparse
import json
from common import *
from models import AutomaticSAM, add_vendor, WEIGHTS
import torch


def save_masks(folder, prefix, image, masks, metadata):
    h, w = image.shape[:2]
    array = np.array([m[2] for m in masks], np.uint8).reshape(-1, h, w)
    np.savez_compressed(folder / f"{prefix}.npz", masks=array,
                        scores=np.array([m[0] for m in masks]),
                        stability=np.array([m[1] for m in masks]))
    write_json(folder / f"{prefix}.json", {**metadata, "mask_count": len(masks)})
    overlay = image.copy()
    rng = np.random.default_rng(42)
    for _, _, mask in sorted(masks, key=lambda m: m[2].sum(), reverse=True):
        color = rng.integers(40, 255, 3)
        overlay[mask] = (image[mask] * .45 + color * .55).astype(np.uint8)
    save_rgb(folder / f"{prefix}-overlay.png", overlay)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["sam2", "efficient12", "efficient-tiles", "sam-strict"], required=True)
    parser.add_argument("--images", default="")
    parser.add_argument("--device", default="mps")
    args = parser.parse_args()
    torch.set_num_threads(6)
    torch.manual_seed(2026)
    if args.mode == "sam2":
        add_vendor("sam2")
        from sam2.build_sam import build_sam2
        from sam2.automatic_mask_generator import SAM2AutomaticMaskGenerator
        model = build_sam2("configs/sam2.1/sam2.1_hiera_t.yaml",
                           str(WEIGHTS / "sam2.1_hiera_tiny.pt"), device=args.device)
        generator = SAM2AutomaticMaskGenerator(model, points_per_side=24,
                     points_per_batch=16, pred_iou_thresh=.70,
                     stability_score_thresh=.85, min_mask_region_area=0)
        parameters = sum(p.numel() for p in model.parameters())
    else:
        model = (AutomaticSAM(args.device, grid=20, iou_threshold=.80, stability_threshold=.90)
                 if args.mode == "sam-strict" else AutomaticSAM(args.device, grid=12))
        parameters = model.parameters
    paths = sorted((ROOT / "results/inputs").glob("*.png"))
    if args.images:
        paths = [p for p in paths if p.stem in args.images.split(",")]
    for path in paths:
        folder = ROOT / "results" / path.stem
        if (folder / f"{args.mode}.npz").exists():
            continue
        image = read_rgb(path)
        h, w = image.shape[:2]
        with Timer(args.device) as timer:
            if args.mode == "sam2":
                results = generator.generate(image)
                masks = [(r["predicted_iou"], r["stability_score"], r["segmentation"])
                         for r in results if 100 < r["area"] < h * w * .95]
            elif args.mode in ["efficient12", "sam-strict"]:
                masks, _ = model(image)
            else:
                # Four overlapping tiles, same normalized layout for every image.
                masks = []
                for y0, y1 in [(0, round(h * .65)), (round(h * .35), h)]:
                    for x0, x1 in [(0, round(w * .65)), (round(w * .35), w)]:
                        found, _ = model(image[y0:y1, x0:x1])
                        for score, stability, mask in found:
                            # Reject masks truncated at internal crop boundaries.
                            if ((x0 > 0 and mask[:, :2].any()) or
                                (x1 < w and mask[:, -2:].any()) or
                                (y0 > 0 and mask[:2].any()) or
                                (y1 < h and mask[-2:].any())):
                                continue
                            whole = np.zeros((h, w), bool)
                            whole[y0:y1, x0:x1] = mask
                            if any((whole & q[2]).sum() / max(1, (whole | q[2]).sum()) > .82
                                   for q in masks):
                                continue
                            masks.append((score, stability, whole))
        save_masks(folder, args.mode, image, masks, {
            "mode": args.mode, "seconds": timer.seconds, "parameters": parameters,
            "device": args.device, "grid": 24 if args.mode == "sam2" else model.grid,
            "predicted_iou_threshold": .80 if args.mode == "sam-strict" else .70,
            "stability_threshold": .90 if args.mode == "sam-strict" else .85,
        })
        print(path.stem, args.mode, len(masks), round(timer.seconds, 3), flush=True)


if __name__ == "__main__":
    main()
