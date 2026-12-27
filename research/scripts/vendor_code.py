"""Download only runnable source/config files at a recorded upstream revision."""
import concurrent.futures, json, sys
from pathlib import Path
from sources import get
from common import OUT

repo, folder = sys.argv[1:3]
meta_path = OUT/"sources"/repo.replace("/","__")/"metadata.json"
meta = json.loads(meta_path.read_text())
sha = meta["commit"]
tree = json.loads(get(f"https://api.github.com/repos/{repo}/git/trees/{sha}?recursive=1"))["tree"]
files = [v["path"] for v in tree if v["type"]=="blob" and
         (Path(v["path"]).suffix in {".py",".yaml",".yml",".txt",".json",".toml",".h",".hpp",".cpp",".cu"} or Path(v["path"]).name.startswith("LICENSE"))]

def fetch(path):
    dest = OUT/"vendor"/folder/path
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_bytes(get(f"https://raw.githubusercontent.com/{repo}/{sha}/{path}"))
with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
    list(pool.map(fetch,files))
(OUT/"vendor"/folder/"REVISION").write_text(sha+"\n")
print(repo,sha,len(files),flush=True)
