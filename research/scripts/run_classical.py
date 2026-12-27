"""Untrained baselines; these are line/region proposals, not claimed geometry."""
import time
from common import ALL_NAMES, image, save_image, save_array, record
import cv2
import numpy as np
from skimage.segmentation import slic, mark_boundaries

def draw_lines(rgb, lines, min_length=18):
    out = (rgb.astype(float) * .64).astype("uint8")
    lines = np.asarray(lines).reshape(-1, 2, 2)
    for a, b in lines:
        if np.linalg.norm(a-b) >= min_length:
            cv2.line(out, tuple(np.round(a).astype(int)), tuple(np.round(b).astype(int)), (0,255,210), 1, cv2.LINE_AA)
    return out

if __name__ == "__main__":
    cv2.setNumThreads(6)
    for name in ALL_NAMES:
        rgb = np.asarray(image(name))
        save_image("input", name, rgb)
        gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
        for method in ["lsd", "edge-drawing", "slic", "chroma-lsd"]:
            start = time.perf_counter()
            if method == "slic":
                labels = slic(rgb, n_segments=250, compactness=12, start_label=1)
                vis = mark_boundaries(rgb, labels, color=(0,1,.8))*255
                save_array(method,name,labels=labels)
                count = int(labels.max())
            else:
                if method == "edge-drawing":
                    detector = cv2.ximgproc.createEdgeDrawing()
                    detector.detectEdges(gray)
                    lines = detector.detectLines()
                else:
                    source = gray
                    if method == "chroma-lsd":
                        # Log chromaticity cancels scalar illumination only. It also
                        # removes same-material crease shading, an intentional ablation.
                        log_rgb = np.log(rgb.astype(float)+10)
                        chroma = log_rgb - log_rgb.mean(axis=2,keepdims=True)
                        source = np.clip((chroma[:,:,0] + .6)*200,0,255).astype("uint8")
                    lines = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD).detect(source)[0]
                lines = np.asarray(lines).reshape(-1,2,2) if lines is not None else np.empty((0,2,2))
                vis = draw_lines(rgb,lines)
                save_array(method,name,lines=lines)
                count = len(lines)
            elapsed = time.perf_counter()-start
            save_image(method,name,vis)
            record(dict(event="inference",method=method,image=name,device="cpu",seconds=elapsed,size=(rgb.shape[1],rgb.shape[0]),count=count))
