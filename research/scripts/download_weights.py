"""Verified parallel HTTP ranges for slow public Hugging Face downloads.

Uses the publisher's revision, declared byte count and SHA-256. Populates the
normal HF cache only after every range and the full hash have been verified.
"""
import argparse, concurrent.futures, hashlib, json, os, time, urllib.request
from common import OUT
from sources import get

p=argparse.ArgumentParser()
p.add_argument("repo")
p.add_argument("filenames",nargs="+")
p.add_argument("--workers",type=int,default=16)
args=p.parse_args()
folder=OUT/"sources"/args.repo.replace("/","__")
folder.mkdir(parents=True,exist_ok=True)
meta_path=folder/"hf-metadata.json"
if not meta_path.exists():
    meta_path.write_bytes(get("https://huggingface.co/api/models/"+args.repo+"?blobs=true"))
meta=json.loads(meta_path.read_text())
cache=OUT/".cache/huggingface/hub"/("models--"+args.repo.replace("/","--"))
for filename in args.filenames:
    item=next(s for s in meta["siblings"] if s["rfilename"]==filename)
    size=item["size"];sha=item.get("lfs",{}).get("sha256")
    if not sha: raise RuntimeError("Use snapshot_download for small git-backed config files")
    target=cache/"blobs"/sha
    target.parent.mkdir(parents=True,exist_ok=True)
    if target.exists() and target.stat().st_size==size:
        print("already present",filename,flush=True);continue
    temp=target.with_suffix(".ranged-part")
    progress=temp.with_suffix(".chunks.json")
    done=set(json.loads(progress.read_text())) if progress.exists() else set()
    chunk=4*1024*1024
    fd=os.open(temp,os.O_RDWR|os.O_CREAT,0o644);os.ftruncate(fd,size)
    started=time.perf_counter()
    def download(i):
        start=i*chunk;end=min(size,start+chunk)-1
        url=f"https://huggingface.co/{args.repo}/resolve/{meta['sha']}/{filename}?download=true&range_start={start}"
        for attempt in range(6):
            try:
                request=urllib.request.Request(url,headers={"Range":f"bytes={start}-{end}","User-Agent":"local-boulder-research"})
                with urllib.request.urlopen(request,timeout=90) as response:
                    expected=f"bytes {start}-{end}/{size}"
                    if response.status!=206 or response.headers.get("Content-Range")!=expected:
                        raise RuntimeError(f"Range mismatch: {response.status} {response.headers.get('Content-Range')}")
                    data=response.read()
                if len(data)!=end-start+1: raise RuntimeError("Short range")
                os.pwrite(fd,data,start)
                return i
            except Exception:
                if attempt==5: raise
                time.sleep(min(10,1+attempt*2))
    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
            jobs=[pool.submit(download,i) for i in range((size+chunk-1)//chunk) if i not in done]
            for job in concurrent.futures.as_completed(jobs):
                done.add(job.result());progress.write_text(json.dumps(sorted(done)))
                if len(done)%8==0: print(filename,f"{min(len(done)*chunk,size)/size:.1%}",f"{time.perf_counter()-started:.1f}s",flush=True)
    finally: os.close(fd)
    digest=hashlib.file_digest(temp.open("rb"),"sha256").hexdigest()
    if digest!=sha: raise RuntimeError(f"SHA mismatch for {filename}")
    temp.replace(target)
    snapshot=cache/"snapshots"/meta["sha"]/filename
    snapshot.parent.mkdir(parents=True,exist_ok=True)
    if not snapshot.exists(): snapshot.symlink_to(os.path.relpath(target,snapshot.parent))
    (cache/"refs").mkdir(exist_ok=True)
    (cache/"refs/main").write_text(meta["sha"])
    print("verified",args.repo,filename,size,sha,flush=True)
