"""Reproduce compact results; --references adds the large research comparators."""
import argparse,json,subprocess,sys
from pathlib import Path
from common import OUT,ROOT,revision

p=argparse.ArgumentParser()
p.add_argument("--references",action="store_true")
args=p.parse_args()
def run(script,*arguments):
    subprocess.run([sys.executable,str(OUT/"scripts"/script),*arguments],cwd=ROOT,check=True)
def vendor(repo,folder):
    if not (OUT/"vendor"/folder/"REVISION").exists():
        run("vendor_code.py",repo,folder)
def link_hf(repo,filename,dest):
    from huggingface_hub import hf_hub_download
    source=Path(hf_hub_download(repo,filename,revision=revision(repo)))
    target=OUT/dest;target.parent.mkdir(parents=True,exist_ok=True)
    if not target.exists():target.symlink_to(source)

run("run_classical.py")
run("run_geometry.py","dav2")
run("run_segmentation.py","slimsam")
run("fan_hypothesis.py")
run("depth_geometry.py")
run("prototype.py")
run("prototype.py","--masks","none","--suffix=-auto")
run("review_graph.py")
if args.references:
    for repo,folder in [("microsoft/MoGe","MoGe"),("cvg/DeepLSD","DeepLSD"),("YvanYin/Metric3D","Metric3D"),
                        ("yformer/EfficientSAM","EfficientSAM"),("ChaoningZhang/MobileSAM","MobileSAM"),
                        ("iago-suarez/ELSED","ELSED")]:
        vendor(repo,folder)
    for repo,folder,filename in [("yformer/EfficientSAM","EfficientSAM","efficient_sam_vitt.pt"),
                                 ("ChaoningZhang/MobileSAM","MobileSAM","mobile_sam.pt")]:
        commit=json.loads((OUT/"sources"/repo.replace("/","__")/"metadata.json").read_text())["commit"]
        dest=OUT/"vendor"/folder/"weights"/filename
        if not dest.exists():
            run("download_url.py",f"https://raw.githubusercontent.com/{repo}/{commit}/weights/{filename}",str(dest))
    run("run_segmentation.py","sam2")
    run("run_light_sam.py","efficientsam")
    run("run_light_sam.py","mobilesam")
    run("run_lines.py","deeplsd")
    run("run_lines.py","sold2")
    run("build_elsed.py")
    run("run_elsed.py")
    for method in ["moge-s","moge-l","marigold"]:
        run("run_geometry.py",method)
    link_hf("JUGGHM/Metric3D","metric_depth_vit_small_800k.pth",".cache/torch/hub/checkpoints/metric_depth_vit_small_800k.pth")
    run("run_metric.py")
    for geometry,suffix in [("moge-s","-reference-small"),("moge-l","-large"),("marigold","-marigold"),("metric3d","-metric")]:
        run("prototype.py","--geometry",geometry,"--masks","sam2","--line-method","deeplsd","--suffix="+suffix)
    run("robustness.py")
run("vanishing_points.py")
run("evaluate.py")
run("sheets.py")
run("test_prototype.py")
run("summarize_runs.py")
