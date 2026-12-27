"""Paths, input preparation and consistent visualization for Strategy B."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("HF_HOME", str(ROOT / ".cache/huggingface"))
os.environ.setdefault("TORCH_HOME", str(ROOT / ".cache/torch"))
os.environ.setdefault("MPLCONFIGDIR", str(ROOT / ".cache/matplotlib"))
os.environ.setdefault("XFORMERS_DISABLED", "1")
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
os.environ.setdefault("TMPDIR",str(ROOT/".cache/tmp"))
(ROOT/".cache/tmp").mkdir(parents=True,exist_ok=True)

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

NAMES = ["yellow-real", "wall-banana", "wall-red-blue",
         "wc-render-1", "wc-render-2", "wc-render-3", "wc-render-4"]


def unit(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-8)


def read_image(path):
    return np.array(Image.open(path).convert("RGB"))


def save_image(path, rgb):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8)).save(path)


def normal_rgb(normal):
    # Camera-space x right, y down, z toward scene. Display z facing camera as blue.
    n = normal.copy()
    n[..., 2] *= -1
    return np.clip((n + 1) * 127.5, 0, 255).astype(np.uint8)


def depth_rgb(depth):
    good = np.isfinite(depth) & (depth > 0)
    lo, hi = np.percentile(depth[good], [2, 98])
    a = np.clip((depth - lo) / max(hi-lo, 1e-6), 0, 1)
    a = np.nan_to_num(a, nan=0, posinf=1)
    rgb = cv2.cvtColor(cv2.applyColorMap((a*255).astype(np.uint8), cv2.COLORMAP_TURBO),
                       cv2.COLOR_BGR2RGB)
    rgb[~good] = 0
    return rgb


def contact_sheet(items, dest, columns=3, cell=(480, 480), title=None):
    """Each item is (label, array/path). Preserve aspect ratio and readable labels."""
    cw, ch = cell
    header = 45 if title else 0
    out = Image.new("RGB", (columns*cw, ((len(items)+columns-1)//columns)*(ch+36)+header), "#17191e")
    d = ImageDraw.Draw(out)
    try:
        font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 18)
    except OSError:
        font = ImageFont.load_default()
    if title:
        d.text((12, 12), title, fill="white", font=font)
    for i, (label, im) in enumerate(items):
        im = Image.open(im).convert("RGB") if isinstance(im, (str, Path)) else Image.fromarray(im.astype(np.uint8))
        scale=min((cw-12)/im.width,(ch-8)/im.height)
        im=im.resize((max(1,round(im.width*scale)),max(1,round(im.height*scale))),Image.Resampling.LANCZOS)
        x, y = (i % columns)*cw, (i//columns)*(ch+36)+header
        out.paste(im, (x+(cw-im.width)//2, y+36+(ch-im.height)//2))
        d.text((x+8, y+8), label, fill="white", font=font)
    Path(dest).parent.mkdir(parents=True, exist_ok=True)
    out.save(dest)


def point_normals(points):
    """Central differences in camera space; normals oriented towards camera."""
    p = cv2.GaussianBlur(points, (5, 5), 1.0)
    dx = np.gradient(p, axis=1)
    dy = np.gradient(p, axis=0)
    n = unit(np.cross(dx, dy))
    return np.where((n*points).sum(-1, keepdims=True)>0, -n, n).astype(np.float32)
