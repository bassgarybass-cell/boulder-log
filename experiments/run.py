"""Run the compact prototype on an arbitrary photo. No reference annotations."""
import argparse
import hashlib
import json
import subprocess
import torch
from common import *
from models import Detector, AutomaticSAM, retinex
from sam_variants import save_masks
from reconstruct import reconstruct


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("input", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--screenshot", action="store_true")
    parser.add_argument("--device", choices=["cpu", "mps"], default="cpu")
    args = parser.parse_args()
    torch.set_num_threads(6)
    torch.manual_seed(2026)
    base = args.output.resolve()
    if base == ROOT/"results":
        raise ValueError("Use a separate output directory to preserve the recorded experiment.")
    name = args.input.stem
    folder = base/name
    image = read_rgb(args.input)
    raw_shape = image.shape
    x0, y0, x1, y1 = screenshot_crop(image) if args.screenshot else (0, 0, image.shape[1], image.shape[0])
    image = resize_long(image[y0:y1, x0:x1], 768)
    save_rgb(base/"inputs"/f"{name}.png", image)
    normalized = retinex(image)
    save_rgb(folder/"retinex.png", normalized)
    if (ROOT/"research/ocr-bin").exists():
        ocr = subprocess.check_output([str(ROOT/"research/ocr-bin"), str(base/"inputs"/f"{name}.png")])
        (base/"ocr.json").write_bytes(ocr)
    for method in ["lsd", "elsed"]:
        detector = Detector(method, args.device)
        for variant, im in [("raw", image), ("retinex", normalized)]:
            lines, scores, seconds = detector(im)
            write_json(folder/f"{method}-{variant}.json", {
                "method":method, "variant":variant, "lines":lines.tolist(),
                "scores":scores.tolist(), "seconds":seconds, "device":detector.device})
            save_rgb(folder/f"{method}-{variant}.png", line_overlay(im, lines))
    sam = AutomaticSAM(args.device, grid=12)
    masks, seconds = sam(image)
    save_masks(folder, "efficient12", image, masks, {
        "seconds":seconds, "device":args.device, "grid":12, "parameters":sam.parameters})
    write_json(base/"inputs/manifest.json", [{
        "name":name, "source":str(args.input), "source_wh":[raw_shape[1],raw_shape[0]],
        "sha256":hashlib.sha256(args.input.read_bytes()).hexdigest(),
        "crop_xyxy":[x0,y0,x1,y1], "working_wh":[image.shape[1],image.shape[0]]}])
    reconstruct(name, base=base, profile="mobile", segmentation="efficient12")
    print("Wrote", folder, flush=True)


if __name__ == "__main__":
    main()
