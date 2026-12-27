import json
from sources import get, fetch_repo
from common import OUT

MODELS = [
    "depth-anything/Depth-Anything-V2-Small-hf",
    "onnx-community/depth-anything-v2-small",
    "Ruicheng/moge-2-vits-normal", "Ruicheng/moge-2-vitl-normal",
    "Ruicheng/moge-2-vits-normal-onnx", "Ruicheng/moge-3-vitl",
    "prs-eth/marigold-normals-v1-1", "Stable-X/stable-normal-v0-1",
    "Xenova/slimsam-77-uniform", "facebook/sam2.1-hiera-tiny",
    "facebook/sam2.1-hiera-tiny-hf", "yformer/EfficientSAM",
    "yvanyin/metric3d",
]
for repo in ["jcliu0428/ZeroPlane", "cherubicXN/ScaleLSD"]:
    print(fetch_repo(repo)["repo"], flush=True)
for model in MODELS:
    folder = OUT / "sources" / model.replace("/", "__")
    folder.mkdir(parents=True,exist_ok=True)
    try:
        meta = json.loads(get("https://huggingface.co/api/models/"+model+"?blobs=true"))
        (folder/"hf-metadata.json").write_text(json.dumps(meta,indent=2))
        for filename in ["README.md", "LICENSE", "LICENSE.txt", "LICENSE.md"]:
            try:
                (folder/filename).write_bytes(get(f"https://huggingface.co/{model}/resolve/{meta['sha']}/{filename}"))
            except Exception: pass
        print(model, meta["sha"], meta.get("cardData",{}).get("license"), [(s["rfilename"],s.get("size")) for s in meta.get("siblings",[]) if s["rfilename"].endswith((".pt",".bin",".safetensors",".onnx"))],flush=True)
    except Exception as e: print(model, str(e),flush=True)
