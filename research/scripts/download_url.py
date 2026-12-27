"""Ranged download from an upstream publisher with strict Content-Range checks."""
import concurrent.futures,hashlib,json,os,sys,time,urllib.request
from pathlib import Path
url,destination=sys.argv[1:3]
dest=Path(destination);dest.parent.mkdir(parents=True,exist_ok=True)
with urllib.request.urlopen(urllib.request.Request(url,method="HEAD"),timeout=30) as r:
    size=int(r.headers["Content-Length"]);etag=r.headers.get("ETag")
temp=dest.with_suffix(".ranged-part");progress=temp.with_suffix(".chunks.json")
done=set(json.loads(progress.read_text())) if progress.exists() else set()
fd=os.open(temp,os.O_RDWR|os.O_CREAT,0o644);os.ftruncate(fd,size)
chunk=1024*1024
def fetch(i):
    start=i*chunk;end=min(size,start+chunk)-1
    for attempt in range(6):
        try:
            req=urllib.request.Request(url,headers={"Range":f"bytes={start}-{end}","If-Range":etag or ""})
            with urllib.request.urlopen(req,timeout=120) as r:
                if r.status!=206 or r.headers.get("Content-Range")!=f"bytes {start}-{end}/{size}":raise ValueError("Range mismatch")
                data=r.read()
            if len(data)!=end-start+1:raise ValueError("Incomplete range")
            os.pwrite(fd,data,start);return i
        except Exception:
            if attempt==5:raise
            time.sleep(2)
try:
    with concurrent.futures.ThreadPoolExecutor(max_workers=32) as pool:
        for job in concurrent.futures.as_completed([pool.submit(fetch,i) for i in range((size+chunk-1)//chunk) if i not in done]):
            done.add(job.result());progress.write_text(json.dumps(sorted(done)))
            if len(done)%10==0:print(len(done),"/",(size+chunk-1)//chunk,flush=True)
finally:os.close(fd)
digest=hashlib.file_digest(temp.open("rb"),"sha256").hexdigest()
temp.replace(dest)
dest.with_suffix(".download.json").write_text(json.dumps({"url":url,"bytes":size,"etag":etag,"sha256":digest},indent=2))
print("downloaded",destination,size,digest,flush=True)
