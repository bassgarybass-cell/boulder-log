"""One-command entry point for the tested seven-image pipelines."""
import argparse
import subprocess
import sys
from common import ROOT

p=argparse.ArgumentParser()
p.add_argument("--mode",choices=["classical","small","native","native-moge","reference","all"],default="classical")
p.add_argument("--skip-inference",action="store_true",help="Use already generated raw tensors.")
a=p.parse_args()
def run(script,*args):
    subprocess.run([sys.executable,str(ROOT/"scripts"/script),*map(str,args)],cwd=ROOT,check=True)
run("prepare.py")
if a.mode in ("classical","all"):
    run("classical.py")
if a.mode in ("small","all"):
    if not a.skip_inference:
        run("infer.py","--model","moge-small")
    run("proposals.py","--model","moge-small")
    run("reconstruct.py","--model","moge-small","--proposals","geometry-moge-small",
        "--output",ROOT/"results/mobile-small")
if a.mode in ("native","all"):
    if not a.skip_inference:
        run("infer_coreml.py")
    run("proposals.py","--model","da2-coreml")
    run("reconstruct.py","--model","da2-coreml","--proposals","geometry-da2-coreml",
        "--output",ROOT/"results/mobile-coreml")
if a.mode in ("native-moge","all"):
    if not a.skip_inference:
        run("export_moge_coreml.py")
        run("infer_moge_coreml.py")
    run("proposals.py","--model","moge-coreml","--work-size","512")
    run("reconstruct.py","--model","moge-coreml","--proposals","geometry-moge-coreml",
        "--output",ROOT/"results/mobile-moge","--work-size","512")
if a.mode in ("reference","all"):
    if not a.skip_inference:
        run("infer.py","--model","moge-large")
        run("infer.py","--model","sam2")
        run("infer.py","--model","sam2","--sam-grid","48","--sam-iou",".4",
            "--sam-stability",".65","--tag=-recall")
    run("proposals.py","--model","moge-large")
    run("combine_proposals.py")
    run("reconstruct.py","--model","moge-large","--proposals","hybrid",
        "--output",ROOT/"results/final")
if a.mode=="all":
    if not a.skip_inference:
        run("infer.py","--model","da2-small")
        run("infer.py","--model","da3-small")
    run("proposals.py","--model","da3-small")
    run("reconstruct.py","--model","da3-small","--proposals","geometry-da3-small",
        "--output",ROOT/"results/mobile-da3")
run("contacts.py")
run("evaluate.py","comparisons")
run("test_geometry.py")
