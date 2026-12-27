"""Visual evidence and controlled shadow sensitivity; no reconstruction labels."""
import argparse
import json
from pathlib import Path
import cv2
import numpy as np
from common import ROOT,NAMES,read_image,save_image,contact_sheet,normal_rgb,unit
from geometry import angle

MODELS=["da2-small","da2-coreml","da3-small","moge-small","moge-coreml","moge-large"]


def make_shadow_inputs():
    dest=ROOT/"results/shadow-inputs"
    dest.mkdir(exist_ok=True,parents=True)
    for name in ["yellow-real","wall-banana","wc-render-3"]:
        rgb=read_image(ROOT/"results/inputs"/f"{name}.png")
        h,w=rgb.shape[:2]
        yy,xx=np.mgrid[:h,:w]
        # A deterministic cast-shadow-like stripe; geometry is exactly unchanged.
        distance=xx/w+.45*yy/h-.65
        mask=np.clip((.16-np.abs(distance))/.015,0,1)
        gain=1-.45*mask
        altered=rgb*gain[...,None]
        save_image(dest/f"{name}.png",altered)
        np.save(dest/f"{name}-shadow-mask.npy",mask)
    print("Prepared controlled 45% darkening on three inputs.")


def shadow_metrics():
    rows=[]
    for model in ["moge-small","moge-large"]:
        for name in ["yellow-real","wall-banana","wc-render-3"]:
            base=ROOT/"results/raw"/model/f"{name}.npz"
            modified=ROOT/"results/raw"/(model+"-shadow")/f"{name}.npz"
            if not modified.exists():
                continue
            normal=np.load(base)["normal"]
            changed=np.load(modified)["normal"]
            err=angle(unit(normal),unit(changed))
            m=np.load(ROOT/"results/shadow-inputs"/f"{name}-shadow-mask.npy")
            inside=m>.9
            outside=m<.01
            edge=(m>.01)&(m<.9)
            rec=dict(model=model,name=name,mean_deg=float(err.mean()),
                     median_deg=float(np.median(err)),p90_deg=float(np.percentile(err,90)),
                     shadow_mean_deg=float(err[inside].mean()),
                     unmodified_pixels_mean_deg=float(err[outside].mean()),
                     shadow_edge_mean_deg=float(err[edge].mean()),
                     over_10deg_fraction=float((err>10).mean()))
            rows.append(rec)
            heat=cv2.cvtColor(cv2.applyColorMap((np.minimum(err/30,1)*255).astype(np.uint8),
                                               cv2.COLORMAP_INFERNO),cv2.COLOR_BGR2RGB)
            contact_sheet([
                ("Original",ROOT/"results/inputs"/f"{name}.png"),
                ("Synthetic shadow; same geometry",ROOT/"results/shadow-inputs"/f"{name}.png"),
                ("Original predicted normals",normal_rgb(normal)),
                ("Changed predicted normals",normal_rgb(changed)),
                ("Normal change: black 0, white >=30 deg",heat),
            ],ROOT/"results/evaluation"/f"{name}-{model}-shadow.png",columns=5,cell=(360,420),
            title=f"{model}: mean change {err.mean():.2f} deg; p90 {np.percentile(err,90):.2f} deg")
    (ROOT/"results/evaluation/shadow-metrics.json").write_text(json.dumps(rows,indent=2))
    print(json.dumps(rows,indent=2))


def comparisons():
    folder=ROOT/"results/evaluation"
    folder.mkdir(exist_ok=True,parents=True)
    for name in NAMES:
        items=[("Input",ROOT/"results/inputs"/f"{name}.png")]
        for model in MODELS:
            normal=ROOT/"results/predictions"/model/f"{name}-normal.png"
            if normal.exists():
                items.append((model,normal))
        contact_sheet(items,folder/f"{name}-model-comparison.png",columns=len(items),
                      cell=(360,480),title=f"{name} | actual model outputs, common normal convention")
        pipelines=[("Zero weights","classical"),("MoGe Small / no SAM","mobile-small"),
                   ("Native DA2 / no SAM","mobile-coreml"),("DA3 / no SAM","mobile-da3"),
                   ("Native MoGe / 512 fit","mobile-moge"),
                   ("Large reference only","final")]
        views=[]
        for suffix in ["structure","faces"]:
            for label,subdir in pipelines:
                path=ROOT/"results"/subdir/f"{name}-{suffix}.png"
                if path.exists():
                    views.append((f"{label}: {suffix}",path))
        contact_sheet(views,folder/f"{name}-pipeline-comparison.png",columns=len(pipelines),
                      cell=(380,460),title=f"{name} | same generic algorithms, no traced annotation")
    # These rectangles are for visual evaluation only. The inference/reconstruction
    # modules never import this file and cannot access these per-photo coordinates.
    audits=[
        ("yellow-real","grey-support",[.105,.557,.383,.690]),
        ("yellow-real","yellow-pockets",[.255,.625,.795,.792]),
        ("wall-banana","curved-teal",[.39,.20,.65,.65]),
        ("wall-red-blue","warning-sign",[.18,.095,.46,.17]),
        ("wall-banana","wall-text",[.60,.39,.91,.48]),
        ("wall-banana","watermark",[.74,.87,1.,1.]),
    ]
    for name,detail,box in audits:
        input=read_image(ROOT/"results/inputs"/f"{name}.png")
        h,w=input.shape[:2]
        x0,y0,x1,y1=np.round(np.array(box)*[w,h,w,h]).astype(int)
        items=[("Input detail",input[y0:y1,x0:x1])]
        for model in MODELS:
            p=ROOT/"results/predictions"/model/f"{name}-normal.png"
            if p.exists():
                im=read_image(p)
                items.append((model,im[y0:y1,x0:x1]))
        for suffix in ["structure","faces"]:
            p=ROOT/"results/final"/f"{name}-{suffix}.png"
            if p.exists():
                im=read_image(p)
                items.append((suffix,im[y0:y1,x0:x1]))
        contact_sheet(items,folder/f"{detail}-detail.png",columns=4,cell=(420,360),title=detail)
    print("Comparison sheets and critical-region close-ups written.")


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("action",choices=["shadow-inputs","shadow-metrics","comparisons"])
    a=p.parse_args()
    {"shadow-inputs":make_shadow_inputs,"shadow-metrics":shadow_metrics,"comparisons":comparisons}[a.action]()
