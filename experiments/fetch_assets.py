"""Fetch pinned upstream sources and SHA-256 checked public model weights."""
import argparse
import hashlib
import json
import subprocess
from common import ROOT
from download_range import download


def run(*args):
    subprocess.run(args, check=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--profile", choices=["mobile", "reference"], default="mobile")
    args = parser.parse_args()
    manifest = json.loads((ROOT/"research/sources.json").read_text())
    sources = {"EfficientSAM", "DeepLSD", "pytlsd", "ELSED", "opencv"}
    weights = {"efficient_sam_vitt.pt", "deeplsd_md.tar"}
    for source in manifest["repositories"]:
        name = source["directory"]
        if args.profile == "mobile" and name not in sources:
            continue
        target = ROOT/"research/vendor"/name
        if not target.exists():
            run("git", "clone", "--filter=blob:none", "--no-checkout", source["url"], str(target))
            if name == "EfficientSAM":
                run("git", "-C", str(target), "sparse-checkout", "set", "efficient_sam")
            elif name == "sam2":
                run("git", "-C", str(target), "sparse-checkout", "set", "sam2")
            elif name == "opencv":
                run("git", "-C", str(target), "sparse-checkout", "set", "--no-cone",
                    "/CMakeLists.txt", "/LICENSE", "/cmake/", "/include/", "/platforms/",
                    "/modules/core/", "/modules/imgproc/", "/modules/CMakeLists.txt",
                    "/3rdparty/", "/hal/", "/doc/CMakeLists.txt", "/data/")
            run("git", "-C", str(target), "checkout", "--detach", source["revision"])
        # The original EfficientSAM source was downloaded file-by-file.
        marker = target/"UPSTREAM_REVISION"
        revision = marker.read_text().strip() if marker.exists() else subprocess.check_output(
            ["git", "-C", str(target), "rev-parse", "HEAD"], text=True).strip()
        if revision != source["revision"]:
            raise RuntimeError(f"{name}: unexpected checkout {revision}; not overwriting it")
        if name in {"ELSED", "pytlsd"}:
            run("git", "-C", str(target), "submodule", "update", "--init", "--recursive")
    target = ROOT/"research/models"
    target.mkdir(parents=True, exist_ok=True)
    for asset in manifest["checkpoints"]:
        if args.profile == "mobile" and asset["filename"] not in weights:
            continue
        path = target/asset["filename"]
        if not path.exists() or path.stat().st_size != asset["bytes"]:
            download(asset["url"], path, workers=12, resume_prefix=True)
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        if digest != asset["sha256"]:
            raise RuntimeError(f"{path.name}: SHA-256 mismatch")
        print("verified", path.name, digest, flush=True)


if __name__ == "__main__":
    main()
