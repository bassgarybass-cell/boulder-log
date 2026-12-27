"""Thin adapters around unmodified, pinned upstream pretrained methods.

Coordinates returned by every detector are xy in the working input frame.
Only tensor/device plumbing is changed; no weights are trained or edited.
"""
import importlib.util
import os
import sys
from pathlib import Path
import cv2
import numpy as np
import torch
import torch.nn.functional as F
from common import ROOT, Timer, resize_long

os.environ.setdefault("TORCH_HOME", str(ROOT / "research/torch"))
os.environ.setdefault("TORCH_EXTENSIONS_DIR", str(ROOT / "research/build/torch_extensions"))
VENDOR = ROOT / "research/vendor"
WEIGHTS = ROOT / "research/models"


def add_vendor(name):
    sys.path.insert(0, str(VENDOR / name))


def gray_tensor(image, device):
    gray = cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)
    return torch.from_numpy(gray.copy()).float()[None, None].to(device) / 255


class Detector:
    def __init__(self, name, device="mps"):
        self.name, self.device = name, device
        self.parameters = 0
        self.model = None
        if name == "lsd":
            self.model = cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
            self.device = "cpu"
        elif name == "elsed":
            sys.path.insert(0, str(ROOT / "research/build/elsed"))
            import pyelsed
            self.model = pyelsed
            self.device = "cpu"
        elif name == "deeplsd":
            add_vendor("DeepLSD")
            from deeplsd.models.deeplsd_inference import DeepLSD
            self.model = DeepLSD({"detect_lines": True, "line_detection_params": {
                "merge": False, "filtering": "normal", "grad_thresh": 3, "grad_nfa": True}})
            checkpoint = torch.load(WEIGHTS / "deeplsd_md.tar", map_location="cpu", weights_only=False)
            self.model.load_state_dict(checkpoint["model"])
        elif name == "hawpv3":
            add_vendor("hawp")
            from hawp.fsl.config import cfg
            from hawp.ssl.models import MODELS
            config = cfg.clone()
            config.merge_from_file(str(VENDOR / "hawp/hawp/ssl/config/hawpv3.yaml"))
            config.MODEL.DEVICE = device
            self.model = MODELS["HAWP"](config, gray_scale=True)
            state = torch.load(WEIGHTS / "hawpv3-imagenet-03a84.pth", map_location="cpu", weights_only=True)
            self.model.load_state_dict(state)
        elif name == "sold2":
            from kornia.feature import SOLD2
            from kornia.feature.sold2.structures import DetectorCfg
            config = DetectorCfg()
            # Bound candidate pairs to 200^2 for the comparison. Reported.
            config.max_num_junctions = 200
            self.model = SOLD2(pretrained=False, config=config)
            state = torch.load(WEIGHTS / "sold2_wireframe.pth", map_location="cpu", weights_only=False)
            self.model.model.load_state_dict(self.model.adapt_state_dict(state["model_state_dict"]))
        else:
            raise ValueError(name)
        if isinstance(self.model, torch.nn.Module):
            self.parameters = sum(p.numel() for p in self.model.parameters())
            self.model.eval().to(device)

    @torch.inference_mode()
    def __call__(self, image):
        with Timer(self.device) as timer:
            if self.name == "lsd":
                detected = self.model.detect(cv2.cvtColor(image, cv2.COLOR_RGB2GRAY))[0]
                lines = np.empty((0, 2, 2)) if detected is None else detected.reshape(-1, 2, 2)
                scores = np.ones(len(lines))
            elif self.name == "elsed":
                lines, scores = self.model.detect(np.ascontiguousarray(cv2.cvtColor(image, cv2.COLOR_RGB2GRAY)))
                lines = lines.reshape(-1, 2, 2)
            elif self.name == "deeplsd":
                x = gray_tensor(image, self.device)
                h, w = image.shape[:2]
                x = F.pad(x, (0, (-w) % 16, 0, (-h) % 16), mode="replicate")
                out = self.model({"image": x})
                lines = out["lines"][0]
                scores = np.ones(len(lines))
            elif self.name == "hawpv3":
                h, w = image.shape[:2]
                x = gray_tensor(cv2.resize(image, (512, 512)), self.device)
                out, _ = self.model(x, [{"width": w, "height": h, "filename": ""}])
                scores = out["lines_score"].detach().cpu().numpy()
                lines = out["lines_pred"].detach().cpu().numpy().reshape(-1, 2, 2)
                keep = scores >= .05  # upstream recommended out-of-domain threshold
                lines, scores = lines[keep], scores[keep]
            elif self.name == "sold2":
                small = resize_long(image, 512)
                h, w = small.shape[:2]
                x = gray_tensor(small, self.device)
                x = F.pad(x, (0, (-w) % 64, 0, (-h) % 64), mode="replicate")
                out = self.model(x)
                # SOLD2 emits row,col; all other adapters emit x,y.
                lines = out["line_segments"][0].detach().cpu().numpy()[..., ::-1].copy()
                lines *= np.array([image.shape[1] / w, image.shape[0] / h])
                scores = np.ones(len(lines))
        lines = np.asarray(lines, np.float32).reshape(-1, 2, 2)
        h, w = image.shape[:2]
        good = np.all(np.isfinite(lines), axis=(1, 2))
        good &= np.all((lines[..., 0] >= 0) & (lines[..., 0] < w), axis=1)
        good &= np.all((lines[..., 1] >= 0) & (lines[..., 1] < h), axis=1)
        return lines[good], np.asarray(scores)[good], timer.seconds


def shadow_hint(image):
    """A deliberately simple *automatic* shadow mask, not a learned detector.

    Compare luminance to a local bright envelope and require low saturation.
    Real darker faces and darker materials can satisfy this too.
    """
    f = image.astype(np.float32) / 255
    lum = .2126 * f[..., 0] + .7152 * f[..., 1] + .0722 * f[..., 2]
    smooth = cv2.GaussianBlur(lum, (0, 0), 2.)
    radius = max(15, round(min(image.shape[:2]) * .08) | 1)
    bright = cv2.dilate(smooth, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (radius, radius)))
    sat = cv2.cvtColor(image, cv2.COLOR_RGB2HSV)[..., 1] / 255
    mask = ((bright - smooth > .10) & (smooth / (bright + .01) < .79) & (sat < .6)).astype(np.uint8)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    return mask


def retinex(image):
    """Model-free control: normalize a smooth luminance envelope, retain chroma."""
    f = image.astype(np.float32) / 255
    lum = cv2.cvtColor(f, cv2.COLOR_RGB2GRAY)
    envelope = cv2.GaussianBlur(lum, (0, 0), max(8, min(image.shape[:2]) * .035))
    gain = np.clip(np.median(envelope) / np.maximum(envelope, .05), .65, 2.0)
    return np.clip(f * gain[..., None] * 255, 0, 255).astype(np.uint8)


class ShadowFormer:
    def __init__(self, device="mps"):
        add_vendor("ShadowFormer")
        spec = importlib.util.spec_from_file_location("upstream_shadowformer", VENDOR / "ShadowFormer/model.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        state = torch.load(WEIGHTS / "shadowformer-istd-plus.pth", map_location="cpu", weights_only=False)
        state = state.get("state_dict", state)
        state = {k.removeprefix("module."): v for k, v in state.items()}
        # The released weights encode their trained window size in bias tables.
        bias = next(v for k, v in state.items() if k.endswith("relative_position_bias_table"))
        window = (int(round(np.sqrt(bias.shape[0]))) + 1) // 2
        self.window = window
        self.model = module.ShadowFormer(img_size=window * 32, embed_dim=32, win_size=window)
        self.model.load_state_dict(state)
        self.model.eval().to(device)
        self.device = device
        self.parameters = sum(p.numel() for p in self.model.parameters())

    @torch.inference_mode()
    def __call__(self, image):
        with Timer(self.device) as timer:
            small = resize_long(image, 640)
            mask = shadow_hint(small)
            h, w = small.shape[:2]
            x = torch.from_numpy(small.copy()).permute(2, 0, 1)[None].float().to(self.device) / 255
            m = torch.from_numpy(mask)[None, None].float().to(self.device)
            block = self.window * 8
            pad = (0, (-w) % block, 0, (-h) % block)
            x = F.pad(x, pad, mode="reflect")
            m = F.pad(m, pad, mode="reflect")
            out = self.model(x, m)[0, :, :h, :w].clamp(0, 1).permute(1, 2, 0).cpu().numpy()
            out = cv2.resize(out, (image.shape[1], image.shape[0]))
        return np.rint(out * 255).astype(np.uint8), cv2.resize(mask, (image.shape[1], image.shape[0]), interpolation=cv2.INTER_NEAREST), timer.seconds


class AutomaticSAM:
    def __init__(self, device="mps", grid=24, iou_threshold=.70, stability_threshold=.85):
        add_vendor("EfficientSAM")
        from efficient_sam.efficient_sam import build_efficient_sam
        self.model = build_efficient_sam(
            encoder_patch_embed_dim=192, encoder_num_heads=3,
            checkpoint=str(WEIGHTS / "efficient_sam_vitt.pt")).eval().to(device)
        self.device, self.grid = device, grid
        self.iou_threshold, self.stability_threshold = iou_threshold, stability_threshold
        self.parameters = sum(p.numel() for p in self.model.parameters())

    @torch.inference_mode()
    def __call__(self, image):
        h, w = image.shape[:2]
        candidates = []
        with Timer(self.device) as timer:
            x = torch.from_numpy(image.copy()).permute(2, 0, 1)[None].float().to(self.device) / 255
            embeddings = self.model.get_image_embeddings(x)
            yy, xx = np.meshgrid((np.arange(self.grid) + .5) * h / self.grid,
                                 (np.arange(self.grid) + .5) * w / self.grid, indexing="ij")
            points = np.stack([xx, yy], -1).reshape(-1, 2)
            # Small decoder batches bound memory; encoder is cached once.
            for start in range(0, len(points), 16):
                batch = torch.from_numpy(points[start:start + 16]).float().to(self.device)[None, :, None]
                labels = torch.ones(batch.shape[:3], dtype=torch.long, device=self.device)
                logits, scores = self.model.predict_masks(
                    embeddings, batch, labels, True, h, w, output_h=h, output_w=w)
                scores = scores[0].cpu().numpy()
                logits = logits[0].cpu().numpy()
                for i in range(len(scores)):
                    for j in range(scores.shape[1]):
                        score = float(scores[i, j])
                        if score < self.iou_threshold:
                            continue
                        a = logits[i, j]
                        mask = a > 0
                        area = mask.sum()
                        if not 100 < area < h * w * .95:
                            continue
                        stability = float((a > 1).sum() / max(1, (a > -1).sum()))
                        if stability < self.stability_threshold:
                            continue
                        candidates.append((score, stability, mask))
            # Mask IoU NMS, not bounding-box NMS: nested face/volume masks matter.
            candidates.sort(key=lambda item: item[0] * item[1], reverse=True)
            keep = []
            thumbnails = []
            for score, stability, mask in candidates:
                thumb = cv2.resize(mask.astype(np.uint8), (128, 128), interpolation=cv2.INTER_NEAREST).astype(bool)
                if any((thumb & other).sum() / max(1, (thumb | other).sum()) > .82 for other in thumbnails):
                    continue
                keep.append((score, stability, mask))
                thumbnails.append(thumb)
                if len(keep) >= 160:
                    break
        return keep, timer.seconds
