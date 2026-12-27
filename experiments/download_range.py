"""Download public large files using validated HTTP ranges. No credentials."""
import argparse
import concurrent.futures
import os
import time
from pathlib import Path
import urllib.request


def download(url, dest, workers=8, chunk=1024 * 1024, resume_prefix=False):
    dest = Path(dest)
    size = int(urllib.request.urlopen(urllib.request.Request(url, method="HEAD"), timeout=60).headers["Content-Length"])
    parts = dest.with_suffix(dest.suffix + ".parts")
    parts.mkdir(parents=True, exist_ok=True)
    step = min(chunk, (size + workers - 1) // workers)
    count = (size + step - 1) // step

    def part(i):
        start, end = i * step, min(size, (i + 1) * step) - 1
        path = parts / str(i)
        if path.exists() and path.stat().st_size > end - start + 1:
            raise RuntimeError(f"Oversized partial file {path}; remove it before retrying")
        if path.exists() and path.stat().st_size == end - start + 1:
            return path
        if resume_prefix and dest.exists() and dest.stat().st_size >= end + 1:
            with dest.open("rb") as source:
                source.seek(start)
                path.write_bytes(source.read(end - start + 1))
            return path
        for attempt in range(12):
            received = path.stat().st_size if path.exists() else 0
            if received == end - start + 1:
                break
            begin = start + received
            req = urllib.request.Request(url, headers={"Range": f"bytes={begin}-{end}"})
            try:
                with urllib.request.urlopen(req, timeout=30) as response:
                    if response.status != 206:
                        raise RuntimeError("Server did not honor the byte range")
                    if response.headers.get("Content-Range") != f"bytes {begin}-{end}/{size}":
                        raise RuntimeError("Server returned an unexpected byte range")
                    with path.open("ab") as output:
                        while data := response.read(1024 * 16):
                            output.write(data)
            except (TimeoutError, OSError) as error:
                if attempt == 11:
                    raise
                print(f"retry part {i + 1}: {type(error).__name__}", flush=True)
                time.sleep(min(3, attempt + 1))
        assert path.stat().st_size == end - start + 1
        if i % 16 == 0 or i == count - 1:
            print(f"part {i + 1}/{count} complete", flush=True)
        return path

    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        paths = list(pool.map(part, range(count)))
    with dest.with_suffix(dest.suffix + ".tmp").open("wb") as output:
        for path in paths:
            output.write(path.read_bytes())
    os.replace(dest.with_suffix(dest.suffix + ".tmp"), dest)
    for path in paths:
        path.unlink()
    parts.rmdir()
    print(f"Saved {dest}: {size} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("dest")
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--resume-prefix", action="store_true")
    args = parser.parse_args()
    download(args.url, args.dest, args.workers, resume_prefix=args.resume_prefix)
