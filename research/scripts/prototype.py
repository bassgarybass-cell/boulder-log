"""Structure first: normal regions + point-map plane checks + geometric line gates.

No reference image, face count, traced vertex, or per-image shape model is read.
Optional SAM object masks use the disclosed coarse boxes in prompts.json.
The result is a proposal graph with confidence and curved/uncertain states.
"""
import argparse,json,time
from common import OUT,ALL_NAMES,image,save_image,save_array,record
import cv2
import numpy as np
from scipy import ndimage
from sklearn.cluster import MiniBatchKMeans
from sklearn.linear_model import LogisticRegression
from skimage.segmentation import find_boundaries

def unit(n):
    return n/(np.linalg.norm(n,axis=-1,keepdims=True)+1e-8)

def angle(a,b):
    return np.degrees(np.arccos(np.clip((unit(a)*unit(b)).sum(axis=-1),-1,1)))

def robust_plane(points,mask,seed=42):
    """RANSAC in predicted 3-D; relative residual is a consistency test, not GT."""
    xyz=points[mask & np.isfinite(points).all(axis=2)]
    if len(xyz)<30:return None
    rng=np.random.default_rng(seed)
    if len(xyz)>1600:xyz=xyz[rng.choice(len(xyz),1600,replace=False)]
    scale=max(float(np.median(np.linalg.norm(xyz,axis=1))),1e-5)
    threshold=.008*scale
    best=None;score=-1
    for _ in range(64):
        a,b,c=xyz[rng.choice(len(xyz),3,replace=False)]
        n=np.cross(b-a,c-a);n=n/(np.linalg.norm(n)+1e-12)
        residual=np.abs((xyz-a)@n);inside=residual<threshold
        if inside.sum()>score:score=inside.sum();best=inside
    q=xyz[best];center=q.mean(axis=0)
    _,_,v=np.linalg.svd(q-center,full_matrices=False)
    n=v[-1];residual=np.abs((xyz-center)@n)
    return {"normal":n.tolist(),"offset":float(-n@center),
            "inlier_fraction":float((residual<threshold).mean()),
            "median_relative_residual":float(np.median(residual)/scale),
            "threshold_relative":.008}

def cluster_regions(n,mask,k=12,min_area=350,merge_deg=9):
    """Cluster orientation, split disconnected regions, then merge adjacent peers."""
    h,w=mask.shape
    ys,xs=np.where(mask)
    if len(ys)<min_area:return np.zeros((h,w),np.int32),[]
    feats=n[ys,xs]
    rng=np.random.default_rng(42)
    sample=feats[rng.choice(len(feats),min(15000,len(feats)),replace=False)]
    km=MiniBatchKMeans(n_clusters=min(k,len(sample)),random_state=42,n_init=3,batch_size=2048).fit(sample)
    lab=np.full((h,w),-1,np.int32);lab[ys,xs]=km.predict(feats)
    centers=unit(km.cluster_centers_)
    parent=list(range(len(centers)))
    def root(i):
        while parent[i]!=i:i=parent[i]
        return i
    pairs=np.concatenate([np.stack([lab[:,:-1].ravel(),lab[:,1:].ravel()],axis=1),
                          np.stack([lab[:-1].ravel(),lab[1:].ravel()],axis=1)])
    pairs=pairs[(pairs>=0).all(axis=1)&(pairs[:,0]!=pairs[:,1])]
    for a,b in np.unique(np.sort(pairs,axis=1),axis=0):
        if angle(centers[a],centers[b])<merge_deg:parent[root(b)]=root(a)
    labels=np.zeros((h,w),np.int32);regions=[]
    for value in sorted(set(root(i) for i in range(len(centers)))):
        group=np.isin(lab,[i for i in range(len(centers)) if root(i)==value]) & mask
        count,cc,stats,_=cv2.connectedComponentsWithStats(group.astype("uint8"),8)
        for j in range(1,count):
            if stats[j,cv2.CC_STAT_AREA]<min_area:continue
            region=cc==j
            idx=len(regions)+1;labels[region]=idx
            normal=unit(np.median(n[region],axis=0))
            spread=angle(n[region],normal)
            regions.append({"id":idx,"area":int(region.sum()),"normal":normal.tolist(),
                            "median_angle":float(np.median(spread)),"p90_angle":float(np.percentile(spread,90))})
    return labels,regions

def object_faces(n,mask,points=None):
    """Select complexity from angular residual; never request exactly five faces."""
    inner=cv2.erode(mask.astype("uint8"),np.ones((7,7),np.uint8)).astype(bool)
    if inner.sum()<50:return np.zeros(mask.shape,np.int32),{"kind":"uncertain","reason":"small mask"}
    smooth=unit(cv2.GaussianBlur(n,(0,0),1.3))
    local=angle(smooth[:,2:],smooth[:,:-2])/2
    gradients=local[inner[:,1:-1]]
    spread=angle(n[inner],unit(np.median(n[inner],axis=0)))
    g50=float(np.median(gradients));g90=float(np.percentile(gradients,90))
    spread90=float(np.percentile(spread,90))
    curve=spread90>24 and g50>.18 and g90/max(g50,.001)<5
    if curve:
        return np.zeros(mask.shape,np.int32),{"kind":"curved","normal_spread_p90":spread90,"median_gradient":g50,"gradient_p90":g90,
                                               "reason":"distributed normal variation; retain smooth surface"}
    min_area=max(60,int(mask.sum()*.05))
    labels,regions=cluster_regions(n,mask,k=10,min_area=min_area,merge_deg=12)
    if regions:
        # Reassign rejected tiny components (often mounted holds) to nearby
        # accepted regions; this is only a face-support proposal, not a hold mask.
        _,nearest=ndimage.distance_transform_edt(labels==0,return_indices=True)
        labels[mask & (labels==0)]=labels[tuple(nearest[:,mask & (labels==0)])]
    regularization=None
    if len(regions)>1:
        # A multiclass affine partition gives shared straight boundaries and
        # convex cells without choosing a pyramid, hexagon, or face count.
        yy,xx=np.where(mask)
        xy=np.stack([xx,yy],axis=1).astype("float64")
        center=xy.mean(axis=0);scale=np.ptp(xy,axis=0).max()
        xy=(xy-center)/max(scale,1)
        target=labels[yy,xx]
        rng=np.random.default_rng(42)
        pick=rng.choice(len(xy),min(6000,len(xy)),replace=False)
        clf=LogisticRegression(C=200,max_iter=250).fit(xy[pick],target[pick])
        predicted=clf.predict(xy)
        agreement=float((predicted==target).mean())
        regularization={"kind":"multiclass affine cells","agreement_with_normal_regions":agreement,
                        "accepted":agreement>=.78}
        if agreement>=.78:
            labels[yy,xx]=predicted
            regions=[r for r in regions if (labels==r["id"]).sum()>=min_area]
    for region in regions:
        region["area"]=int((labels==region["id"]).sum())
    for region in regions:
        idx=region["id"];m=labels==idx
        if points is not None:region["plane"]=robust_plane(points,m)
        region["plane_consistent"]=None if region.get("plane") is None else region["plane"]["inlier_fraction"]>=.75
        region["polygon"]=[]
        contours,_=cv2.findContours(m.astype("uint8"),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
        for c in contours:
            if cv2.contourArea(c)<min_area/2:continue
            poly=cv2.approxPolyDP(c,max(1.5,.008*cv2.arcLength(c,True)),True).reshape(-1,2)
            region["polygon"].append(poly.tolist())
    kind="planes" if len(regions)>1 else "uncertain"
    return labels,{"kind":kind,"face_count":len(regions),
                   "supported_face_count":sum(r["plane_consistent"] is True for r in regions),
                   "faces":regions,"regularization":regularization,"normal_spread_p90":spread90,
                   "median_gradient":g50,"gradient_p90":g90}

def sample_normals(n,p):
    h,w=n.shape[:2]
    p=np.round(p).astype(int);p[:,0]=np.clip(p[:,0],0,w-1);p[:,1]=np.clip(p[:,1],0,h-1)
    return n[p[:,1],p[:,0]]

def gate_lines(n,lines,valid):
    accepted=[]
    h,w=valid.shape
    for line in np.asarray(lines).reshape(-1,2,2):
        a,b=line;length=np.linalg.norm(b-a)
        if length<max(h,w)*.055:continue
        tangent=(b-a)/length;perp=np.array([-tangent[1],tangent[0]])
        positions=a+(b-a)*np.linspace(.12,.88,32)[:,None]
        if min(positions[:,0].min(),positions[:,1].min())<2:continue
        if positions[:,0].max()>w-3 or positions[:,1].max()>h-3:continue
        angles=[]
        for offset in [3,9]:
            left=sample_normals(n,positions+perp*offset);right=sample_normals(n,positions-perp*offset)
            angles.append(angle(left,right))
        near,far=angles
        support=float(np.mean(far>7))
        median=float(np.median(far))
        sharpness=float(np.median(near)/max(median,.1))
        if support<.6 or median<8 or sharpness<.25:continue
        # Invalid background must not be interpreted as a 90-degree normal.
        center=np.round(positions).astype(int)
        if valid[center[:,1],center[:,0]].mean()<.7:continue
        accepted.append({"endpoints":line.tolist(),"angle":median,"support":support,"sharpness":sharpness,"length":float(length)})
    # Suppress near-duplicate parallel segments; preserve real converging edges.
    kept=[]
    for v in sorted(accepted,key=lambda x:x["length"],reverse=True):
        a,b=np.array(v["endpoints"]);d=unit(b-a);mid=(a+b)/2
        duplicate=False
        for u in kept:
            c,e=np.array(u["endpoints"]);f=unit(e-c)
            delta=mid-c
            if abs(d@f)>.996 and abs(f[0]*delta[1]-f[1]*delta[0])<5 and min(np.linalg.norm(mid-c),np.linalg.norm(mid-e))<np.linalg.norm(e-c):
                duplicate=True;break
        if not duplicate:kept.append(v)
    return kept

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--geometry",default="dav2-derived")
    p.add_argument("--masks",default="slimsam",choices=["sam2","slimsam","efficientsam","mobilesam","none"])
    p.add_argument("--suffix",default="")
    p.add_argument("--line-method",default="edge-drawing",choices=["deeplsd","lsd","edge-drawing"])
    p.add_argument("--names",nargs="+",default=ALL_NAMES)
    args=p.parse_args()
    for name in args.names:
        start=time.perf_counter()
        rgb=np.asarray(image(name));h,w=rgb.shape[:2]
        data=np.load(OUT/"raw"/args.geometry/(name+".npz"))
        n=unit(data["normal"].astype("float32"))
        valid=data["mask"].astype(bool) if "mask" in data else np.linalg.norm(n,axis=2)>.5
        points=data["points"] if "points" in data else None
        n=unit(cv2.GaussianBlur(n,(0,0),.7))
        method=args.line_method if (OUT/"raw"/args.line_method/(name+".npz")).exists() else "lsd"
        lines=np.load(OUT/"raw"/method/(name+".npz"))["lines"]
        # Additional geometry-space line candidates find faint RGB folds.
        extra=[]
        for channel in range(3):
            plane=np.clip((n[:,:,channel]+1)*127.5,0,255).astype("uint8")
            ls=cv2.createLineSegmentDetector().detect(plane)[0]
            if ls is not None:extra.extend(ls.reshape(-1,2,2))
        proposals=np.concatenate([lines,np.array(extra).reshape(-1,2,2)])
        edges=gate_lines(n,proposals,valid)
        overlay=rgb.copy();faces=(rgb.astype(float)*.12+215*.88).astype("uint8")
        object_mask=np.zeros((h,w),bool);objects=[]
        maskfile=OUT/"raw"/args.masks/(name+".npz")
        if args.masks!="none" and maskfile.exists():
            masks=np.load(maskfile)["masks"]
            for i,mask in enumerate(masks):
                mask=mask.astype(bool);object_mask|=mask
                labels,obj=object_faces(n,mask,points)
                obj["prompt_index"]=i;objects.append(obj)
                if obj["kind"]=="curved":
                    # Continuous normals shaded continuously; no invented facets.
                    light=unit(np.array([-.35,-.5,np.sign(np.median(n[mask,2]))]))
                    shade=np.clip((n@light)*.45+.5,.15,.95)
                    base=np.median(rgb[mask],axis=0)
                    faces[mask]=np.clip(base*shade[mask,None]*1.3,0,255)
                else:
                    for reg in obj.get("faces",[]):
                        region=labels==reg["id"]
                        normal=np.array(reg["normal"])
                        color=np.clip((normal+1)*105+18,20,235)
                        faces[region]=color
                    bounds=find_boundaries(labels,mode="inner") & mask
                    faces[bounds]=(35,40,50)
                contours,_=cv2.findContours(mask.astype("uint8"),cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
                cv2.drawContours(overlay,contours,-1,(240,215,70),1,cv2.LINE_AA)
                cv2.drawContours(faces,contours,-1,(35,40,50),1,cv2.LINE_AA)
                if len(obj.get("faces",[]))>1:
                    boundary=find_boundaries(labels,mode="inner") & cv2.erode(mask.astype("uint8"),np.ones((5,5),np.uint8)).astype(bool)
                    overlay[boundary]=(245,125,60)
        # Broad wall proposals must be connected and large.
        labels,regions=cluster_regions(n,valid & ~object_mask,k=16,min_area=int(h*w*.015),merge_deg=10)
        for region in regions:
            mask=labels==region["id"]
            if region["p90_angle"]>15:continue
            if points is not None:region["plane"]=robust_plane(points,mask)
            color=np.clip((np.array(region["normal"])+1)*100+30,30,230).astype("uint8")
            faces[mask]=color*.32+160
        # Keep fine creases only inside selected volume silhouettes. Outside
        # them, short hold/bolt/roof edges are not useful wall-structure lines.
        all_edge_count=len(edges)
        displayed=[]
        for edge in edges:
            a,b=np.array(edge["endpoints"])
            samples=np.round(a+(b-a)*np.linspace(.1,.9,20)[:,None]).astype(int)
            samples[:,0]=np.clip(samples[:,0],0,w-1);samples[:,1]=np.clip(samples[:,1],0,h-1)
            in_volume=object_mask[samples[:,1],samples[:,0]].mean()>.25
            if in_volume or edge["length"]>=.14*max(h,w):
                displayed.append(edge)
        edges=displayed
        for edge in edges:
            a,b=np.round(edge["endpoints"]).astype(int)
            cv2.line(overlay,tuple(a),tuple(b),(0,235,220),2,cv2.LINE_AA)
            cv2.line(faces,tuple(a),tuple(b),(40,45,55),1,cv2.LINE_AA)
        meta={"image":name,"geometry":args.geometry,"line_method":method,"masks":args.masks,
              "assisted":args.masks!="none","objects":objects,"wall_regions":regions,"lines":edges,
              "seconds":time.perf_counter()-start,"gated_line_count_before_scale_filter":all_edge_count,
              "parameters":{"normal_merge_degrees":12,"min_face_area_fraction":.05,"min_wall_line_fraction":.14},
              "warning":"Single-image geometry proposals; not measured ground truth. No annotation read."}
        dest=OUT/"proto";dest.mkdir(exist_ok=True)
        (dest/(name+args.suffix+".json")).write_text(json.dumps(meta,indent=2))
        from PIL import Image
        Image.fromarray(overlay).save(dest/(name+args.suffix+"-structure.png"))
        Image.fromarray(faces).save(dest/(name+args.suffix+"-faces.png"))
        if not args.suffix:
            save_image("prototype-structure",name,overlay);save_image("prototype-faces",name,faces)
        record(dict(event="prototype",image=name,geometry=args.geometry,masks=args.masks,seconds=meta["seconds"],line_count=len(edges),objects=[{"kind":v["kind"],"faces":v.get("face_count")} for v in objects]))

if __name__=="__main__":main()
