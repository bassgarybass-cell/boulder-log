"""Record public upstream model metadata without downloading private/user data."""
import json
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
MODELS = [
    "Ruicheng/moge-2-vits-normal", "Ruicheng/moge-2-vitb-normal",
    "Ruicheng/moge-2-vitl-normal", "Ruicheng/moge-3-vitl",
    "Ruicheng/moge-2-vits-normal-onnx",
    "depth-anything/Depth-Anything-V2-Small",
    "depth-anything/DA3-SMALL", "depth-anything/DA3MONO-LARGE",
    "prs-eth/marigold-normals-v1-1", "Stable-X/stable-normal-v0-1",
    "facebook/sam2.1-hiera-tiny",
]

if __name__ == "__main__":
    records = []
    for name in MODELS:
        try:
            with urlopen(f"https://huggingface.co/api/models/{name}?blobs=true", timeout=60) as f:
                raw = json.load(f)
            record = {
                "id": name, "sha": raw["sha"],
                "license": raw.get("cardData", {}).get("license"),
                "files": [
                    {k: v for k, v in x.items() if k in ("rfilename", "size", "lfs")}
                    for x in raw.get("siblings", [])
                ],
            }
            records.append(record)
            print(name, record["sha"], record["license"], flush=True)
        except Exception as e:
            records.append({"id": name, "error": str(e)})
    (ROOT / "research/model-metadata.json").write_text(json.dumps(records, indent=2))
