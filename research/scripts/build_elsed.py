"""Build official ELSED with local OpenCV core/imgproc and modern pybind11.

No system/Homebrew installation or detector-algorithm edits are needed.
The repository's demo/old pybind submodule are omitted from the wrapper build.
"""
import hashlib,json,os,subprocess,sys,tarfile,urllib.request
from pathlib import Path
from common import OUT
from sources import get

source=OUT/"vendor/opencv-4.12.0"
meta_dir=OUT/"sources/opencv__opencv"
meta_dir.mkdir(exist_ok=True)
if not source.exists():
    ref=json.loads(get("https://api.github.com/repos/opencv/opencv/git/ref/tags/4.12.0"))["object"]
    while ref["type"]=="tag":
        ref=json.loads(get(ref["url"]))["object"]
    commit=ref["sha"]
    archive=OUT/".cache/opencv-source.tar.gz"
    archive.parent.mkdir(exist_ok=True)
    url=f"https://codeload.github.com/opencv/opencv/tar.gz/{commit}"
    with urllib.request.urlopen(url,timeout=120) as response,archive.open("wb") as f:
        size=0
        while data:=response.read(1024*1024):
            f.write(data);size+=len(data)
            if size%(10*1024*1024)==0:print("OpenCV source",size,flush=True)
    digest=hashlib.file_digest(archive.open("rb"),"sha256").hexdigest()
    with tarfile.open(archive) as tar:tar.extractall(OUT/"vendor",filter="data")
    (OUT/"vendor"/f"opencv-{commit}").rename(source)
    (meta_dir/"metadata.json").write_text(json.dumps({"repo":"opencv/opencv","tag":"4.12.0","commit":commit,"archive":url,"sha256":digest},indent=2))
    (meta_dir/"LICENSE").write_text((source/"LICENSE").read_text())
bin_dir=Path(sys.executable).parent
cmake=str(bin_dir/"cmake")
prefix=OUT/".cache/opencv-install"
build=OUT/".cache/opencv-build"
def run(*cmd):subprocess.run(list(map(str,cmd)),check=True)
if not (prefix/"lib/cmake/opencv4/OpenCVConfig.cmake").exists():
    run(cmake,"-S",source,"-B",build,"-DCMAKE_BUILD_TYPE=Release",f"-DCMAKE_INSTALL_PREFIX={prefix}",
        "-DBUILD_LIST=core,imgproc","-DBUILD_SHARED_LIBS=ON","-DBUILD_TESTS=OFF","-DBUILD_PERF_TESTS=OFF",
        "-DBUILD_EXAMPLES=OFF","-DBUILD_opencv_python2=OFF","-DBUILD_opencv_python3=OFF",
        "-DBUILD_opencv_apps=OFF","-DWITH_IPP=OFF","-DWITH_OPENCL=OFF","-DWITH_LAPACK=OFF",
        "-DCMAKE_POLICY_VERSION_MINIMUM=3.5")
    run(cmake,"--build",build,"--parallel","10")
    run(cmake,"--install",build)
pybind_dir=subprocess.check_output([sys.executable,"-m","pybind11","--cmakedir"],text=True).strip()
target=OUT/".cache/elsed-build"
run(cmake,"-S",OUT/"native","-B",target,"-DCMAKE_BUILD_TYPE=Release",
    f"-DOpenCV_DIR={prefix/'lib/cmake/opencv4'}",f"-Dpybind11_DIR={pybind_dir}",f"-DPython_EXECUTABLE={sys.executable}")
run(cmake,"--build",target,"--parallel","6")
print("ELSED extension built",target,flush=True)
