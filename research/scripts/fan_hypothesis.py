"""Classical common-junction hypothesis, gated by observed crease support.

This deliberately restricted shape hypothesis is an ablation, not a universal
volume model. No annotation, image-specific vertices or target face count.
"""
import argparse,json,time
from common import OUT,ALL_NAMES,image,record
import cv2,numpy as np
from PIL import Image

def propose(mask,lines):
    contours,_=cv2.findContours(mask.astype("uint8"),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    if not contours:return {"kind":"uncertain","reason":"empty mask"}
    contour=max(contours,key=cv2.contourArea)
    hull=cv2.convexHull(contour)
    outline=cv2.approxPolyDP(hull,.02*cv2.arcLength(hull,True),True).reshape(-1,2).astype(float)
    # Only a small straight-sided silhouette is a candidate for a planar fan.
    if not 3<=len(outline)<=7:return {"kind":"uncertain","reason":"silhouette not a small polygon"}
    scale=np.ptp(outline,axis=0).max()
    dist=cv2.distanceTransform(mask.astype("uint8"),cv2.DIST_L2,5)
    h,w=mask.shape
    lines=np.asarray(lines).reshape(-1,2,2)
    mid=np.round(lines.mean(axis=1)).astype(int)
    lengths=np.linalg.norm(lines[:,1]-lines[:,0],axis=1)
    good=(lengths>max(10,scale*.05)) & (mid[:,0]>=0)&(mid[:,0]<w)&(mid[:,1]>=0)&(mid[:,1]<h)
    lines=lines[good];mid=mid[good];lengths=lengths[good]
    interior=dist[mid[:,1],mid[:,0]]>max(3,scale*.025)
    lines=lines[interior];lengths=lengths[interior]
    if len(lines)<3:return {"kind":"uncertain","reason":"too few interior lines"}
    direction=(lines[:,1]-lines[:,0])/lengths[:,None]
    normals=np.stack([-direction[:,1],direction[:,0]],axis=1)
    rhs=(normals*lines[:,0]).sum(axis=1)
    def evidence(center):
        support=[];total=0
        for vertex in outline:
            ray=vertex-center;length=np.linalg.norm(ray);d=ray/length
            align=np.abs(direction@d)>.985
            perp=np.array([-d[1],d[0]])
            lateral=np.max(np.abs((lines-center)@perp),axis=1)
            projection=(lines-center)@d
            start=projection.min(axis=1);end=projection.max(axis=1)
            match=align&(lateral<max(3,scale*.025))&(end>0)&(start<length)
            # A truncated inset rim must not become a fan via remote extensions.
            match &= (np.maximum(start,0)<scale*.16)
            coverage=np.maximum(0,np.minimum(end,length)-np.maximum(start,0))/length
            best=float(np.max(coverage[match])) if match.any() else 0
            support.append(best);total+=min(best,1)
        supported=sum(x>.28 for x in support)
        return supported*2+total,supported,support
    best=None
    for i in range(len(lines)):
        for j in range(i):
            A=normals[[i,j]]
            if abs(np.linalg.det(A))<.18:continue
            center=np.linalg.solve(A,rhs[[i,j]])
            x,y=np.round(center).astype(int)
            if x<0 or y<0 or x>=w or y>=h or dist[y,x]<scale*.08:continue
            score,supported,support=evidence(center)
            if best is None or score>best[0]:best=(score,center,supported,support)
    if best is None:return {"kind":"uncertain","reason":"no supported interior junction"}
    score,center,supported,support=best
    accepted=supported>=3 and supported/len(outline)>=.6
    result={"kind":"planes" if accepted else "uncertain","hypothesis":"single interior junction",
            "accepted":accepted,"outline":outline.tolist(),"junction":center.tolist(),
            "supported_rays":supported,"ray_coverage":support,"score":score,"face_count":len(outline) if accepted else 0}
    if accepted:
        result["faces"]=[{"id":i+1,"polygon":[[outline[i].tolist(),outline[(i+1)%len(outline)].tolist(),center.tolist()]]} for i in range(len(outline))]
    return result

def main():
    p=argparse.ArgumentParser();p.add_argument("--lines",default="edge-drawing");args=p.parse_args()
    for name in ALL_NAMES:
        start=time.perf_counter()
        rgb=np.asarray(image(name));overlay=rgb.copy();flat=(rgb*.12+215*.88).astype("uint8")
        masks=np.load(OUT/"raw/slimsam"/(name+".npz"))["masks"]
        lines=np.load(OUT/"raw"/args.lines/(name+".npz"))["lines"]
        objects=[];selected=[]
        for mask in masks:
            obj=propose(mask,lines);objects.append(obj)
            if obj["kind"]!="planes":continue
            for face in obj["faces"]:
                poly=np.round(np.array(face["polygon"][0])).astype("int32")
                m=np.zeros(mask.shape,np.uint8);cv2.fillPoly(m,[poly],1)
                color=np.median(rgb[m.astype(bool)],axis=0)
                cv2.fillPoly(flat,[poly],tuple(float(x) for x in color));cv2.polylines(flat,[poly],True,(35,40,50),1)
            outline=np.round(obj["outline"]).astype("int32");c=np.array(obj["junction"])
            cv2.polylines(overlay,[outline],True,(240,215,70),2)
            for v in obj["outline"]:
                cv2.line(overlay,tuple(np.round(v).astype(int)),tuple(np.round(c).astype(int)),(0,235,220),2)
                selected.append({"endpoints":[v,c.tolist()],"source":"classical fan hypothesis"})
        meta={"image":name,"geometry":"classical fan","masks":"slimsam","assisted":True,"objects":objects,"lines":selected,
              "warning":"Restricted common-junction hypothesis; no annotation or target face count read."}
        stem=name+"-fan"
        (OUT/"proto"/(stem+".json")).write_text(json.dumps(meta,indent=2))
        Image.fromarray(overlay).save(OUT/"proto"/(stem+"-structure.png"))
        Image.fromarray(flat).save(OUT/"proto"/(stem+"-faces.png"))
        record(dict(event="prototype",method="fan",image=name,seconds=time.perf_counter()-start,objects=[{k:o.get(k) for k in ["kind","face_count","supported_rays"]} for o in objects]))
if __name__=="__main__":main()
