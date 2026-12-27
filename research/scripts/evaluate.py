"""Evaluate observed candidate boundaries against the supplied five-face topology."""
import json
from common import OUT
from prototype import unit,angle
import cv2,numpy as np
from scipy.ndimage import distance_transform_edt
from scipy.optimize import linear_sum_assignment
from PIL import Image,ImageDraw
ann=json.loads((OUT/"evaluation-annotation.json").read_text())
rgb=np.array(Image.open(OUT/"methods/input/yellow-detail.png"))
h,w=rgb.shape[:2];shape=(h,w)
outer=np.array(ann["outer"]);center=np.array(ann["junction"])
whole=np.zeros(shape,np.uint8);cv2.fillPoly(whole,[outer],1)
ignore=np.zeros(shape,np.uint8)
for x,y,r in ann["occluding_hold_disks"]:cv2.circle(ignore,(x,y),r,1,-1)
gt=np.zeros(shape,np.uint8)
for v in outer:cv2.line(gt,tuple(v),tuple(center),1,1)
interior=cv2.erode(whole,np.ones((9,9),np.uint8)).astype(bool)&~ignore.astype(bool)
gt=gt.astype(bool)&interior
shadow=np.zeros(shape,np.uint8)
cv2.line(shadow,*[tuple(x) for x in ann["shadow_edge_not_a_fold"]],1,1)
shadow=shadow.astype(bool)&interior
face_masks=[];truth_masks=[]
for i in range(len(outer)):
    mask=np.zeros(shape,np.uint8);cv2.fillPoly(mask,[np.array([outer[i],outer[(i+1)%len(outer)],center])],1)
    truth_masks.append(mask.astype(bool)&~ignore.astype(bool))
    face_masks.append(cv2.erode(mask,np.ones((13,13),np.uint8)).astype(bool)&~ignore.astype(bool))

def score(pred):
    pred=pred.astype(bool)&interior
    tolerance=ann["boundary_tolerance_px"]
    pred_distance=distance_transform_edt(~pred) if pred.any() else np.full(shape,np.inf)
    gt_distance=distance_transform_edt(~gt)
    recall=float((pred_distance[gt]<=tolerance).mean())
    precision=float((gt_distance[pred]<=tolerance).mean()) if pred.any() else 0.
    return {"boundary_recall":recall,"boundary_precision":precision,
            "boundary_f1":2*recall*precision/(recall+precision+1e-8),
            "false_shadow_coverage":float((pred_distance[shadow]<=tolerance).mean())}

rows=[]
for method in ["dav2-derived","moge-s","moge-l","metric3d","marigold"]:
    path=OUT/"raw"/method/"yellow-detail.npz"
    if not path.exists():continue
    n=unit(np.load(path)["normal"])
    means=[unit(np.median(n[mask],axis=0)) for mask in face_masks]
    pairwise=np.array([[float(angle(a,b)) for b in means] for a in means])
    rows.append({"method":method,"adjacent_face_normal_separation_deg":[pairwise[i,(i+1)%5] for i in range(5)],
                 "within_face_p90_spread_deg":[float(np.percentile(angle(n[mask],mean),90)) for mask,mean in zip(face_masks,means)],
                 "note":"Normal separation/spread only. No ground-truth 3-D normal angles available."})
for method in ["lsd","edge-drawing","elsed","deeplsd","sold2"]:
    path=OUT/"raw"/method/"yellow-detail.npz"
    if not path.exists():continue
    pred=np.zeros(shape,np.uint8)
    for a,b in np.load(path)["lines"]:
        if np.linalg.norm(a-b)>18:cv2.line(pred,tuple(a.astype(int)),tuple(b.astype(int)),1,1)
    rows.append({"method":method,**score(pred)})
for path in sorted((OUT/"proto").glob("yellow-detail*.json")):
    meta=json.loads(path.read_text());pred=np.zeros(shape,np.uint8)
    if "lines" not in meta:continue # Explicit correction renderer is not inference.
    for line in meta["lines"]:
        a,b=np.round(line["endpoints"]).astype(int);cv2.line(pred,tuple(a),tuple(b),1,1)
    row={"method":path.stem,**score(pred),"objects":[{"kind":o["kind"],"faces":o.get("face_count")} for o in meta["objects"]]}
    if meta["objects"]:
        partition=np.zeros(shape,np.uint8);predicted_masks=[]
        for region in meta["objects"][0].get("faces",[]):
            mask=np.zeros(shape,np.uint8)
            for polygon in region.get("polygon",[]):
                poly=np.array(polygon,np.int32)
                cv2.polylines(partition,[poly],True,1,1);cv2.fillPoly(mask,[poly],1)
            predicted_masks.append(mask.astype(bool)&whole.astype(bool)&~ignore.astype(bool))
        row["face_boundary"]=score(partition)
        if predicted_masks:
            iou=np.array([[(a&b).sum()/max((a|b).sum(),1) for b in truth_masks] for a in predicted_masks])
            a,b=linear_sum_assignment(-iou)
            row["matched_face_iou_penalized_for_extra_or_missing_faces"]=float(iou[a,b].sum()/max(len(predicted_masks),5))
    rows.append(row)
(OUT/"evaluation.json").write_text(json.dumps(rows,indent=2))
vis=rgb.copy()
vis[gt]=(255,65,80);vis[shadow]=(50,160,255)
cv2.polylines(vis,[outer],True,(255,65,80),2)
Image.fromarray(vis).save(OUT/"evaluation-reference.png")
print(json.dumps(rows,indent=2))
