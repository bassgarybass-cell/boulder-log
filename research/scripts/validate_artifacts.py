"""Check delivery completeness and file integrity, not semantic image accuracy."""
import hashlib,json,re,subprocess,sys
from pathlib import Path
from PIL import Image
from common import OUT,ALL_NAMES

methods=["input","dav2-depth","dav2-derived-normal","moge-s-normal","moge-l-normal",
         "metric3d-normal","marigold-normal","lsd","edge-drawing","elsed","deeplsd","sold2",
         "vanishing-points","slic","chroma-lsd","slimsam","sam2","efficientsam",
         "mobilesam","prototype-structure","prototype-faces","browser-wasm","browser-webgpu"]
for name in ALL_NAMES:
    for method in methods:
        assert (OUT/"methods"/method/(name+".png")).is_file(),(method,name)
    assert (OUT/f"sheet-{name}.png").is_file()
    for suffix in ["","-auto","-reference-small","-large","-marigold","-metric","-fan"]:
        for kind in ["structure","faces"]:
            assert (OUT/"proto"/f"{name}{suffix}-{kind}.png").is_file()
        json.loads((OUT/"proto"/f"{name}{suffix}.json").read_text())
for name in ["yellow-real","yellow-detail"]:
    value=json.loads((OUT/"proto"/f"{name}-assisted.json").read_text())
    assert value["assisted"] and value["face_count"]==5

manifest=[]
for path in sorted([*OUT.glob("*.png"),*OUT.glob("methods/*/*.png"),*OUT.glob("proto/*.png")]):
    with Image.open(path) as im:
        size=im.size;im.verify()
    manifest.append({"path":str(path.relative_to(OUT)),"size":size,"bytes":path.stat().st_size,
                     "sha256":hashlib.file_digest(path.open("rb"),"sha256").hexdigest()})
for filename in ["REPORT.md","SURVEY.md","README.md"]:
    for link in re.findall(r"\]\(([^)]+)\)",(OUT/filename).read_text()):
        if "://" not in link and not link.startswith("#"):
            assert (OUT/link.split("#")[0]).exists(),(filename,link)
check=subprocess.run([sys.executable,str(OUT/"scripts/test_prototype.py")],capture_output=True,text=True)
assert check.returncode==0,check.stderr
(OUT/"artifact-manifest.json").write_text(json.dumps(manifest,indent=2))
result={"required_fixtures":7,"additional_detail_crops":1,"method_panels_per_image":len(methods),
        "verified_png_files":len(manifest),"automated_invariant_tests":check.stderr.strip(),
        "manual_visual_review":"All eight contact sheets, original grey annotation, full inputs, enlarged reference faces, browser depth sheet and MoGe browser output inspected by the agent.",
        "limitations":"File checks do not establish geometric accuracy or physical phone performance. See REPORT.md."}
(OUT/"validation.json").write_text(json.dumps(result,indent=2))
print(json.dumps(result,indent=2))
