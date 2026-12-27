"""Image IO and visual evidence helpers shared by the Strategy C experiments."""
from pathlib import Path
import json
import os
import time
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault("MPLCONFIGDIR", str(ROOT / "research/cache/matplotlib"))
INPUT_NAMES = [
    "yellow-real.png", "wall-banana.jpg", "wall-red-blue.jpg",
    *[f"wc-render-{i}.png" for i in range(1, 5)],
]
CHARCOAL = (22, 24, 27)


def write_json(path, value):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(value, indent=2, allow_nan=False) + "\n")


def read_rgb(path):
    return np.array(Image.open(path).convert("RGB"))


def save_rgb(path, image):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(image, 0, 255).astype(np.uint8)).save(path)


def resize_long(image, size):
    h, w = image.shape[:2]
    scale = min(1., size / max(h, w))
    return cv2.resize(image, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)


def screenshot_crop(image):
    """Find the large light photo block between a dark app header and footer.

    This removes screenshot chrome only. No object/face coordinates are supplied.
    """
    h, w = image.shape[:2]
    if h < w * 1.8:
        return (0, 0, w, h)
    ui_color = np.median(image[:max(4, h // 50)], axis=(0, 1))
    matches_ui = np.max(np.abs(image.astype(float) - ui_color), axis=2) < 12
    # Use flat UI-color rows, not brightness: black volumes are valid content.
    content_rows = np.mean(matches_ui, axis=1) < .88
    edges = np.diff(np.r_[False, content_rows, False].astype(int))
    runs = list(zip(np.where(edges == 1)[0], np.where(edges == -1)[0]))
    candidates = [(a, b) for a, b in runs if b - a > h * .25 and .03 * h < a < .3 * h]
    if candidates:
        a, b = max(candidates, key=lambda x: x[1] - x[0])
        top_dark = np.mean(np.max(image[:a], axis=2) < 65)
        bottom_dark = np.mean(np.max(image[b:], axis=2) < 65)
        if top_dark > .65 and bottom_dark > .6:
            return (0, int(a), w, int(b))
    return (0, 0, w, h)


def font(size=16):
    for path in ["/System/Library/Fonts/Supplemental/Arial.ttf",
                 "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def contact_sheet(panels, path, columns=3, width=440, height=510):
    """panels: [(label, PIL image or RGB array), ...]. Preserve image aspect."""
    rows = (len(panels) + columns - 1) // columns
    sheet = Image.new("RGB", (columns * width, rows * height), CHARCOAL)
    draw = ImageDraw.Draw(sheet)
    for i, (label, image) in enumerate(panels):
        if isinstance(image, (str, Path)):
            image = Image.open(image).convert("RGB")
        elif isinstance(image, np.ndarray):
            image = Image.fromarray(image.astype(np.uint8))
        else:
            image = image.copy()
        image.thumbnail((width - 16, height - 50))
        x, y = (i % columns) * width, (i // columns) * height
        sheet.paste(image, (x + (width - image.width) // 2, y + 42))
        draw.text((x + 10, y + 10), label, fill=(238, 238, 238), font=font(15))
    sheet.save(path)


def line_overlay(image, lines, color=(40, 242, 216), thickness=1, scores=None):
    out = image.copy()
    for i, line in enumerate(np.asarray(lines).reshape(-1, 2, 2)):
        cv2.line(out, tuple(np.rint(line[0]).astype(int)), tuple(np.rint(line[1]).astype(int)),
                 color, thickness, cv2.LINE_AA)
    return out


def sync(device):
    if device == "mps":
        import torch
        torch.mps.synchronize()


class Timer:
    def __init__(self, device="cpu"):
        self.device = device

    def __enter__(self):
        sync(self.device)
        self.start = time.perf_counter()
        return self

    def __exit__(self, *_):
        sync(self.device)
        self.seconds = time.perf_counter() - self.start
