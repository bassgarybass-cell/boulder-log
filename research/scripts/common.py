"""Shared I/O; all experiments and caches stay in this worktree."""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "research"
os.environ.setdefault("HF_HOME", str(OUT / ".cache/huggingface"))
os.environ.setdefault("TORCH_HOME", str(OUT / ".cache/torch"))
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
os.environ.setdefault("MPLCONFIGDIR", str(OUT / ".cache/matplotlib"))
NAMES = ["yellow-real", "wall-banana", "wall-red-blue", *[f"wc-render-{i}" for i in range(1, 5)]]
ALL_NAMES = NAMES + ["yellow-detail"]

def fixture(name):
    return next((ROOT / "tests/fixtures").glob(name + ".*"))

def image(name, max_side=768):
    import numpy as np
    from PIL import Image, ImageOps
    im = ImageOps.exif_transpose(Image.open(fixture("yellow-real" if name == "yellow-detail" else name))).convert("RGB")
    if name == "yellow-detail":
        # A disclosed evaluation crop, not a face annotation or geometry input.
        w, h = im.size
        im = im.crop((round(.085*w), round(.54*h), round(.81*w), round(.79*h)))
    elif name.startswith("wc-render"):
        # Remove screenshot UI identically for every method: longest bright row band.
        rows = np.asarray(im).mean(axis=(1, 2)) > 90
        edges = np.diff(np.r_[False, rows, False].astype(int))
        runs = list(zip(np.where(edges == 1)[0], np.where(edges == -1)[0]))
        start, end = max(runs, key=lambda v: v[1]-v[0])
        im = im.crop((0, int(start), im.width, int(end)))
    im.thumbnail((max_side, max_side))
    return im

def sync(device):
    import torch
    if str(device) == "mps":
        torch.mps.synchronize()

def revision(repo):
    import json
    p = OUT / "sources" / repo.replace("/", "__") / "hf-metadata.json"
    return json.loads(p.read_text())["sha"]

def record(row):
    import json
    with (OUT / "runs.jsonl").open("a") as f:
        f.write(json.dumps(row) + "\n")
    print(row, flush=True)

def save_array(method, name, **arrays):
    import numpy as np
    p = OUT / "raw" / method
    p.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(p / f"{name}.npz", **arrays)

def save_image(method, name, arr):
    import numpy as np
    from PIL import Image
    p = OUT / "methods" / method
    p.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.asarray(arr).astype("uint8")).save(p / f"{name}.png")
