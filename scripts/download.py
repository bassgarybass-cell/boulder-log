"""Verified public checkpoint downloader with resumable HTTP range parts."""
import argparse
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import time
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]


def download(repo, filename, output, workers=8):
    meta = next(r for r in json.loads((ROOT/"research/model-metadata.json").read_text()) if r["id"] == repo)
    info = next(r for r in meta["files"] if r["rfilename"] == filename)
    size = info["size"]
    expected = info.get("lfs", {}).get("sha256")
    url = f"https://huggingface.co/{repo}/resolve/{meta['sha']}/{filename}"
    return download_url(url,size,expected,output,workers)


def download_url(url,size,expected,output,workers=8):
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    if output.exists() and output.stat().st_size == size:
        if not expected or hashlib.sha256(output.read_bytes()).hexdigest() == expected:
            print("Verified existing", output, flush=True)
            return
    parts = output.parent / (output.name + ".parts")
    parts.mkdir(exist_ok=True)
    chunk = 2*1024*1024

    def part(i):
        lo, hi = i*chunk, min(size, (i+1)*chunk)-1
        p = parts / str(i)
        if p.exists() and p.stat().st_size == hi-lo+1:
            return p
        for retry in range(5):
            try:
                temp=Path(str(p)+".tmp")
                have=temp.stat().st_size if temp.exists() else 0
                if have==hi-lo+1:
                    os.replace(temp,p)
                    return p
                if have>hi-lo+1:
                    temp.unlink()
                    have=0
                request_url=url+f"?download=true&part={i}" if "huggingface.co" in url else url
                # Include byte start in the HF query: cached signed CDN redirects
                # for another range must not be reused when resuming.
                if "huggingface.co" in url:
                    request_url+=f"&start={lo+have}"
                req = Request(request_url, headers={"Range": f"bytes={lo+have}-{hi}"})
                with urlopen(req, timeout=30) as f:
                    if f.status != 206 or not f.headers.get("Content-Range", "").startswith(f"bytes {lo+have}-{hi}/"):
                        raise RuntimeError(f"Range unsupported: {f.status}, {f.headers.get('Content-Range')}")
                    with open(temp, "ab") as dest:
                        while data := f.read(128*1024):
                            dest.write(data)
                os.replace(str(p)+".tmp", p)
                if p.stat().st_size != hi-lo+1:
                    raise RuntimeError("Truncated chunk")
                print(f"{output.name} part {i+1}/{(size+chunk-1)//chunk}", flush=True)
                return p
            except Exception:
                if retry == 4:
                    raise
                time.sleep(1+retry)

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        paths = list(pool.map(part, range((size+chunk-1)//chunk)))
    sha = hashlib.sha256()
    with open(str(output)+".assembling", "wb") as out:
        for path in paths:
            with path.open("rb") as f:
                while data := f.read(1024*1024):
                    sha.update(data)
                    out.write(data)
    if expected and sha.hexdigest() != expected:
        raise RuntimeError("Checkpoint SHA256 mismatch")
    os.replace(str(output)+".assembling", output)
    print("Verified", output, size, sha.hexdigest(), flush=True)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("repo")
    p.add_argument("filename")
    p.add_argument("output")
    p.add_argument("--workers", type=int, default=8)
    a = p.parse_args()
    download(a.repo, a.filename, a.output, a.workers)
