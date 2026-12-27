"""Fetch primary-source repository and model-card evidence, without executing it."""
import concurrent.futures, hashlib, json, subprocess, urllib.request
from common import OUT

REPOS = [
    "DepthAnything/Depth-Anything-V2", "baegwangbin/DSINE",
    "microsoft/MoGe", "Stable-X/StableNormal", "prs-eth/Marigold",
    "YvanYin/Metric3D", "EPFL-VILAB/omnidata", "NVlabs/planercnn",
    "SJingjia/PlaneRecTR", "IceTTTb/PlaneTR3D", "cvg/DeepLSD",
    "iago-suarez/ELSED", "cherubicXN/hawp", "zhou13/lcnn",
    "mlpc-ucsd/LETR", "cvg/SOLD2", "compphoto/Intrinsic",
    "facebookresearch/sam2", "yformer/EfficientSAM", "ChaoningZhang/MobileSAM",
    "naver/dust3r", "facebookresearch/vggt",
]

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "boulder-local-research"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()

def fetch_repo(repo):
    target = OUT / "sources" / repo.replace("/", "__")
    target.mkdir(parents=True, exist_ok=True)
    info = {"repo": repo, "url": "https://github.com/" + repo}
    try:
        meta = json.loads(get("https://api.github.com/repos/" + repo))
        branch = meta["default_branch"]
        info.update(branch=branch, license=meta.get("license"), pushed_at=meta["pushed_at"])
        info["commit"] = json.loads(get(f"https://api.github.com/repos/{repo}/commits/{branch}"))["sha"]
        for filename in ["README.md", "LICENSE", "LICENSE.txt", "LICENSE.md"]:
            try:
                data = get(f"https://raw.githubusercontent.com/{repo}/{info['commit']}/{filename}")
                (target / filename).write_bytes(data)
            except Exception:
                pass
    except Exception as e:
        info["error"] = str(e)
    (target / "metadata.json").write_text(json.dumps(info, indent=2))
    return info

if __name__ == "__main__":
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        for result in pool.map(fetch_repo, REPOS):
            print(result["repo"], result.get("commit", result.get("error")), flush=True)
