"""Crop screenshot UI only, preserving image perspective and in-image labels."""
import hashlib
import json
import cv2
import numpy as np
from common import ROOT, NAMES, read_image, save_image, contact_sheet


def main():
    records = []
    for name in NAMES:
        path = ROOT / "tests/fixtures" / (name + (".jpg" if name.startswith("wall-") else ".png"))
        im = read_image(path)
        h, w = im.shape[:2]
        if name.startswith("wc-render"):
            # Find the contiguous bright embedded-image panel, excluding dark app UI.
            # Row mean remains high through dark holds/grey walls. A threshold
            # on the fraction of bright pixels would accidentally crop those.
            bright = im.mean(axis=(1,2)) > 75
            runs = []
            start = None
            for y, b in enumerate(bright.tolist()+[False]):
                if b and start is None:
                    start = y
                elif not b and start is not None:
                    runs.append((start, y))
                    start = None
            y0, y1 = max(runs, key=lambda x: x[1]-x[0])
            box = [0, y0, w, y1]
        else:
            box = [0, 0, w, h]
        x0, y0, x1, y1 = box
        crop = im[y0:y1, x0:x1]
        scale = min(1, 1024/max(crop.shape[:2]))
        crop = cv2.resize(crop, (round(crop.shape[1]*scale), round(crop.shape[0]*scale)), interpolation=cv2.INTER_AREA)
        dest = ROOT / "results/inputs" / f"{name}.png"
        save_image(dest, crop)
        excluded=np.zeros(crop.shape[:2],np.uint8)
        badge_circles=[]
        if name.startswith("wc-render"):
            # Rounded screenshot counter overlays are UI, not scene geometry.
            # Detect their rounded ends; no image-specific badge coordinates.
            ch,cw=crop.shape[:2]
            rx=int(cw*.85)
            roi=cv2.cvtColor(crop[:int(ch*.12),rx:],cv2.COLOR_RGB2GRAY)
            circles=cv2.HoughCircles(roi,cv2.HOUGH_GRADIENT,1,20,param1=80,
                                    param2=18,minRadius=8,maxRadius=30)
            if circles is not None:
                for x,y,r in circles.reshape(-1,3):
                    if r>20:
                        center=(round(float(x))+rx,round(float(y)))
                        cv2.circle(excluded,center,round(float(r))+3,255,-1)
                        badge_circles.append([*center,float(r)])
        save_image(ROOT/"results/inputs"/f"{name}-exclude.png",np.repeat(excluded[...,None],3,-1))
        records.append(dict(name=name, source=str(path.relative_to(ROOT)),
                            source_sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                            source_size=[w,h], crop_xyxy=box, output_size=[crop.shape[1],crop.shape[0]],
                            scale=scale, crop_method="bright embedded panel" if name.startswith("wc") else "full image",
                            excluded_ui_circles=badge_circles))
        print(name, box, crop.shape, flush=True)
    (ROOT/"results/inputs/manifest.json").write_text(json.dumps(records, indent=2))
    contact_sheet([(n,ROOT/"results/inputs"/f"{n}.png") for n in NAMES],
                  ROOT/"results/inputs/contact-sheet.png", columns=4, title="Seven actual inputs; screenshot UI cropped")


if __name__ == "__main__":
    main()
