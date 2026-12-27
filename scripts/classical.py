"""Zero-weight baseline: bilateral denoising, LSD, chromatic connected regions.

It deliberately exposes the shadow/paint ambiguity of single-image classical
methods. Rendered regions are appearance regions, NOT recovered 3-D faces.
"""
import json
import time
import cv2
import numpy as np
from scipy import ndimage
from common import ROOT,NAMES,read_image,save_image,contact_sheet
from geometry import components


def process(name):
    rgb=read_image(ROOT/"results/inputs"/f"{name}.png")
    start=time.perf_counter()
    h,w=rgb.shape[:2]
    smooth=cv2.bilateralFilter(rgb,9,35,9)
    gray=cv2.cvtColor(smooth,cv2.COLOR_RGB2GRAY)
    lsd=cv2.createLineSegmentDetector(cv2.LSD_REFINE_STD)
    detected=lsd.detect(gray)[0]
    lines=[]
    if detected is not None:
        for xy in detected.reshape(-1,2,2):
            if np.linalg.norm(xy[1]-xy[0])>max(h,w)*.065:
                lines.append(xy)
    hsv=cv2.cvtColor(smooth,cv2.COLOR_RGB2HSV)
    masks=[]
    for hue in range(0,180,15):
        d=np.abs(hsv[...,0].astype(float)-hue)
        d=np.minimum(d,180-d)
        m=(d<14)&(hsv[...,1]>65)&(hsv[...,2]>45)
        m=cv2.morphologyEx(m.astype(np.uint8),cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
        for r in components(m,max(80,int(h*w*.0015))):
            r=ndimage.binary_fill_holes(r)
            if r.sum()<.25*h*w and not any((r&q).sum()/(r|q).sum()>.75 for q in masks):
                masks.append(r)
    overlay=np.uint8(rgb*.82)
    charcoal=np.full_like(rgb,[22,24,27])
    faces=charcoal.copy()
    for m in masks:
        contours,_=cv2.findContours(m.astype(np.uint8),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
        c=max(contours,key=cv2.contourArea)
        c=cv2.approxPolyDP(c,max(1,.008*cv2.arcLength(c,True)),True)
        faces[m]=np.median(rgb[m],axis=0)
        for dest,color in [(overlay,(255,192,83)),(charcoal,(211,218,226)),(faces,(211,218,226))]:
            cv2.polylines(dest,[c],True,color,2,cv2.LINE_AA)
    for xy in lines:
        for dest,color in [(overlay,(83,225,246)),(charcoal,(158,165,176)),(faces,(158,165,176))]:
            cv2.line(dest,tuple(np.int32(xy[0])),tuple(np.int32(xy[1])),color,1,cv2.LINE_AA)
    elapsed=time.perf_counter()-start
    out=ROOT/"results/classical"
    for suffix,im in [("structure",overlay),("structure-charcoal",charcoal),("faces",faces)]:
        save_image(out/f"{name}-{suffix}.png",im)
    contact_sheet([("Input",rgb),("Classical lines / regions",overlay),
                   ("Charcoal",charcoal),("Appearance regions, not 3-D faces",faces)],
                  out/f"{name}-contact-sheet.png",columns=4,cell=(420,500),title=f"{name} | zero learned weights")
    row=dict(name=name,seconds=elapsed,line_count=len(lines),region_count=len(masks),
             warning="Appearance boundaries are not certified geometric folds.")
    (out/f"{name}-geometry.json").write_text(json.dumps(row,indent=2))
    print(row,flush=True)
    return row


if __name__=="__main__":
    rows=[process(n) for n in NAMES]
    (ROOT/"results/classical/timings.json").write_text(json.dumps(rows,indent=2))
