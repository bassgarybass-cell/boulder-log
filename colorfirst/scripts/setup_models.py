"""Prepare pinned, commercial-use small models. No writes outside this worktree.

python setup_models.py [--reuse ../strat-C] [--depth-cache ../research/research/models/browser/...]
Requires torch, onnx, onnxruntime, numpy (see requirements-models.txt).
"""
from pathlib import Path
import argparse
import hashlib
import importlib.util
import json
import shutil
import urllib.request
import numpy as np
import torch
from torch import nn
import onnx
import onnxruntime as ort

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/models"
CACHE = ROOT / ".colorfirst-cache"
REV = "f7d9d6258c0cd25d4f6eea882853565403d289be"
DEPTH_REV = "4472b7362082ad9968fee890ca0f1e5aca36b93d"
SHA = "56e9bae263977caa289ae49802987a67d4f00f376ae7e542176c8ae0a6cc2083"
DEPTH_SHA = {
    "model_fp16.onnx": "2df6223f206b5164e21f664ace61dabeb9bb6a49b8b5a3e00510b4807d0f5b04",
    "model_quantized.onnx": "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d",
}


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def acquire(url, dest, reuse=None):
    dest.parent.mkdir(parents=True, exist_ok=True)
    if not dest.exists():
        if reuse and reuse.exists():
            shutil.copyfile(reuse, dest)
        else:
            with urllib.request.urlopen(url, timeout=120) as response:
                dest.write_bytes(response.read())
    return dest


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--reuse", type=Path)
    p.add_argument("--depth-cache", type=Path)
    args = p.parse_args()
    torch.set_num_threads(4)
    OUT.mkdir(parents=True, exist_ok=True)
    source = acquire(f"https://raw.githubusercontent.com/cvg/DeepLSD/{REV}/deeplsd/models/backbones/vgg_unet.py",
                     CACHE / "vgg_unet.py",
                     args.reuse / "research/vendor/DeepLSD/deeplsd/models/backbones/vgg_unet.py" if args.reuse else None)
    acquire(f"https://raw.githubusercontent.com/cvg/DeepLSD/{REV}/LICENSE",
            ROOT / "colorfirst/DeepLSD-LICENSE.txt",
            args.reuse / "research/vendor/DeepLSD/LICENSE" if args.reuse else None)
    checkpoint = acquire("https://cvg-data.inf.ethz.ch/DeepLSD/deeplsd_md.tar",
                         CACHE / "deeplsd_md.tar",
                         args.reuse / "research/models/deeplsd_md.tar" if args.reuse else None)
    assert digest(checkpoint) == SHA, "DeepLSD checkpoint hash mismatch"
    spec = importlib.util.spec_from_file_location("vgg_unet", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    class Fields(nn.Module):
        def __init__(self):
            super().__init__()
            self.backbone = module.VGGUNet(tiny=False)
            def head(last):
                return nn.Sequential(nn.Conv2d(64,64,3,padding=1),nn.ReLU(),nn.BatchNorm2d(64),
                                     nn.Conv2d(64,64,3,padding=1),nn.ReLU(),nn.BatchNorm2d(64),
                                     nn.Conv2d(64,1,1),last)
            self.df_head = head(nn.ReLU())
            self.angle_head = head(nn.Sigmoid())

        def forward(self, gray):
            base = self.backbone(gray)
            return torch.exp(-self.df_head(base)).squeeze(1)*5, self.angle_head(base).squeeze(1)*np.pi

    model = Fields().eval()
    model.load_state_dict(torch.load(checkpoint, map_location="cpu", weights_only=False)["model"])
    torch.manual_seed(17)
    sample = torch.rand(1, 1, 512, 512)
    target = OUT / "deeplsd-fields.onnx"
    torch.onnx.export(model, sample, target, input_names=["gray"], output_names=["distance", "angle"],
                      opset_version=17, dynamo=False)
    onnx.checker.check_model(str(target))
    session = ort.InferenceSession(str(target), providers=["CPUExecutionProvider"])
    with torch.inference_mode():
        ref = [t.numpy() for t in model(sample)]
    actual = session.run(None, {"gray": sample.numpy()})
    errors = [float(np.max(np.abs(a-b))) for a,b in zip(actual,ref)]
    # Angle's worst-case discrepancy on random noise is <0.6 degrees.
    assert errors[0] < .001 and errors[1] < .01, errors
    files = {"deeplsd-fields.onnx": {"bytes": target.stat().st_size, "sha256": digest(target)}}
    for name in ["model_fp16.onnx", "model_quantized.onnx"]:
        dest = acquire(f"https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/{DEPTH_REV}/onnx/{name}",
                       OUT / name, args.depth_cache / "onnx" / name if args.depth_cache else None)
        assert digest(dest) == DEPTH_SHA[name], f"Depth checkpoint hash mismatch: {name}"
        files[name] = {"bytes":dest.stat().st_size, "sha256":digest(dest)}
    runtime = OUT / "runtime"
    runtime.mkdir(exist_ok=True)
    for source in (ROOT / "node_modules/onnxruntime-web/dist").glob("ort-wasm-simd-threaded.jsep.*"):
        shutil.copyfile(source, runtime / source.name)
    manifest = {"deeplsd": {"revision":REV, "checkpointSha256":SHA, "license":"MIT",
                            "input":[1,1,512,512], "exportMaxAbsError":errors},
                "depth": {"repository":"onnx-community/depth-anything-v2-small",
                          "revision":DEPTH_REV, "license":"Apache-2.0"}, "files":files,
                "note":"One depth precision selected per backend; runtime bytes excluded from weight budget."}
    (ROOT / "colorfirst/models.json").write_text(json.dumps(manifest,indent=2)+"\n")
    (OUT / "manifest.json").write_text(json.dumps(manifest,indent=2)+"\n")
    print(json.dumps(manifest,indent=2))


if __name__ == "__main__":
    main()
